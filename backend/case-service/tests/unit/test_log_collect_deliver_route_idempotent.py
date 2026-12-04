import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

from app.routes.log_collect import deliver_task
from app.schemas.log_collect import DeliverRequest, DeliverResponse
from app.services.log_collect_upload_service import UploadSessionNotFoundError

TASK_ID = uuid4()


def _task():
    return SimpleNamespace(
        task_id=TASK_ID,
        created_by="client-a",
        delivery_status="delivered",
        delivery_attempts=6,
        archive_size=3720849416,
        archive_path="/sf/data/local/acli/tmp/data/log_collect/Q2026120400084.zip",
        trace_id="lc-test",
    )


def _service():
    svc = MagicMock()
    svc.get_task = AsyncMock(return_value=_task())
    svc.repository = SimpleNamespace(session=None)
    return svc


def _upload_service(side_effect=None, return_value=None):
    us = MagicMock()
    if side_effect is not None:
        us.status = AsyncMock(side_effect=side_effect)
    else:
        us.status = AsyncMock(return_value=return_value)
    us.reusable_session = MagicMock(return_value=None)
    us.session_epoch = MagicMock(return_value=6)
    us.init = AsyncMock()
    return us


def test_deliver_already_delivered_without_session_returns_idempotent():
    """已交付且会话已被 complete() 清理：必须幂等返回，不能 500。

    现场回归：2026-12-04 实测已交付任务走 /deliver 幂等短路，
    status() 抛 UploadSessionNotFoundError 被兜底成 INTERNAL_ERROR 500。
    """
    us = _upload_service(side_effect=UploadSessionNotFoundError("gone"))
    resp = asyncio.run(
        deliver_task(
            TASK_ID,
            DeliverRequest(total_size=3720849416, force=False),
            client_id="client-a",
            service=_service(),
            upload_service=us,
        )
    )
    assert isinstance(resp, DeliverResponse)
    assert resp.already_delivered is True
    assert resp.upload.upload_token == ""
    assert us.init.await_count == 0


def test_deliver_already_delivered_with_session_keeps_status():
    us = _upload_service(
        return_value={
            "upload_id": str(TASK_ID),
            "upload_token": "tok",
            "chunk_size": 8 * 1024 * 1024,
            "part_count": 444,
            "total_size": 3720849416,
            "uploaded_parts": [1, 2],
            "missing_parts": [],
            "delivery_epoch": 6,
        }
    )
    resp = asyncio.run(
        deliver_task(
            TASK_ID,
            DeliverRequest(total_size=3720849416, force=False),
            client_id="client-a",
            service=_service(),
            upload_service=us,
        )
    )
    assert resp.already_delivered is True
    assert resp.upload.upload_token == ""
