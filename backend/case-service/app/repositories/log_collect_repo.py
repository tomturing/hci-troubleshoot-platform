"""日志收集任务数据访问层。"""

from __future__ import annotations

import json
from typing import Any

from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from ..models.log_collect import LogCollectTask
from ..schemas.log_collect import ACTIVE_STATUSES


class LogCollectTaskRepository:
    """任务表 CRUD。

    事务边界由 DatabaseManager 的 session 生成器统一提交，本层只 flush。
    """

    def __init__(self, session: AsyncSession):
        self.session = session

    async def create(self, task: LogCollectTask) -> LogCollectTask:
        self.session.add(task)
        await self.session.flush()
        await self.session.refresh(task)
        return task

    async def get_by_id(self, task_id) -> LogCollectTask | None:
        result = await self.session.execute(select(LogCollectTask).where(LogCollectTask.task_id == task_id))
        return result.scalar_one_or_none()

    async def get_active_bridge_version(self, case_id: str) -> str | None:
        """取该工单当前活跃客户端上报的桥版本。

        bridge_hello 是老功能，旧 exe 也会上报，所以这是识别「现场跑的是旧版」的
        唯一可靠来源：detail.bridge_version 只有走到证据路由才会写，create 前就被
        拒绝的任务拿不到它（Q2026113000105 实测）。按 last_seen 倒序而不按 is_active，
        避免活跃标记尚未切换时漏判；白名单在 service 层做。
        """
        result = await self.session.execute(
            text(
                "SELECT bridge_version FROM case_log_collect_client "
                "WHERE case_id = :case_id AND bridge_version IS NOT NULL "
                "ORDER BY is_active DESC, last_seen_at DESC LIMIT 1"
            ),
            {"case_id": case_id},
        )
        row = result.first()
        return str(row[0]) if row and row[0] else None

    async def get_active_by_case(self, case_id: str) -> LogCollectTask | None:
        """返回该工单的活跃任务（同一工单最多一个，见部分唯一索引）。"""
        result = await self.session.execute(
            select(LogCollectTask)
            .where(LogCollectTask.case_id == case_id)
            .where(LogCollectTask.status.in_(ACTIVE_STATUSES))
            .order_by(LogCollectTask.created_at.desc())
            .limit(1)
        )
        return result.scalar_one_or_none()

    async def list_by_case(
        self,
        case_id: str,
        *,
        created_by: str | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[LogCollectTask], int]:
        """按工单查询任务。

        ``created_by`` 非空时只返回该身份创建的任务：同一工单号可能被多个客户端
        复用（日志收集入口允许跨客户端指定），任务详情按创建者隔离。
        """
        filters = [LogCollectTask.case_id == case_id]
        if created_by is not None:
            filters.append(LogCollectTask.created_by == created_by)

        total_result = await self.session.execute(select(func.count()).select_from(LogCollectTask).where(*filters))
        total = int(total_result.scalar_one() or 0)
        result = await self.session.execute(
            select(LogCollectTask)
            .where(*filters)
            .order_by(LogCollectTask.created_at.desc())
            .limit(limit)
            .offset(offset)
        )
        return list(result.scalars().all()), total

    async def update_upload_progress(self, task_id, progress: dict[str, Any]) -> None:
        """把分片上传进度原子合并进 ``detail.upload_progress``。

        为什么用一条原生 SQL 而不是"读出 task → 改 detail → flush"：

        - 分片上传是两个 case-service 副本轮流接的，同一任务的不同分片会并发落库，
          读-改-写必然互相覆盖，最后 detail 里只剩某一片的进度；
        - ``||`` 是库内原子合并，只动一个 key，不会碰 detail 里其它字段
          （例如 ``data_correction`` 审计）。

        只写进度、不参与交付判定：进度是给人看的可观测性数据，
        任何情况下都不该反过来影响上传本身。
        """
        await self.session.execute(
            text(
                "UPDATE log_collect_task "
                "SET detail = coalesce(detail, '{}'::jsonb) "
                "|| jsonb_build_object('upload_progress', cast(:progress AS jsonb)) "
                "WHERE task_id = :task_id"
            ),
            {"task_id": str(task_id), "progress": json.dumps(progress, ensure_ascii=False)},
        )

    async def merge_detail(
        self,
        task_id,
        patch: dict[str, Any],
        deletes: list[str] | None = None,
    ) -> dict[str, Any]:
        """把一组 detail 键原子合并进任务行，返回合并后的完整 detail。

        为什么必须走库内合并：``detail`` 是被多个写入方共享的证据容器——内容核验
        （``artifact_*``）、交付证据（``delivery_evidence``/``p1_archive_check``）、
        运行时状态、周期对账各写各的，且来自不同请求甚至不同副本。读-改-写会在
        写回时把对方刚落库的键整块抹掉：2026-11-30 的对账路径（#1716）与
        2026-12-01 的 verify-archive 路径（Q2026120100226）都是这样丢结论的。

        ``||`` 只动本次负责的键，``-`` 只删显式要求删除的键（值显式为 null 的键
        按删除处理，与 PATCH 的既有语义一致）。
        """
        result = await self.session.execute(
            text(
                "UPDATE log_collect_task "
                "SET detail = (coalesce(detail, '{}'::jsonb) || cast(:patch AS jsonb)) "
                "- cast(:deletes AS text[]), "
                "    updated_at = CURRENT_TIMESTAMP "
                "WHERE task_id = :task_id "
                "RETURNING detail"
            ),
            {
                "task_id": str(task_id),
                "patch": json.dumps(patch, ensure_ascii=False, default=str),
                "deletes": list(deletes or []),
            },
        )
        row = result.first()
        return dict(row[0]) if row and row[0] is not None else {}

    async def flush(self) -> None:
        await self.session.flush()

    async def commit(self) -> None:
        """显式提交当前事务。

        默认事务边界由请求收尾统一提交，本层只 flush；但 complete 是例外：
        合并是分钟级纯文件 IO，必须先结束只读事务（30s idle 超时会杀连接），
        落库后又必须立即放行行锁给代传 trigger（否则自死锁）。这两处
        不能等到请求收尾，只能显式提交。
        """
        await self.session.commit()

    async def refresh(self, task: LogCollectTask) -> None:
        await self.session.refresh(task)
