# 2026-12-02 DSH 诊断接入 ai-troubleshoot 技能（PR1：技能包 + 镜像种子）

> **2026-12-05 变更**：本文的"仅显式 `/ai-troubleshoot` 调用"策略已被取代。技能改为绑定工单的诊断任务
> 默认路径（移除 `disable-model-invocation`，技能内新增阶段 0「初始排查计划」），
> 见 `2026-12-05-DSH技能改为绑定诊断默认路径.md`。技能包内容与部署边界（只读、无代码仓库、无远程抓取）不变。

## 背景

原始 `ai-troubleshoot` 技能是一套在跳板机上跑的 HCI 工单日志排障流水线：SCP 拉日志、clone 代码仓库、
多 Subagent 并行检索、KB 匹配、生成报告并沉淀经验。要把它放进 DSH 诊断实例，直接复制过来不成立：

- **运行环境不同**：诊断 Pod 里没有 `python3`（脚本的核心依赖），也不应该有 `git/scp/sshpass`。
- **数据来源不同**：日志不是 `/sf/log/<工单>`，而是平台 `ticket-sync` 落盘的 `/data/tickets/<工单>`，
  且布局是 `<Q>/sp_<ip>/[cmd-output/<任务>/]sf/log/<N>/`，新旧工单包两种形态并存。
- **调用场景不同**：诊断实例是个微信群里的诊断机器人，原技能描述（"提到排障/失败/异常即触发"）
  几乎条条命中，会让模型绕开既有诊断协议去跑流水线。
- **共享实例**：多个用户的会话跑在同一份技能目录上，原技能的自进化会直接改写参考指令文件。

本次是 PR1，只做"技能能跑、跑得对、不影响离线实例"：技能包裁剪与修复、镜像带依赖与种子、
入口按需播种、Chart 开关。admin-ui 热编辑与发布通道（publisher）、报告经企业微信附件投递是 PR2。

## 决策

按第一性原理从需求重推，再做一轮红队，推翻或收窄了早期方案里的五点：

| 议题 | 早期方案 | 定案 | 理由 |
|---|---|---|---|
| 技能例外写在哪 | 改共享的 `/data/tickets/AGENTS.md`，规则包升 1.3.1 | 诊断实例私有的 `<DSH_HOME>/AGENTS.md` | `/data/tickets/AGENTS.md` 与规则包 `hci-diagnosis-1.3.0/AGENTS.md` md5 一致、由团队持续维护（PR #1742 当天改过），且离线实例同一会话还会叠加一份物化的旧规则包副本——改它必然造成离线新会话"项目级新 + 规则包旧"两版并存。`dsh-agent-instructions` 的指令链第一段就是 `$DSH_HOME/AGENTS.md`，两个实例 home 独立（`/home/node/dsh-home` 与 `/home/node/dsh-offline-home`），写这里对离线零影响 |
| 调用策略 | 模型按描述自动触发 | 仅显式 `/ai-troubleshoot` | `disable-model-invocation: true` 让技能从模型侧目录和 loader 中整体排除（上游 README 原文），比"收窄描述"可靠 |
| 工单不在本地 | 脚本自动触发 ticket-sync 补拉 | 报错并指引到管理台 | 自动补拉等于给微信群所有成员一个无鉴权的"拉 2.5G 包"入口；2026-11-12 的全栈中断正是工单包写满共享盘造成的 |
| 存储 | `skill_definition` 表做事实源 + 发布 + 漂移检测 | 文件唯一存储，镜像为种子 | 该表是单行表无历史，且同时是平台自身 agent 的技能目录，放进去会被另一个运行时看到 |
| 自进化 | flock + 快照 | 代码/数据分离 + flock | `index_evolution.sh` 会把改进记录追加进 `references/hci-logs-reference.md`——那是模型当指令读的文件；共享实例上任何一次对话都能永久改变后续所有人的行为且无人审核 |

红队另外发现并一并处理：原子发布的临时目录不能建在被监视的 skills 根下；publisher 必须有 NetworkPolicy
或内部 token（本 PR 不含 publisher）；NetworkPolicy 当前默认关闭（`values.yaml` 的 `networkPolicy.enabled: false`）。

## 改动

### 技能包 `dsh/skills/ai-troubleshoot/`（96 个文件，675 KB）

不是手写，由 `dsh/skills/build/build_ai_troubleshoot.py` 从原始包机械改写，每处替换断言恰好命中一次；
`--check` 可校验入库产物与组装结果一致。实测重新组装与入库产物逐字节一致。改写口径：

- **裁剪**：删除远程抓取（`log_fetcher.sh`）与代码仓库（`clone_repos.sh`、`switch_branch.sh`、`vt_repos.sh`）
  及对应文档；`repo_prepare` 显式返回 `repos_ready=false`，阶段 3 代码分析固定关闭，`code_refs` 只作为
  "代码位置热点"进报告。
- **P0 修复**：`stage2_parallel_search.sh` 的 `reader` 为空，非 `.gz` 日志从未被读取（把日志文件当命令执行）。
- **多节点覆盖**：`find … | head -10` 在 3 节点工单上按目录顺序截断。实测 `<ticket-id>`：
  `sfvt_qemu_*.log` 命中 94 只取 10，`sfvt_vtpscheduled.log` 16→10，`vn-lcp.log` 12→10——排在后面的
  节点被整体丢弃。放宽到 200（循环体每文件 3 遍 grep，94 个 qemu 日志共 26MB，无性能风险）。
- **工单布局**：所有可复制的 `grep` 命令改成 `$(find <工单> -name '<文件>' -not -name '*.gz' -type f)`。
  原因是任何固定 glob 都不可靠：`sfvt_vtpdaemon.log` 在新包位于 `<N>/vt/` 下、旧包在 `<N>/` 下；
  `**/` 在 bash 没有 globstar 时只匹配一层，对两种布局都匹配不上（实测新旧包命中数均为 0）。
  排除 `.gz` 是因为直接 grep 压缩文件只会得到 `binary file matches`。
- **版本识别**：新工单包没有 `boot/firmware`（45 单里仅 31 单有），原脚本一律 `version=N/A`；
  回退到 `cmd-output/config_info/upgrade_info/version_info.json` 的 `hci` 字段。
- **降级误报**：原逻辑"分支未切换即标记降级"在本部署恒成立，导致每个工单都被误标"版本未知"并把
  `VERSION` 改写成 `unknown`（实测 `6.11.1_R1` 被误报）。删除该判定，降级只由环境信息/版本可用性决定。
- **赋值顺序**：`config.sh` 先把 `LOG_DIR` 设成缓存目录，stage1 用 `:-` 永远不覆盖，导致工单目录存在却
  报 `log_ready=false`。改为无条件赋值。
- **自进化隔离**：`AT_DATA_DIR` / `AT_REPORTS_DIR` 与技能目录分离；改进记录改写
  `${DATA_DIR}/hci-logs-reference-changelog.md`；`run_evolution.sh` 对数据目录 `flock -w 5`，拿不到锁跳过本轮。
- **自进化读到 0 条**：四个进化脚本只认 stage2 脚本的顶层格式，喂编排器输出（`stage2` 嵌套一层）时静默
  得到 0 条报错、0 条命中。加一行兼容；随之暴露 `kb_evolution.sh` 的 `err[:200]` 假设报错是字符串而实际是
  字典（原包因永远读到 0 条从未触发），一并修复。
- **安全**：原始案例 `KB-040` 带一台跳板机的 scp 命令与明文口令，整段替换，凭据不入库。
  组装后自检：明文口令、`/sf/log/<工单>` 根、`**/sf/log` 通配、已删脚本引用必须全部为零，否则构建失败。

`SKILL.md` 与 `references/configuration.md` 整体重写（源在 `build/templates/`），frontmatter：
`disable-model-invocation: true`、`user-invocable: true`，不使用 DSH 不认的 `allowed_tools`。

### 镜像与入口

- `dsh/Dockerfile`：运行时阶段 `apt-get install python3`（仅标准库，不装 pip 包）；
  `COPY dsh/skills/ai-troubleshoot /opt/dsh-skills/ai-troubleshoot`、`COPY dsh/agent-instructions /opt/dsh-agent-instructions`。
  组装脚本与说明不进镜像。
- `dsh/docker-entrypoint.sh`：新增播种段。`DSH_SEED_SKILLS` 非空时把技能复制到 `<DSH_HOME>/skills/<name>`，
  **目标已存在则保留现场版本**（技能每次加载都重读文件，支持热编辑，重启不得覆盖）；临时目录建在
  `${DSH_HOME}/.seed-<name>.<pid>`（skills 根之外，同文件系统 `mv` 为原子 rename，watcher 看不到半成品）；
  技能名只允许 `[A-Za-z0-9._-]` 且拒绝 `.`/`..`。`DSH_SEED_GLOBAL_INSTRUCTIONS=true` 时把镜像内的全局指令
  **覆盖**写入 `<DSH_HOME>/AGENTS.md`（它是部署基线，不是用户数据）。两个变量默认关闭，两个实例共用镜像，
  离线实例不设置就不会拿到技能。
- `dsh/agent-instructions/AGENTS.md`：诊断实例私有全局指令，只写"补充/例外"不复制协议正文，并说明它在
  指令链里排在项目级协议之前。

### Chart `deploy/helm/hci-platform-dsh`

新增 `dsh.skills`：`seeds`（列表，默认 `[]`）、`globalInstructions`（默认 `false`）、`env`（技能运行时非敏感
环境变量）。两个开关始终注入，值由 values 决定。`AT_DATA_DIR`/`AT_REPORTS_DIR` 必须指向持久卷：
`/work` 是 5Gi emptyDir，Pod 重建即丢，放在那里 KB 案例库与根因库的积累会随每次发版清零；
应落在 `<DSH_HOME>/ai-troubleshoot/` 下（home 是 hostPath）。

### 构建计划

`scripts/ci/resolve_image_build_plan.py` 的 `DSH_IMAGE_PATHS` 加入 `dsh/skills/` 与 `dsh/agent-instructions/`，
否则改了技能不会触发 DSH 镜像重建，合并了也到不了集群。

镜像仍只有一个 `dsh` 构建目标，但写入环境仓的 deploy key 拆成 `dsh` 与 `dshOffline`：
`dsh/skills/`、`dsh/agent-instructions/`、`dsh/dsh_v1_plugins/` 只推进 DSH 诊断；
`dsh/dsh_v2_plugins/` 只推进离线实例；`dsh/Dockerfile`、入口脚本、`plugin-manifest.json`、
`manage-plugins.mjs` 以及 manifest 中同时登记在 v1/v2 的共享插件（当前为 `ip-redactor`）双推。
服务级补偿也按补偿区间内的路径定靶，避免“上一轮只升 v1、下一轮只改 v2”被补偿成双推。
同步脚本按 key 只改对应 values；CI 提交前额外校验未被请求的 DSH values 必须保持原样。

## 验证

- **端到端（本机，真实工单，`AT_TICKET_ROOT=/sf/tickets`）**
  - `<ticket-id>`（新包，3 节点，21G）：35 秒完成，`log_ready=true`、`version=6.11.1_R1`、
    50 条报错（强信号 30 / err 级 20）、`code_refs=10`、KB 命中 3、环境健康度 3/3 主机有数据、
    `next_action=vm_start`、`warnings=[]`。`log_files_found` 覆盖全部 3 个节点
    （qemu 42+26+26=94，与 `find` 命中数一致）。
  - `<ticket-id>`（旧包，5 节点）：8.9 秒完成，`version=6.3.0_R2`，5 个节点全部进入命中文件集。
  - 不存在的工单：退出码 1，输出合法 JSON，文案指引到管理台「DSH诊断」页工单同步面板的「同步日志」。
- **自进化隔离**：运行 `run_evolution.sh` 前后对技能目录全文件 md5 对比，零改动；产物
  （`root_cause_store.jsonl`、`code_ref_stats.json`、`code_ref_hotspots.md`、`cases/drafts/KB-DRAFT-*.md`）
  全部落在 `AT_DATA_DIR`。持锁期间再次调用：等待 5 秒后跳过并输出合法 JSON。
- **播种逻辑**：隔离 harness 跑六种情况——首次播种（内容与 11 个可执行位一致）、已存在保留现场改动、
  非法技能名 `../escape` 失败、镜像内不存在失败、全局指令按镜像覆盖、两个变量都不设时零副作用。
- **Chart**：`helm lint` 通过；默认渲染 `DSH_SEED_SKILLS=""`、`DSH_SEED_GLOBAL_INSTRUCTIONS="false"`；
  开启时正确注入列表与 `AT_*` 变量。
- **契约测试**：`tests/unit/test_dsh_runtime_contract.py` 新增 9 项（镜像依赖与种子、构建计划覆盖、
  播种 opt-in 与不覆盖热编辑、Chart 默认关闭、仅显式调用、无抓取/代码仓组件、无凭据与旧日志根、
  已验证修复的锚点、产物由脚本生成），与构建计划测试合计 34 项通过。
- **统一脱敏**：组装脚本最后一步把 IP、工单号、长十六进制标识、MAC、邮箱换成占位符
  （内容与文件名都处理），错误码、版本号、日志路径与函数名保留。边界不能用 `\b`：工单号与
  十六进制常出现在 `root_cause_evo_Q…_xxx`、`volume_<hex>_lock` 这类下划线路径片段里，
  用 `\b` 会整片漏掉（`report_path` 与锁文件名曾残留 49 处），现已按宽松边界重扫并重新脱敏。
  组装后自检要求残留为零，PR 内不再携带客户现场标识；本文档里的验证工单号/IP 也按同一规则替换，
  原始证据仍在内部工单系统中。

- **未在本次完成**：新镜像尚未构建部署，Pod 内端到端（镜像含 `python3`、播种后 `/ai-troubleshoot`
  可被用户调用、全局指令进入首个请求的指令链）待 staging 滚动后验收。

## 风险与边界

- **热编辑的双刃**：重启不覆盖现场版本，意味着镜像里的新版技能也不会自动到达。升级技能需要删掉
  `<DSH_HOME>/skills/<name>` 再重启；PR2 的 publisher 会把这一步做成版本目录 + 激活指针。
- **publisher 尚未落地**：`dsh.skills.env` 只解决"能跑"，admin-ui 编辑与发布是 PR2。届时写入入口
  必须带 NetworkPolicy 或内部 token——当前 `networkPolicy.enabled: false`。
  （后续：PR2 已于 2026-12-03 落地 Pod 内技能管理服务与「DSH技能」页，写入入口只监听 127.0.0.1、
  经 `require_admin` 网关暴露；见 `docs/solution/events/2026-12-03-DSH技能热编辑与版本管理.md`。）
- **工单保留期**：`/data/tickets` 由 ticket-sync 清理，过期后技能只能报错并指引同步，不会自动补拉。
- **版本号的 `build_time` 形态不一致**：旧包来自 `boot/firmware` 的第二行（已去掉 `build ` 前缀），
  新包来自 `version_info.json` 的 `vs[1]`，两者都归一成 `YYYY-MM-DD HH:MM:SS`，但语义未必完全等价。
- **`fault_host` 是推断值**：未传 `-H` 时，环境健康度按（丢包率、CPU 峰值）打分选出的"最差主机"会被标成
  故障主机（实测 `<ticket-id>` 标为 `sp_<ip>`，而用户并未指认），报告须标注为推断，不能当结论。
- **离线实例零影响的前提**是环境仓不给它配置 `dsh.skills`；Chart 默认关闭，但环境仓的 values 可以覆盖。
