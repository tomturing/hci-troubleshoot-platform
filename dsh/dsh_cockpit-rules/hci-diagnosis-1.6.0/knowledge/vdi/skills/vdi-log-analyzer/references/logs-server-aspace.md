# aSpace 日志知识库

> **平台源文档**：`references/server-platform-aspace.md`（aSpace 平台，UDM + VDC 联动架构）
>
> **server-aspace 关键事实**：
> - 平台类型：aSpace（深信服 aSpace 桌面云，UDM 管理平台 + VDC 联动）；日志根 `/sf/log/`
> - 核心服务（zion 框架 Go 微服务）：vdcmgrd（VDC 管理）、policymgrd（策略管理）、session_ng（会话管理）、dbproxyd（DB 代理 61040）、udmd（代理取资源列表）
> - 汇总日志：`/sf/log/daemon/*.sq3`（按日 SQLite，system/service 两表，**排查问题关键**）
> - Web/控制台：`/sf/log/boa/php.log`（管理员操作 controller/action）、`login.log`
> - 审计/安全：`/sf/log/persistence/audit/`、`seclog/`（sqlite 按日）
> - 黑匣子巡检快照：`/sf/log/blackbox/`（arp/cpu/mem/io/网络/进程时序数据）
> - 日志时间格式四种：中括号、Go/zion 结构化（time/level/msg/file）、syslog、裸时间戳
> - 启动/采集包布局：`app/`、`etc/runtime/`、`sf/cache/`、`sf/log/`、`var/log/`

## 1. 日志目录结构

> 本节由「1.1 布局树（顶层分区）+ 1.2 目录规则表（行自包含，含完整相对路径）」组成。数据来源：server-platform-aspace.md §日志结构。

### 1.1 布局

```
.                                              # aSpace 采集包根
├── svpnlog_<IP>.tgz                           # 原始采集包（顶层）
├── app/appversion                             # 系统版本信息
├── etc/runtime/clusterd/log                   # 集群运行时日志（本包内多空）
├── sf/
│   ├── cache/
│   │   ├── redis/                             # Redis 持久化（appendonly.aof/dump.rdb）
│   │   └── session_ng/                        # 会话缓存（session.sq3/statistics.json）
│   └── log/
│       ├── alarm/                             # 告警：alarm.log、alarm.sq3
│       ├── blackbox/                          # 黑匣子巡检快照：YYYYMMDD/、today/、YYYYMMDD.tgz
│       ├── boa/                               # Web：login.log、php.log
│       ├── bugreport/new|bak/                 # 崩溃日志
│       ├── cron/                              # 定时任务：blackbox/rotate_sqlite_log/rtc_sync/sysctl_conf_check/vdi_session_clear .log
│       ├── daemon/                            # 核心汇总：*.sq3（system/service 表）、today.sq3、customize.log、rotate.log
│       ├── dbproxyd/                          # dbproxyd.log、grpc.log、zion.log
│       ├── httpd/error_log                    # HTTPD 错误日志
│       ├── persistence/                       # audit/、seclog/、auditlog/、retain/
│       ├── policymgrd/                        # policymgrd.log、grpc.log、zion.log
│       ├── redis/                             # redis.log、redis-shell.log
│       ├── session_ng/                        # session_ng.log、grpc.log、zion.log
│       ├── shellcall.txt / syslog.txt         # systemctl 调用链 / 系统信息快照
│       ├── udmd/                              # udmd.log、grpc.log、zion.log
│       ├── upgrade/                           # 升级日志（cfgupdate/）
│       └── vdcmgrd/                           # vdcmgrd.log、grpc.log、zion.log
└── var/log/                                   # messages、kern、secure、cron、chrony/
```

### 1.2 目录规则表

| 目录（完整相对路径） | 日志文件 | 用途 | 读取方式 | 注意 |
| --- | --- | --- | --- | --- |
| `./sf/log/daemon/` | `<YYYYMMDD>.sq3`、today.sq3 | **核心汇总**：system（C/C++ 及 Go>INFO 级日志）、service（关键业务动作）两表，字段 unix_time/level/program/pid/human/msg | sqlite | 排查问题关键；用 sqlite3 查询 |
| `./sf/log/daemon/` | customize.log（+ 轮转） | 日志级别/调试开关下发记录（get_cmd/reset_cmd/level_cmd/level/is_force） | 文本 | 确认故障时段日志级别是否足够 |
| `./sf/log/daemon/` | rotate.log | 日志轮转与保留天数处理 | 文本 | 读 /sf/etc/sinfor/log/log.conf |
| `./sf/log/vdcmgrd/` | vdcmgrd.log、grpc.log、zion.log | VDC 管理核心服务（VDC 能力/特性查询 CheckVDCFeature） | 文本 | zion 格式 |
| `./sf/log/policymgrd/` | policymgrd.log、grpc.log、zion.log | 策略管理（全局/二次认证策略配置与同步） | 文本 | — |
| `./sf/log/session_ng/` | session_ng.log、grpc.log、zion.log | 会话管理（分发/过期/统计导出） | 文本 | — |
| `./sf/log/dbproxyd/` | dbproxyd.log、grpc.log、zion.log | DB 代理（监听 61040） | 文本 | — |
| `./sf/log/udmd/` | udmd.log、grpc.log、zion.log | 代理 aspace 取 VDC 资源列表 | 文本 | 常仅 start log |
| `./sf/log/boa/` | php.log、login.log | 管理员页面操作（controller/action/param/result）、控制台登录 | 文本 | php.log 是管理员操作类问题主入口 |
| `./sf/log/httpd/` | error_log | HTTPD 错误日志（SSL 告警、端口注入） | 文本 | — |
| `./sf/log/persistence/audit/` | `<YYYYMMDD>.sq3`、today.sq3 | 审计日志（管理员操作） | sqlite | 按日 |
| `./sf/log/persistence/seclog/` | `<YYYYMMDD>_netseclog.sq3` | 安全日志（用户/虚拟机视角关键操作） | sqlite | 按日 |
| `./sf/log/persistence/auditlog/` | auditlog.sq3、backup/、today/ | 早期版本审计日志 | sqlite | 当前用 audit/ |
| `./sf/log/persistence/retain/` | privacy_policy_operation | 隐私政策操作留存 | 文本 | — |
| `./sf/log/alarm/` | alarm.log、alarm.sq3 | 告警服务日志与本地告警库 | 文本/sqlite | — |
| `./sf/log/cron/` | blackbox.log、rotate_sqlite_log.log、rtc_sync.log、sysctl_conf_check.log、vdi_session_clear.log | 定时任务脚本日志 | 文本 | — |
| `./sf/log/blackbox/` | `YYYYMMDD/`、today/、`YYYYMMDD.tgz` | 巡检快照（arp/cluster/cpu/df/free/ifconfig/iostat/iptables/mpstat/pidstat/ps/route/sar_net/slab/top/uptime/vmstat） | 文本 | 性能/资源时序分析 |
| `./sf/log/bugreport/new`\|`bak` | `BLOCK-*.txt` 等 | 程序崩溃日志 | 文本 | 卡死堆栈 |
| `./sf/log/redis/` | redis.log、redis-shell.log | Redis 运行/命令行日志 | 文本 | 持久化在 /sf/cache/redis/ |
| `./sf/log/` | shellcall.txt | systemctl 调用核心服务启停日志（含调用者进程链） | 文本 | 服务异常重启线索 |
| `./sf/log/` | syslog.txt | 采集脚本生成系统信息快照（ifconfig/uptime/ps） | 文本 | — |
| `./sf/log/upgrade/` | 升级日志（cfgupdate/） | 升级过程与升级前检查 | 文本 | 采集包内常空 |
| `./var/log/` | messages、kern、secure、cron、chrony/ | 系统级/内核/安全/crond/时间同步日志 | 文本 | 含 `-YYYYMMDD` 轮转 |
| `./app/appversion` | appversion | 系统版本信息 | 文本 | 版本确认 |
| `./sf/cache/` | redis/{aof,rdb}、session_ng/{session.sq3,statistics.json} | 缓存持久化数据 | 二进制 | — |

### 日志格式说明

| 格式 | 示例 | 常见来源 |
|---|---|---|
| 中括号时间 | `[2026-09-11 19:02:02] ...` | daemon/customize、rotate、cron 部分脚本 |
| Go/zion 结构化 | `time="2026-08-12 16:54:41" level=info msg="..." file="xxx.go"` | 所有 zion 框架 Go 微服务（vdcmgrd/policymgrd/session_ng/udmd/dbproxyd） |
| syslog 风格 | `Aug 21 09:04:15 VDI boa.login[30708]: ...` | boa/php、cron 收集的定时任务 |
| 裸时间戳 | `20250308-11:05:17 system -> ...` | shellcall.txt |
| sq3 二进制库 | SQLite 3.x database | daemon/persistence 下 `.sq3` |

系统/内核/CPU/内存/升级日志对应：`/var/log/messages`、`/var/log/kern`、blackbox 中的 cpu/mpstat/pidstat_*、meminfo/free/vmstat、`/sf/log/upgrade/`。

## 2. 日志文件清单

| 日志文件 | 所属模块 | 格式 | 说明 |
|---|---|---|---|
| daemon/*.sq3（system/service） | 核心汇总 | sqlite | C/C++ 模块及 Go>INFO 级日志汇总、关键业务动作 |
| daemon/customize.log | 日志级别控制 | 文本 | 调试开关下发记录 |
| vdcmgrd/（3 文件） | vdcmgrd | zion | VDC 管理核心服务 |
| policymgrd/（3 文件） | policymgrd | zion | 策略管理 |
| session_ng/（3 文件） | session_ng | zion | 会话管理 |
| dbproxyd/（3 文件） | dbproxyd | zion | DB 代理 |
| udmd/（3 文件） | udmd | zion | 代理取资源列表 |
| boa/php.log、login.log | boa / php-cgi | 文本/syslog | 管理员页面操作 / 登录接入 |
| httpd/error_log | httpd | 文本 | Apache/HTTPD 错误 |
| persistence/audit/*.sq3 | audit | sqlite | 管理员操作审计 |
| persistence/seclog/*_netseclog.sq3 | seclog | sqlite | 安全日志 |
| alarm/alarm.log、alarm.sq3 | alarm | 文本/sqlite | 告警 |
| cron/*.log | cron | 文本 | 定时任务 |
| blackbox/YYYYMMDD/ | blackbox | 文本 | 巡检快照 |
| bugreport/new/BLOCK-*.txt | ProcessMonitor/bugreport | 文本 | 卡死/崩溃堆栈 |
| redis/redis.log、redis-shell.log | redis | 文本 | Redis |
| shellcall.txt | systemctl | 文本 | 服务启停调用链 |
| syslog.txt | 采集脚本 | 文本 | 系统信息快照 |
| var/log/messages、kern、secure、chrony/ | 系统 | syslog | 系统级 |

## 3. 关键日志列表

### 3.1 按问题类别查找（首查路径速查）

| 问题类别 / 排查入口 | 首查日志文件 | 关键日志关键字 |
|---|---|---|
| 管理员操作类问题 | /sf/log/boa/php.log | controller/action/param/result |
| 控制台登录/接入问题 | /sf/log/boa/login.log、/var/log/secure | IsHTTPSAccess |
| 业务/服务异常 | 对应服务目录 `<service>.log`/grpc.log + daemon/today.sq3 | zion time/level/msg |
| VDC 能力/联动异常 | /sf/log/vdcmgrd/vdcmgrd.log | CheckVDCFeature |
| 资源列表下发异常 | /sf/log/udmd/udmd.log | 见 §3.3.4 |
| 策略下发异常 | /sf/log/policymgrd/policymgrd.log | — |
| 会话异常 | /sf/log/session_ng/session_ng.log | — |
| 性能/资源问题 | /sf/log/blackbox/today/ | cpu/mem/io/网络/进程快照 |
| 告警问题 | /sf/log/alarm/alarm.log、alarm.sq3 | — |
| 服务异常重启 | /sf/log/shellcall.txt + daemon/*.sq3 | systemctl 调用链 |
| 程序崩溃/卡死 | /sf/log/bugreport/new/ | BLOCK-*.txt |
| 集群/主备切换 | /sf/log/blackbox/*/cluster | IPVS/LVS 状态 |
| 内核/驱动问题 | /var/log/kern、/var/log/messages | — |
| 时间不同步 | /var/log/chrony/chronyd.log、tracking.log | — |

### 3.2 关键日志标签/前缀（按字段过滤）

| 前缀/字段 | 说明 | 适用场景 |
|------|------|----------|
| `time=... level=... msg=... file=...` | zion 框架 Go 微服务结构 | vdcmgrd/policymgrd/session_ng/udmd/dbproxyd |
| `system` 表（daemon/*.sq3） | VDI 通用系统日志汇总 | 排查问题关键 |
| `service` 表（daemon/*.sq3） | 关键业务动作 | — |
| `get_cmd/reset_cmd/level_cmd/level/is_force` | 日志级别控制 | customize.log |
| `IsHTTPSAccess` | HTTPS 接入端口判断 | login.log |
| `CheckVDCFeature` | VDC 能力检查 | vdcmgrd |

### 3.3 业务链路关键节点日志

> **资源范围**：本节整合 server-aspace 的 VPN 登录认证、TC 接入、WebUI、UDM↔VDC 资源下发、防火墙转发、日志收集、升级、AD 改密、证书告警、进程守护各链路关键节点日志，源文档 `references/server-platform-aspace.md`。

#### 3.3.1 VPN 用户登录认证（含集群 HA）

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 接入 | 客户端 → 网关 HTTPS | boa/mod_ssl/mod_twf 处理 | httpd/error_log SSL 告警 | — |
| 认证 | mod_twf 认证 servlet 链（密码/证书/短信/TOTP 等 11 种） | 认证通过 | TWF_LOG AlarmLog | — |
| 认证 | libvdi（LDAP/RADIUS/本地） | — | — | — |
| 会话 | session_ng gRPC Login | session_ng.log 会话创建 | 会话失败 | — |
| 策略 | policymgrd 接入/独占桌面策略 | policymgrd.log | — | — |
| 资源 | udmd 资源列表（UDM 场景推 VDC） | udmd.log | — | — |
| 日志 | vdclogd 记录登录/安全日志 | persistence/seclog/ | — | — |
| 同步 | session_sync 同步会话到集群对端 | — | — | — |
| 防火墙 | fwserver 下发用户规则 | — | — | — |
| HA 切换 | clusterd 心跳故障 → arpnotify 广播 VIP → 新主恢复会话 | — | — | 用户无感切换 |

#### 3.3.2 瘦客户机（TC）接入

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 认证 | tcmgrd TC 登录认证 | tcmgrd 日志 | — | — |
| 记录 | libtcrdb/vdclogd 记录 TC 信息 | — | — | — |
| 同步 | clusterd 集群同步 TC 状态 | — | — | — |
| 配置 | tcmgrd 下发 tcsetting | — | — | — |
| 同步 | tcsession_sync 同步 TC 会话 | — | — | HA 保障连续性 |

#### 3.3.3 WebUI 管理控制台访问

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 接入 | boa HTTPS 443 → mod_ssl/mod_twf | login.log | — | — |
| CGI | login.cgi/cgi_system/gcs_webui | boa/php.log（controller/action/param/result） | — | 管理员操作主入口 |
| 校验 | libclusterdsync 集群会话校验 | 跨节点无感 | — | — |
| 落盘 | 业务 CGI 写 sqlite（libctrl/rdb） | — | — | — |
| 同步 | clusterd cmodctrl 同步配置 | — | — | — |
| 告警 | CGI → sms_proxy → smssp / alarmmailsnd | — | — | — |

#### 3.3.4 UDM 资源列表下发（UDM↔VDC 联动）

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 登录 | session_ng（Login） | session_ng.log | — | — |
| 代理 | udmd → vdcmgrd/vdcproxyd 代理到纳管 VDC | udmd.log | — | 采集包内常仅 start log |
| 查询 | VDC 返回用户资源列表 | vdcmgrd.log（CheckVDCFeature） | — | — |
| 下发 | udmd 推送/汇总 → session_ng 下发 | — | — | — |

#### 3.3.5 防火墙与数据转发

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 配置 | policymgrd 策略 CRUD → dbproxyd 持久化 | — | — | — |
| 下发 | fwserver → iptables/ipset 规则 | fwlog | — | — |
| 转发 | ssl_snat.ko(POST_ROUTING) → snattarget/mselector/urlfilter/qosdriver | dmesg（NF_ACCEPT） | dmesg | 内核态 |
| 统计 | sys_state 周期采集连接/流量 | sys_state 日志 | — | — |

#### 3.3.6 网管监控 / 告警 / 证书

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| SNMP | snmpagent 响应 GET/WALK(161,OID 35047) | snmpagent.ini 日志 | — | — |
| Trap | snmpagent trap(162) | — | — | — |
| 邮件/短信 | alarmmailsnd/SMTP、smssp | alarmmailsnd/smssp 日志 | — | — |
| 证书告警 | sslnotifier 周期扫描 → redis → 邮件/短信 | sslnotifier 日志 | — | — |

#### 3.3.7 业务/安全日志收集

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 收集 | 各模块 WRITELOG(liblogcc UDP 1980/9810) → system.log | — | — | — |
| 分类 | 各模块 unix 套接字 → vdclogd 分类落盘 | vdclogd 日志 | — | 安全日志 /hislog/vdclog/netseclog/*.sq3 |
| 崩溃 | libsslbasefunc bug_report | bugreport/new | — | — |
| 归档 | schedule(ssllogs) 周期归档 SSL 业务日志 | — | — | — |

#### 3.3.8 设备升级

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 传输 | upgrademe 监听 TCP 51111 | /logfs/updateme | — | — |
| 校验 | RSA/crypto_utils 校验 | — | 校验失败 | — |
| 解包 | 解包执行升级脚本 | — | — | — |
| 跨版本 | Step1 配置转换/备份/装 RamOS → Step2 NewOS 重分区/装新内核 | acenter_upgrade_success.sh | system.log | — |

#### 3.3.9 进程守护/卡死告警

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 注册 | 进程向 ProcessMonitor 共享内存注册续约 | — | — | /etc/runtime/processMonitor |
| 监控 | ProcessMonitor 周期检查 | — | 超时未续约 → /var/rlog.txt | — |
| 崩溃 | bugreport 卡死堆栈 | — | /hislog/bugreport/new/BLOCK-*.txt | — |
| 硬件狗 | watchdog_*.ko 每秒喂狗 | dmesg init 成功 | 系统挂死 → 硬件复位 | — |

#### 3.3.10 问题→日志快速定位表

| 问题现象 | 优先查看链路 | 关键日志文件 |
|------|------|------|
| 管理员操作类问题 | §3.3.3 | /sf/log/boa/php.log + persistence/audit/ |
| 登录/接入异常 | §3.3.1 / §3.3.3 | /sf/log/boa/login.log、/var/log/secure |
| 业务/服务异常 | §3.3.1~3.3.4 | 对应服务目录 + daemon/today.sq3 |
| VDC 联动/资源列表异常 | §3.3.4 | vdcmgrd.log、udmd.log |
| 性能/资源问题 | §3.3.5 | blackbox/today/ |
| 告警异常 | §3.3.6 | alarm/alarm.log、alarm.sq3 |
| 服务异常重启 | §3.3.9 | shellcall.txt + daemon/*.sq3 |
| 程序崩溃/卡死 | §3.3.9 | bugreport/new/ |
| 升级失败 | §3.3.8 | /sf/log/upgrade/、system.log |
| 内核/驱动 | — | /var/log/kern、/var/log/messages |

## 4. 错误日志白名单

| 错误关键字 | 出现日志 | 原因说明 | 是否可忽略 |
|---|---|---|---|
| udmd.log 仅 start log（无业务日志） | /sf/log/udmd/ | 非 UDM 场景或不触发资源列表代理时正常 | 视场景 |
| upgrade/ 目录为空（仅 cfgupdate/） | /sf/log/upgrade/ | 采集时段无升级动作属正常 | 是 |
| bugreport/new 与 bak 为空 | /sf/log/bugreport/ | 无崩溃属正常 | 是 |
| clusterd/log、etc/runtime/iptun 为空 | ./etc/runtime/ | 运行时目录，采集包内多空（iptun 已废弃） | 是 |
| `udmd.log 仅 start log（无业务日志）` | /sf/log/udmd/ | 非 UDM 场景或不触发资源列表代理时正常 | 视场景 |
| `upgrade/ 目录为空（仅 cfgupdate/）` | /sf/log/upgrade/ | 采集时段无升级动作属正常 | 是 |
| `bugreport/new 与 bak 为空` | /sf/log/bugreport/ | 无崩溃属正常 | 是 |
| `clusterd/log、etc/runtime/iptun 为空` | ./etc/runtime/ | 运行时目录，采集包内常空（iptun 已废弃） | 是 |

## 5. 分析工具与最佳实践

### 5.1 文本日志读取

```bash
# 按时间范围 grep 服务业务日志（zion 格式时间在行首 time="..."）
grep -E '2026-09-18 1[0-2]:' /sf/log/session_ng/session_ng.log

# 按关键字 + 级别过滤
grep -E 'level=(error|warn)' /sf/log/vdcmgrd/vdcmgrd.log

# 管理员操作追踪（controller/action/param/result）
grep -E 'GetLeftTree|CheckDeviceStatus' /sf/log/boa/php.log

# 服务异常重启调用链（记录调用者进程链）
cat /sf/log/shellcall.txt
```

### 5.2 SQLite 汇总/审计/安全日志读取（`.sq3`）

`daemon/*.sq3`（system/service 表）、`persistence/audit/*.sq3`、`persistence/seclog/*_netseclog.sq3` 均为 SQLite 3 库：

```bash
# 查看表结构（system 表字段：unix_time/level/program/pid/human/msg）
sqlite3 /sf/log/daemon/today.sq3 ".schema system"

# 按级别 + 时间窗查询 system 表（unix_time 需转本地时区）
sqlite3 /sf/log/daemon/today.sq3 \
  "SELECT datetime(unix_time,'unixepoch','localtime'),level,program,msg FROM system \
   WHERE level IN ('ERROR','WARN') ORDER BY unix_time DESC LIMIT 100;"

# 查看关键业务动作（service 表）
sqlite3 /sf/log/daemon/today.sq3 \
  "SELECT datetime(unix_time,'unixepoch','localtime'),program,msg FROM service ORDER BY unix_time DESC LIMIT 50;"

# 审计/安全日志按日查询
sqlite3 /sf/log/persistence/audit/20260918.sq3 ".tables"
sqlite3 /sf/log/persistence/seclog/20260918_netseclog.sq3 ".tables"

# 历史按日归档（未解压直接查）
sqlite3 /sf/log/daemon/20260917.sq3 "SELECT count(*) FROM system WHERE level='ERROR';"
```

### 5.3 黑匣子快照时序分析

`blackbox/today/` 与 `blackbox/YYYYMMDD/` 下为单命令快照（arp/cpu/meminfo/free/vmstat/iostat/mpstat/pidstat_*/df_*/ps/top_*/sar_net/iptables_*/route/cluster），用于性能与资源问题的时序对比：

```bash
# 当日 CPU/内存/IO 快照对比
cat /sf/log/blackbox/today/{cpu,meminfo,free,vmstat}
# 历史快照归档
tar -tzf /sf/log/blackbox/20260917.tgz | head
# 集群 IPVS/LVS 状态
cat /sf/log/blackbox/today/cluster
```

### 5.4 最佳实践

- **汇总日志优先**：`/sf/log/daemon/today.sq3` 的 `system`/`service` 表是排查问题关键
- **服务日志三件套**：每个 Go 微服务目录含 `<service>.log`（业务）/`grpc.log`（通信）/`zion.log`（框架），按需分层看
- **管理员操作排查**：先 `/sf/log/boa/php.log` 定位 controller/action，再看 `persistence/audit/` 与 `seclog/` 确认落库
- **日志级别确认**：`daemon/customize.log` 确认故障时段日志级别是否足够（避免日志缺失误判）
- **时间格式多样**：解析时注意 zion（time=...）、syslog、中括号、裸时间戳四种格式
