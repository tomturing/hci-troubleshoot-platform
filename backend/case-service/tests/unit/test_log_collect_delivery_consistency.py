"""交付一致性回归护栏：会话代际 fencing 与单一权威终态。

背景（2026-11-06 Q2026110601054）：
- 重新采集覆盖同名包后，旧会话仍按提交时冻结的 total_size 校验；
- 被顶替的旧作业复活并把 fatal 写回平台任务；
- relay 已 delivered、包已落 5888，前端却因 WS 断连写了 status=failed。

本文件锁定三条底层约束：内容身份分叉必须重建会话、旧代令牌必须失效、
客户端不得写交付终态。
"""

from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import pytest
from app.domain.log_collect_archive import is_size_only_backfill, resolve_delivery_mode_write
from app.models.log_collect import LogCollectTask
from app.repositories.log_collect_repo import LogCollectTaskRepository
from app.schemas.log_collect import LogCollectTaskPatch
from app.services.log_collect_service import LogCollectService
from app.services.log_collect_storage import LocalLogCollectStorage
from app.services.log_collect_upload_service import (
    LogCollectUploadService,
    PartValidationError,
)

SECRET = b"test-secret-32-bytes-padding-0000"


@pytest.fixture
def storage(tmp_path):
    return LocalLogCollectStorage(str(tmp_path / "log-collect"))


@pytest.fixture
def upload_service(storage):
    repo = MagicMock()
    repo.flush = AsyncMock()
    repo.refresh = AsyncMock()
    repo.commit = AsyncMock()
    return LogCollectUploadService(
        repo,
        storage,
        chunk_size=8,
        max_archive_bytes=1024,
        token_ttl_hours=1,
        secret=SECRET,
    )


@pytest.fixture
def upload_task():
    return SimpleNamespace(
        task_id=uuid4(),
        case_id="Q2026110601054",
        trace_id="tr-delivery-consistency",
    )


@pytest.mark.asyncio
async def test_legacy_session_keeps_old_token_format(upload_service, upload_task):
    """老前端不传代际时，令牌格式必须完全不变，否则在途上传会被 401 打断。"""

    session = await upload_service.init(upload_task, total_size=16, expected_sha256=None)
    assert session["delivery_epoch"] == 0
    assert upload_service.verify_token(str(upload_task.task_id), session["upload_token"])


@pytest.mark.asyncio
async def test_old_generation_token_is_fenced(upload_service, upload_task, storage):
    """会话重建后，旧代令牌必须失效，防止旧作业分片混进新成品。"""

    session = await upload_service.init(
        upload_task, total_size=16, expected_sha256=None, delivery_epoch=1
    )
    assert upload_service.verify_token(str(upload_task.task_id), session["upload_token"])

    meta = storage.read_meta(str(upload_task.task_id))
    meta["delivery_epoch"] = 2
    storage.write_meta(str(upload_task.task_id), meta)

    assert not upload_service.verify_token(str(upload_task.task_id), session["upload_token"])
    fresh_token = upload_service.issue_token(str(upload_task.task_id), 2)
    assert upload_service.verify_token(str(upload_task.task_id), fresh_token)


@pytest.mark.asyncio
async def test_same_size_but_changed_fingerprint_requires_rebuild(upload_service, upload_task):
    """同名换包但字节数不变时，也必须识别为内容分叉（不能只比 total_size）。"""

    await upload_service.init(
        upload_task, total_size=16, expected_sha256=None, archive_fingerprint="16:/a.zip:gen1"
    )
    with pytest.raises(PartValidationError) as exc:
        await upload_service.init(
            upload_task,
            total_size=16,
            expected_sha256=None,
            archive_fingerprint="16:/a.zip:gen2",
            delivery_epoch=1,
        )
    assert getattr(exc.value, "status", None) == 409


@pytest.fixture
def task_service():
    repo = MagicMock(spec=LogCollectTaskRepository)
    repo.get_by_id = AsyncMock()
    repo.flush = AsyncMock()
    repo.refresh = AsyncMock()
    repo.commit = AsyncMock()
    return LogCollectService(repo), repo


def _task(**overrides):
    task = MagicMock(spec=LogCollectTask)
    values = dict(
        status="uploading",
        delivery_status="none",
        delivery_error=None,
        relay_status="none",
        progress=50,
        detail={},
        trace_id="tr-delivery-consistency",
        upload_mode="bridge_relay",
    )
    values.update(overrides)
    for key, value in values.items():
        setattr(task, key, value)
    return task


@pytest.mark.asyncio
async def test_client_cannot_write_delivery_terminal_fields(task_service):
    """公共 PATCH 静默忽略客户端写的交付终态，且不影响其它字段。"""

    service, repo = task_service
    task = _task()
    repo.get_by_id.return_value = task

    await service.update_task(
        uuid4(),
        LogCollectTaskPatch(
            delivery_status="delivered",
            delivery_error="客户端猜测",
            status="uploading",
        ),
    )
    assert task.delivery_status == "none"
    assert task.delivery_error is None


@pytest.mark.asyncio
async def test_delivered_fact_cannot_be_reverted_to_failed(task_service):
    """已交付是持久化事实，WS 断连等客户端误判不得把它回退成 failed。"""

    service, repo = task_service
    task = _task(delivery_status="delivered")
    repo.get_by_id.return_value = task

    await service.update_task(
        uuid4(),
        LogCollectTaskPatch(status="failed", error_message="与 terminal_bridge 的连接已断开"),
    )
    assert task.status == "uploading"


@pytest.mark.asyncio
async def test_server_side_archive_verification_writes_terminal(task_service):
    """服务端核验归档后仍必须能写终态（single-writer 的权威入口）。"""

    service, repo = task_service
    task = _task()
    repo.get_by_id.return_value = task

    await service.update_task(
        uuid4(),
        LogCollectTaskPatch(delivery_status="delivered"),
        server_authoritative=True,
    )
    assert task.delivery_status == "delivered"


@pytest.mark.asyncio
async def test_p1_delivered_clears_stale_attest_error_code(task_service):
    """P1 直传补登 delivered 时，必须清掉之前残留的核验否定失败码。

    现场 Q2026110666667 / b7fa86c5：归档核验曾判 stale_archive 写下
    LC-TRANSFER-007，后续节点真实直传成功补登 delivered，error_code 却
    留着未清，造成 delivered 与失败码并存的矛盾记录。
    """

    service, repo = task_service
    task = _task(
        upload_mode="acli_direct",
        status="collecting",
        delivery_status="failed",
        error_code="LC-TRANSFER-007",
        error_message="P1 归档核验未通过：stale_archive",
    )
    repo.get_by_id.return_value = task

    await service.update_task(
        uuid4(),
        LogCollectTaskPatch(
            delivery_status="delivered",
            delivery_finished_at=datetime.now(UTC),
        ),
        server_authoritative=True,
    )
    assert task.delivery_status == "delivered"
    assert task.error_code is None
    assert task.error_message is None


# ── 同路径体积串味防护（Q2026120301306）─────────────────────────────
# 节点压缩包按工单号固定命名，同一工单重收会复用同一路径。旧任务以零产物
# 结束时，若按路径 stat 到新包的体积并回填，就会把"从未产出"显示成
# "completed + 1.25GB"，页面上看起来像一次成功采集。


@pytest.mark.asyncio
async def test_zero_artifact_task_rejects_size_only_backfill(task_service):
    """零产物任务的体积只能由带 sha256 的权威探测回填。"""

    service, repo = task_service
    task = _task(
        status="completed",
        archive_path="/sf/data/local/acli/tmp/data/log_collect/Q2026120301306.zip",
        archive_size=None,
        object_size=None,
        archive_sha256=None,
        integrity_state="unverified",
    )
    repo.get_by_id.return_value = task

    await service.update_task(uuid4(), LogCollectTaskPatch(archive_size=1339495228))

    assert task.archive_size is None, "按路径 stat 到的体积不得回填给零产物任务"


@pytest.mark.asyncio
async def test_size_with_sha256_still_accepted(task_service):
    """带摘要的体积是权威归属证明，必须放行。"""

    service, repo = task_service
    task = _task(status="completed", archive_size=None, archive_sha256=None,
                 integrity_state="unverified")
    repo.get_by_id.return_value = task

    await service.update_task(
        uuid4(),
        LogCollectTaskPatch(archive_size=1339495228, archive_sha256="a" * 64),
    )

    assert task.archive_size == 1339495228


@pytest.mark.asyncio
async def test_existing_size_refresh_not_blocked(task_service):
    """本任务已有体积时的正常刷新不属于串味。"""

    service, repo = task_service
    task = _task(status="uploading", archive_size=100, archive_sha256=None,
                 integrity_state="unverified")
    repo.get_by_id.return_value = task

    await service.update_task(uuid4(), LogCollectTaskPatch(archive_size=200))

    assert task.archive_size == 200


@pytest.mark.asyncio
async def test_verified_artifact_size_update_not_blocked(task_service):
    """已核验产物是权威事实，后续体积更新不得被拦。"""

    service, repo = task_service
    task = _task(status="completed", archive_size=None, archive_sha256=None,
                 integrity_state="verified")
    repo.get_by_id.return_value = task

    await service.update_task(uuid4(), LogCollectTaskPatch(archive_size=999))

    assert task.archive_size == 999


@pytest.mark.asyncio
async def test_first_artifact_registration_with_size_passes(task_service):
    """首次登记产物时体积是伴生事实，不能当成串味拦掉。

    P1 插件自报完成时只给 archive_path + archive_size（桥不产 sha256），
    若按"无摘要即串味"一刀切，正常任务的产物体积会被静默丢弃。
    """

    service, repo = task_service
    task = _task(
        status="uploading",
        archive_path=None,
        archive_size=None,
        object_size=None,
        archive_sha256=None,
        integrity_state="unverified",
    )
    repo.get_by_id.return_value = task

    await service.update_task(
        uuid4(),
        LogCollectTaskPatch(
            archive_path="/sf/data/local/acli/tmp/data/log_collect/Q1.zip",
            archive_size=1339495228,
        ),
    )

    assert task.archive_size == 1339495228


# ── 判据单一事实源：运行态原生 UPDATE 与 update_task 必须同判 ───────────
# Q2026120301306 现场教训：只在 update_task 加拦截无效——桥每 10 秒推一次
# runtime_state，走 put_runtime_state 的原生 UPDATE，绕过 ORM 层直接写体积。
# 数据订正后 11 分钟就被写回同一数值。因此判据必须落在 domain 层。


def test_size_only_backfill_rejects_zero_artifact_task():
    """零产物 + 无摘要 + 纯体积 + 无归属补齐 → 拦。"""

    assert is_size_only_backfill(
        incoming_size=1339495228,
        incoming_sha256=None,
        current_size=None,
        current_object_size=None,
        current_sha256=None,
        integrity_state="unverified",
        completes_artifact=False,
    )


def test_size_only_backfill_allows_zero_size_and_none():
    """没有体积或非正体积不属于串味（探测失败时的缺省值）。"""

    for size in (None, 0, -1):
        assert not is_size_only_backfill(
            incoming_size=size,
            incoming_sha256=None,
            current_size=None,
            current_object_size=None,
            current_sha256=None,
            integrity_state="unverified",
            completes_artifact=False,
        )


def test_size_only_backfill_allows_artifact_completion_in_same_write():
    """同一请求补齐归属证据时放行（正常完成登记）。"""

    assert not is_size_only_backfill(
        incoming_size=123,
        incoming_sha256=None,
        current_size=None,
        current_object_size=None,
        current_sha256=None,
        integrity_state="unverified",
        completes_artifact=True,
    )


# ── 交付路径：事实优先于计划（Q2026121400174）─────────────────────────
# 桥的 log_collect_runtime 观测协程每 10 秒把启动配置里的 upload_mode 原样
# 回传（ClassifyRuntimeFromProgress 无条件填 UploadMode）。那只是下发时的
# 计划值：P1 失败降级 P2 后，它会把平台按事实写死的 bridge_relay 覆盖回
# acli_direct，界面显示"直传"、字节却全在平台分片目录。实测该单停了 11 小时
# 仍写 acli_direct，而同批 14 单正常交付的全是 bridge_relay。


def test_delivery_mode_rejects_plan_overriding_fact():
    """迟到的 acli_direct 不得覆盖已成立的 bridge_relay。"""

    writable, reason = resolve_delivery_mode_write(
        current_mode="bridge_relay",
        incoming_mode="acli_direct",
    )

    assert not writable
    assert reason == "relay_is_fact"


def test_delivery_mode_rejects_override_after_switch_recorded():
    """降级标记已落 detail 时同样拦住计划值（当前值可能还没刷到 relay）。"""

    writable, reason = resolve_delivery_mode_write(
        current_mode="acli_direct",
        incoming_mode="acli_direct",
        switched_from="acli_direct",
    )

    assert not writable
    assert reason == "switched_recorded"


def test_delivery_mode_allows_downgrade_to_relay():
    """降级方向必须放行：P2 是平台自己执行并记账的硬事实。"""

    writable, reason = resolve_delivery_mode_write(
        current_mode="acli_direct",
        incoming_mode="bridge_relay",
    )

    assert writable
    assert reason == "fact_mode"


def test_delivery_mode_allows_unchanged_and_empty():
    """未升级/未上报不制造冲突：首次 acli_direct 与空值都照常写。"""

    assert resolve_delivery_mode_write(current_mode="acli_direct", incoming_mode="acli_direct") == (
        True,
        "no_conflict",
    )
    assert resolve_delivery_mode_write(current_mode=None, incoming_mode="acli_direct") == (
        True,
        "no_conflict",
    )
    assert resolve_delivery_mode_write(current_mode="bridge_relay", incoming_mode=None) == (False, "empty")
