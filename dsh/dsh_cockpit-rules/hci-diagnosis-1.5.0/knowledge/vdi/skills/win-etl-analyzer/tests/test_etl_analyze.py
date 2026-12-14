# -*- coding: utf-8 -*-
"""
etl-analyzer 的解析层 + 判据层单测。

样本由 tests/sample_etl.py 按 ETL 二进制格式手工拼装，不依赖 Windows。
覆盖：文件头元信息、进程/线程/磁盘/镜像/ETW 解析、三类卡慢判据、
以及"没数据时降级而非误报"这一关键契约。
"""
import os
import sys

import pytest

_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, _HERE)
sys.path.insert(0, os.path.join(os.path.dirname(_HERE), "scripts"))

pytest.importorskip("etl.etl", reason="需要 etl-parser")

from sample_etl import build_sample_etl          # noqa: E402
from etl_reader import read_etl                   # noqa: E402
from etl_analyze import analyze                   # noqa: E402


@pytest.fixture
def etl_path(tmp_path):
    def _make(scenario):
        p = str(tmp_path / f"{scenario}.etl")
        build_sample_etl(p, scenario)
        return p
    return _make


def _by_id(result):
    return {c["id"]: c for c in result["causes"]}


# ---------------- 解析层 ----------------

def test_header_metadata(etl_path):
    agg = read_etl(etl_path("noise"))
    assert agg.session_name == "WPRSession"
    assert agg.perf_freq == 10_000_000
    assert agg.num_processors == 8
    assert agg.duration_s == pytest.approx(10.0, abs=0.1)
    assert agg.start_time_utc.isoformat() == "2026-01-01T08:00:00+00:00"


def test_process_parsing(etl_path):
    agg = read_etl(etl_path("noise"))
    names = {p["name"] for p in agg.processes.values()}
    assert "SangforCSClient.exe" in names
    assert "explorer.exe" in names
    # DCStart 记录的进程应标记为跟踪前已存在
    shell = next(p for p in agg.processes.values() if p["name"] == "SangforCSClient.exe")
    assert shell["pre_existing"] is True
    assert shell["command_line"] == "-silent"


def test_thread_parsing(etl_path):
    agg = read_etl(etl_path("noise"))
    assert len(agg.threads) == 41
    assert agg.threads_per_pid[2000] == 40


def test_no_unparsed_records(etl_path):
    """样本里的每一类记录都必须被完整认识——有未解析项说明结构布局写错了。"""
    for sc in ("slow_disk", "noise", "crash_exit"):
        agg = read_etl(etl_path(sc))
        assert agg.unparsed_records == {}, f"{sc}: {agg.unparsed_records}"


# ---------------- 判据层 ----------------

def test_disk_io_evidence_is_real(etl_path):
    """C01 不能用「慢 IO 占比」判定——WPR 的 DiskIO profile 只记录超过阈值的
    IO，该占比在任何有效抓包里都接近 100%，据此判会必然误报。
    判据改为 IOPS + 写放大；这里验证证据仍取自真实读数。"""
    agg = read_etl(etl_path("slow_disk"))
    res = analyze(agg)
    c01 = _by_id(res)["C01"]
    assert agg.disk_io_slow == 50
    assert agg.disk_io_total_bytes == 200 * 65536 + 30 * 4096
    joined = " ".join(c01["evidence"])
    assert "230 次" in joined
    assert "MiB" in joined


def test_write_heavy_marks_not_verified(etl_path):
    """该样本读少写多但只持续 2s，IOPS 很高；判据同时要求写为主，
    因此验证"写读比"进入了证据。"""
    res = analyze(read_etl(etl_path("slow_disk")))
    joined = " ".join(_by_id(res)["C01"]["evidence"])
    assert "写/读次数比" in joined


def test_no_io_degrades_not_false_positive(etl_path):
    """没有 IO 数据时必须 degraded，绝不能报 verified。"""
    agg = read_etl(etl_path("noise"))
    res = analyze(agg)
    c01 = _by_id(res)["C01"]
    assert c01["status"] == "degraded"
    assert "无磁盘 IO" in c01["desc"]
    assert res["verified_count"] == 0


def test_crash_exit_detected(etl_path):
    agg = read_etl(etl_path("crash_exit"))
    res = analyze(agg)
    c02 = _by_id(res)["C02"]
    assert c02["status"] == "verified"
    assert any("0xC0000005" in e for e in c02["evidence"])


def test_normal_process_not_flagged(etl_path):
    res = analyze(read_etl(etl_path("noise")))
    assert _by_id(res)["C02"]["status"] == "ok"


def test_image_load_watch_module(etl_path):
    res = analyze(read_etl(etl_path("noise")))
    c04 = _by_id(res)["C04"]
    joined = " ".join(c04["evidence"])
    assert "spice.dll" in joined and "vdiagent.dll" in joined


def test_etw_provider_counted(etl_path):
    agg = read_etl(etl_path("noise"))
    assert agg.etw_events == 1
    assert list(agg.etw_providers)[0].startswith("{C2B1A5D8-")


def test_trace_summary_fields(etl_path):
    res = analyze(read_etl(etl_path("slow_disk")))
    t = res["trace"]
    assert t["session"] == "WPRSession"
    assert t["process_count"] == 4
    assert t["disk_io_events"] == 230
    assert t["num_processors"] == 8


def test_status_vocabulary(etl_path):
    """status 只能是 verified/degraded/ok，与 SKILL-conventions 一致。"""
    for sc in ("slow_disk", "noise", "crash_exit"):
        res = analyze(read_etl(etl_path(sc)))
        assert res["status"] in ("ok", "degraded", "error")
        for c in res["causes"]:
            assert c["status"] in ("verified", "degraded", "ok")
            assert c["id"] and c["group"] and c["desc"]
            assert isinstance(c["evidence"], list)
            