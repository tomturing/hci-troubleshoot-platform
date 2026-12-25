"""
API Gateway - 主应用

变更记录:
- 使用 app.state 替代全局变量进行依赖注入
- CORS 使用显式来源列表
"""

import json
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from opentelemetry import trace as otel_trace
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest
from shared.database.postgres import DatabaseManager
from shared.database.redis import RedisManager
from shared.observability.logger import get_logger
from shared.observability.metrics import HTTPMetricsMiddleware
from shared.observability.otel import init_telemetry, instrument_app
from shared.utils.exception_handlers import register_exception_handlers
from starlette.middleware.base import BaseHTTPMiddleware

from app.config import settings
from app.middleware.error_handler import SecureErrorHandlerMiddleware  # 安全异常处理中间件
from app.middleware.identity import IdentityMiddleware  # P0 修复：服务端身份 Cookie
from app.routes import (
    acli_plugins_admin,
    acli_plugins_client,
    assistants,
    audit,
    auth,
    bridge_logs,
    captcha,
    capabilities,
    cases,
    conversations,
    diagnosis,
    dsh,
    dsh_skills,
    environments,
    health,
    kb,
    log_collect,
    log_collect_admin,
    signal_dry_run,
    simulations,
    terminal,
    websocket,
    weknora,
)
from app.routes.captcha import CaptchaMiddleware  # 4443 高风险入口自适应滑动验证码
from app.security.jwt_verify import JwtVerifier  # 阶段1：auth-service JWT 验签
from app.services.session import SessionManager
from app.services.shutdown_signal import install_shutdown_signal
from app.services.terminal import TerminalService

# 在应用创建前初始化 OpenTelemetry
init_telemetry(settings.SERVICE_NAME)

logger = get_logger(settings.SERVICE_NAME, settings.LOG_LEVEL)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """应用生命周期管理"""
    # 启动
    logger.info(event="service_starting", message=f"Starting {settings.SERVICE_NAME}", port=settings.SERVICE_PORT)

    redis_manager = RedisManager(settings.REDIS_URL)
    await redis_manager.connect()

    session_manager = SessionManager(redis_manager)

    # 数据库连接（终端操作录制写库需要）
    # DatabaseManager.__init__ 中已创建引擎，无需显式 connect()
    db_manager = DatabaseManager(settings.DATABASE_URL)

    # 终端服务：注入 db_manager，修复操作记录无法写库的问题（T4）
    terminal_service = TerminalService(redis_manager, db_manager=db_manager)
    await terminal_service.start()

    # 存入 app.state
    app.state.redis_manager = redis_manager
    app.state.db_manager = db_manager
    app.state.session_manager = session_manager
    app.state.terminal_service = terminal_service

    # 统一认证（阶段1）：JWT 验签器，缓存 auth-service JWKS 公钥；auth-service 短暂不可用不影响已登录用户
    jwt_verifier = JwtVerifier(
        jwks_url=settings.AUTH_JWKS_URL,
        issuer=settings.AUTH_JWT_ISSUER,
        audience=settings.AUTH_JWT_AUD_ADMIN,
        clock_skew_seconds=settings.AUTH_JWT_CLOCK_SKEW_SECONDS,
    )
    app.state.jwt_verifier = jwt_verifier

    # 兼容现有路由注入方式
    websocket.set_session_manager(session_manager)
    # 部分分支的 websocket 路由未实现 terminal service 注入函数，做兼容判断
    if hasattr(websocket, "set_terminal_service"):
        websocket.set_terminal_service(terminal_service)

    # 必须在这里（lifespan startup，即 uvicorn capture_signals 之后）挂信号处理：
    # 等到 lifespan shutdown 再置位时，在途连接必须自己先结束才轮得到它，等于永远不生效。
    if not install_shutdown_signal():
        logger.warning(
            event="gateway_shutdown_signal_unavailable",
            message="未能拦截退出信号：发布时在途 SSE 会被直接切断",
        )

    yield

    # 关闭
    logger.info(event="service_stopping", message=f"Stopping {settings.SERVICE_NAME}")
    await terminal_service.shutdown()
    await db_manager.close()
    await redis_manager.close()


class TraceIDMiddleware(BaseHTTPMiddleware):
    """将 OTel Trace ID 注入到响应头 X-Trace-Id，使前端可直接用于 Grafana Tempo 查询。

    降级策略：若当前请求无有效 OTel Span（如健康检查），则使用 uuid4() 保持向后兼容。
    """

    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)

        # 优先从 OTel Span Context 获取真实 Trace ID（32 位十六进制）
        span = otel_trace.get_current_span()
        ctx = span.get_span_context()
        if ctx and ctx.is_valid:
            trace_id = format(ctx.trace_id, "032x")
        else:
            # 无 OTel Span 时（如 /health）降级为 UUID，保持响应头始终存在
            trace_id = request.headers.get("X-Trace-Id") or str(uuid.uuid4())

        response.headers["X-Trace-Id"] = trace_id
        return response


class RequestSizeLimitMiddleware(BaseHTTPMiddleware):
    """请求体大小限制中间件，防止 DoS 攻击。

    限制：
    - 默认最大请求体: 1MB
    - SSE 流式端点例外（允许更大请求体）
    - 拒绝非豁免路径的 chunked 编码请求（绕过 Content-Length 检测的
      已知旁路，安全审计 2026-08-19）
    """

    MAX_REQUEST_SIZE = 1 * 1024 * 1024  # 1MB
    # 豁免路径默认请求体上限；单个路径可在 EXEMPT_MAX_SIZES 里覆盖。
    EXEMPT_DEFAULT_MAX_SIZE = 10 * 1024 * 1024  # 10MB
    # 收集脚本库：单个脚本上限 8MB（与 case-service MAX_SCRIPT_BYTES 同口径），
    # 文本 create/import/save 走 JSON body（转义后最坏约 2 倍）、二进制变体走原始字节，
    # 整族豁免到 32MB，避免 8MB 文本在 1MB 默认门禁处被 413 拦掉。
    SCRIPT_LIBRARY_PREFIX = "/api/v1/log-collect-scripts/"
    SCRIPT_LIBRARY_MAX_SIZE = 32 * 1024 * 1024  # 32MB
    EXEMPT_PATHS = [
        "/api/conversations/",
        "/api/terminal/",
        # acli 插件规格含完整脚本与附加文件（如 netdoctor 近 1MB 脚本），
        # 保存规格是管理员操作，走管理端 JWT；整族放行到 10MB 上限。
        "/api/v1/acli-plugins/",
        # 收集脚本库（list/detail/create/save/import/binary 整族）：
        # 单个脚本上限 8MB，默认 1MB 会先被这里拦掉，表现为"保存/上传脚本 413"。
        SCRIPT_LIBRARY_PREFIX,
        # DSH 技能文件同样是管理员操作（require_admin）：单个技能文件上限 2MB，
        # 默认 1MB 会先被这里拦掉，表现为"保存大脚本 413"。
        "/api/dsh/skills/",
        "/api/dsh-offline/skills/",
    ]
    EXEMPT_MAX_SIZES = {
        SCRIPT_LIBRARY_PREFIX: SCRIPT_LIBRARY_MAX_SIZE,
    }

    @classmethod
    def _max_request_size(cls, path: str) -> int:
        """按路径返回请求体上限：默认 1MB、豁免 10MB、收集脚本库 32MB。"""
        if not any(path.startswith(prefix) for prefix in cls.EXEMPT_PATHS):
            return cls.MAX_REQUEST_SIZE
        for prefix, limit in cls.EXEMPT_MAX_SIZES.items():
            if path.startswith(prefix):
                return limit
        return cls.EXEMPT_DEFAULT_MAX_SIZE

    async def dispatch(self, request: Request, call_next):
        is_exempt = any(request.url.path.startswith(path) for path in self.EXEMPT_PATHS)

        # chunked 编码无 Content-Length，会绕过下方大小检测；
        # JSON API 客户端正常都带 Content-Length，非豁免路径直接拒绝
        transfer_encoding = request.headers.get("transfer-encoding", "").lower()
        if "chunked" in transfer_encoding and not is_exempt:
            logger.warning(
                event="chunked_encoding_rejected",
                path=request.url.path,
            )
            return Response(
                content=json.dumps({"detail": "请提供 Content-Length（不支持 chunked 编码）"}),
                status_code=411,
                media_type="application/json",
            )

        # 检查请求体大小
        content_length = request.headers.get("content-length")
        if content_length:
            try:
                size = int(content_length)
                max_size = self._max_request_size(request.url.path)

                if size > max_size:
                    logger.warning(
                        event="request_too_large",
                        path=request.url.path,
                        content_length=size,
                        max_allowed=max_size,
                    )
                    return Response(
                        content=json.dumps({"detail": f"请求体过大，最大允许 {max_size // (1024 * 1024)}MB"}),
                        status_code=413,
                        media_type="application/json",
                    )
            except ValueError:
                pass

        return await call_next(request)


app = FastAPI(title="HCI Troubleshoot - API Gateway", description="API网关服务", version="1.0.0", lifespan=lifespan)

# 注入 OpenTelemetry 中间件到 app 实例（必须在 app 创建后调用）
instrument_app(app)
register_exception_handlers(app)

# 中间件 — CORS 使用显式来源列表，避免 allow_origins=["*"] + allow_credentials=True 的 RFC 6454 违规
# 注意：中间件注册顺序很重要，从下往上执行（最后注册的最先执行）
# CaptchaMiddleware 必须位于 IdentityMiddleware 内层，才能拿到已签发的 client_id
app.add_middleware(CaptchaMiddleware)  # 4443 高风险入口自适应滑动验证码
app.add_middleware(IdentityMiddleware)  # P0 修复：服务端身份 Cookie 签发/校验
app.add_middleware(RequestSizeLimitMiddleware)  # 安全修复：请求体大小限制
app.add_middleware(SecureErrorHandlerMiddleware)  # 安全修复：异常处理信息泄漏防护
app.add_middleware(TraceIDMiddleware)
app.add_middleware(HTTPMetricsMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 注册路由
app.include_router(websocket.router)
app.include_router(cases.router)
app.include_router(conversations.router)
app.include_router(assistants.router)
app.include_router(environments.router)
# 注：kb.router（/api/v1/kb 根代理）已于 2026-10-26 删除——其下游端点从未实现，见 routes/kb.py 顶部说明
app.include_router(kb.categories_router)
app.include_router(kb.catalogs_router)
app.include_router(kb.kbd_router)
app.include_router(kb.sop_admin_router)
app.include_router(kb.vm_console_router)
app.include_router(kb.signal_assets_router)
app.include_router(terminal.router)
app.include_router(audit.router)
app.include_router(health.router)
app.include_router(acli_plugins_admin.router)
# acli_sync 第二阶段（S4c）：客户面取票走身份重签，manifest / 包下载只透传票据。
app.include_router(acli_plugins_client.router)
app.include_router(capabilities.router)
app.include_router(bridge_logs.router)
app.include_router(simulations.router)
app.include_router(log_collect.router)
# 故障场景字典：客户读走 /api/log-collect/scenarios（客户身份），管理端读写走 /api/v1/log-collect-scenarios（管理端 JWT）
app.include_router(log_collect_admin.router)
# 自定义场景（acli -c）管理端：/api/v1/log-collect-custom-scenarios
app.include_router(log_collect_admin.custom_router)
# 默认场景清单（管理端编辑）：/api/v1/log-collect-default-scenarios
app.include_router(log_collect_admin.default_router)
# 收集脚本库（管理端维护 + 版本历史）：/api/v1/log-collect-scripts
app.include_router(log_collect_admin.script_router)
app.include_router(log_collect_admin.tasks_router)
app.include_router(signal_dry_run.router)
app.include_router(diagnosis.router)
app.include_router(dsh.router)
# DSH 技能管理（热编辑 + 版本）：转发到 Pod 内技能管理服务，仅管理员可用。
app.include_router(dsh_skills.router)
app.include_router(weknora.router)
app.include_router(auth.router)
app.include_router(captcha.router)


@app.get("/metrics")
async def metrics():
    """Prometheus 指标抓取端点"""
    return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=settings.SERVICE_PORT, reload=True)
