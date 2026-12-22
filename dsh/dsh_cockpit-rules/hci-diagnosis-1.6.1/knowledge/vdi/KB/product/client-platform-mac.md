# mac客户端平台知识库

## 项目简介
macs客户端是深信服桌面虚拟化（VDI）产品的 macOS 客户端组件，采用 SPICE/NGS 协议实现独享桌面连接。项目采用 Objective-C/C++ 开发，包含多个独立的应用和库模块，通过进程间通信协作完成远程桌面功能。

## **mac客户端注意事项**
- VDI5.9.8版本才支持CS客户端，之前版本都是仅支持浏览器联动登录
- VDI5.9.8版本开始支持简单的usb外设（高拍仪、摄像头、u盘、ukey等）
- VDI5.9.8版本开始支持usbmagic
- 不支持串口设备映射和并口设备映射

## 模块列表

| 模块名称 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|--------|---------|
| SangforVDIClient | VDI5.9.8之前版本（不含VDI5.9.8）支持，macOS VDI客户端主应用，提供用户界面、资源管理、会话管理、托盘功能等核心功能 | `<终端代码路径>/SangforVDIClient` | SangforVDIClient.log |
| CSAgent | VDI5.9.8之前版本（不含VDI5.9.8）支持，客户端代理服务，与浏览器、云岫平台、atrust对接，获取配置和资源，管理会话状态 | `<终端代码路径>/CSAgent` | CSAgent.log |
| CSAgentProxy | VDI5.9.8之前版本（不含VDI5.9.8）支持，代理服务，用于进程间通信，转发CSAgent与主应用之间的消息 | `<终端代码路径>/CSAgentProxy` | CSAgentProxy_*.log |
| CSMonitor | VDI5.9.8之前版本（不含VDI5.9.8）支持，监控服务，监控系统状态和客户端运行状态，守护CSAgent进程 | `<终端代码路径>/CSMonitor` | CSMonitor.log |
| RVLSession | 远程虚拟桌面会话模块，提供远程桌面显示、剪贴板同步、水印、截图等功能 | `<终端代码路径>/RVLSession` | RVLSession.log |
| RSessionClient | NGS会话客户端，负责NGS协议连接、会话管理、远程应用管理、渲染显示 | `<终端代码路径>/RSessionClient` | RSession.log |
| SbcTaskbar | 远程应用任务栏，为远程应用提供本地Dock图标显示和交互，基于Qt实现 | `<终端代码路径>/SbcTaskbar` | SbcWidgetManager.log  |
| SbcWidgetManager | 远程应用组件管理器，管理任务栏和托盘图标的创建、更新、销毁，基于Qt实现 | `<终端代码路径>/SbcWidgetManager` | SbcWidgetManager.log |
| MouseEventListener | 全局鼠标事件监听器，监听全局鼠标事件用于远程应用交互 | `<终端代码路径>/MouseEventListener` | - |
| librvlclip | 剪贴板库，实现本地与远程桌面之间的剪贴板数据同步，支持DVC虚拟通道 | `<终端代码路径>/librvlclip` | rvlclip.log |
| libaudio | 音频库，实现远程桌面音频的采集和播放，支持多种采样率和格式 | `<终端代码路径>/libaudio` | audio.log |
| libvgpu | GPU虚拟化库，提供H264硬件解码、图形渲染加速功能，使用VideoToolbox | `<终端代码路径>/libvgpu` | - |
| libtgs | TGS是深信服桌面云基于SPICE协议封装的第三代协议，提供SPICE协议和DVC通道支持，基于Spice项目 | `<终端代码路径>/libtgs` | tgs.log |
| libmix264_clnt | H264/MIX264编解码客户端库，提供GLZ解码和H.264解码功能 | `<终端代码路径>/libmix264_clnt` | - |
| ngs | NGS是深信服桌面云基于SPICE协议封装的第二代协议（下一代），提供NGS远程桌面协议核心实现，基于FreeRDP | `<终端代码路径>/ngs` | RSession.log |
| Common | 公共基础库，包含日志、线程、锁、定时器、HTTP请求、XML解析、CMS消息等基础设施 | `<终端代码路径>/Common` | - |
| thirdPartLib | 第三方依赖库集合 | `<终端代码路径>/thirdPartLib` | - |
| sdxc-service | VDI5.9.8及以上版本支持，核心服务守护进程，插件化架构，管理VDC连接、用户认证、资源会话、USB设备、共享打印等 | `<sdxc代码>/sdxc-service` | sdxc_client.log |
| sdxc-agent  | VDI5.9.8及以上版本支持，终端本地守护进程，提供HTTP服务供第三方应用拉起客户端，管理USB Key认证，与service通过COM+nng通信 | `<sdxc代码>/sdxc-agent` | sdxc_agent.log |
| sdxc-client-qt  | VDI5.9.8及以上版本支持，Qt/QML主客户端UI，包含用户登录、资源列表、连接管理、主题切换等界面 | `<sdxc代码>/sdxc-client-qt` | sdxc_client.log |
| sdxc-ipc  | VDI5.9.8及以上版本支持，进程间通信封装层，基于nng，提供Request/Response、Bus、Pair、Publisher/Subscriber、Survey五种IPC模式 | `<sdxc代码>/sdxc-ipc` | - |
| sdxc-link  | VDI5.9.8及以上版本支持，动态库，被会话后子进程加载，通过IPC与service通信，管理资源会话的数据交互 | `<sdxc代码>/sdxc-link` | - |
| sdxc-client-proxy | VDI5.9.8及以上版本支持，客户端代理服务器（HTTP），兼容老Atrust联动VDI场景，支持嵌套登录，提供代理端口转发和消息转发 | `<sdxc代码>/sdxc-client-proxy` | - |
| sdxc-cfg  | VDI5.9.8及以上版本支持，配置管理，键值对存储（Protobuf序列化），支持local/server/user/res/install/module六类配置分离 | `<sdxc代码>/sdxc-cfg` | - |
| sdxc-log  | VDI5.9.8及以上版本支持，日志系统，动态库，RAII管理日志实例，支持文件和控制台输出，基于spdlog | `<sdxc代码>/sdxc-log` | - |
| sdxc-monitor  | VDI5.9.8及以上版本支持，进程守护监控，监控sdxc-agent、usbmagicd等子进程存活，定期喂心跳，崩溃后重启 | `<sdxc代码>/sdxc-monitor` | sdxc_monitor.log |
| sdxc-signal  | VDI5.9.8及以上版本支持，信号管理工具，命令行程序，用于发送、查询、监听跨进程信号 | `<sdxc代码>/sdxc-signal` | - |
| sdxc-share-printer | VDI5.9.8及以上版本支持，虚拟共享打印，跨平台打印服务，支持PDF打印任务管理，Windows/macOS/Linux平台实现分离 | `<sdxc代码>/sdxc-share-printer` | - |
| sdxc-uninstall-qt | VDI5.9.8及以上版本支持，卸载程序UI，Qt/QML独立卸载界面，包含卸载进度、组件选择、清理确认 | `<sdxc代码>/sdxc-uninstall-qt` | sdxc_uninstall.log |
| sdxc-update-qt | VDI5.9.8及以上版本支持，更新客户端UI，Qt/QML独立升级程序，包含版本检查、下载进度、更新控制（支持直接更新和回滚） | `<sdxc代码>/sdxc-update-qt` | sdxc_update.log |
| sdxc-webengine-preload  | VDI5.9.8及以上版本支持，WebEngine预加载工具（仅macOS），创建QWebEngineView预热Qt WebEngine进程 | `<sdxc代码>/sdxc-webengine-preload` | - |
| vdiDiagnosisTool  | VDI5.9.8及以上版本支持，Qt/QML诊断工具主UI，包含诊断主页、日志收集、客户端登录检查、操作记录查看等页面 | `<sdxc代码>/vdiDiagnosisTool/vdiDiagnosisTool` | vdiDiagnosisTool.log |
| diagnosisOuter  | VDI5.9.8及以上版本支持，诊断逻辑共享库，包含DrItem诊断项基接口（IDrItem）和具体诊断项实现 | `<sdxc代码>/vdiDiagnosisTool/diagnosisOuter` | - |
| diagnosisInner  | VDI5.9.8及以上版本支持，系统信息采集核心层，Windows/macOS/Linux平台特定实现，采集CPU/GPU/网络适配器/驱动版本等系统信息 | `<sdxc代码>/vdiDiagnosisTool/diagnosisInner` | - |
| libusbmagic_ctrl | VDI5.9.8及以上版本支持，USB映射控制库(USB管理界面UI进程加载) | `<usbmagic代码>/usbmagic/libusbmagic_ctrl` | — |
| libusbmagic_redir   | VDI5.9.8及以上版本支持，USB重定向库(客户端加载) | `<usbmagic代码>/usbmagic/libusbmagic_redir` | — |
| libusbmagic_common   | VDI5.9.8及以上版本支持，usb映射公共模块，通用代码、跨平台封装 | `<usbmagic代码>/usbmagic/libusbmagic_common` | — |
| usbmagicd  | VDI5.9.8及以上版本支持，USB映射管理服务程序 | `<usbmagic代码>/usbmagic/usbmagicd` | usbmagicd.log |


---

## 功能模块概览

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 会话管理 | SangforVDIClient | VDI客户端主入口，管理与服务端的会话连接，支持VDC/ATrust/UDM三种启动方式 | CSAgent |
| 托盘管理 | SangforVDIClient | 系统托盘图标管理，显示连接状态、消息通知，提供快捷操作菜单 | Service Manager |
| 用户配置请求 | SangforVDIClient | 认证成功后请求，请求用户相关的配置，访问conf.csp | 无 |
| 资源列表请求 | SangforVDIClient | 认证成功后请求，请求用户相关的资源列表，访问rclist.csp | 无 |
| 资源策略请求 | SangforVDIClient | 打开资源时，向vdc请求虚拟机的状态和策略，如果虚拟机是关机状态，会出发虚拟机开机，开机完成后，会返回虚拟机的策略 | 无 |
| 系统设置 | SangforVDIClient | 提供客户端配置界面，包括显示、音频、剪切板等参数设置 | 无 |
| VPN代理服务 | CSAgent | 作为VPN代理，转发请求到CSCM，处理配置下载、认证、会话管理 | CSMonitor |
| 认证服务 | CSAgent | 处理用户认证，支持VDC/ATrust/UDM多种认证方式，管理session和token | WebServer |
| WebUI代理 | CSAgent | 提供HTTP服务，与浏览器、云岫平台、atrust对接，并支持免认证登录、认证信息管理 | SangforVDIClient |
| 配置下载 | CSAgent | 从VDC服务器下载系统配置和资源配置XML文件 | ConfDownloadThread |
| 证书管理 | CSAgent | 管理SSL证书导入和验证，确保安全连接 | 无 |
| 进程监控 | CSMonitor | 监控CSAgent进程运行状态，异常时自动重启，定期检查包完整性 | CSAgent |
| 证书定时检查 | CSMonitor | 定时导入和检查证书有效性 | 无 |
| 会话窗口 | RVLSession | 远程桌面显示窗口，支持分辨率调整、全屏切换、窗口拖拽 | SfView |
| 会话管理 | RVLSession | 管理远程会话生命周期，处理心跳、状态同步、网络监控 | SessionService |
| 剪切板映射 | RVLSession | 双向剪切板同步，支持文本和文件传输，可配置单向/双向策略 | SfClipMgr, librvlclip |
| 光标同步 | RVLSession | 同步本地和远程鼠标光标形状和位置 | SfCursor |
| 网络状态监控 | RVLSession | 监控网络连接质量，检测网络中断和恢复 | NetworkStatus |
| 水印显示 | RVLSession | 显示安全水印，防止屏幕截图泄密 | WaterMarkView |
| 安全提示 | RVLSession | 显示安全策略提示信息 | InfoSecurityNotice |
| 任务栏集成 | SbcTaskbar | 远程应用在本地Dock栏显示图标，支持窗口切换和激活 | SbcWidgetManager |
| 窗口标题同步 | SbcTaskbar | 同步远程应用窗口标题到本地任务栏图标 | SbcWidgetManager |
| 窗口图标同步 | SbcTaskbar | 同步远程应用图标到本地任务栏 | SbcWidgetManager |
| 窗口闪烁提醒 | SbcTaskbar | 远程应用需要用户关注时闪烁任务栏图标 | SbcWidgetManager |
| 托盘图标管理 | SbcWidgetManager | 管理远程应用在系统托盘区域的图标显示、修改和删除 | SbcTaskbar |
| 鼠标事件监听 | SbcWidgetManager | 监听托盘区域的鼠标事件（点击、悬停），转发给远程应用 | MouseEventListener |
| 远程应用窗口管理 | SbcWidgetManager | 创建和管理远程应用窗口对应的本地进程 | SbcTaskbar |
| SPICE协议处理 | libtgs | 实现SPICE协议客户端，处理与服务端的通信 | 无 |
| 显示通道 | libtgs | 接收和渲染远程桌面图像数据，支持多种编码格式（MJPEG、GLZ、H.264） | display_channel |
| 输入通道 | libtgs | 发送本地键鼠输入到远程，支持鼠标移动、点击、键盘事件 | inputs_channel |
| 音频播放通道 | libtgs | 接收远程音频数据并播放 | playback_channel |
| 音频录制通道 | libtgs | 采集本地麦克风数据发送到远程 | record_channel |
| USB重定向 | libtgs | 将本地USB设备重定向到远程虚拟机，支持存储设备、打印机、摄像头 | usbredir_channel |
| 光标通道 | libtgs | 接收和显示远程光标图像 | cursor_channel |
| 剪切板通道 | libtgs | 处理剪切板数据的传输协议 | ClipdrChannel |
| 动态虚拟通道 | libtgs | 管理动态虚拟通道（DVC），支持扩展功能如远程应用 | dvcManager |
| SDX协议封装 | libtgs | 封装SDX协议，处理桌面虚拟化扩展功能 | sdxd_wrapper |
| 智能卡重定向 | libtgs | 将本地智能卡设备重定向到远程 | smartcard_channel |
| 音频录制 | libaudio | 采集本地麦克风音频数据，支持多种采样率和格式 | 无 |
| 音频播放 | libaudio | 播放远程音频数据，支持多种采样率和格式 | 无 |
| 音频延迟控制 | libaudio | 控制音频播放延迟，保证音视频同步 | 无 |
| 剪切板数据封装 | librvlclip | 封装剪切板数据格式，处理跨平台剪切板协议 | 无 |
| 虚拟桌面查询 | RSession Service | 查询虚拟机状态、启动/关机/重启虚拟机 | VDesktopQuery |
| 快照管理 | RSession Service | 查询虚拟机快照列表、恢复快照 | SessionService |
| 网络状态上报 | RSession Service | 收集并上报网络质量数据给主客户端 | SessionService |
| 资源配置解析 | RC Service | 解析资源配置XML，获取用户可用资源列表 | RcParser |
| 资源图标管理 | RC Service | 加载和缓存资源图标 | RcManager |
| 时间同步 | TimeQuery Service | 同步本地时间与服务端时间 | 无 |

---

## 核心数据流

### 1. VDC连接建立流程

```
用户点击连接 → ConnectViewController::connectBtnPressed
    → ServiceManager::StartServices → ConfService::InitService → RcService::InitService
    → CSAgentService::InitService → RSessionService::Init
    → CSAgentService::SendHello → CSAgentClientSocket::SendMsgData(AGENT_MSG_HELLO)
    → CSAgentService::HandleHelloRes → CSAgentService::HandleSysConf / HandleRcConf
    → RSessionVisitor::visitVDesk → VDesktopQuery::startQuery → queryVDesktop(后台线程)
    → VDesktopQuery::queryVDStatus → [self getVdiRes:&vd_query cm_cmd:CM_QUERY_RES]
    → VDI返回CM_RESOURCE_INFO(XML含host/port/user/pwd/VmId)
    → RSessionVisitor::onVDQuerySuccess → startVDeskSession
    → RSessionController::StartRVLSession → RSessionController::StartApp
    → TgsConn创建连接线程 → 初始化SPICE实例
    → RedClient::connect → RedChannel::on_connect
    → reds_accept_common() → reds_handle_new_link()
        → reds_handle_read_magic_done() → 校验SPICE_MAGIC
        → reds_handle_read_header_done() → 校验SpiceLinkHeader
        → reds_handle_read_link_done() → reds_handle_auth_mechanism()
            → SPICE_COMMON_CAP_AUTH_SPICE: reds_get_spice_ticket() → RSA_private_decrypt() → 密码校验
            → SPICE_COMMON_CAP_AUTH_SASL: reds_start_auth_sasl()
    → reds_handle_link() → reds_handle_main_link()
        → main_channel_link() → MainChannelClient::push_init()
        → SPICE_MSG_MAIN_INIT(session_id, mouse_mode, agent_connected, ram_hint)
    → RedClient::handle_init → RedClient::handle_channels
    → RedClient::create_channel → ChannelFactory::construct
        ├─ DisplayChannel::on_connect → 协商显示分辨率、编码格式(MJPEG/GLZ/H.264)
        ├─ InputsChannel::on_connect → 输入通道连接和初始化
        ├─ PlaybackChannel::on_connect → 音频播放通道连接和初始化
        ├─ RecordChannel::on_connect → 音频录制通道连接和初始化
        ├─ CursorChannel::on_connect → 光标通道连接和初始化
        ├─ UsbRedirChannel::on_connect → USB重定向通道连接和初始化
        ├─ ClipdrChannel(DVC) → 剪贴板通道连接和初始化
        └─ DvcManager::DvcChannelInit → ngs_dvc_manager_init → 动态虚拟通道初始化
    → tgs::接收远程图像流 → SfView::setNeedRender → OpenGL渲染到NSView
```

**关键组件**:
- `SangforVDIClient`: macOS VDI客户端主应用
- `CSAgentService`: 客户端代理服务，负责VDC/UDM通信
- `RSessionController`: 远程会话控制器
- `RedClient`: SPICE客户端核心，基于libtgs
- `reds_*`: spice-server端连接处理函数
- `ChannelFactory`: 通道工厂，根据SPICE_MSG_MAIN_CHANNELS_LIST创建通道
- `DvcManager`: 动态虚拟通道管理器

**关键数据结构**:
- `SpiceLinkHeader`: magic, major_version, minor_version, size
- `SpiceLinkMess`: connection_id, channel_type, channel_id, num_common_caps, num_channel_caps
- `SpiceMsgMainInit`: session_id, display_channels_hint, mouse_mode, agent_connected, agent_tokens, multi_media_time, ram_hint
- `RSES_CONN_CFG`: 连接配置，含vpn/base/spice/srap/ad_cfg各节
- `CM_RESOURCE_INFO`: XML格式资源信息(含host/port/user/pwd/VmId)

**错误处理**:
- SPICE_LINK_ERR_VERSION_MISMATCH: 版本不匹配
- SPICE_LINK_ERR_INVALID_MAGIC: 非法Magic
- SPICE_LINK_ERR_PERMISSION_DENIED: 认证失败
- SPICE_LINK_ERR_CHANNEL_NOT_AVAILABLE: 通道不可用
- SPICE_LINK_ERR_BAD_CONNECTION_ID: 连接ID无效

---

### 2. 用户登录认证流程

```
用户输入凭证 → PwdAuthViewController
    → CSAgentService::SendHello → AGENT_MSG_HELLO(含硬信息SN/版本)
    → CSAgentService::HandleHelloRes → Hello响应
    → CSAgentService::HandleSysConf → 解析系统配置XML
    → CSAgentService::HandleRcConf → 解析资源配置XML
    → CSAgentService::HandleBrowser → 获取认证URL
    → WebServer处理HTTP认证请求
        ├─ VDC认证: 用户名/密码 → VDC验证 → 返回SessionToken
        ├─ ATrust认证: OAuth流程 → ATrust验证 → 返回Token
        └─ UDM认证: CSAgentService::handleUDMInfo → handleUDMVDCInfo → UDMSysConf存储session
    → 认证成功 → ConfService下载配置 → RcService解析资源列表
    → VDC分配虚拟机 → 返回连接信息(IP/端口/Ticket)
```

**关键组件**:
- `CSAgentService`: 客户端代理，管理认证状态
- `WebServer`: 内置HTTP服务器，处理认证回调
- `AuthServer`: 认证服务器模块
- `UDMSysConf`: UDM系统配置管理

**关键数据结构**:
- `AGENT_HEADER`: 消息头(type + data)
- `PAgentHelloRes`: Hello响应
- `PAgentUDMInfo`: UDM信息(address/session)
- `PAgentUDMVDCInfo`: UDM下发的VDC信息
- `UDMSysConf`: udm_url, udm_sessionid, vdc_url, vdc_port, vdc_sessionid

**认证方式**:
- VDC: 用户名/密码 → VDC直接验证
- ATrust: OAuth2.0流程
- UDM: handleUDMInfo → handleUDMVDCInfo → UDM模式启动VDC服务

---

### 3. 用户注销流程

```
用户触发注销 → ServiceManager::LogoutSession(isActive)
    → RSessionControllerMgr::RemoveAllSessionController
        → 遍历所有会话控制器 → RSessionController::LogoutSession
    → CSAgentService::Logout
        → CSAgentClientSocket::SendMsgData(AGENT_MSG_LOGOUT)
    → ServiceManager::StopServices → 清理所有服务
    → SfSessionMgr::OnSessionDisconnect → SessionService::stopNetworkDetect
    → SfSessionInterface::disconnect → tgs_disconnect
    → 各通道断开连接 → 释放资源

VDC端注销:
    → VDAgent接收WTS_SESSION_LOGOFF
    → CWtsMsgHandler::OnWtsSessionChange
    → CVdcLogicHandler::SendSessionEvent(FALSE)
    → SendVDIMsg(AMT_USER_ONLINE_STATE, USER_OFFLINE)
    → VDC更新用户在线状态
```

**关键组件**:
- `ServiceManager`: 服务管理器，协调整个注销流程
- `RSessionControllerMgr`: 会话控制器管理器
- `CSAgentService`: 代理服务，发送注销消息
- `CWtsMsgHandler`: Windows终端会话消息处理器

**关键数据**:
- `isActive`标志: 区分主动注销与被动断开
- `AGENT_MSG_LOGOUT`: 代理注销消息
- `AMT_USER_ONLINE_STATE`: 用户在线状态上报
- `USER_OFFLINE`: 离线标志

---

### 4. 访问虚拟机（独享桌面）资源流程

```
用户点击资源 → RSessionVisitor::visitVDesk
    → VDesktopQuery::startQuery → queryVDesktop(后台线程)
    → VDesktopQuery::queryVDStatus → [self getVdiRes:cm_cmd:CM_QUERY_RES]
    → VDI返回CM_RESOURCE_INFO(XML含Spice配置)
    → 解析XML获取spice_cfg(vmid/rcid/host/port/srap_port/ticket/密码)
    → RSessionVisitor::onVDQuerySuccess → startVDeskSession
    → RSessionController::StartRVLSession
        → 设置RSES_CONN_CFG(含vpn_cfg/spice_cfg/srap_cfg/ad_cfg)
        → 启动RSessionClient进程
    → RSessionClient建立TGS连接
        → TgsConn创建连接线程
        → RedClient::connect → SPICE协议握手
        → 建立Main通道 → 接收SPICE_MSG_MAIN_INIT
        → 建立各虚拟通道(Display/Inputs/Cursor/Audio/USB/Clip)
    → VDAgent接收AMT_SERVER_HELLO
        → CVdcLogicHandler::OnGetServerHello
        → 加载用户策略、更新配置
        → VDDisplay/CDisplayMgr初始化显示器配置
    → 接收远程图像流 → SfView渲染 → 桌面就绪
```

**关键组件**:
- `RSessionVisitor`: 虚拟桌面访问入口
- `VDesktopQuery`: VM状态查询和连接控制
- `RSessionController`: 会话控制器，管理RVLSession/RSessionClient
- `RSES_CONN_CFG`: 连接配置结构
- `CVdcLogicHandler`: VDC消息处理

**关键数据结构**:
- `CM_QUERY_RES`: 资源查询命令(ResId + TwfId + StartFlag)
- `CM_RESOURCE_INFO`: XML格式(含spice/srap/vpn配置)
- `RSES_CONN_CFG`: vpn_cfg(base/vpn服务器/端口/密钥), spice_cfg(host/port/vmid/rcid/ticket/srap_port), srap_cfg, ad_cfg

**异常处理**:
- VDI_QRY_STATE_RESET → VM重启，触发重新查询
- VDI_QRY_ERR_VMP_CON_FAIL → VMP连接失败，重试
- VDI_QRY_ERR_HIGH_LOAD → 高负载，延迟重试
- VD_QUERY_TIMEOUT → 超时轮询

---

### 5. 音频播放流程

```
服务端音频采集:
    → SpicePlaybackInstance → spice_server_playback_put_samples()
    → snd_playback_put_samples() → PlaybackChannelClient:获取AudioFrame
    → 复制音频数据到帧 → 推送到pipe(RED_PIPE_ITEM_PERSISTENT)
    → PlaybackChannelClient::send_item()
        → SND_PLAYBACK_MODE: SpiceMsgPlaybackMode(time, mode)
        → SND_PLAYBACK_PCM: SpiceMsgPlaybackPacket(time, data)
        → SND_PLAYBACK_LATENCY: SpiceMsgPlaybackLatency(latency)
        → 若非RAW模式: snd_codec_encode()(Opus/CELT)

客户端音频接收与播放:
    → PlaybackChannel::on_connect → WavePlaybackAbstract::start
    → PlaybackChannel::handle_start → 设置采样率/格式
    → PlaybackChannel::handle_raw_data / handle_compressed_data
        → 若压缩: SndCodec::decode(CELT/Opus) → PCM数据
    → WavePlaybackAbstract::write → CoreAudio AudioQueue输出
    → libaudio::startPlayer → AudioQueueNewOutput → AudioQueueStart
    → libaudio::playerPutFrame → 写入PCM数据到AudioQueue Buffer
```

**关键组件**:
- `PlaybackChannelClient`(spice-server): 音频发送端
- `PlaybackChannel`(libtgs): 音频接收端
- `WavePlaybackAbstract`(libtgs): 音频播放抽象层
- `SndCodec`: 音频编解码器(CELT/Opus)
- `libaudio`: macOS CoreAudio封装

**关键数据结构**:
- `AudioFrame`: time, samples, client, next
- `SpiceMsgPlaybackMode`: time, mode
- `SpiceMsgPlaybackPacket`: time, data
- `SpiceMsgPlaybackLatency`: latency
- `PlaybackChannelClient`: frames, free_frames, mode, latency, codec, encode_buf

**SRAP音频优化**:
- `enable_redrect_opt`: 重定向输出优化
- `redrect_buf_size`: 32KB-1MB可配
- 静音检测: START_AUTIO_OPT_TS / STOP_AUTIO_OPT_TS

---

### 6. 音频录音流程

```
客户端麦克风采集:
    → RecordChannel::on_connect → WaveRecordAbstract::start
    → Recorder(CoreAudio AudioQueue) → AudioQueueNewInput → AudioQueueStart
    → record_callback → 采集PCM数据
    → RecordChannel::push_frame → SndCodec::encode(CELT/Opus)
    → RecordChannel::send_record_mode / send_start_mark
    → RedChannel::send_message → SPICE_MSGC_RECORD_START_MARK / SPICE_MSGC_RECORD_DATA

服务端音频接收:
    → RecordChannelClient::handle_message
    → SPICE_MSGC_RECORD_DATA → snd_record_handle_write()
        → 若RAW: 直接复制到采样环形缓冲区
        → 若压缩: snd_codec_decode() → 复制到缓冲区
    → SpicePlaybackInstance::get_samples() → 从环形缓冲区取出
    → VM内部音频子系统播放
```

**关键组件**:
- `RecordChannel`(libtgs): 录音通道
- `WaveRecordAbstract`(libtgs): 录音抽象层
- `Recorder`(libaudio): macOS CoreAudio录音
- `RecordChannelClient`(spice-server): 服务端录音处理

**关键数据结构**:
- `RecordChannelClient`: samples[RECORD_SAMPLES_SIZE], write_pos, read_pos, mode, codec, decode_buf
- `SpiceMsgcRecordPacket`: time, data, data_size
- `SpiceMsgcRecordMode`: time, mode, data, data_size

---

### 7. 多显示器支持流程

```
客户端显示器检测:
    → NSScreen::screenDidChangeParameters通知
    → DisplayManager::check_surface_diff
    → sf_get_screen_resolution_list() → CGGetOnlineDisplayList + CGDisplayCopyAllDisplayModes
    → DisplayManager::generate_resolutions → 生成所有显示器分辨率列表
    → DisplayManager::generate_monitor_info → 构建MonitorConfig

客户端发送显示器配置:
    → RedClient::send_agent_monitors_config / send_agent_monitor_config
    → VDAgentMonitorsConfig消息(num_of_monitors, flags, monitors[])
    → VDAgentMonConfig(height, width, depth, hz) 每个显示器

服务端处理:
    → reds_on_main_agent_monitors_config() → reds_client_monitors_config()
    → FOREACH_QXL_INSTANCE: red_qxl_client_monitors_config()
    → display_channel_update_monitors_config()
    → dcc_push_monitors_config() → SPICE_MSG_DISPLAY_MONITORS_CONFIG

VM内显示器配置:
    → VDAgent接收AMT_SERVER_HELLO(含显示器配置)
    → VDDisplay/CDisplayMgr::GetAllMonitorConfig → DXGI_OUTPUT_DESC
    → DesktopLayout应用显示器配置 → QXL/IDD驱动设置分辨率
    → CDisplayChannel::SendData → IOCTL_QXL_SET_EXTERNAL_DISPLAY_MODE
```

**关键组件**:
- `DisplayManager`(libtgs): 客户端显示器管理
- `DesktopLayout`(RVLAgent): VM内桌面布局管理
- `CDisplayMgr`(VDDisplay): VM内显示器配置

**关键数据结构**:
- `DisplayManager`: _primary_reses, _vice_reses, _monitors, _num_of_display(MAX_DISPLAYCHANNELS=2)
- `VDAgentMonitorsConfig`: num_of_monitors, flags, monitors[]
- `VDAgentMonConfig`: height, width, depth, hz
- `SpiceMsgDisplayMonitorsConfig`

---

### 8. 2D虚拟机画面处理流程

```
服务端2D渲染与压缩:
    → QXL接口 → display_channel_process_draw()
    → display_channel_get_drawable() → 分配Drawable
    → pipes_add_drawable() → 添加到所有DCC管道
    → DisplayChannelClient::send_item()
        → red_marshall_qxl_draw_copy() / red_marshall_qxl_draw_fill() / ...
        → 若SRAP启用: srap_fill_base() + srap_fill_bits() + srap_fill_mask()
            → change_to_srap_msg_type() 转换SRAP消息类型
        → 若标准SPICE: dcc_compress_image()
            → ImageEncoders::compress()
                ├─ LZ4: lz4_encode_buf()
                ├─ GLZ: glz_compress()
                ├─ QUIC: quic_compress()
                └─ JPEG: jpeg_compress()(有损)

客户端2D解码与渲染:
    → DisplayChannel::on_connect
    → DisplayChannel::handle_draw_copy / handle_draw_fill / handle_draw_blend / ...
        → change_to_spice_msg_type() SRAP消息类型映射回SPICE类型
        → RedCanvas::draw → GLZ/LZ4/QUIC/MJPEG解码
    → SfView::setNeedRender(buffer, SF_IMAGE_PROTO_SRAP)
    → SfView::drawRect → OpenGL纹理渲染
    → handle_draw_cache_build / handle_draw_cache_copy → SRAP缓存处理
```

**关键组件**:
- `DisplayChannelClient`(spice-server): 2D渲染发送端
- `DisplayChannel`(libtgs): 2D渲染接收端
- `SfView`(RVLSession): 渲染视图
- `RedCanvas`(libtgs): 画布渲染

**压缩算法**:
- SPICE_IMAGE_COMPRESSION_AUTO_GLZ: 自动GLZ
- SPICE_IMAGE_COMPRESSION_AUTO_LZ: 自动LZ
- SPICE_IMAGE_COMPRESSION_QUIC: QUIC压缩
- SPICE_IMAGE_COMPRESSION_LZ4: LZ4压缩
- SPICE_IMAGE_COMPRESSION_OFF: 无压缩

---

### 9. 3D虚拟机画面处理流程

```
服务端3D编码:
    → mix264_process_drawable() → check_stream_region()
    → 画面绘制到canvas surface → 更新Mix264DrawStreamInfo
    → mix264_encode_canvas_image()
        → me_screen_alloc() → me_req_alloc()
        → me_req_set_dirty_region() / me_req_set_video_region()
        → me_add_req() → req_queue → me_thread_main()
        → Mix264Encoder::encode() → H.264编码
        → me_encode_end() → 放入rsp_queue
    → me_get_encode_result() → mix264_mfu_send()
        → msg_frager_fragment() → MFU分片
        → dcc->pipe_add(Mix264FragItem)
    → DisplayChannelClient::send_item() → SpiceMsgMix264FrameCur

FQP帧率控制:
    → mix264_update_msi() → 更新Mix264StatInfoRing(FPS/BR/RTT/ME/SRT)
    → mix264_update_fqp() → 基于net_state调整:
        NET_STATE_INIT → 超时 → NET_STATE_STABLE
        NET_STATE_AVOID_BLOCK → 降低fps/qp(to_bad)
        NET_STATE_STABLE → 维持
        NET_STATE_PROBE → 提升fps/qp(to_good)

SGAX(3D硬件编码):
    → is_sgax_mode_by_rcc() → VideoPipeItem(TYPE_VIDEO_CREATE/DATA/DESTROY)
    → VDGAX前端: TitanOGL拦截OpenGL → 序列化命令 → TitanFPChannel发送
    → VDGAX后端: TitanRenderer → OGLParse重放 → NvEncEncoder H.264编码

客户端3D解码:
    → DisplayChannel::handle_mix264_render
    → Mix264FragReceiver::mix264_recv_frag → 分片重组
    → add_mix264_frame → process_mix264_render(解码线程)
    → Mix264_decode / H264Decoder(VideoToolbox硬件解码)
    → copy_mix264_to_cache_buffer
    → SfView::setNeedRender(buffer, SF_IMAGE_PROTO_HEDC)
    → OpenGL YUV纹理渲染
```

**关键组件**:
- `Mix264Encoder`(spice-server/srap): H.264编码器
- `Mix264FragReceiver`(libtgs): 分片接收重组器
- `H264Decoder`(libtgs/libvgpu): VideoToolbox硬件解码
- `VDGAX/TitanOGL`: OpenGL拦截与GPU编码
- `PDelayEngine`(libmix264_clnt): 帧平滑延迟引擎

**关键数据结构**:
- `me_t`: 编码器上下文(id, width, height, req_queue, rsp_queue, encoder)
- `Mix264State`: net_state, cur_fqp, best_fqp, worst_fqp
- `Mix264Fqp`: fps, natural_qp, video_qp
- `Mix264FramePdu`: tm_offset_ms, expect_render_ms, frame_no
- `Mix264DrawStreamInfo`: pid, effect, visual_region, stream, trace

---

### 10. 鼠标输入事件处理流程

```
客户端鼠标事件捕获:
    → SfView::mouseDown/mouseUp/mouseMoved
    → InputsChannel::on_mouse_down/on_mouse_up/on_mouse_motion
    → InputsChannel::marshall_motion_event/marshall_position_event
    → RedChannel::send_message
        → SPICE_MSGC_INPUTS_MOUSE_POSITION(x, y, buttons_state, display_id)
        → SPICE_MSGC_INPUTS_MOUSE_MOTION(dx, dy, buttons_state)
        → SPICE_MSGC_INPUTS_MOUSE_DOWN / SPICE_MSGC_MOUSE_UP

服务端鼠标事件处理:
    → InputsChannelClient::handle_message()
    → SPICE_MSGC_INPUTS_MOUSE_MOTION:
        → on_mouse_motion() → motion_count++, 每SPICE_INPUT_MOTION_ACK_BUNCH次发送ACK
        → SPICE_MOUSE_MODE_SERVER: SpiceMouseInterface::motion(dx, dy, dz, buttons_state)
    → SPICE_MSGC_INPUTS_MOUSE_POSITION:
        → SPICE_MOUSE_MODE_CLIENT:
            → agent_mouse && vdagent: 更新VDAgentMouseState → reds_handle_agent_mouse_event()
                → vdagent_new_write_buffer(VD_AGENT_MOUSE_STATE) → write_buffer_add()
            → 否则: SpiceTabletInterface::position(x, y, buttons)

VM内鼠标注入:
    → VDAgent接收VD_AGENT_MOUSE_STATE
    → RVLAgent → uinput/SangforVMice → 注入系统鼠标事件
    → VDHook: User32Fun hooks GetCursorPos/SetCursorPos/ClipCursor
```

**关键组件**:
- `SfView`(RVLSession): 鼠标事件捕获
- `InputsChannel`(libtgs): 鼠标事件发送
- `InputsChannelClient`(spice-server): 鼠标事件分发
- `RVLAgent`: VM内鼠标注入
- `VDHook`: 鼠标API拦截

**关键数据结构**:
- `SpiceMsgcMouseMotion`: dx, dy, buttons_state
- `SpiceMsgcMousePosition`: x, y, buttons_state, display_id
- `VDAgentMouseState`: x, y, buttons, display_id
- `RED_MOUSE_STATE_TO_LOCAL()`: 按钮状态映射(交换中键/右键)

---

### 11. 键盘输入事件处理流程

```
客户端键盘事件捕获:
    → SfView::keyDown/keyUp
    → RedScreen::on_key_press/on_key_release
    → InputsChannel::on_key_down/on_key_up
    → InputsChannel::get_make_scan_code/get_break_scan_code
    → RedChannel::send_message
        → SPICE_MSGC_INPUTS_KEY_DOWN(code)
        → SPICE_MSGC_INPUTS_KEY_UP(code)

服务端键盘事件处理:
    → InputsChannelClient::handle_message()
    → SPICE_MSGC_INPUTS_KEY_DOWN:
        → inputs_channel->push_keycode(key_down->code, false)
        → kbd_push_scan(keyboard, code) → SpiceKbdInterface::push_scan_freg()
        → sync_locks() → 同步Caps/Num/Scroll Lock
        → srap_pressd_key_add() → 跟踪按下键
    → SPICE_MSGC_INPUTS_KEY_UP:
        → inputs_channel->push_keycode(key_up->code, true)
        → kbd_push_scan() with SCAN_CODE_RELEASE bit
        → srap_pressd_key_remove()
    → SPICE_MSGC_INPUTS_KEY_MODIFIERS:
        → kbd_get_leds() → 对比请求的修饰键状态 → 推送扫描码切换

VM内键盘注入:
    → QXL驱动 → Windows输入子系统
    → VDHook: LowLevelKeyboardProc(WH_KEYBOARD_LL) → 拦截/转发按键
```

**关键组件**:
- `SfView`(RVLSession): 键盘事件捕获
- `RedScreen`(libtgs): 键盘事件预处理
- `InputsChannel`(libtgs): 键盘事件发送
- `InputsChannelClient`(spice-server): 键盘事件分发
- `VDHook`: 低级键盘钩子

**关键数据结构**:
- `InputsChannel::_scan_table[REDKEY_NUM_KEYS]`: KeyInfo{make_scan, break_scan}
- `SpiceMsgcKeyDown/Up`: code
- `SpiceMsgInputsKeyModifiers`: modifiers
- `SrapPressedKeyState`: keys[], wptr, count

---

### 12. 主通道业务数据流

```
客户端主通道消息处理:
    → RedClient::handle_init → 处理SPICE_MSG_MAIN_INIT
        → 提取session_id, display_channels_hint, mouse_mode, agent_connected, agent_tokens
    → RedClient::handle_channels → SPICE_MSG_MAIN_CHANNELS_LIST
        → ChannelFactory::construct → 创建各虚拟通道
    → RedClient::handle_agent_connected → SPICE_MSG_MAIN_AGENT_CONNECTED
    → RedClient::dispatch_agent_message → SPICE_MSG_MAIN_AGENT_DATA
        → agent_msg_filter_process_data()
            → AGENT_MSG_FILTER_MONITORS_CONFIG: 显示器配置
            → AGENT_MSG_FILTER_CLIPBOARD: 剪贴板消息
            → AGENT_MSG_FILTER_VMP_COMMUNICATION: VDI控制消息
    → SPICE_MSG_MAIN_AGENT_TOKENS → 更新agent令牌数
    → SPICE_MSG_MAIN_MOUSE_MODE → 更新鼠标模式(客户端/服务端)

服务端主通道消息处理:
    → MainChannelClient::handle_message()
        → SPICE_MSGC_MAIN_AGENT_START → reds_on_main_agent_start()
        → SPICE_MSGC_MAIN_AGENT_DATA → reds_on_main_agent_data()
        → SPICE_MSGC_MAIN_AGENT_TOKEN → reds_on_main_agent_tokens()
        → SPICE_MSGC_MAIN_ATTACH_CHANNELS → main_channel_push_channels()
        → SPICE_MSGC_MAIN_USB_CHANNEL_REQUEST → 处理USB通道请求
        → SPICE_MSGC_MAIN_TIME_SYNC → 时间同步
        → SPICE_MSGC_MAIN_NETWORK_STATE_CHANGE → 网络状态变更
        → SPICE_MSGC_PONG → handle_pong() → 计算往返延迟
```

**关键组件**:
- `RedClient`(libtgs): 客户端主通道处理器
- `MainChannelClient`(spice-server): 服务端主通道处理器
- `AgentMsgFilter`: Agent消息过滤器

**关键数据结构**:
- `SpiceMsgMainInit`: session_id, display_channels_hint, current_mouse_mode, supported_mouse_modes, agent_connected, agent_tokens, multi_media_time, ram_hint
- `SpiceMsgMainChannelsList`: 通道类型和ID列表
- `VDIChunkHeader`: port, size
- `VDAgentMessage`: protocol, type, opaque, size

---

### 13. 通道建立流程

```
静态通道建立(SPICE标准通道):
    → RedClient::handle_channels → 接收SPICE_MSG_MAIN_CHANNELS_LIST
    → RedClient::create_channel(type, id, streamid, substreamid)
    → ChannelFactory::construct → 根据通道类型创建通道实例
        ├─ SPICE_CHANNEL_DISPLAY → DisplayChannel::on_connect
        ├─ SPICE_CHANNEL_INPUTS → InputsChannel::on_connect
        ├─ SPICE_CHANNEL_CURSOR → CursorChannel::on_connect
        ├─ SPICE_CHANNEL_PLAYBACK → PlaybackChannel::on_connect
        ├─ SPICE_CHANNEL_RECORD → RecordChannel::on_connect
        ├─ SPICE_CHANNEL_USBREDIR → UsbRedirChannel::on_connect
        └─ SPICE_CHANNEL_SMARTCARD → SmartcardChannel::on_connect

动态虚拟通道(DVC)建立:
    → DvcManager::DvcChannelInit → ngs_dvc_manager_init
    → ngs_dvc_register_listener → 注册DVC监听器(最多32个)
    → 服务器端: spice_server_add_interface()
        → SPICE_INTERFACE_QXL: display_channel_new() + cursor_channel_new()
        → SPICE_INTERFACE_PLAYBACK/RECORD: snd_attach_playback/record()
        → SPICE_INTERFACE_CHAR_DEVICE: spice_char_device_state_add()
    → reds_register_channel() → 添加到reds->channels列表
    → main_channel->registered_new_channel() → 推送SPICE_MSG_MAIN_CHANNELS_LIST
```

**关键组件**:
- `ChannelFactory`: 通道工厂，根据类型创建通道
- `DvcManager`: 动态虚拟通道管理器
- `ngs_dvc_manager`: NGS DVC管理器(C层)
- `reds_register_channel`: 服务端通道注册

**关键数据结构**:
- `ngs_dvc_listener`: DVC监听器数组(最多32)
- `ngs_dvc_lib`: DVC插件库
- `SpiceBaseInterface`: 基础接口类型

---

### 14. 分辨率同步流程

```
客户端分辨率变化:
    → NSScreen::screenDidChangeParameters通知
    → DisplayManager::check_surface_diff
    → DisplayManager::generate_resolutions
    → RedClient::send_resolutions → send_agent_resolutions
    → VDAgentMonitorsConfig消息 → 发送分辨率到VM

服务端处理:
    → reds_on_main_agent_monitors_config()
    → reds_client_monitors_config()
    → red_qxl_client_monitors_config() → 通知QXL驱动
    → display_channel_update_monitors_config()
    → dcc_push_monitors_config() → SPICE_MSG_DISPLAY_MONITORS_CONFIG

VM内分辨率应用:
    → VDAgent接收AMT_SERVER_HELLO(含显示器配置)
    → VDDisplay/CDisplayMgr::GetAllMonitorConfig → DXGI_OUTPUT_DESC
    → DesktopLayout应用分辨率配置
    → CDisplayChannel::SendData → IOCTL_QXL_SET_EXTERNAL_DISPLAY_MODE
    → QXL/IDD驱动更新显示模式
    → 反馈新分辨率给spice-server → 推送给客户端
```

**关键组件**:
- `DisplayManager`(libtgs): 客户端分辨率管理
- `DesktopLayout`(RVLAgent): VM内桌面布局
- `CDisplayChannel`(VDDisplay): QXL驱动通信

**关键数据结构**:
- `VDAgentMonitorsConfig`: num_of_monitors, flags, monitors[]
- `VDAgentMonConfig`: height, width, depth, hz
- `SpiceMsgDisplayMonitorsConfig`
- `RESOLUTION`: width, height

---

### 15. DPI同步流程

```
客户端DPI计算与发送:
    → sf_sbc_get_screen_dpi()
        → [NSScreen mainScreen].backingScaleFactor
        → CGDisplayScreenSize → 物理尺寸(mm)
        → displayPixelSize * backingScaleFactor / (displayPhysicalSize / 25.4mm) = DPI
    → RedClient::send_local_dpi_scale
    → VDAgentMessage(VD_AGENT_DISPLAY_SETTINGS) → 发送DPI到VM

服务端转发:
    → reds_on_main_agent_data() → agent_msg_filter_process_data()
    → VD_AGENT_DISPLAY_SETTINGS → 转发到VDAgent

VM内DPI应用:
    → RVLAgent接收VD_AGENT_DISPLAY_SETTINGS
    → sync_dpi_setting模块
    → display_config.cpp → 写入注册表
        → HKCU\Control Panel\Desktop\LogPixels
        → HKCU\Control Panel\Desktop\WindowMetrics
    → SystemParametersInfo(SPI_SETLOGICALDPIOVERRIDE) → 应用DPI设置
    → 通知应用刷新DPI感知
```

**关键组件**:
- `sf_sbc_get_screen_dpi`(libtgs): DPI计算回调
- `sync_dpi_setting`(RVLAgent): DPI同步模块
- `display_config`(RVLAgent): 显示配置管理

---

### 16. 会话水印刷新流程

```
服务端下发水印配置:
    → VDC下发水印策略 → 资源策略
    → 客户端

客户端水印渲染:
    → sf_set_water_mark_config(WaterMark*)
    → WaterMarkView::setWaterMarkCfg
    → WaterMarkView::setNeedsDisplay → 触发重绘
    → WaterMarkView::drawRect → 渲染水印字形
        → 水印文本: 用户名 + VM IP/MAC + 时间戳
        → mNeedDrawGhyphs列表 → WaterMarkGlyphs
        → 字体高度、角度从配置获取
    → vdcTime定期刷新: mGetIpMacTimer → setVdcTime:

VM IP/MAC刷新:
    → sf_set_vm_addr() → 设置mIp/mMac
    → mGetIpMacTimer定期触发 → 刷新IP/MAC信息
    → 水印内容更新 → setNeedsDisplay重绘
```

**关键组件**:
- `WaterMarkView`(RVLSession): 水印视图
- `sf_set_water_mark_config`(libtgs): 水印配置接口
- `sf_set_vm_addr`(libtgs): VM地址设置接口

**关键数据结构**:
- `WaterMark`: 水印配置(来自tgs.h)
- `WaterMarkGlyphs`: glyphs, glyphsCount, glyphsLength
- `WaterMarkView`: mWaterMarkCfg, mFont, mWaterMarkAngle, mWaterMarkMaxLength, mIp, mMac, mVdcTime

---

### 17. 单点登录（SSO）流程

```
VDC下发SSO凭证:
    → VDC发送AMT_VM_GET_SSO_INFO_RSP
    → CVdcLogicHandler::OnGetNestedLoginRsq
    → 写入共享内存VD_SSO_SHARE_MEMORY_NAME
        → VDUserInfo: dwFlag, szUserName, szPwd
    → 触发事件VD_SSO_CREDENTIAL_EVENT

WinXP/7 VDGina路径:
    → WinLogon加载SfGina.dll
    → WlxLoggedOutSAS → s_msGina.WlxLoggedOutSAS(包装msgina.dll)
    → VDGina读取共享内存(VD_SSO_SHARE_MEMORY_NAME)
    → 获取SSO凭证 → 自动登录

Win8+ VDsso路径:
    → LogonUI加载VDsso.dll(ICredentialProvider)
    → CSSOProvider::SetUsageScenario
        → SSOLOGIN.SetLockEvent → SSOLOGIN.StartLogin(VD_SSO_LOGIN_PROVIDER)
        → CoCreateInstance(CLSID_PasswordCredentialProvider) → 包装内置凭证提供器
    → CSSOLogin::ThreadProc → WaitForMultipleObjects(VD_SSO_CREDENTIAL_EVENT)
    → CSSOCredential::Initialize → 读取VDUserInfo共享内存
    → CSSOCredential::GetSerialization
        → 解析domain\username或user@domain格式
        → IsUserAuthed检查
        → LoginWinSystem → KerbInteractiveUnlockLogonInit
        → KerbInteractiveUnlockLogonPack → RetrieveNegotiateAuthPackage
        → 返回CPGSR_RETURN_CREDENTIAL_FINISHED → WinLogon/LSA完成登录
    → CSSOCredential::ReportResult
        → 成功: SaveUserDataInLocal + change_user_info(VD_SSO_DATA_VALIDE)
        → 失败: SSOLOGIN.SetSSOFailedFlag(TRUE) + change_user_info(VD_SSO_DATA_WAIT_REFRESH)

macOS客户端SSO:
    → CSAgentService::HandleSysConf(含SSO配置)
    → ssl_rc_config_sso: LoginUserName, LoginPassword, uRcid
    → RSessionController::StartApp → LogonVChannel(RDP自动登录)
    → DvcXDesk::on_handshake → XDESK_CLIENT_HANDSHAKE含SSO凭证
```

**关键组件**:
- `VDGina`: WinXP/7 GINA DLL SSO
- `VDsso/CSSOCredential`: Win8+ 凭证提供器SSO
- `VD_SSO_SHARE_MEMORY_NAME`: 跨进程共享内存
- `DvcXDesk`: XDesk通道SSO处理

**关键数据结构**:
- `VDUserInfo`: dwFlag, szUserName[MAX_NAME_SIZE], szPwd[MAX_PWD_SIZE]
- `VD_SSO_CREDENTIAL_EVENT`: SSO数据就绪事件
- `VD_SSO_DATA_VALIDE/ATRUST_LOCAL_INVALIDE/ATRUST_DOMAIN_INVALIDE/WAIT_REFRESH`: 凭证状态标志

---

### 18. USB设备映射流程

```
客户端USB枚举与重定向:
    → UsbRedirChannel::on_connect
    → UsbRedirChannel::begin_usb_redirect_map → libusb设备枚举
    → UsbRedirChannel::usb_device_redirect
    → usbredirhost_create → usbredirhost_connect
    → 状态机: STATE_CHANNEL_NOT_READY → STATE_CHANNEL_READY → STATE_CHANNEL_REDIRECTING → STATE_CHANNEL_REDIRECTED
    → usbredir_send_to_peer → SPICE_MSGC_USBREDIR_DATA

USB通道请求:
    → SPICE_MSGC_MAIN_USB_CHANNEL_REQUEST → main_channel_client_handle_usb_channel_request()
    → RedUsbChannelReqPipeItem(hctype: USB_HC_EHCI/XHCI)
    → reds_get_usb_channel() → reds_probe_usb_channels_type()
    → SpiceMsgUsbChannel(id, hctype)

VM内USB处理:
    → VDAgent接收AMT_UPDATE_RESULT(USB映射更新)
    → CVdcLogicHandler::OnUSBMapUpdate → WM_AGENT_USB_MAP_UPDATE
    → USB设备通过spice USB重定向通道传入
    → VM内核加载usbredir内核模块 → 设备可用

USB通道号分配:
    → 0-5: 设备端口
    → 6-11: 兼容速度
    → 12: 高速
    → 13-14: 摄像头专用通道
```

**关键组件**:
- `UsbRedirChannel`(libtgs): USB重定向通道
- `usbredirhost`: USB重定向主机库
- `libusb`: 跨平台USB库
- `CVdcLogicHandler`: VDC消息处理(USB映射更新)

---

### 19. 高拍仪（Camera）优化流程

```
客户端摄像头通道建立:
    → UsbRedirChannel::channel_type_confirmed(is_camera_by_service)
    → UsbRedirChannel::set_camera_srv_cfg → 设置摄像头服务配置
    → UsbRedirChannel::camera_redirect
    → set_map_action(ACTION_CAMERA_MAP=11)
    → async_excute_map_action → usb_device_redirect
    → 专用摄像头通道: CHANNELNO_CAMERA_BEGIN(13) to CHANNELNO_CAMERA_END(14)
    → is_camera_id()检查是否为摄像头通道

VM内摄像头优化:
    → VDDisplay流式传输优化:
        → IOCTL_QXL_CREATE_STREAM + IOCTL_QXL_SEND_STREAM_DATA
        → H.264编码摄像头视频流
    → VDHook: AutoCadCursorOpt / ZWCadCursorOpt → 光标渲染优化
    → WacomTablet.cpp: 数位板输入优化
```

**关键组件**:
- `UsbRedirChannel`: USB重定向通道(camera模式)
- `camera_srv_cfg_t`: 摄像头服务配置
- `VDDisplay`: 显示流式传输
- `VDHook`: 光标优化

**通道分配**:
- CHANNELNO_CAMERA_BEGIN=13, CHANNELNO_CAMERA_END=14
- ACTION_CAMERA_MAP=11, ACTION_CAMERA_UNMAP=12

---

### 20. 虚拟机关闭电源处理流程

```
客户端触发关机:
    → VDeskControlPowerDelegate
    → VDesktopQuery::controlVDeskPower(VM_OP_POWER_SHUTDOWN=3)
    → VDesktopQuery::performStartControlVeskPower(后台线程)
    → [self getVdiRes:&powerCmd cm_cmd:CM_VM_POWER]
    → VDI服务器处理 → vdi_msg_vm_power_status响应
    → delegate::onVDQuerySuccess → 通知UI

VM内关机:
    → VDIControl /shutdown命令
    → CVDIControlApp::ParamPaser("shutdown")
    → VDICtrlHelper::Shutdown → ExitWindowsEx / InitiateSystemShutdown
    → CVDAgentModule::OnShutdown
    → OnSystemShutdown → CAgentWorkerWnd::OnShutdown
    → CVdcLogicHandler::OnSystemShutdown → SendVDIMsg(AMT_SHUTDOWN_NOTIFY)
    → VDC收到关机通知 → 更新VM状态

操作类型:
    → VM_OP_POWER_START=1: 开机
    → VM_OP_POWER_STOP=2: 强制关机
    → VM_OP_POWER_SHUTDOWN=3: 正常关机
    → VM_OP_POWER_RESET=4: 重启
    → VM_OP_POWER_SUSPEND=5: 挂起
```

**关键组件**:
- `VDesktopQuery`(macs): VM电源控制
- `VDIControl`(vDesktopServ): Windows关机辅助
- `CVdcLogicHandler`: VDC通知

---

### 21. 虚拟机重启电源处理流程

```
客户端触发重启:
    → VDesktopQuery::controlVDeskPower(VM_OP_POWER_RESET=4)
    → VDesktopQuery::performStartControlVeskPower
    → [self getVdiRes:&powerCmd cm_cmd:CM_VM_POWER]
    → VDI服务器处理重启

VM内重启:
    → VDIControl /reboot命令
    → VDICtrlHelper::Reboot → InitiateSystemShutdownEx(reboot flag)
    → 或VDC下发: AMT_EXEC_CMD(reboot脚本)
    → CVdcLogicHandler::OnGetExecCmd → CScriptCmd::Execute

重启后恢复:
    → VDI_QRY_STATE_RESET触发重新查询
    → VDesktopQuery::queryVDesktop轮询循环中检测
    → VM重启后自动重连
    → RSessionSocket::OnRebootVDeskPower → RSessionController::OnReportState
```

---

### 22. 还原快照处理流程

```
客户端快照查询:
    → RSessionSocket::OnQueryVDeskSnapshot
    → VDesktopQuery::querySnapshot → performQueryVDeskSnapshot
    → [self getVdiRes:cm_cmd:CMT_VM_SNATSHOP_INFO_REQ]
    → CMT_VM_SNATSHOP_INFO_RSP(快照列表JSON)

客户端快照恢复:
    → RSessionSocket::OnRecoverVDeskSnapshot
    → VDesktopQuery::recoverSnapshot:snapshotId andName: andCmd:
    → VDesktopQuery::performRecoverSnapshot
    → [self getVdiRes:cm_cmd:CMT_VM_RECOVER_SNATSHOP_REQ]
    → CMT_VM_RECOVER_SNATSHOP_RSP
    → VDesktopQuery::queryRecoverSnapshotResult(轮询恢复状态)
    → [self getVdiRes:cm_cmd:CMT_VM_QUERY_RECOVER_STAT]
    → CM_VM_RECOVER_STAT_RSP(status, msg)

VM内快照恢复:
    → VDAgent启动检测恢复模式: ReadVMMode → VM_RECOVER_MODEL
    → CHideDiskMgrThread → 隐藏非持久化磁盘
    → CDomainInfoMgr → 恢复域配置
    → DomainInfoFileMgr.cpp → 跨快照持久化域加入信息
    → CDiskMgrThread::Start → 重新初始化个人盘
    → EVENT_VM_HIDEDISK_INITFINISH → 隐藏磁盘初始化完成
```

**关键数据结构**:
- `Client_Msg_VM_RECOVER`: resid, cmd, twfid, snatshot_id, snatshot_name
- `CM_VM_SNATSHOP_INFO_RSP`: res, snapshot_info_len, JSON data
- `CM_VM_RECOVER_SNATSHOP_RSP`: res, msg_size, msg
- `CM_VM_RECOVER_STAT_RSP`: res, status, msg

---

### 23. 网络探测处理流程

```
客户端网络探测:
    → NetDetect::Init(ip, port)
    → NetDetect::SendRecvDataOnce → SrapTransport(代理或直连)
    → NetDetect::GetNetStatus → 获取延迟/抖动
    → sf_set_network_state → NetworkStatus::setNetworkDelay
    → NetManager::SendAndSaveNetData
        → NetManager::SaveCurrentNetStatus(日志)
        → NetManager::GetErrNetStatus(异常数据)
    → NetTransport → VDI服务器上报

SPICE层面网络检测:
    → MainChannelClient::start_net_test()
        → NET_TEST_STAGE_WARMUP: 推送ping(warmup字节)
        → NET_TEST_STAGE_LATENCY: 推送ping(0字节) → 测量RTT
        → NET_TEST_STAGE_RATE: 推送ping(NET_TEST_BYTES) → 测量带宽
        → bitrate_per_sec = (NET_TEST_BYTES * 8) / (roundtrip - latency)
        → is_low_bandwidth() = bitrate < 10 Mbps
    → handle_pong() → 计算往返延迟
    → start_connectivity_monitoring() → 持续监控

SRAP FQP网络自适应:
    → SRT info: rtt, max_bw, unsend_data_ms, byte_flight
    → mix264_update_fqp() → 基于net_state调整帧率/质量
    → 4级网络状态: SPICE_MSGC_MAIN_NETWORK_STATE_CHANGE
        → initial(-1), good(0), general(1), bad(2)
```

**关键组件**:
- `NetDetect`(libtgs): 网络探测
- `NetworkStatus`(RVLSession): 网络状态监控
- `NetManager`: 网络数据管理
- `MainChannelClient`(spice-server): SPICE层网络测试
- `Mix264Fqp`: 帧率质量自适应

---

### 24. Aspace（UDM）登录流程

```
UDM信息接收:
    → CSAgentService::handleUDMInfo(PAgentUDMInfo)
    → CSAgentService::handleUDMVDCInfo(PAgentUDMVDCInfo)
    → UDMSysConf::parseSysConf(xml) → 解析UDM系统配置
    → 存储udm_url, udm_sessionid, vdc_url, vdc_port, vdc_sessionid
    → ServiceManager::setUDM(true) → 设置UDM模式
    → ServiceManager::udmStartVdcService → 以UDM上下文启动VDC服务
    → StartServices(UDM模式) → 初始化ConfService/RcService/CSAgentService/RSessionService

UDM注销:
    → CSAgentService::sendUDMLogout → AGENT_MSG_UDM_LOGOUT
    → handleUDMStopVDCService → 停止VDC服务

UDM主题:
    → UDMSysConf: theme_enable, theme_path, theme_md5, browserType
    → 支持UDM自定义主题和浏览器类型
```

**关键组件**:
- `CSAgentService`: UDM信息处理
- `UDMSysConf`: UDM系统配置管理
- `ServiceManager`: UDM模式服务管理

**关键数据结构**:
- `PAgentUDMInfo`: UDM地址/session
- `PAgentUDMVDCInfo`: VDC地址/port/session
- `UDMSysConf`: udm_url, udm_sessionid, vdc_url, vdc_port, vdc_sessionid, theme_*

---

### 25. VDC代理业务数据流

```
客户端VDC代理配置:
    → ConfService::getAdIp/getAdPort/getAddomain
    → RSessionVisitor::connectCommonCfgInit
    → RSES_CONN_CFG::ad_cfg(host, port, ad_domain, domain_port, host_ipv6, port_ipv6)
    → RSessionController::StartApp → RSessionClientSession
    → NgsConn/TGS连接使用代理

SPICE层面VDC代理:
    → RedClient::sdxn_fill_vdc_proxy_cfg(SdxNetVdcTcpProxyCfg&)
    → SdxNet模块 → vpn_connect(代理隧道)
    → SrapTransport::proxy_connect → 代理数据流
    → SSL VPN协商: sslvpn_connect()
    → RC4加密: SSLVPN_RC4_KEY_LEN=16
    → vpn_ssl_header_t: head[3]={0x17,0x03,0x01} + dataLen

服务端VDC IP通知:
    → save_local_ip_port() → save_local_ip_port_thread()
    → GetVdcIpFromVmid() → cmd_exec("/sf/bin/getvdcip_byvmid <vmid>")
    → 构造FLUXITEM(type=SPICE, ip, port, vmid, vdcip)
    → send_to_fluxmonitor() → Unix DGRAM socket → "#FluxMonitor"
```

**关键组件**:
- `ConfService`: VDC/AD代理配置
- `SdxNet`: 网络代理模块
- `SrapTransport`: SRAP传输层
- `send_vdcip`(spice-server): VDC IP通知

**关键数据结构**:
- `RSES_CONN_CFG::ad_cfg`: host[AD_ADDRESS_LEN], port, host_ipv6, port_ipv6, ad_domain, domain_port
- `SdxNetVdcTcpProxyCfg`: VDC代理配置
- `VpnSettingsInfo`: key, session, random, hostname, port, username, proxy_type
- `FLUXITEM`: type, ip, vdcip, port, vmid

---

### 26. AD代理业务网络数据流

```
客户端AD代理配置:
    → RedClient::sdxn_fill_ad_proxy_cfg(SdxNetAdProxyCfg&)
    → SdxNet模块初始化
    → vpn_connect(AD代理隧道)
    → SrapTransport::proxy_connect
    → 数据流通过AD代理 → RedPeer::recv/send

VM内AD代理:
    → VDProxyWfp(WFP内核驱动):
        → WfpConnectRedirectClassify → WfpModConnectDest
        → 读取原始目标IP/端口 → FindLocalPortAndProxyPid
        → 重定向到127.0.0.1:localPort(本地代理)
        → 设置localRedirectTargetPID为代理进程
    → VDProxyProvider(用户态凭证提供器):
        → ICredentialProvider → 代理认证
        → ProxyCredential → 代理凭证处理
        → VDStatusWindow → 代理状态显示

WFP过滤层级:
    → FWPM_LAYER_ALE_CONNECT_REDIRECT_V4: 连接重定向
    → 已建立的连接监控
    → 流/数据报/端口分配/释放监控
```

**关键组件**:
- `SdxNetAdProxyCfg`(libtgs): AD代理配置
- `SrapTransport`: 代理传输
- `WfpProxy`(VDProxyWfp): WFP内核代理
- `VDProxyProvider`: 代理认证

---

### 27. 升级更新流程

```
VDC下发更新:
    → AMT_SERVER_HELLO含更新信息(AM_SERVER_HELLO_V1)
    → CVdcLogicHandler::OnGetServerHello → DoUpdateAgent
    → AgentUpdater::DownloadAgentInstaller → HTTP下载安装包
    → HandleDownloadResult → 检查下载结果
        → UPDATE_TYPE_FORCE: 立即强制更新
        → UPDATE_TYPE_MANUAL: 提示用户，等待Explorer启动
        → UPDATE_TYPE_REPAIR: 一键修复
    → CVdcLogicHandler::OnForceUpdateAgent → m_bNeedImmediaUpdate = TRUE
    → CVdcLogicHandler::OnOneKeyRepairAgent → 触发修复安装
    → SetAgentUpdatingEvent → GLOBAL_UPDATE_EVENT通知其他进程

客户端更新:
    → CSAgentService::HandleAutoTest / HandleSetLogLevel
    → Agent更新触发 → HandleHardInfo(PAgentHardInfo sn)
    → AMT_AGENT_UPDATE → AMT_AGENT_UPDATE_DATA(分块传输) → AMT_AGENT_UPDATE_COMPLETE
    → UpdateNewSession → 重启应用加载新版本

VDAgentUpdate服务:
    → CVDAgentUpdateModule::PreMessageLoop
    → GetVDesktopStatus → VDS_DESKTOP_INSTALL_UPDATES
    → InstallAgentUpdate → GetAUpdatePackagePath → CreateProcess(安装程序)
    → OnAUpdateProcessExit → 清理
```

**关键组件**:
- `CVdcLogicHandler`: VDC更新消息处理
- `AgentUpdater`: Agent更新器
- `CVDAgentUpdateModule`: 更新服务模块
- `CSAgentService`: 客户端更新处理

**关键数据结构**:
- `AGENT_VERSION_DATA`: szVersion, uVersionFlag
- `AGENT_VERSION_FLAG_VDI/UPDATEFAILED/CHECKERROR`
- `AMT_AGENT_UPDATE/DATA/COMPLETE`: 更新消息序列

---

### 28. 剪贴板同步流程

```
TGS(SPICE)连接剪贴板:
    客户端→VM:
    → SfClipMgr::startCheckPasteBoard → NSPasteboard监控
    → SfClipMgr::getFormatData → sf_get_clip_data
    → RedClient::on_clipboard_grab → ClipboardGrabEvent
    → RedClient::on_clipboard_request → ClipboardRequestEvent
    → RedClient::send_agent_clipboard_message
    → VD_AGENT_CLIPBOARD_GRAB/REQUEST/RELEASE

    VM→客户端:
    → RedClient::on_clipboard_notify → ClipboardNotifyEvent
    → sf_set_clip_data → SfClipMgr::setClipboardFormatData
    → NSPasteboard write

RDP(RSessionClient)连接剪贴板:
    → ClipVChannel::processMessage
    → CB_MONITOR_READY(0x0001) → CB_FORMAT_LIST(0x0002)
    → ClipVChannel::sendTextFormatList / sendImageFormatList
    → CB_DATA_REQUEST(0x0004) → ClipVChannel::sendDataResponse
    → CB_DATA_RESPONSE(0x0005) → ClipboardMgr → NSPasteboard

DVC剪贴板(librvlclip):
    → CChannelDvcBase::HandleDataUserData
    → ClipdrManager::on_data → ClipdrOperation::process
    → ClipStreamRequest(文件传输) → sf_set_file_percentage

VM内剪贴板:
    → RVLClip::RunClipLoop → CChannelDvcGuest(CHANNEL_TYPE_GUEST)
    → CClipdrManagerGuest → CClipdrOperationGuest
    → HandleMsgCreate → RequestFocusStatus → CheckRule
        → m_pStrategy->GetStatus(ALLOW_S2C) → 服务端到客户端允许?
        → m_pStrategy->GetStatus(ALLOW_C2S) → 客户端到服务端允许?
    → ClipAudit: 剪贴板审计记录

策略控制:
    → clip_in_switch/clip_out_switch: 方向控制
    → COPY_STRING_LEN_MAX=64KB: 最大复制长度
    → ALLOW_FEW_STR/ALLOW_REV_CPY_SIZE: 大小/内容限制
```

**关键组件**:
- `SfClipMgr`(RVLSession): macOS剪贴板管理
- `ClipVChannel`(RSessionClient): RDP剪贴板通道
- `CClipdrManagerGuest`(RVLClip): VM内剪贴板管理
- `ClipAudit`(RVLClip): 剪贴板审计
- `AgentMsgFilter`(spice-server): 剪贴板消息过滤

---

### 29. 磁盘映射流程

```
XDesk通道磁盘映射协商:
    → XDESK_CLIENT_CAP_DEC → CAPABILITY_SRAPDISK(1ULL << 62)
    → DvcXDesk::on_cap_dec → 磁盘映射启用/禁用(按策略)
    → RAPP_DEVSET_ENABLE_DISK(1L<<0) → 设备设置掩码
    → POLICY_BIT_DISABLE_CLIENTMAPDISK_EXECUTE → 禁止从映射盘执行应用

RDP连接磁盘映射:
    → RDPDR通道 → RDP磁盘重定向

SRAP磁盘服务:
    → SRAPDiskService/CMainWork
    → CMainWork::GetCurrentUserSid → 获取用户SID
    → CMainWork::SetMapFolderDiskName → 设置驱动器标签
        → RegCreateKeyExA(HKEY_USERS\{SID}\MountPoints2\##{drive}#{folder})
        → RegSetValueExA(_LabelFromReg, diskName)
    → DiskManager.cpp → 管理共享文件夹挂载/卸载
    → 使用VBox共享文件夹框架(third-part/Runtime/)
    → DiskProxy.cpp → 代理磁盘I/O请求
    → DiskChannel.cpp → 通道通信

SRAPDiskNP(命名空间提供器):
    → SRAPDiskNP.cpp → Windows网络提供器DLL
    → NPAddConnection/NPCancelConnection/NPOpenEnum → 映射网络路径到驱动器号

策略控制:
    → ssl_user_policy_t: devicesettings字段
    → storagetype: public=0 / private=1
    → readonly: 只读标志
```

**关键组件**:
- `DvcXDesk`: XDesk通道磁盘映射
- `SRAPDiskService`: SRAP磁盘服务
- `DiskManager`: 磁盘管理器
- `SRAPDiskNP`: 命名空间提供器

---

### 30. 虚拟打印流程

```
XDesk通道打印映射协商:
    → CAPABILITY协商 → RAPP_DEVSET_ENABLE_PRINTERMAP(1L<<2) / RAPP_DEVSET_ENABLE_VPRINTER(1L<<3)

RDP连接打印映射:
    → RDPDR通道 → 打印机重定向 → PrintFormInfo(纸张规格)

虚拟打印机驱动:
    → rvlvprinter驱动 → 拦截打印输出
    → EMF/Spool数据 → DVC通道发送

打印代理:
    → CPrinterProxyAgent::ProxyWork
    → WaitPersonDisk → 等待个人盘挂载(GLOB_LOAD_PERSONAL_DISK_EVENT)
    → GetNPACfgCount → 读取打印代理配置数量
    → CPrinterProxyManage → 管理虚拟打印机列表
    → CPrinterDvcChannel → DVC通道打印数据传输
    → CProxyJob → 处理具体打印任务

打印配置同步(PCS):
    → CPCS::PCS(VDInit) → 打印机配置同步
    → CPrinterData → 打印机驱动数据管理
    → BackupAndRecover → 备份/恢复打印机设置
    → AMT_PCS_*消息:
        → OnPCSIdentiVerify → VDC认证
        → OnPCSUploadPrintCFG → 上传打印机配置
        → OnPCSGetPrintList → 获取打印机列表
        → OnPCSGetPrintCFG → 获取打印机配置
        → OnPCSGetPrintRegPathList → 获取注册表路径

自定义纸张:
    → PrintPaperForm: Flags, szName[MAX_PAPER_NAMELEN=256], Size, ImageableArea
    → PrintFormInfo: dwPaperFormNum, ppfFormInfo[MAX_PAPER_FORMS=200]
    → DEVMODEINFO: pPrinterName[MAX_PRINTER_NAME=256], pbDevMode, lSize
    → PAPER_SIZE_DEVIATION=5(百分之一厘米) → 纸张尺寸容差
```

**关键组件**:
- `rvlvprinter`: 虚拟打印机驱动
- `CPrinterProxyAgent`: 打印代理
- `CPrinterProxyManage`: 虚拟打印机管理
- `CPrinterDvcChannel`: DVC打印数据通道
- `CPCS`: 打印机配置同步

**关键数据结构**:
- `PrintPaperForm`: 纸张规格
- `DEVMODEINFO`: 打印机设备模式
- `RAPP_DEVSET_ENABLE_PRINTERMAP/VPRINTER`: 策略标志


## 模块依赖关系图

```
┌─────────────────────────────────────────────────────────────────┐
│                      SangforVDIClient (主客户端)                   │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────────────┐  │
│  │ 托盘管理  │  │ 资源管理  │  │ 会话管理  │  │   系统设置        │  │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └──────────────────┘  │
└───────┼─────────────┼─────────────┼───────────────────────────────┘
        │             │             │
        ▼             ▼             ▼
┌───────────────────────────────────────────────────────────────────┐
│                         Service Layer                              │
│  ┌───────────────┐  ┌─────────────────┐  ┌─────────────────────┐  │
│  │ CSAgent Service│  │ RSession Service │  │    RC Service       │  │
│  └───────┬───────┘  └────────┬────────┘  └──────────┬──────────┘  │
└──────────┼───────────────────┼─────────────────────┼───────────────┘
           │                   │                     │
           ▼                   ▼                     ▼
┌────────────────┐  ┌────────────────────────────────────────────────┐
│   CSAgent      │  │              RVLSession + libtgs                 │
│  ┌──────────┐  │  │  ┌──────────┐  ┌──────────┐  ┌───────────────┐  │
│  │WebServer │  │  │  │ 显示通道  │  │ 输入通道  │  │   音频通道     │  │
│  │AuthServer│  │  │  └──────────┘  └──────────┘  └───────────────┘  │
│  │ Agent    │  │  │  ┌──────────┐  ┌──────────┐  ┌───────────────┐  │
│  └──────────┘  │  │  │ USB重定向 │  │ 剪切板    │  │   光标通道    │  │
└────────────────┘  │  └──────────┘  └──────────┘  └───────────────┘  │
        │            └────────────────────────────────────────────────┘
        │                                  │
        ▼                                  ▼
┌────────────────┐              ┌─────────────────────────────────────┐
│   CSMonitor    │              │         SbcWidgetManager            │
│  (进程守护)     │              │  ┌──────────┐  ┌────────────────┐  │
└────────────────┘              │  │SbcTaskbar│  │ MouseEventListener│ │
                                │  └──────────┘  └────────────────┘  │
                                └─────────────────────────────────────┘
```

## 日志文件

### 日志格式说明
RSession.log日志文件中的日志格式为："时间 [pid:tid] [级别]日志内容"
例如："[2026-05-18 15:50:04] [79638:51983][E]logon connect succeed"
“2026-05-18 15:50:04” 是日志时间， 79638是进程号， 51983是线程号，E是日志级别（表示错误）， 日志内容是“logon connect succeed”

RVLSession.log、tgs.log、rvlclip.log日志文件的日志格式为："时间 [pid:tid] [级别] 函数名（文件行号） 日志内容"
例如：
"[2026-05-18 15:49:39] [79527:56335][E]DisplayManager::DisplayManager() (89): read monitor config fail!!"
“2026-05-18 15:49:39” 是日志时间， 79527是进程号， 56335是线程号，E是日志级别（表示错误），"DisplayManager::DisplayManager()"是函数名，89是源码文件打印日志的行号，日志内容是“logon connect succeed”

### 关键日志文件
| 客户端日志 | tcagent日志 | sbc会话日志 | 虚拟桌面会话日志 | sbc2会话日志 | 工作站（pc纳管）会话日志 | 内核日志 | 系统日志 | 剪贴板模块日志 | 升级日志 |
|---------|---------|---------|---------|---------|-------------|-------------|-------------|-------------|-------------|
| SangforVDIClient.log | CSAgent.log | RSession.log  | RVLSession.log、tgs.log | RVLSession.log | RVLSession.log | 无 | 无 | rvlclip.log | SangforVDIClient.install.log |

### 日志目录结构

#### **VDI5.9.8之前版本（不含VDI5.9.8版本）** 的客户端日志目录结构如下：
```
.
├── crash
│   └── SangforVDIClient-2026-04-09-085014.ips # ips为进程奔溃的采样信息，SangforVDIClient为奔溃进程名称，2026-04-09-085014为崩溃时间
├── CSAgent.log # 终端agent日志
├── CSAgentProxy_farben.log
├── CSMonitor.log  # agent守护进程的日志
├── NetStatus
│   └── 2026-04-09 # 2026-04-09 网络延时数据
├── RSessionClient_1 # sbc1远程应用资源，每个资源对应一个日志目录RSessionClient_，1是资源id
│   └── RSession.log # sbc1资源会话的日志
├── RVLSession_sdx_sbc_2 # sbc2远程应用资源，每个资源对应一个日志目录RVLSession_sdx_sbc_，2是资源id
│   ├── SbcWidgetManager.log # sbc2远程应用会话，任务栏管理器的日志
│   ├── rvlclip.log # sbc2远程应用会话，剪贴板模块日志
│   ├── RVLSession.log # sbc2远程应用会话，RVLSession进程日志
│   └── tgs.log # sbc2远程应用会话，tgs协议日志
├── RVLSession_15_6053702576774 # 每个资源对应一个日志目录RVLSession_，15是资源id，6053702576774为资源服务器标记，不同资源其标记不一样
│   ├── audio.log # 音频模块日志
│   ├── rvlclip.log # 剪贴板模块日志
│   ├── RVLSession.log # RVLSession进程日志
│   └── tgs.log # tgs协议日志
├── SangforVDIClient.install.log
└── SangforVDIClient.log # 客户端登录相关日志

```

#### **VDI5.9.8及以上（大于vdi5.9.8）** 版本的客户端日志目录结构如下：
```
.
├── crash # 进程崩溃信息
│   ├── RVLSession_2026-08-27-002200_gyzdeMac.wakeups_resource.diag # 2026-08-27日RVLSession崩溃的日志
│   ├── sdxc_agent_2026-08-27-001711_gyzdeMac.crash # 2026-08-27日sdxc_agent崩溃的日志
│   └── sdxc_monitor_2026-01-29-185925_gyzdeMac.crash # 2026-08-27日sdxc_monitor崩溃的日志
├── gyz # mac系统登陆用户名gyz相关的日志
│   ├── RVLSession_4691513453382_3f43b0b249522da511625cfe5b7edefc_199.200.15.10 # vdc（199.200.15.10）的资源会话（RVLSession）日志
│   │   ├── mix264_clnt.log # RVLSession hedc解码渲染相关日志
│   │   ├── rvlclip.log # RVLSession 剪贴板映射模块相关日志
│   │   ├── RVLSession.log # RVLSession主进程日志
│   │   └── tgs.log # RVLSession tgs模块相关的日志
│   ├── RVLSession_7570557452462_3f43b0b249522da511625cfe5b7edefc_199.200.15.10 # vdc（199.200.15.10）的资源会话（RVLSession）日志
│   │   ├── audio.log # RVLSession audio模块相关日志
│   │   ├── mix264_clnt.log # RVLSession hedc解码渲染相关日志
│   │   ├── rvlclip.log # RVLSession 剪贴板映射模块相关日志
│   │   ├── RVLSession.log # RVLSession主进程日志
│   │   └── tgs.log # RVLSession tgs模块相关的日志
│   ├── SangforVDIClientInteractor.log
│   ├── sdxc_client
│   │   └── sdxc_client.log # mac终端上vdi客户端的日志
│   └── usbmagic_redir.log # usb重定向管理日志
└── root
    ├── SangforVDIClient.install.log # mac终端上vdi客户端安装日志
    ├── sdxc_client
    │   ├── NetStatus # 网络状态日志
    │   │   └── 199.200.15.10 # 连接vdc地址
    │   │       └── 2026-08-27 # 日期对应的网络状态日志
    │   ├── sdxc_agent.log # 终端agent的日志
    │   ├── sdxc_cfgtool.log # 终端 cfgtool的日志
    │   └── sdxc_monitor.log # 终端gent守护进程（sdxc_monitor）的日志
    ├── sysinfo # 终端系统（Mac xOS）信息
    │   ├── arch.txt # 架构信息
    │   ├── cpu.txt # cpu信息
    │   ├── disk.txt # 磁盘信息
    │   ├── env.txt # 环境变量信息
    │   ├── gpu.txt # gpu信息
    │   ├── memory.txt # 内存信息
    │   ├── model.txt
    │   ├── network.txt # 网络信息，网络配置等
    │   ├── os.txt # 系统信息，系统版本
    │   ├── programlist.txt # 安装的程序列表
    │   ├── stack.txt
    │   └── user.txt # 系统用户信息
    └── usbmagicd.log # usb管理进程的日志

```

**关键流程日志实锚点（VDI 5.9.6R1 源码 + 真实样本核对）**

> 来源：《Mac 客户端关键日志与异常日志说明》，结合 `macs/` 代码与真实样本日志生成。
> 代码版本 **VDI 5.9.6R1**（主工程 `macs/SangforVDIClient`）；样本采集环境 VDC `VDI5.9.8`。
>
> **证据分级**：`[READ]` 读源码确认字符串；`[LOG]` 样本日志实测出现；`[KB]` 仅知识库/工作流支撑、样本未捕获。
> 引用时 **`[READ]`/`[KB]` 不得说成"日志里看到的"**，只能说"按代码/已知流程应当出现"，实际需回日志核实。
>
> **版本代际（勿混用关键字）**：5.9.6R1 是 `SangforVDIClient.app + CSAgent + CSMonitor + CSAgentProxy` 代际，
> 会话进程 `RVLSession.app`（虚拟桌面/sbc2）、`RSessionClient.app`（sbc1）。样本目录混有两份 **5.9.8**
> 会话日志（`RSessionClient_sbc_6_*` 走 `sdxc_link` IPC + NGS FreeRDP，`RVLSession_sbc_114_*` 走 `SDX-NET`），
> **日志结构已变**；排障前先按目录名与 `ClientVersion` 确认版本。
>
> **崩溃版本号陷阱**：`.ips` 的 `CFBundleShortVersionString` 是宿主/安装包版本（样本 `7.5.1`），
> 不是业务版本；业务版本以 `CSAgent.log` 的 `app version is ...` 为准。

### 关键流程日志实锚点：正常流程（按进程）

#### 1.1 VDI 客户端启动与依赖服务

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| VDI客户端启动 | 主客户端进程启动 | `[cs] VDI begin to start.` | SangforVDIClient.log | `AppDelegate applicationDidFinishLaunching`；主客户端进程入口 [READ/LOG] |
| VDI客户端启动 | 打印本机网卡 IP | `ip is en11 : 10.128.91.110` | SangforVDIClient.log | 列出 lo0/en0/en11 等各网卡地址，用于核对客户端实际出口 IP |
| VDI客户端启动 | 单实例检查 | `[cs] ec had a instance running.` | SangforVDIClient.log | 已有实例时不再起第二份 [READ] |
| VDI客户端启动 | 服务模块启动 | `[cs] ConfService service start success.` | SangforVDIClient.log | 挨个打印 Conf/Rc/Tray/TimeQry/RSession/CSAgentService 启动成功 [READ/LOG] |
| VDI客户端启动 | 全部服务就绪 | `[cs] all services start success.` | SangforVDIClient.log | 6 个服务全部起好；此后才有 hello/取配置动作 [READ/LOG] |
| VDI客户端启动 | 服务启动失败 | `[ec] manager start services failed.` | SangforVDIClient.log | 任一服务失败即走 `logoutSvpnAndQuit` 退出 [READ] |

#### 1.2 CSAgent 与主客户端的 AIDL/Socket 握手

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 客户端握手 | 主客户端发起 hello | `send csagent hello` | SangforVDIClient.log | `CSAgentService::SendHello` → `CSAgentClientSocket::SendMsgData(AGENT_MSG_HELLO)` [READ/LOG] |
| 客户端握手 | 收到 hello 应答 | `recv csagent hello respond` | SangforVDIClient.log | 应答为空会报 `recv hello res is nul` [READ/LOG] |
| 客户端握手 | 浏览器类型下发 | `recv csagent browser type:2` | SangforVDIClient.log | CSAgent 告知启动来源（VDC / ATrust / UDM 等） [READ/LOG] |
| 客户端握手 | 硬件信息下发 | `recv sn is :9MC80C01D3, mac is :3c:06:30:36:86:26, hardID is ... vdc = t-vdi-vdc.amctest.com` | SangforVDIClient.log | 校验客户端硬件指纹与绑定 VDC 是否一致 [READ/LOG] |
| 客户端握手 | 系统配置下发 | `recv csagent sysconf:5752` | SangforVDIClient.log | 字节数即 sysconf XML 长度 [READ/LOG] |
| 客户端握手 | 资源配置下发 | `receive RcConf` / `rclist is :14888` | SangforVDIClient.log | 资源列表 XML 到达，随后解析出可用资源 [READ/LOG] |

#### 1.3 CSAgent 服务启动、Token 与认证（VDC 侧）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| CSAgent启动 | 单实例文件锁 | `[main] csagent filelock lock` | CSAgent.log | 拿不到锁会报 `there is another csagent web server is running` [READ/LOG] |
| CSAgent启动 | 本机版本 | `[LoadCurrentVersion]app version is 5.9.6.602` | CSAgent.log | 排障先核对客户端版本 [READ/LOG] |
| CSAgent启动 | 设备指纹 | `[getSn]MAC's sn is 9MC80C01D3` / `[getHardId]mac is 3c-06-30-36-86-26` | CSAgent.log | 生成 hardID 的输入；`getMotherBordId err` 在 macOS 上属正常（未实现） |
| CSAgent启动 | HTTPS 端口监听 | `[InitMongoose][WebServer] listen port:31113` | CSAgent.log | 本地只监听；端口段来自配置 [READ/LOG] |
| CSAgent启动 | 服务就绪 | `webserver started.` | CSAgent.log | 之后浏览器/主客户端才能连进来 [READ/LOG] |
| 认证 | 取得登录 Token | `[GetToken]Get token` | CSAgent.log | 浏览器登录成功后由 CSAgent 取 Token [READ/LOG] |
| 认证 | 绑定 VDC 地址 | `[SetServer]VDC adress is t-vdi-vdc.amctest.com 443` | CSAgent.log | 后续所有请求的目标 VDC、端口 [READ/LOG] |
| 认证 | 上报客户端会话信息 | `[update_session]the url is https://.../por/update_session.csp?action=updateClientInfo&twfid=...&sn=...` | CSAgent.log | 携带 `twfid`/`sn`/`mac`/`version`/`real_ip`，会话建立的关键证据 |
| 认证 | 拉起主客户端 | `[StartSangforVDIClient]try start SangforVDIClient` | CSAgent.log | 通过 CSAgentProxy 管道以授权方式启动主客户端 [READ/LOG] |
| 认证 | 客户端连入 | `accept a client` → `recv client hello msg` → `recv client ack msg` | CSAgent.log | 主客户端 socket 接入并完成 hello/ack [READ/LOG] |
| 认证 | 会话确认 | `[HandleStartRemoteSessionRes]rcv start remote sesson res` | CSAgent.log | 客户端回报“已开始远程会话”，登录链路闭环 [READ/LOG] |

#### 1.4 提权代理（CSAgentProxy）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 提权代理 | 日志级别初始化 | `[ECAgentProxyManager]init loglevel to 3` | CSAgentProxy_<user>.log | 启动即打印日志级别 [READ/LOG] |
| 提权代理 | 服务端管道就绪 | `[runPipeServer]open server fd success 4` | CSAgentProxy_<user>.log | 命名管道 `CSAgentProxyPipe_<user>_0` 打开成功 [READ/LOG] |
| 提权代理 | 收到客户端命令 | `[runPipeServer]read message type 1, client id 1` | CSAgentProxy_<user>.log | type 1 = 执行系统命令 [READ/LOG] |
| 提权代理 | 执行 startService.sh | `[handleSystemCmd]do system cmd : [.../shell/startService.sh -h "..." -p "443" -s "..." -a "0"] - (0)` | CSAgentProxy_<user>.log | 以 root 执行启动 VDC代理 服务脚本，末尾 `(0)` 为返回值（注意该行是 LOGE 打的，返回 0 也是错误级别） [READ/LOG] |
| 提权代理 | 回执成功 | `[runPipeServer]reply message succ` | CSAgentProxy_<user>.log | 结果回给客户端管道 [READ/LOG] |

#### 1.5 守护进程（CSMonitor）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 进程监控 | 守护启动 | `[InitMonitorLog]init loglevel to 3` | CSMonitor.log | 守护进程日志级别 [READ/LOG] |
| 进程监控 | 导证书 | `[ImportCert][SYSTEM] cmd(.../CSAgent --import-cert) status(256) WEXITSTATUS false` | CSMonitor.log | 调用 CSAgent 导证书；`status 256` 在 shell 中表示退出码 1，`false` 仅表示非 0 [LOG] |
| 进程监控 | 周期导证书结果 | `[main] import cert result: 0` | CSMonitor.log | 约每分钟一次；`0` 表示成功 [READ/LOG] |
| 进程监控 | Agent 不在运行 | `[CheckCSAgent][main] CSAgent is not running` | CSMonitor.log | 探测失败，进入拉起流程 [READ/LOG] |
| 进程监控 | 判定需拉起 | `[main] CSAgent is not alive， is first run : 1` | CSMonitor.log | `is first run : 1` 表示首次运行，随后 `killall CSAgent` 清理残留 [READ/LOG] |

#### 1.6 会话派遣与握手（主客户端侧状态机）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 资源访问 | 查询虚拟机信息 | `get vdi res success` | SangforVDIClient.log | `VDesktopQuery getVdiRes` 拿到 host/port/资源信息；失败会报 `recv header failed`/`get vdi res GetRandom failed.` [READ/LOG] |
| 资源访问 | 连接参数初始化 | `vpn_switch is 0` / `TcConf.vdc_force_link value:0` | SangforVDIClient.log | 选路方式（0=默认，1=直连，2=VDC 代理，3=AD 代理） [READ/LOG] |
| 会话握手 | 本地程序包准备 | `report state:SESSION_LOCAL_PKG_READING(0X102) errorCode = -1` | SangforVDIClient.log | 状态机第 1 步：拉会话进程包 [READ/LOG] |
| 会话握手 | 本地握手进行 | `report state:SESSION_LOCAL_HANDSHACKING(0X103) errorCode = -1` | SangforVDIClient.log | 与会话进程 socket 握手 [READ/LOG] |
| 会话握手 | 本地握手完成 | `report state:SESSION_LOCAL_HANDSHACKED(0X104) errorCode = -1` | SangforVDIClient.log | 会话进程回报 server hello [READ/LOG] |
| 会话握手 | 会话进程回复 hello | `rsession server reply server hello , sid:540362380` | SangforVDIClient.log | 会话进程侧确认 sid [READ/LOG] |
| 会话握手 | 拉起会话进程 | `start RVLSession rcid:6,vmid:810836230406` | SangforVDIClient.log | 按 rcid 拉起 `RVLSession_<rcid>_<vmid>` 目录并启动进程（sbc1 则为 RSessionClient） [READ/LOG] |
| 会话连接 | 远端连接中 | `report state:RDP_STATE_CONNECTING(0X202) errorCode = -1` | SangforVDIClient.log | 会话进程正连 VDC/VM [READ/LOG] |
| 会话连接 | 远端连接成功 | `report state:RDP_STATE_CONNECTED(0X208) errorCode = -1` | SangforVDIClient.log | **桌面成功出现的核心标志** [READ/LOG] |
| 会话状态 | 会话状态回显 | `RSession state:102 errno:0.` | SangforVDIClient.log | `RSessionVisitor onSessionResponse` 把内部状态码翻译给人看 [READ/LOG] |
| 资源访问 | 快照查询 | `query snapshot stat success.` / `query snapshot info success` | SangforVDIClient.log | 进入桌面后查询并恢复快照（非必需查询成功） [READ/LOG] |
| 资源配置 | 解析资源列表 | `receive RcConf` `rclist is :14888` | SangforVDIClient.log | 资源 XML 解析入口 [READ/LOG] |
| 客户端更新 | 版本查询 | `[CheckVer]http request version is :5.9.6.602` | CSAgent.log | 升级探测，正常会周期性出现 [READ/LOG] |

#### 1.7 虚拟桌面会话（RVLSession）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 会话进程启动 | 进程入口 | `RVLSession start...` | RVLSession_*/RVLSession.log | `AppDelegate applicationDidFinishLaunching` [READ/LOG] |
| 会话进程启动 | 会话服务初始化 | `RSES service:0x7f809c80a600 init.` | RVLSession_*/RVLSession.log | 会话服务对象创建 [READ/LOG] |
| 会话进程启动 | 启动参数 | `param session:540900204.` | RVLSession_*/RVLSession.log | 主客户端下发的 sid；`param key:-s value:...` 为原始入参 [READ/LOG] |
| 会话进程启动 | 会话服务启动 | `session service start..` | RVLSession_*/RVLSession.log | 会话服务进入监听 [READ/LOG] |
| 会话握手 | 进入消息循环 | `session service enter loop.` | RVLSession_*/RVLSession.log | 主客户端随后发 hello/状态 [READ/LOG] |
| 会话握手 | 发送 hello | `session service send hello..` | RVLSession_*/RVLSession.log | 会话进程向主客户端问好 [READ/LOG] |
| 会话握手 | 收消息 | `session service recv msg:0xf001.` / `0xf002` | RVLSession_*/RVLSession.log | 0xf001/0xf002 为握手/配置类消息 [READ/LOG] |
| 会话状态 | 状态变更 | `app state change to 5, mIsConnected 0, mIsConfigOK 0` | RVLSession_*/RVLSession.log | **核心状态机**：5=连接中、10=连接成功、15=配置成功（SDX SBC）、20=UPM 进度 [READ/LOG] |
| 会话状态 | 连接成功 | `app state change to 10, mIsConnected 1, mIsConfigOK 0` | RVLSession_*/RVLSession.log | 远端已连上；sbc2 会再走 10→20→15 的配置阶段 [READ/LOG] |
| 会话状态 | 配置成功 | `app state change to 15, mIsConnected 1, mIsConfigOK 0` | RVLSession_*/RVLSession.log | 仅 SDX SBC 场景出现（`SF_APP_STATE_CONFIG_OK`） [READ/LOG] |
| 显示 | 分辨率重置 | `resetView mResolution 0x0, renderBuffer 1920x1080` | RVLSession_*/RVLSession.log | 渲染缓冲建立；紧接 `setResetViewState: 1` [READ/LOG] |
| 显示 | 首次渲染跳过 | `is mIsViewReseting, ignore drawRect` | RVLSession_*/RVLSession.log | 重置期间丢帧属正常 [READ/LOG] |
| 水印 | 水印下发 | `watermark set.` | RVLSession_*/RVLSession.log | `sf_set_water_mark_config`；下一行 `watermark not need render` 表示策略关闭 [READ/LOG] |
| 选路判断 | 是否 SDX SBC | `isSdxSbc: 0` | RVLSession_*/RVLSession.log | 决定走 SRAP 直连还是 SDX 动态通道 [READ/LOG] |
| 拒绝截屏 | 防截屏失败分支 | `invalid param` / `capture failed error = %d` | RVLSession_*/RVLSession.log | `SfProhibitScreen.m` 私有 API 防截屏的 LOGE 分支；成功时不打日志 [READ] |
| 会话退出 | 收到注销 | `recv logout msg from client` | RVLSession_*/RVLSession.log | `CSessionAdapter::HandleLogout`，主客户端要求退出 [READ/LOG] |
| 会话退出 | 退出开始 | `RVLSession exit begin` | RVLSession_*/RVLSession.log | `applicationWillTerminate` [READ/LOG] |
| 会话退出 | 退出完成 | `RVLSession exit end!` | RVLSession_*/RVLSession.log | 进程安全退出，**非异常** [READ/LOG] |

#### 1.8 SPICE 协议与传输建链（tgs.log）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| SPICE启动 | 协议栈版本 | `starting 0.12.5` | tgs.log | libtgs 协议版本 [READ/LOG] |
| SPICE启动 | 加载 sysconf | `Load sysconf xml  start` | tgs.log | `VDCConfigData::get_xml_config`，随后逐项解析编码/音频/SDX 参数 [READ/LOG] |
| SPICE启动 | 设置 twfid | `set_vdc_twfid: MDAxf8V3NnH8BHUx` | tgs.log | 把登录票据塞进协议栈 [READ/LOG] |
| 传输建链 | 连接目标 | `connect to dstip = 10.17.0.21` | tgs.log | SRAP 直连 VM 的 IP [READ/LOG] |
| 传输建链 | TCP 建链成功 | `select connected to host success.` | tgs.log | SRAP TCP 连接建立 [READ/LOG] |
| 传输建链 | 传输层连接 VM 成功 | `transport connect to vmp success.` | tgs.log | **SRAP 直连成功的关键标志** [READ/LOG] |
| 传输建链 | 传输参数 | `enter srap_transport_connect, param enable_pmtud 0, pmtu 0` | tgs.log | PMTUD 等传输选项 [READ/LOG] |
| 通道轻链 | 主通道 link | `channel main 1-0 link vm_id ...` → `channel:main, id:(1-0) link responsed` | tgs.log | 主通道与 VM 握手完成 [READ/LOG] |
| 通道轻链 | 通道连接参数 | `begin connect, host: ..., link mode: default, protocol_type: 0(0:TCP, 1:UDP), hedc_enable: 0` | tgs.log | link mode/协议/hedc 开关，排障选路问题必看 [READ/LOG] |
| 通道轻链 | 连接成功 | `connect sucess, sockfd:... mode: force direct prottocol_type = 0 tcp[1],sdt[0]` | tgs.log | 通道 socket 建立（日志内确有拼写 `sucess`） [READ/LOG] |
| 显示通道 | 创建主 surface | `receive surface create msessage, id:0, width:1024, height:768, format:32` | tgs.log | 远端画面尺寸/像素格式（日志内拼写 `msessage`） [READ/LOG] |
| 显示通道 | 主 surface 完成 | `create primary start(1024x768 - 32)` / `create primary end(1024x768 - 32)` | tgs.log | **画面渲染的前提** [READ/LOG] |
| 显示通道 | 创建 canvas | `create canvas id 0 - 0 type 1` | tgs.log | 画布创建 [READ/LOG] |
| 显示通道 | 缓冲缓存初始化 | `finish init RenderBufferCache, display 0` | tgs.log | 渲染缓冲就绪 [READ/LOG] |
| 显示通道 | 主屏分辨率 | `get primary display resolution` | tgs.log | 分辨率协商结果 [READ/LOG] |
| 音频通道 | 播放开始 | `playback handle start` | tgs.log | 远端音频开始推流 [READ/LOG] |
| 音频通道 | 音量设置 | `***** set_volume 1 0 1.0 *****` | tgs.log | 播放音量下发 [READ/LOG] |
| 音频通道 | 录制静音设置 | `record_handle_set_mute=======?>` | tgs.log | 录制通道静音开关 [READ/LOG] |
| 动态通道 | 未实现通道 | `no factory for 9` | tgs.log | **告警级**：类型 9 暂无工厂实现，功能缺失但不影响桌面显示，正常环境也会大量出现 [READ/LOG] |
| SDX 传输 | SDX-NET 初始化 | `sdxn_init: ... end, net_instid: 1, ret: 0` | tgs.log | sbc2/动态通道场景，sdx-net 网络实例建立 [LOG] |
| SDX 传输 | 控制流就绪 | `ctrl stream connected, link_mode: 0(DIRECT_CONNECT)` / `ctrl stream ready` | tgs.log | SDX 控制流连上 [LOG] |
| SDX 传输 | 数据流就绪 | `TCP connected when switch mode is AUTO, trigger stream ready` / `data stream ready` | tgs.log | SDX 数据流可用 [LOG] |
| SDX 传输 | 跳过票据 | `sdx use sdx-net, skip ticket and crypto handshake, channel = 0` | tgs.log | SDX 隧道路径不做 SPICE ticket 握手，属正常 [LOG] |

#### 1.9 剪贴板映射（rvlclip.log / SfClipMgr）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 剪贴板 | DVC 通道初始化 | `channel dvc Init success` | rvlclip.log | `CChannelDvcBase::Init` [READ/LOG] |
| 剪贴板 | 服务初始化 | `rvlclip_init success!` | rvlclip.log | `nvc_rvlclip_instance_new` 完成 [READ/LOG] |
| 剪贴板 | 通道初始化回调 | `init channel success` | rvlclip.log | `rvlclip_listener_init_callback` [READ/LOG] |
| 剪贴板 | 管理器启动 | `init manager success` / `start libclip manager 0x...` | rvlclip.log | 双向同步管理器就绪 [READ/LOG] |
| 剪贴板 | 线程启动 | `loop thread start N6CLIPDR17CChannelDvcClientE` | rvlclip.log | DVC 客户端工作线程 [READ/LOG] |
| 剪贴板 | 策略解析 | `init clip strategy mode 0x9 revcpy size 0` | rvlclip.log | `0x9` 等位标志表示剪切板方向策略 [READ/LOG] |
| 剪贴板 | 通道已连接 | `notify channel connect` | rvlclip.log | 远端通道连通，可收发数据 [READ/LOG] |
| 剪贴板 | 策略模式 | `pre grvlmode 9 size 0` | rvlclip.log | 灰度模式与反向拷贝大小 [READ/LOG] |
| 剪贴板 | 文本/图片格式 | `get unicode text format` / `biWidth: ... biHeight: ...` | RVLSession.log（SfClipMgr） | 本地剪切板格式识别 [READ] |
| 剪贴板 | 通道断开 | `notify channel disconnect` | rvlclip.log | 会话结束时的正常断开 |

#### 1.10 音频（audio.log）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 音频播放 | 播放器每帧时长 | `AudioQueuePlayer: ms per frame = 10` / `ms per frame is 10` | audio.log | `libaudio/audio/Player.mm`；采样/声道/帧长，出现即播放通道就绪 [READ/LOG] |
| 音频录制 | 录音器初始化 | `-[Recorder initWithSamplePerSec:bitsPerSample:channelCount:frameSize:callback:userData:] (N): initWithSamplePerSec` | audio.log | 麦克风采集就绪 [READ/LOG] |
| 音频录制 | 录音器释放 | `-[Recorder dealloc] (N): dealloc recoder` | audio.log | 录制停止释放 [READ/LOG] |

#### 1.11 sbc2 远程应用任务栏（SbcWidgetManager.log）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| sbc2任务栏 | 管理器初始化 | `SbcWidgetManager init begin` / `SbcWidgetManager init end` | SbcWidgetManager.log | 进程入口与完成 [READ/LOG] |
| sbc2任务栏 | 会话路径 | `main]sdx sbc session path: 114_0, log path: .../RVLSession_sbc_114_.../logs_sangfor/` | SbcWidgetManager.log | 与哪条 sbc2 会话目录对应 [LOG] |
| sbc2任务栏 | 创建与 Taskbar 的服务 | `create server[SbcwidgetManager <-> Taskbar] success:/tmp/taskbarSrv_...sock` | SbcWidgetManager.log | 命名 socket 监听 [READ/LOG] |
| sbc2任务栏 | 创建与 Session 的服务 | `create server[Session <-> SbcwidgetManager] success:/tmp/sbcWidgetManager_...sock` | SbcWidgetManager.log | 命名 socket 监听 [READ/LOG] |
| sbc2任务栏 | 会话连入 | `sessionConnection]Session connect SbcWidgetManager success:socket:...` | SbcWidgetManager.log | RVLSession 接入 [LOG] |
| sbc2任务栏 | Taskbar 连入 | `connectToServer]connect to SbcWidgetManager:/tmp/taskbarSrv_...sock success` | SbcWidgetManager.log | 任务栏进程接入 [LOG] |
| sbc2任务栏 | 任务栏就绪 | `processTaskbarMessage]received taskbar(...,pid:...) client ready` | SbcWidgetManager.log | 任务栏客户端可用于建窗 [READ/LOG] |
| sbc2任务栏 | 建立任务栏窗口 | `handleTaskbarCreate]connection between SbcWidgetManager and Taskbar not build , now build it` | SbcWidgetManager.log | 首次建窗时补建连接 [READ/LOG] |
| sbc2任务栏 | 创建标签页 | `sendTaskbarMsg]send N bytes data to taskbar(wnd:...,ownerId:...),msg:kCreateTab` | SbcWidgetManager.log | `SbcWidgetManager.cpp` 的 `sendTaskbarMsg`，`kCreateTab` 让应用窗口在任务栏出现 [READ/LOG] |

#### 1.12 sbc1 远程应用会话（RSession.log，新版 5.9.8 样本）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| sbc1会话 | 进程启动 | `RSES app start...` | RSessionClient_sbc_*/RSession.log | sbc1 壳进程入口 [LOG] |
| sbc1会话 | 启动参数 | `param key:--sid value:140686652135160.` / `--rid value:6.` / `--vdcip value:10.68.101.18.` | RSession.log | sid/资源 id/VDC 地址 [LOG] |
| sbc1会话 | sdxc_link 初始化 | `[sdxc_link] [InitLink:29] start init sdxc_link for ...` | RSession.log | 新版 sbc1 走 sdxc_link IPC [LOG] |
| sbc1会话 | IPC 通道就绪 | `[sdxc_link] [IpcChannelStatus:223] ipc channel status to true` | RSession.log | 与主客户端 IPC 打通 [LOG] |
| sbc1会话 | 会话参数下发 | `[sdxc_link] [ParseSessionParam:125] recv session start param:{...}` | RSession.log | JSON 里含 ClientVersion/ServerIP/SessionKey [LOG] |
| sbc1会话 | 选路配置 | `[sdxc_link] [ParseUserTcConf:1043] vdc_force_link 0 (0:default 1:direct 2:vdc proxy 3:ad proxy)` | RSession.log | 选路方式 [LOG] |
| sbc1会话 | NGS 开始连接 | `Ngs conn connect..` / `[NGS]"begin connect server."` | RSession.log | 进入 NGS FreeRDP 连接 [LOG] |
| sbc1会话 | 连接目标 | `[NGS]"tcp_connect connected to 10.70.137.61:7172"` / `[NGS]"connect to dstip = 10.70.137.61"` | RSession.log | 目标应用服务器 [LOG] |
| sbc1会话 | 传输连接成功 | `[NGS]"connect server success."` | RSession.log | NGS 建链完成 [LOG] |
| sbc1会话 | 登录成功 | `logon connect succeed.` | RSession.log | 正常由 `LogonVChannel` 的 `logonConnectSucceed` 以 **INFO** 打印；`ShellVChannel` 有一处 **SFLOGE** 同文遗留。**E 级不要直接当失败**，出现即 logon 通道连上 [READ/LOG] |
| sbc1会话 | 剪贴板通道 | `[rdpclip_log][clip_channel][log]:clip channel connected` | RSession.log | 远程应用剪贴板通道连通 [LOG] |
| sbc1会话 | 连接结果 | `connect result:0, isreconnecting:0` | RSession.log | `0` 表示成功、非重连 [LOG] |

#### 1.13 客户端安装（SangforVDIClient.install.log）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 客户端安装 | 安装开始 | `Mac OS X package start installation...` | SangforVDIClient.install.log | install.sh 入口 [READ/LOG] |
| 客户端安装 | 权限与软链 | `+ sudo chmod -R 777 /Applications/SangforVDIClient.app/Contents/Resources/logs/` | SangforVDIClient.install.log | `set -x` 轨迹，逐条 `+ ...` [LOG] |
| 客户端安装 | 注册守护 | `install launch daemon` / `install launch daemon com.sangfor.CSMonitor.plist` | SangforVDIClient.install.log | `com.sangfor.CSMonitor` [READ/LOG] |
| 客户端安装 | 注册代理 | `install copy launch agent` / `install launch agents com.sangfor.CSAgentProxy.plist` | SangforVDIClient.install.log | `com.sangfor.CSAgentProxy` [READ/LOG] |
| 客户端安装 | 安装完成 | `install all ok!` | SangforVDIClient.install.log | 安装成功标志 [READ/LOG] |
| 客户端安装 | 清理代理 | `deal CSAgentProxy of farben` | SangforVDIClient.install.log | 为已登录用户重启代理 [READ/LOG] |
| 客户端安装 | 卸载镜像 | `detach SangforVDIClient` / `"disk4" ejected.` | SangforVDIClient.install.log | 安装盘弹出 [LOG] |

#### 1.14 注销与退出（不是异常）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 注销 | Web 侧注销 | `hanle user logout from web` | SangforVDIClient.log | `CSAgentService` 收到 CS Agent 的退出消息（日志原文 `hanle` 为拼写） [READ/LOG] |
| 注销 | 开始退出 | `logoutAndExit, sender: 0x...` | SangforVDIClient.log | `ServiceViewController`；`sender: 0x0` 表示由托盘/VDC 触发 [READ/LOG] |
| 注销 | 服务停止 | `[cs] service logout begin.` → `[cs] service logout end.` | SangforVDIClient.log | 逐个 StopServices [READ/LOG] |
| 注销 | 会话注销 | `LogoutSession]logout session` | SangforVDIClient.log | 通知会话服务 [READ/LOG] |
| 注销 | VDC 关机 | `[timeqry] recv vdc shutdown msg` → `ProcessShutDown` | SangforVDIClient.log | VDC 下发关机类注销 [READ/LOG] |
| 注销 | CSAgent 侧注销 | `reiceve web logout msg` → `[Agent] logout success, reset session` | CSAgent.log | CSAgent 清理会话（`reiceve` 为拼写） [READ/LOG] |
| 注销 | 断开 UDM | `logout udm` → `udm logout failed` | CSAgent.log | **非 UDM 场景登录也会打 `udm logout failed`**，需结合前面 `udm aready logout` 判断为无害 [LOG] |

---

### 关键流程日志实锚点：异常日志（失败与错误）

#### 2.1 启动、配置与安装异常

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 客户端启动 | 网络状态记录为空 | `[GetErrNetStatus][NET-MANAGER]Manager get data null` | SangforVDIClient.log | 读不到 NetStatus 记录，通常首次启动/当日无记录，属轻微；持续出现说明网络探测没跑 [LOG] |
| 客户端启动 | 读网络记录失败 | `[ReadBinFile][NET-RECORD]open file .../NetStatus/2026-4-9 failed. err:2, msg:No such file or directory` | SangforVDIClient.log | 当日网络记录文件缺失，无害 [LOG] |
| 客户端启动 | 主题文件删除失败 | `[runRemoveTheme]rename failed No such file or directory.` | SangforVDIClient.log | 清理旧主题包时文件不存在，无害 [LOG] |
| 客户端启动 | atrust 检查未启用 | `-[ServiceViewController startAtrustCheckTimer]atrust policy disable, return` | SangforVDIClient.log | 非 ATrust 登录方式的正常提示（实为 LOGE） [LOG] |
| 客户端启动 | 服务启动失败 | `[ec] manager start services failed.` | SangforVDIClient.log | **真异常**：随即 `logoutSvpnAndQuit` 退出，需看哪个服务 Init 失败 [READ] |
| 配置解析 | vtp_type 为空 | `strtol fail, error 22(Invalid argument), val 0, str` → `vtp_type is invalidate type vtp_type =` | SangforVDIClient.log | 资源 XML 缺 `vtp_type` 字段（592 及更早 VDC 常见），代码回落为 HCI 资源，**属兼容性提示** [READ/LOG] |
| 配置解析 | 状态上报缺 appTag | `[OnReportState]INVALID_APP_TAG` | SangforVDIClient.log | 会话级状态本就无 appTag，几乎每次状态上报都会跟一条，**可忽略** [READ/LOG] |
| 安装 | 首次运行无残留进程 | `No matching processes were found` | SangforVDIClient.install.log | `killall` 未找到进程，正常 [LOG] |
| 安装 | 用户 sudo 失败 | `sudo: unknown user farben` / `sudo: error initializing audit plugin sudoers_audit` | SangforVDIClient.install.log | **异常**：登录用户与安装执行用户不一致，导致该用户的代理未重启 [LOG] |
| 安装 | Qt 库解压失败 | `install.sh: line 67: //解压qt库: No such file or directory` | SangforVDIClient.install.log | 脚本注释行被当命令执行，通常无害但需确认库已就位 [LOG] |

#### 2.2 CSAgent 与认证异常

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| CSAgent启动 | 重复实例 | `[RunWebServer][main] there is another csagent web server is running` | CSAgent.log | **正常/异常两可**：CSMonitor 拉起子进程会打这条，父实例被文件锁挡住是预期行为 [READ/LOG] |
| CSAgent启动 | 证书重复导入 | `[ImportCA][main] there is another csagent is importing cert` | CSAgent.log | 并发导证书被挡住，等下一次即可 [LOG] |
| 证书 | 系统证书未找到 | `[CheckSysCertificate]... cmd(security find-certificate ...) status(256) WEXITSTATUS false` → `[CertUtil] run command failed` | CSAgent.log | 首次安装尚未信任 CA，`256`=退出码 1 [LOG] |
| 证书 | 硬件 ID 取不到主板 | `[getHardId][hardid] getMotherBordId err = ... hs not been implemented for Mac OS X yet` | CSAgent.log | macOS 未实现主板 ID，**正常**，实际用 MAC 计算 hardID |
| 认证 | ATrust 查询失败 | `[GetAtrustInfo] atrust_sync_query_status failed. errcode:255` | CSAgent.log | 未接入 ATrust 环境必然出现，**可忽略**；接入 ATrust 时才需关注 [READ/LOG] |
| 认证 | 连 VDC 失败 | `connect server:%s failed, errno=%d, reason=%s.` | CSAgent.log（Agent.cpp） | 网络不可达/端口被拦 [READ] |
| 认证 | 域名解析失败 | `get host failed, h_errno=%d, reason=%s` | CSAgent.log | DNS 问题 [READ] |
| 认证 | 配置下载失败 | `[ConfDownloadThread]` 伴随 `get xml_config failed` / `get xml_resource failed` | CSAgent.log | sysconf/rcconf 拉取失败，主客户端将没有资源 [READ] |
| 认证 | ATrust 登录失败 | `atrust auth failed, ret=%d, errorMsg=%s` | CSAgent.log | ATrust 认证被拒 [READ] |
| 认证 | UDM 认证失败 | `udm auth failed` / `udm get auth_code failed error = %s` | CSAgent.log | UDM 侧失败 [READ] |
| 认证 | UDM 全 VDC 连不上 | `udm all vdc_adress connect failed` | CSAgent.log | 多地址都没通 [READ] |
| 端口 | 端口不可用 | `[WebServer] port %d can not use` / `[WebServer] detect useable port failed` | CSAgent.log | 端口段全被占用，本地服务起不来 [READ] |
| 登录信息 | 上报失败 | `upload client info failed` | CSAgent.log | 客户端信息/心跳上报失败 [READ] |

#### 2.3 会话派遣与握手异常

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 资源访问 | 查询虚拟机失败 | `recv header failed` / `recv header magic err` / `recv data magic err` | SangforVDIClient.log | 与 VDC 的 vd_query 应答异常（协议/超时） [READ] |
| 资源访问 | 查询状态超时 | `wait requery vd status timeout :%ds` | SangforVDIClient.log | 开机中长时间未就绪（默认 `VD_QUERY_TIMEOUT`） [READ] |
| 资源访问 | 主机无效 | `query vd status is ok ,but host is invalid` | SangforVDIClient.log | 资源状态正常但分配主机无效，VDC/HCI 侧问题 [READ] |
| 资源访问 | 容器提前销毁 | `NotifyTgsVdcDisconnect]onVDQuerySuccess: get socket client failed` | SangforVDIClient.log | **告警**：需通知会话断开时客户端已销毁（注销/断开后常见），可忽略 [LOG] |
| 会话派遣 | 拉起过快 | `[StartRemoteSession]start remote session is too fast` | SangforVDIClient.log | 上一次会话尚未收尾又点开，属节流提示 [LOG] |
| 会话握手 | 握手超时 | `RSES_CLINET_STARTTIMEOUT` 超时回调（`OnTimeout`） | SangforVDIClient.log | 会话进程迟迟不 hello，随后 SESSION_ERROR [READ] |
| 会话握手 | 会话服务选择 | `[rsession] service selector is null.` / `service server create failed` / `Service select accure error.` | SangforVDIClient.log | RSessionService 初始化失败，会话根本无法拉起 [READ] |
| 会话握手 | 发送状态失败 | `send state, need send:%u, actual:%u`（actual≠need 即失败） | SangforVDIClient.log | 主客户端与会话进程 socket 半断 [READ] |
| 会话结束 | 会话错误态 | `report state:SESSION_ERROR(0X108) errorCode = -1` | SangforVDIClient.log | **会话被断开的核心标志**，需与同刻 `OnRead][cms] select peer socket:%d close.` 对照 [READ/LOG] |
| 会话结束 | socket 关闭 | `OnRead][cms] select peer socket:14 close.` → `OnClose]sid:... socket onclose , handshake:1` | SangforVDIClient.log | `handshake:1` 表示握手后才断，通常是 VM/服务端断开或用户退出 [READ/LOG] |
| 会话派遣 | 资源项缺失 | `start remote session,get rcitem failed` / `vdc no default rcid` | SangforVDIClient.log | 资源 XML 里找不到该 rcid [READ] |

#### 2.4 虚拟桌面会话异常（RVLSession.log）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 会话启动 | 参数非法 | `RVLSession start with inivade param.` | RVLSession.log | 启动参数缺失/错误（拼写 `inivade`） [READ] |
| 会话启动 | 日志级别空 | `set loglevel but level is null` | RVLSession.log | 主客户端没下发日志级别 [READ] |
| 会话通道 | 建 socket 失败 | `session service creat sock client failed.` | RVLSession.log | 无法连回主客户端，会话必失败 [READ] |
| 快照 | 快照失败 | `send get snapshot info cmd failed` / `recover snapshot timeout` / `query snapshot stat failed.` | RVLSession.log | 快照相关失败，**不阻断进入桌面** [READ] |
| 虚拟机控制 | 关机/重启失败 | `send reboot vm failed` / 关机失败 | RVLSession.log | VM 控制通道问题 [READ] |
| 消息收发 | 发送失败 | `send link type msg type failed` / `send get vm state cmd failed` | RVLSession.log | 会话 socket 断开 [READ] |
| 配置拷贝 | 配置缺失 | `copy sysconf failed` / `copy rcconf failed` | RVLSession.log | 主客户端配置未传到会话进程 [READ] |
| 渲染 | 水印不需渲染 | `watermark not need render cfg = ... cfg->WaterMarkSettings = 0` | RVLSession.log | **W 级、正常**：策略关闭水印 [LOG] |
| 渲染 | 光标无效 | `pointer param invalid,pointer 0x...,use macosx default cursor` | RVLSession.log | **W 级、正常**：远端未给光标用系统默认 [LOG] |
| 网络 | ICMP 探测失败 | `send icmp failed! errno = %d` / `no replay in time! timeout :%d ms` / `initICMPSocket failed!` | RVLSession.log | 网络质量探测异常，反映链路差但不一定断会话 [READ] |

#### 2.5 SPICE / 传输异常（tgs.log）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 传输建链 | 链路模式非法 | `invalid link mode [4]` | tgs.log | 选路模式不被该路径支持（如 SDX 场景误配 AD 代理），**sbc2/SDX 常见** [READ/LOG] |
| 传输建链 | 连接对端失败 | `connect to peer, host:%s failed.` | tgs.log | TCP 到 VM/代理失败 [READ/LOG] |
| 传输读数据 | 对端断开 | `socket %d recv failed, disconnected by remote server.` | tgs.log | **远端主动断开**，最常见断线根因 [READ/LOG] |
| 传输读数据 | 读取失败 | `recv data failed, Resource temporarily unavailable (35)` | tgs.log | errno 35 = EAGAIN，非阻塞下无数据；配合上一条即断链 [READ/LOG] |
| 传输读数据 | 收包失败 | `receive failed, now:-1 size:%d, Resource temporarily unavailable (35)` | tgs.log | 通道层收到断链异常 [READ/LOG] |
| 通道 | 通道异常 | `channel main 1-0 get Exception, _error 1, abort` | tgs.log | 主通道异常终止 [READ/LOG] |
| 通道 | 通道断开 | `channel display 2-0 get DisconnectedException, _error 15` → `channel display 2-0 disconnect, _action 1` | tgs.log | **各通道批量断开** = 会话掉线，`display/playback/record/input/cursor` 会连着刷 [READ/LOG] |
| 通道 | 等待失败 | `channel input 3-0 get Exception, _error 1, wait error select failed` | tgs.log | select 报错，socket 已坏 [READ/LOG] |
| SDX | 子流未连接 | `sdx sock was not connected, substream: %d-%d` | tgs.log | SDX 子流断开（sbc2） [READ/LOG] |
| SDX | 动态通道找不到 | `find dynamic channel(id:%d), but not found!` | tgs.log | DVC 通道已释放 [READ/LOG] |
| 通道数据 | 发送失败 | `send pack header failed, ret:-1, errno:35` | tgs.log | 通道写满/断开，视频侧会伴随卡顿 [READ/LOG] |
| 显示器 | 读显示器配置失败 | `DisplayManager::DisplayManager() (N): read monitor config fail!!` | tgs.log | **首个会话常见，属正常回落** [READ/LOG] |
| 配置 | 加载配置串失败 | `get_spice_param_config() (N): LoadXmlStr  fail` | tgs.log | 策略串解析失败，回默认值 [LOG] |
| 配置 | FQP 缺省 | `sdx parse_FqpConf failed use default FqpConf value.` | tgs.log | **W 级、正常**：VDC 未下发 FQP [READ/LOG] |
| 音频 | 算法缺省 | `<Playback> algorithm node get failed:2 use default celt051` | tgs.log | **I 级、正常**：未配算法回落 celt051 [READ/LOG] |
| USB | 通道创建超时 | `UsbRedirectorManager::initUSBMagic(uint32_t) (N): timeout waiting for channel create complete` | tgs.log | USB 重定向通道建不起来，USB 不可用 [READ/LOG] |
| sbc2 本地 socket | 连不上任务栏 | `connect to /tmp/sbcWidgetManager_%d_%d.sock failed.` / `connect to local socket ... failed.` | tgs.log | SbcWidgetManager 未就绪或崩溃，sbc2 任务栏异常 [READ/LOG] |
| sbc2 输入 | 本地输入 socket 失败 | `unix socket connet error: %d, No such file or directory,/tmp/SpiceInputEvent-%d.udsrv` | tgs.log | 输入事件通道缺失，键鼠可能失效 [READ/LOG] |
| sbc2 界面 | 工作区设置失败 | `send CMT_SET_WORKAREA_FOR_MAC failed, ret: -1` | tgs.log | 远程应用窗口尺寸未同步 [READ/LOG] |
| sbc2 显示 | 时间同步失败 | `DisplayChannel::update_vdctime(time_t) (N): _sdxd_wrapper is NULL` | tgs.log | SDX 封装未初始化，时间同步跳过 [READ/LOG] |

#### 2.6 剪贴板、音频与 sbc1 异常

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 剪贴板 | 分配 DIB 失败 | `malloc dib mem failed, len:%u, len:%u` | RVLSession.log（SfClipMgr） | 大图/大文件剪贴板内存不足 [READ] |
| 剪贴板 | 文本为空 | `text is null ,so can not send` | RVLSession.log | **W 级**：空内容不发送属正常 [READ] |
| 剪贴板 | 格式不支持 | `unsupport formatlist:%d` / `un support format:%d` | RVLSession.log | **W 级**：不支持的剪贴板格式 [READ] |
| 剪贴板 | 保存图片失败 | `save clip image error, image init failed!` | RVLSession.log | 图片转换失败 [READ] |
| 剪贴板 | 清异步通知 | `SetReciveNotify ... clear async notify` | rvlclip.log | **E 级但正常**：注销时清通知 [LOG] |
| 剪贴板 | 断开通知失败 | `NotifyReciveDisConnect ... notify err %d` / `no recv notify interface` | rvlclip.log | **E 级但正常**：断开时通知接口已清，可忽略 [LOG] |
| 音频 | 每帧时长异常 | `AudioQueuePlayer: ms per frame = 0`（或异常大） | audio.log | 每帧时长为 0/异常，采样参数不对，声音异常或无声 [READ] |
| sbc1 | 会话退出 | `[sdxc_link] [IpcRecv:206] session logout` / `[SendData:75] session exit` | RSession.log | **W 级、正常**：用户退出 [LOG] |
| sbc1 | NGS 主动断开 | `[NGS]"Loop exit: user want to disconnect.."` / `Ngs conn disconnect..` | RSession.log | **I 级、正常**：用户主动断开 [LOG] |
| sbc1 | 剪贴板通道断开 | `[rdpclip_log][clip_channel][log]:clip channel disconnected` | RSession.log | 会话结束后正常 [LOG] |
| sbc1 | 应用级错误通知 | `[shell_channel][log]:CMT_ERROR_NOTIFY,nAppResId:N,nAppKey:N,nErrorId:N` | RSession.log | 远程应用报错误码，需按 `nErrorId` 查 [LOG] |
| sbc1 | 连接错误码 | `[NGS][is_need_exit:%d]:"there is error code(%d)."` | RSession.log | 连接被判需退出，配合 `logon connect succeed` 缺失判断 [LOG] |
| sbc1 | 参数告警 | `Invalid parameter: -AppleLanguages` / `Invalid parameter: (zh-Hans)` | RSession.log | **E 级但正常**：语言参数解析告警 [LOG] |

#### 2.7 进程崩溃（crash）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 崩溃 | 主客户端崩溃 | `"exception":{"type":"EXC_BAD_ACCESS","signal":"SIGSEGV","subtype":"KERN_INVALID_ADDRESS at 0x0000000000000018"}` | crash/SangforVDIClient-*.ips | 空指针/野指针访问 [LOG] |
| 崩溃 | 崩溃栈 | `ECLoopBuffer::DataSize()` ← `CSAgentClientSocket::ProcessRecvBuffer` ← `CSAgentService::Run` | crash/SangforVDIClient-*.ips | 收包缓冲区越界/已释放，**升级到该版本前必查** [LOG] |
| 崩溃 | 崩溃进程版本 | `"procPath":".../SangforVDIClient"`、`CFBundleShortVersionString` | crash/SangforVDIClient-*.ips | 确认崩溃的确切版本与时间 [LOG] |

> **注意**：样本 `.ips` 中 `bundleInfo.CFBundleShortVersionString` 为 `7.5.1`（安装包/宿主版本号），与业务版本 `5.9.6.602` 不同名，排障时以 `CSAgent.log` 的 `app version is ...` 为准。

---

### 关键流程日志实锚点：排障速查（实测）

#### 3.1 关键链路「一条日志过一遍」

```
CSAgent.log:   Get token → VDC adress is → update_session url → try start SangforVDIClient
               → accept a client → recv client hello msg → recv client ack msg
               → rcv start remote sesson res
SangforVDIClient.log:
               [cs] all services start success. → send csagent hello → recv csagent hello respond
               → recv sn is ... vdc = ... → recv csagent sysconf → receive RcConf
               → get vdi res success → report SESSION_LOCAL_PKG_READING(0x102)
               → report SESSION_LOCAL_HANDSHACKED(0x104) → start RVLSession rcid:...
               → report RDP_STATE_CONNECTING(0x202) → report RDP_STATE_CONNECTED(0x208)   ← 桌面出来
RVLSession.log: RVLSession start... → session service send hello..
               → app state change to 5 → 10 →（sbc: 20/15）
tgs.log:       transport connect to vmp success. → channel:main link responsed
               → create primary start/end → finish init RenderBufferCache   ← 画面出来
```

**判定**：
- 停在 `CSAgent.log / Get token` 前 → 浏览器/ATrust/UDM 登录没完成；
- 到 `VDC adress is` 但没有 `update_session` → Token 无效或 VDC 不通；
- `all services start success.` 没有 → 看 `[ec] manager start services failed.` 与各服务 Init 失败日志；
- 没有 `get vdi res success` → 看 `recv header failed` / `wait requery vd status timeout`（VDC/HCI 侧）；
- 有 `0x102/0x104` 没有 `0x208` → 会话进程侧问题，转 RVLSession.log / tgs.log；
- `tgs.log` 有 `transport connect to vmp success.` 但没 `create primary end` → 显示通道问题（分辨率/编码/GPU）。

#### 3.2 常见「假异常」清单（不要误判）

| 关键字 | 级别 | 为何正常 |
|---|---|---|
| `INVALID_APP_TAG` | E | 会话级状态本无 appTag，每条状态上报跟一条 |
| `vtp_type is invalidate type vtp_type =` | E | 老版本 VDC 资源 XML 无该字段，回落 HCI |
| `there is another csagent web server is running` | E | CSMonitor 拉起的子进程被父实例文件锁挡住 |
| `udm logout failed` / `udm aready logout` | E/W | 非 UDM 场景注销也会打 |
| `atrust_sync_query_status failed. errcode:255` | E | 未接 ATrust 环境必然出现 |
| `getMotherBordId ... not been implemented for Mac OS X` | E | macOS 不支持主板 ID |
| `no factory for 9` | W | 类型 9 通道无实现，不影响桌面 |
| `read monitor config fail!!` | E | 回落到系统显示器配置 |
| `onVDQuerySuccess: get socket client failed` | W | 注销/断开后通知时客户端已销毁 |
| `SetReciveNotify ... clear async notify` / `notify err` | E | 剪贴板断开时清已通知接口 |
| `logon connect succeed.`（sbc1） | I/E | 正常是 INFO；ShellVChannel 有同文 SFLOGE 遗留，多为成功日志 |
| `Invalid parameter: -AppleLanguages` | E | 语言参数解析告警 |
| `start remote session is too fast` | W | 会话节流提示 |

#### 3.3 断线定位顺序

1. `SangforVDIClient.log` 搜 `SESSION_ERROR(0X108)` 与同一时刻的 `OnRead][cms] select peer socket` / `OnClose ... handshake:1`；
2. `RVLSession.log` 搜 `app state change to` / `exit begin`，看是收到 `recv logout msg`（用户/服务端主动）还是异常；
3. `tgs.log` 搜 `disconnected by remote server` / `DisconnectedException` / `_error 15`，区分「远端断」还是「本地超时」；
4. sbc2 再搜 `sdx sock was not connected` / `invalid link mode`；sbc1 搜 `[NGS]` / `error code(`；
5. `NetStatus/<日期>`（二进制）与 `RVLSession.log` 的 ICMP 行核对是否链路质量导致。

#### 3.4 每条关键日志的源码定位速查

| 日志文件 | 源码位置 |
|---|---|
| SangforVDIClient.log | `macs/SangforVDIClient/Sources/`：`Service Manager/ServiceManager.cpp`（服务启动宏）、`Service/CSAgent Service/CSAgentService.mm`（hello/rcconf/hardinfo）、`Service/RSession Service/RSessionController.cpp`（状态机/INVALID_APP_TAG/vtp_type）、`Service/RSession Service/VDesktopQuery.m`（get vdi res）、`Controller/ServiceViewController.m`（注销） |
| CSAgent.log | `macs/CSAgent/Sources/`：`main.cpp`（filelock/webserver）、`Agent/WebServer.mm`（listen port/Get token/VDC adress/update_session）、`Agent/SocketServer.mm`（hello/ack/start remote session res）、`Agent/Agent.cpp`（try start SangforVDIClient/logout success）、`Agent/AuthServer.cpp`（GetAtrustInfo） |
| CSMonitor.log | `macs/CSMonitor/main.cpp`（CheckCSAgent/import cert/is not alive） |
| CSAgentProxy_<user>.log | `macs/CSAgentProxy/EasyPipeServer.cpp`（runPipeServer/handleSystemCmd） |
| RVLSession.log | `macs/RVLSession/RVLSession/Source/`：`AppDelegate.m`、`SessionService.mm`、`SfSessionState.m`（app state change to）、`SfView.m`（resetView/drawRect） |
| tgs.log | `macs/libtgs/Source/spice/client/`（`application.cpp`/`red_client.cpp`/`red_channel.cpp`）+ `macs/Common/transport/`（`srap_transport.cpp`/`srap_tcp.cpp`/`srap_sdx.cpp`） |
| rvlclip.log | `macs/librvlclip/rvlclip/`（`rvlclip.cpp`/`ClipdrChannel.cpp`/`ClipdrLoop.cpp`） |
| sbc1 RSession.log | `macs/RSessionClient/RSessionClient/Sources/Ngs/Channels/`（`Logon/LogonVChannel.m`/`Shell/ShellVChannel.m`）+ `macs/ngs/ngs/libngs/`（`freerdp/core/freerdp.c`/`srap.c`/`utils/tcp.c`） |
| SbcWidgetManager.log | `macs/SbcWidgetManager/SbcWidgetManager.cpp` |
| 安装日志 | `macs/Resources/installshell/install.sh` |

## 核心功能详解

### 1. 远程桌面显示
- **模块**: libtgs (display_channel) + RVLSession (SfView)
- **功能**: 接收远程桌面图像流，解码并渲染到本地窗口
- **支持编码**: MJPEG、GLZ、H.264 (mix264)
- **特性**: 分辨率自适应、多显示器支持、全屏模式

### 2. 输入重定向
- **模块**: libtgs (inputs_channel)
- **功能**: 捕获本地键鼠输入，发送到远程虚拟机
- **支持**: 键盘事件、鼠标移动/点击、滚轮、修饰键同步

### 3. 音频传输
- **模块**: libtgs (playback_channel, record_channel) + libaudio
- **功能**: 双向音频传输
  - 播放: 远程音频 → 本地扬声器
  - 录制: 本地麦克风 → 远程

### 4. 剪切板同步
- **模块**: RVLSession (SfClipMgr) + librvlclip + libtgs (ClipdrChannel)
- **功能**: 双向剪切板同步
- **支持内容**: 文本、文件
- **策略配置**: 双向/仅服务端到客户端/仅客户端到服务端

### 5. USB设备重定向
- **模块**: libtgs (usbredir_channel, usb_redirector_manager)
- **功能**: 将本地USB设备重定向到远程
- **支持设备**: USB存储、打印机、摄像头、智能卡

### 6. 远程应用 (SBC)
- **模块**: SbcTaskbar + SbcWidgetManager
- **功能**: 将远程应用窗口集成到本地桌面
- **特性**: Dock栏图标、托盘图标、窗口管理

### 7. 会话管理
- **模块**: SangforVDIClient + RVLSession
- **功能**: 管理VDI会话生命周期
- **支持**: 多会话、会话恢复、网络断线重连

### 8. 安全认证
- **模块**: CSAgent (WebServer, AuthServer)
- **功能**: 用户认证和会话管理
- **支持**: VDC、ATrust、UDM多种认证方式

---

## 文件路径索引

| 功能模块 | 主要文件路径 |
|---------|-------------|
| 主客户端 | `SangforVDIClient/Sources/` |
| CSAgent | `CSAgent/Sources/Agent/` |
| RVLSession | `RVLSession/RVLSession/Source/` |
| SbcTaskbar | `SbcTaskbar/SbcTaskbar.cpp` |
| SbcWidgetManager | `SbcWidgetManager/SbcWidgetManager.cpp` |
| SPICE协议栈 | `libtgs/Source/spice/client/` |
| 音频库 | `libaudio/audio/` |
| 剪切板库 | `librvlclip/rvlclip/` |
| 公共库 | `Common/` |

---

## 技术栈

- **编程语言**: Objective-C, Objective-C++, C++, C
- **UI框架**: Cocoa (AppKit), Qt
- **图形渲染**: OpenGL, Metal
- **网络通信**: SSL/TLS, HTTP/HTTPS
- **协议**: NGS, SPICE, DVC
- **编解码**: H264, MIX264/PLZ, MJPEG, GLZ

