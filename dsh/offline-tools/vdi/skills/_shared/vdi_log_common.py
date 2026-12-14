#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""vdi_log_common.py — 共享日志/上下文解析库。

所有 VDI 排障专项 SKILL（vdc-* / vdi-pc / vdi-vdesk-diskmap / vdi-win-boot-repair 等）
的 ``dsh/offline-tools/vdi/skills/_shared/scripts/common.py`` 都是本库的薄封装：它们只声明本业务特有的
``LOG_KINDS`` / ``LOG_KIND_FILENAMES`` / ``LOG_KIND_TO_PLATFORM`` 等数据，
然后 ``globals().update(build_api(config))`` 注入共享 API，供
``dsh/offline-tools/vdi/skills/_shared/scripts/analyze.py`` 与 ``tests/`` 使用。

本库只依赖标准库，不依赖任何第三方包。
"""

import json
import os
import re
import sys

# ---------------------------------------------------------------------------
# 端类型全集（规范名）
# ---------------------------------------------------------------------------
# 与 ``skills/vdi-log-analyzer/references/registry.json`` 的 terminal_types 一致。
# 规范名是「端类型 + 形态」的完整中文名，如 ``windows客户端`` / ``windows虚拟机``。
KNOWN_TERMINAL_TYPES = (
    "android4瘦终端",
    "android8瘦终端",
    "debian瘦终端",
    "linux客户端",
    "mac客户端",
    "windows客户端",
    "PC一体化客户端",
    "iphone客户端",
    "aphone客户端",
    "sdxc客户端",
    "TCI胖终端",
    "linux虚拟机",
    "windows虚拟机",
    "HCI虚拟机",
    "sbc1远程应用",
    "sbc2远程应用",
    "pc工作站",
    "qemu",
    "vdc",
    "IOM",
    "aspace",
)

# 简写别名 → 规范名。SKILL 的 ``SUPPORTED_TERMINALS`` 与 CLI ``--terminal-type``
# 允许用简写（如 ``windows``），本映射用于归一化。
TERMINAL_ALIASES = {
    "windows": "windows客户端",
    "windows客户端": "windows客户端",
    "windows虚拟机": "windows虚拟机",
    "win": "windows客户端",
    "linux": "linux客户端",
    "linux客户端": "linux客户端",
    "linux虚拟机": "linux虚拟机",
    "mac": "mac客户端",
    "mac客户端": "mac客户端",
    "android": "android4瘦终端",
    "android4": "android4瘦终端",
    "android8": "android8瘦终端",
    "android4瘦终端": "android4瘦终端",
    "android8瘦终端": "android8瘦终端",
    "debian": "debian瘦终端",
    "debian瘦终端": "debian瘦终端",
    "tci": "TCI胖终端",
    "TCI胖终端": "TCI胖终端",
    "pc": "pc工作站",
    "pc工作站": "pc工作站",
    "PC一体化客户端": "PC一体化客户端",
    "iphone客户端": "iphone客户端",
    "aphone客户端": "aphone客户端",
    "sdxc客户端": "sdxc客户端",
    "HCI虚拟机": "HCI虚拟机",
    "sbc1远程应用": "sbc1远程应用",
    "sbc2远程应用": "sbc2远程应用",
    "qemu": "qemu",
    "vdc": "vdc",
    "IOM": "IOM",
    "aspace": "aspace",
}


def normalize_terminal(value):
    """把任意端类型写法归一化为规范名；未知值原样返回（调用方再判 unknown）。"""
    if not value:
        return value
    if value in KNOWN_TERMINAL_TYPES:
        return value
    return TERMINAL_ALIASES.get(value, value)


# ---------------------------------------------------------------------------
# 平台根字段（context 里的「平台根目录」键，值为目录，其下按文件名递归找日志）
# ---------------------------------------------------------------------------
PLATFORM_ROOT_KEYS = {
    "terminal": "终端日志",
    "agent": "agent日志",
    "vdc": "vdc日志",
    "qemu": "qemu日志",
}


# ---------------------------------------------------------------------------
# context 解析（flat 模式）
# ---------------------------------------------------------------------------
def parse_context(ctx_path):
    """解析 context 文件为 dict。

    context 为 Markdown，正文行 ``key: value`` 或 ``key value``；也兼容
    ``- key: value`` 列表行与 ``| key | value |`` 简单表格。值去掉行尾注释
    （``#`` 后内容，但保留 ``C#`` 之类非注释场景已尽量保守）。空文件/不存在
    抛 ``FileNotFoundError``，由调用方决定降级。
    """
    if not ctx_path:
        raise ValueError("context path is empty")
    if not os.path.isfile(ctx_path):
        raise FileNotFoundError(ctx_path)

    data = {}
    with open(ctx_path, "r", encoding="utf-8") as fh:
        for raw in fh:
            line = raw.rstrip("\n").rstrip("\r").strip()
            if not line:
                continue
            # 跳过标题、分隔线、代码块围栏
            if line.startswith("#") and not line.startswith("# "):
                # 形如 ``# ctx`` 的标题行跳过；``#key: val`` 不作为字段
                if re.match(r"^#{1,6}\s+\S", line):
                    continue
            if line.startswith("```"):
                continue
            if set(line) <= {"-", "=", "|", ":", " "}:
                continue

            # 列表项 ``- key: value``
            if line.startswith("- "):
                line = line[2:].strip()

            # 表格行 ``| key | value |`` 简化为 key: value
            if line.startswith("|") and line.endswith("|"):
                cells = [c.strip() for c in line.strip("|").split("|")]
                if len(cells) >= 2 and cells[0]:
                    _merge_value(data, cells[0], cells[1])
                    continue

            # key: value 或 key value
            m = re.match(r"^([^:：=\t]+?)\s*[:：=]\s*(.*)$", line)
            if m:
                _merge_value(data, m.group(1).strip(), m.group(2).strip())
                continue

            # 退化为 ``key  value``（首个空白切分）
            parts = line.split(None, 1)
            if len(parts) == 2:
                _merge_value(data, parts[0], parts[1].strip())

    return data


def _merge_value(data, key, value):
    """把值并入 dict；同键重复时转为列表（保留多值，如多个日志路径）。"""
    value = _strip_comment(value)
    if key in data:
        existing = data[key]
        if isinstance(existing, list):
            existing.append(value)
        else:
            data[key] = [existing, value]
    else:
        data[key] = value


def _strip_comment(value):
    """去掉行尾 ``#`` 注释（保留 URL 的 ``#`` 与 ``C#`` 等）。"""
    idx = value.find("#")
    if idx < 0:
        return value
    # 若 ``#`` 前有 URL 特征（``://``）或紧跟字母数字（如 C#），不当作注释
    prefix = value[:idx]
    if "://" in prefix:
        return value
    if prefix and prefix[-1].isalnum() and len(prefix) >= 2 and prefix[-2] == "":
        pass
    # 保守：仅当 ``#`` 前后是空白或行尾时视为注释
    before_ok = idx == 0 or value[idx - 1].isspace()
    after = value[idx + 1:]
    after_ok = not after or after[0].isspace()
    if before_ok or after_ok:
        return prefix.rstrip()
    return value


# ---------------------------------------------------------------------------
# 日志路径解析
# ---------------------------------------------------------------------------
def extract_log_paths(ctx, kind, config=None):
    """从 context 里解析某 log kind 对应的日志文件/目录路径列表。

    ``config`` 为 build_api 注入时的配置，含 ``log_kinds``（kind → 可接受的
    context 键名元组）与 ``log_kind_to_platform``。未显式传 config 时从模块级
    ``_ACTIVE_CONFIG`` 取（build_api 已设置）。
    """
    cfg = config or _ACTIVE_CONFIG or {}
    log_kinds = cfg.get("log_kinds", {})
    platform_map = cfg.get("log_kind_to_platform", {})

    keys = log_kinds.get(kind, (kind,))
    platform = platform_map.get(kind)
    root_key = PLATFORM_ROOT_KEYS.get(platform)

    paths = []
    for key in keys:
        if key in ctx:
            _collect_paths(ctx[key], paths)
    # 平台根目录字段：其值为目录，须在目录下按文件名递归找日志（见下方
    # resolve，common.py 会在需要时进一步用 LOG_KIND_FILENAMES 过滤）。
    if root_key and root_key in ctx:
        _collect_paths(ctx[root_key], paths)

    return _dedupe(paths)


def _collect_paths(value, out):
    if isinstance(value, (list, tuple)):
        for v in value:
            _collect_paths(v, out)
    elif value:
        out.append(str(value))


def _dedupe(paths):
    seen = []
    for p in paths:
        if p and p not in seen:
            seen.append(p)
    return seen


# ---------------------------------------------------------------------------
# JSON 输出（严格 UTF-8）
# ---------------------------------------------------------------------------
def emit_json(obj):
    """把对象序列化为 UTF-8 JSON 字符串，ensure_ascii=False 保证中文可读。"""
    return json.dumps(obj, ensure_ascii=False, indent=2)


def emit_json_bytes(obj):
    """返回 UTF-8 字节串，供 stdout.buffer 直接写出（绕过宿主代码页）。"""
    return (json.dumps(obj, ensure_ascii=False, indent=2) + "\n").encode("utf-8")


# ---------------------------------------------------------------------------
# 自检
# ---------------------------------------------------------------------------
def _selftest():
    """返回 [(label, ok), ...]，供 ``common.py`` 的 ``if __name__ == "__main__"`` 用。"""
    checks = []
    checks.append(("parse_context_flat", _t_parse_flat()))
    checks.append(("parse_context_list", _t_parse_list()))
    checks.append(("normalize_terminal", _t_normalize()))
    checks.append(("extract_log_paths", _t_extract()))
    return checks


def _t_parse_flat():
    import tempfile
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", suffix=".md",
                                     delete=False) as fh:
        fh.write("# ctx\n终端日志: /tmp/logs\nvdc日志: /tmp/vdc\n")
        path = fh.name
    try:
        d = parse_context(path)
        return d.get("终端日志") == "/tmp/logs" and d.get("vdc日志") == "/tmp/vdc"
    finally:
        os.remove(path)


def _t_parse_list():
    import tempfile
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", suffix=".md",
                                     delete=False) as fh:
        fh.write("# ctx\n- 终端日志: /a\n- 终端日志: /b\n")
        path = fh.name
    try:
        d = parse_context(path)
        v = d.get("终端日志")
        return isinstance(v, list) and v == ["/a", "/b"]
    finally:
        os.remove(path)


def _t_normalize():
    return (normalize_terminal("windows") == "windows客户端"
            and normalize_terminal("windows虚拟机") == "windows虚拟机"
            and normalize_terminal("android8瘦终端") == "android8瘦终端")


def _t_extract():
    ctx = {"client_log": "/tmp/a.log", "终端日志": "/tmp/root"}
    cfg = {
        "log_kinds": {"client_log": ("client_log", "终端日志",)},
        "log_kind_to_platform": {"client_log": "terminal"},
    }
    paths = extract_log_paths(ctx, "client_log", config=cfg)
    return "/tmp/a.log" in paths and "/tmp/root" in paths


# ---------------------------------------------------------------------------
# build_api
# ---------------------------------------------------------------------------
_ACTIVE_CONFIG = {}


def build_api(config=None):
    """返回共享 API dict，供 ``globals().update(...)`` 注入。

    ``config`` 可为完整 CONFIG（含 ctx_mode/path_key 等）或精简 dict（只含
    log_kinds 等）。本实现只依赖 log_kinds / log_kind_filenames /
    log_kind_to_platform，其余键忽略。
    """
    global _ACTIVE_CONFIG
    cfg = config or {}
    _ACTIVE_CONFIG = cfg

    api = {
        "parse_context": parse_context,
        "extract_log_paths": extract_log_paths,
        "emit_json": emit_json,
        "emit_json_bytes": emit_json_bytes,
        "normalize_terminal": normalize_terminal,
        "PLATFORM_ROOT_KEYS": PLATFORM_ROOT_KEYS,
        "KNOWN_TERMINAL_TYPES": KNOWN_TERMINAL_TYPES,
        "_selftest": _selftest,
    }
    return api


if __name__ == "__main__":
    results = _selftest()
    failed = [label for label, ok in results if not ok]
    print(emit_json({
        "command": "_selftest",
        "status": "ok" if not failed else "degraded",
        "passed": len(results) - len(failed),
        "failed": len(failed),
        "failures": failed,
    }))
    sys.exit(0 if not failed else 1)
