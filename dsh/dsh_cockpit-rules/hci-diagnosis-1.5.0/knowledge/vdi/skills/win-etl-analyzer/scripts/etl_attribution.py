# -*- coding: utf-8 -*-
"""
资源归因层：把 CPU / 内存 / 磁盘 IO / UI 的消耗落到具体进程与模块上。

与 etl_analyze.py 的分工：
  etl_analyze 回答「有没有问题」，本模块回答「问题出在谁身上」。
  两者都只输出结构化事实 + 明确的数据来源，不做叙事。

数据来源与可信度（必须如实标注，不能用推测冒充测量）：

| 维度 | 来源 | 归因方式 | 可信度 |
|---|---|---|---|
| CPU | StackWalk（group 24）+ SampledProfile | StackWalk 自带 PID/TID，按采样点计数 | 高（采样统计） |
| 内存 | MEMORY（group 2） | System 记录头自带 PID，按事件计数 | 中（事件数≠字节数） |
| 磁盘 IO | DiskIo（group 1） | IssuingThreadId → 线程表 → PID | 中（未含所有 IO） |
| UI | 需 Win32k/DWM ETW | 本 ETL 无该 provider | 不可用（明确报 degraded） |

刻意不做的：用 CSwitch 反推每线程运行时长。CSwitch 记录不含 CPU 号，
无法在单 CPU 时间轴上配对，硬算会得到错误的 CPU 分布；StackWalk 计数
才是这类 trace 的可靠口径。
"""
from __future__ import annotations

from collections import Counter
from typing import Any, Dict

from etl_reader import EtlAggregate

TOP_N = 10

# 关注模块（与 etl_analyze 保持一致思路：只放 VDI 专有词，避免系统 DLL 噪声）
VDI_MODULE_HINTS = ("spice", "sangfor", "vdiagent", "vdiclient", "uvc",
                    "redu", "srap", "usbredir", "sfssl")

# 抓包工具自身：会大量消耗 CPU 并出现在采样里，但不是被测对象。
# 不排除会让"最耗 CPU 的进程"变成 xperf/wpr 自己，结论完全失真。
CAPTURE_TOOL_NAMES = ("wpr", "wprui", "xperf", "wpa", "wpaexporter",
                      "perfview", "procexp", "procexp64", "perfmon")


def _fmt_bytes(n: int) -> str:
    if n >= 1 << 30:
        return f"{n / (1 << 30):.2f} GiB"
    if n >= 1 << 20:
        return f"{n / (1 << 20):.1f} MiB"
    if n >= 1 << 10:
        return f"{n / (1 << 10):.1f} KiB"
    return f"{n} B"


def _pct(a: float, b: float) -> float:
    return (100.0 * a / b) if b else 0.0


def _counts(counter) -> Counter:
    """统一成 Counter：调用方可能传 dict（测试/外部调用），也可能是 Counter。"""
    return counter if isinstance(counter, Counter) else Counter(counter)


def attribute_cpu(agg: EtlAggregate) -> Dict[str, Any]:
    """CPU 归因：按 StackWalk 采样点归属到进程，再下钻到线程。"""
    per_pid = _counts(agg.cpu_samples_per_pid)
    per_tid = _counts(agg.cpu_samples_per_tid)
    total = sum(per_pid.values())
    if not total:
        return {
            "dimension": "CPU",
            "status": "degraded",
            "reason": ("未找到 StackWalk 记录（group 24）。CPU 采样点本身不带线程"
                       "信息，必须靠栈回溯记录归因；请在抓取时启用 "
                       "CPU/Profile 与 StackWalk。"),
            "top": [],
        }

    top = []
    excluded = []
    for pid, n in per_pid.most_common():
        if pid == 0:
            # PID 0 = Idle，代表 CPU 空闲，不是真实业务消耗
            continue
        name = agg.proc_name(pid)
        base = name.lower().replace(".exe", "")
        if base in CAPTURE_TOOL_NAMES:
            excluded.append({"pid": pid, "name": name,
                             "share_pct": round(_pct(n, total), 2)})
            continue
        if len(top) >= TOP_N:
            continue
        # 该进程内贡献最大的线程
        tids = [(tid, c) for tid, c in per_tid.items()
                if (agg.threads.get(tid) or {}).get("pid") == pid]
        tids.sort(key=lambda x: -x[1])
        top.append({
            "pid": pid,
            "name": name,
            "samples": n,
            "share_pct": round(_pct(n, total), 2),
            "hot_thread": ({"tid": tids[0][0], "samples": tids[0][1]}
                           if tids else None),
        })

    idle = per_pid.get(0, 0)
    unnamed = sum(n for pid, n in per_pid.items()
                  if pid and pid not in agg.processes)
    result = {
        "dimension": "CPU",
        "status": "ok",
        "source": "StackWalk 采样点计数（group 24, type 32）",
        "total_samples": total,
        "idle_share_pct": round(_pct(idle, total), 2),
        "top": top,
    }
    if excluded:
        result["excluded_capture_tools"] = excluded
        result["excluded_share_pct"] = round(
            sum(x["share_pct"] for x in excluded), 2)
    if unnamed:
        # 进程生命周期事件不全时，部分 PID 查不到进程名。必须如实说明，
        # 否则读者会以为列表已经覆盖全部消耗。
        result["unnamed_samples_pct"] = round(_pct(unnamed, total), 2)
        result["note"] = (
            f"有 {result['unnamed_samples_pct']}% 的采样属于未记录进程名的 PID"
            f"（本 ETL 仅捕获 {len(agg.processes)} 个进程的 Start 记录）；"
            "这部分消耗无法归到进程名，需补抓进程事件或改用 WPA 交叉核对。"
        )
    return result


def attribute_memory(agg: EtlAggregate) -> Dict[str, Any]:
    """内存归因：按 MEMORY 组的分配/释放事件归属到进程。"""
    per_pid = _counts(agg.memory_events_per_pid)
    total = sum(per_pid.values())
    if not total:
        return {
            "dimension": "内存",
            "status": "degraded",
            "reason": ("未找到 MEMORY 组事件。请在抓取时启用 "
                       "Memory/VirtualAlloc 相关 profile。"),
            "top": [],
        }

    top = []
    for pid, n in per_pid.most_common(TOP_N):
        top.append({
            "pid": pid,
            "name": agg.proc_name(pid),
            "events": n,
            "share_pct": round(_pct(n, total), 2),
        })
    return {
        "dimension": "内存",
        "status": "ok",
        "source": "MEMORY 组事件计数（group 2）",
        "note": ("统计的是分配/释放**事件次数**，不是内存占用字节数；"
                 "事件多说明该进程内存操作频繁（可能抖动），不等于占用高。"),
        "total_events": total,
        "top": top,
    }


def attribute_disk(agg: EtlAggregate) -> Dict[str, Any]:
    """磁盘 IO 归因：按 IssuingThreadId 映射到进程。"""
    if not agg.disk_per_pid:
        return {
            "dimension": "磁盘 IO",
            "status": "degraded",
            "reason": ("无法把磁盘 IO 映射到进程：要么未采集 DiskIo（group 1），"
                       "要么 IssuingThreadId 在线程表中查不到。"),
            "top": [],
        }

    total_bytes = sum(v["bytes"] for v in agg.disk_per_pid.values())
    total_events = sum(v["events"] for v in agg.disk_per_pid.values())
    ranked = sorted(agg.disk_per_pid.items(), key=lambda kv: -kv[1]["bytes"])[:TOP_N]

    top = []
    for pid, v in ranked:
        top.append({
            "pid": pid,
            "name": agg.proc_name(pid),
            "events": v["events"],
            "bytes": v["bytes"],
            "bytes_human": _fmt_bytes(v["bytes"]),
            "reads": v["reads"],
            "writes": v["writes"],
            "share_pct": round(_pct(v["bytes"], total_bytes), 2),
        })
    return {
        "dimension": "磁盘 IO",
        "status": "ok",
        "source": "DiskIo 事件（group 1），经 IssuingThreadId → 线程表归因",
        "total_events": total_events,
        "total_bytes": total_bytes,
        "total_bytes_human": _fmt_bytes(total_bytes),
        "top": top,
    }


def attribute_ui(agg: EtlAggregate) -> Dict[str, Any]:
    """UI 耗时：需要 Win32k / DWM / Input 的 ETW provider 才能测量。

    内核分组（CSwitch/DiskIo/内存）里没有任何"帧耗时"或"输入到呈现延迟"
    的信息，所以这里不猜——明确告知缺数据及补抓方法。
    """
    return {
        "dimension": "UI 耗时",
        "status": "degraded",
        "reason": ("当前 ETL 未包含 Windows 图形/输入 provider"
                   "（Microsoft-Windows-Win32k / DWM / Input），无法测量 "
                   "UI 帧耗时与输入延迟。ETL 的内核分组里不记录呈现时间。"),
        "how_to_capture": [
            "wpr -start GeneralProfile -start GPU -start Input -filemode",
            "或用 WPA 打开 trace 后确认存在「UI Delay」/「Input」图表",
            "仅关心界面卡顿时，推荐 wpr -start UI -filemode",
        ],
        "top": [],
    }


def attribute_modules(agg: EtlAggregate) -> Dict[str, Any]:
    """模块视角：哪些 VDI 相关模块被加载，供"是否走到某模块"判断。"""
    loaded = set()
    for mods in agg.images_per_pid.values():
        loaded |= mods
    hits = sorted(m for m in loaded if any(w in m for w in VDI_MODULE_HINTS))
    if not loaded:
        return {
            "dimension": "模块",
            "status": "degraded",
            "reason": "未解析到模块加载记录（ImageLoad），无法做模块维度归因。",
            "top": [],
        }
    return {
        "dimension": "模块",
        "status": "ok",
        "source": "ImageLoad 事件",
        "loaded_count": len(loaded),
        "vdi_modules": hits[:20],
    }


def attribute_all(agg: EtlAggregate) -> Dict[str, Any]:
    return {
        "cpu": attribute_cpu(agg),
        "memory": attribute_memory(agg),
        "disk": attribute_disk(agg),
        "ui": attribute_ui(agg),
        "modules": attribute_modules(agg),
    }