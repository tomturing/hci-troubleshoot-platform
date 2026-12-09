"""5888 日志服务器单元测试夹具（完全隔离临时目录，不污染生产/系统目录）。

SRC-2026-6674 之后写口只认平台签发的 p1.v1. 票据、读口需要票据或全局读口令。
本夹具的凭据全部**运行时随机生成**（``secrets.token_hex``），绝不写死任何
生产口令或可复用的固定值；同时提供票据签发 helper 与"读客户端/匿名客户端"，
让既有读接口用例沿用服务端读口令、新增负向用例可以真正匿名打点。
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import importlib
import json
import logging
import os
import secrets
import sys
import time
import uuid
from pathlib import Path

import pytest
from flask.testing import FlaskClient

LOG_SERVER_DIR = Path(__file__).resolve().parents[2]
TICKET_PREFIX = "p1.v1."


class _ReadAuthClient(FlaskClient):
    """默认携带服务端读口令的测试客户端；显式传入的 headers 优先覆盖。"""

    read_headers: dict[str, str] = {}

    def open(self, *args, **kwargs):
        headers = dict(type(self).read_headers)
        supplied = kwargs.get("headers")
        if supplied:
            headers.update(dict(supplied))
        kwargs["headers"] = headers
        return super().open(*args, **kwargs)


def _sign_ticket(
    secret: str,
    case_id: str,
    filename: str | None = None,
    *,
    permissions: list[str] | None = None,
    task_id: str | None = None,
    channel: str | None = None,
    expected_sha256: str | None = None,
    ttl: int = 3600,
    now: int | None = None,
    jti: str | None = None,
) -> str:
    """按平台/5888 共用的 p1.v1 协议签发票据，claims 全部可选（旧票据兼容）。"""
    issued = int(now if now is not None else time.time())
    payload = {
        "v": 1,
        "cid": case_id,
        "fn": filename or f"{case_id}.zip",
        "iat": issued,
        "exp": issued + ttl,
        "jti": jti or uuid.uuid4().hex,
    }
    if permissions is not None:
        payload["perm"] = list(permissions)
    if task_id:
        payload["tid"] = task_id
    if channel:
        payload["chn"] = channel
    if expected_sha256:
        payload["sha"] = expected_sha256
    encoded = (
        base64.urlsafe_b64encode(
            json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
        )
        .decode("ascii")
        .rstrip("=")
    )
    signing_input = TICKET_PREFIX + encoded
    sig = hmac.new(
        secret.encode("utf-8"), signing_input.encode("ascii"), hashlib.sha256
    ).hexdigest()
    return f"{signing_input}.{sig}"


@pytest.fixture()
def log_server_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """在隔离目录中加载 app 与 process_upload，返回模块、客户端与票据 helper。"""
    upload_dir = tmp_path / "upload"
    temp_dir = tmp_path / "chunks"
    session_dir = tmp_path / "sessions"
    log_dir = tmp_path / "logs"
    for folder in (upload_dir, temp_dir, session_dir, log_dir):
        folder.mkdir(parents=True, exist_ok=True)

    monkeypatch.setenv("ACLI_UPLOAD_FOLDER", str(upload_dir))
    monkeypatch.setenv("ACLI_TEMP_FOLDER", str(temp_dir))
    monkeypatch.setenv("ACLI_SESSION_STORE", str(session_dir))
    monkeypatch.setenv("ACLI_LOG_DIR", str(log_dir))
    monkeypatch.setenv("ACLI_RATE_STATE_FILE", str(tmp_path / "rate_state.json"))
    # 随机测试凭据：票据签名密钥与服务端读口令分离，且每次运行都不同。
    ticket_secret = secrets.token_hex(32)
    global_token = secrets.token_hex(32)
    monkeypatch.setenv("ACLI_UPLOAD_TOKEN", global_token)
    monkeypatch.setenv("ACLI_P1_TICKET_SECRET", ticket_secret)
    monkeypatch.delenv("ACLI_ALLOW_LEGACY_NON_ZIP", raising=False)
    monkeypatch.setenv("ACLI_UPLOAD_STALL_SECONDS", "300")
    monkeypatch.setenv("ACLI_PROCESSING_STALL_SECONDS", "1800")

    dir_str = str(LOG_SERVER_DIR)
    if dir_str not in sys.path:
        sys.path.insert(0, dir_str)

    # 清除同名缓存模块，确保每次用例重新按隔离环境变量初始化
    for mod_name in ("app", "process_upload", "archive_index"):
        sys.modules.pop(mod_name, None)

    archive_index_mod = importlib.import_module("archive_index")
    process_upload_mod = importlib.import_module("process_upload")
    app_mod = importlib.import_module("app")

    app_mod.app.config["TESTING"] = True
    app_mod.app.logger.handlers[:] = [logging.NullHandler()]
    process_upload_mod.log.handlers[:] = [logging.NullHandler()]
    process_upload_mod.fail_log.handlers[:] = [logging.NullHandler()]

    read_headers = {"Authorization": f"Bearer {global_token}"}

    # 匿名客户端必须在修改 test_client_class 之前创建。
    anon_client = app_mod.app.test_client()
    _ReadAuthClient.read_headers = read_headers
    app_mod.app.test_client_class = _ReadAuthClient
    client = app_mod.app.test_client()

    def issue_ticket(case_id="Q2026120100001", filename=None, **claims) -> str:
        return _sign_ticket(ticket_secret, case_id, filename, **claims)

    def bearer(ticket: str) -> dict[str, str]:
        return {"Authorization": f"Bearer {ticket}"}

    def write_headers(case_id="Q2026120100001", **claims) -> dict[str, str]:
        """写口票据头：默认带 channel/task_id/sha 由调用方按需声明。"""
        return bearer(issue_ticket(case_id, **claims))

    yield {
        "app_mod": app_mod,
        "process_mod": process_upload_mod,
        "archive_index": archive_index_mod,
        "client": client,
        "anon_client": anon_client,
        "read_headers": dict(read_headers),
        "issue_ticket": issue_ticket,
        "bearer": bearer,
        "write_headers": write_headers,
        "ticket_secret": ticket_secret,
        "global_token": global_token,
        "upload_dir": upload_dir,
        "temp_dir": temp_dir,
        "session_dir": session_dir,
        "log_dir": log_dir,
    }

    app_mod.app.test_client_class = FlaskClient
    for mod_name in ("app", "process_upload", "archive_index"):
        sys.modules.pop(mod_name, None)
    if dir_str in sys.path:
        sys.path.remove(dir_str)
    for key in ("ACLI_UPLOAD_TOKEN", "ACLI_P1_TICKET_SECRET", "ACLI_ALLOW_LEGACY_NON_ZIP"):
        os.environ.pop(key, None)
