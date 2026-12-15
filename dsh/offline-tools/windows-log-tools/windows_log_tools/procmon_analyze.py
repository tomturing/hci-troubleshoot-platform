"""ProcMon XML 的流式有界解析。"""

from __future__ import annotations

import json
import os
import re
import time
import xml.etree.ElementTree as ET
from collections import Counter
from typing import Any

from .common import bounded_facts, bounded_int, bounded_text, clean_text, ratio

FAILED_RESULTS = {
    "NAME NOT FOUND",
    "PATH NOT FOUND",
    "ACCESS DENIED",
    "SHARING VIOLATION",
    "FILE LOCKED",
    "BUFFER OVERFLOW",
    "BUFFER TOO SMALL",
    "INVALID PARAMETER",
    "NO SUCH FILE",
    "END OF FILE",
    "CANCELLED",
    "INVALID HANDLE",
    "PRIVILEGE NOT HELD",
    "NOT IMPLEMENTED",
    "PIPE BROKEN",
    "NO MORE FILES",
    "HANDLE EOF",
    "UNSUCCESSFUL",
    "INSUFFICIENT RESOURCES",
    "TOO MANY OPENED FILES",
    "NOT FOUND",
    "UNKNOWN",
    "BAD NETWORK PATH",
    "LOGON FAILURE",
    "RPC SERVER UNAVAILABLE",
}
SUCCESS_RESULTS = {"SUCCESS", "OK", "0X0", "NOERROR"}
FAILED_MARKERS = (
    "NOT FOUND",
    "ACCESS DENIED",
    "DENIED",
    "FAILURE",
    "ERROR",
    "VIOLATION",
    "LOCKED",
    "UNSUCCESSFUL",
    "TIMEOUT",
    "CANCELLED",
    "CRASH",
    "EXCEPTION",
    "INVALID",
)
_TIME_RE = re.compile(
    r"^(?:(?P<prefix>上午|下午|AM|PM)\s*)?(?P<hour>\d{1,2}):(?P<minute>\d{2}):(?P<second>\d{2})(?:\.(?P<fraction>\d+))?\s*(?P<suffix>上午|下午|AM|PM)?$",
    re.IGNORECASE,
)


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _direct_children(element: ET.Element) -> dict[str, ET.Element]:
    result: dict[str, ET.Element] = {}
    for child in list(element):
        tag = _local(child.tag)
        if tag not in result:
            result[tag] = child
    return result


def _parse_time_of_day(value: str | None) -> float | None:
    if not value:
        return None
    match = _TIME_RE.match(value.strip())
    if not match:
        return None
    hour = int(match.group("hour"))
    minute = int(match.group("minute"))
    second = int(match.group("second"))
    marker = (match.group("prefix") or match.group("suffix") or "").upper()
    if minute > 59 or second > 59:
        return None
    if marker:
        if hour < 1 or hour > 12:
            return None
        if marker in ("PM", "下午") and hour != 12:
            hour += 12
        elif marker in ("AM", "上午") and hour == 12:
            hour = 0
    elif hour > 23:
        return None
    fraction = match.group("fraction") or ""
    fractional = float(f"0.{fraction}") if fraction else 0.0
    return hour * 3600 + minute * 60 + second + fractional


def _parse_filter_time(value: Any, name: str) -> float | None:
    text = bounded_text(value, name, 40)
    if text is None:
        return None
    parsed = _parse_time_of_day(text)
    if parsed is None:
        raise ValueError(f"{name} must be a time of day in HH:MM:SS[.fffffff] format")
    return parsed


def _is_failed_result(result: str) -> bool:
    upper = result.strip().upper()
    if not upper or upper in SUCCESS_RESULTS:
        return False
    if upper in FAILED_RESULTS:
        return True
    return any(marker in upper for marker in FAILED_MARKERS)


def _parse_options(raw: dict[str, Any]) -> dict[str, Any]:
    pid = raw.get("pid")
    if pid is not None and (isinstance(pid, bool) or not isinstance(pid, int) or pid < 0 or pid > 2_147_483_647):
        raise ValueError("pid must be a non-negative integer")
    time_start = _parse_filter_time(raw.get("time_start"), "time_start")
    time_end = _parse_filter_time(raw.get("time_end"), "time_end")
    if time_start is not None and time_end is not None and time_start > time_end:
        raise ValueError("time_start must not be later than time_end")
    failed_only = raw.get("failed_only", False)
    if not isinstance(failed_only, bool):
        raise ValueError("failed_only must be a boolean")
    return {
        "process": bounded_text(raw.get("process"), "process", 200),
        "pid": pid,
        "operation": bounded_text(raw.get("operation"), "operation", 120),
        "result": bounded_text(raw.get("result"), "result", 120),
        "failed_only": failed_only,
        "keyword": bounded_text(raw.get("keyword"), "keyword", 200),
        "time_start": time_start,
        "time_end": time_end,
        "max_events": bounded_int(raw.get("max_events"), 80, 1, 300, "max_events"),
        "max_scan_events": bounded_int(raw.get("max_scan_events"), 500_000, 1, 5_000_000, "max_scan_events"),
        "deadline_s": bounded_int(raw.get("deadline_s"), 80, 1, 150, "deadline_s"),
    }


def _extract_process(element: ET.Element) -> dict[str, Any]:
    children = _direct_children(element)

    def text(name: str, limit: int = 300) -> str:
        node = children.get(name)
        return clean_text((node.text if node is not None else "") or "", limit)

    module_list = children.get("modulelist")
    return {
        "process_index": text("ProcessIndex", 40),
        "pid": text("ProcessId", 40),
        "parent_pid": text("ParentProcessId", 40),
        "name": text("ProcessName", 160),
        "image_path": text("ImagePath", 500),
        "command_line": text("CommandLine", 500),
        "company": text("CompanyName", 200),
        "version": text("Version", 100),
        "description": text("Description", 300),
        "user": text("User", 160),
        "session": text("Session", 40),
        "integrity": text("Integrity", 80),
        "start_time": text("StartTime", 80),
        "finish_time": text("FinishTime", 80),
        "module_count": sum(1 for _ in list(module_list)) if module_list is not None else 0,
    }


def _extract_stack(element: ET.Element) -> list[str]:
    children = _direct_children(element)
    stack = children.get("Stack")
    if stack is None:
        return []
    frames: list[str] = []
    if len(list(stack)) == 0:
        value = clean_text("".join(stack.itertext()), 400)
        return [value] if value else []
    for child in stack.iter():
        if child is stack or len(list(child)) > 0:
            continue
        value = clean_text("".join(child.itertext()), 240)
        if value:
            frames.append(value)
        if len(frames) >= 8:
            break
    return frames


def _extract_event(element: ET.Element) -> dict[str, Any]:
    children = _direct_children(element)

    def text(name: str, limit: int = 500) -> str:
        node = children.get(name)
        return clean_text((node.text if node is not None else "") or "", limit)

    time_label = text("Time_of_Day", 80)
    raw_pid = text("PID", 40)
    try:
        pid = int(raw_pid) if raw_pid else None
    except ValueError:
        pid = None
    return {
        "time_of_day": time_label,
        "time_seconds": _parse_time_of_day(time_label),
        "process": text("Process_Name", 160),
        "pid": pid,
        "process_index": text("ProcessIndex", 40),
        "thread_id": text("Thread_ID", 40),
        "operation": text("Operation", 120),
        "path": text("Path", 700),
        "result": text("Result", 120),
        "detail": text("Detail", 500),
        "duration": text("Duration", 80),
        "category": text("Category", 120),
        "event_class": text("Event_Class", 80),
        "sequence": text("Sequence", 60),
        "stack": _extract_stack(element),
    }


def _event_fact(event: dict[str, Any]) -> str:
    parts = [
        f"event time={event.get('time_of_day') or '?'}",
        f"process={json.dumps(event.get('process') or '', ensure_ascii=False)}",
        f"pid={event.get('pid') if event.get('pid') is not None else '?'}",
        f"operation={json.dumps(event.get('operation') or '', ensure_ascii=False)}",
        f"result={json.dumps(event.get('result') or '', ensure_ascii=False)}",
        f"path={json.dumps(event.get('path') or '', ensure_ascii=False)}",
    ]
    if event.get("detail"):
        parts.append(f"detail={json.dumps(event['detail'], ensure_ascii=False)}")
    if event.get("duration"):
        parts.append(f"duration={event['duration']}")
    if event.get("stack"):
        parts.append(f"stack={json.dumps(event['stack'][:5], ensure_ascii=False)}")
    return " ".join(parts)


def _top_processes(
    counts: Counter[str], failed: Counter[str], metadata: dict[str, dict[str, Any]], limit: int = 20
) -> list[dict[str, Any]]:
    result: list[dict[str, Any]] = []
    for key, count in sorted(counts.items(), key=lambda item: (-item[1], item[0]))[:limit]:
        meta = metadata.get(key.casefold()) or {}
        result.append(
            {
                "name": key,
                "events": int(count),
                "failed_events": int(failed.get(key, 0)),
                "pid": meta.get("pid") or None,
                "parent_pid": meta.get("parent_pid") or None,
                "process_index": meta.get("process_index") or None,
                "command_line": meta.get("command_line") or None,
                "user": meta.get("user") or None,
                "session": meta.get("session") or None,
                "integrity": meta.get("integrity") or None,
                "company": meta.get("company") or None,
                "version": meta.get("version") or None,
                "image_path": meta.get("image_path") or None,
                "description": meta.get("description") or None,
                "start_time": meta.get("start_time") or None,
                "finish_time": meta.get("finish_time") or None,
                "module_count": meta.get("module_count", 0),
            }
        )
    return result


def _counts_list(counter: Counter[str], key: str, limit: int) -> list[dict[str, Any]]:
    return [
        {key: value, "count": int(count)}
        for value, count in sorted(counter.items(), key=lambda item: (-item[1], item[0]))[:limit]
    ]


def analyze_procmon(path: str, raw_options: dict[str, Any] | None = None) -> dict[str, Any]:
    """流式扫描 ProcMon XML，返回统计与有界代表性事件，不做因果推断。"""
    options = _parse_options(raw_options or {})
    started = time.monotonic()
    deadline = started + options["deadline_s"]
    file_size = os.path.getsize(path)
    base = {
        "schema_version": 1,
        "format": "procmon_xml",
        "parser": {"name": "python-stdlib-xml", "version": "1.0.0"},
        "filters": {
            "process": options["process"],
            "pid": options["pid"],
            "operation": options["operation"],
            "result": options["result"],
            "failed_only": options["failed_only"],
            "keyword": options["keyword"],
            "time_start": None if options["time_start"] is None else round(options["time_start"], 6),
            "time_end": None if options["time_end"] is None else round(options["time_end"], 6),
            "max_events": options["max_events"],
            "max_scan_events": options["max_scan_events"],
        },
    }
    if file_size == 0:
        return {
            **base,
            "status": "empty",
            "summary": {},
            "events": [],
            "coverage": {"file_size_bytes": 0, "parse_errors": 0, "deadline_reached": False},
            "limitations": ["Source file is empty"],
            "facts": [],
        }

    filters_active = any(
        options[key]
        for key in ("process", "pid", "operation", "result", "failed_only", "keyword", "time_start", "time_end")
    )
    events_scanned = 0
    events_parsed = 0
    matching_events = 0
    failed_events = 0
    matched_failed_events = 0
    parse_errors = 0
    scan_limit_reached = False
    deadline_reached = False
    root_tag = ""
    process_elements = 0
    process_metadata_by_index: dict[str, dict[str, Any]] = {}
    process_metadata_by_key: dict[str, dict[str, Any]] = {}
    event_process_keys: set[str] = set()
    process_counts: Counter[str] = Counter()
    process_failed_counts: Counter[str] = Counter()
    operation_counts: Counter[str] = Counter()
    result_counts: Counter[str] = Counter()
    failed_result_counts: Counter[str] = Counter()
    matched_process_counts: Counter[str] = Counter()
    matched_process_failed_counts: Counter[str] = Counter()
    matched_operation_counts: Counter[str] = Counter()
    matched_result_counts: Counter[str] = Counter()
    matched_failed_result_counts: Counter[str] = Counter()
    selected: list[dict[str, Any]] = []
    min_time_seconds: float | None = None
    max_time_seconds: float | None = None
    min_time_label = ""
    max_time_label = ""
    unknown_time_events = 0
    limitations: list[str] = []

    try:
        with open(path, "rb") as handle:
            stack: list[ET.Element] = []
            context = ET.iterparse(handle, events=("start", "end"))
            for event_kind, element in context:
                tag = _local(element.tag)
                if event_kind == "start":
                    if not root_tag:
                        root_tag = tag
                    stack.append(element)
                    continue
                stack.pop()
                parent = stack[-1] if stack else None
                parent_tag = _local(parent.tag) if parent is not None else ""

                if tag == "process":
                    process_elements += 1
                    proc = _extract_process(element)
                    index = proc.get("process_index") or ""
                    if index and len(process_metadata_by_index) < 5000:
                        process_metadata_by_index[index] = proc
                    event_key = f"{proc.get('name') or ''}|{proc.get('pid') or ''}"
                    if event_key not in {"|"} and len(process_metadata_by_key) < 5000:
                        process_metadata_by_key.setdefault(event_key, proc)
                    if len(process_metadata_by_key) < 5000 and proc.get("name"):
                        process_metadata_by_key.setdefault(proc["name"].casefold(), proc)
                elif tag == "event":
                    if events_scanned >= options["max_scan_events"]:
                        scan_limit_reached = True
                        break
                    if events_scanned % 256 == 0 and time.monotonic() >= deadline:
                        deadline_reached = True
                        break
                    events_scanned += 1
                    item = _extract_event(element)
                    events_parsed += 1
                    events_scanned_at_check = events_scanned
                    if events_scanned_at_check % 2048 == 0 and time.monotonic() >= deadline:
                        deadline_reached = True

                    process_name = item.get("process") or ""
                    if not process_name:
                        meta = process_metadata_by_index.get(item.get("process_index") or "")
                        process_name = (meta or {}).get("name") or ""
                        item["process"] = process_name
                    process_key = f"{process_name.casefold()}|{item.get('pid') if item.get('pid') is not None else ''}"
                    event_process_keys.add(process_key)
                    process_counts[process_name] += 1
                    operation = item.get("operation") or ""
                    result = item.get("result") or ""
                    operation_counts[operation] += 1
                    result_counts[result] += 1
                    failed = _is_failed_result(result)
                    if failed:
                        failed_events += 1
                        process_failed_counts[process_name] += 1
                        failed_result_counts[result] += 1

                    seconds = item.get("time_seconds")
                    time_label = item.get("time_of_day") or ""
                    if seconds is not None:
                        if min_time_seconds is None or seconds < min_time_seconds:
                            min_time_seconds = seconds
                            min_time_label = time_label
                        if max_time_seconds is None or seconds > max_time_seconds:
                            max_time_seconds = seconds
                            max_time_label = time_label
                    else:
                        unknown_time_events += 1
                        if not min_time_label or (time_label and time_label < min_time_label):
                            min_time_label = time_label
                        if not max_time_label or (time_label and time_label > max_time_label):
                            max_time_label = time_label

                    excludes = False
                    if options["process"] and options["process"].casefold() not in process_name.casefold():
                        excludes = True
                    if options["pid"] is not None and item.get("pid") != options["pid"]:
                        excludes = True
                    if options["operation"] and operation.casefold() != options["operation"].casefold():
                        excludes = True
                    if options["result"] and result.casefold() != options["result"].casefold():
                        excludes = True
                    if options["failed_only"] and not failed:
                        excludes = True
                    if options["time_start"] is not None and (seconds is None or seconds < options["time_start"]):
                        excludes = True
                    if options["time_end"] is not None and (seconds is None or seconds > options["time_end"]):
                        excludes = True
                    if options["keyword"]:
                        haystack = f"{item.get('path') or ''} {item.get('detail') or ''} {operation}"
                        if options["keyword"].casefold() not in haystack.casefold():
                            excludes = True
                    if excludes:
                        item = None
                    else:
                        matching_events += 1
                        matched_process_counts[process_name] += 1
                        matched_operation_counts[operation] += 1
                        matched_result_counts[result] += 1
                        if failed:
                            matched_failed_events += 1
                            matched_process_failed_counts[process_name] += 1
                            matched_failed_result_counts[result] += 1
                        if len(selected) < options["max_events"]:
                            item["failed"] = failed
                            selected.append(item)
                    if deadline_reached:
                        limitations.append("ProcMon XML scan deadline reached; coverage is partial")
                        break

                if parent is not None and parent_tag in ("processlist", "eventlist") and tag in ("process", "event"):
                    parent.remove(element)
                    element.clear()
    except ET.ParseError as exc:
        parse_errors += 1
        limitations.append(f"ProcMon XML parse stopped early: {clean_text(str(exc), 200)}")
    except Exception as exc:
        parse_errors += 1
        limitations.append(f"ProcMon XML scanner failed: {type(exc).__name__}: {clean_text(exc, 200)}")

    if scan_limit_reached:
        limitations.append(f"ProcMon scan reached max_scan_events={options['max_scan_events']}")
    if deadline_reached and not any("deadline" in item for item in limitations):
        limitations.append("ProcMon XML scan deadline reached; coverage is partial")
    if unknown_time_events:
        limitations.append("Some ProcMon Time_of_Day values could not be normalized")

    recognized = bool(
        process_elements or events_parsed or any(tag in root_tag.casefold() for tag in ("procmon", "processmonitor"))
    )
    if events_parsed == 0 and (parse_errors > 0 or not recognized):
        status = "parser_failed"
    elif scan_limit_reached or deadline_reached or parse_errors > 0:
        status = "partial"
    else:
        status = "complete"

    process_metadata_by_name = {key: value for key, value in process_metadata_by_key.items() if "|" not in key}
    top_processes = _top_processes(process_counts, process_failed_counts, process_metadata_by_name, 20)
    matched_top_processes = _top_processes(
        matched_process_counts, matched_process_failed_counts, process_metadata_by_name, 15
    )
    top_operations = _counts_list(operation_counts, "operation", 20)
    top_results = _counts_list(result_counts, "result", 15)
    top_failed_results = _counts_list(failed_result_counts, "result", 15)
    matched_top_operations = _counts_list(matched_operation_counts, "operation", 15)
    matched_top_results = _counts_list(matched_result_counts, "result", 15)
    matched_top_failed_results = _counts_list(matched_failed_result_counts, "result", 10)

    summary: dict[str, Any] = {
        "process_count": max(process_elements, len(event_process_keys)),
        "events_scanned": events_scanned,
        "events_parsed": events_parsed,
        "matching_events": matching_events,
        "events_returned": len(selected),
        "events_truncated": matching_events > len(selected),
        "failed_events": failed_events,
        "failed_events_pct": round(ratio(failed_events, events_parsed) * 100, 3),
        "time_range": {"start": min_time_label or None, "end": max_time_label or None},
        "top_processes": top_processes,
        "top_operations": top_operations,
        "top_results": top_results,
        "top_failed_results": top_failed_results,
    }
    if filters_active:
        summary["matched_summary"] = {
            "events": matching_events,
            "failed_events": matched_failed_events,
            "failed_events_pct": round(ratio(matched_failed_events, matching_events) * 100, 3),
            "top_processes": matched_top_processes,
            "top_operations": matched_top_operations,
            "top_results": matched_top_results,
            "top_failed_results": matched_top_failed_results,
        }

    facts: list[str] = [
        f"procmon root={json.dumps(root_tag, ensure_ascii=False)} size_bytes={file_size} process_count={summary['process_count']}",
        f"events scanned={events_scanned} parsed={events_parsed} matching={matching_events} returned={len(selected)} failed={failed_events} "
        f"failed_pct={summary['failed_events_pct']} parse_errors={parse_errors} partial={str(status == 'partial').lower()}",
        f"time_range start={json.dumps(min_time_label or '', ensure_ascii=False)} end={json.dumps(max_time_label or '', ensure_ascii=False)} time_basis=Time_of_Day",
    ]
    for item in top_processes[:12]:
        facts.append(
            f"top_process name={json.dumps(item['name'], ensure_ascii=False)} events={item['events']} failed_events={item['failed_events']} "
            f"pid={item.get('pid') or '?'} company={json.dumps(item.get('company') or '', ensure_ascii=False)} "
            f"image_path={json.dumps(item.get('image_path') or '', ensure_ascii=False)}"
        )
    for item in top_operations[:12]:
        facts.append(
            f"top_operation operation={json.dumps(item['operation'], ensure_ascii=False)} count={item['count']}"
        )
    for item in top_results[:10]:
        facts.append(f"top_result result={json.dumps(item['result'], ensure_ascii=False)} count={item['count']}")
    for item in top_failed_results[:10]:
        facts.append(f"top_failed_result result={json.dumps(item['result'], ensure_ascii=False)} count={item['count']}")
    if filters_active:
        facts.append(
            f"matched events={matching_events} failed_events={matched_failed_events} failed_pct={summary['matched_summary']['failed_events_pct']}"
        )
        for item in matched_top_operations[:8]:
            facts.append(
                f"matched_operation operation={json.dumps(item['operation'], ensure_ascii=False)} count={item['count']}"
            )
        for item in matched_top_results[:8]:
            facts.append(
                f"matched_result result={json.dumps(item['result'], ensure_ascii=False)} count={item['count']}"
            )
    for item in selected:
        facts.append(_event_fact(item))
    if status == "parser_failed":
        facts = []

    return {
        **base,
        "status": status,
        "summary": summary,
        "events": selected,
        "coverage": {
            "file_size_bytes": file_size,
            "root_tag": root_tag,
            "process_elements": process_elements,
            "events_scanned": events_scanned,
            "events_parsed": events_parsed,
            "scan_limit": options["max_scan_events"],
            "scan_limit_reached": scan_limit_reached,
            "parse_errors": parse_errors,
            "deadline_reached": deadline_reached,
            "unknown_time_events": unknown_time_events,
        },
        "limitations": list(dict.fromkeys(limitations))[:30],
        "facts": bounded_facts(facts),
    }
