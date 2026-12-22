# vdc-vmstate（§7.2）候选根因目录

本文档是该业务候选根因的权威清单，按编号、日志锚点、支持条件与反证核对本案证据。

### 01 把「状态更新慢」当故障（vdictrl 30 分钟周期）

- 阶段：阶段一：触发与 30 分钟拉模型
- 依赖日志：vdc_log
- 适用端：全部支持端
- 日志锚点：
  - `(VTP_SYNC_VM_CYCLE)`
  - `(SyncVmFromVtp)`
  - `(getvmlist).*(30|周期|cycle)`
- 处置：**< 5.6.0 VDC 由 `vdictrl` 拉模型同步**：`CTimeThread` 按 `VTP_SYNC_VM_CYCLE=30*60`（**30 分钟**，硬编码）调 `SyncVmFromVtp → InnerReqVtp(getvmlist)`，**VTP 不会主动通知**——**「状态更新慢」先对 30 分钟周期**。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 先对 30 分钟周期 | 确认 `VTP_SYNC_VM_CYCLE=30*60`；对比 VTP 实际状态变更时间与 VDC 显示时间 | **「状态更新慢」先对 30 分钟周期**（vdictrl 拉模型，VTP 不主动通知，本候选） |
| 2 | 等一个周期再判 | `等满 30 分钟后再看状态` | 状态已更新=属周期延迟 |
| 3 | 确认定时器在跑 | VDC 上确认 vdictrl 进程存活（`ps -ef \| grep vdictrl`），日志有 `SyncVmFromVtp` | 定时器未执行=根因 |
| 4 | 按结论处置 | `周期内正常则无需处理；定时器异常则重启 vdictrl 并查进程守护` | 状态可及时更新=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 02 把「点同步没反应」当失败（< 5.6.0 无手动同步接口）

- 阶段：阶段一：触发与 30 分钟拉模型
- 依赖日志：vdc_log
- 适用端：全部支持端
- 日志锚点：
  - `(/v1/vmmgrd/vm/sync|vmmgrd\.swagger)`
  - `(no such|not support|unsupported).*(sync|同步)`
  - `(vdiutil).*(sync|同步)`
- 处置：**< 5.6.0 没有 `POST /v1/vmmgrd/vm/sync` 这种手动同步接口**，同步只有 30 分钟定时器；「点了没反应」不是失败，是**根本没有这个接口**——要等一个 `VTP_SYNC_VM_CYCLE` 周期。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **确认无手动同步接口** | 确认版本 < 5.6.0；`/v1/vmmgrd/vm/sync` 与 `syncTimeout` 在本版本不存在 | 确认「点同步没反应」是设计（本候选） |
| 2 | 改走定时器 | 等 30 分钟 `VTP_SYNC_VM_CYCLE` 自然同步 | 一个周期后状态更新=属正常 |
| 3 | 需要立即生效时 | `评估重启 vdictrl（会触发启动时 getvmlist）的风险后再执行` | 重启后同步执行 |
| 4 | 按结论处置 | `周期内正常则无需处理` | 状态可更新=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 03 在 < 5.6.0 找 `preventConcurrency`/`is running`/`SyncFailedTimes`（这些不存在）

- 阶段：阶段二：同步失败（无锁、无计数器）
- 依赖日志：vdc_log
- 适用端：全部支持端
- 日志锚点：
  - `(Failed to get VM infomation from VMP)`
  - `(UpdateVtpStateByCbHead)`
  - `(VTP_RET_VMAPID_CONNECTION_ERR|VTP_OFFLINE)`
- 处置：**< 5.6.0 没有并发锁，也没有失败计数器**：不存在 `preventConcurrency`/`is running`/`SyncFailedTimes`/`maxSyncFailedTimes`。同步失败的唯一锚点是 **`Failed to get VM infomation from VMP`**，以及 `UpdateVtpStateByCbHead` 把 VTP 置 `VTP_OFFLINE`（`VTP_RET_VMAPID_CONNECTION_ERR`）。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **确认本版本无锁无计数器** | `grep -iE "preventConcurrency\|is running\|SyncFailedTimes" <vdictrl 日志>` 应为空 | 确认为空=符合 < 5.6.0 实现（本候选） |
| 2 | 查同步失败锚点 | `grep -i "Failed to get VM infomation from VMP" <vdictrl 日志>` | 命中=本轮 getvmlist 失败 |
| 3 | 查 VTP 连通状态 | 看 `VTP_RET_VMAPID_CONNECTION_ERR` / VTP 状态是否 `VTP_OFFLINE` | 断开=VDC→VTP/vmapid 通路问题 |
| 4 | 修复后复测 | `恢复 vdictrl 与 VTP/vmapid 连通后等一个周期` | 同步恢复=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 04 以为缺失机器要连续多次才置 `VM_LOST`（实为一次即置）

- 阶段：阶段三：DealVmInfo 与丢失判定
- 依赖日志：vdc_log
- 适用端：全部支持端
- 日志锚点：
  - `(DealVmInfo)`
  - `(Can not find the vm info from call back)`
  - `(UpdateVmStateById|VM_LOST)`
- 处置：**< 5.6.0 没有「连续 N 次」容错**：`DealVmInfo` 里 `bsearch` 在 VTP 返回列表找不到该机就**立即** `VMRuntime.State = VM_LOST`（日志 `Can not find the vm info from call back`）。**一次查不到就丢失**——「偶尔闪一下离线又恢复」在本版本不是刻意容错，而是某次 `getvmlist` 没返回该机。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **确认一次即置** | `grep -i "Can not find the vm info from call back" <vdictrl 日志>` | 命中=该机本次未返回即置 `VM_LOST`（本候选） |
| 2 | 确认无计数器 | `grep -i "SyncFailedTimes\|maxSyncFailedTimes"` 应为空 | 为空=本版本无容错门槛 |
| 3 | 查那次同步本身 | 对齐该时间点是否有 `Failed to get VM infomation from VMP` 或 VTP 忙/迁移 | 定位到 sync 失败原因 |
| 4 | 按结论处置 | `修复 sync/VTP 后等下一周期；状态自动恢复=已解决` | 状态稳定=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 05 把 `VM_LOST` 被直接归因客户机（实为 VDC→VTP 拉取未返回/连续失败）

- 阶段：阶段三：DealVmInfo 与丢失判定
- 依赖日志：vdc_log
- 适用端：全部支持端
- 日志锚点：
  - `(Failed to get VM infomation from VMP).*(fail|失败)`
  - `(VM_LOST).*(vtp|VTP|拉取|未返回)`
- 处置：**`VM_LOST` 来自 `DealVmInfo` 在 VTP 返回列表里找不到该机**（VDC→VTP 拉取通路或 VTP 侧该机不存在），**不是客户机掉线**——查 `vdictrl` 与 VTP/vmapid 连通，以及 VTP 上该机是否存在。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **区分不是客户机掉线** | `VM_LOST` 来自 DealVmInfo bsearch 为空（VDC→VTP 通路/VTP 无此机） | 确认排查方向是 vdictrl 与 VTP（本候选） |
| 2 | 查 vdictrl 进程 | VDC 上 `ps -ef \| grep vdictrl` | 进程异常=根因 |
| 3 | 查 VTP 连通与该机存在性 | `VDC 到 VTP/vmapid 可达性；VTP/HCI 侧确认该机是否存在` | 不通或 VTP 无此机=根因 |
| 4 | 修复后复测 | `恢复连通/存在性后等一个 30 分钟周期` | 状态恢复=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 06 把生命周期当运行时（`vm_db.state` vs `VMRuntime.State`）

- 阶段：阶段四：两套状态枚举与 agent 接入
- 依赖日志：vdc_log
- 适用端：全部支持端
- 日志锚点：
  - `(VM_STATE_ENUM|VMRuntime\.State)`
  - `(VM_CREATED).*(VM_RUNNING|VM_READING|运行时)`
- 处置：**`vm_db.state` 是生命周期（`VM_CREATED` 等），`VMRuntime.State` 是运行时（`VM_STATE_ENUM`：开机/关机/挂起/丢失）**——**「显示已创建但开不了机」= 生命周期 OK、运行时异常**，两码事。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **分清两个状态字段** | `vm_db.state`=生命周期（`VM_CREATED`）；`VMRuntime.State`=运行时（`VM_STATE_ENUM`） | 「显示已创建但开不了机」=生命周期 OK、运行时异常（本候选） |
| 2 | 查运行时状态 | 取该虚拟机 qdbm 的 `VMRuntime.State` 值 | 拿到运行时状态 |
| 3 | 按运行时排查 | `按开关机/迁移相关流程排查（电源链路或 VTP 侧）` | 定位到运行时原因 |
| 4 | 修复后复测 | `修复后可正常开机` | 运行正常=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 07 把 `VM_READING(10)` 当运行中（实为 agent 待接入）

- 阶段：阶段四：两套状态枚举与 agent 接入
- 依赖日志：vdc_log, rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `(VM_READING)`
  - `(OnClientOK|RequestJoinDomain).*(VM_READING|VM_RUNNING)`
- 处置：**`VM_READING(10)` = VTP 已开机、agent 待接入**；**`CAgentSocket::OnClientOK` 在 agent 接入成功后才置 `VM_RUNNING(15)`**（`RequestJoinDomain` 失败则先 `VM_JOINING_DOMAIN`）——**「开机了但状态还是已就绪」= agent 没接入**，转客户机侧 agent。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **读状态码语义** | `VM_READING(10)`=VTP 已开机 agent 待接入；`VM_RUNNING(15)`=agent 已接入 | 「开机了但状态还是已就绪」=agent 没接入（本候选） |
| 2 | 查客户机 agent | `客户机确认 VDAgent/RVLAgent 运行且已连上 VDC（agentd/agentsocket）` | agent 未运行/未连上=根因 |
| 3 | 修复 agent | 按 `vdi-agent-conflict-analyzer` / agent 相关技能修复 | agent 已接入 |
| 4 | 复测 | 状态经 `OnClientOK` 变为 `VM_RUNNING` | 可正常使用桌面=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 08 把客户机上报状态当 VDC 状态错乱（`VM_AGENT_*` / `VM_UPM_EXCEPTION` / `VM_JOINING_DOMAIN`）

- 阶段：阶段四：两套状态枚举与 agent 接入
- 依赖日志：vdc_log, rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `(VM_AGENT_UPDATE|VM_AGENT_UPDATE_FAIL|VM_AGENT_REPAIRING)`
  - `(VM_UPM_EXCEPTION|VM_JOINING_DOMAIN)`
- 处置：**`VM_AGENT_UPDATE(16)` / `VM_AGENT_UPDATE_FAIL(19)` / `VM_AGENT_REPAIRING(25)` / `VM_UPM_EXCEPTION(24)` / `VM_JOINING_DOMAIN(21)` 都是客户机上报的状态**——**问题在客户机内，不是 VDC 状态错乱**。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **确认是客户机上报状态** | `VM_AGENT_UPDATE(16)`/`VM_AGENT_UPDATE_FAIL(19)`/`VM_AGENT_REPAIRING(25)`/`VM_UPM_EXCEPTION(24)`/`VM_JOINING_DOMAIN(21)` | **问题在客户机内，不是 VDC 状态错乱**（本候选） |
| 2 | 按状态分流 | AGENT_UPDATE→`vdi-agent-update-analyzer`；UPM_EXCEPTION→`vdi-vdesk-upm-analyzer`；JOINING_DOMAIN→查域加入 | 进入对应技能 |
| 3 | 在客户机取证据 | `按对应技能取客户机日志` | 拿到客户机证据 |
| 4 | 按结论处置 | `修复客户机侧问题` | 状态正常=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 09 对 `VM_LOST` 的机器点开关机（被 `TransitionState` 降回/过滤）

- 阶段：阶段五：丢失告警与动作过滤
- 依赖日志：vdc_log
- 适用端：全部支持端
- 日志锚点：
  - `(TransitionState)`
  - `(VM_STATUE_TMP_FLAG)`
  - `(VM_LOST).*(skip|跳过|continue)`
- 处置：**`TransitionState` 遇到非临时状态（`!(action & VM_STATUE_TMP_FLAG)`，0x20）会直接降到 `VM_LOST`**，电源计划（`TimeplanPowerdown*`/`PowerdownForRcid`）也在过滤条件里显式跳过 `VM_LOST`：**对该状态机器点开关机/删除会被跳过，先从 VTP/HCI 侧恢复存在性**。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **确认是 VM_LOST** | VDC/VTP 确认状态为 `VM_LOST(13)` | 命中=开关机/删除被 `TransitionState` 降回/跳过，**「点了没反应」是设计**（本候选） |
| 2 | 从 VTP/HCI 侧恢复存在性 | `VTP/HCI 平台恢复该虚拟机存在性（重新注册/恢复卷）` | 虚拟机存在性恢复 |
| 3 | 再执行动作 | `回到 VDC 执行开关机/删除` | 动作生效=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 10 虚拟机丢失汇总告警（`如下虚拟机丢失` + `VDC-60004003`，最多 5 台）

- 阶段：阶段五：丢失告警与动作过滤
- 依赖日志：vdc_log
- 适用端：全部支持端
- 日志锚点：
  - `(如下虚拟机丢失)`
  - `(VDC-60004003|ALARM_ID_VDICTRL_VM_LOST)`
  - `(Some vm lost on vmp)`
- 处置：**`VmInfoCallback` 汇总后一次性告警 `VDC-60004003`**（`ALARM_ID_VDICTRL_VM_LOST`，文案 `如下虚拟机丢失：%s`，日志 `Some vm lost on vmp:%d`）：**最多列 5 台（`MAIL_LOST_VM_RECORD_MAX`），超过拼 `...,`**——**告警里每台都要到 VTP/HCI 侧核对存在性，且超出 5 台的要另行反查**。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 确认告警 VDC-60004003 | 查告警内容 `如下虚拟机丢失：...` 列出的虚拟机清单（最多 5 台） | **告警里每台都要在 VTP/HCI 侧核对**；见 `...,` 说明还有更多（本候选） |
| 2 | 逐台核对存在性 | 对清单中每一台在 VTP/HCI 侧确认是否存在；超出 5 台查 qdbm `VMRuntime.State=13` 反查全量 | 列出失联清单 |
| 3 | 逐台恢复 | `按 09 的流程逐台恢复存在性` | 全部恢复 |
| 4 | 复测 | `等一个 30 分钟周期确认告警消除` | 告警消失=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。


