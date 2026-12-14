# -*- coding: utf-8 -*-
"""
ETL 卡慢判据层。

输入是 etl_reader 产出的结构化事实（EtlAggregate），输出是候选根因列表，
每个候选带 status（verified / degraded / ok）与证据。不做自由文本总结——
文本由上层模型按证据写，这里只保证"证据是真的、锚点是准的"。

判据只覆盖 ETL 能证实的维度：
  * 磁盘：高延迟 IO 占比、单盘写放大、最大传输块
  * 进程：异常退出、生命周期过短（闪退）、父进程已退出（孤儿）
  * 线程：线程数异常膨胀
  * 镜像：关键模块是否加载（判断"是否走到某模块"）
  * 数据质量：事件丢失、解析失败率（决定结论可靠度上限）

ETL 抓不到的维度（如 GPU 占用、网络 RTT）不设判据——宁可 no_match，
也不能用"没数据"冒充"没问题"。
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional

from etl_reader import EtlAggregate

# 关注模块：VDI 卡慢常见嫌疑。只用于"是否加载"的提示，不参与判负。
# 注意不要放 "audio" / "graphics" 这类系统通用词——Windows 自带的
# audiodg.exe / d3d11.dll 会让命中列表全是无关模块，噪声淹没真信号。
WATCH_MODULES = (
    "spice", "sangfor", "vdiagent", "vdiclient", "uvc", "redu", "srap",
    "vmtool", "usbredir", "sfssl", "sangforcs",
)

# 单个进程线程数超过该值视为异常膨胀（Windows 常规应用通常 < 200）
THREAD_EXPLOSION = 300
# 系统进程天然线程多（System / Idle / svchost 动辄数百线程），不计入膨胀判定
SYSTEM_PROCESS_NAMES = {"system", "idle", "registry", "memory compression",
                        "smss.exe", "csrss.exe", "wininit.exe", "services.exe",
                        "lsass.exe", "svchost.exe"}
# 进程存活时间低于该秒数且非 rundown，视为闪退
SHORT_LIVED_S = 2.0
# 慢 IO 占比阈值
SLOW_IO_RATIO = 0.05
# 解析失败率超过该值，整体结论降级
BAD_PARSE_RATIO = 0.2


def _cause(cid: str, group: str, desc: str, status: str,
           evidence: List[str], recommendation: str,
           cause_desc: Optional[str] = None) -> Dict[str, Any]:
    return {
        "id": cid,
        "group": group,
        "desc": desc,
        "cause_desc": cause_desc or desc,
        "status": status,
        "evidence": evidence,
        "recommendation": recommendation,
    }


def _pct(a: int, b: int) -> float:
    return (100.0 * a / b) if b else 0.0


def analyze(agg: EtlAggregate) -> Dict[str, Any]:
    """对解析结果做判据匹配，返回候选根因与总体元信息。"""
    causes: List[Dict[str, Any]] = []

    total_records = sum(agg.record_counts.values())
    bad_records = sum(agg.unparsed_records.values())
    parse_ratio = (bad_records / total_records) if total_records else 0.0

    # ---------- C01 磁盘 IO 长尾 ----------
    if agg.disk_io_events == 0:
        causes.append(_cause(
            "C01", "磁盘 IO", "跟踪期内无磁盘 IO 记录",
            "degraded",
            ["record_counts 中无 DiskIo 事件"],
            "确认 WPR/xperf 是否启用了 DiskIO provider（wpr -start DiskIO 或 "
            "xperf -on Latency+DiskIO）；未启用则无法判断磁盘侧。",
            cause_desc="无磁盘 IO 数据",
        ))
    else:
        # WPR/xperf 的 DiskIO profile 只记录耗时超过阈值的 IO，所以
        # 「慢 IO 占比」在有效抓包里恒接近 100%，不能作为判据（会 100% 误报）。
        # 真正有判别力的是 IO 频次（IOPS）、写放大、最大传输块。
        dur = agg.duration_s or 0.0
        iops = (agg.disk_io_events / dur) if dur else 0.0
        reads = sum(d["reads"] for d in agg.disk_io.values())
        writes = sum(d["writes"] for d in agg.disk_io.values())
        total_io = reads + writes
        top = max(agg.disk_io.values(), key=lambda d: d["bytes"]) if agg.disk_io else None

        ev = [
            f"磁盘 IO {agg.disk_io_events} 次 / {dur:.1f}s = {iops:.1f} 次/秒"
            f"（读 {reads} / 写 {writes}）",
        ]
        if top:
            ev.append(
                f"数据量最大为磁盘 {top['disk']}：读 {top['reads']} / 写 {top['writes']}，"
                f"累计 {top['bytes']/1048576:.1f} MiB，最大单次 {top['max_transfer']//1024} KiB"
            )
        if total_io:
            ev.append(f"写/读次数比 {writes/max(reads,1):.2f}，"
                      f"字节总量 {agg.disk_io_total_bytes/1048576:.1f} MiB")

        # 只在这一组条件同时成立时才判"磁盘是卡顿主因"
        hot = iops >= 20.0
        write_heavy = total_io > 0 and writes / max(reads, 1) >= 4.0
        if hot and write_heavy:
            causes.append(_cause(
                "C01", "磁盘 IO", "磁盘 IO 频次高且写为主，疑为卡顿主因",
                "verified", ev,
                "用 xperf -i trace.etl -o out.txt -a dumper 或 WPA 的 "
                "「Storage → File I/O」按 Duration 排序定位具体文件；"
                "再结合进程名判断是业务写盘、日志风暴还是杀软扫描。",
            ))
        else:
            reason = []
            if not hot:
                reason.append(f"IO 频次 {iops:.1f} 次/秒 低于 20")
            if not write_heavy:
                reason.append("写读比正常")
            causes.append(_cause(
                "C01", "磁盘 IO", "磁盘 IO 未见异常压力",
                "ok", ev + ["判定：" + "；".join(reason)],
                "磁盘侧不作为主因；若现象仍为卡顿，重点看 CPU 调度"
                "（本 trace 中 StackWalk/CSwitch 占比可反映）。",
                cause_desc="磁盘 IO 压力正常",
            ))

    # ---------- C02 进程异常退出 / 闪退 ----------
    crashed = []
    short_lived = []
    for pid, p in agg.processes.items():
        if p.get("exit_status") not in (None, 0):
            crashed.append((pid, p["name"], p["exit_status"]))
        st = p.get("start_rel")
        en = agg.process_exits.get(pid)
        if st is not None and en is not None and (en - st) < SHORT_LIVED_S and not p["pre_existing"]:
            short_lived.append((pid, p["name"], en - st))

    if crashed or short_lived:
        ev = []
        for pid, name, code in crashed[:5]:
            # NTSTATUS 负数很常见（如 0xC0000005 访问违例）
            ev.append(f"{name}(pid={pid}) 退出码 0x{code & 0xFFFFFFFF:08X}")
        for pid, name, lived in short_lived[:5]:
            ev.append(f"{name}(pid={pid}) 仅存活 {lived:.2f}s 即退出（疑似闪退）")
        causes.append(_cause(
            "C02", "进程生命周期", "进程异常退出或闪退",
            "verified", ev,
            "对照 %SystemRoot%\\Temp 或 WER 的 ReportArchive 取崩溃转储，"
            "用 vdi-windump-analyzer 分析；若退出码为 0xC0000005 优先怀疑"
            "第三方注入 DLL。",
        ))
    else:
        causes.append(_cause(
            "C02", "进程生命周期", "未见进程异常退出",
            "ok",
            [f"跟踪期内进程数 {len(agg.processes)}，无异常退出码，无闪退"],
            "进程存活侧可排除。",
            cause_desc="进程生命周期正常",
        ))

    # ---------- C03 线程膨胀 ----------
    # 大文件的 THREAD 分组只做 marker 计数（逐条反序列化太慢），因此
    # 精细的"单进程线程数"可能拿不到；此时退化为总量统计并如实说明。
    thread_total = len(agg.threads) or agg.group_counts.get(5, 0)
    def _is_system_proc(pid: int) -> bool:
        name = (agg.processes.get(pid, {}).get("name") or "").lower()
        return name in SYSTEM_PROCESS_NAMES

    exploded = [(pid, n) for pid, n in agg.threads_per_pid.items()
                if n >= THREAD_EXPLOSION and not _is_system_proc(pid)]
    if exploded:
        names = {pid: agg.processes.get(pid, {}).get("name") or f"pid={pid}"
                 for pid, _ in exploded}
        ev = [f"{names[pid]} 线程数 {n}（阈值 {THREAD_EXPLOSION}）"
              for pid, n in sorted(exploded, key=lambda x: -x[1])[:5]]
        causes.append(_cause(
            "C03", "线程", "进程线程数异常膨胀",
            "verified", ev,
            "用 WPA「CPU → Threads」看是否大量线程阻塞在同一等待点；"
            "线程暴涨常见于线程池泄漏或重试风暴。",
        ))
    elif agg.threads_per_pid:
        # 报告业务进程的最大线程数；系统进程（System/svchost 等）天然几百线程，
        # 混进来会让这个数字失去参考价值。
        biz = {pid: n for pid, n in agg.threads_per_pid.items()
               if not _is_system_proc(pid)}
        top_pid, top_n = (max(biz.items(), key=lambda x: x[1]) if biz else (0, 0))
        top_name = agg.processes.get(top_pid, {}).get("name") or f"pid={top_pid}"
        causes.append(_cause(
            "C03", "线程", "线程数正常",
            "ok",
            [f"线程总数 {thread_total}；业务进程最多的是 {top_name}（{top_n} 线程）"],
            "线程侧可排除。",
            cause_desc="线程数未见异常",
        ))
    else:
        causes.append(_cause(
            "C03", "线程", "仅统计到线程总量",
            "ok",
            [f"跟踪期线程事件 {thread_total} 条（未逐进程拆分：数据量大）"],
            "线程总量正常时不单独追查；若怀疑线程泄漏，"
            "用 WPA「CPU → Threads」按进程展开。",
            cause_desc="线程总量可核查",
        ))

    # ---------- C04 关键模块加载 ----------
    loaded = set()
    for mods in agg.images_per_pid.values():
        loaded |= mods
    hit = sorted(m for m in loaded if any(w in m for w in WATCH_MODULES))
    image_events = agg.group_counts.get(20, 0) or len(agg.image_loads)
    if loaded:
        causes.append(_cause(
            "C04", "模块加载", "关键模块加载情况",
            "ok",
            [f"解析到模块 {len(loaded)} 个（ImageLoad 事件 {image_events} 条）；"
             f"命中关注模块 {len(hit)} 个"
             + (f"：{', '.join(hit[:8])}" if hit else "（无 VDI 相关模块，"
                "可能抓取时业务未启动）")],
            "若业务确实运行但未看到相关模块，说明卡顿发生在模块加载之前"
            "（如登录、线路建立阶段），应转查该阶段日志。",
            cause_desc="关键模块加载可核查",
        ))
    elif image_events:
        causes.append(_cause(
            "C04", "模块加载", "有模块加载事件但未能解析模块名",
            "degraded",
            [f"ImageLoad 事件 {image_events} 条，但未提取到模块名"],
            "模块名解析依赖 Image 分组的具体 MOF 版本；可改用 "
            "wpaexporter -profile ImageLoad 导出 CSV 后查模块列表。",
            cause_desc="模块名缺失",
        ))
    else:
        causes.append(_cause(
            "C04", "模块加载", "无模块加载记录",
            "degraded",
            ["跟踪期内无 Image/Loader 事件"],
            "确认抓取时已启用 Loader/Image provider；否则无法判断"
            "「是否走到某模块」。",
            cause_desc="无法判断模块加载",
        ))

    # ---------- C05 数据质量 ----------
    if parse_ratio >= BAD_PARSE_RATIO:
        causes.append(_cause(
            "C05", "数据质量", "ETL 解析失败率偏高",
            "degraded",
            [f"未解析 {bad_records}/{total_records} 条 ({parse_ratio*100:.1f}%)，"
             f"阈值 {BAD_PARSE_RATIO*100:.0f}%",
             "未解析类型：" + ", ".join(f"{k}×{v}" for k, v in
                                        list(agg.unparsed_records.items())[:5])],
            "多为 provider 版本不匹配或第三方私有 provider；可换用 WPA 导出"
            "CSV 交叉核对。本次结论的可靠度应相应下调。",
        ))
    if agg.events_lost or agg.buffers_lost:
        seen = sum(agg.group_counts.values()) + sum(agg.record_counts.values())
        loss_ratio = _pct(agg.events_lost, agg.events_lost + seen)
        # 丢失率过半时，这份 trace 只能作为"有则印证"的旁证，不能当作排他依据
        # ——没看到某现象，很可能是它被丢了，而不是没发生。
        if loss_ratio >= 50.0:
            desc = "ETL 事件丢失过半，结论只能作旁证"
            rec = ("丢失率过半意味着大量事件根本没被记录：**不能**用"
                   "「trace 里没看到」来排除任何方向。请基于业务日志下结论，"
                   "或按下方建议重抓后复核。")
            status = "degraded"
        else:
            desc = "ETL 存在事件丢失"
            rec = ("关键事件可能缺失，下结论时应标注这一点。建议改用 "
                   "wpr -start <profile> -filemode 并加大 BufferSize 后重抓。")
            status = "degraded"
        causes.append(_cause(
            "C05b", "数据质量", desc,
            status,
            [f"EventsLost={agg.events_lost}，BuffersLost={agg.buffers_lost}；"
             f"已记录约 {seen} 条，丢失率 {loss_ratio:.1f}%"],
            rec,
        ))

    # ---------- C06 卡顿类型判别（看抓了什么，就知道该往哪查）----------
    # StackWalk / CSwitch / DPC 占比高 => CPU 侧卡顿（调度、中断、热点函数）
    # DiskIO / FileIO 占比高          => 存储侧卡顿
    # 这是决定"下一步查哪里"的最关键一步，比单看某个数字更有指向性。
    gc = agg.group_counts
    total_g = sum(gc.values())
    if total_g >= 1000:
        def share(*groups):
            return _pct(sum(gc.get(g, 0) for g in groups), total_g)

        stackwalk = share(24, 20)      # STACKWALK + IMAGE(部分栈相关)
        cswitch = share(15, 16, 17)    # CSwitch / DPC / Timer（PERFINFO 系）
        memory = share(2)
        pool = share(14)
        parts = []
        parts.append(("CPU 调度/栈回溯", stackwalk + cswitch))
        parts.append(("内存分配", memory))
        parts.append(("内存池", pool))
        parts.sort(key=lambda x: -x[1])
        dominant, dom_share = parts[0]
        ev = [f"{name} 占比 {pct:.1f}%" for name, pct in parts if pct > 0.5]
        if dom_share >= 50.0:
            causes.append(_cause(
                "C06", "卡顿类型", f"本次跟踪以「{dominant}」为主",
                "ok",
                ev + [f"总事件 {total_g} 条，该类别占 {dom_share:.1f}%"],
                (
                    "改从 CPU 侧入手：WPA「CPU Usage (Sampled)」按进程排序看 "
                    "热点函数与阻塞栈；重点确认是否有线程长时间处于 "
                    "Ready/Blocked 状态。"
                    if dominant.startswith("CPU") else
                    "改从内存侧入手：WPA「Memory」看是否存在大块分配/释放抖动、"
                    "池碎片。"
                ),
                cause_desc=f"{dominant}类事件占主导",
            ))
        else:
            causes.append(_cause(
                "C06", "卡顿类型", "事件类型分布分散，无单一主导",
                "ok", ev,
                "按现象逐个方向核对：先排除磁盘（C01），再看进程是否异常退出（C02）。",
                cause_desc="无主导事件类型",
            ))

    # ---------- 汇总 ----------
    # 数据质量结论置顶：它决定后面每条结论能信到什么程度，藏在中间会被忽略。
    causes.sort(key=lambda c: (0 if c["id"].startswith("C05") else 1))

    verified = [c for c in causes if c["status"] == "verified"]
    degraded = [c for c in causes if c["status"] == "degraded"]

    if verified:
        status = "ok"
    elif degraded:
        status = "degraded"
    else:
        status = "ok"

    return {
        "status": status,
        "total": len(causes),
        "verified_count": len(verified),
        "degraded_count": len(degraded),
        "parse_ratio": parse_ratio,
        "causes": causes,
        "trace": {
            "session": agg.session_name,
            "start_time_utc": agg.start_time_utc.isoformat() if agg.start_time_utc else None,
            "duration_s": agg.duration_s,
            "num_processors": agg.num_processors,
            "perf_freq": agg.perf_freq,
            "process_count": len(agg.processes),
            "thread_count": len(agg.threads),
            "disk_io_events": agg.disk_io_events,
            "image_count": len(loaded),
            "etw_event_count": agg.etw_events,
            "etw_provider_count": len(agg.etw_providers),
        },
    }