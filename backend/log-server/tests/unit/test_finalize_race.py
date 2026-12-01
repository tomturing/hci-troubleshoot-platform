"""同工单并发收尾的暂存件隔离与规范名保护（2026-12-01）。

背景：收尾暂存名曾是全工单共用的 ``Qxxx.zip.incoming``，且在目录锁之外创建。
同工单两个包同时收尾时，后一个进程会删掉前一个刚放好的暂存件，前者随后的
``os.replace`` 必然失败；更坏的交错会让规范名被改戳、暂存件已消失，最终目录里
没有规范名，摘要缓存还会绑定到别人的文件上。

覆盖：
1. 两条收尾交错执行时都能完成归档：规范名 + 带戳名各一份，内容与摘要缓存一致；
2. 暂存件名按 upload_id 隔离，失败时只清自己那一份；
3. 暂存件丢失时不得夺走规范名（先校验暂存件，再改旧包）。
"""

from __future__ import annotations

import hashlib
import io
import os
import re
import zipfile

CASE = "Q2026120100001"


def _zip_payload(tag: bytes) -> bytes:
    """造一份**结构合法**的 zip：收尾流程现在会校验中央目录，假字节过不去。"""
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as zf:
        zf.writestr("entry.log", tag)
    return buffer.getvalue()


def _prepare(env, uid, payload):
    """造一个"已完成合片"的会话：合并文件 + 会话数据 + 真实摘要。"""
    merged = os.path.join(str(env["temp_dir"]), uid + ".merged")
    with open(merged, "wb") as f:
        f.write(payload)
    session = {
        "upload_id": uid,
        "filename": CASE + ".zip",
        "file_size": len(payload),
        "chunks": {},
        "status": "pending",
        "upload_source": "web_manual",
    }
    return {"merged": merged, "session": session, "sha256": hashlib.sha256(payload).hexdigest()}


def _install(env, monkeypatch, items):
    """把 load_session / merge_chunks 换成给定的合成结果，绕开 HTTP 与合片。"""
    process_mod = env["process_mod"]
    monkeypatch.setattr(process_mod, "load_session", lambda uid: dict(items[uid]["session"]))
    monkeypatch.setattr(
        process_mod,
        "merge_chunks",
        lambda session, uid: (items[uid]["merged"], items[uid]["sha256"], "md5-" + uid),
    )


def _case_dir(env):
    return env["upload_dir"] / CASE


def _archives(env):
    names = [n for n in os.listdir(_case_dir(env)) if n.endswith(".zip")]
    return sorted(names)


def _read(env, name):
    with open(os.path.join(_case_dir(env), name), "rb") as f:
        return f.read()


def _sha(payload):
    return hashlib.sha256(payload).hexdigest()


def test_interleaved_finalize_keeps_both_packages(log_server_env, monkeypatch):
    """A 放好暂存件、尚未进锁的窗口里插入 B 的完整收尾，两条都必须成功。"""
    env = log_server_env
    payload_a = _zip_payload(b"A-package-" * 512)
    payload_b = _zip_payload(b"B-package-" * 1024)
    items = {
        "uid-a": _prepare(env, "uid-a", payload_a),
        "uid-b": _prepare(env, "uid-b", payload_b),
    }
    _install(env, monkeypatch, items)

    process_mod = env["process_mod"]
    real_move = process_mod.shutil.move
    moved = []
    nested = {"done": False}

    def move(src, dst):
        moved.append(os.path.basename(dst))
        result = real_move(src, dst)
        if not nested["done"]:
            nested["done"] = True
            # 此刻 A 的暂存件已就位、还差一步才进目录锁——正是旧实现会被
            # 后来者删掉暂存件的窗口。
            assert process_mod.process("uid-b") is True
        return result

    monkeypatch.setattr(process_mod.shutil, "move", move)

    assert process_mod.process("uid-a") is True

    names = _archives(env)
    assert len(names) == 2, names
    assert CASE + ".zip" in names
    canonical = CASE + ".zip"
    stamped = [n for n in names if n != canonical][0]

    # 规范名指向最后完成的 A，历史包是 B 且保留原内容
    assert _read(env, canonical) == payload_a
    assert _read(env, stamped) == payload_b
    assert re.fullmatch(CASE + r"-\d{14}(?:-\d+)?\.zip", stamped)

    # 摘要缓存必须与各自文件内容一致：旧实现的错位就发生在这里
    cache = env["archive_index"].load_cache(str(_case_dir(env)))
    assert cache[canonical]["sha256"] == _sha(payload_a)
    assert cache[stamped]["sha256"] == _sha(payload_b)

    # 暂存名按 upload_id 隔离，且收尾结束后不留残件
    assert moved == [f"{CASE}.zip.uid-a.incoming", f"{CASE}.zip.uid-b.incoming"]
    assert not [n for n in os.listdir(_case_dir(env)) if n.endswith(".incoming")]


def test_missing_staged_file_keeps_canonical(log_server_env, monkeypatch):
    """暂存件丢失时必须整体失败，但规范名与已有归档原样保留。"""
    env = log_server_env
    old_payload = _zip_payload(b"OLD-PACKAGE-" * 256)
    new_payload = _zip_payload(b"NEW-PACKAGE-" * 512)

    items = {"uid-old": _prepare(env, "uid-old", old_payload)}
    _install(env, monkeypatch, items)
    assert env["process_mod"].process("uid-old") is True
    before = _archives(env)
    assert before == [CASE + ".zip"]

    items["uid-new"] = _prepare(env, "uid-new", new_payload)
    _install(env, monkeypatch, items)

    process_mod = env["process_mod"]
    real_move = process_mod.shutil.move

    def move_then_vanish(src, dst):
        result = real_move(src, dst)
        # 模拟暂存件在进锁前被外部消费/删除
        os.remove(dst)
        return result

    monkeypatch.setattr(process_mod.shutil, "move", move_then_vanish)

    assert process_mod.process("uid-new") is False
    assert _archives(env) == before
    assert _read(env, CASE + ".zip") == old_payload
    assert not [n for n in os.listdir(_case_dir(env)) if n.endswith(".incoming")]
