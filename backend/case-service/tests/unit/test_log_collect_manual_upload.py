"""平台页面上传本地日志包：来源展示与入口校验的行为测试。

第一性原理核对点：
1. 客户不接触 5888 票据——入口只接受包名与体积，绝不出现 ticket 字段；
2. 包名必须与工单号逐字节一致，否则 5888 命名契约必然在 init_upload 400；
3. 平台页面上传来源已知，不能落到「日志服务器归档（来源未知）」。
"""

from __future__ import annotations

import asyncio
from unittest.mock import AsyncMock, MagicMock

import pytest
from app.domain.log_collect_display import derive
from app.routes import log_collect_cases as routes
from fastapi import HTTPException

CASE_ID = "Q2026121800001"


def test_manual_upload_rejects_filename_from_another_case(monkeypatch):
    """跨工单文件名必须在建任务前拦下，不能让 5888 才报 400。"""

    async def _allow(*_args, **_kwargs):
        return {"data_access": True}

    monkeypatch.setattr(routes, "require_case_data_access", _allow)
    session = MagicMock()
    session.execute = AsyncMock()

    with pytest.raises(HTTPException) as caught:
        asyncio.run(
            routes.init_manual_upload(
                CASE_ID,
                routes.ManualUploadInitRequest(
                    filename="Q2026121800002.zip", total_size=1024
                ),
                request=MagicMock(),
                client_id="client-a",
                session=session,
            )
        )
    assert caught.value.status_code == 422
    assert CASE_ID in str(caught.value.detail)
    # 校验失败不得触碰数据库或上传会话
    session.execute.assert_not_awaited()


def test_manual_upload_request_has_no_ticket_field():
    """入口契约上不存在票据字段：票据只能由平台内部签发。"""

    fields = set(routes.ManualUploadInitRequest.model_fields)
    assert fields == {"filename", "total_size"}


def test_platform_manual_source_label_is_known():
    """平台页面上传是已知来源，结果页不能显示「来源未知」。"""

    task = {
        "status": "completed",
        "progress": 100,
        "upload_mode": "bridge_relay",
        "delivery_status": "delivered",
        "relay_status": "none",
        "task_source": "manual_log_server",
        "archive_size": 1024**3,
        "object_size": 1024**3,
        "detail": {
            "upload_source": "platform_manual",
            "p1_archive_check": {"verified": True},
        },
    }
    payload = derive(task)
    assert payload["display"]["task_source_label"] == "平台页面上传"
    assert payload["display"]["conclusion"] == "success"
    # 未经节点采集：前四阶段必须明确 skipped，而不是等待/未知。
    stages = {item["key"]: item["status"] for item in payload["display"]["stages"]}
    assert [stages[key] for key in ("S1", "S2", "S3", "S4")] == ["skipped"] * 4
