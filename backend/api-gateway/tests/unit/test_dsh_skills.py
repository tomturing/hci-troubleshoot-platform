"""DSH 技能管理代理路由测试。

覆盖四条边界：
1. 鉴权：匿名与普通用户一律 403，只有管理员能读写技能文件。
2. 定靶：诊断实例与 DSH-V2 必须各自命中自己的 /__internal/skills，不能串用。
3. 语义透传：上游的业务拒绝（如未开播种的 409）必须原样返回，不能被抹成 500。
4. 输入校验：非法技能名/版本号在网关就被拦下，不拼进上游 URL。
"""

import os
import sys
from unittest.mock import MagicMock, patch

import httpx
import pytest
from fastapi.testclient import TestClient

_svc = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if _svc not in sys.path:
    sys.path.insert(0, _svc)

from app.config import settings
from app.main import app
from shared.security.identity import IDENTITY_COOKIE_NAME, issue_identity

ADMIN_HEADERS = {"Authorization": f"Bearer {settings.INTERNAL_API_TOKEN}"}


def _anon_client() -> TestClient:
    return TestClient(app)


def _user_client() -> TestClient:
    _, cookie_value = issue_identity(settings.INTERNAL_API_TOKEN)
    client = TestClient(app)
    client.cookies.update({IDENTITY_COOKIE_NAME: cookie_value})
    return client


def _admin_client() -> TestClient:
    return TestClient(app, headers=ADMIN_HEADERS)


def _patch_upstream(status_code: int, payload):
    """构造返回指定 JSON 的上游 mock，并记录调用参数。"""
    captured: dict = {}

    async def fake_request(self, method, url, *args, **kwargs):
        captured["method"] = method
        captured["url"] = url
        captured.update(kwargs)
        upstream = MagicMock()
        upstream.status_code = status_code
        upstream.headers = {"content-type": "application/json"}
        upstream.json.return_value = payload
        return upstream

    patcher = patch.object(httpx.AsyncClient, "request", fake_request)
    return patcher, captured


def test_anonymous_is_rejected():
    """匿名用户不得读写技能目录。"""
    patcher, _ = _patch_upstream(200, {"skills": []})
    with patcher:
        response = _anon_client().get("/api/dsh/skills")
    assert response.status_code == 403


def test_plain_user_is_rejected():
    """持有客户会话 Cookie 的普通用户同样被拒绝。"""
    patcher, _ = _patch_upstream(200, {"skills": []})
    with patcher:
        response = _user_client().get("/api/dsh/skills")
    assert response.status_code == 403


def test_admin_lists_skills_from_diagnosis_instance():
    """诊断实例必须打到 DSH 服务的内部技能接口。"""
    patcher, captured = _patch_upstream(200, {"skills": [{"name": "ai-troubleshoot"}]})
    with patcher:
        response = _admin_client().get("/api/dsh/skills")
    assert response.status_code == 200
    assert response.json()["skills"][0]["name"] == "ai-troubleshoot"
    assert captured["url"] == f"{settings.DSH_SERVICE_URL}/__internal/skills/skills"
    assert captured["method"] == "GET"


def test_offline_instance_uses_its_own_service():
    """DSH-V2 必须打到离线实例，不能复用诊断实例入口。"""
    patcher, captured = _patch_upstream(200, {"skills": []})
    with patcher:
        response = _admin_client().get("/api/dsh-offline/skills")
    assert response.status_code == 200
    assert captured["url"] == f"{settings.DSH_OFFLINE_SERVICE_URL}/__internal/skills/skills"


def test_business_rejection_is_passed_through():
    """未开播种时的 409 必须原样返回，管理台才能给出可操作提示。"""
    patcher, _ = _patch_upstream(409, {"code": "skill_not_enabled", "message": "该实例未开启技能播种"})
    with patcher:
        response = _admin_client().put(
            "/api/dsh-offline/skills/ai-troubleshoot/file",
            json={"path": "SKILL.md", "content": "x"},
        )
    assert response.status_code == 409
    assert "未开启技能播种" in response.json()["detail"]


def test_save_forwards_body_and_path():
    """保存请求必须把文件路径、内容与备注完整转发给技能管理服务。"""
    patcher, captured = _patch_upstream(200, {"savedVersion": "edit-1"})
    with patcher:
        response = _admin_client().put(
            "/api/dsh/skills/ai-troubleshoot/file",
            json={"path": "scripts/run.sh", "content": "#!/bin/sh\n", "note": "热修"},
        )
    assert response.status_code == 200
    assert captured["url"].endswith("/__internal/skills/skills/ai-troubleshoot/file")
    assert captured["method"] == "PUT"
    assert captured["json"]["path"] == "scripts/run.sh"
    assert captured["json"]["content"] == "#!/bin/sh\n"
    assert captured["json"]["note"] == "热修"


@pytest.mark.parametrize(
    ("method", "public_path", "internal_path", "body"),
    [
        ("GET", "/api/dsh/skills", "/__internal/skills/skills", None),
        ("GET", "/api/dsh/skills/ai-troubleshoot", "/__internal/skills/skills/ai-troubleshoot", None),
        ("GET", "/api/dsh/skills/ai-troubleshoot/history", "/__internal/skills/skills/ai-troubleshoot/history", None),
        ("GET", "/api/dsh/skills/ai-troubleshoot/versions/v1/files", "/__internal/skills/skills/ai-troubleshoot/versions/v1/files", None),
        ("GET", "/api/dsh/skills/ai-troubleshoot/versions/v1/file?path=SKILL.md", "/__internal/skills/skills/ai-troubleshoot/versions/v1/file", None),
        ("PUT", "/api/dsh/skills/ai-troubleshoot/file", "/__internal/skills/skills/ai-troubleshoot/file", {"path": "SKILL.md", "content": "x"}),
        ("POST", "/api/dsh/skills/ai-troubleshoot/activate", "/__internal/skills/skills/ai-troubleshoot/activate", {"version": "v1"}),
        ("DELETE", "/api/dsh/skills/ai-troubleshoot/versions/v1", "/__internal/skills/skills/ai-troubleshoot/versions/v1", None),
    ],
)
def test_every_route_keeps_the_skills_root_prefix(method, public_path, internal_path, body):
    """所有 8 条路由都必须带上 /skills 根，否则详情/文件/版本会报「未知路径」。"""
    patcher, captured = _patch_upstream(200, {})
    with patcher:
        response = _admin_client().request(method, public_path, json=body)
    assert response.status_code == 200
    assert captured["url"].split("?")[0].endswith(internal_path)


def test_delete_file_forwards_query_and_path():
    """删除文件必须把相对路径原样转给技能管理服务，且走写超时。"""
    patcher, captured = _patch_upstream(200, {"deletedVersion": "delete-1"})
    with patcher:
        response = _admin_client().delete(
            "/api/dsh/skills/ai-troubleshoot/file",
            params={"path": "scripts/old.sh"},
        )
    assert response.status_code == 200
    assert captured["method"] == "DELETE"
    assert captured["url"].endswith("/__internal/skills/skills/ai-troubleshoot/file")
    assert captured["params"] == {"path": "scripts/old.sh"}


def test_upstream_failure_returns_503():
    """上游 5xx 统一收敛为 503，不向浏览器泄漏内部异常。"""
    patcher, _ = _patch_upstream(500, {"message": "boom"})
    with patcher:
        response = _admin_client().get("/api/dsh/skills")
    assert response.status_code == 503
    assert "boom" not in response.text


def test_upstream_redirect_is_reported_as_redirect():
    """缺尾斜杠时 dsh-proxy 返回 301，必须报成路径问题而不是「无法解析的响应」。"""
    patcher, captured = _patch_upstream(301, None)
    with patcher:
        response = _admin_client().get("/api/dsh/skills")
    assert response.status_code == 502
    assert "重定向" in response.json()["detail"]
    assert captured["url"].endswith("/__internal/skills/skills")


def test_upstream_non_json_body_is_reported():
    """上游返回非 JSON 时给出带状态码的 502，便于定位。"""
    patcher, _ = _patch_upstream(200, None)
    with patcher:
        response = _admin_client().get("/api/dsh/skills")
    assert response.status_code == 502
    assert "无法解析" in response.json()["detail"]
    assert "200" in response.json()["detail"]


def test_unreachable_returns_503():
    async def fake_request(self, method, url, *args, **kwargs):
        raise httpx.ConnectError("down")

    with patch.object(httpx.AsyncClient, "request", fake_request):
        response = _admin_client().get("/api/dsh/skills")
    assert response.status_code == 503


def test_invalid_skill_name_is_rejected_before_upstream():
    """非法技能名在网关拦截，避免把任意字符串拼进上游 URL。"""
    patcher, captured = _patch_upstream(200, {})
    with patcher:
        response = _admin_client().get("/api/dsh/skills/ai_troubleshoot")
    assert response.status_code == 400
    assert "url" not in captured


def test_invalid_version_is_rejected_before_upstream():
    patcher, captured = _patch_upstream(200, {})
    with patcher:
        response = _admin_client().post(
            "/api/dsh/skills/ai-troubleshoot/activate",
            json={"version": "../1.0"},
        )
    assert response.status_code == 400
    assert "url" not in captured


def test_skill_save_is_exempt_from_default_body_limit():
    """单个技能文件上限 2MB，默认 1MB 的请求体门禁必须先放行这一类管理端路径。"""
    from app.main import RequestSizeLimitMiddleware

    for prefix in ("/api/dsh/skills/", "/api/dsh-offline/skills/"):
        assert prefix in RequestSizeLimitMiddleware.EXEMPT_PATHS
    assert "/api/dsh/skills/ai-troubleshoot/file".startswith("/api/dsh/skills/")
