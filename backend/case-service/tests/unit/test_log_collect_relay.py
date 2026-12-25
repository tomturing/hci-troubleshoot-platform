"""5888 代传：协议客户端与状态抢占的行为测试。

主流程 `_run`（20 GiB 分片循环 + 归档轮询）依赖真实 5888 与 PostgreSQL，
由集成环境验证；这里锁定协议契约与最容易写错的边界。
"""

import asyncio
from contextlib import suppress
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import uuid4

import httpx
import pytest
from app.services.log_collect_relay_service import (
    ArchiveAlreadyExistsError,
    LogCollectRelayService,
    RelayDrainingError,
    SangforRelayClient,
    SangforRelayError,
    begin_drain,
    drain_requested,
    reset_drain,
)
from app.services.p1_ticket import P1TicketService

CHUNK = 8


def make_client(handler) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.MockTransport(handler), base_url="http://relay")


class _FakeResult:
    def __init__(self, rowcount: int = 0, scalar=None, rows: list | None = None):
        self.rowcount = rowcount
        self._scalar = scalar
        self._rows = rows or []

    def scalar_one_or_none(self):
        return self._scalar

    def all(self):
        return self._rows


class _FakeSession:
    def __init__(self, result: _FakeResult):
        self.result = result

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    async def execute(self, statement):
        return self.result

    async def commit(self):
        return None


def make_factory(result: _FakeResult):
    return lambda: _FakeSession(result)


@pytest.fixture
def storage(tmp_path):
    from app.services.log_collect_storage import LocalLogCollectStorage

    return LocalLogCollectStorage(str(tmp_path / "lc"))


@pytest.fixture(autouse=True)
def _clean_drain_flag():
    """drain 是进程级信号：每个用例前后都必须复位，否则会把后续用例全带成"退出中"。"""

    reset_drain()
    yield
    reset_drain()


# ── 协议客户端 ──────────────────────────────────────────────────────────────


async def test_init_upload_returns_id_and_chunk_size():
    async def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/init_upload"
        return httpx.Response(200, json={"upload_id": "u-1", "chunk_size": CHUNK})

    client = SangforRelayClient("http://relay/")
    async with make_client(handler) as http:
        upload_id, chunk_size = await client.init_upload(http, "Q1.zip", 20)

    assert upload_id == "u-1"
    assert chunk_size == CHUNK


async def test_init_upload_rejects_invalid_payload():
    async def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"upload_id": "", "chunk_size": 0})

    client = SangforRelayClient("http://relay")
    async with make_client(handler) as http:
        with pytest.raises(SangforRelayError):
            await client.init_upload(http, "Q1.zip", 20)


async def test_upload_chunk_returns_status():
    captured = {}

    async def handler(request: httpx.Request) -> httpx.Response:
        captured["path"] = request.url.path
        captured["ctype"] = request.headers.get("content-type", "")
        return httpx.Response(200, json={"status": "complete"})

    client = SangforRelayClient("http://relay")
    async with make_client(handler) as http:
        status = await client.upload_chunk(
            http,
            upload_id="u-1",
            chunk_index=0,
            chunk_total=1,
            filename="Q1.zip",
            payload=b"abcdefgh",
        )

    assert status == "complete"
    assert captured["path"] == "/upload_chunk"
    assert captured["ctype"].startswith("multipart/form-data")


async def test_upload_status_returns_none_on_404():
    async def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(404, json={"error": "Invalid or expired upload ID"})

    client = SangforRelayClient("http://relay")
    async with make_client(handler) as http:
        assert await client.upload_status(http, "u-1") is None


async def test_upload_status_returns_progress():
    async def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/upload_status/u-1"
        return httpx.Response(200, json={"uploaded_size": 8, "file_size": 20, "progress": 40.0})

    client = SangforRelayClient("http://relay")
    async with make_client(handler) as http:
        payload = await client.upload_status(http, "u-1")

    assert payload is not None
    assert payload["progress"] == 40.0


# ── 抢占与快照 ──────────────────────────────────────────────────────────────


async def test_trigger_claims_when_not_running(storage):
    service = LogCollectRelayService(make_factory(_FakeResult(rowcount=1)), storage, SangforRelayClient("http://relay"))
    assert await service.trigger(uuid4()) is True


async def test_trigger_returns_false_when_already_running(storage):
    service = LogCollectRelayService(make_factory(_FakeResult(rowcount=0)), storage, SangforRelayClient("http://relay"))
    assert await service.trigger(uuid4()) is False


async def test_snapshot_maps_relay_fields(storage):
    task = SimpleNamespace(
        task_id=uuid4(),
        relay_status="running",
        relay_upload_id="u-1",
        relay_chunk_size=CHUNK,
        relay_chunk_index=3,
        relay_chunk_total=10,
        relay_restarts=1,
        relay_attempt=2,
        relay_last_error="5888 返回 503",
        relay_last_error_at=None,
        relay_updated_at=None,
        archive_path="Q1/t.zip",
    )
    service = LogCollectRelayService(
        make_factory(_FakeResult(scalar=task)), storage, SangforRelayClient("http://relay")
    )
    snapshot = await service.snapshot(task.task_id)

    assert snapshot is not None
    assert snapshot["relay_status"] == "running"
    assert snapshot["relay_chunk_index"] == 3
    assert snapshot["relay_restarts"] == 1
    # 单片超时期间 chunk_index 不动，只有这两项能说明"进程还活着、上一轮为什么失败"。
    assert snapshot["relay_attempt"] == 2
    assert snapshot["relay_last_error"] == "5888 返回 503"


# ── 分片读取边界 ────────────────────────────────────────────────────────────


def test_read_chunk_handles_last_partial_chunk(tmp_path):
    path = tmp_path / "a.zip"
    path.write_bytes(b"0123456789abcdefghij")  # 20 字节

    assert LogCollectRelayService._read_chunk(path, 0, CHUNK, 20) == b"01234567"
    assert LogCollectRelayService._read_chunk(path, 1, CHUNK, 20) == b"89abcdef"
    assert LogCollectRelayService._read_chunk(path, 2, CHUNK, 20) == b"ghij"
    # 越界返回空，调用方据此报错而不是发送空分片
    assert LogCollectRelayService._read_chunk(path, 3, CHUNK, 20) == b""


# ── 失败收尾 ────────────────────────────────────────────────────────────────


async def test_run_marks_failed_when_archive_missing(storage):
    task = SimpleNamespace(
        task_id=uuid4(),
        case_id="Q1",
        archive_path="Q1/t.zip",
        relay_upload_id=None,
        relay_chunk_size=None,
        relay_chunk_total=None,
        relay_chunk_index=None,
        relay_restarts=0,
    )
    finished = {}

    service = LogCollectRelayService(
        make_factory(_FakeResult(scalar=task)), storage, SangforRelayClient("http://relay")
    )
    service._finish = AsyncMock(
        side_effect=lambda task_id, status, error=None, error_code="LC-TRANSFER-003", archive_confirmation=None: (
            finished.update(status=status, error=error, error_code=error_code)
        )
    )

    with pytest.raises(SangforRelayError):
        await service.run(task.task_id)

    assert finished["status"] == "failed"
    assert "平台副本不存在" in finished["error"]
    # 错误码必须保留 SangforRelayError 自己的分类，不得被统一改写成 003
    assert finished["error_code"] == "LC-TRANSFER-001"


# ── 归档文件名契约（5888 只接受 <工单号>.zip）────────────────────────────────
#
# 回归护栏：曾用平台内部 task_id（UUID）当 filename，5888 返回 400
# Invalid filename，导致 P2 段③ 必然失败却只在"代传失败"层面暴露。
# 因此断言必须落在**服务层实际发出的请求体**上，而不是客户端的入参。


def _patch_http_transport(monkeypatch, handler):
    """把 relay 服务内部 new 出来的 httpx.AsyncClient 换成 MockTransport。"""

    real_client = httpx.AsyncClient

    def factory(*args, **kwargs):
        return real_client(transport=httpx.MockTransport(handler), base_url="http://relay")

    monkeypatch.setattr(httpx, "AsyncClient", factory)


def _make_task(storage, case_id: str, payload: bytes = b"01234567"):
    task_id = uuid4()
    path = storage.object_path(case_id, str(task_id))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(payload)
    task = SimpleNamespace(
        task_id=task_id,
        case_id=case_id,
        archive_path=f"{case_id}/{task_id}.zip",
        relay_upload_id=None,
        relay_chunk_size=None,
        relay_chunk_total=None,
        relay_chunk_index=None,
        relay_restarts=0,
    )
    return task, path


async def test_run_uses_ticket_number_as_archive_filename(storage, monkeypatch):
    case_id = "Q2026102700001"
    task, _ = _make_task(storage, case_id, b"01234567")
    captured = {}

    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/init_upload":
            captured["init_body"] = request.content
            return httpx.Response(200, json={"upload_id": "u-1", "chunk_size": CHUNK})
        if request.url.path == "/upload_chunk":
            captured["chunk_body"] = request.content
            return httpx.Response(200, json={"status": "complete"})
        if request.url.path.startswith("/upload_status/"):
            # 404 = 会话已被服务端删除 = 归档完成，_await_archive 立即返回
            return httpx.Response(404, json={"error": "Invalid or expired upload ID"})
        return httpx.Response(500)

    _patch_http_transport(monkeypatch, handler)
    service = LogCollectRelayService(
        make_factory(_FakeResult(scalar=task)), storage, SangforRelayClient("http://relay")
    )
    finished = {}
    service._finish = AsyncMock(
        side_effect=lambda task_id, status, error=None, archive_confirmation=None: finished.update(
            status=status, error=error
        )
    )

    await service.run(task.task_id)

    assert finished["status"] == "success"
    assert case_id.encode() + b".zip" in captured["init_body"]
    # 关键否定断言：平台内部 UUID 文件名绝不能再出现
    assert str(task.task_id).encode() not in captured["init_body"]
    assert case_id.encode() + b".zip" in captured["chunk_body"]


async def test_await_archive_fails_fast_when_server_reports_failed(storage):
    """5888 合片失败会把 status=failed + error 写回会话。

    这条锁的是"不要干等"：过去平台只能等到 archive_timeout（默认 1800s）才失败，
    期间界面一直是 running，用户无法判断到底发生了什么。
    """
    task, _ = _make_task(storage, "Q2026102700001")
    service = LogCollectRelayService(
        make_factory(_FakeResult(scalar=task)),
        storage,
        SangforRelayClient("http://relay"),
        poll_interval=0.01,
        archive_timeout=30.0,
    )

    async def fake_status(_client, _upload_id):
        return {"status": "failed", "error": "合片大小不符: 声明 999 字节，实际 10 字节"}

    service.client.upload_status = fake_status  # type: ignore[method-assign]

    with pytest.raises(SangforRelayError) as excinfo:
        await service._await_archive(None, "u-1")

    assert "合片大小不符" in str(excinfo.value)
    assert excinfo.value.code == "LC-TRANSFER-003"


async def test_await_archive_verifies_server_digest(storage):
    """done + 摘要一致 → 正常返回（这是链尾唯一的内容级校验锚点）。"""
    task, _ = _make_task(storage, "Q2026102700010")
    service = LogCollectRelayService(
        make_factory(_FakeResult(scalar=task)),
        storage,
        SangforRelayClient("http://relay"),
        poll_interval=0.01,
        archive_timeout=30.0,
    )

    async def fake_status(_client, _upload_id):
        return {"status": "done", "digest": {"sha256": "abc123", "md5": "m", "size": 8}}

    service.client.upload_status = fake_status  # type: ignore[method-assign]

    await service._await_archive(None, "u-1", "ABC123")  # 大小写不敏感


async def test_await_archive_rejects_digest_mismatch(storage):
    """服务端落盘内容与平台副本不一致 → 必须失败，且不能被当成 transient 混过去。"""
    task, _ = _make_task(storage, "Q2026102700011")
    service = LogCollectRelayService(
        make_factory(_FakeResult(scalar=task)),
        storage,
        SangforRelayClient("http://relay"),
        poll_interval=0.01,
        archive_timeout=30.0,
    )

    async def fake_status(_client, _upload_id):
        return {"status": "done", "digest": {"sha256": "deadbeef"}}

    service.client.upload_status = fake_status  # type: ignore[method-assign]

    with pytest.raises(SangforRelayError) as excinfo:
        await service._await_archive(None, "u-1", "abc123")

    assert excinfo.value.code == "LC-TRANSFER-002"
    assert "摘要" in str(excinfo.value)


async def test_await_archive_accepts_done_without_digest(storage):
    """服务端没回报摘要时不能判失败（老版本兼容），但也不能假装校验过。"""
    task, _ = _make_task(storage, "Q2026102700012")
    service = LogCollectRelayService(
        make_factory(_FakeResult(scalar=task)),
        storage,
        SangforRelayClient("http://relay"),
        poll_interval=0.01,
        archive_timeout=30.0,
    )

    async def fake_status(_client, _upload_id):
        return {"status": "done"}

    service.client.upload_status = fake_status  # type: ignore[method-assign]

    await service._await_archive(None, "u-1", "abc123")


async def test_client_sends_bearer_only_when_token_configured(monkeypatch):
    """5888 开启 ACLI_UPLOAD_TOKEN 后必须带 Bearer；未配置时不得多发认证头。"""
    seen: list[str] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.headers.get("authorization", ""))
        return httpx.Response(200, json={"upload_id": "u-1", "chunk_size": CHUNK})

    _patch_http_transport(monkeypatch, handler)

    async with httpx.AsyncClient() as http:
        await SangforRelayClient("http://relay", token="tok-1").init_upload(http, "Q1.zip", 8)
        await SangforRelayClient("http://relay").init_upload(http, "Q1.zip", 8)

    assert seen[0] == "Bearer tok-1"
    assert seen[1] == "", "未配置 token 时不应发送认证头（向后兼容旧 5888）"


async def test_run_reinitializes_session_when_server_reported_failed(storage, monkeypatch):
    """服务端已判失败时不能续传：失败路径会清理分片，只能重建会话重传。"""

    case_id = "Q2026102700002"
    task, _ = _make_task(storage, case_id, b"01234567")
    # 旧会话声称已传完 2 片 —— 若照旧逻辑续传，会从 index=2 开始、永远不派发合片
    task.relay_upload_id = "u-old"
    task.relay_chunk_size = CHUNK
    task.relay_chunk_total = 2
    task.relay_chunk_index = 1

    calls = {"init": 0, "chunk_body": b""}

    async def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path == "/upload_status/u-old":
            return httpx.Response(200, json={"status": "failed", "error": "合片大小不符"})
        if path.startswith("/upload_status/"):
            # 新会话归档完成后被服务端删除
            return httpx.Response(404, json={"error": "Invalid or expired upload ID"})
        if path == "/init_upload":
            calls["init"] += 1
            return httpx.Response(200, json={"upload_id": "u-new", "chunk_size": CHUNK})
        if path == "/upload_chunk":
            calls["chunk_body"] = request.content
            return httpx.Response(200, json={"status": "complete"})
        return httpx.Response(500)

    _patch_http_transport(monkeypatch, handler)
    service = LogCollectRelayService(
        make_factory(_FakeResult(scalar=task)), storage, SangforRelayClient("http://relay")
    )
    finished = {}
    service._finish = AsyncMock(
        side_effect=lambda task_id, status, error=None, archive_confirmation=None: finished.update(
            status=status, error=error
        )
    )

    await service.run(task.task_id)

    assert calls["init"] == 1, "必须重建会话，而不是沿用已失败的旧会话"
    assert b"u-new" in calls["chunk_body"]
    assert b"u-old" not in calls["chunk_body"]
    assert finished["status"] == "success"


async def test_run_rejects_non_ticket_case_id_before_upload(storage, monkeypatch):
    task, _ = _make_task(storage, "Q1", b"01234567")
    called = []

    async def handler(request: httpx.Request) -> httpx.Response:
        called.append(request.url.path)
        return httpx.Response(200, json={"upload_id": "u-1", "chunk_size": CHUNK})

    _patch_http_transport(monkeypatch, handler)
    service = LogCollectRelayService(
        make_factory(_FakeResult(scalar=task)), storage, SangforRelayClient("http://relay")
    )
    service._finish = AsyncMock()

    with pytest.raises(SangforRelayError) as excinfo:
        await service.run(task.task_id)

    assert "工单号不合法" in str(excinfo.value)
    # 契约不符时不得先发一轮注定 400 的请求
    assert called == []


# ── 交付终态的持久化口径 ────────────────────────────────────────────────────


def _values_by_name(statement) -> dict:
    """把 update 语句的 values 摊成 {列名: 值}，避免依赖 Column 对象身份。"""
    # func.now() 这类服务端表达式没有 .value，原样返回即可（用例不断言它们）
    return {column.name: (getattr(bind, "value", bind)) for column, bind in statement._values.items()}


class _RecordingSession(_FakeSession):
    """记录 update 语句，用于断言落库字段（不连库）。"""

    def __init__(self, result: _FakeResult, statements: list):
        super().__init__(result)
        self._statements = statements

    async def execute(self, statement):
        self._statements.append(statement)
        return self.result


async def test_finish_marks_delivery_status(storage):
    """代传终态必须同时收敛 delivery_status。

    只写 relay_status 的话，delivery_status 会永久停在 begin_delivery 写的 queued，
    前端据此判断"是否已交付"永远拿不到 delivered——补交付入口会一直亮着，
    用户每次打开面板都被提示"上传到平台"，而包早就归档了。
    """
    statements: list = []
    service = LogCollectRelayService(
        lambda: _RecordingSession(_FakeResult(rowcount=1), statements),
        storage,
        SangforRelayClient("http://relay"),
    )

    await service._finish(uuid4(), "success")
    values = _values_by_name(statements[-1])
    assert values["delivery_status"] == "delivered"
    assert values["relay_status"] == "success"

    statements.clear()
    await service._finish(uuid4(), "failed", error="5888 无响应")
    values = _values_by_name(statements[-1])
    assert values["delivery_status"] == "failed"
    assert values["delivery_error"] == "5888 无响应"
    assert values["error_code"] == "LC-TRANSFER-003"


async def test_finish_success_is_idempotent_after_delivered(storage):
    """成功终态必须无条件收敛：已交付任务重复 _finish 也要写 relay_status=success。"""
    statements: list = []
    service = LogCollectRelayService(
        lambda: _RecordingSession(_FakeResult(rowcount=1), statements),
        storage,
        SangforRelayClient("http://relay"),
    )

    await service._finish(uuid4(), "success")
    stmt = statements[-1]
    where = _sql(stmt).split("WHERE", 1)[1]
    assert "delivery_status" not in where, "成功收敛不得被已交付状态挡住"
    assert _values_by_name(stmt)["relay_status"] == "success"


async def test_finish_failure_cannot_rollback_delivered(storage):
    """CAS 只应挡失败回写：旧代 relay 迟到的失败不能把 delivered 改回 failed。"""
    statements: list = []
    service = LogCollectRelayService(
        lambda: _RecordingSession(_FakeResult(rowcount=1), statements),
        storage,
        SangforRelayClient("http://relay"),
    )

    await service._finish(uuid4(), "failed", error="迟到的失败回写")
    where = _sql(statements[-1]).split("WHERE", 1)[1]
    assert "delivery_status" in where and "!=" in where


async def test_claim_stale_allows_delivered_but_unsettled(storage):
    """已交付只代表「产物到了平台」，代传没成功必须仍可被接管续传。

    2026-11-23 Q2026112300730：P2 任务在平台对象落库那一刻就是 delivered，
    旧条件 `delivery_status != 'delivered'` 对所有 P2 任务恒假，优雅退出交还的
    pending 永远不会被重新接管，785 片只传了 168 片却无人补传，5888 上连工单
    目录都不存在。判据只能是 relay 自身的终态。
    """
    sink: list = []
    service = _lease_service(storage, _FakeResult(rows=[]), sink, stale_after=60)

    await service.claim_stale()
    sql = _sql(sink[0])
    assert "delivery_status" not in sql
    assert "relay_status" in sql


async def test_settle_delivered_relays_requires_verification(storage):
    """存量订正只能认链尾核验：没有 archive_confirmation.verified 不得写 success。

    否则滚动发布时新 Pod 会把「正在代传」的 delivered+running 判成完成——
    这正是 Q2026112300730 平台显示已交付、5888 上却没有包的直接原因。
    """
    statements: list = []
    service = LogCollectRelayService(
        lambda: _RecordingSession(_FakeResult(rowcount=2), statements),
        storage,
        SangforRelayClient("http://relay"),
    )

    assert await service.settle_delivered_relays() == 2
    values = _values_by_name(statements[-1])
    assert values["relay_status"] == "success"
    assert values["status"] == "completed"
    where = _sql(statements[-1]).split("WHERE", 1)[1]
    assert "delivery_status" in where
    # JSONB 路径的两个键是绑定参数，必须查参数值而不是 SQL 字面量
    params = [str(value) for value in statements[-1].compile().params.values()]
    assert "archive_confirmation" in params
    assert "verified" in params
    assert "true" in params


async def test_finish_preserves_original_error_code(storage):
    """失败终态必须保留异常自身的错误码。

    Q2026101500828 现场：relay 因"平台尚无制品"（LC-TRANSFER-001）失败，
    但 run() 把所有异常统一写成 LC-TRANSFER-003，前端只见"归档失败"，
    排障者无法区分"没制品"与"传输失败"——这正是死锁缺陷被掩盖 11 次的原因。
    """
    statements: list = []
    service = LogCollectRelayService(
        lambda: _RecordingSession(_FakeResult(rowcount=1), statements),
        storage,
        SangforRelayClient("http://relay"),
    )

    await service._finish(uuid4(), "failed", error="平台尚无制品，无法代传", error_code="LC-TRANSFER-001")
    values = _values_by_name(statements[-1])
    assert values["error_code"] == "LC-TRANSFER-001"
    assert values["error_message"] == "平台尚无制品，无法代传"
    assert values["delivery_status"] == "failed"


async def test_run_keeps_sangfor_relay_error_code(storage):
    """run() 捕获 SangforRelayError 时必须透传其 code，不做统一改写。"""
    statements: list = []
    service = LogCollectRelayService(
        lambda: _RecordingSession(_FakeResult(rowcount=1), statements),
        storage,
        SangforRelayClient("http://relay"),
    )

    async def boom(_task_id):
        raise SangforRelayError("平台尚无制品，无法代传", "LC-TRANSFER-001")

    service._run = boom  # type: ignore[method-assign]
    with pytest.raises(SangforRelayError):
        await service.run(uuid4())

    values = _values_by_name(statements[-1])
    assert values["relay_status"] == "failed"
    assert values["error_code"] == "LC-TRANSFER-001"


async def test_run_retries_transient_then_succeeds(storage):
    """瞬时错误（5888 临时不可达）自动重试，最终成功不应写 failed 终态。"""
    task, _ = _make_task(storage, "Q1", b"01234567")
    calls = {"n": 0}

    async def flaky_run(_tid):
        calls["n"] += 1
        if calls["n"] == 1:
            raise SangforRelayError("5888 无响应", "LC-TRANSFER-003")
        return None

    finished = {}
    service = LogCollectRelayService(
        make_factory(_FakeResult(scalar=task)),
        storage,
        SangforRelayClient("http://relay"),
        max_attempts=2,
        retry_base_delay=0.0,
    )
    service._run = flaky_run  # type: ignore[method-assign]
    service._finish = AsyncMock(
        side_effect=lambda task_id, status, error=None, error_code="LC-TRANSFER-003", archive_confirmation=None: (
            finished.update(status=status, error=error, error_code=error_code)
        )
    )
    await service.run(task.task_id)
    assert calls["n"] == 2
    assert finished == {}, "成功路径不应调用 _finish 写终态"


async def test_run_records_attempt_and_last_error_per_round(storage):
    """每轮开始落 attempt、失败时落 last_error：这是"卡住 vs 在传"的唯一区分依据。"""
    task, _ = _make_task(storage, "Q1", b"01234567")
    calls = {"n": 0}

    async def flaky_run(_tid):
        calls["n"] += 1
        if calls["n"] == 1:
            raise SangforRelayError("5888 超时", "LC-TRANSFER-003")

    saved: list[dict] = []

    async def fake_save(_task_id, **values):
        saved.append(values)

    service = LogCollectRelayService(
        make_factory(_FakeResult(scalar=task)),
        storage,
        SangforRelayClient("http://relay"),
        max_attempts=2,
        retry_base_delay=0.0,
    )
    service._run = flaky_run  # type: ignore[method-assign]
    service._save = fake_save  # type: ignore[method-assign]
    service._finish = AsyncMock()
    await service.run(task.task_id)

    assert {"attempt": 1} in saved
    assert {"attempt": 2} in saved, "第二轮也要落库，否则界面永远显示第 1 次"
    assert any("5888 超时" in str(v.get("last_error", "")) for v in saved), "失败原因必须落库"


async def test_run_transient_exhausted_marks_failed(storage):
    """瞬时错误重试耗尽后落 failed，且保留原始错误码。"""
    task, _ = _make_task(storage, "Q1", b"01234567")
    finished = {}
    service = LogCollectRelayService(
        make_factory(_FakeResult(scalar=task)),
        storage,
        SangforRelayClient("http://relay"),
        max_attempts=2,
        retry_base_delay=0.0,
    )
    service._run = AsyncMock(side_effect=SangforRelayError("5888 无响应", "LC-TRANSFER-003"))
    service._finish = AsyncMock(
        side_effect=lambda task_id, status, error=None, error_code="LC-TRANSFER-003", archive_confirmation=None: (
            finished.update(status=status, error=error, error_code=error_code)
        )
    )
    with pytest.raises(SangforRelayError):
        await service.run(task.task_id)
    assert finished["status"] == "failed"
    assert finished["error_code"] == "LC-TRANSFER-003"


async def test_run_permanent_error_not_retried(storage):
    """永久错误（无制品 LC-TRANSFER-001）立即落 failed，不进入重试。"""
    task, _ = _make_task(storage, "Q1", b"01234567")
    finished = {}
    service = LogCollectRelayService(
        make_factory(_FakeResult(scalar=task)),
        storage,
        SangforRelayClient("http://relay"),
        max_attempts=3,
        retry_base_delay=1.0,
    )
    service._run = AsyncMock(side_effect=SangforRelayError("平台尚无制品，无法代传", "LC-TRANSFER-001"))
    service._finish = AsyncMock(
        side_effect=lambda task_id, status, error=None, error_code="LC-TRANSFER-003", archive_confirmation=None: (
            finished.update(status=status, error=error, error_code=error_code)
        )
    )
    with pytest.raises(SangforRelayError):
        await service.run(task.task_id)
    assert finished["status"] == "failed"
    assert finished["error_code"] == "LC-TRANSFER-001"


# ── 出站前自证：平台副本必须与落库的制品一致 ────────────────────────────────


async def test_run_rejects_object_digest_mismatch_before_upload(storage, monkeypatch):
    """摘要不一致必须 fail-fast：5888 不回摘要，出站前是最后的拦截点。"""

    case_id = "Q2026102700002"
    task, _ = _make_task(storage, case_id, b"01234567")
    task.object_size = 8
    task.object_sha256 = "0" * 64  # 与真实内容不符
    called: list[str] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        called.append(request.url.path)
        return httpx.Response(200, json={"upload_id": "u-1", "chunk_size": CHUNK})

    _patch_http_transport(monkeypatch, handler)
    service = LogCollectRelayService(
        make_factory(_FakeResult(scalar=task)), storage, SangforRelayClient("http://relay")
    )
    service._finish = AsyncMock()

    with pytest.raises(SangforRelayError) as excinfo:
        await service.run(task.task_id)

    assert excinfo.value.code == "LC-TRANSFER-002"
    assert "摘要与落库不一致" in str(excinfo.value)
    # 关键否定断言：不一致时一个字节都不该发给 5888
    assert called == []


async def test_run_rejects_object_size_mismatch_before_upload(storage, monkeypatch):
    case_id = "Q2026102700003"
    task, _ = _make_task(storage, case_id, b"01234567")
    task.object_size = 999  # 与磁盘实际大小不符
    called: list[str] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        called.append(request.url.path)
        return httpx.Response(200, json={"upload_id": "u-1", "chunk_size": CHUNK})

    _patch_http_transport(monkeypatch, handler)
    service = LogCollectRelayService(
        make_factory(_FakeResult(scalar=task)), storage, SangforRelayClient("http://relay")
    )
    service._finish = AsyncMock()

    with pytest.raises(SangforRelayError) as excinfo:
        await service.run(task.task_id)

    assert excinfo.value.code == "LC-TRANSFER-002"
    assert "大小与落库不一致" in str(excinfo.value)
    assert called == []


# ── 租约：发布/重启后的可接管性 ────────────────────────────────────────────────
#
# 发布、OOM、SIGKILL 都会在 relay_status=running 时直接杀掉进程，没有任何人
# 会写终态。这些用例锁住三条不可回退的约束：
#   1. 租约过期的 running 必须能被普通 trigger 抢占（不依赖人工 force）；
#   2. 业务长阻塞期间必须持续续租，不能被误判为死进程；
#   3. 心跳/交还必须只作用于 running，不能复活终态或写坏 pending。


def _sql(statement) -> str:
    from sqlalchemy.dialects import postgresql

    return str(statement.compile(dialect=postgresql.dialect()))


def _set_clause(statement) -> str:
    """取 UPDATE 的 SET 段，用于断言「只改了什么」。"""

    sql = _sql(statement)
    return sql.split("SET", 1)[1].split("WHERE", 1)[0]


class _RecordingSession(_FakeSession):
    """记录执行过的语句：租约条件必须写进 SQL，而不是只被 Python 分支挡住。"""

    def __init__(self, result, sink: list):
        super().__init__(result)
        self._sink = sink

    async def execute(self, statement):
        self._sink.append(statement)
        return await super().execute(statement)


class _ScriptedSession(_FakeSession):
    """按调用顺序返回预设结果：select 给 rows，后续 update 给 rowcount。

    ``state`` 必须由调用方共享：服务每次 execute 都会新建 session，
    若脚本游标跟着 session 走，``trigger`` 会拿到 select 的结果而不是 update 的 rowcount。
    """

    def __init__(self, script: list, state: dict | None = None):
        self._script = script
        self._state = state if state is not None else {"index": 0}

    async def execute(self, statement):
        index = self._state["index"]
        result = self._script[min(index, len(self._script) - 1)]
        self._state["index"] = index + 1
        return result

    @property
    def _index(self) -> int:
        return self._state["index"]


def _lease_service(storage, result, sink: list, **kwargs):
    return LogCollectRelayService(
        lambda: _RecordingSession(result, sink), storage, SangforRelayClient("http://relay"), **kwargs
    )


async def test_trigger_claims_expired_running_lease(storage):
    sink: list = []
    service = _lease_service(storage, _FakeResult(rowcount=1), sink, stale_after=60)

    assert await service.trigger(uuid4()) is True

    sql = _sql(sink[0])
    # 非 force 也必须允许「running 但租约过期」被抢：这是发布后唯一的自动恢复入口
    assert "relay_updated_at <" in sql
    assert "relay_status =" in sql
    assert "relay_status IN" in sql


async def test_trigger_force_does_not_require_expired_lease(storage):
    sink: list = []
    service = _lease_service(storage, _FakeResult(rowcount=1), sink, stale_after=60)

    await service.trigger(uuid4(), force=True)

    sql = _sql(sink[0])
    # force 是「人已经判断它死了」，不该再被租约时间挡住
    assert "relay_updated_at <" not in sql
    assert "relay_status =" in sql


async def test_trigger_does_not_claim_fresh_lease(storage):
    """反向用例：两个实例同时跑同一任务会造成 20 GiB 双传。"""

    sink: list = []
    service = _lease_service(storage, _FakeResult(rowcount=0), sink, stale_after=60)

    assert await service.trigger(uuid4()) is False


def test_lease_expired_only_for_running(storage):
    service = LogCollectRelayService(
        make_factory(_FakeResult()), storage, SangforRelayClient("http://relay"), stale_after=60
    )
    now = datetime.now(UTC)

    assert service.lease_expired("running", None) is True
    assert service.lease_expired("running", now - timedelta(seconds=61)) is True
    assert service.lease_expired("running", now) is False
    # 终态与未开始永远不算过期，避免 reconcile 把已经交付成功的任务再拉起来
    assert service.lease_expired("success", now - timedelta(hours=5)) is False
    assert service.lease_expired("pending", None) is False


def test_lease_expired_accepts_naive_datetime(storage):
    """PG 驱动可能回 naive datetime：不能因此把租约判成永久有效。"""

    service = LogCollectRelayService(
        make_factory(_FakeResult()), storage, SangforRelayClient("http://relay"), stale_after=60
    )
    naive = (datetime.now(UTC) - timedelta(seconds=61)).replace(tzinfo=None)

    assert service.lease_expired("running", naive) is True


async def test_heartbeat_only_refreshes_timestamp(storage):
    sink: list = []
    service = _lease_service(storage, _FakeResult(rowcount=0), sink, stale_after=60)

    assert await service.heartbeat(uuid4()) is False

    set_clause = _set_clause(sink[0])
    assert "relay_updated_at" in set_clause
    # 关键否定断言：心跳写 relay_status 会把 pending/failed 复活成 running
    assert "relay_status" not in set_clause
    # 只给仍在 running 的任务续租
    assert "relay_status =" in _sql(sink[0]).split("WHERE", 1)[1]


async def test_heartbeat_loop_exits_when_lease_lost(storage):
    sink: list = []
    service = _lease_service(storage, _FakeResult(rowcount=0), sink, stale_after=1.0, heartbeat_interval=0.01)

    loop = asyncio.create_task(service._heartbeat_loop(uuid4()))
    await asyncio.sleep(0.05)

    # 状态已被终态/别的实例接管时必须停止续租，不能替别人把租约续下去
    assert loop.done() is True


async def test_heartbeat_loop_keeps_renewing_while_owned(storage):
    sink: list = []
    service = _lease_service(storage, _FakeResult(rowcount=1), sink, stale_after=1.0, heartbeat_interval=0.01)

    loop = asyncio.create_task(service._heartbeat_loop(uuid4()))
    await asyncio.sleep(0.05)
    still_running = not loop.done()
    loop.cancel()
    with pytest.raises(asyncio.CancelledError):
        await loop

    assert still_running is True
    assert len(sink) >= 2


async def test_claim_stale_selects_pending_and_expired_with_archive(storage):
    older, fresher = uuid4(), uuid4()
    script = [
        _FakeResult(rows=[(older,), (fresher,)]),
        _FakeResult(rowcount=1),
        _FakeResult(rowcount=0),
    ]
    state = {"index": 0}
    service = LogCollectRelayService(
        lambda: _ScriptedSession(script, state),
        storage,
        SangforRelayClient("http://relay"),
        stale_after=60,
    )

    claimed = await service.claim_stale()

    # 只有真正抢到的一条算本次执行；抢输的那条由对方负责
    assert claimed == [older]


async def test_claim_stale_skips_tasks_without_artifact(storage):
    session = _ScriptedSession([_FakeResult(rows=[])])
    service = LogCollectRelayService(
        lambda: session,
        storage,
        SangforRelayClient("http://relay"),
        stale_after=60,
    )

    assert await service.claim_stale() == []
    # 反向用例：没制品的 pending 是「还没合并完」的正常中间态，不该被 trigger
    assert session._index == 1


async def test_claim_stale_sql_requires_artifact_and_stale_lease(storage):
    statements: list = []

    from sqlalchemy.dialects import postgresql

    class _OneShot(_FakeSession):
        def __init__(self):
            self.calls = 0

        async def execute(self, statement):
            self.calls += 1
            statements.append(statement)
            if self.calls == 1:
                return _FakeResult(rows=[])
            return _FakeResult(rowcount=0)

    service = LogCollectRelayService(lambda: _OneShot(), storage, SangforRelayClient("http://relay"), stale_after=60)
    await service.claim_stale()

    compiled = statements[0].compile(dialect=postgresql.dialect())
    sql = str(compiled)
    assert "archive_path IS NOT NULL" in sql
    assert "object_key IS NOT NULL" in sql
    # SQLAlchemy 2.0 把字面量 0 参数化为 %(object_size_1)s，需同时核对 SQL 与参数
    assert "object_size >" in sql
    assert 0 in list(compiled.params.values())
    assert "relay_updated_at <" in sql
    assert "relay_status =" in sql


async def test_release_hands_lease_back_as_pending(storage):
    sink: list = []
    ids = [uuid4(), uuid4()]
    service = _lease_service(storage, _FakeResult(rowcount=2), sink, stale_after=60)

    assert await service.release(ids) == 2

    from sqlalchemy.dialects import postgresql

    compiled = sink[0].compile(dialect=postgresql.dialect())
    assert compiled.params["relay_status"] == "pending"
    # 只交还仍在 running 的：已 success/failed 的不能被改回 pending
    assert "relay_status =" in _sql(sink[0]).split("WHERE", 1)[1]


async def test_release_without_targets_is_noop(storage):
    sink: list = []
    service = _lease_service(storage, _FakeResult(rowcount=0), sink, stale_after=60)

    assert await service.release([]) == 0
    assert sink == []


# ── 启动接管与退出交还：发布链路上的两个钩子 ──────────────────────────────


async def test_startup_reconcile_spawns_claimed_relays(monkeypatch):
    """启动时把上一个进程遗留的代传真的重新拉起，而不只是统计个数。"""

    from app.routes import log_collect as routes

    claimed = [uuid4(), uuid4()]
    monkeypatch.setattr(routes, "database_manager", SimpleNamespace(async_session_factory=lambda: None))
    monkeypatch.setattr(
        routes,
        "_build_relay_service",
        lambda: SimpleNamespace(
            claim_stale=AsyncMock(return_value=claimed),
            settle_delivered_relays=AsyncMock(return_value=0),
        ),
    )
    spawned: list = []
    monkeypatch.setattr(routes, "_spawn_relay", lambda _svc, task_id: spawned.append(task_id))

    await routes.reconcile_relays_on_startup()

    assert spawned == claimed


async def test_startup_reconcile_is_skipped_when_relay_disabled(monkeypatch):
    """反向用例：关闭代传功能时不能自作主张拉起任务。"""

    from app.routes import log_collect as routes

    monkeypatch.setattr(routes.settings, "LOG_COLLECT_RELAY_ENABLED", False)
    spawned: list = []
    monkeypatch.setattr(routes, "_spawn_relay", lambda _svc, task_id: spawned.append(task_id))

    await routes.reconcile_relays_on_startup()

    assert spawned == []


async def test_reconcile_loop_keeps_claiming_after_startup(monkeypatch):
    """发布交接发生在启动之后：循环必须继续接管，而不是只跑一次。

    回归背景（2026-11-04 Q2026110400024）：滚动更新时新 Pod 先起来，
    那时旧 Pod 仍持有 running（租约未过期，不会被抢）；旧 Pod 在 grace
    period 内才把 running 交还成 pending。只在 lifespan 启动 claim 一次
    会永久漏掉这个 pending —— 界面一直转圈、不报错也不重试。
    """

    from app.routes import log_collect as routes

    calls = 0

    async def fake_once() -> int:
        nonlocal calls
        calls += 1
        return 0

    monkeypatch.setattr(routes, "reconcile_relays_once", fake_once)

    task = asyncio.create_task(routes.reconcile_relays_loop(interval=0.01))
    await asyncio.sleep(0.05)
    task.cancel()
    with suppress(asyncio.CancelledError):
        await task

    assert calls >= 2, "启动之后必须继续周期接管，否则发布交还的 pending 永远没人捡"


async def test_shutdown_hands_back_running_relays(monkeypatch):
    """退出时必须在关库前把租约交还，否则任务要等租约过期才能被接管。"""

    from app.routes import log_collect as routes

    task = asyncio.create_task(asyncio.sleep(3600))
    task_id = uuid4()
    released: list = []

    class _FakeRelay:
        async def release(self, ids):
            released.append(ids)
            return len(ids)

    monkeypatch.setattr(routes, "database_manager", SimpleNamespace(async_session_factory=lambda: None))
    monkeypatch.setattr(routes, "_build_relay_service", lambda: _FakeRelay())
    routes._running_relays[task] = task_id

    # 强制等待压到毫秒：生产的 120s 是为分片边界留的，单测不需要真等
    await routes.shutdown_relays(wait_seconds=0.01)

    assert released == [[task_id]]
    assert task.cancelled() is True
    assert task_id not in routes._running_relays.values()


async def test_shutdown_lets_drained_task_finish_without_cancel(monkeypatch):
    """收到退出信号后自行收尾的任务不应被 cancel：cancel 是最后手段，不是首选。

    Q2026112300730 的 400 就是因为取消打在在途 /upload_chunk 上；修复后
    shutdown 必须先等 drain 生效，只有超时才强制取消。
    """

    from app.routes import log_collect as routes

    async def _cooperative() -> None:
        while not drain_requested():
            await asyncio.sleep(0.005)

    task = asyncio.create_task(_cooperative())
    task_id = uuid4()
    released: list = []

    class _FakeRelay:
        async def release(self, ids):
            released.append(ids)
            return len(ids)

    monkeypatch.setattr(routes, "database_manager", SimpleNamespace(async_session_factory=lambda: None))
    monkeypatch.setattr(routes, "_build_relay_service", lambda: _FakeRelay())
    routes._running_relays[task] = task_id

    await routes.shutdown_relays(wait_seconds=2.0)

    assert task.cancelled() is False
    assert task.done()
    # 任务自己已交还，shutdown 仍会兜底 release 一次（幂等，rowcount 由 SQL 条件保证）
    assert released == [[task_id]]
    assert task_id not in routes._running_relays.values()


# ── 代传并发闸门：内存峰值的唯一收敛点 ──────────────────────────────────────


async def test_relay_gate_serializes_beyond_concurrency(monkeypatch):
    """并发超过上限时必须排队，而不是把 N 个整片同时读进内存。

    回归背景（2026-11-06 Q2026110600940）：9.59 GiB / 982 片的 P2 代传在 256Mi
    配额下被 OOMKilled。单个任务只持有约 10 MiB 分片，所以峰值由「同时跑了几个」
    决定，而不是「包有多大」——不设闸门时这一点完全没有上界。
    """

    from app.routes import log_collect as routes

    monkeypatch.setattr(routes.settings, "LOG_COLLECT_RELAY_MAX_CONCURRENCY", 1)
    monkeypatch.setattr(routes, "_relay_gate", None)

    active = 0
    peak = 0

    async def _run(_task_id) -> None:
        nonlocal active, peak
        active += 1
        peak = max(peak, active)
        await asyncio.sleep(0.03)
        active -= 1

    service = SimpleNamespace(run=_run, release=AsyncMock(return_value=1))

    await asyncio.gather(*(routes._run_relay_gated(service, uuid4(), queue_timeout=5.0) for _ in range(3)))

    assert peak == 1, "闸门为 1 时不允许两个代传同时持有分片"
    assert service.release.await_count == 0


async def test_relay_gate_returns_lease_when_queue_times_out(monkeypatch):
    """排队超时必须交还租约，绝不能停在无人执行的 running。

    running 只靠心跳续租，而排队中的协程还没跑起来、自然没有心跳；等超过
    stale_after 就会被别的实例判成「执行者已死」并抢占，同一个包变成两个进程
    同时上传。交还成 pending 交给下一轮 reconcile 才是安全出口。
    """

    from app.routes import log_collect as routes

    gate = asyncio.Semaphore(1)
    await gate.acquire()  # 占满闸门，模拟「已有代传在跑」
    monkeypatch.setattr(routes, "_relay_gate", gate)

    async def _run(_task_id) -> None:
        raise AssertionError("排队超时不应执行代传")

    released: list = []

    service = SimpleNamespace(
        run=_run,
        release=AsyncMock(side_effect=lambda ids: released.extend(ids) or len(ids)),
    )
    task_id = uuid4()

    await routes._run_relay_gated(service, task_id, queue_timeout=0.05)

    assert released == [task_id], "排队超时要把租约交还，否则任务停在 running 无人执行"


async def test_relay_gate_releases_slot_on_failure(monkeypatch):
    """代传抛错也必须释放闸门，否则一次异常就永久吃掉一个并发额度。"""

    from app.routes import log_collect as routes

    monkeypatch.setattr(routes.settings, "LOG_COLLECT_RELAY_MAX_CONCURRENCY", 1)
    monkeypatch.setattr(routes, "_relay_gate", None)

    async def _boom(_task_id) -> None:
        raise RuntimeError("5888 挂了")

    service = SimpleNamespace(run=_boom, release=AsyncMock(return_value=1))

    with suppress(RuntimeError):
        await routes._run_relay_gated(service, uuid4(), queue_timeout=1.0)

    async def _ok(_task_id) -> None:
        return None

    # 闸门必须回到可用状态：额度没被吃掉，第二次不会排队超时
    await asyncio.wait_for(
        routes._run_relay_gated(
            SimpleNamespace(run=_ok, release=AsyncMock()),
            uuid4(),
            queue_timeout=1.0,
        ),
        timeout=1.0,
    )


# ── P2 链尾归档确认（5888 /archive_status）──────────────────────────────────


def _run_handler(archive_payload: dict, captured: dict):
    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/init_upload":
            return httpx.Response(200, json={"upload_id": "u-1", "chunk_size": CHUNK})
        if request.url.path == "/upload_chunk":
            return httpx.Response(200, json={"status": "complete"})
        if request.url.path.startswith("/upload_status/"):
            return httpx.Response(404, json={"error": "Invalid or expired upload ID"})
        if request.url.path == "/archive_status":
            captured["archive_query"] = dict(request.url.params)
            return httpx.Response(200, json=archive_payload)
        return httpx.Response(500)

    return handler


async def test_run_confirms_archive_before_success(storage, monkeypatch):
    case_id = "Q2026111700001"
    task, _ = _make_task(storage, case_id, b"01234567")
    task.object_size = 8
    task.created_at = datetime.now(UTC) - timedelta(minutes=2)
    captured: dict = {}

    _patch_http_transport(
        monkeypatch,
        _run_handler(
            {
                "found": True,
                "size": 8,
                "mtime": datetime.now(UTC).timestamp(),
                "stored_name": f"{case_id}.zip",
            },
            captured,
        ),
    )
    service = LogCollectRelayService(
        make_factory(_FakeResult(scalar=task)), storage, SangforRelayClient("http://relay")
    )
    finished: dict = {}
    service._finish = AsyncMock(
        side_effect=lambda task_id, status, error=None, error_code="LC-TRANSFER-003", archive_confirmation=None: (
            finished.update(status=status, confirmation=archive_confirmation)
        )
    )

    await service.run(task.task_id)

    assert finished["status"] == "success"
    assert captured["archive_query"]["filename"] == f"{case_id}.zip"
    assert finished["confirmation"]["verified"] is True
    assert finished["confirmation"]["source"] == "archive_status"
    assert finished["confirmation"]["attempts"] == 1


async def test_run_keeps_unconfirmed_delivery_queued(storage, monkeypatch):
    from app.services import log_collect_relay_service as module

    monkeypatch.setattr(module, "ARCHIVE_CONFIRM_DELAYS", (0.0, 0.0, 0.0))
    case_id = "Q2026111700002"
    task, _ = _make_task(storage, case_id, b"01234567")
    task.object_size = 8
    task.created_at = datetime.now(UTC) - timedelta(minutes=2)
    captured: dict = {}

    _patch_http_transport(
        monkeypatch,
        _run_handler({"found": False, "size": 0, "mtime": None}, captured),
    )
    service = LogCollectRelayService(
        make_factory(_FakeResult(scalar=task)), storage, SangforRelayClient("http://relay")
    )
    finished: dict = {}
    service._finish = AsyncMock(
        side_effect=lambda task_id, status, error=None, error_code="LC-TRANSFER-003", archive_confirmation=None: (
            finished.update(status=status, confirmation=archive_confirmation)
        )
    )

    await service.run(task.task_id)

    assert finished["status"] == "success"  # relay 本身成功
    assert finished["confirmation"]["verified"] is False
    assert finished["confirmation"]["reason"] == "archive_missing"
    assert finished["confirmation"]["attempts"] == 3


async def test_run_retries_stale_archive_publish_race(storage, monkeypatch):
    """链尾确认撞上"规范名还挂旧包"（stale_archive）与 archive_missing 同属发布竞态。

    5888 收完整包才切换规范名（Q2026111700614），窗口内读到旧包不重试就会把
    一次瞬态观测钉成"未核验"；size_mismatch（窗口内发布却偏小）才不重试。
    """
    from app.services import log_collect_relay_service as module

    monkeypatch.setattr(module, "ARCHIVE_CONFIRM_DELAYS", (0.0, 0.0, 0.0))
    case_id = "Q2026111700003"
    task, _ = _make_task(storage, case_id, b"01234567")
    task.object_size = 8
    task.created_at = datetime.now(UTC) - timedelta(minutes=2)
    captured: dict = {}
    old_mtime = (datetime.now(UTC) - timedelta(hours=3)).timestamp()

    _patch_http_transport(
        monkeypatch,
        _run_handler({"found": True, "size": 8, "mtime": old_mtime, "stored_name": f"{case_id}.zip"}, captured),
    )
    service = LogCollectRelayService(
        make_factory(_FakeResult(scalar=task)), storage, SangforRelayClient("http://relay")
    )
    finished: dict = {}
    service._finish = AsyncMock(
        side_effect=lambda task_id, status, error=None, error_code="LC-TRANSFER-003", archive_confirmation=None: (
            finished.update(status=status, confirmation=archive_confirmation)
        )
    )

    await service.run(task.task_id)

    assert finished["confirmation"]["verified"] is False
    assert finished["confirmation"]["reason"] == "stale_archive"
    assert finished["confirmation"]["attempts"] == 3  # 与 archive_missing 同样重试满 3 次


async def test_run_uses_sent_bytes_as_trustworthy_expectation(storage, monkeypatch):
    """链尾期望值优先用「本次代传实际发出的字节数」。

    平台自己读盘、分片发出去，字节数是它数出来的；5888 落盘件比它小只可能是截断。
    这与「archive_size 来自采集过程中的节点观测」是两类证据：后者可能量到同工单
    上一批次的残留包（Q2026112700769），前者不会。
    """
    case_id = "Q2026112700004"
    task, _ = _make_task(storage, case_id, b"01234567")
    task.archive_size = 8  # 观测值：单独使用时不可信
    task.object_size = None
    task.created_at = datetime.now(UTC) - timedelta(minutes=2)
    captured: dict = {}

    _patch_http_transport(
        monkeypatch,
        _run_handler(
            {
                "found": True,
                "size": 4,
                "mtime": datetime.now(UTC).timestamp(),
                "stored_name": f"{case_id}.zip",
            },
            captured,
        ),
    )
    service = LogCollectRelayService(
        make_factory(_FakeResult(scalar=task)), storage, SangforRelayClient("http://relay")
    )
    finished: dict = {}
    service._finish = AsyncMock(
        side_effect=lambda task_id, status, error=None, error_code="LC-TRANSFER-003", archive_confirmation=None: (
            finished.update(status=status, confirmation=archive_confirmation)
        )
    )

    await service.run(task.task_id)

    confirmation = finished["confirmation"]
    assert confirmation["expected_size"] == 8
    assert confirmation["sent_size"] == 8
    assert confirmation["expected_size_trustworthy"] is True
    # 实际发出去 8 字节、落盘只有 4：确定性截断，不再降级成"待核对"。
    assert confirmation["verified"] is False
    assert confirmation["reason"] == "size_mismatch"


async def test_confirm_archive_keeps_observed_size_untrusted(storage, monkeypatch):
    """没有 sent_size / object_size 时，archive_size 仍是不可信观测。

    这条路径覆盖「续传前进程已退出、只有前端上报的观测值」：5888 落盘件更小
    可能是残留包，不能判截断（红卡），只能写待核对。
    """

    async def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/archive_status"
        return httpx.Response(
            200,
            json={"found": True, "size": 4, "mtime": datetime.now(UTC).timestamp()},
        )

    _patch_http_transport(monkeypatch, handler)
    case_id = "Q2026112700005"
    task, _ = _make_task(storage, case_id, b"01234567")
    task.archive_size = 8
    task.created_at = datetime.now(UTC) - timedelta(minutes=2)
    service = LogCollectRelayService(make_factory(_FakeResult()), storage, SangforRelayClient("http://relay"))

    async with make_client(handler) as http:
        snapshot = await service._confirm_archive(task, http, f"{case_id}.zip")

    assert snapshot["expected_size"] == 8
    assert snapshot["expected_size_trustworthy"] is False
    assert snapshot["verified"] is False
    assert snapshot["reason"] == "archive_size_untrusted"


async def test_finish_unconfirmed_marks_queued_and_merges_detail(monkeypatch):
    from app.services import log_collect_relay_service as module

    captured: dict = {}

    class _Statement:
        def where(self, *args, **kwargs):
            return self

        def values(self, **kwargs):
            captured.update(kwargs)
            return self

    monkeypatch.setattr(module, "update", lambda model: _Statement())

    class _Session:
        def __init__(self):
            self.calls = 0

        async def __aenter__(self):
            return self

        async def __aexit__(self, *exc):
            return False

        async def execute(self, statement):
            self.calls += 1
            return _FakeResult(scalar="trace-x" if self.calls == 1 else {"baseline_report_hash": "abc"})

        async def commit(self):
            return None

    service = LogCollectRelayService(lambda: _Session(), None, SangforRelayClient("http://relay"))
    confirmation = {
        "verified": False,
        "reason": "archive_missing",
        "checked_at": "2026-11-17T03:00:00+00:00",
    }

    await service._finish(uuid4(), "success", archive_confirmation=confirmation)

    assert captured["delivery_status"] == "queued"
    assert captured["relay_status"] == "success"
    assert captured["delivery_finished_at"] is None
    assert "archive_missing" in captured["delivery_error"]
    assert captured["detail"]["baseline_report_hash"] == "abc"
    assert captured["detail"]["archive_confirmation"] == confirmation


# ── 滚动发布：在分片边界让位，不切断在途请求 ──────────────────────────────


async def test_run_drains_at_chunk_boundary_without_sending_request(storage, monkeypatch):
    """drain 命中时必须「不发请求」：切断在途分片会让 5888 返回 400。

    Q2026112300730 现场 13:34:04 的 `400 No form data in chunk upload` 就是
    进程被 SIGTERM 后 cancel 掉在途 multipart 造成的，分片 168 之后再无一片成功。
    """
    task, _ = _make_task(storage, "Q2026112300001", b"01234567")
    calls = {"chunk": 0}

    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/init_upload":
            return httpx.Response(200, json={"upload_id": "u-1", "chunk_size": CHUNK})
        if request.url.path == "/upload_chunk":
            calls["chunk"] += 1
            return httpx.Response(200, json={"status": "uploading"})
        return httpx.Response(404)

    _patch_http_transport(monkeypatch, handler)
    service = LogCollectRelayService(
        make_factory(_FakeResult(scalar=task)), storage, SangforRelayClient("http://relay")
    )

    begin_drain()
    with pytest.raises(RelayDrainingError):
        await service._run(task.task_id)

    # 关键否定断言：让位发生在发请求之前，5888 不应收到任何半截分片
    assert calls["chunk"] == 0


async def test_run_hands_lease_back_on_drain(storage):
    """drain 不是失败：交还 pending，既不写 failed 也不记 last_error。"""

    task, _ = _make_task(storage, "Q2026112300002", b"01234567")
    service = LogCollectRelayService(
        make_factory(_FakeResult(scalar=task)), storage, SangforRelayClient("http://relay")
    )
    service._run = AsyncMock(side_effect=RelayDrainingError())
    released: list = []
    service.release = AsyncMock(side_effect=lambda ids: released.extend(ids) or len(ids))
    finished = AsyncMock()
    service._finish = finished

    await service.run(task.task_id)

    assert released == [task.task_id]
    finished.assert_not_awaited()


async def test_run_skips_upload_when_server_already_done(storage, monkeypatch):
    """上次已收齐、只是没写终态：重跑不能再传分片（5888 对终态会话返回 409）。

    发布窗口里进程可能在 `_finish` 前退出，会话已 done 但 relay_status 仍是
    running/pending。修复后的 reconcile 会重新接管，此时必须直接做链尾确认。
    """
    task, _ = _make_task(storage, "Q2026112300003", b"01234567")
    task.relay_upload_id = "u-done"
    task.relay_chunk_size = CHUNK
    task.relay_chunk_total = 1
    task.relay_chunk_index = 0
    calls = {"chunk": 0}

    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.startswith("/upload_status/"):
            return httpx.Response(200, json={"status": "done"})
        if request.url.path == "/upload_chunk":
            calls["chunk"] += 1
            return httpx.Response(409, json={"error": "Upload already done"})
        return httpx.Response(500)

    _patch_http_transport(monkeypatch, handler)
    service = LogCollectRelayService(
        make_factory(_FakeResult(scalar=task)), storage, SangforRelayClient("http://relay")
    )
    service._confirm_archive = AsyncMock(return_value={"verified": True})
    finished: dict = {}
    service._finish = AsyncMock(
        side_effect=lambda task_id, status, error=None, archive_confirmation=None: finished.update(status=status)
    )

    await service.run(task.task_id)

    assert calls["chunk"] == 0
    assert finished["status"] == "success"


# ── init_upload 409 duplicate_archive：同 sha256 归档已落盘 ──────────────────


async def test_init_upload_409_duplicate_raises_structured_error():
    """5888 返回 duplicate_archive 时转成结构化异常，带 size/reason 供上层判定。"""

    async def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            409,
            json={
                "error": "duplicate_archive",
                "reason": "sha256_matched",
                "stored_name": "Q1.zip",
                "size": 20,
                "mtime": 1797228146,
            },
        )

    client = SangforRelayClient("http://relay/")
    async with make_client(handler) as http:
        with pytest.raises(ArchiveAlreadyExistsError) as exc:
            await client.init_upload(http, "Q1.zip", 20)

    assert exc.value.size == 20
    assert exc.value.reason == "sha256_matched"
    assert exc.value.stored_name == "Q1.zip"


async def test_init_upload_409_non_duplicate_still_raises_http():
    """非 duplicate_archive 的 409（如会话终态）不能被误判成归档已存在。"""

    async def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(409, json={"error": "Upload already done"})

    client = SangforRelayClient("http://relay/")
    async with make_client(handler) as http:
        with pytest.raises(httpx.HTTPStatusError):
            await client.init_upload(http, "Q1.zip", 20)


async def test_run_skips_upload_when_archive_already_present(storage, monkeypatch):
    """同 sha256 规范名已落盘：跳过分片与会话轮询，仍做链尾确认后置 success。

    对应 Q2026121400485：人工上传早于 relay 37 分钟发布同包，relay init_upload
    被 409 duplicate_archive 拒绝。修复后不能再无限重传，也不能跳过 archive_status。
    """
    case_id = "Q2026121400485"
    task, _ = _make_task(storage, case_id, b"01234567")
    calls = {"chunk": 0, "await_archive": 0, "archive_status": 0}

    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/init_upload":
            return httpx.Response(
                409,
                json={
                    "error": "duplicate_archive",
                    "reason": "sha256_matched",
                    "stored_name": f"{case_id}.zip",
                    "size": 8,
                },
            )
        if request.url.path == "/upload_chunk":
            calls["chunk"] += 1
            return httpx.Response(200, json={"status": "complete"})
        if request.url.path.startswith("/upload_status/"):
            calls["await_archive"] += 1
            return httpx.Response(404, json={"error": "expired"})
        if request.url.path == "/archive_status":
            calls["archive_status"] += 1
            return httpx.Response(
                200,
                json={"found": True, "size": 8, "mtime": int(datetime.now(UTC).timestamp())},
            )
        return httpx.Response(500)

    _patch_http_transport(monkeypatch, handler)
    service = LogCollectRelayService(
        make_factory(_FakeResult(scalar=task)), storage, SangforRelayClient("http://relay")
    )
    finished: dict = {}
    service._finish = AsyncMock(
        side_effect=lambda task_id, status, error=None, archive_confirmation=None: finished.update(
            status=status, confirmation=archive_confirmation
        )
    )

    await service.run(task.task_id)

    assert calls["chunk"] == 0, "同包已落盘不应重传分片"
    assert calls["await_archive"] == 0, "没有本次会话，不应轮询 upload_status"
    assert calls["archive_status"] >= 1, "必须走权威落盘核验"
    assert finished["status"] == "success"
    assert finished["confirmation"]["verified"] is True


async def test_run_fails_on_duplicate_with_size_mismatch(storage, monkeypatch):
    """同名但落盘体积与本次不同：不能当成交付成功，必须失败。

    对抗性边界：duplicate_archive 只证明"有同 sha256 的包"，若服务端回的 size
    与本次要发的不一致，说明响应不可信或场景异常，宁可失败也不能误判。
    """
    case_id = "Q2026121400486"
    task, _ = _make_task(storage, case_id, b"01234567")  # 本次 size=8
    finished: dict = {}

    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/init_upload":
            return httpx.Response(
                409,
                json={
                    "error": "duplicate_archive",
                    "reason": "sha256_matched",
                    "stored_name": f"{case_id}.zip",
                    "size": 999,  # 与本次 8 字节不符
                },
            )
        return httpx.Response(500)

    _patch_http_transport(monkeypatch, handler)
    service = LogCollectRelayService(
        make_factory(_FakeResult(scalar=task)), storage, SangforRelayClient("http://relay")
    )
    service._finish = AsyncMock(
        side_effect=lambda task_id, status, error=None, archive_confirmation=None, error_code=None: finished.update(
            status=status, error=error, error_code=error_code
        )
    )

    # size 不符时 _run_with_retry 落 failed 终态后仍向上抛（既有设计）。
    with pytest.raises(SangforRelayError):
        await service.run(task.task_id)

    assert finished.get("status") == "failed"
    assert "落盘=999" in (finished.get("error") or "")


# ── 代传票据 jti 与旧会话恢复 ────────────────────────────────────────────────


async def test_relay_ticket_jti_is_stable_per_task_and_distinct_across_tasks(storage):
    """跨重试签发的 P2 票据必须复用稳定 jti，否则 5888 会话一致性校验必 403。"""

    tickets = P1TicketService("0" * 64, ttl_seconds=3600)
    service = LogCollectRelayService(
        make_factory(_FakeResult(scalar=None)),
        storage,
        SangforRelayClient("http://relay"),
        ticket_service=tickets,
    )
    task = SimpleNamespace(case_id="Q2026110302177")
    task_id = uuid4()
    other_task_id = uuid4()

    first = service._issue_relay_ticket(task, task_id, "Q2026110302177.zip", "a" * 64)
    second = service._issue_relay_ticket(task, task_id, "Q2026110302177.zip", "a" * 64)
    other = service._issue_relay_ticket(task, other_task_id, "Q2026110302177.zip", "a" * 64)

    assert first and second and other
    first_claims = tickets.verify(first, filename="Q2026110302177.zip")
    second_claims = tickets.verify(second, filename="Q2026110302177.zip")
    other_claims = tickets.verify(other, filename="Q2026110302177.zip")
    assert first_claims.ticket_id == second_claims.ticket_id
    assert first_claims.ticket_id != other_claims.ticket_id
    assert first_claims.task_id == str(task_id)
    assert first_claims.channel == "p2_relay"
    assert first_claims.expected_sha256 == "a" * 64


async def test_run_recovers_from_ticket_session_mismatch_and_forces_new_session(storage, monkeypatch):
    """旧 upload_id 的 auth_jti 与现签票据不符时：丢弃旧会话并 force 新建，不能永久 403。

    覆盖 Q2026110302177：5888 严格票据模式下，旧会话绑定旧随机 jti，复用它会
    卡在 upload_status 403；新票据必须能重建会话继续上传并最终收敛 success。
    """

    case_id = "Q2026102700003"
    task, _ = _make_task(storage, case_id, b"01234567")
    task.relay_upload_id = "u-old"
    task.relay_chunk_size = CHUNK
    task.relay_chunk_total = 1
    task.relay_chunk_index = 0
    tickets = P1TicketService("0" * 64, ttl_seconds=3600)
    seen: list[tuple[str, str, bool]] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        auth = request.headers.get("authorization", "")
        body = request.content
        if path == "/upload_status/u-old":
            seen.append((path, auth, False))
            return httpx.Response(403, json={"error": "Forbidden", "reason": "ticket_session_mismatch"})
        if path == "/init_upload":
            forced = b'name="force"' in body
            seen.append((path, auth, forced))
            if not forced:
                return httpx.Response(403, json={"error": "Forbidden", "reason": "ticket_session_mismatch"})
            return httpx.Response(200, json={"upload_id": "u-new", "chunk_size": CHUNK})
        if path == "/upload_chunk":
            seen.append((path, auth, b"u-new" in body))
            return httpx.Response(200, json={"status": "complete"})
        if path == "/upload_status/u-new":
            seen.append((path, auth, False))
            return httpx.Response(404, json={"error": "Invalid or expired upload ID"})
        if path == "/archive_status":
            return httpx.Response(200, json={"found": True, "size": 8})
        return httpx.Response(500)

    _patch_http_transport(monkeypatch, handler)
    service = LogCollectRelayService(
        make_factory(_FakeResult(scalar=task)),
        storage,
        SangforRelayClient("http://relay"),
        ticket_service=tickets,
    )
    finished: dict = {}
    service._finish = AsyncMock(
        side_effect=lambda task_id, status, error=None, archive_confirmation=None, **kw: finished.update(
            status=status, error=error, archive_confirmation=archive_confirmation
        )
    )

    await service.run(task.task_id)

    assert finished["status"] == "success"
    assert finished["archive_confirmation"]["verified"] is True
    jtis = {
        tickets.verify(auth.removeprefix("Bearer "), filename=f"{case_id}.zip").ticket_id
        for _, auth, _ in seen
        if auth.startswith("Bearer p1.v1.")
    }
    assert len(jtis) == 1, "同一任务跨请求与重试必须复用稳定 jti"
    # 旧会话 403 -> 无 force init 403 -> force init 成功 -> 分片 -> 新会话状态 404
    assert seen[0][0] == "/upload_status/u-old"
    assert [forced for path, _, forced in seen if path == "/init_upload"] == [False, True]
    assert any(path == "/upload_chunk" and flag for path, _, flag in seen)


def test_ticket_session_mismatch_detection_is_narrow(storage):
    """只有明确的 ticket_session_mismatch 才触发重建，其余 403 原样上抛。"""

    import httpx as _httpx

    def make_exc(reason: str, status_code: int = 403):
        request = _httpx.Request("GET", "http://relay/upload_status/u-1")
        response = _httpx.Response(status_code, json={"error": "Forbidden", "reason": reason}, request=request)
        return _httpx.HTTPStatusError("forbidden", request=request, response=response)

    assert LogCollectRelayService._is_ticket_session_mismatch(make_exc("ticket_session_mismatch")) is True
    assert LogCollectRelayService._is_ticket_session_mismatch(make_exc("ticket_required")) is False
    assert LogCollectRelayService._is_ticket_session_mismatch(make_exc("ticket_session_mismatch", 500)) is False
