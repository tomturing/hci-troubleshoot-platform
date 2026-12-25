"""日志收集任务 API。

鉴权与 BOLA 防护与 environment 路由一致：网关签名身份 + 工单归属校验，
不存在/非归属统一 404，避免泄露资源存在性。
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
from collections.abc import Mapping
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Any
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from shared.database.postgres import DatabaseManager
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from ..config import settings
from ..domain.hci_version import (
    MIN_SUPPORTED_HCI_VERSION,
    evaluate_hci_version,
)
from ..domain.log_collect_archive import (
    build_p1_upload_check,
    classify_upload_state,
    judge_archive,
)
from ..domain.log_collect_capability import (
    capability_rejection_message,
    supported_modules_from_probe,
    unsupported_modules,
)
from ..repositories.environment_repo import EnvironmentRepository
from ..repositories.log_collect_repo import LogCollectTaskRepository
from ..schemas.log_collect import (
    DeliverRequest,
    DeliverResponse,
    LogCollectTaskCreate,
    LogCollectTaskListResponse,
    LogCollectTaskPatch,
    LogCollectTaskResponse,
    P1ArchiveVerifyRequest,
    P1ArchiveVerifyResponse,
    P1DeliveryAttestRequest,
    UploadCompleteRequest,
    UploadCompleteResponse,
    UploadInitRequest,
    UploadInitResponse,
    UploadPartResponse,
    UploadStatusResponse,
)
from ..schemas.log_collect_display import build_display_payload
from ..schemas.log_collect_errors import build_problem
from ..security.auth import (
    get_client_id,
    require_case_data_access,
    verify_case_exists,
)
from ..services.environment_service import EnvironmentService
from ..services.log_collect_custom_scenario_service import (
    CustomScenarioNotFoundError,
    LogCollectCustomScenarioService,
    expand_scenario_paths,
    serialize_config,
    serialize_spc,
)
from ..services.log_collect_date_placeholders import validate_item_placeholders
from ..services.log_collect_default_scenario_service import LogCollectDefaultScenarioService
from ..services.log_collect_evidence_service import (
    LogCollectEvidenceTicket,
    persist_artifact_manifest,
)
from ..services.log_collect_node_path import expected_node_archive_path
from ..services.log_collect_reconcile_service import (
    LogCollectReconcileService,
    authorize_task_access,
)
from ..services.log_collect_relay_service import (
    LogCollectRelayService,
    SangforRelayClient,
    begin_drain,
    drain_requested,
)
from ..services.log_collect_script_service import LogCollectScriptService, ScriptError
from ..services.log_collect_service import (
    InvalidTransitionError,
    LogCollectService,
    TaskConflictError,
    TaskNotFoundError,
)
from ..services.log_collect_storage import (
    LocalLogCollectStorage,
    LogCollectStorageUnavailableError,
)
from ..services.log_collect_upload_service import (
    LogCollectUploadError,
    LogCollectUploadService,
    UploadSessionNotFoundError,
)
from ..services.operation_audit import write_operation_audit
from ..services.p1_ticket import P1TicketError, P1TicketService, archive_filename_for

logger = logging.getLogger(__name__)


def _problem(code: str, detail: str, **extra) -> HTTPException:
    """把业务异常转成 RFC 7807 子集（status 由错误码目录决定）。

    ``extra`` 用于 409 这类需要携带结构化上下文（active_task）的场景。
    """
    problem = build_problem(code, detail)
    problem.update(extra)
    return HTTPException(status_code=int(problem["status"]), detail=problem)


def _active_task_summary(task, client_id: str) -> dict | None:
    """409 附带的活跃任务摘要（跨客户端脱敏）。

    只暴露"有任务、进行到哪、是不是本人"，不暴露 origin_node_ip / ips /
    archive_path：这些是采集目标与制品位置，跨客户端可见会构成信息泄露。
    """
    if task is None:
        return None
    return {
        "task_id": str(task.task_id),
        "status": task.status,
        "progress": task.progress,
        "created_by_me": task.created_by == client_id,
        "created_at": task.created_at.isoformat() if task.created_at else None,
    }


router = APIRouter(prefix="/api/log-collect/tasks", tags=["log-collect"])

database_manager: DatabaseManager | None = None
upload_storage: LocalLogCollectStorage | None = None


def set_database_manager(db_manager: DatabaseManager) -> None:
    """设置数据库管理器（由 main.py 调用）。"""
    global database_manager
    database_manager = db_manager


def get_upload_storage() -> LocalLogCollectStorage:
    global upload_storage
    if upload_storage is None:
        try:
            upload_storage = LocalLogCollectStorage(settings.LOG_COLLECT_STORAGE_ROOT)
        except LogCollectStorageUnavailableError as exc:
            # 存储不可用是平台侧环境事实。不捕获的话它会冒泡成裸 500
            # （现场只看到 "Request failed with status code 500"），
            # 这里转成 LC-PLATFORM-007，详情里带目录/用户/原因。
            raise _problem("LC-PLATFORM-007", str(exc)) from exc
    return upload_storage


async def get_log_collect_service() -> LogCollectService:
    if not database_manager:
        raise _problem("LC-PLATFORM-006", "Database not initialized")
    async for session in database_manager.get_session():
        yield LogCollectService(LogCollectTaskRepository(session))


async def get_upload_service(
    service: LogCollectService = Depends(get_log_collect_service),
) -> LogCollectUploadService:
    return LogCollectUploadService(service.repository, get_upload_storage())


def _upload_problem(exc: LogCollectUploadError) -> HTTPException:
    """上传类异常沿用 RFC 7807 结构，但以异常自身的 HTTP 状态为准。"""
    problem = build_problem(exc.code, str(exc))
    problem["status"] = exc.status
    return HTTPException(status_code=exc.status, detail=problem)


def _build_relay_service() -> LogCollectRelayService:
    """代传服务依赖：长任务自行开 session，因此注入 session 工厂而不是单个 session。"""
    if not database_manager:
        raise _problem("LC-PLATFORM-006", "Database not initialized")
    if not settings.LOG_COLLECT_RELAY_ENABLED:
        raise _problem("LC-TRANSFER-003", "日志服务器代传功能已禁用")
    return LogCollectRelayService(
        database_manager.async_session_factory,
        get_upload_storage(),
        SangforRelayClient(
            settings.LOG_COLLECT_RELAY_URL,
            token=settings.LOG_COLLECT_RELAY_TOKEN,
        ),
        # P2 上传现签 per-task 票据，写口不再依赖 5888 首页的全局 token。
        ticket_service=get_p1_ticket_service(),
    )


async def get_relay_service() -> LogCollectRelayService:
    return _build_relay_service()


def get_p1_ticket_service() -> P1TicketService:
    """P1 直传票据服务。

    刻意不做进程级缓存：构造只是两次字符串处理的开销，而缓存会让"配置改了
    但进程不重启"变成一类难以复现的现场问题（密钥轮换时必须立刻生效）。
    """
    return P1TicketService(
        settings.LOG_COLLECT_P1_TICKET_SECRET,
        ttl_seconds=settings.LOG_COLLECT_P1_TICKET_TTL_HOURS * 3600,
    )


# task → task_id：优雅退出时必须知道该把哪些「在飞」代传交还给下一个实例。
_running_relays: dict[asyncio.Task, UUID] = {}


def _on_relay_done(task: asyncio.Task) -> None:
    """后台任务必须取走异常，否则 Python 只打印 'never retrieved' 且无业务上下文。"""
    _running_relays.pop(task, None)
    if task.cancelled():
        return
    exc = task.exception()
    if exc is not None:
        logger.error("日志包代传失败 task=%s error=%s", task.get_name(), exc)


# 代传并发闸门（进程级单例）。
#
# 为什么必须挂在模块级而不是服务实例上：`get_relay_service()` 每个请求都新建一个
# LogCollectRelayService，挂在实例上的信号量等于每个请求各拿一把锁，闸门直接失效。
_relay_gate: asyncio.Semaphore | None = None


def _relay_concurrency() -> int:
    return max(1, int(settings.LOG_COLLECT_RELAY_MAX_CONCURRENCY))


def _relay_semaphore() -> asyncio.Semaphore:
    global _relay_gate
    if _relay_gate is None:
        _relay_gate = asyncio.Semaphore(_relay_concurrency())
    return _relay_gate


async def _run_relay_gated(
    relay_service: LogCollectRelayService,
    task_id: UUID,
    *,
    queue_timeout: float | None = None,
) -> None:
    """在并发闸门内执行代传，排队超时则交还租约。

    为什么要给排队设上限而不是一直等：`trigger()` 已经把任务标成 running，而
    running 只靠心跳协程续租；排队中的协程还没跑起来、自然没有心跳，等超过
    `stale_after/2` 就会被别的实例判成「执行者已死」并抢占，同一个包变成两个
    进程同时上传。交还成 pending 交给下一轮 reconcile 接管，是唯一不会双重
    执行的出口（代价是延后最多一个 reconcile 周期）。
    """
    semaphore = _relay_semaphore()
    # 默认取租约的一半；显式入参只为让单测把 5 秒压到毫秒级，生产调用一律走默认。
    if queue_timeout is None:
        queue_timeout = max(5.0, float(settings.LOG_COLLECT_RELAY_STALE_SECONDS) / 2)
    try:
        await asyncio.wait_for(semaphore.acquire(), timeout=queue_timeout)
    except TimeoutError:
        logger.warning(
            "日志包代传排队超时，交还租约等待下一轮接管 task=%s concurrency=%s",
            task_id,
            _relay_concurrency(),
        )
        await relay_service.release([task_id])
        return
    try:
        # 排队期间进程可能已经进入退出流程：此时再跑只会被 drain 立刻打断，
        # 不如直接交还，让下一个实例从零排队开始。
        if drain_requested():
            await relay_service.release([task_id])
            return
        await relay_service.run(task_id)
    finally:
        semaphore.release()


def _spawn_relay(relay_service: LogCollectRelayService, task_id: UUID) -> None:
    background = asyncio.create_task(_run_relay_gated(relay_service, task_id))
    _running_relays[background] = task_id
    background.add_done_callback(_on_relay_done)


async def reconcile_relays_once() -> int:
    """接管一轮，返回本轮真正拉起的任务数。

    抽成单轮是为了让「启动接管」与「周期接管」共用同一判据，
    测试也能只跑一轮而不必等真实 sleep。
    """
    if database_manager is None or not settings.LOG_COLLECT_RELAY_ENABLED:
        return 0
    if drain_requested():
        # 进程正在退出：不再抢新任务，未完成的留给下一个实例。
        return 0
    try:
        relay_service = _build_relay_service()
        # 先订正存量终态再抢占：已交付却仍标 running 的历史任务，光靠
        # claim_stale 排除是不会被拉起，但状态会永久错着，界面继续转圈。
        settled = await relay_service.settle_delivered_relays()
        if settled:
            logger.info("日志包代传终态订正 count=%s", settled)
        task_ids = await relay_service.claim_stale()
        for task_id in task_ids:
            _spawn_relay(relay_service, task_id)
        if task_ids:
            logger.info("日志包代传接管 count=%s tasks=%s", len(task_ids), task_ids)
        return len(task_ids)
    except Exception:  # noqa: BLE001 - 接管失败不能阻断服务
        logger.exception("日志包代传接管失败")
        return 0


async def reconcile_relays_on_startup() -> None:
    """启动即接管：上一个进程（发布/重启/OOM）留下的代传不会自己跑完。

    两类都要收：租约过期仍标 running 的（进程被 SIGKILL），以及优雅退出时
    交还成 pending 的。没这一步，「发布」就是代传状态永久卡 running 的触发器。
    """
    await reconcile_relays_once()


_LOG_SERVER_MANIFEST_SOURCE = "log_server"
# 内容清单的重试节奏：先密后疏，最多 5 次；5888 升级/网络恢复后由下一轮自动接上。
_MANIFEST_RETRY_BACKOFF_SECONDS = (60, 300, 900, 1800, 3600)
# 旧版 5888 没有 /archive_manifest：不判坏包、不频繁打点，6 小时后再看。
_MANIFEST_UNSUPPORTED_RECHECK_SECONDS = 6 * 3600
_IPV4_RE = re.compile(r"^[0-9]{1,3}(?:\.[0-9]{1,3}){3}$")


def _manifest_expected_hosts(row: dict) -> list[str]:
    """取创建时确定的目标节点集合，用于和 sp_<ip>.tgz 对账。

    ``all`` 表示集合由节点侧决定，平台不猜：返回空集合即跳过对账，
    否则会把"目标未知"误报成"缺台"。
    """
    detail = row.get("detail") if isinstance(row.get("detail"), dict) else {}
    snapshot = detail.get("artifact_manifest")
    stored = snapshot.get("expected_hosts") if isinstance(snapshot, dict) else None
    if isinstance(stored, list) and stored:
        return [str(item).strip() for item in stored if str(item).strip()]
    ips = [str(item).strip() for item in (row.get("ips") or []) if str(item).strip()]
    if ips and all(_IPV4_RE.fullmatch(ip) for ip in ips):
        return ips
    return []


async def _mark_manifest_probe(
    task_id: Any,
    state: str,
    *,
    attempts: int = 0,
    next_after: int | None = None,
    reason: str = "",
) -> None:
    """把内容探测的重试状态原子合并进 detail。

    只做 ``|| jsonb_build_object``：detail 是共享证据容器，读-改-写会覆盖
    并发到达的 artifact_* 键（Q2026113000190 等 3 单就是这样丢的）。
    """
    if state == "retry" and attempts >= len(_MANIFEST_RETRY_BACKOFF_SECONDS):
        state, next_after = "gave_up", None
    now = datetime.now(UTC)
    probe: dict[str, Any] = {"state": state, "attempts": attempts, "at": now.isoformat()}
    if next_after is not None:
        probe["next_at"] = (now + timedelta(seconds=next_after)).isoformat()
    if reason:
        probe["reason"] = reason
    async for session in database_manager.get_session():
        await session.execute(
            text(
                """
                UPDATE log_collect_task
                SET detail = COALESCE(detail, '{}'::jsonb)
                             || jsonb_build_object('manifest_probe', CAST(:probe AS jsonb)),
                    updated_at = CURRENT_TIMESTAMP
                WHERE task_id = :task_id
                """
            ),
            {"task_id": str(task_id), "probe": json.dumps(probe, ensure_ascii=False)},
        )
        await session.commit()
        break


async def record_log_server_manifest(
    client: Any,
    http: httpx.AsyncClient,
    *,
    task_id: Any,
    case_id: str,
    stored_name: str,
    expected_size: int | None,
    expected_hosts: list[str],
    trace_id: str = "",
    attempts: int = 0,
    ticket: str = "",
    size_mode: str = "exact",
    not_after: datetime | None = None,
) -> str:
    """从 5888 归档件读取内容事实并落库，返回探测状态。

    时序问题（本函数存在的理由）：P1 直传成功后 acli 会立刻自删节点包，bridge
    再去读只能得到 ``No such file or directory``；把结论建立在那个临时文件上，
    正常交付必然被判成"包内容无法读取"。归档件是同一份字节的持久副本，因此
    内容事实改由这里产生。

    绑定规则：``stored_name`` 给出时只接受完全一致的那一份；体积给出时必须相等；
    5888 回传了 ``task_id`` 时必须与本任务一致。宁可留"未核验"，也不能拿同工单
    其它批次的包给这次任务背书。

    ``not_after`` 只在"没有体积可钉"时才作为代际上界拦人（归档 mtime 明显晚于
    交付时间 → 可能读到后续批次）。体积已精确匹配时它只落一条审计标记，因为
    归档被搬移/复制同样会让 mtime 变新，而体积分毫不差。
    """
    filename = archive_filename_for(case_id)
    try:
        if not stored_name and expected_size is None:
            # 交付时既没留下文件名、也没留下体积：只能按规范名兜底（最新一份）。
            archive = await client.archive_status(http, filename, ticket=ticket)
            if not archive.get("found"):
                await _mark_manifest_probe(
                    task_id, "retry", attempts=attempts + 1,
                    next_after=_MANIFEST_RETRY_BACKOFF_SECONDS[
                        min(attempts, len(_MANIFEST_RETRY_BACKOFF_SECONDS) - 1)
                    ],
                    reason="archive_missing",
                )
                return "missing"
            stored_name = str(archive.get("stored_name") or "")
            if expected_size is None:
                expected_size = archive.get("size")
        state, data = await client.archive_manifest(
            http, filename,
            stored_name=stored_name,
            size=expected_size,
            size_mode=size_mode,
            ticket=ticket,
        )
    except httpx.HTTPError as exc:
        await _mark_manifest_probe(
            task_id, "retry", attempts=attempts + 1,
            next_after=_MANIFEST_RETRY_BACKOFF_SECONDS[
                min(attempts, len(_MANIFEST_RETRY_BACKOFF_SECONDS) - 1)
            ],
            reason=f"http_error:{type(exc).__name__}",
        )
        logger.warning(
            "log_collect.manifest_probe_http_error task=%s case=%s stored=%s trace_id=%s error=%s",
            task_id, case_id, stored_name, trace_id, exc,
        )
        return "error"

    if state == "unsupported":
        # 旧版 5888：不写任何负结论，等它升级后由补偿轮自动接上。
        await _mark_manifest_probe(
            task_id, "unsupported",
            next_after=_MANIFEST_UNSUPPORTED_RECHECK_SECONDS,
            reason="5888_endpoint_missing",
        )
        return "unsupported"
    if not data.get("found"):
        if data.get("status") == "size_mismatch":
            # 目录里有包、却没有一份体积等于本任务的体积：本任务的产物已被
            # 同工单后续批次覆盖或清理，再重试也不会出现。留"未核验"，
            # 绝不退回最新一份去给别的批次背书。
            await _mark_manifest_probe(
                task_id, "gave_up", attempts=attempts + 1,
                reason="archive_size_mismatch",
            )
            logger.warning(
                "log_collect.manifest_size_mismatch task=%s case=%s expected_size=%s "
                "size_mode=%s archive_count=%s trace_id=%s",
                task_id, case_id, expected_size, size_mode,
                data.get("archive_count"), trace_id,
            )
            return "mismatch"
        await _mark_manifest_probe(
            task_id, "retry", attempts=attempts + 1,
            next_after=_MANIFEST_RETRY_BACKOFF_SECONDS[
                min(attempts, len(_MANIFEST_RETRY_BACKOFF_SECONDS) - 1)
            ],
            reason="archive_missing",
        )
        return "missing"

    archived_name = str(data.get("stored_name") or "")
    archived_size = data.get("size")
    size_conflict = False
    if expected_size is not None and archived_size is not None:
        if size_mode == "exact":
            size_conflict = int(archived_size) != int(expected_size)
        elif size_mode == "at_least":
            # 节点观测到的体积可能停在 zip 收尾前一刻，只允许"不小于"；
            # 与 judge_archive 的口径保持一致（Q2026111000243 事故）。
            size_conflict = int(archived_size) < int(expected_size)
    binding_mismatch = (
        (archived_name and stored_name and archived_name != stored_name)
        or (str(data.get("task_id") or "") and str(data.get("task_id")) != str(task_id))
        or size_conflict
    )
    # 代际上界：补偿历史单时，规范名可能已被同工单后续批次覆盖。若归档件的
    # mtime 明显晚于本任务交付完成时间，说明读到的不是本次产物，不能拿它背书。
    #
    # 但 mtime 只在"没有更硬的证据"时才有判别力：体积已精确匹配时，这一条是
    # 冗余的，而且会误伤——归档件被运维复制/搬移过（2026-11-09 磁盘事故后
    # Q2026110600988 12.8GB、Q2026110601684 26GB 等 3 单的 mtime 比交付晚
    # 了两天，体积却分毫不差、同工单也只有这一个包）。此时只记录证据不拦。
    resolved_by_size = bool(not stored_name and expected_size is not None)
    mtime = data.get("mtime")
    archive_newer = (
        not binding_mismatch
        and not_after is not None
        and isinstance(mtime, (int, float))
        and int(mtime) > int(not_after.timestamp()) + 3600
    )
    if archive_newer and not resolved_by_size:
        binding_mismatch = True
        logger.warning(
            "log_collect.manifest_archive_newer task=%s case=%s stored=%s mtime=%s not_after=%s",
            task_id, case_id, archived_name, mtime, not_after.isoformat(),
        )
    elif archive_newer:
        logger.info(
            "log_collect.manifest_archive_newer_but_size_pinned task=%s case=%s stored=%s "
            "mtime=%s not_after=%s expected_size=%s",
            task_id, case_id, archived_name, mtime,
            not_after.isoformat(), expected_size,
        )
    if binding_mismatch:
        # 归档件与本次任务对不上（同工单另一批次的包）：不做结论，按退避重试，
        # 等规范名真正指向本次产物。
        await _mark_manifest_probe(
            task_id, "retry", attempts=attempts + 1,
            next_after=_MANIFEST_RETRY_BACKOFF_SECONDS[
                min(attempts, len(_MANIFEST_RETRY_BACKOFF_SECONDS) - 1)
            ],
            reason="archive_binding_mismatch",
        )
        logger.warning(
            "log_collect.manifest_binding_mismatch task=%s case=%s wanted=%s got=%s "
            "expected_size=%s archived_size=%s trace_id=%s",
            task_id, case_id, stored_name, archived_name,
            expected_size, archived_size, trace_id,
        )
        return "mismatch"

    entries = data.get("entries") if isinstance(data.get("entries"), list) else []
    readable = bool(data.get("readable"))
    evidence_extra = {
        "stored_name": archived_name or stored_name,
        "mtime": data.get("mtime"),
        "reader": data.get("reader") or "zip central directory",
        "binding": "size+stored_name+task_id",
        "probe": "log_server",
    }
    if archive_newer:
        # 归档被搬移/复制过：mtime 晚于交付，但体积已精确对齐，保留审计痕迹。
        evidence_extra["archive_mtime_after_delivery"] = True
    async for session in database_manager.get_session():
        service = LogCollectService(LogCollectTaskRepository(session))
        task = await service.get_task(task_id)
        persisted = await persist_artifact_manifest(
            session,
            task,
            source=_LOG_SERVER_MANIFEST_SOURCE,
            archive_path=archived_name or stored_name,
            archive_size=archived_size,
            archive_sha256=data.get("sha256"),
            entries=entries,
            entry_count=int(data.get("entry_count") or 0),
            entry_total_bytes=int(data.get("entry_total_bytes") or 0),
            has_encrypted=bool(data.get("has_encrypted")),
            readable=readable,
            evidence_extra=evidence_extra,
            expected_hosts=expected_hosts,
            trace_id=trace_id,
        )
        break
    else:  # pragma: no cover - get_session 正常必然产出一轮
        return "error"

    await _mark_manifest_probe(task_id, "done", attempts=0)
    logger.info(
        "log_collect.manifest_from_log_server task=%s case=%s stored=%s quality=%s "
        "reason=%s entries=%s readable=%s trace_id=%s",
        task_id, case_id, archived_name or stored_name,
        persisted["quality"], persisted["reason"],
        data.get("entry_count"), readable, trace_id,
    )
    return "ok"


async def reconcile_log_server_manifests_once(
    *,
    lookback_days: int = 30,
    limit: int = 10,
    timeout_seconds: float = 15.0,
) -> int:
    """补偿已交付但内容证据非 ok 的任务：从 5888 归档件补齐中央目录事实。

    为什么需要单独一轮：P1 转正循环只选 ``delivery_status='none'``，已交付任务
    从此不再被它看到；而节点包在上传成功后即被自删，内容证据只能事后补。
    这一步同时覆盖：新单当场探测失败、旧版 bridge 从没上报过清单、以及
    升级顺序期间 5888 还没有该端点的历史任务。
    """
    if database_manager is None or not settings.LOG_COLLECT_RELAY_URL:
        return 0
    candidates: list[dict] = []
    async for session in database_manager.get_session():
        rows = await session.execute(
            text(
                """
                SELECT task_id, case_id, archive_size, object_size, ips, detail, trace_id,
                       delivery_finished_at, finished_at,
                       detail -> 'p1_archive_check' ->> 'archived_size' AS p1_verified_size
                FROM log_collect_task
                WHERE delivery_status = 'delivered'
                  -- 只补"没有内容结论"或"被删包误判成读不出来"的任务；
                  -- 真空壳/缺台已有正确结论，重复探测既不会改变它，也会打爆 5888。
                  AND (
                        detail ->> 'artifact_quality' IS NULL
                        OR (
                            detail ->> 'artifact_quality' = 'invalid'
                            AND COALESCE(detail ->> 'artifact_reason', '') IN ('unreadable', 'missing')
                        )
                      )
                  AND created_at >= NOW() - (:lookback_days * INTERVAL '1 day')
                  -- unsupported 必须留在候选里：它表示"旧版 5888 还没有该端点"，
                  -- 6 小时的 next_at 才是它真正的节流阀。若在这里排除，等 5888
                  -- 升级上来就再没有任何轮次会回头接上这批任务（2026-11-30 修正）。
                  AND COALESCE(detail -> 'manifest_probe' ->> 'state', '')
                      NOT IN ('gave_up', 'done')
                  AND (
                        detail -> 'manifest_probe' ->> 'next_at' IS NULL
                        OR (detail -> 'manifest_probe' ->> 'next_at')::timestamptz <= NOW()
                      )
                ORDER BY created_at DESC
                LIMIT :limit
                """
            ),
            {"lookback_days": int(lookback_days), "limit": int(limit)},
        )
        candidates = [dict(row) for row in rows.mappings().all()]
        break
    if not candidates:
        return 0

    client = SangforRelayClient(
        settings.LOG_COLLECT_RELAY_URL,
        token=settings.LOG_COLLECT_RELAY_TOKEN,
    )
    filled = 0
    async with httpx.AsyncClient(timeout=httpx.Timeout(timeout_seconds, connect=5.0)) as http:
        for row in candidates:
            detail = row.get("detail") if isinstance(row.get("detail"), dict) else {}
            probe = detail.get("manifest_probe") if isinstance(detail.get("manifest_probe"), dict) else {}
            attempts = int(probe.get("attempts") or 0)
            # 体积口径：优先用 5888 在该次交付核验时回报的归档体积（P1 直传存在
            # p1_archive_check 里），它是平台与 5888 共同确认过的事实，可以要求
            # 严格相等；P2 的平台对象体积同理。只有"节点自己在采集期观测到的
            # archive_size"可能停在 zip 收尾前，退化成"不小于"。
            expected_size, size_mode = None, "none"
            if row.get("p1_verified_size"):
                expected_size, size_mode = int(row["p1_verified_size"]), "exact"
            elif row.get("object_size"):
                expected_size, size_mode = int(row["object_size"]), "exact"
            elif row.get("archive_size"):
                expected_size, size_mode = int(row["archive_size"]), "at_least"
            try:
                state = await record_log_server_manifest(
                    client,
                    http,
                    task_id=row["task_id"],
                    case_id=str(row["case_id"]),
                    stored_name="",
                    expected_size=expected_size,
                    expected_hosts=_manifest_expected_hosts(row),
                    trace_id=row.get("trace_id") or "",
                    attempts=attempts,
                    size_mode=size_mode,
                    not_after=row.get("delivery_finished_at") or row.get("finished_at"),
                )
            except Exception:  # noqa: BLE001 - 单任务失败不拖垮整轮
                logger.exception(
                    "log_collect.manifest_reconcile_failed task=%s case=%s",
                    row["task_id"], row["case_id"],
                )
                continue
            if state == "ok":
                filled += 1
    return filled


async def reconcile_p1_archives_once(
    *,
    lookback_hours: int = 2,
    limit: int = 20,
    timeout_seconds: float = 10.0,
) -> int:
    """服务端后台异步复核 P1 直传归档，避免 5888 分片合并滞后造成永久假失败。

    现场根因（2026-11-25 Q2026112501591）：5.65 GB 直传 18:40:23 上传完 540 片后，
    客户端仅在 4 秒后（18:40:27）查了一次 5888 得到 archive_missing；35 秒后
    （18:41:02）5888 已完整归档，但用户关闭页面后无人复查，10 分钟窗口过期即永久标为失败。

    两条硬边界：
    1. 仅在核验通过（verified=True）时以 server_authoritative=True 写回 delivered；
    2. 否定观测绝不刷新 p1_archive_check.checked_at，否则真实丢包任务（如 Q2026111900904）
       的 10 分钟等待窗口会被反复续期，永远无法收敛到失败终态。
    """
    if database_manager is None:
        return 0
    tickets = get_p1_ticket_service()
    if not tickets.enabled or not settings.LOG_COLLECT_RELAY_URL:
        return 0

    candidates: list[dict] = []
    async for session in database_manager.get_session():
        rows = await session.execute(
            text(
                """
                SELECT task_id, case_id, archive_size, delivery_status,
                       created_at, trace_id, detail
                FROM log_collect_task
                WHERE upload_mode = 'acli_direct'
                  AND status = 'completed'
                  AND delivery_status = 'none'
                  AND created_at >= NOW() - (:lookback_hours * INTERVAL '1 hour')
                  AND (detail -> 'p1_archive_check' ->> 'verified') IS DISTINCT FROM 'true'
                  AND (
                      detail -> 'p1_archive_check' IS NULL
                      OR (detail -> 'p1_archive_check' ->> 'reason')
                         IN ('archive_missing', 'stale_archive', 'archive_size_invalid')
                  )
                ORDER BY created_at DESC
                LIMIT :limit
                """
            ),
            {"lookback_hours": int(lookback_hours), "limit": int(limit)},
        )
        candidates = [dict(row) for row in rows.mappings().all()]
        break

    if not candidates:
        return 0

    client = SangforRelayClient(
        settings.LOG_COLLECT_RELAY_URL,
        token=settings.LOG_COLLECT_RELAY_TOKEN,
    )
    verified_count = 0
    async with httpx.AsyncClient(timeout=httpx.Timeout(timeout_seconds, connect=5.0)) as http:
        for row in candidates:
            task_id = row["task_id"]
            case_id = str(row["case_id"])
            trace_id = row.get("trace_id") or ""
            raw_detail = row.get("detail")
            detail = raw_detail if isinstance(raw_detail, dict) else {}
            prev_check = detail.get("p1_archive_check") if isinstance(detail.get("p1_archive_check"), dict) else {}
            expected_size = row.get("archive_size")
            if expected_size is None and isinstance(prev_check.get("expected_size"), int):
                expected_size = prev_check["expected_size"]

            filename = archive_filename_for(case_id)
            ticket = tickets.issue(case_id, filename)
            task_stub = SimpleNamespace(
                created_at=row["created_at"],
                delivery_status=row["delivery_status"],
            )
            try:
                # 与用户点「重新核验」共用同一套探测与判据：两处结论必须同源，
                # 否则同一单会出现"后台说已交付、页面说未核验到"的双源矛盾。
                check_source, archive, receipt_view = await _probe_p1_archive(
                    client, http, filename, ticket
                )
                verified, reason, archived_size, _archived_at = _judge_p1_probe(
                    task_stub,
                    archive=archive,
                    receipt_view=receipt_view,
                    expected_size=expected_size,
                    # 后台读的是库里的 archive_size，它是采集期的节点观测，
                    # 不能当"确认体积"做截断判定（Q2026112700769）。
                    expected_size_trustworthy=False,
                )
            except httpx.HTTPError as exc:
                logger.warning(
                    "P1 后台归档复核查询失败 task=%s case=%s trace_id=%s error=%s",
                    task_id,
                    case_id,
                    trace_id,
                    exc,
                )
                continue

            if not verified:
                # 否定结论不刷 checked_at，保证真实无包任务按原窗口正常过期。
                continue

            checked_at = datetime.now(UTC)
            check = {
                "verified": True,
                "reason": reason,
                "filename": filename,
                "stored_name": archive.get("stored_name"),
                "expected_size": expected_size,
                "expected_size_trustworthy": False,
                "archived_size": archived_size,
                "checked_at": checked_at.isoformat(),
                "source": "background_reconcile",
                "evidence_source": check_source,
            }
            if receipt_view is not None:
                check.update(receipt_view["meta"])
            patch = _p1_verify_patch(task_stub, verified=True, check=check, checked_at=checked_at)
            async for session in database_manager.get_session():
                service = LogCollectService(LogCollectTaskRepository(session))
                await service.update_task(task_id, patch, server_authoritative=True)
                # 后台任务没有请求收尾的提交点：``async for`` + ``break`` 会让
                # session 生成器走 rollback，转正结论整体丢失；同时下面的内容探测
                # 用独立 session 更新同一行，必须先放行行锁（Q2026120100226 同族）。
                await session.commit()
                break
            # 交付事实成立的那一刻顺手补齐内容事实：同一份归档件的中央目录。
            # 这样正常 P1 在同一轮 30s 内就从"已交付"走到"已交付且内容 ok"，
            # 不再依赖那个已经被 acli 删掉的节点临时包。
            try:
                await record_log_server_manifest(
                    client,
                    http,
                    task_id=task_id,
                    case_id=case_id,
                    stored_name=str(check.get("stored_name") or ""),
                    expected_size=archived_size,
                    expected_hosts=_manifest_expected_hosts(row),
                    trace_id=trace_id,
                    ticket=ticket,
                )
            except Exception:  # noqa: BLE001 - 内容证据失败不能反噬交付事实
                logger.exception(
                    "log_collect.manifest_after_promote_failed task=%s case=%s trace_id=%s",
                    task_id, case_id, trace_id,
                )
            verified_count += 1
            logger.info(
                "P1 后台归档复核转正 task=%s case=%s archived=%s trace_id=%s",
                task_id,
                case_id,
                archived_size,
                trace_id,
            )
    return verified_count


async def reconcile_running_cases_once() -> dict[str, int]:
    """每轮后台对账入口：通过 log-server 批量状态接口刷新所有非结束工单。"""
    if database_manager is None or not settings.LOG_COLLECT_RELAY_URL:
        return {"cases_checked": 0, "promoted": 0, "backfilled": 0, "sessions_updated": 0}
    async for session in database_manager.get_session():
        reconcile_svc = LogCollectReconcileService(
            session,
            audit_session_factory=database_manager.async_session_factory,
        )
        result = await reconcile_svc.reconcile_running_cases_once()
        await session.commit()
        return result
    return {"cases_checked": 0, "promoted": 0, "backfilled": 0, "sessions_updated": 0}


async def reconcile_relays_loop(*, interval: float | None = None) -> None:
    """周期接管代传任务循环（独立协程，不被 log-server 慢查询阻塞）。"""
    import time as _time

    from shared.observability.metrics import LOG_COLLECT_RECONCILE_DURATION_SECONDS

    effective_interval = float(
        interval if interval is not None else settings.LOG_COLLECT_RECONCILE_INTERVAL_SECONDS
    )
    while True:
        started = _time.monotonic()
        outcome = "ok"
        try:
            await reconcile_relays_once()
        except Exception:  # noqa: BLE001 - 代传异常不中断循环
            outcome = "error"
            logger.exception("日志收集周期代传接管异常")
        finally:
            LOG_COLLECT_RECONCILE_DURATION_SECONDS.labels(
                job="relays", outcome=outcome
            ).observe(_time.monotonic() - started)
        await asyncio.sleep(effective_interval)


async def reconcile_running_cases_loop(*, interval: float | None = None) -> None:
    """周期全量非结束工单 log-server 批量对账循环（独立协程）。"""
    import time as _time

    from shared.observability.metrics import LOG_COLLECT_RECONCILE_DURATION_SECONDS

    effective_interval = float(
        interval if interval is not None else settings.LOG_COLLECT_RECONCILE_INTERVAL_SECONDS
    )
    while True:
        started = _time.monotonic()
        outcome = "ok"
        try:
            await reconcile_running_cases_once()
        except Exception:  # noqa: BLE001 - 批量对账异常不中断循环
            outcome = "error"
            logger.exception("日志收集周期 log-server 批量对账异常")
        finally:
            LOG_COLLECT_RECONCILE_DURATION_SECONDS.labels(
                job="running_cases", outcome=outcome
            ).observe(_time.monotonic() - started)
        await asyncio.sleep(effective_interval)


async def reconcile_p1_archives_loop(*, interval: float | None = None) -> None:
    """周期 P1 归档核验复核循环（独立协程）。"""
    import time as _time

    from shared.observability.metrics import LOG_COLLECT_RECONCILE_DURATION_SECONDS

    effective_interval = float(
        interval if interval is not None else settings.LOG_COLLECT_RECONCILE_INTERVAL_SECONDS
    )
    while True:
        started = _time.monotonic()
        outcome = "ok"
        try:
            await reconcile_p1_archives_once()
            # 同一条 30s 节拍上补偿内容事实：已交付但内容非 ok 的任务（历史单、
            # 旧版 bridge 没上报、升级期间 5888 尚无端点）都靠这一轮收敛。
            await reconcile_log_server_manifests_once()
        except Exception:  # noqa: BLE001 - P1 后台复核失败不中断循环
            outcome = "error"
            logger.exception("P1 后台归档复核异常")
        finally:
            LOG_COLLECT_RECONCILE_DURATION_SECONDS.labels(
                job="p1_archives", outcome=outcome
            ).observe(_time.monotonic() - started)
        await asyncio.sleep(effective_interval)


async def shutdown_relays(*, wait_seconds: float = 120.0) -> None:
    """优雅退出：先让在飞代传在分片边界让位，再交还租约（必须在关闭 DB 之前调用）。

    不能直接 cancel：cancel 会打断正在发送的 /upload_chunk，5888 收到残缺
    multipart 后返回 400，这一次的分片写入也就废了（2026-11-23 Q2026112300730
    的 `400 No form data in chunk upload` 正是这样产生的）。
    drain 让任务在下一个分片边界自行 release(pending)；最多等 wait_seconds
    （必须小于 terminationGracePeriodSeconds 减去 preStop），仍未结束才强制取消。
    """
    begin_drain()
    pairs = list(_running_relays.items())
    if not pairs:
        return
    tasks = [task for task, _task_id in pairs]
    _done, pending = await asyncio.wait(tasks, timeout=wait_seconds)
    if pending:
        logger.info("日志包代传优雅退出超时，强制取消 count=%s", len(pending))
        for task in pending:
            task.cancel()
    await asyncio.gather(*tasks, return_exceptions=True)
    # 不依赖 done-callback 的时机：退出路径必须自己把登记表清干净，
    # 否则下一次 shutdown 会重复交还已经不属于本进程的任务。
    for task, _task_id in pairs:
        _running_relays.pop(task, None)
    if database_manager is None:
        return
    try:
        released = await _build_relay_service().release([task_id for _, task_id in pairs])
        logger.info("日志包代传退出交还 count=%s", released)
    except Exception:  # noqa: BLE001 - 退出路径不能抛，否则 DB 关不掉
        logger.exception("日志包代传退出交还失败")


@router.post("", response_model=LogCollectTaskResponse, status_code=201)
async def create_task(
    payload: LogCollectTaskCreate,
    client_id: str = Depends(get_client_id),
    service: LogCollectService = Depends(get_log_collect_service),
    tickets: P1TicketService = Depends(get_p1_ticket_service),
):
    """创建日志收集任务（同一工单只允许一个活跃任务）。

    只校验工单存在：允许跨客户端复用同一工单号（方案 A），任务按 created_by 隔离。
    """
    await verify_case_exists(payload.case_id, service.repository.session)

    # HCI 版本硬门禁：acli 1.0.x 要求 HCI >= 6.3.0；低版本安装器 exit 0 也可能
    # 无法可靠分发内置插件（Q2026122201451：5.8.5_R1_CSSP4.0.12），直接拒绝建任务。
    # 版本未知保守放行并记 WARN（trace_id 与调用链一致，供后续运营分析）。
    probe_hci = payload.probe.get("hci_version") if isinstance(payload.probe, Mapping) else None
    hci_state, hci_version = evaluate_hci_version(payload.hci_version or probe_hci)
    if hci_state == "unknown":
        logger.warning(
            "log_collect.hci_version_unknown case_id=%s hci_version=%s required_version=%s trace_id=%s",
            payload.case_id, hci_version, MIN_SUPPORTED_HCI_VERSION, payload.trace_id,
        )
    elif hci_state == "unsupported":
        logger.warning(
            "log_collect.hci_version_unsupported case_id=%s hci_version=%s code=LC-INSTALL-013 trace_id=%s",
            payload.case_id, hci_version, payload.trace_id,
        )
        raise _problem(
            "LC-INSTALL-013",
            f"HCI 版本低于 acli 支持下限：当前 {hci_version}，要求 >= {MIN_SUPPORTED_HCI_VERSION}。"
            "请先将集群升级至 HCI 6.3.0 及以上版本，再回到本页面执行「重新安装 / 重新采集」或 上升「人工处理」。",
        )

    # 自定义场景（acli -c）：平台是配置的唯一生成方。
    # 前端只传 scenario_id，拿到的 config_json 只负责透传给 bridge 写节点，
    # 既不能自己拼，也不展示为可编辑项。
    custom_scenario: tuple[UUID, int] | None = None
    config_plan: tuple[str, str, int] | None = None
    config_kind: str | None = None
    # 脚本引用扫描用的场景条目：未覆写的默认场景不下发 spc 文件，
    # 但仍必须按平台快照解析 action=script（否则脚本库更新永远到不了节点）。
    scenario_scan_items: list[dict[str, Any]] = []
    # 「用户选了什么」必须与 modules 分开记录：自定义场景要求 acli `-m core`，
    # modules 会被覆写，再拿它展示就等于把实现细节当用户语义。
    scenario_snapshot: dict[str, Any] | None = None
    if payload.custom_scenario_id is not None:
        scenario_service = LogCollectCustomScenarioService(service.repository.session)
        try:
            scenario = await scenario_service.get_latest_by_id(str(payload.custom_scenario_id))
        except CustomScenarioNotFoundError as exc:
            raise HTTPException(status_code=422, detail="自定义场景不存在或已被删除") from exc
        if not scenario.enabled:
            raise HTTPException(status_code=422, detail="该自定义场景已停用，请重新选择")
        # 名称在创建时快照：场景可被改名或删除，历史任务仍要能回答"当时选的是哪个"。
        scenario_snapshot = {
            "kind": "custom",
            "id": str(scenario.scenario_id),
            "revision": int(scenario.revision),
            "code": scenario.code,
            "label": scenario.label,
            "source": scenario.source,
            "item_count": int(scenario.item_count or 0),
        }
        items = [item.model_dump() for item in scenario.items]
        scenario_scan_items = list(items)
        if scenario.source == "spc":
            # spc 不做 {date} 展开：插件按 date_placeholders 与 -d 自行处理。
            # extra_paths 在这里转成 copy 条目，与清单一起下发（不能再走 -p）。
            for path in payload.extra_paths or []:
                items.append({"action": "copy", "path": path, "category": "file", "note": None})
            # spc 通道的 {date} 由插件按 date_placeholders 展开：格式不在白名单内时
            # 平台与插件会对同一路径渲染出不同结果，必须在建任务前拒绝。
            placeholder_problems: list[str] = []
            for item in items:
                placeholder_problems.extend(validate_item_placeholders(item))
            if placeholder_problems:
                raise HTTPException(status_code=422, detail="；".join(placeholder_problems))
            spc_text, spc_sha, _size = serialize_spc(items)
            custom_scenario = (scenario.scenario_id, scenario.revision)
            config_plan = (spc_text, spc_sha, len(items))
            config_kind = "spc"
            # 槽位固定 core：白名单内、原清单最轻，且已进 catalog 可勾回。
            payload.modules = ["core"]
        else:
            try:
                paths = expand_scenario_paths(
                    items,
                    payload.date_from,
                    payload.date_to,
                    extra_paths=payload.extra_paths,
                )
            except ValueError as exc:
                raise HTTPException(status_code=422, detail=str(exc)) from exc
            config_text, sha256, _size = serialize_config([{"path": path} for path in paths])
            custom_scenario = (scenario.scenario_id, scenario.revision)
            config_plan = (config_text, sha256, len(paths))
            config_kind = "config"

    # 场景能力门禁：必须在建任务、算清单、开通道之前拦下。
    # 第一性原理：节点 acli 的 help 枚举才是「这台机器支持什么」的事实；
    # 平台白名单只说明「acli 可能接受这个名字」。两者不交叉的选项一旦下发，
    # 只会在桥上变成 LC-SPC-003（备份 core.json 失败），把用户引去查磁盘/权限。
    requested_modules: list[str] = []
    if payload.custom_scenario_id is None:
        requested_modules = list(payload.modules)
    elif config_kind == "spc":
        # 自定义 spc 场景固定占用 core 槽位，与默认场景的 core 同一物理前提。
        requested_modules = ["core"]

    supported = supported_modules_from_probe(payload.probe)
    if supported is None:
        # 直接调 API、或旧客户端没带 probe 时，用桥侧最近一次探测事实兜底。
        supported = await _probe_capability_from_evidence(
            service.repository.session,
            payload.case_id,
            payload.origin_node_ip,
        )
    unsupported = unsupported_modules(requested_modules, supported)
    if unsupported:
        probe = payload.probe or {}
        acli_version = payload.acli_version or str(probe.get("acli_version") or "") or None
        message = capability_rejection_message(unsupported, acli_version)
        logger.warning(
            "log_collect.capability_rejected case_id=%s origin=%s modules=%s supported=%s trace_id=%s",
            payload.case_id,
            payload.origin_node_ip,
            ",".join(unsupported),
            ",".join(sorted(supported or ())),
            payload.trace_id,
        )
        # 复用既有规范码：LC-PLUGIN-016「节点上没有所选专项」。
        # 422 表示这是选择问题，不是环境故障，也不是平台 5xx。
        raise _problem("LC-PLUGIN-016", message)

    # 本次要下发的场景清单先算出来（只读、不落库），因为脚本引用必须先校验。
    # 顺序调整的理由：脚本被停用/删除时必须在**建任务之前**返回 409，
    # 否则用户会看到一条永远不会执行的记录（原实现把清单计算放在建任务之后）。
    spc_files: list[dict] = []
    manifest_degraded = False
    if payload.custom_scenario_id is None:
        try:
            manifest_service = LogCollectDefaultScenarioService(service.repository.session)
            spc_files = await manifest_service.build_spc_files(payload.modules)
            scenario_scan_items = await manifest_service.effective_items(payload.modules)
        except Exception as exc:  # noqa: BLE001 - 清单读取失败只降级，不能挡住采集
            manifest_degraded = True
            logger.warning(
                "log_collect.manifest_lookup_degraded case_id=%s err=%s",
                payload.case_id,
                exc,
            )
            spc_files = []
            scenario_scan_items = []

    # 脚本库：从本次待执行清单（含未覆写默认场景的镜像快照）里挑出 action=script
    # 的引用，取库中最新版本冻结成本次下发内容；包装脚本还会带上同目录配套文件
    # （如 asyscol.py → asyscol），避免只按 path 精确匹配导致云端更新被静默忽略。
    # 未覆写的内置脚本、自由输入路径都不下发（节点上本来就有），与默认场景"零行为变化"一致。
    script_files: list[dict] = []
    try:
        script_service = LogCollectScriptService(service.repository.session)
        scan_files = list(spc_files)
        if config_plan and config_kind == "spc":
            scan_files.append({"slot": "core", "content": config_plan[0]})
        script_files = await script_service.build_script_files(
            scan_files,
            extra_items=scenario_scan_items,
        )
    except ScriptError as exc:
        raise HTTPException(
            status_code=409,
            detail=f"{exc}；请到管理台「收集脚本」页启用或改选脚本后重试",
        ) from exc

    try:
        task = await service.create_task(
            payload,
            client_id,
            custom_scenario=custom_scenario,
            config_sha256=config_plan[1] if config_plan else None,
            path_count=config_plan[2] if config_plan else None,
            scenario_snapshot=scenario_snapshot,
        )
    except TaskConflictError as exc:
        raise _problem(
            exc.code,
            str(exc),
            active_task=_active_task_summary(exc.active_task, client_id),
        ) from exc
    except IntegrityError as exc:
        # 并发窗口内两个请求同时通过应用层检查：数据库部分唯一索引兜底。
        # 这里不查活跃任务（session 已失效），前端可用"查看任务状态"重新拉取。
        raise _problem("LC-PLUGIN-007", "该工单已有进行中的日志收集任务") from exc

    # 登记发起客户端为当前工单的唯一生效客户端，支撑后续跨浏览器/换设备接管与审计
    issued_client_epoch: int | None = None
    try:
        reconcile_svc = LogCollectReconcileService(
            service.repository.session,
            audit_session_factory=database_manager.async_session_factory if database_manager else None,
        )
        active_client, _, issued_client_epoch = await reconcile_svc.upsert_client(
            payload.case_id,
            client_id,
            # 建任务只登记客户端，不抢占已有 active_client：
            # 首次采集时 upsert_client 会自动首绑；跨客户端换设备必须走 SSH 验真接管。
            make_active=False,
            ssh_host=payload.origin_node_ip,
            reason="task_created",
            trace_id=task.trace_id,
        )
        # 只有本客户端确实是生效端时才签 v2 证据票据，避免把活跃端 epoch 借给未授权客户端
        if not active_client or active_client.get("client_id") != client_id:
            issued_client_epoch = None
    except Exception:  # noqa: BLE001 - 客户端登记失败不阻断任务创建
        logger.warning(
            "log_collect.register_creator_client_failed case_id=%s task_id=%s trace_id=%s",
            payload.case_id,
            task.task_id,
            task.trace_id,
            exc_info=True,
        )

    # HCI 版本进环境上下文：管理端「版本架构」读的是 environment.cluster，
    # 而日志收集工单不走 SSH 建单流程，不补这一步就永远只剩架构。
    # 独立事务：环境写入失败不得回滚已建好的任务，版本仍保留在任务 detail 里。
    if payload.hci_version and database_manager is not None:
        try:
            async with database_manager.async_session_factory() as env_session:
                await EnvironmentService(EnvironmentRepository(env_session)).merge_cluster_field(
                    payload.case_id, "hci_version", payload.hci_version
                )
                await env_session.commit()
        except Exception:  # noqa: BLE001 - 环境上下文缺失不影响采集本身
            logger.warning(
                "log_collect.hci_version_context_failed case_id=%s task_id=%s trace_id=%s",
                payload.case_id,
                task.task_id,
                task.trace_id,
                exc_info=True,
            )

    # 请求级事实必须留痕：任务表存的是服务端归一化后的结果，回答不了
    # "用户当时选的是 P1 还是 P2、探测到了什么"。审计写失败不影响建任务。
    if database_manager is not None:
        await write_operation_audit(
            database_manager.async_session_factory,
            action="log_collect.create",
            resource_type="log_collect_task",
            resource_id=str(task.task_id),
            details={
                "case_id": payload.case_id,
                "origin_node_ip": payload.origin_node_ip,
                "upload_mode": task.upload_mode,
                "remote_url_set": bool(payload.remote_url),
                "modules": list(payload.modules),
                "date_from": str(payload.date_from),
                "date_to": str(payload.date_to),
                "ips": payload.ips,
                "acli_version": payload.acli_version,
                "arch": payload.arch,
                "hci_version": payload.hci_version,
                "probe": payload.probe,
            },
            trace_id=task.trace_id,
        )

    # 默认场景清单已在建任务前算好（脚本引用校验需要它），这里只回写证据。

    response = LogCollectTaskResponse.model_validate(task)
    if manifest_degraded:
        # 清单读取失败会按节点原生清单采集，必须留痕，避免事后无法解释"这次为什么没用平台清单"。
        task.detail = {
            **(task.detail or {}),
            "manifest": {"mode": "native_fallback", "degraded": True, "trace_id": task.trace_id},
        }
        await service.repository.session.commit()
        response.detail = task.detail
    if spc_files:
        slots = [str(item["slot"]) for item in spc_files]
        evidence = {
            "mode": "platform_manifest",
            "slots": slots,
            "sha256": {str(item["slot"]): str(item["sha256"]) for item in spc_files},
            "revision": {str(item["slot"]): int(item.get("revision", 0)) for item in spc_files},
            "trace_id": task.trace_id,
        }
        # 证据必须落库：换端/关页面后仍能回答"这次按哪份清单收的"。
        task.detail = {**(task.detail or {}), "manifest": evidence}
        await service.repository.session.commit()
        response.detail = task.detail
        response.spc_files = spc_files
        response.spc_slots = slots
        logging.getLogger(__name__).info(
            "log_collect.manifest_selected case_id=%s task_id=%s trace_id=%s slots=%s",
            payload.case_id,
            task.task_id,
            task.trace_id,
            ",".join(slots),
        )
    if script_files:
        codes = [str(item["code"]) for item in script_files]
        script_evidence = {
            "mode": "platform_script",
            "codes": codes,
            "sha256": {str(item["code"]): str(item["sha256"]) for item in script_files},
            "revision": {str(item["code"]): int(item.get("revision", 0)) for item in script_files},
            "trace_id": task.trace_id,
        }
        # 与 spc 同一条证据链：换端/关页面后仍能回答"节点上跑的是哪一版脚本"。
        task.detail = {**(task.detail or {}), "scripts": script_evidence}
        task.script_codes = codes
        task.script_sha256 = script_evidence["sha256"]
        await service.repository.session.commit()
        response.detail = task.detail
        response.script_files = script_files
        # 响应对象在赋值前已构造，必须把脚本回执同步到响应，否则创建响应里
        # script_codes/script_sha256 为空，前端无法建立待还原状态。
        response.script_codes = codes
        response.script_sha256 = script_evidence["sha256"]
        logging.getLogger(__name__).info(
            "log_collect.script_selected case_id=%s task_id=%s trace_id=%s codes=%s",
            payload.case_id,
            task.task_id,
            task.trace_id,
            ",".join(codes),
        )
    if config_plan:
        # 只在创建响应里出现：bridge 需要原文写节点，平台不留副本。
        if config_kind == "spc":
            response.spc_json = config_plan[0]
            response.spc_sha256 = config_plan[1]
            response.spc_slot = "core"
        else:
            response.config_json = config_plan[0]
            response.config_sha256 = config_plan[1]
        response.path_count = config_plan[2]
    _attach_display(response, task)
    await _attach_p1_ticket(
        response,
        tickets,
        client_id=client_id,
        session=service.repository.session,
    )
    # 证据票据只在创建时签发：bridge 用它上报探测/速率/包内容/进程日志，
    # 票据同时绑定 task_id、创建者 client_id 与真实 client_epoch（>=1），
    # 无论是跨端接管还是同端重接管，旧代际票据均立即失效。
    response.evidence_ticket = LogCollectEvidenceTicket().issue(
        str(task.task_id),
        client_id=task.created_by if issued_client_epoch else None,
        client_epoch=issued_client_epoch,
    )
    return response


def resolve_scenario_display(task: Any) -> tuple[str, str | None, str | None]:
    """从 detail 快照还原场景语义：(kind, label, slot)。

    抽成纯函数是为了可测：这块逻辑曾经缺席，页面只能拿 modules 展示，
    而自定义场景的 modules 被固定成 ["core"]，于是用户选的 test 变成了 core文件
    （Q2026110302166）。没有快照的历史任务按默认场景处理，不猜。
    """
    detail = task.get("detail") if isinstance(task, dict) else getattr(task, "detail", None)
    snapshot = detail.get("scenario") if isinstance(detail, dict) else None
    if not isinstance(snapshot, dict):
        return "default", None, None
    kind = "custom" if snapshot.get("kind") == "custom" else "default"
    slot = snapshot.get("slot") or ("core" if snapshot.get("source") == "spc" else None)
    return kind, snapshot.get("label"), slot


def _attach_display(
    response: LogCollectTaskResponse,
    task,
    *,
    case_archive_verified: bool = False,
) -> None:
    """给任务响应附加派生展示四件套（只读字段）。

    为什么放在路由而不是序列化器：列表/详情/PATCH/取消都要同一份结论，
    但来源行形态不同（ORM 行 / 字典行）。统一走 ``build_display_payload``，
    保证任何入口算出来的 phase/conclusion 完全一致。

    工单级归档事实只作为观察条件加入，绝不改写本任务的结论。
    """
    payload = build_display_payload(task, case_archive_verified=case_archive_verified)
    response.display = payload.display
    response.artifact = payload.artifact
    response.transfer = payload.transfer
    response.network = payload.network
    # 场景语义：快照优先（创建时固化），缺失时显式标成默认场景，
    # 让前端不必再从 modules 猜「core 是用户选的还是技术槽位」。
    kind, label, slot = resolve_scenario_display(task)
    response.scenario_kind = kind
    response.scenario_label = label
    response.scenario_slot = slot


def _to_response(task, *, case_archive_verified: bool = False) -> LogCollectTaskResponse:
    """任务行 → 响应（含派生展示字段）。"""
    response = LogCollectTaskResponse.model_validate(task)
    _attach_display(response, task, case_archive_verified=case_archive_verified)
    return response


async def _case_archive_verified(case_id: str, session) -> bool:
    """工单级只读事实：该工单是否已有权威归档核验通过的记录。

    刻意比 `delivery_evidence_ok()` 更严格：历史 `relay_status=success` 没有链尾
    确认时不能当"权威归档"，否则会把 Q2026112300730 那类中断代传误报成已送达。
    这里只认 5888 链尾确认 / P1 归档回查 / 明确归档证据三种事实，且不带
    `created_by` 过滤——同一工单可能被多个客户端复用。
    """
    result = await session.execute(
        text(
            """
            SELECT 1
            FROM log_collect_task
            WHERE case_id = :case_id
              AND (
                detail #>> '{archive_confirmation,verified}' = 'true'
                OR detail #>> '{p1_archive_check,verified}' = 'true'
                OR detail ->> 'delivery_evidence' = 'archive_verified'
              )
            LIMIT 1
            """
        ),
        {"case_id": case_id},
    )
    return result.first() is not None


async def _attach_p1_ticket(
    response: LogCollectTaskResponse,
    tickets: P1TicketService,
    *,
    client_id: str,
    session,
) -> None:
    """给 P1 任务附上直传票据；不满足条件时留空，由调用方决定是否降级。

    为什么不在缺票据时直接改 ``upload_mode``：路径是用户在创建那一刻做出的
    决策，落库后就不再改写（现有 P1→P2 降级也只在真的失败时发生）。这里只
    回答"这次能不能带凭据出门"，把降级交给真正会发包的一方。

    票据不进库：它 12 小时就过期，存下来只会让后续读到一张废票。

    SRC-2026-6672：票据是"读这单数据"的等价物——拿到它就能把字节写进该
    工单归档。因此签发前必须过与读接口同一个门禁。建任务本身仍只校验工单
    存在（保留壳工单授权链与跨客户端补采），门禁拒绝仅表现为"不签票、走 P2"，
    不阻断任务创建，也不把 404 抛给前端。
    """
    if response.upload_mode != "acli_direct":
        return
    try:
        await require_case_data_access(response.case_id, client_id, session)
    except HTTPException:
        # 门禁内部已按调用链记录拒绝审计；这里只补一条"降级"结论，避免重复
        # 回显 owned/shell_case 等内部判定信号。
        logger.warning(
            "P1 票据签发前门禁拒绝，降级 P2 case=%s client=%s trace_id=%s",
            response.case_id,
            client_id,
            getattr(response, "trace_id", None) or "-",
        )
        response.p1_ticket = None
        response.p1_ticket_expires_at = None
        return
    filename = archive_filename_for(response.case_id)
    try:
        response.p1_ticket = tickets.issue(
            response.case_id,
            filename,
            task_id=str(response.task_id),
            channel="p1_ticket",
            permissions=["upload"],
        )
        response.p1_ticket_expires_at = tickets.verify(response.p1_ticket, filename=filename).expires_at
    except P1TicketError as exc:
        # 未配置密钥 / 输入异常都不阻断建任务：任务仍可走 P2。
        # 但必须在日志里说清是哪一类，否则 P1 全量 401 时会显得毫无征兆。
        logger.warning(
            "P1 票据签发失败 case=%s reason=%s（本次直传将不可用，应走 P2）",
            response.case_id,
            exc.code,
        )
        response.p1_ticket = None
        response.p1_ticket_expires_at = None


def _judge_p1_archive(
    task,
    archive: dict,
    expected_size: int | None,
    *,
    expected_size_trustworthy: bool = True,
) -> tuple[bool, str, int | None, datetime | None]:
    """P1 归档判据；与 P2 共用 domain 层，禁止两套口径漂移。

    判据细节与"为什么体积不要求相等"的理由见
    :func:`app.domain.log_collect_archive.judge_archive`。
    """
    return judge_archive(
        task,
        archive,
        expected_size,
        expected_size_trustworthy=expected_size_trustworthy,
    )


def _parse_receipt_time(raw: Any) -> datetime | None:
    """解析 5888 回执里的时间（ISO，带或不带时区），解析不出就返回 None。"""
    text = str(raw or "").strip()
    if not text:
        return None
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


def _p1_receipt_view(receipt: Any) -> dict | None:
    """把 5888 ``/upload_progress`` 的上传会话回执翻译成判定输入。

    第一性原理：平台对 P1 只有两类外部事实——
      1. 归档目录里的一个文件（``/archive_status``：存在 / 体积 / mtime）；
      2. 服务端上传会话的回执（``/upload_progress``：status / 收齐的分片 / 摘要）。
    第 2 类能回答"服务端是否把这个包收齐并合片"，是**强证据**；第 1 类只能回答
    "目录里有这么个文件"。后者在上传窗口内会读到上一批次的旧包（Q2026111700614），
    所以有会话回执时必须优先用回执。

    返回 ``None`` 表示回执不可用作强证据，调用方回退 ``/archive_status``：
      - 没有 ``found``：什么都没查到；
      - 没有 ``upload_id``：5888 在会话过期后会用归档件兜底（``file_size ==
        uploaded_size`` 是同一份 stat 的自洽结果），不能当"收齐"的证据；
      - ``start_time`` 解析不出：无法把会话对齐到本次任务。

    返回 ``{"state": done|pending|invalid, "archive": ..., "meta": ...}``：
      - ``done``：会话收齐且合片完成，``archive`` 交给 ``judge_archive`` 做体积与
        代际判定（mtime 用会话 ``start_time``，比文件 mtime 更能代表"哪一次上传"）；
      - ``pending``：还在传 / 合片中 / 服务端已判失败——归档件此刻不存在；
      - ``invalid``：会话自称完成但数字自相矛盾（体积对不上、分片不齐）。

    已知边界（不掩饰）：会话只按产物名索引，同一工单后续另一次成功交付也会让旧
    任务的核验读到 done。``/archive_status`` 原本就有同样的边界，这里没有变差。
    """
    if not isinstance(receipt, dict) or not receipt.get("found"):
        return None
    upload_id = str(receipt.get("upload_id") or "").strip()
    if not upload_id:
        return None
    started_at = _parse_receipt_time(receipt.get("start_time"))
    if started_at is None:
        return None

    digest = receipt.get("digest") or {}
    meta = {
        "upload_id": upload_id,
        "session_status": receipt.get("status"),
        "received_chunks": receipt.get("received_chunks"),
        "chunk_total": receipt.get("chunk_total"),
        "file_size": receipt.get("file_size"),
        "uploaded_size": receipt.get("uploaded_size"),
        "started_at": started_at.isoformat(),
        "target_path": receipt.get("target_path"),
        "digest_sha256": digest.get("sha256") if isinstance(digest, dict) else None,
    }
    if str(receipt.get("status") or "") != "done":
        return {"state": "pending", "archive": None, "meta": meta}

    file_size = receipt.get("file_size")
    uploaded_size = receipt.get("uploaded_size")
    received, total = receipt.get("received_chunks"), receipt.get("chunk_total")
    received_count = len(received) if isinstance(received, (list, tuple)) else received
    chunk_short = (
        isinstance(received_count, int) and isinstance(total, int) and total > 0 and received_count < total
    )
    if not isinstance(file_size, int) or file_size <= 0 or uploaded_size != file_size or chunk_short:
        return {"state": "invalid", "archive": None, "meta": meta}

    return {
        "state": "done",
        "archive": {
            "found": True,
            "size": file_size,
            # 用会话起始时间做代际判定：它回答"这是哪一次上传"，而文件 mtime 只
            # 回答"字节最后什么时候写过"（上传中规范名切包时会变）。
            "mtime": started_at.timestamp(),
            "target_path": receipt.get("target_path"),
        },
        "meta": meta,
    }


async def _probe_p1_archive(
    client: Any,
    http: httpx.AsyncClient,
    filename: str,
    ticket: str,
) -> tuple[str, dict, dict | None]:
    """取 P1 的外部事实：先回执（强证据），取不到再回退归档件。

    返回 ``(来源, 归档事实, 回执视图)``。回执端点异常只降级、不抛错——它的作用
    是让核验更准，不能因为 5888 还没升级就把一次核验打成失败。
    """
    try:
        receipt_state, receipt = await client.upload_progress(http, filename)
        if receipt_state == "ok":
            view = _p1_receipt_view(receipt)
            if view is not None:
                return "upload_progress", view["archive"] or {}, view
    except httpx.HTTPError as exc:
        logger.warning("P1 上传回执查询失败 filename=%s: %s（回退归档件核验）", filename, exc)
    archive = await client.archive_status(http, filename, ticket=ticket)
    return "archive_status", archive, None


def _judge_p1_probe(
    task: Any,
    *,
    archive: dict,
    receipt_view: dict | None,
    expected_size: int | None,
    expected_size_trustworthy: bool,
) -> tuple[bool, str, int | None, datetime | None]:
    """把一次探测翻译成结论；回执尚未完成时不必再看归档目录。"""
    if receipt_view is not None and receipt_view["state"] != "done":
        # pending（还在传/合片/服务端判失败）与 invalid（自称完成但数字矛盾）
        # 都只说明"本次观测没有可交付的归档件"，不写终态。
        reason = "archive_missing" if receipt_view["state"] == "pending" else "archive_size_invalid"
        return False, reason, None, None
    return _judge_p1_archive(
        task,
        archive,
        expected_size,
        expected_size_trustworthy=expected_size_trustworthy,
    )


def _p1_verify_patch(
    task,
    *,
    verified: bool,
    check: dict,
    checked_at: datetime,
    upload_check: dict | None = None,
) -> LogCollectTaskPatch:
    """把一次归档回查翻译成任务 patch：**只有核验通过才写交付终态**。

    否定结论一律不写 ``delivery_status``：
      - ``archive_missing`` / ``stale_archive``：5888 要等整包收完才把规范名切到
        新包（上传中写暂存名、规范名仍指向上一次完成的旧包），所以"查不到"或
        "查到旧包"最常见的原因是上传还没结束，而不是没传——acli 的状态序列是
        Success → Sending → Success，采集报完成时上传往往才刚开始
        （2026-11-17 Q2026111700614：4.95 GB 直传进行中，核验读到 314 MB 旧包）；
      - ``size_mismatch``：包在任务窗口内发布却小于记录值，疑似截断，但仍只是
        一次观测——是否重传由管理员按上传ID核对后决定。

    把这两类瞬时/歧义观测写成 failed，就会留下"字节已经到了日志服务器、平台却红着
    说交付失败"的记录，而且此后没有任何写入者会纠正它
    （2026-11-10 Q2026111000243：包已在 /sf/log，界面写「交付失败」）。
    因此否定分支只落核验快照（何时、谁、看到了什么），交付状态保持原样，
    由前端如实展示"未核验到归档件"，并把「重新核验」留给用户重跑。
    """
    detail: dict = {"p1_archive_check": check}
    if verified:
        detail["delivery_evidence"] = "archive_verified"
        detail["delivery_evidence_note"] = (
            "P1 直传：日志服务器回执显示上传会话已收齐并合片，体积不小于任务记录"
            if check.get("source") == "upload_progress"
            else "P1 直传：已由日志服务器按产物名回查归档件，体积不小于任务记录"
        )
        return LogCollectTaskPatch(
            delivery_status="delivered",
            delivery_error=None,
            delivery_finished_at=checked_at,
            detail=detail,
        )

    # 节点已明确自报上传失败：落证据快照，展示层据此直接归因节点直传失败，
    # 不再走 10 分钟等待窗口，也不再把处置方向甩给日志服务器（LC-5888-004）。
    # 只在本次核验未通过时落：核验通过说明归档件已存在，旧的失败自述不再适用。
    # 已 delivered 的记录不被一次否定观测改写：交付事实不可逆，后续探测失败只当
    # 本次观测留档（可能是 5888 抖动，或归档件被人工挪走）。
    if task.delivery_status != "delivered":
        detail["delivery_evidence"] = "archive_unverified"
        if upload_check:
            detail["p1_upload_check"] = upload_check
            detail["delivery_evidence_note"] = (
                f"P1 直传：节点明确报告上传失败（{upload_check.get('upload_state')}），"
                f"且本次回查未核验到归档件（{check.get('reason')}）；"
                "节点包仍在时可经平台中转补交付，包已不在时需重新收集"
            )
        else:
            detail["delivery_evidence_note"] = (
                f"P1 直传：本次回查未核验到归档件（{check.get('reason')}）；这只代表本次观测，"
                "不代表上传失败——上传可能仍在进行，节点侧插件成功后自删压缩包，平台无独立回执"
            )
    return LogCollectTaskPatch(detail=detail)


def _classify_upload_state(raw: str | None) -> str:
    """把 acli 的 ``upload_state`` 原文归为 delivered / failed / unknown。

    分类逻辑与写入证据共用 domain 层单一事实源（``log_collect_archive``），
    这里保留同名入口兼容既有调用与单测。
    """
    return classify_upload_state(raw)


@router.post("/{task_id}/p1-delivered", response_model=LogCollectTaskResponse)
async def attest_p1_delivered(
    task_id: UUID,
    payload: P1DeliveryAttestRequest,
    client_id: str = Depends(get_client_id),
    service: LogCollectService = Depends(get_log_collect_service),
):
    """登记「节点报告 P1 直传成功」，由服务端写入交付终态（弱证据入口）。

    第一性原理：交付终态必须由唯一写入者推进，而那唯一写入者是**服务端**，
    不是"唯一证据源是平台回查"。两条通道各有其位：

    - ``verify-archive``：服务端主动回查日志服务器，强证据；
    - 本接口：平台够不着节点、票据密钥又可能未配置，此时 acli 的自述是唯一可用证据。

    对抗性审查过的失败条件与处置：
    - 前端随意声称成功 → 请求只收 ``upload_state`` 原文，由服务端判定语义，
      判不出成功直接 409，不写任何终态；
    - 非 P1 任务（P2 已有 sha256 全链路校验）→ 409，不允许用弱证据覆盖强结论；
    - 重复调用 → 已 delivered 直接幂等返回，不刷新时间戳；
    - 事后无法区分"核验过"与"自报的" → ``log_collect_service.update_task`` 会写入
      ``delivery_evidence=acli_self_reported`` 与说明文案，且不覆盖 archive_verified。
    """
    task = await _owned_task(task_id, client_id, service)

    if task.upload_mode != "acli_direct":
        raise _problem(
            "LC-TRANSFER-003",
            "只有 P1 直传任务接受节点自报交付：P2 在合并阶段已有 sha256 校验",
        )
    if task.delivery_status == "delivered":
        # 幂等：重复自报不刷新 delivery_finished_at，时间戳必须与首次结论同源。
        return _to_response(task)

    phase = _classify_upload_state(payload.upload_state)
    if phase != "delivered":
        raise _problem(
            "LC-TRANSFER-007",
            f"节点报告未包含发送成功语义（判定结果：{phase}），不能据此登记已交付",
        )

    attested_at = datetime.now(UTC)
    patch = LogCollectTaskPatch(
        delivery_status="delivered",
        delivery_finished_at=attested_at,
        archive_size=payload.archive_size if task.archive_size is None else None,
        detail={
            "p1_self_report": {
                "upload_state": payload.upload_state,
                "archive_size": payload.archive_size,
                "attested_at": attested_at.isoformat(),
            }
        },
    )
    # 弱证据也必须经服务端权威入口落库：公共 PATCH 的 delivery_status 会被静默忽略，
    # 这也是"前端补登 delivered 却永远写不进去"那类回归的根因。
    updated = await service.update_task(task_id, patch, server_authoritative=True)
    logger.info(
        "P1 节点自报交付 task=%s trace_id=%s upload_state=%r evidence=acli_self_reported",
        task_id,
        getattr(updated, "trace_id", ""),
        payload.upload_state,
    )
    return _to_response(updated)


@router.post("/{task_id}/verify-archive", response_model=P1ArchiveVerifyResponse)
async def verify_p1_archive(
    task_id: UUID,
    payload: P1ArchiveVerifyRequest,
    service: LogCollectService = Depends(get_log_collect_service),
    tickets: P1TicketService = Depends(get_p1_ticket_service),
) -> P1ArchiveVerifyResponse:
    """核验 P1 直传是否真的落到了日志服务器。

    为什么必须存在：P1 的成功判据此前完全由 acli 单方面宣告
    （``upload_state=成功``），而平台连包都不留。一旦节点侧判错，就会出现
    "平台显示已交付、日志服务器上没有包，且节点已自动删包"这种不可恢复状态。

    这里只对 ``acli_direct`` 生效：P2 在分片合并阶段已有 sha256 全链路校验，
    用更弱的判据覆盖更强的结论只会制造假阳性。

    写入契约（2026-11-10 修正）：**只有核验通过才写 delivered，否定结论不写终态**。
    否定只落 ``detail.p1_archive_check`` 快照，交付状态保持原样。理由见下方实现注释：
    单次探测分不清"还没传完"与"传失败了"，而 failed 一旦写下就没有第二个写入者纠正。

    证据来源顺序（2026-11-27 修正）：先查 5888 的上传会话回执 ``/upload_progress``
    （按产物名，含 status / 收齐分片数 / 摘要 / 会话起始时间），它回答"服务端有没有
    把这个包收齐并合片"；只有拿不到会话（旧版 5888、会话已过期、端点异常）时才回退
    ``/archive_status``。原因是归档目录在上传窗口内仍挂着上一批次的旧包，只看文件
    会把"正在上传"误判成"查到旧包/没落地"（Q2026111700614、Q2026112700769）。
    """
    try:
        task = await service.get_task(task_id)
    except TaskNotFoundError as exc:
        raise _problem(TaskNotFoundError.code, "Task not found") from exc

    if task.upload_mode != "acli_direct":
        raise _problem(
            "LC-TRANSFER-003",
            "只有 P1 直传任务需要归档核验：P2 在合并阶段已做过 sha256 校验",
        )
    if not tickets.enabled:
        raise _problem(
            "LC-TRANSFER-007",
            "平台未配置 P1 票据密钥，无法向日志服务器核验归档",
        )

    filename = archive_filename_for(task.case_id)
    expected_size = payload.archive_size if payload.archive_size is not None else task.archive_size
    # 缺省按不可信处理：旧版前端不传 basis，而它写入的期望值可能来自采集早期
    # 对固定路径的 stat——同工单换模块重收时，读到的是上一批次残留包
    # （Q2026112700769：取消 vm_suspend 任务后重收 slowdisk，旧包 4.17 GiB 被
    # 当成本次期望值，新包 146 MiB 被判 size_mismatch）。只有明确标记 confirmed
    # 的体积才允许做确定性截断判定。
    expected_size_trustworthy = payload.archive_size_basis == "confirmed"

    client = SangforRelayClient(
        settings.LOG_COLLECT_RELAY_URL,
        token=settings.LOG_COLLECT_RELAY_TOKEN,
    )
    # 复核用的票据现签现用：不复用建任务时下发的那张，避免"前端拿到的票过期
    # 导致核验也一并失败"这种把两个环节耦合起来的故障模式。
    ticket = tickets.issue(task.case_id, filename)
    async with httpx.AsyncClient(timeout=httpx.Timeout(30.0, connect=10.0)) as http:
        try:
            check_source, archive, receipt_view = await _probe_p1_archive(
                client, http, filename, ticket
            )
        except httpx.HTTPError as exc:
            logger.warning("P1 归档查询失败 task=%s: %s", task_id, exc)
            raise _problem("LC-TRANSFER-007", f"查询日志服务器归档失败：{exc}") from exc

    verified, reason, archived_size, archived_at = _judge_p1_probe(
        task,
        archive=archive,
        receipt_view=receipt_view,
        expected_size=expected_size,
        expected_size_trustworthy=expected_size_trustworthy,
    )

    checked_at = datetime.now(UTC)
    # 否定观测的等待窗口必须以「第一次看到这个结论」为锚点。前端自动对账会反复
    # 调用本端点，若每次都把起点刷成 now，10 分钟窗口永远跑不完，超窗归因
    # （LC-5888-004）就永远不会出现（Q2026120301306：16 分钟仍「结果未知」）。
    prev_detail = task.detail if isinstance(task.detail, dict) else {}
    prev_check = prev_detail.get("p1_archive_check")
    prev_first = prev_check.get("first_checked_at") if isinstance(prev_check, Mapping) else None
    check = {
        "verified": verified,
        "reason": reason,
        "filename": filename,
        "stored_name": archive.get("stored_name"),
        "expected_size": expected_size,
        "expected_size_trustworthy": expected_size_trustworthy,
        "archived_size": archived_size,
        "source": check_source,
        # last_checked_at 保留「最近一次观测」的语义，供排障看探测频率；
        # checked_at 仍写本次时间以兼容既有读方（后台任务 SQL、管理端列）。
        "checked_at": checked_at.isoformat(),
        "last_checked_at": checked_at.isoformat(),
    }
    if isinstance(prev_first, str) and prev_first:
        check["first_checked_at"] = prev_first
    else:
        check["first_checked_at"] = checked_at.isoformat()
    if receipt_view is not None:
        # 回执细节必须留档：事后要能回答"当时看到的是哪个会话、收了多少片"，
        # 而不是只有一句"未核验到归档件"。
        check.update(receipt_view["meta"])
    upload_check = build_p1_upload_check(
        getattr(payload, "upload_state", None),
        getattr(payload, "upload_error", None),
        source="verify_archive",
        observed_at=checked_at,
    )
    patch = _p1_verify_patch(
        task,
        verified=verified,
        check=check,
        checked_at=checked_at,
        upload_check=upload_check,
    )

    # 交付终态只能由这个内部入口写：这是"经过独立事实核验"的权威调用，
    # 必须绕过公共 PATCH 的客户端写入拦截（single-writer）。
    await service.update_task(task_id, patch, server_authoritative=True)
    # 必须在这里提交：update_task 只 flush，事务会一直持有任务行锁；下面的内容探测
    # 用独立 session 更新同一行，会等自己的锁直到 PG idle_in_transaction 超时
    # （Q2026120100226：30 秒空转被强杀，verified=True 随事务回滚，请求收尾再抛
    # InterfaceError）。结论先落库，再取内容证据，两步各自成事务。
    await service.commit()

    # 交付核验通过后顺手补内容事实：读 5888 归档件的中央目录。
    # 用户点「重新核验」的语义因此是"把交付和内容一起复核"，而不是只翻交付状态。
    if verified:
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(30.0, connect=10.0)) as manifest_http:
                await record_log_server_manifest(
                    client,
                    manifest_http,
                    task_id=task_id,
                    case_id=task.case_id,
                    stored_name=str(check.get("stored_name") or ""),
                    expected_size=archived_size,
                    expected_hosts=_manifest_expected_hosts(
                        {"detail": task.detail, "ips": task.ips}
                    ),
                    trace_id=task.trace_id or "",
                    ticket=ticket,
                )
        except Exception:  # noqa: BLE001 - 内容证据失败不能反噬交付核验结果
            logger.exception("log_collect.manifest_after_verify_failed task=%s", task_id)

    logger.info(
        "P1 归档核验 task=%s verified=%s reason=%s source=%s expected=%s archived=%s",
        task_id,
        verified,
        reason,
        check_source,
        expected_size,
        archived_size,
    )

    return P1ArchiveVerifyResponse(
        task_id=task_id,
        verified=verified,
        reason=reason,
        filename=filename,
        expected_size=expected_size,
        archived_size=archived_size,
        archived_at=archived_at,
        target_path=archive.get("target_path"),
        # 响应回带本次核验快照。原实现引用了未定义的 `detail`（NameError → 500），
        # 「重新核验归档」按钮因此一直失败；前端会重新拉任务，但端点本身不该炸。
        detail=check,
    )


@router.get("/artifacts")
async def list_artifacts(
    case_id: str = Query(..., min_length=1, max_length=20, description="工单号"),
    limit: int = Query(20, ge=1, le=100),
    client_id: str = Depends(get_client_id),
    service: LogCollectService = Depends(get_log_collect_service),
) -> dict:
    """平台侧产物索引：回答"这单平台有没有留包、包多大、sha 是多少"。

    第一性原理：P1 是节点直传日志服务器，平台**不留副本**，所以 object_* 为 NULL；
    P2 才会有对象 key/size/sha。此前只能进容器 `ls`，导致"有没有包"无法产品化回答。
    """
    access = await require_case_data_access(case_id, client_id, service.repository.session)
    # active-client 被显式登记为该工单的接管者，可读本工单下全部任务与产物；
    # 其余身份仍按创建者隔离，防止陌生身份借共用工单号枚举他人制品。
    items, _ = await service.list_tasks(
        case_id,
        created_by=None if access["is_active_client"] else client_id,
        limit=limit,
    )
    return {
        "items": [
            {
                "task_id": str(task.task_id),
                "upload_mode": task.upload_mode,
                "object_key": task.object_key,
                "object_size": task.object_size,
                "object_sha256": task.object_sha256,
                "archive_size": task.archive_size,
                "delivery_status": task.delivery_status,
                "created_at": task.created_at,
            }
            for task in items
        ]
    }


# 建任务的能力兜底：只认桥侧最近一次真实探测，不认客户端自报。
# 30 分钟窗口是刻意限制的：probe 太旧时节点可能已升级/降级，用旧快照拦截
# 会把「刚升级好」误判成「仍不支持」；前端正常路径本来就随 create 带 probe。
_PROBE_CAPABILITY_SQL = text(
    """
    SELECT extra->>'catalog_source' AS catalog_source,
           extra->'node_modules' AS node_modules,
           extra->>'acli_version' AS acli_version
    FROM bridge_execution_logs
    WHERE case_id = :case_id
      AND event = 'log_collect.probe'
      AND node_ip = :node_ip
      AND created_at >= now() - interval '30 minutes'
    ORDER BY created_at DESC, seq DESC
    LIMIT 1
    """
)


async def _probe_capability_from_evidence(
    session: Any,
    case_id: str,
    node_ip: str,
) -> frozenset[str] | None:
    """读桥侧最近一次探测的 node_modules；读不到就降级为「能力未知」。"""
    try:
        row = (
            (
                await session.execute(
                    _PROBE_CAPABILITY_SQL,
                    {"case_id": case_id, "node_ip": node_ip},
                )
            )
            .mappings()
            .first()
        )
    except Exception as exc:  # noqa: BLE001 - 能力查询失败不能挡住建任务
        logger.warning(
            "日志收集能力快照读取失败 case_id=%s node=%s err=%s",
            case_id,
            node_ip,
            exc,
        )
        return None
    if not row:
        return None
    try:
        payload = dict(row)
    except (TypeError, ValueError):
        # 单测/异常驱动可能返回非映射对象；能力快照不可用就降级，不能 500。
        return None
    return supported_modules_from_probe(payload)


@router.get("/probes")
async def list_probes(
    case_id: str = Query(..., min_length=1, max_length=20, description="工单号"),
    limit: int = Query(20, ge=1, le=100),
    client_id: str = Depends(get_client_id),
    service: LogCollectService = Depends(get_log_collect_service),
) -> dict:
    """探测历史：把"节点清单为什么空、日志服务器为什么不可达"变成可回看的事实。

    数据源是 bridge 事件表（jsonb extra），只取下发前探测与下发两条事件。
    探测记录含节点清单、目标 IP 等敏感事实，必须与任务/产物共用同一门禁：
    此前只校验工单存在，跨租户凭单号即可枚举。
    """
    await require_case_data_access(case_id, client_id, service.repository.session)
    # 探测表没有 created_by/user_id 列，过滤条件不能凭空杜撰；
    # 越权防护完全由上面的工单级门禁承担。
    rows = (
        (
            await service.repository.session.execute(
                text(
                    "SELECT created_at, event, level, extra "
                    "FROM bridge_execution_logs "
                    "WHERE case_id = :case_id "
                    "AND event IN ('log_collect.probe', 'log_collect.create') "
                    "ORDER BY created_at DESC LIMIT :limit"
                ),
                {"case_id": case_id, "limit": limit},
            )
        )
        .mappings()
        .all()
    )
    return {"items": [dict(row) for row in rows]}


# 节点清理路径的证据查询：只认 bridge 写下的原始 progress 报告，且路径必须与
# expected_node_archive_path(case_id) 逐字节相等（SQL 先过滤，避免把任意字符串
# 拉进 Python 再判断）。
_NODE_ARCHIVE_PATH_SQL = text(
    """
    SELECT 1
    FROM bridge_execution_logs
    WHERE case_id = :case_id
      AND event = 'log_collect.progress'
      AND extra->>'archive_path' = :expected_path
    LIMIT 1
    """
)


async def _attach_node_archive_path(
    responses: list[LogCollectTaskResponse],
    session,
    case_id: str,
) -> None:
    """仅当有节点侧证据时，给响应附上可展示的节点绝对路径。

    查不到证据就保持 None，前端会明确「不提供路径」。绝不退回用
    archive_path / object_key 去拼路径——那正是会误导用户的根源
    （2026-11-06 Q2026110600940）。证据查询失败也不能让任务列表整体 500。
    """
    if not responses:
        return
    expected = expected_node_archive_path(case_id)
    if expected is None:
        return
    try:
        row = (
            await session.execute(
                _NODE_ARCHIVE_PATH_SQL,
                {"case_id": case_id, "expected_path": expected},
            )
        ).first()
    except Exception:  # noqa: BLE001 - 只读旁证，不能影响主查询
        logger.exception("节点清理路径证据查询失败 case=%s", case_id)
        return
    if row is None:
        return
    for response in responses:
        response.node_archive_path = expected


@router.get("", response_model=LogCollectTaskListResponse)
async def list_tasks(
    case_id: str = Query(..., min_length=1, max_length=20, description="工单号"),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    client_id: str = Depends(get_client_id),
    service: LogCollectService = Depends(get_log_collect_service),
):
    """按工单查询任务列表（倒序）。

    若当前身份是该工单唯一生效客户端（通过同目标 HCI SSH 接管），返回该工单下全部任务
    （支持多任务切换与手动上传归档查看）；否则按创建者隔离，防止陌生身份越权枚举。
    """
    # active-client 判定不再内联 SQL：统一复用门禁结果，避免两条口径漂移。
    access = await require_case_data_access(case_id, client_id, service.repository.session)
    items, total = await service.list_tasks(
        case_id,
        created_by=None if access["is_active_client"] else client_id,
        limit=limit,
        offset=offset,
    )
    archive_verified = await _case_archive_verified(case_id, service.repository.session)
    responses = [
        _to_response(item, case_archive_verified=archive_verified)
        for item in items
    ]
    await _attach_node_archive_path(responses, service.repository.session, case_id)
    return {"total": total, "items": responses}


@router.get("/{task_id}", response_model=LogCollectTaskResponse)
async def get_task(
    task_id: UUID,
    client_id: str = Depends(get_client_id),
    service: LogCollectService = Depends(get_log_collect_service),
):
    """查询单个任务（仅任务创建者可见）。"""
    task = await _owned_task(task_id, client_id, service)
    archive_verified = await _case_archive_verified(task.case_id, service.repository.session)
    response = _to_response(task, case_archive_verified=archive_verified)
    await _attach_node_archive_path([response], service.repository.session, task.case_id)
    return response


@router.patch("/{task_id}", response_model=LogCollectTaskResponse)
async def update_task(
    task_id: UUID,
    patch: LogCollectTaskPatch,
    client_id: str = Depends(get_client_id),
    service: LogCollectService = Depends(get_log_collect_service),
):
    """回写状态/进度/制品元数据（由前端从 bridge 轮询结果上报）。"""
    await _owned_task(task_id, client_id, service)
    try:
        task = await service.update_task(task_id, patch)
    except (InvalidTransitionError, TaskConflictError) as exc:
        raise _problem(exc.code, str(exc)) from exc
    # 失败落库后立刻补登记节点已上报的产物位置：包可能还在节点上，
    # 不登记就只能重新采集（唯一真正会丢日志的动作）。
    # 补登记失败绝不影响本次状态回写本身，故仅记日志。
    if task.status in ("failed", "cancelled"):
        try:
            recovered = await service.backfill_failed_artifact(task_id)
            if recovered is not None:
                task = recovered
        except Exception:  # noqa: BLE001 - 证据补登记是旁路，不能反噬主流程
            logger.warning(
                "artifact.backfill_failed task_id=%s trace_id=%s",
                task_id,
                getattr(task, "trace_id", ""),
                exc_info=True,
            )
    return _to_response(task)


@router.post("/{task_id}/cancel", response_model=LogCollectTaskResponse)
async def cancel_task(
    task_id: UUID,
    reason: str | None = Query(None, max_length=200),
    client_id: str = Depends(get_client_id),
    service: LogCollectService = Depends(get_log_collect_service),
):
    """标记任务取消。

    注意：本接口只改平台状态；真正终止采集必须由前端经 bridge 执行
    ``acli log_collect cancel``（会 kill 集群采集进程并删除已收集的包）。
    """
    await _owned_task(task_id, client_id, service)
    try:
        task = await service.cancel_task(task_id, reason)
    except TaskConflictError as exc:
        raise _problem(exc.code, str(exc)) from exc
    return _to_response(task)


# ── P2 段②：分块上传（控制面，经 API Gateway）────────────────────────────────


async def _owned_task(task_id: UUID, client_id: str, service: LogCollectService):
    """任务访问鉴权：允许任务创建者，或已通过同目标 HCI SSH 接管的工单唯一生效客户端。

    陌生身份统一返回 404，避免泄露任务存在性（BOLA 防护）。
    """
    try:
        task = await service.get_task(task_id)
    except TaskNotFoundError as exc:
        raise _problem(TaskNotFoundError.code, "Task not found") from exc
    if task.created_by == client_id:
        return task
    session = getattr(getattr(service, "repository", None), "session", None)
    if session is None or not await authorize_task_access(session, task, client_id):
        raise _problem(TaskNotFoundError.code, "Task not found")
    return task


@router.post("/{task_id}/deliver", response_model=DeliverResponse)
async def deliver_task(
    task_id: UUID,
    payload: DeliverRequest,
    client_id: str = Depends(get_client_id),
    service: LogCollectService = Depends(get_log_collect_service),
    upload_service: LogCollectUploadService = Depends(get_upload_service),
):
    """补交付：为节点上**已有的**包签发上传会话，不重新采集、不改采集状态。

    为什么需要独立端点
    ------------------
    交付的物理前提只有两条：节点上有完整包、平台有上传会话。
    它和"采集走到哪一步"没有因果关系，因此必须能与采集状态机解耦：
    用户真正遇到的场景是"包早就采好了，只是没传上平台"，
    而 completed 是终态且纠正会清空产物，原设计下这种任务没有任何上传入口。

    幂等与并发
    ----------
    - 已 delivered 且未 ``force``：直接回现状，不重复开会话（避免误报"又传了一次"）；
    - 正在 pulling/uploading/relaying：拒绝，避免两个页面同时点导致互相 abort；
    - 会话大小不一致（LC-TRANSFER-004）：**自动 abort 后重建**。
      原实现把这个 409 抛给前端且前端从不 abort，会话就此死锁、只能重启整轮。
      重建是安全的：本端点代表用户的明确交付意图，此刻不存在"另一个上传正在进行"。
    """
    task = await _owned_task(task_id, client_id, service)

    if task.delivery_status == "delivered" and not payload.force:
        # 交付成功时 ``complete()`` 已把分片会话清掉（delete_multipart），
        # 因此这里查会话**失败是正常终态**，不是错误：
        # 2026-12-04 实测已交付任务走本分支会抛 UploadSessionNotFoundError，
        # 被兜底成 500 INTERNAL_ERROR，前端续签与用户重试都会看到"服务内部错误"。
        # 幂等短路的语义只有一条——"已经交付了"——没有会话时给空上传信息即可。
        try:
            upload = await upload_service.status(task_id)
        except UploadSessionNotFoundError:
            # 字段必须齐全才能构造 UploadInitResponse：这里表达的是"没有可续传的
            # 会话"，因此分片计数一律为 0，而不是留空让 Pydantic 校验失败。
            upload = {
                "upload_id": str(task_id),
                "chunk_size": upload_service.chunk_size,
                "part_count": 0,
                "total_size": int(task.archive_size or 0),
                "uploaded_parts": [],
                "missing_parts": [],
                "delivery_epoch": 0,
            }
        return DeliverResponse(
            already_delivered=True,
            delivery_status=task.delivery_status,
            delivery_attempts=task.delivery_attempts or 0,
            # 已交付时故意不签发令牌：这是幂等短路，不该再给出"可以继续传"的凭据。
            # 用 dict 覆盖而不是同名关键字，避免 status() 也返回 token 后触发
            # "got multiple values for keyword argument"。
            upload=UploadInitResponse(**{**upload, "upload_token": ""}),
            source_path=task.archive_path or payload.source_path,
        )

    if task.delivery_status in {"pulling", "uploading", "relaying"}:
        raise _problem(
            "LC-PLATFORM-009",
            f"该任务正在交付中（{task.delivery_status}），请等待当前进度结束",
        )

    # ── 几何与内容未变：**原代际复用**，绝不推进 epoch ──────────────────────
    #
    # 第一性原理：代际是 fencing token，它要隔离的是"不同的字节序列"，
    # 不是"用户点了几次按钮"。旧实现对每次 /deliver 都 epoch+1，从而把
    # 正在上传的那个作业的令牌当场作废：
    # 2026-12-04 Q2026120400084 02:54，分片 286 收到 401，桥报
    # "上传令牌失效"，前端立刻按 needs_reauth 判死并提示"请重新连接 SSH"。
    # 而 bridge 侧作业其实一直在跑（285→444 片），作废的只是令牌——
    # 同一动作重复三次，白传 285 片（≈2.28 GiB）。
    #
    # 复用条件必须同时满足：同一份包（大小 + 内容指纹）+ 尚未交付完成。
    # force=True 表示用户明确要求"换一份重传"，此时才允许推进代际。
    if not payload.force:
        reusable = upload_service.reusable_session(
            task_id,
            total_size=payload.total_size,
            archive_fingerprint=payload.archive_fingerprint,
        )
        if reusable is not None:
            logger.info(
                "delivery.session_reused_no_epoch_bump task_id=%s trace_id=%s epoch=%s uploaded=%s/%s",
                task_id,
                task.trace_id,
                reusable.get("delivery_epoch"),
                len(reusable.get("uploaded_parts") or []),
                reusable.get("part_count"),
            )
            # 不能调 begin_delivery：那会把 delivery_attempts 再 +1，
            # 让下一次的 epoch 计算继续漂移。这里只登记"仍在交付中"这一事实。
            return DeliverResponse(
                already_delivered=False,
                delivery_status=task.delivery_status,
                delivery_attempts=task.delivery_attempts or 0,
                upload=UploadInitResponse(**reusable),
                source_path=payload.source_path or task.archive_path,
            )

    # 会话代际：服务端单调递增，作为 fencing token 编入上传令牌。
    # 用户每次明确表达交付意图（含重新采集后重签）都会推进代际，旧作业的
    # 令牌与分片在新会话里一律失效，不会混进新包的字节序列。
    # 下界取「既有会话代际」与「尝试次数」的较大值：复用路径会让代际停留不动，
    # 只按 attempts 计算可能算出与既有会话相同的值，使 fencing 静默失效。
    epoch = max(upload_service.session_epoch(task_id), int(task.delivery_attempts or 0)) + 1
    init_kwargs = dict(
        total_size=payload.total_size,
        expected_sha256=payload.expected_sha256,
        archive_fingerprint=payload.archive_fingerprint,
        delivery_epoch=epoch,
    )
    try:
        upload = await upload_service.init(task, **init_kwargs)
    except LogCollectUploadError as exc:
        if getattr(exc, "status", None) != 409:
            raise _upload_problem(exc) from exc
        # 409 = 源包内容/大小/代际已变化。自动作废旧会话并按新基线重建，
        # 不把死锁抛给用户；分片几何在 init 时冻结，旧分片继续传必然每片失败。
        logger.warning(
            "delivery.session_rebuilt task_id=%s trace_id=%s epoch=%s detail=%s",
            task_id,
            task.trace_id,
            epoch,
            exc,
        )
        await upload_service.abort(task_id)
        try:
            upload = await upload_service.init(task, **init_kwargs)
        except LogCollectUploadError as retry_exc:
            raise _upload_problem(retry_exc) from retry_exc

    task = await service.begin_delivery(task_id)
    return DeliverResponse(
        already_delivered=False,
        delivery_status=task.delivery_status,
        delivery_attempts=task.delivery_attempts or 0,
        upload=UploadInitResponse(**upload),
        source_path=payload.source_path or task.archive_path,
    )


@router.post("/{task_id}/uploads", response_model=UploadInitResponse)
async def init_upload(
    task_id: UUID,
    payload: UploadInitRequest,
    client_id: str = Depends(get_client_id),
    service: LogCollectService = Depends(get_log_collect_service),
    upload_service: LogCollectUploadService = Depends(get_upload_service),
):
    """初始化上传会话。

    幂等：同一任务重复调用返回既有会话与已传分片，客户端据此跳过已传部分；
    若声明的总大小与既有会话不一致则 409，要求显式 abort 后重建，避免续传出错包。
    """
    task = await _owned_task(task_id, client_id, service)
    try:
        return await upload_service.init(
            task,
            total_size=payload.total_size,
            expected_sha256=payload.expected_sha256,
            archive_fingerprint=payload.archive_fingerprint,
        )
    except LogCollectUploadError as exc:
        raise _upload_problem(exc) from exc


@router.get("/{task_id}/uploads", response_model=UploadStatusResponse)
async def get_upload_status(
    task_id: UUID,
    client_id: str = Depends(get_client_id),
    service: LogCollectService = Depends(get_log_collect_service),
    upload_service: LogCollectUploadService = Depends(get_upload_service),
):
    """查询已上传分片，供断点续传使用。"""
    await _owned_task(task_id, client_id, service)
    try:
        return await upload_service.status(task_id)
    except LogCollectUploadError as exc:
        raise _upload_problem(exc) from exc


@router.post("/{task_id}/uploads/complete", response_model=UploadCompleteResponse)
async def complete_upload(
    task_id: UUID,
    payload: UploadCompleteRequest,
    client_id: str = Depends(get_client_id),
    service: LogCollectService = Depends(get_log_collect_service),
    upload_service: LogCollectUploadService = Depends(get_upload_service),
):
    """流式合并分片并落库制品元数据。

    只更新 ``archive_path/archive_size/archive_sha256``，不改变任务状态：
    状态跃迁由前端在 P2 各阶段显式 PATCH，避免与状态机互相覆盖。
    """
    task = await _owned_task(task_id, client_id, service)
    try:
        return await upload_service.complete(
            task,
            parts=payload.parts,
            declared_sha256=payload.sha256,
            declared_size=payload.size,
        )
    except LogCollectUploadError as exc:
        raise _upload_problem(exc) from exc


@router.post("/{task_id}/uploads/abort", status_code=204)
async def abort_upload(
    task_id: UUID,
    client_id: str = Depends(get_client_id),
    service: LogCollectService = Depends(get_log_collect_service),
    upload_service: LogCollectUploadService = Depends(get_upload_service),
) -> None:
    """中止上传并清理临时分片（不触碰已合并的成品）。"""
    await _owned_task(task_id, client_id, service)
    await upload_service.abort(task_id)


# ── P2 段③：代传 5888 日志服务器（异步长任务）─────────────────────────────────


@router.post("/{task_id}/relay", status_code=202)
async def start_relay(
    task_id: UUID,
    force: bool = Query(False, description="仅当上一进程崩溃导致 relay_status 卡在 running 时使用"),
    client_id: str = Depends(get_client_id),
    service: LogCollectService = Depends(get_log_collect_service),
    relay_service: LogCollectRelayService = Depends(get_relay_service),
):
    """启动代传。

    幂等：只有把 ``relay_status`` 从非 running 改成 running 的调用者才会真正执行，
    因此重复点击或前端重试不会产生两个并发上传（20 GiB 重传代价过高）。
    """
    task = await _owned_task(task_id, client_id, service)
    if not task.archive_path:
        raise _problem("LC-TRANSFER-001", "平台尚无制品，无法代传")

    started = await relay_service.trigger(task_id, force=force)
    if started:
        _spawn_relay(relay_service, task_id)
    return {
        "task_id": str(task_id),
        "started": started,
        "relay_status": "running" if started else task.relay_status,
    }


@router.get("/{task_id}/relay")
async def get_relay_status(
    task_id: UUID,
    client_id: str = Depends(get_client_id),
    service: LogCollectService = Depends(get_log_collect_service),
    relay_service: LogCollectRelayService = Depends(get_relay_service),
):
    """查询代传状态与断点位置（供前端展示与人工重试判断）。"""
    await _owned_task(task_id, client_id, service)
    snapshot = await relay_service.snapshot(task_id)
    if snapshot is None:
        raise _problem(TaskNotFoundError.code, "Task not found")
    return snapshot


# ── 对象数据面：直连 case-service，绕过 API Gateway 的体积限制 ────────────────

upload_router = APIRouter(prefix="/api/direct/log-collect-uploads", tags=["log-collect-upload"])


@upload_router.put("/{task_id}/parts/{part_number}", response_model=UploadPartResponse)
async def upload_part_direct(
    task_id: UUID,
    part_number: int,
    request: Request,
    upload_token: str = Header(alias="X-Upload-Token", min_length=8, max_length=256),
    part_sha256: str | None = Header(default=None, alias="X-Part-SHA256", pattern=r"^[0-9a-f]{64}$"),
    upload_service: LogCollectUploadService = Depends(get_upload_service),
):
    """流式写入单个分片。

    该路径**不得**配置到 API Gateway：网关默认 1 MiB、豁免 10 MiB，
    而分片为 8 MiB（LOG_COLLECT_CHUNK_SIZE_BYTES，已在 10 MiB 豁免内，但仍应
    直连 case-service 以避免豁免额度被其它路由挤占）。鉴权改用 init 签发的
    短期 token（绑定 task_id）。
    """
    if not upload_service.verify_token(str(task_id), upload_token):
        raise HTTPException(
            status_code=401,
            detail=build_problem("LC-TRANSFER-004", "上传 token 无效或已过期"),
        )
    try:
        return await upload_service.record_part(
            task_id,
            part_number=part_number,
            chunks=request.stream(),
            claimed_sha256=part_sha256,
        )
    except LogCollectUploadError as exc:
        raise _upload_problem(exc) from exc


@upload_router.post("/{task_id}/complete", response_model=UploadCompleteResponse)
async def complete_upload_direct(
    task_id: UUID,
    payload: UploadCompleteRequest,
    upload_token: str = Header(alias="X-Upload-Token", min_length=8, max_length=256),
    service: LogCollectService = Depends(get_log_collect_service),
    upload_service: LogCollectUploadService = Depends(get_upload_service),
    relay_service: LogCollectRelayService = Depends(get_relay_service),
):
    """数据面收尾：bridge 用上传令牌合并分片，并自动触发代传。

    为什么必须由 bridge 收尾：交付作业化后，前端可能早已关闭页面；
    「合并 + 代传」不能再是整条链里唯一依赖浏览器的一步。

    鉴权：令牌在 init 时已绑定 task_id（见 verify_token），因此不需要客户身份，
    也不能跨任务使用——这比带客户 Cookie 更安全，且能在浏览器缺席时工作。
    """
    if not upload_service.verify_token(str(task_id), upload_token):
        raise HTTPException(
            status_code=401,
            detail=build_problem("LC-TRANSFER-004", "上传 token 无效或已过期"),
        )
    try:
        task = await service.get_task(task_id)
    except TaskNotFoundError as exc:
        raise _problem(TaskNotFoundError.code, "Task not found") from exc
    try:
        result = await upload_service.complete(
            task,
            parts=payload.parts,
            declared_sha256=payload.sha256,
            declared_size=payload.size,
        )
    except LogCollectUploadError as exc:
        raise _upload_problem(exc) from exc

    # 合并成功即启动代传：trigger 内部幂等（只有把 relay_status 从非 running 改成
    # running 的调用者才真正执行），因此重复 complete 不会重复代传。
    # 前置条件：complete 内部必须已把 archive_* **提交**（不能只 flush）——
    # trigger 是另一个 session 对同一行的 UPDATE，本事务若仍持行锁，
    # 两者互等成死锁，30s 后被 idle_in_transaction_session_timeout 强杀，
    # 表现为"元数据回滚 + relay 读到空 archive_path"（Q2026101500828）。
    started = await relay_service.trigger(task_id)
    if started:
        _spawn_relay(relay_service, task_id)
    return result
