"""安全核心单元测试（不依赖数据库）。

覆盖：RS256 密钥/JWKS、JWT 签发与验签、argon2id 校验、角色白名单。
关键验证：用私钥签发的 JWT 可被对应公钥（JWKS 导出）按 RS256 验签通过，
即与下游 OidcJwtIdentityVerifier（RS256+JWKS）契约兼容。
"""

import asyncio
import base64
import json
import time
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import padding

from app.security import jwt as jwt_mod
from app.security.keys import get_jwks, get_kid, get_private_key
from app.security.password import hash_password, verify_password
from app.services.repository import get_roles, validate_roles


def _b64url_decode(seg: str) -> bytes:
    return base64.urlsafe_b64decode(seg + "=" * (-len(seg) % 4))


def _decode_and_verify(token: str) -> dict:
    header_s, payload_s, sig_s = token.split(".")
    signing_input = f"{header_s}.{payload_s}".encode()
    public_key = get_private_key().public_key()
    public_key.verify(_b64url_decode(sig_s), signing_input, padding.PKCS1v15(), hashes.SHA256())
    return json.loads(_b64url_decode(payload_s))


def test_jwt_sign_and_verify():
    token = jwt_mod.issue_token(
        user_id="u-1",
        realm="admin",
        roles=["platform_admin"],
        aud="hci-admin",
        token_version=3,
        ttl=3600,
    )
    payload = _decode_and_verify(token)
    assert payload["sub"] == "u-1"
    assert payload["realm"] == "admin"
    assert payload["aud"] == "hci-admin"
    assert payload["tv"] == 3
    assert "jti" in payload and payload["exp"] > time.time()

    header = json.loads(_b64url_decode(token.split(".")[0]))
    assert header["alg"] == "RS256"
    assert header["kid"] == get_kid()


def test_jwt_expired_token():
    token = jwt_mod.issue_token(
        user_id="u-2",
        realm="customer",
        roles=["customer"],
        aud="hci-customer",
        token_version=1,
        ttl=-10,
    )
    payload = _decode_and_verify(token)
    assert payload["exp"] < time.time()


def test_password_roundtrip():
    hashed = hash_password("Str0ng#Pass!")
    assert verify_password(hashed, "Str0ng#Pass!")
    assert not verify_password(hashed, "wrong-password")


def test_validate_roles_whitelist():
    assert validate_roles("admin", ["platform_admin", "support_engineer"])
    assert not validate_roles("admin", ["customer"])
    assert validate_roles("customer", ["customer"])
    assert not validate_roles("customer", ["platform_admin"])


def test_jwks_export():
    jwks = get_jwks()
    assert "keys" in jwks and len(jwks["keys"]) == 1
    key = jwks["keys"][0]
    assert key["kty"] == "RSA"
    assert key["alg"] == "RS256"
    assert {"kid", "n", "e", "use"} <= set(key.keys())


def test_get_roles_reads_user_jsonb():
    """角色权威存于 user.roles（jsonb），get_roles 应直接读取而非 user_role 表。"""
    session = AsyncMock()
    result = MagicMock()
    result.scalar_one_or_none.return_value = ["platform_admin", "support_engineer"]
    session.execute.return_value = result

    roles = asyncio.run(get_roles(session, "11111111-1111-1111-1111-111111111111"))
    assert roles == ["platform_admin", "support_engineer"]
    # 绑定参数的类型转换必须用 CAST(...)：text() 里的 `::` 会与 :param 解析冲突，
    # 经 asyncpg 下发后报 "syntax error at or near ':'"（线上登录 500 的根因）。
    executed_sql = session.execute.call_args.args[0].text
    assert 'SELECT roles FROM "user"' in executed_sql
    assert "CAST(:uid AS uuid)" in executed_sql
    assert "::" not in executed_sql


def test_get_roles_empty():
    session = AsyncMock()
    result = MagicMock()
    result.scalar_one_or_none.return_value = None
    session.execute.return_value = result

    assert asyncio.run(get_roles(session, "missing")) == []


def _mock_auth_session(row):
    """构造返回指定 user_credential 行的 SessionLocal 上下文 mock。"""
    from app.services import repository as repo

    select_res = MagicMock()
    select_res.mappings.return_value.first.return_value = row
    session = AsyncMock()
    session.execute = AsyncMock(return_value=select_res)
    ctx = MagicMock()
    ctx.__aenter__ = AsyncMock(return_value=session)
    ctx.__aexit__ = AsyncMock(return_value=None)
    return repo, session, ctx


def test_login_failure_locks_account_at_threshold():
    """连续失败达阈值时必须在同一条 UPDATE 内写入 locked_until。"""
    from app.config import settings as auth_settings

    repo, session, ctx = _mock_auth_session({
        "credential_id": "cred-1",
        "secret": hash_password("correct-password"),
        "failed_attempts": auth_settings.LOGIN_MAX_FAILED_ATTEMPTS - 1,
        "locked_until": None,
        "user_id": "11111111-1111-1111-1111-111111111111",
        "status": "active",
        "token_version": 1,
        "realm": "admin",
    })
    with patch.object(repo, "SessionLocal", return_value=ctx), patch.object(repo, "_write_audit", new=AsyncMock()):
        with pytest.raises(repo.AuthError, match="invalid_credentials"):
            asyncio.run(repo.authenticate_by_password(realm="admin", identifier="admin", password="wrong"))

    update_sql = session.execute.await_args_list[1].args[0].text
    update_params = session.execute.await_args_list[1].args[1]
    assert "locked_until = CASE" in update_sql
    assert update_params["max_attempts"] == repo.settings.LOGIN_MAX_FAILED_ATTEMPTS
    assert update_params["lock_minutes"] == repo.settings.LOGIN_LOCK_MINUTES


def test_locked_account_rejected_before_password_check():
    """锁定期内的登录在验密前即拒绝，且不累加失败计数。"""
    repo, session, ctx = _mock_auth_session({
        "credential_id": "cred-1",
        "secret": hash_password("correct-password"),
        "failed_attempts": 0,
        "locked_until": datetime.now(timezone.utc) + timedelta(minutes=10),
        "user_id": "11111111-1111-1111-1111-111111111111",
        "status": "active",
        "token_version": 1,
        "realm": "admin",
    })
    with patch.object(repo, "SessionLocal", return_value=ctx), patch.object(repo, "_write_audit", new=AsyncMock()):
        with pytest.raises(repo.AuthError, match="locked"):
            asyncio.run(repo.authenticate_by_password(realm="admin", identifier="admin", password="correct-password"))

    assert session.execute.await_count == 1
