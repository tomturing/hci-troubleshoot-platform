"""HCI 虚机 Guest 材料的独立批次与 HCI 同步发布互斥。"""

from __future__ import annotations

import fcntl
import hashlib
import json
import os
import re
import shutil
import tarfile
import tempfile
from contextlib import contextmanager
from datetime import UTC, datetime
from ipaddress import ip_address
from pathlib import Path
from uuid import uuid4
from zipfile import ZipFile, is_zipfile

from .merge import clone_tree, merge_into, tree_stats
from .models import validate_ticket_id
from .publisher import cleanup_workspace, publish, recover_publish
from .vdi_upload import MAX_BYTES, MAX_FILES, _archive_entries, _sha256_file

OVERLAY_NAME = ".hci-guests"
GUEST_PATTERN = re.compile(r"^(windows|linux)_([0-9]+)_([^/]+)$")


@contextmanager
def guest_lock(root: Path, ticket_id: str):
    lock_root = root / ".tmp" / ".hci-guest-locks"
    lock_root.mkdir(parents=True, exist_ok=True)
    with (lock_root / f"{ticket_id}.lock").open("a+b") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        yield


def overlay_guests(ticket: Path, build: Path, workspace: Path) -> None:
    """将人工 Guest 活跃版本加入 HCI 待发布树，不修改持久化原件。"""
    active = ticket / OVERLAY_NAME / "active"
    if not active.is_dir():
        return
    copied = workspace / "guest-overlay-copy"
    clone_tree(active, copied)
    merge_into(copied, build, overwrite=True)
    cleanup_workspace(copied)


def upload_guest_archive(
    root: Path, ticket_id: str, source: Path, *, source_name: str, max_archive_bytes: int, min_free_bytes: int
) -> dict:
    """一个包可含多个 windows/linux Guest，按包生成可追溯批次。"""
    validate_ticket_id(ticket_id)
    source = source.resolve()
    if source.is_symlink() or not source.is_file() or source.stat().st_size == 0:
        raise ValueError("上传文件必须是非空普通压缩包")
    if source.stat().st_size > max_archive_bytes:
        raise ValueError("压缩包超过服务上限")
    entries = _archive_entries(source, "hci")
    if not entries or len(entries) > MAX_FILES:
        raise ValueError("压缩包无文件或文件数超过上限")
    for path, _ in entries:
        match = GUEST_PATTERN.fullmatch(path.split("/", 1)[0])
        if not match:
            raise ValueError("hci 下只能包含 windows_<VMID>_<IP> 或 linux_<VMID>_<IP> 目录")
        try:
            ip_address(match[3])
        except ValueError as exc:
            raise ValueError("Guest 目录 IP 无效") from exc
    total = sum(int(getattr(member, "file_size", getattr(member, "size", 0))) for _, member in entries)
    if total > MAX_BYTES:
        raise ValueError("Guest 解压后超过字节上限")

    root = root.resolve()
    ticket = root / ticket_id
    overlay = ticket / OVERLAY_NAME
    staging = root / ".tmp" / ".hci-guest-staging"
    staging.mkdir(parents=True, exist_ok=True)
    batch = f"guest-{datetime.now(UTC).strftime('%Y%m%d%H%M%S')}-{uuid4().hex[:8]}"
    with guest_lock(root, ticket_id):
        ticket.mkdir(parents=True, exist_ok=True)
        recover_publish(overlay)
        recover_publish(ticket / "hci")
        stage = Path(tempfile.mkdtemp(prefix=f"{ticket_id}-", dir=staging))
        hci_build = Path(tempfile.mkdtemp(prefix=f"{ticket_id}-hci-", dir=staging))
        try:
            clone_tree(overlay, stage)
            clone_tree(ticket / "hci", hci_build)
            files = []
            with ZipFile(source) if is_zipfile(source) else tarfile.open(source, "r:*") as archive:
                for path, member in entries:
                    size = int(getattr(member, "file_size", getattr(member, "size", 0)))
                    if shutil.disk_usage(root).free - size < min_free_bytes:
                        raise OSError("磁盘余量低于安全水位")
                    target = stage / "active" / path
                    target.parent.mkdir(parents=True, exist_ok=True)
                    temporary = target.with_name(f".{target.name}.{uuid4().hex}.uploading")
                    digest = hashlib.sha256()
                    written = 0
                    reader = (
                        archive.open(member) if isinstance(archive, ZipFile) else archive.extractfile(member)
                    )
                    if reader is None:
                        raise ValueError("归档成员不可读取")
                    try:
                        with reader, temporary.open("wb") as writer:
                            while block := reader.read(1024 * 1024):
                                writer.write(block)
                                digest.update(block)
                                written += len(block)
                        if written != size:
                            raise ValueError("归档成员大小不符")
                        os.replace(temporary, target)
                    finally:
                        temporary.unlink(missing_ok=True)
                    snapshot = stage / ".batches" / batch / path
                    snapshot.parent.mkdir(parents=True, exist_ok=True)
                    os.link(target, snapshot)
                    files.append({"path": path, "bytes": size, "sha256": digest.hexdigest()})
            manifest = stage / "manifest.json"
            history = json.loads(manifest.read_text()) if manifest.exists() else []
            receipt = {
                "batchId": batch,
                "sourceName": source_name,
                "sourceSha256": _sha256_file(source),
                "fileCount": len(files),
                "bytes": total,
                "uploadedAt": datetime.now(UTC).isoformat(),
                "files": files,
            }
            manifest.write_text(json.dumps([*history, receipt], ensure_ascii=False), encoding="utf-8")
            overlay_guests_from = stage / "active"
            copied = Path(tempfile.mkdtemp(prefix=f"{ticket_id}-copy-", dir=staging))
            clone_tree(overlay_guests_from, copied)
            merge_into(copied, hci_build, overwrite=True)
            cleanup_workspace(copied)
            publish(stage, overlay)
            publish(hci_build, ticket / "hci")
            stats = tree_stats(ticket / "hci")
            return {**receipt, "hciBytes": stats.bytes}
        finally:
            cleanup_workspace(stage)
            cleanup_workspace(hci_build)
