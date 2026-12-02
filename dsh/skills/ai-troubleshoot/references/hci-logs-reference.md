# HCI 日志索引参考

本文档提供虚拟机相关日志文件的索引，告诉在什么场景下应该查看什么日志。

---

## ⚠️ 重要：历史日志文件

**搜索日志时，必须同时搜索主日志和历史日志**。所有服务日志都可能按日期轮转，形成多个版本：

| 格式 | 说明 |
|------|------|
| `sfvt_vtpdaemon.log` | 当前主日志 |
| `sfvt_vtpdaemon.log.1` | 历史日志 1 (昨天或更早) |
| `sfvt_vtpdaemon.log.2.gz` | 历史日志 2 (压缩格式) |
| `sfvt_vtpdaemon.log.3.gz` | 历史日志 3 (压缩格式) |

**适用于所有服务日志**：
- `sfvt_vtpdaemon.log*` - 核心服务
- `sfvt_vtpscheduled.log*` - 调度服务
- `sfvt_vtpperlproxy.log*` - 代理服务
- `sfvt_vtpstatd.log*` - 状态服务
- `sfvt_qemu_{vmid}.log*` - QEMU 进程日志
- 以及其他所有 `sfvt_*.log*` 文件

**常见场景**：
- 错误发生在昨天，但当前日志只记录了今天
- 迁移失败等操作可能在历史日志中才有记录
- **关键报错可能在 `.log.1` 或 `.log.2.gz` 中**

---

## 日志目录结构

> **DSH 诊断部署**：工单包由平台 ticket-sync 解压到 `/data/tickets/<icare-id>/`，每台主机一个 `sp_<管理IP>/` 目录；
> 节点日志位于 `sp_<ip>/sf/log/<N>/...`（旧包）或 `sp_<ip>/cmd-output/<采集任务>/sf/log/<N>/...`（新包）。
> 下面的树从 `sp_<ip>/` 往下展开；`<N>` 是日志分区编号（实测 1、2、23、26），**不是日期**。
> 定位文件一律用 `find /data/tickets/<icare-id> -name '<文件名>'`，不要按固定深度拼路径；`.gz` 轮转日志要先 `zcat`。

```
/data/tickets/{icare-id}/{sp-ip}/            # sp_<管理IP>；新包在 sf/、cfs/ 之外还会多一层 cmd-output/<采集任务>/
├── sf/
│   ├── log/
│   │   ├── 17/                    # VT 日志目录（分区编号，非日期）
│   │   │   └── sfvt_vtpdaemon.log
│   │   ├── 20/                    # VT 日志目录（分区编号，非日期）
│   │   │   ├── sfvt_vtpdaemon.log       # 业务三大服务 - 核心
│   │   │   ├── sfvt_vtpperlproxy.log    # 代理服务
│   │   │   ├── sfvt_vtpscheduled.log    # 转发服务
│   │   │   ├── sfvt_vtpstatd.log        # 状态服务
│   │   │   ├── sfvt_vtp-vmstatusd.log   # 虚拟机状态服务
│   │   │   ├── sfvt_vtsn_server.log     # 授权服务
│   │   │   ├── sfvt_vtsn_tool.log       # 授权工具
│   │   │   ├── sfvt_vtp-datareportd.log      # 报表收集
│   │   │   ├── sfvt_vtp-datareport-server.log # 报表提供
│   │   │   ├── sfvt_vtp-guest-getdata-server.log # 虚拟机报表透传
│   │   │   ├── sfvt_vtpmaild.log        # 邮件通知
│   │   │   ├── sfvt_vtpalertd.log       # 告警服务
│   │   │   ├── sfvt_qemu_{vmid}.log     # 虚拟机 qemu 日志
│   │   │   ├── kernel.log               # 内核日志
│   │   │   ├── vt/
│   │   │   │   ├── ha.log               # HA 服务
│   │   │   │   ├── sfvt_vtprgm.log      # HA 服务
│   │   │   │   └── sfvt_vtpdaemon.log   # 核心服务
│   │   │   └── history/                 # 用户操作记录
│   │   ├── blackbox/{date}/             # 黑盒日志（系统快照）
│   │   │   ├── LOG_*.txt
│   │   │   └── ...
│   │   └── vn/                          # 网络日志
│   │       └── vn-lcp.log
│   └── cfs/                             # 配置文件
│       ├── storage.cfg
│       ├── .members
│       └── nodes/
└── apache2/
    └── access.log                       # Web 服务日志
```

---

## 黑盒日志 (blackbox)

**路径**: `{host-ip}/sf/log/blackbox/{date}/`

**说明**: 系统底层事件快照，每天定时生成

| 日志文件 | 说明 | 用途 | 场景 |
|----------|------|------|------|
| LOG_cpuocp.txt | Cpu利用率，mpstat输出 | CPU 负载 | CPU 高、负载高 |
| LOG_df_sffs.txt | SFFS文件系统挂信息 | SFFS 存储状态 | 存储问题、空间不足反证 |
| LOG_df.txt | 磁盘空间利用率 | 磁盘空间 | 磁盘满、空间不足反证 |
| LOG_dmesg.txt | 内核 dmesg，**重要** | 内核日志 | 关注 err、Failed、core |
| LOG_edac_mc.txt | 内存槽错误检查 | 内存硬件 | 内存故障 |
| LOG_free.txt | 内存使用信息 | 内存使用 | 内存不足 |
| LOG_iostat.txt | Cpu及磁盘利用率 | IO 分析 | IO 瓶颈 |
| LOG_mcelog.txt | 内存错误检查 | 内存错误 | 内存故障 |
| LOG_meminfo.txt | 内存分配情况 | 内存详情 | 内存分析 |
| LOG_memtest.txt | 内存测速情况 | 内存性能 | 内存测速 |
| LOG_ps_user.txt | **应用层进程情况** | 查找进程占用 | 镜像忙、进程残留 |
| LOG_sffs_stat.txt | SFFS super_block 状态 | sffs free/used 字段（检测 free 字段溢出） | **空间不足反证、sffs 异常排查** |
| LOG_time.txt | 主机启动时间 + **load average 1/5/15** | 开机时长、主机负载 | 运维信息、**环境健康度：负载** |
| LOG_who.txt | 用户登陆列表 | 登录用户 | 安全审计 |

### 环境健康度四指标黑盒日志速查

排障的**强制前置**步骤：`<skill-dir>/scripts/bin/env_health_check.sh` 按此表提取 CPU/内存/负载/ping 四项，写入报告「环境健康度」章节。

| 指标 | 文件 | 字段/计算 | 采样粒度 | 注意事项 |
|---|---|---|---|---|
| **CPU 使用率** | `LOG_iostat.txt` | `avg-cpu` 行 6 字段 `%user %nice %system %iowait %steal %idle` → `CPU%=100-%idle`（第 6 列） | 2min，全天 | ⚠️ **一个 `[` 时间头下常有 2 组 `avg-cpu`**，须逐 `avg-cpu:` 解析；末尾块可能截断（无 avg-cpu 只有设备表）→ 丢弃 |
| CPU（辅助） | `LOG_cpuocp.txt` | `HH:MM:SS all ...` 行 9 字段，第 9 列 `%idle` → `100-idle` | 2min，**仅工作时段** | ⚠️ 忽略 `Average:` 行与每核行（只认带 `all` 的行）；**不能用于全天统计**，仅作 iostat 交叉校验 |
| **内存使用率** | `LOG_free.txt` | `Mem:` 行（`NF=7`：标签+total/used/free/shared/buffers/cached，kB）→ `used/total×100` | 2min，全天 | 有 `-/+ buffers/cache:` 行时可参考真实 used；`total==0` 保护 |
| 内存（校验） | `LOG_memfree.txt` | `MemAvailable: N kB` | 1min | 与 free 时间不对齐，仅交叉校验，不混入均值 |
| **主机负载** | `LOG_time.txt` | `load average: l1, l5, l15` | 2min，全天 | 判断过载需对比 CPU 核数（iostat/cpuocp 的 `(N CPU)`） |
| **网络 ping** | `vn-blackbox/LOG_ping_statistic.txt`、`LOG_mgmt_ping_statistic.txt` | `N packets transmitted, M received, X% packet loss` + `rtt min/avg/max/mdev` | ~32s | ⚠️ 一个 `[` 头下含**多个目标**，每个统计行归属最近的 `ping <ip>`；`ping_statistic`=集群内、`mgmt_ping`=管理网 |
| 网络（补充） | `LOG_tcpstat.txt`、`LOG_ethtool_statistic.txt` | 连接/tcp 重传统计、网卡错误计数 | 快照 | 配合 ping 判断网络侧问题 |

> 时间头格式 `[YY-MM-DD HH:MM:SS]`（需补全为 20YY）；压缩件 `.zip` 用 `unzip -p`、`.gz` 用 `gunzip -c`（`env_health_check.sh` 已用 Python 标准库自动兼容）。
> **窗口策略**：故障时间±30min；故障时间未知或窗口无样点 → 全量当日（须在报告标注窗口）。

### LOG_ps_user.txt 关键搜索
```bash
# 查找占用镜像的进程
grep "vmid" LOG_ps_user.txt | grep "vm-disk-N"

# 查找 NBD 进程
grep "qemu-nbd" LOG_ps_user.txt

# 查找 KVM 进程
grep "kvm" LOG_ps_user.txt
```

---

## 核心服务日志 (20/ 目录)

### 业务三大服务

| 日志文件 | 说明 | 场景 |
|----------|------|------|
| sfvt_vtpdaemon.log | **核心** 经常查看，配置下发 | VM 启动/停止/创建/迁移 |
| sfvt_vtpperlproxy.log | 代理服务 | API 代理问题 |
| sfvt_vtpscheduled.log | 转发服务 | 任务执行 |

### 平台管理服务

| 日志文件 | 说明 | 场景 |
|----------|------|------|
| sfvt_vtpstatd.log | 状态服务（存储/主机/VM状态） | 状态异常 |
| sfvt_vtp-vmstatusd.log | 虚拟机状态服务 | VM 状态异常 |
| sfvt_vtsn_server.log | **授权服务** | 序列号/KEY问题 |
| sfvt_vtsn_tool.log | 授权工具 | 授权操作 |
| sfvt_vtpalertd.log | 告警服务 | 告警触发 |

### 虚拟机专用

| 日志文件 | 说明 | 场景 |
|----------|------|------|
| kernel.log | **内核日志** 重要 | 硬件错误、驱动、IO、网卡、RAID |
| sfvt_qemu_{vmid}.log | **qemu进程日志** 重要 | VM卡住、启动异常 |
| apache2/access.log | Web访问日志 | Web问题 |
| history/ | 用户操作记录 | 操作审计 |

### 外置存储相关 (FC/iSCSI/NFS)

| 日志文件 | 说明 | 场景 |
|----------|------|------|
| kernel.log | **内核日志** 重要 | FC/iSCSI 驱动、存储连接、IO错误 |
| sfvtk_all.log | SFFS 文件系统日志 | 存储挂载、文件系统错误 |
| multipathd.log | 多路径服务日志 | FC/iSCSI 多路径状态、路径切换 |
| iscsid.log | iSCSI 服务日志 | iSCSI 连接、会话管理 |
| sfvt_vtpstatd.log | 状态服务日志 | 存储挂载、扫盘、存储状态监控 |

---

## vmman 服务日志 (Go，6.12.0+)

**适用版本**: ≥ 6.12.0。6.12.0 起虚拟机的**开机/关机/编辑/迁移/卡住**等生命周期逻辑由 Go 服务 vmman 实现，取代原先 app 的 Perl 逻辑（`sfvt_vtpdaemon` / `QemuServer.pm`）。此类故障**必须优先搜 vmman 日志**，app 日志作为历史版本对照。

**路径**: `{host-ip}/sf/log/{N}/{ident}.log`（`{N}` 为节点编号，如 `9`；也出现在 `/data/tickets/{icare-id}/sp_{节点名}/.../sf/log/{N}/`）

**syslog 落盘规则**: vmman 各组件 `Log.Mode: syslog`（go-zero logx），落盘文件名 = syslog ident + `.log`。

| 日志文件 | 组件 | 端口 | 说明 | 场景 |
|----------|------|------|------|------|
| **conductor.log** | conductor | 21001 | **核心** 虚机生命周期编排（开机/关机/编辑/迁移 workflow） | 所有虚机生命周期故障 |
| domino.rpc.log | domino / litevirt.rpc | 21003 / 21005 | 虚机配置管理 DSL（控制节点 + 计算节点） | 配置转换、下发、slowcall |
| vmman-compute.log | compute | 21002 | 计算节点虚机操作 HTTP 服务 | 单机操作失败 |
| litevirt.log | litevirt | 21005 | 计算节点轻量虚拟化 / QMP 调用 | VM 卡住、QMP 异常 |

**日志行格式**（go-zero logx，`FormatToRawTxt + EnableFields`）:

```
2026-10-09 06:31:09.722561 info [conductor] [2026-10-09T06:31:09.722+0800] [INFO] [writevmconfig/writeconfigworkflow.go:24] [9999] [vmid=8145068149322] Do WriteConfigWorkflow {"trace": "ac8199d8...:3f9c172f:de02abb0"}
```

- 级别字段: `[INFO]` / `[WARN]` / `[ERROR]`
- **代码位置格式（Go）**: `[相对路径/file.go:行号]`，如 `confconvert/convert.go:1210` （本部署未接入代码仓库，仅记录代码位置，不做源码分析）
- **错误码格式**: `[SF_DCODE 0x0000000000FF230E]`（`SF_DCODE` 后的十六进制为唯一定位码）
- trace 字段可串联 conductor → domino → compute 的完整调用链路

**关键搜索**:

```bash
# 定位报错与代码位置（6.12.0+ 开机/编辑故障）
grep -nE "\[ERROR\]|\[WARN\]|error|fail" {log}/conductor.log
# 提取 Go 代码位置
grep -oE "[A-Za-z_][A-Za-z0-9_./-]*\.go:[0-9]+" {log}/conductor.log
# 错误码
grep -oE "SF_DCODE 0x[0-9A-Fa-f]+" {log}/conductor.log
```

---

## vn-blackbox 网络黑盒日志

**路径**: `{host-ip}/sf/log/vn-blackbox/{date}/`

**说明**: 网络状态监控日志，记录详细的网络统计和连接状态

### 核心日志文件

| 日志文件 | 说明 | 用途 | 场景 |
|----------|------|------|------|
| **LOG_ping_statistic.txt** | **节点间 Ping 监控**（每 32 秒向集群其他节点发 5 个 ICMP echo） | 网络连通性测试 | 网络分区、主机离线、节点失联 |
| **LOG_mgmt_ping_statistic.txt** | **管理网 Ping 监控**（跨网段/网关连通性探测） | 管理网连通性测试 | 管理网异常、跨网段不通、网关不可达 |
| LOG_net_fail_slow.txt | 网络慢速检测 | 网络异常时间戳 | 网络抖动 |
| LOG_net_reorder.txt | 网络重排序检测 | 包乱序检测 | 网络质量 |
| LOG_ethtool_statistic.txt | 网卡统计信息 | rx/tx 错误、丢包 | 网卡故障 |
| LOG_ethtool_offload.txt | 网卡卸载特性 | 硬件特性配置 | 性能优化 |
| LOG_sar_dev.txt | 网络流量统计 | rxpck/txpck/s | 流量分析 |
| LOG_tcpstat.txt | TCP 连接状态 | netstat 输出 | 连接分析 |
| LOG_udpstat.txt | UDP 统计信息 | UDP 流量 | 组播/单播分析 |
| LOG_arp.txt | ARP 表信息 | ARP 表项 | ARP 问题 |
| LOG_route.txt | 路由表信息 | 路由条目 | 路由问题 |
| LOG_brctl.txt | 网桥信息 | bridge 配置 | 网桥问题 |
| LOG_ifconfig.txt | 接口配置 | 网卡配置 | 配置检查 |
| LOG_ipaddr.txt | IP 地址信息 | IP 配置 | IP 问题 |
| LOG_interfaces.txt | 接口详情 | 接口状态 | 接口问题 |
| LOG_interrupts.txt | 中断统计 | 中断分配 | 中断问题 |
| LOG_intr.txt | 中断详情 | /proc/interrupts | 中断分析 |
| LOG_iptables.txt | 防火墙规则 | iptables 规则 | 防火墙问题 |
| LOG_lspci_ethernet.txt | 网卡硬件信息 | PCIe 网卡 | 硬件问题 |
| LOG_net_session_statics.txt | 网络会话统计 | 连接统计 | 会话分析 |

### LOG_ping_statistic.txt 关键分析

**格式**：
```log
[26-05-17 18:30:16]***********************************
host-b0a3f20abfa8 # ping 10.10.1.9 -c 5
PING 10.10.1.9 (10.10.1.9) 56(84) bytes of data.
--- 10.10.1.9 ping statistics ---
5 packets transmitted, 5 received, 0% packet loss, time 4085ms
```

**关键搜索**：
```bash
# 检测网络分区（100% 丢包）
grep "100% packet loss" LOG_ping_statistic.txt

# 检测丢包告警
grep "Destination Host Unreachable" LOG_ping_statistic.txt

# 查找特定时间段的 ping 结果
grep "\[26-05-17 11:" LOG_ping_statistic.txt
```

**注意事项**：
- ⚠️ 可能存在压缩文件：`LOG_ping_statistic.txt.zip`
- 需要解压后分析：`unzip LOG_ping_statistic.txt.zip`
- 每个时间戳记录从一个主机视角 ping 其他所有主机

### LOG_mgmt_ping_statistic.txt 关键分析

**用途**：管理网连通性探测，覆盖跨网段/网关/外部管理地址场景。格式与 `LOG_ping_statistic.txt` 一致，每 32 秒一次、每次 5 个 ICMP echo。

**格式**：
```log
[26-08-29 00:00:53]***********************************
host-b0a3f20bca3a # ping 10.50.2.21 -c 5
PING 10.50.2.21 (10.50.2.21) 56(84) bytes of data.
--- 10.50.2.21 ping statistics ---
5 packets transmitted, 5 received, 0% packet loss, time 4073ms
```

**与 LOG_ping_statistic.txt 的分工**：
- `LOG_ping_statistic.txt`：集群内节点间互 ping（同网段，验证节点失联/网络分区）
- `LOG_mgmt_ping_statistic.txt`：管理网/跨网段 ping（验证管理地址可达性、网关、跨子网通信）

**关键搜索**：
```bash
# 检测管理网 100% 丢包
grep "100% packet loss" LOG_mgmt_ping_statistic.txt

# 检测特定管理地址的连通性变化
grep "ping 10.50.2.25 " LOG_mgmt_ping_statistic.txt | grep -E "100% packet loss|0% packet loss"

# 提取丢包起止边界（用于定位管理网故障时段）
awk '/^\[26-/{ts=$0} /ping .* -c 5/{addr=$3; next} /packets transmitted/{loss=$0; sub(/.*transmitted, /,"",loss); sub(/,.*/,"",loss); print ts" | "addr" | "loss}' LOG_mgmt_ping_statistic.txt
```

**注意事项**：
- ⚠️ 可能存在压缩文件：`LOG_mgmt_ping_statistic.txt.zip`
- 需要解压后分析：`unzip LOG_mgmt_ping_statistic.txt.zip`
- 跨网段探测时不同源主机可能 ping 不同目的段，分析时需按源主机分组

### 主机离线 / 网络异常场景必查指引

**⚠️ 当出现以下场景时，必须同时分析 `LOG_ping_statistic.txt` 与 `LOG_mgmt_ping_statistic.txt`**：

- **主机离线告警**（"主机<x.x.x.x>离线，请检查主机或网络是否异常"）
- **地址不通 / 管理地址不可达**
- **corosync token 丢失、集群成员频繁 GATHER 重组**
- **跨网段管理异常、网关不可达**
- **HA 触发但不确定是主机悬挂还是网络侧故障**

**分析步骤**：

1. **定位故障主机视角**：找到对端节点 → 故障主机的探测记录
   ```bash
   grep "ping <故障主机IP> " LOG_ping_statistic.txt
   grep "ping <故障主机IP> " LOG_mgmt_ping_statistic.txt
   ```

2. **提取丢包边界**（关键举证材料，用于判定故障时段）
   ```bash
   awk '/^\[26-/{ts=$0} /ping <故障IP> -c 5/{f=1;next} /packets transmitted/{if(f){print ts": "$0; f=0}}' LOG_ping_statistic.txt
   ```

3. **三项关键举证论证**（用于区分根因）：
   - **故障前正常 → 故障时 100% 丢包 → 重启后立即恢复** → 排除网络侧故障，锁定主机本机悬挂
   - **故障期间对端 → 故障主机 100% 丢包，但对端之间正常** → 排除广播域整体故障，故障隔离在故障主机
   - **管理网 ping 也 100% 丢包** → 排除仅业务端口/服务挂死，IP 栈整体不可达

4. **与 corosync 交叉验证**：ping 首次 100% 丢包时刻应与 corosync token 丢失相差 ±30 秒内（corosync token 默认 5s 超时，ping 探测间隔 32 秒）

**为何 ping 统计是决定性证据**：
- `corosync.log`：只能反映集群成员关系变化，无法证明 IP 层是否真的不可达
- `LOG_tcpstat.txt`：仅有 blackbox 采集时段的快照（通常不覆盖故障最初几小时）
- `LOG_ping_statistic.txt` / `LOG_mgmt_ping_statistic.txt`：**每 32 秒一次、全程连续覆盖**，是唯一能精确锁定"失联瞬时 → 恢复瞬时"边界、并区分"主机悬挂 vs 网络故障"的全程性证据

### LOG_ethtool_statistic.txt 网卡错误分析

**关键指标**：
```
rx_packets: 接收包数
tx_packets: 发送包数
rx_errors: 接收错误数
tx_errors: 发送错误数
rx_missed_errors: 缺失包数
rx_fifo_errors: FIFO 溢出
```

**搜索命令**：
```bash
# 查看网卡错误统计
grep -E "error|drop|collision" LOG_ethtool_statistic.txt

# 查看特定网卡
grep -A 50 "network_interface_card_statistic:eth4" LOG_ethtool_statistic.txt
```

### LOG_sar_dev.txt 流量分析

**格式**：
```log
00:00:54        IFACE   rxpck/s   txpck/s    rxkB/s    txkB/s
00:00:55         eth5   9732.00  20762.00  12176.04  28961.02
```

**关键指标**：
- rxpck/s: 每秒接收包数
- txpck/s: 每秒发送包数
- rxkB/s: 每秒接收 KB
- txkB/s: 每秒发送 KB

---

## 场景 → 日志映射

### 虚拟机开机失败/重启失败

| 日志 | 优先级 | 原因 |
|------|--------|------|
| LOG_ps_user.txt | ⭐⭐⭐ | 进程占用（镜像忙） |
| sfvt_vtpdaemon.log | ⭐⭐⭐ | 启动流程 |
| sfvt_qemu_{vmid}.log | ⭐⭐ | qemu详情 |
| kernel.log | ⭐⭐ | 内核问题 |
| sfvt_01restart.log | ⭐⭐ | 重启日志 |

### 关机失败

| 日志 | 优先级 | 原因 |
|------|--------|------|
| sfvt_vtpdaemon.log | ⭐⭐⭐ | 关机流程 |
| LOG_ps_user.txt | ⭐⭐ | 进程退出 |
| sfvt_99stop.log | ⭐⭐ | 关机日志 |

### 磁盘不可访问

| 日志 | 优先级 | 原因 |
|------|--------|------|
| sfvt_vtpdaemon.log | ⭐⭐⭐ | 磁盘挂载 |
| kernel.log | ⭐⭐⭐ | IO错误 |
| LOG_dmesg.txt | ⭐⭐ | 驱动错误 |
| storage.cfg | ⭐⭐ | 存储配置 |

### 网络问题

| 日志 | 优先级 | 原因 |
|------|--------|------|
| **LOG_ping_statistic.txt (vn-blackbox)** | ⭐⭐⭐ | **节点间 Ping 监控（网络分区/连通性证据）** |
| **LOG_mgmt_ping_statistic.txt (vn-blackbox)** | ⭐⭐⭐ | **管理网 Ping 监控（跨网段/网关连通性证据）** |
| kernel.log | ⭐⭐⭐ | 网卡错误 |
| LOG_dmesg.txt | ⭐⭐ | 驱动问题 |
| vn-lcp.log | ⭐⭐ | 网络日志 |

### 主机离线 / 网络分区

| 日志 | 优先级 | 原因 |
|------|--------|------|
| **LOG_ping_statistic.txt (vn-blackbox)** | ⭐⭐⭐ | **节点间 Ping 监控（决定性证据：全程连续覆盖、区分主机悬挂 vs 网络侧故障）** |
| **LOG_mgmt_ping_statistic.txt (vn-blackbox)** | ⭐⭐⭐ | **管理网 Ping 监控（跨网段/网关探测，管理地址可达性证据）** |
| corosync.log | ⭐⭐⭐ | Corosync 心跳 Token 丢失 |
| zk-managerd.log | ⭐⭐⭐ | Zookeeper 心跳超时 |
| ha.log | ⭐⭐⭐ | HA 集群状态变更 |
| cluster-callback-recorder.log | ⭐⭐⭐ | 集群成员变更事件 |
| LOG_vs_ping.txt (blackbox) | ⭐⭐ | Ping 测试详情 |
| LOG_net_fail_slow.txt (vn-blackbox) | ⭐⭐ | 网络慢速检测 |
| .alert.host_iface_lost_rate.file.info | ⭐⭐ | 网卡丢包告警 |

> **📌 排障要点**：主机离线告警必须同时分析 `LOG_ping_statistic.txt` 与 `LOG_mgmt_ping_statistic.txt`，
> 提取丢包起止边界与 corosync token 丢失时刻交叉验证。详见前文「主机离线 / 网络异常场景必查指引」。


#### corosync.log 心跳分析

**路径**: `{host-ip}/sf/log/{date}/corosync.log`

**关键日志**：
```log
# Token 丢失（默认超时 5000ms）
[TOTEM ] The token was lost in the OPERATIONAL state.

# 节点失败
[TOTEM ] A processor failed, forming new configuration.

# 进入 GATHER 状态
[TOTEM ] entering GATHER state

# Corosync 退出
[MAIN  ] Corosync Cluster Engine exiting with status 100
```

**搜索命令**：
```bash
# 查找 Token 丢失
grep -i "token was lost" corosync.log

# 查找节点失败
grep -i "processor failed" corosync.log

# 查找 Corosync 退出
grep -i "exiting with status" corosync.log
```

#### zk-managerd.log 心跳分析

**路径**: `{host-ip}/sf/log/{date}/zk-managerd.log`

**关键日志**：
```log
# 心跳超时
Connection dropped: outstanding heartbeat ping not received

# 连接状态变更
Transition to CONNECTING: ConnectionDropped
```

**搜索命令**：
```bash
# 查找心跳超时
grep "heartbeat ping not received" zk-managerd.log

# 查找连接断开
grep "Connection dropped" zk-managerd.log
```

#### cluster-callback-recorder.log 集群成员变更

**路径**: `{host-ip}/sf/log/{date}/cluster-callback-recorder.log`

**关键日志**：
```json
{
  "new_onlines": [],
  "offlines": ["host-3473790d0298", "host-3473790e82a5"],
  "new_offlines": ["host-3473790d0298"],
  "onlines": ["host-f46b8c0b3a7a", "host-b0a3f20abfa8"]
}
```

**搜索命令**：
```bash
# 查找主机离线事件
grep "new_offlines" cluster-callback-recorder.log

# 查找特定主机的状态变更
grep "host-xxx" cluster-callback-recorder.log
```

### VM 卡住

| 日志 | 优先级 | 原因 |
|------|--------|------|
| sfvt_qemu_{vmid}.log | ⭐⭐⭐ | qemu详情 |
| LOG_ps_user.txt | ⭐⭐ | 进程状态 |
| kernel.log | ⭐⭐ | 内核问题 |

### 授权问题

| 日志 | 优先级 | 原因 |
|------|--------|------|
| sfvt_vtsn_server.log | ⭐⭐⭐ | 序列号/KEY |
| sfvt_vtsn_tool.log | ⭐⭐⭐ | 序列号/KEY |
| sfvt_authorize_server.log | ⭐⭐⭐ | 序列号/KEY |
| sfvt_authorize_client.log | ⭐⭐⭐ | 序列号/KEY |

### HA 故障

| 日志 | 优先级 | 原因 |
|------|--------|------|
| ha.log | ⭐⭐⭐ | HA日志 |
| sfvt_vtprgm.log | ⭐⭐⭐ | HA服务 |

### 资源问题

| 问题 | 日志 |
|------|------|
| CPU高 | LOG_cpuocp.txt, LOG_iostat.txt |
| 内存满 | LOG_free.txt, LOG_meminfo.txt |
| 磁盘满 | LOG_df.txt |
| IO高 | LOG_iostat.txt |

### 存储空间不足 / VTP 报存储满 ⚠️ 必须交叉验证

**触发条件**：vtpdaemon 日志出现以下任一报错：
- `Storage.pm:check_storage_exhaustion:* | [my_die] 存储空间不足`
- `total size: (xxx), used size: (xxx)` 且两者相等或 `usedrate=1`
- `Storage（xxx）空间不足，通过以下操作来完成空间清理`
- 删除备份 / 创建备份 / 创建虚拟机 / 快照等任务因"空间不足"失败
- `delete backup on storage failed` / `_checkBeforeDelete` / `check_storage_exhaustion`

**⚠️ 关键认知**：VTP 在 `Storage.pm:check_storage_exhaustion` 抛出的"存储空间不足"是**二手判断**，源自 `/proc/sffs/mounts` → `VTPLVMPlugin.pm:_get_sffs_status` 的计算结果。sffs 文件系统 free 字段异常（如 uint64 溢出为 `0xFFFFFFFFFFFFFFFF`）会让 VTP 误判为 100% 满，但物理上磁盘可能几乎是空的。**不能只看 vtpdaemon 就下结论"磁盘满"，必须用黑盒日志反证物理真实状态。**

**必须并行检查的日志**：

| 日志 | 优先级 | 用途 | 关键搜索 |
|------|--------|------|----------|
| `sfvt_vtpdaemon.log*` | ⭐⭐⭐ | 应用层报错原文、调用链、UPID 任务 | `grep "check_storage_exhaustion"` `grep "my_die"` `grep "total size:"` |
| `LOG_df_sffs.txt` | ⭐⭐⭐ | **sffs 文件系统层 df 视图**（决定性反证） | 查 `avail` 列是否为 `0`，对照其他存储是否正常 |
| `LOG_sffs_stat.txt` | ⭐⭐⭐ | **sffs 内部 super_block 状态**（决定性反证） | 查 `free=` 字段是否为 `18446744073709551615`（uint64 溢出）或异常大值 |
| `LOG_df.txt` | ⭐⭐⭐ | 块设备 / 文件系统 df 视图 | 查 `Use%` 是否真为 100% |
| `LOG_mounts.txt` | ⭐⭐ | 挂载点 → 设备映射，确认报错存储对应哪个 `/dev/mapper/...` | `grep <storagename>` 或 `grep <mount_path>` |
| `LOG_vs_mounts.txt` | ⭐⭐ | vs 路径挂载视图 | 同上 |
| `LOG_dmesg.txt` | ⭐⭐ | sffs / 块设备内核报错 | `grep -iE "sffs|scsi|I/O error|read-only"` |
| `LOG_iostat.txt` | ⭐ | IO 瓶颈佐证 | `%util`、`await` |

**交叉验证流程**：

```
1. 从 vtpdaemon 提取报错存储名（如 NAS001-DR）和报错时间点
2. 在 LOG_mounts.txt 中反查存储名 → /dev/mapper/XXX
3. 在 LOG_df_sffs.txt 中查 /dev/mapper/XXX 的 total / avail 列
   - avail = 0 → 怀疑 sffs 异常
   - avail 正常但 vtpdaemon 报满 → 怀疑 VTP 计算逻辑 bug
4. 在 LOG_sffs_stat.txt 中查同设备的 super_block 行
   - free = 18446744073709551615 (= 0xFFFFFFFFFFFFFFFF) → 确认 sffs free 字段溢出
   - used 实际很小（如 56196，~55GB）→ 物理上根本没满
5. 形成对照表：
   | 数据源        | total      | used       | avail/free              | 结论        |
   |---------------|------------|------------|-------------------------|-------------|
   | vtpdaemon 报错 | 76961518977024 | 76961518977024 | 0                  | VTP 误判 100% 满 |
   | LOG_df_sffs   | 73396224   | -          | 0                       | sffs 上报 avail=0 |
   | LOG_sffs_stat | -          | 56196      | 18446744073709551615    | free 字段溢出 |
   | 物理真实状态   | ~70TB      | ~55GB      | ~70TB                   | 实际几乎空 |
6. 根因判断优先级：物理真实 > sffs super_block > sffs df > vtpdaemon 报错
```

**关键陷阱**：
- VTP 计算路径：`_get_sffs_status` 读取 `/proc/sffs/mounts` → `avail -= 100MB`（STORAGE_PRE_SPACE）→ 若 avail < 0 强制为 0 → `used = total - avail = total` → `usedrate = 1` → `check_storage_exhaustion` 触发 `else` 分支 `my_die`。任何一个上游数据异常都会被这一链路放大为"100% 满"。
- `LOG_df_sffs.txt` 与 `LOG_sffs_stat.txt` 采集自同一 sffs 内核接口，但格式不同，必须**两个都看**才能区分"avail 真为 0"与"free 字段溢出被解读为 0"。
- 正常存储示例对照：`used=288 / free=24162696` 是健康值，可用于与本存储对比判断异常。

### 存储空间不足 / VTP 报存储满

⚠️ **不能只看 vtpdaemon**，VTP 报"存储空间不足"是二手判断，必须用黑盒日志反证物理真实状态。详见上文「存储空间不足 / VTP 报存储满」小节。

| 日志 | 优先级 | 用途 |
|------|--------|------|
| `sfvt_vtpdaemon.log*` | ⭐⭐⭐ | 应用层报错原文、调用链 |
| `LOG_df_sffs.txt` | ⭐⭐⭐ | sffs 层 df 视图（avail 是否为 0） |
| `LOG_sffs_stat.txt` | ⭐⭐⭐ | sffs super_block（free 是否溢出为 0xFFFFFFFFFFFFFFFF） |
| `LOG_df.txt` | ⭐⭐⭐ | 块设备 df 视图 |
| `LOG_mounts.txt` | ⭐⭐ | 存储名 → /dev/mapper/ 映射 |
| `LOG_dmesg.txt` | ⭐⭐ | sffs / 块设备内核报错 |

### IO读写失败/VM挂起 (存储问题)

| 日志 | 优先级 | 关键搜索 |
|------|--------|----------|
| **sfvtk_all.log** | ⭐⭐⭐ | `watchdog thread is stuck` / `heartbeat failed` / `ret=-5` |
| **sfvt_qemu_{vmid}.log** | ⭐⭐⭐ | `virtio_blk_handle_rw_error` / `io error` / `errno:5` |
| sfvt_vtpstatd.log | ⭐⭐ | `disk.*size = 0` / `update_asan_iscsi` |
| multipathd.log | ⭐⭐ | `3600b3422` / `path.*down` / `error` |
| kernel.log | ⭐⭐ | `scsi.*error` / `fc.*error` |
| storage.cfg | ⭐⭐ | `lvtype fc` / `storagename` |

---

## 优先级总结

| 优先级 | 日志 | 用途 |
|----------|------|------|
| ⭐⭐⭐ | sfvt_vtpdaemon.log | 核心业务 |
| ⭐⭐⭐ | LOG_ps_user.txt | 进程占用 |
| ⭐⭐⭐ | kernel.log | 内核/硬件 |
| ⭐⭐⭐ | sfvt_qemu_{vmid}.log | VM问题 |
| ⭐⭐ | LOG_dmesg.txt | 驱动/硬件 |
| ⭐⭐ | storage.cfg | 存储配置 |

---

**提示**:
1. 先确定场景 → 查映射表 → 按优先级查看
2. 关注关键词: ERROR、FAILED、reset、Link is Down
3. 多个日志交叉验证