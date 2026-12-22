# §1.6 / #45 client-netswitch — Debian 瘦终端（`debian`）端知识

## 一、本端实现流程

**源文档只有索引表一句“#45 双网切换本端支持（原文写『有线/无线双网自动切换』）”，并把章节指向 §3.15，而 §3.15 的实际内容是“终端免密登录代码路径（#48）”，不含任何双网切换流程、进程、日志——这是文档内部的悬空引用/内容缺失。**（说明：本业务统一口径只覆盖**有线双网口在内外网口间的切换**；原文的“有线/无线”表述以双网口切换为准。）因此本端排障只能按有线双网口的通用切换链路（断开 → 重选路 → 重连 → 重新登记）推断，**不得引用不存在的本端日志关键字**。

```
debian::（源文档未提供实现流程）
  通用链路推断：链路 up/down 事件
  -> 长连接断开重选路
  -> 重连 vdc:443 并重新登记
  -> 会话重连
```



## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `（未采到）` | debians/ | system.log | 源文档未给出双网切换相关进程，按 system.log 通用信令观察 |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| system.log | [sendCMD] adesk-ec socket recive singal | 通用信令（非双网专用） |
| system.log | conf.csp / 重连 | 重连相关（需现场确认） |


### 代码命中的关键日志

`依据` 列 **kw** 表示流程文档的检索关键字与源码字面量一致，可直接 grep；**dir** 表示取自该业务模块目录。

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
|  | `link_types SRAP_LINK_TYPE_VDC_PROXY_SDT is not supported, use SRAP_LINK_TYPE_VDC_PROXY_TCP` | src-grep | `debians/adesk-spicec/spice-0.12.5/transport/srap_transport.cpp` |
|  | `SET CAPABILITY VD_AGENT_CAP_SUPPORT_H5_VIDEO_REDIRECTION` | src-grep | `debians/adesk-spicec/spice-0.12.5/client/red_client.cpp` |
|  | `SET CAPABILITY VD_AGENT_CAP_SUPPORT_H5_REDIRECTION` | src-grep | `debians/adesk-spicec/spice-0.12.5/client/red_client.cpp` |

### 代码命中的异常日志

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
|  | `call sdt_setsockflag SRTO_PROXY_HS failed %s` | src-grep | `debians/adesk-spicec/spice-0.12.5/transport/srap_sdt.cpp` |

## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| 切换后长连接断开不恢复 | 通用链路重连失败 | 按通用链路查（断开→选路→重连→登记），并向研发补采本端实现 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026082601437 | 无法连接 VDC，但 VDC 的 443 端口 telnet 正常 | 本终端为 **android8 瘦终端**（非工单所标 debian），其有线以太网物理链路上电后即 link down（carrier=0，载波统计 31:0），TCAgent 开机窗口全程无可用网络，无法触达 VDC 应用层，故表现为"telnet 443 TCP 通但无法连接 VDC"。终端系统时钟错误（1925 年，负 epoch）为次生风险——若网络恢复，TCProtocol 伪 TLS 握手将携带坏时钟时间戳，VDC 若做时 | 现场检查有线链路（主根因处置）**：；carrier 复测：`adb shell "cat /sys/class/net/eth0/carrier"`（期望 1）、`adb shell "cat /sys/class/net/eth0/operstate"`（期望 up）、`adb shell "cat /sys/class/net/eth0/speed"`、`duplex`（期望 full）；抓包：`adb root && adb s |
| Q2026082400390 | 终端访问 windows 虚拟机业务出现一次（实为主要时段内连续 8 次、周期性）业务断连，断后自动重连恢复；09:31:54、09:33:49、09:34:51、09:35:53、09:36:55、09:37:58、09:40:03、09:42:08 共 8 次链路断开，约每 62 秒一次。 | 终端内置 network-dog 脚本检测到 eth0 接收错误计数激增（`loop storm error:60386`）后执行 `ifconfig eth0 down/up` 重启网卡 → 物理链路断开（ETHERNET DISCONNECTED）→ 会话随 `onEthStateChanged(disconnected)` → `TgsConn` 断开而中断 → 网络恢复后自动重连成功。 - **根本原因**：客户局域网（192. | 1：根本原因（LAN 环路/风暴源）；2：根本原因（风暴源隔离）；3：直接原因/触发条件（缓解）；4：直接原因（重连体验）；日志锚点：`loop storm error:60386`、`ifconfig eth0 down/up`、`onEthStateChanged(disconnected)`、`TgsConn`；可靠度 90% |
| Q2026091100081 | adesk-GT-1000 盒子接入场景，今天早上（08:40~09:20）部分用户接入 Windows 虚拟机后断连，反复出现；问题之前已多次发生。盒子上表现为"接入后掉线、反复重新连接"。 | 分层表述，禁止把"某 API 返回错误码 X"本身作为根因——必须回答"什么条件导致它返回 X"。 - **直接原因**（机制，双证高置信）：客户端 SPRAP 传输层 `srap_tcp.cpp` 收到对端（qemu/HCI spice-server，155.2.10.5，SPICE 端口 13504/13505/13512）主动 FIN 关闭 TCP 通道，`srap_tcp.cpp` 记录 `disconnected by rem | 1：候选 A（网络/对端链路）；2：候选 A（链路抖动）；3：候选 B（mod_mvcon→vdid UDP 缺陷）；4：候选 C（vdid 并发限流缺失）；5：覆盖缺口（最终定案）；日志锚点：`srap_tcp.cpp`、`srap_tcp.cpp`、`disconnected by remote server`、`资源暂时不可用(11)`；可靠度 机制级 |
| Q20260921-01518 | android8 瘦终端（SN 7PQ5360126，IP 172.17.34.42）接入虚拟桌面后频繁掉线并自动重连；单次断线后约 2.4 秒重连成功 | SPICE/TGS main 通道在 10 秒窗口内**零收包** → 终端本地计时器触发 `spice_channel_iterate:5075`（`main channel has not received data for 10000 ms`）→ `RdpSession processDisconnected status=1073741824` → 自动重连（09:28:16.995 触发，09:28:18.577 重连成功，约 | 1：根本原因（假设 1/2，互证强度最高）；2：根本原因（假设 1/2，路由可达性）；3：假设 4（阈值，**整改建议·待验证**，需研发确认）；4：假设 1（探测误报，辅助）；5：CodeTraceAnalyzer 独立缺陷（非本次根因，建议排期）；日志锚点：`spice_channel_iterate:5075`、`main channel has not received data for 10000 ms`、`RdpSessio |
| Q2026092101518 | 无线盒子（android8 瘦终端）频繁掉线，虚拟桌面会话断开后自动重连 | 分层表述（依 CriticalReviewer 仲裁建议消歧，禁止并列矛盾结论）。 - **直接原因**：终端到虚拟机（VM 172.30.19.241）的 SPICE 主通道连续 10 秒收不到数据（`main channel has not received data for 10000 ms`），触发 TGS 主动断开会话（TgsConn/RdpSession），随后自动重连 - **根本原因**：无线链路/AP 侧对新终端数据面 | 1：根本原因（新 AP 08:eb:f6:d3:72:90 / LiYou_Office 链路数据面劣化）；2：客户端叠加因素（dhd 驱动高频扫描/固件异常）；3：缓解项（会话断线后恢复体验，不消除根因）；4：补全采集空窗；日志锚点：`main channel has not received data for 10000 ms`、`AP6275S`、`reason=0`；可靠度 65% |
| Q2026092201697 | 盒子反复掉线重连（Android4 瘦终端 × 2 台：SN 7BW0400668/IP 155.12.35.64、SN 7BW0400326/IP 155.12.35.173） | 终端↔VDC(155.12.34.11:443) TCP 控制连接在故障段无法建立/维持（0x80102101 5s 超时 → 0x80004101 30s 超时 → 末期 ECONNREFUSED），TCMGR 在线状态维持与虚拟桌面资源请求随之失败并进入重连循环。 - **根本原因**：网络连通性层面（共享路径/防火墙）或 VDC 侧 443 服务/控制面可用性异常（"VDC 侧服务"与"中间链路/防火墙"两分支未完全收敛，需 VD | 1：根因（VDC 侧 443 服务）；2：根因（中间链路/防火墙）；3：根因（VDC 侧服务 vs 链路取证）；4：预防（监控告警）；日志锚点：`0x80102101`、`0x80004101`；可靠度 90% |
| Q2026093000595 | 9月29日16点40分左右，所有终端连接 VDC 失败，之后自动恢复连接。 | session_ng 向 Redis 查询会话状态时全部 i/o 超时（code 1020001 `RedisReadError`，`repo.go`），VDC 侧无法查询/建立会话，所有终端连接失败。 - **根本原因**：VDC 宿主机磁盘 I/O 瞬时拥塞，导致会话数据层 Redis 的 AOF fsync 无法及时完成、整体响应变慢，进而 session_ng 对 Redis 的 HMGet 全部超时。 - **触发条件**：1 | 1：根因（磁盘 I/O 拥塞）；2：根因（数据层单点风险）；3：根因（监控缺失）；日志锚点：`repo.go`、`Asynchronous AOF fsync is taking too long (disk is busy?)`、`code:1020001 RedisReadError ... i/o timeout -> 系统数据层异常`、`0x80102103`；可靠度 90% |
| Q2026100801402 | 终端盒子提示"在客户端到服务器已中止，连接中断，正在重新连接"，重连提示长期不消失（10:06~17:13），桌面无法稳定使用。 | SPICE 会话"能建立但数据通路停滞"——每次主通道握手成功后 10 秒内收不到任何 SPICE 报文，客户端 10s 无消息保活定时器（ReconnectTimer，`CHANNEL_NO_MSG_RECEIVED_TIMEOUT_MS=10000`）反复判定断线（disconnect_type 0），陷入"查 VM 状态（正常）→ 重连 → 20s 后再超时"的无限循环；部分时刻对端统一关闭连接（disconnect_type 1 | 1：根因（网络链路，H1/H5）；2：直接原因（保活超时反复）；3：服务端主动断开（H2，待仲裁）；4：触发条件（6 次整机冷重启，DumpAnalyzer 新维度）；5：放大症状缺陷（CodeTrace 可疑点 A/B，非直接根因）；日志锚点：`CHANNEL_NO_MSG_RECEIVED_TIMEOUT_MS=10000`、`srap_tcp.cpp`、`recv failed, disconnected by remote se |
| Q2026101500574 | 单台 debian 瘦终端点击桌面资源图标后加载进度条消失，界面停留在资源图标界面，无法进入虚拟桌面；`adesk-agent` 持续报 `sess_open failed`（连接 VDC 10.190.24.101:443 失败）。 | 内核路由查找阶段判定目标不可达，`connect(10.190.24.101:443)` 直接返回 `ENETUNREACH(errno 101)`，TCP 报文从未出网卡，`sess_open` 失败 12631 次。 - **根本原因**：终端 eth0 网卡物理链路层自本次开机（约 11:13）至 14:01:55 全程未建立（carrier 0、接口无 RUNNING、无 IPv4 地址、无默认路由）；物理链路未通使网络栈无承载 | 1：根因（物理链路未通）；2：根因（软件侧兜底/可观测性）；3：假设2 未定项（排除驱动疑点）；4：假设2 未定项（硬件保修）；方案：改动前备份；方案 3：r8168 驱动对比/升级：① 记录现状 `modinfo r8168`（本机 8.051.02-NAPI）、`uname -r`；② 备份 `/lib/modules/$(uname -r)/kernel/drivers/net/ethernet/realtek/r8168.ko` |
| Q2026101900834-yc-0 | 终端 VDC 地址发生变更（192.168.37.21 → 10.42.37.21），客户询问变更原因：①结合场景核查是否开启双网配置；②确认 DHCP 配置的 vdc 地址是否生效 | 终端本地保存的 VDC 地址 `192.168.37.21` 在服务端地址变更后无路由可达（EHOSTUNREACH，ERROR_CODE:0x80102101 连 443 超时），且 DHCP 未下发新 vdi server name，终端三层回退只能落到本地 saved 旧地址导致持续失败。 - **根本原因**：VDC 服务端地址由 `192.168.37.21` 迁移到 `10.42.37.21`（网络拓扑/落网段变更），旧地址 | 1：根因·服务端地址变更；2：根因·DHCP 未下发新地址；3：根因·本地保存过期；4：根因·DHCP 失败期（08:40 起 result=failed）；日志锚点：`192.168.37.21`、`ERROR_CODE`、`0x80102101`、`10.42.37.21`；可靠度 92% |

## 六、排障步骤（本端）

> **操作流程是跟着「具体问题」走的，不是跟着业务走的。** 同一业务下不同问题，步骤完全不同。
> 因此本章组织方式是：**先定位到具体问题（候选根因），再执行该问题专有的操作流程**——
> 每条候选根因都带自己的分步操作（命令 + 预期），不同候选不共用流程。
> 依据：`SKILL-conventions.md §0.2`；候选与其专有流程见本 SKILL 的 `*-cause-catalog.md`。

### 6.1 前置确认（先做，30 秒内能完成）

- 确认终端类型为 `debian`（Debian 瘦终端）；确认已满足本业务的适用前提（版本/授权/硬件能力，
  见 `SKILL.md`「不适用」与「限制」）。
- 若前提不满足（如功能未授权、机型不支持），**直接判定为不支持**，回 `vdi/KB/routing/problem-skill-map.md` 重新路由，
  不要在不适用的环境上继续排查。

### 6.2 定位问题 → 分派到对应候选的操作流程

**不要跳过定位直接动手**。按下面三步把现象收敛到一条候选根因，再执行该候选专有的操作流程：

1. **看现象特征**：把用户描述与本端「一、本端实现流程」的阶段对号（例如卡在连接？卡在解码？画面糊？）。
2. **取日志锚点**：用本端「三、关键日志」里的关键字在日志中检索，命中哪条规则就是哪条候选
   （用 support_search / support_read 回读原文核对；不执行本地脚本）。
3. **执行该候选的操作流程**：打开 `references/client-netswitch-cause-catalog.md`，找到对应候选编号，按其中
   **「操作流程（本候选专有，按序执行）」** 表逐条执行——那里的命令、预期、失败分支是本问题专属的。

> **本端通用前置步骤**（任何候选都先做这几项，做完再进候选专有流程）：

1. **先确认：本端双网切换的具体实现与日志在源文档缺失**，不要凭其他端关键字臆测。
2. 按通用链路排查：链路事件是否产生 → 长连接是否断开 → 是否重选路 → 是否重连成功 → 是否重新登记。
3. 结论若依赖本端专有日志，必须标注“源文档未提供”，并建议补采。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 本业务不直接涉及画质/帧率/协议/带宽调优；若现象与这些相关，见 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`system.log`。 优先取故障时间点前后 10 分钟的完整日志。
- **抓包**（涉及网络/连接类问题时）：终端侧 `tcpdump -i any host <vdcIP> and port 443 -nn -w line_<时间>.pcap`（Windows 用 Wireshark，过滤 `ip.addr==<vdcIP> && tcp.port==443`）；服务端侧在 VDC/SBC 上抓对应网卡，抓 1~2 分钟覆盖问题复现即可。
- **提交**：把日志包与 pcap 一并附上，并注明故障时间点、终端 sn、涉及的资源 id。

### 6.5 结论与出口

1. **已定位到候选根因** → 执行该候选的**专有操作流程**（`*-cause-catalog.md` 对应编号的
   「操作流程」表），最后一步即修复动作；修完用同一命令复测，确认现象消失。
2. **现象像多条候选** → 按「先低风险后高风险」逐条做该候选的前两步（只读命令）验证，
   命中再执行其修复步骤，不要同时改多项。
3. **落不到任何候选** → 回 `vdi/KB/routing/problem-skill-map.md` 按现象重新路由；
   不要在本业务内凭直觉改配置，也不要拿别的候选的流程硬套。

## 七、本端专有坑

- **源文档实现节悬空引用**（#45 → §3.15，而 §3.15 是 #48 终端免密登录）。
- 早期“本端不做双网口切换”的写法已作废，现口径为支持，但实现细节缺失。

