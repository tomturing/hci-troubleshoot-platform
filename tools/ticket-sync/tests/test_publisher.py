"""发布与清理测试：重点是失败路径上的 .tmp 不能被静默泄漏。

生产背景：老实现用 `shutil.rmtree(ignore_errors=True)` 收尾，解压产物里
存在 000 权限文件与缺执行位目录时删除会中途失败，但异常被吞、日志照常
打印"已清理"，实测单机累积 588 个残留目录。
"""

from __future__ import annotations

import os
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app.publisher import cleanup_workspace, publish, purge_trash, recover_publish


class CleanupWorkspaceTest(unittest.TestCase):
    def setUp(self) -> None:
        self.root = Path(tempfile.mkdtemp(prefix="ticket-sync-clean-"))
        self.work = self.root / ".tmp" / "Q2026010100001-deadbeef"
        self.work.mkdir(parents=True)

    def tearDown(self) -> None:
        for dirpath, dirnames, filenames in os.walk(self.root):
            for name in dirnames + filenames:
                try:
                    os.chmod(os.path.join(dirpath, name), 0o755)
                except OSError:
                    pass
        shutil.rmtree(self.root, ignore_errors=True)

    def test_removes_tree_with_unreadable_nodes(self) -> None:
        """000 文件 + 缺执行位目录必须被真正删掉，而不是留下空壳。"""
        nested = self.work / "sf" / "log" / "kubelet"
        nested.mkdir(parents=True)
        (nested / "kubelet.log").write_text("x" * 1024, encoding="utf-8")
        (self.work / ".pmxcfs.lockfile").write_text("", encoding="utf-8")

        os.chmod(self.work / ".pmxcfs.lockfile", 0o000)
        os.chmod(nested, 0o644)

        cleanup_workspace(self.work)

        self.assertFalse(self.work.exists())

    def test_missing_dir_is_noop(self) -> None:
        """重复清理不应报错（成功路径上 work_dir 已被 rename 走）。"""
        cleanup_workspace(self.root / ".tmp" / "not-exists")

    def test_legacy_trash_with_manual_vdi_is_preserved(self) -> None:
        legacy = self.root / ".trash" / "Q2026010100001-old"
        (legacy / "vdi").mkdir(parents=True)
        (legacy / "vdi" / "vdc.log").write_text("manual", encoding="utf-8")

        self.assertEqual(purge_trash(self.root / ".trash"), 0)
        self.assertTrue((legacy / "vdi" / "vdc.log").is_file())

    def test_failed_publish_restores_old_hci_and_keeps_vdi(self) -> None:
        ticket = self.root / "Q2026010100001"
        hci = ticket / "hci"
        hci.mkdir(parents=True)
        (hci / "old.log").write_text("old", encoding="utf-8")
        (ticket / "vdi").mkdir()
        (ticket / "vdi" / "vdc.log").write_text("manual", encoding="utf-8")
        work = self.work / "build"
        work.mkdir()
        (work / "new.log").write_text("new", encoding="utf-8")
        rename = os.rename

        def fail_new_tree(source: Path, destination: Path) -> None:
            if source == work:
                raise OSError("模拟发布失败")
            rename(source, destination)

        with patch("app.publisher.os.rename", side_effect=fail_new_tree):
            with self.assertRaises(OSError):
                publish(work, hci)

        self.assertTrue((hci / "old.log").is_file())
        self.assertFalse((hci / "new.log").exists())
        self.assertTrue((ticket / "vdi" / "vdc.log").is_file())

    def test_interrupted_publish_recovers_old_tree(self) -> None:
        ticket = self.root / "Q2026010100001"
        ticket.mkdir()
        backup = self.root / ".tmp" / ".publish-backups" / f"{ticket.name}-hci"
        backup.mkdir(parents=True)
        (backup / "old.log").write_text("old", encoding="utf-8")

        recover_publish(ticket / "hci")

        self.assertTrue((ticket / "hci" / "old.log").is_file())
        self.assertFalse(backup.exists())


if __name__ == "__main__":
    unittest.main()
