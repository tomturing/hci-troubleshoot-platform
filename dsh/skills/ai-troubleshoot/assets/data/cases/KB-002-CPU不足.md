---
id: KB-002
error_code: 0x01001806
error_pattern: "虚拟磁盘.*镜像文件不可访问"
disk_position: ide3
disk_file: vm-disk-3.qcow2
severity: high
tags:
  - VM启动失败
  - 存储不可访问
  - 磁盘3
  - LVM
affected_tasks: []
created_at: 2026-03-20
updated_at: 2026-03-20
---

# KB-002: CPU 不足

## 错误描述

```
此主机剩余可配置CPU不足
错误码: 0x01001801
```

## 根因分析

**根本原因**: 主机 CPU 资源不足，无法满足虚拟机配置需求

## 排查步骤

### Step 1: 检查主机 CPU 占用

```bash
# 查看主机 CPU 占用情况
acli system top
```

### Step 2: 找出高 CPU 占用进程

```bash
# 找出占用 CPU 较高的进程
acli system ps auxf | grep ${PID}
```

### Step 3: 分析进程类型

- 若是虚拟机进程：关闭、迁移或重启该虚拟机
- 若是平台服务：重启异常服务

## 解决方案

1. **关闭部分业务虚拟机**：释放 CPU 资源
2. **迁移虚拟机**：将虚拟机迁移到其他资源空闲的主机
3. **启用 DRS**：配置集群资源调度
4. **扩容 CPU**：增加集群 CPU 资源
5. **重启平台异常服务**

---

*最后更新: 2026-03-20*
