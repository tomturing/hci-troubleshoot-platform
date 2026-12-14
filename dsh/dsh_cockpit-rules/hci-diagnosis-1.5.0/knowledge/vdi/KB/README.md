# KB — 统一知识库（Knowledge Base）

> 本目录是 VDI-Auto-Remediation 智能体的**唯一知识来源**，替代旧框架的 git / LightRAG / KBS / icare / `references/platform-*.md` 等多处来源。
> 目标：所有知识以 Markdown 沉淀，人可直接查阅与手工修改；工具脚本按约定路径读取，不依赖外部服务。

## 1. 目录结构

```
KB/
├── README.md                     本文件（总说明与维护规范）
├── routing/
│   ├── problem-skill-map.md      【权威】问题现象 → SKILL 路由表（route_skills.py 解析）
│   └── product-boundary.md       【权威】产品问题 / 通用系统网络问题 判定规则
├── VDI_Business_flow/            业务流索引（组件 + 客户端业务流，按需调用）
│   ├── vdi-kbs-business-flows.md 业务总册（57+ 项业务跨端链路 + Skill 索引）
│   ├── vdi-kbs-process.md        关键进程清单（进程名/日志/职责/依赖）
│   └── vdi-kbs-business-flows-<端>.md  各端分册（windows/mac/linux/android4/8/debian/aphone/iphone + winAgent + vdc）
├── product/                      产品知识（组件、模块、版本、端口等）
│   └── README.md
├── cases/                        历史排障案例（替代旧 Cases / 案例库）
│   ├── README.md
│   └── _template.md              案例模板
├── lessons/                      排障经验与方法论（替代旧 Lesson 层）
│   ├── README.md
│   └── _template.md              经验模板
└── tooling.md                    本地软件 / MCP 依赖与调用约定
```

## 2. 各目录职责

| 目录 | 内容 | 谁读 | 谁写 |
|---|---|---|---|
| `routing/` | 路由表、分类规则（唯一事实源） | `tools/route_skills.py`、Agent | 框架维护者手工维护 |
| `VDI_Business_flow/` | VDI 组件+客户端的**业务流索引**（业务总册 + 关键进程 + 各端分册），供 SKILL 按业务/端定位链路与日志锚点 | 分析 Agent、各专项 SKILL | 业务流梳理者维护 |
| `product/` | 产品组件/版本/端口/模块知识 | 分析 Agent、SKILL | 产品专家持续补充 |
| `cases/` | 已确认的历史案例（Q 编号命名） | Agent 检索相似案例 | 排障完成后人工/自动归档 |
| `lessons/` | 方法论、误判教训、通用经验 | Agent 分析时参考 | 排障复盘后沉淀 |
| `tooling.md` | WinDbg MCP / Wireshark MCP / 本地脚本调用约定 | 分析 Agent、`env_check.py` | 环境变更时更新 |

## 3. 与旧来源的映射

> 注：日志目录框架 / 解压归类规则不属知识库，已统一收敛到 `vdi-log-normalizer` SKILL（`VDI-Auto-Remediation/skills/vdi-log-normalizer/`）。

| 旧来源 | 迁移到 | 状态 |
|---|---|---|
| GitLab / icare Issue 案例 | `KB/cases/` | 按需手工沉淀 |
| LightRAG Cases 层 | `KB/cases/` | 文件检索替代服务检索 |
| KBS Lesson 层 | `KB/lessons/` | 文件检索替代服务检索 |
| `references/skill-routing.md` | `KB/routing/problem-skill-map.md` | 已重建（简化版） |
| `references/platform-*.md` | `KB/product/` | 渐进迁移；未迁完前保留在 skill 内 |
| `references/client-usb-devices.md` 等兼容性列表 | `KB/product/` | 待迁 |

> **渐进原则**：不一次性搬空旧 SKILL 内的 references，避免破坏其既有引用。新增知识一律写入 `KB/`。

## 3.1 业务流知识库（VDI_Business_flow）定位与联动

`VDI_Business_flow/` 是 **VDI 组件 + 客户端的业务流索引**，作为「KB + 索引」按需调用：

- **不是结论知识**：它是「业务怎么跑、进程/日志在哪、断点怎么定位」的链路索引，不直接给根因。
- **与 SKILL 联动**：各专项 SKILL（尤其 VDC 系列、`vdi-pc`、`vdi-vdesk-diskmap`）的 `references/` 已把对应业务的
  「候选根因 + 日志锚点 + 端文档」沉淀好；分析时先查业务流总册 §0 索引定位「业务 → Skill → 章节」，
  再进对应端分册看实现，最后以 SKILL 的 `references/` 为准下结论。
- **三份核心文档**：
  - `vdi-kbs-business-flows.md` — 业务总册（57+ 项业务跨端链路 + Skill 索引 + 平台模块速查）。
  - `vdi-kbs-process.md` — 关键进程清单（进程名/日志文件/职责/模块依赖）。
  - `vdi-kbs-business-flows-<端>.md` — 各端分册（该端进程/日志/业务实现，端间独立不互引）。

## 4. 维护规范

1. **路由表是机器可读的**：`problem-skill-map.md` 的表格列格式固定，改动后跑 `tools/doctor.py` 校验。
2. **案例命名**：`KB/cases/Q<编号>-<简述>.md`，一例一文件；模板见 `_template.md`。
3. **经验命名**：`KB/lessons/<主题>.md`，一主题一文件。
4. **每个结论要有出处**：案例/经验中引用日志必须写明 `文件相对路径 + 行内容片段`。
5. **人工修改优先**：用户手动改动的内容视为正确；若与框架约定冲突，单独提示确认，不自动回改。

## 5. 自学习机制（知识复利，高门槛宁缺毋滥）

> **核心原则：不是每次分析一个问题就生成一个 KB。宁缺毋滥，只沉淀高质量知识。**

### 触发条件（只有满足以下任一情况才沉淀，否则一律不写）

| # | 触发情况 | 说明 |
|---|---|---|
| A | **用户确认「这个问题有效果」** | 结论已被实际验证，是最可靠的沉淀信号 |
| B | **我真正分析出了根因** | 有确凿证据链（日志原文 + 交叉验证），不是推测 |
| C | **用户主动提供了排障思路 / 文档 / 案例库 / KB** | 用户给的材料本身就是要学习的知识 |

> 反例（**不沉淀**）：「未能准确定位」「待验证假设」「疑似 XX 但没证据」「普通的一次 Q 单分析」。

### 归档策略（一个功能/知识点一个 KB，持续迭代，不重复建文件）

- **优先合并，不新建**：同类问题先检索 `KB/lessons/` 和 `KB/cases/`，已有对应知识点的文件就**在原文件上迭代增补**，不另开新文件。
- **组织粒度 = 功能/知识点**（如「输入类问题二分定位」「UPM 重定向排查」），而非「单个 Q 单」。
- 一个知识点一个文件，随新证据持续优化：新案例作为**新增证据/新分支**补进已有知识点，而不是散落成 N 个近似文件。
- `KB/cases/` 仅用于「值得单独留存的、有确凿根因 + 完整证据链」的典型案例；泛化方法论的沉淀统一进 `KB/lessons/`。

### 复用原则

- 历史案例/经验是「待验证假设来源」，**不能直接当结论**——必须用本次日志复现案例中的关键证据特征，判定「同一问题」的标准是：端类型一致 + 现象一致 + 关键证据特征一致。
- 检索方式：`route_skills` 输出的 `similar_cases` 字段（自动），或手工 `grep -ril "关键词" KB/cases/ KB/lessons/`。
