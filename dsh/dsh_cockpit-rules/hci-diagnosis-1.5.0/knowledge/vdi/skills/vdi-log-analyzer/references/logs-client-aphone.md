# aphone客户端 日志知识库

> 本文档由平台架构文档 `references/client-platform-aPhone.md` 的"日志文件"章节抽取并补充而成；
> §3.7 业务链路关键节点日志依据 `references/client-aPhone-业务流程.md`（VDI5.9.6R1，源码核对）整合。
> 用途：指导 LLM 在排障时按本端类型分析问题相关日志。

## 1. 日志目录结构

> 本节由「1.1 布局树（顶层分区）+ 1.2 目录规则表（行自包含，含完整相对路径）」组成。

所有日志文件默认存放在 `/sdcard/sangfor/` 目录下。

### 1.1 布局

```
/sdcard/sangfor/
├── process/          # 各进程独立日志
├── history_logs/     # 历史 logcat 日志（最多 10 个文件，每个 ≤5MB）
├── crash/            # 崩溃日志文件
├── AndroidClient.log # Java 层主日志文件
├── DeviceInfo.log    # 设备信息日志（打包时生成，Android 版本、型号等）
└── appversion.log    # 应用版本日志（打包时生成，当前版本号）
```

### 1.2 目录规则表

| 目录（完整相对路径） | 日志文件 | 用途 | 归档/时效 | 读取方式 | 注意 |
|---|---|---|---|---|---|
| `/sdcard/sangfor/` | `AndroidClient.log` | Java 层主日志文件 | — | 文本 | — |
| `/sdcard/sangfor/process/` | `*.log` | 各进程独立日志（子进程独立日志） | — | 文本 | — |
| `/sdcard/sangfor/history_logs/` | `logcat.log` | 历史 logcat 日志（滚动保留） | 最多 10 个文件，每个 ≤5MB | 文本 | — |
| `/sdcard/sangfor/crash/` | `*.log` | 崩溃日志文件（崩溃捕获日志） | — | 文本 | — |
| `/sdcard/sangfor/` | `DeviceInfo.log` | 设备信息日志（Android 版本、型号等） | — | 文本 | 打包时生成 |
| `/sdcard/sangfor/` | `appversion.log` | 应用版本日志（当前版本号） | — | 文本 | 打包时生成 |

> 说明：日志目录位于外部存储 `/sdcard/sangfor/`，取日志需通过 `adb pull /sdcard/sangfor/` 导出，或在应用内通过日志打包功能（`Log.packLogs`）打包后导出。

## 2. 日志文件清单

| 日志文件 | 所属模块 | 格式 | 说明 |
|---|---|---|---|
| AndroidClient.log | Java 应用主程序 | "时间 [ pid/ tid ] 级别 TAG: 日志内容" | Java 层主日志文件 |
| process/*.log | 子进程（各 Native 库进程） | 与主日志格式相同 | 各进程独立日志 |
| logcat.log | 系统日志（logcat） | threadtime 格式 | 历史 logcat 日志（最多 10 个文件，每个 ≤5MB） |
| crash/*.log | 崩溃捕获 | 包含完整的 logcat 输出 | 崩溃日志文件 |
| DeviceInfo.log | 设备信息 | Android 版本、型号等 | 打包时生成 |
| appversion.log | 应用版本 | 当前版本号 | 打包时生成 |

> 日志级别（位于 Log.java，由 `Log.enableDebugLevel` 控制）：ERROR=0 / WARN=1 / INFO=2（Release 默认）/ DEBUG=3（Debug 默认）。
> 日志 API：`Log.error/warn/info/debug(String tag, String msg)`，打包：`Log.packLogs(File zipFile)`。
> TAG 用于区分模块（如 TgsConn/NgsConn/AuthActivity/RdpSession 等），排障时按 TAG 过滤定位。

## 3. 关键日志列表

按问题类别组织（基于源文档 `## 功能列表` 章节分类）：

### 3.1 登录认证问题

- 看日志：`AndroidClient.log`（过滤 TAG: `AuthActivity`）+ `process/*.log`（CSAgent/VDC 相关进程）
- 关键字：`AuthActivity` / `PasswordAuth` / `CertAuth` / `SSO` / `CSAgent` / `VDC` / `Radius` / `Token`
- 关注：认证失败错误码、证书校验失败、SSO 单点登录失败、Radius 服务器无响应、VDC 通信异常

### 3.2 远程桌面 / 显示问题

- 看日志：`AndroidClient.log`（过滤 TAG: `TgsConn` / `NgsConn` / `RdpSession` / `DisplayChannel`）+ `process/*.log`（libatgs / libngs / libmix264clnt / libsgax 进程）
- 关键字：`TgsConn` / `NgsConn` / `RdpSession` / `DisplayChannel` / `MJPEG` / `GLZ` / `H.264` / `mix264` / `sgax` / `bitmap` / `cache`
- 关注：TGS/NGS 连接失败、画面不渲染/花屏、3D 虚拟机解码失败、分辨率/DPI 同步异常、位图压缩解压失败

### 3.3 远程应用 / 虚拟通道问题

- 看日志：`AndroidClient.log`（过滤 TAG: `RappTray` / `RappComVChannel` / `*VChannel`）+ `process/*.log`（libtgsdvc / libtvcmmr / libtvcmmfr / libtvcdr 进程）
- 关键字：`RappTray` / `RappComVChannel` / `ClipboardVChannel` / `SoundVChannel` / `AudinVChannel` / `TsmfVChannel` / `MmfrVChannel` / `FileSystemVChannel` / `PrinterVChannel` / `DkeyVChannel`
- 关注：远程应用窗口不显示、剪贴板同步失败、音频重定向无声/录音失败、多媒体重定向卡顿、Flash 重定向失败、文件系统重定向失败、打印机重定向失败、USB Key 重定向失败

### 3.4 USB / 外设问题

- 看日志：`AndroidClient.log`（过滤 TAG: `USBDeviceVChannel` / `UsbTrayVChannel` / `DkeyVChannel`）+ `process/*.log`（libusbkey / libtgsusbtray 进程）
- 关键字：`USBDevice` / `UsbTray` / `libusb` / `usbkey` / `Dkey` / `UsbHostManager`
- 关注：USB 设备未识别、USB 重定向失败、USB Key 安全认证设备重定向失败、设备占用冲突

### 3.5 网络问题

- 看日志：`AndroidClient.log`（过滤 TAG: `NetDetectManager` / `TCAgentProxy`）+ `process/*.log`（libnetdetectlog 进程）+ `logcat.log`
- 关键字：`NetDetect` / `TCAgentProxy` / `tcp` / `socket` / `timeout` / `reconnect` / `heartbeat` / `SSL` / `VPN`
- 关注：网络探测失败、TCP/SSL 连接失败、心跳超时断连、重连失败、VPN 隧道建立失败、线路切换异常

### 3.6 崩溃 / 启动问题

- 看日志：`crash/*.log` + `AndroidClient.log`（无 TAG 的崩溃行）+ `logcat.log`
- 关键字：`FATAL` / `ANR` / `SIGSEGV` / `SIGABRT` / `AndroidRuntime` / `uncaught exception` / `native crash` / `tombstone`
- 关注：启动闪退、Native 库崩溃（libatgs/libngs/libsgax 等）、ANR 主线程阻塞、内存溢出 OOM

## 3.7 业务链路关键节点日志（按链路索引）

> 依据《client-aPhone-业务流程.md》（VDI5.9.6R1，源码核对）§1-§12 关键节点日志整合。aPhone 日志统一在 `/sdcard/sangfor/AndroidClient.log`（Java 层）与 `/sdcard/sangfor/process/*.log`（JNI 进程层）输出，按 TAG 过滤区分；源码行号引用 `*.java` 文件便于核对。
>
> **资源支持范围提醒**：aPhone 仅支持 sbc1 远程应用（NGS 协议）、**不支持 sbc2 / pc 工作站资源**、不启用 SDX 协议。若日志出现 SDX/SRTP/H.264(sbc) 链路，需核实问题类型。

### 3.7.1 连接 VDC（ConnectActivity / SvpnActivity）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 启动 EasyConnect | `开始EasyConnect，请稍候...` | - | ConnectActivity.java |
| 开始 connect 异步 | `start connectAsync <addr>` | - | ConnectActivity.java |
| VDC 证书校验入口 | `1. try to verify VDC Server Cert.` | - | ConnectActivity.java |
| 证书校验结果 | `Certificate validation successful` | `Certificate validation failed` | ConnectActivity.java/1802 |
| 选路结果 | `select line success, domain addr:<d>, the realry addr:<r>` | `selectLineError isSelectLineSuccess=false, errorCode: <code>` | ConnectActivity.java/1531 |
| 需要升级 | - | `need to update..........` | ConnectActivity.java |
| 进入 RC/RDP 界面 | `this is rc activity` / `this is rdp activity` | - | SvpnActivity.java/171 |
| 用户主动注销 | `<logout_by_user_action>` | - | SvpnActivity.java |
| TimeQuery 超时注销 | `<logout_by_timequery>` | - | SvpnActivity.java |
| 注销请求 | `send logout.` / `send logout request` | `request service exception:<url>` | SvpnActivity.java/451/457 |
| UDM 场景注销 | `udm scene logout vdc` | `udm scene logout vdc request service exception` | SvpnActivity.java/411 |
| TimeQuery binder | - | `fail to get TimeQry binder.` | SvpnActivity.java |

### 3.7.2 APK 升级（DownloadApkActivity）

> aPhone 仅支持 APK 升级（无 ROM/Recovery 路径，与 android4/android8 瘦终端不同）。

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 检测到需要升级 | - | `need to update..........` | ConnectActivity.java |
| HTTPS 初始化 | - | `Failed init https connection: <msg>` | DownloadApkActivity.java |
| HTTP 响应码 | `HTTP response code: <code>` | - | DownloadApkActivity.java |
| 下载请求 | - | `Failed request apk file: <msg>` / `Cannot download apk httpconn is null.` | DownloadApkActivity.java/129 |
| HTTPS URL 连接 | - | `init https url connection fail.` / `https connection fail.` | DownloadApkActivity.java/209 |
| 用户中断下载 | - | `Download apk file, disconnect` | DownloadApkActivity.java |
| 触发安装 | `goto install <apkName>` | - | DownloadApkActivity.java |

### 3.7.3 登录认证（AuthActivity / Authentication）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 启动认证 Activity | `<start_auth_activity>` | - | AuthActivity.java |
| 初始认证信息 | `mInitialAuth:<init>,guestauth:<g>,mAuthWinType:<t>` | - | AuthActivity.java |
| 预认证成功 | `doPreAuthSuccess` | - | AuthActivity.java |
| 自动登录 | `check auto login` / `auto login` / `guest auto login` | - | AuthActivity.java/3494/3503 |
| 认证任务启动 | `Authentication task started. (type: <t>)` | - | AuthActivity.java |
| 当前/上次认证类型 | `current auth type: <t> last auth type:<l>` | - | AuthActivity.java |
| 认证结果 | `authType = <t>` / `authResult = <r>` | - | AuthActivity.java/1954 |
| 取消认证 | `Authentication cancelling.` / `Authentication cancelled.` | - | AuthActivity.java/1829 |
| preAuth 请求 | `preAuthenticate url: <url>` | - | Authentication.java |
| 加入加密参数 | `Added data parameter to login_auth.csp request<data>` | `build login request params failed.` | Authentication.java/273 |
| 网络异常 | - | `Network exception.` | Authentication.java/376 |
| XML 解析 | `xml length: <n>` | `Invalid result field.` | Authentication.java/466 |
| Google 二次绑定 | `showGoogleBindAuthDialog <auth>` / `showGoogleAuthDialog <auth>` | - | AuthActivity.java/3345 |
| Google 预任务结果 | `handlGoogleAuth googlePreTask result:<r>` | - | AuthActivity.java/3333 |
| getNextAuthState | `google: getNextAuthState -> <s> isBindTotp:<b>` | - | AuthActivity.java |
| 会话超时 | - | `processSessionTimeout` | AuthActivity.java |
| 短信认证 | `ENTER-key pressed to sms-auth` | - | AuthActivity.java |
| UKey 认证 | - | `Auth task -> usb key auth onCancelled.` | AuthActivity.java |
| XWalk 绑定 | - | `Bind XWalkViewService failed!` | AuthActivity.java（UKey 认证不可用） |

> **多因素链**：`RESULT_NEXT(2)` 触发递归创建下一认证（PasswordAuth→SmsAuth/TokenAuth/GoogleAuth 等）。
> **csp 接口**：`/por/login_auth.csp`（统一认证入口）；自动登录使用缓存的 twfid/凭据；UDM 心跳 `DEF_HEART_BEAT=60s`，超时触发 `processSessionTimeout`。

### 3.7.4 获取资源列表（DataManager / RDPVisitor）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 更新客户端信息 | `update client info` | - | DataManager.java |
| VDC 地址 | - | `vpn address is null.` | DataManager.java |
| HTTP 查询 | `http query, url:<url>` | `http query failed, url:<url>` / `requestStringWithURL failed.` | DataManager.java/188/193 |
| 访问桌面资源 | `visit rdp desktop resource.` | - | RDPVisitor.java |
| 访问应用资源 | `visit rdp application resource.` | - | RDPVisitor.java |
| 不支持的 RC | - | `UnSuport RDP RC, svc is <svc>` | RDPVisitor.java（仅桌面+sbc1） |
| 声音策略 | `plcSoundEnable:<p>, locSoundEnable:<l>` | - | RDPVisitor.java |
| 设计模式 | `read design mode <m>` | - | RDPVisitor.java |

> **csp 接口**：资源列表走 `vdi_list.csp`；不支持 sbc2/pc 工作站（不启用 SDX）。

### 3.7.5 访问虚拟机资源（tgs / TsComm / RdpManager / TgsConn）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 查询参数 | - | `Query configure, but invalid param, bundle:<b>, csService:<c>` | TsComm.java |
| 开始查询 VDC | `<begin_connect_vdc_for_query>` | - | TsComm.java |
| 查询任务被取消 | - | `the query conf task has been cancel.` | TsComm.java/474 |
| 完成查询 | `<finish_query_conf_and_report>` | - | TsComm.java |
| 发送查询消息 | `<begin_send_query_message>` → `<end_send_query_message> flag:<f>` | - | TsCommVDI40.java/105 |
| 接收 VDC 回复 | `<begin_recv_query_reply_from_vdc>` → `<end_recv_query_reply_from_vdc>` | - | TsCommVDI40.java/516 |
| DeskPolicy 解析 | `parsing DeskPolicy...` / `Init others of deskpolicy` / `Init Usb module of deskpolicy` | `desk policy is invalid` | TsCommVDI40.java/149 |
| 摄像头策略 | `CameraOptimization mode:<m> fps:<f> level:<l>` | - | TsCommVDI40.java |
| 解析配置失败 | - | `<parse_conf_from_vdc_failed>` | TsCommVDI40.java |
| 开始访问资源 | `begin visit resource of <type>, rcId <id>` | - | RdpManager.java |
| 取消访问 | - | `cancel to visit resource.` / `do not current visiting resouce.` | RdpManager.java/920/1140 |
| 查询虚拟机配置 | `<begin_query_vdesk_conf>` | - | RdpManager.java |
| 查询结果 | `<query_conf_success_and_ok>` | `onQueryConfFinished, error:<err>` | RdpManager.java/1155 |
| 内存不足 | - | `<rdp_sys_res_insufficient>, Exception:<m>` | RdpManager.java |
| 访问失败 | - | `<rdp_visit_rc_fail>, Exception:<m>` | RdpManager.java |
| 连接成功 | `<rdpsession_connect_success>` | - | RdpManager.java |
| 会话开始连接 | `<rdpsession_begin_to_connect>` | `The session is connecting or has been closed, so don't connect again.` | RdpSession.java/291 |
| SGAX 标志 | `RdpSession: SGAX Graphic = <g>` | - | RdpSession.java |
| 用户策略 | `user policy:linkMode:<l> mix264Enable:<m> proxy:<p>` | - | TgsConn.java |
| 开始连接 | `Tgs begin to connect , timeout:<t>` | - | TgsConn.java |
| 主循环启动 | `Tgs start main loop.` / `Tgs Thread start.` / `Tgs Thread end.` | `main thread is not null, and status is:<s>` | TgsConn.java/404 |
| 中断异常 | - | `TgsConn InterruptedException` | TgsConn.java |
| 不支持通道 | - | `unsuport connected type <t>` | TgsConn.java |
| 通道连接/断开回调 | `onChannelConnected channels type:<t>` / `rdpConn onChannelDisconnected type:<t>` | - | TgsConn.java/819 |
| MMFR 通道 | `onMMFRChannelConnected` | - | TgsConn.java |
| 高负载重试 | - | `retry query, mTimesRetryHighLoad:<n>` / `<vdi_error_qry_vdi_high_load>` | TgsConn.java/494 |
| VMP 维护 | - | `<vdi_error_qry_vmp_maintance_mode>` | TgsConn.java |
| VM 关机/开机中 | - | `<query_result_state_shutdown>` / `<query_result_state_poweroning>` | TgsConn.java/523 |
| 查询断开 | - | `<query_result_state_disconnect>` | TgsConn.java |
| 查询成功重连 | `<query_success_and_reconnect>` | - | TgsConn.java |
| 开始重连 | `<tgs_begin_to_reconnect> <t> ms mFirstReconn:<f> agent:<a>` | - | TgsConn.java |
| 重连查询 | `<query_conf_for_reconnect>` | - | TgsConn.java |
| disconnect | `call post tgsconn disconnect msg` / `Tgs begin to disconnect, current status is <s>` | - | TgsConn.java/647 |
| 销毁实例 | `begin to destroy tgs instance.` → `Tgs success to destroy instance.` | - | TgsConn.java/699 |
| 关闭实例 | `Tgs begin to close instance.` → `Tgs success to close end.` | - | TgsConn.java/725 |
| 通知 guest IP/MAC | `send a request to Guest agent for Guest IP and Mac` | `agent is not ready or rdpConnListener is not init.` | TgsConn.java/1252 |
| 发送登录信息 | `sendVDILogonWinInfo: options.loginMode:<m>` / `sendVDeskClientInfo: IP:<ip>; version:<v>` / `sendVDeskAuthInfo:options.loginMode:<m>` | `IP address format errors` / `MAC address format errors` / `Client version's length extends the max` | TgsConn.java/1391/1429/1353/1362/1382 |
| 发送硬件 SN | `sendHardSNInfo: SN:<sn>` | - | TgsConn.java |
| 发送客户端类型 | `sendClientType: <t>` | - | TgsConn.java |
| 发送用户策略 | `send user policy, data:<d>, send count:<n>` | - | TgsConn.java |
| 设置分辨率 | `调整分辨率` / `requestResolution width <w> height<h>` / `<begin_set_display_resolution>` | `resolution <w> * <h> is not surported, so the resolution <rw> * <rh> is setted` | TgsConn.java/1844/1878 |
| rdpView 未就绪 | - | `rdpViewActivity is not ready, setDisplayResolution later w:<w>, h:<h>` | TgsConn.java |
| sgax 关闭重连跳过 | `sgax graphic disable. No need to reconnect.` / `No need to reinit sgax control.` | - | TgsConn.java/1110 |
| sgax 不支持分辨率 | - | `sgax 不支持当前流的分辨率,通知虚拟机同步分辨率.` | TgsConn.java |
| sgax 客户端分辨率 | `sgax_set_client_resolution w:<w>, h:<h>, sw:<sw>, sh:<sh>` | - | TgsConn.java |
| sgax 认证成功 | `Tgs SGAX auth success, set default resolution:<w>x<h>` | - | TgsConn.java |
| sgax 2.0 支持 | `recv agent msg support sagx2.0` | - | TgsConn.java |
| 网络信息上报 | `recv agent msg send client net info start` | - | TgsConn.java |
| 收到 agent 消息 | `tgs conn receive msg:<t>` | - | TgsConn.java |
| 未知状态 | - | `unknows status, status is <s>` | RdpSession.java |
| 重连链路 | `reconnect don't switch links, current proto:<p>` / `reconnect switch links, next proto:<p>` / `reconnect deal options, current proto:<p>` | - | RdpSession.java/642/647 |
| 服务器断开 | - | `Session disconnected by server. <code>` | RdpSession.java |
| 远端关闭 | - | `Session closed by remote. <code>` | RdpSession.java |
| 重连失败 | - | `Session reconnect failed. <code>` | RdpSession.java |
| 网络离线 | `already is network offline, set ConnStatus RDP_STATUS_CLOSED_END` | - | RdpSession.java |
| 关闭状态 | `set ConnStatus = RDP_STATUS_CLOSED_END` | - | RdpSession.java |
| 教育重启 | `Edu reboot guest.` | - | RdpSession.java |
| UDM 被动关闭 | `udm scene passive resource send msg MSG_CLOSE_CUR_RDP_VIEW.` | - | RdpSession.java |

### 3.7.6 访问 sbc1 远程应用（ngs / NgsConn）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 开始连接 | `begin to rdp connect, timeout is <t>ms` | - | NgsConn.java |
| 主循环 | `rdp start main loop.` / `stop main loop.` | - | NgsConn.java/197 |
| 渲染循环 | `start render loop.` / `stop render loop.` | `bitmapThread thread is not null, and status is:<s>` | NgsConn.java/219/242 |
| 开始重连 | `begin to rdp reconnect, timeout is <t>ms` | `reconnect ngs reinit failed.` | NgsConn.java/296 |
| retainTime | `options.retainTime = <t>` | - | NgsConn.java |
| disconnect | `call rdpconn post disconnect msg` / `do ngsConn disconnect, curr status is:<s>` | - | NgsConn.java/371 |
| 销毁实例 | `begin to destroy rdp instance.` | - | NgsConn.java |
| 关闭 | `begin to close rdp.` → `rdp close end.` | - | NgsConn.java/450 |
| onActive | `rdp conn onActive` / `rdp conn deactive` | - | NgsConn.java/486 |
| SRAP 重连回调 | `rdpConn onChannelSrapReconn type:<t>` | - | NgsConn.java |
| SRAP 分辨率 | `dealSrapResolution, w:<w>, h:<h>` | - | NgsConn.java |
| bpp 更新 | `RdpConn update rdp bpp, bpp is <b>` | - | NgsConn.java |
| 不支持通道 | - | `unsuport connected type <t>` | NgsConn.java |
| NgsConn 异常 | - | `NgsConn process exception, <m>` | NgsConn.java |
| loop 结果 | `ngs loop result <r>, <s>` | - | NgsConn.java |
| JNI 异常 | - | `jni accur exception, type:<t>` | NgsConn.java |

> SRAP 重连比 SPICE 全量重连轻量；JNI 异常源于 NGS C 层（`aec_conn.c`/`aec_shell.c`）。

### 3.7.7 显示链路（分辨率 / sgax）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| supResolution | `RdpSession: in TgsConn :<n>` | - | TgsConn.java |
| 策略 EnableVideoRedirect | - | `didn't find string:EnableVideoRedirect="1"` | TgsConn.java |
| 策略替换 | `user policy after replacement:<p>` | - | TgsConn.java |
| onSettingsChanged | `onSettingsChanged w:<w>, h:<h>, flag:<f>, sw:<sw>, sh:<sh>` / `onSettingsChanged screenWidth:<w>, screenHeight:<h>` | - | TgsConn.java/1849 |
| 2k 容量 | `2k capacity = <c>` | - | TgsConn.java |
| 不支持分辨率 | - | `resolution <w> * <h> is not surported, so the resolution <rw> * <rh> is setted` | TgsConn.java |
| getRecentResolution | `getRecentResolution ret width:<w> height:<h>` | - | TgsConn.java |
| 收到 agent 消息 | `tgs conn receive msg:<t>` | - | TgsConn.java |
| 重置分辨率 | `xxx reset:<w> height <h>` / `mFirstConn:<f> domain:<d> reset:<r>` | - | TgsConn.java/1981 |
| 请求分辨率 | `requestResolution:<w>x<h>` | - | TgsConn.java |
| sgax 不支持分辨率 | - | `sgax 不支持当前流的分辨率,通知虚拟机同步分辨率.` | TgsConn.java |
| 发送分辨率支持列表 | `send resolution support list` | - | TgsConn.java |
| 播放器不支持 | - | `<unable_resolution_on_player>` | TgsConn.java |
| Flash 未安装 | - | `flash player is not install!` | TgsConn.java |
| Flash 列表空 | `Flash players is emptry, ignore volume change.` | - | TgsConn.java |

> 3D 虚拟机走 sgax 硬解 SurfaceView；2D 走 QBitmap 软渲染或 mix264client HEDC 解码。分辨率不支持时自动降级到 `getRecentResolution`。

### 3.7.8 键盘 / 鼠标输入

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 扫码不支持 | - | `send key event, but scanCode unSupported, scanCode is <s>` | RdpKeyListener.java |
| 同步键 | `sendKbSynchronize flags:<f>` | - | RdpKeyListener.java |
| KEYCODE_ENTER | `keyCode == 160` / `KeyEvent.KEYCODE_ENTER` | - | AuthActivity.java |
| 鼠标位置更新 | `onUpdateCursorPos 鼠标左键 MotionEvent.ACTION_MOVE <x> <y>` | - | RdpSession.java |
| 旋转屏 logoff | `如果是远程应用或者是共享桌面且无会话保持，则需要发送一个logoff消息` | - | RdpSession.java |
| 会话未就绪 | - | `The session is not connected, so can't been disconnected.<h> getWidth<w>` | RdpSession.java |

> 不支持的扫描码直接丢弃；同步键在连接/重连后主动 `sendKbSynchronize`；组合键通过 `comWriteVChannel.sendMessage(SHELL_CMT_*)` 发送，不走标准扫描码路径。

### 3.7.9 音频播放（SoundVChannel / SoundHandle / SoundPlayer）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 播放器打开延迟 | `snd player open delay=<d>` | - | SoundVChannel.java |
| 播放器格式 | `snd player2 formatType=<f>` | - | SoundVChannel.java |
| 播放器音量 | `snd player volume=<v>` | - | SoundVChannel.java |
| 未知类型 | - | `sound channel unkown type:<t>` | SoundVChannel.java |
| 处理消息 | `rdp sound handle type:<t>` | - | SoundHandle.java |
| 句柄 active | `sound handle active.` / `sound handle deActive.` | - | SoundHandle.java/162 |
| 句柄 init | `sound handle init begin.` → `sound handle init end.` | - | SoundHandle.java/220/271 |
| 句柄 start | `sound handle start begin` → `sound handle start end.` | `sound handle start failed.` | SoundHandle.java/285/292 |
| 句柄 stop | `sound handle stop` / `sound handle loop exit` | - | SoundHandle.java/324 |
| setVolume | `sound handle setVolume left:<l> right:<r>` | - | SoundHandle.java |
| setFormat | `sound handle setformat...<f>` / `sampleRateInHz = <r>` | - | SoundHandle.java/361 |
| SoundPlayer active | `active sound player.` / `deActive sound player.` | - | SoundPlayer.java/66 |
| SoundPlayer start/stop | `start sound player.` / `stop sound player.` | - | SoundPlayer.java/109 |
| SoundPlayer close | `begin close player.` → `close player success.` | - | SoundPlayer.java/164 |

> 启动失败 `sound handle start failed` → AudioTrack 初始化失败，本次会话无音频；前后台切换 `deActive` 暂停播放线程。

### 3.7.10 USB 映射（USBDeviceVChannel / USBDeviceConnProxy）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 通道类型不支持 | - | `unsuport usbDevice channel type:<t>` | USBDeviceVChannel.java |
| 发送 InitOk | `sendUSBVChannelReqInitOk` / `onUSBDeviceReqInitOk.` / `onSendUSBVChannelInitOkRep` | - | USBDeviceVChannel.java/236/330 |
| 发送连接请求 | `sendUSBDeviceConnReq, record deviceID <id>` / `onSendUSBDeviceConnReq, record deviceID <id>` | - | USBDeviceVChannel.java/358 |
| 发送断开请求 | `sendUSBDeviceDisconnReq, record deviceID <id>, isForce <f>` / `onSendUSBDeviceDisconnReq, record deviceID <id>, action <a>` | - | USBDeviceVChannel.java/474 |
| 发送断开响应 | `sendUSBDeviceDisconnRep, record deviceID <id>, result <r>` / `onSendUSBDeviceDisconnRep, record deviceID <id>, result <r>` | - | USBDeviceVChannel.java/515 |
| 收到连接响应 | `onUSBDeviceRepConn, deviceID:<id>, size:<s>, status:<s>` | - | USBDeviceVChannel.java |
| 收到断开请求/响应 | `onUSBDeviceReqDisconn, deviceID:<id>` / `onUSBDeviceRepDisconn, deviceID:<id>, size:<s>, status:<s>` | - | USBDeviceVChannel.java/291 |
| 启动超时 | `startUSBDeviceReqTimeout, type is <t>, deviceID is <id>` | - | USBDeviceVChannel.java |
| KeepAlive | `onSendUSBDeviceKAReq, record deviceID <id>` | - | USBDeviceVChannel.java |
| 连接超时 | - | `onSendUSBDeviceConnReqTimeout` / `onSendUSBdeviceDisconnReqTimeout` | USBDeviceVChannel.java/550 |
| rdpConn 未连接 | - | `current rdpConn status is unconnected.` | USBDeviceVChannel.java |
| record 状态非 REMOTED | - | `current record status is not REMOTED.` | USBDeviceVChannel.java |
| 不在 JNI usb map | - | `current record is out of jni usb map.` | USBDeviceVChannel.java |
| 远端关闭 | - | `current usb record has been close by remote system.` | USBDeviceVChannel.java |
| 不支持消息 | - | `unsuport message what <w>` | USBDeviceVChannel.java |
| record 为空 | - | `usb record is null.` | USBDeviceVChannel.java |
| 异常 | - | `Exception:<m>` | USBDeviceVChannel.java |
| 收到连接响应 | `recvUSBDeviceRepConn, deviceID <id>, result <r>` | - | USBDeviceConnProxy.java |
| 找不到 record | - | `do not find record by deviceID <id>` | USBDeviceConnProxy.java/170 |
| record 状态错误 | - | `record status is not USB_STATUS_REMOTEING.` | USBDeviceConnProxy.java |
| JNI 更新失败 | - | `JNI updata usb map fail.` | USBDeviceConnProxy.java |
| 收到断开请求 | `recvUSBDeviceReqDisconn, deviceID <id>` | - | USBDeviceConnProxy.java |

> 重定向前提：必须先建立 SPICE/NGS USB 通道；aPhone 受 Android 系统权限模型限制，需用户授权 USB 设备访问。

### 3.7.11 常见问题 → 目标日志快速定位表

| 问题现象 | 优先查看日志 / TAG | 关键字 |
|---------|-------------------|--------|
| 连不上 VDC / 反复重启 | AndroidClient.log（`ConnectActivity`、`SvpnActivity`） | `Certificate validation failed`、`selectLineError`、`need to update` |
| 注销异常 / UDM 场景 | AndroidClient.log（`SvpnActivity`） | `<logout_by_user_action>`、`udm scene logout vdc`、`fail to get TimeQry binder.` |
| APK 升级失败 | AndroidClient.log（`DownloadApkActivity`） | `Failed init https connection`、`init https url connection fail.`、`Cannot download apk httpconn is null.` |
| 登录失败 / 认证异常 | AndroidClient.log（`AuthActivity`、`Authentication`） | `Network exception.`、`Invalid result field.`、`Bind XWalkViewService failed!`、`processSessionTimeout` |
| Google 二次认证绑定失败 | AndroidClient.log（`AuthActivity`） | `showGoogleBindAuthDialog`、`getNextAuthState`、`isBindTotp:false` |
| 资源列表为空 / 加载失败 | AndroidClient.log（`DataManager`、`RDPVisitor`） | `vpn address is null.`、`http query failed`、`UnSuport RDP RC` |
| 虚拟桌面打不开 | AndroidClient.log（`TsComm`、`TsCommVDI40`、`RdpManager`） | `parse_conf_from_vdc_failed`、`desk policy is invalid`、`rdp_visit_rc_fail`、`rdp_sys_res_insufficient` |
| 虚拟桌面黑屏 / 分辨率异常 | AndroidClient.log（`TgsConn`）+ process/*.log（libmix264clnt/libsgax） | `resolution ... is not surported`、`unable_resolution_on_player`、`sgax 不支持当前流的分辨率`、`mix264`、`sgax` |
| 远程应用（sbc1）异常 | AndroidClient.log（`NgsConn`、`NGS`）+ process/*.log（libngs） | `reconnect ngs reinit failed`、`NgsConn process exception`、`jni accur exception` |
| 会话反复重连 / 链路切换 | AndroidClient.log（`RdpSession`、`TgsConn`） | `reconnect switch links`、`Session disconnected by server`、`Session closed by remote`、`query_result_state_disconnect` |
| 高负载 / 维护模式 | AndroidClient.log（`TgsConn`） | `vdi_error_qry_vdi_high_load`、`vdi_error_qry_vmp_maintance_mode`、`query_result_state_shutdown` |
| 声音没声音 / 录不了音 | AndroidClient.log（`SoundVChannel`、`SoundHandle`、`SoundPlayer`） | `sound handle start failed`、`sound channel unkown type`、`plcSoundEnable` |
| Flash / 视频重定向不播放 | AndroidClient.log（`TgsConn`） | `flash player is not install!`、`unable_resolution_on_player`、`EnableVideoRedirect` |
| USB 设备映射不上 | AndroidClient.log（`USBDeviceVChannel`、`USBDeviceConnProxy`） | `JNI updata usb map fail`、`out of jni usb map`、`close by remote system`、`unsuport usbDevice channel type` |
| 启动闪退 / Native 崩溃 | crash/*.log + AndroidClient.log + logcat.log | `FATAL`、`ANR`、`SIGSEGV`、`SIGABRT`、`AndroidRuntime`、`tombstone` |
| 网络探测 / 重连失败 | AndroidClient.log（`NetDetectManager`、`TCAgentProxy`）+ logcat.log | `NetDetect`、`tcp`、`socket`、`timeout`、`heartbeat`、`SSL` |

## 4. 错误日志白名单

| 错误关键字/错误码 | 出现日志 | 原因说明 | 是否可忽略 |
|---|---|---|---|
| Heartbeat timeout（单次） | AndroidClient.log | 单次心跳超时后自动重连，连续多次才视为断连 | 是 |
| logcat.log 滚动 | history_logs/logcat.log | 历史日志滚动备份（最多 10 个、每个 ≤5MB），非业务错误 | 是 |
| 线路探测失败（单条） | AndroidClient.log | 多线路场景下单条线路探测失败属正常切换流程 | 是 |
| USB 设备占用冲突（外接其他应用） | AndroidClient.log / process/*.log | USB 设备被本地其他应用占用时记录，非客户端 bug | 是 |
| Native 库初始化告警（非致命） | process/*.log | 部分 Native 库初始化阶段的告警不影响主流程 | 是 |
| `SLOGW clipboard_received for unsupported type` | spice-gtk 日志（`gtk/spice-gtk-session.c`） | 剪贴板格式不支持，跳过 | 是 |
| `SLOGW [mix264frag] alloc pdu failed, skip this frame` | channel-display 日志 | 单帧 PDU 分配失败被跳过 | 视场景 |
| `SLOGW nmsd_wait_timeout value invalid, set value default!` | channel-usbredir 日志 | 配置非法回落到默认值 | 是 |
| `SLOGW Unsupported GDK Windowing platform.` | spice-gtk 日志 | 键位映射走默认表 | 是 |
| `LOGI PKCS11 init already!` | crypto 日志（`ndk/openssl/.../e_pkcs11.c`） | PKCS11 重复初始化，幂等 | 是 |

## 5. 分析工具（可选）

aphone 客户端无独立分析工具，按本知识库 §3 关键日志 + §4 白名单人工分析即可。

> 排障取日志方法：通过 `adb pull /sdcard/sangfor/ ./sangfor-logs/` 导出日志目录，或在应用内通过日志打包功能（`Log.packLogs(File zipFile)`）生成 zip 后导出。取到 `AndroidClient.log` / `process/*.log` / `logcat.log` / `crash/*.log` 后按 §3 TAG 过滤、按 §4 白名单过滤误报。
