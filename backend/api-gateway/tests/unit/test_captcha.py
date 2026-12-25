"""4443 自适应滑动验证码测试。

对抗视角重点：
1. 白名单绝不误伤 bridge 数据面 / WebSocket / admin / 运维端点；
2. 正常频率零弹窗，批量工单号枚举与无 Cookie 脚本必撞挑战；
3. 缺口坐标不得出现在签名令牌中（修复 5888 明文坐标缺陷）；
4. 挑战一次性核销、身份 Cookie 绑定、通过后可继续操作且不死锁；
5. Redis 故障 fail-open，不中断业务。
"""

import base64
import json
import os
import sys

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

_svc = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if _svc not in sys.path:
    sys.path.insert(0, _svc)

from app.config import settings
from app.main import app as main_app
from app.middleware.identity import IdentityMiddleware
from app.routes.captcha import CaptchaMiddleware
from app.security.captcha import (
    CHALLENGE_PREFIX,
    HIT_LIMIT_PER_MINUTE,
    create_challenge,
    is_protected_captcha_route,
    should_require_captcha,
    verify_challenge,
)
from shared.security.identity import IDENTITY_COOKIE_NAME, issue_identity


class FakeRedis:
    """内存版 Redis 原语，覆盖网关验证码所需全部命令。"""

    def __init__(self):
        self.kv: dict[str, str] = {}
        self.sets: dict[str, set[str]] = {}

    async def incr(self, key: str) -> int:
        val = int(self.kv.get(key, "0")) + 1
        self.kv[key] = str(val)
        return val

    async def expire(self, key: str, seconds: int):
        return True

    async def sadd(self, key: str, member: str):
        self.sets.setdefault(key, set()).add(member)
        return 1

    async def scard(self, key: str) -> int:
        return len(self.sets.get(key, set()))

    async def get(self, key: str) -> str | None:
        return self.kv.get(key)

    async def set(self, key: str, value: str, ex: int | None = None):
        self.kv[key] = value

    async def delete(self, key: str):
        self.kv.pop(key, None)
        self.sets.pop(key, None)

    async def getdel(self, key: str) -> str | None:
        return self.kv.pop(key, None)


class BrokenRedis(FakeRedis):
    async def incr(self, key: str) -> int:
        raise RuntimeError("redis down")


def _install_fake_redis(client: TestClient, fake: FakeRedis):
    client.app.state.redis_manager = type("RM", (), {"client": fake})()
    return fake


def _make_gate_app(
    fake: FakeRedis,
    *,
    with_cookie: bool = True,
    cookie_value: str | None = None,
) -> TestClient:
    """最小应用：保留真实 Identity + Captcha 中间件，避免依赖下游服务。"""
    gate = FastAPI()
    gate.state.redis_manager = type("RM", (), {"client": fake})()

    @gate.get("/api/cases/{case_id}")
    async def case_detail(case_id: str):
        return {"case_id": case_id}

    @gate.post("/api/cases/resolve")
    async def resolve_case():
        return {"resolved": True}

    gate.add_middleware(CaptchaMiddleware)
    gate.add_middleware(IdentityMiddleware)
    client = TestClient(gate)
    if with_cookie:
        if cookie_value is None:
            _, cookie_value = issue_identity(settings.INTERNAL_API_TOKEN)
        client.cookies.update({IDENTITY_COOKIE_NAME: cookie_value})
    return client


def _cookie_client() -> tuple[TestClient, str]:
    _, cookie_value = issue_identity(settings.INTERNAL_API_TOKEN)
    client = TestClient(main_app)
    client.cookies.update({IDENTITY_COOKIE_NAME: cookie_value})
    return client, cookie_value


def _decode_claims(token: str) -> dict:
    body = token[len(CHALLENGE_PREFIX) :].split(".")[0]
    padding = "=" * (-len(body) % 4)
    return json.loads(base64.urlsafe_b64decode(body + padding).decode("utf-8"))


def test_protected_route_whitelist_excludes_data_plane_and_admin():
    protected = [
        ("POST", "/api/cases/resolve"),
        ("POST", "/api/cases/"),
        ("POST", "/api/cases/Q2026122400001/claim"),
        ("GET", "/api/cases/Q2026122400001"),
        ("GET", "/api/conversations/case/Q2026122400001"),
        ("POST", "/api/log-collect/tasks"),
        ("POST", "/api/log-collect/cases/Q2026122400001/sync-entry"),
        ("POST", "/api/log-collect/cases/Q2026122400001/takeover"),
        ("POST", "/api/acli-plugins/ticket"),
    ]
    unprotected = [
        ("POST", "/api/bridge-logs/direct"),
        ("GET", "/api/bridge-logs"),
        ("GET", "/api/health"),
        ("GET", "/metrics"),
        ("GET", "/api/captcha/challenge"),
        ("POST", "/api/captcha/verify"),
        ("GET", "/api/v1/kbd/pending"),
        ("GET", "/api/cases"),
    ]
    for method, path in protected:
        assert is_protected_captcha_route(method, path), (method, path)
    for method, path in unprotected:
        assert not is_protected_captcha_route(method, path), (method, path)


def test_normal_frequency_has_no_captcha_challenge():
    fake = FakeRedis()
    client = _make_gate_app(fake)
    for i in range(HIT_LIMIT_PER_MINUTE):
        res = client.get("/api/cases/Q2026122400001", headers={"X-Forwarded-For": "10.0.0.7"})
        assert res.status_code == 200
        assert "x-captcha-required" not in res.headers


def test_high_frequency_triggers_captcha_with_header():
    fake = FakeRedis()
    client = _make_gate_app(fake)
    for _ in range(HIT_LIMIT_PER_MINUTE + 1):
        res = client.get("/api/cases/Q2026122400001", headers={"X-Forwarded-For": "10.0.0.8"})
    assert res.status_code == 429
    assert res.headers.get("x-captcha-required") == "1"
    assert res.json()["code"] == "CAPTCHA_REQUIRED"
    assert res.json()["trace_id"]


def test_distinct_case_enumeration_triggers_captcha():
    fake = FakeRedis()
    client = _make_gate_app(fake)
    for i in range(12):
        res = client.get(f"/api/cases/Q20261224{i:05d}", headers={"X-Forwarded-For": "10.0.0.9"})
    assert res.status_code == 429
    assert res.headers.get("x-captcha-required") == "1"


def test_no_cookie_script_is_blocked_by_ip_dimension():
    """无 Cookie 脚本每请求都换 cid；IP 维度仍能把批量探测拦下。"""
    fake = FakeRedis()
    client = _make_gate_app(fake, with_cookie=False)
    for i in range(62):
        res = client.get(
            f"/api/cases/Q20261224{i % 3:05d}",
            headers={"X-Forwarded-For": "10.0.0.10"},
        )
    assert res.status_code == 429
    assert res.headers.get("x-captcha-required") == "1"


@pytest.mark.asyncio
async def test_challenge_token_never_contains_gap_coordinate():
    fake = FakeRedis()
    payload, err = await create_challenge(
        fake, client_id="cid-1", client_ip="10.0.0.20", shared_token=settings.INTERNAL_API_TOKEN
    )
    assert err == ""
    claims = _decode_claims(payload["challenge_token"])
    assert "tx" not in claims and "ty" not in claims
    assert set(claims) == {"jti", "cid", "ip", "exp"}
    # 坐标只在 Redis 挑战记录中
    stored = json.loads(fake.kv[f"captcha:chal:{claims['jti']}"])
    assert 70 <= stored["tx"] <= 235


def test_full_challenge_verify_releases_gate_without_deadlock():
    fake = FakeRedis()
    _, cookie_value = issue_identity(settings.INTERNAL_API_TOKEN)
    client = _make_gate_app(fake, cookie_value=cookie_value)
    ip_header = {"X-Forwarded-For": "10.0.0.11"}
    for _ in range(HIT_LIMIT_PER_MINUTE + 2):
        blocked = client.get(
            "/api/cases/Q2026122400001",
            headers=ip_header,
        )
    assert blocked.status_code == 429

    real_client, _ = _cookie_client()
    real_client.cookies.update({IDENTITY_COOKIE_NAME: cookie_value})
    _install_fake_redis(real_client, fake)
    chal = real_client.get("/api/captcha/challenge", headers=ip_header)
    assert chal.status_code == 200
    claims = _decode_claims(chal.json()["challenge_token"])
    tx = json.loads(fake.kv[f"captcha:chal:{claims['jti']}"])["tx"]
    body = {
        "challenge_token": chal.json()["challenge_token"],
        "x": tx,
        "duration_ms": 800,
        "track": [0, 20, 40],
    }
    verified = real_client.post("/api/captcha/verify", json=body, headers=ip_header)
    assert verified.status_code == 200
    assert verified.json() == {"verified": True}

    # 验证通过后：挑战再次提交必须被拒（一次性核销），且原会话恢复放行
    assert real_client.post("/api/captcha/verify", json=body, headers=ip_header).status_code == 400
    for _ in range(5):
        ok = client.get("/api/cases/Q2026122400001", headers=ip_header)
        assert ok.status_code == 200


@pytest.mark.asyncio
async def test_verify_rejects_wrong_position_and_identity():
    fake = FakeRedis()
    payload, _ = await create_challenge(
        fake, client_id="cid-a", client_ip="10.0.0.21", shared_token=settings.INTERNAL_API_TOKEN
    )
    assert payload is not None
    claims = _decode_claims(payload["challenge_token"])
    tx = json.loads(fake.kv[f"captcha:chal:{claims['jti']}"])["tx"]

    ok, err = await verify_challenge(
        fake,
        payload["challenge_token"],
        x=tx + 50,
        duration_ms=800,
        track=[0, 20, 40],
        client_id="cid-a",
        client_ip="10.0.0.21",
        shared_token=settings.INTERNAL_API_TOKEN,
    )
    assert not ok and err == "position_mismatch"

    ok, err = await verify_challenge(
        fake,
        payload["challenge_token"],
        x=tx,
        duration_ms=800,
        track=[0, 20, 40],
        client_id="cid-b",
        client_ip="10.0.0.21",
        shared_token=settings.INTERNAL_API_TOKEN,
    )
    assert not ok and err == "identity_mismatch"

    ok, err = await verify_challenge(
        fake,
        payload["challenge_token"],
        x=tx,
        duration_ms=800,
        track=[0, 20, 40],
        client_id="cid-a",
        client_ip="10.0.0.22",
        shared_token=settings.INTERNAL_API_TOKEN,
    )
    assert not ok and err == "identity_mismatch"


@pytest.mark.asyncio
async def test_redis_failure_fails_open():
    assert await should_require_captcha(
        BrokenRedis(), client_id="cid-x", client_ip="10.0.0.12", path="/api/cases/Q2026122400001"
    ) is False
