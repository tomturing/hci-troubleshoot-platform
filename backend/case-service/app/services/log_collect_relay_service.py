"""日志收集制品代传 5888（P2 段③）。

语义来自 5888 服务端源码实测（`/acli/app.py`、`process_upload.py`）：

1. `init_upload` **每次** 生成新的 `upload_id`，不会复用旧会话 → 平台必须持久化；
2. `upload_chunk` 只校验会话存在且未过期（24h），**支持续传**；
3. 同 `chunk_index` 重传幂等（分片文件覆盖写，`uploaded_size` 不重复累加）；
4. 收齐后返回 `{"status":"complete"}`，但归档由 `process_upload.py` 异步完成；
5. 归档成功后服务端删除会话 JSON → `upload_status` 返回 **404 才算真正落地**；
6. `complete` 之后不得再传任何分片：异常分支只清理分片不删会话，再传会重复派发。

职责边界：平台只做"搬运与确认"，不解析日志内容，也不自动清理任何文件。
"""

from __future__ import annotations

import asyncio
import hashlib
import logging
import math
import re
import time
from contextlib import suppress
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

import httpx
from sqlalchemy import and_, func, or_, select, update

from ..config import settings
from ..domain.log_collect_archive import judge_archive
from ..models.log_collect import LogCollectTask
from .log_collect_storage import LocalLogCollectStorage

logger = logging.getLogger(__name__)

RELAY_STATUS_VALUES = ("none", "pending", "running", "success", "failed")

# 5888 归档文件名契约：只接受「工单号 + .zip」。这是服务端硬约束（实测 400
# Invalid filename），不是平台的命名偏好；缺了它代传在 init_upload 就失败。
# 注意与归档目录一致：`/sf/log/<工单号>/<工单号>.zip`。
SANGFOR_ARCHIVE_NAME_RE = re.compile(r"Q\d{13}")

# 链尾归档确认：只在 relay success 前做一次有界探测，确认成功永不重复探测。
# archive_missing 可能是 5888 异步合片的短暂竞态，给 3 次退避；其余否定是确定性结论。
ARCHIVE_CONFIRM_DELAYS = (0.0, 2.0, 6.0)

# ── 进程级 drain（退出）信号 ─────────────────────────────────────────────────
# 滚动发布/缩容时 kubelet 发 SIGTERM，uvicorn 只等「HTTP 在途请求」，
# 进程内 asyncio 后台任务不在它的保护范围内。历史实现直接 cancel()，
# 会把正在发送的 /upload_chunk 从中间切断：5888 收到残缺 multipart 后返回
# 400「No form data in chunk upload」（2026-11-23 Q2026112300730：785 片只
# 传了 168 片，5888 上根本没有包）。
#
# 正确做法是「分片边界让位」：每片开始前检查 drain 标志，命中就交还 pending，
# 由下一个实例从 relay_chunk_index+1 续传（5888 会话 24h 内有效）。这样退出
# 永远不会产生残缺请求，也不会把任务打成 failed。
_DRAIN_REQUESTED = asyncio.Event()


class RelayDrainingError(Exception):
    """进程正在退出：在分片边界主动让位。它不是失败，不能写 failed/错误码。"""


def begin_drain() -> None:
    """进程进入退出流程：停止接单，并让在飞任务在下一个分片边界让位。"""

    _DRAIN_REQUESTED.set()


def drain_requested() -> bool:
    return _DRAIN_REQUESTED.is_set()


def reset_drain() -> None:
    """仅测试与同进程内重新启用代传时使用（生产进程退出即销毁，无需复位）。"""

    _DRAIN_REQUESTED.clear()


class SangforRelayError(Exception):
    """代传类异常（错误码与传输层一致）。"""

    def __init__(self, message: str, code: str = "LC-TRANSFER-003"):
        super().__init__(message)
        self.code = code


class ArchiveAlreadyExistsError(Exception):
    """init_upload 返回 409 duplicate_archive：同 sha256 的规范名归档已落盘。

    携带服务端响应的 size/reason/stored_name，供 service 层严格校验后决定
    「直接链尾确认」而非重传。它不是失败，不能写 failed/错误码。
    """

    def __init__(self, size: int, reason: str, stored_name: str):
        super().__init__(f"归档已存在（reason={reason} size={size}）")
        self.size = size
        self.reason = reason
        self.stored_name = stored_name


class SangforRelayClient:
    """5888 日志服务器协议客户端。

    只实现插件实际使用的三个端点；不引入 5888 的任何鉴权假设
    （生产实测未启用 `ACLI_UPLOAD_TOKEN`，插件自身也不带认证头）。
    """

    def __init__(self, base_url: str, *, chunk_timeout: float = 300.0, token: str = ""):
        self.base_url = base_url.rstrip("/")
        self.chunk_timeout = chunk_timeout
        # 5888 开启 `ACLI_UPLOAD_TOKEN` 后，上传与状态接口都要求 Bearer。
        # 留空表示对方未启用鉴权（现网默认），此时**不发**认证头，保持向后兼容；
        # 两端必须按顺序切换，否则会立刻 401（见事件文档"切换顺序"）。
        self.token = (token or "").strip()

    def _headers(self, *, trace_id: str | None = None, ticket: str | None = None) -> dict[str, str]:
        """构造请求头：P1 票据优先于全局 Bearer。

        写口（init/chunk/status）只认 per-task 票据；给出 ``ticket`` 时绝不退回
        全局 token，否则"票据没配好就静默用全局口令"会让越权判定重新变得模糊。
        """
        headers: dict[str, str] = {}
        credential = (ticket or "").strip() or self.token
        if credential:
            headers["Authorization"] = f"Bearer {credential}"
        if trace_id:
            headers["X-Request-ID"] = trace_id
        return headers

    async def init_upload(
        self,
        client: httpx.AsyncClient,
        filename: str,
        file_size: int,
        *,
        upload_source: str | None = None,
        task_id: str | None = None,
        trace_id: str | None = None,
        ticket: str | None = None,
        sha256: str | None = None,
        force: bool = False,
    ) -> tuple[str, int]:
        files: dict[str, tuple[None, str]] = {
            "filename": (None, filename),
            "file_size": (None, str(file_size)),
        }
        if upload_source:
            files["upload_source"] = (None, upload_source)
        if task_id:
            files["task_id"] = (None, task_id)
        if sha256:
            files["sha256"] = (None, sha256)
        if force:
            # 5888 仅在票据显式授予 force 时接受该标志：跳过旧会话续传与判重，
            # 用于旧会话票据绑定失效后重建上传会话（不覆盖同摘要归档的常规路径）。
            files["force"] = (None, "1")
        response = await client.post(
            f"{self.base_url}/init_upload",
            files=files,
            headers=self._headers(trace_id=trace_id, ticket=ticket),
        )
        # 409 duplicate_archive 不是失败：规范名归档已由同 sha256 的内容落盘
        # （人工上传或上一轮 relay 完成）。转成结构化异常，由 service 层严格
        # 校验后走链尾确认，避免无谓重传 453 片同字节内容。
        if response.status_code == 409:
            try:
                body = response.json()
            except Exception:  # noqa: BLE001 - 非 JSON 的 409 按普通 HTTP 错误处理
                body = {}
            if body.get("error") == "duplicate_archive":
                raise ArchiveAlreadyExistsError(
                    size=int(body.get("size") or 0),
                    reason=str(body.get("reason") or ""),
                    stored_name=str(body.get("stored_name") or ""),
                )
        response.raise_for_status()
        data = response.json()
        upload_id = str(data.get("upload_id") or "")
        chunk_size = int(data.get("chunk_size") or 0)
        if not upload_id or chunk_size <= 0:
            raise SangforRelayError("日志服务器返回无效的 upload_id / chunk_size")
        return upload_id, chunk_size

    async def upload_chunk(
        self,
        client: httpx.AsyncClient,
        *,
        upload_id: str,
        chunk_index: int,
        chunk_total: int,
        filename: str,
        payload: bytes,
        ticket: str | None = None,
    ) -> str:
        """返回服务端 status；`complete` 表示收齐（不代表归档完成）。"""

        response = await client.post(
            f"{self.base_url}/upload_chunk",
            files={
                "upload_id": (None, upload_id),
                "chunk_index": (None, str(chunk_index)),
                "chunk_total": (None, str(chunk_total)),
                "chunk": (filename, payload, ""),
            },
            headers=self._headers(ticket=ticket),
            timeout=self.chunk_timeout,
        )
        response.raise_for_status()
        return str(response.json().get("status") or "")

    async def upload_status(
        self,
        client: httpx.AsyncClient,
        upload_id: str,
        *,
        ticket: str | None = None,
    ) -> dict[str, Any] | None:
        """返回 None 表示会话已不存在：已归档完成或超过 24h 过期。"""

        response = await client.get(
            f"{self.base_url}/upload_status/{upload_id}",
            headers=self._headers(ticket=ticket),
        )
        if response.status_code == 404:
            return None
        response.raise_for_status()
        return response.json()

    async def archive_status(
        self,
        client: httpx.AsyncClient,
        filename: str,
        *,
        ticket: str = "",
    ) -> dict[str, Any]:
        """按产物名查 5888 的归档事实（P1 直传的唯一可核验锚点）。

        为什么不能用 ``upload_status`` 代替：P1 是节点 acli 自己上传的，平台
        从来没有拿到过它的 ``upload_id``；产物名是两侧唯一的公共键。

        ``ticket`` 给出时优先用 P1 票据（绑定产物名、短时效），否则退回全局
        Bearer——这样核验不强制依赖全局密钥，也不会把 P2 通道绑死在核验路径上。
        """
        headers = {"Authorization": f"Bearer {ticket}"} if ticket else self._headers()
        response = await client.get(
            f"{self.base_url}/archive_status",
            params={"filename": filename},
            headers=headers,
        )
        response.raise_for_status()
        return response.json()

    async def archive_manifest(
        self,
        client: httpx.AsyncClient,
        filename: str,
        *,
        stored_name: str = "",
        size: int | None = None,
        size_mode: str = "exact",
        ticket: str = "",
    ) -> tuple[str, dict[str, Any]]:
        """读归档件的中央目录事实（条目数 / 总字节 / 条目列表）。

        为什么必须由 5888 回答：内容核验原先靠客户机 bridge 去读 HCI 节点上的
        临时包，但 P1 直传成功后 acli 会立刻自删该包，探测必然读到"文件不存在"，
        正常交付因此被误判成"包内容无法读取"。归档件是同一份字节的持久副本，
        保留期内不随节点清理消失，是内容事实唯一可靠的来源。

        定位：``stored_name`` 精确优先；没有时用 ``size`` 匹配——同工单重采会把
        旧包改存成 ``Qxxx-时间戳.zip``，规范名只指向最新一份，只有体积能把本任务
        的包挑回来。

        返回 ``(state, data)``：``unsupported`` 表示旧版 5888 没有该端点。
        404 在这里就地降级而不抛异常，让平台可以先于 5888 发布——升级窗口
        不该把一批正常交付打成"有疑点"。
        """
        headers = {"Authorization": f"Bearer {ticket}"} if ticket else self._headers()
        params: dict[str, str] = {"filename": filename}
        if stored_name:
            params["stored_name"] = stored_name
        elif size is not None:
            params["size"] = str(int(size))
            params["size_mode"] = size_mode
        response = await client.get(
            f"{self.base_url}/archive_manifest",
            params=params,
            headers=headers,
        )
        if response.status_code == 404:
            return "unsupported", {}
        response.raise_for_status()
        return "ok", response.json()

    async def upload_progress(self, client: httpx.AsyncClient, filename: str) -> tuple[str, dict[str, Any] | None]:
        """按产物名查 P1 直传的真实进度（5888 新增的只读端点）。

        返回 ``(state, data)``：``unsupported`` 表示旧版 5888 还没部署这个端点。
        404 在这里就地降级而不抛异常，是为了让**平台可以先于 5888 发布**——
        重启 5888 的窗口本来就难约，不该成为平台上线的阻塞。
        """
        response = await client.get(
            f"{self.base_url}/upload_progress",
            params={"filename": filename},
            headers=self._headers(),
        )
        if response.status_code == 404:
            return "unsupported", None
        response.raise_for_status()
        data = response.json()
        return "ok", data if isinstance(data, dict) else None

    async def case_status(
        self,
        client: httpx.AsyncClient,
        case_id: str,
        *,
        ticket: str = "",
        trace_id: str | None = None,
    ) -> tuple[str, dict[str, Any] | None]:
        """查询单个工单在 log-server 上的完整状态（全部归档件 + 全部未过期会话 + 停滞判定）。

        404 返回 ``("unsupported", None)``，允许平台先于 log-server 发布并平滑降级。
        """
        headers = self._headers(trace_id=trace_id)
        if ticket:
            headers["Authorization"] = f"Bearer {ticket}"
        response = await client.get(
            f"{self.base_url}/case_status",
            params={"case_id": case_id},
            headers=headers,
        )
        if response.status_code == 404:
            return "unsupported", None
        response.raise_for_status()
        data = response.json()
        return "ok", data if isinstance(data, dict) else None

    async def batch_case_status(
        self,
        client: httpx.AsyncClient,
        case_ids: list[str],
        *,
        trace_id: str | None = None,
    ) -> tuple[str, dict[str, Any] | None]:
        """批量查询工单在 log-server 上的完整状态（供 HTP 后台定期对账，单次最多 50 个）。

        404/403 返回 ``("unsupported", None)``，确保旧版 log-server 或未配全局 token 时安全降级。
        """
        if not case_ids:
            return "ok", {"items": {}, "count": 0}
        response = await client.post(
            f"{self.base_url}/cases/status/batch",
            json={"case_ids": case_ids[:50]},
            headers=self._headers(trace_id=trace_id),
        )
        if response.status_code in (403, 404):
            return "unsupported", None
        response.raise_for_status()
        data = response.json()
        return "ok", data if isinstance(data, dict) else None


class LogCollectRelayService:
    def __init__(
        self,
        session_factory,
        storage: LocalLogCollectStorage,
        client: SangforRelayClient,
        *,
        poll_interval: float = 5.0,
        archive_timeout: float = 1800.0,
        max_attempts: int = 3,
        retry_base_delay: float = 2.0,
        retry_max_delay: float = 30.0,
        stale_after: float | None = None,
        heartbeat_interval: float | None = None,
        ticket_service: Any | None = None,
    ):
        self.session_factory = session_factory
        self.storage = storage
        self.client = client
        # P2 现签 per-task 票据的签发器（duck typing，避免服务层反向依赖路由层）。
        # 为空/未启用时退回既有全局 Bearer 通道，保证滚动升级与测试环境不中断。
        self.ticket_service = ticket_service
        self.poll_interval = poll_interval
        self.archive_timeout = archive_timeout
        # 瞬时错误重试：采集已在节点侧成功（包已生成），中继/5888 仅因网络抖动或
        # 服务端暂不可达失败时，应退避重试而非直接写 failed，让网络恢复后自动补传。
        self.max_attempts = max(1, int(max_attempts))
        self.retry_base_delay = float(retry_base_delay)
        self.retry_max_delay = float(retry_max_delay)
        # 租约：``relay_status=running`` 只是「有人正在跑」的声明，靠 relay_updated_at
        # 续租才成立。发布/重启/OOM 杀掉的进程不可能自己写终态，租约过期即视为执行者
        # 已死，任何实例都可抢占重跑——这是「代传卡死 running」的唯一通用兜底。
        self.stale_after = float(stale_after or settings.LOG_COLLECT_RELAY_STALE_SECONDS)
        derived = max(5.0, self.stale_after / 4)
        # 心跳必须明显密于租约，且不允许被外部调大到超过租约一半，否则会自我过期。
        self.heartbeat_interval = float(min(heartbeat_interval or derived, self.stale_after / 2))

    # ── 抢占 ────────────────────────────────────────────────────────────────

    async def trigger(self, task_id: UUID, *, force: bool = False) -> bool:
        """抢占式启动：只有把 relay_status 从非 running 改成 running 的调用者才执行。

        ``force`` 用于人工重试。**不带 force 也允许抢占租约已过期的 running**：
        发布/重启杀掉的进程不可能自己写终态，如果只认 force，任务会永远停在
        running，前端只能等到 2 小时轮询超时才敢说「结果未知」，而用户点
        「上传到平台」又会重传整包、且代传依旧不会启动。
        """

        async with self.session_factory() as session:
            result = await session.execute(
                update(LogCollectTask)
                .where(LogCollectTask.task_id == task_id, self._claimable(force))
                .values(relay_status="running", relay_updated_at=func.now())
            )
            await session.commit()
            return (result.rowcount or 0) > 0

    def _stale_cutoff(self) -> datetime:
        return datetime.now(UTC) - timedelta(seconds=self.stale_after)

    def _expired(self, updated_at: datetime | None) -> bool:
        """租约是否已过期。``NULL`` 视为过期：老记录没有心跳，不能因此永久占位。"""

        if updated_at is None:
            return True
        moment = updated_at if updated_at.tzinfo else updated_at.replace(tzinfo=UTC)
        return moment < self._stale_cutoff()

    def lease_expired(self, status: str | None, updated_at: datetime | None) -> bool:
        """对外暴露的租约判定（快照与测试共用同一口径）。"""

        return status == "running" and self._expired(updated_at)

    def _claimable(self, force: bool):
        """可被本次调用抢占的条件：初次执行 / 上次失败 / 租约过期（或 force 的 running）。"""

        claimable = [LogCollectTask.relay_status.in_(["none", "pending", "failed"])]
        if force:
            claimable.append(LogCollectTask.relay_status == "running")
        else:
            claimable.append(
                and_(
                    LogCollectTask.relay_status == "running",
                    or_(
                        LogCollectTask.relay_updated_at.is_(None),
                        LogCollectTask.relay_updated_at < self._stale_cutoff(),
                    ),
                )
            )
        return or_(*claimable)

    async def heartbeat(self, task_id: UUID) -> bool:
        """续租：只在仍为 running 时刷新 relay_updated_at，不碰任何终态。"""

        async with self.session_factory() as session:
            result = await session.execute(
                update(LogCollectTask)
                .where(
                    LogCollectTask.task_id == task_id,
                    LogCollectTask.relay_status == "running",
                )
                .values(relay_updated_at=func.now())
            )
            await session.commit()
            return (result.rowcount or 0) > 0

    async def _heartbeat_loop(self, task_id: UUID) -> None:
        """独立协程续租：单分片 300s 超时、合并等长阻塞期间也不能让租约过期。"""

        while True:
            await asyncio.sleep(self.heartbeat_interval)
            try:
                if not await self.heartbeat(task_id):
                    # 状态已被终态或别的实例接管：停止续租，不能替别人维持租约。
                    return
            except asyncio.CancelledError:
                raise
            except Exception:  # noqa: BLE001 - 心跳失败不能把业务打成失败
                logger.warning("日志包代传心跳失败 task=%s", task_id, exc_info=True)

    async def settle_delivered_relays(self) -> int:
        """收敛「链尾核验已通过、只是状态没写回」的存量任务。

        第一性原理：``delivery_status=delivered`` 的语义是「产物到了平台对象存储」
        （见 log_collect_upload_service 的落库注释），与「已归档到 5888」是两跳。
        旧实现只看 delivered + running/pending 就写 success，会在滚动发布窗口把
        正在代传的任务判成完成：2026-11-23 Q2026112300730 的 785 片中只传了 168 片，
        5888 上连工单目录都不存在，平台却显示已交付。

        因此这里只认唯一权威证据 detail.archive_confirmation.verified=true：
        没有它说明链尾从未核验过，任务必须回到 pending 让代传真正跑完。
        """
        verified = LogCollectTask.detail["archive_confirmation"]["verified"].astext == "true"
        async with self.session_factory() as session:
            result = await session.execute(
                update(LogCollectTask)
                .where(
                    LogCollectTask.delivery_status == "delivered",
                    LogCollectTask.relay_status.in_(["running", "pending"]),
                    verified,
                )
                .values(
                    relay_status="success",
                    relay_updated_at=func.now(),
                    status="completed",
                    progress=100,
                    finished_at=func.coalesce(LogCollectTask.finished_at, func.now()),
                )
            )
            await session.commit()
            return result.rowcount or 0

    async def claim_stale(self, *, limit: int = 20) -> list[UUID]:
        """接管「待跑」与「租约失效」的代传任务，返回本次真正归本方执行的 task_id。

        只看有制品的任务：没有 archive_path 的中间态抢过来只会以 LC-TRANSFER-001
        立即落 failed，那不是自愈而是自毁。

        判据只能是 relay 自身的终态（success 才算完成）。历史实现用
        ``delivery_status != 'delivered'`` 排除，而 P2 任务在平台对象落库那一刻
        就已是 delivered —— 这条条件对所有 P2 任务恒假，优雅退出交还的 pending
        永远不会被重新接管，代传失去了「接力」能力。
        """

        async with self.session_factory() as session:
            result = await session.execute(
                select(LogCollectTask.task_id)
                .where(
                    LogCollectTask.archive_path.isnot(None),
                    # 只接管经过落库字节自证（object_size > 0）的成品，空壳/未合并任务不进代传
                    LogCollectTask.object_key.isnot(None),
                    LogCollectTask.object_size > 0,
                    LogCollectTask.relay_status != "success",
                    or_(
                        LogCollectTask.relay_status == "pending",
                        and_(
                            LogCollectTask.relay_status == "running",
                            or_(
                                LogCollectTask.relay_updated_at.is_(None),
                                LogCollectTask.relay_updated_at < self._stale_cutoff(),
                            ),
                        ),
                    ),
                )
                .order_by(LogCollectTask.relay_updated_at.asc().nullsfirst())
                .limit(limit)
            )
            candidates = [row[0] for row in result.all()]

        claimed: list[UUID] = []
        for task_id in candidates:
            if await self.trigger(task_id):
                claimed.append(task_id)
        return claimed

    async def release(self, task_ids: list[UUID]) -> int:
        """优雅退出时交还租约：把仍在 running 的置回 pending，交给下一个实例。

        写 pending 而不是 failed：任务并没有得出「归档失败」这个结论（5888 侧会话
        还有 24h 有效期），判死会让用户看到假失败并触发整包重传。
        """

        if not task_ids:
            return 0
        async with self.session_factory() as session:
            result = await session.execute(
                update(LogCollectTask)
                .where(
                    LogCollectTask.task_id.in_(task_ids),
                    LogCollectTask.relay_status == "running",
                )
                .values(relay_status="pending", relay_updated_at=func.now())
            )
            await session.commit()
            return result.rowcount or 0

    async def snapshot(self, task_id: UUID) -> dict[str, Any] | None:
        async with self.session_factory() as session:
            result = await session.execute(select(LogCollectTask).where(LogCollectTask.task_id == task_id))
            task = result.scalar_one_or_none()
            if task is None:
                return None
            return {
                "task_id": str(task.task_id),
                "relay_status": task.relay_status,
                "relay_upload_id": task.relay_upload_id,
                "relay_chunk_size": task.relay_chunk_size,
                "relay_chunk_index": task.relay_chunk_index,
                "relay_chunk_total": task.relay_chunk_total,
                "relay_restarts": task.relay_restarts,
                # 让"卡住"与"在传"可区分：单片超时期间 index 不动，只有 attempt /
                # last_error / updated_at 能说明进程还活着、上一轮为什么失败。
                "relay_attempt": task.relay_attempt or 0,
                "relay_last_error": task.relay_last_error,
                "relay_last_error_at": task.relay_last_error_at,
                "relay_updated_at": task.relay_updated_at,
                # 前端据此判断「归档卡住」并自动强制续跑，而不是干等 2 小时。
                "stale": self.lease_expired(task.relay_status, task.relay_updated_at),
                "archive_path": task.archive_path,
            }

    # ── 主流程 ──────────────────────────────────────────────────────────────

    async def run(self, task_id: UUID) -> None:
        """代传入口：租约续期与重试编排在这一层，``_run_with_retry`` 只管业务。"""

        heartbeat = asyncio.create_task(self._heartbeat_loop(task_id), name=f"relay-heartbeat-{task_id}")
        try:
            await self._run_with_retry(task_id)
        finally:
            heartbeat.cancel()
            with suppress(asyncio.CancelledError):
                await heartbeat

    async def _run_with_retry(self, task_id: UUID) -> None:
        """代传主入口：瞬时错误自动退避重试，永久错误立即落终态。

        第一性原理：采集已在节点侧成功（包已生成），中继/5888 仅因瞬时网络抖动或
        服务端暂不可达而失败。若不重试直接写 failed，用户会看到"已采到却交付失败"且
        无法自愈——网络恢复后这包本应自动补传。但"无制品 / 空文件"属永久错误，
        重试必然同样失败，直接落 failed，避免无谓等待与重复全量重传。
        """
        last_exc: Exception | None = None
        for attempt in range(1, self.max_attempts + 1):
            # 每轮开始先落 attempt。单片上传超时是 300s，这期间 relay_chunk_index 不会变，
            # 界面只能看到"running 且进度不动"——把 attempt 落库后，用户至少能看出
            # "已经第几轮了、进程还活着"，而不是干等。
            await self._save(task_id, attempt=attempt)
            try:
                await self._run(task_id)
                return
            except RelayDrainingError:
                # 发布/缩容：已经在一个分片边界上，交还租约即可。
                # 不写 last_error、不写 failed、不计 attempt——这不是失败，
                # 下一个实例会从 relay_chunk_index+1 继续续传。
                logger.info("日志包代传收到退出信号，在分片边界交还租约 task=%s", task_id)
                await self.release([task_id])
                return
            except Exception as exc:  # noqa: BLE001 - 异常要么落终态要么退避重试
                last_exc = exc
                # 原因先落库再决定要不要重试：瞬时失败随后成功后，用户仍需要知道
                # "刚才那一轮为什么慢"；只写终态的话，成功任务的这段历史会彻底消失。
                await self._save(task_id, last_error=str(exc)[:2000])
                # 永久错误：不重试，立即落终态（错误码保留异常自身分类）。
                if not self._is_transient(exc):
                    code = getattr(exc, "code", None) or "LC-TRANSFER-003"
                    await self._finish(task_id, "failed", error=str(exc), error_code=code)
                    raise
                # 瞬时错误且仍有重试次数：退避后重试，relay_status 保持 running，
                # 交付状态不落 failed；_run 会复用持久化的 upload_id 续传已完成分片。
                if attempt >= self.max_attempts:
                    code = getattr(exc, "code", None) or "LC-TRANSFER-003"
                    await self._finish(task_id, "failed", error=str(exc), error_code=code)
                    raise
                await asyncio.sleep(min(self.retry_base_delay * (2 ** (attempt - 1)), self.retry_max_delay))
        if last_exc is not None:  # 兜底（理论上不可达）
            code = getattr(last_exc, "code", None) or "LC-TRANSFER-003"
            await self._finish(task_id, "failed", error=str(last_exc), error_code=code)
            raise last_exc

    @staticmethod
    def _is_transient(exc: Exception) -> bool:
        """判断代传异常是否值得重试。

        永久错误（无制品 LC-TRANSFER-001 / 空文件 LC-TRANSFER-002）重试必然失败，
        直接落终态；其余（网络超时 / 连接失败 / 5888 5xx / 归档确认超时）视为瞬时，
        退避重试，网络恢复后自动续传已上传分片。
        """
        if isinstance(exc, (httpx.TimeoutException, httpx.ConnectError, httpx.TransportError)):
            return True
        if isinstance(exc, httpx.HTTPStatusError):
            # 5888 返回 5xx 视为服务端临时不可用；4xx（含 400 Invalid filename）视为永久。
            return 500 <= int(getattr(exc.response, "status_code", 0) or 0) < 600
        if isinstance(exc, SangforRelayError):
            return exc.code not in ("LC-TRANSFER-001", "LC-TRANSFER-002")
        return False

    async def _run(self, task_id: UUID) -> None:
        task = await self._load(task_id)
        if task is None:
            raise SangforRelayError("任务不存在", "LC-TRANSFER-001")

        archive_key = (task.archive_path or "").strip()
        if not archive_key:
            raise SangforRelayError("平台尚无制品，无法代传", "LC-TRANSFER-001")
        path = self.storage.object_path(task.case_id, str(task_id))
        if not path.is_file():
            raise SangforRelayError(f"平台副本不存在：{archive_key}", "LC-TRANSFER-001")
        size = path.stat().st_size
        if size <= 0:
            raise SangforRelayError("平台副本为空文件", "LC-TRANSFER-002")

        # 代传前核对"要发的这份字节"与落库的制品一致。
        # 第一性原理：5888 不回摘要，平台能做的最后一次自证就在出站前——
        # 若副本在合并后被改写/截断，只有这里能拦住，否则坏包会一路进归档。
        recorded_size = getattr(task, "object_size", None)
        if recorded_size and int(recorded_size) != size:
            raise SangforRelayError(
                f"平台副本大小与落库不一致：落库 {recorded_size}，实际 {size}",
                "LC-TRANSFER-002",
            )
        expected_digest = (getattr(task, "object_sha256", None) or "").strip().lower()
        if expected_digest:
            actual_digest = await asyncio.to_thread(self._file_sha256, path)
            if actual_digest != expected_digest:
                raise SangforRelayError(
                    f"平台副本摘要与落库不一致：落库 {expected_digest}，实际 {actual_digest}",
                    "LC-TRANSFER-002",
                )
            upload_digest = expected_digest
        else:
            # 5888 写口强制声明摘要：落库没有 object_sha256 时，仍按本次
            # 真正出站的副本算出一张，供票据与 init_upload 绑定内容完整性。
            upload_digest = await asyncio.to_thread(self._file_sha256, path)

        # 归档名必须由**工单号**构造，不能用平台内部的 task_id（UUID）：
        # 5888 会直接 400 Invalid filename，而那个错误对排障毫无指向性。
        archive_name = self.archive_filename(task.case_id)

        # P2 上传前现签一张 per-task 票据（SRC-2026-6674）：写口只认 p1.v1.
        # 票据，不再依赖 5888 首页内联的全局 token。票据绑定工单、产物名、
        # 任务号、通道与平台副本摘要，泄露一张也换不到别的工单/别的字节。
        relay_ticket = self._issue_relay_ticket(task, task_id, archive_name, upload_digest)

        # 5888 的 before_request 会复用上游 X-Request-ID，并写进日志与响应头。
        # 在此注入任务 trace_id，P2 代传的每个分片、状态查询与归档确认就都挂在
        # 同一条调用链上；现网日志服务器无需改代码或重启。
        async with httpx.AsyncClient(
            timeout=httpx.Timeout(120.0, connect=10.0),
            # 历史/测试对象可能没有 trace_id 列，取值必须容错；空值让 5888 自行生成，
            # 但绝不能因为缺属性把一次正常代传打成失败。
            headers={"X-Request-ID": str(getattr(task, "trace_id", "") or "")},
        ) as client:
            # 只在真的有票据时附加关键字：无票据（旧配置/测试替身）保持原协议。
            ticket_kwargs = {"ticket": relay_ticket} if relay_ticket else {}
            upload_id = (task.relay_upload_id or "").strip()
            chunk_size = int(task.relay_chunk_size or 0)
            chunk_total = int(task.relay_chunk_total or 0)
            start_index = 0
            restarts = int(task.relay_restarts or 0)

            # 尝试复用旧会话：只有服务端仍持有时才能续传。
            already_done = False
            # 同 sha256 的规范名归档已落盘（5888 对 init_upload 返回 409
            # duplicate_archive）：无需再建会话、传分片或轮询会话终态，但仍必须
            # 走 _confirm_archive 的权威落盘核验才能置 success。
            archive_already_present = False
            if upload_id and chunk_size > 0 and chunk_total > 0:
                try:
                    status = await self.client.upload_status(client, upload_id, **ticket_kwargs)
                except httpx.HTTPStatusError as exc:
                    if not self._is_ticket_session_mismatch(exc):
                        raise
                    # 5888 写口要求 chunk/status 与建会话票据 jti 一致。历史会话
                    # 绑定的是旧随机 jti（或票据轮换前签发的会话），新票据接管
                    # 必然 403；丢弃旧 upload_id 重建会话，避免每轮都在这里空转。
                    logger.info(
                        "5888 旧代传会话票据不一致，丢弃会话重建 task=%s upload_id=%s",
                        task_id,
                        upload_id,
                    )
                    upload_id = ""
                    status = None
                if status is None:
                    upload_id = ""
                elif str(status.get("status") or "") == "failed":
                    # 5888 把合片失败原因写回了会话，并**刻意保留**会话（删掉会被调用方
                    # 读成 404 而误判成功）。但失败时服务端已清理该次上传的分片文件，
                    # 续传不可能成功 —— 只能丢弃会话、重建后重传。
                    reason = str(status.get("error") or "").strip() or "服务端未记录原因"
                    await self._save(task_id, last_error=f"服务端判定失败，重建会话重传：{reason}"[:2000])
                    upload_id = ""
                elif str(status.get("status") or "") == "done":
                    # 上一次已经收齐并合片，只是进程在写终态前退出：不能再传任何
                    # 分片（5888 对终态会话返回 409），直接做链尾确认完成收尾。
                    already_done = True
                else:
                    start_index = int(task.relay_chunk_index or -1) + 1

            if not upload_id:
                init_kwargs = dict(ticket_kwargs)
                if upload_digest:
                    init_kwargs["sha256"] = upload_digest
                try:
                    upload_id, chunk_size = await self._init_upload_with_mismatch_retry(
                        client, task_id, archive_name, size, **init_kwargs
                    )
                except ArchiveAlreadyExistsError as dup:
                    # 只认「同 sha256 命中」且「落盘体积与本次要发的字节一致」，
                    # 两个条件缺一就当失败：同名不同内容的包绝不能被当成交付成功。
                    if dup.reason != "sha256_matched" or dup.size != size:
                        raise SangforRelayError(
                            f"归档已存在但无法确认是本次内容：reason={dup.reason} 落盘={dup.size} 本次={size}",
                            "LC-TRANSFER-003",
                        ) from dup
                    archive_already_present = True
                    already_done = True
                    logger.info(
                        "规范名归档已由同 sha256 内容落盘，跳过重传直接链尾确认 task=%s size=%s stored_name=%s",
                        task_id,
                        dup.size,
                        dup.stored_name,
                    )
                else:
                    chunk_total = max(1, math.ceil(size / chunk_size))
                    start_index = 0
                    restarts += 1
                    await self._save(
                        task_id,
                        upload_id=upload_id,
                        chunk_size=chunk_size,
                        chunk_total=chunk_total,
                        chunk_index=-1,
                        restarts=restarts,
                    )

            if already_done:
                logger.info("代传会话已在服务端收齐，跳过上传直接做链尾确认 task=%s", task_id)
            else:
                for index in range(start_index, chunk_total):
                    # 退出信号只在分片边界生效：绝不打断正在发送的请求，
                    # 否则 5888 会收到残缺 multipart 并返回 400。
                    if drain_requested():
                        raise RelayDrainingError(f"进程准备退出，分片 {index} 之前让位")
                    payload = await asyncio.to_thread(self._read_chunk, path, index, chunk_size, size)
                    if not payload:
                        raise SangforRelayError(f"分片 {index} 读取为空")
                    status = await self.client.upload_chunk(
                        client,
                        upload_id=upload_id,
                        chunk_index=index,
                        chunk_total=chunk_total,
                        filename=archive_name,
                        payload=payload,
                        **ticket_kwargs,
                    )
                    # 每块成功后立即持久化：进程崩溃时从这里继续，不重传已完成分片。
                    await self._save(task_id, upload_id=upload_id, chunk_index=index)
                    if status == "complete":
                        break

            if not archive_already_present:
                # duplicate 场景没有本次会话，不能拿空 upload_id 去轮询；落盘事实
                # 完全由下面的 _confirm_archive（archive_status）权威判定。
                await self._await_archive(client, upload_id, expected_digest, **ticket_kwargs)
            # 链尾判据必须是 5888 的落盘事实，不能只信 relay success / 会话 done。
            # sent_size 必须传"本次真正推上去的字节数"：它是链路上唯一由平台自己
            # 数出来、不依赖节点观测 / 前端上报的体积，落盘件比它小就是截断。
            confirmation = await self._confirm_archive(task, client, archive_name, sent_size=size, **ticket_kwargs)
            await self._finish(task_id, "success", archive_confirmation=confirmation)

    @staticmethod
    def _is_ticket_session_mismatch(exc: Exception) -> bool:
        """只把 5888 明确的会话票据不匹配识别为可恢复的旧会话，不对泛化 403 放行。"""

        if not isinstance(exc, httpx.HTTPStatusError):
            return False
        if int(getattr(exc.response, "status_code", 0) or 0) != 403:
            return False
        try:
            body = exc.response.json()
        except Exception:  # noqa: BLE001 - 非 JSON 响应按普通错误处理
            return False
        return isinstance(body, dict) and body.get("reason") == "ticket_session_mismatch"

    async def _init_upload_with_mismatch_retry(
        self,
        client: httpx.AsyncClient,
        task_id: UUID,
        archive_name: str,
        size: int,
        **init_kwargs,
    ) -> tuple[str, int]:
        """初始化代传会话：旧会话票据绑定不匹配时以 force 新建。

        5888 的 ``init_upload`` 会先按文件名+体积找可续传旧会话，再用当前票据
        校验其 ``auth_jti``；若旧会话是历史随机 jti 创建的，不传 force 会再次
        403。此时票据本身已有 force 权限，显式 force 新建即可继续，不能让
        整包永久卡在无会话可用的状态。
        """
        try:
            return await self.client.init_upload(client, archive_name, size, **init_kwargs)
        except httpx.HTTPStatusError as exc:
            if not self._is_ticket_session_mismatch(exc):
                raise
            logger.info(
                "5888 init 命中旧会话票据不一致，强制新建会话 task=%s reason=ticket_session_mismatch",
                task_id,
            )
            return await self.client.init_upload(
                client, archive_name, size, force=True, **init_kwargs
            )

    def _issue_relay_ticket(
        self,
        task,
        task_id: UUID,
        archive_name: str,
        upload_digest: str,
    ) -> str | None:
        """为本次代传现签一张 per-task 票据；不可用时返回 None 由既有通道兜底。

        同一任务跨重试/重启签发的票据必须复用稳定 ``jti``：5888 的写口三步
        （init/chunk/status）要求与会话绑定的 ``auth_jti`` 完全一致，若每次
        重试新随机 jti，复用持久化 upload_id 的第一条 status 就会 403。
        稳定 jti 按任务号派生，任务间仍互不相同，且票据的 case/filename/
        task/sha/exp 每次仍由 HMAC 重新签出。
        """
        svc = self.ticket_service
        if svc is None or not getattr(svc, "enabled", False):
            return None
        try:
            return svc.issue(
                task.case_id,
                archive_name,
                task_id=str(task_id),
                channel="p2_relay",
                # 平台是归档的权威写入方：重采/补传需要替换同名规范名，
                # 因此显式授予 force。票据仍绑定 case/filename/task/sha，
                # 拿到它也无法覆盖别的工单或别的字节。
                permissions=["upload", "force"],
                expected_sha256=upload_digest or None,
                jti=hashlib.sha256(f"p2_relay:{task_id}".encode("ascii")).hexdigest()[:32],
            )
        except Exception as exc:  # noqa: BLE001 - 票据不可用不能把已采集的包判死
            logger.warning(
                "P2 per-task 票据签发失败，退回既有通道 task=%s case=%s trace_id=%s reason=%s",
                task_id,
                task.case_id,
                getattr(task, "trace_id", "") or "-",
                exc,
            )
            return None

    @staticmethod
    def archive_filename(case_id: str | None) -> str:
        """由工单号构造 5888 归档文件名，并在本地先拦一次契约（避免 400 被吞成笼统失败）。"""

        value = (case_id or "").strip()
        if not SANGFOR_ARCHIVE_NAME_RE.fullmatch(value):
            raise SangforRelayError(f"工单号不合法，无法确定归档文件名：{value or '<空>'}", "LC-TRANSFER-001")
        return f"{value}.zip"

    @staticmethod
    def _file_sha256(path) -> str:
        """流式算整包 SHA-256；20 GiB 用 4 MiB 块读，内存占用与包大小无关。"""

        digest = hashlib.sha256()
        with path.open("rb") as handle:
            for block in iter(lambda: handle.read(4 * 1024 * 1024), b""):
                digest.update(block)
        return digest.hexdigest()

    @staticmethod
    def _read_chunk(path, index: int, chunk_size: int, total: int) -> bytes:
        offset = index * chunk_size
        length = min(chunk_size, total - offset)
        if length <= 0:
            return b""
        with path.open("rb") as handle:
            handle.seek(offset)
            return handle.read(length)

    async def _await_archive(
        self,
        client: httpx.AsyncClient,
        upload_id: str,
        expected_digest: str = "",
        *,
        ticket: str | None = None,
    ) -> None:
        """确认归档落地，并尽量核对服务端落盘摘要。

        成功判据有两种，按 5888 版本自动适配：
          * `status == "done"`（新版）：附带 `digest.sha256`，可与平台副本逐字节对齐；
          * 会话已删除（404，旧版）：只能证明处理进程跑完了，无法核对内容。
        """

        deadline = time.monotonic() + self.archive_timeout
        # 仅在真的有票据时附加关键字：既有测试替身/旧客户端只认位置参数。
        ticket_kwargs = {"ticket": ticket} if ticket else {}
        while time.monotonic() < deadline:
            status = await self.client.upload_status(client, upload_id, **ticket_kwargs)
            if status is None:
                # 旧版 5888：处理完成即删会话，读不到摘要，只能按"进程跑完"算成功。
                return
            state = str(status.get("status") or "")
            # 5888 合片失败时把 status=failed + error 写回会话。读到就当场失败，
            # 不必干等 archive_timeout（默认 1800s）——那段时间里界面只能显示 running。
            if state == "failed":
                reason = str(status.get("error") or "").strip() or "服务端未记录原因"
                raise SangforRelayError(f"日志服务器归档失败：{reason}", "LC-TRANSFER-003")
            if state == "done":
                self._verify_server_digest(status, expected_digest)
                return
            await asyncio.sleep(self.poll_interval)
        raise SangforRelayError("归档确认超时：服务端会话仍存在，归档可能失败")

    @staticmethod
    def _verify_server_digest(status: dict[str, Any], expected_digest: str) -> None:
        """核对服务端落盘摘要。

        这是整条链路上唯一能证明"归档件内容 == 平台副本"的锚点：平台侧只能自证本地
        文件，服务端落盘后的字节此前没有任何回读通道。取不到摘要时**不判失败**
        （老版本 5888 没有该字段），但必须留下 warning，避免"看起来校验过了"。
        """

        digest = status.get("digest") or {}
        server_digest = str(digest.get("sha256") or "").strip().lower()
        if not server_digest:
            logger.warning("服务端未回报摘要，跳过链尾内容校验 upload=%s", status.get("target_path"))
            return
        if not expected_digest:
            logger.warning("平台侧无 object_sha256，无法校验服务端摘要（服务端=%s）", server_digest)
            return
        if server_digest != expected_digest.strip().lower():
            raise SangforRelayError(
                f"服务端归档摘要与平台副本不一致：服务端 {server_digest}，平台 {expected_digest}",
                "LC-TRANSFER-002",
            )
        logger.info("链尾摘要校验通过：%s", server_digest)

    async def _confirm_archive(
        self,
        task: LogCollectTask,
        client: httpx.AsyncClient,
        archive_name: str,
        *,
        sent_size: int | None = None,
        ticket: str | None = None,
    ) -> dict[str, Any]:
        """用 5888 的权威 /archive_status 做链尾确认，返回可落库的快照。

        探测策略（第一性原理：清理是正常设计，不能让历史清理反转已确认结论）：
        - 只在本次 relay 成功写终态前探测，单任务、有界 3 次；
        - 已确认成功的任务不会进入这里——relay success + delivered 已被 reconcile 排除；
        - 只有 archive_missing / stale_archive 才重试（异步合片竞态：5888 收完整包
          才切换规范名，窗口内读到的是上一轮旧包）；size_mismatch 是确定性否定
          （任务窗口内发布却偏小=截断），重试不会改变结论；
        - 探测异常只记快照，不抛错打断 relay 终态，由快照的 verified=false 如实呈现。

        期望体积的可信度（2026-11-27 修正）：
          - ``sent_size``：本次代传实际发出的字节数，由平台逐片读取平台副本累加得出，
            **可信**，落盘件更小即截断；
          - ``object_size``：平台合并时自己算出的副本体积，**可信**（同一条链路），
            续传/已收齐（本次没发字节）时用它；
          - ``archive_size``：采集过程中的节点观测，**不可信**——同工单换模块重收时，
            固定路径上残留的上一批次包会被 stat 成本次产物（Q2026112700769）。
            仅有它时只判待核对（``archive_size_untrusted``），不判截断。
        """
        sent = int(sent_size) if isinstance(sent_size, int) and sent_size > 0 else None
        recorded = getattr(task, "object_size", None)
        recorded = int(recorded) if isinstance(recorded, int) and recorded > 0 else None
        expected_size = sent or recorded or getattr(task, "archive_size", None)
        expected_size_trustworthy = sent is not None or recorded is not None
        snapshot: dict[str, Any] = {
            "verified": False,
            "reason": "probe_error",
            "filename": archive_name,
            "expected_size": expected_size,
            "expected_size_trustworthy": expected_size_trustworthy,
            "sent_size": sent,
            "object_size": recorded,
            "checked_at": datetime.now(UTC).isoformat(),
            "source": "archive_status",
            "attempts": 0,
        }
        for attempt, delay in enumerate(ARCHIVE_CONFIRM_DELAYS, start=1):
            if delay:
                await asyncio.sleep(delay)
            snapshot["attempts"] = attempt
            try:
                archive_kwargs = {"ticket": ticket} if ticket else {}
                archive = await self.client.archive_status(client, archive_name, **archive_kwargs)
            except Exception as exc:  # noqa: BLE001 - 探测不可靠不能改写 relay 结果
                snapshot["reason"] = "probe_error"
                snapshot["error"] = str(exc)[:300]
                # 探测异常不是"包不存在"的结论；重试同一故障端点无意义，
                # 外层 relay 重试或用户补交付会重新核验。
                break

            verified, reason, archived_size, archived_at = judge_archive(
                task,
                archive,
                expected_size,
                expected_size_trustworthy=expected_size_trustworthy,
            )
            snapshot.update(
                {
                    "verified": verified,
                    "reason": reason,
                    "stored_name": archive.get("stored_name"),
                    "target_path": archive.get("target_path"),
                    "archived_size": archived_size,
                    "archived_at": archived_at.isoformat() if archived_at else None,
                    "checked_at": datetime.now(UTC).isoformat(),
                }
            )
            if verified or reason not in ("archive_missing", "stale_archive"):
                break

        logger.info(
            "archive_tail_confirm task_id=%s filename=%s verified=%s reason=%s attempts=%s",
            task.task_id,
            archive_name,
            snapshot["verified"],
            snapshot["reason"],
            snapshot["attempts"],
        )
        return snapshot

    # ── 持久化 ──────────────────────────────────────────────────────────────

    async def _load(self, task_id: UUID) -> LogCollectTask | None:
        async with self.session_factory() as session:
            result = await session.execute(select(LogCollectTask).where(LogCollectTask.task_id == task_id))
            return result.scalar_one_or_none()

    async def _save(self, task_id: UUID, **values) -> None:
        payload: dict[str, Any] = {"relay_status": "running", "relay_updated_at": func.now()}
        if "upload_id" in values:
            payload["relay_upload_id"] = values["upload_id"]
        if "chunk_size" in values:
            payload["relay_chunk_size"] = values["chunk_size"]
        if "chunk_total" in values:
            payload["relay_chunk_total"] = values["chunk_total"]
        if "chunk_index" in values:
            payload["relay_chunk_index"] = values["chunk_index"]
        if "restarts" in values:
            payload["relay_restarts"] = values["restarts"]
        if "attempt" in values:
            payload["relay_attempt"] = values["attempt"]
        if "last_error" in values:
            # 传 null 表示"清除"（成功时清），传文本表示记录本次失败。
            payload["relay_last_error"] = values["last_error"]
            payload["relay_last_error_at"] = func.now() if values["last_error"] else None

        async with self.session_factory() as session:
            await session.execute(update(LogCollectTask).where(LogCollectTask.task_id == task_id).values(**payload))
            await session.commit()

    async def _finish(
        self,
        task_id: UUID,
        status: str,
        *,
        error: str | None = None,
        error_code: str = "LC-TRANSFER-003",
        archive_confirmation: dict[str, Any] | None = None,
    ) -> None:
        payload: dict[str, Any] = {"relay_status": status, "relay_updated_at": func.now()}
        # delivery_status 是"链尾核验后的交付结论"，不再等同于 relay 回执：
        # relay success 只证明平台把字节发完，5888 /archive_status 才是落盘事实。
        # 未确认时保持 queued（待补交付），由既有补交付入口处理，不伪造 delivered。
        if status == "success":
            chain_verified = archive_confirmation is None or bool(archive_confirmation.get("verified"))
            payload["delivery_finished_at"] = func.now() if chain_verified else None
            if chain_verified:
                payload["delivery_status"] = "delivered"
                payload["delivery_error"] = None
            else:
                reason = str(archive_confirmation.get("reason") or "unknown")
                payload["delivery_status"] = "queued"
                payload["delivery_error"] = f"链尾归档核验未通过（{reason}）"[:2000]
            # 成功即清掉"最近一次失败"：留着只会让已交付的任务在界面上挂着一条历史错误，
            # 现场第一反应是"是不是又坏了"。失败任务则保留，供重试前判断。
            payload["relay_last_error"] = None
            payload["relay_last_error_at"] = None
            # 单一权威终态：归档成功这一持久化事实必须把「任务状态」一起收敛。
            # Q2026110601054 的 relay_status=success / delivery_status=delivered
            # 与 status=failed 并存，就是因为前端在 WS 断连时写了 failed 而无人纠正。
            # 这里直接走 UPDATE（不经过公共 PATCH 状态机），并显式允许纠正误判。
            payload["status"] = "completed"
            payload["progress"] = 100
            payload["finished_at"] = func.now()
            payload["error_code"] = None
            payload["error_message"] = None
        else:
            payload["delivery_finished_at"] = func.now()
            payload["delivery_status"] = "failed"
            payload["delivery_error"] = (error or "归档到日志服务器失败")[:2000]
        if error:
            payload["error_code"] = error_code
            payload["error_message"] = error[:2000]
        # CAS 只用来挡「旧代 relay 迟到的失败回写」：已交付是终态事实。
        # 成功收敛必须幂等且无条件——它本身就是写入 delivered 的那次更新，
        # 重复执行（发布后 reconcile 重跑、补交付）也必须把 relay_status 落成
        # success。旧实现把 CAS 加在成功分支：delivery_status 已是 delivered 时
        # 整条 UPDATE 被 WHERE 过滤，relay_status 永远停在 running，于是每 60s
        # 被 reconcile 重新捞起空转（2026-11-09 staging 12 条僵尸的成因）。
        stmt = update(LogCollectTask).where(LogCollectTask.task_id == task_id)
        if status != "success":
            stmt = stmt.where(LogCollectTask.delivery_status != "delivered")
        async with self.session_factory() as session:
            trace_id = (
                await session.execute(select(LogCollectTask.trace_id).where(LogCollectTask.task_id == task_id))
            ).scalar_one_or_none()
            if archive_confirmation is not None:
                # detail 是证据容器，不能整块覆盖（会冲掉 baseline_report_hash 等）。
                current_detail = (
                    await session.execute(select(LogCollectTask.detail).where(LogCollectTask.task_id == task_id))
                ).scalar_one_or_none()
                merged_detail = dict(current_detail or {})
                merged_detail["archive_confirmation"] = archive_confirmation
                payload["detail"] = merged_detail
            logger.info(
                "task.terminal_converged task_id=%s trace_id=%s status=%s chain_verified=%s",
                task_id,
                trace_id,
                status,
                archive_confirmation is None or bool(archive_confirmation.get("verified")),
            )
            await session.execute(stmt.values(**payload))
            await session.commit()
