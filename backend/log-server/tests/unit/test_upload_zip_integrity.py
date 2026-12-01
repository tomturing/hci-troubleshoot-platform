"""落盘前的 zip 结构校验（2026-12-01）。

生产事故：Q2026113000061 的归档 `Q...-20261201114638.zip` 只有 24,969,216 字节
（完整包 303,721,639 字节的**逐字节前缀**），缺少中央目录。客户端上传时本地
zip 还没写完，但声明大小与分片数自洽，旧服务端"收齐分片"就落盘成正式归档；
平台同步 unzip 报 "cannot find zipfile directory"，每次重试都停在这份残包上。

这里锁住四个判据，以及"拒收后不落盘、会话标失败"这条端到端行为。
"""

from __future__ import annotations

import hashlib
import io
import os
import struct
import zipfile

import pytest

CASE = "Q2026120100002"


def _zip_bytes(files: dict[str, str]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as zf:
        for name, content in files.items():
            zf.writestr(name, content)
    return buffer.getvalue()


def _zip64_bytes() -> bytes:
    """手工拼一个最小 zip64 归档：本地头 + zip64 EOCD + locator + EOCD。"""
    body = b'PK\x03\x04' + b'\x00' * 26  # 一条空条目的本地文件头（30 字节）
    cd_offset64 = len(body)  # 中央目录为空，正好等于 zip64 EOCD 起点
    zip64_eocd = b'PK\x06\x06' + struct.pack('<Q', 44) + struct.pack('<HHII', 45, 45, 0, 0)
    zip64_eocd += struct.pack('<QQQQ', 1, 1, 0, cd_offset64)
    locator = b'PK\x06\x07' + struct.pack('<IQI', 0, len(body), 1)
    eocd = b'PK\x05\x06' + struct.pack(
        '<HHHHIIH', 0, 0, 0xFFFF, 0xFFFF, 0xFFFFFFFF, 0xFFFFFFFF, 0
    )
    return body + zip64_eocd + locator + eocd


def _write(tmp_path, name: str, payload: bytes):
    path = tmp_path / name
    path.write_bytes(payload)
    return path


def test_complete_zip_passes(log_server_env, tmp_path):
    process_mod = log_server_env["process_mod"]
    path = _write(tmp_path, "ok.zip", _zip_bytes({"a.log": "x" * 128, "b.log": "y"}))
    assert process_mod.verify_zip_archive(path) == 2


def test_truncated_zip_is_rejected(log_server_env, tmp_path):
    """事故现场：整包被截断到 2/3，头部还是 PK。"""
    process_mod = log_server_env["process_mod"]
    payload = _zip_bytes({"a.log": "x" * 4096, "b.log": "y" * 4096})
    path = _write(tmp_path, "short.zip", payload[: max(64, len(payload) * 2 // 3)])
    with pytest.raises(ValueError) as exc:
        process_mod.verify_zip_archive(path)
    assert "中央目录" in str(exc.value)


def test_non_zip_container_is_allowed(log_server_env, tmp_path):
    """名字是 .zip、实际是 tar 的归档历史上真实存在，不能在这里一刀切判死。"""
    process_mod = log_server_env["process_mod"]
    path = _write(tmp_path, "tar-in-disguise.zip", b"not-a-zip-but-maybe-a-tar" * 10)
    assert process_mod.verify_zip_archive(path) is None


def test_empty_zip_is_rejected(log_server_env, tmp_path):
    """只有 EOCD 的空包：结构闭合但没有任何条目，同样是采集端异常。"""
    process_mod = log_server_env["process_mod"]
    path = _write(tmp_path, "empty.zip", b'PK\x05\x06' + b'\x00' * 18)
    with pytest.raises(ValueError) as exc:
        process_mod.verify_zip_archive(path)
    assert "没有任何条目" in str(exc.value)


def test_zip64_archive_passes(log_server_env, tmp_path):
    """超过 4 GiB 的包必然是 zip64，校验不能把正常大包误杀。"""
    process_mod = log_server_env["process_mod"]
    path = _write(tmp_path, "big.zip", _zip64_bytes())
    assert process_mod.verify_zip_archive(path) == 1


def test_cd_offset_mismatch_is_rejected(log_server_env, tmp_path):
    """中央目录声明的位置与 EOCD 实际位置对不上（中间丢数据）。"""
    process_mod = log_server_env["process_mod"]
    payload = bytearray(_zip_bytes({"a.log": "x" * 64}))
    eocd_index = payload.rfind(b'PK\x05\x06')
    cd_size, cd_offset = struct.unpack('<II', bytes(payload[eocd_index + 12:eocd_index + 20]))
    payload[eocd_index + 16:eocd_index + 20] = struct.pack('<I', cd_offset + 7)
    path = _write(tmp_path, "mismatch.zip", bytes(payload))
    assert cd_size  # 仅用于说明该字段存在，避免未使用变量
    with pytest.raises(ValueError) as exc:
        process_mod.verify_zip_archive(path)
    assert "中央目录位置不符" in str(exc.value)


def _prepare(env, uid, payload):
    merged = os.path.join(str(env["temp_dir"]), uid + ".merged")
    with open(merged, "wb") as f:
        f.write(payload)
    return {
        "merged": merged,
        "session": {
            "upload_id": uid,
            "filename": CASE + ".zip",
            "file_size": len(payload),
            "chunks": {},
            "status": "pending",
            "upload_source": "web_manual",
        },
        "sha256": hashlib.sha256(payload).hexdigest(),
    }


def test_truncated_upload_is_not_archived(log_server_env, tmp_path, monkeypatch):
    """端到端：残包被拒收，不进归档目录，会话标记 failed 并留下原因。"""
    process_mod = log_server_env["process_mod"]
    payload = _zip_bytes({"a.log": "x" * 4096})
    item = _prepare(log_server_env, "bad-uid", payload[: max(64, len(payload) * 2 // 3)])
    monkeypatch.setattr(process_mod, "load_session", lambda uid: dict(item["session"]))
    monkeypatch.setattr(
        process_mod,
        "merge_chunks",
        lambda session, uid: (item["merged"], item["sha256"], "md5-bad"),
    )

    assert process_mod.process("bad-uid") is False

    case_dir = log_server_env["upload_dir"] / CASE
    assert not case_dir.exists() or not list(case_dir.glob("*.zip"))
    # 失败原因必须落在会话文件里：/upload_status 靠它把"为什么拒收"透出给客户端，
    # 否则页面只会显示上传完成、用户以为包已经收妥。
    session_path = os.path.join(str(log_server_env["session_dir"]), "bad-uid.json")
    with open(session_path, encoding="utf-8") as handle:
        session = __import__("json").load(handle)
    assert session["status"] == "failed"
    assert "中央目录" in session["error"]
