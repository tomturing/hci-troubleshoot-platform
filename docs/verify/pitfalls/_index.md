---
status: active
category: verify
audience: agent
last_updated: 2026-12-03
owner: team
update_trigger: 新增验证坑 / 发现代码/服务类问题 / PIT 编号变更
---

# 验证类避坑指南路由索引

> **唯一来源：** `docs/verify/pitfalls/`（Git 管理，随代码演进）
> **写坑规则：**
> 1. 先在下方"PIT 编号注册表"分配编号（V- 前缀为新编号格式，旧 PIT-xxx 保留）
> 2. 再写入对应分类文件
> 3. 同一 commit/PR 提交，不允许分开提交
>
> **下一个可用编号：V-040**（旧格式延续：PIT-042）

---

## 触发规则（AI Agent 必读）

遇到以下场景，**必须在操作/编码前读取对应文件**，不得跳过：

| 触发场景 | 读取文件 | 当前条目 |
|---------|---------|---------|
| 任何涉及进程/状态/外部服务的问题排查 | [debugging.md](debugging.md) | 原则一~ 六 + 工单500 + V-004、V-006、V-019、V-020、V-022、V-028 |
| 规则包版本、规则目录、manifest、默认版本和回退 | [debugging.md](debugging.md) | V-039 |
| 编写/审查 Python（ORM/异常/数据类） | [python.md](python.md) | PIT-003, PIT-004, PIT-009, PIT-040, PIT-041, V-024, V-026, V-027, V-029, V-030, V-031, V-032, V-033, V-034 |
| 修改 docs 治理脚本 / 新增门禁检查项 | [python.md](python.md) | V-034, V-035, V-036, V-037 |
| 编写/审查前端（pnpm/Vue/Dockerfile） | [frontend.md](frontend.md) | PIT-005, PIT-023, PIT-025, PIT-028, PIT-029, V-001, V-002, V-003, V-005, V-007, V-016, V-023, V-025 |
| 调试 Dispatcher/状态机/幂等资源 | [dispatcher.md](dispatcher.md) | PIT-006, PIT-007, PIT-008, V-017, V-021, V-035 |
| OpenClaw 401/崩溃/WebSocket/AI 超时 | [openclaw.md](openclaw.md) | PIT-010, PIT-013, PIT-026, PIT-027, PIT-030, PIT-032, PIT-035, V-018 |

---

## PIT 编号注册表（验证类）

> 旧版全局编号注册表见 git 历史（目录迁移前的 pitfalls 索引，现已拆为 deploy/verify 两处）。
> 此处仅登记隶属本目录的 PIT 条目，防止新增编号重复。

| 编号 | 文件 | 描述 |
|------|------|------|
| V-038 | debugging.md | 多轮诊断计划按轮重置、预检额度按 Agent 累计导致追问重走首轮和门禁自锁；计划与证据须按问题恢复 |
| V-039 | debugging.md | 规则包修改必须递增版本，禁止原地覆盖已发布版本 |
| V-001 | frontend.md | pnpm v9 构建脚本禁止 |
| V-002 | frontend.md | 大命令输出不能在浏览器/HTTP 之后才截断 |
| V-003 | frontend.md | 展示序号不能作为跨层业务身份 |
| V-004 | debugging.md | 命令输出形态变化后不能复用旧行筛选条件 |
| V-005 | frontend.md | 普通 Markdown 代码块不能取得 Agent 自动执行权限 |
| V-006 | debugging.md | QFK 产出变量模式不得被 Matcher 前置校验短路 |
| V-007 | frontend.md | 单对象删除不得携带无关未保存草稿，校验错误不得丢失稳定对象与字段路径 |
| V-008 | frontend.md | 前端恢复/复制 Signal 不得写入 Schema 未声明的 provenance 字段 |
| V-009 | python.md | Signal 图片输入必须按章节白名单且与 Candidate 溯源闭环 |
| V-010 | python.md | 图片来源集合检查不得升级为正文 evidence 与 OCR 的跨来源逐字强绑定 |
| V-011 | debugging.md | 图片级 LLM 统计不得直接当作 KBD 案例级完成状态 |
| V-012 | debugging.md | QKV acquire.keyword 不得复用 QFK 数组语义 |
| V-013 | frontend.md | 可编辑列表 key 不得依赖正在编辑的字段 |
| V-014 | debugging.md | 仿真场景标签不得充当 KBD 候选答案；Bundle 必须覆盖分类完整采集面 |
| V-015 | debugging.md | 离线 producer 必须用与 Collector 一致的结构化证据形态取值 |
| V-017 | dispatcher.md | SOP 自动取值漏传 conversation_id + 泛化 except 吞真实原因，失败应转人工不得模型兜底 |
| V-018 | openclaw.md | SSE 流末尾 choices=[] 收尾块触发 IndexError，误报「分类模型暂时不可用」（模型其实已返回内容） |
| V-019 | debugging.md | 网关「上游服务暂时不可用」实为身份 Cookie 静默轮换触发的会话归属 403（须滑动续期+透传真因） |
| V-020 | debugging.md | S0 意图识别「已正确识别却报无法识别」——harness 正则解析契约对特定模型输出风格过拟合，换模型即假阴性（改用 JSON 结构化输出+归一化兜底） |
| V-021 | dispatcher.md | S2/S3 假设生成 user_questions 不受变量池事实源约束，重复索取已提交变量+凭空索要未声明字段（须确定性过滤+无事实源护栏） |
| V-022 | debugging.md | 挤牙膏复发根因是「层间契约缝隙无人覆盖」，发布前须用 Live E2E smoke（evaluation/live_e2e）守贯穿链路，断言只打结构不变量+守卫事件 |
| V-035 | dispatcher.md | SOP 变量声明无契约：依赖可写自然语言、未声明变量降级为自由输入，导致写入野键后「填了还要填」（须值对象契约+三道闸+fail-loud） |
| V-016 | frontend.md | CI 低配 runner 上 vitest 默认 5s 超时导致重挂载用例临界抖动 |
| V-023 | frontend.md | 前端单测不得跨语言读后端源码（前端 CI 门禁为 sparse-checkout 稀疏检出） |
| V-024 | python.md | 自动生成的语义画像正反例必须与校验端复算口径一致（子句原子锚点），候选全拒须在收口处显式失败不得退化到无关语义门禁掩盖真因 |
| V-025 | frontend.md | 后端 HTTPException.detail 可能是结构化对象，前端不得直接渲染成 [object Object]，须集中归一化提取可读文案 |
| V-026 | python.md | LLM 对「<可选>」字段直出显式 null 会撞 type:string 致 KBD 抽取整单全拒，保存边界必须确定性归一且拒收消息可定位到字段 |
| V-027 | python.md | 从 Prompt 侧加固关键信号抽取须「去 null 诱因 + 零花括号自检段 + 锚定完整片段」，否则热加载即崩或迁移自锁（notes 含 <可选> 子串、seed 不改存量库） |
| V-028 | debugging.md | 端到端仿真 harness 必须复刻采集器过滤语义、变量前提与主键类型，否则同时产出假绿（健康态误命中）与假红（变量缺失直接 BLOCKED） |
| V-029 | python.md | 剪枝/去重的「集合包含」不等于语义蕴含：忽略 match.mode 会把 REJECTED 剪成 SUPPORTED，剪枝前必须证明被剪项逻辑更弱 |
| V-030 | python.md | 第二套计划不得继承第一套链路的发布门禁契约（verification_contract / publish_validation），否则编译期 references missing signal 全灭 |
| V-031 | python.md | 淘汰一条策略必须「删模块即可」：共享内核不得承载任一策略的专属字段，候选构造下沉到编排层 |
| V-032 | python.md | 测试替身必须复刻基类同步/异步形态（_build_partial_report 是同步 staticmethod），否则会把 fake 违约误判为产品缺陷 |
| V-033 | python.md | 测试替身的 `**kwargs` 会吞掉调用契约漂移：删参数后单测仍全绿、真实回放即 TypeError，必须显式签名 + 真实类签名守卫 |
| V-034 | python.md | 搬移 Markdown 或按「改动集合」扫描时基准一变引用即断：相对链接需按新位置回算，`git diff --name-only` 需 `-z` 否则中文名文档静默跳出增量门禁；纯改名不产生 hunk 头，行号断言需改用 `--numstat -z` 取「有内容变化」集合 |
| V-035 | python.md | 建议级检查项触发阻断级退出会把整条门禁送上永久红灯（白名单天然滞后），然后没人再跑它；严重度必须在出口处显式分级：❌ 阻断、⚠️ 只提示 |
| V-036 | python.md | 规范里写「必须」却没任何门禁执行等于没有该规范：203 篇现行文档中 118 篇缺 frontmatter、4 篇 status 写功能状态，半年无人发现；写下「必须」的同时必须给出执行机制，否则降级为「建议」 |
| V-037 | python.md | 新增的门禁测试/脚本未登记进 CI 的四份显式清单（paths-filter / ruff check / ruff format / pytest）就永不执行，而输出照样「✅ 通过」；交付检查器时必须反向 grep 自己的文件名，确认命中数 == 应参与的 job 数。附带同根坑：本仓库 `select` 含 `N`，测试函数名必须 ASCII snake_case，中文语义写 docstring |
| PIT-004 | python.md | Pydantic 验证 |
| PIT-005 | frontend.md | pnpm workspace |
| PIT-006 | dispatcher.md | 分布式锁 |
| PIT-007 | dispatcher.md | 幂等键 |
| PIT-008 | dispatcher.md | in-flight 恢复 |
| PIT-009 | python.md | dataclass |
| PIT-010 | openclaw.md | 401 |
| PIT-013 | openclaw.md | JSON parse |
| PIT-023 | frontend.md | SPA 子路径 |
| PIT-025 | frontend.md | nginx no-cache |
| PIT-026 | openclaw.md | device identity |
| PIT-027 | openclaw.md | LLM 超时 |
| PIT-028 | frontend.md | Docker build npm |
| PIT-029 | frontend.md | Dockerfile layer |
| PIT-030 | openclaw.md | token 空白页 |
| PIT-032 | openclaw.md | WS redirect |
| PIT-035 | openclaw.md | AI 响应出错 |
| PIT-040 | python.md | SQLAlchemy 保留属性名冲突（metadata） |
| PIT-041 | python.md | SQLAlchemy 模型重复定义（Table already defined） |

---

## 内容健康状态（季度审计）

| 检查项 | 上次检查 | 状态 |
|--------|---------|------|
| 编号重复检查 | 2026-04-05 | ✅ 迁移自 docs/pitfalls/_index.md |
| 幽灵路径检查 | 2026-04-05 | ✅ 路径已更新 |
| symlink 验证 | — | 运行 `bash scripts/dev/setup-dev-env.sh` |
