---
id: KB-DRAFT-<ticket-id>
status: draft
icare_id: <ticket-id>
created_at: 2026-10-13 00:20:21
description: 备份系统盘配置失败，请确认集群主机存储空间和集群网络是否有异常
keywords: 备份系统盘配置失败, 请确认集群主机存储空间和集群网络是否有异常
scenarios: default
error_codes: 0x04000053, 0x04000055, 0x04000056
---

# KB-DRAFT-<ticket-id> - 备份系统盘配置失败，请确认集群主机存储空间和集群网络是否有异常

## 状态

**草稿** - 等待人工审核。审核通过后请：

1. 修改 `id` 为正式编号（参考 <skill-dir>/assets/data/cases/drafts/../ 下最大编号 +1，即 assets/data/cases/ 目录）
2. 修改 `status` 为 `approved`
3. 移动文件到 `<skill-dir>/assets/data/cases/drafts/../`（即 assets/data/cases/ 目录）
4. 重命名为 `KB-NNN-备份系统盘配置失败-请确认集群主机存储空间和集群网络是否有异常.md`

## 问题描述

备份系统盘配置失败，请确认集群主机存储空间和集群网络是否有异常

## 错误码

`0x04000053`, `0x04000055`, `0x04000056`

## 关键日志

```
### 1. 报错主机 103 的主告警（原文）

文件：`/data/tickets/<ticket-id>/sp_<ip>/.../sf/log/9/mgmt-node-agent-periodic.log`

```
1491: 2026-10-09 00:31:07.387 ... backup_sysdisk_conf() begin to backup sysdisk conf to cluster
1503: 2026-10-09 00:31:11.850 ERROR ...sysdisk.utils:243:remote_rename() exe remote rename backup pkg failed,
      cmd:['ssh', u'root@<ip>', u'mv /sf/data/local/sysdisk_backup/tmp_e2d92e07..._host-d4f5ef203140_<ip>_6.11.1_20261009003110
                                        /sf/data/local/sysdisk_backup/e2d92e07..._host-d4f5ef203140_<ip>_6.11.1_20261009003110'],
      Exit code: 1
      Stderr: u"mv: cannot stat `/sf/data/local/sysdisk_backup/tmp_e2d92e07..._20261009003110': No such file or directory"
1512: 2026-10-09 00:31:11.853 ERROR ...sysdisk.backup:125:backup_to_remote_host() backup conf to remote host(<ip>) failed,
      err:...执行远程主机命令（%(cmd)s）失败... InvisibleExRemoteHostCMDFail
1518: 2026-10-09 00:31:12.892 ERROR ...server.manager:500:backup_sysdisk_conf() backup sysdisk conf failed,
      err=...msg1147备份系统盘配置到远程主机（%(ip)s）失败，请确认集群网络是否正常，主机系统盘空间是否充足。par...{"ip": "<ip>"}
      ... VisibleExRemoteCopyFileFail
1526: 2026-10-09 00:31:13.030 INFO  ...common.monitor:44:push_host_alert() push host alert,
      behavior:msg09备份主机系统盘配置, desc:msg1148备份系统盘配置失败，请确认集群主机存储空间和集群网络是否有异常。如果一直不成功，请联系技术支持。
```

> 注：`msg1148` 即用户上报的告警原文；`msg1147` 是同一个异常枚举 `VisibleExRemoteCopyFileFail` 的文案。
```

## Code References

（无 code_refs）

## 根因分析

### 结论

**根因为「系统盘配置备份」功能自身的并发清理逻辑缺陷（代码缺陷），与集群主机存储空间、集群网络均无关。**

## 解决方案

### 短期缓解（无需改代码）

1. **忽略该单次告警或手动重试。** 该备份每天执行一次，属于“当日对端存有历史版本备份包”的场景（备份包目录默认保留每台主机最新 2 份），本次失败不影响既有历史备份包的可用性。可在次日窗口观察是否自动恢复。
2. **避免多台主机备份目标重叠（不推荐长期）。** 无现成配置项，不建议通过改集群拓扑规避。

## 关联 errors 样本

（无 errors）

---

**生成时间**：2026-10-13 00:20:21
**原始报告**：reports/<ticket-id>/README.md
**生成脚本**：scripts/bin/kb_evolution.sh
