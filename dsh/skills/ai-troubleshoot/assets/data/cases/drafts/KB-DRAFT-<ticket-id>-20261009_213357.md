---
id: KB-DRAFT-<ticket-id>
status: draft
icare_id: <ticket-id>
created_at: 2026-10-09 21:33:57
description: 迁移虚拟机失败，迁移中止，同步虚拟磁盘数据失败，集群内检查基镜像状态失败，volume-worker-server获取读锁失败，基镜像卷锁flock残留写锁LOCK_EX未释放导致读锁超时
keywords: 迁移虚拟机失败, 迁移中止, 同步虚拟磁盘数据失败, 集群内检查基镜像状态失败, volume
scenarios: default
error_codes: 0x01000AFA, 0x01000C77, 0x010011AA, 0x010017D9, 0x01002A9D, 0x010039DE, 0x19000044, 0x19000098, 0x1900009C, 0x4020
---

# KB-DRAFT-<ticket-id> - 迁移虚拟机失败，迁移中止，同步虚拟磁盘数据失败，集群内检查基镜像状态失败，volume-worker-server获取读锁失败，基镜像卷锁flock残留写锁LOCK_EX未释放导致读锁超时

## 状态

**草稿** - 等待人工审核。审核通过后请：

1. 修改 `id` 为正式编号（参考 <skill-dir>/assets/data/cases/drafts/../ 下最大编号 +1，即 assets/data/cases/ 目录）
2. 修改 `status` 为 `approved`
3. 移动文件到 `<skill-dir>/assets/data/cases/drafts/../`（即 assets/data/cases/ 目录）
4. 重命名为 `KB-NNN-迁移虚拟机失败-迁移中止-同步虚拟磁盘数据失败-集群内检查基镜像状态失败-volume.md`

## 问题描述

迁移虚拟机失败，迁移中止，同步虚拟磁盘数据失败，集群内检查基镜像状态失败，volume-worker-server获取读锁失败，基镜像卷锁flock残留写锁LOCK_EX未释放导致读锁超时

## 错误码

`0x01000AFA`, `0x01000C77`, `0x010011AA`, `0x010017D9`, `0x01002A9D`, `0x010039DE`, `0x19000044`, `0x19000098`, `0x1900009C`, `0x4020`

## 关键日志

```
### 1. Perl 迁移层：用户可见的最终报错（源节点 <ip>）

文件：`/data/tickets/<ticket-id>/sp_<ip>/.../sf/log/9/vt/sfvt_vtpdaemon.log`

```
40963: 2026-10-09 14:21:00.958 err Interface.pm(VTP::Volume::Interface::check_volume_sync):405
       [my_die_with_errcode 0x01002A9D]  集群内检查基镜像状态失败

40964: 2026-10-09 14:21:00.958 err ChainedVmDisks.pm(VTP::Vm::Migrate::ChainedVmDisks::migrate):105
       migrate failed, errmsg:  集群内检查基镜像状态失败

40965: 2026-10-09 14:21:00.958 err ChainedVmDisks.pm(VTP::Vm::Migrate::ChainedVmDisks::migrate):106
       [my_die_with_errcode 0x010017D9]  同步虚拟磁盘数据失败：%s

40989: 2026-10-09 14:21:01.156 err AbstractMigrate.pm(VTP::AbstractMigrate::log):52
       migration aborted (duration 00:03:09):  同步虚拟磁盘数据失败

40990: 2026-10-09 14:21:01.158 err AbstractMigrate.pm(VTP::AbstractMigrate::migrate):357
       [my_die_with_errcode 0x01000AFA]  迁移中止，失败原因：%s

41009: 2026-10-09 14:21:01.359 warning OpLog.pm((eval)):586
       Errcode tracing: 0x010039DE/0x010039DE/0x010039DE/0x01000AFA/0x010017D9/0x01002A9D/0x010011AA/0x010011AA/0x01000C77
```
```

## Code References

（无 code_refs）

## 根因分析

> **重要更正（第二版）**：第一版报告曾将根因归到"5 分钟周期备份任务 `VMDataNoBackup` 占用基镜像"。经复核原始日志后**该结论不成立并已推翻**：备份进程打开基镜像 `.qcow2` 的独占窗口与两次迁移的读锁窗口**基本不重叠**（详见下方"排除项"）。真正的机制是**基镜像卷锁文件（flock）被写锁独占且未被释放**，导致读锁申请在整个超时窗口内持续失败。以下为更正后的结论。

## 解决方案

### 立即恢复（运维侧）

1. **定位并清理残留的 flock 写锁（根治手段）**：在目的节点 <ip> 上找出持有 `/var/run/volume_lock_volume_ba6e902ca7fe4cb58f6a17844608be6e` 写锁的进程并清理：
   ```bash
   # 定位持锁进程（flock 是本地锁，必须在该节点执行）
   fuser /var/run/volume_lock_volume_ba6e902ca7fe4cb58f6a17844608be6e
   # 或
   lsof /var/run/volume_lock_volume_ba6e902ca7fe4cb58f6a17844608be6e
   ```
   若指向的是一个**已卡死/无响应的 volume-worker 相关进程**，重启该进程即可释放 flock。
2. **重启 volume-worker-server**：若无法直接定位持锁进程，重启目的节点的 volume-worker-server 会关闭其所有 fd，从而释放残留的 LOCK_EX（注意选择业务低峰，并确认无进行中的卷任务）。
3. **清理后重试迁移**：锁释放后，`CheckVolume` 的读锁即可获取，迁移应能正常进行。

## 关联 errors 样本

（无 errors）

---

**生成时间**：2026-10-09 21:33:57
**原始报告**：reports/<ticket-id>/README.md
**生成脚本**：scripts/bin/kb_evolution.sh
