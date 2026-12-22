# vdc-vmupdate（§7.4）业务知识

tplmgrd 四个 cron（模板本体/版本/详情/活动镜像）各自 TryLock(周期-1s) 后从 cloudmgrd 拉取并写本地库缓存；另有消息触发路径（runFlag + msgTrigger 轮询，不取锁）；模板增删改走 taskd 异步任务而非同步

## 一、业务链路

```
-> tplmgrd 的四个 cron 各自按周期触发
-> util.TryLock（锁 TTL = 周期 - 1 秒）保证集群内单节点执行
-> syncTplData / syncTplVersionData / syncTplDetail / syncActiveImage 调 cloudmgrd 取数据
-> 写入本地库与缓存
-> 另有消息触发路径：ReceiveMsgOf* 置 runFlag → msgTrigger* 协程轮询后直接调 sync 主函数（不取锁）
-> 模板增删改走 tplmgrd → taskd 异步任务 → HCI/VTP（与 cron 同步是两条路径）
```

## 二、平台组件职责（本业务与终端无关）

**终端只承载浏览器、不参与业务处理**；证据全在 VDC 侧（Web 层、业务服务、底层执行）。

**先按症状锁定是哪一个 cron，再看锁与 cloudmgrd**——四件事不要一起查：
- **症状 → cron 映射**（这是本业务最快的一条路）：
  - **列表空 / 不全** → `CronSyncTpl`（本体）；
  - **点开报错** → `CronSyncTplDetail`（详情）；
  - **版本选不到** → `CronSyncTplVersion`；
  - **活动镜像不对** → `CronSyncActiveImage`（**唯一不收锁的**）；
  - **创建/导入卡住** → **不是同步，是 `taskd` 任务**。
- **锁的正确读法**：
  - `try lock failed:%v`（**WARN**）= 拿锁出错（查 Redis 连通）；
  - `already running in %v`（**DEBUG**）= 另一节点在跑，**正常**，**默认级别下往往看不到**；
  - **`cron sync tpl start...`（DEBUG）才算本轮真的跑了**；
  - **锁 TTL = cron 周期 - 1 秒**：sync 跑超时长 → **下一轮会拿锁并发跑同一份数据**（同步重叠）。
- **「没有锁日志但数据变了」是正常的**：消息触发路径（`runFlag` + `msgTrigger*`）**不取锁**；`CronSyncActiveImage` **也不收锁**——**不要据此判锁失效**。
- **同步失败主因是 `cloudmgrd` 不可用**：**`4040001`（`connect to [%v] failed`）一定先去 `cloudmgrd`**，`tplmgrd` 侧只能证明「连不上」；`4040002` 是响应解析失败（版本兼容/返回体异常）。
- **`4040xxx` 里既有「环境故障」也有「业务约束」**：`4040113` 多磁盘 / `4040114` 未关机 / `4040115/21/22` 克隆限制 / `4040124-129` 模板忙 / `4040130` 虚拟机丢失（`VM_LOST`）——**这些不是同步故障，是业务前提没满足**。
- **「VDC 改了模板 HCI 没变」是单向架构**：同步只 `cloudmgrd → tplmgrd`，**VDC 不是模板权威源**——模板变更要在 HCI/模板权威侧做，或走 `taskd` 的模板任务。


## 三、公共阶段、日志锚点与失败断点

### 症状→cron 定位

四个 cron 是四件事，症状决定查哪个。

日志锚点：
  - `CronSyncTpl`
  - `CronSyncTplVersion`
  - `CronSyncTplDetail`
  - `CronSyncActiveImage`
  - `taskd`
  - `模板列表`
  - `模板版本`
  - `活动镜像`

失败断点：
  - **四个 cron 一起查（症状没定位到具体一个）**
  - **把创建卡住当同步问题（实际是 taskd）**

### 锁与集群

`try lock failed` 是 WARN、`already running` 是 DEBUG；TTL = 周期 - 1s。

日志锚点：
  - `TryLock`
  - `try lock failed`
  - `already running in`
  - `cron sync tpl start`
  - `CronJobLockRedisKey`
  - `GetDuration`

失败断点：
  - **看到 `try lock failed` 就断定同步坏了**
  - **sync 跑超 TTL 导致下一轮并发（同步重叠）**

### 拉取数据（cloudmgrd）

`4040001` 的根因在 `cloudmgrd`；`4040002` 是解析/兼容。

日志锚点：
  - `cloudmgrd`
  - `4040001`
  - `4040002`
  - `connect to`
  - `syncTplData`
  - `ConvertUUIDToVerID`

失败断点：
  - **`4040001` 还在 tplmgrd 里深挖**
  - **把 `4040002` 当网络问题**

### 消息触发补路

消息触发路径**不取锁**，是正常补路。

日志锚点：
  - `ReceiveMsgOf`
  - `runFlag`
  - `msgTrigger`
  - `msg trigger sync tpl start`
  - `MsgTriggerInterval`

失败断点：
  - **「没有锁日志但数据同步了」被判为锁失效**

### 业务约束与任务路径

`4040xxx` 多数是业务约束；单向架构不是 bug。

日志锚点：
  - `4040113`
  - `4040114`
  - `4040115`
  - `4040122`
  - `4040124`
  - `4040130`
  - `taskd`
  - `VM_LOST`

失败断点：
  - **把 `4040114`（未关机）等业务约束当系统故障**
  - **把「VDC 改模板 HCI 没变」当 bug**


## 四、常见误判

- **把四个 cron 当一件事一起查**：**列表/详情/版本/活动镜像分别是四个 cron**，先按症状锁定一个。
- **看到 `try lock failed` 就断言同步失效**：它是 **WARN**，只表示「拿锁时出错」（查 Redis），**集群里只有一个节点该跑，看到它不等于没人跑**。
- **以为日志里没有 `already running` 就说明没有别的节点在跑**：它是 **DEBUG**，**默认级别下多半打不出来**。
- **以「没看到锁日志」判定锁失效**：**消息触发路径（`runFlag` + `msgTrigger*`）不取锁**；**`CronSyncActiveImage` 也不收锁**——两条都是设计。
- **把「模板数据偶尔错乱/重复」当 bug 提交**：**锁 TTL = 周期 - 1 秒**，**sync 跑超时长后下一轮会拿锁并发跑同一份数据**——这是机制性来源。
- **`4040001` 还在 `tplmgrd` 里挖根因**：`tplmgrd` 只能证明「连不上」，**根因在 `cloudmgrd`**。
- **把 `4040002` 当网络抖动**：那是**响应解析失败**（版本兼容 / 返回体异常）。
- **把 `4040114`（未关机）/`4040113`（多磁盘）/`4040124-129`（模板忙）当系统故障**：**都是业务约束**，按前提处理。
- **把「VDC 改了模板 HCI 没变」当同步坏了**：**同步是 `cloudmgrd → tplmgrd` 单向拉取**，**VDC 不是模板权威源，这是架构决定**。
- **把「创建/导入卡住」当同步问题**：那是 **`taskd` 异步任务**，与 cron 无关。
- **把 `4040130`（虚拟机丢失）当模板问题**：那是 `VM_LOST`，**先在 HCI 侧恢复虚拟机存在性**。


## 五、待确认项

- 四个 cron 的默认周期值分册未给（只给「锁 TTL = 周期 - 1 秒」）。
- `MsgTriggerInterval` 的默认值分册未给。
- `ConvertUUIDToVerID` 的转换失败表现分册未给。
- `getTplDetails` / `updateTplDetails` 的返回体字段分册未给。
- 模板缓存的具体存储（本地库表名 / Redis key）分册未给。
- 活动镜像同步不收锁是否会与其他 cron 冲突，分册未给。

