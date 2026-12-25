"""
api-gateway 代理路由：/api/bridge-logs -> conversation-service

安全审计 L2 修复：移除 MVP 阶段的占位符 token 兜底（原 customer 前端经网关
注入固定占位符 token 绕过下游伪鉴权）。现对齐 conversations.py：
  - 网关 require_user 强制读取服务端签发的身份 Cookie，取得可信 client_id；
  - 出口前剥离用户可伪造的 X-Client-ID / X-Client-Signature，改用共享密钥
    HMAC 重签注入（见 shared/security/signature.py）；
  - 下游 conversation-service 据此做工单/会话归属校验（防 IDOR）。
"""

import json
import logging
import zlib

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from shared.security.signature import sign_client_identity

from app.config import settings
from app.security.gateway_auth import require_user

logger = logging.getLogger("bridge-logs-proxy")
router = APIRouter(prefix="/api/bridge-logs", tags=["bridge-logs"])
CONVERSATION_SERVICE_URL = settings.CONVERSATION_SERVICE_URL

# 用户可伪造的身份头变体（出口前一律剥离）
_IDENTITY_HEADERS = ("x-client-id", "x-client-signature")

# gzip 解压后字节上限：正常桥上报错文 < 20KB，取 10MB 留足余量，
# 阻断高压缩比负载撑爆 256Mi 网关内存（CWE-409 解压炸弹）。
MAX_DECOMPRESSED_BYTES = 10 * 1024 * 1024


def _signed_outbound_headers(passthrough: dict, client_id: str | None) -> dict:
    """剥离用户自报身份头，注入网关 HMAC 签名（client_id 来自服务端 Cookie）。"""
    merged = {k: v for k, v in (passthrough or {}).items() if k.lower() not in _IDENTITY_HEADERS}
    if client_id:
        merged.update(sign_client_identity(client_id, settings.INTERNAL_API_TOKEN))
    return merged


async def _read_json_body(request: Request) -> dict:
    """读取 JSON 请求体，并按 Content-Encoding 解压。

    为什么必须在这里解压：terminal_bridge 的日志上报固定带
    ``Content-Encoding: gzip``（弱网下 100 条一批压缩后通常 < 20KB），
    而这里原先直接 ``await request.json()``——starlette 不会因为
    Content-Encoding 自动解压，于是 JSON 解析必然失败，网关回 500，
    桥侧表现为「日志直传失败 … 平台返回 HTTP 500」并一路退避到 32 秒
    （2026-10-28：6 小时内 132 次请求 0 次成功、2169 条失败记录）。

    解法只能在服务端：客户机上的 bridge 是独立二进制，平台发版不会更新它，
    「让客户端别压缩」这个方向对存量桥永远无效。
    """
    raw = await request.body()
    encoding = (request.headers.get("content-encoding") or "").strip().lower()
    if encoding in {"gzip", "x-gzip"}:
        try:
            # 16 + MAX_WBITS 表示只接受 gzip 容器；max_length 限制最大输出，
            # 不再使用无上限的 gzip.decompress。
            decompressor = zlib.decompressobj(16 + zlib.MAX_WBITS)
            raw = decompressor.decompress(raw, MAX_DECOMPRESSED_BYTES)
            if decompressor.unconsumed_tail:
                raise HTTPException(status_code=413, detail="gzip 请求体解压后过大")
            if not decompressor.eof or decompressor.unused_data:
                raise HTTPException(status_code=400, detail="gzip 请求体解压失败")
        except zlib.error as exc:
            raise HTTPException(status_code=400, detail="gzip 请求体解压失败") from exc
    try:
        payload = json.loads(raw)
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise HTTPException(status_code=400, detail="请求体不是合法 JSON") from exc
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="请求体必须是 JSON 对象")
    return payload


@router.post("")
async def proxy_bridge_logs(request: Request, client_id: str = Depends(require_user)):
    """代理 bridge-logs 批量回采请求到 conversation-service。

    鉴权策略（L2 收紧，对齐 conversations.py）：
      - require_user 强制服务端签发的身份 Cookie，取得可信 client_id；
      - 出口注入 HMAC 签名 X-Client-ID，由下游做工单归属校验；
      - 透传 Authorization 仅为兼容内部直连，不再注入占位符 token。
    """
    payload = await request.json()
    headers = {}
    if auth := request.headers.get("Authorization"):
        headers["Authorization"] = auth
    if traceparent := request.headers.get("traceparent"):
        headers["traceparent"] = traceparent
    headers = _signed_outbound_headers(headers, client_id)

    async with httpx.AsyncClient(timeout=30.0) as client:
        try:
            response = await client.post(
                f"{CONVERSATION_SERVICE_URL}/api/bridge-logs",
                json=payload,
                headers=headers,
            )
            return JSONResponse(
                content=response.json(),
                status_code=response.status_code,
            )
        except httpx.RequestError as exc:
            logger.error(
                f"gateway_bridge_logs_proxy_error: {exc}",
                extra={"event": "gateway_bridge_logs_proxy_error", "error": str(exc)},
            )
            raise HTTPException(
                status_code=503,
                detail="Conversation service unavailable",
            )


@router.post("/upload")
async def proxy_bridge_logs_upload(request: Request, client_id: str = Depends(require_user)):
    """代理本地日志手动上传补采请求到 conversation-service。

    鉴权策略与批量回采一致：require_user + 网关签名 X-Client-ID，
    透传 Authorization 仅为兼容，不再注入占位符 token。
    """
    payload = await request.json()
    headers = {}
    if auth := request.headers.get("Authorization"):
        headers["Authorization"] = auth
    if traceparent := request.headers.get("traceparent"):
        headers["traceparent"] = traceparent
    headers = _signed_outbound_headers(headers, client_id)

    async with httpx.AsyncClient(timeout=120.0) as client:
        try:
            response = await client.post(
                f"{CONVERSATION_SERVICE_URL}/api/bridge-logs/upload",
                json=payload,
                headers=headers,
            )
            return JSONResponse(
                content=response.json(),
                status_code=response.status_code,
            )
        except httpx.RequestError as exc:
            logger.error(
                f"gateway_bridge_logs_proxy_error: {exc}",
                extra={"event": "gateway_bridge_logs_proxy_error", "error": str(exc)},
            )
            raise HTTPException(
                status_code=503,
                detail="Conversation service unavailable",
            )


# ─────────────────────────────────────────────────────────────────────────────
# bridge 直传通道（不依赖浏览器 Cookie）
# ─────────────────────────────────────────────────────────────────────────────


@router.post("/token")
async def proxy_bridge_log_token(request: Request, client_id: str = Depends(require_user)):
    """签发 bridge 日志直传令牌（前端调用，仍走服务端 Cookie 身份）。

    网关只做签名注入：令牌的签发与校验都在 conversation-service，
    网关不掌握令牌格式，避免两处实现漂移。
    """
    payload = await request.json()
    headers = _signed_outbound_headers({}, client_id)
    if traceparent := request.headers.get("traceparent"):
        headers["traceparent"] = traceparent

    async with httpx.AsyncClient(timeout=15.0) as client:
        try:
            response = await client.post(
                f"{CONVERSATION_SERVICE_URL}/api/bridge-logs/token",
                json=payload,
                headers=headers,
            )
            return JSONResponse(content=response.json(), status_code=response.status_code)
        except httpx.RequestError as exc:
            logger.error(
                f"gateway_bridge_log_token_error: {exc}",
                extra={"event": "gateway_bridge_log_token_error", "error": str(exc)},
            )
            raise HTTPException(status_code=503, detail="Conversation service unavailable")


@router.post("/direct")
async def proxy_bridge_logs_direct(request: Request):
    """代理 bridge 直传回采（**不依赖 Cookie**）。

    安全边界（必须写清楚）：
      - 本路由不做 `require_user`：bridge 是客户机上的本地进程，没有浏览器 Cookie；
      - 身份完全由 `X-Bridge-Upload-Token` 承担，由 conversation-service 校验
        （HMAC + 过期 + 绑定工单/实例），网关只透传、不解析、不签发；
      - 因此这里**绝不能**注入或信任任何 `X-Client-ID` 头：客户端自报身份一律剥离。
    """
    payload = await _read_json_body(request)
    headers: dict[str, str] = {}
    if token := request.headers.get("X-Bridge-Upload-Token"):
        headers["X-Bridge-Upload-Token"] = token
    # 实例号必须透传：云端桥用部署期令牌直传时，conversation-service 靠它
    # 把批次绑定到具体实例，并给没有工单上下文的生命周期日志分配实例哨兵号。
    if instance := request.headers.get("X-Bridge-Instance-Id"):
        headers["X-Bridge-Instance-Id"] = instance
    if traceparent := request.headers.get("traceparent"):
        headers["traceparent"] = traceparent

    async with httpx.AsyncClient(timeout=30.0) as client:
        try:
            response = await client.post(
                f"{CONVERSATION_SERVICE_URL}/api/bridge-logs/direct",
                json=payload,
                headers=headers,
            )
            return JSONResponse(content=response.json(), status_code=response.status_code)
        except httpx.RequestError as exc:
            logger.error(
                f"gateway_bridge_logs_direct_error: {exc}",
                extra={"event": "gateway_bridge_logs_direct_error", "error": str(exc)},
            )
            raise HTTPException(status_code=503, detail="Conversation service unavailable")
