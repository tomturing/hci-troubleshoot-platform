"""5888 归档件内容清单接入（record_log_server_manifest）的行为契约。

背景：P1 直传成功后 acli 立刻自删节点包，bridge 再去读只能得到
``No such file or directory``，正常交付因此被判成「包内容无法读取」。
修复后内容事实改由 5888 最终归档件的中央目录产生，本文件锁定五条边界：

1. 成功：按 log_server 来源落库，条目事实原样进入质量派生；
2. 旧版 5888（404）：不写任何负结论，只记 unsupported 并延后重试；
3. 绑定不一致：不落库、不判坏包，按退避重试；
4. 目录确实读不出来：如实落 readable=False，交给平台判 invalid；
5. 目标节点集合为 ``all`` 时跳过对账，不能凭空判缺台。
"""

from __future__ import annotations

import json
from types import SimpleNamespace

import pytest
from app.routes import log_collect as lc_route
from app.routes.log_collect import (
    _manifest_expected_hosts,
    record_log_server_manifest,
)

TASK_ID = "11111111-2222-3333-4444-555555555555"
CASE_ID = "Q2026113009001"


class _FakeDB:
    """记录 SQL 参数的最小会话；只服务 manifest_probe 的原子合并语句。"""

    def __init__(self) -> None:
        self.probes: list[dict] = []

    async def get_session(self):
        session = SimpleNamespace()

        async def _execute(_stmt, params=None):
            if isinstance(params, dict) and "probe" in params:
                self.probes.append(json.loads(params["probe"]))
            return SimpleNamespace()

        async def _commit():
            return None

        session.execute = _execute
        session.commit = _commit
        yield session


def _client(*, status=None, manifest=None):
    class _Client:
        def __init__(self) -> None:
            self.manifest_calls: list[dict] = []
            self.status_calls: list[str] = []

        async def archive_status(self, _http, _filename, *, ticket=""):
            self.status_calls.append(_filename)
            return status if status is not None else {"found": False}

        async def archive_manifest(
            self, _http, _filename, *, stored_name="", size=None, size_mode="exact", ticket=""
        ):
            self.manifest_calls.append({
                "stored_name": stored_name, "size": size, "size_mode": size_mode,
            })
            return manifest if manifest is not None else ("unsupported", {})

    return _Client()


def _manifest_payload(**overrides):
    payload = {
        "found": True,
        "status": "inspected",
        "stored_name": f"{CASE_ID}.zip",
        "size": 4096,
        "mtime": 1_700_000_000,
        "sha256": "a" * 64,
        "task_id": None,
        "readable": True,
        "reader": "zip central directory",
        "entry_count": 2,
        "entry_total_bytes": 2048,
        "entries": [
            {"name": "sp_192.168.4.233.tgz", "size": 2000, "compressed": 1900, "encrypted": True},
            {"name": "collect_record.txt", "size": 48, "compressed": 48, "encrypted": False},
        ],
        "has_encrypted": True,
        "entries_capped": False,
    }
    payload.update(overrides)
    return ("ok", payload)


@pytest.fixture()
def env(monkeypatch):
    db = _FakeDB()
    persisted: dict = {}

    async def _fake_persist(session, task, **kwargs):
        persisted.update(kwargs)
        return {"quality": "ok", "reason": "ok", "artifact_code": ""}

    async def _fake_get_task(self, _task_id):
        return {"task_id": TASK_ID, "case_id": CASE_ID, "detail": {}, "status": "completed"}

    monkeypatch.setattr(lc_route, "database_manager", db)
    monkeypatch.setattr(lc_route, "persist_artifact_manifest", _fake_persist)
    monkeypatch.setattr(lc_route.LogCollectService, "get_task", _fake_get_task)
    return SimpleNamespace(db=db, persisted=persisted)


@pytest.mark.asyncio
async def test_records_manifest_from_log_server(env):
    """成功路径：来源必须是 log_server，条目按中央目录事实原样入库。"""
    state = await record_log_server_manifest(
        _client(manifest=_manifest_payload()),
        None,
        task_id=TASK_ID,
        case_id=CASE_ID,
        stored_name=f"{CASE_ID}.zip",
        expected_size=4096,
        expected_hosts=["192.168.4.233"],
        trace_id="trace-1",
    )
    assert state == "ok"
    assert env.persisted["source"] == "log_server"
    assert env.persisted["entry_count"] == 2
    assert env.persisted["entry_total_bytes"] == 2048
    assert env.persisted["readable"] is True
    assert env.persisted["expected_hosts"] == ["192.168.4.233"]
    assert env.persisted["archive_sha256"] == "a" * 64
    assert env.db.probes[-1]["state"] == "done"


@pytest.mark.asyncio
async def test_unsupported_5888_does_not_write_negative_conclusion(env):
    """旧版 5888 返回 404：不落库、不判坏包，只延后重试。"""
    state = await record_log_server_manifest(
        _client(manifest=("unsupported", {})),
        None,
        task_id=TASK_ID,
        case_id=CASE_ID,
        stored_name=f"{CASE_ID}.zip",
        expected_size=4096,
        expected_hosts=[],
    )
    assert state == "unsupported"
    assert env.persisted == {}
    probe = env.db.probes[-1]
    assert probe["state"] == "unsupported"
    assert "next_at" in probe


@pytest.mark.asyncio
async def test_binding_mismatch_retries_without_conclusion(env):
    """归档件不是本次那一份：不落库、按退避重试，不能拿旧包背书。"""
    state = await record_log_server_manifest(
        _client(manifest=_manifest_payload(stored_name=f"{CASE_ID}-20261130101010.zip")),
        None,
        task_id=TASK_ID,
        case_id=CASE_ID,
        stored_name=f"{CASE_ID}.zip",
        expected_size=4096,
        expected_hosts=[],
    )
    assert state == "mismatch"
    assert env.persisted == {}
    probe = env.db.probes[-1]
    assert probe["state"] == "retry"
    assert probe["reason"] == "archive_binding_mismatch"


@pytest.mark.asyncio
async def test_unreadable_archive_is_persisted_as_invalid_evidence(env):
    """包在但中央目录读不出来：如实落 readable=False，由质量派生判 invalid。"""
    state = await record_log_server_manifest(
        _client(
            manifest=_manifest_payload(
                status="unreadable",
                readable=False,
                entry_count=0,
                entry_total_bytes=0,
                entries=[],
                reason="central_directory_unreadable: bad",
            )
        ),
        None,
        task_id=TASK_ID,
        case_id=CASE_ID,
        stored_name=f"{CASE_ID}.zip",
        expected_size=4096,
        expected_hosts=[],
    )
    assert state == "ok"
    assert env.persisted["readable"] is False
    assert env.persisted["entry_count"] == 0


@pytest.mark.asyncio
async def test_p1_observed_size_allows_slightly_larger_archive(env):
    """P1 的 archive_size 是采集期观测，归档件更大属于正常收尾，不能判绑定失败。"""
    state = await record_log_server_manifest(
        _client(manifest=_manifest_payload(size=4096)),
        None,
        task_id=TASK_ID,
        case_id=CASE_ID,
        stored_name=f"{CASE_ID}.zip",
        expected_size=4000,
        expected_hosts=[],
        size_mode="at_least",
    )
    assert state == "ok"
    assert env.persisted["archive_size"] == 4096


@pytest.mark.asyncio
async def test_size_resolution_skips_archive_status(env):
    """交付时已确定体积：直接按体积定位，不再先查"最新包"。

    必要性：同工单重采后规范名指向别的批次，先取最新包再比对只会拿到
    别人的 stored_name（0831 实测），体积定位才是唯一能挑回本任务包的办法。
    """
    client = _client(manifest=_manifest_payload())
    state = await record_log_server_manifest(
        client,
        None,
        task_id=TASK_ID,
        case_id=CASE_ID,
        stored_name="",
        expected_size=4096,
        expected_hosts=[],
        size_mode="exact",
    )
    assert state == "ok"
    assert client.status_calls == []
    assert client.manifest_calls[-1] == {
        "stored_name": "", "size": 4096, "size_mode": "exact",
    }


@pytest.mark.asyncio
async def test_size_mismatch_gives_up_without_conclusion(env):
    """目录里有包但体积都不匹配：本任务产物已被覆盖，留"未核验"并停止重试。

    不能退回最新一份——那会给别的批次背书，把"有疑点"换成更糟的"假绿"。
    """
    state = await record_log_server_manifest(
        _client(manifest=(
            "ok",
            {
                "found": False,
                "status": "size_mismatch",
                "filename": f"{CASE_ID}.zip",
                "size": 4096,
                "archive_count": 3,
            },
        )),
        None,
        task_id=TASK_ID,
        case_id=CASE_ID,
        stored_name="",
        expected_size=4096,
        expected_hosts=[],
        size_mode="exact",
    )
    assert state == "mismatch"
    assert env.persisted == {}
    probe = env.db.probes[-1]
    assert probe["state"] == "gave_up"
    assert probe["reason"] == "archive_size_mismatch"


def test_expected_hosts_skips_all_and_keeps_ip_snapshot():
    """``all`` 无法对账必须跳过；明确 IP 才能与 sp_<ip>.tgz 做差集。"""
    assert _manifest_expected_hosts({"ips": ["all"], "detail": {}}) == []
    assert _manifest_expected_hosts(
        {"ips": ["192.168.4.233", "192.168.4.234"], "detail": {}}
    ) == ["192.168.4.233", "192.168.4.234"]
    assert _manifest_expected_hosts(
        {"ips": ["all"], "detail": {"artifact_manifest": {"expected_hosts": ["10.0.0.1"]}}}
    ) == ["10.0.0.1"]


@pytest.mark.asyncio
async def test_reconcile_picks_size_source_and_strictness(monkeypatch):
    """补偿扫描的体积口径：5888 确认过的体积可要求相等，节点观测只能"不小于"。

    这是防"张冠李戴"的关键：同工单重采后规范名指向新批次，只有交付时确认过的
    体积能把任务与它自己的包对上；拿节点观测体积去要求相等会误伤正常收尾。
    """
    rows = [
        # P1 直传：p1_archive_check 里存着 5888 当时回报的体积 → 严格相等
        {"task_id": "t-p1", "case_id": "Q1", "archive_size": 100, "object_size": None,
         "ips": [], "detail": {}, "trace_id": "", "delivery_finished_at": None,
         "finished_at": None, "p1_verified_size": "300"},
        # P2 中继：平台对象体积是确认值 → 严格相等
        {"task_id": "t-p2", "case_id": "Q2", "archive_size": 200, "object_size": 250,
         "ips": [], "detail": {}, "trace_id": "", "delivery_finished_at": None,
         "finished_at": None, "p1_verified_size": None},
        # 只有节点采集期观测 → 只要求不小于
        {"task_id": "t-node", "case_id": "Q3", "archive_size": 400, "object_size": None,
         "ips": [], "detail": {}, "trace_id": "", "delivery_finished_at": None,
         "finished_at": None, "p1_verified_size": None},
    ]

    class _Result:
        def mappings(self):
            return self

        def all(self):
            return rows

    class _Session:
        async def execute(self, stmt, *_args, **_kwargs):
            statements.append(str(stmt))
            return _Result()

    class _DB:
        async def get_session(self):
            yield _Session()

    calls: list[dict] = []
    statements: list[str] = []

    async def _fake_record(_client, _http, **kwargs):
        calls.append(kwargs)
        return "ok"

    monkeypatch.setattr(lc_route, "database_manager", _DB())
    monkeypatch.setattr(lc_route, "record_log_server_manifest", _fake_record)
    monkeypatch.setattr(
        lc_route, "settings",
        SimpleNamespace(LOG_COLLECT_RELAY_URL="http://5888", LOG_COLLECT_RELAY_TOKEN=""),
    )

    filled = await lc_route.reconcile_log_server_manifests_once()
    assert filled == 3
    got = {call["task_id"]: (call["expected_size"], call["size_mode"]) for call in calls}
    assert got["t-p1"] == (300, "exact")
    assert got["t-p2"] == (250, "exact")
    assert got["t-node"] == (400, "at_least")
    # ``unsupported``（旧版 5888 没有端点）必须留在候选集里，靠 next_at 6 小时节流。
    # 若被 SQL 排除，5888 升级上来后没有任何轮次会回头接上这批任务。
    assert "'unsupported'" not in statements[0]
    assert "gave_up" in statements[0] and "done" in statements[0]


@pytest.mark.asyncio
async def test_size_pinned_archive_with_newer_mtime_is_accepted(env):
    """体积已精确匹配时，mtime 变新不能拦——归档被复制/搬移就会这样。

    实测（2026-11-09 磁盘事故后）：Q2026110600988 12.8GB、Q2026110601684 26GB、
    Q2026110700095 的归档 mtime 比交付晚约两天，体积却分毫不差、同工单也只有
    一个包。按 mtime 拦下只会把它们重新打回「有疑点」。
    """
    from datetime import UTC, datetime

    state = await record_log_server_manifest(
        _client(manifest=_manifest_payload(size=4096, mtime=1_800_000_000)),
        None,
        task_id=TASK_ID,
        case_id=CASE_ID,
        stored_name="",
        expected_size=4096,
        expected_hosts=[],
        size_mode="exact",
        not_after=datetime(2026, 11, 6, 17, 17, tzinfo=UTC),
    )
    assert state == "ok"
    assert env.persisted["archive_size"] == 4096
    assert env.persisted["evidence_extra"]["archive_mtime_after_delivery"] is True


@pytest.mark.asyncio
async def test_archive_newer_without_size_pin_still_blocks(env):
    """没有体积可钉时（退回最新一份），mtime 变新仍要拦：那才是真代际风险。"""
    from datetime import UTC, datetime

    state = await record_log_server_manifest(
        _client(manifest=_manifest_payload(mtime=1_800_000_000)),
        None,
        task_id=TASK_ID,
        case_id=CASE_ID,
        stored_name=f"{CASE_ID}.zip",
        expected_size=None,
        expected_hosts=[],
        not_after=datetime(2026, 11, 6, 17, 17, tzinfo=UTC),
    )
    assert state == "mismatch"
    assert env.persisted == {}
    assert env.db.probes[-1]["reason"] == "archive_binding_mismatch"
