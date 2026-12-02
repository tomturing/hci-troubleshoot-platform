# 阶段子流程 · 路由

主 `SKILL.md` 给出流水线骨架；当需要某个阶段的完整步骤、输入输出细节或代码定位方法时，按下表加载对应文档。

| 触发信号 | 加载文档 | 内容 |
|---------|---------|------|
| 故障涉及开机/启动失败/VM 启动 | `vm-start.md` | 开机故障七步流程、子场景识别、关键报错模式、恢复操作 |
| 需要产出/校验诊断报告 | `report-generator.md` | 报告七段结构、生成流程、自检清单 |
| 阶段 1–4 的并行编排、Subagent 契约、兜底全搜、降级 | `../pipeline.md` | 流水线完整定义 |
| 四层自进化机制、产物格式、安全保证 | `../evolution.md` | A/B/C/D 层 |
| 开机故障的细分错误（镜像忙/启动超时） | `../scenarios/routing.md` | 子场景 |

## 分流决策（阶段 2.5）

`parallel_orchestrator.sh` 输出 `next_action`：

| next_action | 条件 | 下一步 |
|-------------|------|--------|
| `vm_start` | matched_kb 含 KB-022，或描述含开机失败 | 进入 `vm-start.md` 流程 |
| `dispatch_stage3` | 本部署不会出现（未接入代码仓库） | — |
| `report_only` | 无可分析代码位置 | 直接 `report-generator.md` 生成报告 |

## 通用约束（所有阶段）

- 必须同时搜索主日志与历史日志（`*.log.1`、`*.log.2.gz`）
- 先查 `../hci-logs-reference.md` 再定位日志
- 本部署未接入代码仓库：不做源码分析，`code_refs` 以热点形式写入报告
