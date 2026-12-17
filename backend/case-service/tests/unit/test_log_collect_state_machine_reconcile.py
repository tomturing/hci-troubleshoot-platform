"""日志收集三域状态机重构（PR 2）单元测试。

覆盖：
1. 多任务 ↔ 多归档精确对齐、跨改名稳定 archive_bind_key 去重、web_manual 不抢占平台任务；
2. 展示派生层：customer_stages 仅含 S1–S6（隐藏 S7/S8）、二分 lifecycle、manual_log_server 判 success；
3. 同目标 HCI SSH 接管校验（合法放行 / 非目标节点拒绝 / 非法主机拒绝）；
4. terminal_bridge 直连 /runtime-state：可自愈不判失败、不可自愈落 failed、已归档/已取消终态保护、票据鉴权 401；
5. sync_case_entry 与 periodic reconcile 状态机全路径（blank / manual backfill / skipped_ended / promoted / stalled / needs_node_probe）。
"""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import pytest
from app.domain.log_collect_display import derive
from app.models.log_collect import LogCollectTask
from app.routes import log_collect_cases, log_collect_evidence
from app.security.auth import get_client_id
from app.services.log_collect_evidence_service import (
    LogCollectEvidenceTicket,
    authorize_evidence_writer,
    resolve_runtime_stage,
    resolve_runtime_status,
)
from app.services.log_collect_reconcile_service import (
    LogCollectReconcileService,
    archive_bind_key_of,
    extract_cluster_node_ips,
    is_strong_archive_bind,
    is_task_ended,
    match_archives_to_tasks,
    select_session_for_task,
    validate_case_id_str,
    verify_ssh_host_for_takeover,
)
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import inspect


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
        "error_code": None,
        "error_message": None,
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
    """目标 HCI 校验：精确 IP、all 集群必须命中真实集群节点集合且 403 不泄露目标 IP。"""
    specific_task = _make_task(origin_node_ip="192.168.0.180", ips=["192.168.0.180", "192.168.0.181"])
    assert verify_ssh_host_for_takeover("192.168.0.180", [specific_task])[0] is True
    assert verify_ssh_host_for_takeover("192.168.0.181", [specific_task])[0] is True
    ok, msg = verify_ssh_host_for_takeover("10.0.0.99", [specific_task])
    assert ok is False
    # 防 Oracle 泄露：403 文案严禁回显允许的目标节点 IP
    assert "192.168.0.180" not in msg
    assert "192.168.0.181" not in msg

    # ips=["all"] 绝不能放行任意无关 IP，必须命中 origin_node_ip / probe.host_ips / detail.hosts
    all_task = _make_task(
        origin_node_ip="192.168.0.180",
        ips=["all"],
        detail={
            "probe": {"host_ips": ["192.168.0.180", "192.168.0.181"]},
            "hosts": [{"ip": "192.168.0.182"}],
        },
    )
    assert extract_cluster_node_ips(all_task) == {"192.168.0.180", "192.168.0.181", "192.168.0.182"}
    assert verify_ssh_host_for_takeover("192.168.0.180", [all_task])[0] is True
    assert verify_ssh_host_for_takeover("192.168.0.181", [all_task])[0] is True
    assert verify_ssh_host_for_takeover("192.168.0.182", [all_task])[0] is True
    ok_all, msg_all = verify_ssh_host_for_takeover("10.99.99.99", [all_task])
    assert ok_all is False
    assert "192.168.0.180" not in msg_all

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
    def __init__(self, row: dict, active_client: dict | None = None):
        self.row = dict(row)
        self.active_client = active_client
        self.updates: list[dict] = []
        self.upload_check_updates: list[dict] = []
        self.committed = False

    async def execute(self, stmt, params=None):
        sql = str(stmt)
        params = params or {}
        if "SELECT t.created_by" in sql:
            res = MagicMock()
            active = self.active_client or {}
            res.mappings.return_value.first.return_value = {
                "created_by": self.row.get("created_by", "client-a"),
                "active_client_id": active.get("client_id"),
                "active_client_epoch": active.get("client_epoch"),
            }
            return res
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
            # 路由会读 object_size / integrity_state 判体积归属，fake 需给全列。
            row = {"object_size": None, "integrity_state": None}
            row.update(self.row)
            res.mappings.return_value.first.return_value = row
            return res
        if "UPDATE log_collect_task" in sql and "SET status = :status" in sql:
            self.updates.append(dict(params))
            self.row["status"] = params["status"]
            self.row["progress"] = params["progress"]
            self.row["current_stage"] = params["stage"]
            # 与真实 SQL 一致：archive_size 被显式写回，才能验证串味回填是否被拦。
            self.row["archive_size"] = params["archive_size"]
            self.row["archive_sha256"] = params["archive_sha256"]
            self.row["detail"] = json.loads(params["detail"])
            return MagicMock()
        if "UPDATE log_collect_task" in sql and "p1_upload_check" in sql:
            # 阶段/状态单调保护拒绝本次运行态时的定向证据写入（jsonb 合并语义）。
            self.upload_check_updates.append(dict(params))
            self.row.setdefault("detail", {})["p1_upload_check"] = json.loads(params["check"])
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


def test_runtime_state_rejects_same_path_size_backfill_for_zero_artifact_task() -> None:
    """运行态上报不得把「同路径新包体积」回填给零产物任务（Q2026120301306）。

    现场：f39fc5b2 从未出包，桥每 10 秒推一次 inspect_active，按固定路径
    stat 到新包的 1.25 GiB 就写进来。该写入走原生 UPDATE，绕过 update_task，
    数据订正后 11 分钟即被写回复发，因此必须在本路由独立拦截。
    """
    tid = uuid4()
    ticket = LogCollectEvidenceTicket().issue(str(tid))
    session = _FakeRuntimeSession(
        {
            "task_id": str(tid),
            "case_id": "Q2026120301306",
            "status": "completed",
            "progress": 100,
            "delivery_status": "none",
            "current_stage": "S5",
            # 关键：路径已被历史写死，但本任务从未产出过包（体积/摘要/核验全空）
            "archive_path": "/sf/data/local/acli/tmp/data/log_collect/Q2026120301306.zip",
            "archive_size": None,
            "archive_sha256": None,
            "detail": {},
            "trace_id": "trace-rt-pollution",
        }
    )
    client = _build_evidence_client(session)

    res = client.post(
        f"/api/direct/log-collect/tasks/{tid}/runtime-state",
        headers={"X-Evidence-Ticket": ticket},
        json={
            "stage": "S5",
            "status": "completed",
            "progress": 100,
            "recoverable": True,
            "archive_size": 1339495228,
            "source": "acli_progress",
        },
    )

    assert res.status_code == 200
    assert session.row["archive_size"] is None, "零产物任务不得被回填同路径新包体积"
    assert session.row["detail"]["archive_size_backfill_ignored"]["size"] == 1339495228


def test_runtime_state_accepts_size_when_task_already_has_own_artifact() -> None:
    """本任务已有自己的产物时，体积刷新必须放行，否则进度/体积会永久卡住。"""
    tid = uuid4()
    ticket = LogCollectEvidenceTicket().issue(str(tid))
    session = _FakeRuntimeSession(
        {
            "task_id": str(tid),
            "case_id": "Q2026120301307",
            "status": "uploading",
            "progress": 80,
            "delivery_status": "none",
            "current_stage": "S5",
            "archive_path": "/sf/data/local/acli/tmp/data/log_collect/Q2026120301307.zip",
            "archive_size": 1000,
            "archive_sha256": None,
            "detail": {},
            "trace_id": "trace-rt-growth",
        }
    )
    client = _build_evidence_client(session)

    res = client.post(
        f"/api/direct/log-collect/tasks/{tid}/runtime-state",
        headers={"X-Evidence-Ticket": ticket},
        json={
            "stage": "S5",
            "status": "uploading",
            "progress": 80,
            "recoverable": True,
            "archive_size": 2000,
        },
    )

    assert res.status_code == 200
    assert session.row["archive_size"] == 2000


def test_runtime_state_persists_p1_upload_failure_evidence() -> None:
    """节点自报 upload_state=失败 必须持久化到 detail.p1_upload_check（Q2026121600687）。

    浏览器关闭时前端对账不会再调用 verify-archive，桥的后台运行态推送是唯一写入方；
    失败原因里的凭据必须脱敏，不能让票据随 upload_error 落库。
    """
    tid = uuid4()
    ticket = LogCollectEvidenceTicket().issue(str(tid))
    session = _FakeRuntimeSession(
        {
            "task_id": str(tid),
            "case_id": "Q2026121600687",
            "status": "uploading",
            "progress": 95,
            "delivery_status": "none",
            "current_stage": "S5",
            "archive_path": "/sf/data/local/acli/tmp/data/log_collect/Q2026121600687.zip",
            "archive_size": None,
            "archive_sha256": None,
            "detail": {},
            "trace_id": "lc-Q2026121600687-1797490963925",
        }
    )
    client = _build_evidence_client(session)

    res = client.post(
        f"/api/direct/log-collect/tasks/{tid}/runtime-state",
        headers={"X-Evidence-Ticket": ticket},
        json={
            "stage": "S5",
            "status": "completed",
            "progress": 100,
            "recoverable": True,
            "upload_mode": "acli_direct",
            "upload_state": "失败",
            "upload_error": "401 Client Error: UNAUTHORIZED Bearer p1.v1.secretpayload",
        },
    )

    assert res.status_code == 200
    assert session.row["status"] == "completed"
    check = session.row["detail"]["p1_upload_check"]
    assert check["status"] == "failed"
    assert check["upload_state"] == "失败"
    assert check["source"] == "runtime_state"
    assert check["observed_at"]
    assert "p1.v1.secretpayload" not in check["upload_error"]
    assert check["upload_error"].endswith("***")


def test_runtime_state_upload_failure_survives_stage_regression_guard() -> None:
    """平台已到 S6 时，迟到的 S5 失败自述虽被单调保护拦下，失败证据仍必须落库。

    若随 ignored 一起丢弃，任务会停在「completed 未交付」且无任何上传失败证据，
    展示层只能继续等 10 分钟窗口再错归因为 LC-5888-004。
    """
    tid = uuid4()
    ticket = LogCollectEvidenceTicket().issue(str(tid))
    session = _FakeRuntimeSession(
        {
            "task_id": str(tid),
            "case_id": "Q2026121600688",
            "status": "completed",
            "progress": 100,
            "delivery_status": "none",
            "current_stage": "S6",
            "archive_path": "/sf/data/local/acli/tmp/data/log_collect/Q2026121600688.zip",
            "archive_size": None,
            "archive_sha256": None,
            "detail": {},
            "trace_id": "trace-rt-regressed",
        }
    )
    client = _build_evidence_client(session)

    res = client.post(
        f"/api/direct/log-collect/tasks/{tid}/runtime-state",
        headers={"X-Evidence-Ticket": ticket},
        json={
            "stage": "S5",
            "status": "completed",
            "progress": 100,
            "recoverable": True,
            "upload_mode": "acli_direct",
            "upload_state": "失败",
            "upload_error": "connection reset",
        },
    )

    assert res.status_code == 200
    assert res.json()["ignored"] is True
    assert res.json()["reason"] == "stage_regressed"
    check = session.row["detail"]["p1_upload_check"]
    assert check["status"] == "failed"
    assert check["upload_error"] == "connection reset"
    assert session.upload_check_updates


def test_runtime_state_ignores_upload_failure_for_relay_task() -> None:
    """P2 中转任务不接受 upload_state 失败证据：两套交付链路的判据不能串用。"""
    tid = uuid4()
    ticket = LogCollectEvidenceTicket().issue(str(tid))
    session = _FakeRuntimeSession(
        {
            "task_id": str(tid),
            "case_id": "Q2026121600689",
            "status": "collecting",
            "progress": 80,
            "delivery_status": "none",
            "current_stage": "S4",
            "archive_path": None,
            "archive_size": None,
            "archive_sha256": None,
            "upload_mode": "bridge_relay",
            "detail": {},
            "trace_id": "trace-rt-relay",
        }
    )
    client = _build_evidence_client(session)

    res = client.post(
        f"/api/direct/log-collect/tasks/{tid}/runtime-state",
        headers={"X-Evidence-Ticket": ticket},
        json={
            "stage": "S5",
            "status": "completed",
            "progress": 100,
            "recoverable": True,
            "upload_mode": "bridge_relay",
            "upload_state": "失败",
        },
    )

    assert res.status_code == 200
    assert "p1_upload_check" not in session.row["detail"]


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
    # 默认无 bridge_execution_logs 留痕，测试无证据拒接与探针指纹/留痕放行两条路径
    empty_res = MagicMock()
    empty_res.first.return_value = None
    fake_session.execute.return_value = empty_res

    # 壳工单跨端访问（client-b 不是原归属者）
    monkeypatch.setattr(
        log_collect_cases,
        "resolve_data_access",
        AsyncMock(
            return_value={
                "exists": True,
                "owned": False,
                "shell_case": True,
                "task_granted": False,
                "data_access": False,
            }
        ),
    )
    monkeypatch.setattr(
        LogCollectReconcileService,
        "is_client_active_or_owner",
        AsyncMock(return_value=False),
    )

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

    # 非目标 HCI IP → 403 拒绝接管且不泄露允许的目标 IP
    denied = client.post(
        f"/api/log-collect/cases/{case_id}/takeover",
        json={"ssh_host": "10.0.0.99", "ssh_port": 22, "ssh_user": "admin", "ssh_verified": True},
        headers={"X-Trace-ID": "trace-takeover-deny"},
    )
    assert denied.status_code == 403
    assert "192.168.0.180" not in denied.json()["detail"]

    # 裸请求只自报 ssh_verified=True、既无桥日志又无探测指纹 → 403 拒绝
    no_evidence = client.post(
        f"/api/log-collect/cases/{case_id}/takeover",
        json={"ssh_host": "192.168.0.180", "ssh_port": 22, "ssh_user": "admin", "ssh_verified": True},
        headers={"X-Trace-ID": "trace-takeover-no-evidence"},
    )
    assert no_evidence.status_code == 403

    # 同目标 HCI IP + 实时探针节点列表核验通过 → 200 原子切换唯一生效客户端并签发直连票据
    ok = client.post(
        f"/api/log-collect/cases/{case_id}/takeover",
        json={
            "ssh_host": "192.168.0.180",
            "ssh_port": 22,
            "ssh_user": "admin",
            "ssh_verified": True,
            "probe_host_ips": ["192.168.0.180"],
        },
        headers={"X-Trace-ID": "trace-takeover-1"},
    )
    assert ok.status_code == 200
    body = ok.json()
    assert body["client_epoch"] == 2
    assert body["active_client"]["client_id"] == "client-b"
    assert len(body["clients"]) == 2
    assert body["active_task_evidence_ticket"]

    # 未授权客户端访问 /clients → 404 防枚举
    not_seen_res = MagicMock()
    not_seen_res.first.return_value = None
    fake_session.execute.return_value = not_seen_res

    outsider = client.get(f"/api/log-collect/cases/{case_id}/clients")
    assert outsider.status_code == 404


# ── 6. 2026-11-29 加固：票据绑定身份、failed 强绑定转正、时间窗上界、阶段单调 ──────


def test_evidence_ticket_binds_client_and_keeps_legacy_compat() -> None:
    """v2 票据携带 client_id/epoch；旧两段式票据仍可验但身份未知。"""
    ticket = LogCollectEvidenceTicket()
    bound = ticket.issue("task-1", client_id="client-a", client_epoch=3)
    claims = ticket.verify("task-1", bound)
    assert claims is not None
    assert claims.client_id == "client-a"
    assert claims.client_epoch == 3
    # 票据绑定 task_id，换任务必须失败
    assert ticket.verify("task-2", bound) is None
    # 篡改签名必须失败
    tampered = bound[:-1] + ("0" if bound[-1] != "0" else "1")
    assert ticket.verify("task-1", tampered) is None

    legacy = ticket.issue("task-1")
    legacy_claims = ticket.verify("task-1", legacy)
    assert legacy_claims is not None
    assert legacy_claims.client_id is None
    assert legacy_claims.client_epoch is None


@pytest.mark.asyncio
async def test_authorize_evidence_writer_rejects_displaced_client() -> None:
    """接管后旧客户端的票据必须被拒；epoch 落后的同身份票据也必须被拒。"""

    class _Session:
        def __init__(self, row: dict):
            self.row = row

        async def execute(self, stmt, params=None):
            res = MagicMock()
            res.mappings.return_value.first.return_value = self.row
            return res

    base_row = {"created_by": "client-a", "active_client_id": "client-b", "active_client_epoch": 2}
    ticket = LogCollectEvidenceTicket()
    old_claims = ticket.verify("t1", ticket.issue("t1", client_id="client-a", client_epoch=1))
    assert old_claims is not None
    allowed, reason = await authorize_evidence_writer(_Session(base_row), "t1", old_claims)
    assert allowed is False and reason == "not_active_client"

    epoch_claims = ticket.verify("t1", ticket.issue("t1", client_id="client-b", client_epoch=1))
    assert epoch_claims is not None
    allowed, reason = await authorize_evidence_writer(_Session(base_row), "t1", epoch_claims)
    assert allowed is False and reason == "stale_client_epoch"

    current_claims = ticket.verify("t1", ticket.issue("t1", client_id="client-b", client_epoch=2))
    assert current_claims is not None
    allowed, _ = await authorize_evidence_writer(_Session(base_row), "t1", current_claims)
    assert allowed is True

    # 尚无 active client（首次采集）时保持兼容
    allowed, _ = await authorize_evidence_writer(
        _Session({"created_by": "client-a", "active_client_id": None, "active_client_epoch": None}),
        "t1",
        old_claims,
    )
    assert allowed is True


@pytest.mark.asyncio
async def test_failed_task_recovers_from_strong_archive_without_duplicate_row() -> None:
    """平台写 failed 但 log-server 有强绑定归档：原地转正，不补录第二条手工任务。"""
    case_id = "Q2026112900021"
    failed = _make_task(
        case_id=case_id,
        status="failed",
        delivery_status="none",
        upload_mode="bridge_relay",
        archive_size=4096,
        error_code="LC-HTP-003",
        error_message="平台未给出可识别的错误码",
    )
    archive = {
        "stored_name": f"{case_id}.zip",
        "size": 4096,
        "mtime_iso": datetime.now(UTC).isoformat(),
        "sha256": "f" * 64,
        "archive_bind_key": f"sha256:{'f' * 64}",
        "upload_source": "p2_relay",
        "task_id": str(failed.task_id),
    }
    svc = LogCollectReconcileService(AsyncMock())
    svc.task_repo.list_by_case = AsyncMock(return_value=([failed], 1))

    res = await svc.apply_log_server_snapshot(
        case_id, {"archives": [archive], "sessions": []}, trigger="test"
    )
    assert res["promoted_task_ids"] == [str(failed.task_id)]
    assert res["backfilled_count"] == 0
    assert failed.status == "completed"
    assert failed.delivery_status == "delivered"
    assert failed.error_code is None
    assert failed.relay_status == "success"
    assert failed.integrity_state == "verified"
    assert failed.detail["recovered_from_failed"]["bind_strength"] == "strong"


def test_failed_task_requires_strong_or_known_source_for_weak_bind() -> None:
    """来源未知的归档不能把 failed 翻成成功；来源明确且体积一致才允许弱匹配。"""
    now = datetime.now(UTC)
    failed = _make_task(
        status="failed",
        created_at=now - timedelta(minutes=5),
        archive_size=1000,
    )
    unknown = {
        "stored_name": "Q2026112900001.zip",
        "size": 1000,
        "mtime_iso": now.isoformat(),
        "sha256": "e" * 64,
        "archive_bind_key": f"sha256:{'e' * 64}",
        "upload_source": "unknown",
    }
    matched, unmatched = match_archives_to_tasks([failed], [unknown])
    assert matched == []
    assert len(unmatched) == 1

    known = {**unknown, "upload_source": "p2_relay", "archive_bind_key": f"sha256:{'d' * 64}"}
    matched, unmatched = match_archives_to_tasks([failed], [known])
    assert len(matched) == 1 and matched[0][0].task_id == failed.task_id
    assert unmatched == []


def test_weak_time_window_has_upper_bound() -> None:
    """上一轮任务不得把下一轮任务的归档算成自己的（时间窗必须有上界）。"""
    t0 = datetime.now(UTC) - timedelta(hours=1)
    legacy = _make_task(
        status="completed",
        delivery_status="delivered",
        created_at=t0,
        archive_size=5000,
    )
    current = _make_task(
        status="uploading",
        delivery_status="uploading",
        created_at=t0 + timedelta(minutes=10),
        archive_size=5000,
    )
    archive = {
        "stored_name": "Q2026112900001.zip",
        "size": 5000,
        "mtime_iso": (t0 + timedelta(minutes=12)).isoformat(),
        "sha256": "c" * 64,
        "archive_bind_key": f"sha256:{'c' * 64}",
        "upload_source": "p2_relay",
    }
    matched, _ = match_archives_to_tasks([legacy, current], [archive])
    assert [task.task_id for task, _ in matched] == [current.task_id]
    assert is_strong_archive_bind(legacy, archive) is False


def test_select_session_for_task_picks_latest_candidate() -> None:
    now = datetime.now(UTC)
    task = _make_task(created_at=now - timedelta(minutes=5))
    sessions = [
        {"upload_id": "older", "start_time": (now - timedelta(minutes=4)).isoformat(), "status": "uploading"},
        {"upload_id": "newer", "start_time": (now - timedelta(minutes=1)).isoformat(), "status": "uploading"},
    ]
    hit = select_session_for_task(task, sessions)
    assert hit is not None and hit["upload_id"] == "newer"


def test_resolve_runtime_stage_blocks_regression_but_allows_terminal_failure() -> None:
    assert resolve_runtime_stage(
        current_stage="S6", incoming_stage="S4", incoming_status="collecting", recoverable=True
    ) == ("S6", True)
    assert resolve_runtime_stage(
        current_stage="S6", incoming_stage="S5", incoming_status="uploading", recoverable=True
    ) == ("S6", True)
    assert resolve_runtime_stage(
        current_stage="S4", incoming_stage="S5", incoming_status="uploading", recoverable=True
    ) == ("S5", False)
    # 不可自愈失败必须能落在真实失败阶段，用于定界
    assert resolve_runtime_stage(
        current_stage="S6", incoming_stage="S4", incoming_status="failed", recoverable=False
    ) == ("S4", False)


def test_runtime_state_rejects_displaced_client_and_ignores_regression() -> None:
    """接管后旧票据 401；阶段回退与过期观测只记 ignored，不写库。"""
    tid = uuid4()
    row = {
        "task_id": str(tid),
        "case_id": "Q2026112900031",
        "status": "completed",
        "progress": 100,
        "delivery_status": "none",
        "current_stage": "S6",
        "archive_path": None,
        "archive_size": None,
        "archive_sha256": None,
        "detail": {},
        "trace_id": "trace-rt-002",
        "created_by": "client-a",
    }
    session = _FakeRuntimeSession(row, active_client={"client_id": "client-b", "client_epoch": 2})
    client = _build_evidence_client(session)

    old_ticket = LogCollectEvidenceTicket().issue(str(tid), client_id="client-a", client_epoch=1)
    rejected = client.post(
        f"/api/direct/log-collect/tasks/{tid}/runtime-state",
        headers={"X-Evidence-Ticket": old_ticket},
        json={"stage": "S6", "status": "completed", "progress": 100},
    )
    assert rejected.status_code == 401

    new_ticket = LogCollectEvidenceTicket().issue(str(tid), client_id="client-b", client_epoch=2)
    regressed = client.post(
        f"/api/direct/log-collect/tasks/{tid}/runtime-state",
        headers={"X-Evidence-Ticket": new_ticket},
        json={"stage": "S4", "status": "collecting", "progress": 40},
    )
    assert regressed.status_code == 200
    assert regressed.json()["ignored"] is True
    assert regressed.json()["reason"] == "stage_regressed"
    assert session.row["current_stage"] == "S6"
    assert session.row["progress"] == 100

    session.row["detail"] = {"runtime_state": {"observed_at": datetime.now(UTC).isoformat()}}
    stale = client.post(
        f"/api/direct/log-collect/tasks/{tid}/runtime-state",
        headers={"X-Evidence-Ticket": new_ticket},
        json={
            "stage": "S6",
            "status": "completed",
            "progress": 100,
            "observed_at": (datetime.now(UTC) - timedelta(hours=1)).isoformat(),
        },
    )
    assert stale.status_code == 200
    assert stale.json()["ignored"] is True
    assert stale.json()["reason"] == "stale_observation"


# ── 7. 2026-11-30 P0 闭环：跨端门禁脱敏、epoch 严格校验与同阶段 status 单调 ──────


def test_evidence_ticket_refuses_zero_epoch_v2() -> None:
    """未提供真实 epoch(>=1) 时不得签出 epoch=0 的伪 v2 票据绕过 fencing。"""
    ticket = LogCollectEvidenceTicket()
    degraded = ticket.issue("task-1", client_id="client-a", client_epoch=0)
    assert not degraded.startswith("v2.")
    claims = ticket.verify("task-1", degraded)
    assert claims is not None
    assert claims.client_id is None
    assert claims.client_epoch is None


def test_sync_entry_and_takeover_access_gate(monkeypatch) -> None:
    """非壳业务工单跨端返回 404；壳工单未接管前 sync-entry 返回脱敏摘要且隐藏任务与节点 IP。"""
    case_id = "Q2026113000001"
    running_task = _make_task(case_id=case_id, origin_node_ip="192.168.0.180", ips=["all"])
    fake_session = AsyncMock()

    monkeypatch.setattr(
        LogCollectReconcileService,
        "is_client_active_or_owner",
        AsyncMock(return_value=False),
    )
    monkeypatch.setattr(
        LogCollectReconcileService,
        "sync_case_entry",
        AsyncMock(
            return_value={
                "case_id": case_id,
                "case_exists": True,
                "case_state": "running",
                "checked_at": datetime.now(UTC),
                "log_server_status": "ok",
                "needs_node_probe": True,
                "reconcile": {"promoted_count": 0, "backfilled_count": 0, "session_updated_count": 0},
                "active_client": {
                    "client_id": "client-a",
                    "client_epoch": 1,
                    "is_active": True,
                    "ssh_host": "192.168.0.180",
                },
                "clients": [{"client_id": "client-a", "client_epoch": 1, "is_active": True}],
                "is_active_client": False,
                "tasks": [running_task],
                "summary": {"total": 1, "running": 1, "ended": 0},
                "trace_id": "trace-gate-1",
            }
        ),
    )

    app = FastAPI()
    app.include_router(log_collect_cases.router)
    app.dependency_overrides[log_collect_cases._get_session] = lambda: fake_session
    app.dependency_overrides[get_client_id] = lambda: "client-b"
    client = TestClient(app)

    # 1. 非壳正式对话工单：跨端 sync-entry 与 takeover 均 404
    monkeypatch.setattr(
        log_collect_cases,
        "resolve_data_access",
        AsyncMock(
            return_value={
                "exists": True,
                "owned": False,
                "shell_case": False,
                "task_granted": False,
                "data_access": False,
            }
        ),
    )
    assert client.post(f"/api/log-collect/cases/{case_id}/sync-entry", json={}).status_code == 404
    assert (
        client.post(
            f"/api/log-collect/cases/{case_id}/takeover",
            json={"ssh_host": "192.168.0.180", "ssh_port": 22, "ssh_user": "admin", "ssh_verified": True},
        ).status_code
        == 404
    )

    # 2. 日志壳工单：跨端未接管前 sync-entry 返回脱敏摘要，不暴露 tasks/clients/active_client
    monkeypatch.setattr(
        log_collect_cases,
        "resolve_data_access",
        AsyncMock(
            return_value={
                "exists": True,
                "owned": False,
                "shell_case": True,
                "task_granted": False,
                "data_access": False,
            }
        ),
    )
    redacted = client.post(f"/api/log-collect/cases/{case_id}/sync-entry", json={})
    assert redacted.status_code == 200
    payload = redacted.json()
    assert payload["requires_takeover"] is True
    assert payload["case_state"] == "running"
    assert payload["summary"] == {"total": 1, "running": 1, "ended": 0}
    assert payload["tasks"] == []
    assert payload["clients"] == []
    assert payload["active_client"] is None
    assert payload["active_task_evidence_ticket"] is None


def test_runtime_state_blocks_same_stage_status_regression() -> None:
    """同阶段 S5 内 completed 不能被同秒或乱序的 uploading 写回。"""
    assert resolve_runtime_status(
        current_status="completed", incoming_status="uploading", recoverable=True
    ) == ("completed", True)
    assert resolve_runtime_status(
        current_status="uploading", incoming_status="collecting", recoverable=True
    ) == ("uploading", True)
    assert resolve_runtime_status(
        current_status="uploading", incoming_status="completed", recoverable=True
    ) == ("completed", False)
    assert resolve_runtime_status(
        current_status="uploading", incoming_status="failed", recoverable=False
    ) == ("failed", False)

    tid = uuid4()
    row = {
        "task_id": str(tid),
        "case_id": "Q2026113000002",
        "status": "completed",
        "progress": 100,
        "delivery_status": "none",
        "current_stage": "S5",
        "archive_path": None,
        "archive_size": None,
        "archive_sha256": None,
        "detail": {},
        "trace_id": "trace-rt-status-mono",
        "created_by": "client-a",
    }
    session = _FakeRuntimeSession(row, active_client={"client_id": "client-a", "client_epoch": 1})
    client = _build_evidence_client(session)
    ticket = LogCollectEvidenceTicket().issue(str(tid), client_id="client-a", client_epoch=1)

    res = client.post(
        f"/api/direct/log-collect/tasks/{tid}/runtime-state",
        headers={"X-Evidence-Ticket": ticket},
        json={"stage": "S5", "status": "uploading", "progress": 90},
    )
    assert res.status_code == 200
    assert res.json()["ignored"] is True
    assert res.json()["reason"] == "status_regressed"
    assert session.row["status"] == "completed"
    assert session.row["progress"] == 100


# ── 8. 2026-11-30 P2 韧性与可观测性收口：会话过滤、未知来源文案、分页与积压指标 ──


def test_select_session_for_task_excludes_ended_sessions() -> None:
    """已结束/已取消/已失败的残留会话不得覆盖当前运行态进度。"""
    now = datetime.now(UTC)
    task = _make_task(created_at=now - timedelta(minutes=10), relay_upload_id="uid-1")
    sessions = [
        {"upload_id": "uid-1", "start_time": now.isoformat(), "status": "cancelled"},
        {"upload_id": "uid-2", "start_time": (now - timedelta(minutes=1)).isoformat(), "status": "completed"},
        {"upload_id": "uid-3", "start_time": (now - timedelta(minutes=2)).isoformat(), "status": "uploading"},
    ]
    hit = select_session_for_task(task, sessions)
    assert hit is not None
    assert hit["upload_id"] == "uid-3"

    # 全部为已结束会话时返回 None
    assert select_session_for_task(task, sessions[:2]) is None


def test_display_differentiates_manual_web_vs_unknown_source() -> None:
    """manual_log_server 展示标签按 detail.upload_source 区分手动上传与来源未知。"""
    web_task = _make_task(
        task_source="manual_log_server",
        status="completed",
        delivery_status="delivered",
        upload_mode="none",
        detail={"upload_source": "web_manual"},
    )
    unknown_task = _make_task(
        task_source="manual_log_server",
        status="completed",
        delivery_status="delivered",
        upload_mode="none",
        detail={"upload_source": "unknown"},
    )
    assert derive(web_task)["display"]["task_source_label"] == "日志服务器手动上传"
    assert derive(unknown_task)["display"]["task_source_label"] == "日志服务器归档（来源未知）"


@pytest.mark.asyncio
async def test_reconcile_running_cases_paginates_and_tracks_starved_cases(monkeypatch) -> None:
    """周期对账支持分页扫描、在外部 HTTP 前释放只读事务，并准确统计 starved_cases。"""
    from app.config import settings

    monkeypatch.setattr(settings, "LOG_COLLECT_RELAY_URL", "https://log-server.local")
    commits: list[str] = []
    batch_calls: list[list[str]] = []

    class _Session:
        async def execute(self, stmt, params=None):
            sql = str(stmt)
            res = MagicMock()
            if "pg_try_advisory_lock" in sql:
                res.scalar.return_value = True
                return res
            if "pg_advisory_unlock" in sql:
                return res
            if "WITH candidates AS" in sql:
                # 模拟数据库有 5 个待扫工单，但本轮 scan_cap=4（batch_size=2, max_pages=2）
                res.all.return_value = [
                    ("Q2026113000001", 5),
                    ("Q2026113000002", 5),
                    ("Q2026113000003", 5),
                    ("Q2026113000004", 5),
                ]
                return res
            return res

        async def commit(self):
            commits.append("commit")

    class _Relay:
        async def batch_case_status(self, http, case_ids, trace_id=None):
            # 调用外部 HTTP 前必须已经 commit 结束只读查询事务
            assert len(commits) >= 1
            batch_calls.append(list(case_ids))
            return "ok", {"items": {cid: {"archives": [], "sessions": []} for cid in case_ids}}

    svc = LogCollectReconcileService(_Session(), relay_client=_Relay())
    svc.apply_log_server_snapshot = AsyncMock(
        return_value={
            "promoted_task_ids": [],
            "bound_legacy_task_ids": [],
            "session_updated_task_ids": [],
            "backfilled_count": 0,
            "needs_node_probe": False,
        }
    )

    result = await svc._reconcile_running_cases_locked(batch_size=2, max_pages=2)
    assert batch_calls == [
        ["Q2026113000001", "Q2026113000002"],
        ["Q2026113000003", "Q2026113000004"],
    ]
    assert result["cases_checked"] == 4
    assert result["starved_cases"] == 1
    assert len(commits) == 3  # 1 次只读释放 + 2 页短事务提交


@pytest.mark.asyncio
async def test_backfill_manual_archive_handles_integrity_error_idempotently() -> None:
    """并发插入撞唯一索引抛出 IntegrityError 时应幂等回滚返回 False 而非 500。"""
    from sqlalchemy.exc import IntegrityError

    session = AsyncMock()
    session.execute.side_effect = IntegrityError("INSERT", {}, Exception("duplicate key"))
    svc = LogCollectReconcileService(session)

    inserted = await svc._backfill_manual_archive(
        "Q2026113000099",
        {"stored_name": "Q2026113000099.zip", "size": 2048, "sha256": "a" * 64},
        client_id="client-a",
        trigger="entry",
        trace_id="trace-ie-1",
    )
    assert inserted is False
    session.rollback.assert_awaited_once()


# ── 8. detail 写回必须原子合并：对账不得覆盖并发写入的 artifact_* ──────────────


def _artifact_task(**overrides) -> LogCollectTask:
    """构造带内容核验结论的 ORM 任务：模拟证据线程刚写完 artifact_* 的那一行。"""
    now = datetime.now(UTC)
    defaults = {
        "task_id": uuid4(),
        "case_id": "Q2026113001619",
        "origin_node_ip": "192.168.0.180",
        "modules": ["system"],
        "date_from": now.date(),
        "date_to": now.date(),
        "ips": ["192.168.0.180"],
        "status": "uploading",
        "progress": 100,
        "upload_mode": "acli_direct",
        "delivery_status": "uploading",
        "relay_status": "none",
        "task_source": "platform",
        "current_stage": "S5",
        "created_by": "client-a",
        "created_at": now - timedelta(minutes=5),
        "detail": {
            "artifact_quality": "ok",
            "artifact_reason": "ok",
            "artifact_manifest": {"quality": "ok", "entry_count": 7},
        },
    }
    defaults.update(overrides)
    return LogCollectTask(**defaults)


def _detail_merge_calls(session: AsyncMock) -> list[dict]:
    """取出本轮 detail 合并语句的参数（只认 jsonb ``||`` 合并的那条）。"""
    patches: list[dict] = []
    for call in session.execute.await_args_list:
        sql = str(call.args[0]) if call.args else ""
        if "|| CAST(:patch AS jsonb)" in sql:
            patches.append(json.loads(call.args[1]["patch"]))
    return patches


@pytest.mark.asyncio
async def test_reconcile_promote_merges_detail_and_keeps_artifact_keys() -> None:
    """转正只并上自己的键；并发落库的 artifact_* 不得被整块 detail 覆盖（Q2026113001619）。"""
    case_id = "Q2026113001619"
    task = _artifact_task(case_id=case_id)
    archive = {
        "stored_name": f"{case_id}.zip",
        "size": 2286470649,
        "mtime_iso": datetime.now(UTC).isoformat(),
        "sha256": "3" * 64,
        "archive_bind_key": f"sha256:{'3' * 64}",
        "upload_source": "acli_direct",
        "task_id": str(task.task_id),
    }
    session = AsyncMock()
    svc = LogCollectReconcileService(session)
    svc.task_repo.list_by_case = AsyncMock(return_value=([task], 1))

    res = await svc.apply_log_server_snapshot(
        case_id, {"archives": [archive], "sessions": []}, trigger="periodic"
    )

    assert res["promoted_task_ids"] == [str(task.task_id)]
    patches = _detail_merge_calls(session)
    assert len(patches) == 1
    assert set(patches[0]) == {"p1_archive_check", "log_server_reconciled_at"}
    assert patches[0]["p1_archive_check"]["verified"] is True
    # 内存视图必须保留外部写入的结论；detail 也不能被标脏，否则 flush 会整块重写
    assert task.detail["artifact_quality"] == "ok"
    assert task.detail["artifact_manifest"]["entry_count"] == 7
    assert inspect(task).attrs.detail.history.has_changes() is False


@pytest.mark.asyncio
async def test_reconcile_session_refresh_merges_detail_atomically() -> None:
    """进行中任务的 S5/S6 会话刷新同样只能合并 log_server_session 一个键。"""
    case_id = "Q2026113001620"
    task = _artifact_task(case_id=case_id)
    session_snapshot = {
        "task_id": str(task.task_id),
        "status": "uploading",
        "progress": 60,
        "uploaded_size": 600,
        "file_size": 1000,
        "upload_source": "acli_direct",
        "start_time": datetime.now(UTC).isoformat(),
    }
    session = AsyncMock()
    svc = LogCollectReconcileService(session)
    svc.task_repo.list_by_case = AsyncMock(return_value=([task], 1))

    res = await svc.apply_log_server_snapshot(
        case_id, {"archives": [], "sessions": [session_snapshot]}, trigger="periodic"
    )

    assert res["session_updated_task_ids"] == [str(task.task_id)]
    patches = _detail_merge_calls(session)
    assert len(patches) == 1
    assert set(patches[0]) == {"log_server_session"}
    assert patches[0]["log_server_session"]["progress"] == 60
    assert task.detail["artifact_quality"] == "ok"
    assert inspect(task).attrs.detail.history.has_changes() is False
