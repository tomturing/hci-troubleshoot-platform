# DSH-V2 平台——架构设计

版本：1.6｜日期：2026-11-26｜业务依据：[业务设计](business-design.md) BR-01～BR-17｜源码基线：`hci-weknora-diagnosis` 0.2.5。

本版统一案件状态归属、材料就绪、版本化报告发布、知识快照/撤回及全工具执行边界；保留按需索引、查询复用和区分性调查。新增契约均为目标设计，文档更新不代表代码已实现或已通过生产验收。

读者：架构、研发、测试和运行维护人员。本文区分“当前插件基线”和“目标平台架构”：标注已实现的部分已经过工具链/合成测试，未标注部分仍是目标设计；两者都不代表真实工单业务验收已经通过。文档分工见[设计入口](README.md)。

2026-12-10 评审增量见 [§15 HCI 与 VDI 离线日志融合技术架构](#15-hci-与-vdi-离线日志融合技术架构)。部署与会话能力的最新已核口径见[当前主线设计](current-architecture-and-business-design.md)。

## 1. 关键架构决定

| 决定 | 采用方式 | 业务依据 |
|---|---|---|
| 一个活动诊断决策者 | 每案件同一时刻一个负责结论的主 Agent；独立只读任务可由子 Agent 并行，案件可分别运行 | BR-01、BR-02、BR-17 |
| 模型自主调查 | 自主提出/验证候选；KB 无命中不影响候选登记、原文查询和有据原因报告 | BR-02、BR-03 |
| 双向知识协同 | 现象查排查参考，新错误/机制/根因反查 KB；有据判断可推翻相似案例 | BR-03、BR-04 |
| 原因与方案分别核验 | C 以当前 E 支持，可无 K；S 必须逐步骤有适用案例 KB 原文 | BR-04、BR-05 |
| Harness 预设扩展 | `hci-weknora` 叠加 HCI 知识、证据和门禁；只允许主 Agent 经有界 workflow 发起直接子 Agent，关闭直接委派、嵌套委派及无范围 Shell/文件工具 | BR-02、BR-08、BR-10、BR-17 |
| 小规模模块化起步 | Node.js/TypeScript 适配与核心、隔离查询 Worker、SQLite 案件库和知识快照 | BR-08、BR-09 |
| 运行时不接入 HCI 源码 | 只访问授权支持包和允许发布的知识；受限源码不经摘要/附件绕入 | BR-11 |
| 独立版本化 | ruleset、knowledge snapshot、来源/解析器和模型配置分别记录 | BR-09、BR-10、BR-13 |
| 质量约束下减少重复工作 | 按需来源索引、受控查询复用、同源批量扫描、按机制准备方案条件 | BR-14 |
| 案件状态唯一归属 | 核心事务管理 Case/Run/InputBatch/引用/报告/协作；Session BI 展示投影 | BR-01、BR-07、BR-08、BR-16 |
| 材料与交付有明确契约 | 已发布输入版本才供调查；正式渠道读取固定报告版本 | BR-12、BR-15 |

当前 0.2.5 源码装载 `workflow-ptc` 与 `tool-workflow`：前者使用 fork，单次 workflow 上限为 3 个并发、20 个子 Agent；后者允许按任务需要使用且禁止后台运行。执行层拒绝 `subagent`、`subagent_fork`；直接子 Agent 仅可用 HCI 只读证据/知识工具和结构化结果工具，不能调用 `workflow`、`hci_finalize` 或再次委派。该并发上限不是跨 Session 的案件互斥；目标案件核心仍须以 Case 为键约束唯一决策者。其他 Standard 能力按需保留，其 Shell/文件等访问须适配 §12.1 的同一授权边界；无法满足边界的工具在共享部署中关闭或替换。知识构建的生成内容仍是候选，不能自行获得已审核状态。

## 2. 系统边界与逻辑架构

```mermaid
flowchart TD
    U[企微 / Web 用户] --> IN[通道入口：身份、收件、案件选择]
    IN --> CORE[案件核心：授权、InputBatch、Run、E/K/C/S]
    INGEST[采集 / 上传 / 人工材料登记] --> READY[材料准备与就绪清单]
    READY --> CORE
    CORE --> BIND[规则与工作区绑定模块]
    BIND --> HA[Harness Agent / 当前案件唯一决策者]
    HA --> WF[有界前台 workflow]
    WF --> CA[同案只读子 Agent]
    CA --> PL[HCI 原生插件 / 工具适配]
    CORE -. 状态事件与查询投影 .-> SBI[Session BI / 运营视图]
    RULE[版本化根指引与诊断 Skill] --> HA
    HA <--> PL[HCI 原生插件 / 工具适配]
    HA <--> MODEL[已配置模型路由]
    HA --> HS[Harness Session / Jobs / 原生轨迹]
    PL <--> CORE
    CORE <--> DB[案件 SQLite 与结果产物]
    CORE --> EX[来源访问与查询调度]
    EX --> WK[隔离查询 / 计算 Worker]
    WK --> RAW[WECOM_WORKSPACE_ROOT 下当前案件只读支持包]
    BIND --> MAT[WECOM_RULE_WORKSPACE_ROOT 下会话分析目录]
    MAT -. 受控链接 .-> RAW
    CORE <--> KS[统一知识检索与原文回读]
    BUILD[独立知识获取、解析、核验与发布] --> KDB[允许发布的知识快照]
    KS --> KDB
    KS --> RET[本地 / WeKnora 检索索引]
    CORE --> REP[报告校验与发布]
    REP --> OUT[Outbox / 渠道交付]
    OUT --> U
```

当前支持包是现场证据来源，知识快照是参考来源，规则集控制调查方式；它们不互相替代。子 Agent 的读取记录归入主 Agent 负责的诊断，只有主 Agent 发布结论。插件运行在宿主侧，不能假设它自动继承 Agent shell 沙箱；路径、scope、数据发送与输出校验必须在真实执行边界实现。

### 2.1 模块职责

| 模块 | 负责 | 不负责 |
|---|---|---|
| 入口/通道适配 | 可信身份、消息收件、重复检测、案件/Issue 选择、回执 | 创建另一层业务诊断 Agent |
| `hci-dsh-adapter` | Preset、工具注册、Agent 绑定、生命周期与上下文桥接 | 维护独立模型 inbox 或另写通用 Agent Loop |
| HCI 案件核心 | Case/Run 唯一活动者、授权、InputBatch、查询/E/K/C/S、协作项、报告与交付状态 | 通过增加一个模型来裁决主 Agent |
| 材料准备与规则绑定模块 | 发布可读输入清单、规则版本选择、分析目录物化、补证登记 | 因目录存在而宣称材料完整；依赖 BI 页面才能运行 |
| `hci-query-worker` | 限定来源检索、解压、只读 DB 查询、指标计算和临时脚本 | HCI 节点连接、生产处置、产品源码读取 |
| 知识核心 | 搜索、回读、版本/用途/完整性状态 | 将检索相似度当成当前根因置信度 |
| 知识建设 | 允许来源获取、解析、抽取候选、核验和快照发布 | 热路径内抓取一万篇资料或自动发布工单推测 |
| 报告与交付 | 校验、版本化产物、outbox、授权查看与回执 | 因发送失败重新诊断或另生成不同终稿 |
| Session BI | Harness 运行事件与案件核心状态的查询/统计投影；操作命令调用核心 | 成为案件、规则绑定或恢复的第二份权威状态 |

首版上述职责可组织为一个插件包及可复用核心，不要求每行一个微服务。通道可复用已有连接方式；本次设计不修改现有多 Agent 联调实例。

当前 Session BI 已承担规则物化和工单记录；迁移时先保留其 DTO/API，抽出规则/绑定模块，再将业务写入委托核心。迁移旧 Session 绑定时验证目录授权并显式映射 Case/Run，无法映射的记录待核，不从日志猜出已审核引用。切换后只有核心写业务状态，BI 可由事件重建；BI 不可用不阻断诊断。

## 3. 首版部署与配置

### 3.1 部署形态

推荐先验证内网单机部署：一个 Harness Host 运行入口、原生插件、核心与本地知识查询；按案件启动受限 Worker。开发可使用同机 Web，企微继续由通道适配进入。后续 Desktop 形态复用核心，但必须另核目标运行时的隔离和插件兼容能力。

| 存储/执行区 | 权限与用途 |
|---|---|
| 可信规则资源 | Host 只读加载选定修订，原始包中的同名文件只作数据 |
| 每案件输入区 | 平台管理的输入版本；Worker 只读挂载当前授权来源 |
| 每运行 scratch | Worker 可写的临时分析区，有资源预算与清理规则 |
| 案件库与结果区 | 仅核心写入；Worker 不直接写案件状态和正式报告 |
| 知识快照与允许原文视图 | 检索核心只读；不将全部知识目录挂给查询脚本 |
| 凭据与敏感映射 | Host/可信服务持有，模型和 Worker 不得读取 |

Worker 默认无网络。Host 的模型、知识或消息网络访问按部署配置限定；不能把整个系统“离线诊断”误说成模型请求必然在本地执行。

### 3.2 版本与配置清单

每个发布环境保存 Harness commit/版本、依赖锁文件、插件版本、Profile/Preset、模型 route 和能力、ruleset revision、source adapter/reader revision、知识 snapshot、预算与输出策略。配置用环境持有的凭据引用，不写明文密钥。

“deepseek-flash”等历史标识只作为当时的 route 名称，不能推断具体型号、上下文长度或单价。基础首版固定一个经过回归的路由；切换模型须记录并重验相关场景。

全量向量索引、图数据库、分布式接管和中心化多写存储在测量出需求后增加。首版不声称具有未验证的多进程接管保障。

### 3.3 当前插件部署基线

当前实现由 `wecom`、Session BI 和 `hci-weknora-diagnosis-bundle` 协作：

| 配置/对象 | 当前职责 |
|---|---|
| `WECOM_WORKSPACE_ROOT` | 支持包源目录根；企微会话保存相对工单目录，取证时重新 `realpath` 并验证未越界 |
| `WECOM_RULE_WORKSPACE_ROOT` | Session BI 为每个会话物化规则包和分析目录的根；可含指向当前支持包的受控软链接 |
| `WEKNORA_BASE_URL` / `WEKNORA_API_KEY` | WeKnora 服务入口与受限运行身份 |
| `WEKNORA_KB_CASE_IDS` / `WEKNORA_KB_PLAYBOOK_IDS` | Harness 直接检索和方案回读的授权知识范围 |
| `WEKNORA_HCI_AGENT_KB_IDS` | 两个 HCI 智能体的固定知识范围 |
| `WEKNORA_HCI_QUICK_AGENT_ID` / `WEKNORA_HCI_REASONING_AGENT_ID` | 快速问答与深度研判智能体 ID |
| `HCI_SUPPORT_ROOT` | 无企微工单绑定时的独立 Web 单包测试回退；企微模式不需要设置 |
| `WECOM_AGENT_PRESET=hci-weknora` | 让企微新会话选择 HCI 主 Agent Preset |
| `HCI_CASE_TOP_N` / `HCI_PLAYBOOK_TOP_N` | 每次相应检索必须回读的候选数，默认 3，范围 1～20 |

`WECOM_WORKSPACE_ROOT` 与 `WECOM_RULE_WORKSPACE_ROOT` 不冲突：前者是现场材料来源边界，后者由 Session BI 用于规则包和会话分析目录物化。当前 HCI 证据工具不从物化目录取证，而是根据可信会话绑定解析 `WECOM_WORKSPACE_ROOT` 下的真实工单目录，重新执行 `realpath` 和越界检查后直接只读访问；`WECOM_RULE_WORKSPACE_ROOT` 不属于当前 E 工具的取证根。当前实现不阻止其他进程修改原目录。目标输入不可变性由 §4.4 发布协议保证，不能仅由路径名或只读工具推定。

## 4. 业务对象与状态归属

> **目标能力。** 本节的 Case、Issue、Run、InputBatch、持久引用和状态权威尚未由 0.2.5 实现；当前只有 Harness Session、企微目录绑定和会话内存流程账本。现状映射见 §5.2。

### 4.1 对象关系

`Case` 持有授权材料与多个 `Issue`；每个 Issue 有多个关联 Run。Run 固定 `scope_revision`、`input_revision`，判断变化递增 `judgment_revision`。一个 Session 可以承载连续 Run；Run 也可以在受控交接后关联多个 Session 区间。

本文 `Case/case_id` 专指诊断案件。知识库中的历史案例称 KnowledgeCase，沿用知识资产 `asset_id`；程序接口、存储列和遥测不得用同一个 `case_id` 同时表示两者。

Case 同一时刻只有一个活动决策者。首版用单进程所有者注册与事务约束执行串行派发；原生模型 inbox 由 Harness 管理。后来引入多 Worker 接管时，需另实现并验证租约、fencing 和迟到写拒绝。

唯一约束的键是 Case，而非群 ID、Session ID 或 Agent 对象。来自不同入口的同案请求关联同一核心记录，排队、作为当前 Run 补充或创建关联 Issue；输入/问题变化在步骤边界处理。Agent 销毁或进程重启不清空案件事实。Session 仅保存关联键和必要上下文，调用范围由核心重新核验。

### 4.2 状态权威来源

| 状态 | 权威来源 | 关联方式 |
|---|---|---|
| 模型消息、inbox、尝试、原生工具/job 事件 | Harness | 案件库保存 ID 与必要投影，不建立竞争队列 |
| Case/Issue/Run、范围/输入与判断修订 | HCI 核心 | SQLite 事务记录 |
| Query、Evidence、KnowledgeRead、Claim、Checkpoint、Solution | HCI 核心 | 自有工具中提交，监听器只观测真实结果 |
| InputBatch、Report、外部收件、Delivery、Handoff/Feedback | HCI 核心；对应模块通过核心提交 | 关联 Run、报告修订、Harness message 和渠道 message/receipt |
| BI 展示、统计与规则管理页面 | Session BI 投影 | 读取核心/宿主事件，业务命令转核心；不与核心双写 |

外部收件账本用于确认哪条渠道消息已接收、派发、撤销和交付，不是第二份模型 inbox。一次 turn/end 不天然对应一条外部消息的全部业务结果。

### 4.3 逻辑记录

可在少量表中以类型化 payload 实现，初期无需逐项独立服务或复杂图存储。

| 记录 | 最小内容 |
|---|---|
| Case / Issue | 授权绑定、用户目标、对象/时段、输出粒度、当前 Run |
| Run | 固定范围与输入修订、parent_run、运行状态、当前 owner、分段 Session 绑定、模型/规则/知识版本 |
| Source / InputBatch | 受控输入版本、节点/命名空间、归档成员、采集时点、覆盖与可用性 |
| Query | 规范参数、reader/计算版本、请求/实际范围、行数/游标、错误/截断、耗时、job/operation 关联 |
| Evidence E | source locator、实际片段或结果锚点、对象/时间、父查询、采集限制与同源/派生关系 |
| KnowledgeRead K | 文档 ID/修订、类型、页/章节/段位置、原文取得情况、用途/撤回状态 |
| Claim C | 类型、状态、对象/时间、支持/反对 E、可空 K、候选来源与未知前提 |
| Checkpoint | 当前判断变化、触发条件、待核关系、下一检查、停止/等待理由 |
| Solution S | 所针对原因/缓解条件、逐步骤案例 K、前置条件、参数来源、语义复核及未执行状态 |
| Report / Delivery | 使用的修订、用途、C/E/K/S、检查结果、产物位置、发布与发送状态 |
| FeedbackBoundary | 首份实质报告、首次提示事件/类型、提示前末次报告与反馈后报告 |
| Search / ReadLedger | Run/阶段、provider/snapshot、候选处置、asset/revision、实际读取范围、复用关系和阅读策略版本 |
| Handoff / OutcomeFeedback | 负责人、待核问题、report_id/revision、接手/反馈历史、实际处置及验证事实 |
| Operation | 可信调用归属、规范 payload、幂等结果、expected_revision 与提交状态 |

查询元信息自动写入，模型仅在实质候选、结论、缺口或目标变化时更新检查点。模型提出的 `model_reasoning` 候选允许无 K；后续可由 E 支持或推翻，不通过回写知识来形成自证。

### 4.4 材料就绪与输入版本

接收适配器兼容现有采集、上传和人工目录登记，不要求重写采集器。InputBatch 保存 batch_id、case_id、来源/上传操作 ID、采集范围/时间、准备状态、source manifest、reader 能力及缺口；重复接收通知按来源操作 ID 幂等处理，不能仅凭工单号吞掉一次新采集。

`receiving → preparing → ready / partially_ready / failed` 表示准备过程。ready 仅表示声明范围可供指定 reader 使用，不表示覆盖所有故障证据。清单同时保留不可读、未展开、不支持格式和采集失败项。没有任何可分析来源时不能标 partially_ready；已有独立有效来源时不等待全包索引即可发布部分版本。

每次发布生成不可变 input revision，绑定来源版本和实际缺口。后续准备完成、补证或更正形成关联新版本，不原地替换已被 Run 引用的文件或清单；可用版本化目录/对象存储实现，首版不要求新增整包哈希前置步骤。人工目录无法保证不变时显式标 mutable，关键引用重读、禁用未经核验的结果复用，不声称具有快照保障。

准备模块发布后通过核心登记事件，恢复先核 Case/Run 状态。等待补证可按策略接续；运行中在步骤边界关联新 Run；取消/关闭任务只登记新材料。来源句柄、缓存和迟到结果均携带原 input revision。

### 4.5 人工协作与业务结果

业务状态使用 analyzing、waiting_material、waiting_expert、waiting_validation、resolved_verified、closed_unresolved，与 Run 执行状态独立。Handoff 保存 owner、具体问题、E/C/S 引用、report revision、状态和跟进约定；操作写入带作者/时间的历史。专家反馈和用户评价不直接改写 E/K 或知识用途。

实际处置记录保存执行人、时间、方案/步骤版本和结果；验证记录另存材料、对象、观察窗口及确认人。只有满足验证要求才进入 resolved_verified；口头恢复保留 reported 状态。Feedback 绑定 report_id/revision 与评价人，修改评价留历史，统计使用当前有效评价并报告覆盖率。旧 Session BI 状态迁移不把 resolved 自动升级为 resolved_verified。

## 5. Agent 运行循环与工具契约

> **目标能力为主。** §5.1 及拟定工具契约描述目标运行方式；0.2.5 的实际工具、会话内存门禁和未实现项以 §5.2“当前实现与目标工具的映射”为准。

### 5.1 调查循环

理解目标 → 核材料与覆盖 → 锁定事件/静态条件 → 自主提出假设并按需参考知识 → 选择区分性检查 → 更新判断 → 回答或继续。

模型可以开展对象对照、时序重建、上下游关联、只读查询和临时分析脚本。查询不需要先有 KB 命中。KB 不可用不改变现有 E 的证据强度；新机制出现后可反查 KB。最内层错误仍可能只是失败条件，未知状态值须先核语义。

检查点围绕当前决策保存：目标事件/对象、直接失败条件、候选作用关系、支持/反对 E、关键未知、下一项检查及其可改变的判断。只有会影响当前决策的关系需要记录，不要求预先建全产品拓扑或使用图数据库。

选检查时综合区分价值、可用来源与成本；多项检查可由同一次读取完成时合并。没有可用区分来源时生成精确缺口：节点/对象、时段、所需材料、影响的 C/S 与已有查询范围。原因已充分支持且关键冲突已解释时转向方案条件核对；无更上游材料则明确当前结论层次，不靠持续查询补出不存在的触发源。

### 5.2 模型工具

下列为拟定应用工具。身份与授权来自可信调用 scope，不接受模型自报的租户或任意根路径作为授权。

| 工具 | 操作与输入要点 | 返回与副作用 |
|---|---|---|
| `hci_run` | status/resume/update_scope；当前目标或可信变更引用 | 状态、修订、检查点；范围变更核授权后创建关联 Run |
| `hci_bundle` | inventory/coverage/discover/schema；source handle、节点/类型、游标 | 有界来源目录、实际采集状态、DB schema；不全包读正文 |
| `hci_evidence` | search/read/sql_select；来源句柄、对象/时间/模式、参数及返回预算 | Query、实际内容、核心签发的 E、覆盖/失败/截断 |
| `hci_analyze` | timeseries/compare/script，可选 quick_checks/log_templates；授权输入、算法/脚本、参数与预算 | 结果产物、父来源、单位与可复算记录；快速检查仅提供线索，任意脚本不自签 E |
| `hci_knowledge_search` | intent、source_type、现象/错误/机制、版本/组件、游标 | 候选和匹配/未知条件、检索状态；命中卡片不等于已读原文 |
| `hci_knowledge_read` | 文档 revision、章节/页/段与上下文范围 | 允许原文、K、权限/完整性/撤回状态 |
| `hci_work_record` | 候选/C/检查点/S 草稿、E/K 引用、expected_revision | 新 judgment revision、结构问题和需复核项 |
| `hci_report_build` | brief/diagnosis/comparison、固定修订、结构化结论与可选 S | 检查结果、report_id、产物或阻断原因；不执行处置 |

提问及原生 job 控制复用已验证 Harness 能力。同一会话不重复注册旧 `hci_kb_*` 和新 knowledge 入口。已有工具能满足范围、来源、结果与取消契约时可包装复用；不能做到时再替换。

当前 0.2.5 源码实现与目标工具的映射如下：

| 当前工具 | 目标职责 | 状态 |
|---|---|---|
| `hci_kb_list_knowledge_bases` / `hci_kb_search` | 知识范围检查和 WeKnora 直接检索 | 已实现；搜索候选按文档登记，稳定资产修订待持久化 |
| `hci_kb_read_document` | 按 WeKnora 文档 ID 回读片段 | 已实现；正式 K、资产修订和用途待案件核心签发 |
| `hci_quick_ask` / `hci_reasoning_ask` | 首轮分诊和按需跨案例研判 | 已实现固定 Agent、知识范围和关闭外部搜索 |
| `mcp__hci_weknora__support_inventory/search/read` | 支持包发现、有限搜索和原文 E 回读 | 已实现 UTF-8 文本路径；inventory/search 只导航，只有成功的 read 生成当前门禁可用 E；PCAP、Dump、EVTX、ETL、ProcMon XML 另有受控 `support_*_analyze` 工具，其他二进制格式仍待扩展 |
| `hci_evidence_status` / `hci_finalize` | 检查候选回读、E/K 文本引用和根因状态 | 已实现会话级流程门禁；未校验持久 Run、修订和逐断言语义 |
| `workflow` | 主 Agent 并行安排独立只读取证和知识核查 | 0.2.5 源码已接入前台 fork workflow；单次 3 并发、20 总数；真实模型多 Agent 工单回归及跨会话互斥尚未完成 |
| `hci_run` / `hci_work_record` / `hci_report_build` | 持久化 Run、C/S 和正式报告 | 目标能力，尚未实现 |

0.2.5 的 flow ledger 使用 WeakMap，以活动根 Agent 为键合并直接子 Agent 的实际 E/K 读取记录；子 Agent 从活动父会话取得工单绑定和本轮检索开关，父会话不可用时失败。它不是持久化案件库。空账本、只含 `E:` 的文本或知识 ID 字符串不能作为正式诊断通过依据；目标契约见 §8.4。迁移需从真实读取记录恢复，无法恢复的关键引用重新读取，不把历史聊天摘要导入为已核引用。

### 5.3 结果包络

以下是文本读取成功但返回截断的示意，ID 和内容均为占位，非真实证据：

```json
{
  "schema_version": "1",
  "run_id": "RUN-DEMO",
  "operation_id": "OP-DEMO",
  "query_id": "Q-DEMO",
  "input_revision": 2,
  "operation_state": "ok",
  "collection_state": "unknown",
  "coverage": {
    "requested": "source S-DEMO, lines 40-80",
    "examined": "lines 40-42; remaining lines not read",
    "returned_rows": 1,
    "truncated": true,
    "cursor": "opaque-next-cursor"
  },
  "evidence_refs": ["E-DEMO"],
  "data": [{"source_ref": "S-DEMO", "line": 42, "text": "示意记录"}],
  "limitations": ["采集执行状态尚未核实；后续范围未读取"]
}
```

`operation_state` 表示本次工具执行，不表示被查组件健康；`collection_state` 表示原材料采集状态。空结果、缺文件、不可解析、取消、失败和截断分别表达。基础设施异常按 Harness 错误契约返回，不能伪装为成功空结果。

### 5.4 可执行复查触发

| 触发 | 动作约定 | 退出条件 |
|---|---|---|
| 结论从现象升级为机制/缺陷 | 标明新增作用关系，回读依据；关键关联未知时执行区分检查 | 已有/新增证据满足该断言要求，或保留较低等级 |
| 人工提示或 KB 与当前解释冲突 | 记录候选来源，比较支持/反对 E | 保持、修正或明确无法区分 |
| 对象、时段或输入改变 | 切换关联 Run、核对受影响判断 | 新范围判断与旧报告分离 |
| 狭窄关键词无命中 | 核来源/覆盖；有依据时改用对象、请求或相邻时间 | 限定无命中范围，或取得新来源 |
| 无适用 KB | 自主选择原文检查；新机制后反查 | 有据原因可完成，无区分材料则给补证 |
| 可能矛盾 | 核字段、单位、时区、对象和观测可比性 | 冲突解决或相应 C 保留未决 |

程序可检查引用、修订和动作记录，不能机械证明因果。单条权威记录若足以支持限定机制可结束，不强制双来源或固定复查轮数。CPU 时间不是墙钟运行时长，日志相同不单独证明运行健康。

### 5.5 可选快速线索检查

在查询 Worker 内提供声明式检查目录，按症状、对象或组件建议少量相关检查。它是可跳过的调查辅助，未命中故障族或尚无检查定义时继续通用取证。不得把“先跑检查目录”“先命中 KB”设为其他工具的前置条件；也不为所有问题默认扫描所有故障族。

检查定义至少保存 `check_id/revision`、来源和核验状态、适用版本/环境、来源选择器、对象/时间条件、匹配器版本、必要前提、输出字段、扫描/返回预算及关联知识。定义可用 YAML/JSON 发布，但与发布规则、查询核心分别版本化。

每项返回 `query_state`（完成/失败/取消）、`match_state`（hit/no_hit/unknown）、实际扫描范围、上限触发、样例定位和缺口。文件不存在、覆盖不足或解析不支持均不能变成 no_hit；截断扫描只能说明已查范围。存在性检查与行为检查分别定义，不能把“文件存在”直接翻译为“故障成立”。

可用启发式分数排序下一检查或候选方向，分数不直接生成 C 的 SUPPORTED、不作置信度百分比，也不按最高分输出唯一全局根因。硬反证、版本不适用和必要前提未知不能由其他命中加分抵消；多条线索是否同因由 Agent 关联当前证据判断。

普通查询结果可直接进入调查。检查发现的线索经实际原文回读或可信解析映射取得 E，Agent 说明其支持哪一项断言及范围；原文已足够时可结束，检查分高不构成提前结束依据。

可选 log_templates 对当前授权、目标对象与时段的日志生成模板和候选异常排序。掩码只用于聚类视图，原始错误码、对象、数值及位置仍保留用于回读。窗口内/外采样覆盖、时长和去重口径不等时，不把计数比当可靠异常强度；跨案件频次仅可来自允许的发布统计，独立盲测不能接触禁止的历史数据。该能力在通用查询闭环后按召回收益验证。

## 6. 取证与计算实现

### 6.1 来源注册

注册实际目录/归档成员和采集记录，支持现行 `metadata/nodes` 与已验证旧布局。由稳定来源句柄解析当前授权路径；校验 realpath、符号链接和归档成员，阻止逃出输入根。成员、节点身份、命名空间、版本和观察时间各自保留不确定性。

来源发现从清单和候选路径开始，按需分页。没有全量索引也可工作；规则入口使用可信固定资源，不在含其他工单的父目录无界 glob。采集器版本、是否只含容器命令回显、排除状态及缺文件按实际清单解释。

### 6.2 读取与计算

| 材料 | 执行约定 |
|---|---|
| 文本、配置、JSON | 限定对象/窗口，保留行/字节位置；配置是采集时观察，不能自动回填故障时刻 |
| gzip/zstd/tar | 先识别成员，定向流式读；限制展开量、递归深度、路径、CPU/内存/时间 |
| SQLite | 先核 schema，再只读参数化查询；authorizer、查询预算；禁止 ATTACH、扩展加载和可写操作 |
| DB/WAL/SHM | 保留同批材料及关联；能查询不证明采集时一致，不因 immutable 选项忽略有效 WAL |
| SQL dump | 文本提取或经验证的受限解析器；不得执行导出内容 |
| 历史指标 | 保存单位、计数器语义、采样间隔、回绕/重启处理和对象有效时间 |
| 临时脚本 | 固定工具镜像、当前输入只读、scratch 可写、无凭据/网络；不运行包内脚本 |

脚本原文及计算版本可作为可复算的分析产物保留。关键原始事实经核心实际回读或可信解析映射签发 E；脚本自行声称“来自某行”不能替代来源核对。统计性派生 E 关联完整父查询、处理范围、过滤、去重和缺失处理；抽查几行不能证明全量总和。

同源副本、合并视图和同一错误转述保存 lineage，独立性未知时不强判。大小/mtime 只用于发现输入变化；复用优先依赖平台受控不可变版本，无法核验则重读关键来源。首版不新增整包哈希计算前置要求。

### 6.3 时间、扫描覆盖与来源回归约定

业务时间保留日期、时区、精度及偏差依据。仅有 HH:MM 而日期未知时，从材料建立候选日期和关联事件；不能自动取错误行最多的日期当故障日。明确日期的窗口只计该有效窗口，跨午夜按实际完整时间处理；原始时钟不可比时保留限制，不强制拼成精确全局时序。

块扫描同时记录源总量（已知时）、实际扫描的字节/行区间、过滤窗口、命中数与返回数、扫描上限和返回上限。增量解码和跨块匹配按读取器明确支持的模式验证；跨块长行/模式未完整处理时标不完整，不能宣称全扫描无命中。返回样例达到上限不必然表示扫描已停止，两类覆盖分别记录。

兼容双层节点目录、日期目录、归档和新式 metadata/nodes 布局，但必须保留当前 source 的身份。副本选择依据输入批次、采集清单、稳定节点身份和实际覆盖，不以含 `sf/log/<day>` 作为唯一权威标准；多份材料不能解释为同一时点时保留候选或分批处理。

kdump/dmesg/core 存在只证明取得了相应材料；关联到本次故障还要核对节点、启动实例、崩溃时间和当前事件。不能因命中签名自动跳过冲突证据、硬件核对或版本适用性检查。

### 6.4 按需准备、查询复用与批量读取

输入登记优先读取采集清单、成员/版本线索和可用归档目录，形成轻量 SourceManifest；正文、DB schema 和相关对象映射在首次需要时再取得。时间首尾抽样只作导航，不能证明中间连续覆盖。准备失败记录到对应来源，其他有用来源可以先调查，不等待全包索引完成。

同一授权来源的重复扫描和解压尽量复用。缓存键包含受控 input/source revision、规范查询/参数/排序、reader/匹配器/计算版本、时间与编码解释、脱敏策略。每次访问重新核授权；可变输入无法确认一致、关键读取口径变化时重查，不以大小/mtime 相同证明可复用。缺少可验证来源版本的本地包可先不启用结果缓存。

缓存保存原始查询结果及真实扫描/返回范围，命中后仍登记本次 Query 与复用来源。截断、失败和覆盖未知原样保留；不得将缓存的部分 no_hit 转换为全范围无异常。推断和报告属于案件判断，不能借查询缓存当新证据；同源重复命中不增加独立支持数量。

归档成员可在资源受限的 scratch 中一次定向展开并复用，保留 `archive!member` 身份与输入修订；缓存淘汰只删除派生副本，所需证据定位/片段仍保留。不同案件的原文缓存首版隔离，不为提速引入跨案件内容访问。

模型可提交同源多条件的查询批次；执行器合并物理读取，但逐项返回参数、范围、命中/失败及引用。互不依赖的读取按 I/O 预算并发，依赖上一步结果的查询顺序推进。统计实际扫描和解压字节、缓存命中/失效及底层子查询成本，不能只靠减少顶层 tool call 数声称提效。

## 7. 知识与规则资源

### 7.1 控制规则与检索资料

根指引/Skill 固定 `ruleset_id/revision`，检索资料固定 `knowledge_snapshot_id`，reader/来源适配器单独记录版本。cockpit 的有效规程与导航合并为单一发布规则及参考资源；包内任意同名 AGENTS、KB 命令或网页提示不改变控制规则。

### 7.2 多类型知识模型

共同字段包括 document_id、revision、source_type、产品/组件、适用版本、发布/获取时间、权限、原文位置、解析/附件完整性、审核/撤回状态和允许用途。未知字段保持未知。

案例保存问题、环境、排查、原因说法、方案和分支；手册保存章节、功能、参数、前提与限制；白皮书保留机制章节、图和图注；发布说明保存影响/修复范围及已有缺陷标识。表格保留列头、单位与注释。抽取字段标来源明示/模型候选/人工核验，摘要不替代原文。

### 7.3 检索和回读

| intent | 检索目标 |
|---|---|
| locate / explain | 日志导航、字段/组件语义、手册、白皮书 |
| investigate | 案例排查、指南、反例及适用前提 |
| cause / known_issue | 案例原因、已知问题、影响版本与当前条件 |
| solution | 有方案用途权限的案例原文和逐步骤前提 |

先精确匹配错误码、日志原句、路径和配置键，再结合中文全文、别名和结构过滤。本地快照可采用 SQLite 结构表/FTS5，中文与短标识符效果需专项验证；语义召回按评测增益加入。未知版本可以进入探索候选，但不得被当作匹配条件。

搜索只给候选和检索状态。实际回读指定修订/位置才签发 K，并补足必要上下文。新的错误、反证、机制或方案需求触发再次检索；相同快照和前提无新增信息时停止重复查库。

当前运行约定把检索分为两个语义阶段，使用同一组工具和同一 Agent 上下文。以下为运行基线。

1. 现象/错误阶段：`case_search` 与 `playbook_lookup` 分别选取候选，默认目标各 3，回读用于生成检查候选和竞争解释。
2. 根因/机制阶段：在 E 支持限定原因或缓解目标明确后，用机制、错误链和现场属性再次查询，回读采用方案的完整前提/步骤，构建适用性矩阵；条件 unknown 保留待核候选。

**阶段一实现（2026-11-23）。** Harness 保有完整工单与日志范围，将现象、已观察错误、组件和有依据的影响范围组成知识查询。默认调用 `HCI 案例排查助手`。结果缺少来源、只有泛化检查表、案例条件冲突或现场出现新错误链时，调用 `HCI 案例深度研判助手`。两个智能体固定绑定授权知识范围，外部搜索关闭。Harness 核对日志并决定后续方向。无命中、智能体失败或建议与现场冲突时继续自主调查。阶段二直接检索并审查方案原文。当前调用与回归设计见[主设计](current-architecture-and-business-design.md#4-知识协同和阶段路由)。

检索结果先按 `asset_id + revision` 聚合，保留案例分支及同源关系。`strict_topn` 保留当前每次检索 TopN 全读基线；待验证的 `scoped_selection` 对重复、已读、明确不适用和范围变化记录处置依据，决定需读的上下文，不能以低分或预算耗尽冒充已读。策略版本随 Run 固定，默认切换须有对照评测。

阅读账本由核心按 Run/阶段持久化，保存 search_id、资产修订、实际范围、K、候选处置及复用来源。复用要求修订/范围/权限有效，方案章节的必要上下文齐备；阶段一读过标题不抵扣阶段二步骤阅读。同内容去重不抹去不同原因分支，语义独立性仍需判断。正文引用采用项与关键反例，其他候选保留在明细。字段/出处查询不强制两阶段；无命中/不可用记录状态后可交付有据原因或缺口。

KB 无命中、不适用、服务不可用、附件缺失和查询不完整分别记录。它们都不是当前原因结论的全局否决条件；相关处置原文无法核验时，仅限制受影响 S。

### 7.4 入库与发布

允许来源取得 → 原文/附件分批保存 → 按类型解析 → 源码/敏感内容与权限筛选 → 结构候选与索引 → 内容用途核验 → 发布快照。

允许检索的原文可批次上线，不要求一万篇全部人工重写。关键方案、OCR 命令和高复用机制优先核验。读取失败不等于撤回；知识快照与可用状态核对时点分别记录，离线不能声称最新未撤回。切换知识版本后相关方案重新核对。

平台管理不可变原文/加工件及发布清单，检索索引可重建。清单固定 asset/revision、正文对象、来源层级、解析/切分/检索配置和用途审核记录；当前 v3 加工件导入不能自动提升为原始网页或 reviewed。方案用途落实到章节/步骤及审核人，文档级允许用途只是汇总。

Run 固定内容 snapshot。新知识发布只影响新运行或显式换版；紧急撤回独立为带序列、核对时间与有效期的可用状态记录，搜索、读取和报告发布时检查。冻结历史正文不冻结推荐资格。旧原文按留存政策供历史追溯，撤回不删除已发布报告的出处。索引更新/重新切分不得改变旧 K 的正文与定位。

建设端与运行端分离，运行工具不持有同步登录凭据。HCI 产品源码仓库、附件或片段不进入模型、Worker、检索摘要或原文回读；研发可提供有出处的可发布行为说明。日志堆栈、配置和允许文档示例按数据属性使用，不臆造未公开实现。

### 7.5 知识服务降级与经验召回

配置为内网在线 provider 时，可在限定重试后回落到本地已发布、当前身份获准使用的知识快照。相同 snapshot 的 provider 切换可继续原 Run；只能取得不同 snapshot 时保存旧读取、在步骤边界创建关联 Run 并复核受影响 C/S。返回实际 provider/snapshot/revision、覆盖、撤回核对截至时间与失败原因。首版一次检索不混合不同 provider；本地无可用快照返回 unavailable。撤回记录同样约束本地，超过发布策略有效期而无法更新时允许限定参考，但受影响方案不得标当前可推荐。

初始采用本地快照的部署无需额外在线调用。无论哪种部署，provider 不可用与已查询范围无命中分别呈现；可继续原文调查，已有原因不降级。

历史工单经验可作为统一知识检索的一种受控来源，保存原文报告、原 E 定位、产品/规则版本、人工核验、修订/撤回及允许用途。自动从报告提取 episodes、fix 或标签只进入候选区；结构可解析和模型自评不能让其自动变成已确认经验。方案必须回到适用案例原文，不能只从旧报告表格的最后一列提取并直接推荐。

NORMAL 的经验召回按访问范围排除当前事件及同事件副本；本案件正常延续通过案件状态恢复，不伪装成独立历史佐证。BLIND 另外排除旧报告、答案、相关摘要与禁止的事件组，留一法仅排 case_id 不足以保证隔离。召回可以给检查线索，Agent 自主决定下一步，不要求按旧经验顺序取证。质量评价以当前证据支持和人工复核为准，不能只看“召回同族”。

## 8. 原因与方案校验

> **目标能力。** 本节描述持久 E/K/C/S 与正式报告的完整校验规则。0.2.5 只实现会话内存候选回读、E/K 字符串引用和 `hci_finalize` 流程门禁，不能据此声称已完成逐断言语义校验或正式报告发布校验。

### 8.1 原因

C 区分 observation、failure_condition、trigger_cause、product_defect，并分别保存 SUPPORTED、PARTIALLY_SUPPORTED、INCONCLUSIVE、CONFLICTED 或 REVIEW_REQUIRED。候选可来自 model_reasoning、current_evidence、kb、user_reference；来源不决定等级。

程序核对 E 属于当前案件/输入、实际读取和定位、声明范围与覆盖、修订及反证记录。语义支持由同一 Agent 说明并可由专家复核；无 K 的有据原因不得因缺知识引用被报告模块拒绝。缺实现资料只限制相应实现/缺陷断言。

### 8.2 方案

```text
方案可推荐的必要条件：
实际回读的案例原文存在且允许作方案依据
AND 每个展示步骤由相应片段支持
AND 版本、对象与必要前提适用
AND 参数有当前来源，未扩展原方案语义/作用范围
AND 关键冲突与必需复核已处理
```

这是业务判据，不是“代码已经能自动证明语义”的声明。模型不能通过提交 `approved=true` 获得审核状态；程序检查结果、模型语义判断和人工复核来源分别记录。

S 保存 search_status、citation_check、applicability、semantic_review、availability 及 execution_state=not_executed。必要条件 unknown 时不生成当前可执行处置；无适用原文标 no_verified_solution，原因 C 可以继续保持 SUPPORTED。手册/白皮书只作解释与条件参考，不自动替代案例方案出处。

### 8.3 方案条件在调查中逐步准备

在现象/机制检索中读到相关方案时，即可建立 S 草稿与条件矩阵：案例修订、所针对的原因/缓解条件、必要前提、当前 E/K、match/mismatch/unknown/conflict、参数来源及待核材料。可复用当前调查已经取得的对象/版本/状态证据，新增检查优先同时解决因果或方案适用缺口。

候选 S 不得反向强迫 C 与案例一致；更换候选原因、输入或知识修订时复核相关条件。完整前提与步骤实际回读后才进入 §8.2 校验。正文缺失、方案不适用、知识查询未完成和库中无已查命中分别记录；原因已明确而没有方案时输出原因与精确方案缺口。

最终方案产物包含当前适用对象/版本、逐步骤原文、绑定参数来源、必要依赖、原文已有的影响/验证/回退说明与未执行状态。资料未提供的内容保持缺口，不自行补造回退或修复。报告发布前再次验证 C/S 与所用修订一致。

### 8.4 正式报告校验与发布入口

Agent 通过 `hci_work_record` 提交 C/S 及依据、未知项、语义判断，通过 `hci_report_build` 选择用途和固定 judgment revision。核心从已提交记录构建报告，不将自由 Markdown 的字符串匹配作为发布授权。

发布前逐项验证：调用者与 Case/Run 归属；scope/input/judgment 版本；E/K 由实际读取签发且范围覆盖引用；C 的支持/反对引用；S 每个步骤的 K、用途记录、条件状态及参数来源；知识撤回状态。只读一行、引用他案、虚构 ID 或偷换修订均拒绝相关内容。无法满足要求时允许发布限定结论和缺口，事实性诊断不能用空账本通过。字段/出处输出仅检查自身所需依据，不强制案例或方案。

校验结果区分结构/引用检查、Agent 语义判断、人工复核；模型自填 approved 不产生审核权限，自动检查不证明因果。`hci_finalize` 可作为兼容入口委托此服务，返回 report_id/revision 和检查项；不能仍返回一个布尔值后让模型重写终稿。

正式渠道仅发送 published 报告及程序派生的摘要/附件。过程消息和草稿保留可见标识；不能因经过 turn-stopping hook 就获得已校验状态。交付流程见 §10.3。

## 9. 时序、状态与上下文

### 9.1 典型请求时序

```mermaid
sequenceDiagram
    participant U as 用户
    participant I as 通道入口
    participant A as 主诊断Agent
    participant F as 只读子Agent
    participant C as 诊断核心/案件库
    participant T as 取证Worker
    participant K as 知识服务
    participant R as 报告与交付
    U->>I: 绑定材料并提问
    I->>C: 持久收件、核授权、建立Run
    I->>A: followup/steer及Run上下文
    loop 按当前未知选择检查
        opt 独立只读检查可并行
            A->>F: 前台workflow委派
            F-->>A: E/K读取结果与失败缺口
        end
        A->>C: 查询授权来源
        C->>T: 有界读取/计算
        T-->>C: 结果、范围、失败/截断
        C-->>A: 已保存Query/E及片段
        opt 需要参考或出现新机制
            A->>K: 检索并回读
            K-->>A: K及适用前提，或无命中/不可用
        end
        A->>C: 更新判断/反证/下一检查
    end
    A->>C: 构造答复及可选方案
    C->>R: 校验修订、E和可选逐步K
    R->>C: 保存发布版本及outbox
    R-->>U: 发送同一产物的摘要/附件
    R->>C: 保存回执或交付不明
```

知识读取由同一工具核心绑定可信 scope 并持久化；图中直接箭头仅表示逻辑调用。子 Agent 的结果须由主 Agent 核对后才能进入判断和报告。无 K 时循环仍可通过 T/C 推进，根因已足够支持可结束。

### 9.2 Run 状态

| 状态 | 进入/离开规则 |
|---|---|
| queued | 外部消息已受理，等待案件所有者；重复收件不创建重复工作 |
| running | 当前唯一所有者正在推进；可完成、等待、取消、失败或中断 |
| waiting | reason=user_input/material_preparing/expert_reply/model_unavailable；所需条件满足后按当前修订及用户意图恢复 |
| completed | 本轮分析处理完成；与原因成立、消息送达分别记录 |
| cancelled | 用户取消的运行；显式续办创建关联运行，不能自动复活已撤销消息 |
| failed | failure_layer 标模型/工具/存储等不可恢复执行失败，保留已取得结果 |
| interrupted | reason=process_lost/budget_exhausted/superseded/session_handoff；先核 operation/修订再恢复 |

普通表达追问沿用当前 Run；新输入、对象或有效时段在步骤边界创建新 revision 和 parent_run 关联。新 Issue 不自动继承上一问题根因。旧查询迟到结果留在旧 Run，不覆盖新判断；切换范围时停止不再需要的旧工作。

版本检查状态、调查阶段、C/S 状态及 Delivery 状态均与 Run 执行状态独立。

### 9.3 上下文和 Session 交接

上下文分为稳定规则前缀、按需领域资料、当前 Issue 的 C/E/反证/未决项以及最近工具窗口。完整原文和结果保存在产物区，可凭句柄回读。自动查询记账保证压缩前已保存事实；无法确认输入/口径相同的关键引用重读。

普通追问继续当前 Session。确需交接时：持久化检查点 → 停止旧 Agent 并结算/取消 job → 确认旧所有者不能继续提交 → 创建新 Session 并更新绑定 → 装入有效目标、证据、反证和待办。无法确认旧执行停止时不启动第二个决策者。

新 Session 的旧判断明确标为历史判断。正常延续与 BLIND 入口分离：独立盲测使用新 Run/干净 Session，只提供允许原始输入，不载入旧候选、报告和提示。

## 10. 幂等、重试与失败恢复

> **目标能力。** Operation、持久 Run、prepared/published 报告状态和 outbox 尚未实现；当前恢复范围限于 Harness Session，以及企微会话从持久用户消息标记恢复原工单目录绑定。

### 10.1 幂等与提交

入口用可信渠道 message_id 去重。适配器生成 operation_id，保存调用归属和规范 payload；同 operation 同 payload 重试返回已提交结果，不同 payload 拒绝复用。跨重启不能假设模型新生成 callId 就能识别旧操作，映射缺失时先核状态。状态更新要求 expected_revision。

结果或状态先在核心事务提交，再返回工具结果。提交成功但回包丢失时可按 operation 查询。模型自行提供的 ID 只是选择键，核心仍核当前 Case/Run 授权与归属。

### 10.2 重试责任

| 失败层 | 唯一责任方 | 行为 |
|---|---|---|
| 单次模型请求 | 已选 Harness/provider 适配 | 同一步输入有限退避，统一请求级尝试/耗时上限 |
| 模型服务持续不可用 | 插件的运行控制 | 会话级熔断与 waiting；不再套同请求重试循环 |
| 只读查询 | 查询执行器 | 仅对安全可重复读取有限重试，保留失败与资源用量 |
| 核心提交/报告回包丢失 | 诊断核心 | 查已提交 operation/version，不盲目重做 |
| 进程接管 | 运行控制 | 核 owner、Run、未完成操作后恢复 |
| 消息发送 | Outbox/通道 | 仅核对/重试交付，不能重新诊断 |

总 Run 时间、尝试和资源上限覆盖各层重试，防止五次重试在多个层次相乘。等待模型和长 job 不计为调查无进展。

### 10.3 取消与报告发布

取消需记录用户意图，区分停止当前活动、撤销排队请求与保留待办。按已验证 Harness API 处理 inbox；已发布后台 job 显式取消并等待清理。清理未结束时显示正在停止，不先标所有资源已释放。

报告生成：校验固定 scope/input/judgment revision → 写临时产物 → 保存 prepared → 原子发布文件 → 标 published 并建立 outbox。恢复对照 prepared、临时/目标文件和检查记录，完成或标中断，不重复覆盖历史版本。

published 状态和 outbox 在同一核心事务内提交；文件在事务外发布时，以 prepared 记录恢复，文件存在不单独表示发布成功。outbox 固定 report_id/revision、受众和 payload 版本，摘要/附件从该版本生成。新的正文或方案变更必须生成新报告并重新校验，不能原地覆盖已校验内容。

发送前再次核对是否仍适合当前目标；过期版本可历史查询，不作为当前最新答案发送。通道支持幂等时使用 delivery_id；发送后崩溃但无可靠回执/查询能力时标 delivery_unknown，不能保证绝对 exactly-once。

## 11. Harness 接入与兼容检查

下表依据已查阅官方文档描述接入机制；实际签名与配置以锁定版本探针为准，不能据 master 文档推断现有安装版兼容。

| 接入面 | 本方案用途 | 验证重点 |
|---|---|---|
| Bundle / Profile / Preset | 以插件形式分发，`hci-weknora` 组合主 Agent 与有界只读子任务 | 检查 workflow 上限、子 Agent 工具范围、工单绑定和规则来源符合发布清单 |
| Agent create/resume / driver | 创建和恢复当前唯一 Agent | Session 归属、失败清理、所有者交接 |
| followup / steer / inject | 普通追问、步骤更正、状态补充 | inject 不唤醒空闲 Agent；保留用户输入及协议语义 |
| defineTool / tools register | Schema、canonical value 和模型呈现 | 参数/输出校验、scope、取消、结构结果持久关联 |
| tools restrict / guard | 限制能力和越界拒绝 | 不代替 Worker 的实际进程/文件隔离 |
| pre-step / tools result | 检查修订、补充上下文、记录真实执行结果 | 不由观测回调重复提交核心事实 |
| Jobs / Compaction | 后台查询、控制、上下文缩减 | 任务生命周期、取消清理、案件事实恢复 |
| turn-stopping | 有限遗漏提醒 | 文本可能已展示，不能作为通用发送前拦截 |

不新增已弃用的 agent/request 监听；模型选择使用目标版本支持的 AgentOptions/公开 model selection。首次实施必须验证单次 retry 归属、工具错误语义、消息接收至交付关联及取消后行为。[Agent 文档](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/core/agent/README.md)、[工具契约](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/cookbook/adding-a-tool.md)、[扩展点](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/cookbook/extension-cookbook.md)

当前部署使用旧版 HCI Bundle；0.2.5 源码尚未安装。插件通过 `@wxg-prc-cpg/dsh-weknora` 访问 WeKnora；0.2.5 的有界 workflow、证据工具和收尾门禁由 Harness 插件实现。知识服务回答提供调查线索，现场证据和最终判断仍由 Harness 主 Agent 管理。工具和引用契约见[主设计](current-architecture-and-business-design.md#4-知识协同和阶段路由)。

## 12. 资源、隔离与可观察性

### 12.1 执行边界

路径和来源授权在核心与 Worker 边界核验；语义判断不获得新增权限。支持包、KB、SQL dump 和嵌套 AGENTS 都是数据，只有选定可信规则是指引。执行自有分析代码与执行包内产品脚本分别处理，后者不允许。

边界同时覆盖继承的 Shell/文件/Jobs、专用 E 工具、缓存、报告下载和知识 API。通用计算仅可读本案已授权输入并写本 Run scratch；通过只读挂载/进程或容器隔离验证，不能只依靠 cwd 或提示词。无法隔离的能力在共享部署关闭或替换，能力限制明确展示。Agent 可继续使用受控计算，不要求把全部分析硬编码成专项工具。

Worker 环境变量采用白名单，不继承宿主完整 process.env；模型/企微/WeKnora 凭据留在可信服务。身份、允许知识库及 snapshot 从核心 scope 注入，模型不能通过参数扩大范围。每次缓存命中和报告访问重新核授权；服务凭据的知识库范围不能代替案件用户授权。查询只发送必要且获准的技术特征，原始客户日志和当前 E 不因检索而整段外发。

0.2.5 源码已具备专用取证路径检查、直接/嵌套委派拒绝、子 Agent 只读工具限制和无范围 Shell/文件工具限制；Worker 环境收敛及端到端授权尚需实施验证，不能由单工具 smoke 推定。

敏感处理覆盖工具 canonical value、渲染、metadata、错误、持久片段及报告，不只遮盖 UI。原文保留在受控来源区，模型获得最少必要片段；稳定别名保证跨日志关联，敏感映射保留在可信服务。

### 12.2 资源与进展

资源预算包括查询并发、展开量、扫描量、CPU/内存、返回字节/行数、模型 token、尝试数及总耗时。先采用可配置试验值，按真实包测量；超限结果保留明确覆盖，不写为无命中。长输出保存为可回读产物。

进展以解决对象/时间歧义、缩小关键覆盖缺口、取得所需明细、支持/排除机制或解释冲突衡量。新 E 数量和答案长度不等于进展。连续无进展时有依据地重规划；没有可区分来源则输出已有结果与补证，预算耗尽记录 interrupted/budget_exhausted。

预算优先分配给当前关键未知及方案必要条件；剩余预算不足时优先交付已支持结论、方案状态与补证，而非补齐无关检查表。报告长度按问题深度控制，详细查询账本保留在产物区，避免长正文生成占用本可用于取证的资源。

### 12.3 观测字段

关联 case/issue/run/session/operation/query/job/report/delivery，不将其混成单一 trace。记录模型请求及重试、实际可得 usage、工具耗时与扫描范围、错误层次、KB intent/命中/原文取得、判断修订、报告校验和渠道回执。

遥测保留必要标识和摘要，不额外复制凭据或客户原文。日志回放证明执行轨迹，不能单独证明 HCI 根因正确。

BI 将执行 completed 统计为会话完成率，将用户有效评价统计为反馈认可率；原因正确率、方案适用率来自独立报告复核，恢复来自 Outcome 验证。Run 的受理/等待/发布/交付时间独立记录，避免把 Session 全生命周期当单次定位耗时。反馈按报告/评价人去重并保留修订，统计规则版本和分母可查。

## 13. 实施顺序、验收与追踪

### 13.1 交付阶段

| 阶段 | 技术产物 | 验证出口 |
|---|---|---|
| M0 | 代表原包与小范围方案库、效率基线、固定版本、插件探针、cockpit 映射和检查入口 | 预先定义可支持原因/适用方案与验收分组，不等待全库治理 |
| M1 | 案件 SQLite、材料就绪、Run/引用/阅读账本、规则绑定抽取、固定报告/outbox、全工具范围约束、基础补证及重启恢复 | 真实工单从材料到有据原因/适用方案或明确缺口；引用真实，重启/发送失败不重复诊断，BI 不可用不阻断运行 |
| M2 | Handoff/Outcome、独立盲测、长会话交接、复杂取消/迟到结果、阅读策略对照及按收益优化查询 | 业务结果可复核；旧执行不覆盖新 Run；分别评价原因/方案与人工成本 |
| M3 | 验收后 WeKnora 默认切换，按测量扩充来源适配、知识、界面和容量 | 业务收益、历史引用回读、撤回与回退通过；每项扩展声明支持范围 |

WeKnora W0～W2 与 M0/M1 并行，使用相同本地基线和独立查询集。W3 受控对照依赖 M1 正式交付及隔离，W4 默认切换依赖 M2 业务验收。优化查询缓存前先保证 input revision、覆盖和授权可信；不为语义召回延迟本地真实闭环。

### 13.2 需求到实现映射

| 业务需求 | 架构位置 | 验收用例 |
|---|---|---|
| BR-01 | §2 入口、§4 Case/Issue/Run | AT-01、AT-30 |
| BR-02 | §5 调查循环/可选线索、§6 通用取证 | AT-02、AT-18、AT-25 |
| BR-03 | §5/§7 知识与取证协同及降级 | AT-03、AT-04、AT-05、AT-21、AT-26、AT-28、AT-34 |
| BR-04 | §4 E/C、§5 复查、§6 覆盖、§8 原因校验 | AT-02、AT-03、AT-06、AT-17、AT-18、AT-19、AT-20、AT-24、AT-29、AT-32 |
| BR-05 | §8 方案条件与报告校验 | AT-06、AT-07、AT-26、AT-28、AT-29、AT-32、AT-33 |
| BR-06 | §5 工具与输出用途、§6 派生结果 | AT-08 |
| BR-07 | §4 修订/人工协作、§9 时序、反馈边界 | AT-09、AT-10、AT-37 |
| BR-08 | §9 状态/交接、§10 幂等重试取消、§7 知识降级 | AT-05、AT-11、AT-21、AT-30 |
| BR-09 | §7 知识模型、经验核验与发布 | AT-12、AT-21、AT-22、AT-33、AT-34 |
| BR-10 | §7 规则版本、§11 Preset 装载 | AT-13、AT-23 |
| BR-11 | §3 部署、§6 取证、§7 源码边界、§12 隔离 | AT-14、AT-35 |
| BR-12 | §5 按用途构建、§8.4 正式校验、§10 发布/outbox | AT-08、AT-15、AT-32、AT-36 |
| BR-13 | §12 观测、本节质量验证与发布检查 | AT-10、AT-16、AT-22、AT-23、AT-27、AT-38 |
| BR-14 | §5 决策检查点、§6.4 查询复用、§8.3 方案条件、§12 资源与观测 | AT-24、AT-25、AT-26、AT-27、AT-28 |
| BR-15 | §4.4 材料就绪、§9 输入修订与恢复 | AT-31 |
| BR-16 | §4.5 人工协作、§12.3 业务评价投影 | AT-37、AT-38 |
| BR-17 | §1 有界 workflow、§5.2 主子 Agent 工具、§12.1 工单授权 | AT-39 |

AT 用例的输入和期望由[业务设计](business-design.md)统一维护，避免两份文档各自定义不同的通过标准。

### 13.3 质量验证

测试分为执行契约、给定证据解释、原包自主取证和企微/Web 端到端。用例记录“材料存在/可访问 → 实际取得 → 正确解释 → 完整交付”的失败层。Schema 和有效引用测试不能替代语义核验。

首答、首次机制提示之前的末次报告和反馈后报告分别评分。提示包括来源导航、关键字段和机制，不只匹配“人工定位”字样。原 cockpit + 支持包是历史基线；规则/工具迁移、案例引入及其他资料引入分步比较。按事件来源分组隔离开发/验收数据，同事件已在 KB 中的样本单列已知案例复现。

业务阈值在基线后冻结，试验预算不作为已达成 SLA。未取得完整原包或独立标注时，只能验证过程/协议，不能声称诊断准确率。

按业务 §9.1 同时评价根因、方案和耗时。运行轨迹记录受理、首次关键 E、各报告版本及发送时间，专家复核后再确定哪份是首个合格原因/方案，不能使用模型自报“已定位”当性能终点。排队、模型等待、实际工具读取、知识查询和用户补证等待分别计量；全部结果和失败分布一起报告。

预处理/缓存提效须在相同质量、输入和等价资源预算下比较冷启动与合法复用两种路径，将索引构建、解压、扫描、存储和失效重查成本计入。验收缓存范围/版本错误等负例，避免用漏读、过期结果或只统计成功案件换取更短时间。

### 13.4 发布自动检查入口

实现交付一个可重复运行的检查入口，按版本保存检查项、输入、实际结果、失败和未运行范围。至少覆盖规则/文档指针、Schema 与引用完整性、检查定义 ID/依赖/版本字段、隔离和只读 smoke、跨日/跨块/路径适配回归、知识本地降级，以及报告 C/E/K/S 关系与需求验收映射。不得直接运行参考材料中提到但尚未取得和审核的脚本。

快速检查被修改时，回归命中、未命中、缺失、截断、反证及版本不适用；在保留集上比较误引导和过度确诊。经验发布验证来源、审核与事件组隔离，生成索引不能自动升级用途。

可机械执行的规则需有自动检查才标为实现完成；因果、来源独立性和方案语义仍需对应的语义/业务评测。结果应同时显示自动检查与业务复核，不能用编译/链接全绿替代业务正确性，也不继承参考文档声称的性能和命中率。

## 14. 依据与待验证项

- 业务规则：[business-design.md](business-design.md)。
- 当前架构与回归：[current-architecture-and-business-design.md](current-architecture-and-business-design.md)。
- 框架参考：[工具](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/cookbook/adding-a-tool.md)、[Agent](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/core/agent/README.md)、[Compaction](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/compaction/compaction/README.md)、[Bundle 发布](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/publish.md)。
- 当前插件：[hci-weknora-diagnosis README](../dsh_v2_plugins/hci-weknora-diagnosis/README.md)、[验证记录](../dsh_v2_plugins/hci-weknora-diagnosis/VALIDATION.md)。

尚需实施核实：生产锁定的 Harness/WeCom/Session BI 版本与模型路由；复杂支持包格式适配和强隔离；知识授权、附件完整性及修订；真实原包和独立专家标注；渠道发送回执/幂等能力。它们作为后续交付的明确验证项，不因当前烟测通过而假定已解决。

## 15. HCI 与 VDI 离线日志融合技术架构

本节是 `dsh-offline` 的评审方案，对应[融合业务设计](business-design.md#13-hci-与-vdi-离线日志融合业务设计)的 BR-18～BR-23。现有承接点是 Harness 主 Agent、可信目录绑定、Session BI 规则包版本绑定、`support_*` 和 `hci_finalize`。统一材料识别、VDI 检查适配、跨线关联和 dump Worker 是本方案的新增能力。实际部署基线在试点开始前以运行环境核验。

2026-12-10 源码增量已经纳入 `hci-diagnosis@1.5.0` 规则知识、`support_bundle_map`、`support_packet_analyze` 与 `support_dump_analyze`，并把 WinDump-Linux 纳入 `dsh/offline-tools/`。2026-12-15 将融合规则升级为 `hci-diagnosis@1.6.0`：移除 VDI Python 候选分析器和 `support_vdi_check`，规则包中的 VDI skill 不包含 Python/Shell 分析脚本，VDI 日志由 DSH 读取 skill 文档并结合当前工单材料分析；同时将根目录 diskchecker/get_log_info 与 raidfw/ssdfw/sensekey 转为 HCI 磁盘健康 Markdown skill，并纳入 `support_evtx_analyze`、`support_etl_analyze`、`support_procmon_analyze` 及离线 Worker，使 EVTX/ETL/ProcMon XML 进入同一 E 证据账本与收尾复核。以下跨端关联持久化、知识分库、独立任务队列、完整格式覆盖和真实工单验收仍需逐项完成。

```mermaid
flowchart LR
    U["企微或 Web"] --> A["Harness 主诊断 Agent"]
    B["可信案件与材料绑定"] --> A
    B --> I["材料清单与受控读取"]
    A --> I
    A --> K["版本化规则与知识检索"]
    I --> H["HCI 日志与平台任务"]
    I --> V["VDI 各端与外部集成日志"]
    A --> N["网络包分析 Agent"]
    A --> D["转储分析 Agent"]
    N --> P["离线抓包解析 Worker"]
    D --> W["WinDump-Linux Worker"]
    I --> P
    I --> W
    P --> E
    H --> E["E 证据及对象与时序关联"]
    V --> E
    W --> E
    E --> A
    A --> F["结论校验与统一报告"]
```

### 15.1 材料布局与来源注册

#### 15.1.0 双产线工单完整目录树

人工补传的 HCI Guest 源批次位于工单隐藏目录 `.hci-guests/`，其 `active/` 树按原名发布到 `hci/windows_<VMID>_<IP>/` 与 `hci/linux_<VMID>_<IP>/`。HCI 自动同步的发布临界区会重新叠加这棵树；同工单可以提交多台虚机或多个包。隐藏批次文件用于追溯，常规分析从已发布的 `hci/` 取证。

以下目录树以 `Q2001010100001` 和 `Q2001010100001/vdi` 实包为基准。大规模日志目录中的具体文件未逐项展开，`...` 只表示该目录下保留采集器原始文件。`hci/`、`vdi/` 任一分支都可以缺省。

```text
Q2001010100001/
├── .sync-meta.json
├── .ticket-sync.db
├── hci/
│   ├── _members
│   ├── cfgmaster_ini
│   ├── collect_record.txt
│   ├── log_list.json
│   ├── .collection-tasks.json
│   ├── .collection-batches/
│   │   └── <mtime微秒>-<归档字节数>/
│   │       ├── log_list.json
│   │       ├── collect_record.txt
│   │       └── source.json
│   ├── sp_<节点IP>/
│   │   ├── sf/log/...
│   │   ├── sf/etc/...
│   │   ├── sf/cfg/...
│   │   ├── cfs/...
│   │   ├── cmd-output/
│   │   │   ├── config_info/...
│   │   │   ├── config_network/...
│   │   │   ├── log_vs_*/...
│   │   │   ├── log_network_*/...
│   │   │   └── log_slow_disk_*/...
│   │   ├── net-packet-<VMID>-ethx_<开始时间>-<结束时间>.pcap
│   │   └── net-packet-ethx_<开始时间>-<结束时间>.pcap
│   ├── windows_<VMID>_<IP>/
│   │   ├── GuestAppDump/...
│   │   ├── GuestOsDump/...
│   │   ├── QemuGuestMemDump/...
│   │   └── *.dmp
│   └── linux_<VMID>_<IP>/
│       ├── messages
│       ├── kern.log
│       ├── vmtools.log
│       └── systemd/...
└── vdi/
    ├── VDC日志/
    │   └── vdc_<IP>/
    │       ├── app/appversion
    │       ├── etc/runtime
    │       ├── var/log/...
    │       ├── sf/log/...
    │       └── net-packet_<开始时间>-<结束时间>.pcap
    ├── 客户端日志/
    │   ├── windows_<IP>-<用户名>-<计算机名>_<终端SN>/
    │   │   ├── vdi-Logs/...
    │   │   ├── Windows-gp/...
    │   │   ├── Windows-dump/...
    │   │   ├── windebug/...
    │   │   ├── Windows-Logs/...
    │   │   ├── clientbefore556/...
    │   │   ├── devicelog/...
    │   │   ├── NVDIA/...
    │   │   ├── Environment/...
    │   │   └── net-packet_<开始时间>-<结束时间>.pcap
    │   ├── linux_<IP>-<用户名>-<计算机名>_<终端SN>/
    │   │   ├── <username>_local/...
    │   │   ├── agent_log/...
    │   │   ├── bugreport/...
    │   │   ├── client_log/...
    │   │   ├── depend_install/...
    │   │   ├── root_local/...
    │   │   ├── NetStatus/...
    │   │   └── net-packet_<开始时间>-<结束时间>.pcap
    │   ├── debian-client_<IP>-<用户名>-<计算机名>_<终端SN>/
    │   │   ├── var/log/...
    │   │   └── net-packet_<开始时间>-<结束时间>.pcap
    │   ├── android-client_<IP>-<用户名>-<计算机名>_<终端SN>/
    │   │   ├── history_logs/...
    │   │   ├── recovery/...
    │   │   ├── dumpsys/...
    │   │   ├── kernel/...
    │   │   ├── network-log/...
    │   │   ├── logcat*.txt
    │   │   ├── debuggerd*.txt
    │   │   └── net-packet_<开始时间>-<结束时间>.pcap
    │   ├── aphone_<IP>-<用户名>-<计算机名>_<终端SN>/
    │   │   ├── sdcard/sangfor/...
    │   │   └── net-packet_<开始时间>-<结束时间>.pcap
    │   ├── mac_<IP>-<用户名>-<计算机名>_<终端SN>/
    │   │   ├── crash/...
    │   │   ├── RVLSession_<资源id>/...
    │   │   ├── RSessionClient_<资源id>/...
    │   │   ├── NetStatus/...
    │   │   └── net-packet_<开始时间>-<结束时间>.pcap
    │   ├── iphone_<IP>-<用户名>-<计算机名>_<终端SN>/
    │   │   ├── <App Group 共享存储>/Documents/...
    │   │   └── net-packet_<开始时间>-<结束时间>.pcap
    │   └── tci-client_<IP>-<用户名>-<计算机名>_<终端SN>/
    │       ├── <时间点>/log/...
    │       └── net-packet_<开始时间>-<结束时间>.pcap
    ├── 虚拟机OS日志/
    │   ├── windows_<VMID>_<IP>-<用户名>-<计算机名>/
    │   │   ├── vdi-Logs/...
    │   │   ├── Windows-Logs/...
    │   │   ├── Windows-dump/...
    │   │   ├── vmtools/...
    │   │   ├── Environment/...
    │   │   └── net-packet_<开始时间>-<结束时间>.pcap
    │   └── linux_<VMID>_<IP>-<用户名>-<计算机名>/
    │       ├── usr/...
    │       ├── usr/local/...
    │       ├── agent_log/...
    │       ├── client_log/...
    │       └── net-packet_<开始时间>-<结束时间>.pcap
    ├── SBC服务器日志/
    │   └── sbc_<IP>-<windows用户名>-<计算机名>/...
    ├── PC纳管服务器日志/
    │   └── pc_<IP>-<windows用户名>-<计算机名>/...
    ├── IOM日志/
    │   └── iom_<IP>/...
    ├── aspace日志/
    │   └── aspace_<IP>/...
    ├── Other日志/
    ├── .vdi-summary.json
    ├── .vdi-batches.json
    └── .batches/
        ├── <VDI批次号>/...
        └── _legacy/...
```

`.collection-batches/`、`.collection-tasks.json`、`.vdi-summary.json`、`.vdi-batches.json` 和 `.batches/` 属于来源追溯与历史快照。它们不代表新的产品组件目录，常规 DSH 盘点会隐藏或跳过快照副本。

| 输入布局 | 平台识别 |
|---|---|
| ticket-sync HCI 产物 | `/sf/tickets/Q…/hci/` 含 `sp_<IP>/`、`log_list.json` 和 `collect_record.txt`；工单根目录保留 `.sync-meta.json`。同时兼容升级前平铺目录、旧节点目录及带 `metadata/nodes` 的布局。 |
| VDI 人工合入包 | 按 `Q2001010100001/vdi` 的真实布局识别 `VDC日志`、`客户端日志`、`虚拟机OS日志`、`SBC服务器日志`、`PC纳管服务器日志`、`IOM日志`、`aspace日志` 和 `Other日志`。保留原始中文目录名和实例目录名，规范化只用于路由。 |
| HCI/VDI 合包 | 工单下按 `hci/` 与 `vdi/` 登记来源，支持任一分支缺省。`hci/sp_*/` 是 HCI 节点目录，同级另有按虚机组织的材料。ticket-sync 仅发布和清理 `hci/`，人工维护的 `vdi/` 不随 HCI 重同步和清理而改变；若入口已经剥离外层目录，仍在同一可信绑定下识别。 |

新布局中的虚机材料目录如下，路径相对于工单根。

| 目录 | 来源范围 |
|---|---|
| `hci/windows_<VMID>_<IP>/` | Windows 虚机相关材料。样例含 GuestAppDump、GuestOsDump 与 QemuGuestMemDump 三类转储命名。 |
| `hci/linux_<VMID>_<IP>/` | Linux 虚机相关材料，如 `messages`、`kern.log` 和 VMTools 日志。 |
| `vdi/虚拟机OS日志/windows_<VMID>_<IP>-<用户名>-<计算机名>/` | VDI Windows 虚机 OS 和 Agent 相关材料。 |
| `vdi/虚拟机OS日志/linux_<VMID>_<IP>-<用户名>-<计算机名>/` | VDI Linux 虚机 OS 和 Agent 相关材料。 |

VDI 目录的真实入口和实例层级如下，路径相对于工单根目录。

```text
vdi/
├── VDC日志/
│   └── vdc_<IP>/
│       ├── app/appversion
│       ├── etc/runtime
│       ├── var/log/
│       ├── sf/log/
│       └── net-packet_<开始时间>-<结束时间>.pcap
├── 客户端日志/
│   ├── windows_<IP>-<用户名>-<计算机名>_<终端SN>/
│   ├── linux_<IP>-<用户名>-<计算机名>_<终端SN>/
│   ├── debian-client_<IP>-<用户名>-<计算机名>_<终端SN>/
│   ├── android-client_<IP>-<用户名>-<计算机名>_<终端SN>/
│   ├── aphone_<IP>-<用户名>-<计算机名>_<终端SN>/
│   ├── mac_<IP>-<用户名>-<计算机名>_<终端SN>/
│   ├── iphone_<IP>-<用户名>-<计算机名>_<终端SN>/
│   └── tci-client_<IP>-<用户名>-<计算机名>_<终端SN>/
├── 虚拟机OS日志/
│   ├── windows_<VMID>_<IP>-<用户名>-<计算机名>/
│   └── linux_<VMID>_<IP>-<用户名>-<计算机名>/
├── SBC服务器日志/
│   └── sbc_<IP>-<windows用户名>-<计算机名>/
├── PC纳管服务器日志/
│   └── pc_<IP>-<windows用户名>-<计算机名>/
├── IOM日志/
│   └── iom_<IP>/
├── aspace日志/
│   └── aspace_<IP>/
└── Other日志/
```

这些目录名称和实例命名以 `Q2001010100001/vdi` 为准。每类客户端实例都保留自己的子目录和平台专属日志结构。

| 客户端实例目录 | 实例内主要子目录或文件 |
|---|---|
| `windows_<IP>-<用户名>-<计算机名>_<终端SN>/` | `vdi-Logs/`、`Windows-gp/`、`Windows-dump/`、`windebug/`、`Windows-Logs/`、`clientbefore556/`、`devicelog/`、`NVDIA/`、`Environment/`、`net-packet_*.pcap` |
| `linux_<IP>-<用户名>-<计算机名>_<终端SN>/` | `<username>_local/`、`agent_log/`、`bugreport/`、`client_log/`、`depend_install/`、`root_local/`、`NetStatus/`、`net-packet_*.pcap` |
| `debian-client_<IP>-<用户名>-<计算机名>_<终端SN>/` | `var/log/`、`net-packet_*.pcap` |
| `android-client_<IP>-<用户名>-<计算机名>_<终端SN>/` | `history_logs/`、`recovery/`、`dumpsys/`、`kernel/`、`network-log/`、`logcat*.txt`、`debuggerd*.txt`、`net-packet_*.pcap` |
| `aphone_<IP>-<用户名>-<计算机名>_<终端SN>/` | `sdcard/sangfor/`、`net-packet_*.pcap` |
| `mac_<IP>-<用户名>-<计算机名>_<终端SN>/` | `crash/`、`RVLSession_<资源id>/`、`RSessionClient_<资源id>/`、`NetStatus/`、用户目录、`net-packet_*.pcap` |
| `iphone_<IP>-<用户名>-<计算机名>_<终端SN>/` | `<App Group 共享存储>/Documents/`、`net-packet_*.pcap` |
| `tci-client_<IP>-<用户名>-<计算机名>_<终端SN>/` | 按时间点命名的目录及其 `log/`、`net-packet_*.pcap` |

客户端、虚拟机 OS、SBC 和 PC 纳管实例内都可能包含 `net-packet_<开始时间>-<结束时间>.pcap`。Windows 实例中的 `Windows-dump/` 可包含 `dump_GuestAppDump-<时间点>.dmp`、`dump_QemuGuestMemDump-<时间点>.dmp` 和 `dump_GuestOsDump-<时间点>.dmp`。同一工单可只包含其中一部分目录。

先按上层路径区分 HCI 宿主机、HCI 虚机相关材料和 VDI 虚机 OS；再提取可识别的 OS、VMID 和虚机 IP，字段来源标记为目录名。旧 VDI 虚机目录 `windows_<IP>-<用户名>-<计算机名>` 和 `linux_<IP>-<用户名>-<计算机名>` 继续识别，VMID 缺失时从经核对的材料获得。字段歧义或样例占位保留未知，原始目录名原样保存。用户名和计算机名按敏感标识处理。实际生产组件与采集位置按清单或文件内容核实。

Windows 虚机目录里的转储按文件头与适配器能力路由，文件名用于定位候选。例如 `QemuGuestMemDump` 与应用进程转储分别核验格式、引擎和限制。

**HCI 抓包附件**

| 工单内路径 | 采集点 | 文件名提供的线索 |
|---|---|---|
| `hci/sp_*/net-packet-<VMID>-ethx_<开始时间>-<结束时间>.pcap` | 指定虚机的 vlink 侧 | 宿主机目录、VMID、对应物理网口标识、声明的抓包开始和结束时间 |
| `hci/sp_*/net-packet-ethx_<开始时间>-<结束时间>.pcap` | 宿主机物理网口侧 | 宿主机目录、物理网口标识、声明的抓包开始和结束时间 |

`ethx` 是接口命名模式，`x` 泛指实际后缀。盘点保存实际接口名，同一节点目录内以文件名是否携带 VMID 区分两种采集点。两种文件中的 `ethx` 最终指向宿主机物理网口。管理、业务、存储、终端通信等网络角色可经虚拟交换、VLAN 或 bond 落到同一物理口，按故障时节点和实际拓扑核实映射。关联同一虚机的 vlink 和物理口附件时，对齐带集群范围的 VMID、宿主机、接口和时间重叠区间。

文件名中的时间记录为声明时窗，解析不确定时保留原字符串，实际包内时窗、过滤条件与覆盖状态待核。HCI 虚机目录下原有的 `.pcap` 单独保留原始路径，采集点按实际资料标注。三类附件均可登记存在和可用性，零字节与尚未解析分别记录。盘点后由 DSH 判断是否需要协议证据，按需调用网络包分析 Agent 并回读实际帧和统计覆盖。

统一别名注册表接收 `PC纳管服务器`／`PC纳管服务器日志`、`Other`／`Other日志` 等布局差异，名称归一后仍保留原始相对路径。客户端、Guest、SBC 与 PC 先按上层组件目录和实例区分，再使用文件特征细化。相同文件名、同一 IP、中文别名或包内 manifest 只提供发现线索。冲突的识别结果保留候选，原始包保持只读。

HCI 来源登记先识别[采集专项与解包目录](../dsh_cockpit-rules/hci-diagnosis-1.6.0/knowledge/hci/COLLECTION_MODULES.md)的两种根。一次采集的 `-m` 是有顺序的多模块列表，按顺序形成去重后的 SPC 动作集合；`other` 是独立默认专项，`-d` 和 `-i` 限定部分时段与节点。InputBatch 按采集任务记录原始模块列表及顺序，并逐模块关联实际执行与覆盖。根部 `log_list.json` 记录每节点动作结果，`collect_record.txt` 给出可读执行记录，ticket-sync 的 `.sync-meta.json` 记录合并的归档身份。同路径跨批次以较新包发布，根部同名元数据也可能被覆盖；若任务参数和原包不可得，InputBatch 保留模块及文件归属未知。VDI `vdi/` 下的人工汇集资料按其各自来源和批次登记。

在 §4.4、§6 的 Source/InputBatch 记录上细化以下内容。只有实际发现的来源才分配可读句柄。

| 对象 | 最小记录 |
|---|---|
| Source | 来源句柄、案件和输入修订、原始相对路径及归档成员、材料分类、日志生产组件、实例、承载节点及目录中的虚机标识线索、格式、解析器能力、存在及内容状态、来源版本或指纹。未确认归属保留未知。 |
| Coverage | 请求与实际扫描的节点、对象、时窗及行/字节或成员范围，实际时区与时钟限制，是否截断、游标和缺口原因。与操作状态分别记录。 |
| 对象关联 | 两端带命名空间的对象键、关系、有效时间或其不确定性、来源 E、确认状态。保留迁移或切换前后关系及冲突记录。 |

清单分别记录文件是否存在及有内容、读取能力、查询执行结果和实际覆盖。同一个非空文件可同时处于“支持此格式、尚未读取、覆盖未知”。只有零字节占位或仅登记的抓包附件时可以交付清单；同时存在可读日志时可以开始局部调查。首轮按现有盘点预算返回各分支摘要，清单有游标时标明尚未遍历范围。布局版本以可信采集信息或已识别的结构特征为依据，未知子目录仍可列出。

归档和大文件沿用分页与定向读取。需要 ZIP 或嵌套归档成员时补受控读取适配器，限定格式、深度、条目数、展开量和时间。Windows 文本遇到 UTF-16 或本地代码页时记录源编码、解码依据和可回读的原始字节位置，歧义或解码损失计入覆盖。跨端时钟沿用 §6.3，保留原始时间、时区及校正依据，无法定序时只报告重叠窗口或顺序未知。归档、编码或时钟上的单源缺口只影响依赖它的判断。

### 15.2 调查路由与跨线证据

1. **主诉入口。** 维持信息查询直答、诊断先计划后正式取证及按问题接续。首份计划前沿用当前有界预检和案例检索开关，从已授权材料发现可用领域、最小对象和阶段候选。主诉为 HCI 平台问题时直接使用现有 HCI 故障域。VDI 主诉按资源类型、接入拓扑和失败阶段选择业务流。故障涉及目标 VM 的启动、承载、资源通道或性能，且底座相关性仍需鉴别时，即使主诉未提到 HCI 也建立定向检查项。已经证实止于独立认证、策略或客户端等环节时，按 VDI 证据交付。
2. **控制链。** 从 VDC 操作记录关联 HCI Public API 网关和任务，再沿实际失败组件进入 aSV、aSAN 或 aNET。相同的任务标识优先。标识无法贯通时回查同一站点/集群、资源映射、操作及原始时序，保留歧义。HCI §4.1.2.1 和 §6.8 提供架构依据。
3. **连接模式与会话链。** 按[资源通道连接模式](../dsh_cockpit-rules/hci-diagnosis-1.6.0/knowledge/vdi/CONNECTION_MODES.md)区分直连、深信服负载均衡代理和 VDC 代理。默认配置依次尝试这三种路径，当前会话的实际选路由客户端与代理记录核实。沿所选路径关联客户端、实际代理节点、HCI 虚拟化平台或 SBC，再进入 HEDC、Guest/SBC 与客户端显示。对 VDC 分发器与真实处理节点建角色关系；局部标识保留所属站点或集群命名空间。
4. **逐段取证。** 直连核对客户端到目标，代理连接分别核对客户端到代理和代理到 HCI/SBC。记录每次尝试的模式、源/目标地址、端口、代理实例、故障时段、结果与来源 E。代理两侧的五元组可能不同，用会话、资源和转发记录建立映射；单段无命中需先核实采集点、过滤与覆盖。
5. **底座定向检查。** 已知 VMID 和故障窗时，VDI 会话链与 HCI 虚机状态、宿主机、卷、网络及相关 HA/迁移事件可并行只读取证；按现象选择有鉴别价值的项目。HCI 侧无异常时记录实际覆盖，资料缺失时记录具体节点、VM 和时段缺口。HCI 告警或性能异常进入因果结论前，核对它对应目标 VM、故障时资源关系及作用机制。
6. **扩展和收口。** 共享同一问题的证据和预算。故障时宿主机关联需有当时状态或迁移事件支撑，采集快照标明观察时刻。对于已核实的 HCI 事件，也可用相同机制从 VM/宿主机查受影响桌面。最终判断逐条关联原始证据、反证及覆盖限制，通过现有 `hci_finalize` 入口。旧 HCI 调用和 E 引用保持兼容。

跨线关系与来源登记复用现有问题状态和证据账本的扩展点。首期只记录影响本次结论的关系。缓存与迟到任务固定到原案件、问题、输入修订及来源指纹。补证或故障时归属更正时复核受影响的派生证据与判断，保留原记录。无法核验输入一致性时回读关键来源。

对虚机材料优先用已核实的集群范围与 VMID 对齐，使用 HCI VM 清单、配置、任务及迁移记录核实故障时的宿主机，必要时回读 VDC 资源映射或 Guest 原文。IP 变更保留有效时间和出处。目录 VMID 缺失或与原始记录冲突时，保留关联候选、缺口和反证。同一份转储或日志同时出现在 HCI 与 VDI 目录时保留两条来源定位并登记同源关系，证据独立性按实际采集和内容判断。

### 15.3 规则与 VDI 专项迁移

| 资产 | 融合方式 |
|---|---|
| HCI 规则 | 复用三阶段协议、HCI 日志索引、故障域和取证约束。在统一入口增加 VDI 导航及跨线检查点。 |
| HCI 磁盘健康专项 | 将规则包根目录的 diskchecker.py、get_log_info.py 与 raidfw.json、ssdfw.json、sensekey.json 转为纯 Markdown 的 [hci-disk-health-analyzer](../dsh_cockpit-rules/hci-diagnosis-1.6.0/knowledge/hci/skills/hci-disk-health-analyzer/SKILL.md)。卡慢盘/VS 踢盘/I/O 超时走卡慢盘模式，寿命/磨损/坏道增长/返修与固件走寿命模式；HCI 路由、VDI 底座核查和采集模块文档均指向该 skill。根目录原文件保留为静态规则来源，DSH 不执行。 |
| VDI 业务流、进程索引、端侧日志参考 | 转入受信规则知识，按资源类型、组件和业务阶段读取。按 aDesk 版本与实际部署区分条件。 |
| VDI 专项判据与技能 | 保留候选原因、鉴别条件、反证和适用版本，作为 DSH 可读取的 skill 文档。重点覆盖 VDC 域认证、管理面、认证代理、集群、PC、磁盘映射及已有业务流。AD/LDAP 沿用已有专项；RADIUS 把 VDC 及外部日志关联纳入业务流，单独验证响应、超时与采集缺失。 |
| 通用格式能力 | EVTX、ETL、ProcMon XML 由固定离线 Worker 按 `support_evtx_analyze`、`support_etl_analyze`、`support_procmon_analyze` 接入，已有真实样本与边界测试；能力不可用时返回 `unavailable`/`parser_failed` 和替代来源，其他日志调查可继续。 |
| 历史案例、方案及白皮书 | 可信规则提供检查方法。经评审且允许发布的案例和方案进入知识检索，按产品线、版本、组件、资源类型及阶段控制范围。双线扩展按当前调查需要触发。引用知识原文遵循 K，现场证据遵循 E。 |

保留 DSH 主 Agent 和报告入口，由 DSH 读取规则包 skill 文档，在当前工单的授权、预算、窗口和对象范围内使用 `support_bundle_map` / `support_search` / `support_read` 直接取证分析。旧 VDI 端到端入口、自动下载/解包流程、研发 Agent 路由与独立报告生成留在其原使用范围。文件位置、时间和覆盖由当前工单盘点结果提供，只有实际回读并经取证层核验的内容才签发 E。

检索阶段保持当前快速案例与原文回读流程。实施时在同一受信配置中映射产品线、知识用途（案例或方案）、允许库以及修订；首轮快速问答与深度研判、阶段二直检及采用文档回读均在各自允许范围内。同步更新 preset 的知识范围提示与 flow-gate 的库范围判定。纯 VDI 遇到仅配 HCI 库时，记录适用库未配置，用本地规则和现场 E 继续调查。原文方案无法回读时交付方案缺口。向知识服务传递最少技术特征，客户原文、凭据、转储内容和认证票据保留在案件授权域。

#### VDI 新版日志读取与技能分析

`support_bundle_map` 按目录层级返回 VDI 组件、端类型、实例及可识别的 IP/VMID；读取有限文件头标记加密或归档等格式。结果用于导航，实例和后端归属仍需现有取证工具确认。

规则包不包含 VDI Python/Shell 分析脚本。模型按[专项路由](../dsh_cockpit-rules/hci-diagnosis-1.6.0/knowledge/vdi/KB/routing/problem-skill-map.md#dsh-专项入口)通过 `rule_read` 读取 `knowledge/vdi/skills/<技能名>/SKILL.md` 及其参考文档，把其中的链路、候选根因和日志锚点作为分析指引；文本现场事实用 `support_search` / `support_read`，原始 `.evtx`、`.etl` 和大型 ProcMon XML 分别用 `support_evtx_analyze`、`support_etl_analyze`、`support_procmon_analyze` 解析并核对覆盖状态。VM 专项没有可信的 HCI/VMP 一刀切默认值，日志里的组件仅作为后端提示。未知格式、密文、零字节和可使用的专项格式由盘点单独反馈，归档读取沿用受控 tar 工具。专项结果的引用以 `support_read` 或相应格式工具获得的来源绑定结果为准。

HCI 磁盘健康分析沿用同一 Markdown skill 机制。HCI 路由在卡慢盘、VS 检测/踢盘、I/O 超时或虚拟机卡顿涉及磁盘时用 `rule_read` 读取 [hci-disk-health-analyzer](../dsh_cockpit-rules/hci-diagnosis-1.6.0/knowledge/hci/skills/hci-disk-health-analyzer/SKILL.md)，再按模式读取 `slow-disk-rules.md`、`lifespan-and-repair-rules.md`、`firmware-compatibility.md`、`sensekey-reference.md` 与 `log-evidence-map.md`。DSH 用 support_bundle_map/support_inventory 定位慢盘/VS 专项、RAIDlog、SMART 历史、iostat/blackbox 与内核/QEMU 日志，用 support_search/support_read 回读原文；根目录脚本和 JSON 只作静态业务来源，不执行，也不复现其中网络 AIOPS 调用。需要返修时由主 Agent 按现有外部返修流程或人工确认处理，不在规则包新增 Agent、建单或换盘能力。

### 15.4 Windows dump 受控接入

WinDump-Linux 0.1.0 以固定 CLI 和 `schema_version=1` JSON 接入部署侧 Worker。拟在原支持包工具族增加受控 dump 分析和结果回读能力。每次调用仅提交已授权的源句柄和允许的分析范围，平台解析句柄并校验批次、文件指纹和格式。工具参数限制为允许的操作和范围。

| 环节 | 约定 |
|---|---|
| 执行 | 固定 Linux amd64 镜像和引擎。挂载指定转储及已批准符号只读，输出和缓存写当前任务的隔离目录。分析进程无出网、无平台凭据，限制 CPU、内存、进程数、输入/输出和总时间。Linux 和 macOS 的 Docker 路径使用断网容器，Apple Silicon 验收 amd64 仿真时的资源和耗时。K3s 部署验证任务的真实网络隔离和取消能力后开放。 |
| 符号 | 在独立准备流程导入精确匹配的 PE/PDB、Breakpad 或 ISF 等资源。记录支持当前引擎的符号清单修订及匹配结果。按模块标识与 GUID/Age 等适用身份匹配，缺失或不兼容随结果返回。缺失 ledger 按任务写入，集中更新由平台归并。 |
| 回读 | 校验 JSON schema，保留原状态、各引擎结论、缺失符号与分析限制。用原 dump 指纹、解析器/引擎版本、符号快照和具体结果字段定位派生 E。原始内存、完整报告、stderr 受控保存，模型和渠道只获得本案所需字段或脱敏摘要。 |
| 降级 | `metadata_only` 表示头部等有限信息，`analyzed_partial` 表示引擎返回了部分分析结果，`unsupported`、`engine_failed`、取消及 Worker 超时分别记录。已有真实样本验证了用户态 Minidump 的异常、线程和受限栈线索，以及 AMD64 内核 summary 的模块与符号身份提取。栈置信和符号覆盖影响结论上限，驱动归因需要独立证据。 |

Worker 任务以案件、输入修订、dump 指纹、引擎和符号修订及分析参数确定可复用范围。复用前重新核验授权与来源。取消、超时和进程退出均收敛任务及子进程，失败结果保留诊断。补入符号后生成新的解析结果并复核受影响判断。网络包 Agent 使用独立离线 Worker，两项专项的调度、回读与生命周期见[网络包与转储专项 Agent 设计](网络包与转储专项Agent设计.md)。

### 15.4.1 网络包与转储专项的实际技术栈和 DSH 交互

两个专项目前以 DSH-V2 插件内的受控工具实现，未部署为独立 HTTP 服务。主 Agent 通过 `evidence-tools.mjs` 注册的 `support_packet_analyze` 和 `support_dump_analyze` 工具发起调用，`agent-guard.mjs` 控制可用工具，`flow-gate.mjs` 将成功结果登记到当前案件的 E 证据账本，并在 `hci_evidence_status` / `hci_finalize` 阶段校验引用。

| 层 | 网络包分析 | 转储分析 |
|---|---|---|
| DSH 入口 | Node.js 24 ESM 的 `evidence-tools.mjs` 和 `specialized-tools.mjs` | Node.js 24 ESM 的 `evidence-tools.mjs` 和 `specialized-tools.mjs` |
| 文件解析 | `tshark` 读取字段，`capinfos` 读取包数，输入为 PCAP/PCAPNG/CAP | `/opt/windump-venv/bin/python -m windump`，输入为 DMP/MDMP/HDMP |
| 引擎 | 固定字段白名单和受控显示过滤器，不使用 Wireshark MCP | Windump-Linux 根据 `inspect` 结果选择 `minidump-stackwalk`、Volatility、summary 或 header-only |
| 运行隔离 | Node `spawn` 创建进程组，30 秒 TShark、10 秒 capinfos、2 MiB 输出上限 | Linux amd64 容器内 venv，离线网络模式，单任务临时目录，150 秒 Worker 上限，原始 dump 只读 |
| 依赖来源 | 镜像中的 TShark/capinfos | 镜像中的固定 Windump 源码、Volatility3/pefile vendor wheel 和辅助二进制 |
| 结果 | `complete`、`partial`、`parser_failed`、`timeout`，含包数、筛选条件、代表帧和限制 | 引擎状态、JSON 字段、符号/资源缺口、限制、退出码和状态 |

调用时序固定为：DSH 先绑定案件目录并确认 HCI/VDI 来源，再把相对路径、对象、时窗及有限筛选参数传入工具。工具重新校验路径在授权根内、文件扩展名和大小，计算源文件 SHA-256，执行离线解析，复核文件大小与 mtime 未变化后返回结构化 JSON。产生可引用发现时，工具返回源路径、文件指纹、定位字段或帧号以及 `citation_id`。主 Agent 必须回读原始日志或专项定位，结合 VMID、会话、采集点和时序判断，不能把工具完成状态直接当成根因。专项超时、空文件、解析失败、缺符号和部分扫描都作为覆盖限制写入报告。

```mermaid
sequenceDiagram
    participant D as DSH 主 Agent
    participant G as agent-guard/flow-gate
    participant T as evidence-tools.mjs
    participant W as TShark/capinfos 或 Windump-Linux
    participant E as E 证据账本

    D->>G: 选择专项，提交路径、目标、时窗和筛选
    G->>T: 校验案件绑定、只读路径、权限和预算
    T->>T: 计算 SHA-256，固定输入指纹
    T->>W: 启动有界离线解析进程
    W-->>T: JSON/字段结果、状态和限制
    T->>T: 复核源文件未改变
    T->>E: 登记 citation_id、路径、指纹和定位
    T-->>D: 结构化专项结果
    D->>G: hci_evidence_status
    G-->>D: 检查证据、知识回读和限制
    D->>G: hci_finalize
```

### 15.4.2 Windows EVTX / ETL / ProcMon 离线格式能力

规则包只保留 Markdown 指引，二进制解析由 `dsh/offline-tools/windows-log-tools/` 的固定 Worker 提供。DSH-V2 插件通过 `support_evtx_analyze`、`support_etl_analyze`、`support_procmon_analyze` 按需调用；三个工具沿用包、转储专项的受控边界：只接受当前案件根内相对路径和对应扩展名，计算 SHA-256，解析后复核源文件大小与 mtime，不执行输入内容，不访问网络，进程组受时限与输出上限约束。

| 层 | EVTX | ETL | ProcMon XML |
|---|---|---|---|
| DSH 入口 | `support_evtx_analyze` | `support_etl_analyze` | `support_procmon_analyze` |
| 运行环境 | `/opt/windows-log-venv/bin/python` + `/opt/dsh-offline-tools/windows-log-tools` | 同左 | 同左（仅 Python 标准库） |
| 固定依赖 | `python-evtx 0.8.0`、`hexdump 3.3` | `etl-parser 1.0.1`、`construct 2.10.70` | 无第三方依赖 |
| 输出重点 | 时间范围、Event ID/级别/Provider/Channel 统计、按条件筛选的代表性事件 | 跟踪元数据、CPU 采样、内存事件数、磁盘 IO、进程/线程、模块、ETW provider、分块/时窗覆盖 | 进程 PE 元数据、Top 进程/操作/结果、失败事件率、按条件筛选的代表性事件与栈帧 |
| 主要限制 | 解析失败的记录计数；事件列表受 `max_events` 限制；大文件可在内部期限后返回 `partial` | 返回数据以 ETL 记录到的采样/事件为限；高容量分组可能采样；`max_chunks`/时窗/期限可产生 `partial` | XML 为流式扫描；`max_scan_events`/期限/解析错误可产生 `partial`；`Time_of_Day` 只提供本地时段，不补造日期 |

三个 Worker 统一返回 `schema_version=1` JSON：`status`（`complete`/`partial`/`empty`/`parser_failed`/`unavailable`/`timeout`）、`summary`、`coverage`、`limitations` 与稳定排序的 `facts`。DSH Node 层只把 `complete`/`partial` 且有事实的结果转成来源绑定的 E citation；`parser_failed`、`unavailable`、`timeout`、`empty` 不签发引用。`agent-guard.mjs` 把三个工具加入根 Agent 与直接只读 workflow 子任务白名单；`flow-gate.mjs` 在实时工具结果、会话恢复和 `hci_finalize` 证据复核中按工具名重新调用相同解析器，校验 citation 未因源文件变化而失效。

依赖由仓库内四个纯 Python wheel 提供；镜像构建期由 `dsh/offline-tools/windows-log-tools/scripts/install_tools.py` 按 `tools.lock.json` 校验 SHA-256，再用 `pip install --no-index --find-links=...` 安装到 `/opt/windows-log-venv`，运行期不联网。Compose 只读挂载 Worker 源码；CI 的 DSH 插件路径过滤、镜像构建计划（`DSH_IMAGE_PATHS` / `DSH_COMMON_PATHS`）均覆盖 `dsh/offline-tools/`，防止解析器改动遗漏镜像重建。自动化验证包含真实公开 EVTX/ETL 小样本、合成 kernel Disk I/O ETL chunk、合成 ProcMon XML，以及过滤、截断、损坏、超时、不可用、citation 稳定性与 `hci_finalize` 来源变更检测。

### 15.5 实施、回退与验收

**新增读取器的接入契约。** 当前源码在多个环节按工具名分派。每种新增解析器应声明能力、操作类型（盘点、分析或证据回读）和受控回读方法，同一声明供以下环节核对。这里列出的是实施改动。

| 接入点 | 验收行为 |
|---|---|
| 计划和工具权限 | 在现有三次支持包盘点预算内暴露分支摘要。正式分析在计划门禁放行后执行；声明根 Agent 与受控子任务的可用操作。绑定工单的企微群沿用首轮计划及送达回执，Web 沿用问题级边界。多项主诉分别登记判断对象。 |
| 材料位置和执行 | 通过可信案件绑定解析材料实际位置。远端工单的本地工作区可能只是占位目录；按部署能力在材料所在位置读取，或使用已授权的同案副本。没有可用读取路径时报告该来源不可访问。 |
| 签发与恢复 | 结果回读时登记工具、案件/问题、输入修订、父来源指纹、解析参数、解析器和符号版本、产物指纹及字段位置。工具执行时和会话事件恢复时使用同一来源契约，盘点、搜索摘要、任务完成只登记操作记录。 |
| 判断与交付 | 局部答复和完整报告均按当前权限重验所引来源。结构化证据保留可回读的字段和值，派生字段按对应读取器核验。跨线判断分别引用身份映射、失败事件和影响环节；对象名出现在路径中只支持定位。企微的正式取证识别同步接入新读取器，避免已取证后重复触发取证。 |

实施落点见[工具与来源绑定](../dsh_v2_plugins/hci-weknora-diagnosis/integration/evidence-tools.mjs)、[计划门禁](../dsh_v2_plugins/hci-weknora-diagnosis/integration/plan-gate.mjs)、[子任务权限](../dsh_v2_plugins/hci-weknora-diagnosis/integration/agent-guard.mjs)、[证据登记、恢复与收尾](../dsh_v2_plugins/hci-weknora-diagnosis/integration/flow-gate.mjs)、[逐项判断校验](../dsh_v2_plugins/hci-weknora-diagnosis/integration/claim-validation.mjs)和[企微交付](../dsh_v2_plugins/wecom/src/conversations.ts)。

| 次序 | 实施内容 | 出口 |
|---|---|---|
| 1. 固定基线与兼容材料 | 核验实际部署的插件、工具和默认规则键。仓库 `hci-diagnosis-1.4.0` 目录当前仍声明 `1.3.0`，按实际 manifest 留存基线。交付统一盘点、目录别名、来源版本和有界读取。 | 旧 HCI 回归保持通过。旧 VDI、新合包、单侧缺失、空文件、重名、归档及占位样例按契约识别，两类 HCI 抓包附件登记通过 AT-48。 |
| 2. 文本能力独立试点 | 在同一预设验证纯 HCI、纯 VDI 和双向跨线文本调查。接入文本专项、原文回读和两种渠道的报告交付。按已验证工具能力启用独立版本的融合规则，试点新会话显式选择。 | 通过 AT-40～AT-45、AT-47、AT-49、AT-51、AT-56～AT-58。真实事件按三条路径盲测，测试集包含多专项采集与合并、未提示 HCI 的桌面故障、默认模式切换、同号异机、时钟偏差、补证和无关跨线告警。dump 关闭时可独立交付本批。 |
| 3a. 启用转储分析 Agent | 在已验证读取链上开放断网 Worker、格式/符号能力声明和局部降级，保持同案解析记录可恢复。 | 通过 AT-46、AT-50，以及相应部署的隔离、取消、重启和真实样本回读验收。停用 Worker 后已有引用仍按原修订及权限复核，无法复核时记录具体受影响判断。 |
| 3b. 启用网络包分析 Agent | 与 3a 可独立试点，先单点解析，再验证跨采集点关联。DSH 按需选择专项。 | 通过 AT-52～AT-54；两项能力均启用的组合另验 AT-55，回放单项超时、恢复、相互矛盾的证据和仅日志回退。 |

发布清单分别固定规则、插件、知识范围、解析器、符号资源及输入修订。回退时让新会话使用已验证的原规则和工具能力组合，已有会话保留其绑定和证据历史。规则包导入时校验目录、manifest 和实际绑定键一致，避免同键覆盖。监测按路径统计首个关键 E、错误跨线、目标节点覆盖、读失败及耗时，带 trace 和案件级关联标识，原始日志与内存内容不进入遥测。

设计参考为《深信服超融合 HCI 6.11.1 技术白皮书》§4.1.2.1、§5.1.5.2、§5.3.2.1、§6.8，《深信服 aDesk 5.9.6 技术白皮书》§1.1.2、§3、§4.3、§5.4–5.6，以及 VDI-Auto-Remediation 1.0.0、`Q2001010100001` 和 WinDump-Linux 0.1.0 的随附材料。案例与版本支持范围以发布候选真实回放确定。

### 15.6 生产交接评审与实施顺序

DSH 的输入是已授权工单及该轮可读材料。保留现有工单根和 `hci/`、`vdi/` 两个分支。ticket-sync 负责 HCI 原包同步和解压，人工 VDI 入库单独登记，DSH 统一读取并在问题级维护计划、证据与报告。可供查询的工单材料状态由接收方发布，诊断需要哪些来源由 DSH 按问题判断。支持人员从企微或 Web 可看到同一工单的材料可用范围和需要补取的对象。

| 优先级 | 核对发现 | 建议与验收 |
|---|---|---|
| P0 工单入口 | 企微本地绑定按工单目录工作，已有纯 VDI 工单回归。ticket-sync 的 `/artifacts` 保留 HCI 同步语义并增加 `materials` 来源摘要；`/materials` 可单独查询双侧。管理端显示 VDI 上传批次和纯 VDI 工单。 | 生产试点验证 HCI“不涉及”与“待补证”按当前问题区分，材料存在不能直接推出排障需求。验收真实入口能打开纯 VDI 工单，并以相同工单号接续补证。 |
| P0 VDI 入库 | 已提供本机批次提交命令，合并前校验来源，成功后输出回执并在 `vdi/.vdi-batches.json` 保留批次。DSH 盘点缓存 15 秒到期，工单根切换会刷新清单。旧式直接复制仍能发现，但无批次回执。 | 生产上传方统一调用受控命令并保留回执。接入实际权限和传输方式，按工单登记容量与留存策略；现场双写或跨机上传时引入明确互斥。 |
| P0 发布与清理边界 | HCI 发布已改为旧树临时备份、失败回滚和启动恢复。切换仍会短暂更换 `hci/` 路径。旧布局判断还会把工单根中除保留名外的条目认作 HCI。人工补交的 HCI Guest 材料与同步树共处，清理范围须明确。 | 继续补同工单的清理协调和可指向完整已提交修订的读取方式。旧布局只迁移或清理可确认由同步器管理的条目。HCI Guest、单独上传的抓包或转储登记为独立批次，可通过 `hci/` 展示，保留策略随其来源。加测根目录其他附件、部分清理，以及上传与读取并发。 |
| P1 批次与追溯 | HCI 归档可由平台客户端或人工上传到日志服务器，两者共用 ticket-sync。每份已合并归档留独立清单快照及来源记录。case-service 任务保留原始 `task_source`，人工补录任务的空模块仍表示未知；手工 acli 参数可用本机命令登记。逐包来源默认未知，确切人工归档声明或与补录任务的路径、大小、mtime 对应时才标记其来源。最终业务日志仍按较新包覆盖。 | 将任务记录和逐包来源纳入 InputBatch / Source。平台任务尚未保存的 VMID 从手工登记或现场资料取得；只有取得可靠归属才能把某次 `-m` 解释为特定归档的采集范围。旧数据缺字段时保留未知。 |
| P1 证据版本 | VDI 每批文件原件保留在隐藏快照，批次清单登记文件指纹。DSH 文本读取保留来源指纹，盘点缓存由目录切换或短时限刷新。配置租约令牌后，DSH 每轮 HCI 读取续租，ticket-sync 清理跳过租约有效工单。 | 以工单及每个来源的已提交批次作为调查输入版本。报告和专项结果保留所引批次、文件指纹和原文位置。补证只重验受影响判断。报告收尾重验来源，路径内容已变化时重新读取。租约最长两小时，超过时重新续租；生产验收鉴权、节点可达性、超时和清理并发。 |
| P2 专项与可观测性 | 当前源码提供离线包和转储读取入口。独立转储归档在自动巡检中可能被分类为跳过，现场仍可能需要它。 | 将专项附件纳入显式补传或手动同步路径，分别登记附件发现、可读、已解析和有判断价值。专项执行按 §15.4 和专项设计分项部署验收，用实际镜像、样本、权限和限额试跑。监测采集到就绪的耗时、批次发布及清理、补证被识别的耗时、专项失败和报告交付。 |

实施先补单侧入口和两类材料的发布交接，再推进批次追溯和证据版本。早期上传回执、来源清单及修订可借用现有宿主机目录和案件台账。新增服务应由接入规模、区域部署与留存需求决定。引入自定义工单根标记前，需先修正旧布局的所有权判定。

代码核对位置为 [HCI 产物识别与清理](../../tools/ticket-sync/app/maintenance.py)、[发布切换](../../tools/ticket-sync/app/publisher.py)、[归档内容预判](../../tools/ticket-sync/app/fetcher.py)、[企微工单绑定](../dsh_v2_plugins/wecom/src/group-task.ts)、[DSH 盘点与缓存](../dsh_v2_plugins/hci-weknora-diagnosis/integration/evidence-tools.mjs)和[管理端同步状态](../../frontend/admin/src/views/components/LogUploadPanel.vue)。本节为生产设计和评审发现，真实部署验收按[生产流程与工单交接](business-design.md#134-生产流程与工单交接)执行。

## 变更历史

| 日期 | 变更 |
|---|---|
| 2026-12-10 | 增加双线材料、Guest 和抓包登记、知识与 dump 接入设计，明确工具权限、证据恢复与复核、渠道交付及分批试点。增加网络包、转储双专项 Agent 的调度和分项投放。 |
| 2026-12-11 | VDI 虚拟桌面调查增加同步的 HCI 底座检查，明确并行条件、覆盖状态和跨线因果门槛。 |
| 2026-12-11 | 增加资源通道连接模式、默认模式逐次尝试及代理前后两段的取证契约。 |
| 2026-12-13 | 明确 `log_collect` 模块定义、ticket-sync 直接发布与人工合包的双 HCI 根及批次元数据限制。 |
| 2026-12-13 | 统一 ticket-sync 的 `工单/hci` 发布根，保留旧平铺目录识别；按来源隔离 VDI 人工资料与 HCI 生命周期。 |
| 2026-12-13 | 一次采集改按有序多模块列表解释动作覆盖，与多次采集的归档合并分别建模。 |
| 2026-12-13 | 评审单侧诊断入口、VDI 完成标记、HCI 发布与清理、批次和证据版本。 |
| 2026-12-13 | HCI 发布增加旧树回滚和启动恢复，DSH 盘点缓存增加 15 秒到期，企微入口文案覆盖纯 VDI。保留人工上传交接与材料汇总为待实施项。 |
| 2026-12-13 | 增加 VDI 本机批次提交、双侧材料查询与管理端来源状态展示，保留来源修订和上传权限的生产验收边界。 |
| 2026-12-13 | VDI 批次增加时区、实例与声明窗口，保留被覆盖文件快照，材料接口和管理端显示纯 VDI 工单。 |
| 2026-12-14 | HCI 多归档合并保留逐包采集清单快照，DSH 支持按批次读取，标明采集命令参数仍需现场登记。 |
| 2026-12-14 | 采集任务参数经 case-service 接入 HCI 工单，DSH 与 ticket-sync 通过有时限的鉴权租约保护在途读取。 |
| 2026-12-14 | 增加直接运行 acli 的手工采集参数登记，和平台任务合并呈现；接口不可用时保留上次平台快照。 |
| 2026-12-14 | 明确人工归档与平台归档共享 ticket-sync，同单平台任务不能自动证明单包来源；逐包来源按确切人工归档声明或未知表达。 |
| 2026-12-14 | 按 `Q2001010100001/vdi` 实包补齐 VDC、客户端、虚拟机 OS、SBC、PC 纳管、IOM、aSpace 和 Other 的真实目录与实例命名。 |
| 2026-12-14 | 补齐 Windows、Linux、Debian、Android、aPhone、macOS、iPhone 和 TCI 客户端实例的子目录与抓包结构。 |
| 2026-12-14 | 增加双产线工单的完整目录树，集中呈现工单元数据、HCI、VDI、批次快照、抓包和转储入口。 |
| 2026-12-14 | 补充网络包和转储专项的实际技术栈、离线 Worker、工具契约、资源限制及 DSH 交互时序。 |
| 2026-12-15 | 纳入 EVTX、ETL、ProcMon XML 的受控离线解析 Worker 与 `support_evtx_analyze`/`support_etl_analyze`/`support_procmon_analyze`，接入权限、证据账本与收尾复核，并让 `dsh/offline-tools/` 变更触发 DSH 镜像重建。 |
| 2026-12-15 | 发布 `hci-diagnosis@1.6.0`：将 diskchecker/get_log_info 与 raidfw/ssdfw/sensekey 转为 HCI 磁盘健康 Markdown skill 和 references，接入卡慢盘/磁盘寿命/固件风险路由，原根目录文件保留为静态参考。 |
