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
    LOG_COLLECT_RECONCILE_STARVED_CASES,
    LOG_COLLECT_RECONCILE_TOTAL,
)
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError, InvalidRequestError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.attributes import set_committed_value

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


def is_strong_archive_bind(task: Any, archive: Mapping[str, Any]) -> bool:
    """归档是否由强事实绑定到任务（task_id / upload_id / sha256）。

    强绑定才允许改写平台已写下的 failed 终态：时间窗属于启发式，
    只能用于「在途任务首次认领归档」，不能用于翻案。
    """
    tid = str(_get(task, "task_id") or "")
    if tid and str(archive.get("task_id") or "") == tid:
        return True
    relay_uid = str(_get(task, "relay_upload_id") or "")
    if relay_uid and str(archive.get("upload_id") or "") == relay_uid:
        return True
    expected_sha = str(_get(task, "archive_sha256") or _get(task, "object_sha256") or "").strip().lower()
    return bool(expected_sha) and str(archive.get("sha256") or "").strip().lower() == expected_sha


def match_archives_to_tasks(
    tasks: Sequence[Any],
    archives: Sequence[Mapping[str, Any]],
) -> tuple[list[tuple[Any, Mapping[str, Any]]], list[Mapping[str, Any]]]:
    """将 log-server 返回的多份归档件与 HTP 任务精确对齐（纯函数，支持多任务 ↔ 多归档）。

    返回 ``(matched_pairs, unmatched_archives)``：
    - ``matched_pairs``：需要绑定并转正为已完成的 ``(task, archive)`` 列表；
    - ``unmatched_archives``：未对应任何平台任务的归档件（如 log-server Web 手动上传），待自动补录。

    匹配分两轮，强事实永远优先：
    1. 第一轮只做 ``task_id`` / ``upload_id`` / ``sha256`` 精确匹配（历史已交付、失败、
       在途任务同场竞争），避免时间窗把别人的归档抢走；
    2. 第二轮才允许时间窗弱匹配，且必须有界：归档时间不得晚于同工单「下一轮任务」
       的创建时间，否则会把后续轮次的结果算到旧任务头上。
    """
    bound_keys: set[str] = set()
    for task in tasks:
        key = str(_get(task, "archive_bind_key") or "").strip()
        if key:
            bound_keys.add(key)

    available: list[tuple[str, Mapping[str, Any]]] = []
    seen_keys: set[str] = set()
    for arch in archives:
        bkey = archive_bind_key_of(arch)
        if bkey in seen_keys:
            continue
        seen_keys.add(bkey)
        if bkey not in bound_keys:
            available.append((bkey, arch))

    def _created(task: Any) -> datetime | None:
        return _parse_iso_dt(_get(task, "created_at"))

    pending_tasks = sorted(
        [
            t
            for t in tasks
            if not is_task_ended(t) and not str(_get(t, "archive_bind_key") or "").strip()
        ],
        key=lambda t: _created(t) or datetime.min.replace(tzinfo=UTC),
    )
    # failed 也参与对账：log-server 有强绑定的归档时，failed 必须能被纠正（Q2026110600940 形态）。
    failed_tasks = sorted(
        [
            t
            for t in tasks
            if str(_get(t, "status") or "").strip().lower() == "failed"
            and not str(_get(t, "archive_bind_key") or "").strip()
        ],
        key=lambda t: _created(t) or datetime.min.replace(tzinfo=UTC),
    )
    # 历史「已完成且已交付」任务：只补齐 bind_key 占位，绝不改终态，避免被当成手工补录。
    legacy_delivered_tasks = [
        t
        for t in tasks
        if is_task_ended(t)
        and str(_get(t, "status") or "") == "completed"
        and str(_get(t, "delivery_status") or "none") == "delivered"
        and not str(_get(t, "archive_bind_key") or "").strip()
    ]

    used_keys: set[str] = set()
    matched: list[tuple[Any, Mapping[str, Any]]] = []
    matched_ids: set[int] = set()

    def _weak_upper_bound(task: Any) -> datetime:
        """弱匹配上界：不得越过同工单下一轮任务的开始时间。"""
        created = _created(task)
        later = [c for c in (_created(other) for other in tasks if other is not task) if c and created and c > created]
        if later:
            return min(later) + timedelta(seconds=ARCHIVE_CLOCK_SKEW_SECONDS)
        return datetime.now(UTC) + timedelta(seconds=ARCHIVE_CLOCK_SKEW_SECONDS)

    def _claim_for_task(task: Any, *, allow_weak: bool, weak_requires_known_source: bool) -> Mapping[str, Any] | None:
        tid = str(_get(task, "task_id") or "")
        relay_uid = str(_get(task, "relay_upload_id") or "")
        created_at = _created(task)
        expected_size = int(_get(task, "archive_size") or _get(task, "object_size") or 0)
        expected_sha = str(_get(task, "archive_sha256") or _get(task, "object_sha256") or "").lower()

        for bkey, arch in available:
            if bkey in used_keys:
                continue
            if tid and str(arch.get("task_id") or "") == tid:
                used_keys.add(bkey)
                return arch
        if relay_uid:
            for bkey, arch in available:
                if bkey in used_keys:
                    continue
                if str(arch.get("upload_id") or "") == relay_uid:
                    used_keys.add(bkey)
                    return arch
        if expected_sha:
            for bkey, arch in available:
                if bkey in used_keys:
                    continue
                if str(arch.get("sha256") or "").lower() == expected_sha:
                    used_keys.add(bkey)
                    return arch

        if not allow_weak or created_at is None:
            return None
        earliest = created_at - timedelta(seconds=ARCHIVE_CLOCK_SKEW_SECONDS)
        latest = _weak_upper_bound(task)
        candidates: list[tuple[int, float, str, Mapping[str, Any]]] = []
        for bkey, arch in available:
            if bkey in used_keys:
                continue
            source = str(arch.get("upload_source") or "").lower()
            if source == "web_manual":
                continue
            if weak_requires_known_source and source not in {"p1_ticket", "acli_direct", "p2_relay"}:
                continue
            arch_time = _parse_iso_dt(arch.get("mtime_iso") or arch.get("finished_at") or arch.get("mtime"))
            if arch_time is None or arch_time < earliest or arch_time > latest:
                continue
            arch_size = int(arch.get("size") or 0)
            # 有期望体积时必须一致：体积不符的弱匹配没有资格改写终态。
            if expected_size > 0 and arch_size != expected_size:
                continue
            size_penalty = 0 if (expected_size > 0 and arch_size == expected_size) else 1
            delta = abs((arch_time - created_at).total_seconds())
            candidates.append((size_penalty, delta, bkey, arch))
        if not candidates:
            return None
        candidates.sort(key=lambda item: (item[0], item[1]))
        _, _, best_key, best_arch = candidates[0]
        used_keys.add(best_key)
        return best_arch

    # 第一轮：强绑定，历史已交付 / 失败 / 在途同场竞争。
    for group in (legacy_delivered_tasks, failed_tasks, pending_tasks):
        for task in group:
            hit = _claim_for_task(task, allow_weak=False, weak_requires_known_source=False)
            if hit is not None:
                matched.append((task, hit))
                matched_ids.add(id(task))

    # 第二轮：时间窗补齐。历史交付与在途可宽松；failed 只接受来源明确的归档。
    for group, requires_known in (
        (legacy_delivered_tasks, False),
        (failed_tasks, True),
        (pending_tasks, False),
    ):
        for task in group:
            if id(task) in matched_ids:
                continue
            hit = _claim_for_task(task, allow_weak=True, weak_requires_known_source=requires_known)
            if hit is not None:
                matched.append((task, hit))
                matched_ids.add(id(task))

    unmatched = [arch for bkey, arch in available if bkey not in used_keys]
    return matched, unmatched


_ENDED_SESSION_STATUSES = frozenset(
    {"completed", "finished", "cancelled", "canceled", "aborted", "expired", "failed"}
)


def _is_active_upload_session(sess: Mapping[str, Any]) -> bool:
    """排除已结束/已取消的残留会话元数据，仅允许活跃上传会话刷新 S5/S6 进度。"""
    status = str(sess.get("status") or "").strip().lower()
    return status not in _ENDED_SESSION_STATUSES


def select_session_for_task(
    task: Any,
    sessions: Sequence[Mapping[str, Any]],
) -> Mapping[str, Any] | None:
    """为指定未结束任务选出最相关的活跃 log-server 会话（优先 task_id / upload_id，其次时间窗最新）。"""
    active_sessions = [s for s in sessions if _is_active_upload_session(s)]
    if not active_sessions:
        return None
    tid = str(_get(task, "task_id") or "")
    relay_uid = str(_get(task, "relay_upload_id") or "")
    created_at = _parse_iso_dt(_get(task, "created_at"))

    for sess in active_sessions:
        if tid and str(sess.get("task_id") or "") == tid:
            return sess
    if relay_uid:
        for sess in active_sessions:
            if str(sess.get("upload_id") or "") == relay_uid:
                return sess

    if created_at is None:
        return None
    earliest = created_at - timedelta(seconds=ARCHIVE_CLOCK_SKEW_SECONDS)
    candidates: list[tuple[datetime, Mapping[str, Any]]] = []
    for sess in active_sessions:
        if str(sess.get("upload_source") or "").lower() == "web_manual":
            continue
        start_dt = _parse_iso_dt(sess.get("start_time"))
        if start_dt is not None and start_dt >= earliest:
            candidates.append((start_dt, sess))
    if not candidates:
        return None
    # 同一任务可能因重试留下多个未过期会话：必须取最新一轮，否则会拿旧进度覆盖新状态。
    candidates.sort(key=lambda item: item[0], reverse=True)
    return candidates[0][1]


def _normalize_cluster_host(raw: Any) -> str | None:
    """规范化集群节点地址，过滤 all / 0.0.0.0 / 非法字符。"""
    cleaned = str(raw or "").strip().split("/")[0]
    if not cleaned or len(cleaned) > 128 or cleaned.lower() == "all" or cleaned in ("0.0.0.0", "::"):
        return None
    try:
        ipaddress.ip_address(cleaned)
        return cleaned
    except ValueError:
        if re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9.-]{0,126}", cleaned):
            return cleaned
    return None


def extract_cluster_node_ips(task: Any) -> set[str]:
    """从锚点任务提取权威目标集群节点集合（绝不因 ips=['all'] 退化为任意放行）。"""
    allowed: set[str] = set()

    def _add(val: Any) -> None:
        normalized = _normalize_cluster_host(val)
        if normalized:
            allowed.add(normalized)

    _add(_get(task, "origin_node_ip"))
    for ip in _get(task, "ips") or []:
        _add(ip)

    detail = _get(task, "detail")
    if isinstance(detail, Mapping):
        probe = detail.get("probe")
        if isinstance(probe, Mapping):
            for ip in probe.get("host_ips") or []:
                _add(ip)
        hosts = detail.get("hosts")
        if isinstance(hosts, Sequence) and not isinstance(hosts, (str, bytes)):
            for item in hosts:
                if isinstance(item, Mapping):
                    _add(item.get("ip"))
                else:
                    _add(item)

    for attr in ("spc_hosts", "script_hosts"):
        host_rows = _get(task, attr)
        if isinstance(host_rows, Sequence) and not isinstance(host_rows, (str, bytes)):
            for item in host_rows:
                if isinstance(item, Mapping):
                    _add(item.get("ip"))
                else:
                    _add(item)

    return allowed


def verify_ssh_host_for_takeover(ssh_host: str, tasks: Sequence[Any]) -> tuple[bool, str]:
    """校验接管客户端登录的 SSH 主机是否属于当前工单的目标 HCI 集群。

    规则（第一性原理 + 对抗性审查收敛）：
    - 必须提供合法的 IP 地址或主机名；
    - 若工单暂无平台采集任务（空白工单或仅 log-server 手工上传），允许直接接管；
    - 若工单存在平台采集任务：
      - 从锚点任务聚合 ``origin_node_ip``、显式 ``ips``、``detail.probe.host_ips``、
        ``detail.hosts`` 与 ``spc_hosts/script_hosts`` 作为目标集群白名单；
      - ``ips=["all"]`` 表示全集群采集，绝不等价于任意 IP 通配放行；
      - 校验失败时严禁在 403 文案中回显允许的节点 IP 列表，避免 Oracle 信息泄露。
    """
    cleaned = _normalize_cluster_host(ssh_host)
    if not cleaned:
        raw_clean = (ssh_host or "").strip()
        if not raw_clean or len(raw_clean) > 128:
            return False, "缺少有效的目标 HCI 主机地址"
        return False, f"非法的 HCI 主机地址：{raw_clean}"

    platform_tasks = [
        t for t in tasks if str(_get(t, "task_source") or "platform") != "manual_log_server"
    ]
    if not platform_tasks:
        return True, "ok"

    # 优先以当前未结束任务为目标锚点，其次取最近一条平台任务
    anchor = next((t for t in platform_tasks if not is_task_ended(t)), platform_tasks[0])
    allowed = extract_cluster_node_ips(anchor)
    if not allowed:
        return True, "ok"
    if cleaned in allowed:
        return True, "ok"
    return (
        False,
        "当前 SSH 登录的 HCI 节点不属于该工单目标集群，请登录原采集集群节点后重试",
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

    async def verify_bridge_ssh_evidence(
        self,
        case_id: str,
        client_id: str,
        ssh_host: str,
        tasks: Sequence[Any],
        *,
        probe_host_ips: Sequence[str] | None = None,
        acli_version: str | None = None,
    ) -> tuple[bool, str]:
        """跨客户端接管时，交叉核验服务端桥接留痕或集群探测指纹（不盲信自报布尔值）。

        判定顺序：
        1. 工单暂无平台任务（空白或纯手工归档）→ 放行；
        2. ``bridge_execution_logs`` 近期（30 分钟内）存在该工单对目标 ``ssh_host`` 的
           真实连接/探测事件（且归属当前 client_id 或兼容旧桥未填 user_id）→ 放行；
        3. 若桥日志尚在异步上报窗口，允许用实时探测的集群成员 IP 集合或 ``acli_version``
           与锚点任务快照交叉比对兜底；
        4. 均未命中则拒绝，阻断无 SSH 会话的裸请求猜测内网 IP 强行接管。
        """
        platform_tasks = [
            t for t in tasks if str(_get(t, "task_source") or "platform") != "manual_log_server"
        ]
        if not platform_tasks:
            return True, "no_platform_task"

        normalized_host = _normalize_cluster_host(ssh_host)
        if not normalized_host:
            return False, "缺少有效的目标 HCI 主机地址"

        # 路径 1：查 bridge_execution_logs（命中 idx_bridge_execution_logs_case_time 索引）
        try:
            row = (
                await self.session.execute(
                    text(
                        """
                        SELECT 1
                        FROM bridge_execution_logs
                        WHERE case_id = :case_id
                          AND node_ip = :node_ip
                          AND event IN ('ssh.connected', 'log_collect.probe', 'log_collect.progress')
                          AND (user_id = :client_id OR user_id IS NULL)
                          AND created_at >= now() - interval '30 minutes'
                        ORDER BY created_at DESC
                        LIMIT 1
                        """
                    ),
                    {
                        "case_id": case_id,
                        "node_ip": normalized_host,
                        "client_id": client_id,
                    },
                )
            ).first()
            if row is not None:
                return True, "bridge_log_verified"
        except Exception:  # noqa: BLE001 - 桥日志表异常时降级到指纹比对，避免静默 500
            logger.warning(
                "log_collect.takeover_bridge_log_query_failed case_id=%s node=%s",
                case_id,
                normalized_host,
                exc_info=True,
            )

        # 路径 2：实时探测指纹交叉核验（应对刚连上 SSH 异步桥日志尚未落库的窗口）
        anchor = next((t for t in platform_tasks if not is_task_ended(t)), platform_tasks[0])
        allowed_ips = extract_cluster_node_ips(anchor)
        incoming_ips = {
            h for h in (_normalize_cluster_host(ip) for ip in (probe_host_ips or [])) if h
        }
        if incoming_ips and allowed_ips:
            overlap = incoming_ips & allowed_ips
            min_required = 2 if len(allowed_ips) >= 2 else 1
            if normalized_host in overlap and len(overlap) >= min_required:
                return True, "probe_hosts_verified"

        anchor_detail = _get(anchor, "detail")
        anchor_probe = anchor_detail.get("probe") if isinstance(anchor_detail, Mapping) else None
        anchor_acli = str(
            _get(anchor, "acli_version")
            or (anchor_probe.get("acli_version") if isinstance(anchor_probe, Mapping) else "")
            or ""
        ).strip()
        incoming_acli = str(acli_version or "").strip()
        if anchor_acli and incoming_acli and incoming_acli == anchor_acli:
            return True, "probe_acli_verified"

        return (
            False,
            "未检测到当前客户端连接目标 HCI 节点的有效 SSH/探测记录，请先在终端完成连接后再接管",
        )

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
        # 首次登记时表里没有行，FOR UPDATE 锁不住任何东西；按工单号取事务级 advisory lock，
        # 保证两个并发首登不会同时插入 is_active=true（部分唯一索引会直接抛 500）。
        await self.session.execute(
            text("SELECT pg_advisory_xact_lock(hashtext(:lock_key))"),
            {"lock_key": f"log_collect_case:{case_id}"},
        )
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
            if (
                current_active is not None
                and current_active["client_id"] == client_id
                and reason != "ssh_verified_takeover"
            ):
                next_epoch = max(1, int(current_active["client_epoch"]))
            else:
                # 跨客户端接管或同客户端显式重接管都必须推进 epoch，令旧代际 v2 票据立即失效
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
        # 未知来源绝不伪造成 web_manual，展示层按 upload_source 区分「手动上传」与「来源未知」
        upload_source = str(archive.get("upload_source") or "unknown").strip().lower() or "unknown"

        detail_doc = {
            "manual_archive": True,
            "upload_source": upload_source,
            "stored_name": stored_name,
            # 手工归档没有经过平台下发：采集时间范围、目标节点、模块都不可知。
            # 表列是 NOT NULL，只能落占位值，但必须在 detail 里明说「这是未知」，
            # 否则统计与筛选会把 0.0.0.0 / 空模块当成真实采集参数。
            "collection_window_unknown": True,
            "origin_node_ip_unknown": True,
            "targets_unknown": True,
            "params_note": "手工上传归档未经过平台下发，采集时间范围/目标节点/模块不可知，不做猜测",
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
        try:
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
                        :case_id, CAST('0.0.0.0' AS inet), ARRAY[]::text[], :arch_date, :arch_date, ARRAY[]::text[],
                        'completed', 100, 'none',
                        :archive_path, :archive_size, :archive_sha256,
                        'none', 'delivered', :finished_at,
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
        except IntegrityError:
            logger.info(
                "log_collect.manual_archive_backfill_conflict case_id=%s bind_key=%s trace_id=%s",
                case_id,
                bind_key,
                trace_id,
            )
            await self.session.rollback()
            return False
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
        # 同一工单的对账必须串行：入口快检与 30s 周期对账可能同时认领同一份归档，
        # 没有临界区时会撞 uq_log_collect_task_case_archive_bind_key 并整笔回滚。
        await self.session.execute(
            text("SELECT pg_advisory_xact_lock(hashtext(:lock_key))"),
            {"lock_key": f"log_collect_case:{case_id}"},
        )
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
        # detail 补丁延后到 flush 之后再落库：先让本轮的列变更（状态/进度等）写完，
        # 再对 detail 做 jsonb 合并，两者互不覆盖。
        detail_merges: list[tuple[Any, dict[str, Any]]] = []

        for task, arch in matched_pairs:
            bind_key = archive_bind_key_of(arch)
            arch_size = int(arch.get("size") or 0) or None
            arch_sha = str(arch.get("sha256") or "").strip().lower() or None
            arch_time = _parse_iso_dt(arch.get("mtime_iso") or arch.get("finished_at") or arch.get("mtime")) or checked_at
            stored_name = str(arch.get("stored_name") or f"{case_id}.zip")
            source = str(arch.get("upload_source") or "").strip().lower()
            strong = is_strong_archive_bind(task, arch)
            status_now = str(_get(task, "status") or "").strip().lower()

            if is_task_ended(task) and status_now != "failed":
                # 历史已交付任务只补齐 archive_bind_key（防重复回填），绝不改动既有终态
                task.archive_bind_key = bind_key
                if arch_sha and not task.archive_sha256:
                    task.archive_sha256 = arch_sha
                bound_legacy_ids.append(str(task.task_id))
                continue

            # failed 任务只有在强绑定（或来源明确 + 体积一致的弱匹配）时才会走到这里：
            # log-server 有归档而平台写 failed，说明失败结论是错的，必须纠正而不是另建一条任务。
            #
            # detail 只写本路径负责的键，且必须由数据库做 jsonb 合并：
            # 这里读到的是会话内快照，可能早于证据线程刚落库的 artifact_*；
            # 整块覆盖会把「内容核验 ok」冲掉，已交付工单随即退回「有疑点」
            # （2026-11-30 Q2026113001619：13:00:16 落 ok，13:00:18 被抹）。
            detail_patch: dict[str, Any] = {}
            if status_now == "failed":
                detail_patch["recovered_from_failed"] = {
                    "recovered_at": checked_at.isoformat(),
                    "error_code": str(_get(task, "error_code") or ""),
                    "error_message": str(_get(task, "error_message") or "")[:500],
                    "bind_strength": "strong" if strong else "weak",
                }
                task.error_code = None
                task.error_message = None
                logger.info(
                    "log_collect.reconcile_failed_recovered case_id=%s task_id=%s bind_key=%s strong=%s trigger=%s trace_id=%s",
                    case_id,
                    task.task_id,
                    bind_key,
                    strong,
                    trigger,
                    tid,
                )
            detail_patch["p1_archive_check"] = {
                "verified": True,
                "reason": "matched_log_server_archive",
                "filename": f"{case_id}.zip",
                "stored_name": stored_name,
                "archived_size": arch_size,
                "sha256": arch_sha,
                "upload_source": source or "unknown",
                "bind_strength": "strong" if strong else "weak",
                "checked_at": checked_at.isoformat(),
                "source": f"reconcile_{trigger}",
            }
            detail_patch["log_server_reconciled_at"] = checked_at.isoformat()
            task.status = "completed"
            task.progress = 100
            task.current_stage = "S6"
            task.delivery_status = "delivered"
            # 传输方式只在缺失时按归档来源补；relay_status 只对 P2 记 success，
            # 否则 P1 直传会被统计口径误算成中继成功。
            if not str(_get(task, "upload_mode") or "").strip() or str(_get(task, "upload_mode")) == "none":
                if source in {"p1_ticket", "acli_direct"}:
                    task.upload_mode = "acli_direct"
                elif source == "p2_relay":
                    task.upload_mode = "bridge_relay"
            if str(_get(task, "upload_mode") or "") == "bridge_relay" or source == "p2_relay":
                task.relay_status = "success"
            else:
                task.relay_status = "none"
            task.delivery_finished_at = task.delivery_finished_at or arch_time
            task.finished_at = task.finished_at or arch_time
            task.archive_bind_key = bind_key
            # 体积不是「按节点路径 stat」得来的，而是 log-server 归档件自身的扫描结果，
            # 且同一轮已写入 archive_bind_key（强绑定还写 sha256）；
            # 因此不属于 log_collect_service._is_size_only_backfill 拦截的「同路径串味」场景。
            if arch_size and not task.archive_size:
                task.archive_size = arch_size
            if arch_sha:
                task.archive_sha256 = arch_sha
                # 只有强绑定才敢把完整性标成 verified；时间窗弱匹配只说明“包在”，不证明“是这份包”。
                if strong:
                    task.integrity_state = "verified"
            detail_merges.append((task, detail_patch))
            promoted_ids.append(str(task.task_id))
            logger.info(
                "log_collect.reconcile_promoted case_id=%s task_id=%s stored_name=%s bind_key=%s strong=%s from_failed=%s trigger=%s trace_id=%s",
                case_id,
                task.task_id,
                stored_name,
                bind_key,
                strong,
                status_now == "failed",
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
            # 同上：只合并本路径负责的键，避免把并发写入的 artifact_* 抹掉。
            detail_patch = {
                "log_server_session": {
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
            detail_merges.append((task, detail_patch))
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

        try:
            await self.session.flush()
        except IntegrityError:
            # 极端并发下若出现 archive_bind_key 唯一索引冲突，按幂等回滚而非 500
            logger.warning(
                "log_collect.apply_snapshot_integrity_conflict case_id=%s trigger=%s trace_id=%s",
                case_id,
                trigger,
                tid,
            )
            await self.session.rollback()
            return {
                "promoted_task_ids": [],
                "bound_legacy_task_ids": [],
                "session_updated_task_ids": [],
                "backfilled_count": 0,
                "needs_node_probe": needs_node_probe,
            }
        await self._merge_task_details(detail_merges)
        return {
            "promoted_task_ids": promoted_ids,
            "bound_legacy_task_ids": bound_legacy_ids,
            "session_updated_task_ids": session_updated_ids,
            "backfilled_count": backfilled_count,
            "needs_node_probe": needs_node_probe,
        }

    async def _merge_task_details(self, merges: Sequence[tuple[Any, dict[str, Any]]]) -> None:
        """把 detail 补丁按 jsonb ``||`` 原子合并进任务行，绝不整块覆盖。

        第一性原理：detail 是多个写入方共享的证据容器（对账、内容核验、运行时
        状态、审计各自只拥有自己的键）。任何一方"先读整块、再写整块"都会覆盖
        并发写入的键——读到的快照可能早于对方提交，写回即抹除。合并在数据库侧
        完成，任何时刻都只是"并上我负责的几个键"，与并发写入天然兼容。

        合并后同步内存视图且不标脏：同一请求内后续读取能立即看到新键，
        而 flush/commit 也不会把整块 detail 再重写一遍。
        """
        for task, patch in merges:
            if not patch:
                continue
            await self.session.execute(
                text(
                    """
                    UPDATE log_collect_task
                    SET detail = COALESCE(detail, '{}'::jsonb) || CAST(:patch AS jsonb),
                        -- 用 clock_timestamp 而非 CURRENT_TIMESTAMP：后者是事务开始时间，
                        -- 批量对账一页可能跨几十秒，会把 updated_at 写回更早的时刻。
                        updated_at = clock_timestamp()
                    WHERE task_id = :task_id
                    """
                ),
                {
                    "task_id": str(_get(task, "task_id")),
                    "patch": json.dumps(patch, ensure_ascii=False),
                },
            )
            merged = {**dict(_get(task, "detail") or {}), **patch}
            try:
                set_committed_value(task, "detail", merged)
            except (AttributeError, InvalidRequestError):
                # 单测里的轻量任务对象没有 ORM 仪表化状态，退回普通赋值。
                task.detail = merged  # type: ignore[attr-defined]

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
        allow_client_upsert: bool = True,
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
            # 发起外部 HTTP 前先结束只读事务，避免 10s 网络等待期间连接长期处于 idle in transaction
            await self.session.commit()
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
            if allow_client_upsert and ssh_verified and ssh_host:
                host_ok, _ = verify_ssh_host_for_takeover(ssh_host, tasks)
                if host_ok:
                    # 入口快检绝不静默抢占已有的 active_client：make_active=False 仅在尚无活跃端时自动首绑，
                    # 已有其他客户端在线时必须由用户显式点击 POST /takeover 才允许切换控制权。
                    active_client, clients, _ = await self.upsert_client(
                        validated_case_id,
                        client_id,
                        make_active=False,
                        ssh_host=ssh_host,
                        ssh_port=ssh_port,
                        ssh_user=ssh_user,
                        bridge_version=bridge_version,
                        user_agent=user_agent,
                        client_ip=client_ip,
                        reason="initial_bind",
                        trace_id=tid,
                    )
                else:
                    active_client, clients = await self.list_case_clients(validated_case_id)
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
        """批量查询所有非结束工单在 log-server 上的归档与上传进度并刷新 HTP 数据库。

        多副本部署时，每 30 秒只允许一个实例真正扫描：日志服务器批量接口与数据库写入
        都不便宜，重复扫描还会让同一份归档被两个事务同时认领。会话级 advisory lock
        在连接断开时自动释放，不需要额外的租约表。
        """
        if not settings.LOG_COLLECT_RELAY_URL:
            return {"cases_checked": 0, "promoted": 0, "backfilled": 0, "sessions_updated": 0}
        lock_key = "log_collect_reconcile_loop"
        acquired = (
            await self.session.execute(
                text("SELECT pg_try_advisory_lock(hashtext(:lock_key))"),
                {"lock_key": lock_key},
            )
        ).scalar()
        if not acquired:
            logger.info("log_collect.periodic_reconcile_skipped reason=peer_holds_lock")
            return {"cases_checked": 0, "promoted": 0, "backfilled": 0, "sessions_updated": 0}
        try:
            return await self._reconcile_running_cases_locked(
                batch_size=batch_size,
                lookback_days=lookback_days,
                timeout_seconds=timeout_seconds,
            )
        finally:
            await self.session.execute(
                text("SELECT pg_advisory_unlock(hashtext(:lock_key))"),
                {"lock_key": lock_key},
            )

    async def _reconcile_running_cases_locked(
        self,
        *,
        batch_size: int | None = None,
        lookback_days: int | None = None,
        timeout_seconds: float = 15.0,
        max_pages: int = 4,
    ) -> dict[str, int]:
        limit = max(1, min(50, int(batch_size or settings.LOG_COLLECT_RECONCILE_BATCH_SIZE)))
        pages = max(1, min(10, int(max_pages)))
        scan_cap = limit * pages
        days = max(1, int(lookback_days or settings.LOG_COLLECT_RECONCILE_LOOKBACK_DAYS))
        tid = f"reconcile-{uuid4().hex[:12]}"

        # 多取 1 条或聚合总待扫工单数，精确统计本轮未能覆盖的积压工单数 starved_cases
        rows = await self.session.execute(
            text(
                """
                WITH candidates AS (
                    SELECT case_id, MIN(updated_at) AS oldest_updated_at
                    FROM log_collect_task
                    WHERE created_at >= NOW() - (:days * INTERVAL '1 day')
                      AND (
                          status NOT IN ('completed', 'failed', 'cancelled')
                          OR (status = 'completed' AND delivery_status <> 'delivered')
                          -- failed 也需要有限窗口回查：平台写 failed 但 log-server 已归档时，
                          -- 只有强绑定才能翻案（Q2026110600940 的形态），不能永久停在错误终态。
                          OR (status = 'failed' AND updated_at >= NOW() - INTERVAL '1 day')
                      )
                    GROUP BY case_id
                )
                SELECT case_id, COUNT(*) OVER () AS total_candidates
                FROM candidates
                ORDER BY oldest_updated_at ASC
                LIMIT :scan_cap
                """
            ),
            {"days": days, "scan_cap": scan_cap},
        )
        raw_rows = rows.all()
        # 结束只读查询事务，避免后续 log-server 批量 HTTP 请求期间长期占用 idle in transaction
        await self.session.commit()

        total_candidates = int(raw_rows[0][1]) if raw_rows and len(raw_rows[0]) > 1 else len(raw_rows)
        case_ids = [str(r[0]) for r in raw_rows if CASE_ID_RE.fullmatch(str(r[0] or ""))]
        starved_cases = max(0, total_candidates - len(case_ids))
        LOG_COLLECT_RECONCILE_STARVED_CASES.set(starved_cases)
        if starved_cases > 0:
            logger.warning(
                "log_collect.periodic_reconcile_starved total=%s scanned=%s starved=%s trace_id=%s",
                total_candidates,
                len(case_ids),
                starved_cases,
                tid,
            )
        if not case_ids:
            return {
                "cases_checked": 0,
                "promoted": 0,
                "backfilled": 0,
                "sessions_updated": 0,
                "starved_cases": 0,
            }

        promoted = 0
        backfilled = 0
        sessions_updated = 0
        checked_total = 0

        # 按 batch_size（<=50）分页调用 log-server，每页先事务外 HTTP、再开短事务落库提交
        for offset in range(0, len(case_ids), limit):
            page_ids = case_ids[offset : offset + limit]
            snapshots: dict[str, dict[str, Any]] = {}
            try:
                async with httpx.AsyncClient(timeout=httpx.Timeout(timeout_seconds, connect=5.0)) as http:
                    state, batch_data = await self.relay_client.batch_case_status(
                        http, page_ids, trace_id=tid
                    )
                    if state == "ok" and isinstance(batch_data, dict):
                        raw_items = batch_data.get("items") or {}
                        if isinstance(raw_items, dict):
                            snapshots = {
                                cid: item for cid, item in raw_items.items() if isinstance(item, dict)
                            }
                    elif state == "unsupported":
                        LOG_COLLECT_RECONCILE_TOTAL.labels(trigger="periodic", outcome="unsupported").inc()
                        return {
                            "cases_checked": checked_total,
                            "promoted": promoted,
                            "backfilled": backfilled,
                            "sessions_updated": sessions_updated,
                            "starved_cases": starved_cases,
                        }
            except httpx.HTTPError as exc:
                LOG_COLLECT_RECONCILE_TOTAL.labels(trigger="periodic", outcome="degraded").inc()
                logger.warning("log_collect.periodic_reconcile_failed trace_id=%s error=%s", tid, exc)
                break

            checked_total += len(snapshots)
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
            await self.session.commit()

        outcome = "archived" if (promoted > 0 or backfilled > 0) else "running"
        LOG_COLLECT_RECONCILE_TOTAL.labels(trigger="periodic", outcome=outcome).inc()
        if promoted or backfilled or sessions_updated:
            logger.info(
                "log_collect.periodic_reconcile_done cases=%s promoted=%s backfilled=%s sessions=%s starved=%s trace_id=%s",
                checked_total,
                promoted,
                backfilled,
                sessions_updated,
                starved_cases,
                tid,
            )
        return {
            "cases_checked": checked_total,
            "promoted": promoted,
            "backfilled": backfilled,
            "sessions_updated": sessions_updated,
            "starved_cases": starved_cases,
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
