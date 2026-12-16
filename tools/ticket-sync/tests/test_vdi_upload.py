"""VDI 人工批次的提交与双侧材料状态。"""

from __future__ import annotations

import json
import shutil
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from app.materials import list_materials, ticket_materials
from app.vdi_upload import upload, upload_archive

TICKET = "Q2026010100001"


class VdiUploadTest(unittest.TestCase):
    def setUp(self) -> None:
        self.root = Path(tempfile.mkdtemp(prefix="ticket-vdi-upload-"))
        self.source = self.root / "incoming"
        self.source.mkdir()
        (self.source / "vdc.log").write_text("first", encoding="utf-8")

    def tearDown(self) -> None:
        shutil.rmtree(self.root, ignore_errors=True)

    def test_vdi_only_upload_and_second_batch_keep_hci_absent(self) -> None:
        receipt = upload(self.root, TICKET, "VDC日志", self.source, "batch-1")
        self.assertEqual(receipt["fileCount"], 1)
        ticket = self.root / TICKET
        self.assertEqual((ticket / "vdi" / "VDC日志" / "vdc.log").read_text(), "first")
        self.assertFalse((ticket / "hci").exists())
        self.assertEqual(ticket_materials(ticket)["vdi"]["receiptStatus"], "committed")
        (self.source / "vdc.log").write_text("second", encoding="utf-8")
        upload(self.root, TICKET, "VDC日志", self.source, "batch-2")
        self.assertEqual((ticket / "vdi" / "VDC日志" / "vdc.log").read_text(), "second")
        self.assertEqual(
            (ticket / "vdi" / ".batches" / "batch-1" / "VDC日志" / "vdc.log").read_text(), "first"
        )
        self.assertEqual(ticket_materials(ticket)["vdi"]["batchCount"], 2)
        self.assertEqual(len(list_materials(self.root)), 1)

    def test_rejects_bad_source_without_publishing_partial_batch(self) -> None:
        (self.source / "bad-link").symlink_to(self.source / "vdc.log")
        with self.assertRaises(ValueError):
            upload(self.root, TICKET, "VDC日志", self.source, "batch-1")
        self.assertFalse((self.root / TICKET / "vdi").exists())

    def test_duplicate_batch_is_rejected(self) -> None:
        upload(self.root, TICKET, "VDC日志", self.source, "batch-1")
        with self.assertRaises(ValueError):
            upload(self.root, TICKET, "VDC日志", self.source, "batch-1")
        manifest = json.loads((self.root / TICKET / "vdi" / ".vdi-batches.json").read_text())
        self.assertEqual(len(manifest), 1)

    def test_failed_second_publish_keeps_previous_batch_manifest(self) -> None:
        upload(self.root, TICKET, "VDC日志", self.source, "batch-1")
        manifest_path = self.root / TICKET / "vdi" / ".vdi-batches.json"
        previous = manifest_path.read_bytes()
        (self.source / "vdc.log").write_text("replacement", encoding="utf-8")

        with patch("app.vdi_upload.publish", side_effect=OSError("模拟切换失败")):
            with self.assertRaises(OSError):
                upload(self.root, TICKET, "VDC日志", self.source, "batch-2")

        self.assertEqual(manifest_path.read_bytes(), previous)
        self.assertEqual((self.root / TICKET / "vdi" / "VDC日志" / "vdc.log").read_text(), "first")

    def test_unregistered_manual_vdi_is_visible(self) -> None:
        vdi = self.root / TICKET / "vdi" / "客户端日志"
        vdi.mkdir(parents=True)
        (vdi / "client.log").write_text("legacy", encoding="utf-8")
        status = ticket_materials(self.root / TICKET)
        self.assertTrue(status["vdi"]["available"])
        self.assertEqual(status["vdi"]["receiptStatus"], "unregistered")

    def test_existing_hci_is_preserved_and_reported(self) -> None:
        ticket = self.root / TICKET
        hci = ticket / "hci" / "sp_10.0.0.1"
        hci.mkdir(parents=True)
        (hci / "host.log").write_text("host", encoding="utf-8")

        upload(self.root, TICKET, "VDC日志", self.source, "batch-1")

        status = ticket_materials(ticket)
        self.assertTrue(status["hci"]["available"])
        self.assertTrue(status["vdi"]["available"])
        self.assertEqual((hci / "host.log").read_text(), "host")

    def test_batch_records_instance_and_timezone_window(self) -> None:
        receipt = upload(
            self.root,
            TICKET,
            "VDC日志",
            self.source,
            "batch-1",
            instance="vdc-1",
            window_start="2026-12-13T10:00:00+08:00",
            window_end="2026-12-13T10:05:00+08:00",
        )
        self.assertEqual(receipt["instance"], "vdc-1")
        with self.assertRaises(ValueError):
            upload(self.root, TICKET, "VDC日志", self.source, "batch-2", window_start="2026-12-13T10:00:00")

    def test_first_batch_preserves_overwritten_manual_file(self) -> None:
        legacy = self.root / TICKET / "vdi" / "VDC日志" / "vdc.log"
        legacy.parent.mkdir(parents=True)
        legacy.write_text("unregistered old", encoding="utf-8")

        upload(self.root, TICKET, "VDC日志", self.source, "batch-1")

        snapshot = self.root / TICKET / "vdi" / ".batches" / "_legacy" / "VDC日志" / "vdc.log"
        self.assertEqual(snapshot.read_text(), "unregistered old")
        self.assertEqual(legacy.read_text(), "first")

    def test_archive_upload_creates_ticket_and_publishes_under_vdi(self) -> None:
        archive = self.root / "vdi-package.zip"
        with zipfile.ZipFile(archive, "w") as package:
            package.writestr("vdi/VDC日志/vdc.log", "vdc")
            package.writestr("vdi/客户端日志/client.log", "client")

        receipt = upload_archive(self.root, TICKET, archive, source_name="现场VDI.zip", batch_id="archive-1")

        ticket = self.root / TICKET
        self.assertEqual(receipt["fileCount"], 2)
        self.assertEqual(receipt["sourceName"], "现场VDI.zip")
        self.assertEqual((ticket / "vdi" / "VDC日志" / "vdc.log").read_text(), "vdc")
        self.assertEqual((ticket / "vdi" / "客户端日志" / "client.log").read_text(), "client")
        self.assertFalse((ticket / "hci").exists())
        self.assertEqual(ticket_materials(ticket)["vdi"]["batchCount"], 1)

    def test_archive_upload_skips_macos_metadata_and_keeps_vdi_hidden_files(self) -> None:
        archive = self.root / "vdi-hidden-files.zip"
        with zipfile.ZipFile(archive, "w") as package:
            package.writestr("__MACOSX/._vdi", b"resource fork")
            package.writestr("vdi/.DS_Store", b"finder metadata")
            package.writestr("vdi/._VDC日志", b"appledouble metadata")
            package.writestr("vdi/VDC日志/.sangfor.id.file", b"sangfor id")
            package.writestr("vdi/VDC日志/.gcs_activate_sync.sh", b"#!/bin/sh")
            package.writestr("vdi/.hidden-directory/real.log", b"real log")

        receipt = upload_archive(self.root, TICKET, archive, batch_id="archive-hidden-files")

        ticket = self.root / TICKET / "vdi"
        self.assertEqual(receipt["fileCount"], 3)
        self.assertFalse((ticket / ".DS_Store").exists())
        self.assertFalse((ticket / "._VDC日志").exists())
        self.assertEqual((ticket / "VDC日志" / ".sangfor.id.file").read_bytes(), b"sangfor id")
        self.assertEqual((ticket / "VDC日志" / ".gcs_activate_sync.sh").read_bytes(), b"#!/bin/sh")
        self.assertEqual((ticket / ".hidden-directory" / "real.log").read_bytes(), b"real log")

    def test_archive_upload_keeps_hci_and_rejects_path_escape(self) -> None:
        ticket = self.root / TICKET
        hci = ticket / "hci" / "sp_10.0.0.1"
        hci.mkdir(parents=True)
        (hci / "host.log").write_text("host", encoding="utf-8")
        archive = self.root / "vdi-escape.zip"
        with zipfile.ZipFile(archive, "w") as package:
            package.writestr("vdi/../../outside.log", "escape")

        with self.assertRaises(ValueError):
            upload_archive(self.root, TICKET, archive, batch_id="archive-escape")

        self.assertEqual((hci / "host.log").read_text(), "host")
        self.assertFalse((self.root / "outside.log").exists())
        self.assertFalse((ticket / "vdi").exists())
