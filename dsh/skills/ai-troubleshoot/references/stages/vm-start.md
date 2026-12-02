
# 虚拟机开机故障排查子场景

## 概述

由 ai-troubleshoot 统一入口自动调用的子场景，专门处理虚拟机启动失败问题。

**通用排查流程** (与 ai-troubleshoot 一致):
1. 提取问题信息
2. 检查/获取日志
3. 收集环境基础信息
4. 搜索关键日志
5. **KB 案例匹配** (重要!)
6. 代码分析
7. 生成诊断报告

## 触发条件

- 用户提到 "开机"、"启动失败"、"VM启动"
- 错误码 0x0100186F (镜像忙)
- 错误码 0x010015BF (启动超时)

## 子场景自动识别

| 关键词 | 子场景 | 错误码 |
|--------|--------|--------|
| 镜像忙 | image-busy | 0x0100186F |
| 启动超时 / 开机卡住 | start-timeout | 0x010015BF |
| 其他 | 通用开机失败分析 | - |

## 执行流程

```
用户问题 (vm-start 场景)
    │
    ▼
┌─────────────────────────────────────────────┐
│  步骤 1: 提取问题信息                        │
│  - 提取 vmid                                │
│  - 提取 host-ip                            │
│  - 提取 error_code                         │
│  - 提取磁盘文件路径                         │
└─────────────────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────────────────┐
│  步骤 2: 检查/获取日志                      │
│  - 检查 /data/tickets/{icare-id}/ 是否存在        │
│  - 如不存在，提示先在管理台「同步日志」      │
│  - 核心日志: sfvt_vtpdaemon.log             │
│  - VM 日志: sfvt_qemu_{vmid}.log            │
└─────────────────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────────────────┐
│  步骤 3: 收集环境基础信息 + 环境健康度        │
│  - 调用 env_collector.sh                    │
│  - 收集版本、补丁、集群信息                  │
│  - 必须调用 env_health_check.sh：            │
│    CPU使用率/内存使用率/负载/ping 四项       │
│    （读黑盒日志，写入报告"环境健康度"章节）  │
└─────────────────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────────────────┐
│  步骤 4: 搜索关键日志                        │
│  - 先查阅 hci-logs-reference.md             │
│  - 搜索 vtpdaemon.log 中的开机相关报错      │
│  - ⚠️ 必须搜索历史日志 (.log.1 等)          │
│  - 关键报错模式:                            │
│    - "镜像忙" / "qemu-nbd"                  │
│    - "启动超时" / "vhost-user"              │
│    - "0x0100186F" / "0x010015BF"            │
└─────────────────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────────────────┐
│  步骤 4.5: KB 案例匹配                       │
│  - 搜索 assets/data/cases/ 中的 KB 案例     │
│  - KB-005: 虚拟机镜像忙                     │
│  - KB-022: 虚拟机关机失败                   │
│  - KB-028: 虚拟机配置问题                   │
│  - 返回匹配的 KB 案例                        │
└─────────────────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────────────────┐
│  步骤 5: 子场景分流                          │
│  - 镜像忙 → image-busy 子场景               │
│  - 启动超时 → start-timeout 子场景          │
│  - 其他 → 通用开机失败分析                  │
└─────────────────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────────────────┐
│  步骤 6: 代码分析                            │
│  - 提取日志中的代码位置 (file:line)         │
│  - 本部署无代码仓库：仅记录代码位置热点    │
│  - 分析 QemuServer.pm 开机逻辑               │
│  - 推理根因                                  │
└─────────────────────────────────────────────┘
    │
    ▼
┌─────────────────────────────────────────────┐
│  步骤 7: 生成诊断报告                        │
│  - 调用 report-generator Skill              │
│  - 输出到 reports/{icare-id}/README.md      │
│  - 包含: 关键日志、根因、解决方案            │
│  - 包含: 匹配的 KB 案例                     │
└─────────────────────────────────────────────┘
```

## 输入参数

| 参数 | 说明 |
|------|------|
| icare-id | 任务标识符 (如 Q2026022400301) |
| vmid | 虚拟机 ID |
| host-ip | 主机 IP |
| disk-file | 磁盘文件名 |

## 日志获取

日志来自平台已同步的工单目录 `/data/tickets/{icare-id}/`（嵌套布局见 `../hci-logs-reference.md`）。目录不存在时不要尝试远程抓取，提示用户先在管理台「DSH诊断」页顶部的工单同步面板点击「同步日志」。

## 关键日志

| 日志 | 用途 |
|------|------|
| sfvt_vtpdaemon.log | 核心业务日志 (必须搜索历史日志) |
| sfvt_qemu_{vmid}.log | VM 详情日志 |
| LOG_ps_user.txt | 进程占用 (镜像忙) |
| LOG_dmesg.txt | 内核日志 (存储问题) |
| blackbox/LOG_iostat.txt、LOG_free.txt、LOG_time.txt | 环境健康度 (CPU/内存/负载基线) |
| vn-blackbox/LOG_ping_statistic.txt | 环境健康度 (网络丢包/rtt) |

## 关键报错模式

```bash
# 镜像忙
grep -E "(镜像忙|qemu-nbd|0x0100186F)" $(find /data/tickets/{icare-id} -name 'sfvt_vtpdaemon.log*' -not -name '*.gz' -type f)

# 启动超时
grep -E "(启动超时|vhost-user|0x010015BF|Connect Socket Failed)" $(find /data/tickets/{icare-id} -name 'sfvt_vtpdaemon.log*' -not -name '*.gz' -type f)

# QMP 控制通道
grep -E "(QMP|控制通道)" $(find /data/tickets/{icare-id} -name 'sfvt_vtpdaemon.log*' -not -name '*.gz' -type f)
```

## 恢复操作

```bash
# 强制关闭
acli vm.stop {vmid}

# 重新开机
acli vm.start {vmid}

# 强制重启
acli vm.reset {vmid}
```

## 子场景说明

### image-busy (镜像忙)

**错误码**: 0x0100186F

**根因**: qemu-nbd-real 进程占用镜像

**排查**:
```bash
grep {vmid} $(find /data/tickets/{icare-id} -name 'LOG_ps_user.txt' -not -name '*.gz' -type f) | grep "vm-disk"
```

### start-timeout (启动超时)

**错误码**: 0x010015BF

**根因**: vhost-user 网络未就绪，QMP 控制通道无法建立

**排查**:
```bash
grep -r "Connect Socket Failed" /data/tickets/{icare-id}/
grep -r "vhost_user" /data/tickets/{icare-id}/
```

## KB 案例参考

| KB 编号 | 错误类型 | 关键词 |
|---------|---------|--------|
| KB-005 | 虚拟机镜像忙 | 镜像忙, qemu-nbd |
| KB-022 | 虚拟机关机失败 | 启动超时, 10000 端口 |
| KB-028 | 虚拟机配置问题 | 配置错误 |
```
