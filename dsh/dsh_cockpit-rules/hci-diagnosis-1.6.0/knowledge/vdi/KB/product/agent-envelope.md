# Agent 返回信封统一规范（单一 schema 源）

> 本文件是所有分析类 agent 返回信封的**唯一 schema 定义**。各 agent 文档只放字段示例与
> 映射规则，不再各自定义结构；字段语义有调整时只改这里。

## 一、为什么要双层（信封 + 正文）

- **正文**（markdown 模板）：供主会话嵌入最终报告，面向人，保留叙事与表格。
- **信封**（JSON 块）：供下游机器消费——critical-reviewer 交叉印证、report-evaluator 统计、
  多平台子 agent 结果合并（concurrency-playbook §3.6）。此前下游只能重新解析自由散文，
  假设清单/术语表在报告与评分两处靠 LLM 现场重抄，易漂移。
- **防双源漂移**：信封字段**从正文派生**——正文是权威来源，信封是同一事实的机器可读投影。
  两者不一致时以正文为准并当场修正信封；report-evaluator 把"信封与正文不一致"记为扣分项。

## 二、信封 schema（`vdi-agent-envelope/1`）

返回的最前面放一个 json 围栏块：

```json
{
  "schema": "vdi-agent-envelope/1",
  "agent": "standard-analyzer",
  "status": "ok",
  "summary": "一句话核心结论（与正文'根本原因'一致）",
  "artifacts": ["vdi-troubleshoot-report.md", "test_hci_xxx.py"],
  "assumptions": [
    {
      "id": "H1",
      "statement": "假设描述",
      "verdict": "verified",
      "evidence": ["vds.log:2026-04-10 14:12:01 ERROR errno=5 …"],
      "confidence": "high",
      "priority": "P0"
    }
  ],
  "terms": [
    { "term": "术语", "definition": "一句话解释" }
  ]
}
```

| 字段 | 必填 | 语义 |
|------|------|------|
| `schema` | 是 | 固定 `vdi-agent-envelope/1` |
| `agent` | 是 | agent 名（与 agents/<name>.md 一致） |
| `status` | 是 | `ok` / `degraded` / `error`——与专项 analyzer SKILL 的顶层 status 同一口径：分析完整完成为 ok；有降级（部分日志缺失、SKILL 降级、假设有未验证项）为 degraded；自身执行失败为 error |
| `summary` | 是 | 一句话核心结论；与正文"根本原因 / 代码分析结论"等结论节一致 |
| `artifacts` | 是 | 本次产出的文件路径列表（写入的报告/复核文件、生成的测试脚本等）；无产出物时 `[]` |
| `assumptions` | 是 | 假设数组；确无假设时 `[]`。字段见下表 |
| `terms` | 是 | 术语数组，来源即正文"术语表"节；无术语时 `[]` |

`assumptions[]` 字段：

| 字段 | 必填 | 语义 |
|------|------|------|
| `id` | 是 | `H1`、`H2`…（与正文假设编号一致） |
| `statement` | 是 | 假设内容 |
| `verdict` | 是 | `verified`（已验证成立） / `falsified`（已证伪） / `suspect`（疑似相关待验证） / `unverified`（未验证） / `candidate`（候选，仅 oracle 预诊断使用——尚未进入验证循环） |
| `evidence` | 是 | 证据引用列表，格式"文件:关键行内容"或"文件:行号"；无证据时 `[]`（此时 verdict 不得为 verified） |
| `confidence` | 是 | `high` / `medium` / `low`（正文"高/中/低"的映射） |
| `priority` | 否 | 仅 oracle 使用：`P0` / `P1` / `P2` |

## 三、正文标记 ↔ 信封字段映射

| 正文写法 | verdict |
|----------|---------|
| ✅ / 已验证成立 | `verified` |
| ❌ / 已证伪 | `falsified` |
| ⚠️ / 疑似相关待验证 | `suspect` |
| 未验证 / 验证停滞 | `unverified` |
| （oracle 假设清单中的待验证假设） | `candidate` |

- 正文"术语表"逐条对应 `terms[]`，不得在正文有术语而信封缺条（反之亦然）。
- 正文"假设验证记录 / 预诊断假设清单"逐条对应 `assumptions[]`，编号沿用正文编号。
- 多平台子 agent（platform-log-analyzer / platform-code-analyzer）返回同样带信封；
  顶层 agent 合并时（playbook §3.6）把各子 agent 的 `assumptions` 并入自己的信封，
  `id` 重编号并保留平台来源标注，`terms` 同理去重合并。

## 四、消费契约

- **critical-reviewer**：交叉印证矩阵以各 analyzer 信封的 `assumptions` / `status` 为输入，
  不再从散文重抄假设；信封与正文冲突按"正文为准"记录冲突告警。
- **report-evaluator**：`status` 分布、`verdict` 分布、`artifacts` 清单直接从信封统计；
  "信封与正文不一致"扣分。
- **主会话**：报告 5.5 术语表直接取信封 `terms`；`artifacts` 用于核对产出物齐全。
- **oracle**：全部假设 `verdict=candidate` 并带 `priority`；standard-analyzer 接收后
  起点假设即信封 `assumptions`，验证后改写 `verdict`，**不得丢弃 oracle 已证伪假设的记录**。

## 五、适用范围

分析产出型 agent 必须带信封：`oracle` / `standard-analyzer` / `code-trace-analyzer` /
`vdi-issue-analyzer` / `coredump-analyzer` / `platform-log-analyzer` /
`platform-code-analyzer` / `critical-reviewer` / `report-evaluator`。
`prometheus` / `metis` / `anamnesis` / `archivist` / `mneme` / `eunomia` / `consultant` /
`gitlab-agent` / `icare-agent` 的返回已被 context 模板或归档 schema 约束，不强加信封。