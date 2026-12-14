---
name: win-etl-analyzer
description: >-
  分析 Windows 上由 WPR（Windows Performance Recorder）或 xperf 抓取的 ETL 跟踪文件（.etl），
  定位系统或软件「卡慢」类问题：磁盘 IO 长尾、进程异常退出与闪退、线程数膨胀、关键模块是否加载、
  以及抓取数据本身的质量（事件丢失 / 解析失败率）。同时输出资源归因：CPU / 内存 / 磁盘 IO
  主要消耗在哪些进程、进程内哪个线程最热、加载了哪些 VDI 相关模块；UI 帧耗时在缺 provider 时
  明确报 degraded 而不猜。基于 python 的 etl-parser 纯离线解析，不依赖 WPA / xperf / Windows 环境，
  可在 Linux 侧分析终端回传的 etl 文件。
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
| 列出 CPU/内存/磁盘 IO 的高消耗进程与模块 | 精确 UI 帧耗时（需 Win32k/DWM provider，本 SKILL 报 degraded） |
| CPU 热点下钻到线程 | 单次 IO 的精确耗时（需 WPA `-a dumper`） |

ETL 抓不到的维度，本 SKILL **明确返回 degraded**，不会把「没有数据」当成「没有问题」。

## 依赖

```bash
python3 -m pip install etl-parser
python3 dsh/offline-tools/vdi/skills/win-etl-analyzer/scripts/analyze.py --check     # 确认可用
```

`etl-parser` 为纯 Python 实现（import 名是 `etl`，不是 `etl_parser`），
无需安装 Windows SDK / WPA。

## 用法

```bash
# 人读摘要（默认）
python3 dsh/offline-tools/vdi/skills/win-etl-analyzer/scripts/analyze.py /path/to/trace.etl

# 结构化 JSON，供上层 agent 取证据
python3 dsh/offline-tools/vdi/skills/win-etl-analyzer/scripts/analyze.py /path/to/trace.etl --json
```

退出码：`0` 正常（无论是否发现异常）；`2` 文件不存在或依赖缺失。

### 输出结构（--json）

```json
{
  "status": "ok | degraded | error",
  "total": 4, "verified_count": 1, "degraded_count": 0,
  "parse_ratio": 0.0,
  "causes": [
    {"id": "C01", "group": "磁盘 IO", "desc": "...", "cause_desc": "...",
     "status": "verified | degraded | ok",
     "evidence": ["慢 IO 50/230 次 (21.7%)，阈值 5%"],
     "recommendation": "..."}
  ],
  "trace": {"session": "...", "start_time_utc": "...", "duration_s": 10.0,
            "num_processors": 8, "process_count": 4, "thread_count": 41,
            "disk_io_events": 230, "image_count": 2, "etw_event_count": 1},
  "attribution": {
    "cpu":     {"status": "ok", "source": "StackWalk 采样点计数（group 24, type 32）",
                "total_samples": 1882417, "idle_share_pct": 0.35,
                "top": [{"pid": 4, "name": "System", "samples": 416756,
                         "share_pct": 22.14, "hot_thread": {"tid": 972, "samples": 41200}}],
                "excluded_capture_tools": [{"pid": 9000, "name": "WPRUI.exe", "share_pct": 11.74}],
                "excluded_share_pct": 11.74,
                "unnamed_samples_pct": 19.35, "note": "..."},
    "memory":  {"status": "ok", "source": "MEMORY 组事件计数（group 2）",
                "total_events": 173323,
                "top": [{"pid": 231, "name": "client.exe", "events": 26275, "share_pct": 15.16}],
                "note": "统计的是分配/释放**事件次数**，不是内存占用字节数…"},
    "disk":    {"status": "ok", "source": "DiskIo 事件（group 1），经 IssuingThreadId → 线程表归因",
                "total_events": 1255, "total_bytes_human": "547.9 MiB",
                "top": [{"pid": 4, "name": "System", "events": 1077, "bytes": 567000000,
                         "bytes_human": "541.7 MiB", "reads": 6, "writes": 1071, "share_pct": 98.87}]},
    "ui":      {"status": "degraded", "reason": "当前 ETL 未包含 Win32k / DWM / Input provider…",
                "how_to_capture": ["wpr -start GeneralProfile -start GPU -start Input -filemode"],
                "top": []},
    "modules": {"status": "ok", "loaded_count": 2332,
                "vdi_modules": ["credui.dll", "libusbredir.dll"]}
  }
}
```

`evidence` 里的每个数字都直接来自跟踪文件，可直接引到报告里；`status` 语义见
`dsh/offline-tools/vdi/skills/README.md`。

## 资源归因：消耗落在谁身上

判据（C01–C06）回答「有没有问题」，归因回答「问题出在谁身上」。两者都只输出
结构化事实，不做叙事。

| 维度 | 数据来源 | 归因方式 | 可信度 |
|---|---|---|---|
| CPU | StackWalk（group 24, type 32）+ SampledProfile | 栈回溯记录自带 PID/TID，按采样点数计数，再下钻到进程内最热线程 | 高（采样统计） |
| 内存 | MEMORY（group 2） | 记录头自带 PID，按分配/释放**事件次数**计数 | 中（事件数 ≠ 占用字节） |
| 磁盘 IO | DiskIo（group 1） | `IssuingThreadId` → 线程表 → PID，按字节数排序 | 中（只含被记录的 IO） |
| UI 耗时 | 需 Win32k / DWM / Input ETW provider | 本 ETL 无该 provider | **不可用**，明确报 degraded 并给补抓命令 |
| 模块 | ImageLoad | 过滤出 VDI 专有模块名 | 高（只报加载事实） |

三条必须遵守的归因纪律：

1. **抓包工具自身要排除**。WPRUI / xperf 自己会吃掉可观 CPU（样本里 11.74%），
   不排除会让「最耗 CPU 的进程」变成抓包工具，结论完全失真。被排除的项记在
   `excluded_capture_tools`，不静默丢弃。
2. **查不到进程名的比例必须如实报出**。进程生命周期事件不全时（样本 ETL 只有
   31 条 Start 记录），部分采样点归不到进程名。`unnamed_samples_pct` 说明这部分
   消耗无法归因，读者才不会以为列表已覆盖全部。
3. **内存口径不许偷换**。MEMORY 组统计的是分配/释放事件次数，不等于内存占用。
   事件多说明该进程内存操作频繁（可能抖动），说成「占用高」就是编造。

**UI 耗时为什么不给数字**：内核分组（CSwitch / DiskIo / Memory）里没有任何
「帧耗时」或「输入到呈现延迟」的记录，ETL 不记录呈现时间。要测 UI 必须补抓
`wpr -start UI -filemode`（或 `-start GPU -start Input`）。这里返回 degraded
比编一个「界面卡 200ms」更有用。

`cpu` / `memory` / `disk` / `modules` 在无数据时都返回 `degraded` 且 `top: []`——
不用空列表冒充「没问题」。

## 判据清单

| ID | 维度 | verified 条件 | 抓不到时 |
|---|---|---|---|
| C01 | 磁盘 IO | IOPS ≥ 20 次/秒 **且** 写读比 ≥ 4 | 无 DiskIo 事件 → degraded |
| C02 | 进程生命周期 | 退出码非 0（如 `0xC0000005`）或存活 < 2s 即退出 | 无进程事件 → ok 并标注 |
| C03 | 线程 | 业务进程单进程线程数 ≥ 300（排除 System/svchost 等系统进程） | 无 Thread 事件 → 只报总量 |
| C04 | 模块加载 | 列出命中关注模块（spice/sangfor/uvc/redu/srap/usbredir 等） | 无 ImageLoad → degraded |
| C05 | 数据质量 | — | 解析失败率 ≥ 20% 或 EventsLost>0 → degraded；丢失率 ≥ 50% 时**只能作旁证** |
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
- **只抓了 CPU profile** → 无 DiskIo，C01 与磁盘归因必然 degraded。需加 `DiskIO`。
- **BufferSize 太小** → `BuffersLost > 0`，C05b 报事件丢失。
- **抓取时业务未启动** → 模块加载里看不到 VDI 相关 DLL，C04 会提示。
- **未启用 StackWalk** → CPU 归因整体 degraded（CPU 采样点本身不带线程信息）。
- **未启用 Process 事件** → 大量采样点归不到进程名，`unnamed_samples_pct` 偏高。

## 与其它 SKILL 的配合

- 本 SKILL 给出「磁盘慢 / 进程闪退 / 线程膨胀」的事实后，
  若指向某业务模块（如 `spice.dll` 相关），转对应业务 analyzer 看该模块日志；
- 发现进程异常退出码时，转 `vdi-windump-analyzer` 分析配套 dmp；
- 判断为网络侧时延而非本机卡顿时，转 `network-packet-analyzer`。

## 大文件处理

现场 ETL 常达数 GB（样本 8.2 GB / 85 秒跟踪）。实现按 chunk 流式读取，
不整文件加载：8.2 GB 样本全量解析约 70 秒、峰值内存 < 200 MB。

不同组分的处理策略不同（这是性能的关键）：

| 组分 | 处理方式 | 原因 |
|---|---|---|
| IO / Process | 逐条完整解析 | 条数少，是磁盘与进程判据的唯一来源 |
| Thread / Image | 完整解析，上限 20 万条 | 条数多但单条极小；超限后只计数并在结果 `sampled_groups` 标注 |
| StackWalk / PerfInfo / Pool / Memory | marker 计数，额外抽取归因字段 | 占 99% 的记录量；只读 marker 头里的 PID/TID，不建 MOF 对象 |

`--max-chunks N` 可只读前 N 个 chunk 做快速取样，输出 `partial: true`。

## 限制

- ETL 记录的是**采样与事件**，不是全量：极短的卡顿可能落在采样间隙。
- 磁盘判据依赖 `DiskIO` profile。未启用时 C01 报 degraded，不代表磁盘没问题。
- 符号缺失时栈信息不可用；本 SKILL 不依赖栈内容，只依赖栈回溯记录里的 PID/TID，
  不做函数级热点。
- `HighResponseTime` 单位是 100ns 刻度，判据只判「是否 > 0」与占比，
  不推算精确耗时——精确耗时需 WPA 的 `-a dumper`。
- CPU 归因是**采样统计**：占比反映采样点分布，不是墙钟时间的精确切分。
  CSwitch 记录不含 CPU 号，无法在单 CPU 时间轴上配对反推每线程运行时长，
  本实现刻意不用 CSwitch 硬算（会得到错误分布）。
- 内存归因是**事件计数**，不是占用字节；磁盘归因只覆盖被 DiskIo 记录到的 IO。
- 进程名缺失时（进程生命周期事件不全），CPU 归因会报 `unnamed_samples_pct`，
  这部分消耗无法落到进程名，需补抓进程事件或用 WPA 交叉核对。
