# -*- coding: utf-8 -*-
"""
针对真实 WPR ETL 的回归测试。

合成样本验证不了真实文件的两个关键特性：
  1. TimeZoneInformation 的 name 是**变长** UTF-16，etl-parser 按定长 64 字节
     解会让 BootTime/PerfFreq/StartTime 整体错位（PerfFreq 读成 2.8e18 之类）；
  2. 文件可达数 GB，逐条 ChunkParser 全量解析会 OOM / 跑上小时级。

这些用例只在真实样本存在时运行，缺失则跳过（CI 环境通常没有）。
"""
import os

import pytest

_SAMPLE = "/home/sangfor/data/logs/wpr/DESKTOP-TS9P55F.10-28-2026.14-46-21.etl"

pytestmark = pytest.mark.skipif(
    not os.path.exists(_SAMPLE), reason="真实 ETL 样本不存在"
)

import sys  # noqa: E402

_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(_HERE), "scripts"))

pytest.importorskip("etl.etl", reason="需要 etl-parser")

from etl_reader import read_etl, _read_header_mof, _Observer, EtlAggregate  # noqa: E402
from etl_analyze import analyze  # noqa: E402


def test_header_not_shifted_by_variable_tzi():
    """TimeZone 名是变长字符串，头部三连 i64 必须落在合理值上。"""
    agg = EtlAggregate(_SAMPLE)
    _Observer(agg).read_header(_read_header_mof(_SAMPLE))
    assert agg.perf_freq == 10_000_000            # 10MHz，不是垃圾大数
    assert agg.num_processors == 12
    assert agg.cpu_speed_mhz == 2208
    assert agg.pointer_size == 8
    assert agg.start_time_utc is not None
    assert 2020 <= agg.start_time_utc.year <= 2035


def test_header_reports_real_event_loss():
    """该样本实际丢了 300 万+ 事件，是数据质量问题，必须如实读出。"""
    agg = EtlAggregate(_SAMPLE)
    _Observer(agg).read_header(_read_header_mof(_SAMPLE))
    assert agg.events_lost > 1_000_000


def test_streaming_partial_read_is_bounded():
    """只读少量 chunk 时必须很快返回，且不加载整个文件。"""
    import time
    t0 = time.time()
    agg = read_etl(_SAMPLE, max_chunks=200)
    elapsed = time.time() - t0
    assert agg.chunks_read <= 201
    assert elapsed < 60, f"200 chunks 用了 {elapsed:.1f}s，流式读取失效"
    assert agg.perf_freq == 10_000_000


def test_group_distribution_identifies_workload():
    """分组计数能区分这个 trace 的主体（CPU 调度类），这是 C06 的依据。"""
    agg = read_etl(_SAMPLE, max_chunks=500)
    assert agg.group_counts, "未统计到任何分组"
    top = max(agg.group_counts.items(), key=lambda x: x[1])[0]
    assert top in (24, 15, 14, 2), f"意外的头部group: {top}"


def test_analyze_does_not_false_positive_on_disk():
    """该 trace 的 DiskIO 全部是超阈值 IO（WPR 特性），不能据此判磁盘为根因。"""
    agg = read_etl(_SAMPLE, max_chunks=2000)
    res = analyze(agg)
    c01 = next(c for c in res["causes"] if c["id"] == "C01")
    # 要么 degraded（无数据），要么必须是基于 IOPS/写放大的判断，不能凭慢 IO 占比
    if c01["status"] == "verified":
        assert "频次高且写为主" in c01["desc"]
    joined = " ".join(c01["evidence"])
    assert "次/秒" in joined or "无磁盘 IO" in joined
    