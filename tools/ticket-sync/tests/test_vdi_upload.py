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
from app.vdi_import import detect_ip_candidates_from_path, detect_ip_from_filename, plan_import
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

    def test_component_archives_map_into_all_eight_destinations(self) -> None:
        cases = [
            (
                {"component": "client", "os": "debian-client"},
                "export/var/log/system.log",
                "客户端日志/debian-client_192.0.2.1/var/log/system.log",
            ),
            (
                {"component": "guest", "os": "linux", "vmid": "42"},
                "export/agent_log/a.log",
                "虚拟机OS日志/linux_192.0.2.1/agent_log/a.log",
            ),
            ({"component": "vdc"}, "export/sf/log/agentd/a.log", "VDC日志/vdc_192.0.2.1/sf/log/agentd/a.log"),
            (
                {"component": "sbc"},
                "export/sflogs/rapp/a.log",
                "SBC服务器日志/sbc_192.0.2.1/sflogs/rapp/a.log",
            ),
            (
                {"component": "pc"},
                "export/sflogs/xdesk/a.log",
                "PC纳管服务器日志/pc_192.0.2.1/sflogs/xdesk/a.log",
            ),
            ({"component": "iom"}, "export/home/iomlog/web/a.log", "IOM日志/iom_192.0.2.1/web/a.log"),
            ({"component": "aspace"}, "export/sf/cache/a.log", "aspace日志/aspace_192.0.2.1/sf/cache/a.log"),
            ({"component": "other"}, "export/现场说明.txt", "Other日志/现场说明.txt"),
        ]
        for index, (partial, source, target) in enumerate(cases):
            with self.subTest(component=partial["component"]):
                spec = {"ip": "192.0.2.1", "username": "u", "computer": "PC", **partial}
                archive = self.root / f"component-{index}.zip"
                with zipfile.ZipFile(archive, "w") as package:
                    package.writestr(source, "log")
                preview = plan_import([source], spec, allow_missing=True)
                self.assertEqual(preview["files"], 1)
                receipt = upload_archive(
                    self.root, TICKET, archive, batch_id=f"component-{index}", import_spec=spec
                )
                target_parts = target.split("/")
                if len(target_parts) >= 3:
                    expected = "/".join([*target_parts[:2], "export", *source.split("/")[1:]])
                else:
                    expected = "/".join([target_parts[0], "export", *source.split("/")[1:]])
                self.assertEqual(receipt["sourcePaths"][source], expected)
                self.assertEqual((self.root / TICKET / "vdi" / expected).read_text(), "log")

    def test_client_and_guest_type_paths(self) -> None:
        cases = [
            ("client", "windows", "export/vdi-Logs/ecagent.log", "vdi-Logs/ecagent.log"),
            ("client", "linux", "export/client_log/client.log", "client_log/client.log"),
            ("client", "mac", "export/CSAgent.log", "CSAgent.log"),
            ("client", "android-client", "export/logcat.txt", "logcat.txt"),
            ("client", "tci-client", "export/20261221/log/tci.log", "20261221/log/tci.log"),
            ("client", "iphone", "AppGroup/Documents/EasyConn.log", "AppGroup/Documents/EasyConn.log"),
            (
                "client",
                "aphone",
                "export/sdcard/sangfor/AndroidClient.log",
                "sdcard/sangfor/AndroidClient.log",
            ),
            ("guest", "windows", "export/vmtools/agent.log", "vmtools/agent.log"),
        ]
        for component, os_type, source, relative in cases:
            with self.subTest(component=component, os=os_type):
                spec = {
                    "component": component,
                    "os": os_type,
                    "ip": "192.0.2.1",
                    "vmid": "42",
                    "username": "u",
                    "computer": "PC",
                }
                prefix = "虚拟机OS日志/windows" if component == "guest" else f"客户端日志/{os_type}"
                expected = f"{prefix}_192.0.2.1/{relative}"
                self.assertEqual(plan_import([source], spec)["mapping"][source], expected)

    def test_windows_collection_environment_prefills_ip(self) -> None:
        archive = self.root / "windows-environment.zip"
        with zipfile.ZipFile(archive, "w") as package:
            package.writestr("export/Environment/ipconfig.txt", "IPv4 Address . . . : 192.168.10.25\n")
            package.writestr("export/vdi-Logs/ecagent.log", "log")
        entries = []
        with zipfile.ZipFile(archive) as package:
            entries = [(info.filename, info) for info in package.infolist() if not info.is_dir()]
        result = detect_ip_candidates_from_path(archive, entries)
        self.assertEqual(result["suggestedIp"], "192.168.10.25")
        self.assertEqual(result["ipSources"][0]["source"], "export/Environment/ipconfig.txt")

    def test_linux_collection_network_files_prefill_ip(self) -> None:
        archive = self.root / "linux-network.zip"
        with zipfile.ZipFile(archive, "w") as package:
            package.writestr("host/network/ip_addr.txt", "2: eth0    inet 10.20.30.40/24 brd 10.20.30.255\n")
        with zipfile.ZipFile(archive) as package:
            entries = [(info.filename, info) for info in package.infolist() if not info.is_dir()]
        result = detect_ip_candidates_from_path(archive, entries)
        self.assertEqual(result["suggestedIp"], "10.20.30.40")
        self.assertEqual(result["ipSources"][0]["source"], "host/network/ip_addr.txt")

    def test_terminal_filename_prefills_ip_for_supported_client_types(self) -> None:
        for os_type in ("debian-client", "android-client", "tci-client"):
            with self.subTest(os=os_type):
                result = detect_ip_from_filename(
                    "alice-192.168.10.25-5.9.8.777-7AV4450033.zip",
                    {"component": "client", "os": os_type},
                )
                self.assertEqual(result["suggestedIp"], "192.168.10.25")
                self.assertEqual(result["ipSources"][0]["source"], "文件名")

    def test_import_rejects_wrong_component_and_duplicate_instance_identity(self) -> None:
        with self.assertRaisesRegex(ValueError, "客户端日志.*Windows.*vdi-Logs.*Windows-Logs"):
            plan_import(
                ["export/var/log/system.log"],
                {
                    "component": "client",
                    "os": "windows",
                    "ip": "192.0.2.1",
                    "username": "alice",
                    "computer": "PC",
                },
            )
        paths = ["logs/a/vdi-Logs/a.log", "logs/b/vdi-Logs/b.log"]
        spec = {
            "component": "client",
            "os": "windows",
            "ip": "192.0.2.1",
            "username": "alice",
            "computer": "PC",
        }
        with self.assertRaisesRegex(ValueError, "同一个目标实例"):
            plan_import(paths, spec)

    def test_iphone_groups_keep_app_group_directory(self) -> None:
        paths = ["export/group-a/Documents/EasyConn.log", "export/group-b/Documents/EasyConn.log"]
        spec = {
            "component": "client",
            "os": "iphone",
            "instances": {
                "export/group-a": {"ip": "192.0.2.1", "username": "alice", "computer": "PHONE-A"},
                "export/group-b": {"ip": "192.0.2.2", "username": "bob", "computer": "PHONE-B"},
            },
        }
        plan = plan_import(paths, spec)
        self.assertEqual(len(plan["groups"]), 2)
        self.assertEqual(
            plan["mapping"][paths[0]],
            "客户端日志/iphone_192.0.2.1/group-a/Documents/EasyConn.log",
        )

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
