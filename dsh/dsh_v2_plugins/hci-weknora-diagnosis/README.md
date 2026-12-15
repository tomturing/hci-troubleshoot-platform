# HCI 诊断（WeKnora）插件

2026-12-10 源码增量提供 `support_bundle_map` 合包盘点、`support_packet_analyze` 离线抓包读取和 `support_dump_analyze` 离线转储读取。2026-12-15 增加 `support_evtx_analyze`、`support_etl_analyze`、`support_procmon_analyze` 三个 Windows 二进制格式离线工具；这些分析与现有 E 账本、重启恢复、报告提交时的来源复核及企微正式取证识别共用同一授权范围。同日移除 `support_vdi_check` 和 `dsh/offline-tools/vdi/`，VDI 日志由 DSH 读取规则包 skill 文档并结合当前工单材料分析，文本用 `support_search` / `support_read`，二进制格式用对应的 `support_*_analyze`；规则包中的 VDI skill 仅保留 Markdown 与只读参考资料，不包含 Python/Shell 分析脚本。工具由主 Agent 按需使用，也可经现有受控 workflow 委派。相关源码、规则包与验收见[融合业务设计](../../hci-diagnosis-design/business-design.md#13-hci-与-vdi-离线日志融合业务设计)及[离线专项源码](../../offline-tools/README.md)。发布镜像需为 Linux amd64。

2026-12-13 增加 `support_collect_manifest`，只读汇总 ticket-sync 直接产物或合包 `hci/` 下的 `log_list.json`。输出按节点列拷贝、命令、脚本动作及失败数，跳过顶层统计字段；它用于定位采集缺口，结论所需原文仍由 `support_read` 回读。两种 HCI 根目录的分类逻辑由 `support_bundle_map` 共用。

状态：工作树 `package.json` 声明 0.3.7，2026-12-10 源码增量；部署版本需单独核验。该目录是当前用于替代旧 `hci-diagnosis/` 实现及其
`hci-offline-diagnosis-bundle` 的新插件；旧目录不修改、不删除，仅作历史对照。部署时只加载一个 HCI Bundle。

0.3.0 增加工单证据 fail-closed、面向大支持包的 pattern 优先搜索、多关键词覆盖状态、超长行续读、案例精确查找、SQLite 案件/报告/Outbox 持久化，以及已回读案例链接门禁；HCI Preset 不再暴露 Shell 和通用文件工具。

0.3.1 修复多关键词搜索输出中的 `undefined` 非 JSON 字段、Agent 作用域无法取得全局案件核心，以及备份清理故障漏查 vtpperlproxy 区分性错误的问题。

0.3.2 增加可见初始计划门禁：默认先允许一次 WeKnora 快速案例检索和少量支持包/规则盘点，
随后计划必须先列「### 诊断起点」，再同时列出「### 云小服 初步推测」与「### 案例候选」，
正式取证仍由 Harness 基于现场证据完成。
已绑定工单的企微群必须先展示计划；“迁移卡住原因”等未命中通用诊断关键词的措辞也不能绕过计划门禁。
企微群的正式工具调用还须等待计划发送成功并写入持久交付状态；预检工具采用有界允许清单，其他工具默认阻断。
新增受控规则知识读取、tar/tar.gz/tar.zst 成员盘点/搜索/回读和 SQLite 只读查询；支持包目录盘点按
案件缓存。案例正文的“来源”字段可作为原始链接，evidence status 在引用字段缺失时提前报错。

0.3.3 新增 `rule_asset_inventory` / `rule_asset_read`，只读访问当前会话物化规则包的
`assets/` 参考脚本与数据表；资产不能越界、不能执行，也不登记为现场 E 证据。现场日志仍只由
`support_*` 工具读取，避免把规则源码误当成客户现场事实。

当前架构是受控多 Agent：根 Agent 可以通过前台 workflow 委派独立只读任务，子 Agent 只能访问当前工单的证据/知识工具，不得再次委派或收尾。这里的边界是任务作用域和职责分工，不是“只能使用单 Agent”。

## 当前落地范围

- Preset `hci-weknora` 保留通用交互与上下文能力；根 Agent 可通过 workflow 编排最多两个并发、单次最多 20 个 fork 子 Agent。直接委派及无范围 Shell/文件工具被拒绝。
- 知识工具复用官方 `@wxg-prc-cpg/dsh-weknora@0.1.0`。
- 阶段一默认调用 `HCI 案例排查助手`，需要跨案例补查时调用 `HCI 案例深度研判助手`。可按部署或单条机器人消息关闭这两个阶段一案例检索工具。
- 阶段二直接检索 `test` 并回读方案候选。同一文档多个 chunk 只占一个 TopN，默认回读 3 个不同案例。
- 支持包工具改为 Bundle 内原生 Node 工具，不依赖旧插件的 Python MCP；0.3.2 可流式读取 tar 系列归档和只读查询 SQLite，不把归档完整解压到磁盘。
- 规则包知识通过独立只读工具访问，不登记为现场 E 证据；HCI Preset 继续禁止通用 Shell/文件工具。
- 保留 WeCom 工单目录绑定、Session BI 独立的规则/分析目录物化、内部 E 取证标识和 `hci_finalize` 门禁；E 工具不从物化目录取证。子 Agent 仅能使用当前工单的只读证据与知识工具，根 Agent 负责最终判断和报告。
- WeCom 绑定从持久用户标记恢复，E 工具只读取真实案件目录；HCI preset 禁用无范围的 shell/文件工具。
- 子 Agent 从活动根会话读取工单绑定和本轮检索开关，其 E/K 回读记录汇入根 Agent 会话内账本。根 Agent 的 `hci_evidence_status` 检查回读覆盖；确认型结论必须展示当前支持包的相对路径及回读原文，不展示 E 哈希标识或来源行号。路径中的 IPv4 仍由 ip-redactor 脱敏。
- 提供可恢复的 v3 Markdown 导入脚本。

当前门禁以 Session 中的诊断问题为边界持久化计划及 E/K 账本，尚不等同跨 Session 的全局案件核心。WeKnora 文档 ID
作为本阶段 K 回读和校验标识；最终报告展示原始案例名称，并把原始案例 ID 渲染为指向回读正文“原文链接”的 Markdown 超链接，不展示内部 `knowledge_id` 或案例行号。原始 ID 从回读正文的“案例ID”字段或导入标题前缀提取，缺失时不得用内部 ID 冒充；原文链接缺失时不得编造。稳定 `asset_id/revision`
已写入导入元数据，下一阶段再接入持久化 K 登记表。

## 0.3.4 多轮接续与证据校验

- 追问、质疑、补证和继续复用当前问题的计划；仅用户独立声明行 `新问题：` / `新的故障：` / `新诊断问题：` / `重新开始诊断：` 建立问题边界。没有明确边界时不靠关键词猜测切换。计划前额度按问题重置，检索开关按最新真实用户消息覆盖；关闭检索时不要求案例候选。普通 DSH 使用相同边界语义。
- `diagnosis_state` 保存活动问题、有效计划、E/K 引用、候选取舍及逐条判断。进程恢复先读该状态，旧会话没有状态时只从本问题实际工具事件恢复，不从模型摘要生成证据。此版本按同一 Session 接续，不承诺跨渠道唯一活动 Run。
- `hci_evidence_status(candidate_decisions=[...])` 可将有理由的无关候选解除回读要求。采用及关键排除项仍需回读，后续检索保留这些义务；历史未采用搜索不无限累计。
- `hci_finalize` 保留旧参数，新增 `output_kind=answer|report` 和 `claims`。confirmed/probable/multiple 必须逐条提交判断原句、实际对象、层级、时间依据、支持/反对证据及限制；`answer` 校验局部答复，不生成完整报告修订。有本案证据不等于任意结论有据，每条判断需关联自己的路径与原文。确认对象必须出现于支持证据，来源变化后需重新回读。
- 上述结构校验不能证明掉电机制、精确发生时间或共同原因等因果语义；检测时间与发生时间、部分对象与全部对象仍需模型和独立业务复核。旧调用缺少 claims 的确定型结论会返回结构化校验缺口，须补齐判断关系；undetermined 仍可兼容。
- `support_inventory/search` 新增 `directory`，先限制节点/子目录；清单到上限后用 `next_after_path` 接续。搜索结果上限或字节预算到达后，传回 `after_path/after_byte/after_line` 三元游标，不丢失同文件后续命中。`entry_limit` 可降低单次清单遍历预算（上限仍为 200000）。
- 大于 64 MiB 的文本可流式搜索与定向回读；回读有时间/字节预算。大文件引用使用来源 size/mtime/ctime 指纹并标为 `source_fingerprint`，不冒充全文 SHA256；未知全文行数返回 null。单行超过 64 MiB 仍明确拒绝。
- 报告、Run 收口和 Outbox 写入同一 SQLite 事务，重复发布同一最新正文沿用原修订。Assistant 消息生成不标记送达；配套 WeCom 0.1.40 仅在成功发送未截断完整正文后确认送达，失败/截断保留 pending。
- SQLite 兼容迁移只新增 `diagnosis_state`、`case_evidence`，从原 `evidence` 幂等复制，不删除旧表。新证据主键包含 Session，避免同包同引用在不同会话互相覆盖。回退旧版仍能读取旧表，但回退期间不具备新增接续能力；没有修改平台 PostgreSQL Schema。

阶段一关闭案例检索时，根因定位只引用当前支持包 E 证据；阶段二仍可检索方案案例。阶段二回读后只列适用案例的原名和原始 ID，不改写处置内容。没有适用方案案例时，可给出明确标为“主观建议（未经案例原文支持，尚未执行）”的建议；不适用的检索候选不作为解决方案展示。

workflow 在前台完成并等待所有子 Agent 退出后，根 Agent 才能调用 `hci_finalize`。子 Agent 的活动父会话不可用时，支持包访问和证据登记失败。并行额度只限制一次 workflow，不保证同一工单跨会话的全局互斥；案件级互斥仍需案件核心实现。

0.2.6 在预设插件中覆盖通用 workflow 使用提示，允许当前工单内适合并行的独立只读取证或知识核查；无需修改 Harness 的 `tool-workflow` 配置接口。Web 新会话的工单绑定依赖 Session BI 0.1.26。

0.2.10 归一化知识库正文“原文链接”中一层或多层 Markdown 下划线转义，并把报告中任何独立出现的原始案例 ID 都视为引用，要求每次使用正文提供的 Markdown 原文链接。Web 工单绑定需配套 Session BI 0.1.27。

0.2.11 要求 quick agent 返回的案例候选在进入最终报告前必须经过 `hci_kb_read_document` 直接回读；未知或未回读的“案例号/案例ID”以及无法与正文 URL 对上的链接都会被最终门禁拒绝。Web 工单绑定需配套 Session BI 0.1.28。

0.2.7 将用户可见的现场证据改为支持包相对路径和日志原文摘录，原始案例 ID 链接至回读正文的“原文链接”。内部 E 标识继续用于会话内登记，不在最终报告展示；日志路径中的 IPv4 仍由 ip-redactor 脱敏。

0.2.8 要求同一案例 ID 在报告中的每次出现都带原文链接。

## 与旧插件的关系

| 项目 | 旧插件 | 新插件 |
|---|---|---|
| 包名 | `hci-offline-diagnosis-bundle` | `hci-weknora-diagnosis-bundle` |
| Preset | `hci-offline` | `hci-weknora` |
| 知识底座 | 本地 Python BM25/MCP | WeKnora REST＋官方 DSH 插件 |
| 支持包 | Python bridge | 原生 Node 只读工具 |
| 运行要求 | `HCI_KNOWLEDGE_ROOT` | WeKnora URL、test 范围 API Key、两个智能体 ID |

两个 Bundle 都注册 `hci_finalize`，不能在同一个 profile 同时加载。保留旧插件目录不会产生冲突；只要
不在 DSH profile 安装/加载旧 Bundle，并把 `WECOM_AGENT_PRESET` 改为 `hci-weknora` 即可。

## WeKnora 配置

当前本地服务地址为 `http://127.0.0.1:8080/api/v1`。阶段一使用 `test` 文档知识库，当前有 10,196 篇已完成解析的案例。

| 智能体 | 模式 | 主要配置 | 使用时机 |
|---|---|---|---|
| `HCI 案例排查助手` | 快速问答 | `test`；DeepSeek Flash；BGE rerank；TopK 30；rerank 12；输出 6144；联网关闭 | 每个诊断问题的阶段一首轮 |
| `HCI 案例深度研判助手` | 智能推理 | `test`；只开放 search/read/list；8 轮；输出 8192；minimal；联网/MCP/Skill/沙箱关闭 | 首轮过宽、案例冲突或出现新错误链 |

运行 Key 的知识库白名单只有 `test`，权限为 `retrieve`、`chat`、`read_agents`。
两个智能体工具只接受 `query` 和可选的续问 `session_id`。Agent ID、`test` 范围和 `web_search=false` 由部署固定，模型不能在调用参数中覆盖。

## 阶段一如何提问

阶段一案例检索默认开启。部署时可用 `WEKNORA_INVESTIGATION_KB_SEARCH_ENABLED=false`
默认关闭；机器人每条消息可用独立一行字段做单次覆盖：

```text
weknora排查思路是否检索：否
```

取值为“是”或“否”（也接受 `true/false`、`yes/no`、`1/0`），仅影响当前轮。值为“否”时，
Harness 在工具门禁层拒绝 `hci_quick_ask` 和 `hci_reasoning_ask`，但不拒绝现场 E 支持根因方向后的
`hci_kb_search` / `hci_kb_read_document`，因此根因与解决方案阶段仍会检索、回读案例原文。

Harness 保留 VM 名称、工单号、精确时间和日志原文用于本地关联。发给智能体的问题使用下面结构。

原始消息为“虚拟机卡顿，异常时间点 2026-11-18 08:00 左右，异常虚拟机名称 HIS生产库”时，Harness 用名称和时间定位支持包范围，向快速问答发送下面的技术问题。

```text
故障现象：HCI 虚拟机卡顿。
已观察技术信号：尚无确认错误码；CPU、内存、存储、网络指标待核。
影响范围：单台还是同主机多台待核。
任务：基于 test 案例给出最有区分度的只读检查，说明每种结果支持或削弱哪个候选机制，并附实际案例出处。
```

快速问答只有泛化检查表、缺少实际来源、案例适用条件冲突，或日志出现新的错误链时，再问深度研判助手。二次问题包含已观察信号和需要区分的解释，例如“多台 VM 同时出现 IO timeout，如何区分共享存储路径异常和宿主机 CPU 争用”。

智能推理当前会把案例引用以内联 `<kb ...>` 标记写入回答，WeKnora 的独立 `references` 数组可能为空。Harness 在阶段一保留这些内联来源，阶段二仍通过 `hci_kb_read_document` 回读方案原文。

## 导入现有 v3 知识

先做只读盘点：

```bash
node scripts/import-v3.mjs \
  --knowledge-root ../ops-agent/ops-claude-sdk/data/hci-knowledge-reorganized-v3 \
  --case-kb-id <HCI_CASE_KB_ID> \
  --playbook-kb-id <HCI_PLAYBOOK_KB_ID> \
  --dry-run
```

首次小批导入验证：

```bash
WEKNORA_INGEST_API_KEY=<ingest-key> \
node scripts/import-v3.mjs \
  --knowledge-root ../ops-agent/ops-claude-sdk/data/hci-knowledge-reorganized-v3 \
  --case-kb-id <HCI_CASE_KB_ID> \
  --playbook-kb-id <HCI_PLAYBOOK_KB_ID> \
  --state ./weknora-hci-import-state.json \
  --limit 10
```

确认解析、检索和回读后去掉 `--limit`。脚本逐篇保存 state：相同 revision 会跳过，正文变化会更新同一
WeKnora 手工文档，进程中断后可继续。state 包含映射和哈希，不包含 API Key，属于知识发布记录，应备份。
可用 `--type case` 或 `--type playbook` 单独导入一类资产，便于先做分库烟测。
全量导入可增加 `--concurrency 4`；允许范围为 1～8。导入器会对 429/可重试 5xx 做有限重试，
逐资产原子保存 state，并在结束时列出失败资产，重复执行只补缺或更新 revision。

## 安装到 DSH

本地先通过仓库统一命令构建插件，再从固定源码目录安装：

```bash
make dsh-plugins-build-v2
dsh plugin --profile web add \
  file:/opt/dsh-plugins/v2/hci-weknora-diagnosis
```

生产镜像构建会把本目录整理为固定运行目录，并将 `bundleDependencies` 中的
`@wxg-prc-cpg/dsh-weknora@0.1.0` 一并带入，因此 Pod 启动时不需要单独下载 WeKnora 依赖。

环境变量：

```bash
WECOM_WORKSPACE_ROOT=/Users/royin/Downloads/tmp/workspace \
WECOM_RULE_WORKSPACE_ROOT=/Users/royin/Downloads/tmp/work-ticket-rules \
WECOM_AGENT_PRESET=hci-weknora \
WEKNORA_BASE_URL=http://127.0.0.1:8080/api/v1 \
WEKNORA_API_KEY=<test-scoped-runtime-key> \
WEKNORA_KB_CASE_IDS=<TEST_KB_ID> \
WEKNORA_KB_PLAYBOOK_IDS= \
WEKNORA_HCI_AGENT_KB_IDS=<TEST_KB_ID> \
WEKNORA_HCI_QUICK_AGENT_ID=<QUICK_AGENT_ID> \
WEKNORA_HCI_REASONING_AGENT_ID=<REASONING_AGENT_ID> \
WEKNORA_INVESTIGATION_KB_SEARCH_ENABLED=true \
HCI_CASE_TOP_N=3 \
HCI_PLAYBOOK_TOP_N=3 \
pnpm dsh --profile web --host 127.0.0.1 --port 3080 --no-open
```

不再需要 `HCI_KNOWLEDGE_ROOT` 或旧插件内的 Python 虚拟环境。

## 工具

| 工具 | 用途 |
|---|---|
| `hci_kb_list_knowledge_bases` | 核对运行 Key 可见知识库 |
| `hci_quick_ask` | 基于 `test` 生成首轮候选机制与区分性检查 |
| `hci_reasoning_ask` | 基于 `test` 跨案例研判冲突和新错误链 |
| `hci_kb_search` | 阶段二按根因检索 `test` 方案候选 |
| `hci_kb_read_document` | 回读候选文档及相邻 chunk |
| `mcp__hci_weknora__support_inventory` | 盘点当前会话支持包 |
| `mcp__hci_weknora__support_search` | 支持包字面导航搜索 |
| `mcp__hci_weknora__support_read` | 回读原文并签发 E 引用 |
| `mcp__hci_weknora__support_collect_manifest` | 汇总 HCI 每节点采集动作结果与失败数 |
| `mcp__hci_weknora__support_packet_analyze` | 离线解析 PCAP/PCAPNG/CAP 字段并签发 E 引用 |
| `mcp__hci_weknora__support_dump_analyze` | 离线解析 Windows DMP/MDMP/HDMP 并签发 E 引用 |
| `mcp__hci_weknora__support_evtx_analyze` | 流式解析 EVTX 事件并在筛选后签发 E 引用 |
| `mcp__hci_weknora__support_etl_analyze` | 流式解析 WPR/xperf ETL 摘要并在覆盖范围内签发 E 引用 |
| `mcp__hci_weknora__support_procmon_analyze` | 流式解析 ProcMon XML 摘要与代表性事件并签发 E 引用 |
| `mcp__hci_weknora__rule_asset_inventory` | 盘点当前会话物化规则包的只读参考资产 |
| `mcp__hci_weknora__rule_asset_read` | 回读参考脚本/数据表，不签发 E 引用 |
| `hci_finalize` | 检查 TopN 回读和最终 E/K 引用 |

## 本地检查

```bash
pnpm install --ignore-scripts
pnpm test
pnpm run check
pnpm run pack:check
```

全量导入后可校验 manifest、正文 revision 与 state：

```bash
node scripts/verify-import-state.mjs \
  --knowledge-root ../ops-agent/ops-claude-sdk/data/hci-knowledge-reorganized-v3 \
  --state ./weknora-hci-import-state.json
```

加载 DSH `.env` 后可运行真实 WeKnora 检索/回读烟测：`node scripts/real-retrieval-smoke.mjs`。

## 日志收集包自动验证矩阵

`testdata/log-packages/` 提供七类无客户数据的合成收集包：已知案例精确命中、多个已知案例冲突、无精确案例但可类比、完全无 KB、证据不足、相似案例误导和并发双根因。每个包的 `scenario.json` 同时定义现场证据探针和诊断结果验收条件。

```bash
npm run log-packages:generate
npm run log-packages:validate
```

加载真实 WeKnora 运行环境后执行 KB 漂移预检：

```bash
npm run log-packages:validate-kb
```

该检查要求精确场景召回 HCI-44561，类比场景召回 HCI-39058，同时拒绝在标题中出现虚构的 NebulaOS/vortex_scsi“精确案例”。当 KB 新增内容改变这些前提时，矩阵会显式失败并要求重新分类场景。

需要通过当前 WeCom 实例测试时，把场景物化到 `WECOM_WORKSPACE_ROOT`：

```bash
npm run log-packages:materialize -- /path/to/wecom-workspace
node scripts/validate-log-packages.mjs /path/to/wecom-workspace --materialized
```

每个 `scenario.json` 都包含唯一的合成 `task_directory`，可直接用作企微首条消息中的“目录”。目标目录已存在时命令会拒绝覆盖；确认只刷新矩阵自有文件时显式加 `--force`。
物化命令不会复制含验收条件的 `scenario.json`，被测 Agent 只能看到合成现场材料。

真实 Agent 应按 `testdata/log-packages/README.md` 的 JSON 格式保存每个场景的最终结果。`npm run log-packages:validate-results -- /path/to/results` 会检查根因状态、精确/类比/无匹配 KB 关系、必要案例 ID、未知项声明以及每条已断言根因的 E 引用。普通 `npm test` 也会验证全部合成包可被 support 工具完整盘点、检索和引用。

验证记录见 [VALIDATION.md](VALIDATION.md)。整体边界见
[WeKnora 替代架构](../../hci-diagnosis-design/architecture-design.md)和
[技术设计](../../hci-diagnosis-design/current-architecture-and-business-design.md)。

## 取证与报告耗时优化

文件盘点使用目录项类型，避免为每个普通文件串行调用 `lstat`；读取时仍重新验证真实路径、文件类型和来源变化。清单按字符串序排序，与 `after_path` 游标一致。四项有界缓存合并并发盘点；支持包根目录或 `.sync-meta.json` 元数据变化自动失效。未更新同步标记的嵌套材料修改后，调用 `support_inventory` 或 `support_search` 时传 `refresh: true`；随后分页沿用新清单。盘点和搜索返回 `elapsed_ms`，便于区分工具执行与模型调用间隔。

同批文件的多个字面关键词优先合并为 `queries`，保持 `match_mode`、字节预算、部分覆盖和命中回读契约。报告前的 `hci_evidence_status` 提供已核验来源的 `citation_templates`；失败的 `hci_finalize` 同样返回引用模板并要求一次修复全部错误。合法引用接受中英文冒号与空白差异，错误来源、未回读文档和缺少现场证据仍拒绝通过。

这些改动属于源码与执行指导优化，真实工单耗时需在固定模型、材料和插件版本下重复回放验证。
