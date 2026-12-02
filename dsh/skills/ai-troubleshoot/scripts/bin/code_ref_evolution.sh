#!/bin/bash
# code_ref 热点表进化脚本：每次排障后将 code_refs 累积到 stats JSON，
# 生成/更新热点 Markdown 供下次排障优先分析高频函数。
#
# 用法：
#   ./code_ref_evolution.sh -i <icare_id> -s <stage2_json> [-r <report_path>]
#
# 工作流程：
#   1. 读取 stage2 输出 JSON 中的 code_refs
#   2. 将每条 (file, function, line, repo) 累积到 assets/data/code_ref_stats.json
#      结构: { "refs": { "<file>:<function>:<line>": { "count": N, "icare_ids": [...], "last_seen": "..." } } }
#   3. 生成 assets/data/code_ref_hotspots.md，按 count 降序列出 Top 30 热点
#   4. 输出进化摘要 JSON

set -uo pipefail

ICARE_ID=""
STAGE2_JSON=""
REPORT_PATH=""
SKILL_PKG_ROOT="${SKILL_PKG_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"
DATA_DIR="${DATA_DIR:-${AT_DATA_DIR:-${SKILL_PKG_ROOT}/assets/data}}"
BIN_DIR="${BIN_DIR:-${SKILL_PKG_ROOT}/scripts/bin}"
CODE_BASE="${SKILL_PKG_ROOT}"
STATS_FILE="${DATA_DIR}/code_ref_stats.json"
HOTSPOTS_MD="${DATA_DIR}/code_ref_hotspots.md"
REPORTS_DIR="${SKILL_PKG_ROOT}/reports"

usage() {
  cat <<EOF
用法: $0 -i <icare_id> [-s <stage2_json>] [-r <report_path>]
  -i  icare 工单号（必填）
  -s  stage2 输出 JSON 路径（默认 reports/{icare_id}/stage2_result.json）
  -r  报告路径（默认 reports/{icare_id}/README.md）
EOF
  exit 1
}

while getopts "i:s:r:" opt; do
  case $opt in
    i) ICARE_ID="$OPTARG" ;;
    s) STAGE2_JSON="$OPTARG" ;;
    r) REPORT_PATH="$OPTARG" ;;
    *) usage ;;
  esac
done

[ -z "$ICARE_ID" ] && usage

[ -z "$STAGE2_JSON" ] && STAGE2_JSON="${REPORTS_DIR}/${ICARE_ID}/stage2_result.json"
[ -z "$REPORT_PATH" ] && REPORT_PATH="${REPORTS_DIR}/${ICARE_ID}/README.md"

if [ ! -f "$STAGE2_JSON" ]; then
  echo "{\"error\":\"stage2 JSON 不存在: $STAGE2_JSON\"}" >&2
  exit 1
fi

TIMESTAMP=$(date +"%Y-%m-%d %H:%M:%S")
TMP_DIR=$(mktemp -d -t code_ref_evo_${ICARE_ID}_XXXXXX)
trap "rm -rf ${TMP_DIR}" EXIT

RESULT_FILE="${TMP_DIR}/result.json"

ICARE_ID="$ICARE_ID" TIMESTAMP="$TIMESTAMP" \
STAGE2_JSON="$STAGE2_JSON" STATS_FILE="$STATS_FILE" \
HOTSPOTS_MD="$HOTSPOTS_MD" RESULT_FILE="$RESULT_FILE" python3 <<'PYEOF'
import json, os
from collections import OrderedDict

icare_id = os.environ.get("ICARE_ID", "")
timestamp = os.environ.get("TIMESTAMP", "")
stage2_path = os.environ.get("STAGE2_JSON", "")
stats_file = os.environ.get("STATS_FILE", "")
hotspots_md = os.environ.get("HOTSPOTS_MD", "")
result_file = os.environ.get("RESULT_FILE", "")

with open(stage2_path) as f: stage2 = json.load(f)
# 兼容编排器输出（stage2 嵌套一层）：否则会静默读到 0 条报错
if isinstance(stage2.get("stage2"), dict) and "errors" not in stage2: stage2 = stage2["stage2"]
code_refs = stage2.get("code_refs", [])

# 加载现有 stats
stats = {"refs": {}}
if os.path.exists(stats_file):
    try:
        with open(stats_file) as f:
            stats = json.load(f)
        if "refs" not in stats:
            stats["refs"] = {}
    except Exception:
        stats = {"refs": {}}

# 累积 code_refs
added_keys = []
for ref in code_refs:
    file_ = ref.get("file", "")
    func = ref.get("function", "")
    line = str(ref.get("line", ""))
    repo = ref.get("repo", "")
    if not file_ or not func:
        continue
    key = f"{file_}:{func}:{line}"
    entry = stats["refs"].setdefault(key, {
        "count": 0, "icare_ids": [], "first_seen": timestamp, "last_seen": timestamp, "repo": repo
    })
    entry["count"] = entry.get("count", 0) + 1
    if icare_id not in entry.get("icare_ids", []):
        entry["icare_ids"].append(icare_id)
        # 限制历史 icare 列表长度
        if len(entry["icare_ids"]) > 20:
            entry["icare_ids"] = entry["icare_ids"][-20:]
    entry["last_seen"] = timestamp
    if repo and not entry.get("repo"):
        entry["repo"] = repo
    added_keys.append(key)

# 写回 stats
os.makedirs(os.path.dirname(stats_file), exist_ok=True)
with open(stats_file, "w") as f:
    json.dump(stats, f, ensure_ascii=False, indent=2)

# 生成热点 Markdown
sorted_refs = sorted(stats["refs"].items(), key=lambda x: -x[1].get("count", 0))
top_n = 30
md_lines = [
    "# Code Ref 热点表（自进化）",
    "",
    f"**最近更新**：{timestamp}（icare: {icare_id}）",
    f"**总热点数**：{len(sorted_refs)}，本表展示 Top {min(top_n, len(sorted_refs))}",
    "",
    "排障时可优先分析以下高频函数；同一函数多次出现通常意味着系统性问题。",
    "",
    "| 排名 | 文件 | 函数 | 行号 | 命中次数 | 最近 icare | 仓库 |",
    "|------|------|------|------|---------|-----------|------|",
]
for idx, (key, info) in enumerate(sorted_refs[:top_n], 1):
    parts = key.split(":")
    file_, func, line = parts[0], parts[1], parts[2] if len(parts) > 2 else ""
    recent = info.get("icare_ids", [])[-3:]
    recent_str = ", ".join(recent) if recent else "-"
    repo = info.get("repo", "-") or "-"
    md_lines.append(f"| {idx} | `{file_}` | `{func}` | {line} | {info.get('count', 0)} | {recent_str} | {repo} |")

md_lines.extend([
    "",
    "---",
    "",
    "## 进化机制",
    "",
    "1. 每次排障后由 `code_ref_evolution.sh` 自动累积",
    "2. 按 `count` 降序排列，Top 30 进入本表",
    "3. 同一 (file, function, line) 多次出现会被聚合",
    "4. 保留最近 20 个 icare-id 作为历史溯源",
    "",
])

with open(hotspots_md, "w") as f:
    f.write("\n".join(md_lines))

result = {
    "icare_id": icare_id,
    "code_refs_count": len(code_refs),
    "new_entries_added": len(added_keys),
    "total_hotspots": len(stats["refs"]),
    "stats_file": stats_file,
    "hotspots_md": hotspots_md
}
with open(result_file, "w") as f:
    json.dump(result, f, ensure_ascii=False, indent=2)
PYEOF

cat "${RESULT_FILE}"
echo "[code_ref 进化] 完成" >&2
