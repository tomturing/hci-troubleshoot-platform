#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
etl-analyzer CLI：分析 Windows WPR / xperf 抓取的 .etl 跟踪文件。

用法：
    python3 scripts/analyze.py <trace.etl>
    python3 scripts/analyze.py <trace.etl> --json          # 只输出 JSON
    python3 scripts/analyze.py <trace.etl> --summary       # 人读摘要
    python3 scripts/analyze.py --check                     # 检查 etl-parser 是否可用

退出码：0 = 正常（无论是否发现异常）；2 = 文件/依赖问题。
"""
from __future__ import annotations

import argparse
import json
import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)


def _check_deps() -> int:
    try:
        import etl.etl  # noqa: F401
    except ImportError as exc:
        print(f"[FAIL] etl-parser 未安装：{exc}", file=sys.stderr)
        print("       安装：python3 -m pip install etl-parser", file=sys.stderr)
        return 2
    print("[OK] etl-parser 可用")
    return 0


def _render_summary(result: dict, path: str) -> str:
    t = result.get("trace") or {}
    lines = []
    lines.append(f"== ETL 分析：{os.path.basename(path)} ==")
    if t.get("session"):
        lines.append(f"会话：{t['session']}")
    if t.get("start_time_utc"):
        lines.append(f"开始时间(UTC)：{t['start_time_utc']}"
                     + (f"，时长 {t['duration_s']:.1f}s" if t.get("duration_s") else ""))
    lines.append(
        "规模：进程 {p} / 线程 {th} / 磁盘IO {d} / 模块 {m} / ETW事件 {e}（{pc} 个 provider）".format(
            p=t.get("process_count"), th=t.get("thread_count"),
            d=t.get("disk_io_events"), m=t.get("image_count"),
            e=t.get("etw_event_count"), pc=t.get("etw_provider_count"),
        )
    )
    lines.append(
        f"结果：verified={result['verified_count']} degraded={result['degraded_count']} "
        f"共 {result['total']} 项候选（status={result['status']}）"
    )
    if t.get("partial"):
        lines.append(
            f"**注意：只解析了前 {t.get('chunks_read')} 个 chunk（--max-chunks），"
            "结论基于样本，不是全量**"
        )
    if t.get("sampled_groups"):
        names = {5: "线程", 20: "模块"}
        got = [names.get(g, f"group{g}") for g in t["sampled_groups"]]
        lines.append(f"注：{'、'.join(got)}事件超过解析上限，仅统计了前 20 万条")
    lines.append("")
    for c in result["causes"]:
        mark = {"verified": "[!]", "degraded": "[?]", "ok": "[ ]"}.get(c["status"], "[ ]")
        lines.append(f"{mark} {c['id']} {c['group']}：{c['desc']}（{c['status']}）")
        for e in c.get("evidence", []):
            lines.append(f"      证据：{e}")
        if c["status"] != "ok":
            lines.append(f"      建议：{c['recommendation']}")
    lines.append("")
    lines.extend(_render_attribution(result.get("attribution") or {}))
    return "\n".join(lines)


def _render_attribution(attr: dict) -> list:
    """把归因结果渲染成按维度分组的表格。"""
    out = ["== 资源归因（消耗主要落在哪些进程）=="]
    if not attr or attr.get("error"):
        out.append(f"  归因不可用：{attr.get('error', '无数据')}")
        return out

    cpu = attr.get("cpu") or {}
    out.append("")
    out.append(f"[CPU] {cpu.get('source', '')}")
    if cpu.get("status") != "ok":
        out.append(f"  不可用：{cpu.get('reason', '')}")
    else:
        out.append(f"  采样点 {cpu.get('total_samples')}，其中 CPU 空闲占 "
                   f"{cpu.get('idle_share_pct')}%")
        for i, p in enumerate(cpu.get("top", []), 1):
            hot = ""
            if p.get("hot_thread"):
                hot = f"，最热线程 {p['hot_thread']['tid']}"
            out.append(f"   {i:2d}. {p['name']:<32} {p['share_pct']:>6.2f}%  "
                       f"({p['samples']} 次采样{hot})")
        if cpu.get("excluded_capture_tools"):
            names = "、".join(f"{e['name']}({e['share_pct']}%)"
                             for e in cpu["excluded_capture_tools"])
            out.append(f"   已排除抓包工具自身：{names}，合计 "
                       f"{cpu.get('excluded_share_pct')}%")
        if cpu.get("note"):
            out.append(f"   注：{cpu['note']}")

    mem = attr.get("memory") or {}
    out.append("")
    out.append(f"[内存] {mem.get('source', '')}")
    if mem.get("status") != "ok":
        out.append(f"  不可用：{mem.get('reason', '')}")
    else:
        out.append(f"  事件总数 {mem.get('total_events')}")
        for i, p in enumerate(mem.get("top", []), 1):
            out.append(f"   {i:2d}. {p['name']:<32} {p['share_pct']:>6.2f}%  "
                       f"({p['events']} 次分配/释放)")
        if mem.get("note"):
            out.append(f"  注：{mem['note']}")

    disk = attr.get("disk") or {}
    out.append("")
    out.append(f"[磁盘 IO] {disk.get('source', '')}")
    if disk.get("status") != "ok":
        out.append(f"  不可用：{disk.get('reason', '')}")
    else:
        out.append(f"  总量 {disk.get('total_bytes_human')} / {disk.get('total_events')} 次")
        for i, p in enumerate(disk.get("top", []), 1):
            out.append(f"   {i:2d}. {p['name']:<32} {p['share_pct']:>6.2f}%  "
                       f"{p['bytes_human']}（读 {p['reads']} / 写 {p['writes']}）")

    ui = attr.get("ui") or {}
    out.append("")
    out.append("[UI 耗时]")
    if ui.get("status") != "ok":
        out.append(f"  不可用：{ui.get('reason', '')}")
        for how in ui.get("how_to_capture", []):
            out.append(f"    补抓：{how}")

    mods = attr.get("modules") or {}
    out.append("")
    out.append("[模块]")
    if mods.get("status") != "ok":
        out.append(f"  不可用：{mods.get('reason', '')}")
    else:
        vdi = mods.get("vdi_modules") or []
        out.append(f"  已加载 {mods.get('loaded_count')} 个模块；"
                   f"VDI 相关 {len(vdi)} 个"
                   + (f"：{', '.join(vdi[:8])}" if vdi else ""))
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(
        description="分析 Windows WPR / xperf 抓取的 .etl 跟踪文件，定位系统或软件卡慢原因。"
    )
    ap.add_argument("etl", nargs="?", help="待分析的 .etl 文件路径")
    ap.add_argument("--json", action="store_true", help="只输出 JSON")
    ap.add_argument("--summary", action="store_true", help="输出人读摘要（默认）")
    ap.add_argument("--check", action="store_true", help="检查依赖是否可用")
    ap.add_argument("--max-chunks", type=int, default=None,
                    help="只读前 N 个 chunk（大文件快速取样；结果标注 partial）")
    args = ap.parse_args(argv)

    if args.check:
        return _check_deps()

    if not args.etl:
        ap.error("需要指定 .etl 文件路径（或使用 --check）")

    path = args.etl
    if not os.path.isfile(path):
        print(f"[FAIL] 文件不存在：{path}", file=sys.stderr)
        return 2

    try:
        from etl_reader import read_etl
        from etl_analyze import analyze
    except ImportError as exc:
        print(f"[FAIL] 依赖导入失败：{exc}", file=sys.stderr)
        print("       安装：python3 -m pip install etl-parser", file=sys.stderr)
        return 2

    try:
        agg = read_etl(path, max_chunks=args.max_chunks)
    except Exception as exc:
        print(f"[FAIL] 解析失败：{type(exc).__name__}: {exc}", file=sys.stderr)
        return 2

    result = analyze(agg)
    try:
        from etl_attribution import attribute_all
        result["attribution"] = attribute_all(agg)
    except Exception as exc:  # 归因失败不应让整个分析失败
        result["attribution"] = {"error": f"{type(exc).__name__}: {exc}"}
    result["file"] = path

    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print(_render_summary(result, path))
    return 0


if __name__ == "__main__":
    sys.exit(main())