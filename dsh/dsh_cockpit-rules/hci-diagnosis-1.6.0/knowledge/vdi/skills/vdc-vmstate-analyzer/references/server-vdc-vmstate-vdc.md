# §7.2 vdc-vmstate — 虚拟机状态同步（vmmgrd SyncStatus + cloudmgrd）（`vdc`）服务端知识

## 一、服务端在链路中的角色

**状态由 VDC 主动拉取**：`cron sync-status-job`（`VMStatusInterval` 默认 **2min**）或控制台 `POST /v1/vmmgrd/vm/sync`（**立即返回空 resp**，后台异步，`syncTimeout = 30min`）。
**并发保护**：`preventConcurrency` 取锁 `vmmgrd.lock.sync.vm.sync.status`（**1 分钟**），抢不到记 `is running` 直接返回——**正常**。
**失败容错**：`OnSyncFailed` 把 `SyncFailedTimes++` 写库，**连续 ≥ `maxSyncFailedTimes`(3) 才置 `VM_OFFLINE`**；成功一次即 **清零**——**偶发失败不会立刻掉线**。
**丢失汇总**：`lostVMRecorder.Done` 记 `如下虚拟机丢失：<名,...>` 并发告警 **`VDC-60004003`**（`AlarmIDVmLost`）。
**动作路径**：`powermgr` → `TransitionState`（**过滤 `VM_LOST`**）→ `taskd` → HCI/VTP → `GetTaskProcess` 轮询 → `[<动作>] 成功/失败：<名称>`。

## 二、相关进程

| 进程 | 代码目录 | 日志文件 |
|---|---|---|
| `vmmgrd（虚拟机状态权威）` | vdc-services/vmmgrd | /sf/log（10MB × 10） |
| `cloudmgrd（适配层）` | vdc-services/cloudmgrd | /sf/log |
| `taskd（异步任务）` | vdc-services/taskd | /sf/log |

## 三、相关接口 / servlet

| 接口 | 含义 |
|---|---|
| `sync status done` | 同步成功收尾 |
| `sync status failed: %v` | **同步失败** |
| `is running` | **锁被持有，正常** |
| `如下虚拟机丢失：<名,...>` | **VM_LOST 汇总** |
| `VDC-60004003` | **AlarmIDVmLost 告警** |
| `VM_OFFLINE(0)` | **连续 3 次查询失败** |
| `VM_READING(10) / VM_RUNNING(15)` | **agent 待接入 / 已接入** |

## 四、VDC 侧配置（排查时要核对的项）

- `VMStatusInterval`（默认 2min，拉模型周期）
- `maxSyncFailedTimes`（默认 3）
- 同步锁时长（1 分钟）
- `syncTimeout`（30min）

## 五、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| /sf/log（vmmgrd） | sync status done / failed | 同步结果 |
| /sf/log（vmmgrd） | 如下虚拟机丢失 | VM_LOST 汇总 |
| /sf/log（vmmgrd） | is running | 锁被持有（正常） |
| /sf/log（vmmgrd） | [<动作>] 成功 / 失败 | 动作结果（**失败是 WARN**） |

## 六、排障要点

- 先对同步周期（2 分钟），再谈状态不准。
- 分清 `VMState`（生命周期）与 `VMRuntimeState`（运行时）。
- `VM_OFFLINE` 先看是否**连续 3 次** cloudmgrd 查询失败。
- `VM_LOST` 看 `如下虚拟机丢失` 与 `VDC-60004003`，**并对 `VM_LOST` 的机器不要点电源动作**。
- `VM_AGENT_*` / `VM_UPM_EXCEPTION` / `VM_JOINING_DOMAIN` → **转客户机侧**。

