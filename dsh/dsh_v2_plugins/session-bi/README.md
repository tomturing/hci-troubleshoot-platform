# session-bi

DeepSeek Harness 会话运营数据插件。

0.2.14 「日志分析会话」台账新增「规则包」筛选：选项来自规则包管理中的 `包名@版本`，与责任人小组、状态、问题标签等筛选条件组合生效，并同步作用于运营总览统计、Excel 导出和分页计数。

0.2.13 会话运营问题标签新增「分析不彻底」；运营维护面板始终显示「问题标签备注（记录选择原因）」文本框，备注随会话持久化并纳入 Excel 导出。

0.2.12 「日志分析会话」台账新增「导出 Excel」：按当前筛选条件（关键词、工单ID、小组、状态、标签、日期范围）导出全部匹配会话，不受分页限制（单次上限 2 万行）；导出的 xlsx 含工单ID、责任人、规则包、状态、企微反馈、KB 关联与首轮评价、轮次与消息/工具统计、处理时长、问题描述、最近错误等列，时间按北京时间输出；服务端用已有 fflate 直接生成 OOXML，无新增依赖。
0.2.11 会话日志面板新增「企微交互 / 会话事件（含工具）」双 Tab：默认展示企微交互，只列企微群真实发来的用户消息与不含工具调用的模型回复（诊断报告），系统设定/运行时上下文/工具轨迹/思考过程不展示；模型回复的 Markdown（标题、加粗、行内代码、代码块、列表、表格、链接、引用）在面板内自包含渲染，不引入第三方依赖。
0.2.10 重构「日志分析会话」详情左侧会话日志面板：按轮次分组并置顶轮次锚点，新增状态筛选（全部/用户/模型/工具/错误）、全文搜索、步骤事件折叠、长文本按需展开；工具调用补齐工具名并格式化 JSON 参数、工具结果错误高亮；修复 tool/call 事件只序列化 message.content 导致整列「工具调用」卡片空白的问题。
0.2.9 优化运营弹窗「知识关联与首轮评价」：字段按 KB案例关联 / 首轮根因 / 首轮解决方案 分组为浅底卡片，KB案例ID 改单行输入并与关联原因并排，两个首轮评价并排双列；所有多行输入框限制为仅纵向拖拽且限宽 100%，修复横向拖拽挤占相邻输入框的问题。

0.2.8 兼容存量路径式目录记录：台账「工单ID」列与运营弹窗统一提取工单号（basename）展示，完整路径保留在悬浮提示中；不改写存量数据。

0.2.7 台账「目录」列更名为「工单ID」（directory 原始内容即 Q 工单号），运营弹窗信息卡与搜索占位文案同步更名。

0.2.6 台账表格移除「问题描述、KB案例关联原因、根因判断准确原因、解决方案判断准确原因」四个长文本列（内容可能很长，表格展示效果差），它们只在会话运营弹窗中查看/编辑；表格相应收窄，减少横向滚动。

0.2.5 台账每行新增显式「运营」按钮（整行点击仍可用），运营维护面板由右侧抽拉改为居中弹出式模态框：弹窗加宽至 920px 并改为双栏排版（左栏只读信息与企微反馈、右栏责任人/标签/评价编辑），右栏标签三列、评价字段双列、状态与下一步动作并排，常见视口下无需滚动即可看到保存按钮；窄屏自动回落单栏，尺寸随视口自适应（border-box + 视口留白，窄屏不溢出）。

0.2.4 修复 Web 面板 5 秒自动刷新的两个体验问题：轮询不再进入加载态（沿用旧数据渲染，表格不塌缩、页面不抖动），滚动位置也不再被刷新重置；加载态仅在筛选或翻页变化时显示。

0.2.3 在新会话只指定工单目录、未填写责任人时，通过配置的 iCare 开放接口查询
`personLiable`，再写入 BI 台账的 `responsiblePerson`。接口凭据只从 DSH 环境变量读取；查询失败时
保留无责任人的台账并记录告警，不会猜测或伪造责任人。

0.2.2 收紧 Web 首任务目录校验：不存在或越界的 Q 目录在模型调用前失败，不再把 `ENOENT`
当作规则物化的可降级写入错误。只有分析副本落盘遇到 `EACCES`、`EROFS` 或 `EPERM` 时继续使用
会话级规则提示。

0.2.1 修复两个 DSH 进程短暂共用同一 home 卷（滚动更新且 `maxSurge`>0）时 `records.json.tmp` 的 rename 竞争：临时文件改为每个进程/每次写入唯一，一次落盘失败后写链仍可继续，落盘/权限类错误不再让用户整轮对话失败。

0.2.0 支持手工上传规则包中的受控 `assets/` 物化，并允许首任务字段使用任意顺序。规则包继续由两个实例的运营流程手工导入和选择默认版本。

当前 MVP：

- 监听 Session 创建、事件和销毁生命周期；
- 解析首条用户消息中的“责任人 / 责任人小组 / 目录 / 问题描述”；
- 记录状态、轮次、消息数、工具调用、错误、模型和处理时长；
- 使用本地 SQLite 持久化完整历史，JSON 文件作为热记录的兼容快照；
- 通过受 Harness Connection 认证保护的 `/api/session-bi/records` 查询；
- 提供 Web Client 主面板与左侧导航入口。

默认数据文件为 Harness Home 下的 `session-bi/records.json`，在 Docker Compose 中对应 `dsh_home` 持久卷，不依赖 `/tmp`。也可以用 `DSH_SESSION_BI_DATA_FILE` 指定绝对路径。

内存优化后，完整台账位于数据文件同目录的 `records.json.sqlite`（含 WAL）；已有 JSON 首次加载时自动导入，历史查询、规则引用计数和单条更新仍覆盖冷记录。`maxRecords` 仅限制热缓存和兼容 JSON 的条数，不删除 SQLite 历史。高频事件共享落盘任务，统计逐条累加，分页只保留排序键。备份应使用 SQLite 一致性备份，不能仅复制 JSON。

当前 Compose 将 `WECOM_WORKSPACE_ROOT` 指向 `/data/tickets`，且案件目录是只读挂载，因此 BI 台账不默认写入该目录。若将来把 `/data/tickets` 的管理子目录单独以 `rw` 挂载，也可以把 `DSH_SESSION_BI_DATA_FILE` 指向 `/data/tickets/.harness-ops/session-bi/records.json`。

插件会在新数据文件不存在时尝试迁移旧版本的临时文件。未登记或格式不符合约定的首条消息会保留为 `invalid`，不会静默丢弃。

消息统计只计直接用户消息和含可见文本的 Assistant 消息，不把 runtime context、技能提醒或纯推理步骤算作对话消息。处理时长累计各 turn 的实际执行窗口；恢复旧 Session 不会把闲置时间计入处理时长。可恢复的工具参数错误保留在 `toolErrors`，只有终止性 turn 错误才标记 `EXECUTION_FAILURE`。

Docker Compose 建议使用以下变量：

```yaml
WECOM_WORKSPACE_ROOT: /data/tickets
DSH_SESSION_BI_RULE_SOURCE_ROOT: /data/tickets
DSH_SESSION_BI_DATA_FILE: /home/dsh/.dsh/session-bi/records.json
DSH_SESSION_BI_RULE_PACKAGE_ROOT: /home/dsh/.dsh/session-bi/rule-packages
DSH_SESSION_WORKSPACE_ROOT: /home/dsh/workspaces
```

`/data/tickets` 继续挂载为只读。规则版本和 BI 台账由 `dsh_home` 持久卷保存；新会话直接引用 `rule-packages/<package>/<version>` 的不可变规则版本，不再向工单目录复制，也不再创建分析目录。
Session BI 同时为 Web 会话在该工作区根下创建 `<工单号>/<session-id>`，把选定规则包目录的全部顶层条目逐项软链接到会话目录，并建立 `logs` 软链接；台账文件和规则包仍保留在 `.dsh/session-bi/`，不会随工作区调整而迁移。旧版本已经存在的 `work-ticket-rules` 目录只用于兼容历史会话，新会话不再创建。

规则版本可以在 Web 的“规则包管理”页通过“从当前 Workspace 导入版本”生成，也可以预先写入 `rulePackageRoot/<packageId>/<version>/`，其中必须包含 `manifest.json` 和规则文件。企微新会话可显式指定：

```text
目录：Q2026111100310；规则包：hci-diagnosis@1.7.0-rc.1；问题：迁移失败
```

## 首条消息格式

```text
责任人：xxx
责任人小组：xxx
目录：Q2026xxxxxxxx
问题描述：xxx
```

HCI Web 新会话请选择 `hci-weknora` 预设，首条消息可直接使用与企微相同的任务格式。Session BI 在首个模型步骤前校验 `WECOM_WORKSPACE_ROOT` 下的工单目录、绑定规则包并在分析根目录物化规则；HCI 证据工具从会话绑定读取原始工单目录。Web 消息无需手写 `[WeCom log task directory: ...]` 标记。

0.1.27 将 Web Agent 的首步监听注册到 Harness 根上下文，使 Agent Preset 内创建的 Web Agent 与企微入口一样执行规则准备；0.1.26 的局部监听无法收到这类 Agent 的 `agent/pre-step` 事件。

0.1.28 不再依赖 Session Header 中的初始 Agent Preset。Web UI 可以先创建 `standard` 会话、再记录 `agent-preset/selected: hci-weknora`；只要首消息符合任务信封，Session BI 都会执行目录校验和规则准备。

0.1.29 将首轮规则消息来源从已废弃的 `{ kind: "plugin" }` 改为 Session v4 接受的生产者自有来源 `{ kind: "plugin:session-bi" }`，修复目录物化后在模型调用前报 `format v4 message requires a producer-owned source kind` 的问题。

```text
目录：Q2026112601073；问题：虚拟机备份失败
```

```text
责任人：张三；责任小组：HCI 二组；目录：Q2026112601073；规则包：hci-diagnosis@1.0.0；weknora排查思路是否检索：是；问题：虚拟机备份失败
```

`规则包` 省略时采用当前默认版本。WeKnora 检索开关只影响本轮；后续轮次需要覆盖默认值时再次写入 `weknora排查思路是否检索：是/否`。

责任人回查配置（可选；六个凭据字段必须同时配置才会启用）：

```text
DSH_SESSION_BI_TICKET_OWNER_APP_STORE_URL=https://it-gw.sangfor.com
DSH_SESSION_BI_TICKET_OWNER_CLIENT_ID=...
DSH_SESSION_BI_TICKET_OWNER_CLIENT_SECRET=...
DSH_SESSION_BI_TICKET_OWNER_IV=...
DSH_SESSION_BI_TICKET_OWNER_ICARE_APP=...
DSH_SESSION_BI_TICKET_OWNER_ICARE_SECRET=...
DSH_SESSION_BI_TICKET_OWNER_TIMEOUT_MS=10000
```

查询使用工单目录名作为 `code`，例如目录 `/data/tickets/Q2026091200031` 会查询
`Q2026091200031`；接口返回的 `rows.rows[*].personLiable` 写入台账。

## 会话台账运营复盘

台账记录首条企微用户消息的发送人 ID，并可用独立的工单 ID 条件筛选目录末段；历史会话在事件重放时补齐该字段。会话趋势纵轴显示整数会话数。
会话台账点击记录任意区域打开双栏详情：左侧嵌入对应会话 Conversation 页面，右侧显示运营维护页面；两栏分别滚动，互不影响。
左侧使用 Session BI 自己的会话事件面板，按时间展示用户消息、模型思考、工具调用、工具结果和最终回复，不嵌入完整 DSH Web 控制台。

点击台账记录，在详情的“知识关联与首轮评价”填写并保存：KB案例ID、KB案例关联原因、
云小服首轮根因是否准确、根因判断准确原因、云小服首轮解决方案是否准确、解决方案判断准确原因。
两项准确性独立选择“未评价 / 准确 / 不准确”，默认未评价；原因支持多行文本（最多 4000 字），
KB案例ID为最多 200 字的文本。列表展示全部六项，关键词搜索支持 KB案例ID。

台账列表将六项字段收敛为“KB 关联”和“首轮判断”两列：KB ID 与关联原因只显示摘要，长文本最多展示两行；根因、方案分别显示准确 / 不准确 / 未评价。点击“运营”进入详情编辑。

详情编辑区的原因文本带字数统计、滚动输入和“展开全部内容”全文编辑层，最长 4000 字的内容不会撑高台账列表。

字段随既有 `POST /api/session-bi/ticket` 保存到 SQLite 并刷新热记录快照；旧 JSON 由启动流程自动导入。
省略字段保留原值，空文本清空文本，准确性传 `null` 清回未评价；非法类型和超长文本返回 400。
会话恢复及事件重放保留人工复盘；企微回答反馈与首轮人工评价独立保存。

## 当前边界

JSON 存储适合单进程 MVP。上线到大规模多人使用前，应将 `SessionOpsStore` 替换为 SQLite 或 PostgreSQL 实现，保持查询 DTO 和 Web 面板契约不变。
