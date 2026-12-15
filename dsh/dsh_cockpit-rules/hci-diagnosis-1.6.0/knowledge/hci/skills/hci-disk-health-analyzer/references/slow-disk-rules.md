# 卡慢盘与 I/O 异常判定规则

本参考对应模式 A，来源为规则包根目录的 `diskchecker.py`、`get_log_info.py` 中与卡慢盘、VS 检测/踢盘、I/O 性能、kernel/QEMU、RAID 日志相关的业务规则。DSH 不执行脚本，以下阈值和模式用于在已收集日志中定向检索、回读和解释，最终以当前包原文为准。

## 1. 分析顺序

1. **固定对象和窗口**：节点、SN/VS 磁盘 ID、dev、控制器/槽位、故障时段。不要把采集快照时刻直接当故障时刻。
2. **判断是否真的发生 VS 检测或踢盘**：先读 VS 配置与日志、kernel 状态迁移，区分检测告警、临时踢盘、自动恢复、永久隔离和重复插拔。
3. **判断是否对业务造成影响**：核对内核 `Slow IO on the disk`、QEMU `io-error`、`QEMU_TIMEOUT`、`NFS_TIMEOUT_READ/WRITE`、VM 状态和同窗 iostat；确认影响范围是单 VM、多 VM、还是整个节点磁盘。
4. **评估 I/O 性能与负载**：用 `realtime_iostat.txt`、`LOG_iostat.txt`、`LOG_ioslow.txt`、`LOG_iostuck.txt` 判断是低 util 高延迟、util 饱和且有/无 IOPS，还是并发负载/重建导致的排队。
5. **检查盘体、链路、控制器和内核证据**：SMART、kernel、RAID alilog、PHY、smartpqi 与历史窗口交叉验证。
6. **区分产品机制和竞争解释**：检测灵敏度、内核 drop_cache、固件/驱动、控制器复位、SAS 链路、介质错误和容量瓶颈分别核实。

## 2. VS 磁盘状态与检测

### 2.1 `sf/cfg/vs/disk/*.json`

先按 `disk_sn`、`dev`、`disk`、`disk_location` 建立映射。重点字段：

- 基本状态：`status`、`fault`、`temporary_remove`、`disk_warning`、`warning_icon`。
- 风险扩展 `disk_warning_expand`：`slow_disk`、`lag_disk`、`command_timeout`、`IOerror`、`ecc_error_rate`、`end-to-end_error`、`erase_fail_count`、`hardware_ecc_recovered`、`raw_read_error_rate`、`seek_error_rate`、`multi_zone_error_rate`、`program_fail_count`、`udma_crc_error_count`、`never_recoverd`、`spof_disk_error`、`spof_disk_relation`。
- 性能/寿命辅助：`iops_ok`、`iops_value`、`life_ok`、`io_latency`、`io_throughput`、`wcache_life_warning`、`storage_type`、`sys_disk_type`。

解释边界：这些字段是 VS 在采集时或历史累积状态；值为 0 只代表此字段未见该风险，不代表 SMART、链路或内核没有异常。非 0 只说明 VS 侧风险标记，需要回到触发来源确认。即使 `status=NORMAL`、`fault=NONE`、`disk_warning=0`，`iops_ok=0` 以及偏低或异常的 `iops_value` 仍可与内核慢 I/O/iostat 对照；它是 VS 侧性能风险线索，不直接等于盘体故障。

### 2.2 `abnormal_diskstate.log` 与连续告警判定

典型行结构：

```text
[时间] [] <vs_fault> dev:<dev> <disk_id>  type:<类型>  svctm:<数值>  util:<数值>  medium_cnt:<数值>  alert_cnt:<数值>  [io_busy_cnt:<数值>]
```

脚本对每个 `dev` 读取滚动窗口中的 `alert_cnt`，当窗口内出现 10 个连续整数时，标记「触发 VS 卡慢盘检测告警」。规则要点：

- 判定依据是同一设备的 `alert_cnt` 序列，不是仅看某一行 `svctm` 或某一次 `util`。
- 如果实际行包含 `io_busy_cnt`，脚本会忽略该字段为 -1 的记录，再检查有效记录；如果字段不存在，则使用全部记录。
- 源脚本在命中后有关于“检测过于灵敏/误判”的注释但未实现进一步校验。因此连续告警是**产品检测事件**，还需要核对 `svctm/util/medium_cnt`、内核/RAID 证据和负载，不能直接当换盘结论。

### 2.3 `vs_diskchecker.log` 与 Brick 处置

可能位于 `sf/log/<DAY>/vs/scripts/vs_diskchecker.log`，也可能因版本使用别的目录或未采集。关键文本：

| 线索 | 解释 |
|---|---|
| `io stat disk io busy count 10, set disk (<磁盘标识>) to Error` | VS 因磁盘 IO busy 连续达到计数而将盘置为 Error；属于卡慢盘检测超时告警线索 |
| `hostchecker...handler_disk_offline / brick_dev_update ... recv msg data: {u'uuid': ..., u'dev': ...}`；较新版本有 `frozen vs_diskchecker.core.hostchecker` | Brick 上下线消息，记录 brick UUID 与当时 dev；必须按 UUID 分组映射 |
| `remove_disk` / `hot_plug` 下的 `start remove scsi dev`、`removed scsi dev done`、`start add scsi dev` | SCSI 层踢盘/恢复过程；出现 `start remove scsi dev` 视为 VS 有踢盘动作 |
| 旧版 `frozen vs_diskchecker.core.diskchecker` 的 `I will remove the disk. dev`、`set offline done`、`removed dev done`、`start add dev` | 旧版本踢盘/恢复日志；`I will remove the disk. dev` 视为 VS 有踢盘动作 |
| VDI/其他版本 `diskchecker.py:...:remove_disk/hot_plug ... start remove dev` | 同类踢盘动作候选 |

Brick 状态推断规则（来自源脚本）：

- 同一 brick UUID 多次上下线时，第一次出现的 dev 作为该 brick 的主故障候选；后续如果出现不同 dev，脚本把新的 dev 列为“重复尝试插拔磁盘列表”，不直接并入主故障盘。
- 捕获到的 brick 操作序列最后一项为 `disk_offline` 时，脚本归类“隔离磁盘/踢盘”；最后一项对应的操作名为空时（恢复/非 offline 更新）归类“自动恢复/踢盘恢复”。该分类依赖捕获到的日志序列，若日志被截断、缺失或包含多个 brick，需按时间和 UUID 人工核对，不能机械套用最后一行。

### 2.4 永久隔离与 VS 状态输出

- `sf/cfg/vs/never_recoverd_disks.json` 的 `disks[]` 包含 `disk_id` 和 `remove_time`；用磁盘配置把 `disk_id` 映射到 dev 和 SN，识别为永久隔离。若文件为 `{}` 或不存在，只能说明未观察到永久隔离记录。
- 在报告中分别写：是否检出、是否发生踢盘、是否自动恢复、是否永久隔离、是否影响业务。它们是不同判断，不能合并成“盘已损坏”。

## 3. 实时 I/O 性能阈值

### 3.1 指标来源与计算

来自 `sf/data/local/raidlog/realtime_iostat.txt`，按时间块和 `Device:` 表读取。先核对实时文件的覆盖时段与慢 I/O 事件时段：它通常只覆盖几分钟，若晚于事件，只能用 `LOG_iostat.txt` 回看事件时段，不能用事后正常均值反驳慢 I/O。脚本对每个设备聚合统计（均值等）并计算：

```text
IOPS = (rkB/s + wkB/s) / avgrq-sz
```

若 `avgrq-sz <= 0`，该点 IOPS 为 0。IOPS 是派生指标，报告应同时保留原始吞吐、平均请求大小、队列、时延和采样周期。

### 3.2 饱和度、IOPS 与瓶颈区间

仅当设备 `%util` 均值 **>= 95** 时，脚本启用以下 IOPS 低值/高值判断：

| 设备类型与协议 | 低 IOPS 判据 | 达到瓶颈区间 | 解释 |
|---|---:|---:|---|
| SATA HDD | 均值 < 50 | 均值 >= 120 | 低于低值提示盘性能不足；达到高值提示已触及 SATA HDD 瓶颈 |
| SAS HDD | 均值 < 80 | 均值 >= 250 | 同上，按 SAS HDD 档位 |
| SATA SSD | 均值 < 500 | 均值 >= 40000 | 同上，按 SATA SSD 档位 |
| SAS SSD | 均值 < 500 | 均值 >= 40000 | 同上，按 SAS SSD 档位 |
| NVMe SSD | 均值 < 5000 | 均值 >= 150000 | 同上，按 NVMe SSD 档位 |

注意：高 util 且 IOPS 高可能是正常高负载或达到设备上限，不等于盘坏；高 util 且 IOPS 很低才更值得怀疑盘体/链路性能退化。脚本没有覆盖所有 SSD/HDD 型号的性能规格，阈值只是当前规则的筛查边界。

### 3.3 时延判据

1. **平均 svctm 过高**：SSD 平均 `svctm >= 500 ms`；HDD 平均 `svctm >= 3000 ms`。命中时脚本提示“平均时延过高，硬盘性能存在不足”。需核对单位、采样窗口和负载。
2. **低 util 但高 await**：当 `%util` 均值 < 50 时，若平均 `r_await > 70 ms` 或平均 `w_await > 70 ms`，脚本提示读/写时延过高。这是更接近盘体/通路异常的线索，因为设备并不忙。
3. **逐样本比例**：在原始实时样本中，若同一盘满足 `%util < 50` 且 `r_await >= 70` 或 `w_await >= 70` 的样本数占该盘样本数的 **超过 1/3**，脚本提示该盘出现 1/3 读写时延过高。注意阈值在聚合均值判断是 >70，在逐样本判断是 >=70；采样点少时必须给出分母。

### 3.4 历史 iostat 与长尾日志

- `LOG_iostat.txt`：按时间块读取设备列，关注 `avgqu-sz`、`await`、`r_await`、`w_await`、`svctm`、`%util` 和吞吐；与健康窗口或健康盘对照。
- `LOG_ioslow.txt`：记录的是累计桶计数，不是某个瞬间的绝对延迟。按相同设备/操作类型对不同时间点做差，观察是否出现突发长尾或持续高延迟桶占比增加。计数回退时先分段。
- `LOG_iostuck.txt`：每设备 `count/timestamp` 快照。若 count 在窗口内增长或持续非零，并与 kernel/QEMU 超时同窗，作为 IO 卡死线索；单次静态值不足以判断根因。
- 补充的 `sf/log/vs/history_iostats/`、`history_iostats_ten/` 可用于单盘逐秒延迟趋势，但需先确认字段单位/时间基准后再与 iostat 对齐。

## 4. 内核与虚拟机影响

### 4.1 内核踢盘与回显状态

- 状态迁移：`scsi_device_set_state() [running]->[offline]`、`[offline]->[cancel]`、`[cancel]->[deleted]`、`[created]->[deleted]`。脚本按 HCTL/设备关联，统计开始离线、取消离线、开始踢盘和踢盘完成时间。
- 若从开始踢盘到踢盘完成超过 **3 秒**，脚本标记“踢盘时间过长”。脚本可同时计算离线耗时、踢盘耗时和总耗时。
- 「Waking error handler thread」后若同日志找不到 `fast handle=1 trigger`，脚本标记“单盘影响多盘=是”。这是源码启发式；还应检查是否实际是控制器、驱动或主机级错误同时影响多盘，不能只凭缺少一行就定论。

### 4.2 虚拟机观察到的 I/O 影响

来自 `sf/log/<DAY>/sfvt_qemu_<VMID>.log`：

- `vm runstate transition: 'io-error' -> 'running'` 或反向（`debug` 级别）：说明 VM 因 I/O 错误进入/离开错误状态；统计相邻切换的间隔和列表，不能把状态切换次数直接当物理盘故障次数。
- `QEMU_TIMEOUT: in the last 60 s, N io timeout happened, max timeout is X ms`：表示最近 60 秒 VM 侧 I/O 超时次数与最大耗时。脚本把毫秒除以 1000 转为秒。
- 影响阈值：脚本在汇总 VM I/O 影响时，若最大 I/O 超时（或状态切换间隔）达到 **15 秒**，标记“是否影响客户业务=是”。应保留具体 VMID、时间、次数、最大超时和原单位；不能从单个早于故障窗的 timeout 推出本次业务影响。
- `NFS_TIMEOUT_READ/WRITE: in the last 60 s, N timeout happened, max timeout is X ms` 等 NFS/存储路径超时是实际日志中常见的补充线索，与 QEMU 块 I/O 的 `QEMU_TIMEOUT` 不是同一计数器；按 VMID、时间和存储路径与内核 `Slow IO`、iostat 对照，不自动套用 15 秒阈值。
- QEMU 日志只证明虚拟化侧观察到的 I/O 异常，不能单独确定是后端物理盘、链路、RAID、网络存储或上层负载，需要向下关联到底层设备与时间线。

### 4.3 kernel 错误类别

在 `sf/log/<DAY>/kernel.log` 或 `sf/log/blackbox/<YYYYMMDD>/LOG_dmesg.txt` 按时间窗口检索：

| 模式/关键词 | 主要归因 | 判断边界 |
|---|---|---|
| `Slow IO on the disk <dev>, op read/write ..., result ..., time Xms, thresh 256ms` | 内核观测到超出阈值的单次慢 I/O，按设备/操作/时间窗聚合 | 直接证明慢 I/O 发生，不能单凭它区分盘体退化、链路、控制器或高负载；与事件窗 iostat、kernel、QEMU NFS/IO 超时和 SMART 对照，方括号附加统计原样保留不作猜测 |
| `Sense Key : Hardware Error`、`Sense:4/<code>/<qual>`、`Add. Sense: Head select fault` | 硬件/盘体故障候选 | 结合设备、时间、SMART/RAID；单个 sense 记录需核对上下文 |
| `Sense:3/<code>/<qual>`、`Sense Key : Medium Error`、`Sense:3/11/00`、`background medium scan detected medium error` | 介质错误候选 | 与后续读写失败、SMART 5/197/199、RAID 介质错误对照 |
| `Mechanical positioning error` | 机械定位异常（HDD） | 需要 HDD 型号/结构和同盘证据 |
| `Sense Key : Not Ready`、`Add. Sense: Logical unit not ready, cause not reportable` | Not Ready | 来源建议：仅 Not Ready 时先插拔观察；本技能只写建议，不执行操作。需排查链路/供电/盘体 |
| `Information unit iuCRC error detected` | 链路/背板/连接异常候选 | 来源提示更换链路或背板；需同链路多盘、PHY 计数与重插记录 |
| `Medium access timeout failure. Offlining disk!` | 介质访问超时导致离线 | 需结合 IO 延迟、盘体和控制器证据 |
| `wait_for_completion_io_timeout`、`abort scheduled request=..., rq_timeout=..., timeout=...` | I/O 卡死/超时 | 关注设备、持续时间和是否影响上层 VM |
| `Power-on or device reset occurred` | 磁盘重置 | 若同时有 RAID `Command timeout on PD`，来源可归类为 RAID 超时重置硬盘；否则需区分电源/链路/控制器 |
| `nvme ... Device not ready; aborting initialisation`、`nvme ... Removing after probe failure status: -19` | NVMe 初始化失败/移除 | 结合 NVMe smart-log、PCIe 错误和链路/供电 |
| `nvme ... PCIe Bus Error: severity=..., type=...` | NVMe PCIe 链路/硬件错误 | 需要区分 Corrected/Uncorrected、BDF、是否影响目标盘 |
| `megaraid_sas ... FW in FAULT state`、`Fatal firmware error`、`Controller encountered a fatal error and was reset`、`aacraid: Host adapter reset request. SCSI hang`、`OCR is requested due to IO timeout`、`attempting host reset`、`resetting fusion adapter scsi`、`sending diag reset` | RAID 控制器/固件故障或重置 | 不能直接当盘体故障；结合固件、控制器型号和 RAID alilog |
| `smartpqi ... resetting scsi ... due to cmd`、`reset of scsi ...: SUCCESS`、`waiting ... seconds for LUN reset to complete` | 控制器/设备重置 | 区分正常恢复与导致 VM 卡顿的持续重置 |

### 4.4 drop_cache 与 VS 踢盘时间关系

源脚本包含一个启发式判断：

- 在非 EDS 产品线上，如果 kernel 中存在 `drop_caches`，并且它出现在当天 **00:00:00 至 00:30:00 内**、VS 踢盘日志在其后 **60 秒内**出现，脚本提示“内核 drop_cache 引起卡慢问题，请获取最新版本集合补丁包或联系技术支持”。
- 另一分支对 VS 踢盘告警与 drop_cache 的 begin/配对做时间比较；源码存在索引和比较细节，实际分析应以可回读的时间线为准。

使用限制：这是版本/时间条件很窄的内核行为线索，不能在缺少时间对应、产品线或版本证据时直接归因；发现符合时要同时说明哪些时间点对齐、是否存在其他盘体/RAID 异常。

## 5. RAID 控制器与链路证据

来源为 `collect_raid_info_*.log` 的 `RAID卡alilog`、PD/VD 信息、PHY 误码和 smartpqi 目录。脚本先获取控制器时间/故障时间，过滤接近故障窗口的 RAID 事件；本技能要求先校准控制器时间与系统时间。

实际包中若控制器以 HBA/mpt3sas 模式工作，`sas3ircu`/`storcli64`/PD 列表或 alilog 可能为空，文件尾部还可能附有 `GLUSTERFS LATENCY:`、`GLUSTER TIER LATENCY:` 的日志摘录；前者是 RAID 日志覆盖缺口，后者只能作为存储/分层延迟补充线索，不能冒充 RAID alilog。即使 `raidstat` 显示 controller ok、各 device ok，也仍需逐项说明实际取得的 PD/介质/链路证据范围。

### 5.1 盘体/PD/介质类

| RAID 日志特征 | 源脚本判断倾向 | 备注 |
|---|---|---|
| `Command timeout on PD` | RAID 认为硬盘超时 | 与 kernel/VM 超时同窗验证 |
| `Removed: PD` | RAID 卡移除硬盘 | 确认是否人工/热插拔或自动移除 |
| `PD ... reset (Type 03)` | 硬盘重置 | 与 kernel reset、链路错误一起看 |
| `FATAL:Uncorrectable medium error logged for VD ... (on PD ...)` | 不可修复介质错误，技术返修候选 | 由 VD/PD 映射到 SN/槽位 |
| `FATAL:Bad block table on VD ... is full` | 坏块表满，更换报错盘候选 | 需确认报错 PD 与盘映射 |
| `FATAL:Unable to access device PD` | 硬盘不可访问，技术返修候选 | 先排除控制器/线缆整体故障 |
| `WARNING:Predictive failure: PD` | 预失效判断 | 返修候选，结合 SMART |
| `Unexpected sense: PD ... Sense: 70 00 04` | 硬盘故障候选 | 用 [sensekey-reference.md](sensekey-reference.md) 核对具体 sense |
| `Unexpected sense: [2-6]/..., CDB: ..., Sense: ...` | 硬盘故障候选 | 需解码 sense 并回读上下文 |
| `MedErr is for: cmdId=...` | 硬盘介质错误 | 核对对应 PD/CDB 和时间 |

### 5.2 控制器、缓存、供电、温度与固件类

| RAID 日志特征 | 源脚本判断/建议倾向 |
|---|---|
| `Controller temperature threshold exceeded`、`Battery temperature is high`、`Enclosure ... temperature sensor ... above error threshold`、`Battery charging was suspended due to high battery temperature`、`Cannot communicate with iButton, possible extreme temps` | 控制器/电池/背板温度过高，检查风扇散热 |
| `Invalid memory configuration detected`、`Multibit ECC errors were detected on the RAID controller`、`Single ECC error at ...`、`Single-bit ECC error`、`L2/L3 Cache error was detected` | RAID 内存/缓存错误，更换或检修控制器候选 |
| `pciErrorInt: iopIntStatus`、`IO processor has a fault`、`pmu ...`、`BLBU...` | RAID 卡异常、IO 处理器故障、供电模块或超级电容故障；需结合型号与原文 |
| `DEAD:Fatal firmware error:`、`FATAL:Unable to access...`、`Controller booted to safe mode due to critical errors`、`faultcode ...`、`Assertion failure`、`ASSERT...` | 控制器/固件严重错误或断言，按具体错误分析；可查固件升级或硬件更换 |
| `Online Controller Reset`、`online reset - wait for Reset to occur` | 控制器 OCR/online reset，升级固件或换卡候选 |
| `CRITICAL:Enclosure ... is unstable`、`CRITICAL:Enclosure ... hardware error` | 背板不可用/硬件错误候选，排查背板和连接 |
| `Info:SAS wide port ... lost link on PHY`、`Phy Error Counters` 中 `Invld_Dwrd_Cnt`、`Dis_Prt_Err_Cnt`、`Ls_Dwrd_Syn_Cnt`、`Phy_Rst_Prbl_Cnt` 非 0 | SAS 链路误码/掉链线索；需看同链路多盘和 PHY 时间 |
| `CRITICAL:Enclosure ...` 及 controller fault 同时存在 | 优先区分背板/控制器共享故障，避免误判单盘 |
| SMARTPQI `Support/Storlib/arcconfig.xml` 中设备计数器的 `mediumErrorCount`、`mediaFailures`、`predictiveFailures`、`hardwareErrors`、`hardReadErrors`、`hardWriteErrors`、`scsiBusFaults`、`linkFailureCount`、`senseKey4Count` 非 0 | 标记对应盘的硬件/介质/链路风险；`Support/Firmware/Controller_n_Config.txt` 的 Green Backup 硬件错误可提示 RAID 硬件故障 |
| smartpqi 事件日志中同一物理端口出现多种 `Expander Link Down/Up` 事件且异常物理端口数超过 1 个，或 `Controller_n_Log.txt` 中 `ALERT: Invalid SCSI command` | 链路稳定性或固件/驱动兼容性检查线索；需区分正常链路事件与故障时窗 |

### 5.3 Linux 控制器复位与无效指令

- 内核中 `megaraid_sas`、`mpt3sas`、`smartpqi`、`aacraid` 的 reset/abort/hang 需结合同窗 VM 和 RAID 日志判断，不能把内核打印的“控制器重置”直接当某块盘坏。
- 脚本对 RAID alilog 中的 `WARNING:Command timeout on PD`、PD reset、`Info:State change on PD`、`Controller requests a host bus rescan` 等按时间窗口收集，作为 RAID 异常时间线。
- `check_fakecmd` 识别的无效/异常命令（如 DCDB、异常 smartctl/sdparm/hdparm/sgdefects CDB、Seagate sgdfects 等）用于识别版本/驱动兼容性问题。源脚本在 HCI 版本包含 `6.10.0`、包含 `EDS5` 且含 `R`，或包含 `EDS5.0.2`、`EDS5.0.3`、`EDS5.2`、`EDS3.0.9.136 R3` 时跳过相应检查；这些分支必须回读当前版本与原文，不能直接当盘故障。
- `check_trim`：RAID `PD ... reset` 前后 1 秒内出现 `CDB 42 00 00 00 00 00 00 00 18 00` 且盘为 SAMSUNG 时，源脚本标记“硬盘触发三星 Trim 问题”，建议联系支持评估关闭 Trim。这是非常具体的组合启发式，需人工核对机型、固件和时序。

## 6. 竞争解释与收口

在给出“卡慢盘”根因前，至少核查以下分支：

| 假设 | 支持证据 | 反证/未决条件 |
|---|---|---|
| 盘体介质/读错误退化 | 同 SN 的 SMART 5/197/199 增长、内核/RAID medium error、低 util 高延迟、同一盘重复超时 | SMART 正常不排除突发行星故障；单次内核行不足以定论 |
| 盘体性能不足/寿命接近耗尽 | 异常时延 + 温/寿命/错误计数、低 util 高 await、旧盘高上电时长 | 先检查是否压力型延迟；寿命规则不能解释所有 I/O 峰值 |
| SAS/SATA/NVMe 链路或背板 | iuCRC、PHY counter、SMARTPQI linkFailure、同链路多盘共享症状、重插/恢复记录 | 单盘 timeout 不能证明链路必坏；还要排除控制器/驱动 |
| RAID 控制器/固件 | controller reset/OCR/assert/fatal、ECC/cache/PMU/BLBU、raise firmware risk | 不能因为控制器报错就忽略同时存在的盘体介质错误 |
| 压力/负载/任务 | 高 IOPS/吞吐、队列高、备份/重建/迁移同窗、healthy window 对照、同窗 CPU/iowait | 只有相关任务存在并不能证明因果；要验证资源共同依赖和时序 |
| VS 检测误判/阈值与版本行为 | 连续 alert_cnt 的模式、负载窗口、是否有实际命令超时或 VM 影响、是否存在同款已知行为 | 没有 kick/影响不等于盘绝对健康；需要 SMART/kernel/RAID 共同判断 |
| kernel drop_cache/缓存行为 | 午夜 30 分钟内 drop_caches、1 分钟内 VS 踢盘、版本/补丁条件、排除 EDS | 时间不匹配或版本不适用时不能归因；不能忽略同窗盘体证据 |

输出时把“已确认观察”“产品检测/隔离事实”“支持但未确认的上游机制”“缺口”和“处置建议”分栏表述。**不要从卡慢盘告警直接生成换盘指令；需要返修时按现有外部返修流程或人工确认。**

