---
id: KB-031
error_pattern: "KVM进程.*异常|KVM.*D状态|KVM.*Z状态|进程状态"
severity: high
tags:
  - VM启动失败
  - KVM进程
created_at: 2026-03-20
updated_at: 2026-03-20
---

# KB-031: KVM 进程异常

## 判断方法

### 1. 检查 KVM 进程状态

```bash
# 查看 KVM 进程
acli --cluster system ps axuf | grep 'kvm -id'

# 进程状态不为 "D" 或 "Z" 则正常
```

### 2. D 状态进程（不可中断睡眠）

**现象描述**: 进程处于 D 状态，无法 kill

**解决方案**:
需要等待 I/O 操作完成或重启主机

### 3. Z 状态进程（僵尸进程）

**现象描述**: 进程已终止但未回收

**解决方案**:
```bash
# 查找父进程
ps -ef | grep ${pid}

# kill 父进程
acli system kill ${parent_pid}
```

---

*最后更新: 2026-03-20*
