"""日志收集展示派生层：``phase / conclusion / conditions`` 的唯一判定点。

为什么需要这一层：任务表里只有「采集状态」与「交付状态」两个正交事实，
没有任何字段能单独回答「这次究竟有没有拿到可用日志」。界面过去直接把
``status=completed`` 渲染成绿色「已完成」，于是出现「已完成 100% +
交付结论 未开始 + 包大小 —」并排（Q2026111201130），608 字节空壳包被判成功
（Q2026111200624）。判定一旦散落在前端，每种视图都会各自发明口径。

三维语义：
    phase       当前环节，互斥
    conclusion  业务结论，互斥，``pending`` 表示尚未终结
    conditions  并存的观察事实，多值

conclusion 的四条硬规则（对抗性审查后收敛）：
    1. 已结束且从未发起交付（``delivery_status=none``）→ ``failed``；若按 ``pending``
       渲染，界面会重现「已完成 100% + 交付未开始」，且交付可补、结论必须诚实。
    2. 已结束但交付已登记、只是没被拉走/传完（``delivery_status=queued``）→
       ``unfinished``：这是可续传的中间态，判 ``failed`` 会让用户放弃一个仍能补交付
       的包（Q2026111301229 就是这样被"失败"红条劝去重新收集的）。
    3. 已交付但产物不可用/不可信 → ``partial``：字节确实到了，结论是
       「有疑点，建议重采」，既不宣称成功也不宣称什么都没到。
    4. 只有「已交付 + 交付证据成立 + 包内容校验通过」才是 ``success``。
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Mapping
from datetime import UTC, datetime, timedelta
from typing import Any

from .log_collect_alerts import CODE_PACKAGE_FAILED, primary_collect_alert
from .log_collect_archive import p1_upload_failed
from .log_collect_display_generated import (
    ARCHIVE_VERIFY_WAIT_MINUTES,
    ARTIFACT_QUALITY_LABELS,
    ARTIFACT_REASON_LABELS,
    COLLECT_BAND_END,
    COMPONENTS,
    CONCLUSION_LABELS,
    CONCLUSION_TONES,
    CONDITION_LABELS,
    CUSTOMER_STAGE_ORDER,
    DELIVERY_BAND_END,
    FAULT_ATTRIBUTION,
    FAULT_CATALOG,
    FAULT_DEFAULT_CODE,
    LIFECYCLE_LABELS,
    MIN_ARCHIVE_BYTES,
    NETWORK_GRADE_LABELS,
    PHASE_LABELS,
    SCOPE_LABELS,
    STAGE_STATUS_LABELS,
    STAGES,
    STALL_SECONDS,
    TASK_SOURCE_LABELS,
    THRESHOLDS,
    TRANSFER_STAGE_LABELS,
    UPLOAD_MODE_LABELS,
    classify_fault,
    fault_detail,
    format_fault_text,
    format_size,
)

SETTLED_STATUSES: frozenset[str] = frozenset({"completed", "failed", "cancelled"})
# 交付已登记但尚无字节落盘的状态。只包含「等待/进行中」三种：
# delivered 已完成、failed/cancelled 已终结，都不属于「仍在等字节」。
_ZERO_BYTE_WAITING_DELIVERY: frozenset[str] = frozenset({"queued", "pulling", "uploading"})
_ARTIFACT_QUALITIES = frozenset({"ok", "suspect", "incomplete", "invalid", "unknown"})
# 「最差档」排序：unknown 排在最低，避免一个未探测目标把已知的 poor 盖掉。
_GRADE_RANK = {"unknown": 0, "good": 1, "fair": 2, "poor": 3}

# 归档核验的「结果未知」窗口：5888 收完包才发布规范归档名，一次查不到不是失败。
# stale_archive 同属未知档：新包上传期间规范名仍挂旧包（Q2026111700614，4.95 GB
# 直传被核验成"旧包体积不符"），窗口内是竞态、超窗才归因 5888 未发布（LC-5888-004）。
# archive_size_untrusted 同属未知档：偏小只能说明期望值可能来自上一批次残留包，
# 不能证明本次包被截断（Q2026112700769），必须走待核对而不是红卡。
# size_mismatch 保持确定性否定：只有 confirmed 体积才允许归入这一类。
_WAITING_ARCHIVE_REASONS = frozenset(
    {"archive_missing", "archive_size_invalid", "stale_archive", "archive_size_untrusted"}
)
_ARCHIVE_MISMATCH_REASONS = frozenset({"size_mismatch"})

# 顺序固定：同一份数据在任何入口都必须渲染出同一个顺序。
_CONDITION_ORDER: tuple[str, ...] = (
    "artifact_verified",
    "case_archive_verified",
    "artifact_suspect",
    "artifact_missing",
    "package_failed",
    "artifact_uninspected",
    "integrity_mismatch",
    "handoff_pending",
    "verifying_archive",
    "delivered_unverified",
    "archive_unconfirmed",
    "network_degraded",
    "stalled",
    "delivery_stalled",
    "progress_stalled",
    "task_stalled",
    "synthetic_test",
    "bridge_outdated",
    "collect_alert_observed",
)

# 与当前交付路径相关的探测目标：P1 只看 5888，P2 只看平台数据口。
# 混判会把「5888 不通但 P2 正常」误报成网络不佳。
_TARGET_FOR_MODE = {"acli_direct": "log_server", "bridge_relay": "platform_data"}


def _get(obj: Any, key: str, default: Any = None) -> Any:
    """同时支持 ORM 行与字典行（admin 路由用原生 SQL 取的是 dict）。"""
    if obj is None:
        return default
    if isinstance(obj, Mapping):
        return obj.get(key, default)
    return getattr(obj, key, default)


def _detail(task: Any) -> dict[str, Any]:
    raw = _get(task, "detail")
    return dict(raw) if isinstance(raw, Mapping) else {}


# 只认原始错误文本里的测试标记：按工单号猜测会误伤真实工单，宁可漏标不可错标。
# 与契约 LC-HTP-004 的匹配关键词保持同一组事实，SQL 过滤复用此正则。
SYNTHETIC_MARKER_PATTERN = r"(pentest-cleanup|test[_-]?cleanup|ssrf[_-]?(test|probe))"
_SYNTHETIC_RE = re.compile(SYNTHETIC_MARKER_PATTERN, re.IGNORECASE)


def is_synthetic_task(task: Any) -> bool:
    """验证/压测任务：运营看板默认过滤，但归因不按失败处理。"""
    return bool(_SYNTHETIC_RE.search(str(_get(task, "error_message") or "")))


def is_task_stalled(task: Any, *, now: datetime | None = None) -> bool:
    """任务级停滞：未终结且创建超过契约阈值，与 60s 传输停滞是两个不同事实。"""
    now = now or datetime.now(UTC)
    if derive_phase(task, now=now) == "settled":
        return False
    created = _get(task, "created_at")
    if isinstance(created, datetime):
        created_at = created
    elif isinstance(created, str):
        try:
            created_at = datetime.fromisoformat(created.replace("Z", "+00:00"))
        except ValueError:
            return False
    else:
        return False
    if created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=UTC)
    return (now - created_at).total_seconds() >= THRESHOLDS["task_stall_hours"] * 3600


def is_progress_stalled(task: Any, *, now: datetime | None = None) -> bool:
    """采集阶段进度长时间没有变化：只对 status=collecting 判定。

    第一性原理：用户此刻要回答的是「还该不该等」，而不是「任务创建了多久」。
    任务级 task_stalled 看 created_at、阈值 24 小时，回答不了刚掉线十分钟的情况；
    这里看最后更新时间，回答「节点还在推进吗」。

    为什么只认 collecting：probing/installing/packaging/uploading 都存在合法的长静默
    （装 acli、打十几 GB 的包、分片上传排队），用同一阈值会把正常长任务误报成中断。
    collecting 阶段插件按固定节奏上报，静默超过阈值只可能是插件停了、节点掉了或通道断了。

    措辞边界：SQLAlchemy 的 updated_at 是 onupdate，同值重复上报不会产生 UPDATE，
    所以这里只能断言「进度没有变化」，不能断言「没有收到心跳」——后者会把
    「节点在按时上报但卡在同一个百分比」错报成通信中断。
    """
    if _get(task, "status") != "collecting":
        return False
    now = now or datetime.now(UTC)
    updated = _get(task, "updated_at")
    if isinstance(updated, datetime):
        updated_at = updated
    elif isinstance(updated, str):
        try:
            updated_at = datetime.fromisoformat(updated.replace("Z", "+00:00"))
        except ValueError:
            return False
    else:
        return False
    if updated_at.tzinfo is None:
        updated_at = updated_at.replace(tzinfo=UTC)
    return (now - updated_at).total_seconds() >= THRESHOLDS["progress_stall_minutes"] * 60


def is_delivery_zero_byte_stalled(task: Any, *, now: datetime | None = None) -> bool:
    """交付已登记但平台长时间零分片：这是交付侧的活锁，不是「还在传」。

    第一性原理：``delivery_status=queued`` 只说明「交付已登记」，它本身不含时间信息，
    于是任何长时间零字节的活锁都会永远渲染成「未完成 · 待补交付」——用户无法区分
    「刚点了上传」与「已经空转一小时」，前者该等、后者该处理。因此必须引入一个
    确定性的时间事实来收敛这个中间态。

    判据只认三个可观测事实的合取，缺一不成立：
      1. 采集已结束（``status=completed``）——采集没完时零分片是正常的；
      2. 交付已登记且未完成（``delivery_status`` 属于 queued/pulling/uploading）；
      3. 平台侧一个分片都没收到（``detail.upload_progress.uploaded`` 缺失或为 0），
         且距 ``delivery_started_at`` 已超过契约阈值。

    为什么必须要求「零分片」：只要有分片落盘，就证明链路在推进，再慢也属于
    「进度型重试」，收敛应由停摆看门狗负责，而不是在这里判停滞。
    2026-12-04 Q2026120400033 的形态正是：6 次提交、每次拉到 1.3~1.5 GB、
    ``uploaded`` 恒为 0，每一轮都「有新增进度」所以重试预算被反复复位，永不收敛。

    措辞边界：只断言「平台零分片」这个观测，不断言「交付失败」——包仍在节点上，
    补交付即可续用，结论仍是 unfinished（可补交付），不是 failed。
    """
    if _get(task, "status") != "completed":
        return False
    delivery_status = str(_get(task, "delivery_status") or "")
    if delivery_status not in _ZERO_BYTE_WAITING_DELIVERY:
        return False

    detail = _detail(task)
    progress = detail.get("upload_progress")
    uploaded = _as_int(progress.get("uploaded")) if isinstance(progress, Mapping) else None
    if uploaded:
        # 有分片落盘即证明在推进，交给停摆看门狗，不在派生层判停滞。
        return False

    started = _get(task, "delivery_started_at")
    if isinstance(started, str):
        try:
            started = datetime.fromisoformat(started.replace("Z", "+00:00"))
        except ValueError:
            return False
    if not isinstance(started, datetime):
        return False
    if started.tzinfo is None:
        started = started.replace(tzinfo=UTC)
    reference = now or datetime.now(UTC)
    return (reference - started).total_seconds() >= THRESHOLDS["delivery_zero_byte_minutes"] * 60


def delivery_in_progress(task: Any) -> bool:
    """交付是否**仍在进行**（已登记、尚未收到结果）。

    这是传输停滞判定的前提：只有「还在传」时才谈得上「传着传着不动了」。
    与 ``delivery_status == "delivered"`` 不是同一件事——``status=completed``
    只说明采集结束，交付可能仍排队或在传（Q2026121400765 两条任务在
    ``completed + queued`` 上停了两天，最后一帧样本 ``stalled=true`` 被丢弃后，
    界面只剩「待补交付」，看不出是"刚提交"还是"卡死了"）。

    为什么用白名单而不是排除 failed/cancelled：交付态集合由契约定义，
    新增加的状态若默认落入「进行中」，会把已终结任务重新报成停滞；宁可
    新状态先不报停滞，也不能在终结态上制造假告警。
    """
    return str(_get(task, "delivery_status") or "") in _ZERO_BYTE_WAITING_DELIVERY


def _as_int(value: Any) -> int | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _as_float(value: Any) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _normalize_quality(value: Any) -> str:
    quality = str(value or "").strip().lower()
    return quality if quality in _ARTIFACT_QUALITIES else "unknown"


def _default_reason(quality: str) -> str:
    # incomplete 必须有自己的默认原因：缺台产物的包不能回退成「尚未探测」，
    # 否则页面会同时显示「不完整」与「尚未探测包内容」两条互相否定的事实。
    return {
        "ok": "ok",
        "suspect": "entry_count_low",
        "incomplete": "missing_hosts",
        "invalid": "missing",
    }.get(quality, "not_inspected")


def archive_bytes(task: Any) -> int | None:
    """产物体积：P2 优先平台对象，P1 只有节点侧归档。

    0 与缺失同义（``NULLIF(x, 0)``）：0 字节不构成「有产物」的证据。
    """
    for key in ("object_size", "archive_size"):
        value = _as_int(_get(task, key))
        if value:
            return value
    return None


def assess_artifact(
    task: Any,
    manifest: Mapping[str, Any] | None = None,
    *,
    allow_size_inference: bool = True,
) -> tuple[str, str, str]:
    """产物质量判定，返回 ``(quality, reason, source)``。

    证据优先级（强 → 弱）：
        1. 内容探测清单（bridge 读 zip 中央目录）——唯一能识别空壳包的证据；
        2. ``detail.artifact_quality`` 快照（历史订正或上一次探测结论）；
        3. 体积推断——只能判「无包 / 过小」，判不出条目不足，故绝不推断 ok。

    ``allow_size_inference=False``（任务尚未终结时）禁用体积推断：
    采集中的「还没有包」不是缺陷证据，否则界面会在采集途中就报「未取到有效日志」。

    禁止用 ``unzip -t`` 推导：客户包全条目加密，密码错会被误判损坏。
    """
    detail = _detail(task)
    if isinstance(manifest, Mapping):
        quality = _normalize_quality(manifest.get("quality"))
        if quality != "unknown":
            reason = str(manifest.get("reason") or _default_reason(quality))
            return quality, reason, "manifest"

    recorded = _normalize_quality(detail.get("artifact_quality"))
    if recorded != "unknown":
        return recorded, str(detail.get("artifact_reason") or _default_reason(recorded)), "recorded"

    if not allow_size_inference:
        return "unknown", "not_inspected", "size_inference"

    size = archive_bytes(task)
    mode = str(_get(task, "upload_mode") or "")
    delivered = str(_get(task, "delivery_status") or "") == "delivered"

    if size is None:
        # 节点自己已证明打包失败（LC-COLLECT-003 / zip 非零退出）：包从未生成，
        # 体积缺失就是「没有产物」的直接证据，不是「上传成功后自删」。
        # 不先拦这一条，零产物任务会同时显示「压缩包未能生成」与「尚未探测包内容」，
        # 后者是事实错误——平台并没有「还没探测」，而是已经查清没有包
        # （2026-12-03 Q2026120301306 / 20a94352，source 还被写成 deleted_after_delivery）。
        # 已交付的任务不走这条：字节到了说明包存在过，自报交付优先。
        if not delivered and _package_failed_on_node(task, manifest=manifest):
            return "invalid", "missing", "size_inference"
        # P1 直传：平台不留副本，节点插件成功后自删压缩包。只要走到归档核验
        # （p1_archive_check 已落快照）或已交付，体积缺失都是正常现象；
        # 不能据此写「未取到有效日志」，否则等待窗口内又会变成「失败 + 无日志」。
        if mode == "acli_direct" and (delivered or "p1_archive_check" in detail):
            return "unknown", "not_inspected", "deleted_after_delivery"
        return "invalid", "missing", "size_inference"
    if size < MIN_ARCHIVE_BYTES:
        return "invalid", "too_small", "size_inference"
    return "unknown", "not_inspected", "size_inference"


def delivery_evidence_ok(task: Any) -> bool:
    """交付证据是否达到平台可核验等级。

    P2：relay success **且** 链尾 ``/archive_status`` 确认落盘；
    P1：平台回查过归档件（``p1_archive_check.verified``）。仅 acli 自报不算。

    历史任务没有 ``archive_confirmation`` 快照，保持原有 relay_status 口径，
    避免 5888 正常清理旧包后把历史已交付工单批量改写成「未核验」。
    """
    detail = _detail(task)
    confirmation = detail.get("archive_confirmation")
    if isinstance(confirmation, Mapping) and "verified" in confirmation:
        return confirmation.get("verified") is True
    if str(_get(task, "relay_status") or "") == "success":
        return True
    check = detail.get("p1_archive_check")
    if isinstance(check, Mapping) and check.get("verified") is True:
        return True
    return detail.get("delivery_evidence") == "archive_verified"


# 证据上报是异步动作：交付终结与证据落库之间存在秒级到分钟级窗口。
# 现场 Q2026110302166 实测：任务 00:10:32 终结，证据 00:11:03 才落库（31s）。
# 窗口内「还没收到」只能算等待，绝不能再写成失败——这是本轮误报的直接原因。
EVIDENCE_ARRIVAL_WINDOW = timedelta(seconds=120)


def _evidence_manifest(manifest: Mapping[str, Any] | None, detail: Mapping[str, Any]) -> Mapping[str, Any] | None:
    """证据清单的唯一读取入口：真表行优先，其次 detail 快照。

    客户面板与列表只拿任务行（避免 N+1），所以证据回传成功后必须由证据端点
    把摘要写进 ``detail.artifact_manifest``。少了这一步，S7 在客户侧永远无法成立。
    """
    if isinstance(manifest, Mapping) and manifest:
        return manifest
    snapshot = detail.get("artifact_manifest")
    if isinstance(snapshot, Mapping) and snapshot.get("received") is True:
        return snapshot
    return None


def _evidence_disabled(detail: Mapping[str, Any]) -> bool:
    """桥不具备证据能力：S7 只能标「未启用」，不能标失败。"""
    capabilities = detail.get("capabilities")
    if not isinstance(capabilities, Mapping):
        capabilities = {}
    return bool(detail.get("bridge_outdated")) or capabilities.get("log_collect_evidence") is False


def _evidence_error(detail: Mapping[str, Any]) -> bool:
    """证据上报过程中拿到的明确失败（桥上报的 HTTP 码 / 异常）。

    只有拿到这类事实才允许判 S7 失败；「没有记录」不构成失败。
    """
    error = detail.get("evidence_error")
    return isinstance(error, Mapping) and bool(error.get("error"))


def _settled_at(task: Any) -> datetime | None:
    for key in ("delivery_finished_at", "finished_at", "updated_at"):
        value = _get(task, key)
        if isinstance(value, datetime):
            # 手写 SQL / 老数据可能给到 naive 时间，与 aware 的 now 相减会直接抛错。
            return value if value.tzinfo else value.replace(tzinfo=UTC)
    return None


def _evidence_pending(
    task: Any,
    detail: Mapping[str, Any],
    *,
    delivered: bool,
    now: datetime,
) -> bool:
    """交付已成立、但证据仍在到达窗口内 → 等待中。

    窗口之外仍无证据时返回 False，由调用方落到 ``unknown``；
    这条分支刻意不给``failed``，因为「平台没收到」可能是桥还没跑完，
    也可能只是这一端没数据，不能替用户下失败结论。
    """
    if not delivered or _evidence_disabled(detail) or _evidence_error(detail):
        return False
    settled = _settled_at(task)
    if settled is None:
        return False
    return now - settled <= EVIDENCE_ARRIVAL_WINDOW


def derive_phase(task: Any, *, now: datetime | None = None) -> str:
    """当前环节。归档核验等待优先于「已结束」，否则结果未知会被写成终态失败。"""
    if archive_verify_state(task, now=now or datetime.now(UTC)) == "waiting":
        return "verifying"
    delivery = str(_get(task, "delivery_status") or "")
    # 交付已终结是比采集状态更强的事实：节点可能永远不把 status 推到 completed，
    # 但平台已经收妥字节，就不能继续把任务算作「传输中」。
    if delivery == "delivered":
        return "settled"
    if delivery == "pulling":
        return "fetching"
    if delivery == "uploading":
        return "uploading"
    if delivery == "relaying":
        return "relaying"

    status = str(_get(task, "status") or "pending")
    if status in {"pending", "probing", "installing"}:
        return "queued"
    if status in {"collecting", "packaging"}:
        return "collecting"
    if status == "uploading":
        return "uploading"
    return "settled"


def _progress_percent(phase: str, task: Any, transfer: Mapping[str, Any] | None, *, delivered: bool) -> int | None:
    """合成进度（0-100）。None 表示未知，界面必须显示 —，不许显示 0。

    分段权重来自契约 ``bands``：采集 0-60、交付 60-90、终结 100。这样
    「采集完成但未交付」不会显示成 100%，从根上消除历史那种矛盾组合。
    终结态只有「平台已收妥」才给 100：零产物/从未交付的终态若给 100%，
    管理端会再次出现「合成进度 100% + 交付事实 未开始」的认知冲突。
    """
    if phase == "verifying":
        # 等待归档核验时进度是「结果未知」，不能拿传输样本假装还在跑。
        return None
    if phase == "settled":
        if delivered:
            return 100
        # status=completed 只代表节点采集结束；delivery_status 仍在进行中时，
        # 整条链路并未终结（Q2026121800393：采集 100%、平台实收 9/483 片，
        # 旧实现 settled+未交付直接给 None，界面显示「合成进度 —」，
        # 与前端分段进度条 75% 自相矛盾）。此时用交付段的权威进度填充。
        # 没有权威进度时仍返回 None——不能把「已登记但从没拉走」伪造成 0%。
        if delivery_in_progress(task):
            authoritative = _authoritative_upload_progress(task)
            if authoritative is not None and isinstance(transfer, Mapping):
                uploaded, total, _chunk = authoritative
                percent = uploaded * 100.0 / total
                span = DELIVERY_BAND_END - COLLECT_BAND_END
                # 至少给交付段起点：已登记交付 = 采集 60 分已完成。
                return int(round(COLLECT_BAND_END + max(0.0, min(100.0, percent)) * span / 100))
        return None
    if phase == "queued":
        return 0
    if phase == "collecting":
        raw = _as_int(_get(task, "progress"))
        if raw is None:
            return 0
        return max(0, min(100, raw)) * COLLECT_BAND_END // 100
    if isinstance(transfer, Mapping):
        percent = _as_float(transfer.get("percent"))
        if percent is not None:
            percent = max(0.0, min(100.0, percent))
            span = DELIVERY_BAND_END - COLLECT_BAND_END
            return int(round(COLLECT_BAND_END + percent * span / 100))
    return None


def _reason_text(reason: str) -> str:
    """体积类原因补上具体阈值，避免用户面对一句「过小」无从判断。"""
    label = ARTIFACT_REASON_LABELS.get(reason) or ARTIFACT_REASON_LABELS["not_inspected"]
    if reason == "too_small":
        return f"{label}（可用阈值 {format_size(MIN_ARCHIVE_BYTES)}）"
    return label


def _artifact_payload(
    task: Any,
    manifest: Mapping[str, Any] | None,
    *,
    allow_size_inference: bool,
) -> dict[str, Any]:
    quality, reason, source = assess_artifact(task, manifest, allow_size_inference=allow_size_inference)
    size = archive_bytes(task)
    entry_count = _as_int(manifest.get("entry_count")) if isinstance(manifest, Mapping) else None
    entry_total = _as_int(manifest.get("entry_total_bytes")) if isinstance(manifest, Mapping) else None
    return {
        "quality": quality,
        "quality_label": ARTIFACT_QUALITY_LABELS.get(quality, ARTIFACT_QUALITY_LABELS["unknown"]),
        "reason": reason,
        "reason_text": _reason_text(reason),
        "size": size,
        "size_text": format_size(size),
        "entry_count": entry_count,
        "entry_total_bytes": entry_total,
        "entry_total_text": format_size(entry_total) if entry_total is not None else None,
        "source": source,
    }


def _sample_time(sample: Mapping[str, Any] | None) -> datetime | None:
    value = sample.get("created_at") if isinstance(sample, Mapping) else None
    if isinstance(value, datetime):
        return value
    if isinstance(value, str):
        try:
            return datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
    return None


def _authoritative_upload_progress(task: Any) -> tuple[int, int, int] | None:
    """平台实收分片数（唯一权威的上传进度源），返回 ``(uploaded, total, chunk_size)``。

    第一性原理：上传阶段「传了多少」只有接收方（平台 data 面）能证实——每条
    ``PUT .../parts/{n}`` 落盘成功后由 ``record_part`` 写进 ``detail.upload_progress``。
    桥侧 ``transfer_metric.bytes_done`` 混入了「已从 HCI 拉取的字节」，拉取一完成就
    顶到 bytes_total，于是界面出现「100% 且传输停滞、速率空」的假象
    （Q2026121800393：桥报 100%/stalled，平台实收仅 9/483 片）。

    只在 total>0 时采信：0 或缺失不构成「可分段测量」的证据，此时沿用桥侧样本，
    避免把没有分片契约的老任务误判成 0%。
    """
    progress = _detail(task).get("upload_progress")
    if not isinstance(progress, Mapping):
        return None
    total = _as_int(progress.get("total")) or 0
    if total <= 0:
        return None
    uploaded = _as_int(progress.get("uploaded")) or 0
    chunk = _as_int(progress.get("chunk_size")) or 0
    return uploaded, total, chunk


def _transfer_payload(
    task: Any,
    metrics: Mapping[str, Any] | None,
    *,
    now: datetime,
    settled: bool = False,
) -> dict[str, Any] | None:
    """传输样本：优先服务端窄表最新样本，其次 detail 快照。

    老 bridge 不上报时返回 None —— 界面显示「桥接端版本较旧，暂无该数据」，
    绝不能拿 0 或 100 顶替（那正是历史假进度的来源）。

    ``settled=True`` 表示**传输已终结**（字节已交付或交付已失败），此时必须丢弃样本里的
    stalled：停滞的语义是「还在传，但一段时间没有新进展」，传输一旦终结，"还在传"这个
    前提就不存在。样本只是最后一帧历史快照，桥在交付成功那一刻常把它写成 ``stalled=true``
    （Q2026121400485 已 completed、已交付、已归档核验通过，面板却显示
    「传输已停滞 7727 秒」，秒数还随 ``now`` 单调增长），结论与条件自相矛盾。

    ``settled`` 不能等于「采集已结束」：``status=completed`` 只说明节点不再产字节，
    交付（``delivery_status=queued/pulling/uploading``）可能仍挂在那里。若把这种任务
    也按终结处理，就会把「已落盘 682 片、两天没有新进展」渲染成只剩「待补交付」，
    用户分不清「刚点上传」与「已经空转两天」。Q2026121400765 即此形态。
    """
    source: Mapping[str, Any] | None = metrics if isinstance(metrics, Mapping) else None
    if source is None:
        snapshot = _detail(task).get("transfer")
        source = snapshot if isinstance(snapshot, Mapping) else None
    if source is None:
        return None

    stage = str(source.get("stage") or "").strip() or None
    rate_bps = _as_float(source.get("rate_bps"))
    bytes_done = _as_int(source.get("bytes_done"))
    bytes_total = _as_int(source.get("bytes_total"))
    percent = _as_float(source.get("percent"))
    if percent is None and bytes_done is not None and bytes_total:
        percent = bytes_done * 100.0 / bytes_total

    # 上传阶段的字节数由桥侧采样，但它把「已从 HCI 拉取的字节」也累加进来，
    # 拉取完成即顶满 bytes_total，导致「100% + stalled + 速率空」的假完成。
    # 平台实收分片是唯一能证实「真的传了多少」的事实，据此重算本阶段进度。
    # 只在权威样本存在时纠正；P1 直传 / 老 bridge 没有分片契约时保持原样。
    authoritative = _authoritative_upload_progress(task)
    progress_source = None
    if authoritative is not None and stage in {"uploading", "relaying"} and not settled:
        uploaded, total, chunk = authoritative
        percent = uploaded * 100.0 / total
        if chunk > 0:
            bytes_done = min(uploaded * chunk, bytes_total or uploaded * chunk)
        # 有分片落盘即证明链路在推进；桥样本的「满格停滞」不再作为传输停滞证据，
        # 真正的长时零进展由 is_delivery_zero_byte_stalled / 看门狗按时间判定。
        stalled = False
        rate_bps = None
        progress_source = "platform_parts"

    if progress_source is None:
        stalled = bool(source.get("stalled")) and not settled
    stalled_seconds = _as_int(source.get("stalled_seconds"))
    if stalled and stalled_seconds is None:
        created = _sample_time(source)
        if created is not None:
            reference = created if created.tzinfo else created.replace(tzinfo=UTC)
            stalled_seconds = max(0, int((now - reference).total_seconds()))

    return {
        "stage": stage,
        "stage_label": TRANSFER_STAGE_LABELS.get(stage) if stage else None,
        "bytes_done": bytes_done,
        "bytes_total": bytes_total,
        "percent": round(percent, 2) if percent is not None else None,
        "elapsed_ms": _as_int(source.get("elapsed_ms")),
        "rate_bps": rate_bps,
        "rate_text": f"{format_size(rate_bps)}/s" if rate_bps and rate_bps > 0 else None,
        "eta_sec": _as_int(source.get("eta_sec")),
        "stalled": stalled,
        "stalled_seconds": stalled_seconds if stalled else None,
        "stall_threshold_seconds": STALL_SECONDS,
        "updated_at": _sample_time(source),
        "source": str(source.get("source") or "") or None,
        "progress_source": progress_source,
    }


def _network_payload(
    probes: Iterable[Mapping[str, Any]] | None,
    upload_mode: str | None,
) -> dict[str, Any] | None:
    """网络探测：每目标取最新一条，并按交付路径挑选相关目标定级。

    告警只认相关目标（P1 看 5888、P2 看平台数据口），否则「5888 不通但 P2
    正常」会被误判成网络不佳，把用户赶去切换交付模式。
    """
    if not probes:
        return None
    latest: dict[str, Mapping[str, Any]] = {}
    for probe in probes:
        if not isinstance(probe, Mapping):
            continue
        target = str(probe.get("target") or "unknown")
        current = latest.get(target)
        if current is None:
            latest[target] = probe
            continue
        stamp, current_stamp = _sample_time(probe), _sample_time(current)
        if stamp and (current_stamp is None or stamp > current_stamp):
            latest[target] = probe
    if not latest:
        return None

    targets: list[dict[str, Any]] = []
    for target, probe in sorted(latest.items()):
        grade = str(probe.get("grade") or "unknown")
        if grade not in NETWORK_GRADE_LABELS:
            grade = "unknown"
        up_bps = _as_float(probe.get("up_bps"))
        down_bps = _as_float(probe.get("down_bps"))
        targets.append(
            {
                "target": target,
                "reachable": probe.get("reachable"),
                "grade": grade,
                "grade_label": NETWORK_GRADE_LABELS[grade],
                "rtt_avg_ms": _as_float(probe.get("rtt_avg_ms")),
                "jitter_ms": _as_float(probe.get("jitter_ms")),
                "loss_rate": _as_float(probe.get("loss_rate")),
                "http_code": _as_int(probe.get("http_code")),
                "up_bps": up_bps,
                "down_bps": down_bps,
                "up_text": f"{format_size(up_bps)}/s" if up_bps else None,
                "down_text": f"{format_size(down_bps)}/s" if down_bps else None,
                "advice": probe.get("advice"),
                "checked_at": _sample_time(probe),
            }
        )

    relevant_target = _TARGET_FOR_MODE.get(str(upload_mode or ""))
    relevant = [item for item in targets if item["target"] == relevant_target]
    if not relevant:
        # 路径未定（老任务）时退化为「所有目标里最差的一个」：宁可提示，不可漏报。
        relevant = targets
    # 取相关目标里最差的一档；初值必须是 None，否则 unknown(3) 永远压过 good(0)。
    overall: str | None = None
    for item in relevant:
        if overall is None or _GRADE_RANK.get(item["grade"], 3) > _GRADE_RANK.get(overall, 3):
            overall = item["grade"]
    overall = overall or "unknown"

    return {
        "grade": overall,
        "grade_label": NETWORK_GRADE_LABELS[overall],
        "relevant_target": relevant_target,
        "targets": targets,
        "checked_at": max(
            (item["checked_at"] for item in targets if item["checked_at"] is not None),
            default=None,
        ),
    }


def build_transfer_view(sample: Mapping[str, Any] | None, *, now: datetime | None = None) -> dict[str, Any] | None:
    """单条传输样本 → 展示结构（管理端时间序列复用同一口径）。"""
    if not isinstance(sample, Mapping):
        return None
    return _transfer_payload(None, sample, now=now or datetime.now(UTC))


def build_network_view(probes: Iterable[Mapping[str, Any]] | None, upload_mode: Any = None) -> dict[str, Any] | None:
    """探测行集合 → 展示结构（每目标取最新，按交付路径定级）。"""
    return _network_payload(probes, str(upload_mode or "") or None)


def _package_failed_on_node(task: Any, *, manifest: Mapping[str, Any] | None = None) -> bool:
    """节点侧是否已证明「压缩包没生成」。

    两条硬约束，缺一不可：

    1. **产物证据优先**：只要平台已看到包（体积非空、内容清单可读），打包告警
       就退化为"过程有异常"，不能再判"没有产物"。Q2026121000717 的 zip 被
       1000 秒超时杀掉（143），但包随后落盘 25 GB、19 条目可读——若只认告警，
       页面会报"节点写盘空间不足、请重采"，把真正的客户机磁盘满/断连掩盖掉。
       历史工单的 detail 告警不会被抽取层重算清除，这层兜底尤其关键。
    2. **只认真写盘失败**：告警带 ``interrupted=True``（SIGTERM/SIGKILL/SIGINT）
       时只是命令被中断，不等于产物不存在；缺字段的历史行仍按失败处理，保守。

    不用 node_zip 的 missing 反推：P1 上传成功后插件自删包，missing 正常。
    """
    if archive_bytes(task) is not None:
        return False
    detail = _detail(task)
    for candidate in (manifest, detail.get("artifact_manifest")):
        if isinstance(candidate, Mapping) and candidate and (
            candidate.get("received") is True
            or candidate.get("readable") is True
            or _normalize_quality(candidate.get("quality")) == "ok"
        ):
            return False
    if str(detail.get("artifact_quality") or "") == "ok":
        return False
    alerts = detail.get("collect_alerts")
    if not isinstance(alerts, list):
        return False
    return any(
        isinstance(item, Mapping)
        and str(item.get("code") or "") == "LC-COLLECT-003"
        and item.get("interrupted") is not True
        for item in alerts
    )


def _collect_interrupted_on_node(task: Any, *, detail: Mapping[str, Any] | None = None) -> bool:
    """节点只证明「打包被中断」，且**没有产物证据**时返回 True。

    与 `_package_failed_on_node` 的区别：后者是"没有产物"的强证据，可以给
    S4 判 failed；这里只是温和地压掉 `status=completed` 的盲目乐观——超时
    不证明写盘失败，但也不能把"插件跑完"当成"打包成功"。已有产物时必须
    放行，否则 Q2026121000717 这种"zip 超时但 25 GB 包完好"的任务会被
    错标成 S4 unknown。
    """
    if archive_bytes(task) is not None:
        return False
    if str(_get(task, "artifact_quality") or "") == "ok":
        return False
    source = detail if detail is not None else _detail(task)
    manifest = source.get("artifact_manifest")
    if isinstance(manifest, Mapping) and (
        manifest.get("received") is True or manifest.get("readable") is True
    ):
        return False
    alerts = source.get("collect_alerts")
    if not isinstance(alerts, list):
        return False
    return any(
        isinstance(item, Mapping) and item.get("interrupted") is True
        for item in alerts
    )


def archive_verify_state(task: Any, *, now: datetime) -> str:
    """P1 归档核验的等待态判定（唯一判据）。

    返回 ``waiting`` / ``expired`` / ``mismatch`` / ``verified`` / ``upload_failed`` / ``none``。

    一次 ``archive_missing`` 只说明「这一刻没查到」：5888 收完包才发布规范归档名
    （现场实测约 31 秒）。有界窗口内结论必须是「结果未知」，既不能写 delivered，
    也不能写 failed——后者一旦写下就没有第二个写入者会纠正。超过窗口仍查不到
    才允许落终态，且归因到日志服务器，不甩给采集端。
    """
    if str(_get(task, "delivery_status") or "") == "delivered":
        return "none"
    if str(_get(task, "status") or "") in {"failed", "cancelled"}:
        return "none"
    detail = _detail(task)
    check = detail.get("p1_archive_check")
    # 节点已明确自报上传失败（service 端分类后落 detail.p1_upload_check）：
    # 上传已经结束且失败，5888 不会再出现归档件。继续按 archive_missing 走 10 分钟
    # 等待窗口只会让用户对着已知失败干等，再把结论错归因为 LC-5888-004
    # （Q2026121600687）。无论有没有核验快照，都直接判 upload_failed。
    if check is not None and not isinstance(check, Mapping):
        check = None
    if (
        (check is None or check.get("verified") is not True)
        and not _package_failed_on_node(task)
        and p1_upload_failed(task)
    ):
        return "upload_failed"
    if check is None:
        return "none"
    if check.get("verified") is True:
        return "verified"
    reason = str(check.get("reason") or "")
    if reason in _ARCHIVE_MISMATCH_REASONS:
        return "mismatch"
    if reason not in _WAITING_ARCHIVE_REASONS:
        return "none"
    # 节点侧已经证明「包没有生成」（打包命令非零退出）时，等待日志服务器毫无意义：
    # 5888 没收到任何字节，再等 10 分钟只会把结论从「采集端打包失败」错判成
    # 「日志服务器未发布归档件」，把处置方向从重采甩给管理员核对 5888。
    # 只认 collect_alerts 里的 LC-COLLECT-003：node_zip 的 missing 不可用——
    # P1 上传成功后插件会自删压缩包，那时 missing 是正常现象（Q2026102701193）。
    if _package_failed_on_node(task):
        return "none"
    # 窗口锚点必须是「第一次看到这个否定结论」的时刻，不能是最近一次核验时刻。
    # 前端对账每 5~15 秒自动调一次 verify-archive，每次都会刷新 checked_at：
    # 拿它当起点，窗口永远从 0 重新计时，等待态就只能无限续期，超窗分支
    # （归因 LC-5888-004）成为死代码（Q2026120301306：16 分钟仍显示「结果未知」）。
    #
    # 不拿任务完成时刻兜底：大包直传本身要几十分钟（现场最大 19 GB），
    # 「完成时刻 + 10 分钟」会在上传仍在进行时提前判超期，把正常长传报成 5888 未发布。
    # 历史行（改造前写入、只有被刷新的 checked_at）不需要特殊兜底——部署后
    # 前端第一次核验就会补写 first_checked_at，窗口从那一刻起正常推进并收敛。
    anchor = check.get("first_checked_at") or check.get("checked_at")
    checked = _sample_time({"created_at": anchor})
    if checked is None:
        # 没有时间戳就不敢无限等待：宁可落到终态，也不能把任务永久挂起。
        return "none"
    reference = checked if checked.tzinfo else checked.replace(tzinfo=UTC)
    elapsed = (now - reference).total_seconds()
    if elapsed < 0:
        return "none"
    return "waiting" if elapsed <= ARCHIVE_VERIFY_WAIT_MINUTES * 60 else "expired"


def _trace_id(task: Any) -> str | None:
    """唯一调用链：优先任务列，其次 detail 快照，取不到如实留空。"""
    for key in ("trace_id", "request_id", "correlation_id"):
        value = _get(task, key)
        if value:
            return str(value)
    detail = _detail(task)
    for key in ("trace_id", "request_id", "correlation_id"):
        value = detail.get(key)
        if value:
            return str(value)
    audit = detail.get("write_audit")
    if isinstance(audit, Mapping) and audit.get("trace_id"):
        return str(audit["trace_id"])
    return None


def _stage_components(item: Mapping[str, Any]) -> list[dict[str, str]]:
    components: list[dict[str, str]] = []
    for key in item.get("components", []):
        component = COMPONENTS.get(key)
        if component is None:
            continue
        components.append(
            {
                "key": key,
                "label": component["label"],
                "tag": component["tag"],
                "scope": component["scope"],
                "scope_label": SCOPE_LABELS[component["scope"]],
            }
        )
    return components


def _stage_codes(signals: list[tuple[str, str, bool]]) -> dict[str, str]:
    """把客观错误信号按阶段归并；强事实优先于「平台没说原因」的兜底。"""
    codes: dict[str, str] = {}
    for stage_key in FAULT_ATTRIBUTION["stage_order"]:
        strong = [code for stage, code, is_strong in signals if stage == stage_key and is_strong]
        weak = [code for stage, code, is_strong in signals if stage == stage_key and not is_strong]
        chosen = (strong or weak or [None])[0]
        if chosen:
            codes[stage_key] = chosen
    return codes


def _build_stages(
    task: Any,
    *,
    phase: str,
    conclusion: str,
    delivered: bool,
    evidence_ok: bool,
    quality: str,
    archive_state: str,
    manifest: Mapping[str, Any] | None,
    network: Mapping[str, Any] | None,
    trace_id: str | None,
    evidence_pending: bool = False,
) -> tuple[list[dict[str, Any]], dict[str, Any] | None]:
    """S1-S8 阶段时间线 + 首个异常点归因。

    只从任务行与已传入的证据派生：查不到证据的阶段一律 ``unknown``，
    绝不把「平台没数据」当成「该环节失败」。归因按 stage_order 取第一个
    异常段，客户横幅、阶段条、管理端三处看到的是同一个点。
    """
    detail = _detail(task)
    probe = detail.get("probe") if isinstance(detail.get("probe"), Mapping) else {}
    capabilities = detail.get("capabilities") if isinstance(detail.get("capabilities"), Mapping) else {}
    status = str(_get(task, "status") or "")
    delivery_status = str(_get(task, "delivery_status") or "")
    relay_status = str(_get(task, "relay_status") or "")
    error_code = str(_get(task, "error_code") or "")
    error_message = str(_get(task, "error_message") or "")

    signals: list[tuple[str, str, bool]] = []
    # 节点侧打包失败是 S4 的强事实，优先于任何下游（S5/S6）信号：
    # 没有产物，就不该继续讨论"为什么没上传/为什么没发布归档名"。
    package_failed = _package_failed_on_node(task, manifest=manifest)
    if package_failed:
        signals.append(("S4", "LC-COLLECT-003", True))
    if archive_state == "waiting":
        signals.append(("S6", "LC-HTP-001", True))
    elif archive_state == "expired":
        signals.append(("S6", "LC-5888-004", True))
    elif archive_state == "mismatch":
        signals.append(("S6", "LC-5888-003", True))

    # detail.probe.log_server_reachable 是节点直连 5888 的探测快照，只反映 P1 直传
    # 是否可选：P2 中转拓扑下节点本就不直连 5888，该值恒为 false（Q2026111600624）。
    # 因此它只在 P1 直传时作为 S5 异常信号，避免过期快照抢占 create 前置校验等
    # 真正的首个失败点（Q2026122201451）。桥侧 network-probe 的 target=log_server
    # 仅在 acli_direct 拓扑下上报，一旦出现即为该拓扑下的权威探测证据。
    upload_mode = str(_get(task, "upload_mode") or "")
    log_server_down = (
        upload_mode == "acli_direct" and probe.get("log_server_reachable") is False
    )
    if isinstance(network, Mapping):
        log_server_down = log_server_down or any(
            item.get("target") == "log_server" and item.get("reachable") is False for item in network.get("targets", [])
        )
    # 字节已交付后这条探测快照既过期又误导，不再作为异常信号；
    # S5 阶段状态仍由 delivery_status / relay_status 独立判定。
    if log_server_down and not delivered:
        signals.append(("S5", "LC-5888-002", True))
    # 节点已明确上报直传失败：直接归因节点直传失败（S5），不再等窗口、不再报
    # LC-5888-004；放在 log_server 不可达之后，避免把网络故障说成上传失败。
    if archive_state == "upload_failed":
        signals.append(("S5", "LC-ACLI-005", True))
    if probe.get("acli_installed") is False:
        signals.append(("S2", "LC-ACLI-002", True))
    if detail.get("bridge_outdated") or capabilities.get("log_collect_evidence") is False:
        signals.append(("S7", "LC-BRIDGE-003", True))
    # 只有桥明确上报过失败才归因；「暂时没收到」不是失败（见 EVIDENCE_ARRIVAL_WINDOW）。
    if _evidence_error(detail):
        signals.append(("S7", "LC-BRIDGE-005", True))
    # 节点已证明打包写盘失败时，历史遗留的泛化 LC-EXEC-003 只是旧归因，
    # 不能抢在 S4 真实打包失败之前把首个异常点落到 S3（Q2026121600183）。
    if error_code in FAULT_CATALOG and not (package_failed and error_code == "LC-EXEC-003"):
        signals.append((FAULT_CATALOG[error_code]["stage"], error_code, True))
    if error_message:
        classified = classify_fault(error_message)
        if classified != FAULT_DEFAULT_CODE:
            if not (package_failed and classified == "LC-EXEC-003"):
                signals.append((FAULT_CATALOG[classified]["stage"], classified, True))
        else:
            # 只作兜底：任何更靠前的具体异常都会先被选中。
            signals.append(("S8", FAULT_DEFAULT_CODE, False))

    statuses: dict[str, str] = {}
    if probe:
        statuses["S1"] = "success"
    elif phase == "queued":
        statuses["S1"] = "running"
    else:
        statuses["S1"] = "unknown"

    # INSTALL 层错误（如 LC-INSTALL-007/010）是工具就绪阶段的确定失败：
    # 即便 probe 里 acli 二进制存在且版本已知，安装后校验不完整也不能显示为成功。
    install_failed = error_code in FAULT_CATALOG and FAULT_CATALOG[error_code].get("layer") == "INSTALL"
    if install_failed or probe.get("acli_installed") is False:
        statuses["S2"] = "failed"
    elif probe.get("acli_version") or probe.get("acli_build_time"):
        statuses["S2"] = "success"
    else:
        statuses["S2"] = "unknown"

    ack = str(detail.get("create_ack") or "")
    if ack == "not_established":
        statuses["S3"] = "failed"
    elif ack == "confirmed" or detail.get("create_output") or status not in {"", "pending", "probing", "installing"}:
        statuses["S3"] = "success"
    elif phase in {"queued", "collecting"}:
        statuses["S3"] = "running"
    else:
        statuses["S3"] = "unknown"

    if status in {"collecting", "packaging"}:
        statuses["S4"] = "running"
    elif package_failed:
        # 节点自己报告打包命令非零退出：S4 就是失败的，不能被 completed 掩盖。
        # 插件完成信号早于打包（`cluster task collect success!` 在 zip 之后仍照打），
        # 所以 status=completed 只是"插件跑完了"，不是"有产物"。
        statuses["S4"] = "failed"
    elif status == "failed" and archive_bytes(task) is None:
        statuses["S4"] = "failed"
    elif _collect_interrupted_on_node(task, detail=detail):
        # zip 被超时/信号中断且没有产物证据：既不能说成功，也没有证据
        # 断言写盘失败。留在 unknown，让产物/交付证据决定结论。
        statuses["S4"] = "unknown"
    elif archive_bytes(task) is not None or status == "completed":
        statuses["S4"] = "success"
    else:
        statuses["S4"] = "unknown"

    if delivery_status == "delivered" or relay_status == "success":
        statuses["S5"] = "success"
    elif archive_state == "upload_failed":
        # 节点已明确报告上传失败：S5 不是「等待中」，而是确定的失败。
        statuses["S5"] = "failed"
    elif delivery_status in {"pulling", "uploading", "relaying"}:
        statuses["S5"] = "running"
    elif delivery_status == "failed":
        statuses["S5"] = "failed"
    elif delivery_status == "none" and status in {"completed", "uploading"}:
        statuses["S5"] = "waiting"
    else:
        statuses["S5"] = "unknown"

    if archive_state == "waiting":
        statuses["S6"] = "waiting"
    elif evidence_ok:
        statuses["S6"] = "success"
    elif archive_state in {"expired", "mismatch"}:
        statuses["S6"] = "failed"
    else:
        statuses["S6"] = "unknown"

    # log-server Web 手动上传回填任务：未经过内网 S1–S4 节点采集流程，前四阶段标为未启用，
    # S5/S6 直接以云端归档事实为准。
    if str(_get(task, "task_source") or "platform") == "manual_log_server":
        for key in ("S1", "S2", "S3", "S4"):
            statuses[key] = "skipped"
        if delivered and evidence_ok:
            statuses["S5"] = "success"
            statuses["S6"] = "success"

    # S7 只回答「证据有没有回传到平台」，不回答「包内容好不好读」：
    # 后者由 artifact 质量（quality/reason）单独表达。混在一起时，一条 1MB
    # 的加密包会永远显示「证据回传失败」，而字节其实早就到齐了（Q2026110302166）。
    if isinstance(manifest, Mapping) and manifest:
        statuses["S7"] = "success"
    elif _evidence_disabled(detail):
        statuses["S7"] = "skipped"
    elif _evidence_error(detail):
        statuses["S7"] = "failed"
    elif evidence_pending:
        statuses["S7"] = "waiting"
    else:
        statuses["S7"] = "unknown"

    statuses["S8"] = "running" if conclusion == "pending" else "success"

    codes = _stage_codes(signals)
    stages: list[dict[str, Any]] = []
    for key in FAULT_ATTRIBUTION["stage_order"]:
        item = STAGES[key]
        code = codes.get(key)
        stage_status = statuses.get(key, "unknown")
        stages.append(
            {
                "key": key,
                "label": item["label"],
                "scopes": list(item["scopes"]),
                "scope_label": item["scope_label"],
                "components": _stage_components(item),
                "status": stage_status,
                "status_label": STAGE_STATUS_LABELS[stage_status],
                "criteria": item["criteria"],
                "fault_code": code,
                "customer_text": format_fault_text(code) if code else None,
            }
        )

    attribution: dict[str, Any] | None = None
    for key in FAULT_ATTRIBUTION["stage_order"]:
        code = codes.get(key)
        if code:
            attribution = fault_detail(code, trace_id=trace_id)
            break
    return stages, attribution


def _conclusion(
    *,
    status: str,
    delivery_status: str,
    phase: str,
    quality: str,
    delivered: bool,
    evidence_ok: bool,
    task_source: str = "platform",
) -> str:
    if status == "cancelled" or delivery_status == "cancelled":
        return "cancelled"
    if status == "failed" or delivery_status == "failed":
        # 已完成交付登记且 5888 侧有权威核验快照时，节点迟到写回的 failed
        # 只是状态噪音，不能覆盖已落盘的交付事实（2026-11-20 四单审计）。
        # 交付未登记（含手工上传/历史包/截断包）仍按失败处理，禁止据此翻正。
        if delivered and evidence_ok:
            return "success" if quality == "ok" else "partial"
        return "failed"
    if phase != "settled":
        return "pending"
    if delivered:
        # log-server 手动上传任务没有经过 bridge 内容清单探测，以云端落盘归档为权威完成标准。
        if task_source == "manual_log_server" and evidence_ok:
            return "success"
        return "success" if evidence_ok and quality == "ok" else "partial"
    # 交付已登记但没被拉走/传完：可续传的中间态，不是失败
    # （Q2026111301229：包在节点上、delivery_status=queued，被判「失败」自相矛盾）
    if delivery_status == "queued":
        return "unfinished"
    # 已结束但从未交付（Q2026111201130 的形态）：不能显示「进行中」。
    return "failed"


def _derive_current_stage(
    task: Any,
    customer_stages: list[dict[str, Any]],
    *,
    lifecycle: str,
) -> str | None:
    """推导客户侧当前所处的 S1–S6 阶段键。"""
    explicit = str(_get(task, "current_stage") or "").strip().upper()
    if lifecycle == "running" and explicit in CUSTOMER_STAGE_ORDER:
        return explicit
    for st in customer_stages:
        if st["status"] in ("running", "waiting"):
            return st["key"]
    if lifecycle == "ended":
        for st in reversed(customer_stages):
            if st["status"] in ("success", "failed"):
                return st["key"]
    return explicit if explicit in CUSTOMER_STAGE_ORDER else None


def _build_conditions(
    *,
    phase: str,
    quality: str,
    delivered: bool,
    evidence_ok: bool,
    status: str,
    delivery_status: str,
    detail: Mapping[str, Any],
    transfer: Mapping[str, Any] | None,
    network: Mapping[str, Any] | None,
    task: Any,
    now: datetime,
    verifying: bool = False,
    case_archive_verified: bool = False,
) -> list[dict[str, str]]:
    present: set[str] = set()

    if phase == "settled" or quality != "unknown":
        if quality == "ok":
            present.add("artifact_verified")
        elif quality in ("suspect", "incomplete"):
            # missing_hosts 归入「可疑」：包能读，但目标集合没凑齐，
            # 与条目偏少同属「不能当完整产物交付」。
            present.add("artifact_suspect")
        elif quality == "invalid":
            # 事实描述：608 字节空壳包同样属于「未取到有效日志」。
            present.add("artifact_missing")
        elif phase == "settled":
            present.add("artifact_uninspected")

    if case_archive_verified:
        # 工单级事实，不改变本任务的 failed 结论：同工单更早任务已由权威证据
        # 核验送达时，客户必须知道"包在"，但不能据此把本轮失败改写成成功。
        present.add("case_archive_verified")
    if detail.get("integrity_mismatch") or detail.get("sha_mismatch"):
        present.add("integrity_mismatch")
    if verifying:
        # 等待窗口内只报「正在核验归档件」：说「采集完成但未交付」会让人误以为要重采。
        present.add("verifying_archive")
    elif status == "completed" and delivery_status in ("none", "queued"):
        # queued 也要计入：交付已登记但平台零字节，"未交付"是事实而非终态失败，
        # 与 conclusion=unfinished 必须同屏出现，否则结论与条件各说各话。
        present.add("handoff_pending")
    if delivered and not evidence_ok:
        present.add("delivered_unverified")
    if isinstance(network, Mapping) and network.get("grade") == "poor":
        present.add("network_degraded")
    if isinstance(transfer, Mapping) and transfer.get("stalled"):
        present.add("stalled")
    if is_delivery_zero_byte_stalled(task, now=now):
        # 交付活锁：已登记、平台零分片、超阈值。与 handoff_pending 同屏是刻意的——
        # 前者说明「卡住了」，后者说明「还能补交付」，用户需要同时看到这两件事。
        present.add("delivery_stalled")
    if is_progress_stalled(task, now=now):
        # 进度停滞比任务级停滞更具体，两者同时成立时只说前者，避免同屏两条「停滞」。
        present.add("progress_stalled")
    elif is_task_stalled(task, now=now):
        # 任务级停滞与 60s 传输停滞并存但语义不同：前者说明整单没有被推进。
        present.add("task_stalled")
    if is_synthetic_task(task):
        present.add("synthetic_test")
    confirmation = detail.get("archive_confirmation")
    if isinstance(confirmation, Mapping) and confirmation.get("verified") is False:
        # relay success 不等于落盘；未确认的 P2 必须显式可见，但结论仍是「待补交付」。
        present.add("archive_unconfirmed")
    if detail.get("bridge_outdated"):
        present.add("bridge_outdated")
    observed_alert = primary_collect_alert(detail)
    if observed_alert is not None:
        # 打包阶段写盘失败是「一个包都没有」，与「包能用但漏了几个文件」是两件事：
        # 前者必须重采，后者本次产物仍可用。混用同一句「部分日志未收全」会让客户
        # 以为包还在、只是不全，从而不重采（2026-12-03 Q2026120301306）。
        if str(observed_alert.get("code") or "") == CODE_PACKAGE_FAILED:
            present.add("package_failed")
        else:
            present.add("collect_alert_observed")

    return [{"key": key, "label": CONDITION_LABELS[key]} for key in _CONDITION_ORDER if key in present]


def derive(
    task: Any,
    *,
    manifest: Mapping[str, Any] | None = None,
    metrics: Mapping[str, Any] | None = None,
    probes: Iterable[Mapping[str, Any]] | None = None,
    now: datetime | None = None,
    case_archive_verified: bool = False,
) -> dict[str, Any]:
    """返回响应四件套：``display / artifact / transfer / network``。

    ``display`` 另带三段五组件的 S1-S8 阶段时间线、首个异常点归因与唯一调用链，
    三者与客户横幅、阶段条、管理端详情共用同一个派生结果，不允许各视图另算一套。
    ``manifest`` / ``metrics`` / ``probes`` 由调用方按需提供：客户面板与列表
    只用任务行（含 detail 快照）以避免 N+1；管理端详情抽屉再传三张窄表的真实行。
    """
    now = now or datetime.now(UTC)
    status = str(_get(task, "status") or "")
    delivery_status = str(_get(task, "delivery_status") or "")
    detail = _detail(task)
    archive_state = archive_verify_state(task, now=now)
    phase = derive_phase(task, now=now)
    verifying = phase == "verifying"
    delivered = delivery_status == "delivered"
    evidence_ok = delivery_evidence_ok(task)
    trace_id = _trace_id(task)

    # 客户面板轮询只拿任务行：证据回传成功后，证据端点会把清单摘要写进
    # detail.artifact_manifest 快照，这里作为 manifest 的等价来源。
    # 在此之前客户侧永远拿不到「证据已回传」这件事，S7 只能靠 quality 猜。
    effective_manifest = _evidence_manifest(manifest, detail)
    artifact = _artifact_payload(task, effective_manifest, allow_size_inference=phase == "settled")
    quality = artifact["quality"]
    # 「传输已终结」= 整条流水线已收口且交付不再进行中。只用 phase 判断会把
    # 「采集完成、交付仍排队」一并当成终结，从而丢掉真实停滞（Q2026121400765）；
    # 只用 delivery_status 判断又会把 P1 直传中（status=uploading、delivery=none）
    # 的在途传输误判为终结。两者必须同时成立。
    transfer_settled = phase == "settled" and not delivery_in_progress(task)
    transfer = _transfer_payload(task, metrics, now=now, settled=transfer_settled)
    # 客户面板轮询只拿任务行；证据写侧会把「每目标最新探测」落进 detail，
    # 这里读快照即可，避免每次轮询多查两张窄表。管理端显式传 probes 时优先用真表。
    effective_probes = probes
    if effective_probes is None and isinstance(detail.get("network_probes"), list):
        effective_probes = detail["network_probes"]
    network = _network_payload(effective_probes, _get(task, "upload_mode"))
    task_source = str(_get(task, "task_source") or "platform")
    conclusion = _conclusion(
        status=status,
        delivery_status=delivery_status,
        phase=phase,
        quality=quality,
        delivered=delivered,
        evidence_ok=evidence_ok,
        task_source=task_source,
    )
    stages, fault_attribution = _build_stages(
        task,
        phase=phase,
        conclusion=conclusion,
        delivered=delivered,
        evidence_ok=evidence_ok,
        quality=quality,
        archive_state=archive_state,
        manifest=effective_manifest,
        evidence_pending=_evidence_pending(task, detail, delivered=delivered, now=now),
        network=network,
        trace_id=trace_id,
    )
    customer_stage_set = set(CUSTOMER_STAGE_ORDER)
    customer_stages = [item for item in stages if item["key"] in customer_stage_set]
    lifecycle = "running" if conclusion == "pending" else "ended"
    current_stage = _derive_current_stage(task, customer_stages, lifecycle=lifecycle)
    # 采集告警与交付结论正交：交付成功仍写 success，但客户需要知道「包可能不全」。
    # 这里只输出规范码与展示文案；证据原文/file/line 留在 detail.collect_alerts，
    # 由 admin-ui 的任务进展展示给专家，不进客户视图。
    alert = primary_collect_alert(detail)
    collect_alert = None
    if alert is not None:
        item = FAULT_CATALOG.get(str(alert.get("code") or ""))
        if item is not None:
            collect_alert = {
                "code": alert.get("code"),
                "title": item.get("title_zh") or item.get("problem"),
                "customer_text": item.get("action") or item.get("problem"),
                "tone": item.get("tone") or "warning",
                "check": list(item.get("check") or []),
                "fix": list(item.get("fix") or []),
                "node_ip": alert.get("node_ip"),
                "collected_at": alert.get("collected_at"),
            }

    task_source_label = TASK_SOURCE_LABELS.get(task_source, TASK_SOURCE_LABELS["platform"])
    if task_source == "manual_log_server":
        upload_source = str((detail or {}).get("upload_source") or "").strip().lower()
        if upload_source and upload_source != "web_manual":
            task_source_label = "日志服务器归档（来源未知）"

    return {
        "display": {
            "phase": phase,
            "phase_label": PHASE_LABELS[phase],
            "lifecycle": lifecycle,
            "lifecycle_label": LIFECYCLE_LABELS[lifecycle],
            "current_stage": current_stage,
            "task_source": task_source,
            "task_source_label": task_source_label,
            "conclusion": conclusion,
            "conclusion_label": CONCLUSION_LABELS[conclusion],
            "conclusion_tone": CONCLUSION_TONES[conclusion],
            "conditions": _build_conditions(
                phase=phase,
                quality=quality,
                delivered=delivered,
                evidence_ok=evidence_ok,
                status=status,
                delivery_status=delivery_status,
                detail=detail,
                transfer=transfer,
                network=network,
                task=task,
                now=now,
                verifying=verifying,
                case_archive_verified=case_archive_verified,
            ),
            "progress_percent": _progress_percent(phase, task, transfer, delivered=delivered),
            "upload_mode_label": UPLOAD_MODE_LABELS.get(
                str(_get(task, "upload_mode") or ""), UPLOAD_MODE_LABELS["unknown"]
            ),
            "stages": stages,
            "customer_stages": customer_stages,
            "fault_attribution": fault_attribution,
            "collect_alert": collect_alert,
            "trace_id": trace_id,
        },
        "artifact": artifact,
        "transfer": transfer,
        "network": network,
    }


def snapshot_artifact_evidence(task: Any) -> dict[str, Any] | None:
    """保存边界补写包证据快照；无变更返回 None。

    对应迁移 065 的实时版本：终态任务若还没有 ``detail.artifact_quality``，
    按体积可判定的「无包 / 过小」补上，避免新产生的行继续以「已完成」
    混过界面。已由内容探测写入的结论优先级更高，绝不覆盖。
    """
    status = str(_get(task, "status") or "")
    if status not in {"completed", "failed"}:
        return None
    detail = _detail(task)
    if _normalize_quality(detail.get("artifact_quality")) != "unknown":
        return None
    quality, reason, source = assess_artifact(task)
    if quality == "unknown":
        return None
    detail["artifact_quality"] = quality
    detail["artifact_reason"] = reason
    detail["artifact_evidence"] = source
    detail.setdefault(
        "display_audit",
        {
            "source": "save_boundary_snapshot",
            "at": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "before": {"status": status, "artifact_quality": None},
        },
    )
    return detail
