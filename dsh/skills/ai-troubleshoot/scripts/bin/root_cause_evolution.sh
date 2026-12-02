#!/bin/bash
# 根因→解决方案存储脚本：排障成功后从报告 README.md 提取 (症状, 根因, 解决方案)
# 三元组写入 assets/data/root_cause_store.jsonl，供下次排障做相似度检索复用。
#
# 用法：
#   ./root_cause_evolution.sh -i <icare_id> -d <description> [-r <report_path>] [-s <stage2_json>]
#
# 工作流程：
#   1. 读取报告 README.md，提取"根因分析"和"解决方案"章节
#   2. 读取 stage2 JSON 获取 errors/code_refs/scenarios
#   3. 构造一条记录追加到 assets/data/root_cause_store.jsonl
#      字段: icare_id, timestamp, description, errors, code_refs, scenarios, root_cause, solution, report_path
#   4. 输出进化摘要 JSON

set -uo pipefail

ICARE_ID=""
DESCRIPTION=""
REPORT_PATH=""
STAGE2_JSON=""
SKILL_PKG_ROOT="${SKILL_PKG_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"
DATA_DIR="${DATA_DIR:-${AT_DATA_DIR:-${SKILL_PKG_ROOT}/assets/data}}"
BIN_DIR="${BIN_DIR:-${SKILL_PKG_ROOT}/scripts/bin}"
CODE_BASE="${SKILL_PKG_ROOT}"
STORE_FILE="${ROOT_CAUSE_STORE:-${DATA_DIR}/root_cause_store.jsonl}"
REPORTS_DIR="${SKILL_PKG_ROOT}/reports"

usage() {
  cat <<EOF
用法: $0 -i <icare_id> -d <description> [-r <report_path>] [-s <stage2_json>] [--force]
  -i  icare 工单号（必填）
  -d  问题描述（必填，作为检索键）
  -r  报告路径（默认 reports/{icare_id}/README.md）
  -s  stage2 输出 JSON 路径（默认 reports/{icare_id}/stage2_result.json）
  --force  跳过「报告内容与描述一致性」校验，强制写入（确认报告无误时使用）
EOF
  exit 1
}

FORCE_WRITE=0
ARGS=()
for a in "$@"; do
  if [ "$a" = "--force" ]; then
    FORCE_WRITE=1
  else
    ARGS+=("$a")
  fi
done
set -- "${ARGS[@]}"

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
TMP_DIR=$(mktemp -d -t root_cause_evo_${ICARE_ID}_XXXXXX)
trap "rm -rf ${TMP_DIR}" EXIT

REPORT_COPY="${TMP_DIR}/report.md"
cp "$REPORT_PATH" "$REPORT_COPY"

STAGE2_PATH="$STAGE2_JSON"  # 供 python 检查存在性
RESULT_FILE="${TMP_DIR}/result.json"

ICARE_ID="$ICARE_ID" TIMESTAMP="$TIMESTAMP" \
DESCRIPTION="$DESCRIPTION" REPORT_COPY="$REPORT_COPY" \
STAGE2_JSON="$STAGE2_JSON" STORE_FILE="$STORE_FILE" \
RESULT_FILE="$RESULT_FILE" \
SECTION_EXTRACTOR_LIB="${SKILL_PKG_ROOT}/scripts/lib" FORCE_WRITE="${FORCE_WRITE}" python3 <<'PYEOF'
import json, os, re, sys

# 章节抽取统一走公共模块 scripts/lib/section_extractor.py
sys.path.insert(0, os.environ.get("SECTION_EXTRACTOR_LIB", ""))
from section_extractor import (
    extract_section as _extract_section,
    PATTERNS_ROOT_CAUSE, PATTERNS_SOLUTION,
)

icare_id = os.environ.get("ICARE_ID", "")
timestamp = os.environ.get("TIMESTAMP", "")
description = os.environ.get("DESCRIPTION", "")
report_copy = os.environ.get("REPORT_COPY", "")
stage2_path = os.environ.get("STAGE2_JSON", "")
store_file = os.environ.get("STORE_FILE", "")
result_file = os.environ.get("RESULT_FILE", "")

with open(report_copy, encoding="utf-8") as f:
    report = f.read()

# 提取"根因分析"和"解决方案"章节（使用公共模块，正确处理 ATX 标题层级）
extract_section = _extract_section

root_cause = extract_section(report, PATTERNS_ROOT_CAUSE)
solution = extract_section(report, PATTERNS_SOLUTION)

# 读取 stage2 数据
stage2_data = {}
if os.path.exists(stage2_path):
    try:
        with open(stage2_path) as f:
            stage2_data = json.load(f)
        # 兼容编排器输出（stage2 嵌套一层）：否则会静默读到 0 条报错
        if isinstance(stage2_data.get("stage2"), dict) and "errors" not in stage2_data: stage2_data = stage2_data["stage2"]
    except Exception:
        stage2_data = {}

errors = stage2_data.get("errors", [])[:5]
code_refs = stage2_data.get("code_refs", [])[:5]
scenarios = stage2_data.get("matched_scenarios", stage2_data.get("scenarios", []))

record = {
    "icare_id": icare_id,
    "timestamp": timestamp,
    "description": description,
    "scenarios": scenarios,
    "errors_sample": errors,
    "code_refs_sample": code_refs,
    "root_cause": root_cause or "(未提取到根因章节)",
    "solution": solution or "(未提取到解决方案章节)",
    "report_path": report_copy.replace("/tmp/", "")  # 仅作参考
}

# ---------------- 写入前校验：防止「报告内容与工单描述不匹配」污染存储 ----------------
# 背景：报告路径固定为 reports/{icare_id}/README.md。若该文件残留了上一个工单
# 的内容（历史报告未清理、或同一路径被其它问题覆盖），直接追加会把错误根因
# 写进本工单记录，导致后续相似案例检索复用到互相矛盾的经验。
#
# 校验方式：抽取报告的「## 基本信息」表格中「错误描述」一行，与入参 description
# 计算字符级 Jaccard 相似度。相似度过低则拒绝写入（可通过 --force 跳过）。
def _basic_info_description(text):
    """从报告的 `## 基本信息` 表格里取「错误描述」单元格内容。"""
    m = re.search(r'^##\s*基本信息[^\n]*$', text, re.MULTILINE)
    if not m:
        return ""
    rest = text[m.end():]
    end = len(rest)
    for hm in re.finditer(r'^#{1,3}[ \t]+\S', rest, re.MULTILINE):
        end = hm.start()
        break
    section = rest[:end]
    dm = re.search(r'\|\s*错误描述\s*\|\s*([^|\n]+)', section)
    return (dm.group(1).strip() if dm else "")


def _similarity(a, b):
    """字符集合 Jaccard 相似度，对中文短句足够稳健且无需分词。"""
    sa = set(re.sub(r'\s+', '', a or ""))
    sb = set(re.sub(r'\s+', '', b or ""))
    if not sa or not sb:
        return 0.0
    return len(sa & sb) / len(sa | sb)


report_desc = _basic_info_description(report)
similarity = _similarity(report_desc, description)
# 阈值 0.35：同义改写通常能过，完全无关的问题（如 syslog vs 虚拟机重名）会被拦下
SIMILARITY_THRESHOLD = 0.35
force_write = os.environ.get("FORCE_WRITE") == "1"
rejected = False
reject_reason = ""

if report_desc and similarity < SIMILARITY_THRESHOLD and not force_write:
    rejected = True
    reject_reason = (
        "报告内容与工单描述不匹配，疑似报告路径被其它工单内容占用："
        f"报告错误描述=「{report_desc[:60]}」，入参描述=「{description[:60]}」，"
        f"相似度={similarity:.2f} < {SIMILARITY_THRESHOLD}。"
        "请确认 {p} 是否为本工单报告；如确认无误可加 --force 强制写入。".format(
            p=os.path.basename(os.path.dirname(record["report_path"])) or record["report_path"])
    )

# ---------------- upsert 写入：同 icare_id 覆盖，不再无限追加 ----------------
# 旧实现只做 append，导致同一工单出现多条（甚至互相矛盾）的记录。
# 现在按 icare_id 去重：保留顺序，用新记录替换首次出现的旧记录，
# 其余同 id 旧记录一并移除（等价于 upsert）。
existing = []
if os.path.exists(store_file):
    with open(store_file, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                existing.append(json.loads(line))
            except Exception:
                # 保留无法解析的历史行原样，避免静默丢数据
                existing.append({"_raw": line})

replaced = sum(1 for r in existing if r.get("icare_id") == icare_id)
if not rejected:
    new_lines = []
    inserted = False
    for r in existing:
        if r.get("icare_id") == icare_id:
            # 用新记录替换首次出现的旧记录位置，保持时间顺序稳定
            if not inserted:
                new_lines.append(record)
                inserted = True
            continue
        new_lines.append(r)
    if not inserted:
        new_lines.append(record)

    os.makedirs(os.path.dirname(store_file), exist_ok=True)
    tmp_store = store_file + ".tmp"
    with open(tmp_store, "w", encoding="utf-8") as f:
        for r in new_lines:
            if "_raw" in r:
                f.write(r["_raw"] + "\n")
            else:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
    os.replace(tmp_store, store_file)

# 统计现有记录数
total = 0
if os.path.exists(store_file):
    with open(store_file, encoding="utf-8") as f:
        total = sum(1 for line in f if line.strip())

result = {
    "icare_id": icare_id,
    "store_file": store_file,
    "appended": not rejected,
    "rejected": rejected,
    "reject_reason": reject_reason,
    "description_similarity": round(similarity, 3),
    "replaced_previous_records": replaced if not rejected else 0,
    "operation": "rejected" if rejected else ("upsert" if replaced else "insert"),
    "root_cause_length": len(root_cause),
    "solution_length": len(solution),
    "total_records": total
}
with open(result_file, "w") as f:
    json.dump(result, f, ensure_ascii=False, indent=2)
if rejected:
    print("[根因存储][WARN] " + reject_reason, file=sys.stderr)
PYEOF

cat "${RESULT_FILE}"
echo "[根因存储] 完成" >&2
