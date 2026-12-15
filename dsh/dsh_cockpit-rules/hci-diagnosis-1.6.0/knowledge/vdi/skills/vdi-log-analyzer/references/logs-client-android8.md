# android8瘦终端 日志知识库

> 本文档由平台架构文档 `references/client-platform-android8.md` 的"日志文件"章节抽取并补充而成；
> §3.12 业务链路关键节点日志依据 `references/client-android8-业务流程.md`（VDI5.9.6R1，源码核对）整合。
> 用途：指导 LLM 在排障时按本端类型分析问题相关日志。

## 1. 日志目录结构

> 本节由「1.1 布局树（顶层分区）+ 1.2 目录规则表（行自包含，含完整相对路径）」组成。

### 1.1 布局

源文档 `### 日志目录结构` 子章节目录树（原样复制），TCAgent "日志收集" 功能打包后的根目录结构：

```
.
├── dumpsys/          # dumpsys 各服务输出
├── history_logs/     # 历史备份包（按时间戳命名）
├── kernel/           # 内核日志
├── logcatDump/       # logcat 历史打包（按时间戳命名）
├── other/            # 显示器 EDID / 定时开关机配置
├── recovery/         # 升级/安装/内核/状态标记日志
├── debuggerd.txt     # EasyConnect 进程线程堆栈
├── last_logcat.txt   # logcat.txt 的备份文件
├── logcat.txt        # Android 系统主日志文件
├── prop.txt          # 系统属性
└── sysinfo.txt       # 系统信息
```

### 1.2 目录规则表

| 目录（完整相对路径） | 日志文件 | 用途 | 归档/时效 | 读取方式 | 注意 |
|---|---|---|---|---|---|
| `dumpsys/` | `dumpsys_activity.txt`、`dumpsys_cpuinfo.txt`、`dumpsys_input.txt`、`dumpsys_media.camera.txt`、`dumpsys_media.player.txt`、`dumpsys_meminfo.txt`、`dumpsys_SurfaceFlinger.txt` | dumpsys 各服务输出 | — | 文本 | `dumpsys_SurfaceFlinger.txt` 经常用来排查黑屏问题，检查 rdpview 的显示区域和是否在最上层 |
| `history_logs/` | `2026-02-27_17.37.28.tar.gz`（以备份时间命名，可能有多个） | 终端日志历史备份包 | 按时间戳命名，可能有多个 | 需解压 | — |
| `kernel/` | `dmesg.txt` | 通过 dmesg dump 的内核日志 | — | 文本 | — |
| `logcatDump/` | `2025-08-30_11.30.25.gz`（以备份时间命名，可能有多个） | logcat 历史备份包 | 按时间戳命名，可能有多个 | 需解压 | — |
| `other/` | `hdmi-edid.bin`、`rtc_plan.xml`、`vga-edid.bin` | `hdmi-edid.bin` 为 HDMI 显示器 EDID 数据；`rtc_plan.xml` 为定时开关机计划配置；`vga-edid.bin` 为 VGA 显示器 EDID 数据 | — | 文本（`*.bin` 为二进制） | — |
| `recovery/` | `last_flag`、`last_install`、`last_kmsg`、`last_kmsg.*`、`last_locale`、`last_log`、`last_log.*` | `last_flag`/`last_locale` 原树无注释；`last_install` 为上次的安装日志；`last_kmsg` 为上次的内核日志，`last_kmsg.*` 为其备份（存在多个，`*` 表示数字）；`last_log` 为上次的升级日志，`last_log.*` 为其备份（存在多个，`*` 表示数字） | `last_kmsg.*`/`last_log.*` 存在多个备份文件 | 文本 | — |
| `./`（根目录） | `debuggerd.txt` | EasyConnect 进程的线程堆栈 1 | — | 文本 | — |
| `./`（根目录） | `last_logcat.txt` | logcat.txt 的备份文件 | — | 文本 | — |
| `./`（根目录） | `logcat.txt` | Android 系统的日志文件 | — | 文本 | — |
| `./`（根目录） | `prop.txt` | 系统属性 | — | 文本 | — |
| `./`（根目录） | `sysinfo.txt` | 系统信息 | — | 文本 | — |

## 2. 日志文件清单

| 日志文件 | 所属模块 | 格式 | 说明 |
|---|---|---|---|
| logcat.txt | 全模块（TCAgent/EasyConnect/WiredService/SangforWebView/SangforConsle/SangforUpdater） | "时间 pid tid 级别 TAG: 日志内容" | Android 系统主日志文件，记录所有 APK 模块日志，覆盖客户端日志、终端 agent 日志、sbc 会话日志、虚拟桌面会话日志、系统日志 |
| last_logcat.txt | 全模块（备份） | "时间 pid tid 级别 TAG: 日志内容" | logcat.txt 的备份文件，日志滚动后保留上一份 |
| dmesg.txt | kernel | dmesg 内核日志格式 | dmesg 打印的内核日志，定位驱动、硬件、内核异常 |
| last_log | SangforUpdater（升级） | recovery 升级日志格式 | 上次的升级日志（位于 recovery/ 目录），记录 OTA 升级、固件下载安装流程 |
| debuggerd.txt | EasyConnect（崩溃捕获） | 进程线程堆栈 | EasyConnect 进程的线程堆栈，定位 Native 崩溃 |
| dumpsys_*.txt | Android 系统（dumpsys） | dumpsys 服务输出 | dumpsys 各服务输出（activity/cpuinfo/input/media.camera/media.player/meminfo/SurfaceFlinger），定位黑屏、显示、CPU、内存、输入等问题 |
| prop.txt | Android 系统 | 系统属性键值 | 系统属性快照 |
| sysinfo.txt | Android 系统 | 系统信息文本 | 系统信息快照 |
| hdmi-edid.bin / vga-edid.bin | 显示外设 | 二进制 EDID | hdmi/vga 显示器 EDID 数据，定位显示分辨率/识别异常 |
| rtc_plan.xml | TCAgent（定时开关机） | XML 配置 | 定时开关机计划配置 |
| history_logs/*.tar.gz | 全模块（历史打包） | 压缩包 | 按备份时间命名的历史终端日志打包文件，可能有多份 |
| logcatDump/*.gz | 全模块（历史打包） | 压缩包 | 按备份时间命名的 logcat 历史打包文件，可能有多份 |
| last_install | SangforUpdater（升级） | recovery 安装日志 | 上次的安装日志 |
| last_kmsg / last_kmsg.* | kernel（上次内核） | 内核日志 | 上次的内核日志及其备份 |
| last_flag / last_locale | recovery | recovery 状态标记 | recovery 流程标记/语言设置 |

> 日志格式说明（源 §2 日志格式说明）：logcat.txt / last_logcat.txt 中日志格式为 `"时间 pid tid 级别 TAG: 日志内容"`，例如 `04-28 18:24:01.330 [ 1188/ 1539] [ INFO] TCAgentSocket: socket begin to connect host:10.70.47.22, port:443 {c:-1}`。其中 `04-28 18:24:01.330` 是日志时间（本年），`1188` 是进程号，`1539` 是线程号，`INFO` 是日志级别，`TCAgentSocket` 是日志 TAG，其余为日志内容。排障时按 TAG 过滤可快速定位模块。

## 3. 关键日志列表

按源文档 `### 关键日志文件` 表的列划分分子章节（该表按 客户端日志 / 终端 agent 日志 / sbc 会话日志 / 虚拟桌面会话日志 / sbc2 会话日志 / 工作站会话日志 / 内核日志 / 系统日志 / 升级日志 9 类划分，android8 瘦终端对应文件见各小节）：

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------| 
| VDI客户端启动 | VDI客户端启动 | `ConnectActivity: 开始启动EasyConnect应用` | logcat.txt | VDI客户端启动 |
| VDI客户端启动 | 绑定TCAgent服务 | `TCAgentProxy: success to bind TCAgent service` | logcat.txt | 成功绑定TCAgent服务，通过aidl连接 |
| VDI客户端启动 | 连接TCAgent服务 | `TCAgentProxy: on tcagent service connected` | logcat.txt | 和TCAgent服务建立好连接 |
| VDI客户端 | 连接选路 | `ConnectActivity: selectURL:https://10.70.29.203:443, userEnterURL:10.70.29.203` | logcat.txt | 选路成功，系统设置的vdc地址为10.70.29.203，选路后为https://10.70.29.203:443 |
| VDI客户端 | 登录认证 | `Authentication: preAuthenticate url: https://10.70.29.203:443/por/login_auth.csp` | logcat.txt | 向vdc（https://10.70.29.203:443）发起预认证请求，获取认证方式 |
| VDI客户端 | 登录认证 | `AuthActivity: 进入认证界面并准备用户登录流程` | logcat.txt | 进入认证的登录页面 |
| VDI客户端 | 登录认证 | `AuthActivity: doPreAuthSuccess` | logcat.txt | 预认证成功 |
| VDI客户端 | 登录认证 | `Authentication: xml:` | logcat.txt | 认证结果，xml里面的Result字段为1，表示认证成功 |
| VDI客户端 | 请求配置和资源 | `RcNavActivity: 进入资源管理界面并准备获取资源和配置信息` | logcat.txt | 认证登录成功后，开始加载资源管理界面（RcNavActivity） |
| VDI客户端 | 请求配置和资源 | `RcGrpFragment: 正在获取用户配置信息并初始化` | logcat.txt | 认证登录成功后，向vdc请求用户配置信息 |
| VDI客户端 | 请求配置和资源 | `RcGrpFragment: 正在获取用户资源信息并初始化` | logcat.txt | 认证登录成功后，向vdc请求用户的资源列表信息 |
| VDI客户端 | 请求配置和资源 | `RcGrpFragment: 成功初始化用户资源和配置等信息` | logcat.txt | 成功获取到用户的资源列表和配置等信息 |
| VDI客户端 | 资源访问 | `RcListFragment: ec goDefaultPage..` | logcat.txt | 打开默认的资源，如果用户的资源列表只有一个资源时或者vdc策略组配置了默认跳转资源时，自动跳转到该资源 |
| VDI客户端 | 资源访问 | `SvpnActivity: only one rc,so visit` | logcat.txt | 用户的资源列表只有一个资源，自动打开该资源 |
| VDI客户端 | 资源访问 | `begin visit resource of VIRTUALDESK, rcId 9` | logcat.txt | 访问虚拟桌面资源，该资源的id为9 |
| VDI客户端 | 请求资源策略 | `开始获取虚拟桌面的详细配置` | logcat.txt | 准备向vdc查询资源策略 |
| VDI客户端 | 请求资源策略 | `成功的从VDC服务端接收到详细的配置信息` | logcat.txt | 获取到vdc返回查询资源策略响应 |
| VDI客户端 | 请求资源策略 | `onQueryConfFinished, state:VDI_QUERY_STATE_OK, error:VDI_ERROR_SUCCESS` | logcat.txt | VDI_QUERY_STATE_OK表示虚拟机的状态正常，VDI_ERROR_SUCCESS表示查询成功，无错误 |
| VDI客户端 | 请求资源策略 | `成功获取到详细的配置信息且虚拟机状态正常` | logcat.txt | 成功获取到详细的配置信息且虚拟机状态正常 |
| 资源会话 | 策略解析 | `sgaxGraphic:0` | logcat.txt | 0表示当前不是3D虚拟机 |
| 资源会话 | 策略解析 | `mix264Enable:true,mix264FrameRate:30,mix264ProxyEnable:false,mix264Quality:80,usbCompreEnable:false,pbCompreEnable:true,pbAlgor:celt051,pbQua:2,rdCompreEnable:true,rdAlgor:celt051,rdQua:2 ,fqpc: false,enableVideoOpt:false` | logcat.txt | HEDC显示配置，mix264Enable为true表示开启了HEDC协议 |
| 资源会话 | 策略解析 | `smart encoder info, enable optim:0, codec id:2, codec type:1, codec bitrate:2560` | logcat.txt | 智能编码卡配置 |
| 资源会话 | 会话初始化 | `begin tgs session init` | logcat.txt | 虚拟桌面会话初始化 |
| 资源会话 | 会话连接 | `RdpSession: 虚拟桌面或者应用开始进入连接流程` | logcat.txt | 虚拟桌面或者应用开始进入连接流程 |
| 资源会话 | 会话连接 | `TgsConn : Tgs begin to connect` | logcat.txt | 虚拟桌面开始进入连接流程 |
| 资源会话 | 会话连接 | `TGS_CONN: tgs connect start` | logcat.txt |   虚拟桌面开始进入连接流程 |
| 资源会话 | 通道连接 | `main-1:0 channel connect successs, proto:SRAP_LINK_PROTO_TCP mode:SRAP_LINK_MODE_DIRECT source port:58026 fd:62 transport:0x5cb43108 timeout:3000ms` | logcat.txt | main（主）通道连接成功，SRAP_LINK_PROTO_TCP表示使用tcp协议，SRAP_LINK_MODE_DIRECT表示使用直连 |
| 资源会话 | 通道连接 | `playback-5:0 channel connect successs, proto:SRAP_LINK_PROTO_TCP mode:SRAP_LINK_MODE_DIRECT source port:58027 fd:77 transport:0x5d3e20e0 timeout:3000ms ` | logcat.txt | 音频放音通道连接成功，SRAP_LINK_PROTO_TCP表示使用tcp协议，SRAP_LINK_MODE_DIRECT表示使用直连 |
| 资源会话 | 通道连接 | `record-6:0 channel connect successs, proto:SRAP_LINK_PROTO_TCP mode:SRAP_LINK_MODE_DIRECT source port:58028 fd:82 transport:0x5d24a300 timeout:3000ms ` | logcat.txt | 录音通道连接成功，SRAP_LINK_PROTO_TCP表示使用tcp协议，SRAP_LINK_MODE_DIRECT表示使用直连 |
| 资源会话 | 通道连接 | `display-2:0 channel connect successs, proto:SRAP_LINK_PROTO_TCP mode:SRAP_LINK_MODE_DIRECT source port:58029 fd:87 transport:0x5d3f9a50 timeout:3000ms ` | logcat.txt | 显示通道连接成功，SRAP_LINK_PROTO_TCP表示使用tcp协议，SRAP_LINK_MODE_DIRECT表示使用直连 |
| 资源会话 | 通道连接 | `cursor-4:0 channel connect successs, proto:SRAP_LINK_PROTO_TCP mode:SRAP_LINK_MODE_DIRECT source port:58030 fd:92 transport:0x5d1e4520 timeout:3000ms ` | logcat.txt | 光标通道连接成功，SRAP_LINK_PROTO_TCP表示使用tcp协议，SRAP_LINK_MODE_DIRECT表示使用直连 |
| 资源会话 | 通道连接 | `inputs-3:0 channel connect successs, proto:SRAP_LINK_PROTO_TCP mode:SRAP_LINK_MODE_DIRECT source port:58031 fd:98 transport:0x5d3f9b70 timeout:3000ms ` | logcat.txt | input（键鼠输入）通道连接成功，SRAP_LINK_PROTO_TCP表示使用tcp协议，SRAP_LINK_MODE_DIRECT表示使用直连 |
| 资源会话 | 分辨率同步 | `monitor config: #(1/1) 1920x1080+0+0 @ 32 bpp` | logcat.txt | 向虚拟机同步终端的分辨率（1920x1080） |
| 资源会话 | 会话初始化 | `Tgs start main loop` | logcat.txt | 启动会话的main looper（会话的主线程，不是进程的主线程） |
| 资源会话 | HEDC初始化 | `[mix264]:context success init` | logcat.txt | HEDC协议实例初始化成功 |
| 资源会话 | 会话连接 | `RdpSession: Session connect success now` | logcat.txt | 会话连接完成，所有通道都连接完成 |
| 资源会话 | 会话初始化 | `RdpSession: RdpSession: SGAX Graphic = 0` | logcat.txt | 不是3D虚拟机，不启用SGAX协议 |
| 资源会话 | 会话初始化 | `会话连接成功正在进入显示界面` | logcat.txt | 开始显示会话窗口 |
| 资源会话 | 显示会话窗口 | `RdpViewActivity: 进入会话界面即显示虚拟桌面或者应用内容` | logcat.txt | 开始显示会话窗口 |
| 资源会话 | 关闭会话 | `用户通过导航栏主动关闭会话桌面` | logcat.txt | 用户通过导航栏主动关闭会话桌面 |
| 资源会话 | 关闭会话 | `TgsConn : Tgs begin to close instance` | logcat.txt | 开始关闭会话实例，需要先通知通道断开并退出工作线程 |
| 资源会话 | 关闭会话 | `TGS_CONN: begin to disconnect now` | logcat.txt | 会话开始断开通道 |
| 资源会话 | 会话通道退出 | `channel join begin, name:main-1:0` | logcat.txt | 开始等待main通道工作线程退出 |
| 资源会话 | 会话通道退出 | `channel join end, name:main-1:0` | logcat.txt | main通道线程退出完成 |
| 资源会话 | 会话通道退出 | `channel join begin, name:inputs-3:0` | logcat.txt | 开始等待input通道工作线程退出 |
| 资源会话 | 会话通道退出 | `channel join end, name:inputs-3:0` | logcat.txt | input通道线程退出完成 |
| 资源会话 | 会话通道退出 | `channel join begin, name:cursor-4:0` | logcat.txt | 开始等待光标通道工作线程退出 |
| 资源会话 | 会话通道退出 | `channel join end, name:cursor-4:0` | logcat.txt | 光标通道线程退出完成 |
| 资源会话 | 会话通道退出 | `channel join begin, name:display-2:0` | logcat.txt | 开始等待显示通道工作线程退出 |
| 资源会话 | 会话通道退出 | `channel join end, name:display-2:0 ` | logcat.txt | 显示通道线程退出完成 |
| 资源会话 | 会话通道退出 | `channel join begin, name:playback-5:0` | logcat.txt | 开始等待放音通道工作线程退出 |
| 资源会话 | 会话通道退出 | `channel join end, name:playback-5:0` | logcat.txt | 放音通道线程退出完成 |
| 资源会话 | 会话通道退出 | `channel join begin, name:record-6:0` | logcat.txt | 开始等待录音通道工作线程退出 |
| 资源会话 | 会话通道退出 | `channel join end, name:record-6:0` | logcat.txt | 录音通道线程退出完成 |
| 资源会话 | 会话通道退出 | `channel join begin, name:usbredir-9:0` | logcat.txt | 开始等待usb映射通道工作线程退出 |
| 资源会话 | 会话通道退出 | `channel join end, name:usbredir-9:0` | logcat.txt | usb映射通道线程退出完成 |
| 资源会话 | 关闭会话 | `TgsConn : Tgs success to destroy instance` | logcat.txt | 虚拟桌面会话实例释放完成 |
| 资源会话 | 关闭会话窗口 | `RdpViewActivity: 退出会话界面返回到资源管理界面` | logcat.txt | 会话窗口关闭后，退出到资源界面 |
| 资源会话 | 会话重连 | `RdpSession: reconnect deal options, current proto:SRAP_LINK_PROTO_TCP mode:SRAP_LINK_MODE_DIRECT timeout:600000` | logcat.txt | 准备重连，需要先断开并释放旧的会话实例 |
| 资源会话 | 会话重连 | `TgsConn : 虚拟桌面开始重连，超时时间：1000 ms mFirstReconn:true agent:true` | logcat.txt | 开始重连 |
| 资源会话 | 会话重连 | `TgsConn : 进入重连并开始获取虚拟桌面详细配置` | logcat.txt | 重连时向vdc重新获取资源策略 |
| 资源会话 | 会话重连 | `TgsConn : 获取配置成功，开始重新接入虚拟桌面` | logcat.txt | 重新获取资源策略成功 |
| VDI客户端 | 用户注销 | `SvpnActivity: 用户主动注销退出资源管理界面` | logcat.txt | 用户主动注销 |
| VDI客户端 | 用户注销 | `SvpnActivity: send logout` | logcat.txt | 发送注销请求 |
| 终端Agent | 初始化 | `McuSetting: rtc: the board support mcu` | logcat.txt |当前瘦终端支持mcu，只有支持mcu才能支持定时快关机 |
| 终端Agent | 初始化 | `LaunchProxy: Init LaunchProxy, get launcher action guide` | logcat.txt |TCAgent的LaunchProxy初始化 |
| 终端Agent | 初始化 | `LaunchProxy: is allow home:false, is auto start ec:true` | logcat.txt |不允许显示终端系统桌面，自动拉起VDI客户端（EasyConnect，缩写：EC） |
| 终端Agent | 初始化 | `LaunchProxy: start EasyConnect Activity by Launch activity` | logcat.txt |拉起VDI客户端（EasyConnect） |
| 终端Agent | ip冲突检查 | `status : conflict_none` | logcat.txt |ip冲突检查结果，conflict_none无冲突 |
| 终端Agent | 网络状态更新 | `TCAgentService: on network type change, current (type:ETHERNET, status:disconnect)` | logcat.txt |网络状态发生变化，当前为断开状态 |
| 终端Agent | 网络探测 | `TCAgentNetDetect: detect net state is ok` | logcat.txt |探测到网络状态是正常的 |
| 终端Agent | 启动重连vdc | `TCAgentService: start Reconnect task` | logcat.txt |启动重连vdc的任务 |
| 终端Agent | TCAgent服务初始化 | `TCAgentService: enable ipv4:true` | logcat.txt |支持ipv4 |
| 终端Agent | TCAgent服务初始化 | `TCAgentService: enable ipv6:false` | logcat.txt |不支持ipv6 |
| 终端Agent | 网络连接 | `TCAgentSocket: begin to connect to vdi server, address:10.70.29.203` | logcat.txt |开始连接vdc（10.70.29.203） |
| 终端Agent | 网络连接 | `TCAgentSocket: socket connect to host:10.70.29.203, port:443 success` | logcat.txt |连接vdc（10.70.29.203:443）成功 |
| 终端Agent | 网络连接 | `TCProtocol: 开始跟VDC服务端握手并建立通信通道 ` | logcat.txt | 开始和vdc建立tcmgr长连接 |
| 终端Agent | 网络连接 | `TCProtocol: 成功的与VDC服务端握手并建立通信通道` | logcat.txt | 连接成功 |
| 终端Agent | 网络连接 | `RecvThread: 开始进入协议通信主循环，并与VDC服务端进行通信 ` | logcat.txt | 连接成功 |
| 终端Agent | vdc响应消息处理 | `TCAgentSystem: recv Logon message:version:256 cmd:1 msgid:1 size:41 status:0rights:34842 rightsMask:61311 isStartHome:false InstallApk:true AutoUpdate:false Switchwallpaper:true AutoStart:true LockPwd:false LockPwdLogin:false EnableAdjustTiming:false reserve:0 enable custom ui:false custom cfg:false WallpaperTime:0 WallpaperMd5:null-44 29 -116 -39 -113 0 -78 4 -23 -128 9 -104 -20 -8 66 126  Rom version:0.0.0.0 Rom pakage count:0 has network config:false plugin enable:false plugin available:true` | logcat.txt | logon消息处理 |
| 终端Agent | vdc响应消息处理 | `TCAgentSystem: vdi config:rights:34842 rightsMask:61311 isStartHome:false InstallApk:true AutoUpdate:false Switchwallpaper:true AutoStart:true LockPwd:false LockPwdLogin:false EnableAdjustTiming:false reserve:0 enable custom ui:false custom cfg:false WallpaperTime:0 WallpaperMd5:null-44 29 -116 -39 -113 0 -78 4 -23 -128 9 -104 -20 -8 66 126` | logcat.txt | conf消息处理 |
| 终端Agent | 版本检查 | `TcUtils : vdiRomVersion: 0.0.0.0, lowestSupportVer: 4.9.0.46093` | logcat.txt | 终端支持的最低版本是：VDI4.9.0 |
| 终端Agent | 版本检查 | `TcUtils : vdi rom version is smaller than the lowes support version (4.9.0.46093), not allow upgrade vdi rom !` | logcat.txt |vdc上的rom版本（0.0.0.0）小于终端支持的最小版本（4.9.0.46093），故不支持更新 |
| 终端Agent | 版本检查 | `TCAgentSystem: Current device does not support ROM version 0.0.0.0` | logcat.txt |终端不支持0.0.0.0版本 |
| 终端Agent | 主题更新 | `TCAgentSystem: setWallpaper success:/data/sangfor-wallpaper.jpg` | logcat.txt |成功设置/data/sangfor-wallpaper.jpg为壁纸 |
| 终端Agent | VDI客户端注销 | `TCAgentSystem: stop TimeQuery!` | logcat.txt |用户注销，停止timequery |
| 终端Agent | VDI客户端注销 | `TCAgentSystem: TimeQuery timer stop` | logcat.txt |用户注销，停止timequery的定时器 |
| 终端Agent | VDI客户端登录成功 | `TCAgentService: aidl startTimeQuery session` | logcat.txt |vdi客户端登录成功，启动TimeQuery |
| 升级更新 | 升级更新 | `Finding update package... ` | last_log | 检索更新rom文件 |
| 升级更新 | 升级更新 | `Opening update package... ` | last_log | 打开更新rom文件 |
| 升级更新 | 升级更新 | `Verifying update package... ` | last_log | 校验更新rom文件 |
| 升级更新 | 升级更新 | `Installing update... ` | last_log | 安装rom文件 |
| 升级更新 | 升级更新 | `really_install_package return INSTALL_SUCCESS ` | last_log | 升级更新成功 |


### 3.1 客户端日志
- 日志文件：`logcat.txt`（过滤 EasyConnect 相关 TAG）
- 用途：排查 VDI 客户端主流程问题，覆盖登录认证、资源列表、SPICE(tgs)/NGS(srap)/sgax/hedc 协议连接、远程桌面/远程应用/共享桌面/独享桌面会话、USB 重定向、多媒体重定向、音频、剪贴板、打印机重定向、水印、断线重连、网络状态监控、自助服务等

### 3.2 终端 agent 日志
- 日志文件：`logcat.txt`（过滤 TCAgent 相关 TAG，如 `TCAgentSocket`、`tcmgr`、`timequery`）
- 用途：排查终端与 VDC 控制器通信、会话管理、策略下发、主题/配置同步、终端信息上报、定时开关机、网络唤醒、双网切换、网络管理、分辨率设置、远程命令执行、屏幕锁定、音量增益、日志收集、tcmgr/timequery 长连接、ip 冲突检查、终端认证、选路、启动客户端、极域广播/课程切换等

### 3.3 sbc 会话日志
- 日志文件：`logcat.txt`（过滤 sbc1/远程应用相关 TAG，NGS 协议基于 FreeRDP/SRAP）
- 用途：排查 sbc1 远程应用会话的创建、连接、断开、视频编码、SSL VPN 通道问题

### 3.4 虚拟桌面会话日志
- 日志文件：`logcat.txt`（过滤 tgs/spice 相关 TAG）
- 用途：排查对接 Windows/Linux 虚拟机的 SPICE 会话问题，显示通道、输入通道、音频通道、USB 重定向、剪贴板、驱动重定向、多媒体重定向等

### 3.5 sbc2 会话日志 / 3.6 工作站（pc 纳管）会话日志
- 日志文件：源表标注为"无"
- 说明：android8 瘦终端不支持 sbc2 远程应用与 pc 纳管工作站会话，无对应日志，排障时若涉及该两类资源请切换到对应端类型知识库

### 3.7 内核日志
- 日志文件：`dmesg.txt`（kernel 目录）+ `last_kmsg` / `last_kmsg.*`（recovery 目录）
- 用途：排查内核驱动、硬件、USB、网卡、显示、VPU/RGA 硬件编解码等底层异常

### 3.8 系统日志
- 日志文件：`logcat.txt`（系统级 TAG）+ `prop.txt` + `sysinfo.txt` + `dumpsys_*.txt`
- 用途：排查系统属性、系统信息、Activity/CPU/内存/输入/相机/播放器/SurfaceFlinger 等系统服务状态；`dumpsys_SurfaceFlinger.txt` 常用于卸载排查黑屏问题，检查 rdpview 的显示区域和是否在最上层

### 3.9 升级日志
- 日志文件：`last_log` / `last_log.*`（recovery 目录）+ `last_install`
- 用途：排查 SangforUpdater OTA 升级、固件下载（断点续传）、Recovery 模式安装、文件扫描等流程异常

### 3.10 显示器分辨率

- 日志文件：`other/rk29_display.cfg`、`other/vga1_edid.bin`
- 关键字：`display`、`edid`
- 用途：排查显示器配置（rk29_display.cfg）、显示器 EDID 数据（vga1_edid.bin）

### 3.11 定时开关机配置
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

## 3.12 业务链路关键节点日志（按问题类别索引）

> 依据《client-android8-业务流程.md》（VDI5.9.6R1，源码核对）§1-§16 关键节点日志整合。android8 各模块日志统一输出到 `logcat.txt`（TCAgent/EasyConnect 两个 APK 共用），按 TAG 过滤区分。**TAG 命名**：EasyConnect Java 层 TAG 一般为类名（`RdpSession`、`RdpView`、`NgsConn`、`RDPVisitor`、`USBDeviceManager`、`TsmfVChannel`、`ReduOnlineSession` 等）；JNI 层 ngs 用 `LOG_USR/INFO/WARN/ERR`、tgs 用 `TgsConn`/`TgsInstance`/spice 内部 LOG。
>
> **资源支持范围提醒**：android8 瘦终端仅支持 sbc1 远程应用（NGS 协议）、**不支持 sbc2 / pc 工作站资源**（§3.5/3.6 已标注"无"）。若日志出现 SDX/SRTP/H.264(sbc) 链路，注意该端并不支持，需核实问题类型。

### 3.12.1 连接 VDC / ROM 升级（TCAgent）

| 业务 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|---------|------|
| 连接 VDC | UDM 接入 | `HelloRequest: current pass udm connect vdc` | - | UDM 接入分支 |
| 连接 VDC | 首次启动 | `HelloRequest: TcUtils.isFirstStart() = <bool>` | - | 首次上电标志位 |
| 连接 VDC | 密码异常 | - | `HelloRequest: setPassword exception.` | 异常被吞掉重试 |
| 连接 VDC | TCP 建立 | （内部 socket connect） | `handShake with vdc server failed, but need line select and go to line handle!` | 握手失败但需选路则继续 |
| 连接 VDC | 选路结果 | （`selectLineSuccess` 内部） | `TCAgentSocket: selectLineError:<code>` | `LineHandlerListener` 回调 |
| 连接 VDC | 重连通知 | `TCAgentSocket: send reconnect msg.` | - | `reconnectToVdi()` 延时重连 |
| TCCM 握手 | 协议错误码 | - | `TCCM_ERR_DENY`(拒绝) `TCCM_ERR_ONLINE`(已在线) `TCCM_ERR_MAXTC`(达上限) | 见 `TCProtocol` 错误码 |
| ROM 升级 | 包信息下发 | `TCPackageInfo` 解析 | `TCCM_ERR_FILEERR` | `protocol/message/TCPackageInfo.java` |
| ROM 升级 | 文件下载 | `FileReply` 接收（TCCM_FILE_T_CTX） | `TCCM_ERR_FILEERR` | `FileReply.java` / `TCCM_IFILE_AGENT` |
| ROM 升级 | 开机动画 | `BootAnimationConfRequest` 请求 | - | `protocol/message/BootAnimationConfRequest.java` |
| ip冲突检测 | 检测结果 | `status : conflict_no` | `status : conflict_occur` | conflict_occur表示网卡ip地址冲突 |

### 3.12.2 登录认证 / 资源列表（EasyConnect 认证层）

| 业务 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|---------|------|
| 认证调度 | 类型分发 | （switch 到 `PasswordAuth`/`CertAuth`/`GoogleAuth`/`UsbKeyAuth`/`SmsAuth`/`ChallengeAuth`/`TwfidAuth`/`HardIdAuth`/`GuestAuth`） | `Authentication: Authentication cancel.` | `Authentication.java` |
| 证书加载 | 证书解析 | `PKCS12Cert: Certificate subject: <subj>` | 证书解析失败 | `PKCS12Cert.java` |
| Google 认证 | Google 登录 | `GoogleAuth: google Auth:<url>` | url 请求失败 | `GoogleAuth.java` |
| USBKey | 认证结果 | `UsbKeyAuth: return auth isSucess:true` | `UsbKeyAuth: connect usb key auth server failed.` / `auth result is error:<code>` | `UsbKeyAuth.java` |
| USBKey | 服务器忙 | `UsbKeyAuth: usb key map auth, server busy, retry time:<n>` | - | `mMapAuthRequeryTime` |
| 资源列表 | 资源页启动 | `RcNavActivity: <start_resource_activity>` | - | `RcNavActivity.java` |
| 资源列表 | PPTP 测试 | `ResourceVisitor: pptp test success!` | `ResourceVisitor: PPTP test error!<msg>` | `ResourceVisitor.java` |
| 资源列表 | 嵌套登录提示 | `RcNavActivity: sbc nested logined, show nest tip.` | - | sbc 嵌套场景 |
| 资源列表 | 无输入超时 | `RcNavActivity: InputDetectTask NoInputTimeout, logout.` | - | 无操作自动登出 |
| 用户配置 | USB 策略 | `SystemConfiguration: usbBanMap is null in DeskPolicy` | - | usbBan/usbAudio/usbCamera 等 |
| 用户配置 | 音频策略 | `SystemConfiguration: audioMap will be set in DeskPolicy` / `audioMap.isEmpty()` | - | 采样率映射 |

> csp 接口：认证走 `prelogin.csp`/`login.csp`/`twfid.csp` 等，资源列表走 `rclist.csp`、用户配置走 `conf.csp`（详见业务流程文档 §3-§4）。密码过期改密参考 `/por/changepwd.csp`。

### 3.12.3 访问虚拟机（tgs/RdpSession）

| 业务 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|---------|------|
| 访问虚拟机 | 桌面访问 | `RDPVisitor: visit rdp desktop resource.` | - | `RDPVisitor.java` |
| 访问虚拟机 | 应用访问 | `RDPVisitor: visit rdp application resource.` | - | 远程应用分支 |
| 访问虚拟机 | 不支持的 RC | - | `RDPVisitor: UnSuport RDP RC, svc is <svc>` | 未知 svc 类型 |
| 访问虚拟机 | 声音策略 | `RDPVisitor: plcSoundEnable: <x>, locSoundEnable: <y>` | - | 声音本地/远程播放策略 |
| 访问虚拟机 | 绘制模式 | `RDPVisitor: read design mode <mode>` | - | `designMode` |
| 会话连接 | 开始连接 | `RdpSession: <rdpsession_begin_to_connect>` | `RdpSession: The session is connecting or has been closed, so don't connect again.` | `RdpSession.java` 防重入 |
| 会话连接 | 连接成功 | `RdpSession: Session connect success now.` | - | onConnectSucc |
| 会话断开 | 重复断开保护 | - | `RdpSession: The session is not connected, so can't been disconnected.` | 已断开保护 |
| 会话断开 | 状态处理 | `RdpSession: processDisconnected(status = <s>, connected = <c>)` | - | 入口日志 |
| 会话断开 | 维护/高负载 | - | `RdpSession: status = (RDP_STATUS_VMP_MAINTANCE_MODE or RDP_STATUS_VDI_HIGH_LOAD)` | 维护中/高负载 |
| 会话断开 | 服务器断开 | `RdpSession: Session disconnected by server. <errcode>` | - | SES_DISC_BY_SERVER |
| 会话断开 | 远端关闭 | `RdpSession: Session closed by remote. <errcode>` | - | SES_CLOSED_BY_REMOTE |
| 登录错误 | onLogonError | - | `RdpSession: onLogonError, errmsg is <msg>` | 登录错误 |
| 未知状态 | 未知状态 | - | `RdpSession: unknows status, status is <hex>` | 未知状态码 |
| 会话重连 | 链路保持 | `RdpSession: reconnect don't switch links, current proto:<p>` | `RdpSession: The session is connecting or has been closed, so don't reconnect again.` | 不切换链路 |
| 会话重连 | 链路切换 | `RdpSession: reconnect switch links, next proto:<p>` | - | 切换链路协议 |
| 会话重连 | wifi 切换 | `RdpSession: [wifi devices] eth0 reconnect timeout 30s, switch to wifi` | - | eth0 超时切 wifi |
| 会话重连 | 重连失败 | - | `RdpSession: Session reconnect failed.<errcode>` | SES_RECONNECT_FAILED |
| 会话重连 | 无重连次数 | - | `RdpSession: mReconnTime == 0` | 不再重连 |

### 3.12.4 访问 sbc1 远程应用（ngs/NgsConn）

| 业务 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|---------|------|
| ngs 连接 | 开始连接 | `NgsConn: begin to rdp connect, timeout is <t>ms` | - | `NgsConn.java` |
| ngs 连接 | 主循环启动 | `NgsConn: rdp start main loop.` | `NgsConn: rdp thread is not null, and status is:<hex>` | 状态异常告警 |
| ngs 连接 | 渲染循环启动 | `NgsConn: start render loop.` | `NgsConn: bitmapThread thread is not null, and status is:<hex>` | 渲染线程状态 |
| ngs 连接 | 主循环停止 | `NgsConn: stop main loop.` | - | 正常停止 |
| ngs 重连 | 开始重连 | `NgsConn: begin to rdp reconnect, timeout is <t>ms` | `NgsConn: reconnect ngs reinit failed.` | `reconnect()` |
| ngs 断开 | 发送断开消息 | `NgsConn: call rdpconn post disconnect msg` | - | post MSG |
| ngs 断开 | 执行断开 | `NgsConn: do ngsConn disconnect, curr status is:<hex>` | - | 状态机 |
| ngs 通道 | 通道连接 | `NgsConn: rdpConn onChannelSrapReconn type:<type>` | `NgsConn: unsuport connected type <type>` | 通道重连/未知类型 |
| ngs 通道 | 分辨率切换 | `NgsConn: dealSrapResolution, w:<w>, h:<h>` | - | srap 分辨率调整 |
| ngs 通道 | bpp 更新 | `NgsConn: RdpConn update rdp bpp, bpp is <bpp>` | - | 颜色深度 |
| ngs 异常 | JNI 异常 | - | `NgsConn: jni accur exception, type:<type>` / `NgsConn: NgsConn process exception, <msg>` | JNI 层异常 |
| ngs 循环 | 循环结果 | `NgsConn: ngs loop result <r>, <str>` | - | processLoop 返回 |

### 3.12.5 显示链路

| 业务 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|---------|------|
| 显示链路 | Surface 创建 | `RdpView: ===== surfaceCreated() =====` | - | `RdpView.java` |
| 显示链路 | Surface 变更 | `RdpView: ===== surfaceChanged() ===== : width <w> height <h>` | - | 分辨率/旋转 |
| 显示链路 | Surface 销毁 | `RdpView: ===== surfaceDestroyed() =====` | - | 退后台 |
| RdpView 连接 | 入口 | `RdpView: RdpView connect, timeout is <t>` | - | `RdpView.java` |
| RdpView 重连 | 入口 | `RdpView: RdpView reconnect, delay is <d>, timeout is <t>` | - | - |
| RdpView 断开 | 入口 | `RdpView: RdpView disconnect.` | - | - |
| ngs 分辨率 | 分辨率切换 | `NgsConn: dealSrapResolution, w:<w>, h:<h>` | - | srap 分辨率 |
| mmr 几何 | 几何更新 | `TsmfVChannel: updateGeometryInfo videoview left:<l> top:<t> right:<r> buttom:<b>` | `TsmfVChannel: updateGeometryInfo had no visiable rect.` | MMR 视频区域 |

### 3.12.6 键盘 / 鼠标输入

| 业务 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|---------|------|
| 键盘输入 | BACK 键未处理 | `RcNavActivity: onKeyDown unhandle KEYCODE_BACK` | - | `RcNavActivity.java` 资源页 |
| 输入检测 | 无输入超时启动 | `RdpView: startInputDetectTask NoInputTimeout:<t>` | `RdpView: startInputDetectTask return. NoInputTimeout:<t>` | 启动无输入检测 |
| 输入检测 | 无输入超时登出 | `RdpView: InputDetectTask NoInputTimeout, logout.` | - | 超时登出 |
| 鼠标输入 | 鼠标优化启用 | `MouseListener: enable mouse optimization` | - | `MouseListener.java` |
| 鼠标输入 | 中键补全 | `MouseListener: supplement mid key` | - | 三键鼠标模拟 |
| 鼠标输入 | 右键补全 | `MouseListener: supplement right key` | - | 右键模拟 |
| 鼠标输入 | 左键补全 | `MouseListener: supplement left key` | - | 左键模拟 |

> 说明：按键/滚轮/鼠标移动为高频事件，默认不打日志；关键节点集中在 BACK 键处理、鼠标按键补全与无输入超时检测。

### 3.12.7 音频播放 / 录音（sound / audin）

| 业务 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|---------|------|
| 音频播放 | 播放策略 | `RDPVisitor: plcSoundEnable: <x>, locSoundEnable: <y>` | - | 本地/远程播放开关 |
| 音频播放 | 打开延迟 | `SoundVChannel: snd player open delay=<d>` | - | `SoundVChannel.java` |
| 音频播放 | 格式设置 | `SoundVChannel: snd player2 formatType=<f>` | - | 采样格式 |
| 音频播放 | 未知类型 | - | `SoundVChannel: sound channel unkown type:<t>` | 异常类型 |
| 音频播放 | 启动 | `SoundPlayer: start sound player.` / `stop sound player.` | - | `SoundPlayer.java` |
| 音频播放 | 关闭 | `SoundPlayer: begin close player.` → `close player success.` | - | 关闭流程 |
| 音频录音 | 打开 | `AudinVChannel: audin open ..........` | - | `AudinVChannel.java` |
| 音频录音 | 格式 | `AudinVChannel: audin format type:<f>` | - | 采样格式 |
| 音频录音 | 未知消息 | - | `AudinVChannel: Audin channel unknown message:<t>` | 异常消息 |
| 音频录音 | 启动 | `AudinRecorder: start sound recorder.` / `stop sound recorder.` | - | `AudinRecorder.java` |
| 音频录音 | 退出 | `AudinRecorder: exit success.` | - | 录音线程退出 |

> android8 注意：Android 8.1 需运行时申请录音权限，缺失则 audin 通道不打开（导致录不了音）。

### 3.12.8 USB 映射（USBDeviceManager / USBDeviceVChannel）

| 业务 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|---------|------|
| USB 映射 | 设备列表刷新 | `USBDeviceManager: reflash usb device map.` | - | `USBDeviceManager.java` |
| USB 映射 | 注册广播 | `USBDeviceManager: register usb broadcast.` | `register usb broadcast, but context is null or disable usb map.` | 注册失败降级 |
| USB 映射 | 自动绑定 | `USBDeviceManager: auto bind usb device, session id is <id>` | `Disable, or the session is not remote app, or USB vchannel not ready.` | 仅远程应用自动绑定 |
| USB 映射 | 插入设备 | `USBDeviceManager: onInsertUSBDevice, rawValue is <v>` | `on insert usb device, rawValue is null.` | 插入处理 |
| USB 映射 | USB 禁用 | `USBDeviceManager: current setting, usb device unable.` | - | 策略禁用 |
| USB 通道 | 连接请求发送 | `USBDeviceVChannel: sendUSBDeviceConnReq, record deviceID <id>` | - | `USBDeviceVChannel.java` |
| USB 通道 | 连接响应 | `USBDeviceVChannel: onUSBDeviceRepConn, deviceID:<id>, size:<s>, status:<st>` | - | 远端响应 |
| USB 通道 | 心跳未连接 | - | `USBDeviceVChannel: current rdpConn status is unconnected.` | 心跳时连接已断 |
| USB 通道 | 心跳状态异常 | - | `current record status is not REMOTED.` / `current record is out of jni usb map.` / `current usb record has been close by remote system.` | 心跳异常 |
| USB 代理 | 连接响应 | `USBDeviceConnProxy: recvUSBDeviceRepConn, deviceID <id>, result <r>` | `do not find record by deviceID <id>` / `record status is not USB_STATUS_REMOTEING.` | `USBDeviceConnProxy.java` |
| USB 代理 | JNI 更新失败 | - | `USBDeviceConnProxy: JNI updata usb map fail.` | JNI 映射失败 |

### 3.12.9 MMR / REDU（虚拟打印）

| 业务 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|---------|------|
| MMR | 启动播放器 | `TsmfVChannel: startPlayer, ready to add the player<ins> to mTsmfPlayerMap` | `TsmfVChannel: startPlayer, player map contains the player <ins>`（重复） | `TsmfVChannel.java` |
| MMR | 添加视图失败 | - | `TsmfVChannel: startPlayer add video view failed.` | 视图添加失败 |
| MMR | 后端加载失败 | - | `TsmfVChannel: startPlayer, ntLoadBackendPlayer failed.` | 后端 player 加载失败 |
| MMR | 关闭播放器 | `TsmfVChannel: shutdownPlayer, ready to remove the player<ins> from mTsmfPlayerMap` | `shutdownPlayer, mTsmfPlayerMap do not contains the player <ins>` | 重复关闭 |
| 虚拟打印 | 写入 | `SerialPortDevice: RDP_EFS_MJ_WRITE length:<l> offset:<o> result:<r>` | - | `SerialPortDevice.java`（rdpdr） |
| 虚拟打印 | 读数据 | `SerialPortDevice: read data from serial:<hex>` | - | 读取数据 |
| 虚拟打印 | 缓冲区满 | `SerialPortDevice: avaliable data is larger than SerialBuffer` / `SerialBuffer is full` | - | 缓冲区告警 |
| REDU | 离线监听启用 | `ReduAgent: ReduAgent offline listen enabled` | `ReduAgent: set reduoff listen failed, enable:<e>` | `ReduAgent.java`（TCAgent） |
| REDU | 插件启动 | `ReduAgent: tcagent plugin start.` | `ReduAgent: tcagent plugin start failed.` | - |
| REDU-在线 | 分辨率更新 | `ReduOnlineSession: onUpdateResolution :<w>x<h>` | - | `ReduOnlineSession.java` |
| REDU-在线 | 课程信息 | `ReduOnlineSession: initCourceInfo :<period> <first> <next> <last> <msg>` | `ReduOnlineSession: initCourceInfo failed !` | 课程周期 |
| REDU-在线 | 电源广播 | `ReduOnlineSession: PowerBroadcastReceiver cmd:<cmd> id:<id> cur_id:<cur>` | `PowerBroadcastReceiver get rcId failed, cmd:<cmd> id:<id>` | 电源广播 |
| REDU-在线 | 关机中 | `ReduOnlineSession: vm is shutting down now` / `course rc is shutdowning, mIsEduShutdown:<b>` | - | 关机流程 |
| REDU-离线 | onOpenSuccess | `ReduOfflineSession: onOpenSuccess` | `ReduOfflineSession: onException` | `ReduOfflineSession.java` |
| REDU-离线 | 布局获取 | `ReduOfflineSession: redu offline session get redu view layout.id:<id>` | `get host OfflineReduFrameLayout id failed.` | 离线布局 |
| REDU 视图 | Surface 变更 | `ReduVideoView: surfaceChanged instance:<ins> width:<w> height:<h>` | - | `ReduVideoView.java` |

### 3.12.10 常见问题 → 目标日志快速定位表

| 问题现象 | 优先查看日志 / TAG | 关键字 |
|---------|-------------------|--------|
| 连不上 VDC / 反复重启 | logcat.txt（`TCAgentSocket`、`HelloRequest`） | `selectLineError`、`handShake with vdc server failed`、`TCCM_ERR_*` |
| 登录失败 / 认证异常 | logcat.txt（`Authentication` 系） | `Authentication cancel`、`Network exception.`、`usb key auth` |
| 资源列表为空 / PPTP 失败 | logcat.txt（`RcNavActivity`、`ResourceVisitor`） | `PPTP test error!`、`sbc nested logined` |
| 虚拟桌面黑屏 / 花屏 | logcat.txt（`RdpView`、`TgsConn`）+ dumpsys_SurfaceFlinger.txt | `surfaceCreated`、`surfaceChanged`、`rdpview`、`display` |
| 桌面打不开 / 断开异常 | logcat.txt（`RdpSession`、`RDPVisitor`） | `processDisconnected`、`Session disconnected by server`、`PDP_STATUS_VMP_MAINTANCE_MODE` |
| 远程应用（sbc1）异常 | logcat.txt（`NgsConn`、`NGS`） | `reconnect ngs reinit failed`、`tcp select failed`、`ngs loop result` |
| 会话反复重连/切换链路 | logcat.txt（`RdpSession`、`NgsConn`） | `switch links`、`don't switch links`、`eth0 reconnect timeout` |
| USB 设备映射不上 | logcat.txt（`USBDeviceManager`、`USBDeviceVChannel`、`USBDeviceConnProxy`） | `JNI updata usb map fail`、`auto bind usb device`、`onUSBDeviceRepConn` |
| 声音没声音 / 录不了音 | logcat.txt（`SoundVChannel`、`SoundPlayer`、`AudinVChannel`、`AudinRecorder`） | `sound channel unkown type`、`audin open`、`plcSoundEnable` |
| 视频重定向不播放（MMR） | logcat.txt（`TsmfVChannel`、`ReduVideoView`） | `ntLoadBackendPlayer failed`、`had no visiable rect`、`updateGeometryInfo` |
| 极域广播（REDU）异常 | logcat.txt（`ReduAgent`、`ReduOnlineSession`、`ReduOfflineSession`） | `tcagent plugin start failed`、`initCourceInfo failed`、`onException` |
| 升级失败 | last_log / last_log.* / last_install + logcat.txt | `TCCM_ERR_FILEERR`、`findUpdateInfo failed` |
| 无操作自动退出 | logcat.txt（`RdpView`、`RcNavActivity`） | `NoInputTimeout, logout.` |

## 4. 错误日志白名单

| 错误关键字/错误码 | 出现日志 | 原因说明 | 是否可忽略 |
|---|---|---|---|
| `socket begin to connect` 后连接失败立即重试 | logcat.txt | TCAgent/EasyConnect 启动初期或网络瞬断时连接重试告警，若后续连接成功可忽略 | 是 |
| 单次 HeartBeat 超时 | logcat.txt | tcmgr 长连接单次心跳超时后会自动重连，连续多次超时才视为掉线 | 是 |
| 单线路探测失败 | logcat.txt | 多线路选路场景下单条线路探测失败属正常切换流程，会切换到更快线路 | 是 |
| 5500 端口连接失败（sdt/udp 场景） | logcat.txt | 走 sdt(udp) 协议时不连接 5500 端口，此时 5500 探测失败属预期行为 | 是 |
| USB 设备未插入告警 | logcat.txt | USB 重定向/USB Key 认证场景下未检测到设备时的常规告警，待用户插入设备即可恢复 | 是 |
| 升级检查无新版本告警 | last_log | SangforUpdater 检查版本时服务器无新版本下发，属于正常无更新场景 | 是 |
| VPU 硬件编解码回退软解告警 | logcat.txt | 硬件解码不可用时回退软解，画面可能变卡但功能仍可用，非致命 | 是 |
| dumpsys 服务不可用告警 | dumpsys_*.txt | 某次 dumpsys 拉取时服务未注册/临时不可用，重试或忽略该项即可 | 是 |
| `redu send client info,len` | logcat.txt | redu发送用户信息 | 是 |
| `TGS_RENDER: native_window_buffer_alloc  alloc_from_surface` | logcat.txt | 创建本地窗口缓冲区 | 是 |
| `TGS_RENDER: native_renderer_restore_buffer` | logcat.txt | 重置本地窗口缓冲区 | 是 |
| `TGS     : parseedid_width_height: Partial Read` | logcat.txt | 从edid中读取宽高 | 是 |
| `SystemConfiguration: UsbInterruptNonCacheModeList is null in DeskPolicy` | logcat.txt | 用户策略没有UsbInterruptNonCacheModeList | 是 |
| `SystemConfiguration: NMSDBlackList is null in DeskPolicy` | logcat.txt | 用户策略没有NMSDBlackList | 是 |
| `SystemConfiguration: RestorePowerWakeupList is null in DeskPolicy` | logcat.txt | 用户策略没有RestorePowerWakeupList | 是 |
| `SystemConfiguration: SameModelPrinterList is null in DeskPolicy` | logcat.txt | 用户策略没有SameModelPrinterList | 是 |
| `SystemConfiguration: UsbRedirHCSelectList is null in DeskPolicy` | logcat.txt | 用户策略没有UsbRedirHCSelectList | 是 |
| `SystemConfiguration: BulkCacheList is null in DeskPolicy` | logcat.txt | 用户策略没有BulkCacheList | 是 |
| `SystemConfiguration: mCameraMap == null || mCameraMap.isEmpty()` | logcat.txt | mCameraMap为空 | 是 |
| `SystemConfiguration: java.lang.String cannot be cast to java.util.Map` | logcat.txt | mCameraMap转换失败 | 是 |
| `SystemConfiguration: CameraConfigList is null in DeskPolicy` | logcat.txt | 用户策略没有camera配置 | 是 |
| `restore power wakeup enable 1` | logcat.txt | 允许重置电源激活 | 是 |
| `set_sdcard_path sdcard_path:/mnt/sdcard/localCameraCfg.ini.` | logcat.txt | 设置本地的高拍仪配置文件 | 是 |
| `onQueryConfFinished, state:VDI_QUERY_STATE_OK, error:VDI_ERROR_SUCCESS` | logcat.txt | 获取虚拟机配置完成 | 是 |
| `TGS_CONN: tgs_dvc_register_listener` | logcat.txt | tgs动态通道注册 | 是 |
| `zrsoft listener init success.` | logcat.txt | tgs动态通道初始化成功 | 是 |
| `TGS_ZRSOFT: aec_zrsoft_init start end` | logcat.txt | 卓软插件初始化完成 | 是 |
| `ngs_set_sgax_graphic_caps: sgax_graphic = 0` | logcat.txt | 不是3d | 是 |
| `cache_mem: pool alloc failed, use system malloc` | logcat.txt | cache内存耗完，使用malloc申请内存 | 是 |

## 5. 分析工具（可选）

android8 瘦终端无独立分析工具，按本知识库 §3 关键日志 + §4 白名单人工分析即可。

> 排障取日志方法：通过 TCAgent "日志收集" 功能将上述目录打包后上传给 VDC 或导出到 USB 存储，取到 `logcat.txt` / `dmesg.txt` / `last_log` 后按 §2 TAG 过滤定位模块、按 §3 问题类别定位子章节、按 §4 白名单过滤误报。`dumpsys_SurfaceFlinger.txt` 是排查黑屏问题的关键文件。
