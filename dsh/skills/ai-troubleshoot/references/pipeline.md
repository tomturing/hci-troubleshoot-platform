# 三阶段并行流水线详解

> 本文件是 `SKILL.md` 的详细展开，涵盖阶段 1 → 阶段 4 的实现细节、Subagent 返回契约与降级策略。日常执行只需 SKILL.md 的一键入口；排障/调试时查阅本文。
>
> **部署边界（DSH 诊断）**：日志来自平台已同步的工单目录（`AT_TICKET_ROOT`，默认 `/data/tickets/<icare_id>`），
> 不做远程抓取；未接入代码仓库，**阶段 3 代码分析固定关闭**，`code_refs` 仅作为热点证据写入报告。

## 执行流程（并行优化版）

本 Skill 采用**三阶段并行流水线**，将传统串行 7 步压缩为并行执行，端到端耗时从 5-8 分钟降至 2-3 分钟。

### 流水线总览

```
用户问题
    │
    ▼
┌─────────────────────────────────────────────┐
│  阶段 0: 提取问题信息（主线程，毫秒级）      │
│  - 提取 icare-id                            │
│  - 提取错误描述                              │
│  - 提取相关关键词                            │
└─────────────────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────────────────┐
│  阶段 1: 日志/环境并行获取（2 个 background）│
│  ┌────────────────┬─────────────────┐       │
│  │ Bash bg: 日志   │ Bash bg: 环境   │       │
│  │ log_fetcher.sh │ env_collector.sh│       │
│  └────────┬───────┴────────┬────────┘       │
│           │  主线程 wait    │                │
│           ▼                 ▼                │
│  汇合点：日志落地 + 版本号已知               │
└─────────────────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────────────────┐
│  阶段 2: 日志搜索/KB匹配/仓库准备/环境健康度  │
│  （6 个 background Subagent）               │
│  ┌────────┬────────┬────────┬────────┬──────┐│
│  │Agent 1 │Agent 2 │Agent 3 │Agent 4 │Agent5││
│  │vtpdaem │dmesg/  │qemu log│KB 匹配 │clone ││
│  │on 日志 │iostat  │搜索    │        │+switch││
│  └───┬────┴───┬────┴───┬────┴───┬────┴──┬───┘│
│      │        │        │        │       │    │
│  ┌───▼────────▼────────▼────────▼───────▼──┐ │
│  │ Agent 6: 环境健康度（blackbox 四指标）  │ │
│  │ CPU使用率/内存使用率/负载/ping          │ │
│  └───────────────────┬─────────────────────┘ │
│                     │                         │
│   主线程汇总：提取 code_refs + matched_kbs   │
│             + environment_health             │
└─────────────────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────────────────┐
│  阶段 3: 代码分析多 Subagent 并行            │
│  （N 个 background Agent，N = code_refs 数） │
│  ⚠️ 前置：阶段 2 的 Agent 5 仓库就绪完成     │
│  ┌────────┬────────┬────────┬────────┐      │
│  │Agent A │Agent B │Agent C │Agent D │      │
│  │QemuServ│QemuMigr│schedulr│host-agt│      │
│  └───┬────┴───┬────┴───┬────┴───┬────┘      │
│      │        │        │        │            │
│      └────────┴────────┴────────┘            │
│                     │                        │
│   主线程：聚合根因 JSON + 智能分流           │
└─────────────────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────────────────┐
│  阶段 4: 生成诊断报告                        │
│  - 调用 report-generator Skill              │
│  - 输出到 reports/{icare-id}/README.md      │
└─────────────────────────────────────────────┘
```

### 阶段 1：日志校验/环境收集并行

**目标**：确认平台已同步的工单日志目录可用，并并行收集版本、补丁与集群规模。

**实施**：

```bash
# 主线程：校验工单目录（平台 ticket-sync 已解压落盘，过期会被清理）
LOG_DIR="${AT_TICKET_ROOT:-/data/tickets}/${icare_id}"
if [ -d "${LOG_DIR}" ] && [ "$(ls -A ${LOG_DIR} 2>/dev/null)" ]; then
  echo "[阶段1] 工单日志已就绪"
  LOG_READY=true
else
  echo "[阶段1] 工单目录不存在：请先在管理台「DSH诊断」页的工单同步面板点击「同步日志」"
  LOG_READY=false
fi

# 后台启动环境信息收集（从工单目录读取 _members / 版本文件）
cd <skill-dir>/scripts/bin
```

### 阶段 2：日志搜索/KB匹配并行（索引驱动）

**目标**：根据用户错误描述自动匹配场景，动态派发 N 个日志搜索 Subagent + KB 匹配，并行执行。

**索引驱动**：本阶段读取 `assets/data/log_index.json`（由 `hci-logs-reference.md` 衍生），其中包含：
- `logs`：35 个日志文件的搜索模式（grep 关键词、code_ref 正则、优先级），含 4 个 vmman 日志（conductor/domino/compute/litevirt）
- `scenarios`：16 个故障场景的关键词匹配规则 + 适用日志清单
- `global_always_search`：所有场景都强制搜索的日志（如 `sfvt_vtpdaemon.log`）

**动态 Subagent 派发**：

```
1. 主线程读 log_index.json
2. 根据用户描述（-d）匹配场景：
   - "开机失败" → vm_start_failure → [vtpdaemon, qemu, kernel, ps_user]
   - "镜像忙" → image_busy + disk_inaccessible → [vtpdaemon, ps_user, qemu, kernel, dmesg]
   - "存储满" → storage_full → [vtpdaemon, df_sffs, sffs_stat, df, mounts, dmesg, ...]
   - "主机离线" → host_offline + network_issue → [ping, mgmt_ping, corosync, zk, ha, ...]
   - 无匹配 → default 场景 → [vtpdaemon, dmesg, kernel, ps_user]
3. 合并所有匹配场景的日志清单（去重）
4. 为每个日志派发一个并行 Subagent（最多 12 个）
5. 同时并行启动 kb_matcher + env_health
```

**Subagent 返回结构（JSON）**：

```json
// 日志搜索 Agent（每个日志一个）
{
  "agent_id": "log_search_sfvt_vtpdaemon.log",
  "log_key": "sfvt_vtpdaemon.log",
  "log_files": ["/data/tickets/<icare_id>/sp_.../.../sf/log/.../sfvt_vtpdaemon.log", ".../sfvt_vtpdaemon.log.1"],
  "priority": 3,
  "errors": [
    {"file": "...", "line": 12345, "message": "..."}
  ],
  "code_refs": [
    {"file": "QemuServer.pm", "function": "VTP::QemuServer::migrate", "line": 31644}
  ]
}

// KB 匹配 Agent
{
  "agent_id": "kb_matcher",
  "matched_cases": [
    {"kb_id": "KB-037", "score": 0.95, "reason": "错误码精确匹配"}
  ]
}

// 仓库状态（本部署固定：未接入代码仓库，阶段 3 关闭）
{
  "agent_id": "repo_preparer",
  "repos_ready": false,
  "branch_switched": false,
  "version": "unknown",
  "error": "code repositories unavailable in this deployment"
}

// 环境健康度 Agent（黑盒四指标，详见阶段 2.8）
{
  "agent_id": "env_health",
  "icare_id": "Q2026110601082",
  "fault_time": "2026-11-06 10:23:33",
  "fault_time_source": "arg|stage2_errors|log_mtime|unknown",
  "fault_host": "10.57.218.55",
  "window": {"label": "故障±30min", "start": "...", "end": "...", "fallback_to_day": false},
  "hosts": [
    {
      "ip": "10.57.218.55", "is_fault_host": true, "available": true,
      "cpu":  {"avg": 2.25, "max": 3.69, "max_ts": "...", "count": 60, "window": "故障±30min", "primary_source": "LOG_iostat.txt", "cores": 128},
      "mem":  {"used_pct_avg": 6.64, "used_pct_max": 6.70, "count": 60, "window": "故障±30min", "source": "LOG_free.txt"},
      "load": {"l1_avg": 2.76, "l1_max": 2.79, "l5_max": 2.60, "l15_max": 2.72, "window": "故障±30min", "source": "LOG_time.txt"},
      "ping": {"min_loss_pct": 0.0, "worst_loss_pct": 0.0, "rtt_avg_ms": 0.028, "samples": 15444, "targets": 12, "window": "全量当日"}
    }
  ],
  "summary": {"fault_host": "10.57.218.55", "hosts_total": 12, "hosts_with_data": 12},
  "warnings": []
}
```

**主线程汇合点**：
- 等待所有 Agent 返回（超时 60s 降级）
- 合并 `errors`（最多 50 条）+ `code_refs`（去重，最多 15 条）
- 本部署不执行阶段 3：`code_refs`（按频次排序，最多 15 条）直接作为“代码位置热点”写入报告，不做源码分析

**通用兜底全搜策略**：

当场景匹配后所有 Agent 返回 `errors=0 且 code_refs=0` 时，stage2 自动启动**兜底全量搜索**：

```
1. 第一次聚合 → 检测 errors=0 且 code_refs=0
2. 取 log_index.json 中所有日志 key（当前 35 个）
3. 排除已搜过的日志
4. 为剩余日志派发并行 Subagent（最多 12 个）
5. 重新聚合，输出 fallback_triggered=true
```

兜底策略保证：当故障描述未匹配任何典型场景时，仍能扫描全部日志找到 errors/code_refs，避免遗漏关键证据。

**Subagent 返回结构（含兜底标记）**：

```json
{
  "icare_id": "...",
  "matched_logs": [...],
  "log_files_found": {...},
  "errors": [...],
  "code_refs": [...],
  "matched_kbs": [...],
  "repos_ready": false,
  "branch_switched": false,
  "version": "6.11.1_R1",
  "warnings": [],
  "agent_count": 16,
  "fallback_triggered": true
}
```

**新增日志/场景的扩展方式**：

只需修改 `assets/data/log_index.json`，无需改 stage2 源码：
1. 在 `logs` 中添加新日志条目（含 grep 模式、code_ref 正则、优先级）
2. 在 `scenarios` 中添加新场景或更新现有场景的 logs 列表
3. stage2 下次运行时自动读取新配置

### 阶段 2.8：环境健康度检查（强制前置）

**目标**：每次排障都必须先确认「故障时点主机与网络的健康基线」，为后续根因分析提供"可排除主机资源/网络因素"的客观证据，并固定写入报告。

**这是硬前置步骤，任何排障都不得跳过。** 即使最终根因是应用层，也必须在报告中给出 CPU/内存/负载/ping 四项真实采样值。

```bash
# 主线程或阶段 2 的 env_health Agent 调用（已内置于 stage2，通常无需手动）
<skill-dir>/scripts/bin/env_health_check.sh -i {icare_id} -t "{fault_time}" -H {fault_host}
#  -t 故障时间（可选）：从用户描述/日志错误推断；缺省则自动「全量当日」
#  -H 故障主机 IP（可选）：缺省时按 ping 最差/CPU 峰值推断
```

**四大指标定义（必须按此口径，读真实黑盒日志，禁止编造）**：

| 指标 | 数据来源 | 计算口径 | 关键说明 |
|------|----------|----------|----------|
| CPU 使用率 | `blackbox/*/LOG_iostat.txt`（主）| `100 - %idle`（avg-cpu 行）| cpuocp 仅覆盖工作时段，仅作交叉校验 |
| 内存使用率 | `blackbox/*/LOG_free.txt` | `Mem used / total × 100%` | 单位 kB；`LOG_memfree.txt` 的 MemAvailable 作校验 |
| 主机负载 | `blackbox/*/LOG_time.txt` | uptime `load average` 1/5/15 | 与 CPU 核数对比判断过载 |
| 网络 ping | `vn-blackbox/*/LOG_ping_statistic.txt`、`LOG_mgmt_ping_statistic.txt` | `丢包% = (tx-rx)/tx`，`rtt avg` | 多目标取最差；逐目标交叉验证 |

**时间窗策略（必须在报告中标注所用窗口）**：

1. 有故障时间 → 取 **故障±30min** 中心窗口；
2. 故障时间未知，或中心窗口内该指标无采样 → 自动扩展为 **全量当日**（`fallback_to_day=true`），并在报告中注明"故障时点未知，以当日峰值呈现，仅作基线参考"；
3. 四指标各自独立标注窗口（`cpu.window` / `mem.window` / `load.window` / `ping.window`），因为 cpuocp/free/iostat/ping 的覆盖时段不同。

**多主机**：故障主机出完整四指标表，其余主机出汇总表（CPU峰值/内存峰值/load1峰值/最差ping丢包）。

**降级**：`hosts[i].available=false` 时（该主机 blackbox 与 vn-blackbox 均无数据），报告如实写"该主机未采集到黑盒日志"，**不得编造数值**。脚本整体失败时返回最小契约 JSON 且退出码 0，不中断排障。

### 阶段 2.6：自进化套件（A/B/C/D 四层，报告生成后触发）

> 四层自进化的完整说明（脚本、产物、评分机制、调用方式）已迁移至 [`evolution.md`](./evolution.md)，此处仅在流水线中占位。报告生成后调用 `<skill-dir>/scripts/bin/run_evolution.sh` 触发。

### 阶段 3：代码分析（本部署关闭）

本部署运行在 DSH 诊断实例内，**未接入内网代码仓库**（无 git/ssh，也不应把客户源码拉进诊断环境）。
因此不派发代码分析 Subagent；`code_refs` 以「文件:函数:行号 + 出现次数」的形式进入报告，
供有代码权限的同事后续定位。`next_action` 在本部署只会是 `vm_start` 或 `report_only`。

### 阶段 4：报告生成（串行）

主线程聚合所有阶段结果，调用 `report-generator` Skill 生成最终报告。

**降级策略**：

| 失败场景 | 降级行为 |
|---------|---------|
| 阶段 1 工单目录不存在/为空 | 提示用户先在管理台同步工单，终止流程 |
| 阶段 1 环境收集失败 | `version` 置为 `unknown`，报告中标注版本未知，流程继续 |
| 阶段 2 场景匹配但所有 Agent 返回空 | **自动启动兜底全搜**，扫描剩余的全部日志 |
| 阶段 2 某日志搜索 Agent 失败 | 使用其他日志结果继续，标记缺失维度 |
| 阶段 2 KB 匹配失败 | 跳过 KB 引用，继续生成报告 |
| 阶段 2.6 索引自进化失败 | 不影响主流程，仅不更新索引 |
| 兜底全搜后仍空 | 报告中标记"无 errors/code_refs"，建议人工检查 |

### 智能分流（阶段 2.5）

在阶段 2 完成后、阶段 3 启动前，主线程根据合并的错误信息 + KB 匹配结果决定是否调用子场景：

```
if matched_kb_cases 中包含 KB-022 (开机卡住) 或 关键词含 "开机失败":
  调用 vm-start Skill，传入合并的 code_refs
else:
  通用流程：阶段 4 报告（本部署不执行阶段 3）
```


---

## 阶段 3 派发模板

本部署未接入代码仓库，阶段 3 派发模板、仓库路径映射与 Subagent 聚合协议不适用，已移除。
如将来接入代码仓库，请恢复原始技能包中的对应章节。
