#!/bin/bash
# 历史相似案例检索脚本：基于 BM25 算法检索 root_cause_store.jsonl 中与当前问题描述
# 最相似的 Top N 历史案例，无外部依赖（纯 Python 实现 BM25）。
#
# 用法：
#   ./search_similar_cases.sh -d <description> [-k <top_k>] [-o <output_json>]
#
# 输出 JSON 结构:
# {
#   "query": "<description>",
#   "top_k": 3,
#   "matches": [
#     { "icare_id": "...", "score": 12.5, "description": "...", "root_cause": "...", "solution": "..." },
#     ...
#   ],
#   "total_records": 50
# }
#
# 集成方式：排障前由 orchestrator 调用本脚本，将结果注入 LLM 上下文以复用历史解决方案。

set -uo pipefail

DESCRIPTION=""
TOP_K=3
OUTPUT=""
SKILL_PKG_ROOT="${SKILL_PKG_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"
DATA_DIR="${DATA_DIR:-${AT_DATA_DIR:-${SKILL_PKG_ROOT}/assets/data}}"
BIN_DIR="${BIN_DIR:-${SKILL_PKG_ROOT}/scripts/bin}"
CODE_BASE="${SKILL_PKG_ROOT}"
STORE_FILE="${DATA_DIR}/root_cause_store.jsonl"

usage() {
  cat <<EOF
用法: $0 -d <description> [-k <top_k>] [-o <output_json>]
  -d  问题描述（必填，检索键）
  -k  返回 Top N（默认 3）
  -o  输出 JSON 文件路径（默认 stdout）
EOF
  exit 1
}

while getopts "d:k:o:" opt; do
  case $opt in
    d) DESCRIPTION="$OPTARG" ;;
    k) TOP_K="$OPTARG" ;;
    o) OUTPUT="$OPTARG" ;;
    *) usage ;;
  esac
done

[ -z "$DESCRIPTION" ] && usage
[ ! -f "$STORE_FILE" ] && {
  echo "{\"query\":\"${DESCRIPTION}\",\"matches\":[],\"total_records\":0,\"note\":\"store 不存在\"}"
  exit 0
}

TMP_DIR=$(mktemp -d -t sim_search_XXXXXX)
trap "rm -rf ${TMP_DIR}" EXIT

DESC_FILE="${TMP_DIR}/desc.txt"
RESULT_FILE="${TMP_DIR}/result.json"
printf '%s' "$DESCRIPTION" > "$DESC_FILE"

STORE_FILE="$STORE_FILE" DESC_FILE="$DESC_FILE" \
TOP_K="$TOP_K" RESULT_FILE="$RESULT_FILE" python3 <<'PYEOF'
import json, os, re
from collections import Counter

store_file = os.environ.get("STORE_FILE", "")
desc_file = os.environ.get("DESC_FILE", "")
top_k = int(os.environ.get("TOP_K", "3"))
result_file = os.environ.get("RESULT_FILE", "")

with open(desc_file, encoding="utf-8") as f:
    query = f.read()

# 分词：中文按字 + 英文按词
def tokenize(text):
    text = text.lower()
    tokens = []
    # 英文/数字词
    for m in re.finditer(r'[a-z0-9_]+', text):
        tokens.append(m.group())
    # 中文字（单字为 token）
    for ch in text:
        if '\u4e00' <= ch <= '\u9fff':
            tokens.append(ch)
    return tokens

query_tokens = tokenize(query)

# 加载所有记录
docs = []
with open(store_file, encoding="utf-8") as f:
    for line in f:
        line = line.strip()
        if not line:
            continue
        try:
            rec = json.loads(line)
            docs.append(rec)
        except Exception:
            continue

if not docs:
    result = {"query": query, "top_k": top_k, "matches": [], "total_records": 0}
    with open(result_file, "w") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
    exit(0)

# 对每条记录：用 description + root_cause + errors 作为文档文本
doc_tokens = []
for rec in docs:
    text = " ".join([
        rec.get("description", ""),
        rec.get("root_cause", ""),
        " ".join(rec.get("errors_sample", [])),
        " ".join(rec.get("scenarios", [])),
    ])
    doc_tokens.append(tokenize(text))

N = len(docs)
# 文档频率
df = Counter()
for toks in doc_tokens:
    for t in set(toks):
        df[t] += 1

# BM25 参数
k1 = 1.5
b = 0.75
avgdl = sum(len(t) for t in doc_tokens) / max(N, 1)

# IDF (BM25 变体)
def idf(t):
    n = df.get(t, 0)
    return max(0, ((N - n + 0.5) / (n + 0.5) + 1.0))

# 对 query 中每个 token，计算对每文档的 BM25 贡献
scores = [0.0] * N
for qt in set(query_tokens):
    for i, toks in enumerate(doc_tokens):
        tf = toks.count(qt)
        if tf == 0:
            continue
        dl = len(toks)
        score = idf(qt) * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * dl / avgdl))
        scores[i] += score

# 排序取 Top K
ranked = sorted(enumerate(scores), key=lambda x: -x[1])[:top_k]
matches = []
for idx, score in ranked:
    if score <= 0:
        continue
    rec = docs[idx]
    matches.append({
        "icare_id": rec.get("icare_id", ""),
        "score": round(score, 3),
        "description": rec.get("description", "")[:200],
        "scenarios": rec.get("scenarios", []),
        "root_cause": rec.get("root_cause", "")[:500],
        "solution": rec.get("solution", "")[:500],
        "timestamp": rec.get("timestamp", "")
    })

result = {
    "query": query,
    "top_k": top_k,
    "matches": matches,
    "total_records": N
}
with open(result_file, "w") as f:
    json.dump(result, f, ensure_ascii=False, indent=2)
PYEOF

if [ -n "$OUTPUT" ]; then
  cp "${RESULT_FILE}" "$OUTPUT"
  echo "结果已写入 $OUTPUT" >&2
else
  cat "${RESULT_FILE}"
fi
echo "[相似案例检索] 完成 (top_${TOP_K})" >&2
