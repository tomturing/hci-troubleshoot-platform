"""FastAPI 服务：受理同步任务、查询进度、取消。

状态全部放在进程内存：单实例部署，重启后任务丢失，用户重新点一次即可。
这是有意的取舍——为内部工具引入持久化队列，复杂度远高于它解决的问题。

单实例 + 内存状态带来两个必须显式处理的点：
1. 重启后 .tmp 里的半成品**不能**无脑清空：保住已下载的归档才有 rsync 续传，
   只回收超龄残留（STALE_WORKSPACE_SECONDS），否则一个坏包失败一次就要重拉几十 GiB；
2. 取消要真的杀掉子进程，不能只把状态改成 cancelled。
"""

from __future__ import annotations

import asyncio
import hmac
import json
import logging
import os
import shutil
import threading
import time
import uuid
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any
from zipfile import BadZipFile
from zoneinfo import ZoneInfo

from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from .collection_intents import combined_collection_intents, fetch_collection_intents, save_collection_intents
from .config import Config
from .extractor import extract
from .fetcher import (
    RemoteArchive,
    fetch,
    is_newer_archive,
    list_recent_archives,
    list_remote_entries,
    list_ticket_archives,
    looks_like_non_log_bundle,
)
from .hci_batches import save_collection_batch
from .hci_guest_upload import guest_lock, overlay_guests, upload_guest_archive
from .maintenance import (
    HCI_DIR_NAME,
    SYNC_META_NAME,
    VDI_DIR_NAME,
    CleanupReport,
    has_usable_logs,
    hci_payload_path,
    legacy_hci_entries,
    read_sync_meta,
    reconcile_artifacts,
    remove_legacy_hci_entries,
    run_cleanup_cycle,
    write_sync_meta,
)
from .materials import list_materials, ticket_materials
from .merge import (
    archive_key,
    build_baseline_records,
    build_merged_records,
    build_routed_records,
    clone_tree,
    max_merged_archive,
    merge_into,
    plan_pending,
    tree_stats,
)
from .models import (
    RUNNING_PHASES,
    TICKET_RE,
    ErrorCode,
    ExtractStats,
    Phase,
    TicketError,
    validate_ticket_id,
)
from .publisher import (
    MERGE_ARCHIVES_DIR,
    cleanup_stale_workspaces,
    cleanup_workspace,
    make_removable,
    prepare_merge_workspace,
    publish,
    recover_publish,
)
from .store import (
    CLEANUP_EVENT_RETENTION_DAYS,
    CLEANUP_KIND_CLEANUP,
    CLEANUP_KIND_MANUAL,
    CLEANUP_KIND_WATERLINE,
    Store,
)
from .vdi_import import (
    classify_extracted_tree,
    classify_with_import_spec,
    detect_ip_candidates_from_path,
    detect_ip_from_filename,
    plan_import,
)
from .vdi_resumable import begin_session, cleanup_sessions, finish_session, write_chunk
from .vdi_upload import _archive_entries, publish_extracted_vdi, upload_archive
from .waterline import ensure_waterline, free_bytes

logger = logging.getLogger("ticket-sync")

# 宿主机时区固定为东八区，接口时间统一带偏移量，前端不做时区推断。
TZ = ZoneInfo("Asia/Shanghai")
VERSION = "1.0.0"
LEGACY_HCI_EXCLUDED = frozenset({VDI_DIR_NAME, HCI_DIR_NAME, SYNC_META_NAME})

# 失败退避阶梯（秒）：10min → 30min → 2h → 6h，之后固定 6h。
# 存在的理由：自动巡检每 30 秒一轮，而"本地目录不存在"会被当成待同步。
# 一个必然失败的包（层数超限、体积超限、坏包）因此会被无限重拉：
# 实测单工单 192 次、累计约 450 GiB 无效流量，并把正常工单挤在队列后面。
RETRY_BACKOFF_SECONDS = (600, 1800, 7200, 21600)

# 自动重试的硬上限。退避只降低频率，不改变"永远不成功"这件事：阶梯到 6h 封顶后
# 实测仍有 6 个工单（12.2 GiB）在两小时一次的循环里空转，永久占用并发槽，
# 而且只要 retries 非空，扫描就一直走 7 天宽窗口。达到上限转终态，
# 由人在界面上决定要不要手动重试（手动 POST 永远不受限）。
MAX_RETRY_ATTEMPTS = 6

# 确定性失败：重试不会改变结果，直接转终态，不占用任何重试额度。
# - non-log-payload：远端就是转储包，重下多少次都不是日志；
# - bad-password：密码错是配置问题，重试等于用同一个错密码再试一次；
# - too-large / quota-exceeded：归档本身超出服务能力，重试结果相同；
# - invalid-ticket-id / not-found：远端状态确定。
TERMINAL_ERROR_CODES: frozenset[ErrorCode] = frozenset(
    {
        ErrorCode.NON_LOG_PAYLOAD,
        ErrorCode.BAD_PASSWORD,
        ErrorCode.TOO_LARGE,
        ErrorCode.QUOTA_EXCEEDED,
        ErrorCode.INVALID_TICKET_ID,
        ErrorCode.NOT_FOUND,
        # 归档损坏是数据事实，重拉多少次都是同一份坏数据（实测 Q2026102802029 的
        # 内层 gzip 流在 1 GiB 边界截断，`unzip -t` 通过、md5 两端一致）。
        # 能降级的截断在 extract 层已消化，走到这里的损坏无法通过重试改善。
        ErrorCode.ARCHIVE_CORRUPT,
        ErrorCode.VDI_CLASSIFICATION_REQUIRED,
    }
)

# 7 天宽窗口扫描的最小间隔。只要 retries 非空就会走宽窗口，而巡检本身是 30 秒
# 一轮：实测每 31 秒 ssh 遍历一次 98 个归档（远端 /sf/log 共 1060 个目录），
# 限流只挡住入队、挡不住这趟遍历。补扫的语义是"给失败任务第二次机会"，
# 5 分钟粒度足够，且能把 ssh 压力降到原来的 1/10。
DEEP_SCAN_MIN_INTERVAL_SECONDS = 300

# `.tmp` 半成品的保留时长。work_dir 按工单号固定后，失败残留是"续传的本钱"，
# 重启不该让 65 GiB 的下载从头再来；但也不能无限累积，超龄的由启动自检
# 与每轮维护回收。选 2 小时：覆盖一次正常的慢速下载，又不至于把垃圾留过夜。
STALE_WORKSPACE_SECONDS = 2 * 3600

# 体积重算（`reconcile_artifacts`）的最小间隔。这条路径在冷缓存下扫 44 万文件
# 要数分钟，绝不能挂在 30 秒的维护循环上；而它要解决的问题（历史目录缺 meta）
# 是一次性的。10 分钟粒度足够，剩下的准确性由每轮跑的"幽灵行对账"兜住。
FULL_RECONCILE_INTERVAL_SECONDS = 600

# 墓碑的保留时长。墓碑不是永久资产：远端归档本身有保留窗口，过了窗口它既不会
# 被扫到，留着只会让表无限增长。取 30 天，远大于保留期，留足"删掉之后
# 不该立刻被拉回来"的余量。
TOMBSTONE_RETENTION_DAYS = 30

# 「已清理」条目在界面上的回看窗口与条数上限。
# 3 天保留期下，超过一周的清理记录对"我现在能不能用"已经没有决策价值；
# 而列表每 2 秒被轮询一次，全量回传会把响应体撑到几百 KB。
CLEANED_DISPLAY_DAYS = 7
CLEANED_DISPLAY_LIMIT = 100
# 手动删除是人的显式决定，必须在界面上一直可见到墓碑失效为止；否则 7 天后
# 条目凭空消失，页面把"已禁止自动同步"错显示成"未同步"，管理员会误以为可以
# 直接重新采集，而自动巡检其实仍在墓碑窗口内挡着。
MANUAL_DELETE_DISPLAY_DAYS = TOMBSTONE_RETENTION_DAYS

# 单轮自动入队的硬上限。2026-11-01 的事故里，扫描窗口一放宽就把 57 个从未同步
# 过的历史归档一次性入队、吃掉 766 GiB。这个上限保证同类判据错误最多只放大成
# 5 个任务，而正常一天的新工单量远小于它；未入队的顺延到 30 秒后的下一轮。
MAX_AUTO_JOBS_PER_SCAN = 5

# 任务来源。两者的差别不在执行逻辑，而在"要不要排队"：
# - manual：用户当下的一次显式判断，必须立即开始，不占自动巡检的队列位置；
# - auto：巡检成批产生，必须受 TICKET_CONCURRENCY 约束，否则 5 个 65 GiB 的
#   rsync 会同时抢带宽与磁盘，把"2 并发 × 65 GiB"的容量假设直接打穿。
ORIGIN_AUTO = "auto"
ORIGIN_MANUAL = "manual"

# 判定"远端归档换过一版"的容差（秒）。比较对象是同一台源机上同一个文件的
# mtime（发布时写进 meta，扫描时原样读回），同源比较，理论上 0 容差即可；
# 留 1 秒覆盖 %T@ 的浮点往返与文件系统精度差异。
REMOTE_UPDATE_TOLERANCE_SECONDS = 1


@asynccontextmanager
async def _unlimited():
    """立即通过的闸门：手动任务用它代替并发信号量。

    不用 `if ...: await sem.acquire()` 手写配对——异常路径漏一次 release
    就会永久吃掉一个槽位；`async with` 由解释器保证释放。
    """
    yield


class JobConflict(Exception):
    """同一工单已有任务在执行。"""


class ServicePaused(Exception):
    """升级维护窗口内拒绝新任务；在跑的任务不受影响。"""


@dataclass
class RetryState:
    """按工单累计的失败退避状态。

    内存 + SQLite 双写：退避跨重启存活，否则一次部署重启就让坏包再拉一遍。
    `failures >= MAX_RETRY_ATTEMPTS` 表示**终态**——已达到重试上限或命中确定性
    失败（登记时直接把次数推到上限），自动扫描不再考虑它，只有手动 POST 能重新触发。
    """

    failures: int = 0
    next_retry_at: datetime | None = None

    @property
    def exhausted(self) -> bool:
        # 终态统一用"次数用尽"表达，不新增数据库字段：确定性失败在登记时
        # 直接把次数推到上限，两种终态因此共用同一套判据与恢复路径。
        return self.failures >= MAX_RETRY_ATTEMPTS

    def delay_for_next(self) -> int:
        index = min(self.failures, len(RETRY_BACKOFF_SECONDS) - 1)
        return RETRY_BACKOFF_SECONDS[index]


@dataclass
class Job:
    """一次同步任务的运行期快照。"""

    ticket_id: str
    job_id: str
    phase: Phase
    accepted_at: datetime
    updated_at: datetime
    # 谁产生了这个任务。决定执行时是否进入并发闸门，也是排障时的第一分岔点
    # （"没人点过却自己跑起来了"→ 只能是 auto）。
    origin: str = ORIGIN_AUTO
    started_at: datetime | None = None
    received_bytes: int = 0
    total_bytes: int = 0
    extracted_bytes: int = 0
    file_count: int = 0
    current_archive: str | None = None
    error_code: ErrorCode | None = None
    message: str | None = None
    classification: dict[str, Any] | None = None
    classification_override: dict[str, Any] | None = field(default=None, repr=False)
    task: asyncio.Task | None = field(default=None, repr=False)

    def to_payload(self) -> dict[str, Any]:
        return {
            "ticketId": self.ticket_id,
            "phase": self.phase.value,
            "origin": self.origin,
            "receivedBytes": self.received_bytes,
            "totalBytes": self.total_bytes,
            "extractedBytes": self.extracted_bytes,
            "fileCount": self.file_count,
            "currentArchive": self.current_archive,
            "errorCode": self.error_code.value if self.error_code else None,
            "message": self.message,
            "classification": self.classification,
            "acceptedAt": self.accepted_at.isoformat(),
            "startedAt": self.started_at.isoformat() if self.started_at else None,
            "updatedAt": self.updated_at.isoformat(),
        }


class JobRegistry:
    """任务表与并发闸门。

    - 同一工单串行：重复提交返回 409，避免两个 rsync 抢同一个目标目录；
    - 全局最多 concurrency 个任务同时跑，超出的在 queued 等信号量。
    """

    def __init__(self, cfg: Config) -> None:
        self.cfg = cfg
        self.jobs: dict[str, Job] = {}
        self._slots = asyncio.Semaphore(cfg.concurrency)
        # 升级维护闸门：只挡新入队，不碰在跑任务。进程内存态，重启即自动恢复，
        # 因此升级脚本异常退出也不会把服务永久留在"拒绝同步"状态。
        self._paused = False
        self._lock = asyncio.Lock()
        self._maintenance_gate = threading.Lock()
        # 退避状态按工单保留，跨任务生命周期，直到该工单成功发布。
        self._retries: dict[str, RetryState] = {}
        # 已同步过、产物已按策略删除的工单。自动扫描靠它区分"没同步过"与
        # "同步过但已清理"，否则扫描窗口一放宽就会删了又拉。
        # 存成「工单号 → 墓碑行」而不是 `set[str]`：只留工单号就没有任何字段
        # 能和远端 mtime 比较，命中后唯一能做的动作只能是无差别拦截——这正是
        # Q2026120800735 在 2026-12-14 被静默丢包的原因（清理墓碑挡住了墓碑
        # 之后客户重新采集的新包，且该分支当时连日志都没有）。
        self._tombstones: dict[str, dict[str, Any]] = {}
        # 上次 7 天宽窗口扫描的单调时钟时间戳。宽窗口只在有失败工单时启用，
        # 但启用后若不节流，就退化成每轮巡检都全量遍历远端归档。
        self.last_deep_scan_at: float = 0.0
        # 持久化：任务历史与产物用量。内存表仍是运行态权威，DB 只是镜像。
        self._store = Store(cfg.state_db())
        interrupted = self._store.mark_interrupted()
        if interrupted:
            logger.warning("上次进程遗留 %d 个未完成任务，已标记为 %s", interrupted, Phase.INTERRUPTED.value)
        self._store.prune_jobs()
        self._history: dict[str, Job] = {}
        self._load_history()
        self._load_retries()
        self._tombstones = dict(self._store.tombstone_map())

    def close(self) -> None:
        self._store.close()

    @property
    def store(self) -> Store:
        """暴露只读存储句柄，供维护循环汇总与接口查询使用。"""
        return self._store

    def _load_history(self) -> None:
        """把 SQLite 里的任务历史还原成轻量 Job，供 `/artifacts`、`/jobs` 查询。

        这些 Job 没有 asyncio.Task、也不在 RUNNING_PHASES 里，只用于展示与追溯。
        """
        for row in self._store.load_jobs():
            try:
                job = Job(
                    ticket_id=row["ticket_id"],
                    job_id=row["job_id"],
                    phase=Phase(row["phase"]),
                    accepted_at=datetime.fromtimestamp(row["accepted_at"], TZ),
                    updated_at=datetime.fromtimestamp(row["updated_at"], TZ),
                    # 老库没有 origin 列（迁移前写入的历史行），来源不可考时
                    # 按 auto 展示：历史上绝大多数任务是巡检自动入队的。
                    origin=row.get("origin") or ORIGIN_AUTO,
                    started_at=(datetime.fromtimestamp(row["started_at"], TZ) if row["started_at"] else None),
                    received_bytes=row["received_bytes"],
                    total_bytes=row["total_bytes"],
                    extracted_bytes=row["extracted_bytes"],
                    file_count=row["file_count"],
                    current_archive=row["current_archive"],
                    error_code=ErrorCode(row["error_code"]) if row["error_code"] else None,
                    message=row["message"],
                )
            except (ValueError, KeyError, TypeError) as exc:
                logger.warning("跳过无法还原的历史任务 ticket=%s error=%s", row.get("ticket_id"), exc)
                continue
            self._history[job.ticket_id] = job

    def _load_retries(self) -> None:
        """从 SQLite 恢复失败退避状态。

        只存内存时"重启即重新给一次机会"，而每次重试都是完整重拉——一次部署
        重启就能让几十 GiB 的坏包再拉一遍。退避必须跨重启存活才有意义。
        """
        for ticket_id, row in self._store.load_retries().items():
            next_at = row.get("next_retry_at")
            self._retries[ticket_id] = RetryState(
                failures=int(row.get("failures") or 0),
                next_retry_at=(datetime.fromtimestamp(float(next_at), TZ) if next_at is not None else None),
            )
        if self._retries:
            logger.info("已恢复失败退避状态 工单数=%d", len(self._retries))

    def _persist(self, job: Job) -> None:
        """把任务快照镜像到 SQLite。写失败只记日志，不影响同步主流程。"""
        self._store.upsert_job(
            ticket_id=job.ticket_id,
            job_id=job.job_id,
            phase=job.phase.value,
            accepted_at=job.accepted_at,
            updated_at=job.updated_at,
            message=job.message,
            received_bytes=job.received_bytes,
            total_bytes=job.total_bytes,
            extracted_bytes=job.extracted_bytes,
            file_count=job.file_count,
            current_archive=job.current_archive,
            error_code=job.error_code.value if job.error_code else None,
            started_at=job.started_at,
            origin=job.origin,
        )

    @property
    def paused(self) -> bool:
        return self._paused

    def set_paused(self, value: bool) -> None:
        self._paused = value
        logger.info(
            "入队闸门已%s：%s", "关闭" if value else "打开", "暂停接收新任务" if value else "恢复接收新任务"
        )

    async def create(
        self,
        ticket_id: str,
        request_id: str = "-",
        classification_override: dict[str, Any] | None = None,
    ) -> Job:
        """手动触发：代表用户当下的显式判断，直接入队并立即开始。"""
        if self._paused:
            raise ServicePaused
        async with self._lock:
            job = self._create_locked(ticket_id, ORIGIN_MANUAL, classification_override)
        self._start(job, request_id)
        return job

    async def create_auto(self, archive: RemoteArchive) -> Job | None:
        """为尚未同步、或远端已换过一版的归档创建自动任务。

        检查本地产物和注册任务与创建动作共用同一把锁，扫描轮询与手动按钮不会
        在检查与入队之间产生竞态。返回 None 表示当前无需创建任务。
        """
        if self._paused:
            return None
        async with self._lock:
            existing = self.jobs.get(archive.ticket_id)
            if existing is not None and existing.phase in RUNNING_PHASES:
                return None

            final_dir = self.cfg.root / archive.ticket_id
            guest_only = (final_dir / ".hci-guests").is_dir() and not read_sync_meta(final_dir)
            if hci_payload_path(final_dir) is not None and not guest_only:
                # 终态优先于一切自动判据。`retries` 里 failures 到上限有两种来源：
                # 用户点了「放弃自动重试」（#1416），或重试次数真的用尽。两者共用
                # 同一个标记，因此都必须在这里让路——尤其不能因为"远端换包"就把它
                # 清掉：清掉之后 `_note_failure` 的终态护栏也跟着失效，结果是既抹掉
                # 了人工选择，又让坏包重新进入退避循环。要恢复必须显式 resume 或手动
                # `POST /jobs`（两条路都代表人的新判断）。
                state = self._retries.get(archive.ticket_id)
                if state is not None and state.exhausted:
                    return None
                if not _remote_archive_changed(final_dir, archive):
                    # 已发布且远端还是同一份：历史退避记录可以清掉。
                    self._clear_retry(archive.ticket_id)
                    return None
                # 远端换了包（客户重传修复版）：本地产物已经不是当前版本，
                # 必须重同步。旧实现的 docstring 声称支持这一点，代码里却只
                # 判断 final_dir.is_dir() 就 return None，重传永远到不了本地。
                # 远端换包同时是"上次失败原因可能已消失"的证据，退避一并清零
                # （终态已在上面让路，这里清掉的只会是普通退避）。
                self._clear_retry(archive.ticket_id)
                logger.info(
                    "ticket=%s 远端归档已更新，重新同步 远端mtime=%.3f 远端size=%d",
                    archive.ticket_id,
                    archive.mtime,
                    archive.size,
                )
            elif final_dir.is_dir() and read_sync_meta(final_dir).get("routedArchives"):
                # 纯 VDI 工单没有 hci/，不能用 hci_payload_path 判断是否已同步。
                # routedArchives 与 remoteMtime/remoteSize 一起回答自动巡检是否需要
                # 继续拉取；新包到达时仍允许进入任务。
                if not _remote_archive_changed(final_dir, archive):
                    self._clear_retry(archive.ticket_id)
                    return None
                logger.info(
                    "ticket=%s 纯 VDI 工单发现新远端归档，重新同步 远端mtime=%.3f 远端size=%d",
                    archive.ticket_id,
                    archive.mtime,
                    archive.size,
                )
            elif archive.ticket_id in self._tombstones:
                # 同步过、产物已按保留期或容量淘汰删掉的工单：扫描窗口现在覆盖 7 天，
                # 远端归档很可能还在（保留期也是 7 天），没有墓碑就会删了又拉。
                # 只挡自动扫描——手动 POST 代表用户新的判断，不该被墓碑拦下。
                #
                # 但"删过"不等于"永远不需要"：墓碑只该挡「墓碑之后没有新内容」。
                # 第一性原理：墓碑记录的是"截至 removed_at 那一刻，这个工单的内容
                # 已经交付过了"。此后远端又出现更新的包，说明客户重新采集了一份
                # 要我们同步的东西——那是全新的同步意图，与墓碑要防的"删了又拉"
                # 不是同一件事。旧实现不看证据就一律 return None，且**没有任何
                # 日志**，于是 Q2026120800735 在 2026-12-14 16:22 重采集的新包被
                # 12-13 的清理墓碑静默吞掉，直到人工发现才手动补同步。
                row = self._tombstones.get(archive.ticket_id) or {}
                removed_at = row.get("removed_at")
                reason = row.get("reason") or CLEANUP_KIND_CLEANUP
                # 人工删除是人的显式决定（#1416 定的语义），绝不因远端换包破例：
                # 用户点的是"不要再有本地副本"，不是"等我下次采集再说"。
                newer = reason != CLEANUP_KIND_MANUAL and _remote_is_newer_than_tombstone(archive, removed_at)
                if not newer:
                    logger.info(
                        "ticket=%s 命中墓碑且无新归档，跳过 reason=%s 远端mtime=%.3f 墓碑removed_at=%s",
                        archive.ticket_id,
                        reason,
                        archive.mtime,
                        removed_at,
                    )
                    return None
                logger.info(
                    "ticket=%s 墓碑后有新归档，重新同步 reason=%s 远端mtime=%.3f 墓碑removed_at=%s",
                    archive.ticket_id,
                    reason,
                    archive.mtime,
                    removed_at,
                )

            state = self._retries.get(archive.ticket_id)
            if state is not None:
                if state.exhausted:
                    # 终态：自动扫描一律让路。这里必须显式挡，否则宽窗口每轮都会
                    # 重新发现它——"已放弃"就等于没有放弃。
                    return None
                if state.next_retry_at is not None and _now() < state.next_retry_at:
                    # 仍在退避窗口内：本轮巡检跳过，避免把同一个坏包反复重拉。
                    return None

            job = self._create_locked(archive.ticket_id, ORIGIN_AUTO)
        self._start(job, "auto")
        logger.info(
            "ticket=%s job=%s 自动发现待同步归档 path=%s size=%d mtime=%.3f",
            archive.ticket_id,
            job.job_id,
            archive.path,
            archive.size,
            archive.mtime,
        )
        return job

    def _create_locked(
        self, ticket_id: str, origin: str, classification_override: dict[str, Any] | None = None
    ) -> Job:
        existing = self.jobs.get(ticket_id)
        if existing is not None and existing.phase in RUNNING_PHASES:
            raise JobConflict

        now = _now()
        job = Job(
            ticket_id=ticket_id,
            job_id=uuid.uuid4().hex[:8],
            phase=Phase.QUEUED,
            accepted_at=now,
            updated_at=now,
            origin=origin,
            classification_override=classification_override,
        )
        self.jobs[ticket_id] = job
        self._persist(job)
        return job

    def _start(self, job: Job, request_id: str) -> None:
        # request_id 一路带进任务日志，一次点击就能串起受理与执行两段。
        logger.info(
            "request_id=%s ticket=%s job=%s origin=%s 受理 排队中 当前任务数=%d",
            request_id,
            job.ticket_id,
            job.job_id,
            job.origin,
            len(self.jobs),
        )
        job.task = asyncio.create_task(self._run(job, request_id), name=f"ticket-sync:{job.ticket_id}")

    def get(self, ticket_id: str) -> Job | None:
        # 内存优先；重启后内存为空，用 SQLite 历史回答"上次同步到哪一步"。
        return self.jobs.get(ticket_id) or self._history.get(ticket_id)

    async def cancel(self, ticket_id: str) -> bool:
        job = self.jobs.get(ticket_id)
        if job is None:
            return False
        if job.phase not in RUNNING_PHASES:
            # 已结束的任务取消是幂等操作，不视为错误。
            return True

        if job.task is not None and not job.task.done():
            job.task.cancel()
            try:
                await job.task
            except asyncio.CancelledError:
                pass

        job.phase = Phase.CANCELLED
        job.message = "已取消"
        job.updated_at = _now()
        self._persist(job)
        logger.info("ticket=%s job=%s 已取消", ticket_id, job.job_id)
        return True

    def active_count(self) -> int:
        return sum(1 for job in self.jobs.values() if job.phase in RUNNING_PHASES)

    def active_ticket_ids(self) -> set[str]:
        return {job.ticket_id for job in self.jobs.values() if job.phase in RUNNING_PHASES}

    def retry_ticket_ids(self) -> set[str]:
        """有失败记录、处于退避中的工单号。

        自动补扫只认这些——它们是"同步意图"的证据。窗口内的历史存量没有这条
        记录，就不该被当成漏同步重新拉一遍。

        已转终态的工单不在其中：它们"有同步意图"但"已被判定重试无意义"，
        再拉进补扫只会让 7 天宽窗口永久开着。
        """
        return {ticket_id for ticket_id, state in self._retries.items() if not state.exhausted}

    def _forget_ticket(self, ticket_id: str) -> None:
        """产物被删除后清理记账与历史，并留下墓碑。

        墓碑是"这个工单同步成功过"的唯一证据。不留的话，删除与自动扫描之间
        没有任何东西能区分"从没同步过"和"同步过但已清理"，扫描窗口一放宽
        就是删了又拉的无限循环。
        """
        row = self._store.get_artifact(ticket_id)
        synced_at = row.get("completed_at") if row else None
        synced_ts = float(synced_at) if synced_at else _now().timestamp()
        # reason 统一写 cleanup：具体是保留期还是水位淘汰，由 cleanup_events
        # 的 kind 精确回答。墓碑只需要回答"它曾经同步成功过"这一个问题。
        removed_at = self._store.add_tombstone(ticket_id, synced_ts, CLEANUP_KIND_CLEANUP)
        # 内存侧必须带 removed_at：判据要拿它和远端 mtime 比。用回传值而不是
        # 自己再取一次时间，才能保证内存判据与库里的审计记录是同一个事实。
        self._tombstones[ticket_id] = {
            "ticket_id": ticket_id,
            "synced_at": synced_ts,
            "removed_at": removed_at,
            "reason": CLEANUP_KIND_CLEANUP,
        }
        self._store.delete_artifact(ticket_id)
        self._store.clear_retry(ticket_id)
        self._retries.pop(ticket_id, None)
        self._history.pop(ticket_id, None)

    async def delete_local_artifact(self, ticket_id: str, request_id: str = "-") -> bool:
        """管理员显式删除该工单的本地同步副本，并写墓碑阻止自动巡检拉回。

        第一性原理：用户点的是"不再要本地副本"，不是"取消一次同步"。必须同时
        做到三件事，缺一件都会在下一轮 30s 巡检里被推翻：
        1. HCI 产物消失；2. artifacts 记账行删除（容量统计不再算它）；
        3. tombstones 写入 manual 墓碑（create_auto 据此跳过）。
        正在跑的任务先取消并等它真正结束，否则它会在删除后把目录重新发布。

        目录用 rename 移进 .trash 再后台清理，不做同步 rmtree：几十 GiB 的
        树在冷缓存下一次 rmtree 可超过网关 30s 读超时，前端会拿到 504 而
        服务端其实还在删——用户既看不到结果也无法判断是否要重试。
        """
        async with self._lock:
            job = self.jobs.get(ticket_id)
            if job is not None and job.phase in RUNNING_PHASES:
                await self.cancel(ticket_id)

            final_dir = self.cfg.root / ticket_id
            if hci_payload_path(final_dir) is None:
                return False

            row = self._store.get_artifact(ticket_id)
            size = int(row["bytes"]) if row and row.get("bytes") is not None else 0
            synced_at = row.get("completed_at") if row else None
            if not isinstance(synced_at, int | float):
                synced_at = final_dir.stat().st_mtime

            trash_dir = self.cfg.trash_dir()
            await asyncio.to_thread(trash_dir.mkdir, parents=True, exist_ok=True)
            # 同一工单可能被连续删除多次，目标带时间戳，避免覆盖回收站上一份。
            stamp = int(_now().timestamp())
            trashed_paths: list[Path] = []
            moved: list[Path] = []
            try:
                target = trash_dir / f"{ticket_id}-{stamp}-{uuid.uuid4().hex[:8]}"
                await asyncio.to_thread(target.mkdir)
                owned = [final_dir / HCI_DIR_NAME, *legacy_hci_entries(final_dir), final_dir / SYNC_META_NAME]
                for entry in owned:
                    if entry.exists() or entry.is_symlink():
                        await asyncio.to_thread(entry.rename, target / entry.name)
                        moved.append(entry)
                trashed_paths.append(target)
                if not any(final_dir.iterdir()):
                    await asyncio.to_thread(final_dir.rmdir)
            except OSError as exc:
                logger.error("request_id=%s ticket=%s 移入回收站失败 error=%s", request_id, ticket_id, exc)
                for entry in reversed(moved):
                    try:
                        await asyncio.to_thread((target / entry.name).rename, entry)
                    except OSError as rollback_error:
                        logger.error(
                            "ticket=%s 回滚本地产物失败 path=%s error=%s",
                            ticket_id,
                            entry,
                            rollback_error,
                        )
                return False

            # 取消的 to_thread 任务可能还在发布途中；工作目录也移走。
            work_dir = self.cfg.tmp_dir() / ticket_id
            if work_dir.is_dir() and not work_dir.is_symlink():
                try:
                    work_target = trash_dir / f"{ticket_id}-workspace-{stamp}"
                    await asyncio.to_thread(work_dir.rename, work_target)
                    trashed_paths.append(work_target)
                except (FileNotFoundError, OSError) as exc:
                    logger.warning(
                        "request_id=%s ticket=%s 工作目录移入回收站失败 error=%s",
                        request_id,
                        ticket_id,
                        exc,
                    )

            removed_at = self._store.add_tombstone(ticket_id, float(synced_at), CLEANUP_KIND_MANUAL)
            self._tombstones[ticket_id] = {
                "ticket_id": ticket_id,
                "synced_at": float(synced_at),
                "removed_at": removed_at,
                "reason": CLEANUP_KIND_MANUAL,
            }
            self._store.delete_artifact(ticket_id)
            self._store.clear_retry(ticket_id)
            self._retries.pop(ticket_id, None)
            self._history.pop(ticket_id, None)
            # 取消后的任务留在 jobs 里会让 /artifacts 显示 phase=cancelled，
            # 盖过墓碑的 cleaned 状态；必须一并移除，界面才能显示"已删除"。
            self.jobs.pop(ticket_id, None)
            self._store.add_cleanup_event(
                CLEANUP_KIND_MANUAL,
                _now().timestamp(),
                ticket_id=ticket_id,
                bytes_=size,
                detail=f"request_id={request_id} 管理端手动删除本地副本",
            )

        # 回收站清空只是收尾：状态与墓碑在上锁区间内已经落定。purge 失败最多
        # 留下可回收目录，不会让"已删除"倒退成"仍同步中"。
        for path in trashed_paths:
            asyncio.create_task(self._purge_trashed(path), name=f"ticket-sync-purge:{ticket_id}:{path.name}")
        logger.info(
            "request_id=%s ticket=%s 手动删除本地副本 bytes=%d，已写墓碑，自动巡检不再拉取",
            request_id,
            ticket_id,
            size,
        )
        return True

    @staticmethod
    async def _purge_trashed(path: Path) -> None:
        """后台清空回收站条目；阻塞 IO 放线程池，不能钉住事件循环。"""
        try:
            await asyncio.to_thread(make_removable, path)
            await asyncio.to_thread(shutil.rmtree, path)
        except FileNotFoundError:
            return
        except OSError as exc:
            logger.error("回收站清理失败 path=%s error=%s", path, exc)

    async def run_cleanup(self, now: datetime) -> CleanupReport:
        """执行一轮完整清理（保留期 + 容量/水位 + 幽灵行 + 回收站 + .tmp）。

        两个必须遵守的约束，理由来自 2026-10-31 的实测故障：
        1. 磁盘遍历与 rmtree 都是阻塞 IO（冷缓存下全盘统计可达 3.5 分钟），
           必须放进线程池。直接在协程里跑会把事件循环钉死，那段时间服务完全
           静默，连 /health 都不响应。
        2. 不在注册表锁内执行。清理期间不应阻塞入队与前端查询；删除目标已经
           排除活跃工单，而发布是原子 rename，最坏情况只是多删一个旧目录。

        频率是**每一轮巡检（默认 30 秒）**，不是每天一次。旧的实现把清理绑在
        `now.date()` 变化上，结果一天只有 00:06 那一次淘汰：白天涌入的几百 GiB
        无人管，直到把共享盘写满、kubelet 把整栈驱逐。
        """
        active = self.active_ticket_ids()
        return await asyncio.to_thread(self._run_cleanup_guarded, now, active)

    def _run_cleanup_guarded(self, now: datetime, active: set[str]) -> CleanupReport:
        with self._maintenance_gate:
            _cleanup_vdi_previews(self.cfg.tmp_dir() / ".vdi-upload")
            protected = active | self._store.active_analysis_tickets(now.timestamp())
            return run_cleanup_cycle(
                root=self.cfg.root,
                tmp_root=self.cfg.tmp_dir(),
                trash_dir=self.cfg.trash_dir(),
                now=now,
                retention_days=self.cfg.retention_days,
                min_keep_days=self.cfg.min_keep_days,
                max_total_bytes=self.cfg.max_total_bytes,
                evict_free_bytes=self.cfg.evict_free_bytes,
                min_free_bytes=self.cfg.min_free_bytes,
                stale_tmp_seconds=STALE_WORKSPACE_SECONDS,
                active_ticket_ids=protected,
                store=self._store,
                on_removed=self._forget_ticket,
            )

    def renew_analysis_lease(
        self, ticket_id: str, lease_id: str, expires_at: float, trace_id: str = ""
    ) -> bool:
        """与整轮清理互斥，避免拿到租约后旧产物仍被并发删除。"""
        with self._maintenance_gate:
            ticket = self.cfg.root / ticket_id
            if not ticket.is_dir() or ticket.is_symlink():
                return False
            self._store.renew_analysis_lease(ticket_id, lease_id, expires_at, trace_id)
            return True

    async def full_reconcile(self) -> tuple[int, int, int]:
        """重量对账：补写历史目录的 meta、重算体积。低频执行。"""
        active = self.active_ticket_ids()
        return await asyncio.to_thread(reconcile_artifacts, self.cfg.root, self._store, active)

    def prune_cleanup_events(self, before: float) -> int:
        """回收过期清理流水，返回删除条数。"""
        return self._store.prune_cleanup_events(before)

    def prune_tombstones(self, now: datetime) -> int:
        """回收过期墓碑，返回删除条数。

        同步实现（单条 DELETE，微秒级），但由调用方放进线程池，
        与容量检查保持同一种执行模型，避免以后有人在这里加 IO 阻塞事件循环。
        """
        cutoff = now.timestamp() - TOMBSTONE_RETENTION_DAYS * 86400
        removed = self._store.prune_tombstones(cutoff)
        if removed:
            # 内存集合与库对齐：否则被回收的工单号仍会挡住自动扫描。
            self._tombstones = dict(self._store.tombstone_map())
        return removed

    async def list_artifacts(self) -> list[dict[str, Any]]:
        """合并本地已发布目录、内存任务与已清理墓碑，供 DSH 控制台展示。"""
        async with self._lock:
            local: dict[str, datetime] = {}
            remote_vdi_ids: set[str] = set()
            for entry in self.cfg.root.iterdir():
                if not entry.is_dir() or entry.is_symlink() or TICKET_RE.fullmatch(entry.name) is None:
                    continue
                if hci_payload_path(entry) is None:
                    if read_sync_meta(entry).get("routedArchives"):
                        remote_vdi_ids.add(entry.name)
                    continue
                try:
                    local[entry.name] = datetime.fromtimestamp(entry.stat().st_mtime, TZ)
                except OSError:
                    logger.warning("读取本地工单目录状态失败 ticket=%s", entry.name)

            ticket_ids = set(local) | remote_vdi_ids | set(self.jobs) | set(self._history)
            result: list[dict[str, Any]] = []
            for ticket_id in sorted(ticket_ids, reverse=True):
                job = self.jobs.get(ticket_id) or self._history.get(ticket_id)
                retry = self._retries.get(ticket_id)
                # 解压占用与完成时间只认 artifacts 记账行：目录 mtime 会被读取、
                # 权限修复等动作改动，不能冒充"同步完成时间"。任务还在跑时没有
                # 记账行，退回 job 的当前解压字节数，完成时间留空。
                artifact_row = self._store.get_artifact(ticket_id)
                extracted_bytes = (
                    int(artifact_row["bytes"])
                    if artifact_row and artifact_row.get("bytes") is not None
                    else (job.extracted_bytes if job else None)
                )
                completed_at = artifact_row.get("completed_at") if artifact_row else None
                job_payload = job.to_payload() if job else None
                if job_payload is not None and not job_payload.get("classification"):
                    classification = read_sync_meta(self.cfg.root / ticket_id).get("classificationRequired")
                    if classification:
                        job_payload["classification"] = classification
                result.append(
                    {
                        "ticketId": ticket_id,
                        "phase": job.phase.value if job else Phase.READY.value,
                        "directoryReady": ticket_id in local,
                        "directoryUpdatedAt": local[ticket_id].isoformat() if ticket_id in local else None,
                        "extractedBytes": extracted_bytes,
                        "completedAt": (
                            datetime.fromtimestamp(float(completed_at), TZ).isoformat()
                            if isinstance(completed_at, int | float)
                            else None
                        ),
                        "job": job_payload,
                        "cleanedAt": None,
                        "cleanupReason": None,
                        # 退避状态对外可见：否则页面显示"失败"但后台不再重试，
                        # 用户无从判断到底还会不会自己好。
                        "retry": (
                            {
                                "failures": retry.failures,
                                "nextRetryAt": (
                                    retry.next_retry_at.isoformat() if retry.next_retry_at else None
                                ),
                                # exhausted=True 表示已放弃自动重试，页面据此把
                                # "等待重试"改为"需人工处理"，否则用户会一直等它自愈。
                                "exhausted": retry.exhausted,
                            }
                            if retry is not None
                            else None
                        ),
                    }
                )

            # 已清理的工单必须留在列表里。删除后凭空消失会让用户无法区分
            # "从没同步过"和"同步过但被保留期/水位清掉了"——而后者只要
            # 重新点一次就能恢复（原件一直在日志源服务器上）。
            # 只取最近一段时间的墓碑：3 天保留期下，超过窗口的记录对"我现在
            # 能不能用"已经没有决策价值，全量回传只会把每 2 秒的轮询撑大。
            cleaned = self._cleaned_entries(local, ticket_ids)
            result.extend(cleaned)
            result.sort(key=lambda item: item["ticketId"], reverse=True)
            return result

    def _cleaned_entries(
        self,
        local: dict[str, datetime],
        known: set[str],
    ) -> list[dict[str, Any]]:
        """把墓碑转成「已清理」条目，最多取最近 CLEANED_DISPLAY_LIMIT 条。"""
        entries: list[dict[str, Any]] = []
        for ticket_id, row in self._store.tombstone_map().items():
            if ticket_id in known or ticket_id in local:
                # 目录还在、或有更新的任务/历史：以真实状态为准，不让墓碑盖住。
                continue
            removed_at = row.get("removed_at")
            if not isinstance(removed_at, int | float):
                continue
            reason = row.get("reason") or CLEANUP_KIND_CLEANUP
            display_days = (
                MANUAL_DELETE_DISPLAY_DAYS if reason == CLEANUP_KIND_MANUAL else CLEANED_DISPLAY_DAYS
            )
            if removed_at < _now().timestamp() - display_days * 86400:
                continue
            synced_at = row.get("synced_at")
            entries.append(
                {
                    "ticketId": ticket_id,
                    "phase": Phase.CLEANED.value,
                    "directoryReady": False,
                    "directoryUpdatedAt": None,
                    "extractedBytes": None,
                    "completedAt": None,
                    # 手动删除的墓碑保留原同步时刻：界面据此回答"上次什么时候
                    # 同步过"，不能用删除时刻顶替。
                    "syncedAt": (
                        datetime.fromtimestamp(float(synced_at), TZ).isoformat()
                        if isinstance(synced_at, int | float)
                        else None
                    ),
                    "job": None,
                    "cleanedAt": datetime.fromtimestamp(float(removed_at), TZ).isoformat(),
                    "cleanupReason": reason,
                    "retry": None,
                }
            )
        entries.sort(key=lambda item: item["cleanedAt"] or "", reverse=True)
        return entries[:CLEANED_DISPLAY_LIMIT]

    async def _run(self, job: Job, request_id: str = "-") -> None:
        ticket_id = job.ticket_id
        # 目录名只用工单号、不带 job_id：带 job_id 意味着每次重试都是全新目录，
        # rsync --partial 永远找不到上次的文件，65 GiB 级的包一旦失败就要从 0 重来。
        # 同工单串行由 RUNNING_PHASES 保证，这里不会有两个任务共用同一目录。
        work_dir = self.cfg.tmp_dir() / ticket_id
        final_dir = self.cfg.root / ticket_id
        archives_dir = work_dir / MERGE_ARCHIVES_DIR
        extract_root = work_dir / "extract"
        build_dir = work_dir / "build"

        # 手动任务不进并发闸门：用户点击代表"现在就要看到结果"，不该排在自动巡检
        # 成批入队的 5 个 65 GiB 任务后面。自动任务仍必须受限——它们的数量由扫描
        # 判据决定，判据一错就可能同时开满带宽，而手动是逐次点击、天然收敛。
        gate = _unlimited() if job.origin == ORIGIN_MANUAL else self._slots

        try:
            async with gate:
                job.started_at = _now()
                job.phase = Phase.FETCHING
                job.updated_at = _now()
                self._persist(job)

                # 第一道闸门放在最前面：磁盘已经不安全时，连远端探测（一趟 ssh）
                # 都不该做。用户点一次按钮就应当立刻得到"等清理跑完再试"的结论，
                # 而不是等十几秒后拿到一个含糊的失败。
                # 判据落在 root 而不是 work_dir：work_dir 此刻还不存在，
                # `disk_usage` 会抛 OSError，而水位检查对探测失败是放行的，
                # 用 work_dir 等于把这道闸门静默关掉。root 与 .tmp 同盘。
                ensure_waterline(
                    self.cfg.root,
                    self.cfg.min_free_bytes,
                    stage="start",
                    ticket_id=ticket_id,
                    job_id=job.job_id,
                )

                # 恢复上次中断的 HCI 目录切换，再准备本轮工作区。
                recover_publish(final_dir / HCI_DIR_NAME)

                # 上次失败留下的 build/extract 必须先清掉，只留已下载归档供 rsync
                # 续传；半套合并树混进新一次发布，用户看到的就是脏目录。
                prepare_merge_workspace(work_dir)

                # 关键点：任务开始前列**该工单目录内的全部归档**，不能沿用巡检
                # 那条"每工单只保留最新一份"的视图，否则多采集中更早的包永远
                # 进不了本地产物。
                archives = await list_ticket_archives(self.cfg, ticket_id)
                if not archives:
                    raise TicketError(
                        ErrorCode.NOT_FOUND,
                        "该工单在日志服务器上没有归档",
                        f"ticket={ticket_id} root=/sf/log/{ticket_id}",
                    )

                intents = await asyncio.to_thread(
                    fetch_collection_intents,
                    self.cfg.collection_intents_url,
                    self.cfg.collection_intents_token,
                    ticket_id,
                )
                intents = combined_collection_intents(self.cfg.root, ticket_id, intents)

                hci_dir = final_dir / HCI_DIR_NAME
                payload_dir = hci_payload_path(final_dir)
                has_final = payload_dir is not None and not (
                    (final_dir / ".hci-guests").is_dir() and not read_sync_meta(final_dir)
                )
                # VDI-only 工单也有同步元数据（routedArchives），不能因为没有 hci/
                # 就丢掉它，否则自动巡检会每轮重复下载同一份 VDI 包。
                meta = read_sync_meta(final_dir)
                pending = plan_pending(
                    ticket_id,
                    archives,
                    meta,
                    job.origin,
                    has_final=has_final,
                    backfill_legacy=self.cfg.merge_backfill_legacy,
                )

                if not pending:
                    if payload_dir == final_dir:
                        clone_tree(final_dir, build_dir, exclude_root=LEGACY_HCI_EXCLUDED)
                        with guest_lock(self.cfg.root, ticket_id):
                            overlay_guests(final_dir, build_dir, work_dir)
                            publish(build_dir, hci_dir)
                        try:
                            remove_legacy_hci_entries(final_dir)
                        except OSError as error:
                            logger.warning("ticket=%s 历史平铺目录迁移后清理失败 error=%s", ticket_id, error)
                        migrated_stats = tree_stats(hci_dir)
                        meta = {
                            **meta,
                            "bytes": migrated_stats.bytes,
                            "files": migrated_stats.files,
                            "hasLogs": has_usable_logs(hci_dir),
                        }
                        write_sync_meta(final_dir, **meta)
                    if hci_dir.is_dir():
                        save_collection_intents(hci_dir, intents)
                    self._complete_without_new_archives(job, final_dir, meta, archives)
                    return

                # 转储包（vmcore 等）按包探测、按包跳过：最新包是转储不代表更早的
                # 包里没有日志；只有"整批都是转储"才沿用原来的确定性失败语义。
                # 该保护只服务自动巡检：手动点击代表用户已判断"该同步、该解压"，
                # 因此完全不放内容判定，连列目录的 SSH 都不发。
                if job.origin == ORIGIN_MANUAL:
                    ignored = []
                    logger.info(
                        "request_id=%s ticket=%s job=%s origin=manual 手动同步跳过内容判定 待合并归档=%d",
                        request_id,
                        ticket_id,
                        job.job_id,
                        len(pending),
                    )
                else:
                    pending, ignored = await self._filter_non_log_archives(job, pending)
                    if not pending:
                        if hci_dir.is_dir():
                            save_collection_intents(hci_dir, intents)
                        self._handle_all_non_log(job, final_dir, meta, archives, ignored)
                        return

                if not self.cfg.archive_password:
                    raise TicketError(
                        ErrorCode.BAD_PASSWORD,
                        "未配置归档密码",
                        "TICKET_ARCHIVE_PASSWORD 为空",
                    )

                # 以已发布产物为基线做硬链接克隆，只拉新增包合并进去：
                # 重新下载全部历史包在 65 GiB 量级下不可接受。首次同步则从空树开始。
                if payload_dir == final_dir:
                    clone_tree(final_dir, build_dir, exclude_root=LEGACY_HCI_EXCLUDED)
                elif payload_dir is not None:
                    clone_tree(payload_dir, build_dir)
                else:
                    build_dir.mkdir(parents=True, exist_ok=True)
                save_collection_intents(build_dir, intents)

                job.total_bytes = sum(archive.size for archive in pending)
                job.received_bytes = 0
                max_merged = max_merged_archive(ticket_id, meta)
                processed: list[RemoteArchive] = []
                # 源端已损坏、解不出任何内容的归档。单个坏包不能拖死整单：
                # 同一工单目录里常常同时存在"某次采集中断留下的半包"和后来补采的
                # 完整包（实测 Q2026113000061：24.9 MB 无中央目录的残包 + 303 MB
                # 完整包）。旧实现只要撞上残包就整单失败，用户反复点同步都只能看到
                # 同一句"压缩包已损坏"，而完整包永远不会被合并。
                corrupt_skipped: list[RemoteArchive] = []
                first_corrupt: TicketError | None = None
                routed_processed: list[dict[str, Any]] = []
                hci_processed = False
                totals = ExtractStats()
                extracted_bytes = 0
                extracted_files = 0
                received_bytes = 0

                for index, archive in enumerate(pending, start=1):
                    job.phase = Phase.FETCHING
                    job.current_archive = archive.name
                    job.updated_at = _now()
                    self._persist(job)

                    local_archive = await fetch(
                        ticket_id,
                        self.cfg,
                        archives_dir,
                        job.job_id,
                        on_progress=self._progress_writer(job, received_bytes),
                        remote_path=archive.path,
                        target_name=archive.name,
                    )
                    # 远端版本身份必须在解压后取；这里只用于进度累计，失败也
                    # 不臆造值：拿不到就退回列表里的声明体积。
                    _, fetched_size = _file_identity(local_archive)
                    # 拉取完整性：rsync 退出码为 0 也必须核对落地字节数。
                    # 缺了这道校验，"本地只拉到半截"会被后面的解压归为
                    # archive-corrupt，从而把一个**源端完好**的包记成坏包并跳过。
                    # 残包立刻删掉，下一轮 rsync 从零重拉（--inplace 续传的是同一
                    # 目标文件，保留残片只会让后续每次都在同一位置再次失败）。
                    if fetched_size and fetched_size != archive.size:
                        self._release_archive_path(local_archive)
                        raise TicketError(
                            ErrorCode.EXTRACT_FAILED,
                            "归档拉取不完整，请重试",
                            f"rsync 后本地 {fetched_size} 字节，远端声明 {archive.size} 字节 "
                            f"path={archive.path}",
                        )

                    job.phase = Phase.EXTRACTING
                    job.updated_at = _now()
                    self._persist(job)

                    self._ensure_extract_space(work_dir, local_archive)

                    # 每个包解到独立目录，再逐包合并。目录名带序号：同一工单目录里
                    # 的包名理论上唯一，但序号保证即使远端出现同名副本也不会串。
                    archive_extract = extract_root / f"{index:03d}-{Path(archive.name).stem}"
                    extracted_archive_names: list[str] = []
                    try:
                        stats = await extract(
                            ticket_id,
                            local_archive,
                            archive_extract,
                            self.cfg,
                            job.job_id,
                            on_progress=self._extract_writer(job, extracted_bytes, extracted_files),
                            on_archive=self._archive_writer(job, extracted_archive_names),
                        )
                    except TicketError as error:
                        # 只容忍"归档本身损坏且一条都没解出来"这一种。extractor 对
                        # 截断但仍解出内容的包已经内部降级（不抛），因此走到这里的
                        # archive-corrupt 一定是零输出；其余错误码（密码错、磁盘不足、
                        # 超配额）是环境问题，换个包也一样，必须照旧整单失败。
                        if error.code is not ErrorCode.ARCHIVE_CORRUPT:
                            raise
                        cleanup_workspace(archive_extract)
                        self._release_archive_path(local_archive)
                        corrupt_skipped.append(archive)
                        first_corrupt = first_corrupt or error
                        received_bytes += fetched_size or archive.size
                        job.received_bytes = received_bytes
                        job.updated_at = _now()
                        self._persist(job)
                        logger.warning(
                            "ticket=%s job=%s 归档损坏且无法解出任何内容，跳过该包继续合并其余归档 "
                            "path=%s 声明体积=%d detail=%s",
                            ticket_id,
                            job.job_id,
                            archive.path,
                            archive.size,
                            error.detail,
                        )
                        continue
                    self._accumulate_extract_stats(totals, stats)
                    classification = classify_extracted_tree(archive_extract, extracted_archive_names)
                    if (
                        job.classification_override
                        and classification.get("kind") == "vdi"
                        and classification.get("status") != "ready"
                    ):
                        try:
                            classification = classify_with_import_spec(
                                archive_extract, job.classification_override
                            )
                        except ValueError as exc:
                            raise TicketError(
                                ErrorCode.VDI_CLASSIFICATION_REQUIRED,
                                f"人工归类信息无法应用：{exc}",
                                f"archive={archive.path}",
                            ) from exc
                    job.classification = classification
                    if classification.get("kind") == "mixed":
                        raise TicketError(
                            ErrorCode.VDI_CLASSIFICATION_REQUIRED,
                            "归档同时包含 HCI 和 VDI 内容，无法自动分流",
                            f"archive={archive.path} reason={classification.get('reason', '')}",
                        )
                    if classification.get("kind") == "vdi":
                        if classification.get("status") != "ready":
                            raise TicketError(
                                ErrorCode.VDI_CLASSIFICATION_REQUIRED,
                                "归档内容无法自动归类，请确认 HCI/VDI 类型并补充组件、端类型或实例信息后重试",
                                f"archive={archive.path} reason={classification.get('reason', '')}",
                            )
                        receipt = publish_extracted_vdi(
                            self.cfg.root,
                            ticket_id,
                            archive_extract,
                            classification["mapping"],
                            source_name=archive.name,
                            batch_id=f"remote-{round(archive.mtime * 1_000_000)}-{archive.size}",
                            classification=classification,
                            min_free_bytes=self.cfg.min_free_bytes,
                        )
                        routed_processed.append(
                            {
                                "mtime": archive.mtime,
                                "size": archive.size,
                                "path": archive.path,
                                "kind": "vdi",
                                "status": "ready",
                                "batchId": receipt.get("batchId"),
                                "component": receipt.get("component"),
                            }
                        )
                        cleanup_workspace(archive_extract)
                        self._release_archive_path(local_archive)
                        received_bytes += fetched_size or archive.size
                        extracted_bytes += stats.bytes
                        extracted_files += stats.files
                        job.received_bytes = received_bytes
                        job.extracted_bytes = extracted_bytes
                        job.file_count = extracted_files
                        job.updated_at = _now()
                        self._persist(job)
                        logger.info(
                            "ticket=%s job=%s 归档识别为 VDI 并发布 batch=%s component=%s files=%d",
                            ticket_id,
                            job.job_id,
                            receipt.get("batchId"),
                            receipt.get("component"),
                            receipt.get("fileCount", 0),
                        )
                        continue
                    # 采集端不能占用同步器的批次快照目录，否则会覆盖其他归档的来源记录。
                    if (archive_extract / ".collection-batches").exists() or (
                        archive_extract / ticket_id / ".collection-batches"
                    ).exists():
                        raise TicketError(
                            ErrorCode.EXTRACT_FAILED,
                            "归档包含同步器保留目录，无法安全合并",
                            f"archive={archive.path}",
                        )
                    save_collection_batch(archive_extract, build_dir, archive, intents)
                    hci_processed = True

                    # 优先级：按 mtime（同 mtime 规范名优先）从旧到新处理，新包覆盖
                    # 旧包。若某个待合并包其实比已合并内容更旧（服务端人工恢复旧包
                    # 之类的乱序），只补缺失文件、不覆盖，保证"最新包赢"不被破坏。
                    overwrite = max_merged is None or is_newer_archive(archive, max_merged)
                    merge_stats = merge_into(archive_extract, build_dir, overwrite=overwrite)
                    if overwrite:
                        max_merged = archive
                    elif merge_stats.skipped_conflicts:
                        logger.warning(
                            "ticket=%s job=%s 归档优先级低于已合并内容，仅补充缺失文件 path=%s skipped=%d",
                            ticket_id,
                            job.job_id,
                            archive.path,
                            merge_stats.skipped_conflicts,
                        )
                    logger.info(
                        "ticket=%s job=%s 合并归档 path=%s 新增=%d 覆盖=%d 冲突跳过=%d",
                        ticket_id,
                        job.job_id,
                        archive.path,
                        merge_stats.added,
                        merge_stats.overwritten,
                        merge_stats.skipped_conflicts,
                    )

                    cleanup_workspace(archive_extract)
                    # 该包已完整进入 build 树，归档的续传价值消失；立刻删除腾出
                    # 空间，否则同时保留"归档 + 解压树 + 合并树"会放大峰值。
                    self._release_archive_path(local_archive)
                    processed.append(archive)
                    received_bytes += fetched_size or archive.size
                    extracted_bytes += stats.bytes
                    extracted_files += stats.files
                    job.received_bytes = received_bytes
                    job.extracted_bytes = extracted_bytes
                    job.file_count = extracted_files
                    job.updated_at = _now()
                    self._persist(job)

                # 一个包都没合并成功：保持原来的确定性失败语义，用首个坏包的
                # 原始错误（含 unzip 的 detail）收尾，不能发布一份空产物。
                if not processed and not routed_processed and corrupt_skipped:
                    assert first_corrupt is not None
                    raise first_corrupt

                # 产物统计以**合并后的最终树**为准：各包 stats 相加会把重复文件
                # 计算多次，bytes/files 会明显偏大。
                # Guest 批次与 HCI 发布共用工单锁，避免构建期间上传的新 Guest 被覆盖。
                has_hci_payload = payload_dir is not None or hci_processed
                if has_hci_payload:
                    with guest_lock(self.cfg.root, ticket_id):
                        overlay_guests(final_dir, build_dir, work_dir)
                        final_stats = tree_stats(build_dir, exclude_names={SYNC_META_NAME})
                        has_logs = has_usable_logs(build_dir)
                        final_dir.mkdir(parents=True, exist_ok=True)
                        replaced = publish(build_dir, hci_dir)
                else:
                    final_stats = tree_stats(hci_dir) if hci_dir.is_dir() else tree_stats(build_dir)
                    has_logs = hci_dir.is_dir() and has_usable_logs(hci_dir)
                    replaced = False
                if payload_dir == final_dir:
                    try:
                        remove_legacy_hci_entries(final_dir)
                    except OSError as error:
                        logger.warning("ticket=%s 历史平铺目录迁移后清理失败 error=%s", ticket_id, error)

                # HCI 新树已经落盘——从这一刻起「本次同步成功」是既成事实。
                # 后面的元数据、记账都只是辅助事实，任何一步失败都不能把它改判成
                # failed：用户看到 failed 会点重试，几十 GiB 的包就要再完整拉一遍。
                # 最终树统计为空但解压统计非空，只可能出现在测试桩/异常降级路径；
                # 此时保留逐包累计值，别让界面从"已解出 3 个文件"退回 0。
                job.extracted_bytes = final_stats.bytes if final_stats.files else extracted_bytes
                job.file_count = final_stats.files if final_stats.files else extracted_files
                job.current_archive = None
                job.phase = Phase.READY
                self._apply_extract_warnings(job, totals)
                # 跳过的坏包必须显式告知：用户看到"同步完成"会以为所有采集内容都在
                # 产物里，而这次的内容确实缺了一块。文案只陈述事实与后果，不给它
                # 编排"重采"之类的建议——源端是否可修复只有用户知道。
                if corrupt_skipped:
                    names = "、".join(item.name for item in corrupt_skipped[:3])
                    rest = f" 等 {len(corrupt_skipped)} 个" if len(corrupt_skipped) > 3 else ""
                    suffix = (
                        f"归档 {names}{rest} 已损坏、无法解压任何内容，已跳过；这些归档里的日志不在本次产物中"
                    )
                    job.message = f"{job.message}；{suffix}" if job.message else suffix

                # has_logs 是内容事实，仍写入 meta；但手动同步由用户判断内容价值，
                # 程序不再追加"可能仅含转储文件"的评价。
                if not has_logs and job.origin == ORIGIN_AUTO:
                    suffix = "产物中未发现日志清单（log_list.json / sp_*），可能仅含转储文件"
                    job.message = f"{job.message}；{suffix}" if job.message else suffix

                latest = archives[-1]
                # 坏包与转储包同为"已处理但内容不可用"：都必须记进 mergedArchives，
                # 否则下一轮巡检会重新拉取、重新撞同一个解压失败，永远循环。包的
                # 身份是 (mtime, size)，源端修好后会得到新 key，仍会被重新尝试。
                unusable = [*ignored, *corrupt_skipped]
                processed_keys = {archive_key(item) for item in processed}
                processed_keys.update(archive_key(item) for item in unusable)
                merged_records = build_merged_records(meta, processed, unusable)
                routed_records = build_routed_records(meta, routed_processed)

                baseline_records = build_baseline_records(
                    archives,
                    meta,
                    job.origin,
                    processed_keys,
                    has_final=has_final,
                )

                try:
                    # 把"合并了哪些包、哪些历史包没回填、最终尺寸"固化成显式事实：
                    # 下一次是否要再拉包由 mergedArchives 决定，而不是靠目录 mtime。
                    write_sync_meta(
                        final_dir,
                        completedAt=_now().timestamp(),
                        bytes=final_stats.bytes,
                        files=final_stats.files,
                        hasLogs=has_logs,
                        remoteMtime=latest.mtime,
                        remoteSize=latest.size,
                        mergedArchives=merged_records,
                        baselineArchives=baseline_records,
                        routedArchives=routed_records,
                        classificationRequired=None,
                    )
                    # 产物用量单独记账：容量判断只读这张表，不再遍历目录算体积。
                    try:
                        dir_mtime = final_dir.stat().st_mtime
                    except OSError:
                        dir_mtime = None
                    if has_hci_payload:
                        self._store.upsert_artifact(
                            ticket_id,
                            final_stats.bytes,
                            final_stats.files,
                            has_logs,
                            _now().timestamp(),
                            dir_mtime,
                        )
                except Exception as error:  # noqa: BLE001 - 收尾失败不能否定已落盘的产物
                    logger.exception("ticket=%s job=%s 产物已就绪但收尾失败 %s", ticket_id, job.job_id, error)
                    suffix = "产物已就绪，但同步元数据写入失败，请检查磁盘与目录权限"
                    job.message = f"{job.message}；{suffix}" if job.message else suffix

                job.updated_at = _now()
                self._persist(job)
                self._clear_retry(ticket_id)
                # 重新同步成功，墓碑必须抹掉：否则它下次被清理后会被当成"仍已同步过"
                # 而不再进入自动扫描，等于把用户显式要求的重拉结果又丢掉。
                self._store.clear_tombstone(ticket_id)
                self._tombstones.pop(ticket_id, None)
                logger.info(
                    "ticket=%s job=%s 完成 合并包数=%d 跳过坏包=%d 层数=%d 文件=%d 字节=%d 旧版本=%s",
                    ticket_id,
                    job.job_id,
                    len(processed),
                    len(corrupt_skipped),
                    totals.depth,
                    final_stats.files,
                    final_stats.bytes,
                    replaced or "无",
                )

        except JobConflict:
            # 不会发生在执行路径上，保留分支避免异常逃逸。
            raise
        except TicketError as error:
            job.phase = Phase.FAILED
            job.error_code = error.code
            job.message = error.message
            if error.code == ErrorCode.VDI_CLASSIFICATION_REQUIRED and job.classification:
                try:
                    final_dir.mkdir(parents=True, exist_ok=True)
                    write_sync_meta(
                        final_dir,
                        classificationRequired={
                            key: value
                            for key, value in job.classification.items()
                            if key not in {"mapping", "importSpec"}
                        },
                    )
                except OSError as meta_error:
                    logger.warning("ticket=%s 保存人工归类预览失败 error=%s", ticket_id, meta_error)
            job.updated_at = _now()
            self._persist(job)
            logger.error("ticket=%s job=%s 失败 %s detail=%s", ticket_id, job.job_id, error, error.detail)
            # 水位熔断必须进清理流水：它是"磁盘治理是否有效"的直接反证指标，
            # 只写 journal 的话，事后无法回答"这次失败到底是什么时候、盘还剩多少"。
            if error.code == ErrorCode.LOW_DISK:
                self._record_waterline(ticket_id, error.detail)
            self._note_failure(ticket_id, error.code)
            self._append_terminal_hint(job)
        except asyncio.CancelledError:
            job.phase = Phase.CANCELLED
            job.message = "已取消"
            job.updated_at = _now()
            self._persist(job)
            raise
        except Exception as error:  # noqa: BLE001 - 兜底保证任务不会卡在 running
            job.phase = Phase.FAILED
            job.error_code = ErrorCode.EXTRACT_FAILED
            job.message = "同步失败，请查看服务日志"
            job.updated_at = _now()
            self._persist(job)
            logger.exception("ticket=%s job=%s 未预期异常 %s", ticket_id, job.job_id, error)
            self._note_failure(ticket_id)
            self._append_terminal_hint(job)
        finally:
            # 成功时 build 已被 rename 走、归档与解压目录已在循环里释放；失败与
            # 取消时保留 archives/ 供 rsync 续传，清掉半套 build/extract。
            prepare_merge_workspace(work_dir)

    async def _filter_non_log_archives(
        self, job: Job, pending: list[RemoteArchive]
    ) -> tuple[list[RemoteArchive], list[RemoteArchive]]:
        """下载前逐包识别转储载荷，返回 (可合并包, 已判定转储包)。

        必须逐包探测：最新包是 vmcore 不代表更早的采集包里没有日志。探测本身
        只是优化，ssh 不可用、unzip 缺失等失败一律放行——绝不能因为"探测失败"
        把正常工单挡在门外。
        """
        kept: list[RemoteArchive] = []
        ignored: list[RemoteArchive] = []
        for archive in pending:
            try:
                entries = await list_remote_entries(
                    self.cfg,
                    job.ticket_id,
                    remote_path=archive.path,
                )
            except Exception as error:  # noqa: BLE001 - 探测失败必须降级放行
                logger.warning(
                    "ticket=%s job=%s 归档内容探测失败，按日志包继续 path=%s error=%s",
                    job.ticket_id,
                    job.job_id,
                    archive.path,
                    error,
                )
                kept.append(archive)
                continue
            if looks_like_non_log_bundle(entries):
                logger.warning(
                    "ticket=%s job=%s 跳过转储包 path=%s entries=%s",
                    job.ticket_id,
                    job.job_id,
                    archive.path,
                    entries[:5],
                )
                ignored.append(archive)
                continue
            kept.append(archive)
        return kept, ignored

    def _handle_all_non_log(
        self,
        job: Job,
        final_dir: Path,
        meta: dict[str, Any],
        archives: list[RemoteArchive],
        ignored: list[RemoteArchive],
    ) -> None:
        """本批待合并包全是转储时的收尾。

        - 本地已有产物：把它们记入 mergedArchives 后直接 ready，避免每轮巡检
          反复探测同一批转储；
        - 本地没有产物：沿用原来的确定性失败语义（NON_LOG_PAYLOAD 首轮即终态），
          不创建空目录冒充"已同步"。
        """
        job.current_archive = None
        job.updated_at = _now()
        if hci_payload_path(final_dir) is None:
            job.phase = Phase.FAILED
            job.error_code = ErrorCode.NON_LOG_PAYLOAD
            job.message = "该工单包不是日志包（仅含转储文件），已跳过"
            self._persist(job)
            self._note_failure(job.ticket_id, ErrorCode.NON_LOG_PAYLOAD)
            self._append_terminal_hint(job)
            return

        latest = archives[-1]
        processed_keys = {archive_key(item) for item in ignored}
        merged_records = build_merged_records(meta, [], ignored)
        baseline_records = build_baseline_records(
            archives,
            meta,
            job.origin,
            processed_keys,
            has_final=True,
        )
        try:
            write_sync_meta(
                final_dir,
                remoteMtime=latest.mtime,
                remoteSize=latest.size,
                mergedArchives=merged_records,
                baselineArchives=baseline_records,
            )
        except OSError as error:
            logger.warning("ticket=%s 写入转储包判定失败 error=%s", job.ticket_id, error)
        job.phase = Phase.READY
        job.message = "本次待合并归档均为转储包，已跳过"
        self._persist(job)
        self._clear_retry(job.ticket_id)
        self._store.clear_tombstone(job.ticket_id)
        self._tombstones.pop(job.ticket_id, None)
        logger.info(
            "ticket=%s job=%s 全部为转储包，不更新产物 skipped=%d",
            job.ticket_id,
            job.job_id,
            len(ignored),
        )

    def _complete_without_new_archives(
        self,
        job: Job,
        final_dir: Path,
        meta: dict[str, Any],
        archives: list[RemoteArchive],
    ) -> None:
        """没有待合并包时的快速收尾：不下载、不重建，只对齐一次版本标记。

        手动同步在"已是最新"时走这里；自动任务理论上不会走到（触发条件就是
        版本变化），但并发窗口下仍可能出现，不能把它当成错误。
        """
        latest = archives[-1]
        job.phase = Phase.READY
        job.current_archive = None
        job.message = "已是最新，无新增归档"
        job.extracted_bytes = int(meta.get("bytes") or 0)
        files = meta.get("files")
        job.file_count = int(files) if isinstance(files, int) and not isinstance(files, bool) else 0
        job.updated_at = _now()
        self._persist(job)
        # 版本标记写失败只影响下一轮是否重复入队，不影响产物本身。
        if meta.get("remoteMtime") != latest.mtime or meta.get("remoteSize") != latest.size:
            try:
                write_sync_meta(
                    final_dir,
                    remoteMtime=latest.mtime,
                    remoteSize=latest.size,
                )
            except OSError as error:
                logger.warning("ticket=%s 对齐远端版本失败 error=%s", job.ticket_id, error)
        self._clear_retry(job.ticket_id)
        self._store.clear_tombstone(job.ticket_id)
        self._tombstones.pop(job.ticket_id, None)
        logger.info(
            "ticket=%s job=%s 无需合并 已是最新 path=%s",
            job.ticket_id,
            job.job_id,
            latest.path,
        )

    @staticmethod
    def _accumulate_extract_stats(totals: ExtractStats, stats: ExtractStats) -> None:
        """把单包解压统计累加成整次任务的统计；depth 取最大值。"""
        totals.depth = max(totals.depth, stats.depth)
        for name in (
            "files",
            "bytes",
            "archives",
            "symlinks_removed",
            "placeholders_skipped",
            "permissions_fixed",
            "unreadable_archives",
            "depth_truncated",
            "truncated_archives",
        ):
            setattr(totals, name, getattr(totals, name) + getattr(stats, name))

    @staticmethod
    def _apply_extract_warnings(job: Job, stats: ExtractStats) -> None:
        """把"解不开/截断/深度上限"三类降级写进 job.message。

        多次采集合并后这些计数是**所有包之和**：任一包里有转储、有截断都必须
        让用户看见，不能被最后一包的成功覆盖掉。
        """
        if stats.unreadable_archives:
            suffix = f"{stats.unreadable_archives} 个归档工具无法解压，已保留原压缩文件"
            job.message = f"{job.message}；{suffix}" if job.message else suffix
        if stats.truncated_archives:
            suffix = f"{stats.truncated_archives} 个归档被截断，已保留可读部分"
            job.message = f"{job.message}；{suffix}" if job.message else suffix
        if stats.depth_truncated:
            suffix = f"{stats.depth_truncated} 个归档超出嵌套层数上限，未继续解压"
            job.message = f"{job.message}；{suffix}" if job.message else suffix

    def _record_waterline(self, ticket_id: str, detail: str) -> None:
        """把一次水位熔断写进清理流水，并累计指标。"""
        _MAINTENANCE_STATS["waterline_blocks"] += 1
        self._store.add_cleanup_event(
            CLEANUP_KIND_WATERLINE,
            _now().timestamp(),
            ticket_id=ticket_id,
            bytes_=0,
            free_bytes=free_bytes(self.cfg.root),
            detail=detail,
        )

    def _note_failure(self, ticket_id: str, code: ErrorCode | None = None) -> None:
        """登记一次失败并按阶梯推迟下一次自动重试。

        手动 POST /jobs 不受退避限制：用户显式点击代表新的判断，
        自动巡检则必须让路，否则坏包会把带宽和磁盘反复烧掉。

        两条终态路径：确定性失败（重试结果不会变）与重试次数用尽。终态只是
        "不再自动试"，不是"禁止同步"——用户仍可手动触发。

        已处于终态的工单不再被失败改写：用户手动"放弃自动重试"后，正在跑或
        排队中的那次任务若失败，不能把它拉回退避循环。
        """
        existing = self._retries.get(ticket_id)
        if existing is not None and existing.exhausted:
            logger.info(
                "ticket=%s 已处于终态（failures=%d），本次失败不改写退避状态",
                ticket_id,
                existing.failures,
            )
            return

        state = self._retries.setdefault(ticket_id, RetryState())
        # delay 必须先于 failures 自增取，否则第一次失败就会跳到第二档。
        delay = state.delay_for_next()
        state.failures += 1
        if code in TERMINAL_ERROR_CODES:
            # 重试次数直接推到上限，与"次数用尽"共用同一个终态判据。
            state.failures = MAX_RETRY_ATTEMPTS
            state.next_retry_at = None
            reason = f"确定性失败 code={code.value}，重试不会改变结果"
        elif state.failures >= MAX_RETRY_ATTEMPTS:
            state.next_retry_at = None
            reason = f"已达自动重试上限 {MAX_RETRY_ATTEMPTS} 次"
        else:
            state.next_retry_at = _now() + timedelta(seconds=delay)
            reason = f"间隔={delay}s 下次自动重试={state.next_retry_at.isoformat()}"
        # 落库：只存内存的话，重启就等于"重新给坏包一次全量拉取的机会"。
        self._store.save_retry(
            ticket_id,
            state.failures,
            state.next_retry_at.timestamp() if state.next_retry_at else None,
        )
        logger.warning(
            "ticket=%s 失败登记 第%d次 %s%s",
            ticket_id,
            state.failures,
            reason,
            "（自动重试已停止，可手动重试）" if state.exhausted else "",
        )

    def _clear_retry(self, ticket_id: str) -> None:
        """成功或无需再试时，同时清掉内存与库里的退避状态。"""
        self._retries.pop(ticket_id, None)
        self._store.clear_retry(ticket_id)

    def abandon_retry(self, ticket_id: str) -> RetryState:
        """把工单置为终态：放弃自动重试，保留产物与历史。

        必须**同时**改内存与 SQLite。只改库是无效的——内存才是运行态权威：
        2026-11-02 实测直接 `sqlite3 update retries set failures=6`，
        被运行中进程的下一次写入覆盖回 4，只能停服改库再启动。
        手动 POST /jobs 不受影响，成功同步后终态会自动清除。
        """
        state = self._retries.setdefault(ticket_id, RetryState())
        state.failures = max(state.failures, MAX_RETRY_ATTEMPTS)
        state.next_retry_at = None
        self._store.save_retry(ticket_id, state.failures, None)
        logger.warning("ticket=%s 手动放弃自动重试 failures=%d", ticket_id, state.failures)
        return state

    def resume_retry(self, ticket_id: str) -> None:
        """恢复自动重试：清掉终态与退避记录，下一轮巡检重新考虑它。

        只清退避，不碰墓碑：墓碑管的是"同步过又按保留期删掉"的工单，
        语义不同，混在一起会让已清理的工单被重新拉回来。
        """
        self._clear_retry(ticket_id)
        logger.info("ticket=%s 手动恢复自动重试", ticket_id)

    def _append_terminal_hint(self, job: Job) -> None:
        """把"已停止自动重试"写进 job.message。

        页面只渲染 message，退避详情在 /artifacts 的 retry 字段里；用户看到
        failed 但不知道后台已经放弃，就会一直等它自愈。手动重试永远可用，
        所以文案要给出这条路。
        """
        state = self._retries.get(job.ticket_id)
        if state is None or not state.exhausted:
            return
        if "已停止自动重试" in (job.message or ""):
            return
        job.message = f"{job.message or '同步失败'}（已停止自动重试，可手动重试）"
        self._persist(job)

    def _release_archive(self, work_dir: Path, archive_name: str) -> None:
        """释放 work_dir 里的顶层归档（兼容旧单包调用）。"""
        self._release_archive_path(work_dir / archive_name)

    def _release_archive_path(self, target: Path) -> None:
        """释放一个已下载归档。

        时机是"该包解压+合并全部成功之后"：
        - 早于解压完成就会毁掉续传能力（旧实现在开始解压时就 unlink，导致
          extract 阶段失败后 work_dir 全空，下轮重试只能全量重下）；
        - 晚于发布会跟着 rename 进产物目录，污染用户可见的目录结构。
        """
        try:
            size = target.stat().st_size
            target.unlink()
        except FileNotFoundError:
            return
        except OSError as exc:
            # 删不掉只影响磁盘占用，不影响正确性，不能因此让同步失败。
            logger.warning("释放归档失败 path=%s error=%s", target, exc)
            return
        logger.info("已释放归档 path=%s bytes=%d", target, size)

    def _ensure_extract_space(self, work_dir: Path, archive: Path) -> None:
        """解压前确认余量至少能放下这份归档的展开起点，否则立刻以 no-space 失败。

        这里**不能删归档**：解压要读的正是它，删掉只会把"磁盘不足"变成一条
        莫名其妙的解压失败，还白白丢掉已下载的几十 GiB（下次只能全量重拉）。
        原实现（#1413）在解压前按余量删除归档，属自毁式"腾空间"，本次一并纠正：
        余量真的不够时应当明确报错，由运维清盘后重试——归档仍在，可续传。
        """
        try:
            size = archive.stat().st_size
            free = shutil.disk_usage(work_dir).free
        except OSError:
            return
        if free >= size:
            return
        raise TicketError(
            ErrorCode.NO_SPACE,
            "服务器磁盘空间不足",
            f"free={free} archive={size} path={archive}",
        )

    def _progress_writer(self, job: Job, offset: int = 0):
        """fetch 进度回调。多包场景下 received 从 0 重新计数，必须加已传偏移。"""

        def callback(received: int, total: int) -> None:
            job.received_bytes = offset + received
            # 多包时 total_bytes 已在任务开始时按远端清单求和，不能被单个包的
            # rsync 估算值覆盖；只有完全未知时才用 rsync 的估算兜底。
            if job.total_bytes <= 0 and total > 0:
                job.total_bytes = offset + total
            job.updated_at = _now()

        return callback

    def _extract_writer(self, job: Job, base_bytes: int = 0, base_files: int = 0):
        def callback(stats: ExtractStats) -> None:
            job.extracted_bytes = base_bytes + stats.bytes
            job.file_count = base_files + stats.files
            job.updated_at = _now()

        return callback

    def _archive_writer(self, job: Job, archive_names: list[str] | None = None):
        def callback(name: str) -> None:
            job.current_archive = name
            if archive_names is not None:
                archive_names.append(name)
            job.updated_at = _now()

        return callback


class JobCreatePayload(BaseModel):
    """创建任务请求。字段名与设计文档 7.1 对齐。"""

    model_config = ConfigDict(populate_by_name=True)

    # 不设长度约束：过短或超长同样由 validate_ticket_id 统一判为 400
    # invalid-ticket-id，避免一部分非法输入走 FastAPI 的 422，前端要多判一种。
    ticket_id: str = Field(alias="ticketId")
    classification: dict[str, Any] | None = None


class AnalysisLeasePayload(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    lease_id: str = Field(alias="leaseId", min_length=1, max_length=128)
    ttl_seconds: int = Field(alias="ttlSeconds", ge=60, le=7200)


@asynccontextmanager
async def lifespan(app: FastAPI):
    _configure_logging()
    cfg = Config.from_env()
    _prepare_dirs(cfg)
    registry = JobRegistry(cfg)

    app.state.cfg = cfg
    app.state.registry = registry
    maintenance_task = asyncio.create_task(
        _maintenance_loop(cfg, registry),
        name="ticket-sync:maintenance",
    )

    logger.info(
        "服务启动 version=%s root=%s concurrency=%d listen=%s:%d",
        VERSION,
        cfg.root,
        cfg.concurrency,
        cfg.listen_host,
        cfg.listen_port,
    )

    yield

    pending = [
        job.task for job in list(registry.jobs.values()) if job.task is not None and not job.task.done()
    ]
    maintenance_task.cancel()
    pending.append(maintenance_task)
    for task in pending:
        task.cancel()
    if pending:
        # 必须等取消真正落地：kill 子进程是在 CancelledError 处理里完成的，
        # 不等就直接关事件循环，会留下仍在写盘的 rsync/unzip 孤儿进程。
        await asyncio.wait(pending, timeout=10)
    # 先让被取消的任务把失败/取消状态写进库，再关连接；顺序反了会丢最后一条状态。
    registry.close()
    logger.info("服务退出 已终止任务数=%d", len(pending))


def _deep_scan_due(registry: JobRegistry, now_monotonic: float) -> bool:
    """宽窗口补扫是否到点。

    `last_deep_scan_at` 的哨兵是 `0.0`（从未补扫），**不能**直接参与减法：
    `time.monotonic()` 的起点是开机时刻，刚启动的机器上它只有几十秒，
    `now - 0 < 300` 会把"从未扫过"误判成"刚扫过"，导致重启后前 5 分钟内
    失败任务的补扫全部被跳过（2026-12-02 接入 CI 时，全新 runner 上
    monotonic 只有几秒，这条判断当场被测试抓住——生产上重启后同样会
    漏掉第一轮补扫）。
    """
    last = registry.last_deep_scan_at
    if last <= 0.0:
        return True
    return now_monotonic - last >= DEEP_SCAN_MIN_INTERVAL_SECONDS


async def _auto_discover(cfg: Config, registry: JobRegistry, now: datetime) -> int:
    """自动发现候选：当天新归档 + 有失败记录的旧归档，并做单轮限流。

    为什么不能按「最近 N 天」一刀切：2026-11-01 把窗口放到 7 天后，第一轮就把
    95 个归档里 57 个**从未同步过**的历史工单全部入队，一次吃掉 766 GiB。
    历史存量不是"漏同步"——客户从来没要求同步它们。

    真正要解决的是"昨天失败的任务今天还能重试"，所以第二路只认 `retries`
    里有失败记录的工单：那才是"同步意图"的证据。
    """
    candidates: dict[str, RemoteArchive] = {
        archive.ticket_id: archive for archive in await list_recent_archives(cfg, 1, now)
    }

    retry_ids = registry.retry_ticket_ids()
    if retry_ids and cfg.auto_scan_days > 1:
        # 宽窗口补扫按分钟级节流：巡检本身 30 秒一轮，若每轮都走 7 天窗口，
        # 就变成每 31 秒 ssh 遍历一遍近百个归档（远端 /sf/log 有 1060 个目录），
        # 而限流只挡住入队、挡不住这趟遍历。补扫的语义是"给失败任务第二次机会"，
        # 5 分钟粒度完全够用。
        since_last = time.monotonic() - registry.last_deep_scan_at
        if not _deep_scan_due(registry, time.monotonic()):
            logger.info(
                "宽窗口补扫未到间隔，本轮跳过 待重试=%d 距上次=%.0fs",
                len(retry_ids),
                since_last,
            )
        else:
            registry.last_deep_scan_at = time.monotonic()
            looked_back = await list_recent_archives(cfg, cfg.auto_scan_days, now)
            for archive in looked_back:
                if archive.ticket_id in retry_ids:
                    candidates.setdefault(archive.ticket_id, archive)
            logger.info(
                "失败任务补扫 窗口=%d天 待重试=%d 候选合计=%d",
                cfg.auto_scan_days,
                len(retry_ids),
                len(candidates),
            )

    created = 0
    for archive in candidates.values():
        if created >= MAX_AUTO_JOBS_PER_SCAN:
            # 判据再出错，最多也只放大成这么多任务。
            logger.warning(
                "单轮自动入队已达上限 %d，本轮剩余 %d 个顺延到下一轮",
                MAX_AUTO_JOBS_PER_SCAN,
                len(candidates) - created,
            )
            break
        try:
            if await registry.create_auto(archive) is not None:
                created += 1
        except JobConflict:
            # 手动按钮刚好先入队时，自动扫描只需跳过本轮。
            continue
    return created


async def _maintenance_loop(cfg: Config, registry: JobRegistry) -> None:
    """每 30 秒执行一轮清理，同时扫描远端归档。

    清理频率是这个函数的**核心语义**，不是实现细节。旧实现用
    `if last_cleanup_date != now.date()` 把清理绑在"跨天"上，结果一天只有
    00:06 那一次淘汰：白天涌入的几百 GiB 无人管，直到把与 k3s 共享的磁盘
    写满、kubelet 把整栈（含可观测栈自己）驱逐——2026-11-12 16:18 那次。
    "半分钟级别的清理"不是更勤快，而是**唯一能让淘汰赶在写满之前发生**的频率。
    """
    # 首次等待一个周期，避免服务刚启动时与网络/挂载初始化同时争抢资源。
    await asyncio.sleep(max(1, cfg.auto_sync_interval_seconds))
    last_full_reconcile = 0.0
    last_housekeeping = 0.0
    while True:
        try:
            now = _now()
            report = await registry.run_cleanup(now)

            # 体积重算是唯一的重活（冷缓存下数分钟），单独降频。
            # 它的准确性由每轮的幽灵行对账兜住，不需要每 30 秒跑一次。
            if time.monotonic() - last_full_reconcile >= FULL_RECONCILE_INTERVAL_SECONDS:
                added, updated, removed_rows = await registry.full_reconcile()
                last_full_reconcile = time.monotonic()
                if added or updated or removed_rows:
                    logger.info("产物对账完成 新增=%d 更新=%d 清理=%d", added, updated, removed_rows)

            # 墓碑与清理流水的回收按小时做，属于记账清理，与磁盘压力无关。
            if time.monotonic() - last_housekeeping >= 3600:
                tombstones = await asyncio.to_thread(registry.prune_tombstones, now)
                events = await asyncio.to_thread(
                    registry.prune_cleanup_events,
                    now.timestamp() - CLEANUP_EVENT_RETENTION_DAYS * 86400,
                )
                last_housekeeping = time.monotonic()
                if tombstones or events:
                    logger.info("记账回收完成 墓碑=%d 清理流水=%d", tombstones, events)

            # 每轮都留痕（info 级），这样"清理到底有没有在跑"不需要靠猜：
            # 现场只需要 grep 一个关键词就能回答。
            logger.info(
                "清理轮次完成 保留期删除=%d 释放=%.1fGiB 容量删除=%d 释放=%.1fGiB "
                "幽灵行=%d(%.1fGiB) 陈旧临时=%d 回收站=%d "
                "余量=%.1fGiB 软阈值=%.1fGiB 硬阈值=%.1fGiB 触发=%s elapsed_ms=%.0f",
                report.retention_removed,
                report.retention_freed / 1024**3,
                report.capacity_removed,
                report.capacity_freed / 1024**3,
                report.orphan_rows,
                report.orphan_bytes / 1024**3,
                report.stale_tmp_removed,
                report.trash_purged,
                report.free_after / 1024**3,
                cfg.evict_free_bytes / 1024**3,
                cfg.min_free_bytes / 1024**3,
                "是" if report.touched else "否",
                report.elapsed_ms,
            )
            if report.below_waterline_after:
                logger.error(
                    "磁盘余量已低于硬阈值 free=%.1fGiB 硬阈值=%.1fGiB：新任务将被拒绝，"
                    "需立即介入（删除非本服务的大文件或扩容）",
                    report.free_after / 1024**3,
                    cfg.min_free_bytes / 1024**3,
                )
            elif report.below_evict_after:
                logger.warning(
                    "磁盘余量低于软阈值 free=%.1fGiB 软阈值=%.1fGiB：已无可淘汰产物",
                    report.free_after / 1024**3,
                    cfg.evict_free_bytes / 1024**3,
                )
            if report.over_limit_after:
                logger.error(
                    "产物总量仍超上限 total=%.1fGiB 上限=%.1fGiB",
                    registry.store.artifact_total() / 1024**3,
                    cfg.max_total_bytes / 1024**3,
                )

            # 维护耗时必须可观测：它曾经在冷缓存下达到 3.5 分钟并阻塞事件循环。
            _MAINTENANCE_STATS["last_run_timestamp"] = now.timestamp()
            _MAINTENANCE_STATS["last_duration_seconds"] = report.elapsed_ms / 1000
            _MAINTENANCE_STATS["last_free_bytes"] = report.free_after
            _MAINTENANCE_STATS["expired_removed"] += report.retention_removed
            _MAINTENANCE_STATS["capacity_removed_total"] += report.capacity_removed
            _MAINTENANCE_STATS["capacity_freed_bytes"] += report.capacity_freed
            _MAINTENANCE_STATS["orphan_rows_removed"] += report.orphan_rows

            if cfg.auto_sync_enabled:
                await _auto_discover(cfg, registry, now)
        except asyncio.CancelledError:
            raise
        except TicketError as error:
            logger.error("自动维护失败 code=%s message=%s detail=%s", error.code, error.message, error.detail)
        except Exception as error:  # noqa: BLE001 - 后台循环不能因一次扫描异常退出
            logger.exception("自动维护出现未预期异常 error=%s", error)

        await asyncio.sleep(max(1, cfg.auto_sync_interval_seconds))


app = FastAPI(title="HCI 工单日志同步", version=VERSION, lifespan=lifespan)


@app.middleware("http")
async def request_trace(request: Request, call_next):
    """为每个请求生成调用链 ID，便于把一次点击串成完整路径。"""
    request_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex[:12]
    request.state.request_id = request_id
    started = time.monotonic()

    response = await call_next(request)

    elapsed_ms = (time.monotonic() - started) * 1000
    response.headers["X-Request-ID"] = request_id
    # 探活每 10 秒一次，记日志只会淹没真正的用户请求。
    if request.url.path != "/health":
        logger.info(
            "request_id=%s method=%s path=%s status=%d elapsed_ms=%.0f",
            request_id,
            request.method,
            request.url.path,
            response.status_code,
            elapsed_ms,
        )
    return response


@app.exception_handler(TicketError)
async def handle_ticket_error(_request: Request, exc: TicketError) -> JSONResponse:
    return JSONResponse(
        status_code=400,
        content={"error": exc.code.value, "message": exc.message},
    )


@app.post("/jobs", status_code=202)
async def create_job(payload: JobCreatePayload, request: Request):
    registry: JobRegistry = request.app.state.registry
    ticket_id = validate_ticket_id(payload.ticket_id)

    try:
        job = await registry.create(
            ticket_id,
            request.state.request_id,
            classification_override=payload.classification,
        )
    except JobConflict:
        return JSONResponse(
            status_code=409,
            content={"error": "job-running", "message": "该工单正在同步中，请等待完成"},
        )
    except ServicePaused:
        return JSONResponse(
            status_code=503,
            content={"error": "service-paused", "message": "服务正在升级维护，请稍后再试"},
        )

    return {
        "ticketId": job.ticket_id,
        "phase": job.phase.value,
        "acceptedAt": job.accepted_at.isoformat(),
    }


@app.get("/jobs/{ticket_id}")
async def get_job(ticket_id: str, request: Request):
    registry: JobRegistry = request.app.state.registry
    job = registry.get(ticket_id)
    if job is None:
        return JSONResponse(
            status_code=404,
            content={"error": "not-found", "message": "没有该工单的同步任务"},
        )
    payload = job.to_payload()
    if not payload.get("classification"):
        cfg: Config = request.app.state.cfg
        classification = read_sync_meta(cfg.root / ticket_id).get("classificationRequired")
        if classification:
            payload["classification"] = classification
    return payload


@app.get("/artifacts")
async def list_artifacts(request: Request) -> dict[str, Any]:
    """返回已同步目录、进行中的任务与已清理的工单。

    `root` 一并回传：界面上的"目录：/xxx/<工单号>"必须与服务端真实根目录一致。
    前端曾把路径硬编码成 `/data/tickets`，而实际是 `/sf/tickets`——把错误路径
    摆在界面上会直接引导用户去删错地方。
    """
    registry: JobRegistry = request.app.state.registry
    cfg: Config = request.app.state.cfg
    artifacts, materials = await asyncio.gather(
        registry.list_artifacts(), asyncio.to_thread(list_materials, cfg.root)
    )
    return {"items": artifacts, "materials": materials, "root": str(cfg.root)}


@app.get("/materials")
async def get_materials(request: Request) -> dict[str, Any]:
    cfg: Config = request.app.state.cfg
    return {"items": await asyncio.to_thread(list_materials, cfg.root), "root": str(cfg.root)}


def _cleanup_vdi_previews(directory: Path) -> None:
    for stale in directory.glob("Q*.preview"):
        if stale.is_file() and time.time() - stale.stat().st_mtime > 3600:
            stale.unlink(missing_ok=True)
    cleanup_sessions(directory / "sessions")


class VdiUploadSessionCreate(BaseModel):
    ticket_id: str
    filename: str
    size: int
    fingerprint: str
    preview: bool = False
    component: str | None = None
    os: str | None = None
    import_spec: dict[str, Any] | None = None


@app.post("/vdi-upload-sessions")
async def create_vdi_upload_session(payload: VdiUploadSessionCreate, request: Request):
    cfg: Config = request.app.state.cfg
    try:
        return await asyncio.to_thread(
            begin_session,
            cfg.tmp_dir() / ".vdi-upload" / "sessions",
            payload.ticket_id,
            payload.filename,
            payload.size,
            payload.fingerprint,
            payload.preview,
            payload.component,
            payload.os,
            cfg.max_archive_bytes,
            payload.import_spec,
        )
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"error": "vdi-upload-invalid", "message": str(exc)})


@app.put("/vdi-upload-sessions/{session_id}/chunks/{index}")
async def put_vdi_upload_chunk(session_id: str, index: int, request: Request):
    cfg: Config = request.app.state.cfg
    parts = []
    received = 0
    async for part in request.stream():
        received += len(part)
        if received > 8 * 1024 * 1024:
            return JSONResponse(status_code=413, content={"error": "too-large", "message": "分片超过上限"})
        parts.append(part)
    data = b"".join(parts)
    try:
        return await asyncio.to_thread(
            write_chunk,
            cfg.tmp_dir() / ".vdi-upload" / "sessions",
            session_id,
            index,
            data,
            request.headers.get("x-chunk-sha256", ""),
            cfg.min_free_bytes,
        )
    except ValueError as exc:
        return JSONResponse(status_code=400, content={"error": "vdi-upload-invalid", "message": str(exc)})
    except OSError as exc:
        logger.warning("VDI 分片写入失败 session=%s error=%s", session_id, exc)
        return JSONResponse(
            status_code=507, content={"error": "no-space", "message": "VDI 上传失败，磁盘空间不足"}
        )


@app.post("/vdi-upload-sessions/{session_id}/complete")
async def complete_vdi_upload_session(session_id: str, request: Request):
    cfg: Config = request.app.state.cfg

    def publish(source: Path, session: dict) -> dict:
        ticket_id = session["ticketId"]
        if session["preview"]:
            entries = _archive_entries(source, None)
            expanded = sum(
                int(getattr(member, "file_size", getattr(member, "size", 0))) for _, member in entries
            )
            if len(entries) > 200_000 or expanded > 400 * 1024**3:
                raise ValueError("VDI 批次超过文件或字节上限")
            spec = {"component": session["identity"][5], "os": session["identity"][6]}
            result = plan_import(
                [name for name, _ in entries],
                spec,
                allow_missing=True,
                preserve_source_root=True,
            )
            content_ip = detect_ip_candidates_from_path(source, entries)
            filename_ip = detect_ip_from_filename(session["filename"], spec)
            result.update(filename_ip if filename_ip["suggestedIp"] else content_ip)
            staged = cfg.tmp_dir() / ".vdi-upload" / f"{ticket_id}-{session_id}.preview"
            if not staged.exists():
                os.link(source, staged)
            return {
                "preview": {key: value for key, value in result.items() if key != "mapping"},
                "previewToken": session_id,
            }
        batch_id = f"resumable-{session_id}"
        manifest = cfg.root / ticket_id / "vdi" / ".vdi-batches.json"
        if manifest.is_file():
            for existing in json.loads(manifest.read_text(encoding="utf-8")):
                if existing.get("batchId") == batch_id:
                    return {"ticketId": ticket_id, "vdi": existing}
        receipt = upload_archive(
            cfg.root,
            ticket_id,
            source,
            source_name=session["filename"],
            batch_id=batch_id,
            max_archive_bytes=cfg.max_archive_bytes,
            min_free_bytes=cfg.min_free_bytes,
            import_spec=session.get("importSpec"),
        )
        return {"ticketId": ticket_id, "vdi": receipt}

    try:
        return await asyncio.to_thread(
            finish_session,
            cfg.tmp_dir() / ".vdi-upload" / "sessions",
            session_id,
            publish,
        )
    except (ValueError, BadZipFile, RuntimeError) as exc:
        return JSONResponse(status_code=400, content={"error": "vdi-upload-invalid", "message": str(exc)})
    except OSError as exc:
        logger.warning("VDI 分片完成失败 session=%s error=%s", session_id, exc)
        return JSONResponse(
            status_code=507, content={"error": "no-space", "message": "VDI 上传失败，磁盘空间不足"}
        )


@app.post("/vdi-upload", status_code=201)
async def upload_vdi_archive(
    ticket_id: str,
    request: Request,
    filename: str | None = None,
    import_spec: str | None = None,
    preview: bool = False,
):
    """流式接收 VDI 压缩包并原子发布到 ``工单/vdi/``。"""
    cfg: Config = request.app.state.cfg
    ticket_id = validate_ticket_id(ticket_id)
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            if int(content_length) > cfg.max_archive_bytes:
                raise TicketError(ErrorCode.TOO_LARGE, "VDI 压缩包超过服务上限")
        except ValueError as exc:
            raise TicketError(ErrorCode.EXTRACT_FAILED, "上传请求大小无效") from exc

    upload_root = cfg.tmp_dir() / ".vdi-upload"
    upload_root.mkdir(parents=True, exist_ok=True)
    await asyncio.to_thread(_cleanup_vdi_previews, upload_root)
    temporary = upload_root / f"{ticket_id}-{uuid.uuid4().hex}.archive"
    received = 0
    retain_temporary = False
    try:
        with temporary.open("wb") as target:
            async for chunk in request.stream():
                if not chunk:
                    continue
                received += len(chunk)
                if received > cfg.max_archive_bytes:
                    raise TicketError(ErrorCode.TOO_LARGE, "VDI 压缩包超过服务上限")
                await asyncio.to_thread(target.write, chunk)
        if received == 0:
            raise TicketError(ErrorCode.ARCHIVE_CORRUPT, "VDI 压缩包为空")
        try:
            spec = json.loads(import_spec) if import_spec else None
            if import_spec and not isinstance(spec, dict):
                raise ValueError("原始日志包参数格式错误")
            if preview:
                if not isinstance(spec, dict):
                    raise ValueError("请选择原始日志包的组件和端类型")
                entries = await asyncio.to_thread(_archive_entries, temporary, None)
                expanded_bytes = sum(
                    int(getattr(member, "file_size", getattr(member, "size", 0))) for _, member in entries
                )
                if len(entries) > 200_000 or expanded_bytes > 400 * 1024**3:
                    raise ValueError("VDI 批次超过文件或字节上限")
                result = plan_import(
                    [name for name, _ in entries],
                    spec,
                    allow_missing=True,
                    preserve_source_root=True,
                )
                content_ip = await asyncio.to_thread(detect_ip_candidates_from_path, temporary, entries)
                filename_ip = detect_ip_from_filename(filename or "", spec)
                result.update(filename_ip if filename_ip["suggestedIp"] else content_ip)
                staged = temporary.with_suffix(".preview")
                temporary.rename(staged)
                retain_temporary = True
                return {
                    "preview": {key: value for key, value in result.items() if key != "mapping"},
                    "previewToken": temporary.stem.removeprefix(f"{ticket_id}-"),
                }
            receipt = await asyncio.to_thread(
                upload_archive,
                cfg.root,
                ticket_id,
                temporary,
                source_name=filename,
                max_archive_bytes=cfg.max_archive_bytes,
                min_free_bytes=cfg.min_free_bytes,
                import_spec=spec,
            )
        except (ValueError, BadZipFile, RuntimeError) as exc:
            return JSONResponse(status_code=400, content={"error": "vdi-upload-invalid", "message": str(exc)})
        except OSError as exc:
            logger.warning("VDI 上传写入失败 ticket=%s error=%s", ticket_id, exc)
            return JSONResponse(
                status_code=507,
                content={"error": "no-space", "message": "VDI 上传失败，磁盘空间不足"},
            )
        return {"ticketId": ticket_id, "vdi": receipt}
    finally:
        if not retain_temporary:
            temporary.unlink(missing_ok=True)


class VdiImportCommit(BaseModel):
    ticket_id: str
    preview_token: str
    filename: str | None = None
    import_spec: dict[str, Any]


@app.post("/vdi-import-commit", status_code=201)
async def commit_vdi_import(payload: VdiImportCommit, request: Request):
    cfg: Config = request.app.state.cfg
    ticket_id = validate_ticket_id(payload.ticket_id)
    token = payload.preview_token
    if len(token) != 32 or any(char not in "0123456789abcdef" for char in token):
        return JSONResponse(
            status_code=400, content={"error": "vdi-upload-invalid", "message": "预览凭证无效"}
        )
    source = cfg.tmp_dir() / ".vdi-upload" / f"{ticket_id}-{token}.preview"
    if not source.is_file() or source.is_symlink() or time.time() - source.stat().st_mtime > 3600:
        return JSONResponse(
            status_code=400, content={"error": "vdi-upload-invalid", "message": "预览已过期，请重新上传"}
        )
    processing = source.with_suffix(".processing")
    committed = False
    claimed = False
    try:
        source.rename(processing)
        claimed = True
        receipt = await asyncio.to_thread(
            upload_archive,
            cfg.root,
            ticket_id,
            processing,
            source_name=payload.filename,
            max_archive_bytes=cfg.max_archive_bytes,
            min_free_bytes=cfg.min_free_bytes,
            import_spec=payload.import_spec,
        )
        committed = True
        return {"ticketId": ticket_id, "vdi": receipt}
    except (ValueError, BadZipFile, RuntimeError) as exc:
        return JSONResponse(status_code=400, content={"error": "vdi-upload-invalid", "message": str(exc)})
    except FileNotFoundError:
        return JSONResponse(
            status_code=400, content={"error": "vdi-upload-invalid", "message": "预览正在提交或已过期"}
        )
    except OSError as exc:
        logger.warning("VDI 导入提交失败 ticket=%s error=%s", ticket_id, exc)
        return JSONResponse(
            status_code=507, content={"error": "no-space", "message": "VDI 上传失败，磁盘空间不足"}
        )
    finally:
        if claimed and processing.exists():
            if committed:
                processing.unlink()
            else:
                processing.rename(source)


@app.post("/hci-guest-upload", status_code=201)
async def upload_hci_guest(ticket_id: str, request: Request, filename: str = "guest.zip"):
    """接收含多个虚机目录的 Guest 包，保留来源以供 HCI 重同步叠加。"""
    cfg: Config = request.app.state.cfg
    ticket_id = validate_ticket_id(ticket_id)
    upload_root = cfg.tmp_dir() / ".hci-guest-staging"
    upload_root.mkdir(parents=True, exist_ok=True)
    temporary = upload_root / f"{ticket_id}-{uuid.uuid4().hex}.archive"
    received = 0
    try:
        with temporary.open("wb") as writer:
            async for chunk in request.stream():
                received += len(chunk)
                if received > cfg.max_archive_bytes:
                    raise TicketError(ErrorCode.TOO_LARGE, "Guest 压缩包超过服务上限")
                writer.write(chunk)
        try:
            receipt = await asyncio.to_thread(
                upload_guest_archive,
                cfg.root,
                ticket_id,
                temporary,
                source_name=filename,
                max_archive_bytes=cfg.max_archive_bytes,
                min_free_bytes=cfg.min_free_bytes,
            )
        except ValueError as exc:
            return JSONResponse(
                status_code=400,
                content={"error": "guest-upload-invalid", "message": str(exc)},
            )
        except OSError as exc:
            logger.warning("Guest 上传失败 ticket=%s error=%s", ticket_id, exc)
            return JSONResponse(
                status_code=507,
                content={"error": "no-space", "message": "Guest 上传写入失败"},
            )
        return {"ticketId": ticket_id, "guest": receipt}
    finally:
        temporary.unlink(missing_ok=True)


@app.get("/materials/{ticket_id}")
async def get_ticket_materials(ticket_id: str, request: Request):
    cfg: Config = request.app.state.cfg
    ticket = cfg.root / validate_ticket_id(ticket_id)
    if not ticket.is_dir() or ticket.is_symlink():
        return JSONResponse(status_code=404, content={"error": "not-found", "message": "工单目录不存在"})
    return await asyncio.to_thread(ticket_materials, ticket)


@app.put("/materials/{ticket_id}/analysis-lease")
async def renew_analysis_lease(ticket_id: str, payload: AnalysisLeasePayload, request: Request):
    cfg: Config = request.app.state.cfg
    if not cfg.lease_token:
        return JSONResponse(status_code=503, content={"error": "lease-disabled"})
    supplied = request.headers.get("x-ticket-lease-token", "")
    if not hmac.compare_digest(supplied, cfg.lease_token):
        return JSONResponse(status_code=403, content={"error": "forbidden"})
    validate_ticket_id(ticket_id)
    expires_at = _now().timestamp() + payload.ttl_seconds
    registry: JobRegistry = request.app.state.registry
    available = await asyncio.to_thread(
        registry.renew_analysis_lease,
        ticket_id,
        payload.lease_id,
        expires_at,
        request.headers.get("traceparent", request.state.request_id),
    )
    if not available:
        return JSONResponse(status_code=404, content={"error": "not-found"})
    logger.info(
        "request_id=%s ticket=%s 调查租约续期 ttl_seconds=%d",
        request.state.request_id,
        ticket_id,
        payload.ttl_seconds,
    )
    return {"ticketId": ticket_id, "expiresAt": datetime.fromtimestamp(expires_at, TZ).isoformat()}


@app.delete("/artifacts/{ticket_id}", status_code=204)
async def delete_local_artifact(ticket_id: str, request: Request):
    """删除某工单的本地同步解压副本，并禁止自动巡检再次拉回。

    只删平台本地副本，不碰日志源服务器上的原件。墓碑约束自动扫描；
    用户随后点一次「手动同步」会在任务成功时清掉墓碑，恢复正常自动同步。
    """
    registry: JobRegistry = request.app.state.registry
    ticket_id = validate_ticket_id(ticket_id)
    removed = await registry.delete_local_artifact(ticket_id, request.state.request_id)
    if not removed:
        return JSONResponse(
            status_code=404,
            content={"error": "not-found", "message": "该工单没有本地同步副本"},
        )
    return Response(status_code=204)


@app.get("/cleanup-events")
async def list_cleanup_events(request: Request, limit: int = 100) -> dict[str, Any]:
    """返回最近的清理动作流水（保留期删除、水位淘汰、幽灵行对账、熔断拒绝）。

    存在意义：清理是唯一会无声删除用户数据的路径。用户问"我的日志去哪了"时，
    这里必须能给出"什么时候、被哪条规则、删了多少、当时盘还剩多少"。
    """
    registry: JobRegistry = request.app.state.registry
    cfg: Config = request.app.state.cfg
    capped = max(1, min(limit, 500))
    events = await asyncio.to_thread(registry.store.list_cleanup_events, capped)
    # 时间戳在服务端转成带偏移的本地时间，前端不做时区推断。
    # 字段名必须统一成 camelCase：store 返回的是 SQLite 行（snake_case），
    # 直接透出会让前端读不到 ticketId / freeBytes——界面上"工单"和"当时余量"
    # 两列变成空白，恰好把"谁被删了"这个最关键的信息藏起来。本服务所有对外
    # 端点（Job.to_payload、/artifacts 等）都是 camelCase，这里必须一致。
    for event in events:
        occurred = event.pop("occurred_at", None)
        if isinstance(occurred, int | float):
            event["occurredAt"] = datetime.fromtimestamp(float(occurred), TZ).isoformat()
        else:
            event["occurredAt"] = None
        event["ticketId"] = event.pop("ticket_id", None)
        event["freeBytes"] = event.pop("free_bytes", None)
    summary = await asyncio.to_thread(registry.store.cleanup_totals, _now().timestamp() - 86400)
    return {
        "items": events,
        "last24h": summary,
        "thresholds": {
            "evictFreeBytes": cfg.evict_free_bytes,
            "minFreeBytes": cfg.min_free_bytes,
            "retentionDays": cfg.retention_days,
            "minKeepDays": cfg.min_keep_days,
            "maxTotalBytes": cfg.max_total_bytes,
        },
    }


@app.delete("/jobs/{ticket_id}", status_code=204)
async def cancel_job(ticket_id: str, request: Request):
    registry: JobRegistry = request.app.state.registry
    found = await registry.cancel(ticket_id)
    if not found:
        return JSONResponse(
            status_code=404,
            content={"error": "not-found", "message": "没有该工单的同步任务"},
        )
    return Response(status_code=204)


@app.post("/jobs/{ticket_id}/abandon", status_code=202)
async def abandon_ticket(ticket_id: str, request: Request):
    """放弃该工单的自动重试（置终态）。

    只影响自动巡检：产物与历史都保留，手动 `POST /jobs` 仍可随时重新同步，
    成功后终态记录会被清掉。用于"确定不会成功、不想再等 6 次退避"的场景
    （如源端归档本身损坏）。
    """
    registry: JobRegistry = request.app.state.registry
    ticket_id = validate_ticket_id(ticket_id)
    state = registry.abandon_retry(ticket_id)
    return {
        "ticketId": ticket_id,
        "retry": {
            "failures": state.failures,
            "nextRetryAt": state.next_retry_at.isoformat() if state.next_retry_at else None,
            "exhausted": state.exhausted,
        },
    }


@app.delete("/jobs/{ticket_id}/abandon", status_code=204)
async def resume_ticket(ticket_id: str, request: Request):
    """恢复该工单的自动重试：清掉终态与退避记录。"""
    registry: JobRegistry = request.app.state.registry
    registry.resume_retry(validate_ticket_id(ticket_id))
    return Response(status_code=204)


@app.post("/maintenance/pause", status_code=204)
async def pause_service(request: Request):
    """升级脚本用：暂停新入队，已在跑的任务不受影响。重启后自动失效。"""
    registry: JobRegistry = request.app.state.registry
    registry.set_paused(True)
    return Response(status_code=204)


@app.post("/maintenance/resume", status_code=204)
async def resume_service(request: Request):
    """升级脚本异常退出时的兜底：恢复接收新任务。"""
    registry: JobRegistry = request.app.state.registry
    registry.set_paused(False)
    return Response(status_code=204)


@app.get("/health")
async def health(request: Request) -> dict[str, Any]:
    cfg: Config = request.app.state.cfg
    registry: JobRegistry = request.app.state.registry
    return {
        "status": "ok",
        "version": VERSION,
        "diskFreeBytes": shutil.disk_usage(cfg.root).free,
        "activeJobs": registry.active_count(),
        # 升级脚本据此确认闸门真的生效，不靠"POST 没报错"这种弱证据。
        "paused": registry.paused,
    }


# 维护任务的最近一次结果，供 /metrics 暴露（进程内，重启归零）。
# 累计型指标在库里另有一份权威流水（cleanup_events），这里只是进程内快照。
_MAINTENANCE_STATS: dict[str, float] = {
    "last_run_timestamp": 0.0,
    "last_duration_seconds": 0.0,
    "last_free_bytes": 0.0,
    "expired_removed": 0.0,
    "capacity_removed_total": 0.0,
    "capacity_freed_bytes": 0.0,
    "orphan_rows_removed": 0.0,
    "waterline_blocks": 0.0,
}


@app.get("/metrics")
async def metrics(request: Request) -> Response:
    """Prometheus 文本格式指标。

    只暴露真正会用来告警的少量指标，不做"有指标没告警"的摆设：
    磁盘余量（盘满是所有同步失败的共同前置条件）、队列深度、任务分布、
    维护耗时（2026-10-31 这里曾把事件循环钉死 3.5 分钟，必须有数可查）。
    """
    cfg: Config = request.app.state.cfg
    registry: JobRegistry = request.app.state.registry
    free = shutil.disk_usage(cfg.root).free

    phases: dict[str, int] = {}
    for job in registry.jobs.values():
        key = getattr(job.phase, "value", str(job.phase))
        phases[key] = phases.get(key, 0) + 1

    # 手动任务绕过并发闸门，因此"同时跑了几个手动任务"必须单独可见：
    # 总量指标无法区分"2 个自动任务"和"2 个自动 + 3 个人工点击"。
    running_by_origin = {ORIGIN_AUTO: 0, ORIGIN_MANUAL: 0}
    for job in registry.jobs.values():
        if job.phase in RUNNING_PHASES:
            running_by_origin[job.origin] = running_by_origin.get(job.origin, 0) + 1

    # 清理流水的按类型汇总（近 24 小时）。取库里的权威值，不看进程内计数器：
    # 服务一重启，进程内累计就归零，而"昨天到底删了多少"恰恰是复盘要问的。
    totals = registry.store.cleanup_totals(_now().timestamp() - 86400)

    lines = [
        "# HELP ticket_sync_disk_free_bytes 产物根目录所在磁盘剩余字节",
        "# TYPE ticket_sync_disk_free_bytes gauge",
        f"ticket_sync_disk_free_bytes {free}",
        "# HELP ticket_sync_disk_evict_free_threshold_bytes 软阈值：低于该余量主动淘汰",
        "# TYPE ticket_sync_disk_evict_free_threshold_bytes gauge",
        f"ticket_sync_disk_evict_free_threshold_bytes {cfg.evict_free_bytes}",
        "# HELP ticket_sync_disk_min_free_threshold_bytes 硬阈值：低于该余量拒绝写入",
        "# TYPE ticket_sync_disk_min_free_threshold_bytes gauge",
        f"ticket_sync_disk_min_free_threshold_bytes {cfg.min_free_bytes}",
        "# HELP ticket_sync_waterline_blocks_total 因磁盘水位被拒绝写入的累计次数",
        "# TYPE ticket_sync_waterline_blocks_total counter",
        f"ticket_sync_waterline_blocks_total {_MAINTENANCE_STATS['waterline_blocks']:.0f}",
        "# HELP ticket_sync_orphan_rows_removed_total 累计清理的幽灵记账行数",
        "# TYPE ticket_sync_orphan_rows_removed_total counter",
        f"ticket_sync_orphan_rows_removed_total {_MAINTENANCE_STATS['orphan_rows_removed']:.0f}",
        "# HELP ticket_sync_cleanup_actions_24h 近 24 小时清理动作数（按类型）",
        "# TYPE ticket_sync_cleanup_actions_24h gauge",
    ]
    for kind in sorted(totals):
        lines.append(f'ticket_sync_cleanup_actions_24h{{kind="{kind}"}} {totals[kind]["count"]}')
    lines.extend(
        [
            "# HELP ticket_sync_cleanup_bytes_24h 近 24 小时清理释放字节（按类型）",
            "# TYPE ticket_sync_cleanup_bytes_24h gauge",
        ]
    )
    for kind in sorted(totals):
        lines.append(f'ticket_sync_cleanup_bytes_24h{{kind="{kind}"}} {totals[kind]["bytes"]}')

    lines.extend(
        [
            "# HELP ticket_sync_active_jobs 正在运行或排队中的任务数",
            "# TYPE ticket_sync_active_jobs gauge",
            f"ticket_sync_active_jobs {registry.active_count()}",
            "# HELP ticket_sync_analysis_lease_tickets 受调查租约保护的工单数",
            "# TYPE ticket_sync_analysis_lease_tickets gauge",
            f"ticket_sync_analysis_lease_tickets "
            f"{len(registry.store.active_analysis_tickets(_now().timestamp()))}",
            "# HELP ticket_sync_active_jobs_origin 正在运行或排队中的任务数（按来源）",
            "# TYPE ticket_sync_active_jobs_origin gauge",
            f'ticket_sync_active_jobs_origin{{origin="{ORIGIN_AUTO}"}} {running_by_origin[ORIGIN_AUTO]}',
            f'ticket_sync_active_jobs_origin{{origin="{ORIGIN_MANUAL}"}} {running_by_origin[ORIGIN_MANUAL]}',
            "# HELP ticket_sync_jobs 内存中的任务数（按阶段）",
            "# TYPE ticket_sync_jobs gauge",
        ]
    )
    for phase, count in sorted(phases.items()):
        lines.append(f'ticket_sync_jobs{{phase="{phase}"}} {count}')
    lines.extend(
        [
            "# HELP ticket_sync_maintenance_last_run_timestamp 最近一次维护执行的 Unix 时间",
            "# TYPE ticket_sync_maintenance_last_run_timestamp gauge",
            f"ticket_sync_maintenance_last_run_timestamp {_MAINTENANCE_STATS['last_run_timestamp']:.0f}",
            "# HELP ticket_sync_maintenance_duration_seconds 最近一次维护耗时",
            "# TYPE ticket_sync_maintenance_duration_seconds gauge",
            f"ticket_sync_maintenance_duration_seconds {_MAINTENANCE_STATS['last_duration_seconds']:.3f}",
            "# HELP ticket_sync_expired_removed_total 累计删除的过期目录数",
            "# TYPE ticket_sync_expired_removed_total counter",
            f"ticket_sync_expired_removed_total {_MAINTENANCE_STATS['expired_removed']:.0f}",
            "# HELP ticket_sync_capacity_removed_total 累计容量治理删除的已发布产物数",
            "# TYPE ticket_sync_capacity_removed_total counter",
            f"ticket_sync_capacity_removed_total {_MAINTENANCE_STATS['capacity_removed_total']:.0f}",
            "# HELP ticket_sync_capacity_freed_bytes_total 累计容量/水位淘汰释放的已发布产物字节数",
            "# TYPE ticket_sync_capacity_freed_bytes_total counter",
            f"ticket_sync_capacity_freed_bytes_total {_MAINTENANCE_STATS['capacity_freed_bytes']:.0f}",
        ]
    )
    return Response("\n".join(lines) + "\n", media_type="text/plain; version=0.0.4")


def _file_identity(archive: Path) -> tuple[float | None, int | None]:
    """取刚拉下来的归档 (mtime, size)，作为"远端版本身份"。

    `fetch` 用的是 `rsync -rlt`，`-t` 保留源端修改时间，因此本地文件的 mtime/size
    与远端一致（`find %T@` 拿到的也是源端 mtime）。取不到时不臆造值：调用方
    会退化成"不写版本判据"，而不是把当前时间写成远端版本、导致后续每轮重判。
    """
    try:
        info = archive.stat()
    except OSError as exc:
        logger.warning("读取归档身份失败 path=%s error=%s", archive, exc)
        return None, None
    return info.st_mtime, info.st_size


def _remote_archive_changed(ticket_dir: Path, archive: RemoteArchive) -> bool:
    """本地这份产物对应的远端版本，是否已不是扫描到的这一份。

    判据是「与发布时记下的远端身份比对」，而不是「与完成时间比大小」：
    完成时间会被收尾失败、时钟回拨污染，同一个输入可能得出不同结论；而
    `remoteMtime`/`remoteSize` 是发布当时随产物一起写死的显式事实，判据幂等——
    重复判断永远给出同一答案，不会因为一次元数据写失败就无限重拉。

    历史目录（本次改造之前发布的）没有这两项，一律按「没变」处理：
    升级首轮绝不能因此把存量产物重拉一遍（2026-11-01 的 766 GiB 教训）。
    """
    meta = read_sync_meta(ticket_dir)
    recorded_mtime = meta.get("remoteMtime")
    recorded_size = meta.get("remoteSize")

    # bool 是 int 的子类，`true` 会被当成 1 秒/1 字节，必须显式排除。
    size_known = isinstance(recorded_size, int) and not isinstance(recorded_size, bool)
    mtime_known = isinstance(recorded_mtime, int | float) and not isinstance(recorded_mtime, bool)
    if not size_known and not mtime_known:
        return False

    # 体积先比：客户重传通常会改包内容，而 rsync -a 可能把源文件的旧 mtime
    # 原样带过来，只比 mtime 会漏判。
    if size_known and recorded_size != archive.size:
        return True
    if mtime_known:
        # 只认"远端变新"这一个方向。若哪天 rsync 不再保留 mtime（记录值被刷成
        # 拉取时刻），这个方向的比较会稳定地判"没变"，不会退化成每轮重拉 65 GiB。
        return archive.mtime > float(recorded_mtime) + REMOTE_UPDATE_TOLERANCE_SECONDS
    return False


def _remote_is_newer_than_tombstone(archive: RemoteArchive, removed_at: Any) -> bool:
    """墓碑之后，远端是否又出现了更新的归档（即客户重新采集过）。

    判据是**严格大于**：`archive.mtime` 必须晚于写墓碑的那一刻。

    为什么不能留容差（对抗性审查）：留"偏放行"的容差（`> removed_at - 60`）
    会把「刚同步完、随后被保留期清理」的同一个包也判成新包——那正是墓碑本来
    要防的"删了又拉"死循环，而且每次重拉都是几十 GiB。留"偏拦截"的容差则相反，
    会在源机时钟偏快时漏掉真实新包。两侧都不可取，因此按 0 容差比较。

    跨主机时钟的影响是可接受的：2026-12-15 实测两端偏差 0.24 秒；而真实的
    "清理 → 客户重新采集"间隔以天计（Q2026120800735 是 12-13 清理、12-14 重采），
    秒级偏差不可能把两者混淆。若源机时钟恰好在清理前一瞬偏快，代价只是多同步
    一次——成功后墓碑被清掉，下一轮 `removed_at` 已晚于远端 mtime，不会循环。

    `removed_at` 缺失或非法时返回 False（按"没有新内容"处理）：schema 上它是
    NOT NULL，真的缺失说明墓碑行异常，此时宁可维持旧行为也不要凭空重拉。
    """
    if not isinstance(removed_at, int | float) or isinstance(removed_at, bool):
        logger.warning(
            "ticket=%s 墓碑缺少有效的 removed_at，按无新归档处理 removed_at=%r",
            archive.ticket_id,
            removed_at,
        )
        return False
    return archive.mtime > float(removed_at)


def _prepare_dirs(cfg: Config) -> None:
    """启动自检：目录可写、回收陈旧半成品。任何一个不满足都直接启动失败。

    这里**不再无差别清空** `.tmp`：work_dir 按工单号固定后，保住已下载的归档
    才能让 `rsync --partial` 跨重启续传。只回收超龄残留，避免边下边清。
    """
    cfg.root.mkdir(parents=True, exist_ok=True)
    cfg.tmp_dir().mkdir(parents=True, exist_ok=True)
    cfg.trash_dir().mkdir(parents=True, exist_ok=True)

    probe = cfg.root / f".write-probe-{uuid.uuid4().hex[:6]}"
    try:
        probe.write_text("", encoding="utf-8")
    except OSError as exc:
        raise SystemExit(f"产物根目录不可写: {cfg.root} ({exc})") from exc
    finally:
        probe.unlink(missing_ok=True)

    for ticket in cfg.root.iterdir():
        if ticket.is_dir() and not ticket.is_symlink() and TICKET_RE.fullmatch(ticket.name):
            recover_publish(ticket / HCI_DIR_NAME)
            recover_publish(ticket / VDI_DIR_NAME)

    removed = cleanup_stale_workspaces(cfg.tmp_dir(), STALE_WORKSPACE_SECONDS)
    if removed:
        logger.info("启动自检：已回收陈旧临时目录 count=%d", removed)


def _configure_logging() -> None:
    """uvicorn 已配置 root logger 时不重复添加 handler。"""
    if logging.getLogger().handlers:
        return
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
        datefmt="%Y-%m-%dT%H:%M:%S",
    )


def _now() -> datetime:
    # 去掉微秒：接口里毫秒级精度没有意义，还会让时间字符串变长。
    return datetime.now(TZ).replace(microsecond=0)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app.main:app", host="127.0.0.1", port=18080, reload=False)
