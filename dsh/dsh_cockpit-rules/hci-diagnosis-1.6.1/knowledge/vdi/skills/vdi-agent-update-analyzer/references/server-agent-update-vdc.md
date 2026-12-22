# §6.6 agent-update — VDC 升级下发与状态反映（agentd / vmmgrd）（`vdc`）服务端知识

## 一、服务端在链路中的角色

`agentd` 是**虚拟机 agent 升级的下发方**；`vmmgrd` 在运行时状态里反映进度：**`VM_AGENT_UPDATE(16)` = 升级中**、**`VM_AGENT_UPDATE_FAIL(19)` = 失败终态（不会自愈，需人工介入）**、`VM_AGENT_REPAIRING(25)` = 自愈中（等它跑完）。**这些状态本身说明问题在虚拟机内，不在 VDC**。**状态更新慢不是故障**：VDC 是**拉模型**（`SyncStatus` 默认 2 分钟周期）。

## 二、相关进程

| 进程 | 代码目录 | 日志文件 |
|---|---|---|
| `agentd（Go 微服务，升级下发方）` | vdc-services/agentd | VDC 日志族 |
| `vmmgrd（运行时状态反映）` | vdc-services/vmmgrd | VDC 日志族 |

## 三、相关接口 / servlet

| 接口 | 含义 |
|---|---|
| `VM_AGENT_UPDATE(16)` | agent 升级中 |
| `VM_AGENT_UPDATE_FAIL(19)` | **升级失败终态，不自愈** |
| `VM_AGENT_REPAIRING(25)` | 自愈中 |

## 四、平台侧配置（排查时要核对的项）

- agent 升级策略/目标版本（是否对该虚拟机启用升级）
- 状态同步周期 `business.vmmgr.sync.sync-status-interval`（默认 2 分钟，拉模型）

## 五、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| VDC 日志族 | agent update / VM_AGENT_UPDATE | 升级下发与状态 |

### 真实日志行与检索关键字

| 日志文件 | 关键字 | 含义 / 注意 |
|---|---|---|
| `try lock failed:%v`（WARN，`:52`） | 拿锁出错 | 查 Redis 连通；**频繁出现才是问题** |
| `already running in %v`（DEBUG，`:56`） | `!ok`：另一节点在跑 | **正常**，且默认级别下看不到 |
| `cron sync tpl start...`（DEBUG，`:59`） | 拿到锁、开始同步 | 有它才算本轮真的跑了 |
| `GetTaskProcess failed: %v, retry it, times:%d` | 任务进度查询失败 | 与 HCI 的交互问题 |
| `4020001/2/3` | DB 打开/读/写失败 | 数据库 |
| `4040001` | **`connect to [%v] failed`（cloudmgrd 不可用）** | `cloudmgrd` 存活与 VTP 连通 |
| `4040002` | 响应解析失败 | 版本兼容 / 返回体异常 |
| `4040104` | 模板数超上限 | 清理模板 |
| `4040113` | 多磁盘模板 | 业务约束 |
| `4040114` | 虚拟机未关机 | 先关机 |
| `4040115/21/22` | 链接克隆/完整克隆限制 | 业务约束 |
| `4040130` | 虚拟机丢失（`VM_LOST`） | 先在 HCI 侧恢复 |
| `4040124-129` | 模板忙状态 | 等任务结束 |


## 六、排障要点

- 确认已对该虚拟机下发升级。
- 看运行时状态定阶段（16 中 / 19 失败终态 / 25 自愈中）。
- **19 要转虚拟机侧重新触发或手工修复**。

