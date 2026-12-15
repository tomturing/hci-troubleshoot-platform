---
name: vdi-agent-update-analyzer
description: >
  深信服 VDI「agent-update」业务专项排障分析器。

  **虚拟机侧业务，与终端无关**。Windows 虚拟机：VDC agentd 下发升级通知 → 虚拟机 VDAgent 下载升级包（状态 0→1/2）→ 置 VDS_DESKTOP_INSTALL_UPDATES → 拉起一次性服务 VDAgentUpdate.exe 从注册表读包路径并安装（→3 失败）→ 安装后重建服务并自禁用；Linux 虚拟机：spice-vdagent 经 vdagentd-vdictrl 收通知 → 下载 → **update_tray 托盘让用户确认** → 安装 → 重启提示（无 VDAgentUpdate.exe、无注册表），日志在虚拟机内 usr/local/sangfor/vdi/log/system.log。

  **典型症状**：虚拟机内 agent 版本一直升不上去；agent 升级卡住不动；VDC 显示虚拟机一直处于 agent 升级中；VDC 显示 agent 升级失败；升级完成后 agent 版本号没变。
  **排查链路**（5 段，逐段比对锚点、定位最后正常节点）：升级通知下发 → 下载升级包 → 拉起安装服务 → 执行安装 → 服务重建与自禁用。
  **可定位的根因范围**（10 条候选，示例）：VDC 未下发升级通知；AGENT_UPDATE_DOWNLOADERROR；卡在 AGENT_UPDATE_DOWNLOADING；VDS_DESKTOP_INSTALL_UPDATES 未置位。
  **首要易误判**：把 2（下载失败）与 3（安装失败）当同一种故障。
  用于：现象命中上述症状时，按业务链路逐段比对平台侧日志锚点，定位最后一个确认正常的
  节点，按本 SKILL 的日志锚点逐条核对 10 条候选根因，结论须附
  日志原文或 KBS 案例号。

  业务面：虚拟机侧（升级对象是虚拟机内 agent，与终端无关）。以日志与 KBS 历史案例为依据，无依据的现象只列为待验证假设。
---

# vdi-agent-update-analyzer

> **使用方式：DSH 分析指引**。本 SKILL 由 DSH 在诊断过程中按需读取，不执行 Python 分析脚本。
> 分析对象、日志路径和故障时窗来自当前工单绑定材料与对话上下文；信息不足时在报告中标注缺失项并给出需补采集的日志。

## 1. 适用 / 不适用


**适用**：

- 虚拟机内 agent 版本一直升不上去
- agent 升级卡住不动
- VDC 显示虚拟机一直处于 agent 升级中
- VDC 显示 agent 升级失败
- 升级完成后 agent 版本号没变
- agent 升级后虚拟机连不上 VDC
- 升级包下载失败

**不适用**：

- 现象属于其它业务链：回业务流总册 §0 索引重新定位 SKILL。
- 本业务是 **虚拟机侧业务**：**升级对象是虚拟机内的 agent**，**与终端没有关系**（终端只是显示入口，不参与升级、不产生任何升级日志）。**在终端日志里找 agent 升级必然找不到**——证据在**虚拟机内**与 **VDC 状态**。按虚拟机操作系统分两支：**Windows 虚拟机**（`VDAgent` + `VDAgentUpdate.exe` + 注册表，日志在宿主侧 `vmtools/Sfp2v/Log/`）与 **Linux 虚拟机**（`spice-vdagentd` 衍生，无 `VDAgentUpdate.exe`、无注册表，日志在虚拟机内 `usr/local/sangfor/vdi/log/`）。

支持端：虚拟机侧（升级对象是虚拟机内 agent，与终端无关）。

## 2. 业务链路

```
1) VDC agentd 下发升级通知
2) 虚拟机 VDAgent 收到通知（OnDownloadAgentUpdate）并置 AGENT_UPDATE_DOWNLOADING(0)
3) 下载升级包 → 成功置 AGENT_UPDATE_DOWNLOADCOMPLETE(1) / 失败置 AGENT_UPDATE_DOWNLOADERROR(2)
4) 置 VDS_DESKTOP_INSTALL_UPDATES，拉起一次性服务 VDAgentUpdate.exe
5) InstallAgentUpdate 从注册表 REG_KEY_VDSERVER_FILEPATHW 读包路径并执行安装
6) 安装失败置 AGENT_UPDATE_INSTALLERROR(3)；成功则重建服务
7) VDAgentUpdate 自禁用（一次性设计）
```

**定位法**：沿链路自上而下，找到**最后一个在日志中有成功证据的节点**，其下一个
节点所在平台即为首要排查对象。跨平台的链路，断点通常落在日志“最后一次出现”的
那个节点之后。

## 3. 工作流（自动执行，顺序不可跳）

1. **读总览**：`references/agent-update-knowledge.md`（链路 + 平台组件差异对照 + 常见误判）。
   总览中的「链路定位法」是后续定位最后正常节点的依据，本步仍为必读。
2. **按候选清单核对证据**：按本 SKILL 的链路、§7 候选根因和对应 cause-catalog 的日志锚点，在当前工单日志中定向检索并回读原文，逐条记录“有支持证据 / 被反证排除 / 证据不足”。DSH 不执行 Python 分析脚本，不以脚本输出作为结论。
3. **校验历史案例（无代码时）**：用 `kbs-consult` / KBS REST 检索本业务历史案例
   （Pattern 层，按 issue 编号）。**未提供源码时，只允许基于日志与 KBS 案例下结论，
   不得凭想象推断代码行为。**
   命中高相似案例（oracle §3.8 五维评估 ≥70%）时，把案例根因映射到 §7 候选
   根因编号，第 2 步已按候选清单核对证据，把该编号候选作为优先核对对象；证据不足时补日志后再确认，并把案例的解决
   方案作为推荐操作主线——验证不通过仍以日志证据为准（§3.9 优先级）。
4. **按需读候选根因**：`references/agent-update-cause-catalog.md` **不预读全文**——按第 2 步的候选核对结果节选：
   有支持证据的候选读其 `### <编号>` 小节（操作流程表是推荐操作
   主线的来源）；证据不足的候选读其小节核对日志锚点与所需日志（补采集
   的依据）；未命中但日志有可疑迹象的候选，读小节复核锚点
   后再决定是否排除。
5. **按需读平台组件文档**：`references/vdc-console.md` **不预读**——仅当证据不足项需按「排障
   步骤」补采集、或第 7 步要定位日志路径（取 §二「相关进程」表的
   代码目录与日志文件）时读；该文档含平台组件实现、进程/日志、关键日志、错误日志、历史案例、排障步骤。
6. **按需读服务端**：若链路涉及 VDC/云主机，读 §5 表中对应 `server-*.md`，核对 VDC
   侧配置与该业务 servlet 的行为。
   仅当候选涉及服务端侧（VDC/云主机）时读；候选
   全部落在端侧时跳过本步。
7. **定位日志路径**：用 `vdi-Log-Reading` 和当前工单盘点结果（`support_bundle_map` / `support_search`）确定本业务所需日志的真实文件路径，再据此读取日志。
8. **补采集**：证据不足或日志缺失的候选按缺失日志类型列为待补项；补到后重新核对，未补到不得当“已排除”。
9. **未命中托底**：全部候选均无支持证据时，逐条列出被反证排除的候选、证据不足的候选、缺失日志类型、待确认项，并给出下一步需要用户执行的操作；不得在这时臆断某个候选为真。
10. **出结论**（见 §6 严谨性要求）。
## 4. 业务面与知识文档

| 业务面 | 知识文档 |
|---|---|
| Windows 虚拟机 | `references/agent-update-windows.md` |
| Linux 虚拟机 | `references/agent-update-linux.md` |

**本业务是虚拟机侧业务，与终端品牌/形态无关**：终端只是显示入口，**不参与升级、不产生升级日志**。证据在**虚拟机内**与 **VDC 状态**；两种虚拟机操作系统的机制完全不同，**必须按虚拟机 OS 选分册**（Windows 虚拟机不等于 Linux 虚拟机）。


## 5. 服务端知识文档

| 服务 | 文档 |
|---|---|
| VDC 升级下发与状态反映（agentd / vmmgrd） | `references/server-agent-update-vdc.md` |

## 6. 严谨性要求（强制）

- **任何结论必须有依据**：可回读的日志原文（含来源路径与行号）或 KBS 案例号，二者
  至少其一。无依据的现象只能列为“待验证假设”。
- **日志缺失 ≠ 排除**：缺失或未命中时只能说明“无法判断”。
- **端不支持 ≠ 故障**：说明该端不实现此业务，应换端或换业务核对。
- **定位到根因**：必须给出解决方案（含验证方法）。
- **未定位到根因**：给出基于现有日志与模型能力的排障思路（下一步采集什么、如何
  缩小范围），不得编造根因。
- **不做交互提问**：缺少的信息写进报告“缺失项”，由报告统一呈现。

## 7. 候选根因清单（与 candidate cause-catalog 一一对应）

| ID | 阶段 | 候选根因 | 依赖日志 |
|---|---|---|---|
| 01 | 阶段一：升级通知下发 | VDC 未下发升级通知（状态不进 DOWNLOADING） | vdc_log, rcserver_log |
| 02 | 阶段二：下载升级包 | `AGENT_UPDATE_DOWNLOADERROR(2)`——升级包下载失败 | rcserver_log |
| 03 | 阶段二：下载升级包 | 卡在 `AGENT_UPDATE_DOWNLOADING(0)` 不推进 | rcserver_log |
| 04 | 阶段三：拉起安装服务 | `VDS_DESKTOP_INSTALL_UPDATES` 未置位，`VDAgentUpdate` 未被拉起 | rcserver_log |
| 05 | 阶段四：执行安装 | `AGENT_UPDATE_INSTALLERROR(3)`——安装失败 | rcserver_log |
| 06 | 阶段四：执行安装 | 注册表包路径指向的文件不存在/被删（INSTALL 阶段装不上） | rcserver_log |
| 07 | 阶段四：执行安装 | 升级文件被占用无法替换 | rcserver_log |
| 08 | 日志取证 | 升级日志是 UTF-16LE，grep 直接读得到「二进制文件」或空结果 | rcserver_log |
| 09 | 阶段五：服务重建与自禁用 | 在服务列表里找 `VDAgentUpdate.exe` 判为没升级 | rcserver_log, vdc_log |
| 10 | 误判与相邻业务 | VDC 显示 `VM_AGENT_UPDATE_FAIL(19)`（虚拟机内部状态，且不自愈） | vdc_log, rcserver_log |


## 8. 参考

- 业务流总册 vdi-kbs-business-flows.md §6.6（链路 + 虚拟机进程 + 失败断点）
- winAgent 分册 vdi-kbs-business-flows-winAgent.md §3.4（**四状态码** + 注册表路径 + UTF-16LE 日志）
- VDC 分册 vdi-kbs-business-flows-vdc.md §3.2（`VM_AGENT_UPDATE(16)` / `VM_AGENT_UPDATE_FAIL(19)` 运行时状态）
- `references/agent-platform-linux.md`（**Linux 虚拟机 Agent 知识库**：模块与源码路径 `<rcserver代码路径>/spice-vdagent-0.17.0`、升级依赖 `vdagentd-vdictrl` + `update_tray` + `vdprogressbar`、四态「下载中/准备升级/升级失败/重启提示」、日志目录 `usr/local/sangfor/vdi/log/`、日志格式）
- `vdi-log-analyzer/references/logs-agent-linux.md`（Linux 虚拟机日志流与链路 14 升级中断）

## 9. 转交出口（本业务查不出来时去哪）

本业务未声明转交出口。**若已按上方阶段走完仍无证据**，回到 `vdi/KB/routing/problem-skill-map.md` 按现象重新路由，**不要在本业务内凭直觉改配**。

## 10. 输出要求

不执行 Python 分析脚本。逐条给出候选结论和依据：

- **有支持证据**：写出当前工单内日志相对路径、原文行与对应候选编号。
- **被反证排除**：写出反证原文及排除理由。
- **证据不足**：写明缺失日志类型和最少补采项，不得称为“已排除”。
- 全部候选均无支持证据时，逐条列出已排除项、证据不足项、缺失日志与下一步需用户执行的操作；不得臆断某候选为真。
