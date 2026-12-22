# vdc-vmstate（§7.2）业务知识

vdictrl 的 CTimeThread 每 30 分钟调 InnerReqVtp(getvmlist) 向 VTP 拉取全量虚拟机信息 → 回调 VmInfoCallback → DealVmInfo 逐台 bsearch 比对 → 找到则 CopyVmInfo 落 qdbm，找不到则立刻置 VM_LOST → 丢失汇总（如下虚拟机丢失：<名,...>，最多 5 台）并告警 VDC-60004003；无失败计数器、无并发锁、无手动同步接口

## 一、业务链路

```
-> vdictrl CTimeThread 定时器 VTP_SYNC_VM_CYCLE=30*60（30 分钟，硬编码）触发 SyncVmFromVtp
-> SyncVmFromVtp 调 InnerReqVtp(getvmlist) 向每个 VTP 请求全量虚拟机信息
-> VTP 返回后回调 VmInfoCallback：UpdateVtpStateByCbHead + 逐台 DealVmInfo
-> DealVmInfo 仅对 sql_state==VM_CREATED 的机器 bsearch：找到则 CopyVmInfo 落 qdbm
-> 找不到（bsearch 为空）→ 立刻 VMRuntime.State = VM_LOST（无计数器、无重试门槛）
-> 丢失汇总：cb_head.flag&(1<<0) 时，如下虚拟机丢失：<名,...>（最多 5 台）并发 VDC-60004003
-> 动作路径：CheckDataToSend 限频 → GetOptType → VTP → Callback → TransitionState 过滤 VM_LOST
-> agent 接入：CAgentSocket::OnClientOK → RequestJoinDomain → VM_JOINING_DOMAIN / VM_RUNNING
```

## 二、平台组件职责（本业务与终端无关）

**终端只承载浏览器、不参与业务处理**；证据全在 VDC 侧（Web 层、业务服务、底层执行）。

**< 5.6.0 与 >= 5.6.0 是两套实现，先按版本选对链路**：
- **第 0 步：确认版本**。< 5.6.0（5.5.6R1）状态由 `vdictrl` 拉取，**周期 30 分钟**（`VTP_SYNC_VM_CYCLE`），**无 `vmmgrd`/`cloudmgrd`**；>= 5.6.0 才用 `vmmgrd`(2min) + `cloudmgrd`。
- **第 1 步：先对 30 分钟周期**。`SyncVmFromVtp` 每 30 分钟一次 `getvmlist`，**「状态更新慢」「点了同步没反应」先排除周期**——本版本**没有手动同步接口**。
- **第 2 步：分清两套枚举**：生命周期用 `vm_db.state`（`VM_CREATED` 等），运行时用 `qdbm` 的 `VMRuntime.State`（`VM_STATE_ENUM`）。**`VM_READING(10)` = VTP 已开机、agent 待接入**，**`VM_RUNNING(15)` = agent 已接入**。
- **第 3 步：没有「连续 N 次」容错**。`DealVmInfo` 找不到就**立即** `VM_LOST`；**「偶尔闪一下离线又恢复」在这一版不是有意容错**，而是 30 分钟周期里某次 `getvmlist` 没返回该机（VTP 忙/超时/迁移中）——要查那次同步本身。
- **第 4 步：`VM_LOST` 走告警 `VDC-60004003`**（`如下虚拟机丢失：<名,...>`），**最多列 5 台**，**且开关机/删除/电源计划都会跳过 `VM_LOST`（`TransitionState` 过滤）**。
- **第 5 步：无锁可看**。这一版没有 `preventConcurrency`/`is running`，日志里出现 `Failed to get VM infomation from VMP` 才是同步失败。


## 三、公共阶段、日志锚点与失败断点

### 触发与 30 分钟拉模型

vdictrl 每 30 分钟 getvmlist 拉全量；无手动同步接口。

日志锚点：
  - `VTP_SYNC_VM_CYCLE`
  - `SyncVmFromVtp`
  - `getvmlist`
  - `InnerReqVtp`
  - `Failed to get VM infomation from VMP`
  - `Mm Call back`

失败断点：
  - **把「状态更新慢」当故障（30 分钟周期）**
  - **把「点同步没反应」当失败（本版本无手动同步接口）**

### 同步失败（无锁、无计数器）

同步失败只体现在 `Failed to get VM infomation from VMP` 与 VTP 状态；无失败计数。

日志锚点：
  - `Failed to get VM infomation from VMP`
  - `UpdateVtpStateByCbHead`
  - `VTP_RET_VMAPID_CONNECTION_ERR`
  - `VTP_OFFLINE`

失败断点：
  - **在 < 5.6.0 找 `preventConcurrency`/`is running`/`SyncFailedTimes`（这些不存在）**
  - **把单次 `getvmlist` 失败当常态**

### DealVmInfo 与丢失判定

bsearch 找不到即 VM_LOST；一次判定，无门槛。

日志锚点：
  - `DealVmInfo`
  - `Can not find the vm info from call back`
  - `VmInfoCallback`
  - `UpdateVmStateById`

失败断点：
  - **以为缺失机器要连续多次才置 `VM_LOST`（实为一次即置）**
  - **把 `VM_LOST` 当客户机问题**

### 两套状态枚举与 agent 接入

`VM_READING(10)`=VTP 已开机等 agent；`VM_RUNNING(15)`=agent 已接入。

日志锚点：
  - `VM_STATE_ENUM`
  - `VM_READING`
  - `VM_RUNNING`
  - `VM_JOINING_DOMAIN`
  - `OnClientOK`
  - `RequestJoinDomain`
  - `AgentInnerState`

失败断点：
  - **把生命周期当运行时**
  - **把 `VM_READING` 当运行中**
  - **把 `VM_AGENT_*` 当 VDC 状态错乱**

### 丢失告警与动作过滤

丢失告警最多 5 台且动作被过滤。

日志锚点：
  - `如下虚拟机丢失`
  - `VDC-60004003`
  - `ALARM_ID_VDICTRL_VM_LOST`
  - `MAIL_LOST_VM_RECORD_MAX`
  - `TransitionState`
  - `VM_STATUE_TMP_FLAG`

失败断点：
  - **对 `VM_LOST` 的机器点开关机（被 `TransitionState` 跳过）**
  - **只处理告警里前 5 台（超出部分被 `...,` 截断）**


## 四、常见误判

- **把「状态更新慢」当故障**：< 5.6.0 是 **30 分钟**周期（`VTP_SYNC_VM_CYCLE`），不是新版的 2 分钟，先对周期。
- **把「点同步没反应」当失败**：本版本**没有手动同步接口**，只能等 30 分钟定时器；不存在 `POST /v1/vmmgrd/vm/sync`。
- **在新版日志里找 < 5.6.0 的锚点（或反之）**：`preventConcurrency`/`is running`/`SyncFailedTimes`/`sync status done` 在 5.5.6R1 **不存在**；`VTP_SYNC_VM_CYCLE`/`getvmlist`/`DealVmInfo` 在 >= 5.6.0 **不存在**。
- **以为缺失机器要连续多次才掉线**：本版本 `DealVmInfo` **一次找不到就 `VM_LOST`**，没有 `maxSyncFailedTimes` 容错。
- **把「偶尔闪一下离线又恢复」当刻意容错**：本版本没有容错，是某次 `getvmlist` 没返回该机（VTP 忙/超时/迁移中），要查那次同步。
- **把 `VM_OFFLINE` 当 < 5.6.0 的离线态**：`VM_OFFLINE` 是新版锚点；本版本运行时离线态是 `VM_SHUT_DOWN(11)`，无效态是 `VM_LOST(13)`。
- **把生命周期当运行时**：`vm_db.state`（`VM_CREATED`）与 `VMRuntime.State` 是两套——**「显示已创建但开不了机」是运行时异常**。
- **把 `VM_READING(10)` 当运行中**：那是 **VTP 已开机、agent 待接入**；**`VM_RUNNING(15)` 才是 agent 已接入**。
- **把 `VM_AGENT_UPDATE/FAIL/REPAIRING`、`VM_UPM_EXCEPTION`、`VM_JOINING_DOMAIN` 当 VDC 状态错乱**：**都是客户机上报的状态，问题在客户机内**。
- **对 `VM_LOST` 的机器点开关机**：**`TransitionState` 会把它降回 `VM_LOST`**，电源计划也显式跳过，**「点了没反应」是设计**。
- **把丢失告警当完整清单**：`MAIL_LOST_VM_RECORD_MAX=5`，**超过 5 台会拼 `...,`**，告警里看不全，要到 qdbm/日志里找全量。


## 五、待确认项

('`VTP_SYNC_VM_CYCLE` 为硬编码 `30*60`，代码未见配置项；是否另有运行时覆盖未确认。', '`cb_head.flag & (1<<0)` 的语义（手动/全体同步标志）由调用方设置，分册未展开。', '`MAIL_LOST_VM_RECORD_MAX` 超出后拼 `...,`，全量丢失清单只能从 qdbm 反查。', '`VM_TO_FULL_CLONE_READY(52)` 及 `VM_STARTING=33` 起的临时态流转未展开。', '`vdiutil -optupdatecache` 刷新 vdictrl 缓存失败的表现未在代码注释中说明。', '丢失虚拟机恢复后的告警清除机制代码未见显式逻辑。')

