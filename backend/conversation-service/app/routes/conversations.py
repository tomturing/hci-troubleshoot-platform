"""
Conversation Routes - 对话API路由 (v2.0 多类型AI助手)
"""

import asyncio
import contextlib
import json
import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from shared.clients import AIAssistantRegistry, KBClient, SchedulerClient
from shared.database.postgres import DatabaseManager
from shared.models.schemas import MessageCreate, MessageResponse
from shared.observability.logger import get_logger
from shared.observability.metrics import SSE_KEEPALIVE_TOTAL
from shared.utils.exceptions import AIStreamError, ErrorCode, ExternalServiceError

from ..config import settings
from ..repositories.conversation_repo import ConversationRepository
from ..security.auth import (
    check_request_size,
    require_admin_token,
    sanitize_message_content,
    verify_case_ownership,
    verify_conversation_ownership,
)
from ..services.agent_client import AgentClient
from ..services.conversation_service import ConversationService
from ..services.environment_client import EnvironmentClient
from ..services.simulation_context_client import SimulationContextClient

router = APIRouter(prefix="/api/conversations", tags=["conversations"])
logger = get_logger("conversation-routes")

# ─────────────────────────────────────────────────────────────────────────────
# SSE 空闲保活：长耗时诊断期间反向代理（nginx proxy_read_timeout=300s）会因 SSE 无字节
# 输出而掐断连接，导致前端 network error。此处以 SSE 注释行（':' 开头）周期推送心跳，
# 浏览器 EventSource / 前端解析器自动忽略注释行，不进入业务事件。
# ─────────────────────────────────────────────────────────────────────────────

_SSE_KEEPALIVE_SENTINEL = object()
_SSE_QUEUE_CAPACITY = 128


async def _sse_keepalive_feed(source, queue: asyncio.Queue) -> None:
    """将源 SSE 流逐块送入队列，源结束后放入哨兵标记。"""
    try:
        async for chunk in source:
            await queue.put(chunk)
    except asyncio.CancelledError:
        # 取消时队列可能已满，不能在 finally 中继续等待写入哨兵。
        raise
    except Exception as exc:
        await queue.put(exc)
    else:
        await queue.put(_SSE_KEEPALIVE_SENTINEL)
    finally:
        # 取消可能发生在 queue.put，源生成器仍停在 yield，需显式关闭。
        close = getattr(source, "aclose", None)
        if close is not None:
            await close()


async def _sse_keepalive_beat(queue: asyncio.Queue, interval: float, stream: str) -> None:
    """周期向队列推送 SSE 注释行（心跳），避免反向代理因空闲掐断长连接。"""
    seq = 0
    try:
        while True:
            await asyncio.sleep(interval)
            seq += 1
            SSE_KEEPALIVE_TOTAL.labels(stream=stream).inc()
            await queue.put(f": keepalive {seq}\n\n")
    except asyncio.CancelledError:
        pass


async def sse_keepalive(source, interval: float, enabled: bool = True, stream: str = "message"):
    """在源 SSE 流空闲期间插入心跳注释行，保持长连接存活（治本修复）。

    - enabled=False 或 interval<=0 时透传源流（不注入心跳，便于排障/压测）。
    - 心跳为 SSE 注释行（以 ':' 开头），前端解析器显式跳过，不污染业务事件。
    - 源流结束或客户端断开时自动回收生产者与心跳任务，杜绝悬空协程与内存泄露。
    """
    logger.info(
        event="sse_keepalive_start",
        message="SSE 空闲保活",
        stream=stream,
        enabled=enabled,
        interval_sec=interval,
    )
    if not enabled or interval <= 0:
        try:
            async for chunk in source:
                yield chunk
        finally:
            close = getattr(source, "aclose", None)
            if close is not None:
                await close()
        return

    queue: asyncio.Queue = asyncio.Queue(maxsize=_SSE_QUEUE_CAPACITY)
    producer = asyncio.create_task(_sse_keepalive_feed(source, queue))
    heartbeat = asyncio.create_task(_sse_keepalive_beat(queue, interval, stream))
    try:
        while True:
            item = await queue.get()
            if item is _SSE_KEEPALIVE_SENTINEL:
                break
            if isinstance(item, Exception):
                raise item
            yield item
    finally:
        if not producer.done():
            producer.cancel()
        if not heartbeat.done():
            heartbeat.cancel()
        await asyncio.gather(producer, heartbeat, return_exceptions=True)


# 全局依赖，需要在main.py中注入
database_manager: DatabaseManager | None = None
ai_registry: AIAssistantRegistry | None = None
scheduler_client: SchedulerClient | None = None
kb_client: KBClient | None = None
environment_client: EnvironmentClient | None = None
agent_client: AgentClient | None = None  # [PR-B] agent-service HTTP 客户端
simulation_context_client: SimulationContextClient | None = None


def set_dependencies(
    db: DatabaseManager,
    registry: AIAssistantRegistry,
    scheduler: SchedulerClient | None = None,
    kb: KBClient | None = None,
    env_client: EnvironmentClient | None = None,
    agent_client: AgentClient | None = None,  # [PR-B] agent-service 客户端
    sim_context_client: SimulationContextClient | None = None,
):
    global database_manager, ai_registry, scheduler_client, kb_client, environment_client, simulation_context_client
    database_manager = db
    ai_registry = registry
    scheduler_client = scheduler
    kb_client = kb
    environment_client = env_client
    simulation_context_client = sim_context_client
    # 修复：agent_client 参数名与模块级变量同名导致 global 声明失效，需用 globals() 显式赋值
    globals()["agent_client"] = agent_client


async def get_conversation_service(request: Request) -> ConversationService:
    """依赖注入: 获取Conversation Service"""
    if not database_manager or not ai_registry:
        raise HTTPException(status_code=500, detail="Service dependencies not initialized")

    # 从 app.state 获取 agent_client（而不是使用模块全局变量）
    agent_client_from_state = getattr(request.app.state, "agent_client", None)

    async for session in database_manager.get_session():
        repo = ConversationRepository(session)
        yield ConversationService(
            repo,
            ai_registry,
            scheduler_client,
            kb_client,
            environment_client,
            database_manager.async_session_factory,
            agent_client=agent_client_from_state,
            simulation_context_client=simulation_context_client,
        )


@router.post("/", status_code=201)
async def create_conversation(
    case_id: str,
    assistant_type: str = "htp-agent",
    initial_message: str | None = None,
    case_title: str | None = None,
    case_description: str | None = None,
    request: Request = None,  # FastAPI 自动注入
    service: ConversationService = Depends(get_conversation_service),
):
    """创建新对话，case_title/case_description 存入 metadata 供 Pod 分配时使用"""
    # 安全修复：校验工单归属（签名身份 + case.client_id 比对）
    await verify_case_ownership(case_id, request, service)
    metadata: dict | None = None
    if case_title or case_description:
        metadata = {"case_title": case_title or "", "case_description": case_description or ""}
    conversation = await service.create_conversation(
        case_id=case_id, assistant_type=assistant_type, initial_message=initial_message, metadata=metadata
    )
    return {"conversation_id": conversation.conversation_id, "case_id": conversation.case_id}


@router.get("/{conversation_id}")
async def get_conversation(
    conversation_id: uuid.UUID,
    request: Request,
    service: ConversationService = Depends(get_conversation_service),
):
    """获取对话详情"""
    # 安全修复：会话归属校验（防 IDOR）
    await verify_conversation_ownership(conversation_id, request, service)
    conversation = await service.get_conversation(conversation_id)
    if not conversation:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return conversation


@router.get("/case/{case_id}")
async def get_conversations_by_case(
    case_id: str,
    request: Request,
    service: ConversationService = Depends(get_conversation_service),
):
    """获取工单的所有对话"""
    # 安全修复：工单归属校验（防 IDOR 枚举他人会话）
    await verify_case_ownership(case_id, request, service)
    return await service.repository.get_conversations_by_case(case_id)


@router.get("/{conversation_id}/messages", response_model=list[MessageResponse])
async def get_messages(
    conversation_id: uuid.UUID, request: Request, service: ConversationService = Depends(get_conversation_service)
):
    """获取对话消息历史"""
    # ━━ 安全修复：权限校验 ━━
    await verify_conversation_ownership(conversation_id, request, service)

    messages = await service.get_messages(conversation_id)
    return [MessageResponse.model_validate(msg) for msg in messages]


@router.post("/{conversation_id}/message")
async def send_message(
    conversation_id: uuid.UUID,
    message: MessageCreate,
    background_tasks: BackgroundTasks,
    request: Request,  # 用于获取 app.state
    service: ConversationService = Depends(get_conversation_service),
):
    """
    发送消息并获取SSE流式响应

    Returns:
        StreamingResponse: SSE流，格式为 data: <chunk>\n\n
    """
    # ━━ 安全修复：权限校验 ━━
    # 复用归属校验解出的 client_id（不再重复验签），下传给服务层，供其直连 case-service
    # 取环境上下文时自签 HMAC（case-service 只认网关签名身份，否则 env_context 恒 401）。
    resolved_client_id = await verify_conversation_ownership(conversation_id, request, service)

    # ━━ 安全修复：请求大小检查 ━━
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            check_request_size(int(content_length), max_size_mb=1)
        except HTTPException:
            logger.warning(
                event="request_too_large",
                conversation_id=str(conversation_id),
                content_length=content_length,
            )
            raise

    # ━━ 安全修复：消息内容清理 ━━
    original_content = message.content
    message.content = sanitize_message_content(message.content)
    if message.content != original_content:
        logger.warning(
            event="content_sanitized",
            conversation_id=str(conversation_id),
            original_length=len(original_content),
            sanitized_length=len(message.content),
        )

    # StreamingResponse 会把 yield 依赖的生命周期延长到整个 SSE 流结束。
    # 先在路由前置阶段解析工单号，再释放归属校验/查询开启的只读事务，避免命令
    # 审批等待期间触发 PostgreSQL idle_in_transaction_session_timeout。
    resolved_case_id = message.case_id
    if not resolved_case_id:
        conversation = await service.get_conversation(conversation_id)
        resolved_case_id = conversation.case_id if conversation else None
    await service.release_request_transaction_before_stream()

    ai_content = []
    # 获取 SSE 推送服务（用于接收 agent_exec_command 等外部事件）
    sse_pusher = getattr(request.app.state, "sse_pusher", None)
    external_event_queue: asyncio.Queue | None = None

    if sse_pusher:
        # 创建队列用于接收外部事件（agent_exec_command 等）
        external_event_queue = asyncio.Queue(maxsize=_SSE_QUEUE_CAPACITY)
        sse_pusher.register_queue(str(conversation_id), external_event_queue)

    async def event_generator():
        merge_queue = asyncio.Queue(maxsize=_SSE_QUEUE_CAPACITY)
        ai_task = None
        external_task = None
        # 上游（agent-service）换副本导致流中断：已向客户端发过 server_restart，
        # 此时绝不能再补 [DONE]——前端会把 [DONE] 当成正常收尾而放弃重连。
        _server_restart = False

        async def ai_producer():
            try:
                # 消费 ai_stream
                async for chunk in ai_stream:
                    await merge_queue.put(("ai", chunk))
                await merge_queue.put(("done", None))
            except Exception as e:
                await merge_queue.put(("error", e))

        async def external_producer():
            if not external_event_queue:
                return
            try:
                while True:
                    evt = await external_event_queue.get()
                    await merge_queue.put(("external", evt))
            except asyncio.CancelledError:
                pass
            except Exception as e:
                logger.error(
                    event="external_producer_error",
                    message="外部事件生产者发生未捕获异常",
                    error=str(e),
                )

        _message_metadata = {}
        _interactive_events: list[dict] = []
        _persistence_scheduled = False
        _case_id = resolved_case_id

        def schedule_message_persistence() -> None:
            nonlocal _persistence_scheduled
            if _persistence_scheduled:
                return
            _persistence_scheduled = True
            resolved_case_id = _case_id or message.case_id

            async def _persist_all() -> None:
                # 顺序是契约：普通回复必须先于交互卡落库（前端按 created_at 排序渲染）。
                if ai_content:
                    await service.save_assistant_message(
                        conversation_id=conversation_id,
                        case_id=resolved_case_id,
                        content="".join(ai_content),
                        metadata=_message_metadata,
                    )
                for interactive_event in _interactive_events:
                    await service.save_interactive_request_message(
                        conversation_id=conversation_id,
                        case_id=resolved_case_id,
                        event=interactive_event,
                    )

            coordinator = getattr(request.app.state, "shutdown", None)
            if coordinator is not None:
                # 登记成可 join 的任务：滚动发布时进程会等它写完再退出。
                # BackgroundTasks 没有句柄，SIGTERM 后可能整段丢失。
                coordinator.track(_persist_all(), name="conversation_persist")
            else:
                background_tasks.add_task(_persist_all)

        try:
            # 同时监听 AI 流和外部事件队列
            ai_stream = service.send_message_stream_only(
                conversation_id=conversation_id,
                case_id=_case_id,
                content=message.content,
                assistant_type=message.assistant_type,  # v2.2: 支持动态切换助手
                metadata=message.metadata,  # 传递 metadata
                client_id=resolved_client_id,  # 下传认证身份，供直连 case-service 自签
            )

            # 启动两个后台并发生产者任务，绝不取消正在进行的 network stream
            ai_task = asyncio.create_task(ai_producer())
            if external_event_queue:
                external_task = asyncio.create_task(external_producer())

            shutdown = getattr(request.app.state, "shutdown", None)
            while True:
                # 滚动发布：收到 SIGTERM 后主动收盘，而不是等 grace 耗尽被 SIGKILL。
                # 先落库已生成内容，再告知前端"换副本重连"，用户只看到极短停顿。
                if shutdown is not None and shutdown.is_shutting_down:
                    schedule_message_persistence()
                    yield "event: server_restart\ndata: {}\n\n"
                    return
                # 从合并队列中读取一个事件，此处是非阻塞挂起，零 CPU 占用，极速 TTFT 传递！
                # 用 1s 超时轮询而不是无限等待：AI 上游慢时也必须能及时响应退出信号。
                try:
                    source, data = await asyncio.wait_for(merge_queue.get(), timeout=1.0)
                except TimeoutError:
                    continue

                if source == "done":
                    break
                elif source == "error":
                    # 向上抛出 AI 生成器在读取过程中引发的异常，由外层 catch 并处理
                    raise data
                elif source == "ai":
                    chunk = data
                    if chunk:
                        # 检测特殊内部事件标记（\x00event:<type>:<data>\x00）
                        if chunk.startswith("\x00event:") and chunk.endswith("\x00"):
                            # 解析内部事件并转换为 SSE 事件格式
                            inner = chunk[7:-1]  # 去掉前缀 \x00event: 和末尾 \x00
                            parts = inner.split(":", 1)
                            evt_type = parts[0]
                            evt_data = parts[1] if len(parts) > 1 else ""
                            if evt_type in (
                                "interactive_request",
                                "metadata",
                                "tool_call",
                                "tool_result",
                                "diagnostic_outcome",
                                "server_restart",
                            ):
                                # 透传完整 JSON，无需包装
                                yield f"event: {evt_type}\ndata: {evt_data}\n\n"
                                if evt_type == "server_restart":
                                    _server_restart = True
                                elif evt_type == "metadata":
                                    with contextlib.suppress(Exception):
                                        _message_metadata.update(json.loads(evt_data))
                                elif evt_type == "interactive_request":
                                    with contextlib.suppress(Exception):
                                        interactive_event = json.loads(evt_data)
                                        if isinstance(interactive_event, dict):
                                            _interactive_events.append(interactive_event)
                            else:
                                event_payload = json.dumps({"to": evt_data}, ensure_ascii=False)
                                yield f"event: {evt_type}\ndata: {event_payload}\n\n"
                            continue
                        ai_content.append(chunk)
                        # JSON encode chunk 以安全保留换行符，避免 SSE 多行截断
                        encoded_chunk = json.dumps({"content": chunk}, ensure_ascii=False)
                        yield f"data: {encoded_chunk}\n\n"
                elif source == "external":
                    # 直接透传接收到的外部事件（例如 agent_exec_command）
                    yield data

            # BackgroundTasks 按添加顺序执行：先保存普通回复，再保存交互卡。
            schedule_message_persistence()

            # 上游重启时已发过 server_restart，收尾权交给前端重连；发 [DONE] 会让它误判完成。
            if not _server_restart:
                yield "data: [DONE]\n\n"

        except asyncio.CancelledError:
            # 客户端断开连接，若已收到部分 AI 回复则在后台保存，避免丢失
            schedule_message_persistence()
            raise
        except AIStreamError as e:
            # 结构化 AI 流错误，使用 json.dumps 安全序列化
            schedule_message_persistence()
            yield f"event: error\ndata: {e.to_sse_data()}\n\n"
        except ExternalServiceError as e:
            # 外部服务故障（KB/Scheduler 等），回传完整错误信息给前端
            schedule_message_persistence()
            error_data = json.dumps(
                {"code": e.code.value, "message": e.message, "detail": e.detail},
                ensure_ascii=False,
            )
            yield f"event: error\ndata: {error_data}\n\n"
        except Exception as e:
            # 其他未知错误，透传真实错误信息而非笼统的"内部错误"
            logger.error(
                event="sse_stream_error",
                message="SSE 流发生未捕获异常",
                error_type=type(e).__name__,
                error_message=str(e),
                conversation_id=str(conversation_id),
            )
            schedule_message_persistence()
            # 透传真实错误信息，让用户了解问题根因
            error_message = str(e)[:200] if str(e) else f"{type(e).__name__}（无详细信息）"
            error_data = json.dumps(
                {
                    "code": ErrorCode.INTERNAL_ERROR.value,
                    "message": f"服务异常：{error_message}",
                    "detail": type(e).__name__,
                },
                ensure_ascii=False,
            )
            yield f"event: error\ndata: {error_data}\n\n"
        finally:
            schedule_message_persistence()
            # 安全地终止并清理后台生产者任务，彻底杜绝悬空协程和内存泄露
            if ai_task and not ai_task.done():
                ai_task.cancel()
            if external_task and not external_task.done():
                external_task.cancel()

            # 等待后台生产者任务完全回收
            if ai_task or external_task:
                await asyncio.gather(*[t for t in (ai_task, external_task) if t], return_exceptions=True)

            # 清理：注销 SSE 队列
            if sse_pusher and external_event_queue:
                sse_pusher.unregister_queue(str(conversation_id))

    return StreamingResponse(
        sse_keepalive(
            event_generator(),
            settings.SSE_HEARTBEAT_INTERVAL_SEC,
            settings.SSE_HEARTBEAT_ENABLED,
            stream="message",
        ),
        media_type="text/event-stream",
        background=background_tasks,
    )


# ─────────────────────────────────────────────────────────────────────────────
# Admin 接口：只读查询（绕过 case ownership 校验，供管理后台使用）
# 安全模型：使用 INTERNAL_API_TOKEN Bearer 校验，而非 client 身份签名；
# 管理员可查看任意工单的对话记录，但不能代替用户执行操作。
# ─────────────────────────────────────────────────────────────────────────────


@router.get("/admin/cases/{case_id}/conversations")
async def admin_get_conversations_by_case(
    case_id: str,
    _: None = Depends(require_admin_token),
    service: ConversationService = Depends(get_conversation_service),
):
    """
    [Admin] 查询指定工单的所有对话列表

    绕过 case ownership 校验，允许管理后台查看任意工单的对话记录。
    校验方式：INTERNAL_API_TOKEN Bearer Token（而非 client 身份签名）。
    """
    conversations = await service.repository.get_conversations_by_case(case_id)
    return conversations


@router.get("/admin/conversations/{conversation_id}/messages", response_model=list[MessageResponse])
async def admin_get_messages(
    conversation_id: uuid.UUID,
    _: None = Depends(require_admin_token),
    service: ConversationService = Depends(get_conversation_service),
):
    """
    [Admin] 查询指定会话的消息历史

    绕过 conversation ownership 校验，允许管理后台查看任意会话的消息。
    校验方式：INTERNAL_API_TOKEN Bearer Token（而非 client 身份签名）。
    """
    messages = await service.get_messages(conversation_id)
    return [MessageResponse.model_validate(msg) for msg in messages]


# ─────────────────────────────────────────────────────────────────────────────
# Admin 接口：修正工单关联的根因 KBD 条目
# ─────────────────────────────────────────────────────────────────────────────


class ResolvedKbdUpdateRequest(BaseModel):
    """管理员修正根因 KBD 关联请求"""

    kbd_entry_id: int | None = None


@router.patch("/admin/cases/{case_id}/resolved_kbd")
async def update_resolved_kbd(
    case_id: str,
    body: ResolvedKbdUpdateRequest,
    _: None = Depends(require_admin_token),
    service: ConversationService = Depends(get_conversation_service),
):
    """
    [Admin] 修正工单关联的根因 KBD 条目，并自动调整 hit_count

    - 若旧值非 null → 旧 KBD hit_count -1
    - 若新值非 null → 新 KBD hit_count +1
    """
    from shared.models.conversation import Conversation as ConversationModel
    from sqlalchemy import func
    from sqlalchemy import select as sa_select
    from sqlalchemy import update as sa_update

    # 查找该 case 最新 conversation（按 started_at DESC 排序）
    conversations = await service.repository.get_conversations_by_case(case_id)
    if not conversations:
        raise HTTPException(status_code=404, detail="未找到该工单的对话记录")

    conv = conversations[0]
    old_kbd_id = conv.resolved_kbd_entry_id
    new_kbd_id = body.kbd_entry_id
    changed = old_kbd_id != new_kbd_id

    # case 级去重：统计 case 内其他 conversation 对 old/new KBD 的引用数（写入前统计，保证准确）
    old_ref_count = 0
    new_ref_count = 0
    if changed and service.session_factory:
        async with service.session_factory() as count_session:
            if old_kbd_id is not None:
                r = await count_session.execute(
                    sa_select(func.count())
                    .select_from(ConversationModel)
                    .where(
                        ConversationModel.case_id == case_id,
                        ConversationModel.resolved_kbd_entry_id == old_kbd_id,
                        ConversationModel.conversation_id != conv.conversation_id,
                    )
                )
                old_ref_count = r.scalar() or 0
            if new_kbd_id is not None:
                r = await count_session.execute(
                    sa_select(func.count())
                    .select_from(ConversationModel)
                    .where(
                        ConversationModel.case_id == case_id,
                        ConversationModel.resolved_kbd_entry_id == new_kbd_id,
                        ConversationModel.conversation_id != conv.conversation_id,
                    )
                )
                new_ref_count = r.scalar() or 0

    # 字段写入（不管是否变化，确保数据一致）
    await service.repository.session.execute(
        sa_update(ConversationModel)
        .where(ConversationModel.conversation_id == conv.conversation_id)
        .values(resolved_kbd_entry_id=new_kbd_id)
    )

    # 调整 hit_count（case 级去重：仅当该 case 内无其他 conversation 引用时才调整）
    if changed and kb_client:
        if old_kbd_id is not None and old_ref_count == 0:
            # 无其他 conversation 引用旧值，安全 -1
            await kb_client.decrement_kbd_hit(old_kbd_id)
        if new_kbd_id is not None and new_ref_count == 0:
            # 无其他 conversation 已引用新值，安全 +1
            await kb_client.increment_kbd_hit(new_kbd_id)

    # 查询新 KBD 信息用于前端展示
    kbd_info = None
    if new_kbd_id is not None and kb_client:
        kbd_info = await kb_client.get_kbd_info(new_kbd_id)

    logger.info(
        event="admin_resolved_kbd_updated",
        case_id=case_id,
        old_kbd_entry_id=old_kbd_id,
        new_kbd_entry_id=new_kbd_id,
        changed=changed,
    )

    return {
        "success": True,
        "case_id": case_id,
        "old_kbd_entry_id": old_kbd_id,
        "new_kbd_entry_id": new_kbd_id,
        "changed": changed,
        "kbd_info": kbd_info,
    }


# ── T-E6: ops-agent 交互响应回传 ─────────────────────────────────────────────


class InteractiveResponseBody(BaseModel):
    """POST /api/conversations/{id}/interactive-response 请求体。"""

    kind: str = "sop_step"  # 交互类型：tool_confirm / sop_step / info_confirm 等
    request_id: str  # 来自前端收到的 AgentInteractiveRequest.requestId
    acp_session_id: str  # 来自前端收到的 AgentInteractiveRequest.acpSessionId
    outcome: dict  # {"outcome": "selected", "optionId": "A"}
    # 或 {"outcome": "free_text", "text": "..."}
    # 或 {"confirmed": true, "authorized_by": "user"}（tool_confirm）
    metadata: dict | None = None


@router.post("/{conversation_id}/interactive-response")
async def submit_interactive_response(
    conversation_id: uuid.UUID,
    body: InteractiveResponseBody,
    service: ConversationService = Depends(get_conversation_service),
):
    """将用户对交互卡片（SOP操作卡 / 信息确认卡 / ReAct 工具确认）的响应回传给 agent-service。

    由前端 InteractiveRequestCard 提交按钮触发。

    按 kind 字段分叉路由：
    - kind=tool_confirm → 调用 agent-service /v1/agent/react-confirm（ReAct 确认回路）
    - 其他 kind（ACP 类型）→ 调用 agent-service /v1/agent/interactive-response（ops-agent ACP）

    响应 200：{"ok": true}
    响应 503：agent-service 不可用（AgentClient 未注入）
    """
    success = await service.submit_interactive_response(
        conversation_id=conversation_id,
        kind=body.kind,
        request_id=body.request_id,
        acp_session_id=body.acp_session_id,
        outcome=body.outcome,
        metadata=body.metadata,
    )
    if not success:
        raise HTTPException(
            status_code=503,
            detail="AgentClient 不可用：agent-service 未启用或接口不可达",
        )
    # 变量类响应只完成了"写变量池"，必须再触发一轮 Agent 推理才能继续诊断。
    # 显式返回 should_resume，避免调用方把 HTTP 200 误当成"已继续"
    # （Q2026102600003：用户看到"已提交"，但没有任何后续推理）。
    should_resume = body.kind in ("variable_input", "variable_confirm")
    return {"ok": True, "should_resume": should_resume}


# ── ReAct 工具调用历史跨轮次持久化 ──────────────────────────────────────────


class ToolTurnPersistRequest(BaseModel):
    """POST /api/conversations/{id}/tool-turn 请求体。

    agent-service 在每次工具执行完毕后，通过此接口将工具调用轮次
    （assistant tool_calls 消息 + tool result 消息）持久化到 message 表，
    确保大模型在中断恢复时能完整还原 ReAct 推理上下文。
    """

    case_id: str  # 工单 ID（冗余字段，避免额外查询）
    tool_calls_msg: dict  # OpenAI assistant message（role=assistant，含 tool_calls 数组）
    tool_result_msg: dict  # OpenAI tool message（role=tool，含 tool_call_id + content）
    exec_id: str | None = None  # 工具执行 ID（供审计追踪）


@router.post("/{conversation_id}/tool-turn", status_code=201)
async def persist_tool_turn(
    conversation_id: uuid.UUID,
    body: ToolTurnPersistRequest,
    service: ConversationService = Depends(get_conversation_service),
):
    """[内部接口] 持久化 ReAct 工具调用轮次到 message 表。

    由 agent-service 在每次工具执行完毕后 fire-and-forget 调用。

    写入两条 message 记录：
    - role=tool_call：序列化的 OpenAI assistant 消息（含 tool_calls JSON）
    - role=tool_result：工具执行输出文本，通过 tool_call_id 关联上方记录

    这遵循 OpenAI Function Calling 规范，确保下次加载 history_messages
    时工具历史可被原样注入 LLM，完整恢复 ReAct 推理状态。
    """
    await service.save_tool_turn(
        conversation_id=conversation_id,
        case_id=body.case_id,
        tool_calls_msg=body.tool_calls_msg,
        tool_result_msg=body.tool_result_msg,
        exec_id=body.exec_id,
    )
    return {"ok": True}


@router.get("/{conversation_id}/resume-stream")
async def resume_ops_agent_stream(
    conversation_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    request: Request,
    service: ConversationService = Depends(get_conversation_service),
):
    """恢复消费 ops-agent 续写事件流（不提交新 prompt，用于页面刷新后重接 SSE）。

    典型场景：
    - 用户提交了 interactive_response（选项或自由文本），ops-agent 开始续写
    - 用户刷新页面，原 SSE 连接断开
    - 前端提交 interactive_response 后调用本接口，重新接收续写内容

    若 ops-agent session 不存在或 active_prompt=False，立即返回 [DONE]。

    响应格式与 POST /{id}/message 基本一致（data: {content} / event: interactive_request / [DONE]），
    但异常时不产出 event: error 帧，而是记录日志后直接返回 [DONE]。
    """
    # 安全修复：会话归属校验（防 IDOR 接收他人续写流）
    await verify_conversation_ownership(conversation_id, request, service)
    ai_content: list[str] = []
    shutdown_coordinator = getattr(request.app.state, "shutdown", None)
    persisted = False

    def schedule_resume_persistence() -> None:
        """续写内容落库；登记成可 join 的任务，发布时进程会等它写完再退出。"""
        nonlocal persisted
        if persisted or not ai_content:
            return
        persisted = True

        async def _persist() -> None:
            await service.save_assistant_message_for_resume(
                conversation_id=conversation_id,
                content="".join(ai_content),
            )

        if shutdown_coordinator is not None:
            shutdown_coordinator.track(_persist(), name="conversation_resume_persist")
        else:
            background_tasks.add_task(_persist)

    async def event_generator():
        restart_pending = False
        # 手动 pull 而不是 async for：续写流在 ops-agent 思考时可能长时间无字节，
        # async for 会一直挂在 await 上，退出标志一秒内看不到，只能等 grace 耗尽被 SIGKILL。
        # 注意不能用 asyncio.wait_for——超时会取消 anext，async generator 之后就废了。
        stream = service.resume_ops_agent_stream(conversation_id)
        pending_next: asyncio.Future = asyncio.ensure_future(anext(stream))
        try:
            while True:
                done, _ = await asyncio.wait({pending_next}, timeout=1.0)
                if not done:
                    if shutdown_coordinator is not None and shutdown_coordinator.is_shutting_down:
                        schedule_resume_persistence()
                        yield "event: server_restart\ndata: {}\n\n"
                        return
                    continue
                try:
                    chunk = pending_next.result()
                except StopAsyncIteration:
                    break
                pending_next = asyncio.ensure_future(anext(stream))
                if shutdown_coordinator is not None and shutdown_coordinator.is_shutting_down:
                    schedule_resume_persistence()
                    yield "event: server_restart\ndata: {}\n\n"
                    return
                if chunk:
                    if chunk.startswith("\x00event:") and chunk.endswith("\x00"):
                        inner = chunk[7:-1]
                        parts = inner.split(":", 1)
                        evt_type = parts[0]
                        evt_data = parts[1] if len(parts) > 1 else ""
                        if evt_type in ("interactive_request", "tool_call", "tool_result", "server_restart"):
                            if evt_type == "server_restart":
                                restart_pending = True
                            yield f"event: {evt_type}\ndata: {evt_data}\n\n"
                        else:
                            event_payload = json.dumps({"to": evt_data}, ensure_ascii=False)
                            yield f"event: {evt_type}\ndata: {event_payload}\n\n"
                        continue
                    ai_content.append(chunk)
                    encoded_chunk = json.dumps({"content": chunk}, ensure_ascii=False)
                    yield f"data: {encoded_chunk}\n\n"
            # 续写内容落库
            schedule_resume_persistence()
        except asyncio.CancelledError:
            schedule_resume_persistence()
            raise
        except Exception as e:
            logger.error(
                event="resume_stream_error",
                message="resume_ops_agent_stream 异常",
                error_type=type(e).__name__,
                error_message=str(e),
                conversation_id=str(conversation_id),
            )
            if not restart_pending:
                yield "data: [DONE]\n\n"
        else:
            # 已发 server_restart 说明是上游换副本：不发 [DONE]，让前端退避重连。
            if not restart_pending:
                yield "data: [DONE]\n\n"
        finally:
            # 客户端断开或上面 return 时，别把上游 anext 留成悬挂任务。
            if not pending_next.done():
                pending_next.cancel()
                await asyncio.gather(pending_next, return_exceptions=True)

    return StreamingResponse(
        sse_keepalive(
            event_generator(),
            settings.SSE_HEARTBEAT_INTERVAL_SEC,
            settings.SSE_HEARTBEAT_ENABLED,
            stream="resume",
        ),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        background=background_tasks,
    )
