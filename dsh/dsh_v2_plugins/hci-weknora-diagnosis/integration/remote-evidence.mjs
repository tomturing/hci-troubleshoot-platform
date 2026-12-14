import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { posix as posixPath } from 'node:path'

const MAX_FILES = 200000
const MAX_SOURCE_BYTES = 64 * 1024 * 1024
const MAX_SEARCH_BYTES = 64 * 1024 * 1024
const MAX_ARCHIVE_ENTRIES = 100000
const MAX_ARCHIVE_MEMBER_BYTES = 64 * 1024 * 1024
const MAX_ARCHIVE_STREAM_BYTES = 2 * 1024 * 1024 * 1024
const DEFAULT_ARCHIVE_TIME_MS = 20000
const DEFAULT_REMOTE_TIMEOUT_MS = 65000
const CIRCUIT_BREAKER_COOLDOWN_MS = 60000
const MAX_REMOTE_CACHE_ENTRIES = 4

const remoteInventoryCache = new Map()
let circuitOpenUntil = 0
let lastCircuitError = ''

function hash(value) {
  return createHash('sha256').update(value).digest('hex')
}

function insidePosix(root, candidate) {
  const normalizedRoot = posixPath.resolve(root)
  const normalizedCandidate = posixPath.resolve(candidate)
  return normalizedCandidate === normalizedRoot
    || normalizedCandidate.startsWith(normalizedRoot.endsWith('/') ? normalizedRoot : `${normalizedRoot}/`)
}

function normalizeRelative(value) {
  if (typeof value !== 'string' || !value || value.includes('\\') || value.includes('\0') || posixPath.isAbsolute(value)) {
    throw new Error('Expected a relative path inside this support package')
  }
  const parts = value.split('/')
  if (parts.some(part => part === '..' || part === '.' || part === '')) {
    throw new Error('Expected a relative path inside this support package')
  }
  return parts.join('/')
}

export function getRemoteConfig(env = process.env) {
  return {
    enabled: env.DSH_MY_REMOTE_ENABLED === 'true',
    mountRoot: posixPath.resolve(env.DSH_MY_MOUNT_ROOT || '/home/dsh/remote-mounts/my/tickets'),
    remoteTicketsRoot: posixPath.resolve(env.DSH_MY_REMOTE_TICKETS_ROOT || '/sf/tickets'),
    sshAlias: (env.DSH_MY_SSH_ALIAS || 'my-acli').trim(),
    sshConfig: (env.DSH_MY_SSH_CONFIG || '/tmp/dsh-ssh/config').trim(),
  }
}

/**
 * 解析马来远程会话的证据根目录；非马来会话或未开启远程模式时返回 undefined。
 */
export function resolveRemoteEvidenceContext(owner, relativeDirectory, absoluteDirectory, env = process.env) {
  const cfg = getRemoteConfig(env)
  if (!cfg.enabled) return undefined
  if (typeof relativeDirectory !== 'string' || !relativeDirectory.trim()) return undefined

  const region = owner?.session?.header?.wecomTaskRegion
  const sessionCwd = owner?.session?.header?.cwd
  const matchesMount = value => typeof value === 'string' && value.trim()
    && insidePosix(cfg.mountRoot, posixPath.resolve(value))
    && posixPath.resolve(value) !== cfg.mountRoot

  if (region !== 'my' && !matchesMount(absoluteDirectory) && !matchesMount(sessionCwd)) {
    return undefined
  }

  const safeRel = normalizeRelative(relativeDirectory.trim())
  const virtualRoot = posixPath.resolve(cfg.mountRoot, safeRel)
  if (virtualRoot === cfg.mountRoot || !insidePosix(cfg.mountRoot, virtualRoot)) {
    throw new Error('WeCom remote task directory resolves outside its mount workspace')
  }
  const remoteRoot = posixPath.resolve(cfg.remoteTicketsRoot, safeRel)
  if (remoteRoot === cfg.remoteTicketsRoot || !insidePosix(cfg.remoteTicketsRoot, remoteRoot)) {
    throw new Error('WeCom remote task directory resolves outside its remote tickets root')
  }

  return {
    root: virtualRoot,
    remoteRoot,
    sourceRoot: undefined,
    isRemote: true,
    sshAlias: cfg.sshAlias,
    sshConfig: cfg.sshConfig,
  }
}

function logRemoteEvent(fields) {
  try {
    console.info(JSON.stringify({ component: 'hci-weknora-remote-evidence', ...fields }))
  } catch {
    // 忽略日志序列化异常
  }
}

// 马来主机远程执行脚本：全部用户输入仅通过 stdin JSON 传入，禁止拼接任何外部参数到命令中。
export const REMOTE_PYTHON_SCRIPT = String.raw`
import fnmatch
import gzip
import hashlib
import io
import json
import os
import re
import sqlite3
import subprocess
import sys
import tarfile
import time

MAX_FILES = ${MAX_FILES}
MAX_SOURCE_BYTES = ${MAX_SOURCE_BYTES}
MAX_SEARCH_BYTES = ${MAX_SEARCH_BYTES}
MAX_ARCHIVE_ENTRIES = ${MAX_ARCHIVE_ENTRIES}
MAX_ARCHIVE_MEMBER_BYTES = ${MAX_ARCHIVE_MEMBER_BYTES}
MAX_ARCHIVE_STREAM_BYTES = ${MAX_ARCHIVE_STREAM_BYTES}

def fail(msg, code="REMOTE_ERROR"):
    print(json.dumps({"ok": False, "code": code, "error": msg}, ensure_ascii=False))
    sys.exit(0)

def safe_rel(value):
    if not isinstance(value, str) or not value or "\\" in value or "\x00" in value or value.startswith("/"):
        raise ValueError("Expected a relative path inside this support package")
    parts = value.split("/")
    if any(p in ("", ".", "..") for p in parts):
        raise ValueError("Expected a relative path inside this support package")
    return "/".join(parts)

def inside(root, candidate):
    root_n = os.path.normpath(root)
    cand_n = os.path.normpath(candidate)
    return cand_n == root_n or cand_n.startswith(root_n + ("/" if not root_n.endswith("/") else ""))

def resolve_source_file(remote_root, rel_input):
    rel = safe_rel(rel_input)
    root_real = os.path.realpath(remote_root)
    lexical = os.path.normpath(os.path.join(root_real, rel))
    if not inside(root_real, lexical):
        raise ValueError("Source path escapes the analysis root")
    target = os.path.realpath(lexical)
    if not inside(root_real, target):
        raise ValueError("Symlink target is outside the approved source root")
    st = os.stat(target)
    if not os.path.isfile(target):
        raise ValueError("Only regular files can be read")
    return rel, target, st

def stat_fingerprint(path):
    try:
        st = os.stat(path)
        return f"{st.st_dev}:{st.st_ino}:{st.st_size}:{int(st.st_mtime * 1000)}:{int(st.st_ctime * 1000)}"
    except FileNotFoundError:
        return ""

def glob_to_regex(pattern):
    out = ["^"]
    for ch in (pattern or "*"):
        if ch == "*":
            out.append(".*")
        elif ch == "?":
            out.append(".")
        else:
            out.append(re.escape(ch))
    out.append("$")
    return re.compile("".join(out))

def build_inventory(remote_root, directory="", after_path="", entry_limit=MAX_FILES):
    root_real = os.path.realpath(remote_root)
    if not os.path.isdir(root_real):
        raise ValueError(f"Remote support root does not exist: {remote_root}")
    narrowed_rel = safe_rel(directory) if directory else ""
    narrowed = os.path.realpath(os.path.join(root_real, narrowed_rel)) if narrowed_rel else root_real
    if not inside(root_real, narrowed):
        raise ValueError("Inventory directory is outside approved source root")
    if not os.path.isdir(narrowed):
        raise ValueError("Inventory directory does not exist")

    files = []
    skipped = []
    complete = True
    entries_visited = 0
    last_visited = None

    def walk(cur_dir, prefix):
        nonlocal complete, entries_visited, last_visited
        try:
            with os.scandir(cur_dir) as it:
                entries = list(it)
        except Exception as exc:
            skipped.append({"path": prefix, "reason": f"inventory_error: {exc}"})
            return
        entries.sort(key=lambda e: e.name + ("/" if e.is_dir(follow_symlinks=False) else ""))
        for entry in entries:
            is_link = entry.is_symlink()
            is_dir = False if is_link else entry.is_dir(follow_symlinks=False)
            is_file = False if (is_link or is_dir) else entry.is_file(follow_symlinks=False)
            rel_path = f"{prefix}/{entry.name}" if prefix else entry.name
            sort_name = rel_path + ("/" if is_dir else "")
            if after_path and sort_name < after_path and not (is_dir and after_path.startswith(rel_path + "/")):
                continue
            already_visited = (rel_path == after_path) or (is_dir and after_path.startswith(rel_path + "/"))
            if not already_visited:
                entries_visited += 1
            if entries_visited > entry_limit:
                complete = False
                return
            if not already_visited:
                last_visited = f"{rel_path}/." if is_dir else rel_path
            if is_link:
                skipped.append({"path": rel_path, "reason": "symlink_target_outside_source_root"})
            elif is_dir:
                walk(os.path.join(cur_dir, entry.name), rel_path)
                if not complete:
                    return
            elif is_file:
                files.append(rel_path)
            else:
                skipped.append({"path": rel_path, "reason": "non_regular"})

    walk(narrowed, narrowed_rel)
    files.sort()
    root_fp = stat_fingerprint(root_real)
    meta_fp = stat_fingerprint(os.path.join(root_real, ".sync-meta.json"))
    return {
        "files": files,
        "skipped": skipped,
        "complete": complete,
        "entriesVisited": entries_visited,
        "nextInventoryPath": None if complete else last_visited,
        "generation": f"{root_fp}\0{meta_fp}",
    }

def op_inventory(req):
    return build_inventory(
        req["remote_root"],
        req.get("directory") or "",
        req.get("after_path") or "",
        int(req.get("entry_limit") or MAX_FILES),
    )

def op_read(req):
    rel, target, st = resolve_source_file(req["remote_root"], req["path"])
    start_line = int(req.get("start_line", 1))
    line_count = int(req.get("line_count", 120))
    column_start = int(req.get("column_start", 0))
    max_chars = int(req.get("max_chars", 32000))
    large = st.st_size > MAX_SOURCE_BYTES

    lines = []
    chars = 0
    total_lines = 0
    selecting_stopped = False
    exhausted = True
    digest = None if large else hashlib.sha256()

    with open(target, "rb") as fh:
        raw_bytes = 0
        started = time.monotonic()
        while True:
            raw_line = fh.readline(1024 * 1024)
            if not raw_line:
                break
            if b"\x00" in raw_line:
                raise ValueError("Binary source unsupported; use a source adapter")
            if digest is not None:
                raw_bytes += len(raw_line)
                if raw_bytes > MAX_SOURCE_BYTES:
                    raise ValueError("Source exceeds per-file or remaining search byte budget")
                digest.update(raw_line)
            else:
                raw_bytes += len(raw_line)
                if raw_bytes >= MAX_ARCHIVE_STREAM_BYTES or (time.monotonic() - started) * 1000 > 20000:
                    raise ValueError("Large source read budget exhausted; narrow the line range")

            # 如果上一行以 \r\n 或 \n 结束才是完整行
            total_lines += 1
            text_line = raw_line.decode("utf-8")
            if text_line.endswith("\r\n"):
                text_line = text_line[:-2]
            elif text_line.endswith("\n"):
                text_line = text_line[:-1]

            if not selecting_stopped and total_lines >= start_line and len(lines) < line_count and chars < max_chars:
                full_len = len(text_line)
                cap = max(0, max_chars - chars)
                slice_text = text_line[column_start:column_start + cap]
                item = {"line": total_lines, "text": slice_text}
                if column_start > 0:
                    item["column_start"] = column_start
                if column_start > 0 or len(slice_text) < full_len:
                    item["line_truncated"] = True
                    item["total_chars"] = full_len
                    item["next_column"] = (column_start + len(slice_text)) if (column_start + len(slice_text) < full_len) else None
                lines.append(item)
                chars += len(slice_text) + 1
                if len(slice_text) < max(0, full_len - column_start):
                    selecting_stopped = True
            if large and (selecting_stopped or len(lines) >= line_count or chars >= max_chars):
                exhausted = False
                break

    after = os.stat(target)
    if after.st_size != st.st_size or after.st_mtime != st.st_mtime:
        raise ValueError("Source changed during read")
    if not lines:
        raise ValueError("start_line exceeds source length")

    end_line = lines[-1]["line"]
    mtime_ms = after.st_mtime * 1000.0
    ctime_ms = after.st_ctime * 1000.0
    res = {
        "path": rel,
        "start_line": start_line,
        "end_line": end_line,
        "total_lines": total_lines if exhausted else None,
        "lines": lines,
        "file_mtime_ms": mtime_ms,
        "mtime_is_event_time": False,
        "truncated": (not exhausted) or (end_line < total_lines),
        "next_line": (end_line + 1) if ((not exhausted) or (end_line < total_lines)) else None,
    }
    if large:
        fp_src = f"{rel}:{after.st_size}:{mtime_ms}:{ctime_ms}"
        res["source_fingerprint"] = hashlib.sha256(fp_src.encode("utf-8")).hexdigest()
    else:
        res["source_sha256"] = digest.hexdigest()
    return res

def op_search(req):
    t0 = time.monotonic()
    remote_root = req["remote_root"]
    queries = req["queries"]
    match_mode = req.get("match_mode", "any")
    pattern = req.get("pattern", "*")
    limit = int(req.get("limit", 30))
    after_path = req.get("after_path")
    after_byte = int(req.get("after_byte", 0))
    after_line = int(req.get("after_line", 0))
    directory = req.get("directory") or ""
    entry_limit = int(req.get("entry_limit", MAX_FILES))

    matcher = glob_to_regex(pattern)
    inv = build_inventory(remote_root, directory, after_path or "", entry_limit)
    candidates = [
        p for p in inv["files"]
        if matcher.match(p) and (after_path is None or p > after_path or (p == after_path and after_byte > 0))
    ]
    matches = []
    skipped = list(inv["skipped"])
    bytes_scanned = 0
    files_scanned = 0
    complete = inv["complete"]
    stop_reason = None if inv["complete"] else "inventory_limit"
    last_complete_path = after_path
    next_byte = 0
    next_line = 0

    for rel in candidates:
        if bytes_scanned >= MAX_SEARCH_BYTES or len(matches) >= limit:
            complete = False
            stop_reason = "byte_budget" if bytes_scanned >= MAX_SEARCH_BYTES else "result_limit"
            break
        try:
            _, target, st = resolve_source_file(remote_root, rel)
            start_b = after_byte if rel == after_path else 0
            start_l = after_line if rel == after_path else 0
            budget = MAX_SEARCH_BYTES - bytes_scanned
            file_bytes = 0
            file_lines = 0
            cursor_b = start_b
            limited = False
            file_matches = []
            with open(target, "rb") as fh:
                if start_b > 0:
                    fh.seek(start_b)
                while file_bytes < budget:
                    raw_line = fh.readline(min(1024 * 1024, budget - file_bytes))
                    if not raw_line:
                        break
                    if b"\x00" in raw_line:
                        raise ValueError("Binary source unsupported; use a source adapter")
                    # 若未到 EOF 且不以 \n 结束说明预算截断了半行
                    at_eof = (start_b + file_bytes + len(raw_line)) >= st.st_size
                    if not raw_line.endswith(b"\n") and not at_eof:
                        break
                    file_bytes += len(raw_line)
                    file_lines += 1
                    cursor_b = start_b + file_bytes
                    text_line = raw_line.decode("utf-8")
                    if text_line.endswith("\r\n"):
                        text_line = text_line[:-2]
                    elif text_line.endswith("\n"):
                        text_line = text_line[:-1]
                    hit_q = [q for q in queries if q in text_line]
                    is_hit = (len(hit_q) == len(queries)) if match_mode == "all" else (len(hit_q) > 0)
                    if is_hit:
                        file_matches.append({
                            "path": rel,
                            "line": start_l + file_lines,
                            "text": text_line[:1200],
                            "matched_queries": hit_q,
                            "excerpt_truncated": len(text_line) > 1200,
                            "needs_read": True,
                        })
                        if len(matches) + len(file_matches) >= limit:
                            limited = True
                            break
            after_st = os.stat(target)
            if after_st.st_size != st.st_size or after_st.st_mtime != st.st_mtime:
                raise ValueError("Source changed during search")
            bytes_scanned += file_bytes
            files_scanned += 1
            matches.extend(file_matches)
            last_complete_path = rel
            if cursor_b < st.st_size:
                complete = False
                stop_reason = "result_limit" if limited else "byte_budget"
                next_byte = cursor_b
                next_line = start_l + file_lines
                if next_byte == 0:
                    skipped.append({"path": rel, "reason": "single_line_exceeds_search_budget; use support_read column slices"})
                break
        except Exception as exc:
            skipped.append({"path": rel, "reason": str(exc)})

    if complete and not skipped:
        coverage = "complete"
    elif stop_reason == "byte_budget":
        coverage = "partial_byte_budget"
    elif stop_reason == "result_limit":
        coverage = "partial_result_limit"
    elif stop_reason == "inventory_limit":
        coverage = "partial_inventory_limit"
    elif skipped:
        coverage = "partial_skipped_sources"
    else:
        coverage = "partial"

    return {
        "queries": queries,
        "match_mode": match_mode,
        "pattern": pattern,
        "matches": matches,
        "coverage": coverage,
        "search_complete": coverage == "complete",
        "next_after_path": inv["nextInventoryPath"] if stop_reason == "inventory_limit" else (None if complete else last_complete_path),
        "next_after_byte": next_byte,
        "next_after_line": next_line,
        "directory": directory,
        "files_scanned": files_scanned,
        "candidate_files": len(candidates),
        "entries_visited": inv["entriesVisited"],
        "bytes_scanned": bytes_scanned,
        "elapsed_ms": round((time.monotonic() - t0) * 1000),
        "skipped_count": len(skipped),
        "skipped": skipped[:100],
        "skipped_truncated": len(skipped) > 100,
    }

def open_tar_stream(target, rel):
    if rel.endswith((".tar.zst", ".tar.zstd")):
        proc = subprocess.Popen(["zstd", "-dc", target], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        return tarfile.open(fileobj=proc.stdout, mode="r|*"), proc
    if rel.endswith((".tar.gz", ".tgz")):
        return tarfile.open(target, mode="r|gz"), None
    if rel.endswith(".tar"):
        return tarfile.open(target, mode="r|"), None
    raise ValueError("Expected .tar, .tar.gz, .tgz, .tar.zst, or .tar.zstd")

def op_archive_inventory(req):
    t0 = time.monotonic()
    rel, target, _ = resolve_source_file(req["remote_root"], req["path"])
    pattern = req.get("member_pattern") or "*"
    matcher = glob_to_regex(pattern)
    offset = int(req.get("offset", 0))
    limit = int(req.get("limit", 100))
    max_time_ms = int(req.get("max_time_ms", 20000))
    matched = []
    entries = 0
    complete = True
    stop_reason = None
    tf, proc = open_tar_stream(target, rel)
    try:
        for member in tf:
            if entries >= MAX_ARCHIVE_ENTRIES:
                complete = False
                stop_reason = "entry_budget"
                break
            if (time.monotonic() - t0) * 1000 > max_time_ms:
                complete = False
                stop_reason = "time_budget"
                break
            entries += 1
            if member.isreg():
                m_path = member.name.lstrip("./")
                if matcher.match(m_path):
                    matched.append({"path": m_path, "size": member.size})
    finally:
        tf.close()
        if proc is not None:
            proc.terminate()
            proc.wait(timeout=2)
    page = matched[offset:offset + limit]
    return {
        "archive_path": rel,
        "member_pattern": pattern,
        "members": page,
        "matched_count": len(matched),
        "archive_complete": complete,
        "stop_reason": stop_reason,
        "entries_visited": entries,
        "bytes_streamed": 0,
        "elapsed_ms": round((time.monotonic() - t0) * 1000),
        "next_offset": (offset + len(page)) if (offset + len(page) < len(matched)) else None,
    }

def op_archive_read(req):
    t0 = time.monotonic()
    rel, target, st = resolve_source_file(req["remote_root"], req["path"])
    member_name = safe_rel(req["member"])
    start_line = int(req.get("start_line", 1))
    line_count = int(req.get("line_count", 120))
    max_chars = int(req.get("max_chars", 32000))
    max_time_ms = int(req.get("max_time_ms", 20000))
    lines = []
    total_lines = 0
    chars = 0
    found = False
    complete = True
    stop_reason = None
    tf, proc = open_tar_stream(target, rel)
    try:
        for member in tf:
            if (time.monotonic() - t0) * 1000 > max_time_ms:
                complete = False
                stop_reason = "time_budget"
                break
            m_path = member.name.lstrip("./")
            if member.isreg() and m_path == member_name:
                if member.size > MAX_ARCHIVE_MEMBER_BYTES:
                    raise ValueError("Archive member exceeds read budget")
                found = True
                fh = tf.extractfile(member)
                for raw in fh:
                    if b"\x00" in raw:
                        raise ValueError("Archive member is binary or contains NUL bytes")
                    total_lines += 1
                    txt = raw.decode("utf-8").rstrip("\r\n")
                    if total_lines >= start_line and len(lines) < line_count and chars < max_chars:
                        cap = max(0, max_chars - chars)
                        slice_txt = txt[:cap]
                        lines.append({"line": total_lines, "text": slice_txt})
                        chars += len(slice_txt) + 1
                break
    finally:
        tf.close()
        if proc is not None:
            proc.terminate()
            proc.wait(timeout=2)
    if not found:
        raise ValueError("Archive member not found" if complete else "Archive member not reached before budget")
    mtime_ms = st.st_mtime * 1000.0
    id_raw = f"{rel}:{st.st_size}:{mtime_ms}:{member_name}"
    return {
        "archive_path": rel,
        "member_path": member_name,
        "path": f"{rel}!{member_name}",
        "identity": hashlib.sha256(id_raw.encode("utf-8")).hexdigest(),
        "start_line": start_line,
        "end_line": lines[-1]["line"] if lines else 0,
        "total_lines": total_lines,
        "lines": lines,
        "archive_complete": complete,
        "stop_reason": stop_reason,
        "elapsed_ms": round((time.monotonic() - t0) * 1000),
        "truncated": total_lines >= start_line + len(lines),
        "next_line": (start_line + len(lines)) if (total_lines >= start_line + len(lines)) else None,
    }

def op_archive_search(req):
    t0 = time.monotonic()
    rel, target, _ = resolve_source_file(req["remote_root"], req["path"])
    queries = req["queries"]
    match_mode = req.get("match_mode", "any")
    pattern = req.get("member_pattern") or "*"
    matcher = glob_to_regex(pattern)
    limit = int(req.get("limit", 30))
    max_time_ms = int(req.get("max_time_ms", 20000))
    matches = []
    entries = 0
    complete = True
    stop_reason = None
    tf, proc = open_tar_stream(target, rel)
    try:
        for member in tf:
            if entries >= MAX_ARCHIVE_ENTRIES:
                complete = False
                stop_reason = "entry_budget"
                break
            if (time.monotonic() - t0) * 1000 > max_time_ms:
                complete = False
                stop_reason = "time_budget"
                break
            entries += 1
            m_path = member.name.lstrip("./")
            if not member.isreg() or not matcher.match(m_path) or member.size > MAX_ARCHIVE_MEMBER_BYTES or len(matches) >= limit:
                continue
            fh = tf.extractfile(member)
            line_no = 0
            for raw in fh:
                if b"\x00" in raw:
                    break
                line_no += 1
                txt = raw.decode("utf-8", errors="replace").rstrip("\r\n")
                hit_q = [q for q in queries if q in txt]
                is_hit = (len(hit_q) == len(queries)) if match_mode == "all" else (len(hit_q) > 0)
                if is_hit:
                    matches.append({
                        "member_path": m_path,
                        "line": line_no,
                        "text": txt[:1200],
                        "matched_queries": hit_q,
                        "excerpt_truncated": len(txt) > 1200,
                        "needs_read": True,
                    })
                    if len(matches) >= limit:
                        break
    finally:
        tf.close()
        if proc is not None:
            proc.terminate()
            proc.wait(timeout=2)
    is_complete = complete and len(matches) < limit
    return {
        "archive_path": rel,
        "queries": queries,
        "match_mode": match_mode,
        "member_pattern": pattern,
        "matches": matches,
        "coverage": "complete" if is_complete else ("partial_result_limit" if len(matches) >= limit else f"partial_{stop_reason or 'archive'}"),
        "search_complete": is_complete,
        "entries_visited": entries,
        "bytes_streamed": 0,
        "elapsed_ms": round((time.monotonic() - t0) * 1000),
    }

def op_sqlite_schema(req):
    rel, target, _ = resolve_source_file(req["remote_root"], req["path"])
    conn = sqlite3.connect(f"file:{target}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    try:
        rows = conn.execute("SELECT name, type, sql FROM sqlite_master WHERE type IN ('table','view') ORDER BY name LIMIT 500").fetchall()
        objects = [dict(r) for r in rows]
        return {"path": rel, "objects": objects}
    finally:
        conn.close()

def op_sqlite_query(req):
    rel, target, st = resolve_source_file(req["remote_root"], req["path"])
    sql = req["sql"]
    limit = int(req.get("limit", 100))
    params = req.get("params") or []
    conn = sqlite3.connect(f"file:{target}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    try:
        rows = conn.execute(f"SELECT * FROM ({sql}) AS bounded_query LIMIT ?", [*params, limit + 1]).fetchall()
        truncated = len(rows) > limit
        normalized = []
        for r in rows[:limit]:
            d = {}
            for k in r.keys():
                v = r[k]
                if isinstance(v, (bytes, bytearray)):
                    v = f"<blob:{len(v)}>"
                d[k] = v
            normalized.append(d)
        lines_txt = [json.dumps(r, ensure_ascii=False) for r in normalized]
        mtime_ms = st.st_mtime * 1000.0
        id_raw = f"{rel}:{st.st_size}:{mtime_ms}:{sql}:{json.dumps(params, ensure_ascii=False)}"
        return {
            "path": rel,
            "sql": sql,
            "params": params,
            "rows": normalized,
            "lines": [{"line": i + 1, "text": t} for i, t in enumerate(lines_txt)],
            "identity": hashlib.sha256(id_raw.encode("utf-8")).hexdigest(),
            "row_count": len(normalized),
            "truncated": truncated,
        }
    finally:
        conn.close()

OPS = {
    "inventory": op_inventory,
    "read": op_read,
    "search": op_search,
    "archive_inventory": op_archive_inventory,
    "archive_read": op_archive_read,
    "archive_search": op_archive_search,
    "sqlite_schema": op_sqlite_schema,
    "sqlite_query": op_sqlite_query,
}

def main():
    try:
        req = json.loads(sys.stdin.read())
        op = req.get("op")
        if op not in OPS:
            fail(f"Unsupported remote op: {op}")
        data = OPS[op](req)
        print(json.dumps({"ok": True, "data": data}, ensure_ascii=False))
    except Exception as exc:
        fail(str(exc))

if __name__ == "__main__":
    main()
`

const REMOTE_PYTHON_SCRIPT_B64 = Buffer.from(REMOTE_PYTHON_SCRIPT, 'utf8').toString('base64')

export function buildRemoteSshArgs(roots) {
  const args = []
  if (roots?.sshConfig) args.push('-F', roots.sshConfig)
  args.push(
    '-o', 'BatchMode=yes',
    '-o', 'ConnectTimeout=10',
    '-o', 'ServerAliveInterval=30',
    '-o', 'ServerAliveCountMax=3',
    '-o', 'ControlMaster=auto',
    '-o', 'ControlPersist=10m',
    roots?.sshAlias || 'my-acli',
    // SSH 会把远端参数拼接后交由远端 login shell 解析；Base64 编码可彻底避免换行和引号被拆散。
    `python3 -c 'import base64;exec(base64.b64decode("${REMOTE_PYTHON_SCRIPT_B64}"))'`,
  )
  return args
}

function defaultSshExecutor(roots, payload, timeoutMs = DEFAULT_REMOTE_TIMEOUT_MS) {
  return new Promise((resolvePromise, rejectPromise) => {
    const args = buildRemoteSshArgs(roots)

    const child = spawn('ssh', args, { stdio: ['pipe', 'pipe', 'pipe'] })
    const stdoutChunks = []
    const stderrChunks = []
    let settled = false

    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      child.kill('SIGKILL')
      rejectPromise(new Error(`Remote SSH evidence command timed out after ${timeoutMs}ms`))
    }, timeoutMs)

    child.stdout.on('data', chunk => stdoutChunks.push(chunk))
    child.stderr.on('data', chunk => stderrChunks.push(chunk))
    child.on('error', err => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      rejectPromise(err)
    })
    child.on('close', code => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      const stdout = Buffer.concat(stdoutChunks).toString('utf8').trim()
      const stderr = Buffer.concat(stderrChunks).toString('utf8').trim()
      if (code !== 0) {
        rejectPromise(new Error(`Remote SSH exited with code ${code}: ${stderr || stdout || 'unknown error'}`))
        return
      }
      try {
        resolvePromise(JSON.parse(stdout))
      } catch (err) {
        rejectPromise(new Error(`Failed to parse remote SSH JSON output: ${err instanceof Error ? err.message : String(err)}`))
      }
    })

    child.stdin.write(JSON.stringify(payload))
    child.stdin.end()
  })
}

export async function runRemoteOp(roots, op, payload, config = {}) {
  const traceId = randomUUID()
  const now = Date.now()
  if (now < circuitOpenUntil) {
    logRemoteEvent({ traceId, event: 'circuit_open', op, remoteRoot: roots.remoteRoot, cooldownMs: circuitOpenUntil - now })
    throw new Error(`MY remote SSH circuit breaker open (${lastCircuitError || 'recent connection failure'})`)
  }

  const executor = typeof config.remoteExecutor === 'function' ? config.remoteExecutor : defaultSshExecutor
  const started = performance.now()
  try {
    const response = await executor(roots, { op, remote_root: roots.remoteRoot, ...payload })
    const elapsedMs = Math.round(performance.now() - started)
    if (!response || response.ok !== true) {
      const message = response?.error || 'Remote evidence operation failed'
      logRemoteEvent({ traceId, event: 'remote_op_error', op, remoteRoot: roots.remoteRoot, elapsedMs, error: message })
      throw new Error(message)
    }
    circuitOpenUntil = 0
    lastCircuitError = ''
    logRemoteEvent({ traceId, event: 'remote_op_ok', op, remoteRoot: roots.remoteRoot, elapsedMs })
    return response.data
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    const isTransportError = /Remote SSH|timed out|ECONNREFUSED|Connection refused|Permission denied|Host key/i.test(msg)
    if (isTransportError) {
      circuitOpenUntil = Date.now() + CIRCUIT_BREAKER_COOLDOWN_MS
      lastCircuitError = msg
      logRemoteEvent({ traceId, event: 'circuit_tripped', op, remoteRoot: roots.remoteRoot, error: msg })
    }
    throw err
  }
}

export async function remoteInventoryPaths(roots, matcher, refresh, directory, afterPath, entryLimit, config) {
  const key = `${roots.remoteRoot}\0${directory}\0${afterPath}\0${entryLimit}`
  if (refresh) {
    for (const cachedKey of remoteInventoryCache.keys()) {
      if (cachedKey.startsWith(`${roots.remoteRoot}\0`)) remoteInventoryCache.delete(cachedKey)
    }
  }
  const cached = remoteInventoryCache.get(key)
  if (cached && !refresh) {
    return { ...cached.data, files: cached.data.files.filter(matcher) }
  }
  while (remoteInventoryCache.size >= MAX_REMOTE_CACHE_ENTRIES) {
    remoteInventoryCache.delete(remoteInventoryCache.keys().next().value)
  }
  const data = await runRemoteOp(roots, 'inventory', {
    directory,
    after_path: afterPath,
    entry_limit: entryLimit,
  }, config)
  remoteInventoryCache.set(key, { generation: data.generation, data })
  return { ...data, files: data.files.filter(matcher) }
}

export function resetRemoteEvidenceStateForTest() {
  remoteInventoryCache.clear()
  circuitOpenUntil = 0
  lastCircuitError = ''
}
