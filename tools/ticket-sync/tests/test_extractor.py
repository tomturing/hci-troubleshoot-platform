"""解压层测试：重点覆盖采集端占位坏包不再放大为整包失败。

生产背景：HCI 采集端会在个别节点写出 1 字节的 `LOG_run_shm.txt.zip`，
unzip 对其返回 exit=9。旧实现会抛出 archive-corrupt 让整个工单失败，
而自动巡检随后每 30 秒重拉整个归档，形成永不结束的失败循环
（实测单工单 192 次、累计数百 GiB 无效流量）。
"""

from __future__ import annotations

import io
import os
import shutil
import subprocess
import tarfile
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from app import extractor
from app.config import Config

TICKET_ID = "Q2026010100001"


def _make_config(root: Path, max_depth: int = 4) -> Config:
    """构造最小可用配置：不读远端、不写产物根以外的路径。"""
    return Config(
        source_host="192.168.0.2",
        source_port=22468,
        source_user="acli",
        ssh_key=Path("/nonexistent/id_ed25519"),
        archive_password="test-password",
        root=root,
        listen_host="127.0.0.1",
        listen_port=18080,
        max_archive_bytes=20 * 1024**3,
        max_extract_bytes=400 * 1024**3,
        # 测试环境只验证解压逻辑，磁盘红线置 0 避免受 CI 机器余量影响。
        min_free_bytes=0,
        max_files=50_000,
        max_depth=max_depth,
        concurrency=1,
        auto_sync_enabled=False,
        auto_sync_interval_seconds=30,
        retention_days=7,
    )


def _build_archive(work_dir: Path, placeholder_size: int = 1) -> Path:
    """构造一个顶层工单 zip，内含一个占位坏包和一个正常文件。

    结构对齐真实包：顶层是散文件，其中 `LOG_run_shm.txt.zip` 是 1 字节残留。
    """
    archive = work_dir / f"{TICKET_ID}.zip"
    with zipfile.ZipFile(archive, "w") as zf:
        zf.writestr("log_list.json", "{}")
        zf.writestr("LOG_run_shm.txt.zip", b"x" * placeholder_size)
    return archive


class PlaceholderArchiveTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.root = Path(tempfile.mkdtemp(prefix="ticket-sync-extract-"))
        self.work_dir = self.root / ".tmp" / f"{TICKET_ID}-test"
        self.work_dir.mkdir(parents=True)
        self.cfg = _make_config(self.root)

    async def asyncTearDown(self) -> None:
        shutil.rmtree(self.root, ignore_errors=True)

    async def test_placeholder_archive_is_skipped_not_fatal(self) -> None:
        """1 字节占位包应被剔除，任务继续成功，并计入统计。"""
        archive = _build_archive(self.work_dir)

        stats = await extractor.extract(TICKET_ID, archive, self.work_dir, self.cfg, "job-test")

        self.assertEqual(stats.placeholders_skipped, 1)
        self.assertTrue((self.work_dir / "log_list.json").is_file())

    async def test_placeholder_does_not_consume_depth_budget(self) -> None:
        archive = _build_archive(self.work_dir)
        cfg = _make_config(self.root, max_depth=2)
        stats = await extractor.extract(TICKET_ID, archive, self.work_dir, cfg, "job-test")
        self.assertEqual(stats.depth, 1)
        self.assertEqual(stats.placeholders_skipped, 1)

    async def test_broken_member_is_degraded_without_guard(self) -> None:
        archive = _build_archive(self.work_dir)
        with patch.object(extractor, "PLACEHOLDER_MAX_BYTES", 0):
            stats = await extractor.extract(TICKET_ID, archive, self.work_dir, self.cfg, "job-test")
        self.assertEqual(stats.truncated_archives, 1)
        self.assertTrue((self.work_dir / "log_list.json").is_file())


class TruncatedInnerTgzTest(unittest.IsolatedAsyncioTestCase):
    """内层节点 tgz 被截断时不能让整单变成 extract-failed。

    生产事故（2026-12-30，Q2026123001512）：节点 acli 打包产出缺尾部的
    sp_192.168.1.252.tgz，ticket-sync 的安全父路径预扫描用 Python tarfile
    读取流时抛 EOFError（不属于 TarError/OSError），冒泡成未预期异常，
    整单判 extract-failed；本该走截断降级、保留可读内容。
    """

    async def asyncSetUp(self) -> None:
        self.root = Path(tempfile.mkdtemp(prefix="ticket-sync-truncated-"))
        self.work_dir = self.root / ".tmp" / f"{TICKET_ID}-test"
        self.work_dir.mkdir(parents=True)
        self.cfg = _make_config(self.root)

    async def asyncTearDown(self) -> None:
        shutil.rmtree(self.root, ignore_errors=True)

    @staticmethod
    def _truncated_tgz() -> bytes:
        buffer = io.BytesIO()
        with tarfile.open(fileobj=buffer, mode="w:gz") as tf:
            for name, content in (
                ("last_log/early.log", b"early-line\n" * 32),
                ("last_log/late.log", b"x" * 2_000_000),
            ):
                info = tarfile.TarInfo(name)
                info.size = len(content)
                tf.addfile(info, io.BytesIO(content))
        raw = buffer.getvalue()
        return raw[: len(raw) * 2 // 3]

    async def test_truncated_inner_tgz_degrades_and_keeps_rest(self) -> None:
        archive = self.work_dir / f"{TICKET_ID}.zip"
        with zipfile.ZipFile(archive, "w") as zf:
            zf.writestr("log_list.json", "{}")
            zf.writestr("sp_192.168.1.252.tgz", self._truncated_tgz())

        stats = await extractor.extract(TICKET_ID, archive, self.work_dir, self.cfg, "job-test")

        self.assertEqual(stats.truncated_archives, 1)
        self.assertTrue((self.work_dir / "log_list.json").is_file())
        self.assertTrue((self.work_dir / "sp_192.168.1.252" / "last_log" / "early.log").is_file())
        self.assertFalse((self.work_dir / "sp_192.168.1.252.tgz").exists())

    def test_safe_parent_scan_returns_false_on_truncated_tgz(self) -> None:
        path = self.work_dir / "truncated.tgz"
        path.write_bytes(self._truncated_tgz())
        target = self.work_dir / "out"
        self.assertFalse(extractor._extract_safe_parent_tar(path, target, "tar.gz"))
        self.assertFalse(target.exists())


class ArchiveWrapperTest(unittest.IsolatedAsyncioTestCase):
    """只剥离纯压缩包装层，保留实际日志目录。"""

    async def asyncSetUp(self) -> None:
        self.root = Path(tempfile.mkdtemp(prefix="ticket-sync-wrapper-"))
        self.work_dir = self.root / ".tmp" / f"{TICKET_ID}-test"
        self.work_dir.mkdir(parents=True)
        self.cfg = _make_config(self.root, max_depth=8)

    async def asyncTearDown(self) -> None:
        shutil.rmtree(self.root, ignore_errors=True)

    @staticmethod
    def _inner_zip() -> bytes:
        data = io.BytesIO()
        with zipfile.ZipFile(data, "w") as archive:
            archive.writestr("sdxc_client/NetStatus/10.191.253.10/2026-11-03", "net")
            archive.writestr("vdiclient/vdi_session/session.log", "session")
        return data.getvalue()

    async def test_flatten_single_archive_wrapper_at_root(self) -> None:
        archive = self.work_dir / f"{TICKET_ID}.zip"
        with zipfile.ZipFile(archive, "w") as outer:
            outer.writestr("010511_10.191.253.180.zip", self._inner_zip())

        await extractor.extract(TICKET_ID, archive, self.work_dir, self.cfg, "job-wrapper")

        self.assertTrue((self.work_dir / "sdxc_client/NetStatus/10.191.253.10/2026-11-03").is_file())
        self.assertTrue((self.work_dir / "vdiclient/vdi_session/session.log").is_file())
        self.assertFalse((self.work_dir / "010511_10.191.253.180.zip").exists())

    async def test_flatten_directory_and_archive_wrappers(self) -> None:
        archive = self.work_dir / f"{TICKET_ID}.zip"
        with zipfile.ZipFile(archive, "w") as outer:
            outer.writestr("Q2001010100001/010511_10.191.253.180.zip", self._inner_zip())

        await extractor.extract(TICKET_ID, archive, self.work_dir, self.cfg, "job-wrapper-dir")

        self.assertTrue((self.work_dir / "sdxc_client/NetStatus/10.191.253.10/2026-11-03").is_file())
        self.assertTrue((self.work_dir / "vdiclient/vdi_session/session.log").is_file())
        self.assertFalse((self.work_dir / "Q2001010100001").exists())
        self.assertFalse((self.work_dir / "LOG_run_shm.txt.zip").exists())

    async def test_flatten_multiple_zip_wrappers_in_one_outer_archive(self) -> None:
        archive = self.work_dir / f"{TICKET_ID}.zip"
        first = io.BytesIO()
        with zipfile.ZipFile(first, "w") as inner:
            inner.writestr("android/logcat.txt", "android")
        second = io.BytesIO()
        with zipfile.ZipFile(second, "w") as inner:
            inner.writestr("windows/vdi.log", "windows")
        with zipfile.ZipFile(archive, "w") as outer:
            outer.writestr("android.zip", first.getvalue())
            outer.writestr("windows.zip", second.getvalue())

        await extractor.extract(TICKET_ID, archive, self.work_dir, self.cfg, "job-wrapper-multi")

        self.assertTrue((self.work_dir / "android/logcat.txt").is_file())
        self.assertTrue((self.work_dir / "windows/vdi.log").is_file())
        self.assertFalse((self.work_dir / "android.zip").exists())
        self.assertFalse((self.work_dir / "windows.zip").exists())


class PermissionNormalizeTest(unittest.TestCase):
    """产物权限归一：源端目录缺执行位会让整棵子树对 DSH 不可读。"""

    def setUp(self) -> None:
        self.root = Path(tempfile.mkdtemp(prefix="ticket-sync-perm-"))

    def tearDown(self) -> None:
        # 测试过程会把目录改成不可进入，清理时统一放宽。
        for dirpath, dirnames, filenames in os.walk(self.root):
            for name in dirnames + filenames:
                try:
                    os.chmod(os.path.join(dirpath, name), 0o755)
                except OSError:
                    pass
        shutil.rmtree(self.root, ignore_errors=True)

    def test_directory_without_execute_bit_is_fixed(self) -> None:
        """kubelet/containerd 目录实测为 drw-r--r--，必须补回 x 才能进入。"""
        kubelet = self.root / "sf" / "log" / "kubelet"
        kubelet.mkdir(parents=True)
        log = kubelet / "kubelet.log"
        log.write_text("x", encoding="utf-8")
        # 顺序有意为之：先设文件、再设目录。目录一旦去掉 x 位，
        # 连 chmod 自己下面的文件都会 Permission denied（路径无法解析）。
        os.chmod(log, 0o444)
        os.chmod(kubelet, 0o644)

        fixed = extractor._normalize_permissions(self.root)

        self.assertGreaterEqual(fixed, 2)
        self.assertTrue(os.access(kubelet, os.R_OK | os.X_OK))
        self.assertTrue(os.access(log, os.R_OK | os.W_OK))
        self.assertEqual((kubelet / "kubelet.log").read_text(encoding="utf-8"), "x")

    def test_already_correct_tree_is_untouched(self) -> None:
        """权限已正确时不应产生无谓的 chmod（避免每层全树写盘）。"""
        (self.root / "a" / "b").mkdir(parents=True)
        (self.root / "a" / "b" / "c.log").write_text("y", encoding="utf-8")

        self.assertEqual(extractor._normalize_permissions(self.root), 0)


@unittest.skipUnless(shutil.which("tar") and shutil.which("zstd"), "需要宿主 tar 与 zstd")
class ZstdArchiveTest(unittest.IsolatedAsyncioTestCase):
    """节点每日滚动归档 16.tar.zst 必须随工单包一起展开。"""

    async def asyncSetUp(self) -> None:
        self.root = Path(tempfile.mkdtemp(prefix="ticket-sync-zstd-"))
        self.work_dir = self.root / ".tmp" / f"{TICKET_ID}-zstd"
        self.work_dir.mkdir(parents=True)
        self.cfg = _make_config(self.root)

    async def asyncTearDown(self) -> None:
        shutil.rmtree(self.root, ignore_errors=True)

    def _zstd_bytes(self) -> bytes:
        source = self.root / "src" / "sf" / "log" / "kubelet"
        source.mkdir(parents=True)
        (source / "kubelet.log").write_text("zstd payload", encoding="utf-8")
        archive = self.root / "16.tar.zst"
        subprocess.run(
            [
                "tar",
                "--use-compress-program=zstd",
                "-cf",
                str(archive),
                "-C",
                str(self.root / "src"),
                "sf",
            ],
            check=True,
            capture_output=True,
        )
        return archive.read_bytes()

    def _ticket_zip(self, zstd_bytes: bytes) -> Path:
        archive = self.work_dir / f"{TICKET_ID}.zip"
        with zipfile.ZipFile(archive, "w") as zf:
            zf.writestr("log_list.json", "{}")
            zf.writestr("16.tar.zst", zstd_bytes)
        return archive

    async def test_nested_tar_zst_is_extracted(self) -> None:
        """真实样本的形状：zip → 16.tar.zst → sf/log/kubelet/kubelet.log。"""
        archive = self._ticket_zip(self._zstd_bytes())

        stats = await extractor.extract(TICKET_ID, archive, self.work_dir, self.cfg, "job-zstd")

        self.assertEqual(stats.archives, 2)
        self.assertEqual(stats.unreadable_archives, 0)
        self.assertTrue((self.work_dir / "16" / "sf" / "log" / "kubelet" / "kubelet.log").is_file())
        self.assertFalse((self.work_dir / "16.tar.zst").exists())

    async def test_missing_zstd_tool_keeps_original_without_failing_job(self) -> None:
        """工具缺失是环境问题，不能把一个附件的缺失放大成整单失败。"""
        archive = self._ticket_zip(self._zstd_bytes())

        # 工具在模块加载时已固定为绝对路径；模拟缺失须 patch 缓存常量。
        with patch.object(extractor, "_TOOL_ZSTD", "zstd"):
            stats = await extractor.extract(TICKET_ID, archive, self.work_dir, self.cfg, "job-zstd-no-tool")

        self.assertEqual(stats.unreadable_archives, 1)
        self.assertTrue((self.work_dir / "16.tar.zst").is_file())
        self.assertFalse((self.work_dir / "16" / "sf" / "log" / "kubelet").exists())


class SymlinkEscapeTest(unittest.TestCase):
    """SRC-2026-6775：归档内符号链接不得把解压目标导向工作目录之外。"""

    def setUp(self) -> None:
        self.root = Path(tempfile.mkdtemp(prefix="ticket-sync-symlink-"))
        self.work_dir = self.root / "work"
        self.work_dir.mkdir()
        # 模拟服务账号可写、且在 PATH 首位的目标目录。
        self.outside = self.root / "local-bin"
        self.outside.mkdir()

    def tearDown(self) -> None:
        shutil.rmtree(self.root, ignore_errors=True)

    def test_target_for_rejects_symlink_directory(self) -> None:
        """归档同名目标是逃逸符号链接时，必须退让到 .d 而非跟随。"""
        archive = self.work_dir / "b1.zip"
        archive.write_bytes(b"not-a-real-zip")
        (self.work_dir / "b1").symlink_to(self.outside, target_is_directory=True)

        target = extractor._target_for(archive)

        self.assertEqual(target.name, "b1.d")
        self.assertNotEqual(target.resolve(), self.outside.resolve())

    def test_target_for_rejects_symlink_candidate(self) -> None:
        """退让的 .d 目录本身是符号链接时，继续编号，不跟随。"""
        archive = self.work_dir / "b1.zip"
        archive.write_bytes(b"not-a-real-zip")
        # b1 被同名文件占用才会触发 .d 退让；.d 又是逃逸链接，须继续编号。
        (self.work_dir / "b1").write_bytes(b"placeholder")
        (self.work_dir / "b1.d").symlink_to(self.outside, target_is_directory=True)

        target = extractor._target_for(archive)

        self.assertEqual(target.name, "b1.d2")

    def test_assert_safe_target_rejects_escape(self) -> None:
        """realpath 逃逸出归档父目录时直接拒绝。"""
        archive = self.work_dir / "a1.zip"
        archive.write_bytes(b"x")
        link = self.work_dir / "evil"
        link.symlink_to(self.outside, target_is_directory=True)

        with self.assertRaises(Exception):
            extractor._assert_safe_target(self.work_dir, link / "unzip")

    def test_assert_safe_target_rejects_parent_symlink(self) -> None:
        """target 自身不是链接、但父链含符号链接时同样拒绝。"""
        archive = self.work_dir / "a1.zip"
        archive.write_bytes(b"x")
        sub = self.work_dir / "sub"
        sub.symlink_to(self.outside, target_is_directory=True)

        with self.assertRaises(Exception):
            extractor._assert_safe_target(self.work_dir, sub)

    def test_assert_safe_target_allows_normal_directory(self) -> None:
        """正常子目录必须通过，避免误伤合法归档。"""
        archive = self.work_dir / "a1.zip"
        archive.write_bytes(b"x")
        normal = self.work_dir / "a1"

        extractor._assert_safe_target(self.work_dir, normal)


class ToolPathPinningTest(unittest.TestCase):
    """SRC-2026-6775：外部命令在启动时固定为绝对路径，不受同轮写入影响。"""

    def test_tools_are_absolute_paths(self) -> None:
        # 宿主装有这些工具；缓存值必须是绝对路径，不能是裸名。
        for name in ("_TOOL_UNZIP", "_TOOL_TAR", "_TOOL_7Z"):
            value = getattr(extractor, name)
            self.assertTrue(os.path.isabs(value), f"{name}={value} 不是绝对路径")


if __name__ == "__main__":
    unittest.main()
