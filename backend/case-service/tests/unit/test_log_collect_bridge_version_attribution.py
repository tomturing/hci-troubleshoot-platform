"""旧版桥误判改判测试。

不变量：只有「桥版本确旧 + 错误码确属已知旧版缺陷」才把错误码换成升级提示。
任何一侧不成立都必须保持原码——真实节点问题绝不能甩给版本。
Q2026111600505 / Q2026113000105：v2.36.0-28-g2dd1d13d 的 find 双目录探测被误判成
LC-SPC-001，客户被引导去核对节点目录，实际只需升级 exe。
"""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest
from app.models.log_collect import LogCollectTask
from app.repositories.log_collect_repo import LogCollectTaskRepository
from app.schemas.log_collect import LogCollectTaskPatch
from app.services.log_collect_service import (
    BRIDGE_VERSION_FIXED_CODES,
    BRIDGE_VERSION_OUTDATED_CODE,
    LogCollectService,
    _clean_bridge_version,
    _is_bridge_version_below,
)


class _FakeRepo:
    def __init__(self, version: str | None) -> None:
        self.version = version

    async def get_active_bridge_version(self, case_id: str) -> str | None:
        return self.version


def _service(version: str | None) -> LogCollectService:
    service = object.__new__(LogCollectService)
    service.repository = _FakeRepo(version)
    return service


def _task(code: str = "LC-SPC-001", status: str = "failed", detail: dict | None = None):
    return SimpleNamespace(
        case_id="Q2026113000105",
        task_id="task-1",
        status=status,
        error_code=code,
        detail=detail or {},
        trace_id="trace-1",
    )


class TestVersionHelpers:
    @pytest.mark.parametrize(
        "raw,expected",
        [
            ("v2.36.0-28-g2dd1d13d", "v2.36.0-28-g2dd1d13d"),
            ("2.37.0", "2.37.0"),
            ("", ""),
            (None, ""),
            ("not a version", ""),
            ("v2.36", ""),
        ],
    )
    def test_clean_bridge_version(self, raw: str | None, expected: str) -> None:
        assert _clean_bridge_version(raw) == expected

    @pytest.mark.parametrize(
        "version,fixed_in,expected",
        [
            ("v2.36.0-28-g2dd1d13d", "2.37.0", True),
            ("2.36.9", "2.37.0", True),
            ("2.9.0", "2.37.0", True),  # 数字比较，不能按字典序
            ("v2.37.0", "2.37.0", False),
            ("v2.38.0-34-gdc063161", "2.37.0", False),
            ("not a version", "2.37.0", False),
        ],
    )
    def test_is_below(self, version: str, fixed_in: str, expected: bool) -> None:
        assert _is_bridge_version_below(version, fixed_in) is expected


class TestAttributeBridgeVersion:
    @pytest.mark.asyncio
    async def test_outdated_version_with_sensitive_code_rewrites(self) -> None:
        """旧版 + 已知旧版缺陷码 → 换成明确要求升级的码，并留审计。"""
        task = _task()
        await _service("v2.36.0-28-g2dd1d13d").attribute_bridge_version(task)
        assert task.error_code == BRIDGE_VERSION_OUTDATED_CODE
        audit = task.detail["bridge_version_attribution"]
        assert audit["from"] == "LC-SPC-001"
        assert audit["bridge_version"] == "v2.36.0-28-g2dd1d13d"
        assert audit["fixed_in"] == BRIDGE_VERSION_FIXED_CODES["LC-SPC-001"]

    @pytest.mark.asyncio
    async def test_new_version_with_sensitive_code_keeps_original(self) -> None:
        """新版桥报同样错误码是真实节点问题，不得甩给版本。"""
        task = _task()
        await _service("v2.38.0-34-gdc063161").attribute_bridge_version(task)
        assert task.error_code == "LC-SPC-001"
        assert "bridge_version_attribution" not in task.detail

    @pytest.mark.asyncio
    async def test_outdated_version_with_unsensitive_code_keeps_original(self) -> None:
        """旧版但错误码不在已知集合：可能是真实环境问题，不能一概算版本。"""
        task = _task(code="LC-ENV-004")
        await _service("v2.36.0-28-g2dd1d13d").attribute_bridge_version(task)
        assert task.error_code == "LC-ENV-004"

    @pytest.mark.asyncio
    async def test_missing_or_dirty_version_fails_open(self) -> None:
        """版本缺失/脏值一律不改判，与前端版本提示同一原则。"""
        for raw in (None, "", "not a version", "v2.36"):
            task = _task()
            await _service(raw).attribute_bridge_version(task)
            assert task.error_code == "LC-SPC-001"

    @pytest.mark.asyncio
    async def test_non_failed_task_untouched(self) -> None:
        """成功/进行中的任务没有失败归因，不能挂升级提示。"""
        for status in ("completed", "collecting", "pending"):
            task = _task(status=status)
            await _service("v2.36.0-28-g2dd1d13d").attribute_bridge_version(task)
            assert task.error_code == "LC-SPC-001"

    @pytest.mark.asyncio
    async def test_empty_code_not_touched(self) -> None:
        """空码由 attribute_failure 负责补，版本归因不越权。"""
        task = _task(code="")
        await _service("v2.36.0-28-g2dd1d13d").attribute_bridge_version(task)
        assert task.error_code == ""


class TestSaveBoundary:
    @pytest.mark.asyncio
    async def test_update_task_failed_rewrites_at_save_boundary(self) -> None:
        """真实保存路径必须调用版本归因，否则单独测方法没有意义。"""
        repo = MagicMock(spec=LogCollectTaskRepository)
        task = MagicMock(spec=LogCollectTask)
        task.status = "collecting"
        task.progress = 0
        task.case_id = "Q2026113000105"
        task.task_id = "11111111-1111-1111-1111-111111111111"
        task.error_code = "LC-SPC-001"
        task.error_message = "场景清单写入未通过：192.168.4.233 — 场景清单目录缺失"
        task.detail = {}
        task.trace_id = "trace-1"
        task.created_by = "client-1"
        repo.get_by_id = AsyncMock(return_value=task)
        repo.get_active_bridge_version = AsyncMock(return_value="v2.36.0-28-g2dd1d13d")
        repo.flush = AsyncMock()
        repo.refresh = AsyncMock()
        service = LogCollectService(repo)

        await service.update_task(str(task.task_id), LogCollectTaskPatch(status="failed"))

        assert task.error_code == BRIDGE_VERSION_OUTDATED_CODE
        repo.get_active_bridge_version.assert_awaited_once_with("Q2026113000105")
