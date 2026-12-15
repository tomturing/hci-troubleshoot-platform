# 磁盘寿命、坏道增长与返修风险规则

本参考对应模式 B。它把 `diskchecker.py`、`get_log_info.py` 中对 SATA/SAS/NVMe 健康、SSD 寿命、历史坏道增长和返修风险的判定整理为可读规则。DSH 不执行脚本；如果当前包没有某项 SMART 或 NVMe 输出，应记录缺口，不能用推断补值。

## 1. 先区分三类结论

| 类型 | 含义 | 典型证据 | 输出口径 |
|---|---|---|---|
| 当前故障/直接失败 | 盘或 RAID 已出现不可纠正、不可访问、正在失败或自检失败等状态 | `SMART Health Status = Failed`、`FAILING_NOW`、介质/硬件错误、RAID Uncorrectable/Bad block table full/Unable to access、NVMe 关键错误 | 技术返修候选或紧急人工核查对象；结合影响范围给出建议 |
| 返修/更换风险 | 指标越过风险阈值、寿命接近耗尽、坏道/磨损快速增长 | 属性 5/197、SAS grown defect、NVMe critical warning/media errors、厂商寿命属性、上电时长+坏道 | 安排评估/更换，不宣称“已确认当前卡慢根因” |
| 兼容性/版本风险 | 问题固件命中 | `ssdfw.json` / `raidfw.json` 匹配 | 升级/兼容性风险，不等于当前盘体故障；见 [firmware-compatibility.md](firmware-compatibility.md) |

同一个盘可以同时处于多个等级，输出应分别列出，不要把“固件命中”或“寿命达到阈值”写成已发生故障。

## 2. 盘身份与字段口径

- 从 SMART 输出确认：型号（`Device Model`/`Model Number`）、SN、固件、`User Capacity`、`Rotation Rate`、协议（SATA/SAS/NVMe）。NVMe 由 `Total NVM Capacity` 和 NVMe SMART 段落识别；SAS 由 `Transport protocol: SAS` 与 SAS SMART 段落识别；其余按 SATA 处理。
- 属性表列：`ID`、`ATTRIBUTE_NAME`、`VALUE`、`WORST`、`THRESH`、`TYPE`、`WHEN_FAILED`、`RAW_VALUE`。规则会分别使用不同列：
  - 属性 5、197 容量阈值、历史增长、多数通用阈值用 `RAW_VALUE`；
  - INTEL/SAMSUNG/Micron/KHK/STS 的厂商寿命规则用 `VALUE`（或源码指定字段）；
  - 属性 1/177/202/233 的通用表使用 `WORST`。
- 比较历史数据必须按 `Serial Number` 对齐；同一 SN 换 `sdX` 仍视为同一盘。容量字符串的 GB/TB 表示会影响源码分档：源码只在匹配到 `TB` 时按 TB 分档；仅出现 `GB` 时落在 <4TB 档。
- 不把不同厂家、不同协议的属性 ID 强行用同一含义解释；先按下方厂家/协议分支。

## 3. 即时健康与坏道检查

### 3.1 SMART 总健康与 Pre-fail

- `SMART overall-health self-assessment test result` 字段存在且不是 `PASSED`：`diskchecker.py` 直接给出“建议返修”倾向。字段缺失时应记录缺口，不能按 `PASSED` 处理。部分包的 `LOG_vs_smartctl.txt` 只有属性摘录，需要从 `collect_raid_info_*.log` 的完整 `smartctl -a` 段核对健康/错误/自检；完整段可能只覆盖部分盘，逐盘记录缺口。
- 对每个 `TYPE = Pre-fail` 的属性（`THRESH` 为 `---` 时跳过）：若 `WORST <= THRESH`，或 `WHEN_FAILED` 为 `FAILING_NOW` / `In_the_past`，均属于返修/风险信号。
- 查看 `SMART Error Log`：如果不是 `No Errors Logged`，应保留具体错误记录，建议检查/厂商评估；不能凭空补全未记录的日志内容。
- 查看 `SMART Self-test`：源脚本取最近一条自检记录；若剩余为 `00%` 且状态既不是 `Completed without error` 也不是 `Self-test routine in progress`，标为异常。未执行过自检（`No self-tests have been logged.`）不等于通过。

### 3.2 SATA 属性 5 / 197 容量阈值

对 SATA 属性 **5（Reallocated_Sector_Ct）** 和 **197（Current_Pending_Sector）**，源码按是否 VS 使用盘与容量分档，原始值 **达到或超过** 阈值即给返修倾向：

| 容量档位 | 非 VS 盘阈值 | VS 盘阈值 |
|---|---:|---:|
| < 4 TB（含仅显示 GB 的源码分支） | 100 | 200 |
| 4 TB ～ 6 TB（含） | 200 | 400 |
| > 6 TB | 250 | 500 |

说明：源码把 `4 TB` 与 `>4 且 <=6 TB` 都归为 200/400，把 `>6 且 <10 TB` 与 `>=10 TB` 都归为 250/500；表中按实际行为合并。是否 VS 盘以 `sf/cfg/vs/disk/*.json` 中 SN 匹配为准；配置缺失时不能假定是或不是 VS 盘。

容量文本若像 `4.00 TB` 这样不是整数，源码的 `int()` 转换可能异常；技能分析按实际物理容量档位核对，并保留原始容量字段，不把脚本解析失败写成“无异常”。

### 3.3 属性 199 与数据线/背板

源码比较当前盘与历史（24 小时/指定日）快照的同 SN 属性 **199（UDMA_CRC_Error_Count）**：只要历史值 < 当前值（即发生增长），就提示“建议更换数据线和背板”。这不是盘体寿命耗尽的直接证据，更偏向接口/线缆/背板侧风险；若增长与 iuCRC、PHY 误码或重插同窗，应作为链路问题的支持证据。

### 3.4 属性 5 的历史增长

存在两套相关口径：

| 来源 | 口径 | 注意 |
|---|---|---|
| `diskchecker.py` | 取 `sf/log/blackbox/` 下最早的可用日期（目录或 `.tar.gz`）与本盘当前属性 5 比较；若增量 **>= 10**，给返修倾向。提示文案写“一个月内”，但代码没有 30 天截断。 | 必须报告实际对比的最早/最新日期；若最早快照很久以前，不能写成“近 30 天增长” |
| `get_log_info.py` | 对 `raidlog/smartctl_info/<YYYYMMDD>/` 的历史列表计算相邻差值；近端三项累计差值绝对值 **>5**，或最近一次相邻快照增量绝对值 **>10**，给出返修建议。 | 实际基于可用快照，不是严格日历天；如出现下降/回绕/SN 变化先核对，不要用绝对差掩盖计数器重置 |

报告格式建议：`SN + 属性 + 日期/值序列 + 实际增量 + 是否达到阈值 + 缺失日期`。若没有历史快照，只能写“单次当前值”，不能推断“增长不快”。

### 3.5 上电时长 + 坏道

`get_log_info.py` 在属性 9（Power_On_Hours）**> 50000** 小时且属性 5 **> 0** 时，提示“使用时间超过 5 万小时且已经出现坏道，存在较大风险，建议安排更换”。这是风险提示，不是立即失效判定；若同时出现属性 5/197 快速增加、Pending Sector 或 I/O 错误，应优先核查并评估返修。

## 4. SAS 与 NVMe 健康规则

### 4.1 SAS（协议为 SAS）

| 指标 | 来源一：diskchecker 判定 | 来源二：get_log_info 风险表 | 建议 |
|---|---|---|---|
| `SMART Health Status` | 等于 `Failed` → 返修倾向 | 等于 `Failed` → 预警 | 当前健康失败，属直接故障信号 |
| `Elements in grown defect list` | 非 VS 盘 >=100；VS 盘 >=200 → 返修倾向 | >=50 → 预警 | 两套阈值不同，报告中写明采用来源；>=50 先列为风险，>=100/200 属强返修信号 |
| `Error counter log` 的 read/write/verify 最后一列（Total uncorrected errors） | 未单独汇总到该分支 | 任意 read/write/verify > 0 → 预警 | 结合错误类型、复现和当前 SMART Health；不要因计数器为 0 排除突发错误 |

### 4.2 NVMe（NVMe SMART 段落）

| 指标 | diskchecker 判定 | get_log_info 风险/返修口径 | 说明 |
|---|---|---|---|
| `Critical Warning` | 按十六进制解析，>=100（0x64）非 VS / >=200（0xC8）VS → 返修倾向 | `update_custom_info_disk_risk` 按十六进制解析 >=50（0x32）；`update_repair_sugguestion` 对目标盘使用 >50；`check_all_disk_risk` 对 >0 即列风险盘 | 源脚本把位掩码当数值阈值，口径不一致；保留原十六进制/十进制表示并说明采用哪条规则 |
| `Media and Data Integrity Errors` | >=100 非 VS / >=200 VS → 返修倾向 | 风险表 >=50；`update_repair_sugguestion` 目标盘 >50；全盘风险检查 >0 即列风险盘 | 任意非 0 已值得核查；阈值高低不能替代增长/当前故障证据 |
| `percentage_used` | >=90% → 寿命达到阈值，建议更换 | — | 需来自已采集的 `nvme smart-log`；包内无该字段时明确缺口 |

NVMe 没有 SATA 的 `SMART Attributes List` 时，不能套用 SATA 属性 5/197 表；SAS 也不能套用 NVMe 的阈值。

## 5. SSD 厂商寿命规则

源码只在非 HDD（`Rotation Rate` 不为 `rpm`）上应用厂家寿命规则；不同厂商使用不同属性与列：

| 设备型号前缀（源码匹配） | SMART 属性 | 取值列 | 触发条件 | 源码建议 |
|---|---|---:|---:|---|
| NVMe（`Total NVM Capacity` 存在） | `percentage_used` | `nvme smart-log` | >= 90% | 建议更换 |
| `FORESEE` | 167 | RAW_VALUE | >= 2700 | 寿命达到阈值，建议更换 |
| `TS` | 167 | RAW_VALUE | >= 2700 | 同上 |
| `INTEL` | 233 | VALUE | <= 10 | 同上 |
| `SAMSUNG` | 177 | VALUE | <= 10 | 同上 |
| `Micron` | 202 | VALUE | <= 10 | 同上 |
| `KHK` | 173 | VALUE | <= 100 | 同上 |
| `PTS` | 233 | RAW_VALUE | >= 90 | 同上 |
| `STS` | 233 | RAW_VALUE | <= 10 | 同上 |

注意：

- 这些阈值和方向来自原 `check_disk_lifespan`，厂商之间的字段语义不同，不能互换。
- 原匹配从 `Device Model` 开头匹配（区分大小写）；现场型号前缀格式不同或无法确定厂商时，不套用未经确认的厂商阈值，保留原始 SMART 并说明未匹配。
- 寿命阈值命中说明磨损/余量达到规则关注点，不等于磁盘此时已经出现介质错误或卡慢；要结合当前健康、坏道、I/O 与 RAID 证据。
- 当前包中的 `sf/log/vs/ssd_life/vs_predict_life/*.json` 或 `adeploy/ssd_info.json` 可作补充趋势/状态，但不是原脚本的寿命阈值，不能替代 SMART 原始值。

## 6. `get_log_info.py` 通用属性风险表

`update_custom_info_disk_risk` 还定义了一组硬盘属性风险线索。下表保留其**规则表意图**；它们用于发现风险，不能当作单一的官方故障阈值：

| 属性 | 取值列 | 条件（规则表） | 适用限制 |
|---:|---|---|---|
| 1 | WORST | <= 10 | 仅 rpm，排除型号前缀 `^ST` |
| 5 | RAW_VALUE | >= 50 | 通用；与上方容量阈值及历史增长规则分别使用 |
| 7 | RAW_VALUE | >= 10 | 仅 rpm，排除 `^ST` |
| 22 | RAW_VALUE | <= 20 | 仅 rpm，型号前缀 `^WD` 或 `^HGST` |
| 200 | RAW_VALUE | <= 20 | 仅 rpm，型号前缀 `^ST` |
| 167 | RAW_VALUE | >= 2700 | 仅固态，型号前缀 `^FORESEE` |
| 173 | RAW_VALUE | <= 100 | 仅固态，型号前缀 `^TOSHIBA` |
| 177 | WORST | <= 10 | 仅固态 |
| 187 | RAW_VALUE | >= 10 | 仅 rpm，型号前缀 `^ST` |
| 196 | RAW_VALUE | 阈值 `-`，不自动判定 | 型号前缀 `^SAMSUNG`、固态，记录原始值 |
| 197 | RAW_VALUE | >= 50 | 通用 |
| 198 | RAW_VALUE | >= 50 | 仅 rpm |
| 199 | RAW_VALUE | 阈值 `-`，不自动判定 | 增长由数据线/背板规则单独判断 |
| 202 | WORST | <= 10 | 型号前缀包含 `Micron` |
| 233 | WORST | 配置阈值 15，但源表未写判定字段 | 仅固态；作为人工复核的风险线索，不声称脚本已自动命中 |

**源实现提示**：当前 `get_log_info.py` 的通用比较分支中，部分“小于/小于等于”条件使用了不一致的字段比较，导致这类下限规则在脚本内可能不会按表中意图稳定触发。技能把它们作为人工/LLM 分析时的风险线索，而不是“脚本已经确认”；结论优先依据可回读的原始 SMART、独立寿命规则、健康状态和当前错误。无论该表是否命中，通用 `Pre-fail WORST <= THRESH` 与 `WHEN_FAILED` 规则仍独立适用。

## 7. RAID 健康与固件

- 从 `collect_raid_info_*.log` 的 `RAID卡下磁盘详细信息` 或 smartpqi/arcconfig 获取：
  - `Media Error Count > 0` 或 `Predictive Failure Count > 0`：列入异常盘风险；
  - `Status = Failure`：当前 RAID 状态异常，属于更强的技术返修候选；
  - smartpqi 的 `mediumErrorCount`、`mediaFailures`、`predictiveFailures`、`hardwareErrors`、`hardReadErrors`、`hardWriteErrors`、`scsiBusFaults`、`linkFailureCount`、`senseKey4Count` 非 0：作为盘或链路风险；
  - `RAID alilog` 的 uncorrectable medium error、bad block table full、Unable to access PD、Sense 70 00 04 等：属于盘体/PD 直接故障线索，详见 [slow-disk-rules.md](slow-disk-rules.md)。
- 固件匹配使用 [firmware-compatibility.md](firmware-compatibility.md)。命中问题固件给出升级/兼容性建议，不把固件黑名单直接当盘体故障；但如果同时存在 RAID/盘卡错误，升级建议与硬件返修候选应并列列出。

## 8. 返修分级建议

| 等级 | 示例证据 | 建议表达 |
|---|---|---|
| 直接故障/优先人工核查 | SMART Health Failed、FAILING_NOW、SAS uncorrected error、NVMe 当前介质/关键错误且伴失败、RAID PD Failure/Unable to access、Uncorrectable medium error、Bad block table full、Predictive failure + 当前错误 | 报告明确写“技术返修候选”或“需立即人工核查”；如需建单/返修，转交既有外部返修流程或人工，不自动执行换盘 |
| 风险升高/计划处置 | 属性 5/197 达到阈值或快速增长、199 增长提示线缆/背板、grown defect 超阈值、NVMe critical_warning/media_errors 超阈、上电 >50000h 且属性 5>0、厂商寿命阈值 | 建议安排核查/更换评估，说明阈值、实际日期和趋势；不要写成“已确认盘坏” |
| 兼容性/预防性 | SSD/RAID 固件命中问题固件，当前无相应故障 | 建议按产品公告评估固件升级/兼容性；说明“预警号”和精确型号/固件；不能宣称当前故障根因 |
| 证据不足 | 缺少 SMART、历史日期、NVMe log、RAID 信息或字段不可解析 | 列出缺口和最小补采项；不输出“健康”或“排除” |

## 9. 输出核对表

- [ ] 盘身份：SN、型号、固件、容量、类型/协议、VS 状态、节点、控制器/槽位。
- [ ] 数据日期与来源文件；历史趋势写实际日期范围，明确缺少哪些日期。
- [ ] SMART/RAID/NVMe 原始字段和值；阈值口径来源（diskchecker 或 get_log_info）。
- [ ] 当前故障证据与技术返修候选条件。
- [ ] 寿命/磨损解释和“是否已达到更换建议”的边界。
- [ ] 固件匹配结果（含未匹配/字段缺失说明）。
- [ ] 若转交返修，列出最小必需材料；不虚构建单号、返修结果或操作已完成。

