"""本机受控合入 VDI 日志。调用方负责把现场资料传到本机后执行此命令。"""

from __future__ import annotations

import argparse
import fcntl
import hashlib
import json
import os
import shutil
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from .config import DEFAULT_MIN_FREE_BYTES
from .merge import clone_tree
from .models import validate_ticket_id
from .publisher import cleanup_workspace, publish, recover_publish

MANIFEST_NAME = ".vdi-batches.json"
SUMMARY_NAME = ".vdi-summary.json"
MAX_FILES = 200_000
MAX_BYTES = 400 * 1024**3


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
                "uploadedAt": datetime.now(timezone.utc).isoformat(),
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
