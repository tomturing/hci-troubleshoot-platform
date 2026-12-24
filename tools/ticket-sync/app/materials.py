"""双产线工单材料状态，只读取已发布目录和批次清单。"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from .collection_intents import FILE_NAME as INTENTS_FILE
from .maintenance import hci_payload_path, read_sync_meta
from .models import TICKET_RE
from .vdi_upload import MANIFEST_NAME, SUMMARY_NAME


def ticket_materials(ticket: Path) -> dict[str, Any]:
    hci = hci_payload_path(ticket)
    guest_overlay = ticket / ".hci-guests"
    guest_batches = []
    try:
        value = json.loads((guest_overlay / "manifest.json").read_text(encoding="utf-8"))
        if isinstance(value, list):
            guest_batches = value
    except (OSError, ValueError):
        pass
    vdi = ticket / "vdi"
    summary: dict[str, Any] = {}
    if vdi.is_dir() and not vdi.is_symlink():
        try:
            value = json.loads((vdi / SUMMARY_NAME).read_text(encoding="utf-8"))
            if isinstance(value, dict):
                summary = value
        except (OSError, ValueError):
            pass
    vdi_files = False
    if vdi.is_dir() and not vdi.is_symlink():
        vdi_files = any(item.name not in {MANIFEST_NAME, SUMMARY_NAME, ".batches"} for item in vdi.iterdir())
    # 纯 VDI 工单也由 ticket-sync 写入 routedArchives，不能只在存在 hci/ 时读取。
    meta = read_sync_meta(ticket)
    intents: dict[str, Any] = {}
    if hci is not None:
        try:
            value = json.loads((hci / INTENTS_FILE).read_text(encoding="utf-8"))
            if isinstance(value, dict) and value.get("caseId") == ticket.name:
                intents = value
        except (OSError, ValueError):
            pass
    tasks = intents.get("tasks") if isinstance(intents.get("tasks"), list) else None
    known_params = (
        sum(
            1
            for task in tasks
            if isinstance(task, dict)
            and isinstance(task.get("modules"), list)
            and len(task["modules"]) > 0
            and task.get("collection_window_unknown") is not True
        )
        if tasks is not None
        else None
    )
    return {
        "ticketId": ticket.name,
        "hci": {
            "available": hci is not None,
            "path": str(hci) if hci is not None else None,
            "completedAt": meta.get("completedAt"),
            "bytes": meta.get("bytes"),
            "archiveCount": len(meta.get("mergedArchives", []))
            if isinstance(meta.get("mergedArchives"), list)
            else None,
            "collectionTaskCount": len(tasks) if tasks is not None else None,
            "collectionParamsKnownCount": known_params,
            "collectionTasksFetchedAt": intents.get("fetchedAt"),
            "guestBatchCount": len(guest_batches),
            "guestLatestBatch": guest_batches[-1] if guest_batches else None,
        },
        "vdi": {
            "available": vdi_files,
            "path": str(vdi) if vdi_files else None,
            "batchCount": summary.get("batchCount", 0),
            "latestBatch": summary.get("latestBatch"),
            "receiptStatus": "committed" if summary else ("unregistered" if vdi_files else "absent"),
            "remoteBatchCount": len(meta.get("routedArchives", []))
            if isinstance(meta.get("routedArchives"), list)
            else 0,
            "remoteLatestBatch": (
                meta.get("routedArchives", [])[-1]
                if isinstance(meta.get("routedArchives"), list) and meta.get("routedArchives")
                else None
            ),
            "classificationRequired": meta.get("classificationRequired"),
        },
    }


def list_materials(root: Path) -> list[dict[str, Any]]:
    return [
        ticket_materials(ticket)
        for ticket in sorted(root.iterdir(), key=lambda item: item.name, reverse=True)
        if ticket.is_dir() and not ticket.is_symlink() and TICKET_RE.fullmatch(ticket.name)
    ]
