# 四层自进化套件（A/B/C/D）

> 报告生成后由 `run_evolution.sh` 触发。四层均「仅追加」，失败不影响主排障流程。

### 阶段 2.6：自进化套件（A/B/C/D 四层，报告生成后触发）

**目标**：每次排障完成后，自动沉淀本次经验，让系统越用越精准、越用越快。

**触发时机**：阶段 4 报告生成后，主线程调用 `run_evolution.sh` 触发四层自进化套件。

**四层自进化**：

| 层次 | 脚本 | 产物 | 作用 |
|------|------|------|------|
| A. KB 案例库自沉淀 | `kb_evolution.sh` | `assets/data/cases/drafts/KB-DRAFT-*.md` | 从报告提取 (症状, 错误码, 根因, 解决方案) 生成 KB 草稿，人工审核后转正 |
| B. 场景级关键词进化 | `index_evolution.sh` | `assets/data/log_index.json` + `hci-logs-reference.md` | 兜底命中时，关键词追加到"评分最高的非 default 场景"而非 default，避免污染 |
| C. code_ref 热点表 | `code_ref_evolution.sh` | `assets/data/code_ref_stats.json` + `code_ref_hotspots.md` | 累积 (file, function, line) 命中次数，生成 Top 30 热点表，下次排障优先分析 |
| D. 根因→解决方案存储 | `root_cause_evolution.sh` + `search_similar_cases.sh` | `assets/data/root_cause_store.jsonl` | 存储三元组，排障前 BM25 检索 Top3 历史相似案例注入上下文 |

**统一调用入口**：

```bash
cd <skill-dir>/scripts/bin

# 报告生成后调用自进化套件（依次跑 4 个子脚本）
./run_evolution.sh -i Q2026031700155 -d "问题描述"

# 自定义路径
./run_evolution.sh -i Q2026031700155 -d "问题描述" \
  -r reports/Q2026031700155/README.md \
  -s reports/Q2026031700155/stage2_result.json

# 排障前调用相似案例检索（已集成在 parallel_orchestrator.sh 中）
./search_similar_cases.sh -d "问题描述" -k 3
```

**层次B 场景评分机制**：

```
描述: "存储空间不足 SFFS 文件系统满"
场景评分（已有 keywords 命中数）:
  storage_full: 2  ← 命中"存储"和"满"
  disk_full: 1     ← 命中"满"

→ 目标场景: storage_full（评分最高）
→ 关键词 "SFFS", "文件系统满" 追加到 storage_full.keywords
→ 下次"存储满"类描述直接命中 storage_full，无需兜底
```

**层次D 相似案例检索流程**：

```
排障前: search_similar_cases.sh -d "当前问题描述"
  ↓ BM25 检索 root_cause_store.jsonl
  ↓ 返回 Top3 (icare_id, score, root_cause, solution)
  ↓ 注入 LLM 上下文

排障后: root_cause_evolution.sh
  ↓ 从报告提取 (根因, 解决方案)
  ↓ 追加到 root_cause_store.jsonl
  ↓ 下次可被检索复用
```

**调用方式（集成在 orchestrator 中）**：

`parallel_orchestrator.sh` 已在阶段 2 之后自动调用 `search_similar_cases.sh`，输出 `similar_cases` 字段；报告生成完成后由主线程显式调用 `run_evolution.sh` 触发自进化。

**进化摘要 JSON 输出**：

```json
{
  "icare_id": "Q2026031700155",
  "index_modified": true,
  "suggested_default_logs_to_add": ["LOG_df_sffs.txt"],
  "suggested_default_keywords_to_add": ["存储空间不足"],
  "fallback_logs_with_hits": ["LOG_df_sffs.txt"],
  "summary": {
    "total_errors": 15,
    "total_code_refs": 3,
    "matched_logs_count": 16,
    "log_files_found_count": 8
  },
  "hci_ref_appended": true
}
```
