# 研发调研 Agent 接入说明

> 状态：**接口已实现，等待真实 API 信息**。当前 `enabled=false`，产品类问题自动降级为本模型分析，并在报告 `warnings` 标注「产品相关问题，建议研发复核」。
> 本文件是接入配置的权威说明；配置事实源为 `VDI-Auto-Remediation/config/framework.json` 的 `rd_agent` 节点。

## 1. 调用时机

| 条件 | 行为 |
|---|---|
| `route_skills.domain=product` 且 `rd_agent.enabled=true` 且 `endpoint` 非空 | 调用研发 Agent |
| `domain=product` 但接口未配置 | 不调用，降级为本模型分析 + 报告标注 |
| `domain=product` 且调用失败/超时 | 降级为本模型分析 + 报告标注失败原因 |
| `domain=system / network / ambiguous` | 不调用，本模型直接分析 |

**研发 Agent 的结论不得直接作为最终答案**：必须回到本地日志证据交叉验证，冲突时按 `agents/evidence-reviewer.md` 的规则列出双方证据并给出倾向。

## 2. 需要你提供的信息

接入前请提供以下信息（缺一不可）：

1. **endpoint**：完整 URL，例如 `https://xxx.example.com/api/v1/diagnose`
2. **method**：`POST` 或其他
3. **鉴权方式**：
   - 环境变量名（默认 `VDI_RD_AGENT_TOKEN`），以及 token 前缀（默认 `Bearer`）
   - 鉴权头名称（默认 `Authorization`）
   - 若不用 Bearer，请给出 `auth_scheme` 的取值；若无需前缀，设为空字符串
4. **额外请求头**（可选）：例如 `X-App-Id`、`Content-Type` 覆盖等
5. **响应结构**：`possible_causes/solutions` 在返回 JSON 中的路径，例如 `data.result`；若无嵌套则留空
6. **超时秒数**（可选，默认 30）

## 3. 配置字段

`framework.json` → `rd_agent`：

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `enabled` | bool | `false` | 总开关；为 `false` 时绝不出网 |
| `endpoint` | string | `""` | 完整 URL；为空等同未配置 |
| `method` | string | `POST` | HTTP 方法 |
| `timeout_seconds` | int | `30` | 超时 |
| `auth_env` | string | `VDI_RD_AGENT_TOKEN` | **环境变量名**，token 值只从这里读 |
| `auth_header` | string | `Authorization` | 鉴权头名称 |
| `auth_scheme` | string | `Bearer` | token 前缀；不需要前缀时设 `""` |
| `headers` | object | `{}` | 额外静态请求头 |
| `result_path` | string | `""` | 点分路径，从响应 JSON 中提取有效载荷；为空则取整个响应 |
| `fallback_to_self` | bool | `true` | 失败时是否降级为本模型分析 |

令牌示例（PowerShell）：

```powershell
$env:VDI_RD_AGENT_TOKEN = "your-token-here"
```

**禁止**把 token 写入 `framework.json`、SKILL 文件或日志报告。

## 4. 请求载荷契约

`rd_client.py` 直接发送 `route_skills.py` 输出的 `rd_handoff.payload`：

```json
{
  "case_dir": "D:\\workspace\\data\\2026\\12\\Q2026120500101",
  "problem": "第三方服务器安装HCI系统6.11.1_R1后，重启后有光模块的网卡无法正常识别",
  "domain": "product",
  "score": 2,
  "product_signals": ["HCI", "6.11", "R1"],
  "generic_signals": ["第三方服务器"],
  "skills": ["SELF", "vdi-log-analyzer"],
  "evidence_files": ["客户端日志/...", "平台日志/..."]
}
```

> `evidence_files` 只传相对路径，最多 50 条；不要传原始日志全文。

## 5. 期望响应

建议研发 Agent 返回 JSON，且结构尽量贴近前端契约的子集：

```json
{
  "possible_causes": [
    {"cause": "...", "confidence": "high", "evidence": ["..."], "is_product": true}
  ],
  "solutions": [
    {"for_cause": 1, "steps": ["..."], "risk": "...", "verify": "..."}
  ],
  "summary": "给主会话的简短结论"
}
```

若响应结构不同，用 `result_path` 指向上述对象即可；`rd_client.py` 会把它放进返回值的 `result` 字段，同时保留 `raw_result` 便于核对。文本型响应会包成 `{"raw": "..."}`，由本模型解读。

## 6. 自检与测试

```bash
# 查看配置状态（不打印令牌）
python VDI-Auto-Remediation/tools/rd_client.py --check-config --json

# 构造请求预览，不发送，令牌自动打码
python VDI-Auto-Remediation/tools/rd_client.py --payload-file payload.json --dry-run --json

# 真实调用
python VDI-Auto-Remediation/tools/rd_client.py --payload-file payload.json --json
```

`--check-config` 输出示例（当前状态）：

```json
{"status": "not_configured", "enabled": false, "endpoint_set": false,
 "message": "未配置：请设置 rd_agent.enabled=true 与 endpoint（见 KB/rd-agent-integration.md）"}
```

`call()` 返回状态：

| status | 含义 | 是否出网 | 后续动作 |
|---|---|---|---|
| `not_configured` | 未配置 | 否 | 降级。报告标注建议研发复核 |
| `ok` | 调用成功 | 是 | 取 `result` 做证据交叉验证 |
| `error` | 调用失败/超时 | 是 | 降级。报告标注失败原因 |
| `dry_run` | 仅预览 | 否 | 确认请求体后去掉 `--dry-run` |

## 7. 变更记录

- 2026-12-05：新增 `auth_header` / `auth_scheme` / `headers` / `result_path`；新增 `--check-config` 与 `--dry-run`；配置模板更新，等待真实 API 信息。
