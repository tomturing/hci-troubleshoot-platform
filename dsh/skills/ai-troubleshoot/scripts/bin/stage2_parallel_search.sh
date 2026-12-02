#!/bin/bash
# 阶段 2：日志搜索/KB匹配并行执行（索引驱动版；本部署不准备代码仓库）
#
# 用法：
#   ./stage2_parallel_search.sh -i <icare_id> -v <version> [-d <description>] [-k <keywords>] [-e <error_codes>]
#
# 改造说明：
#   原版硬编码 3 个搜索 Agent（vtpdaemon/dmesg/qemu），遗漏大量关键日志。
#   本版读取 assets/data/log_index.json，根据用户描述自动匹配场景，
#   为场景中每个日志动态派发一个并行 Subagent。
#   新增日志/场景只需改 log_index.json，无需改本脚本。

set -uo pipefail

ICARE_ID=""
VERSION=""
DESCRIPTION=""
KEYWORDS=""
ERROR_CODES=""
FAULT_TIME=""
FAULT_HOST_ARG=""
SKILL_PKG_ROOT="${SKILL_PKG_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"
DATA_DIR="${DATA_DIR:-${AT_DATA_DIR:-${SKILL_PKG_ROOT}/assets/data}}"
BIN_DIR="${BIN_DIR:-${SKILL_PKG_ROOT}/scripts/bin}"
CODE_BASE="${SKILL_PKG_ROOT}"
LOG_BASE="${AT_TICKET_ROOT:-/data/tickets}"
LOG_INDEX="${DATA_DIR}/log_index.json"

usage() {
  cat <<EOF
用法: $0 -i <icare_id> -v <version> [-d <description>] [-k <keywords>] [-e <error_codes>] [-t <fault_time>] [-H <fault_host>]
  -i  icare 工单号（必填）
  -v  version 版本号（必填，未知时传 unknown）
  -d  问题描述（用于场景匹配，可选但推荐）
  -k  关键词，逗号分隔（覆盖 -d 的场景匹配）
  -e  错误码，逗号分隔
  -t  故障时间（可选），如 "2026-11-06 10:23:33"；缺省时从错误信息/日志时间推断
  -H  故障主机 IP（可选）
EOF
  exit 1
}

while getopts "i:v:d:k:e:t:H:" opt; do
  case $opt in
    i) ICARE_ID="$OPTARG" ;;
    v) VERSION="$OPTARG" ;;
    d) DESCRIPTION="$OPTARG" ;;
    k) KEYWORDS="$OPTARG" ;;
    e) ERROR_CODES="$OPTARG" ;;
    t) FAULT_TIME="$OPTARG" ;;
    H) FAULT_HOST_ARG="$OPTARG" ;;
    *) usage ;;
  esac
done

[ -z "$ICARE_ID" ] && usage
[ -z "$VERSION" ] && usage

LOG_DIR="${LOG_BASE}/${ICARE_ID}"
TMP_DIR=$(mktemp -d -t stage2_${ICARE_ID}_XXXXXX)
trap "rm -rf ${TMP_DIR}" EXIT

if [ ! -f "$LOG_INDEX" ]; then
  echo "[阶段2] 错误：日志索引不存在：$LOG_INDEX" >&2
  exit 1
fi

echo "[阶段2] 启动索引驱动并行搜索：icare_id=${ICARE_ID}, version=${VERSION}" >&2

# ---- 步骤 1：根据描述/关键词匹配场景 ----
# 输出: matched_logs.txt（每行一个日志 key），用于动态派发 Agent
DESC_FILE="${TMP_DIR}/desc.txt"
MATCHED_LOGS="${TMP_DIR}/matched_logs.txt"
printf '%s' "${DESCRIPTION}" > "$DESC_FILE"

DESCRIPTION="$DESCRIPTION" KEYWORDS="$KEYWORDS" LOG_INDEX="$LOG_INDEX" \
MATCHED_LOGS="$MATCHED_LOGS" DESC_FILE="$DESC_FILE" python3 <<'PYEOF'
import json, os, re

log_index = os.environ.get("LOG_INDEX", "")
matched_logs_file = os.environ.get("MATCHED_LOGS", "")
desc_file = os.environ.get("DESC_FILE", "")
description = os.environ.get("DESCRIPTION", "")
keywords_str = os.environ.get("KEYWORDS", "")

try:
    with open(log_index) as f:
        idx = json.load(f)
except Exception as e:
    # 解析失败时降级为 default
    with open(matched_logs_file, "w") as f:
        for log in ["sfvt_vtpdaemon.log", "LOG_dmesg.txt", "kernel.log", "LOG_ps_user.txt"]:
            f.write(log + "\n")
    raise SystemExit(0)

# 构造匹配文本
match_text = description
if keywords_str:
    match_text = match_text + " " + keywords_str.replace(",", " ")
try:
    with open(desc_file) as f:
        match_text = match_text + " " + f.read()
except Exception:
    pass

# 匹配场景：场景中任一关键词出现则命中
# - 中文关键词：子串匹配（中文无词边界）
# - 英文关键词：区分大小写的整词匹配（用 \b 边界，避免 "ha" 误命中 "exhaustion"）
import re as _re
def _kw_hit(kw, text):
    if not kw:
        return False
    # 含中文字符 → 子串匹配（大小写不敏感）
    if _re.search(r'[\u4e00-\u9fff]', kw):
        return kw.lower() in text.lower()
    # 纯英文 → 整词匹配（大小写不敏感）
    # 用 \b 边界，且把 _ 视为词字符的一部分
    pattern = r'(?<![A-Za-z0-9_])' + _re.escape(kw) + r'(?![A-Za-z0-9_])'
    return bool(_re.search(pattern, text, _re.IGNORECASE))

matched_logs = []
seen = set()
matched_scenarios = []
for scenario_key, scenario in idx.get("scenarios", {}).items():
    if scenario_key == "default":
        continue
    kws = scenario.get("keywords", [])
    hit = any(_kw_hit(kw, match_text) for kw in kws)
    if hit:
        matched_scenarios.append(scenario_key)
        for log in scenario.get("logs", []):
            if log not in seen:
                seen.add(log)
                matched_logs.append(log)

# 无匹配时使用 default 场景
if not matched_logs:
    matched_scenarios = ["default"]
    for log in idx.get("scenarios", {}).get("default", {}).get("logs", []):
        if log not in seen:
            seen.add(log)
            matched_logs.append(log)

# 全局总是搜的日志
for log in idx.get("global_always_search", []):
    if log not in seen:
        seen.add(log)
        matched_logs.insert(0, log)

with open(matched_logs_file, "w") as f:
    for log in matched_logs:
        f.write(log + "\n")

import sys
print(f"[阶段2] 匹配场景: {matched_scenarios}", file=sys.stderr)
print(f"[阶段2] 待搜日志: {matched_logs}", file=sys.stderr)
PYEOF

# ---- 步骤 2：动态派发日志搜索 Subagent ----
# 通用搜索函数：参数为 log_key（在 log_index.json 中的 key）
search_log_agent() {
  local log_key="$1"
  local out="${TMP_DIR}/agent_${log_key}.json"

  # 从 log_index.json 提取 pattern、grep_keywords、code_ref_regex
  local pattern=$(python3 -c "import json; d=json.load(open('${LOG_INDEX}')); print(d['logs'].get('${log_key}',{}).get('pattern',''))" 2>/dev/null)
  local grep_kw=$(python3 -c "import json; d=json.load(open('${LOG_INDEX}')); print(d['logs'].get('${log_key}',{}).get('grep_keywords','') or '')" 2>/dev/null)
  local code_ref_regex=$(python3 -c "import json; d=json.load(open('${LOG_INDEX}')); print(d['logs'].get('${log_key}',{}).get('code_ref_regex','') or '')" 2>/dev/null)
  local priority=$(python3 -c "import json; d=json.load(open('${LOG_INDEX}')); print(d['logs'].get('${log_key}',{}).get('priority',1))" 2>/dev/null)

  if [ -z "$pattern" ]; then
    echo "{\"agent_id\":\"log_search_${log_key}\",\"log_key\":\"${log_key}\",\"log_files\":[],\"errors\":[],\"code_refs\":[]}" > "$out"
    return 0
  fi

  # 查找所有匹配的日志文件（含历史日志 .log.1 .log.2.gz 等）
  local files=$(find "${LOG_DIR}" -name "${pattern}" -type f 2>/dev/null | sort | head -200)
  if [ -z "$files" ]; then
    echo "{\"agent_id\":\"log_search_${log_key}\",\"log_key\":\"${log_key}\",\"log_files\":[],\"errors\":[],\"code_refs\":[]}" > "$out"
    return 0
  fi

  # 写入文件列表与 grep 结果到中转文件
  local files_file="${TMP_DIR}/files_${log_key}.txt"
  local err_file="${TMP_DIR}/err_${log_key}.txt"
  local strong_file="${TMP_DIR}/strong_${log_key}.txt"
  local ref_file="${TMP_DIR}/ref_${log_key}.txt"
  : > "$err_file"
  : > "$strong_file"
  : > "$ref_file"
  echo "$files" > "$files_file"

  # 强信号：SF_DCODE / my_die（业务错误码与主动抛错），优先级高于普通 error 关键字
  local strong_kw='SF_DCODE|my_die'

  # 对每个文件搜索（gz 文件用 zcat，普通文件直接 grep）
  #
  # 注意：这里刻意不再用 `head -10` 直接截断。
  # 旧实现按日志行序取前 10 条匹配，会被高频噪声日志（如 RedisClient 超时、
  # Label 空串）占满，导致真正的业务报错被挤出结果集。
  # 现在改为「全量采集 + 交给 Python 按严重度与频次排序后再截断」，
  # 单文件上限 PER_FILE_CAP 仅作为异常大文件的保护阈值。
  local per_file_cap=5000
  for f in $files; do
    local reader="cat"
    [[ "$f" == *.gz ]] && reader="zcat"
    if [ -n "$grep_kw" ]; then
      # grep -n 保留行号：产出 `文件:行号:内容`，供后续精确定位
      ${reader} "$f" 2>/dev/null | grep -nE "$grep_kw" 2>/dev/null \
        | head -n "$per_file_cap" | sed "s|^|$f:|" >> "$err_file"
      ${reader} "$f" 2>/dev/null | grep -nE "$strong_kw" 2>/dev/null \
        | head -n "$per_file_cap" | sed "s|^|$f:|" >> "$strong_file"
    fi
    if [ -n "$code_ref_regex" ]; then
      # 保留出现次数（uniq -c），供聚合阶段按频次排序，
      # 避免「按首次出现顺序截断」把高频根因函数挤掉。
      ${reader} "$f" 2>/dev/null | grep -oE "$code_ref_regex" 2>/dev/null \
        | sort | uniq -c | sort -rn >> "$ref_file"
    fi
  done

  # Python 聚合为 JSON（用文件中转避免转义问题）
  LOG_KEY="$log_key" ERR_FILE="$err_file" STRONG_FILE="$strong_file" REF_FILE="$ref_file" \
  FILES_FILE="$files_file" PRIORITY="$priority" \
  CODE_REF_REGEX="$code_ref_regex" python3 <<'PYEOF' > "$out"
import json, os, re

log_key = os.environ.get("LOG_KEY", "")
err_file = os.environ.get("ERR_FILE", "")
strong_file = os.environ.get("STRONG_FILE", "")
ref_file = os.environ.get("REF_FILE", "")
files_file = os.environ.get("FILES_FILE", "")
priority = int(os.environ.get("PRIORITY", "1"))
code_ref_regex = os.environ.get("CODE_REF_REGEX", "")

# 日志文件列表
log_files = []
try:
    with open(files_file) as f:
        log_files = [line.strip() for line in f if line.strip()]
except Exception:
    pass

# 严重度分级：强信号（SF_DCODE / my_die）> err 级关键字 > 其它
_STRONG = re.compile(r'SF_DCODE|my_die')
_ERRWORD = re.compile(r'\berr\b|\[error\]|ERROR\b|exception|fail', re.I)

def severity_of(msg):
    if _STRONG.search(msg):
        return 3
    if _ERRWORD.search(msg):
        return 2
    return 1

def parse_lines(path):
    """解析 `文件:行号:内容` 形式的中转文件，返回 [(severity, file, line, message)]。

    兼容两种来源：
      - grep -n 产出：`/path/file.log:1234:内容`
      - 无行号产出：`/path/file.log:内容`（行号置 0）
    """
    out = []
    try:
        with open(path) as f:
            for line in f:
                line = line.rstrip("\n")
                if not line:
                    continue
                parts = line.split(":", 2)
                if len(parts) == 2:
                    fn, msg = parts[0], parts[1]
                    ln = 0
                else:
                    fn, ln_s, msg = parts
                    try:
                        ln = int(ln_s)
                    except ValueError:
                        # 冒号出现在文件名或路径里，回退为无行号解析
                        fn, ln, msg = parts[0], 0, line[len(parts[0]) + 1:]
                out.append((severity_of(msg), fn, ln, msg[:300]))
    except Exception:
        pass
    return out

# 普通匹配 + 强信号（去重合并，强信号排前）
errors = []
seen = set()
for sev, fn, ln, msg in parse_lines(strong_file) + parse_lines(err_file):
    # 去重键：同文件同行同内容只保留一次
    key = (fn, ln, msg[-160:])
    if key in seen:
        continue
    seen.add(key)
    errors.append({"file": fn, "line": ln, "message": msg, "severity": sev})

# 排序：严重度降序（稳定排序保留原始先后）
errors.sort(key=lambda e: -e["severity"])

# 解析 code_refs：中转文件格式为 `   出现次数  ref字符串`
code_refs = []
ref_counts = {}
if code_ref_regex:
    try:
        with open(ref_file) as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                m_cnt = re.match(r'^(\d+)\s+(.*)$', line)
                if m_cnt:
                    cnt, ref = int(m_cnt.group(1)), m_cnt.group(2)
                else:
                    cnt, ref = 1, line
                m = re.match(code_ref_regex, ref)
                if not m:
                    continue
                try:
                    if m.re.groups >= 3:
                        item = {"file": m.group(1), "function": m.group(2),
                                "line": int(m.group(3))}
                    else:
                        item = {"file": m.group(1), "function": "",
                                "line": int(m.group(2))}
                except Exception:
                    continue
                k = (item["file"], item["function"], item["line"])
                ref_counts[k] = ref_counts.get(k, 0) + cnt
    except Exception:
        pass

# 按出现频次降序排列 —— 高频位置通常就是故障主路径所在
for (fn, func, ln), cnt in sorted(ref_counts.items(), key=lambda x: -x[1])[:10]:
    code_refs.append({"file": fn, "function": func, "line": ln, "count": cnt})

print(json.dumps({
    "agent_id": f"log_search_{log_key}",
    "log_key": log_key,
    "log_files": log_files,
    "priority": priority,
    "errors": errors[:30],
    "code_refs": code_refs[:10]
}, ensure_ascii=False))
PYEOF
}

# ---- 步骤 3：KB 案例库匹配 ----
kb_match() {
  local out="${TMP_DIR}/kb.json"
  local cases_dir="${DATA_DIR}/cases"
  if [ ! -d "$cases_dir" ]; then
    echo '{"agent_id":"kb_matcher","matched_cases":[]}' > "$out"
    return 0
  fi
  local all_matches=""
  if [ -n "$ERROR_CODES" ]; then
    IFS=',' read -ra CODES <<< "$ERROR_CODES"
    for code in "${CODES[@]}"; do
      all_matches+=$(grep -l "$code" "$cases_dir"/*.md 2>/dev/null)
      all_matches+=$'\n'
    done
  fi
  if [ -n "$KEYWORDS" ]; then
    IFS=',' read -ra KWS <<< "$KEYWORDS"
    for kw in "${KWS[@]}"; do
      all_matches+=$(grep -lE "$kw" "$cases_dir"/*.md 2>/dev/null)
      all_matches+=$'\n'
    done
  fi
  local unique_file="${TMP_DIR}/kb_unique.txt"
  echo "$all_matches" | sort -u | grep -v '^$' | head -3 > "$unique_file"
  UNIQUE_FILE="$unique_file" python3 <<'PYEOF' > "$out"
import json, os
unique_file = os.environ.get("UNIQUE_FILE", "")
cases = []
try:
    with open(unique_file) as f:
        for line in f:
            fp = line.strip()
            if fp and os.path.exists(fp):
                cases.append({"kb_id": os.path.basename(fp).replace(".md",""), "score": 0.8, "reason": "关键词匹配"})
except Exception: pass
print(json.dumps({"agent_id":"kb_matcher","matched_cases":cases}))
PYEOF
}

# ---- 步骤 4：代码仓库克隆 + 分支切换 ----
repo_prepare() {
  local out="${TMP_DIR}/repo.json"
  # 本部署未接入内网代码仓库（无 git/ssh，也不应拉取源码）：阶段 3 代码分析固定关闭，
  # 显式声明 repos_ready=false，由 orchestrator 将 next_action 降级为 report_only。
  echo "{\"agent_id\":\"repo_preparer\",\"repos_ready\":false,\"branch_switched\":false,\"version\":\"${VERSION}\",\"error\":\"code repositories unavailable in this deployment\"}" > "$out"
}

# ---- 环境健康度 Agent（CPU/内存/负载/ping 四指标，强制前置）----
# 读取黑盒日志提取故障时点环境指标，写入 env_health.json；失败时降级为最小契约，不中断流程
env_health() {
  local out="${TMP_DIR}/env_health.json"
  local fh="${FAULT_TIME}"
  local host="${FAULT_HOST_ARG}"
  # fault_time 粗推导：显式 -t 优先，否则留空由脚本走「全量当日」
  "${BIN_DIR}/env_health_check.sh" \
    -i "${ICARE_ID}" -t "${fh}" -H "${host}" \
    > "$out" 2>"${TMP_DIR}/env_health.err" || true
  # 保底：若输出为空或非 JSON，写入最小契约
  if ! python3 -c "import json,sys;json.load(open('$out'))" 2>/dev/null; then
    echo "{\"icare_id\":\"${ICARE_ID}\",\"hosts\":[],\"warnings\":[\"env_health_check 执行失败\"]}" > "$out"
  fi
}

# ---- 并行启动所有 Agent ----
PIDS=()
AGENT_INDEX=0

# 日志搜索 Agent（每个匹配的日志一个 Agent）
while IFS= read -r log_key; do
  [ -z "$log_key" ] && continue
  AGENT_INDEX=$((AGENT_INDEX + 1))
  # 限制最多 12 个并行搜索 Agent（典型存储场景需要 9 个）
  if [ "$AGENT_INDEX" -gt 12 ]; then
    echo "[阶段2] 警告：日志数 >12，截断后续" >&2
    break
  fi
  search_log_agent "$log_key" &
  PIDS+=($!)
done < "$MATCHED_LOGS"

# KB 匹配 Agent
kb_match &
PIDS+=($!)

# 仓库准备 Agent
repo_prepare &
PIDS+=($!)

# 环境健康度 Agent（黑盒四指标）
env_health &
PIDS+=($!)

# 等待所有 Agent 完成
for pid in "${PIDS[@]}"; do
  wait $pid 2>/dev/null
done

# ---- 聚合结果 ----
aggregate_results() {
  ICARE_ID="${ICARE_ID}" VERSION="${VERSION}" TMP_DIR="${TMP_DIR}" \
  MATCHED_LOGS="${MATCHED_LOGS}" python3 <<'PYEOF'
import json, os, glob

icare_id = os.environ.get("ICARE_ID", "")
version = os.environ.get("VERSION", "")
tmp_dir = os.environ.get("TMP_DIR", "")
matched_logs_file = os.environ.get("MATCHED_LOGS", "")

# 读取匹配的日志列表
matched_logs = []
try:
    with open(matched_logs_file) as f:
        matched_logs = [line.strip() for line in f if line.strip()]
except Exception:
    pass

# 聚合所有日志搜索 Agent 的结果
all_errors = []
all_code_refs = []
ref_counts = {}          # (file, function, line) -> 累计出现次数
seen_refs = set()
agent_results = []
log_files_found = {}
_err_seen = set()

for log_key in matched_logs:
    agent_file = f"{tmp_dir}/agent_{log_key}.json"
    try:
        with open(agent_file) as f:
            data = json.load(f)
    except Exception:
        continue
    agent_results.append(data)
    for e in data.get("errors", []):
        # 跨日志去重：不同日志文件的同一条报错各保留一份，完全相同的则折叠
        k = (e.get("file"), e.get("line"), (e.get("message") or "")[-160:])
        if k in _err_seen:
            continue
        _err_seen.add(k)
        all_errors.append(e)
    for ref in data.get("code_refs", []):
        key = (ref.get("file"), ref.get("function"), ref.get("line"))
        # 累计跨日志、跨历史文件的出现次数
        ref_counts[key] = ref_counts.get(key, 0) + int(ref.get("count") or 1)
    if data.get("log_files"):
        log_files_found[log_key] = data["log_files"]

# 按累计频次降序排列后截断 —— 高频位置通常就是故障主路径
for (fn, func, ln), cnt in sorted(ref_counts.items(), key=lambda x: -x[1]):
    if (fn, ln) in seen_refs:
        continue
    seen_refs.add((fn, ln))
    all_code_refs.append({"file": fn, "function": func or "", "line": ln, "count": cnt})

# errors 排序：严重度降序（强信号优先），其次保持原始顺序
all_errors.sort(key=lambda e: -(e.get("severity") or 1))

# 统计强信号数量，供兜底策略判断「是否真的抓到了有效错误」
strong_error_count = sum(1 for e in all_errors if (e.get("severity") or 1) >= 3)

# KB 结果
try:
    with open(f"{tmp_dir}/kb.json") as f:
        kb_data = json.load(f)
    matched_kbs = kb_data.get("matched_cases", [])
except Exception:
    matched_kbs = []

# 仓库状态
try:
    with open(f"{tmp_dir}/repo.json") as f:
        repo_data = json.load(f)
    repos_ready = repo_data.get("repos_ready", False)
    branch_switched = repo_data.get("branch_switched", False)
    repo_error = repo_data.get("error", "")
except Exception:
    repos_ready = False
    branch_switched = False
    repo_error = "repo.json unreadable"

warnings = []
# 本部署未接入内网代码仓库：阶段 3 代码分析固定关闭，code_refs 仅作为热点证据写入报告
if repo_error:
    warnings.append(f"本部署未接入代码仓库，代码级定位不可用：{repo_error}")

# 环境健康度（黑盒四指标）：读取 env_health Agent 结果
try:
    with open(f"{tmp_dir}/env_health.json") as f:
        environment_health = json.load(f)
except Exception:
    environment_health = {"hosts": [], "warnings": ["env_health.json 不可读"]}
for w in environment_health.get("warnings", []) or []:
    warnings.append(f"[环境健康度] {w}")
if not environment_health.get("hosts"):
    warnings.append("[环境健康度] 未采集到主机黑盒数据，报告需标注「无黑盒日志」")

result = {
    "icare_id": icare_id,
    "matched_logs": matched_logs,
    "log_files_found": log_files_found,
    "errors": all_errors[:50],
    "code_refs": all_code_refs[:15],
    "strong_error_count": strong_error_count,
    "matched_kbs": matched_kbs,
    "repos_ready": repos_ready,
    "branch_switched": branch_switched,
    "version": version,
    "environment_health": environment_health,
    "warnings": warnings,
    "agent_count": len(agent_results),
    "fallback_triggered": False
}
print(json.dumps(result, ensure_ascii=False, indent=2))
PYEOF
}

# 第一次聚合
AGG_RESULT=$(aggregate_results)

# ---- 通用兜底全搜策略 ----
# 触发条件（二者满足其一即兜底）：
#   1) 完全没有 errors 与 code_refs；或
#   2) 虽有 errors，但其中没有任何强信号（SF_DCODE / my_die），
#      说明当前场景只抓到了噪声，很可能场景匹配错误。
# 旧实现只看条件 1，而 error|fail 这类宽泛关键字几乎不可能为 0，
# 导致兜底永远不触发（场景匹配错误时也静默放过）。
NEED_FALLBACK=$(echo "$AGG_RESULT" | python3 -c "
import json, sys
d = json.load(sys.stdin)
empty = (len(d.get('errors', [])) == 0 and len(d.get('code_refs', [])) == 0)
no_strong = (d.get('strong_error_count', 0) == 0)
print('true' if (empty or no_strong) else 'false')
")

if [ "$NEED_FALLBACK" = "true" ]; then
  echo "[阶段2] 场景匹配结果为空，启动兜底全量搜索..." >&2
  # 取 log_index.json 中所有日志 key（除已被搜过的）
  EXISTING_LOGS=$(echo "$AGG_RESULT" | python3 -c "
import json, sys
d = json.load(sys.stdin)
print('\n'.join(d.get('matched_logs', [])))
")
  # 写入兜底待搜日志清单（全部 logs，过滤已搜过的）
  LOG_INDEX="$LOG_INDEX" EXISTING_LOGS="$EXISTING_LOGS" \
  python3 <<'PYEOF' > "${TMP_DIR}/fallback_logs.txt"
import json, os
log_index = os.environ.get("LOG_INDEX", "")
existing = set(filter(None, os.environ.get("EXISTING_LOGS", "").split("\n")))
try:
    idx = json.load(open(log_index))
    all_logs = list(idx.get("logs", {}).keys())
    # 排除已搜过的
    fallback = [l for l in all_logs if l not in existing]
    # 排除已确认无文件的（通过 log_files_found 反推——若已搜过且 log_files=[]，跳过）
    for l in fallback:
        print(l)
except Exception:
    pass
PYEOF

  FALLBACK_COUNT=$(wc -l < "${TMP_DIR}/fallback_logs.txt" | tr -d ' ')
  echo "[阶段2] 兜底待搜日志数: ${FALLBACK_COUNT}" >&2

  # 限制最多再搜 12 个（避免过度耗时）
  ADDITIONAL_PIDS=()
  ADDED=0
  while IFS= read -r log_key; do
    [ -z "$log_key" ] && continue
    ADDED=$((ADDED + 1))
    if [ "$ADDED" -gt 12 ]; then
      echo "[阶段2] 兜底日志数 >12，截断后续" >&2
      break
    fi
    search_log_agent "$log_key" &
    ADDITIONAL_PIDS+=($!)
  done < "${TMP_DIR}/fallback_logs.txt"

  # 更新 matched_logs 加入兜底日志
  cat "${MATCHED_LOGS}" "${TMP_DIR}/fallback_logs.txt" > "${TMP_DIR}/matched_logs_with_fallback.txt"
  cp "${TMP_DIR}/matched_logs_with_fallback.txt" "${MATCHED_LOGS}"

  # 等待兜底 Agent 完成
  for pid in "${ADDITIONAL_PIDS[@]}"; do
    wait $pid 2>/dev/null
  done

  # 重新聚合（含兜底结果）
  AGG_RESULT=$(aggregate_results | python3 -c "
import json, sys
d = json.load(sys.stdin)
d['fallback_triggered'] = True
print(json.dumps(d, ensure_ascii=False, indent=2))
")
fi

# ---- 环境健康度精跑：无显式 -t 时，从错误信息推断故障时间后重跑，收窄时间窗 ----
if [ -z "${FAULT_TIME}" ]; then
  REFINED_TIME=$(echo "$AGG_RESULT" | python3 -c "
import json, sys, re
d = json.load(sys.stdin)
raw = []
for e in d.get('errors', []):
    for m in re.finditer(r'(20\d{2})[-/](\d{1,2})[-/](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?', e.get('message','') or ''):
        y,mo,dd,hh,mi,ss = m.group(1),m.group(2),m.group(3),m.group(4),m.group(5),m.group(6) or '00'
        try:
            raw.append('%s-%02d-%02d %02d:%02d:%02d' % (y,int(mo),int(dd),int(hh),int(mi),int(ss)))
        except Exception: pass
if raw:
    raw.sort()
    print(raw[len(raw)//2])
" 2>/dev/null)
  if [ -n "$REFINED_TIME" ]; then
    echo "[阶段2] 环境健康度精跑：从错误推断故障时间=$REFINED_TIME" >&2
    "${BIN_DIR}/env_health_check.sh" \
      -i "${ICARE_ID}" -t "${REFINED_TIME}" -H "${FAULT_HOST_ARG}" \
      > "${TMP_DIR}/env_health.json" 2>"${TMP_DIR}/env_health.err" || true
    AGG_RESULT=$(echo "$AGG_RESULT" | TMP_DIR="${TMP_DIR}" python3 -c "
import json, sys, os
d = json.load(sys.stdin)
try:
    d['environment_health'] = json.load(open(os.path.join(os.environ['TMP_DIR'],'env_health.json')))
except Exception:
    pass
print(json.dumps(d, ensure_ascii=False, indent=2))
")
  fi
fi

# 输出最终结果
echo "$AGG_RESULT"

echo "[阶段2] 完成" >&2

