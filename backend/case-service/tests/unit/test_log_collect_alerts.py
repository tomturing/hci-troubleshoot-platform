"""采集告警抽取的对抗性单测：噪音不误报、真告警不漏报、合并幂等。"""

from __future__ import annotations

from app.domain.log_collect_alerts import (
    CODE_IO,
    CODE_PACKAGE_FAILED,
    CODE_PARTIAL,
    COLLECTION_LOG_SUFFIX,
    extract_collect_alerts,
    is_collect_alert_source,
    merge_collect_alerts,
    primary_collect_alert,
)

PATH = "/sf/log/today/acli/plugins/log_collect/collection_log.log"
TRACE = "lc-Q2026112300867-1795417871054"


def test_source_whitelist_only_collection_log():
    assert is_collect_alert_source(PATH) is True
    assert is_collect_alert_source("/sf/log/today/acli/acli.log") is False
    assert is_collect_alert_source("/sf/log/today/acli/cmd_output/dmesg.log") is False
    assert is_collect_alert_source("") is False


def test_eio_is_promoted_to_io_code_with_evidence():
    content = (
        "2026-11-23 15:12:04,150 - single_collect.py[line:265] - ERROR: "
        "failed add /sf/etc/halt.d/K25filebeat to tar, error: file: ... not exists\n"
        "2026-11-23 15:12:23,893 - single_collect.py[line:265] - ERROR: "
        "failed add /sf/etc/isv-guide/version1.0/uinfor/certificate.png to tar, "
        "error: [Errno 5] Input/output error\n"
    )
    alerts = extract_collect_alerts(PATH, content, trace_id=TRACE, node_ip="10.30.2.35")
    assert [a["code"] for a in alerts] == [CODE_PARTIAL, CODE_IO]
    eio = alerts[1]
    assert eio["file"] == "/sf/etc/isv-guide/version1.0/uinfor/certificate.png"
    assert "Errno 5" in eio["line"]
    assert eio["trace_id"] == TRACE and eio["node_ip"] == "10.30.2.35"
    assert primary_collect_alert({"collect_alerts": alerts})["code"] == CODE_IO


def test_benign_noise_is_ignored():
    content = "\n".join(
        [
            "ERROR: 2026/11/23 15:11:30 cmd.go:35: [SF_DCODE 0x000008042DFF0008] command failed: exit status 1",
            "WARNING: built_in_plugin.go:70: HCI not update, skipping initialization",
            "INFO: get_gpuinfo.py: run command ... code: 1, error: No such file or directory",
            "failed add /sf/etc/x to tar, error: permission denied",  # 非本规则覆盖的原因
        ]
    )
    assert extract_collect_alerts(PATH, content) == []


def test_non_collection_source_yields_no_alert_even_with_eio():
    content = "failed add /x to tar, error: [Errno 5] Input/output error"
    assert extract_collect_alerts("/sf/log/today/acli/acli.log", content) == []


def test_merge_replaces_same_source_and_dedups():
    old = [
        {"code": CODE_IO, "source": PATH, "file": "/stale.png", "line": "old"},
        {"code": CODE_PARTIAL, "source": PATH, "file": "/gone", "line": "old"},
    ]
    fresh = [{"code": CODE_IO, "source": PATH, "file": "/new.png", "line": "new"}]
    merged = merge_collect_alerts(old, fresh, source=PATH)
    assert len(merged) == 1
    assert merged[0]["file"] == "/new.png"


def test_merge_keeps_other_sources_and_is_bounded():
    other = {"code": CODE_PARTIAL, "source": "/other/collect.log", "file": "/a"}
    existing = [other] + [
        {"code": CODE_PARTIAL, "source": PATH, "file": f"/f{i}"} for i in range(30)
    ]
    merged = merge_collect_alerts(existing, [], source=PATH)
    assert other in merged
    assert len(merged) <= 20


def test_merge_keeps_package_failed_from_other_node():
    """跨节点不得互相覆盖（Q2026120301306 / 20a94352 丢 003 的真实机制）。

    采集日志在每台节点上的**路径完全相同**。早先只用 source 圈定替换范围，
    后上报的节点会把先上报节点的告警整体抹掉：
    节点 .230 打包失败（003）先到 → 节点 .238 只有 002 后到 → 003 消失，
    「一个包都没有」被降级成「包能用但缺几个文件」，客户因此不去重采。
    """
    first = merge_collect_alerts(
        None,
        [{"code": CODE_PACKAGE_FAILED, "source": PATH, "node_ip": "192.168.10.230", "file": "/x.zip"}],
        source=PATH,
        node_ip="192.168.10.230",
    )
    merged = merge_collect_alerts(
        first,
        [{"code": CODE_PARTIAL, "source": PATH, "node_ip": "192.168.10.238", "file": "/y"}],
        source=PATH,
        node_ip="192.168.10.238",
    )

    codes = {item["code"] for item in merged}
    assert CODE_PACKAGE_FAILED in codes
    assert CODE_PARTIAL in codes
    assert {item["node_ip"] for item in merged} == {"192.168.10.230", "192.168.10.238"}
    # 跨节点保留后，最严重的那条仍必须被选为客户侧首因。
    assert primary_collect_alert({"collect_alerts": merged})["code"] == CODE_PACKAGE_FAILED


def test_merge_replaces_only_same_node_on_recollect():
    """同一节点重采仍要被替换，否则干净重采后旧告警永久残留。"""
    old = [
        {"code": CODE_PACKAGE_FAILED, "source": PATH, "node_ip": "10.0.0.1", "file": "/x.zip"},
        {"code": CODE_PARTIAL, "source": PATH, "node_ip": "10.0.0.2", "file": "/y"},
    ]
    merged = merge_collect_alerts(old, [], source=PATH, node_ip="10.0.0.1")

    assert [item["node_ip"] for item in merged] == ["10.0.0.2"]


def test_bound_never_drops_package_failed_behind_noise():
    """有界截断必须先保严重告警，不能按到达顺序丢头部。

    合并修对之后，截断仍可能把 003 挤掉：003 先到、随后多台节点各报一批
    002，``alerts[-20:]`` 只留尾部，003 消失、首因退回 002，严重性降级
    又从截断处漏回来。这里用 5 节点 × 7 条 002 复现该形态。
    """
    merged = merge_collect_alerts(
        None,
        [{"code": CODE_PACKAGE_FAILED, "source": PATH, "node_ip": "10.0.0.1", "file": "/x.zip"}],
        source=PATH,
        node_ip="10.0.0.1",
    )
    for node in range(5):
        fresh = [
            {"code": CODE_PARTIAL, "source": PATH, "node_ip": f"10.0.0.{node + 2}", "file": f"/f{node}_{i}"}
            for i in range(7)
        ]
        merged = merge_collect_alerts(merged, fresh, source=PATH, node_ip=f"10.0.0.{node + 2}")

    assert len(merged) == 20
    assert {item["code"] for item in merged} == {CODE_PACKAGE_FAILED, CODE_PARTIAL}
    assert primary_collect_alert({"collect_alerts": merged})["code"] == CODE_PACKAGE_FAILED


def test_primary_is_none_without_alerts():
    assert primary_collect_alert({}) is None
    assert primary_collect_alert({"collect_alerts": "not-a-list"}) is None
    assert COLLECTION_LOG_SUFFIX.endswith("collection_log.log")


# ── 打包阶段写盘失败（Q2026120301306）──────────────────────────────────────
# 真实日志形态：打包返回 14（ZE_WRITE），error 字段为空（stderr 未捕获），
# 随后 chmod 报 cannot access，最后插件仍打印 `cluster task collect success!`。
ZIP_FAILURE_LOG = "\n".join(
    [
        "2026-12-03 16:17:34,455 - single_collect.py[line:265] - ERROR: "
        "failed add /sf/etc/halt.d/K25filebeat to tar, error: file: "
        "/sf/etc/halt.d/K25filebeat -> /sf/etc/init.d/filebeat not exists",
        "2026-12-03 16:36:10,730 - sfd_main.py[line:698] - INFO: use zip compress dir: "
        "/sf/data/local/acli/tmp/data/log_collect/Q2026120301306, code: 14, error:",
        "2026-12-03 16:36:12,786 - sfd_main.py[line:855] - INFO: change result permission, "
        "cmd: chmod 777 '/sf/data/local/acli/tmp/data/log_collect', code: 0, out: , error:",
        "2026-12-03 16:36:12,789 - sfd_main.py[line:859] - INFO: change result permission, "
        "cmd: chmod 777 '/sf/data/local/acli/tmp/data/log_collect/Q2026120301306.zip', "
        "code: 1, out: , error: chmod: cannot access "
        "`/sf/data/local/acli/tmp/data/log_collect/Q2026120301306.zip': "
        "No such file or directory",
        "2026-12-03 16:36:12,831 - sfd_main.py[line:884] - INFO: cluster task collect success!",
    ]
)


def test_zip_failure_is_detected_with_exit_code_semantics():
    """打包失败必须能被云端从节点日志里识别出来，且带上退出码含义。"""
    alerts = extract_collect_alerts(PATH, ZIP_FAILURE_LOG, trace_id=TRACE, node_ip="192.168.10.230")
    assert alerts, "zip 打包失败不能被静默忽略"
    assert all(a["code"] == CODE_PACKAGE_FAILED for a in alerts)
    first = alerts[0]
    assert first["exit_code"] == 14
    assert "ZE_WRITE" in first["line"]
    # stderr 未捕获这件事本身也要留档，否则事后会以为"没有错误信息"
    assert "未捕获 stderr" in first["line"]


def test_zip_failure_keeps_tail_stderr_when_adding_list_is_long():
    """长 adding 列表不得把行尾真实死因挤出 500 字符证据窗口（Q2026122101095）。"""
    adding = " | ".join(f"adding: sp_192_168_0_{i}.tgz (deflated 1%)" for i in range(40))
    raw = (
        "2026-12-24 14:59:54,401 - sfd_main.py[line:882] - INFO: use zip compress dir: "
        "/sf/data/local/acli/tmp/data/log_collect/Q2026122200002, code: 14, error: [stdout] "
        f"{adding} | zip I/O error: No space left on device | "
        "zip error: Output file write failure (write error on zip file) |"
    )
    assert len(raw) > 500
    alerts = extract_collect_alerts(PATH, raw, trace_id=TRACE, node_ip="172.28.25.2")
    assert len(alerts) == 1
    assert alerts[0]["code"] == CODE_PACKAGE_FAILED
    assert alerts[0]["exit_code"] == 14
    assert "use zip compress dir" in alerts[0]["line"]
    assert "No space left on device" in alerts[0]["line"]
    assert "Output file write failure" in alerts[0]["line"]
    assert "ZE_WRITE" in alerts[0]["line"]
    assert len(alerts[0]["line"]) <= 500


def test_zip_failure_suppresses_partial_file_alert():
    """包都没生成时，不能说「本次日志仍可使用」——逐文件的 002 必须让位。"""
    alerts = extract_collect_alerts(PATH, ZIP_FAILURE_LOG)
    assert CODE_PARTIAL not in [a["code"] for a in alerts]


# ── 打包超时被误判为写盘失败（Q2026121000717）──────────────────────────────
# 真实日志：zip 跑满插件的 1000 秒超时被 SIGTERM 杀掉（code 143），
# 插件紧接着 chmod 报 cannot access，但包在 5 秒后照样落盘 25 GB、可读。
TIMEOUT_ZIP_LOG = "\n".join(
    [
        "2026-12-10 14:02:31,380 - sfd_main.py[line:603] - INFO: merge cluster collect list have been executed",
        "2026-12-10 14:19:11,384 - common.py[line:283] - ERROR: Command "
        "'zip -rmjP*** /sf/data/local/acli/tmp/data/log_collect/Q2026121000717.zip "
        "/sf/data/local/acli/tmp/data/log_collect/Q2026121000717' timed out after 1000 seconds",
        "2026-12-10 14:19:11,384 - sfd_main.py[line:698] - INFO: use zip compress dir: "
        "/sf/data/local/acli/tmp/data/log_collect/Q2026121000717, code: 143, error: timeout terminated",
        "2026-12-10 14:19:13,790 - sfd_main.py[line:859] - INFO: change result permission, "
        "cmd: chmod 777 '/sf/data/local/acli/tmp/data/log_collect/Q2026121000717.zip', "
        "code: 1, out: , error: chmod: cannot access "
        "`/sf/data/local/acli/tmp/data/log_collect/Q2026121000717.zip': No such file or directory",
        "2026-12-10 14:19:14,023 - sfd_main.py[line:884] - INFO: cluster task collect success!",
    ]
)


def test_zip_timeout_is_not_treated_as_package_failure():
    """超时/信号退出只记录中断事实，不能据此断言"包未生成"。

    Q2026121000717 的 zip 143 之后包照样落盘并可读；把它判成"写盘空间
    不足、请重采"会掩盖真正的交付故障（客户机磁盘满、节点断连）。
    """
    alerts = extract_collect_alerts(PATH, TIMEOUT_ZIP_LOG, trace_id=TRACE, node_ip="172.16.9.39")
    zip_alerts = [a for a in alerts if a.get("exit_code") is not None]
    assert len(zip_alerts) == 1
    assert zip_alerts[0]["code"] == CODE_PACKAGE_FAILED
    assert zip_alerts[0]["exit_code"] == 143
    assert zip_alerts[0]["interrupted"] is True
    assert "SIGTERM" in zip_alerts[0]["line"]


def test_zip_timeout_does_not_suppress_partial_alert():
    """超时不证明零产物，逐文件告警不能被当成"包没生成"一起清掉。"""
    content = (
        "2026-12-10 14:01:00,000 - single_collect.py[line:265] - ERROR: "
        "failed add /sf/etc/halt.d/K25filebeat to tar, error: file: "
        "/sf/etc/halt.d/K25filebeat -> /sf/etc/init.d/filebeat not exists\n" + TIMEOUT_ZIP_LOG
    )
    alerts = extract_collect_alerts(PATH, content)
    assert CODE_PARTIAL in [a["code"] for a in alerts]


def test_zip_write_failure_still_marked_as_package_failure():
    """对抗审查：放宽超时码不能把真正的写盘失败（14）一起放行。"""
    alerts = extract_collect_alerts(PATH, ZIP_FAILURE_LOG)
    zip_alerts = [a for a in alerts if a.get("exit_code") is not None]
    assert len(zip_alerts) == 1
    assert zip_alerts[0]["exit_code"] == 14
    assert zip_alerts[0]["interrupted"] is False
    assert CODE_PARTIAL not in [a["code"] for a in alerts]


def test_successful_zip_is_not_an_alert():
    ok = "\n".join(
        [
            "2026-12-03 16:36:10,730 - sfd_main.py[line:698] - INFO: "
            "use zip compress dir: /sf/data/x/Q1, code: 0, error:",
            "2026-12-03 16:36:12,789 - sfd_main.py[line:859] - INFO: "
            "chmod 777 '/sf/data/x/Q1.zip', code: 0, out: , error:",
        ]
    )
    assert extract_collect_alerts(PATH, ok) == []


def test_primary_prefers_package_failure_over_partial():
    alerts = [
        {"code": CODE_PARTIAL, "source": PATH, "file": "/a"},
        {"code": CODE_IO, "source": PATH, "file": "/b"},
        {"code": CODE_PACKAGE_FAILED, "source": PATH, "file": "/c"},
    ]
    assert primary_collect_alert({"collect_alerts": alerts})["code"] == CODE_PACKAGE_FAILED
