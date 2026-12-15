# 多平台并发排障手册（concurrency-playbook.md）

> 本文件是「平台识别 → 并发调度 → 结果合并 → 冲突仲裁」的**单一权威源**，供
> `standard-analyzer` / `coredump-analyzer`（日志分析型）与 `code-trace-analyzer`（代码追踪型）共同引用。
> 各 agent 只保留 **5 行指针 + 本 agent 特有参数**，共性内容一律以本文件为准。
> 调用方需先 Read 本文件再执行「第一步半 / 第二步半」。

## 一、平台识别

从 context 字段识别涉及的平台：

| 调用方 | 触发字段 → 平台 |
|---|---|
| 日志分析型 | **终端类型** → 客户端平台；**资源类型** → Agent 平台；**VDC 日志路径/代码**（存在且非"无"）→ VDC；**QEMU 日志路径/代码**（存在且非"无"）→ QEMU |
| 代码追踪型 | **终端代码仓库**（非空）→ 终端平台；**rcserver代码仓库**（非空）→ Agent 平台；**VDC 代码路径**（有效）→ VDC；**QEMU 代码路径**（有效）→ QEMU |

### 1.1 平台映射表（必读）

**必须用 Read 工具读取** `vdi/KB/product/platform-index.md` 的「终端类型表」「资源类型表」「服务端平台表」（含 platform_key 与触发条件列），按 context 字段查 platform_key / platform_name / 架构文件 / 仓库地址 / 相对目录。**禁止凭记忆填写**——表会随版本演进，必须以文件内容为准。

**只读 platform-index.md，不要直接读完整的 platform-architecture.md**（后者含详细业务流/功能点，按需在验证根因时再深入查阅对应章节）。

### 1.2 最小回退映射（仅当 Read 失败时用于解错；命中后仍应回头读 platform-index.md 确认）

终端 → `(platform_key, 架构文件)`，架构文件前缀 `client-`：
windows客户端 / linux客户端 / mac客户端 / iphone客户端 / aphone客户端 / sdxc客户端 / android4瘦终端 / android8瘦终端 / debian瘦终端 同名对应（如 windows客户端→(client-windows, client-platform-windows.md)）；
TCI胖终端 → (client-tci, client-platform-tci.md)；
PC一体化客户端 → (client-pc-integrated, client-platform-pc-integrated.md)。

资源 → `(platform_key, 架构文件)`，架构文件前缀 `agent-`：
sbc2远程应用 → (agent-sdx, agent-platform-sdx.md) — 含 sbcagent 子模块和 `rapp\` 日志目录；
pc工作站 → (agent-pc, agent-platform-pc.md) — 含 xagent/xsso/xassist 等独占模块；
linux虚拟机 → (agent-linux, agent-platform-linux.md)；
windows虚拟机 → (agent-windows, agent-platform-windows.md)；
sbc1远程应用 → (agent-rapp, agent-platform-rapp.md)；
Windows10远程应用 → (agent-windows10-sbc, agent-platform-windows10-sbc.md)；
HCI虚拟机 → (agent-hcivm, agent-platform-hcivm.md)。

服务端 → `(platform_key, 架构文件)`，架构文件前缀 `server-`：
vdc → (server-vdc, server-platform-vdc.md)；
qemu → (server-qemu, server-platform-qemu.md)；
aspace → (server-aspace, server-platform-aspace.md) — 仓库 `VDI/UDM/udm-linux-server.git`；
IOM → (server-iom, server-platform-iom.md) — 仓库 `VDI/IOM/iom-platform.git`。

### 1.3 关键约束（红线，调用方必须原样保留执行）

- sbc2 和 pc工作站 虽共用 xdesk.git 仓库，但模块/功能/数据流/日志路径分流不同（sbc2 有 sbcagent 子模块和 `rapp\` 日志目录，pc工作站 有 xagent/xsso/xassist 等独占模块）。**必须读对应架构文件**确定模块列表，**禁止用 platform_key 推断模块**。
- 代码追踪型额外注意：sbc2 / pc工作站 的 cbm 工程名同为 `VDI<版本>-sdx`（源码根 `<版本>/sdx`），注意与独立的 `VDI<版本>-xdesk` 工程区分。

## 二、调度策略

- 涉及 **1 个平台**：继续原有串行流程，不走并发
- 涉及 **2 个及以上平台**：进入**多平台并发模式**（见下）

## 三、多平台并发模式

### 3.1 子 agent 类型

| 调用方 | 子 agent 类型 | 额外参数 |
|---|---|---|
| 日志分析型 | `vdi-troubleshoot:platform-log-analyzer` | 无 |
| 代码追踪型 | `vdi-troubleshoot:platform-code-analyzer` | `vdi_version`、`shared_modules`、`cbm_projects`、`module_repo_map`、`project_scope`、`skill_hint`（取值规则见调用方 agent 的「本 agent 特有参数」） |

### 3.2 共性启动参数（每个子 agent 一份）

```
platform_key: <从映射表获取>
platform_name: <从映射表获取>
architecture_file: vdi/KB/product/<架构文件>
log_paths: <从 context 读取该平台的日志路径列表>
code_info: <该平台的代码/仓库信息，如 context 中有>
hypotheses: <从 Oracle 预诊断或 context 的假设列表中提取与该平台相关的假设>
troubleshoot_mode: <与主 agent 一致>
fault_time: <从 context 读取>
```

### 3.3 并发启动

所有子 agent 在**同一条消息**中使用 Agent 工具并行启动，设置 `run_in_background: true`。示例（按 context 中实际启用的平台选择，4-6 个平台）：

```
Agent(subagent_type="vdi-troubleshoot:platform-log-analyzer", name="client-windows-log-analyzer", run_in_background=true, prompt="...")
Agent(subagent_type="vdi-troubleshoot:platform-log-analyzer", name="agent-windows-log-analyzer", run_in_background=true, prompt="...")
Agent(subagent_type="vdi-troubleshoot:platform-log-analyzer", name="server-vdc-log-analyzer", run_in_background=true, prompt="...")
Agent(subagent_type="vdi-troubleshoot:platform-log-analyzer", name="server-qemu-log-analyzer", run_in_background=true, prompt="...")
Agent(subagent_type="vdi-troubleshoot:platform-log-analyzer", name="server-aspace-log-analyzer", run_in_background=true, prompt="...")   # context 含 aspace 时
Agent(subagent_type="vdi-troubleshoot:platform-log-analyzer", name="server-iom-log-analyzer", run_in_background=true, prompt="...")        # context 含 IOM 时
```

代码追踪型把 `platform-log-analyzer` 换成 `platform-code-analyzer`、`*-log-analyzer` 换成 `*-code-analyzer`，同样并行启动。

### 3.4 等待与汇总

所有子 agent 完成后，收集结果合并为统一的假设验证记录与发现列表，然后**跳过原第二步和第三步，直接进入第四步**（5-Why 根因分析 / 输出分析报告）。

### 3.5 子 agent 执行次数与累计耗时写入（强制）

所有子 agent 完成后，向 start.md 的 timing 文件 `$TIMING_FILE`（环境变量由主会话传入；**若未设置则跳过**）追加一行聚合行，记录本实例并发启动的子 agent 类型 + 调用次数 + 累计耗时（各子 agent 完成时间 − 启动时间，求和）。格式：

```bash
# 日志分析型：假设本实例启动 4 个 platform-log-analyzer，累计耗时 78s
echo "| 5a.日志分析(子) | platform-log-analyzer | - | - | 78 | 4 | - | - | success |" >> "$TIMING_FILE"
# 代码追踪型：假设本实例启动 2 个 platform-code-analyzer，累计耗时 120s
echo "| 5b.代码追踪(子) | platform-code-analyzer | - | - | 120 | 2 | - | - | success |" >> "$TIMING_FILE"
```

字段对齐顶层行：阶段列加 `(子)` 后缀以区分；开始/结束时间戳列填 `-`（子 agent 各自有时间，此处仅聚合）；耗时列为累计秒数；执行次数列为本次并发启动的子 agent 数；状态列填 success / partial / failed。

若同一实例还启动了**另一类**子 agent，按子 agent 类型再追加一行（同格式）。同一顶层 agent 在不同 context 下可能启动不同数量的子 agent——每次启动都按本规则写入聚合行，主会话汇总时按子 agent 类型再次聚合。

### 3.6 子 agent 结果合并规则

- **信封合并**：各子 agent 返回带 `vdi-agent-envelope/1` 信封（schema 唯一定义见 `agent-envelope.md`）——把各子 agent 的 `assumptions` 并入顶层信封（`id` 重编号、保留平台来源标注、`verdict` 原样带上），`terms` 去重合并；任一子 agent `status=degraded` 或 `error` 时，顶层 `status` 不得高于该子 agent
- 将各平台的发现汇总为完整证据列表（日志分析型 = 日志证据；代码追踪型 = 按业务调用顺序串联的链路逐跳分析）
- 将各平台的假设验证结果合并为统一的假设验证记录
- 跨模块调用追踪：合并不同平台的模块间调用关系（代码追踪型）
- 保留每个发现的平台来源标注
- 未验证项统一汇总

## 四、跨平台冲突解决策略（必须执行）

当多个平台子 agent 的结论出现冲突时（如 client 平台判定为"客户端 bug"，server 平台判定为"服务端 bug"），按以下规则仲裁，并在最终报告中显式记录仲裁结论：

1. **证据优先级**：直接命中故障时间窗口的、含错误堆栈的、有进程 PID 变化的日志证据 > 间接推断的证据。
2. **平台责任链**：服务端平台（VDC/QEMU/aspace/IOM/agent-linux/agent-windows）的结论优先于客户端平台（client-*），除非客户端平台有直接错误堆栈证据。
3. **稀缺性原则**：触发该故障需要罕见条件的假设优先于常见条件的假设（罕见 = 更可能是真因）。
4. **跨平台因果链**：若能形成 A 平台异常 → B 平台异常的因果链，以因果链上游平台为根因平台。
5. **未达共识时的处理**：仍存在分歧时，主分析者在第四步（5-Why）必须显式列出各平台结论与冲突点，并将可靠度评估降为 ≤ 60%，标记"需 critical-reviewer 仲裁"，**不可静默忽略冲突**。

仲裁结论写入返回结果的"多平台分析结果"段落，并标注 `[仲裁结论]` 前缀。