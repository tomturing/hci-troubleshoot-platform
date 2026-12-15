# 磁盘日志证据地图

本参考用于把卡慢盘和磁盘寿命规则映射到 HCI 收集包的实际文件。默认路径相对节点根目录；在慢盘/VS 专项中，这些相对路径可能整体位于 `cmd-output/log_slow_disk_<IP>_<YYYYMMDD>/` 或 `cmd-output/log_vs_<IP>_<起止日期>/` 之下。先盘点，再读取。

## 1. 证据入口与读取顺序

1. 通过 support_bundle_map / support_inventory 找 `<CASE_ROOT>/hci/sp_<IP>/` 或升级前 `<CASE_ROOT>/sp_<IP>/`。
2. 在节点目录下匹配 `cmd-output/log_slow_disk_*/`、`cmd-output/log_vs_*/` 以及直接存在的 `sf/`、`cfs/` 子树。实际文件可能只出现在其中一个位置。
3. 确认故障窗口和对象，再对目标文件做有界 support_search；最终结论用 support_read 回读原文。
4. 文件名、目录名只是导航；不要用存在性代替成功或正常。

## 2. 脚本直接依赖的核心证据

| 候选相对路径 | 内容与关键字段 | 主要用途 | 注意事项 |
|---|---|---|---|
| `sf/cfg/vs/disk/*.json` | VS 磁盘配置：`dev`、`disk_sn`、`disk`、`disk_location`、`disk_model/disk_name`、`disk_type`、`storage_type`、`sys_disk_type`、`status`、`fault`、`disk_warning`、`disk_warning_expand`、`iops_ok/iops_value`、`life_ok`、`io_latency`、`temporary_remove` | SN↔dev↔VS ID 映射、VS 告警/隔离/容量风险 | 字段是采集时状态；`disk_warning_expand` 的 `slow_disk`、`lag_disk`、`command_timeout`、`IOerror` 等是 VS 风险线索，不自动等于已返修 |
| `sf/cfg/vs/never_recoverd_disks.json` | `disks[]` 的 `disk_id`、`remove_time`；结合磁盘配置得到 dev 与 SN | 判断 VS 永久隔离 | 空 `{}` 只说明该快照无永久隔离记录，不能排除临时踢盘或历史踢盘 |
| `sf/log/<DAY>/vs/scripts/abnormal_diskstate.log`；样本也见 `sf/log/vs/vs_fault/abnormal_diskstate.log` | 每行包含时间、dev、类型、`svctm`、`util`、`medium_cnt`、`alert_cnt`，部分版本有 `io_busy_cnt` | VS 卡慢盘检测输入、时延分布、10 次连续告警判断 | 是检测采样而不是硬件寿命；不同版本目录不同，需确认当前文件 |
| `sf/log/<DAY>/vs/scripts/vs_diskchecker.log` | Brick 上下线、`disk_offline`、`io stat disk io busy count 10, set disk (...) to Error`、remove/hot_plug、旧版本 `removed dev done` 等 | 判断 VS 是否检测、踢盘、自动恢复、重复插拔 | 不是每个包都采集到；缺失必须记为覆盖缺口，不能推成没发生 |
| `sf/log/<DAY>/kernel.log`；若 kernel 缺失可看 `sf/log/blackbox/<YYYYMMDD>/LOG_dmesg.txt` | `Slow IO on the disk <dev>, op ..., result ..., time Xms, thresh 256ms, [...]`、`scsi_device_set_state`、`wait_for_completion_io_timeout`、`Medium Error`、`Sense`、`Power-on or device reset`、`iuCRC`、`fast handle=1 trigger` 等 | 内核慢 I/O 上报、磁盘错误、踢盘/恢复过程、盘体/链路/控制器归因 | `Slow IO` 是超过内核阈值的单次 I/O 事件，不等于硬件损坏；按设备/读写方向和事件窗聚合，并与 iostat、SMART、RAID 对照。`<DAY>` 是日号或 `today` 的采集约定，内核与黑盒可能重叠 |
| `sf/log/<DAY>/sfvt_qemu_<VMID>.log` | `vm runstate transition: 'io-error' -> 'running'` / 反向切换；`QEMU_TIMEOUT: in the last 60 s, N io timeout happened, max timeout is X ms`；`NFS_TIMEOUT_READ/WRITE: in the last 60 s, N timeout happened, max timeout is X ms` | 虚拟机 I/O 停顿与存储路径超时对业务的影响 | 区分 QEMU 块 I/O 的 `QEMU_TIMEOUT` 与存储/NFS 路径的 `NFS_TIMEOUT_READ/WRITE`；后者是补充线索，不自动套用 QEMU_TIMEOUT 的 15 秒判定。证明的是 VM 观察到异常的窗口，不直接说明是哪块物理盘 |
| `sf/data/local/raidlog/realtime_iostat.txt` | 重复时间块；`Device:` 下的 `r/s`、`w/s`、`rkB/s`、`wkB/s`、`avgrq-sz`、`avgqu-sz`、`r_await`、`w_await`、`svctm`、`%util` | 实时 IOPS、时延、饱和度与慢盘/瓶颈判断 | 这是短时快照，必须先核对首尾时间是否覆盖慢 I/O 事件；事件早于快照时用 `LOG_iostat.txt` 回看，不能用事后正常均值排除事件。`svctm` 语义需保留原字段名并注明局限 |
| `sf/log/blackbox/<YYYYMMDD>/LOG_iostat.txt` | 重复时间块加 `avg-cpu` 和磁盘列 | 历史负载、IOPS/时延趋势、健康窗口对照 | 先核对日期、时区、块间隔和中间是否有缺口 |
| `sf/log/blackbox/<YYYYMMDD>/LOG_ioslow.txt` | 时间块，`name`、`op:thold`（R/W/D）以及 block/disk 的 `<1/16` 到 `>32x` 累计桶计数 | I/O 相对延迟分布、突发/长尾趋势 | 是累计计数；只用同文件不同时间的差值，计数回退/重置时重新分段，不能把单次累计值当速率 |
| `sf/log/blackbox/<YYYYMMDD>/LOG_iostuck.txt` | 时间块、每设备 `count` 与 `timestamp` 快照 | 卡住 I/O 线索与时序对照 | 单次 count 不是根因；需结合增长、设备对应和内核/QEMU 时间 |
| `sf/log/blackbox/<YYYYMMDD>/LOG_vs_smartctl.txt` | 日期头、`######/dev/sdX######` 分段、型号/SN/固件及 `ID# ... RAW_VALUE` 属性表；实际可能只保留属性摘录 | 当前/历史 SMART、寿命、坏道、固件版本 | 跨日期和历史必须按 SN 匹配，不能只按 `sdX` 匹配；若没有 overall-health/Error Log/Self-test 段，不能推断 PASSED，需查 `collect_raid_info` 或记缺口 |
| `sf/data/local/raidlog/smartctl_info/<YYYYMMDD>/LOG_vs_smartctl.txt` | 每日 SMART 快照；同目录也可能有 `LOG_lsblk.txt`、`LOG_dmesg.txt`、`LOG_iostat.txt` | 属性 5/197 的历史增长、设备映射变化 | 目录数不代表连续天数；“近 7 日”只是采集意图，以实际日期为准 |
| `sf/data/local/raidlog/collect_raid_info_*.log`；EDS 变体 `collect_eds_raid_info_*.log` | 脚本/HCI 版本、uname、uptime、Cluster Members、SP List、`FAILED_DATE`、Disk info、`SMARTCTL EXECUTE TIME`、每盘 smartctl（可能只覆盖部分盘）、RAID 型号/序列号/Controller Time/System Time/FW/driver、VD/PD 信息、alilog、PHY 误码、NVME DISK LOG、dmidecode；部分包的尾部还附加 `GLUSTERFS LATENCY:`、`GLUSTER TIER LATENCY:` 摘录 | RAID 控制器、PD/VD、固件、介质错误、链路误码、完整 SMART 健康/错误/自检和 NVMe 日志主来源 | 先确认使用了哪个日期的采集文件；多 RAID 卡时按 `Adapter #n` 区分。控制器为 HBA/mpt3sas 等模式时，`sas3ircu`/`storcli64` 段可能为空，没有 PD/alilog 时记覆盖缺口。附加的 GLUSTER 段是收集器摘录的延迟/分层日志，不能当 RAID alilog |
| `sf/data/local/sre/raidlog/`（路径变体） | 同上，部分现场调整了目录 | 备用定位 | 两处并存时先确认来源批次和时间 |
| `sf/data/local/hardware_info.json` | 硬件信息；可包含 `RAID卡:` 分号字段（型号、固件、驱动等） | RAID 型号/固件/驱动缺失时的替代来源 | 与 raidlog 冲突时回读原文并标明取值途径；未经二次确认不可当唯一结论 |
| `sf/data/local/raidlog/vmlist.json` | `ids` 下 VMID 与 `vm_name` | 识别同节点虚机、业务负载线索 | VM 名称只是线索，不能仅凭名称判断故障归属 |
| `sf/data/local/raidlog/sel.log`、`sf/log/alert.csv` | 硬件/平台事件与告警线索 | 补充故障时间线和硬件事件 | 需与目标盘的 SN、控制器和时区对应，不能直接替代 SMART/RAID |
| `collect_raid_info` 中的 `NVME DISK LOG:` | `nvme smart-log /dev/...` 输出片段，可见 `critical_warning`、`media_errors` 等字段；可能含 `percentage_used` | NVMe 当前风险与寿命 | 若当前包无该段或无 `percentage_used`，记录缺口，不能自行猜测 |

## 3. `LOG_vs_smartctl.txt` 的读取要点

- 文件由多个日期头和 `######/dev/<dev>######` 分段组成；每段常见 `Device Model`、`Serial Number`、`Firmware Version`、`User Capacity`、`Rotation Rate`、`Transport protocol` / `SATA Version is`、`ID# ... RAW_VALUE` 表。具体包可能包含也可能省略 overall-health、错误日志和自检段；完整健康/错误/自检优先回读 `collect_raid_info_*.log` 中对应盘的 `smartctl -a` 段，若两者都没有则记录缺口。
- 解析属性时应保留原始列：`ID`、`ATTRIBUTE_NAME`、`VALUE`、`WORST`、`THRESH`、`TYPE`、`WHEN_FAILED`、`RAW_VALUE`。不同规则分别使用 `RAW_VALUE`、`VALUE` 或 `WORST`，不能混用。
- 以 `Serial Number` 关联跨日期和跨设备名记录。同一 SN 在某天换了 `sdX` 时仍按同一盘比较；SN 缺失或重复时保留不确定性。
- `RAW_VALUE` 可能带附加文本（例如温度带 Min/Max）；属性 5/197/199 等判断只取对应数值字段，并在报告中保留原值。

## 4. `realtime_iostat.txt`、`LOG_iostat.txt` 与 `LOG_ioslow/iostuck` 的读取要点

- `realtime_iostat.txt` 与 `LOG_iostat.txt` 按时间块重复输出。每个时间块先读 `Device:` 表头和实际列数，再按设备取行；不要漏掉 1 分钟/多周期块中的重复采样。先比较两者的首尾时间与故障/慢 I/O 事件窗：实时文件可能只覆盖事后几分钟，不能代替早先时间段的 `LOG_iostat.txt`。
- 脚本对 `rkB/s`、`wkB/s`、`avgrq-sz` 计算 `IOPS = (rkB/s + wkB/s) / avgrq-sz`；若 `avgrq-sz <= 0` 该点 IOPS 记 0。报告应同时给出原始吞吐、队列和时延，避免只看合成 IOPS。
- `LOG_ioslow.txt` 的 `<1/16`、`<1/8`、`<1/4`、`<1/2`、`<1x`、`<2x`、`<4x`、`<8x`、`<16x`、`<32x`、`>32x` 是相对延迟桶，block 与 disk 两套列并存；分别对同一 `major/minor/name/op` 的时间点做差。增量出现负值或时间跳变时按重置/缺失处理，不能累计成负或零。
- `LOG_iostuck.txt` 的每设备 `count/timestamp` 需按时间比较增长和归零，不能把累计/瞬时值混用。
- 以上日志属于性能与进程观察，不能单凭一次高值证明介质损坏；与 SMART、kernel、RAID 和负载对照后再归因。

## 5. `collect_raid_info_*.log` 的读取要点

典型段落包括：

- `HCI Version`、`uname`、`Uptime`、`SP List`、`FAILED_DATE`：确定平台版本、内核版本、运行时窗和故障日期线索。
- `Disk info`（`NAME`、`HCTL`、`TYPE`、`VENDOR`、`MODEL`、`REV`、`TRAN`）：把 `sdX` 与 HCTL、型号对应起来。
- `SMARTCTL EXECUTE TIME` 与每块盘 `smartctl -a /dev/<dev>`：盘体信息、SMART 属性、错误与自检。
- 逐盘核对完整 smartctl 覆盖：采集器可能只对部分盘输出完整段，其他盘只有 `LOG_vs_smartctl.txt` 属性摘录；未覆盖盘的健康/错误/自检记为缺口。
- `RAID info`、`Kernel driver in use`、控制器型号、`Controller Time`、`System Time`、`FW Version`、`Driver Version`、`FW Package Build`：控制器与时钟校准。
- `RAID卡下虚拟磁盘信息`、`RAID卡下磁盘详细信息`：VD/PD 状态、`Media Error Count`、`Predictive Failure Count`、`S.M.A.R.T alert flagged by drive`、槽位和 `SN`。
- `RAID卡alilog`：PD timeout/removed/reset、介质错误、坏块表满、预测失效、无法访问、控制器错误/重置、温度、ECC、PHY 链路等。
- `RAID卡误码信息`：`PhyInfo` 与 `Phy Error Counters`，例如 `Invld_Dwrd_Cnt`、`Dis_Prt_Err_Cnt`、`Ls_Dwrd_Syn_Cnt`、`Phy_Rst_Prbl_Cnt`。
- `NVME DISK LOG:`：如存在，读取 `nvme smart-log` 字段。
- `# dmidecode`：服务器厂商、SN、型号等，用于资产识别，不是磁盘健康判据。
- `GLUSTERFS LATENCY:`、`GLUSTER TIER LATENCY:`：收集器可能附在 raidlog 后的延迟/分层摘录，看到行首带原路径或日志摘录时按来源文件理解，不当 RAID 控制器日志。

注意：RAID 控制器时间与系统时间可能相差小时甚至更多；脚本在时间线回溯时按二者偏差归一化。比较 RAID alilog 与 kernel/VS 日志前先展示原始时间和归一化依据。alilog 为空或缺失时是覆盖缺口，不等于 RAID 无问题。

## 6. 补充 VS 运行期产物（实包可见，按需核查）

下列路径不是两个脚本的强制输入，但在当前 HCI 收集样本中出现，适合作为补充证据；仍以当前包实际存在和可读性为准，不能取代 SMART/RAID 原始输出：

| 候选相对路径 | 内容 | 使用建议 |
|---|---|---|
| `sf/log/vs/history_iostats/<dev>.<disk_id>`、`history_iostats_ten/` | 每设备按时间序列的 JSON 记录，含 `read_bytes`、`write_bytes`、`read_count`、`write_count`、`read_latency`、`write_latency`、`time` | 可观察单盘尾部延迟尖峰与时间分布；先确认字段单位和时间基准，再与 `realtime_iostat`、kernel 和 QEMU 对齐，不能直接混用单位 |
| `sf/log/blackbox/<YYYYMMDD>/LOG_vs_tier.log`、`LOG_vs_da_topo.txt` | 分层/拓扑状态快照，可能含 SSD `block_err_cnt`、`demote_sense_cnt`、`demoting`、brick 状态及拓扑；也可能含 tierd Process 时延采样 | 用于判断事件窗是否有分层/迁移活动或分层错误；`block_err_cnt` 等为 0 只能说明该采样范围未见错误，不能代替盘体/SMART 证据 |
| `sf/log/vs/adeploy/ssd_info.json` | 设备型号、序列号、固件、上电小时、`lifeper`、`storage_type` 等 | 作为 VS 侧 SSD 寿命/容量状态的交叉核对；与 SMART 不一致时保留双来源并说明 |
| `sf/log/vs/ssd_life/<vendor>/<dev>/<id>` | 某盘的 smartctl 原始输出快照 | 与 `LOG_vs_smartctl.txt` 和 RAID 中的 SMART 对齐；仍按 SN 关联 |
| `sf/log/vs/ssd_life/vs_predict_life/*.json` | 预测记录：`base_info`、`history_record`（磨损、写入量、上电小时）、`res_data`（`lifeper`、`lifespan`、`format_lifespan`、`is_have_predict`） | VS 预测结果只作趋势和风险线索；需回看其历史采样及 SMART 原始字段，不能把预测值当作实测剩余寿命保证 |
| `sf/log/vs/disk_bad_sector_scan/conf.json`、`result/result_*.json`、`finish_flag/*` | 坏道扫描配置、每轮 `finished_by/finished_time/brick_results`、任务进度与失败计数；`finished_by=normal` 与 `abnormal` 含义不同 | 扫描完成且 `brick_results` 为空可作为扫描范围内线索；`abnormal`、未完成或空结果不代表扫描通过。需核对扫描窗口、brick 状态和失败任务 |
| `sf/log/vs/disk_bad_sector_predict/`（`badblock_predict/`、`predict_success.json` 等） | 预测侧 `sn_pn`、`badblock_num`、`brick_info`、`scan_status`、`is_confirm` 等 | 仅用于补充坏块风险；字段可能为空或 `init`，不得当作已确认坏道数 |
| `sf/log/vs/vs_scan_bad_block.log`、`sf/log/vs/subhealth/last_time_smart_info` | VS 坏块扫描与健康采样线索 | 用于定位时间与趋势，结论仍需回读 SMART/RAID/内核证据 |

## 7. 对象、路径与格式陷阱

1. **`sdX` 不是稳定标识**：设备名可因重启、热插拔、RAID 控制器重枚举变化；跨日期比较一律优先 SN，无法映射时只能保留“设备名相同/不同”的分组结论并标注不确定。
2. **多控制器和 PD/VD 映射**：RAID alilog 可能包含多个 `Adapter #n`；PD 标识如 `PD 01(e0x45/s0)` 需映射到对应控制器槽位，再结合 `SN` 找到 Linux 设备名。不要把另一个控制器的 reset/timeout 归到当前盘。
3. **同源副本去重**：`LOG_dmesg.txt`、`kernel.log`、`collect_raid_info` 中的 SMART、`LOG_vs_smartctl.txt` 可能记录同一事件或同一快照；独立证据要看采集源和时间，不按文件数量计数。
4. **日期格式不同**：有 `YYYYMMDD`、`MM-DD-YY`、`YYYY-MM-DD HH:MM:SS.ffffff`、逗号毫秒和时区标记；解析前确认格式，跨系统比较时保留原时间与换算。
5. **行内编码**：日志或配置文件可能含非 UTF-8 片段；工具读取失败时记录覆盖限制，不自行重写解析器或从二进制猜值。
6. **采集批次**：同工单多次采集时最终树可能覆盖旧文件；用 `.collection-batches/`、`.sync-meta.json`、`collect_record.txt` 和文件时间确认分析的是哪一批，不把覆盖后文件当成更早故障现场。

