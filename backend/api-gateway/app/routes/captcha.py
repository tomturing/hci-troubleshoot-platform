"""4443 客户面自适应滑动验证码路由与中间件。

- GET  /api/captcha/challenge：领取拼图挑战（缺口坐标只存 Redis）
- POST /api/captcha/verify：核销挑战并写入短期通过标记
- CaptchaMiddleware：仅对高风险客户入口做频控，超阈值返回 429 + X-Captcha-Required

所有判定均带唯一 trace_id 写入结构化日志与 Prometheus 指标；
Redis 异常时 fail-open，保证纵深防御不影响现有业务。
"""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from shared.observability.logger import get_logger
from shared.observability.metrics import CAPTCHA_DECISION_TOTAL
from starlette.middleware.base import BaseHTTPMiddleware

from app.config import settings
from app.security.captcha import (
    create_challenge,
    is_protected_captcha_route,
    should_require_captcha,
    verify_challenge,
)

logger = get_logger("gateway-captcha")
router = APIRouter(prefix="/api/captcha", tags=["captcha"])


def _trace_id(request: Request) -> str:
    return request.headers.get("X-Trace-Id") or uuid.uuid4().hex


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("X-Forwarded-For", "").split(",")[0].strip()
    return forwarded or request.headers.get("X-Real-IP") or (request.client.host if request.client else "")


def _redis_client(request: Request):
    manager = getattr(request.app.state, "redis_manager", None)
    return getattr(manager, "client", None) if manager else None


class CaptchaVerifyRequest(BaseModel):
    challenge_token: str = Field(..., min_length=1, max_length=512)
    x: float = Field(..., ge=0, le=400)
    duration_ms: int = Field(..., ge=0, le=120000)
    track: list = Field(default_factory=list, max_length=200)


@router.get("/challenge")
async def captcha_challenge(request: Request):
    """领取一道滑动拼图题；调用方身份绑定 IdentityMiddleware 签发的 Cookie。"""
    trace_id = _trace_id(request)
    client_id = getattr(request.state, "client_id", None) or ""
    payload, err = await create_challenge(
        _redis_client(request),
        client_id=client_id,
        client_ip=_client_ip(request),
        shared_token=settings.INTERNAL_API_TOKEN,
    )
    if err:
        CAPTCHA_DECISION_TOTAL.labels(outcome=err).inc()
        logger.warning(
            "captcha_challenge_rejected",
            message="滑动验证码挑战签发失败",
            trace_id=trace_id,
            reason=err,
            client_ip=_client_ip(request),
        )
        return JSONResponse(
            status_code=429 if err == "challenge_rate_limited" else 503,
            content={"code": err, "detail": "验证服务暂不可用，请稍后重试"},
        )
    CAPTCHA_DECISION_TOTAL.labels(outcome="issued").inc()
    return payload


@router.post("/verify")
async def captcha_verify(request: Request, body: CaptchaVerifyRequest):
    """核验拖动结果；成功后 5 分钟内放行该 Cookie 会话的高风险请求。"""
    trace_id = _trace_id(request)
    client_id = getattr(request.state, "client_id", None) or ""
    ok, err = await verify_challenge(
        _redis_client(request),
        body.challenge_token,
        x=body.x,
        duration_ms=body.duration_ms,
        track=body.track,
        client_id=client_id,
        client_ip=_client_ip(request),
        shared_token=settings.INTERNAL_API_TOKEN,
    )
    outcome = "verified" if ok else f"verify_{err}"
    CAPTCHA_DECISION_TOTAL.labels(outcome=outcome).inc()
    logger.info(
        "captcha_verify_result",
        message="滑动验证码核销结果",
        trace_id=trace_id,
        outcome=outcome,
        client_ip=_client_ip(request),
        x=body.x,
        duration_ms=body.duration_ms,
    )
    if not ok:
        return JSONResponse(
            status_code=400,
            content={"code": err, "detail": "验证未通过，请重试"},
        )
    return {"verified": True}


class CaptchaMiddleware(BaseHTTPMiddleware):
    """高风险入口自适应频控：仅超阈值时要求滑块，正常访问零感知。"""

    async def dispatch(self, request, call_next):
        method = request.method.upper()
        path = request.url.path
        if not is_protected_captcha_route(method, path):
            return await call_next(request)

        # 管理面 JWT 路由复用的相同路径（如 admin 带 Bearer 调用）不走客户滑块
        if getattr(request.state, "is_admin", False):
            return await call_next(request)

        trace_id = _trace_id(request)
        client_id = getattr(request.state, "client_id", None) or ""
        client_ip = _client_ip(request)
        redis_client = getattr(getattr(request.app.state, "redis_manager", None), "client", None)
        try:
            required = await should_require_captcha(
                redis_client,
                client_id=client_id,
                client_ip=client_ip,
                path=path,
            )
        except Exception:
            CAPTCHA_DECISION_TOTAL.labels(outcome="redis_unavailable").inc()
            logger.warning(
                "captcha_gate_degraded",
                message="验证码频控存储不可用，按放行处理",
                trace_id=trace_id,
                method=method,
                path=path,
            )
            return await call_next(request)

        if not required:
            CAPTCHA_DECISION_TOTAL.labels(outcome="passed").inc()
            return await call_next(request)

        CAPTCHA_DECISION_TOTAL.labels(outcome="challenge_required").inc()
        logger.warning(
            "captcha_challenge_required",
            message="高频工单探测/刷接口触发滑动验证",
            trace_id=trace_id,
            method=method,
            path=path,
            client_ip=client_ip,
            user_agent=request.headers.get("User-Agent", ""),
        )
        return JSONResponse(
            status_code=429,
            content={
                "code": "CAPTCHA_REQUIRED",
                "detail": "操作过于频繁，请完成滑动验证后重试",
                "trace_id": trace_id,
            },
            headers={"X-Captcha-Required": "1"},
        )
