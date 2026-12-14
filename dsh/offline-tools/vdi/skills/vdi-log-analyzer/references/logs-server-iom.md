# IOM 日志知识库

> **平台源文档**：`references/server-platform-iom.md`（Docker Swarm 部署，iomplus_* 服务集群）
>
> **server-iom 关键事实**：
> - 平台类型：IOM（运维管理平台，多容器 Docker Swarm 部署）；日志根目录在宿主 `/home/iomlog`（源文档中显示为空占位 ``，以实际部署路径为准）
> - 服务组成：iomplus_ui（nginx 前端，443）、iomplus_httpd（nginx，agent 下载/注册口 8023）、iomplus_web（Django 后端）、iomplus_analyser（分析器）、iomplus_periodic_task/app_graph_task（周期/图任务）、iomplus_cache_data（缓存刷新）、iomplus_idle_vms（Go 闲置机检测 Agent）、iomplus_cmdb（Go 配置管理）
> - 数据底座：mongodb、influxdb（1~4 + alert_data）、prometheus/alertmanager、memcached
> - 日志格式四类：Python（`时间|级别|模块.函数[行] : - 消息`）、Go logrus（cmdb）、Go zap（idle_vms）、nginx combined
> - 日志轮转：Python 约每两周 zip 归档、cmdb 约 5MB 分割、nginx 每日 logrotate
> - 分析工具：`docker service ps`/`docker logs` 判断容器重启与 stdout

## 1. 日志目录结构

> 本节由「1.1 布局树（顶层分区）+ 1.2 目录规则表（行自包含，含完整相对路径）」组成。数据来源：server-platform-iom.md §日志结构。

### 1.1 布局

日志根（宿主 `/home/iomlog`）按 Docker 服务分目录，每目录对应一个容器内日志挂载点：

```
/home/iomlog/                          # IOM 日志根（宿主，drw-r----- root:root）
├── boot.log                           # 部署启动日志（swarm 部署顺序、HOST_IP）
├── web/                               # iomplus_web 后端（容器内 /home/logs）
│   ├── iom/iom_web_info.log           #   主业务日志（当前）
│   ├── iom/iom_web_info.*.log.zip     #   历史归档（约每两周）
│   ├── iom_restart.log                #   Web 进程重启记录
│   └── iom_upgrade.log                #   升级记录
├── analyser/                          # iomplus_analyser（容器内 /home/logs）
│   └── iom/iom_exe.log（+ *.log.zip） #   分析器运行日志
├── periodic/                          # iomplus_periodic_task
│   └── iom/iom_web_info.log（+zip）   #   周期任务运行日志
├── cache/                             # iomplus_cache_data
│   └── iom/iom_web_info.log（+zip）   #   缓存刷新/升级状态日志
├── idle/                              # iomplus_idle_vms（容器内 /usr/local/iom_idle_vms）
│   ├── develop.logger                 #   Go Agent 运行日志
│   └── develop.*.logger.zip           #   历史归档（每日）
├── cmdb/                              # iomplus_cmdb（容器内 /home/logs）
│   ├── cmdb.log                       #   当前日志（logrus）
│   └── cmdb-*.log                     #   按约 5MB 分割的历史
├── httpd/                             # iomplus_httpd（容器内 /var/log/nginx）
│   └── access.log / error.log（+ .N.gz）  # agent 下载/注册口 8023
├── nginx/                             # iomplus_ui（容器内 /var/log/nginx）
│   └── access.log / error.log（+ .N.gz）  # 控制台 443
├── mig/                               # 数据迁移工具（未启用时为空）
├── influxdb/ prometheus/ ui/          # 时序库/监控/前端侧容器日志（多为空）
└── （系统级）/var/log/                 # messages/secure/cron/journal/btmp 等
```

### 1.2 目录规则表

| 目录（完整相对路径） | 日志文件 | 用途 | 读取方式 | 注意 |
| --- | --- | --- | --- | --- |
| `./boot.log` | boot.log | 部署启动日志（swarm deploy 顺序、HOST_IP） | 文本 | 部署/异常定位 |
| `./web/iom/` | iom_web_info.log（+ *.log.zip） | Web 后端主业务日志（登录/5xx/邮件/升级） | 文本 | 先 `grep ERROR`；历史 `unzip -p` |
| `./web/` | iom_restart.log | Web 进程重启记录 | 文本 | 崩溃/重启 |
| `./web/` | iom_upgrade.log | 升级主流程日志 | 文本 | — |
| `./web/` | cc.log / test_mail_server.py / xx.csv | 调试期遗留（可忽略） | 文本 | 1B 空文件/调试脚本/导出数据 |
| `./analyser/iom/` | iom_exe.log（+ *.log.zip） | 分析器日志（analyser.score） | 文本 | 分析/评分任务未执行 |
| `./periodic/iom/` | iom_web_info.log（+zip） | 周期/图任务日志（schedule.periodic、knowledge_gragh.*） | 文本 | 任务调度/图计算异常 |
| `./cache/iom/` | iom_web_info.log（+zip） | 缓存刷新/升级状态（schedule.refresh、system_settings.views.upgrade） | 文本 | 页面数据不刷新 |
| `./idle/` | develop.logger（+ *.logger.zip） | 闲置机检测 Go Agent（TASK FINISH、insert to influx: N） | 文本 | 闲置机检测/开机异常 |
| `./cmdb/` | cmdb.log、cmdb-*.log | Go 配置管理（logrus，配置下发/注册回写） | 文本 | 约 5MB 分割 |
| `./httpd/` | access.log / error.log（+ .N.gz） | agent 下载/注册口 8023 访问日志 | 文本 | 查 `/package/linux/package.json` 请求 |
| `./nginx/` | access.log / error.log（+ .N.gz） | 控制台 443 访问日志 | 文本 | 登录后 `GET /` 异常 |
| `./mig/` | — | 数据迁移工具日志 | 文本 | 未启用时为空 |
| `./influxdb/` `./prometheus/` `./ui/` | — | 时序库/监控/前端容器日志（多为空） | 文本 | 需进容器查看 |
| `/var/log/` | messages、secure、cron、journal、btmp、lastlog | 系统级 syslog/审计 | 文本 | SSH/内核/磁盘问题 |

### 日志格式说明

| 日志类别 | 服务 | 典型格式 | 轮转规则 |
|---|---|---|---|
| Python 业务日志 | web / analyser / periodic_task / app_graph_task / cache_data | `2026-09-20 17:28:16.517\|INFO\|module.func[line] : - 消息` | `xxx.log` → `xxx.YYYY-MM-DD_HH-MM-SS_微秒.log.zip`（约每两周） |
| Go 业务日志（logrus） | cmdb | `time="2026-09-20 18:02:53" level=info msg="..."` | `cmdb.log` → `cmdb-YYYY-MM-DDTHH-MM-SS.mmm.log`（约 5MB） |
| Go Agent 日志（zap） | idle_vms | `2026-09-20T00:10:52.672955+0800 \| INFO \| <pid> \| 消息` | `develop.logger` → `develop.YYYY-MM-DD_HH-MM-SS_微秒.logger.zip` |
| nginx 访问/错误 | ui、httpd | nginx combined：`ip - - [date] "GET /path" status size` | 每日 logrotate（约 11 份）+ `access.log-YYYYMMDD.gz` |

## 2. 日志文件清单

| 日志文件 | 所属服务 | 格式 | 说明 |
|---|---|---|---|
| web/iom/iom_web_info.log | iomplus_web | Python | 主业务日志（登录/5xx/邮件/升级） |
| web/iom_restart.log | iomplus_web | 文本 | Web 进程重启记录 |
| web/iom_upgrade.log | iomplus_upgrade | 文本 | 升级主流程 |
| analyser/iom/iom_exe.log | iomplus_analyser | Python | 分析/评分任务 |
| periodic/iom/iom_web_info.log | iomplus_periodic_task / app_graph_task | Python | 周期/图任务（schedule.periodic、knowledge_gragh.*） |
| cache/iom/iom_web_info.log | iomplus_cache_data | Python | 缓存刷新/升级状态（schedule.refresh） |
| idle/develop.logger | iomplus_idle_vms | Go zap | 闲置机检测 Agent |
| cmdb/cmdb.log | iomplus_cmdb | Go logrus | 配置管理/巡检/注册回写 |
| httpd/access.log、httpd/error.log | iomplus_httpd | nginx | agent 下载/注册口 8023 |
| nginx/access.log、nginx/error.log | iomplus_ui | nginx | 控制台 443 |
| boot.log | 部署 | 文本 | swarm 部署启动 |
| /var/log/messages、secure、cron、btmp | 系统 | syslog | 系统层 |

## 3. 关键日志列表

### 3.1 按问题类别查找（首查路径速查）

| 问题现象 | 首选日志（相对路径） |
|---|---|
| 控制台无法访问/页面 404/证书异常 | nginx/access.log、nginx/error.log |
| Agent 无法下载/升级包 | httpd/access.log（查 `/package/linux/package.json` 请求） |
| 页面 5xx / 登录失败 / 业务流程报错 | web/iom/iom_web_info.log（先 grep ERROR） |
| 分析/评分任务未执行 | analyser/iom/iom_exe.log |
| 周期/图任务失败 | periodic/iom/iom_web_info.log |
| 页面数据不刷新 | cache/iom/iom_web_info.log |
| 配置下发/注册失败 | cmdb/cmdb.log |
| 闲置机检测/开机异常 | idle/develop.logger |
| 升级失败 | web/iom_upgrade.log、cache/iom/iom_web_info.log |
| Web 进程崩溃/重启 | web/iom_restart.log、docker service ps iomplus_web --no-trunc |
| 系统层面（SSH/内核/磁盘） | /var/log/messages、/var/log/secure、journalctl -xe |
| 时序数据缺失 | docker exec 进 influxdb/prometheus 容器 |

### 3.2 关键日志标签/前缀（按字段过滤）

| 前缀/字段 | 说明 | 适用场景 |
|------|------|----------|
| `ERROR` / `Exception` / `Traceback` | Python 日志级别/异常 | web/analyser/periodic/cache |
| `analyser.score` | 分析器评分模块 | 分析任务 |
| `schedule.management.commands.periodic` | 周期任务调度 | periodic |
| `schedule.management.commands.refresh` | 缓存刷新 | cache |
| `knowledge_gragh.*` | 知识图谱/资源成本周期任务 | app_graph_task |
| `optimization.views.email` | 邮件模块 | web |
| `system_settings.views.upgrade` | 升级状态/进度 | web/cache |
| `level=info` / `level=error` | logrus 字段 | cmdb |
| `TASK FINISH` / `insert to influx: N` | idle agent 关键节点 | idle_vms |
| `Go-http-client/1.1` | agent 轮询 UA（httpd access） | agent 下载 |

### 3.3 业务链路关键节点日志

> **资源范围**：本节整合 server-iom 的控制台入口、Agent 下载/注册、Web 后端、分析器、周期/图任务、缓存刷新、配置管理、闲置机检测各服务关键节点日志，源文档 `references/server-platform-iom.md`。

#### 3.3.1 控制台入口（iomplus_ui，HTTPS 443）

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 控制台访问 | 首页/静态资源 | access.log `GET /` 返回 `200` | `400`（协议/端口探测误发）/ 404 / 证书错误 | nginx/access.log、error.log |

#### 3.3.2 Agent 下载/注册口（iomplus_httpd，TCP 8023）

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| Agent 升级包下载 | 定时轮询 | access.log 有 `/package/linux/package.json` 请求（UA `Go-http-client/1.1`） | 无该请求 → agent 到 8023 链路问题 | httpd/access.log |

#### 3.3.3 Web 后端（iomplus_web，Django）

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 登录/业务流程 | 请求处理 | 正常 2xx | 5xx / ERROR / Traceback | web/iom/iom_web_info.log |
| 邮件 | optimization.views.email | — | ERROR | — |
| 升级状态 | system_settings.views.upgrade | — | ERROR | 配合 iom_upgrade.log |
| 进程重启 | 容器重启 | — | iom_restart.log 记录 | docker service ps 核对 |

#### 3.3.4 分析器（iomplus_analyser）

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 分析/评分任务 | analyser.score | 任务执行日志 | 任务未执行/分析结果缺失 | analyser/iom/iom_exe.log |

#### 3.3.5 周期/图任务（iomplus_periodic_task、app_graph_task）

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 周期调度 | schedule.management.commands.periodic | 任务调度成功 | 调度失败 | periodic/iom/iom_web_info.log |
| 知识图谱 | knowledge_gragh.* | 图计算成功 | 图计算异常 | 主机资源成本等 |

#### 3.3.6 缓存刷新（iomplus_cache_data）

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 缓存刷新 | schedule.management.commands.refresh | 缓存更新成功 | 页面数据不刷新 | cache/iom/iom_web_info.log |

#### 3.3.7 配置管理/巡检（iomplus_cmdb，Go）

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 配置下发/注册回写 | cmdb 处理 | `level=info msg=...` | `level=error` | cmdb/cmdb.log（logrus） |

#### 3.3.8 闲置虚拟机检测（iomplus_idle_vms，Go Agent）

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 闲置检测 | 任务完成 | `TASK FINISH` | 检测/开机任务未触发 | idle/develop.logger |
| 时序写入 | influx 写入 | `insert to influx: N` | influx 写失败 | — |

#### 3.3.9 数据底座（监控与时序）

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 时序数据 | influxdb 容器 | 进容器 `influx` 查询 | 时序数据缺失 | volume iomplus_influxdb_*_data |
| 监控抓取/告警 | prometheus/alertmanager | 采集成功 | 采集失败 | 配置在 laganalyser/dockerfiles/business/prometheus/ |
| 文档型数据 | mongodb | — | — | volume iomplus_mongodb_data |
| 缓存 | memcached | — | — | 容器内 |

#### 3.3.10 问题→日志快速定位表

| 问题现象 | 优先查看链路 | 关键日志文件 |
|------|------|------|
| 控制台打不开/404/证书 | §3.3.1 | nginx/access.log、error.log |
| Agent 无法下载/升级包 | §3.3.2 | httpd/access.log |
| 页面 5xx/登录失败 | §3.3.3 | web/iom/iom_web_info.log |
| 分析任务未执行 | §3.3.4 | analyser/iom/iom_exe.log |
| 周期/图任务失败 | §3.3.5 | periodic/iom/iom_web_info.log |
| 页面数据不刷新 | §3.3.6 | cache/iom/iom_web_info.log |
| 配置下发/注册失败 | §3.3.7 | cmdb/cmdb.log |
| 闲置机检测异常 | §3.3.8 | idle/develop.logger |
| 升级失败 | §3.3.3 | web/iom_upgrade.log |
| 时序数据缺失 | §3.3.9 | docker exec influxdb/prometheus |
| 系统层（SSH/内核/磁盘） | — | /var/log/messages、/var/log/secure |

## 4. 错误日志白名单

| 错误关键字 | 出现日志 | 原因说明 | 是否可忽略 |
|---|---|---|---|
| `GET /` 返回 `400` | nginx/access.log | 协议/端口探测误发（正常应为 200） | 是 |
| cc.log（1B 空文件） | web/cc.log | 调试期遗留空文件 | 是 |
| xx.csv（33MB 导出数据） | web/xx.csv | 调试期导出排查数据 | 是 |
| test_mail_server.py | web/test_mail_server.py | 调试遗留脚本 | 是 |
| `log.Warn("target db contains no measurements.")` | cmdb 日志（`cmdb/influxdb/query.go`） | 查询库内无测量项，新库或未采集时为正常 | 是 |
| `log.Warn("doWriteKeelAlive: ... failed.")` | cmdb web 日志（`cmdb/web/handler.go`） | 写存活状态字段失败，属非关键路径 | 视场景 |
| `log.Warn("ProcessExtendWinInterval must be greater than 3600 seconds.")` | pagent 配置日志（`config/config.go`） | 配置值越界被修正 | 是 |
| `log.Warn("Thread Query: NtQuerySystemInformation == nil ...")` | pagent 采集日志（`collector/windows/thread.go`） | 系统接口不可用，线程数据不采集 | 视场景 |

## 5. 分析工具与最佳实践

- **日志根**：宿主 `/home/iomlog`（源文档显示为空占位），目录权限 `drw-r----- root:root`，**只读排查**，勿改/删
- **容器日志**：未挂载到宿主的服务用 `docker logs <container>`；重启判断用 `docker service ps <svc> --no-trunc`
- **历史归档查询**：`unzip -p analyser/iom/iom_exe.<时间戳>.log.zip | grep -iE "error"`
- **实时跟踪**：`tail -f web/iom/iom_web_info.log | grep --line-buffered -iE "error|exception|traceback"`
- **分级排查顺序**：控制台（nginx）→ Agent 下载（httpd）→ 后端（web）→ 分析器/周期/缓存 → 配置管理（cmdb）→ 闲置检测（idle）→ 数据底座（influxdb/prometheus）
