"""API Gateway 日志收集工单级控制面代理（/api/log-collect/cases/*）单元测试。"""

from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

from app.routes import log_collect
from app.security.gateway_auth import require_user
from fastapi import FastAPI
from fastapi.testclient import TestClient


def _make_client() -> TestClient:
    app = FastAPI()
    app.include_router(log_collect.router)
    app.dependency_overrides[require_user] = lambda: "client-gw-001"
    return TestClient(app)


def test_cases_proxy_signs_identity_and_forwards_trace_id() -> None:
    """/api/log-collect/cases/{case_id}/sync-entry 必须重签 X-Client-ID 并透传 X-Trace-ID。"""
    client = _make_client()
    fake_upstream = MagicMock()
    fake_upstream.status_code = 200
    fake_upstream.content = b'{"case_id":"Q2026112900001","case_state":"blank"}'
    fake_upstream.headers = {"content-type": "application/json"}

    mock_request = AsyncMock(return_value=fake_upstream)
    with patch("app.routes.log_collect.httpx.AsyncClient") as mock_http_cls:
        mock_http_cls.return_value.__aenter__.return_value.request = mock_request
        resp = client.post(
            "/api/log-collect/cases/Q2026112900001/sync-entry",
            json={"ssh_verified": False},
            headers={
                "X-Trace-ID": "trace-gw-sync-001",
                "X-Client-ID": "spoofed-attacker",
            },
        )

    assert resp.status_code == 200
    assert resp.json()["case_state"] == "blank"
    assert mock_request.await_count == 1
    args, kwargs = mock_request.await_args
    assert args[0] == "POST"
    assert args[1].endswith("/api/log-collect/cases/Q2026112900001/sync-entry")
    # 必须以网关验真身份重签，禁止透传客户端伪造的 X-Client-ID
    assert kwargs["headers"]["X-Client-ID"] == "client-gw-001"
    assert kwargs["headers"]["x-trace-id"] == "trace-gw-sync-001"


def test_cases_proxy_rejects_oversized_payload() -> None:
    """控制面请求体超过 1 MiB 必须被网关拦截返回 413。"""
    client = _make_client()
    resp = client.post(
        "/api/log-collect/cases/Q2026112900001/takeover",
        content=b"x" * (1024 * 1024 + 10),
        headers={"Content-Type": "application/json"},
    )
    assert resp.status_code == 413
