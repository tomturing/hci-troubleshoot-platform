#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""select_archive.py - 按故障时间从多个历史日志压缩包中挑选需要解压的包

背景：历史日志压缩包名通常含备份日期/时间（如 2026-03-27_18.23.21.tar.gz）。
当前包不含故障时间的日志时，需回退到与故障时间相近的历史包。

选包策略（选定：前后各一，共最多 2 个）：
  - after  : 备份时间 >= 故障时间的包中，最接近故障时间的（即最早的那个）
  - before : 备份时间 <  故障时间的包中，最接近故障时间的（即最晚的那个）
  日志通常滚动覆盖，跨包边界时前一个包的尾部可能含故障起始阶段，故前后各选一个。
  若某一侧不存在（如故障时间早于所有包），该侧留空。

用法：
  select_archive.py --fault-time "2026-03-28 10:20~16:40" <文件或目录>...
  select_archive.py --fault-time "2026-03-28 10:20" --json '["a.tar.gz","b.tar.gz"]'
  select_archive.py _selftest

退出码：
  0  正常（status=ok 或 status=degraded）
  1  参数错误（status=error）

输出：stdout JSON
  {"status":"ok|degraded|error","data":{"fault_time_epoch":..., "after":..., "before":...,
   "selected":[...], "all":[{name,epoch,raw}...]}, "message":"..."}
"""

import argparse
import json
import os
import re
import sys
from datetime import datetime, timezone

# 支持的日期时间格式（按特异性从高到低尝试）
DT_FORMATS = [
    "%Y-%m-%d_%H.%M.%S",
    "%Y-%m-%d_%H-%M-%S",
    "%Y-%m-%d_%H%M%S",
    "%Y-%m-%d %H:%M:%S",
    "%Y-%m-%d_%H.%M",
    "%Y-%m-%d_%H-%M",
    "%Y-%m-%d %H:%M",
    "%Y%m%d_%H%M%S",
    "%Y%m%d_%H.%M.%S",
    "%Y%m%d%H%M%S",
    "%Y-%m-%d",
    "%Y%m%d",
    "%Y_%m_%d",
]

# 从文件名中抓取候选日期时间串：先按 8 位连续数字（YYYYMMDD）定位，
# 再兼容带分隔符的写法。用 finditer 逐位置尝试，避免 "2001_20260227"
# 这类数字前缀把前 4 位误当成年份后就不再往后找。
DT_RE = re.compile(
    r"((?:19|20)\d{2}[-_]?\d{2}[-_]?\d{2}(?:[-_ ]\d{2}[.:\-]?\d{2}(?:[.:\-]?\d{2})?)?)"
)
# 单独扫连续 8 位数字（YYYYMMDD），作为无分隔符写法的兜底
DT_DIGITS_RE = re.compile(r"((?:19|20)\d{6})")


def _emit(status, data=None, message="", degraded_reason=None):
    sys.stdout.write(json.dumps({
        "status": status,
        "data": data or {},
        "degraded_reason": degraded_reason,
        "message": message,
    }, ensure_ascii=False, indent=2) + "\n")
    sys.exit(0 if status in ("ok", "degraded") else 1)


def parse_dt(text):
    """从文本中解析出 datetime；失败返回 None。"""
    if not text:
        return None
    text = text.strip()
    # 先整体尝试（故障时间可能带 ~ 范围，取起始）
    for fmt in DT_FORMATS:
        try:
            return datetime.strptime(text, fmt)
        except ValueError:
            continue
    # 先从字符串中抽取「带分隔符」的日期时间子串（特异性最高）
    for m in DT_RE.finditer(text):
        cand = m.group(1)
        norm = cand.replace("_", "-") if cand.count("-") == 0 else cand
        for fmt in DT_FORMATS:
            for probe in (cand, norm, cand.replace("-", "_"), cand.replace("-", "")):
                try:
                    return datetime.strptime(probe, fmt)
                except ValueError:
                    continue
    # 再扫「连续 8 位数字」(YYYYMMDD) 的每个位置——处理 "2001_20260327" 这类
    # 数字前缀：上面 DT_RE 会先匹配到 "2001_2026" 并解析失败，此处从头扫
    # 连续数字段，逐个偏移尝试 YYYYMMDD。
    for m in DT_DIGITS_RE.finditer(text):
        seg = m.group(1)
        for fmt in ("%Y%m%d", "%Y%m%d_%H%M%S", "%Y%m%d_%H.%M.%S", "%Y%m%d%H%M%S"):
            try:
                return datetime.strptime(seg, fmt)
            except ValueError:
                continue
    # 最后兜底：对每个 4 位年份起点，尝试其后 8~14 位数字的 YYYYMMDD[HHMMSS] 组合
    for y in re.finditer(r"(?:19|20)\d{2}", text):
        start = y.start()
        for length in (8, 12, 14):
            seg = re.sub(r"\D", "", text[start:start + 20])[:length]
            if len(seg) < 8:
                continue
            for fmt in ("%Y%m%d", "%Y%m%d%H%M", "%Y%m%d%H%M%S"):
                try:
                    return datetime.strptime(seg, fmt)
                except ValueError:
                    continue
    return None


def parse_fault_time(text):
    """解析故障时间，支持范围写法（取起始时间）。

    返回 (ok, dt, err)
    """
    if not text or not text.strip():
        return False, None, "故障时间为空"
    raw = text.strip()
    # 范围分隔符：~ / ～ / 到 / 至 / --
    start = re.split(r"~|～|到|至|--", raw)[0].strip()
    dt = parse_dt(start)
    if dt is None:
        return False, None, "无法解析故障时间起始：{!r}（原始：{!r}）".format(start, raw)
    return True, dt, None


def _epoch_local(dt):
    """按本地时区转为 epoch 秒。"""
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=datetime.now().astimezone().tzinfo)
    return int(dt.timestamp())


def collect_archives(paths):
    """收集压缩包文件。目录则展开其中的压缩包。"""
    ARCHIVE_EXT = (".tar.gz", ".tgz", ".tar.bz2", ".zip", ".rar", ".tar", ".log.gz")
    out = []
    for p in paths:
        if os.path.isdir(p):
            for name in sorted(os.listdir(p)):
                full = os.path.join(p, name)
                if os.path.isfile(full) and name.lower().endswith(ARCHIVE_EXT):
                    out.append(full)
        else:
            out.append(p)
    return out


def select(archives, fault_dt):
    """按策略挑选。

    返回 (selected, all_entries, after_entry, before_entry)
    """
    fault_epoch = _epoch_local(fault_dt)
    entries = []
    unparsed = []
    for path in archives:
        base = os.path.basename(path)
        dt = parse_dt(base)
        if dt is None:
            unparsed.append(path)
            continue
        entries.append({"path": path, "name": base, "raw": base,
                        "epoch": _epoch_local(dt),
                        "dt": dt.strftime("%Y-%m-%d %H:%M:%S")})

    entries.sort(key=lambda e: e["epoch"])

    after = None   # >= fault, 最早
    before = None  # <  fault, 最晚
    for e in entries:
        if e["epoch"] >= fault_epoch:
            after = e
            break
    for e in reversed(entries):
        if e["epoch"] < fault_epoch:
            before = e
            break

    selected = [e for e in (before, after) if e]
    if not selected and entries:
        # 全部无法解析时，退化为最新一个
        selected = [entries[-1]]
    return selected, entries, after, before, unparsed


def main():
    # _selftest 需在 argparse 之前拦截——否则会被 paths(nargs="*") 吞掉
    if len(sys.argv) > 1 and sys.argv[1] == "_selftest":
        return _selftest()

    parser = argparse.ArgumentParser(
        prog="select_archive.py",
        description="按故障时间从多个历史日志压缩包中挑选需解压的包（前后各一）",
    )
    parser.add_argument("paths", nargs="*", help="压缩包文件或包含压缩包的目录")
    parser.add_argument("--fault-time", dest="fault_time",
                        help="故障时间，支持范围：'2026-03-28 10:20~16:40'")
    parser.add_argument("--json", help="直接传入压缩包路径的 JSON 数组（与 paths 二选一）")
    args = parser.parse_args()

    if not args.fault_time:
        _emit("error", None, "缺少 --fault-time", "missing_fault_time")

    ok, fault_dt, err = parse_fault_time(args.fault_time)
    if not ok:
        _emit("error", None, err, "fault_time_unparsable")

    archives = []
    if args.json:
        try:
            archives = json.loads(args.json)
        except ValueError as exc:
            _emit("error", None, "无法解析 --json：{}".format(exc), "bad_json")
    archives.extend(collect_archives(args.paths))
    if not archives:
        _emit("error", None, "未提供任何压缩包", "no_archives")

    selected, entries, after, before, unparsed = select(archives, fault_dt)

    degraded = None
    msg = ""
    if unparsed:
        degraded = "some_archives_unparsable"
        msg = "{} 个压缩包文件名无法解析日期：{}".format(len(unparsed), ", ".join(unparsed))
    if not selected:
        _emit("error", {"all": entries, "unparsed": unparsed},
              "无可用压缩包（所有包均晚于或早于故障时间）", "no_match")

    if not msg:
        parts = []
        if before:
            parts.append("前包 {}（{}）".format(before["name"], before["dt"]))
        if after:
            parts.append("后包 {}（{}）".format(after["name"], after["dt"]))
        msg = "选定：{}".format("；".join(parts)) if parts else "选定 1 个包"

    _emit("degraded" if degraded else "ok",
          {"fault_time": fault_dt.strftime("%Y-%m-%d %H:%M:%S"),
           "fault_time_epoch": _epoch_local(fault_dt),
           "after": after, "before": before,
           "selected": selected,
           "all": entries, "unparsed": unparsed},
          msg, degraded)


def _selftest():
    """验证选包策略（用例取自需求描述）。"""
    cases = [
        # 需求原文：包 27/29-07.25/29-07.52；故障 2026-03-28 10:20~16:40
        {
            "name": "需求原文",
            "fault": "2026-03-28 10:20~16:40",
            "archives": ["2026-03-27_18.23.21.tar.gz",
                         "2026-03-29_07.25.28.tar.gz",
                         "2026-03-29_07.52.39.tar.gz"],
            # 大于故障时间且最近 = 03-29 07.25.28；小于且最近 = 03-27 18.23.21
            "expect_after": "2026-03-29_07.25.28.tar.gz",
            "expect_before": "2026-03-27_18.23.21.tar.gz",
        },
        {
            "name": "故障早于所有包",
            "fault": "2026-03-26 00:00",
            "archives": ["2026-03-27_18.23.21.tar.gz", "2026-03-29_07.25.28.tar.gz"],
            "expect_after": "2026-03-27_18.23.21.tar.gz",
            "expect_before": None,
        },
        {
            "name": "故障晚于所有包",
            "fault": "2026-04-01 00:00",
            "archives": ["2026-03-27_18.23.21.tar.gz", "2026-03-29_07.25.28.tar.gz"],
            "expect_after": None,
            "expect_before": "2026-03-29_07.25.28.tar.gz",
        },
        {
            "name": "恰好等于某包时间（应选为 after）",
            "fault": "2026-03-29 07:25:28",
            "archives": ["2026-03-27_18.23.21.tar.gz", "2026-03-29_07.25.28.tar.gz"],
            "expect_after": "2026-03-29_07.25.28.tar.gz",
            "expect_before": "2026-03-27_18.23.21.tar.gz",
        },
        {
            "name": "数字前缀干扰（2001_20260327 应解析为 2026-03-27）",
            "fault": "2026-03-28 10:20",
            "archives": ["2001_20260327.tar.gz"],
            "expect_after": None,
            "expect_before": "2001_20260327.tar.gz",
        },
        {
            "name": "多种日期格式",
            "fault": "2026-03-28 10:20",
            "archives": ["x_2026-03-29.zip", "y_20260330_010203.tar.gz"],
            "expect_after": "x_2026-03-29.zip",
            "expect_before": None,
        },
    ]
    failed = []
    for c in cases:
        ok, dt, err = parse_fault_time(c["fault"])
        if not ok:
            failed.append({"case": c["name"], "why": "故障时间解析失败: " + str(err)})
            continue
        _sel, _entries, after, before, _un = select(c["archives"], dt)
        got_after = after["name"] if after else None
        got_before = before["name"] if before else None
        if got_after != c["expect_after"] or got_before != c["expect_before"]:
            failed.append({"case": c["name"],
                           "expect": [c["expect_before"], c["expect_after"]],
                           "got": [got_before, got_after]})
    if failed:
        _emit("error", {"failed": failed}, "选包策略自测失败", "selftest_failed")
    _emit("ok", {"passed": len(cases)}, "选包策略自测通过（{} 例）".format(len(cases)))


if __name__ == "__main__":
    main()
