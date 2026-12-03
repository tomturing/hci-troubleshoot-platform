# 备份与快照定向导航

先用 VMID、UPID、backup_id、故障时间和任务类型锁定对象，再选择文件。以下路径均为候选，必须以当前包实际清单为准。

| 目标 | 优先候选 | 区分性查询 |
|---|---|---|
| 任务终态 | `sf/log/vtp/tasks/*/*:<VMID>:*` | `TASK OK`、`TASK ERROR`、任务标题 |
| 调度和对象 | `sfvt_vtpdaemon.log*` | VMID、backup_id、UPID、请求参数 |
| 镜像合并/清理 | `sfvt_vtpperlproxy.log*` | `qemu-img`、`Image is corrupt`、`permission denied`、`check_disk_status_code`、`merge` |
| 数据面备份 | `sfvt_qemu-backup.log*` | backup_id、镜像路径、I/O 和退出码 |
| 清理调度 | `sfvt_backup_clean_schedule.log*`、`sfvt_32.check_backup_clean_task.sh.log` | keepList、清理数量、任务冲突 |
| 配置和保留 | `cfs/backup.ini`、`cfs/backup.json`、`cfs/backup/vm_backup_stat/` | 保留数、并发、最后成功备份 |
| 存储和路径 | `storage.cfg`、multipath、kernel | 可达性、容量、路径变化和 I/O 错误 |

“备份残留数据清理失败、备份删除忽略”至少区分：镜像损坏、文件权限、备份链配置与数据库不一致、文件数上限、镜像被占用、存储不可达。任务汇总只能证明失败范围；根因需要组件日志的底层错误原文。

锁定 VMID/UPID 后的最小区分性检查：对 `*sfvt_vtpperlproxy.log*` 定向搜索 `qemu-img`、`Image is corrupt`、`permission denied`、`check_disk_status_code`，使用 any 模式导航，再逐条回读命中范围。该检查完成前，不能把镜像损坏、权限或校验失败写成已确认或已排除。

全包搜索未完成时，先对上述候选文件使用 pattern，再搜索错误原文。不得因轮转日志或大文件未读而排除某个机制。

