"""工单级日志收集控制面 API：入口全链路快检（/sync-entry）、多客户端接管（/takeover）与客户端列表（/clients）。

职责边界：
- custom-ui 在用户输入工单点击确定后，首先调用 ``POST /api/log-collect/cases/{case_id}/sync-entry``
  完成 HTP ↔ log-server 全链路对账并拉取权威任务列表与客户端信息；
- 当用户在其他浏览器或设备登录同一目标 HCI 的 SSH 后，调用 ``POST /api/log-collect/cases/{case_id}/takeover``
  原子切换唯一生效客户端并递增 ``client_epoch``；
- 所有接口经网关重签 ``X-Client-ID``，透传唯一调用链 ``X-Trace-ID``。
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime
from typing import Any, Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel, Field
from shared.database.postgres import DatabaseManager
from shared.observability.otel import get_current_trace_id
from shared.security.case_access import resolve_data_access
from sqlalchemy import select, text

from ..models.log_collect import LogCollectTask
from ..repositories.log_collect_repo import LogCollectTaskRepository
from ..schemas.log_collect import ACTIVE_STATUSES, LogCollectTaskResponse, UploadInitResponse
from ..security.auth import get_client_id, require_case_data_access
from ..services.log_collect_evidence_service import LogCollectEvidenceTicket
from ..services.log_collect_reconcile_service import (
    LogCollectReconcileService,
    is_task_ended,
    validate_case_id_str,
    verify_ssh_host_for_takeover,
)
from ..services.log_collect_upload_service import LogCollectUploadError, LogCollectUploadService
from ..services.operation_audit import write_operation_audit
from .log_collect import (
    _attach_node_archive_path,
    _case_archive_verified,
    _problem,
    _to_response,
    get_upload_storage,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/log-collect/cases", tags=["log-collect-cases"])
database_manager: DatabaseManager | None = None


def set_database_manager(db_manager: DatabaseManager) -> None:
    """注入数据库管理器（由 main.py 调用）。"""
    global database_manager
    database_manager = db_manager


async def _get_session(request: Request):
    db_mgr = database_manager or getattr(request.app.state, "database_manager", None)
    if not db_mgr:
        raise _problem("LC-PLATFORM-006", "Database not initialized")
    async for session in db_mgr.get_session():
        yield session


class CaseSyncEntryRequest(BaseModel):
    """工单入口快检请求体（可选附带 SSH 验真信息以同步登记客户端）。"""

    ssh_host: str | None = Field(default=None, max_length=128)
    ssh_port: int | None = Field(default=None, ge=1, le=65535)
    ssh_user: str | None = Field(default=None, max_length=64)
    ssh_verified: bool = Field(default=False, description="本地 bridge 是否已成功建立目标 HCI SSH 会话")
    bridge_version: str | None = Field(default=None, max_length=64)


class CaseTakeoverRequest(BaseModel):
    """多客户端接管请求：必须由已成功登录目标 HCI 的 SSH 会话发起。"""

    ssh_host: str = Field(min_length=1, max_length=128, description="已登录的目标 HCI 主机地址")
    ssh_port: int | None = Field(default=22, ge=1, le=65535)
    ssh_user: str = Field(min_length=1, max_length=64, description="SSH 登录用户名")
    ssh_verified: Literal[True] = Field(description="必须已通过 SSH 登录验真才允许接管")
    bridge_version: str | None = Field(default=None, max_length=64)
    probe_host_ips: list[str] | None = Field(
        default=None,
        max_length=200,
        description="可选：当前 SSH 会话实时探测到的集群节点 IP 列表，用于无桥日志窗口交叉核验",
    )
    acli_version: str | None = Field(
        default=None,
        max_length=64,
        description="可选：当前 SSH 会话探测到的 acli 版本号，用于交叉核验",
    )


class CaseClientInfo(BaseModel):
    """工单关联客户端信息。"""

    client_id: str
    client_epoch: int
    is_active: bool
    ssh_host: str | None = None
    ssh_port: int | None = None
    ssh_user: str | None = None
    bridge_version: str | None = None
    user_agent: str | None = None
    client_ip: str | None = None
    takeover_reason: str | None = None
    trace_id: str | None = None
    last_seen_at: str | None = None
    created_at: str | None = None


class CaseSyncEntryResponse(BaseModel):
    """工单入口全链路快检响应。"""

    case_id: str
    case_exists: bool
    case_state: Literal["blank", "running", "ended"]
    checked_at: datetime
    log_server_status: str
    needs_node_probe: bool = False
    reconcile: dict[str, int] = Field(default_factory=dict)
    active_client: CaseClientInfo | None = None
    clients: list[CaseClientInfo] = Field(default_factory=list)
    is_active_client: bool = False
    requires_takeover: bool = Field(
        default=False,
        description="跨客户端访问日志壳工单且尚未接管时为 true；此时隐藏任务明细与节点拓扑防信息泄露",
    )
    active_task_evidence_ticket: str | None = Field(
        default=None,
        description="当当前客户端为唯一生效客户端且存在进行中任务时，签发给 bridge 持续上报的证据票据",
    )
    tasks: list[LogCollectTaskResponse] = Field(default_factory=list)
    summary: dict[str, int] = Field(default_factory=dict)
    trace_id: str


class CaseTakeoverResponse(BaseModel):
    """多客户端接管响应。"""

    case_id: str
    client_epoch: int
    active_client: CaseClientInfo | None = None
    clients: list[CaseClientInfo] = Field(default_factory=list)
    active_task_evidence_ticket: str | None = None
    trace_id: str


class CaseClientsResponse(BaseModel):
    """工单客户端列表响应。"""

    case_id: str
    active_client: CaseClientInfo | None = None
    clients: list[CaseClientInfo] = Field(default_factory=list)
    is_active_client: bool = False


def _resolve_trace_id(x_trace_id: str | None, x_request_id: str | None) -> str:
    return (x_trace_id or x_request_id or get_current_trace_id() or "").strip()


def _issue_active_ticket(
    tasks: list[Any],
    *,
    is_active_client: bool,
    client_id: str,
    client_epoch: int | None,
) -> str | None:
    """仅为当前唯一生效客户端签发活跃任务的直连上报票据（绑定身份与 epoch）。"""
    if not is_active_client:
        return None
    active_task = next((t for t in tasks if not is_task_ended(t)), None)
    if active_task is None:
        return None
    return LogCollectEvidenceTicket().issue(
        str(active_task.task_id),
        client_id=client_id,
        client_epoch=client_epoch,
    )


@router.post("/{case_id}/sync-entry", response_model=CaseSyncEntryResponse)
async def sync_case_entry(
    case_id: str,
    request: Request,
    payload: CaseSyncEntryRequest | None = None,
    x_trace_id: str | None = Header(default=None, alias="X-Trace-ID"),
    x_request_id: str | None = Header(default=None, alias="X-Request-ID"),
    client_id: str = Depends(get_client_id),
    session=Depends(_get_session),
) -> CaseSyncEntryResponse:
    """工单入口全链路快检：对账 HTP 与 log-server，自动补录手动归档并转正已归档任务。"""
    try:
        validated_case_id = validate_case_id_str(case_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    body = payload or CaseSyncEntryRequest()
    trace_id = _resolve_trace_id(x_trace_id, x_request_id)
    db_mgr = database_manager or getattr(request.app.state, "database_manager", None)
    reconcile_service = LogCollectReconcileService(
        session,
        audit_session_factory=db_mgr.async_session_factory if db_mgr else None,
    )

    access = await resolve_data_access(session, validated_case_id, client_id)
    caller_authorized = True
    if access["exists"]:
        caller_authorized = bool(
            access["data_access"]
            or await reconcile_service.is_client_active_or_owner(validated_case_id, client_id)
        )
        # 非壳工单（正式排障对话工单）严禁跨客户端访问，按全站防枚举口径返回 404
        if not access["shell_case"] and not caller_authorized:
            raise HTTPException(status_code=404, detail="Case not found")

    result = await reconcile_service.sync_case_entry(
        validated_case_id,
        client_id,
        ssh_host=body.ssh_host,
        ssh_port=body.ssh_port,
        ssh_user=body.ssh_user,
        ssh_verified=body.ssh_verified,
        bridge_version=body.bridge_version,
        user_agent=request.headers.get("User-Agent"),
        client_ip=request.headers.get("X-Forwarded-For") or (request.client.host if request.client else None),
        allow_client_upsert=caller_authorized,
        trace_id=trace_id or None,
    )

    # 跨客户端访问日志壳工单且尚未接管：仅返回脱敏摘要与 requires_takeover=True，
    # 绝不暴露 origin_node_ip / 任务明细 / 客户端 IP，切断先偷看 IP 再伪造接管的攻击链。
    if access["exists"] and not caller_authorized:
        return CaseSyncEntryResponse(
            case_id=result["case_id"],
            case_exists=result["case_exists"],
            case_state=result["case_state"],
            checked_at=result["checked_at"],
            log_server_status=result["log_server_status"],
            needs_node_probe=False,
            reconcile=result["reconcile"],
            active_client=None,
            clients=[],
            is_active_client=False,
            requires_takeover=True,
            active_task_evidence_ticket=None,
            tasks=[],
            summary=result["summary"],
            trace_id=result["trace_id"],
        )

    tasks = result["tasks"]
    archive_verified = await _case_archive_verified(validated_case_id, session) if tasks else False
    task_responses = [
        _to_response(item, case_archive_verified=archive_verified)
        for item in tasks
    ]
    if task_responses:
        await _attach_node_archive_path(task_responses, session, validated_case_id)

    active_client = result["active_client"]
    active_ticket = _issue_active_ticket(
        tasks,
        is_active_client=bool(result["is_active_client"]),
        client_id=client_id,
        client_epoch=int(active_client["client_epoch"]) if active_client else None,
    )

    return CaseSyncEntryResponse(
        case_id=result["case_id"],
        case_exists=result["case_exists"],
        case_state=result["case_state"],
        checked_at=result["checked_at"],
        log_server_status=result["log_server_status"],
        needs_node_probe=result["needs_node_probe"],
        reconcile=result["reconcile"],
        active_client=CaseClientInfo(**result["active_client"]) if result["active_client"] else None,
        clients=[CaseClientInfo(**c) for c in result["clients"]],
        is_active_client=result["is_active_client"],
        requires_takeover=False,
        active_task_evidence_ticket=active_ticket,
        tasks=task_responses,
        summary=result["summary"],
        trace_id=result["trace_id"],
    )


@router.post("/{case_id}/takeover", response_model=CaseTakeoverResponse)
async def takeover_case(
    case_id: str,
    payload: CaseTakeoverRequest,
    request: Request,
    x_trace_id: str | None = Header(default=None, alias="X-Trace-ID"),
    x_request_id: str | None = Header(default=None, alias="X-Request-ID"),
    client_id: str = Depends(get_client_id),
    session=Depends(_get_session),
) -> CaseTakeoverResponse:
    """多客户端接管：校验工单访问门禁、目标 HCI 集群节点与桥接留痕后，原子切换唯一生效客户端并递增 epoch。"""
    try:
        validated_case_id = validate_case_id_str(case_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    access = await resolve_data_access(session, validated_case_id, client_id)
    if not access["exists"]:
        raise HTTPException(status_code=404, detail="Case not found")
    # 正式对话工单（非壳工单）仅允许归属者本人操作，严禁跨客户端接管
    if not access["shell_case"] and not access["owned"]:
        raise HTTPException(status_code=404, detail="Case not found")

    db_mgr = database_manager or getattr(request.app.state, "database_manager", None)
    reconcile_service = LogCollectReconcileService(
        session,
        audit_session_factory=db_mgr.async_session_factory if db_mgr else None,
    )
    tasks, _ = await reconcile_service.task_repo.list_by_case(
        validated_case_id, created_by=None, limit=100, offset=0
    )
    host_ok, reason = verify_ssh_host_for_takeover(payload.ssh_host, tasks)
    if not host_ok:
        raise HTTPException(status_code=403, detail=reason)

    caller_authorized = bool(
        access["data_access"]
        or await reconcile_service.is_client_active_or_owner(validated_case_id, client_id)
    )
    if not caller_authorized:
        evidence_ok, evidence_reason = await reconcile_service.verify_bridge_ssh_evidence(
            validated_case_id,
            client_id,
            payload.ssh_host,
            tasks,
            probe_host_ips=payload.probe_host_ips,
            acli_version=payload.acli_version,
        )
        if not evidence_ok:
            raise HTTPException(status_code=403, detail=evidence_reason)

    trace_id = _resolve_trace_id(x_trace_id, x_request_id)
    active_client, clients, epoch = await reconcile_service.upsert_client(
        validated_case_id,
        client_id,
        make_active=True,
        ssh_host=payload.ssh_host,
        ssh_port=payload.ssh_port,
        ssh_user=payload.ssh_user,
        bridge_version=payload.bridge_version,
        user_agent=request.headers.get("User-Agent"),
        client_ip=request.headers.get("X-Forwarded-For") or (request.client.host if request.client else None),
        reason="ssh_verified_takeover",
        trace_id=trace_id or None,
    )
    active_ticket = _issue_active_ticket(
        tasks,
        is_active_client=True,
        client_id=client_id,
        client_epoch=epoch,
    )
    return CaseTakeoverResponse(
        case_id=validated_case_id,
        client_epoch=epoch,
        active_client=CaseClientInfo(**active_client) if active_client else None,
        clients=[CaseClientInfo(**c) for c in clients],
        active_task_evidence_ticket=active_ticket,
        trace_id=(active_client or {}).get("trace_id") or trace_id,
    )


@router.get("/{case_id}/clients", response_model=CaseClientsResponse)
async def get_case_clients(
    case_id: str,
    client_id: str = Depends(get_client_id),
    session=Depends(_get_session),
) -> CaseClientsResponse:
    """查询工单对接过的全部客户端与当前唯一生效客户端。"""
    try:
        validated_case_id = validate_case_id_str(case_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    reconcile_service = LogCollectReconcileService(session)
    authorized = await reconcile_service.is_client_active_or_owner(validated_case_id, client_id)
    if not authorized:
        # 校验是否历史登记过该工单客户端
        seen = await session.execute(
            text(
                """
                SELECT 1 FROM case_log_collect_client
                WHERE case_id = :cid AND client_id = :client_id
                LIMIT 1
                """
            ),
            {"cid": validated_case_id, "client_id": client_id},
        )
        if seen.first() is None:
            raise HTTPException(status_code=404, detail="Case not found")

    active_client, clients = await reconcile_service.list_case_clients(validated_case_id)
    return CaseClientsResponse(
        case_id=validated_case_id,
        active_client=CaseClientInfo(**active_client) if active_client else None,
        clients=[CaseClientInfo(**c) for c in clients],
        is_active_client=bool(active_client and active_client["client_id"] == client_id),
    )


# ── 平台页面本地上传：客户不接触票据，票据由平台内部签发 ──────────────────────
#
# 第一性原理：5888 写口只认 p1.v1. 票据，而客户手里只有本地 Q<工单号>.zip，
# 没有任何可信渠道拿到票据。因此唯一合法形态是「浏览器 → 平台 → 5888」：
# 平台先校验工单访问权限，再把本地包经既有分片数据面收进平台对象，
# 由既有 relay 链路内部签票据代传；大文件 sha256 在服务端合片时流式计算。
# 刻意不新增任何匿名/全局 token 写口，也不要求客户粘贴票据。


class ManualUploadInitRequest(BaseModel):
    """平台页面上传的初始化请求：只带物理事实，不带凭据。"""

    filename: str = Field(min_length=1, max_length=64, description="本地包名，必须严格等于 <工单号>.zip")
    total_size: int = Field(gt=0, description="本地包字节数，由浏览器 File.size 给出")


class ManualUploadInitResponse(BaseModel):
    task_id: str
    filename: str
    total_size: int
    upload: UploadInitResponse
    reused: bool = Field(default=False, description="true=复用既有未完成上传会话")


@router.post("/{case_id}/manual-upload", response_model=ManualUploadInitResponse)
async def init_manual_upload(
    case_id: str,
    payload: ManualUploadInitRequest,
    request: Request,
    client_id: str = Depends(get_client_id),
    session=Depends(_get_session),
) -> ManualUploadInitResponse:
    """为本地日志包签发平台数据面上传会话（不含任何票据给客户）。

    硬约束：
    1. 必须先过 ``require_case_data_access``，无授权与不存在一律 404；
    2. 包名必须严格等于 ``<工单号>.zip``，与 5888 命名契约逐字节一致；
    3. 同工单已有非手工采集任务时拒绝，避免撞 ``uq_log_collect_task_active_case``；
    4. 已有手工上传会话且体积一致时幂等复用，体积不一致明确拒绝而非静默混包。
    """
    try:
        validated_case_id = validate_case_id_str(case_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await require_case_data_access(validated_case_id, client_id, session)

    filename = (payload.filename or "").strip()
    expected_name = f"{validated_case_id}.zip"
    if filename != expected_name:
        raise HTTPException(status_code=422, detail=f"本地包名必须与工单号一致：{expected_name}")

    repo = LogCollectTaskRepository(session)
    storage = get_upload_storage()
    upload_service = LogCollectUploadService(repo, storage)

    # 只查本工单由平台页面发起的手工上传任务；历史 5888 Web 手工归档任务不复用。
    claimed = await session.execute(
        select(LogCollectTask)
        .where(LogCollectTask.case_id == validated_case_id)
        .where(LogCollectTask.task_source == "manual_log_server")
        .where(LogCollectTask.detail["manual_upload"].astext == "true")
        .order_by(LogCollectTask.created_at.desc())
    )
    manual_tasks = list(claimed.scalars().all())
    active_manual = next((task for task in manual_tasks if task.status in ACTIVE_STATUSES), None)

    # 活跃任务唯一索引是数据库级事实：任何其它活跃任务都必须先结束，不能靠运气插入。
    active = await repo.get_active_by_case(validated_case_id)
    if active is not None and (active_manual is None or str(active.task_id) != str(active_manual.task_id)):
        raise HTTPException(
            status_code=409,
            detail="该工单已有进行中的日志收集任务，请先完成或取消后再上传本地日志包",
        )

    reused = False
    if active_manual is not None:
        meta = storage.read_meta(str(active_manual.task_id)) or {}
        existing_size = int(meta.get("total_size") or 0)
        if existing_size and existing_size != payload.total_size:
            raise HTTPException(
                status_code=409,
                detail=f"已有上传会话的包大小为 {existing_size} 字节，与本次 {payload.total_size} 字节不一致；请取消原任务后重试",
            )
        try:
            upload = await upload_service.status(active_manual.task_id)
        except LogCollectUploadError:
            # 会话元数据已过期（临时目录被清理）：按本次基线原地重建，不新建任务。
            upload = await upload_service.init(
                active_manual,
                total_size=payload.total_size,
                expected_sha256=None,
            )
        task_id = active_manual.task_id
        trace_id = active_manual.trace_id
        reused = True
    else:
        today = datetime.now(UTC).date()
        task = LogCollectTask(
            case_id=validated_case_id,
            # NOT NULL 字段只能落占位值；detail 必须显式声明"采集参数不可知"，
            # 否则统计会把 0.0.0.0 / 空数组当成真实采集目标（与手工归档补录同口径）。
            origin_node_ip="0.0.0.0",
            modules=[],
            date_from=today,
            date_to=today,
            ips=[],
            status="pending",
            progress=0,
            upload_mode="bridge_relay",
            task_source="manual_log_server",
            current_stage="S5",
            detail={
                "manual_upload": True,
                "upload_source": "platform_manual",
                "filename": filename,
                "collection_window_unknown": True,
                "origin_node_ip_unknown": True,
                "targets_unknown": True,
                "params_note": "平台页面上传的本地日志包，未经平台下发采集，采集时间/节点/模块不可知，不做猜测",
            },
            created_by=client_id,
            trace_id=get_current_trace_id() or f"lc-manual-{uuid4().hex[:16]}",
        )
        await repo.create(task)
        upload = await upload_service.init(
            task,
            total_size=payload.total_size,
            expected_sha256=None,
        )
        task_id = task.task_id
        trace_id = task.trace_id

    # 任务行与会话元数据必须一起落盘：浏览器下一步就会拿 token 直连数据面。
    await session.commit()

    try:
        await write_operation_audit(
            database_manager.async_session_factory if database_manager else None,
            action="log_collect.manual_upload_init",
            resource_type="log_collect_task",
            resource_id=str(task_id),
            details={
                "case_id": validated_case_id,
                "filename": filename,
                "total_size": payload.total_size,
                "chunk_size": upload.get("chunk_size"),
                "part_count": upload.get("part_count"),
                "reused": reused,
            },
            trace_id=trace_id,
        )
    except Exception:  # noqa: BLE001 - 审计失败不能阻断上传
        logger.warning("平台页面上传审计写入失败 task=%s", task_id, exc_info=True)

    return ManualUploadInitResponse(
        task_id=str(task_id),
        filename=filename,
        total_size=payload.total_size,
        upload=UploadInitResponse(**upload),
        reused=reused,
    )
