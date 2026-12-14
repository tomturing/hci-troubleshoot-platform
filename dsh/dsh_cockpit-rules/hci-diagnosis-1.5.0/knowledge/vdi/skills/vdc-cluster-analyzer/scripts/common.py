#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""vdc-cluster-analyzer common.py — thin shim over the shared analyzer library.

All logic lives in ``skills/_shared/vdi_log_common.py``; the verification loop
in ``skills/_shared/analyzer_runner.py``. This file declares only
vdc-cluster-analyzer-specific data and re-exports the shared API so ``import common``
keeps working for this SKILL's ``analyze.py`` and tests.
"""

import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
_SHARED = os.path.abspath(os.path.join(_HERE, os.pardir, os.pardir, "_shared"))
if _SHARED not in sys.path:
    sys.path.insert(0, _SHARED)

from vdi_log_common import build_api, KNOWN_TERMINAL_TYPES  # noqa: E402

LOG_KINDS = {
    'client_log': (
        '终端日志',
        'client_log',
        'client_logs',
        'client_log_path',
        'client_log_dir',
        'vdishell_log',
        'easyconnect_log',
        'vdi_client_log',
        'sdxc_client_log',
    ),
    'tcagent_log': (
        '终端agent日志',
        'tcagent_log',
        'tcagent_logs',
        'tcagent_log_path',
        'tcagent_log_dir',
        'agent_log',
        'agent_logs',
        'agent_log_path',
        'agent_log_dir',
        'ecagent_log',
        'adesk_agent_log',
        'sdxc_agent_log',
    ),
    'system_log': (
        'system_log',
        'system_logs',
        'system_log_path',
        'system_log_dir',
        'messages',
        'syslog',
        'system.log',
        'logcat',
        'locat',
    ),
    'vdc_log': (
        'vdc日志',
        'vdc_log',
        'vdc_logs',
        'vdc_log_path',
        'vdc_log_dir',
        '集群日志',
        'cluster_log',
        'cluster_log_path',
        'cluster_log_dir',
        'clusterd_log',
        'clusterd_log_path',
        'ctrlmod_log',
        'mod_twf_cluster_log',
        'auth_servlet_log',
        'tcmgrd_log',
        'apache_log',
        'nginx_log',
        'tc_startup_log',
    ),
    'qemu_log': (
        'qemu日志',
        'qemu_log',
        'qemu_logs',
        'qemu_log_path',
        'spice_server_log',
        'spice_log',
        'spice-server_log',
    ),
    'rcserver_log': (
        'rcserver_log',
        'winserver_logs',
        'winserver_log_path',
        'winserver_log_dir',
        'app_shell_log',
        'app_shell',
        'srap_worker_log',
        'rapp_agent_log',
        'sdxhost_log',
        'sfupm_log',
        'winserver_log',
    ),
    'kernel_log': (
        'kernel_log',
        'kernel_logs',
        'kmsg',
        'dmesg',
        'kern.log',
    ),
}

LOG_KIND_FILENAMES = {
    'client_log': (
        '*.log',
        'client*.log',
        'sdxc_client*.log',
        'vdishell*.log',
        'easyconnect*.log',
        'logcat*.txt',
        'last_logcat*.txt',
    ),
    'tcagent_log': (
        'agent*.log',
        'tcagent*.log',
        'ecagent*.log',
        'adesk_agent*.log',
        'sdxc_agent*.log',
    ),
    'system_log': (
        'system*.log',
        'messages',
        'syslog',
        'system.log',
        'kern.log',
        'dumpsys_*.txt',
        'prop.txt',
        'sysinfo.txt',
    ),
    'vdc_log': (
        # VDC 集群专项分析只关注集群相关证据，避免贪婪 `*.log` 扫描整个 sf/log
        # 树（php.log/upgrade.log 等可达数十 MB，既慢又与集群无关）。
        # 集群核心日志：
        'clusterd.log',
        'ctrlmod.log',
        'api-agent.log',
        'agent.log',
        'health.log',
        # 集群子目录日志（cluster/agent、cluster/server、cluster/fullsync）：
        'api-agent*.log',
        'agent*.log',
        'health*.log',
        'fullsync*.log',
        'cluster*.log',
        # 黑匣子集群信息：ipvsadm -L 权重/连接数、cluster_node 角色、cluster_exec。
        # 这些文件无 `.log` 后缀，按确切 basename 匹配（os.walk 只列文件，不会
        # 把同名目录混进来）。
        'cluster',
        'cluster_node',
        'cluster_exec',
        'cluster_service',
        'vtp_status',
        'appversion',
    ),
    'qemu_log': (
        'qemu*.log',
        'spice*.log',
    ),
    'rcserver_log': (
        'winserver*.log',
        'app_shell*.log',
        'srap*.log',
        'rapp*.log',
        'sdxhost*.log',
        'sfupm*.log',
        'app_agent*.log',
        'vdagent*.log',
        'rvlagent*.log',
        'app_xagent*.log',
    ),
    'kernel_log': (
        'kmsg',
        'dmesg',
        'kern.log',
        'kernel*.log',
        'dmesg*.txt',
    ),
}

LOG_KIND_TO_PLATFORM = {
    'client_log': 'terminal',
    'tcagent_log': 'terminal',
    'system_log': 'terminal',
    'vdc_log': 'vdc',
    'qemu_log': 'qemu',
    'rcserver_log': 'agent',
    'kernel_log': 'terminal',
}

DEFAULT_LOG_FILENAMES = (
    ".log", ".txt", "_log", "error_log", "messages", "syslog", "system.log",
)

CONFIG = {
    "ctx_mode": "flat",
    "path_key": "log_path",
    "text_key": "hit_line",
    "emit_indent": 2,
    "degraded_preset": {"verified": None, "evidence": []},
    "terminal_check": "known_set",
    "log_kinds": LOG_KINDS,
    "log_kind_filenames": LOG_KIND_FILENAMES,
    "log_kind_to_platform": LOG_KIND_TO_PLATFORM,
    "known_terminal_types": KNOWN_TERMINAL_TYPES,
    "default_log_filenames": DEFAULT_LOG_FILENAMES,
}

globals().update(build_api(CONFIG))


if __name__ == "__main__":
    _results = _selftest()
    _failed = [label for label, ok in _results if not ok]
    print(emit_json({
        "command": "_selftest",
        "status": "ok" if not _failed else "degraded",
        "passed": len(_results) - len(_failed),
        "failed": len(_failed),
        "failures": _failed,
    }))
    sys.exit(0 if not _failed else 1)