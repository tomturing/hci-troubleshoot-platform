"""HCI 版本门禁的 Python 侧单一事实源（与 Go/TS 同口径）。

第一性原理：版本是节点只读文件里的事实，acli 1.0.x 支持下限为 HCI >= 6.3.0。
对抗性审查：按 major.minor.patch 整数逐位比较（6.10.0 > 6.3.0，字典序会翻车），
后缀 _R1/_CSSP4.0.12 仅用于展示；读不到版本时保守放行并记 warn 日志供运营分析。
"""

from __future__ import annotations

import re

MIN_SUPPORTED_HCI_VERSION = "6.3.0"
_VERSION_RE = re.compile(r"^\d+\.\d+\.\d+[A-Za-z0-9._-]*")
_MIN_MAJOR = 5
_MAX_LEN = 32


def parse_hci_version(output: str) -> str:
    """从版本文件原文中取首个主版本 >= 5 的 x.y.z，保留补丁后缀。"""
    for raw in output.replace("\r", "").split("\n"):
        line = raw.strip()
        if not line:
            continue
        if "=" in line:
            key, _, value = line.partition("=")
            if not any(ch in key.strip() for ch in (" ", ".")):
                line = value.strip()
        match = _VERSION_RE.match(line)
        if not match:
            continue
        version = match.group(0)
        if int(version.split(".")[0]) < _MIN_MAJOR:
            continue
        return version[:_MAX_LEN]
    return ""


def compare_hci_version(version: str, required: str = MIN_SUPPORTED_HCI_VERSION) -> int | None:
    """按三段整数逐位比较；返回 -1/0/1，不可解析返回 None。"""
    a = _triple(version)
    b = _triple(required)
    if a is None or b is None:
        return None
    for left, right in zip(a, b, strict=True):
        if left < right:
            return -1
        if left > right:
            return 1
    return 0


def evaluate_hci_version(version: str | None) -> tuple[str, str]:
    """返回 (state, clean_version)；state 为 supported / unsupported / unknown。"""
    clean = (version or "").strip()
    if not clean:
        return "unknown", ""
    cmp = compare_hci_version(clean)
    if cmp is None:
        return "unknown", clean
    return ("unsupported" if cmp < 0 else "supported"), clean


def _triple(version: str) -> tuple[int, int, int] | None:
    match = _VERSION_RE.match(version.strip())
    if not match:
        return None
    parts = match.group(0).split(".")[:3]
    if len(parts) < 3:
        return None
    # 第三段可能带 _R1 / _CSSP4.0.12 后缀，只取前导数字。
    parts[2] = re.match(r"^\d+", parts[2]).group(0) if re.match(r"^\d+", parts[2]) else ""
    try:
        nums = tuple(int(part) for part in parts)
    except ValueError:
        return None
    return nums  # type: ignore[return-value]
