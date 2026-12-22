"""Persistent, bounded VDI upload sessions for interrupted browser transfers."""

from __future__ import annotations

import fcntl
import hashlib
import json
import os
import re
import shutil
import time
from collections.abc import Callable
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

from .models import validate_ticket_id

CHUNK_SIZE = 8 * 1024 * 1024
SESSION_AGE_SECONDS = 24 * 3600
SESSION_ID = re.compile(r"[0-9a-f]{32}\Z")
DIGEST = re.compile(r"[0-9a-f]{64}\Z")


@contextmanager
def _lock(path: Path):
    with path.open("a+b") as handle:
        fcntl.flock(handle, fcntl.LOCK_EX)
        try:
            yield
        finally:
            fcntl.flock(handle, fcntl.LOCK_UN)


def _session_dir(root: Path, session_id: str) -> Path:
    if not SESSION_ID.fullmatch(session_id):
        raise ValueError("上传会话号无效")
    directory = root / session_id
    if not directory.is_dir() or directory.is_symlink():
        raise ValueError("上传会话不存在或已过期")
    return directory


def _read(directory: Path) -> dict:
    try:
        return json.loads((directory / "session.json").read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise ValueError("上传会话不存在或已过期") from exc


def _save(directory: Path, session: dict) -> None:
    session["updatedAt"] = time.time()
    temporary = directory / f"session.{uuid4().hex}.tmp"
    try:
        temporary.write_text(json.dumps(session, ensure_ascii=False), encoding="utf-8")
        os.replace(temporary, directory / "session.json")
    finally:
        temporary.unlink(missing_ok=True)


def cleanup_sessions(root: Path) -> None:
    if not root.is_dir():
        return
    cutoff = time.time() - SESSION_AGE_SECONDS
    for directory in root.iterdir():
        if not directory.is_dir() or not SESSION_ID.fullmatch(directory.name):
            continue
        with (directory / ".lock").open("a+b") as handle:
            try:
                fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                continue
            try:
                session = _read(directory)
            except ValueError:
                session = {}
            try:
                if session.get("updatedAt", directory.stat().st_mtime) < cutoff:
                    shutil.rmtree(directory)
            finally:
                fcntl.flock(handle, fcntl.LOCK_UN)


def begin_session(
    root: Path,
    ticket_id: str,
    filename: str,
    size: int,
    fingerprint: str,
    preview: bool,
    component: str | None,
    os_type: str | None,
    max_bytes: int,
    import_spec: dict | None = None,
) -> dict:
    validate_ticket_id(ticket_id)
    if not filename or len(filename) > 256 or size <= 0 or size > max_bytes:
        raise ValueError("文件名或压缩包大小无效")
    if not DIGEST.fullmatch(fingerprint):
        raise ValueError("文件指纹无效")
    root.mkdir(parents=True, exist_ok=True)
    identity = [
        ticket_id,
        filename,
        size,
        fingerprint,
        preview,
        component,
        os_type,
        json.dumps(import_spec, sort_keys=True) if not preview and import_spec else None,
    ]
    with _lock(root / ".index.lock"):
        for directory in root.iterdir():
            if not directory.is_dir() or not SESSION_ID.fullmatch(directory.name):
                continue
            try:
                session = _read(directory)
            except ValueError:
                continue
            if session.get("identity") != identity:
                continue
            if (
                session.get("status") == "done"
                and preview
                and not (root.parent / f"{ticket_id}-{directory.name}.preview").is_file()
            ):
                continue
            return _summary(directory.name, session)
        session_id = uuid4().hex
        directory = root / session_id
        directory.mkdir(mode=0o700)
        session = {
            "identity": identity,
            "ticketId": ticket_id,
            "filename": filename,
            "size": size,
            "chunkSize": CHUNK_SIZE,
            "chunkCount": (size + CHUNK_SIZE - 1) // CHUNK_SIZE,
            "chunks": {},
            "preview": preview,
            "importSpec": import_spec if not preview else None,
            "status": "uploading",
        }
        _save(directory, session)
        return _summary(session_id, session)


def _summary(session_id: str, session: dict) -> dict:
    return {
        "sessionId": session_id,
        "chunkSize": session["chunkSize"],
        "chunkCount": session["chunkCount"],
        "receivedChunks": sorted(int(index) for index in session["chunks"]),
        "status": session["status"],
        "result": session.get("result"),
    }


def write_chunk(
    root: Path, session_id: str, index: int, data: bytes, declared_sha256: str, min_free_bytes: int
) -> dict:
    directory = _session_dir(root, session_id)
    with _lock(directory / ".lock"):
        session = _read(directory)
        size = session["size"]
        chunk_size = session["chunkSize"]
        if session["status"] != "uploading" or index < 0 or index >= session["chunkCount"]:
            raise ValueError("上传会话或分片序号无效")
        expected = min(chunk_size, size - index * chunk_size)
        if len(data) != expected or (declared_sha256 and not DIGEST.fullmatch(declared_sha256)):
            raise ValueError("分片大小或摘要无效")
        digest = hashlib.sha256(data).hexdigest()
        if declared_sha256 and digest != declared_sha256:
            raise ValueError("分片摘要不一致")
        known = session["chunks"].get(str(index))
        if known:
            if known != digest:
                raise ValueError("已接收分片与本次内容冲突")
            return _summary(session_id, session)
        if shutil.disk_usage(root).free - len(data) < min_free_bytes:
            raise OSError("VDI 上传已触及本机磁盘安全水位")
        with (directory / "archive.part").open(
            "r+b" if (directory / "archive.part").exists() else "w+b"
        ) as target:
            target.seek(index * chunk_size)
            target.write(data)
            target.flush()
            os.fsync(target.fileno())
        session["chunks"][str(index)] = digest
        _save(directory, session)
        return _summary(session_id, session)


def finish_session(root: Path, session_id: str, publish: Callable[[Path, dict], dict]) -> dict:
    directory = _session_dir(root, session_id)
    with _lock(directory / ".lock"):
        session = _read(directory)
        if session["status"] == "done":
            return session["result"]
        if len(session["chunks"]) != session["chunkCount"]:
            raise ValueError("压缩包尚有未上传分片")
        source = directory / "archive.part"
        if not source.is_file():
            session["chunks"] = {}
            _save(directory, session)
            raise ValueError("上传暂存文件不存在，请重传分片")
        if source.stat().st_size != session["size"]:
            session["chunks"] = {}
            _save(directory, session)
            raise ValueError("合并文件大小不一致")
        with source.open("rb") as handle:
            for index in range(session["chunkCount"]):
                data = handle.read(min(session["chunkSize"], session["size"] - index * session["chunkSize"]))
                if hashlib.sha256(data).hexdigest() != session["chunks"].get(str(index)):
                    session["chunks"].pop(str(index), None)
                    _save(directory, session)
                    raise ValueError(f"分片 {index} 在提交前校验失败")
        result = publish(source, session)
        session["status"] = "done"
        session["result"] = result
        _save(directory, session)
        source.unlink(missing_ok=True)
        return result
