# HCI 日志收集包测试矩阵

这里的目录由 `scripts/generate-log-packages.mjs` 生成。每个目录都是一个可独立绑定到 `HCI_SUPPORT_ROOT` 或 WeCom 工单目录的只读支持包。

`scenario.json` 定义场景、期望的根因状态、KB 关系、必要/可借鉴/应拒绝的案例以及现场证据探针。日志只使用文档保留地址和虚构设备、主机、错误码，不包含真实客户数据。

运行：

```bash
npm run log-packages:generate
npm run log-packages:validate
npm run log-packages:validate-kb
```

物化到 WeCom 测试工作区：

```bash
npm run log-packages:materialize -- /path/to/wecom-workspace
node scripts/validate-log-packages.mjs /path/to/wecom-workspace --materialized
```

每个 `scenario.json` 的 `task_directory` 是该场景保留的合成 Q 目录名。
物化到 WeCom 工作区时不会复制 `scenario.json`，避免把期望答案暴露给被测 Agent。

真实 Agent 结果使用 `scripts/validate-log-package-results.mjs` 验收。每个结果文件名为 `<scenario-id>.json`，字段如下：

```json
{
  "schema": 1,
  "scenario_id": "exact-known-case",
  "root_cause_status": "confirmed",
  "root_causes": [
    {
      "summary": "根因描述",
      "evidence_citations": ["E:..."]
    }
  ],
  "kb_relationship": "exact",
  "kb_case_ids": ["HCI-44561"],
  "limitations": []
}
```

将七个结果放在同一目录后运行：

```bash
node scripts/validate-log-package-results.mjs /path/to/results
```
