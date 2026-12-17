"""日志收集证据数据面：bridge 上报事实，平台推导结论。

不经网关：进程日志 gzip 正文可能接近 2 MiB，网关默认 1 MiB。
鉴权使用短期证据票据（绑定 task_id / probe_id），由 ``create`` 响应与
``network-probe`` 响应分别签发；不复用上传令牌——探测发生在上传会话存在之前。

安全边界：
- 进程日志目录白名单固定，路径必须绝对且不含 ``..``；
- 客户端只提交中央目录事实，``quality`` 由平台推导；
- 所有写入按唯一键幂等，重复上报不会把时间序列或统计放大。
"""

from __future__ import annotations

import base64
import binascii
import gzip
import json
import re
from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid4

from fastapi import APIRouter, Body, Depends, Header, HTTPException, Query, Request, Response
from shared.observability.logger import get_logger
from shared.observability.otel import get_current_trace_id
from sqlalchemy import text

from ..domain.log_collect_alerts import (
    extract_collect_alerts,
    is_collect_alert_source,
    merge_collect_alerts,
)
from ..domain.log_collect_archive import (
    build_p1_upload_check,
    is_size_only_backfill,
    resolve_delivery_mode_write,
)
from ..domain.log_collect_display_generated import (
    NETWORK_GRADE_LABELS,
    THRESHOLDS,
)
from ..schemas.log_collect_evidence import (
    ArtifactManifestIn,
    BandwidthAck,
    EvidenceAck,
    EvidenceErrorIn,
    FailureSnapshotIn,
    NetworkProbeAck,
    NetworkProbeIn,
    ProcessLogIn,
    RuntimeStateIn,
    TransferMetricIn,
)
from ..services.log_collect_evidence_service import (
    MAX_BANDWIDTH_BYTES,
    LogCollectEvidenceTicket,
    authorize_evidence_writer,
    persist_artifact_manifest,
    probe_grade,
    resolve_runtime_stage,
    resolve_runtime_status,
)
from .log_collect import get_log_collect_service

logger = get_logger("log-collect-evidence")

router = APIRouter(prefix="/api/direct/log-collect", tags=["log-collect-evidence"])
tickets = LogCollectEvidenceTicket()

# 节点日志白名单根目录：acli 把运行日志统一写在 today/acli 下（acli.log、
# cmd_output/*.log、plugins/<name>/*.log）。只收 .log，且必须是该根目录的绝对子路径。
PROCESS_LOG_DIR = "/sf/log/today/acli/"
MAX_PROCESS_LOG_FILE_BYTES = int(THRESHOLDS["max_process_log_file_bytes"])
MAX_PROCESS_LOG_TASK_BYTES = int(THRESHOLDS["max_process_log_task_bytes"])


def _unauthorized() -> HTTPException:
    return HTTPException(status_code=401, detail="证据票据无效或已过期")


async def _verify_task_writer(service: Any, task_id: UUID, token: str) -> None:
    """验签 + 判定票据持有者仍是该工单唯一生效客户端；不通过一律 401。"""
    claims = tickets.verify(str(task_id), token)
    if claims is None:
        raise _unauthorized()
    allowed, reason = await authorize_evidence_writer(service.repository.session, task_id, claims)
    if not allowed:
        logger.warning(
            "log_collect.evidence_ticket_rejected task_id=%s writer=%s epoch=%s reason=%s",
            task_id,
            claims.client_id or "-",
            claims.client_epoch if claims.client_epoch is not None else "-",
            reason,
        )
        raise _unauthorized()


def _parse_observed_at(value: Any) -> datetime | None:
    """解析 bridge 上报的观测时间；无法解析时返回 None（按“未提供”处理）。"""
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        parsed = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


async def _require_task(service: Any, task_id: UUID) -> dict[str, Any]:
    rows = await service.repository.session.execute(
        text(
            """
            SELECT task_id, case_id, upload_mode, trace_id
            FROM log_collect_task WHERE task_id = :task_id
            """
        ),
        {"task_id": str(task_id)},
    )
    mapped = [dict(row) for row in rows.mappings().all()]
    if not mapped:
        raise HTTPException(status_code=404, detail="任务不存在")
    return mapped[0]


def _trace_of(task: dict[str, Any]) -> str:
    return str(task.get("trace_id") or get_current_trace_id() or "")


# 上报方版本头：bridge 每条证据请求都带，用来回答"这条数据是哪个 bridge 发的"。
#
# 为什么不能只靠启动事件 bridge.startup：那一刻浏览器通常还没连上，事件只能走
# 桥侧日志直传，一旦直传失败就永久丢失。2026-11-24 Q2026112400942 现场即如此：
# 平台侧查不到"这台跑的哪个版本"，只能让客户到桌面翻本地日志。
BRIDGE_VERSION_HEADER = "X-Bridge-Version"
BRIDGE_VERSION_MAX_LEN = 64
# 只接受版本串常见字符：既防注入，也避免把任意文本塞进 detail 后污染界面。
_BRIDGE_VERSION_PATTERN = re.compile(r"^[0-9A-Za-z._+()-]{1,64}$")


def _clean_bridge_version(raw: str | None) -> str:
    """规范化版本串；不合法一律当没上报（宁可空，不可脏）。"""
    value = (raw or "").strip()
    if not value or len(value) > BRIDGE_VERSION_MAX_LEN:
        return ""
    return value if _BRIDGE_VERSION_PATTERN.fullmatch(value) else ""


async def _record_bridge_version(service: Any, task_id: UUID, raw: str | None) -> None:
    """把上报方版本写进任务 detail，且只在变化时写一次。

    metrics 每 2 秒一条，如果无条件更新会把这个高频端点变成写放大源头，
    所以 SQL 里用 ``IS DISTINCT FROM`` 收敛成"版本变了才写"。
    """
    version = _clean_bridge_version(raw)
    if not version:
        return
    await service.repository.session.execute(
        text(
            """
            UPDATE log_collect_task
            SET detail = COALESCE(detail, '{}'::jsonb)
                         || jsonb_build_object('bridge_version', CAST(:version AS text)),
                updated_at = CURRENT_TIMESTAMP
            WHERE task_id = :task_id
              AND COALESCE(detail ->> 'bridge_version', '') IS DISTINCT FROM :version
            """
        ),
        {"task_id": str(task_id), "version": version},
    )


@router.post("/tasks/{task_id}/metrics", response_model=EvidenceAck)
async def put_metric(
    task_id: UUID,
    payload: TransferMetricIn,
    x_evidence_ticket: str = Header(default="", alias="X-Evidence-Ticket"),
    x_bridge_version: str = Header(default="", alias=BRIDGE_VERSION_HEADER),
    service: Any = Depends(get_log_collect_service),
) -> EvidenceAck:
    """一条传输样本；``(task_id, seq)`` 幂等。"""
    await _verify_task_writer(service, task_id, x_evidence_ticket)
    task = await _require_task(service, task_id)
    session = service.repository.session
    # 交付期间每 2 秒一条，正好覆盖"等待/拉取/上传"全程；
    # 内部按"版本变化才写"收敛，不会把这个高频端点变成写放大。
    await _record_bridge_version(service, task_id, x_bridge_version)
    result = await session.execute(
        text(
            """
            INSERT INTO log_collect_transfer_metric
                (task_id, trace_id, seq, stage, bytes_done, bytes_total, percent,
                 elapsed_ms, rate_bps, eta_sec, stalled, source)
            VALUES
                (:task_id, :trace_id, :seq, :stage, :bytes_done, :bytes_total, :percent,
                 :elapsed_ms, :rate_bps, :eta_sec, :stalled, :source)
            ON CONFLICT DO NOTHING
            RETURNING id
            """
        ),
        {"task_id": str(task_id), "trace_id": _trace_of(task), **payload.model_dump()},
    )
    inserted = result.first()
    snapshot = {**payload.model_dump(), "created_at": datetime.now(UTC).isoformat()}
    # 客户面板只轮询任务行：把最新样本写进 detail 快照，读侧就不必 N+1 查窄表。
    # seq 单调保护：乱序上报（重试/多 bridge）不得用旧样本覆盖新样本。
    await session.execute(
        text(
            """
            UPDATE log_collect_task
            SET detail = COALESCE(detail, '{}'::jsonb)
                         || jsonb_build_object('transfer', CAST(:snapshot AS jsonb)),
                updated_at = CURRENT_TIMESTAMP
            WHERE task_id = :task_id
              AND :seq >= COALESCE((detail -> 'transfer' ->> 'seq')::bigint, -1)
            """
        ),
        {
            "task_id": str(task_id),
            "seq": payload.seq,
            "snapshot": json.dumps(snapshot, ensure_ascii=False),
        },
    )
    await session.commit()
    return EvidenceAck(
        task_id=task_id,
        id=str(inserted[0]) if inserted else None,
        duplicate=inserted is None,
    )


@router.post("/tasks/{task_id}/network-probe", response_model=NetworkProbeAck)
async def put_network_probe(
    task_id: UUID,
    payload: NetworkProbeIn,
    x_evidence_ticket: str = Header(default="", alias="X-Evidence-Ticket"),
    x_bridge_version: str = Header(default="", alias=BRIDGE_VERSION_HEADER),
    service: Any = Depends(get_log_collect_service),
) -> NetworkProbeAck:
    """一次探测结果；分级由平台按丢包/RTT/抖动推导，不信任客户端 grade。"""
    await _verify_task_writer(service, task_id, x_evidence_ticket)
    task = await _require_task(service, task_id)
    # 探测是每个任务的第一个证据请求，最能代表"是谁在跑这份采集"。
    bridge_version = _clean_bridge_version(payload.bridge_version) or _clean_bridge_version(
        x_bridge_version
    )
    await _record_bridge_version(service, task_id, bridge_version)
    grade = probe_grade(
        reachable=payload.reachable,
        loss_rate=payload.loss_rate,
        rtt_avg_ms=payload.rtt_avg_ms,
        jitter_ms=payload.jitter_ms,
    )
    probe_id = uuid4()
    await service.repository.session.execute(
        text(
            """
            INSERT INTO log_collect_network_probe
                (probe_id, case_id, task_id, trace_id, upload_mode, target, reachable,
                 sample_count, loss_rate, rtt_min_ms, rtt_avg_ms, rtt_max_ms, jitter_ms,
                 dns_ms, connect_ms, http_code, up_bps, down_bps, grade, advice, samples,
                 bridge_version)
            VALUES
                (:probe_id, :case_id, :task_id, :trace_id, :upload_mode, :target, :reachable,
                 :sample_count, :loss_rate, :rtt_min_ms, :rtt_avg_ms, :rtt_max_ms, :jitter_ms,
                 :dns_ms, :connect_ms, :http_code, :up_bps, :down_bps, :grade, :advice,
                 CAST(:samples AS jsonb), :bridge_version)
            """
        ),
        {
            "probe_id": str(probe_id),
            "case_id": task.get("case_id"),
            "task_id": str(task_id),
            "trace_id": _trace_of(task),
            "upload_mode": task.get("upload_mode"),
            "grade": grade,
            "samples": json.dumps(payload.samples, ensure_ascii=False),
            **payload.model_dump(exclude={"samples"}),
            # 覆盖 payload 里的空值：新 bridge 走请求头，旧 bridge 的 payload 字段仍为空。
            "bridge_version": bridge_version or None,
        },
    )
    await service.repository.session.execute(
        text(
            """
            WITH latest AS (
                SELECT DISTINCT ON (target)
                       target, reachable, grade, rtt_avg_ms, jitter_ms, loss_rate,
                       http_code, up_bps, down_bps, advice, created_at
                FROM log_collect_network_probe
                WHERE task_id = :task_id
                ORDER BY target, created_at DESC
            )
            UPDATE log_collect_task
            SET detail = COALESCE(detail, '{}'::jsonb) || jsonb_build_object(
                    'network_probes',
                    COALESCE((SELECT jsonb_agg(to_jsonb(latest)) FROM latest), '[]'::jsonb)),
                updated_at = CURRENT_TIMESTAMP
            WHERE task_id = :task_id
            """
        ),
        {"task_id": str(task_id)},
    )
    await service.repository.session.commit()
    logger.info(
        "log_collect.network_probe task_id=%s probe_id=%s target=%s grade=%s trace_id=%s",
        task_id,
        probe_id,
        payload.target,
        grade,
        _trace_of(task),
    )
    return NetworkProbeAck(
        task_id=task_id,
        id=str(probe_id),
        probe_id=probe_id,
        ticket=tickets.issue(str(probe_id), probe=True),
        grade=grade,
        grade_label=NETWORK_GRADE_LABELS.get(grade, NETWORK_GRADE_LABELS["unknown"]),
    )


@router.post("/tasks/{task_id}/process-logs", response_model=EvidenceAck)
async def put_process_log(
    task_id: UUID,
    payload: ProcessLogIn,
    x_evidence_ticket: str = Header(default="", alias="X-Evidence-Ticket"),
    x_bridge_version: str = Header(default="", alias=BRIDGE_VERSION_HEADER),
    service: Any = Depends(get_log_collect_service),
) -> EvidenceAck:
    """一条节点采集进程日志（gzip 字节落库，正文由管理端单独读取）。"""
    await _verify_task_writer(service, task_id, x_evidence_ticket)
    path = payload.path
    # 目录为空时上报目录哨兵路径（status=empty、无正文），用于区分「没日志」与「没回传」；
    # 其余记录仍严格限定 today/acli 下的 .log，避免放宽后任意文件被写入。
    empty_marker = payload.status == "empty" and path.rstrip("/") == PROCESS_LOG_DIR.rstrip("/")
    if (
        not empty_marker
        and (
            not path.startswith(PROCESS_LOG_DIR)
            or not path.endswith(".log")
        )
        or ".." in path
        or "\x00" in path
    ):
        raise HTTPException(status_code=400, detail="进程日志路径不在白名单目录内（仅限 today/acli 下的 .log）")
    if payload.size > MAX_PROCESS_LOG_FILE_BYTES:
        raise HTTPException(status_code=413, detail="单个进程日志超过上限")

    content: bytes | None = None
    if payload.content_gz_b64:
        try:
            content = base64.b64decode(payload.content_gz_b64, validate=True)
            gzip.decompress(content)
        except (binascii.Error, ValueError, OSError, EOFError) as exc:
            raise HTTPException(status_code=400, detail="进程日志内容不是合法 gzip") from exc

    task = await _require_task(service, task_id)
    await _record_bridge_version(service, task_id, x_bridge_version)
    session = service.repository.session
    # 预算按轮独立：init 轮采到的安装日志不能被终态轮挤掉，
    # 否则失败时最关键的证据（acli 安装/初始化）反而丢失。
    used = await session.execute(
        text(
            "SELECT COALESCE(SUM(size), 0) FROM log_collect_process_log "
            "WHERE task_id = :task_id AND phase = :phase"
        ),
        {"task_id": str(task_id), "phase": payload.phase},
    )
    if int(used.scalar() or 0) + payload.size > MAX_PROCESS_LOG_TASK_BYTES:
        raise HTTPException(status_code=413, detail="该轮进程日志总量超过上限")

    log_id = uuid4()
    result = await session.execute(
        text(
            """
            INSERT INTO log_collect_process_log
                (log_id, task_id, case_id, trace_id, host, path, size, sha256,
                 content_gz, truncated, status, error, collected_at, phase)
            VALUES
                (:log_id, :task_id, :case_id, :trace_id, :host, :path, :size, :sha256,
                 :content_gz, :truncated, :status, :error, :collected_at, :phase)
            ON CONFLICT DO NOTHING
            RETURNING log_id
            """
        ),
        {
            "log_id": str(log_id),
            "task_id": str(task_id),
            "case_id": task.get("case_id"),
            "trace_id": _trace_of(task),
            "host": payload.host,
            "path": path,
            "size": payload.size,
            "sha256": payload.sha256,
            "content_gz": content,
            "truncated": payload.truncated,
            "status": payload.status,
            "error": payload.error,
            "collected_at": payload.collected_at or datetime.now(UTC),
            "phase": payload.phase,
        },
    )
    inserted = result.first()
    await session.commit()
    # 旁路派生：正文已在上面提交，派生失败绝不能再把回执打成 500。
    # 2026-11-24 现场就是这里没有兜底：_sync_collect_alerts 内部一个 TypeError
    # 直接把 /process-logs 变成 500，桥以为证据没上报成功，证据清单因此缺失
    # （客户界面 S7 只能显示「未知」），而正文其实早就写进库了。
    try:
        await _sync_collect_alerts(
            service,
            task_id=task_id,
            path=path,
            payload=payload,
            content=content,
            trace_id=_trace_of(task),
        )
    except Exception:  # noqa: BLE001 - 契约要求：派生失败只记日志，不影响回执
        logger.warning(
            "collect_alerts.sync_failed task_id=%s trace_id=%s",
            task_id, _trace_of(task), exc_info=True,
        )
    return EvidenceAck(
        task_id=task_id,
        id=str(inserted[0]) if inserted else str(log_id),
        duplicate=inserted is None,
    )


async def _sync_collect_alerts(
    service: Any,
    *,
    task_id: UUID,
    path: str,
    payload: Any,
    content: bytes | None,
    trace_id: str,
) -> None:
    """把采集插件日志里的失败行抽成告警快照，供客户/管理两端共用。

    证据正文已经落库，这一步是旁路派生：失败只记日志，绝不影响上报回执。
    只在 collection_log.log 且正文可读时运行；重采后日志干净会自动清空旧告警。
    """
    if not is_collect_alert_source(path) or not content:
        return
    try:
        # 变量名不能叫 text：那会遮蔽 sqlalchemy.text，下面第 421 行就会变成
        # 「'str' object is not callable」，整个上报接口 500（2026-11-24 现场）。
        log_text = gzip.decompress(content).decode("utf-8", errors="replace")
    except (OSError, EOFError, UnicodeError) as exc:
        logger.warning(
            "collect_alerts.decode_failed task_id=%s path=%s error=%s trace_id=%s",
            task_id, path, str(exc), trace_id,
        )
        return
    fresh = extract_collect_alerts(
        path,
        log_text,
        collected_at=payload.collected_at.isoformat() if payload.collected_at else None,
        trace_id=trace_id,
        node_ip=payload.host,
    )
    session = service.repository.session
    row = (
        await session.execute(
            text("SELECT detail, error_code, status FROM log_collect_task WHERE task_id = :task_id"),
            {"task_id": str(task_id)},
        )
    ).first()
    raw_detail = row[0] if row is not None else None
    existing_error_code = str(row[1] or "") if row is not None else ""
    existing_status = str(row[2] or "") if row is not None else ""
    detail = dict(raw_detail) if isinstance(raw_detail, dict) else {}
    merged = merge_collect_alerts(
        detail.get("collect_alerts"), fresh, source=path, node_ip=str(payload.host or "")
    )
    previous = detail.get("collect_alerts")
    # 节点日志已证明打包写盘失败（非信号中断）时，若任务仍是泛化的 LC-EXEC-003
    # 或失败但无码，主码应订正为 LC-COLLECT-003：进度查询失败只是症状，根因是
    # 磁盘/打包失败（Q2026121600183）。只订正这两类，不覆盖其它更具体的上游码。
    package_failed = any(
        isinstance(item, dict)
        and str(item.get("code") or "") == "LC-COLLECT-003"
        and item.get("interrupted") is not True
        for item in merged
    )
    alerts_unchanged = previous == merged or (not previous and not merged)
    needs_reconcile = package_failed and (
        existing_error_code == "LC-EXEC-003"
        or (existing_status == "failed" and existing_error_code == "")
    )
    # 告警未变化但主码仍需订正时必须继续落库：旧任务的历史告警早已入库，
    # 重传同一份日志会命中 merged == previous，不能因此跳过订正。
    if alerts_unchanged and not needs_reconcile:
        return
    reconcile_condition = (
        ":package_failed AND (error_code = 'LC-EXEC-003' OR "
        "(status = 'failed' AND COALESCE(error_code, '') = ''))"
    )
    await session.execute(
        text(
            f"""
            UPDATE log_collect_task
            SET detail = COALESCE(detail, '{{}}'::jsonb) || jsonb_build_object(
                    'collect_alerts', CAST(:alerts AS jsonb))
                || CASE WHEN {reconcile_condition}
                    THEN jsonb_build_object('error_code_reconciliation', jsonb_build_object(
                        'from', COALESCE(error_code, ''),
                        'to', 'LC-COLLECT-003',
                        'source', 'collect_alerts',
                        'at', CURRENT_TIMESTAMP))
                    ELSE '{{}}'::jsonb END,
                error_code = CASE WHEN {reconcile_condition}
                    THEN 'LC-COLLECT-003' ELSE error_code END,
                error_message = CASE WHEN {reconcile_condition}
                    THEN :package_failed_message ELSE error_message END,
                updated_at = CURRENT_TIMESTAMP
            WHERE task_id = :task_id
            """
        ),
        {
            "task_id": str(task_id),
            "alerts": json.dumps(merged, ensure_ascii=False),
            "package_failed": package_failed,
            "package_failed_message": (
                "节点采集日志显示打包写盘失败（磁盘空间不足/权限不足或压缩包未能生成）；"
                "请按 LC-COLLECT-003 处置：精简所选专项或清理节点空间后重新收集。"
            ),
        },
    )
    await session.commit()
    logger.info(
        "log_collect.collect_alerts task_id=%s source=%s alert_count=%s package_failed=%s trace_id=%s",
        task_id, path, len(merged), package_failed, trace_id,
    )


@router.post("/tasks/{task_id}/artifact-manifest", response_model=EvidenceAck)
async def put_artifact_manifest(
    task_id: UUID,
    payload: ArtifactManifestIn,
    x_evidence_ticket: str = Header(default="", alias="X-Evidence-Ticket"),
    x_bridge_version: str = Header(default="", alias=BRIDGE_VERSION_HEADER),
    service: Any = Depends(get_log_collect_service),
) -> EvidenceAck:
    """包内容探测清单；质量由中央目录事实推导，并回写任务证据快照。"""
    await _verify_task_writer(service, task_id, x_evidence_ticket)
    # P1 直传任务没有 transfer-metrics 流，清单是他们唯一的"交付前"证据，
    # 版本挂在这里才能覆盖直传场景。
    await _record_bridge_version(service, task_id, x_bridge_version)
    task = await _require_task(service, task_id)
    session = service.repository.session
    # 质量派生、节点对账与写库统一收口在服务层：bridge 读节点包、平台读 5888
    # 归档件，两条来源必须用同一套判据，否则同一份包会因上报先后得到两种结论。
    persisted = await persist_artifact_manifest(
        session,
        task,
        source=payload.source,
        archive_path=payload.archive_path,
        archive_size=payload.archive_size,
        archive_sha256=payload.archive_sha256,
        entries=payload.entries or [],
        entry_count=payload.entry_count,
        entry_total_bytes=payload.entry_total_bytes,
        has_encrypted=payload.has_encrypted,
        readable=payload.readable,
        evidence_extra=payload.evidence,
        expected_hosts=payload.expected_hosts,
        trace_id=_trace_of(task),
    )
    quality = persisted["quality"]
    reason = persisted["reason"]
    artifact_code = persisted["artifact_code"]
    # 清单可能晚于失败终态到达：失败后再补一次产物定位，用户才有「上传到平台」的入口。
    # 旁路动作，失败只记日志，不影响证据落库本身。
    if str(task.get("status") or "") in ("failed", "cancelled"):
        try:
            await service.backfill_failed_artifact(task_id)
        except Exception as exc:  # noqa: BLE001 - 补登记不能反噬证据写入
            logger.warning(
                "artifact.backfill_failed",
                task_id=str(task_id),
                trace_id=_trace_of(task),
                error=str(exc),
            )
    logger.info(
        "log_collect.artifact_manifest task_id=%s quality=%s reason=%s code=%s entries=%s trace_id=%s",
        task_id,
        quality,
        reason,
        artifact_code,
        payload.entry_count,
        _trace_of(task),
    )
    return EvidenceAck(
        task_id=task_id,
        id=str(persisted["id"]) if persisted["id"] else None,
        duplicate=persisted["duplicate"],
    )


@router.post("/tasks/{task_id}/evidence-error", response_model=EvidenceAck)
async def put_evidence_error(
    task_id: UUID,
    payload: EvidenceErrorIn,
    x_evidence_ticket: str = Header(default="", alias="X-Evidence-Ticket"),
    x_bridge_version: str = Header(default="", alias=BRIDGE_VERSION_HEADER),
    service: Any = Depends(get_log_collect_service),
) -> EvidenceAck:
    """记录一次明确的证据上报失败（HTTP 码 / 异常）。

    为什么需要它：平台只能观察到「有没有收到清单」，无法凭缺失区分
    「桥还没跑完」与「真的传不进去」。历史上两者都被写成 S7 失败，
    用户看到「证据回传失败」而字节其实早已到齐（Q2026110302166）；
    反过来，真的传不进去时又只能说「未知」，管理员无从定责。
    这条陈述只写事实，结论仍由 derive 推导。

    已收到成功清单的任务不再接受失败陈述：旧失败不能覆盖新成功。
    """
    await _verify_task_writer(service, task_id, x_evidence_ticket)
    task = await _require_task(service, task_id)
    await _record_bridge_version(service, task_id, x_bridge_version)
    session = service.repository.session
    await session.execute(
        text(
            """
            UPDATE log_collect_task
            SET detail = COALESCE(detail, '{}'::jsonb) || jsonb_build_object(
                    'evidence_error', CAST(:payload AS jsonb)),
                updated_at = CURRENT_TIMESTAMP
            WHERE task_id = :task_id
              AND detail -> 'artifact_manifest' IS NULL
            """
        ),
        {
            "task_id": str(task_id),
            "payload": json.dumps(
                {
                    "kind": payload.kind,
                    "error": payload.error,
                    "http_code": payload.http_code,
                    "at": datetime.now(UTC).isoformat(),
                    "trace_id": _trace_of(task),
                },
                ensure_ascii=False,
            ),
        },
    )
    await session.commit()
    logger.warning(
        "log_collect.evidence_error task_id=%s kind=%s http_code=%s error=%s trace_id=%s",
        task_id,
        payload.kind,
        payload.http_code,
        payload.error[:200],
        _trace_of(task),
    )
    return EvidenceAck(task_id=task_id)


@router.post("/network-probe/{probe_id}/uplink", response_model=BandwidthAck)
async def bandwidth_uplink(
    probe_id: UUID,
    request: Request,
    x_probe_ticket: str = Header(default="", alias="X-Probe-Ticket"),
) -> BandwidthAck:
    """受控上行测速：body 即丢，不落盘、不进数据库。"""
    if not tickets.verify(str(probe_id), x_probe_ticket):
        raise _unauthorized()
    received = 0
    async for chunk in request.stream():
        received += len(chunk)
        if received > MAX_BANDWIDTH_BYTES:
            raise HTTPException(status_code=413, detail="测速载荷超过上限")
    return BandwidthAck(bytes=received, probe_id=probe_id)


@router.get("/network-probe/{probe_id}/downlink")
async def bandwidth_downlink(
    probe_id: UUID,
    x_probe_ticket: str = Header(default="", alias="X-Probe-Ticket"),
    bytes_: int = Query(1024 * 1024, alias="bytes", ge=1, le=MAX_BANDWIDTH_BYTES),
) -> Response:
    """受控下行测速：返回固定字节，不查库、不落盘。"""
    if not tickets.verify(str(probe_id), x_probe_ticket):
        raise _unauthorized()
    # 固定字节流：可复现、可比对，且不会把数据库内容泄到测速通道。
    body = (b"0123456789abcdef" * ((bytes_ // 16) + 1))[:bytes_]
    return Response(
        content=body,
        media_type="application/octet-stream",
        headers={"Cache-Control": "no-store", "X-Probe-Id": str(probe_id)},
    )


@router.post("/tasks/{task_id}/failure-snapshot", response_model=EvidenceAck)
async def put_failure_snapshot(
    task_id: UUID,
    # 显式声明为 body：本文件其余端点依赖模型注解自动识别，但新端点在此 FastAPI
    # 版本下会被当成 query 参数（422 loc=["query","payload"]），直接标注最稳。
    payload: FailureSnapshotIn = Body(...),
    x_evidence_ticket: str = Header(default="", alias="X-Evidence-Ticket"),
    x_bridge_version: str = Header(default="", alias=BRIDGE_VERSION_HEADER),
    service: Any = Depends(get_log_collect_service),
) -> EvidenceAck:
    """失败现场快照：节点上关键路径与磁盘事实，写入 detail.failure_snapshot。

    第一性原理：失败结论已经写进任务状态，但「为什么失败」的现场（文件在不在、
    磁盘还有多少）只有节点知道。把这份事实随证据上报，才能做到「组件坏掉时
    平台自己闭环」，而不是每次都让客户登录设备敲 ls / df。

    只写 evidence 容器（服务端 single-writer），不碰任务状态与交付字段。
    """
    await _verify_task_writer(service, task_id, x_evidence_ticket)
    await _require_task(service, task_id)
    await _record_bridge_version(service, task_id, x_bridge_version)
    session = service.repository.session
    snapshot = {
        "reason": payload.reason,
        "host": payload.host,
        "files": payload.files,
        "disk": payload.disk,
        "collected_at": payload.collected_at or datetime.now(UTC).isoformat(),
    }
    await session.execute(
        text(
            """
            UPDATE log_collect_task
            SET detail = COALESCE(detail, '{}'::jsonb) || jsonb_build_object(
                    'failure_snapshot', CAST(:snapshot AS jsonb)),
                updated_at = CURRENT_TIMESTAMP
            WHERE task_id = :task_id
            """
        ),
        {"task_id": str(task_id), "snapshot": json.dumps(snapshot, ensure_ascii=False)},
    )
    await session.commit()
    logger.info(
        "log_collect.failure_snapshot task_id=%s reason=%s host=%s files=%s",
        task_id,
        payload.reason,
        payload.host,
        len(payload.files),
    )
    return EvidenceAck(task_id=task_id)




async def _persist_p1_upload_check(session: Any, task_id: UUID, check: dict[str, Any]) -> None:
    """在阶段/状态单调保护拒绝本次运行态时，仍把节点自报的上传失败证据落库。

    上传失败证据是「节点已说完、不会再有后续」的一次性事实，不属于进度投影；
    被 S6 单调保护拦住不写反而会让任务永远停在结果未知（Q2026121600687）。
    """
    await session.execute(
        text(
            """
            UPDATE log_collect_task
            SET detail = COALESCE(detail, '{}'::jsonb)
                    || jsonb_build_object('p1_upload_check', CAST(:check AS jsonb)),
                updated_at = CURRENT_TIMESTAMP
            WHERE task_id = :task_id
            """
        ),
        {"task_id": str(task_id), "check": json.dumps(check, ensure_ascii=False)},
    )
    await session.commit()


@router.post("/tasks/{task_id}/runtime-state", response_model=EvidenceAck)
async def put_runtime_state(
    task_id: UUID,
    payload: RuntimeStateIn = Body(...),
    x_evidence_ticket: str = Header(default="", alias="X-Evidence-Ticket"),
    x_bridge_version: str = Header(default="", alias=BRIDGE_VERSION_HEADER),
    service: Any = Depends(get_log_collect_service),
) -> EvidenceAck:
    """terminal_bridge 后台持续推送运行态（S1–S6 / 进度 / 不可自愈失败判定）。

    第一性原理：
    - 即使浏览器关闭或切换设备，只要本地 terminal_bridge 与 HCI 会话存活，仍可持续更新 HTP DB；
    - 终态铁律：已由 log-server 归档确认 delivered 或用户手动 cancelled 的任务不可逆转；
    - 失败铁律：可自愈（recoverable=True）的瞬时错误绝不置 failed，仅记录可观测性快照；
      仅当 recoverable=False 且 status='failed' 时才推进失败终态。
    """
    await _verify_task_writer(service, task_id, x_evidence_ticket)
    await _require_task(service, task_id)
    await _record_bridge_version(service, task_id, x_bridge_version)

    session = service.repository.session
    row_result = await session.execute(
        text(
            """
            SELECT status, progress, delivery_status, current_stage,
                   archive_path, archive_size, archive_sha256, detail, trace_id,
                   object_size, integrity_state, upload_mode
            FROM log_collect_task
            WHERE task_id = :task_id
            FOR UPDATE
            """
        ),
        {"task_id": str(task_id)},
    )
    row = row_result.mappings().first()
    if row is None:
        raise HTTPException(status_code=404, detail="任务不存在")

    cur_status = str(row["status"] or "")
    cur_delivery = str(row["delivery_status"] or "")
    trace_id = str(row["trace_id"] or get_current_trace_id() or "")

    # 终态铁律：已归档完成或已手动取消的任务绝不允许被迟到的运行态覆盖
    if cur_status == "cancelled" or (cur_status == "completed" and cur_delivery == "delivered"):
        logger.info(
            "log_collect.runtime_state_ignored task_id=%s cur_status=%s cur_delivery=%s stage=%s trace_id=%s",
            task_id,
            cur_status,
            cur_delivery,
            payload.stage,
            trace_id,
        )
        return EvidenceAck(task_id=task_id, ignored=True, reason="terminal_protected")

    now = datetime.now(UTC)
    detail = dict(row["detail"] or {})
    # ── 交付路径：事实优先于计划（Q2026121400174）──────────────────────
    # 桥的观测协程每 10 秒回传启动配置里的 upload_mode（计划值），会把平台已按
    # 事实写死的 bridge_relay 覆盖回 acli_direct，导致「库里写直传、字节全在平台
    # 分片目录」自相矛盾。判据收在 domain 层，单测与展示共用同一份。
    mode_writable, mode_reason = resolve_delivery_mode_write(
        current_mode=row.get("upload_mode"),
        incoming_mode=payload.upload_mode,
        switched_from=detail.get("upload_mode_switched_from"),
    )
    if not mode_writable and str(payload.upload_mode or "").strip():
        # 被拒写必须留痕：否则事后无法解释「节点说直传、库里是中转」的差异。
        detail["upload_mode_write_ignored"] = {
            "at": now.isoformat(),
            "incoming": payload.upload_mode,
            "kept": str(row.get("upload_mode") or ""),
            "reason": mode_reason,
            "source": payload.source,
        }
        logger.info(
            "log_collect.runtime_state_upload_mode_ignored task_id=%s incoming=%s kept=%s reason=%s source=%s trace_id=%s",
            task_id,
            payload.upload_mode,
            row.get("upload_mode"),
            mode_reason,
            payload.source,
            trace_id,
        )
    next_upload_mode = payload.upload_mode if mode_writable else None
    previous_state = detail.get("runtime_state") if isinstance(detail.get("runtime_state"), dict) else {}
    incoming_observed = _parse_observed_at(payload.observed_at) or now
    previous_observed = _parse_observed_at(previous_state.get("observed_at"))
    if previous_observed is not None and incoming_observed < previous_observed:
        # 乱序/重试的旧快照不得覆盖新快照：进度有 max，但阶段与状态没有。
        logger.info(
            "log_collect.runtime_state_stale task_id=%s incoming=%s previous=%s trace_id=%s",
            task_id,
            incoming_observed.isoformat(),
            previous_observed.isoformat(),
            trace_id,
        )
        return EvidenceAck(task_id=task_id, ignored=True, reason="stale_observation")

    # 节点自报上传失败证据：只在 P1（acli_direct）任务上落，且只认服务端分类出的
    # 明确失败；即使后续阶段/状态单调保护拒绝本次快照，也必须把这份一次性事实落库。
    effective_mode = str(next_upload_mode or row.get("upload_mode") or "")
    upload_check = (
        build_p1_upload_check(
            payload.upload_state,
            payload.upload_error,
            source="runtime_state",
            observed_at=incoming_observed,
        )
        if effective_mode == "acli_direct"
        else None
    )

    next_stage, regressed = resolve_runtime_stage(
        current_stage=str(row["current_stage"] or ""),
        incoming_stage=payload.stage,
        incoming_status=payload.status,
        recoverable=payload.recoverable,
    )
    if regressed and payload.status != "failed":
        if upload_check is not None:
            await _persist_p1_upload_check(session, task_id, upload_check)
            logger.info(
                "log_collect.runtime_state_upload_failed task_id=%s upload_state=%r source=runtime_state trace_id=%s ignored=stage_regressed",
                task_id,
                upload_check.get("upload_state"),
                trace_id,
            )
        logger.info(
            "log_collect.runtime_state_regressed task_id=%s current=%s incoming=%s trace_id=%s",
            task_id,
            row["current_stage"],
            payload.stage,
            trace_id,
        )
        return EvidenceAck(task_id=task_id, ignored=True, reason="stage_regressed")

    resolved_status, status_regressed = resolve_runtime_status(
        current_status=cur_status,
        incoming_status=payload.status,
        recoverable=payload.recoverable,
    )
    if status_regressed:
        if upload_check is not None:
            await _persist_p1_upload_check(session, task_id, upload_check)
            logger.info(
                "log_collect.runtime_state_upload_failed task_id=%s upload_state=%r source=runtime_state trace_id=%s ignored=status_regressed",
                task_id,
                upload_check.get("upload_state"),
                trace_id,
            )
        logger.info(
            "log_collect.runtime_state_status_regressed task_id=%s current=%s incoming=%s stage=%s trace_id=%s",
            task_id,
            cur_status,
            payload.status,
            next_stage,
            trace_id,
        )
        return EvidenceAck(task_id=task_id, ignored=True, reason="status_regressed")

    detail["runtime_state"] = {
        "stage": next_stage,
        "status": payload.status,
        "progress": payload.progress,
        "recoverable": payload.recoverable,
        "source": payload.source,
        "observed_at": incoming_observed.isoformat(),
        "reported_at": now.isoformat(),
    }
    if payload.hosts_detail is not None:
        detail["hosts"] = payload.hosts_detail
    if upload_check is not None:
        detail["p1_upload_check"] = upload_check

    # 计算目标状态与进度（单调不回退；可自愈错误不置 failed）
    next_status = resolved_status
    next_error_code = None
    next_error_message = None
    mark_finished = False

    if payload.status == "failed":
        if payload.recoverable:
            # 可自愈异常不算失败：保留运行态，把瞬时原因记入观测字段供界面展示重试状态
            detail["last_recoverable_error"] = {
                "stage": payload.stage,
                "error_code": payload.error_code,
                "error_message": payload.error_message,
                "at": now.isoformat(),
            }
        else:
            next_status = "failed"
            next_error_code = payload.error_code
            next_error_message = payload.error_message
            mark_finished = True

    cur_progress = int(row["progress"] or 0)
    next_progress = max(cur_progress, payload.progress) if payload.progress is not None else cur_progress
    next_archive_path = payload.archive_path or row["archive_path"]
    next_archive_sha = payload.archive_sha256 or row["archive_sha256"]

    # ── 同路径体积串味防护（Q2026120301306）──────────────────────────────
    # 节点压缩包路径按工单号固定，同工单重收会复用同一路径。桥的 inspect_active
    # 用「按路径 stat」得到体积，只能证明"该路径现在多大"，不能证明"这份包属于本任务"。
    # 零产物的旧任务若被回填，就会显示成一次成功采集。
    # 本条 UPDATE 是原生 SQL，绕过 update_task 的同类拦截，必须在此独立校验；
    # 判据与 update_task 共用 domain 层单一事实源。
    incoming_size = payload.archive_size
    if is_size_only_backfill(
        incoming_size=incoming_size,
        incoming_sha256=payload.archive_sha256,
        current_size=row["archive_size"],
        current_object_size=row["object_size"],
        current_sha256=row["archive_sha256"],
        integrity_state=row["integrity_state"],
        completes_artifact=bool(not row["archive_path"] and payload.archive_path),
    ):
        next_archive_size = row["archive_size"]
        detail["archive_size_backfill_ignored"] = {
            "at": now.isoformat(),
            "size": int(incoming_size or 0),
            "reason": "same_path_pollution",
            "source": payload.source,
        }
        logger.info(
            "log_collect.runtime_state_size_ignored task_id=%s size=%s source=%s trace_id=%s",
            task_id,
            incoming_size,
            payload.source,
            trace_id,
        )
    else:
        next_archive_size = incoming_size if incoming_size is not None else row["archive_size"]

    await session.execute(
        text(
            """
            UPDATE log_collect_task
            SET status = :status,
                progress = :progress,
                current_stage = :stage,
                upload_mode = COALESCE(:upload_mode, upload_mode),
                archive_path = :archive_path,
                archive_size = :archive_size,
                archive_sha256 = :archive_sha256,
                error_code = COALESCE(:error_code, error_code),
                error_message = COALESCE(:error_message, error_message),
                detail = CAST(:detail AS jsonb),
                finished_at = CASE WHEN :mark_finished THEN COALESCE(finished_at, CURRENT_TIMESTAMP) ELSE finished_at END,
                updated_at = CURRENT_TIMESTAMP
            WHERE task_id = :task_id
            """
        ),
        {
            "task_id": str(task_id),
            "status": next_status,
            "progress": next_progress,
            "stage": next_stage,
            "upload_mode": next_upload_mode,
            "archive_path": next_archive_path,
            "archive_size": next_archive_size,
            "archive_sha256": next_archive_sha,
            "error_code": next_error_code,
            "error_message": next_error_message,
            "detail": json.dumps(detail, ensure_ascii=False),
            "mark_finished": mark_finished,
        },
    )
    await session.commit()
    if upload_check is not None:
        logger.info(
            "log_collect.runtime_state_upload_failed task_id=%s upload_state=%r source=runtime_state trace_id=%s",
            task_id,
            upload_check.get("upload_state"),
            trace_id,
        )
    logger.info(
        "log_collect.runtime_state task_id=%s stage=%s status=%s progress=%s recoverable=%s source=%s trace_id=%s",
        task_id,
        next_stage,
        next_status,
        next_progress,
        payload.recoverable,
        payload.source,
        trace_id,
    )
    return EvidenceAck(task_id=task_id)
