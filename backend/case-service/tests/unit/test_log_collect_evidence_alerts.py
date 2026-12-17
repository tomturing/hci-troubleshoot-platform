"""回归：证据上报的旁路派生不得遮蔽 sqlalchemy.text。

现场（2026-11-24 Q2026091700436）：POST /process-logs 返回 500，
栈底是 ``TypeError: 'str' object is not callable`` —— `_sync_collect_alerts` 里
``text = gzip.decompress(content).decode(...)`` 遮蔽了模块级导入的 ``text``，
紧接着 ``text("SELECT detail ...")`` 就炸了。

后果不是"少一条告警"：桥收到 500 会认为证据没上报成功，证据清单因此缺失，
客户界面 S7 证据回传只能显示「未知」；而进程日志正文其实早已 commit 入库。
"""

from __future__ import annotations

import ast
import gzip
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import pytest
from app.routes import log_collect_evidence as evidence_routes
from app.routes.log_collect_evidence import _sync_collect_alerts

# 与生产路径一致：只有 collection_log.log 会触发告警派生
PATH = "/sf/log/today/acli/plugins/log_collect/collection_log.log"
SOURCE = (
    Path(__file__).resolve().parents[2] / "app" / "routes" / "log_collect_evidence.py"
)
TRACE = "lc-Q2026091700436-1795507681995"


def _payload() -> MagicMock:
    payload = MagicMock()
    payload.host = "192.168.20.11"
    payload.collected_at = None
    return payload


def _select_result(detail, error_code: str = "", status: str = "failed") -> MagicMock:
    result = MagicMock()
    result.first.return_value = (detail, error_code, status)
    return result


@pytest.mark.asyncio
async def test_sync_collect_alerts_reaches_update_without_shadowing_text() -> None:
    """正常路径必须真的执行到 UPDATE，而不是在 SELECT 处抛 TypeError。"""
    session = AsyncMock()
    session.execute.return_value = _select_result({"collect_alerts": None})
    service = MagicMock()
    service.repository.session = session

    content = gzip.compress(
        b"2026-11-23 15:12:23,893 - single_collect.py[line:265] - ERROR: "
        b"failed add /sf/etc/isv-guide/cert.png to tar, "
        b"error: [Errno 5] Input/output error\n"
    )
    await _sync_collect_alerts(
        service,
        task_id=uuid4(),
        path=PATH,
        payload=_payload(),
        content=content,
        trace_id=TRACE,
    )

    # 两次 execute：SELECT detail，然后 UPDATE detail
    assert session.execute.await_count == 2
    update_stmt = session.execute.await_args_list[1].args[0]
    # 第一参数必须是 SQLAlchemy 的 TextClause（被遮蔽时会退化成 str，这里就红）
    assert hasattr(update_stmt, "compile"), "SQL 必须是 TextClause，不能是 str"
    assert "UPDATE log_collect_task" in str(update_stmt)


@pytest.mark.asyncio
async def test_sync_collect_alerts_marks_package_failure_for_reconciliation() -> None:
    """节点日志证明打包写盘失败时，SQL 必须把泛化 LC-EXEC-003 订正为 LC-COLLECT-003。"""
    session = AsyncMock()
    session.execute.return_value = _select_result(
        {"collect_alerts": None}, error_code="LC-EXEC-003"
    )
    service = MagicMock()
    service.repository.session = session

    content = gzip.compress(
        b"use zip compress dir: /sf/data/local/acli/tmp/data/log_collect/Q2026121600183, "
        b"code: 15, error: Permission denied\n"
    )
    await _sync_collect_alerts(
        service,
        task_id=uuid4(),
        path=PATH,
        payload=_payload(),
        content=content,
        trace_id=TRACE,
    )

    assert session.execute.await_count == 2
    update_stmt, params = session.execute.await_args_list[1].args
    assert params["package_failed"] is True
    sql = str(update_stmt)
    assert "LC-COLLECT-003" in sql
    assert "LC-EXEC-003" in sql
    assert "error_code_reconciliation" in sql


@pytest.mark.asyncio
async def test_sync_collect_alerts_interrupted_zip_does_not_reconcile() -> None:
    """zip 143 只是超时中断，不证明包未生成，不能把主码改成 LC-COLLECT-003。"""
    session = AsyncMock()
    session.execute.return_value = _select_result(
        {"collect_alerts": None}, error_code="LC-EXEC-003"
    )
    service = MagicMock()
    service.repository.session = session

    content = gzip.compress(
        b"use zip compress dir: /sf/data/local/acli/tmp/data/log_collect/Q1, code: 143, error: timeout\n"
    )
    await _sync_collect_alerts(
        service,
        task_id=uuid4(),
        path=PATH,
        payload=_payload(),
        content=content,
        trace_id=TRACE,
    )

    params = session.execute.await_args_list[1].args[1]
    assert params["package_failed"] is False


@pytest.mark.asyncio
async def test_sync_collect_alerts_reconciles_when_alerts_unchanged(monkeypatch) -> None:
    """历史告警早已入库时，重传同一份日志也必须继续把 LC-EXEC-003 订正。"""
    alert = {"code": "LC-COLLECT-003", "interrupted": False, "line": "zip code: 15"}
    monkeypatch.setattr(evidence_routes, "extract_collect_alerts", lambda *a, **k: [alert])
    monkeypatch.setattr(evidence_routes, "merge_collect_alerts", lambda *a, **k: [alert])
    session = AsyncMock()
    session.execute.return_value = _select_result(
        {"collect_alerts": [alert]}, error_code="LC-EXEC-003"
    )
    service = MagicMock()
    service.repository.session = session

    await _sync_collect_alerts(
        service,
        task_id=uuid4(),
        path=PATH,
        payload=_payload(),
        content=gzip.compress(b"same log"),
        trace_id=TRACE,
    )

    assert session.execute.await_count == 2
    params = session.execute.await_args_list[1].args[1]
    assert params["package_failed"] is True


@pytest.mark.asyncio
async def test_sync_collect_alerts_skips_unchanged_reconciled(monkeypatch) -> None:
    """告警未变化且主码已是 LC-COLLECT-003 时不再重复 UPDATE。"""
    alert = {"code": "LC-COLLECT-003", "interrupted": False, "line": "zip code: 15"}
    monkeypatch.setattr(evidence_routes, "extract_collect_alerts", lambda *a, **k: [alert])
    monkeypatch.setattr(evidence_routes, "merge_collect_alerts", lambda *a, **k: [alert])
    session = AsyncMock()
    session.execute.return_value = _select_result(
        {"collect_alerts": [alert]}, error_code="LC-COLLECT-003"
    )
    service = MagicMock()
    service.repository.session = session

    await _sync_collect_alerts(
        service,
        task_id=uuid4(),
        path=PATH,
        payload=_payload(),
        content=gzip.compress(b"same log"),
        trace_id=TRACE,
    )

    assert session.execute.await_count == 1


@pytest.mark.asyncio
async def test_sync_collect_alerts_ignores_non_collection_log() -> None:
    """非采集插件日志直接返回：不查库，也不报错。"""
    session = AsyncMock()
    service = MagicMock()
    service.repository.session = session

    await _sync_collect_alerts(
        service,
        task_id=uuid4(),
        path="/sf/log/today/acli/acli.log",
        payload=_payload(),
        content=gzip.compress(b"anything"),
        trace_id=TRACE,
    )
    session.execute.assert_not_awaited()


def test_sync_does_not_assign_name_text() -> None:
    """静态防线：该函数内禁止再出现名为 text 的赋值（本次 bug 的最小复现条件）。"""
    tree = ast.parse(SOURCE.read_text(encoding="utf-8"))
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == (
            "_sync_collect_alerts"
        ):
            assigned = {
                target.id
                for child in ast.walk(node)
                if isinstance(child, ast.Assign)
                for target in child.targets
                if isinstance(target, ast.Name)
            }
            assert "text" not in assigned, "禁止遮蔽 sqlalchemy.text"
            return
    raise AssertionError("_sync_collect_alerts 不存在")
