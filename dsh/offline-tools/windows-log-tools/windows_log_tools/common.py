"""解析 Worker 共用的输出预算、文本清理与时间工具。"""

from __future__ import annotations

import re
from collections.abc import Iterable
from datetime import UTC, datetime
from typing import Any

MAX_FACTS = 400
MAX_FACT_LINE_CHARS = 1600
MAX_TEXT_CHARS = 500

_CONTROL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def clean_text(value: Any, limit: int = MAX_TEXT_CHARS) -> str:
    """单行化并限制长度，避免模型输出被换行、控制字符或超长字段淹没。"""
    if value is None:
        return ""
    text = _CONTROL_RE.sub(" ", str(value)).replace("\r", " ").replace("\n", " ").replace("\t", " ")
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) > limit:
        return text[: max(0, limit - 1)] + "…"
    return text


def iso_utc(value: datetime | None) -> str | None:
    """统一输出毫秒精度的 UTC ISO-8601，保证引用摘要可复现。"""
    if value is None:
        return None
    utc = value.astimezone(UTC) if value.tzinfo else value.replace(tzinfo=UTC)
    return utc.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def parse_iso_utc(value: str | None, name: str) -> datetime | None:
    """解析 ISO-8601；无时区输入按 UTC 解释并在调用结果保留该口径。"""
    if value is None or value == "":
        return None
    if not isinstance(value, str) or len(value) > 80:
        raise ValueError(f"{name} must be an ISO-8601 string of at most 80 characters")
    text = value.strip()
    if text.endswith(("Z", "z")):
        text = text[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError as exc:
        raise ValueError(f"{name} is not a valid ISO-8601 timestamp") from exc
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=UTC)
    return parsed.astimezone(UTC)


def bounded_int(value: Any, fallback: int, low: int, high: int, name: str) -> int:
    if value is None:
        return fallback
    if isinstance(value, bool) or not isinstance(value, int):
        raise ValueError(f"{name} must be an integer between {low} and {high}")
    if value < low or value > high:
        raise ValueError(f"{name} must be between {low} and {high}")
    return value


def bounded_text(value: Any, name: str, max_chars: int = 200) -> str | None:
    if value is None or value == "":
        return None
    if not isinstance(value, str):
        raise ValueError(f"{name} must be a string")
    if len(value) > max_chars:
        raise ValueError(f"{name} must be at most {max_chars} characters")
    return value


def sorted_counts(counter: dict[Any, int] | Iterable[tuple[Any, int]], limit: int) -> list[dict[str, Any]]:
    items = counter.items() if isinstance(counter, dict) else counter
    ordered = sorted(items, key=lambda item: (-int(item[1]), str(item[0])))
    return [{"value": str(key), "count": int(count)} for key, count in ordered[:limit]]


def bounded_facts(lines: Iterable[str], limit: int = MAX_FACTS) -> list[str]:
    """限制事实条数和单行长度，防止临时报告膨胀成新的上下文负担。"""
    result: list[str] = []
    for line in lines:
        text = clean_text(line, MAX_FACT_LINE_CHARS)
        if not text:
            continue
        result.append(text)
        if len(result) >= limit:
            result.append(f"facts_truncated=true at={limit}")
            break
    return result


def ratio(numerator: int | float, denominator: int | float, digits: int = 4) -> float:
    return round(float(numerator) / float(denominator), digits) if denominator else 0.0
