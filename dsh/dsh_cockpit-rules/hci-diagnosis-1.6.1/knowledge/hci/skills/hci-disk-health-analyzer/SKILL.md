---
name: hci-disk-health-analyzer
description: >-
  深信服 HCI 卡慢盘、VS 踢盘与磁盘寿命专项分析技能。
  用于卡慢盘、慢盘、磁盘 I/O 延迟、VS 检测/踢盘/自动恢复、QEMU I/O 超时、单盘影响多盘、
  磁盘寿命/SSD 磨损/坏道增长、SATA/SAS/NVMe 介质错误、RAID 异常与盘卡固件风险等判断。
  DSH 通过 rule_read 读取本技能和按需参考文档，再使用 support 工具在当前 HCI 日志包内取证；
  不执行盘上 Python/Shell 脚本，不发起网络请求或生产操作。
---

# hci-disk-health-analyzer

> **使用方式**：DSH 分析指引。发现卡慢盘或磁盘寿命相关问题时，先通过 rule_read 读取本文件，再按模式只读对应参考文档，用 support_bundle_map / support_inventory 盘点、support_search 有界检索、support_read 回读原文。
>
> **转换来源**：本技能把规则包根目录的 diskchecker.py、get_log_info.py 及 raidfw.json、ssdfw.json、sensekey.json 转成纯 Markdown 业务规则。根目录原文件保留供追溯，当前 1.6.1 分析链路不执行它们，也不运行任何替代 Python/Shell 分析脚本。

## 1. 适用与模式选择

| 模式 | 触发问题 | 首读参考 |
|---|---|---|
| A：卡慢盘 | 卡慢盘、慢盘、盘卡顿、虚拟机卡慢且怀疑磁盘、VS 时延告警/踢盘/自动恢复、`disk_warning_expand.slow_disk`、`io_busy_cnt`、`svctm`/`%util`/`r_await`/`w_await` 异常、QEMU `io-error`/`QEMU_TIMEOUT`、iostuck、kernel 磁盘超时/重置 | [slow-disk-rules.md](references/slow-disk-rules.md) 与 [log-evidence-map.md](references/log-evidence-map.md) |
| B：磁盘寿命与返修风险 | 磁盘寿命、SSD 磨损/剩余寿命、`percentage_used`、SMART 5/197/199、坏道增长、SAS grown defect、NVMe `critical_warning`/`media_errors`、SMART 自检/错误日志、`raidfw`/`ssdfw` 固件风险、是否需要返修 | [lifespan-and-repair-rules.md](references/lifespan-and-repair-rules.md)、[log-evidence-map.md](references/log-evidence-map.md) 与 [firmware-compatibility.md](references/firmware-compatibility.md) |
| 公共：错误码与 Sense 解读 | `Sense:`、`Sense Key`、`Add. Sense`、RAID `Unexpected sense`、SCSI/ATA 错误码 | [sensekey-reference.md](references/sensekey-reference.md) |

两种模式可以同时启用，例如“盘已经卡慢，同时 SMART 坏道在快速增长”。此时分别给出卡慢事实、寿命/返修风险和两者的因果边界，不能用“寿命还够”否定同步发生的 I/O 超时，也不能用“寿命阈值命中”直接解释全部卡慢。

## 2. 工具、数据与只读边界

1. **规则读取**：路径相对规则知识根目录，例如 `hci/skills/hci-disk-health-analyzer/SKILL.md`；参考文档同法通过 rule_read 读取。
2. **当前工单取证**：先用 support_bundle_map / support_inventory 确认节点和实际路径，再用 support_search 限定设备、对象、时间与关键词，最后用 support_read 回读命中原文。搜索命中只是导航，结论必须引用实际回读的来源。
3. **采集覆盖**：需要确认模块、批次或脚本动作是否执行时，按 [COLLECTION_MODULES.md](../../COLLECTION_MODULES.md) 使用 support_collect_manifest 和 `collect_record.txt`；尚未展开的受控归档沿用 support_archive_*，不批量解包。
4. **禁止执行**：日志已经由 ticket-sync 或上传前准备解压。DSH 不执行磁盘检查脚本，不运行 smartctl、nvme、iostat、raidcfg、megaCli、storcli、sg*、dmsetup 等活体命令，不修改盘、RAID、固件、缓存或 VM 配置。
5. **禁止网络与外部推断**：原 get_log_info.py 中存在向内部 AIOPS 地址发送 HTTP POST 的路径。离线技能不得复现该网络调用，也不得把缺失的 AIOPS 结果写成已检查。案例库检索仍服从运行时授权和开关。
6. **原始文件定位**：根目录原脚本和 JSON 只作为本技能的规则来源记录；分析时读取本技能的 Markdown 参考即可，不通过规则资源读取去运行它们。

## 3. 开始分析前必须建立的对象、时间与覆盖

### 3.1 定位当前包的磁盘资料

- 支持 ticket-sync 的 `<CASE_ROOT>/hci/sp_<IP>/`、旧平铺的 `<CASE_ROOT>/sp_<IP>/`，以及专项产物下的 `cmd-output/log_slow_disk_<IP>_<YYYYMMDD>/sf/...`、`cmd-output/log_vs_<IP>_<起止日期>/sf/...`。
- 路径是候选，必须以当前工单盘点为准；同一工单多次采集时保留批次与覆盖窗口。磁盘资料可能只出现在某个专项子目录，不能因为节点根目录没有就直接判缺失。
- 采集专项：`-m slowdisk`、`vm_start`、`vm_suspend`、`storage`、`performance`、`other` 等都可能携带部分磁盘材料；实际产物还取决于动作执行和故障现场。具体路径与格式见 [log-evidence-map.md](references/log-evidence-map.md)。

### 3.2 稳定对象映射

| 标识 | 用途 | 注意 |
|---|---|---|
| 磁盘序列号 `Serial Number` / `disk_sn` | 主关联键 | SMART、RAID PD、VS 配置和 QEMU/内核事件按 SN 关联；缺失时保留未知 |
| VS 磁盘 ID `disk` / `disk_id` | 关联 VS 配置、隔离列表和容量预测 | 常在 `sf/cfg/vs/disk/*.json` 与 `never_recoverd_disks.json` 中出现 |
| 设备名 `dev` / `sdb` / `nvme0` | 关联单次日志中的内核/iostat 行 | `sdX` 可能在重启、重插、复位后变化，不能跨时间直接当作同一块盘 |
| 控制器、槽位、HCTL | 关联 RAID PD/VD 与物理位置 | 以 `collect_raid_info_*.log`、`sf/data/local/hardware_info.json` 和配置核对 |
| 节点、VMID | 限定节点与业务影响 | 节点以 `sp_<IP>/` 和采集记录为准；VMID 用于检查 QEMU I/O 影响，不当作盘级根因 |

### 3.3 时间与覆盖

- 先固定故障窗口、时区、采集批次与数据时间范围。RAID 控制器时间和系统时间可能不同；`collect_raid_info_*.log` 中同时出现 `Controller Time` 与 `System Time` 时，先计算偏差，展示原始时间和归一化时间。
- 不同采样源不能直接混用：`abnormal_diskstate.log`、`realtime_iostat.txt`、`LOG_iostat.txt`、`LOG_ioslow.txt`、`LOG_iostuck.txt`、`LOG_vs_smartctl.txt` 的周期和字段语义需分别确认。
- 缺少 `vs_diskchecker.log`、`abnormal_diskstate.log`、某日 SMART、RAID alilog、NVMe 日志或历史快照时，记录为覆盖缺口。**缺失不等于未发生踢盘，未命中不等于已排除。**

## 4. 核心分析流程

1. **判断模式**：问题以时延、踢盘、超时、虚拟机卡慢为主进入 A；以寿命、磨损、坏道增长、返修评估为主进入 B。两者交叉时双开。
2. **核对对象与覆盖**：用磁盘配置、`collect_raid_info`、`LOG_lsblk`、`vmlist.json` 建立 SN、dev、VS ID、槽位、节点和窗口映射；列出缺失材料。
3. **提取事实时间线**：按故障窗口回读磁盘告警、VS 状态、kernel、QEMU、RAID、SMART 与 iostat 原文，记录路径、时间、稳定对象和关键字段。同类复制日志只记一份独立证据。
4. **按机制归类**：逐步区分盘体介质/硬件异常、SATA/SAS/NVMe 链路、RAID 控制器/缓存/供电、压力型负载或瓶颈、产品检测/隔离机制、内核或缓存行为、固件兼容性问题。
5. **核对反证与阈值差异**：检查健康窗口、同节点其他盘、同控制器其他盘、并发备份/重建/迁移、SMART 正常与 I/O 超时并存等情况。不同脚本阈值不一致时写明采用的规则来源，不合并成单一“官方阈值”。
6. **收口**：分别写出已观察事实、直接失败条件、支持/未定的上游原因、覆盖缺口、建议的下一步和是否需要按既有流程转交返修。

## 5. 模式 A：卡慢盘的最小检查面

1. **VS 状态与检测**：检查 `sf/cfg/vs/disk/*.json` 的 `disk_warning_expand`、`status`、`fault`、`iops_ok`、`life_ok`、`temporary_remove`；检查 `never_recoverd_disks.json`；解析 `abnormal_diskstate.log` 的 `svctm`、`util`、`medium_cnt`、`alert_cnt`、`io_busy_cnt`；解析 `vs_diskchecker.log` 的 `io_busy`、brick 上下线、remove_disk、hot_plug。
2. **内核与虚拟机影响**：检查 `kernel.log` / `LOG_dmesg.txt` 的 `Slow IO on the disk`、`scsi_device_set_state`、`wait_for_completion_io_timeout`、`Medium Error`、`Sense`、`Power-on or device reset`、`iuCRC`、`fast handle=1 trigger` 等；检查 `sfvt_qemu_<VMID>.log` 的 `io-error` 切换、`QEMU_TIMEOUT`，并与 `NFS_TIMEOUT_READ/WRITE` 等存储路径超时区分后核对时序。
3. **性能与负载**：先核对 `realtime_iostat.txt` 的采样时段是否覆盖目标事件；在其覆盖范围内检查 `%util`、IOPS、`svctm`、`r_await`、`w_await`、`avgqu-sz` 与采样分布。事件早于实时快照时，用 `LOG_iostat.txt`、`LOG_ioslow.txt`、`LOG_iostuck.txt` 回看事件时段和增量趋势，并对照 CPU/内存/备份/重建/迁移和健康盘。
4. **RAID 与链路**：检查 `collect_raid_info_*.log` 的 PD timeout/reset、uncorrectable medium error、bad block table、predictive failure、sense、OCR/controller reset、ECC/cache/温度/供电、PHY 误码和 `Support/` 下的 smartpqi 日志。
5. **落入结论前**：卡慢盘告警只说明产品检测/隔离事件；`alert_cnt` 连续窗口可能是灵敏度或阈值行为；`%util` 高可能只是负载瓶颈。必须用盘体、链路、控制器、负载和内核行为之间的时序与反证决定归因。

详细阈值、判定公式、日志模式和边界见 [slow-disk-rules.md](references/slow-disk-rules.md)。

## 6. 模式 B：磁盘寿命与返修风险的最小检查面

1. **盘身份与类型**：从 SMART 确认设备型号、SN、固件、容量、`Rotation Rate`、接口协议（SATA/SAS/NVMe）与 VS 使用状态。注意部分包的 `LOG_vs_smartctl.txt` 只保留属性摘录，健康状态/错误日志/自检需从 `collect_raid_info_*.log` 的完整 smartctl 段核对，并逐盘检查是否缺失。
2. **健康与即时故障**：核对 `SMART overall-health self-assessment test result`、`Pre-fail`/`WHEN_FAILED`、SATA 5/197/199、SAS `SMART Health Status`/grown defect/uncorrected errors、NVMe `Critical Warning`/`Media and Data Integrity Errors`。字段缺失记缺口，不能当作 `PASSED`。
3. **寿命与磨损**：按厂商/型号规则核对 `percentage_used`、属性 167/173/177/202/233 等，区分“寿命/磨损提示”与“当前磁盘已经失效”。
4. **历史趋势**：以同一 SN 对齐 `sf/log/blackbox/<YYYYMMDD>/LOG_vs_smartctl.txt` 与 `sf/data/local/raidlog/smartctl_info/<YYYYMMDD>/LOG_vs_smartctl.txt`，计算实际日期跨度内的属性 5/197/199 变化。缺少历史日期时只描述可用快照，不推断未观测增长。
5. **固件与控制器**：在 [firmware-compatibility.md](references/firmware-compatibility.md) 核对 SSD 与 RAID 固件；黑名单命中表示升级/兼容性风险，不等于当前已发生故障。
6. **返修候选**：区分“健康状态/介质错误已达到技术返修候选”与“单纯寿命接近阈值/固件预警”。需要正式返修时，在报告中给出 SN、型号、槽位、关键原文和建议，由主 Agent 按现有外部返修流程按需转交或由人工确认；本技能不自动建单、不执行换盘。

详细阈值、不同脚本口径差异及返修分级见 [lifespan-and-repair-rules.md](references/lifespan-and-repair-rules.md)。

## 7. 竞争解释与判断纪律

| 候选机制 | 需要什么证据 | 不能仅凭什么下结论 |
|---|---|---|
| 盘体介质/硬件退化 | 同一 SN 的 SMART 错误、内核/RAID 介质错误、故障复现；必要时有增长趋势 | 单条 `PASSED`；单次 util 峰值 |
| SAS/SATA/NVMe 链路或背板 | PHY/CRC、iuCRC、link failure count、重插/恢复记录、同链路多盘对照 | 单盘一次 reset 就确定背板故障 |
| RAID 控制器/缓存/供电 | 控制器 fatal/OCR/assert、ECC/cache、PMU、BLBU、温度、背板传感器、事件时序 | 单条 RAID warning；把控制器故障直接当盘故障 |
| 负载或容量型延迟 | 高 IOPS/吞吐、队列、同时段重建/备份/迁移、业务负载和健康窗口对照 | 仅凭 `%util>=95` 或平均时延高 |
| 产品检测/隔离或内核行为 | VS 检测输入与状态迁移、kick 日志、kernel `drop_caches`、版本条件与时间先后 | 仅有告警文本而没有验证输入和版本 |
| 固件兼容性 | 精确型号+固件命中表项、平台版本、当前错误与触发前提 | 未命中表项就宣称无固件问题；命中就宣称当前故障根因 |

所有判断至少区分以下状态：`确认`、`支持`、`排除`、`证据不足`、`冲突`。输出中必须保留原始日志路径、对象、时间、关键原文/字段和覆盖限制；不要用自行估算的阈值代替原文。

## 8. 推荐输出结构

1. **对象与覆盖**：节点、SN/VS 磁盘 ID/dev、控制器/槽位、故障窗口、采集批次、实际读取了哪些文件、缺了哪些文件。
2. **主要发现**：按模式 A / 模式 B 分段；每条写“事实—判断状态—证据来源—反证/限制”。
3. **卡慢归因**：检测/踢盘事件、IO 延迟指标、内核/QEMU 影响、RAID/链路证据、负载与竞争解释。
4. **寿命与返修风险**：健康状态、磨损/坏道趋势、固件匹配结果、技术返修候选级别。
5. **下一步**：最小补证清单、建议的只读核查或人工处置；如需返修，明确转交已有返修流程所需的最小材料，不承诺自动执行或返修结果。

## 9. 参考文档

- [log-evidence-map.md](references/log-evidence-map.md)：采集路径、文件格式、关键字段、对象映射和补充 VS 产物。
- [slow-disk-rules.md](references/slow-disk-rules.md)：卡慢盘、VS 踢盘、IO 性能、内核/QEMU、RAID/链路与竞争解释。
- [lifespan-and-repair-rules.md](references/lifespan-and-repair-rules.md)：SMART、SAS、NVMe、厂家寿命、历史增长、返修分级及脚本口径差异。
- [firmware-compatibility.md](references/firmware-compatibility.md)：`ssdfw.json` 与 `raidfw.json` 的完整映射、特殊版本比较和适用边界。
- [sensekey-reference.md](references/sensekey-reference.md)：`sensekey.json` 全部 179 条按 Error Condition 分组的 Sense Key / Code / Qualifier 对照。

## 10. 规则来源与限制说明

- 本技能以 `diskchecker.py`、`get_log_info.py`、`raidfw.json`、`ssdfw.json`、`sensekey.json` 原始业务规则为事实源，并按当前 HCI 收集包实包路径整理可读取证据。
- 原脚本中的复制/检测动作（如本地执行 `smartctl`、`nvme smart-log`、调用 AIOPS HTTP 接口）不直接复用；离线时只分析包内已经采集的对应输出。若包内没有 `nvme smart-log` 或 AIOPS 结果，明确记为缺口。
- 原脚本不同函数对同一指标存在不同阈值或实现差异；本技能在对应参考中标明来源口径，不把脚本注释或单个常量冒充跨版本产品规范。实际处置前须结合产品版本、现场证据和人工确认。

