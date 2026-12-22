# vdc-vmstate（§7.2）业务知识

vmmgrd 定时 cron（默认 2min）或控制台请求触发 SyncStatus → 取锁 preventConcurrency → cloudmgrd 向 HCI/VTP 查询 → 成功则解析写库并清零 SyncFailedTimes，失败则累加且连续 3 次置 VM_OFFLINE → 丢失虚拟机汇总告警 VDC-60004003

## 一、业务链路

```
-> vmmgrd cron sync-status-job（默认 2min）或控制台 POST /v1/vmmgrd/vm/sync
-> SyncStatus 取锁 vmmgrd.lock.sync.vm.sync.status（锁 1 分钟，抢不到直接返回）
-> cloudmgrd 按 VTP 分组向 HCI/VTP 查询真实状态
-> 成功：parser.Parse 逐台映射写库，并把 SyncFailedTimes 清零
-> 失败：parser.OnSyncFailed 累加 SyncFailedTimes，连续 >= 3 次置 VM_OFFLINE
-> 丢失虚拟机汇总：LogInfo 如下虚拟机丢失 + 告警 VDC-60004003
-> 动作路径：powermgr TransitionState → taskd → HCI/VTP → GetTaskProcess 轮询
```

## 二、平台组件职责（本业务与终端无关）

**终端只承载浏览器、不参与业务处理**；证据全在 VDC 侧（Web 层、业务服务、底层执行）。

**先判「是拉模型延迟」还是「真异常」，再对两套状态枚举**：
- **第 1 步：先对同步周期**。**VDC 是拉模型，默认 2 分钟**；`POST /v1/vmmgrd/vm/sync` **立即返回空 resp**，是**后台异步同步**（`syncTimeout = 30min`）。**「点同步没反应」「状态更新慢」先排除周期**。
- **第 2 步：分清两套枚举**：
  - `VMState` = **生命周期**（创建/导入/删除）；`VMRuntimeState` = **运行时**（开关机/挂起/迁移）。**「显示已创建但开不了机」= 生命周期 OK、运行时异常**。
  - **`VM_READING(10)` 是「已就绪、agent 待接入」**，**`VM_RUNNING(15)` 才是「agent 已接入」**——「开机了但状态还是已就绪」= **agent 没接入**，不是状态同步错。
  - **`VM_AGENT_UPDATE(16)` / `VM_AGENT_UPDATE_FAIL(19)` / `VM_AGENT_REPAIRING(25)` / `VM_UPM_EXCEPTION(24)` / `VM_JOINING_DOMAIN(21)` 都是虚拟机上报的状态**——**问题在虚拟机内，不是 VDC 状态错乱**。
- **第 3 步：区分「偶发失败」与「真掉线」**：`OnSyncFailed` 会 `SyncFailedTimes++` 写库，**连续 ≥ 3 次（`maxSyncFailedTimes`）才置 `VM_OFFLINE`**——**「偶尔闪一下离线又恢复」是有意的容错，不是 bug**；成功一次即清零。
- **第 4 步：`VM_LOST(13)` 走专门通道**：`如下虚拟机丢失：<名,...>` + 告警 **`VDC-60004003`**，**汇总后一次性告警**；**且电源/删除动作会跳过 `VM_LOST`（`TransitionState` 过滤）**——「这台机器点开关机没反应」就是它。
- **第 5 步：锁的正确读法**：`is running`（锁 1 分钟）表示另一轮正在跑，**正常**；`sync status failed: %v` 才是失败。**「sync status done」是成功收尾**。


## 三、公共阶段、日志锚点与失败断点

### 触发与拉模型

VDC 是拉模型，默认 2 分钟；同步接口异步返回。

日志锚点：
  - `sync-status-job`
  - `VMStatusInterval`
  - `POST /v1/vmmgrd/vm/sync`
  - `syncTimeout`
  - `sync status done`
  - `sync status failed`

失败断点：
  - **把「点同步没反应」当故障（立即返回空 resp 是设计）**
  - **把「状态更新慢」当故障（2 分钟周期）**

### 锁与并发

锁 1 分钟，抢不到直接返回，属正常并发保护。

日志锚点：
  - `preventConcurrency`
  - `vmmgrd.lock.sync.vm.sync.status`
  - `is running`
  - `WithPrevent`

失败断点：
  - **看到 `is running` 就判同步卡死**

### cloudmgrd 查询与失败计数

偶发失败累计，连续 3 次才离线；成功即清零。

日志锚点：
  - `CloudmgrdVmStatus`
  - `parser.Parse`
  - `parser.OnSyncFailed`
  - `SyncFailedTimes`
  - `maxSyncFailedTimes`
  - `VM_OFFLINE`

失败断点：
  - **把偶发失败当掉线（需连续 3 次）**
  - **把 `VM_OFFLINE` 当虚拟机问题**

### 两套状态枚举

`VM_READING(10)`=agent 待接入；`VM_RUNNING(15)`=已接入。

日志锚点：
  - `VMState`
  - `VMRuntimeState`
  - `VM_READING`
  - `VM_RUNNING`
  - `VM_AGENT_UPDATE`
  - `VM_UPM_EXCEPTION`
  - `VM_JOINING_DOMAIN`
  - `生命周期`
  - `运行时`

失败断点：
  - **把生命周期当运行时**
  - **把 `VM_READING` 当运行中**
  - **把 `VM_AGENT_*` 当 VDC 状态错乱**

### 丢失与动作路径

`VM_LOST` 有专门告警，且电源/删除动作会跳过它。

日志锚点：
  - `VM_LOST`
  - `如下虚拟机丢失`
  - `VDC-60004003`
  - `AlarmIDVmLost`
  - `TransitionState`
  - `powermgr`
  - `taskd`
  - `GetTaskProcess`

失败断点：
  - **对 `VM_LOST` 的机器点开关机（会被跳过）**
  - **把丢失告警当单台偶发**


## 四、常见误判

- **把「状态更新慢」当故障**：**VDC 是拉模型，默认 2 分钟周期**，先对周期。
- **把「点同步没反应」当失败**：`POST /v1/vmmgrd/vm/sync` **立即返回空 resp**，是**后台异步同步**：**要等 `sync status done`**。
- **看到 `is running` 就判同步卡死**：那是锁被另一轮持有（**锁 1 分钟**），**正常并发保护**。
- **把「偶尔闪一下离线又恢复」当 bug**：**连续 ≥ 3 次失败才置 `VM_OFFLINE`**，成功一次清零——**有意的容错**。
- **把 `VM_OFFLINE` 直接归因虚拟机**：先看是不是**连续 3 次 cloudmgrd 查询失败**（VDC→HCI 通路），**不是虚拟机掉线**。
- **把生命周期当运行时**：`VMState` 与 `VMRuntimeState` 是两套——**「显示已创建但开不了机」是运行时异常**。
- **把 `VM_READING(10)` 当运行中**：那是**「已就绪、agent 待接入」**；**`VM_RUNNING(15)` 才是 agent 已接入**。
- **把 `VM_AGENT_UPDATE/FAIL/REPAIRING`、`VM_UPM_EXCEPTION`、`VM_JOINING_DOMAIN` 当 VDC 状态错乱**：**都是虚拟机上报的状态，问题在虚拟机内**。
- **对 `VM_LOST` 的机器点开关机**：**动作会跳过 `VM_LOST`（`TransitionState` 过滤）**，**点了没反应是设计**。
- **把「虚拟机丢失」告警当单台偶发**：`lostVMRecorder` 是**汇总后一次性告警**，**告警里列出的每一台都要在 HCI 侧核对存在性**。


## 五、待确认项

- `VMStatusInterval` 是否可配置及取值范围分册未给（只给默认 2min）。
- 锁时长 1 分钟是否可配置分册未给。
- `maxSyncFailedTimes` 是否可配置分册未给（只给常量 3）。
- `VM_TO_FULL_CLONE_READY(52)` 之后的流转分册未展开。
- `vdiutil -optupdatecache` 刷新 vdictrl 缓存的失败表现分册未给。
- 丢失虚拟机恢复后的告警清除机制分册未给。

