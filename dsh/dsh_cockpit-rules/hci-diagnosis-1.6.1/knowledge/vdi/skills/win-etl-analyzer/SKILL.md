---
name: win-etl-analyzer
description: >-
  分析 Windows 上由 WPR（Windows Performance Recorder）或 xperf 抓取的 ETL 跟踪文件（.etl），
  定位系统或软件「卡慢」类问题：磁盘 IO 长尾、进程异常退出与闪退、线程数膨胀、关键模块是否加载、
  以及抓取数据本身的质量（事件丢失 / 解析失败率）。同时输出资源归因：CPU / 内存 / 磁盘 IO
  主要消耗在哪些进程、进程内哪个线程最热、加载了哪些 VDI 相关模块；UI 帧耗时在缺 provider 时
  明确标记为不可判定而不猜。原始 `.etl` 由 DSH 的受控离线工具 `support_etl_analyze` 解析，工具返回摘要和覆盖限制，根因判断由 DSH 结合本 skill 完成；规则包本身不执行脚本。
  用于：Windows 终端出现卡顿、界面无响应、操作延迟、程序闪退，且现场已用 WPR/xperf 抓包时；
  需要判断卡在磁盘、CPU 调度还是某个业务模块时；需要列出 CPU/内存/磁盘 IO 的高消耗进程与模块时；
  需要核实「业务到底走到哪个模块」时。
---

# ETL 卡慢分析器

分析 Windows WPR / xperf 生成的 `.etl` 跟踪文件，把二进制跟踪还原成
进程 / 线程 / 磁盘 IO / 模块加载 / ETW 事件，再按判据给出候选根因与证据。

## 适用与不适用

| 适用 | 不适用 |
|---|---|
| Windows 终端卡顿、软件响应慢 | 网络丢包/时延（用抓包，见 `network-packet-analyzer`） |
| 进程闪退、启动即退出 | 崩溃栈回溯（用 `vdi-windump-analyzer` 分析 dmp） |
| 磁盘占用高、IO 长尾 | GPU 渲染性能（ETL 默认不含 GPU 计数） |
| 需要确认某模块是否加载 | 日志类问题的根因定位（用对应业务 analyzer） |
| 列出 CPU/内存/磁盘 IO 的高消耗进程与模块 | 精确 UI 帧耗时（需 Win32k/DWM provider，本 SKILL 标记为不可判定） |
| CPU 热点下钻到线程 | 单次 IO 的精确耗时（需 WPA `-a dumper`） |

ETL 抓不到的维度，本 SKILL **明确标记为不可判定**，不会把「没有数据」当成「没有问题」。

## 输入要求

原始 `.etl` 使用 `support_etl_analyze` 离线解析。工具只返回有界事实摘要：`summary.trace`、`summary.cpu`、`summary.memory`、`summary.disk_io`、`summary.processes`、`summary.modules`、`summary.etw` 及 `coverage` / `limitations`；DSH 据此按下列判据分析。工单已有转换后的文本、CSV 或 JSON 摘要时，也可以用 `support_search` / `support_read` 核对。工具不可用或格式不支持时记录 `unavailable` / `parser_failed`，不推测其中数据。

## 资源归因：消耗落在谁身上

判据（C01–C06）回答「有没有问题」，归因回答「问题出在谁身上」。两者都只输出
结构化事实，不做叙事。

| 维度 | 数据来源 | 归因方式 | 可信度 |
|---|---|---|---|
| CPU | `summary.cpu.stackwalk_samples`、`summary.cpu.top_processes` | 栈回溯记录自带 PID/TID，按采样点数计数，再下钻到进程内最热线程；同时看 `unnamed_samples_pct` | 高（采样统计） |
| 内存 | `summary.memory.top_processes` | 记录头自带 PID，按分配/释放**事件次数**计数；`unit_note` 明确不是占用字节 | 中（事件数 ≠ 占用字节） |
| 磁盘 IO | `summary.disk_io`、`summary.processes.top_disk` | `IssuingThreadId` → 线程表 → PID，按字节数排序，同时记录读写次数、总字节与慢 IO 次数 | 中（只含被记录的 IO） |
| UI 耗时 | 需 Win32k / DWM / Input ETW provider | 本 ETL 无该 provider | **不可用**，明确标记为不可判定并给补抓命令 |
| 模块 | `summary.modules.top` | 读取模块加载次数并核对 VDI 专有模块名 | 高（只报加载事实） |

三条必须遵守的归因纪律：

1. **抓包工具自身要识别并说明**。WPRUI / xperf 自己会吃掉可观 CPU，
   不排除会让「最耗 CPU 的进程」变成抓包工具，结论完全失真。若抓包工具进入
   `top_cpu`，DSH 应在归因中显式列出并将其从业务消耗归因中排除，不静默丢弃。
2. **查不到进程名的比例必须如实报出**。进程生命周期事件不全时（样本 ETL 只有
   31 条 Start 记录），部分采样点归不到进程名。`unnamed_samples_pct` 说明这部分
   消耗无法归因，读者才不会以为列表已覆盖全部。
3. **内存口径不许偷换**。MEMORY 组统计的是分配/释放事件次数，不等于内存占用。
   事件多说明该进程内存操作频繁（可能抖动），说成「占用高」就是编造。

**UI 耗时为什么不给数字**：内核分组（CSwitch / DiskIo / Memory）里没有任何
「帧耗时」或「输入到呈现延迟」的记录，ETL 不记录呈现时间。要测 UI 必须补抓
`wpr -start UI -filemode`（或 `-start GPU -start Input`）。这里标记为不可判定
比编一个「界面卡 200ms」更有用。

cpu / memory / disk / modules 无对应数据时都标记为不可判定，不用空结果冒充「没问题」。

## 判据清单

| ID | 维度 | 支持条件 | 抓不到时 |
|---|---|---|---|
| C01 | 磁盘 IO | IOPS ≥ 20 次/秒 **且** 写读比 ≥ 4 | 无 DiskIo 事件 → 不可判定 |
| C02 | 进程生命周期 | 退出码非 0（如 `0xC0000005`）或存活 < 2s 即退出 | 无进程事件 → ok 并标注 |
| C03 | 线程 | 业务进程单进程线程数 ≥ 300（排除 System/svchost 等系统进程） | 无 Thread 事件 → 只报总量 |
| C04 | 模块加载 | 列出命中关注模块（spice/sangfor/uvc/redu/srap/usbredir 等） | 无 ImageLoad → 不可判定 |
| C05 | 数据质量 | — | 解析失败率 ≥ 20% 或 EventsLost>0 → 不可判定；丢失率 ≥ 50% 时**只能作旁证** |
| C06 | 卡顿类型 | — | 按事件分组占比判定本 trace 主体是 CPU 调度 / 内存 / 存储，给出下一步方向 |

**C01 为什么不用「慢 IO 占比」**：WPR/xperf 的 `DiskIO` profile **只记录耗时超过阈值的 IO**，所以该占比在任何有效抓包里都接近 100%，拿它判断磁盘问题必然误报。真正有判别力的是 IOPS 与写放大。

**C05 触发时必须下调整体可靠度**；丢失率过半时不能用「trace 里没看到」排除任何方向——没看到可能只是被丢了。

**C06 决定下一步查哪里**：`StackWalk`/`CSwitch`/`DPC` 占比高说明是 CPU 侧卡顿（查调度与热点函数），`Memory`/`Pool` 占比高说明是内存抖动。看 trace 记了什么，就知道该往哪查。

## 抓取建议（给现场）

```bat
:: 通用卡慢（推荐，含 CPU/磁盘/文件/模块）
wpr -start GeneralProfile -start DiskIO -filemode
:: 复现问题后
wpr -stop C:\trace.etl

:: 需要 UI 帧耗时（界面卡顿、输入延迟）
wpr -start GeneralProfile -start GPU -start Input -filemode

:: 或用 xperf
xperf -on Latency+DiskIO+FileIO -stackwalk Profile
xperf -d C:\trace.etl
```

常见抓取缺陷及排查方式：
- **只抓了 CPU profile** → 无 DiskIo，C01 与磁盘归因必然不可判定。需加 `DiskIO`。
- **BufferSize 太小** → `BuffersLost > 0`，C05b 报事件丢失。
- **抓取时业务未启动** → 模块加载里看不到 VDI 相关 DLL，C04 会提示。
- **未启用 StackWalk** → CPU 归因整体不可判定（CPU 采样点本身不带线程信息）。
- **未启用 Process 事件** → 大量采样点归不到进程名，`unnamed_samples_pct` 偏高。

## 与其它 SKILL 的配合

- 本 SKILL 给出「磁盘慢 / 进程闪退 / 线程膨胀」的事实后，
  若指向某业务模块（如 `spice.dll` 相关），转对应业务 analyzer 看该模块日志；
- 发现进程异常退出码时，转 `vdi-windump-analyzer` 分析配套 dmp；
- 判断为网络侧时延而非本机卡顿时，转 `network-packet-analyzer`。

## 大文件处理

原始 ETL 通常体积较大。使用 `support_etl_analyze` 的 `start_time` / `end_time` 限定故障窗，或在需要抽样时传 `max_chunks`；工具报告 `chunks_scanned`、`bytes_scanned`、`parse_errors`、`sampled_groups`、`events_outside_window` 与 `stop_reason`。返回 `partial` 时在报告中说明是 `max_chunks`、扫描期限还是解析/采样限制导致，不能把部分覆盖当作全量结论。

## 限制

- ETL 记录的是**采样与事件**，不是全量：极短的卡顿可能落在采样间隙。
- 磁盘判据依赖 `DiskIO` profile。未启用时 C01 标记为不可判定，不代表磁盘没问题。
- 符号缺失时栈信息不可用；本 SKILL 不依赖栈内容，只依赖栈回溯记录里的 PID/TID，
  不做函数级热点。
- `HighResponseTime` 单位是 100ns 刻度，判据只判「是否 > 0」与占比，
  不推算精确耗时——精确耗时需 WPA 的 `-a dumper`。
- CPU 归因是**采样统计**：占比反映采样点分布，不是墙钟时间的精确切分。
  CSwitch 记录不含 CPU 号，无法在单 CPU 时间轴上配对反推每线程运行时长，
  不根据 CSwitch 硬算（会得到错误分布）。
- 内存归因是**事件计数**，不是占用字节；磁盘归因只覆盖被 DiskIo 记录到的 IO。
- 进程名缺失时（进程生命周期事件不全），CPU 归因会保留无法归因的采样占比，
  这部分消耗无法落到进程名，需补抓进程事件或用 WPA 交叉核对。
