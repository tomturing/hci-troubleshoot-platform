# HCI 智能排障平台

> 版本以 [`pyproject.toml`](./pyproject.toml) 为唯一来源，由 release-please 自动维护；请勿在本文件硬编码版本号。

HCI 环境 AI 故障诊断平台。微服务架构 + S0-S6 六阶段诊断状态机 + 双轨知识检索（SOP + RAG）。

### 日志收集修复残留收口（2026-11-26）

- 客户失败行在「环节/结论」之外新增只读条件「本工单已有权威归档」：只认链尾确认、P1 归档回查与明确归档证据，不按创建者过滤、不改本任务结论、不展示节点路径。
- bridge 在交付 submit 与 waitCollect 两处校验压缩包 basename 必须等于当前工单号；非本工单包按 `LC-TRANSFER-001` 拒绝，并落 `delivery.archive_path_case_mismatch` 事件。
- 全部六个证据端点都记录 `X-Bridge-Version`，消除失败任务 `detail.bridge_version` 空洞；5888 归档巡检脚本修正时区常量并补判定单测。
  详见 [需求](docs/requirement/events/2026-11-26-日志收集修复残留收口.md)、[方案](docs/solution/events/2026-11-26-日志收集修复残留收口.md)、[任务](docs/task/events/2026-11-26-日志收集修复残留收口.md)。

### 日志收集包归属时钟鲁棒性（2026-11-24）

- 旧包判定不再拿未校正的节点 `mtime` 与 bridge 墙钟比较：同一条节点命令取 `date +%s` 与 `stat -c %Y` 做差，并测得偏移把 mtime 校正到平台时钟；节点时钟慢/快数小时、交付排队较久都不会再误杀本轮新包。
- 只有“节点内年龄 > 30 分钟”且“校正后仍早于作业创建时间 5 分钟以上”两个证据同时成立才判旧包，任一侧证明是新的就放行。
- `LC-TRANSFER-011` 改为结构化 fatal 错误并落 `LastErrorCode`；文案只陈述“按节点本地时间生成于 X 分钟前，且校正后仍早于作业创建时间”，处置第一步是校准节点时间，补交付走「上传到平台」。
- 新增证据 `delivery.archive_age_probe`（`node_now/mtime/mtime_on_bridge/job_started_at/age_sec/threshold_sec/clock_offset_sec/verdict`）。
  详见 [需求](docs/requirement/events/2026-11-24-日志收集包归属时钟鲁棒性.md)、[方案](docs/solution/events/2026-11-24-日志收集包归属时钟鲁棒性.md)、[任务](docs/task/events/2026-11-24-日志收集包归属时钟鲁棒性任务.md)。

### 失败工单交付事实误标修复（2026-11-20）

- 206 个失败行对应 101 个工单；直连 5888 `/archive_status` 对账后，54 个工单已有本轮归档。其中 4 条「已登记交付 + 权威核验通过」的行不再被节点迟到的 `failed` 覆盖，并由迁移 068 带审计订正（原值写入 `detail.data_correction`）。
- 管理端失败行首次加载会补查一次 5888 归档（历史包/截断包不算本轮送达），「环节/结论」并列展示「本工单已有归档」；服务端 sha256 只作转述，不再声称与源包一致。
- 旧包守卫不再误报磁盘空间不足，改用独立错误码 `LC-TRANSFER-011`。新增只读日巡检 `scripts/audit/audit_log_collect_5888.py`，输出 verified / stale_archive / size_mismatch / missing 四类判定。
  详见 [需求](docs/requirement/events/2026-11-20-失败工单交付事实误标修复.md)、[方案](docs/solution/events/2026-11-20-失败工单交付事实误标修复.md)、[任务](docs/task/events/2026-11-20-失败工单交付事实误标修复.md)。

### P2 交付链尾归档核验（2026-11-17）

- 5888 `/archive_status` 是真实检查 `/sf/log/{工单号}/` 的落盘侧权威接口，返回实际文件名、体积与 mtime，但不提供可复算摘要；P1/P2 现在共用同一判据。
- P2 收到 relay success 后，写 `delivered` 前必须先查该接口：通过才写 delivered；未通过写 queued 并记录 `归档链尾未确认`，不再用 relay 回执冒充落盘事实。
- 探测策略是单任务、一次有界探测（最多 3 次，仅 `archive_missing` 重试）；已确认成功的任务不会重复探测，也不做周期全表轮询。5888 正常清理早工单日志不会被反向改判。
  详见 [需求](docs/requirement/events/2026-11-17-P2交付链尾归档核验.md)、
  [方案](docs/solution/events/2026-11-17-P2交付链尾归档核验.md)、
  [任务](docs/task/events/2026-11-17-P2交付链尾归档核验.md)。

### 日志收集任务进展与周期筛选（2026-11-17）

- 管理端「日志收集」默认打开原「日志上传」页，并改名为「任务进展」；场景配置退为二级页签，不再占据入口第一屏。
- 时间范围新增「全部」，选择任一周期后立即刷新列表与统计（复用「查询」逻辑，分页回到第 1 页）；后端以 `days=0` 作为无时间边界哨兵，结构化日志同步记录该值。
- 近 7 天 191 单经权威 `derive()` 对账：进行中 11 / 已交付 0 / 已交付·有疑点 81 / 未完成·待补交付 3 / 失败 49 / 已取消 47；恒等式成立。已交付 0 是证据口径而非故障；「已取消」中只有 7 单是压测清理，其余 34 单是真实用户取消（原 39 单的说法已被数据纠正）。
  详见 [需求](docs/requirement/events/2026-11-17-日志收集任务进展与周期筛选.md)、
  [方案](docs/solution/events/2026-11-17-日志收集任务进展与周期筛选.md)、
  [任务](docs/task/events/2026-11-17-日志收集任务进展与周期筛选.md)。

### 日志收集过滤栏与运营标记修复（2026-11-17）

- 修复「采集状态 / 交付结论」可选值与后端白名单不闭合导致 400、而页面保留旧表格造成"过滤完全没反应"的问题；任一筛选项变化即刷新，查询失败时清空旧结果并显式告警。
- `derive()` 新增任务级 `task_stalled`（超过 24 小时未终结）与 `synthetic_test` 条件；压测清理统一映射为 info 级 `LC-HTP-004`，运营看板默认隐藏（可用「包含验证/压测」开关打开）。近 7 天精确排除 13 张压测单，保留 178 张运营工单。
- 续传/补交付入口此前已具备，无需重复建设；SSH 核对三张待补交付工单，其中两张已在 5888 形成规范归档。
  详见 [需求](docs/requirement/events/2026-11-17-日志收集过滤栏与运营标记修复.md)、
  [方案](docs/solution/events/2026-11-17-日志收集过滤栏与运营标记修复.md)、
  [任务](docs/task/events/2026-11-17-日志收集过滤栏与运营标记修复.md)。

### 日志收集证据契约与逐台明细（2026-11-16）

- 修复 S7 残余两处服务端缺陷：`artifact-manifest` 的 jsonb 绑定改为 `CAST(... AS jsonb)`（SQL 绑定参数后直接跟 `::jsonb` 会被原样发给 asyncpg 报语法错误）；`network-probe` 的 `samples` 契约改为整型 RTT 数组，与 terminal_bridge 实际上报对齐。
- 逐台明细改为真实数据链路：bridge 在采集完成态把 acli 进度原文解析出的节点 IP/状态/百分比以 `log_collect.host_results` 写入桥日志，管理端新增只读回读端点；旧桥未上报时明确提示需升级 `terminal_bridge` 并重新采集。
- 存量工单不伪造证据；平台侧修复随镜像部署，bridge 变更需重建 exe 并由现场安装。
  详见 [需求](docs/requirement/events/2026-11-16-日志收集证据契约与逐台明细.md)、
  [方案](docs/solution/events/2026-11-16-日志收集证据契约与逐台明细.md)、
  [任务](docs/task/events/2026-11-16-日志收集证据契约与逐台明细.md)。

### 日志收集任务详情可读性改造（2026-11-16）

- 管理端「日志收集任务详情（只读）」把全工单相同的「链路定界」设计说明收进 S1-S8 时间线标题旁的感叹号弹框；阶段状态同时用颜色与文字区分成功/失败/未知，未知附「无客观证据不等于失败」提示。
- 单任务详情的完整 `detail` 回写抽屉（带切单竞态守卫），逐台明细/结构化原文空态给出解释；传输/产物/网络/进程四页签按归因区分「证据上报失败（附调用链）」「未进入该环节」「尚无上报记录」。
- 管理端列表/详情 SQL 白名单补回探针等阶段信号，修复有探针工单 S1/S2 恒显「未知」的假阴性；结论与五桶统计口径不变。
  详见 [需求](docs/requirement/events/2026-11-16-日志收集详情可读性改造.md)、
  [方案](docs/solution/events/2026-11-16-日志收集详情可读性改造.md)、
  [任务](docs/task/events/2026-11-16-日志收集详情可读性改造.md)。
### 日志收集结果态提示收敛（2026-11-16）

- **结果态只留一条提示**：客户侧 custom-ui 不再同屏堆告警。已交付（`success` / `partial`）
  任务不再显示「日志服务器5888：日志服务器不可达……」这类探测快照归因，也不再出现
  「平台不提供路径」与可信路径并存的矛盾；唯一保留「日志包已归档到日志服务器（N 字节）
  + 经白名单逐字校验的节点绝对路径」，并删除无决策价值的「请勿触碰 …」尾巴。
- **后端去误报**：日志服务器可达性只决定 P1 是否可选；P2 中转拓扑下节点直连 5888 不通是
  设计预期，字节已交付后不再生成 S5 `LC-5888-002` 信号。S5 阶段状态仍由交付字段独立判定。
- **错误不被误删**：横幅裁剪采用「已交付 + 结论为 success/partial」双门槛；
  `delivered=true` 但结论为 `failed`（如空壳包）仍完整展示诊断与错误码。
- **路径兜底补强**：P2 清理提示候选纳入 `archive_path`，仍经 `trustedNodeArchivePath`
  白名单逐字校验，对象 key、路径穿越、其他工单包一律不展示。
  详见 [需求](docs/requirement/events/2026-11-16-日志收集结果态提示收敛.md)、
  [方案](docs/solution/events/2026-11-16-日志收集结果态提示收敛.md)、
  [任务](docs/task/events/2026-11-16-日志收集结果态提示收敛.md)。

### 日志收集可观测性与显示口径统一（2026-11-12）

- **不再出现「已完成 100% / 交付结论 未开始 / 包大小 —」并排**：平台按证据单点派生
  `phase` / `conclusion` / `conditions` 三维状态，管理端列表、统计、详情与客户面板共用
  同一份 `contracts/log_collect_display.json` 生成常量；统计五桶之和恒等于总数（响应模型
  强校验），`conditions` 不参与分母。已结束未交付 → `failed`「失败」，并带观察事实
  「未取到有效日志」；已交付但产物不可用/未核验 → `partial`「已交付 · 有疑点」；
  只有「已交付 + 交付证据成立 + 内容校验通过」才是 `success`「已交付」；
  未交付的终态任务不合成 100% 进度（显示「—」），避免「已完成 100% / 交付未开始」再次同屏。
- **四类新证据**：下发前分目标网络探测（稳定性/带宽/分级与客户提示）、P2 拉取/上传/代传
  逐阶段速率与 ETA、zip 中央目录内容探测（608 字节空壳包不再判成功）、采集进程日志
  `/sf/log/today/acli/` 全目录 `.log`（`acli.log`、`cmd_output/`、`plugins/<name>/`）回传云端。
  四类证据表均带 `trace_id` 唯一调用链，管理端四页签只读查看并审计读取。
- **写入权威收回**：客户端只提交 `node_observed` 事实，结论键为服务端保留键；历史
  零产物/过小包由 `database/data-migrations/065_log_collect_artifact_evidence_backfill.sql`
  写行内快照标注，不改 `status`，迁移内置不变量校验且可重跑。
- **部署边界**：平台侧合并即生效；bridge 证据上报还需 exe 重建流水线产出新 exe 并由客户
  现场重装，旧桥经能力位协商显式提示「桥接端版本较旧，暂无该数据」，不把缺失数据显示成
  0 或绿色成功。
  详见 [需求](docs/requirement/events/2026-11-12-日志收集可观测性与显示口径统一.md)、
  [方案](docs/solution/events/2026-11-12-日志收集可观测性与显示口径统一.md)、
  [任务](docs/task/events/2026-11-12-日志收集可观测性与显示口径统一.md)。

### 进程日志全终态与全设备采集（2026-11-23）

- **成功与失败任务都有进程日志**：采集从「只在成功终态触发」改为 `defer` 钩子三轮采集
  （`init` 下发后 / `terminal` 成功终态 / `terminal_failed` 失败或取消终态），目录为空也落
  `empty` 记录区分「没日志」与「没回传」；三轮证据共存，管理端标注轮次不隐藏。
- **覆盖集群所有设备**：按 create 时锚定的目标主机快照逐台 SSH 只读扇出（`acli.log` /
  `cmd_output` / `plugins`），发起节点始终纳入；跨主机共享 20 MiB 预算，单机失败隔离。
  此前 every 工单只有发起节点一份日志的缺口（staging 295/365 工单零日志）就此收口。
- **exec_id 不再丢失**：前端 WS 统一注入任务 ID，bridge 侧按 `case_id` 唯一回退兜底。
- **部署边界**：平台侧合并生效；bridge 改动需 exe 重建并由客户现场重装才能到达节点。
  详见 [方案](docs/solution/events/2026-11-23-进程日志全终态与全设备采集修复方案.md)、
  [任务](docs/task/events/2026-11-23-进程日志全终态与全设备采集修复任务.md)。

### 日志上传面板统计口径修复与失败归因收口（2026-11-12）

- **「传输中」不再被僵尸撑大**：原口径 `status 活跃 OR delivery_status 在途` 会把
  「采集早已 failed/completed/cancelled、交付却仍停在 queued」的会话算成在传——
  实测 53 个里 42 个是僵尸。新口径改为「采集活跃且交付未终结」或「采集未终态且交付在途」，
  前后端共用同一常量表；面板数字由 53 回到 11。
- **僵尸会话一次性订正**：迁移 061 把 42 条采集终态仍 `queued` 的交付会话置为 `failed`，
  写 `delivery_error`，并在 `detail.data_correction` 留存行内备份（原值全量，可据此回滚）；
  面板与告警不再永久虚高。
- **失败必有码**：64.4% 的失败任务原本 `error_code` 为空，根因不是某处漏写，
  而是归因没有唯一收口。现在在保存边界 `LogCollectService.attribute_failure()` 统一补码
  （有序规则表、只补空不覆盖），并新增 `LC-PLATFORM-010~013`；迁移 062 回填历史，staging 空码 76 → 0。
  详见 [需求](docs/requirement/events/2026-11-12-日志上传统计口径与僵尸任务清理.md)、
  [方案](docs/solution/events/2026-11-12-日志上传统计口径与僵尸任务清理.md)、
  [任务](docs/task/events/2026-11-12-日志上传统计口径与僵尸任务清理.md)。

### 自定义场景冗余配置收敛（2026-11-12）

- **不再把机器主键摆到界面上**：自定义场景列表删除「最后修改」列（原来第一行是创建时间、第二行原样打印内置管理员 UUID 的 `updated_by`），编辑抽屉删除「待审核 / 已审核」单选。列表只保留场景名称、标识、通道、条目数、版本、状态、操作。
- **同口径扩展到数据库**：迁移 060 物理删除 `log_collect_custom_scenario` 的 `review_state`（含 CHECK）、`created_by`、`updated_by`、`created_at`、`updated_at`，ORM 去掉 `TimestampMixin`；`revision` 版本化与 `enabled` 判定不变。操作者追溯仍由 `operation_audit`（含 `trace_id`）与结构化日志承担。
- **审计与测试守护**：网关透传的操作者继续写审计与日志，单测断言响应与落库参数不再含这 5 个字段，前端契约测试直接挂载真实面板断言无「最后修改 / 待审核」。
  详见 [需求](docs/requirement/events/2026-11-12-自定义场景冗余配置收敛需求.md)、
  [方案](docs/solution/events/2026-11-12-自定义场景冗余配置收敛方案.md)、
  [任务](docs/task/events/2026-11-12-自定义场景冗余配置收敛任务.md)。

### 默认场景两级页签与配置收敛（2026-11-11）

- **一个页面维护一个场景**：「默认场景清单」整页并入「默认场景」，10 个固定场景用横向二级页签平铺，
  只渲染当前场景的「场景概要 + 默认收集清单」；去掉搜索、筛选、说明 alert 与「新增场景」入口。
- **去掉替交互兜底的文字**：管理台四处说明型 alert、客户面板的目录来源/未维护/清单下发原理提示全部删除；
  失败原因、升级桌面桥、未保存确认等反馈保留。自定义场景标签现为「自定义场景」。
- **配置收敛**：物理删除零消费的审核态/审计时间与可由 `items` 推导的列（迁移 059）；
  `revision` 写进任务证据，清单读取降级不再静默；场景补录按 acli 白名单校验。
  详见 [需求](docs/requirement/events/2026-11-11-默认场景两级页签与配置收敛需求.md)、
  [方案](docs/solution/events/2026-11-11-默认场景两级页签与配置收敛方案.md)、
  [任务](docs/task/events/2026-11-11-默认场景两级页签与配置收敛任务.md)。

### 默认场景清单可编辑与逐槽位下发（2026-11-11）

- **默认场景也能改收集内容**：管理台「日志收集 → 默认场景清单」按 acli 模块
  （如虚拟机开机失败 `vm_start`）编辑默认收集的日志/配置文件；平台只存被改过的模块，
  未改的用平台快照，可一键恢复默认。客户侧默认场景会展示本次各场景实际清单与来源。
- **逐槽位语义**：云端按模块生成同名清单，经 bridge 备份并替换节点上对应的清单文件，
  再按该模块集合执行 `acli log_collect -m ...`；任一槽位写入失败即整轮回滚，
  成功/失败/取消终态都逐槽位还原。bridge 能力探测让旧版本明确报错，绝不静默按原清单收集。
- **下发契约修复**：`create` 消息补齐平台任务 ID 与唯一调用链，
  `invalid_task_id` 纳入 `LC-PLUGIN-014`；未启用覆写时行为零变化。
  详见 [需求](docs/requirement/events/2026-11-11-日志收集默认场景清单可编辑与任务ID修复需求.md)、
  [方案](docs/solution/events/2026-11-11-日志收集默认场景多槽位清单与任务ID修复.md)、
  [任务](docs/task/events/2026-11-11-日志收集默认场景多槽位清单任务.md)。

### 交付一致性与会话代际治理（2026-11-06）

- **会话绑定内容身份与代际**：`/deliver` 每次推进单调递增 `delivery_epoch`，
  连同可选 `archive_fingerprint` 写入会话 meta；同名换包、大小变化、代际变化
  一律自动 abort 旧会话并按新基线重建，不再要求用户手动重点「上传到平台」。
- **代际即 fencing token**：上传令牌签名包含当前代际，旧作业的迟到分片在
  新会话里自动 401 失效，避免两代字节被合并成同一个成品。
- **终态单一权威**：客户端 PATCH 不再能写 `delivery_status` / `delivery_error`
  等终态字段；relay success 由服务端一次性收敛 `status` / `error_*`，
  已 delivered 不可逆转为 failed。P1 归档核验走服务端权威入口。
- **结果未知不等于失败**：WS 通道断开与网关 503 同类，只提示不落库；
  会话分叉由前端自动重新量包、重签会话并重提作业（上限 2 次）。
- **旧作业不得复活**：bridge 侧 `Superseded` 标志 + membership 检查 + 各阶段
  `ctx.Err()` 守卫，杜绝 `context canceled` 被当成可恢复错误后重排复活。
  详见 [设计](docs/plans/2026-11-06-交付一致性-design.md)、
  [需求](docs/requirement/events/2026-11-06-交付一致性需求.md)、
  [方案](docs/solution/events/2026-11-06-会话代际与单一权威终态.md)、
  [任务](docs/task/events/2026-11-06-交付一致性修复任务.md)。

### 日志收集交付路径与「已采集完成」补交付（2026-10-27，2026-10-28 修正判据）

- **交付路径成为任务属性**：创建任务即落库 `upload_mode`（`acli_direct`=P1 直传日志服务器 /
  `bridge_relay`=P2 经平台中转），采集过程中即可在平台侧读到；P1 必须带 `remote_url`、P2 不得带，
  两者矛盾直接 422。P1 直传失败降级 P2 时写入 `detail` 审计，事后能区分"本来选 P2"与"被迫降级"。
- **交付结论只认唯一证据源**：P1 对平台零可观测，交付成功与否**只认节点报告的「发送成功」**，
  平台缺记录就补登 `delivered`，绝不让用户重传一个已被插件删除的包；
  P2 才看 `delivery_status` / `relay_status`。
- **包是否存在只认 `stat`**：`archive_path` 只说明"曾生成过"（P1 成功后插件自删、路径仍在报告里），
  补交付入口只在 bridge 返回 `archive_exists=true` 时出现。
- **补交付不阻塞新任务**：`completed` 节点任务与新的 `create` 不互斥，前置守卫只拦
  "节点上有未结束任务"，因此不会再出现"既不能新建、也补交付不了"的死锁。
- **交付状态与采集状态正交落地**：代传终态同时收敛 `delivery_status`，结果页能区分
  「已归档」「采集完成尚未交付」「包已移除」三种结论。
  详见 [需求](docs/requirement/events/2026-10-27-日志收集交付路径与补交付需求.md)、
  [方案](docs/solution/events/2026-10-27-日志收集交付路径与已采集包补交付.md)、
  [任务](docs/task/events/2026-10-27-日志收集交付路径与补交付任务.md)。

### Custom UI 工作区三栏自适应布局（2026-10-26）

- **中央会话 + 左抽屉 + 右终端按内容最小宽度统一分配**：新增
  `frontend/customer/src/utils/workspaceLayout.ts` 纯函数求解器，四态自动切换——
  无抽屉展开（中央 900 居中）、单抽屉侧滑（主区让位后居中）、双抽屉压缩
  （1920 下 570/560/790，终端可容 90 列）、窄屏覆盖（1366 及以下自动降级带遮罩）。
- **推挤成为默认，遮罩只在降级态出现**：原先要靠「钉住」手动取消遮罩才能边看会话边敲命令，
  现在推挤态默认透明穿透，`钉住` 开关随之移除。
- **抽屉内部随宽度换密度**：日志描述表 < 600px 退单列、表单 < 480px 标签置顶，
  字段名不再被压成一字一行。
  详见 [方案](docs/solution/events/2026-10-26-CustomerUI工作区三栏自适应布局方案.md)。
- **结果态以「产物位置 | 归档状态」收尾，压缩包大小改为可采集**：bridge 在进度查询时
  顺带 `stat` 压缩包字节数并回填；P1 直传后压缩包被插件自删、量不到时显示
  「未记录（直传后压缩包已删除）」，不再静默留空。
  详见 [说明](docs/solution/events/2026-10-27-日志收集结果态字段顺序与压缩包大小采集.md)。
- **中央区铺满、抽屉退出动画统一**：`max-width` 从外壳容器下沉到内容（顶栏通栏、
  消息限宽 860），单开抽屉时不再露出两条白色空白带；求解器不再在关闭态返回 0 宽，
  修掉左抽屉「收窄成一个按钮后凭空消失」的怪象，左右折叠表现一致。
  详见 [说明](docs/solution/events/2026-10-27-中央区铺满与抽屉退出动画统一.md)。
- **工作区面板化（抽屉 → flex 三栏）**：三块内容改成普通 flex 面板，删除 `el-drawer`
  与随之而来的遮罩穿透、主区 padding 让位、关闭态宽度归零等补偿代码；收起停在 48px
  图标条（VS Code 活动栏同款）而不是消失；顶部应用栏通栏 + 三栏 48px header 等高。
  详见 [说明](docs/solution/events/2026-10-27-工作区面板化重构.md)。

### 文档准确性治理与现行层阻断门禁（2026-10-26）

- **现行全量文档已归零**：`docs/`（除 `*/events/` 与 `docs/archive/`）及仓库根 `README.md`/`AGENTS.md`
  的失效引用从 158 条降到 **0**。自本次起，该层出现任何失效引用（死链/缺图/不存在的仓库路径）
  **不分存量/增量一律阻断 PR**；事件层与归档层仍只按本次改动行判定，存量仅警告——
  它们是史料，不得为了 CI 变绿而改写。
- **门禁自身修掉五类误判**（目录导航链接、行内代码里的语法示例、同行邻近的否定语境、
  `.gitignore` 刻意排除的路径、`status: archived` 文档），且每条豁免均逐条显式打印供审。
- **治理脚本自己不再无人检查**：分级判定抽成纯函数，回归测试 `scripts/ci/test_check_docs_rot_semantics.py`
  （34 项）首次登记进 `ci.yml` 的四处清单；教训记入 V-037。
  详见 [方案](docs/solution/events/2026-10-26-文档瘦身Wave3现行文档准确性治理.md)。

### DSH 诊断工作台集成（2026-10-22）

- **定位**：以容器服务方式部署 DSH（DeepSeek Harness `0.2.1-rc.2`），并在 Admin UI 内嵌「DSH诊断」页面（位于「可观测性」与「分类基线」之间），用于分析客户侧回收到 `/sf/log` 的 HCI 故障日志压缩包。
- **部署形态**：独立 Chart `hci-platform-dsh` + 独立 namespace `hci-dsh` + 独立 ArgoCD Application。Pod 内为双容器：dsh 主容器绑定 `127.0.0.1:3080`（上游在加载期直接拒绝 `0.0.0.0`），对外暴露由同 Pod 的 nginx 反代 sidecar 承担。对外路径 `/dsh`。
- **会话鉴权**：DSH 无匿名模式，进入必须携带一次性 launch token；该 token 由 api-gateway 的 `GET /api/dsh/launch`（`require_admin`）代持下发，admin-ui 仅用于 iframe 内嵌。token 每次 DSH 进程启动都会变化，故接口不缓存、实时拉取。
- **已知边界**：NetworkPolicy 默认关闭（当前 CNI 为 k3s 默认 flannel，不强制执行，开启只会制造假象）；客户日志为 `hostPath` 只读挂载，仅在当前单节点拓扑下有效；DSH 保留完整 Agent 能力（shell / ssh / computer-use），启用前须完成 LLM 凭证 Secret 配置。
- **离线格式能力（2026-12-15）**：DSH 受控工具新增 EVTX、ETL、ProcMon XML 的固定离线解析 Worker，结果进入 E 证据账本并接受 `hci_finalize` 来源复核；规则包中的 VDI skill 继续保持纯 Markdown，不携带分析脚本。实现、依赖锁定与测试见 [Windows 离线解析器](dsh/offline-tools/windows-log-tools/README.md)。
- **跨区域（深圳/马来）路由与元数据探测闭环（2026-12-18）**：DSH 企微桥接插件支持按工单号/群名精确识别 `GQ`（马来）与 `Q`（国内）工单并分流，国内 `Q` 单跳过马来探测；支持 `ControlMaster` 后台保活、Singleflight 并发去重、连续失败分级熔断及 Prometheus 指标暴露；`backend/log-server` 新增全局 Bearer 鉴权的只读 `GET /tickets/exists` 端点，供配置 `DSH_MY_METADATA_URL` 后实现毫秒级目录存在性探测。详见 [DSH 说明](dsh/README.md)。
  详见 [需求](docs/requirement/events/2026-10-22-DSH诊断集成.md)、[方案](docs/solution/events/2026-10-22-DSH诊断集成.md)、[任务](docs/task/events/2026-10-22-DSH诊断集成.md)。

### 可观测性与日志治理（2026-09-20）

- **terminal_bridge 本地日志**：desktop 模式默认在用户桌面 `HCI-TerminalBridge-Logs/` 落盘全量 JSONL，
  按 `case_id`/`exec_id` 隔离与关联，自动回采断链时仍可定位根因。
- **日志上传补采入口**：诊断未完成时 Custom-UI 提示上传本地日志，云端按 `event_id` 去重落库；
  入口受 `bridgeLogs.uploadEnabled` 开关控制，自动回采稳定后可关闭。
- **失败语义化**：执行结果回传强制携带 `error_type`（未连接/发送失败/等待超时/熔断等），
  熔断拒绝也产出终态 `tool_result`，杜绝工具卡片永久 running。
  详见 [需求](docs/requirement/events/2026-09-20-terminal_bridge日志治理与上传补采需求.md)、
  [方案](docs/solution/events/2026-09-20-terminal_bridge日志治理与上传补采方案.md)、
  [任务](docs/task/events/2026-09-20-terminal_bridge日志治理与上传补采任务.md)。

### v2.23.0 里程碑（2026-08-06）

- **KBD 错误链路与日志可观测性整改**：Signal 校验错误返回稳定错误码/字段定位；网关记录下游非 2xx 并透传诊断 ID；共享异常处理、HTTP 指标、结构化日志和管理台错误协议统一。详见 [整改方案](docs/solution/events/2026-08-06-KBD关键信号错误链路与日志可观测性整改方案.md) 与 [整改任务](docs/task/events/2026-08-06-KBD关键信号错误链路与日志可观测性整改任务.md)。

- **QKV/QFK 参数类型契约收敛**：`qkv_* .acquire.args.keyword` 严格为单个 string；多任务拆成多条 Candidate，数组仅用于 `match.pattern` 或 `extract.rows.include/exclude`。Prompt v2.3、迁移 023、稳定错误码和回归测试已同步。
- **QFK 完整输出 AI 提取**：完整日志先经确定性行选择与 Matcher 命中，再由 AI 在候选原文中提取值；返回值和引用物理行逐字回查。Matcher 与产出变量共用该契约，任一步失败不产出 Signal 或变量。
- **QFK 数值取值→判断统一**：threshold/delta/trend 在配置 AI numeric 时先从候选完整行取得经逐字回查的 `number`/`array<number>`，再执行确定性判断；Catalog 仍拒绝不支持的直接 predicate，Produce 保持原子写入且变量名唯一。
- **KBD Proposal/Expert 学习闭环**：当前 AI Proposal 与专家工作稿通过显式 baseline 配对；专家修改按稳定关键信号计数，AI 重抽不再误记为人工修改。不可变历史继续用于模型回归、评估和运行追溯，中间工作稿不默认进入训练样本。
- **关键信号抽取质量**：Prompt 和确定性后处理共同约束失败任务 `qkv_task`、QFK producer 下游消费、配置文件 matcher、多图证据和 120 秒默认超时；`qfk_system` 统一使用 `command + command_args`。
- **当前阶段**：代码级修复与本地回归完成；PR 合并部署后需在 dev 对 KBD30880 重新抽取验收 `1 qkv_task + 2 qfk_system`，并观察 QKV 类型错误码。
- **冷启动阅读路径**：[系统文档入口](docs/README.md) → [KBD 与关键信号统一入口](docs/solution/knowledge-base/README.md) → 按需阅读总览、运行流程、契约或[审核手册](docs/user-guide/KBD审核与信号配置-使用手册.md)；历史事件仅用于追溯。

### v2.1.4 更新说明（2026-06-11）

- **前置查询工具类别迁移**：将 `get_active_alerts`、`get_failed_tasks`、`get_vm_list`、`get_cluster_detail` 四个工具从 `scp` 类别迁移至 `acli` 类别，绑定 `usage_template` 指向 acli 原生命令，通过 bridge relay 执行 `acli --formatter json` 命令获取数据，不再依赖直接调用 SCP REST API。
- **`get_failed_tasks` 动态参数构建**：`executor.py` 中针对 `get_failed_tasks` 工具实现动态命令参数拼装，支持 keyword、code、vm_id、time、host、upid、limit 等过滤参数，根据用户传入的实参动态拼接 `acli task get -s failed` 命令行。
- **参数 Schema 补全**：四个工具的 `parameters_schema` 全面对齐 acli 命令行参数定义，移除冗余旧参数，补充可选 `node_ip` 等通用参数。
- **工具执行契约增强落地**：`bash_exec` 已升级为必须指定容器；新增 aCLI catalog 本地快照与执行前语义校验；修复双通道失败时真实 `stderr` 被解析异常覆盖的问题；工具管理新增后端校验接口。入口：[方案文档](docs/solution/events/2026-06-11-bash_exec容器化契约与工具调用前置校验方案.md)。

### v2.1.3 更新说明（2026-05-30）

- **AI 空白气泡终极消灭**：修复 `conversations.py` 路由中由于 `asyncio.wait_for(..., timeout=0.1)` 导致的 AI 响应彻底被秒杀的问题。原设计在流式迭代中每隔 0.1s 轮询一次大模型响应，由于 TTFT（首字延迟）必然大于 0.1s，导致每次迭代都向大模型网络调用强行发送 Cancel 信号，从而彻底摧毁和终止了异步生成器，引发静默 DONE 产生空白气泡。重构为**非阻塞的并发 `merge_queue` 生产者-消费者队列模式**，首个 Token 在 0.1s 以上响应时依然流程完整接收。并在 `finally` 阶段加入了严密的协程取消与回收机制，100% 杜绝悬挂任务与内存泄露。
- **HTP 意图卡片确认无响应与高亮修复**：解决 HTP Agent S0 阶段由 TriageAgent 产生的候选意图确认气泡在点击时无反应的问题。对于 `intent_selection` 类型的卡片，前端绕过 ops-agent 独有的 `interactive-response` ACP 接口，直接映射为圆圈数字发送常规 message 触发下一轮状态机，并在请求体中透传 `metadata` 到后端；后端 conversations 路由及服务接收并在 PostgreSQL 中持久化该 metadata，实现了 100% 的高亮状态置灰高保真以及刷新历史后数据恢复的一致性。

### v2.1.2 更新说明（2026-05-29）

- **AI 空回复修复**：修复 Helm ConfigMap 中 `llmApiKey` 模板渲染 Bug。使用 `printf` 语法正确渲染默认 Assistant Registry JSON 中的 API key，解决由于 `provider_api_key` 字面量渲染引发 DashScope `400 Bad Request` 导致前端返回空聊天气泡的问题。
- **GLM-5 流式解析修复**：`ai_client.py` 流式 SSE 解析新增对 `reasoning_content` 字段的处理。GLM-5 等 reasoning 模型在流式输出时，思维链阶段 `delta.content` 始终为空，只有 `delta.reasoning_content` 有内容，导致 `got_first_token` 永不置位，误触发"空流"错误。修复后正确识别思维链 token，防止误判为空流而中断。

### v2.1.1 更新说明（2026-04-24）

- **SSH UX 修复**：修复 Copilot Review 提出的 15 个代码质量问题
  - SshFormSection 使用本地副本模式避免 props 直接修改
  - CaseCreateDialog 进度条步骤顺序调整为 SSH认证→创建工单→采集环境
  - alert/task JSON 解析兼容包装对象格式 {alerts:[...]}
  - console.log 替换为 devLog（生产环境自动禁用）
  - 弹框打开时根据 bridgeStatus 重置 viewState
  - environmentApi.upsert 移除冗余字段（case_id/env_type 已在 URL path 中）

---

## 系统架构

```
用户层（Web Client）
    ↓ WSS/HTTPS（Traefik sticky session）
网关层 API Gateway :8000
    OTel Span 生成 · W3C Trace 传播 · WebSocket 管理 · 限流
    ↓
服务层：
  ├─ Case Service         :8001   工单生命周期（6 态状态机：created/confirmed/resolved/closed/in_progress/cancelled）
  ├─ Conversation Service :8002   S0-S6 诊断状态机 · P4 ReAct 引擎 · 3-Tier Prompt 组装 · SSE 流式
  ├─ Scheduler Service    :8003   AI Pod 池调度 · Redis 状态持久化 · 断线重连恢复
  └─ KB Service           :8004   BM25+向量混合检索 · SOP 外键路由 · pgvector（开发中）
    ↓
AI 层（Pod Pool）：
  OpenClaw :18789  → Z.AI GLM（AssistantRegistry 配置化注册，可扩展多助手）
    ↓
数据层：
  PostgreSQL 15（全表 trace_id · pgvector · Alembic 迁移）
  Redis 7（Pod 分配状态 · AOF 持久化）

可观测性：
  Tempo ← OTLP ← 各服务 OTel SDK
  Loki  ← Grafana Alloy ← Container stdout（含 TTFT 首 Token 延迟）
  Grafana → Trace↔Log 双向钻取 · AlertManager 告警（4 组 10 条）
  Langfuse → LLM 运行指标监测与 Prompt 执行追踪
```

### 诊断状态机（v6.3）

```
case.status（业务合同层）：  created → confirmed → resolved → closed
                                                ↘ in_progress（人工接管）
                          任意 → cancelled（/close · 超时 · 管理员）

conversation.diagnostic_stage（AI 推理层）：
  S0 意图识别 → S1 故障定位 → S2 假设生成 → S3 验证执行 → S4 根因确认 → S5 方案输出 → S6 验证闭环
                                                                                         ↓
                                                                            A=resolved · B=回退S1 · C=in_progress
```

两层状态**正交独立**，仅在 5 个同步点联动。详见 [docs/solution/架构设计.md §9](docs/solution/架构设计.md)。

---

## 快速开始

### 环境要求

| 项目 | 版本 |
|------|------|
| Python | 3.12+，包管理用 `uv`（必须） |
| 前端包管理 | `pnpm`（必须） |
| 容器 | Docker & Docker Compose |
| 数据库 | PostgreSQL 15 · Redis 7 |
| 生产集群 | K3s v1.28+（推荐 WSL Ubuntu 24.04）|

### 方式一：Docker Compose 本地开发

```bash
# 1. 配置环境变量
cp .env.example .env
# 填写 ZAI_API_KEY 和 OPENCLAW_GATEWAY_TOKEN

# 2. 启动业务栈（含 OpenClaw）
docker compose --env-file .env -f deploy/docker/docker-compose.yml up -d --build

# 3. 启动可观测性栈
docker compose --env-file .env -f deploy/observability/docker-compose-obs.yml up -d

# 4. 访问服务
#   Customer UI : http://localhost:3001
#   Admin UI    : http://localhost:3002
#   Grafana     : http://localhost:3000  (admin/admin)

# 5. 端到端验证
bash scripts/tools/docker-e2e-test.sh
```

### 方式二：K3s + ArgoCD GitOps（生产推荐）

项目采用**双仓模型**：本仓库负责代码与 CI，`hci-platform-env` 仓库存储 Helm values。
CI 构建镜像推至 `ghcr.io`，向环境仓库提交 dev 晋级 PR，ArgoCD 自动同步。

Helm Chart 分四层，**按顺序部署**：

| Chart | 内容 | ArgoCD App |
|-------|------|------------|
| `hci-platform-infra` | StorageClass · ClusterRole（集群级，仅首次）| `local/hci-platform-infra-dev.yaml` |
| `hci-platform-data` | PostgreSQL · Redis（prune:false 保护 PVC）| `local/hci-platform-data-{dev,staging,prod}.yaml` |
| `hci-platform-obs` | Loki · Tempo · Grafana · Prometheus · Langfuse | `local/hci-platform-obs-{dev,staging,prod}.yaml` |
| `hci-platform` | 业务微服务 + 前端 | `local/hci-platform-{dev,staging,prod}.yaml` |

```bash
# 首次部署（按顺序）
kubectl apply -f deploy/gitops/argo-apps/local/hci-platform-infra-dev.yaml
kubectl apply -f deploy/gitops/argo-apps/local/hci-platform-data-dev.yaml
kubectl apply -f deploy/gitops/argo-apps/local/hci-platform-obs-dev.yaml
kubectl apply -f deploy/gitops/argo-apps/local/hci-platform-dev.yaml

# 验证
bash scripts/ops/k3s-verify.sh
```

> **应急通道**：`bash scripts/ops/k3s-release.sh` 可绕过 GitOps 快速修复，使用后需通过 ArgoCD Sync 对齐。

---

## 文档索引

完整文档入口：[docs/README.md](docs/README.md)

| 分类 | 文档 |
|------|------|
| **架构** | [docs/solution/架构设计.md](docs/solution/架构设计.md) · [数据库设计.md](docs/solution/数据库设计.md) · [接口设计.md](docs/solution/接口设计.md) · [可观测性设计.md](docs/solution/可观测性设计.md) |
| **服务设计** | [工单设计.md](docs/solution/case/工单设计.md) · [对话设计.md](docs/solution/conversation/对话设计.md) · [AI助手设计.md](docs/solution/agent/design/agent设计.md) · [知识库设计.md](docs/solution/knowledge-base/知识库设计.md) |
| **前端设计** | [客户端设计.md](docs/solution/custom-ui/客户端设计.md) · [管理台设计.md](docs/solution/admin-ui/管理台设计.md) |
| **部署** | [部署指南.md](docs/deploy/部署指南.md) · [部署设计.md](docs/deploy/部署设计.md) · [发布指南.md](docs/deploy/发布指南.md) · [部署管理规范.md](docs/deploy/部署管理规范.md) |
| **测试** | [测试指南.md](docs/verify/测试指南.md) · [硬盘坏道 Live E2E Smoke 运行手册](docs/verify/evaluation/硬盘坏道LiveE2E运行手册.md) |
| **需求** | [需求说明.md](docs/requirement/需求说明.md) |
| **避坑指南** | [部署类 pitfalls](docs/deploy/pitfalls/_index.md) · [验证类 pitfalls](docs/verify/pitfalls/_index.md) |
| **规范** | [文档管理规范.md](docs/文档管理规范.md) |

---

## 项目状态

### ✅ 已完成

**核心功能**
- 全部微服务基础框架：API Gateway · Case · Conversation · Scheduler
- v6.3 双状态机：`case.status`（6 态）+ `conversation.diagnostic_stage`（S0-S6）
- S0 意图识别：198 分类列表注入 · category_id 提取 · S1 三轨路由
- S6 验证闭环：pending_resolution · 三选项（A/B/C）· 断线重连恢复
- P4 ReAct 引擎：`pending_confirm` 高危操作拦截 · `react_state` 断点快照
- 数据库 Schema + Alembic 版本迁移（migration v6.3 全量落地）
- 前端双应用：Customer 对话式 UI + Admin 管理控制台（Vue 3 + TypeScript）
- Docker Compose 本地全链路协同（SSE 打字机 E2E 验证通过）
- K3s Helm 生产部署（Traefik Ingress · PDB · 反亲和 · TLS）

**可观测性**
- OpenTelemetry 全链路追踪（Trace 瀑布图 + Loki 日志关联）
- TTFT 首 Token 延迟结构化日志 + `/pool-metrics` 实时指标
- AlertManager 告警规则（4 组 10 条：服务宕机 / 高延迟 / DB 连接 / Pending 积压）

**工程化**
- GitHub Actions CI：lint · 单测（覆盖率 ≥ 60%）· 集成 · Helm lint · 安全扫描 · 文档治理
- 镜像推至 `ghcr.io`，Trivy HIGH/CRITICAL 阻断
- GitOps 双仓模型：dev + staging 自动晋级 PR，prod 手动审批
- 硬盘坏道 Live E2E Smoke（L3 跨层契约缝隙回归，发布前 gate）：`make live-e2e-disk-badtrack`（见运行手册）
- pre-commit hooks：ruff · prettier · detect-secrets
- release-please CHANGELOG 自动化（Conventional Commits）

### ⏳ 进行中

- KB Service：RAG Pipeline 代码落地（`feature/knowledge-rag` 分支）
- `data-pipeline/kbd` → kb-service API → `kbd_entry` 入库流程联调
- Scheduler Redis 集成测试（fakeredis）

---

## 目录结构

```
hci-troubleshoot-platform/
├── backend/                   # 后端微服务
│   ├── api-gateway/           # API 网关 :8000（含 SSH 终端、终端操作录制）
│   ├── case-service/          # 工单服务 :8001
│   ├── conversation-service/  # 对话服务 :8002
│   ├── scheduler-service/     # 调度服务 :8003
│   ├── kb-service/            # 知识库服务 :8004（开发中）
│   └── shared/                # 共享模型、数据库、工具
├── frontend/                  # 前端双应用（Vue 3）
│   ├── customer/              # Customer UI :3001
│   ├── admin/                 # Admin UI :3002
│   └── shared/                # 共享组件
├── deploy/                    # 部署配置
│   ├── docker/                # Docker Compose
│   ├── helm/                  # 四层 Helm Chart
│   ├── gitops/                # ArgoCD Application 定义
│   ├── observability/         # Loki·Tempo·Grafana 配置
│   ├── claw-configs/          # OpenClaw 助手配置
│   └── env/                   # 环境变量模板
├── database/                  # 数据库迁移脚本与种子数据
├── adapters/                  # CLI-to-OpenAI 适配器（NanoClaw·NanoBot）
├── terminal_bridge/           # SSH 终端代理（Go）
├── scripts/                   # 运维与工具脚本
│   ├── ci/                    # CI 质量门禁脚本
│   ├── dev/                   # 本地开发辅助
│   ├── ops/                   # K3s 运维操作
│   ├── tools/                 # 测试工具
│   ├── kbd/                   # 知识库数据导入
│   └── evaluation/            # 意图识别评估脚本（intent_eval.py · test_sse.py · write_ai_response.py · write_intent_to_excel.py）
├── tests/                     # 集成测试
└── docs/                      # 文档（见 docs/README.md）
    ├── requirement/           # 需求文档
    ├── solution/              # 架构与服务设计
    ├── task/                  # 当前任务跟踪
    ├── deploy/                # 部署文档 + pitfalls
    ├── verify/                # 测试文档 + pitfalls
    └── archive/               # 历史归档
```

---

## 技术栈

| 层 | 技术 |
|----|------|
| 后端 | FastAPI · Python 3.12 · SQLAlchemy 2.0 · asyncpg · Pydantic v2 |
| 前端 | Vue 3 · TypeScript · Vite · Element Plus · pnpm |
| 数据 | PostgreSQL 15 · pgvector · Redis 7 |
| AI | OpenClaw Gateway :18789 · Z.AI GLM |
| 基础设施 | Docker Compose（开发）/ K3s + Helm + ArgoCD（生产）|
| 镜像仓库 | ghcr.io（GitHub Container Registry）|
| 可观测性 | OpenTelemetry · Tempo · Loki · Grafana Alloy · Grafana |
| CI/CD | GitHub Actions · release-please |

---

## 作者

**tom**（需求设计）| **Claude** + **Codex** + **Gemini** + **OpenCode**（代码实现）
