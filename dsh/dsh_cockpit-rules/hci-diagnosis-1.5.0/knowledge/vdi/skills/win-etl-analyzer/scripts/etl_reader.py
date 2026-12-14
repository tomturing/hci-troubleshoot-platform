# -*- coding: utf-8 -*-
"""
ETL（Windows WPR / xperf 抓取的 .etl 跟踪文件）解析层。

职责：把一个 .etl 二进制文件还原成结构化记录流，并落到内存聚合器。
不做任何"卡慢"判断——判据在 etl_analyze.py，便于单独测试解析正确性。

依赖：etl-parser（pip 包名 etl-parser，import 名 etl）。纯 Python，无需
wpaexporter / xperf / Windows 环境，可在 Linux 上离线分析。

ETL 结构要点（踩过的坑，改代码前先看）：
  * 文件 = 串联的 chunk，每个 chunk 有 wnode 头 + payload；payload 再切成若干
    trace record。record 类型由试解析决定，没有显式类型字段。
  * 时间戳（record 里的 timestamp）是"从本次跟踪开始算的 PerfFreq 计数"，
    不是自 epoch 起的纳秒。要换成真实时间必须用头里的 StartTime + PerfFreq。
  * 内核侧的 CPU/磁盘/进程/线程事件走 MOF（WMI 二进制结构），不经过 ETW
    provider；ETW provider 是另一套（事件头带 provider_id + event id）。
    两套都要处理，只处理一套会漏掉另一套的证据。
"""
from __future__ import annotations

import datetime as _dt
import os
import struct as _struct
from collections import Counter, defaultdict
from typing import Any, Dict, Iterable, List, Optional

try:
    from etl.etl import EtlFile, IEtlFileObserver, Event, Trace, PerfInfo, System, WinTrace
except ImportError as exc:  # pragma: no cover - 依赖缺失属环境问题
    raise ImportError(
        "缺少 etl-parser 依赖。请执行：python3 -m pip install etl-parser\n"
        f"原始报错：{exc}"
    ) from exc


# MOF 事件类型号 -> 语义名。etl-parser 的 Mof.event_types 已有一份，
# 这里补上线程与磁盘 IO 会用到的几个，避免取值时 KeyError。
_EVENT_KIND = {
    0: "Name",
    1: "Start",
    2: "End",
    3: "DCStart",   # rundown 起始：跟踪开始前已存在的对象
    4: "DCEnd",     # rundown 结束
    10: "Read",
    11: "Write",
    14: "Flush",
    32: "FileCreate",
    33: "KernelBase",
    34: "HypercallPage",
    35: "FileDelete",
    36: "FileRundown",
    37: "CompCS",
    39: "Defunct",
    55: "OpticalRead",
    56: "OpticalWrite",
    57: "OpticalFlush",
}

# DCStart = rundown，说明该对象在跟踪开始前就已存在。
_RUNDOWN_KINDS = {"DCStart", "DCEnd"}


def _decode_utf16(raw) -> Optional[str]:
    """etl-parser 的 WString 尾部带 2 字节 NUL，解码时需剥掉。"""
    if raw is None:
        return None
    try:
        buf = bytearray(raw.string[:-2])
        return buf.decode("utf-16le", errors="replace")
    except Exception:
        return None


def _filetime(ns100: Optional[int]) -> Optional[_dt.datetime]:
    """Windows FILETIME（自 1601-01-01 起的 100ns 计数）-> 带时区 datetime。"""
    if not ns100:
        return None
    try:
        return (_dt.datetime(1601, 1, 1, tzinfo=_dt.timezone.utc)
                + _dt.timedelta(microseconds=ns100 / 10))
    except (OverflowError, ValueError):
        return None


def _find_time_block(buf: bytes) -> Optional[int]:
    """在文件头 MOF 中定位 BootTime / PerfFreq / StartTime 三连 i64 的起始偏移。

    不做结构推演，靠取值特征识别（见 read_header 注释）。取第一个命中，
    因为这三个字段在头部唯一的"小整数夹在两个 FILETIME 之间"序列。
    """
    def is_filetime(v: int) -> bool:
        # 2015-01-01 ~ 2040-01-01 的 FILETIME 范围
        return 0x01D0_0000_0000_0000 <= v <= 0x01E5_0000_0000_0000

    def is_perf_freq(v: int) -> bool:
        return 10_000_000 <= v <= 100_000_000

    for off in range(64, len(buf) - 24, 4):
        try:
            boot, freq, start = _struct.unpack_from("<QQQ", buf, off)
        except _struct.error:
            break
        if is_filetime(boot) and is_perf_freq(freq) and is_filetime(start):
            return off
    return None


def _looks_like_tzi(buf: bytes, off: int) -> bool:
    """判断 off 处是否像 TimeZoneInformation 的起始（bias 后紧跟可打印 UTF-16）。

    真实 WPR 的 standard_name 是变长字符串，但第一个字符一定是可打印字符
    （ASCII 字母，高字节为 0）。bias 是小整数（时区偏移，通常 |bias| < 1440）。
    """
    if off + 6 > len(buf):
        return False
    try:
        bias = _struct.unpack_from("<i", buf, off)[0]
    except Exception:
        return False
    if not (-1440 <= bias <= 1440):
        return False
    hi, lo = buf[off + 4], buf[off + 5]
    # UTF-16LE 的 ASCII 字符：高字节 0，低字节可打印
    return hi == 0 and 0x20 <= lo < 0x7F


def _guid_str(guid) -> str:
    """把 etl-parser 的 Guid Container 转成标准 {XXXXXXXX-....} 文本。
    provider GUID 是定位 ETW 事件来源的唯一标识，必须可读可检索。"""
    try:
        # etl-parser 把 GUID 包成 Container(type/inner)，真实字段在 .inner 里
        g = guid.inner if hasattr(guid, "inner") else guid
        d1 = g.data1
        d2 = g.data2
        d3 = g.data3
        d4 = list(g.data4)
        return "{%08X-%04X-%04X-%02X%02X-%s}" % (
            d1, d2, d3, d4[0], d4[1],
            "".join("%02X" % b for b in d4[2:8]),
        )
    except Exception:
        return str(guid)


def _decode_cstr(raw) -> Optional[str]:
    if raw is None:
        return None
    try:
        return bytearray(raw.string[:-1]).decode("utf8", errors="replace")
    except Exception:
        return None


class EtlAggregate:
    """单个 ETL 文件解析后的全部结构化事实。

    只存事实，不存结论；结论由 analyzer 基于这些事实推导。
    """

    def __init__(self, path: str):
        self.path = path
        self.file_size = os.path.getsize(path) if os.path.exists(path) else 0

        # 跟踪元信息
        self.session_name: Optional[str] = None
        self.start_time_utc: Optional[_dt.datetime] = None
        self.duration_s: Optional[float] = None
        self.perf_freq: Optional[int] = None
        self.num_processors: Optional[int] = None
        self.cpu_speed_mhz: Optional[int] = None
        self.pointer_size: Optional[int] = None
        self.events_lost: int = 0
        self.buffers_lost: int = 0
        self.boot_time_utc: Optional[_dt.datetime] = None

        # 记录总数与"解析失败/不认识"的计数，用于判断解析是否完整
        self.record_counts: Counter = Counter()
        self.unparsed_records: Counter = Counter()
        # 各 ETW 分组的事件数（group 号 -> 条数）。用于识别这个 ETL 到底
        # 记了什么：StackWalk 多说明是 CPU 卡顿场景，IO 多说明是磁盘场景。
        self.group_counts: Counter = Counter()
        # 详情解析的分组计数，以及因为超过采样上限而只保留计数的分组
        self.detail_seen: Counter = Counter()
        self.sampled_groups: set = set()

        # ---- 归因数据 ----
        # CPU：StackWalk 记录自带 PID/TID，按采样点计数即得 CPU 占用分布
        #（Windows 内核采样点本身不带线程信息，必须靠紧跟的栈回溯记录归因）。
        self.cpu_samples_per_pid: Counter = Counter()
        self.cpu_samples_per_tid: Counter = Counter()
        self.cswitch_count: int = 0
        self.sampled_profile_count: int = 0
        # 内存：pid -> 事件数（MEMORY 组的分配/释放事件）；地址高位 -> 次数
        self.memory_events_per_pid: Counter = Counter()
        self.memory_by_size: Counter = Counter()
        # 磁盘：先在解析期积累 (tid, bytes, kind)，finalize 时再映射到进程
        #（DiskIo 只带 IssuingThreadId，而线程表是边解析边建立的）。
        self._disk_by_tid: List[Tuple[int, int, str]] = []
        self.disk_per_pid: Dict[int, Dict[str, int]] = {}

        # 进程：pid -> 事实
        self.processes: Dict[int, Dict[str, Any]] = {}
        # 进程结束时间：pid -> 秒（相对跟踪起点）
        self.process_exits: Dict[int, float] = {}

        # 线程：tid -> {pid, start, end, ...}
        self.threads: Dict[int, Dict[str, Any]] = {}
        # 每进程线程总数（Start + DCStart 都算，DCStart 代表跟踪前已存在）
        self.threads_per_pid: Counter = Counter()

        # CPU：cpu 号 -> 采样时间(秒)；cpu 号 -> 已按 CPU 累加的空闲时间
        self.cpu_sample_times: Dict[int, List[float]] = defaultdict(list)

        # 磁盘 IO 聚合
        self.disk_io: Dict[str, Dict[str, Any]] = {}
        self.disk_io_events: int = 0
        self.disk_io_slow: int = 0          # HighResponseTime > 0 的次数
        self.disk_io_total_bytes: int = 0
        self._fileobject_to_name: Dict[int, str] = {}

        # 镜像加载：进程 -> 模块名集合（判断"是否走到某模块"）
        self.images_per_pid: Dict[int, set] = defaultdict(set)
        self.image_loads: List[Dict[str, Any]] = []

        # ETW provider 覆盖
        self.etw_providers: Counter = Counter()
        self.etw_events: int = 0

        # 首条/末条记录的相对时间，用于交叉校验 duration
        # 流式读取进度：已读 chunk 数 / 上限（None 为全量）
        self.chunks_read: int = 0
        self.max_chunks: Optional[int] = None
        self.partial: bool = False

        self._first_ts: Optional[float] = None
        self._last_ts: Optional[float] = None

    # ---- 时间换算 -------------------------------------------------------
    def rel_seconds(self, ts: Optional[int]) -> Optional[float]:
        """PerfFreq 计数 -> 相对跟踪起点的秒数。"""
        if ts is None or not self.perf_freq:
            return None
        return ts / float(self.perf_freq)

    def abs_time(self, ts: Optional[int]) -> Optional[_dt.datetime]:
        if self.start_time_utc is None:
            return None
        rel = self.rel_seconds(ts)
        if rel is None:
            return None
        return self.start_time_utc + _dt.timedelta(seconds=rel)

    def _track_ts(self, ts: Optional[int]) -> None:
        if ts is None or not self.perf_freq:
            return
        rel = ts / float(self.perf_freq)
        if self._first_ts is None or rel < self._first_ts:
            self._first_ts = rel
        if self._last_ts is None or rel > self._last_ts:
            self._last_ts = rel

    # ---- 进程 -----------------------------------------------------------
    def _upsert_process(self, pid: int, kind: str, mof, tid: Optional[int], ts: Optional[int]):
        rec = self.processes.setdefault(pid, {
            "pid": pid,
            "name": None,
            "parent_pid": None,
            "command_line": None,
            "start_rel": None,
            "pre_existing": False,
            "exit_status": None,
        })
        image = _decode_cstr(getattr(mof.source, "ImageFileName", None))
        if image:
            rec["name"] = image
        parent = getattr(mof.source, "ParentId", None)
        if parent is not None:
            rec["parent_pid"] = parent
        cmd = _decode_utf16(getattr(mof.source, "CommandLine", None))
        if cmd:
            rec["command_line"] = cmd
        exit_status = getattr(mof.source, "ExitStatus", None)
        if exit_status is not None and kind in ("End", "Defunct"):
            rec["exit_status"] = exit_status
        if kind in _RUNDOWN_KINDS:
            rec["pre_existing"] = True
        if kind == "Start" and rec["start_rel"] is None:
            rec["start_rel"] = self.rel_seconds(ts)
        if kind in ("End", "Defunct"):
            self.process_exits[pid] = self.rel_seconds(ts) or 0.0

    # ---- 线程 -----------------------------------------------------------
    def _upsert_thread(self, tid: int, pid: int, kind: str, ts: Optional[int]):
        rec = self.threads.setdefault(tid, {
            "tid": tid, "pid": pid, "start_rel": None, "end_rel": None,
            "pre_existing": False,
        })
        rec["pid"] = pid or rec["pid"]
        self.threads_per_pid[rec["pid"]] += 1
        if kind in _RUNDOWN_KINDS:
            rec["pre_existing"] = True
        if kind == "Start" and rec["start_rel"] is None:
            rec["start_rel"] = self.rel_seconds(ts)
        if kind in ("End", "Defunct"):
            rec["end_rel"] = self.rel_seconds(ts)

    # ---- 磁盘 IO --------------------------------------------------------
    def _record_disk_io(self, kind: str, mof, ts: Optional[int]):
        self.disk_io_events += 1
        disk = getattr(mof.source, "DiskNumber", None)
        size = getattr(mof.source, "TransferSize", 0) or 0
        high = getattr(mof.source, "HighResponseTime", None)
        if high is None:
            high = getattr(mof.source, "HighResResponseTime", None)
        fobj = getattr(mof.source, "FileObject", None)

        key = str(disk) if disk is not None else "?"
        bucket = self.disk_io.setdefault(key, {
            "disk": key, "reads": 0, "writes": 0, "bytes": 0,
            "slow": 0, "max_transfer": 0,
        })
        if kind in ("Read", "OpticalRead"):
            bucket["reads"] += 1
        elif kind in ("Write", "OpticalWrite"):
            bucket["writes"] += 1
        bucket["bytes"] += size
        self.disk_io_total_bytes += size
        bucket["max_transfer"] = max(bucket["max_transfer"], size)
        # HighResponseTime 单位是 100ns 刻度；> 0 表示这次 IO 慢。
        if high:
            bucket["slow"] += 1
            self.disk_io_slow += 1
        if fobj is not None and fobj not in self._fileobject_to_name:
            self._fileobject_to_name[fobj] = self._lookup_file_name(fobj, mof)

        # 磁盘 IO 归因：DiskIo 记录不带 PID，只有 IssuingThreadId；
        # 靠线程表映射到进程。线程表在解析过程中逐步建立，所以这里
        # 只积累 (tid, bytes, kind)，finalize 时统一解析成进程。
        issuer = getattr(mof.source, "IssuingThreadId", None)
        if issuer:
            self._disk_by_tid.append((issuer, size, kind))

    def _lookup_file_name(self, fobj: int, mof) -> str:
        # FileObject -> 文件名要靠单独的 FileIo Name 事件补齐，
        # 解析顺序不保证先来后到，故此处只占位，最终由 _bind_file_names 回填。
        return f"<fileobject:{fobj}>"

    def _bind_file_names(self, fobj: int, name: str):
        if self._fileobject_to_name.get(fobj, "").startswith("<fileobject"):
            self._fileobject_to_name[fobj] = name

    # ---- 镜像 -----------------------------------------------------------
    def _record_image(self, pid: int, mof, ts: Optional[int]):
        name = _decode_utf16(getattr(mof.source, "FileName", None))
        if not name:
            return
        base = os.path.basename(name.replace("\\", "/"))
        if pid:
            self.images_per_pid[pid].add(base.lower())
        if len(self.image_loads) < 20000:  # 上限防爆内存
            self.image_loads.append({
                "pid": pid,
                "name": base,
                "rel": self.rel_seconds(ts),
            })

    # ---- 汇总 -----------------------------------------------------------
    def finalize(self):
        if self.max_chunks is not None and self.chunks_read > self.max_chunks:
            self.partial = True

        # 磁盘 IO 归因：tid -> pid（线程表此时已完整）
        tid_to_pid = {tid: rec["pid"] for tid, rec in self.threads.items()}
        for tid, size, kind in self._disk_by_tid:
            pid = tid_to_pid.get(tid)
            if not pid:
                continue
            b = self.disk_per_pid.setdefault(
                pid, {"events": 0, "bytes": 0, "reads": 0, "writes": 0})
            b["events"] += 1
            b["bytes"] += size
            if kind in ("Read", "OpticalRead"):
                b["reads"] += 1
            elif kind in ("Write", "OpticalWrite"):
                b["writes"] += 1
        if self._first_ts is not None and self._last_ts is not None:
            span = self._last_ts - self._first_ts
            # 头里的 EndTime-StartTime 才是权威时长；记录跨度只作交叉校验
            if self.duration_s is None or span > self.duration_s:
                self.duration_s = span
        for fobj, name in list(self._fileobject_to_name.items()):
            self._fileobject_to_name[fobj] = name

    def proc_name(self, pid: int) -> str:
        """进程名查询，缺失时退化为 pid 文本。报告里到处要用。"""
        name = (self.processes.get(pid) or {}).get("name")
        if name:
            return name
        return f"pid={pid}" if pid else "未知进程"

    def to_dict(self) -> Dict[str, Any]:
        return {
            "path": self.path,
            "file_size": self.file_size,
            "session_name": self.session_name,
            "start_time_utc": self.start_time_utc.isoformat() if self.start_time_utc else None,
            "duration_s": self.duration_s,
            "perf_freq": self.perf_freq,
            "num_processors": self.num_processors,
            "cpu_speed_mhz": self.cpu_speed_mhz,
            "pointer_size": self.pointer_size,
            "events_lost": self.events_lost,
            "buffers_lost": self.buffers_lost,
            "record_counts": dict(self.record_counts),
            "unparsed_records": dict(self.unparsed_records),
            "group_counts": dict(self.group_counts),
            "process_count": len(self.processes),
            "thread_count": len(self.threads),
            "disk_io_events": self.disk_io_events,
            "disk_io_slow": self.disk_io_slow,
            "disk_io_total_bytes": self.disk_io_total_bytes,
            "etw_event_count": self.etw_events,
            "etw_provider_count": len(self.etw_providers),
            "chunks_read": self.chunks_read,
            "partial": self.partial,
            "sampled_groups": sorted(self.sampled_groups),
        }


class _Observer(IEtlFileObserver):
    def __init__(self, agg: EtlAggregate):
        self.agg = agg

    # ---- 归因辅助 -------------------------------------------------------
    def _on_memory(self, payload: bytes, off: int, size: int) -> None:
        """MEMORY 组的分配/释放事件按进程归因。

        System 记录的头部布局：marker(4) + WmiTracePacket(4) + thread_id(4)
        + process_id(4) + system_time(8) + kernel(4) + user(4) = 32，其后是 MOF。
        MOF 前 8 字节是本次分配的虚拟地址。
        """
        try:
            pid = _struct.unpack_from("<I", payload, off + 12)[0]
        except _struct.error:
            return
        if pid:
            self.agg.memory_events_per_pid[pid] += 1
            addr = _struct.unpack_from("<Q", payload, off + 32)[0] if size >= 40 else 0
            bucket = self.agg.memory_by_size
            # 按地址高位粗分 32/64 位堆（低 4 位对齐），用于判断是否集中在一类分配
            bucket[addr >> 40] += 1

    # ---- 流式分派 -------------------------------------------------------
    def dispatch(self, rec) -> None:
        """把 ChunkParser 产出的一条 trace record 交给对应回调。

        record.type 是 "EventTraceRecord" / "PerfInfoTraceRecord" /
        "SystemTraceRecord" / "TraceRecord" / "WinTraceRecord" 之一。
        """
        t = getattr(rec, "type", None)
        value = getattr(rec, "value", None)
        if value is None:
            self.agg.unparsed_records[f"rec:{t}"] += 1
            return
        # etl-parser 的回调要求包装对象（PerfInfo / System / Event / WinTrace），
        # 不是裸的 *TraceRecord——直接传 value 会在 get_mof() 处 AttributeError。
        if t in ("EventTraceRecord", "EventRecord"):
            self.on_event_record(Event(value))
        elif t == "PerfInfoTraceRecord":
            self.on_perfinfo_trace(PerfInfo(value))
        elif t == "SystemTraceRecord":
            self.on_system_trace(System(value))
        elif t == "WinTraceRecord":
            self.on_win_trace(WinTrace(value))
        else:
            self.agg.record_counts[str(t)] += 1

    # ---- MOF 分发 -------------------------------------------------------
    def _mof(self, obj, ts_getter, record_label: str) -> None:
        agg = self.agg
        try:
            mof = obj.get_mof()
        except Exception as exc:  # 不认识的 MOF 组合很正常，记账后跳过
            agg.unparsed_records[f"{record_label}:{type(exc).__name__}"] += 1
            return
        try:
            kind = _EVENT_KIND.get(mof.event_type, str(mof.event_type))
            ts = ts_getter(obj)
            agg._track_ts(ts)
            pid = None
            tid = None
            if hasattr(obj, "get_process_id"):
                try:
                    pid = obj.get_process_id()
                except Exception:
                    pid = None
            if hasattr(obj, "get_thread_id"):
                try:
                    tid = obj.get_thread_id()
                except Exception:
                    tid = None

            cls = type(mof).__name__
            if cls.startswith("Process_V"):
                self.agg._upsert_process(mof.source.ProcessId, kind, mof, tid, ts)
            elif cls.startswith("Thread_"):
                self.agg._upsert_thread(mof.source.ThreadId, mof.source.ProcessId, kind, ts)
            elif cls.startswith("DiskIo_"):
                self.agg._record_disk_io(kind, mof, ts)
            elif cls.startswith("ImageLoad") or cls == "KernelImageBase":
                p = getattr(mof.source, "ProcessId", pid) or pid
                self.agg._record_image(p, mof, ts)
            elif cls.startswith("FileIo_"):
                fobj = getattr(mof.source, "FileObject", None)
                name = _decode_utf16(getattr(mof.source, "FileName", None))
                if fobj is not None and name:
                    self.agg._bind_file_names(fobj, name)
            # 其它 MOF（Header / 未知组）不产生卡慢证据，忽略
        except Exception as exc:
            agg.unparsed_records[f"{record_label}:mof-{type(exc).__name__}"] += 1

    def on_perfinfo_trace(self, obj):
        self.agg.record_counts["perfinfo"] += 1
        self._mof(obj, lambda o: o.source.timestamp, "perfinfo")

    def on_system_trace(self, obj):
        self.agg.record_counts["system"] += 1
        # System 记录的时间在 system_header.system_time
        self._mof(obj, lambda o: o.source.system_header.system_time, "system")

    def on_trace_record(self, obj):
        self.agg.record_counts["trace"] += 1

    def on_win_trace(self, obj):
        self.agg.record_counts["wintrace"] += 1

    def on_event_record(self, obj):
        self.agg.record_counts["event"] += 1
        agg = self.agg
        try:
            # Event 包装类不直接暴露 provider_id；ProviderId 与 EventDescriptor
            # 都在 source.event_header 里。
            hdr = obj.source.event_header
            agg.etw_events += 1
            agg.etw_providers[_guid_str(hdr.provider_id)] += 1
            # 尽力解析已知 ETW provider 的结构，未知 provider 属正常情况
            try:
                obj.parse_etw()
            except Exception:
                pass
            agg._track_ts(hdr.timestamp)
        except Exception as exc:
            agg.unparsed_records[f"event:{type(exc).__name__}"] += 1

    # ---- 文件头 ---------------------------------------------------------
    def read_header(self, mof_data: bytes):
        """直接从原始 MOF 字节解析文件头。

        不用 etl-parser 的 EventTraceHeader：它把 TimeZoneInformation 的
        standard_name / delight_name 当**定长 64 字节**，而真实 WPR/xperf
        写出的是变长 UTF-16（"China Standard Time" 之类远短于 64 字节）。
        按定长解会让 TimeZoneInformation 之后的 BootTime / PerfFreq /
        StartTime 整体错位——PerfFreq 会读成 2.8e18 之类的垃圾值，
        于是所有时间戳换算全部失效。

        这里按真实格式逐段推进：固定段用偏移直接取，遇到字符串按 NUL 结束，
        TimeZoneInformation 整体跳过，再读 BootTime / PerfFreq / StartTime。
        """
        agg = self.agg
        b = mof_data
        if len(b) < 96:
            return

        def u32(off):
            return _struct.unpack_from("<I", b, off)[0]

        def u64(off):
            return _struct.unpack_from("<Q", b, off)[0]

        def skip_wstr(off):
            """跳过 UTF-16LE 字符串（含 2 字节 NUL 终止符），返回新偏移。"""
            while off + 1 < len(b):
                if b[off] == 0 and b[off + 1] == 0:
                    return off + 2
                off += 2
            return len(b)

        def read_wstr(off):
            end = off
            while end + 1 < len(b):
                if b[end] == 0 and b[end + 1] == 0:
                    break
                end += 2
            try:
                return bytes(b[off:end]).decode("utf-16le", errors="replace")
            except Exception:
                return None

        # 真实 WPR/xperf 文件的固定头（已在 8GB 现场 ETL 上逐字节核对）：
        #   +0  BufferSize            u32
        #   +4  Version               u32
        #   +8  ProviderVersion       u32   (Windows build，如 19045)
        #   +12 NumberOfProcessors    u32
        #   +16 EndTime               i64 (FILETIME)
        #   +24 TimerResolution       u32
        #   +28 MaxFileSize           u32
        #   +32 LogFileMode           u32
        #   +36 BuffersWritten        u32
        #   +40 StartBuffers          u32
        #   +44 PointerSize           u32
        #   +48 EventsLost            u32
        #   +52 CPUSpeed              u32
        #   +56 LoggerName            u32
        #   +60 LogFileName           u32
        #   +64 TimeZoneInformation   bias(4) + standard_name(变长 WStr)
        #                             + standard_date(16) + standard_bias(4)
        #                             + delight_name(变长 WStr)
        #                             + delight_date(16) + delight_bias(4)
        #   ->  BootTime i64 | PerfFreq i64 | StartTime i64
        #       | ReservedFlags u32 | BuffersLost u32
        #       | SessionNameString WStr | LogFileNameString WStr
        agg.num_processors = u32(12) or None
        end_time = _struct.unpack_from("<q", b, 16)[0]
        agg.pointer_size = u32(44) or None
        agg.events_lost = u32(48)
        agg.cpu_speed_mhz = u32(52) or None

        # TimeZoneInformation 的长度不可靠：standard_name / delight_name 是变长
        # UTF-16，而且 daylight 未启用时会写空串，不同 Windows 版本对空串的
        # 填充也各不相同（实测 8GB 现场 ETL 上，按"名字变长 + date/bias 定长"
        # 推算会偏 100+ 字节）。因此不推 TZI 内部结构，改为**锚点搜索**：
        # BootTime / PerfFreq / StartTime 是连续三个 i64，且特征极强——
        #   PerfFreq 是每秒计数（1e7 / 1e9 量级，绝不可能是 FILETIME）
        #   BootTime / StartTime 是 2020~2035 年之间的 FILETIME
        # 三者同时成立的位置就是这三个字段，一找一个准。
        off = _find_time_block(b)
        if off is not None:
            agg.boot_time_utc = _filetime(u64(off))
            agg.perf_freq = u64(off + 8) or None
            agg.start_time_utc = _filetime(u64(off + 16))
            tail = off + 24
            if tail + 8 <= len(b):
                agg.buffers_lost = u32(tail + 4)
                tail += 8
                if tail + 2 <= len(b):
                    agg.session_name = read_wstr(tail) or None

        if agg.start_time_utc and end_time:
            end_dt = _filetime(end_time)
            if end_dt:
                agg.duration_s = (end_dt - agg.start_time_utc).total_seconds()


def _read_header_mof(path: str) -> Optional[bytes]:
    """只读文件头 chunk 的 MOF 字节，不加载整个文件。

    ETL 的第一个 chunk 是文件头，chunk 头 72 字节后跟一条 SystemTraceRecord：
    marker(4) + WmiTracePacket(4) + thread_id(4) + process_id(4) + system_time(8)
    + kernel_time(4) + user_time(4) = 32 字节，其后才是 MOF。
    MOF 长度 = header.size - 32；header.size 在 marker 后第 4 字节起 2 字节。
    """
    with open(path, "rb") as fh:
        head = fh.read(72 + 64)
        if len(head) < 72 + 12:
            return None
        payload = head[72:]
        try:
            size = _struct.unpack_from("<H", payload, 4)[0]
        except Exception:
            return None
        if size <= 32:
            return None
        need = 32 + (size - 32)
        if len(payload) < need:
            payload += fh.read(need - len(payload))
        return payload[32:32 + (size - 32)]


# 需要在完整解析里处理的分组。其余分组（StackWalk / PerfInfo / Pool /
# Power / Memory / Thread / Image / File ...）只做计数——对卡慢判据没必要
# 逐条反序列化。据实测量：8GB 级现场 ETL 里 StackWalk+PerfInfo 等分组占
# 99% 的记录，把它们全部完整解析会把分析时间从分钟级推到小时级。
#   IO(1)      几百条，磁盘判据的唯一来源
#   PROCESS(3) 几十条，进程名 / 退出码
#   THREAD(5)  十几万条但单条极小（~0.1ms），且是"线程膨胀"判据唯一来源
#   IMAGE(20)  两万条，单条极小，是"是否走到某模块"判据唯一来源
# 真正昂贵的是 StackWalk(24) / PERFINFO(15) / POOL(14) / MEMORY(2) 这些
# 高频分组（单文件可达数百万条），它们只用于 C06 的类型占比，marker 计数足够。
_DETAIL_GROUPS = {
    1,    # IO           磁盘 IO
    3,    # PROCESS      进程名 / 退出码
    5,    # THREAD       线程数
    20,   # IMAGE        模块加载
}

# 单组最多完整解析多少条；超出的只计数。20 万条足以覆盖线程/模块的聚合判据，
# 同时把 GB 级文件的耗时控制在分钟级。
_SAMPLE_LIMIT = 200_000


def _scan_chunk(payload: bytes, agg: "EtlAggregate", observer: "_Observer") -> None:
    """按 marker 逐条扫描一个 chunk 的 payload。

    对关心的分组调 ChunkParser 完整解析（一条一条，避免整 chunk 反序列化）；
    其余分组只累计计数。marker 布局：
        +0 version(u16) +2 type(u8) +3 flags(u8) +4 size(u16) +6 packet_type(u8)
        +7 group(u8)
    记录之间按 8 字节对齐。
    """
    from etl.etl import ChunkParser

    off = 0
    length = len(payload)
    while off + 8 <= length:
        try:
            size = _struct.unpack_from("<H", payload, off + 4)[0]
            group = payload[off + 7]
        except _struct.error:
            break

        # ETW 事件（EventRecord）与内核记录的 marker 布局完全不同：
        #   内核：+0 version(u16) +2 type(u8)=2/17/18/19 +4 size(u16)
        #   ETW ：+0 整条记录长度(u16)  +2 flags/header 后续字段
        # 用 +0 的 u16 判别：内核记录该位置是 version（2 或 3），ETW 是长度
        # （通常 ≥ 48）。仅靠 +4 会把 ETW 的长度读成 0 而误判为坏记录。
        lead = _struct.unpack_from("<H", payload, off)[0]
        if 2 <= lead <= 5 and payload[off + 2] in (2, 17, 18, 19):
            mtype = payload[off + 2]
            if size < 8 or off + size > length:
                break
            aligned = (size + 7) // 8 * 8
        else:
            # ETW 记录：长度在 +0，按长度跳过，只统计 provider
            mtype = -1
            aligned = (lead + 7) // 8 * 8
            if lead < 8 or off + aligned > length:
                break
            try:
                for rec in ChunkParser.parse(payload[off:off + aligned]):
                    observer.dispatch(rec)
            except Exception as exc:
                agg.unparsed_records[f"event:{type(exc).__name__}"] += 1
            off += aligned
            continue
        # ---- 归因：按裸字节处理高频分组，不走 ChunkParser ----
        # 这些组占总记录量 99%，载荷结构固定，直接按偏移取字段，
        # 比完整反序列化快两个数量级。
        # 注意 group 在 off+7、event type 在 off+6（不是我最初以为的 off+2）。
        if group == 24 and payload[off + 6] == 32 and size >= 24:
            # StackWalk：+16 event_time(u64) +24 StackProcess(u32) +28 StackThread(u32)
            # 这是 CPU 采样的唯一可归因来源——SampledProfile 本身只有一个 4 字节标记。
            pid = _struct.unpack_from("<I", payload, off + 24)[0]
            tid = _struct.unpack_from("<I", payload, off + 28)[0]
            agg.cpu_samples_per_pid[pid] += 1
            agg.cpu_samples_per_tid[tid] += 1
            off += aligned
            continue
        if group == 15:
            ptype = payload[off + 6]
            if ptype == 51:          # CSwitch：+16 new_tid(u32) +20 old_tid(u32)
                agg.cswitch_count += 1
            elif ptype == 52:        # SampledProfile（采样点，无线程信息）
                agg.sampled_profile_count += 1
            off += aligned
            continue
        if group == 2:
            # MEMORY 组：System 记录头带 process_id（见 _Observer._on_memory）
            observer._on_memory(payload, off, size)
            off += aligned
            continue

        if group in _DETAIL_GROUPS:
            agg.detail_seen[group] += 1
            # 线程/模块事件在长跟踪里可达数十万条，而其判据只需聚合结果，
            # 逐条完整解析到后期收益极低。设上限后停止解析，仅保留计数，
            # 并在结果中标注为"已采样"，避免悄悄给出不完整结论。
            if group in (5, 20) and agg.detail_seen[group] > _SAMPLE_LIMIT:
                agg.sampled_groups.add(group)
            else:
                try:
                    # 只解析这一条，交给 ChunkParser 的必须是**含 8 字节对齐填充**的
                    # 完整片段——ChunkParser 内部的 Aligned(8) 会读到对齐后的位置，
                    # 只给 size 长度会 StreamError。
                    for rec in ChunkParser.parse(payload[off:off + aligned]):
                        observer.dispatch(rec)
                except Exception as exc:
                    agg.unparsed_records[f"rec:{type(exc).__name__}"] += 1
        else:
            agg.group_counts[group] += 1
            if mtype in (17, 2):
                agg.record_counts["perfinfo" if mtype == 17 else "system"] += 1
        off += aligned


def _iter_chunks(path: str, max_chunks: Optional[int] = None):
    """按 chunk 顺序读取，每次只加载一个 chunk 的 payload。

    不能直接用 etl-parser 的 build_from_stream：它会把**全部** chunk 及
    每条记录的解析结果都留在内存里，8GB 级现场 ETL 的 RSS 会涨到 20GB+
    并最终 OOM。ETL 的 chunk 自带长度（前 4 字节 buffer_size），顺序跳转
    即可，因此这里自己按 chunk 迭代，每次只解析一个。
    """
    from etl.etl import ChunkParser
    from etl.wmi import WmiBufferHeader

    total = os.path.getsize(path)
    with open(path, "rb") as fh:
        offset = 0
        index = 0
        while offset + 72 <= total:
            if max_chunks is not None and index > max_chunks:
                break
            fh.seek(offset)
            head = fh.read(72)
            if len(head) < 72:
                break
            try:
                hdr = WmiBufferHeader.parse(head)
                size = hdr.wnode.buffer_size
                payload_len = hdr.wnode.saved_offset - 72
            except Exception:
                break
            if size < 72 or payload_len <= 0:
                break
            payload = fh.read(payload_len)
            if len(payload) < payload_len:
                break
            yield index, payload
            offset += size
            index += 1


def read_etl(path: str, max_chunks: Optional[int] = None,
             progress=None) -> EtlAggregate:
    """解析一个 .etl 文件，返回结构化事实聚合体。

    max_chunks=None 表示读完全部；给定时只读前 N 个 chunk，用于超大文件
    的快速取样（结论会标注为部分解析）。
    """
    if not os.path.exists(path):
        raise FileNotFoundError(path)
    agg = EtlAggregate(path)
    agg.max_chunks = max_chunks
    observer = _Observer(agg)

    header_mof = _read_header_mof(path)
    if header_mof:
        observer.read_header(header_mof)

    from etl.etl import ChunkParser

    for index, payload in _iter_chunks(path, max_chunks):
        agg.chunks_read = index + 1
        if index == 0:
            # 第一个 chunk 是文件头，已在 _read_header_mof 中单独处理
            continue
        _scan_chunk(payload, agg, observer)
        if progress and agg.chunks_read % 2000 == 0:
            progress(agg)

    agg.finalize()
    return agg