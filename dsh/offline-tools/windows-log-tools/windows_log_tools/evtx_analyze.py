"""EVTX 事件日志的有界离线解析。"""

from __future__ import annotations

import json
import os
import time
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import UTC, datetime
from typing import Any

from .common import (
    bounded_facts,
    bounded_int,
    bounded_text,
    clean_text,
    iso_utc,
    parse_iso_utc,
)

EVTX_EVENT_NS = "http://schemas.microsoft.com/win/2004/08/events/event"
EVTX_CHUNK_SIZE = 0x10000
EVTX_RECORD_HEADER_SIZE = 0x18


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _direct_child(element: ET.Element, name: str) -> ET.Element | None:
    for child in list(element):
        if _local(child.tag) == name:
            return child
    return None


def _first_descendant(element: ET.Element, name: str) -> ET.Element | None:
    for child in element.iter():
        if child is not element and _local(child.tag) == name:
            return child
    return None


def _parse_event_xml(xml_text: str, record_timestamp: datetime, record_num: int) -> dict[str, Any]:
    root = ET.fromstring(xml_text)
    system = _direct_child(root, "System")
    if system is None:
        raise ValueError("Event has no System element")

    provider_el = _direct_child(system, "Provider")
    event_id_el = _direct_child(system, "EventID")
    level_el = _direct_child(system, "Level")
    task_el = _direct_child(system, "Task")
    opcode_el = _direct_child(system, "Opcode")
    keywords_el = _direct_child(system, "Keywords")
    time_el = _direct_child(system, "TimeCreated")
    record_el = _direct_child(system, "EventRecordID")
    channel_el = _direct_child(system, "Channel")
    computer_el = _direct_child(system, "Computer")
    execution_el = _direct_child(system, "Execution")
    security_el = _direct_child(system, "Security")

    event_id = None
    if event_id_el is not None:
        try:
            event_id = int((event_id_el.text or "").strip())
        except ValueError:
            event_id = None
    level = None
    if level_el is not None:
        try:
            level = int((level_el.text or "").strip())
        except ValueError:
            level = None

    timestamp = record_timestamp
    raw_time = time_el.attrib.get("SystemTime", "").strip() if time_el is not None else ""
    if raw_time:
        try:
            timestamp = parse_iso_utc(raw_time, "TimeCreated/SystemTime") or record_timestamp
        except ValueError:
            timestamp = record_timestamp

    data_items: list[dict[str, str]] = []
    data_truncated = False
    event_data = _direct_child(root, "EventData")
    if event_data is not None:
        for item in list(event_data):
            if _local(item.tag) not in {"Data", "Binary", "ComplexData"}:
                continue
            value = clean_text("".join(item.itertext()), 300)
            if not value:
                continue
            if len(data_items) >= 24:
                data_truncated = True
                break
            data_items.append({"name": clean_text(item.attrib.get("Name", ""), 100), "value": value})
    if not data_items:
        user_data = _direct_child(root, "UserData")
        if user_data is not None:
            for item in user_data.iter():
                if item is user_data or len(list(item)) > 0:
                    continue
                value = clean_text("".join(item.itertext()), 300)
                if not value:
                    continue
                if len(data_items) >= 24:
                    data_truncated = True
                    break
                data_items.append({"name": clean_text(_local(item.tag), 100), "value": value})

    message = ""
    rendering = _first_descendant(root, "RenderingInfo")
    if rendering is not None:
        message_el = _direct_child(rendering, "Message")
        if message_el is not None:
            message = clean_text("".join(message_el.itertext()), 600)

    return {
        "timestamp": iso_utc(timestamp),
        "record_id": clean_text((record_el.text if record_el is not None else "") or record_num, 80),
        "event_id": event_id,
        "level": level,
        "provider": clean_text(provider_el.attrib.get("Name", "") if provider_el is not None else "", 180),
        "channel": clean_text((channel_el.text if channel_el is not None else "") or "", 120),
        "computer": clean_text((computer_el.text if computer_el is not None else "") or "", 160),
        "task": clean_text((task_el.text if task_el is not None else "") or "", 80),
        "opcode": clean_text((opcode_el.text if opcode_el is not None else "") or "", 80),
        "keywords": clean_text((keywords_el.text if keywords_el is not None else "") or "", 80),
        "process_id": clean_text(execution_el.attrib.get("ProcessID", "") if execution_el is not None else "", 40),
        "thread_id": clean_text(execution_el.attrib.get("ThreadID", "") if execution_el is not None else "", 40),
        "security_uid": clean_text(security_el.attrib.get("UserID", "") if security_el is not None else "", 120),
        "message": message,
        "data": data_items,
        "data_truncated": data_truncated,
    }


def _parse_options(raw: dict[str, Any]) -> dict[str, Any]:
    event_ids = raw.get("event_ids") or []
    levels = raw.get("levels") or []
    if not isinstance(event_ids, list) or len(event_ids) > 50:
        raise ValueError("event_ids must be an array of at most 50 integers")
    if not isinstance(levels, list) or len(levels) > 6:
        raise ValueError("levels must be an array of at most 6 integers")
    normalized_ids: list[int] = []
    for value in event_ids:
        if isinstance(value, bool) or not isinstance(value, int) or value < 0 or value > 65535:
            raise ValueError("event_ids must contain integers between 0 and 65535")
        normalized_ids.append(value)
    normalized_levels: list[int] = []
    for value in levels:
        if isinstance(value, bool) or not isinstance(value, int) or value < 0 or value > 5:
            raise ValueError("levels must contain integers between 0 and 5")
        normalized_levels.append(value)
    start_time = parse_iso_utc(raw.get("start_time"), "start_time")
    end_time = parse_iso_utc(raw.get("end_time"), "end_time")
    if start_time and end_time and start_time > end_time:
        raise ValueError("start_time must not be later than end_time")
    return {
        "start_time": start_time,
        "end_time": end_time,
        "event_ids": sorted(set(normalized_ids)),
        "levels": sorted(set(normalized_levels)),
        "provider": bounded_text(raw.get("provider"), "provider", 200),
        "channel": bounded_text(raw.get("channel"), "channel", 200),
        "keyword": bounded_text(raw.get("keyword"), "keyword", 200),
        "max_events": bounded_int(raw.get("max_events"), 80, 1, 200, "max_events"),
        "deadline_s": bounded_int(raw.get("deadline_s"), 40, 1, 160, "deadline_s"),
    }


def _matches(event: dict[str, Any], xml_text: str, options: dict[str, Any]) -> bool:
    timestamp = datetime.fromisoformat(event["timestamp"].replace("Z", "+00:00")) if event.get("timestamp") else None
    if options["start_time"] and (timestamp is None or timestamp < options["start_time"]):
        return False
    if options["end_time"] and (timestamp is None or timestamp > options["end_time"]):
        return False
    if options["event_ids"] and event.get("event_id") not in options["event_ids"]:
        return False
    if options["levels"] and event.get("level") not in options["levels"]:
        return False
    if options["provider"] and options["provider"].casefold() not in (event.get("provider") or "").casefold():
        return False
    if options["channel"] and options["channel"].casefold() not in (event.get("channel") or "").casefold():
        return False
    return not (options["keyword"] and options["keyword"].casefold() not in xml_text.casefold())


def _event_fact(event: dict[str, Any]) -> str:
    data = " | ".join(
        f"{item['name']}={item['value']}" if item["name"] else item["value"] for item in event.get("data", [])
    )
    parts = [
        f"event time={event.get('timestamp') or '?'}",
        f"event_id={event.get('event_id') if event.get('event_id') is not None else '?'}",
        f"level={event.get('level') if event.get('level') is not None else '?'}",
        f"provider={json.dumps(event.get('provider') or '', ensure_ascii=False)}",
        f"channel={json.dumps(event.get('channel') or '', ensure_ascii=False)}",
        f"computer={json.dumps(event.get('computer') or '', ensure_ascii=False)}",
        f"record_id={event.get('record_id') or '?'}",
    ]
    if event.get("process_id") or event.get("thread_id"):
        parts.append(f"pid={event.get('process_id') or '?'}:tid={event.get('thread_id') or '?'}")
    if data:
        parts.append(f"data={data}")
    if event.get("message"):
        parts.append(f"message={json.dumps(event['message'], ensure_ascii=False)}")
    return " ".join(parts)


def analyze_evtx(path: str, raw_options: dict[str, Any] | None = None) -> dict[str, Any]:
    """解析一个 EVTX 文件；只返回有界摘要和代表性事件，不输出原始 XML。"""
    options = _parse_options(raw_options or {})
    started = time.monotonic()
    deadline = started + options["deadline_s"]
    file_size = os.path.getsize(path)
    base = {
        "schema_version": 1,
        "format": "evtx",
        "parser": {"name": "python-evtx", "version": "0.8.0"},
        "filters": {
            "start_time": iso_utc(options["start_time"]),
            "end_time": iso_utc(options["end_time"]),
            "event_ids": options["event_ids"],
            "levels": options["levels"],
            "provider": options["provider"],
            "channel": options["channel"],
            "keyword": options["keyword"],
            "max_events": options["max_events"],
        },
    }
    if file_size == 0:
        return {
            **base,
            "status": "empty",
            "summary": {"events_scanned": 0, "events_parsed": 0, "matching_events": 0, "events_returned": 0},
            "coverage": {"file_size_bytes": 0, "deadline_reached": False, "parse_errors": 0},
            "limitations": ["Source file is empty"],
            "facts": [],
        }
    if file_size < 0x1000:
        return {
            **base,
            "status": "parser_failed",
            "summary": {},
            "coverage": {"file_size_bytes": file_size, "deadline_reached": False, "parse_errors": 1},
            "limitations": ["File is smaller than the EVTX file header"],
            "facts": [],
        }

    try:
        from Evtx.Evtx import Evtx as EvtxFile
    except ImportError as exc:
        return {
            **base,
            "status": "unavailable",
            "summary": {},
            "coverage": {"file_size_bytes": file_size, "deadline_reached": False, "parse_errors": 0},
            "limitations": [f"python-evtx is unavailable: {clean_text(exc, 240)}"],
            "facts": [],
        }

    limitations: list[str] = []
    events_scanned = 0
    events_parsed = 0
    matching_events = 0
    parse_errors = 0
    chunks_scanned = 0
    chunks_failed = 0
    deadline_reached = False
    trailing_partial_chunk = False
    first_timestamp: datetime | None = None
    last_timestamp: datetime | None = None
    matched_first: datetime | None = None
    matched_last: datetime | None = None
    event_id_counts: Counter[int] = Counter()
    level_counts: Counter[int] = Counter()
    provider_counts: Counter[str] = Counter()
    channel_counts: Counter[str] = Counter()
    selected: list[dict[str, Any]] = []
    header_info: dict[str, Any] = {}

    try:
        with EvtxFile(path) as evtx:
            header = evtx.get_file_header()
            if not header.check_magic():
                return {
                    **base,
                    "status": "parser_failed",
                    "summary": {},
                    "coverage": {"file_size_bytes": file_size, "deadline_reached": False, "parse_errors": 1},
                    "limitations": ["EVTX file magic does not match ElfFile"],
                    "facts": [],
                }
            header_verified = bool(header.verify())
            declared_chunks = int(header.chunk_count())
            chunk_slots = max(0, (file_size - int(header.header_chunk_size())) // EVTX_CHUNK_SIZE)
            trailing_partial_chunk = ((file_size - int(header.header_chunk_size())) % EVTX_CHUNK_SIZE) != 0
            header_info = {
                "header_verified": header_verified,
                "major_version": int(header.major_version()),
                "minor_version": int(header.minor_version()),
                "declared_chunks": declared_chunks,
                "chunk_slots": chunk_slots,
                "dirty": bool(header.is_dirty()),
                "full": bool(header.is_full()),
            }
            if not header_verified:
                limitations.append("EVTX header version or checksum verification failed")
            if trailing_partial_chunk:
                limitations.append("EVTX file ends with an incomplete 64 KiB chunk")

            for chunk in header.chunks(include_inactive=True):
                if deadline_reached:
                    break
                try:
                    if time.monotonic() >= deadline:
                        deadline_reached = True
                        limitations.append("EVTX scan deadline reached; coverage is partial")
                        break
                    if not chunk.check_magic():
                        # 预分配文件尾部的全零空间不是坏 chunk；含非零元数据的坏 chunk 则记录为覆盖缺口。
                        raw_header = chunk.unpack_binary(0, 16)
                        if any(raw_header):
                            chunks_failed += 1
                            parse_errors += 1
                            limitations.append("One EVTX chunk header is invalid")
                        continue
                    chunks_scanned += 1
                    try:
                        if not chunk.verify():
                            parse_errors += 1
                            limitations.append("One EVTX chunk checksum verification failed")
                    except Exception:
                        parse_errors += 1
                        limitations.append("One EVTX chunk checksum could not be verified")

                    last_record_end_rel: int | None = None
                    expected_end_rel = min(int(chunk.next_record_offset()), EVTX_CHUNK_SIZE)
                    chunk_offset = int(chunk.offset())
                    iterator = iter(chunk.records())
                    while True:
                        try:
                            record = next(iterator)
                        except StopIteration:
                            break
                        except Exception as exc:
                            parse_errors += 1
                            limitations.append(f"EVTX record boundary stopped at a corrupt chunk: {type(exc).__name__}")
                            break
                        events_scanned += 1
                        if events_scanned % 64 == 0 and time.monotonic() >= deadline:
                            deadline_reached = True
                            limitations.append("EVTX scan deadline reached; coverage is partial")
                            break
                        record_end_rel = int(record.offset()) + int(record.length()) - chunk_offset
                        if last_record_end_rel is None or record_end_rel > last_record_end_rel:
                            last_record_end_rel = record_end_rel
                        try:
                            record_timestamp = record.timestamp()
                            if record_timestamp.tzinfo is None:
                                record_timestamp = record_timestamp.replace(tzinfo=UTC)
                            else:
                                record_timestamp = record_timestamp.astimezone(UTC)
                            xml_text = record.xml()
                            event = _parse_event_xml(xml_text, record_timestamp, int(record.record_num()))
                        except Exception as exc:
                            parse_errors += 1
                            if len(limitations) < 30:
                                limitations.append(f"EVTX record XML parse failed: {type(exc).__name__}")
                            continue
                        events_parsed += 1
                        event_time = datetime.fromisoformat(event["timestamp"].replace("Z", "+00:00"))
                        if first_timestamp is None or event_time < first_timestamp:
                            first_timestamp = event_time
                        if last_timestamp is None or event_time > last_timestamp:
                            last_timestamp = event_time
                        if not _matches(event, xml_text, options):
                            continue
                        matching_events += 1
                        if matched_first is None or event_time < matched_first:
                            matched_first = event_time
                        if matched_last is None or event_time > matched_last:
                            matched_last = event_time
                        if event.get("event_id") is not None:
                            event_id_counts[event["event_id"]] += 1
                        if event.get("level") is not None:
                            level_counts[event["level"]] += 1
                        provider_counts[event.get("provider") or ""] += 1
                        channel_counts[event.get("channel") or ""] += 1
                        if len(selected) < options["max_events"]:
                            selected.append(event)

                    if (
                        not deadline_reached
                        and expected_end_rel > 0x200
                        and (last_record_end_rel is None or last_record_end_rel + 8 < expected_end_rel)
                    ):
                        parse_errors += 1
                        limitations.append("One EVTX chunk ended before its declared record boundary")
                    if deadline_reached:
                        break
                except Exception as exc:
                    chunks_failed += 1
                    parse_errors += 1
                    limitations.append(f"EVTX chunk scan failed: {type(exc).__name__}")
    except Exception as exc:
        if not chunks_scanned and not events_scanned:
            return {
                **base,
                "status": "parser_failed",
                "summary": {},
                "coverage": {
                    "file_size_bytes": file_size,
                    "parse_errors": parse_errors + 1,
                    "deadline_reached": deadline_reached,
                },
                "limitations": [f"EVTX parser failed: {type(exc).__name__}: {clean_text(exc, 240)}"],
                "facts": [],
            }
        parse_errors += 1
        limitations.append(f"EVTX parser stopped early: {type(exc).__name__}")

    if not limitations and file_size > 0x1000 and chunks_scanned == 0 and parse_errors == 0:
        limitations.append("No EVTX data chunks were present in the file")

    partial = bool(
        deadline_reached
        or parse_errors > 0
        or chunks_failed > 0
        or trailing_partial_chunk
        or (header_info and not header_info.get("header_verified", False))
    )
    if (
        chunks_scanned == 0
        and events_scanned == 0
        and (parse_errors > 0 or not header_info.get("header_verified", False))
    ):
        status = "parser_failed"
    else:
        status = "partial" if partial else "complete"

    selected.sort(key=lambda item: (item.get("timestamp") or "", item.get("record_id") or ""))
    facts: list[str] = [
        f"file format=evtx size_bytes={file_size}",
        f"header verified={str(header_info.get('header_verified', False)).lower()} major={header_info.get('major_version', '?')} minor={header_info.get('minor_version', '?')} declared_chunks={header_info.get('declared_chunks', '?')} chunk_slots={header_info.get('chunk_slots', '?')} chunks_scanned={chunks_scanned}",
        f"records scanned={events_scanned} parsed={events_parsed} matching={matching_events} returned={len(selected)} parse_errors={parse_errors} partial={str(partial).lower()}",
        f"time_range first={iso_utc(first_timestamp) or 'null'} last={iso_utc(last_timestamp) or 'null'}",
        f"matched_time_range first={iso_utc(matched_first) or 'null'} last={iso_utc(matched_last) or 'null'}",
    ]
    for event_id, count in sorted(event_id_counts.items(), key=lambda item: (-item[1], item[0]))[:12]:
        facts.append(f"top_event_id event_id={event_id} count={count}")
    for level, count in sorted(level_counts.items(), key=lambda item: (-item[1], item[0]))[:6]:
        facts.append(f"level level={level} count={count}")
    for provider, count in sorted(provider_counts.items(), key=lambda item: (-item[1], item[0]))[:10]:
        facts.append(f"top_provider provider={json.dumps(provider, ensure_ascii=False)} count={count}")
    for channel, count in sorted(channel_counts.items(), key=lambda item: (-item[1], item[0]))[:8]:
        facts.append(f"top_channel channel={json.dumps(channel, ensure_ascii=False)} count={count}")
    for event in selected:
        facts.append(_event_fact(event))
    if status == "parser_failed":
        facts = []

    summary = {
        "events_scanned": events_scanned,
        "events_parsed": events_parsed,
        "matching_events": matching_events,
        "events_returned": len(selected),
        "events_truncated": matching_events > len(selected),
        "scope": "filtered"
        if any(
            options[key] for key in ("start_time", "end_time", "event_ids", "levels", "provider", "channel", "keyword")
        )
        else "all",
        "time_range": {"first": iso_utc(first_timestamp), "last": iso_utc(last_timestamp)},
        "matched_time_range": {"first": iso_utc(matched_first), "last": iso_utc(matched_last)},
        "top_event_ids": [
            {"event_id": key, "count": count}
            for key, count in sorted(event_id_counts.items(), key=lambda item: (-item[1], item[0]))[:12]
        ],
        "level_counts": [
            {"level": key, "count": count}
            for key, count in sorted(level_counts.items(), key=lambda item: (-item[1], item[0]))[:6]
        ],
        "top_providers": [
            {"provider": key, "count": count}
            for key, count in sorted(provider_counts.items(), key=lambda item: (-item[1], item[0]))[:10]
        ],
        "top_channels": [
            {"channel": key, "count": count}
            for key, count in sorted(channel_counts.items(), key=lambda item: (-item[1], item[0]))[:8]
        ],
    }
    return {
        **base,
        "status": status,
        "summary": summary,
        "events": selected,
        "coverage": {
            "file_size_bytes": file_size,
            **header_info,
            "chunks_scanned": chunks_scanned,
            "chunks_failed": chunks_failed,
            "records_scanned": events_scanned,
            "records_parsed": events_parsed,
            "parse_errors": parse_errors,
            "deadline_reached": deadline_reached,
            "trailing_partial_chunk": trailing_partial_chunk,
        },
        "limitations": list(dict.fromkeys(limitations))[:30],
        "facts": bounded_facts(facts),
    }
