"""日志收集三域状态机对账引擎与多客户端接管服务。

第一性原理：
  1. 工单（case_id）是唯一 Key；任务生命周期严格二分：进行中（S1–S6）与已结束（完成/失败/取消）。
  2. 云端 log-server 的 `/sf/log/{case_id}` 归档件是「完成」的唯一权威标准（多任务 ↔ 多时间戳归档件，
     含未经平台通过 log-server Web 手动上传的归档件）。
  3. 后台服务两项核心职责：
     - 入口快检 `sync_case_entry`：用户在 custom-ui 输入工单点击确定后，立刻对账 HTP 与 log-server；
       若 HTP 无记录且 log-server 有归档，自动建档并补录 `task_source='manual_log_server'` 已完成任务；
       若 HTP 有记录，已结束任务不重查 log-server，非结束任务查 log-server 转正或刷新 S5/S6 进度。
     - 周期快刷 `reconcile_running_cases_once`：每 30 秒批量扫描全部非结束工单并调用 log-server
       `POST /cases/status/batch` 同步数据库。
  4. 多客户端接管：每个工单记录对接过的全部客户端，并通过 `case_log_collect_client` 的部分唯一索引
     物理保证任意时刻最多只有一个唯一生效客户端（is_active=true）；只要成功登录同一目标 HCI 的 SSH
     即允许原子接管并递增 client_epoch（fencing token）。
"""

from __future__ import annotations

import ipaddress
import json
import logging
import re
from collections.abc import Mapping, Sequence
from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import uuid4

import httpx
from shared.observability.metrics import (
    LOG_COLLECT_CLIENT_TAKEOVER_TOTAL,
    LOG_COLLECT_MANUAL_BACKFILL_TOTAL,
    LOG_COLLECT_RECONCILE_TOTAL,
)
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import settings
from ..models.log_collect import CaseLogCollectClient, LogCollectTask
from ..repositories.case_repo import CaseRepository
from ..repositories.log_collect_repo import LogCollectTaskRepository
from .case_service import CaseService
from .log_collect_relay_service import SangforRelayClient
from .operation_audit import write_operation_audit
from .p1_ticket import P1TicketService, archive_filename_for

logger = logging.getLogger(__name__)

# 工单号格式（与 log-server 和 LogCollectTaskCreate 严格一致）
CASE_ID_RE = re.compile(r"^Q[0-9]{8}[0-9]{5}$")
# 允许归档时间戳与任务创建时间最多提前 60 秒（吸收节点/log-server/平台间时钟偏差）
ARCHIVE_CLOCK_SKEW_SECONDS = 60


def validate_case_id_str(case_id: str) -> str:
    """严格校验工单号格式与真实日历日期，防止任意路径、换行注入或非法键进入对账流程。"""
    raw = case_id or ""
    if "\r" in raw or "\n" in raw:
        raise ValueError(f"工单号包含非法控制字符：{case_id!r}")
    cleaned = raw.strip()
    if not CASE_ID_RE.fullmatch(cleaned):
        raise ValueError(f"非法工单号格式：{case_id}")
    try:
        datetime.strptime(cleaned[1:9], "%Y%m%d")
    except ValueError as exc:
        raise ValueError("工单号日期段不合法") from exc
    return cleaned


def _parse_iso_dt(value: Any) -> datetime | None:
    """将 ISO 字符串或 Unix 秒解析为 UTC aware datetime。"""
    if value is None:
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=UTC)
    try:
        if isinstance(value, (int, float)):
            return datetime.fromtimestamp(float(value), tz=UTC)
        text_val = str(value).strip()
        if not text_val:
            return None
        parsed = datetime.fromisoformat(text_val.replace("Z", "+00:00"))
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)
    except (TypeError, ValueError, OSError, OverflowError):
        return None


def _get(obj: Any, key: str, default: Any = None) -> Any:
    if isinstance(obj, Mapping):
        return obj.get(key, default)
    return getattr(obj, key, default)


def is_task_ended(task: Any) -> bool:
    """判断任务在三域状态机中是否已进入终态（无需再向 log-server 核查）。

    规则：
    - cancelled / failed：已结束；
    - completed 且 delivery_status == 'delivered'：已完成归档，已结束；
    - 其余（进行中 S1–S6，或采集完成但尚未核验落盘的待归档任务）：非结束态，须核查 log-server。
    """
    status = str(_get(task, "status") or "").strip().lower()
    delivery_status = str(_get(task, "delivery_status") or "").strip().lower()
    if status in ("cancelled", "failed"):
        return True
    return status == "completed" and delivery_status == "delivered"


def archive_bind_key_of(archive: Mapping[str, Any]) -> str:
    """提取 log-server 归档件的跨改名稳定绑定键；旧版 log-server 缺失时按 sha256 或 stat 兜底生成。"""
    explicit = str(archive.get("archive_bind_key") or "").strip()
    if explicit:
        return explicit[:128]
    sha256 = str(archive.get("sha256") or "").strip().lower()
    if sha256:
        return f"sha256:{sha256}"[:128]
    size = int(archive.get("size") or 0)
    mtime_ns = archive.get("mtime_ns") or archive.get("mtime") or 0
    return f"stat:{size}:{mtime_ns}"[:128]


def match_archives_to_tasks(
    tasks: Sequence[Any],
    archives: Sequence[Mapping[str, Any]],
) -> tuple[list[tuple[Any, Mapping[str, Any]]], list[Mapping[str, Any]]]:
    """将 log-server 返回的多份归档件与 HTP 任务精确对齐（纯函数，支持多任务 ↔ 多归档）。

    返回 ``(matched_pairs, unmatched_archives)``：
    - ``matched_pairs``：需要绑定并转正为已完成的 ``(task, archive)`` 列表；
    - ``unmatched_archives``：未对应任何平台任务的归档件（如 log-server Web 手动上传），待自动补录。

    匹配优先级（强 → 弱）：
    1. 已经通过 ``archive_bind_key`` 绑定过的任务直接占位，绝不重复匹配；
    2. 归档元数据里的 ``task_id`` 精确命中；
    3. 归档元数据里的 ``upload_id`` 精确命中任务的 ``relay_upload_id``；
    4. 时间戳窗口匹配：``archive_mtime >= task.created_at - 60s``（排除 ``web_manual`` 归档，
       避免手工上传抢占正在跑的平台任务！若多份候选则优先体积接近、次选时间最接近）。
    """
    bound_keys: set[str] = set()
    for task in tasks:
        key = str(_get(task, "archive_bind_key") or "").strip()
        if key:
            bound_keys.add(key)

    # 已存在归档件池（过滤掉已绑定的）
    available: list[tuple[str, Mapping[str, Any]]] = []
    seen_keys: set[str] = set()
    for arch in archives:
        bkey = archive_bind_key_of(arch)
        if bkey in seen_keys:
            continue
        seen_keys.add(bkey)
        if bkey not in bound_keys:
            available.append((bkey, arch))

    # 需要核查归档的任务：所有未结束且尚未绑定 archive_bind_key 的任务，按创建时间升序对齐
    pending_tasks = sorted(
        [
            t
            for t in tasks
            if not is_task_ended(t) and not str(_get(t, "archive_bind_key") or "").strip()
        ],
        key=lambda t: _parse_iso_dt(_get(t, "created_at")) or datetime.min.replace(tzinfo=UTC),
    )

    # 同时考虑已有「已完成且已交付但尚未写 archive_bind_key」的历史任务（避免把历史平台任务归档误当手工上传补录！）
    legacy_delivered_tasks = [
        t
        for t in tasks
        if is_task_ended(t)
        and str(_get(t, "status") or "") == "completed"
        and str(_get(t, "delivery_status") or "") == "delivered"
        and not str(_get(t, "archive_bind_key") or "").strip()
    ]

    used_keys: set[str] = set()
    matched: list[tuple[Any, Mapping[str, Any]]] = []

    def _claim_for_task(task: Any) -> Mapping[str, Any] | None:
        tid = str(_get(task, "task_id") or "")
        relay_uid = str(_get(task, "relay_upload_id") or "")
        created_at = _parse_iso_dt(_get(task, "created_at"))
        expected_size = int(_get(task, "archive_size") or _get(task, "object_size") or 0)
        expected_sha = str(_get(task, "archive_sha256") or _get(task, "object_sha256") or "").lower()

        # 1. task_id 精确命中
        for bkey, arch in available:
            if bkey in used_keys:
                continue
            if tid and str(arch.get("task_id") or "") == tid:
                used_keys.add(bkey)
                return arch

        # 2. relay_upload_id 精确命中
        if relay_uid:
            for bkey, arch in available:
                if bkey in used_keys:
                    continue
                if str(arch.get("upload_id") or "") == relay_uid:
                    used_keys.add(bkey)
                    return arch

        # 3. sha256 精确命中（例如 P2 已算过 object_sha256 的历史任务）
        if expected_sha:
            for bkey, arch in available:
                if bkey in used_keys:
                    continue
                if str(arch.get("sha256") or "").lower() == expected_sha:
                    used_keys.add(bkey)
                    return arch

        # 4. 时间窗匹配（仅匹配非明确 web_manual 来源的归档，避免手工上传误转正正在跑的平台任务）
        if created_at is None:
            return None
        earliest = created_at - timedelta(seconds=ARCHIVE_CLOCK_SKEW_SECONDS)
        candidates: list[tuple[int, float, str, Mapping[str, Any]]] = []
        for bkey, arch in available:
            if bkey in used_keys:
                continue
            if str(arch.get("upload_source") or "").lower() == "web_manual":
                continue
            arch_time = _parse_iso_dt(arch.get("mtime_iso") or arch.get("finished_at") or arch.get("mtime"))
            if arch_time is None or arch_time < earliest:
                continue
            arch_size = int(arch.get("size") or 0)
            size_penalty = 0 if (expected_size > 0 and arch_size == expected_size) else 1
            delta = abs((arch_time - created_at).total_seconds())
            candidates.append((size_penalty, delta, bkey, arch))
        if not candidates:
            return None
        candidates.sort(key=lambda item: (item[0], item[1]))
        _, _, best_key, best_arch = candidates[0]
        used_keys.add(best_key)
        return best_arch

    # 先让历史已交付任务认领自己的存量归档（只占位不改终态，防止被当成手工上传重复建行）
    for legacy in legacy_delivered_tasks:
        hit = _claim_for_task(legacy)
        if hit is not None:
            matched.append((legacy, hit))

    # 再为当前未结束任务认领归档
    for task in pending_tasks:
        hit = _claim_for_task(task)
        if hit is not None:
            matched.append((task, hit))

    unmatched = [arch for bkey, arch in available if bkey not in used_keys]
    return matched, unmatched


def select_session_for_task(
    task: Any,
    sessions: Sequence[Mapping[str, Any]],
) -> Mapping[str, Any] | None:
    """为指定未结束任务选出最相关的 log-server 会话（优先 task_id / upload_id，其次时间窗最新）。"""
    if not sessions:
        return None
    tid = str(_get(task, "task_id") or "")
    relay_uid = str(_get(task, "relay_upload_id") or "")
    created_at = _parse_iso_dt(_get(task, "created_at"))

    for sess in sessions:
        if tid and str(sess.get("task_id") or "") == tid:
            return sess
    if relay_uid:
        for sess in sessions:
            if str(sess.get("upload_id") or "") == relay_uid:
                return sess

    if created_at is None:
        return None
    earliest = created_at - timedelta(seconds=ARCHIVE_CLOCK_SKEW_SECONDS)
    for sess in sessions:
        if str(sess.get("upload_source") or "").lower() == "web_manual":
            continue
        start_dt = _parse_iso_dt(sess.get("start_time"))
        if start_dt is not None and start_dt >= earliest:
            return sess
    return None


def verify_ssh_host_for_takeover(ssh_host: str, tasks: Sequence[Any]) -> tuple[bool, str]:
    """校验接管客户端登录的 SSH 主机是否属于当前工单的目标 HCI。

    规则（对抗性审查收敛）：
    - 必须提供合法的 IP 地址或主机名；
    - 若工单暂无平台采集任务（空白工单或仅 log-server 手工上传），允许直接接管；
    - 若工单存在平台采集任务：
      - 若存在活跃或最近任务，校验 `ssh_host` 是否匹配该任务的 `origin_node_ip` 或目标 `ips`；
      - 当目标 `ips` 包含 `"all"` 时（覆盖集群全部节点），任何合法集群节点 IP 均允许接管。
    """
    cleaned = (ssh_host or "").strip()
    if not cleaned or len(cleaned) > 128:
        return False, "缺少有效的目标 HCI 主机地址"
    try:
        ipaddress.ip_address(cleaned)
    except ValueError:
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9.-]{0,126}", cleaned):
            return False, f"非法的 HCI 主机地址：{cleaned}"

    platform_tasks = [
        t for t in tasks if str(_get(t, "task_source") or "platform") != "manual_log_server"
    ]
    if not platform_tasks:
        return True, "ok"

    # 优先以当前未结束任务为目标锚点，其次取最近一条平台任务
    anchor = next((t for t in platform_tasks if not is_task_ended(t)), platform_tasks[0])
    origin_ip = str(_get(anchor, "origin_node_ip") or "").strip().split("/")[0]
    raw_ips = _get(anchor, "ips") or []
    target_ips = {str(ip).strip() for ip in raw_ips if str(ip).strip()}
    if not target_ips or "all" in target_ips:
        return True, "ok"
    allowed = target_ips | ({origin_ip} if origin_ip and origin_ip != "0.0.0.0" else set())
    if cleaned in allowed:
        return True, "ok"
    return (
        False,
        f"当前 SSH 登录主机 {cleaned} 不在工单目标节点集合（{', '.join(sorted(allowed))}）内，请登录对应 HCI 节点后重试",
    )


def _format_client_row(row: Mapping[str, Any] | CaseLogCollectClient) -> dict[str, Any]:
    """统一序列化客户端登记记录（屏蔽内部细节，保留排障与多端展示所需字段）。"""
    last_seen = _get(row, "last_seen_at")
    created_at = _get(row, "created_at")
    raw_ip = _get(row, "client_ip")
    return {
        "client_id": str(_get(row, "client_id") or ""),
        "client_epoch": int(_get(row, "client_epoch") or 1),
        "is_active": bool(_get(row, "is_active")),
        "ssh_host": _get(row, "ssh_host"),
        "ssh_port": _get(row, "ssh_port"),
        "ssh_user": _get(row, "ssh_user"),
        "bridge_version": _get(row, "bridge_version"),
        "user_agent": _get(row, "user_agent"),
        "client_ip": str(raw_ip) if raw_ip is not None else None,
        "takeover_reason": _get(row, "takeover_reason"),
        "trace_id": _get(row, "trace_id"),
        "last_seen_at": last_seen.isoformat() if isinstance(last_seen, datetime) else last_seen,
        "created_at": created_at.isoformat() if isinstance(created_at, datetime) else created_at,
    }


class LogCollectReconcileService:
    """HTP ↔ log-server 三域状态机对账与多客户端接管服务。"""

    def __init__(
        self,
        session: AsyncSession,
        relay_client: SangforRelayClient | None = None,
        ticket_service: P1TicketService | None = None,
        audit_session_factory: Any = None,
    ):
        self.session = session
        self.audit_session_factory = audit_session_factory
        self.task_repo = LogCollectTaskRepository(session)
        self.relay_client = relay_client or SangforRelayClient(
            settings.LOG_COLLECT_RELAY_URL,
            token=settings.LOG_COLLECT_RELAY_TOKEN,
        )
        self.ticket_service = ticket_service or P1TicketService(
            settings.LOG_COLLECT_P1_TICKET_SECRET,
            ttl_seconds=settings.LOG_COLLECT_P1_TICKET_TTL_HOURS * 3600,
        )

    # ── 客户端登记与唯一生效客户端接管 ─────────────────────────────────────────

    async def list_case_clients(self, case_id: str) -> tuple[dict[str, Any] | None, list[dict[str, Any]]]:
        """返回工单当前唯一生效客户端与全部历史对接客户端列表。"""
        result = await self.session.execute(
            select(CaseLogCollectClient)
            .where(CaseLogCollectClient.case_id == case_id)
            .order_by(
                CaseLogCollectClient.is_active.desc(),
                CaseLogCollectClient.last_seen_at.desc(),
            )
        )
        rows = list(result.scalars().all())
        serialized = [_format_client_row(item) for item in rows]
        active = next((item for item in serialized if item["is_active"]), None)
        return active, serialized

    async def is_client_active_or_owner(self, case_id: str, client_id: str) -> bool:
        """当前客户端是否为该工单唯一生效客户端，或该工单下任意任务创建者。"""
        active_row = await self.session.execute(
            text(
                """
                SELECT 1 FROM case_log_collect_client
                WHERE case_id = :case_id AND client_id = :client_id AND is_active = true
                LIMIT 1
                """
            ),
            {"case_id": case_id, "client_id": client_id},
        )
        if active_row.first() is not None:
            return True
        task_row = await self.session.execute(
            text(
                """
                SELECT 1 FROM log_collect_task
                WHERE case_id = :case_id AND created_by = :client_id
                LIMIT 1
                """
            ),
            {"case_id": case_id, "client_id": client_id},
        )
        return task_row.first() is not None

    async def upsert_client(
        self,
        case_id: str,
        client_id: str,
        *,
        make_active: bool,
        ssh_host: str | None = None,
        ssh_port: int | None = None,
        ssh_user: str | None = None,
        bridge_version: str | None = None,
        user_agent: str | None = None,
        client_ip: str | None = None,
        reason: str = "initial_bind",
        trace_id: str | None = None,
    ) -> tuple[dict[str, Any] | None, list[dict[str, Any]], int]:
        """登记客户端并在需要时原子切换为唯一生效客户端（行锁串行化 + 单调递增 epoch）。"""
        # 行锁该工单已有客户端记录，避免并发接管时触发唯一索引冲突
        locked = await self.session.execute(
            text(
                """
                SELECT id, client_id, client_epoch, is_active
                FROM case_log_collect_client
                WHERE case_id = :case_id
                FOR UPDATE
                """
            ),
            {"case_id": case_id},
        )
        existing_rows = [dict(r) for r in locked.mappings().all()]
        current_active = next((r for r in existing_rows if r["is_active"]), None)
        max_epoch = max((int(r["client_epoch"]) for r in existing_rows), default=0)

        # 如果工单还没有任何活跃客户端，首个绑定客户端自动激活
        should_activate = make_active or (current_active is None)
        if should_activate:
            if current_active is not None and current_active["client_id"] == client_id:
                next_epoch = max(1, int(current_active["client_epoch"]))
            else:
                next_epoch = max_epoch + 1
            await self.session.execute(
                text(
                    """
                    UPDATE case_log_collect_client
                    SET is_active = false, updated_at = CURRENT_TIMESTAMP
                    WHERE case_id = :case_id AND is_active = true AND client_id <> :client_id
                    """
                ),
                {"case_id": case_id, "client_id": client_id},
            )
        else:
            existing_self = next((r for r in existing_rows if r["client_id"] == client_id), None)
            next_epoch = int(existing_self["client_epoch"]) if existing_self else max(1, max_epoch)

        # 安全规范化 client_ip（非合法 IP 置空，避免 inet 类型转换报错）
        safe_ip: str | None = None
        if client_ip:
            candidate = client_ip.split(",")[0].strip()
            try:
                ipaddress.ip_address(candidate)
                safe_ip = candidate
            except ValueError:
                safe_ip = None

        tid = (trace_id or uuid4().hex)[:64]
        await self.session.execute(
            text(
                """
                INSERT INTO case_log_collect_client (
                    case_id, client_id, client_epoch, is_active,
                    ssh_host, ssh_port, ssh_user, bridge_version,
                    user_agent, client_ip, takeover_reason, trace_id,
                    last_seen_at, created_at, updated_at
                ) VALUES (
                    :case_id, :client_id, :client_epoch, :is_active,
                    :ssh_host, :ssh_port, :ssh_user, :bridge_version,
                    :user_agent, CAST(:client_ip AS inet), :reason, :trace_id,
                    CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
                )
                ON CONFLICT (case_id, client_id) DO UPDATE SET
                    client_epoch = CASE WHEN EXCLUDED.is_active THEN EXCLUDED.client_epoch ELSE case_log_collect_client.client_epoch END,
                    is_active = CASE WHEN EXCLUDED.is_active THEN true ELSE case_log_collect_client.is_active END,
                    ssh_host = COALESCE(EXCLUDED.ssh_host, case_log_collect_client.ssh_host),
                    ssh_port = COALESCE(EXCLUDED.ssh_port, case_log_collect_client.ssh_port),
                    ssh_user = COALESCE(EXCLUDED.ssh_user, case_log_collect_client.ssh_user),
                    bridge_version = COALESCE(EXCLUDED.bridge_version, case_log_collect_client.bridge_version),
                    user_agent = COALESCE(EXCLUDED.user_agent, case_log_collect_client.user_agent),
                    client_ip = COALESCE(EXCLUDED.client_ip, case_log_collect_client.client_ip),
                    takeover_reason = CASE WHEN EXCLUDED.is_active THEN EXCLUDED.takeover_reason ELSE case_log_collect_client.takeover_reason END,
                    trace_id = EXCLUDED.trace_id,
                    last_seen_at = CURRENT_TIMESTAMP,
                    updated_at = CURRENT_TIMESTAMP
                """
            ),
            {
                "case_id": case_id,
                "client_id": client_id,
                "client_epoch": next_epoch,
                "is_active": should_activate,
                "ssh_host": (ssh_host or "").strip()[:128] or None,
                "ssh_port": ssh_port,
                "ssh_user": (ssh_user or "").strip()[:64] or None,
                "bridge_version": (bridge_version or "").strip()[:64] or None,
                "user_agent": (user_agent or "").strip()[:512] or None,
                "client_ip": safe_ip,
                "reason": reason[:64],
                "trace_id": tid,
            },
        )
        await self.session.flush()

        if should_activate and (current_active is None or current_active["client_id"] != client_id):
            LOG_COLLECT_CLIENT_TAKEOVER_TOTAL.labels(reason=reason).inc()
            if self.audit_session_factory is not None:
                await write_operation_audit(
                    self.audit_session_factory,
                    action="log_collect.client_takeover",
                    resource_type="case",
                    resource_id=case_id,
                    trace_id=tid,
                    details={
                        "previous_active_client_id": current_active["client_id"] if current_active else None,
                        "new_active_client_id": client_id,
                        "client_epoch": next_epoch,
                        "ssh_host": ssh_host,
                        "reason": reason,
                    },
                )
            logger.info(
                "log_collect.client_takeover case_id=%s prev=%s new=%s epoch=%s ssh_host=%s reason=%s trace_id=%s",
                case_id,
                current_active["client_id"] if current_active else "-",
                client_id,
                next_epoch,
                ssh_host or "-",
                reason,
                tid,
            )

        active, clients = await self.list_case_clients(case_id)
        return active, clients, next_epoch

    # ── log-server 快照落库与手工归档自动补录 ───────────────────────────────────

    async def _ensure_case_exists(self, case_id: str, client_id: str) -> bool:
        """若工单表无该工单外壳则自动建档，返回是否新建。"""
        case_service = CaseService(CaseRepository(self.session))
        _, created, _ = await case_service.resolve_case_for_log_collect(case_id, client_id)
        return created

    async def _backfill_manual_archive(
        self,
        case_id: str,
        archive: Mapping[str, Any],
        *,
        client_id: str,
        trigger: str,
        trace_id: str,
    ) -> bool:
        """将 log-server 上未经 HTP 平台的手工上传归档幂等补录为已完成任务。"""
        bind_key = archive_bind_key_of(archive)
        arch_time = _parse_iso_dt(archive.get("mtime_iso") or archive.get("finished_at") or archive.get("mtime"))
        effective_time = arch_time or datetime.now(UTC)
        arch_date: date = effective_time.date()
        arch_size = int(archive.get("size") or 0) or None
        arch_sha256 = str(archive.get("sha256") or "").strip().lower() or None
        stored_name = str(archive.get("stored_name") or f"{case_id}.zip")
        upload_source = str(archive.get("upload_source") or "web_manual")

        detail_doc = {
            "manual_archive": True,
            "upload_source": upload_source,
            "stored_name": stored_name,
            "p1_archive_check": {
                "verified": True,
                "reason": "manual_log_server_archive",
                "filename": f"{case_id}.zip",
                "stored_name": stored_name,
                "archived_size": arch_size,
                "sha256": arch_sha256,
                "upload_source": upload_source,
                "checked_at": datetime.now(UTC).isoformat(),
                "source": f"reconcile_{trigger}",
            },
        }
        result = await self.session.execute(
            text(
                """
                INSERT INTO log_collect_task (
                    case_id, origin_node_ip, modules, date_from, date_to, ips,
                    status, progress, upload_mode,
                    archive_path, archive_size, archive_sha256,
                    relay_status, delivery_status, delivery_finished_at,
                    integrity_state, task_source, current_stage, archive_bind_key,
                    detail, trace_id, created_by, created_at, updated_at, finished_at
                ) VALUES (
                    :case_id, CAST('0.0.0.0' AS inet), ARRAY['other']::text[], :arch_date, :arch_date, ARRAY['all']::text[],
                    'completed', 100, 'acli_direct',
                    :archive_path, :archive_size, :archive_sha256,
                    'success', 'delivered', :finished_at,
                    :integrity_state, 'manual_log_server', 'S6', :archive_bind_key,
                    CAST(:detail AS jsonb), :trace_id, :created_by, :created_at, CURRENT_TIMESTAMP, :finished_at
                )
                ON CONFLICT (case_id, archive_bind_key) WHERE archive_bind_key IS NOT NULL
                DO NOTHING
                RETURNING task_id
                """
            ),
            {
                "case_id": case_id,
                "arch_date": arch_date,
                "archive_path": f"/sf/log/{case_id}/{stored_name}",
                "archive_size": arch_size,
                "archive_sha256": arch_sha256,
                "finished_at": effective_time,
                "integrity_state": "verified" if arch_sha256 else "unverified",
                "archive_bind_key": bind_key,
                "detail": json.dumps(detail_doc, ensure_ascii=False),
                "trace_id": trace_id[:64],
                "created_by": client_id,
                "created_at": effective_time,
            },
        )
        inserted = result.first() is not None
        if inserted:
            LOG_COLLECT_MANUAL_BACKFILL_TOTAL.labels(trigger=trigger).inc()
            logger.info(
                "log_collect.manual_archive_backfilled case_id=%s stored_name=%s bind_key=%s trigger=%s trace_id=%s",
                case_id,
                stored_name,
                bind_key,
                trigger,
                trace_id,
            )
        return inserted

    async def apply_log_server_snapshot(
        self,
        case_id: str,
        snapshot: Mapping[str, Any],
        *,
        trigger: str,
        client_id: str = "system",
        trace_id: str | None = None,
    ) -> dict[str, Any]:
        """把 log-server `/case_status` 快照权威合入 HTP 数据库（转正已归档 + 刷新在途进度 + 补录手动归档）。"""
        tid = (trace_id or uuid4().hex)[:64]
        archives = snapshot.get("archives") if isinstance(snapshot.get("archives"), list) else []
        sessions = snapshot.get("sessions") if isinstance(snapshot.get("sessions"), list) else []
        checked_at = datetime.now(UTC)

        tasks, _ = await self.task_repo.list_by_case(case_id, created_by=None, limit=100, offset=0)

        # 若工单无任务但 log-server 有归档，先确保工单外壳存在，再逐份补录手动归档任务
        if not tasks and archives:
            await self._ensure_case_exists(case_id, client_id)

        matched_pairs, unmatched_archives = match_archives_to_tasks(tasks, archives)

        promoted_ids: list[str] = []
        bound_legacy_ids: list[str] = []
        session_updated_ids: list[str] = []
        backfilled_count = 0

        for task, arch in matched_pairs:
            bind_key = archive_bind_key_of(arch)
            arch_size = int(arch.get("size") or 0) or None
            arch_sha = str(arch.get("sha256") or "").strip().lower() or None
            arch_time = _parse_iso_dt(arch.get("mtime_iso") or arch.get("finished_at") or arch.get("mtime")) or checked_at
            stored_name = str(arch.get("stored_name") or f"{case_id}.zip")

            if is_task_ended(task):
                # 历史已交付任务只补齐 archive_bind_key（防重复回填），绝不改动既有终态
                task.archive_bind_key = bind_key
                if arch_sha and not task.archive_sha256:
                    task.archive_sha256 = arch_sha
                bound_legacy_ids.append(str(task.task_id))
                continue

            # 非结束任务在 log-server 已落盘归档 → 权威转正为已完成！
            detail = dict(task.detail or {})
            detail["p1_archive_check"] = {
                "verified": True,
                "reason": "matched_log_server_archive",
                "filename": f"{case_id}.zip",
                "stored_name": stored_name,
                "archived_size": arch_size,
                "sha256": arch_sha,
                "upload_source": arch.get("upload_source") or "unknown",
                "checked_at": checked_at.isoformat(),
                "source": f"reconcile_{trigger}",
            }
            detail["log_server_reconciled_at"] = checked_at.isoformat()
            task.status = "completed"
            task.progress = 100
            task.current_stage = "S6"
            task.delivery_status = "delivered"
            task.relay_status = "success"
            task.delivery_finished_at = task.delivery_finished_at or arch_time
            task.finished_at = task.finished_at or arch_time
            task.archive_bind_key = bind_key
            if arch_size and not task.archive_size:
                task.archive_size = arch_size
            if arch_sha:
                task.archive_sha256 = arch_sha
                task.integrity_state = "verified"
            task.detail = detail
            promoted_ids.append(str(task.task_id))
            logger.info(
                "log_collect.reconcile_promoted case_id=%s task_id=%s stored_name=%s bind_key=%s trigger=%s trace_id=%s",
                case_id,
                task.task_id,
                stored_name,
                bind_key,
                trigger,
                tid,
            )

        # 未归档但仍在进行的任务：结合 log-server sessions[] 刷新 S5/S6 进度与停滞信号
        needs_node_probe = False
        matched_task_ids = {str(t.task_id) for t, _ in matched_pairs}
        for task in tasks:
            if is_task_ended(task) or str(task.task_id) in matched_task_ids:
                continue
            sess = select_session_for_task(task, sessions)
            if sess is None:
                # log-server 既无归档也无会话：需要由本地 terminal_bridge/acli 确认处于 S4 还是 S5
                needs_node_probe = True
                continue

            sess_status = str(sess.get("status") or "uploading").lower()
            detail = dict(task.detail or {})
            detail["log_server_session"] = {
                "upload_id": sess.get("upload_id"),
                "status": sess_status,
                "progress": sess.get("progress"),
                "uploaded_size": sess.get("uploaded_size"),
                "file_size": sess.get("file_size"),
                "received_chunks": sess.get("received_chunks"),
                "chunk_total": sess.get("chunk_total"),
                "idle_seconds": sess.get("idle_seconds"),
                "stalled": bool(sess.get("stalled")),
                "error": sess.get("error"),
                "upload_source": sess.get("upload_source"),
                "checked_at": checked_at.isoformat(),
            }
            if sess_status == "pending":
                task.current_stage = "S6"
                if task.delivery_status in ("none", "queued", "pulling"):
                    task.delivery_status = "relaying"
            elif sess_status == "uploading":
                task.current_stage = "S5"
                if task.delivery_status in ("none", "queued"):
                    task.delivery_status = "uploading"
            elif sess_status == "failed":
                # log-server 合片阶段明确失败（不可自愈，如大小不符）
                task.current_stage = "S6"
                task.delivery_status = "failed"
                task.delivery_error = str(sess.get("error") or "日志服务器合片失败")[:500]
            task.detail = detail
            session_updated_ids.append(str(task.task_id))

        # 补录未匹配任何平台任务的 log-server 手工上传归档件
        if unmatched_archives:
            # 确认工单外壳存在（防止外键报错）
            await self._ensure_case_exists(case_id, client_id)
            for arch in unmatched_archives:
                if await self._backfill_manual_archive(
                    case_id,
                    arch,
                    client_id=client_id,
                    trigger=trigger,
                    trace_id=tid,
                ):
                    backfilled_count += 1

        await self.session.flush()
        return {
            "promoted_task_ids": promoted_ids,
            "bound_legacy_task_ids": bound_legacy_ids,
            "session_updated_task_ids": session_updated_ids,
            "backfilled_count": backfilled_count,
            "needs_node_probe": needs_node_probe,
        }

    # ── 入口全链路快检（custom-ui 确定工单后第一步调用）────────────────────────────

    async def _probe_log_server_case(self, case_id: str, *, trace_id: str) -> tuple[str, dict[str, Any] | None]:
        """向 log-server 查询单个工单完整状态；优先全局 token，缺全局 token 时现签 P1 票据。"""
        if not settings.LOG_COLLECT_RELAY_URL:
            return "disabled", None
        ticket = ""
        if not self.relay_client.token and self.ticket_service.enabled:
            ticket = self.ticket_service.issue(case_id, archive_filename_for(case_id))
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(10.0, connect=5.0)) as http:
                return await self.relay_client.case_status(http, case_id, ticket=ticket, trace_id=trace_id)
        except httpx.HTTPError as exc:
            logger.warning(
                "log_collect.log_server_probe_failed case_id=%s trace_id=%s error=%s",
                case_id,
                trace_id,
                exc,
            )
            return "degraded", None

    async def sync_case_entry(
        self,
        case_id: str,
        client_id: str,
        *,
        ssh_host: str | None = None,
        ssh_port: int | None = None,
        ssh_user: str | None = None,
        ssh_verified: bool = False,
        bridge_version: str | None = None,
        user_agent: str | None = None,
        client_ip: str | None = None,
        trace_id: str | None = None,
    ) -> dict[str, Any]:
        """工单入口全链路快检：按三域状态机权威规则返回工单最新完整视图。

        规则对照：
        1. HTP 无该工单任务 → 查 log-server：有归档则建档并补录 manual_log_server 已完成记录；无归档则判 blank。
        2. HTP 已有任务：
           - 全部已结束 → 不查 log-server（除非明确请求或有未结束任务）；
           - 存在非结束任务 → 查 log-server：已归档转正为已完成；未归档刷新 S5/S6 会话或标记 needs_node_probe。
        3. 若本次携带 ssh_verified=True 且通过同目标 HCI 校验，可同步登记/刷新客户端信息。
        """
        validated_case_id = validate_case_id_str(case_id)
        tid = (trace_id or uuid4().hex)[:64]

        existing_tasks, _ = await self.task_repo.list_by_case(
            validated_case_id, created_by=None, limit=100, offset=0
        )
        has_running = any(not is_task_ended(t) for t in existing_tasks)

        log_server_state = "skipped_ended"
        reconcile_result: dict[str, Any] = {
            "promoted_task_ids": [],
            "bound_legacy_task_ids": [],
            "session_updated_task_ids": [],
            "backfilled_count": 0,
            "needs_node_probe": False,
        }
        snapshot: dict[str, Any] | None = None

        # 只有「HTP 无任务记录」或「存在非结束任务」时才向 log-server 发起快检
        if not existing_tasks or has_running:
            log_server_state, snapshot = await self._probe_log_server_case(validated_case_id, trace_id=tid)
            if log_server_state == "ok" and snapshot is not None:
                reconcile_result = await self.apply_log_server_snapshot(
                    validated_case_id,
                    snapshot,
                    trigger="entry",
                    client_id=client_id,
                    trace_id=tid,
                )
            elif has_running:
                reconcile_result["needs_node_probe"] = True

        # 重新加载对账后的权威任务列表
        tasks, _ = await self.task_repo.list_by_case(
            validated_case_id, created_by=None, limit=100, offset=0
        )

        # 检查工单外壳是否存在，若存在且提供了客户端信息则登记（仅在无活跃客户端时自动激活）
        case_row = await self.session.execute(
            text('SELECT case_id FROM "case" WHERE case_id = :cid LIMIT 1'),
            {"cid": validated_case_id},
        )
        case_exists = case_row.first() is not None
        active_client: dict[str, Any] | None = None
        clients: list[dict[str, Any]] = []
        if case_exists:
            if ssh_verified and ssh_host:
                host_ok, _ = verify_ssh_host_for_takeover(ssh_host, tasks)
                active_client, clients, _ = await self.upsert_client(
                    validated_case_id,
                    client_id,
                    make_active=host_ok,
                    ssh_host=ssh_host,
                    ssh_port=ssh_port,
                    ssh_user=ssh_user,
                    bridge_version=bridge_version,
                    user_agent=user_agent,
                    client_ip=client_ip,
                    reason="ssh_verified_takeover" if host_ok else "initial_bind",
                    trace_id=tid,
                )
            else:
                active_client, clients = await self.list_case_clients(validated_case_id)

        running_count = sum(1 for t in tasks if not is_task_ended(t))
        ended_count = len(tasks) - running_count
        if not tasks:
            case_state = "blank"
            outcome = "blank"
        elif running_count > 0:
            case_state = "running"
            outcome = "running"
        else:
            case_state = "ended"
            outcome = "archived"

        if log_server_state in ("degraded", "unsupported"):
            outcome = log_server_state
        LOG_COLLECT_RECONCILE_TOTAL.labels(trigger="entry", outcome=outcome).inc()

        return {
            "case_id": validated_case_id,
            "case_exists": case_exists,
            "case_state": case_state,
            "checked_at": datetime.now(UTC),
            "log_server_status": log_server_state,
            "needs_node_probe": bool(reconcile_result["needs_node_probe"]),
            "reconcile": {
                "promoted_count": len(reconcile_result["promoted_task_ids"]),
                "backfilled_count": int(reconcile_result["backfilled_count"]),
                "session_updated_count": len(reconcile_result["session_updated_task_ids"]),
            },
            "active_client": active_client,
            "clients": clients,
            "is_active_client": bool(active_client and active_client["client_id"] == client_id),
            "tasks": tasks,
            "summary": {
                "total": len(tasks),
                "running": running_count,
                "ended": ended_count,
            },
            "trace_id": tid,
        }

    # ── 后台定期批量快刷（每 30s 刷新全量非结束工单）────────────────────────────

    async def reconcile_running_cases_once(
        self,
        *,
        batch_size: int | None = None,
        lookback_days: int | None = None,
        timeout_seconds: float = 15.0,
    ) -> dict[str, int]:
        """批量查询所有非结束工单在 log-server 上的归档与上传进度并刷新 HTP 数据库。"""
        if not settings.LOG_COLLECT_RELAY_URL:
            return {"cases_checked": 0, "promoted": 0, "backfilled": 0, "sessions_updated": 0}

        limit = max(1, min(50, int(batch_size or settings.LOG_COLLECT_RECONCILE_BATCH_SIZE)))
        days = max(1, int(lookback_days or settings.LOG_COLLECT_RECONCILE_LOOKBACK_DAYS))
        tid = f"reconcile-{uuid4().hex[:12]}"

        rows = await self.session.execute(
            text(
                """
                SELECT case_id
                FROM log_collect_task
                WHERE created_at >= NOW() - (:days * INTERVAL '1 day')
                  AND (
                      status NOT IN ('completed', 'failed', 'cancelled')
                      OR (status = 'completed' AND delivery_status <> 'delivered')
                  )
                GROUP BY case_id
                ORDER BY MAX(updated_at) DESC
                LIMIT :limit
                """
            ),
            {"days": days, "limit": limit},
        )
        case_ids = [str(r[0]) for r in rows.all() if CASE_ID_RE.fullmatch(str(r[0] or ""))]
        if not case_ids:
            return {"cases_checked": 0, "promoted": 0, "backfilled": 0, "sessions_updated": 0}

        snapshots: dict[str, dict[str, Any]] = {}
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(timeout_seconds, connect=5.0)) as http:
                state, batch_data = await self.relay_client.batch_case_status(
                    http, case_ids, trace_id=tid
                )
                if state == "ok" and isinstance(batch_data, dict):
                    raw_items = batch_data.get("items") or {}
                    if isinstance(raw_items, dict):
                        snapshots = {
                            cid: item for cid, item in raw_items.items() if isinstance(item, dict)
                        }
                elif state == "unsupported":
                    LOG_COLLECT_RECONCILE_TOTAL.labels(trigger="periodic", outcome="unsupported").inc()
                    return {"cases_checked": 0, "promoted": 0, "backfilled": 0, "sessions_updated": 0}
        except httpx.HTTPError as exc:
            LOG_COLLECT_RECONCILE_TOTAL.labels(trigger="periodic", outcome="degraded").inc()
            logger.warning("log_collect.periodic_reconcile_failed trace_id=%s error=%s", tid, exc)
            return {"cases_checked": 0, "promoted": 0, "backfilled": 0, "sessions_updated": 0}

        promoted = 0
        backfilled = 0
        sessions_updated = 0
        for cid, snap in snapshots.items():
            res = await self.apply_log_server_snapshot(
                cid,
                snap,
                trigger="periodic",
                client_id="system:log-server-reconcile",
                trace_id=tid,
            )
            promoted += len(res["promoted_task_ids"])
            backfilled += int(res["backfilled_count"])
            sessions_updated += len(res["session_updated_task_ids"])

        outcome = "archived" if (promoted > 0 or backfilled > 0) else "running"
        LOG_COLLECT_RECONCILE_TOTAL.labels(trigger="periodic", outcome=outcome).inc()
        if promoted or backfilled or sessions_updated:
            logger.info(
                "log_collect.periodic_reconcile_done cases=%s promoted=%s backfilled=%s sessions=%s trace_id=%s",
                len(snapshots),
                promoted,
                backfilled,
                sessions_updated,
                tid,
            )
        return {
            "cases_checked": len(snapshots),
            "promoted": promoted,
            "backfilled": backfilled,
            "sessions_updated": sessions_updated,
        }


async def authorize_task_access(
    session: AsyncSession,
    task: LogCollectTask,
    client_id: str,
) -> bool:
    """判定当前客户端是否有权访问/操作目标任务。

    满足以下任一条件即放行：
    1. 当前客户端就是该任务的创建者（`task.created_by == client_id`）；
    2. 当前客户端是该工单的唯一生效客户端（`case_log_collect_client.is_active = true`），
       即已经通过同一目标 HCI 的 SSH 验真完成接管（涵盖 `manual_log_server` 补录任务）。
    """
    if task.created_by == client_id:
        return True
    active = await session.execute(
        text(
            """
            SELECT 1 FROM case_log_collect_client
            WHERE case_id = :case_id AND client_id = :client_id AND is_active = true
            LIMIT 1
            """
        ),
        {"case_id": task.case_id, "client_id": client_id},
    )
    return active.first() is not None
