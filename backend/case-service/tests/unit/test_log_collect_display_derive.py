"""三维展示派生（phase/conclusion/conditions）与写入收口的行为测试。

覆盖两个真实事故形态，避免以后有人"顺手"把结论改回用 status 推断：
    Q2026111201130  采集"完成"但零产物、从未交付 → failed + artifact_missing
    Q2026111200624  608 字节空壳包 + 交付成功     → partial（不得绿色成功）
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock, MagicMock

import pytest
from app.domain.log_collect_display import (
    assess_artifact,
    delivery_evidence_ok,
    derive,
    derive_phase,
    snapshot_artifact_evidence,
)
from app.models.log_collect import LogCollectTask
from app.repositories.log_collect_repo import LogCollectTaskRepository
from app.schemas.log_collect import LogCollectTaskPatch
from app.services.log_collect_service import LogCollectService

NOW = datetime(2026, 11, 12, 12, 0, tzinfo=UTC)


def make_task(**overrides) -> dict:
    data = {
        "status": "completed",
        "progress": 100,
        "upload_mode": "bridge_relay",
        "delivery_status": "none",
        "relay_status": "none",
        "archive_size": None,
        "object_size": None,
        "detail": {},
    }
    data.update(overrides)
    return data


def key_list(payload: dict) -> list[str]:
    return [item["key"] for item in payload["display"]["conditions"]]


class TestConclusion:
    def test_zero_artifact_never_delivered_is_failed(self):
        """1130：不能因为 status=completed 就显示「已交付」或「进行中」。"""
        payload = derive(make_task(), now=NOW)

        assert payload["display"]["conclusion"] == "failed"
        assert payload["display"]["phase"] == "settled"
        # 终态未交付不能再合成 100%，否则管理端又是「已完成 100% + 交付未开始」同屏。
        assert payload["display"]["progress_percent"] is None
        assert key_list(payload) == ["artifact_missing", "handoff_pending"]
        assert payload["artifact"]["quality"] == "invalid"
        assert payload["artifact"]["reason"] == "missing"
        assert payload["artifact"]["size_text"] == "—"

    def test_delivered_shell_package_is_partial_not_success(self):
        """0624：608 字节空壳包即使 delivery+relay 都成功，也只能是「有疑点」。"""
        payload = derive(
            make_task(delivery_status="delivered", relay_status="success", archive_size=608, object_size=608),
            now=NOW,
        )

        assert payload["display"]["conclusion"] == "partial"
        assert payload["display"]["conclusion_tone"] != "success"
        # 已交付终态仍按分段给 100：进度表示链路走完，不代表产物合格。
        assert payload["display"]["progress_percent"] == 100
        assert key_list(payload) == ["artifact_missing"]
        assert payload["artifact"]["size_text"] == "608 B"
        assert payload["artifact"]["reason"] == "too_small"

    def test_success_requires_content_evidence(self):
        payload = derive(
            make_task(delivery_status="delivered", relay_status="success", archive_size=2 * 1024**3),
            manifest={"quality": "ok", "reason": "ok", "entry_count": 982},
            now=NOW,
        )

        assert payload["display"]["conclusion"] == "success"
        assert key_list(payload) == ["artifact_verified"]
        assert payload["artifact"]["entry_count"] == 982

    def test_delivered_without_platform_evidence_is_partial(self):
        """只有 acli 自报、平台没回查过 → 不能宣称成功。"""
        payload = derive(
            make_task(
                delivery_status="delivered",
                relay_status="none",
                archive_size=2 * 1024**3,
                detail={"artifact_quality": "ok", "artifact_reason": "ok"},
            ),
            now=NOW,
        )

        assert payload["display"]["conclusion"] == "partial"
        assert key_list(payload) == ["artifact_verified", "delivered_unverified"]

    def test_queued_delivery_is_unfinished_not_failed(self):
        """01229：包在节点上、交付已登记但没拉走 → 「未完成·待补交付」。

        判 failed 会与「交付已登记、可点上传到平台重试」同屏，用户只能理解成
        "这次白采了"，于是去重新收集——覆盖掉节点上那份 454MB 的包。
        """
        payload = derive(
            make_task(delivery_status="queued", archive_size=475_693_225),
            now=NOW,
        )

        assert payload["display"]["conclusion"] == "unfinished"
        # 语气必须是警告而不是错误：这是可续传的中间态，不是终态失败
        assert payload["display"]["conclusion_tone"] == "warning"
        assert payload["display"]["conclusion_label"] == "未完成 · 待补交付"
        # 结论里的"可补交付"必须与 handoff_pending 条件一致，不能各说各话
        assert "handoff_pending" in key_list(payload)

    def test_failed_and_cancelled_short_circuit(self):
        assert derive(make_task(status="failed"), now=NOW)["display"]["conclusion"] == "failed"
        assert derive(make_task(status="cancelled"), now=NOW)["display"]["conclusion"] == "cancelled"

    def test_failed_status_with_verified_delivery_is_not_failed(self):
        """2026-11-20：归档已由 5888 核验且交付已登记，节点迟到失败不得盖掉交付事实。"""
        payload = derive(
            make_task(
                status="failed",
                delivery_status="delivered",
                archive_size=2 * 1024**3,
                object_size=2 * 1024**3,
                detail={"p1_archive_check": {"verified": True}},
            ),
            now=NOW,
        )

        assert payload["display"]["conclusion"] == "partial"  # 无内容清单时不冒充绿色成功
        assert payload["display"]["conclusion"] != "failed"

    def test_failed_without_evidence_is_still_failed(self):
        """对抗性守门：delivered 但无核验快照，仍按失败处理。"""
        payload = derive(
            make_task(status="failed", delivery_status="delivered", archive_size=2 * 1024**3),
            now=NOW,
        )
        assert payload["display"]["conclusion"] == "failed"

    def test_evidence_without_delivery_registration_is_still_failed(self):
        """对抗性守门：手工上传/旧包即使有观测，也不能绕过交付登记翻正。"""
        payload = derive(
            make_task(
                status="failed",
                delivery_status="none",
                relay_status="success",
                detail={"archive_confirmation": {"verified": True}},
            ),
            now=NOW,
        )
        assert payload["display"]["conclusion"] == "failed"

    def test_case_archive_fact_does_not_rewrite_failed_conclusion(self):
        """工单级归档事实只作为观察条件，不能把本轮失败写成已交付。"""
        payload = derive(
            make_task(status="failed"),
            now=NOW,
            case_archive_verified=True,
        )
        assert payload["display"]["conclusion"] == "failed"
        assert "case_archive_verified" in key_list(payload)

    def test_delivered_is_settled_even_if_node_never_finished(self):
        """节点卡在 uploading 但平台已收妥：不能永远算「传输中」。"""
        payload = derive(
            make_task(
                status="uploading",
                progress=80,
                delivery_status="delivered",
                relay_status="success",
                archive_size=2 * 1024**3,
            ),
            now=NOW,
        )

        assert payload["display"]["phase"] == "settled"
        assert payload["display"]["conclusion"] != "pending"

    @pytest.mark.parametrize(
        ("delivery_status", "expected_phase"),
        [
            ("none", "settled"),
            ("pulling", "fetching"),
            ("uploading", "uploading"),
            ("relaying", "relaying"),
        ],
    )
    def test_delivery_phase_wins_over_settled_status(self, delivery_status, expected_phase):
        task = make_task(status="completed", delivery_status=delivery_status)
        assert derive_phase(task) == expected_phase


class TestArtifactEvidence:
    def test_collecting_does_not_infer_missing_artifact(self):
        """采集途中还没有包是正常现象，不能提前报「未取到有效日志」。"""
        payload = derive(make_task(status="collecting", progress=40, archive_size=None), now=NOW)

        assert payload["artifact"]["quality"] == "unknown"
        assert key_list(payload) == []
        assert payload["display"]["conclusion"] == "pending"

    def test_p1_deleted_package_is_not_failed(self):
        """P1 直传成功后 acli 自删节点包：体积缺失不是失败证据。"""
        payload = derive(
            make_task(
                upload_mode="acli_direct",
                delivery_status="delivered",
                detail={"p1_archive_check": {"verified": True}},
            ),
            now=NOW,
        )

        assert payload["artifact"]["quality"] == "unknown"
        assert payload["artifact"]["source"] == "deleted_after_delivery"
        assert payload["display"]["conclusion"] == "partial"
        assert key_list(payload) == ["artifact_uninspected"]

    def test_package_failed_never_claims_not_inspected(self):
        """节点自证打包失败时，体积缺失是「没有产物」，不是「尚未探测」。

        Q2026120301306 / 20a94352：zip 返回 14 且 chmod 报 cannot access，
        平台已两次查空（5888 归档核验 + 节点读包尾），却在页面上显示
        「尚未探测包内容」，source 还写成 deleted_after_delivery（正常自删）。
        这条断言把「事实已知为空」与「尚未探测」彻底分开。
        """
        payload = derive(
            make_task(
                upload_mode="acli_direct",
                delivery_status="none",
                detail={
                    "p1_archive_check": {"verified": False, "reason": "archive_missing"},
                    "collect_alerts": [{"code": "LC-COLLECT-003", "node_ip": "192.168.10.230"}],
                },
            ),
            now=NOW,
        )

        assert payload["artifact"]["quality"] == "invalid"
        assert payload["artifact"]["reason"] == "missing"
        assert payload["artifact"]["source"] == "size_inference"
        assert "artifact_uninspected" not in key_list(payload)
        assert "package_failed" in key_list(payload)

    def test_package_failed_does_not_override_delivered_bytes(self):
        """已交付仍按「自删」处理：字节到了证明包存在过，不能被 003 改写。

        sfd_main.py 先打印完成、再打包上传；上传成功后节点同样自删压缩包。
        delivered 时体积缺失是正常现象，此时 003 也不能把它写成「未取到压缩包」。
        """
        payload = derive(
            make_task(
                upload_mode="acli_direct",
                delivery_status="delivered",
                detail={
                    "p1_archive_check": {"verified": True},
                    "collect_alerts": [{"code": "LC-COLLECT-003", "node_ip": "192.168.10.230"}],
                },
            ),
            now=NOW,
        )

        assert payload["artifact"]["source"] == "deleted_after_delivery"
        assert payload["artifact"]["reason"] == "not_inspected"

    def test_manifest_beats_recorded_snapshot(self):
        quality, reason, source = assess_artifact(
            make_task(detail={"artifact_quality": "invalid", "artifact_reason": "missing"}),
            {"quality": "ok", "reason": "ok"},
        )

        assert (quality, reason, source) == ("ok", "ok", "manifest")

    def test_snapshot_only_writes_for_settled_tasks(self):
        assert snapshot_artifact_evidence(make_task(status="collecting", archive_size=None)) is None

        snapshot = snapshot_artifact_evidence(make_task(archive_size=608))

        assert snapshot is not None
        assert snapshot["artifact_quality"] == "invalid"
        assert snapshot["artifact_evidence"] == "size_inference"

    def test_snapshot_never_overrides_probe_result(self):
        task = make_task(detail={"artifact_quality": "ok", "artifact_reason": "ok"}, archive_size=None)
        assert snapshot_artifact_evidence(task) is None


class TestTransferAndNetwork:
    def test_composite_progress_uses_bands(self):
        metric = {
            "stage": "uploading",
            "bytes_done": 512 * 1024 * 1024,
            "bytes_total": 1024 * 1024 * 1024,
            "rate_bps": 8 * 1024 * 1024,
        }
        payload = derive(
            make_task(status="completed", delivery_status="uploading", archive_size=1024**3),
            metrics=metric,
            now=NOW,
        )

        assert payload["display"]["progress_percent"] == 75
        assert payload["transfer"]["rate_text"] == "8.00 MiB/s"
        assert payload["transfer"]["stage_label"] == "上传"

    def test_delivery_without_metrics_reports_unknown_progress(self):
        """老桥接端不上报时必须留空（界面显示 —），不许拿 0/100 顶替。"""
        payload = derive(
            make_task(status="completed", delivery_status="uploading", archive_size=1024**3),
            now=NOW,
        )

        assert payload["transfer"] is None
        assert payload["display"]["progress_percent"] is None

    def test_network_grading_only_uses_relevant_target(self):
        probes = [
            {"target": "log_server", "grade": "poor", "reachable": False, "created_at": NOW},
            {"target": "platform_data", "grade": "good", "reachable": True, "created_at": NOW},
        ]

        p2 = derive(make_task(status="collecting", progress=40), probes=probes, now=NOW)
        assert p2["network"]["grade"] == "good"
        assert "network_degraded" not in key_list(p2)

        p1 = derive(
            make_task(status="collecting", progress=40, upload_mode="acli_direct"),
            probes=probes,
            now=NOW,
        )
        assert p1["network"]["grade"] == "poor"
        assert "network_degraded" in key_list(p1)

    def test_stalled_transfer_surfaces_condition(self):
        metric = {"stage": "relaying", "stalled": True, "created_at": NOW - timedelta(seconds=180)}
        payload = derive(make_task(delivery_status="relaying", archive_size=1024**3), metrics=metric, now=NOW)

        assert "stalled" in key_list(payload)
        assert payload["transfer"]["stalled_seconds"] == 180

    def test_settled_task_drops_residual_stalled_snapshot(self):
        """Q2026121400485：已交付+已核验的任务不得因残留快照继续报「传输已停滞」。

        终态任务的最后一帧传输样本常带 stalled=true（交付成功那一刻写入），
        若照抄进展示，就会出现「结论=已交付」与「传输已停滞 7727 秒」自相矛盾，
        且秒数随 now 单调增长。
        """
        stale = {"stage": "uploading", "percent": 100.0, "stalled": True, "created_at": NOW - timedelta(hours=2)}
        payload = derive(
            make_task(
                status="completed",
                delivery_status="delivered",
                relay_status="success",
                archive_size=3_795_960_556,
                object_size=3_795_960_556,
            ),
            metrics=stale,
            now=NOW,
        )

        assert payload["display"]["phase"] == "settled"
        assert "stalled" not in key_list(payload)
        assert payload["transfer"]["stalled"] is False
        assert payload["transfer"]["stalled_seconds"] is None

    @pytest.mark.parametrize(
        ("delivery_status", "expected_phase"),
        [("queued", "settled"), ("pulling", "fetching"), ("uploading", "uploading")],
    )
    def test_completed_but_delivery_open_keeps_stalled(self, delivery_status, expected_phase):
        """Q2026121400765：采集结束≠传输终结，交付仍挂着时必须保留停滞提示。

        这类任务 status=completed，但交付还在 queued/pulling/uploading；旧实现按
        phase 判 settled，把最后一帧 stalled=true 一并丢掉，界面只剩「待补交付」，
        用户分不清「刚点上传」与「已经空转两天」。queued 时 phase 恰好是 settled，
        正是漏洞最直接的形态。
        """
        stale = {"stage": "uploading", "percent": 100.0, "stalled": True, "created_at": NOW - timedelta(hours=40)}
        payload = derive(
            make_task(
                status="completed",
                delivery_status=delivery_status,
                archive_size=3 * 1024**3,
                delivery_started_at=NOW - timedelta(hours=40),
            ),
            metrics=stale,
            now=NOW,
        )

        assert payload["display"]["phase"] == expected_phase
        assert payload["transfer"]["stalled"] is True
        assert payload["transfer"]["stalled_seconds"] == 40 * 3600
        assert "stalled" in key_list(payload)

    def test_failed_delivery_drops_residual_stalled(self):
        """交付已失败属传输终结：最后一帧 stalled 不能继续报，否则失败与"还在传"同屏。"""
        stale = {"stage": "uploading", "percent": 40.0, "stalled": True, "created_at": NOW - timedelta(hours=2)}
        payload = derive(
            make_task(status="failed", delivery_status="failed", archive_size=1024**3),
            metrics=stale,
            now=NOW,
        )

        assert payload["transfer"]["stalled"] is False

    def test_p1_direct_in_flight_keeps_stalled(self):
        """P1 直传在途（status=uploading、delivery_status=none）不得被判成传输终结。"""
        stale = {"stage": "uploading", "percent": 30.0, "stalled": True, "created_at": NOW - timedelta(seconds=180)}
        payload = derive(
            make_task(status="uploading", delivery_status="none", archive_size=1024**3),
            metrics=stale,
            now=NOW,
        )

        assert payload["display"]["phase"] == "uploading"
        assert payload["transfer"]["stalled"] is True
        assert "stalled" in key_list(payload)


@pytest.fixture
def service() -> LogCollectService:
    return LogCollectService(MagicMock(spec=LogCollectTaskRepository))


def _mock_task(**overrides) -> MagicMock:
    task = MagicMock(spec=LogCollectTask)
    task.status = "pending"
    task.progress = 0
    task.detail = {}
    task.delivery_status = "none"
    task.relay_status = "none"
    task.upload_mode = "bridge_relay"
    task.archive_size = None
    task.object_size = None
    task.error_code = None
    task.error_message = None
    task.trace_id = "trace-test"
    for key, value in overrides.items():
        setattr(task, key, value)
    return task


class TestWriteSide:
    async def test_node_observed_drives_status_and_keeps_audit(self, service):
        task = _mock_task()
        service.repository.get_by_id = AsyncMock(return_value=task)
        service.repository.flush = AsyncMock()
        service.repository.refresh = AsyncMock()

        result = await service.update_task(
            "11111111-1111-1111-1111-111111111111",
            LogCollectTaskPatch(node_observed={"status": "collecting", "progress": 25}),
        )

        assert result.status == "collecting"
        assert result.progress == 25
        assert result.detail["write_audit"]["node_observed_keys"] == ["progress", "status"]

    async def test_client_cannot_forge_artifact_evidence(self, service):
        """detail 是证据容器：客户端带 artifact_quality 必须被丢弃并留痕。"""
        task = _mock_task()
        service.repository.get_by_id = AsyncMock(return_value=task)
        service.repository.flush = AsyncMock()
        service.repository.refresh = AsyncMock()

        result = await service.update_task(
            "11111111-1111-1111-1111-111111111111",
            LogCollectTaskPatch(
                node_observed={
                    "status": "collecting",
                    "detail": {"artifact_quality": "ok", "note": "现场观察"},
                }
            ),
        )

        assert "artifact_quality" not in result.detail
        assert result.detail["note"] == "现场观察"
        assert "detail.artifact_quality" in result.detail["write_audit"]["ignored"]

    async def test_legacy_status_patch_is_audited(self, service):
        """老前端仍可直接写 status/progress，但必须留下「这是兼容入参」的痕迹。"""
        task = _mock_task()
        service.repository.get_by_id = AsyncMock(return_value=task)
        service.repository.flush = AsyncMock()
        service.repository.refresh = AsyncMock()

        result = await service.update_task(
            "11111111-1111-1111-1111-111111111111", LogCollectTaskPatch(status="collecting")
        )

        assert result.status == "collecting"
        assert result.detail["write_audit"]["legacy"] == {"status": "collecting"}


class TestScopeComponentAttribution:
    """三段五组件 + S1-S8 + 首个异常点：用户「一眼定界」的可回归验收。"""

    def waiting_task(self, minutes_ago: int = 0, reason: str = "archive_missing", **overrides) -> dict:
        checked_at = (NOW - timedelta(minutes=minutes_ago)).isoformat().replace("+00:00", "Z")
        data = {
            "status": "completed",
            "upload_mode": "acli_direct",
            "delivery_status": "none",
            "relay_status": "none",
            "trace_id": "trace-Q2026111300155",
            "detail": {
                "p1_archive_check": {
                    "verified": False,
                    "reason": reason,
                    "checked_at": checked_at,
                }
            },
        }
        data.update(overrides)
        return make_task(**data)

    def test_archive_verify_window_is_pending_not_failed(self):
        """上线首错：31 秒归档命名竞态不是失败，结论必须是「核验中」。"""
        display = derive(self.waiting_task(), now=NOW)["display"]

        assert display["phase"] == "verifying"
        assert display["phase_label"] == "核验中"
        assert display["conclusion"] == "pending"
        assert display["progress_percent"] is None
        assert key_list({"display": display}) == ["verifying_archive"]
        assert display["fault_attribution"]["code"] == "LC-HTP-001"
        assert display["fault_attribution"]["customer_text"] == (
            "htp平台：归档核验未完成，正在等待日志服务器发布归档名；请等待最多10分钟或点「重新核验归档」，不要重新收集"
        )
        assert display["trace_id"] == "trace-Q2026111300155"
        assert next(s for s in display["stages"] if s["key"] == "S6")["status"] == "waiting"

    def test_archive_verify_window_expires_to_honest_terminal(self):
        """等满 10 分钟仍查不到才落终态，且归因到日志服务器而非采集端。"""
        payload = derive(self.waiting_task(minutes_ago=11), now=NOW)
        display = payload["display"]

        assert display["phase"] == "settled"
        assert display["conclusion"] == "failed"
        assert display["fault_attribution"]["code"] == "LC-5888-004"
        # P1 平台不留副本、节点包自删：体积缺失不能被写成「未取到有效日志」。
        assert "artifact_missing" not in key_list(payload)
        assert "handoff_pending" in key_list(payload)

    def test_stale_previous_archive_waits_instead_of_mismatch_card(self):
        """Q2026111700614：大包上传中规范名仍挂旧包（stale_archive）是窗口内竞态。

        旧实现把它渲成「归档件大小或时间不一致」红卡，客户在包正在落地时
        被劝去找管理员；现在与 archive_missing 同走有界等待口径。
        """
        display = derive(self.waiting_task(reason="stale_archive"), now=NOW)["display"]

        assert display["phase"] == "verifying"
        assert display["conclusion"] == "pending"
        assert display["fault_attribution"]["code"] == "LC-HTP-001"
        assert next(s for s in display["stages"] if s["key"] == "S6")["status"] == "waiting"

    def test_stale_previous_archive_expires_to_log_server(self):
        """等满窗口规范名仍是旧包：归因 5888 未发布新归档件，而不是大小不一致。"""
        display = derive(self.waiting_task(minutes_ago=11, reason="stale_archive"), now=NOW)["display"]

        assert display["conclusion"] == "failed"
        assert display["fault_attribution"]["code"] == "LC-5888-004"

    def test_size_mismatch_is_not_washed_into_waiting(self):
        """size_mismatch（任务窗口内发布却偏小=疑似截断）不受窗口豁免，仍归 LC-5888-003。"""
        display = derive(self.waiting_task(reason="size_mismatch"), now=NOW)["display"]

        assert display["fault_attribution"]["code"] == "LC-5888-003"
        assert next(s for s in display["stages"] if s["key"] == "S6")["status"] == "failed"

    def test_node_package_failure_beats_archive_waiting(self):
        """节点已证明打包失败时，不能再让用户等 5888（Q2026120301306）。

        插件先打印完成、再打包：zip 返回 14 后仍打 `cluster task collect success!`，
        平台据此写成 completed。若只看 archive_missing，会归因 S6「5888 未发布」，
        把处置方向从「重采」错误甩给管理员核对日志服务器。
        """
        task = self.waiting_task(
            detail={
                "p1_archive_check": {
                    "verified": False,
                    "reason": "archive_missing",
                    "checked_at": NOW.isoformat(),
                    "first_checked_at": NOW.isoformat(),
                },
                "collect_alerts": [
                    {
                        "code": "LC-COLLECT-003",
                        "source": "/sf/log/today/acli/plugins/log_collect/collection_log.log",
                        "node_ip": "192.168.10.230",
                        "file": "/sf/data/x/Q2026120301306",
                        "line": "use zip compress dir: /sf/data/x/Q2026120301306, code: 14",
                        "exit_code": 14,
                    }
                ],
            }
        )
        display = derive(task, now=NOW)["display"]

        assert display["fault_attribution"]["code"] == "LC-COLLECT-003"
        assert display["fault_attribution"]["stage"] == "S4"
        # S4 必须被标成失败：completed 只代表"插件跑完了"，不代表有产物
        assert next(s for s in display["stages"] if s["key"] == "S4")["status"] == "failed"
        # 不再停留在"核验中"
        assert display["phase"] != "verifying"

    def test_package_failure_beats_legacy_exec_003(self):
        """历史任务仍带泛化 LC-EXEC-003 时，S4 打包失败必须压过 S3 旧归因。"""
        task = make_task(
            status="failed",
            error_code="LC-EXEC-003",
            error_message="命令返回非零退出码",
            detail={
                "collect_alerts": [
                    {
                        "code": "LC-COLLECT-003",
                        "line": "use zip compress dir: /sf/data/x/Q2026121600183, code: 15",
                        "exit_code": 15,
                    }
                ]
            },
        )
        display = derive(task, now=NOW)["display"]

        assert display["fault_attribution"]["code"] == "LC-COLLECT-003"
        assert display["fault_attribution"]["stage"] == "S4"
        assert next(s for s in display["stages"] if s["key"] == "S4")["status"] == "failed"

    def test_timeout_alert_with_existing_artifact_does_not_break_s4(self):
        """Q2026121000717：zip 143 超时但包已落盘，S4 不能被判失败。

        节点日志的超时告警是历史快照，抽取层重算不会回头清除它；派生层必须
        以产物证据为准，否则页面会报"写盘空间不足、请重采"，掩盖真正的
        交付故障（客户机临时目录 38 MiB / nodeIP 为空导致重连失败）。
        """
        task = make_task(
            detail={
                "artifact_manifest": {
                    "received": True,
                    "readable": True,
                    "quality": "ok",
                    "entry_count": 19,
                },
                "collect_alerts": [
                    {
                        "code": "LC-COLLECT-003",
                        "source": "/sf/log/today/acli/plugins/log_collect/collection_log.log",
                        "node_ip": "172.16.9.39",
                        "file": "/sf/data/local/acli/tmp/data/log_collect/Q2026121000717",
                        "line": "use zip compress dir: ..., code: 143, error: timeout terminated",
                        "exit_code": 143,
                        "interrupted": True,
                    }
                ],
            }
        )
        display = derive(task, now=NOW)["display"]
        assert next(s for s in display["stages"] if s["key"] == "S4")["status"] == "success"
        attribution = display["fault_attribution"]
        assert attribution is None or attribution["code"] != "LC-COLLECT-003"

    def test_timeout_alert_without_artifact_is_not_package_failure(self):
        """超时且确无产物：不能判"包未生成"，但也绝不能显示 S4 成功。"""
        task = make_task(
            detail={
                "collect_alerts": [
                    {
                        "code": "LC-COLLECT-003",
                        "exit_code": 143,
                        "interrupted": True,
                    }
                ]
            }
        )
        display = derive(task, now=NOW)["display"]
        assert next(s for s in display["stages"] if s["key"] == "S4")["status"] == "unknown"
        attribution = display["fault_attribution"]
        assert attribution is None or attribution["code"] != "LC-COLLECT-003"

    def test_legacy_write_failure_alert_without_flag_still_fails(self):
        """对抗审查：历史 14 号告警没有 interrupted 字段，必须继续按失败处理。"""
        task = make_task(
            detail={
                "p1_archive_check": {
                    "verified": False,
                    "reason": "archive_missing",
                    "checked_at": NOW.isoformat(),
                    "first_checked_at": NOW.isoformat(),
                },
                "collect_alerts": [
                    {
                        "code": "LC-COLLECT-003",
                        "line": "use zip compress dir: /sf/data/x/Q1, code: 14",
                        "exit_code": 14,
                    }
                ],
            }
        )
        display = derive(task, now=NOW)["display"]
        assert display["fault_attribution"]["code"] == "LC-COLLECT-003"
        assert next(s for s in display["stages"] if s["key"] == "S4")["status"] == "failed"

    def test_delivered_flips_waiting_to_delivered_conclusion(self):
        """核验通过后同一任务必须自动刷新结论，不能停在等待态。"""
        assert derive(self.waiting_task(), now=NOW)["display"]["conclusion"] == "pending"

        result = derive(
            self.waiting_task(
                delivery_status="delivered",
                detail={"p1_archive_check": {"verified": True, "reason": "verified"}},
            ),
            now=NOW,
        )["display"]

        assert result["phase"] == "settled"
        assert result["conclusion"] == "partial"
        # 证据没到 ≠ 证据上报失败：没有明确失败陈述时只能「未知」，不得挂归因码。
        # 旧实现在这里直接判 failed + LC-BRIDGE-005，把异步证据的空窗期写成失败
        # （Q2026110302166 页面显示「证据回传失败」，而字节早已到齐）。
        assert result["fault_attribution"] is None
        assert next(s for s in result["stages"] if s["key"] == "S7")["status"] == "unknown"

    def test_no_checked_at_never_hangs_in_waiting(self):
        """对抗：缺时间戳不得无限等待，否则任务会被永久挂起。"""
        payload = derive(
            self.waiting_task(detail={"p1_archive_check": {"verified": False, "reason": "archive_missing"}}),
            now=NOW,
        )
        assert payload["display"]["phase"] != "verifying"

    def test_stages_are_three_scopes_and_five_components(self):
        stages = derive(make_task(), now=NOW)["display"]["stages"]

        assert [stage["key"] for stage in stages] == [f"S{i}" for i in range(1, 9)]
        assert stages[4]["scope_label"] == "内网 → 云端"
        assert stages[6]["scope_label"] == "本地 → 云端"
        components = {c["key"]: c for stage in stages for c in stage["components"]}
        assert set(components) == {"hci", "acli", "bridge", "htp", "log_server"}
        assert components["hci"]["tag"] == "[内网·HCI环境]"
        assert components["log_server"]["scope_label"] == "云端"

    def test_user_supplied_error_texts_render_exactly(self):
        hci = derive(make_task(error_message="SSH连接失败"), now=NOW)["display"]
        assert hci["fault_attribution"]["customer_text"] == (
            "HCI环境：SSH连接失败；请尝试其他终端连接HCI验证连接是否正常"
        )

        acli = derive(make_task(error_message="未知的命令或者命名空间(log collect create)"), now=NOW)["display"]
        assert acli["fault_attribution"]["customer_text"] == (
            "acli工具：未知的命令或者命名空间(log collect create)；请在HCI后台执行acli --version确认acli版本"
        )

    def test_specific_error_beats_generic_component_name(self):
        display = derive(
            make_task(error_message="terminal_bridge 证据上报失败：x509: certificate signed by unknown authority"),
            now=NOW,
        )["display"]
        assert display["fault_attribution"]["code"] == "LC-BRIDGE-002"
        assert display["fault_attribution"]["stage"] == "S7"

    def test_response_model_accepts_new_fields(self):
        from app.schemas.log_collect_display import build_display_payload

        payload = build_display_payload(self.waiting_task(), now=NOW)
        assert payload.display.fault_attribution is not None
        assert payload.display.stages[5].status == "waiting"
        assert payload.display.trace_id == "trace-Q2026111300155"


class TestOperationalSignals:
    """把「停滞」与「压测清理」还原成可观测事实，而不是失败标签。"""

    def test_stale_unsettled_task_gets_task_stalled_condition(self):
        task = make_task(
            status="collecting",
            progress=10,
            delivery_status="none",
            created_at=NOW - timedelta(hours=30),
        )
        display = derive(task, now=NOW)["display"]
        assert display["phase"] != "settled"
        assert "task_stalled" in key_list({"display": display})

    def test_fresh_unsettled_task_has_no_stalled_condition(self):
        task = make_task(
            status="collecting",
            progress=10,
            delivery_status="none",
            created_at=NOW - timedelta(hours=2),
        )
        assert "task_stalled" not in key_list(derive(task, now=NOW))

    @pytest.mark.parametrize(
        "marker",
        ["pentest-cleanup", "test_cleanup", "ssrf_test_cleanup", "ssrf_probe_cleanup"],
    )
    def test_pentest_cleanup_maps_to_info_attribution(self, marker):
        task = make_task(
            status="cancelled",
            error_message=marker,
            detail={"cancel_action": "cancelled_by_user"},
            created_at=NOW - timedelta(hours=1),
        )
        display = derive(task, now=NOW)["display"]
        assert display["conclusion"] == "cancelled"
        assert "synthetic_test" in key_list({"display": display})
        assert display["fault_attribution"]["code"] == "LC-HTP-004"
        assert "无需处理" in display["fault_attribution"]["customer_text"]

    def test_source_divergence_code_beats_stale_probe_unreachable(self):
        """Q2026121400485：源包变化的规范码必须盖过过期的探测快照「5888 不可达」。

        bridge 把源包被并发改写归因成 LC-TRANSFER-010（S4 强事实）。即便 snapshot
        里 log_server_reachable=false（P2 拓扑下本就预期不通），归因也应选 S4 的
        010——告诉用户「等包稳定/重新采集」，而不是误导去查 5888 网络、反复点上传。
        """
        task = make_task(
            status="completed",
            delivery_status="queued",
            error_code="LC-TRANSFER-010",
            error_message="源包已变化（提交上传时 3795960556 字节，当前 6849742296 字节）",
            created_at=NOW - timedelta(hours=1),
            detail={"probe": {"log_server_reachable": False, "acli_installed": True}},
        )
        display = derive(task, now=NOW)["display"]
        assert display["fault_attribution"]["code"] == "LC-TRANSFER-010"
        assert "包大小不再变化" in display["fault_attribution"]["customer_text"]
        assert "5888 网络" not in (display["fault_attribution"]["customer_text"] or "")


class TestAttributionPriority:
    """首个异常点必须由真实失败条件决定，不能被拓扑预期的探测快照抢占。"""

    def test_p2_probe_unreachable_never_masks_install_plugin_incomplete(self):
        """Q2026122201451：P2 下节点直连 5888 不通是设计预期，真正失败是 S2 插件不完整。"""
        trace = "lc-Q2026122201451-1797990691911"
        task = make_task(
            status="failed",
            upload_mode="bridge_relay",
            error_code="LC-INSTALL-010",
            error_message="节点日志收集插件不完整（2 台异常）：172.76.1.1、172.76.1.3 缺 plugin/manifest",
            trace_id=trace,
            detail={
                "probe": {
                    "log_server_reachable": False,
                    "acli_installed": True,
                    "acli_version": "1.0.4",
                },
                "request": {"upload_mode": "bridge_relay"},
            },
        )
        display = derive(task, now=NOW)["display"]
        attribution = display["fault_attribution"]

        assert attribution["code"] == "LC-INSTALL-010"
        assert attribution["stage"] == "S2"
        assert attribution["trace_id"] == trace
        assert "5888 网络" not in (attribution["customer_text"] or "")
        stages = {item["key"]: item for item in display["customer_stages"]}
        assert stages["S2"]["status"] == "failed"
        assert stages["S2"]["fault_code"] == "LC-INSTALL-010"
        assert stages["S5"]["fault_code"] is None

    def test_p1_probe_unreachable_still_attributed_to_5888(self):
        """P1 直传拓扑下节点直连 5888 失败仍是 S5 的真实异常，不得被一起抑制。"""
        task = make_task(
            status="collecting",
            upload_mode="acli_direct",
            detail={"probe": {"log_server_reachable": False, "acli_installed": True}},
        )
        display = derive(task, now=NOW)["display"]
        assert display["fault_attribution"]["code"] == "LC-5888-002"
        assert display["fault_attribution"]["stage"] == "S5"

    def test_authoritative_log_server_network_probe_still_counts(self):
        """桥侧仅在 acli_direct 下上报 target=log_server；出现即视为权威探测证据。"""
        task = make_task(
            status="collecting",
            upload_mode="bridge_relay",
            detail={"probe": {"log_server_reachable": False, "acli_installed": True}},
        )
        probes = [{"target": "log_server", "reachable": False, "created_at": NOW}]
        display = derive(task, probes=probes, now=NOW)["display"]
        assert display["fault_attribution"]["code"] == "LC-5888-002"

    def test_install_checksum_failure_marks_tool_readiness_failed(self):
        """INSTALL/verify 码发生在工具就绪阶段，不能与 S6 归档核验混淆。"""
        task = make_task(
            status="failed",
            upload_mode="acli_direct",
            error_code="LC-INSTALL-007",
            error_message="落盘校验失败",
            detail={"probe": {"acli_installed": True, "acli_version": "1.0.4"}},
        )
        display = derive(task, now=NOW)["display"]
        assert display["fault_attribution"]["code"] == "LC-INSTALL-007"
        assert display["fault_attribution"]["stage"] == "S2"
        stages = {item["key"]: item for item in display["customer_stages"]}
        assert stages["S2"]["status"] == "failed"
        assert stages["S6"]["fault_code"] is None

    def test_hci_version_unsupported_attributed_to_s2(self):
        """LC-INSTALL-013：低版本 HCI 拦截安装，归因与文案落在工具就绪阶段。"""
        task = make_task(
            status="failed",
            upload_mode="bridge_relay",
            error_code="LC-INSTALL-013",
            error_message="HCI 版本低于 acli 支持下限：当前 5.8.5_R1_CSSP4.0.12，要求 >= 6.3.0",
            detail={"probe": {"log_server_reachable": False, "hci_version": "5.8.5_R1_CSSP4.0.12"}},
        )
        display = derive(task, now=NOW)["display"]
        attribution = display["fault_attribution"]
        assert attribution["code"] == "LC-INSTALL-013"
        assert attribution["stage"] == "S2"
        assert "6.3.0" in attribution["customer_text"]
        assert "人工处理" in attribution["customer_text"]
        assert "5888 网络" not in attribution["customer_text"]
        stages = {item["key"]: item for item in display["customer_stages"]}
        assert stages["S2"]["status"] == "failed"
        assert stages["S5"]["fault_code"] is None


class TestCollectAlertConditions:
    """打包失败与"漏收几个文件"必须分开表达（Q2026120301306）。

    同用一句「采集时有部分日志未收全」，会让客户以为包还在、只是不全，
    从而不去重采；而 003 的事实是**一个包都没有**。
    """

    def test_package_failed_alert_says_package_not_generated(self):
        task = make_task(detail={"collect_alerts": [{"code": "LC-COLLECT-003", "node_ip": "1.1.1.1"}]})
        payload = derive(task, now=NOW)
        keys = key_list(payload)
        assert "package_failed" in keys
        assert "collect_alert_observed" not in keys
        labels = {item["key"]: item["label"] for item in payload["display"]["conditions"]}
        assert labels["package_failed"] == "压缩包未能生成"

    def test_partial_missing_files_still_uses_original_wording(self):
        task = make_task(detail={"collect_alerts": [{"code": "LC-COLLECT-002", "node_ip": "1.1.1.1"}]})
        keys = key_list(derive(task, now=NOW))
        assert "collect_alert_observed" in keys
        assert "package_failed" not in keys

    def test_package_failed_outranks_partial_alert(self):
        """两种告警同时存在时，说「包没生成」，不并列描述。"""
        task = make_task(
            detail={
                "collect_alerts": [
                    {"code": "LC-COLLECT-002", "node_ip": "1.1.1.1"},
                    {"code": "LC-COLLECT-003", "node_ip": "1.1.1.1"},
                ]
            }
        )
        keys = key_list(derive(task, now=NOW))
        assert "package_failed" in keys
        assert "collect_alert_observed" not in keys


class TestArchiveTailDisplay:
    """链尾确认只约束新任务；历史任务不因旧包被清理而批量翻转。"""

    def test_unconfirmed_tail_is_visible_and_not_evidence(self):
        task = make_task(
            status="completed",
            delivery_status="queued",
            relay_status="success",
            detail={
                "archive_confirmation": {
                    "verified": False,
                    "reason": "archive_missing",
                }
            },
        )
        payload = derive(task, now=NOW)
        assert "archive_unconfirmed" in key_list(payload)
        assert delivery_evidence_ok(task) is False
        assert payload["display"]["conclusion"] != "success"

    def test_history_without_snapshot_keeps_relay_evidence(self):
        task = make_task(delivery_status="delivered", relay_status="success")
        assert delivery_evidence_ok(task) is True
        assert "archive_unconfirmed" not in key_list(derive(task, now=NOW))


class TestEvidenceDelivery:
    """S7 只回答「证据有没有回传到平台」，不回答「包内容好不好读」。

    现场 Q2026110302166：1 MB 加密包，证据 00:11:03 落库、任务 00:10:32 终结。
    旧派生在「未知」时直接判 failed + LC-BRIDGE-005，页面永久停在「证据回传失败」。
    """

    def delivered(self, **overrides) -> dict:
        data = {
            "status": "completed",
            "progress": 100,
            "upload_mode": "acli_direct",
            "delivery_status": "delivered",
            "relay_status": "none",
            "finished_at": NOW - timedelta(seconds=10),
            "detail": {"p1_archive_check": {"verified": True, "reason": "verified"}},
        }
        data.update(overrides)
        return make_task(**data)

    def s7(self, payload: dict) -> dict:
        return next(stage for stage in payload["display"]["stages"] if stage["key"] == "S7")

    def test_manifest_snapshot_marks_evidence_delivered(self):
        """证据回传成功后，客户侧只凭任务行也必须判成功。"""
        payload = derive(
            self.delivered(
                detail={
                    "artifact_quality": "invalid",
                    "artifact_reason": "unreadable",
                    "artifact_manifest": {
                        "received": True,
                        "source": "node_zip",
                        "quality": "invalid",
                        "reason": "unreadable",
                        "entry_count": 0,
                        "readable": False,
                    },
                }
            ),
            now=NOW,
        )

        assert self.s7(payload)["status"] == "success"
        assert self.s7(payload)["fault_code"] is None
        # 内容不可读仍然如实展示在 artifact 上，不被 S7 的成功掩盖。
        assert payload["artifact"]["quality"] == "invalid"
        assert payload["artifact"]["reason"] == "unreadable"

    def test_evidence_window_is_waiting_not_failed(self):
        """交付刚终结、证据还在路上 → 等待中，不能写失败。"""
        payload = derive(self.delivered(finished_at=NOW - timedelta(seconds=5)), now=NOW)

        assert self.s7(payload)["status"] == "waiting"
        assert payload["display"]["fault_attribution"] is None

    def test_evidence_window_does_not_hang_forever(self):
        """窗口外仍无证据 → 未知；不得为了「有个结论」就伪造失败。"""
        payload = derive(self.delivered(finished_at=NOW - timedelta(minutes=10)), now=NOW)

        assert self.s7(payload)["status"] == "unknown"
        assert payload["display"]["fault_attribution"] is None

    def test_explicit_failure_still_reported(self):
        """桥明确上报过失败时，S7 必须失败并带归因码，不能一律和稀泥。"""
        payload = derive(
            self.delivered(finished_at=NOW - timedelta(minutes=10)),
            now=NOW,
        )
        assert self.s7(payload)["status"] == "unknown"

        detail = {
            "p1_archive_check": {"verified": True, "reason": "verified"},
            "evidence_error": {"kind": "artifact-manifest", "error": "证据上报 HTTP 404"},
        }
        failed = derive(self.delivered(finished_at=NOW - timedelta(minutes=10), detail=detail), now=NOW)
        assert self.s7(failed)["status"] == "failed"
        assert failed["display"]["fault_attribution"]["code"] == "LC-BRIDGE-005"
        assert failed["display"]["fault_attribution"]["stage"] == "S7"

    def test_naive_settled_time_does_not_crash(self):
        """老数据/手写 SQL 可能给 naive 时间：窗口判断不能因此 500。"""
        payload = derive(
            self.delivered(finished_at=datetime(2026, 5, 20, 10, 0, 0)),
            now=NOW,
        )

        assert self.s7(payload)["status"] in {"waiting", "unknown"}

    def test_bridge_without_capability_is_skipped_not_failed(self):
        """旧桥没有证据能力 → 未启用，与「传失败」区分开。"""
        payload = derive(
            self.delivered(
                finished_at=NOW - timedelta(minutes=10),
                detail={
                    "p1_archive_check": {"verified": True, "reason": "verified"},
                    "bridge_outdated": True,
                },
            ),
            now=NOW,
        )
        assert self.s7(payload)["status"] == "skipped"


class TestProgressStalled:
    """采集中断可辨识：进度长时间未变化才算停滞，且只对 collecting 判定。

    对抗点：如果对 packaging 也用同一阈值，十几 GB 的包在打 zip 期间没有任何
    新输出，正常长任务会被报成「中断」，用户据此重采，反而制造重复产物。
    """

    def test_collecting_silent_past_threshold_is_stalled(self):
        task = make_task(status="collecting", progress=40, updated_at=NOW - timedelta(minutes=21))

        assert "progress_stalled" in key_list(derive(task, now=NOW))

    def test_collecting_recent_progress_is_not_stalled(self):
        task = make_task(status="collecting", progress=40, updated_at=NOW - timedelta(minutes=5))

        assert "progress_stalled" not in key_list(derive(task, now=NOW))

    def test_packaging_long_silence_is_not_progress_stall(self):
        task = make_task(status="packaging", progress=95, updated_at=NOW - timedelta(hours=3))

        assert "progress_stalled" not in key_list(derive(task, now=NOW))

    def test_progress_stall_supersedes_task_stall(self):
        """两条「停滞」不能同屏：进度停滞更具体，任务级停滞让位。"""
        task = make_task(
            status="collecting",
            progress=40,
            created_at=NOW - timedelta(hours=30),
            updated_at=NOW - timedelta(minutes=30),
        )

        keys = key_list(derive(task, now=NOW))
        assert "progress_stalled" in keys
        assert "task_stalled" not in keys


class TestDeliveryZeroByteStalled:
    """交付活锁可辨识：已登记交付但平台长时间零分片，必须不同于「还在传」。

    事故形态 Q2026120400033（2026-12-04）：采集 6/6 完成、包 7.99 GiB 已落定，
    交付 6 次提交、每次拉到 1.3~1.5 GB，平台 ``uploaded`` 恒为 0——旧 bridge 把
    平台续签的新令牌判成「新会话」，每轮顶替上一轮并归零已拉字节。因为每轮都
    「有新增进度」，重试预算被反复复位，任务永不收敛，界面永远停在「待补交付」。
    """

    def test_zero_byte_past_threshold_is_stalled(self):
        task = make_task(
            status="completed",
            delivery_status="queued",
            delivery_started_at=NOW - timedelta(minutes=31),
            detail={},
        )

        assert "delivery_stalled" in key_list(derive(task, now=NOW))

    def test_fresh_submit_is_not_stalled(self):
        """刚点交付不能报停滞：阈值内仍在正常等待。"""
        task = make_task(
            status="completed",
            delivery_status="queued",
            delivery_started_at=NOW - timedelta(minutes=5),
            detail={},
        )

        assert "delivery_stalled" not in key_list(derive(task, now=NOW))

    def test_uploaded_parts_mean_link_is_progressing(self):
        """对抗点：只要有分片落盘就证明在推进，慢也不得判停滞。

        否则弱网下 19/233 这类「确实在传」的交付会被报成活锁，用户据此重新提交，
        反而把所有已传分片作废（正是本类活锁的成因）。
        """
        task = make_task(
            status="completed",
            delivery_status="uploading",
            delivery_started_at=NOW - timedelta(hours=2),
            detail={"upload_progress": {"uploaded": 19, "total": 233}},
        )

        assert "delivery_stalled" not in key_list(derive(task, now=NOW))

    def test_collecting_never_reports_delivery_stall(self):
        """采集未结束时零分片是正常的（还没到交付环节）。"""
        task = make_task(
            status="collecting",
            delivery_status="queued",
            delivery_started_at=NOW - timedelta(hours=2),
        )

        assert "delivery_stalled" not in key_list(derive(task, now=NOW))

    def test_delivered_never_reports_delivery_stall(self):
        task = make_task(
            status="completed",
            delivery_status="delivered",
            relay_status="success",
            archive_size=3 * 1024**3,
            delivery_started_at=NOW - timedelta(hours=2),
        )

        assert "delivery_stalled" not in key_list(derive(task, now=NOW))

    def test_stalled_coexists_with_handoff_pending(self):
        """两条必须同屏：一条说「卡住了」，一条说「还能补交付」。

        只报其中一条都会误导：只报 handoff_pending 用户会一直等；
        只报 delivery_stalled 用户会以为包废了、去重采（白丢 8 GiB 产物）。
        """
        task = make_task(
            status="completed",
            delivery_status="queued",
            delivery_started_at=NOW - timedelta(minutes=31),
        )

        keys = key_list(derive(task, now=NOW))
        assert "delivery_stalled" in keys
        assert "handoff_pending" in keys


class TestUploadFailureAttribution:
    """节点自报直传失败：直接归因 LC-ACLI-005，不再等窗口/不报 LC-5888-004。"""

    def _task(self, **detail_overrides) -> dict:
        detail = {
            "p1_upload_check": {
                "status": "failed",
                "upload_state": "失败",
                "upload_error": "401 Client Error: UNAUTHORIZED",
                "source": "runtime_state",
                "observed_at": NOW.isoformat(),
            },
            "p1_archive_check": {
                "verified": False,
                "reason": "archive_missing",
                "checked_at": NOW.isoformat(),
                "first_checked_at": NOW.isoformat(),
            },
        }
        detail.update(detail_overrides)
        return make_task(
            upload_mode="acli_direct",
            archive_size=1350230572,
            trace_id="lc-Q2026121600687-1797490963925",
            detail=detail,
        )

    def test_upload_failure_attributes_to_node_direct_upload(self):
        payload = derive(self._task(), now=NOW)
        display = payload["display"]

        assert display["phase"] == "settled"
        assert display["conclusion"] == "failed"
        assert display["conclusion_label"] == "失败"
        assert display["fault_attribution"]["code"] == "LC-ACLI-005"
        assert "节点直传日志服务器失败" in display["fault_attribution"]["customer_text"]
        s5 = next(stage for stage in display["stages"] if stage["key"] == "S5")
        assert s5["status"] == "failed"
        assert s5["fault_code"] == "LC-ACLI-005"
        assert "verifying_archive" not in key_list(payload)
        assert "handoff_pending" in key_list(payload)

    def test_upload_failure_is_not_waiting_even_after_window(self):
        """挂了两小时的 archive_missing 也只是背景观测：归因仍是节点直传失败。"""
        task = self._task()
        task["detail"]["p1_archive_check"]["first_checked_at"] = (
            NOW - timedelta(hours=2)
        ).isoformat().replace("+00:00", "Z")
        display = derive(task, now=NOW)["display"]

        assert display["phase"] != "verifying"
        assert display["conclusion"] == "failed"
        assert display["fault_attribution"]["code"] == "LC-ACLI-005"
        assert display["fault_attribution"]["code"] != "LC-5888-004"

    def test_upload_failure_without_archive_check_still_attributes(self):
        """桥侧运行态先落证据、尚未核验归档时也要能归因节点直传失败。"""
        task = make_task(
            upload_mode="acli_direct",
            archive_size=1350230572,
            detail={
                "p1_upload_check": {
                    "status": "failed",
                    "upload_state": "Failed",
                    "source": "runtime_state",
                    "observed_at": NOW.isoformat(),
                }
            },
        )
        display = derive(task, now=NOW)["display"]

        assert display["fault_attribution"]["code"] == "LC-ACLI-005"
        s5 = next(stage for stage in display["stages"] if stage["key"] == "S5")
        assert s5["status"] == "failed"


class TestAuthoritativeUploadProgress:
    """Q2026121800393：桥把已拉取字节计入上传进度，派生层必须按平台实收分片纠正。

    第一性原理：上传阶段「传了多少」只有接收方（平台 data 面）能证实；桥侧
    bytes_done 混入拉取字节，拉取一完成就顶满 total，造成「100% + 停滞 + 速率空」
    的假完成。两个缺陷（进度口径 / 状态语义）都由此同源派生。
    """

    METRIC = {
        # 桥侧样本：拉取完成后 done 被拉满，rate 空、stalled=true。
        "stage": "uploading",
        "bytes_done": 4_044_913_577,
        "bytes_total": 4_044_913_577,
        "percent": 100.0,
        "rate_bps": None,
        "stalled": True,
        "source": "bridge",
        "created_at": NOW - timedelta(seconds=180),
    }

    @staticmethod
    def _task(uploaded: int, *, delivery_status: str = "queued") -> dict:
        return make_task(
            status="completed",  # 采集完成，交付仍在进行
            progress=100,
            delivery_status=delivery_status,
            archive_size=4_044_913_577,
            detail={
                "upload_progress": {
                    "uploaded": uploaded,
                    "total": 483,
                    "chunk_size": 8 * 1024 * 1024,
                    "last_part": uploaded,
                }
            },
        )

    def test_upload_percent_uses_platform_parts_not_bridge_bytes(self):
        payload = derive(self._task(uploaded=9), metrics=self.METRIC, now=NOW)
        transfer = payload["transfer"]

        assert transfer["progress_source"] == "platform_parts"
        # 9/483 ≈ 1.86%，而不是桥侧上报的 100%。
        assert transfer["percent"] == round(9 * 100.0 / 483, 2)
        assert transfer["bytes_done"] == 9 * 8 * 1024 * 1024
        # 有分片落盘即证明链路在推进，桥侧的满格停滞不再作为停滞证据。
        assert transfer["stalled"] is False
        assert transfer["stalled_seconds"] is None
        assert transfer["rate_bps"] is None

    def test_progress_percent_fills_delivery_band_instead_of_dash(self):
        """采集完成 + 交付进行中不该显示「合成进度 —」，用交付段进度填充。"""
        payload = derive(self._task(uploaded=9), metrics=self.METRIC, now=NOW)
        display = payload["display"]

        assert display["phase"] == "settled"
        assert display["conclusion"] == "unfinished"
        # 9/483 → 60 + 1.86%×30 ≈ 60.6，不是 None（—），也不是 100。
        assert display["progress_percent"] is not None
        assert 60 <= display["progress_percent"] < 70

    def test_full_delivery_progress_reaches_delivery_band_end(self):
        payload = derive(self._task(uploaded=483), metrics=self.METRIC, now=NOW)
        assert payload["transfer"]["percent"] == 100.0
        assert payload["display"]["progress_percent"] == 90

    def test_zero_uploaded_still_corrected_not_fake_full(self):
        """一片未收也不能显示满格：如实报 0%，交给零字节停滞判据收敛。"""
        payload = derive(self._task(uploaded=0), metrics=self.METRIC, now=NOW)
        transfer = payload["transfer"]
        assert transfer["progress_source"] == "platform_parts"
        assert transfer["percent"] == 0.0
        assert transfer["stalled"] is False

    def test_no_authoritative_parts_keeps_bridge_sample(self):
        """老 bridge / P1 直传没有分片契约时保持原样本，不伪造 0%。"""
        task = make_task(
            status="completed",
            delivery_status="queued",
            archive_size=4_044_913_577,
            detail={},
        )
        payload = derive(task, metrics=self.METRIC, now=NOW)
        transfer = payload["transfer"]
        assert transfer["progress_source"] is None
        assert transfer["percent"] == 100.0
