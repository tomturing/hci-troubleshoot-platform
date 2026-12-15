---
name: vdi-agent-setip-analyzer
description: >
  深信服 VDI「agent-setip」业务专项排障分析器。

  路径①：VDC vmmgrd 下发静态 IP/掩码/网关/DNS/计算机名 → qemu::VMP 写入虚拟机元数据 → qemu 随启动暴露 → 虚拟机代理（windows SfSysPrep / linux VMToolsAgentAPI）开机早期经 CPUID-Hypercall 读取并设置；路径②：VDC 发 VD_AGENT_GUEST_ADDRESS 请求 → VDC 宿主 vdagent 采集 IPv4/MAC 并应答。**虚拟机侧业务，与终端无关**。

  **典型症状**：虚拟机开机后 IP 不是配置的静态 IP；虚拟机计算机名不对；VDC 资源列表里虚拟机 IP 显示为空或旧值；虚拟机改 IP 后 VDC 仍显示旧 IP；静态 IP 配置下发了但未生效。
  **排查链路**（5 段，逐段比对锚点、定位最后正常节点）：路径分流 → 路径① 配置下发（VDC→VMP） → 路径① 虚拟机生效（SfSysPrep / VMToolsAgentAPI） → 路径② 请求-应答（VD_AGENT_GUEST_ADDRESS） → 结果核验。
  **可定位的根因范围**（10 条候选，示例）：把静态 IP 下发与 IP 同步上报当成同一条链路；虚拟机代理读不到 hypervisor 元数据；静态 IP 策略状态为未设置；找不到匹配的网卡。
  **首要易误判**：把「静态 IP 下发」和「IP 同步上报」当同一件事。
  用于：现象命中上述症状时，按业务链路逐段比对平台侧日志锚点，定位最后一个确认正常的
  节点，按本 SKILL 的日志锚点逐条核对 10 条候选根因，结论须附
  日志原文或 KBS 案例号。

  业务面：**本业务只与 VDC 和 qemu 交互，跟终端无关**。证据分布在三处：**VDC `vmmgrd`**（下发配置、发起 `VD_AGENT_GUEST_ADDRESS`、回显 IP/MAC）、**qemu/VMP**（写虚拟机元数据并随启动暴露）、**虚拟机内代理**（windows `SfSysPrep` 内核驱动 / linux `VMToolsAgentAPI`，负责把配置落到网卡与主机名）。**终端不参与，终端日志里没有任何 IP 下发/同步记录**。。以日志与 KBS 历史案例为依据，无依据的现象只列为待验证假设。
---

# vdi-agent-setip-analyzer

> **使用方式：DSH 分析指引**。本 SKILL 由 DSH 在诊断过程中按需读取，不执行 Python 分析脚本。
> 分析对象、日志路径和故障时窗来自当前工单绑定材料与对话上下文；信息不足时在报告中标注缺失项并给出需补采集的日志。

## 1. 适用 / 不适用


**适用**：

- 虚拟机开机后 IP 不是配置的静态 IP
- 虚拟机计算机名不对
- VDC 资源列表里虚拟机 IP 显示为空或旧值
- 虚拟机改 IP 后 VDC 仍显示旧 IP
- 静态 IP 配置下发了但未生效
- 虚拟机拿到的 IP 与配置不一致
- 同一台虚拟机 IP 每次开机都变
- linux 虚拟机设置静态 IP 不生效

**不适用**：

- 现象属于其它业务链：回业务流总册 §0 索引重新定位 SKILL。
- 本题是**虚拟机侧（资源侧）业务，只与 VDC 和 qemu 交互，跟终端无关**。`windows` / `linux` 在这里指**虚拟机的操作系统类型**（windows 虚拟机走 `SfSysPrep`，linux 虚拟机走 `VMToolsAgentAPI`），不是瘦终端。**IP 下发/生效在虚拟机内代理，IP 同步上报在 VDC/宿主与虚拟机 `vdagent` 之间**；**在终端日志里找 IP 同步必然找不到**。

支持端：**本业务只与 VDC 和 qemu 交互，跟终端无关**。证据分布在三处：**VDC `vmmgrd`**（下发配置、发起 `VD_AGENT_GUEST_ADDRESS`、回显 IP/MAC）、**qemu/VMP**（写虚拟机元数据并随启动暴露）、**虚拟机内代理**（windows `SfSysPrep` 内核驱动 / linux `VMToolsAgentAPI`，负责把配置落到网卡与主机名）。**终端不参与，终端日志里没有任何 IP 下发/同步记录**。。

## 2. 业务链路

```
1) 路径①：VDC vmmgrd 把虚拟机 IP 配置（静态 IP/掩码/网关/DNS/计算机名）下发
2) 路径①：qemu::VMP 接收并写入该虚拟机的元数据（metadata）
3) 路径①：qemu 把该配置随虚拟机启动暴露给虚拟机
4) 路径①：虚拟机代理（windows SfSysPrep 内核驱动 / linux VMToolsAgentAPI）开机早期经 CPUID-Hypercall 读取配置
5) 路径①：代理把 IP 配置设置给虚拟机操作系统（网卡地址、主机名）
6) 路径②：VDC 发起 VD_AGENT_GUEST_ADDRESS 请求 → 宿主 vdagent 采集 IPv4/MAC 并应答
```

**定位法**：沿链路自上而下，找到**最后一个在日志中有成功证据的节点**，其下一个
节点所在平台即为首要排查对象。跨平台的链路，断点通常落在日志“最后一次出现”的
那个节点之后。

## 3. 工作流（自动执行，顺序不可跳）

1. **读总览**：`references/agent-setip-knowledge.md`（链路 + 平台组件差异对照 + 常见误判）。
   总览中的「链路定位法」是后续定位最后正常节点的依据，本步仍为必读。
2. **按候选清单核对证据**：按本 SKILL 的链路、§7 候选根因和对应 cause-catalog 的日志锚点，在当前工单日志中定向检索并回读原文，逐条记录“有支持证据 / 被反证排除 / 证据不足”。DSH 不执行 Python 分析脚本，不以脚本输出作为结论。
3. **校验历史案例（无代码时）**：用 `kbs-consult` / KBS REST 检索本业务历史案例
   （Pattern 层，按 issue 编号）。**未提供源码时，只允许基于日志与 KBS 案例下结论，
   不得凭想象推断代码行为。**
   命中高相似案例（oracle §3.8 五维评估 ≥70%）时，把案例根因映射到 §7 候选
   根因编号，第 2 步已按候选清单核对证据，把该编号候选作为优先核对对象；证据不足时补日志后再确认，并把案例的解决
   方案作为推荐操作主线——验证不通过仍以日志证据为准（§3.9 优先级）。
4. **按需读候选根因**：`references/agent-setip-cause-catalog.md` **不预读全文**——按第 2 步的候选核对结果节选：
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
| Windows 虚拟机 | `references/agent-setip-windows.md` |
| Linux 虚拟机 | `references/agent-setip-linux.md` |

**本业务是虚拟机侧（资源侧）业务，只与 VDC 和 qemu 交互，跟终端无关**：`windows` / `linux` 指**虚拟机操作系统类型**（windows 虚拟机走 `SfSysPrep`，linux 虚拟机走 `VMToolsAgentAPI`），不是瘦终端。路径①证据在虚拟机内代理（`[SfSys]` 内核 DbgPrint / `VMToolsAgentAPI/app.log`），路径②证据在 VDC/宿主 `vdagent` 与 VDC 资源列表；**终端不参与，终端日志里没有任何 IP 下发/同步记录**。


## 5. 服务端知识文档

| 服务 | 文档 |
|---|---|
| VDC 配置下发与状态回显（vmmgrd） | `references/server-agent-setip-vdc.md` |
| VMP / qemu 元数据承载（路径①） | `references/server-agent-setip-qemu.md` |
| 虚拟机内代理（路径①生效） | `references/agent-agent-setip-vmagent.md` |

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
| 01 | 路径分流 | 把静态 IP 下发与 IP 同步上报当成同一条链路（或跑到终端去查） | kernel_log, vdc_log, rcserver_log |
| 02 | 路径①：虚拟机生效（代理） | 虚拟机代理读不到 hypervisor 元数据（windows SfSysPrep 的 CPUID json 解析失败） | kernel_log |
| 03 | 路径①：虚拟机生效（代理） | 静态 IP 策略状态为未设置（ip state 为 UNKOWN/NOT_SET），代理主动跳过设 IP | kernel_log |
| 04 | 路径①：虚拟机生效（代理） | 找不到匹配的网卡（非 FastIO/e1000/RTL8139），静态 IP 无法落盘 | kernel_log |
| 05 | 路径①：虚拟机生效（代理） | 静态 IP 写注册表失败（DNS/IP/掩码/网关任一 set reg 失败） | kernel_log |
| 06 | 路径①：虚拟机生效（代理） | 计算机名设置失败（ReadComputerName / SfSetComputerName 失败） | kernel_log |
| 07 | 路径①：日志可见性 | 在用户态/终端日志里找代理记录（windows SfSysPrep 是内核驱动，只走 DbgPrint；linux 看 VMToolsAgentAPI/app.log） | kernel_log, rcserver_log |
| 08 | 路径①：虚拟机生效（linux） | linux 虚拟机设置了静态 IP 不生效（VMToolsAgentAPI/app.log「设置ip」失败或未执行） | rcserver_log |
| 09 | 路径②：请求-应答 | 宿主 vdagent 采集 IPv4/MAC 失败（GetAdaptersInfo 失败或参数越界） | rcserver_log |
| 10 | 误判与相邻业务 | 把 handle_client_ip_address 当「设置 IP」，或以为支持 IPv6，或跑到终端去查 | rcserver_log, kernel_log |


## 8. 参考

- 业务流总册 vdi-kbs-business-flows.md §6.5（两条落地路径表 + guest 侧处理入口 + SfSysPrep 纠错说明）
- winAgent 分册 vdi-kbs-business-flows-winAgent.md §3.3（`VD_AGENT_GUEST_ADDRESS` 请求-应答 + 日志可见性）
- 业务流总册 §6.5「纠正前版判断」（`SfSysPrep` 是内核驱动，不是死代码）
- agent-platform-hcivm.md（`VMToolsAgentAPI/app.log` 的「设置ip」调用，linux 虚拟机侧）
- agent-platform-windows.md（windows 虚拟机 `SfSysPrep` 与 `vdagent` 可见性）

## 9. 转交出口（本业务查不出来时去哪）

本业务未声明转交出口。**若已按上方阶段走完仍无证据**，回到 `vdi/KB/routing/problem-skill-map.md` 按现象重新路由，**不要在本业务内凭直觉改配**。

## 10. 输出要求

不执行 Python 分析脚本。逐条给出候选结论和依据：

- **有支持证据**：写出当前工单内日志相对路径、原文行与对应候选编号。
- **被反证排除**：写出反证原文及排除理由。
- **证据不足**：写明缺失日志类型和最少补采项，不得称为“已排除”。
- 全部候选均无支持证据时，逐条列出已排除项、证据不足项、缺失日志与下一步需用户执行的操作；不得臆断某候选为真。
