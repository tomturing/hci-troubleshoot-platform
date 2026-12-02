#!/bin/bash
# 索引自进化反馈脚本：报告生成后自动分析 errors/code_refs 与场景匹配的差异，
# 自动 patch log_index.json（追加新关键词/新日志条目），并 append 改进记录到 hci-logs-reference.md
#
# 层次B（场景级关键词进化）：
#   - 当 fallback 触发时，关键词优先追加到"匹配评分最高的场景"，而非 default
#   - 评分机制：场景中已有 keywords 在描述中命中的数量，命中越多越接近
#   - 无任何场景命中时，才退回 default
#
# 用法：
#   ./index_evolution.sh -i <icare_id> -d <description> [-s <stage2_json>] [-r <report_path>]
#
# 工作流程：
#   1. 读取 stage2 输出 JSON
#   2. 分析：哪些 errors/code_refs 来自兜底全搜（fallback_triggered=true）
#   3. 从兜底搜出的日志中提取候选日志
#   4. 计算各场景对描述的"命中评分"，选出最接近场景
#   5. 自动 patch log_index.json：日志→default.logs，关键词→最接近场景.keywords
#   6. Append 改进记录到 hci-logs-reference.md（带时间戳和 icare-id 标记）
#   7. 输出进化摘要 JSON

set -uo pipefail

ICARE_ID=""
DESCRIPTION=""
REPORT_PATH=""
STAGE2_JSON=""
SKILL_PKG_ROOT="${SKILL_PKG_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"
DATA_DIR="${DATA_DIR:-${AT_DATA_DIR:-${SKILL_PKG_ROOT}/assets/data}}"
BIN_DIR="${BIN_DIR:-${SKILL_PKG_ROOT}/scripts/bin}"
CODE_BASE="${SKILL_PKG_ROOT}"
LOG_INDEX="${DATA_DIR}/log_index.json"
# 改进记录写入数据目录而不是技能包内的参考指令文件：技能包保持只读、可回滚
HCI_REF="${DATA_DIR}/hci-logs-reference-changelog.md"
REPORTS_DIR="${SKILL_PKG_ROOT}/reports"

usage() {
  cat <<EOF
用法: $0 -i <icare_id> -d <description> [-s <stage2_json>] [-r <report_path>]
  -i  icare 工单号（必填）
  -d  问题描述（必填，用于提取候选关键词）
  -s  stage2 输出 JSON 路径（默认 reports/{icare_id}/stage2_result.json）
  -r  报告路径（默认 reports/{icare_id}/README.md）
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

if [ ! -f "$STAGE2_JSON" ]; then
  echo "{\"error\":\"stage2 JSON 不存在: $STAGE2_JSON\"}" >&2
  exit 1
fi
if [ ! -f "$LOG_INDEX" ]; then
  echo "{\"error\":\"log_index.json 不存在\"}" >&2
  exit 1
fi

TIMESTAMP=$(date +"%Y-%m-%d %H:%M:%S")
TMP_DIR=$(mktemp -d -t idx_evo_${ICARE_ID}_XXXXXX)
trap "rm -rf ${TMP_DIR}" EXIT
PATCH_FILE="${TMP_DIR}/patch.json"
MODIFIED_FILE="${TMP_DIR}/modified.txt"
DESC_FILE="${TMP_DIR}/desc.txt"
printf '%s' "$DESCRIPTION" > "$DESC_FILE"

# 分析差异 + 自动 patch + 写进化记录
ICARE_ID="$ICARE_ID" TIMESTAMP="$TIMESTAMP" \
STAGE2_JSON="$STAGE2_JSON" LOG_INDEX="$LOG_INDEX" HCI_REF="$HCI_REF" \
DESC_FILE="$DESC_FILE" PATCH_FILE="$PATCH_FILE" MODIFIED_FILE="$MODIFIED_FILE" \
TMP_DIR="$TMP_DIR" python3 <<'PYEOF'
import json, os, re

icare_id = os.environ.get("ICARE_ID", "")
timestamp = os.environ.get("TIMESTAMP", "")
stage2_path = os.environ.get("STAGE2_JSON", "")
log_index_path = os.environ.get("LOG_INDEX", "")
hci_ref = os.environ.get("HCI_REF", "")
desc_file = os.environ.get("DESC_FILE", "")
patch_file = os.environ.get("PATCH_FILE", "")
modified_file = os.environ.get("MODIFIED_FILE", "")

with open(stage2_path) as f: stage2 = json.load(f)
# 兼容编排器输出（stage2 嵌套一层）：否则会静默读到 0 条报错
if isinstance(stage2.get("stage2"), dict) and "errors" not in stage2: stage2 = stage2["stage2"]
with open(log_index_path) as f: idx = json.load(f)
try:
    with open(desc_file) as f: description = f.read()
except Exception: description = ""

fallback = stage2.get("fallback_triggered", False)
matched_logs = stage2.get("matched_logs", [])
log_files_found = stage2.get("log_files_found", {})
errors = stage2.get("errors", [])
code_refs = stage2.get("code_refs", [])
matched_scenarios = stage2.get("matched_scenarios", [])

# 1. 提取描述 token 作为新关键词候选
desc_tokens = re.findall(r'[一-龥A-Za-z_]+', description)
desc_tokens = [t for t in desc_tokens if len(t) >= 2][:10]

# 2. 识别兜底搜到的日志
fallback_logs_with_hits = []
if fallback:
    # 初始匹配的日志（兜底前的）
    # 通过对比 log_files_found 与 matched_logs 中默认场景那 4 个
    default_logs = set(idx.get("scenarios", {}).get("default", {}).get("logs", []))
    for log_key, files in log_files_found.items():
        # 兜底搜到且实际有文件
        if log_key not in default_logs and files:
            fallback_logs_with_hits.append(log_key)

# 3. 层次B：场景评分机制 —— 选出与描述最接近的场景用于关键词追加
#    评分规则：场景中已有 keywords 在描述中命中的数量（含子串/整词规则，与 stage2 一致）
def _kw_hit(kw, text):
    if not kw:
        return False
    if re.search(r'[\u4e00-\u9fff]', kw):
        return kw.lower() in text.lower()
    pattern = r'(?<![A-Za-z0-9_])' + re.escape(kw) + r'(?![A-Za-z0-9_])'
    return bool(re.search(pattern, text, re.IGNORECASE))

scenario_scores = {}  # {scenario_key: hit_count}
for scenario_key, scenario in idx.get("scenarios", {}).items():
    if scenario_key == "default":
        continue
    kws = scenario.get("keywords", [])
    score = sum(1 for kw in kws if _kw_hit(kw, description))
    if score > 0:
        scenario_scores[scenario_key] = score

# 选定关键词追加目标场景：
#   - 优先选评分最高的非 default 场景（最接近的语义场景）
#   - 无任何场景命中时，退回 default
if scenario_scores:
    target_scenario = max(scenario_scores.items(), key=lambda x: x[1])[0]
    target_reason = f"评分最高的非 default 场景（score={scenario_scores[target_scenario]}）"
else:
    target_scenario = "default"
    target_reason = "无场景命中，退回 default"

# 4. 构造建议 patch
default_scenario = idx.get("scenarios", {}).get("default", {})
existing_default_logs = set(default_scenario.get("logs", []))
existing_target_kws = set(idx.get("scenarios", {}).get(target_scenario, {}).get("keywords", []))

suggested_default_logs = [l for l in fallback_logs_with_hits if l not in existing_default_logs][:5]
# 关键词追加到目标场景（最接近场景），仅在 fallback 触发时构造
suggested_target_kws = []
if fallback:
    suggested_target_kws = [t for t in desc_tokens if t not in existing_target_kws and len(t) >= 2][:5]

patch = {
    "icare_id": icare_id,
    "timestamp": timestamp,
    "fallback_triggered": fallback,
    "fallback_logs_with_hits": fallback_logs_with_hits,
    "matched_scenarios": matched_scenarios,
    "scenario_scores": scenario_scores,
    "target_scenario": target_scenario,
    "target_reason": target_reason,
    "suggested_default_logs_to_add": suggested_default_logs,
    "suggested_target_keywords_to_add": suggested_target_kws,
    "suggested_default_keywords_to_add": suggested_target_kws,  # 保留字段名向后兼容
    "summary": {
        "total_errors": len(errors),
        "total_code_refs": len(code_refs),
        "matched_logs_count": len(matched_logs),
        "log_files_found_count": len(log_files_found)
    }
}
with open(patch_file, "w") as f:
    json.dump(patch, f, ensure_ascii=False, indent=2)

# 5. 自动 patch log_index.json（仅追加，仅在 fallback 触发时）
#    - 日志追加到 default.logs
#    - 关键词追加到 target_scenario.keywords（层次B：场景级关键词进化）
modified = False
if fallback and (suggested_default_logs or suggested_target_kws):
    for log in suggested_default_logs:
        if log not in idx["scenarios"]["default"]["logs"]:
            idx["scenarios"]["default"]["logs"].append(log)
            modified = True
    target_scn = idx["scenarios"].get(target_scenario)
    if target_scn is not None:
        for kw in suggested_target_kws:
            if kw not in target_scn.get("keywords", []):
                target_scn.setdefault("keywords", []).append(kw)
                modified = True
    if modified:
        with open(log_index_path, "w") as f:
            json.dump(idx, f, ensure_ascii=False, indent=2)

with open(modified_file, "w") as f:
    f.write("true" if modified else "false")

# 6. Append 改进记录到 hci-logs-reference.md（仅在 fallback 触发且实际有 patch 时）
if fallback and modified:
    md_lines = [
        "",
        "---",
        "",
        f"## 索引自进化记录 - {timestamp}（icare: {icare_id}）",
        "",
        "**触发原因**：排障时场景匹配结果为空，启动兜底全搜后发现了 errors/code_refs。已自动将兜底命中的日志追加到 default 场景，将描述关键词追加到最接近的匹配场景。",
        "",
        f"**问题描述**：{description}",
        "",
        "**兜底搜到 errors/code_refs 的日志**：",
    ]
    for log in fallback_logs_with_hits:
        md_lines.append(f"- `{log}`")
    md_lines.extend([
        "",
        "**场景评分**（关键词命中数）:",
    ])
    for sc, sc_score in sorted(scenario_scores.items(), key=lambda x: -x[1])[:5]:
        marker = " ← 目标" if sc == target_scenario else ""
        md_lines.append(f"- `{sc}`: {sc_score}{marker}")
    if not scenario_scores:
        md_lines.append("- 无场景命中，目标=default")
    md_lines.extend([
        "",
        "**已自动追加**：",
        f"- default 场景新日志：{', '.join(suggested_default_logs) if suggested_default_logs else '无'}",
        f"- `{target_scenario}` 场景新关键词：{', '.join(suggested_target_kws) if suggested_target_kws else '无'}",
        f"- 关键词追加原因：{target_reason}",
        "",
        "下次类似故障可被目标场景直接覆盖，无需兜底全搜。",
        "",
    ])
    with open(hci_ref, "a") as f:
        f.write("\n".join(md_lines))
PYEOF

MODIFIED=$(cat "${MODIFIED_FILE}" 2>/dev/null || echo "false")

# 输出进化摘要（文件中转，不内联）
ICARE_ID="$ICARE_ID" MODIFIED="$MODIFIED" PATCH_FILE="$PATCH_FILE" python3 <<'PYEOF'
import json, os
icare_id = os.environ.get("ICARE_ID", "")
modified = os.environ.get("MODIFIED", "false") == "true"
patch_file = os.environ.get("PATCH_FILE", "")
try:
    with open(patch_file) as f: p = json.load(f)
except Exception: p = {}

result = {
    "icare_id": icare_id,
    "index_modified": modified,
    "target_scenario": p.get("target_scenario", "default"),
    "scenario_scores": p.get("scenario_scores", {}),
    "suggested_default_logs_to_add": p.get("suggested_default_logs_to_add", []),
    "suggested_target_keywords_to_add": p.get("suggested_target_keywords_to_add", []),
    "suggested_default_keywords_to_add": p.get("suggested_default_keywords_to_add", []),
    "fallback_logs_with_hits": p.get("fallback_logs_with_hits", []),
    "summary": p.get("summary", {}),
    "hci_ref_appended": modified
}
print(json.dumps(result, ensure_ascii=False, indent=2))
PYEOF

echo "[索引自进化] 完成 (modified=${MODIFIED})" >&2
