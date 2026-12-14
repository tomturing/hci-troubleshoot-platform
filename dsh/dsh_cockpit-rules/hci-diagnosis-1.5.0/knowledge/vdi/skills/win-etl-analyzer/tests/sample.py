# -*- coding: utf-8 -*-
"""
构造最小可解析的 .etl 二进制样本，供单元测试与 offline 演示使用。

没有 Windows 环境时，无法用 wpr/xperf 产生真实 ETL，因此按 ETL 二进制格式
逐字节拼装：chunk 头(wnode) + payload(trace record 序列)。只覆盖本 skill
会读取的几类记录，够验证解析层与判据，不是通用 ETL 生成器。

格式依据：etl-parser 里 etl/wmi.py 的 WnodeHeader / WmiBufferHeader，
以及 etl/{system,perfinfo,event}.py 的 trace record 结构。
"""
from __future__ import annotations

import datetime as _dt
import struct
from typing import List, Optional, Sequence, Tuple

# WnodeHeader: buffer_size, saved_offset, current_offset, ref_count(s32),
#              timestamp(u64), sequence_number(u64), clock(bitstruct 8B),
#              client_context(2xu16), state(u32)  => 48 bytes
WNODE_SIZE = 48
# WmiBufferHeader = WnodeHeader + offset(u32) + buffer_flag(u16)
#                  + buffer_type(u16) + padding(16)  => 72 bytes
WMI_HEADER_SIZE = 72

BUFFER_TYPE_HEADER = 0x4
BUFFER_TYPE_GENERIC = 0x0

# EventTraceGroup 取值，直接从 etl.wmi 的枚举反查，避免手抄出错
from etl.wmi import EventTraceGroup as _G  # noqa: E402


def _group(name: str) -> int:
    return _G.encmapping[
        next(k for k in _G.encmapping if str(k).endswith(name))
    ]


GROUP_HEADER = _group("EVENT_TRACE_GROUP_HEADER")      # 0
GROUP_PROCESS = _group("EVENT_TRACE_GROUP_PROCESS")    # 3
GROUP_THREAD = _group("EVENT_TRACE_GROUP_THREAD")      # 5
GROUP_IMAGE = _group("EVENT_TRACE_GROUP_IMAGE")        # 20
GROUP_FILE = _group("EVENT_TRACE_GROUP_FILE")          # 4
GROUP_IO = _group("EVENT_TRACE_GROUP_IO")              # 1


def _align(value: int, to: int = 8) -> int:
    return (value + to - 1) // to * to


class _Builder:
    def __init__(self):
        self.chunks: List[bytes] = []
        self.seq = 0
        self.perf_freq = 10_000_000  # 10MHz，Windows 默认 QPC 频率
        self.start_filetime = self._filetime(_dt.datetime(2026, 1, 1, 8, 0, 0, tzinfo=_dt.timezone.utc))

    @staticmethod
    def _filetime(dt: _dt.datetime) -> int:
        base = _dt.datetime(1601, 1, 1, tzinfo=_dt.timezone.utc)
        return int((dt - base).total_seconds() * 10_000_000)

    def _chunk(self, records: bytes, buffer_type: int = BUFFER_TYPE_GENERIC) -> bytes:
        payload_len = len(records)
        saved = WMI_HEADER_SIZE + payload_len
        total = _align(saved)
        self.seq += 1
        # 严格按 WnodeHeader 布局：4+4+4+4+8+8+8 + (2+2) + 4 = 48
        wnode = struct.pack(
            "<IIIiQQQHHI",
            total,          # buffer_size
            saved,          # saved_offset
            saved,          # current_offset
            1,              # reference_count
            0,              # timestamp
            self.seq,       # sequence_number
            0,              # clock: type(3) | freq(61) 共 8 字节
            0,              # client_context.processor_index
            0,              # client_context.logger_id
            0,              # state
        )
        # WmiBufferHeader 尾部
        wmi = wnode + struct.pack("<IHH", 0, 0, buffer_type) + b"\x00" * 16
        assert len(wmi) == WMI_HEADER_SIZE, len(wmi)
        return wmi + records + b"\x00" * (total - saved)

    # ---- 各类 trace record ---------------------------------------------
    def header_record(self, num_processors=8, cpu_speed=3000) -> bytes:
        """文件头：SystemTraceRecord + EventTraceHeader(v2) 的 MOF 数据。

        MOF 用 etl-parser 自带的 pattern.build() 生成，避免手工拼字节时
        漏字段（TimeZoneInformation 就带 bias/standard_bias/delight_bias 三个
        易漏的 s32）。
        """
        # 按 EventTraceHeader.pattern 的字段顺序逐段打包。
        # 不能直接用 pattern.build()：SystemTime 里的 year/month/... 是 Int16sl，
        # 而 construct 的 Container.update 会把 dict 当键值对解包而报错。
        mof = b"".join([
            struct.pack("<IIII", 4096, 2, 0, num_processors),   # BufferSize..NumberOfProcessors
            struct.pack("<q", self.start_filetime + self.perf_freq * 10),  # EndTime
            struct.pack("<I", 10000),                            # TimerResolution
            struct.pack("<I", 100 * 1024 * 1024),                # MaxFileSize
            struct.pack("<I", 0),                                # LogFileMode
            struct.pack("<I", 1),                                # BuffersWritten
            struct.pack("<I", 0),                                # StartBuffers
            struct.pack("<I", 8),                                # PointerSize
            struct.pack("<I", 0),                                # EventsLost
            struct.pack("<I", cpu_speed),                        # CPUSpeed
            struct.pack("<q", 0),                                # LoggerName
            struct.pack("<q", 0),                                # LogFileName
            # TimeZoneInformation (172B): bias(4) + std_name(64) + std_date(16)
            #                             + std_bias(4) + dl_name(64) + dl_date(16)
            #                             + dl_bias(4)
            struct.pack("<i", 0) + b"\x00" * 64 + b"\x00" * 16
            + struct.pack("<i", 0) + b"\x00" * 64 + b"\x00" * 16 + struct.pack("<i", 0),
            struct.pack("<q", self._filetime(
                _dt.datetime(2026, 1, 1, 0, 0, 0, tzinfo=_dt.timezone.utc))),  # BootTime
            struct.pack("<q", self.perf_freq),                   # PerfFreq
            struct.pack("<q", self.start_filetime),              # StartTime
            struct.pack("<I", 0),                                # ReservedFlags
            struct.pack("<I", 0),                                # BuffersLost
            self._wstr("WPRSession"),
            self._wstr(r"C:\trace.etl"),
        ])

        # System 记录的 marker.type 必须是 0x02(SYSTEM_TRACE_MARKER_64) 才会被选中；
        # marker.version=2 才会选 EventTraceHeader 而非 V0。
        # 用 SYSTEM_TRACE_MARKER_64(0x02) 时 SystemTraceHeader 会额外带
        # kernel_time/user_time，sizeof 实测 32（含对齐）。我们不再手工推算，
        # 直接构造 syshdr 后用 SystemTraceHeader.parse 反解出真实 sizeof，
        # 再回填 packet.size，保证 mof_data 恰好等于 mof。
        # SystemTraceHeader sizeof 实测 32：
        #   marker 4 (version u16 + type u8 + flags u8)
        #   + WmiTracePacket 4 (size u16 + type u8 + group u8)
        #   + thread_id 4 + process_id 4 + system_time 8 + kernel_time 4 + user_time 4
        # 注意 WmiTracePacket.sizeof()==4，group 是 Int8ul 而非 u16——用 <HBH 会多 1 字节，
        # 使 mof 起点错位、PerfFreq/StartTime 全部读错。
        SYS_HDR_SIZEOF = 32
        marker = struct.pack("<HBB", 2, 0x02, 0xC0)
        syshdr_tail = struct.pack("<IIQII", 0, 0, 0, 0, 0)
        assert len(marker) + 4 + len(syshdr_tail) == SYS_HDR_SIZEOF
        # mof_data = Bytes(header.size - sizeof)；要恰好等于 len(mof)+padding，
        # 故 size = sizeof + payload_len。
        body = mof
        pad = _align(len(body)) - len(body)
        body += b"\x00" * pad
        packet = struct.pack("<HBB", SYS_HDR_SIZEOF + len(mof) + pad, 0, GROUP_HEADER)
        record = marker + packet + syshdr_tail + body
        return self._chunk(record, BUFFER_TYPE_HEADER)

    @staticmethod
    def _wstr(s: str) -> bytes:
        return s.encode("utf-16le") + b"\x00\x00"

    def _mof_record(self, group: int, version: int, event_type: int,
                    timestamp: int, pid: int, tid: int, mof: bytes) -> bytes:
        # PerfInfo.get_mof() 取三处：group=header.group、version=marker.version、
        # event_type=header.type。所以 version 写 marker.version，event_type 写
        # packet.type——两者不能互换，否则 EventTypeNotFound。
        # marker.type 固定 0x11（PERFINFO_TRACE_MARKER_64）。
        marker = struct.pack("<HBB", version, 0x11, 0xC0)  # marker.version 即 MOF 版本
        # WmiTracePacket: size(u16) | type(u8)=event_type | group(u8)=Int8ul
        # mof_data = Bytes(header.size - 16)，故 size = 16 + len(mof)
        size = 16 + len(mof)
        packet = struct.pack("<HBB", size, event_type, group)
        body = marker + packet + struct.pack("<Q", timestamp)
        return body + mof

    def process_record(self, pid: int, name: str, parent: int = 0,
                       event_type: int = 1, ts: int = 0,
                       exit_status: int = 0, cmdline: str = "") -> bytes:
        sid = b"\x00" * 8  # Sid: revision(1)+subauth_count(1)+authority(6)+subauth... 简化
        mof = struct.pack("<qIIIiQI", 0, pid, parent, 1, exit_status, 0, 0)
        mof += b"\x00" * 16                 # UserSID_blob
        mof += struct.pack("<BB6s", 1, 0, b"\x00" * 6)  # Sid 简化（无子权限）
        mof += name.encode("utf8") + b"\x00"
        mof += self._wstr(cmdline)
        mof += self._wstr("")   # PackageFullName
        mof += self._wstr("")   # ApplicationId
        return self._mof_record(GROUP_PROCESS, 4, event_type, ts, pid, 0, mof)

    def thread_record(self, tid: int, pid: int, event_type: int = 1, ts: int = 0) -> bytes:
        mof = struct.pack("<IIQQQQ", pid, tid, 0, 0, 0, 0)
        mof += struct.pack("<QQ", 0, 0)     # StartAddr, Win32StartAddr
        mof += struct.pack("<QI", 0, 0)     # TebBase, SubProcessTag
        return self._mof_record(GROUP_THREAD, 2, event_type, ts, pid, tid, mof)

    def disk_io_record(self, disk: int, size: int, high_response: int,
                       event_type: int = 10, ts: int = 0, pid: int = 0,
                       tid: int = 0, fobj: int = 0x1000) -> bytes:
        # DiskIo_TypeGroup1 布局（etl/parsers/kernel/io.py）：
        #   DiskNumber u32 | IrpFlags u32 | TransferSize u32 | Reserved u32
        #   | ByteOffset u64 | FileObject u64 | Irp u64
        #   | HighResponseTime u64(!) | IssuingThreadId u32
        # HighResponseTime 是 u64 不是 u32，写成 u32 会错位并使整条 MOF StreamError。
        mof = struct.pack("<IIII", disk, 0, size, 0)
        mof += struct.pack("<q", 0)          # ByteOffset
        mof += struct.pack("<QQ", fobj, 0)   # FileObject, Irp
        mof += struct.pack("<QI", high_response, tid)  # HighResponseTime(u64), IssuingThreadId
        return self._mof_record(GROUP_IO, 3, event_type, ts, pid, tid, mof)

    def file_name_record(self, fobj: int, name: str, ts: int = 0) -> bytes:
        mof = struct.pack("<Q", fobj) + self._wstr(name)
        return self._mof_record(GROUP_FILE, 2, 0, ts, 0, 0, mof)

    def image_load_record(self, pid: int, path: str, ts: int = 0) -> bytes:
        # ImageLoad 布局（etl/parsers/kernel/image.py）：
        #   ImageBase u64 | ImageSize u64 | ProcessId u32 | ImageChecksum u32
        #   | TimeDateStamp u32 | SignatureLevel u8 | SignatureType u8
        #   | Reserved0 u16 | DefaultBase u64 | Reserved1..4 各 u32
        #   | FileName WString
        mof = struct.pack("<QQIII", 0x400000, 0x10000, pid, 0, 0)
        mof += struct.pack("<BBH", 0, 0, 0)  # SignatureLevel, SignatureType, Reserved0
        mof += struct.pack("<Q", 0)          # DefaultBase
        mof += struct.pack("<IIII", 0, 0, 0, 0)  # Reserved1..4
        mof += self._wstr(path)
        return self._mof_record(GROUP_IMAGE, 3, 10, ts, pid, 0, mof)

    def etw_event_record(self, provider: bytes, event_id: int, ts: int,
                         pid: int, tid: int, user_data: bytes = b"") -> bytes:
        """ETW 事件（走 on_event_record）：EventRecord 结构。"""
        marker = struct.pack("<HBB", 0x13, 0x12, 0xC0)  # version, EVENT64, flags
        # EventHeader: flags(u16) property(u16) tid(u32) pid(u32) ts(u64)
        #              provider(16B guid) descriptor(Id u16,Ver u8,Chan u8,Level u8,
        #              Opcode u8, Task u16, Keyword u64) processor_time(u64) activity(16B)
        evt = marker
        evt += struct.pack("<HHIIQ", 0, 0, tid, pid, ts)
        evt += provider
        evt += struct.pack("<HBBBBHQ", event_id, 0, 0, 4, 0, 0, 0x8000000000000000)
        evt += struct.pack("<Q", 0)
        evt += b"\x00" * 16
        body = evt + user_data
        # marker.version 表示整条记录长度
        marker = struct.pack("<HBB", len(body), 0x12, 0xC0)
        body = marker + body[4:]
        return body

    def build(self) -> bytes:
        return b"".join(self.chunks)

    def add_chunk_of(self, records: Sequence[bytes]) -> None:
        # Chunk 解析用 Aligned(8, Select(...))：每条记录后要补齐到 8 字节，
        # 否则下一条记录起始位置对不上，会报 "stream read less than specified amount"。
        padded = b"".join(r + b"\x00" * (_align(len(r)) - len(r)) for r in records)
        self.chunks.append(self._chunk(padded))


def build_sample_etl(path: str, scenario: str = "slow_disk") -> str:
    """生成一个演示用 .etl。scenario 决定注入哪种"卡慢"特征。"""
    b = _Builder()
    b.chunks.append(b.header_record())

    FREQ = b.perf_freq
    def t(sec: float) -> int:
        return int(sec * FREQ)

    # 基础进程：桌面壳 + 业务客户端
    core = [
        b.process_record(4, "System", 0, 3, 0),
        b.process_record(1000, "explorer.exe", 4, 3, 0),
        b.process_record(2000, "SangforCSClient.exe", 1000, 3, 0, cmdline="-silent"),
        b.process_record(2100, "SangforVDIMonitor.exe", 2000, 1, t(1.0)),
    ]
    # 线程：客户端主进程 40 个线程（多为 rundown，跟踪前已存在）
    core += [b.thread_record(3000 + i, 2000, 3, 0) for i in range(40)]
    core.append(b.thread_record(4000, 2100, 1, t(1.0)))

    if scenario == "slow_disk":
        # 磁盘 0 上大量高延迟写，其中若干次 HighResponseTime>0
        io = []
        for i in range(200):
            io.append(b.disk_io_record(0, 65536, 1 if i % 4 == 0 else 0,
                                       event_type=11, ts=t(2 + i * 0.01), pid=2000, tid=3000))
        for i in range(30):
            io.append(b.disk_io_record(1, 4096, 0, event_type=10,
                                       ts=t(2 + i * 0.01), pid=4))
        io.append(b.file_name_record(0x1000, r"C:\Users\test\AppData\vdiuser\cache.dat", t(2)))
        core += io
    elif scenario == "noise":
        # 只加了点 file name，没有慢 IO，用来验证"无异常"时不误报
        core.append(b.file_name_record(0x1000, r"C:\temp\a.dat", t(2)))
    elif scenario == "crash_exit":
        # 客户端进程异常退出（ExitStatus 非 0）
        core.append(b.process_record(2000, "SangforCSClient.exe", 1000, 2,
                                     t(9.5), exit_status=-1073741819))

    # 镜像加载：客户端加载了关键模块
    core.append(b.image_load_record(2000, r"C:\Program Files\Sangfor\VDI\spice.dll", t(0.5)))
    core.append(b.image_load_record(2000, r"C:\Program Files\Sangfor\VDI\vdiagent.dll", t(0.6)))

    # 一个 ETW provider（模拟 Microsoft-Windows-Kernel-Processor-Power）
    guid = bytes.fromhex("D8A5B1C2" + "0" * 24)
    core.append(b.etw_event_record(guid, 55, t(3), 4, 0, b"\x00" * 16))

    b.add_chunk_of(core)
    data = b.build()
    with open(path, "wb") as fh:
        fh.write(data)
    return path