"""日志服务器归档按内容分流 HCI/VDI 的回归测试。"""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from app.fetcher import RemoteArchive
from app.merge import plan_pending
from app.vdi_import import classify_extracted_tree
from app.vdi_upload import publish_extracted_vdi

TICKET = "Q2026122400123"


class RemoteArchiveRoutingTest(unittest.TestCase):
    def test_hci_markers_are_classified_as_hci(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "log_list.json").write_text("{}", encoding="utf-8")
            (root / "sp_10.0.0.1").mkdir()
            (root / "node" / "sf" / "log").mkdir(parents=True)
            (root / "node" / "sf" / "log" / "host.log").write_text("host", encoding="utf-8")
            result = classify_extracted_tree(root)
        self.assertEqual(result["kind"], "hci")

    def test_organized_vdi_is_mapped_without_vdi_prefix(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            file = root / "vdi" / "VDC日志" / "vdc_10.0.0.8" / "sf" / "log" / "vdc.log"
            file.parent.mkdir(parents=True)
            file.write_text("vdc", encoding="utf-8")
            result = classify_extracted_tree(root)
        self.assertEqual(result["kind"], "vdi")
        self.assertEqual(
            result["mapping"]["vdi/VDC日志/vdc_10.0.0.8/sf/log/vdc.log"],
            "VDC日志/vdc_10.0.0.8/sf/log/vdc.log",
        )

    def test_windows_raw_vdi_uses_environment_ip(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            environment = root / "client-bundle" / "Environment"
            environment.mkdir(parents=True)
            (environment / "ipconfig.txt").write_text("IPv4 10.0.0.21", encoding="utf-8")
            log = root / "client-bundle" / "clientbefore556" / "client.log"
            log.parent.mkdir()
            log.write_text("client", encoding="utf-8")
            result = classify_extracted_tree(root)
        self.assertEqual(result["status"], "ready")
        self.assertIn("windows_10.0.0.21", next(iter(result["mapping"].values())))

    def test_ambiguous_vdi_anchor_requires_confirmation(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for anchor in ("sf/log", "home/iomlog"):
                path = root / "bundle" / anchor
                path.mkdir(parents=True)
                (path / "a.log").write_text("x", encoding="utf-8")
            result = classify_extracted_tree(root)
        self.assertEqual(result["status"], "classification_required")

    def test_legacy_archive_without_markers_keeps_hci_behavior(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "random.log").write_text("unknown", encoding="utf-8")
            result = classify_extracted_tree(root)
        self.assertEqual(result["kind"], "hci")

    def test_explicit_hci_and_vdi_roots_are_blocked_as_mixed(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "log_list.json").write_text("{}", encoding="utf-8")
            hci_file = root / "sp_10.0.0.1" / "host.log"
            hci_file.parent.mkdir()
            hci_file.write_text("hci", encoding="utf-8")
            vdi_file = root / "vdi" / "VDC日志" / "vdc_10.0.0.8" / "sf" / "log" / "vdc.log"
            vdi_file.parent.mkdir(parents=True)
            vdi_file.write_text("vdi", encoding="utf-8")
            result = classify_extracted_tree(root)
        self.assertEqual(result["kind"], "mixed")

    def test_remote_vdi_publish_keeps_batch_snapshot_and_hci_independent(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "extract"
            file = source / "vdi" / "VDC日志" / "vdc_10.0.0.8" / "sf" / "log" / "vdc.log"
            file.parent.mkdir(parents=True)
            file.write_text("vdc", encoding="utf-8")
            result = classify_extracted_tree(source)
            receipt = publish_extracted_vdi(
                root,
                TICKET,
                source,
                result["mapping"],
                source_name="Q2026122400123-20261224103000.zip",
                batch_id="remote-1-2",
                classification=result,
            )
            target = root / TICKET / "vdi" / "VDC日志" / "vdc_10.0.0.8" / "sf" / "log" / "vdc.log"
            self.assertEqual(target.read_text(encoding="utf-8"), "vdc")
            self.assertEqual(receipt["fileCount"], 1)
            self.assertTrue((root / TICKET / "vdi" / ".batches" / "remote-1-2").is_dir())
            self.assertFalse((root / TICKET / "hci").exists())

    def test_routed_archive_is_not_pending_for_automatic_scan(self) -> None:
        archive = RemoteArchive(TICKET, f"/sf/log/{TICKET}/{TICKET}.zip", 100, 10.0)
        self.assertEqual(
            plan_pending(
                TICKET,
                [archive],
                {"routedArchives": [{"mtime": 10.0, "size": 100}]},
                "auto",
                has_final=False,
            ),
            [],
        )


if __name__ == "__main__":
    unittest.main()
