#!/bin/bash
# 环境健康度检查：从黑盒日志（blackbox / vn-blackbox）提取故障时点的
# CPU 使用率、内存使用率、主机负载、网络 ping 四项指标。
#
# 用法：
#   ./env_health_check.sh -i <icare_id> [-t "<fault_time>"] [-H <fault_host>] [-w <分钟>] [-L <log_root>]
#
#   -i  icare 工单号（必填）
#   -t  故障时间（可选），如 "2026-11-06 10:23:33" 或 "2026-11-06T10:23:33.722+0800"
#   -H  故障主机 IP（可选；缺省时按 ping 最差/CPU 峰值推断）
#   -w  中心时间窗半宽（分钟），默认 30
#   -L  日志根目录，默认 /data/tickets（AT_TICKET_ROOT 可覆盖）
#
# 输出：JSON 到 stdout（契约见 SKILL.md 阶段 2.8）；诊断信息走 stderr。
# 依赖：仅 python3 标准库（zipfile/gzip/glob/re/stat/datetime）。
# 设计要点见 references/hci-logs-reference.md「环境健康度四指标速查」。

set -uo pipefail

ICARE_ID=""
FAULT_TIME=""
FAULT_HOST=""
WINDOW_MIN=30
LOG_ROOT="${AT_TICKET_ROOT:-/data/tickets}"

usage() {
  cat <<EOF
用法: $0 -i <icare_id> [-t "<fault_time>"] [-H <fault_host>] [-w <分钟>] [-L <log_root>]
  -i  icare 工单号（必填）
  -t  故障时间（可选），如 "2026-11-06 10:23:33"
  -H  故障主机 IP（可选）
  -w  中心时间窗半宽（分钟），默认 30
  -L  日志根目录，默认 /data/tickets（AT_TICKET_ROOT 可覆盖）
EOF
  exit 1
}

while getopts "i:t:H:w:L:" opt; do
  case $opt in
    i) ICARE_ID="$OPTARG" ;;
    t) FAULT_TIME="$OPTARG" ;;
    H) FAULT_HOST="$OPTARG" ;;
    w) WINDOW_MIN="$OPTARG" ;;
    L) LOG_ROOT="$OPTARG" ;;
    *) usage ;;
  esac
done

[ -z "$ICARE_ID" ] && usage

echo "[env_health] icare=${ICARE_ID} fault_time='${FAULT_TIME}' fault_host='${FAULT_HOST}' window=±${WINDOW_MIN}min root=${LOG_ROOT}" >&2

ICARE_ID="$ICARE_ID" FAULT_TIME="$FAULT_TIME" FAULT_HOST="$FAULT_HOST" \
WINDOW_MIN="$WINDOW_MIN" LOG_ROOT="$LOG_ROOT" python3 <<'PYEOF'
import os, re, sys, json, glob, gzip, zipfile, traceback
from datetime import datetime, timedelta, timezone

ICARE_ID = os.environ.get("ICARE_ID", "")
FAULT_TIME_ARG = os.environ.get("FAULT_TIME", "").strip()
FAULT_HOST_ARG = os.environ.get("FAULT_HOST", "").strip()
try:
    WINDOW_MIN = int(os.environ.get("WINDOW_MIN", "30"))
except Exception:
    WINDOW_MIN = 30
LOG_ROOT = os.environ.get("LOG_ROOT", "/data/tickets")

MAX_HOSTS = 32
MAX_BYTES = 64 * 1024 * 1024
EXCLUDE_NAMES = {"cfgmaster_ini", "_members", "log_list.json", "collect_record.txt"}

warnings_global = []


def log(msg):
    print("[env_health] " + msg, file=sys.stderr)


# ---------------------------------------------------------------- 时间解析
def parse_iso_like(s):
    """解析多种时间格式，返回 naive datetime（不做时区换算，与日志保持同口径）。
    支持：2026-11-06 10:23:33(.ffffff) / 2026-11-06T10:23:33.722+0800 / 2026-11-06"""
    if not s:
        return None
    s = s.strip()
    m = re.search(
        r'(20\d{2})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(?:[+-]\d{4})?)?',
        s)
    if not m:
        return None
    y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
    hh = int(m.group(4)) if m.group(4) else 0
    mi = int(m.group(5)) if m.group(5) else 0
    ss = int(m.group(6)) if m.group(6) else 0
    try:
        return datetime(y, mo, d, hh, mi, ss)
    except ValueError:
        return None


def parse_block_ts(line):
    """解析黑盒块头 [YY-MM-DD HH:MM:SS] -> datetime(20YY,...)"""
    m = re.match(r'^\[(\d{2})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2}):(\d{2})\]', line)
    if not m:
        return None
    yy, mo, d, hh, mi, ss = (int(x) for x in m.groups())
    try:
        return datetime(2000 + yy, mo, d, hh, mi, ss)
    except ValueError:
        return None


def fmt_dt(dt):
    return dt.strftime("%Y-%m-%d %H:%M:%S") if dt else None


# ---------------------------------------------------------------- 文件读取
def read_text(path):
    """读取文本文件，兼容 .txt 缺失时回退 .zip / .gz。返回 str 或 None。"""
    if os.path.isfile(path) and os.path.getsize(path) > 0:
        try:
            with open(path, "r", encoding="utf-8", errors="replace", newline=None) as f:
                return f.read(MAX_BYTES)
        except Exception:
            return None
    # zip 回退
    for zpath in glob.glob(path + "*.zip"):
        try:
            with zipfile.ZipFile(zpath) as zf:
                base = os.path.basename(path)
                cand = [n for n in zf.namelist() if os.path.basename(n) == base]
                if not cand:
                    cand = zf.namelist()
                if cand:
                    with zf.open(cand[0]) as fh:
                        return fh.read(MAX_BYTES).decode("utf-8", "replace")
        except Exception:
            continue
    # gz 回退
    for gzpath in glob.glob(path + "*.gz"):
        try:
            with gzip.open(gzpath, "rb") as fh:
                return fh.read(MAX_BYTES).decode("utf-8", "replace")
        except Exception:
            continue
    return None


def iter_blocks(text):
    """按 [YY-MM-DD HH:MM:SS] 切块，yield (header_dt, block_text)。
    块内容不含块头行。末尾不完整块也会 yield，由解析器自行判断完整性。"""
    if not text:
        return
    cur_ts = None
    buf = []
    for line in text.splitlines():
        dt = parse_block_ts(line)
        if dt is not None:
            if cur_ts is not None and buf:
                yield cur_ts, "\n".join(buf)
            cur_ts = dt
            buf = []
        elif cur_ts is not None:
            buf.append(line)
    if cur_ts is not None and buf:
        yield cur_ts, "\n".join(buf)


# ---------------------------------------------------------------- 各指标解析
NUM = r'\d+(?:\.\d+)?'


def parse_iostat(text):
    """返回 [(dt, cpu_pct, idle_pct)]。
    一个块头下可能有多个 avg-cpu 块（实测 2 组），逐 avg-cpu 解析，时间戳取块头。"""
    out = []
    for dt, block in iter_blocks(text):
        lines = block.splitlines()
        for i, line in enumerate(lines):
            if line.strip().startswith("avg-cpu:"):
                # 下一个非空行为数值行，6 字段：user nice system iowait steal idle
                for j in range(i + 1, min(i + 4, len(lines))):
                    vals = re.findall(NUM, lines[j])
                    if len(vals) >= 6:
                        try:
                            idle = float(vals[5])
                        except Exception:
                            break
                        out.append((dt, round(100.0 - idle, 2), idle))
                        break
                    elif lines[j].strip():
                        break
    return out


def parse_cpuocp(text):
    """返回 [(dt, cpu_pct)]。只认 'HH:MM:SS all ...' 行，取第 9 个数值为 %idle。
    天然排除 Average: 行与每核行。同块多行 all 只取第一条。"""
    out = []
    pat = re.compile(r'^\s*\d{2}:\d{2}:\d{2}\s+all\s+((?:' + NUM + r'\s+){8}' + NUM + r')\s*$', re.M)
    for dt, block in iter_blocks(text):
        m = pat.search(block)
        if m:
            vals = re.findall(NUM, m.group(1))
            if len(vals) >= 9:
                try:
                    out.append((dt, round(100.0 - float(vals[8]), 2)))
                except Exception:
                    pass
    return out


def parse_free(text):
    """返回 [(dt, used_pct, total_kb, real_used_pct_or_None)]。
    Mem: 行 NF=7（标签 + total used free shared buffers cached，kB）。"""
    out = []
    for dt, block in iter_blocks(text):
        m = re.search(r'^Mem:\s+(\d+)\s+(\d+)\s+(\d+)', block, re.M)
        if not m:
            continue
        total = int(m.group(1))
        used = int(m.group(2))
        if total <= 0:
            continue
        used_pct = round(used * 100.0 / total, 2)
        real = None
        rm = re.search(r'^-\/\+ buffers\/cache:\s+(\d+)\s+(\d+)', block, re.M)
        if rm:
            try:
                real = round(int(rm.group(1)) * 100.0 / total, 2)
            except Exception:
                real = None
        out.append((dt, used_pct, total, real))
    return out


def parse_memfree(text):
    """返回 [(dt, avail_kb)]，用于内存交叉校验。"""
    out = []
    for dt, block in iter_blocks(text):
        m = re.search(r'MemAvailable:\s+(\d+)\s*kB', block)
        if m:
            out.append((dt, int(m.group(1))))
    return out


def parse_time(text):
    """返回 [(dt, l1, l5, l15)]。"""
    out = []
    for dt, block in iter_blocks(text):
        m = re.search(r'load average:\s*(' + NUM + r'),\s*(' + NUM + r'),\s*(' + NUM + r')', block)
        if m:
            try:
                out.append((dt, float(m.group(1)), float(m.group(2)), float(m.group(3))))
            except Exception:
                pass
    return out


def parse_cores(text_iostat, text_cpuocp):
    """从 '(N CPU)' 提取核数。"""
    for t in (text_iostat, text_cpuocp):
        if not t:
            continue
        m = re.search(r'\((\d+)\s+CPU\)', t)
        if m:
            return int(m.group(1))
    return None


def parse_ping(text):
    """返回 dict[target] -> [(dt, loss_pct, rtt_avg, rtt_max)]。
    一个块头下对多个目标各有一段 ping；按最近 ping <ip> 归属统计行。"""
    result = {}
    for dt, block in iter_blocks(text):
        cur_target = None
        cur_tx = cur_rx = None
        for line in block.splitlines():
            pm = re.search(r'ping\s+(\d+\.\d+\.\d+\.\d+)\s+-c', line)
            if pm:
                cur_target = pm.group(1)
                cur_tx = cur_rx = None
                continue
            sm = re.search(r'(\d+)\s+packets transmitted,\s+(\d+)\s+received,\s+(' + NUM + r')%\s+packet loss', line)
            if sm and cur_target:
                tx, rx, loss_log = int(sm.group(1)), int(sm.group(2)), float(sm.group(3))
                cur_tx, cur_rx = tx, rx
                loss = loss_log
                if tx > 0:
                    loss = round((tx - rx) * 100.0 / tx, 2)
                result.setdefault(cur_target, []).append([dt, loss, None, None])
                continue
            rm = re.search(r'rtt\s+\S+\s*=\s*(' + NUM + r')/(' + NUM + r')/(' + NUM + r')/', line)
            if rm and cur_target and result.get(cur_target):
                try:
                    result[cur_target][-1][2] = float(rm.group(2))  # avg
                    result[cur_target][-1][3] = float(rm.group(3))  # max
                except Exception:
                    pass
    return result


# ---------------------------------------------------------------- 聚合
def aggregate(values, ts_list, t0, t1):
    """values/ts_list 等长。按 [t0,t1] 过滤后返回统计 dict。t0/t1 为 None 表示不过滤。"""
    pairs = []
    for v, t in zip(values, ts_list):
        if t0 is not None and t1 is not None:
            if not (t0 <= t <= t1):
                continue
        pairs.append((v, t))
    if not pairs:
        return None
    vals = [p[0] for p in pairs]
    mx = max(pairs, key=lambda p: p[0])
    mn = min(pairs, key=lambda p: p[0])
    return {
        "count": len(vals),
        "avg": round(sum(vals) / len(vals), 2),
        "max": round(mx[0], 2),
        "max_ts": fmt_dt(mx[1]),
        "min": round(mn[0], 2),
        "min_ts": fmt_dt(mn[1]),
    }


def first_max_ts(values, ts_list):
    if not values:
        return None
    idx = max(range(len(values)), key=lambda i: values[i])
    return fmt_dt(ts_list[idx])


# ---------------------------------------------------------------- 主机/目录发现
def find_host_dirs(log_root, icare):
    base = os.path.join(log_root, icare)
    hosts = []
    if not os.path.isdir(base):
        return hosts
    for name in sorted(os.listdir(base)):
        if name in EXCLUDE_NAMES:
            continue
        p = os.path.join(base, name)
        if not os.path.isdir(p):
            continue
        # 主机目录名可为 IP、host-xxx，或中文主机名（如「主控401」「主机402」）
        if not re.match(r'^[A-Za-z0-9_.\-\u4e00-\u9fff]+$', name):
            continue
        hosts.append((name, p))
    return hosts[:MAX_HOSTS]


def find_date_dirs(host_root, kind):
    """kind='blackbox' 或 'vn-blackbox'。返回 [(YYYYMMDD, dir)]。
    兼容 {host}/sf/log/{kind}/{date} 与 {host}/{kind}/{date} 及更深层。"""
    found = {}
    patterns = [
        os.path.join(host_root, "sf", "log", kind, "*"),
        os.path.join(host_root, kind, "*"),
        os.path.join(host_root, "**", "sf", "log", kind, "*"),
    ]
    for pat in patterns:
        for d in glob.iglob(pat, recursive=True):
            if not os.path.isdir(d):
                continue
            name = os.path.basename(d.rstrip("/"))
            if re.match(r'^\d{8}$', name):
                found.setdefault(name, d)
    return sorted(found.items())


def select_dates(date_dirs, fault_dt):
    """有故障时间：读故障当日 + 前一日（跨零点）；否则读全部。"""
    if not date_dirs:
        return []
    if fault_dt is None:
        return date_dirs
    want = {fault_dt.strftime("%Y%m%d"),
            (fault_dt - timedelta(days=1)).strftime("%Y%m%d")}
    sel = [dd for dd in date_dirs if dd[0] in want]
    return sel if sel else date_dirs


def collect_metric(date_dirs, filename, parser):
    """跨多个日期目录收集某文件的解析结果（合并）。"""
    merged = []
    for _, d in date_dirs:
        text = read_text(os.path.join(d, filename))
        if not text:
            continue
        try:
            merged.extend(parser(text))
        except Exception as e:
            log("parse %s failed in %s: %s" % (filename, d, e))
    return merged


# ---------------------------------------------------------------- 单主机处理
def analyse_host(ip, host_root, fault_dt, fault_host_arg):
    bb_dirs_all = find_date_dirs(host_root, "blackbox")
    vn_dirs_all = find_date_dirs(host_root, "vn-blackbox")
    bb_dirs = select_dates(bb_dirs_all, fault_dt)
    vn_dirs = select_dates(vn_dirs_all, fault_dt)

    host_warn = []
    host = {
        "ip": ip,
        "is_fault_host": (ip == fault_host_arg) if fault_host_arg else False,
        "available": False,
        "cpu": None, "mem": None, "load": None, "ping": None,
        "sources": {
            "blackbox_dirs": [d for _, d in bb_dirs],
            "vn_blackbox_dirs": [d for _, d in vn_dirs],
            "dates": sorted({n for n, _ in bb_dirs} | {n for n, _ in vn_dirs}),
        },
        "warnings": host_warn,
    }

    cpu_iostat = collect_metric(bb_dirs, "LOG_iostat.txt", parse_iostat)
    text_cpuocp = None
    cpu_cpuocp = []
    for _, d in bb_dirs:
        t = read_text(os.path.join(d, "LOG_cpuocp.txt"))
        if t:
            text_cpuocp = (text_cpuocp or "") + t
            try:
                cpu_cpuocp.extend(parse_cpuocp(t))
            except Exception:
                pass
    mem_free = collect_metric(bb_dirs, "LOG_free.txt", parse_free)
    mem_memfree = collect_metric(bb_dirs, "LOG_memfree.txt", parse_memfree)
    load_time = collect_metric(bb_dirs, "LOG_time.txt", parse_time)

    ping_all = {}
    for fname in ("LOG_ping_statistic.txt", "LOG_mgmt_ping_statistic.txt"):
        for _, d in vn_dirs:
            t = read_text(os.path.join(d, fname))
            if not t:
                continue
            try:
                for tgt, series in parse_ping(t).items():
                    ping_all.setdefault(tgt, []).extend(series)
            except Exception:
                pass

    # 中心窗口
    if fault_dt is not None:
        t0 = fault_dt - timedelta(minutes=WINDOW_MIN)
        t1 = fault_dt + timedelta(minutes=WINDOW_MIN)
    else:
        t0 = t1 = None

    def window_for(records):
        """判定该指标在中心窗口是否有样点；无则回退全量当日。"""
        if t0 is None:
            return None, None, "全量当日(故障时间未知)"
        has = any(t0 <= rec[0] <= t1 for rec in records)
        if has:
            return t0, t1, "故障±%dmin" % WINDOW_MIN
        return None, None, "全量当日(中心窗口无数据)"

    # --- CPU（iostat 为主）---
    cpu_records = cpu_iostat if cpu_iostat else [(dt, v) for dt, v in cpu_cpuocp]
    if cpu_iostat:
        primary = "LOG_iostat.txt"
    elif cpu_cpuocp:
        primary = "LOG_cpuocp.txt"
    else:
        primary = None
    if cpu_records:
        w0, w1, wlabel = window_for(cpu_records)
        agg = aggregate([r[1] for r in cpu_records], [r[0] for r in cpu_records], w0, w1)
        if agg:
            cores = parse_cores(None, text_cpuocp)
            if cores is None:
                for _, d in bb_dirs:
                    cores = parse_cores(read_text(os.path.join(d, "LOG_iostat.txt")), None)
                    if cores:
                        break
            host["cpu"] = {
                "avg": agg["avg"], "max": agg["max"], "max_ts": agg["max_ts"],
                "min": agg["min"], "count": agg["count"], "window": wlabel,
                "primary_source": primary,
                "crosscheck_source": "LOG_cpuocp.txt" if primary == "LOG_iostat.txt" else None,
                "cores": cores,
            }
            if primary == "LOG_cpuocp.txt":
                host_warn.append("CPU 来源于 cpuocp（仅覆盖工作时段），可能不代表全天")

    # --- 内存（free 为主）---
    if mem_free:
        w0, w1, wlabel = window_for(mem_free)
        agg = aggregate([r[1] for r in mem_free], [r[0] for r in mem_free], w0, w1)
        if agg:
            total_kb = mem_free[-1][2]
            real_vals = [r[3] for r in mem_free if r[3] is not None]
            host["mem"] = {
                "used_pct_avg": agg["avg"], "used_pct_max": agg["max"],
                "max_ts": agg["max_ts"], "used_pct_min": agg["min"],
                "total_kb": total_kb, "count": agg["count"], "window": wlabel,
                "source": "LOG_free.txt",
                "real_used_pct_avg": (round(sum(real_vals) / len(real_vals), 2) if real_vals else None),
                "crosscheck": "LOG_memfree.txt(MemAvailable)" if mem_memfree else None,
            }

    # --- 负载（time）---
    if load_time:
        w0, w1, wlabel = window_for(load_time)
        l1 = aggregate([r[1] for r in load_time], [r[0] for r in load_time], w0, w1)
        l5 = aggregate([r[2] for r in load_time], [r[0] for r in load_time], w0, w1)
        l15 = aggregate([r[3] for r in load_time], [r[0] for r in load_time], w0, w1)
        if l1:
            host["load"] = {
                "l1_avg": l1["avg"], "l1_max": l1["max"],
                "l5_avg": l5["avg"] if l5 else None, "l5_max": l5["max"] if l5 else None,
                "l15_avg": l15["avg"] if l15 else None, "l15_max": l15["max"] if l15 else None,
                "max_ts": l1["max_ts"], "count": l1["count"], "window": wlabel,
                "source": "LOG_time.txt",
                "cores": (host["cpu"] or {}).get("cores"),
            }

    # --- ping（不按中心窗口过滤，取全天最差）---
    if ping_all:
        worst_target = None
        worst_loss = -1.0
        all_loss = []
        rtt_avgs = []
        total_samples = 0
        for tgt, series in ping_all.items():
            for _, loss, rtt, rtt_max in series:
                total_samples += 1
                all_loss.append(loss)
                if loss > worst_loss:
                    worst_loss = loss
                    worst_target = tgt
                if rtt is not None:
                    rtt_avgs.append(rtt)
        if all_loss:
            host["ping"] = {
                "min_loss_pct": round(min(all_loss), 2),
                "worst_target": worst_target,
                "worst_loss_pct": round(worst_loss, 2),
                "rtt_avg_ms": (round(sum(rtt_avgs) / len(rtt_avgs), 3) if rtt_avgs else None),
                "rtt_max_ms": (round(max(rtt_avgs), 3) if rtt_avgs else None),
                "samples": total_samples,
                "targets": len(ping_all),
                "window": ("故障±%dmin" % WINDOW_MIN) if t0 is not None else "全量当日(故障时间未知)",
                "sources": ["LOG_ping_statistic.txt", "LOG_mgmt_ping_statistic.txt"],
            }

    host["available"] = any(host[k] for k in ("cpu", "mem", "load", "ping"))
    if not host["available"]:
        host_warn.append("blackbox 与 vn-blackbox 均无有效数据")
    return host


# ---------------------------------------------------------------- 主流程
def main():
    fault_dt = parse_iso_like(FAULT_TIME_ARG)
    fault_time_source = "arg" if fault_dt else "unknown"

    hosts = find_host_dirs(LOG_ROOT, ICARE_ID)
    if not hosts:
        warnings_global.append("未找到主机目录：%s/%s" % (LOG_ROOT, ICARE_ID))

    results = []
    for ip, root in hosts:
        try:
            results.append(analyse_host(ip, root, fault_dt, FAULT_HOST_ARG))
        except Exception as e:
            log("analyse_host %s failed: %s" % (ip, e))
            results.append({
                "ip": ip, "is_fault_host": False, "available": False,
                "cpu": None, "mem": None, "load": None, "ping": None,
                "sources": {}, "warnings": ["解析异常：%s" % e],
            })

    # 推断故障主机
    fault_host = FAULT_HOST_ARG or None
    if fault_host is None and results:
        def score(h):
            pl = (h.get("ping") or {}).get("worst_loss_pct") or 0
            cp = (h.get("cpu") or {}).get("max") or 0
            return (pl, cp)
        fault_host = max(results, key=score)["ip"]
    for h in results:
        h["is_fault_host"] = (h["ip"] == fault_host)

    if fault_dt is not None:
        window = {
            "label": "故障±%dmin" % WINDOW_MIN,
            "start": fmt_dt(fault_dt - timedelta(minutes=WINDOW_MIN)),
            "end": fmt_dt(fault_dt + timedelta(minutes=WINDOW_MIN)),
            "fallback_to_day": False,
        }
    else:
        window = {
            "label": "全量当日(故障时间未知)",
            "start": None, "end": None, "fallback_to_day": True,
        }

    out = {
        "icare_id": ICARE_ID,
        "fault_time": fmt_dt(fault_dt),
        "fault_time_source": fault_time_source,
        "fault_host": fault_host,
        "window": window,
        "hosts": results,
        "summary": {
            "fault_host": fault_host,
            "hosts_total": len(results),
            "hosts_with_data": sum(1 for h in results if h["available"]),
        },
        "warnings": warnings_global,
        "generated_at": datetime.now().strftime("%Y-%m-%dT%H:%M:%S"),
    }
    print(json.dumps(out, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        traceback.print_exc(file=sys.stderr)
        # 最小契约：不中断下游
        print(json.dumps({
            "icare_id": ICARE_ID, "fault_time": None, "fault_time_source": "unknown",
            "fault_host": None, "window": {"label": "unknown", "start": None, "end": None, "fallback_to_day": True},
            "hosts": [], "summary": {"fault_host": None, "hosts_total": 0, "hosts_with_data": 0},
            "warnings": ["env_health_check failed: %s" % e],
            "generated_at": datetime.now().strftime("%Y-%m-%dT%H:%M:%S"),
        }, ensure_ascii=False, indent=2))
        sys.exit(0)
PYEOF

# python 输出即最终结果；即使 python 异常退出也返回 0，下游不中断
exit 0
