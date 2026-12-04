"""日志收集制品分块上传（P2 段②：客户 PC → 平台）。

关键设计：

- **会话标识即 task_id**：1 任务 : 1 包 : 1 会话，不引入 upload_id 与独立表；
- **init 幂等**：同一任务重复 init 返回既有会话与已传分片，重连不会产生孤儿分片；
- **分片幂等**：同序号重传覆盖写，与 5888 的行为保持一致，便于客户端统一重试策略；
- **数据面 token**：直连路径不经过 API Gateway（网关限制 1 MiB / 豁免 10 MiB），
  因此用 HMAC 签发的短期 token 鉴权，token 绑定 task_id 且不可跨任务复用；
- **平台不做自动清理**：合并成功或显式 abort 只清理临时分片，``objects/`` 下的成品
  只能由运维删除。
"""

from __future__ import annotations

import hashlib
import hmac
import logging
import math
import time
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from ..config import settings
from ..models.log_collect import LogCollectTask
from ..repositories.log_collect_repo import LogCollectTaskRepository
from .log_collect_storage import (
    ArchiveTooLargeError,
    LocalLogCollectStorage,
    LogCollectStorageInsufficientError,
    LogCollectStorageUnavailableError,
    PartHashMismatchError,
    PartMissingError,
    PartSizeMismatchError,
)

logger = logging.getLogger(__name__)

# 单分片允许的上下限：上限防止单请求过大，下限防止分片过碎导致请求风暴。
MIN_CHUNK_SIZE = 8 * 1024 * 1024
MAX_CHUNK_SIZE = 64 * 1024 * 1024

# 分片进度回写的节流参数。
#
# 为什么必须节流：高速链路下一片只要几百毫秒，233 片就是 233 次 UPDATE，
# 20 GiB 的包有 2560 片；每次都是一条行更新 + 一次 commit。而进度本身是给人看的，
# 抖到"第 3 片"还是"第 4 片"没有任何意义——以「每 5 片或至少 2 秒一次」为粒度，
# 既能让界面在十几秒内动起来，又不会给数据库添无谓的行锁。
_UPLOAD_PROGRESS_EVERY_PARTS = 5
_UPLOAD_PROGRESS_MIN_INTERVAL_SECONDS = 2.0
# 进程内节流状态：task_id -> (已上报片数, 上次上报的单调时钟)。
# 两个副本各自记各自的时间，跨副本重复上报是可接受的（同一条进度写两遍而已）。
_upload_progress_seen: dict[str, tuple[int, float]] = {}


def should_report_upload_progress(
    last: tuple[int, float] | None,
    uploaded: int,
    now: float,
    *,
    total: int | None = None,
    every_parts: int = _UPLOAD_PROGRESS_EVERY_PARTS,
    min_interval: float = _UPLOAD_PROGRESS_MIN_INTERVAL_SECONDS,
) -> bool:
    """判断这次分片落盘后要不要把进度写回平台。

    抽成纯函数是为了让"首次必报 / 攒够 5 片必报 / 末片必报 / 至少隔 2 秒"这些边界
    能被单测直接钉住——它们决定了现场看到的是"进度在动"还是"界面死了"。
    """
    if last is None:
        return True
    # 末片是状态跃迁点（接下来就该合并了），必须立刻可见：
    # 否则 5 片的包会永远停在 1/5，用户以为还差 4 片而实际只差合并。
    if total is not None and uploaded >= total:
        return True
    last_parts, last_at = last
    if uploaded >= last_parts + every_parts:
        return True
    return (now - last_at) >= min_interval


class LogCollectUploadError(Exception):
    """上传类业务异常（错误码见 log_collect_error_catalog.json）。"""

    code = "LC-TRANSFER-003"
    status = 502

    def __init__(self, message: str, code: str | None = None, status: int | None = None):
        super().__init__(message)
        if code:
            self.code = code
        if status:
            self.status = status


class UploadSessionNotFoundError(LogCollectUploadError):
    """会话不存在或已过期（分片目录已被清理）。"""

    code = "LC-TRANSFER-004"
    status = 500


class PartValidationError(LogCollectUploadError):
    """分片大小或校验和不符。"""

    code = "LC-TRANSFER-002"
    status = 500


class ArchiveSizeExceededError(LogCollectUploadError):
    """总大小超过平台上限。"""

    code = "LC-TRANSFER-005"
    status = 413


class LogCollectUploadService:
    def __init__(
        self,
        repo: LogCollectTaskRepository,
        storage: LocalLogCollectStorage,
        *,
        chunk_size: int | None = None,
        max_archive_bytes: int | None = None,
        token_ttl_hours: int | None = None,
        secret: bytes | None = None,
    ):
        self.repository = repo
        self.storage = storage
        self.chunk_size = chunk_size or settings.LOG_COLLECT_CHUNK_SIZE_BYTES
        self.max_archive_bytes = max_archive_bytes or settings.LOG_COLLECT_MAX_ARCHIVE_BYTES
        self.token_ttl_seconds = (token_ttl_hours or settings.LOG_COLLECT_UPLOAD_TOKEN_TTL_HOURS) * 3600
        self.secret = secret or self._derive_secret()

    @staticmethod
    def _derive_secret() -> bytes:
        raw = settings.LOG_COLLECT_UPLOAD_SECRET or settings.INTERNAL_API_TOKEN
        return hashlib.sha256(f"log-collect-upload:{raw}".encode()).digest()

    # ── token ───────────────────────────────────────────────────────────────

    def issue_token(self, task_id: str, delivery_epoch: int = 0) -> str:
        """签发数据面令牌；代际 > 0 时把代际编进签名，实现 fencing。

        为什么需要代际：同一次任务可能被重新采集后重签会话，旧作业仍持有旧令牌。
        令牌只签 task_id 时，旧作业的分片会写进新会话的分片目录，
        新会话合并出的字节序列就是两代包的混合体——比"上传失败"更危险。
        代际为 0（历史会话）时沿用旧签名格式，保证未升级现场不中断。
        """

        expires_at = int(time.time()) + self.token_ttl_seconds
        epoch = int(delivery_epoch or 0)
        message = f"{task_id}:{expires_at}" if epoch == 0 else f"{task_id}:{expires_at}:{epoch}"
        signature = hmac.new(self.secret, message.encode(), hashlib.sha256).hexdigest()
        return f"{expires_at}.{signature}"

    def verify_token(self, task_id: str, token: str) -> bool:
        expires_text, _, signature = token.partition(".")
        if not expires_text.isdigit() or not signature:
            return False
        if int(expires_text) < int(time.time()):
            return False
        # 校验消息必须与当前会话代际一致：旧代令牌在会话重建后自动失效。
        meta = self.storage.read_meta(task_id)
        epoch = int((meta or {}).get("delivery_epoch") or 0)
        message = (
            f"{task_id}:{expires_text}" if epoch == 0 else f"{task_id}:{expires_text}:{epoch}"
        )
        return hmac.compare_digest(
            signature, hmac.new(self.secret, message.encode(), hashlib.sha256).hexdigest()
        )

    # ── 会话 ────────────────────────────────────────────────────────────────

    def part_count_for(self, total_size: int, chunk_size: int | None = None) -> int:
        # 分片**几何**（片数、每片大小）必须由「会话」决定，不能由「当前进程默认值」决定。
        #
        # 2026-10-30 现场事故（Q2026102801062）：默认分片从 32 MiB 调到 8 MiB 后，
        # 一个已存在 72 片（32 MiB/片）的旧会话被重新拿起来续传 —— meta 里的
        # chunk_size 仍是 32 MiB，但这里用 self.chunk_size（8 MiB）算片数，
        # 于是同一个响应里 chunk_size=32MiB 与 part_count=409 自相矛盾：
        # 桥按 32 MiB 切片、服务端按 8 MiB 校验，每一片都报
        # "分片 N 超过允许大小 8388608 字节"，续传永久卡死。
        size = chunk_size or self.chunk_size
        return max(1, math.ceil(total_size / size))

    def expected_part_size(
        self, part_number: int, total_size: int, chunk_size: int | None = None
    ) -> int:
        """非末片必须等于 chunk_size；末片为剩余字节。"""

        size = chunk_size or self.chunk_size
        consumed = (part_number - 1) * size
        return min(size, total_size - consumed)

    async def init(
        self,
        task: LogCollectTask,
        *,
        total_size: int,
        expected_sha256: str | None,
        archive_fingerprint: str | None = None,
        delivery_epoch: int | None = None,
    ) -> dict[str, Any]:
        if total_size <= 0:
            raise PartValidationError("total_size 必须为正数", code="LC-TRANSFER-002", status=400)
        if total_size > self.max_archive_bytes:
            raise ArchiveSizeExceededError(
                f"日志包大小 {total_size} 超过平台上限 {self.max_archive_bytes}"
            )

        # 合并阶段要在分片之外再写一份等大的 .tmp，峰值约 2 倍包体。
        # 在这里先算清楚，容量不足时直接给出"需要/可用"的具体数字，
        # 而不是等写完一半再抛 ENOSPC 变成未知 500。
        try:
            self.storage.check_capacity(total_size * 2)
        except LogCollectStorageInsufficientError as exc:
            raise LogCollectUploadError(str(exc), code="LC-PLATFORM-008", status=503) from exc
        except LogCollectStorageUnavailableError as exc:
            raise LogCollectUploadError(str(exc), code="LC-PLATFORM-007", status=503) from exc

        upload_id = str(task.task_id)
        meta = self.storage.read_meta(upload_id)

        if meta is not None:
            # 内容身份分叉判定（第一性原理）：分片几何在 init 时按 total_size 冻结，
            # 之后只要字节序列变了，每一片都必然不匹配。因此除大小外，还要识别
            # 「同名包被重新采集覆盖」（指纹变化）与「服务端已签发新一代会话」（代际变化）。
            # 老会话没有这两个字段时跳过对应判据，保证未升级的现场仍能续传。
            old_size = int(meta.get("total_size", 0))
            old_fp = meta.get("archive_fingerprint") or None
            old_epoch = meta.get("delivery_epoch")
            diverged = (
                old_size != total_size
                or (
                    archive_fingerprint is not None
                    and old_fp is not None
                    and old_fp != archive_fingerprint
                )
                or (
                    delivery_epoch is not None
                    and old_epoch is not None
                    and int(old_epoch) != int(delivery_epoch)
                )
            )
            if diverged:
                logger.info(
                    "delivery.session_diverged task=%s trace_id=%s old_size=%s new_size=%s "
                    "old_fp=%s new_fp=%s old_epoch=%s new_epoch=%s",
                    upload_id, getattr(task, "trace_id", ""), old_size, total_size,
                    old_fp, archive_fingerprint, old_epoch, delivery_epoch,
                )
                raise PartValidationError(
                    "源包内容或交付代际已变化，上传会话需按新基线重建",
                    code="LC-TRANSFER-004",
                    status=409,
                )
            chunk_size = int(meta.get("chunk_size", self.chunk_size))
            # 老会话首次见到新字段时补齐，后续分片才能参与代际校验。
            if archive_fingerprint or delivery_epoch is not None:
                merged = dict(meta)
                if archive_fingerprint:
                    merged["archive_fingerprint"] = archive_fingerprint
                if delivery_epoch is not None:
                    merged["delivery_epoch"] = int(delivery_epoch)
                self.storage.write_meta(upload_id, merged)
                meta = merged
        else:
            # 目录可能存在历史残留（上一次异常退出），直接清空后重建。
            await self.storage.delete_multipart(upload_id)
            chunk_size = self.chunk_size
            session_meta: dict[str, Any] = {
                "task_id": upload_id,
                "case_id": task.case_id,
                "trace_id": getattr(task, "trace_id", None),
                "total_size": total_size,
                "chunk_size": chunk_size,
                "expected_sha256": expected_sha256,
                "created_at": int(time.time()),
            }
            if archive_fingerprint:
                session_meta["archive_fingerprint"] = archive_fingerprint
            if delivery_epoch is not None:
                session_meta["delivery_epoch"] = int(delivery_epoch)
            self.storage.write_meta(upload_id, session_meta)
            meta = session_meta

        parts = self.storage.existing_parts(upload_id)
        part_count = self.part_count_for(total_size, chunk_size)
        epoch = int(meta.get("delivery_epoch") or 0)
        return {
            "upload_id": upload_id,
            "upload_token": self.issue_token(upload_id, epoch),
            "chunk_size": chunk_size,
            "part_count": part_count,
            "total_size": total_size,
            "uploaded_parts": parts,
            "missing_parts": self._missing(parts, part_count),
            "delivery_epoch": epoch,
        }

    def session_epoch(self, task_id: UUID) -> int:
        """读既有会话的代际（无会话/老会话按 0）。

        推进代际时必须以它为下界：代际一旦被复用路径"沿用"，只按
        ``delivery_attempts + 1`` 计算就可能算出与既有会话相同的值，
        让本该失效的旧作业继续有效——fencing 会静默失效。
        """

        meta = self.storage.read_meta(str(task_id))
        return int((meta or {}).get("delivery_epoch") or 0)

    def reusable_session(
        self,
        task_id: UUID,
        *,
        total_size: int,
        archive_fingerprint: str | None = None,
    ) -> dict[str, Any] | None:
        """判断既有会话能否**原代际复用**；能复用就返回与 status() 同形的结果。

        第一性原理：代际（fencing token）存在的唯一目的是"把不同字节序列的会话分开"。
        它必须绑定**内容身份**，而不是绑定"用户点了几次交付按钮"。
        旧实现让每次 /deliver 都推进一代，于是同一个包、同一份已传分片，
        只因为用户在页面上又点了一次「上传到平台」，就整批作废：

        - 2026-12-04 Q2026120400084：02:54 分片 286 拿到 HTTP 401，
          桥判「上传令牌失效」，前端随即判死并提示"请重新连接 SSH"；
          实际上传一直在跑（285→444 片），只是令牌被后一代会话作废。
          同一动作重复三次共作废 285 片 ≈ 2.28 GiB 已传字节。

        因此复用判据只看"是不是同一份包"：
          - total_size 一致（分片几何不变）；
          - 指纹一致（同名包未被重新采集覆盖）；
          - 既有代际已知（老会话无代际字段时按 0 处理，与 verify_token 同口径）。

        返回 None 表示不可复用，调用方应照旧推进代际并（必要时）重建会话。
        """

        upload_id = str(task_id)
        meta = self.storage.read_meta(upload_id)
        if meta is None:
            return None
        if int(meta.get("total_size", 0)) != int(total_size):
            return None
        old_fp = meta.get("archive_fingerprint") or None
        if archive_fingerprint is not None and old_fp is not None and old_fp != archive_fingerprint:
            return None
        chunk_size = int(meta.get("chunk_size", self.chunk_size))
        parts = self.storage.existing_parts(upload_id)
        part_count = self.part_count_for(total_size, chunk_size)
        epoch = int(meta.get("delivery_epoch") or 0)
        logger.info(
            "delivery.session_reused task=%s trace_id=%s epoch=%s uploaded=%s/%s",
            upload_id, getattr(meta, "trace_id", "") or meta.get("trace_id", ""),
            epoch, len(parts), part_count,
        )
        return {
            "upload_id": upload_id,
            "upload_token": self.issue_token(upload_id, epoch),
            "chunk_size": chunk_size,
            "part_count": part_count,
            "total_size": total_size,
            "uploaded_parts": parts,
            "missing_parts": self._missing(parts, part_count),
            "delivery_epoch": epoch,
        }

    async def status(self, task_id: UUID) -> dict[str, Any]:
        upload_id = str(task_id)
        meta = self.storage.read_meta(upload_id)
        if meta is None:
            raise UploadSessionNotFoundError(f"上传会话不存在或已过期：{upload_id}")
        total_size = int(meta["total_size"])
        # 片数必须按会话记录的 chunk_size 算，不能按进程默认值算（见 part_count_for 注释）。
        chunk_size = int(meta.get("chunk_size", self.chunk_size))
        part_count = self.part_count_for(total_size, chunk_size)
        parts = self.storage.existing_parts(upload_id)
        epoch = int(meta.get("delivery_epoch") or 0)
        return {
            "upload_id": upload_id,
            "upload_token": self.issue_token(upload_id, epoch),
            "chunk_size": chunk_size,
            "part_count": part_count,
            "total_size": total_size,
            "uploaded_parts": parts,
            "missing_parts": self._missing(parts, part_count),
            "delivery_epoch": epoch,
        }

    async def abort(self, task_id: UUID) -> None:
        await self.storage.delete_multipart(str(task_id))

    @staticmethod
    def _missing(uploaded: list[int], part_count: int) -> list[int]:
        done = set(uploaded)
        return [n for n in range(1, part_count + 1) if n not in done]

    # ── 分片 ────────────────────────────────────────────────────────────────

    async def record_part(
        self,
        task_id: UUID,
        *,
        part_number: int,
        chunks: AsyncIterator[bytes],
        claimed_sha256: str | None,
    ) -> dict[str, Any]:
        upload_id = str(task_id)
        meta = self.storage.read_meta(upload_id)
        if meta is None:
            raise UploadSessionNotFoundError(f"上传会话不存在或已过期：{upload_id}")

        total_size = int(meta["total_size"])
        # 与 init/status 同源：几何来自会话 meta，实例默认值只在新建会话时使用。
        chunk_size = int(meta.get("chunk_size", self.chunk_size))
        part_count = self.part_count_for(total_size, chunk_size)
        if part_number < 1 or part_number > part_count:
            raise PartValidationError(
                f"分片序号越界：{part_number} ∉ [1, {part_count}]", status=400
            )

        expected = self.expected_part_size(part_number, total_size, chunk_size)
        try:
            size, digest = await self.storage.write_part(
                upload_id=upload_id,
                part_number=part_number,
                chunks=chunks,
                max_bytes=expected,
                claimed_sha256=claimed_sha256,
            )
        except PartHashMismatchError as exc:
            raise PartValidationError(str(exc)) from exc
        except PartSizeMismatchError as exc:
            raise PartValidationError(str(exc)) from exc

        if size != expected:
            # max_bytes 已经拦截超长，这里只剩「偏短」一种可能（末片除外）。
            raise PartValidationError(
                f"分片 {part_number} 大小不符：期望 {expected}，实际 {size}"
            )

        uploaded_parts = len(self.storage.existing_parts(upload_id))
        # 先把进度写回平台，再返回：分片的落盘事实必须比"客户端看到成功"更早可见，
        # 否则用户看到的进度永远比真实传输落后一个分片。
        await self._report_upload_progress(
            task_id,
            uploaded=uploaded_parts,
            total=part_count,
            chunk_size=chunk_size,
            part_number=part_number,
        )
        return {
            "upload_id": upload_id,
            "part_number": part_number,
            "size": size,
            "sha256": digest,
            "uploaded_parts": uploaded_parts,
            "part_count": part_count,
        }

    async def _report_upload_progress(
        self,
        task_id: UUID,
        *,
        uploaded: int,
        total: int,
        chunk_size: int,
        part_number: int,
    ) -> None:
        """把"已收到第几片"写回任务 detail，供界面显示真实传输进度。

        这个能力解决的是一个具体的现场黑洞：交付卡在弱网上时，平台侧
        ``delivery_status`` 一直停在 queued、``object_size`` 恒空，界面只能说
        「交付已登记但未完成」，用户看不到到底是 19/233 还是 200/233，
        于是无法判断"再等等"还是"这条链已经废了"（2026-11-06 Q2026110600112
        卡在 19/233 长达十小时，期间没有人能看出来）。
        """
        key = str(task_id)
        now = time.monotonic()
        if not should_report_upload_progress(_upload_progress_seen.get(key), uploaded, now, total=total):
            return
        _upload_progress_seen[key] = (uploaded, now)
        try:
            await self.repository.update_upload_progress(
                task_id,
                {
                    "uploaded": uploaded,
                    "total": total,
                    "chunk_size": chunk_size,
                    "last_part": part_number,
                    "updated_at": datetime.now(UTC).isoformat(),
                },
            )
        except Exception:  # noqa: BLE001
            # 硬约束：进度回写失败绝不能让分片上传失败。
            # 进度是"锦上添花"的可观测性，字节已经落盘了；为了一个 UPDATE 抛 500
            # 会让客户端重传整片，白白再消耗一次弱网带宽——正是本次要修的问题。
            # 同时把节流状态清掉，避免下一次因为"已记录"而跳过上报、进度永久停住。
            _upload_progress_seen.pop(key, None)
            logger.warning(
                "分片进度回写失败（不影响上传）: task_id=%s uploaded=%s/%s", key, uploaded, total, exc_info=True
            )

    # ── 合并 ────────────────────────────────────────────────────────────────

    async def complete(
        self,
        task: LogCollectTask,
        *,
        parts: list[int] | None,
        declared_sha256: str | None,
        declared_size: int | None,
    ) -> dict[str, Any]:
        upload_id = str(task.task_id)
        meta = self.storage.read_meta(upload_id)
        if meta is None:
            raise UploadSessionNotFoundError(f"上传会话不存在或已过期：{upload_id}")

        total_size = int(meta["total_size"])
        chunk_size = int(meta.get("chunk_size", self.chunk_size))
        part_count = self.part_count_for(total_size, chunk_size)
        uploaded = self.storage.existing_parts(upload_id)
        missing = self._missing(uploaded, part_count)
        if missing:
            raise LogCollectUploadError(
                f"分片不完整，缺少 {len(missing)} 个：{[n for n in missing[:10]]}",
                code="LC-TRANSFER-003",
                status=409,
            )

        part_numbers = sorted(parts) if parts else list(range(1, part_count + 1))
        if part_numbers != list(range(1, part_count + 1)):
            raise PartValidationError("parts 必须是从 1 到 part_count 的完整序列", status=400)

        # 先把下面要用的字段取出来：commit 之后不再依赖 ORM 的惰性加载。
        case_id = task.case_id
        # 归一化：不同客户端可能发大写/带空白，直接比较会把"一致"误判成"不一致"，
        # 进而删掉已经完整合并的制品——这是比不校验更糟的假阴性。
        expected_sha256 = (declared_sha256 or meta.get("expected_sha256") or "").strip().lower() or None

        # 硬约束：合并是一次**长文件 IO**（3.6 GiB 实测 ~50s，12.8 GiB 数分钟，
        # 20 GiB 更久），绝不能把 DB 事务跨在中间。事务在 get_task 的 SELECT 时
        # 就已开启，连接级 idle_in_transaction_session_timeout 只有 30s，PG 会在
        # 合并期间 terminate 连接，随后 flush 报 "connection is closed" → 500。
        # 实测：2026-10-28 单日 6 小时内 62 次该错误（Q2026102800720 等），
        # 平台 objects 下有完整包、库里 archive_* 为空，代传因此永不触发。
        await self.repository.commit()

        try:
            size, digest, object_key = await self.storage.merge(
                upload_id=upload_id,
                part_numbers=part_numbers,
                case_id=case_id,
                task_id=upload_id,
                max_bytes=self.max_archive_bytes,
            )
        except PartMissingError as exc:
            raise LogCollectUploadError(str(exc), code="LC-TRANSFER-003", status=409) from exc
        except ArchiveTooLargeError as exc:
            raise ArchiveSizeExceededError(str(exc)) from exc
        except LogCollectStorageInsufficientError as exc:
            # 合并过程中被写满（init 时的预算被其它并发上传吃掉）：同样是容量问题。
            raise LogCollectUploadError(str(exc), code="LC-PLATFORM-008", status=503) from exc
        except LogCollectStorageUnavailableError as exc:
            raise LogCollectUploadError(str(exc), code="LC-PLATFORM-007", status=503) from exc

        if declared_size is not None and declared_size != size:
            await self.storage.delete_multipart(upload_id)
            raise PartValidationError(
                f"合并后大小不一致：声明 {declared_size}，实际 {size}"
            )
        if expected_sha256 and expected_sha256 != digest:
            await self.storage.delete_multipart(upload_id)
            raise PartValidationError(
                f"合并后 SHA-256 不一致：期望 {expected_sha256}，实际 {digest}"
            )

        # 制品元数据落库；任务状态由前端在 P2 各阶段跃迁时 PATCH，此处不改 status。
        task.archive_path = object_key
        task.archive_size = size
        task.archive_sha256 = digest
        # 只有"有外部声明且核对通过"才算 verified：平台自算的 digest 无法自证上游，
        # 把它当成功证据会让整条链路的完整性声明变成循环论证。
        task.integrity_state = "verified" if expected_sha256 else "unverified"
        # 平台对象单独留索引：archive_* 在 P1 是节点路径，不能用来判断"平台有没有留包"。
        task.object_key = object_key
        task.object_size = size
        task.object_sha256 = digest
        # 产物已落到平台对象存储，交付终态必须由服务端落库：
        # 前端只在轮询到 job done 后才 PATCH delivered，浏览器关闭/断网时
        # 平台会永久停在 queued（2026-11-04 Q2026110400883 实测）。
        # 语义边界：delivery_status 只表示"产物到了平台"；之后 relay 到
        # 日志服务器失败仍由 relay_service._finish 改回 failed。
        task.delivery_status = "delivered"
        task.delivery_finished_at = datetime.now(UTC)
        task.delivery_error = None
        # 交付成功必须把**上一次失败留下的归因**一并清掉。
        #
        # 第一性原理：error_code/error_message 表达的是「这个任务为什么没成功」。
        # 交付已经落地（delivered + archive_* 完整 + 对象存储有包）时，任何残留码
        # 都是过期事实，而展示层会先读 error_code 再派生阶段——于是出现
        # 「已交付」与「INTERNAL_ERROR / S3 failed」并存的自相矛盾结论
        # （2026-12-04 Q2026120400084：complete 落了 delivered，error_code 仍停在
        # 上一次 /deliver 500 的 INTERNAL_ERROR，页面把 S3 标成失败）。
        # 只清 delivery_error 是不够的：那条路径历史上就漏掉了这两个字段。
        task.error_code = None
        task.error_message = None
        # 这里必须 commit 而不能只 flush，原因有二：
        # 1) 路由在 complete 返回后会立刻 relay_service.trigger() —— 那是**另一个
        #    session** 对同一行的 UPDATE。本事务若仍持有行锁，trigger 会与它互等
        #    形成死锁，30s 后被 idle_in_transaction_session_timeout 强杀：本事务
        #    回滚（archive_* 全丢），trigger 却拿到锁并启动代传 → relay 读到空
        #    archive_path，以"平台尚无制品"失败。现场 Q2026101500828 正是这条路径
        #    （commit 抛 InternalClientError 与"平台尚无制品"相隔 16ms）。
        # 2) 行锁窗口必须压到毫秒级：主协程等 trigger、trigger 等行锁、行锁等本
        #    事务提交、提交等路由返回，构成自死锁，只能靠 30s 超时"解死锁"，
        #    代价是写入整体回滚而客户端拿到 200。2026-10-28 staging 实测复现。
        await self.repository.commit()
        await self.repository.refresh(task)

        await self.storage.delete_multipart(upload_id)
        return {
            "upload_id": upload_id,
            "object_key": object_key,
            "size": size,
            "sha256": digest,
            "part_count": part_count,
            # 回执必须带结论：bridge 侧据此决定最终展示"已校验/未校验"，
            # 而不是自己猜（真正做过整包比对的是服务端）。
            "integrity_state": task.integrity_state,
        }
