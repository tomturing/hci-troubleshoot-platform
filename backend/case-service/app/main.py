"""
Case Service - 主应用

变更记录:
- 使用 app.state 替代全局变量进行依赖注入
"""

import asyncio
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI
from fastapi.responses import Response
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest
from shared.database.postgres import DatabaseManager
from shared.observability.logger import get_logger
from shared.observability.metrics import HTTPMetricsMiddleware
from shared.observability.otel import init_telemetry, instrument_app
from shared.utils.exception_handlers import register_exception_handlers

from app.config import settings
from app.routes import (
    acli_plugins,
    case_insights,
    cases,
    environments,
    log_collect,
    log_collect_admin_tasks,
    log_collect_cases,
    log_collect_custom_scenarios,
    log_collect_default_scenarios,
    log_collect_evidence,
    log_collect_scenarios,
    log_collect_scripts,
)
from app.services import dsh_diagnosis_service

# 在应用创建前初始化 OpenTelemetry
init_telemetry(settings.SERVICE_NAME)

logger = get_logger(settings.SERVICE_NAME, settings.LOG_LEVEL)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """应用生命周期管理"""
    # 启动
    logger.info(event="service_starting", message=f"Starting {settings.SERVICE_NAME}", port=settings.SERVICE_PORT)

    database_manager = DatabaseManager(settings.DATABASE_URL)

    # 存入 app.state
    app.state.database_manager = database_manager

    # 兼容现有路由注入方式
    cases.set_database_manager(database_manager)
    environments.set_database_manager(database_manager)
    log_collect.set_database_manager(database_manager)
    log_collect_cases.set_database_manager(database_manager)
    log_collect_scenarios.set_database_manager(database_manager)
    log_collect_custom_scenarios.set_database_manager(database_manager)
    log_collect_default_scenarios.set_database_manager(database_manager)
    log_collect_scripts.set_database_manager(database_manager)
    log_collect_admin_tasks.set_database_manager(database_manager)
    # 工单证据聚合端点：漏掉这一行不会报错，只会让两个管理端点恒返 500
    # 「Database not initialized」（2026-11-02 staging 实测），故同时保留
    # get_session 里从 app.state 兜底的逻辑，双保险。
    case_insights.set_database_manager(database_manager)
    # acli 插件管理端：保存规格 → 不可变 revision（下发链路已随链路收口 D1 删除）
    acli_plugins.set_database_manager(database_manager)

    # 接管上一个进程遗留的代传（发布/重启/OOM 后不靠人工干预）：
    # 租约过期的 running 与优雅退出时交还的 pending 都会被重新拉起。
    # 必须周期执行而不是只在启动跑一次：滚动更新时新 Pod 先启动、
    # 旧 Pod 在 grace period 内才把 running 交还成 pending，启动那一刻
    # 根本看不到它（2026-11-04 Q2026110400024 因此卡在 228/723 共 43 分钟）。
    # 三条后台周期循环独立调度，避免 log-server 慢响应阻塞 P2 代传或 P1 复核：
    relay_reconcile = asyncio.create_task(log_collect.reconcile_relays_loop())
    running_cases_reconcile = asyncio.create_task(log_collect.reconcile_running_cases_loop())
    p1_archives_reconcile = asyncio.create_task(log_collect.reconcile_p1_archives_loop())
    # DSH 会话归档的常驻增量入库：日志收集列表的「最近会话活动」与工单详情的
    # 诊断记录读同一张表，此前只有人点开详情才会扫描，导致该列长期停在旧值。
    # 目录未部署时循环内部会静默跳过，不影响其它后台任务。
    dsh_sessions_ingest = (
        asyncio.create_task(
            dsh_diagnosis_service.ingest_loop(
                database_manager,
                root=settings.DSH_SESSIONS_DIR,
                max_files=settings.DSH_SESSIONS_BACKGROUND_MAX_FILES,
                max_bytes=settings.DSH_SESSIONS_MAX_BYTES,
                interval=settings.DSH_SESSIONS_INGEST_INTERVAL_SECONDS,
            )
        )
        if settings.DSH_SESSIONS_INGEST_ENABLED
        else None
    )

    yield

    # 关闭
    logger.info(event="service_stopping", message=f"Stopping {settings.SERVICE_NAME}")
    bg_tasks = [relay_reconcile, running_cases_reconcile, p1_archives_reconcile]
    if dsh_sessions_ingest is not None:
        bg_tasks.append(dsh_sessions_ingest)
    for bg_task in bg_tasks:
        bg_task.cancel()
        with suppress(asyncio.CancelledError):
            await bg_task
    # 必须在关库之前交还租约：pending 是「下一个实例该接管」的唯一凭据；
    # 若进程被 SIGKILL 写不进去，则由租约过期兼底。
    await log_collect.shutdown_relays()
    await database_manager.close()


app = FastAPI(title="HCI Troubleshoot - Case Service", description="工单管理服务", version="1.0.0", lifespan=lifespan)

# 注入 OpenTelemetry 中间件到 app 实例
instrument_app(app)
app.add_middleware(HTTPMetricsMiddleware)

# H-1: 注册全局业务异常处理器
register_exception_handlers(app)

# 注册路由
app.include_router(acli_plugins.admin_router)
# acli_sync 第二阶段（S4c）：客户面取票 + 桥持票拉 manifest / 下载包。
# sync_router 不继承管理令牌依赖，只认短期只读票据（fail-closed 401）。
app.include_router(acli_plugins.client_router)
app.include_router(acli_plugins.sync_router)
app.include_router(cases.router)
app.include_router(environments.router)
app.include_router(log_collect.router)
app.include_router(log_collect_cases.router)
# 数据面直连：/api/direct/log-collect-uploads 必须绕过 API Gateway（1 MiB 限制）。
app.include_router(log_collect.upload_router)
# 证据数据面：/api/direct/log-collect/tasks/... 与测速端点，同样绕过网关。
app.include_router(log_collect_evidence.router)
# 故障场景字典：客户读（/api/log-collect/scenarios）+ 管理端读写（/internal/log-collect/scenarios）
app.include_router(log_collect_scenarios.router)
app.include_router(log_collect_scenarios.admin_router)
# 自定义场景（acli -c）：客户只读元数据（/api/log-collect/custom-scenarios）
# + 管理端 CRUD（/internal/log-collect/custom-scenarios）
app.include_router(log_collect_custom_scenarios.router)
app.include_router(log_collect_custom_scenarios.admin_router)
# 默认场景清单：客户只读预览 + 管理端编辑/恢复
app.include_router(log_collect_default_scenarios.router)
app.include_router(log_collect_default_scenarios.admin_router)
# 收集脚本库：只有管理端路由（客户侧只按场景展示，永不接触脚本内容）。
app.include_router(log_collect_scripts.router)
app.include_router(log_collect_admin_tasks.admin_router)
# 工单详情证据聚合：日志收集选项/元数据 + DSH 诊断会话（只对管理端开放）
app.include_router(case_insights.router)


@app.get("/metrics")
async def metrics():
    """Prometheus 指标抓取端点"""
    return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)


@app.get("/health")
async def health_check():
    """健康检查"""
    return {"status": "healthy", "service": settings.SERVICE_NAME}


# ── J-2：三级探针分级健康端点 ─────────────────────
@app.get("/health/live")
async def health_live():
    """Liveness 探针：只检查进程存活，不检查外部依赖"""
    return {"status": "alive"}


@app.get("/health/startup")
async def health_startup():
    """Startup 探针：初始化完成后返回 200"""
    return {"status": "started"}


@app.get("/health/ready")
async def health_ready():
    """Readiness 探针：服务就绪时才加入流量"""
    return {"status": "ready"}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=settings.SERVICE_PORT, reload=True)
