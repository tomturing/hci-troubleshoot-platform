---
id: KB-DRAFT-<ticket-id>
status: draft
icare_id: <ticket-id>
created_at: 2026-10-10 03:46:14
description: 主控21触发创建虚拟机快照代理到26节点执行，操作日志未落库；主控vtplogd因delete_expire清理停机导致create记录丢失，update报0FF0EBF/0FF0EBB
keywords: 主控21触发创建虚拟机快照代理到26节点执行, 操作日志未落库, 主控vtplogd因delete_expire清理停机导致create记录丢失, update报0FF0EBF, FF0EBB
scenarios: default
error_codes: 0x0000000000FF0B51, 0x0000000000FF0EBB, 0x0000000000FF0EBF
---

# KB-DRAFT-<ticket-id> - 主控21触发创建虚拟机快照代理到26节点执行，操作日志未落库；主控vtplogd因delete_expire清理停机导致create记录丢失，update报0FF0EBF/0FF0EBB

## 状态

**草稿** - 等待人工审核。审核通过后请：

1. 修改 `id` 为正式编号（参考 <skill-dir>/assets/data/cases/drafts/../ 下最大编号 +1，即 assets/data/cases/ 目录）
2. 修改 `status` 为 `approved`
3. 移动文件到 `<skill-dir>/assets/data/cases/drafts/../`（即 assets/data/cases/ 目录）
4. 重命名为 `KB-NNN-主控21触发创建虚拟机快照代理到26节点执行-操作日志未落库-主控vtplogd因delete_expire清理停机导致create记录丢失-update报0FF0EBF-FF0EBB.md`

## 问题描述

主控21触发创建虚拟机快照代理到26节点执行，操作日志未落库；主控vtplogd因delete_expire清理停机导致create记录丢失，update报0FF0EBF/0FF0EBB

## 错误码

`0x0000000000FF0B51`, `0x0000000000FF0EBB`, `0x0000000000FF0EBF`

## 关键日志

```
### 1. 主控 21 触发快照并代理到 26 节点（`sfvt_vtpdaemon.log`）

```
2026-10-01 01:19:56.281 info [sfvt_vtpdaemon[...]] Vm.pm(VTP::VAPI::Vm::Vm::_create_snapshot):537 |
  begin create snapshot, vmid: <hex-id>, name: "Revault-backup-2026-10-01 01-19-51", snap_id: fc0f40a9-...

2026-10-01 01:19:56.518 info [sfvt_vtpdaemon[...]] Vm.pm(VTP::VAPI::Vm::Vm::_create_snapshot):564 |
  Proxy to <hostid: host-<hex-id>, ip: <ip>> to execute creating snapshot for <<hex-id>>
```
```

## Code References

（无 code_refs）

## 根因分析

### 结论（一句话）

**主控 21 上小时级定时任务 `RotateAllLog → OpLog::Interface::delete_expire()` 在清理超期操作日志时执行了 `/sf/etc/init.d/vtplogd stop`，恰好在 01:19:55~01:20:00 造成主控 vtplogd 服务空窗；26 节点在 01:19:57 发出的快照操作日志 create 请求落在空窗内，未能写入主控 `log_new.db`；随后 26 节点的 9 条 update 因主控无法找到对应 create 记录而被静默丢弃，最终操作日志彻底丢失。**

该问题在产品代码中已有**已知缺陷标记 `TD:<hex-id>`**。

## 解决方案

### 立即处置（本环境）

1. **确认并接受本次记录丢失**：该操作日志（VM `<hex-id>`，Revault-backup-2026-10-01 01-19-51）已无法从 `log_new.db` 恢复，可通过 26 节点 `sfvt_vtpdaemon.log` 的证据链手工补录/说明。
2. **错峰业务**：将 Revault / 备份类**定时快照任务**避开凌晨 01:00~02:00（清理窗口）。本次故障即因 Revault 备份恰在 01:19 创建快照触发。
3. **检查其他丢失**：以 `sfvt_vtplogd.log` 中 `can not get log info` / `0FF0EBF` 关键字统计全集群 01:xx / 03:xx / 23:xx 三个窗口的丢失条目，评估影响面（本节点当日 445 条）。

## 关联 errors 样本

（无 errors）

---

**生成时间**：2026-10-10 03:46:14
**原始报告**：reports/<ticket-id>/README.md
**生成脚本**：scripts/bin/kb_evolution.sh
