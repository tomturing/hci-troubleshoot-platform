"""交付会话复用与终态清错：代际（fencing token）的正确语义。

现场回归（Q2026120400084，2026-12-04）：
  02:54 分片 286 收到 HTTP 401，桥判「上传令牌失效」，前端提示"请重新连接 SSH"；
  而作业其实一路传到 444/444。根因是每次 /deliver 都推进一次代际，把正在上传
  那个作业的令牌当场作废——同一动作重复三次、白传 285 片 ≈ 2.28 GiB。

这里锁三条约定：
  1. 同一份包（大小 + 指纹 + 代际）重复 /deliver 必须**复用会话**，不推进代际；
  2. 包变了（大小或指纹不同）才重新签发，代际必须真正递增（fencing 不得静默失效）；
  3. 交付成功（complete 落 delivered）必须清掉上一次失败留下的 error_code/message。
"""

import hashlib
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import pytest
from app.services.log_collect_storage import LocalLogCollectStorage
from app.services.log_collect_upload_service import LogCollectUploadService

CHUNK = 8


def chunks_of(payload: bytes, block: int = 3):
    async def iterator():
        for start in range(0, len(payload), block):
            yield payload[start : start + block]

    return iterator()


@pytest.fixture
def storage(tmp_path):
    return LocalLogCollectStorage(str(tmp_path / "log-collect"))


@pytest.fixture
def repo():
    repo = MagicMock()
    repo.flush = AsyncMock()
    repo.refresh = AsyncMock()
    repo.commit = AsyncMock()
    return repo


@pytest.fixture
def service(storage, repo):
    return LogCollectUploadService(
        repo,
        storage,
        chunk_size=CHUNK,
        max_archive_bytes=1024,
        token_ttl_hours=1,
        secret=b"test-secret-32-bytes-padding-0000",
    )


def make_task(**overrides):
    fields = dict(
        task_id=uuid4(),
        case_id="Q2026120400084",
        archive_path=None,
        archive_size=None,
        archive_sha256=None,
        integrity_state=None,
        object_key=None,
        object_size=None,
        object_sha256=None,
        delivery_status="queued",
        delivery_finished_at=None,
        delivery_error=None,
        error_code="INTERNAL_ERROR",
        error_message="[INTERNAL_ERROR] 服务内部错误（POST /api/log-collect/tasks/x/deliver）",
    )
    fields.update(overrides)
    return SimpleNamespace(**fields)


async def _write_all_parts(service, task, payload: bytes) -> None:
    for index, start in enumerate(range(0, len(payload), CHUNK), start=1):
        await service.record_part(
            task.task_id,
            part_number=index,
            chunks=chunks_of(payload[start : start + CHUNK]),
            claimed_sha256=None,
        )


# ── 会话复用 ────────────────────────────────────────────────────────────────


async def test_reusable_session_returns_same_epoch_and_parts(service, storage):
    """同大小同指纹时复用原代际，已传分片必须原样带回（否则整包重传）。"""

    task = make_task()
    total = 20
    fingerprint = f"{total}:/sf/log/Q.zip:2026-12-04"
    first = await service.init(
        task, total_size=total, expected_sha256=None, archive_fingerprint=fingerprint, delivery_epoch=3
    )
    assert first["delivery_epoch"] == 3
    await _write_all_parts(service, task, b"12345678" + b"9abcdefg" + b"hijk")

    reused = service.reusable_session(task.task_id, total_size=total, archive_fingerprint=fingerprint)

    assert reused is not None
    assert reused["delivery_epoch"] == 3, "复用不得推进代际：推进即作废正在上传的令牌"
    assert reused["uploaded_parts"] == [1, 2, 3]
    assert reused["missing_parts"] == []
    assert reused["part_count"] == 3
    assert reused["upload_token"], "复用也必须续签令牌，否则客户端无凭据继续"
    # 新令牌必须能被 verify_token 接受（签名绑定的就是这代）
    assert service.verify_token(str(task.task_id), reused["upload_token"])


async def test_reusable_session_rejects_size_change(service):
    """包大小变了 = 分片几何变了，旧分片全部作废，必须走重建。"""

    task = make_task()
    await service.init(
        task, total_size=20, expected_sha256=None, archive_fingerprint="20:/x.zip", delivery_epoch=3
    )
    assert service.reusable_session(task.task_id, total_size=28, archive_fingerprint="20:/x.zip") is None


async def test_reusable_session_rejects_fingerprint_change(service):
    """同名同大小但指纹不同 = 包被重新采集覆盖，绝不能复用（两代字节会混）。"""

    task = make_task()
    await service.init(
        task, total_size=20, expected_sha256=None, archive_fingerprint="20:/x.zip:old", delivery_epoch=3
    )
    assert (
        service.reusable_session(task.task_id, total_size=20, archive_fingerprint="20:/x.zip:new") is None
    )


async def test_reusable_session_without_session_returns_none(service):
    assert service.reusable_session(uuid4(), total_size=20) is None


async def test_session_epoch_is_zero_without_session(service):
    assert service.session_epoch(uuid4()) == 0


async def test_session_epoch_reads_persisted_epoch(service):
    task = make_task()
    await service.init(task, total_size=20, expected_sha256=None, delivery_epoch=5)
    assert service.session_epoch(task.task_id) == 5


async def test_epoch_bump_invalidates_old_token(service):
    """代际推进后旧令牌必须失效——这是 fencing 的唯一可验证证据。"""

    task = make_task()
    old = await service.init(task, total_size=20, expected_sha256=None, delivery_epoch=3)
    await service.abort(task.task_id)
    await service.init(task, total_size=20, expected_sha256=None, delivery_epoch=4)

    assert not service.verify_token(str(task.task_id), old["upload_token"])


# ── 交付成功清残留错误码 ────────────────────────────────────────────────────


async def test_complete_clears_previous_failure_attribution(service, repo, storage):
    """交付落地后，上一次失败留下的 error_code/message 必须清空。

    否则展示层会先读 error_code 再派生阶段，得到「已交付」与
    「INTERNAL_ERROR / S3 failed」并存的自相矛盾结论（Q2026120400084 现场）。
    """

    task = make_task()
    await service.init(task, total_size=20, expected_sha256=None, delivery_epoch=3)
    payload = b"12345678" + b"9abcdefg" + b"hijk"
    await _write_all_parts(service, task, payload)

    result = await service.complete(
        task, parts=None, declared_sha256=hashlib.sha256(payload).hexdigest(), declared_size=len(payload)
    )

    assert result["size"] == len(payload)
    assert task.delivery_status == "delivered"
    assert task.delivery_error is None
    assert task.error_code is None, "交付成功后不得保留上一次失败的归因码"
    assert task.error_message is None
    assert storage.existing_parts(str(task.task_id)) == []
