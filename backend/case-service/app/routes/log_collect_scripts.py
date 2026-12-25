"""日志收集「收集脚本」库管理 API（仅管理端）。

为什么全用 query/body 而不是 ``/{code}`` 路径参数：``code`` 是节点上的文件名，
基线里包含子目录条目（如 ``tools/vs_calc_mem.py``），路径参数无法表达斜杠；
统一走 query 后，前端不需要为「文件名里有点」或「在子目录里」写特例。

二进制变体走 ``POST /binary``：请求体是**原始字节**（不是 JSON），
因此必须绕过网关的 JSON 代理与 1MiB 控制面上限——ELF 塞进 JSON 字符串既会
膨胀约 1.37 倍（base64），也会让"传了 2MB 的二进制"被 413 拦在门外。

权限与默认场景一致：只有带网关注入内部令牌的管理端请求能进来。
"""

from __future__ import annotations

import time
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from shared.database.postgres import DatabaseManager
from shared.observability.logger import get_logger
from shared.observability.otel import get_current_trace_id

from ..schemas.log_collect_script import (
    LogCollectScriptCreateRequest,
    LogCollectScriptDetail,
    LogCollectScriptListResponse,
    LogCollectScriptReferenceListResponse,
    LogCollectScriptRevisionDetail,
    LogCollectScriptRevisionListResponse,
    LogCollectScriptSummary,
    LogCollectScriptValidateRequest,
    LogCollectScriptValidationResponse,
)
from ..security.auth import require_admin_token
from ..services.log_collect_script_service import (
    MAX_SCRIPT_BYTES,
    LogCollectScriptService,
    ScriptError,
    baseline_scripts,
    baseline_source,
    looks_binary,
    normalize_arch,
    normalize_payload,
    resolve_interpreter,
    sha256_of,
    validate_code,
)
from ..services.operation_audit import write_operation_audit

logger = get_logger("log-collect-scripts")

router = APIRouter(
    prefix="/internal/log-collect/scripts",
    tags=["log-collect-scripts-admin"],
    dependencies=[Depends(require_admin_token)],
)

database_manager: DatabaseManager | None = None


def set_database_manager(db_manager: DatabaseManager) -> None:
    global database_manager
    database_manager = db_manager


async def get_service() -> LogCollectScriptService:
    if not database_manager:
        raise HTTPException(status_code=500, detail="Database not initialized")
    async for session in database_manager.get_session():
        yield LogCollectScriptService(session)


def _http_error(exc: ScriptError) -> HTTPException:
    status = {"not_found": 404, "conflict": 409}.get(exc.kind, 422)
    return HTTPException(status_code=status, detail=str(exc))


async def _audit(action: str, code: str, details: dict[str, Any], actor: str | None) -> None:
    if database_manager is None:
        return
    await write_operation_audit(
        database_manager.async_session_factory,
        action=action,
        resource_type="log_collect_script",
        resource_id=code,
        details={**details, "updated_by": actor},
        trace_id=get_current_trace_id(),
    )


def _log(event: str, message: str, **kwargs: Any) -> None:
    logger.info(event=event, message=message, trace_id=get_current_trace_id(), **kwargs)


@router.get("", response_model=LogCollectScriptListResponse)
async def list_scripts(service: LogCollectScriptService = Depends(get_service)) -> LogCollectScriptListResponse:
    """列表：平台默认快照 + 覆写/新增合并，不含正文（正文单独取，避免列表几百 KB）。"""
    rows = await service.list_scripts()
    return LogCollectScriptListResponse(
        scripts=[LogCollectScriptSummary(**row) for row in rows],
        total=len(rows),
        baseline_total=len(baseline_scripts()),
        baseline_source=baseline_source(),
    )


@router.get("/detail", response_model=LogCollectScriptDetail)
async def get_script(
    code: str = Query(min_length=1, max_length=128),
    revision: int | None = Query(default=None, ge=0),
    arch: str | None = Query(default=None),
    service: LogCollectScriptService = Depends(get_service),
) -> LogCollectScriptDetail:
    rows = await service.list_scripts()
    row = next((item for item in rows if item["code"] == code), None)
    if row is None:
        raise HTTPException(status_code=404, detail=f"脚本不存在：{code}")
    content_bytes = await service.content_of(code, arch, revision)
    if content_bytes is None:
        raise HTTPException(status_code=404, detail=f"脚本版本不存在：{code} v{revision}")
    # 二进制只回元数据：文本域承载不了 ELF，且会把响应体撑到几 MB。
    is_binary = looks_binary(content_bytes, code)
    content = None if is_binary else content_bytes.decode("utf-8", errors="replace")
    return LogCollectScriptDetail(**row, content=content, binary=is_binary)


@router.get("/revisions", response_model=LogCollectScriptRevisionListResponse)
async def list_revisions(
    code: str = Query(min_length=1, max_length=128),
    arch: str | None = Query(default=None),
    service: LogCollectScriptService = Depends(get_service),
) -> LogCollectScriptRevisionListResponse:
    rows = await service.list_revisions(code, arch)
    return LogCollectScriptRevisionListResponse(revisions=rows)


@router.get("/revision", response_model=LogCollectScriptRevisionDetail)
async def get_revision(
    code: str = Query(min_length=1, max_length=128),
    revision: int = Query(ge=1),
    arch: str | None = Query(default=None),
    service: LogCollectScriptService = Depends(get_service),
) -> LogCollectScriptRevisionDetail:
    row = await service.get_revision(code, revision, arch)
    if row is None:
        raise HTTPException(status_code=404, detail=f"脚本版本不存在：{code} v{revision}")
    return LogCollectScriptRevisionDetail(**row)


@router.post("/validate", response_model=LogCollectScriptValidationResponse)
async def validate_script(payload: LogCollectScriptValidateRequest) -> LogCollectScriptValidationResponse:
    """保存前试算：纯函数，不落库、不读库，返回实际会下发的摘要。"""
    try:
        code = validate_code(payload.code)
        arch = normalize_arch(payload.arch)
        raw, is_binary = normalize_payload(payload.content)
    except ScriptError as exc:
        return LogCollectScriptValidationResponse(ok=False, code=payload.code, issues=[str(exc)])
    if is_binary:
        # 文本 interface 不可能装下 ELF；这里只给出"请走二进制上传"的明确指引。
        return LogCollectScriptValidationResponse(
            ok=True,
            code=code,
            arch=arch,
            interpreter="binary",
            interpreter_source="binary",
            binary=True,
            content_sha256=sha256_of(raw),
            content_bytes=len(raw),
            warnings=["内容判定为二进制：保存请使用「导入二进制」，文本接口不会保存这类内容"],
        )
    try:
        interpreter, interpreter_source, warnings = resolve_interpreter(
            code, raw.decode("utf-8"), payload.interpreter
        )
    except ScriptError as exc:
        return LogCollectScriptValidationResponse(ok=False, code=payload.code, issues=[str(exc)])
    return LogCollectScriptValidationResponse(
        ok=True,
        code=code,
        interpreter=interpreter,
        interpreter_source=interpreter_source,
        warnings=warnings,
        content_sha256=sha256_of(raw),
        content_bytes=len(raw),
        arch=arch,
        binary=False,
    )


@router.post("/create")
async def create_script(
    payload: LogCollectScriptCreateRequest,
    service: LogCollectScriptService = Depends(get_service),
    x_admin_user: str | None = Header(default=None, alias="X-Admin-User"),
) -> dict[str, Any]:
    try:
        result = await service.create(
            code=payload.code,
            content=payload.content,
            name=payload.name,
            interpreter=payload.interpreter,
            change_note=payload.change_note,
            source=payload.source,
            actor=x_admin_user,
            trace_id=get_current_trace_id(),
            arch=payload.arch,
        )
    except ScriptError as exc:
        raise _http_error(exc) from exc
    await _audit(
        "log_collect.script.create",
        result["code"],
        {
            "arch": result["arch"],
            "revision": result["revision"],
            "sha256": result["content_sha256"],
            "bytes": result["content_bytes"],
        },
        x_admin_user,
    )
    _log(
        "log_collect_script_write",
        "新建收集脚本",
        code=result["code"],
        arch=result["arch"],
        revision=result["revision"],
        sha256=result["content_sha256"],
        updated_by=x_admin_user,
    )
    return result


@router.post("/import")
async def import_script(
    payload: LogCollectScriptCreateRequest,
    service: LogCollectScriptService = Depends(get_service),
    x_admin_user: str | None = Header(default=None, alias="X-Admin-User"),
) -> dict[str, Any]:
    """导入：与新建同一套校验，只把来源记成 import（文件名取上传文件名）。"""
    return await create_script(payload.model_copy(update={"source": "import"}), service, x_admin_user)


@router.post("/save")
async def save_script(
    payload: LogCollectScriptCreateRequest,
    service: LogCollectScriptService = Depends(get_service),
    x_admin_user: str | None = Header(default=None, alias="X-Admin-User"),
) -> dict[str, Any]:
    """保存新版本。内置脚本 = 覆写（可恢复默认），平台新增脚本 = 迭代。"""
    started = time.perf_counter()
    try:
        result = await service.save(
            code=payload.code,
            content=payload.content,
            name=payload.name,
            interpreter=payload.interpreter,
            change_note=payload.change_note,
            actor=x_admin_user,
            trace_id=get_current_trace_id(),
            arch=payload.arch,
        )
    except ScriptError as exc:
        raise _http_error(exc) from exc
    duration_ms = round((time.perf_counter() - started) * 1000, 1)
    await _audit(
        "log_collect.script.save",
        result["code"],
        {
            "arch": result["arch"],
            "revision": result["revision"],
            "sha256": result["content_sha256"],
            "bytes": result["content_bytes"],
            "change_note": result.get("change_note"),
            "duration_ms": duration_ms,
        },
        x_admin_user,
    )
    _log(
        "log_collect_script_write",
        "保存收集脚本新版本",
        code=result["code"],
        arch=result["arch"],
        revision=result["revision"],
        sha256=result["content_sha256"],
        bytes=result["content_bytes"],
        duration_ms=duration_ms,
        updated_by=x_admin_user,
    )
    return result


@router.post("/binary")
async def upload_binary(
    request: Request,
    code: str = Query(min_length=1, max_length=64),
    arch: str = Query(min_length=1, max_length=16),
    name: str | None = Query(default=None, max_length=64),
    change_note: str | None = Query(default=None, max_length=200),
    mode: str = Query(default="create", pattern="^(create|save)$"),
    service: LogCollectScriptService = Depends(get_service),
    x_admin_user: str | None = Header(default=None, alias="X-Admin-User"),
) -> dict[str, Any]:
    """上传架构专属二进制变体（请求体是原始字节，不是 JSON）。

    为什么单独一个端点而不是给 ``/save`` 加 base64 字段：
    1. 网关对 JSON 请求体在 1MiB 处拦截，而插件里的原生程序常有好几 MB；
    2. base64 让传输体积膨胀 37%，还要在两侧各写一遍编解码。

    为什么必须显式给 ``arch``：二进制没有 shebang 也没有可靠后缀，
    平台不可能自行判断它是 x86_64 还是 aarch64；猜错会让节点 exec format error。
    """
    if arch.strip().lower() == "any":
        raise HTTPException(status_code=422, detail="架构必须是 x86_64 或 aarch64：二进制不能是架构无关的")
    body = await request.body()
    if not body:
        raise HTTPException(status_code=422, detail="请求体为空：请直接上传二进制文件字节")
    if len(body) > MAX_SCRIPT_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"文件过大：{len(body)} 字节（上限 {MAX_SCRIPT_BYTES}）",
        )
    if not looks_binary(body, code):
        raise HTTPException(
            status_code=422,
            detail="内容不是二进制（既非 ELF 也没有非法 UTF-8/空字符）：文本脚本请走「导入脚本」",
        )
    started = time.perf_counter()
    try:
        if mode == "save":
            result = await service.save(
                code=code,
                content=body,
                name=name,
                interpreter=None,
                change_note=change_note,
                actor=x_admin_user,
                trace_id=get_current_trace_id(),
                arch=arch,
            )
        else:
            result = await service.create(
                code=code,
                content=body,
                name=name,
                interpreter=None,
                change_note=change_note,
                source="import",
                actor=x_admin_user,
                trace_id=get_current_trace_id(),
                arch=arch,
            )
    except ScriptError as exc:
        raise _http_error(exc) from exc
    duration_ms = round((time.perf_counter() - started) * 1000, 1)
    await _audit(
        "log_collect.script.binary",
        result["code"],
        {
            "arch": result["arch"],
            "revision": result["revision"],
            "sha256": result["content_sha256"],
            "bytes": result["content_bytes"],
            "mode": mode,
            "duration_ms": duration_ms,
        },
        x_admin_user,
    )
    _log(
        "log_collect_script_write",
        "上传二进制脚本变体",
        code=result["code"],
        arch=result["arch"],
        revision=result["revision"],
        sha256=result["content_sha256"],
        bytes=result["content_bytes"],
        mode=mode,
        duration_ms=duration_ms,
        updated_by=x_admin_user,
    )
    return result


@router.post("/reset")
async def reset_script(
    code: str = Query(min_length=1, max_length=128),
    arch: str | None = Query(default=None),
    service: LogCollectScriptService = Depends(get_service),
    x_admin_user: str | None = Header(default=None, alias="X-Admin-User"),
) -> dict[str, Any]:
    """恢复默认：删除该 code 的覆写行，退回随镜像发布的快照。

    ``arch`` 不给时连架构变体一起清掉：快照里只有一份架构无关的文本原件，
    二进制变体是平台加上去的，恢复默认就该回到快照状态。
    """
    try:
        changed = await service.reset(code, arch)
    except ScriptError as exc:
        raise _http_error(exc) from exc
    await _audit("log_collect.script.reset", code, {"changed": changed, "arch": arch}, x_admin_user)
    _log("log_collect_script_write", "恢复默认收集脚本", code=code, arch=arch, changed=changed, updated_by=x_admin_user)
    return {"code": code, "arch": arch, "changed": changed, "customized": False}


@router.patch("/enabled")
async def set_enabled(
    code: str = Query(min_length=1, max_length=128),
    enabled: bool = Query(),
    arch: str | None = Query(default=None),
    service: LogCollectScriptService = Depends(get_service),
    x_admin_user: str | None = Header(default=None, alias="X-Admin-User"),
) -> dict[str, Any]:
    """启停：停用后任何场景引用它都会在保存/下发两处被挡住。"""
    try:
        await service.set_enabled(code, enabled, arch)
    except ScriptError as exc:
        raise _http_error(exc) from exc
    await _audit("log_collect.script.enabled", code, {"enabled": enabled, "arch": arch}, x_admin_user)
    _log("log_collect_script_write", "启停收集脚本", code=code, enabled=enabled, arch=arch, updated_by=x_admin_user)
    return {"code": code, "enabled": enabled, "arch": arch}


@router.get("/references", response_model=LogCollectScriptReferenceListResponse)
async def list_references(
    code: str = Query(min_length=1, max_length=128),
    service: LogCollectScriptService = Depends(get_service),
) -> LogCollectScriptReferenceListResponse:
    """反查引用：删除/停用前的拦截依据，也是"改这个脚本会影响谁"的答案。"""
    refs = await service.references(code)
    return LogCollectScriptReferenceListResponse(references=refs)


@router.delete("")
async def delete_script(
    code: str = Query(min_length=1, max_length=128),
    arch: str | None = Query(default=None),
    service: LogCollectScriptService = Depends(get_service),
    x_admin_user: str | None = Header(default=None, alias="X-Admin-User"),
) -> dict[str, Any]:
    """删除平台新增脚本；内置脚本只能恢复默认，且任何被引用的脚本都不允许删除。"""
    try:
        refs = await service.references(code)
        if refs:
            raise ScriptError(
                "脚本仍被场景引用（" + "、".join(f"{r['kind']}:{r['target']}" for r in refs) + "），请先解除引用",
                "conflict",
            )
        changed = await service.delete_script(code, arch)
    except ScriptError as exc:
        raise _http_error(exc) from exc
    await _audit("log_collect.script.delete", code, {"changed": changed, "arch": arch}, x_admin_user)
    _log("log_collect_script_write", "删除收集脚本", code=code, arch=arch, changed=changed, updated_by=x_admin_user)
    return {"code": code, "arch": arch, "changed": changed}
