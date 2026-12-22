# vdc 平台架构知识库
## 项目简介
vdc（Virtual Desktop Controller）是VDI的客户认证、资源管理平台，其负责vdi客户端的认证服务端、用户账号管理、终端信息管理、资源（虚拟桌面、sbc1远程应用、sbc2远程应用、pc工作站）管理、虚拟机模板管理、用户配置、资源策略等功能

## 关键事项
- 嵌套登录会占用高级用户或者铂金用户授权
- 访问3D虚拟机占用高级用户或者铂金用户授权

## 核心实体关系与协同机制（用户 / 角色 / 资源 / 策略组 / 终端）

> 排障意义：客户端提示"登录方式不对""无可访问资源"时，首先要判断是**授权关系断了**（角色-用户-资源）还是**管控策略不匹配**（策略组），两者排查方向完全不同。授权关系的变更记录在 VDC 审计日志（见「日志结构」章 `persistence/audit/`），且变更时间可能远早于用户发现故障的时间。

### 1. 核心关系概述

VDC 平台中，**用户、角色、资源**是核心的授权铁三角，通过**角色（Role）**将用户与资源绑定；**策略组（GlobalGrPolicy）**则作为独立的管控层，对匹配到的对象施加行为/安全管控；**终端**是用户接入资源的物理入口，同时也是策略的最终生效载体。

| 实体 | 职责 | 关键点 |
|---|---|---|
| 用户 | 登录主体 | 通过角色获得资源授权，通过策略组获得行为管控 |
| 角色（Role） | 授权关系的载体 | 同时持有 `relation_uids`（用户）和 `rc_ids`（资源） |
| 资源 | 访问目标 | 独享/共享桌面、sbc1/sbc2 远程应用、pc 工作站 |
| 策略组（GlobalGrPolicy） | 独立管控层 | 与角色互相独立配置，管控水印/USB/剪贴板/打印等 |
| 终端 | 接入设备与策略执行端 | 接收策略下发并在会话侧实际执行 |

### 2. 各实体关系详解

#### 2.1 用户与角色：通过授权绑定

角色是 VDC 中管理用户与资源授权的**核心实体**。创建角色时需同时关联用户（`relation_uids`）和资源（`rc_ids`），角色赋予了用户访问资源的权限。

- VDC 平台通过 `rdb_get_resource` 库函数，基于**用户-角色关联**查询用户被授权的资源列表
- 一个用户可以关联**多个**角色；每个角色包含用户和资源，形成 `用户 → 角色 → 资源` 的映射
- **排障要点**：用户"看不到资源"最常见的原因就是被移出了某个角色，或角色解绑了该资源——此时客户端表现为"无可访问资源"，但服务端不会报错

#### 2.2 用户与策略组：通过关联生效

策略组关联到用户或用户组上，每个用户可关联**多个**策略组，策略按优先级依次生效（**数值越小优先级越高，1 为最高**）。

- 查询某用户所有生效策略组：`GET /v1/users/:user_id/bind_policy`
- 高版本中出于安全考虑，**用户组管理接口不能直接关联策略**，需在策略管理接口中对用户组进行关联（版本差异，排障时注意）

#### 2.3 角色与策略组：作用域与管控的分离

- 角色负责"**能不能访问**"（授权关系），策略组负责"**访问时怎么管控**"（行为约束）
- 二者是**独立配置、独立管理**的实体，互不隶属
- 用户通过角色获得资源访问权后，其所属策略组管控其会话行为（水印、剪贴板、USB 映射、打印等）
- **删除角色时系统会校验该角色是否被策略等对象引用**，存在残留关联时会拒绝删除（需清理脏数据）——排障时若"删不掉角色"，方向是找残留引用

#### 2.4 资源与策略组：策略作用的目标对象

- 策略组可关联到 VDC **站点、区域、虚拟机、用户、OU、安全组**等对象，策略最终在这些对象所属的**终端侧**生效
- 资源（独享/共享桌面、远程应用）是用户实际访问的业务对象
- 策略组控制的是资源被访问时的**安全与行为参数**，而非资源本身

#### 2.5 终端：用户接入与策略生效的物理载体

- 终端（aDesk / 瘦客户机 / PC）是用户接入虚拟桌面/应用的设备，也是策略最终落地的执行端
- 在 VDC 控制台**「客户机管理」**中统一管理，可查看版本、网络状态、延迟，并下发远程命令（重启、关机、分辨率调整等）
- 策略组中的水印、USB 控制、剪贴板控制等，最终由**终端侧的会话进程**接收并执行，并与虚拟机 Agent 实现管控效果
- **排障要点**：策略"配了但不生效"时，需同时检查策略组是否关联到了该对象、以及终端侧是否收到下发

### 3. 关联流程示例

一个典型用户接入受控桌面的完整链路：

```
终端登录 → 用户认证 → 角色匹配（获取授权资源） → 接入虚拟桌面 → 策略组匹配（生效管控规则） → 终端执行管控
```

以 API 调用视角表示：

```
用户（relation_uids） ──[角色 Role]──> 资源（rc_ids）
用户（bind_policy）   ──[策略组]──────> 管控行为（水印 / USB / 剪贴板等）
终端（接入设备）       <──[策略下发]──── 策略组
```

角色决定**可以访问哪些资源**；策略组决定**访问时的行为约束**；终端是这一切约束的**最终执行者**。

### 4. 操作入口（VDC 控制台）

| 控制台模块 | 管理内容 |
|---|---|
| 用户管理 | 用户账号、所属用户组、关联的角色与策略组 |
| 资源管理 | 独享/共享桌面、远程应用等资源，绑定到角色或用户 |
| 角色管理 | 创建/编辑角色，维护"用户-资源"授权关系 |
| 策略组管理 | 创建/编辑策略组，配置水印、剪贴板、认证等管控项，关联到用户/用户组/虚拟机/区域等对象 |
| 终端管理 | 管理接入终端设备，监控状态、下发策略与远程命令 |

### 5. 配置变更回溯排查法（配置类问题专用）

> 仅适用于**VDC 配置导致**的异常（登录方式不对、无可访问资源、角色/策略组不生效等）。终端、agent、qemu、aspace、IOM 等其它端问题仍按常规日志分析（`agents/oracle.md` 3.0 总策略）处理。

服务端不会为"配置被改坏"报错——管理员的修改是**成功操作**，只是结果对用户不利。因此信号不在故障时刻，而在**变更时刻**，且可能远早于用户发现故障（实例：管理员 11-02 将用户移出角色，用户 11-09 才发现无法访问资源）。

**第一步：查当前配置是否存在（优先）**

核对问题用户/终端/资源在 VDC 侧的当前配置状态，判断是否存在且正常：

| 检查项 | 关联实体 | 判断依据 |
|---|---|---|
| 用户是否仍在角色中 | 用户-角色 | `relation_uids` 是否含该用户；`rdb_get_resource` 返回结果 |
| 角色是否仍绑定目标资源 | 角色-资源 | 角色 `rc_ids` 是否含该资源 |
| 策略组是否正确生效 | 用户-策略组 | `GET /v1/users/:user_id/bind_policy`，按数值优先级（1 最高） |
| 认证方式是否匹配 | 用户-认证 | 配置的登录方式与客户端实际使用的登录方式是否一致 |

配置**存在且正常** → 配置侧无异常，不必查控制台操作日志，转常规日志分析。
配置**不存在或不正常**（用户已不在角色中、角色掉了资源、策略组未关联） → 进入第二步。

**第二步：回溯控制台操作日志（由近及远，1 个月为上限，命中即停）**

- **主日志**：`persistence/php-cgi/php.log`（管理员操作记录，含提交与响应的数据样式）
- **时间范围**：从故障时间**向前回溯**，**1 个月为上限而非必须查满**——由近及远逐天看，一旦命中相关变更即停止（若最近 7 天就能定位到变更，就无需再往前查）。受日志保留期约束，实际范围为 min(保留天数, 1 个月)
- **筛选主键**：问题**用户名** / **终端标识** / **资源名**，精确过滤而非全文 grep
- **重点操作**：从角色移除用户、角色解绑资源、角色删除、授权关系变更、策略组解绑/改绑/优先级调整、用户禁用、认证方式变更
- **排序**：按时间倒序，找故障时间之前**最近一次**相关变更

**辅助日志**（php.log 语义不足时交叉印证）：
- `persistence/audit/YYYYMMDD.sq3`——审计日志，记录了管理员操作了什么；**按天分文件，历史为 `.sq3.gz`（需先解压），跨天需逐天打开**
- `seclog/`——以用户/虚拟机为视角记录关键操作
- `persistence/php-cgi/cfgupdate/convert_admin_ctrl_user_sfr.php.log` 等带 `convert_admin_ctrl_*` 前缀的文件——具体管理动作的转换日志

**第三步：建立因果链**

`变更时间 → 操作人 → 变更内容 → 如何导致当前症状`。例："11-02 管理员 X 将用户 U 从角色 R 移除 → U 失去资源 S 授权 → 11-09 客户端提示无可访问资源"。

找到相关变更即为高置信根因；报告中必须写明**变更时间早于故障时间**，该证据按"症状相关 + 最近一次相关变更"计权重，**不因落在故障时间窗之外而降权**。

## 一、模块列表

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|----------|--------|--------|
| agentd | agentd（Go可执行）, agent_client, wakeonlan, libworkstation_rpc.so（C++动态库） | PC工作站代理管理服务，处理工作站注册、心跳、远程电源管理、Agent升级、密码重置、性能告警、远程协助、策略下发等，并提供工作站侧C++ RPC库 | `<vdc代码路径>/vdc-services/agentd` | ./agentd/agentd.log |
| applicationd | applicationd, applicationctl | 应用管理服务（轻量骨架服务），基于zion框架，仅提供Hello心跳接口用于服务存活检测 | `<vdc代码路径>/vdc-services/applicationd` | ./applicationd/applicationd.log |
| appstackmgrd | appstackmgrd | aDesk软件分发管理服务，基于HCI磁盘能力实现软件库制作、分发、跨集群复制、版本管理、回滚、录制虚拟机管理 | `<vdc代码路径>/vdc-services/appstackmgrd` | ./appstackmgrd/appstackmgrd.log |
| cloudmgrd | cloudmgrd, cloudctl, vtp_mock, scp_mock, protoc_gen_adapter, _wrap_sfls_linkage_encapsulate.a | 虚拟化平台(HCI/VTP/SCP)适配层，封装集群、虚拟机生命周期、网络、磁盘、快照、镜像、基镜像、分布式防火墙、自定义属性、任务、报表中心、IOM、告警、高级配置等190+RPC接口 | `<vdc代码路径>/vdc-services/cloudmgrd` | ./cloudmgrd/cloudmgrd.log |
| dbctl | dbctl | 数据库工具，将老版本SQLite数据迁移到OpenGauss，支持表名/字段类型/字段名/字段值转换、自增主键补齐、序列号重置、视图迁移、数据库语句执行 | `<vdc代码路径>/vdc-services/dbctl` | ./dbctl/dbctl.log |
| desktopd | desktopd, desktopdctl | 桌面接入管理服务，处理用户接入虚拟桌面、释放认证服务器、用户/会话/桌面关联关系管理、个人盘CRUD | `<vdc代码路径>/vdc-services/desktopd` | ./desktopd/desktopd.log |
| dfwmgrd | dfwmgrd, dfwmgrd-tool | 分布式防火墙(DFW)管理服务，提供生效域、策略、规则、自定义服务、IP组、虚拟机组、连通域、资源池、拦截日志配置、VTP映射等管理能力 | `<vdc代码路径>/vdc-services/dfwmgrd` | ./dfwmgrd/dfwmgrd.log |
| iomproxyd | iomproxyd | IOM代理服务，作为VDC与IOM之间的代理，提供告警/监控数据获取、用户登录/认证/资源信息维护、会话注销、Spice下发/资源接入/退出记录、VTP关联操作下发、IOM连通性检查、配置管理及多个定时任务 | `<vdc代码路径>/vdc-services/iomproxyd` | ./iomproxyd/iomproxyd.log |
| license_ng | license_ng, sf-license, license-debug, license-tools | 授权分配管理服务，提供授权占用/释放/保活/详情查询、总授权数/占用授权数统计、授权信息调试、授权激活(在线/离线)、授权清除、授权数据删除、节点授权状态查询 | `<vdc代码路径>/vdc-services/license_ng` | ./license_ng/license_ng.log |
| policymgrd | policymgrd | VDC策略管理服务，实现外部策略联动：零信任(Atrust)策略检测结果接入、虚拟机条件策略同步、外部策略匹配结果批量查询、外部策略与VDI会话+虚拟机关系维护、acl规则下发联动 | `<vdc代码路径>/vdc-services/policymgrd` | ./policymgrd/policymgrd.log |
| spbetter | product（spbetter插件，安装到/usr/local/spbetter/plugin/exec/product） | spbetter在线升级插件，由spbetter进程调用，提供产品信息查询、升级前后/回滚前后检测、自动升级检查、外部升级/回滚、重启、上报检查等能力 | `<vdc代码路径>/vdc-services/spbetter` | ./product/product.log |
| taskd | taskd, taskctl | 异步任务管理服务，提供任务创建/启动/更新/取消/心跳保活/列表/详情/删除，支持元数据、标签、优先级、最大运行时间等属性 | `<vdc代码路径>/vdc-services/taskd` | ./taskd/taskd.log |
| tplmgrd | tplmgrd, tplmgrctl | 虚拟机模板管理服务，提供模板创建/导入/扫描/查询/更新/删除/重建、模板电源管理、模板版本创建/预检查/查询/更新/删除/扫描/切换、模板分组管理、任务进度查询、UUID信息查询、模板连接信息查询 | `<vdc代码路径>/vdc-services/tplmgrd` | ./tplmgrd/tplmgrd.log |
| userd | userd, sessionctl, ldaputil | 用户会话管理服务，提供会话预创建/用户登录/认证/注销/取消认证/全部注销/保活/信息更新与查询/缓存刷新/用户在线状态批量查询/用户信息查询/授权类型调整 | `<vdc代码路径>/vdc-services/userd` | ./userd/userd.log |
| vmmgrd | vmmgrd, vmmgrdctl | 虚拟机管理服务，提供虚拟机查询/编辑/批量编辑/删除/数据同步、电源操作(同步+异步)、重置系统盘、内存快照更新、连接信息查询、模板版本更新、高级配置更新、关联用户更新、重命名、CPUID生成、隐藏盘添加、磁盘CRUD/扩容/挂载/派生/克隆/合并/替换/强制卸载、扩容审批、timeplan更新 | `<vdc代码路径>/vdc-services/vmmgrd` | ./vmmgrd/vmmgrd.log |
| xclientd | xclientd, xclientctl | 客户端服务（轻量骨架服务），基于zion框架，仅提供Hello心跳接口用于服务存活检测 | `<vdc代码路径>/vdc-services/xclientd` | ./xclientd/xclientd.log |
| zion | zion.tar.gz（框架打包） | VDC Go微服务开发框架，封装日志(logrus)、配置(Viper)、gRPC+grpc-gateway、信号处理、模块管理、插件管理(redis/cluster/mutex/safe/aes/xsql)、cron定时任务、validate校验、错误处理、panic处理、i18n国际化、protoc公共定义 | `<vdc代码路径>/vdc-services/zion` | ./zion/zion.log |
| cluster-agent | cluster-agent | 集群节点Agent，运行于每个节点，向主控注册、维持心跳、上报健康状态、接收并执行主控下发的服务控制/命令执行/hosts管理等指令；监听端口8852 | `<vdc代码路径>/cluster/cmd/agent` | cluster-agent.log |
| cluster-agentcli | cluster-agent-cli | 本地Agent命令行工具，通过gRPC连接本机8852端口，控制本节点的维护模式和hosts网络映射 | `<vdc代码路径>/cluster/cmd/agentcli` | cluster-agent-cli.log |
| cluster-balancer | cluster-balancer | 集群负载均衡器（IPVS控制），当前为占位实现，未实现具体功能 | `<vdc代码路径>/cluster/cmd/balancer` | cluster-balancer.log |
| cluster-cli | cluster-cli | 集群管理命令行工具，通过gRPC连接集群管理端8851端口，提供status/sync/exec/log/node/service/date/maintenance/net等子命令 | `<vdc代码路径>/cluster/cmd/cli` | cluster-cli.log |
| cluster-dns | cluster-dns | 集群DNS服务（TCP/UDP 8853），当前为占位实现，未实现具体功能 | `<vdc代码路径>/cluster/cmd/dns` | cluster-dns.log |
| cluster-fullsync | cluster-fullsync | 文件整体同步守护进程，监听8854端口；支持sender/receiver双角色，定时计算节点间文件差异并通过rsync(8855)同步；提供check/pause/resume/status子命令 | `<vdc代码路径>/cluster/cmd/fullsync` | cluster-fullsync.log |
| cluster-server | cluster-server | 集群主控服务，运行集群管理API(8851)与集群控制器API(8850/TLS)；负责节点注册/反注册/心跳/健康上报、节点状态监控与状态机迁移、服务调度、心跳流转发、命令分发 | `<vdc代码路径>/cluster/cmd/server` | cluster-server.log |
| cluster-tunclient | cluster-tunclient | 隧道客户端，向隧道服务端发送数据，当前为占位实现 | `<vdc代码路径>/cluster/cmd/tunclient` | cluster-tunclient.log |
| cluster-tunserver | cluster-tunserver | 隧道服务端，接收隧道客户端数据，当前为占位实现 | `<vdc代码路径>/cluster/cmd/tunserver` | cluster-tunserver.log |
| cluster-internal-agent | (库) | Agent内部实现库：agent主流程、gRPC API、健康监控、指标采集、节点服务(systemd+命令执行+hosts管理)、节点状态、systemd运行时封装 | `<vdc代码路径>/cluster/internal/agent` | - |
| cluster-internal-server | (库) | Server内部实现库：集群主流程、gRPC API(manager/controller/heartbeat)、节点管理器、节点状态机、服务调度器、心跳管理器、集群状态、指标采集 | `<vdc代码路径>/cluster/internal/server` | - |
| cluster-internal-fullsync | (库) | Fullsync内部实现库：gRPC API、接收端(差异计算/文件同步/操作执行)、发送端(定时差异检测/全量同步触发/暂停恢复/失败重试/强制同步)、服务封装、指标采集 | `<vdc代码路径>/cluster/internal/fullsync` | - |
| cluster-pkg-client | (库) | gRPC客户端公共库：集群管理端客户端构造、默认端点发现(通过cluster-manager.service DNS解析)、context连接管理 | `<vdc代码路径>/cluster/pkg/client` | - |
| cluster-pkg-consts | (库) | 集群常量定义：版本号、集群主机名、各组件端口(Controller8850/Manager8851/Agent8852/DNS8853/FullSync8854/Rsync8855)、命令队列名 | `<vdc代码路径>/cluster/pkg/consts` | - |
| cluster-pkg-fsync | (库) | 文件同步公共库：SyncOption同步选项(include/exclude/delete/connTimeout)、操作命令列表、角色定义、rsync参数构造、yaml配置加载、文件匹配判断 | `<vdc代码路径>/cluster/pkg/fsync` | - |
| cluster-pkg-inotify | (库) | 文件监听库：基于fsnotify封装的Watcher，支持事件池化、自动重新监听被删除文件、可配置监听选项 | `<vdc代码路径>/cluster/pkg/inotify` | - |
| cluster-pkg-node | (库) | 节点领域库：Node/Nodes模型与状态、device设备配置/网络/hosts管理、legacy老集群角色检测(director/realserver/singlenode)与密钥加解密、matcher节点过滤器、schlog调度日志、sri服务运行时接口 | `<vdc代码路径>/cluster/pkg/node` | - |
| cluster-pkg-unit | (库) | 集群可调度服务管理库：Service/ServiceGroup/Manager模型，支持自定义调度函数/采集函数/状态构建/就绪检查，统一注册集群组件并提供遍历/查询 | `<vdc代码路径>/cluster/pkg/unit` | - |
| cluster-pkg-util | (库) | 公共工具库：cli(cobra)、daemon(systemd就绪通知+HTTP检查)、datetime、event、executor(命令执行+异步队列+任务状态)、filex、log(zion/stdout多适配器)、netx、printer、qdbm、server(grpc/http)、token、typex、wait | `<vdc代码路径>/cluster/pkg/util` | - |
| cluster-units | (库) | 集群组件统一注册入口：通过init注册access接入组件(apache/userd/tcmgrd/vdid/desktopd/vmmgrd/licensed)与middleware中间件组件(rsync/fullsync/opengauss/redis)到unit管理器 | `<vdc代码路径>/cluster/units` | - |
| dnsd | dnsd | DNS代理守护进程，提供DNS代理/缓存/转发服务，基于libevent实现，支持资源记录缓存与更新线程 | `<vdc代码路径>/linux-server/dnsd` | dnsd.log |
| dnsdclient | dnsdclient | DNS客户端命令行工具，通过本地dnsd接口解析域名获取IP列表，支持单实例与重试 | `<vdc代码路径>/linux-server/dnsdclient` | dnsdclient.log |
| dhcpserver | lfwdhcp | DHCP服务守护进程，提供自动IP分配、地址池管理、租约管理、IP冲突检测(checkip)与多接口支持 | `<vdc代码路径>/linux-server/dhcpserver` | lfwdhcp.log |
| proxy | proxy, proxyworker | HTTP/HTTPS代理服务，父子进程架构(parent管理/worker处理)，支持会话管理、连接池复用、请求转发 | `<vdc代码路径>/linux-server/proxy` | proxy.log |
| schannel | schannel-server, schannel-client | 安全通道服务，提供基于SSL/TLS的加密通信通道，实现客户端/服务端密钥协商与RC4加密传输 | `<vdc代码路径>/linux-server/schannel` | schannel-server.log, schannel-client.log |
| schedule | schedule, libschedule.so, schsnd_util | 调度服务守护进程，提供模块间指令调度、消息队列分发、脚本执行、子进程管理与按依赖顺序启停业务模块 | `<vdc代码路径>/linux-server/schedule` | schedule.log |
| sslnotifier | sslnotifier, libsslnotifier.so | SSL通知服务守护进程，基于Redis/hiredis订阅发布机制向订阅者推送系统消息、告警事件，监控网关状态 | `<vdc代码路径>/linux-server/sslnotifier` | sslnotifier.log |
| fwserver | fwserver | 防火墙服务守护进程，管理防火墙规则表、iptables规则转换、QoS限速、URL过滤记录、NAT、策略路由与日志线程 | `<vdc代码路径>/linux-server/fwserver` | fwserver.log |
| fwupdate | fwupdate | 防火墙更新命令行工具，通过消息队列向fwserver下发防火墙规则更新指令 | `<vdc代码路径>/linux-server/fwupdate` | fwupdate.log |
| snmpagent | snmpagent, sinfor_mib_cmd, snmp_get_common | SNMP代理守护进程，基于WebNMS Agent Toolkit实现SNMP协议(v1/v2c/v3)、MIB管理、ACL控制与Trap告警发送 | `<vdc代码路径>/linux-server/snmpagent` | snmpagent.log |
| snmpmibs | (MIB定义文件集合) | SNMP MIB定义文件模块，包含RFC1213、SANGFOR-GENERAL-MIB、SINFOR-MIB等标准与企业私有MIB定义 | `<vdc代码路径>/linux-server/snmpmibs` | (无独立日志) |
| snmpoid | cluster-distribute, get_ssl_con_user, get_ssl_new_con_user, get_ssl_vpn_flow, get_ssl_vpn_state, snmp_get_common, shell | SNMP OID扩展查询工具集，提供SSL VPN并发用户数、新增连接数、流量、状态等OID的脚本化查询实现 | `<vdc代码路径>/linux-server/snmpoid` | snmpoid.log |
| syslog-ng | (第三方syslog-ng集成) | syslog-ng日志系统定制集成模块，包含单元测试，用于系统日志统一收集与转发 | `<vdc代码路径>/linux-server/syslog-ng` | syslog-ng.log |
| sms | libsms.so, sms_proxy, smssp | 短信服务模块集合：libsms提供短信收发库，sms_proxy代理短信收发，smssp实现CMPP/SGIP/SMGP/HTTP等多种短信网关协议 | `<vdc代码路径>/linux-server/sms` | sms_proxy.log, smssp.log |
| sms_sender | sms_sender | 短信发送命令行工具，从sysconf.db读取短信配置，通过sms_client发送告警/测试短信，支持国际编码转换 | `<vdc代码路径>/linux-server/sms_sender` | sms_sender.log |
| boa_cluster | boa, boa_indexer | 轻量级Web服务器(boa定制版)，提供HTTP服务与CGI支持，集成集群能力 | `<vdc代码路径>/linux-server/boa_cluster` | boa.log |
| cgi-common-lib | libcgi_common.so | CGI公共库，提供CGI通用功能：Cookie、编码、HTML解析、多语言资源、配置命令、CGI链表等 | `<vdc代码路径>/linux-server/cgi-common-lib` | (库无独立日志) |
| cgi_login | login.cgi | 登录CGI程序，处理Web登录认证(账号/短信/Ukey)、账号策略、Cookie记录、登录短信验证 | `<vdc代码路径>/linux-server/cgi_login` | login.cgi.log |
| cgi-src | svpn.cgi | SVPN主CGI程序，提供SSL VPN Web控制台核心业务接口，包含备份、DB接口、加解密、集群DN通知等 | `<vdc代码路径>/linux-server/cgi-src` | svpn.cgi.log |
| cgi_system | ssl_webui_sys.cgi | 系统管理Web UI CGI程序，提供系统配置Web界面接口，支持集群、LDAP、JSON、国际化 | `<vdc代码路径>/linux-server/cgi_system` | ssl_webui_sys.cgi.log |
| ctrlsys_webagent | ctrlsys_webagent | 控制系统Web Agent守护进程，负责Web配置下发与分发、HTTP客户端通信、网络IP获取 | `<vdc代码路径>/linux-server/ctrlsys_webagent` | ctrlsys_webagent.log |
| mod_auth_kerb-5.4 | mod_auth_kerb.so | Apache Kerberos认证模块，提供SPNEGO/Kerberos单点登录认证，支持GSSAPI | `<vdc代码路径>/linux-server/mod_auth_kerb-5.4` | mod_auth_kerb.log |
| mod_bw | mod_bw.so | Apache带宽限制模块，提供基于连接/虚拟主机的带宽控制与流量整形 | `<vdc代码路径>/linux-server/mod_bw` | mod_bw.log |
| mod_http_host_prevent | mod_http_host_prevent.so | Apache HTTP Host防护模块，防止非法Host头访问，结合集群Redis做主机访问控制 | `<vdc代码路径>/linux-server/mod_http_host_prevent` | mod_http_host_prevent.log |
| mod_mvcon | mod_mvcon.so | Apache移动控制模块，处理虚拟机连接控制与集群会话调度，集成VTP/tsmanager接口 | `<vdc代码路径>/linux-server/mod_mvcon` | mod_mvcon.log |
| mod_por_inject | mod_por_inject.so | Apache Portal注入模块，向Web页面注入会话/用户信息，结合session_client与ip_compatible | `<vdc代码路径>/linux-server/mod_por_inject` | mod_por_inject.log |
| mod_reqtimeout | mod_reqtimeout.so | Apache请求超时模块，设置请求读取/发送超时，防止慢速DoS攻击 | `<vdc代码路径>/linux-server/mod_reqtimeout` | mod_reqtimeout.log |
| mod_ssl | mod_ssl.so | Apache SSL模块(深信服定制版)，提供HTTPS支持、证书管理、SSL会话缓存，集成国密OpenSSL | `<vdc代码路径>/linux-server/mod_ssl` | mod_ssl.log |
| mod_stay_trace | mod_stay_trace.so | Apache驻留追踪模块，基于bitmap追踪用户会话驻留状态，结合session_client与Redis | `<vdc代码路径>/linux-server/mod_stay_trace` | mod_stay_trace.log |
| mod_twf_cluster | mod_twf.so | Apache TWF集群模块(Trust Web Framework)，提供认证、会话、攻击防护、教育课程、IOM、短信等集群化Web框架 | `<vdc代码路径>/linux-server/mod_twf_cluster` | mod_twf.log |
| mod_unique_id | mod_unique_id.so | Apache唯一ID模块，为每个请求生成全局唯一标识符，基于加密随机数 | `<vdc代码路径>/linux-server/mod_unique_id` | mod_unique_id.log |
| ocsp_cgi | ocsp_cgi.cgi | OCSP证书状态查询CGI程序，提供证书在线状态协议查询接口 | `<vdc代码路径>/linux-server/ocsp_cgi` | ocsp_cgi.log |
| php_ext | (PHP扩展.so集合: cluster/strdes/svdi/ldap/sodium/yaml) | PHP扩展模块集合，包含深信服cluster/strdes/svdi扩展与开源ldap/libsodium/yaml扩展 | `<vdc代码路径>/linux-server/php_ext` | (扩展按模块) |
| clusterd | clusterd, cmodctrl.so, cmodsvpn.so, gwwatcher, libexec工具 | 集群守护进程核心，提供集群心跳、节点发现、主节点选举、数据同步、IPVS负载均衡、节点状态监控、网关监控、多播通信与控制模块加载 | `<vdc代码路径>/linux-server/clusterd` | clusterd.log |
| pro_online_cluster | pro_online | 在线用户集群同步程序，统计并同步集群在线用户、锁定用户、教育课程在线信息，支持gRPC网关与授权校验 | `<vdc代码路径>/linux-server/pro_online_cluster` | pro_online.log |
| node_ext | node_logger.node | Node.js原生扩展模块，提供node_logger日志能力扩展，通过node-gyp构建 | `<vdc代码路径>/linux-server/node_ext` | (Node.js日志) |
| node_tool | node_tool | 设备硬件序列号工具，通过CRC32(各网卡MAC)计算设备硬件特征码 | `<vdc代码路径>/linux-server/node_tool` | node_tool.log |
| node_weight_ctl | node_weight_ctl | 节点权重控制命令行工具，控制集群节点负载权重，支持服务降级(权重设为1)与恢复(重新加入集群) | `<vdc代码路径>/linux-server/node_weight_ctl` | node_weight_ctl.log |
| session_sync | session_sync | 会话同步守护进程，通过TCP/Multicast在集群节点间实时同步会话状态 | `<vdc代码路径>/linux-server/session_sync` | session_sync.log |
| tcsession_sync | tcsession_sync | TC(瘦终端)会话同步守护进程，同步TC终端会话状态到集群 | `<vdc代码路径>/linux-server/tcsession_sync` | tcsession_sync.log |
| sql_sync | app_sql_sync | 应用SQL数据同步守护进程，基于taskdm调度器同步业务数据库变更 | `<vdc代码路径>/linux-server/sql_sync` | app_sql_sync.log |
| share | (公共头文件/源文件) | 公共共享代码模块，提供afx/plat/MD5/LoopBuffer/cgi-lib/utf8converter/XML等跨模块通用头文件与源文件 | `<vdc代码路径>/linux-server/share` | (无独立日志) |
| rpc_proxy | rpc_proxy | RPC代理守护进程，提供基于Socket的RPC请求转发与多子进程处理 | `<vdc代码路径>/linux-server/rpc_proxy` | rpc_proxy.log |
| librpc_proxy | librpc_proxy.so | gRPC代理库，封装gRPC异步调用，提供proto生成、服务间通信SDK，支持异步回调与ClientContext管理 | `<vdc代码路径>/linux-server/librpc_proxy` | (库无独立日志) |
| vdagentd | vdagentd | VDI Agent守护进程，管理VM Agent连接、认证握手、策略下发、USB重定向、文件分发、插件/Agent升级、AC认证代理、WSUS/打印机/IOM/软件库配置下发、用户登录登出 | `<vdc代码路径>/linux-server/vdagentd` | vdagentd.log |
| vdagent-notifier | vdagent-notifier | VDI Agent通知服务，基于集群(clusterd)向集群内节点广播Agent相关通知消息 | `<vdc代码路径>/linux-server/vdagent-notifier` | vdagent-notifier.log |
| vdictrl | vdictrl | VDI控制守护进程，管理VDI会话、VM管理REST API、配置管理、VTP虚拟机操作、集群同步线程、邮件告警线程、gRPC VTP/TplMgrd接口 | `<vdc代码路径>/linux-server/vdictrl` | vdictrl.log |
| vdid | vdid, vdid-tool | VDI ID服务守护进程，提供全局唯一ID生成与分配(VM ID/会话ID)，基于gRPC/infra_cpp，支持集群环境与Unix Socket服务 | `<vdc代码路径>/linux-server/vdid` | vdid.log |
| vdiutil | vdiutil | VDI工具命令行程序，提供VDI系统运维辅助功能(加密、集群查询、资源操作) | `<vdc代码路径>/linux-server/vdiutil` | vdiutil.log |
| vmloginer | vmloginer | 虚拟机自动登录工具，通过Unix Domain Socket与vdagentd/vdictrl交互实现VM自动登录 | `<vdc代码路径>/linux-server/vmloginer` | vmloginer.log |
| vmp_watchdog | vmp_watchdog | VMP虚拟机平台看门狗，监控VMP/KVM心跳与状态，通过KVM cpuid指令上报VM心跳，异常时触发恢复 | `<vdc代码路径>/linux-server/vmp_watchdog` | vmp_watchdog.log |
| vls2.2 | scp_auth_agent (authorize_client) | VLS虚拟化授权客户端2.2，提供产品线授权管理，基于Alternate源码包构建 | `<vdc代码路径>/linux-server/vls2.2` | vls.log |
| libadmin | libadmin.so | 管理员账号管理库，提供管理员账号增删改查、管理员权限控制、账号策略配置、认证接口 | `<vdc代码路径>/linux-server/libadmin` | 无 |
| libappstore_client | libappstore_client.so (+ decrypt_pwd) | 应用商店客户端库，提供应用商店接口封装与解密口令工具 | `<vdc代码路径>/linux-server/libappstore_client` | [APPSTORE] |
| libattkdb | libattkdb.so | 防暴破数据库存储层库，提供登录防爆破锁定、攻击记录、邮件告警接口 | `<vdc代码路径>/linux-server/libattkdb` | 无 |
| libcache | libcache.so | 缓存库，提供 VM/VTP/AppStack 三类资源的 gRPC 缓存访问接口 | `<vdc代码路径>/linux-server/libcache` | 无 |
| libclusterd | libclusterd.so | 集群库，提供节点状态读取、集群同步、会话同步、配置同步等集群相关接口 | `<vdc代码路径>/linux-server/libclusterd` | 无 |
| libconf | libconf.so | 配置文件解析库，提供 INI 配置文件的加载、读取、写入等通用接口 | `<vdc代码路径>/linux-server/libconf` | 无 |
| libcrdb | libcrdb.so | 运行时配置数据库(CRDB)库，提供设备硬件ID、SSO配置、主机白名单、Web重写规则等运行时配置读写接口 | `<vdc代码路径>/linux-server/libcrdb` | [CRDB] |
| libcstring | libcstring.so | CString 字符串处理库，提供类 MFC CString 的字符串操作接口 | `<vdc代码路径>/linux-server/libcstring` | 无 |
| libctrl | libctrl.so | 管理控制库，提供管理员权限控制、用户/用户组管辖范围、管理组与角色管理、内容管理、硬件ID等接口 | `<vdc代码路径>/linux-server/libctrl` | 无 |
| libedu_course | libedu_course.so | 教育课程库，提供课程表解析、离线用户同步、TCRDB同步等教育场景接口 | `<vdc代码路径>/linux-server/libedu_course` | 无 |
| libgplatxml | libgplatxml.so | XML 解析库(gplat 版)，提供 XML 文档读写、UTF8 转换等接口 | `<vdc代码路径>/linux-server/libgplatxml` | 无 |
| libi18n | libi18n.so | 国际化库，提供语言类型读取、中英文国际化处理接口 | `<vdc代码路径>/linux-server/libi18n` | 无 |
| libiom_client | libiom_client.so | IOM(资源管理)客户端 SDK 库，提供 IOM 资源/用户的 gRPC 监控接口 | `<vdc代码路径>/linux-server/libiom_client` | 无 |
| libip_compatible | libip_compatible.so | IP 兼容库，提供 IPv4/IPv6 兼容接口与安全字符串接口 | `<vdc代码路径>/linux-server/libip_compatible` | 无 |
| liblinuxbase | liblinuxbase.so | Linux 基础库，提供文件锁、单例进程、线程、定时器、SSL通知、Socket、任务队列等 Linux 平台基础封装 | `<vdc代码路径>/linux-server/liblinuxbase` | 无 |
| liblog | liblog.so | 日志库(新版)，提供基于 sflog 的多 receiver 日志框架，支持自定义日志级别与输出方式 | `<vdc代码路径>/linux-server/liblog` | 提供 log 接口 |
| liblogcc | liblogcc.so | 日志客户端库(LogClient)，提供 WRITELOG 宏、日志级别、管理员审计动作、journald 配置等日志接口 | `<vdc代码路径>/linux-server/liblogcc` | 提供 log 接口 |
| libpacket | libpacket.so | 网络抓包库，提供网络适配器信息获取、数据包发送、DLAN IP/ARP 过滤等接口 | `<vdc代码路径>/linux-server/libpacket` | 无 |
| libpolicy | libpolicy.so | 策略库，提供用户策略、虚拟机策略、条件策略、安全组策略、临时授权、策略安全日志等策略匹配接口 | `<vdc代码路径>/linux-server/libpolicy` | 无 |
| librdb | librdb.so | 运行时数据库(RDB)库，提供基于共享内存的运行时数据库读写、用户/用户组/资源/安全策略管理、负载均衡、Redis/SQLite 接口 | `<vdc代码路径>/linux-server/librdb` | 无 |
| librtwf | librtwf.so | 远程应用/桌面文件传输库(RTWF)，提供资源字符串、共享内存、远程应用服务器配置等接口 | `<vdc代码路径>/linux-server/librtwf` | 无 |
| librwini | librwini.so | INI 文件读写库，提供 INI 文件解析、读写、PHP hash 等接口 | `<vdc代码路径>/linux-server/librwini` | 无 |
| libsession_client | libsession_client.so | 会话管理客户端 SDK 库，提供会话创建、用户/管理员登录、会话查询等接口(基于模板代码生成) | `<vdc代码路径>/linux-server/libsession_client` | 无 |
| libshellproxy_gcs | libshellproxy_gcs.so | GCS 审计代理库，提供 GCS 平台审计日志(操作对象/类型/结果)接口 | `<vdc代码路径>/linux-server/libshellproxy_gcs` | 无 |
| libsinfor_xml | libsinfor_xml.so | XML 解析库(sinfor 版)，提供 XML 文档读写、字符串描述、CString 等接口 | `<vdc代码路径>/linux-server/libsinfor_xml` | 无 |
| libsodium | (第三方头文件库) | libsodium 加密库头文件，提供 AEAD/HMAC/SHA 等现代密码学接口(实际链接系统库 -lsodium) | `<vdc代码路径>/linux-server/libsodium` | 无 |
| libsslbasefunc | libsslbasefunc.so | SSL 基础功能库，提供守护进程化、文件锁、运行环境、字符串辅助、单例进程、线程唯一锁、过滤器列表等基础功能 | `<vdc代码路径>/linux-server/libsslbasefunc` | 无 |
| libsslcgi | libsslcgi.so (+ libsslcgi.cgi) | SSL CGI 库，提供 CGI 通用功能、硬件特征码、安全检查、SSO、终端信息库、集群后处理、网络配置等接口 | `<vdc代码路径>/linux-server/libsslcgi` | 无 |
| libsslsecurity | libsslsecurity.so | SSL 安全加密库，提供加解密初始化、easy_encrypt、safekey 等密码学接口 | `<vdc代码路径>/linux-server/libsslsecurity` | 无 |
| libtcrdb | libtcrdb.so | TC 运行时数据库(TCRDB)库，提供 TC 资源、共享内存、表管理、hash 索引重建等接口 | `<vdc代码路径>/linux-server/libtcrdb` | 无 |
| libtinycgi | libtinycgi.so | 轻量 CGI 库，提供 WebUI 登录判断、session 登录判断等接口 | `<vdc代码路径>/linux-server/libtinycgi` | 无 |
| libtogplat | libtogplat.so | 平台配置库，提供多子网配置读取、MD5 校验等平台网络配置接口 | `<vdc代码路径>/linux-server/libtogplat` | 无 |
| libtool | libcjson.so + libjsoncpp.so | 工具库集合，包含 cJSON(C JSON 解析)和 jsoncpp(C++ JSON 解析)两个第三方 JSON 库 | `<vdc代码路径>/linux-server/libtool` | 无 |
| libuser | libuser.so | 用户库，提供用户登录/登出、用户资源管理、会话辅助、用户日志等接口 | `<vdc代码路径>/linux-server/libuser` | [LIB_USER] |
| libvdb | libvdb.so | VDI 数据库(VDB)库，提供 VDI 虚拟机/个人磁盘/VTP 等 SCDB 数据库接口与 VDI 会话封装 | `<vdc代码路径>/linux-server/libvdb` | 无 |
| libvdi | libvdi.so | VDI 核心库，提供认证(LDAP/Radius/EAP/CHAP/MSCHAP2/TOTP)、加密(DES/RC4/SHA1/MD4)、在线用户、安全检查、许可证、Redis、同步服务等核心接口 | `<vdc代码路径>/linux-server/libvdi` | 无 |
| libwebfs | libwebfs.so | Web 文件系统库，提供 CIFS/FTP/WebDAV 等网络文件系统的挂载、共享内存管理、配置等接口 | `<vdc代码路径>/linux-server/libwebfs` | 无 |
| libxsql | libxsqlclient.so | SQL 客户端库，提供基于 ODBC 的数据库连接池、读写分离、集群主节点切换、C/C++ 数据库操作接口 | `<vdc代码路径>/linux-server/libxsql` | 无 |
| diagd | diagd | 诊断守护进程，通过 Unix socket 收集 VM/TC/VMP 诊断数据，多 send 线程异步转发到 OpenTSDB | `<vdc代码路径>/linux-server/diagd` | diagd.log |
| tcmgrd | tcmgrd | TC 管理守护进程(thin client manager daemon)，维护 TC 接入会话、多平台配置、组播、定时查询、统计上报 | `<vdc代码路径>/linux-server/tcmgrd` | tcmgrd.log |
| tcmgrutil | tcmgrutil | TC 管理工具，读取 tcmgrd 共享内存/数据库信息，输出 TC 状态、设置参数 | `<vdc代码路径>/linux-server/tcmgrutil` | tcmgrutil.log |
| tsmanager | tsmanager | 终端会话管理器(terminal session manager)，管理 VM 服务器、数据中心、远程应用、用户接入，gRPC 通信 | `<vdc代码路径>/linux-server/tsmanager` | tsmanager.log |
| dcagent | dcagent | 数据中心代理(data center agent)守护进程，连接控制层与数据中心，处理策略下发、会话同步、审计日志读取 | `<vdc代码路径>/linux-server/dcagent` | dcagent.log |
| gcs | gcs_crypto, gcs_webui.cgi | 网关控制系统(gateway control system)，含 DES 加密模块和 CGI Web 管理界面 | `<vdc代码路径>/linux-server/gcs` | gcs.log / segmentFault.log |
| infra_cpp | (无安装产物，仅测试) | C++ 基础设施框架，提炼可复用 cpp 组件(通信、流程、层、存储、传输)，形成应用开发框架 | `<vdc代码路径>/linux-server/infra_cpp` | infra_cpp.log |
| license_plugin | xcentral_plugin.so, scp_plugin.so, license_plugin_test | 授权插件，提供 XCentran 平台与 SCP 平台的授权校验/资源查询接口 | `<vdc代码路径>/linux-server/license_plugin` | license_plugin.log |
| alarmmail | libalarmmail.so, alarmmail, alarmmailsnd | 告警邮件组件：库 + 发送守护进程 alarmmailsnd + 客户端 alarmmail | `<vdc代码路径>/linux-server/alarmmail` | alarmmail.log |
| applocker_update | applocker_update | 应用控制规则更新工具，向 TC 下发/清理 URL 与应用黑白名单 | `<vdc代码路径>/linux-server/applocker_update` | applocker_update.log |
| applocker_util | applocker_util | 应用控制工具，查询/管理 VDI 中的应用锁策略 | `<vdc代码路径>/linux-server/applocker_util` | applocker_util.log |
| arpnotify | arpnotify | ARP 通知工具，监控网卡 IP/MAC 变化并向集群同步 ARP 信息 | `<vdc代码路径>/linux-server/arpnotify` | arpnotify.log |
| bugreport | BugReport.h（仅头文件库） | 崩溃/异常捕获与上报公共库(被各模块 include) | `<vdc代码路径>/linux-server/bugreport` | bugreport.log |
| buildconf | buildconf | 构建配置生成工具，从 sysconf.db 生成 httpd.conf/ssl.conf 等服务配置 | `<vdc代码路径>/linux-server/buildconf` | buildconf.log |
| check_disable_user | check_disable_user | 检查禁用用户工具，扫描 rdb 将被策略禁用的用户踢出/标记 | `<vdc代码路径>/linux-server/check_disable_user` | check_disable_user.log |
| convert_data | convert_data | 数据迁移转换工具，将旧版数据转换为各服务所需格式(含全网 IP 资源生成) | `<vdc代码路径>/linux-server/convert_data` | convert_data.log |
| crt2dat | crt2dat | 证书转换工具，从证书文件提取公钥并加密输出为 crt2.dat | `<vdc代码路径>/linux-server/crt2dat` | crt2dat.log |
| edu_coursed | edu_coursed | 教育版课程守护进程，管理课程表资源切换(多线程消息队列) | `<vdc代码路径>/linux-server/edu_coursed` | edu_coursed.log |
| edu_wakeup | edu_wakeup | 教育版唤醒工具，定时唤醒 edu_coursed 进行课程切换 | `<vdc代码路径>/linux-server/edu_wakeup` | edu_wakeup.log |
| ftpautobackup | ftpautobackup | FTP 自动备份工具，Base64 编码后通过 FTP 上传备份数据 | `<vdc代码路径>/linux-server/ftpautobackup` | ftpautobackup.log |
| getcertoid | getcertoid | 证书 OID 提取工具，从证书文件按规则解析并输出指定 OID 值 | `<vdc代码路径>/linux-server/getcertoid` | getcertoid.log |
| getclusinfo | getClusterdInfo | 集群信息查询工具，读取 clusterd 配置输出 WAN 网段/集群信息 | `<vdc代码路径>/linux-server/getclusinfo` | getclusinfo.log |
| getsecpolicydcdata | getsecpolicydcdata | 安全策略数据中心数据获取工具，从数据中心拉取安全策略数据 | `<vdc代码路径>/linux-server/getsecpolicydcdata` | getsecpolicydcdata.log |
| import | importldap | LDAP 用户导入工具，从 LDAP 服务器导入用户、组、OU 到本地数据库 | `<vdc代码路径>/linux-server/import` | importldap.log |
| logtool | logtool | 日志写入命令行工具，按级别/模块向系统日志写入消息 | `<vdc代码路径>/linux-server/logtool` | logtool.log |
| lzo_compress | lzo_compress | LZO 压缩工具，使用 LZO 算法压缩/解压数据 | `<vdc代码路径>/linux-server/lzo_compress` | lzo_compress.log |
| makecert | makecert | 批量证书生成工具，生成自签名或 CA 签发的证书 | `<vdc代码路径>/linux-server/makecert` | makecert.log |
| menuconfigd | menuconfigd | 图形化配置菜单守护进程，启动控制台配置菜单 | `<vdc代码路径>/linux-server/menuconfigd` | menuconfigd.log |
| MLineDetect | MLineDetect | 多线路检测守护进程，检测 IP 变更并通知(集群线路探测) | `<vdc代码路径>/linux-server/MLineDetect` | mlinedetect_cluster.log |
| ProcessMonitor | ProcessMonitor | 进程监控守护进程，对注册活跃性检测的进程监控并重启僵死进程 | `<vdc代码路径>/linux-server/ProcessMonitor` | processmonitor.log |
| qdbconf | qdbconf | QDBM 配置工具，操作 qdbm 数据库(CommonDB 接口)的命令行 | `<vdc代码路径>/linux-server/qdbconf` | qdbconf.log |
| rwini | rwini | INI 文件读写工具，支持并发文件锁的 INI 配置读写 | `<vdc代码路径>/linux-server/rwini` | rwini.log |
| scancpu | scancpu | CPU 监控工具(vmstat 改造)，采集 CPU/内存/进程状态 | `<vdc代码路径>/linux-server/scancpu` | scancpu.log |
| sqlite3_copy | sqlite3_copy_to_disk, sqlite3_copy_to_mem | SQLite 数据拷贝工具，在磁盘数据库与内存数据库间复制数据 | `<vdc代码路径>/linux-server/sqlite3_copy` | sqlite3_copy.log |
| testmailsnd | testmailsnd | 测试邮件发送工具，支持 SMTP/SSL/STARTTLS 发送测试邮件 | `<vdc代码路径>/linux-server/testmailsnd` | testmailsnd.log |
| tpl_conv | tpl_conv | 模板转换工具，转换模板文件并处理本地化(locale) | `<vdc代码路径>/linux-server/tpl_conv` | tpl.log |
| tsutil | libtsutil.so, tsutil | 终端会话工具库与命令行，查询/操作 tsmanager 会话信息 | `<vdc代码路径>/linux-server/tsutil` | tsutil.log |
| updateme | updateme, liblogin_manager.so | 升级/登录管理工具：updateme 主程序 + 登录管理动态库 | `<vdc代码路径>/linux-server/updateme` | updateme.log |
| updpwdcheck | updpwdcheck | 控制台用户口令校验工具，校验控制台密码是否匹配 | `<vdc代码路径>/linux-server/updpwdcheck` | updpwdcheck.log |
| wakeonlan | wakeonlan | 网络唤醒工具，发送 Magic Packet 唤醒远程主机 | `<vdc代码路径>/linux-server/wakeonlan` | wakeonlan.log |
| tool (目录) | 多个工具(见说明) | 综合工具集目录，含 27 个子工具，覆盖加密、IPC 清理、日志转换、授权、设备查询等 | `<vdc代码路径>/linux-server/tool` | 各子工具独立日志 |
| vdc-agent-benchmark | vdc-agent-benchmark | VDC Agent压力测试工具，模拟多Agent连接VDC进行接入/重连/心跳压测 | `<vdc代码路径>/test-tools/vdc-agent-benchmark` | vdc-agent-benchmark.log |
| vdc-client-benchmark | vdc-client-benchmark | VDC客户端压力测试工具，支持login(本地用户密码认证并发登录)与client_box(盒子长连接)两种压测模式 | `<vdc代码路径>/test-tools/vdc-client-benchmark` | vdc-client-benchmark.log |
| vdc-dfw-autotest | mock_data.sql | VDC分布式防火墙历史配置构造工具，用于自动化升级场景下批量导入ACL/IP组/网络服务/策略等历史配置数据 | `<vdc代码路径>/test-tools/vdc-dfw-autotest` | 无 |
| vdc-git-hooks | 无编译产物(安装到git全局hooks) | 代码语法检测工具，通过git pre-commit钩子拦截提交，检查PHP/Shell/YAML/JSON文件语法错误 | `<vdc代码路径>/test-tools/vdc-git-hooks` | 无 |
| Package | 系统部署包(目录结构形式) | VDC设备系统打包目录，按Linux标准目录结构(app/etc/home/root/sf/usr)组织VDC运行所需的二进制、配置、脚本、systemd单元、日志目录及符号链接 | `<vdc代码路径>/Package` | ./upgrade/upgrade.log |
| Upgrade | 升级脚本包(application.tar.gz/system.tar.gz/thirdparty.tar.gz等及install.sh/apppre/appsh1/cfgpre/cfgsh驱动脚本) | VDC设备升级流程目录，包含升级前检查、解包、内核/系统/三方/应用安装、配置转换、恢复出厂兼容提示等升级全流程脚本 | `<vdc代码路径>/Upgrade` | ./upgrade/upgrade.log、/var/upd_sh_err.log、/var/upg_progress.log |

**tool/ 目录主要子工具概括**（27 项）：
- admin_util（管理工具）、aksak_util（AccessKey/SecretKey 生成）、boa_tool（Boa webserver 辅助）
- clear_message_queue / clear_semaphore / clear_shared_memory（清理 System V IPC 残留）
- convert_auditlog_to_sql / convert_log（审计日志、通用日志转 SQL 入库，部署到 sf/libexec/syslog/）
- cryptutil（加密工具，部署到 sf/libexec/userd/）、device（设备硬件信息采集，含 c3000_hw_info 子目录）
- encrypt_str（字符串加密）、get_device_gwid（获取设备网关 ID）
- icoutil（Go 编写的 ICO 图标处理工具）、importrule（规则导入工具）
- legacy_license_tool / license_util（旧版/新版授权工具，license_util 部署到 sf/libexec/license_ng/）
- online_grpindex_update（在线用户组索引更新）、output_x86_debug_psw（x86 调试密码输出工具）
- posix-ipcs（POSIX IPC 状态查看，部署到 sf/sbin/）、systemcallnoblock（非阻塞系统调用封装工具）
- test_concurrent_tool（并发测试工具，输出 vdc_bench）、twf_msg_util（TWF 消息工具）
- vdcloggen（VDC 日志生成工具，部署到 sf/libexec/syslog/）、vipsconf（VIPs 配置工具）、writelogtool（写日志工具）

---

## 二、功能列表

### 1. vdc-services 各服务功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 | 
|--------|----------|--------|----------|
| 工作站授权认证 | agentd | 工作站通过UUID和密钥调用GetAuthorizedToken获取授权Token，建立与服务端的安全通信通道 | 无 |
| 工作站注册上报 | agentd | 工作站调用RegisterWorkstation向服务端注册，上报IP、MAC、rcserver版本、计算机名、是否支持远程唤醒等信息 | 无 |
| 服务端请求通道 | agentd | 建立gRPC双向流通道ServerRequestStream，支持服务端主动向工作站下发请求 | 无 |
| 性能数据上报 | agentd | 工作站定时通过ReportPerformanceData上报CPU、内存、显存、磁盘使用率等性能指标 | 无 |
| 工作站事件通知 | agentd | 工作站通过NotifyEvent上报连接、断连、登出、信息更新等事件 | 无 |
| 远程唤醒 | agentd | 通过WOL协议远程唤醒处于关机状态的工作站 | 无 |
| 远程电源管理 | agentd | 服务端下发指令，工作站执行开机、关机、重启等电源操作 | 无 |
| 远程Agent升级 | agentd | 服务端下发最新rcserver版本和下载地址，工作站执行升级 | 无 |
| 远程密码重置 | agentd | 服务端下发用户名和新密码，工作站执行密码重置 | 无 |
| 获取空闲工作站列表 | agentd | 查询当前未分配的工作站列表，供资源分配使用 | 无 |
| 工作站信息查询 | agentd | 查询工作站详情、状态、网格数据、导出信息等 | 无 |
| 工作站信息设置 | agentd | 编辑工作站名称、区域、关联用户、策略组、描述等配置 | 无 |
| 资源关联管理 | agentd | 设置资源与工作站的关联关系，支持池模式资源配置 | 无 |
| 工作站删除 | agentd | 删除工作站，解除资源关联 | 无 |
| 工作站用户注销 | agentd | 注销指定工作站上的在线用户 | 无 |
| 运行性能告警配置 | agentd | 配置CPU、内存、显存、磁盘使用率的告警阈值 | 无 |
| 工作站日志获取 | agentd | 远程获取工作站Agent运行日志 | 无 |
| 获取工作站连接信息 | agentd | 获取虚拟桌面接入信息(Spice IP、端口、密钥等) | 无 |
| 远程协助信息获取 | agentd | 获取远程协助配置文件 | 无 |
| 策略下发 | agentd | 接收服务端下发的策略信息并执行 | 无 |
| 服务健康检查 | applicationd | 提供Hello心跳接口，用于服务存活检测 | 无 |
| 软件库创建 | appstackmgrd | 基于HCI磁盘能力创建软件库，制作可供分发的软件镜像 | cloudmgrd |
| 软件库分发 | appstackmgrd | 将软件库分发给多个虚拟机，实现软件分发功能 | cloudmgrd |
| 软件库跨集群复制 | appstackmgrd | 支持软件库在不同集群间复制迁移 | cloudmgrd |
| 软件库更新 | appstackmgrd | 更新软件库内容并同步到已分发的虚拟机 | cloudmgrd |
| 软件库删除 | appstackmgrd | 删除软件库及其相关版本信息 | cloudmgrd |
| 软件库版本管理 | appstackmgrd | 管理软件库的多版本，支持版本回滚 | cloudmgrd |
| 录制虚拟机管理 | appstackmgrd | 管理用于软件库制作的录制虚拟机 | cloudmgrd |
| 集群统计信息获取 | cloudmgrd | 获取HCI平台集群统计信息(主机数、虚拟机数、存储使用等) | HCI/VTP |
| 集群超配配置获取/设置 | cloudmgrd | 获取和设置集群CPU和内存超配参数 | HCI/VTP |
| 集群交换机获取 | cloudmgrd | 获取集群网络交换机信息 | HCI/VTP |
| 集群存储获取 | cloudmgrd | 获取集群存储详情、精简存储、存储策略 | HCI/VTP |
| 集群主机列表获取 | cloudmgrd | 获取集群主机列表和详细信息 | HCI/VTP |
| 集群网络配置获取 | cloudmgrd | 获取集群网络配置信息 | HCI/VTP |
| 虚拟机分组管理 | cloudmgrd | 获取/添加虚拟机分组 | HCI/VTP |
| 高级设置管理 | cloudmgrd | 获取/设置VTP高级配置 | HCI/VTP |
| 单台虚拟机操作 | cloudmgrd | 单台虚拟机的启动、停止、重启、删除、挂起、恢复、克隆 | HCI/VTP |
| 批量虚拟机操作 | cloudmgrd | 批量执行虚拟机的启动、停止、重启、删除、挂起、恢复、转为完整克隆 | HCI/VTP |
| 虚拟机配置管理 | cloudmgrd | 查询和更新虚拟机配置(CPU、内存、磁盘等) | HCI/VTP |
| 虚拟机转完整克隆 | cloudmgrd | 将链式虚拟机转换为完整克隆虚拟机 | HCI/VTP |
| 重置系统盘 | cloudmgrd | 还原系统盘到基镜像状态 | HCI/VTP |
| 获取Spice信息 | cloudmgrd | 获取虚拟机的Spice协议接入信息(IP、端口、密钥) | HCI/VTP |
| 导入虚拟机 | cloudmgrd | 批量导入虚拟机到平台 | HCI/VTP |
| 更新虚拟机HA亲和性 | cloudmgrd | 更新虚拟机HA亲和性配置 | HCI/VTP |
| 网络配置获取/更新 | cloudmgrd | 获取单台/多台虚拟机网络配置，添加虚拟机网卡 | HCI/VTP |
| 磁盘配置获取/添加/更新/删除 | cloudmgrd | 虚拟机磁盘CRUD操作 | HCI/VTP |
| 挂载/游离磁盘管理 | cloudmgrd | 将游离磁盘纳入管理(挂载到虚拟机)，批量添加隐藏盘 | HCI/VTP |
| 创建虚拟机快照 | cloudmgrd | 创建单台/批量虚拟机快照 | HCI/VTP |
| 获取快照列表 | cloudmgrd | 获取虚拟机快照列表 | HCI/VTP |
| 还原虚拟机快照 | cloudmgrd | 还原虚拟机到指定快照状态 | HCI/VTP |
| 删除虚拟机快照 | cloudmgrd | 删除虚拟机快照 | HCI/VTP |
| 快照策略管理 | cloudmgrd | 添加/获取虚拟机快照策略 | HCI/VTP |
| VTP连接检查 | cloudmgrd | 检查与VTP的连接 | HCI/VTP |
| VTP信息获取/设置 | cloudmgrd | 获取VTP基本信息、特性管理 | HCI/VTP |
| SCP信息获取/设置 | cloudmgrd | 获取/设置SCP信息 | HCI/VTP |
| 报表中心IP下发/删除 | cloudmgrd | 下发/删除报表中心IP端口配置 | HCI/VTP |
| IOM配置获取/下发 | cloudmgrd | 获取/下发IOM配置信息 | HCI/VTP |
| 任务进度查询/取消 | cloudmgrd | 查询异步任务执行进度，取消正在执行的任务 | HCI/VTP |
| SQLite转OpenGauss | dbctl | 将SQLite数据迁移到OpenGauss数据库 | 无 |
| 表名/字段类型转换 | dbctl | 迁移时进行表名映射、字段类型转换(CHAR→TEXT, INT→BIGINT, BOOL→BOOLEAN, DATETIME→TIMESTAMPTZ等) | 无 |
| 字段名转换 | dbctl | 处理保留关键字字段名转换(user→user_name, desc→description等) | 无 |
| 自增主键处理 | dbctl | 为表添加自增主键，重置序列号 | 无 |
| 视图迁移 | dbctl | 支持数据库视图的迁移 | 无 |
| 桌面接入 | desktopd | 用户接入虚拟桌面，返回桌面连接信息 | userd, vmmgrd |
| 释放认证服务器 | desktopd | 释放认证服务器连接 | 无 |
| 关联关系管理 | desktopd | 用户、会话、桌面关联关系CRUD | userd |
| 桌面通知 | desktopd | 接收并处理桌面相关的事件通知 | 无 |
| 个人盘创建 | desktopd | 创建个人盘，支持自动创建触发 | cloudmgrd |
| 个人盘CRUD | desktopd | 个人盘更新/删除/查询/列表/计数 | cloudmgrd |
| 连通域列表查询 | dfwmgrd | 查询生效域列表 | cloudmgrd |
| DFW策略管理 | dfwmgrd | 创建/更新/优先级调整/列表查询/批量删除/复制DFW策略 | cloudmgrd |
| DFW规则管理 | dfwmgrd | 创建/更新/优先级调整/批量删除/查询DFW规则 | cloudmgrd |
| 自定义服务管理 | dfwmgrd | DFW自定义服务CRUD与批量操作 | cloudmgrd |
| IP组管理 | dfwmgrd | DFW IP组CRUD与批量操作 | cloudmgrd |
| 全量策略/规则查询 | dfwmgrd | 查询生效域下所有策略、策略下所有规则 | cloudmgrd |
| 生效域管理 | dfwmgrd | 重置生效域、日志设置、VTP映射查询、虚拟机信息查询 | cloudmgrd |
| 连通域管理 | dfwmgrd | 连通域列表、资源池列表、连通域添加资源池 | cloudmgrd |
| 告警数据获取 | iomproxyd | 从IOM获取指定时间范围内的告警数据 | IOM |
| 监控数据获取 | iomproxyd | 从IOM获取监控数据(用户数、会话数、流量等) | IOM |
| 用户登录信息管理 | iomproxyd | 查询/设置/创建用户登录详情信息 | IOM |
| 用户认证信息更新 | iomproxyd | 更新用户认证过程信息(认证时间、登录结果等) | IOM |
| 资源列表下发更新 | iomproxyd | 更新资源列表下发信息、资源接入次数 | IOM |
| 会话注销 | iomproxyd | 注销单个/全部用户会话 | IOM |
| 用户资源信息管理 | iomproxyd | 查询/创建用户资源详情信息 | IOM |
| Spice下发/接入/退出记录 | iomproxyd | 记录VDC向客户端下发Spice、用户接入/退出资源的结果 | IOM |
| VTP操作下发 | iomproxyd | 下发虚拟化平台关联/解关联操作 | IOM |
| IOM连通性检查 | iomproxyd | 检查与指定IOM服务器的连通性 | IOM |
| IOM配置管理 | iomproxyd | 获取/设置IOM配置(IP、端口、开关) | IOM |
| 定时任务 | iomproxyd | IOM告警检查、服务状态检查、过期数据清理、配置分发、拓扑关系、用户状态更新 | IOM |
| 授权占用 | license_ng | 用户接入时申请占用授权，返回授权Token和授权类型 | 无 |
| 授权释放 | license_ng | 用户断开时释放授权 | 无 |
| 授权保活 | license_ng | 定期保活授权防止超时释放 | 无 |
| 授权详情查询 | license_ng | 查询Token的授权详情信息 | 无 |
| 总授权数查询 | license_ng | 获取服务总授权数(按授权类型统计) | 无 |
| 占用授权数查询 | license_ng | 获取当前已占用的授权数(按授权类型统计) | 无 |
| 授权激活 | license_ng | 设备授权激活，支持在线/离线模式，支持SCP/云图授权源 | 无 |
| 授权清除 | license_ng | 清除设备授权 | 无 |
| 节点授权状态查询 | license_ng | 获取各节点的授权情况 | 无 |
| 零信任策略检查同步 | policymgrd | 接收Atrust零信任策略检测结果同步 | 无 |
| 虚拟机条件策略同步 | policymgrd | 同步虚拟机关联的条件策略信息 | 无 |
| 外部策略匹配结果查询 | policymgrd | 批量查询外部策略匹配结果 | 无 |
| 策略关系/结果查询 | policymgrd | 查询外部策略与VDI会话关系、查询外部策略检测结果 | 无 |
| 产品信息获取 | spbetter | 获取VDI产品信息(设备ID、版本、网关ID等) | 无 |
| 升级检测与执行 | spbetter | 自动请求/自动升级检查、外部升级/回滚、升级前后/回滚前后检测、重启、上报检查 | 无 |
| 任务创建 | taskd | 创建异步任务，返回任务ID | 无 |
| 任务启动/更新/取消 | taskd | 启动、更新、取消任务执行 | 无 |
| 任务保活 | taskd | 任务心跳保活防止超时 | 无 |
| 任务查询 | taskd | 任务列表/基础信息/详情查询 | 无 |
| 任务删除 | taskd | 删除已完成的任务记录 | 无 |
| 模板创建/导入/扫描 | tplmgrd | 创建虚拟机模板(基于普通虚拟机转换)、导入外部模板、扫描可导入的模板 | cloudmgrd |
| 模板更新/重建/删除 | tplmgrd | 更新模板配置、重建丢失的模板、删除模板 | cloudmgrd |
| 模板列表/详情查询 | tplmgrd | 查询模板列表、精简模板列表、模板详情 | cloudmgrd |
| 模板电源管理 | tplmgrd | 模板虚拟机重置/关机/开机/挂起 | cloudmgrd |
| 模板版本管理 | tplmgrd | 创建/预检查/更新/查询/列表/删除/扫描/切换模板版本 | cloudmgrd |
| 模板分组管理 | tplmgrd | 模板分组CRUD与列表查询 | 无 |
| 模板任务进度查询 | tplmgrd | 查询模板操作任务进度、取消模板任务 | taskd |
| 会话预创建 | userd | 预创建会话ID | 无 |
| 用户登录/认证 | userd | 用户登录建立会话、用户仅完成认证 | license_ng |
| 用户注销 | userd | 用户主动或被动注销会话、取消认证、全部注销 | 无 |
| 会话保活 | userd | 会话心跳保活防止超时 | 无 |
| 会话信息管理 | userd | 会话附加信息更新与查询、会话时间更新 | 无 |
| 缓存刷新 | userd | 立即刷新用户会话缓存 | 无 |
| 用户在线状态查询 | userd | 批量查询用户在线状态 | 无 |
| 用户信息查询 | userd | 查询用户详细信息(支持内部/外部用户过滤) | 无 |
| 用户授权调整 | userd | 调整用户的授权类型 | license_ng |
| 虚拟机查询 | vmmgrd | 查询虚拟机列表、详情、精简信息 | cloudmgrd |
| 虚拟机编辑/批量编辑/删除 | vmmgrd | 编辑/批量编辑/同步删除/异步删除虚拟机 | cloudmgrd |
| 虚拟机数据同步 | vmmgrd | 同步虚拟机数据到本地缓存 | cloudmgrd |
| 虚拟机电源操作 | vmmgrd | 开/关/硬关/重启/重置/挂起/恢复(支持同步与异步) | cloudmgrd |
| 重置系统盘 | vmmgrd | 同步/异步重置系统盘到基镜像状态 | cloudmgrd |
| 内存快照更新 | vmmgrd | 更新虚拟机内存快照 | cloudmgrd |
| 连接信息查询 | vmmgrd | 查询虚拟机连接信息 | cloudmgrd |
| 模板版本/高级配置更新 | vmmgrd | 更新虚拟机模板版本、同步/异步更新高级配置 | cloudmgrd |
| 关联用户/重命名/CPUID | vmmgrd | 更新关联用户、重命名、批量生成CPUID | 无 |
| 隐藏盘批量添加 | vmmgrd | 异步批量添加隐藏盘 | cloudmgrd |
| 磁盘CRUD | vmmgrd | 创建/编辑/删除/查询/扩容/挂载/刷新/派生/克隆/合并/替换/强制卸载磁盘 | cloudmgrd |
| 扩容审批 | vmmgrd | 审批虚拟机扩容申请 | 无 |
| timeplan更新 | vmmgrd | 更新timeplan Redis数据库 | 无 |
| 服务健康检查 | xclientd | 提供Hello心跳接口，用于服务存活检测 | 无 |
| 微服务框架 | zion | 提供微服务开发基础框架(配置管理、日志、gRPC+grpc-gateway、信号处理、模块管理、插件管理、cron、validate、错误处理、panic处理、i18n) | 无 |

### 2. cluster 集群功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 节点注册 | cluster-agent, cluster-server | Agent携带节点名/IP/密钥/设备配置/版本/标签向主控发起Registe；主控校验后分配Token并返回主控真实IP | cluster-pkg-client, cluster-pkg-node |
| 节点反注册 | cluster-agent, cluster-server | Agent退出或重新注册前主动调用Deregiste通知主控 | cluster-internal-server |
| 节点心跳上报 | cluster-agent, cluster-server | Agent每10秒向主控发送Heartbeat；主控更新最后心跳时间 | cluster-internal-agent |
| 节点状态机监控 | cluster-server | 主控按周期(5秒)对每个节点执行状态迁移：Connecting→NotReady→Ready→Disconnected | cluster-internal-server, cluster-pkg-node |
| 节点健康上报 | cluster-agent, cluster-server | Agent定时(30秒)采集设备状态与各服务运行状态并上报主控 | cluster-internal-agent, cluster-pkg-unit |
| 设备状态采集 | cluster-agent | Agent按设备采集频率(15秒)采集CPU、内存、磁盘等设备资源状态 | cluster-internal-agent |
| 服务状态采集 | cluster-agent | Agent通过ServiceGatherer定时采集每个被调度服务的运行状态 | cluster-pkg-unit |
| 服务调度 | cluster-server | 主控Scheduler按各服务ScheduleFrequency定时执行自定义调度逻辑，仅Director角色节点发起 | cluster-internal-server, cluster-pkg-unit |
| 服务调度动作分发 | cluster-server | 调度产生的动作通过节点管理器Dispatch分发到对应节点的Agent执行 | cluster-internal-server, cluster-internal-agent |
| 服务启停控制 | cluster-cli, cluster-server, cluster-agent | CLI下发start/stop/restart/reload指令经主控转发到各节点Agent，Agent通过systemd dbus操作对应unit | cluster-cli, cluster-internal-server |
| 服务启用/禁用调度 | cluster-cli, cluster-server | CLI下发enable/disable/enableall/disableall指令，主控调度器启用或禁用对应服务的调度 | cluster-cli |
| 服务列表/详情查询 | cluster-cli, cluster-server | CLI查询集群所有服务及调度状态、指定服务的配置与运行时状态 | cluster-cli |
| 集群状态展示 | cluster-cli, cluster-server | CLI查询并展示集群调度状态 | cluster-cli |
| 节点列表/详情查询 | cluster-cli, cluster-server | CLI查询所有节点名称/IP/角色/状态/心跳健康时间/CPU内存/维护模式/标签等 | cluster-cli |
| 节点移除 | cluster-cli, cluster-server | CLI从集群移除指定节点 | cluster-cli |
| 命令同步执行 | cluster-cli, cluster-server, cluster-agent | CLI下发单条命令同步执行，主控分发到指定节点Agent，Agent在指定队列执行并返回stdout/stderr/code | cluster-cli, cluster-pkg-util |
| 命令异步执行 | cluster-cli, cluster-server, cluster-agent | CLI下发多条命令异步执行，支持超时、快速失败、命名队列、阻塞等待；返回TaskID | cluster-cli, cluster-pkg-util |
| 命令执行状态查询 | cluster-cli, cluster-server, cluster-agent | CLI查询各节点各队列的任务执行状态(支持按节点/队列过滤、计数、json输出) | cluster-cli |
| 集群文件同步(rsync) | cluster-cli, cluster-server, cluster-agent | CLI通过主控下发rsync命令实现节点间文件/目录同步(支持include/exclude/delete选项) | cluster-cli, cluster-pkg-fsync |
| 文件整体同步-发送端 | cluster-fullsync | Sender定时(3分钟)向所有目标节点发起差异计算，存在差异则触发接收端同步 | cluster-internal-fullsync, cluster-pkg-fsync |
| 文件整体同步-接收端 | cluster-fullsync | Receiver接收发送端指令，从指定IP通过rsync同步文件到本地，同步完成后执行配置的后续操作命令 | cluster-internal-fullsync, cluster-pkg-fsync |
| 文件差异计算 | cluster-fullsync | 接收端通过rsync dry-run模式计算与发送端的差异文件列表，不实际同步 | cluster-internal-fullsync, cluster-pkg-fsync |
| 整体同步检查/pause/resume/status | cluster-cli | 检查指定文件是否会被同步、暂停/恢复同步、查询同步内部状态 | cluster-fullsync, cluster-internal-fullsync |
| 集群时间同步 | cluster-agent, cluster-server | Agent定时(30分钟)向主控查询时间并同步本地时间与时区 | cluster-internal-agent, cluster-internal-server |
| 集群时间设置 | cluster-cli, cluster-server | CLI下发date set指令设置所有节点的日期/时间/时区 | cluster-cli |
| 集群日志级别控制 | cluster-cli, cluster-server, cluster-agent | CLI下发log --set-level指令动态调整所有集群组件日志级别 | cluster-cli |
| 集群维护模式 | cluster-cli, cluster-server, cluster-agent | CLI下发maintenance enable/disable，主控调度器暂停/恢复调度并通知各节点Agent | cluster-cli, cluster-internal-server |
| 节点维护模式 | cluster-agentcli, cluster-agent | AgentCLI直接控制本节点进入/退出维护模式并查询当前状态 | cluster-agentcli |
| 集群hosts管理 | cluster-cli, cluster-server, cluster-agent | CLI下发hosts set/del/update/list指令经主控转发到各节点Agent，Agent维护sf/etc/hosts映射 | cluster-cli, cluster-pkg-node |
| 节点hosts管理 | cluster-agentcli, cluster-agent | AgentCLI直接管理本节点hosts映射 | cluster-agentcli, cluster-pkg-node |
| hosts文件变更监听 | cluster-agent | Agent通过inotify监听sf/etc/hosts变更并自动重载 | cluster-internal-agent, cluster-pkg-inotify |
| 主控地址维持 | cluster-agent | Agent注册成功后维持cluster-manager.service主机名到主控真实IP的hosts映射 | cluster-internal-agent, cluster-pkg-node |
| 心跳流转发 | cluster-server | 主控HeartBeatMgr维护心跳流，接收各节点心跳并广播给订阅节点 | cluster-internal-server |
| 节点连接鉴权 | cluster-server | 主控对控制器API请求鉴权(除Registe/Heartbeat) | cluster-internal-server |
| 控制器请求限流 | cluster-server | 主控对控制器API按每秒最大请求数(默认100)进行限流 | cluster-internal-server |
| 节点选项动态监控 | cluster-agent | Agent每5秒监控节点名/IP/主控地址/集群密钥变更，变更时触发重新注册 | cluster-internal-agent, cluster-pkg-node |
| systemd服务管理 | cluster-agent | Agent通过systemd dbus封装Start/Stop/Restart/Reload/环境变量写入/资源配额设置 | cluster-internal-agent |
| 老集群角色检测 | cluster-agent, cluster-pkg-node | 通过sf/sbin/getClusterdInfo检测节点在老集群中的角色(director/realserver/singlenode) | cluster-pkg-node |
| 集群密钥加解密 | cluster-agent, cluster-server, cluster-pkg-node | Agent注册时加密密钥，主控解密校验密钥一致性 | cluster-pkg-node |
| 设备配置一致性校验 | cluster-server | 主控在节点注册时校验节点设备配置(CPU/内存/磁盘)与主控一致 | cluster-internal-server |
| 集群组件统一注册 | cluster-units | 通过init函数统一注册access接入组件与middleware中间件组件到unit管理器 | cluster-units, cluster-pkg-unit |
| systemd就绪通知 | cluster-agent, cluster-server, cluster-fullsync | 各守护进程通过daemon.Ready通知systemd已就绪(基于HTTP健康检查) | cluster-pkg-util |
| HTTP健康检查与指标暴露 | cluster-agent, cluster-server, cluster-fullsync | 各服务通过httputil暴露/pprof、/metrics、/health端点 | cluster-pkg-util |
| gRPC服务封装 | cluster-agent, cluster-server, cluster-fullsync | 通过grpcutil统一封装gRPC服务器(支持上下文标签、日志、TLS、限流、鉴权) | cluster-pkg-util |

### 3. linux-server 各模块功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| DNS代理转发 | dnsd | 接收DNS查询请求，转发至上游DNS并返回结果 | libvdi, librdb, liblogcc |
| DNS缓存查询 | dnsd | 缓存DNS资源记录，提高重复查询效率 | librdb |
| DNS资源更新 | dnsd | 后台线程定期更新缓存的DNS资源记录 | 无 |
| 域名解析查询 | dnsdclient | 命令行通过本地dnsd接口解析域名返回IP列表 | dnsd |
| DHCP地址分配 | dhcpserver | 响应DHCP请求，从地址池分配IP地址 | libclusterd, libvdi |
| IP地址池管理 | dhcpserver | 维护DHCP地址池，分配与回收IP | 无 |
| DHCP租约管理 | dhcpserver | 管理租约续租与过期回收 | 无 |
| IP冲突检测 | dhcpserver | checkip/taskIpCheck检测IP冲突避免重复分配 | 无 |
| HTTP代理转发 | proxy | proxyworker处理HTTP/HTTPS请求转发 | schannel, libvdi |
| 代理会话管理 | proxy | 父进程proxy管理worker进程与连接池复用 | libsession_client |
| 安全通道服务 | schannel | schannel-server提供加密通信通道 | libsslsecurity, libclusterd |
| 安全通道客户端 | schannel | schannel-client发起加密通道连接 | libsslsecurity, libclusterd |
| 密钥协商 | schannel | 客户端与服务端协商会话密钥(RC4/SSL) | 无 |
| 调度守候进程 | schedule | schedule主进程接收解析并调度执行外部命令 | libschedule, libvdi |
| 调度消息队列 | schedule | libschedule.so提供消息队列通信机制 | liblogcc |
| 调度工具命令 | schedule | schsnd_util命令行工具发送调度指令 | libschedule |
| 模块启动停止 | schedule | 按依赖顺序启动/停止各业务模块 | 无 |
| 脚本调度执行 | schedule | schedule_script执行调度脚本与子进程管理 | systemd |
| SSL通知服务 | sslnotifier | sslnotifier守护进程订阅/发布系统消息事件 | libvdi, hiredis, libclusterd |
| Redis消息处理 | sslnotifier | redis_msg_deal_thread处理Redis订阅消息 | hiredis |
| 模块注册管理 | sslnotifier | regmodinfo管理模块注册与订阅信息 | 无 |
| 防火墙规则管理 | fwserver | 管理防火墙规则表增删改查 | iptables, libvdi |
| iptables规则转换 | fwserver | FwRuleToIPtables将规则转换为iptables命令 | 无 |
| QoS带宽管理 | fwserver | FirewallQos提供限速与带宽控制 | 无 |
| URL过滤记录 | fwserver | GetUrlRecord记录与过滤URL访问 | 无 |
| 防火墙日志线程 | fwserver | FwLogThread记录防火墙日志 | 无 |
| 防火墙规则更新 | fwupdate | 通过消息队列向fwserver下发规则更新指令 | fwserver |
| SNMP协议代理 | snmpagent | 实现SNMP v1/v2c/v3协议监听与响应 | libvdi, liblogcc |
| MIB管理 | snmpagent | 加载并管理SANGFOR-GENERAL-MIB等MIB定义 | snmpmibs |
| Trap告警发送 | snmpagent | 向网管系统发送SNMP Trap告警 | 无 |
| ACL访问控制 | snmpagent | 管理SNMP访问控制列表 | 无 |
| MIB定义加载 | snmpmibs | 提供RFC1213/SINFOR-MIB等MIB定义文件 | snmpagent |
| SSL VPN OID查询 | snmpoid | 查询SSL VPN并发用户/新增连接/流量/状态OID | libclusterd, libvdi, librdb |
| 集群分布式查询 | snmpoid | cluster-distribute集群内分发SNMP查询 | libclusterd |
| 系统日志收集 | syslog-ng | 集成syslog-ng统一收集与转发系统日志 | syslog-ng |
| 短信收发库 | sms | libsms.so提供短信收发基础接口 | libvdi, liblogcc |
| 短信代理服务 | sms | sms_proxy代理短信收发，连接短信网关sp | libsms, libvdi |
| 短信网关协议 | sms | smssp实现CMPP2/CMPP3/SGIP/SMGP/HTTP/CDMA等多种短信网关协议 | libsms, libcurl, libclusterd |
| 短信发送工具 | sms_sender | 命令行从sysconf.db读取配置发送告警/测试短信 | libvdi, libi18n |
| Web服务器 | boa_cluster | boa提供HTTP服务与CGI支持 | 无 |
| CGI索引服务 | boa_cluster | boa_indexer提供目录索引功能 | 无 |
| CGI公共库 | cgi-common-lib | libcgi_common.so提供Cookie/编码/HTML/多语言/配置命令等CGI通用功能 | libsinfor_xml, libclusterd, libi18n |
| Web登录认证 | cgi_login | login.cgi处理账号/短信/Ukey登录认证与账号策略 | libvdi, libclusterd, libsslcgi |
| 登录短信验证 | cgi_login | login_sms处理登录二次短信验证 | libsms |
| Ukey登录 | cgi_login | login_ukey处理Ukey证书登录 | 无 |
| SVPN Web控制台 | cgi-src | svpn.cgi提供SSL VPN Web控制台核心业务接口 | libvdi, libclusterd, libsession_client |
| 集群DN通知 | cgi-src | CClusterdDnNotify处理集群DN变更通知 | libclusterd |
| 配置备份 | cgi-src | backup提供配置备份与恢复 | 无 |
| 系统管理Web接口 | cgi_system | ssl_webui_sys.cgi提供系统配置Web界面接口 | libvdi, libclusterd, libi18n |
| Web Agent分发 | ctrlsys_webagent | DistributeWebagent分发Web配置到集群节点 | libclusterd, libcrdb |
| HTTP客户端通信 | ctrlsys_webagent | HttpClient实现HTTP客户端下发通信 | libvdi |
| Kerberos认证 | mod_auth_kerb-5.4 | Apache模块提供SPNEGO/Kerberos单点登录 | krb5, gssapi |
| 带宽限制 | mod_bw | Apache模块按连接/虚拟主机限制带宽 | 无 |
| HTTP Host防护 | mod_http_host_prevent | 防止非法Host头访问 | libcrdb, libclusterd |
| 虚拟机连接控制 | mod_mvcon | 处理VM连接控制与集群会话调度 | libvdi, libclusterd, tsmanager |
| Portal注入 | mod_por_inject | 向Web页面注入会话/用户信息 | libsession_client, libip_compatible |
| 请求超时控制 | mod_reqtimeout | 设置请求读/写超时防止慢速DoS | 无 |
| HTTPS支持 | mod_ssl | 提供SSL/TLS HTTPS与证书管理 | libvdi, librdb, OpenSSL/国密 |
| 会话驻留追踪 | mod_stay_trace | 基于bitmap追踪用户会话驻留状态 | libsession_client, librdb |
| TWF集群框架 | mod_twf_cluster | 提供认证/会话/攻击防护/教育课程/IOM/短信等集群Web框架 | libvdi, libclusterd, libsession_client, libcrdb |
| 请求唯一ID | mod_unique_id | 为每个请求生成全局唯一标识符 | liblogcc, libconf |
| OCSP证书查询 | ocsp_cgi | ocsp_cgi.cgi提供证书在线状态查询 | libcgi_common, libclusterd, libip_compatible |
| PHP扩展(集群) | php_ext | cluster PHP扩展提供集群能力 | libclusterd |
| PHP扩展(加密) | php_ext | strdes/svdi PHP扩展提供加密/VDI接口 | libvdi |
| PHP扩展(开源) | php_ext | ldap/libsodium/yaml开源PHP扩展 | 无 |
| 集群心跳检测 | clusterd | 维护集群节点间心跳判断节点存活 | libvdi, libclusterd |
| 节点发现加入 | clusterd | 自动发现新节点处理加入与退出 | 无 |
| 主节点选举 | clusterd | 主节点故障时选举保证高可用 | 无 |
| 集群数据同步 | clusterd | 节点间数据实时同步保证一致性 | session_sync |
| IPVS负载均衡 | clusterd | 基于IPVS分发用户请求到各节点 | ipvs |
| 节点状态监控 | clusterd | 监控CPU/内存/SVPN状态等资源 | 无 |
| 网关监控 | clusterd | gateway_watcher监控网关节点状态变化 | sslnotifier |
| 控制模块加载 | clusterd | cmodctrl.so/cmodsvpn.so加载控制模块 | libclusterd, libvdb |
| 多播通信 | clusterd | libexec多播客户端/服务端实现集群通信 | 无 |
| 在线用户同步 | pro_online_cluster | 统计并同步集群在线用户/锁定用户信息 | libclusterd, libcrdb, libsession_client |
| 教育课程在线同步 | pro_online_cluster | 同步教育课程在线状态 | libedu_course |
| gRPC网关调用 | pro_online_cluster | util_grpc_gateway通过gRPC调用网关 | librpc_proxy |
| 授权校验 | pro_online_cluster | util_license校验授权 | 无 |
| Node.js日志扩展 | node_ext | node_logger.node提供Node.js日志能力 | Node.js |
| 硬件序列号生成 | node_tool | CRC32(各网卡MAC)计算设备硬件特征码 | 无 |
| 节点权重控制 | node_weight_ctl | 控制集群节点负载权重 | libclusterd |
| 服务降级 | node_weight_ctl | 将节点权重设为1实现服务隔离 | clusterd |
| 服务恢复 | node_weight_ctl | 恢复节点权重重新加入集群 | clusterd |
| 会话实时同步 | session_sync | 通过TCP/Multicast实时同步集群会话状态 | libsession_client, libclusterd |
| 多播通知 | session_sync | 向集群内多节点广播通知消息 | clusterd |
| TC会话同步 | tcsession_sync | 同步TC终端会话状态到集群 | libtcrdb, libclusterd, libxsqlclient |
| 应用SQL同步 | sql_sync | 基于taskdm调度器同步业务数据库变更 | libtaskdm, sqlite3 |
| 公共代码共享 | share | 提供afx/plat/MD5/LoopBuffer/cgi-lib/XML等通用代码 | 无 |
| RPC代理服务 | rpc_proxy | 基于Socket的RPC请求转发与多子进程处理 | libvdi, librdb, libxsqlclient |
| gRPC代理库 | librpc_proxy | librpc_proxy.so封装gRPC异步调用与proto生成 | gRPC, libjsoncpp |
| Agent连接管理 | vdagentd | 接收VM Agent连接请求，多Worker线程负载均衡 | clusterd, libvdi |
| Agent心跳检测 | vdagentd | 监控Agent连接存活处理超时异常断开 | 无 |
| Agent认证握手 | vdagentd | 处理Client Hello验证版本返回Server Hello | libsslsecurity |
| 插件更新 | vdagentd | 检查并下发Agent插件更新包 | vdictrl |
| Agent升级 | vdagentd | 检查并下发Agent升级包 | vdictrl |
| 组策略下发 | vdagentd | 向虚拟机下发用户组策略配置 | vdictrl, libctrl |
| AC认证代理 | vdagentd | 代理城市热点AC认证处理用户上下线通知 | 无 |
| WSUS配置下发 | vdagentd | 向虚拟机下发WSUS服务器配置 | 无 |
| 打印机配置管理 | vdagentd | 虚拟机打印机配置上传下载 | 无 |
| IOM配置下发 | vdagentd | 向虚拟机下发IOM监控配置 | libiom_client |
| 软件库规则下发 | vdagentd | 向虚拟机下发应用锁规则 | 无 |
| 用户登录登出 | vdagentd | 处理虚拟机用户登录登出更新登录时间 | vdid |
| USB重定向管理 | vdagentd | 管理USB设备与用户映射关系 | vdictrl |
| 文件分发任务 | vdagentd | 向虚拟机下发文件分发任务 | vdictrl |
| 应用商店管理 | vdagentd | appstore_common管理应用商店分发 | libappstore_client |
| Agent通知广播 | vdagent-notifier | 基于集群向节点广播Agent通知消息 | libclusterd |
| VDI会话管理 | vdictrl | 管理VDI会话创建/查询/更新/销毁 | libsession_client, session_sync |
| VM管理API | vdictrl | 提供虚拟机管理REST API | vdagentd, vdid |
| VTP虚拟机操作 | vdictrl | 添加/编辑/全克隆/导入虚拟机 | librpc_proxy, gRPC |
| 集群同步线程 | vdictrl | syncthread同步VDI状态到集群 | libclusterd, tcsession_sync |
| 邮件告警线程 | vdictrl | mailthread发送告警邮件 | libalarmmail |
| VMP运行时缓存 | vdictrl | vmruntime_cache_thread缓存VM运行时状态 | libcache |
| Flux监控线程 | vdictrl | vmpthread监控VMP流量 | 无 |
| 配置管理 | vdictrl | 管理VDI系统各项配置参数 | 无 |
| ID服务 | vdid | 提供全局唯一ID生成服务支持集群 | librpc_proxy, gRPC, infra_cpp |
| ID分配 | vdid | 分配虚拟机ID/用户会话ID等唯一标识符 | libvdb, libpolicy |
| ID工具 | vdid | vdid-tool调试与测试ID服务 | librpc_proxy |
| VDI运维工具 | vdiutil | 提供VDI系统运维辅助功能 | libvdi, libclusterd, libsslsecurity |
| 虚拟机自动登录 | vmloginer | 通过Unix Socket实现VM自动登录 | libvdi, libvdb |
| VMP看门狗 | vmp_watchdog | 监控VMP/KVM心跳与状态异常恢复(KVM cpuid指令上报) | 无 |
| VLS授权管理 | vls2.2 | 提供虚拟化授权客户端授权管理 | Alternate授权库 |
| 管理员账号管理 | libadmin | 管理员账号增删改查、密码校验、IP白名单、模板管理 | libvdi, libconf, libi18n, libsinfor_xml, libxsql |
| 管理员权限控制 | libctrl | 管理组管辖范围、用户组权限、角色管理、硬件ID管理 | libvdi, libclusterd, libxsql, libsslsecurity, libadmin |
| 账号策略配置 | libadmin | 登录冲突检查、登录时间检查等账号策略 | libconf, libvdi |
| 防暴破锁定 | libattkdb | 用户/IP 登录失败计数、锁定、图形验证码、邮件告警 | libvdi, libconf, libi18n, libalarmmail |
| 运行时配置读写 | libcrdb | 设备硬件ID、SSO配置、AD代理URL、主机白名单、Web重写规则 | libvdi, liblogcc, libsslcgi, libsslsecurity, libsslbasefunc, libi18n, libclusterd, libcjson, libxsql |
| 运行时数据库 | librdb | 基于共享内存的运行时数据库，用户/用户组/资源/安全策略管理、负载均衡 | libvdi, libsslsecurity, libsslbasefunc, libxsql, libclusterd |
| TC 运行时数据库 | libtcrdb | TC 资源管理、共享内存、表管理、hash 索引 | libvdi, librtwf, libsslsecurity, libxsql, libsslbasefunc |
| RTWF 资源管理 | librtwf | 远程应用/桌面文件传输、远程应用服务器配置、共享内存 | libvdi, libxsql, libsslbasefunc, libsslsecurity, libworkstation_rpc |
| VDI 数据库 | libvdb | VDI 虚拟机、个人磁盘、VTP 等 SCDB 数据库接口与 VDI 会话封装 | libvdi, libsslsecurity, libclusterd, libxsql, libsslbasefunc |
| VDI 认证 | libvdi | LDAP/Radius/EAP/CHAP/MSCHAP2/TOTP 多种认证方式 | libsslsecurity, liblogcc, libclusterd, libxsql, libconf, libi18n, libsslbasefunc, libsodium, libcjson |
| VDI 加密 | libvdi | DES/RC4/SHA1/MD4/CRC/Base64 等加解密算法 | libsslsecurity, libsslbasefunc |
| 在线用户管理 | libvdi | 在线用户会话、消息发送、FIFO 通信 | libvdi, libclusterd, libvdb |
| 安全检查 | libvdi | 客户端安全检查策略、规则、进程检查 | libvdi, libsslcgi |
| 许可证管理 | libvdi | SVPN/VDI 许可证管理 | libvdi |
| 同步服务 | libvdi | 集群/会话同步、数据同步 | libvdi, libclusterd |
| 会话管理 SDK | libsession_client | 会话创建、用户/管理员登录、会话查询、注销等 | librpc_proxy |
| IOM 监控 SDK | libiom_client | IOM 资源/用户 gRPC 监控、登录会话记录 | librpc_proxy, libxsql |
| RPC 代理 | librpc_proxy | gRPC 异步/流式 RPC 客户端、RPC 日志 | libjsoncpp, liblogcc, libprotobuf, libgrpc++ |
| 策略匹配 | libpolicy | 用户策略、虚拟机策略、条件策略、安全组策略、临时授权匹配 | libvdi, libvdb, librdb, libcrdb, libsession_client, libuser, librpc_proxy, libsslsecurity, libsslnotifier, libxsql |
| 策略安全日志 | libpolicy | 策略相关安全审计日志记录 | liblogcc, libvdi |
| 用户登录/登出 | libuser | 用户登录、登出、资源管理、会话辅助、用户日志记录 | libvdi, librdb, libtcrdb, libedu_course, libcrdb, libsession_client, libxsql, libworkstation_rpc, libiom_client |
| 集群节点状态 | libclusterd | 节点状态读取、集群配置同步、会话同步 | libconf, liblog, libvdi, libvdb, librdb, libsslbasefunc, libsslsecurity |
| 配置文件解析 | libconf | INI 配置文件加载、读取、写入、内存配置 | libjsoncpp |
| 国际化 | libi18n | 语言类型读取、中英文处理 | libconf, libjsoncpp |
| 日志接口(旧) | liblogcc | WRITELOG 宏、日志级别、管理员审计动作、journald 配置 | libconf, libi18n |
| 日志接口(新) | liblog | sflog 多 receiver 日志框架、自定义日志级别 | libconf, libjsoncpp, liblogcc |
| XML 解析(gplat) | libgplatxml | XML 文档读写、UTF8 转换 | libclusterd, libcgi_common |
| XML 解析(sinfor) | libsinfor_xml | XML 文档读写、字符串描述 | 无 |
| CString | libcstring | 类 MFC CString 字符串操作 | 无 |
| INI 读写 | librwini | INI 文件解析、读写、PHP hash | 无 |
| JSON 解析(C) | libtool | cJSON C 语言 JSON 解析 | 无 |
| JSON 解析(C++) | libtool | jsoncpp C++ JSON 解析 | 无 |
| IP 兼容 | libip_compatible | IPv4/IPv6 兼容、安全字符串 | 无 |
| 网络抓包 | libpacket | 适配器信息、数据包发送、DLAN 过滤 | 无 |
| Linux 基础封装 | liblinuxbase | 文件锁、单例进程、线程、定时器、SSL通知、Socket、任务队列 | libvdi, libsslsecurity, libsslbasefunc, libsslnotifier |
| SSL 基础功能 | libsslbasefunc | 守护进程化、文件锁、运行环境、字符串辅助、线程唯一锁 | libvdi, pthread |
| SSL 安全加密 | libsslsecurity | 加解密初始化、easy_encrypt、safekey | liblogcc, libconf, crypt/ssl/crypto |
| SSL CGI | libsslcgi | CGI 通用、硬件特征码、安全检查、SSO、终端信息库、集群后处理、网络配置 | libvdi, libattkdb, libclusterd, libxsql, libsslbasefunc, liblogcc, libsslsecurity, libcgi_common |
| 轻量 CGI | libtinycgi | WebUI 登录判断、session 登录判断 | libsinfor_xml, libadmin |
| GCS 审计代理 | libshellproxy_gcs | GCS 平台审计日志(操作对象/类型/结果) | libsslcgi, libcgi_common, liblogcc |
| 平台网络配置 | libtogplat | 多子网配置读取、MD5 校验 | liblogcc, libctrl |
| 教育课程 | libedu_course | 课程表解析、离线用户同步、TCRDB 同步 | libvdi, librdb, libtcrdb, librtwf, libclusterd, libxsql, libsslsecurity, libsslbasefunc |
| 缓存 | libcache | VM/VTP/AppStack 资源 gRPC 缓存 | libvdi, libvdb, liblogcc, librpc_proxy |
| 应用商店客户端 | libappstore_client | 应用商店接口封装、解密口令 | libxsql, libsslsecurity |
| Web 文件系统 | libwebfs | CIFS/FTP/WebDAV 挂载、共享内存管理、配置 | libvdi, libconf, liblogcc, libsslsecurity |
| SQL 客户端 | libxsql | ODBC 数据库连接池、读写分离、集群主节点切换 | libsslsecurity |
| libsodium 加密 | libsodium | AEAD/HMAC/SHA 等现代密码学接口(第三方头文件，链接系统库) | 系统libsodium |
| 诊断数据采集与转发 | diagd | 通过 Unix socket 接收 VM/TC/VMP 诊断数据，多 send 线程异步转发到 OpenTSDB | liblogcc, libsvpn |
| TC 会话管理 | tcmgrd | 维护 TC 接入会话、多平台配置加载、组播管理、定时查询、流量统计上报 | liblogcc, libconf, libvdi, libclusterd, libcrdb, libtcrdb, libsession_client, libpolicy, libuser |
| TC 信息查询/设置 | tcmgrutil | 读取 tcmgrd 共享内存、数据库，输出 TC 状态，设置参数 | liblogcc, libvdi, libtcrdb, libcrdb, libxsqlclient |
| 终端会话管理 | tsmanager | 管理 VM 服务器、数据中心、远程应用、用户接入，gRPC 通信 | liblogcc, libconf, libvdi, libclusterd, libcrdb, libalarmmail, libsession_client, libiom_client, librpc_proxy, libpolicy |
| 数据中心代理 | dcagent | 连接控制层与数据中心，策略下发、会话同步、审计日志读取 | libjsoncpp, liblogcc, libconf, libclusterd, libvdi, libsession_client, liblinuxbase, libcgi_common, libi18n, libvdb, libuser, libcache |
| 网关加密 | gcs | gcs_crypto DES 加密模块 | 无 |
| 网关 Web 管理 | gcs | gcs_webui.cgi Web 管理界面 | libsinfor_xml, libcgi_common, libinifile, libsqlite3, libssl |
| C++ 基础设施框架 | infra_cpp | 提炼可复用 cpp 组件(通信/流程/层/存储/传输) | 无 |
| XCentran 授权插件 | license_plugin | xcentral_plugin.so 提供 XCentran 平台授权校验接口 | 无 |
| SCP 授权插件 | license_plugin | scp_plugin.so 提供 SCP 平台授权预检/资源查询接口 | libvdi |
| 授权插件测试 | license_plugin | license_plugin_test 测试 license_plugin 各 .so 接口 | libdl |
| 告警邮件库 | alarmmail | libalarmmail.so 告警邮件发送公共库 | 无 |
| 告警邮件发送守护 | alarmmail | alarmmailsnd 守护进程，监听告警事件并发送邮件 | libalarmmail, liblogcc, libconf, libi18n, libvdi, libxml2 |
| 告警邮件客户端 | alarmmail | alarmmail 命令行客户端，触发告警邮件发送 | libalarmmail |
| 应用控制规则更新 | applocker_update | 向 TC 下发/清理 URL 与应用黑白名单 | 无 |
| 应用锁策略管理 | applocker_util | 查询/管理 VDI 应用锁策略 | 无 |
| ARP 通知 | arpnotify | 监控网卡 IP/MAC 变化并向集群同步 ARP 信息 | libclusterd, liblogcc |
| 崩溃捕获上报 | bugreport | BugReport.h 公共库，捕获崩溃并生成上报信息 | 无 |
| 服务配置生成 | buildconf | 从 sysconf.db 生成 httpd.conf/ssl.conf 等服务配置 | liblogcc, qdbm, libconf |
| 禁用用户检查 | check_disable_user | 扫描 rdb 将被策略禁用的用户踢出/标记 | liblogcc, libconf, qdbm, libuser, libpolicy |
| 数据迁移转换 | convert_data | 将旧版数据转换为各服务所需格式(含全网 IP 资源生成) | 无 |
| 证书转 dat | crt2dat | 从证书文件提取公钥并加密输出为 crt2.dat | openssl |
| 课程切换守护 | edu_coursed | 教育版课程守护进程，多线程消息队列管理课程表资源切换 | liblogcc, libedu_course, libvdi, librdb, libtcrdb |
| 课程唤醒 | edu_wakeup | 定时唤醒 edu_coursed 进行课程切换 | libedu_course |
| FTP 自动备份 | ftpautobackup | Base64 编码后通过 FTP 上传备份数据 | 无 |
| 证书 OID 提取 | getcertoid | 从证书文件按规则解析并输出指定 OID 值 | openssl |
| 集群信息查询 | getclusinfo | 读取 clusterd 配置输出 WAN 网段/集群信息 | libclusterd, libconf |
| 安全策略数据获取 | getsecpolicydcdata | 从数据中心拉取安全策略数据 | 无 |
| LDAP 用户导入 | import | importldap 从 LDAP 服务器导入用户、组、OU 到本地数据库 | 无 |
| 日志写入工具 | logtool | 按级别/模块向系统日志写入消息 | liblogcc |
| LZO 压缩 | lzo_compress | 使用 LZO 算法压缩/解压数据 | 无 |
| 批量证书生成 | makecert | 生成自签名或 CA 签发的证书 | openssl |
| 多线路检测 | MLineDetect | 检测 IP 变更并通知(集群线路探测) | 无 |
| 图形配置菜单 | menuconfigd | 启动控制台图形化配置菜单 | 无 |
| 进程监控 | ProcessMonitor | 对注册活跃性检测的进程监控并重启僵死进程 | 无 |
| QDBM 配置操作 | qdbconf | 操作 qdbm 数据库(CommonDB 接口)的命令行 | qdbm |
| INI 文件读写 | rwini | 支持并发文件锁的 INI 配置读写 | 无 |
| CPU 监控 | scancpu | 采集 CPU/内存/进程状态(vmstat 改造) | 无 |
| SQLite 数据拷贝 | sqlite3_copy | 在磁盘数据库与内存数据库间复制数据 | libsqlite3, libvdi, libsslbasefunc |
| 测试邮件发送 | testmailsnd | 支持 SMTP/SSL/STARTTLS 发送测试邮件 | 无 |
| 模板转换 | tpl_conv | 转换模板文件并处理本地化(locale) | 无 |
| 终端会话工具库 | tsutil | libtsutil.so 提供终端会话查询/操作接口 | 无 |
| 终端会话命令行 | tsutil | tsutil 命令行查询/操作 tsmanager 会话信息 | libtsutil, libclusterd, libvdi, libsslsecurity, liblogcc |
| 升级工具 | updateme | updateme 升级主程序，处理版本升级流程 | libvdi, libsinforauth |
| 登录管理 | updateme | liblogin_manager.so 登录管理动态库 | 无 |
| 控制台口令校验 | updpwdcheck | 校验控制台密码是否匹配 ctrl_user.sfr | 无 |
| 网络唤醒 | wakeonlan | 发送 Magic Packet 唤醒远程主机 | 无 |

### 4. test-tools/Package/Upgrade 功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| Agent批量模拟连接 | vdc-agent-benchmark | 模拟N(<=10000)个Agent连接VDC的8866端口，支持接入/瞬间重连/维持心跳三种压测场景 | 无 |
| Agent数据上报与心跳 | vdc-agent-benchmark | Agent连接后配置是否上报数据(notify)与保持心跳时长(keep-heartbeat)，异常自动重连 | 无 |
| 虚拟机数据构造 | vdc-agent-benchmark | 通过create_vms.sql及gen_create_vms_sql.sh构造测试虚拟机数据导入VDC sqlite数据库 | dbctl/convert_vdb |
| 性能指标采样 | vdc-agent-benchmark | test.sh通过sshpass+pidstat/sar远程采样VDC进程CPU占用率与系统CPU空闲率 | sshpass/pidstat/sar |
| 用户并发登录压测 | vdc-client-benchmark | 模拟N个用户(test前缀)以C并发对VDC执行密码认证登录，支持批次(b)、持续时间(t) | 无 |
| 客户端盒子长连接压测 | vdc-client-benchmark | 模拟client_count个客户端盒子以C并发建立tcmgrd长连接并维持心跳，统计登录速率与心跳往返时延 | 无 |
| 并发模式控制 | vdc-client-benchmark | 支持coroutine(协程并发数限制)与const(精确每秒并发数)两种并发模式 | 无 |
| 压测统计与汇总 | vdc-client-benchmark | 输出每批耗时、平均响应耗时、QPS、成功率/失败数等指标汇总 | 无 |
| aSpace模式支持 | vdc-client-benchmark | 支持aSpace模式登录(指定站点名称) | 无 |
| 批量组合测试 | vdc-client-benchmark | test.sh按TEST_POLICY(n/c组合)批量执行登录压测 | 无 |
| 历史配置SQL导入 | vdc-dfw-autotest | batch_import_sql.py从sslvpn.sq3读取数据，批量构造并执行ACL相关表的INSERT/DELETE语句 | sqlite3 |
| Mock数据导出 | vdc-dfw-autotest | build_mock_data.sh从sqlite3导出15张ACL相关表的INSERT语句到home/mock_data.sql | sqlite3 |
| Git钩子安装与卸载 | vdc-git-hooks | install.sh配置全局core.hooksPath并安装shellcheck/php/jq/yamllint插件；uninstall.sh重置hooksPath | shellcheck/php/jq/yamllint |
| 提交前语法检查 | vdc-git-hooks | pre-commit钩子对暂存区改动的php/yaml/sh/json文件分别调用check脚本，语法错误拒绝提交 | shellcheck/php/jq/yamllint |
| 多语言语法检测 | vdc-git-hooks | check-PHP.sh/check-shell.sh/check-yaml.sh/check-json.sh解析错误并格式化中文输出 | shellcheck/php/jq/yamllint |
| 系统目录骨架部署 | Package | 按Linux FHS组织VDC运行环境：sf、etc、usr/local、app、home/admin、root | 无 |
| 服务控制脚本部署 | Package | sf/libexec下部署50+服务的*_ctrl控制脚本及sf/sbin下CLI工具 | 无 |
| 系统初始化脚本 | Package | sf/init.d提供开机初始化脚本(冷升级、环境/文件系统/硬件/网络/模块/tmpfiles初始化、vmtools安装) | 无 |
| 日志目录规划 | Package | sf/log下规划27类日志目录及logrotate配置，统一日志轮转 | 无 |
| 升级前检查 | Upgrade | apppre执行磁盘空间、防火墙/条件策略、LDAP域后缀冲突、版本兼容等检查 | sqlite3/policy_upgrade.php |
| 升级包解包 | Upgrade | install.sh解压application.tar.gz到sf/data/upgrade，校验app存在性与磁盘空间 | tar |
| 内核升级 | Upgrade | install_kernel备份老内核，解压kernel.tar.gz/boot.tar.gz/kernel-module.tar.gz到boot与usr/lib | tar |
| 系统组件升级 | Upgrade | install_system解压system.tar.gz并执行system/install.sh按target_os安装系统包与rootfs | yum/createrepo |
| 三方组件升级 | Upgrade | install_thirdparty解压thirdparty.tar.gz并执行thirdparty/install.sh安装opengauss/zhongfu等三方组件 | 无 |
| 应用组件升级 | Upgrade | install_application解压application.tar.gz并执行application/install.sh，采用冷升级机制 | 无 |
| 前端与客户端升级 | Upgrade | install_webui覆盖sf/share/webui/html/web前端；install_clients解压extra.tar.gz到根目录安装客户端 | 无 |
| 配置转换 | Upgrade | application/convert_conf下按版本(5.3.9~5.9.6)组织配置迁移脚本，cfgupdate.sh驱动配置升级 | 无 |
| 升级后处理 | Upgrade | after_install(首次安装)覆盖默认配置、写appversion、执行cfgupdate；after_upgrade(升级)仅做配置转换 | 无 |
| 服务停止与清理 | Upgrade | stop_all按依赖顺序停止crond/prometheus_am_executor/sangfor-*服务、集群组件、redis-exporter等 | systemctl |
| 恢复出厂兼容提示 | Upgrade | cfgsh脚本在技术支持工具执行恢复出厂时返回兼容提示 | crudini |

---

## 三、模块组织结构说明

### 1. 仓库结构

```mermaid
graph TD
    Root["linuxs 仓库<br/>(VDI5.9.6)"]

    subgraph VS["vdc-services/<br/>Go 微服务集 (17 模块)"]
        direction TB
        ZION["zion<br/>微服务框架"]
        AGENTD["agentd<br/>工作站代理"]
        APPD["applicationd<br/>应用管理(骨架)"]
        APPSTACK["appstackmgrd<br/>软件分发"]
        CLOUD["cloudmgrd<br/>虚拟化适配层"]
        DBCTL["dbctl<br/>DB 迁移"]
        DESK["desktopd<br/>桌面接入"]
        DFW["dfwmgrd<br/>分布式防火墙"]
        IOM["iomproxyd<br/>IOM 代理"]
        LIC["license_ng<br/>授权管理"]
        POL["policymgrd<br/>策略管理"]
        SPB["spbetter<br/>升级插件"]
        TASK["taskd<br/>异步任务"]
        TPL["tplmgrd<br/>模板管理"]
        USER["userd<br/>用户会话"]
        VMM["vmmgrd<br/>虚拟机管理"]
        XCLI["xclientd<br/>客户端(骨架)"]
    end

    subgraph CL["cluster/<br/>Go 分布式集群 (主从架构)"]
        direction TB
        CSERVER["cluster-server<br/>主控 8851/8850"]
        CAGENT["cluster-agent<br/>节点代理 8852"]
        CFS["cluster-fullsync<br/>文件同步 8854"]
        CCLI["cluster-cli<br/>管理 CLI"]
        CACLI["cluster-agentcli<br/>本地 CLI"]
        CDNS["cluster-dns<br/>(占位)"]
        CBAL["cluster-balancer<br/>(占位)"]
        CTUN_C["cluster-tunclient<br/>(占位)"]
        CTUN_S["cluster-tunserver<br/>(占位)"]
        CLIB["internal/<br/>pkg/<br/>units/<br/>(库)"]
    end

    subgraph LS["linux-server/<br/>C/C++ 核心库 (137 模块)"]
        direction TB
        LSVR["VDI 守护进程<br/>vdagentd/vdictrl/vdid<br/>vdiutil/vmloginer/vmp_watchdog"]
        LCLUSTER["集群守护进程<br/>clusterd/session_sync<br/>pro_online_cluster"]
        LNET["网络服务<br/>dnsd/dhcpserver/proxy<br/>schannel/fwserver/snmpagent"]
        LWEB["Web/CGI<br/>boa_cluster/cgi_login/cgi-src<br/>cgi_system/mod_*"]
        LLIB["核心库 (38 个 lib*)<br/>libvdi/libclusterd/librdb<br/>libsslsecurity/libpolicy 等"]
        LTOOL["工具集<br/>alarmmail/diagd/tcmgrd<br/>tsmanager/updateme/tool/*"]
    end

    subgraph TT["test-tools/<br/>测试工具"]
        direction TB
        AGENTB["vdc-agent-benchmark"]
        CLIBB["vdc-client-benchmark"]
        DFWT["vdc-dfw-autotest"]
        GITH["vdc-git-hooks"]
    end

    subgraph PKG["Package/<br/>系统部署包"]
        direction TB
        APPDIR["app/ etc/ home/"]
        ROOTDIR["root/ sf/ usr/"]
    end

    subgraph UPG["Upgrade/<br/>升级流程"]
        direction TB
        APPPRE["apppre/cfgpre<br/>(前置检查)"]
        APPSH["appsh1/cfgsh<br/>(后置脚本)"]
        INSTALL["install.sh<br/>(主流程)"]
        CONVERT["convert_conf/<br/>(配置迁移)"]
    end

    Root --> VS
    Root --> CL
    Root --> LS
    Root --> TT
    Root --> PKG
    Root --> UPG

    classDef goService fill:#c9e9f1,stroke:#3b86c4,stroke-width:1px
    classDef goLib fill:#e7f5e9,stroke:#4caf50,stroke-width:1px
    classDef cService fill:#fff4e0,stroke:#ff9800,stroke-width:1px
    classDef cLib fill:#f5e9f7,stroke:#9c27b0,stroke-width:1px
    classDef test fill:#fde8e8,stroke:#e74c3c,stroke-width:1px
    classDef pkg fill:#e8f4fd,stroke:#3498db,stroke-width:1px

    class AGENTD,APPD,APPSTACK,CLOUD,DBCTL,DESK,DFW,IOM,LIC,POL,SPB,TASK,TPL,USER,VMM,XCLI goService
    class ZION,CLIB goLib
    class CSERVER,CAGENT,CFS,CCLI,CACLI,CDNS,CBAL,CTUN_C,CTUN_S goService
    class LSVR,LCLUSTER,LNET,LWEB,LTOOL cService
    class LLIB cLib
    class AGENTB,CLIBB,DFWT,GITH test
    class APPDIR,ROOTDIR,APPPRE,APPSH,INSTALL,CONVERT pkg
```

- **vdc-services/**：Go 微服务集，包含 17 个子模块（agentd, applicationd, appstackmgrd, cloudmgrd, dbctl, desktopd, dfwmgrd, iomproxyd, license_ng, policymgrd, spbetter, taskd, tplmgrd, userd, vmmgrd, xclientd, zion），所有服务基于 zion 框架开发
- **cluster/**：Go 实现的分布式集群管理，主从架构（Controller/Agent），含 9 个 cmd 可执行程序 + 多个 internal/pkg 库
- **linux-server/**：C/C++ 实现的 VDI Linux 服务端核心代码库，含约 137 个子模块（含 38 个 lib* 动态库、多个守护进程、CGI、Apache 模块、命令行工具）
- **test-tools/**：4 个测试工具（性能压测、自动化测试、git 钩子）
- **Package/**：系统部署包目录结构
- **Upgrade/**：升级流程脚本与配置迁移
- **docs/**、**devenvrc/**、**sanitizer_env/**、**threepart/**、**buildconf/** 等：辅助目录

### 2. 输出文件类型分布

```mermaid
graph LR
    SRC[源码] --> COMPILER{编译类型}

    COMPILER -->|Makefile.app<br/>守护进程| DAEMON[可执行程序<br/>vdagentd/clusterd<br/>dnsd/fwserver/tcmgrd/diagd]
    COMPILER -->|mod_*  Makefile| APACHE[.so 动态库<br/>mod_ssl.so/mod_twf.so<br/>mod_bw.so/mod_mvcon.so]
    COMPILER -->|Makefile.cgi| CGI[.cgi 可执行<br/>login.cgi/svpn.cgi<br/>ssl_webui_sys.cgi/ocsp_cgi.cgi]
    COMPILER -->|Makefile.lib| LIB[.so 动态库<br/>libvdi.so/libclusterd.so<br/>约 38 个 lib*]
    COMPILER -->|phpize| PHP[.so PHP 扩展<br/>cluster/strdes/svdi<br/>ldap/sodium/yaml]
    COMPILER -->|node-gyp| NODE[.node 扩展<br/>node_logger.node]
    COMPILER -->|go build| GO[Go 可执行<br/>agentd/cloudmgrd/vmmgrd<br/>cluster-server 等]
    COMPILER -->|Go package| GOLIB[Go 库<br/>cluster/internal/*<br/>cluster/pkg/*]
    COMPILER -->|脚本| SCRIPT[Shell/Python<br/>Upgrade/install.sh<br/>test-tools 脚本]

    classDef out fill:#d4f1e8,stroke:#27ae60,stroke-width:1px
    classDef src fill:#f5f5f5,stroke:#999,stroke-width:1px
    class SRC,COMPILER src
    class DAEMON,APACHE,CGI,LIB,PHP,NODE,GO,GOLIB,SCRIPT out
```

- **守护进程（带 d 后缀）**：编译为可执行程序（如 vdagentd, clusterd, dnsd, fwserver, tcmgrd, diagd 等）
- **Apache 模块（mod_*）**：编译为 .so 动态库（mod_ssl.so, mod_twf.so, mod_bw.so 等）
- **CGI 程序**：编译为 .cgi 可执行程序（login.cgi, svpn.cgi, ssl_webui_sys.cgi, ocsp_cgi.cgi 等）
- **公共库（lib*）**：编译为 .so 动态库（libvdi.so, libclusterd.so, libadmin.so 等约 38 个）
- **PHP 扩展**：通过 phpize 生成 .so（cluster/strdes/svdi/ldap/sodium/yaml）
- **Node.js 扩展**：通过 node-gyp 生成 .node（node_logger.node）
- **Go 微服务**：go build 生成可执行程序，由 zion 框架统一封装
- **Go 库**：cluster/internal/* 和 cluster/pkg/* 作为内部库被 cmd 引用

### 3. 日志文件命名规律

```mermaid
graph TD
    LOG[日志路径规则]

    LOG --> DP[守护进程<br/>进程名.log<br/>vdagentd.log<br/>clusterd.log<br/>dnsd.log]
    LOG --> CGI[CGI 程序<br/>CGI程序名.log<br/>login.cgi.log<br/>svpn.cgi.log]
    LOG --> MOD[Apache 模块<br/>模块名.log<br/>mod_ssl.log<br/>mod_twf.log]
    LOG --> GOSVC[Go 微服务<br/>./$&#123;ServerName&#125;/$&#123;Name&#125;.log<br/>ServerName 来自 yaml server.name<br/>./cloudmgrd/cloudmgrd.log]
    LOG --> LIBS[库模块<br/>无独立日志<br/>通过 liblogcc WRITELOG 宏<br/>或 liblog sflog 输出<br/>syslog/journald]
    LOG --> UPGLOG[升级日志<br/>./upgrade/upgrade.log<br/>var/upd_sh_err.log<br/>var/upg_progress.log]

    classDef logpath fill:#fff8e1,stroke:#f39c12,stroke-width:1px
    class DP,CGI,MOD,GOSVC,LIBS,UPGLOG logpath
```

### 4. 关键架构特点

#### 4.1 VDC 整体架构图

```mermaid
graph TB
    USER[用户终端<br/>TC/PC/瘦客户端]
    WEBUI[Web 控制台<br/>浏览器]

    subgraph VDC[VDC 设备]
        direction TB

        subgraph ACCESS[接入层]
            APACHE[Apache + mod_twf<br/>mod_ssl/mod_mvcon<br/>mod_por_inject 等]
            BOA[boa_cluster<br/>轻量 Web]
            CGI[CGI 程序<br/>login.cgi/svpn.cgi<br/>ssl_webui_sys.cgi]
        end

        subgraph CTRL[控制层 - vdc-services Go 微服务]
            direction LR
            USERD[userd<br/>会话管理]
            VMM[vmmgrd<br/>虚拟机管理]
            TPL[tplmgrd<br/>模板管理]
            DESK[desktopd<br/>桌面接入]
            DFW[dfwmgrd<br/>分布式防火墙]
            LIC[license_ng<br/>授权]
            POL[policymgrd<br/>策略]
            IOM[iomproxyd<br/>IOM 代理]
            APP[appstackmgrd<br/>软件分发]
            TASK[taskd<br/>异步任务]
            AGENT[agentd<br/>工作站代理]
        end

        subgraph CLOUD[虚拟化适配层]
            CLOUDMGR[cloudmgrd<br/>HCI/VTP/SCP 适配]
        end

        subgraph CLUSTER[集群层 - cluster Go]
            CSERVER[cluster-server<br/>主控 8850/8851]
            CAGENTD[cluster-agent<br/>节点代理 8852]
            CFULL[cluster-fullsync<br/>文件同步 8854]
        end

        subgraph LEGACY[传统层 - linux-server C/C++]
            VDAGENTD[vdagentd<br/>VM Agent 守护]
            VDICTRL[vdictrl<br/>VDI 控制]
            VDID[vdid<br/>ID 服务]
            CLUSTERD[clusterd<br/>老集群核心]
            TCMGRD[tcmgrd<br/>TC 管理]
            TSMGR[tsmanager<br/>终端会话]
            DIAGD[diagd<br/>诊断]
            FWSERVER[fwserver<br/>防火墙]
            DNSD[dnsd/dhcpserver<br/>DNS/DHCP]
            SCHANEL[schannel<br/>安全通道]
        end

        subgraph LIBS[核心库 - linux-server/lib*]
            LIBVDI[(libvdi.so<br/>核心库)]
            LIBCL[(libclusterd.so<br/>集群库)]
            LIBRDB[(librdb.so<br/>运行时DB)]
            LIBSSL[(libsslsecurity.so<br/>加密库)]
            LIBPOL[(libpolicy.so<br/>策略库)]
        end
    end

    subgraph EXTERNAL[外部系统]
        HCI[HCI 虚拟化平台]
        VTP[VTP]
        SCP[SCP 授权]
        IOMS[IOM 监控]
        AD[LDAP/AD]
    end

    USER --> ACCESS
    WEBUI --> ACCESS
    ACCESS --> CTRL
    CTRL --> CLOUD
    CTRL --> CLUSTER
    CTRL --> LEGACY
    LEGACY --> LIBS
    CTRL --> LIBS
    CLOUD --> HCI
    CLOUD --> VTP
    CLOUD --> SCP
    LIC --> SCP
    IOM --> IOMS
    USERD --> AD

    CSERVER -.->|gRPC| CAGENTD
    CFULL -.->|rsync 8855| CAGENTD
    CAGENTD -->|systemd| LEGACY

    classDef userLayer fill:#fde8e8,stroke:#e74c3c,stroke-width:1px
    classDef accessLayer fill:#fff4e0,stroke:#ff9800,stroke-width:1px
    classDef ctrlLayer fill:#c9e9f1,stroke:#3b86c4,stroke-width:1px
    classDef cloudLayer fill:#d4e8f8,stroke:#3498db,stroke-width:1px
    classDef clusterLayer fill:#e7f5e9,stroke:#4caf50,stroke-width:1px
    classDef legacyLayer fill:#f5e9f7,stroke:#9c27b0,stroke-width:1px
    classDef libLayer fill:#f5f5f5,stroke:#999,stroke-width:1px
    classDef extLayer fill:#fff8e1,stroke:#f39c12,stroke-width:1px

    class USER,WEBUI userLayer
    class APACHE,BOA,CGI accessLayer
    class USERD,VMM,TPL,DESK,DFW,LIC,POL,IOM,APP,TASK,AGENT ctrlLayer
    class CLOUDMGR cloudLayer
    class CSERVER,CAGENTD,CFULL clusterLayer
    class VDAGENTD,VDICTRL,VDID,CLUSTERD,TCMGRD,TSMGR,DIAGD,FWSERVER,DNSD,SCHANEL legacyLayer
    class LIBVDI,LIBCL,LIBRDB,LIBSSL,LIBPOL libLayer
    class HCI,VTP,SCP,IOMS,AD extLayer
```

#### 4.2 vdc-services 微服务依赖关系

```mermaid
graph LR
    ZION[zion 框架<br/>日志/配置/gRPC<br/>插件/cron/validate]

    subgraph FRONT[前端接入服务]
        AGENTD[agentd<br/>工作站代理]
        DESKTOPD[desktopd<br/>桌面接入]
    end

    subgraph BUSINESS[业务管理服务]
        USERD[userd<br/>会话]
        VMMGRD[vmmgrd<br/>虚拟机]
        TPLMGRD[tplmgrd<br/>模板]
        APPSTACK[appstackmgrd<br/>软件分发]
        DFWMGRD[dfwmgrd<br/>分布式防火墙]
        POLICYMGRD[policymgrd<br/>策略管理]
    end

    subgraph INFRA[基础设施服务]
        CLOUDMGRD[cloudmgrd<br/>虚拟化适配]
        LICENSE_NG[license_ng<br/>授权]
        TASKD[taskd<br/>异步任务]
        IOMPROXYD[iomproxyd<br/>IOM 代理]
    end

    subgraph SKELETON[骨架服务]
        APPD[applicationd<br/>应用管理]
        XCLIENTD[xclientd<br/>客户端]
    end

    subgraph TOOL[工具/插件]
        DBCTL[dbctl<br/>DB 迁移]
        SPBETTER[spbetter<br/>升级插件]
    end

    AGENTD --> USERD
    DESKTOPD --> USERD
    DESKTOPD --> VMMGRD
    DESKTOPD --> CLOUDMGRD

    USERD --> LICENSE_NG
    VMMGRD --> CLOUDMGRD
    TPLMGRD --> CLOUDMGRD
    TPLMGRD --> TASKD
    APPSTACK --> CLOUDMGRD
    DFWMGRD --> CLOUDMGRD
    POLICYMGRD --> USERD
    IOMPROXYD --> CLOUDMGRD

    AGENTD --> ZION
    USERD --> ZION
    VMMGRD --> ZION
    CLOUDMGRD --> ZION
    LICENSE_NG --> ZION

    classDef framework fill:#e7f5e9,stroke:#4caf50,stroke-width:2px
    classDef front fill:#c9e9f1,stroke:#3b86c4,stroke-width:1px
    classDef business fill:#fff4e0,stroke:#ff9800,stroke-width:1px
    classDef infra fill:#d4e8f8,stroke:#3498db,stroke-width:1px
    classDef skeleton fill:#f5f5f5,stroke:#999,stroke-width:1px
    classDef tool fill:#fde8e8,stroke:#e74c3c,stroke-width:1px

    class ZION framework
    class AGENTD,DESKTOPD front
    class USERD,VMMGRD,TPLMGRD,APPSTACK,DFWMGRD,POLICYMGRD business
    class CLOUDMGRD,LICENSE_NG,TASKD,IOMPROXYD infra
    class APPD,XCLIENTD skeleton
    class DBCTL,SPBETTER tool
```

#### 4.3 cluster 集群主从架构与状态机

```mermaid
graph TB
    subgraph MAIN[主控节点 - Director]
        CSERVER[cluster-server<br/>Manager API 8851<br/>Controller API 8850 TLS]
        SCHED[Scheduler<br/>服务调度器]
        NODEMGR[NodeManager<br/>节点管理]
        HEARTBEAT[HeartBeatMgr<br/>心跳流转发]
    end

    subgraph NODE[节点 - RealServer]
        CAGENT[cluster-agent<br/>8852]
        SYSD[systemd dbus<br/>服务控制]
        HEALTH[Health Monitor<br/>健康监控]
        EXEC[Executor<br/>命令执行]
    end

    subgraph FULL[文件同步]
        SENDER[Sender<br/>定时差异检测]
        RECEIVER[Receiver<br/>rsync 同步]
    end

    CSERVER -->|Registe/Deregiste<br/>Heartbeat| CAGENT
    CSERVER -->|Dispatch Action| CAGENT
    CAGENT -->|Report Health/Status| CSERVER
    CSERVER --> SCHED
    SCHED --> NODEMGR
    NODEMGR --> HEARTBEAT

    CAGENT --> SYSD
    CAGENT --> HEALTH
    CAGENT --> EXEC

    SENDER -->|rsync 8855| RECEIVER
    SENDER -.->|gRPC 8854| RECEIVER

    classDef main fill:#c9e9f1,stroke:#3b86c4,stroke-width:2px
    classDef node fill:#e7f5e9,stroke:#4caf50,stroke-width:1px
    classDef full fill:#fff4e0,stroke:#ff9800,stroke-width:1px

    class CSERVER,SCHED,NODEMGR,HEARTBEAT main
    class CAGENT,SYSD,HEALTH,EXEC node
    class SENDER,RECEIVER full
```

```mermaid
stateDiagram-v2
    [*] --> Connecting: 节点启动
    Connecting --> NotReady: 注册成功<br/>(心跳未稳定)
    NotReady --> Ready: 心跳稳定 +<br/>服务就绪
    Ready --> Disconnected: 心跳超时
    NotReady --> Disconnected: 注册失败/超时
    Disconnected --> Connecting: 重新注册
    Ready --> NotReady: 服务异常
    Disconnected --> [*]: 节点移除
    Ready --> [*]: 节点主动下线
```

#### 4.4 linux-server 核心模块依赖关系

```mermaid
graph BT
    subgraph CORE[核心库层]
        LIBVDI[(libvdi.so<br/>认证/加密/在线用户<br/>许可证/同步)]
        LIBSSL[(libsslsecurity.so<br/>加解密)]
        LIBBASE[(libsslbasefunc.so<br/>基础功能)]
        LIBLOG[(liblogcc.so<br/>日志)]
        LIBCONF[(libconf.so<br/>配置)]
    end

    subgraph DATA[数据层]
        LIBRDB[(librdb.so<br/>运行时DB)]
        LIBVDB[(libvdb.so<br/>VDI DB)]
        LIBTCRDB[(libtcrdb.so<br/>TC DB)]
        LIBCRDB[(libcrdb.so<br/>配置DB)]
        LIBXSQL[(libxsql.so<br/>SQL 客户端)]
    end

    subgraph CLUSTERLIB[集群层]
        LIBCL[(libclusterd.so<br/>集群)]
        LIBSESS[(libsession_client.so<br/>会话SDK)]
        LIBRPC[(librpc_proxy.so<br/>gRPC 代理)]
    end

    subgraph POLICY[策略层]
        LIBPOL[(libpolicy.so<br/>策略匹配)]
        LIBCTRL[(libctrl.so<br/>权限控制)]
        LIBADMIN[(libadmin.so<br/>管理员)]
        LIBUSER[(libuser.so<br/>用户)]
    end

    subgraph DAEMON[守护进程层]
        VDAGENTD[vdagentd]
        VDICTRL[vdictrl]
        VDID[vdid]
        CLUSTERD[clusterd]
        TCMGRD[tcmgrd]
        TSMGR[tsmanager]
        DIAGD[diagd]
        FWSERVER[fwserver]
    end

    LIBVDI --> LIBSSL
    LIBVDI --> LIBBASE
    LIBVDI --> LIBLOG
    LIBVDI --> LIBCONF
    LIBVDI --> LIBXSQL

    LIBRDB --> LIBVDI
    LIBVDB --> LIBVDI
    LIBTCRDB --> LIBVDI
    LIBCRDB --> LIBVDI
    LIBXSQL --> LIBSSL

    LIBCL --> LIBVDI
    LIBSESS --> LIBRPC
    LIBRPC --> LIBLOG

    LIBPOL --> LIBVDI
    LIBPOL --> LIBRDB
    LIBPOL --> LIBVDB
    LIBPOL --> LIBCRDB
    LIBPOL --> LIBSESS
    LIBCTRL --> LIBVDI
    LIBCTRL --> LIBCL
    LIBADMIN --> LIBVDI
    LIBUSER --> LIBVDI
    LIBUSER --> LIBRDB

    VDAGENTD --> LIBVDI
    VDAGENTD --> LIBCL
    VDICTRL --> LIBVDI
    VDICTRL --> LIBSESS
    VDICTRL --> LIBRPC
    VDID --> LIBRPC
    CLUSTERD --> LIBCL
    TCMGRD --> LIBTCRDB
    TCMGRD --> LIBCL
    TSMGR --> LIBSESS
    TSMGR --> LIBRPC
    DIAGD --> LIBLOG
    FWSERVER --> LIBVDI

    classDef core fill:#f5e9f7,stroke:#9c27b0,stroke-width:2px
    classDef data fill:#d4e8f8,stroke:#3498db,stroke-width:1px
    classDef clusterlib fill:#e7f5e9,stroke:#4caf50,stroke-width:1px
    classDef policy fill:#fff4e0,stroke:#ff9800,stroke-width:1px
    classDef daemon fill:#c9e9f1,stroke:#3b86c4,stroke-width:1px

    class LIBVDI,LIBSSL,LIBBASE,LIBLOG,LIBCONF core
    class LIBRDB,LIBVDB,LIBTCRDB,LIBCRDB,LIBXSQL data
    class LIBCL,LIBSESS,LIBRPC clusterlib
    class LIBPOL,LIBCTRL,LIBADMIN,LIBUSER policy
    class VDAGENTD,VDICTRL,VDID,CLUSTERD,TCMGRD,TSMGR,DIAGD,FWSERVER daemon
```

#### 4.5 VDC 升级流程时序图

```mermaid
sequenceDiagram
    autonumber
    participant U as 升级触发
    participant I as install.sh
    participant P as apppre (前置检查)
    participant K as install_kernel
    participant S as install_system
    participant T as install_thirdparty
    participant A as install_application
    participant W as install_webui
    participant C as install_clients
    participant F as after_install/after_upgrade

    U->>I: 启动升级脚本
    I->>I: check_os_and_arch (检查系统/架构)
    I->>P: 执行前置检查
    P->>P: 磁盘空间检查 (PACKAGE_SIZE_G)
    P->>P: 防火墙/条件策略检查
    P->>P: LDAP 域后缀冲突检查
    P->>P: 版本兼容性检查
    P-->>I: 检查通过
    I->>I: getVersionType (获取版本类型)
    I->>I: stop_all (按依赖停止服务)
    Note over I: 停止 crond/prometheus_am_executor<br/>sangfor-*服务/集群组件/redis-exporter

    alt sangfor_v10 系统
        I->>K: 内核升级
        K->>K: 备份老内核
        K->>K: 解压 kernel.tar.gz/boot.tar.gz/kernel-module.tar.gz
        K-->>I: 内核升级完成
    end

    I->>S: 系统组件升级
    S->>S: 解压 system.tar.gz
    S->>S: 按 target_os 安装系统包与 rootfs
    S-->>I: 系统升级完成

    I->>T: 三方组件升级
    T->>T: 解压 thirdparty.tar.gz
    T->>T: 安装 opengauss/zhongfu 等三方组件
    T-->>I: 三方升级完成

    I->>A: 应用组件升级 (冷升级)
    A->>A: 解压 application.tar.gz
    A->>A: 执行 application/install.sh (冷升级避免动态库覆盖崩溃)
    A-->>I: 应用升级完成

    I->>W: 前端升级
    W->>W: 覆盖 sf/share/webui/html/web
    W-->>I: 前端升级完成

    I->>C: 客户端升级
    C->>C: 解压 extra.tar.gz 到根目录
    C-->>I: 客户端升级完成

    alt 首次安装
        I->>F: after_install
        F->>F: 覆盖默认配置
        F->>F: 写 appversion
        F->>F: 执行 cfgupdate 配置转换
        F->>F: 恢复出厂
    else 版本升级
        I->>F: after_upgrade
        F->>F: 仅做配置转换
    end

    F->>F: systemctl daemon-reload + sync
    F-->>U: 升级完成
```

#### 4.6 关键架构特点

- **微服务架构**：vdc-services 基于 zion 框架，采用 gRPC + grpc-gateway，每个服务有独立的日志/配置/进程
- **主从集群**：cluster 采用 Controller/Agent 架构，节点状态机驱动集群行为（Connecting→NotReady→Ready→Disconnected）
- **库复用**：linux-server 的 lib* 模块作为核心基础设施被多模块复用（libvdi 是核心库，被大部分模块依赖）
- **冷升级机制**：Upgrade 模块采用冷升级避免关键服务运行时动态库覆盖崩溃
- **多协议支持**：snmp (v1/v2c/v3)、HTTP/HTTPS、gRPC、LDAP、RADIUS、CMPP/SGIP/SMGP、Kerberos/GSSAPI、SSL/TLS (含国密)、DHCP、DNS、WOL 等多种协议

### 5. 端口约定（cluster/pkg/consts/consts.go）

```mermaid
graph TD
    subgraph CLUSTER_PORT[cluster 集群组件端口]
        CTRL[Controller API<br/>8850<br/>TLS 加密]
        MGR[Manager API<br/>8851<br/>集群管理]
        AGT[Agent<br/>8852<br/>节点代理]
        DNS_P[DNS<br/>8853<br/>集群 DNS]
        FSYNC[FullSync<br/>8854<br/>文件同步]
        RSYNC_P[Rsync<br/>8855<br/>底层 rsync]
    end

    subgraph VDC_PORT[VDC 业务端口]
        HTTP_P[443/8443<br/>HTTPS Web 控制台]
        SPICE[3128<br/>Spice 桌面协议]
        AGENTD_P[8866<br/>VDI Agent 接入]
        SNMP[161<br/>SNMP 代理]
        DHCP[67/68<br/>DHCP]
        DNS_V[53<br/>DNS 代理]
    end

    subgraph EXT_PORT[外部系统端口]
        HCI_P[443<br/>HCI 虚拟化]
        VTP_P[443<br/>VTP]
        SCP_P[443<br/>SCP 授权]
        IOM_P[443<br/>IOM 监控]
        LDAP_P[389/636<br/>LDAP/AD]
    end

    classDef clusterPort fill:#e7f5e9,stroke:#4caf50,stroke-width:1px
    classDef vdcPort fill:#c9e9f1,stroke:#3b86c4,stroke-width:1px
    classDef extPort fill:#fff8e1,stroke:#f39c12,stroke-width:1px

    class CTRL,MGR,AGT,DNS_P,FSYNC,RSYNC_P clusterPort
    class HTTP_P,SPICE,AGENTD_P,SNMP,DHCP,DNS_V vdcPort
    class HCI_P,VTP_P,SCP_P,IOM_P,LDAP_P extPort
```

- Controller: 8850 (TLS)
- Manager: 8851
- Agent: 8852
- DNS: 8853
- FullSync: 8854
- Rsync: 8855

### 6. 占位实现
- cluster/cmd/balancer、cluster/cmd/dns、cluster/cmd/tunclient、cluster/cmd/tunserver 当前仅返回 `not implented` 错误，为占位实现

### 7. 跨仓库依赖关系图

```mermaid
graph TB
    subgraph TT[test-tools]
        AGENTB[vdc-agent-benchmark]
        CLIBB[vdc-client-benchmark]
    end

    subgraph VS[vdc-services]
        ZION[zion 框架]
        AGENTD[agentd]
        OTHERS[其他 Go 微服务]
    end

    subgraph CL[cluster]
        CSERVER[cluster-server]
        CAGENT[cluster-agent]
        CFULL[cluster-fullsync]
        CLIBS[internal/pkg 库]
    end

    subgraph LS[linux-server]
        LSCODE[C/C++ 模块<br/>vdagentd/vdictrl/clusterd 等]
        LLIBS[lib* 核心库]
        CMAKELIB[libworkstation_rpc.so<br/>agentd 子模块生成]
    end

    subgraph EXT[外部系统]
        HCI_P[HCI 虚拟化]
        VTP_P[VTP]
        SCP_P[SCP 授权]
        IOM_P[IOM 监控]
        REDIS[(Redis)]
        OPENGAUSS[(OpenGauss)]
        LDAP_P[LDAP/AD]
    end

    AGENTB -->|模拟 Agent 连接| AGENTD
    CLIBB -->|模拟客户端连接| LS

    ZION -->|被引用| AGENTD
    ZION -->|被引用| OTHERS
    AGENTD -->|生成 libworkstation_rpc.so| CMAKELIB
    CMAKELIB -->|被 linux-server 链接| LSCODE

    CSERVER --> CLIBS
    CAGENT --> CLIBS
    CFULL --> CLIBS
    CSERVER -.->|gRPC| CAGENT

    VS -->|cloudmgrd| HCI_P
    VS -->|cloudmgrd| VTP_P
    VS -->|license_ng| SCP_P
    VS -->|iomproxyd| IOM_P
    VS -->|userd| LDAP_P
    VS -->|Redis 插件| REDIS
    VS -->|dbctl 迁移| OPENGAUSS

    LS -->|vdagentd| LSCODE
    LS -->|clusterd 同步| REDIS
    LS -->|libxsql ODBC| OPENGAUSS
    LS -->|libvdi 认证| LDAP_P

    classDef test fill:#fde8e8,stroke:#e74c3c,stroke-width:1px
    classDef vsc fill:#c9e9f1,stroke:#3b86c4,stroke-width:1px
    classDef cl fill:#e7f5e9,stroke:#4caf50,stroke-width:1px
    classDef lsc fill:#fff4e0,stroke:#ff9800,stroke-width:1px
    classDef ext fill:#fff8e1,stroke:#f39c12,stroke-width:1px

    class AGENTB,CLIBB test
    class ZION,AGENTD,OTHERS vsc
    class CSERVER,CAGENT,CFULL,CLIBS cl
    class LSCODE,LLIBS,CMAKELIB lsc
    class HCI_P,VTP_P,SCP_P,IOM_P,REDIS,OPENGAUSS,LDAP_P ext
```

### 8. linux-server 守护进程间依赖关系图

```mermaid
graph LR
    subgraph CORE_DAEMON[核心 VDI 守护进程]
        VDAGENTD[vdagentd<br/>VM Agent 接入]
        VDICTRL[vdictrl<br/>VDI 控制]
        VDID[vdid<br/>ID 服务]
        VDIUTIL[vdiutil<br/>VDI 工具]
        VMLOGINER[vmloginer<br/>VM 自动登录]
        VMP_WD[vmp_watchdog<br/>VMP 看门狗]
        VDANOTIFIER[vdagent-notifier<br/>Agent 通知]
    end

    subgraph CLUSTER_DAEMON[集群守护进程]
        CLUSTERD[clusterd<br/>集群核心]
        SESSION_SYNC[session_sync<br/>会话同步]
        TCSESSION_SYNC[tcsession_sync<br/>TC 会话同步]
        PRO_ONLINE[pro_online_cluster<br/>在线用户同步]
        SQL_SYNC[sql_sync<br/>SQL 同步]
        NODE_W[node_weight_ctl<br/>节点权重]
    end

    subgraph NET_DAEMON[网络/安全守护]
        DNSD[dnsd<br/>DNS 代理]
        DHCPS[dhcpserver<br/>DHCP]
        PROXY[proxy<br/>HTTP 代理]
        SCHANNEL[schannel<br/>安全通道]
        FWSERVER[fwserver<br/>防火墙]
        FWUPDATE[fwupdate<br/>防火墙更新]
        SSLNOTIFIER[sslnotifier<br/>SSL 通知]
        SCHEDULE[schedule<br/>调度服务]
    end

    subgraph TC_DAEMON[TC/终端守护]
        TCMGRD[tcmgrd<br/>TC 管理]
        TSMGR[tsmanager<br/>终端会话]
        DIAGD[diagd<br/>诊断]
        DCAGENT[dcagent<br/>数据中心代理]
    end

    subgraph SNMP_DAEMON[SNMP/告警守护]
        SNMPAGENT[snmpagent<br/>SNMP 代理]
        ALARM[alarmmailsnd<br/>告警邮件]
        SMS[sms_proxy/smssp<br/>短信服务]
    end

    subgraph WEB_DAEMON[Web/CGI 守护]
        BOA[boa_cluster<br/>Web 服务器]
        CGIS[CGI 程序<br/>login/svpn/sys]
        MODS[Apache 模块<br/>mod_twf/mod_ssl 等]
        CTRLWEB[ctrlsys_webagent<br/>Web Agent]
    end

    subgraph EDUCATION[教育版守护]
        EDUCOURSE[edu_coursed<br/>课程切换]
        EDUWAKE[edu_wakeup<br/>课程唤醒]
    end

    subgraph UPGRADE_DAEMON[升级/监控守护]
        UPDATEME[updateme<br/>升级工具]
        PROMON[ProcessMonitor<br/>进程监控]
        MLINE[MLineDetect<br/>多线路检测]
        MENU[menuconfigd<br/>配置菜单]
    end

    VDICTRL --> VDAGENTD
    VDICTRL --> VDID
    VDAGENTD --> VDANOTIFIER
    VDAGENTD --> CLUSTERD
    VMLOGINER --> VDAGENTD
    VMLOGINER --> VDICTRL
    VMP_WD --> CLUSTERD
    VDIUTIL --> CLUSTERD

    CLUSTERD --> SESSION_SYNC
    CLUSTERD --> PRO_ONLINE
    CLUSTERD --> NODE_W
    SESSION_SYNC --> TCSESSION_SYNC
    PRO_ONLINE --> SQL_SYNC

    SCHANNEL --> SSLNOTIFIER
    FWSERVER --> FWUPDATE
    DNSD --> DHCPS
    SCHEDULE --> CLUSTERD

    TCMGRD --> CLUSTERD
    TSMGR --> TCMGRD
    DIAGD --> TCMGRD
    DCAGENT --> TSMGR
    DCAGENT --> CLUSTERD

    SNMPAGENT --> CLUSTERD
    SNMPAGENT --> SSLNOTIFIER
    ALARM --> SSLNOTIFIER
    SMS --> SSLNOTIFIER

    BOA --> CGIS
    MODS --> CLUSTERD
    MODS --> TSMGR
    CTRLWEB --> CLUSTERD

    EDUWAKE --> EDUCOURSE
    EDUCOURSE --> CLUSTERD
    EDUCOURSE --> TCMGRD

    PROMON --> CLUSTERD
    UPDATEME --> CLUSTERD
    MLINE --> CLUSTERD

    classDef core fill:#c9e9f1,stroke:#3b86c4,stroke-width:2px
    classDef cluster fill:#e7f5e9,stroke:#4caf50,stroke-width:1px
    classDef net fill:#fff4e0,stroke:#ff9800,stroke-width:1px
    classDef tc fill:#f5e9f7,stroke:#9c27b0,stroke-width:1px
    classDef snmp fill:#fde8e8,stroke:#e74c3c,stroke-width:1px
    classDef web fill:#d4e8f8,stroke:#3498db,stroke-width:1px
    classDef edu fill:#fff8e1,stroke:#f39c12,stroke-width:1px
    classDef upg fill:#f5f5f5,stroke:#999,stroke-width:1px

    class VDAGENTD,VDICTRL,VDID,VDIUTIL,VMLOGINER,VMP_WD,VDANOTIFIER core
    class CLUSTERD,SESSION_SYNC,TCSESSION_SYNC,PRO_ONLINE,SQL_SYNC,NODE_W cluster
    class DNSD,DHCPS,PROXY,SCHANNEL,FWSERVER,FWUPDATE,SSLNOTIFIER,SCHEDULE net
    class TCMGRD,TSMGR,DIAGD,DCAGENT tc
    class SNMPAGENT,ALARM,SMS snmp
    class BOA,CGIS,MODS,CTRLWEB web
    class EDUCOURSE,EDUWAKE edu
    class UPDATEME,PROMON,MLINE,MENU upg
```

### 9. cluster 内部模块依赖关系图

```mermaid
graph TB
    subgraph CMD[cmd/ 可执行程序]
        AGENTCMD[agent]
        AGENTCLI[agentcli]
        BALANCER[balancer<br/>占位]
        CLI[cli]
        DNSCMD[dns<br/>占位]
        FULLSYNC[fullsync]
        SERVER[server]
        TUNCLIENT[tunclient<br/>占位]
        TUNSERVER[tunserver<br/>占位]
    end

    subgraph INTERNAL[internal/ 内部实现库]
        INT_AGENT[agent<br/>Agent 主流程+健康+采集+服务]
        INT_SERVER[server<br/>集群主流程+调度+节点管理]
        INT_FULLSYNC[fullsync<br/>sender/receiver+同步逻辑]
    end

    subgraph PKG[pkg/ 公共库]
        PKG_CLIENT[client<br/>gRPC 客户端]
        PKG_CONSTS[consts<br/>常量/端口]
        PKG_FSYNC[fsync<br/>同步选项]
        PKG_INOTIFY[inotify<br/>文件监听]
        PKG_NODE[node<br/>节点模型/legacy]
        PKG_UNIT[unit<br/>可调度服务]
        PKG_UTIL[util<br/>工具集]
    end

    subgraph UNITS[units/ 注册入口]
        UNITS_REG[units<br/>access+middleware 注册]
    end

    AGENTCMD --> INT_AGENT
    AGENTCLI --> INT_AGENT
    CLI --> INT_SERVER
    SERVER --> INT_SERVER
    FULLSYNC --> INT_FULLSYNC
    BALANCER -.占位.-> PKG_UTIL
    DNSCMD -.占位.-> PKG_UTIL
    TUNCLIENT -.占位.-> PKG_UTIL
    TUNSERVER -.占位.-> PKG_UTIL

    INT_AGENT --> PKG_CLIENT
    INT_AGENT --> PKG_CONSTS
    INT_AGENT --> PKG_NODE
    INT_AGENT --> PKG_UNIT
    INT_AGENT --> PKG_UTIL
    INT_AGENT --> PKG_INOTIFY

    INT_SERVER --> PKG_CLIENT
    INT_SERVER --> PKG_CONSTS
    INT_SERVER --> PKG_NODE
    INT_SERVER --> PKG_UNIT
    INT_SERVER --> PKG_UTIL

    INT_FULLSYNC --> PKG_FSYNC
    INT_FULLSYNC --> PKG_CONSTS
    INT_FULLSYNC --> PKG_UTIL

    UNITS_REG --> PKG_UNIT

    PKG_CLIENT --> PKG_CONSTS
    PKG_NODE --> PKG_UTIL
    PKG_UNIT --> PKG_NODE
    PKG_UNIT --> PKG_UTIL

    classDef cmd fill:#c9e9f1,stroke:#3b86c4,stroke-width:1px
    classDef internal fill:#e7f5e9,stroke:#4caf50,stroke-width:2px
    classDef pkg fill:#fff4e0,stroke:#ff9800,stroke-width:1px
    classDef units fill:#f5e9f7,stroke:#9c27b0,stroke-width:1px
    classDef placeholder fill:#f5f5f5,stroke:#999,stroke-dasharray: 5 5

    class AGENTCMD,AGENTCLI,CLI,SERVER,FULLSYNC cmd
    class BALANCER,DNSCMD,TUNCLIENT,TUNSERVER placeholder
    class INT_AGENT,INT_SERVER,INT_FULLSYNC internal
    class PKG_CLIENT,PKG_CONSTS,PKG_FSYNC,PKG_INOTIFY,PKG_NODE,PKG_UNIT,PKG_UTIL pkg
    class UNITS_REG units
```

### 10. linux-server lib* 库依赖关系详细图

```mermaid
graph BT
    subgraph BASE[基础层]
        LIBSSLSEC[(libsslsecurity.so<br/>加密)]
        LIBSSLBSE[(libsslbasefunc.so<br/>基础功能)]
        LIBLOG[(liblogcc.so<br/>日志接口)]
        LIBCONF[(libconf.so<br/>配置解析)]
        LIBI18N[(libi18n.so<br/>国际化)]
        LIBTOOL[(libtool<br/>cjson+jsoncpp)]
        LIBCSTR[(libcstring.so<br/>字符串)]
        LIBXML1[(libsinfor_xml.so<br/>XML 解析)]
        LIBXML2[(libgplatxml.so<br/>XML 解析 gplat)]
        LIBRWINI[(librwini.so<br/>INI 读写)]
        LIBIPCOMP[(libip_compatible.so<br/>IP 兼容)]
        LIBPKT[(libpacket.so<br/>抓包)]
        LIBLINUX[(liblinuxbase.so<br/>Linux 基础)]
        SODIUM[(libsodium<br/>现代密码学)]
    end

    subgraph CORE[核心层]
        LIBVDI[(libvdi.so<br/>VDI 核心库)]
    end

    subgraph DATA[数据访问层]
        LIBRDB[(librdb.so<br/>运行时DB)]
        LIBVDB[(libvdb.so<br/>VDI DB)]
        LIBTCRDB[(libtcrdb.so<br/>TC DB)]
        LIBCRDB[(libcrdb.so<br/>配置DB)]
        LIBWEBFS[(libwebfs.so<br/>Web 文件系统)]
        LIBXSQL[(libxsql.so<br/>SQL 客户端)]
        LIBCACHE[(libcache.so<br/>gRPC 缓存)]
    end

    subgraph CLUSTER_LIB[集群层]
        LIBCL[(libclusterd.so<br/>集群库)]
        LIBSESS[(libsession_client.so<br/>会话 SDK)]
        LIBRPC[(librpc_proxy.so<br/>gRPC 代理)]
        LIBRTWF[(librtwf.so<br/>远程应用)]
        LIBSHELL[(libshellproxy_gcs.so<br/>GCS 审计)]
    end

    subgraph POLICY_LAYER[策略/管理层]
        LIBPOL[(libpolicy.so<br/>策略匹配)]
        LIBCTRL[(libctrl.so<br/>权限控制)]
        LIBADMIN[(libadmin.so<br/>管理员)]
        LIBUSER[(libuser.so<br/>用户管理)]
        LIBATTK[(libattkdb.so<br/>防暴破)]
        LIBAPPSTR[(libappstore_client.so<br/>应用商店)]
        LIBIOMC[(libiom_client.so<br/>IOM 客户端)]
        LIBEDU[(libedu_course.so<br/>教育课程)]
        LIBTOGPLAT[(libtogplat.so<br/>平台配置)]
    end

    subgraph CGI_LIB[CGI/Web 层]
        LIBCGI[(libsslcgi.so<br/>SSL CGI)]
        LIBCGICMN[(libcgi_common.so<br/>CGI 公共)]
        LIBTINY[(libtinycgi.so<br/>轻量 CGI)]
    end

    LIBVDI --> LIBSSLSEC
    LIBVDI --> LIBSSLBSE
    LIBVDI --> LIBLOG
    LIBVDI --> LIBCONF
    LIBVDI --> LIBI18N
    LIBVDI --> LIBTOOL
    LIBVDI --> SODIUM

    LIBRDB --> LIBVDI
    LIBVDB --> LIBVDI
    LIBVDB --> LIBCL
    LIBTCRDB --> LIBVDI
    LIBCRDB --> LIBVDI
    LIBWEBFS --> LIBVDI
    LIBXSQL --> LIBSSLSEC
    LIBCACHE --> LIBVDI
    LIBCACHE --> LIBRPC

    LIBCL --> LIBVDI
    LIBCL --> LIBRDB
    LIBSESS --> LIBRPC
    LIBRPC --> LIBLOG
    LIBRPC --> LIBTOOL
    LIBRTWF --> LIBVDI
    LIBSHELL --> LIBCGI

    LIBPOL --> LIBVDI
    LIBPOL --> LIBRDB
    LIBPOL --> LIBVDB
    LIBPOL --> LIBCRDB
    LIBPOL --> LIBSESS
    LIBPOL --> LIBUSER
    LIBPOL --> LIBRPC
    LIBCTRL --> LIBVDI
    LIBCTRL --> LIBCL
    LIBADMIN --> LIBVDI
    LIBUSER --> LIBVDI
    LIBUSER --> LIBRDB
    LIBUSER --> LIBTCRDB
    LIBATTK --> LIBVDI
    LIBAPPSTR --> LIBXSQL
    LIBIOMC --> LIBRPC
    LIBEDU --> LIBVDI
    LIBEDU --> LIBTCRDB
    LIBTOGPLAT --> LIBLOG

    LIBCGI --> LIBVDI
    LIBCGI --> LIBATTK
    LIBCGI --> LIBCL
    LIBCGICMN --> LIBXML1
    LIBCGICMN --> LIBCL
    LIBTINY --> LIBXML1
    LIBTINY --> LIBADMIN

    classDef base fill:#f5f5f5,stroke:#999,stroke-width:1px
    classDef core fill:#f5e9f7,stroke:#9c27b0,stroke-width:2px
    classDef data fill:#d4e8f8,stroke:#3498db,stroke-width:1px
    classDef cluster fill:#e7f5e9,stroke:#4caf50,stroke-width:1px
    classDef policy fill:#fff4e0,stroke:#ff9800,stroke-width:1px
    classDef cgi fill:#c9e9f1,stroke:#3b86c4,stroke-width:1px

    class LIBSSLSEC,LIBSSLBSE,LIBLOG,LIBCONF,LIBI18N,LIBTOOL,LIBCSTR,LIBXML1,LIBXML2,LIBRWINI,LIBIPCOMP,LIBPKT,LIBLINUX,SODIUM base
    class LIBVDI core
    class LIBRDB,LIBVDB,LIBTCRDB,LIBCRDB,LIBWEBFS,LIBXSQL,LIBCACHE data
    class LIBCL,LIBSESS,LIBRPC,LIBRTWF,LIBSHELL cluster
    class LIBPOL,LIBCTRL,LIBADMIN,LIBUSER,LIBATTK,LIBAPPSTR,LIBIOMC,LIBEDU,LIBTOGPLAT policy
    class LIBCGI,LIBCGICMN,LIBTINY cgi
```

### 11. vdc-services cloudmgrd 与外部系统依赖图

```mermaid
graph LR
    subgraph VDC_SERVICES[vdc-services]
        CLOUDMGRD[cloudmgrd<br/>虚拟化适配层<br/>190+ RPC 接口]
        VMMGRD[vmmgrd]
        TPLMGRD[tplmgrd]
        APPSTACK[appstackmgrd]
        DFWMGRD[dfwmgrd]
        IOMPROXYD[iomproxyd]
        DESKTOPD[desktopd]
    end

    subgraph ADAPTER[cloudmgrd 内部适配器]
        HCI_ADAPTER[HCI Adapter]
        VTP_ADAPTER[VTP Adapter]
        SCP_ADAPTER[SCP Adapter]
        AKSK_LIB[AKSK 静态库]
    end

    subgraph EXTERNAL[外部系统]
        HCI[HCI 集群<br/>443]
        VTP[VTP 虚拟化平台<br/>443]
        SCP[SCP 授权系统<br/>443]
        VMP[VMP 虚拟机平台]
    end

    subgraph TASK[TASK 任务]
        TASK_ASYNC[Task_*<br/>异步任务接口]
        SYNC_API[同步 API]
    end

    CLOUDMGRD --> HCI_ADAPTER
    CLOUDMGRD --> VTP_ADAPTER
    CLOUDMGRD --> SCP_ADAPTER
    CLOUDMGRD --> AKSK_LIB

    HCI_ADAPTER --> HCI
    VTP_ADAPTER --> VTP
    SCP_ADAPTER --> SCP
    VTP_ADAPTER --> VMP

    VMMGRD -->|虚拟机操作| CLOUDMGRD
    TPLMGRD -->|模板操作| CLOUDMGRD
    APPSTACK -->|软件库 HCI 磁盘| CLOUDMGRD
    DFWMGRD -->|DFW VTP 映射| CLOUDMGRD
    IOMPROXYD -->|VTP 关联操作| CLOUDMGRD
    DESKTOPD -->|个人盘创建| CLOUDMGRD

    CLOUDMGRD --> TASK_ASYNC
    CLOUDMGRD --> SYNC_API

    classDef service fill:#c9e9f1,stroke:#3b86c4,stroke-width:1px
    classDef adapter fill:#e7f5e9,stroke:#4caf50,stroke-width:1px
    classDef external fill:#fff8e1,stroke:#f39c12,stroke-width:1px
    classDef task fill:#fff4e0,stroke:#ff9800,stroke-width:1px

    class CLOUDMGRD,VMMGRD,TPLMGRD,APPSTACK,DFWMGRD,IOMPROXYD,DESKTOPD service
    class HCI_ADAPTER,VTP_ADAPTER,SCP_ADAPTER,AKSK_LIB adapter
    class HCI,VTP,SCP,VMP external
    class TASK_ASYNC,SYNC_API task
```

### 12. Apache 模块与 CGI 依赖关系图

```mermaid
graph TB
    subgraph APACHE[Apache HTTP Server]
        HTTPD[httpd<br/>主进程]
    end

    subgraph MOD_CORE[核心 Apache 模块]
        MOD_SSLN[mod_ssl.so<br/>SSL/TLS + 国密]
        MOD_TWF[mod_twf.so<br/>TWF 集群框架]
        MOD_AUTHK[mod_auth_kerb.so<br/>Kerberos 认证]
    end

    subgraph MOD_SECURITY[安全/控制模块]
        MOD_BW[mod_bw.so<br/>带宽限制]
        MOD_HOST[mod_http_host_prevent.so<br/>Host 防护]
        MOD_REQT[mod_reqtimeout.so<br/>请求超时]
        MOD_UNIQ[mod_unique_id.so<br/>唯一 ID]
        MOD_STAY[mod_stay_trace.so<br/>驻留追踪]
    end

    subgraph MOD_VDI[VDI 业务模块]
        MOD_MVCON[mod_mvcon.so<br/>VM 连接控制]
        MOD_POR[mod_por_inject.so<br/>Portal 注入]
    end

    subgraph CGI[CGI 程序]
        LOGIN[login.cgi<br/>登录认证]
        SVPN[svpn.cgi<br/>SVPN 主 CGI]
        SYS[ssl_webui_sys.cgi<br/>系统管理]
        OCSP[ocsp_cgi.cgi<br/>OCSP 查询]
    end

    subgraph LIB_CGI[CGI 公共库]
        LIB_CGI1[libsslcgi.so]
        LIB_CGI2[libcgi_common.so]
        LIB_CGI3[libtinycgi.so]
    end

    subgraph LIB_BACK[后端库]
        LIB_VDI_B[(libvdi.so)]
        LIB_CL_B[(libclusterd.so)]
        LIB_SESS_B[(libsession_client.so)]
        LIB_CRDB_B[(libcrdb.so)]
        LIB_ATTK[(libattkdb.so)]
    end

    subgraph BACK_DAEMON[后端守护进程]
        CLUSTERD_B[clusterd]
        TSMGR_B[tsmanager]
        SESSION_SYNC_B[session_sync]
        REDIS_B[(Redis)]
    end

    HTTPD --> MOD_SSLN
    HTTPD --> MOD_TWF
    HTTPD --> MOD_AUTHK
    HTTPD --> MOD_BW
    HTTPD --> MOD_HOST
    HTTPD --> MOD_REQT
    HTTPD --> MOD_UNIQ
    HTTPD --> MOD_STAY
    HTTPD --> MOD_MVCON
    HTTPD --> MOD_POR

    HTTPD --> LOGIN
    HTTPD --> SVPN
    HTTPD --> SYS
    HTTPD --> OCSP

    LOGIN --> LIB_CGI1
    LOGIN --> LIB_CGI2
    SVPN --> LIB_CGI1
    SVPN --> LIB_CGI2
    SYS --> LIB_CGI1
    OCSP --> LIB_CGI2
    LIB_CGI3 --> LIB_CGI2

    LIB_CGI1 --> LIB_VDI_B
    LIB_CGI1 --> LIB_CL_B
    LIB_CGI1 --> LIB_ATTK
    LIB_CGI2 --> LIB_CL_B
    LIB_CGI2 --> LIB_CRDB_B

    MOD_TWF --> LIB_VDI_B
    MOD_TWF --> LIB_CL_B
    MOD_TWF --> LIB_SESS_B
    MOD_MVCON --> LIB_VDI_B
    MOD_MVCON --> TSMGR_B
    MOD_POR --> LIB_SESS_B
    MOD_STAY --> LIB_SESS_B
    MOD_SSLN --> LIB_VDI_B

    LIB_CL_B --> CLUSTERD_B
    LIB_SESS_B --> SESSION_SYNC_B
    LIB_CRDB_B --> REDIS_B
    LIB_CL_B --> REDIS_B

    classDef apache fill:#c9e9f1,stroke:#3b86c4,stroke-width:2px
    classDef modCore fill:#e7f5e9,stroke:#4caf50,stroke-width:1px
    classDef modSec fill:#fff4e0,stroke:#ff9800,stroke-width:1px
    classDef modVdi fill:#f5e9f7,stroke:#9c27b0,stroke-width:1px
    classDef cgi fill:#fde8e8,stroke:#e74c3c,stroke-width:1px
    classDef libCgi fill:#d4e8f8,stroke:#3498db,stroke-width:1px
    classDef libBack fill:#f5f5f5,stroke:#999,stroke-width:1px
    classDef backD fill:#fff8e1,stroke:#f39c12,stroke-width:1px

    class HTTPD apache
    class MOD_SSLN,MOD_TWF,MOD_AUTHK modCore
    class MOD_BW,MOD_HOST,MOD_REQT,MOD_UNIQ,MOD_STAY modSec
    class MOD_MVCON,MOD_POR modVdi
    class LOGIN,SVPN,SYS,OCSP cgi
    class LIB_CGI1,LIB_CGI2,LIB_CGI3 libCgi
    class LIB_VDI_B,LIB_CL_B,LIB_SESS_B,LIB_CRDB_B,LIB_ATTK libBack
    class CLUSTERD_B,TSMGR_B,SESSION_SYNC_B,REDIS_B backD
```

### 13. 工具与命令行工具依赖图

```mermaid
graph TB
    subgraph CLI_TOOLS[命令行工具]
        DNSC[dnsdclient]
        FWUPD[fwupdate]
        NODE_W[node_weight_ctl]
        NODE_T[node_tool]
        VDIUTIL[vdiutil]
        TCMGU[tcmgrutil]
        TSUTIL[tsutil]
        VDIUTIL_T[vdid-tool]
        LOGTOOL[logtool]
        RWINI[rwini]
        QDBCONF[qdbconf]
        SCAN[scancpu]
        UPDPWD[updpwdcheck]
    end

    subgraph CONVERT_TOOLS[转换/生成工具]
        BUILDC[buildconf]
        CNVDATA[convert_data]
        CRT2DAT[crt2dat]
        GETCERT[getcertoid]
        MAKECERT[makecert]
        TPLCONV[tpl_conv]
        LZO[lzo_compress]
        SQLCOPY[sqlite3_copy]
    end

    subgraph ADMIN_TOOLS[管理工具]
        IMPORT[importldap]
        APPLK_UP[applocker_update]
        APPLK_U[applocker_util]
        CHECK_DU[check_disable_user]
        GETCL[getclusinfo]
        GETSEC[getsecpolicydcdata]
    end

    subgraph MONITOR_TOOLS[监控/告警工具]
        ARPN[arpnotify]
        MLINE[MLineDetect]
        PROM[ProcessMonitor]
        ALARM[alarmmail]
        SMS_SND[sms_sender]
        TESTM[testmailsnd]
    end

    subgraph EDU_TOOLS[教育版工具]
        EDUC[edu_coursed]
        EDUCW[edu_wakeup]
    end

    subgraph NET_TOOLS[网络工具]
        WOL[wakeonlan]
        FTPB[ftpautobackup]
    end

    subgraph UPG_TOOLS[升级/登录工具]
        UPD[updateme]
        LIBLOGIN[liblogin_manager.so]
    end

    subgraph CORE_LIB[核心库]
        LIBVDI_T[(libvdi.so)]
        LIBCL_T[(libclusterd.so)]
        LIBSSL_T[(libsslsecurity.so)]
        LIBLOG_T[(liblogcc.so)]
        LIBTCD[(libtcrdb.so)]
        LIBRDB_T[(librdb.so)]
    end

    subgraph DAEMON[守护进程]
        DNSD_D[dnsd]
        FWS_D[fwserver]
        CLUSTERD_D[clusterd]
        TCMGRD_D[tcmgrd]
        TSMGR_D[tsmanager]
        EDUC_D[edu_coursed]
        SSLN_D[sslnotifier]
    end

    DNSC --> DNSD_D
    FWUPD --> FWS_D
    NODE_W --> CLUSTERD_D
    VDIUTIL --> LIBVDI_T
    VDIUTIL --> LIBCL_T
    VDIUTIL --> LIBSSL_T
    TCMGU --> LIBTCD
    TCMGU --> TCMGRD_D
    TSUTIL --> TSMGR_D
    VDIUTIL_T --> LIBVDI_T

    BUILDC --> LIBLOG_T
    CNVDATA --> LIBVDI_T
    CRT2DAT --> LIBSSL_T
    GETCERT --> LIBSSL_T
    MAKECERT --> LIBSSL_T

    IMPORT --> LIBVDI_T
    APPLK_UP --> LIBVDI_T
    CHECK_DU --> LIBRDB_T
    CHECK_DU --> CLUSTERD_D
    GETCL --> CLUSTERD_D
    GETSEC --> LIBVDI_T

    ARPN --> CLUSTERD_D
    MLINE --> CLUSTERD_D
    PROM --> CLUSTERD_D
    ALARM --> SSLN_D
    SMS_SND --> LIBVDI_T
    TESTM --> LIBVDI_T

    EDUC --> LIBVDI_T
    EDUC --> EDUC_D
    EDUCW --> EDUC_D

    WOL --> LIBVDI_T
    UPD --> LIBVDI_T
    UPD --> LIBLOGIN

    classDef cli fill:#c9e9f1,stroke:#3b86c4,stroke-width:1px
    classDef convert fill:#fff4e0,stroke:#ff9800,stroke-width:1px
    classDef admin fill:#f5e9f7,stroke:#9c27b0,stroke-width:1px
    classDef monitor fill:#fde8e8,stroke:#e74c3c,stroke-width:1px
    classDef edu fill:#fff8e1,stroke:#f39c12,stroke-width:1px
    classDef net fill:#d4e8f8,stroke:#3498db,stroke-width:1px
    classDef upg fill:#e7f5e9,stroke:#4caf50,stroke-width:1px
    classDef lib fill:#f5f5f5,stroke:#999,stroke-width:1px
    classDef daemon fill:#fff8e1,stroke:#f39c12,stroke-width:1px

    class DNSC,FWUPD,NODE_W,NODE_T,VDIUTIL,TCMGU,TSUTIL,VDIUTIL_T,LOGTOOL,RWINI,QDBCONF,SCAN,UPDPWD cli
    class BUILDC,CNVDATA,CRT2DAT,GETCERT,MAKECERT,TPLCONV,LZO,SQLCOPY convert
    class IMPORT,APPLK_UP,APPLK_U,CHECK_DU,GETCL,GETSEC admin
    class ARPN,MLINE,PROM,ALARM,SMS_SND,TESTM monitor
    class EDUC,EDUCW edu
    class WOL,FTPB net
    class UPD,LIBLOGIN upg
    class LIBVDI_T,LIBCL_T,LIBSSL_T,LIBLOG_T,LIBTCD,LIBRDB_T lib
    class DNSD_D,FWS_D,CLUSTERD_D,TCMGRD_D,TSMGR_D,EDUC_D,SSLN_D daemon
```

### 14. 关键数据流：集群同步数据流

```mermaid
sequenceDiagram
    autonumber
    participant U as 用户操作
    participant CLI as cluster-cli
    participant MGR as cluster-server<br/>(Manager 8851)
    participant AGT as cluster-agent<br/>(8852)
    participant SYS as systemd
    participant FS as cluster-fullsync<br/>(8854)
    participant RSYNC as rsync<br/>(8855)
    participant REDIS as Redis

    U->>CLI: cluster sync --from /sf/data/...
    CLI->>MGR: gRPC Sync(from/to/options)
    MGR->>MGR: 校验请求 + 节点鉴权
    MGR->>AGT: Dispatch Sync Action (目标节点)
    AGT->>AGT: Executor 入队 (命名队列)
    AGT->>AGT: 执行 rsync 命令
    AGT->>RSYNC: rsync -az --delete src dst
    RSYNC-->>AGT: stdout/stderr/code
    AGT->>MGR: 上报任务状态 (done/failed)
    MGR->>CLI: 返回 Sync Result
    CLI-->>U: 显示同步结果

    Note over FS,RSYNC: 文件整体同步 (定时)
    FS->>FS: Sender 定时(3分钟) 触发差异检测
    FS->>FS: 通过 rsync --dry-run 计算差异
    FS->>FS: 存在差异则触发接收端同步
    FS->>RSYNC: rsync 实际同步文件
    RSYNC-->>FS: 同步完成
    FS->>FS: 执行配置的后续操作命令

    Note over MGR,REDIS: 数据同步通道
    MGR->>REDIS: 集群状态/节点信息写入
    AGT->>REDIS: 节点健康/指标写入
    MGR->>MGR: 通过 Redis 共享集群状态
```

### 15. 关键数据流：tcmgr 连接（TC 终端接入）

```mermaid
sequenceDiagram
    autonumber
    participant TC as TC 瘦终端
    participant MOD as mod_mvcon / mod_twf<br/>(Apache)
    participant TSMGR as tsmanager
    participant TCMGRD as tcmgrd
    participant CLUSTERD as clusterd
    participant SESS as session_sync
    participant REDIS as Redis(TCRDB)
    participant VDIC as vdictrl
    participant VDA as vdagentd
    participant VM as 虚拟机

    TC->>MOD: HTTP 请求接入虚拟桌面
    MOD->>MOD: 解析会话 Cookie/Token
    MOD->>TSMGR: 路由到 tsmanager
    TSMGR->>TCMGRD: 查询 TC 设备状态
    TCMGRD->>REDIS: 读取 TC 共享内存(tcrdb)
    REDIS-->>TCMGRD: 返回 TC 信息
    TCMGRD-->>TSMGR: TC 状态 ready
    TSMGR->>VDIC: 请求 VM 连接信息
    VDIC->>VDA: 查询 VM Agent 状态
    VDA->>VM: 心跳检查
    VM-->>VDA: 心跳响应
    VDA-->>VDIC: VM 在线
    VDIC-->>TSMGR: 返回 Spice IP/Port/密钥
    TSMGR->>CLUSTERD: 上报会话接入
    CLUSTERD->>SESS: 多播会话同步
    SESS->>SESS: TCP/Multicast 同步到其他节点
    TSMGR-->>MOD: 接入信息
    MOD-->>TC: 302 重定向到 Spice 接入点
    TC->>VM: Spice 协议直接连接 (3128)
    VM-->>TC: 桌面图像流

    Note over TCMGRD,REDIS: tcmgrd 通过共享内存维护 TC 会话
    Note over CLUSTERD,SESS: 集群会话状态实时同步
```

### 16. 关键数据流：timequery 连接（集群时间查询）

```mermaid
sequenceDiagram
    autonumber
    participant AGT as cluster-agent
    participant MGR as cluster-server<br/>(Manager 8851)
    participant CTRL as cluster-server<br/>(Controller 8850)
    participant NTP as NTP/系统时钟
    participant CLI as cluster-cli
    participant SYS as 各节点 systemd

    loop 每 30 分钟
        AGT->>MGR: QueryDatetime RPC
        MGR->>MGR: 读取主控系统时间
        MGR-->>AGT: 返回主控时间/时区
        AGT->>AGT: 计算时间偏差
        alt 偏差超过阈值
            AGT->>NTP: settimeofday + 设置时区
            AGT->>SYS: 通知 timectld 同步
            Note over AGT: 记录时间同步日志
        end
    end

    CLI->>MGR: cluster date set --time "2026-07-03 10:00:00"
    MGR->>MGR: 校验时间格式
    MGR->>CTRL: UpdateDatetime (Controller API)
    CTRL->>CTRL: 更新主控本地时间
    CTRL->>CTRL: 重置所有节点注册时间
    CTRL->>AGT: 广播 UpdateDatetime 通知
    AGT->>NTP: settimeofday 同步本地时间
    AGT-->>CTRL: 上报时间同步结果
    CTRL-->>MGR: 时间设置完成
    MGR-->>CLI: 返回成功

    Note over AGT,MGR: 时间同步用于保证集群节点<br/>日志时间一致、调度时间一致、<br/>证书有效性判断一致
```

### 17. 关键数据流：客户端认证流程

```mermaid
sequenceDiagram
    autonumber
    participant U as 用户终端
    participant MOD as mod_twf<br/>(Apache)
    participant LOGIN as login.cgi
    participant ATTK as libattkdb
    participant AD as LDAP/AD
    participant USERD as userd
    participant LIC as license_ng
    participant POL as policymgrd
    participant ATRUST as Atrust 零信任
    participant SESS as session_sync
    participant VDIC as vdictrl

    U->>MOD: POST /login (用户名/密码)
    MOD->>LOGIN: 路由到 login.cgi
    LOGIN->>ATTK: 检查登录失败计数/锁定状态
    ATTK-->>LOGIN: 未锁定
    LOGIN->>AD: LDAP 认证 (主)
    alt LDAP 主认证成功
        AD-->>LOGIN: 认证通过
    else LDAP 失败
        LOGIN->>ATTK: 记录失败计数
        ATTK->>ATTK: 触发图形验证码/锁定
        LOGIN-->>MOD: 401 认证失败
        MOD-->>U: 返回错误页
    end
    LOGIN->>USERD: Login(user, source=LDAP)
    USERD->>USERD: 预创建会话 ID
    USERD->>LIC: Apply 授权占用
    LIC->>LIC: 检查授权池/类型
    LIC-->>USERD: 返回授权 Token
    USERD->>POL: 同步策略上下文
    POL->>ATRUST: ATrustPolicyCheckSync (零信任)
    ATRUST-->>POL: 策略检测结果
    POL->>POL: SyncVMRelateConditionPolicy<br/>(虚拟机条件策略)
    USERD->>SESS: 会话状态写入
    SESS->>SESS: 集群同步会话
    USERD->>VDIC: 关联用户虚拟机
    USERD-->>LOGIN: 返回会话 Token
    LOGIN->>MOD: 写 Cookie (session_key)
    MOD-->>U: 302 重定向到桌面列表
    U->>MOD: GET /desktops (Cookie 鉴权)
    MOD->>USERD: KeepAlive 会话保活
    USERD-->>MOD: 会话有效
    MOD-->>U: 返回桌面列表
```

### 18. 关键数据流：集群切换（主节点故障切换）

```mermaid
sequenceDiagram
    autonumber
    participant OLD as 老主节点<br/>(Director)
    participant NEW as 新主节点<br/>(原 RealServer)
    participant AGT as cluster-agent
    participant CLD as clusterd (老)
    participant SESS as session_sync
    participant IPVS as IPVS 负载均衡
    participant SSLN as sslnotifier
    participant NODE_W as node_weight_ctl
    participant USER as 用户终端

    Note over OLD: 主节点故障/宕机

    OLD--xAGT: 心跳停止
    AGT->>AGT: 心跳超时(5s) 触发状态迁移
    AGT->>NEW: Connecting (重新注册)
    NEW->>NEW: 校验密钥/版本/设备配置
    NEW-->>AGT: 注册成功，分配 Token

    AGT->>NEW: NotReady → Ready 状态迁移
    NEW->>NEW: 检测老 Director 离线
    NEW->>NEW: 触发主节点选举

    loop 老集群 clusterd 角色检测
        CLD->>CLD: 通过 sf/sbin/getClusterdInfo<br/>检测角色
        CLD-->>NEW: 节点为 RealServer/Director
    end

    alt 老集群环境
        NEW->>CLD: 触发 director 切换
        CLD->>IPVS: 调整 IPVS 规则
        CLD->>NODE_W: 老主节点权重设为 1 (服务降级)
        CLD->>NODE_W: 新主节点权重恢复正常
        NODE_W->>IPVS: 更新 IPVS 权重
    end

    NEW->>SESS: 接管会话同步职责
    SESS->>SESS: 从 Redis 读取最后会话状态
    SESS->>SESS: 集群会话状态恢复

    NEW->>SSLN: 通知网关状态变化
    SSLN->>SSLN: Redis 发布网关变更事件
    SSLN-->>USER: 客户端感知切换

    USER->>IPVS: 请求重连
    IPVS->>NEW: 转发到新主节点
    NEW-->>USER: 服务正常

    Note over OLD,NEW: 切换过程对用户透明<br/>依赖 IPVS + 集群会话同步
```

### 19. 关键数据流：虚拟机状态查询

```mermaid
sequenceDiagram
    autonumber
    participant U as Web 控制台/CLI
    participant MOD as mod_twf / Apache
    participant VMM as vmmgrd
    participant CLOUD as cloudmgrd
    participant VTP as VTP 虚拟化平台
    participant CACHE as libcache
    participant VDA as vdagentd
    participant VDIC as vdictrl
    participant REDIS as Redis
    participant DB as OpenGauss

    U->>MOD: GET /api/vms?vm_id=xxx
    MOD->>VMM: Query(vm_id)
    VMM->>CACHE: 查询本地缓存
    alt 缓存命中
        CACHE-->>VMM: 返回缓存数据
    else 缓存未命中
        VMM->>CLOUD: GetVMConfig(vm_id)
        CLOUD->>VTP: gRPC 请求 VM 配置
        VTP-->>CLOUD: 返回 VM 详情(CPU/内存/磁盘/网络)
        CLOUD-->>VMM: 返回 VM 配置
        VMM->>CACHE: 更新本地缓存
    end

    VMM->>VDA: 查询 VM Agent 心跳状态
    VDA->>VDA: 检查 Agent 连接池
    VDA-->>VMM: 返回 Agent 状态(online/offline)

    VMM->>VDIC: 查询 VM 运行时状态
    VDIC->>REDIS: 读取 vmruntime_cache
    REDIS-->>VDIC: 返回运行时数据(接入用户/会话)
    VDIC-->>VMM: 返回 VM 运行时状态

    VMM->>DB: 查询 VM 持久化数据
    DB-->>VMM: 返回 VM 数据库记录

    VMM->>VMM: 合并配置/Agent/运行时/DB 数据
    VMM-->>MOD: 返回完整 VM 状态
    MOD-->>U: JSON 响应

    Note over VMM,CACHE: 多级缓存提高查询性能<br/>减少对 VTP 的访问压力
    Note over VDA,VDA: Agent 心跳判断 VM 是否在线
    Note over VDIC,REDIS: 运行时状态实时更新<br/>支持集群故障切换
```

### 20. 关键数据流：综合数据流图

```mermaid
graph TB
    subgraph CLIENT[客户端]
        TC_TERM[TC 瘦终端]
        PC_CLI[PC 客户端]
        WEB_CLI[Web 浏览器]
    end

    subgraph VDC_ACCESS[VDC 接入层]
        APACHE_MOD[Apache + mod_twf<br/>mod_ssl/mod_mvcon]
        CGI_LOGIN[login.cgi<br/>认证入口]
    end

    subgraph VDC_CTRL[VDC 控制层]
        USERD[userd<br/>会话管理]
        VMMGRD_CTRL[vmmgrd<br/>虚拟机管理]
        DESKTOPD_CTRL[desktopd<br/>桌面接入]
        CLOUDMGRD_CTRL[cloudmgrd<br/>虚拟化适配]
        LICENSE_NG_CTRL[license_ng<br/>授权]
        POLICYMGRD_CTRL[policymgrd<br/>策略管理]
    end

    subgraph VDC_LEGACY[VDC 传统层]
        VDAGENTD_LEG[vdagentd<br/>VM Agent 接入]
        VDICTRL_LEG[vdictrl<br/>VDI 控制]
        TSMGR_LEG[tsmanager<br/>终端会话]
        TCMGRD_LEG[tcmgrd<br/>TC 管理]
        DIAGD_LEG[diagd<br/>诊断]
    end

    subgraph VDC_CLUSTER[VDC 集群层]
        CLUSTERD_LEG[clusterd<br/>老集群核心]
        CSERVER_NEW[cluster-server<br/>新集群主控]
        CAGENT_NEW[cluster-agent<br/>新集群代理]
        SESSION_SYNC[session_sync<br/>会话同步]
    end

    subgraph VDC_DATA[VDC 数据层]
        REDIS[(Redis<br/>会话/运行时)]
        OPENGAUSS[(OpenGauss<br/>持久化)]
        RDB[(RDB 共享内存<br/>运行时DB)]
    end

    subgraph EXT_SYS[外部系统]
        HCI[HCI 集群]
        VTP[VTP]
        AD[LDAP/AD]
        IOM[IOM]
        ATRUST[Atrust 零信任]
    end

    subgraph VM[虚拟机]
        VM_AGENT[VM Agent]
        VM_OS[虚拟机 OS]
    end

    TC_TERM -->|HTTP| APACHE_MOD
    PC_CLI -->|Spice 3128| VM_OS
    WEB_CLI -->|HTTPS 443| APACHE_MOD

    APACHE_MOD --> CGI_LOGIN
    CGI_LOGIN --> USERD
    APACHE_MOD --> TSMGR_LEG
    APACHE_MOD --> DESKTOPD_CTRL

    USERD --> LICENSE_NG_CTRL
    USERD --> POLICYMGRD_CTRL
    USERD --> VMMGRD_CTRL
    USERD --> AD
    POLICYMGRD_CTRL --> ATRUST

    VMMGRD_CTRL --> CLOUDMGRD_CTRL
    DESKTOPD_CTRL --> VMMGRD_CTRL
    DESKTOPD_CTRL --> CLOUDMGRD_CTRL

    CLOUDMGRD_CTRL --> HCI
    CLOUDMGRD_CTRL --> VTP

    VDAGENTD_LEG --> VM_AGENT
    VDICTRL_LEG --> VDAGENTD_LEG
    VDICTRL_LEG --> VMMGRD_CTRL
    TSMGR_LEG --> TCMGRD_LEG
    TSMGR_LEG --> VDICTRL_LEG
    DIAGD_LEG --> VM_AGENT

    CSERVER_NEW --> CAGENT_NEW
    CAGENT_NEW --> CLUSTERD_LEG

    CLUSTERD_LEG --> SESSION_SYNC
    CLUSTERD_LEG --> REDIS
    SESSION_SYNC --> REDIS

    VDICTRL_LEG --> REDIS
    VDICTRL_LEG --> RDB
    USERD --> REDIS
    VMMGRD_CTRL --> OPENGAUSS

    VM_AGENT -->|心跳| VDAGENTD_LEG
    VM_AGENT -->|Spice| PC_CLI

    classDef client fill:#fde8e8,stroke:#e74c3c,stroke-width:1px
    classDef access fill:#c9e9f1,stroke:#3b86c4,stroke-width:1px
    classDef ctrl fill:#e7f5e9,stroke:#4caf50,stroke-width:1px
    classDef legacy fill:#fff4e0,stroke:#ff9800,stroke-width:1px
    classDef cluster fill:#d4e8f8,stroke:#3498db,stroke-width:1px
    classDef data fill:#f5e9f7,stroke:#9c27b0,stroke-width:1px
    classDef ext fill:#fff8e1,stroke:#f39c12,stroke-width:1px
    classDef vm fill:#f5f5f5,stroke:#999,stroke-width:1px

    class TC_TERM,PC_CLI,WEB_CLI client
    class APACHE_MOD,CGI_LOGIN access
    class USERD,VMMGRD_CTRL,DESKTOPD_CTRL,CLOUDMGRD_CTRL,LICENSE_NG_CTRL,POLICYMGRD_CTRL ctrl
    class VDAGENTD_LEG,VDICTRL_LEG,TSMGR_LEG,TCMGRD_LEG,DIAGD_LEG legacy
    class CLUSTERD_LEG,CSERVER_NEW,CAGENT_NEW,SESSION_SYNC cluster
    class REDIS,OPENGAUSS,RDB data
    class HCI,VTP,AD,IOM,ATRUST ext
    class VM_AGENT,VM_OS vm
```

---

### 数据流图说明

| 图表编号 | 数据流名称 | 描述 | 关键组件 |
|--------|----------|------|---------|
| 14 | 集群同步 | cluster-cli/cluster-server/cluster-agent/rsync 之间的文件同步流程，含整体同步的定时检测机制 | cluster-cli, cluster-server, cluster-agent, cluster-fullsync, rsync, Redis |
| 15 | tcmgr 连接 | TC 终端通过 Apache → tsmanager → tcmgrd 接入虚拟桌面的完整链路 | mod_mvcon, tsmanager, tcmgrd, vdictrl, vdagentd, session_sync, Redis |
| 16 | timequery 连接 | 集群节点间时间同步的定时查询与主动设置流程 | cluster-agent, cluster-server, NTP, systemd |
| 17 | 客户端认证 | 用户登录认证的完整流程，含 LDAP/防暴破/授权/零信任策略/会话同步 | login.cgi, libattkdb, LDAP/AD, userd, license_ng, policymgrd, Atrust |
| 18 | 集群切换 | 主节点故障时的切换流程，含 clusterd 老集群角色检测、IPVS 权重调整、会话同步恢复 | cluster-server, cluster-agent, clusterd, IPVS, node_weight_ctl, sslnotifier |
| 19 | 虚拟机状态查询 | Web/CLI 查询 VM 状态的多级缓存+多源数据合并流程 | vmmgrd, cloudmgrd, libcache, vdagentd, vdictrl, Redis, OpenGauss, VTP |
| 20 | 综合数据流 | VDC 整体数据流图，覆盖客户端/接入层/控制层/传统层/集群层/数据层/外部系统/虚拟机 | 全部主要组件 |


## 日志结构

### 日志格式说明

### 系统日志
| 系统日志 | 内核日志 | cpu消耗数据 | 内存消耗数据 | 升级日志 |
|--------|----------|--------|--------|--------|
| kern | kern |  |  |  |

### 日志目录结构

** 各模块的日志通常在/sf/log/${module}/下，但是也有一部分日志中集中在/sf/log/daemon/system/${日期}.sq3里 **

```
.
├── app
│   └── appversion
├── etc
│   └── runtime
│       ├── clusterd # 集群的运行时日志
│       │   └── log
│       └── iptun
├── sf
│   └── log
│       ├── agentd # 工作站，物理PC服务的日志目录
│       │   ├── agentd.log 
│       │   ├── grpc.log
│       │   └── zion.log
│       ├── alarm  # 告警日志目录
│       │   ├── alarm.log
│       │   ├── alarm.log.1.gz
│       │   └── alarm.sq3
│       ├── appstackmgrd # 软件分发服务日志目录
│       │   ├── appstackmgrd.log # 软件分发服务日志
│       │   ├── grpc.log
│       │   ├── task.log
│       │   └── zion.log
│       ├── blackbox # 黑匣子日志目录
│       │   ├── 20260608.tgz # 20260608黑匣子归档
│       │   ├── 20260609 # 20260609黑匣子归档
│       │   └── today # 黑匣子今日目录
│       │       ├── arp
│       │       ├── cluster
│       │       ├── cluster_exec
│       │       ├── cluster_node
│       │       ├── cluster_service
│       │       ├── cpu
│       │       ├── df_inode
│       │       ├── df_size
│       │       ├── dmesg
│       │       ├── free
│       │       ├── hosts
│       │       ├── ifconfig
│       │       ├── interrupts
│       │       ├── iostat
│       │       ├── ipcs
│       │       ├── iptables_filter
│       │       ├── iptables_nat
│       │       ├── meminfo
│       │       ├── mount
│       │       ├── mpstat
│       │       ├── opengauss
│       │       ├── pidstat_cpu
│       │       ├── pidstat_io
│       │       ├── pidstat_mem
│       │       ├── pidstat_swch
│       │       ├── ps
│       │       ├── pstree
│       │       ├── route
│       │       ├── sar_net
│       │       ├── slabinfo
│       │       ├── slabtop
│       │       ├── softirqs
│       │       ├── top_cpu
│       │       ├── top_mem
│       │       ├── uptime
│       │       ├── vmstat
│       │       ├── vtp_status
│       │       ├── who
│       │       └── zoneinfo
│       ├── boa # BOA 服务日志目录
│       │   ├── boa.log
│       │   ├── boa.log.1.gz
│       │   ├── boa.log.2.gz
│       │   ├── login.log
│       │   ├── login.log.1.gz
│       │   └── upload_appstore_file.log
│       ├── bugreport # 程序异常崩溃日志目录
│       │   ├── bak # 下述new中mv过来的日志
│       │   └── new
│       │       ├── BLOCK-___g_d.txt
│       │       ├── dcagent.txt
│       │       ├── proxyworker.txt
│       │       ├── pts-proxyworker-1
│       │       ├── pts-schannel-client
│       │       ├── schannel-client.txt
│       │       ├── schannel-server.txt
│       │       ├── schedule.txt
│       │       ├── sslnotifier.txt
│       │       ├── tcmgrd_self_monitor.txt
│       │       ├── tcmgrd.txt
│       │       ├── tsmanager.txt
│       │       └── vdagentd.txt
│       ├── cloudmgrd  # HCI/SCP/其他第三方云管理服务日志目录
│       │   ├── aksk
│       │   │   └── log
│       │   │       └── 20260609-000011.log
│       │   ├── cloudmgrd_error.log
│       │   ├── cloudmgrd_error.log-20260609-1780958101.gz
│       │   ├── cloudmgrd.log
│       │   ├── grpc.log
│       │   ├── stack.log
│       │   ├── task.log
│       │   ├── tpllayerapi.log
│       │   ├── tpllayermgr.log
│       │   └── zion.log
│       ├── cluster
│       │   ├── agent # 集群 rcserver日志目录
│       │   │   ├── agent.log
│       │   │   ├── api-agent1.log.gz
│       │   │   ├── api-agent.log
│       │   │   ├── health1.log.gz
│       │   │   ├── health.log
│       │   │   └── zion.log
│       │   ├── fullsync  # 集群 Server 日志目录
│       │   ├── file_sync.log # 文件同步日志
│       │   └── server # 集群 Server 日志目录
│       │       ├── api-manager1.log.gz
│       │       ├── api-manager.log
│       │       ├── api-server1.log.gz
│       │       ├── api-server.log
│       │       ├── scheduler1.log.gz
│       │       ├── scheduler.log
│       │       ├── server.log
│       │       └── zion.log
│       ├── clusterd
│       │   └── clusterd.log # 集群服务日志
│       ├── cron # 定时任务日志目录
│       │   ├── blackbox.log
│       │   ├── check_alarm_system.log
│       │   ├── check_hci_account.log
│       │   ├── coredump_clear.log
│       │   ├── hids.log
│       │   ├── logcenter.log
│       │   ├── logcenter.log.1.gz
│       │   ├── openguass_routine_maintenance.log
│       │   ├── rmseclog.log
│       │   ├── rotate_opengauss_log.log
│       │   ├── rotate_sqlite_log.log
│       │   ├── rotate_sqlite_log.log.1.gz
│       │   ├── rotate_sqlite_log.log.2.gz
│       │   ├── rtc_sync.log
│       │   ├── rtc_sync.log.1.gz
│       │   ├── rtc_sync.log.2.gz
│       │   ├── sysctl_conf_check.log
│       │   ├── vdi_session_clear.log
│       │   ├── vdi_session_clear.log.1.gz
│       │   ├── vdi_session_clear.log.2.gz
│       │   └── vmexpansion_clean.log
│       ├── daemon # VDI相关的核心服务日志会写到这里
│       │   ├── customize.log
│       │   ├── customize.log.1.gz
│       │   ├── customize.log.2.gz
│       │   ├── service # 服务日志，一些关键的业务动作会记录在这里
│       │   │   ├── 20260607.sq3.gz
│       │   │   ├── 20260608.sq3
│       │   │   ├── 20260609.sq3
│       │   │   └── today.sq3
│       │   └── system # VDI通用的日志路径，汇总了一些C/C++模块的日志，也记录了Golang超过了INFO级别的日志，很关键的日志
│       │       ├── 20260607.sq3.1.gz #  # 20260608的系统日志备份压缩文件
│       │       ├── 20260607.sq3.gz # 20260607的系统日志压缩文件
│       │       ├── 20260608.sq3   # 20260608的系统日志
│       │       ├── 20260608.sq3.1 # 20260608的系统日志备份文件
│       │       └── today.sq3   # 今天的系统日志
│       ├── desktopd # 桌面管理服务日志目录
│       │   ├── desktopd.log # 桌面管理服务日志
│       │   ├── grpc.log
│       │   ├── task.log
│       │   └── zion.log
│       ├── dfwmgrd # 分布式防火墙管理服务日志目录
│       │   ├── dfwmgrd_error.log # 防火墙管理服务错误日志
│       │   ├── dfwmgrd.log # 防火墙管理服务日志
│       │   ├── grpc.log
│       │   └── zion.log
│       ├── httpd # httpd服务日志目录
│       │   ├── access_log # httpd服务访问日志
│       │   ├── error_log  # httpd服务错误日志 
│       │   └── vdi.log    # 客户端发起的业务流程的日志
│       ├── iomproxyd  # IOM 代理服务日志目录
│       │   ├── grpc.log
│       │   ├── iomproxyd.log # IOM 代理服务日志
│       │   ├── zion1.log
│       │   └── zion.log
│       ├── legacy_monitor.log # 一些定时任务的日志会写在这里
│       ├── license_ng # License管理服务日志目录
│       │   ├── grpc.log
│       │   ├── license_ng.log # 授权日志
│       │   ├── server_license.log # 授权服务器日志
│       │   └── zion.log
│       ├── ngswaf # WAF防护服务日志目录
│       │   ├── logs
│       │   │   ├── boa.access.log # 控制台页面访问日志
│       │   │   ├── boa.access.log.old
│       │   │   ├── boa.error.log # 控制台页面访问错误日志
│       │   │   ├── boa.error.log.old
│       │   │   ├── error.log # WAF防护服务错误日志
│       │   │   ├── openapi.access.log  # openapi 访问日志
│       │   │   ├── openapi.access.log.old
│       │   │   └── openapi.error.log # openapi 访问错误日志
│       │   ├── ngswaf_block.log
│       │   ├── ngswaf_block.log.old
│       │   ├── ngswaf_start.log # waf防火墙服务启动日志
│       │   └── ngswaf_start.log.old
│       ├── opengauss  # OpenGauss 数据库日志目录
│       │   ├── asp_data
│       │   │   └── opengauss
│       │   │       ├── asp-2026-06-08_000000.log.gz
│       │   │       └── asp-2026-06-09_000000.log 
│       │   ├── bin
│       │   │   ├── gs_ctl # gs_ctl命令的日志
│       │   │   │   ├── gs_ctl-2025-01-02_230608-current_20251229213414.log.gz
│       │   │   │   └── gs_ctl-2025-01-02_230608-current.log
│       │   │   ├── gs_guc # gs_guc命令的日志
│       │   │   │   └── gs_guc-2025-01-02_230608-current.log
│       │   │   └── gs_initdb
│       │   ├── mem_log
│       │   │   └── opengauss
│       │   ├── opengauss-shell.log # 数据库启停，备份/恢复相关的日志
│       │   ├── pg_log
│       │   │   ├── server_20260608.log.gz # 数据库的运行日志
│       │   │   └── server_20260609.log # 数据库的运行日志
│       │   ├── pg_perf
│       │   │   └── opengauss
│       │   └── sql_monitor
│       │       └── opengauss
│       │           ├── slow_query_log-2026-06-08_000000.log.gz # 慢查询日志
│       │           └── slow_query_log-2026-06-09_000000.log # 慢查询日志
│       ├── persistence
│       │   ├── alarm # 告警日志目录
│       │   │   ├── 20260608.sq3.gz
│       │   │   ├── 20260609.sq3
│       │   │   └── today.sq3 # 告警日志
│       │   ├── audit # 审计日志目录，记录了管理员操作了什么
│       │   │   ├── 20260608.sq3.gz
│       │   │   ├── 20260609.sq3
│       │   │   └── today.sq3
│       │   ├── lost+found
│       │   ├── retain
│       │   │   └── privacy_policy_operation
│       │   ├── seclog # 安全日志目录，以用户/虚拟机为角度，记录了用户/虚拟机的一些关键操作
│       │   │   ├── 20260601.sq3.gz
│       │   │   ├── 20260602.sq3
│       │   │   └── today.sq3
│       │   └── user # 用户日志目录
│       │       ├── 20260608.sq3.gz
│       │       ├── 20260609.sq3
│       │       └── today.sq3
│       ├── php-cgi
│       │   └─ php.log # 管理员操作记录，记录了提交和响应的数据样式
│       ├── policymgrd  # aspace策略管理服务
│       │   ├── grpc.log
│       │   ├── policymgrd.log #策略管理服务日志
│       │   └── zion.log
│       ├── reboot # 重启记录日志目录
│       ├── redis # Redis 日志目录
│       │   ├── README.md
│       │   ├── redis.log
│       │   ├── redis.log-2026060323
│       │   ├── redis-shell.log
│       │   └── redis-shell.log-2023102513
│       ├── scp_auth_agent # scp授权的rcserver日志目录
│       │   ├── authorize_client_log20260602
│       │   ├── authorize_client_log20260603
│       │   ├── authorize_client_log20260604
│       │   ├── authorize_client_log20260605
│       │   ├── authorize_client_log20260606
│       │   ├── authorize_client_log20260607
│       │   ├── authorize_client_log20260608
│       │   └── authorize_client_log20260609
│       ├── shellcall.log # systemctl调用核心系统服务启停的日志
│       ├── shellcall.log.1.gz # systemctl调用核心系统服务启停的日志
│       ├── shellcall.log.2.gz # systemctl调用核心系统服务启停的日志
│       ├── snmp
│       ├── spbetter # 补丁包升级的日志目录
│       │   ├── 20260526-121820.1189.log
│       │   ├── 20260602-110353.1250.log
│       │   ├── 20260606-101433.1253.log
│       │   ├── plugin1.log
│       │   ├── plugin.log
│       │   ├── zion1.log.gz
│       │   └── zion.log
│       ├── system_base_info.txt
│       ├── taskd # 任务调度服务日志目录
│       │   ├── grpc.log 
│       │   ├── taskd.log       # taskd 任务执行日志
│       │   └── zion.log
│       ├── tplmgrd             # 模板管理服务日志目录
│       │   ├── grpc.log       
│       │   ├── task.log        
│       │   ├── tplmgrd.log     # 模板管理服务日志
│       │   ├── zion1.log
│       │   └── zion.log       
│       ├── tsmanager        # 远程应用服务日志目录
│       │   ├── tsmanager.log # 远程应用服务日志
│       │   └── tsmanager.log.1.gz
│       ├── upgrade  # 升级日志目录
│       │   ├── apppre.log # 升级过程的预检查
│       │   ├── auto_upgrade.log
│       │   ├── cfgupdate
│       │   │   ├── cfgupdate.log # 详细的配置转换的日志
│       │   │   ├── condition_policy_summary.json
│       │   │   ├── convert_admin_ctrl_user_sfr.php.log
│       │   │   └── policy_summary.json
│       │   ├── pre_check.log # 升级前检查的日志
│       │   ├── updhistory.auto
│       │   ├── upgrade.log
│       │   ├── vdc-auto-updater.log
│       │   └── vdc_upgrade_tool.log
│       ├── userd  # 用户管理服务日志目录，管理session等一些信息
│       │   ├── grpc.log
│       │   ├── userd.log # 用户管理日志
│       │   └── zion.log
│       ├── vdid # 接入虚拟机时，获取连接方式，策略时的日志
│       │   └── vdid.log # 接入虚拟机时，获取连接方式，策略时的日志
│       ├── vmmgrd # 虚拟机管理服务日志目录
│       │   ├── grpc.log
│       │   ├── stack.log
│       │   ├── task.log
│       │   ├── vmmgrd.log # 虚拟机管理日志
│       │   └── zion.log
│       ├── vmtools-install.log
│       ├── xcentral_auth_agent # 授权模块的日志
│       │   └── 20260609-000004-8949.log
│       ├── xcentral_auth_rest # 认证 REST日志目录
│       │   └── 20260609-000004-9111.log
│       └── ztatoken
│           └── ztaevd.log
├── svpnlog_10.70.28.148.tgz
├── tmp
│   └── tcmgrd.txt
└── var
   └── log
       ├── chrony # 时间同步的日志
       │   ├── chronyd.log
       │   └── tracking.log
       ├── cron # 定时脚本执行的日志
       ├── cron-20260609.gz
       ├── kern # 内核日志
       ├── kern-20260609.gz
       ├── messages # 系统dmesg日志
       ├── messages-20260609.gz
       ├── secure # 安全日志
       └── secure-20260609.gz
```

## 配置目录结构（sf/etc/）

`svpnlog_<IP>/sf/etc/` 保存设备当前的配置信息，分析代码时如需确认当前生效配置再读取。

> **说明**：本节仅列出**用户可编辑的关键配置文件**（对应代码仓库 `/root/linuxs/Upgrade/application/default_conf/` 下的恢复出厂默认配置）。其余目录（如 `agent/`、`agentd/`、`cloudmgrd/` 等 go 模块内部的 yaml 子配置、`tmp/` 下的 SQL 初始化脚本、`hwinfo/`、`lost+found/` 等）属于代码内部逻辑使用，不在本节列出。

### 配置文件清单 (sf/etc/)

| 路径 | 说明 |
|------|------|
| `sf/etc/hosts` | hosts 表，主机名解析 |
| `sf/etc/hostname` | 主机名 |
| `sf/etc/resolv.conf` | DNS 解析配置 |
| `sf/etc/krb5.conf` / `krb5.conf.temp` | Kerberos 配置（AD 域对接相关） |
| `sf/etc/php.ini` / `php-fpm.conf` | PHP 配置 |
| `sf/etc/pptpd.conf` | PPTPD 配置 |
| `sf/etc/logrotate.conf` | 日志轮转主配置 |
| `sf/etc/sangforenv` | sangfor 环境变量 |
| `sf/etc/appversion` | 版本信息文件（同时也在 svpnlog_<IP>/app/appversion） |
| `sf/etc/cfgversion` | 配置版本 |
| `sf/etc/sangfor/lanip.conf` | LAN 口 IP 配置 |
| `sf/etc/sangfor/wan.conf` / `wanip.conf` | WAN 口配置 |
| `sf/etc/sangfor/vlan.conf` | VLAN 配置 |
| `sf/etc/sangfor/cluster.Conf` | 集群配置 |
| `sf/etc/sangfor/gateway.conf` | 网关配置 |
| `sf/etc/sangfor/proxy.conf` | 代理配置 |
| `sf/etc/sangfor/AutoUpdate.conf` | 自动更新配置 |
| `sf/etc/sangfor/timesync.conf` | 时间同步配置 |
| `sf/etc/sangfor/sms.conf` | 短信配置 |
| `sf/etc/sangfor/webui.conf` | Web UI 配置 |
| `sf/etc/sangfor/dosck.ini` | docker 控制配置 |
| `sf/etc/sangfor/DHCP/DHCP.xml` | DHCP 配置 |
| `sf/etc/sangfor/dlan/*.vpn` | dlan 接入策略（OutPolicy/InPolicy/VirtualIp/Equipment/RouteSet/LanService 等多个 .vpn 文件） |
| `sf/etc/sangfor/dlan/Capability.conf` / `QosBWAD.conf` / `mtable.conf` | dlan 能力 / QoS / mtable 配置 |
| `sf/etc/sangfor/fw/firewall.conf` | 防火墙主配置 |
| `sf/etc/sangfor/fw/bwpolicy.conf` | 黑白名单策略 |
| `sf/etc/sangfor/fw/route.rule` | 路由规则 |
| `sf/etc/sangfor/fw/SNat.sfr` / `DNat.sfr` | NAT 规则 |
| `sf/etc/sangfor/fw/Rule.sfr` / `LocalRule.sfr` | 防火墙规则 |
| `sf/etc/sangfor/fw/urlrecord.conf` | URL 记录配置 |
| `sf/etc/sangfor/fw/sangfor_waf_ssl.ini` | WAF SSL 配置 |
| `sf/etc/sangfor/log/log.conf` / `logctrl.conf` / `AuditLog.Conf` / `debuglog.conf` | 日志主/控制/审计/调试配置 |
| `sf/etc/sangfor/ssl/vdi.conf` | **重要**：VDI 主配置 |
| `sf/etc/sangfor/ssl/vditc.conf` | VDI TC（瘦终端）配置 |
| `sf/etc/sangfor/ssl/ssl.conf` | SSL 主配置 |
| `sf/etc/sangfor/ssl/httpd.conf` | httpd 配置 |
| `sf/etc/sangfor/ssl/twf.conf` | twf 配置 |
| `sf/etc/sangfor/ssl/iom.ini` | IOM 配置 |
| `sf/etc/sangfor/ssl/dc.conf` | 数据中心配置 |
| `sf/etc/sangfor/ssl/portal.ini` | 门户配置 |
| `sf/etc/sangfor/ssl/remoteapp.conf` | 远程应用配置 |
| `sf/etc/sangfor/ssl/appstackrule.conf` | 应用包规则 |
| `sf/etc/sangfor/ssl/ldapCgi.conf` | LDAP CGI 配置 |
| `sf/etc/sangfor/ssl/domain.conf` | 域配置 |
| `sf/etc/sangfor/ssl/proxy.conf` | 代理配置 |
| `sf/etc/sangfor/ssl/anonymousLogin.conf` | 匿名登录配置 |
| `sf/etc/sangfor/ssl/secdesktop.conf` | 安全桌面配置 |
| `sf/etc/sangfor/ssl/webproxy.conf` | Web 代理配置 |
| `sf/etc/sangfor/ssl/compress.conf` / `accelerate.conf` / `sercure.conf` | 压缩 / 加速 / 安全配置 |
| `sf/etc/sangfor/ssl/cert.conf` | 证书配置 |
| `sf/etc/sangfor/ssl/autorule.conf` | 自动规则配置 |
| `sf/etc/sangfor/ssl/videofilter.conf` | 视频过滤配置 |
| `sf/etc/sangfor/ssl/databackup.conf` | 数据备份配置 |
| `sf/etc/sangfor/ssl/websvc.conf` / `report_server.conf` / `ssltray.conf` / `devinfo.conf` / `rpc_proxy.conf` | Web 服务 / 报告 / SSL 托盘 / 设备信息 / RPC 代理配置 |
| `sf/etc/sangfor/ssl/thirdpartyAuthConfig.json` | 第三方认证配置 |
| `sf/etc/sangfor/ssl/policy_version.conf` | 策略版本配置 |
| `sf/etc/sangfor/ssl/openssl_utf8.cnf` | openssl UTF-8 配置 |
| `sf/etc/sangfor/ssl/snmp/general.conf` / `snmpv3/*.conf` | SNMP 配置 |
| `sf/etc/sangfor/ssl/pptp/service.conf` / `dns.options` | PPTP 服务 / DNS 选项 |
| `sf/etc/sangfor/updateme/updateme.ini` / `login_config.ini` / `updateme.wlist` | 升级主配置 / 登录配置 / 白名单 |
| `sf/etc/spbetter/setting.conf` / `setting_zh.conf` / `setting_en.conf` | VDC 升级设置（默认/中文/英文） |
| `sf/etc/sysconfig/network-scripts/ifcfg-ethX` | **重要**：网卡配置（eth0~eth11），网络问题首选 |
| `sf/etc/sysinit/device_first_run.conf` | 设备首次启动配置 |
| `sf/etc/syslog-ng/conf.d/sangfor-*.conf` | 日志采集配置（audit/daemon/general/remote） |
| `sf/etc/logrotate.d/nginx` / `php-fpm` / `redis` / `sangfor-general` | 日志轮转子配置 |
| `sf/etc/cron.daily/` / `cron.five-mins/` / `cron.hourly/` / `cron.monthly/` / `cron.one-min/` / `cron.ten-mins/` / `cron.weekly/` | 定时脚本目录（与 `sf/log/cron/` 日志结合判断脚本是否执行） |
| `sf/etc/boa/boa.conf` | boa Web 服务配置 |
| `sf/etc/vdid/vdid.conf` | vdid 服务配置 |
| `sf/etc/session_ng/session_ng.yaml` | 下一代 session 模块配置 |
| `sf/etc/tci/tci_req_cfg.json` / `tci_server_cfg.json` | TCI（Thin Client Infrastructure）配置 |
| `sf/etc/xcentral_auth/sf_license.ini` / `sf_license_conf.json` / `sf_license_rest.ini` | 云图授权（深信服授权中心）配置，授权丢失时查看 |

### 数据库配置（sf/etc/db/）

`sf/etc/db/` 下文件分两类格式，**不要混淆**：

| 路径 | 格式 | 工具 | 说明 |
|------|------|------|------|
| `sf/etc/db/sqlite3/*.sq3` | sqlite3 | support_sqlite_query（只读） | VDC 运行时核心 sqlite 数据库（详见 §7）；**5.9.6+ 不再导出此目录** |
| `sf/etc/db/cache/cache_except.sq3` | sqlite3 | support_sqlite_query（只读） | 缓存数据库（表：diskexcept / procexcept） |
| `sf/etc/db/sysconf/sysconf.db` | sangfor 自定义（`[depot]` 头） | `qdbconf sysconf.db` | **系统配置主数据库**（sqlite3 会报 `file is not a database`） |
| `sf/etc/db/sso/sso.db` | sangfor 自定义 | `qdbconf sso.db` | 单点登录数据库 |
| `sf/etc/db/ub/ub.db` | sangfor 自定义 | `qdbconf ub.db` | 用户行为数据库 |
| `sf/etc/db/sysconf/vdcoutputlog.db` / `webagent_info.db` | sangfor 自定义 | `qdbconf <file>` | 输出日志 / webagent 信息数据库 |
| `sf/etc/db/securityCheck/baseRule.conf` | 文本 | `cat` | 安全检查基础规则 |

### 配置使用要点

1. **配置加载机制**：go 模块（`agentd/` / `appstackmgrd/` / `cloudmgrd/` / `dbproxyd/` / `desktopd/` / `dfwmgrd/` / `iomproxyd/` / `license_ng/` / `policymgrd/` / `tplmgrd/` / `vmmgrd/` / `zion/` 等）采用 `active.{en-US,zh-CN}.yaml`（运行时实际加载，对应国际化语言）+ `<模块>.yaml`（模块默认/基础配置）的双层配置结构，分析代码时优先看 `active.zh-CN.yaml`（中文环境实际生效配置）。
2. **配置同步**：集群环境下，`sangfor/ssl/clusterd/` 下的 `cfgsynclist.conf` / `webui_sync.conf` / `webui_unsync.conf` 控制哪些配置在节点间同步，分析配置不一致问题需关注。
3. **数据库格式区分**：`.sq3` 是 sqlite3，`.db` 是 sangfor 自定义（`qdbconf` 工具），**不要混淆**。
4. **中英文配置区分**：`active.en-US.yaml` 与 `active.zh-CN.yaml` 业务配置基本一致，分析时以 `zh-CN` 为准；`spbetter/setting_zh.conf` 与 `setting_en.conf` 同理。
5. **网络问题**：网络相关异常优先查看 `sysconfig/network-scripts/ifcfg-ethX` / `hosts` / `resolv.conf` / `sangfor/lanip.conf` / `sangfor/wanip.conf` / `sangfor/vlan.conf`。
6. **default_conf 参考路径**：用户可编辑配置的默认值在代码仓库 `/root/linuxs/Upgrade/application/default_conf/sf/etc/` 下，不同版本可能有差异，分析时结合版本对应的 default_conf 目录查看。

