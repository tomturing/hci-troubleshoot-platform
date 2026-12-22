# HCI 日志参考目录

本页是“参考书目录”，用于从逻辑资料定位当前支持包中的候选文件。它不是逐文件清单，不保存客户现场的文件数量、大小、主机、日期或时间范围。

## 阅读方法

1. 路径默认相对于 `<NODE_ROOT>`，HCI 采集元数据会显式标记 `<HCI_ROOT>`；两种入口见[采集专项与解包目录](COLLECTION_MODULES.md)。
2. `路径模式` 是候选，不保证每个版本、节点或采集包都存在。
3. 先由 [ROUTES.md](ROUTES.md) 选章节，再在当前包做有限路径确认。
4. 日期目录、组件目录和滚动文件可能并存，时间处理见 [TIME_RANGES.md](TIME_RANGES.md)。
5. 发现新路径时先记录为当前案件事实；只有跨版本验证后才能升级为稳定知识。

## 第 1 章：案件和节点元数据

| 路径模式 | 内容 | 用途 | 读取建议 |
|---|---|---|---|
| `<HCI_ROOT>/_members` | 节点、成员或采集对象信息 | 建立节点候选和角色关系 | 小文件可读正文；字段按实际格式解释 |
| `<HCI_ROOT>/cfgmaster_ini`、节点内 `cfs/cfgmaster.ini` | 配置主节点线索 | 定位控制面相关节点 | 与成员、仲裁日志交叉验证 |
| `<HCI_ROOT>/collect_record.txt` | 采集动作的成功/失败记录 | 判断资料是否采集成功 | 按目标路径或命令检索；不从此文件反推完整 `-m` 参数 |
| `<HCI_ROOT>/log_list.json` | 每节点 `copy/command/script` 的项目、结果与清单 | 辅助判断收录范围 | 多包合并后可能为较新包的版本，不当作所有批次清单 |
| `<HCI_ROOT>/.sync-meta.json` | ticket-sync 发布与合并的归档身份 | 确认同步批次 | 记录包身份，不提供逐文件模块归属 |
| `<NODE_BUNDLE>` | 单节点解压资料 | 保留证据来源节点 | 多节点案件不得先合并再分析 |

## 第 2 章：`cfs/` 集群配置与业务对象

| 路径模式 | 内容 | 关键字段/对象 | 主要用途 |
|---|---|---|---|
| `cfs/.members`、`cfs/cfgmaster.ini` | 成员、仲裁和配置主节点 | node、IP、HostID、quorum/master | 集群、配置同步、节点映射 |
| `cfs/.vmlist` | VM 清单（部分版本） | VMID、名称、节点 | 生成 VM 候选 |
| `sf/etc/.vmlist` | VM 清单路径变体 | VMID、名称、节点 | 与 `cfs/.vmlist` 二选一或并存 |
| `cfs/vmstatus.json` | VM 采集时状态 | VMID、状态、节点 | 状态不一致、节点归属 |
| `cfs/nodes/*/qemu-server/*.conf` | VM 定义 | VMID、CPU、内存、磁盘、网卡、存储 ID | 生命周期、存储、网络关联 |
| `cfs/storage.cfg`、`cfs/disk.info` | 存储和磁盘定义 | storage/volume/device ID | 存储、卷、多路径 |
| `cfs/drs.conf`、`cfs/sched_policy/` | 调度策略与约束 | 策略、节点、资源 | 迁移、HA、DRS |
| `cfs/vs/hosts_network_info.json` | 主机网络信息 | 节点、接口、IP、网络 | 管理网和虚拟网络 |
| `cfs/backup/`、`cfs/backup.json`、`cfs/sys_backup/` | 备份策略和状态 | 策略、VMID、目标、周期 | 备份、快照、归档 |
| `cfs/alert.conf`、`cfs/alert/` | 告警阈值、屏蔽和通知配置 | 类型、阈值、通知目标 | 解释告警策略，不代表告警历史 |
| `cfs/priv/`、`cfs/certs/`、用户权限配置 | 密钥、证书、用户、ACL | 敏感 | 仅验证存在性/配置项，遵循脱敏要求 |

## 第 3 章：`sf/log/` 平台活动日志

平台日志常见两类布局：

- 日期目录：`sf/log/<DAY>/<file>`；
- 组件目录：`sf/log/<component>/<active-or-rotated-file>`。

| 日志族/模式 | 内容 | 常用关联字段 | 注意事项 |
|---|---|---|---|
| `vm-manager-api.log*` | VM 生命周期、快照、迁移编排 | VMID、UPID、trace、HostID | 先确认所在节点和故障窗口 |
| `sfvt_vtp_vm_control.log*` | VM 控制请求和返回 | VMID、request/reply、error | 与 vm-manager、QEMU 同窗关联 |
| `sfvt_qemu_<VMID>.log*` | VM 专属 QEMU 行为 | VMID、disk、net、QMP、exit | 文件可能位于日期目录或归档 |
| `vt/ha.log*`、`vt/scheduler.log*` | HA、调度、资源决策 | VMID、源/目标节点、constraint | 同时检查控制节点及执行节点 |
| `volumeapi.log*`、`volume-worker-*.log*` | 卷和副本编排 | storage/volume ID、VMID、trace | 文件名可能带 `sfvt_` 前缀 |
| `vmdisk*.log*` | 虚拟磁盘服务 | disk/volume ID、路径、VMID | 只使用当前包实际存在的文件名 |
| `pmxcfs.log*`、`cfgdbd.log*` | 配置文件系统和配置数据库 | node、master、sync、quorum | 路径可能跨不同日期目录 |
| `zookeeper/`、`mysqld.log*` | 协调和控制面数据库 | connection、election、lock | 数据库错误需与调用方交叉验证 |
| `networkd.log*`、`dataplane.log*` | 网络配置和转发面 | interface、IP、MAC、trace | 与 VN/SDN 和命令快照关联 |
| `kernel.log*`、`mcelog.log*` | 内核与机器检查异常 | 时间、设备、BDF、MCE/EDAC | 时区和设备标识必须校准 |
| `boot.log`、服务启动日志 | 系统或服务启动 | service、PID、status | 识别重启和启动失败 |

## 第 4 章：告警和界面事件

| 路径模式 | 内容 | 关键字段 | 读取建议 |
|---|---|---|---|
| `sf/log/log_new.db` | 告警/事件 SQLite 路径变体 | 以实际 schema 为准 | 只读、限定字段和条件 |
| `sf/data/local/log_new.db` | 同类数据库另一已知路径 | 同上 | 不假设两条路径同时存在 |
| `*vtpalertd*.log*` | 告警检测和生成 | time、type、object、log_id | 数据库无记录时查生成链 |
| `*vtplogd*.log*` | 告警解析、翻译和入库 | log_id、type、DB error | 与数据库记录对应 |
| `alert-pushd.log*` | 告警推送 | logID、trace、channel、result | 用于外部通知问题 |
| `tmp/.alert.*` | 当前检测状态快照 | 设备/VM/指标 | 不作为历史告警清单 |

详细候选交互见 [ALERTS.md](ALERTS.md)。

## 第 5 章：`sf/log/vn/`、`sf/log/sdn/` 与网络黑盒

| 路径模式 | 内容 | 关键字段 | 用途 |
|---|---|---|---|
| `sf/log/<DAY>/vn/` 或其他 `vn/` | 虚拟网络控制日志 | VMID、IP、MAC、trace、VLAN/VXLAN | 虚拟网络配置和控制 |
| `sf/log/sdn/networkd.out` | 网络配置服务 | interface、route、link | 地址、路由、链路问题 |
| `sf/log/sdn/dataplane.out` | 数据转发面 | flow、port、drop | 丢包和转发异常 |
| `sf/log/sdn/dhcpd.out`、`dhcp6d.out` | DHCP 服务 | MAC、IP、lease | 地址分配 |
| `sf/log/sdn/dnsd.out` | DNS 服务 | query、name、result | 解析问题 |
| `sf/log/sdn/tunneld.out`、`mrouted.out` | 隧道和组播 | tunnel、peer、route | 隧道/组播故障 |
| `sf/log/sdn/cfgdbd.out`、`locald.out`、`appinitd.out`、`monitord.out` | SDN 配置、节点服务和监控 | node、config、service | SDN 控制链 |
| `sf/log/vn-blackbox/<DATE>/` 或归档 | 网络故障快照 | 时间、接口、流量、错误 | 只读命中日期和指标 |

## 第 6 章：Web、API 与容器服务

| 路径模式 | 内容 | 关键字段 | 读取建议 |
|---|---|---|---|
| `sf/log/apache2/access.log*`、`api_access*` | HTTP 访问 | time、URI、status、client、trace | 先按时间/URI/status 过滤并脱敏 |
| `sf/log/apache2/error.log*` | Web 入口错误 | time、module、error | 与 access 同时间关联 |
| `sf/log/sf-openapi/app.log*` | 管理 API | trace、URI、backend、exception | 串联 Web 与后端组件 |
| `sf/log/sangfor_waf/` | WAF 配置、错误和明细 | URI、rule、action、client | 注意请求内容敏感性 |
| `sf/log/containerd/` | 容器运行时与 snapshotter | container、image、mount、error | 文件可能按日期后缀轮转 |
| `sf/log/kubelet/` | Pod 生命周期和节点管理 | pod、container、volume、probe | 与 containerd、业务服务关联 |
| `sf/log/host-agentd/` | 节点代理 | node、service、request | 常见 `app.log` 及日期轮转 `.gz` |
| `sf/etc/runtime-pods-config/` | Pod/运行时配置 | pod、image、mount | 配置事实，不代表运行成功 |

## 第 7 章：任务、备份和维护

| 路径模式 | 内容 | 关键字段 | 读取建议 |
|---|---|---|---|
| `sf/log/vtp/tasks/` | 后台任务详情 | UPID、VMID、node、status | 先按 UPID 定位单个任务 |
| `sfvt_qemu-backup*.log*` | QEMU 备份执行 | VMID、snapshot、target、error | 与 task、vm-manager、volume 关联 |
| vm-manager/volume 日志 | 编排和卷操作 | trace、VMID、volume ID | 同一时间窗口交叉验证 |
| `cfs/backup*`、`cfs/sys_backup/` | 策略与系统备份配置 | policy、target、schedule | 区分配置与执行结果 |

## 第 8 章：`cmd-output/` 现场命令快照

文件名由采集器命令转义生成，不能假设完全固定。优先按命令语义匹配。

| 文件名关键词 | 内容 | 用途 |
|---|---|---|
| `uptime`、`top`、`free`、`meminfo`、`cpuinfo` | 负载、CPU、内存快照 | 性能和资源判断 |
| `multipath`、`lsblk`、`lsscsi`、`mount`、`df` | 磁盘、多路径和文件系统 | 存储路径和容量 |
| `ipmitool_sel`、`sensor` | BMC 事件和传感器 | 硬件告警；先校准 BMC 时间 |
| `lspci`、`dmidecode`、`gpu`、`nvidia` | PCI、内存、服务器和 GPU | 设备识别和硬件配置 |
| `ip_addr`、`ip_route`、`ethtool`、`bridge`、`ovs` | 接口、路由、链路和虚拟交换 | 网络现状 |
| `dmesg`、`uname`、`lsmod` | 内核、版本和模块 | 驱动、启动、硬件错误 |
| `ps`、`systemctl`、服务状态 | 进程和服务快照 | 服务是否运行；采集时刻事实 |
| `*.sql` | 数据库导出 | 先检索表/对象，禁止整份加载 |

多专项实包还出现 `cmd-output/log_vs_*/`、`cmd-output/log_network_*/` 和 `cmd-output/log_slow_disk_*/`。这些是脚本输出的候选目录，属于单包样本导航；具体内容、嵌套层级和读取权限须在当前包确认。慢盘/VS 专项的嵌套目录可能包含配置、blackbox、raidlog、SMART 历史等，见下方“磁盘、VS 与 RAID 专项资料”及 [磁盘健康证据地图](skills/hci-disk-health-analyzer/references/log-evidence-map.md)。

## 第 9 章：blackbox、kdump、dump 与历史资料

| 路径模式 | 内容 | 用途 | 限制 |
|---|---|---|---|
| `sf/log/blackbox/<YYYYMMDD>/` | 系统/产品故障快照 | 性能、资源和历史回溯 | 只读取目标日期和指标 |
| `sf/log/blackbox/<YYYYMMDD>.tar.gz` | 压缩历史快照 | 同上 | 先列成员 |
| `sf/log/vn-blackbox/` | 虚拟网络快照 | 网络丢包、接口和流量 | 需与业务网络日志关联 |
| `sf/log/kdump/` | 内核崩溃资料 | panic/崩溃回溯 | 先核对崩溃时间是否相关 |
| `pstore/`、`dump/` | 持久化内核/用户态转储 | 崩溃分析 | 可能未采集；二进制不直接加载 |
| `sf/log/<DAY>.tar.zst` | 日期日志归档 | 补充滚动前历史 | 先列成员、定向提取 |

## 第 10 章：`tmp/` 临时状态

| 路径模式 | 内容 | 用途 | 限制 |
|---|---|---|---|
| `tmp/drs/` | 调度输入、建议或状态 | DRS/迁移决策 | 采集时快照 |
| `tmp/.alert.*` | 告警检测状态 | 硬件、磁盘、网络、VM 候选线索 | 不代表历史告警 |
| 其他 `tmp/` 文件 | 组件临时状态 | 辅助验证 | 生命周期短，语义必须由正文确认 |

## 第 11 章：磁盘、VS 与 RAID 专项资料

以下路径常位于节点根目录，也可能整体位于 `cmd-output/log_slow_disk_<IP>_<YYYYMMDD>/` 或 `cmd-output/log_vs_<IP>_<起止日期>/` 之下。卡慢盘或磁盘寿命问题先读 [hci-disk-health-analyzer](skills/hci-disk-health-analyzer/SKILL.md)，再按模式读取 references。

| 路径模式 | 内容 | 关键字段 | 用途与限制 |
|---|---|---|---|
| `sf/cfg/vs/disk/*.json`、`sf/cfg/vs/never_recoverd_disks.json` | VS 磁盘配置与永久隔离清单 | `dev`、`disk_sn`、`disk`、`disk_location`、`status`、`fault`、`disk_warning_expand`、`remove_time` | SN/dev/隔离状态；快照值不替代 SMART/kick 日志 |
| `sf/log/<DAY>/vs/scripts/abnormal_diskstate.log`；`sf/log/vs/vs_fault/abnormal_diskstate.log` | VS 卡慢检测时延采样 | dev、类型、`svctm`、`util`、`medium_cnt`、`alert_cnt`、可选 `io_busy_cnt` | 连续 10 个 alert_cnt 等检测规则；是检测输入，不是寿命 |
| `sf/log/<DAY>/vs/scripts/vs_diskchecker.log` | VS 踢盘、恢复、brick 上下线、IO busy 告警 | brick UUID、dev、`disk_offline`、`remove_disk/hot_plug`、`io busy count 10` | 仅部分包采集到；缺失是覆盖缺口，不能推成未发生 |
| `sf/data/local/raidlog/collect_raid_info_*.log`、`collect_eds_raid_info_*.log` | RAID/控制器/PD/VD/固件/驱动、smartctl、alilog、PHY 误码、NVMe log | `Controller Time`、`System Time`、`Media Error Count`、Sense、PD/VD、固件、链路误码 | 盘体与 RAID 主证据；多 RAID 卡按 Adapter 区分，比较前校准时间 |
| `sf/data/local/raidlog/realtime_iostat.txt` | 实时 IOPS/吞吐/时延/%util | r/s、w/s、rkB/s、wkB/s、avgrq-sz、r_await、w_await、svctm、%util | 慢盘/瓶颈阈值与短窗限制；见 [PERFORMANCE.md](PERFORMANCE.md) |
| `sf/data/local/raidlog/smartctl_info/<YYYYMMDD>/LOG_vs_smartctl.txt` | 每日 SMART 历史 | Device Model、SN、Firmware、SMART 属性 5/197/199、错误/自检 | 用 SN 比较历史增长；实际日期可能不连续 |
| `sf/data/local/raidlog/vmlist.json`、`sel.log`、`sf/data/local/hardware_info.json` | VM 清单、硬件事件、RAID 硬件信息回退 | vm_name、事件、RAID 卡型号/固件/驱动字段 | 辅助/替代来源，需标明取值途径与限制 |
| `sf/data/local/raidlog/Support/`（smartpqi） | `Storlib/arcconfig.xml`、`Firmware/Controller_n_*`、事件日志 | 盘计数器、Green Backup、Expander 事件、Invalid SCSI command | 补充盘/链路/控制器风险；按实际存在读取 |
| `sf/log/blackbox/<YYYYMMDD>/LOG_vs_smartctl.txt`、`LOG_iostat.txt`、`LOG_ioslow.txt`、`LOG_iostuck.txt`、`LOG_dmesg.txt` | 历史 SMART、iostat、累计 I/O 延迟桶、卡住计数、kernel 快照 | SMART 属性、svctm/r_await/w_await/%util、count/timestamp、Sense/Medium Error | 累计量先差分；平均与尾部分别解释；与 kernel/RAID 同窗对照 |
| `sf/log/vs/history_iostats*/`、`sf/log/vs/adeploy/ssd_info.json`、`sf/log/vs/ssd_life/`、`sf/log/vs/disk_bad_sector_scan/result/`、`sf/log/vs/disk_bad_sector_predict/` | VS 补充运行期产物：逐时延、SSD 状态/预测、坏块扫描与预测 | read/write latency、lifeper、percentage/寿命预测、badblock_num、brick_results、scan_status | 实包可见的补充线索；先核对字段单位、时间与完成状态，不替代 SMART/RAID 原始输出 |

## 格式与读取策略

导入/还原链路的补充候选：`sfvt_apache2.log*` 中的上传记录和源文件名，`vt/sfvt_vtpdaemon.log*` 中的 `Restore`、`VMA_Operate`、`vm_import`、`copy_file_to_ip`。它们来自历史会话导航线索，不保证每个版本存在；先在当前包核实，使用方法见 [IMPORT_RESTORE.md](IMPORT_RESTORE.md)。

| 格式 | 首次读取 | 后续检索 |
|---|---|---|
| 小型文本/JSON/配置 | 读取正文确认 schema 和用途 | 按对象字段精确匹配 |
| 大型文本 | 先取大小、首尾时间和少量样本 | 按时间＋对象＋错误特征检索上下文 |
| `.gz` | 查看文件名并流式抽样 | 定向流式搜索，不批量解压 |
| `.tar.gz`/`.tar.zst` | 先列成员 | 只提取目标成员到临时目录 |
| SQLite | 只读查看表和字段 | 限定时间、对象、列和返回行数 |
| SQL 导出 | 先找表结构/目标 ID | 仅截取相关语句附近内容 |
| JSON | 先确认顶层结构 | 使用键/对象 ID 过滤，不整份加入上下文 |
| core/二进制 | 仅记录元数据 | 使用专用工具；不直接作为文本读取 |

## 可信度标记

- `产品规则`：由稳定产品设计或正式资料确认。
- `跨包样本`：在不同结构的多个支持包中验证。
- `单包样本`：只在一类支持包中验证，可能存在版本限制。
- `路径推断`：仅由名称或邻近结构推断，只能导航，不能形成事实结论。

当前目录中的具体路径多数属于跨包样本或单包样本。诊断输出必须引用当前案件的实际文件，而不能只引用本目录说明。

