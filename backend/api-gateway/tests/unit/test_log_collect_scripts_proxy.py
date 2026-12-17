"""日志收集脚本库管理端代理：上传上限与超时契约。"""

from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

from app.main import RequestSizeLimitMiddleware
from app.routes import log_collect_admin
from app.security.gateway_auth import require_admin
from fastapi import FastAPI
from fastapi.testclient import TestClient


def _client() -> TestClient:
    app = FastAPI()
    app.add_middleware(RequestSizeLimitMiddleware)
    app.include_router(log_collect_admin.script_router)
    app.dependency_overrides[require_admin] = lambda: "admin-test"
    return TestClient(app)


def _patch_upstream() -> tuple[tuple, AsyncMock]:
    response = MagicMock()
    response.status_code = 200
    response.content = b'{"ok":true}'
    response.headers = {"content-type": "application/json"}
    mock_request = AsyncMock(return_value=response)
    cls = patch("app.routes.log_collect_admin.httpx.AsyncClient")
    return cls, mock_request


def test_script_library_family_is_exempt_to_32mb() -> None:
    """8MB 文本 JSON 转义后可能接近 2 倍，整族豁免到 32MB，不能只豁免 /binary。"""
    assert "/api/v1/log-collect-scripts/" in RequestSizeLimitMiddleware.EXEMPT_PATHS
    for path in (
        "/api/v1/log-collect-scripts/create",
        "/api/v1/log-collect-scripts/import",
        "/api/v1/log-collect-scripts/save",
        "/api/v1/log-collect-scripts/binary",
    ):
        assert RequestSizeLimitMiddleware._max_request_size(path) == 32 * 1024 * 1024


def test_script_library_accepts_8mb_text_body_and_rejects_over_32mb() -> None:
    """8MB 级 JSON 文本可穿过中间件；超过 32MB 仍在门口 413。"""
    cls, mock_request = _patch_upstream()
    with cls as mock_cls:
        instance = AsyncMock()
        instance.request = mock_request
        ctx = AsyncMock()
        ctx.__aenter__.return_value = instance
        ctx.__aexit__.return_value = False
        mock_cls.return_value = ctx
        client = _client()
        body = b'{"code":"a.sh","content":"' + b"x" * (8 * 1024 * 1024) + b'"}'
        ok = client.post(
            "/api/v1/log-collect-scripts/save",
            content=body,
            headers={"Content-Type": "application/json"},
        )
        rejected = client.post(
            "/api/v1/log-collect-scripts/save",
            content=b"x" * (32 * 1024 * 1024 + 10),
            headers={"Content-Type": "application/json"},
        )
    assert ok.status_code == 200
    assert rejected.status_code == 413


def test_script_write_uses_extended_timeout() -> None:
    """8MB 文本/binary 写入与入库不能用默认 15s 超时。"""
    cls, mock_request = _patch_upstream()
    with cls as mock_cls:
        instance = AsyncMock()
        instance.request = mock_request
        ctx = AsyncMock()
        ctx.__aenter__.return_value = instance
        ctx.__aexit__.return_value = False
        mock_cls.return_value = ctx
        client = _client()
        client.post("/api/v1/log-collect-scripts/save", json={"code": "a.sh", "content": "echo a"})
        client.post(
            "/api/v1/log-collect-scripts/binary",
            content=b"\x7fELF\x00",
            params={"code": "a.bin", "arch": "x86_64"},
            headers={"Content-Type": "application/octet-stream"},
        )
        ctx_instances = [call.kwargs.get("timeout") for call in mock_cls.call_args_list]
    assert 60.0 in ctx_instances
    assert 120.0 in ctx_instances
