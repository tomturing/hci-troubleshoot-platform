---
name: ai-troubleshoot
description: HCI 工单日志自动排障流水线，是 DSH 诊断实例的默认诊断路径。当会话已绑定工单日志目录（如企业微信群绑定 /data/tickets/<工单号>），或用户要求对某个工单做故障排查/日志分析时使用：首轮先给出「初始排查计划」，再基于平台已同步的工单日志包完成场景匹配、并行日志检索、KB 案例匹配、环境健康度采集与结构化诊断报告。普通问答、与工单无关的提问不要启用。
user-invocable: true
metadata:
  version: 1.2.1
---

# HCI 工单日志自动排障（DSH 诊断部署版）

给定工单号 + 问题描述，对**平台已同步到本地的工单日志包**执行：场景匹配 → 并行日志检索 → KB 案例匹配 → 环境健康度 → 结构化诊断报告 → 经验沉淀。

## 本部署的边界（先读，避免做无效动作）

| 事项 | 本部署的约定 |
|---|---|
| 日志来源 | 平台 `ticket-sync` 已把工单包解压到 `AT_TICKET_ROOT`（默认 `/data/tickets/<icare-id>`），**只读**。不做 SCP/FTP 抓取，不解压 |
| 工单不在本地 | 同步后的工单目录有保留期，过期会被清理。目录不存在时**直接告知用户到管理台「DSH诊断」页顶部的工单同步面板点击「同步日志」**，不要尝试自行拉取 |
| 代码分析 | **未接入代码仓库**。阶段 3 关闭；日志里的 `File.pm(func):line` 只作为“代码位置热点”写进报告，不做源码分析，不要猜测源码 |
| 调用方式 | 本部署的默认诊断入口：会话绑定了工单目录、或用户要求排障时直接用（无需 `/ai-troubleshoot`）。普通问答不要启用 |
| 产物位置 | 报告写 `AT_REPORTS_DIR`（默认 `/work/ai-troubleshoot/reports/<icare-id>/README.md`），不写回技能目录与工单目录 |
| 运行时依赖 | `bash` + `python3`（仅标准库）。不要 `pip install`，不要安装任何软件 |

## 阶段 0：首轮先出「初始排查计划」（硬要求）

企业微信等通道要求：**绑定工单后的第一条可见回复必须先给出初始排查计划，且在任何日志/文件/编排工具调用之前**。顺序固定为：

1. 只依据用户描述与工单绑定信息（工单号、`/data/tickets/<icare-id>`）推断，**不要为了写计划先去跑工具**；
2. 输出下面的结构，三个标题**逐字保留**：

```markdown
## 初始排查计划

### 诊断起点
- 故障现象：<用用户原话归纳，一句话>
- 诊断对象：<主机 / 存储 / 网络 / 虚拟机等，描述能确定的就写明>

### 云小服 初步推测
| 可能原因 | 验证目标 | 区分判据 |
|---|---|---|
| <原因 1> | <该查哪些日志或指标> | <哪条证据能证伪它> |
| <原因 2> | ... | ... |
```

3. 计划发出后**立刻**执行下面的「一键入口」，不要停下来等用户确认；
4. 同一个诊断问题只出一次计划：追问、质疑、补充日志、继续排障都沿用已有计划，只说明本轮复核重点；只有用户明确以“新问题：/新的故障：/重新开始诊断：”开头才重新出计划。
5. 计划末尾固定加一行，让现场能确认走的是技能而非旧协议：

```
> 已加载 ai-troubleshoot 技能 v1.2.1，按「场景匹配 → 并行检索 → 报告」执行。
```

> 计划是对排查方向的承诺，不是结论。后续证据与计划不一致时，以证据为准，并在报告里写明改判理由。

## 一键入口

```bash
bash <skill-dir>/scripts/bin/parallel_orchestrator.sh -i <icare_id> -d "<问题描述>" [-k <关键词>] [-e <错误码>] [-t "<故障时间>"] [-H <故障主机>]
```

输出一份 JSON：`stage1`（工单就绪/版本/集群）、`stage2`（报错、代码位置热点、KB、环境健康度）、`similar_cases`（历史相似案例）、`next_action`（本部署只会是 `vm_start` 或 `report_only`）、`dispatch_hint`、`warnings`。

`next_action=vm_start` 时先走 `references/stages/vm-start.md`；否则直接生成报告。

## 阶段 4：报告契约与取证收敛（硬要求）

### 4.1 报告必须用技能模板

- 交付物固定为 `AT_REPORTS_DIR/<icare-id>/README.md`。
- 章节与顺序**必须**照 `templates/report.md`：`一、基本信息`、`二、问题描述`、`三、日志分析`（3.1 匹配日志条目 / 3.2 调用链分析）、`四、根因分析`（4.1 直接原因 / 4.2 根本原因 / 4.3 影响范围）、`五、解决方案`、`六、操作步骤`、`七、相关配置`、`八、类似案例`。
- **不要**另起"排查结论 / 核心证据 / 下一步建议"这类自制结构：编排产物的 `stage1` 填基本信息与环境，`stage2.matched_logs` 与 `errors` 填日志分析，`stage2.code_refs` 作为代码位置热点，`stage2.matched_kbs` 填类似案例，`similar_cases` 补充历史案例，`stage2.environment_health` 填环境健康度。
- 没证据的字段写"未采集 / 未覆盖 / 不适用"，如实标注；不要编造，也不要为了补全而无止境取证。

### 4.2 取证收敛（默认只补查必要项）

- 编排器已经完成场景匹配、按索引的并行检索、KB 匹配与环境健康度。**不要重复**做全目录遍历，也不要对同一批文件重跑同样的关键词搜索。
- 编排完成后，只允许针对"区分竞争解释"的关键疑点做定点补查：**最多 3 个疑点、累计不超过 15 次工具调用**；到达上限就用现有证据出报告，把剩余未知写进"证据缺口"。
- `warnings` 里"本部署未接入代码仓库"属预期边界，直接写进报告，不要反复尝试源码分析；`next_action=report_only` 时不要再找 vm_start 相关材料。

### 4.3 交付节奏

- 群里只发两条可见消息：**初始排查计划** 与 **最终报告摘要**（结论、3~5 条核心证据、证据缺口、附件）。
- 报告文件用 `wecom_send_file` 以绝对路径发送，不要把报告全文贴进聊天。

## 工单包布局（与原始技能假设不同）

```
/data/tickets/<icare-id>/
├── _members                  集群成员（节点数/在线数/仲裁）
├── log_list.json             采集清单（哪些脚本采了日志）
├── collect_record.txt
└── sp_<管理IP>/
    ├── etc/ boot/ tmp/                           版本、固件等环境信息
    ├── sf/log/<N>/                               旧包形态：<N> 是日志分区编号（样本为 26、23），不是日期
    ├── cfs/<组件>/                               旧包形态：组件配置与状态快照
    └── cmd-output/<采集任务>/                    新包形态：多出这两层，内容同上
        ├── sf/log/<N>/sfvt_vtpdaemon.log、sfvt_qemu_<vmid>.log、portal-service.log ...
        └── cfs/<组件>/
```

- 实测两种形态：新包 `sp_<ip>/cmd-output/log_vs_<ip>_20261201-20261202/sf/log/1/sfvt_qemu_<vmid>.log`，旧包 `sp_<ip>/sf/log/26/sfvt_vtpdaemon.log`。**嵌套层数不固定**，脚本一律用 `find <工单目录> -name '<文件名>'` 递归定位，不要按固定深度拼路径。
- 一个工单通常有多台主机（多个 `sp_<ip>`），同一文件名会出现多次；按 `sp_<ip>` 区分来源主机，报告里要写明是哪台节点的日志。
- 工单只包含采集场景覆盖到的日志（例如网络类工单没有 `vtpdaemon`）。某类日志找不到属正常，如实写“未采集”，不要推断内容。

## 流水线

```
阶段 0  输出初始排查计划（先于任何工具调用）+ 提取 icare-id / 描述 / 关键词 / 错误码 / 故障时间 / 主机
阶段 1  校验工单目录 + 收集版本/补丁/集群规模            （并行）
阶段 2  场景匹配 → 按日志索引并行检索 → KB 匹配 → 环境健康度（并行，含兜底全搜）
阶段 2.5 分流：vm_start | report_only
阶段 2.7 BM25 检索历史相似案例
阶段 4  按 templates/report.md 生成报告
自进化  run_evolution.sh（四层，失败不阻塞）
```

阶段细节、各 Agent 返回契约与兜底策略见 `references/pipeline.md`。

## 环境变量（由部署方注入，一般无需手动设置）

| 变量 | 默认 | 含义 |
|---|---|---|
| `AT_TICKET_ROOT` | `/data/tickets` | 工单目录根（只读） |
| `AT_DATA_DIR` | `<skill-dir>/assets/data` | KB 案例库、日志索引、根因库所在的数据目录；首次运行自动从包内播种 |
| `AT_REPORTS_DIR` | `<skill-dir>/reports` | 报告输出目录 |

详见 `references/configuration.md`。

## 脚本速查表

全部位于 `<skill-dir>/scripts/`，按脚本自身位置推导包根，可整体放到任意路径运行。

```bash
S=<skill-dir>/scripts/bin

# 一键编排（阶段 1+2+相似案例）
bash $S/parallel_orchestrator.sh -i <icare_id> -d "<描述>"

# 拆步执行（调试/降级）
bash $S/stage1_parallel_fetch.sh -i <icare_id>                   # 校验工单目录 + 环境
bash $S/stage2_parallel_search.sh -i <icare_id> -v <version|unknown> -d "<描述>" [-k 关键词] [-e 错误码]
bash $S/env_health_check.sh -i <icare_id> [-t "<故障时间>"] [-H <故障主机>]

# 相似案例 / 自进化
bash $S/search_similar_cases.sh -d "<描述>" -k 3 [-o out.json]
bash $S/run_evolution.sh -i <icare_id> -d "<描述>" [-r 报告路径] [-s stage2_json]
```

> `run_evolution.sh -s` 需要的是编排器输出里的 **`stage2` 子对象**（扁平结构），不是整份编排器 JSON。

## 关键约束

- **主日志与历史日志都要搜**（`*.log.1`、`*.log.2.gz`），否则证据不全
- **报告按模板**：章节以 `templates/report.md` 为准，不自制结构（见阶段 4.1）
- **取证有上限**：编排后定点补查 ≤3 个疑点 / ≤15 次工具调用，然后出报告（见阶段 4.2）
- **只读**：不修改、不删除工单目录；不在技能目录内写报告
- **不编造**：日志未采集、黑盒指标缺失、版本未知，都在报告里如实标注
- **自进化只写数据目录**（KB 草稿进 `cases/drafts/`，需人工转正；索引改进记录写 `hci-logs-reference-changelog.md`），不改技能包内的参考指令
- 报告完成后调用 `run_evolution.sh`；失败不影响报告交付

## 按需加载 references

| 需要 | 加载 |
|---|---|
| 流水线各阶段细节 / Agent 输入输出契约 / 兜底全搜 / 降级 | `references/pipeline.md` |
| 阶段子流程：开机故障 / 报告生成 | `references/stages/routing.md` |
| 开机故障细分（镜像忙 / 启动超时） | `references/scenarios/routing.md` |
| 各场景应查哪些日志、搜索模式、工单包布局 | `references/hci-logs-reference.md` |
| 日志索引结构化配置（35 日志 × 16 场景） | `assets/data/log_index.json` |
| KB 案例库与错误码映射 | `assets/data/cases/README.md`、`assets/data/cases/by-error-code.md` |
| 服务端口对应 | `references/aCloud端口分配.md` |
| 四层自进化机制与产物格式 | `references/evolution.md` |
| 环境变量与目录约定 | `references/configuration.md` |

## 输出

- 诊断报告：`AT_REPORTS_DIR/<icare-id>/README.md`，结构见 `templates/report.md`（基本信息 / 环境 / 关键日志 / KB 匹配 / 代码位置热点 / 环境健康度 / 根因 / 解决方案 / 错误码汇总）
- 案例模板：`templates/case.md`
- 交付：把报告路径告诉用户；在会话支持附件的渠道（企业微信）下，报告以文件形式送出
