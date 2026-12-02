---
id: KB-DRAFT-<ticket-id>
status: draft
icare_id: <ticket-id>
created_at: 2026-10-13 05:00:19
description: 虚拟机指定运行位置240不是最优运行位置调度到211启动
keywords: 虚拟机指定运行位置240不是最优运行位置调度到211启动
scenarios: default
error_codes: none
---

# KB-DRAFT-<ticket-id> - 虚拟机指定运行位置240不是最优运行位置调度到211启动

## 状态

**草稿** - 等待人工审核。审核通过后请：

1. 修改 `id` 为正式编号（参考 <skill-dir>/assets/data/cases/drafts/../ 下最大编号 +1，即 assets/data/cases/ 目录）
2. 修改 `status` 为 `approved`
3. 移动文件到 `<skill-dir>/assets/data/cases/drafts/../`（即 assets/data/cases/ 目录）
4. 重命名为 `KB-NNN-虚拟机指定运行位置240不是最优运行位置调度到211启动.md`

## 问题描述

虚拟机指定运行位置240不是最优运行位置调度到211启动

## 错误码

无明确错误码

## 关键日志

```
本次任务**无日志可采集**（SCP 获取远程目录为空，环境收集返回 N/A）。以下为**代码中产生该提示的原文**及**关键判定日志**。
```

## Code References

（无 code_refs）

## 根因分析

**结论：这是调度器的预期行为（design by design），非代码 Bug。** 「指定运行位置」`always_try_host` 在语义上是**「优先（preferred）」而非「必须（required）」**，当指定主机不满足实时调度条件时，调度器有权改选更优主机。触发本次改选的具体原因见下。

## 解决方案

### 方案一：将「优先」改为「必须」（推荐，若希望强绑定 240）

若业务要求虚拟机**必须**运行在 240：

1. 为虚拟机配置「固定运行位置」策略（fixation），而非「优先在指定主机」。
   - 代码依据：`PolicyMgt.pm:1066-1074`，固定策略要求设置 `always_try_host`，否则报错；
   - 冲突规则强制校验：`ConflictChecker.pm:627-631`「虚拟机固定运行位置需要指定运行主机！」。
2. 注意：**fixation 属硬约束**，240 满载/离线时虚拟机会**无法开机**（不会自动漂移）。需评估可用性风险。

## 关联 errors 样本

（无 errors）

---

**生成时间**：2026-10-13 05:00:19
**原始报告**：reports/<ticket-id>/README.md
**生成脚本**：scripts/bin/kb_evolution.sh
