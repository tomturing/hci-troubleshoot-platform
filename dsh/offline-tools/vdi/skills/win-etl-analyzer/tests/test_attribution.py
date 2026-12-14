# -*- coding: utf-8 -*-
"""
资源归因层单测：CPU / 内存 / 磁盘 / UI 四个维度。

重点验证的不是"数值好看"，而是三个契约：
  1. 没数据时必须 degraded，不能编造 top 列表；
  2. 抓包工具自身（WPRUI/xperf）不能出现在业务 CPU 归因里；
  3. 归因依据必须写清来源，且内存维度不能把"事件数"说成"占用字节"。
"""
import os
import sys

import pytest

_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, _HERE)
sys.path.insert(0, os.path.join(os.path.dirname(_HERE), "scripts"))

from etl_reader import EtlAggregate  # noqa: E402
import etl_attribution as A       # noqa: E402


def _agg_with(**facts):
    agg = EtlAggregate("/nonexistent.etl")
    for k, v in facts.items():
        setattr(agg, k, v)
    return agg


def _register(agg, pid, name):
    agg.processes[pid] = {
        "pid": pid, "name": name, "parent_pid": 0, "command_line": None,
        "start_rel": None, "pre_existing": True, "exit_status": None,
    }


# ---------------- CPU ----------------

def test_cpu_no_stackwalk_degrades():
    res = A.attribute_cpu(_agg_with(cpu_samples_per_pid={}))
    assert res["status"] == "degraded"
    assert "StackWalk" in res["reason"]
    assert res["top"] == []


def test_cpu_ranks_and_computes_share():
    agg = _agg_with(cpu_samples_per_pid={100: 60, 200: 30, 0: 10},
                    cpu_samples_per_tid={})
    _register(agg, 100, "client.exe")
    _register(agg, 200, "other.exe")
    res = A.attribute_cpu(agg)
    assert res["status"] == "ok"
    assert res["total_samples"] == 100
    assert res["idle_share_pct"] == 10.0
    assert res["top"][0]["name"] == "client.exe"
    assert res["top"][0]["share_pct"] == 60.0


def test_cpu_excludes_capture_tool():
    """抓包工具自身消耗大，但绝不能当成业务 CPU 热点。"""
    agg = _agg_with(cpu_samples_per_pid={10: 50, 20: 50},
                    cpu_samples_per_tid={})
    _register(agg, 10, "WPRUI.exe")
    _register(agg, 20, "client.exe")
    res = A.attribute_cpu(agg)
    names = [p["name"] for p in res["top"]]
    assert "WPRUI.exe" not in names
    assert names[0] == "client.exe"
    assert res["excluded_capture_tools"][0]["name"] == "WPRUI.exe"
    # 分母是全部采样点，含被抓包工具占掉的那部分
    assert res["excluded_share_pct"] == 50.0
    assert res["top"][0]["share_pct"] == 50.0


def test_cpu_reports_unnamed_share():
    """进程生命周期事件不全时，必须如实报出无法归因的比例。"""
    agg = _agg_with(cpu_samples_per_pid={100: 50, 999: 50},
                    cpu_samples_per_tid={})
    _register(agg, 100, "client.exe")
    res = A.attribute_cpu(agg)
    assert res["unnamed_samples_pct"] == 50.0
    assert "未记录进程名" in res["note"]


def test_cpu_hot_thread_resolved():
    agg = _agg_with(cpu_samples_per_pid={100: 10},
                    cpu_samples_per_tid={555: 7, 556: 3})
    _register(agg, 100, "client.exe")
    agg.threads = {555: {"tid": 555, "pid": 100}, 556: {"tid": 556, "pid": 100}}
    res = A.attribute_cpu(agg)
    assert res["top"][0]["hot_thread"] == {"tid": 555, "samples": 7}


# ---------------- 内存 ----------------

def test_memory_no_data_degrades():
    res = A.attribute_memory(_agg_with(memory_events_per_pid={}))
    assert res["status"] == "degraded"
    assert res["top"] == []


def test_memory_states_it_is_event_count_not_bytes():
    agg = _agg_with(memory_events_per_pid={100: 80, 200: 20})
    _register(agg, 100, "client.exe")
    _register(agg, 200, "other.exe")
    res = A.attribute_memory(agg)
    assert res["total_events"] == 100
    assert res["top"][0]["share_pct"] == 80.0
    # 不能让人误以为这是内存占用量
    assert "不是内存占用字节数" in res["note"]


# ---------------- 磁盘 ----------------

def test_disk_no_data_degrades():
    res = A.attribute_disk(_agg_with(disk_per_pid={}))
    assert res["status"] == "degraded"
    assert res["top"] == []


def test_disk_ranked_by_bytes_with_human_size():
    agg = _agg_with(disk_per_pid={
        100: {"events": 10, "bytes": 4 * 1024 ** 2, "reads": 2, "writes": 8},
        200: {"events": 5, "bytes": 1024, "reads": 1, "writes": 4},
    })
    _register(agg, 100, "client.exe")
    _register(agg, 200, "other.exe")
    res = A.attribute_disk(agg)
    assert res["top"][0]["name"] == "client.exe"
    assert res["top"][0]["bytes_human"] == "4.0 MiB"
    assert res["top"][0]["writes"] == 8
    assert res["total_events"] == 15


# ---------------- UI ----------------

def test_ui_always_degrades_with_capture_advice():
    """内核分组里没有帧耗时信息，只能明确报缺数据并给出补抓命令。"""
    res = A.attribute_ui(_agg_with(group_counts={24: 1000}))
    assert res["status"] == "degraded"
    assert any("wpr" in h for h in res["how_to_capture"])
    assert res["top"] == []


# ---------------- 模块 ----------------

def test_modules_lists_only_vdi_hits():
    agg = _agg_with(images_per_pid={
        100: {"spice.dll", "kernel32.dll", "libuvc.dll", "ntdll.dll"},
    })
    res = A.attribute_modules(agg)
    assert res["status"] == "ok"
    assert "spice.dll" in res["vdi_modules"]
    assert "libuvc.dll" in res["vdi_modules"]
    assert "kernel32.dll" not in res["vdi_modules"]


def test_modules_no_image_degrades():
    res = A.attribute_modules(_agg_with(images_per_pid={}))
    assert res["status"] == "degraded"


# ---------------- 汇总 ----------------

def test_attribute_all_has_four_dimensions():
    agg = _agg_with(cpu_samples_per_pid={}, memory_events_per_pid={},
                    disk_per_pid={}, images_per_pid={})
    res = A.attribute_all(agg)
    assert set(res) == {"cpu", "memory", "disk", "ui", "modules"}
    for dim in ("cpu", "memory", "disk", "ui", "modules"):
        assert res[dim]["status"] in ("ok", "degraded")