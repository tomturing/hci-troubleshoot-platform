"""同一工单里混有损坏归档时的合并行为。

生产事故（2026-12-01，Q2026113000061）：工单目录里同时存在

- `Q...-20261201114638.zip`：24,969,216 字节，缺少中央目录（上传时本地 zip
  还没写完），unzip exit=9；
- `Q2026113000061.zip`：303,721,639 字节，完整包，且是前者逐字节的延伸。

旧实现逐个包解压，撞上第一份就整单失败：8 次手动重试全部停在同一个残包上，
完整包永远轮不到，重试 6 次后锁成终态。这里锁四件事：

1. 有可用包时，损坏包只跳过、不拖死整单；
2. 全部包都坏时，仍按确定性失败收尾（不能发布空产物）；
3. 被跳过的坏包记进 mergedArchives，下一轮不再重复拉取；
4. 跳过的事实要写进 job.message，用户不能以为"同步完成=内容齐全"。
"""

from __future__ import annotations

import io
import shutil
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from app.config import Config
from app.fetcher import RemoteArchive
from app.main import ORIGIN_AUTO, ORIGIN_MANUAL, JobRegistry
from app.maintenance import read_sync_meta

TICKET = "Q2026120100001"
REMOTE_ROOT = f"/sf/log/{TICKET}"


def _make_config(root: Path) -> Config:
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
        min_free_bytes=0,
        max_files=200_000,
        max_depth=8,
        concurrency=1,
        auto_sync_enabled=False,
        auto_sync_interval_seconds=30,
        retention_days=7,
    )


def _zip_bytes(files: dict[str, str]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as zf:
        for relative, content in files.items():
            zf.writestr(relative, content)
    return buffer.getvalue()


def _truncated_zip(files: dict[str, str]) -> bytes:
    """去掉中央目录的半截包，与事故现场一致：有本地文件头、没有 EOCD。"""
    data = _zip_bytes(files)
    return data[: max(64, len(data) * 2 // 3)]


class FakeRemote:
    def __init__(self, root: Path) -> None:
        self.root = root
        self.packages: dict[str, tuple[float, bytes]] = {}
        self.fetched: list[str] = []

    def add_raw(self, name: str, mtime: float, data: bytes) -> RemoteArchive:
        self.packages[name] = (mtime, data)
        self.root.mkdir(parents=True, exist_ok=True)
        (self.root / name).write_bytes(data)
        return RemoteArchive(TICKET, f"{REMOTE_ROOT}/{name}", len(data), mtime)

    def add(self, name: str, mtime: float, files: dict[str, str]) -> RemoteArchive:
        return self.add_raw(name, mtime, _zip_bytes(files))

    def add_corrupt(self, name: str, mtime: float, files: dict[str, str]) -> RemoteArchive:
        return self.add_raw(name, mtime, _truncated_zip(files))

    def archives(self) -> list[RemoteArchive]:
        return [
            RemoteArchive(TICKET, f"{REMOTE_ROOT}/{name}", len(data), mtime)
            for name, (mtime, data) in self.packages.items()
        ]

    async def list_ticket_archives(self, cfg, ticket_id: str) -> list[RemoteArchive]:
        # 与 fetcher.archive_sort_key 同源：mtime 升序，同 mtime 规范名压后。
        return sorted(
            self.archives(),
            key=lambda item: (item.mtime, 1 if item.name == f"{TICKET}.zip" else 0),
        )

    async def fetch(
        self,
        ticket_id,
        cfg,
        work_dir,
        job_id,
        on_progress=None,
        remote_path=None,
        target_name=None,
    ):
        name = Path(remote_path).name
        self.fetched.append(name)
        work_dir.mkdir(parents=True, exist_ok=True)
        target = work_dir / (target_name or f"{ticket_id}.zip")
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(self.packages[name][1])
        if on_progress is not None:
            on_progress(len(self.packages[name][1]), len(self.packages[name][1]))
        return target


async def _no_remote_entries(*_args, **_kwargs):
    return ["log_list.json", "sp_10.0.0.1.tgz"]


class CorruptArchiveTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        self.root = Path(tempfile.mkdtemp(prefix="ticket-sync-corrupt-"))
        self.cfg = _make_config(self.root / "tickets")
        self.registry = JobRegistry(self.cfg)
        self.remote = FakeRemote(self.root / "remote")
        self._patches = [
            patch("app.main.list_ticket_archives", self.remote.list_ticket_archives),
            patch("app.main.fetch", self.remote.fetch),
            patch("app.main.list_remote_entries", _no_remote_entries),
        ]
        for patcher in self._patches:
            patcher.start()

    def tearDown(self) -> None:
        for patcher in self._patches:
            patcher.stop()
        self.registry.close()
        shutil.rmtree(self.root, ignore_errors=True)

    @property
    def final_dir(self) -> Path:
        return self.cfg.root / TICKET

    async def _run(self, origin: str = ORIGIN_MANUAL):
        if origin == ORIGIN_MANUAL:
            job = await self.registry.create(TICKET, "req-corrupt")
        else:
            trigger = sorted(self.remote.archives(), key=lambda item: item.mtime)[-1]
            job = await self.registry.create_auto(trigger)
            if job is None:
                return None
        assert job.task is not None
        await job.task
        return job

    async def test_corrupt_archive_is_skipped_when_another_package_is_usable(self) -> None:
        """事故原样复现：残包在前、完整包在后，必须合并出完整包的内容。"""
        self.remote.add_corrupt(f"{TICKET}-20261201114638.zip", 1000.0, {"broken.log": "x" * 4096})
        self.remote.add(f"{TICKET}.zip", 2000.0, {"good/log_list.json": "[]", "good/node.log": "ok"})

        job = await self._run()

        self.assertEqual(job.phase.value, "ready")
        self.assertTrue((self.final_dir / "hci/good/log_list.json").is_file())
        self.assertEqual((self.final_dir / "hci/good/node.log").read_text(), "ok")
        self.assertIn("已损坏", job.message or "")
        meta = read_sync_meta(self.final_dir)
        # 坏包也记进 mergedArchives：下一轮不再重复拉取同一个必然失败的包。
        self.assertEqual(len(meta["mergedArchives"]), 2)

    async def test_all_archives_corrupt_fails_without_publishing(self) -> None:
        """全部包都坏时保持确定性失败，且不能发布空产物目录。"""
        self.remote.add_corrupt(f"{TICKET}-20261201114638.zip", 1000.0, {"a.log": "x" * 4096})
        self.remote.add_corrupt(f"{TICKET}.zip", 2000.0, {"b.log": "y" * 4096})

        job = await self._run()

        self.assertEqual(job.phase.value, "failed")
        self.assertEqual(job.error_code, "archive-corrupt")
        self.assertFalse(self.final_dir.exists())

    async def test_single_corrupt_archive_still_fails(self) -> None:
        """单包场景语义不变：坏包就该失败，不能降级成"成功但空"。"""
        self.remote.add_corrupt(f"{TICKET}.zip", 1000.0, {"a.log": "x" * 4096})

        job = await self._run()

        self.assertEqual(job.phase.value, "failed")
        self.assertEqual(job.error_code, "archive-corrupt")
        self.assertFalse(self.final_dir.exists())

    async def test_skipped_corrupt_archive_is_not_refetched(self) -> None:
        """坏包记进 meta 后，第二轮自动同步不应再为它白拉一遍。"""
        self.remote.add_corrupt(f"{TICKET}-20261201114638.zip", 1000.0, {"broken.log": "x" * 4096})
        self.remote.add(f"{TICKET}.zip", 2000.0, {"good/log_list.json": "[]"})
        await self._run()
        self.remote.fetched.clear()

        # 再来一次采集：只有新增的这份是 pending，坏包与已合并包都不再拉。
        self.remote.add(f"{TICKET}-20261202100000.zip", 3000.0, {"good/new.log": "new"})
        job = await self._run(ORIGIN_AUTO)

        self.assertEqual(job.phase.value, "ready")
        self.assertEqual(self.remote.fetched, [f"{TICKET}-20261202100000.zip"])
        self.assertTrue((self.final_dir / "hci/good/new.log").is_file())

    async def test_corrupt_archive_does_not_block_newest_overwrite(self) -> None:
        """坏包跳过后，合并顺序与"最新包覆盖"语义不受影响。"""
        self.remote.add(f"{TICKET}-20261201100000.zip", 1000.0, {"shared.log": "old"})
        self.remote.add_corrupt(f"{TICKET}-20261201114638.zip", 1500.0, {"shared.log": "x" * 4096})
        self.remote.add(f"{TICKET}.zip", 2000.0, {"shared.log": "new"})

        job = await self._run()

        self.assertEqual(job.phase.value, "ready")
        self.assertEqual((self.final_dir / "hci/shared.log").read_text(), "new")


if __name__ == "__main__":
    unittest.main()
