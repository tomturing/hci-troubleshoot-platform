---
id: KB-DRAFT-<ticket-id>
status: draft
icare_id: <ticket-id>
created_at: 2026-09-22 08:08:04
description: 主控204管理网业务网复用网口1被down后每轮集群重组终止重启202上的statuscenterd副本(6次SIGTERM与12次误判严格2-4秒对齐)，重启窗口内运行在202的健康VM <hex-id>进程状态短暂消失，204的HA读为ProcessLost+FaultTypeAbortFault，且isFilteredAbortVM不校验AbortFault归属，start任务下发到204自身而失败
keywords: 主控204管理网业务网复用网口1被down后每轮集群重组终止重启202上的statuscenterd副本, 次SIGTERM与12次误判严格2, 秒对齐, 重启窗口内运行在202的健康VM, 进程状态短暂消失
scenarios: default
error_codes: 0x0000080413FF0002, 0x01001AD8, 0xBFFFFFFF
---

# KB-DRAFT-<ticket-id> - 主控204管理网业务网复用网口1被down后每轮集群重组终止重启202上的statuscenterd副本(6次SIGTERM与12次误判严格2-4秒对齐)，重启窗口内运行在202的健康VM <hex-id>进程状态短暂消失，204的HA读为ProcessLost+FaultTypeAbortFault，且isFilteredAbortVM不校验AbortFault归属，start任务下发到204自身而失败

## 状态

**草稿** - 等待人工审核。审核通过后请：

1. 修改 `id` 为正式编号（参考 <skill-dir>/assets/data/cases/drafts/../ 下最大编号 +1，即 assets/data/cases/ 目录）
2. 修改 `status` 为 `approved`
3. 移动文件到 `<skill-dir>/assets/data/cases/drafts/../`（即 assets/data/cases/ 目录）
4. 重命名为 `KB-NNN-主控204管理网业务网复用网口1被down后每轮集群重组终止重启202上的statuscenterd副本-次SIGTERM与12次误判严格2-秒对齐-重启窗口内运行在202的健康VM-进程状态短暂消失.md`

## 问题描述

主控204管理网业务网复用网口1被down后每轮集群重组终止重启202上的statuscenterd副本(6次SIGTERM与12次误判严格2-4秒对齐)，重启窗口内运行在202的健康VM <hex-id>进程状态短暂消失，204的HA读为ProcessLost+FaultTypeAbortFault，且isFilteredAbortVM不校验AbortFault归属，start任务下发到204自身而失败

## 错误码

`0x0000080413FF0002`, `0x01001AD8`, `0xBFFFFFFF`

## 关键日志

```
### 1. 网络中断起点：202 主机 vtpdaemon 报主机通信异常（13:07:34）

`/data/tickets/<ticket-id>/sp_<ip>/.../sf/log/20/vt/sfvt_vtpdaemon.log:7047`

```
2026-09-20 13:07:34.259089 err [sfvt_vtpdaemon[2577700]:]
HttpHandler.pm(VTP::Network::HttpHandler::call_wsgi_api):297
[my_die_with_errcode 0xBFFFFFFF]  1149msg1118与主机通信异常，请检查网络连接状况！
```

`:7051`

```
2026-09-20 13:07:34.261123 err [sfvt_vtpdaemon[2577700]:]
Interface.pm(VTP::Network::Sdk::Interface::list_interfaces):214
[my_die_with_errcode 0x01001AD8]  120116msg1113获取网络连接信息失败
```
```

## Code References

（无 code_refs）

## 根因分析

根因是**状态中心（statuscenterd）为已迁移到 202 的虚拟机保留了一份指向 204 的 `pid:0` 幽灵运行记录（`vmsruntime`）**，而 **204 上运行的 HA 服务（单实例）把这份幽灵记录误读为“本机的进程丢失”**，进而对 202 上的健康虚拟机下发了一次注定失败的 HA 启动。

关键点是：**该 VM 的“归属主机（owner）”与“HA 实际下发任务的主机”在代码里取自不同来源，二者不一致**。
- 归属来源：状态中心/conductor 的 `lastRunHostID`，值为 `host-<hex-id>`（**202**，正确）。
- 任务下发来源：HA 的启动策略在 VM 无有效本机 owner 时，把 start 任务派发到**执行 HA 的本节点**（204）。

代码定位（`ha-server`，分支 `develop/6.11.3`）：

| 环节 | 文件:函数:行 | 作用 |
|------|-------------|------|
| 异常 VM 筛选 | `internal/biz/inspect/job/abort/abort.go:345` `getAbnormalVMs` | 通过状态中心取“电源 on 但进程异常”的 VM；只看状态，**不校验 owner 是否为本机** |
| 异常 VM 入池 | `abort.go:390` `mergeAbortVMs`（`:414` 打印 `add vm(...) as it aborted`） | 把 abnormal VM 一律标为 `FaultTypeAbortFault` 入池 |
| 过滤（覆盖不足） | `abort.go:431` `isFilteredAbortVM` | 仅对 `HostOffline`/`HostSysdiskOffline` 校验是否集群 VM；**对 `AbortFault` 不做归属校验** |
| 状态读取 | `internal/biz/infra/status/status.go:410` `GetFSMState`（`:416` 打印 `get vm status(...)`） | 读 conductor/conductor 的 VM 状态，`convertFSM` 把 `Host = lastRunHostID` |
| 故障类型判定 | `status.go` `verifyVMFaultType` | `ProcessLost`+`powerState:On` → `FaultTypeAbortFault` |
| 启动动作 | `internal/biz/handle/strategy/startup_action.go:99`（日志 `strategy start vm(...)`） | 按状态执行启动 |
| 任务下发 | `internal/biz/infra/operater/operater.go:89`（日志 `start vm(...) task_id: host-<hex-id>:...`） | **把 start 任务派发到本节点（204）** |
| 本机 ID | `internal/biz/infra/cluster/cluster.go:146` `GetLocalHostID` | 返回裸 `os.Hostname()`，用于本机身份比对 |

## 解决方案

治本应同时修复 **“幽灵记录未被清理”** 与 **“HA 缺失归属校验”** 两端：HA 侧在 `ha-server/internal/biz/inspect/job/abort/abort.go` 的 `getAbnormalVMs`/`mergeAbortVMs`/`isFilteredAbortVM` 对 `FaultTypeAbortFault` 增加“owner 是否本机”校验，并修正 `internal/biz/infra/cluster/cluster.go:146` 的 `GetLocalHostID` 语义；状态中心侧在迁移完成后清理源主机 `pid:0` 幽灵 `vmsruntime` 记录，并令 `pid:0` 不映射为 `ProcessLost`；配置侧分离管理网或为 corosync 增加独立第二心跳环，并补 `two_node`/`wait_for_all` 保护。详见下文。

## 关联 errors 样本

（无 errors）

---

**生成时间**：2026-09-22 08:08:04
**原始报告**：reports/<ticket-id>/README.md
**生成脚本**：scripts/bin/kb_evolution.sh
