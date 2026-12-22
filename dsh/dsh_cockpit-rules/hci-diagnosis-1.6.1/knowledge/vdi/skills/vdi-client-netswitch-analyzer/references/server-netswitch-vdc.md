# §1.6 / #45 client-netswitch — VDC 中心管理器（`vdc`）服务端知识

## 一、服务端在链路中的角色

tcmgrd / mod_twf 负责终端重新登记与网络策略下发（android8 的“哪张网卡走哪个网”）。

## 二、相关进程

| 进程 | 代码目录 | 日志文件 |
|---|---|---|
| `tcmgrd` | vdc/tcmgrd | tcmgrd 日志 |
| `mod_twf_cluster` | vdc/mod_twf | mod_twf 日志 |

## 三、相关接口 / servlet

| 接口 | 含义 |
|---|---|
| `schannel:443` | 切换后重建的长连接通道 |
| `/por/conf.csp` | 网络策略下发（android8） |

## 四、平台侧配置（排查时要核对的项）

- 终端与网络策略的绑定关系（哪张网卡走哪个网）
- 终端登记状态是否残留

## 五、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| tcmgrd 日志 | HELLO / heartbeat | 终端重新登记 |



## 六、排障要点

- 确认切换后 VDC 是否收到该终端的新 HELLO。
- 确认网络策略（哪张网卡走哪个网）是否正确下发。

## 七、平台分诊历史案例（`vdc平台`/`vmp平台`/`hci平台` 提单）

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026090100432 | 客户端今天出现几次连接中断，提示"客户端到服务器已终止"，明显集中在 18:00-18:30。终端日志 spicec.log 在 18:17:46、18:18:15、18:19:29 等批次出现 SRAP/TCP 通道 "recv failed, disconnected by remote server" 与 "连接被对方重设(104)"，随后触发 ReConnectEvent 断线重连（dis | 终端访问的独享桌面 SPICE/SRAP 会话被**远端对整组通道整体拆除**：18:00-18:30 聚焦窗口内 40 次 `ReConnectEvent` 断线重连，全部通道同一秒内收到远端 FIN/RST（323 次 FIN + 50 次 RST(104)），同刻终端到 VDC 443 的多条独立控制/查询长连接也被 RST，排除代理隧道、本地网卡、VM 崩溃、客户端缺陷。**发起方（qemu 服务端主动 close 还是中间网络 | 双端抓包定位发起方（最高优先）**：在终端网卡与 VDC/qemu 侧同时抓包贯穿故障窗口（如 `tcpdump -i eth0 -nn -e host <VM-SPICE-IP> and port <SPICE-PORT> -w /tmp/spice.pcap`），比对 RST 包的来源 IP 与 SEQ/ACK，分辨"中间设备 RST"与"qemu 主动 FIN/close"。；补齐服务端取证**：取 VDC 132.147.1.2 |
| Q2026092500190 | 客户端接入虚拟桌面失败（SPICE 会话建立后立即断开、无限重连），故障时间 16:45 左右 | SPICE 数据面两条候选路径均不可达/被重置——直连 VMP（162.145.29.10:13503）每次 6000ms 超时；经 VDC 代理（10.29.212.36:443）数据隧道虽 TCP+SPICE 握手成功，但首帧数据发送即被对端 RST（10053 established connection aborted）。 - **根本原因**：客户端所在网络到数据中心虚拟桌面的 SPICE 数据链路在网络层被对端/中间设备对已 | 1：根因（SPICE 数据面被 RST）；2：根因（直连 VMP 不可达）；3：根因（VPN 数据隧道被 RST，最强旁证）；4：根因（对端 reset 需交叉验证）；可靠度 83% |
| Q2026101200959 | 客户侧公网映射 VDC 443 端口接入虚拟机失败；出口设备显示网络问题导致断开，用户桌面瞬时断开后自动重连。 | 客户出口设备网络中断切断了客户端↔VDC 的 443 安全通道 TCP 连接（约 10:15:17 断链）。 - **根本原因**：客户侧公网出口/中间链路设备在 2026-10-10 ~10:15:17 发生临时性网络故障；VDC 各服务（session_ng/访问网关/httpd/ngswaf）全程无任何异常、未崩溃、未重启。 - **触发条件**：出口链路网络波动导致客户端与 VDC 的 TCP 443 连接被切断。 - **影响 | 1：根因 1（出口链路）；2：根因 1（健壮性增强）；3：故障结论（说明性）；可靠度 90% |
| Q2026101201224 | 用户在 10 月 12 日早上 9 点半到 10 点，虚拟机使用中断链，提示"连接中断" | eth0 PHY 物理链路在 09:59:08/10:00:01/10:00:19 三次 DISCONNECTED → Android 框架 `EthernetDataTracker` 广播链路状态 0 → EasyConnect `SvpnActivity.onEthStateChanged(disconnected)` → `TgsConn` 断开 TGS/SPICE 虚拟桌面会话。 - **根本原因**：10-12 全天 eth0 | 1：根因（物理链路抖动）；2：根因（中间网络/安全设备拦截，历史 Q2026030900224 高相似同向）；3：根因（中间网络/VLAN，历史 Q2026022701129 同向）；4：根因（代码侧"断线后不自动恢复"体验）；5：根因（辅助，低优先）；日志锚点：`SvpnActivity.onEthStateChanged(disconnected)`、`TgsConn`；可靠度 75% |
| Q2026101600092 | 修改连接模式（默认模式 → 直连模式）后，客户端在资源选择界面点击资源时连接超时；重新登录用户后恢复正常。 | 终端对 VM 真实 IP 10.94.11.53:13508 的 TCP 连接在 3000ms 内握手未完成（`srap_tcp.cpp connect to host timeout:3000, error(115)`，error(115)=EINPROGRESS 表示 SYN 无响应），反复重连始终失败。 - **根本原因**：VDC 将该资源下发为 `rc_mode=1`（= `SRAP_LINK_MODE_DIRECT` 强制直 | 1：根因（首选）；2：根因（若确需直连）；3：根因机制（产品侧改进建议）；4：体验缺陷（辅助）；日志锚点：`srap_tcp.cpp connect to host timeout:3000, error(115)`、`rc_mode=1`、`SRAP_LINK_MODE_DIRECT`、`srap_transport_connect_pre()`；可靠度 92% |
| Q2026101900972 | 使用中会出现卡顿，卡顿的时候会出现白屏和登出的情况 | 工单故障窗（10-20 07:00~09:00）内终端与虚拟机均处于关机态，无 SPICE 会话；日志中全部 SPICE 断连签名（`disconnected by remote server` + `_error 15` + `disconnect_type 1`）均伴生于每日傍晚关机时刻。 - **根本原因**：10-19 傍晚环境级统一跨夜停机（VM 20:10:11 有序 poweroff、终端 20:11:07 有序关机，相隔 | 1：工单时间偏差；2：环境级统一停机；3：断连签名误判风险；4：假设 2（已证伪，转为保留观测项）；5：白屏代码隐患（独立跟踪项）；6：10-13 20:18 mutex 退出栈（低优先）；日志锚点：`disconnected by remote server`、`_error 15`、`disconnect_type 1`；可靠度 95% |
| Q2026102100195 | 用户登录 VDI 后，连接资源时一直卡在"获取桌面资源成功，正在连接会话"页面，随后弹出"检测到客户端组件连接超时，打开虚拟桌面失败，请稍后再试"。 | SPICE 主通道 TCP 建连成功后约 5 秒被远端发 FIN 优雅关闭（`srap_tcp.cpp read()==0`，`_error 15=SPICEC_ERROR_CODE_DISCONNECT`），显示/播放等后续通道从未建立；同时 UDP 网络探测通道不通。客户端进入"建连 → 5s 被断 → 重连"循环，最终 120s 父进程超时弹出"客户端组件连接超时"。 - **根本原因**：**根因属地未定论，两类主张并存**：  | 1：主张 A（终端侧链路）；2：主张 A（网关/VPN 安全网关空闲超时）；3：主张 B（服务端/VM 侧）；4：待验证（FIN 归属确认，前置）；5：待验证（多终端/系统性）；6：待验证（H4 SDT/wan 优化）；日志锚点：`srap_tcp.cpp read()==0`、`_error 15=SPICEC_ERROR_CODE_DISCONNECT`、`CARRIER`、`res_state=3`；可靠度 52% |

