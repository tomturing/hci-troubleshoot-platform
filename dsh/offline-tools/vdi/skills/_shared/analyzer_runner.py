#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""analyzer_runner.py — 共享候选根因验证循环与 CLI 入口。

所有 VDI 专项 SKILL 的 ``dsh/offline-tools/vdi/skills/_shared/scripts/analyze.py`` 都复用本模块：

* ``verify_cause(cause, ctx, terminal, common)`` — 单条候选根因验证
* ``run(command_name, causes, supported_terminals, common, argv, pending_checks=None)``
  — 完整 CLI：解析参数 → 读 context → 逐条验证 → 输出 JSON

验证语义（见 SKILL.md 的严谨性要求）：

1. ``absent_patterns`` 任一命中 → 排除该候选（``verified=false``，反证优先）。
2. ``require_patterns`` 存在时，必须至少命中一条才可成立，否则不成立。
3. 否则 ``patterns`` 任一命中 → 成立（``verified=true``）。
4. ``match == "absence"``：反向语义——pattern 缺失才成立。
5. 平台限制（``platforms``）不匹配时 → ``not_applicable``（不成立）。
6. 所需日志全部缺失 → ``status=degraded`` + ``verified=None``。
"""

import argparse
import os
import re
import sys

from vdi_log_common import (
    KNOWN_TERMINAL_TYPES,
    TERMINAL_ALIASES,
    normalize_terminal,
    emit_json,
)

# ---------------------------------------------------------------------------
# 端类型全集映射（供 tests 用 FULL_TERMINAL_MAP.values() 反推）
# ---------------------------------------------------------------------------
# 键：规范名 + 常用简写；值：规范名。tests 里 ``FIRST_TERMINAL='windows'`` 是简写，
# 而 ``terminal_type='windows虚拟机'`` 是规范名，两者都要能被归一化。
FULL_TERMINAL_MAP = {}
for _t in KNOWN_TERMINAL_TYPES:
    FULL_TERMINAL_MAP[_t] = _t
for _alias, _canon in TERMINAL_ALIASES.items():
    FULL_TERMINAL_MAP.setdefault(_alias, _canon)


# ---------------------------------------------------------------------------
# 单条候选根因验证
# ---------------------------------------------------------------------------
def verify_cause(cause, ctx, terminal, common):
    """验证单条候选根因。

    返回 dict：
      status: 'ok' | 'degraded' | 'not_applicable'
      verified: True/False/None
      degraded_reason: 仅在 degraded 时为 'log_not_found'
      cause_id: cause['id']
      evidence: 命中的日志行（供报告引用）
    """
    cause_id = cause.get("id")
    patterns = cause.get("patterns") or []
    absent_patterns = cause.get("absent_patterns") or []
    require_patterns = cause.get("require_patterns") or []
    forbid_patterns = cause.get("forbid_patterns") or []
    match_mode = cause.get("match")
    platforms = cause.get("platforms")
    log_kinds = cause.get("log_kinds") or []

    # 结果透传 cause 的关键字段，供报告引用（recommendation 等）
    result = {
        "cause_id": cause_id,
        "group": cause.get("group"),
        "desc": cause.get("desc"),
        "recommendation": cause.get("recommendation"),
        "actions": cause.get("actions"),
        "sample": cause.get("sample"),
        "status": "ok",
        "verified": False,
        "evidence": [],
    }

    # 平台限制：不匹配 → not_applicable
    if platforms:
        canon = normalize_terminal(terminal)
        applicable = any(
            normalize_terminal(p) == canon for p in platforms)
        if not applicable:
            result["status"] = "not_applicable"
            return result

    # 解析该候选所需的日志文件
    extract = getattr(common, "extract_log_paths", None)
    if extract is None:
        extract = _default_extract
    paths = extract(ctx, log_kinds[0]) if len(log_kinds) == 1 else []
    if len(log_kinds) != 1:
        # 多 kind：逐 kind 取并集
        paths = []
        for kind in log_kinds:
            paths.extend(extract(ctx, kind))
        paths = list(dict.fromkeys(paths))

    # 展开目录 → 实际日志文件（复用 common 的展开器，若存在）
    expand = getattr(common, "_expand_log_paths", None)
    if expand is not None:
        paths = expand(paths)
    else:
        paths = _expand(paths)

    # 无任何可读日志 → degraded
    if not paths:
        result["status"] = "degraded"
        result["verified"] = None
        result["degraded_reason"] = "log_not_found"
        return result

    # 读取全部日志文本
    text = _read_logs(paths)

    # 编译正则（忽略大小写）
    def _compiled(plist):
        out = []
        for p in plist:
            try:
                out.append(re.compile(p, re.IGNORECASE))
            except re.error:
                out.append(re.compile(re.escape(p), re.IGNORECASE))
        return out

    pat_re = _compiled(patterns)
    absent_re = _compiled(absent_patterns)
    require_re = _compiled(require_patterns)
    forbid_re = _compiled(forbid_patterns)

    # 反向语义：match == "absence"
    if match_mode == "absence":
        # pattern 命中 → 不成立（本候选的成立条件是 pattern *缺失*）
        hit = any(rx.search(text) for rx in pat_re)
        if hit:
            result["verified"] = False
            result["evidence"] = _evidence_lines(pat_re, text, limit=1)
            return result
        # pattern 缺失 → 成立（但仍受 forbid 约束）
        if any(rx.search(text) for rx in forbid_re):
            result["verified"] = False
            return result
        result["verified"] = True
        return result

    # 正常语义
    # 1) forbid_patterns 命中 → 排除
    if forbid_re and any(rx.search(text) for rx in forbid_re):
        result["verified"] = False
        return result

    # 2) absent_patterns 命中 → 排除（反证优先）
    if absent_re and any(rx.search(text) for rx in absent_re):
        result["verified"] = False
        return result

    # 3) require_patterns 存在但未命中 → 不成立
    if require_re and not any(rx.search(text) for rx in require_re):
        result["verified"] = False
        return result

    # 4) patterns 命中 → 成立
    if pat_re and any(rx.search(text) for rx in pat_re):
        result["verified"] = True
        result["evidence"] = _evidence_lines(pat_re, text)
        return result

    # 无命中 → 不成立
    result["verified"] = False
    return result


def _default_extract(ctx, kind):
    """fallback：kind 直接作为 context 键。"""
    if not isinstance(ctx, dict):
        return []
    v = ctx.get(kind)
    if v is None:
        return []
    if isinstance(v, (list, tuple)):
        return [str(x) for x in v if x]
    return [str(v)]


def _expand(paths):
    """把目录展开为其中的日志文件（不递归噪音目录）。"""
    suffixes = (".log", ".txt", ".dmp", ".evtx", ".evt", ".xml", ".json",
                ".out", ".mdmp", ".etl", ".messages")
    noise = {"__pycache__", ".git", "node_modules", ".svn", ".idea"}
    out = []
    for p in paths:
        if not p:
            continue
        if os.path.isfile(p):
            out.append(p)
        elif os.path.isdir(p):
            for root, dirs, files in os.walk(p):
                dirs[:] = [d for d in dirs if d.lower() not in noise]
                for name in files:
                    if name.lower().endswith(suffixes) or name in (
                            "messages", "syslog", "kern.log", "dmesg"):
                        out.append(os.path.join(root, name))
    return list(dict.fromkeys(out))


def _read_logs(paths):
    chunks = []
    for p in paths:
        try:
            with open(p, "r", encoding="utf-8", errors="replace") as fh:
                chunks.append(fh.read())
        except (OSError, UnicodeError):
            continue
    return "\n".join(chunks)


def _evidence_lines(rx_list, text, limit=5):
    """返回命中正则的日志行（去重、截断）。"""
    lines = []
    for line in text.splitlines():
        if any(rx.search(line) for rx in rx_list):
            line = line.strip()
            if line and line not in lines:
                lines.append(line)
                if len(lines) >= limit:
                    break
    return lines


# ---------------------------------------------------------------------------
# CLI 入口
# ---------------------------------------------------------------------------
def run(command_name, causes, supported_terminals, common, argv,
        pending_checks=None):
    """完整 CLI。返回进程退出码。

    退出码：0 正常（含 degraded / unsupported_terminal / not_applicable），
            2 致命（context 缺失 / 端口或 cause 非法）。
    """
    parser = argparse.ArgumentParser(prog=command_name, add_help=True)
    parser.add_argument("--context", required=True,
                        help="context 文件路径（含终端类型、日志路径）")
    parser.add_argument("--terminal-type", default=None,
                        help="端类型（简写或规范名）")
    parser.add_argument("--cause-id", default="all",
                        help="候选根因 id，逗号分隔或 'all'")
    parser.add_argument("--time", default=None,
                        help="故障时间窗（暂用于透传，不改变匹配）")
    args = parser.parse_args(argv)

    # 读 context
    try:
        ctx = common.parse_context(args.context)
    except FileNotFoundError:
        _emit_fatal("context_not_found", "context 文件不存在：%s" % args.context)
        return 2
    except Exception as exc:  # noqa: BLE001
        _emit_fatal("context_invalid", "context 解析失败：%s" % exc)
        return 2

    # 归一化端类型
    terminal = args.terminal_type or ctx.get("terminal_type") or ctx.get("端类型")
    if terminal:
        canon = normalize_terminal(terminal)
        if canon not in KNOWN_TERMINAL_TYPES:
            _emit_fatal("unknown_terminal_type",
                        "未知端类型：%s" % terminal)
            return 2
        terminal = canon
    else:
        _emit_fatal("terminal_type_missing", "未提供端类型")
        return 2

    # 端类型支持校验（SUPPORTED_TERMINALS 为空表示全平台业务，不限制）
    if supported_terminals:
        supported = {normalize_terminal(t) for t in supported_terminals}
        if terminal not in supported:
            out = {
                "command": command_name,
                "status": "degraded",
                "degraded_reason": "unsupported_terminal",
                "terminal_type": terminal,
            }
            print(emit_json(out))
            return 0

    # 筛选候选
    if args.cause_id == "all":
        selected = causes
    else:
        wanted = [c.strip() for c in args.cause_id.split(",") if c.strip()]
        valid_ids = {c["id"] for c in causes}
        for w in wanted:
            if w not in valid_ids:
                _emit_fatal("unknown_cause_id", "未知候选 id：%s" % w)
                return 2
        selected = [c for c in causes if c["id"] in wanted]

    # 逐条验证
    results = []
    for cause in selected:
        r = verify_cause(cause, ctx, terminal, common)
        results.append(r)

    degraded_count = sum(1 for r in results if r["status"] == "degraded")
    verified_count = sum(1 for r in results if r["verified"] is True)

    out = {
        "command": command_name,
        "status": "ok" if degraded_count == 0 else "degraded",
        "total": len(results),
        "degraded_count": degraded_count,
        "verified_count": verified_count,
        "terminal_type": terminal,
        "results": results,
    }

    # 全部候选无 verified=true 时，附加 no_match 托底块
    if verified_count == 0:
        excluded = [r["cause_id"] for r in results if r["verified"] is False]
        insufficient = [
            {"cause_id": r["cause_id"], "degraded_reason": r.get("degraded_reason")}
            for r in results if r["status"] == "degraded"]
        missing_log_kinds = _collect_missing_log_kinds(results, causes)
        out["no_match"] = {
            "excluded": excluded,
            "insufficient": insufficient,
            "missing_log_kinds": missing_log_kinds,
            "pending_confirmations": pending_checks or [],
            "next_user_actions": [],
        }

    print(emit_json(out))
    return 0


def _collect_missing_log_kinds(results, causes):
    """汇总 degraded 候选所需日志种类。"""
    by_id = {c["id"]: c for c in causes}
    kinds = set()
    for r in results:
        if r.get("status") == "degraded":
            c = by_id.get(r.get("cause_id"), {})
            for k in (c.get("log_kinds") or []):
                kinds.add(k)
    return sorted(kinds)


def _emit_fatal(reason, msg):
    print(emit_json({
        "status": "fatal",
        "degraded_reason": reason,
        "message": msg,
    }))
