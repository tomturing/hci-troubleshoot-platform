# android4瘦终端 日志知识库

> 本文档由平台架构文档 `references/client-platform-android4.md` 的"日志文件"章节抽取并补充而成；
> §3.13-§3.15 业务链路日志关键字依据 `references/client-android4-业务流程.md`（VDI5.9.6R1，源码核对）整合。
> 用途：指导 LLM 在排障时按本端类型分析问题相关日志。

## 1. 日志目录结构

> 本节由「1.1 布局树（顶层分区）+ 1.2 目录规则表（行自包含，含完整相对路径）」组成。

### 1.1 布局

终端日志包根目录树（终端抓日志工具导出的目录结构）：

```
./
├── dumpsys/              # dumpsys 各服务输出
├── history_logs/         # 历史备份包（按时间戳命名）
├── kernel/               # 内核日志
├── other/                # 显示器/定时开关机等配置文件
├── recovery/             # 升级/安装日志
├── network-log           # 网络相关日志目录（原树未展开其内容）
├── debuggerd-ec-*.txt    # EasyConnect 进程线程堆栈（提取日志时生成）
├── logcat-EasyConnect.txt # EasyConnect 日志文件
├── logcat-TCAgent.txt    # TCAgent 日志文件
├── logcat.txt            # Android 系统日志文件
├── prop.txt              # 系统属性
└── sysinfo.txt           # 系统信息
```

### 1.2 目录规则表

| 目录（完整相对路径） | 日志文件 | 用途 | 归档/时效 | 读取方式 | 注意 |
|---|---|---|---|---|---|
| `dumpsys/` | `dumpsys_activity.txt`、`dumpsys_cpuinfo.txt`、`dumpsys_media.camera.txt`、`dumpsys_media.player.txt`、`dumpsys_meminfo.txt`、`dumpsys_SurfaceFlinger.txt` | dumpsys 各服务输出 | — | 文本 | `dumpsys_SurfaceFlinger.txt` 经常用来排查黑屏问题，检查 rdpview 的显示区域和是否在最上层 |
| `history_logs/` | `2025-12-20_10.58.17.tar.gz`（以备份时间命名，可能有多个） | 终端日志历史备份包 | 按时间戳命名，可能有多个 | 需解压 | - |
| `kernel/` | `dmesg.txt`、`last_kmsg.txt` | `dmesg.txt` 为通过 dmesg dump 的内核日志；`last_kmsg.txt` 为上次开机的内核日志 | — | 文本 | — |
| `other/` | `rk29_display.cfg`、`rtc_plan.xml`、`vga1_edid.bin` | `rk29_display.cfg` 为显示器相关配置；`rtc_plan.xml` 为定时开关机计划配置；`vga1_edid.bin` 为显示器 EDID 数据 | — | 文本（`vga1_edid.bin` 为二进制） | — |
| `recovery/` | `last_install`、`last_log`、`log` | `last_install` 为安装日志；`last_log` 为上次的更新升级日志；`log` 为更新升级日志 | — | 文本 | — |
| `network-log/` | — | 网络相关日志目录 | — | — | 原树未展开其内容 |
| `./`（根目录） | `debuggerd-ec-1.txt`、`debuggerd-ec-2.txt` | EasyConnect 进程的线程堆栈 1/2，提取日志时生成 | — | 文本 | 不一定是问题现场信息，仅供参考 |
| `./`（根目录） | `logcat-EasyConnect.txt` | EasyConnect 的日志文件 | — | 文本 | — |
| `./`（根目录） | `logcat-TCAgent.txt` | TCAgent 的日志文件 | — | 文本 | — |
| `./`（根目录） | `logcat.txt` | Android 系统的日志文件 | — | 文本 | — |
| `./`（根目录） | `prop.txt` | 系统属性 | — | 文本 | — |
| `./`（根目录） | `sysinfo.txt` | 系统信息 | — | 文本 | — |

> 注：`history_logs/` 下可能存在多个按时间戳命名的 `.tar.gz` 备份。

## 2. 日志文件清单

| 日志文件 | 所属模块 | 格式 | 说明 |
|---|---|---|---|
| logcat-EasyConnect.txt | EasyConnect（客户端主进程 / sbc会话 / 虚拟桌面会话） | "时间 [ pid/ tid ] 级别 TAG: 日志内容" | EasyConnect 客户端主日志，记录 SPICE/TGS 协议、显示通道、输入通道、USB 重定向、多媒体重定向、SRAP 远程应用、sbc 远程应用会话、虚拟桌面会话等 |
| logcat-TCAgent.txt | TCAgent（终端 agent 主控） | "时间 [ pid/ tid ] 级别 TAG: 日志内容" | TCAgent 终端 agent 日志，记录主控（TCAgent）、协议处理（TCProtocol）、Native 日志库（TC_LOG）、IP 冲突检测（TC_IP）、Shell 命令执行（TC_CMD）、Hash 计算（TC_HASH）等 |
| logcat.txt | Android 系统 | "时间 [ pid/ tid ] 级别 TAG: 日志内容" | Android 系统日志，记录系统服务、Activity、SurfaceFlinger、媒体服务等系统层信息 |
| dmesg.txt | 内核 | 内核 ring buffer 文本 | 通过 dmesg dump 的内核日志，记录内核驱动、硬件、USB、网络等内核层信息 |
| last_kmsg.txt | 内核 | 内核 ring buffer 文本 | 上次开机的内核日志，用于排查上次启动的内核异常 |
| recovery/last_log | recovery（升级） | 文本日志 | 上次的更新升级日志 |
| recovery/log | recovery（升级） | 文本日志 | 当前的更新升级日志 |
| recovery/last_install | recovery（升级） | 文本日志 | 安装日志 |
| debuggerd-ec-1.txt | EasyConnect（崩溃堆栈） | 线程堆栈文本 | EasyConnect 进程的线程堆栈1，提取日志时由 debuggerd 生成 |
| debuggerd-ec-2.txt | EasyConnect（崩溃堆栈） | 线程堆栈文本 | EasyConnect 进程的线程堆栈2，提取日志时由 debuggerd 生成 |
| dumpsys/dumpsys_activity.txt | Android 系统（dumpsys） | dumpsys 文本 | dumpsys activity 服务的输出 |
| dumpsys/dumpsys_cpuinfo.txt | Android 系统（dumpsys） | dumpsys 文本 | dumpsys cpuinfo 服务的输出 |
| dumpsys/dumpsys_media.camera.txt | Android 系统（dumpsys） | dumpsys 文本 | dumpsys media.camera 服务的输出 |
| dumpsys/dumpsys_media.player.txt | Android 系统（dumpsys） | dumpsys 文本 | dumpsys media.player 服务的输出 |
| dumpsys/dumpsys_meminfo.txt | Android 系统（dumpsys） | dumpsys 文本 | dumpsys meminfo 服务的输出 |
| dumpsys/dumpsys_SurfaceFlinger.txt | Android 系统（dumpsys） | dumpsys 文本 | dumpsys SurfaceFlinger 服务的输出，常用于排查黑屏问题，检查 rdpview 的显示区域和是否在最上层 |
| prop.txt | Android 系统 | 属性列表文本 | 系统属性 |
| sysinfo.txt | Android 系统 | 系统信息文本 | 系统信息 |
| other/rk29_display.cfg | 显示（配置） | 配置文件 | 显示器相关的配置 |
| other/rtc_plan.xml | 定时开关机 | XML 配置 | 定时开关机计划配置 |
| other/vga1_edid.bin | 显示（EDID） | 二进制 | 显示器的 EDID 数据 |
| history_logs/*.tar.gz | 全模块（备份） | tar.gz 归档 | 以备份时间命名的备份文件，打包的终端日志历史归档，可能有多个 |

> 日志格式说明（logcat.txt / logcat-TCAgent.txt / logcat-EasyConnect.txt）：
> - 格式：`"时间 [ pid/ tid ] 级别 TAG: 日志内容"`，例如 `04-28 18:24:01.330 [ 1188/ 1539] [ INFO] TCAgentSocket: socket begin to connect host:10.70.47.22, port:443 {c:-1}`。
> - `04-28 18:24:01.330` 是日志时间（当年日期），`1188` 是进程号，`1539` 是线程号，`INFO` 是日志级别，`TCAgentSocket` 是日志 TAG，其后为日志内容。
>
> TCAgent 日志 TAG：TCAgent（主控，INFO/DEBUG）、TCProtocol（协议处理，INFO）、TC_LOG（Native 日志库，DEBUG）、TC_IP（IP 冲突检测，INFO）、TC_CMD（Shell 命令执行，DEBUG）、TC_HASH（Hash 计算，DEBUG）。
> 日志级别定义：ERROR(0) / WARN(1) / INFO(2) / DEBUG(3)。
>
> EasyConnect 日志 TAG：TGS / SPICE（SPICE/TGS 核心，libatgs）、TGS_DISPLAY（显示通道，channel-display）、TGS_INPUT（输入通道，channel-inputs）、TGS_CURSOR（光标通道，channel-cursor）、TGS_MAIN（主通道，channel-main）、TGS_DVC（DVC 通道，libtgsdvc）、TGS_USBTRAY（USB 托盘，libtgsusbtray）、TGS_REDU（Redu 模块，libredu）、TGS_ZRSOFT（Zrsoft 模块，libredu）、BASE（EasyConnect 基础库，libaecbase）、MMR（多媒体重定向，libtvcmmr）、MMFR（Flash 重定向，libtvcmmfr）、NGS（NGS/SRAP 协议，libngs）、TGS_CONN（连接管理，spice-session）、TGS_RENDER（渲染，aspice_render）、TGS_RDPDR（驱动重定向，libtvcdr）、TGS_USBKEY（USB Key，libusbkey）。

## 3. 关键日志列表

按问题类别组织（依据源文档 `### 关键日志文件` 表与 `### TCAgent 日志` / `### EasyConnect 日志` TAG 表、功能模块概览）：

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------| 
| VDI客户端启动 | VDI客户端启动 | `ConnectActivity: 开始启动EasyConnect应用` | logcat-EasyConnect.txt | VDI客户端启动 |
| VDI客户端启动 | 绑定TCAgent服务 | `TCAgentProxy: success to bind TCAgent service` | logcat-EasyConnect.txt | 成功绑定TCAgent服务，通过aidl连接 |
| VDI客户端启动 | 连接TCAgent服务 | `TCAgentProxy: on tcagent service connected` | logcat-EasyConnect.txt | 和TCAgent服务建立好连接 |
| VDI客户端 | 连接选路 | `ConnectActivity: selectURL:https://10.70.29.203:443, userEnterURL:10.70.29.203` | logcat-EasyConnect.txt | 选路成功，系统设置的vdc地址为10.70.29.203，选路后为https://10.70.29.203:443 |
| VDI客户端 | 登录认证 | `Authentication: preAuthenticate url: https://10.70.29.203:443/por/login_auth.csp` | logcat-EasyConnect.txt | 向vdc（https://10.70.29.203:443）发起预认证请求，获取认证方式 |
| VDI客户端 | 登录认证 | `AuthActivity: 进入认证界面并准备用户登录流程` | logcat-EasyConnect.txt | 进入认证的登录页面 |
| VDI客户端 | 登录认证 | `AuthActivity: doPreAuthSuccess` | logcat-EasyConnect.txt | 预认证成功 |
| VDI客户端 | 登录认证 | `Authentication: xml:` | logcat-EasyConnect.txt | 认证结果，xml里面的Result字段为1，表示认证成功 |
| VDI客户端 | 请求配置和资源 | `RcNavActivity: 进入资源管理界面并准备获取资源和配置信息` | logcat-EasyConnect.txt | 认证登录成功后，开始加载资源管理界面（RcNavActivity） |
| VDI客户端 | 请求配置和资源 | `RcGrpFragment: 正在获取用户配置信息并初始化` | logcat-EasyConnect.txt | 认证登录成功后，向vdc请求用户配置信息 |
| VDI客户端 | 请求配置和资源 | `RcGrpFragment: 正在获取用户资源信息并初始化` | logcat-EasyConnect.txt | 认证登录成功后，向vdc请求用户的资源列表信息 |
| VDI客户端 | 请求配置和资源 | `RcGrpFragment: 成功初始化用户资源和配置等信息` | logcat-EasyConnect.txt | 成功获取到用户的资源列表和配置等信息 |
| VDI客户端 | 资源访问 | `RcListFragment: ec goDefaultPage..` | logcat-EasyConnect.txt | 打开默认的资源，如果用户的资源列表只有一个资源时或者vdc策略组配置了默认跳转资源时，自动跳转到该资源 |
| VDI客户端 | 资源访问 | `SvpnActivity: only one rc,so visit` | logcat-EasyConnect.txt | 用户的资源列表只有一个资源，自动打开该资源 |
| VDI客户端 | 资源访问 | `begin visit resource of VIRTUALDESK, rcId 9` | logcat-EasyConnect.txt | 访问虚拟桌面资源，该资源的id为9 |
| VDI客户端 | 请求资源策略 | `开始获取虚拟桌面的详细配置` | logcat-EasyConnect.txt | 准备向vdc查询资源策略 |
| VDI客户端 | 请求资源策略 | `成功的从VDC服务端接收到详细的配置信息` | logcat-EasyConnect.txt | 获取到vdc返回查询资源策略响应 |
| VDI客户端 | 请求资源策略 | `onQueryConfFinished, state:VDI_QUERY_STATE_OK, error:VDI_ERROR_SUCCESS` | logcat-EasyConnect.txt | VDI_QUERY_STATE_OK表示虚拟机的状态正常，VDI_ERROR_SUCCESS表示查询成功，无错误 |
| VDI客户端 | 请求资源策略 | `成功获取到详细的配置信息且虚拟机状态正常` | logcat-EasyConnect.txt | 成功获取到详细的配置信息且虚拟机状态正常 |
| 资源会话 | 策略解析 | `sgaxGraphic:0` | logcat-EasyConnect.txt | 0表示当前不是3D虚拟机 |
| 资源会话 | 策略解析 | `mix264Enable:true,mix264FrameRate:30,mix264ProxyEnable:false,mix264Quality:80,usbCompreEnable:false,pbCompreEnable:true,pbAlgor:celt051,pbQua:2,rdCompreEnable:true,rdAlgor:celt051,rdQua:2 ,fqpc: false,enableVideoOpt:false` | logcat-EasyConnect.txt | HEDC显示配置，mix264Enable为true表示开启了HEDC协议 |
| 资源会话 | 策略解析 | `smart encoder info, enable optim:0, codec id:2, codec type:1, codec bitrate:2560` | logcat-EasyConnect.txt | 智能编码卡配置 |
| 资源会话 | 会话初始化 | `begin tgs session init` | logcat-EasyConnect.txt | 虚拟桌面会话初始化 |
| 资源会话 | 会话连接 | `RdpSession: 虚拟桌面或者应用开始进入连接流程` | logcat-EasyConnect.txt | 虚拟桌面或者应用开始进入连接流程 |
| 资源会话 | 会话连接 | `TgsConn : Tgs begin to connect` | logcat-EasyConnect.txt | 虚拟桌面开始进入连接流程 |
| 资源会话 | 会话连接 | `TGS_CONN: tgs connect start` | logcat-EasyConnect.txt |   虚拟桌面开始进入连接流程 |
| 资源会话 | 通道连接 | `main-1:0 channel connect successs, proto:SRAP_LINK_PROTO_TCP mode:SRAP_LINK_MODE_DIRECT source port:58026 fd:62 transport:0x5cb43108 timeout:3000ms` | logcat-EasyConnect.txt | main（主）通道连接成功，SRAP_LINK_PROTO_TCP表示使用tcp协议，SRAP_LINK_MODE_DIRECT表示使用直连 |
| 资源会话 | 通道连接 | `playback-5:0 channel connect successs, proto:SRAP_LINK_PROTO_TCP mode:SRAP_LINK_MODE_DIRECT source port:58027 fd:77 transport:0x5d3e20e0 timeout:3000ms ` | logcat-EasyConnect.txt | 音频放音通道连接成功，SRAP_LINK_PROTO_TCP表示使用tcp协议，SRAP_LINK_MODE_DIRECT表示使用直连 |
| 资源会话 | 通道连接 | `record-6:0 channel connect successs, proto:SRAP_LINK_PROTO_TCP mode:SRAP_LINK_MODE_DIRECT source port:58028 fd:82 transport:0x5d24a300 timeout:3000ms ` | logcat-EasyConnect.txt | 录音通道连接成功，SRAP_LINK_PROTO_TCP表示使用tcp协议，SRAP_LINK_MODE_DIRECT表示使用直连 |
| 资源会话 | 通道连接 | `display-2:0 channel connect successs, proto:SRAP_LINK_PROTO_TCP mode:SRAP_LINK_MODE_DIRECT source port:58029 fd:87 transport:0x5d3f9a50 timeout:3000ms ` | logcat-EasyConnect.txt | 显示通道连接成功，SRAP_LINK_PROTO_TCP表示使用tcp协议，SRAP_LINK_MODE_DIRECT表示使用直连 |
| 资源会话 | 通道连接 | `cursor-4:0 channel connect successs, proto:SRAP_LINK_PROTO_TCP mode:SRAP_LINK_MODE_DIRECT source port:58030 fd:92 transport:0x5d1e4520 timeout:3000ms ` | logcat-EasyConnect.txt | 光标通道连接成功，SRAP_LINK_PROTO_TCP表示使用tcp协议，SRAP_LINK_MODE_DIRECT表示使用直连 |
| 资源会话 | 通道连接 | `inputs-3:0 channel connect successs, proto:SRAP_LINK_PROTO_TCP mode:SRAP_LINK_MODE_DIRECT source port:58031 fd:98 transport:0x5d3f9b70 timeout:3000ms ` | logcat-EasyConnect.txt | input（键鼠输入）通道连接成功，SRAP_LINK_PROTO_TCP表示使用tcp协议，SRAP_LINK_MODE_DIRECT表示使用直连 |
| 资源会话 | 分辨率同步 | `monitor config: #(1/1) 1920x1080+0+0 @ 32 bpp` | logcat-EasyConnect.txt | 向虚拟机同步终端的分辨率（1920x1080） |
| 资源会话 | 会话初始化 | `Tgs start main loop` | logcat-EasyConnect.txt | 启动会话的main looper（会话的主线程，不是进程的主线程） |
| 资源会话 | HEDC初始化 | `[mix264]:context success init` | logcat-EasyConnect.txt | HEDC协议实例初始化成功 |
| 资源会话 | 会话连接 | `RdpSession: Session connect success now` | logcat-EasyConnect.txt | 会话连接完成，所有通道都连接完成 |
| 资源会话 | 会话初始化 | `RdpSession: RdpSession: SGAX Graphic = 0` | logcat-EasyConnect.txt | 不是3D虚拟机，不启用SGAX协议 |
| 资源会话 | 会话初始化 | `会话连接成功正在进入显示界面` | logcat-EasyConnect.txt | 开始显示会话窗口 |
| 资源会话 | 显示会话窗口 | `RdpViewActivity: 进入会话界面即显示虚拟桌面或者应用内容` | logcat-EasyConnect.txt | 开始显示会话窗口 |
| 资源会话 | 关闭会话 | `用户通过导航栏主动关闭会话桌面` | logcat-EasyConnect.txt | 用户通过导航栏主动关闭会话桌面 |
| 资源会话 | 关闭会话 | `TgsConn : Tgs begin to close instance` | logcat-EasyConnect.txt | 开始关闭会话实例，需要先通知通道断开并退出工作线程 |
| 资源会话 | 关闭会话 | `TGS_CONN: begin to disconnect now` | logcat-EasyConnect.txt | 会话开始断开通道 |
| 资源会话 | 会话通道退出 | `channel join begin, name:main-1:0` | logcat-EasyConnect.txt | 开始等待main通道工作线程退出 |
| 资源会话 | 会话通道退出 | `channel join end, name:main-1:0` | logcat-EasyConnect.txt | main通道线程退出完成 |
| 资源会话 | 会话通道退出 | `channel join begin, name:inputs-3:0` | logcat-EasyConnect.txt | 开始等待input通道工作线程退出 |
| 资源会话 | 会话通道退出 | `channel join end, name:inputs-3:0` | logcat-EasyConnect.txt | input通道线程退出完成 |
| 资源会话 | 会话通道退出 | `channel join begin, name:cursor-4:0` | logcat-EasyConnect.txt | 开始等待光标通道工作线程退出 |
| 资源会话 | 会话通道退出 | `channel join end, name:cursor-4:0` | logcat-EasyConnect.txt | 光标通道线程退出完成 |
| 资源会话 | 会话通道退出 | `channel join begin, name:display-2:0` | logcat-EasyConnect.txt | 开始等待显示通道工作线程退出 |
| 资源会话 | 会话通道退出 | `channel join end, name:display-2:0 ` | logcat-EasyConnect.txt | 显示通道线程退出完成 |
| 资源会话 | 会话通道退出 | `channel join begin, name:playback-5:0` | logcat-EasyConnect.txt | 开始等待放音通道工作线程退出 |
| 资源会话 | 会话通道退出 | `channel join end, name:playback-5:0` | logcat-EasyConnect.txt | 放音通道线程退出完成 |
| 资源会话 | 会话通道退出 | `channel join begin, name:record-6:0` | logcat-EasyConnect.txt | 开始等待录音通道工作线程退出 |
| 资源会话 | 会话通道退出 | `channel join end, name:record-6:0` | logcat-EasyConnect.txt | 录音通道线程退出完成 |
| 资源会话 | 会话通道退出 | `channel join begin, name:usbredir-9:0` | logcat-EasyConnect.txt | 开始等待usb映射通道工作线程退出 |
| 资源会话 | 会话通道退出 | `channel join end, name:usbredir-9:0` | logcat-EasyConnect.txt | usb映射通道线程退出完成 |
| 资源会话 | 关闭会话 | `TgsConn : Tgs success to destroy instance` | logcat-EasyConnect.txt | 虚拟桌面会话实例释放完成 |
| 资源会话 | 关闭会话窗口 | `RdpViewActivity: 退出会话界面返回到资源管理界面` | logcat-EasyConnect.txt | 会话窗口关闭后，退出到资源界面 |
| 资源会话 | 会话重连 | `RdpSession: reconnect deal options, current proto:SRAP_LINK_PROTO_TCP mode:SRAP_LINK_MODE_DIRECT timeout:600000` | logcat-EasyConnect.txt | 准备重连，需要先断开并释放旧的会话实例 |
| 资源会话 | 会话重连 | `TgsConn : 虚拟桌面开始重连，超时时间：1000 ms mFirstReconn:true agent:true` | logcat-EasyConnect.txt | 开始重连 |
| 资源会话 | 会话重连 | `TgsConn : 进入重连并开始获取虚拟桌面详细配置` | logcat-EasyConnect.txt | 重连时向vdc重新获取资源策略 |
| 资源会话 | 会话重连 | `TgsConn : 获取配置成功，开始重新接入虚拟桌面` | logcat-EasyConnect.txt | 重新获取资源策略成功 |
| VDI客户端 | 用户注销 | `SvpnActivity: 用户主动注销退出资源管理界面` | logcat-EasyConnect.txt | 用户主动注销 |
| VDI客户端 | 用户注销 | `SvpnActivity: send logout` | logcat-EasyConnect.txt | 发送注销请求 |
| 终端Agent | 初始化 | `McuSetting: rtc: the board support mcu` | logcat-TCAgent.txt |当前瘦终端支持mcu，只有支持mcu才能支持定时快关机 |
| 终端Agent | 初始化 | `LaunchProxy: Init LaunchProxy, get launcher action guide` | logcat-TCAgent.txt |TCAgent的LaunchProxy初始化 |
| 终端Agent | 初始化 | `LaunchProxy: is allow home:false, is auto start ec:true` | logcat-TCAgent.txt |不允许显示终端系统桌面，自动拉起VDI客户端（EasyConnect，缩写：EC） |
| 终端Agent | 初始化 | `LaunchProxy: start EasyConnect Activity by Launch activity` | logcat-TCAgent.txt |拉起VDI客户端（EasyConnect） |
| 终端Agent | ip冲突检查 | `status : conflict_none` | logcat-TCAgent.txt |ip冲突检查结果，conflict_none无冲突 |
| 终端Agent | 网络状态更新 | `TCAgentService: on network type change, current (type:ETHERNET, status:disconnect)` | logcat-TCAgent.txt |网络状态发生变化，当前为断开状态 |
| 终端Agent | 网络探测 | `TCAgentNetDetect: detect net state is ok` | logcat-TCAgent.txt |探测到网络状态是正常的 |
| 终端Agent | 启动重连vdc | `TCAgentService: start Reconnect task` | logcat-TCAgent.txt |启动重连vdc的任务 |
| 终端Agent | TCAgent服务初始化 | `TCAgentService: enable ipv4:true` | logcat-TCAgent.txt |支持ipv4 |
| 终端Agent | TCAgent服务初始化 | `TCAgentService: enable ipv6:false` | logcat-TCAgent.txt |不支持ipv6 |
| 终端Agent | 网络连接 | `TCAgentSocket: begin to connect to vdi server, address:10.70.29.203` | logcat-TCAgent.txt |开始连接vdc（10.70.29.203） |
| 终端Agent | 网络连接 | `TCAgentSocket: socket connect to host:10.70.29.203, port:443 success` | logcat-TCAgent.txt |连接vdc（10.70.29.203:443）成功 |
| 终端Agent | 网络连接 | `TCProtocol: 开始跟VDC服务端握手并建立通信通道 ` | logcat-TCAgent.txt | 开始和vdc建立tcmgr长连接 |
| 终端Agent | 网络连接 | `TCProtocol: 成功的与VDC服务端握手并建立通信通道` | logcat-TCAgent.txt | 连接成功 |
| 终端Agent | 网络连接 | `RecvThread: 开始进入协议通信主循环，并与VDC服务端进行通信 ` | logcat-TCAgent.txt | 连接成功 |
| 终端Agent | vdc响应消息处理 | `TCAgentSystem: recv Logon message:version:256 cmd:1 msgid:1 size:41 status:0rights:34842 rightsMask:61311 isStartHome:false InstallApk:true AutoUpdate:false Switchwallpaper:true AutoStart:true LockPwd:false LockPwdLogin:false EnableAdjustTiming:false reserve:0 enable custom ui:false custom cfg:false WallpaperTime:0 WallpaperMd5:null-44 29 -116 -39 -113 0 -78 4 -23 -128 9 -104 -20 -8 66 126  Rom version:0.0.0.0 Rom pakage count:0 has network config:false plugin enable:false plugin available:true` | logcat-TCAgent.txt | logon消息处理 |
| 终端Agent | vdc响应消息处理 | `TCAgentSystem: vdi config:rights:34842 rightsMask:61311 isStartHome:false InstallApk:true AutoUpdate:false Switchwallpaper:true AutoStart:true LockPwd:false LockPwdLogin:false EnableAdjustTiming:false reserve:0 enable custom ui:false custom cfg:false WallpaperTime:0 WallpaperMd5:null-44 29 -116 -39 -113 0 -78 4 -23 -128 9 -104 -20 -8 66 126` | logcat-TCAgent.txt | conf消息处理 |
| 终端Agent | 版本检查 | `TcUtils : vdiRomVersion: 0.0.0.0, lowestSupportVer: 4.9.0.46093` | logcat-TCAgent.txt | 终端支持的最低版本是：VDI4.9.0 |
| 终端Agent | 版本检查 | `TcUtils : vdi rom version is smaller than the lowes support version (4.9.0.46093), not allow upgrade vdi rom !` | logcat-TCAgent.txt |vdc上的rom版本（0.0.0.0）小于终端支持的最小版本（4.9.0.46093），故不支持更新 |
| 终端Agent | 版本检查 | `TCAgentSystem: Current device does not support ROM version 0.0.0.0` | logcat-TCAgent.txt |终端不支持0.0.0.0版本 |
| 终端Agent | 主题更新 | `TCAgentSystem: setWallpaper success:/data/sangfor-wallpaper.jpg` | logcat-TCAgent.txt |成功设置/data/sangfor-wallpaper.jpg为壁纸 |
| 终端Agent | VDI客户端注销 | `TCAgentSystem: stop TimeQuery!` | logcat-TCAgent.txt |用户注销，停止timequery |
| 终端Agent | VDI客户端注销 | `TCAgentSystem: TimeQuery timer stop` | logcat-TCAgent.txt |用户注销，停止timequery的定时器 |
| 终端Agent | VDI客户端登录成功 | `TCAgentService: aidl startTimeQuery session` | logcat-TCAgent.txt |vdi客户端登录成功，启动TimeQuery |
| 升级更新 | 升级更新 | `Finding update package... ` | last_log | 检索更新rom文件 |
| 升级更新 | 升级更新 | `Opening update package... ` | last_log | 打开更新rom文件 |
| 升级更新 | 升级更新 | `Verifying update package... ` | last_log | 校验更新rom文件 |
| 升级更新 | 升级更新 | `Installing update... ` | last_log | 安装rom文件 |
| 升级更新 | 升级更新 | `really_install_package return INSTALL_SUCCESS ` | last_log | 升级更新成功 |


### 3.1 客户端主日志（EasyConnect）

- 日志文件：`logcat-EasyConnect.txt`
- 关键 TAG：`TGS`、`SPICE`、`TGS_CONN`、`BASE`、`NGS`
- 关键字：`logon`、`connect`、`session`、`spice`、`ngs`、`srap`、`auth`、`login`
- 用途：排查客户端启动、SPICE/TGS 核心会话连接、NGS/SRAP 协议、EasyConnect 基础库异常等客户端主流程问题

### 3.2 终端 agent 日志（TCAgent）

- 日志文件：`logcat-TCAgent.txt`
- 关键 TAG：`TCAgent`、`TCProtocol`、`TC_LOG`、`TC_IP`、`TC_CMD`、`TC_HASH`
- 关键字：`socket`、`connect`、`protocol`、`ip conflict`、`shell`、`hash`
- 用途：排查终端 agent 主控逻辑、协议处理、IP 冲突检测、Shell 命令执行、Hash 计算等终端侧 agent 问题

### 3.3 sbc 会话日志

- 日志文件：`logcat-EasyConnect.txt`（与客户端主日志同文件，通过 TAG 区分）
- 关键 TAG：`TGS_CONN`、`TGS_MAIN`、`NGS`
- 关键字：`sbc`、`rapp`、`remote app`、`session`
- 用途：排查 sbc 远程应用会话连接、会话生命周期、远程应用发布

### 3.4 虚拟桌面会话日志

- 日志文件：`logcat-EasyConnect.txt`（与客户端主日志同文件，通过 TAG 区分）
- 关键 TAG：`TGS_DISPLAY`、`TGS_INPUT`、`TGS_CURSOR`、`TGS_RENDER`、`TGS_CONN`
- 关键字：`display`、`render`、`monitor`、`cursor`、`inputs`、`mjpeg`、`glz`、`h264`、`zlib`、`rga`、`fullscreen`
- 用途：排查虚拟桌面显示通道（MJPEG/GLZ/H.264/ZLIB 编码、RGA 渲染加速）、分辨率自适应、多显示器、全屏模式、光标同步、输入事件（键盘/鼠标/触摸屏）

### 3.5 内核日志

- 日志文件：`kernel/dmesg.txt`、`kernel/last_kmsg.txt`
- 关键字：`usb`、`net`、`driver`、`panic`、`oops`、`error`、`warn`、`rockchip`、`rga`、`vpu`
- 用途：排查内核驱动、USB 设备识别、网络、硬件加速（RGA/VPU）、内核崩溃（panic/oops）；`last_kmsg.txt` 用于排查上次启动的内核异常

### 3.6 系统日志

- 日志文件：`logcat.txt`、`dumpsys/dumpsys_activity.txt`、`dumpsys/dumpsys_SurfaceFlinger.txt`、`dumpsys/dumpsys_meminfo.txt`、`dumpsys/dumpsys_cpuinfo.txt`、`dumpsys/dumpsys_media.camera.txt`、`dumpsys/dumpsys_media.player.txt`、`prop.txt`、`sysinfo.txt`
- 关键字：`ActivityManager`、`SurfaceFlinger`、`meminfo`、`cpuinfo`、`rdpview`、`black screen`、`ANR`、`camera`、`player`
- 用途：排查 Android 系统层问题；`dumpsys_SurfaceFlinger.txt` 常用于排查黑屏问题（检查 rdpview 的显示区域和是否在最上层）；`dumpsys_meminfo/cpuinfo` 用于内存/CPU 占用排查；`dumpsys_media.*` 用于多媒体播放/摄像头问题

### 3.7 升级日志

- 日志文件：`recovery/last_log`、`recovery/log`、`recovery/last_install`
- 关键字：`install`、`upgrade`、`update`、`version`、`recovery`、`ota`
- 用途：排查终端 OTA 升级、recovery 安装过程；`last_log` 为上次升级日志，`log` 为当前升级日志，`last_install` 为安装日志

### 3.8 USB 重定向问题

- 日志文件：`logcat-EasyConnect.txt`（TAG: `TGS_USBTRAY`、`TGS_RDPDR`、`TGS_USBKEY`）+ `kernel/dmesg.txt`
- 关键字：`usbredir`、`usbip`、`usbtray`、`rdpdr`、`usbkey`、`smartcard`、`printer`、`storage`
- 用途：排查 USB 设备重定向（USBIP 协议）、智能卡读卡器、打印机、USB 存储、自定义设备；内核日志用于确认 USB 设备在终端侧的识别

### 3.9 多媒体重定向问题（MMR / 音频）

- 日志文件：`logcat-EasyConnect.txt`（TAG: `MMR`、`MMFR`）+ `dumpsys/dumpsys_media.player.txt`、`dumpsys/dumpsys_media.camera.txt`
- 关键字：`mmr`、`mmfr`、`ffmpeg`、`vpu`、`playback`、`record`、`celt`、`opensles`、`alsa`、`audio`
- 用途：排查视频/音频本地播放（MMR）、Flash 重定向（MMFR）、音频播放/录制（CELT 0.5.1 编码、OpenSLES/ALSA 后端）

### 3.10 进程崩溃问题

- 日志文件：`debuggerd-ec-1.txt`、`debuggerd-ec-2.txt` + `logcat-EasyConnect.txt`、`logcat-TCAgent.txt`
- 关键字：`crash`、`signal`、`backtrace`、`SIGSEGV`、`SIGABRT`、`tombstone`
- 用途：排查 EasyConnect 进程崩溃；`debuggerd-ec-*.txt` 为提取日志时 debuggerd 捕获的线程堆栈（注意：不一定是问题现场信息，仅供参考）

### 3.11 显示器分辨率

- 日志文件：`other/rk29_display.cfg`、`other/vga1_edid.bin`
- 关键字：`display`、`edid`
- 用途：排查显示器配置（rk29_display.cfg）、显示器 EDID 数据（vga1_edid.bin）

### 3.12 定时开关机配置
- 日志文件：`other/rtc_plan.xml`
- 关键字：`rtc`、`mcu`
- 定时开关机计划（rtc_plan.xml）
- rtc_plan.xml解析说明
如果vdc控制台未开启rtc定时开关机计划，其rtc_plan.xml文件的rtcplan数据为空，其的内容如下：
```
<?xml version="1.0"  encoding="UTF-8"?> <rtcplan></rtcplan>
```
如果vdc控制台开启rtc定时开关机计划，其rtc_plan.xml文件的rtcplan数据不为空。例如：
```
<?xml version="1.0" encoding="utf-8"?>
<rtcplan>
  <plan>
    <flag>2</flag>
    <enable>1</enable>
  </plan>
  <plan>
    <flag>1</flag>
    <date>62</date>
    <time>480</time>
  </plan>
  <plan>
    <flag>0</flag>
    <date>62</date>
    <time>1080</time>
  </plan>
</rtcplan>
```
flag：代表定时开机、定时关机、上电自启类型。0为定时关机，1为定时开机，2为上电自启
enable：为使能类型 1为打开，0为关闭
date：设置定时开关机的日期，比如周一到周五，是以二进制1或0的形式来表示当天是否启用定时开关机，形式如下所示：
| 周日 | 周一 | 周二 | 周三 | 周四 | 周五 | 周六 |
| --- | --- | --- | --- | --- | --- | --- |
| 0| 1 | 1 | 1 | 1 | 1 | 0 |
因此，以上xml文件中，date的值为:62
time：设置定时开关机的具体时间点，以24小时制，单位为分钟。关机计划的time为1080，即18点关机；开机计划的time为480，即凌晨6点开机


## 3.13 业务链路日志关键字清单（按问题类别索引）

> 依据《client-android4-业务流程.md》附录 B.2（源码核对）与 §1-§16 关键节点日志整合。**日志 TAG 命名**：EasyConnect Java 侧统一日志类 `com.sangfor.vpn.client.service.utils.logger.Log`（TAG 一般为类名）；JNI C/C++ 侧用 `LOG_USR/INFO/WARN/ERR/DBG`（ngs）、`NVCLOG_*`（libnvc/libspice_nvc 通道）、`SLOGI/SLOGE/SLOGW/SLOGD`（spice gtk）、`LOGI/LOGE/LOGW/LOGD`（redu_agent）、`REDU_INFO/ERROR/WARN/DEBUG`（redu）、`audin_log`、`rkavc_info/error`。**通道模块 TAG**（libatgs）：`TGS_MAIN`（channel-main）、`TGS_DISPLAY`（channel-display）、`TGS_INPUT`（channel-inputs）、`TGS_CURSOR`（channel-cursor）、`TGS_DVC`、`TGS_USBTRAY`、`TGS_REDU`、`TGS_RDPDR`、`TGS_RENDER`。

| 业务链路 | 日志 TAG / 模块 | 成功日志关键字 | 失败日志关键字 | csp 接口 / 说明 |
|---------|----------------|--------------|--------------|----------------|
| ROM 升级 | `SangforUpdater` | `packages verified ok, ready to install` | `findUpdateInfo failed`、`update download failed` | SangforUpdater JNI 升级 |
| 认证前流程 | `Authentication` | `preAuthenticate url:`、`xml: <xml>`（含 Result/Note 字段） | `Network exception.`、`Invalid result field.` | `/por/login_auth.csp`、`/por/logout.csp` |
| 密码认证 | `PasswordAuth` | 沿用父类 `Authentication` 的 `xml:` | `Network exception.` | `/por/login_psw.csp`、校验码 `/por/rand_code.csp` |
| 短信认证 | `SmsAuth` | `isNeedBindTel:`、`GetSmsResult: <xml>` | `Network exception.`、`Invalid result field.` | `/por/login_sms1.csp`、`/por/post_sms.csp`、`/por/get_sms.csp`、`/por/auth_bind_sms.csp` |
| 令牌认证 | `TokenAuth` | 无显式成功日志（父类 `xml:`） | `Network exception.` | `/por/login_token.csp` |
| 挑战 RADIUS | `ChallengeAuth` | 无显式成功日志 | `Network exception.` | `/por/login_radius.csp` |
| 证书认证 | `CertAuth` | `Set cookie, key=... value=...` | `JNI doCertAuth failed!`、`HTTPS request failed, respond code:`、`Cannot generate SSL context.` | `/por/login_cert.csp` |
| USBKEY 认证 | `UsbKeyAuth` | `native usb key auth finish.` | `native auth pin is locked.`、`connect usb key auth server failed.`、`native usb key auth timeout.`、`auth result is error:` | `/por/login_cert.csp` |
| 资源列表拉取 | `IGeneral.LOG_TAG_NETWORK` | `requestStringWithURL success`（隐式） | `http query failed, url:`、`requestStringWithURL failed.`、`vpn address is null.` | `/por/rclist.csp?type=cs`、`/por/udm_rclist.csp?type=cs` |
| 资源解析 | `ResourceManager` | `param udm vdcRcMap is ...` | `parseRcXml failed, data is null.`、`not found rc node.`、`parse udm Rc json failed` | - |
| 资源初始化 UI | `RcGrpFragment` | `rc_manager_success_to_init` | `parse rc resource failed.`、`request rc resource failed.`、`init vdc config and rcList fail` | - |
| 桌面策略解析 | `TsCommVDI40` | `parsing DeskPolicy...`、`DeskPolicy is after policy-separation of 5.4.0!` | `desk policy is invalid`、`parse_conf_from_vdc_failed` | VDC 经 `por/conf.csp` 下发 |
| ngs 连接 | `LOG_USR/LOG_INFO/LOG_ERR` | `NGS status convert [Success].`、`recv logon info(server cookie)` | `tcp select failed`、`ngs send one stream failed`、`unsupported ngs status` | ngs_thread.c / ngs_ctx.c |
| 会话通道建立 | `EC_MODULE_NAME_TGS_CONN` | `tgs dvc channels init success!`、`main channel: opened` | `main channel: failed to connect`、`main channel: auth failure (wrong password?)`、`tgs tsmf channel init failed.` | aspice_conn.c / atgs_dvc |
| mix264 解码 | `SLOGI/SLOGE` + `[mix264]:` | `[mix264]:context success init`、`[mix264]:init mix264 success.` | `[mix264]:init mix264 failed.`、`[mix264]:rk_avc_decoder_decode decode failed`、`mix264_decode_h264 decode failed`、`[mix264]:rk_avc_decoder_blit failed`、`mix264_jpeg_decode failed, ret:` | channel-display.c + rk_avc_codec.cpp |
| 音频录音（audin） | `NVCLOG_*`（audin）+ `EC_MODULE_NAME_AUDIN` | `format supported.`、`audin_format_set, type:` | `audin open new failed.`、`audin_listener new failed.`、`ngs dvc init failed.`、`send data failed, ret:` | audin.c / aec_audin.c |
| 音频播放（rdpsnd） | `NVCLOG_*`（rdpsnd） | `rdpsnd init success.`、`rdpsnd connect success.` | `init device failed.`、`register device again, error.`、`send data failed, ret` | rdpsnd.c |
| USB 映射 | `TgsUSBDeviceManager` | `device <usbip> is mapping`、`init libusbip, ret is`、`attach usb device, ret is` | `registerSession failed!`、`onUSBDeviceException, busId is`、`there is no record response to map request!` | 过滤日志：`Storage device is not enable to redir!` 等 |
| MMR 视频 | `LOG_USR/LOG_INFO/...`（tsmf） | `tsmf loop convert [Success].`、`notify stream(<id>) eos` | `tsmf init notify msg list failed.`、`failed to duplicate eos msg.`、`notify error to server...` | tsmf_player.c（spice+ngs 双实现） |
| REDU 组播 | `REDU_INFO/ERROR` | `redu multicast open ... success.`、`redu init success:` | `redu multicast add group failed.`、`redu multicast bind socket failed`、`redu session init failed.` | redu_multicast.c / redu_agent.c / redu_service.c |
| REDU 解码 | `REDU_INFO/ERROR` | `native redu_view_surface_created ... start success.` | `redu decoder init failed, data type`、`rtp invalid slice frame:`、`redu videoplayer start failed.` | redu_decoder.c |
| 强改密 | `IGeneral.LOG_TAG_NETWORK`+`Authentication` | - | `http query failed, url:/por/changepwd.csp...`、`requestStringWithURL failed.` | `/por/changepwd.csp?cknote=0&type=cs`（改密）、`cknote=1`（备注） |
| 密码过期 | `Authentication`（XML Note）+ `RcGrpFragment` | - | `rcnav_pswd_will_expired`（仅 UI 弹窗提示，无 Log） | 认证返回 XML 的 Note 字段 |

### 3.14 链路关键节点日志（连接/会话类）

> 以下源自《client-android4-业务流程.md》§1-§8 关键节点日志表，用于排查连接 VDC、开机、会话建立/重连问题。**TCAgent 连接 VDC 结果码**：`ret:2` 成功 / `ret:1` 失败 / `ret:3` 密码错误 / `ret:4` 已在线。

| 业务 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|---------|------|
| 连接 VDC | 开始连接 | `TCAgentSocket: connect vdc begin.` | - | `connectToVdc()` 入口 |
| 连接 VDC | 连接结果 | `TCAgentSocket: connect vdc end, ret:2` | `connect vdc end, ret:1` | ret:2 成功 / 1 失败 / 3 密码错误 / 4 已在线 |
| 连接 VDC | 开始接入 | `TCAgentSocket: begin to connect to vdi server, address:<addr>` | `invalid param of vdiAddress` | `connectToVdi()` |
| 连接 VDC | TCP 建立 | （内部 socket connect） | `handShake with vdc server failed, but need line select and go to line handle!` | 握手失败但需选路则继续 |
| 连接 VDC | 选路结果 | （`selectLineSuccess` 内部） | `TCAgentSocket: selectLineError:<code>` | `LineHandlerListener` 回调 |
| 连接 VDC | 重连通知 | `TCAgentSocket: send reconnect msg.` | - | `reconnectToVdi()` 延时重连 |
| 连接 VDC | 保存地址连接 | `TCAgentService: connect to saved vdi address, result:<ret>` | `TCAgentService: connect to vdi address failed.` | 启动时尝试保存的/DHCP 地址 |
| TCCM 握手 | 协议错误码 | - | `TCCM_ERR_DENY`(拒绝) `TCCM_ERR_ONLINE`(已在线) `TCCM_ERR_MAXTC`(达上限) | 见 `TCProtocol` 错误码 |
| 虚拟机会话 | tgs 连接 | `aspice_main: AEC_SPICE_MSG_CONNECTED` | `AEC_SPICE_MSG_DISCONNECT` | JNI 回调 |
| 虚拟机会话 | 系统登录 | `aspice_main: AEC_SPICE_MSG_SYS_LOGONED` | - | 虚拟机登录完成 |
| 虚拟机会话 | 通道初始化 | `aspice_main: AEC_SPICE_MSG_CHANNEL_INITED` | - | 各子通道 ready |
| 虚拟机会话 | Agent 就绪 | `aspice_main: AEC_SPICE_MSG_RVLAGENT_READY` | `AEC_SPICE_MSG_AGENT_DISCONNECT` | VDAgent 上线 |
| 虚拟机会话 | 能力通告 | `aspice_main: AEC_SPICE_MSG_ANNOUNCE_CAPABILITY` | - | agent 能力协商 |
| SGAX 3D | 销毁 sgax | `aspice_main: AEC_SPICE_MSG_DESTROY_SGAX` | - | 3D↔2D 切换 |
| 显示 | 显示位置变化 | `AEC_SPICE_MSG_DISP_POS_CHANGED` | - | 多屏位置 |
| sbc1 DVC | 创建实例 | `ngs_dvc: dvc manager begin create instance` → `dvc channel created` | `new dvc instance failed` / `add channel to dvc list failed` | `ngs_dvc.c` |
| sbc1 DVC | 重连 | `ngs_dvc: dvc manager begin recon` → `dvc manager recon success` | - | 重连场景 |
| sbc1 DVC | 查找通道 | （`process request ChannelId:<n>`） | `find dynamic channel(id:<n>), but not found!` / `no listener` | 通道未注册 |
| 键盘 | 锁状态更新 | `aspice_input: AEC_SPICE_MSG_KEY_LOCKS_STATE_UPDATE` | - | `aspice_input.c` |
| 键盘 | 输入聚焦 | `aspice_input: AEC_SPICE_MSG_INPUT_FOCUS` | - | 焦点切换 |
| 网络探测 | 延时上报 | `AEC_SPICE_MSG_SEND_CLIENT_NET_INFO_START/STOP` | - | 延时 >1999ms 提示网络差 |
| ip冲突检测 | 检测结果 | `status : conflict_no` | `status : conflict_occur` | conflict_occur表示网卡ip地址冲突 |

### 3.15 常见问题 → 目标日志快速定位表

| 问题现象 | 优先查看日志 / TAG | 关键字 |
|---------|-------------------|--------|
| 连不上 VDC / 反复重启 | logcat-TCAgent.txt（`TCAgentSocket`、`TCAgentService`） | `connect vdc end, ret:`、`connect to vdi address failed`、`selectLineError` |
| 登录失败 / 认证异常 | logcat-EasyConnect.txt（`Authentication` 系） | `Network exception.`、`login_xx.csp`、`native usb key auth` |
| 资源列表为空 / 加载失败 | logcat-EasyConnect.txt（`ResourceManager`、`RcGrpFragment`、`IGeneral`） | `parseRcXml failed`、`request rc resource failed`、`rclist.csp` |
| 虚拟桌面黑屏 / 花屏 | logcat-EasyConnect.txt（`mix264`、`TGS_DISPLAY`）+ dumpsys_SurfaceFlinger.txt | `mix264_* decode failed`、`rdpview`、`display` |
| 桌面打不开（开机/策略） | logcat-EasyConnect.txt（`TsCommVDI40`）+ logcat-TCAgent.txt | `DeskPolicy`、`parsing DeskPolicy`、`conf.csp` |
| 远程应用（sbc1）异常 | logcat-EasyConnect.txt（`ngs_*`、`NGS`） | `NGS status convert [Success]`、`tcp select failed`、`no listener` |
| USB 设备映射不上 | logcat-EasyConnect.txt（`TGS_USBTRAY`、`TgsUSBDeviceManager`）+ kernel/dmesg.txt | `registerSession failed!`、`usbip`、`usbBanMap` |
| 声音没声音 / 录不了音 | logcat-EasyConnect.txt（`NVCLOG_*`、`EC_MODULE_NAME_AUDIN`） | `rdpsnd * failed`、`audin_open new failed` |
| 视频重定向不播放（MMR） | logcat-EasyConnect.txt（`tsmf`、`MMR`） | `tsmf loop convert [Success].`、`tsmf init notify msg list failed` |
| 升级失败 | recovery/log、recovery/last_log + logcat-TCAgent.txt | `findUpdateInfo failed`、`update download failed`、`TCCM_ERR_FILEERR` |
| 极域广播（REDU）异常 | logcat-EasyConnect.txt / logcat-TCAgent.txt（`redu_*`） | `redu multicast add group failed`、`redu decoder init failed` |
| 强改密 / 密码过期 | logcat-EasyConnect.txt（`Authentication`、`IGeneral`） | `changepwd.csp`、`rcnav_pswd_will_expired` |

> **资源支持范围提醒**：android4 瘦终端仅接入 sbc1 远程应用（NGS 协议）、**不支持 SDX**、**不支持 sbc2 / pc 工作站资源**、不接入 server-sdx / server-pc。排障时若日志出现 SDX/SRTP/H.264(sbc) 相关链路，注意该端并不支持，需核实问题类型。

## 4. 错误日志白名单

| 错误关键字/错误码 | 出现日志 | 原因说明 | 是否可忽略 |
|---|---|---|---|
| `socket begin to connect` 重试 / `connect fail` 后重连 | logcat-TCAgent.txt / logcat-EasyConnect.txt | TCAgent/EasyConnect 启动或网络抖动时 socket 连接重试，若后续连接成功属于正常重试流程 | 是 |
| `IP 冲突检测`（TC_IP）短暂告警 | logcat-TCAgent.txt | 终端启动时 IP 冲突检测的中间状态告警，检测完成后若未冲突即可忽略 | 是 |
| `TGS_DISPLAY` 分辨率切换/多显示器插拔回告警 | logcat-EasyConnect.txt | 分辨率自适应、多显示器热插拔过程中的瞬态告警，切换完成后恢复 | 是 |
| USB 设备枚举/断开 INFO 日志 | logcat-EasyConnect.txt / kernel/dmesg.txt | USB 设备插拔时的枚举/断开日志，属正常 USB 重定向流程 | 是 |
| `MMR` / `audio` 缓冲调整告警 | logcat-EasyConnect.txt | 多媒体/音频模块动态调整缓冲时的告警，属正常调节过程 | 是 |
| `recovery` 升级前准备日志 | recovery/log | 升级流程的正常准备日志，非业务错误 | 是 |
| `debuggerd` 抓取堆栈日志 | debuggerd-ec-*.txt | 提取日志时 debuggerd 捕获线程堆栈的副产品，不一定是问题现场 | 是 |
| `SLOGW can not force device(...) redir to usb3.0 channel` | spice-gtk 日志（`gtk/usb-device-manager.c`） | 服务端不支持 USB3.0，降级到 USB2.0 | 是 |
| `SLOGW clipboard_received for unsupported type` | spice-gtk 日志（`gtk/spice-gtk-session.c`） | 剪贴板格式不支持，跳过 | 是 |
| `SLOGW Unsupported GDK Windowing platform.` | spice-gtk 日志（`gtk/vncdisplaykeymap.c`） | 键位映射平台走默认表，不影响输入 | 是 |
| `SLOGW [mix264frag] alloc pdu failed, skip this frame` | channel-display 日志 | 单帧 PDU 分配失败被跳过，后续帧继续 | 视场景 |
| `SLOGW nmsd_wait_timeout value invalid, set value default!` | channel-usbredir 日志 | 配置非法回落到默认值 | 是 |
| `rtc: the board does not support mcu` | logcat-TCAgent.txt | 该终端不支持定时开机 | 是 |
| `redu send client info,len` | logcat-EasyConnect.txt | redu发送用户信息 | 是 |
| `TGS_RENDER: native_window_buffer_alloc  alloc_from_surface` | logcat-EasyConnect.txt | 创建本地窗口缓冲区 | 是 |
| `TGS_RENDER: native_renderer_restore_buffer` | logcat-EasyConnect.txt | 重置本地窗口缓冲区 | 是 |
| `TGS     : parseedid_width_height: Partial Read` | logcat-EasyConnect.txt | 从edid中读取宽高 | 是 |
| `SystemConfiguration: UsbInterruptNonCacheModeList is null in DeskPolicy` | logcat-EasyConnect.txt | 用户策略没有UsbInterruptNonCacheModeList | 是 |
| `SystemConfiguration: NMSDBlackList is null in DeskPolicy` | logcat-EasyConnect.txt | 用户策略没有NMSDBlackList | 是 |
| `SystemConfiguration: RestorePowerWakeupList is null in DeskPolicy` | logcat-EasyConnect.txt | 用户策略没有RestorePowerWakeupList | 是 |
| `SystemConfiguration: SameModelPrinterList is null in DeskPolicy` | logcat-EasyConnect.txt | 用户策略没有SameModelPrinterList | 是 |
| `SystemConfiguration: UsbRedirHCSelectList is null in DeskPolicy` | logcat-EasyConnect.txt | 用户策略没有UsbRedirHCSelectList | 是 |
| `SystemConfiguration: BulkCacheList is null in DeskPolicy` | logcat-EasyConnect.txt | 用户策略没有BulkCacheList | 是 |
| `SystemConfiguration: mCameraMap == null || mCameraMap.isEmpty()` | logcat-EasyConnect.txt | mCameraMap为空 | 是 |
| `SystemConfiguration: java.lang.String cannot be cast to java.util.Map` | logcat-EasyConnect.txt | mCameraMap转换失败 | 是 |
| `SystemConfiguration: CameraConfigList is null in DeskPolicy` | logcat-EasyConnect.txt | 用户策略没有camera配置 | 是 |
| `restore power wakeup enable 1` | logcat-EasyConnect.txt | 允许重置电源激活 | 是 |
| `set_sdcard_path sdcard_path:/mnt/sdcard/localCameraCfg.ini.` | logcat-EasyConnect.txt | 设置本地的高拍仪配置文件 | 是 |
| `onQueryConfFinished, state:VDI_QUERY_STATE_OK, error:VDI_ERROR_SUCCESS` | logcat-EasyConnect.txt | 获取虚拟机配置完成 | 是 |
| `TGS_CONN: tgs_dvc_register_listener` | logcat-EasyConnect.txt | tgs动态通道注册 | 是 |
| `zrsoft listener init success.` | logcat-EasyConnect.txt | tgs动态通道初始化成功 | 是 |
| `TGS_ZRSOFT: aec_zrsoft_init start end` | logcat-EasyConnect.txt | 卓软插件初始化完成 | 是 |
| `ngs_set_sgax_graphic_caps: sgax_graphic = 0` | logcat-EasyConnect.txt | 不是3d | 是 |
| `cache_mem: pool alloc failed, use system malloc` | logcat-EasyConnect.txt | cache内存耗完，使用malloc申请内存 | 是 |

## 5. 分析工具（可选）

android4 瘦终端无独立分析工具，按本知识库 §3 关键日志 + §4 白名单人工分析即可。

> 排障取日志方法：通过终端提供的抓日志工具导出日志包（包含上述目录结构），解压后按 §3 问题类别定位对应日志文件，按 §4 白名单过滤可忽略告警。Android 端 logcat 日志可通过 TAG 过滤（如 `grep 'TGS_DISPLAY' logcat-EasyConnect.txt`）快速定位通道问题。

### 5.1 Android 盒子日志模块速查（按模块取数）

盒子日志按「模块」组织而非按业务组织。**先按模块定位，再在模块内按 TAG 过滤**，比全量 grep 快得多。

| 模块 | 日志文件名 | 内容 | 典型用途 |
|---|---|---|---|
| 客户端主程序 | `logcat-EasyConnect.txt` | 应用层全链路（认证/资源/会话/通道） | 绝大多数业务问题的**首选** |
| 终端 agent | `logcat-TCAgent.txt` | TCAgent 与 VDC 通信、策略解析、升级 | 连不上 VDC / 策略不生效 / 升级失败 |
| 内核 | `kernel/dmesg.txt` | USB 枚举与断开、`EMI` 电磁干扰 | **键鼠/外设异常、盒子无响应** |
| 系统 | `logcat-system.txt` | 系统服务、Wifi、电源 | 开机/网络/休眠类 |
| 崩溃 | `tombstones/`、`anr/` | native crash、ANR | 进程崩溃/卡死 |
| 抓屏/渲染 | `dumpsys_SurfaceFlinger.txt`、`dumpsys_display.txt` | SurfaceFlinger、显示配置 | 黑屏/花屏/分辨率 |

**一键抓取（盒子有 adb 或串口时）**：

```bash
# 全量 logcat 落盘（按时间轮转）
logcat -v threadtime -f /data/local/tmp/logcat-all.txt &
# 单独抓某个模块的 TAG
logcat -v threadtime -s TGS_DISPLAY TGS_USBTRAY NVCLOG_* > display_usb_audio.txt
# 内核
dmesg > dmesg.txt
# 崩溃
ls /data/tombstones /data/anr
```

### 5.2 三级判断法（先定位「哪一层」，再深挖）

盒子问题**不要一上来翻 logcat 全文**，按下面的顺序把范围切小：

1. **模块级**：看问题属于哪个模块（业务 → `logcat-EasyConnect`；连接/策略 → `logcat-TCAgent`；
   键鼠外设 → `dmesg`；渲染 → `dumpsys_SurfaceFlinger`）。
2. **TAG 级**：在模块内按 §3 的 TAG 过滤（如 `TGS_DISPLAY`、`TGS_USBTRAY`、`NVCLOG_*`）。
3. **关键字级**：按 §3.15 快速定位表的关键字命中，再按 §4 白名单排除可忽略告警。

> **反直觉点**：**「盒子在虚拟机里和本地都没反应、只能重启盒子」时，先看 `kernel/dmesg.txt`**——
> 故障时间点频繁 `USB disconnect` 是 **USB 键鼠与盒子兼容性**；出现 **`EMI` 字段是电磁干扰**。
> 这类问题**不在 logcat 里**，只看应用日志会漏。
