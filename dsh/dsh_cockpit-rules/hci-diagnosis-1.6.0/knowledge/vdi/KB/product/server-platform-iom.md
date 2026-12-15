# IOM 服务端架构文件

IOM（Intelligent Operation Management，智能运维管理平台）为深信服 VDI 场景的运维分析组件，部署在 PlatOS 上，通过控制台提供界面（`iomplus_ui` 443 端口），并由 `iomplus_httpd`（8023 端口）对外提供 agent 包下载/注册。

系统由 Docker Swarm 编排的容器服务组成

## 环境信息

- 服务端平台：IOM
- platform_key：`server-iom`
- 仓库路径：`git@cs.devops.sangfor.org:VDI/IOM/iom-platform.git`
- 相对目录：`./`
- 知识库路径：kb/vdi-kb/服务端/IOM
- 架构文件：server-platform-iom.md
- 触发条件：IOM 日志路径不为"无"或 IOM 代码路径有效
- 最低支持版本：TODO

## 模块列表

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|---------|---------|---------|---------|---------|
| pagent | pagent | IOM采集器 | `<IOM代码路径>/../iom-pagent` | TODO |
| cmdb | cmdb | IOM 平台 CMDB 服务主程序，对接 InfluxDB/MongoDB/Prometheus，以容器形式部署在服务端，接收 pagent 上报数据做转发，提供 Web 接口与命令行管理 | `<IOM代码路径>/cmdb` | TODO |
| laganalyser | laganalyser | 自动发现新加入监控对象给 Prometheus、打分模型，打分评分监控对象的流畅程度;对pagent上报的数据进行分析 | `<IOM代码路径>/laganalyser` | TODO |
| webui | webui | IOM 平台主前端管理控制台 | `<IOM代码路径>/webui` | TODO |
| GraphicTutorial | GraphicTutorial | 外部访问的图形化应用优化教程文档站。基于 VuePress 2.0-beta.61 + @vuepress/plugin-git，提供 37 类应用（AutoCAD、3dsmax、Office、PS、Solidworks、Revit、CATIA、微信/QQ/钉钉、输入法、浏览器等）的优化配置图文教程 | `<IOM代码路径>/GraphicTutorial` | TODO |
| GraphicTutorial-insideweb | GraphicTutorial-insideweb | 内嵌于 webui 的图形化应用优化教程文档站，展现优化建议 | `<IOM代码路径>/GraphicTutorial-insideweb` | TODO |

## 功能列表
| 功能名称 | 功能模块 | 功能描述 | 依赖模块 | 成功日志 | 异常日志 |
|--------|----------|--------|----------|--------|----------|
| 命令行参数解析 | action | 提供 pagent start/stop/version/release 子命令，注入版本/构建时间 | logger, config, vars | `pagent start success, pid=...` | `-c arg connot be empty` / `-u arg connot be empty` |
| 后台守护启动 | action (cmd_linux.go) | Linux 下 -d 参数 fork 后台进程 | utils | (无显式日志，输出到 stdout) | `Another instance was already running, please try [pagent stop]` |
| 安装包释放 | action (cmd_linux.go) | pagent release 将 pagent 释放到 /opt/pegasus/pagent 或 /usr/local/sangfor/vdi/sbin/pagent 并创建 current 软链接 | utils | `release pagent to ... success!` | `error release package, ...` |
| 停止 pagent | action | pagent stop 通过 pgrep pagent \| xargs kill -SIGTERM 停止 | utils | `stop pagent success.` | `stop pagent failed, ...` |
| 单实例锁 | pagent.go / common/utils | 通过文件锁 GSingleInstanceLock 保证单实例运行 | utils | (无) | `An instance already exists` |
| 环境初始化 | pagent.go (initEnv) | 加载配置、设置日志目录、初始化 InfluxDB tags、自定义配置、HTTPS 证书、Prometheus 端口 | config, logger, tags, custom, utils | `start init environment ...` / `start pagent, version: ...` | `Init influxdb tag failed, err: %v` / `Invalid GIOMProxy URL, err: %v` |
| 定时任务调度 | pagent.go (startCronScheduler) / tasks.go | 基于 go-timewheel 调度 17 个定时任务（采集/上报/告警/VDC/心跳/拓扑/命令等） | tasks, config | (无显式) | `startCronScheduler error` |
| 全量指标采集 | tasks.go (taskGetAllMetricsTimeout) | 每 CollectInterval 秒采集一次全量指标，超时 10s | collector, metrics | `collect success, round: N` | `collect timeout, round: N` |
| 一次性采集 | tasks.go / collector/once.go | 启动时采集一次 OnceInfo | collector | (无显式) | (无) |
| 静态信息采集 | tasks.go (getOneTotalInfo) | 按 Static 周期采集 StaticInfo（含网卡/显卡/内存硬件/RAID） | collector | `static: %+v` | (无) |
| CPU 采集 | agent/collector/linux/cpu.go / windows/cpu.go | 采集 CPU 使用率/频率/turbo | collector, pkg/cpu | (无) | (无) |
| 内存采集 | agent/collector/linux/memory.go / windows/memory.go | 采集内存使用/分页池/非分页池 | collector | `memory: %+v` | (无) |
| 磁盘采集 | agent/collector/linux/disk.go / windows/disk.go | 采集磁盘容量/使用率 | collector | `disk: %+v` | (无) |
| IOStat 采集 | agent/collector/linux/iostat.go | Linux iostat I/O 统计 | collector | `iostat: %+v` | (无) |
| 网卡/网络采集 | agent/collector/linux/netcard.go / network.go | 采集网卡静态信息和网络流量 | collector | `netcard: %+v` / `network: %+v` | (无) |
| 进程采集 | tasks.go (collectProcessMetrics) / windows/process.go | 采集进程 CPU/内存/线程，过滤低占用进程 | collector, config | `Update processExtendInfoCache, length: N` / `len(processInfo): N` | `process query error: ...` / `processInfo is empty.` |
| 进程扩展信息上报 | tasks.go (ProcessExtendWinTask) | 按缓存周期上报 process_extend_win 静态信息 | metrics, config | `ProcessExtendWin metrics length: N` | `processExtendInfoCache is empty.` |
| 线程采集 | tasks.go (collectThreadMetrics) / windows/thread.go | 对高 CPU 进程采集其高 CPU 线程 | collector | `highUsage: %+v` | (无) |
| GPU 采集 (perf) | tasks.go (collectGPUMetrics) / windows/gpu.go | perfGPUWin 采集 NVIDIA GPU 使用率/显存 | collector | `gpu: %+v` | (无) |
| GPU 采集 (DLL) | tasks.go (collectWinInfoByDll) / windows/dll.go | 通过 pagent.dll 采集 NVIDIA GPU/系统池/PageFile | dll, collector | `GPUinfo, %+v` | `getNVIDIAGpuInfo failed, err=...` / `pagent.dll don't has sangfor signature!` |
| VDAgent 采集 | agent/collector/windows/vdagent.go / linux/xc/vdagent.go | 采集 vdagent 交互信息 | collector | `vdagent: %+v` | (无) |
| 用户输入采集 | agent/collector/linux/user_input.go / windows/user_input.go | 键鼠交互计数（工作效率分析） | collector | `interact: %+v` | (无) |
| 键盘/鼠标监听 | agent/collector/linux (StartKeyLogger/StartMouseLogger) | 信创场景后台监听键鼠事件 | MarinX/keylogger | (无) | (无) |
| 软件清单 | agent/collector/windows/software.go / linux/xc/software.go | 采集已安装软件 | collector | `software: %+v` | (无) |
| 服务/驱动 | agent/collector/windows/service_and_driver.go / linux/xc | 采集 Windows 服务和驱动 | collector | `driver: %+v, service: %+v` | (无) |
| 外设采集 | agent/collector/windows/device.go / linux/xc/device.go | USB 外设信息 | collector | `device: %+v` | (无) |
| Temp 文件采集 | agent/collector/windows/temp.go | 采集 Windows temp 目录大小/文件数 | collector | `temp: %+v` | (无) |
| 进程前台运行时间 | agent/collector/windows/process_foreground.go | 采集前台进程运行时间 | collector | `procFore: %+v` | `process.QueryProcForegroundRuntime error = ...` |
| 集群信息采集 | agent/collector/linux/vtp/cluster.go | 1 小时采集一次集群信息 | collector | `cluster: %+v` | (无) |
| 集群关系采集 | agent/collector/linux/vtp/cluster_relation.go | 集群-主机-虚拟机关系表 | collector | (无) | (无) |
| KVM 调度采集 | agent/collector/linux/vtp/kvm.go | 采集 KVM 调度事件信息 | collector | `sched: %+v` | (无) |
| NUMA 采集 | agent/collector/linux/vtp/numa.go | NUMA 节点信息 | collector | `numa: %+v` | (无) |
| RAID 采集 | agent/collector/linux/vtp/raid.go | RAID 信息 | collector | `raid: %+v` | (无) |
| VS 磁盘采集 | agent/collector/linux/vtp/vsdisk.go | VSDisk 静态信息 | collector | `vsDisk: %+v` | (无) |
| 显卡硬件采集 | agent/collector/linux/vtp/graphics_card.go | 显卡硬件静态信息 | collector | `graphic: %+v` | (无) |
| 内存硬件采集 | agent/collector/linux/vtp/memory_hardware.go | 内存硬件信息 | collector | `memoryHardWare: %+v` | (无) |
| VDC 告警采集 | agent/collector/linux/vdc/alarm.go / tasks.go (AlarmTask) | 周期采集 VDC 告警并 PostCMDB | collector, utils | `Alarm report to: %s` | `AlarmTask PostCMDB failed, err: %v` |
| VDC 心跳 | agent/collector/linux/vdc/keepalive.go / tasks.go (keepAliveTask) | 周期上报心跳，state=delete 时退出进程 | collector, utils, address | (无显式成功日志) | `keepalive err: %v` / `KeepAlive query UUID(NodeIP) is empty` |
| VDC 在线用户 | tasks.go (VDCOnlieUserTask) / vdc/monitor.go | 采集在线用户指标上报 InfluxDB | collector, metrics | `VDC OnlineUser report to: ...` | (无) |
| VDC 流量 | tasks.go (VDCTrafficTask) / vdc/monitor.go | 采集流量指标上报 InfluxDB | collector, metrics | `VDC Traffic report to: ...` | (无) |
| VDC 用户登录详情 | tasks.go (VDCUserLoginInfoTask) / vdc/user_login_info.go | 上报用户登录详情到 CMDB | collector, utils, address, custom | `VDC userLoginInfo report to: %s` | `VDCUserLoginInfoTask PostCMDB failed, err: %v` |
| VDC 用户资源详情 | tasks.go (VDCUserResourceInfoTask) / vdc/user_resource_info.go | 上报用户资源详情到 CMDB | collector, utils, address, custom | `VDC userResourceInfo report to: %s` | `VDCUserResourceInfoTask PostCMDB failed, err: %v` |
| VDC 全局拓扑 | tasks.go (TopologyTask) / vdc/global_topology.go | 周期上报全局拓扑到 CMDB | collector, utils, address | `Topology report to: %s` | (无) |
| 普罗米修斯报警 (1min) | tasks.go (doPromAlarm1minsTask) / agent/exporter | 1 分钟过滤上报 prom 指标 | exporter, utils | `GetPromAlarm1Mins` | `get exporter's data error` / `parse exporter's data error` |
| 普罗米修斯报警 (15min) | tasks.go (doPromAlarm15minsTask) / agent/exporter | 15 分钟过滤上报 prom 指标 | exporter, utils | `GetPromAlarm15Mins` | 同上 |
| 普罗米修斯报警 (1h) | tasks.go (doPromAlarm1hTask) / agent/exporter | 1 小时过滤上报 prom 指标 | exporter, utils | `GetPromAlarm1H` | 同上 |
| 普罗米修斯报警 (6h) | tasks.go (doPromAlarm6hTask) / agent/exporter | 6 小时过滤上报 prom 指标 | exporter, utils | `GetPromAlarm6H` | 同上 |
| 指标上报 InfluxDB | common/metrics (Report2InfluxDB) / tasks.go (taskReportAllMetrics) | 每 UploadInterval 秒将 influxData 上报到 iomporxy /points/ | metrics, utils | `push totalinfo success!` / `report all metrics success...` | `push totalinfo failed, ...` / `push totalinfo empty!` |
| 配置读写 | config/config.go | viper 加载/默认值/dump 配置文件 | utils, vars | `current config: %+v` | (无) |
| 自定义配置 | config/custom/config.go | 持久化 VDC 用户登录/资源更新时间到 /opt/pegasus/custom_config.json | logger | (无) | `Read custom config files error, err: %v` |
| 命令下发 | commandHandle/command_windows.go (GetCmd) / tasks.go (getCMD) | 每 PullCMDInterval 秒向 iomporxy /cmd 拉命令并通过 npipe 发给 IOM_helper | utils, Handler | (无显式) | `GetCmd()Post: ...` / `GetCmd()Marshal: ...` |
| 命令回执 | commandHandle (ReturnCmdRet) | 接收 GUI 处置结果，PostCMDB 到 /cmdret | utils, Handler | (无) | (错误时 log.Error(err)) |
| 命令处置 | commandHandle/Handler (Handle) | Windows 上执行命令对应处置动作 | logger | (无) | (error 写入 Result.Error) |
| 拉起 GUI | commandHandle (pullUpGUI) | 检测 IOM_helper.exe 不存在时下载、验签、拉起 | upgrade, utils | (无显式成功日志) | `IOM_Helper doesn't exist and failed download` / `cmd retry is failed:...` / `IOM_helper.exe is illegal ,stop pull up the IOM helper` |
| IOM Helper 下载 | upgrade (CheckHelper) | 从升级服务器下载 IOM_helper.exe | utils | (无) | (同上) |
| HTTP Prometheus 服务 | http (StartPrometheusCollectorTLS) | 监听 localhost:9562，提供 /metrics /status /version / / /tutor/ | commandHandle, metrics | (无) | `Prometheus load cert error` |
| HTTP 反向代理 | commandHandle/tutorproxy.go (Proxy) | 反向代理 /tutor/ 到 IOM 中心 | config, logger | (无) | (无) |
| HTTP 限流 | http (newRateLimit) | 基于 tollbooth 每秒 50 次限流 | vars | `Reject: <RemoteAddr>` (debug) | (无) |
| 自动升级 | upgrade (Worker) / tasks.go (startBackgroundService) | 后台 worker 轮询升级服务器，下载并安装新版本 | action, utils, arch | `download pagent success` / `linux pagent upgrade success!` / `validate pagent success ...` | `download pagent failed` / `invalid checksum for pagent` / `invalid signature for pagent` / `linux pagent upgrade failed, err: %v!` |
| 升级包元数据生成 | maketool/upgrade_tool.go | 为安装包生成 package.json（含 sha256/md5/RSA 签名/大小/路径） | (独立 main) | (控制台输出) | (控制台输出) |
| 升级包校验 | maketool/package_verifier_linux.go | 校验安装包 md5/sha256/签名一致性 | (独立 main) | (控制台输出，EXIT_CODE_SUCCESS=0) | EXIT_CODE_MD5_ERROR / EXIT_CODE_SIGN_ERROR / EXIT_CODE_SIZE_ERROR |
| 计数器重置/半夜退出 | tasks.go (taskReset) / action (StopPagent) | 每 24 小时重置计数器；Linux VDI 场景停止 pagent 等待下一轮拉起 | action | `stop pagent success.` / `Trying to stop pagent after N seconds running!` | (无) |
| 日志输出 | logger (SetGlobalLogger) | logrus+lumberjack，单文件 5MB，最多 10 个备份，30 天保留，输出到 stdout+文件 | - | (无) | (无) |
| Influx JSON dump | pagent.go (initEnv) / logger (SetTextLogger) | Dumpers.JSON.Enable 时将 influx 数据写入 influx.json | config, logger | (无) | (无) |
| 旧日志清理 | common/utils (CleanOldLogs) | 删除 30 天以前的旧日志 | utils | (无) | (无) |
| 信号处理与资源释放 | pagent.go (releaseResource) / utils (WaitSignal) | 收到信号后释放 DLL/PerfCounter/锁/时间轮 | windows, utils | (无) | `Unlock error, ...` |
| Windows DLL 初始化 | agent/collector/windows (InitDLL/ReleaseDLL) | 加载 pagent.dll 并初始化各导出函数（InitBaseEnv/StartInputMonitor 等） | utils | (无) | `pagent.dll file dont't exist!` / `pagent.dll don't has sangfor signature!` |
| 进程优先级/CPU 绑定 | common/utils (SetPriority/BindCores) | Windows 下设置低优先级并绑定单核 | utils | (无) | (无) |
| HTTPS 客户端 | common/utils (InitCert/InitHTTPSCli) | 初始化 HTTPS 证书和客户端 | utils | (无) | (无) |
| 加密/压缩 | common/vars (GHTTPEncryption/GHTTPGZip) | 上报数据默认开启加密+gzip | utils | (无) | (无) |
| Trace profile | common/utils (StartTraceProfile) | debug 模式下 pprof 跟踪 | utils | `start tracing profile ...` | (无) |
| dispatch 拉起工具 | dispatch (main) | 独立小工具，下载 pagent.exe 并 taskkill 重启 VDMonitor | - | `exec reload success!` / `downloading pagent from ...` | `get pagent from ... failed` / `Reload VDMonitor error!` |

### 二、iom-platform/cmdb 功能点

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 | 成功日志 | 异常日志 |
|--------|----------|--------|----------|--------|----------|
| cmdb start | cmdb (cmd.go) | 启动 cmdb 服务，支持 -d 守护进程、-l 日志级别、-f 过滤、-w 写入限速、-p prom 通道长度、-q influx 队列因子、-r 进程丢弃比例 | common, config, web, prometheus, mongodb, influxdb | `cmdb start -l <level>`、`cmdb started, (version:...,built:...,go:...,revision:...,branch:...)` | `cannot parse configuration file` (Fatal) |
| cmdb version | cmdb (cmd.go) | 打印 cmdb 版本信息 | - | (stdout 打印版本) | (无) |
| 配置解析 | config | 读取 config.yaml 并填充全局 Config，强制重置非法查询跨度/上限为 1 天/10000 条 | logger | `log.Infof("%+v", config.Config)` | `cannot parse configuration file` (Fatal) |
| 写服务 (9563) | web (server.go) | 启动 HTTPS 双向验证写服务，监听 9563，使用 iom 服务端证书 + pagent 客户端 CA 校验 | config, logger | (无显式) | `failed to parse root certificate` (Fatal)、`Write Server Shutdown error` (Fatal) |
| 读服务 (9564) | web (server.go) | 启动 HTTPS 读服务，监听 9564，仅服务端证书 | config, logger | (无显式) | `read Server Shutdown error` (Fatal) |
| 告警写服务 (9565) | web (server.go) | 启动无 TLS 的告警写服务，监听 9565 | config, logger | (无显式) | `writeAlertSrv Server Shutdown error` (Fatal) |
| 证书加载 | web (encrypt.go) | InitCert 调用 loadKey：三段密钥解出 iomKey，加载内嵌证书 | logger | (无显式) | `log.Panic` (base64/AES 解密失败) |
| POST /points | web (handler.go) | 接收 pagent gzip 压缩的 influx 数据点，解压后写入 GInfluxWriterChan | common, influxdb | `RandomInfoIfaceLog("/points", ...)` | `unzip error`、`read req body error` |
| POST /prom | web (handler.go) | 接收 prometheus expfmt 数据，解码后送 GPromChan | common, influxdb | `RandomInfoIfaceLog("/prom", ...)` | `decode Expfmt` |
| POST /vmpalarm | web (handler.go) | 接收 VMP 告警，批量写 MongoDB alarm_vmp，转发到 alertmanager | mongodb, web(alarm) | `/vmpalarm write` | `read err` |
| POST /vdcalarm | web (handler.go) | 接收 VDC 告警，批量写 MongoDB alarm_vdc，转发到 alertmanager | mongodb, web(alarm) | `/vdcalarm write` | `read err` |
| POST /hcialarm | web (handler.go) | 接收 HCI 告警，转换为 VMP 格式，中英文双写 alarm_vmp/alarm_vmp_en，按邮件语言配置转发 am | mongodb, web(alarm) | `/hcialarm write, len: %d`、`cn/en alarm am write` | `read hci alarm failed`、`hci alarm json unmarshal failed`、`hci alarm startTime/endTime parse failed` |
| POST /vdcuserlogininfo | web (handler.go) | 接收 VDC 用户登录信息，按 ticketId upsert 到 MongoDB vdc_login_info | mongodb | `/vdcuserlogininfo write success` | `doWriteVDCUserLoginInfo read body err`、`invalid data`、`update data failed` |
| POST /vdcuserresourceinfo | web (handler.go) | 接收 VDC 用户资源信息，按 id upsert 到 MongoDB vdc_resource_info | mongodb | `/vdcuserresourceinfo write success` | `doWriteVDCUserResourceInfo read body err`、`invalid data`、`update data failed` |
| POST /keepalive | web (handler.go) | 接收 pagent 心跳，按 state (add/update/delete) upsert/delete MongoDB keepalive | mongodb | `RandomInfoIfaceLog("/keepalive", ...)`、`/keepalive delete` | `read err`、`m["data"].(map) failed` |
| POST /topology | web (handler.go) | 接收 VDC 拓扑数据，按 uuid upsert 到 MongoDB topology_vdc | mongodb | `Receive from /topology Source IP:...`、`/topology upsert` | `read err` |
| POST /cmd (pagent 拉命令) | web (handler.go) + command | pagent 拉取待下发命令，调用 PagentCMD.GetCmd 返回任务列表 | command | `The CMD:%v issued to VMID:%s` | `read err`、`json Unmarshal err` |
| POST /cmdret (pagent 回执) | web (handler.go) + command | pagent 上报命令执行回执，调用 CMDRet.Receipt 写 MongoDB cmd_receipt | command, mongodb | `The CMD:%v receipt by VMID:%s` | `read err`、`json Unmarshal err`、`issuedRecord timeoutTW remove error` |
| POST /iom/cmd (后台下发) | web (handler.go) + command | IOM 后台下发命令 (含延迟)，调用 DelayCMD.IomCmdIssued，写 cmd_issued_status | command, mongodb | `Received the CMD:%s` | `read err`、`json Unmarshal err`、`The delayed task already timeout, issued immediately` |
| POST /alert (alertmanager 告警写) | web (handler.go) + influxdb | 接收 alertmanager 告警数据，送 GInfluxAlertWriterChan 入库 | influxdb | (无显式) | `read err` |
| GET /api/v1/metrics/ (列库) | web (handler.go) | 列出 config.Influxdb 中所有数据库及访问 URL | config | (无显式) | (无) |
| GET /api/v1/metrics/:db (列 measurement) | web (handler.go) + influxdb | 列出指定库的 measurement，按白名单过滤 | config, influxdb | (无显式) | `target database is not supported`、`target db contains no measurements`、`query influx error` |
| GET /api/v1/metrics/:db/:measurement (查询) | web (handler.go) + influxdb | 按条件查询 influxdb，白名单校验、时间范围/跨度校验、limit 限制 | config, influxdb | (无显式) | `type unsupported`、`object invalid`、`no result...`、`query influx error` |
| GET /api/v1/metrics/alarm/vdc\|vmp\|hci | web (handler.go) + mongodb | 按时间范围查询 MongoDB 告警表 (alarm_vdc/alarm_vmp/alarm_vmp_en)，支持 limit/skip 分页 | mongodb | (返回数据) | `Invalid start/end time format`、`result is empty` |
| InfluxDB 数据上报消费者 | influxdb (writer.go) | StartReporter 启动上报入口 + influx/prometheus 消费者，按 measurement 分库批量写 | common, config, prometheus | `influxdb report config init...`、`GInfluxWriterChan cap:...` | `parsePoints`、`empty points`、`push2Queue failed`、`write bp error` |
| InfluxDB 告警上报消费者 | influxdb (writer.go) | StartAlertReporter 启动告警数据入口，解析 alertmanager 格式入库到 iom_prometheus 库 ALERTS 表 | common, config | `influxdb report config init...` | `parsePoints`、`empty points`、`push2Queue failed`、`setup batch points error` |
| Prometheus remote write | prometheus (reporter.go) | 将 pagent exporter 数据转 prompb、snappy 压缩 POST 到 Prometheus remote write URL，仅转发 sf 前缀 Gauge 指标 | common, config | `Request Promethues URL:...`、`RandomInfoLog("/prom send to ... Status code:...")` | `[remote] TextToMetricFamilies parser error`、`[remote] convert data, no items`、`[remote] remoteWritePost error` |
| 命令下发 (CMD.IomCmdIssued) | command | 后台命令写入任务池 taskpool，创建 issuedStatus，注册超时时间轮任务，写 MongoDB | mongodb | (无显式) | `Timeout TimeWhell err`、`issuedRecord timeoutTW remove error` |
| 延迟命令下发 (DelayCMD.IomCmdIssued) | command | 解析下发时间转 UTC，若未来则注册时间轮延迟执行，并立即写一条 issuedStatus 占位 | command, mongodb | (无显式) | `The delayed task already timeout, issued immediately` |
| pagent 拉取命令 (PagentCMD.GetCmd) | command | 从 taskpool 取出未回执任务并删除该 vmid 池项 | command | (无显式) | (无) |
| pagent 回执 (CMDRet.Receipt) | command | 查 cmd_issued_status 校验已下发，写 cmd_receipt (TTL)，更新 issued 进度 | mongodb | (无显式) | `issuedRecord timeoutTW remove error` |
| 命令超时清理 (issuedTimeout) | command | 时间轮到期删除 taskResultMap 中对应 version | command | `Type:%d Version:%d already timeout` | `timeoutTW remove error` |
| MongoDB 初始化 | mongodb (crud.go) | InitMongoCli 连接 config.Mongodb.Address，选 iomplus 库 | config, logger | (无显式) | `log.Error(err)` |
| MongoDB TTL 写 | mongodb (crud.go) | WriteExpireAt/UpsertExpireAt：首次为 collection 建 expireAt TTL 索引，再写/upsert | logger | (无显式) | `log.Error(err)` |
| 速率限制 | common (utils.go) | NewRateLimit 基于 IP 的 tollbooth 限流器，被 gin 中间件 Limiter 使用 | logger | (无显式) | `Reject: <RemoteAddr>` (Debug) |
| pprof 性能追踪 | common (trace.go) | StartTraceProfile 仅 debug 级别开启，写 cpu/block/memory .pb.gz，每 10 分钟 | logger | `start pprof profiling ...`、`profiling stopped...` | `could not start CPU profile`、`could not write memory profile` (Fatal) |
| 随机日志采样 | common (utils.go) | RandomInfoLog/RandomInfoIfaceLog：开关开启且 1/10 概率打印，用于排查上报链路 | config | `[Randon Log]...` | (无) |
| 进程数据丢弃保护 | influxdb (writer.go) | needDropProcMetrics：当 GInfluxWriterChan 长度超过阈值，按概率丢弃进程类 measurement 以保护 cmdb 负载 | config, common | (无) | `GInfluxWriterChan exceed safe size...`、`random judge (%v : %v), need to drop proc metrics` |
| VDC 告警转发 am | web (alarm.go) | sendVDCAMAlarm 将 VDC 告警转 alertmanager 格式 POST 到 iomplus_alertmanager:9093 | logger | `写入altermanager成功: %v` | `send vdc alarm to am convert failed`、`SendAlarmToAM ... failed`、`getVDCAlarmLevel severity is not exist` |
| VMP 告警转发 am | web (alarm.go) | sendVMPAMAlarm 将 VMP 告警转 alertmanager 格式 POST | logger | `写入altermanager成功: %v` | `send vmp alarm to am convert failed`、`getVMPAlarmLevel severity is not exist` |

### 三、iom-platform/laganalyser 功能点

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 | 成功日志 | 异常日志 |
|--------|----------|--------|----------|--------|----------|
| 体验评分（卡慢得分） | analyser/analyser/score.ExperienceScore | 五星评分：80-100 优秀 / 60-79 良好 / 40-59 一般 / 20-39 较差 / 0-19 很差；CPU/内存/磁盘/报警四维度评分（依赖 alert_function/score_function 专家扣分函数） | cacher, dataloader, score_function, alert_function | `analyser start {}, finished {}, cost {}s`（executor.py:85） | `logger.exception(e)`（executor.py:82，写 iom_exe.log） |
| 体验评分执行器 | analyser/executor.py (score_executor) | 每 15 分钟（cfg_settings.py:60 ANALYSIS_DURATION）循环执行体验打分 ExperienceScore.cache_result() | score, cacher, utils | `analyser start {}, finished {}, cost {}s` (executor.py:85) | `logger.exception(e)` (executor.py:82) |
| pagent 自动发现 | analyser/executor.py (auto_discover) | 发现新纳管 VM 的 9562 端口 pagent target，生成 json 写入 /etc/prometheus 供 prometheus 采集（cfg_settings.py:45-51,166-172） | cacher.RecordsHandler, prometheus | 同 executor.py:85 | 同 executor.py:82 |
| InfluxDB 数据加载 | analyser/dataloader/influxloader.InfluxHandler | "加载 influxDB 数据库"，influxdb/influxdb-client 双客户端+AES 解密 | influxdb_client, influxdb | (无显式) | (loguru.exception) |
| 分析结果缓存入库 | analyser/cacher.RecordsHandler | 数据分析结果存入 InfluxDB，封装 InfluxDB 接口和缓存 | dataloader | (无显式) | (loguru.exception) |
| 进程优化预估 | analyser/process_optimize.optimize_estimate.OptimizeProcess | 针对集群计算资源消耗较大的软件进程，给出优化后的节省资源效果预估 | cacher, mongo_client, settings | (loguru info) | (loguru.exception) |
| 缩容/扩容算法 | analyser/rightsize.rightsize_model | 虚拟机缩容/扩容规格推荐算法，含 cpu_recommend/mem_recommend | cacher, rightsize.functions, mongo_client | (loguru info) | (loguru.exception) |
| 应用 QoS 评估 | analyser/turboVDI_qos.qos.AppQos | 基于 ONNX 模型的应用体验 QoS 评估，使用 onnxruntime 推理，含前台运行时间/页错误等特征 | onnx, onnxruntime, cacher, qos_config | (loguru info) | (loguru.exception) |
| 配置变更监控 | analyser/config_change_monitor.ChangeMonitor | 每天监控虚拟机 CPU、内存配置变更并将记录存库（定时任务） | cacher | (loguru info) | (loguru.exception) |
| 知识图谱实体数据采集 | knowledge_gragh/entity_inspection.EntityData | 获取 VMP 集群/Host 主机/VM 虚拟机实体属性、拓扑、告警、健康统计，整理成 entity_inspection 表存 Influx+Mongo | cacher, query_entity, utility_function | `graph task exec success.`（periodic.py:54） | process_pool 结果 return_data 判空跳过（periodic.py:44-47） |
| VM 卡慢根因定位 | knowledge_gragh/entity_troubleshoot.VmTroubleshoot | 定时任务自动发现卡慢虚拟机，捕捉周期内告警/异常事件，调用算法结合运维代价模型识别并排序问题根因，补充拓扑/资源消耗/举证数据入库 | cacher, query_entity, rca_model.model_predict | 数据入库（data_to_influx 返回非空） | 例外经 LOG/logger.exception 输出到 periodic 容器日志 |
| Host 卡慢根因定位 | knowledge_gragh/entity_troubleshoot.HostTroubleshoot | 针对主机实体的卡慢根因定位 | cacher, query_entity | 数据入库 | logger.exception |
| Cluster 卡慢根因定位 | knowledge_gragh/entity_troubleshoot.ClusterTroubleshoot | 针对集群实体的卡慢根因定位 | cacher, query_entity | 数据入库 | logger.exception |
| RCA 模型训练 | knowledge_gragh/rca_model.train_model.TrainModel | "取最近 3 天小时级告警样本集用于训练模型，将所得因果规则存入数据库"，每 3 天训练一次（periodic.py:82-84） | cacher, query_entity, apriori_model, mlxtend | 规则写入 InfluxDB | logger.exception |
| 关联规则挖掘 | knowledge_gragh/rca_model.apriori_model | Apriori 改造因果推断算法（apriori_model.py:6-12） | pandas, mlxtend | (loguru info) | (loguru.exception) |
| 模型预测 | knowledge_gragh/rca_model.model_predict | 用已训练因果规则对健康度差 VM 的告警 list 输出根因排序字典（model_predict.py:6-11） | cacher, train_model | 返回排序字典 | logger.exception |
| Django Web 启动 | web/start_web.py (gunicorn) | 使用 gunicorn 启动 Django WSGI 应用（web.wsgi:application），监听 iomplus_mongodb 与 iomplus_influx-proxy 就绪 | loguru, pythonping | `exec cmd is ...`、`script cmd ... run end` | `cmd exec failed, the reason is ...` |
| 用户登录鉴权 | web/usermanage.views | UserLogin/UserLogout/UserInfo/PublicKey/UserCreateKey（web/web/urls.py:29-30），JWT + RSA 加密登录，session 管理，密码哈希校验，AuthMiddleware 身份认证 | django.contrib.auth, jwt, pycryptodome | (loguru info) | AuthMiddleware/ExceptionMiddleware + iom_upgrade.log |
| 修改密码 | web/usermanage.views | 用户修改口令，update_pwd_schema 校验 | usermanage.schema, validate | (loguru info) | (loguru.exception) |
| 图谱巡检 | web/graph/views_v1/graph.py | 图谱化巡检分析（AntV G6 拓扑），提供图谱查询 API | cacher, knowledge_gragh | (loguru info) | (loguru.exception) |
| 应用图谱 | web/graph/views_v1/application.py / app_analysis_drawer.py | 应用依赖/关系图谱、应用分析抽屉 | cacher, schedule.application | (loguru info) | (loguru.exception) |
| 应用优化建议 | web/graph/views_v1/app_opt_to_vm.py / opt_progress.py | 应用优化到 VM 的建议、优化进度查询 | schedule.application.app_opt_advice | (loguru info) | (loguru.exception) |
| 应用体验分析 | web/graph/views_v1/vm_app_experience.py / sql_tree.py | VM 应用体验分析、SQL 树查询 | schedule.application | (loguru info) | (loguru.exception) |
| 告警中心 | web/intelligent_analysis/views/alarm_center.py | 告警查看与处理 API | cacher, mongo_client | (loguru info) | (loguru.exception) |
| 闲置虚拟机分析 | web/intelligent_analysis/views/idle_guest.py / predict_v2/predict_idle_virtual_machine.PredictIdleVM | 识别闲置虚拟机以回收资源 | cacher, schedule.predict_v2 | (loguru info) | (loguru.exception) |
| 缩容建议 | web/intelligent_analysis/views/shrink_guest.py / predict_v2/predict_shrink_specs.PredictShrinkSpecs | 虚拟机缩容规格建议 | cacher, schedule.predict_v2 | (loguru info) | (loguru.exception) |
| 扩容建议 | web/intelligent_analysis/views/expansion.py / predict_v2/predict_expansion_specs.PredictExpansionSpecs | 虚拟机扩容规格建议 | cacher, schedule.predict_v2 | (loguru info) | (loguru.exception) |
| 迁移建议 | web/intelligent_analysis/views/migrate_guest.py / predict_v2/predict_migration | 虚拟机迁移建议 | cacher, schedule.predict_v2 | (loguru info) | (loguru.exception) |
| 新增虚拟机容量规划 | web/intelligent_analysis/views/create_guest.py / predict_v2/predict_new_add_vm.PredictNewAddVm | 新增虚拟机容量规划 | cacher, schedule.predict_v2 | (loguru info) | (loguru.exception) |
| 软件优化建议 | web/intelligent_analysis/views/software_optimization.py | 软件配置优化建议 | cacher, process_optimize | (loguru info) | (loguru.exception) |
| 数据刷新调度 | web/schedule/refresh_schedule.refresh_task | 死循环刷新数据，初始化 adapters 适配器字典，按周期调用每个 adapter 的 refresh_data | schedule.adapters, mongo_client | `start refresh data` | (loguru.exception) |
| 适配器：集群状态 | web/schedule/adapters/cluster_status_adapter | 集群状态数据刷新 | cacher, mongo_client | (loguru info) | (loguru.exception) |
| 适配器：主机状态/告警 | web/schedule/adapters/host_status_adapter / host_alert_adapter | 主机状态与告警数据刷新 | cacher | (loguru info) | (loguru.exception) |
| 适配器：虚拟机访问状态/状态/告警 | web/schedule/adapters/guest_access_status_adapter / guest_status_adapter / guest_alert_adapter | 虚拟机访问状态、状态、告警数据刷新 | cacher | (loguru info) | (loguru.exception) |
| 适配器：负载分布 | web/schedule/adapters/load_distribution_adapter | 负载分布数据刷新 | cacher | (loguru info) | (loguru.exception) |
| 适配器：进程统计 | web/schedule/adapters/process_statistic_adapter | 进程统计数据刷新 | cacher | (loguru info) | (loguru.exception) |
| 适配器：软件安装/使用 | web/schedule/adapters/software_installed_adapter / software_usage_info_adapter | 软件安装与使用信息刷新 | cacher | (loguru info) | (loguru.exception) |
| 适配器：工作效率 | web/schedule/adapters/work_efficiency_adapter | 工作效率数据刷新 | cacher | (loguru info) | (loguru.exception) |
| 适配器：智能分析 | web/schedule/adapters/intelligent_analysis_adapter | 智能分析数据刷新 | cacher | (loguru info) | (loguru.exception) |
| 适配器：预测 | web/schedule/adapters/predict_adapter | 预测任务刷新：校验智能分析与闲置更新时间，调用 PredictSchedule | cacher, predict_v2, mongo_client | `The last execution of Insight({}) does not exist or is not the current date({})` | (loguru.exception) |
| 适配器：VDC 总体趋势 | web/schedule/adapters/vdc_overall_trend_adapter | VDC 总体趋势数据刷新 | cacher | (loguru info) | (loguru.exception) |
| 适配器：集群负载趋势 | web/schedule/adapters/home_cluster_load_trend_adapter | 集群负载趋势数据刷新 | cacher | (loguru info) | (loguru.exception) |
| 适配器：修复异常会话 | web/schedule/adapters/fix_abnormal_session_adapter | 修复异常会话数据刷新 | cacher | (loguru info) | (loguru.exception) |
| 适配器：初始化进程镜像 | web/schedule/adapters/init_process_image_adapter | 初始化进程镜像数据刷新 | cacher | (loguru info) | (loguru.exception) |
| 适配器：周期性删除旧数据 | web/schedule/adapters/periodically_delete_old_data_adapter | 周期性删除旧数据 | cacher | (loguru info) | (loguru.exception) |
| 适配器：更新静态信息 | web/schedule/adapters/update_static_info_adapter | 更新静态信息 | cacher | (loguru info) | (loguru.exception) |
| 定时任务管理（periodic） | web/schedule/management/commands/periodic.Command | 启动图谱定时任务脚本：1 小时执行 process_pool（4 进程并行实体巡检+排障），3 天训练模型，1 小时同步进程应用信息，5 分钟刷新首页 overview 与 VDC 监控 | apscheduler, multiprocessing.Pool | `start periodic task`、`graph task exec success.` | (loguru.exception) |
| 数据刷新命令（refresh） | web/schedule/management/commands/refresh.Command | 启动数据刷新命令，调用 refresh_task 死循环刷新 | refresh_schedule | `start refresh data` | (loguru.exception) |
| 应用图谱命令（app_graph） | web/schedule/management/commands/app_graph.Command | 应用图谱任务命令 | schedule.application | (loguru info) | (loguru.exception) |
| 首页总览 | web/schedule/interface/homepage.HomePageOverviewTask | 5 分钟刷新首页当前总览（整体健康/效率/体验指标） | cacher, mongo_client | (loguru info) | (loguru.exception) |
| VDC 监控信息 | web/schedule/interface/homepage.HomePageVDCMonitoringTask | 5 分钟刷新 VDC 监控信息 | cacher | (loguru info) | (loguru.exception) |
| 进程应用信息同步 | web/schedule/interface/sync_data.SyncDataTask.sync_process_app_info_to_mongo | 1 小时同步进程应用信息到 MongoDB | mongo_client | (loguru info) | (loguru.exception) |
| 闲置虚拟机识别（独立服务） | idle_vms/main.py (TaskManager) | 独立 AI 服务：每日 00:05 启动（conf.yaml scheduled_begin_time），任务限时 180min，setproctitle 设为 iom-idle-vms，基于 ONNX 模型，多进程并行预测 | app.manager, app.ai, datasource | `----------------TASK BEGIN----------------`（manager.py:54）、`----------------TASK FINISH----------------`（manager.py:94） | `no history idle event found`、`activate avoiding task unexpected` |
| 闲置虚拟机数据加载 | idle_vms/app/dataloader.py | 闲置虚拟机预测数据加载器 | datasource | (LOG.info) | (LOG.error) |
| 闲置虚拟机预测器 | idle_vms/app/predictor.py | 闲置虚拟机预测器，多进程并行执行 | ai.core, datasource | (LOG.info) | (LOG.error) |
| 闲置虚拟机模型更新 | idle_vms/app/model_updater.py / start_model_updater | 读模型/定期重训/评估挑最优模型/支持手动指定（model_updater.py:5-8） | ai.core | LocalModelValidationError 未抛出、模型加载成功 | LocalModelValidationError（app/ai/exceptions.py） |
| 闲置虚拟机评估器 | idle_vms/app/evaluator.py | 闲置虚拟机预测结果评估 | ai.core | (LOG.info) | (LOG.error) |
| 闲置虚拟机可视化 | idle_vms/app/visualization.py | 闲置虚拟机预测结果可视化 | (LOG.info) | (LOG.error) |
| Docker 镜像构建 | dockerfiles/base/*.Dockerfile + scripts/build_images.sh | 构建 10 个镜像并 `docker save` 为 iom-platform_img.tar（build_images.sh:194-203）：sangfor/iomplus:1.0.0 (python3.7 双 venv)、sangfor/cmdb:1.0.0、nginx:1.21.0；arm 分支选 iomplus_arm.Dockerfile | Docker | `build sangfor/iomplus:1.0.0 success ...`（build_images.sh:92） | `Docker build failed. Executing alternative command...`（build_images.sh:83-85，回退 local.iomplus.Dockerfile） |
| Docker Swarm 编排 | dockerfiles/business/docker-compose-swarm.yml | 编排 18 个服务：analyser / web / web_email / alert_data / influx-proxy / influxdb-1~4 / cache / mongodb / cmdb / prometheus / alertmanager / ui / httpd / cache_data / periodic_task / app_graph_task / idle_vms / migration_tool | Docker Swarm | (docker service ls) | (docker service 错误) |
| 一键部署 | deploy.sh | Docker Swarm 一键部署：init_env/logdir/swarm/network → `docker stack deploy -c docker-compose-swarm.yml iomplus`（deploy.sh:126），支持 start/stop 参数 | Docker | `All services deployed successfully`（deploy.sh:131） | `Failed to deploy all services after $max_attempts attempts`（deploy.sh:137） |
| 开机自启部署 | boot_deploy_docker.sh | 开机守护脚本，循环检测 docker 服务，启动后调用 deploy.sh；失败时 `docker swarm leave` 重启（boot_deploy_docker.sh:15） | deploy.sh | `Docker is started. Execute the deploy script.` | `Deploy failed. exec docker swarm leave.` |
| 镜像构建脚本 | scripts/build_images.sh | Docker 镜像构建脚本，构建后 docker save 打包 | Docker | `build ${iomplus} success ...` (build_images.sh:92) | (docker build 错误) |
| 平台安装打包 | scripts/pack_iom_platform.sh、install_iom-platform.sh、setup | 产出离线安装包（含镜像 tar），setup 引导安装（scripts/README.txt:1-4） | build_images.sh、webui_pack.sh | 打包产物生成 | 脚本 set -ex 退出码 |
| Swarm 模式启用 | scripts/docker-swarm-mode.sh / join-swam.sh | Docker Swarm 模式启用与加入脚本 | Docker | (控制台输出) | (控制台错误) |
| 数据迁移 | scripts/influx_migration.sh | InfluxDB 数据迁移脚本 | influxdb | (控制台输出) | (控制台错误) |
| 镜像保存 | scripts/save-all-imgs.sh | 保存所有 Docker 镜像 | Docker | (控制台输出) | (控制台错误) |
| 签名/验证 | scripts/signverify / encryption.sh / gen.sh | 签名验证、加密、生成脚本 | openssl | (控制台输出) | (控制台错误) |
| Lua 批量部署 | scripts/batch_deploy_lua.sh | Lua 脚本批量部署 | - | (控制台输出) | (控制台错误) |
| 图谱生成 | scripts/graph_gen.py | 图谱生成 Python 脚本 | - | (控制台输出) | (控制台错误) |

### 四、iom-platform/webui 与 GraphicTutorial 功能点

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 | 成功日志 | 异常日志 |
|--------|----------|--------|----------|--------|----------|
| 用户登录 | webui | 登录页 (login.html 入口)，token 存 localStorage，路由守卫 permission.js 校验，无 token 跳转 /login.html | webui (store/user, api/login.js) | - | - |
| 首页大盘 | webui | /home 路由，IOM 总览仪表盘，展示整体健康/效率/体验指标 | webui (api/home.js, api/dashboard.js) | - | - |
| 虚拟机状态排障 | webui | /troubleshooting_virtual，虚拟机运行状态诊断 | webui (api/troubleshooting.js, api/analysis/virtual_status.js) | - | - |
| 主机状态排障 | webui | /troubleshooting_host，主机运行状态诊断 | webui (api/analysis/host.js) | - | - |
| 集群状态排障 | webui | /troubleshooting_cluster，集群健康诊断 | webui (api/analysis/process.js) | - | - |
| 用户状态排障 | webui | /troubleshooting_user_status，用户登录/会话体验诊断 | webui (api/troubleshooting.js) | - | - |
| 应用体验排障 | webui | /troubleshooting_application，应用使用体验诊断 | webui (api/app_experience.js) | - | - |
| 排障向导(新手引导) | webui | /troubleshooting_guide，跳转 spectral/inspection/beginner_guide，引导式排障 | webui (api/spectral/inspection.js) | - | - |
| 告警中心 | webui | /alarm_center，告警查看与处理 | webui (api/analyzing/alarm.js) | - | - |
| 闲虚拟机分析 | webui | /analysis_idle_virtual，识别闲置虚拟机以回收资源 | webui (api/analyzing/idle_virtual.js) | - | - |
| 软件优化分析 | webui | /analysis_software_optimize，软件配置优化建议 | webui (api/analyzing/software_optimize.js) | - | - |
| 缩容分析 | webui | /analysis_shrink_virtual，虚拟机缩容建议 | webui (api/analyzing/shrink_virtual.js) | - | - |
| 扩容分析 | webui | /analysis_expansion_virtual，虚拟机扩容建议 | webui (api/analyzing/expansion_vitrual.js) | - | - |
| 迁移分析 | webui | /analysis_migrate_virtual，虚拟机迁移建议 | webui (api/analyzing/migrate_virtual.js) | - | - |
| 新增虚拟机分析 | webui | /analysis_add_virtual，新增虚拟机容量规划 | webui (api/analyzing/add_vitrual.js) | - | - |
| 图谱巡检 | webui | /spectral_inspection，图谱化巡检分析（AntV G6 拓扑） | webui (api/spectral/inspection.js) | - | - |
| 应用图谱 | webui | /spectral_app，应用依赖/关系图谱 | webui (api/spectral/app.js) | - | - |
| 桌面使用报表 | webui | /desktop_usage_status，桌面使用率统计报表（支持 PDF/Excel 导出） | webui (api/table.js, utils/html-to-image-pdf-util) | - | - |
| 软件使用报表 | webui | /software_usage_status，软件使用率统计报表 | webui (api/table.js) | - | - |
| 升级管理 | webui | /system_settings_upgrade，系统升级页面（升级中禁止跳转） | webui (api/upgrade.js) | - | - |
| 告警规则设置 | webui | /system_settings_rule + /system_settings_ruleBase，告警阈值与规则库配置 | webui (api/analyzing/alarm.js) | - | - |
| 邮件告警设置 | webui | /system_settings_email_alerts，邮件告警通知配置 | webui (api/email.js, api/system_config/email_alerts.js) | - | - |
| 网络配置 | webui | /system_settings_network_config，网络参数配置 | webui (api/system_config/network_config.js) | - | - |
| 日期时间设置 | webui | /system_settings_date，系统时间配置 | webui (api/date.js) | - | - |
| 关于产品 | webui | /system_settings_aboutProduct，产品版本信息 | webui (api/config.js) | - | - |
| API 文档 | webui | /system_settings_api_document，在线 API 文档查看 | webui (api/plugins.js) | - | - |
| VDC 详情/列表 | webui | /vdc_detail、/vdc_list，VDC 资源详情与列表 | webui (api/vdc.js) | - | - |
| 修改密码 | webui | views/manage/change_pwd，用户修改口令 | webui (api/user.js) | - | - |
| Agent 下载 | webui | views/agent/download，agent 安装包下载页 | webui (api/plugins.js) | - | - |
| 404 页 | webui | /404，全屏 404 兜底页 | webui | - | - |
| 应用优化教程(外部) | GraphicTutorial | VuePress 文档站，提供 37 类应用的优化配置图文教程（AutoCAD/3dsmax/Office/PS/Solidworks/Revit/CATIA/微信/QQ/钉钉/输入法/浏览器等），base=/tutor/ | GraphicTutorial | - | - |
| 应用优化教程(内嵌) | GraphicTutorial-insideweb | 与 GraphicTutorial 内容同构，base=/api/v3/graph/static/，供 webui 内嵌访问 | GraphicTutorial-insideweb | - | - |

## 业务数据流

### 1. IOM 平台部署启动流程
```
系统启动-->boot_deploy_docker.sh 循环检测 docker 服务-->docker 就绪-->deploy.sh stop 停止旧服务栈-->deploy.sh init_env/logdir/swarm/network-->docker stack deploy -c docker-compose-swarm.yml iomplus（deploy.sh:126）-->18 个服务并行启动：
  - analyser (Python 体验评分引擎，每 15min 体验打分+自动发现)
  - web (Django Web 后端，gunicorn)
  - web_email (邮件 Web 服务，复用 web 代码)
  - alert_data (告警数据)
  - influx-proxy (InfluxDB 代理)
  - influxdb-1~4 (4 个 InfluxDB 分片)
  - cache / cache_data (缓存 + 数据刷新)
  - mongodb (MongoDB)
  - cmdb (Go CMDB 服务，9563/9564/9565)
  - prometheus (Prometheus)
  - alertmanager (告警管理器)
  - ui (前端 Nginx)
  - httpd (Apache)
  - periodic_task (定时图谱任务，APScheduler)
  - app_graph_task (应用图谱任务，10G 内存)
  - idle_vms (闲置虚拟机识别独立服务，每日 00:05)
  - migration_tool (数据迁移工具)
-->成功：All services deployed successfully（deploy.sh:131）-->失败：Failed to deploy all services after 3 attempts（deploy.sh:137）-->boot_deploy_docker.sh 失败时 docker swarm leave 重启
-->各服务等待依赖就绪（ping iomplus_mongodb / iomplus_influx-proxy）-->开始业务数据流转
```

### 2. pagent 探针数据采集与上报流程（核心数据流）
```
pagent 启动 (pagent.exe / pagent.linux)-->
  ├── action 命令行解析 (start/stop/version/release)
  ├── pagent.go initEnv 环境初始化
  │     ├── config 加载配置 (viper)
  │     ├── logger 初始化日志 (logrus + lumberjack，5MB/30天)
  │     ├── common/tags 初始化 InfluxDB tags
  │     ├── common/utils InitCert/InitHTTPSCli 初始化 HTTPS 客户端
  │     └── Windows: agent/collector/windows InitDLL 加载 pagent.dll
  ├── 单实例锁 (GSingleInstanceLock)
  └── startCronScheduler 启动 go-timewheel 调度 17 个定时任务：
        ├── taskGetAllMetricsTimeout (每 CollectInterval 秒全量采集)
        │     └── agent/factory 按部署环境选择采集器
        │         ├── Windows: agent/collector/windows (CPU/内存/磁盘/进程/GPU/线程/VDAgent/软件/外设/Temp...)
        │         ├── Linux VDC: agent/collector/linux/vdc (告警/心跳/在线用户/流量/用户登录/资源/拓扑)
        │         ├── Linux HCI: agent/collector/linux/vtp/hci
        │         ├── Linux VMP: agent/collector/linux/vtp/vmp
        │         ├── Linux 信创: agent/collector/linux/xc
        │         └── Linux 通用: agent/collector/linux (CPU/内存/磁盘/网卡/网络/IOStat/进程/用户输入)
        ├── collectProcessMetrics (进程采集，过滤低占用)
        ├── collectThreadMetrics (高 CPU 进程的线程采集)
        ├── collectGPUMetrics (NVIDIA GPU 采集，perf 模式)
        ├── collectWinInfoByDll (DLL 模式 GPU/系统池/PageFile)
        ├── AlarmTask (VDC 告警采集 -> PostCMDB)
        ├── keepAliveTask (VDC 心跳，state=delete 时退出)
        ├── VDCOnlieUserTask / VDCTrafficTask (在线用户/流量 -> InfluxDB)
        ├── VDCUserLoginInfoTask / VDCUserResourceInfoTask (用户登录/资源 -> CMDB)
        ├── TopologyTask (VDC 全局拓扑 -> CMDB)
        ├── doPromAlarm1mins/15mins/1h/6hTask (Prometheus 报警过滤上报)
        ├── taskReportAllMetrics (每 UploadInterval 秒上报 InfluxDB)
        │     └── common/metrics Report2InfluxDB -> iomporxy /points/ (加密+gzip)
        ├── getCMD (每 PullCMDInterval 秒向 iomporxy /cmd 拉命令)
        │     └── Windows: commandHandle 通过 npipe 发给 IOM_helper.exe -> Handler 处置
        │     └── Linux: 空实现
        ├── ReturnCmdRet (命令回执 -> PostCMDB /cmdret)
        ├── startBackgroundService (upgrade Worker 后台轮询升级)
        └── taskReset (每 24 小时重置计数器，Linux VDI 半夜退出等下一轮拉起)
```

### 3. cmdb 服务端数据转发流程
```
pagent 上报数据 (HTTPS+gzip+加密)-->
  ├── POST /points (InfluxDB 数据点) -> web/handler.go 解压 -> GInfluxWriterChan
  │     └── influxdb/StartReporter 消费者按 measurement 分库批量写
  │         ├── iom (实时数据)
  │         ├── iom_week (周数据)
  │         ├── iom_year (年数据)
  │         ├── iom_prometheus (Prometheus 告警)
  │         └── needDropProcMetrics 进程数据负载保护丢弃
  ├── POST /prom (Prometheus exporter 数据) -> GPromChan
  │     └── prometheus/reporter 转 prompb + snappy -> Prometheus remote write (仅 sf 前缀 Gauge)
  ├── POST /vmpalarm / /vdcalarm / /hcialarm (VMP/VDC/HCI 告警)
  │     └── web/handler.go 批量写 MongoDB alarm_vmp/alarm_vdc/alarm_vmp_en
  │         └── web/alarm.go sendVDCAMAlarm/sendVMPAMAlarm 转发到 alertmanager (iomplus_alertmanager:9093)
  ├── POST /vdcuserlogininfo / /vdcuserresourceinfo (VDC 用户登录/资源信息)
  │     └── upsert MongoDB vdc_login_info / vdc_resource_info
  ├── POST /keepalive (pagent 心跳)
  │     └── 按 state (add/update/delete) upsert/delete MongoDB keepalive
  ├── POST /topology (VDC 拓扑) -> upsert MongoDB topology_vdc
  ├── POST /cmd (pagent 拉命令) -> command/PagentCMD.GetCmd 返回任务列表
  ├── POST /cmdret (pagent 回执) -> command/CMDRet.Receipt 写 MongoDB cmd_receipt (TTL)
  ├── POST /iom/cmd (IOM 后台下发命令) -> command/DelayCMD.IomCmdIssued
  │     └── 写 cmd_issued_status，延迟则注册时间轮
  │     └── 命令超时清理 issuedTimeout
  └── POST /alert (alertmanager 告警) -> GInfluxAlertWriterChan -> iom_prometheus.ALERTS

读服务 (HTTPS 9564)：
  ├── GET /api/v1/metrics/ (列库)
  ├── GET /api/v1/metrics/:db (列 measurement，白名单过滤)
  ├── GET /api/v1/metrics/:db/:measurement (查询 influxdb，时间范围/跨度/limit 校验)
  └── GET /api/v1/metrics/alarm/vdc|vmp|hci (查询 MongoDB 告警表)
```

### 4. laganalyser 数据分析与图谱生成流程
```
InfluxDB/MongoDB 数据-->analyser/executor.py 定时执行（每 15 分钟，cfg_settings.py:60 ANALYSIS_DURATION）：
  ├── score_executor() -> analyser/analyser/score.ExperienceScore 卡慢评分
  │     └── 五星评分 (CPU/内存/磁盘/报警四维度，依赖 alert_function/score_function 专家扣分)
  │     └── 成功: analyser start {}, finished {}, cost {}s (executor.py:85)
  ├── auto_discover() -> pagent 自动发现 (写 /etc/prometheus json 供 prometheus 采集)
  ├── analyser/process_optimize.OptimizeProcess 进程优化预估 (由 web/schedule/adapters/predict_adapter 调用)
  ├── analyser/rightsize 缩容/扩容算法 (基于 15 天峰值数据)
  ├── analyser/turboVDI_qos.qos.AppQos 应用 QoS 评估 (ONNX anomalytransformer.onnx + onnxruntime，权重 [-31,-124,-256,-113]+92)
  ├── analyser/config_change_monitor.ChangeMonitor 配置变更监控 (每天)
  └── analyser/cacher.RecordsHandler 结果存入 InfluxDB

Django Web (gunicorn) 启动 web/start_web.py（监听 iomplus_mongodb 与 iomplus_influx-proxy 就绪）：
  ├── web/schedule/management/commands/periodic (图谱定时任务，APScheduler BlockingScheduler)
  │     └── process_pool (4 进程并行，每 1 小时)
  │         ├── knowledge_gragh/entity_inspection.EntityData 实体数据采集 (vmp/host/vm 属性、拓扑、告警、健康统计)
  │         ├── knowledge_gragh/entity_troubleshoot.VmTroubleshoot VM 卡慢根因定位
  │         ├── knowledge_gragh/entity_troubleshoot.HostTroubleshoot Host 卡慢根因定位
  │         ├── knowledge_gragh/entity_troubleshoot.ClusterTroubleshoot Cluster 卡慢根因定位
  │         └── 结果存 InfluxDB entity_inspection + MongoDB (图谱数据)
  │     └── TrainModel.rules_to_influx (每 3 天训练因果规则模型)
  │         └── knowledge_gragh/rca_model.apriori_model 关联规则挖掘
  │     └── 成功: graph task exec success. (periodic.py:54)
  ├── web/schedule/management/commands/refresh (数据刷新命令，cache_data/periodic_task 容器)
  │     └── refresh_schedule.refresh_task 死循环刷新
  │         └── 19 个 adapters 适配器并行刷新：
  │             ├── cluster_status / host_status / host_alert / guest_status / guest_alert / guest_access_status
  │             ├── load_distribution / process_statistic / software_installed / software_usage_info
  │             ├── work_efficiency / intelligent_analysis / predict
  │             ├── vdc_overall_trend / home_cluster_load_trend
  │             ├── fix_abnormal_session / init_process_image
  │             ├── periodically_delete_old_data / update_static_info
  │             └── ...
  ├── web/schedule/management/commands/app_graph (应用图谱任务，app_graph_task 容器，内存限 10G)
  │     └── web/schedule/application.app_schedule.AppInfoHandle 聚合 VM/主机评分、软件、核心进程、前台运行时长
  │         └── 产出应用体验画像 AppPortrait 与优化建议 AppOptAdvice，并 PushOptToVM
  │         └── 调用 analyser/turboVDI_qos.qos.AppQos 应用 QoS 评分
  ├── web/schedule/predict_v2 (预测算法 v2)
  │     ├── predict_idle_virtual_machine.PredictIdleVM 闲置虚拟机预测
  │     ├── predict_expansion_specs.PredictExpansionSpecs 扩容规格
  │     ├── predict_shrink_specs.PredictShrinkSpecs 缩容规格
  │     ├── predict_migration 迁移建议
  │     ├── predict_new_add_vm.PredictNewAddVm 新增虚拟机容量规划
  │     ├── predict_schedule.PredictSchedule 预测调度
  │     └── dynamic_effective_kvm 动态有效 KVM
  ├── web/schedule/interface (接口缓存)
  │     ├── HomePageOverviewTask.get_overview_current (5 分钟刷新首页总览)
  │     ├── HomePageVDCMonitoringTask.update_vdc_monitoring_info (5 分钟刷新 VDC 监控)
  │     └── SyncDataTask.sync_process_app_info_to_mongo (1 小时同步进程应用信息)
  ├── web/graph (图谱 API，views_v1)
  │     └── InspectionDiagram / ProblemList / HealthStatistics / EntityPortrait / 障碍建议 / 应用体验 / 优化进度
  ├── web/intelligent_analysis (智能分析 API)
  │     └── views: alarm_center / create_guest / expansion / idle_guest (IdleThresholdView) / migrate_guest / shrink_guest / software_optimization
  ├── web/usermanage (用户管理：UserLogin/UserLogout/UserInfo/PublicKey/UserCreateKey，JWT + RSA 登录)
  └── web/homepage / monitoring / optimization / system_settings / user_efficiency / dropdown / middleware / locale 等其他 Django app

闲置虚拟机识别独立服务 (idle_vms/main.py，进程名 iom-idle-vms，每日 00:05 启动，任务限时 180min)：
  ├── TaskManager.begin_tasks_loop 任务循环
  │     ├── 数据加载进程 (dataloader.py) 从 InfluxDB/MongoDB 拉数据 (15min 粒度 CPU/内存/磁盘时序)
  │     ├── 数据处理 (dataprocessor.py) 清洗
  │     ├── 多个预测器进程 (predictor.py，conf.yaml predictor_num=4) 并行预测
  │     │   └── app/ai/core.IdleVmEngine + ONNX 模型预测闲置概率
  │     ├── 模型更新进程 (model_updater.py / start_model_updater) 持续运行（读模型/定期重训/评估挑最优/支持手动指定）
  │     ├── 评估器 (evaluator.py) 评估预测结果
  │     └── 可视化 (visualization.py) 生成可视化
  ├── 成功: ----------------TASK FINISH---------------- (manager.py:94)
  └── 异常: LocalModelValidationError (app/ai/exceptions.py)
```

### 5. 前端用户访问流程
```
用户访问 IOM 平台-->
  ├── Nginx (ui_nginx.conf) 反向代理
  ├── webui (Vue 2.6 + Vite) 前端加载
  │     ├── login.html 登录页 -> web/usermanage JWT+RSA 登录
  │     ├── 路由守卫 permission.js 校验 token
  │     └── 主控制台 index.html
  ├── 首页大盘 (/home) -> web/schedule/interface/homepage.HomePageOverviewTask (5 分钟刷新)
  ├── 排障中心
  │     ├── /troubleshooting_virtual 虚拟机状态排障 -> web/graph views_v1 + knowledge_gragh/entity_troubleshoot.VmTroubleshoot
  │     ├── /troubleshooting_host 主机状态排障 -> HostTroubleshoot
  │     ├── /troubleshooting_cluster 集群状态排障 -> ClusterTroubleshoot
  │     ├── /troubleshooting_user_status 用户状态排障
  │     ├── /troubleshooting_application 应用体验排障
  │     └── /troubleshooting_guide 排障向导
  ├── 智能分析
  │     ├── /analysis_idle_virtual 闲虚拟机分析 -> web/intelligent_analysis idle_guest + predict_v2/predict_idle_virtual_machine
  │     ├── /analysis_shrink_virtual 缩容分析 -> shrink_guest + predict_shrink_specs
  │     ├── /analysis_expansion_virtual 扩容分析 -> expansion + predict_expansion_specs
  │     ├── /analysis_migrate_virtual 迁移分析 -> migrate_guest + predict_migration
  │     ├── /analysis_add_virtual 新增虚拟机分析 -> create_guest + predict_new_add_vm
  │     └── /analysis_software_optimize 软件优化分析 -> software_optimization + process_optimize
  ├── 图谱
  │     ├── /spectral_inspection 图谱巡检 (AntV G6 拓扑) -> web/graph views_v1/graph
  │     └── /spectral_app 应用图谱 -> web/graph views_v1/application
  ├── 告警中心 (/alarm_center) -> web/intelligent_analysis alarm_center
  ├── 报表
  │     ├── /desktop_usage_status 桌面使用报表 (PDF/Excel 导出)
  │     └── /software_usage_status 软件使用报表
  ├── 系统设置
  │     ├── /system_settings_upgrade 升级管理
  │     ├── /system_settings_rule + /system_settings_ruleBase 告警规则设置
  │     ├── /system_settings_email_alerts 邮件告警设置
  │     ├── /system_settings_network_config 网络配置
  │     ├── /system_settings_date 日期时间设置
  │     ├── /system_settings_aboutProduct 关于产品
  │     └── /system_settings_api_document API 文档
  ├── VDC 详情/列表 (/vdc_detail, /vdc_list)
  ├── 修改密码 (views/manage/change_pwd)
  ├── Agent 下载 (views/agent/download)
  └── 应用优化教程
      ├── 外部访问 -> GraphicTutorial (VuePress, base=/tutor/)
      └── 内嵌访问 -> GraphicTutorial-insideweb (VuePress, base=/api/v3/graph/static/)
```

### 6. 命令下发与处置流程（Windows 场景）
```
IOM 后台下发命令 (POST /iom/cmd)-->
  cmdb/web/handler.go -> command/DelayCMD.IomCmdIssued
    ├── 解析下发时间转 UTC
    ├── 若未来时间 -> 注册时间轮延迟执行
    ├── 立即写 cmd_issued_status 占位
    └── 命令入任务池 taskpool

pagent 周期拉命令 (每 PullCMDInterval 秒)-->
  POST /cmd -> cmdb/web/handler.go -> command/PagentCMD.GetCmd
    └── 从 taskpool 取出未回执任务，返回给 pagent

pagent 接收命令-->
  commandHandle/command_windows.go (GetCmd) 接收
    └── 通过 npipe 发给 IOM_helper.exe (Windows 命令处置 GUI)
        ├── 检测 IOM_helper.exe 不存在 -> upgrade/CheckHelper 下载、验签、拉起
        ├── commandHandle/Handler/Handle 执行命令对应处置动作
        ├── 教程处置 -> /tutor/ 反代到 IOM 中心 (commandHandle/tutorproxy.go)
        └── 处置结果 -> commandHandle/ReturnCmdRet

pagent 上报回执-->
  POST /cmdret -> cmdb/web/handler.go -> command/CMDRet.Receipt
    ├── 查 cmd_issued_status 校验已下发
    ├── 写 cmd_receipt (TTL)
    └── 更新 issued 进度

超时清理-->
  command/issuedTimeout 时间轮到期 -> 删除 taskResultMap 中对应 version
```

### 7. pagent 自动升级流程
```
pagent 启动后-->
  tasks.go startBackgroundService 启动 upgrade/Worker 后台 worker
    ├── 轮询升级服务器
    ├── 检测新版本
    ├── 下载升级包 -> download pagent success
    ├── SHA256 校验 -> invalid checksum for pagent (失败)
    ├── RSA 签名校验 -> invalid signature for pagent (失败)
    ├── 安装新版本
    │   ├── Linux: linux pagent upgrade success! / failed, err: %v!
    │   └── Windows: 替换 pagent.exe
    └── 重启 pagent

升级包构建流程（开发侧）-->
  maketool/upgrade_tool.go
    ├── 为安装包生成 package.json
    │   ├── sha256
    │   ├── md5
    │   ├── RSA 签名 (内嵌私钥)
    │   ├── 大小
    │   └── 路径
    └── 输出 package.json

安装包校验-->
  maketool/package_verifier_linux.go
    ├── 校验 md5 -> EXIT_CODE_MD5_ERROR
    ├── 校验 sha256 -> EXIT_CODE_SIZE_ERROR
    └── 校验签名 -> EXIT_CODE_SIGN_ERROR
```

## 日志结构
### 2.1 日志格式说明

| 日志类别 | 服务/组件 | 典型格式 | 当前文件→归档文件 |
|---------|-----------|---------|------------------|
| Python 业务日志 | web / analyser / periodic_task / app_graph_task / cache_data | `2026-09-20 17:28:16.517\|INFO\|module.func[line] : - 消息`（时间\|级别\|模块.函数[行号] : - 消息） | `xxx.log` → `xxx.YYYY-MM-DD_HH-MM-SS_微秒.log.zip`（约每两周自动打包） |
| Go 业务日志（logrus） | cmdb | `time="2026-09-20 18:02:53" level=info msg="..."` | `cmdb.log` → `cmdb-YYYY-MM-DDTHH-MM-SS.mmm.log`（约 5MB 大小轮转） |
| Go Agent 日志（zap） | idle_vms | `2026-09-20T00:10:52.672955+0800 \| INFO \| <pid> \| 消息` | `develop.logger` → `develop.YYYY-MM-DD_HH-MM-SS_微秒.logger.zip` |
| nginx 访问/错误日志 | ui、httpd | nginx combined 格式：`ip - - [date] "GET /path" status size` | `access.log` / `error.log` → `access.log.N.gz`（每日 logrotate，约保留 11 份）+ `access.log-YYYYMMDD.gz` |

### 2.2 日志根目录：``

```

├── boot.log                 # 部署启动日志：docker swarm 服务部署顺序、HOST_IP 等
├── web/                     # iomplus_web 后端容器绑定（容器内 /home/logs）
│   ├── iom/                 #   主业务日志
│   │   ├── iom_web_info.log                 # 后端运行日志（当前）
│   │   └── iom_web_info.*.zip               # 历史归档
│   ├── iom_restart.log      # Web 进程重启记录
│   ├── iom_upgrade.log      # 升级记录
│   ├── cc.log               # 调试期遗留（1B，忽略）
│   ├── test_mail_server.py  # 邮件服务器测试脚本（调试遗留）
│   └── xx.csv               # 调试期导出的排查数据（33MB，可忽略）
├── analyser/                # iomplus_analyser 分析器（容器内 /home/logs）
│   └── iom/
│       ├── iom_exe.log                  # 分析器运行日志（当前）
│       └── iom_exe.*.zip                # 历史归档（约每2周一次）
├── periodic/                # iomplus_periodic_task 周期任务
│   └── iom/iom_web_info.log             # 周期任务运行日志（+zip）
├── cache/                   # iomplus_cache_data 缓存刷新/升级状态
│   └── iom/iom_web_info.log             # 缓存刷新日志（+zip）
├── idle/                    # iomplus_idle_vms 闲置机检测（容器内 /usr/local/iom_idle_vms）
│   ├── develop.logger                   # agent 运行日志（当前，9MB+）
│   └── develop.*.logger.zip             # 历史归档（每日打包）
├── cmdb/                    # iomplus_cmdb 配置管理（容器内 /home/logs）
│   ├── cmdb.log                         # 当前日志（logrus 格式）
│   └── cmdb-*.log                       # 按约 5MB 分割的历史日志
├── httpd/                   # iomplus_httpd（容器内 /var/log/nginx）
│   ├── access.log / error.log          # agent 下载/注册口 8023 的访问日志
│   └── access.log.N.gz / error.log.N.gz# 每日轮转
├── nginx/                   # iomplus_ui（容器内 /var/log/nginx）
│   ├── access.log / error.log          # 控制台 443 的访问日志
│   └── access.log.N.gz / error.log.N.gz# 每日轮转（error 可保留更多天）
├── mig/                     # 数据迁移工具（iomplus_migration_tool，未启用时为空）
├── influxdb/                # 时序库侧日志（容器内，多为空）
├── prometheus/              # 监控采集侧日志（容器内，多为空）
└── ui/                      # 前端侧日志（容器内，多为空）
```

### 2.3 服务 ↔ 日志目录对应（Docker bind mount）

| Docker 服务 | 镜像 | 宿主日志目录（=容器内路径） | 宿主代码挂载 |
|------------|------|--------------------------|-------------|
| iomplus_ui | nginx | `nginx` → `/var/log/nginx` | `webui/dist`、`GraphicTutorial/dist` |
| iomplus_httpd | nginx | `httpd` → `/var/log/nginx` | `laganalyser/dockerfiles/business/agent`、`dl.conf` |
| iomplus_web | sangfor/iomplus:1.0.0 | `web` → `/home/logs` | `laganalyser` → `/opt` |
| iomplus_analyser | sangfor/iomplus:1.0.0 | `analyser` → `/home/logs` | 同上 |
| iomplus_periodic_task / app_graph_task / cache_data / web_email | sangfor/iomplus:1.0.0 | `periodic` `/cache` 等 | 同上 |
| iomplus_idle_vms | sangfor/iomplus:1.0.0 | `idle` → `/usr/local/iom_idle_vms` | 同上 |
| iomplus_cmdb | sangfor/cmdb:1.0.0 | `cmdb` → `/home/logs` | `dockerfiles/business/prometheus` |
| iomplus_mongodb | mongo | docker volume `iomplus_mongodb_data` → `/data/db` | — |
| iomplus_influxdb-1~4 | influxdb:1.8-alpine | docker volume `iomplus_influxdb_N_data` → `/var/lib/influxdb` | `influxdb.conf` |
| iomplus_alert_data / influx-proxy | influxdb / 自研 | volume `iomplus_influxdb_data` | `influxdb.conf` |
| iomplus_prometheus / alertmanager | prom/prometheus:v2.39.1 / alertmanager:v0.24.0 | 容器内 stdout | `prometheus` 配置目录 |
| iomplus_cache | memcached:1.6.6-alpine | 容器内 | — |

> 说明：cmdb 进程实际写的是容器内 `/home/logs/cmdb.log`（=宿主 `cmdb/cmdb.log`）；宿主根目录并不存在 `/home/logs`，那是容器内挂载点路径，排障时直接在宿主 `` 下查看即可。

### 2.4 系统级日志（`/var/log/`）

| 文件/目录 | 用途 |
|----------|------|
| `/var/log/messages`、`/var/log/messages-YYYYMMDD` | 系统内核/服务 syslog 总日志 |
| `/var/log/secure`、`/var/log/secure-YYYYMMDD` | 安全/登录审计（SSH 登录、sudo） |
| `/var/log/cron` | 定时任务日志 |
| `/var/log/journal/` | systemd journal（`journalctl` 查询） |
| `/var/log/btmp`、`/var/log/lastlog` | 登录失败/最近登录记录 |
| `/var/log/nginx/` | 宿主 nginx（当前空，业务 nginx 日志在 /home/iomlog） |

## 三、关键日志说明

### 1. 控制台入口与前端（iomplus_ui，HTTPS 443）
- 访问日志：`nginx/access.log`
- 错误日志：`nginx/error.log`（控制台加载失败、404/400、证书问题可在此排查）
- 特征：登录后访问 `GET /` 出现异常（如 `400`），多为协议/端口探测误发，正常为 `200`。

### 2. Agent 下载/注册口（iomplus_httpd，TCP 8023）
- 访问日志：`httpd/access.log`
- 特征：内网 agent 会定时轮询 `/package/linux/package.json`（UA 为 `Go-http-client/1.1`，来源如 `100.64.0.2`）。若 agent 无法下载/升级包，看该日志是否有该请求；无请求则是 agent 侧到 8023 链路问题。

### 3. Web 后端（iomplus_web，Django）
- 当前日志：`web/iom/iom_web_info.log`
- 历史归档：`web/iom/iom_web_info.<时间戳>.log.zip`（`unzip -p xxx.zip | grep ERROR` 查历史）
- 重启记录：`web/iom_restart.log`
- 常见排查点：登录失败、页面报 5xx、邮件（`optimization.views.email`）、升级状态（`system_settings.views.upgrade`）等后端逻辑。

### 4. 升级日志（iomplus_upgrade 流程）
- `web/iom_upgrade.log`（升级主流程）
- `cache/iom/iom_web_info.log`（升级状态/进度落库，`system_settings.views.upgrade`）

### 5. 分析器（iomplus_analyser）
- 当前日志：`analyser/iom/iom_exe.log`
- 历史归档：`analyser/iom/iom_exe.<时间戳>.log.zip`
- 特征：模块 `analyser.score` 等，用于排查“分析/评分任务未执行、分析结果缺失”。

### 6. 周期任务 / 应用图任务（iomplus_periodic_task、app_graph_task）
- 当前日志：`periodic/iom/iom_web_info.log`
- 特征：`schedule.management.commands.periodic`、`knowledge_gragh.*`（知识图谱/主机资源成本等周期任务）；任务调度失败、图计算异常在此排查。

### 7. 缓存刷新（iomplus_cache_data）
- 当前日志：`cache/iom/iom_web_info.log`
- 特征：`schedule.management.commands.refresh`，用于排查页面数据不刷新、缓存未更新。

### 8. 配置管理/巡检（iomplus_cmdb，Go）
- 当前日志：`cmdb/cmdb.log`
- 约 5MB 自动分割的历史日志：`cmdb/cmdb-<时间戳>.log`
- 特征：logrus 格式 `time=... level=... msg=...`，排查配置下发、注册回写失败。

### 9. 闲置虚拟机检测（iomplus_idle_vms，Go Agent）
- 当前日志：`idle/develop.logger`
- 历史归档：`idle/develop.<时间戳>.logger.zip`
- 特征：`TASK FINISH`、`insert to influx: N`；用于排查闲置机检测/开机任务未触发、influx 写失败。

### 10. 数据底座（监控与时序）
- 时序数据（主机/资源指标）：influxdb 容器（volume `iomplus_influxdb_*_data`），数据文件不在宿主宿目录，需进容器查看（`docker exec iomplus_influxdb-1.xxx influx ...`）
- 监控抓取/告警：prometheus / alertmanager 容器，配置与采集规则位于 `laganalyser/dockerfiles/business/prometheus/`
- 业务文档型数据：mongodb 容器（volume `iomplus_mongodb_data`）
- 缓存：memcached 容器

### 11. 部署/异常定位辅助
- 部署启动过程：`boot.log`（含 HOST_IP、各服务 swarm deploy 顺序）
- 容器运行状态/重启次数：`docker service ps iomplus_web --no-trunc`
- 容器 stdout（未挂载到宿主的服务）：`docker logs <container>`

## 四、排障建议（速查）

### 4.1 常见问题 → 看哪份日志

| 现象 | 首选日志（绝对路径） |
|------|--------------------|
| 控制台无法访问/页面 404/证书异常 | `nginx/access.log`、`nginx/error.log` |
| Agent 无法下载/升级包 | `httpd/access.log`（查 `/package/linux/package.json` 请求） |
| 页面 5xx / 登录失败 / 业务流程报错 | `web/iom/iom_web_info.log`（先 `grep ERROR`） |
| 分析/评分任务未执行 | `analyser/iom/iom_exe.log` |
| 周期/图任务失败 | `periodic/iom/iom_web_info.log` |
| 页面数据不刷新 | `cache/iom/iom_web_info.log` |
| 配置下发/注册失败 | `cmdb/cmdb.log` |
| 闲置机检测/开机异常 | `idle/develop.logger` |
| 升级失败 | `web/iom_upgrade.log`、`cache/iom/iom_web_info.log` |
| Web 进程崩溃/重启 | `web/iom_restart.log`、`docker service ps iomplus_web --no-trunc` |
| 系统层面（SSH/内核/磁盘） | `/var/log/messages`、`/var/log/secure`、`journalctl -xe` |
| 时序数据缺失 | `docker exec` 进 influxdb/prometheus 容器，结合 `laganalyser/dockerfiles/business/prometheus/` 配置 |

### 4.2 常用命令

```bash
# 实时跟踪后端报错
tail -f web/iom/iom_web_info.log | grep --line-buffered -iE "error|exception|traceback"

# 查某时段历史归档（zip 需要解压）
unzip -p analyser/iom/iom_exe.2026-09-14_05-00-30_xxx.log.zip | grep -iE "error" | head

# 统计某服务当天 ERROR 数量
grep -c "ERROR" cmdb/cmdb.log

# 查看容器是否频繁重启（判断服务是否在崩）
docker service ps iomplus_web --no-trunc
docker ps --format '{{.Names}}\t{{.Status}}'

# 查看未绑定宿主目录的服务日志（stdout）
docker logs --tail 200 iomplus_alertmanager

# 磁盘/进程兜底检查
df -hT /
uptime
```

### 4.3 注意事项

1. `` 下目录权限为 `drw-r----- root:root`，root 登录可直接读；**只读排查**，不要改/删日志（CMDB 按大小轮转、nginx 按天轮转，历史自动保留）。
2. 中文文档使用 UTF-8；历史 `.zip` 内的日志直接 `unzip -p` 查看，无需解压落盘。
3. `xx.csv`（33MB）、`test_mail_server.py`、`cc.log` 为调试期遗留文件，不属于运行日志，可忽略，不要删除。
4. 分析“时间相关”问题时，注意日志时间均为 `+0800`（东八区），与 influx 中 UTC 时间（如 `08:28:16Z`）相差 8 小时，对比时需换算。
5. 涉及时序数据/告警的排障，优先确认对应容器（influxdb-1~4、prometheus、alertmanager）运行状态，再查容器内数据与配置挂载 `laganalyser/dockerfiles/business/</code>`。

