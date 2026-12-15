# §7.4 vdc-vmupdate — 模板同步（tplmgrd 四个 cron + cloudmgrd 拉取）（`vdc`）服务端知识

## 一、服务端在链路中的角色

**四个 cron 是四件事**：`CronSyncTpl`（本体）/ `CronSyncTplVersion`（版本）/ `CronSyncTplDetail`（详情，**固定锁 1 小时**）/ `CronSyncActiveImage`（活动镜像，**唯一不收锁**）。前三个用 `TryLock(CronJobLockRedisKey, GetDuration()-1s)`，**锁 TTL = 周期 - 1 秒**。
**单向拉取**：`cloudmgrd → tplmgrd`，**VDC 不是模板权威源**。
**消息触发补路**：`ReceiveMsgOf*` 置 `runFlag` → `msgTrigger*` 协程按 `MsgTriggerInterval` 轮询→ 直接调 sync 主函数，**不取锁**。
**模板增删改走 `taskd`**，与 cron 是两条路径。
**错误码**：`4040001`（`cloudmgrd` 不可用）/ `4040002`（解析失败）/ `4020001-3`（DB）/ `4040104`（超上限）/ `4040113/114/115/121/122`（业务约束）/ `4040124-129`（模板忙）/ `4040130`（`VM_LOST`）。

## 二、相关进程

| 进程 | 代码目录 | 日志文件 |
|---|---|---|
| `tplmgrd（模板管理）` | vdc-services/tplmgrd | /sf/log |
| `cloudmgrd（适配层服务）` | vdc-services/cloudmgrd | /sf/log |
| `taskd（异步任务中心）` | vdc-services/taskd | /sf/log |

## 三、相关接口 / servlet

| 接口 | 含义 |
|---|---|
| `cron sync tpl start...` | **本轮真的跑了（DEBUG）** |
| `try lock failed:%v` | **拿锁出错（WARN），查 Redis** |
| `already running in %v` | 另一节点在跑（DEBUG，正常） |
| `msg trigger sync tpl start...` | **消息触发路径（不取锁，DEBUG）** |
| `4040001` | **connect to [%v] failed → cloudmgrd 不可用** |
| `4040002` | 解析适配层响应出错 |
| `4040124-129` | **模板忙（业务约束）** |

## 四、VDC 侧配置（排查时要核对的项）

- 四个 cron 的周期（决定锁 TTL = 周期 - 1s）
- `MsgTriggerInterval`（消息触发轮询间隔）
- Redis 连通（锁的载体）
- `cloudmgrd` 存活与 VTP 连通

## 五、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| /sf/log（tplmgrd） | cron sync tpl start | 本轮执行 |
| /sf/log（tplmgrd） | try lock failed | 拿锁出错 |
| /sf/log（tplmgrd） | GetTaskProcess failed | 与 HCI 交互问题 |
| /sf/log（tplmgrd） | 4040001 | **cloudmgrd 不可用** |

## 六、排障要点

- 按症状锁定一个 cron（列表/详情/版本/活动镜像）。
- 看 `cron sync tpl start` 确认本轮是否跑了。
- **「没锁日志」先想消息触发路径**（不取锁）。
- `4040001` → **直接去 `cloudmgrd`**。
- 业务约束码（113/114/115/121/122/124-129/130）→ 按前提处理。

