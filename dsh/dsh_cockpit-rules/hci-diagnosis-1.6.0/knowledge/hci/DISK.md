# 磁盘定向导航

与卡慢盘、VS 检测/踢盘、磁盘 I/O 超时、磁盘寿命、SSD 磨损、坏道增长、SMART/RAID 返修风险或盘卡固件有关的问题，先用 rule_read 读取 [hci-disk-health-analyzer](skills/hci-disk-health-analyzer/SKILL.md)，再按问题只读参考文档。根目录的 diskchecker.py、get_log_info.py 及三个 JSON 已转写为纯 Markdown 规则；DSH 不执行这些文件，也不运行替代分析脚本。

## 先选模式

| 问题 | 必读参考 | 重点结论 |
|---|---|---|
| 卡慢盘、慢盘、VS 时延告警、踢盘/自动恢复、IO busy、QEMU `io-error`/`QEMU_TIMEOUT`、VM 卡顿且怀疑磁盘 | [slow-disk-rules.md](skills/hci-disk-health-analyzer/references/slow-disk-rules.md) 与 [log-evidence-map.md](skills/hci-disk-health-analyzer/references/log-evidence-map.md) | 检测/隔离事实、I/O 性能、kernel/QEMU 影响、盘体/链路/控制器/负载归因 |
| 磁盘寿命、磨损、坏道增长、SMART 5/197/199、SAS grown defect、NVMe 错误、返修风险、SSD/RAID 固件风险 | [lifespan-and-repair-rules.md](skills/hci-disk-health-analyzer/references/lifespan-and-repair-rules.md)、[firmware-compatibility.md](skills/hci-disk-health-analyzer/references/firmware-compatibility.md) 与 [log-evidence-map.md](skills/hci-disk-health-analyzer/references/log-evidence-map.md) | 当前故障、返修风险、寿命趋势、固件兼容性分别表达 |
| 内核/RAID 出现 `Sense:`、`Sense Key`、`Add. Sense` 或异常 Sense 码 | [sensekey-reference.md](skills/hci-disk-health-analyzer/references/sensekey-reference.md) | 按 `(Sense key, Sense code, Sense qualifier)` 查表并回读上下文 |

## 对象与来源

- 先完成节点、时间窗、批次、SN/WWN、VS 磁盘 ID、设备名和控制器/槽位的映射。`sdX` 是某次启动或采集时的设备名；重插、重启和复位后必须按 SN 重新映射。
- 优先在当前包实际存在的位置读取：`sp_<IP>/`、慢盘/VS 专项的 `cmd-output/log_slow_disk_*/sf/...` 和 `log_vs_*/sf/...`、`sf/cfg/vs/disk/*.json`、`sf/data/local/raidlog/`、`sf/log/<DAY>/kernel.log`、`sf/log/<DAY>/sfvt_qemu_<VMID>.log`、`sf/log/blackbox/`。完整目录和字段见 [log-evidence-map.md](skills/hci-disk-health-analyzer/references/log-evidence-map.md) 与 [COLLECTION_MODULES.md](COLLECTION_MODULES.md)。
- RAID 时间和系统时间可能不同，先保留原时间并计算偏差；RAID alilog 为空或相关文件缺失是覆盖缺口，不等于没有问题。
- 固件风险以精确型号、当前固件和 [firmware-compatibility.md](skills/hci-disk-health-analyzer/references/firmware-compatibility.md) 核对；可用 `collect_raid_info_*.log` 或实际存在的 `sf/data/local/hardware_info.json`，标明取值途径和未经二次确认的限制。
- 原 diskchecker/get_log_info 是规则来源，文本中的检测结果不能证明本案已触发对应机制。审计输出应回读实际日志原文，不能把脚本常量冒充跨版本产品规范。

## 卡慢盘判据摘要

1. **VS 检测/隔离**：`abnormal_diskstate.log` 的同一 dev 滚动窗口中 10 个连续 `alert_cnt` 触发 VS 卡慢盘检测告警；`vs_diskchecker.log` 的 `io stat disk io busy count 10` 是超时检测线索，brick/remove/hot_plug 序列用于区分踢盘、自动恢复、永久隔离和重复插拔。没有 `vs_diskchecker.log` 时记录覆盖缺口，不能推断未踢盘。
2. **实时 I/O**：先确认 `realtime_iostat.txt` 的短时快照是否覆盖慢 I/O 事件；覆盖范围内，`%util` 均值 >=95 时检查 IOPS 与设备类型/协议的瓶颈区间；平均 `svctm` 达 SSD >=500ms 或 HDD >=3000ms、util <50 时平均 await >70ms，或逐样本超过 1/3 出现低 util 高 await，均是性能/盘体异常线索。事件早于快照时回看 `LOG_iostat.txt` 与 `LOG_ioslow.txt`。完整档位见 [slow-disk-rules.md](skills/hci-disk-health-analyzer/references/slow-disk-rules.md)。
3. **内核与 VM 影响**：kernel 的 `Slow IO on the disk` 记录超过阈值的单次慢 I/O，按设备/读写方向和窗口统计；`scsi_device_set_state` 记录踢盘/恢复，踢盘耗时 >3 秒被源规则标记过长；`wait_for_completion_io_timeout`、Medium/Hardware Error、iuCRC、device reset、NVMe 初始化/移除、控制器 reset 等分别归类。QEMU `QEMU_TIMEOUT` 最大超时或 I/O 异常间隔达 15 秒时源规则标记影响业务；`NFS_TIMEOUT_READ/WRITE` 等存储路径超时作为补充线索单独核对，不等同于 QEMU 块 I/O 超时。
4. **历史长尾**：`LOG_ioslow.txt` 是累计桶，必须按时间求差；`LOG_iostuck.txt` 看 count 增长与时序；`LOG_iostat.txt` 与健康窗口/健康盘对照。它们是线索，不单独证明盘体损坏。
5. **RAID/链路**：RAID alilog 的 Uncorrectable medium error、Bad block table full、Unable to access PD、Predictive failure、Sense 70 00 04、PD reset/timeout、PHY 误码、控制器 fatal/ECC/cache/供电/温度等要按盘体、链路、控制器/固件分开；smartpqi 的 `arcconfig.xml` 与事件日志用于补充盘/链路情况。
6. **drop_cache**：源码仅在非 EDS、午夜后 30 分钟内的 drop_caches 与 VS 踢盘时间相距 1 分钟内等窄条件下给出内核 drop_cache 归因；必须展示时间对齐和版本条件，不能仅凭一条日志定性。

## 寿命与返修判据摘要

- **总健康/直接失败**：SMART 总健康非 PASSED、Pre-fail 的 `WORST <= THRESH` 或 `WHEN_FAILED`、SAS `Health Status = Failed`/未纠正错误、NVMe 关键错误、RAID PD Failure/介质错误/不可访问/坏块表满，属于当前故障或技术返修候选。
- **坏道/线缆**：SATA 属性 5/197 按容量和是否 VS 盘分档（<4TB: 100/200；4–6TB: 200/400；>6TB: 250/500）；属性 199 在历史中增长提示检查数据线和背板；属性 5 的历史增长和 `>50000 小时且属性 5>0` 是返修风险。历史日期和阈值来源必须明确，详见 [lifespan-and-repair-rules.md](skills/hci-disk-health-analyzer/references/lifespan-and-repair-rules.md)。
- **寿命/磨损**：NVMe `percentage_used >=90%`、FORESEE/TS 属性 167、INTEL/SAMSUNG/Micron/KHK/TS/PTS/STS 等厂家属性按各自方向与阈值判断；寿命达到阈值不等于已出现卡慢或介质故障。
- **脚本口径差异**：SAS grown defect（50 与 100/200）、NVMe `Critical Warning`/`Media and Data Integrity Errors`（0/50/100/200 等）和通用属性表在源码中不一致；报告必须写明采用的来源，不能合并成未经确认的统一阈值。
- **固件**：`ssdfw.json` 与 `raidfw.json` 的完整条目和特殊版本比较见 [firmware-compatibility.md](skills/hci-disk-health-analyzer/references/firmware-compatibility.md)。未命中不等于无固件问题，命中也不等于当前故障根因。

## 竞争机制与区分证据

| 候选机制 | 优先区分证据 | 判断限制 |
|---|---|---|
| 介质/盘体异常 | 同 SN 的 SMART 原始错误、设备级 sense、重复读写失败、内核/RAID 介质错误、历史趋势 | SMART PASSED 不能单独排除突发盘体故障 |
| SAS/控制器/背板链路 | PHY/CRC、iuCRC、控制器复位、同控制器/同链路多盘时间关联、槽位映射 | 单盘超时不能单独确认控制器或背板故障 |
| 压力型延迟 | 同窗 IOPS/吞吐/队列/延迟，任务和副本活动，健康窗口对照 | `%util=100%` 不直接等于带宽打满、设备损坏或唯一瓶颈 |
| 产品检测与隔离 | 检测输入、状态迁移、当版阈值、隔离/恢复记录、实际 VM I/O 影响 | 检出卡盘、发生踢盘与“应返修”是不同判断 |
| 固件或版本问题 | 精确型号、固件、平台版本、触发前提与现场错误 | 未命中黑名单可能是型号未覆盖，不能证明无固件问题 |

先回读产品检测自身使用的数据，再与 blackbox 采样对照。采样周期不同，平均值未超阈值不能反驳更细粒度的超时或尾部尖峰。详见 [PERFORMANCE.md](PERFORMANCE.md)。

## 收口

分别说明已确认的盘级现象、直接失败条件、尚未区分的盘体/通路/负载原因、当前恢复状态、寿命/返修风险和覆盖缺口。缺少必要鉴别证据时不直接定性换盘；技术返修候选与正式返修动作分开，正式返修按现有外部返修流程或人工确认，本技能不自动建单、不执行换盘。整机扫描发现的其他盘风险单列，不并入当前告警的根因。

