"""把解压完成的临时目录切换到正式路径。

唯一约束：work_dir 与 final_dir 必须在同一文件系统。
两者都在 <root> 下（.tmp/<id> 与 <id>/hci），因此新树由 rename 一次落位，
不会暴露半成品目录。旧树先移到同工单隐藏备份，发布失败时恢复。

旧版本不保留回收站：原件始终留在日志源服务器 `/sf/log` 上并有独立备份，
需要旧版本时重新同步一次即可。留一份"回收站"只会白占几十 GiB，
而这份占用恰恰不计入容量记账，是 2026-11-12 磁盘写满的隐性来源之一。
"""

from __future__ import annotations

import logging
import os
import shutil
import stat
import time
from pathlib import Path

logger = logging.getLogger(__name__)


def _backup_path(final_dir: Path) -> Path:
    branch = final_dir.name if final_dir.name in {"hci", "vdi", ".hci-guests"} else "ticket"
    root = final_dir.parent.parent if branch != "ticket" else final_dir.parent
    ticket_id = final_dir.parent.name if branch != "ticket" else final_dir.name
    return root / ".tmp" / ".publish-backups" / f"{ticket_id}-{branch}"


def recover_publish(final_dir: Path) -> None:
    """恢复中断的目录切换；新树已落位时清理旧树备份。"""
    backup = _backup_path(final_dir)
    if not backup.exists() and not backup.is_symlink():
        return
    if not final_dir.exists() and not final_dir.is_symlink():
        os.rename(backup, final_dir)
        logger.warning("恢复中断的旧产物 path=%s", final_dir)
        return
    make_removable(backup)
    shutil.rmtree(backup)
    logger.info("清理已发布的旧产物 path=%s", backup)


def publish(work_dir: Path, final_dir: Path, trash_dir: Path | None = None) -> Path | None:
    """把 work_dir 发布为 final_dir，返回被替换的旧版本路径（若存在）。

    `trash_dir` 参数只为兼容既有调用与测试保留，**不再使用**：
    旧版本直接删除，不进回收站。
    """
    recover_publish(final_dir)
    backup = _backup_path(final_dir)
    replaced = final_dir if final_dir.exists() or final_dir.is_symlink() else None
    if replaced is not None:
        backup.parent.mkdir(parents=True, exist_ok=True)
        os.rename(final_dir, backup)
    try:
        os.rename(work_dir, final_dir)
    except OSError:
        if replaced is not None:
            os.rename(backup, final_dir)
        raise
    if replaced is not None:
        try:
            recover_publish(final_dir)
        except OSError as exc:
            logger.warning("发布完成但旧产物清理失败 path=%s error=%s", backup, exc)
    logger.info("发布完成 path=%s", final_dir)
    return replaced


def purge_trash(trash_dir: Path) -> int:
    """清空回收站并返回释放的目录数。

    历史版本曾把旧产物 rename 到 `.trash` 并永久保留一份。现在不再写入，
    但存量必须被主动清掉——否则它们永远占着磁盘且不在 artifacts 记账里。
    """
    if not trash_dir.is_dir():
        return 0

    removed = 0
    for entry in list(trash_dir.iterdir()):
        if entry.is_dir() and (entry / "vdi").exists():
            logger.warning("历史回收目录含人工 VDI 内容，保留待恢复 path=%s", entry)
            continue
        try:
            if entry.is_dir() and not entry.is_symlink():
                make_removable(entry)
                shutil.rmtree(entry)
            else:
                entry.unlink()
        except OSError as exc:
            logger.error("清理回收站失败 path=%s error=%s", entry, exc)
            continue
        removed += 1
    if removed:
        logger.info("回收站已清空 count=%d path=%s", removed, trash_dir)
    return removed


# 多包合并工作区里，已下载归档统一放在这个子目录：任务是按包串行处理的，
# 已合并成功的归档会立刻删除；失败时保留下来的部分供 rsync --partial 续传。
MERGE_ARCHIVES_DIR = "archives"


def prepare_merge_workspace(work_dir: Path) -> int:
    """清理多包合并工作区：只保留 `archives/`，其余中间态全部删除。

    为什么保留 archives：一个包里可能失败在解压/合并阶段，下次重试必须能续传；
    为什么删除 build/extract：半套合并树与半套解压产物若留着，会把"旧包内容"
    混进新一次发布，用户看到的是脏目录。
    """
    if not work_dir.is_dir():
        return 0

    removed = 0
    for entry in work_dir.iterdir():
        if entry.name == MERGE_ARCHIVES_DIR and entry.is_dir() and not entry.is_symlink():
            continue
        try:
            if entry.is_dir() and not entry.is_symlink():
                make_removable(entry)
                shutil.rmtree(entry)
            else:
                entry.unlink()
        except OSError as exc:
            logger.warning("清理合并工作区失败 path=%s error=%s", entry, exc)
            continue
        removed += 1
    return removed


def cleanup_workspace(work_dir: Path) -> None:
    """失败路径上的清理。

    不能只用 rmtree(ignore_errors=True)：解压产物里存在权限为 000 的文件、
    缺执行位的目录，rmtree 会在中途失败但异常被吞掉，日志却照常打印
    "已清理"，于是 .tmp 里越积越多（实测单机 588 个残留目录），
    属于"谎报成功 + 静默泄漏"。这里改为：先补权限再删，失败必须留痕。
    """
    if not work_dir.exists():
        return

    try:
        make_removable(work_dir)
        shutil.rmtree(work_dir)
    except OSError as exc:
        logger.error("清理临时目录失败 path=%s error=%s 残留需人工或下次启动处理", work_dir, exc)
        return
    logger.info("已清理临时目录 path=%s", work_dir)


def prepare_workspace(work_dir: Path, keep: str) -> int:
    """为「可续传」准备临时目录：只保留已下载的归档，其余解压产物全部清掉。

    为什么必须清：work_dir 现在按工单号固定（不再带 job_id），上次失败留下的
    半套解压产物会和这次解出来的混在一起，publish 出去的目录就是脏的。
    为什么必须留归档：65 GiB 级的包重拉一次要几十分钟，`rsync --partial`
    只有看到上次的文件才谈得上续传。

    返回清理条目数。
    """
    if not work_dir.is_dir():
        return 0

    removed = 0
    for entry in work_dir.iterdir():
        # rsync --inplace 直接写目标文件；仍保留点开头的同名临时文件以防万一。
        if entry.name == keep or entry.name.startswith(f".{keep}."):
            continue
        try:
            if entry.is_dir():
                make_removable(entry)
                shutil.rmtree(entry)
            else:
                entry.unlink()
        except OSError as exc:
            logger.warning("清理临时条目失败 path=%s error=%s", entry, exc)
            continue
        removed += 1
    return removed


def cleanup_stale_workspaces(
    tmp_root: Path,
    max_age_seconds: float,
    protected: set[str] | frozenset[str] = frozenset(),
) -> int:
    """回收 `.tmp` 下超龄的半成品，返回清理条目数。

    work_dir 按工单号固定之后，失败残留会一直留着供续传——这必须有回收阀门，
    否则一个再也不会被重试的工单会永久占着几十 GiB。
    判据用 mtime：`rsync --inplace` 持续写入会不断刷新它，
    所以"正在下载"的目录不会被误判成陈旧。

    `protected` 是正在同步的工单号：容量检查可能在任务中途执行，活跃 work_dir
    即使暂时没刷新 mtime 也不能删，否则会毁掉 rsync 续传与当前解压产物。
    """
    if not tmp_root.is_dir():
        return 0

    cutoff = time.time() - max_age_seconds
    removed = 0
    for entry in tmp_root.iterdir():
        if entry.name in protected or entry.name in {
            ".publish-backups",
            ".vdi-staging",
            ".vdi-locks",
            ".hci-guest-locks",
            ".hci-guest-staging",
            ".vdi-upload",
            ".manual-intents",
        }:
            continue
        try:
            info = entry.stat()
        except OSError:
            continue
        if info.st_mtime > cutoff:
            continue
        try:
            if entry.is_dir():
                make_removable(entry)
                shutil.rmtree(entry)
            else:
                entry.unlink()
        except OSError as exc:
            logger.error("回收陈旧临时目录失败 path=%s error=%s", entry, exc)
            continue
        removed += 1
        logger.info("已回收陈旧临时目录 path=%s age_min=%.0f", entry, (time.time() - info.st_mtime) / 60)
    return removed


def make_removable(root: Path) -> None:
    """给目录树补上属主读写执行位，使 rmtree 能够真正删掉。

    删除文件依赖父目录的 w+x，删除目录还依赖目录自身的 w+x，
    因此两类条目都要补，且目录必须先于其子项生效（os.walk 自顶向下）。
    """
    want_dir = stat.S_IRWXU
    want_file = stat.S_IRUSR | stat.S_IWUSR
    uid = os.getuid()

    def widen(path: Path, want: int) -> None:
        try:
            info = os.lstat(path)
        except OSError:
            return
        if not (stat.S_ISDIR(info.st_mode) or stat.S_ISREG(info.st_mode)):
            return
        if info.st_uid != uid:
            return
        mode = stat.S_IMODE(info.st_mode)
        if mode & want == want:
            return
        try:
            os.chmod(path, mode | want)
        except OSError:
            # 补不上就交给上层的 rmtree 报错，由调用方记录残留。
            return

    widen(root, want_dir)
    for dirpath, dirnames, filenames in os.walk(root, followlinks=False):
        for name in dirnames:
            widen(Path(dirpath) / name, want_dir)
        for name in filenames:
            widen(Path(dirpath) / name, want_file)
