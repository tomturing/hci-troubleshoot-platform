"""
DSH 技能管理代理路由（管理台专用）

职责边界：
- 平台自身的技能目录是数据库 `skill_definition`（对话服务读写），与本路由无关。
- DSH 两个实例的技能是 Pod 内 `<DSH_HOME>/skills/` 的文件；本路由只做
  「鉴权 + 转发」，所有文件操作由 Pod 内的技能管理服务完成。
  为什么不让网关直接写：后端 Pod 访问不到节点 hostPath，跨 namespace 也不共享；
  技能目录必须由同 Pod、同 uid 的进程写入。

链路：
    admin-ui -> api-gateway(/api/dsh/skills, require_admin)
             -> Service:8080/__internal/skills/skills/...  (dsh-proxy 剥掉 /__internal/skills/ 前缀)
             -> 127.0.0.1:<adminPort>/skills/... (技能管理服务路由根)

安全约定：
- 所有路由强制管理员；`/__internal/` 不匹配 Ingress 的 `/dsh` 前缀，公网不可达。
- 技能名与版本号在网关先做格式校验，避免把任意字符串拼进上游 URL。
- 技能内容不进日志，只记录事件名、状态码与调用链 ID。
"""

import re

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from shared.observability.logger import get_logger
from shared.observability.otel import get_current_trace_id

from app.config import settings
from app.security.gateway_auth import require_admin

router = APIRouter(dependencies=[Depends(require_admin)], tags=["dsh-skills"])
logger = get_logger("gateway-dsh-skills")

# 与技能管理服务、DSH 前端保持同一套标识规则。
SKILL_NAME_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
VERSION_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$")

# 读操作只做目录遍历与哈希，写操作还要复制快照；两者超时分开，避免互相拖累。
READ_TIMEOUT_SECONDS = 15.0
WRITE_TIMEOUT_SECONDS = 45.0


class EditSkillFileBody(BaseModel):
    """保存单个技能文件；服务端会同时生成版本快照。"""

    path: str = Field(min_length=1, max_length=512)
    content: str
    note: str = Field(default="", max_length=200)


class ActivateSkillVersionBody(BaseModel):
    version: str = Field(min_length=1, max_length=64)


def _service_url(instance: str) -> str:
    if instance == "dsh":
        return settings.DSH_SERVICE_URL
    if instance == "dsh-offline":
        return settings.DSH_OFFLINE_SERVICE_URL
    raise HTTPException(status_code=404, detail="未知的 DSH 实例")


def _validate_skill_name(name: str) -> str:
    if not SKILL_NAME_RE.fullmatch(name):
        raise HTTPException(status_code=400, detail="技能名必须为 kebab-case")
    return name


def _validate_version(version: str) -> str:
    if not VERSION_RE.fullmatch(version):
        raise HTTPException(status_code=400, detail="版本号格式非法")
    return version


async def _forward(
    instance: str,
    method: str,
    path: str,
    *,
    json_body: dict | None = None,
    params: dict | None = None,
    timeout: float = READ_TIMEOUT_SECONDS,
) -> dict:
    """把请求转发给 Pod 内技能管理服务，并统一错误语义。

    `path` 是技能管理服务 `/skills` 根下的相对路径。dsh-proxy 的
    `location /__internal/skills/` 会把整个前缀剥掉再转给 127.0.0.1:3099，
    所以内部 URL 必须包含两段 `skills`：外层是 nginx location，内层才是
    技能管理服务的路由根。缺任何一段都会让上游返回 404「未知路径」或被 301。
    """
    trace_id = get_current_trace_id()
    url = f"{_service_url(instance)}/__internal/skills/skills{path}"

    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            response = await client.request(method, url, json=json_body, params=params)
    except httpx.HTTPError as exc:
        logger.error(
            event="dsh_skill_upstream_unreachable",
            message="技能管理服务不可达",
            instance=instance,
            method=method,
            error_type=type(exc).__name__,
            trace_id=trace_id,
        )
        raise HTTPException(status_code=503, detail="DSH 技能管理服务不可用") from exc

    if 300 <= response.status_code < 400:
        # 2026-12-03 现场：dsh-proxy 的 location 是 `/__internal/skills/`（结尾带斜杠），
        # 请求 `/__internal/skills` 会被 nginx 301 到带斜杠的地址；网关不跟随重定向，
        # 把 301 的 HTML 当业务响应解析，最终报成「无法解析的响应」。
        # 这里单独给出可定位的错误，避免下次再把路径问题伪装成序列化问题。
        logger.error(
            event="dsh_skill_upstream_redirect",
            message="技能管理服务返回重定向",
            instance=instance,
            method=method,
            upstream_status=response.status_code,
            trace_id=trace_id,
        )
        raise HTTPException(
            status_code=502,
            detail=f"技能管理服务返回了重定向（HTTP {response.status_code}），请检查内部转发路径",
        )

    if response.status_code >= 500:
        logger.error(
            event="dsh_skill_upstream_error",
            message="技能管理服务返回异常",
            instance=instance,
            method=method,
            upstream_status=response.status_code,
            trace_id=trace_id,
        )
        raise HTTPException(status_code=503, detail="DSH 技能管理服务暂时不可用")

    payload: dict | None
    try:
        payload = response.json()
    except ValueError:
        payload = None

    if response.status_code >= 400:
        # 上游的 4xx 是业务语义（未开播种 409、文件越界 400、体积超限 413），
        # 必须原样透传状态码，管理台据此给出可操作的提示。
        message = ""
        if isinstance(payload, dict):
            message = str(payload.get("message") or "")
        logger.warning(
            event="dsh_skill_request_rejected",
            message="技能管理请求被拒绝",
            instance=instance,
            method=method,
            upstream_status=response.status_code,
            trace_id=trace_id,
        )
        raise HTTPException(status_code=response.status_code, detail=message or "技能管理请求被拒绝")

    if not isinstance(payload, dict):
        logger.error(
            event="dsh_skill_upstream_unparsable",
            message="技能管理服务响应不是 JSON 对象",
            instance=instance,
            method=method,
            upstream_status=response.status_code,
            content_type=response.headers.get("content-type", ""),
            trace_id=trace_id,
        )
        raise HTTPException(
            status_code=502,
            detail=f"技能管理服务返回了无法解析的响应（HTTP {response.status_code}）",
        )

    logger.info(
        event="dsh_skill_request_ok",
        message="技能管理请求完成",
        instance=instance,
        method=method,
        trace_id=trace_id,
    )
    return payload


def _register(prefix: str, instance: str) -> None:
    """为两个实例注册完全对称的路由组。"""

    @router.get(f"{prefix}/skills")
    async def list_skills() -> dict:
        return await _forward(instance, "GET", "")

    @router.get(f"{prefix}/skills/{{name}}")
    async def get_skill(name: str) -> dict:
        return await _forward(instance, "GET", f"/{_validate_skill_name(name)}")

    @router.get(f"{prefix}/skills/{{name}}/history")
    async def get_skill_history(name: str) -> dict:
        return await _forward(instance, "GET", f"/{_validate_skill_name(name)}/history")

    @router.get(f"{prefix}/skills/{{name}}/versions/{{version}}/files")
    async def list_skill_version_files(name: str, version: str) -> dict:
        return await _forward(
            instance,
            "GET",
            f"/{_validate_skill_name(name)}/versions/{_validate_version(version)}/files",
        )

    @router.get(f"{prefix}/skills/{{name}}/versions/{{version}}/file")
    async def get_skill_version_file(
        name: str,
        version: str,
        path: str = Query(min_length=1, max_length=512),
    ) -> dict:
        return await _forward(
            instance,
            "GET",
            f"/{_validate_skill_name(name)}/versions/{_validate_version(version)}/file",
            params={"path": path},
        )

    @router.put(f"{prefix}/skills/{{name}}/file")
    async def save_skill_file(name: str, body: EditSkillFileBody) -> dict:
        return await _forward(
            instance,
            "PUT",
            f"/{_validate_skill_name(name)}/file",
            json_body={"path": body.path, "content": body.content, "note": body.note, "actor": "admin"},
            timeout=WRITE_TIMEOUT_SECONDS,
        )

    @router.delete(f"{prefix}/skills/{{name}}/file")
    async def delete_skill_file(name: str, path: str = Query(min_length=1, max_length=512)) -> dict:
        return await _forward(
            instance,
            "DELETE",
            f"/{_validate_skill_name(name)}/file",
            params={"path": path},
            timeout=WRITE_TIMEOUT_SECONDS,
        )

    @router.post(f"{prefix}/skills/{{name}}/activate")
    async def activate_skill_version(name: str, body: ActivateSkillVersionBody) -> dict:
        return await _forward(
            instance,
            "POST",
            f"/{_validate_skill_name(name)}/activate",
            json_body={"version": _validate_version(body.version), "actor": "admin"},
            timeout=WRITE_TIMEOUT_SECONDS,
        )

    @router.delete(f"{prefix}/skills/{{name}}/versions/{{version}}")
    async def delete_skill_version(name: str, version: str) -> dict:
        return await _forward(
            instance,
            "DELETE",
            f"/{_validate_skill_name(name)}/versions/{_validate_version(version)}",
            timeout=WRITE_TIMEOUT_SECONDS,
        )


_register("/api/dsh", "dsh")
_register("/api/dsh-offline", "dsh-offline")
