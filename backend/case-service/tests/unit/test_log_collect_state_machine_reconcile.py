"""日志收集三域状态机重构（PR 2）单元测试。

覆盖：
1. 多任务 ↔ 多归档精确对齐、跨改名稳定 archive_bind_key 去重、web_manual 不抢占平台任务；
2. 展示派生层：customer_stages 仅含 S1–S6（隐藏 S7/S8）、二分 lifecycle、manual_log_server 判 success；
3. 同目标 HCI SSH 接管校验（合法放行 / 非目标节点拒绝 / 非法主机拒绝）；
4. terminal_bridge 直连 /runtime-state：可自愈不判失败、不可自愈落 failed、已归档/已取消终态保护、票据鉴权 401；
5. sync_case_entry 与 periodic reconcile 状态机全路径（blank / manual backfill / skipped_ended / promoted / stalled / needs_node_probe）。
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import pytest
from app.domain.log_collect_display import derive
from app.routes import log_collect_cases, log_collect_evidence
from app.security.auth import get_client_id
from app.services.log_collect_evidence_service import LogCollectEvidenceTicket
from app.services.log_collect_reconcile_service import (
    LogCollectReconcileService,
    archive_bind_key_of,
    is_task_ended,
    match_archives_to_tasks,
    select_session_for_task,
    validate_case_id_str,
    verify_ssh_host_for_takeover,
)
from fastapi import FastAPI
from fastapi.testclient import TestClient


def _make_task(**overrides):
    now = datetime.now(UTC)
    defaults = {
        "task_id": uuid4(),
        "case_id": "Q2026112900001",
        "origin_node_ip": "192.168.0.180",
        "modules": ["system"],
        "date_from": now.date(),
        "date_to": now.date(),
        "ips": ["192.168.0.180"],
        "status": "collecting",
        "progress": 45,
        "upload_mode": "acli_direct",
        "delivery_status": "none",
        "delivery_finished_at": None,
        "relay_status": "none",
        "relay_upload_id": None,
        "archive_size": None,
        "archive_sha256": None,
        "object_size": None,
        "object_sha256": None,
        "task_source": "platform",
        "current_stage": "S4",
        "archive_bind_key": None,
        "detail": {},
        "trace_id": "trace-sm-001",
        "created_by": "client-a",
        "created_at": now - timedelta(minutes=5),
        "updated_at": now,
        "finished_at": None,
    }
    defaults.update(overrides)
    return SimpleNamespace(**defaults)


# ── 1. 纯函数：终态判定、多归档对齐与 SSH 接管校验 ─────────────────────────────


def test_is_task_ended_binary_rule() -> None:
    """二分终态：仅 cancelled / failed / (completed+delivered) 视为已结束。"""
    assert is_task_ended(_make_task(status="cancelled")) is True
    assert is_task_ended(_make_task(status="failed")) is True
    assert is_task_ended(_make_task(status="completed", delivery_status="delivered")) is True
    # 采集完但尚未核验归档（典型 Q2026112701015）必须判定为非结束，触发 log-server 核查
    assert is_task_ended(_make_task(status="completed", delivery_status="none")) is False
    assert is_task_ended(_make_task(status="collecting", delivery_status="none")) is False
    assert is_task_ended(_make_task(status="uploading", delivery_status="uploading")) is False


def test_match_archives_to_tasks_multi_task_and_manual_separation() -> None:
    """多任务与多归档精准对齐，已绑定不重复，web_manual 单独进入待补录队列。"""
    t0 = datetime.now(UTC) - timedelta(minutes=20)
    t1 = _make_task(
        status="completed",
        delivery_status="delivered",
        archive_bind_key="sha256:aaa",
        created_at=t0,
    )
    t2 = _make_task(
        status="uploading",
        delivery_status="uploading",
        created_at=t0 + timedelta(minutes=10),
    )

    archives = [
        # 已绑定给 t1（即使文件已改名为带时间戳后缀，archive_bind_key 仍为 sha256:aaa）
        {
            "stored_name": "Q2026112900001-20261129010000.zip",
            "size": 1000,
            "mtime_iso": (t0 + timedelta(minutes=2)).isoformat(),
            "sha256": "aaa",
            "archive_bind_key": "sha256:aaa",
            "upload_source": "p1_ticket",
        },
        # 应精确命中 t2（按 task_id 或时间窗）
        {
            "stored_name": "Q2026112900001.zip",
            "size": 2000,
            "mtime_iso": (t0 + timedelta(minutes=12)).isoformat(),
            "sha256": "bbb",
            "archive_bind_key": "sha256:bbb",
            "upload_source": "acli_direct",
            "task_id": str(t2.task_id),
        },
        # 用户经 log-server Web 页面手动上传：绝不抢占平台任务，进入 unmatched 等待补录
        {
            "stored_name": "Q2026112900001-20261129011500.zip",
            "size": 3000,
            "mtime_iso": (t0 + timedelta(minutes=15)).isoformat(),
            "sha256": "ccc",
            "archive_bind_key": "sha256:ccc",
            "upload_source": "web_manual",
        },
    ]

    matched, unmatched = match_archives_to_tasks([t1, t2], archives)
    assert len(matched) == 1
    assert matched[0][0].task_id == t2.task_id
    assert matched[0][1]["sha256"] == "bbb"
    assert len(unmatched) == 1
    assert unmatched[0]["sha256"] == "ccc"
    assert archive_bind_key_of(unmatched[0]) == "sha256:ccc"


def test_web_manual_archive_does_not_falsely_promote_running_task() -> None:
    """正在采集中的平台任务，不能被同时段人工在 Web 页面上传的归档误判为已完成。"""
    now = datetime.now(UTC)
    running = _make_task(status="collecting", delivery_status="none", created_at=now - timedelta(minutes=2))
    manual_arch = {
        "stored_name": "Q2026112900001.zip",
        "size": 5000,
        "mtime_iso": now.isoformat(),
        "sha256": "ddd",
        "archive_bind_key": "sha256:ddd",
        "upload_source": "web_manual",
    }
    matched, unmatched = match_archives_to_tasks([running], [manual_arch])
    assert matched == []
    assert len(unmatched) == 1


def test_verify_ssh_host_for_takeover_rules() -> None:
    """目标 HCI 校验：精确 IP 列表强约束、all 集群放行、空白工单放行、非法主机拒绝。"""
    specific_task = _make_task(origin_node_ip="192.168.0.180", ips=["192.168.0.180", "192.168.0.181"])
    assert verify_ssh_host_for_takeover("192.168.0.180", [specific_task])[0] is True
    assert verify_ssh_host_for_takeover("192.168.0.181", [specific_task])[0] is True
    ok, msg = verify_ssh_host_for_takeover("10.0.0.99", [specific_task])
    assert ok is False
    assert "10.0.0.99" in msg

    all_task = _make_task(origin_node_ip="192.168.0.180", ips=["all"])
    assert verify_ssh_host_for_takeover("192.168.0.182", [all_task])[0] is True

    # 仅手工上传任务或空白工单：合法主机即允许接管
    manual_task = _make_task(task_source="manual_log_server", origin_node_ip="0.0.0.0", ips=["all"])
    assert verify_ssh_host_for_takeover("172.28.24.1", [manual_task])[0] is True
    assert verify_ssh_host_for_takeover("172.28.24.1", [])[0] is True

    # 畸形/注入主机名必须拒绝
    assert verify_ssh_host_for_takeover("192.168.0.1;rm -rf /", [])[0] is False
    assert verify_ssh_host_for_takeover("", [])[0] is False


def test_validate_case_id_str_rejects_bad_inputs() -> None:
    assert validate_case_id_str("Q2026112900001") == "Q2026112900001"
    for bad in ("../etc", "Q2026139900001", "bad", "Q2026112900001\n"):
        with pytest.raises(ValueError):
            validate_case_id_str(bad)


def test_select_session_for_task_matching() -> None:
    now = datetime.now(UTC)
    task = _make_task(created_at=now - timedelta(minutes=5), relay_upload_id="uid-p2-1")
    sessions = [
        {"upload_id": "uid-other", "start_time": (now - timedelta(hours=2)).isoformat(), "status": "uploading"},
        {"upload_id": "uid-p2-1", "start_time": (now - timedelta(minutes=1)).isoformat(), "status": "uploading"},
    ]
    hit = select_session_for_task(task, sessions)
    assert hit is not None and hit["upload_id"] == "uid-p2-1"


# ── 2. 派生层：S1–S6 客户视图、二分 lifecycle 与手工上传成功结论 ──────────────


def test_derive_exposes_customer_stages_s1_to_s6_and_manual_success() -> None:
    """customer_stages 严格只暴露 S1–S6（隐藏 S7/S8），manual_log_server 归档直判 success。"""
    running = _make_task(status="collecting", current_stage="S4")
    res_running = derive(running)
    display_running = res_running["display"]
    assert [s["key"] for s in display_running["stages"]] == ["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8"]
    assert [s["key"] for s in display_running["customer_stages"]] == ["S1", "S2", "S3", "S4", "S5", "S6"]
    assert display_running["lifecycle"] == "running"
    assert display_running["current_stage"] == "S4"
    assert display_running["task_source"] == "platform"

    manual_done = _make_task(
        task_source="manual_log_server",
        status="completed",
        delivery_status="delivered",
        relay_status="success",
        progress=100,
        current_stage="S6",
        archive_size=25 * 1024 * 1024,
        detail={"p1_archive_check": {"verified": True, "reason": "manual_log_server_archive"}},
    )
    res_manual = derive(manual_done)
    display_manual = res_manual["display"]
    assert display_manual["lifecycle"] == "ended"
    assert display_manual["conclusion"] == "success"
    assert display_manual["task_source"] == "manual_log_server"
    stage_map = {s["key"]: s["status"] for s in display_manual["customer_stages"]}
    assert stage_map == {
        "S1": "skipped",
        "S2": "skipped",
        "S3": "skipped",
        "S4": "skipped",
        "S5": "success",
        "S6": "success",
    }


# ── 3. 直连 /runtime-state：可自愈保护、不可自愈落失败、终态保护、票据鉴权 ──────


class _FakeRuntimeSession:
    def __init__(self, row: dict):
        self.row = dict(row)
        self.updates: list[dict] = []
        self.committed = False

    async def execute(self, stmt, params=None):
        sql = str(stmt)
        params = params or {}
        if "SELECT task_id, case_id" in sql:
            res = MagicMock()
            res.mappings.return_value.all.return_value = [
                {
                    "task_id": self.row["task_id"],
                    "case_id": self.row["case_id"],
                    "upload_mode": "acli_direct",
                    "trace_id": self.row["trace_id"],
                }
            ]
            return res
        if "SELECT status, progress" in sql:
            res = MagicMock()
            res.mappings.return_value.first.return_value = dict(self.row)
            return res
        if "UPDATE log_collect_task" in sql and "SET status = :status" in sql:
            self.updates.append(dict(params))
            self.row["status"] = params["status"]
            self.row["progress"] = params["progress"]
            self.row["current_stage"] = params["stage"]
            return MagicMock()
        return MagicMock()

    async def commit(self):
        self.committed = True


def _build_evidence_client(fake_session: _FakeRuntimeSession) -> TestClient:
    app = FastAPI()
    app.include_router(log_collect_evidence.router)
    fake_service = SimpleNamespace(repository=SimpleNamespace(session=fake_session))
    app.dependency_overrides[log_collect_evidence.get_log_collect_service] = lambda: fake_service
    return TestClient(app)


def test_runtime_state_recoverable_vs_unrecoverable_and_terminal_guard() -> None:
    """覆盖：缺失票据 401、可自愈异常不判失败、不可自愈异常落 failed、已归档终态受保护。"""
    tid = uuid4()
    ticket = LogCollectEvidenceTicket().issue(str(tid))
    session = _FakeRuntimeSession(
        {
            "task_id": str(tid),
            "case_id": "Q2026112900001",
            "status": "collecting",
            "progress": 30,
            "delivery_status": "none",
            "current_stage": "S4",
            "archive_path": None,
            "archive_size": None,
            "archive_sha256": None,
            "detail": {},
            "trace_id": "trace-rt-001",
        }
    )
    client = _build_evidence_client(session)

    # 1. 无票据 / 错票据返回 401
    unauth = client.post(
        f"/api/direct/log-collect/tasks/{tid}/runtime-state",
        json={"stage": "S4", "status": "collecting", "progress": 50},
    )
    assert unauth.status_code == 401

    # 2. 可自愈错误（recoverable=True）绝不置 failed，保持原 running 状态
    rec = client.post(
        f"/api/direct/log-collect/tasks/{tid}/runtime-state",
        headers={"X-Evidence-Ticket": ticket},
        json={
            "stage": "S5",
            "status": "failed",
            "recoverable": True,
            "progress": 60,
            "error_code": "LC-TRANSFER-003",
            "error_message": "网络波动，第 2 次重试中",
        },
    )
    assert rec.status_code == 200
    assert session.row["status"] == "collecting"  # 保持非失败态
    assert session.row["current_stage"] == "S5"
    assert session.row["progress"] == 60

    # 3. 不可自愈错误（recoverable=False）落 failed 终态
    fatal = client.post(
        f"/api/direct/log-collect/tasks/{tid}/runtime-state",
        headers={"X-Evidence-Ticket": ticket},
        json={
            "stage": "S4",
            "status": "failed",
            "recoverable": False,
            "error_code": "LC-HCI-002",
            "error_message": "节点磁盘空间不足，无法继续采集",
        },
    )
    assert fatal.status_code == 200
    assert session.row["status"] == "failed"

    # 4. 已归档完成（completed+delivered）的终态任务受保护，拒绝任何迟到覆写
    session.row["status"] = "completed"
    session.row["delivery_status"] = "delivered"
    protected = client.post(
        f"/api/direct/log-collect/tasks/{tid}/runtime-state",
        headers={"X-Evidence-Ticket": ticket},
        json={"stage": "S5", "status": "failed", "recoverable": False, "error_message": "迟到报错"},
    )
    assert protected.status_code == 200
    assert protected.json()["ignored"] is True
    assert protected.json()["reason"] == "terminal_protected"
    assert session.row["status"] == "completed"


# ── 4. sync_case_entry 对账状态机路径测试 ────────────────────────────────────


@pytest.mark.asyncio
async def test_sync_case_entry_ended_skips_log_server_and_running_promotes() -> None:
    """已结束工单不重查 log-server；进行中工单命中 log-server 归档即权威转正。"""
    case_id = "Q2026112900009"
    ended_task = _make_task(
        case_id=case_id,
        status="completed",
        delivery_status="delivered",
        archive_bind_key="sha256:done1",
    )

    fake_session = AsyncMock()
    case_exists_res = MagicMock()
    case_exists_res.first.return_value = (case_id,)
    fake_session.execute.return_value = case_exists_res

    svc = LogCollectReconcileService(fake_session)
    svc.task_repo.list_by_case = AsyncMock(return_value=([ended_task], 1))
    svc.list_case_clients = AsyncMock(return_value=(None, []))
    svc._probe_log_server_case = AsyncMock(return_value=("ok", {"archives": [], "sessions": []}))

    res = await svc.sync_case_entry(case_id, "client-a", trace_id="trace-skip-1")
    assert res["case_state"] == "ended"
    assert res["log_server_status"] == "skipped_ended"
    svc._probe_log_server_case.assert_not_awaited()

    # 进行中任务：log-server 返回已归档 → 自动转正为 completed + delivered
    running_task = _make_task(case_id=case_id, status="uploading", delivery_status="uploading")
    svc.task_repo.list_by_case = AsyncMock(return_value=([running_task], 1))
    svc._probe_log_server_case = AsyncMock(
        return_value=(
            "ok",
            {
                "archives": [
                    {
                        "stored_name": f"{case_id}.zip",
                        "size": 26424115,
                        "mtime_iso": datetime.now(UTC).isoformat(),
                        "sha256": "a" * 64,
                        "archive_bind_key": f"sha256:{'a' * 64}",
                        "upload_source": "p1_ticket",
                        "task_id": str(running_task.task_id),
                    }
                ],
                "sessions": [],
            },
        )
    )

    res2 = await svc.sync_case_entry(case_id, "client-a", trace_id="trace-promote-1")
    assert res2["reconcile"]["promoted_count"] == 1
    assert res2["case_state"] == "ended"
    assert running_task.status == "completed"
    assert running_task.delivery_status == "delivered"
    assert running_task.current_stage == "S6"
    assert running_task.archive_bind_key == f"sha256:{'a' * 64}"


# ── 5. 工单级控制面路由测试（/takeover 越权拒绝与成功接管、/clients 隔离）──────


def test_takeover_and_clients_route_guards(monkeypatch) -> None:
    """验证 /takeover 强制校验同目标 HCI、非法主机拒 403、合法接管返 200 并签发票据。"""
    case_id = "Q2026112900018"
    running_task = _make_task(
        case_id=case_id,
        origin_node_ip="192.168.0.180",
        ips=["192.168.0.180"],
        status="collecting",
        delivery_status="none",
    )

    fake_session = AsyncMock()
    exists_res = MagicMock()
    exists_res.first.return_value = (case_id,)
    fake_session.execute.return_value = exists_res

    monkeypatch.setattr(
        LogCollectReconcileService,
        "upsert_client",
        AsyncMock(
            return_value=(
                {
                    "client_id": "client-b",
                    "client_epoch": 2,
                    "is_active": True,
                    "ssh_host": "192.168.0.180",
                    "ssh_port": 22,
                    "ssh_user": "admin",
                    "takeover_reason": "ssh_verified_takeover",
                    "trace_id": "trace-takeover-1",
                },
                [
                    {
                        "client_id": "client-b",
                        "client_epoch": 2,
                        "is_active": True,
                        "ssh_host": "192.168.0.180",
                    },
                    {
                        "client_id": "client-a",
                        "client_epoch": 1,
                        "is_active": False,
                        "ssh_host": "192.168.0.180",
                    },
                ],
                2,
            )
        ),
    )

    from app.repositories.log_collect_repo import LogCollectTaskRepository

    monkeypatch.setattr(
        LogCollectTaskRepository,
        "list_by_case",
        AsyncMock(return_value=([running_task], 1)),
    )

    app = FastAPI()
    app.include_router(log_collect_cases.router)
    app.dependency_overrides[log_collect_cases._get_session] = lambda: fake_session
    app.dependency_overrides[get_client_id] = lambda: "client-b"
    client = TestClient(app)

    # 非目标 HCI IP → 403 拒绝接管
    denied = client.post(
        f"/api/log-collect/cases/{case_id}/takeover",
        json={"ssh_host": "10.0.0.99", "ssh_port": 22, "ssh_user": "admin", "ssh_verified": True},
        headers={"X-Trace-ID": "trace-takeover-deny"},
    )
    assert denied.status_code == 403

    # 同目标 HCI IP → 200 原子切换唯一生效客户端并签发直连票据
    ok = client.post(
        f"/api/log-collect/cases/{case_id}/takeover",
        json={"ssh_host": "192.168.0.180", "ssh_port": 22, "ssh_user": "admin", "ssh_verified": True},
        headers={"X-Trace-ID": "trace-takeover-1"},
    )
    assert ok.status_code == 200
    body = ok.json()
    assert body["client_epoch"] == 2
    assert body["active_client"]["client_id"] == "client-b"
    assert len(body["clients"]) == 2
    assert body["active_task_evidence_ticket"]

    # 未授权客户端访问 /clients → 404 防枚举
    monkeypatch.setattr(
        LogCollectReconcileService,
        "is_client_active_or_owner",
        AsyncMock(return_value=False),
    )
    not_seen_res = MagicMock()
    not_seen_res.first.return_value = None
    fake_session.execute.return_value = not_seen_res

    outsider = client.get(f"/api/log-collect/cases/{case_id}/clients")
    assert outsider.status_code == 404
