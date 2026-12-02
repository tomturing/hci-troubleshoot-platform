---
id: KB-DRAFT-<ticket-id>
status: draft
icare_id: <ticket-id>
created_at: 2026-10-13 08:27:49
description: 虚拟机指定运行位置240不是最优运行位置调度到211启动，240 CPU配置占用184/128=143.75%超90%阈值
keywords: 虚拟机指定运行位置240不是最优运行位置调度到211启动, CPU配置占用184, 超90, 阈值
scenarios: default
error_codes: none
---

# KB-DRAFT-<ticket-id> - 虚拟机指定运行位置240不是最优运行位置调度到211启动，240 CPU配置占用184/128=143.75%超90%阈值

## 状态

**草稿** - 等待人工审核。审核通过后请：

1. 修改 `id` 为正式编号（参考 <skill-dir>/assets/data/cases/drafts/../ 下最大编号 +1，即 assets/data/cases/ 目录）
2. 修改 `status` 为 `approved`
3. 移动文件到 `<skill-dir>/assets/data/cases/drafts/../`（即 assets/data/cases/ 目录）
4. 重命名为 `KB-NNN-虚拟机指定运行位置240不是最优运行位置调度到211启动-CPU配置占用184-超90-阈值.md`

## 问题描述

虚拟机指定运行位置240不是最优运行位置调度到211启动，240 CPU配置占用184/128=143.75%超90%阈值

## 错误码

无明确错误码

## 关键日志

```
日志来源：`/data/tickets/<ticket-id>/scheduler.log.1`（同一次开机，trace=`<hex-id>:fe1a5f:48e886`）
```

## Code References

（无 code_refs）

## 根因分析

**结论：这是调度器 6.12.0 的预期保护行为（by design），非 Bug。** 指定运行位置 `always_try_host` 是「优先」软约束；当指定主机 240 的 **CPU 配置占用率超过 90%**（实测 **143.75%**）时，调度器主动放弃指定主机、改选更优主机 211。

## 解决方案

### 方案一：为虚拟机配置「固定运行位置」策略（若必须运行在 240）

将虚拟机运行位置由「优先在指定主机」改为「固定运行位置（fixation）」，强制落 240。
- 依据：`PolicyMgt.pm:1066-1074`（fixation 要求设置 `always_try_host`）、`ConflictChecker.pm:627-631`（冲突规则“虚拟机固定运行位置需要指定运行主机！”）。
- **代价：** fixation 属硬约束，240 满载/离线时虚拟机会**无法开机**（不会自动漂移），需评估可用性风险。当前 `SchedulePolicyForceToPreferred:0`，若改为 fixation 即 `force to preferred`。

## 关联 errors 样本

（无 errors）

---

**生成时间**：2026-10-13 08:27:49
**原始报告**：reports/<ticket-id>/README.md
**生成脚本**：scripts/bin/kb_evolution.sh
