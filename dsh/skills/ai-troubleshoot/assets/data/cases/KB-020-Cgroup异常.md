---
id: KB-020
error_pattern: "Cgroup does not exist|cgroup不完整"
severity: high
tags:
  - VM启动失败
  - Cgroup
created_at: 2026-03-20
updated_at: 2026-03-20
---

# KB-020: Cgroup 组不完整

## 现象描述

```
Cgroup does not exist
runc_start_${vmid}.log 报错
```

## 判断方法

### 1. 查看虚拟机容器启动日志

```bash
acli log get -k 'Cgroup does not exist' -p /sf/log/${date} -f runc_start_${vmid}.log
```

### 2. 检查 cgroup 目录

```bash
# 检查 /mnt/cgroup/cpu 下没有 service 和 compute 目录
acli system cgroup cpu list | grep service
acli system cgroup cpu list | grep compute
```

**判断标准**: 同时命中则为异常

## 解决方案

### 快速恢复方案

```bash
# 切到 mgmt 容器
container_exec -n mgmt-node-agent

# 执行创建 cgroup
acli system create_base_cpu_groups
acli system cgroup cpu init
# 或执行 /sf/bin/create_base_cpu_groups
```

### 彻底解决方案

升级至 HCI 6.10.0R1 及以上版本

---

*最后更新: 2026-03-20*
