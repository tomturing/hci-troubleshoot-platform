#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""vdi-win-boot-repair common.py — thin shim over the shared analyzer library.

All logic lives in ``skills/_shared/vdi_log_common.py``; the verification loop
in ``skills/_shared/analyzer_runner.py``. This file declares only
vdi-win-boot-repair-specific data and re-exports the shared API so ``import
common`` keeps working for this SKILL's ``analyze.py`` and tests.

Log kinds for this business are resolved from *whole trees*, because the
evidence lives inside a collected guest/platform package rather than in a
single named log file:

* ``guest_log``    — Windows guest collection package (``Sfp2v/``,
  ``sfreport/``, ``setupapi*.log``, ``Minidump``/``MEMORY.DMP``, dumped
  ``.evtx``/文本, ``SrtTrail.txt``, ``CBS.log``).
* ``platform_log`` — HCI/VDI platform side (``/sf/log/**``, ``kvm``/``qemu``,
  ``sfvt_*``, ``vn-manager``, storage/HA alarms, task logs).

The context may record either a directory root or individual files; a listed
directory is walked and any file whose name looks like a log is scanned.
"""

import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
_SHARED = os.path.abspath(os.path.join(_HERE, os.pardir, os.pardir, "_shared"))
if _SHARED not in sys.path:
    sys.path.insert(0, _SHARED)

from vdi_log_common import build_api, KNOWN_TERMINAL_TYPES  # noqa: E402,F401

LOG_KINDS = {
    'guest_log': (
        'guest_log',
        'guest_logs',
        'guest_log_path',
        'guest_log_dir',
        'windows_log',
        'windows_logs',
        'windows_log_path',
        'windows_log_dir',
        'guest采集包',
        '客户机日志',
        'windows日志',
        'dump',
        'minidump',
        'memory_dmp',
        'evtx',
        'setupapi_log',
        'srt_trail',
        'cbs_log',
    ),
    'platform_log': (
        'platform_log',
        'platform_logs',
        'platform_log_path',
        'platform_log_dir',
        'hci_log',
        'hci日志',
        'vmp日志',
        'qemu_log',
        'kvm日志',
        'sfvt_log',
        'vn_manager_log',
        'storage_log',
        'host_log',
        'ha_log',
        'vm_task_log',
    ),
}

LOG_KIND_FILENAMES = {
    'guest_log': (
        '*.log',
        '*.txt',
        '*.dmp',
        '*.evtx',
        '*.evt',
        'MEMORY.DMP',
        'SrtTrail.txt',
        'setupact.log',
        'setuperr.log',
        'setupapi*.log',
        'CBS.log',
        'pending.xml',
        'reboot.xml',
    ),
    'platform_log': (
        '*.log',
        '*.txt',
        '*.json',
        'messages',
        'syslog',
        'kern.log',
        'dmesg*',
    ),
}

# No platform-root mapping: this business has no ``终端日志``-style root field,
# evidence is always the explicitly recorded guest/platform log paths.
LOG_KIND_TO_PLATFORM = {}

api = build_api({
    'log_kinds': LOG_KINDS,
    'log_kind_filenames': LOG_KIND_FILENAMES,
    'log_kind_to_platform': LOG_KIND_TO_PLATFORM,
})

globals().update({k: v for k, v in api.items() if not k.startswith('_')})

# ---------------------------------------------------------------------------
# Empty-package guard
# ---------------------------------------------------------------------------
# The shared runner counts a path as "present" via ``os.path.exists``, so a
# recorded-but-hollow guest package (directory exists, zero log files inside)
# would make every guest cause report ``ok / verified=false`` — i.e. "checked
# and excluded" — even though not a single line was ever read. This business
# routinely points ``guest_log`` at a whole collection directory, so that case
# is reachable in practice. Expand each directory to the log files it actually
# contains; a directory with none contributes nothing, which lets the runner
# degrade (``verified=null``) instead of silently excluding the cause.

_LOG_SUFFIXES = (
    '.log', '.txt', '.dmp', '.evtx', '.evt', '.xml', '.json', '.out',
    '.mdmp', '.etl',
)
_NOISE_DIRS = frozenset((
    '__pycache__', '.git', 'node_modules', '.svn', '.idea',
))


def _looks_like_log(name):
    low = name.lower()
    return low.endswith(_LOG_SUFFIXES)


def _expand_log_paths(paths):
    """Flatten directory roots into the log files they actually contain.

    Files are kept as-is (the caller recorded them explicitly). Directories
    are walked; if nothing log-like is inside, the directory yields nothing and
    the caller sees "no log" rather than "log present but empty".
    """
    out = []
    seen = set()

    def add(p):
        if p not in seen:
            seen.add(p)
            out.append(p)

    for path in paths or []:
        if not path:
            continue
        if os.path.isfile(path):
            add(path)
            continue
        if not os.path.isdir(path):
            continue
        for root, dirs, files in os.walk(path):
            dirs[:] = [d for d in dirs if d.lower() not in _NOISE_DIRS]
            for name in files:
                if _looks_like_log(name):
                    add(os.path.join(root, name))
    return out


_shared_extract_log_paths = globals()['extract_log_paths']

# ---------------------------------------------------------------------------
# Console-symptom evidence source
# ---------------------------------------------------------------------------
# Some failures leave *no* guest log at all. The canonical case is 0x7B
# (INACCESSIBLE_BOOT_DEVICE): the kernel blue-screens while initialising the
# boot storage stack, so the Event Log service never starts, the dump cannot be
# written to the very disk that is unreachable, and the in-guest collection
# agent cannot run. The *only* first-hand evidence is then the console: the
# blue-screen code the operator reads off the VM console.
#
# SKILL.md already names the console screen "首要证据" for every stage, but the
# shared runner only reads files resolved from ``log_kinds``, so a real 0x7B
# case degraded to ``verified=null`` and cause 08 could never fire. Feed the
# free-text symptom fields back in as a synthetic guest-log file. This is
# additive: with a real package present the symptom file simply adds one more
# source to scan; with no package and no symptom text nothing is added and the
# runner still degrades (we never manufacture a log).

# Context fields whose free text is the operator's description of what the
# console/VM showed. Flat-mode parsing keeps these verbatim (str or list[str]).
_SYMPTOM_KEYS = (
    'problem', 'problem_desc', 'problem_description', 'symptom', 'symptoms',
    'console', 'console_output', 'console_text', 'screen',
    '现象', '控制台现象', '问题描述', '故障现象', '报错原文', '错误信息',
)

_symptom_files = []


def _symptom_text(ctx):
    """Collect the operator's symptom text from the parsed context."""
    if not isinstance(ctx, dict):
        return ''
    chunks = []
    for key in _SYMPTOM_KEYS:
        value = ctx.get(key)
        if not value:
            continue
        if isinstance(value, (list, tuple)):
            chunks.extend(str(v) for v in value if v)
        else:
            chunks.append(str(value))
    return '\n'.join(chunks).strip()


def _write_symptom_file(text):
    """Materialise symptom text as a scan-able file, reused per process."""
    import atexit
    import tempfile

    fh = tempfile.NamedTemporaryFile(
        mode='w', encoding='utf-8', suffix='_console_symptom.log',
        prefix='vdi_symptom_', delete=False)
    try:
        fh.write(text + '\n')
    finally:
        fh.close()
    _symptom_files.append(fh.name)
    if len(_symptom_files) == 1:
        atexit.register(_cleanup_symptom_files)
    return fh.name


def _cleanup_symptom_files():
    for path in _symptom_files:
        try:
            os.remove(path)
        except OSError:
            pass
    del _symptom_files[:]


def extract_log_paths(ctx, kind):
    """Shared resolver + empty-package guard + console-symptom source.

    ``guest_log`` additionally yields the console symptom text (when present)
    so that failures which leave no on-disk log — 0x7B above all — can still be
    evidenced. Other kinds are unaffected.
    """
    paths = _expand_log_paths(_shared_extract_log_paths(ctx, kind))
    if kind == 'guest_log':
        text = _symptom_text(ctx)
        if text:
            paths.append(_write_symptom_file(text))
    return paths

