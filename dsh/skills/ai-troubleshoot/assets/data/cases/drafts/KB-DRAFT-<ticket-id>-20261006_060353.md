---
id: KB-DRAFT-<ticket-id>
status: draft
icare_id: <ticket-id>
created_at: 2026-10-06 06:03:53
description: 三节点HCI环境，113主机上虚拟机重启后变成离线状态，需手动点开机才能恢复
keywords: 三节点HCI环境, 主机上虚拟机重启后变成离线状态, 需手动点开机才能恢复
scenarios: default
error_codes: 0x0000000000FF0F8C, 0x0000000000FF0F8D, 0xFF0F8C, 0xFF0F8D
---

# KB-DRAFT-<ticket-id> - 三节点HCI环境，113主机上虚拟机重启后变成离线状态，需手动点开机才能恢复

## 状态

**草稿** - 等待人工审核。审核通过后请：

1. 修改 `id` 为正式编号（参考 <skill-dir>/assets/data/cases/drafts/../ 下最大编号 +1，即 assets/data/cases/ 目录）
2. 修改 `status` 为 `approved`
3. 移动文件到 `<skill-dir>/assets/data/cases/drafts/../`（即 assets/data/cases/ 目录）
4. 重命名为 `KB-NNN-三节点HCI环境-主机上虚拟机重启后变成离线状态-需手动点开机才能恢复.md`

## 问题描述

三节点HCI环境，113主机上虚拟机重启后变成离线状态，需手动点开机才能恢复

## 错误码

`0x0000000000FF0F8C`, `0x0000000000FF0F8D`, `0xFF0F8C`, `0xFF0F8D`

## 关键日志

```
### 1. QEMU 日志显示虚拟机收到「客户机内部重启」并执行了重启钩子

文件：`/data/tickets/<ticket-id>/sp_<ip>/.../sf/log/6/sfvt_qemu_8053979919227.log`

第一次（2026-10-06 11:07:27，QEMU PID 2419634）：

```
:348  11:07:27.915  ### qemu_system_reset_request ###
:349  11:07:27.915  ### reason: SHUTDOWN_CAUSE_GUEST_RESET(7) ###
:350  11:07:27.915  pckbd.c(kbd_write_command):322 | kbd_write_command => qemu_system_reset_request
:352  11:07:27.915  runstate_set() vm runstate transition: 'running' -> 'shutdown'
:450  11:07:27.986  vl.c(qemu_cleanup):5236 | VM reset
:453  11:07:27.990  exec [run-parts --exit-on-error --report --regex="^[0-9]{2}.*" '/sf/etc/hook.d/kvm/stop.d'    --arg='<hex-id>' --arg='restart' --arg='0' 2>&1] start at 1 times
:454  11:07:27.990  exec [... '/sf/etc/hook.d/kvm/stop.d'    ...] end at 1 times, OK
:455  11:07:27.990  exec [run-parts ... '/sf/etc/hook.d/kvm/restart.d' --arg='<hex-id>' --arg='restart' --arg='0' 2>&1] start at 1 times
:456  11:07:27.994  exec [... '/sf/etc/hook.d/kvm/restart.d' ...] end at 1 times, OK
:458  11:07:28.012  [spice] reds.cpp:4645:reds_exit begin reds exit
:459  11:07:28.012  [spice] reds.cpp:4640:reds_cleanup finish reds exit   ← QEMU 干净退出
```

第二次（2026-10-06 15:45:38，QEMU PID 618172）完全相同，`restart.d` 钩子同样返回 `OK` 后 QEMU 退出：

```
:791  15:45:38.309  ### reason: SHUTDOWN_CAUSE_GUEST_RESET(7) ###
:892  15:45:38.366  vl.c(qemu_cleanup):5236 | VM reset
:895  15:45:38.370  exec [... '/sf/etc/hook.d/kvm/restart.d' ...] start at 1 times
:896  15:45:38.374  exec [... '/sf/etc/hook.d/kvm/restart.d' ...] end at 1 times, OK
:898  15:45:38.375  [spice] reds_cleanup finish reds exit
```

> **注意**：日志中的 `OK` **不代表钩子脚本执行成功**，详见「根因分析」第 3 点——`vtp_script_execute()` 无条件返回 true。
```

## Code References

（无 code_refs）

## 根因分析

### 1. 平台的重启机制设计（正常路径）

Sangfor 对 QEMU 打补丁（`/code/app/vtp-qemu-kvm/patches/00011-feature-rebootByShutdownAndStart-*.patch`）：

```c
/* 补丁说明：当虚拟机从客户机内部或主机侧重启时，先关闭虚拟机、再重新启动 */
if(!vtp_script_execute(g_qemu_stop_hook_path, TYPE_RESTART) ||
   !vtp_script_execute(g_qemu_start_hook_path, TYPE_RESTART) ) {
    /* 钩子失败 → QEMU 不退出，进程内原地重启 */
} else {
    /* 钩子成功 → QEMU 退出，由钩子负责重新拉起虚拟机 */
}
```

设计意图：客户机重启时，QEMU **主动退出**，然后由 `restart.d/01restart.pl` 钩子脚本负责把虚拟机重新拉起来。该脚本核心流程（`/sf/etc/hook.d/kvm/restart.d/01restart.pl`）：

```
type=restart  →  reset_vm_async()            (第546行)
                 ├─ set_vm_perm_status(OFF)   (第320行，临时置电源关，防止后台重复拉起)
                 ├─ 创建 FIFO /tmp/vm_<vmid>.fifo
                 └─ 异步 spawn 子进程：01restart.pl <vmid> cmdproxy   (第369-378行)
type=cmdproxy →  reset_vm_cmdproxy()          (第556行)
                 ├─ 打开虚拟机所有镜像，占住句柄
                 ├─ 向 FIFO 写 VM_RESTART（通知父进程可退出）(第458行)
                 ├─ qemu_start_vm() → check_is_norunning(180s) → sync_start_vm_by_vmsceduler()  (第212行)
                 └─ set_vm_perm_status(ON) + 写操作日志「内部重启虚拟机」
```

正常情况：客户机重启 → QEMU 退出 → `cmdproxy` 子进程重新拉起虚拟机 → 写入「内部重启虚拟机」操作日志 → 虚拟机恢复在线。

## 解决方案

### 方案一（推荐，立即恢复）：恢复 113 节点被改名的钩子目录

在 <ip> 主机上执行（需 root）：

```bash
cd /sf/etc/hook.d/kvm

## 关联 errors 样本

（无 errors）

---

**生成时间**：2026-10-06 06:03:53
**原始报告**：reports/<ticket-id>/README.md
**生成脚本**：scripts/bin/kb_evolution.sh
