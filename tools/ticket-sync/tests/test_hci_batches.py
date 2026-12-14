"""多份 HCI 归档的采集清单不能互相覆盖。"""

from __future__ import annotations

import json
import shutil
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

from app.fetcher import RemoteArchive
from app.hci_batches import archive_snapshot_id, save_collection_batch


class CollectionBatchTest(unittest.TestCase):
    def setUp(self) -> None:
        self.root = Path(tempfile.mkdtemp(prefix="hci-collection-batch-"))

    def tearDown(self) -> None:
        shutil.rmtree(self.root, ignore_errors=True)

    def test_two_archives_keep_their_own_manifests(self) -> None:
        build = self.root / "build"
        first = RemoteArchive("Q2026010100001", "/sf/log/Q2026010100001/first.zip", 100, 1000.0)
        second = RemoteArchive("Q2026010100001", "/sf/log/Q2026010100001/second.zip", 200, 2000.0)
        for archive, content in ((first, "first"), (second, "second")):
            extracted = self.root / str(int(archive.mtime))
            extracted.mkdir()
            (extracted / "log_list.json").write_text(content)
            save_collection_batch(extracted, build, archive)

        previous = build / ".collection-batches" / archive_snapshot_id(first)
        latest = build / ".collection-batches" / archive_snapshot_id(second)
        self.assertEqual((previous / "log_list.json").read_text(), "first")
        self.assertEqual((latest / "log_list.json").read_text(), "second")
        self.assertEqual(json.loads((previous / "source.json").read_text())["archivePath"], first.path)

    def test_missing_manifest_is_explicit(self) -> None:
        extracted = self.root / "extracted"
        extracted.mkdir()
        archive = RemoteArchive("Q2026010100001", "/sf/log/Q2026010100001/partial.zip", 10, 1000.0)
        record = save_collection_batch(extracted, self.root / "build", archive)
        self.assertEqual(record["sourceFiles"]["log_list.json"], "missing")

    def test_platform_task_does_not_imply_archive_origin(self) -> None:
        extracted = self.root / "extracted"
        extracted.mkdir()
        (extracted / "log_list.json").write_text("{}")
        archive = RemoteArchive("Q2026010100001", "/sf/log/Q2026010100001/Q2026010100001.zip", 10, 1000.0)
        intents = {
            "tasks": [
                {
                    "source": "case_service",
                    "task_source": "platform",
                    "task_id": "platform-1",
                    "modules": ["network"],
                }
            ]
        }

        record = save_collection_batch(extracted, self.root / "build", archive, intents)

        self.assertEqual(record["collectionOrigin"], "unknown")
        self.assertIsNone(record["relatedTaskId"])

    def test_unique_manual_archive_declaration_is_retained(self) -> None:
        extracted = self.root / "extracted"
        extracted.mkdir()
        (extracted / "log_list.json").write_text("{}")
        archive = RemoteArchive("Q2026010100001", "/sf/log/Q2026010100001/Q2026010100001.zip", 10, 1000.0)
        intents = {"tasks": [{"source": "manual_acli", "task_id": "manual-1", "archive_name": archive.name}]}

        record = save_collection_batch(extracted, self.root / "build", archive, intents)

        self.assertEqual(record["collectionOrigin"], "manual_acli_declared")
        self.assertEqual(record["relatedTaskId"], "manual-1")

    def test_log_server_manual_backfill_matches_only_exact_archive(self) -> None:
        extracted = self.root / "extracted"
        extracted.mkdir()
        (extracted / "log_list.json").write_text("{}")
        archive = RemoteArchive("Q2026010100001", "/sf/log/Q2026010100001/Q2026010100001.zip", 10, 1000.0)
        task = {
            "source": "case_service",
            "task_source": "manual_log_server",
            "task_id": "backfill-1",
            "archive_path": archive.path,
            "archive_size": archive.size,
            "modules": [],
            "collection_window_unknown": True,
            "created_at": datetime.fromtimestamp(archive.mtime, timezone.utc).isoformat(),
        }

        matched = save_collection_batch(extracted, self.root / "build", archive, {"tasks": [task]})
        self.assertEqual(matched["collectionOrigin"], "manual_log_server")
        self.assertEqual(matched["relatedTaskId"], "backfill-1")

        task["archive_size"] += 1
        mismatched = save_collection_batch(extracted, self.root / "another", archive, {"tasks": [task]})
        self.assertEqual(mismatched["collectionOrigin"], "unknown")
        task["archive_size"] = archive.size
        task["created_at"] = datetime.fromtimestamp(archive.mtime + 30, timezone.utc).isoformat()
        late = save_collection_batch(extracted, self.root / "later", archive, {"tasks": [task]})
        self.assertEqual(late["collectionOrigin"], "unknown")
