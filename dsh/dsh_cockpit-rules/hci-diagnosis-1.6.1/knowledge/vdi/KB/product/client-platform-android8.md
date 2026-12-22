# android8瘦终端知识库

> 本文档梳理了sangfor/apps目录下所有代码模块，包含动态库、静态库、可执行程序、APK应用及其功能点、核心数据流和技术栈。

## 项目简介

android8瘦终端是深信服桌面虚拟化（VDI）产品在 Android 8.1 瘦终端平台上的瘦客户端，采用 SPICE/NGS 协议实现远程桌面连接。项目采用 Java + C/C++ 混合开发，包含多个独立的 APK 模块和原生库，通过 AIDL/IPC（进程间通信）协作完成远程桌面、远程应用、USB重定向等核心功能。

## 关键事项
- 不支持双屏
- 不支持大于1920x1080的分辨率
- 不支持DP显示接口
- 仅支持3D有损，不支持3D无损和无损双流
- 不支持串口设备映射和并口设备映射，但支持使用usb转串口接头，让串口设备和并口设备走usb映射
- usb设备（包括键盘、鼠标）异常时，优先检查内核日志是否有相关的报错

## 模块列表

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|---------|---------|---------|------------|---------|
| TCAgent | TCAgent.apk | android4瘦终端 Agent 核心模块，负责与 VDC 控制器通信、会话管理、策略下发、插件管理、网络选路、redu代理等功能 | `<终端代码路径>/packages/apps/TCAgent` | logcat.txt |
| EasyConnect | EasyConnect.apk | android4瘦终端VDI客户端主入口，集成 登录认证、配置管理、资源列表显示、SPICE 协议、资源（远程桌面、远程应用、共享桌面、独享桌面）显示、资源会话管理、音频处理、USB 重定向、多媒体重定向、redu等功能 | `<终端代码路径>/packages/apps/EasyConnect` | logcat.txt |
| WiredService | WiredService.apk | 有线网络管理服务，提供以太网配置、WPA 认证、网络状态监听等功能 | `<终端代码路径>/packages/apps/WiredService` | logcat.txt |
| SangforWebView | SangforWebView.apk | Web 视图服务，基于 CrossWalk 提供 WebView 能力，支持远程应用 Web 界面展示 | `<终端代码路径>/packages/apps/SangforWebView` | logcat.txt |
| SangforConsle | SangforConsle.apk | 终端控制台应用，提供 Shell 命令执行、任务管理、用户交互等功能 | `<终端代码路径>/packages/apps/SangforConsle` | logcat.txt |
| SangforUpdater | SangforUpdater.apk | 系统升级模块，负责 OTA 升级、固件下载、安装包管理等功能 | `<终端代码路径>/packages/apps/SangforUpdater` | logcat.txt |
| FactoryReset | - | 系统恢复出厂设置，清除用户数据 | sangfor/apps/FactoryReset | recovery/log |

## 子模块列表

| 子模块名称 | 库名称 | 功能描述 | 源码路径 |
|--------|--------|----------|----------|
| tgs | libatgs | TGS协议库，基于SPICE 协议客户端实现，包含显示通道、输入通道、音频通道、USB 重定向、剪贴板等完整实现 | `<终端代码路径>/sangfor/apps/EasyConnect/jni/spice/src/` |
| ngs | libngs | NGS 协议库，基于 FreeRDP 实现 SRAP 远程应用协议，支持视频编码、网络连接 | `<终端代码路径>/sangfor/apps/EasyConnect/jni/cross-platform/ngs/libngs/` |
| sgax | libsgax | 是深信服的3D图像处理协议，对接3D虚拟机，处理远程桌面图像解码和Surface渲染 | `<终端代码路径>/sangfor/apps/EasyConnect/jni/sgax/` |
| aecbase | libaecbase | EasyConnect基础库，提供日志、锁、内存池、数据通道等基础功能 | `<终端代码路径>/sangfor/apps/EasyConnect/jni/common/` |
| angs | libangs | NGS协议调用库，支持RDP/NGS协议的远程连接 | `<终端代码路径>/sangfor/apps/EasyConnect/jni/rdp/` |
| sangforhal | libsangforhal | 硬件抽象层，封装MPP/RGA硬件编解码接口 | `<终端代码路径>/sangfor/apps/EasyConnect/jni/sangforhal/` |
| tgsdvc | libtgsdvc | TGS协议的DVC(动态虚拟通道)实现 | `<终端代码路径>/sangfor/apps/EasyConnect/jni/cross-platform/spice/libspice_dvc/` |
| tvcdr | libtvcdr | TGS协议的虚拟通道驱动重定向 | `<终端代码路径>/sangfor/apps/EasyConnect/jni/cross-platform/spice/libspice_nvc/rdpdr/` |
| tvcmmr | libtvcmmr | TGS协议的多媒体重定向(MMR)通道 | `<终端代码路径>/sangfor/apps/EasyConnect/jni/cross-platform/spice/libspice_nvc/mmr/tsmf/` |
| tvcmmfr | libtvcmmfr | TGS协议的多媒体文件重定向(MMFR)通道 | `<终端代码路径>/sangfor/apps/EasyConnect/jni/cross-platform/spice/libspice_nvc/mmfr/` |
| tgsmmrplayer | libtgsmmrplayer | TGS协议的MMR播放器 | `<终端代码路径>/sangfor/apps/EasyConnect/jni/cross-platform/spice/libspice_nvc/mmr/tsmf_player/` |
| tgsusbtray  | libtgsusbtray | TGS协议的USB设备托盘管理 | `<终端代码路径>/sangfor/apps/EasyConnect/jni/cross-platform/spice/libspice_nvc/usbtray/` |
| ssd_rk | libssd_rk | Rockchip硬件解码库 | `<终端代码路径>/sangfor/apps/EasyConnect/jni/spice/src/` |
| netdetect | libnetdetect | 网络检测库 | `<终端代码路径>/sangfor/apps/EasyConnect/jni/spice/src/plugins/netdetect/` |
| rvlprinter | librvlprinter | 打印机重定向库 | `<终端代码路径>/sangfor/apps/EasyConnect/jni/cross-platform/spice/librvlprinter/` |
| usbkey | libusbkey | USB Key认证库 | `<终端代码路径>/sangfor/apps/EasyConnect/jni/common/usb_key/` |
| autotest | libautotest | 自动化测试库 | `<终端代码路径>/sangfor/apps/EasyConnect/jni/autotest/server/` |
| mmrplayer | MMR播放器核心 | sangfor/apps/EasyConnect/jni/cross-platform/ngs/libnvc/mmr/tsmf_player/ |
| redu_agent | libredu_agent | 离线教育（极域广播、卓软教学）代理库 | `<终端代码路径>/sangfor/apps/TCAgent/jni/redu_agent/` |
| redu | libredu | Redu 插件核心库，提供视频解码（VPU/FFmpeg）、音频处理（ALSA/OpenSLES）、网络传输、RTP 协议、渲染（RGA）等 | `<终端代码路径>/sangfor/apps/EasyConnect/jni/redu` |
| wirednative | libwirednative | 有线网络Native库 | `<终端代码路径>/sangfor/apps/WiredService/jni/wpa/` |
| tcagent | libtcagent | TCAgent Native库 | `<终端代码路径>/sangfor/apps/TCAgent/jni/` |
| consle | libconsle | 控制台Native库 | `<终端代码路径>/sangfor/apps/SangforConsle/jni/libconsle/` |
| nvcaudin | libnvcaudin | NGS协议的音频输入通道 | `<终端代码路径>/sangfor/apps/EasyConnect/jni/cross-platform/ngs/libnvc/audin/` |
| nvcclip | libnvcclip | NGS协议的剪切板通道 | `<终端代码路径>/sangfor/apps/EasyConnect/jni/cross-platform/ngs/libnvc/rdpclip/` |
| nvcdr | libnvcdr | NGS协议的驱动重定向 | `<终端代码路径>/sangfor/apps/EasyConnect/jni/cross-platform/ngs/libnvc/rdpdr/` |
| nvcmmr | libnvcmmr | NGS协议的MMR通道 | `<终端代码路径>/sangfor/apps/EasyConnect/jni/cross-platform/ngs/libnvc/mmr/tsmf/` |
| nvcmmfr | libnvcmmfr | NGS协议的MMFR通道 | `<终端代码路径>/sangfor/apps/EasyConnect/jni/cross-platform/ngs/libnvc/mmfr/` |
| nvcsnd | libnvcsnd | NGS协议的音频播放通道 | `<终端代码路径>/sangfor/apps/EasyConnect/jni/cross-platform/ngs/libnvc/rdpsnd/` |
| mix264clnt | libmix264clnt | TGS协议的HEDC显示协议客户端，负责H.264 解码、plz解码、图像缓冲管理，客户端（mix264） | `<终端代码路径>/sangfor/system/mix264_clnt/` |
| h264render | libh264render | TGS协议的HEDC显示协议下的图像渲染| `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/contrib/android/h264/` |
| tokenbucket | libtokenbucket | TGS协议的令牌桶限流库 | `<终端代码路径>/sangfor/system/token_bucket/` |
| ffmpeg-sf | libffmpeg-sf | FFmpeg 音视频解码库 | `<终端代码路径>/sangfor/system/ffmpeg-4.2.2/` |

## 功能列表

### TCAgent 核心功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|---------|---------|---------|
| 主题管理 | TCAgent | 主题内容包含客户端名称、背景、logo图标、壁纸、开机动画等数据，其根据本地主题的md5和主题商城上的md5对比，检查是否需要更新，如果需要更新则向vdc请求下载主题文件 | 无 |
| 终端信息上报 | TCAgent | 上报终端ID、MAC地址、IP地址、终端名称、sn码等设备信息给VDC | 无 |
| 配置同步 | TCAgent | 从VDC获取终端配置参数，包括网络配置、主题配置等 | 无 |
| 上电自启 | TCAgent | 从vdc获取上电自启配置，设置上电自启，上电时终端自动开机，依赖终端的MCU芯片对该功能的支持；如果终端放电不完整，可能无法自动开机，一般需要关机一端时间（>30秒）后才生效 | 无 |
| 网络唤醒 | TCAgent | vdc控制台通过发送特殊的网络包给终端，终端网卡收到该格式的网络数据包后，触发开机启动，需要网卡支持该功能 | 无 |
| 定时开关机 | TCAgent | 从vdc获取定时开关机的配置，设置rtc开关机计划，终端根据时间计划表进行开机或者关机 | 无 |
| 双网切换 | TCAgent | 双网盒子网络切换，盒子仅有一个网卡，通过切换开关，切换到不同网络上;网卡配置跟着切换开关走 | 无 |
| 网络管理 | TCAgent | 管理以太网/WiFi/双网卡网络类型切换和配置 | 无 |
| 分辨率设置 | TCAgent | 根据VDC配置设置终端显示分辨率 | 无 |
| 远程命令执行 | TCAgent | 接收VDC下发的远程命令并执行，如重启、关机、恢复出厂、分辨率设置等 | 无 |
| 屏幕锁定 | TCAgent | 提供屏幕锁定功能，支持密码保护 | 无 |
| 音量增益设置 | TCAgent | 支持设置系统音量增益 | 无 |
| 日志收集 | TCAgent | 日志收集、压缩、并上传给vdc或者导出到usb存储 | 无 |
| tcmgr长连接 | TCAgent | 维护终端在线状态，与VDC服务器保持心跳通信，定时发送HeartBeat消息 | 无 |
| timequery长连接 | TCAgent | 维护用户在线状态、更新超时时间、vdc主机切换时更新session等 | 无 |
| ip冲突检查 | TCAgent | 检查本地ip是否有冲突 | 无 |
| 终端认证 | TCAgent | vdc开启终端认证后，终端开机则直接登录认证，并进入资源列表页面 | EasyConnect |
| 选路 | TCAgent | 分为单线路选路和多线路选路，多线路选路一般是使用最快的连接路 | 无 |
| 启动客户端 | TCAgent | 自动拉起vdi客户端（EasyConnect） | 无 |
| 极域广播代理 | TCAgentPlugin | 接收极域教学软件抓图的组播消息，并通过组播发送给其它终端 | 无 |
| 课程切换 | TCAgentPlugin | 处理极域教学软件的课程切换命令，支持虚拟机切换/重启/关机 | EasyConnect |

### EasyConnect 核心功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|---------|---------|---------|
| 认证管理 | 多种认证方式支持（证书、密码、Google、twf 等） | CertAuth/GoogleAuth | - |
| 用户配置请求 | EasyConnect | 认证成功后请求，请求用户相关的配置，访问conf.csp | 无 |
| 资源列表请求 | EasyConnect | 认证成功后请求，请求用户相关的资源列表，访问rclist.csp | 无 |
| 资源策略请求 | EasyConnect | 打开资源时，向vdc请求虚拟机的状态和策略，如果虚拟机是关机状态，会出发虚拟机开机，开机完成后，会返回虚拟机的策略 | 无 |
| 注销登录 | EasyConnect | 认证成功后请求，向vdc发送logout.csp请求注销用户登录，并通知tcagent停止timeqry | TCAgent |
| 会话管理 | EasyConnect  | 管理独享桌面、sbc1远程应用、远程桌面、共享桌面会话的创建、连接、断开 |  无 |
| ngs协议 | EasyConnect | 基于freerdp开源工程上封装的rdp客户端，支持远程应用（sbc1）、共享桌面、远程桌面资源 | 无 |
| tgs协议 | EasyConnect | 基于spice开源工程上封装的spice客户端，支持对接windows虚拟机、linux虚拟机资源 | 无 |
| 自助服务 | EasyConnect | 通过webview访问vdc的自助运维页面，用户可以自助扩容和自助运维 | 无 |
| 快照恢复 | EasyConnect | 支持虚拟机快照恢复功能 | 无 |
| 关闭电源 | EasyConnect | 支持用户自助重启虚拟机 | 无 |
| 重启电源 | EasyConnect | 支持用户自助关闭虚拟机 | 无 |
| 关机一体化 | EasyConnect | 接收vdc的关机一体化配置，如果虚拟机关机，则终端也关机 | 无 |
| 水印显示 | EasyConnect | 在远程桌面显示用户水印信息，用于安全审计，水印策略由vdc下发，水印内容支持显示用户名、时间等信息 | 无 |
| 断线重连 | EasyConnect | 网络断开后自动重连虚拟机，保持会话状态 | RdpSession |
| 网络状态监控 | EasyConnect | 监控网络延迟、带宽等状态，走tcp网络时，连接hci服务器的5500端口，进行网络探测，如果5500端口没有开启，可能导致网络延时一直大于1999ms；走sdt（udp）网络协议时，不需要连接5500端口，在udp的ack包中带有延时信息 | 无 |
| 键盘输入 | EasyConnect | 终端监听键盘输入，并把其转为scancode发送给qemu进程，qemu进程通过模拟键盘把按键对应的中断发送给虚拟机的键盘设备 | qemu、vDeskAgent |
| 鼠标输入 | EasyConnect | 终端监听鼠标事件，并发送给qemu，qemu再转发给虚拟机agent | 无 |
| 画面显示 | EasyConnect | 渲染虚拟机的画面，使用SurfaceView（rdpview）异步渲染，提供渲染效率 | 无 |
| 光标同步 | EasyConnect | 处理来自虚拟机的光标消息，并把光标形状设置给终端系统 | 无 |
| CAD光标 | EasyConnect | 处理来自虚拟机的CAD光标消息，并把光标形状设置给终端系统 | 无 |
| 音频播放 | EasyConnect | 处理来自虚拟机的音频数据，并调用alsa或者OpenSLES播放，当前仅支持44100Hz的采样率、仅支持双通道 | 无 |
| 音频录制 | EasyConnect | 抓取本地录音数据，通过44100进行采样编码，并发送给qemu | 无 |
| 分辨率同步 | EasyConnect | 终端和虚拟机的分辨率同步，接入虚拟机时，把本地当前分辨率和分辨率列表发送给虚拟机，虚拟机设置为终端的分辨率；使用过程中，修改虚拟机分辨率时，把虚拟机分辨率同步到终端，终端修改分辨率 | 无 |
| 图像解码 | EasyConnect | 对qemu编码后的图像数据进行解码，当前支持调用vpu进行jpeg、h264硬件解码 | 无 |
| 高拍仪优化 | EasyConnect | 终端对uvc摄像头的图像帧进行重新编码采样，降少网络带宽消耗；qemu再解码还原会原来的图像。终端当前支持调用vpu进行jpeg、h264硬件编码 | 无 |
| usb重定向 | EasyConnect | usb设备映射，通过libusb把本地的usb映射到qemu，把usb数据包传递给qemu | 无 |
| 单点登录（SSO） | EasyConnect | 根据vdc的配置，直接自动登陆虚拟机资源，不需要虚拟机再输入账号登陆 | 无 |
| 视频重定向 | EasyConnect | 把虚拟机使用暴风5播放器或media player播放的视频流重定向到终端来解码播放，虚拟机不需要解码和渲染 | 无 |
| H5视频重定向 | EasyConnect | 把chrome浏览器播放的视频流重定向到终端来解码播放，虚拟机不需要解码和渲染 | 无 |
| 极域广播 | EasyConnect | 支持在线广播、代理广播和离线广播三种模式，在线广播是指虚拟机 | EasyConnectPlugin |
| 导航栏 | EasyConnect | 悬浮在虚拟机会话窗口上的工具栏，是外设管理、网络状态、自助服务的的ui入口 | 无 |
| 网络状态 | EasyConnect | tcp协议下，连接服务的5500端口，通过tcp来探测网络延时情况；sdt协议下，通过ack包来探测延时情况 | 无 |
| 数据加密 | EasyConnect | 对传输数据进行AEC加密、解密 | 无 |
| 流量限速 | EasyConnect | 对通道的带宽进行流量进行限制，避免占用过多的网络资源，根据vdc下发的策略开启。其主要包括：usb流控、剪贴板流控、磁盘映射流控、会话总流控 | 无 |
| AD代理 | EasyConnect | 通过sangfor 的负载均衡设备（AD）对终端与qemu之间的网络数据进行中转,即客户先把数据发送给AD，AD再把数据转发给资源服务器（） | 无 |
| vdc代理 | EasyConnect | 通过VDC对终端与qemu之间的网络数据进行中转 | 无 |
| SDT | EasyConnect | 基于udp实现的可靠网络传输，如果环境有拦截udp、SRT网络数据包设备，可能导致连接虚拟机失败或者频繁触发重连 | SDT |
| sgax | EasyConnect | 3D虚拟机的sgax协议，连接的服务器的8888端口，使用SurfaceView（sgaxview）异步渲染，提供渲染效率，当前仅支持全屏的h264流，有损压缩；如果 | 无 |
| hedc | EasyConnect | 2D虚拟机的图像编码协议，也称mix264，支持h264/h265编码、智能帧埪、流控，支持sdt传输 | 无 |
| srap | EasyConnect | 2D虚拟机的图像编码协议，支持jpeg编码，不支持h264/h265编码，不支持sdt传输| 无 |

### WiredService 功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|---------|---------|---------|
| 以太网配置 | WiredManager | 有线网卡 IP/DNS 配置，支持静态/DHCP | libwiredservice |
| WPA 认证 | wpa_supplicant | 802.1X 认证支持，支持 PEAP/TTLS | 无 |
| 网络状态监听 | EthernetStateReceiver | 监听网络连接状态变化，广播通知 | 无 |
| IPv6 支持 | WiredManager | IPv6 地址配置和管理 | 无 |

### SangforWebView 功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|---------|---------|---------|
| WebView 渲染 | XWalkViewContainer | CrossWalk WebView 渲染，支持 HTML5 | libxwalkcore |
| 输入法支持 | InputMethodHelper | 输入法事件处理，支持中文输入 | 无 |
| 资源监听 | XWalkResourceListener | 页面资源加载监听 | 无 |
| 进度显示 | PageProgressView | 页面加载进度显示 | 无 |

### SangforConsle 功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|---------|---------|---------|
| Shell 命令执行 | ConsleService | 执行 Shell 命令并返回结果，支持异步回调 | libconsle |
| 任务清理 | TaskCleaner | 清理后台进程 | 无 |
| 悬浮窗管理 | FloatViewManager | 悬浮窗显示和管理 | 无 |
| 崩溃捕获 | coffeecatch | Native 崩溃捕获和堆栈解析 | libconsle |

### SangforUpdater 功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|---------|---------|---------|
| 固件下载 | Downloader | HTTP 下载固件包，支持断点续传 | libsangforupdater_jni |
| 升级安装 | SfUpdaterService | 执行系统升级安装，支持 Recovery 模式 | 无 |
| 下载通知 | DownloadNoticeActivity | 显示下载进度通知 | 无 |
| 文件扫描 | FileScaner | 扫描本地升级包 | 无 |

### FactoryReset 功能点

| 功能名称 | 功能描述 | 实现位置 |
|---------|---------|---------|
| 恢复出厂 | 恢复出厂设置 | src/com/sangfor/factoryreset/MainActivity.java |
| 广播接收 | 接收恢复出厂广播 | src/com/sangfor/factoryreset/FactoryResetReceiver.java |

## 核心数据流

### 1. VDC连接建立流程

```
TCAgent启动 → TCAgentService::onCreate()启动服务
    → TCAgentSocket::connectToVdc(vdiAddress)建立与VDC的连接
        ├─ DNS域名解析: FormatTransfer.getAllIpsFromDomain(host) → 获取IP列表
        ├─ TCP连接: Socket.connect(InetSocketAddress(hostService, port))
        ├─ 伪TLS握手: TCProtocol.handShakeWithService(mSocket)
        │   ├─ 发送 ClientHello (TccmClient_FixHeader_V3, 含时间戳+随机数SessionID)
        │   ├─ 接收 ServerHello (TccmServer_FixHeader_V3, 含服务端随机数A)
        │   ├─ 校验SessionID一致性
        │   ├─ 发送 ClientAck (含随机数B)
        │   └─ 生成RC4密钥: MD5(随机数A XOR 随机数B) → mKey
        ├─ 设置VDC地址到系统属性 (WiFi/以太网分别保存)
        ├─ 设置自定义MTU值
        └─ 等待Hello协商结果 (mHelloResult, 超时30s)
    → RecvThread::接收VDC消息循环
        ├─ 接收16字节消息头 (TCAgentMessage, 含version/cmd/length)
        ├─ 根据cmd类型分发处理 (Hello/Logon/Logoff/Heartbeat等)
        └─ SendThreadHandler::发送请求和心跳
    → 连接成功 → 发送MSG_CONNECT_SUCCESS
    → 连接失败 → reconnectToVdi()延迟重连
```

**关键组件**:
- `TCAgentService`: 终端Agent服务，管理VDC连接生命周期
- `TCAgentSocket`: VDC Socket连接管理，单例模式，负责TCP连接和伪TLS握手
- `TCProtocol`: TCCM协议定义，包含伪TLS握手流程、RC4密钥协商
- `RecvThread`: 消息接收线程，解析TCAgentMessage协议头
- `SendThreadHandler`: 消息发送线程，处理请求发送和心跳保活
- `LineHandler`: 多线路选择，支持域名选路

---

### 2. 用户登录认证流程

```
用户输入用户名/密码 → TCAgentService::发送TerminalLogonRequest
    → TCAgentSocket::connectToVdi(vdiAddress, true) 第二步认证
    → SendThreadHandler::发送Logon请求
        ├─ TerminalLogonRequest:封装用户名/密码/终端信息
        ├─ 密码RC4加密:使用mKey对密码进行RC4加密
        └─ 发送TCCM_LOGON命令
    → VDC返回LogonReply
        ├─ TCCM_ERR_NONE(0): 登录成功
        ├─ TCCM_ERR_PWD(8): 密码错误 → 弹出密码输入框
        ├─ TCCM_ERR_DENY(7): 拒绝接入
        ├─ TCCM_ERR_MAXTC(9): 达到最大TC用户数
        └─ TCCM_ERR_ONLINE(11): 该TC已经在线
    → 登录成功后:
        ├─ GetConfRequest::获取终端配置 (VDC地址/分辨率/壁纸等)
        ├─ GetAuthKeyRequest::获取免认证Key (SSO场景)
        ├─ HeartBeatRequest::启动心跳保活 (30s间隔)
        └─ NetStatusLogRequest::上报网络状态日志

EasyConnect侧认证:
    → SvpnActivity/AuthActivity: VDC登录
    → ConnectActivity: 连接VDC获取资源
    → TsComm::queryConf(): 通过VDC TsManager查询资源配置
        ├─ TsCommVDI40: 虚拟桌面资源查询
        ├─ TsCommPower: 电源操作查询
        ├─ TsCommDkey: USB Key查询
        └─ TsCommSnapshot: 快照查询
```

**关键组件**:
- `TerminalLogonRequest/LogonReply`: TCAgent登录协议消息
- `TCProtocol.mKey`: RC4加密密钥，用于密码加密传输
- `SvpnActivity/AuthActivity`: EasyConnect VPN认证界面
- `TsComm/TsCommVDI40`: 资源配置查询，通过VDC TsManager通信
- `GetAuthKeyRequest/Reply`: SSO免认证Key获取

---

### 3. 用户注销流程

```
TCAgent侧注销:
    → TCAgentService::发送LogoffRequest
        ├─ LogoffRequest:封装注销请求 (TCCM_LOGOFF)
        ├─ LogoffReply:返回注销结果
        │   ├─ TCCM_ERR_NONE: 注销成功
        │   └─ TCCM_ERR_LOGOUT: 注销失败
        ├─ 清除VDC连接信息 (VDC地址/twfid)
        ├─ 停止心跳发送
        └─ 关闭Socket连接 → TCAgentSocket.close()

EasyConnect侧注销:
    → RdpManager::注销会话
        ├─ 关闭所有活跃会话: mSessionMap遍历
        ├─ 每个RdpSession::关闭连接
        │   ├─ TgsConn::disconnect() → tgsInstance.disconnect()
        │   ├─ 关闭各虚拟通道 (SoundPlayer/USB/Clipboard等)
        │   └─ tgsInstance.destroy() → 释放JNI资源
        ├─ 清理会话缓存
        └─ 回到资源选择界面

VDI电源操作注销:
    → TsCommPower: 发送VM关机/重启命令
        ├─ TCMG_SETTING_OPT_SHUTDOWN(2): 关闭终端
        ├─ TCMG_SETTING_OPT_SHUTDOWN_AND_VDESK(3): 关闭终端和虚拟桌面
        └─ TCMG_SETTING_OPT_RESTART(8): 重启终端
```

**关键组件**:
- `LogoffRequest/LogoffReply`: TCAgent注销协议
- `RdpManager`: 会话管理器，管理RdpSession生命周期
- `TgsConn::disconnect()`: tgs协议断开连接
- `TsCommPower`: VM电源操作通信

---

### 4. 访问虚拟机（独享桌面）资源流程

```
用户选择资源 → RdpManager::startApp(bundle)
    → RdpManager::queryVDeskConf(bundle):查询虚拟桌面配置
    → TsComm.queryConf(bundle):按资源类型分发
        ├─ rcType == RDP_RC_TYPE_VIRTUALDESK → TsCommVDI40::queryRcConf()
        ├─ rcType == RDP_RC_TYPE_VD_POWER → TsCommPower::queryRcConf()
        ├─ rcType == RDP_RC_TYPE_DKEY → TsCommDkey::queryRcConf()
        └─ rcType == RDP_RC_TYPE_VD_SNAPSHOT → TsCommSnapshot::queryRcConf()

TsCommVDI40::查询配置详细流程:
    → QueryTask::run() (新线程执行)
        ├─ connect(): TCP连接VDC (tcp.connectEx(vpnAddress))
        ├─ handshake(): 与VDC TsManager握手 (RC4密钥协商)
        ├─ sendConfQuery(): 发送CM_MSG_QUERY_RES
        │   ├─ VPN_SSL_HEADER + VDI_HEADER + 查询数据
        │   ├─ 包含: resourceId + twfid + needStart标志
        │   └─ RC4加密数据
        ├─ recvConfReply(): 接收配置应答
        │   ├─ 解析XML格式资源配置
        │   ├─ 提取: spice_host, spice_port, spice_password, ticket
        │   ├─ 提取: 分辨率, 显卡类型(2D/3D), 磁盘映射权限
        │   ├─ 提取: Flash重定向策略, 水印配置
        │   └─ 提取: USB映射策略, 音视频重定向策略
        └─ notifyQueryFinished(): 通知UI配置获取完成

获取配置成功后:
    → RdpManager::startVDesk(bundle)
        ├─ 创建RdpSession
        ├─ TgsConn::new(SurfaceHolder, bundle, service, listener)
        │   ├─ TgsInstance::new(TgsConn) → tgsInit() JNI初始化
        │   ├─ 初始化通道: FileSystemVChannel, TsmfVChannel, MmfrVChannel
        │   ├─ 初始化通道: UsbTrayVChannel, DkeyVChannel
        │   └─ 创建消息处理线程 (TgsConnHandler)
        ├─ TgsConn::connect(): 启动连接线程
        │   ├─ TgsInstance::connect(timeout) → tgsConnect() JNI
        │   ├─ 建立SPICE main通道TCP连接
        │   ├─ 协商显示参数(分辨率/编码格式)
        │   └─ 启动各虚拟通道
        └─ RdpViewActivity::显示远程桌面
```

**关键组件**:
- `RdpManager`: 远程桌面/应用会话管理器，单例
- `TsCommVDI40`: VDI 4.0协议资源查询，继承TsCommVDI40Base
- `TgsConn`: tgs协议连接器，管理SPICE/tgs会话
- `TgsInstance`: tgs协议JNI封装层，连接/断开/输入/渲染
- `TsComm::QueryTask`: 资源查询异步任务（新线程执行socket通信）

---

### 5. 音频播放流程

```
VM内音频输出 → spice-server音频通道
    → tgs(JNI层)::spice音频通道接收音频数据
    → SoundVChannel::接收SPICE音频消息
        ├─ 音频格式协商: setFormat(format, formatData)
        │   ├─ 支持格式: PCM S16/AC3/ALAW等
        │   └─ 格式切换时停止当前播放
        ├─ 音量控制: setVolume(volume)
        └─ 播放控制: startPlayer()/stopPlayer()

SoundPlayer::音频播放核心:
    → startPlayer(delay): 启动播放器
        ├─ 创建HandlerThread: "rdpsnd [@%h]"
        ├─ SoundHandle::处理播放消息
        └─ 消息驱动: OPEN → PLAY → STOP/CLOSE
    → SoundHandle::播放循环
        ├─ RDP_SOUND_PLAYER_MSG_OPEN: 初始化AudioTrack
        │   ├─ 根据格式参数创建AudioTrack
        │   └─ 配置采样率/通道/缓冲区
        ├─ RDP_SOUND_PLAYER_MSG_PLAY: 音频数据写入AudioTrack
        │   ├─ 从SoundVChannel读取PCM数据
        │   └─ AudioTrack.write() 播放
        ├─ RDP_SOUND_PLAYER_MSG_VOLUME: 音量调节
        ├─ RDP_SOUND_PLAYER_MSG_ACTIVE: 激活播放(前台切换)
        ├─ RDP_SOUND_PLAYER_MSG_DEACTIVE: 暂停播放(后台切换)
        └─ RDP_SOUND_PLAYER_MSG_CLOSE: 关闭播放器
            ├─ 释放AudioTrack资源
            └─ 等待HandlerThread退出
```

**关键组件**:
- `SoundVChannel`: 音频虚拟通道，接收SPICE音频消息
- `SoundPlayer`: 音频播放控制器，管理播放状态和生命周期
- `SoundHandle`: 音频播放Handler，处理播放消息循环
- `Android AudioTrack`: 底层音频输出设备

---

### 6. 音频录音流程

```
Android麦克风 → AudinManager::录音管理
    → openRecorder(): 开启录音
        ├─ initAudinDevice(): 初始化录音参数
        │   ├─ WAVE_FORMAT_MS_ALAW: 8000Hz/单声道
        │   ├─ WAVE_FORMAT_MS_PCM: 44100Hz/立体声
        │   ├─ WAVE_FORMAT_MS_ADPCM: 22050Hz/单声道
        │   └─ WAVE_FORMAT_IMA_ADPCM: 11025Hz/单声道
        ├─ 创建AudioRecord: 采样率/通道/缓冲区
        └─ 开启录音线程: "record_thread"
    → recording(): 录音循环
        ├─ AudioRecord.read(): 读取声卡PCM数据
        ├─ doWithAudinData(): 分发音频数据到活跃会话
        │   ├─ RECORD_OK: 正常录音 → recorder.onCallBack(data, len)
        │   └─ RECORD_PAUSE: 暂停录音 → fillZeroPacket(发送零数据)
        └─ 录音停止: mRecording=false → AudioTrack.stop()/release()

AudinVChannel::录音通道:
    → 注册/注销录音器
        ├─ registerRecorder(recorder): 注册并开启录音
        ├─ unregisterRecorder(recorder): 注销并关闭录音
        ├─ changeFormat(recorder, format): 切换录音格式
        └─ pauseRecorder(recorder): 暂停录音(发送零数据)

AudinRecorder::录音回调:
    → onCallBack(packageData, len): 接收录音数据
    → 封装为SPICE录音通道数据
    → TgsInstance::sendVCPacket() → 发送到spice-server
    → spice-server → 转发到VM虚拟声卡
```

**关键组件**:
- `AudinManager`: 录音管理器，单例模式，管理AudioRecord设备
- `AudinVChannel`: 录音虚拟通道，SPICE audin通道
- `AudinRecorder`: 录音回调接口，会话注册录音器
- `AudinHandle`: 录音数据处理Handler
- `Android AudioRecord`: 底层录音设备

---

### 7. 多显示器支持流程

```
VM多显示器配置变更 → QXL驱动/spice-server通知
    → tgs(JNI层)::接收monitors_config消息
    → TgsConn::TGS_MSG_DISP_POS_CHANGED(10): 双屏设置通知
        ├─ 解析显示器数量和位置
        ├─ 计算显示器布局
        └─ 通知上层更新SurfaceView

TCAgent侧显示器管理:
    → DisplayManager: 获取物理显示器信息
        ├─ 获取显示器数量
        ├─ 获取每个显示器的分辨率
        └─ 设置多显示器布局
    → DrmDisplaySettingVdi: DRM显示设置
        ├─ 设置主显示器
        └─ 配置显示器输出

TgsInstance::显示器控制:
    → notifySurfaceCreated(surface, screenWidth, screenHeight): 创建渲染Surface
    → notifySurfaceChanged(screenWidth, screenHeight): Surface尺寸变化
    → notifySurfaceDestroyed(): Surface销毁
    → requestResolution(width, height): 请求切换分辨率
    → resizeWindow(bmp, width, height): 调整渲染窗口大小
```

**关键组件**:
- `TgsConn::TGS_MSG_DISP_POS_CHANGED`: 双屏设置消息
- `DisplayManager`: 物理显示器信息管理
- `DrmDisplaySettingVdi`: DRM显示设置接口
- `TgsInstance`: Surface生命周期管理(JNI)
- `RdpViewActivity`: 远程桌面Activity，管理SurfaceView

---

### 8. 2D虚拟机画面处理流程

```
VM 2D渲染 → QXL驱动提交绘图命令
    → spice-server display-channel处理QXL命令
    → tgs(JNI层)::spice_display_channel接收2D图像数据
        ├─ 编码格式: LZ/GLZ/QUIC/OFF
        ├─ 增量更新: 只传输变化区域
        └─ 图像缓存: pixmap_cache减少重复传输

客户端解码渲染:
    → tgs(JNI层)解码
        ├─ spice-gtk decode-glz.c: GLZ解码
        ├─ spice-gtk decode-zlib.c: ZLIB解码
        └─ spice-gtk spice-widget-cairo.c: Cairo软件渲染
    → sgax(JNI层)渲染
        ├─ sgax-surface-bitblt.cpp: Surface位块传输渲染
        │   ├─ 解码后图像数据 → Surface渲染
        │   ├─ 支持脏区域更新
        │   └─ 支持双缓冲
        ├─ sgax-presentation.c: 图像呈现控制
        │   ├─ 帧率控制
        │   └─ VSync同步
        └─ sgax-control.c: sgax控制流管理
    → Android SurfaceView显示

TgsInstance::2D渲染接口:
    → mainLoop(mInstance): 主循环，驱动网络IO和渲染
    → forceRender(mInstance): 强制刷新渲染
    → resizeWindow(mInstance, bmp, width, height): 调整渲染尺寸
```

**关键组件**:
- `tgs(JNI)`: 基于spice封装的深信服桌面云第三代协议
- `sgax-surface-bitblt.cpp`: Surface位块传输渲染
- `sgax-presentation.c`: 帧呈现和VSync控制
- `spice-gtk/decode-glz.c`: GLZ图像解码
- `spice-gtk/decode-zlib.c`: ZLIB图像解码
- `spice-gtk/spice-widget-cairo.c`: Cairo软件渲染

---

### 9. 3D虚拟机画面处理流程

```
VM 3D渲染 → GPU驱动(VGPUProxy)渲染帧
    → spice-server SRAP/HEDC处理3D帧
        ├─ H.264编码: mix264_worker
        ├─ 帧率控制: frc.cpp
        └─ 发送SPICE_MSG_DISPLAY_STREAM_DATA
    → tgs(JNI层)::接收3D帧流

客户端3D解码渲染:
    → tgs(JNI层) → H.264解码
        ├─ sangforhal/hw_dec_mgr.cpp: 硬件解码管理器
        │   ├─ MediaCodec H.264解码
        │   ├─ 解码输出YUV/RGB
        │   └─ 硬件加速(芯片解码器)
        ├─ sangforhal/hw_mem_mgr.cpp: 解码内存管理
        │   ├─ 分配解码缓冲区
        │   └─ 内存池管理
        └─ sangforhal/hw_cp_mgr.cpp: 图像后处理
            ├─ YUV→RGB转换
            └─ 图像合并/缩放

sgax 3D渲染:
    → sgax-presentation.c: 3D帧呈现
    → sgax-control.c: 3D渲染控制
    → sgax-state.c: sgax状态管理(SGAX1.0/2.0)
    → sgax-nativewindow-utils.c: Native窗口工具

SGAX授权:
    → TgsConn::TGS_MSG_AGENT_STATE_SGAX_AUTH_FAIL(13): sgax认证失败
    → TgsConn::TGS_MSG_AGENT_STATE_SGAX_AUTH_SUCCESS(14): sgax认证成功
    → TgsConn::TGS_MSG_AGENT_DESTROY_SGAX(16): 销毁sgax1.0实例
    → SgaxView: sgax渲染视图组件
```

**关键组件**:
- `sangforhal/hw_dec_mgr.cpp`: 硬件H.264解码管理器
- `sangforhal/hw_mem_mgr.cpp`: 解码内存池管理
- `sangforhal/hw_cp_mgr.cpp`: 图像后处理管理器
- `sgax-presentation.c`: 3D帧呈现控制
- `sgax-control.c`: sgax渲染控制
- `sgax-state.c`: SGAX状态管理
- `SgaxView`: Android侧sgax渲染视图

---

### 10. 鼠标输入事件处理流程

```
Android触摸/鼠标事件 → RdpViewActivity/RdpView捕获
    → MotionEvent事件分发
        ├─ ACTION_DOWN/ACTION_MOVE/ACTION_UP
        └─ 坐标转换: 屏幕坐标 → 虚拟机坐标
    → TgsInstance::sendMouseEvent(x, y, pointerMask)
        ├─ TGS_MOUSE_BUTTON_MOVE(0): 鼠标移动
        ├─ TGS_MOUSE_BUTTON_LEFT(1): 左键
        ├─ TGS_MOUSE_BUTTON_MIDDLE(2): 中键
        ├─ TGS_MOUSE_BUTTON_RIGHT(3): 右键
        ├─ TGS_MOUSE_BUTTON_UP(4): 释放
        └─ TGS_MOUSE_BUTTON_DOWN(5): 按下
    → tgs(JNI层)::sendMouseInput(instance, x, y, pointerMask)
        ├─ 坐标变换: 客户端坐标 → SPICE坐标空间
        └─ 封装SPICE_MSGC_INPUTS_MOUSE_MOVE/_DOWN/_UP
    → spice inputs通道 → spice-server → VM输入设备

触控板支持:
    → 支持PointerDown/PointerUp多点触控
    → POINTER_DOWN_MASK(0x8000): 多点触控标记
    → 鼠标模式: 客户端鼠标(本地立即响应)
```

**关键组件**:
- `TgsInstance::sendMouseEvent()`: 鼠标事件发送JNI接口
- `TgsConn`: 鼠标按钮常量定义(TGS_MOUSE_BUTTON_*)
- `spice channel-inputs.c`: SPICE输入通道处理
- `RdpView/RdpViewActivity`: Android触控事件捕获

---

### 11. 键盘输入事件处理流程

```
Android键盘事件 → RdpViewActivity::onKeyDown/onKeyUp
    → KeyEvent事件处理
        ├─ 按键按下: ACTION_DOWN
        └─ 按键释放: ACTION_UP
    → TgsScancode::Android KeyCode → SPICE Scancode映射
        ├─ ASCII字符键: 直接映射
        ├─ 功能键: SHIFT/CTRL/ALT/TAB/ENTER等
        ├─ 特殊键: HOME/BACK/MENU等
        └─ 组合键: 处理metaState
    → TgsInstance::sendKeyInput(flags, type, code)
        ├─ flags: RDP_KEY_FLAG_PRESS/RDP_KEY_FLAG_RELEASE
        └─ code: SPICE scancode
    → tgs(JNI层)::sendKbInput(instance, keyDown, virtualKeyCode)
        ├─ 封装SPICE_MSGC_INPUTS_KEY_DOWN/KEY_UP
        └─ 发送到spice inputs通道
    → spice-server → VM键盘设备

键盘状态同步:
    → TgsInstance::sendKbSynchronize(flags)
        ├─ 同步NumLock/CapsLock/ScrollLock状态
        └─ 确保客户端和服务端键盘指示灯一致
    → TgsConn::TGS_MSG_KEY_LOCKS_STATE_UPDATE(3): 服务端通知locks状态变化
```

**关键组件**:
- `TgsScancode`: Android KeyCode到SPICE Scancode的映射表
- `TgsInstance::sendKeyInput()`: 键盘事件发送JNI接口
- `TgsInstance::sendKbSynchronize()`: 键盘状态同步
- `TgsConn::TGS_MSG_KEY_LOCKS_STATE_UPDATE`: 锁定键状态更新消息
- `Scancode`: 通用扫描码定义

---

### 12. 主通道业务数据流

```
spice main-channel (channel-main.c):
    ├─ 连接管理:
    │   ├─ SPICE_MSG_MAIN_INIT: 初始化消息(通道列表/密码)
    │   ├─ SPICE_MSG_MAIN_CHANNELS_LIST: 通道列表
    │   └─ SPICE_MSG_MAIN_AGENT_CONNECTED: RVLAgent连接通知
    ├─ 网络状态检测:
    │   ├─ spice-ping-handle.c: 网络延迟测量(Ping/Pong)
    │   ├─ 网络等级切换
    │   └─ 根据网络质量调整编码策略
    ├─ VDAgent消息:
    │   ├─ SPICE_MSG_MAIN_AGENT_DATA: 代理数据
    │   │   ├─ 剪贴板数据
    │   │   ├─ 显示器配置
    │   │   ├─ 分辨率列表请求
    │   │   └─ 网络信息请求
    │   └─ agent消息过滤
    ├─ 自定义扩展(深信服):
    │   ├─ 水印配置下发
    │   ├─ 网络探测参数同步
    │   ├─ 电源操作通知
    │   └─ SSO信息传输
    └─ 多媒体时间同步:
        └─ SPICE_MSG_MAIN_MULTIMEDIA_TIME

TgsConn::主通道消息处理:
    ├─ TGS_MSG_CONNECTED(1): 连接成功
    ├─ TGS_MSG_DISCONNECT(2): 连接断开
    ├─ TGS_MSG_SYS_LOGONED(4): VM系统登录完成
    ├─ TGS_MSG_RVLAGENT_READY(5): RVLAgent就绪
    ├─ TGS_MSG_CHANNEL_INITED(6): 所有通道初始化完成
    ├─ TGS_MSG_AGENT_DISCONNECT(8): Agent断开
    ├─ TGS_MSG_USER_POLICY(9): 用户策略下发
    └─ TGS_MSG_AGENT_ANNOUNCE_CAPABILITY(19): 能力协商
```

**关键组件**:
- `channel-main.c/h`: SPICE主通道实现
- `spice-ping-handle.c`: Ping/Pong网络延迟检测
- `spice-session.c`: SPICE会话管理
- `TgsConn`: 主通道消息处理和分发

---

### 13. 通道建立流程

```
TgsConn::connect() → tgs(JNI)通道建立:
    → tgsConnect(instance, timeout) JNI调用
    → spice_session连接建立:
        ├─ TCP连接到spice-server (IP:port)
        ├─ SPICE握手: RedLinkMes消息交换
        │   ├─ 客户端发送能力列表
        │   ├─ 服务端返回通道列表
        │   └─ 协议版本协商
        ├─ Main通道建立:
        │   ├─ spice_channel_connect(): TCP连接
        │   ├─ SPICE_MSG_MAIN_INIT: 接收初始化信息
        │   └─ spice_channel_auth(): 认证(password/ticket)
        └─ 各虚拟通道并行建立:
            ├─ Display通道: spice_display_channel_connect()
            │   ├─ 协商图像编码格式(LZ/GLZ/MJPEG/H264)
            │   ├─ 协商显示分辨率
            │   └─ 初始化图像缓存
            ├─ Inputs通道: spice_inputs_channel_connect()
            │   └─ 同步键盘状态
            ├─ Sound通道: spice_sound_channel_connect()
            │   ├─ 协商音频格式
            │   └─ 启动SoundPlayer
            ├─ Cursor通道: spice_cursor_channel_connect()
            │   └─ 初始化光标显示
            ├─ USB通道: USBDeviceVChannel初始化
            │   ├─ 发送USB_OP_REQ_INIT: 请求初始化
            │   └─ USBDeviceConnProxy初始化
            ├─ Clipboard通道: ClipboardVChannel初始化
            │   └─ 注册剪贴板监听
            ├─ UsbTray通道: UsbTrayVChannel初始化
            │   └─ UsbTrayConnProxy初始化
            ├─ Tsmf通道: TsmfVChannel初始化 (音视频重定向)
            ├─ Mmfr通道: MmfrVChannel初始化 (Flash视频重定向)
            ├─ Dkey通道: DkeyVChannel初始化 (USB Key)
            ├─ Audin通道: AudinVChannel初始化 (录音输入)
            └─ RappLogon通道: RappLogonReadVChannel/WriteVChannel初始化
                └─ 远程应用登录通道

通道建立完成:
    → TGS_MSG_CHANNEL_INITED(6): 所有通道初始化完毕
    → 启动mainLoop主循环: 接收和分发通道数据
```

**关键组件**:
- `tgsConnect()`: JNI层通道建立入口
- `spice-session.c`: SPICE会话管理，协调通道建立
- `spice-channel.c`: 通用通道基础设施
- `channel-main.c`: 主通道建立
- `VChannel`: Java层虚拟通道基类
- `USBDeviceVChannel/UsbTrayVChannel`: USB相关通道
- `TsmfVChannel/MmfrVChannel`: 媒体重定向通道

---

### 14. 分辨率同步流程

```
分辨率同步触发场景:
    1. 客户端主动请求:
       → TgsInstance::requestResolution(width, height)
       → tgs(JNI)::requestResolution(instance, w, h)
       → 发送SPICE_MSGC_DISPLAY_PREFERRED_RESOLUTION
       → spice-server → VM调整分辨率

    2. VM侧分辨率变化通知:
       → tgs(JNI)::接收monitors_config消息
       → TgsConn::处理分辨率变化
       → RdpView::调整SurfaceView大小
       → TgsInstance::resizeWindow(bmp, width, height)

    3. RVLAgent请求同步分辨率列表:
       → TGS_MSG_AGENT_STATE_GET_RESOLUTION_LIST(15)
       → TgsConn::获取终端支持的分辨率列表
       → 发送给VM Agent

TCAgent侧分辨率管理:
    → supResolutions: 终端支持的分辨率列表
    → ResolutionActivity: 分辨率设置界面
    → DisplayManager: 获取显示器分辨率
    → DrmDisplaySettingVdi: DRM分辨率设置
    → TgsConn记录: mLastResolutionW/H

延迟设置机制:
    → TIME_SET_RESOLUTON_AFTER_RVLAGENT_READY(5s): 登录5秒后才允许设分辨率
    → TIME_SET_RESOLUTON_AFTER_RVLAGENT_READY_LINUX(15s): Linux VM需15秒
```

**关键组件**:
- `TgsInstance::requestResolution()`: 客户端请求分辨率变更
- `TgsInstance::resizeWindow()`: 渲染窗口大小调整
- `TGS_MSG_AGENT_STATE_GET_RESOLUTION_LIST`: Agent请求分辨率列表
- `ResolutionActivity`: 分辨率设置Activity
- `DisplayManager/DrmDisplaySettingVdi`: 显示器管理

---

### 15. dpi同步流程

```
DPI同步流程:
    → VM侧DPI变化 → 通过Agent通道通知客户端
    → TgsConn::处理DPI相关消息
        ├─ 接收VM的DPI设置值
        ├─ 计算缩放比例
        └─ 调整客户端渲染参数

客户端DPI适配:
    → DipToPx.java: DP与像素转换工具
        ├─ dpToPx(): DP值转像素值
        └─ pxToDp(): 像素值转DP值
    → RdpView: 根据DPI调整SurfaceView缩放
    → TgsInstance::notifySurfaceChanged(): 通知JNI层DPI变化
```

**关键组件**:
- `DipToPx.java`: DP/像素转换工具
- `TgsInstance::notifySurfaceChanged()`: Surface变化通知
- `TgsConn`: DPI消息处理

---

### 16. 会话水印刷新流程

```
VDC下发水印配置 → TsCommVDI40::parseDeskPolicy()
    ├─ 解析水印策略参数:
    │   ├─ WaterMark.WaterMarkSettings: 水印开关
    │   ├─ WaterMark.WaterMarkTypeFace: 字体大小
    │   ├─ WaterMark.WaterMarkBoard: 边框宽度
    │   ├─ WaterMark.WaterMarkTran: 文字透明度
    │   ├─ WaterMark.WaterMarkBoardTran: 边框透明度
    │   ├─ WaterMark.WaterMarkSlope: 倾斜角度
    │   ├─ WaterMark.WaterMarkColor: 文字颜色
    │   ├─ WaterMark.WaterMarkBoardColor: 边框颜色
    │   ├─ WaterMark.WaterMarkContent: 水印内容
    │   ├─ VDIUserName: VDI用户名
    │   └─ WaterMark.WaterMarkLayout: 布局(3x4/满屏/单个)
    └─ 存入Bundle传递给RdpSession

WaterMarkView::水印渲染:
    → 继承View, 叠加在RdpView之上
    → 水印参数:
        ├─ mWaterMarkSettings: 水印配置开关
        ├─ mTextSize: 字体大小
        ├─ mSlope: 倾斜角度(0-45度)
        ├─ mTextAlpha/mStrokeAlpha: 透明度
        ├─ mTextColor/mStrokeColor: 颜色
        ├─ mExtraContent: 附加内容(如IP/时间)
        ├─ mUserName: VDI用户名
        └─ mMarkLayout: 布局(0:3行4列/1:满屏/2:单个)

水印刷新机制:
    → WaterMarkHander: Handler线程定期刷新
        ├─ 更新时间戳内容
        ├─ 重绘Bitmap缓存
        └─ invalidate()触发重绘
    → Canvas渲染:
        ├─ 绘制倾斜文字
        ├─ 绘制边框
        └─ PorterDuff混合模式实现透明效果
```

**关键组件**:
- `TsCommVDI40::parseDeskPolicy()`: 水印策略解析
- `WaterMarkView`: 水印渲染View，叠加在远程桌面上
- `WaterMarkHander`: 水印刷新Handler线程
- `MsgConstants.STRING_WM_*`: 水印参数常量

---

### 17. 单点登录（SSO）流程

```
SSO免认证登录流程:
    → 首次认证成功后 → GetAuthKeyRequest(TCCM_GET_AUTHKEY=18)
        ├─ 向VDC请求免认证Key
        ├─ GetAuthKeyReply: 返回AuthKey
        └─ 保存AuthKey到本地

后续登录(免认证):
    → TCAgentSocket::connectToVdi(vdiAddress)
        ├─ 伪TLS握手成功
        ├─ 发送HelloRequest(携带AuthKey)
        ├─ VDC验证AuthKey
        └─ 返回HelloReply:
            ├─ CONNECT_RESULT_SUCCESS(2): 免认证成功
            ├─ CONNECT_RESULT_PASSWORD(3): 需要密码(认证过期)
            └─ CONNECT_RESULT_FAILED(1): 认证失败

SsoSetting::SSO配置:
    → 保存SSO相关设置
    → 管理认证Key的生命周期

EasyConnect侧SSO:
    → TCAgentProxy(AIDL): 与TCAgent通信
        ├─ getAuthKey(): 获取SSO认证Key
        └─ 设置SSO免认证参数
    → TsCommVDI40::查询配置时携带twfid
        └─ VPN会话ID作为SSO凭证
```

**关键组件**:
- `GetAuthKeyRequest/Reply`: SSO认证Key获取协议
- `TCAgentSocket::connectToVdi()`: SSO登录入口
- `SsoSetting`: SSO配置管理
- `TCAgentProxy`: TCAgent AIDL代理接口

---

### 18. usb设备映射流程

```
USB设备热插拔检测:
    → Android USB Host API: UsbManager监听设备
    → TgsUSBDeviceManager: USB设备管理器
        ├─ 检测USB设备插入/拔出
        ├─ 过滤: UsbDeviceIds(允许映射的设备VID/PID)
        ├─ 过滤: UsbAudioIds(排除音频设备)
        ├─ 过滤: UsbBulkCacheIds(Bulk缓存设备)
        ├─ 过滤: UsbMPQuirkIds(特殊设备)
        └─ USBCameraConfig: 高拍仪设备配置

USB设备映射流程:
    → UsbTrayVChannel: USB托盘通道
        ├─ 通知VM侧USB设备列表变化
        ├─ UsbTrayConnProxy: 托盘通道代理
        └─ 设备插入通知 → VM侧选择是否映射
    → USBDeviceVChannel: USB数据通道
        ├─ USB_OP_REQ_INIT_OK: 通道初始化完成
        ├─ USB_OP_REP_CONN: 服务端请求连接USB设备
        │   ├─ 解析设备标识
        │   ├─ USBDeviceConnProxy::打开Android USB设备
        │   └─ 开始数据传输
        ├─ USB_OP_REQ_DATA: USB数据传输
        │   ├─ 从Android USB接口读取数据
        │   └─ 通过虚拟通道发送到VM
        ├─ USB_OP_REQ_DISCONN: 服务端请求断开
        │   └─ USBDeviceConnProxy::关闭设备
        └─ USB_OP_REP_DISCONN: 断开应答
```

**关键组件**:
- `TgsUSBDeviceManager`: USB设备管理和过滤
- `USBDeviceVChannel`: USB数据虚拟通道
- `USBDeviceConnProxy`: USB设备连接代理
- `UsbTrayVChannel/UsbTrayConnProxy`: USB托盘通知通道
- `UsbDeviceIds/UsbAudioIds/UsbBulkCacheIds`: USB设备过滤规则
- `USBCameraConfig`: 高拍仪设备配置

---

### 19. 高拍仪（camera）优化流程

```
高拍仪设备识别:
    → USBCameraConfig: 高拍仪设备配置
        ├─ 识别高拍仪VID/PID
        ├─ 配置传输参数(bulk/iso)
        └─ 优化缓冲区大小

高拍仪数据传输优化:
    → USBDeviceVChannel: 检测高拍仪设备
        ├─ 识别为Camera设备
        ├─ 使用Bulk传输模式(大块数据传输)
        ├─ UVCCameraEncoderConfig: UVC相机编码配置
        │   ├─ 配置分辨率/帧率
        │   ├─ 配置编码格式(MJPEG/YUV)
        │   └─ 配置传输缓冲区
        └─ 大缓冲区优化: 减少小包传输开销

UsbBulkCacheIds: Bulk缓存设备列表
    → 识别需要Bulk缓存的设备
    → 优化传输性能
```

**关键组件**:
- `USBCameraConfig`: 高拍仪配置
- `UVCCameraEncoderConfig`: UVC编码配置
- `UsbBulkCacheIds`: Bulk缓存设备标识
- `USBDeviceVChannel`: USB数据通道优化

---

### 20. 虚拟机关闭电源处理流程

```
用户/管理员触发关机 → RdpManager::电源操作
    → TsCommPower::sendConfQuery()
        ├─ 构建电源消息: VDI_TSMSG_VM_POWER
        ├─ 包含: resourceId + twfid + opt
        │   └─ TCMG_SETTING_OPT_SHUTDOWN_VM(5): 关闭虚拟机
        ├─ VPN_SSL_HEADER + VDI_HEADER + 电源数据
        ├─ RC4加密数据
        └─ TCP发送到VDC

    → TsCommPower::recvConfReply()
        ├─ 接收VDI消息应答
        ├─ 解析result字段
        └─ 通知UI操作结果

TCAgent侧关机命令:
    → TCAgentService::接收SpecificCmd
        ├─ TCMG_SETTING_OPT_SHUTDOWN(2): 关闭终端
        ├─ TCMG_SETTING_OPT_SHUTDOWN_AND_VDESK(3): 关闭终端和虚拟桌面
        └─ TCMG_EDU_OPT_SHUTDOWN_VM(5): 教育场景关闭虚拟机
```

**关键组件**:
- `TsCommPower`: VM电源操作通信类
- `VDI_TSMSG_VM_POWER`: VDI电源操作消息类型
- `TCMG_SETTING_OPT_SHUTDOWN_VM`: 关闭VM命令
- `SpecificCmdRequest`: 服务端下发命令

---

### 21. 虚拟机重启电源处理流程

```
用户/管理员触发重启 → RdpManager::电源操作
    → TsCommPower::sendConfQuery()
        ├─ TCMG_EDU_OPT_RESTART_VM(6): 重启虚拟机
        └─ TCMG_SETTING_OPT_RESTART(8): 重启终端

TCAgent侧重启命令:
    → SpecificCmdRequest: 服务端下发重启命令
        ├─ 重启VM → 等待VM重新上线
        └─ 重启终端 → 执行reboot命令

重启后处理:
    → TCAgentService::重新连接VDC
    → RdpManager::重新获取资源配置
    → TgsConn::重连虚拟机 (reinit + connect)
```

**关键组件**:
- `TsCommPower`: VM电源操作通信
- `TCMG_EDU_OPT_RESTART_VM`: 重启VM命令
- `TCMG_SETTING_OPT_RESTART`: 重启终端命令
- `TCAgentService`: 重启后重连逻辑

---

### 22. 还原快照处理流程

```
用户触发还原快照 → RdpManager::快照操作
    → TsCommSnapshot::queryRcConf()
        ├─ connect(): TCP连接VPN
        ├─ handshake(): 与TsManager握手
        ├─ sendConfQuery(): 发送快照操作请求
        │   ├─ 构建快照消息
        │   ├─ 包含: resourceId + twfid + 操作类型
        │   └─ RC4加密
        └─ recvConfReply(): 接收快照操作应答

快照操作消息:
    → RecoverSnapshotRequest: 还原快照请求
    → RecoverSnapshotReply: 还原快照应答
    → SnapshotInfoRequest: 查询快照信息请求
    → SnapshotInfoReply: 快照信息应答
    → QryRecoveryStateRequest: 查询还原状态请求
    → QryRecoveryStateReply: 还原状态应答

还原流程:
    → 发送RecoverSnapshotRequest
    → 等待RecoverSnapshotReply
    → 轮询QryRecoveryStateRequest (检查还原进度)
    → 还原完成 → 重新获取资源配置
    → 重新连接虚拟机

VDI消息基类:
    → AbstractVDIReply: VDI应答基类
    → VDIMessage: VDI消息封装
    → TsCommVDI40Base: VDI通信基类
```

**关键组件**:
- `TsCommSnapshot`: 快照操作通信类
- `RecoverSnapshotRequest/Reply`: 还原快照协议消息
- `QryRecoveryStateRequest/Reply`: 还原状态查询
- `SnapshotInfoRequest/Reply`: 快照信息查询
- `AbstractVDIMessage/VDIReply`: VDI消息基类

---

### 23. 网络探测处理流程

```
TCAgent网络探测:
    → TCAgentNetDetect::网络探测管理器
        ├─ start(context): 启动网络探测
        ├─ detect(listener): 执行网络探测
        │   ├─ 发送探测包到VDC
        │   ├─ 测量网络延迟和丢包率
        │   └─ 返回探测结果
        │       ├─ NET_OK: 网络正常
        │       ├─ NET_CHANGED: 网络变化(需重连)
        │       ├─ NET_UNKNOWN: 网络未知
        │       └─ NET_ETH_ERROR: 以太网错误
        └─ updateVdcUUID(): 更新VDC UUID

JNI层网络探测:
    → jni/netdetect/NetRecord.cpp: 网络记录
    → jni/netdetect/NetRecordBinder.cpp: Binder接口
    → 记录网络状态变化历史

EasyConnect侧网络探测:
    → TgsInstance::sendClentNetinfo(delayTime)
        ├─ 发送客户端网络延迟信息到VM
        └─ TGS_MSG_AGENT_SEND_CLIENT_NET_INFO_START/STOP
    → TgsInstance::getNetDelay()
        └─ 获取当前网络延迟(ms)
```

**关键组件**:
- `TCAgentNetDetect`: TCAgent网络探测管理器
- `NetRecord.cpp`: JNI网络记录
- `ExplorerListener`: 探测结果回调接口
- `TgsInstance::sendClentNetinfo()`: 网络信息发送
- `TgsInstance::getNetDelay()`: 网络延迟获取

---

### 24. aspace（UDM）登录流程

```
UDM(统一桌面管理)登录流程:
    → TCAgentSocket::connectToVdi(udmAddress, false)
        ├─ isAuthAddress=false: 非用户认证地址(UDM场景)
        ├─ 不覆盖UDM登录信息
        └─ 连接VDC获取资源配置

    → UDM场景资源接入:
        ├─ 用户先通过普通方式认证登录VDC
        ├─ UDM下发资源地址
        ├─ TCAgentSocket::connectToVdi(resourceAddress, false)
        │   └─ 第二次连接到资源VDC
        ├─ 获取资源twfid
        └─ 查询资源配置并发起连接

    → 关键区分:
        ├─ isAuthAddress=true: 用户登录地址,保存到设置
        ├─ isAuthAddress=false: UDM资源地址,不覆盖UDM信息
        └─ SettingManager: 区分WiFi/以太网的VDC地址
```

**关键组件**:
- `TCAgentSocket::connectToVdi()`: UDM区分认证/资源地址
- `SettingManager`: 网络配置管理
- `TCProtocol.CONNECT_RESULT_SWITCH(6)`: UDM切换结果

---

### 25. 视频重定向流程

```
视频重定向(TSMF)流程:
    → VM内视频播放 → spice-server截获视频流
    → tgs(JNI)::TSMF通道接收音视频数据
    → TsmfVChannel::处理视频重定向
        ├─ startPlayer(deviceIns, playerIns, flags)
        │   ├─ 创建MmrVideoPlayer
        │   ├─ 创建VideoView
        │   ├─ 等待VideoView准备就绪(ablework)
        │   ├─ TSMF_MAJOR_TYPE_VIDEO(0x01): 视频流
        │   ├─ TSMF_MAJOR_TYPE_AUDIO(0x02): 音频流
        │   └─ 支持H5 Chrome平台: TSMF_PLATFORM_FLAG_H5CHROME
        ├─ MmrVideoPlayer::音视频播放
        │   ├─ 接收视频帧数据
        │   ├─ MediaCodec解码(硬件加速)
        │   └─ 渲染到VideoView Surface
        └─ stopPlayer(): 停止播放
            ├─ 释放解码器
            └─ 移除VideoView

GeometryInfo::视频区域信息:
    → 视频窗口位置和大小
    → 支持全屏切换
    → H5视频隐藏位置: TSMR_H5_HIDE_LEFT/TOP(-9000)
```

**关键组件**:
- `TsmfVChannel`: TSMF音视频重定向虚拟通道
- `MmrVideoPlayer`: 视频播放器
- `VideoView`: 视频渲染View
- `GeometryInfo`: 视频区域几何信息
- `MmrPlayerHandler`: 视频播放消息Handler

---

### 26. H5视频重定向流程

```
H5视频重定向流程:
    → 基于TsmfVChannel扩展
    → 识别H5视频源: TSMF_PLATFORM_FLAG_H5CHROME(0x00010000)
        ├─ Chrome浏览器内嵌视频
        └─ HTML5 Video标签
    → H5视频区域定位:
        ├─ TSMR_H5_HIDE_LEFT(-9000): 隐藏左侧
        ├─ TSMR_H5_HIDE_TOP(-9000): 隐藏顶部
        └─ 视频窗口位置计算
    → H5视频播放:
        ├─ startPlayer()创建H5视频播放器
        ├─ 解码H5视频流(MPEG/DASH/HLS)
        ├─ 渲染到独立VideoView
        └─ 支持全屏切换
```

**关键组件**:
- `TsmfVChannel`: H5视频基于TSMF通道
- `TSMF_PLATFORM_FLAG_H5CHROME`: H5 Chrome平台标识
- `MmrVideoPlayer`: H5视频播放器

---

### 27. Flash视频重定向（mmfr）流程

```
Flash视频重定向(MMFR)流程:
    → VDC策略下发: FlashRedirectFilter.Enable
        ├─ TsCommVDI40::parseDeskPolicy()解析
        └─ MsgConstants.STRING_ENABLE_FLASH: Flash重定向开关

    → MmfrVChannel: Flash视频虚拟通道
        ├─ 初始化: TgsConn构造时创建
        ├─ 接收Flash视频数据
        ├─ MmfrSuplement: Flash视频补充处理
        │   ├─ 解析Flash视频格式
        │   └─ 适配不同Flash版本
        └─ MmfrXmlParser: Flash视频XML配置解析
            ├─ 解析Flash视频URL
            └─ 解析Flash视频参数

    → FlashVideoInfo: Flash视频信息
        ├─ 视频URL
        ├─ 视频格式
        └─ 播放参数

    → Flash全屏:
        ├─ TgsConn::isEnterFlashFullScreen标记
        └─ 全屏切换处理
```

**关键组件**:
- `MmfrVChannel`: Flash视频重定向虚拟通道
- `MmfrSuplement`: Flash视频补充处理
- `MmfrXmlParser`: Flash视频XML配置解析
- `FlashVideoInfo`: Flash视频信息
- `TsCommVDI40`: Flash策略下发

---

### 28. 极域广播（redu）流程

```
极域广播(redu)系统架构:
    → TCAgent侧(redu_agent): C层广播代理
        ├─ redu_agent.c: 广播代理主入口
        ├─ redu_socket.c: Socket通信
        ├─ redu_client_socket.c: 客户端Socket
        ├─ redu_listener_socket.c: 监听Socket
        ├─ redu_event_socket.c: 事件Socket
        ├─ redu_selector.c: IO多路复用
        ├─ redu_loop_buffer.c: 环形缓冲区
        ├─ rc4.c: RC4加密
        └─ jni_callback.c: JNI回调

    → EasyConnect侧(redu plugin): Java层广播插件
        ├─ ReduSession(抽象): 广播会话基类
        │   ├─ ReduOnlineSession: 在线广播(实时)
        │   ├─ ReduOfflineSession: 离线广播(录制回放)
        │   ├─ ReduVideoView: 广播视频渲染View
        │   └─ ReduConstants: 广播常量
        └─ IPlugin接口: 插件生命周期

    → EasyConnect侧(jni/redu): C层广播处理
        ├─ redu/src/: 广播核心处理
        └─ redu/include/: 广播接口定义

广播流程:
    → 教师端发起广播
        ├─ redu_agent建立连接
        ├─ redu_selector监听连接
        ├─ 接收广播视频/音频流
        └─ jni_callback通知Java层
    → ReduOnlineSession::处理在线广播
        ├─ ReduVideoView::渲染广播画面
        ├─ 音频播放
        └─ 全屏广播模式
    → ReduOfflineSession::处理离线广播
        ├─ 录制文件回放
        └─ 进度控制
```

**关键组件**:
- `redu_agent.c`: 广播代理主入口(C层)
- `ReduSession/ReduOnlineSession/ReduOfflineSession`: 广播会话管理
- `ReduVideoView`: 广播视频渲染
- `ReduConstants`: 广播协议常量
- `redu_socket/redu_selector`: Socket通信和IO多路复用

---

### 29. 课程表切换流程

```
课程表切换流程:
    → TCAgentService::接收SpecificCmd
        ├─ TCMG_EDU_OPT_CHANGRC(4): 切换资源(课程表)
        └─ 教育场景专用命令

    → 课程表切换处理:
        ├─ 保存当前会话状态
        ├─ 断开当前虚拟机连接
        ├─ TCAgentSocket::重新连接VDC
        ├─ 获取新课程资源配置
        ├─ 重新查询资源: TsComm.queryConf()
        └─ 连接到新课程虚拟机

    → TCAgent侧课程管理:
        ├─ CustomUIParser: 解析自定义UI配置(课程表界面)
        └─ TCAgentSystem: 系统配置管理
```

**关键组件**:
- `TCMG_EDU_OPT_CHANGRC`: 课程表切换命令
- `TCAgentService::SpecificCmd处理`: 服务端命令分发
- `CustomUIParser`: 自定义UI解析
- `TsComm.queryConf()`: 重新查询资源

---

### 30. 双网切换流程

```
双网切换架构:
    → NetSwitchObsever: 网络切换观察者
        ├─ 监听以太网状态变化
        │   ├─ ETHERNET_STATE_CHANGED_ACTION
        │   └─ ETHERNET_IFACE_STATE_CHANGED_ACTION
        ├─ 监听网络变化
        │   └─ ACTION_NETWORK_CHANGE
        └─ 启动网络探测: TCAgentNetDetect.start()

    → 网络UP事件处理 (actionUp):
        ├─ 取消WiFi切换计时器
        ├─ SettingManager.isOpenSwitcher(): 是否开启双网切换
        ├─ 排除手动设置导致的up事件
        ├─ TCAgentNetDetect.detect(): 执行网络探测
        │   ├─ NET_OK: 网络正常 → 广播ETHERNET_CONNECT_SUCCESS
        │   ├─ NET_CHANGED: 网络变化 → 广播ETHERNET_SWITCH_CHANGE
        │   │   ├─ 杀掉EasyConnect → 自动重启拉起
        │   │   └─ MSG_RECONNECT_TIMEQUERY: 重连VDC
        │   └─ NET_ETH_ERROR: 网络错误 → 广播ETHERNET_CONNECT_FAILED

    → 网络DOWN事件处理 (actionDown):
        ├─ WiFi盒子: wifiInternetSwitch()
        │   ├─ 有线down 10秒后自动切换WiFi
        │   ├─ 检查isEnterResource(): 是否在资源界面
        │   └─ switchToWifi(): 切换到WiFi网络
        ├─ 显示SwitchNetworkActivity: 网络切换界面
        └─ IP冲突检查: IpConflictCheckManager

NetSwitchStateManager: 网络切换状态管理
    → 管理切换流程状态机
    → 协调TCAgent和EasyConnect的切换
```

**关键组件**:
- `NetSwitchObsever`: 网络状态观察者，监听以太网和WiFi状态
- `TCAgentNetDetect`: 网络探测，检测网络连通性
- `NetSwitchStateManager`: 网络切换状态管理
- `SwitchNetworkActivity`: 网络切换Activity
- `IpConflictCheckManager`: IP冲突检测
- `SettingManager.isOpenSwitcher()`: 双网切换开关

---

### 31. rom升级更新流程

```
ROM升级更新流程:
    → TCAgentService::接收文件传输命令
        ├─ TCCM_FILE(8): 文件传输协议
        ├─ TCMM_IFILE_CUSTOM_CFG(9): 自定义配置文件
        └─ TCCM_IFILE_AGENT(1): TCAgent文件更新

    → 文件传输流程:
        ├─ FileRequest: 请求下载文件
        │   ├─ TCCM_FILE_T_INFO(0x00): 文件信息包
        │   └─ TCCM_FILE_T_CTX(0x01): 文件内容包
        ├─ FileInfo: 文件信息
        │   ├─ 文件名/路径/大小/MD5
        │   └─ 文件类型标识
        ├─ 接收文件内容 → 写入本地存储
        └─ 校验MD5 → 执行升级脚本

    → ROM升级:
        ├─ 下载升级包到本地
        ├─ 校验升级包完整性
        ├─ reboot recovery: 重启进入Recovery模式
        └─ 执行OTA升级
```

**关键组件**:
- `TCCM_FILE`: 文件传输协议命令
- `FileRequest/FileInfo`: 文件传输消息
- `TCMM_IFILE_CUSTOM_CFG`: 配置文件更新
- `TCCM_IFILE_AGENT`: Agent文件更新

---

### 32. VDC代理业务数据流

```
VDC代理业务数据流:
    → TCAgent与VDC通信: TCAgentMessage协议
        ├─ 消息头: 16字节 (version/cmd/length)
        │   ├─ version: TCCM_MSG_VERSION(0x0100)
        │   ├─ cmd: 命令类型 (0x0000~0x0014)
        │   │   ├─ TCCM_HELLO(0): 握手
        │   │   ├─ TCCM_LOGON(1): 登录
        │   │   ├─ TCCM_LOGOFF(2): 注销
        │   │   ├─ TCCM_GETCONF(3): 获取配置
        │   │   ├─ TCCM_SETCONF(5): 设置配置
        │   │   ├─ TCCM_HEARTBEAT(6): 心跳
        │   │   ├─ TCCM_FILE(8): 文件传输
        │   │   ├─ TCCM_SPECIFIC_CMD(12): 下发命令
        │   │   ├─ TCCM_MON_CMD(14): 监控请求
        │   │   ├─ TCCM_MON_DATA(15): 监控数据上报
        │   │   ├─ TCCM_CUSTOM_UI(16): 自定义UI
        │   │   ├─ TCCM_PLUGIN_INFO(17): 插件信息
        │   │   ├─ TCCM_GET_AUTHKEY(18): SSO认证Key
        │   │   ├─ TCCM_NET_STATS_UPDATE(19): 网络状态上报
        │   │   └─ TCCM_CLIENT_CONFIG_UPDATE(20): 终端名称修改
        │   └─ length: 消息体长度
        ├─ 消息体: RC4加密的业务数据
        └─ 应答: bit15=1表示应答(TCCM_MSG_REPLY)

    → TCAgentProxy(AIDL): EasyConnect与TCAgent通信
        ├─ getVdiAddress(): 获取VDC地址
        ├─ getAuthKey(): 获取SSO Key
        ├─ getDisplayInfo(): 获取显示器信息
        ├─ sendNetStatusLog(): 发送网络状态
        └─ FluxInfo/NetStatusLog/DisplayInfo: 数据传输对象
```

**关键组件**:
- `TCAgentMessage`: TCCM协议消息格式(16字节头+加密数据)
- `TCProtocol`: 协议常量和加密方法
- `SendThreadHandler/RecvThread`: 收发线程
- `TCAgentProxy`: AIDL跨进程通信代理

---

### 33. AD代理业务网络数据流

```
AD代理业务数据流:
    → EasyConnect与VPN/AD通信: TsComm协议
        ├─ VPN_SSL_HEADER: 0x17 0x03 0x01 + length
        ├─ VDI_HEADER: 类型/标志/ID/数据长度
        └─ RC4加密数据

    → TsComm通信流程:
        ├─ connect(): TCP连接VDC (443端口)
        ├─ handshake(): RC4密钥协商
        ├─ sendConfQuery(): 发送业务请求
        │   ├─ pushVpnHeader(): 插入ssl头部
        │   ├─ pushConfQueryHeader(): 插入数据包头
        │   ├─ dataCrypt(): RC4加解密
        │   └─ tcp.send(): 发送数据
        └─ recvConfReply(): 接收应答
            ├─ recvVDIMessage(): 接收VDI消息
            └─ 解析XML格式应答

    → AD域认证:
        ├─ changeUserDomain(): 域名格式转换
        │   └─ "user@domain.com" → "domain.com\\user"
        ├─ 支持NetBIOS域名: "DOMAIN\\user"
        └─ VDI消息类型:
            ├─ VDI_TSMSG_QUERY_RES(0xF101): 查询资源
            ├─ VDI_TSMSG_VM_POWER: 电源操作
            └─ 其他VDI业务消息

    → 网络数据流管理:
        ├─ Tcp: TCP连接封装
        ├─ RdpPacket: 数据包封装(put/get操作)
        └─ VpnConstants: VPN协议常量(SSL_HEADER_LEN/VDI_HEADER_LEN等)
```

**关键组件**:
- `TsComm/TsCommVDI40Base`: VDI通信基类
- `Tcp`: TCP连接封装
- `RdpPacket`: 数据包封装
- `VpnConstants`: VPN协议常量
- `changeUserDomain()`: AD域名格式转换

### 34. EasyConnect侧网络探测器详细流程

```
RdpSession::创建NetDetector → 构造函数初始化:
    ├─ 解析Options参数 (IP/端口/linkMode/linkProto)
    ├─ 根据linkMode选择JNI初始化方式:
    │   ├─ 直连模式(SRAP_LINK_MODE_DIRECT): init(host, port)
    │   ├─ VDC代理模式(SRAP_LINK_MODE_VDC): initProxy(vpnIp, vpnPort, vpnUser, twfid, vpnRandom, host, port)
    │   └─ AD代理模式(SRAP_LINK_MODE_AD): initAd(adIp, adPort, vmpIp, vmpPort, firstKey, secondKey, thirdKey, workKey)
    ├─ 保存初始IP地址 (getHostIp获取本机IPv4)
    └─ 启动HandlerThread ("NetDetectorThread")

→ startDetect() 启动探测循环:
    ├─ MSG_DETECT: 每隔1秒执行一次探测
    │   ├─ 非离线时:
    │   │   ├─ mEnableDetect=true: getNetStatus(jni阻塞调用, 超时1秒)
    │   │   ├─ mEnableDetect=false: 通过GetNetDelayCallback获取延迟
    │   │   ├─ 填充NetStatusLog (serverIp/linkProto/userName/linkType/vmTag/delay/jitter)
    │   │   ├─ 缓存到mNetStatusCache列表
    │   │   ├─ 回调OnNetDetectListener更新导航条 (延迟/抖动)
    │   │   └─ IP变化检测:
    │   │       ├─ 延迟>=NET_TIMEOUT_DELAY(1999ms)时检查IP
    │   │       ├─ 当前IP != 初始IP → 标记离线 + 回调OnIpChangedListener
    │   │       └─ 探测模块重建连接但spice连接卡住,需强制重连
    │   └─ 离线时: 回调NET_OFFLINE_DELAY(2000ms), 不再上报异常

    └─ MSG_SEND_TO_VDC: 每隔60秒发送缓存到VDC
        ├─ TCAgentProxy.sendNetStatusLogs(mNetStatusCache)
        ├─ 无论成功与否清空缓存列表(防内存溢出)
        └─ needRecall=true时继续循环发送

→ stop() 停止探测:
    ├─ 移除MSG_DETECT和MSG_SEND_TO_VDC消息
    ├─ 发送残留缓存到VDC (sendToVdc(false))
    ├─ JNI uninit(mInstance) 释放资源
    └─ mWorkerThread.quit() 退出线程
```

**关键组件**:
- `NetDetector`: 网络探测器Java层实现 (`EasyConnect/.../rdp/session/NetDetector.java`)
- `NetDetectHandler`: Handler处理MSG_DETECT和MSG_SEND_TO_VDC消息
- `init/initAd/initProxy`: JNI层网络探测初始化(3种连接模式)
- `getNetStatus`: JNI层阻塞式网络探测(1秒超时)
- `OnNetDetectListener`: 探测回调(更新导航条延迟/抖动)
- `OnIpChangedListener`: IP变化回调(触发重连)
- `GetNetDelayCallback`: SDT协议下从JNI层获取延迟
- `TCAgentProxy.sendNetStatusLogs()`: 通过AIDL发送网络状态给TCAgent
- `INTERVAL_DETECT=1000ms`: 探测间隔
- `INTERVAL_SEND=60000ms`: VDC上报间隔

### 35. EasyConnect侧UDM详细流程

```
UdmDevStateManager::getInstance() → 单例初始化:
    ├─ mAttachAddressMap: HashMap保存已探测VDC地址记录
    └─ mPingResultLock: 探测结果容器锁

→ UDM登录流程:
    ├─ sendRequestkeepAlive() → 向UDM发送心跳
    │   └─ GET /por/udm_keepalive.csp?type=cs
    │
    ├─ requestAuthCode() → 请求auth_code
    │   ├─ GET /por/get_auth_code.csp?type=cs
    │   └─ 解析JSON: {code, err_msg, auth_code}
    │
    ├─ checkSwitchVdc(vdc_id) → 检查VDC切换状态
    │   ├─ GLOBAL_UDM_ONLINE_VDC_ID == -1 → LOG_IN_VDC(2): 未上线,直接登录
    │   ├─ vdc_id == GLOBAL_UDM_ONLINE_VDC_ID → ONLINE(0): 已在线同一VDC
    │   └─ vdc_id != GLOBAL_UDM_ONLINE_VDC_ID → SWITCH_VDC(1): 需切换VDC
    │
    ├─ tryConnVdcAddress(vdc_id) → 探测VDC可访问IP
    │   ├─ 从ResourceManager获取VDC信息(lan_ip/wan_ip)
    │   ├─ syncGetUseAddress(): 并行ping探测
    │   │   ├─ 每个地址启动独立线程: Common.ping(address, 5s超时, 2次尝试)
    │   │   ├─ CountDownLatch: 任一成功即唤醒(第一个成功即返回)
    │   │   └─ AtomicBoolean ping_result: 标记探测结果
    │   └─ 返回可访问地址列表 [url, ip]
    │
    ├─ requestAuthVdc(vdc_id, realLine) → 请求VDC认证
    │   ├─ URL: /por/udm_sso_auth.csp?type=cs&dev_sn={sn}
    │   ├─ 参数: access_key + auth_code
    │   ├─ 解析XML: <Auth><Result>1</Result><Note/></Auth>
    │   └─ 认证成功 → setCookie(realLine): 保存TWFID会话
    │
    └─ twfIdAuthVdc() → TWFID会话登录VDC
        ├─ URL: /por/login_sid.csp?type=cs&dev_sn={sn}
        ├─ 参数: twfid (从SettingManager获取,区分双网)
        ├─ 解析XML认证结果
        └─ 认证成功 → setCookie()保存会话
```

**关键组件**:
- `UdmDevStateManager`: UDM设备状态管理单例 (`EasyConnect/.../service/udm/UdmDevStateManager.java`)
- `sendRequestkeepAlive()`: UDM心跳请求
- `requestAuthCode()`: auth_code获取(用于后续VDC SSO认证)
- `checkSwitchVdc()`: VDC切换判断(3种状态: ONLINE/SWITCH_VDC/LOG_IN_VDC)
- `tryConnVdcAddress()`: 并行ping探测VDC可达地址
- `syncGetUseAddress()`: CountDownLatch并行探测,首个成功即返回
- `requestAuthVdc()`: access_key+auth_code认证VDC
- `twfIdAuthVdc()`: TWFID会话方式登录VDC(用于断线重连场景)
- `ResourceManager`: VDC资源信息(lan_ip/wan_ip/access_key)

### 36. EasyConnect侧SSO详细流程

```
SsoSetting::getInstance() → 单例初始化

→ parseSsoConf(isAuthAddress) → 请求并解析SSO配置:
    ├─ DataManager.request(DataManager.SSO_INFO_URL) → HTTP请求SSO信息
    │   └─ UDM场景下请求登录VDC地址,非用户登录地址
    ├─ 正则清理空白字符 (\s|\t|\r|\n)
    ├─ 正则提取ssoStore: varssoStore=[{...}];varobjTable
    └─ 正则解析每个SSO项: {id:"42",name:"websso",account:"wcw",type:"0",service:"HTTP"}
        ├─ 提取字段: rcId/rcName/account/rcType/service
        └─ 只保留service=="REMOTEAPP"的SSO项

→ enableChangeSso() → 判断是否可修改SSO
    └─ ssoItems非空且size > 0

→ changeSsoConf(user, pswd, indices) → 修改SSO凭据:
    ├─ 构建参数: ssoName/ssoPwd/len/rcId_0...rcId_N
    ├─ DataManager.request(DataManager.SSO_CHANGE_URL, params, "POST")
    │   └─ UDM场景下请求登录VDC地址(!Common.isUdm)
    ├─ 解析响应: 纯数字结果码
    │   ├─ 0: 成功 → 更新对应ssoItems的account字段
    │   └─ 非0: 失败
    └─ 返回结果码 (-1: 网络错误)
```

**关键组件**:
- `SsoSetting`: SSO配置管理单例 (`EasyConnect/.../service/setting/SsoSetting.java`)
- `SsoItem`: SSO配置项 (rcId/rcName/account/rcType/service)
- `parseSsoConf()`: 从VDC页面HTML解析JS变量ssoStore
- `changeSsoConf()`: 修改指定SSO项的凭据(用户名/密码)
- `DataManager.SSO_INFO_URL`: SSO信息请求URL
- `DataManager.SSO_CHANGE_URL`: SSO凭据修改URL
- `SERVICE_TYPE_REMOTEAPP`: 只处理REMOTEAPP类型的SSO项
- `Common.isUdm`: UDM场景区分请求地址

### 37. SPICE服务端通道架构

```
spice-server架构:
├─ reds.c (SPICE核心服务调度器)
│   ├─ RedsState: 全局状态管理
│   ├─ reds_init(): 初始化SPICE服务
│   ├─ reds_main_event_loop(): 主事件循环
│   ├─ 通道注册: reds_register_channel()
│   └─ 客户端连接处理: reds_accept() → main_channel_handle_read()
│
├─ 显示通道 (display-channel.c / srap/)
│   ├─ 2D显示路径:
│   │   ├─ display_channel_create(): 创建显示通道
│   │   ├─ drawable渲染: display_channel_draw()
│   │   ├─ 图像编码: spice_canvas_encode_image() → MJPEG/GLZ
│   │   └─ 命令发送: display_channel_send()
│   │
│   └─ 3D/HEDC显示路径 (srap/):
│       ├─ srap_worker.c: SRAP工作线程
│       │   ├─ srap_worker_init(): 初始化工作线程
│       │   └─ srap_worker_process(): 处理3D渲染请求
│       ├─ hedc.c/h: 高效显示通道
│       │   ├─ hedc_init(): HEDC初始化
│       │   └─ H.264编码流程: 帧捕获 → mix264编码 → 发送
│       ├─ mix264_encoder.c/h: H.264编码器
│       │   ├─ mix264_encoder_create(): 创建编码器实例
│       │   ├─ mix264_encoder_encode(): 编码一帧图像
│       │   └─ mix264_encoder_destroy(): 销毁编码器
│       └─ srap_dcc.c/h: SRAP显示通道控制
│
├─ 输入通道 (inputs-channel.c)
│   ├─ inputs_channel_init(): 初始化输入通道
│   ├─ 鼠标事件: inputs_channel_handle_mouse()
│   ├─ 键盘事件: inputs_channel_handle_keyboard()
│   └─ 同步事件: inputs_channel_handle_sync()
│
├─ 音频通道 (sound.c)
│   ├─ 音频播放: sound_channel_play()
│   ├─ 音频录制: sound_channel_record()
│   └─ 音频控制: sound_channel_control()
│
├─ 光标通道 (cursor-channel.c)
│   ├─ 光标更新: cursor_channel_update()
│   └─ 光标隐藏/显示: cursor_channel_show/hide()
│
├─ USB通道 (usb-redir/)
│   ├─ USB设备重定向
│   └─ usbredirserver/usbredirparser
│
└─ spice-common/ (公共组件)
    ├─ spice_common_decode(): 图像解码
    ├─ lz/glz压缩: spice_lz_compress()/spice_glz_compress()
    └─ marshall: 序列化/反序列化
```



## 模块依赖关系图

```
┌─────────────────────────────────────────────────────────────────────┐
│                    EasyConnect (VDI瘦终端主应用)                        │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌─────────┐ │
│  │ VDC连接   │  │ 远程桌面  │  │ USB重定向 │  │ 音频通道  │  │ 离线应用 │ │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘  └────┬────┘ │
└───────┼─────────────┼─────────────┼─────────────┼─────────────┼──────┘
        │             │             │             │             │
        ▼             ▼             ▼             ▼             ▼
┌─────────────────────────────────────────────────────────────────────┐
│                         Native Library Layer                          │
│  ┌───────────┐ ┌───────────┐ ┌───────────┐ ┌───────────┐ ┌─────────┐ │
│  │ libngs    │ │ libatgs   │ │ libusb1.0 │ │ libOpenSLES│ │libredu  │ │
│  │ (NGS协议) │ │(SPICE核心)│ │(USB库)    │ │ (音频)     │ │_agent   │ │
│  └─────┬─────┘ └─────┬─────┘ └─────┬─────┘ └───────────┘ └─────────┘ │
│        │             │             │                                  │
│        ▼             ▼             ▼                                  │
│  ┌───────────┐ ┌───────────┐ ┌───────────┐                          │
│  │ libaecbase│ │ libsgax   │ │ libusbredir│                          │
│  │ (基础库)  │ │ (渲染库)  │ │ (重定向)   │                          │
│  └───────────┘ └─────┬─────┘ └───────────┘                          │
│                      ▼                                               │
│               ┌───────────┐                                          │
│               │libsangforhal│ ← 硬件抽象层(MPP/RGA)                    │
│               └───────────┘                                          │
└─────────────────────────────────────────────────────────────────────┘
        │
        ▼
┌───────────────────────────────────────────────────────────────────────┐
│                        TCAgent (终端代理服务)                          │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐              │
│  │ 终端注册  │  │ 配置管理  │  │ 网络管理  │  │ 显示管理  │              │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘              │
└───────┼─────────────┼─────────────┼─────────────┼──────────────────────┘
        │             │             │             │
        ▼             ▼             ▼             ▼
┌────────────────┐  ┌────────────────┐  ┌────────────────┐            │
│  TCProtocol    │  │ WiredService   │  │ DisplayManager │            │
│  (协议层)       │  │ (有线网络服务)  │  │ (显示管理)      │            │
└────────────────┘  └───────┬────────┘  └────────────────┘            │
                            │                                          │
                            ▼                                          │
                    ┌────────────────┐                                │
                    │libwirednative  │                                │
                    │(有线网络Native)│                                │
                    └────────────────┘                                │
```

## 日志文件

### 日志格式说明
logcat.txt、last_logcat.txt日志文件中日志的格式为："时间 pid tid 级别 TAG: 日志内容"
例如：“04-28 18:24:01.330 [ 1188/ 1539] [ INFO] TCAgentSocket: socket begin to connect host:10.70.47.22, port:443 {c:-1}”
“04-28 18:24:01.330” 是今年的日志时间， 1188是进程号， 1539是线程号，INFO是日志级别， 日志TAG是TCAgentSocket， 日志内容是“socket begin to connect host:10.70.47.22, port:443”

### 关键日志文件
| 客户端日志 | tcagent日志 | sbc会话日志 | 虚拟桌面会话日志 | sbc2会话日志 | 工作站（pc纳管）会话日志 | 内核日志 | 系统日志 | 升级日志 | 
|---------|---------|---------|---------|---------|-------------|-------------|-------------|-------------|
| logcat.txt | logcat.txt | logcat.txt | logcat.txt | 无 | 无 | dmesg.txt | logcat.txt | last_log |

### 日志目录结构
```
.
├── debuggerd.txt # EasyConnect进程的线程堆栈1
├── dumpsys
│   ├── dumpsys_activity.txt # dumpsys activity服务的输出
│   ├── dumpsys_cpuinfo.txt  # dumpsys cpuinfo服务的输出
│   ├── dumpsys_input.txt    # dumpsys input服务的输出
│   ├── dumpsys_media.camera.txt # dumpsys media.camera服务的输出
│   ├── dumpsys_media.player.txt # dumpsys media.player服务的输出
│   ├── dumpsys_meminfo.txt    # dumpsys meminfo服务的输出
│   └── dumpsys_SurfaceFlinger.txt # dumpsys SurfaceFlinger服务的输出，经常用来卸载排查黑屏问题，检查rdpview的显示区域和是否在最上层
├── history_logs
│   ├── 2026-02-27_17.37.28.tar.gz # 以备份时间命名的备份文件，2026-02-27_17.37.28打包的终端日志文件，可能有多个
├── kernel
│   └── dmesg.txt  # dmsg打印的内核日志
├── last_logcat.txt   # logcat.txt的备份文件
├── logcatDump
│   ├── 2025-08-30_11.30.25.gz  # 以备份时间命名的备份文件，2025-08-30_11.30.25打包的终端日志文件，可能有多个
├── logcat.txt   # android系统的日志文件
├── other
│   ├── hdmi-edid.bin # hdmi显示器的edid 数据
│   ├── rtc_plan.xml   # 定时开关机计划配置
│   └── vga-edid.bin  # vga显示器的edid 数据
├── prop.txt   # 系统属性
├── recovery
│   ├── last_flag
│   ├── last_install # 上次的安装日志
│   ├── last_kmsg    # 上次的内核日志
│   ├── last_kmsg.*  # last_kmsg的备份文件，存在多个，*表示数字
│   ├── last_locale
│   ├── last_log     # 上次的升级日志
│   ├── last_log.*   # last_log文件备份，存在多个，*表示数字
└── sysinfo.txt # 系统信息

```

**关键流程日志实锚点（VDI 5.9.6R1 源码 + 真实样本核对）**

> 来源：《Android8 瘦终端关键日志与异常日志说明》，结合源码与真实样本日志生成。
> 样本实报客户端版本 `4.5.0.0`、Service `4.3.0.0`、固件 `5.9.1.3015`。
>
> **证据分级**：`⭐` = 该日志串已在样本 `logcat.txt` 中**逐字命中**，可作为"日志中看到"引用；
> 无 `⭐` 者依源码产出、本样本未采到或为条件分支，**只能用于反向定位**，不得表述为实测。
>
> **日志行格式**：`MM-DD HH:MM:SS.mmm  PID  TID L TAG: msg {method:line}`。
> **`{method:line}` 是日志原文，不是文档的源码引用**——grep 时连同花括号保留，可与源码交叉核对。
> 定位时先按 TAG 过滤（同一 `logcat.txt` 混着 TCAgent 与 EasyConnect 两个 APK 的输出）。
>
> **三层架构（先分层再定位，否则会找错进程）**：接入/受管层 = **TCAgent**（独立 PID）；
> 用户层 = **EasyConnect**（独立 PID）；会话层 = 同进程内 `libspice.so`（**无独立会话进程**）。
> EasyConnect 是单进程多线程：主线程负责 UI，`TgsConn` 收发与 TsComm 配置查询各占独立 TID——
> 跨 TID 比对时序前先确认是不是同一线程，否则会把并发日志看成串行因果。
>
> **资源支持范围**：android8 与 android4 一致，**仅支持 sbc1 远程应用（NGS 协议）**，
> **不支持 sbc2 / pc 工作站**。

### 日志文件清单与关键 TAG

| 日志文件 | 产出进程 / PID（本样本） | 说明 |
|---------|---------|------|
| `logcat.txt` | 全系统 logcat 汇总 | **最核心**。TCAgent(939)、EasyConnect(1164)、系统(401) 三方日志都在里面，靠 `PID` 与 `TAG` 区分 |
| `debuggerd.txt` | `debuggerd -b <pid>` | 进程栈快照（本样本为 `com.sangfor.vpn.client.thinec` 1164 的线程栈），用于卡死/ANR 时看 native 线程卡在哪 |
| `dumpsys/dumpsys_activity.txt` | `dumpsys activity` | 当前 `mResumedActivity` 可确认客户端停在哪个 Activity（本样本 = `RdpViewActivity`） |
| `dumpsys/dumpsys_input.txt` `dumpsys_meminfo.txt` `dumpsys_cpuinfo.txt` | `dumpsys` | 输入设备、内存、CPU 快照，配合"输入无响应/卡顿"排查 |
| `dumpsys/dumpsys_SurfaceFlinger.txt` | `dumpsys SurfaceFlinger` | 显示合成层，黑屏/花屏时看层是否存在 |
| `prop.txt` | `getprop` | 关键属性：`sys.ec.which_activity`（当前界面：`auth`/`rcnav`/`rdp`）、`sys.logcat.dump.file`（转储文件名） |
| `sysinfo.txt` | `usbiptool list -l` | 终端本地 USB 设备枚举（与外设/U盘/高拍仪问题对照） |
| `kernel/dmesg.txt` | 内核环形缓冲 | 网口 up/down、USB 插拔、显示子系统（Rockchip VOP/HDMI）异常 |
| `other/vga-edid.bin` `hdmi-edid.bin` | EDID 原始数据 | 显示器分辨率/时序能力，分辨率不符时查 |
| `other/rtc_plan.xml` | VDC 下发的 RTC 计划 | 开关机计划（`MSG_SET_RTC_PLAN` 下发） |
| `logcatDump/*.gz`（111 个，2025-08-30 ~ 2026-04-14） | 历史 logcat 滚动转储 | 历史故障回溯用；文件名即转储时刻，当前转储名见 `prop.txt` 的 `sys.logcat.dump.file` |
| `history_logs/*.tar.gz` | 历次完整日志打包 | 内含 `log/logcat.txt`、`log/dumpsys/`、`log/kernel/dmesg.txt`、`log/pstore/` 等，整包留档 |
#### 本样本涉及的关键 TAG（按出现频次）
| TAG | 进程 | 所属 | 用途 |
|-----|------|------|------|
| `TGS` / `TGS_CONN` / `TGS_RENDER` / `TGS_SERVICE` / `TGS_ALSA` / `TGS_RDPDR` / `TGS_DVC` / `TGS_ZRSOFT` | EasyConnect 1164 | `libspice.so`（SPICE 虚拟桌面） | 虚拟桌面通道、渲染、音频、USB 重定向、DVC 重定向 |
| `TgsConn` | EasyConnect 1164 (tid 1300~1320) | Java 侧会话桥接 | TGS 连接建立、消息收发、策略下发（`sendIpAndPort`、`sendVDeskAuthInfo`） |
| `TsComm` / `TsCommVDI40Base` | EasyConnect 1164 (tid 1263) | 资源配置请求（TS 协议） | 握手 VDC、请求/接收虚拟桌面详细配置 |
| `TCAgentService` | TCAgent 939 | 终端 Agent 主服务 | AIDL 服务端、网络变化、重连、AIDL 调用（`aidl ...`） |
| `TCAgentSystem` | TCAgent 939 | 协议/长连接 | Hello/Logon/SetConf 处理、校时、壁纸、长连接状态 |
| `TCAgentSocket` / `TCProtocol` / `RecvThread` | TCAgent 939 | TCP + 协议层 | socket 建连、握手、接收主循环 |
| `TCAgentNetDetect` / `NetWorkMonitor` | TCAgent 939 | 网络检测 | 网络可用性、VDC UUID 请求、切网 |
| `LaunchProxy` | TCAgent 939 | 启动代理（HOME） | 开机拉起 Loading / EasyConnect |
| `TCAgentProxy` | EasyConnect 1164 | AIDL 客户端 | 绑定 TCAgent 服务、获取 VDC 地址 |
| `ConnectActivity` / `AuthActivity` / `RcNavActivity` / `RcGrpFragment` / `RcListFragment` | EasyConnect 1164 | 界面层 | 启动、认证、资源列表、资源分组 |
| `Authentication` / `network`（`HttpConnect`） | EasyConnect 1164 | HTTP 认证 | 预认证、认证应答 XML 解析、HTTP 连接 |
| `RdpManager` / `RdpSession` / `RdpView` / `RdpViewActivity` / `RdpViewToolBar` | EasyConnect 1164 | 会话层（Java） | 资源访问、会话状态机、显示 Surface、工具栏 |
| `SangforUpdater` | 1149 | 独立 APK | 固件/组件下载升级 |
| `ReduSession` | EasyConnect 1164 | `libredu.so`（极域广播） | 屏幕广播接收 |
---

### 正常流程（14 条链路）


#### 正常 1 VDI 客户端启动（开机 → LaunchProxy → Loading → TCAgent → EasyConnect）


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| VDI客户端启动 | 开机 HOME 进入启动代理 | `LaunchProxy: Init LaunchProxy, get launcher action guide` | logcat.txt | ⭐`LaunchProxy.onCreate:128`。`com.sangfor.tcagent/.launcher.LaunchProxy` 作为 HOME，开机第一站 |
| VDI客户端启动 | 启动代理决定动作 | `LaunchProxy: is allow home:false, is auto start ec:true` | logcat.txt | ⭐`LaunchProxy.startLaunchExec:184`。`action=guide` 先起 Loading，`action=ec` 起 EasyConnect |
| VDI客户端启动 | 拉起 Loading 引导页 | `LaunchProxy: start Loading Activity by Launch activity!` | logcat.txt | ⭐`LaunchProxy.startActivity:216`。首次/待配置时插 Loading |
| VDI客户端启动 | 拉起 EasyConnect | `LaunchProxy: start EasyConnect Activity by Launch activity!` | logcat.txt | ⭐`LaunchProxy.startActivity:226`。其后 AM 会打 `START ... /.ConnectActivity` |
| VDI客户端启动 | 侧载/精简系统应用 | `LaunchProxy: <pkg> is disabled.` | logcat.txt | ⭐`LaunchProxy.disableAPPs:298`。批量禁用无关系统应用（系统稳定性相关，非故障） |
| VDI客户端启动 | 初始化终端网络 | `LaunchProxy: [wifi devices] init internet close eth0` | logcat.txt | ⭐`LaunchProxy.initNetwork:334`。**双网口终端**按策略先关 eth0 走 wifi（对应工作流 §3.27 双网切换） |
| VDI客户端启动 | EasyConnect 进程创建 | `ActivityManager: Start proc 1164:com.sangfor.vpn.client.thinec/1000 for activity .../.ConnectActivity` | logcat.txt | ⭐PID 1164 即本次客户端进程；**后续所有 EasyConnect 日志都在这条之后** |
| VDI客户端启动 | VDI 客户端启动 | `ConnectActivity: 开始启动EasyConnect应用。` | logcat.txt | ⭐`ConnectActivity.onCreate:121`（`R.string.start_easyconnect`）。客户端启动入口 |
| VDI客户端启动 | 加载 native 插件 | `TGS: tgs logger set level, level is 2.` / `BASE: ===== register android objects =====` | logcat.txt | ⭐`tgs_logger_set_level:349` / `aec_register_android_objects:53`。`libspice` 等 so 被加载进 EasyConnect 进程（**无独立会话进程**） |
| VDI客户端启动 | 绑定TCAgent服务 | `TCAgentProxy: bindTCAgentService.` | logcat.txt | ⭐`TCAgentProxy.bindTCAgentService:167`。`ConnectActivity.onResume:220` 发起 bindService |
| VDI客户端启动 | 绑定TCAgent服务 | `TCAgentProxy: success to bind TCAgent service.` | logcat.txt | ⭐`TCAgentProxy.bindTCAgentService:203`。成功绑定，通过 aidl 连接 TCAgent |
| VDI客户端启动 | 连接TCAgent服务 | `TCAgentProxy: on tcagent service connected.` | logcat.txt | ⭐`TCAgentProxy.onServiceConnected:1149`。**AIDL 服务连接就绪**，此后才能取 VDC 地址 |
| VDI客户端启动 | 重复绑定检测 | `TCAgentProxy: EC has binded TCAgent.` | logcat.txt | ⭐`TCAgentProxy.bindTCAgentService:194`。二次 bind 直接返回（正常，不重复连接） |
| VDI客户端启动 | 版本校验 | `ConnectActivity: current version:4.5.0.0, suport min version:1.0.0.0, Service version:4.3.0.0` | logcat.txt | ⭐`ConnectActivity.onPostExecute:922`。**版本兼容判定**，Service 版本低于最小支持版本时被拦 |

#### 正常 2 终端 Agent（TCAgent）连接 VDC —— 独立于用户会话的"管理通道"


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| TCAgent连接VDC | Agent 服务创建 | `TCAgentService: TCAgentService onCreate!` | logcat.txt | ⭐`TCAgentService.onCreate:626`。TCAgent 为独立 APK 常驻 Service（uid=system） |
| TCAgent连接VDC | IP 状态监听就绪 | `TCAgentService: startIPStatusNotification` | logcat.txt | ⭐`startIPStatusNotification:1243`。开启网络/IP 变更监听 |
| TCAgent连接VDC | 网络检测启动 | `TCAgentNetDetect: agent net detect mod start sucess!` / `tcagent net detect thread start` | logcat.txt | ⭐`start:99` / `DetectThread.run:390`。网络检测线程启动 |
| TCAgent连接VDC | 网络可用 | `TCAgentNetDetect: onReceive state: network ok` | logcat.txt | ⭐`onAvailable:264`。网络可用触发检测 |
| TCAgent连接VDC | 重新配置终端 IP 成功 | `TCAgentNetDetect: may be reset eth address and reset is success!` | logcat.txt | ⭐`notifyNetChangedSucess:593`。终端地址被重新下发并生效 |
| TCAgent连接VDC | 收到重连消息 | `TCAgentService: recv reconnect msg.` / `handleReconnect:false` | logcat.txt | ⭐`handleMessage:1285` / `handleReconnect:1572`。网络就绪后触发连接任务 |
| TCAgent连接VDC | 开始连接 VDC | `TCAgentService: setConnecting true onPreExecute` | logcat.txt | ⭐`onPreExecute:756`。进入连接中的状态机 |
| TCAgent连接VDC | 检查环境取地址 | `TCAgentService: ipAddress:null` → `wifi ipAddress:172.31.12.78` → `get vdiadress:172.30.19.247` | logcat.txt | ⭐`checkEnvirment:1185/1193/1201`。**本机 IP 与 VDC 地址的确认点**（选路错误在这里暴露） |
| TCAgent连接VDC | 选用已保存地址 | `TCAgentService: get saved vdi address, 172.30.19.247 isAuthAddress is true` | logcat.txt | ⭐`doInBackground:791`。用历史上报过认证的地址 |
| TCAgent连接VDC | TCP 建连 | `TCAgentSocket: begin to connect to vdi server, address:172.30.19.247` | logcat.txt | ⭐`connectToVdiInner:184`。连接 VDC `:443` |
| TCAgent连接VDC | socket 成功 | `TCAgentSocket: socket connect to host:172.30.19.247, port:443 success.` | logcat.txt | ⭐`connectToVdiInner:257`。TCP 三次握手成功 |
| TCAgent连接VDC | 协议握手 | `TCProtocol: 开始跟VDC服务端握手并建立通信通道。` | logcat.txt | ⭐`handShakeWithService`（`R.string.begin_handshare_with_vdc`） |
| TCAgent连接VDC | 握手成功 | `TCProtocol: 成功的与VDC服务端握手并建立通信通道。` | logcat.txt | ⭐`handShakeWithService`（`R.string.success_handshare_with_vdc`） |
| TCAgent连接VDC | 请求 VDC UUID | `TCAgentNetDetect: request uuid` / `connect url = https://172.30.19.247:443` | logcat.txt | ⭐`requestVdcUUID:1500` / `getUrl:763`。向 VDC 拉取终端唯一标识 |
| TCAgent连接VDC | 进入接收主循环 | `RecvThread: 开始进入协议通信主循环，并与VDC服务端进行通信。` | logcat.txt | ⭐`mainLoop:77`（`R.string.begin_enter_mainloop`）。长连接开始 |
| TCAgent连接VDC | 收到 Hello | `TCAgentSystem: recv Hello message:...vdc_right:268435459...net status thresholds: 40 40 70 30 50 40` | logcat.txt | ⭐`handleHelloMessage:1174`。**服务端能力与网络阈值上报** |
| TCAgent连接VDC | 允许登录 | `TCAgentSystem: Server allow logon!, service type is udm false` | logcat.txt | ⭐`handleHelloMessage:1189`。允许终端登录（`udm` 标识是否为 UDM 场景） |
| TCAgent连接VDC | 校时 | `TCAgentSystem: set time:2026-04-14 17:17:39` | logcat.txt | ⭐`updateLocalTime:1160`。**VDC 下发标准时间**，时间偏差导致的认证失败先看这条 |
| TCAgent连接VDC | 收到 Logon | `TCAgentSystem: recv Logon message:... rights:35000 rightsMask:61311 ... AutoUpdate:false ... Rom version:5.9.1.3005` | logcat.txt | ⭐`handleLogonMessage:1274`。**终端策略与固件版本下发**（对应工作流 §3.4 tcmgr） |
| TCAgent连接VDC | 解析终端配置 | `TCAgentSystem: vdi config:rights:35000 rightsMask:61311 ...` | logcat.txt | ⭐`handleVdiConfig:1844`。配置项逐条解析 |
| TCAgent连接VDC | 心跳间隔 | `TCAgentSystem: mHeartBeatTimeInterval = 30` | logcat.txt | ⭐`handleVdiConfig:1916`。**心跳周期 30s，超时即视为终端离线** |
| TCAgent连接VDC | 长连接建立完成 | `TCAgentSystem: 与VDC服务端协议交互成功并成功建立长连接。` | logcat.txt | ⭐`handleVdiConfig:1969`。**终端在线判定点**（工作流 §3.4：终端离线 ≠ 用户掉线） |
| TCAgent连接VDC | 连接任务完成 | `TCAgentService: TCAgent is connected!` + `setConnecting false onPostExecute` | logcat.txt | ⭐`doInBackground:763` / `onPostExecute:842`。连接状态置空 |
| TCAgent连接VDC | 终端序列号 | `TCAgentSystem: Device serial number:7PQ5350088 Local ROM version:5.9.1.3015 Newest avilable ROM version:5.9.1.3005` | logcat.txt | ⭐`checkRomUpdate:1375`。**hardsn 定位依据**（切课/终端认证按 SN 匹配） |
| TCAgent连接VDC | 请求壁纸 | `TCAgentSystem: request wallpaper` → `setWallpaper success:/data/sangfor-wallpaper.jpg` | logcat.txt | ⭐`handleDevCustomUI:1791` / `setWallpaper:2169`。终端主题壁纸下发 |
| TCAgent连接VDC | 校时定时器 | `TCAgentSystem: start TimeQuery!!!` / `stop TimeQuery!!!` | logcat.txt | ⭐`startTimeQueryTimer:2264` / `stopTimeQuery:2279`。周期性校时（工作流 §3.5 timequery） |

#### 正常 3 VDI 客户端登录认证（EasyConnect → AuthActivity → VDC）


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 用户认证 | 取 VDC 地址（AIDL） | `TCAgentService: aidl getVdiAddress 172.30.19.247` / `aidl getLinedVdiAddress https://172.30.19.247:443` | logcat.txt | ⭐`getVdiAddress:456` / `getVdiLinedAddr:463`。客户端通过 AIDL 从 TCAgent 取选路地址 |
| 用户认证 | 停止校时（切前台） | `TCAgentService: aidl stopTimeQuery called!` | logcat.txt | ⭐`stopTimeQuery:425`。进入交互界面时停后台校时 |
| 用户认证 | 进入认证界面 | `AuthActivity: 进入认证界面并准备用户登录流程。` | logcat.txt | ⭐`AuthActivity.onCreate:1951`（`R.string.start_auth_activity`） |
| 用户认证 | 认证参数 | `AuthActivity: mInitialAuth:1,guestauth:false,mAuthWinType:1` | logcat.txt | ⭐`onCreate:2028`。初始认证类型/窗口类型 |
| 用户认证 | 预认证 URL | `Authentication: preAuthenticate url: https://172.30.19.247:443/por/login_auth.csp` | logcat.txt | ⭐`preAuthenticate:252`。**认证请求地址，端口/地址错误在此暴露** |
| 用户认证 | 认证应答 XML | `Authentication: xml: <?xml version="1.0" encoding="utf-8"?><Auth><Result>2</Result><CurAuth>1</CurAuth><NextAuth>4</NextAuth>...` | logcat.txt | ⭐`parseResult:361`。**`Result`/`NextAuth` 决定多因子认证走向**（见 1.3） |
| 用户认证 | 认证后置处理 | `AuthActivity: doPreAuthSuccess` → `check auto login` | logcat.txt | ⭐`doPreAuthSuccess:1507/1513`。预认证成功，判断自动登录 |
| 用户认证 | 认证成功（UI 层） | `Authentication: xml: ...<Result>1</Result>...` 后跳转 `RcNavActivity` | logcat.txt | ⭐`Result=1` 表成功；客户端无"登录成功"字样，**以 XML Result 与 rclist 初始化判断** |
| 用户认证 | 设置当前界面属性 | `TCAgentService: aidl setPropValue, key:sys.ec.which_activity, value:auth` → 之后 `value:rcnav` → `value:rdp` | logcat.txt | ⭐`setProp:476`。**用 `getprop sys.ec.which_activity` 可快速判断客户端停在哪个界面** |

#### 正常 4 多因子 / 短信 / 硬件特征码认证（AuthActivity → 二次认证）


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 二次认证 | 需要下一因子 | `Authentication: xml: ...<Result>2</Result><NextAuth>4</NextAuth><IsBindTOTP>0</IsBindTOTP>...` | logcat.txt | ⭐`parseResult:361`。`Result=2` 表示需继续认证，`NextAuth=4` 指向下一认证方式 |
| 二次认证 | 硬件特征码待审 | `Authentication: xml: ...<Result>2</Result><Note><![CDATA[硬件特征码已提交，请等待管理员审批！]]></Note>` | logcat.txt | ⭐`parseResult:361`。**终端未绑定，需 VDC 管理员审批**（工作流 §3.4 高频问题） |
| 二次认证 | 回车提交 | `AuthActivity: keyCode == 160` / `KeyEvent.KEYCODE_ENTER` | logcat.txt | ⭐`onKey:641/655`。瘦终端键盘回车触发提交 |
| 二次认证 | 认证方式切换日志 | `AuthActivity: current auth type: <t> last auth type:<p>` | logcat.txt | `AuthActivity`。多因子切换时比对（本样本未触发该分支） |
| 证书认证 | 证书文件选择 | `AuthActivity: Using cert file: <name>` | logcat.txt | `AuthActivity`。证书认证场景（工作流 §3.3） |
| 证书认证 | 证书认证失败 | `CertAuth: JNI doCertAuth failed!` / `HTTPS request failed, respond code: <n>` | logcat.txt | `CertAuth:66/78`。证书认证失败点（本样本走用户名认证，未触发） |

#### 正常 5 获取资源列表与配置（RcNavActivity → RcGrpFragment / RcListFragment）


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 资源列表 | 进入资源界面 | `RcNavActivity: 进入资源管理界面并准备获取资源和配置信息。` | logcat.txt | ⭐`RcNavActivity.onCreate:168`（`R.string.start_resource_activity`） |
| 资源列表 | 获取用户配置 | `RcGrpFragment: 正在获取用户配置信息并初始化。` | logcat.txt | ⭐`RcGrpFragment.run:426`（`R.string.rc_manager_begin_init_conf`） |
| 资源列表 | 获取用户资源 | `RcGrpFragment: 正在获取用户资源信息并初始化。` | logcat.txt | ⭐`RcGrpFragment.run:439`（`R.string.rc_manager_begin_init_rclist`） |
| 资源列表 | 资源初始化成功 | `RcGrpFragment: 成功初始化用户资源和配置等信息。` | logcat.txt | ⭐`RcGrpFragment.run:500`（`R.string.rc_manager_success_to_init`）。**资源页可用判定点** |
| 资源列表 | 处理业务跳转 | `RcListFragment: ec handleBusiness...` → `ec from auth activy.` → `ec goDefaultPage..` | logcat.txt | ⭐`handleBusiness:168/171/173`。认证后进入资源页并走向默认页 |
| 资源列表 | 自动访问默认资源 | `SvpnActivity: visit default rc, id:1` | logcat.txt | ⭐`goDefaultPage:207`。**只有一个资源/默认资源时自动进入** |
| 资源列表 | 上次崩溃判定 | `SvpnActivity: lastCrashOnRdp,activity:-1` | logcat.txt | ⭐`lastCrashOnRdp:359`。`-1` 表示上次非会话中崩溃 |
| 资源列表 | 重复登录取配置 | `TCAgentProxy:  getSettingResolutions()    resolutions.length: 11` | logcat.txt | ⭐`getSettingResolutions:807`。读取终端支持的分辨率列表（注意两处空格） |
| 资源列表 | UDM 场景（条件） | `RcListFragment: UDM scene ...` | logcat.txt | `RcListFragment`。UDM 场景的资源/认证分支（本样本非 UDM） |

#### 正常 6 访问虚拟桌面：查询资源配置（RdpManager → TsCommVDI40）


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 访问桌面 | 开始访问资源 | `RdpManager: begin visit resource of VIRTUALDESK, rcId 1` | logcat.txt | ⭐`RdpManager.visitRC:564`。资源类型（`VIRTUALDESK`/应用）+ 资源 ID |
| 访问桌面 | 获取桌面详细配置 | `RdpManager: 开始获取虚拟桌面的详细配置。` | logcat.txt | ⭐`RdpManager.visitVDesk:626`（`R.string.begin_query_vdesk_conf`） |
| 访问桌面 | 目标 VDC 地址端口 | `RdpManager: InetSocketAddress host:172.30.19.247 port:443` | logcat.txt | ⭐`RdpManager.getVpnAddress:129` |
| 访问桌面 | 与 VDC 握手 | `TsCommVDI40Base: 开始和VDC服务端握手。` | logcat.txt | ⭐`handshake:128`。TS 协议（配置查询）二次握手 |
| 访问桌面 | 握手成功 | `TsCommVDI40Base: 成功的和VDC服务端握手。` | logcat.txt | ⭐`handshake:207` |
| 访问桌面 | 发送配置查询 | `TsCommVDI40Base: 开始向VDC服务端发送获取配置请求信息。` | logcat.txt | ⭐`sendConfQuery:64` |
| 访问桌面 | 接收配置应答 | `TsCommVDI40Base: 开始接收从VDC服务端回复的详细配置信息。` → `success recv Message reply from VDC server.` | logcat.txt | ⭐`recvConfReply:512` / `recvVDIMessage:110` |
| 访问桌面 | 解析桌面信息 | `TsCommVDI40Base: parseVDesktopInfo` → `parseDeskPolicy` → `parsing DeskPolicy...` | logcat.txt | ⭐`parseVDesktopInfo:406` / `parseDeskPolicy:150/163`。**桌面策略解析**（`parseDeskPolicy` 分支本样本未打印，仅有 `parseVDesktopInfo`） |
| 访问桌面 | 查询结果 | `RdpManager: onQueryConfFinished, state:VDI_QUERY_STATE_OK, error:VDI_ERROR_SUCCESS` | logcat.txt | ⭐`onQueryConfFinished:1130`。**核心判定行**：状态 + 错误码（见异常 2.2） |
| 访问桌面 | 配置正常 | `RdpManager: 成功获取到详细的配置信息且虚拟机状态正常。` | logcat.txt | ⭐`onQueryConfFinished:1158`（`R.string.query_conf_success_and_ok`） |

#### 正常 7 虚拟桌面会话建立（TgsConn / RdpSession / libspice）


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 桌面会话 | 会话对象创建 | `RdpSession: 虚拟桌面或者应用开始进入连接流程。` | logcat.txt | ⭐`RdpSession.<init>:104`（`R.string.rdpsession_begin_to_connect`） |
| 桌面会话 | SGAX 图形能力 | `RdpSession: RdpSession: SGAX Graphic = 0` | logcat.txt | ⭐`RdpSession`。`0` = 无 3D 图形加速（走普通渲染，见 §1.10 SGAX） |
| 桌面会话 | TGS 开始连接 | `TGS    : Tgs begin to connect , timeout:1000` | logcat.txt | ⭐`connect:324`（该行 TAG 实为 `TGS`，tid 1300）。Java 侧发起 TGS 连接 |
| 桌面会话 | native 连接开始 | `TGS_CONN: tgs connect start` | logcat.txt | ⭐`atgs_session_connect:844`。native（libspice）连接入口 |
| 桌面会话 | 会话初始化 | `TGS: supported channels:main, display, inputs, cursor, playback, record, usbredir` | logcat.txt | ⭐`spice_session_init:248`。**本端支持的通道集**（工作流 §3.10） |
| 桌面会话 | 会话加密属性 | `TGS: spice enc switch use vdc conf, enable = 0` / `smart encoder info, enable: 0, codec type: 2...` | logcat.txt | ⭐`spice_session_set_enc_prop:2271` / `set_smart_encoder_prop:2297` |
| 桌面会话 | TCP 连接成功 | `TGS: connected to server:17443319505819284685 success.` | logcat.txt | ⭐`spice_tcp_connect:93`。**到虚拟机的 TCP 建连**（连不上=网络层不通） |
| 桌面会话 | 主通道连接成功 | `TGS: main-1:0 channel connect successs, proto:SRAP_LINK_PROTO_TCP mode:SRAP_LINK_MODE_DIRECT ... timeout:3000ms` | logcat.txt | ⭐`spice_channel_coroutine:5360`。每条通道一行（display/inputs/cursor/playback/record/usbredir 各一条，共 6 条） |
| 桌面会话 | 通道构造 | `TGS: channel id:0, type:2, desc:display` | logcat.txt | ⭐`spice_channel_constructed:420`。**本样本共 21 条**（func 1 + usbredir 15 + record 1 + playback 1 + display 1 + cursor 1 + inputs 1），数量偏少=某通道未建 |
| 桌面会话 | 目标虚拟机 | `TGS: main-1:0: vm_id 7175885343023 vm_id_l 0xc418c92f vm_id_h 0x00000686` | logcat.txt | ⭐`spice_channel_set_vmid_capability:303`。**能确认连的是哪台虚拟机** |
| 桌面会话 | 加密能力协商 | `TGS: main-1:0: spice enc prop, enable:0, policy:3ff, method:3` | logcat.txt | ⭐`spice_channel_set_enc_capability:319`。本样本共 6 条 |
| 桌面会话 | agent 已连 | `TGS: agent connected: yes` | logcat.txt | ⭐`set_agent_connected:2011`。虚拟机内 vdagent 在线（剪贴板/USB/显示联动前提） |
| 桌面会话 | 显示器配置 | `TGS: monitor config: #0 1920x1080+0+0 @ 32 bpp` | logcat.txt | ⭐`spice_main_send_monitor_config:1427`。**分辨率/位深** |
| 桌面会话 | 通道列表 | `TGS: main_handle_channels_list, channels num:50` | logcat.txt | ⭐`main_handle_channels_list:2252`。服务端声明的通道总额 |
| 桌面会话 | 连接成功 | `TGS_SERVICE: tgs connect success.` | logcat.txt | ⭐`spiceconn_connect:924`。native 层连接成功 |
| 桌面会话 | 进入主循环 | `TGS    : Tgs start main loop.` / `Tgs end to connect` / `Tgs conn receive msg:1` | logcat.txt | ⭐`startMainLoop:418` / `connect:348` / `onReceiveMessage:2087`（tid 1300）。会话收发线程启动 |
| 桌面会话 | 消息收发 | `TGS    : Tgs conn receive msg:<n>` | logcat.txt | ⭐`onReceiveMessage:2087`。**与虚拟机的协议消息流水**，本样本见 `1`/`3`/`9`/`19` 等（init/显示/策略/能力） |
| 桌面会话 | 状态跃迁 1 | `RdpSession: Session onStatusChange mConnStatus:0 status:20000000, connected = true` | logcat.txt | ⭐`onStatusChange:643`。`0→20000000`：连接中 |
| 桌面会话 | 状态跃迁 2 | `RdpSession: Session onStatusChange mConnStatus:20000000 status:10000000, connected = true` | logcat.txt | ⭐`onStatusChange:643`。`20000000→10000000`：`10000000` = `RDP_STATUS_OK` |
| 桌面会话 | 会话连接成功 | `RdpSession: Session connect success now.` | logcat.txt | ⭐`processConnSuccess:401`。**会话 Layer 成功点，其后进入显示界面** |
| 桌面会话 | 进入显示界面 | `RdpManager: 会话连接成功正在进入显示界面。` | logcat.txt | ⭐`RdpManager.startRdpViewActivity:778`（`R.string.rdpsession_connect_success`） |

#### 正常 8 会话内用户身份与策略下发（TgsConn）


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 会话策略 | 同步分辨率列表 | `TgsConn: 同步分辨率列表` | logcat.txt | ⭐`setRemoteResolutions:1196` |
| 会话策略 | 2K 能力 | `TgsConn:  2k capacity = 1` | logcat.txt | ⭐`set2KCap:1960`。`1` 表示支持 2K（不支持且本地 2K 时会被退出，见 2.2） |
| 会话策略 | 发送 a-desk 信息 | `TgsConn: Send a-desk info to qemu` | logcat.txt | ⭐`sendADeskInfoToQemu:2654`。桌面增强信息下发 |
| 会话策略 | 窗口尺寸变更 | `TgsConn: onSettingsChanged w:1920, h:1080, flag:1, sw:1920, sh:1080 mIsSysLogon:false sysType:172 mFirstConn:true` | logcat.txt | ⭐`windowResize:1905`。**首次连接/分辨率切换的触发点** |
| 会话策略 | 下发给虚拟机的策略 | `TgsConn: send user policy, data:<DesktopPolicy EnableVirPrint="0" EnableUSBWrite="0" EnableVideoRedirect="1" EnableFolderRedirect="1">` | logcat.txt | ⭐`doShutdownVideoRedirect` 等。桌面策略原样打印（`EnableVideoRedirect`=MMR 开关，§1.10） |
| 会话策略 | SpiceConf 策略 | `TgsConn: <SpiceConf RecoverSnapshotEnable="0" HideSysDisk="1" MapParallelPort="1" AntiScreenshot="0" RevCpySize="0" MapClipboard="3"... />` | logcat.txt | ⭐同上。剪贴板/串并口/防截屏/U盘映射开关 |
| 会话策略 | 磁盘映射策略 | `TgsConn: <DiskMapConf LocalDiskRight="3" LocalCDRight="3" USBStoreRight="3" USBCDRight="3"/>` | logcat.txt | ⭐同上。**本地磁盘/光驱/U 盘的映射权限** |
| 会话策略 | USB 设备规则 | `TgsConn: <UsbDeviceRule MaxMap="12" ClassFilter="3,*,1;3,*,2;9,*,*;" />` | logcat.txt | ⭐同上。USB 类过滤规则 |
| 会话策略 | 声卡白名单 | `TgsConn: <AudioList><Dev ID="0d8c:0105" Desc="usb record" Ep="82" Aligned="4" ></Dev>...` | logcat.txt | ⭐同上。**录音/放音指定设备**（无声问题对照） |
| 会话策略 | 下发 VDC 地址端口 | `TgsConn: Send ip(https://172.30.19.247<乱码>) and port(443) to vm,url:172.30.19.247:443` | logcat.txt | ⭐`sendIpAndPort:1594`。内嵌套/SSO 转发的地址（工作流 #49/#51） |
| 会话策略 | 上报客户端类型 | `TgsConn: sendClientType: 3` / `recv agent msg support sagx2.0` | logcat.txt | ⭐`sendClientType:1504` / `onReceiveMessage:2171`。能力协商 |
| 会话策略 | 会话内域账号信息 | `TgsConn: mFirstConn:true name:hgly domain:Win11-0117 reset:false` | logcat.txt | ⭐`onReceiveMessage:2112`。**虚拟机内登录状态与计算机名** |
| 会话策略 | 客户端信息上报 | `TgsConn: sendVDeskClientInfo: IP:172.31.12.78; version:5.9.1.3015` | logcat.txt | ⭐`sendVDeskClientInfo:1421`。终端 IP/版本上报 |
| 会话策略 | SSO 登录信息 | `TgsConn: sendVDILogonWinInfo: options.loginMode:1, loginUsername:hgly117 ... mRCInfoAuthdomain:hbsunnytomo.com ...` | logcat.txt | ⭐`sendVDILogonWinInfo:1348`。**虚拟桌面单点登录（#51）凭据下发** |
| 会话策略 | 认证信息 | `TgsConn: sendVDeskAuthInfo:options.loginMode:1, loginUsername:hgly` | logcat.txt | ⭐`sendVDeskAuthInfo:1459` |
| 会话策略 | 硬件序列号 | `TgsConn: sendHardSNInfo: SN:7PQ5350088` | logcat.txt | ⭐`sendHardSNInfo:1491`。终端认证/绑定依据 |

#### 正常 9 会话显示与界面生命周期（RdpViewActivity / RdpView）


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 显示界面 | 进入会话界面 | `RdpViewActivity: ===== onCreate() =====` | logcat.txt | ⭐`RdpViewActivity.onCreate:193` |
| 显示界面 | 会话界面提示 | `RdpViewActivity: 进入会话界面即显示虚拟桌面或者应用内容。` | logcat.txt | ⭐`onCreate:194`（`R.string.loading_rdpview_activity`） |
| 显示界面 | 布局尺寸 | `RdpViewActivity:  initRdpLayout get Real Display width 1920 height 1080` | logcat.txt | ⭐`initRdpLayout:397`（注意前缀空格）。**实际显示尺寸** |
| 显示界面 | 水印设置 | `RdpViewActivity: WaterMarkSetting=0` / `WaterMark is not enabled` | logcat.txt | ⭐`initWaterMarkView:461/475`。水印开关（工作流 §3.12） |
| 显示界面 | Surface 就绪 | `RdpViewActivity: ===== onResume() =====` | logcat.txt | ⭐`onResume:570` |
| 显示界面 | 绘制表面创建 | `RdpView : ===== surfaceCreated() =====` | logcat.txt | ⭐`RdpView.surfaceCreated:188`。**显示画布创建，黑屏时这是第一判据** |
| 显示界面 | 绘制表面尺寸 | `RdpView : ===== surfaceChanged() ===== : width 1920 height 1080` | logcat.txt | ⭐`RdpView.surfaceChanged:194` |
| 显示界面 | 获得焦点 | `RdpViewActivity: ===== onWindowFocusChanged() ===== :  has focus.` | logcat.txt | ⭐`onWindowFocusChanged:783` |
| 显示界面 | 会话窗口展示 | `ActivityManager: Displayed com.sangfor.vpn.client.thinec/...RdpViewActivity: +582ms` | logcat.txt | ⭐系统侧确认窗口已显示（+耗时） |
| 显示界面 | 工具栏状态 | `RdpSession: onShowToolBar = false, arg1 = 1, arg2 = 1000` | logcat.txt | ⭐`RdpSession.onShowToolBar:709/714`。悬浮工具栏显隐（`RdpViewToolBar: need show network state` 本样本未打印） |
| 显示界面 | 工具栏状态机 | `RdpViewToolBar: [ToolBar]: from <a> to <b>` | logcat.txt | `RdpViewToolBar:900`。工具栏状态切换（本样本未触发） |
| 显示界面 | 退出会话界面 | `RdpViewActivity: ===== onDestroy() =====` + `退出会话界面返回到资源管理界面。` | logcat.txt | `onDestroy:699/722`（`R.string.finish_rdpview_activity`）。**本样本会话未退出，未采到该行** |

#### 正常 10 输入 / 键盘鼠标 / 外设映射（TGS inputs · usbredir）


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 输入外设 | 键鼠检测 | `TGS: evdev /dev/input/event2 has EV_KEY set but not a keyboard` | logcat.txt | ⭐`spice_check_keyboard_or_mouse:3711`。本样本共 6 条 |
| 输入外设 | 本地 HID 判定 | `TGS: device 3-1.4 is local hid device` | logcat.txt | ⭐`spice_is_local_hid_device:3985`。**判定为"本地设备"则不重定向**（工作流 §3.24 核心判据） |
| 输入外设 | USB 设备识别 | `TGS: 3  address:3  vid:17ef pid:608d  manufacturer:PixArt  product:Lenovo USB Optical Mouse` | logcat.txt | ⭐`spice_usb_device_get_product:2751`。已识别设备清单（注意 `3  address:3` 前无 `bus:`） |
| 输入外设 | USB 热插拔添加 | `TGS: hotplug  device added 17ef:608d bcdDevice:0100 arrive` | logcat.txt | ⭐`spice_usb_device_manager_add_dev:1523`。**设备被枚举到才有此条；没有=HAL 层没拿到设备** |
| 输入外设 | HUB 忽略 | `TGS: hotplug arrive usb device 1d6b:0001 is HUB ,ignore it !` | logcat.txt | ⭐`spice_usb_device_manager_add_dev:1490`。HUB 正常忽略 |
| 输入外设 | 热插拔回调 | `TGS: hotplug_idle_cb event:1.` | logcat.txt | ⭐`spice_usb_device_manager_hotplug_idle_cb:1712` |
| 外设枚举 | 终端侧 USB 列表 | `sysinfo.txt`: `usbiptool list -l` 列出 `busid 2-1/3-1/3-1.4` | sysinfo.txt | 终端 OS 视角的 USB 设备，用于与 `TGS` 侧枚举对照 |
| 外设重定向 | USB 重定向注册 | `TGS: [usbredir] didn't set ec.atgs.usbredir.lz4 or its value is invalid` | logcat.txt | ⭐`switch_init_with_android_property:359`。未配置 lz4 压缩（非故障） |
| 触摸屏 | 输入设备信息 | `dumpsys/dumpsys_input.txt` 中的 InputDevice 列表 | dumpsys/dumpsys_input.txt | 触摸屏是否被系统识别（点击偏移先查这里与分辨率） |

#### 正常 11 音频 / 视频重定向（MMR）/ SGAX / 极域广播


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 音频 | 播放通道创建 | `TGS: channel id:0, type:5, desc:playback` | logcat.txt | ⭐`spice_channel_constructed:420`。playback 通道存在才有放音 |
| 音频 | 录音通道创建 | `TGS: channel id:0, type:6, desc:record` | logcat.txt | ⭐同上。record 通道 = 录音能力 |
| 音频 | 声卡选择 | `TGS: TGS-ALSA spice_alsa_select_device stream 0 use card 0: rockchipRKES831 [rockchip,RKES8316] []` | logcat.txt | ⭐`spice_alsa_select_device:488`。**无声问题必看：选中的声卡是否与实际输出一致** |
| 音频 | audio 动作 | `TGS: native_notify_audio_action,  action:2` | logcat.txt | ⭐`native_notify_audio_action:1886` |
| 视频重定向 | MMR 策略 | `TgsConn: user policy:linkMode:1 mix264Enable:true proxy:true enableVideoOpt:false` → 替换后 `EnableVideoRedirect="0"` | logcat.txt | ⭐`doShutdownVideoRedirect:301`。**`EnableVideoRedirect` 决定是否 MMR 本地硬解**（工作流 §3.21） |
| 视频重定向 | 帧率/码率 | `TGS: frameRate_3d60;jpegCompPercent100;cacheSize:100;frameRate:0;bitRate_3d:20;...` | logcat.txt | ⭐`TsCommVDI40.setOptions:406`。显示/视频参数 |
| SGAX 3D | 图形卡检测 | `RdpViewActivity: initSgaxLayout: VM_GRAPHIC_CARD_NOT_FOUND` | logcat.txt | ⭐`initSgaxLayout`。**无 3D 显卡→SGAX 不启用**（工作流 §3.19，`SGAX Graphic = 0` 同源） |
| SGAX 3D | 3D 能力协商 | `TGS_DVC: "ngs_set_sgax_graphic_caps: sgax_graphic = 0"` | logcat.txt | ⭐`ngs_set_sgax_graphic_caps:1430`。`0` = 无 SGAX 能力 |
| 极域广播 | 广播初始化 | `ReduSession` / `redu agent looper enter.` / `[REDU_INFO]redu_init_callback: redu init...` | logcat.txt | ⭐`libredu`。广播接收初始化（工作流 §3.22） |
| 极域广播 | 广播会话视图 | `ReduSession: redu online session get redu view layout.id: 2131558509` | logcat.txt | ⭐`libredu`。收到广播并获取渲染视图 |
| 极域广播 | 广播消息 | `[REDU_INFO]redu_process_callback: redu process callback NVC_REDU_MSGTYPE_VC_NEW` | logcat.txt | ⭐`libredu`。收到新的广播流 |

#### 正常 12 网络检测 / 双网切换 / 校时


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 网络检测 | 网络类型变化 | `TCAgentService: on network type change, current (type:WIFI, status:disconnect)` | logcat.txt | ⭐`onNetworkTypeChange:128`。**当前网络类型与状态** |
| 网络检测 | 网络状态回调 | `TCAgentNetDetect: onReceive state:0, detecting:false, detectThread : false` | logcat.txt | ⭐`onReceive:278`。`state: network ok` 为可用 |
| 网络检测 | 检测事件 | `TCAgentNetDetect: recveive detect event, 2` | logcat.txt | ⭐`DetectThread.run:411`。事件类型（`2`=网络变化） |
| 网络检测 | 等待 eth 就绪 | `TCAgentNetDetect: now wait eth up!` | logcat.txt | `waitEthReadyCond:621`（本样本未触发）。**有线网口未就绪时等待** |
| 网络检测 | eth 就绪 | `TCAgentNetDetect: now maybe eth up fininsh!` | logcat.txt | `waitEthReadyCond:635`（本样本未触发） |
| 网络检测 | eth 状态 | `TCAgentNetDetect: eth connect state:<n>` | logcat.txt | `isEthReady:611`（本样本未触发） |
| 双网切换 | 切到 wifi | `RdpSession: [wifi devices]send switch network to wifi msg` | logcat.txt | `RdpSession`。会话中 eth 中断切 wifi（工作流 §3.27） |
| 双网切换 | eth 超时切 wifi | `RdpSession: [wifi devices] eth0 reconnect timeout 30s, switch to wifi` | logcat.txt | `RdpSession`。30s 未恢复才切 |
| 双网切换 | eth0 接口 | `IpManager.eth0: starting IpManager(eth0): mNetworkInfo=[type: Ethernet[], state: UNKNOWN/IDLE, ... extra: 8c:32:23:62:09:77 ...]` | logcat.txt | ⭐系统侧 eth0 MAC/IP 分配。双网口排查基础 |
| 校时 | 客户端请求校时 | `TCAgentService: aidl startTimeQuery session(MjQ3Owz_c0-Nfa8C)` | logcat.txt | ⭐`startTimeQuery:412`。进入会话后启动会话级校时 |
| 校时 | 服务端时间 | `TCAgentSystem: set time:2026-04-14 17:17:39` | logcat.txt | ⭐`updateLocalTime:1160`。**时间偏差是认证失败高频原因** |
| 校时 | 定时校时启停 | `TCAgentSystem: start TimeQuery!!!` / `stop TimeQuery!!!` | logcat.txt | ⭐`startTimeQueryTimer:2264` / `stopTimeQuery:2279` |
| 保活模式 | 性能模式 | `TCAgentService: aidl setTurboMode called, enabled:true` | logcat.txt | ⭐`setTurboMode:431`。会话期开启性能/保活模式 |

#### 正常 13 客户端 / 固件升级（SangforUpdater · TCAgentSystem）


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 升级 | 升级服务收到命令 | `SangforUpdater: onStartCommand cmd = 0` / `cmd = 1..4` | logcat.txt | ⭐独立 APK（PID 1149）升级命令流水 |
| 升级 | 下载地址 | `SangforUpdater: url = https://172.30.19.247:443/por/down_tcrom.csp?file=SF-ZW-RK32-5.9.1.3005.zip&clientver=5.9.1.3015` | logcat.txt | ⭐升级包下载地址与客户端版本 |
| 升级 | 下载应答 | `SangforUpdater: code = 200` / `file length: 394047702` | logcat.txt | ⭐HTTP 200 与包大小 |
| 升级 | 自动升级开关 | `SangforUpdater: allowPerproty = persist.tc.allow.autoupdate` / `value = false` | logcat.txt | ⭐**自动升级被关闭**（属性 `persist.tc.allow.autoupdate`） |
| 升级 | 待下载包 | `TCAgentSystem: TCPackageInfo :  size:394047702 name:SF-ZW-RK32-5.9.1.3005.zip` | logcat.txt | ⭐`downloadDump:1575`。TCAgent 侧确认要下载的包 |
| 升级 | 发起下载 | `TCAgentSystem: Send start rom update service request` | logcat.txt | ⭐`handleLogonMessage:1325`。拉起升级服务 |
| 升级 | 终端名请求 | `TCAgentSystem: request guest name` → `handle guest name reply, code: 0, ... guestName: 7PQ5350088` | logcat.txt | ⭐`requestGuestNameInfo:1127` / `handleGuestNameMessage:297` |

#### 正常 14 课表切换 / 关机重启 / 锁屏（TCAgent 通道）


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 课表切换 | 切课即注销重登 | 需配合 VDC 侧 `edu_chagrc_service`；终端侧看 `TCAgentService` 是否收到重连/指令 | logcat.txt | 工作流 §3.23。切课表现为会话中断、客户端重新走 §1.0~1.6 |
| 关机重启 | RTC 计划下发 | `TCAgentService: recv MSG_SET_RTC_PLAN msg` | logcat.txt | ⭐`handleMessage:1377`。开关机计划落到 `other/rtc_plan.xml`（`setRtcPlan` 后续日志本样本未打印） |
| 锁屏密码 | 锁屏密码设置 | `ScreenLocker: set lock screen password!` | logcat.txt | ⭐`setLockPassword:26`。VDC 下发锁屏策略后系统侧生效 |
| 锁屏策略 | 锁屏开关解析 | `TCAgentSystem: [handleLockpwdInfo] set SETTINTS_LOCK_PWD` / `set SETTINTS_ALLOW_LOCK_PWD` | logcat.txt | ⭐`handleLockpwdInfo:1661/1665`。锁屏策略逐项落地 |
| USB 1.x | USB 调度 | `TCAgentSystem: handleUSB1XSchedule cmd:echo 1 > /sys/module/dwc_otg/parameters/g_rkpatch_flag` | logcat.txt | ⭐`handleUSB1XSchedule:1761`。USB1.x 兼容调度 |
| 网络下发 | 静态 IP 下发 | `TCAgentSystem: recv SetConf message:... ipaddr:0.0.0.0 netmask:0.0.0.0 gateway:0.0.0.0 dns1:0.0.0.0 ... attr:8` | logcat.txt | ⭐`handleSetConfMessage:683`。**VDC 下发的终端网络配置**（全 0 表示未下发 IP） |

---

### 异常日志（按层归类，3 类）


#### 异常 1 TCAgent（终端 Agent）异常 —— 影响"终端在线/受管"


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| TCAgent连接VDC | VDC 地址选路失败 | `线路选路失败，配置的VDC地址可能是个无效地址。` | logcat.txt | `R.string.select_line_handle_failed`（`strings.xml`）。地址/网口配错 |
| TCAgent连接VDC | 连接 VDC 失败 | `TCAgent连接VDC设备失败` | logcat.txt | `R.string.tc_connect_vdc_failed`（`strings.xml`）。连接任务整体失败 |
| TCAgent连接VDC | socket 连接失败 | `TCAgentSocket: socket connect failed: <e>` | logcat.txt | `TCAgentSocket.connectToVdiInner`。TCP 建连失败（网络不通/端口被拦） |
| TCAgent连接VDC | 连接超时 | `TCAgentSocket: connect timeout: <e>` | logcat.txt | `TCAgentSocket.connectToVdiInner`。可达但 VDC 未响应 |
| TCAgent连接VDC | 发送 Hello 失败 | `向VDC服务端发送Client Hello包失败` | logcat.txt | `R.string.handshake_send_client_hello_failed`。握手第一步失败 |
| TCAgent连接VDC | 接收 Hello 失败 | `从VDC服务端接收Server Hello包失败` | logcat.txt | `R.string.handshake_recv_server_hello_failed` |
| TCAgent连接VDC | Hello 校验失败 | `校验从VDC服务端接收到Server Hello包无效` | logcat.txt | `R.string.check_server_hello_data_failed`。协议/版本不匹配 |
| TCAgent连接VDC | 发送 Ack 失败 | `向VDC服务端发送Client Ack包失败` | logcat.txt | `R.string.handshake_send_client_ack_failed` |
| TCAgent连接VDC | 生成密钥失败 | `根据握手协商生成密钥失败` | logcat.txt | `R.string.handshake_make_key_failed`。加密协商失败，后续全断 |
| TCAgent连接VDC | 接收消息异常 | `从VDC服务端接收协议消息异常` | logcat.txt | `R.string.recv_message_from_vdc_err`。长连接中断（对端断/网络断） |
| TCAgent连接VDC | 连接数超限 | `VDC服务端连接数已经达到上限。` | logcat.txt | `R.string.too_many_users_connect_vdc`。**VDC 侧连接数打满** |
| TCAgent连接VDC | 终端 hash 校验失败 | `VDC服务端校验终端hash失败，可能为非本公司终端。` | logcat.txt | `R.string.check_hash_error_users_connect_vdc`。非授权终端/被篡改 |
| 网络检测 | 等待 eth 超时 | `TCAgentNetDetect: wait eth up timeout!` | logcat.txt | `waitEthReadyCond:641`（本样本未触发）。**有线口始终未 up**（双网口排查起点） |
| 网络检测 | 等待 VDC UUID 失败 | `TCAgentNetDetect: request vdi tag url failed!` | logcat.txt | `requestVdcUUID:1511`（Log.error，本样本未触发）。拉 UUID 失败 |
| 网络检测 | 未识别检测事件 | `TCAgentNetDetect: detect event, <n>`（error 级） | logcat.txt | `DetectThread.run:427`。未知事件类型 |
| 网络检测 | IP 冲突检查跳过 | `IpConflictCheckManager: ip == null, stop check ip conflict` | logcat.txt | ⭐本样本出现。**未取到 IP，IP 冲突检测被跳过**（IP 异常时留意） |
| 网络配置 | IP 分配失败 | `...: get ipAssignment fail. ipAssignment {isWifiUseStaticIp:196}` | logcat.txt | ⭐系统侧取 IP 分配失败（多为 wifi 静态 IP 未配） |
| 网络配置 | eth0 IPv6 配置失败 | `IpManager.eth0: ERROR Failed to disable IPv6: ... 'interface ipv6 eth0 disable' failed with '400 ... (No such file or directory)'` | logcat.txt | ⭐**IPv6 关闭失败（内核未启 IPv6），一般不影响 IPv4 业务**，但会反复报错 |
| 网络配置 | eth0 配置失败 | `IpManager.eth0: ERROR onProvisioningFailure(): 5` | logcat.txt | ⭐接口配置失败码，双网切换后连不上可参考 |
| 终端通知 | 以太网关闭提示 | `...: 以太网处于关闭状态，可能无法进行本地连接` | logcat.txt | ⭐`initNotification:108`。终端处于 wifi 模式、eth0 被关闭 |
| 客户端加载 | dex 校验不一致 | `...: Checksum mismatch for dex TCAgent.apk` | logcat.txt | ⭐**APK 被改动/升级未完成/镜像不匹配**，可能导致功能异常 |
| 客户端加载 | 监控锁竞争 | `zygote: Long monitor contention with owner RecvThread ... in TCAgentSystem.isConnected() for 782ms` | logcat.txt | ⭐锁竞争 782ms，**主线程卡顿来源之一**（壁纸压缩与 isConnected 抢锁） |

#### 异常 2 资源配置查询异常 —— 影响"能否进入桌面"


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 访问桌面 | 查询结果错误码 | `RdpManager: onQueryConfFinished, state:<VDIState>, error:<VDIError>` | logcat.txt | ⭐核心判定行。`state`/`error` 组合决定用户看到什么（取值见下表） |
| 访问桌面 | 不支持的状态 | `RdpManager: Unsuport vdesk configure state <state>` | logcat.txt | `processVDeskConfState:990`（warn） |
| 访问桌面 | 错误码不支持 | `RdpManager: Error process vdesk conf, unsuport error code <n>` | logcat.txt | `processVDeskConfError:1024`（warn） |
| 访问桌面 | 错误码为 SUCCESS 却进错误分支 | `RdpManager: process vdesk conf error code, and error here VDI_ERROR_SUCCESS.` | logcat.txt | `processVDeskConfError:1007`（warn）。状态机自相矛盾，多因协议字段异常 |
| 访问桌面 | 配置查询被停止 | `RdpManager: onQueryConfFinished` 中 `TS_QUERY_STATE_STOP` 分支 | logcat.txt | `RdpManager`。查询被中断 |
| 访问桌面 | 重复访问未就绪 | `RdpManager: visit rc dumplings, please wait for visit again.` | logcat.txt | `visitRC:555`。上次访问未结束就再次点 |
| 访问桌面 | 取消访问资源 | `RdpManager: cancel to visit resource.` | logcat.txt | `RdpManager`。用户中途取消 |
| 访问桌面 | 系统资源不足 | `RdpManager: 系统资源不足, Exception:<e>` + `SES_OUTOFMEMORY_ERR` | logcat.txt | `RdpManager`（warn）。**终端内存不足** |
| 访问桌面 | 访问资源异常 | `RdpManager: 访问资源失败, Exception:<e>` + `SES_NEW_EXCEPTION` | logcat.txt | `RdpManager`（warn） |
| 访问桌面 | 消息数组越界 | `RdpManager: out bound of msgArray!` | logcat.txt | `RdpManager`（error） |
| 访问桌面 | 关闭会话时 session 为空 | `RdpManager: params error in close session, session is null.` | logcat.txt | `RdpManager`。关闭时无会话（重复关闭/已断开） |
| 访问桌面 | App 黑屏/无响应 | `ActivityManager: ANR in com.sangfor.vpn.client.thinec` | logcat.txt | 客户端"卡死"的典型表现（工作流 §2.3：会话与界面同进程） |
| 桌面策略 | 策略字段缺失（大量） | `SystemConfiguration: UsbRedirHCSelectList is null in DeskPolicy` / `BulkCacheList is null in DeskPolicy` / `mCameraMap == null \|\| mCameraMap.isEmpty()` | logcat.txt | ⭐`getUSBRedirHCSelectDeskPolicy:2833` 等。**策略未配置项，多为正常缺省，非故障** |
| 桌面策略 | 策略字段类型异常 | `SystemConfiguration: java.lang.String cannot be cast to java.util.Map` | logcat.txt | ⭐`getUsbBulkCacheListDeskPolicy:2989`。策略格式与客户端预期不符 |
| 桌面解析 | 解析整数失败 | `TsComm: s == null` | logcat.txt | ⭐`parseInt:338`（warn）。协议字段为空导致解析失败 |
| 桌面解析 | 解析桌面信息异常 | `TsCommVDI40Base: parseVDesktopInfo`（error 级） | logcat.txt | `parseVDesktopInfo:406`。桌面信息解析异常（本样本未触发） |

**`onQueryConfFinished` 中 `error` 字段的取值与含义（源码 `ErrConstants.java` 映射）：**

| error 关键字 | 中文含义 | 常见原因 |
|-------------|---------|---------|
| `VDI_ERROR_SUCCESS` | 成功 | 正常 |
| `VDI_ERROR_NETWORK_ERR` | 获取虚拟机配置失败，请检查中心管理器(%s:%s)的网络 | 终端↔VDC 网络中断 |
| `VDI_ERROR_QRY_VMP_CON_FAIL` | 获取配置时连接 HCI 失败 | VDC↔HCI 链路异常 |
| `VDI_ERROR_QRY_HIGH_LOAD` | 系统当前负载较大，请稍后再试 | HCI 高负载 |
| `VDI_ERROR_QRY_ALLOC_FAILURE` | 分配虚拟机失败，或用户所属区域没有空闲虚拟机 | **资源池无空闲机** |
| `VDI_ERROR_QRY_NO_ONLINE_USER` | 用户未登录虚拟桌面管理系统 | 用户会话失效 |
| `VDI_ERROR_QRY_VM_FIND_FAIL` | 查找虚拟机失败 | 虚拟机被删/迁移中 |
| `VDI_ERROR_QRY_VM_PARAM_FAIL` | 虚拟机参数错误 | 配置不合法 |
| `VDI_ERROR_QRY_VIRDESK_IP_FAIL` | 虚拟机 IP 获取失败 | 虚拟机网络未就绪 |
| `VDI_ERROR_QRY_VMP_MAINTANCE` | HCI 处于维护模式 | 主机维护 |
| `VDI_ERROR_QRY_PROTOCOL` | 协议错误 | 版本不匹配 |

#### 异常 3 会话层异常 —— 影响"桌面能否显示/保持"


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 桌面会话 | 连不上虚拟机 | `spice_tcp_connect` 之后无 `connected to server ... success.` | logcat.txt | 反向判定：缺该行=到虚拟机 TCP 不通（网络层） |
| 桌面会话 | 通道连接失败 | `TGS: <chan> channel connect successs` 缺失或 timeout | logcat.txt | 反向判定：某通道未 `successs`=该功能缺失 |
| 桌面会话 | 主通道断开 | `channel main ... get Exception` / `RdpSession: onStatusChange` 出现 `20000000→...CLOSED` | logcat.txt | 主通道异常→会话断 |
| 桌面会话 | 会话被服务端断开 | `RdpSession: Session disconnected by server.` + `SES_DISC_BY_SERVER` | logcat.txt | `processDisconnected:583`。服务端主动断开（管理员操作/维护） |
| 桌面会话 | 会话被服务端注销 | `RdpSession: Session closed by remote.` + `SES_CLOSED_BY_REMOTE` | logcat.txt | `processDisconnected:588`。**被别人强占/后台注销**（UI 提示见 `close_session_by_remote_server`） |
| 桌面会话 | 重连失败 | `RdpSession: Session reconnect failed.` + `SES_RECONNECT_FAILED` | logcat.txt | `processDisconnected:628`。重连彻底失败 |
| 桌面会话 | shell 初始化失败 | `RdpSession: Shell init failed and need to close now.` + `SES_SHELL_INIT_FAILED` | logcat.txt | `processDisconnected:516`。shell 环境异常被迫关闭 |
| 桌面会话 | 主机维护/高负载状态 | `RdpSession: status = (RDP_STATUS_VMP_MAINTANCE_MODE or RDP_STATUS_VDI_HIGH_LOAD)` | logcat.txt | `processDisconnected:524`。**主机维护或高负载导致断开** |
| 桌面会话 | 未知状态 | `RdpSession: unknows status, status is <hex>` | logcat.txt | `onStatusChange:676`（error）。状态码不在预期表内 |
| 桌面会话 | 登录失败 | `RdpSession: onLogonError, errmsg is <msg>` | logcat.txt | `onLogonError:684`（warn）。虚拟机内登录失败 |
| 桌面会话 | 重复连接 | `RdpSession: The session is connecting or has been closed, so don't connect again.` | logcat.txt | `connect:261`。重复连接保护 |
| 桌面会话 | 重复重连 | `RdpSession: The session is connecting or has been closed, so don't reconnect again.` | logcat.txt | `reconnect:281` |
| 桌面会话 | 断连时未连接 | `RdpSession: The session is not connected, so can't been disconnected.` | logcat.txt | `disconnect:297` |
| 桌面会话 | 关闭会话等超时 | `RdpViewActivity: Don't receive notification of session close end in <ms>ms` | logcat.txt | `RdpViewActivity`。关闭通知超时，可能残留会话 |
| 桌面会话 | 会话语义丢失 | `RdpViewActivity: could not found the session, session id is <id>` | logcat.txt | `RdpViewActivity`（error）。**界面拿不到会话对象** |
| 桌面会话 | 网络探测初始化失败 | `RdpViewActivity: NetDetector init failure <e>` | logcat.txt | `RdpViewActivity`（error） |
| 桌面会话 | 获取网络时延失败 | `RdpSession: get net delay failed, mRdpView:<n>` | logcat.txt | `RdpSession`（error）。工具栏网络状态无数据 |
| 桌面会话 | 网络状态变化 | `RdpViewToolBar: Network state changed: <a> -> <b>` | logcat.txt | `RdpViewToolBar:1590`。**会话中网络质量掉级**（变红/黄格） |
| 桌面会话 | 会话中断线 | `TGS: no ping to server because not CONNECTED_STATE` 类 | logcat.txt | 反向：心跳停止=链路断，随后走重连 |
| 显示界面 | 2K 不支持退出 | `RdpViewActivity: 没有2k能力，当前分辨率为2k, 退出虚拟桌面` | logcat.txt | `RdpViewActivity`。**终端 2K 但虚拟机无 2K 能力→被迫退出** |
| 显示界面 | 快捷键关闭会话 | `RdpViewActivity: rdpviewactivity lockscreen<sys>` + `用户通过快捷键主动关闭会话桌面。` | logcat.txt | `RdpViewActivity`（`R.string.close_session_in_keycut`） |
| 显示界面 | 远程注销/断开提示 | `会话被远程服务器注销而关闭...` / `会话被远程服务器断开而关闭...` | logcat.txt | `RdpViewActivity`。UI 层提示，与 2.3 的 `SES_DISC_BY_SERVER` 对应 |
| 显示界面 | 空指针 | `System.err: java.lang.NullPointerException`（进程 1164） | logcat.txt | Java 崩溃栈，配合 `debuggerd.txt` 定位 |
| 原生渲染 | 渲染初始化（error 级） | `TGS_RENDER: nr->direct=1` / `native_window_buffer_alloc` | logcat.txt | ⭐`native_renderer_init_private_APIs:213`。渲染器初始化/缓冲（error 级但常为正常流程输出） |
| 原生渲染 | 注册监听（error 级） | `TGS_CONN: tgs_dvc_register_listener` | logcat.txt | ⭐`tgs_dvc_register_listener:107`。DVC 监听注册 |
| 外设 | USB 串口注册失败 | `TGS_RDPDR: "serial_register_service failed!!."` | logcat.txt | ⭐`nvc_rdpdr_register_device:754`。串口重定向注册失败（串口/扫描枪类外设） |
| 外设 | EDID 解析不完整 | `TGS: parseedid_width_height: Partial Read..., errno = 0` | logcat.txt | ⭐`parseedid_width_height:1661`。**显示器 EDID 读取不全，影响分辨率协商** |
| 外设 | 未知 agent 消息 | `TGS: unhandled agent message type: <n> (?), size <n>` | logcat.txt | ⭐`main_agent_handle_agent_msg:2811`。**n 多为 40/54/64/69，常为虚拟机关新版 agent 特性，客户端未实现（一般无害）** |
| 音频 | 音频插件加载失败 | `BASE: Failed to load plugin(sad/ADLI)` / `TGS: TGS-VOICE-WRAPPER load_audio_device failed to load plugin(sad)` | logcat.txt | ⭐`aec_load_plugin:222` / `load_audio_device:566`。**音频插件缺失，可能导致无声/无录音** |
| 音频 | ALSA 通道连接重试 | `TGS: TGS-ALSA connect_channel ... ret 0 is record 0 is playback 0` | logcat.txt | ⭐`connect_channel:1148`。反复 ret 0=通道打开失败 |
| 浏览器内核 | WebCore 守护设置异常 | `Common: setWebCoreDogEnable exception:android.webkit.WebViewCore` | logcat.txt | ⭐`setWebCoreDogEnable:1109`。WebView 相关（登录页/SSO 内嵌页） |
| 认证 | HTTP 连接失败 | `network: make http connection failed!` / `fail to connect service:<code>` / `response is null.` | logcat.txt | `HttpConnect:747/811/625`。**认证请求发不出去**（网络/端口/证书） |
| 认证 | Cookie 为空 | `network: request Cookie null. domain:172.30.19.247` | logcat.txt | ⭐`applyCookieHeader:390`（warn）。首次请求无 Cookie，多为正常 |
| 认证 | 网络异常 | `Authentication: Network exception.` | logcat.txt | `Authentication:259/338`（warn）。预认证网络异常 |
| 认证 | 结果字段非法 | `Authentication: Invalid result field.` | logcat.txt | `Authentication:428/432`（warn）。**认证应答缺少 Result 字段**（VDC 异常/被劫持） |
| 认证 | 认证任务取消 | `Authentication cancel.` / `AuthActivity: Authentication cancelled.` | logcat.txt | `Authentication:329` / `AuthActivity`。用户中途取消 |

---

### 排查要点（结合工作流，10 条）


1. **先分层，再定位**。Android8 有三层，故障先判断落在哪层：
   - **接入/受管层**（TCAgent，PID 独立）：`TCAgentSystem: 与VDC服务端协议交互成功并成功建立长连接` 是否出现 → 对应"终端在线"（工作流 §3.4）。缺失 = 终端不受管，切课/关机指令收不到，但用户会话可能仍正常。
   - **用户层**（EasyConnect，PID 1164）：`Authentication: preAuthenticate url` → `RcGrpFragment: 成功初始化用户资源和配置等信息` → 资源页可用（§3.2/§3.6）。
   - **会话层**（同进程内的 `libspice`）：`RdpSession: Session connect success now.` → `RdpView: surfaceCreated` → 画面（§3.10/§3.11）。

2. **同一进程内按 TID 分开看**。EasyConnect 是单进程多线程：`tid=1164` 主线程/UI，`1300~1320` 是 `TgsConn` 收发线程，`1263` 是 `TsCommVDI40` 配置查询线程。分析某条链路时先按 `TID` 过滤再按时间排序，否则线程交错会误导。

3. **两个"成功"不要混**：`TCAgent is connected!` 是**终端**连上 VDC；`Session connect success now.` 是**用户会话**连上虚拟机。前者好后者坏 = 终端在线但桌面起不来。

4. **黑屏/花屏三步**：先看 `RdpView: surfaceCreated/surfaceChanged` 有没有（没有=显示画布没建，看 `RdpViewActivity` 是否 `onCreate` 后卡住）；再看 `spice_channel_constructed ... desc:display` 有没有（没有=显示通道没建）；再看 `spice_tcp_connect ... success` 与 `main-1:0 channel connect successs`（缺=网络不通或协议不匹配）。

5. **"卡死/无响应"**：客户端与 native 会话同进程，表现为整 APK 无响应。查 `logcat` 是否 `ANR in com.sangfor.vpn.client.thinec`，再查 `debuggerd.txt` 主线程栈（`NativeActivity.onWindowFocusChangedNative` 附近）、`dumpsys/dumpsys_meminfo.txt` 剩余内存、`RdpManager: 系统资源不足`。

6. **时间/认证类问题**：先确认 `TCAgentSystem: set time:` 的值与 VDC 是否一致；时间偏差会连锁导致证书认证、签名认证失败（工作流 §3.2/§3.5）。

7. **外设类问题（USB/U 盘/高拍仪/串口）**：判据链是 `sysinfo.txt`（OS 枚举到）→ `TGS: spice_usb_device_manager_add_dev`（SPICE 枚举到）→ `spice_is_local_hid_device`（是否被判为本地设备不重定向）→ `TgsConn: <UsbDeviceRule>/<DiskMapConf>`（策略是否允许）。任一步断开，问题就落在那一层。

8. **分辨率/显示类问题**：`TGS: monitor config: #0 WxH`、`RdpViewActivity: initRdpLayout get Real Display width/height`、`other/vga-edid.bin|hdmi-edid.bin`、`TGS: parseedid_width_height` 四处交叉核对；2K 场景注意 `2k capacity` 与"没有2k能力...退出虚拟桌面"。

9. **网络/双网类问题**：`TCAgentNetDetect` 判断网络可用与选路地址（`get vdiadress`）；会话中断看 `RdpSession: [wifi devices]` 系列；系统侧 `IpManager.eth0` 与 `kernel/dmesg.txt` 的网口 up/down 作为补充。

10. **历史回溯**：当前 `logcat.txt` 只是最近一段；历史故障用 `logcatDump/*.gz`（111 个，按时间命名）与 `history_logs/*.tar.gz`（整包含 dumpsys/kernel/pstore）回溯，当前转储文件名见 `prop.txt: sys.logcat.dump.file`。

> 本文件由真实样本日志、VDI 5.9.6R1 源码（TCAgent / EasyConnect 两个应用）、业务工作流与知识库 `client-platform-android8.md` 交叉核对生成；⭐ 标注项已在样本 `logcat.txt` 中逐字命中，其余依源码定位、本样本未触发或为条件分支。

## 技术栈

### 编程语言
- **Java**: Android应用层开发
- **C**: Native库核心实现
- **C++**: 部分Native模块、编解码实现

### 核心协议
- **SPICE**: 远程桌面协议(Simple Protocol for Independent Computing Environments)
- **NGS**: 深信服自研协议
- **RDP**: 远程桌面协议(部分支持)
- **TCCM**: 终端配置管理协议

### 音视频编解码
- **H.264**: 视频编码(libmix264clnt)
- **MJPEG**: MJPEG图像流解码
- **GLZ**: GLZ压缩图像解码
- **LZ4**: LZ4压缩算法
- **CELT**: 音频编码
- **Speex**: 音频编解码

### 多媒体框架
- **OpenSLES**: Android音频API
- **TinyALSA**: ALSA音频接口
- **MPP**: Rockchip多媒体处理平台
- **RGA**: Rockchip 2D图形加速

### 网络通信
- **SSL/TLS**: 安全传输(libsslvdi, libcryptovdi)
- **TCP Socket**: 传输层通信
- **USB/IP**: USB网络透传协议

### 依赖库
- **GLib**: 基础工具库(libglib-2.0)
- **GObject**: 对象系统(libgobject-2.0)
- **Pixman**: 像素操作库
- **libusb**: USB设备访问库
- **jansson**: JSON解析库
- **zxing**: 二维码扫描库

### 硬件加速
- **Rockchip MPP**: 多媒体处理平台
- **Rockchip RGA**: 2D光栅图形加速
- **硬件解码**: H.264/JPEG硬件解码

## 协议消息类型(TCCM)

| 消息类型 | 值 | 说明 |
|---------|-----|------|
| TCCM_HELLO | 0x0000 | 握手消息 |
| TCCM_LOGON | 0x0001 | 登入消息 |
| TCCM_LOGOFF | 0x0002 | 登出消息 |
| TCCM_GETCONF | 0x0003 | 获取配置 |
| TCCM_RPTINFO | 0x0004 | 上报信息 |
| TCCM_SETCONF | 0x0005 | 下发配置 |
| TCCM_HEARTBEAT | 0x0006 | 心跳消息 |
| TCCM_TIMEQUERY | 0x0007 | 时间查询 |
| TCCM_FILE | 0x0008 | 文件传输 |
| TCCM_DEBUG | 0x0009 | 调试消息 |
| TCCM_SPECIFIC_CMD | 0x000C | 特定命令 |
| TCCM_MON_CMD | 0x000E | 监控命令 |
| TCCM_MON_DATA | 0x000F | 监控数据 |
| TCCM_CUSTOM_UI | 0x0010 | 自定义UI |
| TCCM_PLUGIN_INFO | 0x0011 | 插件信息 |
| TCCM_GET_AUTHKEY | 0x0012 | 获取认证Key |
| TCCM_NET_STATS_UPDATE | 0x0013 | 网络状态上报 |
