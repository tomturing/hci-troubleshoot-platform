"""日志服务器归档按内容分流 HCI/VDI 的回归测试。"""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from app.fetcher import RemoteArchive
from app.merge import plan_pending
from app.vdi_import import classify_extracted_tree, classify_with_import_spec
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

    def test_shared_netstatus_anchor_uses_linux_content_evidence(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            base = root / "sdxc_client"
            (base / "NetStatus" / "10.191.253.10").mkdir(parents=True)
            (base / "NetStatus" / "10.191.253.10" / "2026-12-24").write_text("net", encoding="utf-8")
            (base / "vdi_install.log").write_text(
                "system type : ubuntu\nvdi-linux-client-amd64-ubuntu-5.9.8.2006-full.deb\n",
                encoding="utf-8",
            )
            (base / "root_local").mkdir()
            (base / "root_local" / "sdxc_client.log").write_text("osType: ubuntu", encoding="utf-8")
            (root / "vdiclient" / "vdi_session").mkdir(parents=True)
            (root / "vdiclient" / "vdi_session" / "session.log").write_text("session", encoding="utf-8")
            result = classify_extracted_tree(
                root,
                [
                    "010511_10.191.253.180_5.9.8.2006_9LX4E52398.zip.zip",
                    "010511_10.191.253.180_5.9.8.2006_9LX4E52398.zip",
                ],
            )
        self.assertEqual(result["status"], "ready")
        self.assertEqual(result["os"], "linux")
        self.assertEqual(result["importSpec"]["instances"]["sdxc_client"]["ip"], "10.191.253.180")
        self.assertIn("Linux 系统类型", result["classificationEvidence"])
        self.assertTrue(any("sdxc_client/NetStatus/10.191.253.10" in path for path in result["mapping"]))
        self.assertTrue(any("vdiclient/vdi_session/session.log" in path for path in result["mapping"]))

    def test_manual_spec_can_resolve_a_failed_classification(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "bundle" / "NetStatus").mkdir(parents=True)
            (root / "bundle" / "NetStatus" / "client.log").write_text("net", encoding="utf-8")
            result = classify_with_import_spec(
                root,
                {
                    "component": "client",
                    "os": "linux",
                    "instances": {"bundle": {"ip": "10.0.0.9"}},
                },
            )
        self.assertEqual(result["status"], "ready")
        self.assertIn("linux_10.0.0.9", next(iter(result["mapping"].values())))

    def test_outer_archive_with_android_and_windows_packages_splits_components(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "logcat.txt").write_text("android", encoding="utf-8")
            (root / "dumpsys").mkdir()
            (root / "dumpsys" / "dumpsys_meminfo.txt").write_text("android", encoding="utf-8")
            windows = root / "sangyk-SCSANGYK-Logs" / "Environment"
            windows.mkdir(parents=True)
            (windows / "ipconfig.txt").write_text("IPv4 192.168.218.70", encoding="utf-8")
            (root / "sangyk-SCSANGYK-Logs" / "vdi-Logs").mkdir(parents=True)
            (root / "sangyk-SCSANGYK-Logs" / "vdi-Logs" / "AgentCheckList.json").write_text(
                "{}", encoding="utf-8"
            )
            result = classify_extracted_tree(
                root,
                [
                    "sangyk_192.168.218.70_5.5.0.3203.zip",
                    "sangyk-SCSANGYK-Logs.zip",
                ],
            )
        self.assertEqual(result["status"], "ready")
        self.assertEqual({item["os"] for item in result["components"]}, {"android-client", "windows"})
        destinations = set(result["mapping"].values())
        self.assertTrue(
            any(path.startswith("客户端日志/android-client_192.168.218.70/") for path in destinations)
        )
        self.assertTrue(any(path.startswith("客户端日志/windows_192.168.218.70/") for path in destinations))

    def test_merged_android_and_windows_guest_uses_each_packages_own_ip(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "logcat.txt").write_text("android", encoding="utf-8")
            (root / "dumpsys").mkdir()
            (root / "dumpsys" / "dumpsys_meminfo.txt").write_text("android", encoding="utf-8")
            guest = root / "sangyk-SCSANGYK-Logs"
            environment = guest / "Environment"
            environment.mkdir(parents=True)
            ipconfig = (
                "\r\nWindows IP 配置\r\n\r\n"
                "   IPv4 地址 . . . . . . . . . . . . : 192.168.222.99(首选) \r\n"
                "   子网掩码  . . . . . . . . . . . . : 255.255.255.0\r\n"
                "   默认网关. . . . . . . . . . . . . : 192.168.222.1\r\n"
                "   DNS 服务器  . . . . . . . . . . . : 192.168.188.5\r\n"
            )
            (environment / "ipconfig.txt").write_bytes(ipconfig.encode("gb18030"))
            (environment / "set.txt").write_text("AgentVersion=5.5.0.128\n", encoding="utf-8")
            (guest / "vdi-Logs" / "Logs").mkdir(parents=True)
            (guest / "vdi-Logs" / "Logs" / "VDAgent.log").write_text("agent", encoding="utf-8")
            xdesk = guest / "xdesk" / "Program Files (x86)" / "Sangfor" / "SSL" / "VDI" / "Logs"
            xdesk.mkdir(parents=True)
            (xdesk / "VDAgent.log").write_text("agent copy", encoding="utf-8")
            (guest / "Windows-Logs").mkdir()
            (guest / "Windows-Logs" / "Application.evtx").write_text("evtx", encoding="utf-8")
            # 7z 把内层 ZIP 的空文件名成员落成与归档同名的 0 字节文件，
            # 剥离同名包装目录时不能把它剥成空路径。
            (root / "sangyk_192.168.218.70_5.5.0.3203_7HZ7221462 (2)").write_bytes(b"")
            result = classify_extracted_tree(
                root,
                [
                    "Q2026121501095.zip",
                    "sangyk_192.168.218.70_5.5.0.3203_7HZ7221462 (2).zip",
                    "sangyk-SCSANGYK-Logs.zip",
                ],
            )
        self.assertEqual(result["status"], "ready")
        self.assertEqual(result["component"], "multi")
        self.assertEqual(result["mode"], "raw")
        by_component = {(item["component"], item["os"]): item["ip"] for item in result["components"]}
        self.assertEqual(by_component[("client", "android-client")], "192.168.218.70")
        self.assertEqual(by_component[("guest", "windows")], "192.168.222.99")
        destinations = set(result["mapping"].values())
        self.assertTrue(
            any(path.startswith("客户端日志/android-client_192.168.218.70/") for path in destinations)
        )
        self.assertTrue(any(path.startswith("虚拟机OS日志/windows_192.168.222.99/") for path in destinations))
        self.assertFalse(
            any(path.startswith("虚拟机OS日志/windows_192.168.218.70/") for path in destinations)
        )
        self.assertIn(
            "客户端日志/android-client_192.168.218.70/sangyk_192.168.218.70_5.5.0.3203_7HZ7221462 (2)",
            destinations,
        )

    def test_windows_guest_with_full_ipconfig_picks_host_address(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            environment = root / "guest-bundle" / "Environment"
            environment.mkdir(parents=True)
            (environment / "ipconfig.txt").write_text(
                "   IPv4 Address. . . . . . . . . . . : 192.168.222.99(Preferred)\n"
                "   Subnet Mask . . . . . . . . . . . : 255.255.255.0\n"
                "   Default Gateway . . . . . . . . . : 192.168.222.1\n"
                "   DNS Servers . . . . . . . . . . . : 192.168.188.5\n"
                "   Physical Address. . . . . . . . . : FE-FC-FE-14-15-6C\n",
                encoding="utf-8",
            )
            (root / "guest-bundle" / "vdi-Logs" / "Logs").mkdir(parents=True)
            (root / "guest-bundle" / "vdi-Logs" / "Logs" / "VDAgent.log").write_text(
                "agent", encoding="utf-8"
            )
            (root / "guest-bundle" / "Windows-Logs").mkdir()
            (root / "guest-bundle" / "Windows-Logs" / "Application.evtx").write_text("evtx", encoding="utf-8")
            result = classify_extracted_tree(root, ["sangyk-SCSANGYK-Logs.zip"])
        self.assertEqual(result["status"], "ready")
        self.assertEqual(result["component"], "guest")
        self.assertEqual(result["os"], "windows")
        self.assertTrue(
            any(
                path.startswith("虚拟机OS日志/windows_192.168.222.99/") for path in result["mapping"].values()
            )
        )

    def test_vdagent_without_windows_markers_is_linux_guest(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "agent_log").mkdir()
            (root / "agent_log" / "VDAgent.log").write_text("linux guest", encoding="utf-8")
            (root / "usr/local/sangfor/vdi/log").mkdir(parents=True)
            (root / "usr/local/sangfor/vdi/log" / "guest.log").write_text("linux", encoding="utf-8")
            result = classify_extracted_tree(root, ["guest_192.168.218.70_logs.zip"])
        self.assertEqual(result["status"], "ready")
        self.assertEqual(result["component"], "guest")
        self.assertEqual(result["os"], "linux")
        self.assertTrue(
            next(iter(result["mapping"].values())).startswith("虚拟机OS日志/linux_192.168.218.70/")
        )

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
