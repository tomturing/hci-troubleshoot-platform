# Code Ref 热点表（自进化）

**最近更新**：2026-10-06 06:04:03（icare: Q2026100600013）
**总热点数**：16，本表展示 Top 16

排障时可优先分析以下高频函数；同一函数多次出现通常意味着系统性问题。

| 排名 | 文件 | 函数 | 行号 | 命中次数 | 最近 icare | 仓库 |
|------|------|------|------|---------|-----------|------|
| 1 | `APIDaemon.pm` | `wait_childs` | 837 | 1 | Q2026090201853 | - |
| 2 | `BaseInterface.pm` | `list_conf` | 127 | 1 | Q2026090201853 | - |
| 3 | `CheckItem.pm` | `check_vs_iface_ip_conflict` | 2232 | 1 | Q2026090201853 | - |
| 4 | `CheckItem.pm` | `__ANON__` | 119 | 1 | Q2026090201853 | - |
| 5 | `Cluster.pm` | `cfs_lock_filename_full_raw` | 3178 | 1 | Q2026090201853 | - |
| 6 | `Cluster.pm` | `cfs_lock_filename_full_raw` | 3184 | 1 | Q2026090201853 | - |
| 7 | `Cluster.pm` | `cfs_lock_filename_full_raw` | 3204 | 1 | Q2026090201853 | - |
| 8 | `Cluster.pm` | `cfs_read_file` | 1820 | 1 | Q2026090201853 | - |
| 9 | `Cluster.pm` | `__ANON__` | 21451 | 1 | Q2026090201853 | - |
| 10 | `Cmd.pm` | `run_cmd` | 423 | 1 | Q2026090201853 | - |
| 11 | `QemuServer.pm` | `VTP` |  | 1 | Q2026100600013 | - |
| 12 | `QemuServer.pm` | `VTP` |  | 1 | Q2026100600013 | - |
| 13 | `01restart.pl` | `reset_vm_async` | 320 | 1 | Q2026100600013 | - |
| 14 | `01restart.pl` | `reset_vm_cmdproxy` | 556 | 1 | Q2026100600013 | - |
| 15 | `00009-feature-scriptExecFunction.patch` | `vtp_script_execute` | 33 | 1 | Q2026100600013 | - |
| 16 | `00011-feature-rebootByShutdownAndStart.patch` | `qemu_cleanup` | 27 | 1 | Q2026100600013 | - |

---

## 进化机制

1. 每次排障后由 `code_ref_evolution.sh` 自动累积
2. 按 `count` 降序排列，Top 30 进入本表
3. 同一 (file, function, line) 多次出现会被聚合
4. 保留最近 20 个 icare-id 作为历史溯源
