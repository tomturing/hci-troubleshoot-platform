# 产品知识（KB/product）

本目录沉淀 VDI/HCI 产品的**稳定知识**：组件职责、模块映射、版本差异、端口规则、兼容性列表。

## 约定

- 文件命名：`vdi-<主题>.md`、`hci-<主题>.md`、`ports-<版本>.md`、`compat-<类型>.md`。
- 每篇开头写清「适用范围（版本/端类型）」与「来源（KB 编号/官方文档/日志实证）」。
- 不写个案排查过程（放 `KB/cases/`），不写方法论（放 `KB/lessons/`）。

## 当前文件

| 文件 | 内容 | 来源 |
|---|---|---|
| （待补充） | 产品组件与模块映射 | 从 `skills/vdi-log-analyzer/references/` 渐进迁移 |

## 迁移清单（按优先级）

1. `skills/network-packet-analyzer/references/port-rules*.md` → `KB/product/ports-*.md`
2. [skills/vdi-log-analyzer/references/registry.json](../../skills/vdi-log-analyzer/references/registry.json)（端类型→文档映射）→ `KB/product/endpoint-registry.md`
3. [skills/vdi-windump-analyzer/references/vendor-identification.md](../../skills/vdi-windump-analyzer/references/vendor-identification.md)（已知厂商速查）→ `KB/product/vendor-map.md`

> 迁移采用复制而非剪切，原路径保留引用兼容性；确认无引用后再删旧文件。
