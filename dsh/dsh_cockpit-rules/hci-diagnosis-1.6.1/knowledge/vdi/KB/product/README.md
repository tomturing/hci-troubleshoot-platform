# 产品知识（KB/product）

本目录沉淀 VDI/HCI 产品的**稳定知识**：组件职责、模块映射、版本差异、端口规则、兼容性列表。

## 约定

- 文件命名：`vdi-<主题>.md`、`hci-<主题>.md`、`ports-<版本>.md`、`compat-<类型>.md`。
- 每篇开头写清「适用范围（版本/端类型）」与「来源（KB 编号/官方文档/日志实证）」。
- 不写个案排查过程（放 `KB/cases/`），不写方法论（放 `KB/lessons/`）。

## 当前文件

| 文件 | 内容 | 来源 |
|---|---|---|
| `platform-architecture.md` / `platform-index.md` | 平台组件、名词、业务流和版本入口 | VDI-Auto-Remediation 1.1.0 |
| `agent-platform-*.md` | Guest、SBC、PC 纳管和资源侧日志/功能参考 | VDI-Auto-Remediation 1.1.0 |
| `client-platform-*.md` | 各客户端和瘦终端能力与日志参考 | VDI-Auto-Remediation 1.1.0 |
| `server-platform-*.md` | VDC、IOM、aSpace、QEMU 服务端参考 | VDI-Auto-Remediation 1.1.0 |
| `skill-routing.md` | 业务流到专项技能的上游路由参考 | VDI-Auto-Remediation 1.1.0 |
| `vdi-version-map.md` / `version-conventions.md` | 版本判断和日志版本映射 | VDI-Auto-Remediation 1.1.0 |
| `client-features.md` / `agent-features.md` | 端侧功能能力矩阵 | VDI-Auto-Remediation 1.1.0 |

上游引用资料已完整复制到本目录，技能目录内的 `references/` 仍保留技能专属判据。新增资料先按版本登记，再由 DSH 规则入口按需读取。派生的 `*-index.md` 文件以对应主文档为准，不能把索引视为独立事实源。
