"""5888 归档件内容清单（/archive_manifest）单元测试。

覆盖五条边界：
1. 正常包：只读中央目录即得到条目事实；
2. 同工单多包：``stored_name`` 必须精确定位，不能拿最新包背书；
3. 归档不存在：``200 found=false``（不是 404，404 专门表示旧版没有端点）；
4. 目录读不出来：如实回报 ``unreadable``，不伪装成缺失；
5. 参数非法：文件名/改存名一律 400，避免越权读目录。
"""

from __future__ import annotations

import io
import os
import zipfile
from pathlib import Path


def _make_zip(entries: dict[str, bytes]) -> bytes:
    """在内存里构造真实 zip（中央目录可解析，条目内容可校验）。"""
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, payload in entries.items():
            zf.writestr(name, payload)
    return buffer.getvalue()


def _write_archive(upload_dir: Path, case_id: str, stored_name: str, payload: bytes) -> Path:
    case_dir = upload_dir / case_id
    case_dir.mkdir(parents=True, exist_ok=True)
    path = case_dir / stored_name
    path.write_bytes(payload)
    return path


def test_archive_manifest_reports_entries(log_server_env: dict) -> None:
    """正常包应回报条目数、总字节与加密标记，且不读条目内容。"""
    case_id = "Q2026113009001"
    payload = _make_zip({
        "sp_192.168.4.233.tgz": b"a" * 2048,
        "log_list.json": b"[]",
        "_members": b"m",
    })
    _write_archive(log_server_env["upload_dir"], case_id, f"{case_id}.zip", payload)

    resp = log_server_env["client"].get(f"/archive_manifest?filename={case_id}.zip")
    assert resp.status_code == 200
    body = resp.get_json()
    assert body["found"] is True
    assert body["status"] == "inspected"
    assert body["readable"] is True
    assert body["stored_name"] == f"{case_id}.zip"
    assert body["entry_count"] == 3
    assert body["entry_total_bytes"] == 2048 + 2 + 1
    assert body["has_encrypted"] is False
    assert body["entries_capped"] is False
    names = {item["name"] for item in body["entries"]}
    assert names == {"sp_192.168.4.233.tgz", "log_list.json", "_members"}
    assert body["size"] == len(payload)


def test_archive_manifest_pins_stored_name(log_server_env: dict) -> None:
    """同工单两个包时，必须按 stored_name 读，不能返回最新的那个。"""
    case_id = "Q2026113009002"
    old_payload = _make_zip({"old.txt": b"old"})
    new_payload = _make_zip({"new.txt": b"new"})
    old_name = f"{case_id}-20261130101010.zip"
    _write_archive(log_server_env["upload_dir"], case_id, old_name, old_payload)
    newer = _write_archive(log_server_env["upload_dir"], case_id, f"{case_id}.zip", new_payload)
    # 明确把规范名调新，确保"取最新"会选中新包；本用例验证 pinned 时不选它。
    future = os.path.getmtime(newer) + 60
    os.utime(newer, (future, future))

    pinned = log_server_env["client"].get(
        f"/archive_manifest?filename={case_id}.zip&stored_name={old_name}"
    )
    assert pinned.status_code == 200
    pinned_body = pinned.get_json()
    assert pinned_body["stored_name"] == old_name
    assert {item["name"] for item in pinned_body["entries"]} == {"old.txt"}

    latest = log_server_env["client"].get(f"/archive_manifest?filename={case_id}.zip")
    assert latest.get_json()["stored_name"] == f"{case_id}.zip"


def test_archive_manifest_missing_returns_200(log_server_env: dict) -> None:
    """归档不存在必须是 200 + found=false；404 专门留给旧版没有端点。"""
    resp = log_server_env["client"].get(
        "/archive_manifest?filename=Q2026113009003.zip"
    )
    assert resp.status_code == 200
    assert resp.get_json() == {
        "found": False,
        "status": "missing",
        "filename": "Q2026113009003.zip",
        "stored_name": None,
        "size": None,
        "archive_count": 0,
    }


def test_archive_manifest_unreadable_is_not_missing(log_server_env: dict) -> None:
    """包在但目录解析失败要如实回报 unreadable，不能被当成"没有包"。"""
    case_id = "Q2026113009004"
    _write_archive(log_server_env["upload_dir"], case_id, f"{case_id}.zip", b"not-a-zip")

    resp = log_server_env["client"].get(f"/archive_manifest?filename={case_id}.zip")
    assert resp.status_code == 200
    body = resp.get_json()
    assert body["found"] is True
    assert body["status"] == "unreadable"
    assert body["readable"] is False
    assert body["entry_count"] == 0
    assert "central_directory_unreadable" in body["reason"]


def test_archive_manifest_rejects_bad_params(log_server_env: dict) -> None:
    """文件名与改存名都走白名单，防止借参数读其它目录。"""
    client = log_server_env["client"]
    assert client.get("/archive_manifest?filename=../etc/passwd").status_code == 400
    assert client.get(
        "/archive_manifest?filename=Q2026113009005.zip&stored_name=../evil.zip"
    ).status_code == 400
    # 改存名必须属于同一工单
    assert client.get(
        "/archive_manifest?filename=Q2026113009005.zip&stored_name=Q2026113009999.zip"
    ).status_code == 400


def test_archive_manifest_caps_entries(log_server_env: dict) -> None:
    """条目超过上限时只回传前 500 条，但计数与总字节仍是全量。"""
    case_id = "Q2026113009006"
    payload = _make_zip({f"f{i}.txt": b"x" for i in range(510)})
    _write_archive(log_server_env["upload_dir"], case_id, f"{case_id}.zip", payload)

    body = log_server_env["client"].get(f"/archive_manifest?filename={case_id}.zip").get_json()
    assert body["entry_count"] == 510
    assert body["entry_total_bytes"] == 510
    assert len(body["entries"]) == 500
    assert body["entries_capped"] is True


def test_archive_manifest_resolves_by_size(log_server_env: dict) -> None:
    """同工单重采后按体积挑回本任务那一份，而不是取最新的规范名。

    实测形态（Q2026113000831）：旧包被改存成 ``Qxxx-时间戳.zip`` 留在目录里，
    规范名指向更新的第三批次。靠体积才能把历史任务与它自己的包对上。
    """
    case_id = "Q2026113009007"
    old_payload = _make_zip({"sp_192.168.4.10.tgz": b"o" * 300})
    new_payload = _make_zip({"sp_192.168.4.10.tgz": b"n" * 900})
    assert len(old_payload) != len(new_payload)
    old_name = f"{case_id}-20261130101010.zip"
    _write_archive(log_server_env["upload_dir"], case_id, old_name, old_payload)
    newer = _write_archive(log_server_env["upload_dir"], case_id, f"{case_id}.zip", new_payload)
    future = os.path.getmtime(newer) + 60
    os.utime(newer, (future, future))

    resp = log_server_env["client"].get(
        f"/archive_manifest?filename={case_id}.zip&size={len(old_payload)}"
    )
    assert resp.status_code == 200
    body = resp.get_json()
    assert body["found"] is True
    assert body["stored_name"] == old_name
    assert body["size"] == len(old_payload)
    assert {item["name"] for item in body["entries"]} == {"sp_192.168.4.10.tgz"}


def test_archive_manifest_size_mismatch_is_not_missing(log_server_env: dict) -> None:
    """体积对不上 = 本任务产物已被覆盖，与"归档没到"分开回报，且不借用最新包。"""
    case_id = "Q2026113009008"
    payload = _make_zip({"a.txt": b"a" * 100})
    _write_archive(log_server_env["upload_dir"], case_id, f"{case_id}.zip", payload)

    body = log_server_env["client"].get(
        f"/archive_manifest?filename={case_id}.zip&size={len(payload) + 7}"
    ).get_json()
    assert body["found"] is False
    assert body["status"] == "size_mismatch"
    assert body["archive_count"] == 1
    assert body["size"] == len(payload) + 7


def test_archive_manifest_size_at_least_mode(log_server_env: dict) -> None:
    """节点观测体积可能停在 zip 收尾前，``at_least`` 允许归档件更大，但要取最接近的。"""
    case_id = "Q2026113009009"
    payload = _make_zip({"a.txt": b"a" * 400})
    _write_archive(log_server_env["upload_dir"], case_id, f"{case_id}.zip", payload)

    ok = log_server_env["client"].get(
        f"/archive_manifest?filename={case_id}.zip&size={len(payload) - 10}&size_mode=at_least"
    ).get_json()
    assert ok["found"] is True and ok["status"] == "inspected"

    too_big = log_server_env["client"].get(
        f"/archive_manifest?filename={case_id}.zip&size={len(payload) + 10}&size_mode=at_least"
    ).get_json()
    assert too_big["found"] is False
    assert too_big["status"] == "size_mismatch"


def test_archive_manifest_at_least_prefers_closest(log_server_env: dict) -> None:
    """同工单两次交付相隔数分钟时，``at_least`` 必须取最接近观测值的包。

    实测 Q2026112000399：03:15 交付 145,956,186 B，03:19 又交付 146,929,410 B。
    取"最新更大包"会把后一次交付的包记到前一个任务名下，取最小才各归各位。
    """
    case_id = "Q2026113009011"
    old_payload = _make_zip({"old.txt": b"o" * 500})
    new_payload = _make_zip({"new.txt": b"n" * 900})
    old_name = f"{case_id}-20261120031535.zip"
    _write_archive(log_server_env["upload_dir"], case_id, old_name, old_payload)
    newer = _write_archive(log_server_env["upload_dir"], case_id, f"{case_id}.zip", new_payload)
    future = os.path.getmtime(newer) + 60
    os.utime(newer, (future, future))

    body = log_server_env["client"].get(
        f"/archive_manifest?filename={case_id}.zip&size={len(old_payload)}&size_mode=at_least"
    ).get_json()
    assert body["found"] is True
    assert body["stored_name"] == old_name
    assert body["size"] == len(old_payload)


def test_archive_manifest_rejects_bad_size_params(log_server_env: dict) -> None:
    """体积必须是正整数、模式必须是已知值，拼错要 400 而不是静默降级。"""
    client = log_server_env["client"]
    base = "/archive_manifest?filename=Q2026113009010.zip"
    assert client.get(f"{base}&size=abc").status_code == 400
    assert client.get(f"{base}&size=0").status_code == 400
    assert client.get(f"{base}&size=-5").status_code == 400
    assert client.get(f"{base}&size=10&size_mode=whatever").status_code == 400
