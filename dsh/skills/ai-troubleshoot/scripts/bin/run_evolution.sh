#!/bin/bash
# 自进化套件总装脚本：报告生成完成后调用，依次运行：
#   1. index_evolution.sh        - 日志索引 + 场景关键词进化（已有，本次增强为层次B）
#   2. code_ref_evolution.sh     - code_ref 热点表进化（层次C）
#   3. kb_evolution.sh           - KB 案例库自沉淀（层次A）
#   4. root_cause_evolution.sh   - 根因→解决方案存储（层次D）
#
# 用法：
#   ./run_evolution.sh -i <icare_id> -d <description> [-r <report_path>] [-s <stage2_json>]
#
# 任何子脚本失败不影响其他脚本；输出汇总 JSON 到 stdout。

set -uo pipefail

ICARE_ID=""
DESCRIPTION=""
REPORT_PATH=""
STAGE2_JSON=""
SKILL_PKG_ROOT="${SKILL_PKG_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"
DATA_DIR="${DATA_DIR:-${AT_DATA_DIR:-${SKILL_PKG_ROOT}/assets/data}}"
BIN_DIR="${BIN_DIR:-${SKILL_PKG_ROOT}/scripts/bin}"
CODE_BASE="${SKILL_PKG_ROOT}"
REPORTS_DIR="${AT_REPORTS_DIR:-${SKILL_PKG_ROOT}/reports}"

usage() {
  cat <<EOF
用法: $0 -i <icare_id> -d <description> [-r <report_path>] [-s <stage2_json>]
  -i  icare 工单号（必填）
  -d  问题描述（必填）
  -r  报告路径（默认 reports/{icare_id}/README.md）
  -s  stage2 输出 JSON 路径（默认 reports/{icare_id}/stage2_result.json）
EOF
  exit 1
}

while getopts "i:d:r:s:" opt; do
  case $opt in
    i) ICARE_ID="$OPTARG" ;;
    d) DESCRIPTION="$OPTARG" ;;
    r) REPORT_PATH="$OPTARG" ;;
    s) STAGE2_JSON="$OPTARG" ;;
    *) usage ;;
  esac
done

[ -z "$ICARE_ID" ] && usage
[ -z "$DESCRIPTION" ] && usage

[ -z "$REPORT_PATH" ] && REPORT_PATH="${REPORTS_DIR}/${ICARE_ID}/README.md"
[ -z "$STAGE2_JSON" ] && STAGE2_JSON="${REPORTS_DIR}/${ICARE_ID}/stage2_result.json"
mkdir -p "${DATA_DIR}"
if command -v flock >/dev/null 2>&1; then
  exec 9>"${DATA_DIR}/.evolution.lock"
  if ! flock -w 5 9; then
    echo "{\"skipped\":\"evolution busy: another run holds the lock\"}"
    exit 0
  fi
fi

BIN_DIR="${SKILL_PKG_ROOT}/scripts/bin"
TMP_DIR=$(mktemp -d -t run_evo_${ICARE_ID}_XXXXXX)
trap "rm -rf ${TMP_DIR}" EXIT

INDEX_OUT="${TMP_DIR}/index.json"
CODEREF_OUT="${TMP_DIR}/coderef.json"
KB_OUT="${TMP_DIR}/kb.json"
RC_OUT="${TMP_DIR}/rc.json"

# 1. index_evolution
bash "${BIN_DIR}/index_evolution.sh" -i "${ICARE_ID}" -d "${DESCRIPTION}" \
  -r "${REPORT_PATH}" -s "${STAGE2_JSON}" > "${INDEX_OUT}" 2>/dev/null || echo '{"error":"index_evolution failed"}' > "${INDEX_OUT}"

# 2. code_ref_evolution
bash "${BIN_DIR}/code_ref_evolution.sh" -i "${ICARE_ID}" -s "${STAGE2_JSON}" \
  > "${CODEREF_OUT}" 2>/dev/null || echo '{"error":"code_ref_evolution failed"}' > "${CODEREF_OUT}"

# 3. kb_evolution（仅在报告存在时）
if [ -f "$REPORT_PATH" ]; then
  bash "${BIN_DIR}/kb_evolution.sh" -i "${ICARE_ID}" -d "${DESCRIPTION}" \
    -r "${REPORT_PATH}" -s "${STAGE2_JSON}" > "${KB_OUT}" 2>/dev/null || echo '{"error":"kb_evolution failed"}' > "${KB_OUT}"

  # 4. root_cause_evolution
  bash "${BIN_DIR}/root_cause_evolution.sh" -i "${ICARE_ID}" -d "${DESCRIPTION}" \
    -r "${REPORT_PATH}" -s "${STAGE2_JSON}" > "${RC_OUT}" 2>/dev/null || echo '{"error":"root_cause_evolution failed"}' > "${RC_OUT}"
else
  echo '{"skipped":"report not found"}' > "${KB_OUT}"
  echo '{"skipped":"report not found"}' > "${RC_OUT}"
fi

# 汇总输出
ICARE_ID="$ICARE_ID" \
INDEX_OUT="$INDEX_OUT" CODEREF_OUT="$CODEREF_OUT" \
KB_OUT="$KB_OUT" RC_OUT="$RC_OUT" python3 <<'PYEOF'
import json, os

def load(p):
    try:
        with open(p) as f:
            return json.load(f)
    except Exception as e:
        return {"error": str(e)}

result = {
    "icare_id": os.environ.get("ICARE_ID", ""),
    "evolution_results": {
        "index_evolution": load(os.environ.get("INDEX_OUT", "")),
        "code_ref_evolution": load(os.environ.get("CODEREF_OUT", "")),
        "kb_evolution": load(os.environ.get("KB_OUT", "")),
        "root_cause_evolution": load(os.environ.get("RC_OUT", "")),
    }
}
print(json.dumps(result, ensure_ascii=False, indent=2))
PYEOF

echo "[自进化套件] 完成 (icare=${ICARE_ID})" >&2
