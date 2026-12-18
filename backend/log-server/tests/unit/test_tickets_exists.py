"""`/tickets/exists` 只读工单目录探测接口单元测试。"""

from __future__ import annotations


def test_tickets_exists_requires_global_bearer(log_server_env: dict) -> None:
    """未携带鉴权头时返回 401，单工单 P1 票据返回 403。"""
    resp = log_server_env["anon_client"].get("/tickets/exists?ticket=GQ2026121800001")
    assert resp.status_code == 401

    p1_ticket = log_server_env["issue_ticket"](
        "GQ2026121800001", channel="p1_ticket", permissions=["upload"]
    )
    p1_headers = log_server_env["bearer"](p1_ticket)
    p1_resp = log_server_env["anon_client"].get(
        "/tickets/exists?ticket=GQ2026121800001", headers=p1_headers
    )
    assert p1_resp.status_code == 403


def test_tickets_exists_rejects_invalid_and_traversal_ticket(log_server_env: dict) -> None:
    """非法或路径穿越参数返回 400。"""
    for bad in ("", "..", ".", "a/b", "../etc"):
        resp = log_server_env["client"].get(f"/tickets/exists?ticket={bad}")
        assert resp.status_code == 400, f"expected 400 for {bad!r}"


def test_tickets_exists_checks_directory_and_returns_trace(
    log_server_env: dict, tmp_path, monkeypatch
) -> None:
    """存在目录返回 exists=true，不存在返回 exists=false，并附带 trace_id。"""
    tickets_root = tmp_path / "tickets"
    (tickets_root / "GQ2026121800001").mkdir(parents=True)
    monkeypatch.setattr(log_server_env["app_mod"], "TICKETS_ROOT", str(tickets_root))

    hit = log_server_env["client"].get("/tickets/exists?ticket=GQ2026121800001")
    assert hit.status_code == 200
    hit_json = hit.get_json()
    assert hit_json["exists"] is True
    assert hit_json["ticket"] == "GQ2026121800001"
    assert isinstance(hit_json["trace_id"], str) and len(hit_json["trace_id"]) > 0

    miss = log_server_env["client"].get("/tickets/exists?ticket=GQ2026121899999")
    assert miss.status_code == 200
    assert miss.get_json()["exists"] is False
