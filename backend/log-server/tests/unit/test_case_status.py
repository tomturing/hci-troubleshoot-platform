"""5888 日志服务器完整工单状态查询（/case_status、/cases/status/batch）与安全边界单元测试。"""

from __future__ import annotations

import base64
import hashlib
import hmac
import io
import json
import os
import time
import zipfile
from datetime import datetime, timedelta
from pathlib import Path


def _zip_payload(tag: bytes) -> bytes:
    """落盘前会校验 zip 结构，测试载荷必须是合法归档而不是任意字节。"""
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as zf:
        zf.writestr("entry.log", tag)
    return buffer.getvalue()


def _sign_p1_ticket(secret: str, case_id: str, exp: int | None = None) -> str:
    """按 5888 与平台一致的 p1.v1 协议签发测试票据。"""
    payload = {
        "v": 1,
        "cid": case_id,
        "fn": f"{case_id}.zip",
        "exp": exp if exp is not None else int(time.time()) + 600,
        "jti": "test-jti-001",
    }
    encoded = (
        base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
        .decode("ascii")
        .rstrip("=")
    )
    signing_input = f"p1.v1.{encoded}"
    sig = hmac.new(secret.encode("utf-8"), signing_input.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{signing_input}.{sig}"


def _upload_and_archive(
    env: dict,
    case_id: str,
    payload: bytes,
    *,
    headers: dict[str, str] | None = None,
    extra_form: dict[str, str] | None = None,
) -> tuple[str, dict]:
    """执行一次完整的 init -> single chunk -> 同步 process_upload.process 归档流程。

    写口只认票据：这里按 extra_form 表达的业务意图签一张带 channel/tid/sha/
    perm 的 per-task 票据；表单里同名的 upload_source/task_id/force 只作留痕，
    服务端会按票据覆盖它们（SRC-2026-6674）。
    """
    client = env["client"]
    app_mod = env["app_mod"]
    process_mod = env["process_mod"]
    extra_form = dict(extra_form or {})
    sha256 = hashlib.sha256(payload).hexdigest()
    force_requested = str(extra_form.get("force") or "").strip().lower() in ("1", "true", "yes")
    ticket_headers = env["write_headers"](
        case_id,
        filename=f"{case_id}.zip",
        channel="p2_relay" if extra_form.get("upload_source") == "p2_relay" else "p1_ticket",
        task_id=extra_form.get("task_id"),
        permissions=["upload", "force"] if force_requested else ["upload"],
        expected_sha256=sha256,
    )
    merged_headers = {**ticket_headers, **(headers or {})}

    dispatched: list[str] = []
    original_popen = app_mod.subprocess.Popen

    def fake_popen(cmd, **_kwargs):
        dispatched.append(cmd[-1])

    app_mod.subprocess.Popen = fake_popen
    try:
        form = {
            "filename": f"{case_id}.zip",
            "file_size": str(len(payload)),
            "sha256": sha256,
        }
        if extra_form:
            form.update(extra_form)
        init_resp = client.post("/init_upload", data=form, headers=merged_headers)
        assert init_resp.status_code == 200, init_resp.get_data(as_text=True)
        upload_id = init_resp.get_json()["upload_id"]

        chunk_resp = client.post(
            "/upload_chunk",
            data={
                "upload_id": upload_id,
                "chunk_index": "0",
                "chunk_total": "1",
                "chunk": (io.BytesIO(payload), "chunk0.bin"),
            },
            headers=merged_headers,
        )
        assert chunk_resp.status_code == 200
        assert chunk_resp.get_json()["status"] == "complete"
        assert dispatched == [upload_id]
    finally:
        app_mod.subprocess.Popen = original_popen

    assert process_mod.process(upload_id) is True
    return upload_id, init_resp.get_json()


def test_empty_case_status_and_trace_propagation(log_server_env: dict) -> None:
    """全新空白工单应返回空归档、空会话、全 0 汇总，并透传唯一调用链。"""
    client = log_server_env["client"]
    resp = client.get(
        "/case_status?case_id=Q2026112800001",
        headers={"X-Request-ID": "trace-empty-001"},
    )
    assert resp.status_code == 200
    assert resp.headers["X-Request-ID"] == "trace-empty-001"
    assert resp.headers["X-Trace-ID"] == "trace-empty-001"

    data = resp.get_json()
    assert data["case_id"] == "Q2026112800001"
    assert data["trace_id"] == "trace-empty-001"
    assert data["checked_at"].endswith("+00:00")
    assert data["archives"] == []
    assert data["sessions"] == []
    assert data["summary"] == {
        "has_archive": False,
        "archive_count": 0,
        "active_upload_count": 0,
        "processing_count": 0,
        "stalled_count": 0,
        "failed_session_count": 0,
    }


def test_multi_archive_metadata_preserved_across_rename(log_server_env: dict) -> None:
    """同一工单多任务归档：旧包改名加时间戳后，sha256/upload_source/task_id/archive_bind_key 均严格保持不变。"""
    case_id = "Q2026112800002"
    first_bytes = _zip_payload(b"first-task-log-archive-payload")
    second_bytes = _zip_payload(b"second-task-log-archive-payload-different")
    first_sha = hashlib.sha256(first_bytes).hexdigest()
    second_sha = hashlib.sha256(second_bytes).hexdigest()

    # 第一次：页面自报 upload_source=web_manual，服务端必须按票据通道
    # 覆盖成 p1_ticket（SRC-2026-6674：客户端自报字段不参与来源判定）。
    uid1, _ = _upload_and_archive(
        log_server_env,
        case_id,
        first_bytes,
        headers={"X-Request-ID": "trace-manual-1"},
        extra_form={"upload_source": "web_manual"},
    )
    # 稍微前调 mtime 确保排序确定
    canonical_file = log_server_env["upload_dir"] / case_id / f"{case_id}.zip"
    older_ts = time.time() - 120
    os.utime(canonical_file, (older_ts, older_ts))
    # 同步刷新 .digests.json 中第一份的 mtime_ns 以模拟真实前序落盘
    cache = log_server_env["archive_index"].load_cache(str(canonical_file.parent))
    cache[f"{case_id}.zip"]["mtime_ns"] = canonical_file.stat().st_mtime_ns
    log_server_env["archive_index"].save_cache(str(canonical_file.parent), cache)

    before_resp = log_server_env["client"].get(f"/case_status?case_id={case_id}")
    assert before_resp.status_code == 200
    first_bind_key = before_resp.get_json()["archives"][0]["archive_bind_key"]
    assert first_bind_key == f"sha256:{first_sha}"

    # 第二次：平台 P2 中转上传不同内容
    uid2, _ = _upload_and_archive(
        log_server_env,
        case_id,
        second_bytes,
        headers={"X-Request-ID": "trace-p2-2"},
        extra_form={"upload_source": "p2_relay", "task_id": "task-uuid-002", "force": "1"},
    )

    resp = log_server_env["client"].get(f"/case_status?case_id={case_id}")
    assert resp.status_code == 200
    body = resp.get_json()
    assert body["summary"]["has_archive"] is True
    assert body["summary"]["archive_count"] == 2
    assert len(body["archives"]) == 2

    newest, older = body["archives"][0], body["archives"][1]
    assert newest["stored_name"] == f"{case_id}.zip"
    assert newest["sha256"] == second_sha
    assert newest["upload_source"] == "p2_relay"
    assert newest["upload_id"] == uid2
    assert newest["task_id"] == "task-uuid-002"
    assert newest["archive_bind_key"] == f"sha256:{second_sha}"

    # 旧包改名后 metadata 与 archive_bind_key 均保持不变
    assert older["stored_name"].startswith(f"{case_id}-") and older["stored_name"].endswith(".zip")
    assert older["sha256"] == first_sha
    assert older["upload_source"] == "p1_ticket"
    assert older["upload_id"] == uid1
    assert older["archive_bind_key"] == first_bind_key

    # /archive_status 应 O(1) 返回最新归档的 sha256 与 upload_source
    arch_resp = log_server_env["client"].get(f"/archive_status?filename={case_id}.zip")
    assert arch_resp.status_code == 200
    arch_data = arch_resp.get_json()
    assert arch_data["sha256"] == second_sha
    assert arch_data["upload_source"] == "p2_relay"
    assert arch_data["task_id"] == "task-uuid-002"
    assert arch_data["archive_bind_key"] == f"sha256:{second_sha}"
    assert arch_data["archived_on_disk"] is True
    assert "target_path" not in arch_data


def test_upload_progress_archive_fallback_returns_cached_sha256(log_server_env: dict) -> None:
    """会话被清理后，/upload_progress 兜底归档应 O(1) 带出 digest.sha256 且不暴露宿主机绝对路径。"""
    case_id = "Q2026112800003"
    payload = _zip_payload(b"archive-fallback-digest-test")
    expected_sha = hashlib.sha256(payload).hexdigest()
    uid, _ = _upload_and_archive(log_server_env, case_id, payload)

    # 模拟 24h 后 session_reaper 删掉会话 JSON
    (log_server_env["session_dir"] / f"{uid}.json").unlink()

    resp = log_server_env["client"].get(f"/upload_progress?filename={case_id}.zip")
    assert resp.status_code == 200
    data = resp.get_json()
    assert data["found"] is True
    assert data["status"] == "done"
    assert data["progress"] == 100
    assert data["archived_on_disk"] is True
    assert data["stored_name"] == f"{case_id}.zip"
    assert "target_path" not in data
    assert data["digest"] == {"sha256": expected_sha, "size": len(payload)}


def test_stalled_processing_failed_sessions_and_readonly_invariance(log_server_env: dict) -> None:
    """覆盖 uploading 停滞（P1 静默丢包）、pending 合片中、failed 失败以及严格只读不删过期会话。"""
    case_id = "Q2026112800004"
    filename = f"{case_id}.zip"
    session_dir: Path = log_server_env["session_dir"]
    now = datetime.now()

    def write_session(uid: str, doc: dict) -> None:
        (session_dir / f"{uid}.json").write_text(json.dumps(doc), encoding="utf-8")

    # 1. 活跃且正常上传中（idle 10s < 300s）
    write_session(
        "sess-active",
        {
            "upload_id": "sess-active",
            "filename": filename,
            "file_size": 1000,
            "uploaded_size": 400,
            "chunks": {"0": "/tmp/c0"},
            "chunk_total": 2,
            "status": "uploading",
            "upload_source": "acli_direct",
            "start_time": time.time() - 60,
            "last_updated": (now - timedelta(seconds=10)).isoformat(),
        },
    )
    # 2. P1 静默丢包停滞会话（idle 600s >= 300s）
    write_session(
        "sess-stalled",
        {
            "upload_id": "sess-stalled",
            "filename": filename,
            "file_size": 1000,
            "uploaded_size": 200,
            "chunks": {"0": "/tmp/c0"},
            "chunk_total": 2,
            "status": "uploading",
            "upload_source": "p1_ticket",
            "start_time": time.time() - 700,
            "last_updated": (now - timedelta(seconds=600)).isoformat(),
        },
    )
    # 3. 合片处理中（pending，idle 30s < 1800s）
    write_session(
        "sess-pending",
        {
            "upload_id": "sess-pending",
            "filename": filename,
            "file_size": 1000,
            "uploaded_size": 1000,
            "chunks": {"0": "/tmp/c0", "1": "/tmp/c1"},
            "chunk_total": 2,
            "status": "pending",
            "upload_source": "p2_relay",
            "start_time": time.time() - 120,
            "last_updated": (now - timedelta(seconds=30)).isoformat(),
        },
    )
    # 4. 失败会话
    write_session(
        "sess-failed",
        {
            "upload_id": "sess-failed",
            "filename": filename,
            "file_size": 1000,
            "uploaded_size": 1000,
            "chunks": {"0": "/tmp/c0"},
            "chunk_total": 1,
            "status": "failed",
            "error": "合片大小不符",
            "upload_source": "p2_relay",
            "start_time": time.time() - 300,
            "last_updated": (now - timedelta(seconds=250)).isoformat(),
        },
    )
    # 5. 已超过 24h 的过期会话：只读接口必须跳过它但绝不能删除文件
    write_session(
        "sess-expired",
        {
            "upload_id": "sess-expired",
            "filename": filename,
            "file_size": 1000,
            "uploaded_size": 100,
            "chunks": {"0": "/tmp/c0"},
            "chunk_total": 2,
            "status": "uploading",
            "start_time": time.time() - 90000,
            "last_updated": (now - timedelta(hours=30)).isoformat(),
        },
    )

    before_files = {
        p.name: hashlib.sha256(p.read_bytes()).hexdigest()
        for p in sorted(session_dir.iterdir())
    }

    resp = log_server_env["client"].get(f"/case_status?case_id={case_id}")
    assert resp.status_code == 200
    data = resp.get_json()

    assert data["summary"] == {
        "has_archive": False,
        "archive_count": 0,
        "active_upload_count": 2,
        "processing_count": 1,
        "stalled_count": 1,
        "failed_session_count": 1,
    }
    by_id = {s["upload_id"]: s for s in data["sessions"]}
    assert "sess-expired" not in by_id
    assert by_id["sess-active"]["stalled"] is False
    assert by_id["sess-active"]["progress"] == 40
    assert by_id["sess-stalled"]["stalled"] is True
    assert by_id["sess-stalled"]["idle_seconds"] >= 595
    assert by_id["sess-pending"]["status"] == "pending"
    assert by_id["sess-pending"]["stalled"] is False
    assert by_id["sess-failed"]["error"] == "合片大小不符"

    # 严格只读验证：目录内容与每个文件字节完全未变
    after_files = {
        p.name: hashlib.sha256(p.read_bytes()).hexdigest()
        for p in sorted(session_dir.iterdir())
    }
    assert after_files == before_files


def test_batch_case_status_and_limits(log_server_env: dict) -> None:
    """批量查询去重保序、返回各自状态，并拒绝超限与非法工单号。"""
    client = log_server_env["client"]
    c1, c2 = "Q2026112800011", "Q2026112800012"
    _upload_and_archive(
        log_server_env, c1, _zip_payload(b"batch-case-1-data"), extra_form={"upload_source": "p2_relay"}
    )

    resp = client.post("/cases/status/batch", json={"case_ids": [c1, c2, c1]})
    assert resp.status_code == 200
    body = resp.get_json()
    assert body["count"] == 2
    assert set(body["items"].keys()) == {c1, c2}
    assert body["items"][c1]["summary"]["has_archive"] is True
    assert body["items"][c2]["summary"]["has_archive"] is False

    # 超出 50 个工单返回 400
    too_many = [f"Q20261128{i:05d}" for i in range(51)]
    over_resp = client.post("/cases/status/batch", json={"case_ids": too_many})
    assert over_resp.status_code == 400

    # 空列表或非法 JSON 返回 400
    assert client.post("/cases/status/batch", json={"case_ids": []}).status_code == 400
    assert client.post("/cases/status/batch", data="not-json").status_code == 400
    assert client.post("/cases/status/batch", json={"case_ids": [c1, "../etc"]}).status_code == 400


def test_security_auth_and_path_traversal_guards(log_server_env: dict) -> None:
    """安全验证：fail-closed、票据防跨工单越权、写口只认票据、阻断目录穿越。"""
    app_mod = log_server_env["app_mod"]
    client = log_server_env["client"]        # 默认携带服务端读口令
    anon = log_server_env["anon_client"]     # 真正无任何凭据
    bearer = log_server_env["bearer"]

    c1, c2 = "Q2026112800021", "Q2026112800022"
    p1_ticket_c1 = log_server_env["issue_ticket"](
        c1, channel="p1_ticket", permissions=["upload"]
    )

    # 1. 无凭据访问 /case_status 与 /cases/status/batch 一律 401；
    #    ?token= 已被废弃，即便值正确也不能当凭据。
    assert anon.get(f"/case_status?case_id={c1}").status_code == 401
    assert anon.post("/cases/status/batch", json={"case_ids": [c1]}).status_code == 401
    assert anon.get(
        f"/case_status?case_id={c1}&token={log_server_env['global_token']}"
    ).status_code == 401

    # 2. P1 票据可查自身工单 /case_status
    ok_resp = client.get(f"/case_status?case_id={c1}", headers=bearer(p1_ticket_c1))
    assert ok_resp.status_code == 200

    # 3. P1 票据跨工单查询被拒绝（401 filename_mismatch）
    cross_resp = client.get(f"/case_status?case_id={c2}", headers=bearer(p1_ticket_c1))
    assert cross_resp.status_code == 401
    assert cross_resp.get_json()["reason"] == "filename_mismatch"

    # 4. P1 票据访问批量接口被拒绝（403）
    batch_p1_resp = client.post(
        "/cases/status/batch", json={"case_ids": [c1]}, headers=bearer(p1_ticket_c1)
    )
    assert batch_p1_resp.status_code == 403
    assert batch_p1_resp.get_json()["reason"] == "batch_requires_global_token"

    # 5. 全局 Bearer 只读：读口正常，写口一律拒绝
    global_headers = log_server_env["read_headers"]
    assert client.get(f"/case_status?case_id={c2}", headers=global_headers).status_code == 200
    assert (
        client.post("/cases/status/batch", json={"case_ids": [c1, c2]}, headers=global_headers).status_code
        == 200
    )
    write_with_global = client.post(
        "/init_upload",
        data={"filename": f"{c1}.zip", "file_size": "16", "sha256": "a" * 64},
        headers=global_headers,
    )
    assert write_with_global.status_code == 403
    assert write_with_global.get_json()["reason"] == "p1_ticket_required"

    # 6. 路径穿越与非法工单号全部 400（含 URL 编码换行注入 %0A）
    for bad in ("../../etc", "Q1899010100001", "Q2026112800021\n", "Q2026112800021/x", "bad"):
        bad_resp = client.get("/case_status", query_string={"case_id": bad}, headers=global_headers)
        assert bad_resp.status_code == 400, f"应拒绝非法 case_id={bad!r}"

    # 7. 写口来源完全由票据派生：表单伪造 upload_source/task_id 一律被覆盖
    init_resp = client.post(
        "/init_upload",
        data={
            "filename": f"{c1}.zip",
            "file_size": "16",
            "sha256": "a" * 64,
            "upload_source": "web_manual",
            "task_id": "forged-task",
        },
        headers=bearer(p1_ticket_c1),
    )
    assert init_resp.status_code == 200
    uid = init_resp.get_json()["upload_id"]
    sess_doc = json.loads((log_server_env["session_dir"] / f"{uid}.json").read_text(encoding="utf-8"))
    # 票据带 chn=p1_ticket 但无 tid：服务端只认票据通道，绝不采信表单自报值。
    assert sess_doc["upload_source"] == "p1_ticket"
    assert sess_doc["task_id"] is None
    assert sess_doc["status"] == "uploading"
    assert sess_doc["declared_sha256"] == "a" * 64
    assert sess_doc["allow_replace"] is False

    # 8. 票据密钥缺失时：带 p1.v1. 票据的写口仍 fail-closed 503，读口 401；
    #    无票据也无滑块令牌的写口返回 403 captcha_required。
    saved_secret = app_mod.P1_TICKET_SECRET
    app_mod.P1_TICKET_SECRET = ""
    try:
        assert anon.post(
            "/init_upload",
            data={"filename": f"{c1}.zip", "file_size": "16"},
            headers=bearer(p1_ticket_c1),
        ).status_code == 503
        no_captcha = anon.post(
            "/init_upload", data={"filename": f"{c1}.zip", "file_size": "16"}
        )
        assert no_captcha.status_code == 403
        assert no_captcha.get_json()["reason"] == "captcha_required"
        assert anon.get(f"/case_status?case_id={c1}").status_code == 401
    finally:
        app_mod.P1_TICKET_SECRET = saved_secret


def test_init_upload_force_requires_ticket_permission(log_server_env: dict) -> None:
    """表单 force=1 不能替代票据 perm=force（SRC-2026-6674）。"""
    client = log_server_env["client"]
    case_id = "Q2026120300101"
    headers = log_server_env["write_headers"](
        case_id,
        filename=f"{case_id}.zip",
        permissions=["upload"],
        expected_sha256="a" * 64,
    )
    resp = client.post(
        "/init_upload",
        data={
            "filename": f"{case_id}.zip",
            "file_size": "16",
            "sha256": "a" * 64,
            "force": "1",
        },
        headers=headers,
    )
    assert resp.status_code == 403
    assert resp.get_json()["reason"] == "force_not_permitted"


def test_init_upload_rejects_sha_conflict_and_missing_sha(log_server_env: dict) -> None:
    """票据 sha 优先且与表单冲突时拒绝；没有声明摘要一律不发会话。"""
    client = log_server_env["client"]
    case_id = "Q2026120300102"
    conflicting = log_server_env["write_headers"](
        case_id, filename=f"{case_id}.zip", expected_sha256="a" * 64
    )
    conflict_resp = client.post(
        "/init_upload",
        data={"filename": f"{case_id}.zip", "file_size": "16", "sha256": "b" * 64},
        headers=conflicting,
    )
    assert conflict_resp.status_code == 403
    assert conflict_resp.get_json()["reason"] == "sha256_mismatch"

    no_sha = log_server_env["write_headers"](case_id, filename=f"{case_id}.zip")
    missing_resp = client.post(
        "/init_upload",
        data={"filename": f"{case_id}.zip", "file_size": "16"},
        headers=no_sha,
    )
    assert missing_resp.status_code == 400
    assert missing_resp.get_json()["error"] == "sha256_required"


def test_process_rejects_non_zip_even_with_matching_sha(log_server_env: dict) -> None:
    """摘要相符也不接受非 zip 容器；归档规范名不能被垃圾字节占用。"""
    client = log_server_env["client"]
    process_mod = log_server_env["process_mod"]
    case_id = "Q2026120300103"
    payload = b"pentest 2026-12-09 not a zip"
    digest = hashlib.sha256(payload).hexdigest()
    headers = log_server_env["write_headers"](
        case_id,
        filename=f"{case_id}.zip",
        channel="p2_relay",
        permissions=["upload"],
        expected_sha256=digest,
    )

    dispatched: list[str] = []
    original_popen = log_server_env["app_mod"].subprocess.Popen

    def fake_popen(args, **kwargs):
        dispatched.append(args[-1] if isinstance(args, (list, tuple)) else str(args))
        return io.StringIO()

    log_server_env["app_mod"].subprocess.Popen = fake_popen
    try:
        init_resp = client.post(
            "/init_upload",
            data={"filename": f"{case_id}.zip", "file_size": str(len(payload)), "sha256": digest},
            headers=headers,
        )
        assert init_resp.status_code == 200
        upload_id = init_resp.get_json()["upload_id"]
        chunk_resp = client.post(
            "/upload_chunk",
            data={
                "upload_id": upload_id,
                "chunk_index": "0",
                "chunk_total": "1",
                "chunk": (io.BytesIO(payload), "chunk0.bin"),
            },
            headers=headers,
        )
        assert chunk_resp.status_code == 200
        assert chunk_resp.get_json()["status"] == "complete"
        assert process_mod.process(upload_id) is False
    finally:
        log_server_env["app_mod"].subprocess.Popen = original_popen

    session_doc = json.loads(
        (log_server_env["session_dir"] / f"{upload_id}.json").read_text(encoding="utf-8")
    )
    assert session_doc["status"] == "failed"
    assert "不是 zip" in session_doc["error"]
    assert not (log_server_env["upload_dir"] / case_id / f"{case_id}.zip").exists()


def _solve_slider_captcha(anon_client, app_mod) -> dict[str, str]:
    """辅助函数：请求滑块题并解出真实目标位置，换取 X-Web-Upload-Token 头。"""
    import slider_captcha

    chal_resp = anon_client.get("/web/captcha")
    assert chal_resp.status_code == 200
    chal = chal_resp.get_json()
    assert chal["bg_image"].startswith("data:image/png;base64,")
    assert chal["piece_image"].startswith("data:image/png;base64,")

    claims, err = slider_captcha._verify(
        chal["challenge_token"],
        slider_captcha.CHALLENGE_PREFIX,
        app_mod._web_captcha_secret(),
    )
    assert claims is not None and err == ""
    target_x = claims["tx"]

    verify_resp = anon_client.post(
        "/web/captcha/verify",
        json={
            "challenge_token": chal["challenge_token"],
            "x": target_x,
            "duration_ms": 480,
            "track": [[0, 0], [target_x // 2, 220], [target_x, 480]],
        },
    )
    assert verify_resp.status_code == 200
    web_token = verify_resp.get_json()["web_token"]
    assert web_token.startswith(slider_captcha.WEB_TOKEN_PREFIX)
    return {"X-Web-Upload-Token": web_token}


def test_web_manual_upload_without_ticket_and_sha256(log_server_env: dict) -> None:
    """5888 首页免票据手动上传：通过滑块拼图验证后，无需 sha256 也能完成 precheck → init → chunk → status → 归档。"""
    anon = log_server_env["anon_client"]
    app_mod = log_server_env["app_mod"]
    process_mod = log_server_env["process_mod"]
    case_id = "Q2026121800001"
    payload = _zip_payload(b"web-manual-archive-content")

    # 1. 首页 HTML 包含滑块验证模态框、不包含票据输入框、不泄露全局读口令
    home_resp = anon.get("/")
    assert home_resp.status_code == 200
    html = home_resp.get_data(as_text=True)
    assert 'id="captchaBackdrop"' in html
    assert 'id="uploadTicket"' not in html
    assert "一次性上传票据" not in html
    assert "13位数字" not in html
    assert "Qxxxxxxxxxxxxx" not in html
    assert log_server_env["global_token"] not in html

    # 1.5 未过滑块验证直接调写口一律 403 captcha_required
    blocked_pre = anon.post(
        "/precheck",
        data={"filename": f"{case_id}.zip", "file_size": str(len(payload))},
    )
    assert blocked_pre.status_code == 403
    assert blocked_pre.get_json()["reason"] == "captcha_required"

    web_headers = _solve_slider_captcha(anon, app_mod)

    # 2. precheck 携带滑块令牌且不传 sha256
    pre_resp = anon.post(
        "/precheck",
        data={"filename": f"{case_id}.zip", "file_size": str(len(payload))},
        headers=web_headers,
    )
    assert pre_resp.status_code == 200
    assert pre_resp.get_json()["found"] is False

    # 3. init_upload -> upload_chunk -> process -> upload_status 全程携带滑块令牌
    dispatched: list[str] = []
    original_popen = app_mod.subprocess.Popen

    def fake_popen(args, **kwargs):
        dispatched.append(args[-1] if isinstance(args, (list, tuple)) else str(args))
        return io.StringIO()

    app_mod.subprocess.Popen = fake_popen
    try:
        init_resp = anon.post(
            "/init_upload",
            data={"filename": f"{case_id}.zip", "file_size": str(len(payload))},
            headers=web_headers,
        )
        assert init_resp.status_code == 200
        upload_id = init_resp.get_json()["upload_id"]

        chunk_resp = anon.post(
            "/upload_chunk",
            data={
                "upload_id": upload_id,
                "chunk_index": "0",
                "chunk_total": "1",
                "chunk": (io.BytesIO(payload), "chunk0.bin"),
            },
            headers=web_headers,
        )
        assert chunk_resp.status_code == 200
        assert chunk_resp.get_json()["status"] == "complete"
        assert process_mod.process(upload_id) is True

        status_resp = anon.get(f"/upload_status/{upload_id}", headers=web_headers)
        assert status_resp.status_code == 200
        assert status_resp.get_json()["status"] == "done"
    finally:
        app_mod.subprocess.Popen = original_popen

    session_doc = json.loads(
        (log_server_env["session_dir"] / f"{upload_id}.json").read_text(encoding="utf-8")
    )
    assert session_doc["upload_source"] == "web_manual"
    assert session_doc["auth_jti"] == ""
    assert (log_server_env["upload_dir"] / case_id / f"{case_id}.zip").is_file()


def test_web_manual_cannot_hijack_ticket_session(log_server_env: dict) -> None:
    """对抗性校验：持滑块令牌的 web_manual 请求也不能读写或接管 P1/P2 票据创建的上传会话。"""
    client = log_server_env["client"]
    anon = log_server_env["anon_client"]
    app_mod = log_server_env["app_mod"]
    case_id = "Q2026121800002"
    payload = _zip_payload(b"ticket-protected-content")
    digest = hashlib.sha256(payload).hexdigest()
    headers = log_server_env["write_headers"](
        case_id,
        filename=f"{case_id}.zip",
        channel="p2_relay",
        permissions=["upload"],
        expected_sha256=digest,
    )

    init_resp = client.post(
        "/init_upload",
        data={
            "filename": f"{case_id}.zip",
            "file_size": str(len(payload)),
            "sha256": digest,
            "client_mtime": "1700000000",
        },
        headers=headers,
    )
    assert init_resp.status_code == 200
    upload_id = init_resp.get_json()["upload_id"]

    web_headers = _solve_slider_captcha(anon, app_mod)

    # 1. web_manual 令牌不能向票据会话写入分片
    chunk_resp = anon.post(
        "/upload_chunk",
        data={
            "upload_id": upload_id,
            "chunk_index": "0",
            "chunk_total": "1",
            "chunk": (io.BytesIO(payload), "chunk0.bin"),
        },
        headers=web_headers,
    )
    assert chunk_resp.status_code == 403
    assert chunk_resp.get_json()["reason"] == "ticket_required"

    # 2. web_manual 令牌不能查询票据会话状态
    status_resp = anon.get(f"/upload_status/{upload_id}", headers=web_headers)
    assert status_resp.status_code == 403
    assert status_resp.get_json()["reason"] == "ticket_required"

    # 3. web_manual 令牌同文件 init 续传不能接管票据会话
    hijack_init = anon.post(
        "/init_upload",
        data={
            "filename": f"{case_id}.zip",
            "file_size": str(len(payload)),
            "client_mtime": "1700000000",
        },
        headers=web_headers,
    )
    assert hijack_init.status_code == 403 or hijack_init.get_json()["upload_id"] != upload_id


def test_slider_captcha_adversarial_guards(log_server_env: dict) -> None:
    """对抗性校验：滑块位置偏差、机器瞬移、挑战重放、跨 IP 复用及越权读口全部被拒。"""
    anon = log_server_env["anon_client"]
    app_mod = log_server_env["app_mod"]
    import slider_captcha

    # 1. 位置偏差过大失败，且该挑战随即作废（不可重放）
    chal1 = anon.get("/web/captcha").get_json()
    claims1, _ = slider_captcha._verify(
        chal1["challenge_token"],
        slider_captcha.CHALLENGE_PREFIX,
        app_mod._web_captcha_secret(),
    )
    wrong_resp = anon.post(
        "/web/captcha/verify",
        json={
            "challenge_token": chal1["challenge_token"],
            "x": claims1["tx"] + 30,
            "duration_ms": 500,
            "track": [[0, 0], [50, 200], [100, 500]],
        },
    )
    assert wrong_resp.status_code == 403
    assert wrong_resp.get_json()["reason"] == "position_mismatch"

    replay_resp = anon.post(
        "/web/captcha/verify",
        json={
            "challenge_token": chal1["challenge_token"],
            "x": claims1["tx"],
            "duration_ms": 500,
            "track": [[0, 0], [50, 200], [claims1["tx"], 500]],
        },
    )
    assert replay_resp.status_code == 403
    assert replay_resp.get_json()["reason"] == "challenge_reused"

    # 2. 机器瞬移（duration_ms < 120）或无轨迹拒绝
    chal2 = anon.get("/web/captcha").get_json()
    claims2, _ = slider_captcha._verify(
        chal2["challenge_token"],
        slider_captcha.CHALLENGE_PREFIX,
        app_mod._web_captcha_secret(),
    )
    fast_resp = anon.post(
        "/web/captcha/verify",
        json={
            "challenge_token": chal2["challenge_token"],
            "x": claims2["tx"],
            "duration_ms": 30,
            "track": [[0, 0], [claims2["tx"], 30]],
        },
    )
    assert fast_resp.status_code == 403
    assert fast_resp.get_json()["reason"] == "invalid_behavior"

    # 3. 拿到合法 web_manual 令牌后，不能越权读 /case_status，且跨 IP 不可用
    web_headers = _solve_slider_captcha(anon, app_mod)
    assert anon.get("/case_status?case_id=Q2026121800001", headers=web_headers).status_code == 401
    cross_ip = anon.post(
        "/precheck",
        data={"filename": "Q2026121800001.zip", "file_size": "128"},
        headers=web_headers,
        environ_base={"REMOTE_ADDR": "10.99.99.99"},
    )
    assert cross_ip.status_code == 403
    assert cross_ip.get_json()["reason"] == "captcha_required"


def _upload_with_headers(client, app_mod, process_mod, headers, filename: str, payload: bytes, extra_form=None):
    """辅助函数：执行 init → chunk → process 完整归档并返回 upload_id。"""
    data = {"filename": filename, "file_size": str(len(payload))}
    if extra_form:
        data.update(extra_form)
    original_popen = app_mod.subprocess.Popen
    app_mod.subprocess.Popen = lambda args, **kwargs: io.StringIO()
    try:
        init_resp = client.post("/init_upload", data=data, headers=headers)
        assert init_resp.status_code == 200, init_resp.get_data(as_text=True)
        upload_id = init_resp.get_json()["upload_id"]
        chunk_resp = client.post(
            "/upload_chunk",
            data={
                "upload_id": upload_id,
                "chunk_index": "0",
                "chunk_total": "1",
                "chunk": (io.BytesIO(payload), "chunk0.bin"),
            },
            headers=headers,
        )
        assert chunk_resp.status_code == 200
        assert chunk_resp.get_json()["status"] == "complete"
        assert process_mod.process(upload_id) is True
        return upload_id
    finally:
        app_mod.subprocess.Popen = original_popen


def test_web_manual_reupload_different_content_archives_old(log_server_env: dict) -> None:
    """5888 手动上传不同内容新包（免弹窗、不传 force=1）应直接允许，旧包改戳保留、新包占规范名。"""
    anon = log_server_env["anon_client"]
    app_mod = log_server_env["app_mod"]
    process_mod = log_server_env["process_mod"]
    case_id = "Q2026122100001"
    filename = f"{case_id}.zip"
    payload_old = _zip_payload(b"yesterday-archive-content")
    payload_new = _zip_payload(b"today-larger-archive-content-0123456789")
    sha_old = hashlib.sha256(payload_old).hexdigest()
    sha_new = hashlib.sha256(payload_new).hexdigest()

    web_headers = _solve_slider_captcha(anon, app_mod)
    _upload_with_headers(anon, app_mod, process_mod, web_headers, filename, payload_old)

    # 第二次不传 force=1，直接上传不同内容新包
    uid2 = _upload_with_headers(anon, app_mod, process_mod, web_headers, filename, payload_new)
    sess2 = json.loads((log_server_env["session_dir"] / f"{uid2}.json").read_text(encoding="utf-8"))
    assert sess2["allow_replace"] is True
    assert sess2["status"] == "done"

    case_dir = log_server_env["upload_dir"] / case_id
    zips = sorted(p.name for p in case_dir.glob("*.zip"))
    assert len(zips) == 2
    assert filename in zips
    stamped = [n for n in zips if n != filename][0]
    assert hashlib.sha256((case_dir / filename).read_bytes()).hexdigest() == sha_new
    assert hashlib.sha256((case_dir / stamped).read_bytes()).hexdigest() == sha_old

    digests = json.loads((case_dir / ".digests.json").read_text(encoding="utf-8"))
    assert digests[filename]["sha256"] == sha_new
    assert digests[stamped]["sha256"] == sha_old


def test_web_manual_reupload_same_sha256_still_deduped(log_server_env: dict) -> None:
    """5888 手动上传内容完全相同的包（未显式传 force=1）仍由 sha256 判重拦截。"""
    anon = log_server_env["anon_client"]
    app_mod = log_server_env["app_mod"]
    process_mod = log_server_env["process_mod"]
    case_id = "Q2026122100002"
    filename = f"{case_id}.zip"
    payload = _zip_payload(b"duplicate-web-manual-content")
    sha = hashlib.sha256(payload).hexdigest()

    web_headers = _solve_slider_captcha(anon, app_mod)
    _upload_with_headers(anon, app_mod, process_mod, web_headers, filename, payload)

    dup_resp = anon.post(
        "/init_upload",
        data={"filename": filename, "file_size": str(len(payload)), "sha256": sha},
        headers=web_headers,
    )
    assert dup_resp.status_code == 409
    assert dup_resp.get_json()["error"] == "duplicate_archive"


def test_init_upload_ticket_without_force_rejects_canonical_exists(log_server_env: dict) -> None:
    """票据模式无 force 权限且规范名已存在时，/init_upload 提前返回 409，避免白传分片。"""
    client = log_server_env["client"]
    case_id = "Q2026122100003"
    filename = f"{case_id}.zip"
    case_dir = log_server_env["upload_dir"] / case_id
    case_dir.mkdir(parents=True, exist_ok=True)
    existing = _zip_payload(b"existing-canonical-file")
    (case_dir / filename).write_bytes(existing)

    new_payload = _zip_payload(b"different-ticket-upload")
    new_sha = hashlib.sha256(new_payload).hexdigest()
    headers = log_server_env["write_headers"](
        case_id,
        filename=filename,
        permissions=["upload"],
        expected_sha256=new_sha,
    )
    before_sessions = set(log_server_env["session_dir"].glob("*.json"))
    resp = client.post(
        "/init_upload",
        data={"filename": filename, "file_size": str(len(new_payload)), "sha256": new_sha},
        headers=headers,
    )
    assert resp.status_code == 409
    body = resp.get_json()
    assert body["error"] == "replace_not_permitted"
    assert body["reason"] == "canonical_exists"
    assert body["stored_name"] == filename
    assert set(log_server_env["session_dir"].glob("*.json")) == before_sessions


def test_upload_html_polls_final_archive_status(log_server_env: dict) -> None:
    """首页 HTML 必须轮询真实归档终态，不再在收齐分片后直接提示假成功。"""
    home_resp = log_server_env["anon_client"].get("/")
    assert home_resp.status_code == 200
    html = home_resp.get_data(as_text=True)
    assert "pollFinalArchiveStatus" in html
    assert "文件上传成功，后台处理中" not in html
