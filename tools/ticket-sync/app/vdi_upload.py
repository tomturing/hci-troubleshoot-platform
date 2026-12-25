"""受控合入 VDI 日志，支持人工目录、VDI 压缩包和 ticket-sync 已解压批次。"""

from __future__ import annotations

import argparse
import fcntl
import hashlib
import json
import os
import shutil
import stat
import tarfile
import tempfile
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath
from uuid import uuid4
from zipfile import ZipFile, is_zipfile

from .config import DEFAULT_MIN_FREE_BYTES
from .merge import clone_tree
from .models import validate_ticket_id
from .publisher import cleanup_workspace, publish, recover_publish

MANIFEST_NAME = ".vdi-batches.json"
SUMMARY_NAME = ".vdi-summary.json"
MAX_FILES = 200_000
MAX_BYTES = 400 * 1024**3


def _is_macos_metadata(parts: list[str]) -> bool:
    """识别 macOS 压缩时附带的元数据路径；这些文件不属于 VDI 日志。"""
    return any(part == "__MACOSX" or part == ".DS_Store" or part.startswith("._") for part in parts)


def _archive_member_path(name: str, root_name: str | None = "vdi") -> Path | None:
    """校验并去掉 VDI 压缩包约定的顶层 vdi 目录。

    macOS 的 ``__MACOSX``、``.DS_Store`` 和 ``._*`` 仅作为压缩元数据跳过；
    VDI 日志自身的其它隐藏文件（例如 ``.sangfor.*``）必须保留。
    """
    if not name or "\\" in name:
        raise ValueError("VDI 压缩包包含非法路径")
    raw = PurePosixPath(name)
    if raw.is_absolute():
        raise ValueError("VDI 压缩包不能包含绝对路径")
    parts = [part for part in raw.parts if part not in {"", "."}]
    if not parts or ".." in parts:
        raise ValueError("VDI 压缩包包含路径穿越")
    if _is_macos_metadata(parts):
        return None
    if root_name is None:
        return Path(*parts)
    if parts[0] != root_name:
        raise ValueError(f"压缩包根目录必须为 {root_name}")
    relative = parts[1:]
    if not relative:
        raise ValueError("VDI 压缩包不能包含空文件")
    return Path(*relative)


def _archive_entries(archive: Path, root_name: str | None = "vdi") -> list[tuple[str, object]]:
    """读取压缩包文件成员并拒绝链接、设备文件和重复路径。"""
    entries: list[tuple[str, object]] = []
    seen: set[str] = set()
    if is_zipfile(archive):
        with ZipFile(archive) as source:
            for info in source.infolist():
                if info.is_dir():
                    continue
                mode = (info.external_attr >> 16) & 0xFFFF
                file_type = stat.S_IFMT(mode)
                if stat.S_ISLNK(mode) or file_type not in {0, stat.S_IFREG}:
                    raise ValueError("VDI 压缩包不能包含符号链接或特殊文件")
                relative = _archive_member_path(info.filename, root_name)
                if relative is None:
                    continue
                key = relative.as_posix()
                if key in seen:
                    raise ValueError(f"VDI 压缩包包含重复路径: {key}")
                seen.add(key)
                entries.append((key, info))
        return entries
    try:
        readable = tarfile.open(archive, mode="r:*")
    except (tarfile.TarError, OSError) as exc:
        raise ValueError("VDI 压缩包格式不受支持或已损坏") from exc
    with readable as source:
        for info in source.getmembers():
            if info.isdir():
                continue
            if not info.isfile():
                raise ValueError("VDI 压缩包不能包含符号链接或特殊文件")
            relative = _archive_member_path(info.name, root_name)
            if relative is None:
                continue
            key = relative.as_posix()
            if key in seen:
                raise ValueError(f"VDI 压缩包包含重复路径: {key}")
            seen.add(key)
            entries.append((key, info))
    return entries


def _sha256_file(source: Path) -> str:
    """流式计算上传原件指纹，避免把大压缩包一次性读入内存。"""
    digest = hashlib.sha256()
    with source.open("rb") as reader:
        while block := reader.read(1024 * 1024):
            digest.update(block)
    return digest.hexdigest()


def upload_archive(
    root: Path,
    ticket_id: str,
    source: Path,
    *,
    source_name: str | None = None,
    batch_id: str | None = None,
    max_archive_bytes: int = 20 * 1024**3,
    min_free_bytes: int = 0,
    import_spec: dict | None = None,
) -> dict:
    """将一个根为 ``vdi/`` 的压缩包原子合入工单 VDI 目录。"""
    validate_ticket_id(ticket_id)
    if min_free_bytes < 0:
        raise ValueError("磁盘安全水位不能为负数")
    source = source.resolve()
    if not source.is_file() or source.is_symlink():
        raise ValueError("VDI 压缩包必须是普通文件")
    source_size = source.stat().st_size
    if source_size <= 0 or source_size > max_archive_bytes:
        raise ValueError("VDI 压缩包超过服务上限或为空")
    entries = _archive_entries(source, None if import_spec else "vdi")
    if import_spec:
        from .vdi_import import plan_import

        plan = plan_import(
            [name for name, _ in entries],
            import_spec,
            preserve_source_root=True,
        )
        entries = [(plan["mapping"][name], member) for name, member in entries]
        if len({name for name, _ in entries}) != len(entries):
            raise ValueError("原包归置后出现重复路径")
    if not entries:
        raise ValueError("VDI 压缩包没有可上传的文件")
    if len(entries) > MAX_FILES:
        raise ValueError("VDI 批次超过文件上限")
    expanded_bytes = sum(
        int(getattr(member, "file_size", getattr(member, "size", 0))) for _, member in entries
    )
    if expanded_bytes > MAX_BYTES:
        raise ValueError("VDI 批次解压后超过字节上限")

    root = root.resolve()
    ticket = root / ticket_id
    vdi = ticket / "vdi"
    staging_root = root / ".tmp" / ".vdi-staging"
    lock_root = root / ".tmp" / ".vdi-locks"
    staging_root.mkdir(parents=True, exist_ok=True)
    lock_root.mkdir(parents=True, exist_ok=True)
    effective_batch = batch_id or (f"archive-{datetime.now(UTC).strftime('%Y%m%d%H%M%S')}-{uuid4().hex[:8]}")
    if not effective_batch or any(
        char not in "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-"
        for char in effective_batch
    ):
        raise ValueError("批次号只能含字母、数字、下划线和连字符")
    with (lock_root / f"{ticket_id}.lock").open("a+b") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        ticket.mkdir(parents=True, exist_ok=True)
        recover_publish(vdi)
        batches = _manifest(vdi) if vdi.is_dir() else []
        if any(batch.get("batchId") == effective_batch for batch in batches):
            raise ValueError("该工单已有同名 VDI 批次")
        stage = Path(tempfile.mkdtemp(prefix=f"{ticket_id}-", dir=staging_root))
        try:
            clone_tree(vdi, stage)
            files: list[dict] = []
            total_bytes = 0
            with ZipFile(source) if is_zipfile(source) else tarfile.open(source, mode="r:*") as archive:
                for relative_name, member in entries:
                    size = int(getattr(member, "file_size", getattr(member, "size", 0)))
                    total_bytes += size
                    if shutil.disk_usage(root).free - size < min_free_bytes:
                        raise OSError("VDI 上传已触及本机磁盘安全水位")
                    target = stage / relative_name
                    if target.exists() or target.is_symlink():
                        legacy = stage / ".batches" / "_legacy" / relative_name
                        if not legacy.exists():
                            legacy.parent.mkdir(parents=True, exist_ok=True)
                            if target.is_file() and not target.is_symlink():
                                os.link(target, legacy)
                            else:
                                raise ValueError(f"VDI 目标路径不是普通文件: {relative_name}")
                        target.unlink()
                    target.parent.mkdir(parents=True, exist_ok=True)
                    digest = hashlib.sha256()
                    temporary = target.with_name(f".{target.name}.{uuid4().hex}.uploading")
                    written = 0
                    reader = (
                        archive.open(member) if isinstance(archive, ZipFile) else archive.extractfile(member)  # type: ignore[union-attr]
                    )
                    if reader is None:
                        raise ValueError(f"VDI 压缩包成员无法读取: {relative_name}")
                    try:
                        with reader, temporary.open("wb") as writer:
                            while block := reader.read(1024 * 1024):
                                writer.write(block)
                                digest.update(block)
                                written += len(block)
                        if written != size:
                            raise ValueError(f"VDI 文件写入大小不一致: {relative_name}")
                        os.replace(temporary, target)
                    except Exception:
                        temporary.unlink(missing_ok=True)
                        raise
                    snapshot = stage / ".batches" / effective_batch / relative_name
                    snapshot.parent.mkdir(parents=True, exist_ok=True)
                    os.link(target, snapshot)
                    files.append(
                        {
                            "path": relative_name,
                            "snapshotPath": f".batches/{effective_batch}/{relative_name}",
                            "bytes": size,
                            "sha256": digest.hexdigest(),
                        }
                    )
            source_digest = _sha256_file(source)
            receipt = {
                "batchId": effective_batch,
                "component": "vdi-archive",
                "sourceName": source_name or source.name,
                "sourceSha256": source_digest,
                "sourceBytes": source_size,
                "uploadedAt": datetime.now(UTC).isoformat(),
                "fileCount": len(files),
                "bytes": total_bytes,
                "files": files,
            }
            if import_spec:
                receipt["importSpec"] = import_spec
                receipt["sourcePaths"] = plan["mapping"]
            manifest = stage / MANIFEST_NAME
            manifest_tmp = stage / f"{MANIFEST_NAME}.{uuid4().hex}.tmp"
            manifest_tmp.write_text(json.dumps([*batches, receipt], ensure_ascii=False), encoding="utf-8")
            os.replace(manifest_tmp, manifest)
            summary = stage / SUMMARY_NAME
            summary_tmp = stage / f"{SUMMARY_NAME}.{uuid4().hex}.tmp"
            summary_tmp.write_text(
                json.dumps(
                    {
                        "batchCount": len(batches) + 1,
                        "latestBatch": {key: value for key, value in receipt.items() if key != "files"},
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            os.replace(summary_tmp, summary)
            publish(stage, vdi)
            return receipt
        finally:
            cleanup_workspace(stage)


def publish_extracted_vdi(
    root: Path,
    ticket_id: str,
    source: Path,
    mapping: dict[str, str],
    *,
    source_name: str,
    batch_id: str,
    classification: dict | None = None,
    min_free_bytes: int = 0,
) -> dict:
    """把已由 ticket-sync 安全解压的 VDI 文件原子合入 ``工单/vdi``。

    远端工单归档可能使用 ZipCrypto 或多层 tar，不能再次交给标准库按压缩包读取；
    此入口复用 extractor 已完成的路径安全检查，只处理解压后的普通文件。
    """
    validate_ticket_id(ticket_id)
    if not batch_id or any(
        char not in "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-" for char in batch_id
    ):
        raise ValueError("批次号只能含字母、数字、下划线和连字符")
    if not mapping:
        raise ValueError("VDI 归档没有可发布的文件")
    source = source.resolve()
    if not source.is_dir() or source.is_symlink():
        raise ValueError("VDI 解压目录无效")
    normalized: dict[str, Path] = {}
    source_by_target: dict[str, str] = {}
    for source_name_key, target_name in mapping.items():
        source_rel = PurePosixPath(source_name_key)
        target_rel = PurePosixPath(target_name)
        if (
            source_rel.is_absolute()
            or target_rel.is_absolute()
            or ".." in source_rel.parts
            or ".." in target_rel.parts
        ):
            raise ValueError("VDI 归置路径非法")
        source_file = source.joinpath(*source_rel.parts)
        if not source_file.is_file() or source_file.is_symlink():
            raise ValueError(f"VDI 归置源文件不存在: {source_name_key}")
        target_key = target_rel.as_posix()
        if target_key.startswith(".") or target_key in normalized:
            raise ValueError("VDI 归置后出现重复或保留路径")
        normalized[target_key] = source_file
        source_by_target[target_key] = source_rel.as_posix()

    root = root.resolve()
    ticket = root / ticket_id
    vdi = ticket / "vdi"
    staging_root = root / ".tmp" / ".vdi-staging"
    lock_root = root / ".tmp" / ".vdi-locks"
    staging_root.mkdir(parents=True, exist_ok=True)
    lock_root.mkdir(parents=True, exist_ok=True)
    with (lock_root / f"{ticket_id}.lock").open("a+b") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        ticket.mkdir(parents=True, exist_ok=True)
        recover_publish(vdi)
        batches = _manifest(vdi) if vdi.is_dir() else []
        existing = next((batch for batch in batches if batch.get("batchId") == batch_id), None)
        if existing is not None:
            # 进程可能在 VDI 原子切换完成后、写入 routedArchives 前退出；
            # 同一远端包再次处理时返回既有回执，避免重复覆盖或把幂等恢复误报为失败。
            return existing
        stage = Path(tempfile.mkdtemp(prefix=f"{ticket_id}-", dir=staging_root))
        try:
            clone_tree(vdi, stage)
            files: list[dict] = []
            total_bytes = 0
            for target_name, source_file in sorted(normalized.items()):
                size = source_file.stat().st_size
                if shutil.disk_usage(root).free - size < min_free_bytes:
                    raise OSError("VDI 归档发布已触及本机磁盘安全水位")
                target = stage / target_name
                if target.exists() or target.is_symlink():
                    legacy = stage / ".batches" / "_legacy" / target_name
                    if not legacy.exists():
                        legacy.parent.mkdir(parents=True, exist_ok=True)
                        if target.is_file() and not target.is_symlink():
                            os.link(target, legacy)
                        else:
                            raise ValueError(f"VDI 目标路径不是普通文件: {target_name}")
                    target.unlink()
                target.parent.mkdir(parents=True, exist_ok=True)
                temporary = target.with_name(f".{target.name}.{uuid4().hex}.uploading")
                digest = hashlib.sha256()
                with source_file.open("rb") as reader, temporary.open("wb") as writer:
                    while block := reader.read(1024 * 1024):
                        writer.write(block)
                        digest.update(block)
                os.replace(temporary, target)
                size = target.stat().st_size
                total_bytes += size
                snapshot = stage / ".batches" / batch_id / target_name
                snapshot.parent.mkdir(parents=True, exist_ok=True)
                os.link(target, snapshot)
                files.append(
                    {
                        "path": target_name,
                        "sourcePath": source_by_target[target_name],
                        "snapshotPath": f".batches/{batch_id}/{target_name}",
                        "bytes": size,
                        "sha256": digest.hexdigest(),
                    }
                )
            receipt = {
                "batchId": batch_id,
                "component": (classification or {}).get("component", "remote-archive"),
                "sourceName": source_name,
                "sourceArchive": source_name,
                "uploadedAt": datetime.now(UTC).isoformat(),
                "fileCount": len(files),
                "bytes": total_bytes,
                "files": files,
                "classification": {
                    key: value
                    for key, value in (classification or {}).items()
                    if key not in {"mapping", "importSpec"}
                },
            }
            manifest = stage / MANIFEST_NAME
            manifest_tmp = stage / f"{MANIFEST_NAME}.{uuid4().hex}.tmp"
            manifest_tmp.write_text(json.dumps([*batches, receipt], ensure_ascii=False), encoding="utf-8")
            os.replace(manifest_tmp, manifest)
            summary = stage / SUMMARY_NAME
            summary_tmp = stage / f"{SUMMARY_NAME}.{uuid4().hex}.tmp"
            summary_tmp.write_text(
                json.dumps(
                    {
                        "batchCount": len(batches) + 1,
                        "latestBatch": {key: value for key, value in receipt.items() if key != "files"},
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            os.replace(summary_tmp, summary)
            publish(stage, vdi)
            return receipt
        finally:
            cleanup_workspace(stage)


def _component(value: str) -> str:
    if not value or value in {".", ".."} or "/" in value or "\\" in value or value.startswith("."):
        raise ValueError("组件名必须是单个非隐藏目录名")
    return value


def _manifest(root: Path) -> list[dict]:
    path = root / MANIFEST_NAME
    if not path.exists():
        return []
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, list):
        raise ValueError("VDI 批次清单格式错误")
    return data


def upload(
    root: Path,
    ticket_id: str,
    component: str,
    source: Path,
    batch_id: str,
    *,
    collected_at: str | None = None,
    instance: str | None = None,
    window_start: str | None = None,
    window_end: str | None = None,
    min_free_bytes: int = 0,
) -> dict:
    """复制一个组件批次，并在成功切换后返回可核对回执。"""
    validate_ticket_id(ticket_id)
    component = _component(component)
    if min_free_bytes < 0:
        raise ValueError("磁盘安全水位不能为负数")
    if not batch_id or any(
        char not in "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-" for char in batch_id
    ):
        raise ValueError("批次号只能含字母、数字、下划线和连字符")
    if not source.is_dir() or source.is_symlink():
        raise ValueError("来源必须是普通目录")
    for label, value in (("采集时间", collected_at), ("开始时间", window_start), ("结束时间", window_end)):
        if value is not None and datetime.fromisoformat(value).utcoffset() is None:
            raise ValueError(f"{label}必须带时区")
    if (
        window_start
        and window_end
        and datetime.fromisoformat(window_start) > datetime.fromisoformat(window_end)
    ):
        raise ValueError("故障窗口结束时间不能早于开始时间")

    root = root.resolve()
    ticket = root / ticket_id
    source = source.resolve()
    if source.is_relative_to(ticket) or source.is_relative_to(root / ".tmp"):
        raise ValueError("来源不能位于目标工单或同步临时目录内")
    vdi = ticket / "vdi"
    staging_root = root / ".tmp" / ".vdi-staging"
    lock_root = root / ".tmp" / ".vdi-locks"
    staging_root.mkdir(parents=True, exist_ok=True)
    lock_root.mkdir(parents=True, exist_ok=True)
    with (lock_root / f"{ticket_id}.lock").open("a+b") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        ticket.mkdir(parents=True, exist_ok=True)
        recover_publish(vdi)
        batches = _manifest(vdi) if vdi.is_dir() else []
        if any(batch.get("batchId") == batch_id for batch in batches):
            raise ValueError("该工单已有同名 VDI 批次")
        stage = Path(tempfile.mkdtemp(prefix=f"{ticket_id}-", dir=staging_root))
        try:
            clone_tree(vdi, stage)
            destination = stage / component
            destination.mkdir(parents=True, exist_ok=True)
            files: list[dict] = []
            total_bytes = 0
            for directory, dirs, names in os.walk(source, followlinks=False):
                for name in [*dirs, *names]:
                    if (Path(directory) / name).is_symlink():
                        raise ValueError("来源不能包含符号链接")
                for name in names:
                    original = Path(directory) / name
                    if not original.is_file():
                        raise ValueError("来源包含非普通文件")
                    relative = original.relative_to(source)
                    if any(part.startswith(".") for part in relative.parts):
                        raise ValueError("来源不能包含隐藏路径")
                    size = original.stat().st_size
                    total_bytes += size
                    if len(files) >= MAX_FILES or total_bytes > MAX_BYTES:
                        raise ValueError("VDI 批次超过文件或字节上限")
                    if shutil.disk_usage(root).free - size < min_free_bytes:
                        raise OSError("VDI 上传已触及本机磁盘安全水位")
                    target = destination / relative
                    target.parent.mkdir(parents=True, exist_ok=True)
                    if target.is_file() and not target.is_symlink():
                        legacy = stage / ".batches" / "_legacy" / component / relative
                        if not legacy.exists():
                            legacy.parent.mkdir(parents=True, exist_ok=True)
                            os.link(target, legacy)
                    digest = hashlib.sha256()
                    temporary = target.with_name(f".{target.name}.{uuid4().hex}.uploading")
                    written = 0
                    with original.open("rb") as reader, temporary.open("wb") as writer:
                        while block := reader.read(1024 * 1024):
                            writer.write(block)
                            digest.update(block)
                            written += len(block)
                    if written != size:
                        raise ValueError("来源文件在上传过程中发生变化")
                    os.replace(temporary, target)
                    snapshot = stage / ".batches" / batch_id / component / relative
                    snapshot.parent.mkdir(parents=True, exist_ok=True)
                    os.link(target, snapshot)
                    files.append(
                        {
                            "path": f"{component}/{relative.as_posix()}",
                            "snapshotPath": f".batches/{batch_id}/{component}/{relative.as_posix()}",
                            "bytes": size,
                            "sha256": digest.hexdigest(),
                        }
                    )
            if not files:
                raise ValueError("来源目录没有可上传的文件")
            receipt = {
                "batchId": batch_id,
                "component": component,
                "uploadedAt": datetime.now(UTC).isoformat(),
                "collectedAt": collected_at,
                "instance": instance,
                "windowStart": window_start,
                "windowEnd": window_end,
                "fileCount": len(files),
                "bytes": total_bytes,
                "files": files,
            }
            manifest = stage / MANIFEST_NAME
            manifest_tmp = stage / f"{MANIFEST_NAME}.{uuid4().hex}.tmp"
            manifest_tmp.write_text(json.dumps([*batches, receipt], ensure_ascii=False), encoding="utf-8")
            os.replace(manifest_tmp, manifest)
            summary = stage / SUMMARY_NAME
            summary_tmp = stage / f"{SUMMARY_NAME}.{uuid4().hex}.tmp"
            summary_tmp.write_text(
                json.dumps(
                    {
                        "batchCount": len(batches) + 1,
                        "latestBatch": {key: value for key, value in receipt.items() if key != "files"},
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            os.replace(summary_tmp, summary)
            publish(stage, vdi)
            return receipt
        finally:
            cleanup_workspace(stage)


def main() -> None:
    parser = argparse.ArgumentParser(description="将本机 VDI 资料合入指定工单并打印批次回执")
    parser.add_argument("--root", type=Path, default=Path("/sf/tickets"))
    parser.add_argument("--ticket", required=True)
    parser.add_argument("--component", required=True)
    parser.add_argument("--source", required=True, type=Path)
    parser.add_argument("--batch-id", required=True)
    parser.add_argument("--collected-at", help="带时区的 ISO 8601 采集时间")
    parser.add_argument("--instance", help="VDC 节点、客户端或其他组件实例")
    parser.add_argument("--window-start", help="带时区的故障窗口开始时间")
    parser.add_argument("--window-end", help="带时区的故障窗口结束时间")
    parser.add_argument("--min-free-bytes", type=int, default=DEFAULT_MIN_FREE_BYTES)
    args = parser.parse_args()
    result = upload(
        args.root,
        args.ticket,
        args.component,
        args.source,
        args.batch_id,
        collected_at=args.collected_at,
        instance=args.instance,
        window_start=args.window_start,
        window_end=args.window_end,
        min_free_bytes=args.min_free_bytes,
    )
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
