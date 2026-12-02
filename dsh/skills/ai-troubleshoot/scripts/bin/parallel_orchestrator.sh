#!/bin/bash
# 主线程编排脚本：三阶段并行流水线 orchestrator
#
# 用法：
#   ./parallel_orchestrator.sh -i <icare_id> -d <description> [-k <keywords>] [-e <error_codes>]
#
# 该脚本：
#   1. 调用阶段 1 脚本（日志/环境并行获取）
#   2. 解析阶段 1 结果，提取 version
#   3. 调用阶段 2 脚本（日志搜索/KB/仓库准备并行）
#   4. 调用相似案例检索（层次D），将历史相似案例注入上下文
#   5. 输出阶段 2 JSON + similar_cases，主线程（Claude）据此派发阶段 3 Subagent
#   6. 排障完成后由主线程调用 run_evolution.sh 触发自进化套件
#
# 输出 JSON 到 stdout：
# {
#   "stage1": {...},
#   "stage2": {...},
#   "similar_cases": [...],   # 层次D：历史相似案例 Top3
#   "next_action": "dispatch_stage3" | "vm_start" | "report_only",
#   "code_refs": [...],
#   "matched_kbs": [...],
#   "evolution_hint": "排障完成后调用 run_evolution.sh 触发自进化"
# }

set -uo pipefail

ICARE_ID=""
DESCRIPTION=""
KEYWORDS=""
ERROR_CODES=""
FAULT_TIME=""
FAULT_HOST_ARG=""
SKILL_PKG_ROOT="${SKILL_PKG_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"
DATA_DIR="${DATA_DIR:-${AT_DATA_DIR:-${SKILL_PKG_ROOT}/assets/data}}"
BIN_DIR="${BIN_DIR:-${SKILL_PKG_ROOT}/scripts/bin}"
CODE_BASE="${SKILL_PKG_ROOT}"
# 数据目录可与技能包分离（AT_DATA_DIR 指向技能根之外的持久目录）：首次运行从包内
# assets/data 播种 KB 案例库与日志索引，之后自进化只写该目录，不改动技能包本身。
if [ ! -d "${DATA_DIR}/cases" ] && [ -d "${SKILL_PKG_ROOT}/assets/data" ]; then
  mkdir -p "${DATA_DIR}" && cp -a "${SKILL_PKG_ROOT}/assets/data/." "${DATA_DIR}/"
fi

usage() {
  cat <<EOF
用法: $0 -i <icare_id> -d <description> [-k <keywords>] [-e <error_codes>] [-t <fault_time>] [-H <fault_host>]
  -i  icare 工单号（必填）
  -d  问题描述（必填）
  -k  关键词，逗号分隔
  -e  错误码，逗号分隔
  -t  故障时间（可选），如 "2026-11-06 10:23:33"；缺省时从描述推断
  -H  故障主机 IP（可选）
EOF
  exit 1
}

while getopts "i:d:k:e:t:H:" opt; do
  case $opt in
    i) ICARE_ID="$OPTARG" ;;
    d) DESCRIPTION="$OPTARG" ;;
    k) KEYWORDS="$OPTARG" ;;
    e) ERROR_CODES="$OPTARG" ;;
    t) FAULT_TIME="$OPTARG" ;;
    H) FAULT_HOST_ARG="$OPTARG" ;;
    *) usage ;;
  esac
done

[ -z "$ICARE_ID" ] && usage
[ -z "$DESCRIPTION" ] && usage

echo "=== [Orchestrator] 开始并行排障：icare_id=${ICARE_ID} ===" >&2

# 临时文件中转（避免 shell 变量内联破坏 JSON 转义）
TMP_DIR=$(mktemp -d -t orch_${ICARE_ID}_XXXXXX)
trap "rm -rf ${TMP_DIR}" EXIT
STAGE1_FILE="${TMP_DIR}/stage1.json"
STAGE2_FILE="${TMP_DIR}/stage2.json"
DESC_FILE="${TMP_DIR}/desc.txt"

# 把 DESCRIPTION 写入文件，避免 shell 变量内联时被特殊字符破坏
printf '%s' "$DESCRIPTION" > "$DESC_FILE"

# ---- 阶段 1：日志/环境并行获取 ----
echo "[Orchestrator] 阶段 1 启动..." >&2
"${BIN_DIR}/stage1_parallel_fetch.sh" -i "${ICARE_ID}" 2>/dev/null > "$STAGE1_FILE"
if [ $? -ne 0 ] || [ ! -s "$STAGE1_FILE" ]; then
  echo "[Orchestrator] 阶段 1 失败" >&2
  echo '{"log_ready":false,"env_ready":false,"version":"unknown"}' > "$STAGE1_FILE"
fi

# 解析阶段 1（用文件读取，不内联变量）
LOG_READY=$(python3 -c "import json; d=json.load(open('${STAGE1_FILE}')); print(str(d.get('log_ready',False)).lower())" 2>/dev/null)
ENV_READY=$(python3 -c "import json; d=json.load(open('${STAGE1_FILE}')); print(str(d.get('env_ready',False)).lower())" 2>/dev/null)
VERSION=$(python3 -c "import json; d=json.load(open('${STAGE1_FILE}')); print(d.get('version','unknown'))" 2>/dev/null)

LOG_READY=${LOG_READY:-false}
ENV_READY=${ENV_READY:-false}
VERSION=${VERSION:-unknown}

echo "[Orchestrator] 阶段 1 完成: log_ready=${LOG_READY}, env_ready=${ENV_READY}, version=${VERSION}" >&2

# 阶段 1 降级检查
if [ "$LOG_READY" != "true" ]; then
  echo "{\"error\":\"阶段1失败：工单目录不存在或为空（${AT_TICKET_ROOT:-/data/tickets}/${ICARE_ID}）。工单目录有保留期，请到管理台「DSH诊断」页顶部的工单同步面板点击「同步日志」，同步完成后重试\",\"icare_id\":\"${ICARE_ID}\"}" >&2
  exit 1
fi

# 环境信息降级告警：env 收集失败或版本未知时，阶段3 的代码分支切换会失效，
# 代码分析将基于默认分支，结论可能与故障版本不符。此处显式告警，避免静默错误。
DEGRADED_BRANCH=false
if [ "$ENV_READY" != "true" ]; then
  echo "[Orchestrator][WARN] 阶段1 环境信息收集失败(env_ready=${ENV_READY})，版本号不可用（本部署不执行代码分析，不影响流程）" >&2
  DEGRADED_BRANCH=true
elif [ -z "$VERSION" ] || [ "$VERSION" = "unknown" ] || [ "$VERSION" = "N/A" ]; then
  echo "[Orchestrator][WARN] 阶段1 未获取到有效集群版本(version=${VERSION})，报告中需标注版本未知" >&2
  DEGRADED_BRANCH=true
fi

# 版本降级时，若无有效版本号，显式置为 unknown 传递，禁止用空值误导下游
if [ "$DEGRADED_BRANCH" = "true" ]; then
  VERSION="unknown"
fi

# ---- 阶段 2：日志搜索/KB/仓库并行 ----
echo "[Orchestrator] 阶段 2 启动..." >&2
# 从描述中提取关键词（如未提供）
if [ -z "$KEYWORDS" ]; then
  KEYWORDS=$(python3 -c "import re; t=open('${DESC_FILE}').read(); kws=re.findall(r'[一-龥A-Za-z_]+', t); print(','.join(kws[:5]))" 2>/dev/null)
fi

# 未显式给 -t 时，尝试从描述提取故障时间（YYYY-MM-DD HH:MM[:SS] 或 MM-DD HH:MM）
if [ -z "$FAULT_TIME" ]; then
  FAULT_TIME=$(python3 -c "
import re
t = open('${DESC_FILE}').read()
m = re.search(r'(20\d{2}[-/]\d{1,2}[-/]\d{1,2}[ T]\d{1,2}:\d{2}(?::\d{2})?)', t)
print(m.group(1) if m else '')
" 2>/dev/null)
fi

"${BIN_DIR}/stage2_parallel_search.sh" \
  -i "${ICARE_ID}" -v "${VERSION}" -k "${KEYWORDS}" -e "${ERROR_CODES}" \
  -t "${FAULT_TIME}" -H "${FAULT_HOST_ARG}" 2>/dev/null > "$STAGE2_FILE"

if [ $? -ne 0 ] || [ ! -s "$STAGE2_FILE" ]; then
  echo "[Orchestrator] 阶段 2 失败，降级为仅报告" >&2
  echo '{"code_refs":[],"matched_kbs":[],"repos_ready":false,"branch_switched":false,"version":"unknown","warnings":["阶段2失败，降级为仅报告"],"errors":[]}' > "$STAGE2_FILE"
fi

REPOS_READY=$(python3 -c "import json; d=json.load(open('${STAGE2_FILE}')); print(str(d.get('repos_ready',False)).lower())" 2>/dev/null)
BRANCH_SWITCHED=$(python3 -c "import json; d=json.load(open('${STAGE2_FILE}')); print(str(d.get('branch_switched',False)).lower())" 2>/dev/null)
CODE_REFS_COUNT=$(python3 -c "import json; d=json.load(open('${STAGE2_FILE}')); print(len(d.get('code_refs',[])))" 2>/dev/null)
KB_COUNT=$(python3 -c "import json; d=json.load(open('${STAGE2_FILE}')); print(len(d.get('matched_kbs',[])))" 2>/dev/null)
REPOS_READY=${REPOS_READY:-false}
BRANCH_SWITCHED=${BRANCH_SWITCHED:-false}
CODE_REFS_COUNT=${CODE_REFS_COUNT:-0}
KB_COUNT=${KB_COUNT:-0}

echo "[Orchestrator] 阶段 2 完成: repos_ready=${REPOS_READY}, branch_switched=${BRANCH_SWITCHED}, code_refs=${CODE_REFS_COUNT}, matched_kbs=${KB_COUNT}" >&2

# 分支未切换（但仓库已克隆）时，仍可做代码分析，仅需提示结论需复核；
# 与前面阶段1 的 DEGRADED_BRANCH 合并为统一降级标记。
# 本部署不做代码分析：不再因“分支未切换”标记降级，降级仅由环境信息/版本是否可用决定

# ---- 阶段 2.5：智能分流决策 ----
NEXT_ACTION="dispatch_stage3"
if grep -qE "开机失败|启动失败|启动卡住" "$DESC_FILE"; then
  NEXT_ACTION="vm_start"
elif [ "$REPOS_READY" != "true" ]; then
  NEXT_ACTION="report_only"
elif [ "$CODE_REFS_COUNT" -eq 0 ]; then
  NEXT_ACTION="report_only"
fi

echo "[Orchestrator] 智能分流决策: ${NEXT_ACTION}" >&2

# ---- 阶段 2.7：相似案例检索（层次D：向量检索复用历史解决方案）----
SIMILAR_FILE="${TMP_DIR}/similar.json"
"${BIN_DIR}/search_similar_cases.sh" -d "${DESCRIPTION}" -k 3 \
  -o "${SIMILAR_FILE}" 2>/dev/null || echo '{"matches":[],"total_records":0}' > "${SIMILAR_FILE}"
echo "[Orchestrator] 相似案例检索完成" >&2

# ---- 输出最终编排结果（用文件传参，避免变量内联）----
ICARE_ID="${ICARE_ID}" NEXT_ACTION="${NEXT_ACTION}" \
STAGE1_FILE="${STAGE1_FILE}" STAGE2_FILE="${STAGE2_FILE}" \
DESC_FILE="${DESC_FILE}" SIMILAR_FILE="${SIMILAR_FILE}" \
DEGRADED_BRANCH="${DEGRADED_BRANCH}" VERSION="${VERSION}" python3 <<'PYEOF'
import json, os

icare_id = os.environ.get("ICARE_ID", "")
next_action = os.environ.get("NEXT_ACTION", "")
stage1_file = os.environ.get("STAGE1_FILE", "")
stage2_file = os.environ.get("STAGE2_FILE", "")
desc_file = os.environ.get("DESC_FILE", "")
similar_file = os.environ.get("SIMILAR_FILE", "")
degraded_branch = os.environ.get("DEGRADED_BRANCH", "false") == "true"
version = os.environ.get("VERSION", "unknown")

def load(path):
    try:
        with open(path) as f:
            return json.load(f)
    except Exception:
        return {}

stage1 = load(stage1_file)
stage2 = load(stage2_file)
similar = load(similar_file)
description = ""
try:
    with open(desc_file) as f:
        description = f.read()
except Exception:
    pass

code_refs = stage2.get("code_refs", [])
matched_kbs = stage2.get("matched_kbs", [])
environment_health = stage2.get("environment_health") or {
    "hosts": [], "warnings": ["环境健康度未采集"]}

warnings = []
if degraded_branch:
    warnings.append(
        f"未获取到有效集群版本(version={version})，报告中需标注版本未知")
if not environment_health.get("hosts"):
    warnings.append("环境健康度缺失：报告须标注「无黑盒日志」或注明窗口，禁止编造数值")

dispatch_hint = {
    "vm_start": "按 references/stages/vm-start.md 继续排查，以 code_refs 与 matched_kbs 作为输入",
    "dispatch_stage3": f"派发 {len(code_refs)} 个代码分析 Subagent，参考 stage3_subagent_template.md",
    "report_only": "跳过阶段 3，直接调用 report-generator"
}.get(next_action, "")

result = {
    "icare_id": icare_id,
    "description": description,
    "stage1": stage1,
    "stage2": stage2,
    "similar_cases": similar.get("matches", []),
    "similar_cases_total_records": similar.get("total_records", 0),
    "next_action": next_action,
    "code_refs": code_refs,
    "matched_kbs": matched_kbs,
    "environment_health": environment_health,
    "dispatch_hint": dispatch_hint,
    "degraded_branch": degraded_branch,
    "version": version,
    "warnings": warnings,
    "evolution_hint": "排障报告生成完成后，调用 <skill-dir>/scripts/bin/run_evolution.sh 触发自进化套件（索引/KB/code_ref/根因）"
}
print(json.dumps(result, ensure_ascii=False, indent=2))
PYEOF

echo "=== [Orchestrator] 完成 ===" >&2
