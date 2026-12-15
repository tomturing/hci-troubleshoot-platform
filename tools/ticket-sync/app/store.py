"""任务与产物用量的持久化存储（SQLite）。

为什么需要这两张表：
- `jobs`：任务状态原本只存进程内存，服务一重启就"失忆"——前端 `/artifacts`
  看不到历史，"这个工单上次同步成功没"只能翻 journal 反推。
- `artifacts`：容量与保留期每次都要遍历目录、读 meta。工单体量只增不减，
  遍历成本随规模线性上升；把用量固化成一行后，聚合变成 O(1)。

设计边界：
- 内存 `JobRegistry` 仍是运行态权威，DB 是它的持久化镜像，不参与并发控制；
- 重启时把遗留的 running 阶段改写为 `interrupted`，避免前端看到永远不动的任务；
- SQLite WAL 下单条 upsert 约 0.1ms，与"全盘 walk 3.5 分钟"不是一个量级，
  因此在事件循环里同步调用是安全的，不另起线程池（否则写顺序无从保证）。

DB 文件放在产物根目录下并加前导点：与产物同盘便于一起备份/迁移，
点开头不会被 DSH 的文件选择器展示，且不匹配 `Q\\d{13}` 因此被清理逻辑忽略。
"""

from __future__ import annotations

import functools
import logging
import sqlite3
import threading
from datetime import datetime
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

# 历史上限：只保留最近若干条，避免表无限增长。任务历史的价值集中在最近几天。
JOB_HISTORY_LIMIT = 500

_SCHEMA = """
CREATE TABLE IF NOT EXISTS jobs (
    ticket_id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL,
    phase TEXT NOT NULL,
    origin TEXT NOT NULL DEFAULT 'auto',
    message TEXT,
    received_bytes INTEGER NOT NULL DEFAULT 0,
    total_bytes INTEGER NOT NULL DEFAULT 0,
    extracted_bytes INTEGER NOT NULL DEFAULT 0,
    file_count INTEGER NOT NULL DEFAULT 0,
    current_archive TEXT,
    error_code TEXT,
    accepted_at REAL NOT NULL,
    started_at REAL,
    updated_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS artifacts (
    ticket_id TEXT PRIMARY KEY,
    bytes INTEGER NOT NULL DEFAULT 0,
    files INTEGER NOT NULL DEFAULT 0,
    has_logs INTEGER,
    completed_at REAL NOT NULL,
    dir_mtime REAL
);
CREATE INDEX IF NOT EXISTS idx_artifacts_order ON artifacts(has_logs, completed_at);
CREATE TABLE IF NOT EXISTS tombstones (
    ticket_id TEXT PRIMARY KEY,
    synced_at REAL NOT NULL,
    removed_at REAL NOT NULL,
    reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_tombstones_removed ON tombstones(removed_at);
CREATE TABLE IF NOT EXISTS retries (
    ticket_id TEXT PRIMARY KEY,
    failures INTEGER NOT NULL DEFAULT 0,
    next_retry_at REAL,
    updated_at REAL NOT NULL
);
-- 自动清理的动作流水。为什么必须落库：清理是唯一会"无声删除用户数据"的动作，
-- 只写日志的话，一次 journal 轮转就再也说不清"那个工单是被谁删的、当时盘还剩多少"。
-- 2026-11-12 事故里 41 个目录被删、577 GiB 记账成为幽灵行，就是因为删除动作
-- 完全没有留痕，事后只能靠比对 DB 与磁盘反推。
CREATE TABLE IF NOT EXISTS cleanup_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    occurred_at REAL NOT NULL,
    kind TEXT NOT NULL,
    ticket_id TEXT,
    bytes INTEGER NOT NULL DEFAULT 0,
    free_bytes INTEGER,
    detail TEXT
);
CREATE INDEX IF NOT EXISTS idx_cleanup_events_time ON cleanup_events(occurred_at);
CREATE TABLE IF NOT EXISTS analysis_leases (
    ticket_id TEXT NOT NULL,
    lease_id TEXT NOT NULL,
    expires_at REAL NOT NULL,
    trace_id TEXT NOT NULL DEFAULT '',
    PRIMARY KEY(ticket_id, lease_id)
);
CREATE INDEX IF NOT EXISTS idx_analysis_leases_expiry ON analysis_leases(expires_at);
"""

# 清理事件类型。枚举在这里集中定义，避免各处拼字符串导致统计口径分裂。
CLEANUP_KIND_RETENTION = "retention"
CLEANUP_KIND_CAPACITY = "capacity"
CLEANUP_KIND_STALE_TMP = "stale-tmp"
CLEANUP_KIND_TRASH = "trash"
CLEANUP_KIND_WATERLINE = "waterline"
CLEANUP_KIND_RECONCILE = "reconcile"
# 管理员在「任务进展」里显式删除本地副本。与自动清理区分：它同时写墓碑，
# 使自动巡检不再把该工单拉回来，直到用户手动点一次同步。
CLEANUP_KIND_MANUAL = "manual"

# 自动清理（保留期/水位/容量）写下的墓碑。与 manual 的区别是它**不代表人的
# 判断**，只是"空间到期回收"，因此远端后来出现更新的包时必须放行重同步。
CLEANUP_KIND_CLEANUP = "cleanup"

# 清理流水的保留天数。与墓碑同量级：够覆盖一次事故回溯，又不至于无限增长。
CLEANUP_EVENT_RETENTION_DAYS = 30


def _locked(method):
    """串行化连接访问。

    `check_same_thread=False` 让维护任务能在 `asyncio.to_thread` 的线程里
    读写同一连接，代价是必须自己保证不并发——sqlite3 连接不是线程安全的。
    """

    @functools.wraps(method)
    def wrapper(self, *args, **kwargs):
        with self._lock:
            return method(self, *args, **kwargs)

    return wrapper


class Store:
    """单文件 SQLite 存储。进程内单连接，调用方保证不跨线程使用。"""

    def __init__(self, path: Path) -> None:
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        # 维护跑在线程池里，同一连接必须允许跨线程使用（串行化由 _locked 保证）。
        self._conn = sqlite3.connect(str(path), check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        # WAL 让读写不互相阻塞；NORMAL 在"掉电丢最后一条"与性能之间取平衡，
        # 这里丢一条任务状态的代价远小于 fsync 的开销。
        self._conn.execute("PRAGMA journal_mode=WAL")
        self._conn.execute("PRAGMA synchronous=NORMAL")
        self._conn.executescript(_SCHEMA)
        self._conn.commit()
        self._migrate()

    def _migrate(self) -> None:
        """补列式迁移。

        `CREATE TABLE IF NOT EXISTS` 不会给已存在的表加新列，后续加字段必须
        显式 ALTER，否则老库会在第一次写入时报 "no column named ..."。
        """
        try:
            self._add_column_if_missing("artifacts", "dir_mtime", "REAL")
            # jobs.origin：老库没有来源列。历史行的来源不可考，统一按 auto 展示
            # （历史上绝大多数任务由巡检自动入队）；来源只影响执行时是否排队，
            # 不影响任务语义，因此回填错方向的代价仅仅是历史展示不精确。
            self._add_column_if_missing("jobs", "origin", "TEXT NOT NULL DEFAULT 'auto'")
            self._add_column_if_missing("analysis_leases", "trace_id", "TEXT NOT NULL DEFAULT ''")
            self._conn.commit()
        except sqlite3.Error as exc:
            logger.warning("存储迁移失败 path=%s error=%s", self.path, exc)

    def _add_column_if_missing(self, table: str, column: str, ddl: str) -> None:
        """幂等补列。表名与列名都是代码内常量，不来自外部输入。"""
        columns = {row["name"] for row in self._conn.execute(f"PRAGMA table_info({table})")}
        if columns and column not in columns:
            self._conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}")

    def close(self) -> None:
        self._conn.close()

    @_locked
    def renew_analysis_lease(
        self, ticket_id: str, lease_id: str, expires_at: float, trace_id: str = ""
    ) -> None:
        self._conn.execute(
            """INSERT INTO analysis_leases(ticket_id,lease_id,expires_at,trace_id) VALUES(?,?,?,?)
            ON CONFLICT(ticket_id,lease_id) DO UPDATE SET expires_at=excluded.expires_at,
            trace_id=excluded.trace_id""",
            (ticket_id, lease_id, expires_at, trace_id),
        )
        self._conn.commit()

    @_locked
    def active_analysis_tickets(self, now: float) -> set[str]:
        self._conn.execute("DELETE FROM analysis_leases WHERE expires_at<=?", (now,))
        rows = self._conn.execute(
            "SELECT DISTINCT ticket_id FROM analysis_leases WHERE expires_at>?", (now,)
        ).fetchall()
        self._conn.commit()
        return {str(row["ticket_id"]) for row in rows}

    # ---------------- 任务历史 ----------------

    @_locked
    def upsert_job(
        self,
        ticket_id: str,
        job_id: str,
        phase: str,
        accepted_at: datetime,
        updated_at: datetime,
        *,
        message: str | None = None,
        received_bytes: int = 0,
        total_bytes: int = 0,
        extracted_bytes: int = 0,
        file_count: int = 0,
        current_archive: str | None = None,
        error_code: str | None = None,
        started_at: datetime | None = None,
        origin: str = "auto",
    ) -> None:
        """写入一条任务快照。失败只记日志：持久化不能影响同步主流程。"""
        try:
            self._conn.execute(
                """
                INSERT INTO jobs (
                    ticket_id, job_id, phase, origin, message, received_bytes, total_bytes,
                    extracted_bytes, file_count, current_archive, error_code,
                    accepted_at, started_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(ticket_id) DO UPDATE SET
                    job_id=excluded.job_id,
                    phase=excluded.phase,
                    origin=excluded.origin,
                    message=excluded.message,
                    received_bytes=excluded.received_bytes,
                    total_bytes=excluded.total_bytes,
                    extracted_bytes=excluded.extracted_bytes,
                    file_count=excluded.file_count,
                    current_archive=excluded.current_archive,
                    error_code=excluded.error_code,
                    accepted_at=excluded.accepted_at,
                    started_at=COALESCE(excluded.started_at, jobs.started_at),
                    updated_at=excluded.updated_at
                """,
                (
                    ticket_id,
                    job_id,
                    phase,
                    origin,
                    message,
                    received_bytes,
                    total_bytes,
                    extracted_bytes,
                    file_count,
                    current_archive,
                    error_code,
                    accepted_at.timestamp(),
                    started_at.timestamp() if started_at else None,
                    updated_at.timestamp(),
                ),
            )
            self._conn.commit()
        except sqlite3.Error as exc:
            logger.warning("写入任务历史失败 ticket=%s error=%s", ticket_id, exc)

    @_locked
    def mark_interrupted(self) -> int:
        """把上次进程遗留的运行态任务标记为 interrupted，返回改写条数。

        进程被杀或重启后，这些任务不可能再继续；保持 running 会让前端永久
        显示"同步中"，而实际没有任何协程在跑。
        """
        try:
            cursor = self._conn.execute(
                "UPDATE jobs SET phase='interrupted', "
                "message='服务重启，任务已中断，可重新触发', updated_at=? "
                "WHERE phase IN ('queued','fetching','extracting')",
                (datetime.now().timestamp(),),
            )
            self._conn.commit()
            return cursor.rowcount
        except sqlite3.Error as exc:
            logger.warning("标记中断任务失败 error=%s", exc)
            return 0

    @_locked
    def load_jobs(self, limit: int = JOB_HISTORY_LIMIT) -> list[dict[str, Any]]:
        """按更新时间倒序读取任务历史。"""
        try:
            rows = self._conn.execute(
                "SELECT * FROM jobs ORDER BY updated_at DESC LIMIT ?", (limit,)
            ).fetchall()
        except sqlite3.Error as exc:
            logger.warning("读取任务历史失败 error=%s", exc)
            return []
        return [dict(row) for row in rows]

    @_locked
    def prune_jobs(self, keep: int = JOB_HISTORY_LIMIT) -> int:
        """只保留最近 keep 条历史，返回删除条数。"""
        try:
            cursor = self._conn.execute(
                "DELETE FROM jobs WHERE ticket_id NOT IN "
                "(SELECT ticket_id FROM jobs ORDER BY updated_at DESC LIMIT ?)",
                (keep,),
            )
            self._conn.commit()
            return cursor.rowcount
        except sqlite3.Error as exc:
            logger.warning("裁剪任务历史失败 error=%s", exc)
            return 0

    # ---------------- 产物用量 ----------------

    @_locked
    def upsert_artifact(
        self,
        ticket_id: str,
        bytes_: int,
        files: int,
        has_logs: bool | None,
        completed_at: float,
        dir_mtime: float | None = None,
    ) -> None:
        try:
            self._conn.execute(
                """
                INSERT INTO artifacts (ticket_id, bytes, files, has_logs, completed_at, dir_mtime)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(ticket_id) DO UPDATE SET
                    bytes=excluded.bytes,
                    files=excluded.files,
                    has_logs=excluded.has_logs,
                    completed_at=excluded.completed_at,
                    dir_mtime=excluded.dir_mtime
                """,
                (
                    ticket_id,
                    bytes_,
                    files,
                    None if has_logs is None else int(has_logs),
                    completed_at,
                    dir_mtime,
                ),
            )
            self._conn.commit()
        except sqlite3.Error as exc:
            logger.warning("写入产物用量失败 ticket=%s error=%s", ticket_id, exc)

    @_locked
    def delete_artifact(self, ticket_id: str) -> None:
        try:
            self._conn.execute("DELETE FROM artifacts WHERE ticket_id=?", (ticket_id,))
            self._conn.commit()
        except sqlite3.Error as exc:
            logger.warning("删除产物用量失败 ticket=%s error=%s", ticket_id, exc)

    @_locked
    def artifact_map(self) -> dict[str, dict[str, Any]]:
        """返回 {工单号: 行}，供容量/保留期与磁盘现状对账。"""
        try:
            rows = self._conn.execute("SELECT * FROM artifacts").fetchall()
        except sqlite3.Error as exc:
            logger.warning("读取产物用量失败 error=%s", exc)
            return {}
        return {row["ticket_id"]: dict(row) for row in rows}

    @_locked
    def artifact_total(self) -> int:
        try:
            row = self._conn.execute("SELECT COALESCE(SUM(bytes), 0) FROM artifacts").fetchone()
        except sqlite3.Error as exc:
            logger.warning("汇总产物用量失败 error=%s", exc)
            return 0
        return int(row[0]) if row else 0

    @_locked
    def eviction_order(self, oldest_allowed: float) -> list[dict[str, Any]]:
        """按"非日志优先、再最旧优先"返回可淘汰行。

        `oldest_allowed` 是最短保护期对应的截止时间戳（completed_at 必须小于它）。
        """
        try:
            rows = self._conn.execute(
                "SELECT * FROM artifacts WHERE completed_at < ? "
                "ORDER BY COALESCE(has_logs, 1) ASC, completed_at ASC",
                (oldest_allowed,),
            ).fetchall()
        except sqlite3.Error as exc:
            logger.warning("读取淘汰候选失败 error=%s", exc)
            return []
        return [dict(row) for row in rows]

    @_locked
    def get_artifact(self, ticket_id: str) -> dict[str, Any] | None:
        """按工单号取单行记账（墓碑需要拿到 synced_at，不能为此全表扫一遍）。"""
        try:
            row = self._conn.execute("SELECT * FROM artifacts WHERE ticket_id=?", (ticket_id,)).fetchone()
        except sqlite3.Error as exc:
            logger.warning("读取单条产物用量失败 ticket=%s error=%s", ticket_id, exc)
            return None
        return dict(row) if row else None

    # ---------------- 墓碑（已同步标记） ----------------

    @_locked
    def add_tombstone(self, ticket_id: str, synced_at: float, reason: str = "") -> float:
        """记录"这个工单同步成功过，产物已被按策略删除"，返回实写的 removed_at。

        存在的唯一理由：自动扫描放宽到跨天之后，删掉产物的工单会被再次发现，
        于是"删了又拉"变成无限循环。墓碑让扫描能区分"没同步过"与"同步过但已清理"。
        它只约束自动扫描——用户手动 POST 代表新的判断，不该被墓碑挡住。

        为什么要把 removed_at 回传：调用方需要把它缓存在内存里做"墓碑之后有没有
        新归档"的判据。自己再取一次时间会与库里差几毫秒到几秒，判据与审计记录
        就对不上同一个事实；写失败时返回 0.0，让调用方明确知道"库里没有这一行"。
        """
        now = datetime.now().timestamp()
        try:
            self._conn.execute(
                """
                INSERT INTO tombstones (ticket_id, synced_at, removed_at, reason)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(ticket_id) DO UPDATE SET
                    synced_at=excluded.synced_at,
                    removed_at=excluded.removed_at,
                    reason=excluded.reason
                """,
                (ticket_id, synced_at, now, reason),
            )
            self._conn.commit()
        except sqlite3.Error as exc:
            logger.warning("写入墓碑失败 ticket=%s error=%s", ticket_id, exc)
            return 0.0
        return now

    @_locked
    def tombstone_map(self) -> dict[str, dict[str, Any]]:
        """一次取回全部墓碑，供自动扫描批量判断，避免每工单一次查询。"""
        try:
            rows = self._conn.execute("SELECT * FROM tombstones").fetchall()
        except sqlite3.Error as exc:
            logger.warning("读取墓碑失败 error=%s", exc)
            return {}
        return {row["ticket_id"]: dict(row) for row in rows}

    @_locked
    def clear_tombstone(self, ticket_id: str) -> None:
        """重新同步成功后抹掉墓碑，否则下一次清理又会把它当成"已同步过"。"""
        try:
            self._conn.execute("DELETE FROM tombstones WHERE ticket_id=?", (ticket_id,))
            self._conn.commit()
        except sqlite3.Error as exc:
            logger.warning("删除墓碑失败 ticket=%s error=%s", ticket_id, exc)

    @_locked
    def prune_tombstones(self, before: float) -> int:
        """回收过期墓碑，返回删除条数。

        墓碑不是永久资产：远端归档本身也有保留窗口，过了窗口它既不会被扫到，
        留着只会让表无限增长。
        """
        try:
            cursor = self._conn.execute("DELETE FROM tombstones WHERE removed_at < ?", (before,))
            self._conn.commit()
            return cursor.rowcount
        except sqlite3.Error as exc:
            logger.warning("回收墓碑失败 error=%s", exc)
            return 0

    # ---------------- 失败退避 ----------------

    @_locked
    def load_retries(self) -> dict[str, dict[str, Any]]:
        """读回退避状态。

        原本退避只存内存，重启就等于"重新给坏包一次机会"——配合每次重试都是
        全量拉取，一次部署重启就能让几十 GiB 的坏包再拉一遍。
        """
        try:
            rows = self._conn.execute("SELECT * FROM retries").fetchall()
        except sqlite3.Error as exc:
            logger.warning("读取退避状态失败 error=%s", exc)
            return {}
        return {row["ticket_id"]: dict(row) for row in rows}

    @_locked
    def save_retry(self, ticket_id: str, failures: int, next_retry_at: float | None) -> None:
        try:
            self._conn.execute(
                """
                INSERT INTO retries (ticket_id, failures, next_retry_at, updated_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(ticket_id) DO UPDATE SET
                    failures=excluded.failures,
                    next_retry_at=excluded.next_retry_at,
                    updated_at=excluded.updated_at
                """,
                (ticket_id, failures, next_retry_at, datetime.now().timestamp()),
            )
            self._conn.commit()
        except sqlite3.Error as exc:
            logger.warning("写入退避状态失败 ticket=%s error=%s", ticket_id, exc)

    @_locked
    def clear_retry(self, ticket_id: str) -> None:
        try:
            self._conn.execute("DELETE FROM retries WHERE ticket_id=?", (ticket_id,))
            self._conn.commit()
        except sqlite3.Error as exc:
            logger.warning("删除退避状态失败 ticket=%s error=%s", ticket_id, exc)

    # ---------------- 清理动作流水 ----------------

    @_locked
    def add_cleanup_event(
        self,
        kind: str,
        occurred_at: float,
        *,
        ticket_id: str | None = None,
        bytes_: int = 0,
        free_bytes: int | None = None,
        detail: str | None = None,
    ) -> None:
        """登记一次清理/熔断动作。

        写失败只记日志：留痕是辅助事实，不能因为写不进去就把删除动作回滚——
        磁盘已经满了，回滚留下的只是"没删掉"和"没记录"两个坏结果。
        """
        try:
            self._conn.execute(
                "INSERT INTO cleanup_events (occurred_at, kind, ticket_id, bytes, free_bytes, detail)"
                " VALUES (?, ?, ?, ?, ?, ?)",
                (occurred_at, kind, ticket_id, bytes_, free_bytes, detail),
            )
            self._conn.commit()
        except sqlite3.Error as exc:
            logger.warning("写入清理流水失败 kind=%s ticket=%s error=%s", kind, ticket_id, exc)

    @_locked
    def list_cleanup_events(self, limit: int = 200, since: float | None = None) -> list[dict[str, Any]]:
        """按时间倒序返回清理流水，供界面与排障使用。"""
        try:
            if since is None:
                rows = self._conn.execute(
                    "SELECT * FROM cleanup_events ORDER BY occurred_at DESC, id DESC LIMIT ?",
                    (limit,),
                ).fetchall()
            else:
                rows = self._conn.execute(
                    "SELECT * FROM cleanup_events WHERE occurred_at >= ?"
                    " ORDER BY occurred_at DESC, id DESC LIMIT ?",
                    (since, limit),
                ).fetchall()
        except sqlite3.Error as exc:
            logger.warning("读取清理流水失败 error=%s", exc)
            return []
        return [dict(row) for row in rows]

    @_locked
    def prune_cleanup_events(self, before: float) -> int:
        """回收过期流水，返回删除条数。"""
        try:
            cursor = self._conn.execute("DELETE FROM cleanup_events WHERE occurred_at < ?", (before,))
            self._conn.commit()
            return cursor.rowcount
        except sqlite3.Error as exc:
            logger.warning("回收清理流水失败 error=%s", exc)
            return 0

    @_locked
    def cleanup_totals(self, since: float) -> dict[str, dict[str, Any]]:
        """按类型汇总一段时间的清理量，供 /metrics 与界面概览使用。

        返回 {kind: {"count": n, "bytes": n}}。用 SQL 聚合而不是把明细全读回来：
        流水表会随每轮维护增长，界面每 2 秒轮询一次不能变成全表扫描。
        """
        try:
            rows = self._conn.execute(
                "SELECT kind, COUNT(*) AS cnt, COALESCE(SUM(bytes), 0) AS total"
                " FROM cleanup_events WHERE occurred_at >= ? GROUP BY kind",
                (since,),
            ).fetchall()
        except sqlite3.Error as exc:
            logger.warning("汇总清理流水失败 error=%s", exc)
            return {}
        return {row["kind"]: {"count": int(row["cnt"]), "bytes": int(row["total"])} for row in rows}
