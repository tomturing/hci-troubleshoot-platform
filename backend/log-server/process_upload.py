#!/usr/bin/env python3
"""独立上传处理进程：合片 -> MD5 -> 移动归档

由 app.py 在收齐所有分片后，以 subprocess.Popen(start_new_session=True) 启动，
运行在 gunicorn 进程之外。这样耗时的合片与 MD5 计算不会阻塞 gevent worker 的
事件循环，从而避免心跳超时（历史上 80GB 上传即因此被 master 杀掉 worker）。

用法: python3 process_upload.py <upload_id>
成功退出码 0；失败退出码 1；参数错误退出码 2。
"""
import fcntl
import hashlib
import json
import logging
import os
import shutil
import struct
import sys
import time
from contextlib import contextmanager, suppress
from datetime import UTC, datetime
from logging.handlers import RotatingFileHandler

import archive_index

# ---- 配置（与 app.py 保持一致，支持环境变量覆盖以便测试隔离）----
UPLOAD_FOLDER = os.environ.get('ACLI_UPLOAD_FOLDER', '/sf/log')
TEMP_FOLDER = os.environ.get('ACLI_TEMP_FOLDER', '/tmp/acli_upload_chunks')
SESSION_STORE = os.environ.get('ACLI_SESSION_STORE', '/tmp/acli_upload_sessions')
MERGE_BUFFER = 1024 * 1024            # 1MB 缓冲（原 4KB，提速数倍）
LOG_DIR = os.environ.get('ACLI_LOG_DIR', '/acli/logs')
LOG_FILE = os.path.join(LOG_DIR, 'upload_process.log')
FAIL_LOG_FILE = os.path.join(LOG_DIR, 'upload_failed.log')
LOG_MAX = 10 * 1024 * 1024
FAIL_LOG_MAX = 50 * 1024 * 1024


def setup_logging():
    logger = logging.getLogger('process_upload')
    logger.setLevel(logging.INFO)
    fmt = logging.Formatter('%(asctime)s - %(levelname)s - %(message)s')

    # 主日志：文件不可写（如运行用户无权限）时降级到 stderr，不阻断上传处理
    try:
        fh = RotatingFileHandler(LOG_FILE, maxBytes=LOG_MAX, backupCount=5, encoding='utf-8')
        fh.setFormatter(fmt)
        logger.addHandler(fh)
    except OSError as e:
        sys.stderr.write(f'WARN: 无法写入处理日志 {LOG_FILE}: {e}\n')
        sh = logging.StreamHandler(sys.stderr)
        sh.setFormatter(fmt)
        logger.addHandler(sh)

    # 失败日志单独写文件，便于监控告警（只记录 ERROR 级别）
    fail_logger = logging.getLogger('process_upload_fail')
    fail_logger.setLevel(logging.ERROR)
    try:
        ffh = RotatingFileHandler(FAIL_LOG_FILE, maxBytes=FAIL_LOG_MAX, backupCount=3, encoding='utf-8')
        ffh.setFormatter(fmt)
        fail_logger.addHandler(ffh)
    except OSError:
        pass

    return logger, fail_logger


log, fail_log = setup_logging()


def load_session(upload_id):
    path = os.path.join(SESSION_STORE, f"{upload_id}.json")
    if not os.path.exists(path):
        return None
    try:
        with open(path) as f:
            return json.load(f)
    except Exception as e:
        log.error(f"读取会话失败 {upload_id}: {e}")
        return None


def get_file_md5(filepath):
    hash_md5 = hashlib.md5()
    buffer_size = 4 * 1024 * 1024
    progress_interval = 200 * 1024 * 1024
    bytes_processed = 0
    last_log_time = time.time()
    file_size = os.path.getsize(filepath)
    try:
        with open(filepath, "rb") as f:
            for chunk in iter(lambda: f.read(buffer_size), b""):
                hash_md5.update(chunk)
                bytes_processed += len(chunk)
                if bytes_processed % progress_interval == 0 or time.time() - last_log_time >= 10:
                    pct = (bytes_processed / file_size) * 100
                    log.info(f"MD5进度: {pct:.1f}% ({bytes_processed/1024/1024:.0f}MB/{file_size/1024/1024:.0f}MB) {os.path.basename(filepath)}")
                    last_log_time = time.time()
        log.info(f"MD5计算完成 {os.path.basename(filepath)}")
        return hash_md5.hexdigest()
    except Exception as e:
        log.error(f"MD5计算失败 {filepath}: {e}")
        return None


def merge_chunks(session, upload_id):
    """按分片序号顺序合并为单个文件，合片过程中即删除各分片"""
    temp_filepath = session['temp_filepath']
    standardized = {str(k): v for k, v in session['chunks'].items()}
    indices = sorted(int(k) for k in standardized)
    # 摘要与合片在同一趟读盘里完成：原本单独的 get_file_md5 会把整个包再读一遍，
    # 100GB 归档就是白白多读 100GB。sha256 与 md5 一起算，边际成本只有哈希本身。
    hasher_sha = hashlib.sha256()
    hasher_md5 = hashlib.md5()
    with open(temp_filepath, 'wb') as outfile:
        for i in indices:
            key = str(i)
            p = standardized[key]
            if not os.path.exists(p):
                raise FileNotFoundError(f"分片缺失: {p}")
            with open(p, 'rb') as infile:
                while True:
                    data = infile.read(MERGE_BUFFER)
                    if not data:
                        break
                    outfile.write(data)
                    hasher_sha.update(data)
                    hasher_md5.update(data)
            os.remove(p)
    return temp_filepath, hasher_sha.hexdigest(), hasher_md5.hexdigest()


def cleanup_chunks(upload_id):
    """失败时清理该次上传残留的临时文件"""
    try:
        for name in os.listdir(TEMP_FOLDER):
            if name.startswith(upload_id) and name.endswith('.part'):
                with suppress(OSError):
                    os.remove(os.path.join(TEMP_FOLDER, name))
    except Exception:
        pass


@contextmanager
def _archive_dir_lock(target_dir):
    """对工单目录加排他锁，串行化"改名 / 删旧包 / 写缓存"这一段。"""
    fd = os.open(target_dir, os.O_RDONLY)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        yield
    finally:
        try:
            fcntl.flock(fd, fcntl.LOCK_UN)
        finally:
            os.close(fd)


def _drop_identical_archives(target_dir, sha256_hex, cache):
    """删除与新包内容完全相同的归档，返回 (已删除文件名, [(失败文件名, 原因)])。

    只看整文件 sha256：体积相同或名字相近都不算证据——同一工单重复采集出的
    包体积常常很接近，误删的代价是客户日志凭空消失，宁可多算一次摘要。
    摘要算不出来的（读盘错误、权限）一律按"不确定"处理，既不删也不拦。
    """
    removed = []
    failed = []
    for name in archive_index.zip_names(target_dir):
        path = os.path.join(target_dir, name)
        try:
            digest = archive_index.sha256_of(path, cache)
        except OSError as e:
            failed.append((name, f"摘要计算失败: {e}"))
            continue
        if digest != sha256_hex:
            continue
        try:
            os.remove(path)
            removed.append(name)
        except OSError as e:
            failed.append((name, f"删除失败: {e}"))
    return removed, failed


def _stamp_existing_archive(path):
    """把已存在的归档件改名加时间戳，返回改名后的路径。

    时间戳取旧文件自身的 mtime（即它当时的归档时刻），而不是当前时间：
    重传可能在数小时后才完成，用当前时间会让文件名里的时间与内容新旧对不上。
    极端情况下同秒重复（重传被打断后立刻又传一次），追加 -1/-2 递增后缀。
    """
    stamp = time.strftime("%Y%m%d%H%M%S", time.localtime(os.path.getmtime(path)))
    stem, ext = os.path.splitext(path)
    candidate = f"{stem}-{stamp}{ext}"
    index = 1
    while os.path.exists(candidate):
        candidate = f"{stem}-{stamp}-{index}{ext}"
        index += 1
    os.rename(path, candidate)
    return candidate


# ---- 归档结构校验（2026-12-01）----
# 只读文件头 4 字节与尾部最多 64 KiB，成本与包体量无关。
ZIP_LOCAL_SIGS = (b'PK\x03\x04', b'PK\x05\x06', b'PK\x07\x08')
ZIP_EOCD_SIG = b'PK\x05\x06'
ZIP64_EOCD_SIG = b'PK\x06\x06'
ZIP64_LOCATOR_SIG = b'PK\x06\x07'
ZIP_EOCD_MIN = 22
ZIP_EOCD_FULL = 56
ZIP_MAX_COMMENT = 65535
ZIP_UINT32_MAX = 0xFFFFFFFF
ZIP_UINT16_MAX = 0xFFFF


def _verify_zip64(handle, size, tail, eocd_index, end_of_cd):
    """zip64 归档（字段被 0xFFFFFFFF/0xFFFF 占位）的中央目录校验。"""
    locator_index = tail.rfind(ZIP64_LOCATOR_SIG, 0, eocd_index)
    if locator_index < 0 or eocd_index - locator_index != 20:
        raise ValueError("zip64 归档缺少 EOCD 定位记录（PK\\x06\\x07）")
    (zip64_offset,) = struct.unpack('<Q', tail[locator_index + 8:locator_index + 16])
    if not 0 < zip64_offset <= size - ZIP_EOCD_FULL:
        raise ValueError(f"zip64 归档 EOCD 偏移越界: {zip64_offset}，文件仅 {size} 字节")
    handle.seek(zip64_offset)
    header = handle.read(ZIP_EOCD_FULL)
    if len(header) < ZIP_EOCD_FULL or header[:4] != ZIP64_EOCD_SIG:
        raise ValueError("zip64 归档 EOCD 魔数不符（包被截断或不是 zip64）")
    entries, cd_size64, cd_offset64 = struct.unpack('<QQQ', header[32:56])
    if entries == 0:
        raise ValueError("归档内没有任何条目")
    if cd_offset64 + cd_size64 != zip64_offset:
        raise ValueError(
            f"zip64 中央目录位置不符: 声明 {cd_offset64}+{cd_size64}，"
            f"实际 EOCD 在 {zip64_offset}"
        )
    return entries


def verify_zip_archive(path):
    """确认合片结果是**结构闭合**的 zip，返回条目数；不是 zip 时返回 None。

    为什么"大小一致"不够（2026-12-01，Q2026113000061）：客户端上传时本地 zip
    还没写完（mtime 停在 24.9 MB），声明大小与分片数自洽，服务端"收齐分片"就
    落盘成正式归档。平台同步时 unzip 报 "cannot find zipfile directory"，整个
    工单每次都失败。大小校验只能证明"传的字节数等于声明的字节数"，证明不了
    "这个 zip 自己闭合"——所以必须在落盘前看结构。

    **只对 zip 生效**：历史上存在"扩展名是 .zip、实际是未压缩 tar"的归档
    （ticket-sync 的魔数判定就是为此加的），tar/gzip 等容器没有等价且低成本的
    闭合判据；在这里一刀切拒收会把这些包判死。非 zip 返回 None 由调用方告警，
    保持原有放行行为。

    zip 的判据（任一不满足即拒收，宁可在入口拒掉也不让坏包进入 /sf/log）：
    1. 文件头是 zip 本地头/空归档/跨盘标记；
    2. 尾部能定位到 EOCD；
    3. 非 zip64 时中央目录正好结束在 EOCD 起点；
    4. zip64 时能定位并解析 zip64 EOCD，中央目录同样首尾闭合；
    5. 不是分卷包（本服务只接受单文件归档）。
    """
    size = os.path.getsize(path)
    with open(path, 'rb') as handle:
        head = handle.read(4)
        if head not in ZIP_LOCAL_SIGS:
            return None
        if size < ZIP_EOCD_MIN:
            raise ValueError(f"归档过小，不可能是完整 zip: {size} 字节")
        tail_len = min(size, ZIP_EOCD_MIN + ZIP_MAX_COMMENT)
        handle.seek(size - tail_len)
        tail = handle.read()
        eocd_index = tail.rfind(ZIP_EOCD_SIG)
        if eocd_index < 0:
            raise ValueError(f"归档缺少中央目录（zip 未写完或被截断）: {size} 字节")
        if len(tail) - eocd_index < ZIP_EOCD_MIN:
            raise ValueError(f"归档尾部 EOCD 不完整（仅剩 {len(tail) - eocd_index} 字节）")
        disk_no, cd_disk, _, entries, cd_size, cd_offset = struct.unpack(
            '<HHHHII', tail[eocd_index + 4:eocd_index + 20]
        )
        if disk_no != 0 or cd_disk != 0:
            raise ValueError(f"归档是分卷 zip（disk={disk_no}/{cd_disk}），只接受单文件归档")
        end_of_cd = size - tail_len + eocd_index
        if (
            cd_offset == ZIP_UINT32_MAX
            or cd_size == ZIP_UINT32_MAX
            or entries == ZIP_UINT16_MAX
        ):
            return _verify_zip64(handle, size, tail, eocd_index, end_of_cd)
    if entries == 0:
        raise ValueError("归档内没有任何条目")
    if cd_offset + cd_size != end_of_cd:
        raise ValueError(
            f"归档中央目录位置不符: 声明 {cd_offset}+{cd_size}，实际 EOCD 在 {end_of_cd}"
        )
    return entries


def process(upload_id):
    t0 = time.time()
    session = load_session(upload_id)
    if not session:
        log.error(f"会话不存在或已处理: {upload_id}")
        return False
    filename = session.get('filename')
    trace_id = session.get('trace_id') or '-'
    upload_source = session.get('upload_source') or 'unknown'
    task_id = session.get('task_id')
    try:
        log.info(
            f"开始处理 upload_id={upload_id} file={filename} source={upload_source} "
            f"task_id={task_id or '-'} trace={trace_id}"
        )
        # 1. 合片
        merged_path, sha256_hex, md5_hex = merge_chunks(session, upload_id)
        # 1.3 内容完整性（SRC-2026-6674）：声明摘要是服务端从票据/表单写入会话
        # 的"预期字节"，合片得到的真实摘要必须逐字节相等。不符立刻 ValueError，
        # 且必须发生在落盘/替换之前——一旦 os.replace 完成，坏包已占住规范名。
        # 历史会话没有该字段时只留痕（读侧容忍历史数据，写侧新会话一律强制）。
        declared_sha256 = str(session.get('declared_sha256') or '').strip().lower()
        if declared_sha256 and declared_sha256 != sha256_hex:
            raise ValueError(
                f"合片摘要与声明不符: 声明 {declared_sha256}，实际 {sha256_hex}"
            )
        if not declared_sha256:
            log.warning(
                f"历史会话缺少 declared_sha256，跳过声明摘要比对 upload_id={upload_id} "
                f"trace={trace_id}"
            )
        # 1.5 大小校验（2026-10-31）：合片结果必须等于 init 声明的 file_size。
        # 为什么必须在这里拦：/upload_chunk 不校验分片边界，客户端若按错误的分片方案
        # 切片（例如源包在传输期间被重新生成），合片会得到大小不符的文件，而后续流程
        # 只把它 move 进归档 —— 坏包会被当成成功归档，且平台侧无从发现。
        actual_size = os.path.getsize(merged_path)
        expected_size = int(session.get("file_size") or 0)
        if expected_size > 0 and actual_size != expected_size:
            raise ValueError(
                f"合片大小不符: 声明 {expected_size} 字节，实际 {actual_size} 字节"
            )
        # 1.6 结构校验（2026-12-01）：大小自洽 ≠ 包可用。客户端在本地 zip 尚未
        # 写完时上传，声明大小与分片数都自洽，服务端会把"半截包"当成正式归档，
        # 平台同步时 unzip 报缺少中央目录、整单失败。入口拒收后，坏包既不会
        # 占住 /sf/log，也不会被自动巡检同步到平台。
        entries = verify_zip_archive(merged_path)
        if entries is None:
            # 写侧严格（SRC-2026-6674）：非 zip 容器默认拒收。历史上"名字是
            # .zip、实际是 tar"的归档由读侧按魔数兼容；写口不再无条件放行
            # 44 字节垃圾或任意容器。仅当运维显式开启环境变量、且会话由票据
            # 授权 legacy_container 时才保留旧行为（双开关，缺一不可）。
            legacy_allowed = (
                os.environ.get('ACLI_ALLOW_LEGACY_NON_ZIP', '').strip() == '1'
                and bool(session.get('allow_legacy_container'))
            )
            if not legacy_allowed:
                raise ValueError(
                    f"归档不是 zip 容器且未获授权: upload_id={upload_id} "
                    f"size={actual_size} trace={trace_id}"
                )
            log.warning(
                f"归档不是 zip（legacy 双开关已授权，按非 zip 容器放行）"
                f"upload_id={upload_id} size={actual_size} trace={trace_id}"
            )
        else:
            log.info(
                f"归档结构校验通过 upload_id={upload_id} size={actual_size} entries={entries} "
                f"trace={trace_id}"
            )
        # 2. 摘要已在合片时一并算出（见 merge_chunks），此处不再重复读盘
        # 3. 移动到归档目录（shutil.move 同分区为 rename，跨设备自动拷贝）
        base = filename[:-4] if filename.endswith('.zip') else filename
        target_dir = os.path.join(UPLOAD_FOLDER, base)
        os.makedirs(target_dir, exist_ok=True)
        target_path = os.path.join(target_dir, filename)

        # 覆盖规范名前检查授权（SRC-2026-6674）：票据未授予 force 时，
        # 目标已存在就拒收并保留旧包。必须放在 shutil.move / 改戳 / 判重删旧包
        # 之前——拒绝路径不能碰旧包的任何一个字节，也不能留下半截暂存件。
        allow_replace = bool(session.get('allow_replace'))
        if not allow_replace and os.path.exists(target_path):
            raise ValueError(
                f"覆盖未授权: {target_path} 已存在，票据未授予 force 权限 "
                f"upload_id={upload_id} trace={trace_id}"
            )

        # 先把新包挪进同目录的暂存名，再动旧包：任何时刻磁盘上都至少有一份完整
        # 归档。反过来做（先删旧再 move 新）在磁盘写满或 rename 失败时会让工单
        # 目录变空——删掉的还是客户唯一一份日志。
        #
        # 暂存名必须带 upload_id（2026-12-01）：固定名 ``Qxxx.zip.incoming`` 是
        # 全工单共用的，同工单两个包同时收尾时，后一个进程会 ``os.remove`` 掉前
        # 一个刚放好的完整暂存件，前者随之在 ``os.replace`` 处失败；更糟的时序是
        # 一方已把规范名改戳、另一方的暂存件已消失，最终目录里没有规范名，且摘
        # 要缓存会绑定到别人的文件上。带上 upload_id 后，每条收尾只碰自己的暂存
        # 件，跨进程互不可见。
        staged_path = f"{target_path}.{upload_id}.incoming"
        if os.path.exists(staged_path):
            os.remove(staged_path)
        shutil.move(merged_path, staged_path)

        finished_at_utc = datetime.now(UTC).isoformat()

        # 同目录归档必须串行：两个上传同时收尾时，一个在改名/删旧包，另一个在算
        # 摘要，会互相踩踏（删掉对方刚移动的文件、缓存写回覆盖）。flock 锁目录 fd，
        # 阻塞等待，跨进程有效；/sf/log 是本地盘，分布式锁语义不适用也不需要。
        with _archive_dir_lock(target_dir):
            # 先确认自己的暂存件完整，再动任何既有文件：暂存件丢失或大小不符时
            # 立刻失败，此时规范名还没被改名，旧包仍完整可交付。顺序反过来就会出现
            # 「旧包已改戳 → replace 失败 → 规范名缺失」的半成品目录。
            try:
                staged_size = os.path.getsize(staged_path)
            except OSError as exc:
                raise FileNotFoundError(f"暂存件丢失: {staged_path}") from exc
            if staged_size != actual_size:
                raise ValueError(
                    f"暂存件大小不符: 期望 {actual_size} 字节，实际 {staged_size} 字节"
                )

            cache = archive_index.load_cache(target_dir)
            archive_index.prune_cache(target_dir, cache)

            # 无条件判重：不看规范名在不在，因为历史副本可能只剩带戳名字
            # （人工改名、上一轮收尾异常都会造成这种目录）。
            removed, failed = _drop_identical_archives(target_dir, sha256_hex, cache)
            if removed:
                log.warning(
                    "归档内容重复（sha256=%s…），已删除旧包 %d 份: %s trace=%s",
                    sha256_hex[:12], len(removed), ", ".join(removed), trace_id,
                )
            for name, reason in failed:
                log.warning("旧包判重失败，保留 %s: %s trace=%s", name, reason, trace_id)

            if os.path.exists(target_path):
                # 走到这里说明规范名与新包内容不同（或删不掉）：规范名仍要指向
                # 最新包，所以把旧包改名加时间戳保留，并同步迁移缓存元数据。
                archived_path = _stamp_existing_archive(target_path)
                old_entry = cache.pop(filename, None)
                if isinstance(old_entry, dict):
                    cache[os.path.basename(archived_path)] = old_entry
                log.warning(
                    "归档已存在，旧包改存为 %s，新包占用 %s trace=%s",
                    archived_path, target_path, trace_id,
                )

            os.replace(staged_path, target_path)
            stat = os.stat(target_path)
            size = stat.st_size
            # 新包摘要与来源元数据顺手写进缓存：下次判重及 /case_status 查询 O(1) 读取。
            cache[filename] = archive_index.build_cache_entry(
                stat,
                sha256_hex,
                upload_source=upload_source,
                upload_id=upload_id,
                task_id=task_id,
                trace_id=trace_id if trace_id != '-' else None,
                finished_at=finished_at_utc,
            )
            archive_index.save_cache(target_dir, cache)
        # 4. 会话标记完成并回写摘要 —— **不再删除会话**
        # 平台要读 digest 才能校验"落盘字节 == 平台副本"；而旧的"404 即成功"判据
        # 只能证明处理进程跑完了。会话只有 2KB 左右，由 session_reaper.py 在 24h 后回收。
        session['status'] = 'done'
        session['digest'] = {'sha256': sha256_hex, 'md5': md5_hex, 'size': size}
        session['target_path'] = target_path
        session['finished_at'] = finished_at_utc
        session['last_updated'] = datetime.now().isoformat()
        try:
            tmp_path = os.path.join(SESSION_STORE, f"{upload_id}.json.tmp")
            with open(tmp_path, 'w') as f:
                json.dump(session, f)
            os.replace(tmp_path, os.path.join(SESSION_STORE, f"{upload_id}.json"))
        except Exception as we:
            log.error(f"写回完成状态出错 {upload_id}: {we} trace={trace_id}")
        cost = time.time() - t0
        log.info(
            f"处理完成 upload_id={upload_id} file={filename} source={upload_source} "
            f"task_id={task_id or '-'} size={size} sha256={sha256_hex} md5={md5_hex} "
            f"target={target_path} cost={cost:.1f}s trace={trace_id} "
            f"metric=upload_process_done_total"
        )
        return True
    except Exception as e:
        fail_log.error(
            f"处理失败 upload_id={upload_id} file={filename} source={upload_source} "
            f"trace={trace_id}: {e}",
            exc_info=True,
        )
        log.error(
            f"处理失败 upload_id={upload_id} file={filename} source={upload_source} "
            f"trace={trace_id} metric=upload_process_failed_total: {e}",
            exc_info=True,
        )
        # 失败原因写回会话（2026-10-31）：/upload_status 会把它透出，调用方据此立即
        # 判失败，而不是等到 archive_timeout 之后才知道。会话刻意保留 —— 删掉会话
        # 会让调用方读到 404 并把它当成"归档成功"，那是更坏的结果。
        try:
            session['status'] = 'failed'
            session['error'] = str(e)[:500]
            session['finished_at'] = datetime.now(UTC).isoformat()
            session['last_updated'] = datetime.now().isoformat()
            tmp_path = os.path.join(SESSION_STORE, f"{upload_id}.json.tmp")
            with open(tmp_path, 'w') as f:
                json.dump(session, f)
            os.replace(tmp_path, os.path.join(SESSION_STORE, f"{upload_id}.json"))
        except Exception as we:
            log.error(f"写回失败状态出错 {upload_id}: {we} trace={trace_id}")
        # 暂存件属于本次 upload_id，失败时只能清自己那一份，绝不能按固定名扫目录
        # （那会误删同工单另一条正常收尾的暂存件）。
        with suppress(OSError, NameError):
            if os.path.exists(staged_path):
                os.remove(staged_path)
        cleanup_chunks(upload_id)
        return False


if __name__ == '__main__':
    if len(sys.argv) < 2:
        print("usage: process_upload.py <upload_id>")
        sys.exit(2)
    uid = sys.argv[1]
    ok = process(uid)
    sys.exit(0 if ok else 1)
