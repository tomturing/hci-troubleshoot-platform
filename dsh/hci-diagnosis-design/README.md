# HCI 离线诊断设计

当前架构并不要求单 Agent，而是采用根 Agent 加受控只读子 Agent 的多 Agent 协作模式。

当前实现使用 DeepSeek Harness 和 `hci-weknora-diagnosis`。WeKnora 提供历史知识检索与回读。0.2.5 源码允许 Harness 根 Agent 编排同案只读子任务，由根 Agent 负责判断、方案适用性和诊断答复；该版本尚未部署或完成真实模型多 Agent 回归。固定版本报告与独立交付服务仍是目标能力。旧 `hci-diagnosis` 仅用于历史对照。

## 文档入口

| 文档 | 用途 |
|---|---|
| [当前技术架构与业务设计](current-architecture-and-business-design.md) | 当前实施基线、两类 WeKnora Agent 的职责、知识与取证边界、报告校验、双层回归和实施顺序。新设计评审从这里开始。 |
| [业务设计](business-design.md) | 完整业务流程、BR-01～BR-17、输出规则、质量指标和 AT-01～AT-39。 |
| [架构设计](architecture-design.md) | 业务对象、状态归属、工具契约、知识、报告、恢复、安全和需求映射。 |

## 当前原则

- 0.2.5 的 `hci-weknora` Preset 仅允许主 Agent 经有界前台 workflow 委派独立只读任务；目标案件核心再保证同一案件跨 Session、跨渠道同一时刻只有一个活动决策者。
- 当前支持包产生 E，实际回读的知识原文产生 K。历史案例用于选择检查和核对方案，不能代替现场证据。
- 快速问答用于首轮分诊，深度研判只在候选冲突、首轮过宽或出现新错误链时介入。Harness 根据现场证据决定调查方向。
- 原因可以在没有匹配案例时成立。处置建议需要可回读且适用的知识原文，并标明尚未执行。
- 支持包、知识、规则、模型和插件分别固定版本。检索、回读、正文引用和当前证据分别留痕。
- 原始材料只读，不接入 HCI 产品源码，不自动执行生产处置。
- 运行完成、根因成立、方案适用、交付成功和业务恢复分别记录。
- WeKnora 与 Harness 使用独立回归。知识或 Agent 变化先验证检索与回答，插件变化验证协议、隔离、E/K 门禁和端到端报告。

## 当前状态

`hci-weknora-diagnosis-bundle 0.2.5` 源码已完成受控并行取证与会话级 E/K 汇总的测试；当前本地 Harness Web profile 尚未升级到该版本。案件级持久 E/K/C/S、固定报告服务、真实模型多 Agent 工单回归、真实工单盲测和独立业务验收仍是后续交付。

实现与实测记录见 [HCI WeKnora Bundle](../dsh_v2_plugins/hci-weknora-diagnosis/README.md) 和 [验证记录](../dsh_v2_plugins/hci-weknora-diagnosis/VALIDATION.md)。
