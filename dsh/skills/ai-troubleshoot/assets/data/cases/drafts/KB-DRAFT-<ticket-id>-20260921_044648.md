---
id: KB-DRAFT-<ticket-id>
status: draft
icare_id: <ticket-id>
created_at: 2026-09-21 04:46:48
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

(未提取到，请人工补充)

## 解决方案

(未提取到，请人工补充)

## 关联 errors 样本

（无 errors）

---

**生成时间**：2026-09-21 04:46:48
**原始报告**：reports/<ticket-id>/README.md
**生成脚本**：scripts/bin/kb_evolution.sh
