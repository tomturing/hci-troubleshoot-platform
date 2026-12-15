# §7.2 vdc-vmstate — 虚拟机状态同步（< 5.6.0 `vdictrl`）（`vdc`）服务端知识

> **适用 VDI < 5.6.0（代码依据 5.5.6R1 `linuxs`）。>= 5.6.0 用 `vdc-vmstate-analyzer` 的
> `server-vdc-vmstate-vdc.md`（`vmmgrd` + `cloudmgrd`）。**

## 一、服务端在链路中的角色

**状态由 `vdictrl` 主动拉取**：`CTimeThread` 定时器 `VTP_SYNC_VM_CYCLE = 30*60`（**30 分钟**，
硬编码，`timethread.cpp`）触发 `SyncVmFromVtp` → `InnerReqVtp(getvmlist)`，向每个 VTP 请求
全量虚拟机信息；`vtpsocket.cpp` 的 `GetOptType` 把 `getvmlist` 映射为 `opt_get_all_vm_info`。

**解析与落库**：回调 `VmInfoCallback`（`commonvmapi.cpp`）先 `UpdateVtpStateByCbHead` 更新
VTP 在线状态，再对每台 `VM_CREATED` 的机器 `DealVmInfo`：`bsearch` 命中则 `CopyVmInfo` 写
`qdbm`；**未命中则立即 `VMRuntime.State = VM_LOST`**（日志 `Can not find the vm info from call back`）。

**无并发保护、无手动同步接口、无失败计数器**：不存在 `vmmgrd`/`cloudmgrd`、
`POST /v1/vmmgrd/vm/sync`、`syncTimeout`、`preventConcurrency`、`is running`、
`SyncFailedTimes`、`maxSyncFailedTimes`。同步失败只体现为
`Failed to get VM infomation from VMP` 与 VTP 状态被置 `VTP_OFFLINE`。

**丢失汇总**：`VmInfoCallback` 在 `cb_head.flag & (1<<0)` 时，把丢失机名拼成
`如下虚拟机丢失：<名,...>`（`LOG_RC_ID_112`），**最多 5 台**（`MAIL_LOST_VM_RECORD_MAX`），
超出拼 `...,`，并 `SendMailToThread(ALARM_ID_VDICTRL_VM_LOST, ...)` → 告警 **`VDC-60004003`**。

**动作路径**：`CheckDataToSend` 限频（`OptInterval`/`g_optIntervalTimes`）→ `GetOptType` →
VTP → `Callback` → `TransitionState`（**非临时状态 `!(action & VM_STATUE_TMP_FLAG)` 会降到
`VM_LOST`**；电源计划 `TimeplanPowerdown*`/`PowerdownForRcid` 显式跳过 `VM_LOST`）。

**agent 接入**：`CAgentSocket::OnClientOK` 调 `RequestJoinDomain`，失败置 `VM_JOINING_DOMAIN`，
成功置 `VM_RUNNING` 且 `AgentInnerState = QDBM_VM_AGENT_STATE_CONN_OK`；agent 重连前先置
`VM_READING`。

## 二、相关进程

| 进程 | 代码目录 | 日志文件 |
|---|---|---|
| `vdictrl（状态权威）` | linux-server/vdictrl | VDC vdictrl 日志 |
| `agentsocket（agent 接入）` | linux-server/vdictrl/src/socket | 并入 vdictrl 日志 |
| `alarmmail（丢失告警）` | linux-server/alarmmail | 告警/邮件日志 |

## 三、相关接口 / 函数 / 关键日志

| 锚点 | 含义 |
|---|---|
| `VTP_SYNC_VM_CYCLE` / `SyncVmFromVtp` | **30 分钟同步周期与入口** |
| `getvmlist` / `opt_get_all_vm_info` | **拉取全量虚拟机信息** |
| `Failed to get VM infomation from VMP` | **本轮 getvmlist 失败** |
| `Can not find the vm info from call back` | **该机未返回 → 置 `VM_LOST`** |
| `Some vm lost on vmp:%d, vms:%s` | **丢失汇总** |
| `如下虚拟机丢失：<名,...>` / `VDC-60004003` | **丢失告警（最多 5 台）** |
| `TransitionState` / `VM_STATUE_TMP_FLAG` | **动作过滤 `VM_LOST`** |
| `VM_READING(10)` / `VM_RUNNING(15)` | **agent 待接入 / 已接入** |

## 四、VDC 侧配置（排查时要核对的项）

- `VTP_SYNC_VM_CYCLE`（`30*60`，**硬编码**，无配置项）
- `MAIL_LOST_VM_RECORD_MAX`（`5`，丢失告警最多列 5 台）
- `g_optIntervalTimes`（电源动作限频窗口）
- `VM_STATUE_TMP_FLAG`（`0x20`，临时状态标志，带此位不降 `VM_LOST`）

## 五、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| vdictrl | `Failed to get VM infomation from VMP` | 同步失败 |
| vdictrl | `Can not find the vm info from call back` | 置 `VM_LOST` |
| vdictrl | `Some vm lost on vmp` | 丢失汇总 |
| 告警 | `如下虚拟机丢失` / `VDC-60004003` | 丢失告警（最多 5 台） |

## 六、排障要点

- **先确认版本 < 5.6.0**，本流程只对 `vdictrl` 实现成立。
- 先对 **30 分钟**同步周期（`VTP_SYNC_VM_CYCLE`），再谈状态不准。
- 分清 `vm_db.state`（生命周期）与 `VMRuntime.State`（运行时 `VM_STATE_ENUM`）。
- **无失败计数**：缺失机器**一次即 `VM_LOST`**，没有「连续 N 次」容错。
- `VM_LOST` 看 `如下虚拟机丢失` 与 `VDC-60004003`，**且对该状态的机器不要点电源动作**；
  **告警最多 5 台**，超出要查 qdbm 反查全量。
- `VM_AGENT_*` / `VM_UPM_EXCEPTION` / `VM_JOINING_DOMAIN` → **转客户机侧**。

