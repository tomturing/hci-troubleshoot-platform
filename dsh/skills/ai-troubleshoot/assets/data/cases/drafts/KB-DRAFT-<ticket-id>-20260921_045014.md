---
id: KB-DRAFT-<ticket-id>
status: draft
icare_id: <ticket-id>
created_at: 2026-09-21 04:50:14
description: 两主机NFS集群，节点A管理网业务网复用网口1，down掉网口1后节点B自身虚拟机也被错误触发HA并失败，根因ha服务abort.go本机管理网口状态判定抖动+正常分支未排除本机运行中VM
keywords: 两主机NFS集群, 节点A管理网业务网复用网口1, down掉网口1后节点B自身虚拟机也被错误触发HA并失败, 根因ha服务abort, go本机管理网口状态判定抖动
scenarios: default
error_codes: 0x0000080413FF0002, 0x01001AD8, 0xBFFFFFFF
---

# KB-DRAFT-<ticket-id> - 两主机NFS集群，节点A管理网业务网复用网口1，down掉网口1后节点B自身虚拟机也被错误触发HA并失败，根因ha服务abort.go本机管理网口状态判定抖动+正常分支未排除本机运行中VM

## 状态

**草稿** - 等待人工审核。审核通过后请：

1. 修改 `id` 为正式编号（参考 <skill-dir>/assets/data/cases/drafts/../ 下最大编号 +1，即 assets/data/cases/ 目录）
2. 修改 `status` 为 `approved`
3. 移动文件到 `<skill-dir>/assets/data/cases/drafts/../`（即 assets/data/cases/ 目录）
4. 重命名为 `KB-NNN-两主机NFS集群-节点A管理网业务网复用网口1-down掉网口1后节点B自身虚拟机也被错误触发HA并失败-根因ha服务abort-go本机管理网口状态判定抖动.md`

## 问题描述

两主机NFS集群，节点A管理网业务网复用网口1，down掉网口1后节点B自身虚拟机也被错误触发HA并失败，根因ha服务abort.go本机管理网口状态判定抖动+正常分支未排除本机运行中VM

## 错误码

`0x0000080413FF0002`, `0x01001AD8`, `0xBFFFFFFF`

## 关键日志

```
(见原始报告)
```

## Code References

（无 code_refs）

## 根因分析

节点B 上的 HA 服务（`ha-server` 的 `internal/biz/inspect/job/abort/abort.go`）对其**本机管理网口在线状态**的判定是瞬时快照、无去抖与无集群稳定性前置条件，导致节点B 自身网口 flap 期间“离线/在线”判定反复跳变；同时其“正常分支”的异常虚拟机识别未排除本机自有的运行中虚拟机，本机身份判定（`GetLocalHostID` 返回裸 `os.Hostname()`）在状态未收敛窗口内亦不可靠。三者叠加，使节点B 在网口恢复、corosync 回归集群的瞬间，把自己正在运行的虚拟机误判为进程异常（`FaultTypeAbortFault`）并投递 HA，必然失败。根因代码定位：`abort.go:50-58`（分支判定）、`abort.go:205`（本机识别）、`abort.go:408-416`（异常 VM 入池）、`abort.go:431-465`（过滤未覆盖 AbortFault）、`cluster.go:146`（本机 ID 取 `os.Hostname()`）。

## 解决方案

代码侧治本修复集中在 `ha-server/internal/biz/inspect/job/abort/abort.go`：正常分支的 `getAbnormalVMs`/`mergeAbortVMs` 需排除本机自有运行中 VM；`abort.go:50-58` 分支切换需以集群稳定（`ClusterServer.IsClusterStable`）与去抖后的网口状态为前置条件；`internal/biz/infra/cluster/cluster.go:146` 的 `GetLocalHostID` 应返回集群稳定 nodeid 而非裸 `os.Hostname()`，并兼容 `vmConf.Host == "cluster"` 语义。配置侧：管理网与业务网物理分离，或为 corosync 增加独立第二心跳环（`ringnumber: 1` + `rrp_mode: active`），两节点场景补充 `two_node: 1`/`wait_for_all: 1` 保护。现场处置：恢复节点B 网口 link、确认集群 quorate、人工核对被误 HA 的虚拟机。详见下文。

## 关联 errors 样本

（无 errors）

---

**生成时间**：2026-09-21 04:50:14
**原始报告**：reports/<ticket-id>/README.md
**生成脚本**：scripts/bin/kb_evolution.sh
