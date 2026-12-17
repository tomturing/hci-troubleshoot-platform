"""归档核验等待窗口的锚点测试（Q2026120301306 回归）。

事故形态：前端对账每 5~15 秒自动调一次 verify-archive，端点每次都把
``checked_at`` 刷新为 now。等待窗口若以它为起点，就永远从 0 重新计时，
``expired`` 分支（归因 LC-5888-004）成为死代码——任务完成 16 分钟后
界面仍显示「等待上传/归档确认中 · 结果未知」。

结论必须由「第一次看到否定结论」的时刻决定，后续观测只能延长「最近一次」。
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from app.domain.log_collect_display import archive_verify_state
from app.domain.log_collect_display_generated import ARCHIVE_VERIFY_WAIT_MINUTES

NOW = datetime(2026, 12, 3, 9, 30, tzinfo=UTC)
WINDOW = timedelta(minutes=ARCHIVE_VERIFY_WAIT_MINUTES)


def make_task(**overrides) -> dict:
    data = {
        "status": "completed",
        "delivery_status": "none",
        "finished_at": NOW - timedelta(minutes=54),
        "created_at": NOW - timedelta(minutes=73),
        "detail": {
            "p1_archive_check": {
                "verified": False,
                "reason": "archive_missing",
                # 最近一次核验：前端刚轮询过，永远贴着 now
                "checked_at": NOW.isoformat(),
                # 首次看到否定结论：54 分钟前，早已超出 10 分钟窗口
                "first_checked_at": (NOW - timedelta(minutes=54)).isoformat(),
            }
        },
    }
    data.update(overrides)
    return data


def test_repeated_polling_does_not_extend_window():
    """轮询刷新 checked_at 不得把已超窗的等待态拉回 waiting。"""
    assert archive_verify_state(make_task(), now=NOW) == "expired"


def test_within_window_is_waiting():
    task = make_task()
    task["detail"]["p1_archive_check"]["first_checked_at"] = (NOW - timedelta(minutes=2)).isoformat()
    assert archive_verify_state(task, now=NOW) == "waiting"


def test_boundary_of_window_still_waiting():
    task = make_task()
    task["detail"]["p1_archive_check"]["first_checked_at"] = (NOW - WINDOW).isoformat()
    assert archive_verify_state(task, now=NOW) == "waiting"


def test_one_second_past_window_expires():
    task = make_task()
    task["detail"]["p1_archive_check"]["first_checked_at"] = (NOW - WINDOW - timedelta(seconds=1)).isoformat()
    assert archive_verify_state(task, now=NOW) == "expired"


def test_legacy_row_without_first_checked_at_falls_back_to_checked_at():
    """改造前的历史行没有 first_checked_at，退回 checked_at 保持原语义。"""
    task = make_task()
    task["detail"]["p1_archive_check"].pop("first_checked_at")
    task["detail"]["p1_archive_check"]["checked_at"] = (NOW - timedelta(minutes=15)).isoformat()
    assert archive_verify_state(task, now=NOW) == "expired"


def test_verified_or_delivered_is_not_waiting_state():
    delivered = make_task(delivery_status="delivered")
    assert archive_verify_state(delivered, now=NOW) == "none"

    verified = make_task()
    verified["detail"]["p1_archive_check"]["verified"] = True
    assert archive_verify_state(verified, now=NOW) == "verified"


def test_big_archive_long_upload_not_prematurely_expired():
    """大包直传几十分钟属正常：窗口只从首次核验起算，绝不拿完成时刻提前判死。"""
    task = make_task()
    check = task["detail"]["p1_archive_check"]
    check["first_checked_at"] = (NOW - timedelta(minutes=3)).isoformat()
    # 任务完成 54 分钟前（长传中间就开始核验），仍在窗口内
    assert archive_verify_state(task, now=NOW) == "waiting"


# ── 节点明确自报上传失败：直接归因节点直传失败，不进 10 分钟等待窗口 ──────────


def _upload_failed_check(state: str = "失败") -> dict:
    return {
        "status": "failed",
        "upload_state": state,
        "upload_error": "401 Client Error: UNAUTHORIZED",
        "source": "verify_archive",
        "observed_at": NOW.isoformat(),
    }


def test_node_upload_failure_is_direct_state_not_waiting():
    """窗口起点刚写下也必须直接判 upload_failed：上传已结束且失败，等待无意义。"""
    task = make_task()
    task["detail"]["p1_upload_check"] = _upload_failed_check()
    assert archive_verify_state(task, now=NOW) == "upload_failed"


def test_node_upload_failure_never_expires_to_log_server_fault():
    """超窗也不能翻回 expired（LC-5888-004）：节点已说上传失败，与 5888 发布无关。"""
    task = make_task()
    task["detail"]["p1_upload_check"] = _upload_failed_check()
    task["detail"]["p1_archive_check"]["first_checked_at"] = (NOW - timedelta(hours=2)).isoformat()
    assert archive_verify_state(task, now=NOW) == "upload_failed"


def test_node_upload_failure_without_archive_check_snapshot():
    """桥侧运行态先落了失败证据、前端还没核验过归档时，同样要直接归因。"""
    task = make_task(detail={"p1_upload_check": _upload_failed_check()})
    assert archive_verify_state(task, now=NOW) == "upload_failed"


def test_delivered_still_wins_over_upload_failure_evidence():
    """归档核验通过/delivered 是更强事实：历史失败自述不得把已交付改判失败。"""
    task = make_task(delivery_status="delivered")
    task["detail"]["p1_upload_check"] = _upload_failed_check()
    assert archive_verify_state(task, now=NOW) == "none"

    verified = make_task()
    verified["detail"]["p1_archive_check"]["verified"] = True
    verified["detail"]["p1_upload_check"] = _upload_failed_check()
    assert archive_verify_state(verified, now=NOW) == "verified"


def test_package_failed_on_node_beats_upload_failure():
    """节点已证明压缩包没生成（打包写盘失败）时，归因仍是 S4 采集失败。"""
    task = make_task()
    task["detail"]["p1_upload_check"] = _upload_failed_check()
    task["detail"]["collect_alerts"] = [{"code": "LC-COLLECT-003", "interrupted": False}]
    assert archive_verify_state(task, now=NOW) == "none"
