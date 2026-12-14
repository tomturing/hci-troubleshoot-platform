"""采集任务参数来自 case-service 的原始有序记录。"""

from __future__ import annotations

import io
import json
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app.collection_intents import (
    combined_collection_intents,
    fetch_collection_intents,
    record_manual_intent,
    save_collection_intents,
)
from app.materials import ticket_materials


class CollectionIntentTest(unittest.TestCase):
    def setUp(self) -> None:
        self.root = Path(tempfile.mkdtemp(prefix="ticket-collection-intents-"))

    def tearDown(self) -> None:
        shutil.rmtree(self.root, ignore_errors=True)

    def test_preserves_module_order_and_case_binding(self) -> None:
        ticket = "Q2026010100001"
        payload = {
            "caseId": ticket,
            "possiblyTruncated": True,
            "tasks": [
                {
                    "task_id": "task-one",
                    "case_id": ticket,
                    "modules": ["vm_start", "network", "storage"],
                    "date_from": "2026-12-10",
                    "date_to": "2026-12-11",
                    "scenario": {"kind": "custom", "code": "desk-custom"},
                    "task_source": "log_server_manual",
                }
            ],
        }
        response = io.BytesIO(json.dumps(payload).encode())
        with patch("app.collection_intents.urlopen", return_value=response):
            data = fetch_collection_intents(
                "http://case-service/internal/log-collect/admin/tasks", "token", ticket
            )
        self.assertEqual(data["tasks"][0]["modules"], ["vm_start", "network", "storage"])
        self.assertEqual(data["tasks"][0]["scenario"]["code"], "desk-custom")
        self.assertEqual(data["tasks"][0]["task_source"], "log_server_manual")
        self.assertTrue(data["possiblyTruncated"])
        hci = self.root / "hci"
        hci.mkdir()
        save_collection_intents(hci, data)
        self.assertEqual(json.loads((hci / ".collection-tasks.json").read_text())["caseId"], ticket)

    def test_unavailable_source_keeps_previous_record(self) -> None:
        hci = self.root / "hci"
        hci.mkdir()
        save_collection_intents(hci, {"caseId": "Q2026010100001", "tasks": []})
        previous = (hci / ".collection-tasks.json").read_bytes()
        with patch("app.collection_intents.urlopen", side_effect=OSError("unavailable")):
            data = fetch_collection_intents("http://case-service", "token", "Q2026010100001")
        save_collection_intents(hci, data)
        self.assertEqual((hci / ".collection-tasks.json").read_bytes(), previous)

    def test_manual_acli_modules_merge_with_platform_tasks(self) -> None:
        ticket = "Q2026010100001"
        record_manual_intent(
            self.root,
            ticket,
            "manual-1",
            ["vm_start", "network", "storage"],
            "2026-12-10",
            "2026-12-11",
            ips=["10.0.0.1"],
            vm_ids=["123"],
            archive_name="Q2026010100001.zip",
        )
        combined = combined_collection_intents(
            self.root,
            ticket,
            {
                "caseId": ticket,
                "tasks": [{"task_id": "platform-1", "modules": ["other"], "task_source": "platform"}],
            },
        )
        self.assertEqual([task["source"] for task in combined["tasks"]], ["case_service", "manual_acli"])
        self.assertEqual(combined["tasks"][1]["modules"], ["vm_start", "network", "storage"])
        self.assertEqual(combined["tasks"][1]["vm_ids"], ["123"])

    def test_platform_outage_keeps_previous_tasks_when_manual_added(self) -> None:
        ticket = "Q2026010100001"
        hci = self.root / ticket / "hci"
        hci.mkdir(parents=True)
        save_collection_intents(
            hci,
            {
                "caseId": ticket,
                "fetchedAt": "2026-12-13T10:00:00+08:00",
                "tasks": [{"task_id": "platform-1", "source": "case_service", "modules": ["other"]}],
            },
        )
        record_manual_intent(self.root, ticket, "manual-1", ["network"], "2026-12-13", "2026-12-13")
        merged = combined_collection_intents(self.root, ticket, None)
        self.assertEqual([task["source"] for task in merged["tasks"]], ["case_service", "manual_acli"])

    def test_manual_log_server_backfill_keeps_collection_parameters_unknown(self) -> None:
        ticket = "Q2026010100001"
        hci = self.root / ticket / "hci"
        hci.mkdir(parents=True)
        save_collection_intents(
            hci,
            {
                "caseId": ticket,
                "tasks": [
                    {
                        "source": "case_service",
                        "task_source": "manual_log_server",
                        "modules": [],
                        "collection_window_unknown": True,
                    }
                ],
            },
        )

        state = ticket_materials(self.root / ticket)["hci"]
        self.assertEqual(state["collectionTaskCount"], 1)
        self.assertEqual(state["collectionParamsKnownCount"], 0)
