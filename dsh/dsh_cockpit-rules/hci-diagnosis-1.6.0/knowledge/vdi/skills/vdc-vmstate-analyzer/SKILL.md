---
name: vdc-vmstate-analyzer
description: >
  深信服 VDI「vdc-vmstate」业务专项排障分析器。

  **单入口覆盖 VDI 两个版本分支（边界 5.6.0），按 VDI 版本选择对应候选集：**
  >= 5.6.0 对接 HCI（vmmgrd/cloudmgrd，2min 同步、连续 3 次失败置 VM_OFFLINE）；
  < 5.6.0 对接 VMP（vdictrl/vmapid，30min 同步、一次缺失即 VM_LOST），两者组件/周期/锚点完全不同。
  分发：`--vdi-version` 优先，其次上下文「VDI版本」字段，缺省按 >= 5.6.0。
  版本判定（以版本文件为准，日志仅兜底）：`cat /sf/etc/appversion | head -1` 为 `VDI5.6.x` 及以上 → HCI 分支；
  `VDI5.5.6` 及以下 → VMP 分支。读不到时，日志出现 `vmmgrd`/`cloudmgrd`/`sync-status-job`/`SyncFailedTimes` → HCI 分支；
  出现 `vdictrl`/`getvmlist`/`VTP_SYNC_VM_CYCLE`/`DealVmInfo` → VMP 分支。
  
  vmmgrd 定时 cron（默认 2min）或控制台请求触发 SyncStatus → 取锁 preventConcurrency → cloudmgrd 向 HCI/VTP 查询 → 成功则解析写库并清零 SyncFailedTimes，失败则累加且连续 3 次置 VM_OFFLINE → 丢失虚拟机汇总告警 VDC-60004003。

  **典型症状**：虚拟机状态更新不及时；虚拟机显示已关机但实际在跑；虚拟机显示离线但实际正常；虚拟机偶尔闪一下离线又恢复；虚拟机显示已创建但开不了机。
  **排查链路**（5 段，逐段比对锚点、定位最后正常节点）：触发与拉模型 → 锁与并发 → cloudmgrd 查询与失败计数 → 两套状态枚举 → 丢失与动作路径。
  **可定位的根因范围**（示例）：把「状态更新慢」当故障；把「点同步没反应」当失败；看到 is running 就判同步卡死；把偶发失败当掉线。
  **首要易误判**：把「状态更新慢」当故障。
  用于：现象命中上述症状时，按业务链路逐段比对平台侧日志锚点，定位最后一个确认正常的
  节点，按本 SKILL 的日志锚点逐条核对 10 条候选根因，结论须附
  日志原文或 KBS 案例号。

  业务面：VDC 平台侧（与终端品牌/形态无关）。以日志与 KBS 历史案例为依据，无依据的现象只列为待验证假设。
---

# vdc-vmstate-analyzer

> **使用方式：DSH 分析指引**。本 SKILL 由 DSH 在诊断过程中按需读取，不执行 Python 分析脚本。
> 分析对象、日志路径和故障时窗来自当前工单绑定材料与对话上下文；信息不足时在报告中标注缺失项并给出需补采集的日志。

## 1. 适用 / 不适用


**适用**：

- 虚拟机状态更新不及时
- 虚拟机显示已关机但实际在跑
- 虚拟机显示离线但实际正常
- 虚拟机偶尔闪一下离线又恢复
- 虚拟机显示已创建但开不了机
- 控制台出现虚拟机丢失告警
- 点了同步状态没反应
- 开机了但状态还是已就绪

**不适用**：

- 现象属于其它业务链：回业务流总册 §0 索引重新定位 SKILL。
- **本业务是 VDC 平台侧业务**：状态由 `vmmgrd` 从 HCI/VTP 拉取并写库，**终端既不上报状态也不参与同步**。终端只承载浏览器，可查看控制台状态页；**客户端界面上显示的状态也只是 VDC 库的副本**。**「状态不准」的取证全在 VDC**（`vmmgrd` 日志 + 库 `runtime_state`）。

> **本 SKILL 单入口覆盖两个版本分支（边界 VDI 5.6.0），按版本选择对应候选集**：
> - **>= 5.6.0**：对接 **HCI**（`vmmgrd` + `cloudmgrd`），候选集 `CAUSES_GE560`，文档 `references/vdc-vmstate-cause-catalog.md`；
> - **< 5.6.0**：对接 **VMP**（`vdictrl` + `vmapid`），周期 30 分钟、**无失败计数器**（缺失即 `VM_LOST`），候选集 `CAUSES_LT560`，文档 `references/vdc-vmstate-less-560-cause-catalog.md`。
>
> **分发方式**：先核对 VDI 版本；版本未知时从 `/sf/etc/appversion` 或当前材料确认；仍无法确认时明确记录版本未知，再按适用分支核对。
>
> **版本如何判定（以 `/sf/etc/appversion` 为准，日志锚点仅兜底）**：
> 1. 权威依据：`cat /sf/etc/appversion | head -1`（`/app/appversion` 是它的软链）。第一行形如 `VDI5.5.6`；`vdi` 行形如 `vdi VDI5.5.6.511 Build20230331`。**版本号 >= 5.6.0 → HCI 分支；< 5.6.0 → VMP 分支。**
> 2. 兜底：版本文件读不到时，看日志——`vmmgrd`/`cloudmgrd`/`sync-status-job`/`SyncFailedTimes` → HCI 分支；`vdictrl`/`getvmlist`/`VTP_SYNC_VM_CYCLE`/`DealVmInfo` → VMP 分支。
> 3. 都拿不到 → 版本未知：写进报告缺失项，补采 `/sf/etc/appversion` 后再判，**不得按日志猜**。
>
> 旁证（不作为判定依据，仅交叉校验）：>= 5.6.0 的 VDC 上 `ps -ef | grep -E 'vmmgrd|cloudmgrd'` 有进程；< 5.6.0 只有 `/sf/sbin/vdictrl`。

支持端：VDC 平台侧（与终端品牌/形态无关）。

## 2. 业务链路

```
1) vmmgrd cron sync-status-job（默认 2min）或控制台 POST /v1/vmmgrd/vm/sync
2) SyncStatus 取锁 vmmgrd.lock.sync.vm.sync.status（锁 1 分钟，抢不到直接返回）
3) cloudmgrd 按 VTP 分组向 HCI/VTP 查询真实状态
4) 成功：parser.Parse 逐台映射写库，并把 SyncFailedTimes 清零
5) 失败：parser.OnSyncFailed 累加 SyncFailedTimes，连续 >= 3 次置 VM_OFFLINE
6) 丢失虚拟机汇总：LogInfo 如下虚拟机丢失 + 告警 VDC-60004003
7) 动作路径：powermgr TransitionState → taskd → HCI/VTP → GetTaskProcess 轮询
```

**定位法**：沿链路自上而下，找到**最后一个在日志中有成功证据的节点**，其下一个
节点所在平台即为首要排查对象。跨平台的链路，断点通常落在日志“最后一次出现”的
那个节点之后。

## 3. 工作流（自动执行，顺序不可跳）

0. **先确认版本门（强制，第一动作）**：本 SKILL 单入口覆盖两版，**边界 VDI 5.6.0**（>= 5.6.0 走 HCI 分支 `vmmgrd`+`cloudmgrd`；< 5.6.0 走 VMP 分支 `vdictrl`+`vmapid`）。

   **第 1 动作——读版本文件（权威依据）**：

```bash
cat /sf/etc/appversion | head -1      # 第一行，形如 VDI5.5.6 / VDI5.6.0
grep -i '^vdi ' /sf/etc/appversion    # 详细行，形如 vdi VDI5.6.0.xxx Build2025xxxx
```

   - 版本 **>= 5.6.0** → 用 **HCI 分支**（`CAUSES_GE560` + 无后缀文档）。
   - 版本 **< 5.6.0** → 用 **VMP 分支**（`CAUSES_LT560` + `references/*-less-560*.md`），不要用 HCI 分支锚点硬套。
   - **先确认版本分支**：从当前材料读取 VDI 版本，再使用对应分支的候选集；
     context 与 `/sf/etc/appversion` 冲突时以版本文件为准，并在报告里标注冲突。

   **第 2 动作——仅在版本文件读不到时兜底**：若日志出现
   `vdictrl`/`getvmlist`/`VTP_SYNC_VM_CYCLE`/`DealVmInfo`（或日志里根本没有
   `vmmgrd`/`cloudmgrd`），说明是 < 5.6.0，用 **VMP 分支**（加 `--vdi-version <版本>`）。

   **版本文件与日志都拿不到 → 判为版本未知**：写进报告「缺失项」，补采 `/sf/etc/appversion`
   后再判，**不得按日志锚点猜测版本**。
1. **读总览**：`references/vdc-vmstate-knowledge.md`（链路 + 平台组件差异对照 + 常见误判）。
   总览中的「链路定位法」是后续定位最后正常节点的依据，本步仍为必读。
2. **按候选清单核对证据**：按本 SKILL 的链路、§7 候选根因和对应 cause-catalog 的日志锚点，在当前工单日志中定向检索并回读原文，逐条记录“有支持证据 / 被反证排除 / 证据不足”。DSH 不执行 Python 分析脚本，不以脚本输出作为结论。
3. **校验历史案例（无代码时）**：用 `kbs-consult` / KBS REST 检索本业务历史案例
   （Pattern 层，按 issue 编号）。**未提供源码时，只允许基于日志与 KBS 案例下结论，
   不得凭想象推断代码行为。**
   命中高相似案例（oracle §3.8 五维评估 ≥70%）时，把案例根因映射到 §7 候选
   根因编号，第 2 步已按候选清单核对证据，把该编号候选作为优先核对对象；证据不足时补日志后再确认，并把案例的解决
   方案作为推荐操作主线——验证不通过仍以日志证据为准（§3.9 优先级）。
4. **按需读候选根因**：`references/vdc-vmstate-cause-catalog.md` **不预读全文**——按第 2 步的候选核对结果节选：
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
| >= 5.6.0（HCI） | `references/vdc-console.md` |
| < 5.6.0（VMP） | `references/vdc-console-less-560.md` |

**本业务是 VDC 平台侧业务，与终端品牌/形态无关**：终端只负责用浏览器打开控制台并发请求，**不做任何业务判定**。排障证据全在 VDC 侧（Web 层、`cloudmgrd`/`vmapid` 等）。

## 5. 服务端知识文档

| 服务 | 文档 |
|---|---|
| （无） | （无） |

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
| 01 | 阶段一：触发与拉模型 | 把「状态更新慢」当故障（拉模型 2 分钟周期） | vdc_log |
| 02 | 阶段一：触发与拉模型 | 把「点同步没反应」当失败（接口立即返回空 resp） | vdc_log |
| 03 | 阶段二：锁与并发 | 看到 `is running` 就判同步卡死（实为锁被持有） | vdc_log |
| 04 | 阶段三：cloudmgrd 查询与失败计数 | 把偶发失败当掉线（需连续 3 次才置 VM_OFFLINE） | vdc_log |
| 05 | 阶段三：cloudmgrd 查询与失败计数 | `VM_OFFLINE` 被直接归因虚拟机（实为 VDC→HCI 查询连续失败） | vdc_log |
| 06 | 阶段四：两套状态枚举 | 把生命周期当运行时（`VMState` vs `VMRuntimeState`） | vdc_log |
| 07 | 阶段四：两套状态枚举 | 把 `VM_READING(10)` 当运行中（实为 agent 待接入） | vdc_log, rcserver_log |
| 08 | 阶段四：两套状态枚举 | 把虚拟机上报状态当 VDC 状态错乱（`VM_AGENT_*` / `VM_UPM_EXCEPTION` / `VM_JOINING_DOMAIN`） | vdc_log, rcserver_log |
| 09 | 阶段五：丢失与动作路径 | 对 `VM_LOST` 的机器点开关机（Action 被 TransitionState 过滤） | vdc_log |
| 10 | 阶段五：丢失与动作路径 | 虚拟机丢失汇总告警（`如下虚拟机丢失` + `VDC-60004003`） | vdc_log |


## 8. 参考

- 业务流总册 vdi-kbs-business-flows.md §7.2（链路 + 关键实现点）
- VDC 分册 vdi-kbs-business-flows-vdc.md §3.2（`Sync` / `SyncManager.SyncStatus` / `OnSyncFailed` / `lostVMRecorder`）
- `internal/service/vm_sync.go` 的 `Sync`（`syncTimeout = 30min`，立即返回空 resp）
- `sync_status.go` 的 `SyncStatus` / `OnSyncFailed` / `lostVMRecorder.Done`
- `vmmgrd_enum.proto` 的 `VMRuntimeState`（0/10/11/12/13/14/15/16/19/21/24/25/52）
- `zion_alarm.go` 的 `AlarmIDVmLost`（`VDC-60004003`）

## 9. 转交出口（本业务查不出来时去哪）

本业务未声明转交出口。**若已按上方阶段走完仍无证据**，回到 `vdi/KB/routing/problem-skill-map.md` 按现象重新路由，**不要在本业务内凭直觉改配**。

## 10. 输出要求

不执行 Python 分析脚本。逐条给出候选结论和依据：

- **有支持证据**：写出当前工单内日志相对路径、原文行与对应候选编号。
- **被反证排除**：写出反证原文及排除理由。
- **证据不足**：写明缺失日志类型和最少补采项，不得称为“已排除”。
- 全部候选均无支持证据时，逐条列出已排除项、证据不足项、缺失日志与下一步需用户执行的操作；不得臆断某候选为真。
