"""
安全模块 - 服务间身份验签 + 工单归属校验（BOLA 防护，P0 修复）

信任模型（与 conversation-service 对齐）：
- 只接受网关以共享密钥（INTERNAL_API_TOKEN）HMAC 签名注入的 X-Client-ID。
  用户直连本服务伪造身份一律拒绝。
- 查询 case 表的 client_id 与签名身份比对，不匹配即按 404 处理（避免泄露
  资源存在性）。
- admin 端点要求 Authorization: Bearer INTERNAL_API_TOKEN。

工单级读接口（2026-12-09，SRC-2026-6672）统一走
:func:`require_case_data_access`：把"能不能读这单的数据"收敛成一个判定点，
避免 list_probes / list_artifacts / list_tasks 各写一套口径而被逐个绕过。
"""

import hmac
import logging
import uuid

from app.config import settings
from fastapi import Header, HTTPException, Request
from shared.security.case_access import resolve_data_access
from shared.security.signature import verify_client_identity
from sqlalchemy import text

try:  # 可观测性组件缺失时不能拖垮鉴权主链路，退回自签调用链标识
    from shared.observability.otel import get_current_trace_id as _get_current_trace_id
except ImportError:  # pragma: no cover - 仅在精简运行环境发生
    def _get_current_trace_id() -> str:
        return ""


logger = logging.getLogger(__name__)

# 与 routes/log_collect.list_tasks 原有内联判定完全一致的 SQL。
# 保留它作为"唯一生效客户端"这条补充放行路径：跨浏览器/换设备接管后，
# 该身份被显式登记为 active，允许查看本工单下的全部任务与产物。
_ACTIVE_CLIENT_SQL = text(
    "SELECT 1 FROM case_log_collect_client "
    "WHERE case_id = :case_id AND client_id = :client_id AND is_active = true LIMIT 1"
)


def _audit_trace_id() -> str:
    """取本次调用的唯一调用链：优先请求上下文/日志适配器，取不到则自签 UUID。"""
    try:
        current = (_get_current_trace_id() or "").strip()
    except Exception:  # noqa: BLE001 - 观测组件异常绝不影响鉴权判定
        current = ""
    return current or uuid.uuid4().hex


def _audit_access_denied(case_id: str, client_id: str, reason: str) -> None:
    """拒绝必须可观测，但只记录粗粒度原因。

    刻意不回显 ``owned`` / ``shell_case`` / ``task_granted`` 等内部判定信号：
    这些字段会告诉攻击者"工单存在、只是差一个条件"，等于把 404 变成存在性探针。
    """
    logger.warning(
        "case_data_access_denied case_id=%s client_id=%s trace_id=%s reason=%s "
        "metric=case_data_access_denied_total",
        case_id,
        client_id,
        _audit_trace_id(),
        reason,
    )


def _audit_access_allowed(case_id: str, client_id: str, *, active_client: bool) -> None:
    """SRC-2026-6672：成功读取也要留痕，才能事后回答"谁看过这单探针"。

    只记录判定结果的两个粗粒度布尔，便于对账审计；对外响应仍不含这些字段。
    """
    logger.info(
        "case_data_access_allowed case_id=%s client_id=%s trace_id=%s "
        "active_client=%s metric=case_data_access_allowed_total",
        case_id,
        client_id,
        _audit_trace_id(),
        active_client,
    )


def _row_present(result) -> bool:
    """兼容 SQLAlchemy Result 与各类测试替身，判断查询是否命中一行。"""
    first = getattr(result, "first", None)
    if callable(first):
        return first() is not None
    mappings = getattr(result, "mappings", None)
    if callable(mappings):
        mapped_first = getattr(mappings(), "first", None)
        if callable(mapped_first):
            return mapped_first() is not None
    fetchone = getattr(result, "fetchone", None)
    if callable(fetchone):
        return fetchone() is not None
    return False


async def _is_active_client(session, case_id: str, client_id: str) -> bool:
    """是否为该工单当前唯一生效客户端；查询异常时保守判否。"""
    try:
        result = await session.execute(
            _ACTIVE_CLIENT_SQL, {"case_id": case_id, "client_id": client_id}
        )
    except Exception:  # noqa: BLE001 - 活跃态查询故障不能变成越权放行
        logger.warning(
            "case_active_client_lookup_failed case_id=%s client_id=%s trace_id=%s",
            case_id,
            client_id,
            _audit_trace_id(),
        )
        return False
    return _row_present(result)


async def require_case_data_access(case_id: str, client_id: str, session) -> dict:
    """工单级读接口统一门禁；不存在/无授权一律 404 "Case not found"。

    主口径是 ``resolve_data_access`` 的 ``data_access``（属主，或壳工单 + 本人
    采集任务）；补充一条与 ``list_tasks`` 同 SQL 的 active-client 判定。两条都
    不成立就拒绝——真实业务工单不能靠"输入过单号并建过任务"扩权。

    返回 dict 只含调用方决定 ``created_by`` 所需的最小事实
    （``is_active_client`` / ``data_access``），绝不返回给前端。
    """
    access = await resolve_data_access(session, case_id, client_id)
    is_active_client = await _is_active_client(session, case_id, client_id)
    allowed = bool(access.get("exists")) and (
        bool(access.get("data_access")) or is_active_client
    )
    if not allowed:
        # 不存在与无授权对外完全同构，日志里也只用粗粒度原因区分。
        reason = "case_not_found" if not access.get("exists") else "no_data_access"
        _audit_access_denied(case_id, client_id, reason)
        raise HTTPException(status_code=404, detail="Case not found")
    _audit_access_allowed(case_id, client_id, active_client=is_active_client)
    return {
        "is_active_client": is_active_client,
        "data_access": bool(access.get("data_access")),
    }


async def authenticate_request(request: Request) -> str | None:
    """验证请求身份签名，返回 client_id 或 None。"""
    return verify_client_identity(request.headers, settings.INTERNAL_API_TOKEN)


async def get_client_id(request: Request) -> str:
    """从签名身份头解析 client_id；缺失/无效则 401。"""
    client_id = await authenticate_request(request)
    if not client_id:
        raise HTTPException(status_code=401, detail="身份签名缺失或无效")
    return client_id


async def verify_case_ownership(case_id: str, client_id: str, session) -> None:
    """校验工单归属当前 client_id；不存在或非归属统一 404，避免泄露。"""
    res = await session.execute(text('SELECT client_id FROM "case" WHERE case_id = :cid'), {"cid": case_id})
    row = res.fetchone()
    if row is None or row[0] != client_id:
        raise HTTPException(status_code=404, detail="Case not found")


async def verify_case_exists(case_id: str, session) -> None:
    """只校验工单存在（不校验归属）。

    日志收集允许用户指定一个已存在的工单号（可能属于其他客户端）：任务本身按
    ``created_by`` 隔离，不复用也不修改工单业务数据。工单不存在仍返回 404，
    避免在平台里凭空挂任务。
    """
    res = await session.execute(text('SELECT 1 FROM "case" WHERE case_id = :cid'), {"cid": case_id})
    if res.fetchone() is None:
        raise HTTPException(status_code=404, detail="Case not found")


def require_admin_token(authorization: str | None = Header(default=None)):
    """Admin 端点鉴权：要求 Authorization: Bearer INTERNAL_API_TOKEN（防时序侧信道）。"""
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=403, detail="需要管理员凭证")
    token = authorization[7:]
    if not hmac.compare_digest(token, settings.INTERNAL_API_TOKEN):
        raise HTTPException(status_code=403, detail="管理员凭证无效")
