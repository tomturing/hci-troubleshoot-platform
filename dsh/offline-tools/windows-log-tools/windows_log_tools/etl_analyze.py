"""Windows ETL（WPR/xperf）跟踪的有界离线解析。"""

from __future__ import annotations

import json
import os
import struct
import time
from collections import Counter
from datetime import UTC, datetime, timedelta
from typing import Any

from .common import (
    bounded_facts,
    bounded_int,
    clean_text,
    iso_utc,
    parse_iso_utc,
    ratio,
)

ETL_HEADER_SIZE = 72
MAX_CHUNK_BYTES = 64 * 1024 * 1024
SAMPLE_LIMIT = 200_000
DISK_EVENT_LIMIT = 500_000
MAX_DISK_BY_THREAD = 1_000_000

EVENT_KIND = {
    0: "Name",
    1: "Start",
    2: "End",
    3: "DCStart",
    4: "DCEnd",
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
RUNDOWN_KINDS = {"DCStart", "DCEnd"}
DETAIL_GROUPS = {1, 3, 5, 20}
GROUP_NAMES = {
    0: "header",
    1: "io",
    2: "memory",
    3: "process",
    4: "file",
    5: "thread",
    6: "tcpip",
    8: "udpip",
    9: "registry",
    14: "pool",
    15: "perfinfo",
    20: "image",
    24: "stackwalk",
    25: "dpc",
}


def _decode_utf16(raw: Any) -> str | None:
    if raw is None:
        return None
    try:
        data = bytes(raw.string)
        if data.endswith(b"\x00\x00"):
            data = data[:-2]
        return data.decode("utf-16le", errors="replace").rstrip("\x00")
    except Exception:
        return None


def _decode_cstr(raw: Any) -> str | None:
    if raw is None:
        return None
    try:
        data = bytes(raw.string)
        if data.endswith(b"\x00"):
            data = data[:-1]
        return data.decode("utf-8", errors="replace").rstrip("\x00")
    except Exception:
        return None


def _filetime(ns100: int | None) -> datetime | None:
    if not ns100:
        return None
    try:
        return datetime(1601, 1, 1, tzinfo=UTC) + timedelta(microseconds=ns100 / 10)
    except (OverflowError, ValueError):
        return None


def _find_time_block(buffer: bytes) -> int | None:
    def is_filetime(value: int) -> bool:
        return 0x01D0_0000_0000_0000 <= value <= 0x01E5_0000_0000_0000

    def is_perf_freq(value: int) -> bool:
        return 10_000_000 <= value <= 100_000_000

    for offset in range(64, len(buffer) - 24, 4):
        try:
            boot, freq, start = struct.unpack_from("<QQQ", buffer, offset)
        except struct.error:
            break
        if is_filetime(boot) and is_perf_freq(freq) and is_filetime(start):
            return offset
    return None


def _guid_from_bytes(raw: bytes) -> str:
    data1, data2, data3 = struct.unpack_from("<IHH", raw, 0)
    data4 = raw[8:16]
    return f"{{{data1:08X}-{data2:04X}-{data3:04X}-{data4[0]:02X}{data4[1]:02X}-{data4[2:8].hex().upper()}}}"


def _read_wstr(buffer: bytes, offset: int) -> str | None:
    end = offset
    while end + 1 < len(buffer):
        if buffer[end] == 0 and buffer[end + 1] == 0:
            break
        end += 2
    try:
        return buffer[offset:end].decode("utf-16le", errors="replace")
    except Exception:
        return None


def _parse_header(mof_data: bytes, file_size: int) -> dict[str, Any]:
    meta: dict[str, Any] = {
        "session_name": None,
        "start_time_utc": None,
        "end_time_utc": None,
        "duration_s": None,
        "perf_freq": None,
        "num_processors": None,
        "cpu_speed_mhz": None,
        "pointer_size": None,
        "events_lost": 0,
        "buffers_lost": 0,
        "boot_time_utc": None,
        "file_size_bytes": file_size,
    }
    if len(mof_data) < 96:
        return meta

    def u32(offset: int) -> int:
        return struct.unpack_from("<I", mof_data, offset)[0]

    def u64(offset: int) -> int:
        return struct.unpack_from("<Q", mof_data, offset)[0]

    meta["num_processors"] = u32(12) or None
    end_raw = struct.unpack_from("<q", mof_data, 16)[0]
    meta["end_time_utc"] = _filetime(end_raw)
    meta["pointer_size"] = u32(44) or None
    meta["events_lost"] = u32(48)
    meta["cpu_speed_mhz"] = u32(52) or None

    offset = _find_time_block(mof_data)
    if offset is not None:
        meta["boot_time_utc"] = _filetime(u64(offset))
        meta["perf_freq"] = u64(offset + 8) or None
        meta["start_time_utc"] = _filetime(u64(offset + 16))
        tail = offset + 24
        if tail + 8 <= len(mof_data):
            meta["buffers_lost"] = u32(tail + 4)
            tail += 8
            if tail + 2 <= len(mof_data):
                meta["session_name"] = _read_wstr(mof_data, tail) or None
    if meta["start_time_utc"] and meta["end_time_utc"]:
        seconds = (meta["end_time_utc"] - meta["start_time_utc"]).total_seconds()
        if seconds >= 0:
            meta["duration_s"] = round(seconds, 6)
    return meta


def _read_header_mof(path: str) -> bytes | None:
    with open(path, "rb") as handle:
        head = handle.read(ETL_HEADER_SIZE + 64)
        if len(head) < ETL_HEADER_SIZE + 12:
            return None
        payload = head[ETL_HEADER_SIZE:]
        try:
            size = struct.unpack_from("<H", payload, 4)[0]
        except struct.error:
            return None
        if size <= 32:
            return None
        need = size
        if len(payload) < need:
            payload += handle.read(need - len(payload))
        return payload[32:need]


def _parse_options(raw: dict[str, Any]) -> dict[str, Any]:
    start_time = parse_iso_utc(raw.get("start_time"), "start_time")
    end_time = parse_iso_utc(raw.get("end_time"), "end_time")
    if start_time and end_time and start_time > end_time:
        raise ValueError("start_time must not be later than end_time")
    return {
        "start_time": start_time,
        "end_time": end_time,
        "max_chunks": None
        if raw.get("max_chunks") is None
        else bounded_int(raw.get("max_chunks"), 0, 1, 200_000, "max_chunks"),
        "deadline_s": bounded_int(raw.get("deadline_s"), 80, 1, 150, "deadline_s"),
    }


class _Aggregate:
    def __init__(self, path: str, file_size: int, meta: dict[str, Any], options: dict[str, Any]):
        self.path = path
        self.file_size = file_size
        self.meta = meta
        self.perf_freq = meta.get("perf_freq")
        self.start_time_utc: datetime | None = meta.get("start_time_utc")
        self.boot_time_utc: datetime | None = meta.get("boot_time_utc")
        self.boot_offset_s = (
            (self.start_time_utc - self.boot_time_utc).total_seconds()
            if self.start_time_utc is not None and self.boot_time_utc is not None
            else None
        )
        self.timestamp_basis = "boot_qpc" if self.boot_offset_s is not None else "trace_relative"
        self.options = options
        self.window_start: datetime | None = options["start_time"]
        self.window_end: datetime | None = options["end_time"]
        self.window_start_rel = self._window_relative(self.window_start)
        self.window_end_rel = self._window_relative(self.window_end)
        self.window_active = bool(self.window_start or self.window_end)

        self.record_counts: Counter[str] = Counter()
        self.unparsed_records: Counter[str] = Counter()
        self.group_counts: Counter[int] = Counter()
        self.detail_seen: Counter[int] = Counter()
        self.sampled_groups: set[int] = set()
        self.events_outside_window = 0
        self.unknown_timestamp_events = 0
        self.chunks_scanned = 0
        self.bytes_scanned = 0

        self.processes: dict[int, dict[str, Any]] = {}
        self.threads: dict[int, dict[str, Any]] = {}
        self.threads_per_pid: Counter[int] = Counter()
        self.disk_per_pid: dict[int, dict[str, int]] = {}

        self.cpu_samples_per_pid: Counter[int] = Counter()
        self.cpu_samples_per_tid: Counter[int] = Counter()
        self.cswitch_count = 0
        self.sampled_profile_count = 0
        self.stackwalk_samples = 0
        self.memory_events_per_pid: Counter[int] = Counter()
        self.memory_by_region: Counter[int] = Counter()

        self.disk_io: dict[str, dict[str, int]] = {}
        self.disk_io_events = 0
        self.disk_io_slow = 0
        self.disk_io_total_bytes = 0
        self._disk_by_tid: list[tuple[int, int, str]] = []
        self.disk_events_truncated = False

        self.module_counts: Counter[str] = Counter()
        self.image_load_events = 0
        self.modules_truncated = False

        self.etw_providers: Counter[str] = Counter()
        self.etw_events = 0

    def _window_relative(self, value: datetime | None) -> float | None:
        if value is None or self.start_time_utc is None:
            return None
        return (value - self.start_time_utc).total_seconds()

    def rel_seconds(self, raw_ts: int | None) -> float | None:
        if raw_ts is None or not self.perf_freq:
            return None
        relative = float(raw_ts) / float(self.perf_freq)
        if self.boot_offset_s is not None:
            relative -= self.boot_offset_s
        return relative

    def abs_time(self, raw_ts: int | None) -> datetime | None:
        if raw_ts is None or not self.perf_freq:
            return None
        if self.boot_time_utc is not None:
            return self.boot_time_utc + timedelta(seconds=float(raw_ts) / float(self.perf_freq))
        if self.start_time_utc is None:
            return None
        return self.start_time_utc + timedelta(seconds=float(raw_ts) / float(self.perf_freq))

    def in_window(self, raw_ts: int | None) -> bool:
        if not self.window_active:
            return True
        if raw_ts is None:
            self.unknown_timestamp_events += 1
            return True
        rel = self.rel_seconds(raw_ts)
        if rel is None:
            self.unknown_timestamp_events += 1
            return True
        if self.window_start_rel is not None and rel < self.window_start_rel:
            self.events_outside_window += 1
            return False
        if self.window_end_rel is not None and rel > self.window_end_rel:
            self.events_outside_window += 1
            return False
        return True

    def _upsert_process(self, pid: int, kind: str, mof: Any, raw_ts: int | None) -> None:
        record = self.processes.setdefault(
            pid,
            {
                "pid": pid,
                "name": None,
                "parent_pid": None,
                "command_line": None,
                "start_rel_s": None,
                "end_rel_s": None,
                "pre_existing": False,
                "exit_status": None,
            },
        )
        image = _decode_cstr(getattr(mof.source, "ImageFileName", None))
        if image:
            record["name"] = clean_text(image, 200)
        parent = getattr(mof.source, "ParentId", None)
        if parent is not None:
            record["parent_pid"] = int(parent)
        command = _decode_utf16(getattr(mof.source, "CommandLine", None))
        if command:
            record["command_line"] = clean_text(command, 500)
        exit_status = getattr(mof.source, "ExitStatus", None)
        if exit_status is not None and kind in ("End", "Defunct"):
            record["exit_status"] = int(exit_status)
        if kind in RUNDOWN_KINDS:
            record["pre_existing"] = True
        if kind == "Start" and record["start_rel_s"] is None:
            record["start_rel_s"] = self.rel_seconds(raw_ts)
        if kind in ("End", "Defunct"):
            record["end_rel_s"] = self.rel_seconds(raw_ts)

    def _upsert_thread(self, tid: int, pid: int, kind: str, raw_ts: int | None) -> None:
        created = tid not in self.threads
        record = self.threads.setdefault(
            tid,
            {
                "tid": tid,
                "pid": pid,
                "start_rel_s": None,
                "end_rel_s": None,
                "pre_existing": False,
            },
        )
        if pid:
            record["pid"] = pid
        if created and record["pid"]:
            self.threads_per_pid[record["pid"]] += 1
        if kind in RUNDOWN_KINDS:
            record["pre_existing"] = True
        if kind == "Start" and record["start_rel_s"] is None:
            record["start_rel_s"] = self.rel_seconds(raw_ts)
        if kind in ("End", "Defunct"):
            record["end_rel_s"] = self.rel_seconds(raw_ts)

    def _record_disk_io(self, kind: str, mof: Any, raw_ts: int | None) -> None:
        if not self.in_window(raw_ts):
            return
        self.disk_io_events += 1
        disk = getattr(mof.source, "DiskNumber", None)
        size = int(getattr(mof.source, "TransferSize", 0) or 0)
        high = getattr(mof.source, "HighResponseTime", None)
        if high is None:
            high = getattr(mof.source, "HighResResponseTime", None)
        key = str(disk) if disk is not None else "?"
        bucket = self.disk_io.setdefault(
            key,
            {
                "disk": key,
                "events": 0,
                "reads": 0,
                "writes": 0,
                "flushes": 0,
                "bytes": 0,
                "slow_events": 0,
                "max_transfer_bytes": 0,
            },
        )
        if kind in ("Read", "OpticalRead"):
            bucket["reads"] += 1
        elif kind in ("Write", "OpticalWrite"):
            bucket["writes"] += 1
        else:
            bucket["flushes"] += 1
        bucket["events"] += 1
        bucket["bytes"] += size
        bucket["max_transfer_bytes"] = max(bucket["max_transfer_bytes"], size)
        self.disk_io_total_bytes += size
        if high:
            bucket["slow_events"] += 1
            self.disk_io_slow += 1
        issuer = getattr(mof.source, "IssuingThreadId", None)
        if issuer:
            if len(self._disk_by_tid) < MAX_DISK_BY_THREAD:
                self._disk_by_tid.append((int(issuer), size, kind))
            else:
                self.disk_events_truncated = True

    def _record_image(self, pid: int, mof: Any, raw_ts: int | None) -> None:
        if not self.in_window(raw_ts):
            return
        name = _decode_utf16(getattr(mof.source, "FileName", None))
        if not name:
            return
        base = name.replace("\\", "/").rsplit("/", 1)[-1].strip().lower()
        if not base:
            return
        self.image_load_events += 1
        if self.image_load_events <= SAMPLE_LIMIT:
            self.module_counts[clean_text(base, 200)] += 1
        else:
            self.modules_truncated = True

    def _on_memory(self, payload: bytes, offset: int, size: int) -> None:
        try:
            pid = struct.unpack_from("<I", payload, offset + 12)[0]
            raw_ts = struct.unpack_from("<Q", payload, offset + 16)[0] if size >= 24 else None
        except struct.error:
            return
        if not pid or not self.in_window(raw_ts):
            return
        self.memory_events_per_pid[pid] += 1
        address = struct.unpack_from("<Q", payload, offset + 32)[0] if size >= 40 else 0
        self.memory_by_region[address >> 40] += 1

    def finalize(self) -> None:
        tid_to_pid = {tid: record["pid"] for tid, record in self.threads.items()}
        for tid, size, kind in self._disk_by_tid:
            pid = tid_to_pid.get(tid)
            if not pid:
                continue
            bucket = self.disk_per_pid.setdefault(pid, {"events": 0, "bytes": 0, "reads": 0, "writes": 0})
            bucket["events"] += 1
            bucket["bytes"] += size
            if kind in ("Read", "OpticalRead"):
                bucket["reads"] += 1
            elif kind in ("Write", "OpticalWrite"):
                bucket["writes"] += 1

    def name_for(self, pid: int) -> str:
        record = self.processes.get(pid) or {}
        return record.get("name") or (f"pid={pid}" if pid else "unknown")

    def _process_fact(self, pid: int, **extra: Any) -> dict[str, Any]:
        record = self.processes.get(pid) or {}
        return {
            "pid": pid,
            "name": self.name_for(pid),
            "parent_pid": record.get("parent_pid"),
            "start_rel_s": None if record.get("start_rel_s") is None else round(record["start_rel_s"], 6),
            "end_rel_s": None if record.get("end_rel_s") is None else round(record["end_rel_s"], 6),
            "exit_status": record.get("exit_status"),
            "pre_existing": bool(record.get("pre_existing", False)),
            "threads": int(self.threads_per_pid.get(pid, 0)),
            **extra,
        }


class _Observer:
    def __init__(self, aggregate: _Aggregate):
        self.aggregate = aggregate

    def on_perfinfo_container(self, container: Any) -> None:
        from etl.perf import PerfInfo

        self.aggregate.record_counts["perfinfo"] += 1
        self._mof(PerfInfo(container), lambda item: item.source.timestamp, "perfinfo")

    def on_system_container(self, container: Any) -> None:
        from etl.system import System

        self.aggregate.record_counts["system"] += 1
        self._mof(System(container), lambda item: item.source.system_header.system_time, "system")

    def on_event_header(self, raw_timestamp: int, provider_guid: str) -> None:
        self.aggregate.record_counts["event"] += 1
        if not self.aggregate.in_window(raw_timestamp):
            return
        self.aggregate.etw_events += 1
        self.aggregate.etw_providers[provider_guid] += 1

    def _mof(self, obj: Any, timestamp_getter: Any, label: str) -> None:
        aggregate = self.aggregate
        try:
            mof = obj.get_mof()
        except Exception as exc:
            aggregate.unparsed_records[f"{label}:{type(exc).__name__}"] += 1
            return
        try:
            kind = EVENT_KIND.get(mof.event_type, str(mof.event_type))
            raw_ts = timestamp_getter(obj)
            pid = obj.get_process_id() if hasattr(obj, "get_process_id") else None
            class_name = type(mof).__name__
            if class_name.startswith("Process_V"):
                aggregate._upsert_process(int(mof.source.ProcessId), kind, mof, raw_ts)
            elif class_name.startswith("Thread_"):
                aggregate._upsert_thread(int(mof.source.ThreadId), int(mof.source.ProcessId), kind, raw_ts)
            elif class_name.startswith("DiskIo_"):
                aggregate._record_disk_io(kind, mof, raw_ts)
            elif class_name.startswith("ImageLoad") or class_name == "KernelImageBase":
                image_pid = int(getattr(mof.source, "ProcessId", pid) or pid or 0)
                aggregate._record_image(image_pid, mof, raw_ts)
        except Exception as exc:
            aggregate.unparsed_records[f"{label}:mof-{type(exc).__name__}"] += 1


def _scan_chunk(payload: bytes, aggregate: _Aggregate, observer: _Observer) -> None:
    from etl.perf import PerfInfoTraceRecord
    from etl.system import SystemTraceRecord

    offset = 0
    length = len(payload)
    while offset + 8 <= length:
        header = payload[offset : offset + 8]
        lead = struct.unpack_from("<H", header, 0)[0]
        size = struct.unpack_from("<H", header, 4)[0]
        marker_type = payload[offset + 2]
        if 2 <= lead <= 5 and marker_type in (1, 2, 3, 4, 17, 18, 19):
            mtype = marker_type
            group = payload[offset + 7]
            if size < 8 or offset + size > length:
                break
            aligned = (size + 7) // 8 * 8
            if offset + aligned > length:
                break
            aggregate.group_counts[group] += 1
            raw_ts = None
            if size >= 24:
                raw_ts = struct.unpack_from("<Q", payload, offset + (8 if mtype == 17 else 16))[0]
            if group == 24 and payload[offset + 6] == 32 and size >= 32:
                aggregate.stackwalk_samples += 1
                if aggregate.in_window(raw_ts):
                    pid = struct.unpack_from("<I", payload, offset + 24)[0]
                    tid = struct.unpack_from("<I", payload, offset + 28)[0]
                    aggregate.cpu_samples_per_pid[pid] += 1
                    aggregate.cpu_samples_per_tid[tid] += 1
            elif group == 15:
                ptype = payload[offset + 6]
                if aggregate.in_window(raw_ts):
                    if ptype == 51:
                        aggregate.cswitch_count += 1
                    elif ptype == 52:
                        aggregate.sampled_profile_count += 1
            elif group == 2:
                observer.aggregate._on_memory(payload, offset, size)
            elif group in DETAIL_GROUPS:
                aggregate.detail_seen[group] += 1
                limit = DISK_EVENT_LIMIT if group == 1 else SAMPLE_LIMIT
                if aggregate.detail_seen[group] > limit:
                    aggregate.sampled_groups.add(group)
                else:
                    try:
                        fragment = payload[offset : offset + aligned]
                        if mtype == 17:
                            observer.on_perfinfo_container(PerfInfoTraceRecord.parse(fragment))
                        elif mtype in (1, 2, 3, 4):
                            observer.on_system_container(SystemTraceRecord.parse(fragment))
                        else:
                            aggregate.unparsed_records[f"rec:marker-{mtype}"] += 1
                    except Exception as exc:
                        aggregate.unparsed_records[f"rec:{type(exc).__name__}"] += 1
            else:
                if mtype == 17:
                    aggregate.record_counts["perfinfo"] += 1
                elif mtype in (1, 2, 3, 4):
                    aggregate.record_counts["system"] += 1
            offset += aligned
            continue

        # ETW EventRecord 以总长度开头；直接读取事件头中的 QPC 时间戳与 provider GUID，
        # 避免加载 etl.parsers.etw 下数百个不需要的 provider 解析器。
        aligned = (lead + 7) // 8 * 8
        if lead < 8 or offset + aligned > length:
            break
        if lead >= 80 and marker_type in (0x12, 0x13) and payload[offset + 3] == 0xC0:
            try:
                raw_ts = struct.unpack_from("<Q", payload, offset + 16)[0]
                provider_guid = _guid_from_bytes(payload[offset + 24 : offset + 40])
                observer.on_event_header(raw_ts, provider_guid)
            except Exception as exc:
                aggregate.unparsed_records[f"event:{type(exc).__name__}"] += 1
        else:
            aggregate.record_counts["raw_non_event"] += 1
        offset += aligned


def _fact_process(prefix: str, item: dict[str, Any], metric_key: str, metric_value: Any) -> str:
    return (
        f"{prefix} name={json.dumps(item.get('name') or '', ensure_ascii=False)} pid={item.get('pid')}"
        f" {metric_key}={metric_value} threads={item.get('threads', 0)}"
        f" parent_pid={item.get('parent_pid') if item.get('parent_pid') is not None else '?'}"
        f" exit_status={item.get('exit_status') if item.get('exit_status') is not None else '?'}"
    )


def analyze_etl(path: str, raw_options: dict[str, Any] | None = None) -> dict[str, Any]:
    """解析一个 ETL 文件并输出有界的事实摘要，不做根因判决。"""
    options = _parse_options(raw_options or {})
    started = time.monotonic()
    deadline = started + options["deadline_s"]
    file_size = os.path.getsize(path)
    base = {
        "schema_version": 1,
        "format": "etl",
        "parser": {"name": "etl-parser", "version": "1.0.1"},
        "filters": {
            "start_time": iso_utc(options["start_time"]),
            "end_time": iso_utc(options["end_time"]),
            "max_chunks": options["max_chunks"],
        },
    }
    if file_size == 0:
        return {
            **base,
            "status": "empty",
            "summary": {},
            "coverage": {"file_size_bytes": 0, "parse_errors": 0, "deadline_reached": False},
            "limitations": ["Source file is empty"],
            "facts": [],
        }

    try:
        import etl.parsers.kernel  # noqa: F401
        from etl.perf import PerfInfoTraceRecord  # noqa: F401
        from etl.system import SystemTraceRecord  # noqa: F401
        from etl.wmi import WmiBufferHeader
    except ImportError as exc:
        return {
            **base,
            "status": "unavailable",
            "summary": {},
            "coverage": {"file_size_bytes": file_size, "parse_errors": 0, "deadline_reached": False},
            "limitations": [f"etl-parser is unavailable: {clean_text(exc, 240)}"],
            "facts": [],
        }

    header_mof = _read_header_mof(path)
    if not header_mof or len(header_mof) < 96:
        return {
            **base,
            "status": "parser_failed",
            "summary": {},
            "coverage": {"file_size_bytes": file_size, "parse_errors": 1, "deadline_reached": False},
            "limitations": ["ETL file header could not be parsed"],
            "facts": [],
        }
    meta = _parse_header(header_mof, file_size)
    if (options["start_time"] or options["end_time"]) and (
        meta.get("start_time_utc") is None or not meta.get("perf_freq")
    ):
        return {
            **base,
            "status": "parser_failed",
            "summary": {},
            "coverage": {"file_size_bytes": file_size, "parse_errors": 1, "deadline_reached": False},
            "limitations": ["ETL trace start time or PerfFreq is unavailable; time-window filtering cannot be applied"],
            "facts": [],
        }

    aggregate = _Aggregate(path, file_size, meta, options)
    observer = _Observer(aggregate)
    limitations: list[str] = []
    stop_reason: str | None = None
    chunk_parse_errors = 0
    chunk_index = 0
    offset = 0
    try:
        with open(path, "rb") as handle:
            while offset + ETL_HEADER_SIZE <= file_size:
                if options["max_chunks"] is not None and chunk_index >= options["max_chunks"]:
                    stop_reason = "max_chunks"
                    break
                if time.monotonic() >= deadline:
                    stop_reason = "deadline"
                    break
                handle.seek(offset)
                head = handle.read(ETL_HEADER_SIZE)
                if len(head) < ETL_HEADER_SIZE:
                    stop_reason = "truncated_chunk_header"
                    break
                try:
                    buffer_header = WmiBufferHeader.parse(head)
                    chunk_size = int(buffer_header.wnode.buffer_size)
                    saved_offset = int(buffer_header.wnode.saved_offset)
                except Exception:
                    stop_reason = "invalid_chunk_header"
                    chunk_parse_errors += 1
                    break
                payload_length = saved_offset - ETL_HEADER_SIZE
                if (
                    chunk_size < ETL_HEADER_SIZE
                    or chunk_size > MAX_CHUNK_BYTES
                    or payload_length <= 0
                    or saved_offset > chunk_size
                ):
                    stop_reason = "invalid_chunk_size"
                    chunk_parse_errors += 1
                    break
                if offset + chunk_size > file_size:
                    stop_reason = "truncated_chunk"
                    chunk_parse_errors += 1
                    break
                payload = handle.read(payload_length)
                if len(payload) < payload_length:
                    stop_reason = "truncated_payload"
                    chunk_parse_errors += 1
                    break
                if chunk_index > 0:
                    try:
                        _scan_chunk(payload, aggregate, observer)
                    except Exception as exc:
                        chunk_parse_errors += 1
                        if len(limitations) < 20:
                            limitations.append(f"ETL chunk {chunk_index} scan failed: {type(exc).__name__}")
                aggregate.chunks_scanned += 1
                offset += chunk_size
                aggregate.bytes_scanned = offset
                chunk_index += 1
    except Exception as exc:
        chunk_parse_errors += 1
        stop_reason = "parser_exception"
        limitations.append(f"ETL parser stopped early: {type(exc).__name__}: {clean_text(exc, 200)}")

    if stop_reason is None and offset < file_size:
        stop_reason = "trailing_bytes"
    aggregate.finalize()
    parse_errors = sum(aggregate.unparsed_records.values()) + chunk_parse_errors
    if stop_reason:
        limitations.append(f"ETL scan stopped early: {stop_reason}")
    if aggregate.sampled_groups:
        limitations.append(
            "Some high-volume ETL groups were sampled; per-group counts are complete but detail lists are partial"
        )
    if aggregate.disk_events_truncated:
        limitations.append("Disk I/O attribution reached its in-memory event limit")
    if aggregate.modules_truncated:
        limitations.append("Image load events exceeded the module aggregation limit")
    if aggregate.unknown_timestamp_events:
        limitations.append("Some events had no trace-relative timestamp and were retained outside the time filter")

    partial = bool(
        stop_reason
        or chunk_parse_errors > 0
        or parse_errors > 0
        or aggregate.sampled_groups
        or aggregate.disk_events_truncated
        or aggregate.modules_truncated
    )
    status = "parser_failed" if aggregate.chunks_scanned == 0 else "partial" if partial else "complete"

    total_cpu = sum(aggregate.cpu_samples_per_pid.values())
    named_cpu = sum(
        count
        for pid, count in aggregate.cpu_samples_per_pid.items()
        if (aggregate.processes.get(pid) or {}).get("name")
    )
    unnamed_cpu = total_cpu - named_cpu

    process_pids = (
        set(aggregate.processes)
        | set(aggregate.threads_per_pid)
        | set(aggregate.cpu_samples_per_pid)
        | set(aggregate.memory_events_per_pid)
        | set(aggregate.disk_per_pid)
    )
    top_cpu = sorted(
        ((pid, count) for pid, count in aggregate.cpu_samples_per_pid.items() if count),
        key=lambda item: (-item[1], item[0]),
    )[:15]
    top_memory = sorted(
        ((pid, count) for pid, count in aggregate.memory_events_per_pid.items() if count),
        key=lambda item: (-item[1], item[0]),
    )[:15]
    top_disk = sorted(
        ((pid, item) for pid, item in aggregate.disk_per_pid.items() if item["events"]),
        key=lambda pair: (-pair[1]["bytes"], -pair[1]["events"], pair[0]),
    )[:15]
    top_threads = sorted(
        ((pid, count) for pid, count in aggregate.threads_per_pid.items() if count),
        key=lambda item: (-item[1], item[0]),
    )[:12]

    cpu_processes = [
        aggregate._process_fact(pid, cpu_samples=count, cpu_share_pct=round(ratio(count, total_cpu) * 100, 3))
        for pid, count in top_cpu
    ]
    memory_processes = [aggregate._process_fact(pid, memory_events=count) for pid, count in top_memory]
    disk_processes = [
        aggregate._process_fact(
            pid,
            disk_events=item["events"],
            disk_bytes=item["bytes"],
            disk_reads=item["reads"],
            disk_writes=item["writes"],
        )
        for pid, item in top_disk
    ]
    thread_processes = [aggregate._process_fact(pid, thread_count=count) for pid, count in top_threads]

    anomalies: list[dict[str, Any]] = []
    for pid in sorted(process_pids):
        record = aggregate.processes.get(pid)
        if not record:
            continue
        exit_status = record.get("exit_status")
        start_rel = record.get("start_rel_s")
        end_rel = record.get("end_rel_s")
        short_lived = (
            start_rel is not None
            and end_rel is not None
            and not record.get("pre_existing")
            and (end_rel - start_rel) < 2.0
        )
        abnormal_exit = exit_status not in (None, 0)
        if abnormal_exit or short_lived:
            anomalies.append(
                aggregate._process_fact(
                    pid,
                    abnormal_exit=abnormal_exit,
                    short_lived=short_lived,
                    exit_status_hex=f"0x{int(exit_status) & 0xFFFFFFFF:08X}" if exit_status is not None else None,
                )
            )
            if len(anomalies) >= 25:
                break

    disks = [
        {
            **item,
            "reads": item["reads"],
            "writes": item["writes"],
            "flushes": item["flushes"],
        }
        for _, item in sorted(
            aggregate.disk_io.items(), key=lambda pair: (-pair[1]["bytes"], -pair[1]["events"], pair[0])
        )[:15]
    ]

    record_types = {key: int(aggregate.record_counts[key]) for key in sorted(aggregate.record_counts)}
    group_counts = [
        {"group": group, "name": GROUP_NAMES.get(group, f"group_{group}"), "count": int(count)}
        for group, count in sorted(aggregate.group_counts.items(), key=lambda item: (-item[1], item[0]))[:20]
    ]
    etw_providers = [
        {"provider_guid": provider, "count": int(count)}
        for provider, count in sorted(aggregate.etw_providers.items(), key=lambda item: (-item[1], item[0]))[:15]
    ]

    summary = {
        "trace": {
            "session_name": meta.get("session_name"),
            "start_time_utc": iso_utc(meta.get("start_time_utc")),
            "end_time_utc": iso_utc(meta.get("end_time_utc")),
            "boot_time_utc": iso_utc(meta.get("boot_time_utc")),
            "timestamp_basis": aggregate.timestamp_basis,
            "duration_s": meta.get("duration_s"),
            "num_processors": meta.get("num_processors"),
            "cpu_speed_mhz": meta.get("cpu_speed_mhz"),
            "pointer_size": meta.get("pointer_size"),
            "events_lost": meta.get("events_lost"),
            "buffers_lost": meta.get("buffers_lost"),
            "perf_freq": meta.get("perf_freq"),
        },
        "record_types": record_types,
        "group_counts": group_counts,
        "cpu": {
            "stackwalk_samples": aggregate.stackwalk_samples,
            "sampled_profile_count": aggregate.sampled_profile_count,
            "cswitch_count": aggregate.cswitch_count,
            "named_samples": named_cpu,
            "unnamed_samples": unnamed_cpu,
            "unnamed_samples_pct": round(ratio(unnamed_cpu, total_cpu) * 100, 3),
            "top_processes": cpu_processes,
        },
        "processes": {
            "count": len(aggregate.processes),
            "top_cpu": cpu_processes,
            "top_memory": memory_processes,
            "top_disk": disk_processes,
            "top_threads": thread_processes,
            "anomalies": anomalies,
        },
        "disk_io": {
            "events": aggregate.disk_io_events,
            "total_bytes": aggregate.disk_io_total_bytes,
            "slow_events": aggregate.disk_io_slow,
            "reads": sum(item["reads"] for item in aggregate.disk_io.values()),
            "writes": sum(item["writes"] for item in aggregate.disk_io.values()),
            "disks": disks,
        },
        "memory": {
            "events": sum(aggregate.memory_events_per_pid.values()),
            "unit_note": "MEMORY group counts allocation/free events, not resident bytes",
            "top_processes": memory_processes,
            "top_address_regions": [
                {"region": int(region), "count": int(count)}
                for region, count in sorted(aggregate.memory_by_region.items(), key=lambda item: (-item[1], item[0]))[
                    :10
                ]
            ],
        },
        "modules": {
            "image_load_events": aggregate.image_load_events,
            "sampled": aggregate.modules_truncated,
            "top": [
                {"module": name, "count": int(count)}
                for name, count in sorted(aggregate.module_counts.items(), key=lambda item: (-item[1], item[0]))[:20]
            ],
        },
        "etw": {"events": aggregate.etw_events, "top_providers": etw_providers},
    }

    facts: list[str] = [
        f"trace format=etl size_bytes={file_size} session={json.dumps(meta.get('session_name') or '', ensure_ascii=False)} "
        f"start_time_utc={iso_utc(meta.get('start_time_utc')) or 'null'} end_time_utc={iso_utc(meta.get('end_time_utc')) or 'null'} "
        f"duration_s={meta.get('duration_s') if meta.get('duration_s') is not None else 'null'} perf_freq={meta.get('perf_freq') or '?'} "
        f"processors={meta.get('num_processors') or '?'} events_lost={meta.get('events_lost')} buffers_lost={meta.get('buffers_lost')} "
        f"timestamp_basis={aggregate.timestamp_basis}",
        f"coverage chunks_scanned={aggregate.chunks_scanned} bytes_scanned={aggregate.bytes_scanned} file_size_bytes={file_size} "
        f"parse_errors={parse_errors} chunk_parse_errors={chunk_parse_errors} partial={str(partial).lower()} stop_reason={stop_reason or 'none'}",
        f"record_types={json.dumps(record_types, ensure_ascii=False, sort_keys=True)}",
        f"cpu stackwalk_samples={aggregate.stackwalk_samples} sampled_profile={aggregate.sampled_profile_count} cswitch_count={aggregate.cswitch_count} "
        f"named_samples={named_cpu} unnamed_samples={unnamed_cpu} unnamed_samples_pct={summary['cpu']['unnamed_samples_pct']}",
        f"disk_io events={aggregate.disk_io_events} total_bytes={aggregate.disk_io_total_bytes} slow_events={aggregate.disk_io_slow}",
        f"memory events={summary['memory']['events']} unit=event_count_not_bytes",
        f"etw events={aggregate.etw_events} provider_count={len(aggregate.etw_providers)}",
        f"modules image_load_events={aggregate.image_load_events} sampled={str(aggregate.modules_truncated).lower()}",
    ]
    for item in group_counts[:12]:
        facts.append(f"group id={item['group']} name={item['name']} count={item['count']}")
    for item in cpu_processes[:10]:
        facts.append(
            _fact_process("top_cpu", item, "cpu_samples", item["cpu_samples"])
            + f" cpu_share_pct={item['cpu_share_pct']}"
        )
    for item in memory_processes[:10]:
        facts.append(_fact_process("top_memory", item, "memory_events", item["memory_events"]))
    for item in disk_processes[:10]:
        facts.append(
            _fact_process("top_disk", item, "disk_bytes", item["disk_bytes"]) + f" disk_events={item['disk_events']}"
        )
    for item in thread_processes[:10]:
        facts.append(_fact_process("top_threads", item, "thread_count", item["thread_count"]))
    for item in disks[:10]:
        facts.append(
            f"disk disk={item['disk']} events={item['reads'] + item['writes'] + item['flushes']} reads={item['reads']} writes={item['writes']} "
            f"flushes={item['flushes']} bytes={item['bytes']} slow_events={item['slow_events']} max_transfer_bytes={item['max_transfer_bytes']}"
        )
    for item in anomalies[:15]:
        facts.append(
            f"process_anomaly name={json.dumps(item.get('name') or '', ensure_ascii=False)} pid={item['pid']} "
            f"exit_status={item.get('exit_status')} exit_status_hex={item.get('exit_status_hex') or 'null'} "
            f"start_rel_s={item.get('start_rel_s')} end_rel_s={item.get('end_rel_s')} "
            f"abnormal_exit={str(item.get('abnormal_exit')).lower()} short_lived={str(item.get('short_lived')).lower()}"
        )
    for item in summary["modules"]["top"][:15]:
        facts.append(f"module name={json.dumps(item['module'], ensure_ascii=False)} count={item['count']}")
    for item in etw_providers[:10]:
        facts.append(f"etw_provider guid={item['provider_guid']} count={item['count']}")
    if status == "parser_failed":
        facts = []

    return {
        **base,
        "status": status,
        "summary": summary,
        "coverage": {
            "file_size_bytes": file_size,
            "bytes_scanned": aggregate.bytes_scanned,
            "chunks_scanned": aggregate.chunks_scanned,
            "chunk_parse_errors": chunk_parse_errors,
            "parse_errors": parse_errors,
            "unparsed_records": {
                key: int(aggregate.unparsed_records[key]) for key in sorted(aggregate.unparsed_records)
            },
            "sampled_groups": sorted(aggregate.sampled_groups),
            "disk_events_truncated": aggregate.disk_events_truncated,
            "modules_truncated": aggregate.modules_truncated,
            "deadline_reached": stop_reason == "deadline",
            "stop_reason": stop_reason,
            "events_outside_window": aggregate.events_outside_window,
            "unknown_timestamp_events": aggregate.unknown_timestamp_events,
        },
        "time_window": {
            "start_time_utc": iso_utc(options["start_time"]),
            "end_time_utc": iso_utc(options["end_time"]),
            "start_relative_s": aggregate.window_start_rel,
            "end_relative_s": aggregate.window_end_rel,
        },
        "limitations": list(dict.fromkeys(limitations))[:30],
        "facts": bounded_facts(facts),
    }
