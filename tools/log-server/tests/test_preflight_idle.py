"""5888 发布门禁的 ESTABLISHED 判据（连接空闲放行）。

生产背景（2026-12-01）：`sync_deploy.sh` 因 21 条 ESTABLISHED 连接判
`allowed:false`，而 `ss` 显示这些连接 Recv-Q/Send-Q 全为 0——它们是现场浏览器
的常驻 keep-alive，不是上传。旧判据只数连接数，于是门禁对"有人开着页面"和
"有人正在传 30 GB"给出同一个结论，实际发布只能靠人工绕过，门禁形同虚设。

新判据：观察窗口内多轮采样 `/proc/net/tcp{,6}` 的 `tx_queue:rx_queue`，
全部连接全程为 0 才判空闲。这里锁住五件事：
1. 全空闲连接放行；
2. 任一连接队列非 0 仍拒绝（不能因为"空闲放行"而放掉真上传）；
3. 队列在窗口中途才出现也能抓到（多轮采样的意义）；
4. LISTEN(0A) / TIME_WAIT(06) 不计入，端口不是 5888 的忽略；
5. 地址解码给人看，避免运维对着十六进制猜对端。
"""

from __future__ import annotations

import sys
from pathlib import Path

LOG_SERVER_DIR = Path(__file__).resolve().parents[1]
if str(LOG_SERVER_DIR) not in sys.path:
    sys.path.insert(0, str(LOG_SERVER_DIR))

import preflight_restart as pf  # noqa: E402

HEADER = (
    "  sl  local_address rem_address   st tx_queue:rx_queue tr tm->when retrnsmt"
    "   uid  timeout inode\n"
)
REMOTE_A = "0A00A8C0:1F90"  # 192.168.0.10:8080（/proc 里是小端字节序）
PORT_HEX = f"{5888:04X}"


def _line(state: str, queue: str = "00000000:00000000", remote: str = REMOTE_A, port: str = PORT_HEX) -> str:
    return f"   0: 0A0A0A0A:{port} {remote} {state} {queue} 00:00000000 00000000 0 0 0\n"


def _write(tmp_path: Path, lines: list[str]) -> Path:
    path = tmp_path / "tcp"
    path.write_text(HEADER + "".join(lines), encoding="utf-8")
    return path


def test_idle_keepalive_connections_are_allowed(tmp_path: Path) -> None:
    """21 条空闲连接就是现场的真实形态：必须放行，而不是等浏览器关掉。"""
    path = _write(tmp_path, [_line("01", remote=f"0A00A8C0:{5000 + i}") for i in range(21)])

    result = pf.established_connections(sample_sec=0, samples=3, paths=[str(path)])

    assert result["ok"] is True
    assert result["count"] == 21
    assert result["busy_count"] == 0
    assert result["samples"] == 3


def test_connection_with_queued_bytes_is_rejected(tmp_path: Path) -> None:
    """接收队列有数据 = 有人正在传，任何条数都不能放行。"""
    path = _write(
        tmp_path,
        [
            _line("01", remote="0A00A8C0:1F90"),
            _line("01", queue="00000000:0001F400", remote="0B00A8C0:1F90"),
        ],
    )

    result = pf.established_connections(sample_sec=0, samples=2, paths=[str(path)])

    assert result["ok"] is False
    assert result["busy_count"] == 1
    assert "192.168.0.11:8080" in result["busy_peers"][0]


def test_queue_appearing_mid_window_is_detected(tmp_path: Path) -> None:
    """第一轮全空、第二轮开始有数据：多轮采样的意义就在这里。"""
    path = _write(tmp_path, [_line("01")])
    state = {"round": 0}

    def fake_sleep(_seconds: float) -> None:
        state["round"] += 1
        if state["round"] == 2:
            _write(tmp_path, [_line("01", queue="00000000:00001000")])

    result = pf.established_connections(
        sample_sec=0, samples=3, sleep=fake_sleep, paths=[str(path)]
    )

    assert result["ok"] is False
    assert result["busy_count"] == 1


def test_listen_and_time_wait_are_not_counted(tmp_path: Path) -> None:
    """LISTEN(0A) 是 5888 自己，TIME_WAIT(06) 是已关闭的连接，都不阻塞发布。"""
    path = _write(tmp_path, [_line("0A"), _line("06"), _line("01")])

    result = pf.established_connections(sample_sec=0, samples=2, paths=[str(path)])

    assert result["ok"] is True
    assert result["count"] == 1
    assert result["listen_sockets"] == 1


def test_other_ports_are_ignored(tmp_path: Path) -> None:
    path = _write(tmp_path, [_line("01", queue="00000000:0000FFFF", port="1538")])

    result = pf.established_connections(sample_sec=0, samples=2, paths=[str(path)])

    assert result["ok"] is True
    assert result["count"] == 0


def test_missing_snapshot_files_degrade_to_idle(tmp_path: Path) -> None:
    """读不到 /proc 快照时按空闲处理——会话/分片/合片三道判据仍在拦。"""
    result = pf.established_connections(
        sample_sec=0, samples=2, paths=[str(tmp_path / "missing")]
    )

    assert result["ok"] is True
    assert result["count"] == 0


def test_decode_addr_handles_ipv4_little_endian() -> None:
    assert pf._decode_addr("0200A8C0:1700") == "192.168.0.2:5888"
