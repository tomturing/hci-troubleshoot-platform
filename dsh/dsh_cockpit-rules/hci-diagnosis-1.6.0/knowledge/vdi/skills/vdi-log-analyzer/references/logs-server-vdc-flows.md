# vdc 业务链路关键节点日志（logs-server-vdc-flows）

> 本文件由 `logs-server-vdc.md` §3.4 拆分而来，按业务链路深读关键节点日志时打开；
> 主文件 §3.5「问题→日志快速定位表」按问题现象反查本文件的链路小节（§3.4.1–§3.4.18）。

> **资源范围**：本节整合 server-vdc 18 条核心业务链路的关键节点日志，源文档 `references/server-vdc-业务流程.md`（VDI5.9.6R1，源码核对，源码基线 `/home/sangfor/sources/projects/VDI596R1/linuxs/`）。
>
> **TAG 约定**：服务名作为日志 TAG（如 `tcmgrd`/`vdid`/`desktopd`/`vmmgrd`/`cloudmgrd`/`tsmanager`/`agentd`/`proxy`/`license_ng`/`userd`/`session_ng`/`Apache`/`mod_mvcon`/`mod_twf`/`BrowserAddon`/`BrowserLogin`），日志格式 `服务名: 动作描述, key=value, ...`。

> **模块与日志文件清单**（与 §1/§2 路径对应）：
>
> | 模块 | 日志 TAG | 日志文件 |
> |------|---------|---------|
> | Apache httpd | `Apache` / `apache` | `var/log/vdc/apache/error.log`、`access.log`（旧）/ `sf/log/httpd/access_log`、`error_log`、`vdi.log`（新） |
> | mod_mvcon | `mod_mvcon` / `mvcon` | 集成到 apache error.log |
> | mod_twf | `mod_twf` / `twf` | 集成到 apache error.log |
> | tcmgrd | `tcmgrd` | `var/log/vdc/tcmgrd/tcmgrd.log`（旧）/ `sf/log/<对应目录>`（新） |
> | vdid | `vdid` | `var/log/vdc/vdid/vdid.log`（旧）/ `sf/log/vdid/vdid.log`（新） |
> | desktopd | `desktopd` | `var/log/vdc/desktopd/desktopd.log`（旧）/ `sf/log/desktopd/desktopd.log`（新） |
> | vmmgrd | `vmmgrd` | `var/log/vdc/vmmgrd/vmmgrd.log`（旧）/ `sf/log/vmmgrd/vmmgrd.log`（新） |
> | cloudmgrd | `cloudmgrd` | `var/log/vdc/cloudmgrd/cloudmgrd.log`（旧）/ `sf/log/cloudmgrd/cloudmgrd.log`（新） |
> | tsmanager | `tsmanager` | `var/log/vdc/tsmanager/tsmanager.log`（旧）/ `sf/log/tsmanager/tsmanager.log`（新） |
> | agentd | `agentd` | `var/log/vdc/agentd/agentd.log`（旧）/ `sf/log/agentd/agentd.log`（新） |
> | proxy | `proxy` | `var/log/vdc/proxy/proxy.log`（旧）/ `sf/log/<对应目录>`（新） |
> | license_ng | `license_ng` | `var/log/vdc/license_ng/license_ng.log`（旧）/ `sf/log/license_ng/license_ng.log`（新） |
> | userd | `userd` | `var/log/vdc/userd/userd.log`（旧）/ `sf/log/userd/userd.log`（新） |
> | session_ng | `session_ng` | `var/log/vdc/session_ng/session_ng.log`（旧）/ `sf/log/<对应目录>`（新） |
> | WorkstationAgentService | - | `var/log/vdc/<对应目录>/grpc.log`（pc 纳管 gRPC 8871） |

## 3.4.1 Apache + mod_mvcon 启动（443/8443 监听、SSL 证书加载、模块加载）

VDC 服务启动时首先启动 Apache HTTP Server，加载 mod_mvcon、mod_twf 模块，监听 443（HTTP）与 8443（HTTPS）端口，加载 SSL 证书。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| Apache 启动 | 进程启动 | `Apache: start, version=<v>` | `Apache: start failed, errno=<n>` | httpd |
| Apache 启动 | 模块加载 | `mod_mvcon: load success` / `mod_twf: load success` | `mod_mvcon: load failed` / `mod_twf: load failed` | - |
| Apache 启动 | SSL 证书 | `Apache: ssl load success, cert=<path>` | `Apache: ssl load failed, errno=<n>` | - |
| Apache 启动 | 端口监听 | `Apache: listen 443 success` / `Apache: listen 8443 success` | `Apache: listen failed, errno=<n>` | - |
| Apache 启动 | worker 池 | `Apache: worker pool start, count=<n>` | - | - |

异常场景：端口被占用 / SSL 证书过期 / 模块加载失败 / worker 池不足。

## 3.4.2 mod_twf + tcmgrd 长连接（终端 tcmgr 接入、TCCM 握手、心跳保持）

终端启动后通过 mod_twf + tcmgrd 建立 tcmgr 长连接，完成 TCCM 握手并保持心跳。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| tcmgr 长连接 | TCP 接入 | `tcmgrd: client connect, ip=<ip>, port=<port>` | - | mod_twf 转交 |
| tcmgr 长连接 | TCCM 握手 | `tcmgrd: TCCM HelloRequest recv, sid=<sid>` / `tcmgrd: TCCM HelloReply send` | `tcmgrd: TCCM handshake failed, err=<code>` | 见 TCCM 错误码 |
| tcmgr 长连接 | 长连接建立 | `tcmgrd: long connection established, sid=<sid>, ip=<ip>` | - | - |
| tcmgr 心跳 | 心跳保持 | `tcmgrd: HeartBeatRequest recv, sid=<sid>` / `tcmgrd: HeartBeatReply send` | `tcmgrd: heartbeat timeout, sid=<sid>` | 60s 周期 |
| tcmgr 心跳 | 重连 | `tcmgrd: client reconnect, sid=<sid>` | - | - |
| tcmgr 策略 | 下发 | `tcmgrd: send policy, type=<type>, sid=<sid>` | - | 升级/配置/UPM |
| TCCM 错误码 | 拒绝 | - | `TCCM_ERR_DENY` | 拒绝接入 |
| TCCM 错误码 | 已在线 | - | `TCCM_ERR_ONLINE` | 重复接入 |
| TCCM 错误码 | 达上限 | - | `TCCM_ERR_MAXTC` | 终端数上限 |

异常场景：握手失败返回 TCCM 错误码 / 心跳超时 3 次清理会话 / 重复接入 / 终端数上限 / 网络抖动客户端自动重连。

## 3.4.3 终端登录认证流程（vdc 接收 LoginRequest → userd → tsmanager）

终端提交 LoginRequest 到 Apache，mod_mvcon 转发到 vdid/userd/tsmanager 完成认证。支持多种认证方式：AUTH_PSW/CERT/SMS/TOKEN/UKEY/HID/DOMAIN_SSO/RADIUS/TOTP/ATRUST/EXTERN/UDM/NESTED。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 登录认证 | 请求接收 | `vdid: LoginRequest recv, user=<user>, type=<type>` | - | AUTH_PSW/CERT/SMS/... |
| 登录认证 | 用户查询 | `userd: query user, user=<user>, found=<bool>` | `userd: user not found` | - |
| 登录认证 | 密码校验 | `tsmanager: password auth success, user=<user>, sid=<sid>` | `tsmanager: password failed, code=<n>` | AUTH_PSW |
| 登录认证 | 证书校验 | `tsmanager: cert auth success` | `tsmanager: cert invalid` | AUTH_CERT |
| 登录认证 | UKey 校验 | `tsmanager: ukey auth success` | `tsmanager: ukey not found / pin error` | AUTH_UKEY |
| 登录认证 | 短信验证 | `tsmanager: sms code sent, phone=<masked>` | `tsmanager: sms code invalid` | AUTH_SMS |
| 登录认证 | 域 SSO | `tsmanager: domain sso success, domain=<domain>` | `tsmanager: sso ticket invalid` | AUTH_DOMAIN_SSO |
| 登录认证 | RADIUS | `tsmanager: radius accept` | `tsmanager: radius reject, code=<n>` | AUTH_RADIUS |
| 登录认证 | TOTP | `tsmanager: totp accept` | `tsmanager: totp invalid` | AUTH_TOTP |
| 登录认证 | ATRUST | `tsmanager: atrust ticket success` | `tsmanager: atrust ticket invalid` | AUTH_ATRUST |
| 登录认证 | EXTERN | `tsmanager: extern auth success, provider=<name>` | `tsmanager: extern auth failed` | AUTH_EXTERN |
| 登录认证 | HID | `tsmanager: hid auth success` | `tsmanager: hid not found` | AUTH_HID |
| 登录认证 | 令牌生成 | `tsmanager: token granted, user=<user>, expire=<ts>` | `tsmanager: token grant failed` | userToken |
| 登录认证 | session 创建 | `session_ng: session create, sid=<sid>, user=<user>` | `session_ng: session create failed` | session_ng |
| 登录认证 | license 扣减 | `license_ng: license consume, user=<user>, type=<type>` | `license_ng: license denied, reason=<reason>` | license_ng |
| 登录认证 | 返回 | `vdid: LoginReply send, sid=<sid>` | `vdid: LoginReply failed` | - |
| NESTED 嵌套 | 上层 token | `tsmanager: nested auth, parent vdc=<vdc>, parent token=<token>` | `tsmanager: nested auth failed` | AUTH_NESTED |
| UDM 接入 | udm token | `tsmanager: udm auth, udm token=<token>` | `tsmanager: udm token invalid` | AUTH_UDM |

异常场景：密码错误 / 账号锁定 / UKey 未插 / RADIUS 不可达降级到本地认证 / ATRUST 二次校验 / license 超限 / NESTED 嵌套（上层 VDC 颁发 token 下层 VDC 信任）。

## 3.4.4 资源列表下发（client GetResourceList → cloudmgrd → vmmgrd → desktopd）

client 登录后调用 GetResourceList，vdc 通过 cloudmgrd 查询用户授权资源，返回虚拟机/远程应用/pc 纳管列表。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 资源列表 | 请求接收 | `cloudmgrd: GetResourceList recv, user=<user>` | - | - |
| 资源列表 | 查询 vm | `vmmgrd: query vm, user=<user>, count=<n>` | `vmmgrd: query vm failed` | - |
| 资源列表 | 查询 sbc1 | `cloudmgrd: query sbc1, user=<user>, count=<n>` | `cloudmgrd: query sbc1 failed` | - |
| 资源列表 | 查询 sbc2 | `cloudmgrd: query sbc2, user=<user>, count=<n>` | `cloudmgrd: query sbc2 failed` | - |
| 资源列表 | 查询 pc | `cloudmgrd: query pc, user=<user>, count=<n>` | `cloudmgrd: query pc failed` | pc 纳管 |
| 资源列表 | 聚合返回 | `cloudmgrd: ResourceList send, total=<n>` | `cloudmgrd: ResourceList failed` | - |
| 资源列表 | 缓存 | `cloudmgrd: cache list, user=<user>, expire=<n>` | - | 5 分钟刷新 |

异常场景：token 失效返回 401 触发重新登录 / cloudmgrd 不可用返回 503 使用本地缓存 / 空列表提示"未授权资源"。

## 3.4.5 虚拟机连接信息分配（client RequestConnect(vmId) → desktopd → vmmgrd → qemu spice-server 端口分配）

client 点击虚拟机资源后，vdc 通过 desktopd 分配 spice 端口、ticket、tls 证书，返回给 client。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| vm 连接 | 请求接收 | `desktopd: RequestConnect recv, vmId=<id>, user=<user>` | - | - |
| vm 连接 | vm 状态 | `vmmgrd: query vm status, vmId=<id>, status=<status>` | `vmmgrd: vm not running` | running/stopped |
| vm 连接 | spice 端口 | `vmmgrd: alloc spice port, vmId=<id>, port=<port>` | `vmmgrd: alloc spice port failed` | 3128/8005 |
| vm 连接 | ticket 生成 | `desktopd: generate ticket, vmId=<id>, ticket=<ticket>` | - | - |
| vm 连接 | tls 证书 | `desktopd: get tls cert, vmId=<id>` | `desktopd: tls cert failed` | - |
| vm 连接 | proxy 信息 | `desktopd: get proxy, vmId=<id>, proxy_ip=<ip>, proxy_port=<port>` | - | 链路 9 |
| vm 连接 | 返回 | `desktopd: connect info send, vmId=<id>` | `desktopd: connect info failed` | - |
| vm 连接 | session 记录 | `session_ng: session create, vmId=<id>, user=<user>, sid=<sid>` | - | - |

异常场景：vm 未运行提示启动虚拟机 / spice 端口耗尽等待空闲 / tls 证书缺失降级 plain / session 超限返回错误码提示等待。

## 3.4.6 sbc1 远程应用连接信息分配（client RequestConnect(sbc1Id) → cloudmgrd → tsmanager → sbc1 server agentd）

client 点击 sbc1 资源后，vdc 通过 cloudmgrd 分配 sbc1 IP / 端口 / cookie / 应用 ID。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| sbc1 连接 | 请求接收 | `cloudmgrd: RequestConnect sbc1 recv, sbc1Id=<id>, user=<user>` | - | - |
| sbc1 连接 | sbc1 选择 | `cloudmgrd: select sbc1 server, ip=<ip>, load=<n>` | `cloudmgrd: no sbc1 available` | 负载均衡 |
| sbc1 连接 | cookie 生成 | `tsmanager: generate cookie, user=<user>, sbc1=<ip>, cookie=<cookie>` | - | - |
| sbc1 连接 | 通知 sbc1 | `cloudmgrd: notify sbc1 server, ip=<ip>, user=<user>, app=<app>` | `cloudmgrd: notify sbc1 failed` | sbc1 agentd |
| sbc1 连接 | 返回 | `cloudmgrd: connect info send, sbc1Id=<id>` | `cloudmgrd: connect info failed` | - |

异常场景：sbc1 服务器全忙 / 应用不存在 / sbc1 agentd 不可达切换其他 sbc1。

## 3.4.7 sbc2 远程应用连接信息分配（client RequestConnect(sbc2Id) → cloudmgrd → vmmgrd → sbc2 sdxhost）

client 点击 sbc2 资源后，vdc 通过 cloudmgrd 分配 sbc2 sdxhost IP / 端口（8800-8809）/ ticket。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| sbc2 连接 | 请求接收 | `cloudmgrd: RequestConnect sbc2 recv, sbc2Id=<id>, user=<user>` | - | - |
| sbc2 连接 | sbc2 选择 | `cloudmgrd: select sbc2 server, ip=<ip>, load=<n>` | `cloudmgrd: no sbc2 available` | 负载均衡 |
| sbc2 连接 | xagent 通知 | `vmmgrd: notify sbc2 xagent, ip=<ip>, user=<user>` | `vmmgrd: notify failed` | - |
| sbc2 连接 | xsessionmgr | `vmmgrd: launch xsessionmgr, ip=<ip>, user=<user>` | `vmmgrd: launch failed` | 拉起 sdxhost |
| sbc2 连接 | sdxhost 端口 | `cloudmgrd: alloc sdxhost port, ip=<ip>, port=<port>` | `cloudmgrd: alloc failed` | 8800-8809 |
| sbc2 连接 | ticket 生成 | `cloudmgrd: generate ticket, user=<user>, sbc2=<ip>, ticket=<ticket>` | - | - |
| sbc2 连接 | 返回 | `cloudmgrd: connect info send, sbc2Id=<id>` | `cloudmgrd: connect info failed` | - |

异常场景：sbc2 服务器全忙 / sdxhost 端口耗尽 / xagent 不可达切换其他 sbc2。

## 3.4.8 pc 纳管连接信息分配（client RequestConnect(pcId) → vdc WorkstationAgentService gRPC 8871 → xagent）

client 点击 pc 纳管资源后，vdc 通过 WorkstationAgentService gRPC 8871 端口与物理 pc 上 xagent 通信，返回 pc IP / sdxhost 端口 / ticket。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| pc 连接 | 请求接收 | `vdid: RequestConnect pc recv, pcId=<id>, user=<user>` | - | - |
| pc 连接 | gRPC 调用 | `vdid: grpc call WorkstationAgentService, pcId=<id>` | `vdid: grpc call failed, code=<n>` | 8871 端口 |
| pc 连接 | xagent 响应 | `xagent: grpc response, pc_ip=<ip>, sdxhost_port=<port>, ticket=<ticket>` | `xagent: grpc response failed` | server-pc |
| pc 连接 | 返回 | `vdid: connect info send, pcId=<id>` | `vdid: connect info failed` | - |

异常场景：pc 离线 xagent gRPC 返回 not_online / pc 无本地登录用户 / gRPC 不可达。

## 3.4.9 VDC 代理流量转发（proxy 服务转发 spice/NGS/SDX 流量到 qemu/sbc1/sbc2/pc）

当 client 直连 qemu/sbc1/sbc2/pc 失败时，通过 vdc proxy 中转。proxy 监听 8888 端口（spice/SDX）或 RDP 代理端口，转发流量到目标 server。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| VDC 代理 | 客户端接入 | `proxy: client connect, ip=<ip>, port=<port>` | - | - |
| VDC 代理 | 目标解析 | `proxy: target resolve, target_ip=<ip>, target_port=<port>` | `proxy: target resolve failed` | - |
| VDC 代理 | 后端连接 | `proxy: backend connect, ip=<ip>, port=<port>` | `proxy: backend connect failed, errno=<n>` | - |
| VDC 代理 | 转发 | `proxy: forward data, c2b=<n>, b2c=<n>` | `proxy: forward failed` | - |
| VDC 代理 | 隧道建立 | `proxy: tunnel established, sid=<sid>` | `proxy: tunnel failed` | - |
| VDC 代理 | 中断 | `proxy: tunnel closed, sid=<sid>, reason=<reason>` | - | - |
| spice 代理 | 端口 | `proxy: spice proxy listen, port=8888` | - | - |
| RDP 代理 | 端口 | `proxy: rdp proxy listen, port=<port>` | - | - |
| SDX 代理 | 端口 | `proxy: sdx proxy listen, port=<port>` | - | - |
| SGAX 代理 | 端口 | `proxy: sgax proxy listen, port=8888` | - | 3D 转发 |

异常场景：proxy 端口被占用动态分配 / 后端不可达返回错误码 / 流量过大限流 / 中断触发断线重连 / 多 proxy 负载均衡客户端轮询。

## 3.4.10 虚拟机电源管理（client PowerOp(vmId) → desktopd → vmmgrd → qemu monitor 命令）

client 通过 vdc 对虚拟机执行电源操作（启动/关机/重启/挂起），vdc 通过 vmmgrd 调用 qemu monitor 命令。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 电源管理 | 请求接收 | `desktopd: PowerOp recv, vmId=<id>, op=<op>` | - | start/shutdown/restart/suspend |
| 电源管理 | 转发 vmmgrd | `vmmgrd: PowerOp recv, vmId=<id>, op=<op>` | - | - |
| 电源管理 | agent 清理 | `agentd: pre-power cleanup, vmId=<id>, op=<op>` | `agentd: cleanup failed` | 通知 server-windows agentd |
| 电源管理 | qemu 执行 | `vmmgrd: qemu monitor op success, vmId=<id>, op=<op>` | `vmmgrd: qemu op failed, code=<n>` | - |
| 电源管理 | 状态更新 | `vmmgrd: vm status update, vmId=<id>, status=<status>` | - | - |
| 电源管理 | 返回 | `desktopd: PowerOp result send, vmId=<id>, result=<result>` | `desktopd: PowerOp failed` | - |

异常场景：vm 状态不允许 / qemu 执行失败 / 清理超时 vmmgrd 等待 30s 后强制执行。

## 3.4.11 虚拟机快照管理（client SnapshotOp(vmId) → desktopd → vmmgrd → qemu snapshot 命令）

client 通过 vdc 对虚拟机执行快照操作（创建/恢复/删除），vdc 通过 vmmgrd 调用 qemu snapshot 命令。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 快照 | 请求接收 | `desktopd: SnapshotOp recv, vmId=<id>, op=<op>` | - | create/revert/delete |
| 快照 | 转发 vmmgrd | `vmmgrd: SnapshotOp recv, vmId=<id>, op=<op>` | - | - |
| 快照 | agent 同步 | `agentd: pre-snapshot sync, vmId=<id>, op=<op>` | `agentd: sync failed` | 通知 agent |
| 快照 | qemu 执行 | `vmmgrd: qemu snapshot op success, vmId=<id>, op=<op>, snap_id=<id>` | `vmmgrd: snapshot op failed, code=<n>` | - |
| 快照 | 状态更新 | `vmmgrd: snapshot list update, vmId=<id>, count=<n>` | - | - |
| 快照 | 返回 | `desktopd: SnapshotOp result send, vmId=<id>, result=<result>` | `desktopd: SnapshotOp failed` | - |

异常场景：快照数超限 / 磁盘空间不足 / 恢复失败保留原状态。

## 3.4.12 UPM 文件服务器（userd 接收 sfupm 上传/下载 UPM profile）

userd 作为 UPM 文件服务器，接收 sfupm（windows 虚拟机）和 sbc2 server-sdx 的 sfupm 上传/下载 UPM profile。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| UPM 文件服务器 | 上传请求 | `userd: upm upload recv, user=<user>, size=<n>, files=<n>` | - | - |
| UPM 文件服务器 | 上传保存 | `userd: upm upload save success, user=<user>, path=<path>` | `userd: upm upload save failed, code=<n>` | var/vdc/upm/<user>/ |
| UPM 文件服务器 | 下载请求 | `userd: upm download req, user=<user>` | - | - |
| UPM 文件服务器 | 下载发送 | `userd: upm download send, user=<user>, size=<n>, files=<n>` | `userd: upm download failed` | - |
| UPM 文件服务器 | 增量同步 | `userd: upm sync delta, user=<user>, files=<n>` | `userd: upm sync failed` | - |
| UPM 文件服务器 | 登出回写 | `userd: upm writeback recv, user=<user>, size=<n>` | `userd: upm writeback failed` | - |
| UPM 文件服务器 | 文件冲突 | `userd: upm conflict resolve, file=<path>, strategy=<latest/version>` | - | 合并策略 |
| UPM 文件服务器 | 加密 | `userd: upm encrypt, user=<user>, algo=<algo>` | - | 传输+存储加密 |

异常场景：存储空间不足 / profile 文件过大分块传输 / 文件冲突按策略合并 / 跨 vdc 漫游通过 UDM 统一管理 / 加密传输+存储加密。

## 3.4.13 终端 ECAgent 心跳（agentd 接收 ECAgent 心跳，策略下发）

终端 ECAgent 与 vdc agentd 维持独立心跳通道，agentd 接收心跳并下发策略（升级、配置、UPM 策略）。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| ECAgent 心跳 | 接入 | `agentd: ECAgent connect, ip=<ip>, sid=<sid>` | - | - |
| ECAgent 心跳 | 心跳接收 | `agentd: heartbeat recv, sid=<sid>` | `agentd: heartbeat timeout, sid=<sid>` | 60s 周期 |
| ECAgent 心跳 | 心跳响应 | `agentd: heartbeat reply send, sid=<sid>` | - | - |
| ECAgent 心跳 | 状态更新 | `agentd: terminal status update, sid=<sid>, status=<status>` | - | online/offline |
| ECAgent 心跳 | 策略下发 | `agentd: send policy, type=<type>, sid=<sid>` | `agentd: send policy failed` | 升级/配置/UPM |
| ECAgent 心跳 | 离线 | `agentd: ECAgent offline, sid=<sid>, reason=<reason>` | - | 心跳超时 |

异常场景：心跳超时 3 次标记终端离线 / 策略下发失败下次心跳重试 / 终端离线清理终端状态。

## 3.4.14 终端升级策略下发（userd 检查终端版本，返回升级包 URL）

终端启动时通过 userd 检查升级，userd 返回升级策略（强制/可选/差分）和升级包 URL。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 终端升级 | 检查请求 | `userd: CheckUpdate recv, sid=<sid>, version=<v>` | - | - |
| 终端升级 | 版本对比 | `userd: version compare, local=<v>, server=<v>, force=<bool>` | - | - |
| 终端升级 | 返回策略 | `userd: update policy send, sid=<sid>, force=<bool>, package_url=<url>, package_size=<n>, md5=<md5>` | - | - |
| 终端升级 | 强制升级 | `userd: force upgrade required, sid=<sid>, current=<v>, min=<v>` | - | - |
| 终端升级 | 不需升级 | `userd: no update required, sid=<sid>, version=<v>` | - | - |
| 终端升级 | 下载包 | `userd: package download, sid=<sid>, url=<url>, size=<n>, range=<range>` | `userd: download failed, errno=<n>` | 断点续传 |

异常场景：强制升级策略返回 force=1 时阻塞登录 / 下载中断断点续传 / MD5 校验失败丢弃包不应用 / 升级服务器不可用使用缓存策略。

## 3.4.15 多 VDC 集群同步（集群内 VDC 间状态同步，含 NESTED 嵌套认证）

多 VDC 集群部署时，VDC 间同步状态（资源、用户、会话），并支持 NESTED 嵌套认证（上层 VDC 颁发 token 下层 VDC 信任）。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 集群同步 | 状态变更 | `vdc1: state change, type=<type>, id=<id>` | - | - |
| 集群同步 | 同步发送 | `vdc1: sync send, target=<vdc>, type=<type>, size=<n>` | `vdc1: sync send failed, target=<vdc>` | - |
| 集群同步 | 同步接收 | `vdc2: sync recv, source=<vdc>, type=<type>` | `vdc2: sync recv failed` | - |
| 集群同步 | 状态更新 | `vdc2: state update, type=<type>, id=<id>` | `vdc2: state update failed` | - |
| 集群同步 | 冲突解决 | `vdc2: conflict resolve, type=<type>, strategy=<latest/version>` | - | - |
| NESTED 嵌套 | 上层 token | `tsmanager: nested token recv, parent vdc=<vdc>, token=<token>` | `tsmanager: nested token invalid` | - |
| NESTED 嵌套 | 下层信任 | `tsmanager: nested auth accept, user=<user>, parent vdc=<vdc>` | `tsmanager: nested auth reject` | - |

异常场景：同步失败重试 3 次仍失败则记录待同步 / 冲突按策略合并（时间最新/版本最高）/ NESTED token 失效拒绝嵌套认证 / 网络分区期间各 VDC 独立运行恢复后同步。

## 3.4.16 license_ng 许可证管理（client 接入时扣减 license，断开时释放）

license_ng 管理终端接入 license，client 登录时扣减 license，会话断开时释放。支持并发数、功能授权、有效期等。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| license 管理 | 检查 | `license_ng: check license, user=<user>, type=<type>` | - | - |
| license 管理 | 扣减 | `license_ng: license consume, user=<user>, type=<type>, count=<n>` | `license_ng: license denied, reason=<reason>` | reason: max/expire/function |
| license 管理 | 释放 | `license_ng: license release, user=<user>, type=<type>, count=<n>` | `license_ng: release failed` | - |
| license 管理 | 并发数 | `license_ng: concurrent count, current=<n>, max=<n>` | - | - |
| license 管理 | 功能授权 | `license_ng: feature check, feature=<name>, granted=<bool>` | `license_ng: feature denied` | - |
| license 管理 | 有效期 | `license_ng: expire check, user=<user>, expire=<ts>` | `license_ng: license expired` | - |
| license 管理 | 续费 | `license_ng: license renew, user=<user>, new_expire=<ts>` | - | - |

异常场景：并发数超限返回 license_denied / 功能未授权返回 feature_denied / license 过期返回 license_expired / license 服务器不可用使用本地缓存策略 / 会话异常断开超时释放 license（默认 30s）。

## 3.4.17 session_ng 会话管理（记录会话状态、超时清理、断线检测）

session_ng 记录会话状态（建立、活跃、断线、清理），超时清理，断线检测。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 会话管理 | 建立 | `session_ng: session create, sid=<sid>, user=<user>, resource=<id>` | `session_ng: session create failed` | - |
| 会话管理 | 状态更新 | `session_ng: session update, sid=<sid>, status=<status>` | - | active/disconnected/offline |
| 会话管理 | 心跳 | `session_ng: session heartbeat, sid=<sid>, last_active=<ts>` | - | - |
| 会话管理 | 超时检测 | `session_ng: session timeout, sid=<sid>, last_active=<ts>` | - | 60s 无活动 |
| 会话管理 | 断线 | `session_ng: session disconnected, sid=<sid>, reason=<reason>` | - | - |
| 会话管理 | 清理 | `session_ng: session cleanup, sid=<sid>, reason=<reason>` | `session_ng: cleanup failed` | 释放 license |
| 会话管理 | 重连 | `session_ng: session reconnect, sid=<sid>` | - | - |
| 会话管理 | 跨 vdc | `session_ng: cross vdc session, sid=<sid>, vdc=<vdc>` | - | 集群同步 |

异常场景：会话数超限拒绝新会话 / 清理失败重试 3 次仍失败则强制清理 / 断线检测误报客户端重连后恢复 / 跨 vdc 会话通过集群同步保持一致。

## 3.4.18 浏览器登录桥接（vdc 接收浏览器 portal 登录，颁发 token 给 client）

用户通过浏览器登录 VDC 门户（https://<vdc>/vdi/portal），浏览器插件（SangforBrowserAddon）将登录态桥接到 client，免去二次输入。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 浏览器登录 | portal 访问 | `Apache: portal access, ip=<ip>, user_agent=<ua>` | - | - |
| 浏览器登录 | 认证 | `tsmanager: portal auth success, user=<user>, sid=<sid>` | `tsmanager: portal auth failed` | - |
| 浏览器登录 | token 生成 | `vdid: token grant, user=<user>, sid=<sid>, expire=<ts>` | - | - |
| 浏览器登录 | 插件检测 | `BrowserAddon: detected login success, sid=<sid>` | `BrowserAddon: login not detected` | - |
| 浏览器登录 | 桥接通信 | `BrowserAddon: pipe send token, len=<n>` | `BrowserAddon: pipe send failed, errno=<n>` | named pipe / DBus / XPC |
| 浏览器登录 | 拉起 CSClient | `BrowserAddon: launch CSClient success, pid=<pid>` | `BrowserAddon: launch failed` | SangforServiceClient |
| 浏览器登录 | 免密拉取资源 | `BrowserLogin: skip auth, get resource list, count=<n>` | `BrowserLogin: token invalid, fall back to normal login` | - |

异常场景：浏览器插件未安装回退 client 手动登录 / 桥接通信失败尝试 fallback（windows: TCP 127.0.0.1:8444，linux: DBus，mac: XPC）/ token 失效自动回退到普通登录流程 / 多浏览器实例通过 sid 区分。
