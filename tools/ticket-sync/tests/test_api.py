"""API 层测试：校验、冲突、取消、健康检查。

任务执行路径用 mock 替换，避免测试依赖真实 rsync 与归档密码。
"""

from __future__ import annotations

import asyncio
import hashlib
import io
import json
import os
import shutil
import tempfile
import time
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from httpx import ASGITransport, AsyncClient

from app.fetcher import RemoteArchive
from app.main import app
from app.vdi_resumable import cleanup_sessions


async def _list_archives(cfg, ticket_id):
    return [RemoteArchive(ticket_id, f"/sf/log/{ticket_id}/{ticket_id}.zip", 3, 1.0)]


async def _hang(*_args, **_kwargs):
    """模拟一个长时间运行的任务，用于验证冲突与取消。"""
    await asyncio.sleep(30)
    raise AssertionError("被取消的任务不应执行到这里")


class ApiTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.root = tempfile.mkdtemp(prefix="ticket-sync-test-")
        os.environ["TICKET_ROOT"] = self.root
        os.environ["TICKET_ARCHIVE_PASSWORD"] = "test-password"
        # 本用例验证的是任务生命周期，不是磁盘水位：宿主机余量不该决定测试结果
        # （默认硬阈值 250 GiB，小盘/CI 机器必然低于它而让任务在入口就被熔断）。
        os.environ["TICKET_MIN_FREE_BYTES"] = "0"
        os.environ["TICKET_LEASE_TOKEN"] = "test-lease-token"

        # 手动驱动 lifespan：httpx 的 ASGITransport 不会替我们执行 startup/shutdown。
        self._lifespan = app.router.lifespan_context(app)
        await self._lifespan.__aenter__()

        self.client = AsyncClient(transport=ASGITransport(app=app), base_url="http://test")

    async def asyncTearDown(self) -> None:
        await self.client.aclose()
        await self._lifespan.__aexit__(None, None, None)
        for key in ("TICKET_ROOT", "TICKET_ARCHIVE_PASSWORD", "TICKET_MIN_FREE_BYTES", "TICKET_LEASE_TOKEN"):
            os.environ.pop(key, None)
        shutil.rmtree(self.root, ignore_errors=True)

    async def test_health(self) -> None:
        response = await self.client.get("/health")
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["status"], "ok")
        self.assertGreater(body["diskFreeBytes"], 0)
        self.assertEqual(body["activeJobs"], 0)

    async def test_vdi_archive_upload_creates_ticket_root_and_material(self) -> None:
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w") as package:
            package.writestr("vdi/VDC日志/vdc.log", "vdc")
        response = await self.client.post(
            "/vdi-upload",
            params={"ticket_id": "Q2026010100020", "filename": "vdi.zip"},
            content=buffer.getvalue(),
            headers={"content-type": "application/zip"},
        )

        self.assertEqual(response.status_code, 201, response.text)
        ticket = Path(self.root) / "Q2026010100020"
        self.assertEqual((ticket / "vdi" / "VDC日志" / "vdc.log").read_text(), "vdc")
        self.assertFalse((ticket / "hci").exists())
        materials = (await self.client.get("/materials/Q2026010100020")).json()
        self.assertEqual(materials["vdi"]["batchCount"], 1)

    async def test_vdi_resumable_upload_skips_received_chunks_and_publishes_once(self) -> None:
        ticket = "Q2026010100026"
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w") as package:
            package.writestr("vdi/VDC日志/vdc.log", "log" * 200)
        archive = buffer.getvalue()
        payload = {
            "ticket_id": ticket,
            "filename": "bundle.zip",
            "size": len(archive),
            "fingerprint": hashlib.sha256(archive).hexdigest(),
        }
        with patch("app.vdi_resumable.CHUNK_SIZE", 128):
            started = await self.client.post("/vdi-upload-sessions", json=payload)
        self.assertEqual(started.status_code, 200, started.text)
        session = started.json()
        self.assertGreater(session["chunkCount"], 1)
        session_id = session["sessionId"]

        async def send_chunk(index: int, digest: str | None = None):
            chunk = archive[index * 128 : (index + 1) * 128]
            return await self.client.put(
                f"/vdi-upload-sessions/{session_id}/chunks/{index}",
                content=chunk,
                headers={"x-chunk-sha256": digest or hashlib.sha256(chunk).hexdigest()},
            )

        self.assertEqual((await send_chunk(0)).status_code, 200)
        incomplete = await self.client.post(f"/vdi-upload-sessions/{session_id}/complete")
        self.assertEqual(incomplete.status_code, 400)
        self.assertEqual((await send_chunk(1, "0" * 64)).status_code, 400)
        resumed = await self.client.post("/vdi-upload-sessions", json=payload)
        self.assertEqual(resumed.json()["sessionId"], session_id)
        self.assertEqual(resumed.json()["receivedChunks"], [0])
        for index in reversed(range(1, session["chunkCount"])):
            self.assertEqual((await send_chunk(index)).status_code, 200)
        staged = Path(self.root) / ".tmp/.vdi-upload/sessions" / session_id / "archive.part"
        with staged.open("r+b") as damaged:
            damaged.seek(128)
            damaged.write(b"X")
        corrupt = await self.client.post(f"/vdi-upload-sessions/{session_id}/complete")
        self.assertEqual(corrupt.status_code, 400)
        repaired = await self.client.post("/vdi-upload-sessions", json=payload)
        self.assertNotIn(1, repaired.json()["receivedChunks"])
        self.assertEqual((await send_chunk(1)).status_code, 200)
        completed = await self.client.post(f"/vdi-upload-sessions/{session_id}/complete")
        self.assertEqual(completed.status_code, 200, completed.text)
        self.assertEqual((Path(self.root) / ticket / "vdi/VDC日志/vdc.log").read_text(), "log" * 200)
        replay = await self.client.post(f"/vdi-upload-sessions/{session_id}/complete")
        self.assertEqual(replay.json()["vdi"]["batchId"], completed.json()["vdi"]["batchId"])
        self.assertEqual((await self.client.get(f"/materials/{ticket}")).json()["vdi"]["batchCount"], 1)
        session_root = Path(self.root) / ".tmp/.vdi-upload/sessions"
        metadata = session_root / session_id / "session.json"
        state = json.loads(metadata.read_text(encoding="utf-8"))
        state["updatedAt"] = 0
        metadata.write_text(json.dumps(state), encoding="utf-8")
        cleanup_sessions(session_root)
        self.assertFalse((session_root / session_id).exists())
        self.assertEqual((Path(self.root) / ticket / "vdi/VDC日志/vdc.log").read_text(), "log" * 200)

    async def test_vdi_resumable_preview_then_commit(self) -> None:
        ticket = "Q2026010100027"
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w") as package:
            package.writestr("export/sf/log/agentd/a.log", "a")
        archive = buffer.getvalue()
        with patch("app.vdi_resumable.CHUNK_SIZE", 128):
            started = await self.client.post(
                "/vdi-upload-sessions",
                json={
                    "ticket_id": ticket,
                    "filename": "vdc.zip",
                    "size": len(archive),
                    "fingerprint": hashlib.sha256(archive).hexdigest(),
                    "preview": True,
                    "component": "vdc",
                },
            )
        self.assertEqual(started.status_code, 200, started.text)
        session = started.json()
        for index in range(session["chunkCount"]):
            chunk = archive[index * 128 : (index + 1) * 128]
            headers = {} if index == 0 else {"x-chunk-sha256": hashlib.sha256(chunk).hexdigest()}
            response = await self.client.put(
                f"/vdi-upload-sessions/{session['sessionId']}/chunks/{index}",
                content=chunk,
                headers=headers,
            )
            self.assertEqual(response.status_code, 200, response.text)
        completed = await self.client.post(f"/vdi-upload-sessions/{session['sessionId']}/complete")
        self.assertEqual(completed.status_code, 200, completed.text)
        self.assertEqual(completed.json()["previewToken"], session["sessionId"])
        committed = await self.client.post(
            "/vdi-import-commit",
            json={
                "ticket_id": ticket,
                "preview_token": session["sessionId"],
                "filename": "vdc.zip",
                "import_spec": {"component": "vdc", "ip": "192.0.2.1"},
            },
        )
        self.assertEqual(committed.status_code, 201, committed.text)
        self.assertEqual(
            (Path(self.root) / ticket / "vdi/VDC日志/vdc_192.0.2.1/export/sf/log/agentd/a.log").read_text(), "a"
        )

    async def test_vdi_import_preview_commit_multiple_instances_and_retry(self) -> None:
        ticket = "Q2026010100024"
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w") as package:
            package.writestr("logs/pc-a/vdi-Logs/ecagent.log", "a")
            package.writestr("logs/pc-b/vdi-Logs/ecagent.log", "b")
        spec = {"component": "client", "os": "windows"}
        response = await self.client.post(
            "/vdi-upload",
            params={"ticket_id": ticket, "preview": "true", "import_spec": json.dumps(spec)},
            content=buffer.getvalue(),
        )
        self.assertEqual(response.status_code, 201, response.text)
        preview = response.json()
        self.assertEqual(
            [group["root"] for group in preview["preview"]["groups"]], ["logs/pc-a", "logs/pc-b"]
        )
        self.assertFalse((Path(self.root) / ticket).exists())
        token = preview["previewToken"]
        invalid = await self.client.post(
            "/vdi-import-commit",
            json={
                "ticket_id": ticket,
                "preview_token": token,
                "import_spec": spec,
            },
        )
        self.assertEqual(invalid.status_code, 400)
        duplicate = await self.client.post(
            "/vdi-import-commit",
            json={
                "ticket_id": ticket,
                "preview_token": token,
                "import_spec": {**spec, "ip": "192.0.2.1", "username": "alice", "computer": "PC"},
            },
        )
        self.assertEqual(duplicate.status_code, 400)
        self.assertIn("同一个目标实例", duplicate.json()["message"])
        spec["instances"] = {
            "logs/pc-a": {"ip": "192.0.2.1", "username": "alice", "computer": "PC-A"},
            "logs/pc-b": {"ip": "192.0.2.2", "username": "bob", "computer": "PC-B"},
        }
        committed = await self.client.post(
            "/vdi-import-commit",
            json={
                "ticket_id": ticket,
                "preview_token": token,
                "filename": "clients.zip",
                "import_spec": spec,
            },
        )
        self.assertEqual(committed.status_code, 201)
        root = Path(self.root) / ticket / "vdi" / "客户端日志"
        self.assertEqual((root / "windows_192.0.2.1/logs/pc-a/vdi-Logs/ecagent.log").read_text(), "a")
        self.assertEqual((root / "windows_192.0.2.2/logs/pc-b/vdi-Logs/ecagent.log").read_text(), "b")
        self.assertEqual(committed.json()["vdi"]["sourceName"], "clients.zip")
        self.assertFalse((Path(self.root) / ".tmp/.vdi-upload" / f"{ticket}-{token}.preview").exists())
        replay = await self.client.post(
            "/vdi-import-commit",
            json={
                "ticket_id": ticket,
                "preview_token": token,
                "import_spec": spec,
            },
        )
        self.assertEqual(replay.status_code, 400)

    async def test_vdi_import_multiple_archives_same_and_different_components(self) -> None:
        ticket = "Q2026010100025"
        cases = [
            (
                "client-a.zip",
                "client",
                "windows",
                "vdi-Logs/a.log",
                "192.0.2.1",
                "客户端日志/windows_192.0.2.1/export/vdi-Logs/a.log",
            ),
            (
                "client-b.zip",
                "client",
                "windows",
                "vdi-Logs/b.log",
                "192.0.2.2",
                "客户端日志/windows_192.0.2.2/export/vdi-Logs/b.log",
            ),
            (
                "vdc.zip",
                "vdc",
                None,
                "sf/log/taskd/c.log",
                "192.0.2.3",
                "VDC日志/vdc_192.0.2.3/export/sf/log/taskd/c.log",
            ),
        ]
        for name, component, os_type, source_path, ip, destination in cases:
            buffer = io.BytesIO()
            with zipfile.ZipFile(buffer, "w") as package:
                package.writestr(f"export/{source_path}", name)
            spec = {"component": component, "os": os_type}
            preview = await self.client.post(
                "/vdi-upload",
                params={"ticket_id": ticket, "preview": "true", "import_spec": json.dumps(spec)},
                content=buffer.getvalue(),
            )
            self.assertEqual(preview.status_code, 201, preview.text)
            spec.update({"ip": ip, "username": "u", "computer": "PC"})
            committed = await self.client.post(
                "/vdi-import-commit",
                json={
                    "ticket_id": ticket,
                    "preview_token": preview.json()["previewToken"],
                    "filename": name,
                    "import_spec": spec,
                },
            )
            self.assertEqual(committed.status_code, 201, committed.text)
            self.assertEqual(committed.json()["vdi"]["sourcePaths"][f"export/{source_path}"], destination)
            self.assertEqual((Path(self.root) / ticket / "vdi" / destination).read_text(), name)
        self.assertEqual((await self.client.get(f"/materials/{ticket}")).json()["vdi"]["batchCount"], 3)

    async def test_guest_batch_upload_keeps_multiple_vms_and_rejects_sp_payload(self) -> None:
        ticket = "Q2026010100023"
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w") as package:
            package.writestr("hci/windows_101_10.0.0.1/GuestAppDump/crash.dmp", b"dump")
            package.writestr("hci/linux_102_10.0.0.2/messages", b"guest")
        response = await self.client.post(
            "/hci-guest-upload",
            params={"ticket_id": ticket, "filename": "two-vms.zip"},
            content=buffer.getvalue(),
            headers={"content-type": "application/zip"},
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["guest"]["fileCount"], 2)
        root = Path(self.root) / ticket
        self.assertEqual((root / "hci/windows_101_10.0.0.1/GuestAppDump/crash.dmp").read_bytes(), b"dump")
        self.assertEqual((root / "hci/linux_102_10.0.0.2/messages").read_bytes(), b"guest")
        self.assertTrue((root / ".hci-guests/manifest.json").exists())
        materials = (await self.client.get(f"/materials/{ticket}")).json()
        self.assertEqual(materials["hci"]["guestBatchCount"], 1)
        rejected = io.BytesIO()
        with zipfile.ZipFile(rejected, "w") as package:
            package.writestr("hci/sp_10.0.0.3/sf/log/host.log", b"not a guest")
        response = await self.client.post(
            "/hci-guest-upload",
            params={"ticket_id": ticket},
            content=rejected.getvalue(),
        )
        self.assertEqual(response.status_code, 400)
        self.assertFalse((root / "hci/sp_10.0.0.3").exists())

    async def test_vdi_archive_upload_rejects_non_vdi_root_without_partial_ticket(self) -> None:
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w") as package:
            package.writestr("logs/vdc.log", "not-vdi")
        response = await self.client.post(
            "/vdi-upload?ticket_id=Q2026010100021",
            content=buffer.getvalue(),
            headers={"content-type": "application/zip"},
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["error"], "vdi-upload-invalid")
        self.assertFalse((Path(self.root) / "Q2026010100021").exists())

    async def test_metrics_exposes_alertable_series(self) -> None:
        """指标是给告警用的，必须有磁盘余量与维护耗时这两条。"""
        response = await self.client.get("/metrics")
        self.assertEqual(response.status_code, 200)
        self.assertIn("text/plain", response.headers["content-type"])
        body = response.text
        self.assertIn("ticket_sync_disk_free_bytes", body)
        self.assertIn("ticket_sync_active_jobs", body)
        self.assertIn("ticket_sync_analysis_lease_tickets", body)
        self.assertIn("ticket_sync_maintenance_duration_seconds", body)

    async def test_analysis_lease_requires_token_and_protects_ticket(self) -> None:
        ticket = "Q2026010100007"
        (Path(self.root) / ticket / "hci").mkdir(parents=True)
        payload = {"leaseId": "session-one", "ttlSeconds": 600}
        denied = await self.client.put(f"/materials/{ticket}/analysis-lease", json=payload)
        self.assertEqual(denied.status_code, 403)

        accepted = await self.client.put(
            f"/materials/{ticket}/analysis-lease",
            json=payload,
            headers={"x-ticket-lease-token": "test-lease-token"},
        )
        self.assertEqual(accepted.status_code, 200)
        self.assertIn(ticket, app.state.registry.store.active_analysis_tickets(time.time()))

    async def test_list_artifacts_returns_local_ticket_directory(self) -> None:
        ticket_dir = Path(self.root) / "Q2026010100001"
        ticket_dir.mkdir()
        (ticket_dir / "log_list.json").write_text("{}", encoding="utf-8")

        response = await self.client.get("/artifacts")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["items"][0]["ticketId"], "Q2026010100001")
        self.assertEqual(response.json()["items"][0]["phase"], "ready")
        self.assertTrue(response.json()["items"][0]["directoryReady"])

    async def test_invalid_ticket_id_rejected(self) -> None:
        response = await self.client.post("/jobs", json={"ticketId": "../etc/passwd"})
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["error"], "invalid-ticket-id")

    async def test_overlong_ticket_id_rejected(self) -> None:
        # 不设请求体长度上限，就是为了让超长输入同样落到 400 invalid-ticket-id，
        # 而不是混入 FastAPI 的 422。
        response = await self.client.post("/jobs", json={"ticketId": "Q" + "1" * 40})
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["error"], "invalid-ticket-id")

    async def test_unknown_job_returns_404(self) -> None:
        response = await self.client.get("/jobs/Q2026010100000")
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json()["error"], "not-found")

    async def test_create_then_conflict(self) -> None:
        with (
            patch("app.main.list_ticket_archives", _list_archives),
            patch("app.main.fetch", side_effect=_hang),
        ):
            first = await self.client.post("/jobs", json={"ticketId": "Q2026010100001"})
            self.assertEqual(first.status_code, 202)
            self.assertEqual(first.json()["phase"], "queued")

            # 让 create_task 真正开始执行，phase 才会离开 queued
            await asyncio.sleep(0)

            second = await self.client.post("/jobs", json={"ticketId": "Q2026010100001"})
            self.assertEqual(second.status_code, 409, "同一工单并发提交必须被拒")
            self.assertEqual(second.json()["error"], "job-running")

            await self.client.delete("/jobs/Q2026010100001")

    async def test_cancel_running_job(self) -> None:
        with (
            patch("app.main.list_ticket_archives", _list_archives),
            patch("app.main.fetch", side_effect=_hang),
        ):
            await self.client.post("/jobs", json={"ticketId": "Q2026010100002"})
            await asyncio.sleep(0)

            cancelled = await self.client.delete("/jobs/Q2026010100002")
            self.assertEqual(cancelled.status_code, 204)

            state = await self.client.get("/jobs/Q2026010100002")
            self.assertEqual(state.json()["phase"], "cancelled")

    async def test_cancel_unknown_returns_404(self) -> None:
        response = await self.client.delete("/jobs/Q2026010100003")
        self.assertEqual(response.status_code, 404)

    async def test_cancel_finished_job_is_idempotent(self) -> None:
        with (
            patch("app.main.list_ticket_archives", _list_archives),
            patch("app.main.fetch", side_effect=_hang),
        ):
            await self.client.post("/jobs", json={"ticketId": "Q2026010100004"})
            await asyncio.sleep(0)
            await self.client.delete("/jobs/Q2026010100004")

        # 已 cancelled 的任务再次取消应当返回 204，而不是 404 或 500
        again = await self.client.delete("/jobs/Q2026010100004")
        self.assertEqual(again.status_code, 204)

    async def test_cleanup_events_use_camel_case_contract(self) -> None:
        """清理流水的字段名必须与前端契约一致（camelCase）。

        store 返回的是 SQLite 行（snake_case）。端点若直接透出，前端读
        `row.ticketId` / `row.freeBytes` 全是 undefined，「工单」与「当时余量」
        两列会静默变空白——恰好把"谁被删了、当时盘还剩多少"这个最关键的信息
        藏起来。这条断言就是为了防止它再退化。
        """
        store = app.state.registry.store
        store.add_cleanup_event(
            "retention",
            1_700_000_000.0,
            ticket_id="Q2026010100009",
            bytes_=3 * 1024**3,
            free_bytes=500 * 1024**3,
            detail="age_days=4.52 retention_days=3",
        )

        response = await self.client.get("/cleanup-events?limit=5")
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["items"])
        event = body["items"][0]
        self.assertEqual(event["ticketId"], "Q2026010100009")
        self.assertEqual(event["freeBytes"], 500 * 1024**3)
        self.assertIsInstance(event["occurredAt"], str)
        # 不能同时保留 snake_case，否则契约含糊，前端仍可能读错
        self.assertNotIn("ticket_id", event)
        self.assertNotIn("free_bytes", event)
        self.assertNotIn("occurred_at", event)

        # 阈值同样是 camelCase，界面直接读这几个键
        thresholds = body["thresholds"]
        self.assertGreater(thresholds["evictFreeBytes"], thresholds["minFreeBytes"])

    async def test_artifacts_expose_root_and_cleaned_phase(self) -> None:
        """/artifacts 必须回传真实根目录，并把已清理工单标成 cleaned。

        前端曾硬编码 `/data/tickets`，而实际根目录是 `/sf/tickets`——路径写错
        会直接把用户引到错误位置去清理。cleaned 阶段则保证"删了"不会被误读成
        "从没同步过"。
        """
        store = app.state.registry.store
        ticket = "Q2026010100008"
        # 刻意不建目录：cleaned 表示"同步成功过、产物已被清理"，有目录就该报 ready
        store.add_tombstone(ticket, 1_700_000_000.0)

        response = await self.client.get("/artifacts")
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["root"], self.root)
        cleaned = [item for item in body["items"] if item["ticketId"] == ticket]
        self.assertTrue(cleaned, "已清理工单必须出现在列表里")
        self.assertEqual(cleaned[0]["phase"], "cleaned")

    async def test_artifacts_expose_extracted_size_and_completion_time(self) -> None:
        """任务进展列要展示"解压占用 / 完成时间"，值必须来自记账行。

        目录 mtime 会被读取和权限修复改动，拿它当完成时间会让界面显示一个
        从未发生过的同步时刻。
        """
        ticket = "Q2026010100010"
        (Path(self.root) / ticket / "hci").mkdir(parents=True)
        completed = time.time() - 3600
        app.state.registry.store.upsert_artifact(ticket, 123456, 7, True, completed, completed)

        items = (await self.client.get("/artifacts")).json()["items"]
        item = next(row for row in items if row["ticketId"] == ticket)
        self.assertEqual(item["extractedBytes"], 123456)
        self.assertIsInstance(item["completedAt"], str)
        self.assertNotEqual(item["completedAt"], item["directoryUpdatedAt"])

    async def test_manual_delete_writes_tombstone_and_stops_auto_sync(self) -> None:
        ticket = "Q2026010100011"
        ticket_dir = Path(self.root) / ticket
        ticket_dir.mkdir()
        (ticket_dir / "log_list.json").write_text("{}", encoding="utf-8")
        store = app.state.registry.store
        now = time.time()
        store.upsert_artifact(ticket, 2048, 1, True, now - 60, now - 60)

        response = await self.client.delete(f"/artifacts/{ticket}")
        self.assertEqual(response.status_code, 204)
        self.assertFalse(ticket_dir.exists(), "本地副本必须真的消失")
        self.assertIsNone(store.get_artifact(ticket), "记账行必须删除，否则容量统计算少")
        tombstone = store.tombstone_map()[ticket]
        self.assertEqual(tombstone["reason"], "manual")

        events = store.list_cleanup_events(20)
        manual_events = [event for event in events if event["kind"] == "manual"]
        self.assertTrue(manual_events, "删除是唯一会无声丢数据的动作，必须留痕")
        self.assertEqual(manual_events[0]["ticket_id"], ticket)

        # 墓碑必须真的挡住自动巡检，否则"删除后不再自动同步"只是界面文案。
        archive = RemoteArchive(ticket, f"/sf/log/{ticket}/{ticket}.zip", 10, now)
        self.assertIsNone(await app.state.registry.create_auto(archive))

    async def test_manual_delete_404_and_invalid_id(self) -> None:
        missing = await self.client.delete("/artifacts/Q2026010100012")
        self.assertEqual(missing.status_code, 404)
        self.assertEqual(missing.json()["error"], "not-found")

        invalid = await self.client.delete("/artifacts/not-a-ticket")
        self.assertEqual(invalid.status_code, 400)
        self.assertEqual(invalid.json()["error"], "invalid-ticket-id")

    async def test_pause_gate_blocks_new_jobs_but_not_running_ones(self) -> None:
        """升级闸门的硬约束：只挡新入队，在跑任务必须原样继续。"""
        ticket = "Q2026010100020"
        with (
            patch("app.main.list_ticket_archives", _list_archives),
            patch("app.main.fetch", side_effect=_hang),
        ):
            first = await self.client.post("/jobs", json={"ticketId": ticket})
            self.assertEqual(first.status_code, 202)
            await asyncio.sleep(0)

            paused = await self.client.post("/maintenance/pause")
            self.assertEqual(paused.status_code, 204)
            health = (await self.client.get("/health")).json()
            self.assertTrue(health["paused"])
            self.assertEqual(health["activeJobs"], 1, "闸门不得取消在跑任务")

            # 在跑任务仍然可查、可取消
            state = await self.client.get(f"/jobs/{ticket}")
            self.assertEqual(state.status_code, 200)
            self.assertNotEqual(state.json()["phase"], "cancelled")

            rejected = await self.client.post("/jobs", json={"ticketId": "Q2026010100021"})
            self.assertEqual(rejected.status_code, 503)
            self.assertEqual(rejected.json()["error"], "service-paused")

            archive = RemoteArchive(ticket, f"/sf/log/{ticket}/{ticket}.zip", 1, time.time())
            self.assertIsNone(await app.state.registry.create_auto(archive))

            resumed = await self.client.post("/maintenance/resume")
            self.assertEqual(resumed.status_code, 204)
            self.assertFalse((await self.client.get("/health")).json()["paused"])
            await self.client.delete(f"/jobs/{ticket}")

    async def test_manual_sync_still_allowed_after_manual_delete(self) -> None:
        """墓碑只挡自动巡检；"除非手动同步"这条路必须仍然通。"""
        ticket = "Q2026010100013"
        (Path(self.root) / ticket).mkdir()
        app.state.registry.store.add_tombstone(ticket, time.time(), "manual")

        with (
            patch("app.main.list_ticket_archives", _list_archives),
            patch("app.main.fetch", side_effect=_hang),
        ):
            accepted = await self.client.post("/jobs", json={"ticketId": ticket})
            self.assertEqual(accepted.status_code, 202)
            await asyncio.sleep(0)
            await self.client.delete(f"/jobs/{ticket}")


if __name__ == "__main__":
    unittest.main()
