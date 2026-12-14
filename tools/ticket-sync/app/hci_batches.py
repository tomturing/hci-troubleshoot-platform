"""保留每份 HCI 归档的采集清单，避免多包合并覆盖早期批次。"""

from __future__ import annotations

import json
import os
import shutil
from datetime import datetime
from pathlib import Path

from .fetcher import RemoteArchive

SNAPSHOT_DIR = ".collection-batches"
SOURCE_FILES = {"log_list.json": 8 * 1024**2, "collect_record.txt": 32 * 1024**2}


def archive_snapshot_id(archive: RemoteArchive) -> str:
    """与已合并归档身份一致，路径中只使用数字和连字符。"""
    return f"{round(archive.mtime * 1_000_000)}-{archive.size}"


def _same_archive_time(item: dict, archive: RemoteArchive) -> bool:
    value = item.get("created_at")
    if not isinstance(value, str):
        return False
    try:
        timestamp = datetime.fromisoformat(value)
    except ValueError:
        return False
    return timestamp.utcoffset() is not None and abs(timestamp.timestamp() - archive.mtime) <= 1


def save_collection_batch(
    extracted: Path,
    build: Path,
    archive: RemoteArchive,
    intents: dict | None = None,
) -> dict:
    """在发布树中保存本包清单，并返回可查询的覆盖状态。"""
    # 平台任务参数和归档之间缺少共同标识。仅在人工登记了确切归档名且唯一时
    # 记录其声明来源，其余情况保持 unknown，不凭同工单或相近时间推断。
    tasks = (intents or {}).get("tasks", [])
    reconciled = [
        item
        for item in tasks
        if isinstance(item, dict)
        and item.get("source") == "case_service"
        and item.get("task_source") == "manual_log_server"
        and item.get("archive_path") == archive.path
        and item.get("archive_size") == archive.size
        and _same_archive_time(item, archive)
    ]
    declared = [
        item
        for item in tasks
        if isinstance(item, dict)
        and item.get("source") == "manual_acli"
        and item.get("archive_name") == archive.name
    ]
    origin = "unknown"
    task_id = None
    if len(reconciled) == 1:
        origin = "manual_log_server"
        task_id = reconciled[0].get("task_id")
    elif len(declared) == 1:
        origin = "manual_acli_declared"
        task_id = declared[0].get("task_id")
    source = extracted
    if not any((source / name).is_file() for name in SOURCE_FILES):
        nested = extracted / archive.ticket_id
        if nested.is_dir():
            source = nested
    if not any((source / name).is_file() for name in SOURCE_FILES):
        return {
            "archivePath": archive.path,
            "mtime": archive.mtime,
            "size": archive.size,
            "collectionOrigin": origin,
            "relatedTaskId": task_id,
            "sourceFiles": {name: "missing" for name in SOURCE_FILES},
        }
    target = build / SNAPSHOT_DIR / archive_snapshot_id(archive)
    target.mkdir(parents=True, exist_ok=True)
    status: dict[str, str] = {}
    for name, limit in SOURCE_FILES.items():
        file = source / name
        if not file.is_file() or file.is_symlink():
            status[name] = "missing"
        elif file.stat().st_size > limit:
            status[name] = "too_large"
        else:
            temporary = target / f".{name}.tmp"
            shutil.copyfile(file, temporary)
            os.replace(temporary, target / name)
            status[name] = "saved"
    record = {
        "archivePath": archive.path,
        "mtime": archive.mtime,
        "size": archive.size,
        "collectionOrigin": origin,
        "relatedTaskId": task_id,
        "sourceFiles": status,
    }
    temporary_record = target / ".source.json.tmp"
    temporary_record.write_text(json.dumps(record, ensure_ascii=False), encoding="utf-8")
    os.replace(temporary_record, target / "source.json")
    return record
