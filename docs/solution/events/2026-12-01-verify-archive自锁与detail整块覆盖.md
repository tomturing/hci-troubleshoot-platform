# 2026-12-01 verify-archive 自锁 30 秒与 detail 整块覆盖（已交付仍显示「有疑点」）

## 一、问题

工单 `Q2026120100226`（task `b0c7b913-76f6-4545-9352-340565a1ec45`）P1 直传 5 分钟完成，包在 5888 完好：

- 任务行：`status=completed`、`delivery_status=delivered`、`archive_size=538,316,300`（513 MiB）；
- `log_collect_artifact_manifest`：`log_server | ok | ok | 8 条目 | entry_total_bytes 557,749,784`，`archive_sha256=da5671ae…a6a5`；
- 5888 侧同一份包可读、体积一致。

但管理端列表持续显示「已交付 · 有疑点」，内容列「未知 · 尚未探测包内容」，条件「包内容未探测 / 已交付未核验」。任务行 `detail` 里既没有 `artifact_quality`，`p1_archive_check` 也停在 11:43:43 的否定快照（`archive_missing`）——展示派生在 `delivered` 时要求 `evidence_ok and quality == ok`，两个条件都读不到，必然落到 `partial`。

## 二、根因

### 1. 同一请求内自我阻塞 30 秒，被 PG 超时击杀

`verify-archive` 的顺序是「先写交付结论，再取内容证据」：

```python
await service.update_task(task_id, patch, server_authoritative=True)   # 只 flush，不 commit
...
await record_log_server_manifest(...)   # 内部用独立 session 更新同一行
```

`update_task` 只 `flush()`（`log_collect_service.py`），事务提交要等请求收尾的 `get_session` 依赖清理；而 `record_log_server_manifest` 用 `database_manager.get_session()` 新建 session 写同一行 → 等自己的锁。

现场时序（UTC）：

| 时间 | 事件 |
| --- | --- |
| 11:43:49.08 | 内容探测 `INSERT log_collect_artifact_manifest`（事务开始） |
| 11:44:19.029 | PG `FATAL: terminating connection due to idle-in-transaction timeout`（恰好 30.0s） |
| 11:44:19.03 | p1-delivered 自报写入 `p1_self_report` |
| 11:44:19.056 | 探测日志 `manifest_from_log_server quality=ok entries=8` |
| 11:44:19.18 | 请求清理阶段 `commit` 抛 `InterfaceError: cannot call Transaction.commit(): the underlying connection is closed` |

连接级 `idle_in_transaction_session_timeout=30000`（`shared/database/postgres.py`）杀掉的是持有行锁的那个请求事务：`verified=True` 的核验结论随事务回滚，`detail.p1_archive_check` 至今仍是更早那次 `archive_missing`。

### 2. detail 被读-改-写整块覆盖

`update_task` 的 detail 合并是 Python 侧 `merged = dict(task.detail or {})` → `setattr` → ORM 整列写回。同秒并发的写入方（p1-delivered 自报）读到的是不含 `artifact_*` 的旧快照，提交时把探测刚落库的键抹掉。这与 #1716 的 `reconcile` 路径同族，但 `update_task` 是公共入口，覆盖面更大。

### 3. 后台复核的转正结论从来没提交

`reconcile_p1_archives_once` 用 `async for session in database_manager.get_session(): ... break` 写入：`break` 会关闭生成器，`get_session` 走 `except → rollback`，**update_task 的转正结论整体丢弃**（只有随后内容探测的独立 session 落库）。它的 commit 同样缺失，且会让内容探测等锁。

## 三、修复

1. `LogCollectTaskRepository.merge_detail()`：detail 改为库内原子合并
   `detail = (coalesce(detail,'{}') || patch) - deletes`，`RETURNING` 完整 detail；
2. `update_task`：进入方法时记录 detail 快照，末尾只提交差异键（新增/变更/删除），
   用 `set_committed_value` 把 ORM 视图标成未修改，flush 不再整块写；
   `merge_detail` 的返回值同步内存视图，返回值始终是库内合并结果；
3. `verify-archive`：`update_task` 之后显式 `await service.commit()`，结论先落库、
   行锁先释放，再做内容探测；
4. `reconcile_p1_archives_once`：转正写入后显式 `await session.commit()`，
   修复「转正结论被 rollback 丢弃」这一隐藏缺陷。

## 四、验证

- 新增 3 个单测：只提交差异键（不含并发写入的 `artifact_quality`）、无变更时不发合并、
  verify-archive 与后台复核的 `update → commit → manifest` 调用顺序；
- `backend/case-service/tests/unit` 全量 782 passed（基线 779 + 3）；
- `ruff check backend/case-service` 通过；
- 现场数据订正：把 `manifest_probe` 置回 `retry` 触发补偿轮重探（11:49:21 落成
  `artifact_quality=ok`、8 条目），并按 11:44:19 的核验日志回补 `p1_archive_check`
  （`verified=true`、`archive_verified`），原值保留在 `p1_archive_check_superseded`；
  用生产 `derive()` 复算：`conclusion=success`「已交付」。

## 五、影响面与遗留

- 影响：所有「verify-archive 核验通过」的 P1 单此前都可能空转 30 秒并丢核验结论；
  后台 P1 复核的转正结论此前实际未落库，修复后会对近 2 小时窗口内的 P1 单重新转正
  （`p1_archive_check.source=background_reconcile`），属预期补正；
- 存量被抹掉结论的任务不自动回补，按 `manifest_probe=retry` 重探或人工订正；
- `cancel_task` 等其它 `task.detail = ...` 赋值点仍走 ORM 整块写，但都没有并发写者，
  本次未扩大改动面。
