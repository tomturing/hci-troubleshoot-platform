# HCI 采集专项与解包目录

本页依据 2026-12-13 提供的 `log_collect` 源码快照核对采集入口、SPC 动作和 ticket-sync 的解包方式。采集配置随版本变化，表中的动作数是该快照的**定义条数**，不是现场文件数。当前工单的模块选择、节点、日期、执行结果和实际目录须由任务记录与支持包核对。

## 工单目录与旧版兼容

ticket-sync 直接发布的 HCI 产物如下。

归档可能由平台客户端发起的“日志收集”生成并上传，也可能由工程师直接运行 `acli log_collect create` 后人工上传至日志服务器。ticket-sync 按工单号发现、拉取和解压两种归档，case-service 任务记录缺失不阻止同步。case-service 的任务也可能是人工上传补录，其 `task_source` 须按原值解释。未登记采集参数时保留“采集来源及模块未知”；同工单存在任务记录也不证明某个归档来自该任务。

```text
/sf/tickets/Q.../
├── .sync-meta.json  ← ticket-sync 元数据
├── hci/
│   ├── log_list.json
│   ├── collect_record.txt
│   ├── _members / cfgmaster_ini（若采集到）
│   └── sp_<节点IP>/
│       ├── sf/log/...
│       ├── cfs/...
│       └── 其他实际采集路径
└── vdi/  ← 人工汇集，可缺省
```

其他人工合包也可采用下述结构；升级前 ticket-sync 的平铺 HCI 路径仍可识别。

```text
Q.../
├── hci/
│   ├── log_list.json
│   ├── collect_record.txt
│   ├── _members / cfgmaster_ini（若保留）
│   ├── sp_<节点IP>/
│   ├── windows_<VMID>_<IP>/
│   └── linux_<VMID>_<IP>/
└── vdi/  ← 人工汇集的各端资料
```

`log_collect create` 先按 `-m` 读取一个或多个 SPC 配置，按 `-d`、`-i` 等参数生成每节点动作，再把每个节点打成 `sp_<IP>.tgz`。外层工单包还包含 `log_list.json` 和 `collect_record.txt`，指定 `-p` 时可能有 `extra_tar.tar.gz`。采集产物的原始绝对路径在节点归档中保留为相对目录；命令和脚本输出可能以生成文件名放在节点目录。输出没有按 `-m` 新建 `network/`、`storage/` 等固定顶层目录。ticket-sync 按归档真实格式逐层解压，`sp_<IP>.tgz` 成为 `sp_<IP>/`，并将解压树发布到工单 `hci/`。

同工单多次采集会合并成一棵目录树。只在部分包出现的路径保留，同一路径取较新的包。根部同名的 `log_list.json` 与 `collect_record.txt` 也可能由较新的包覆盖。ticket-sync 将每份成功合并归档的采集清单和来源记录保存在 `hci/.collection-batches/<mtime微秒>-<字节数>/`；缺失或过大的清单由 `source.json` 标明。case-service 已保存的任务参数可同步到 `hci/.collection-tasks.json`，人工直接执行 `acli` 的任务参数也可由本机命令登记并合入。记录中的 `task_source` 区分平台任务与日志服务器人工补录，自定义场景的 `modules=core` 要结合 `scenario` 快照解释。逐包 `source.json` 仅在人工任务声明唯一归档名时标记 `manual_acli_declared`，或在 case-service 的 `manual_log_server` 补录与归档路径、大小、mtime 均吻合时标记 `manual_log_server`；其余保持 `unknown`。`.sync-meta.json` 登记合并的归档身份和发布状态。未取得可靠归属证据时不得把某任务的 `-m` 套到某个归档。

ticket-sync 以已发布 HCI 树为基线克隆、合并新包，仅替换 `hci/`。保留期、容量淘汰与手动删除只处理 HCI 内容及同步元数据，人工合入的 `vdi/` 保留。旧版平铺的 HCI 产物在下一次同步时迁入 `hci/`，即使没有新归档也会迁移。两种来源的上传时间与批次仍须分别记录，目录存在不能证明覆盖完整。

## 当前源码中的 `-m` 专项

| 模块 | 动作定义数 | 主要增量与定位用途 |
|---|---:|---|
| `other` | 75 | 默认专项，含常规日期日志、blackbox、配置与命令快照。它是一个独立 SPC，不能解释成所有专项的合集。 |
| `vm_start` | 80 | 在常规采集面上加入 VS 日志与慢盘分析等动作；与 `vm_suspend` 的动作定义在此快照相同。 |
| `vm_suspend` | 80 | 与 `vm_start` 的动作定义在此快照相同；问题定位仍须以 VMID 和故障窗选取资料。 |
| `host_offline` | 78 | 常规采集面加主机启动、pstore 等候选；与 `system` 的动作定义在此快照相同。 |
| `system` | 78 | 与 `host_offline` 的动作定义在此快照相同。 |
| `network` | 13 | 网络配置与状态脚本、VN 配置、网卡信息及已有的 `/sf/data/local/private/pcap/`；该专项不会凭定义保证生成新的故障时抓包。 |
| `storage` | 6 | VS 日志、存储版本、多路径配置与升级信息。 |
| `slowdisk` | 1 | 慢盘专项输出；实包在 `cmd-output/log_slow_disk_*/` 下保留 `sf/...`、`cfs/...`，可含 VS 磁盘配置、`abnormal_diskstate.log`、blackbox、raidlog/smartctl_info 等。实际内容以采集成功结果和故障现场为准。 |
| `performance` | 40 | 按日期候选的性能、blackbox、内核和存储资料，并含配置与资源快照。 |
| `core` | 4 | 应用 dump 与内核 core 候选及目录清单；插件校验与此快照的帮助列表都包含它。用户提供的较早帮助摘录未显示该项，现场以实际版本为准。 |

九份单模块实包分别验证了上述九个常用模块的相同根布局。专项差异主要体现在节点内的原路径与脚本输出。虚机启停专项可出现 `cmd-output/log_vs_*/` 和 `cmd-output/log_slow_disk_*/`；网络专项可出现 `cmd-output/log_network_*/` 与网络配置输出；存储专项可出现 `cmd-output/log_vs_*/` 和配置输出；慢盘专项可出现 `cmd-output/log_slow_disk_*/`。这些目录只作候选导航，具体文件及可读性以当前包为准。

慢盘/VS 专项常见产物不是单个文本文件，而是嵌套目录：慢盘专项可在 `cmd-output/log_slow_disk_<IP>_<YYYYMMDD>/` 下出现 `sf/cfg/vs/disk/*.json`、`sf/cfg/vs/never_recoverd_disks.json`、`sf/log/<DAY>/vs/scripts/abnormal_diskstate.log`、`sf/log/blackbox/<YYYYMMDD>/LOG_vs_smartctl.txt`、`sf/data/local/raidlog/collect_raid_info_*.log`、`realtime_iostat.txt`、`smartctl_info/<YYYYMMDD>/` 等；存储/虚机启停专项可在 `cmd-output/log_vs_<IP>_<起止日期>/` 下出现 `sf/log/<DAY>/vs/scripts/abnormal_diskstate.log`、`sf/log/vs/vs_fault/abnormal_diskstate.log`、`sf/log/vs/history_iostats*/`、`sf/log/vs/ssd_life/` 等。不同包的路径不完全相同，应先按实际文件定位；完整候选路径见 [磁盘健康 skill 的证据地图](skills/hci-disk-health-analyzer/references/log-evidence-map.md)。

ticket-sync 已完成解压；慢盘/寿命分析由 DSH 读取 [hci-disk-health-analyzer](skills/hci-disk-health-analyzer/SKILL.md) 及 references，再用受控搜索与回读完成。不要因为包里有原始分析脚本就视为已生成结果，也不要在 DSH 中重新运行 `diskchecker.py` 或 `get_log_info.py`。若 `cmd-output/log_slow_disk_*/` 缺失，应核对节点的原始 `sf/...` 路径、采集动作结果与该包是否只选了其他模块，并记录覆盖缺口。

即使两个模块的 SPC 动作定义相同，采集时间、文件轮转、节点状态和动作失败仍会使最终文件数不同。单模块包的文件数不能相加当作同次多模块包的期望数量。验证模块覆盖时比较动作类别、实际执行结果、节点和时窗，再看现有文件。

## 同次多模块与同单多次采集

| 情况 | 产物与覆盖解释 |
|---|---|
| 一次 `create -m vm_start,network,storage` | 采集器按参数顺序加载三份 SPC，去重后执行动作，生成同一轮工单包和每节点 `sp_<IP>` 资料。当前快照中 99 条定义对应 98 个不同动作键；这个数字与落地文件数无关。单个节点目录没有按模块拆出的三个子目录。 |
| 一次 `create -m other,performance` | 两份 SPC 共有部分动作。`/sf/cfg/*` 的过滤定义在本快照中不同，先加载的定义获用。模块顺序也应随任务参数保留。 |
| 同一工单先后执行多次 `create`，每次模块不同 | 日志服务器保留多份包，ticket-sync 将其合并成最终树；同路径以较新包为准，根部同名采集清单也受覆盖。需要从任务参数、`.sync-meta.json` 和原包区分各次采集。 |

同次选择多个模块时，对拷贝路径、命令和脚本动作分别去重。不同 SPC 中同名动作是否实际执行、是否成功，以及文件是否覆盖故障时间，应逐项核对。模块组合与顺序从原任务参数取得，最终文件名和单份根部清单不能反推完整模块序列。

## 参数对覆盖的影响

| 参数 | 对证据覆盖的解释 |
|---|---|
| `-m` | 可用英文逗号选择多个 SPC；保存原始顺序，逐模块确认动作集合。缺文件时再核对相关动作是否实际执行及收集结果。 |
| `-d` | 提供收集日期范围；此快照的最大跨度为 30 天。日期占位符和部分过滤规则随之展开，静态配置或目录不等于整个日期范围均有内容。 |
| `-i` | 限定目标主机，缺省为当前主机，`all` 面向可选在线主机；未选节点的日志缺席不能用于排除故障。 |
| `-v` | 当前源码会校验给出的 VMID，但特殊参数只在模块名包含 `log_qemu` 时生成，而当前可用 `-m` 枚举不含此项。应以实际清单核对 VMID 覆盖。 |
| `-p` | 额外目录或文件收进 `extra_tar.tar.gz`，解压后的成员仍需核对实际路径与格式。 |
| `-u` | 选择收集后的远程交付路径；它不改变已执行的 SPC 内容。 |

## DSH 的读取顺序

1. 用工单绑定确认 HCI 根是 `hci/`，还是升级前的平铺目录。节点始终从实际存在的 `sp_<IP>/` 识别；同级 Windows/Linux 虚机相关目录属于另行提供的材料。
2. 将一次任务的 `-m` 拆成有顺序的模块列表，逐项核对各专项应提供的动作。可先调用 `support_collect_manifest` 有界汇总 `log_list.json` 中各节点 `copy`、`command`、`script` 的成功和缺失数；顶层统计字段不是节点。摘要只用于导航，关键失败须回读 `collect_record.txt` 及原始日志。结合 ticket-sync 的 `.sync-meta.json` 与任务参数核对采集范围。
3. 从[故障域路由](ROUTES.md)选一个当前问题需要的组件，再在目标节点、故障日期及归档成员中定向搜索与回读。SPC 定义中的候选路径存在性以现场清单为准；涉及卡慢盘、VS 踢盘、磁盘寿命/返修或盘卡固件时，按 [hci-disk-health-analyzer](skills/hci-disk-health-analyzer/SKILL.md) 选择模式并加载对应 reference。
4. 多次采集的同路径文件以发布树的当前版本读取。需要追溯早期批次的覆盖或冲突时，参考 `mergedArchives` 的归档身份及仍可取得的原包；最终树中的一份 `log_list.json` 不能代表所有批次。

VDI 侧资料来自人工汇集的客户端、VDC、Guest、SBC 等来源，按[双产线知识入口](../INDEX.md)另行盘点。HCI 采集模块不能说明 VDI 各端材料是否齐备。
