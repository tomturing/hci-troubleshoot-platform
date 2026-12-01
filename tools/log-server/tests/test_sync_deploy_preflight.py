"""`sync_deploy.sh` 的门禁失败必须"说清原因"（2026-12-01）。

踩过的坑：原来写成 `PREFLIGHT_OUT="$(ssh ...)"`，而门禁拒绝时远端以 exit 1 结束
（0=放行，1=拒绝）。`set -e` 下命令替换返回非 0 会**立刻终止脚本**，现场只看到
"exit 1 且没有任何输出"——2026-12-01 16:00 那次发布就是这样，分不清是"客户正在
上传"还是"连不上主机"，只能手动重跑门禁才知道原因。

这里用假的 `uv`/`scp`/`ssh` 把三条路径钉住：拒绝、SSH 失败、放行。
"""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "sync_deploy.sh"

DENIED_JSON = (
    '{"checks": {"session_activity": {"ok": false, "total": 61}}, "allowed": false}\n'
    "结论：拒绝重启/重载 5888\n"
)


def _stubs(tmp_path: Path, ssh_body: str, scp_body: str = "exit 0") -> Path:
    """把 uv/scp/ssh 换成最小桩，避免真的打远端或跑测试。"""
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    (bin_dir / "uv").write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
    (bin_dir / "scp").write_text(f"#!/bin/sh\n{scp_body}\n", encoding="utf-8")
    (bin_dir / "ssh").write_text(f"#!/bin/sh\n{ssh_body}\n", encoding="utf-8")
    for name in ("uv", "scp", "ssh"):
        (bin_dir / name).chmod(0o755)
    return bin_dir


def _run(tmp_path: Path, ssh_body: str, scp_body: str = "exit 0") -> subprocess.CompletedProcess[str]:
    bin_dir = _stubs(tmp_path, ssh_body, scp_body)
    env = dict(os.environ)
    env["PATH"] = f"{bin_dir}:{env['PATH']}"
    return subprocess.run(
        ["bash", str(SCRIPT), "--dry-run"],
        capture_output=True,
        text=True,
        env=env,
        timeout=180,
    )


def test_denied_preflight_explains_the_reason(tmp_path):
    """门禁拒绝：必须把门禁自己的输出打出来，并说清"等在途上传结束"。"""
    proc = _run(tmp_path, f"printf '%s' '{DENIED_JSON}'\nexit 1")
    assert proc.returncode == 1
    assert '"allowed": false' in proc.stdout, "门禁输出没有透传到控制台"
    assert "session_activity" in proc.stdout, "没打出失败的具体 check"
    assert "拒绝发布" in proc.stderr
    assert "等它结束" in proc.stderr


def test_ssh_failure_is_distinguishable(tmp_path):
    """连不上主机（无输出 + 非 0）不能被误报成"有在途上传"。"""
    proc = _run(tmp_path, "exit 255")
    assert proc.returncode == 1
    assert "没有任何输出" in proc.stderr
    assert "SSH" in proc.stderr
    assert "有在途上传" not in proc.stderr


def test_scp_failure_is_explained(tmp_path):
    """主机不可达时 scp 先失败；同样不能静默退出。"""
    proc = _run(tmp_path, "exit 0", scp_body="exit 1")
    assert proc.returncode == 1
    assert "无法把门禁脚本传到" in proc.stderr
    assert "未改动远端任何文件" in proc.stderr


def test_allowed_preflight_passes_dry_run(tmp_path):
    proc = _run(tmp_path, "printf '%s' '{\"allowed\": true}'\nexit 0")
    assert proc.returncode == 0, proc.stderr
    assert "[DRY-RUN]" in proc.stdout


def test_allowed_missing_field_is_rejected(tmp_path):
    """rc=0 但没给出 allowed=true（例如输出被截断）也要拒绝，不能默认放行。"""
    proc = _run(tmp_path, "printf '%s' '{\"checks\": {}}'\nexit 0")
    assert proc.returncode == 1
    assert "没有给出 allowed=true" in proc.stderr
