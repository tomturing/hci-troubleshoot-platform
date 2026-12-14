"""从 case-service 读取工单采集任务参数，供 DSH 解释各归档覆盖。"""

from __future__ import annotations

import argparse
import fcntl
import json
import logging
import os
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from .models import validate_ticket_id

logger = logging.getLogger(__name__)
FILE_NAME = ".collection-tasks.json"
MANUAL_DIR = ".manual-intents"


def fetch_collection_intents(base_url: str, token: str, ticket_id: str) -> dict | None:
    """读取平台已有任务记录；接口不可用时保留此前成功取得的记录。"""
    if not base_url or not token:
        return None
    url = f"{base_url.rstrip('/')}/collection-intents?{urlencode({'case_id': ticket_id})}"
    request = Request(url, headers={"Authorization": f"Bearer {token}"})
    try:
        with urlopen(request, timeout=5) as response:
            data = json.load(response)
    except (OSError, ValueError) as error:
        logger.warning("ticket=%s 采集任务记录暂不可用 error=%s", ticket_id, type(error).__name__)
        return None
    if (
        not isinstance(data, dict)
        or data.get("caseId") != ticket_id
        or not isinstance(data.get("tasks"), list)
    ):
        logger.warning("ticket=%s 采集任务记录响应不符合契约", ticket_id)
        return None
    tasks = []
    for item in data["tasks"][:100]:
        if not isinstance(item, dict) or item.get("case_id") != ticket_id:
            continue
        modules = item.get("modules")
        if not isinstance(modules, list) or not all(isinstance(value, str) for value in modules):
            continue
        tasks.append(
            {
                key: item.get(key)
                for key in (
                    "task_id",
                    "case_id",
                    "modules",
                    "date_from",
                    "date_to",
                    "ips",
                    "origin_node_ip",
                    "archive_path",
                    "archive_size",
                    "archive_sha256",
                    "archive_bind_key",
                    "status",
                    "task_source",
                    "created_at",
                    "scenario",
                    "params_note",
                    "collection_window_unknown",
                )
            }
        )
    logger.info("ticket=%s 已读取平台采集任务 count=%d", ticket_id, len(tasks))
    return {
        "caseId": ticket_id,
        "fetchedAt": datetime.now(timezone.utc).isoformat(),
        "possiblyTruncated": data.get("possiblyTruncated") is True,
        "tasks": tasks,
    }


def save_collection_intents(hci_dir: Path, data: dict | None) -> None:
    if data is None:
        return
    target = hci_dir / FILE_NAME
    temporary = hci_dir / f"{FILE_NAME}.tmp"
    temporary.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    temporary.replace(target)


def record_manual_intent(
    root: Path,
    ticket_id: str,
    task_id: str,
    modules: list[str],
    date_from: str,
    date_to: str,
    *,
    ips: list[str] | None = None,
    vm_ids: list[str] | None = None,
    archive_name: str | None = None,
) -> dict:
    """登记直接运行 acli 的采集命令参数，等待同工单下次同步合入。"""
    validate_ticket_id(ticket_id)
    if (
        not task_id
        or len(task_id) > 128
        or any(
            char not in "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-" for char in task_id
        )
    ):
        raise ValueError("采集任务号格式错误")
    if not modules or any(not value or not value.replace("_", "").isalnum() for value in modules):
        raise ValueError("请按实际顺序填写采集模块")
    start = datetime.fromisoformat(date_from).date()
    end = datetime.fromisoformat(date_to).date()
    if end < start:
        raise ValueError("采集结束日期不能早于开始日期")
    if archive_name and ("/" in archive_name or "\\" in archive_name or archive_name in {".", ".."}):
        raise ValueError("归档名必须是单个文件名")
    directory = root / ".tmp" / MANUAL_DIR
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / f"{ticket_id}.json"
    with (directory / f"{ticket_id}.lock").open("a+b") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        existing = json.loads(target.read_text(encoding="utf-8")) if target.is_file() else []
        if not isinstance(existing, list):
            raise ValueError("已有手工采集记录格式错误")
        if any(isinstance(item, dict) and item.get("task_id") == task_id for item in existing):
            raise ValueError("该工单已有同名手工采集任务")
        record = {
            "task_id": task_id,
            "case_id": ticket_id,
            "source": "manual_acli",
            "modules": modules,
            "date_from": str(start),
            "date_to": str(end),
            "ips": ips or [],
            "vm_ids": vm_ids or [],
            "archive_name": archive_name,
            "recorded_at": datetime.now(timezone.utc).isoformat(),
        }
        temporary = target.with_suffix(".json.tmp")
        temporary.write_text(json.dumps([*existing, record], ensure_ascii=False), encoding="utf-8")
        os.replace(temporary, target)
    return record


def combined_collection_intents(root: Path, ticket_id: str, platform: dict | None) -> dict | None:
    manual = root / ".tmp" / MANUAL_DIR / f"{ticket_id}.json"
    try:
        records = json.loads(manual.read_text(encoding="utf-8"))
    except FileNotFoundError:
        records = []
    if not isinstance(records, list):
        raise ValueError("手工采集记录格式错误")
    if platform is None:
        previous = root / ticket_id / "hci" / FILE_NAME
        try:
            old = json.loads(previous.read_text(encoding="utf-8"))
            if isinstance(old, dict) and old.get("caseId") == ticket_id:
                previous_tasks = old.get("tasks") if isinstance(old.get("tasks"), list) else []
                platform = {
                    "fetchedAt": old.get("fetchedAt"),
                    "possiblyTruncated": old.get("possiblyTruncated", False),
                    "tasks": [
                        task
                        for task in previous_tasks
                        if isinstance(task, dict) and task.get("source") in {"case_service", "platform"}
                    ],
                }
        except (OSError, ValueError):
            pass
    if platform is None and not records:
        return None
    tasks = [{**task, "source": "case_service"} for task in platform.get("tasks", [])] if platform else []
    tasks.extend(records)
    return {
        "caseId": ticket_id,
        "fetchedAt": platform.get("fetchedAt") if platform else None,
        "possiblyTruncated": platform.get("possiblyTruncated", False) if platform else False,
        "tasks": tasks,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="登记手动 acli log_collect create 任务参数")
    parser.add_argument("--root", type=Path, default=Path("/sf/tickets"))
    parser.add_argument("--ticket", required=True)
    parser.add_argument("--task-id", required=True)
    parser.add_argument("--modules", required=True, help="按命令行原顺序用英文逗号分隔")
    parser.add_argument("--date-from", required=True)
    parser.add_argument("--date-to", required=True)
    parser.add_argument("--ips", default="")
    parser.add_argument("--vm-ids", default="")
    parser.add_argument("--archive-name")
    args = parser.parse_args()
    result = record_manual_intent(
        args.root,
        args.ticket,
        args.task_id,
        args.modules.split(","),
        args.date_from,
        args.date_to,
        ips=[value for value in args.ips.split(",") if value],
        vm_ids=[value for value in args.vm_ids.split(",") if value],
        archive_name=args.archive_name,
    )
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
