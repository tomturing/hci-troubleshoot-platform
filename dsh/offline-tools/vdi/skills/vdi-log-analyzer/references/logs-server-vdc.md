# vdc 日志知识库

> **§3.4 业务链路关键节点日志（18 条链路）已拆分至 `logs-server-vdc-flows.md`**，依据 `references/server-vdc-业务流程.md` 整合。
>
> **server-vdc 关键事实**：
> - 部署形态：HCI 平台管理节点虚拟机内（单 VDC 或集群部署）
> - 18 条核心业务链路：Apache+mod_mvcon 启动 / mod_twf+tcmgrd 长连接 / 终端登录认证 / 资源列表下发 / vm 连接信息分配 / sbc1 连接信息分配 / sbc2 连接信息分配 / pc 纳管连接信息分配 / VDC 代理流量转发 / 虚拟机电源管理 / 虚拟机快照管理 / UPM 文件服务器 / 终端 ECAgent 心跳 / 终端升级策略下发 / 多 VDC 集群同步 / license_ng 许可证管理 / session_ng 会话管理 / 浏览器登录桥接
> - 关键服务进程：Apache httpd (443/8443) + mod_mvcon (TCCM 协议) + mod_twf (tcmgr 长连接) + tcmgrd (终端长连接) + vdid (VDI 主 API) + desktopd (虚拟机连接分配) + vmmgrd (qemu monitor 通信) + cloudmgrd (资源管理) + tsmanager (认证服务，含密码/LDAP/RADIUS/UKEY/TOTP/ATRUST/EXTERN/HID/SMS/TOKEN/DOMAIN_SSO/UDM/NESTED 15+ 类型) + agentd (终端 ECAgent 心跳) + proxy (流量代理) + license_ng (许可证管理) + userd (用户管理+UPM 文件服务器) + session_ng (会话管理)
> - 关键端口：443/8443（Apache）、8871（WorkstationAgentService gRPC pc 纳管）、8888（proxy/SGAX）、3128/8005（spice）、3389（RDP sbc1）、8800-8809（sdx sbc2/pc）
> - **TAG 约定**：各服务以服务名作为日志 TAG（如 `tcmgrd`/`vdid`/`desktopd`/`vmmgrd`/`cloudmgrd`/`tsmanager`/`agentd`/`proxy`/`license_ng`/`userd`/`session_ng`/`Apache`/`mod_mvcon`/`mod_twf`/`BrowserAddon`/`BrowserLogin`），日志关键字以 `服务名: 动作` 格式书写
> - 集群部署：多 VDC 间状态同步（资源/用户/会话/license/UPM），支持 NESTED 嵌套认证（上层 VDC 颁发 token，下层 VDC 信任）
> - **多节点日志（重要）**：VDC 集群部署时，Q 单号日志包下会有多个 `svpnlog_<IP>` 目录（不同节点的日志，按节点 IP 命名）。VDC 的虚拟机接入、用户登录是**负载均衡**的，同一用户的请求可能落在任意节点，分析时**必须逐个节点检查**，不能遗漏。集群同步类问题（`logs-server-vdc-flows.md` §3.4.15）需对比多个节点的对应服务日志。
> - **三类数据载体**：VDC 数据分三类——(1) 文本日志 `sf/log/<service>/*.log`（go 模块服务日志，按服务分子目录）；(2) SQLite 数据库 `sf/etc/db/sqlite3/*.sq3` + `sf/log/{persistence,daemon}/*.sq3` + `sf/log/alarm/alarm.sq3` + `sf/cache/userd/session.sq3`（用 `sqlite3` 命令查询）；(3) sangfor 自定义 DB `sf/etc/db/{sysconf,sso,ub}/*.db`（**非 sqlite 格式**，必须用 `qdbconf` 工具查看，sqlite3 会报 `file is not a database`）。配置目录与数据库清单详见下条「外链索引」。
> - **版本识别**：从 `svpnlog_<IP>/app/appversion` 第一行读取版本号（如 `VDI5.9.1 R3`），去空格标准化为 `VDI5.9.1R3`。不同版本对应不同代码仓库与分支（见下条「外链索引」）。
> - **外链索引（避免重复维护导致漂移，本节不再内联以下内容）**：
>   - 配置目录结构：`sf/etc/` 用户可编辑配置清单、`sf/etc/db/` 数据库格式区分（`.sq3` 用 `sqlite3`、`.db` 用 `qdbconf`）、配置使用要点 → `references/server-platform-vdc.md`「配置目录结构（sf/etc/）」
>   - sqlite3 数据库目录详解：`sf/etc/db/sqlite3/` 文件清单与常用查询、备份与临时文件、注意事项 → `references/server-platform-vdc-db.md`「数据库目录详解（sf/etc/db/sqlite3/）」
>   - 数据库表结构（列名/类型/约束/默认值）→ `references/server-platform-vdc-db.md`；按库或表名定位先查导航 `references/vdc-db-index.md`
>   - 版本识别 → 代码仓库映射 → 分支/TAG 检出步骤 → `references/platform-index.md`「代码仓库分支映射」「版本识别与代码检出」

## 1. 日志目录结构

> 本节由「1.1 布局树（顶层分区）+ 1.2 服务日志目录（同构，仅列文件差异）+ 1.3 异构目录与数据载体（行自包含）」组成。
> 数据来源：server-platform-vdc.md §日志目录结构（权威清单）。

### 1.1 布局

VDC 后端日志主目录为 `sf/log/`（按服务名分子目录，每个服务一个独立目录），系统日志位于 `var/log/`。

```
.                                    # 日志包根（svpnlog_<IP>/ 或解压后的根目录）
├── app/                             # 版本标识（appversion）
├── etc/                             # runtime/{clusterd,iptun}/log 运行时日志
├── sf/                              # ★ sf/log/<service>/ 服务日志主目录（见 1.2）
├── tmp/                             # tcmgrd.txt 临时输出
├── var/                             # ★ var/log/ 系统日志（见 1.3）
└── svpnlog_{IP}.tgz                 # 集群多节点日志包（见 1.3）
```

### 1.2 服务日志目录（`sf/log/<service>/`，同构）

**同构规则**：`sf/log/<service>/` 每个服务一个独立目录，通用文件为 `<service>.log`（主日志）、`grpc.log`（gRPC 通信）、`zion.log`（基础设施）、`task.log`（任务调度）；滚动备份为 `*.log.1.gz`。下表列出各服务目录的**关键/非通用文件**，未列出的通用文件按上述规则推导。

| 服务目录（完整相对路径） | 日志文件 | 用途 |
|---|---|---|
| `sf/log/agentd/` | `agentd.log` `grpc.log` `zion.log` | 终端 Agent 服务 |
| `sf/log/alarm/` | `alarm.log` `alarm.log.1.gz` `alarm.sq3` | 告警 |
| `sf/log/appstackmgrd/` | `appstackmgrd.log` `grpc.log` `task.log` `zion.log` | 应用栈管理 |
| `sf/log/boa/` | `boa.log` `boa.log.1.gz` `login.log` `upload_appstore_file.log` | Web 控制台（BOA） |
| `sf/log/bugreport/` | `bak/` `new/*.txt`（各进程故障上报） | 故障上报（详见 1.3） |
| `sf/log/cloudmgrd/` | `cloudmgrd.log` `cloudmgrd_error.log` `grpc.log` `stack.log` `task.log` `tpllayerapi.log` `tpllayermgr.log` `zion.log` `aksak/log/` | 云管理 |
| `sf/log/cluster/` | `file_sync.log` `agent/` `server/` `fullsync/` | 集群（详见 1.3） |
| `sf/log/clusterd/` | `clusterd.log` | 集群服务 |
| `sf/log/cron/` | `blackbox.log` `check_alarm_system.log` `hids.log` `logcenter.log` `rotate_sqlite_log.log` `rtc_sync.log` `vdi_session_clear.log` `vmexpansion_clean.log` | 定时任务 |
| `sf/log/daemon/` | `customize.log` `service/` `system/`（sq3 归档，详见 1.3） | 守护进程 |
| `sf/log/desktopd/` | `desktopd.log` `grpc.log` `task.log` `zion.log` | 桌面管理 |
| `sf/log/dfwmgrd/` | `dfwmgrd.log` `dfwmgrd_error.log` `grpc.log` `zion.log` | 防火墙管理 |
| `sf/log/httpd/` | `access_log` `error_log` `vdi.log`（无 `<service>.log` 命名） | httpd / VDI 业务 |
| `sf/log/iomproxyd/` | `iomproxyd.log` `grpc.log` `zion.log` | IOM 代理 |
| `sf/log/license_ng/` | `license_ng.log` `server_license.log` `grpc.log` `zion.log` | License 管理 |
| `sf/log/ngswaf/` | `ngswaf_block.log` `ngswaf_start.log` `logs/{boa,openapi}.{access,error}.log` | WAF 防护 |
| `sf/log/opengauss/` | `pg_log/server_*.log` `sql_monitor/opengauss/slow_query_log-*.log` `bin/` `asp_data/opengauss/` `pg_perf/opengauss/` | OpenGauss 数据库 |
| `sf/log/persistence/` | `{alarm,audit,seclog,user}/`（sq3，详见 1.3） | 持久化 |
| `sf/log/php-cgi/` | `php.log` | php-cgi |
| `sf/log/policymgrd/` | `policymgrd.log` `grpc.log` `zion.log` | 策略管理 |
| `sf/log/reboot/` | —（重启记录） | 重启记录 |
| `sf/log/redis/` | `redis.log` `redis-shell.log` | Redis 缓存 |
| `sf/log/scp_auth_agent/` | `authorize_client_log{YYYYMMDD}` | 认证 Agent（按日期归档） |
| `sf/log/spbetter/` | `plugin.log` `plugin1.log` `{YYYYMMDD-HHMMSS.PID}.log` | 特殊应用 |
| `sf/log/taskd/` | `taskd.log` `grpc.log` `zion.log` | 任务调度 |
| `sf/log/tplmgrd/` | `tplmgrd.log` `grpc.log` `task.log` `zion.log` | 模板管理 |
| `sf/log/tsmanager/` | `tsmanager.log` `tsmanager.log.1.gz` | 远程应用 |
| `sf/log/upgrade/` | `upgrade.log` `apppre.log` `auto_upgrade.log` `pre_check.log` `vdc-auto-updater.log` `vdc_upgrade_tool.log` `cfgupdate/` | 升级 |
| `sf/log/userd/` | `userd.log` `grpc.log` `zion.log` | 用户管理 |
| `sf/log/vdid/` | `vdid.log` | 终端接入 |
| `sf/log/vmmgrd/` | `vmmgrd.log` `grpc.log` `stack.log` `task.log` `zion.log` | 虚拟机管理 |
| `sf/log/xcentral_auth_agent/` | —（中央认证 Agent） | 中央认证 |
| `sf/log/xcentral_auth_rest/` | —（中央认证 REST） | 中央认证 |
| `sf/log/ztatoken/` | `ztaevd.log` | ZTA 令牌 |

### 1.3 异构目录与数据载体

| 目录（完整相对路径） | 内容/文件 | 用途 | 归档/时效 | 读取方式 | 注意 |
|---|---|---|---|---|---|
| `sf/log/blackbox/today/` | cpu / memory / disk / container / process / network 等子文件 | 黑匣子系统资源诊断 | 按分钟采集，仅当日 | 文本 | 历史归档为 `sf/log/blackbox/<YYYYMMDD>/`（目录）与 `sf/log/blackbox/<YYYYMMDD>.tgz` |
| `sf/log/persistence/{alarm,audit,seclog,user}/` | 按日期的 `.sq3` | 告警/审计/安全/用户日志持久化 | 按日期归档 | `sqlite3` | 时间戳字段需转本地时区 |
| `sf/log/daemon/service/` `sf/log/daemon/system/` | 按日期的 `.sq3` | 定时任务 / 系统业务归档 | 按日期归档 | `sqlite3` | — |
| `sf/log/bugreport/new/` | 各进程故障上报 `.txt` | 故障上报 | 快照 | 文本 | 含 dcagent / proxyworker / schannel / tcmgrd / tsmanager / vdagentd 等进程；历史在 `sf/log/bugreport/bak/` |
| `sf/log/opengauss/pg_log/` | `server_*.log` | OpenGauss 数据库主日志 | 按日期 | 文本 | 慢查询在 `sf/log/opengauss/sql_monitor/opengauss/` |
| `sf/etc/db/sqlite3/*.sq3` | SQLite 数据库 | 业务配置数据 | — | `sqlite3` | 表结构见 `server-platform-vdc-db.md` |
| `sf/etc/db/{sysconf,sso,ub}/*.db` | sangfor 自定义 DB | 系统 / SSO / 用户配置 | — | **`qdbconf`** | **非 sqlite 格式**，用 `sqlite3` 会报 `file is not a database` |
| `sf/log/alarm/alarm.sq3` `sf/cache/userd/session.sq3` | SQLite 数据库 | 告警 / 用户会话数据 | — | `sqlite3` | — |
| `var/log/` | `kern` `messages` `secure` `cron` `chrony/chronyd.log` `chrony/tracking.log` | 系统日志（内核 / dmesg / 安全 / 定时 / 时间同步） | 轮转 | 文本 | 需 root 或相应服务用户权限读取 |
| `app/appversion` | 单文件 | 版本标识 | — | 文本 | 第一行读版本号（如 `VDI5.9.1 R3`），去空格标准化为 `VDI5.9.1R3`；分支映射见 `references/platform-index.md`「代码仓库分支映射」 |
| `etc/runtime/{clusterd,iptun}/log` | 运行时日志 | clusterd / iptun 运行时输出 | — | 文本 | — |
| `tmp/tcmgrd.txt` | 单文件 | tcmgrd 临时输出 | — | 文本 | — |
| `svpnlog_{IP}.tgz` | 节点日志包 | 集群多节点日志 | — | 需解压 | **集群部署时每个节点一个目录（按节点 IP 命名）；登录/接入走负载均衡，同一请求可能落在任意节点，必须逐个节点检查**，不可遗漏 |

## 2. 日志文件清单

> **结构说明**：VDC 后端日志按服务名分子目录组织（`sf/log/<service>/<service>.log`）。下表按服务维度列出主日志文件（每服务还有 `grpc.log`/`zion.log`/`task.log` 等辅助日志，按需查阅）。源文档 server-platform-vdc.md 无 `## 日志文件` 章节，下表内容来自 §1 目录结构 + 旧 VDC 日志结构文档迁移，需现场核对补充缺失条目。

| 日志文件路径 | 所属模块 | 格式 | 说明 |
|---|---|---|---|
| sf/log/agentd/agentd.log | agentd（PC 工作站代理管理） | 文本 | 终端 Agent 服务日志，处理工作站注册/心跳/远程电源管理/Agent 升级等 |
| sf/log/alarm/alarm.log | alarm（告警） | 文本 | 告警触发与记录日志 |
| sf/log/appstackmgrd/appstackmgrd.log | appstackmgrd（应用栈管理） | 文本 | 应用栈管理服务日志 |
| sf/log/blackbox/today/* | blackbox（黑匣子） | 文本 | CPU/内存/磁盘/容器/进程/网络诊断数据，按分钟采集 |
| sf/log/boa/boa.log | boa（Web 控制台） | 文本 | 控制台访问与登录日志 |
| sf/log/bugreport/new/*.txt | bugreport（故障上报） | 文本 | 各进程故障上报 txt（dcagent/proxyworker/schannel/tcmgrd/tsmanager/vdagentd 等） |
| sf/log/cloudmgrd/cloudmgrd.log | cloudmgrd（云管理） | 文本 | 云资源管控服务日志，集群管理失败、节点通信问题 |
| sf/log/cluster/server/server.log | cluster-server（集群 Server） | 文本 | 集群 Server 端日志（api-manager/api-server/scheduler） |
| sf/log/cluster/agent/agent.log | cluster-agent（集群 Agent） | 文本 | 集群 Agent 端日志 |
| sf/log/clusterd/clusterd.log | clusterd（集群服务） | 文本 | 集群服务主日志 |
| sf/log/cron/*.log | cron（定时任务） | 文本 | 各类定时任务执行日志（blackbox/logcenter/rtc_sync/vdi_session_clear 等） |
| sf/log/daemon/customize.log | daemon（守护进程） | 文本 | 系统定制守护进程日志 |
| sf/log/desktopd/desktopd.log | desktopd（桌面管理） | 文本 | 桌面管理服务日志 |
| sf/log/dfwmgrd/dfwmgrd.log | dfwmgrd（防火墙管理） | 文本 | 防火墙管理服务日志（含 dfwmgrd_error.log） |
| sf/log/httpd/access_log | httpd（Web 服务） | 文本 | httpd 服务访问日志 |
| sf/log/httpd/error_log | httpd（Web 服务） | 文本 | httpd 服务错误日志 |
| sf/log/httpd/vdi.log | httpd（VDI 业务） | 文本 | VDI 业务日志 |
| sf/log/iomproxyd/iomproxyd.log | iomproxyd（IOM 代理） | 文本 | IOM 代理服务日志 |
| sf/log/license_ng/license_ng.log | license_ng（License 管理） | 文本 | 授权日志（含 server_license.log） |
| sf/log/ngswaf/logs/openapi.access.log | ngswaf（WAF 防护） | 文本/JSON | openapi 访问日志（APISIX 风格访问日志可能在此） |
| sf/log/ngswaf/logs/openapi.error.log | ngswaf（WAF 防护） | 文本 | openapi 错误日志 |
| sf/log/ngswaf/logs/boa.access.log | ngswaf（WAF 防护） | 文本/JSON | 控制台页面访问日志 |
| sf/log/ngswaf/logs/boa.error.log | ngswaf（WAF 防护） | 文本 | 控制台页面访问错误日志 |
| sf/log/opengauss/pg_log/server_*.log | opengauss（数据库） | 文本 | OpenGauss 数据库主日志（按日期） |
| sf/log/opengauss/sql_monitor/opengauss/slow_query_log-*.log | opengauss（慢查询） | 文本 | 慢查询日志（按日期） |
| sf/log/persistence/alarm/today.sq3 | persistence-alarm | SQLite | 告警持久化数据库（按日期 sq3 归档） |
| sf/log/persistence/audit/today.sq3 | persistence-audit | SQLite | 审计持久化数据库 |
| sf/log/persistence/seclog/today.sq3 | persistence-seclog | SQLite | 安全日志持久化数据库 |
| sf/log/persistence/user/today.sq3 | persistence-user | SQLite | 用户日志持久化数据库 |
| sf/log/policymgrd/policymgrd.log | policymgrd（策略管理） | 文本 | 策略管理服务日志 |
| sf/log/redis/redis.log | redis（缓存） | 文本 | Redis 缓存日志 |
| sf/log/scp_auth_agent/authorize_client_log* | scp_auth_agent（认证 Agent） | 文本 | 认证 Agent 客户端日志（按日期） |
| sf/log/taskd/taskd.log | taskd（任务调度） | 文本 | taskd 任务执行日志 |
| sf/log/tplmgrd/tplmgrd.log | tplmgrd（模板管理） | 文本 | 模板管理服务日志 |
| sf/log/tsmanager/tsmanager.log | tsmanager（远程应用） | 文本 | 远程应用服务日志 |
| sf/log/upgrade/upgrade.log | upgrade（升级） | 文本 | 升级主日志（含 apppre.log/auto_upgrade.log/pre_check.log/vdc-auto-updater.log 等） |
| sf/log/userd/userd.log | userd（用户管理） | 文本 | 用户管理服务日志 |
| sf/log/vdid/vdid.log | vdid（终端接入） | 文本 | 终端接入服务日志 |
| sf/log/vmmgrd/vmmgrd.log | vmmgrd（虚拟机管理） | 文本 | 虚拟机管理服务日志 |
| sf/log/xcentral_auth_agent/*.log | xcentral_auth_agent（中央认证） | 文本 | 中央认证 Agent 日志（按日期） |
| sf/log/xcentral_auth_rest/*.log | xcentral_auth_rest（中央认证 REST） | 文本 | 中央认证 REST 日志（按日期） |
| sf/log/ztatoken/ztaevd.log | ztatoken（ZTA 令牌） | 文本 | ZTA 令牌验证日志 |
| var/log/kern | Linux 内核 | 文本 | 内核日志 |
| var/log/messages | Linux 系统 | 文本 | 系统 dmesg 日志 |
| var/log/secure | Linux 安全 | 文本 | 安全日志 |
| var/log/chrony/chronyd.log | chrony（时间同步） | 文本 | 时间同步日志 |
| cloudmgrd/log/ | cloudmgrd（云桌面管理，Go） | 文本 | 云桌面/桌面池管理服务日志 |
| desktopd/log/ | desktopd（桌面服务，Go） | 文本 | 桌面实例生命周期日志 |
| vmmgrd/log/ | vmmgrd（虚拟化管理，Go） | 文本 | 虚拟机管理服务日志 |
| vdcmgrd/log/ | vdcmgrd（VDC 能力/许可，Go） | 文本 | VDC 特性与许可检查日志 |
| session_ng/log/ | session_ng（会话服务，Go） | 文本 | 会话登录/退出/锁日志 |
| var/log/zion/ | zion 框架 | 文本 | Go 服务框架运行时日志（各服务共用） |
| web/log/ | VDC Web 前端服务（nginx/portal-api） | 文本 | Portal 与 API 访问日志 |
| var/log/postgresql/ | PostgreSQL | 文本 | VDC 配置库日志 |

## 3. 关键日志列表

### 3.1 trace 串联

VDC 使用 Trace-ID 串联多个服务的日志，实现全链路追踪。

- **Trace-ID 格式**：
  - 标准格式：`trace-{16位十六进制串}` (如 `trace-c4fa015903a84b78`)
  - 简化格式：`{16位十六进制串}` (部分服务无 `trace-` 前缀)
- **传播路径**：用户请求到达 APISIX 网关时生成 Trace-ID → 通过 HTTP Header `X-Trace-Id` 在服务间传递 → 每个服务在日志中写入 Trace-ID → 通过 Trace-ID 重建上下游链路。
- **跨服务追踪命令**：
  ```bash
  # 在所有服务日志目录中搜索（递归各服务子目录）
  grep -r "c4fa015903a84b78" /sf/log/
  grep -r "c4fa015903a84b78" /sf/log/ngswaf/logs/  # APISIX 风格访问日志（如未在 /sf/log/apisix/ 找到）
  ```
- **常见 Trace-ID 链路**：

  | 场景 | 起始服务 | 可能涉及服务 |
  |-----|---------|-------------|
  | 虚拟机创建 | portal-api | portal-api → cloudmanager → apollo → nova → neutron → cinder |
  | 镜像上传 | portal-api | portal-api → glance → cinder (存储后端) |
  | 用户登录 | portal-api | portal-api → keystone → medusa |
  | 资源编排 | portal-api | portal-api → heat → nova → neutron → cinder |
  | 备份恢复 | portal-api | portal-api → cloudmanager → apollo → cinder |

- **log_uuid → trace-id 桥梁**：VDI 使用 MySQL `ulog` 库 (`ulog` 表 + `extra` 表) 记录用户操作审计日志，`ulog.log_uuid` 关联 `extra.column_name='TraceId'` 即可获得技术层 trace-id：
  ```sql
  SELECT * FROM ulog WHERE log_uuid="{log_uuid}";
  SELECT * FROM extra WHERE log_uuid="{log_uuid}" AND column_name="TraceId";
  ```

### 3.2 网关日志

- **APISIX access.log** 位于 `sf/log/apisix/`（如该目录不存在，APISIX 风格的访问日志也可能位于 `sf/log/ngswaf/logs/openapi.access.log`），JSON 格式，保留 24 小时。包含字段：`client_ip` / `request_time` / `request_method` / `request_uri` / `status` / `upstream_addr` / `upstream_response_time` / `trace_id`。
- **APISIX error.log** 位于 `sf/log/apisix/`（或 `sf/log/ngswaf/logs/openapi.error.log`），记录网关错误堆栈。
- **网关日志价值**：记录请求的原始信息（客户端 IP、User-Agent、请求参数）+ 上游服务的响应时间和状态码，可判断请求是否到达系统、在网关层还是后端服务失败。
- **定位方法**：优先从 APISIX 访问日志中查找用户请求，提取 `trace_id`，再到 `sf/log/<service>/` 各服务日志中按 `trace_id` 串联。

### 3.3 blackbox 系统资源

- **位置**：`sf/log/blackbox/today/` (软链接指向当日 `{YYYYMMDD}/` 目录)；历史日期按 `YYYYMMDD.tgz` 压缩归档，需先 `tar -zxf YYYYMMDD.tgz -C sf/log/blackbox/` 解压后再分析。
- **采集频率**：CPU/内存/容器/进程每分钟，磁盘/网络每 5 分钟。
- **目录组织**：`sf/log/blackbox/<YYYYMMDD>/<子文件>`，按日期分目录。`today` 软链接指向当日目录。
- **子文件清单**（按类别）：
  - **系统概览**：`uptime`（运行时长+负载）、`who`（登录用户）、`hosts`（hosts 表）、`route`（路由表）、`ifconfig`（网卡配置）、`vtp_status`（VTP 状态）
  - **CPU**：`cpu`（CPU 总览）、`mpstat`（多核 CPU 统计）、`pidstat_cpu`（进程级 CPU）、`top_cpu`（CPU top 进程）、`interrupts`（中断）、`softirqs`（软中断）
  - **内存**：`free`（内存汇总）、`meminfo`（proc/meminfo）、`slabinfo`/`slabtop`（slab 缓存）、`pidstat_mem`（进程级内存）、`top_mem`（内存 top 进程）、`vmstat`（虚拟内存统计）、`zoneinfo`（NUMA zone）
  - **磁盘**：`df_size`（磁盘空间）、`df_inode`（inode 使用）、`iostat`（I/O 统计）、`pidstat_io`（进程级 I/O）、`mount`（挂载点）
  - **网络**：`sar_net`（网络流量统计）
  - **进程**：`ps`（进程列表）、`pstree`（进程树）、`pidstat_swch`（进程切换）
  - **内核**：`dmesg`（内核日志）
  - **集群**：`cluster`、`cluster_exec`、`cluster_node`、`cluster_service`（集群拓扑与服务状态）
  - **网络配置**：`arp`（ARP 表）、`iptables_filter`（filter 表）、`iptables_nat`（NAT 表）
  - **IPC**：`ipcs`（IPC 资源）
  - **数据库**：`opengauss`（opengauss 状态快照）
- **典型场景**：
  - 系统响应慢：查 `cpu` + `mpstat` + `pidstat_cpu` + `free` + `meminfo` + `iostat` + `sar_net`
  - 服务频繁重启 / OOM：查 `free` + `meminfo` + `pidstat_mem` + `top_mem` + `dmesg`（含 OOM Killer 记录） + `ps`（进程是否存活）
  - 请求超时 / 网络异常：查 `sar_net` + `ifconfig` + `route` + `arp` + `iptables_filter` + `iptables_nat`
  - 磁盘空间不足：查 `df_size` + `df_inode` + `mount` + `iostat`
  - 集群节点异常：查 `cluster` + `cluster_node` + `cluster_service` + `cluster_exec`
  - 进程异常 / 僵尸进程：查 `ps` + `pstree` + `pidstat_swch`

### 3.4 业务链路关键节点日志

> **18 条链路索引**（节点日志详情见 `logs-server-vdc-flows.md`；按现象反查链路见 §3.5）：
>
> §3.4.1 Apache + mod_mvcon 启动 · §3.4.2 mod_twf + tcmgrd 长连接 · §3.4.3 终端登录认证 · §3.4.4 资源列表下发 ·
> §3.4.5 虚拟机连接信息分配 · §3.4.6 sbc1 连接分配 · §3.4.7 sbc2 连接分配 · §3.4.8 pc 纳管连接分配 ·
> §3.4.9 VDC 代理流量转发 · §3.4.10 虚拟机电源管理 · §3.4.11 虚拟机快照管理 · §3.4.12 UPM 文件服务器 ·
> §3.4.13 终端 ECAgent 心跳 · §3.4.14 终端升级策略下发 · §3.4.15 多 VDC 集群同步 · §3.4.16 license_ng 许可证管理 ·
> §3.4.17 session_ng 会话管理 · §3.4.18 浏览器登录桥接

### 3.5 问题→日志快速定位表

> 链路小节详情见 `logs-server-vdc-flows.md`。
> 按"问题现象/排障入口"维度反向索引到具体业务链路（§3.4.1-§3.4.18）的关键日志关键字，便于 LLM 在故障排除时按问题类别定位日志。

| 问题现象 / 排障入口 | 优先查看链路 | 关键日志关键字 | 主要日志文件 |
|------|------|------|------|
| VDC 服务启动失败 / 443 或 8443 端口不通 | §3.4.1 | `Apache: start failed` / `mod_mvcon: load failed` / `Apache: listen failed` / `Apache: ssl load failed` | apache error.log |
| 终端无法接入 / TCCM 握手失败 | §3.4.2 | `tcmgrd: TCCM handshake failed` / `TCCM_ERR_DENY` / `TCCM_ERR_MAXTC` / `tcmgrd: heartbeat timeout` | tcmgrd.log |
| 终端登录失败 / 认证失败 | §3.4.3 | `tsmanager: password failed` / `tsmanager: cert invalid` / `tsmanager: ukey not found` / `tsmanager: radius reject` / `tsmanager: atrust ticket invalid` / `license_ng: license denied` | tsmanager.log / userd.log / license_ng.log |
| 用户名不存在 / 用户查询失败 | §3.4.3 | `userd: user not found` | userd.log |
| NESTED 嵌套认证失败 | §3.4.3 / §3.4.15 | `tsmanager: nested auth failed` / `tsmanager: nested token invalid` / `tsmanager: nested auth reject` | tsmanager.log |
| UDM 接入失败 | §3.4.3 | `tsmanager: udm token invalid` | tsmanager.log |
| 资源列表为空 / 获取失败 | §3.4.4 | `vmmgrd: query vm failed` / `cloudmgrd: query sbc1 failed` / `cloudmgrd: query sbc2 failed` / `cloudmgrd: query pc failed` / `cloudmgrd: ResourceList failed` | cloudmgrd.log / vmmgrd.log |
| 资源列表缓存失效 / token 过期 | §3.4.4 | `cloudmgrd: cache list` / 401 / 503 | cloudmgrd.log |
| 虚拟机连接失败 / spice 端口分配失败 | §3.4.5 | `vmmgrd: vm not running` / `vmmgrd: alloc spice port failed` / `desktopd: tls cert failed` / `desktopd: connect info failed` | desktopd.log / vmmgrd.log |
| vm 未运行 / 状态查询失败 | §3.4.5 | `vmmgrd: query vm status, status=stopped` | vmmgrd.log |
| tls 证书缺失 / 降级 plain | §3.4.5 | `desktopd: tls cert failed` | desktopd.log |
| sbc1 远程应用连接失败 | §3.4.6 | `cloudmgrd: no sbc1 available` / `cloudmgrd: notify sbc1 failed` / `cloudmgrd: connect info failed` | cloudmgrd.log / tsmanager.log |
| sbc1 应用不存在 / 服务器全忙 | §3.4.6 | `cloudmgrd: no sbc1 available` | cloudmgrd.log |
| sbc2 远程应用连接失败 | §3.4.7 | `cloudmgrd: no sbc2 available` / `vmmgrd: notify failed` / `vmmgrd: launch failed` / `cloudmgrd: alloc failed` | cloudmgrd.log / vmmgrd.log |
| sdxhost 端口耗尽 | §3.4.7 | `cloudmgrd: alloc failed` | cloudmgrd.log |
| pc 纳管连接失败 / xagent gRPC 不可达 | §3.4.8 | `vdid: grpc call failed` / `xagent: grpc response failed` / `xagent: grpc response, ... not_online` / `vdid: connect info failed` | vdid.log / xagent（server-pc） |
| pc 离线 / 无本地登录用户 | §3.4.8 | `xagent: grpc response, ... not_online` | vdid.log / server-pc xagent.log |
| VDC 代理流量转发失败 / 直连失败 | §3.4.9 | `proxy: target resolve failed` / `proxy: backend connect failed` / `proxy: forward failed` / `proxy: tunnel failed` / `proxy: tunnel closed` | proxy.log |
| 代理端口被占用 / 后端不可达 | §3.4.9 | `proxy: backend connect failed, errno=<n>` | proxy.log |
| 虚拟机电源操作失败 | §3.4.10 | `vmmgrd: qemu op failed` / `desktopd: PowerOp failed` / `agentd: cleanup failed` | vmmgrd.log / desktopd.log / agentd.log |
| qemu monitor 命令失败 | §3.4.10 / §3.4.11 | `vmmgrd: qemu op failed, code=<n>` / `vmmgrd: snapshot op failed, code=<n>` | vmmgrd.log |
| 虚拟机快照操作失败 | §3.4.11 | `vmmgrd: snapshot op failed` / `desktopd: SnapshotOp failed` / `agentd: sync failed` | vmmgrd.log / desktopd.log / agentd.log |
| 快照数超限 / 磁盘空间不足 | §3.4.11 | `vmmgrd: snapshot op failed` | vmmgrd.log |
| UPM profile 上传/下载失败 | §3.4.12 | `userd: upm upload save failed` / `userd: upm download failed` / `userd: upm sync failed` / `userd: upm writeback failed` | userd.log |
| UPM 存储空间不足 | §3.4.12 | `userd: upm upload save failed, code=<n>` | userd.log |
| UPM 文件冲突 / 跨 vdc 漫游 | §3.4.12 | `userd: upm conflict resolve` / 跨 vdc 通过 UDM 统一管理 | userd.log |
| 终端 ECAgent 心跳超时 / 离线 | §3.4.13 | `agentd: heartbeat timeout` / `agentd: ECAgent offline` / `agentd: send policy failed` | agentd.log |
| 终端升级失败 / 强制升级阻塞 | §3.4.14 | `userd: force upgrade required` / `userd: download failed, errno=<n>` | userd.log |
| 终端升级 MD5 校验失败 | §3.4.14 | `userd: download failed` / MD5 不匹配 | userd.log |
| 多 VDC 集群同步失败 | §3.4.15 | `vdc1: sync send failed` / `vdc2: sync recv failed` / `vdc2: state update failed` | 各 VDC 的对应服务日志 |
| 集群冲突解决 / 网络分区 | §3.4.15 | `vdc2: conflict resolve` / 分区期间独立运行 | 各 VDC 对应服务日志 |
| license 并发数超限 / 接入被拒 | §3.4.16 | `license_ng: license denied, reason=max` | license_ng.log |
| license 过期 | §3.4.16 | `license_ng: license expired` / `license_ng: expire check, ... expire=<过期时间>` | license_ng.log |
| 功能未授权 | §3.4.16 | `license_ng: feature denied` | license_ng.log |
| 会话清理失败 / 会话超时未释放 | §3.4.17 | `session_ng: session create failed` / `session_ng: cleanup failed` / `session_ng: session timeout` / `session_ng: session disconnected` | session_ng.log |
| 会话数超限 / 拒绝新会话 | §3.4.17 | `session_ng: session create failed` | session_ng.log |
| 浏览器登录桥接失败 | §3.4.18 | `BrowserAddon: login not detected` / `BrowserAddon: pipe send failed` / `BrowserAddon: launch failed` / `BrowserLogin: token invalid, fall back to normal login` | apache error.log / 浏览器插件日志 / vdid.log |
| 浏览器插件未安装 | §3.4.18 | 回退 client 手动登录 | apache error.log |
| 浏览器 token 失效回退 | §3.4.18 | `BrowserLogin: token invalid, fall back to normal login` / `tsmanager: portal auth failed` | vdid.log / tsmanager.log |

### 3.6 常见问题首查路径速查

| 问题现象 | 首查路径 |
|---------|---------|
| 服务启动失败 / 端口不通 | `sf/log/<service>/<service>.log`（启动段）+ `var/log/messages`（系统层）+ `blackbox/<日期>/ps`（进程是否存活） |
| 用户登录失败 | `seclog.sq3` + `sf/log/tsmanager/tsmanager.log` + `sf/log/userd/userd.log` + `sslvpn.sq3.svpnuser`（账号状态） |
| VM 接入失败 | `sf/log/desktopd/desktopd.log` + `sf/log/vmmgrd/vmmgrd.log` + `sf/log/vdid/vdid.log` + `sslvpn.sq3.svpnvdi_vm`（VM 状态） |
| 服务频繁重启 | `var/log/messages` + `blackbox/<日期>/{free,meminfo,pidstat_mem,dmesg}`（内存/OOM）+ `bugreport/new/`（core dump 堆栈） |
| 系统响应慢 | `blackbox/<日期>/{cpu,mpstat,pidstat_cpu,free,meminfo,iostat,sar_net}` |
| 集群同步异常 | 各节点 `sf/log/cluster*/` + `sf/log/clusterd/clusterd.log` + 对比各节点 `sslvpn.sq3` |
| License 接入被拒 | `sf/log/license_ng/license_ng.log` + `sslvpn.sq3`（License 配置） |
| UPM 上传/下载失败 | `sf/log/userd/userd.log` + `seclog.sq3`（UPM 操作日志） |
| 远程应用接入失败 | `sf/log/tsmanager/tsmanager.log` + `sf/log/cloudmgrd/cloudmgrd.log` + `rapp_server_state.sq3`（服务器负载） |
| 控制台操作异常 | `audit.sq3` + `sf/log/php-cgi/php.log` + `sf/log/boa/boa.log` + `sf/log/ngswaf/`（WAF 拦截） |

## 4. 错误日志白名单

下表汇总 VDC 后端常见可忽略或需重点关注的错误模式（关键字段从旧 VDC 错误模式文档抽取，原文件已在本次重设计中删除，"是否可忽略"列现场判定）：

| 错误关键字/错误码 | 出现日志 | 原因说明 | 是否可忽略 |
|---|---|---|---|
| `Authentication failed: Invalid token` / `Token validation failed` | keystone.log / portal-api.log | Token 过期 (默认 1 小时)、Redis 缓存失效、Keystone 重启导致 Token 失效；用户重新登录即可恢复 | 是 |
| `Policy check failed` / `Policy doesn't allow` | medusa.log / keystone.policy / cloudmanager.log | 用户角色不包含所需权限、项目/租户权限配置错误、策略文件配置不当；需调整角色/策略而非服务故障 | 是 |
| `Connection pool exhausted` / `QueuePool limit of size 10 overflow 20 reached` | oslo.db (nova/neutron/cinder 等) | 高并发导致连接池耗尽、连接泄漏、MySQL `max_connections` 限制；调整 `pool_size`/`max_overflow` 后恢复 | 是 |
| `Lock wait timeout exceeded` / `Deadlock found when trying to get lock` | oslo.db / mysql | 长事务未提交、并发更新同一资源、数据库死锁；优化事务或 kill 长事务后恢复 | 是 |
| `RabbitMQ connection timeout` / `Queue {queue_name} has {N} messages pending` | rabbitmq*.log / nova.rpc | 消费者处理慢、消费者服务宕机、消息堆积；重启消费者或清理队列后恢复 | 是 |
| `Failed to reconnect to RabbitMQ` / `Unable to connect to AMQP server` | oslo.messaging / rabbitmq*.log | RabbitMQ 服务未运行、网络问题、认证凭据错误；启动 RabbitMQ 或修复网络后恢复 | 是 |
| `ConnectTimeout: HTTPConnectionPool` / `Read timed out` | requests / urllib3 / oslo_service | 目标服务响应慢、网络延迟高、超时设置过短、服务过载；调整超时或扩容后恢复 | 是 |
| `Failed to bind to 0.0.0.0:{port}` / `Address already in use` | oslo_service / socket | 端口已被占用、服务未正常停止、TIME_WAIT 过多；kill 占用进程或调整 TCP 参数后恢复 | 是 |
| `Out of memory: Kill process` / `MemoryError` / `Cannot allocate memory` | kernel / oslo_service | 系统内存耗尽、进程内存泄漏、内存限制过低；重启泄漏服务或扩容内存后恢复 | 是 |
| `No space left on device` / `Cannot write image to disk` | IOError / glance / cinder | 日志/数据库/镜像/卷存储满、临时文件未清理；清理旧日志 `find /sf/log -mtime +30 -delete` 或扩容磁盘后恢复 | 是 |
| `segfault at {address}` / `Worker received SIGSEGV` / `dumped core` | kernel / systemd / oslo_service | 空指针、栈溢出、第三方库 Bug、内存损坏导致服务 Core Dump；GDB 分析堆栈后回滚或修复 | 否 |
| `Zombie process detected` / `<defunct>` | oslo_service / ps | 父进程未正确处理子进程退出、缺少 wait/waitpid、信号处理错误；重启父进程或修复信号处理 | 是 |
| `Failed to spawn instance` / `VM creation failed` | nova.compute / apollo / neutron / cinder | 计算节点资源不足、网络分配失败、卷挂载失败、镜像损坏；需根据具体错误信息定位 | 否 |
| `Port binding failed` / `Router update failed` / `DHCP agent not responding` | neutron-*.log | Neutron Agent 未运行、OVS 配置错误、安全组规则阻止、网络节点故障；重启 Agent 或修复 OVS | 否 |
| `Failed to attach volume` / `Block device mapping failed` / `iSCSI target creation failed` | cinder-*.log / nova.virt | 存储后端不可达、iSCSI 连接失败、卷状态异常、设备已占用；修复存储后端或重置卷状态 | 否 |
| `Image upload failed` / `Connection to backend storage lost` / `ChunkedEncodingError` | glance.api / glance.store / requests | 网络中断、存储后端空间不足、镜像损坏、超时；清理空间或重新上传 | 否 |
| `logger.Warn("logout invaild session, skip it")` | Go 服务日志（`session_ng/internal/service/logout.go`） | 退出一个已失效会话，重复退出时正常 | 是 |
| `zion.LogWarnf("CleanInvalidDataTask failed, err:%v", err)` | policymgrd 日志（`policymgrd/internal/logic/cron/cron_clean_invalid_data.go`） | 清理无效数据失败，下轮重试 | 视场景 |
| `zion.LogWarnf("CheckVDCFeature ... failed, err:%v", err)` | vdcmgrd 日志（`vdcmgrd/internal/logic/cron/cron_check_vdc_ability.go`） | 许可证能力检查失败，降级运行 | 视场景 |
| `LogWarnf("Lock %v=%v failed: %v")` / `UnLock %v failed` | session_ng 日志（`internal/repo/lock.go`） | 会话锁竞争失败/释放失败，属并发常态 | 视场景 |
| `LogWarnf("struct to map failed: encoder %v not found")` | session_ng 日志（`pkg/mapstruct/mapstruct.go`） | 结构体字段无转换器，该字段被跳过 | 是 |
| `LogWarnf("waiting for task done failed: Timeout(%v)")` | session_ng 日志（`internal/task/task.go`） | 任务等待超时，后续按失败处理 | 视场景 |

## 5. 分析工具与日志读取方法

### 5.1 文本日志读取

VDC 文本日志统一在 `sf/log/<service>/<service>.log`，标准 Linux 日志格式 `<时间> [pid/tid] <级别> <TAG>: <内容>` 或 `<时间> <TAG>: <动作>, key=value, ...`。

**按时间范围搜索**（参考 `scripts/search_by_time.sh` 思路）：
```bash
# 在所有服务日志中按时间范围 grep（时间字段在行首）
find /sf/log -name "*.log" -type f | while read f; do
  sed -n "/2026-08-28 10:50:00/,/2026-08-28 11:30:00/p" "$f" | head -100
done

# 按关键字 + 时间过滤
grep -nE "ERROR|FAIL|exception" /sf/log/<service>/<service>.log | grep "2026-08-28 10:5"
```

**按用户名搜索**（参考 `scripts/search_user.sh` 思路）：
```bash
find /sf/log -name "*.log" -type f | while read f; do
  grep -n "<username>" "$f" | head -50
done
```

**错误日志提取**（参考 `scripts/analyze_errors.sh` 思路）：
```bash
KEYWORDS="error|warning|fail|异常|错误|ERROR|WARNING|FAIL|exception|Exception"
find /sf/log -name "*.log" -type f -exec grep -ihEn "$KEYWORDS" {} \; | head -200

# 按错误类型统计
find /sf/log -name "*.log" -type f -exec grep -ihE "$KEYWORDS" {} \; | \
  sed 's/.*\[\(warning\|error\|info\)\].*/\1/' | sort | uniq -c | sort -rn | head -20
```

### 5.2 SQLite 数据库读取（.sq3 文件）

VDC 大量运行时数据存于 SQLite 数据库（`.sq3` 后缀），用 `sqlite3 <file>` 命令查询。常用模式：

```bash
# 通用查询模板（时间戳字段需转换为本地时区可读）
sqlite3 <db>.sq3 "SELECT datetime(<ts_field>,'unixepoch','localtime') t, * FROM <table> WHERE <条件> ORDER BY <ts_field> DESC LIMIT 20;"

# 查看所有表
sqlite3 <db>.sq3 ".tables"

# 查看表结构（DDL + 字段注释）
sqlite3 <db>.sq3 ".schema <table>"
```

**关键 .sq3 文件读取命令**：

| 文件路径 | 查询命令 | 说明 |
|---------|---------|------|
| `sf/log/alarm/alarm.sq3` | `sqlite3 alarm.sq3 "select id, alarm_id, alarm_object_id, datetime(alarm_time,'unixepoch','localtime') t, alarm_resolved_flag, alarm_description from alarm_info order by alarm_time desc limit 20;"` | 告警信息 |
| `sf/log/persistence/audit/<YYYYMMDD>.sq3` | `sqlite3 <YYYYMMDD>.sq3 "select datetime(unix_time,'unixepoch','localtime') as time, * from admin;"` | 管理员控制台操作审计（集群各节点一致） |
| `sf/log/persistence/seclog/<YYYYMMDD>.sq3` | `sqlite3 <YYYYMMDD>.sq3 "select datetime(btime,'unixepoch','localtime') as time, * from log;"` | VDI 用户登录/策略匹配/接入/注销日志（各节点不同） |
| `sf/log/persistence/user/<YYYYMMDD>.sq3` | `sqlite3 <YYYYMMDD>.sq3 "select * from user;"` | 用户日志 |
| `sf/log/daemon/service/<YYYYMMDD>.sq3` | `sqlite3 <YYYYMMDD>.sq3 "select * from service;"` | 服务业务日志（5.9.6+ 区分 service/system 子目录，5.9.6 之前直接在 daemon/ 下） |
| `sf/log/daemon/system/<YYYYMMDD>.sq3` | `sqlite3 <YYYYMMDD>.sq3 "select * from system;"` | 系统日志（5.9.6+） |
| `sf/cache/userd/session.sq3` | `sqlite3 session.sq3 "select * from session;"` | 当前在线用户会话 |
| `sf/cache/userd/statistics.json` | `cat statistics.json | python3 -m json.tool` | 在线数据统计 |

**压缩归档 .sq3.gz 解压**：
```bash
gzip -d /sf/log/persistence/seclog/20260701.sq3.gz   # 解压后得到 20260701.sq3
# 或保持原文件用 zcat：
zcat /sf/log/persistence/seclog/20260701.sq3.gz > /tmp/20260701.sq3 && sqlite3 /tmp/20260701.sq3 "..."
```

### 5.3 低版本 auditlog 二进制日志解析

**背景**：低版本（VDI5.4.x 及更早）的管理日志目录是 `sf/log/persistence/auditlog/`，文件为二进制格式（魔数 `0x26581944` 的 `yyyymmdd.auditlog`），**不能直接 cat/grep/vi 查看**。高版本（5.5+）已改为 `sf/log/persistence/audit/` 下的 sqlite3 格式。

**文件格式**（与源码 `audit_log.h` 一致）：
- Header（8 字节）：魔数 `0x26581944` + 记录数 u16 + dcIndex u16
- 每条记录 240 字节：type(i32) + username(char[64]) + ip(u32) + popdem(u16) + time(char[10] "HH:MM:SS") + oper(char[152]) + result(i16) + index(u8) + count(u8)
- 长日志会被拆成多条 240 字节记录，按 index/count 标记拼接（content 中可能夹杂二进制垃圾字节，需截断到首个 `\x00`）

**解析工具**：`VDI-Auto-Remediation/skills/vdi-log-analyzer/scripts/auditlog_to_csv.py`（路径相对 workspace 根目录）

```bash
# 解析单日二进制管理日志，CSV 输出到 stdout（带 UTF-8 BOM，含表头）
python3 VDI-Auto-Remediation/skills/vdi-log-analyzer/scripts/auditlog_to_csv.py svpnlog_<IP>/sf/log/persistence/auditlog/today/20260814.auditlog

# 输出到文件
python3 VDI-Auto-Remediation/skills/vdi-log-analyzer/scripts/auditlog_to_csv.py -o /tmp/20260814.csv svpnlog_<IP>/sf/log/persistence/auditlog/today/20260814.auditlog

# 结合时间点筛选（CSV 第5列是时间 HH:MM:SS）
python3 VDI-Auto-Remediation/skills/vdi-log-analyzer/scripts/auditlog_to_csv.py <file> | awk -F, '$5 ~ /^11:44/' | head
```

**CSV 列**：`类型, 用户名, 登录IP, 权限, 时间(HH:MM:SS), 结果, 操作内容`。日期来自文件名。类型字段数值含义：0系统配置 / 1dlan / 2防火墙 / 3登录 / 4编辑；结果：0拒绝 / 1成功；权限：0只读 / 1编辑 / 0xff管理员。

### 5.4 sangfor 自定义数据库（非 sqlite）

`sf/etc/db/{sysconf,sso,ub}/*.db` 是 sangfor 自定义格式（文件头 `[depot]`），**不能用 sqlite3 查询**（会报 `file is not a database`），必须用 `qdbconf` 工具：

```bash
qdbconf /sf/etc/db/sysconf/sysconf.db
qdbconf /sf/etc/db/sso/sso.db
qdbconf /sf/etc/db/ub/ub.db
```

### 5.5 Redis 缓存数据库（aof / rdb）

`sf/cache/redis/` 下有 `appendonly.aof`（Redis AOF 持久化文件，可分析 Redis 数据库变更轨迹）与 `dump.rdb`（导出时的 Redis 状态快照）。

```bash
# rdb 解析为 JSON（需安装 rdb 工具）
rdb --command json /sf/cache/redis/dump.rdb > /tmp/redis_dump.json

# aof 文本可直接查看（命令序列）
grep "<关键字>" /sf/cache/redis/appendonly.aof | head -50
```

### 5.6 历史脚本说明

VDC 后端历史上引用过以下 6 个 Python2 脚本：`quick_diagnosis.py` / `trace_analyzer.py` / `error_extractor.py` / `blackbox_reader.py` / `service_status_checker.py` / `log_uuid_query.py`。但当前仓库 `core/` 目录下**不存在**这 6 个脚本（死链），本知识库不引用它们。人工分析按 §5.1-§5.5 命令 + §3 关键日志 + §4 白名单即可。


### 5.7 VDC 日志分析最佳实践

1. **先读问题描述**：了解问题背景（异常时间、现象、影响用户数、复现步骤）再分析日志，避免盲目 grep
2. **时间精确匹配**：使用精确时间点（精确到分钟）快速定位，避免分析过大的日志范围
3. **多节点并行检查**：VDC 集群部署时，每个 `svpnlog_<IP>` 目录都要查，不能遗漏任一节点
4. **多日志关联**：同一时间点查看多个日志文件（服务日志 + 黑匣子 + 数据库），交叉验证
5. **错误优先**：优先搜索 ERROR、WARNING、FAIL 级别日志与异常/错误关键字
6. **黑匣子佐证系统层**：服务异常时先查 `blackbox/<日期>/` 的 CPU/内存/磁盘/网络/进程，排除系统资源瓶颈
7. **数据库佐证业务层**：`sslvpn.sq3` 查用户/VM/策略当前状态，`seclog.sq3` 查用户登录/接入历史，与日志记录比对
8. **代码关联定位根因**：根据日志中的模块名 + 错误关键字定位到具体代码位置（git checkout 对应 TAG 后看源码）
9. **实事求是**：VDC 可能出现日志不全（如轮转覆盖、导出不全）无法分析出结果，应明确说明"通过当前的日志无法分析出结果"，不要强行下结论
10. **集群一致性核查**：怀疑集群同步问题时，对比各节点 `sslvpn.sq3` 与配置文件差异，结合 `clusterd` 日志判断同步链路
