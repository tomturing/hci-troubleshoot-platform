#!/bin/bash
# KB 案例库自沉淀脚本：排障成功后从报告提取 (症状, 错误码, 根因, 解决方案)
# 生成 KB 草稿到 assets/data/cases/drafts/，人工审核后转正到 assets/data/cases/。
#
# 用法：
#   ./kb_evolution.sh -i <icare_id> -d <description> [-r <report_path>] [-s <stage2_json>]
#
# 工作流程：
#   1. 读取报告 README.md 和 stage2 JSON
#   2. 提取错误码（0x...）、code_refs、根因、解决方案
#   3. 生成 KB-NNN-{keywords}.md 草稿到 drafts/
#   4. 草稿文件名格式: KB-DRAFT-{icare_id}-{timestamp}.md
#   5. 人工审核后: mv 到 cases/ 并改名为 KB-{next_num:03d}-{keywords}.md
#   6. 输出进化摘要 JSON

set -uo pipefail

ICARE_ID=""
DESCRIPTION=""
REPORT_PATH=""
STAGE2_JSON=""
SKILL_PKG_ROOT="${SKILL_PKG_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"
DATA_DIR="${DATA_DIR:-${AT_DATA_DIR:-${SKILL_PKG_ROOT}/assets/data}}"
BIN_DIR="${BIN_DIR:-${SKILL_PKG_ROOT}/scripts/bin}"
CODE_BASE="${SKILL_PKG_ROOT}"
DRAFTS_DIR="${DATA_DIR}/cases/drafts"
CASES_DIR="${DATA_DIR}/cases"
REPORTS_DIR="${SKILL_PKG_ROOT}/reports"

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

if [ ! -f "$REPORT_PATH" ]; then
  echo "{\"error\":\"报告不存在: $REPORT_PATH\"}" >&2
  exit 1
fi

TIMESTAMP=$(date +"%Y-%m-%d %H:%M:%S")
TIMESTAMP_SAFE=$(date +"%Y%m%d_%H%M%S")
TMP_DIR=$(mktemp -d -t kb_evo_${ICARE_ID}_XXXXXX)
trap "rm -rf ${TMP_DIR}" EXIT

REPORT_COPY="${TMP_DIR}/report.md"
cp "$REPORT_PATH" "$REPORT_COPY"

RESULT_FILE="${TMP_DIR}/result.json"

mkdir -p "$DRAFTS_DIR"

ICARE_ID="$ICARE_ID" TIMESTAMP="$TIMESTAMP" \
DESCRIPTION="$DESCRIPTION" REPORT_COPY="$REPORT_COPY" \
STAGE2_JSON="$STAGE2_JSON" DRAFTS_DIR="$DRAFTS_DIR" \
TIMESTAMP_SAFE="$TIMESTAMP_SAFE" RESULT_FILE="$RESULT_FILE" \
SECTION_EXTRACTOR_LIB="${SKILL_PKG_ROOT}/scripts/lib" python3 <<'PYEOF'
import json, os, re, sys

# 章节抽取统一走公共模块 scripts/lib/section_extractor.py，
# 避免与 root_cause_evolution.sh 各维护一份实现（历史上两份都带同一个截断 bug）。
sys.path.insert(0, os.environ.get("SECTION_EXTRACTOR_LIB", ""))
from section_extractor import (
    extract_section as _extract_section,
    PATTERNS_ROOT_CAUSE, PATTERNS_SOLUTION, PATTERNS_KEY_LOGS,
)

icare_id = os.environ.get("ICARE_ID", "")
timestamp = os.environ.get("TIMESTAMP", "")
timestamp_safe = os.environ.get("TIMESTAMP_SAFE", "")
description = os.environ.get("DESCRIPTION", "")
report_copy = os.environ.get("REPORT_COPY", "")
stage2_path = os.environ.get("STAGE2_JSON", "")
drafts_dir = os.environ.get("DRAFTS_DIR", "")
result_file = os.environ.get("RESULT_FILE", "")

with open(report_copy, encoding="utf-8") as f:
    report = f.read()

# 提取错误码 (0x 开头的十六进制，至少 4 位)
error_codes = sorted(set(re.findall(r'0x[0-9A-Fa-f]{4,}', report)))

# 提取 code_refs
code_refs = []
if os.path.exists(stage2_path):
    try:
        with open(stage2_path) as f:
            s2 = json.load(f)
        # 兼容编排器输出（stage2 嵌套一层）：否则会静默读到 0 条报错
        if isinstance(s2.get("stage2"), dict) and "errors" not in s2: s2 = s2["stage2"]
        code_refs = s2.get("code_refs", [])[:10]
        scenarios = s2.get("matched_scenarios", s2.get("scenarios", []))
        errors = s2.get("errors", [])[:10]
    except Exception:
        scenarios, errors = [], []
else:
    scenarios, errors = [], []

# 提取根因和解决方案章节（使用公共模块，正确处理 ATX 标题层级）
extract_section = _extract_section

root_cause = extract_section(report, PATTERNS_ROOT_CAUSE)
solution = extract_section(report, PATTERNS_SOLUTION)
key_logs = extract_section(report, PATTERNS_KEY_LOGS)

# 关键词提取：从描述中提取中文词 + 英文词
desc_tokens = re.findall(r'[一-龥A-Za-z_][一-龥A-Za-z0-9_]+', description)
desc_tokens = [t for t in desc_tokens if len(t) >= 2][:5]
keyword_slug = "-".join(desc_tokens) if desc_tokens else "未分类"

draft_filename = f"KB-DRAFT-{icare_id}-{timestamp_safe}.md"
draft_path = os.path.join(drafts_dir, draft_filename)

md = [
    "---",
    f"id: KB-DRAFT-{icare_id}",
    f"status: draft",
    f"icare_id: {icare_id}",
    f"created_at: {timestamp}",
    f"description: {description}",
    f"keywords: {', '.join(desc_tokens)}",
    f"scenarios: {', '.join(scenarios) if scenarios else 'default'}",
    f"error_codes: {', '.join(error_codes) if error_codes else 'none'}",
    "---",
    "",
    f"# KB-DRAFT-{icare_id} - {description}",
    "",
    "## 状态",
    "",
    "**草稿** - 等待人工审核。审核通过后请：",
    "",
    f"1. 修改 `id` 为正式编号（参考 {drafts_dir}/../ 下最大编号 +1，即 assets/data/cases/ 目录）",
    f"2. 修改 `status` 为 `approved`",
    f"3. 移动文件到 `{drafts_dir}/../`（即 assets/data/cases/ 目录）",
    f"4. 重命名为 `KB-NNN-{keyword_slug}.md`",
    "",
    "## 问题描述",
    "",
    description,
    "",
    "## 错误码",
    "",
    ", ".join(f"`{c}`" for c in error_codes) if error_codes else "无明确错误码",
    "",
    "## 关键日志",
    "",
    "```",
    key_logs or "(见原始报告)",
    "```",
    "",
    "## Code References",
    "",
]
for ref in code_refs[:10]:
    md.append(f"- `{ref.get('file','?')}` `{ref.get('function','?')}`:{ref.get('line','?')}")
if not code_refs:
    md.append("（无 code_refs）")

md.extend([
    "",
    "## 根因分析",
    "",
    root_cause or "(未提取到，请人工补充)",
    "",
    "## 解决方案",
    "",
    solution or "(未提取到，请人工补充)",
    "",
    "## 关联 errors 样本",
    "",
])
for err in errors[:5]:
    msg = err.get("message", "") if isinstance(err, dict) else str(err)
    md.append(f"- {msg[:200]}")
if not errors:
    md.append("（无 errors）")

md.extend([
    "",
    "---",
    "",
    f"**生成时间**：{timestamp}",
    f"**原始报告**：reports/{icare_id}/README.md",
    f"**生成脚本**：scripts/bin/kb_evolution.sh",
    "",
])

with open(draft_path, "w", encoding="utf-8") as f:
    f.write("\n".join(md))

result = {
    "icare_id": icare_id,
    "draft_path": draft_path,
    "draft_filename": draft_filename,
    "error_codes_count": len(error_codes),
    "code_refs_count": len(code_refs),
    "root_cause_length": len(root_cause),
    "solution_length": len(solution),
    "keywords": desc_tokens,
    "next_action": "人工审核 draft → 移动到 cases/ 并改名为 KB-NNN-{keywords}.md"
}
with open(result_file, "w") as f:
    json.dump(result, f, ensure_ascii=False, indent=2)
PYEOF

cat "${RESULT_FILE}"
echo "[KB 自沉淀] 完成" >&2
