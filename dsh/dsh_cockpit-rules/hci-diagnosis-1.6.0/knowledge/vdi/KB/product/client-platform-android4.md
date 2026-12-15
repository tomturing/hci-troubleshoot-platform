# android4瘦终端知识库

> 本文档梳理了packages/apps、packages/plugins目录下所有代码模块，包含动态库、静态库、可执行程序、APK应用及其功能点、核心数据流和技术栈。

## 项目简介

android4瘦终端是深信服桌面虚拟化（VDI）产品在 Android 4.2瘦终端平台上的瘦客户端，采用 SPICE/NGS 协议实现远程桌面连接。项目采用 Java + C/C++ 混合开发，包含多个独立的 APK 模块和原生库，通过 AIDL/IPC（进程间通信）协作完成远程桌面、远程应用、USB重定向等核心功能。

## 关键事项
- 不支持双屏
- 不支持大于1920x1080的分辨率
- 不支持DP显示接口
- 仅支持3D有损，不支持3D无损和无损双流
- 不支持串口设备映射和并口设备映射，但支持使用usb转串口接头，让串口设备和并口设备走usb映射
- 仅支持usb鼠标/键盘，键盘、鼠标无效时，先检查键鼠是否有问题
- usb设备（包括键盘、鼠标）异常时，优先检查内核日志是否有相关的报错


## 模块列表

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|----------|--------|--------|
| TCAgent | TCAgent.apk | android4瘦终端 Agent 核心模块，负责与 VDC 控制器通信、会话管理、策略下发、插件管理、网络选路等功能 | `<终端代码路径>/packages/apps/TCAgent` | logcat-TCAgent.txt |
| EasyConnect | EasyConnect.apk | android4瘦终端VDI客户端主入口，集成 登录认证、配置管理、资源列表显示、SPICE 协议、资源（远程桌面、远程应用、共享桌面、独享桌面）显示、资源会话管理、音频处理、USB 重定向、多媒体重定向等功能 | `<终端代码路径>/packages/apps/EasyConnect` | logcat-EasyConnect.txt |
| WiredService | WiredService.apk | 有线网络管理服务，提供以太网配置、WPA 认证、网络状态监听等功能 | `<终端代码路径>/packages/apps/WiredService` | logcat.txt |
| SangforWebView | SangforWebView.apk | Web 视图服务，基于 CrossWalk 提供 WebView 能力，支持远程应用 Web 界面展示 | `<终端代码路径>/packages/apps/SangforWebView` | logcat.txt |
| SangforConsle | SangforConsle.apk | 终端控制台应用，提供 Shell 命令执行、任务管理、用户交互等功能 | `<终端代码路径>/packages/apps/SangforConsle` | logcat.txt |
| SangforUpdater | SangforUpdater.apk | 系统升级模块，负责 OTA 升级、固件下载、安装包管理等功能 | `<终端代码路径>/packages/apps/SangforUpdater` | logcat.txt |
| TCAgentPlugin | TCAgentPlugin.apk | TCAgent 插件模块，提供 Redu 远程桌面扩展功能（离线会话） | `<终端代码路径>/packages/plugins/apps/TCAgentPlugin` | logcat-TCAgent.txt |
| EasyConnectPlugin | EasyConnectPlugin.apk | EasyConnect 插件模块，提供 Redu 多媒体重定向、视频解码、音频处理等扩展功能 | `<终端代码路径>/packages/plugins/apps/EasyConnectPlugin` | logcat-EasyConnect.txt |


## 子模块列表

### EasyConnect的子模块

| 子模块名称 | 库名称 | 功能描述 | 源码路径 |
|--------|--------|----------|----------|
| tgs | libatgs | TGS协议库，基于SPICE 协议客户端实现，包含显示通道、输入通道、音频通道、USB 重定向、剪贴板等完整实现 | `<终端代码路径>/packages/apps/EasyConnect/jni/spice/src/` |
| ngs | libngs | NGS 协议库，基于 FreeRDP 实现 SRAP 远程应用协议，支持视频编码、网络连接 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/ngs/libngs/` |
| aecbase| libaecbase | EasyConnect 基础库，提供日志、锁、循环缓冲区、时间、异常处理等基础功能 | `<终端代码路径>/packages/apps/EasyConnect/jni/common/base/` |
| tgsdvc | libtgsdvc | TGS协议的动态虚拟通道（DVC）框架，支持 MMR、MMFR、串口、打印机等扩展通道 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/spice/libspice_dvc/` |
| tvcmmr | libtvcmmr | TGS协议的多媒体重定向（MMR）客户端库，支持视频/音频本地播放（TSMF） | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/spice/libspice_nvc/mmr/` |
| tvcmmfr | libtvcmmfr | TGS协议的多媒体文件重定向（MMFR）客户端库，支持 Flash/视频重定向 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/spice/libspice_nvc/mmfr/` |
| tgsusbtray | libtvcdr | TGS协议的驱动重定向客户端库，支持磁盘、串口、打印机重定向 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/spice/libspice_nvc/rdpdr/` |
| tvcmmr | libtgsusbtray | TGS协议的USB 托盘管理库，管理 USB 设备重定向 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/spice/libspice_nvc/usbtray/` |
| tgsmmrplayer | libtgsmmrplayer | TGS协议的MMR 播放器库，封装多媒体播放能力 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/spice/libspice_nvc/mmr/tsmf_player/` |
| nvcaudin | libnvcaudin | NGS协议的音频输入通道库，实现麦克风录制 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/ngs/libnvc/audin/` |
| nvcclip | libnvcclip | NGS协议的剪贴板通道库，实现剪贴板同步 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/ngs/libnvc/rdpclip/` |
| nvcdr | libnvcdr | NGS协议的驱动重定向库 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/ngs/libnvc/rdpdr/` |
| nvcsnd | libnvcsnd | NGS协议的音频播放通道库，实现音频播放 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/ngs/libnvc/rdpsnd/` |
| nvcmmr | libnvcmmr | NGS协议的多媒体重定向（MMR）通道库，即视频重定向 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/ngs/libnvc/mmr/` |
| mmrplayer | libmmrplayer | MMR 播放器核心库 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/ngs/libnvc/mmr/tsmf_player/` |
| usbkey | libusbkey | USB Key 支持库，实现智能卡认证 | `<终端代码路径>/packages/apps/EasyConnect/jni/common/usb_key/` |
| sgax | libsgax | 是深信服的3D图像处理协议，对接3D虚拟机，处理远程桌面图像解码和Surface渲染，处理3D虚拟机的解码和Surface渲染 | `<终端代码路径>/packages/apps/EasyConnect/jni/sgax/` |
| redu | libredu | Redu 插件核心库，提供视频解码（VPU/FFmpeg）、音频处理（ALSA/OpenSLES）、网络传输、RTP 协议、渲染（RGA）等 | `<终端代码路径>/packages/plugins/apps/EasyConnectPlugin/jni/` |
| mix264clnt | libmix264clnt | HEDC显示协议客户端，负责H.264 解码、plz解码、图像缓冲管理，客户端（mix264） | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/contrib/android/mix264_clnt/` |
| h264render | libh264render | HEDC显示协议下的图像渲染| `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/contrib/android/h264/` |
| tokenbucket | libtokenbucket | 令牌桶限流库 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/contrib/android/token_bucket/` |
| ffmpeg-sf | libffmpeg-sf | FFmpeg 音视频解码库 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/contrib/android/ffmpeg/` |

### TCAgent子模块

| 子模块名称 | 库名称 | 功能描述 | 源码路径 |
|--------|--------|----------|----------|
| tclog | libtclog | 日志库，提供分级日志输出（ERROR/WARN/INFO/DEBUG） | `<终端代码路径>/packages/apps/TCAgent/jni/log/` |
| tchash | libtchash | Hash 计算库 | `<终端代码路径>/packages/apps/TCAgent/jni/hash/` |
| tcagent | libtcagent | IP 冲突检测库，实现 ARP 检测 | `<终端代码路径>/packages/apps/TCAgent/jni/ipconflict/` |
| redu_agent | libredu_agent | Redu Agent 核心库，提供 Socket 通信、事件循环、RC4 加密、Selector 多路复用等 | `<终端代码路径>/packages/plugins/apps/TCAgentPlugin/jni/redu_agent/` |

### 其他模块库

| 子模块名称 | 库名称 | 功能描述 | 源码路径 |
|-------- |--------|----------|----------|
| consle| libconsle | 终端控制台 JNI 库，提供 Shell 命令执行能力，集成 coffeecatch 崩溃捕获 | `<终端代码路径>/packages/apps/SangforConsle/jni/libconsle/` |
| sangforupdater_jni | libsangforupdater_jni | 升级模块 JNI 库，提供 Shell 命令执行能力 | `<终端代码路径>/packages/apps/SangforUpdater/jni/` |
| xwalkcore | libxwalkcore | CrossWalk WebView 核心库（预编译） | `<终端代码路径>/packages/apps/SangforWebView/prebuilt/` |
| xwalkdummy | libxwalkdummy | CrossWalk WebView 占位库（预编译） | `<终端代码路径>/packages/apps/SangforWebView/prebuilt/` |

### 第三方依赖库

| 子模块名称 | 库名称 | 功能描述 | 源码路径 |
|--------|------|----------|----------|
| ssl | libssl | OpenSSL SSL/TLS 加密库 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/contrib/android/openssl/` |
| libcrypto | crypto | OpenSSL 加密算法库 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/contrib/android/openssl/` |
| glib | libglib-2.0 | GLib 核心库，提供数据结构、事件循环 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/contrib/android/glib-2.38.0/` |
| gobject | libgobject-2.0 | GLib 对象系统 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/contrib/android/glib-2.38.0/` |
| gio | libgio-2.0 | GLib I/O 库 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/contrib/android/glib-2.38.0/` |
| jpeg | libjpeg | libjpeg-turbo JPEG 编解码库 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/contrib/android/libjpeg-turbo/` |
| pixman | libpixman | 像素操作库 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/contrib/android/pixman-0.26.2/` |
| lzo | liblzo | LZO 压缩库 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/contrib/android/lzo/` |
| lz4 | liblz4 | LZ4 压缩库 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/contrib/android/lz4/` |
| usb | libusb1.0 | libusb USB 设备访问库 | `<终端代码路径>/packages/apps/EasyConnect/jni/common/usb_key/` |
| usblzo | libusblzo | USB LZO 压缩库 | 预编译库 |
| usbredirhost | libusbredirhost | USB 重定向主机库 | 预编译库 |
| usbredirparser | libusbredirparser | USB 重定向协议解析库 | 预编译库 |
| asound | libasound | ALSA 音频库 | 预编译库 |
| celt | libcelt | CELT 0.5.1 音频编解码库 | `<终端代码路径>/external/celt-0.5.1/` |
| gnulib | libgnulib | GNU 兼容库 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/contrib/android/glib-2.38.0/` |
| pcre | libpcre | 正则表达式库 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/contrib/android/glib-2.38.0/` |
| charset-glib | libcharset-glib | 字符集转换库 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/contrib/android/glib-2.38.0/` |
| ffi | libffi | 外部函数接口库 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/contrib/android/libffi-3.0.11/` |
| iconv | libiconv | 字符编码转换库 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/contrib/android/libiconv-1.14/` |
| intl | libintl | 国际化库 | `<终端代码路径>/packages/apps/EasyConnect/jni/cross-platform/contrib/android/gettext-0.18.3.1/` |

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

## 核心数据流
### 1. VDC连接建立流程

```
TCAgentService::启动 → TCAgentSocket::connectToVdc(address)
    → TCAgentSocket::创建TCP Socket → DNS解析(IPv4/IPv6) → 连接VDC端口443
    → TCProtocol::handShakeWithService() 三次握手
        ├─ Client → Server: ClientHello(随机session ID)
        ├─ Server → Client: ServerHello(随机数A)
        └─ Client → Server: ClientAck(随机数B)
    → 双方: XOR(A,B) → MD5哈希 → 生成16字节RC4密钥
    → RecvThread::启动接收线程 → RC4解密接收数据
    → SendThreadHandler::启动发送线程 → RC4加密发送数据
    → TCAgentSystem::发送HelloRequest(密码/特征) → 接收HelloReply(心跳间隔/VDC时间/特性)
    → TCAgentSystem::发送LogonRequest(硬件信息/TCVarInfo/TCFixedInfo) → 接收LogonReply(VDI配置/ROM版本)
    → 连接建立完成 → TCAgentService::通知EasyConnect可用
```

**关键组件**:
- `TCAgentService`: TCAgent后台服务入口，管理VDC连接生命周期
- `TCAgentSocket`: TCP Socket管理，DNS解析，多线路选择
- `TCProtocol`: TCCM协议定义，TLS-like三次握手，RC4密钥协商
- `TCAgentSystem`: 协议引擎，消息分发和收发管理
- `RecvThread`: 接收线程，持续读取VDC数据，RC4解密
- `SendThreadHandler`: 发送线程，RC4加密后写入Socket

---

### 2. 用户登录认证流程

```
EasyConnect::ConnectActivity::用户输入VDC地址 → checkUpdate()
    → CheckUpdateTask::请求模块配置 → requestModule() → HTTP GET PhoneModule.xml
    → updateOrGoOut() → VERSION_NONE → gotoAuthActivity()
    → AuthActivity::用户输入用户名/密码
    → HttpConnect::POST /por/login_psw.csp → VDC验证
    → VDC返回TWFID(Session Cookie)
    → DataManager::保存TWFID和VDC配置
    → SsoSetting::parseSsoConf() → 请求 /por/sso_info.csp → 解析SSO项目
    → ResourceManager::获取资源列表 → 显示可用虚拟机资源
```

**关键组件**:
- `ConnectActivity`: 连接入口Activity，版本检查、模块请求
- `AuthActivity`: 认证界面，用户名/密码输入
- `HttpConnect`: HTTP通信层，与VDC Web接口交互
- `DataManager`: 数据管理，保存TWFID、VDC配置
- `SsoSetting`: SSO配置解析，管理单点登录信息
- `ResourceManager`: 资源管理，获取虚拟机/应用资源列表

---

### 3. 用户注销流程

```
EasyConnect::用户点击注销 → RdpManager::logoutViaVDC()
    → RdpSession::disconnect() → 断开所有通道连接
    → TgsConn/NgsConn::关闭SPICE/RDP连接
    → TsComm::发送注销请求到VDC
    → HttpConnect::POST /por/logout.csp → VDC清除会话
    → 清除TWFID → 返回登录界面
    → TCAgent::TCCM_LOGOFF → TCAgentSystem::发送LogoffRequest → VDC注销终端
```

**关键组件**:
- `RdpManager`: 远程桌面管理，注销操作入口
- `RdpSession`: 会话管理，断开连接
- `TgsConn/NgsConn`: TGS/NGS协议连接器
- `TsComm`: 通信层，与VDC交互
- `HttpConnect`: HTTP注销请求
- `TCAgentSystem`: 终端注销通知

---

### 4. 访问虚拟机（独享桌面）资源流程

```
EasyConnect::用户选择独享桌面资源 → RdpManager::visitVDesk()
    → TsComm::queryConf() → 查询虚拟机连接配置
    → TsCommVDI40::recvConfReply() → 解析VDC返回的连接信息(IP/端口/Ticket/协议)
    → Options::setOptions(Bundle) → 设置连接参数(分辨率/代理模式/加密密钥)
    → RdpManager::autoResolution() → HackDisplay::获取屏幕尺寸
    → RdpManager::newSession() → 创建RdpSession
    → RdpConn::creatConn() → 根据协议类型创建连接
        ├─ VirtualDesk → TgsConn(SPICE协议)
        └─ 其他 → NgsConn(RDP协议)
    → TgsConn::建立TCP连接 → SPICE链接协商 → 认证
    → 启动各虚拟通道(显示/输入/音频/USB/剪贴板)
    → RdpView::渲染远程桌面画面
```

**关键组件**:
- `RdpManager`: 远程桌面管理器，创建会话和连接
- `TsComm/TsCommVDI40`: 通信层，查询VDC获取VM连接配置
- `Options`: 连接选项，协议参数和加密配置
- `RdpConn`: 连接基类，根据协议创建具体连接
- `TgsConn`: TGS(SPICE)协议连接器
- `NgsConn`: NGS(RDP)协议连接器
- `RdpView`: 远程桌面渲染视图
- `HackDisplay`: 屏幕尺寸获取

---

### 5. 音频播放流程

```
服务端(VM):
  spice-server::PlaybackChannel::spice_server_playback_start()
    → snd_set_playback_rate() → SND_CHANNEL_STATE_READY
    → spice_server_playback_put_samples() → 编码PCM数据
    → PlaybackChannelClient::push_packet() → 发送SPICE_MSG_PLAYBACK_DATA
    → spice_server_playback_stop() → SND_CHANNEL_STATE_STOP

客户端(Android):
  TgsConn/NgsConn::SoundVChannel::接收SPICE_MSG_PLAYBACK_DATA
    → SoundVChannel::process() → 解码音频数据
    → AudioTrack::write() → PCM数据写入AudioTrack缓冲区
    → AudioTrack::play() → 播放音频
    → SoundVChannel::处理SPICE_MSG_PLAYBACK_MODE → 切换播放模式
    → SoundVChannel::处理SPICE_MSG_PLAYBACK_STOP → 停止播放
```

**关键组件**:
- `spice-server::PlaybackChannel`: 服务端音频播放通道
- `SoundVChannel`: 客户端音频播放虚拟通道
- `AudioTrack`: Android音频播放API
- `snd_set_playback_rate()`: 设置播放采样率

---

### 6. 音频录音流程

```
客户端(Android):
  服务端发送SPICE_MSG_RECORD_START → AudinVChannel::接收启动录音消息
    → AudinManager::startRecording() → 创建AudioRecord
    → AudioRecord::read() → 循环读取麦克风PCM数据
    → AudinManager::doWithAudinData() → 分发音频数据到录音器
    → AudinRecorder::onCallBack() → 通过NGS/TGS连接发送到服务端
    → AudinVChannel::发送SPICE_MSGC_RECORD_DATA

服务端(VM):
  spice-server::RecordChannelClient::handle_message()
    → snd_record_handle_write() → 处理客户端录音数据
    → spice_server_record_get_samples() → 交付PCM数据给虚拟机
    → spice_server_record_stop() → 停止录音
```

**关键组件**:
- `AudinVChannel`: 客户端音频输入(录音)虚拟通道
- `AudinManager`: 录音管理器，管理AudioRecord生命周期
- `AudinRecorder`: 录音器，发送音频数据到服务端
- `AudioRecord`: Android录音API
- `spice-server::RecordChannel`: 服务端录音通道

---

### 7. 音频录音(麦克风)流程

```
客户端(Android):
  EasyConnect::用户开启麦克风 → Options::setMicEnable(true)
    → RdpSession::通知通道麦克风已启用
    → AudinVChannel::发送打开消息
    → AudinManager::startRecording()
        ├─ AudioRecord::配置(MIC, 采样率, 通道, 格式)
        ├─ AudioRecord::startRecording()
        └─ 录音线程循环: AudioRecord::read() → doWithAudinData()
    → AudinRecorder::onCallBack() → 编码音频数据
    → NgsConn/TgsConn::发送SPICE_MSGC_RECORD_DATA到服务端

  格式变更: MSG_SNDIN_MSGTYPE_SETFORMAT → AudinManager::changeFormat() → 重建AudioRecord
  关闭麦克风: MSG_SNDIN_MSGTYPE_CLOSE → AudinRecorder::stopRecorder() → AudinManager::unregisterRecorder()
```

**关键组件**:
- `AudinVChannel`: 麦克风输入通道
- `AudinManager`: 麦克风录音管理，AudioRecord创建和格式切换
- `AudinRecorder`: 录音回调，将PCM数据发送到服务端
- `AudioRecord`: Android麦克风录音API

---

### 8. 多显示器支持流程

```
客户端(Android):
  RdpView::surfaceChanged() → notifySurfaceChanged() → mRdpConn.surfaceChange(SURFACE_ONCHANGE)
    → RdpConnListener::onSetDisplayResolution(width, height) → RdpSession
    → MSG_SET_DISPLAY_RESOLUTION → Activity调整布局

服务端(spice-server):
  Guest::QXL_MONITORS_CONFIG命令 → RedWorker::handle_dev_monitors_config_async()
    → display_channel_update_monitors_config() → 更新MonitorsConfig(QXLHead数组)
    → dcc_push_monitors_config() → 发送SPICE_MSG_DISPLAY_MONITORS_CONFIG到客户端

  客户端请求分辨率变更:
  VDAgentMonitorsConfig → reds_on_main_agent_monitors_config()
    → reds_client_monitors_config() → red_qxl_client_monitors_config() → 发送到Guest

  分屏显示(Sangfor扩展):
  QXLSplitState → 管理分屏QXL实例
    ├─ SPLITD_DISPLAY_ORG: 原始显示
    └─ SPLITD_DISPLAY_SPLIT: 分屏显示
  FOREACH_SPLITD_QXL: 遍历所有分屏实例

  服务端(Windows vdagent):
  DesktopLayout::update_client_monitor_config() → 接收客户端显示器配置
    → DesktopLayout::set_displays() → ChangeDisplaySettingsEx() → 应用分辨率
    → CDisplayDevice::AddCustomResolution_QXL/IDD → 添加自定义分辨率
```

**关键组件**:
- `RdpView/RdpSession`: 客户端显示变更处理
- `spice-server::DisplayChannel`: 服务端显示器配置管理
- `MonitorsConfig/QXLHead`: 多显示器配置数据结构
- `QXLSplitState`: Sangfor分屏显示扩展
- `DesktopLayout`: Windows端桌面布局管理
- `CDisplayDevice`: 显示设备管理(QXL/IDD/NVIDIA/AMD)

---

### 9. 2D虚拟机画面处理流程

```
服务端(spice-server):
  QXL Device::spice_qxl_update_area() / spice_qxl_wakeup()
    → RedWorker::接收Dispatcher消息
    → red_qxl_get_command() → 获取QXL绘制命令
    → red_parse_qxl() → 解析QXL命令为RedDrawable
    → display_channel_process_draw() → 处理绘制对象
    → pipes_add_drawable() → 添加到客户端管道
    → dcc_compress_image() → GLZ/LZ/JPEG/LZ4/QUIC压缩
    → DisplayChannelClient::send_item() → 发送SPICE_MSG_DISPLAY_DRAW

客户端(Android NGS模式):
  NgsConn::位图渲染 → RdpView::drawView(rect)
    → SurfaceHolder::lockCanvas() → mRdpConn.getBitmap() → Canvas::drawBitmap()
    → SurfaceHolder::unlockCanvasAndPost()

客户端(Android TGS模式):
  TgsConn::原生SPICE渲染 → Surface::直接渲染
    → notifySurfaceCreated() → mRdpConn.surfaceChange(SURFACE_ONCREATE, surface)
    → mix264client::解码渲染到SurfaceView

  Flash视频透明区域: RdpView::dispatchDraw() → 处理MMFR Flash窗口透明区域
  强制渲染: RdpView::invilateRdpView() → RDP_MSG_FORCE_RENDER
```

**关键组件**:
- `spice-server::RedWorker`: 工作线程，处理QXL绘制命令
- `spice-server::DisplayChannel/DCC`: 显示通道，图像压缩和发送
- `red_parse_qxl()`: QXL命令解析
- `dcc_compress_image()`: 图像压缩(GLZ/LZ/JPEG/LZ4/QUIC)
- `RdpView`: 客户端2D渲染视图
- `NgsConn`: NGS(RDP)位图渲染
- `TgsConn/mix264client`: TGS(SPICE)原生渲染和解码

---

### 10. 3D虚拟机画面处理流程

```
服务端(spice-server GPU直通/虚拟GPU):
  spice_qxl_gl_scanout() → display_channel_gl_scanout()
    → dcc_gl_scanout_item_new() → 发送DMA-BUF元数据到客户端
  spice_qxl_gl_draw_async() → display_channel_gl_draw()
    → dcc_gl_draw_item_new() → 发送区域更新到客户端

服务端(Windows VDDisplay 3D G2H):
  VDDisplay::AsyncCaptureWin → D3D11/DXGI截屏
    → CStreamEncoder::NvEncodeAPI → H264/HEVC硬编码
    → CDisplayChannel::IOCTL_QXL_SEND_STREAM_DATA → QXL驱动转发到SPICE

服务端(Windows VDGAX 3D G2G):
  d3d9.dll替换 → 拦截OpenGL/D3D调用
    → 流化渲染命令到TitanRenderer → 物理GPU渲染 → NVENC编码

客户端(Android):
  RdpSession::检测mSgaxGraphic == VM_GRAPHIC_CARD_PASSTHROUGH_ENABLE/vGPU_ENABLE
    → 创建SgaxView(独立SurfaceView, RGBA_8888格式)
    → SgaxView::surfaceChanged() → SGAX_VIEW_MSG_SURFACE_CREATE
    → SgaxView::native_sgax_surface_create(sgaxContext, surface, rdpSurface)
    → JNI初始化3D渲染管线 → SGAX流解码渲染
    → RdpView: 处理2D叠加(光标/工具栏/水印)
```

**关键组件**:
- `spice-server::gl_scanout/gl_draw`: 3D显示通道命令
- `VDDisplay/AsyncCaptureWin`: Windows 3D截屏和编码
- `CStreamEncoder(NvEncoder)`: H264/HEVC硬件编码
- `VDGAX/TitanRenderer`: GPU-to-GPU 3D渲染
- `SgaxView`: 客户端3D渲染视图(SGAX流)
- `RdpView`: 2D叠加元素(光标/工具栏/水印)

---

### 11. 鼠标输入事件处理流程

```
客户端(Android):
  MouseListener::onGenericMotion() → ACTION_HOVER_MOVE
    → RdpView::onMove(x, y) → 坐标转换
  MouseListener::onTouch() → ACTION_DOWN/UP/MOVE
    → RdpView::sendMouseInput(button, action, x, y)
    → 构造标志位(DOWN/UP/MOVE + 按钮类型)
    → MousePolicy::sendMouseInput2() → 鼠标移动节流
    → RdpView::sendInput(RDP_INPUT_MOUSE, flags, x, y)
    → RDP_MSG_SENDINPUT → RdpConn handler → 原生代码编码协议包

服务端(spice-server):
  InputsChannelClient::handle_message() → SPICE_MSGC_INPUTS_MOUSE_POSITION/MOTION/BUTTONS
    → Server鼠标模式: SpiceTabletInterface::position() / SpiceMouseInterface::motion()
    → Client鼠标模式: reds_handle_agent_mouse_event() → VDAgentMouseState
    → reds_adjust_mouse_pos() → Sangfor鼠标位置调整

服务端(Windows vdagent):
  vdagent.cpp::处理VD_AGENT_MOUSE_STATE
    → 绝对模式: SetCursorPos()
    → 相对模式: DealRelativeMouse → SangforVMice驱动(IOCTL_VMOUSE_SEND)注入
    → 边缘光标优化: 按应用配置注册表调整
```

**关键组件**:
- `MouseListener`: Android鼠标事件监听器
- `MousePolicy`: 鼠标策略，移动节流
- `RdpView`: 鼠标事件发送到连接
- `spice-server::InputsChannel`: 服务端输入通道
- `DealRelativeMouse`: Windows相对鼠标处理
- `SangforVMice`: 内核鼠标过滤驱动

---

### 12. 键盘输入事件处理流程

```
客户端(Android):
  RdpView::注册RdpKeyListener
    → RdpKeyListener::onKey(keyCode, event) → Scancode/TgsScancode映射
    → key DOWN: RdpView::sendKeyboardInput(RDP_INPUT_KEYCODE, RDP_KEY_FLAG_PRESSED, scancode)
    → key UP: RdpView::sendKeyboardInput(RDP_INPUT_KEYCODE, RDP_KEY_FLAG_RELEASED, scancode)
    → RdpView::sendInput() → RDP_MSG_SENDINPUT → RdpConn handler
    → 会话激活时: setNeedUpdateKbState(KEY_SYNS_ALL) → 同步Ctrl/Shift/Alt释放和Lock键
    → 特殊热键: sendCADHotKey() (Ctrl+Alt+Del), resetCSAKeys() (释放修饰键)
    → 服务端Lock状态: onKeyLocksStateUpdate() → 重同步CapsLock/NumLock

服务端(spice-server):
  InputsChannelClient::handle_message() → SPICE_MSGC_INPUTS_KEY_DOWN/UP
    → SpiceKbdInterface::push_scan_freg() → 发送scancode到Guest
    → spice_server_kbd_leds() → 推送LED状态到客户端

服务端(Windows):
  VDHook::WH_KEYBOARD_LL钩子 → 拦截ESC退出全屏
    → SendInput/keybd_event → 注入键盘事件
```

**关键组件**:
- `RdpKeyListener`: Android键盘事件监听器
- `Scancode/TgsScancode`: Android键码到RDP扫描码映射
- `RdpView`: 键盘事件发送
- `spice-server::InputsChannel`: 服务端键盘输入处理
- `VDHook`: Windows键盘钩子

---

### 13. 主通道业务数据流

```
客户端(Android):
  VDIComWriteVChannelV20::sendMessage(type, bundle)
    ├─ SHELL_CMTC_CLIENT_VERSION → 发送客户端协议版本
    ├─ SHELL_CMTC_CLOSE_DESKTOP → 发送关闭桌面请求
    ├─ SHELL_CMTC_HEARTBEAT → 发送心跳到服务端Shell
    ├─ SHELL_CMTC_SET_WORKAREA → 发送工作区域尺寸
    ├─ SHELL_CMTC_SETOPTS → 发送会话选项
    ├─ SHELL_CMTC_SESSION_CONFIG_OK → 确认会话配置完成
    └─ SHELL_CMT_KEYBOARD_MSG → 发送Win+Break键

  VDIComReadVChannelV20::接收服务端Shell响应
    → 数据加密: 会话密钥加密 → 通过TGS TCP连接发送
    → 虚拟通道初始化: RdpSession::onVDeskChannelsInited() → 通知Activity所有通道就绪

服务端(spice-server):
  MainChannel::pipe item类型
    ├─ RED_PIPE_ITEM_TYPE_MAIN_CHANNELS_LIST → 通道枚举
    ├─ RED_PIPE_ITEM_TYPE_MAIN_PING → 延迟探测
    ├─ RED_PIPE_ITEM_TYPE_MAIN_MOUSE_MODE → 鼠标模式变更
    ├─ RED_PIPE_ITEM_TYPE_MAIN_AGENT_DATA → VDI代理数据
    ├─ RED_PIPE_ITEM_TYPE_MAIN_INIT → 初始化消息
    ├─ RED_PIPE_ITEM_TYPE_MAIN_SYNC_TIME → 时间同步(Sangfor)
    └─ RED_PIPE_ITEM_TYPE_MAIN_USB_CHANNEL_REQ → USB通道请求(Sangfor)

  Init消息: MainChannelClient::push_init()
    → 显示通道提示/鼠标模式/多媒体时间/RAM提示
```

**关键组件**:
- `VDIComWriteVChannelV20`: VDI Shell写通道(客户端→服务端)
- `VDIComReadVChannelV20`: VDI Shell读通道(服务端→客户端)
- `spice-server::MainChannel`: SPICE主通道
- `MainChannelClient`: 主通道客户端状态管理
- `RdpSession::onVDeskChannelsInited()`: 通道初始化完成通知

---

### 14. 通道建立流程

```
客户端(Android):
  RdpConn::creatConn() → 根据协议创建连接
    ├─ VirtualDesk → TgsConn
    └─ 其他 → NgsConn

  NgsConn通道初始化:
    ├─ SoundVChannel → 音频播放
    ├─ AudinVChannel → 麦克风输入
    ├─ USBDeviceVChannel → USB映射
    ├─ UsbTrayVChannel → USB托盘图标
    ├─ ClipboardVChannel → 剪贴板共享
    ├─ FileSystemVChannel → 文件系统重定向
    ├─ RappLogonWriteVChannel/RappLogonReadVChannel → 远程应用登录
    ├─ RappComWriteVChannel/RappComReadVChannel → Shell通信
    ├─ VDIComWriteVChannelV20/VDIComReadVChannelV20 → VDI Shell通信
    ├─ TsmfVChannel → 视频重定向
    ├─ MmfrVChannel → Flash视频重定向
    └─ DkeyVChannel → 动态密钥

  TgsConn通道初始化(SPICE协议):
    ├─ 显示通道 → 连接和初始化
    ├─ 输入通道 → 连接和初始化
    ├─ 音频通道 → 连接和初始化
    ├─ 光标通道 → 连接和初始化
    ├─ USB重定向通道 → 连接和初始化
    └─ 剪贴板通道 → 连接和初始化

  每个VChannel: 注册到连接 → 创建HandlerThread → 异步处理
  → RdpConnListener::onVDeskChannelsInited() → 通知会话所有通道就绪

服务端(spice-server):
  reds::新客户端连接 → RedChannel::create_client()
    → 能力协商(SPICE_COMMON_CAP_*)
    → 认证(Ticket/SASL/SRAP/VMID)
    → 通道注册和初始化
    → MainChannel::push_init() → 发送初始化消息

服务端(Windows vDesktopServ):
  RVLAgent::RVL_CHANNEL_TYPE_MAIN → 主VirtIO串口(SPICE协议)
  RVL_CHANNEL_TYPE_DYNVC → 动态虚拟通道
    → DynamicChannelOpen() → 优先级(LOW/MID/HIGH)
    → 通道生命周期: ESTABLISHED_WAIT → ESTABLISHED → CLOSE_WAIT → CLOSE
```

**关键组件**:
- `RdpConn/TgsConn/NgsConn`: 客户端连接器和通道初始化
- `VChannel`: 虚拟通道基类
- `spice-server::RedChannel`: 服务端通道管理
- `RVLAgent/RVL_CHANNEL_TYPE_DYNVC`: Windows端动态虚拟通道
- `RdpConnListener::onVDeskChannelsInited()`: 通道就绪回调

---

### 15. VDC代理业务数据流

```
客户端(Android):
  Options::linkMode == SRAP_LINK_MODE_VDC → 连接经VDC代理
    → TsComm::QueryTask::run() → 连接csService.getVpnAddress()(VDC地址)
    → TsComm::pushVpnHeader() → 前置SSL头(0x17, 0x03, 0x01, datalen)
    → TsComm::dataCrypt() → 会话密钥加密包体
    → 认证: csService.getVpnTwfid() + csService.getVpnRandom() → VPN会话凭证
    → NetDetector::initProxy(vpnIp, vpnPort, vpnUser, twfId, vpnRandom, detectIp, detectPort)
    → Shell通道心跳维持代理连接

服务端(Windows VDAgent):
  VDC数据流经VirtIO串口通道:
    → CVdcMsgHandler::ChannelReadComplete() → 接收原始数据
    → 解析为VDAgentMessage结构
    → VD_AGENT_TUNNEL_DATA → HandleProxy()
    → 提取proxy_msg → PROXY_CTRL_REQ/REP, PROXY_DATA, PROXY_INFO, PROXY_ERROR
    → 控制请求: CMSG_CONNECT_VDC, CMSG_GET_PACK
    → 数据消息: CVdcLogicHandler::DispatchVDIMsg()
    → 出站: SendVDIMsg() → VDIChunk + VDAgentMessage → 写入VirtIO通道
```

**关键组件**:
- `TsComm`: 客户端通信层，VDC代理模式连接
- `Options::linkMode`: 连接模式(SRAP_LINK_MODE_VDC)
- `NetDetector`: 网络探测(代理模式)
- `CVdcMsgHandler`: Windows端VDC代理消息处理
- `CVdcLogicHandler`: VDC逻辑分发
- `VDAgentMessage/VDIChunk`: VDC代理协议数据结构

---

### 16. 分辨率同步流程

```
客户端(Android):
  RdpManager::newSession() → autoResolution(bundle, false)
    → HackDisplay::获取屏幕width/height → 设置bundle宽高

  会话连接后服务端分辨率变更:
    RdpConnListener::onSetDisplayResolution(width, height) → RdpSession
    → MSG_SET_DISPLAY_RESOLUTION → Activity
    → RdpView::finishResolution(width, height) → RDP_MSG_FINISH_RESOLUTION

  工作区域通知:
    VDIComWriteVChannelV20::sendMessage(SHELL_CMTC_SET_WORKAREA) → 发送当前显示区域
    → RdpSession::onNotifyUpdateResolution(width, height) → 服务端发起分辨率更新

  分辨率切换失败:
    RdpSession::onSwitchResolutionFail(type) → 通知Activity

服务端(spice-server):
  Guest::QXL_MONITORS_CONFIG → handle_dev_monitors_config_async()
    → display_channel_update_monitors_config() → 更新MonitorsConfig
    → dcc_push_monitors_config() → 发送到客户端

  客户端请求变更:
    VDAgentMonitorsConfig → reds_on_main_agent_monitors_config()
    → reds_client_monitors_config() → red_qxl_client_monitors_config()

  设备显示信息(DPI/分辨率):
    VDAgentGraphicsDeviceInfo → reds_send_device_display_info()
    → StreamDeviceDisplayInfo → 流式设备显示信息

服务端(Windows):
  DesktopLayout::update_client_monitor_config() → 接收客户端配置
    → DesktopLayout::set_displays() → ChangeDisplaySettingsEx()
    → CDisplayDevice::AddCustomResolution_QXL/IDD → 自定义分辨率
```

**关键组件**:
- `RdpManager/autoResolution`: 客户端自动分辨率
- `HackDisplay`: 屏幕尺寸获取
- `RdpView/finishResolution`: 客户端分辨率应用
- `VDIComWriteVChannelV20`: 工作区域通知
- `spice-server::MonitorsConfig`: 服务端显示器配置
- `DesktopLayout/CDisplayDevice`: Windows端分辨率管理

---

### 17. DPI同步流程

```
客户端(Android):
  Options::setOptions(Bundle) → 解析VDC返回的分辨率/DPI配置
    → HackDisplay::读取DisplayMetrics(包含density/DPI值)
    → DipToPx::DPI缩放转换
    → autoResolution() → DPI参与显示尺寸计算
    → Shell通道SHELL_CMTC_SET_WORKAREA → 传递DPI相关显示参数

服务端(Windows vdagent):
  SyncDpiSetting::Init() → 接收客户端DPI百分比
    → SyncDpiSetting::RequestSyncDpi() → 专用DPI同步线程
    → 读取当前系统DPI → 写入注册表(LogPixels, FocusBorderHeight/Width)
    → 触发Explorer刷新 → DPI生效
```

**关键组件**:
- `Options`: 客户端连接选项，包含DPI配置
- `HackDisplay`: DisplayMetrics读取
- `DipToPx`: DP到像素转换
- `SyncDpiSetting`: Windows端DPI同步管理
- `VDIComWriteVChannelV20`: Shell通道DPI参数传递

---

### 18. 会话水印刷新流程

```
客户端(Android):
  WaterMarkView::创建(session, config Bundle) → 解析VDC水印配置
    → extractConfig(Bundle) → 解析水印设置(颜色/透明度/斜率/布局/内容)
    → initWaterMarkHandler() → 创建HandlerThread用于位图更新
    → startTimerTasks()
        ├─ WATER_MARK_VM_VDC: 每1分钟 → HANDLER_QUERY_AND_UPDATE_TIME → 从TCAgent获取VDC时间戳
        ├─ WATER_MARK_VM_IP/MAC: 每5秒(初始)/1分钟 → HANDLER_QUERY_VMADDR → 从Agent通道查询VM IP/MAC
        └─ WaterMarkView::updateBitmap() → 渲染水印文本到缓存位图(旋转)
    → onDraw() → 根据布局(3x4/全屏/单个)平铺缓存位图
    → updateVMAddr(Bundle) → Agent报告新IP/MAC时更新
    → stopTimerTasks() → View分离时停止定时更新
```

**关键组件**:
- `WaterMarkView`: 水印渲染视图，管理水印生命周期
- `WaterMarkHander`: 水印位图更新HandlerThread
- `TCAgentProxy`: 与TCAgent通信获取VDC时间
- `RdpSession`: 会话管理，水印配置传递

---

### 19. 单点登录(SSO)流程

```
客户端(Android):
  认证完成后 → SsoSetting::parseSsoConf(isAuthAddress)
    → DataManager::请求 /por/sso_info.csp → 获取SSO项目列表
    → 解析JavaScript ssoStore数组(id, name, account, type, service)
    → 仅存储REMOTEAPP类型的SSO项目
    → 用户可修改SSO凭证: SsoSetting::changeSsoConf(user, pswd, indices)
    → POST /por/sso_change.csp(ssoName, ssoPwd, rcId列表)
    → UDM场景: 使用已登录VDC地址而非用户登录地址
    → SSO凭证在连接远程应用资源时自动填入

服务端(Windows):
  VDAgent::接收VDC凭证 → WM_VDSSO_USERLOGIN消息
    → SSOComm::共享内存/事件传递凭证到VDsso
    → CSSOProvider::注册Windows凭据提供程序
    → Windows登录界面 → CSSOCredential::GetSerialization() → 返回预填凭证
    → CSSOCredential::SetSelected() → pbAutoLogon = TRUE → 自动登录
    → XP兼容: SSOGinaHook → WlxDialogBoxParam钩子 → 自动填入
```

**关键组件**:
- `SsoSetting`: 客户端SSO配置解析和管理
- `DataManager`: HTTP请求SSO信息
- `CSSOProvider`: Windows凭据提供程序COM组件
- `CSSOCredential`: 自动登录凭据实现
- `SSOComm`: 共享内存/事件通信
- `SSOGinaHook`: XP时代自动登录钩子

---

### 20. USB设备映射流程

```
客户端(Android NGS模式):
  USBDeviceManager::init(clsFilters, blackFilters, whiteFilters, maxUSBMap, stgEnable, enable)
    → 注册ACTION_SANGFOR_USB_INSERT/REMOVE广播
    → USB插入: reflashUSBDeviceMap() → 扫描设备 → 应用类/黑白名单过滤
    → autoBindUSBDevice(session) → 自动映射到当前会话
    → USBDeviceVChannel::mUSBDeviceConnProxy → 管理每会话USB设备绑定
    → USB数据通过USBDeviceVChannel虚拟通道传输

客户端(Android TGS模式):
  TgsUSBDeviceManager → TGS/SPICE协议USB映射
    → UsbTrayVChannel/UsbTrayConnProxy → USB托盘图标通信
    → RdpSession::notifyTgsUsbDeviceListChanged() → 更新USB列表UI
    → 重连时: TgsUSBDeviceManager::reflashUsbDeviceWithTray(rcId) → 重新映射
    → USBCameraConfig/UVCCameraEncoderConfig → 摄像头USB配置
    → 最多12个USB设备

服务端(spice-server):
  reds_probe_usb_channels_type() → 发现可用USB通道
    → reds_get_usb_channel() → 按主机控制器类型分配通道
    → main_channel_client_handle_usb_channel_request() → 处理客户端USB请求
    → SPICE_MSG_MAIN_USB_CHANNEL → 发送通道信息到客户端
    → SPICE_USBREDIR_CAP_RATE_LIMIT → USB速率限制(Sangfor)
    → spicevmc_deal_usb_rate_limit_msg() → 处理速率限制消息

服务端(Windows):
  CVdcLogicHandler::OnUSBMapUpdate() → VDC下发USB映射更新
    → VDTray::系统托盘应用 → USB设备映射配置UI
    → sfstorfilter → 存储过滤驱动(USB存储设备识别)
    → WinscardFun → WinSCard钩子(USB CCID智能卡重定向)
```

**关键组件**:
- `USBDeviceManager`: NGS(RDP)USB设备管理
- `TgsUSBDeviceManager`: TGS(SPICE)USB设备管理
- `USBDeviceVChannel/UsbTrayVChannel`: USB虚拟通道
- `spice-server::spicevmc`: SPICE USB重定向通道
- `CVdcLogicHandler/VDTray`: Windows端USB策略和UI
- `sfstorfilter/WinscardFun`: Windows端USB存储和智能卡驱动

---

### 21. 高拍仪(Camera)优化流程

```
客户端(Android):
  VDC下发摄像头配置 → USBCameraConfig解析
    → 优化标志位:
        ├─ CONFIG_FLAG_STARTACC → 硬件加速
        ├─ CONFIG_FLAG_REQPROXY → 代理模式
        ├─ CONFIG_FLAG_RESOLUTION → 分辨率覆盖
        └─ CONFIG_FLAG_FORMAT → 格式覆盖
    → USBCameraConfig字段: mWidth/mHeight(分辨率), mFormat(像素格式)
        mStartAcc(加速启用), mFullReset/mPartReset(重置控制)
        mThroughPc(透传模式), mReqProxy(代理请求), mLevel(优化级别)
    → UVCCameraEncoderConfig → UVC摄像头H.264硬编码配置
    → camera.json → 摄像头设备过滤配置(ConnectActivity::initCameraConfig())
    → UsbBulkCacheIds/UsbBulkCacheParam → USB批量传输缓存优化
    → UsbMPQuirkIds → 多播放摄像头设备兼容性处理

服务端(Windows):
  ParseUserPolicy::解析摄像头优化策略
    → ChinesePolicyLog::SaveCameraOptimization() → 审计日志
    → RVLAgent::应用摄像头重定向质量/性能配置
```

**关键组件**:
- `USBCameraConfig`: 摄像头优化配置解析
- `UVCCameraEncoderConfig`: UVC编码器配置
- `UsbBulkCacheIds/UsbBulkCacheParam`: USB批量缓存优化
- `UsbMPQuirkIds`: 设备兼容性处理
- `ParseUserPolicy/ChinesePolicyLog`: 策略解析和审计

---

### 22. 虚拟机关闭电源处理流程

```
客户端(Android):
  用户点击关机 → RdpView::powerShutdownViaVDC()
    → RDP_MSG_POWER_SHUTDOWN_VIA_VDC → 通过VDC控制器关机
    → RdpView::powerShutdown() → RDP_MSG_POWER_RESET → 直接通过SPICE协议关机
    → TsCommPower::sendConfQuery() → VDI_TSMSG_VM_POWER(rcId + TWFID + opt)
    → RdpSession::onVDIPowerOptResult(opt, result) → MSG_VDI_POWER_OP_RESULT
    → QueryPowerShutDownDialog::确认对话框

服务端(Windows):
  VDC → CVdcLogicHandler::OnSystemShutdown() → 处理VDC发起的关机
    → VDIControl::命令行工具(shutdown/reboot/logoff)
    → CSessionManage::DisconnectSession/LogoffSession/LogoffUser → WTS会话管理
    → VDMonitor::监控显示/服务状态 → WTS事件监控
```

**关键组件**:
- `RdpView`: 关机操作入口(VDC/SPICE两种方式)
- `TsCommPower`: VDC电源操作消息
- `QueryPowerShutDownDialog`: 关机确认UI
- `CVdcLogicHandler`: Windows端VDC关机命令处理
- `VDIControl/CSessionManage`: Windows端关机/会话管理

---

### 23. 虚拟机重启电源处理流程

```
客户端(Android):
  RdpView::powerReset() → RDP_MSG_POWER_RESET → Handler
    → Handler发送重启命令通过TGS连接
    → 服务端断开会话 → RdpSession::processDisconnected()
    → mConnStatus == RDP_STATUS_RESTARTING → 进入重启状态
    → RdpManager::visitVDesk() → TsComm::queryConf() → 查询VM状态
    → TsCommVDI40::recvConfReply() → VM在RESET/MIGRATE状态
        → RETURN_CONTINUE/RETURN_CONTINUE_FIRST → isCanRequeryConf() → 6秒延迟重试
    → VM恢复在线(状态OK) → 创建新会话并连接
    → RdpSession::mReconnCount → TGS重连尝试(重启最多3次)
```

**关键组件**:
- `RdpView::powerReset()`: 重启操作入口
- `RdpSession::processDisconnected()`: 断连处理，重启状态跟踪
- `RdpManager::visitVDesk()`: 重新查询配置
- `TsCommVDI40::recvConfReply()`: VM状态轮询(6秒间隔)
- `RdpSession::mReconnCount`: 重连计数器

---

### 24. 还原快照处理流程

```
客户端(Android):
  用户触发快照还原 → SnapshotManager::qrySnapshotInfoForRecovery()
    → qrySnapshotInfo() → VDI_TSMSG_SNAPSHOT_INFO_REQ → TsCommSnapshot → 通过VDC
    → VDC返回快照列表 → processQryInfoRet() → 缓存列表并显示选择对话框
    → 用户选择快照 → recoverSnapshot(snapInfo, cmd) → VDI_TSMSG_RECOVER_SNAPSHOT_REQ
    → processRecoveryRet() → 记录mRecoverStartTime → 显示恢复中对话框 → 开始状态轮询
    → qrySnapshotTaskStateDelayed() → 每30秒发送VDI_TSMSG_SNAPSHOT_STATE_QRY
    → processQryStateRet()
        ├─ RECOVERYING → 继续轮询
        ├─ SUCCESS → 恢复成功
        └─ FAILED → 恢复失败
    → 超时: 3分钟(mRecoverStartTime)
    → 恢复期间: RdpSession::setRecovering(true) → 断连后重启重连
```

**关键组件**:
- `SnapshotManager`: 快照管理器
- `TsCommSnapshot`: 快照VDC通信
- `SnapshotInfoReply/RecoverSnapshotReply`: 快照协议消息
- `RdpSession::setRecovering()`: 恢复状态标记

---

### 25. 网络探测处理流程

```
会话前网络探测:
  NetDetectManager::start() → 注册网络状态BroadcastReceiver → 创建DetectThread
    → DetectThread::run() → 每2秒处理探测项; 每3分钟检查每个主机; 每5分钟保存配置
    → NetDetectTask::run() → HTTP连接host:port(3秒超时) → 检查AC重定向
    → detect(host, port) → DETECT_SUCCESS/FAILED/UNKNOWN
    → 结果持久化到net_detect.json

会话内网络探测:
  NetDetector::创建(Options) → 支持三种模式:
    ├─ 直连模式
    ├─ VDC代理(initProxy)
    └─ AD代理(initAd)
  → startDetect() → MSG_DETECT每1秒 + MSG_SEND_TO_VDC每60秒
  → detect() → getNetStatus()(原生) → 测量延迟/抖动 → 缓存结果 → 通知UI
  → sendToVdc() → 每60秒发送缓存NetStatusLog列表到TCAgent → 转发VDC
  → IP变更检测: 延迟≥1999ms且IP变更 → onIpChanged回调
  → stop() → 发送最终缓存 → 释放原生资源

TCAgent网络探测:
  TCAgentNetDetect::ping VDC/网关 → HTTP连通性检查 → NET_OK/NET_CHANGED/NET_ERROR
  → NetSwitchObsever::以太网上/下事件 → 触发重连
  → NetSwitchStateManager::读取硬件开关(sys/class/switch/sxf-lan-switch/state) → 双网切换
```

**关键组件**:
- `NetDetectManager/NetDetectTask`: 会话前网络探测
- `NetDetector`: 会话内网络探测(直连/VDC代理/AD代理)
- `TCAgentNetDetect`: TCAgent网络检测
- `NetSwitchObsever`: 网络状态监听
- `NetSwitchStateManager`: 双网切换管理
- `NetStatusLog`: 网络状态日志数据结构

---

### 26. Aspace(UDM)登录流程

```
客户端(Android):
  UDM场景检测: Common::isUdm(PROP_KEY_IS_UDM_SCENE)
    → 用户选择不同VDC资源 → UdmDevStateManager::checkSwitchVdc(vdc_id)
        ├─ ERROR → 错误
        ├─ ONLINE → 已在线
        ├─ SWITCH_VDC → 需切换VDC
        └─ LOG_IN_VDC → 需登录VDC
    → requestAuthCode() → 获取auth_code(UDM)
    → UdmDevStateManager::requestAuthVdc(vdc_id, realLine)
        → 发送access_key + auth_code到VDC /por/udm_sso_auth.csp
    → parseResultXml() → 成功 → setCookie(realLine) → 保存TWFID
    → setCookie() → SettingManager::保存VDC real line地址和TWFID
    → twfIdAuthVdc() → /por/login_sid.csp(已保存TWFID) → 会话式VDC登录
    → sendRequestkeepAlive() → /por/udm_keepalive.csp → 定期保活
    → tryConnVdcAddress(vdc_id) → ping lan_ip/wan_ip → VDC地址可达性
    → VDC切换后: RdpManager::clearCurVdcSession() → 清除旧会话 → 建立新VDC会话
```

**关键组件**:
- `UdmDevStateManager`: UDM设备状态管理(单例)
- `SettingManager`: 设置管理(VDC地址/TWFID保存)
- `ResourceManager`: 资源管理
- `HttpConnect`: HTTP通信(UDM SSO认证)
- `RdpManager::clearCurVdcSession()`: VDC切换清理

---

### 27. 视频重定向流程

```
客户端(Android TSMF):
  JNI层调用 → TsmfVChannel::startPlayer(deviceIns, playerIns, flags)
    → 检查播放器映射去重 → 创建MmrVideoPlayer
    → postAddVideoView() → 主线程创建VideoView
    → 等待VideoView::surfaceCreated()(最多2秒)
    → MmrVideoPlayer::初始化原生视频播放器(Surface)
    → 原生代码解码渲染到VideoView SurfaceView
    → 支持视频和音频标志(TSMF_PLATFORM_FLAG_*)
    → H5 Chrome标志(TSMF_PLATFORM_FLAG_H5CHROME)
    → 停止: MmrVideoPlayer销毁 → MSG_REMOVE_VIDEOVIEW → 移除VideoView
    → 全屏: isEnterFlashFullScreen → 布局变更

服务端(Windows MMR):
  SRAPMMRFilter → DirectShow过滤器 → 拦截标准视频播放
  ChromeMMRFilter → 拦截Chrome视频渲染
    → mmr_channel(FSM状态机) → 共享内存IPC → DVC Host → 转发到客户端
  mmr_service → MMR服务初始化/清理
  pres_proxy → H5视频重定向代理
```

**关键组件**:
- `TsmfVChannel`: 客户端TSMF视频重定向通道
- `MmrVideoPlayer`: 原生视频播放器
- `VideoView`: SurfaceView视频渲染视图
- `SRAPMMRFilter/ChromeMMRFilter`: Windows端DirectShow过滤器
- `mmr_channel`: MMR动态虚拟通道(FSM状态机)

---

### 28. H5视频重定向流程

```
客户端(Android):
  服务端指示H5视频 → TSMF_PLATFORM_FLAG_H5CHROME标志
    → VideoView::创建(isH5Chrome=true) → title="SfH5View"
    → H5视频位置: TSMR_H5_HIDE_LEFT/Top = -9000(离屏隐藏)
    → RGBA_8888格式SurfaceView渲染
    → MmrVideoPlayer::调整VideoView位置/尺寸(服务端GeometryInfo)

服务端(Windows):
  VDBrowserRedir → 浏览器重定向DLL
    → BrowserRedirProtocol → DVC协议(URL/region/active/hide/close/heartbeat/fullscreen/zoom/proxy_data)
    → RedirChromeService → Chrome服务
    → RedirWebsocket → WebSocket代理
    → pres_proxy::H5视频重定向代理
    → VDBase::SetClientH5RedirCap()/GetClientH5RedirCap() → H5重定向能力设置
```

**关键组件**:
- `TsmfVChannel(TSMF_PLATFORM_FLAG_H5CHROME)`: H5视频标志
- `VideoView("SfH5View")`: H5视频渲染视图
- `MmrVideoPlayer/GeometryInfo`: 视频位置管理
- `VDBrowserRedir/BrowserRedirProtocol`: Windows端浏览器重定向
- `RedirChromeService/RedirWebsocket`: Chrome服务和WebSocket代理

---

### 29. 极域广播(Redu)流程

```
VDC下发广播命令:
  TCAgent::SpecificCmdRequest → TCAgentSystem → PluginManager → TCAgentPlugin

TCAgentPlugin:
  ReduAgent::nativeInit() + nativeStart() → redu_agent监听TCP 9013端口
    → 外部进程(VM中VDI Agent/redu服务器)连接9013
    → REDU_AGENT_MSG_TYPE_OPEN(redu_msg_open: IP/端口/分辨率/类型/音频参数)
    → ReduAgent::processReduMessage(OPEN) → 解析配置 → 设置系统属性
    → PROP_KEY_REDU_ENABLE=1 → 启动EasyConnect或发送广播通知

EasyConnectPlugin在线模式:
  ReduOnlineSession::nativeInit() → 初始化原生redu协议栈
    → SPICE DVC通道接收广播视频/音频流
    → nativeAddView → 创建ReduVideoView → 添加到布局
    → 原生video_player解码渲染(JPEG/H.264 + RGA硬件渲染)
    → 课程调度广播: REDU_VDESK_SHUTDOWN/SHUTDOWN_NOW/RESTART → 倒计时对话框

EasyConnectPlugin离线模式:
  ReduOfflineSession::nativeInit() + nativeStart()
    → 连接RTP/组播广播服务器 → 解码渲染
    → 最多5次自动重试 → 失败设PROP_KEY_REDU_ENABLE=0退出
    → 停止广播: nativeStop() + nativeDestroy()

课程切换:
  VDC::SpecificCmdRequest(TCMG_EDU_OPT_CHANGRC/SHUTDOWN_VM/RESTART_VM)
    → TCAgentPlugin → 广播到EC插件 → PowerBroadcastReceiver → 倒计时对话框
```

**关键组件**:
- `TCAgentPlugin::ReduAgent`: 广播代理中间件(监听9013端口)
- `EasyConnectPlugin::ReduOnlineSession`: 在线广播会话(DVC通道)
- `EasyConnectPlugin::ReduOfflineSession`: 离线广播会话(RTP/组播)
- `ReduVideoView`: SurfaceView视频渲染
- `native video_player`: 原生视频解码器(JPEG/H.264 + RGA)
- `ReduConstants`: 广播常量(广播动作/属性键/命令类型)

---

### 30. 课程表切换流程

```
VDC下发课程切换命令:
  TCAgent::TCCM_SPECIFIC_CMD → TCAgentSystem → PluginManager
    → TCAgentPlugin::ReduAgent::procMessage(PLUGIN_MSG_TYPE_COURSE)
    → REDU_COURSE_MSG_SWITCH → 映射命令到广播:
        ├─ TCMG_REDU_OPT_CHANGRC → BROADCAST_ACTION_REDUAGENT(REDU_VDESK_CHANGE)
        ├─ TCMG_REDU_OPT_SHUTDOWN_VM → BROADCAST_ACTION_EC_PLUGIN_REDU(REDU_VDESK_SHUTDOWN)
        ├─ TCMG_REDU_OPT_RESTART_VM → BROADCAST_ACTION_EC_PLUGIN_REDU(REDU_VDESK_RESTART)
        └─ TCMG_REDU_OPT_SHUTDOWN_VM_NOW → BROADCAST_ACTION_EC_PLUGIN_REDU(REDU_VDESK_SHUTDOWN_NOW)

EasyConnectPlugin:
  PowerBroadcastReceiver::接收课程广播
    → ReduOnlineSession::处理关机/重启命令
    → 倒计时对话框(首次提示/下次提示/最后提示/强制关机)
    → RdpSession::setEduReboot(true) → 标记为教育重启
    → processDisconnected() → RDP_STATUS_DISC_BY_SERVER
    → RcSwitchPopUpWindow → 课程资源切换UI
    → ProgramListDialog/ProgramListView → 可用课程程序
    → ReAppListDialog → 远程应用列表

服务端(Windows):
  EduRcShutDownInfo → 教育课程资源关机信息
  VDEdu::EduAssistService → 教育辅助服务
  VDEdu::EduComn::AudioCapture → 教育音频捕获
```

**关键组件**:
- `TCAgentPlugin::ReduAgent`: 课程命令路由
- `EasyConnectPlugin::PowerBroadcastReceiver`: 课程广播处理
- `ReduOnlineSession`: 在线会话课程切换
- `RdpSession::setEduReboot()`: 教育重启标记
- `RcSwitchPopUpWindow/ProgramListDialog`: 课程切换UI
- `EduRcShutDownInfo`: 教育关机信息

---

### 31. 双网切换流程

```
客户端(Android):
  SvpnActivity::注册NetWorkBroadcastReceiver → 网络状态变更
    → RdpManager::onEthStateChanged(connected)
        ├─ 断网: session.disconnect() → 断开所有会话
        └─ 恢复: session.onStatusChange(RDP_STATUS_DISCONNECTED) → 触发重连
    → SettingManager::双网TWFID管理
        ├─ TWFID_UDM_VDC_TWFID1 → 网卡1
        └─ TWFID_UDM_VDC_TWFID2 → 网卡2
    → Common::isNetworkOne() → 判断活动网络

  TCAgent双网切换:
    NetSwitchStateManager::读取硬件开关(sys/class/switch/sxf-lan-switch/state)
    → 映射按钮状态到network1/network2 → 判断是否发生网络变更
    → NetSwitchObsever::以太网事件 → TCAgentNetDetect::detect() → 探测网络
    → NET_CHANGED → TCAgentSystem::reConnect() → 关闭Socket → 重启连接流程
    → NET_OK → 广播成功 → 重启EasyConnect

  崩溃恢复:
    SettingManager::setCrashActivityAndFlagOnNetChanged() → 保存崩溃状态
    → ConnectActivity::exitECProcessReceiver → 强制退出处理
    → SvpnActivity::onCreate() → isCrashed()检查 → 崩溃恢复
```

**关键组件**:
- `SvpnActivity`: VDC Activity，网络变更监听
- `RdpManager::onEthStateChanged()`: 网络状态处理
- `SettingManager`: 双网TWFID管理
- `NetSwitchObsever/NetSwitchStateManager`: TCAgent双网切换
- `TCAgentNetDetect`: 网络健康探测

---

### 32. ROM升级更新流程

```
客户端(Android/TCAgent):
  ConnectActivity::checkUpdate() → 创建CheckUpdateTask
    → CheckUpdateTask::doInBackground()
        ├─ initTinECURL() → 从TCAgent获取selectURL(最多等2秒)
        ├─ requestModule() → HTTP GET selectURL + "/com/PhoneModule.xml" → 模块配置
        └─ parseModule(ecModuleXML) → 解析服务端版本和配置
    → updateOrGoOut(opt)
        ├─ VERSION_NONE → 版本正常 → gotoAuthActivity() → 进入认证
        ├─ VERSION_UPDATE → 服务端版本过低 → showUpdateDialog() → 提示更新
        └─ VERSION_FAIL → 连接失败 → 显示VDI中心对话框
    → DownloadApkActivity::下载APK → 安装ROM升级

TCAgent ROM更新:
  TCAgent::TCCM_SETCONF → SetConfRequest(文件信息: TCCM_IFILE_AGENT)
    → TCAgentSystem::处理文件传输 → 下载新版本Agent
    → TCCM_FILE → FileRequest/FileReply → 文件分块传输
    → 安装升级包 → 重启TCAgent服务
```

**关键组件**:
- `ConnectActivity::checkUpdate()`: 版本检查入口
- `CheckUpdateTask`: 异步版本检查任务
- `initTinECURL()`: 获取更新URL
- `DownloadApkActivity`: APK下载安装
- `TCAgent::TCCM_SETCONF/TCCM_FILE`: TCAgent ROM下发和文件传输

---

### 33. VDC代理业务数据流

```
客户端(Android) - VDC代理模式:
  Options::linkMode == SRAP_LINK_MODE_VDC
    → TsComm::QueryTask → 连接csService.getVpnAddress() → VDC地址
    → pushVpnHeader() → SSL头(0x17, 0x03, 0x01, datalen)前置
    → dataCrypt() → 会话密钥加密包体
    → 认证: csService.getVpnTwfid() + csService.getVpnRandom() → VPN凭证
    → NetDetector::initProxy() → 代理模式网络探测
    → Shell通道心跳 → 维持代理连接

服务端(Windows) - VDC代理隧道:
  VirtIO串口通道 → CVdcMsgHandler::ChannelReadComplete()
    → 解析VDAgentMessage → VD_AGENT_TUNNEL_DATA
    → HandleProxy() → proxy_msg
        ├─ PROXY_CTRL_REQ/REP → 控制请求(CMSG_CONNECT_VDC, CMSG_GET_PACK)
        ├─ PROXY_DATA → CVdcLogicHandler::DispatchVDIMsg() → 分发VDI消息
        ├─ PROXY_INFO → 代理信息
        └─ PROXY_ERROR → 代理错误
    → 出站: SendVDIMsg() → VDIChunk + VDAgentMessage → VirtIO通道
```

**关键组件**:
- `TsComm`: 客户端VDC代理通信(VPN头/加密/认证)
- `NetDetector(initProxy)`: 代理模式网络探测
- `CVdcMsgHandler`: Windows端VDC代理消息处理
- `CVdcLogicHandler`: VDC逻辑消息分发
- `VDAgentMessage/VDIChunk`: 代理协议数据结构

---

### 34. AD代理业务网络数据流

```
客户端(Android) - AD代理模式:
  Options::linkMode == SRAP_LINK_MODE_AD
    → AD加密密钥: firstKeyFileName, secondKeyFileName, thirdKeyFileName, workKeyFileName
    → TsComm::handshake() + dataCrypt() → AD专用4段密钥加密
    → NetDetector::initAd(adIp, adPort, host, port, firstKey, secondKey, thirdKey, workKey)
    → RdpManager::getVpnAddress() → SystemConfiguration::getVpnInfo() → VPN地址
    → Options::procOrderedLink() → 连接失败时切换直连/代理模式

服务端(Windows) - AD域加入和代理:
  VDC下发域信息(AM_DOMAIN_INFO) → CVdcLogicHandler::OnGetJoinDomain()
    → CJoinADThread::Run() → 检查当前域状态 → JoinDomain(域名/管理员/密码/OU)
    → SyncDomainDate() → 同步域时间
    → OnJoinDomainResult() → 通知VDC加入结果
    → GetComputerDomainStatus() → 检查域加入状态
    → GetDomainIPAddress() → 获取域IP

  AD代理(网络层):
    VDProxyWfp → 内核WFP驱动 → 拦截和重定向网络流量
    VDProxyProvider → 用户态代理配置和认证
    ProxyProvider → 代理实现
    ProxyFilter → 网络流量过滤
    ProxyCredential → 代理认证凭据
    VDStatusMgr → 代理状态管理
```

**关键组件**:
- `Options(SRAP_LINK_MODE_AD)`: AD代理模式配置和4段密钥
- `TsComm`: AD加密通信
- `NetDetector(initAd)`: AD代理网络探测
- `CJoinADThread`: Windows端AD域加入
- `CVdcLogicHandler`: AD域命令处理
- `VDProxyWfp/VDProxyProvider`: AD网络代理驱动和服务

---

### 35. Flash视频重定向(FMMR)流程

```
客户端(Android):
  MmfrVChannel::创建(TgsConn) → SPICE协议Flash重定向
    → MmfrSuplement::创建 → 管理Flash叠加区域
    → MMFR_MSGTYPE_ACK_PROXY(0x101) → 设置mProxyPort → WebView代理
    → MMFR_MSGTYPE_ACK_OPEN(0x03) → 创建FlashWebView(桌面UA + HTTP代理)
    → FlashWebView::加载Flash内容 → 127.0.0.1:mProxyPort代理
    → MMFR_MSGTYPE_ACK_UPDATE(0x04) → 更新Flash窗口位置/几何
    → MMFR_MSGTYPE_ACK_CLOSE(0x05) → 关闭Flash WebView
    → MMFR_MSGTYPE_ACK_VOLUME(0x08) → 调整Flash视频音量
    → MMFR_MSGTYPE_ACK_HIDEFLASH(0x0a)/SHOWFLASH(0x0b) → 显示/隐藏Flash窗口
    → 客户端→服务端: MMFR_MSGTYPE_REQ_REDIRECT(0x06) URL重定向, MMFR_MSGTYPE_REQ_RESTORE(0x0b) 页面恢复
    → RdpView::dispatchDraw() → Flash可见区域从RdpView位图中镂空
    → RdpView::mouseWithinFlashArea(x,y) → 鼠标事件分发到Flash WebView或远程桌面
    → 全屏: RdpView::enterFlashFullScreen(true/false)
    → Flash缓存: context.getFilesDir() + "/flash/"

服务端(Windows):
  FlashRedirectObj → COM BHO → 钩子Flash渲染(IE)
    → FlashRedirectHook → 钩子Flash渲染接口
    → FlashRedirectFilter → Flash重定向过滤器
    → FlashRedirectTransport → 传输层
    → FlashRedirectPackage → 数据打包
    → FlashDataChannel → DLL管理Flash数据代理/发送/接收
        ├─ FlashDataProxy → HTTP代理
        ├─ FlashDataSender → 发送Flash数据到客户端
        └─ FlashDataReciver → 接收Flash数据
    → Privoxy → HTTP代理拦截Flash内容请求
    → CDealFlashRedict → 注册/注销Flash重定向COM → 判断网络类型(INTERNET/INTRANET)
    → AudioSession/AudioMixer → Flash音频会话和混音
```

**关键组件**:
- `MmfrVChannel`: 客户端Flash视频重定向通道
- `MmfrSuplement`: Flash叠加区域管理
- `FlashWebView`: 嵌入式WebView(桌面UA + 代理)
- `RdpView::dispatchDraw()`: Flash区域镂空
- `FlashRedirectObj/Hook/Transport/Package`: Windows端Flash重定向COM组件
- `FlashDataChannel/FlashDataProxy`: Windows端Flash数据通道
- `Privoxy`: HTTP代理
- `CDealFlashRedict`: Flash重定向控制和网络类型判断


## 模块依赖关系图

```
┌─────────────────────────────────────────────────────────────────────┐
│                           应用层 (APK)                                │
│  ┌───────────┐  ┌─────────────┐  ┌──────────┐  ┌─────────────────┐   │
│  │  TCAgent  │  │ EasyConnect │  │ WiredSvc │  │ SangforWebView  │   │
│  │   主控    │  │  远程桌面   │  │ 网络管理 │  │    WebView     │   │
│  └─────┬─────┘  └──────┬──────┘  └────┬─────┘  └────────┬────────┘   │
│        │               │               │                 │            │
│  ┌─────┴─────┐  ┌──────┴──────┐  ┌────┴─────┐           │            │
│  │SangforConsle│ │SangforUpdater│ │         │           │            │
│  │  控制台    │  │   升级      │  │          │           │            │
│  └────────────┘  └─────────────┘  │          │           │            │
└──────────────────────────────────┼──────────┼───────────┼────────────┘
                                   │          │           │
                                   ▼          ▼           ▼
┌─────────────────────────────────────────────────────────────────────┐
│                          插件层 (Plugin APK)                         │
│  ┌──────────────────┐  ┌─────────────────────────────────────────┐  │
│  │  TCAgentPlugin   │  │         EasyConnectPlugin               │  │
│  │  (Redu Agent)    │  │  (Redu 多媒体/视频/音频扩展)            │  │
│  └────────┬─────────┘  └───────────────────┬─────────────────────┘  │
└───────────┼────────────────────────────────┼────────────────────────┘
            │                                │
            ▼                                ▼
┌─────────────────────────────────────────────────────────────────────┐
│                          Native 层 (.so)                             │
│                                                                      │
│  ┌──────────────────────────────────────────────────────────────┐  │
│  │                      libatgs (SPICE 核心)                     │  │
│  │  ┌───────────┐ ┌────────────┐ ┌──────────┐ ┌─────────────┐   │  │
│  │  │display-ch │ │inputs-ch    │ │audio-ch  │ │usbredir-ch  │   │  │
│  │  │ 显示通道  │ │ 输入通道    │ │ 音频通道 │ │ USB重定向   │   │  │
│  │  └───────────┘ └────────────┘ └──────────┘ └─────────────┘   │  │
│  │  ┌───────────┐ ┌────────────┐ ┌──────────┐ ┌─────────────┐   │  │
│  │  │cursor-ch  │ │clip-ch     │ │port-ch   │ │mmr-ch       │   │  │
│  │  │ 光标通道  │ │ 剪贴板     │ │ 端口通道 │ │ 多媒体      │   │  │
│  │  └───────────┘ └────────────┘ └──────────┘ └─────────────┘   │  │
│  └──────────────────────────────────────────────────────────────┘  │
│                                                                      │
│  ┌────────────────┐  ┌──────────────┐  ┌───────────────────────┐   │
│  │   libngs      │  │ libtvcmmr    │  │   libtvcmmfr          │   │
│  │  (SRAP协议)   │  │  (MMR)       │  │   (MMFR)              │   │
│  └────────────────┘  └──────────────┘  └───────────────────────┘   │
│  ┌────────────────┐  ┌──────────────┐  ┌───────────────────────┐   │
│  │  libaecbase   │  │  libredu      │  │   libredu_agent       │   │
│  │  (基础工具)   │  │ (Redu核心)    │  │  (Redu Agent)         │   │
│  └────────────────┘  └──────────────┘  └───────────────────────┘   │
│  ┌────────────────┐  ┌──────────────┐  ┌───────────────────────┐   │
│  │  libtclog     │  │ libtchash    │  │   libtcagent          │   │
│  │  (日志)      │  │ (Hash)       │  │  (IP冲突检测)         │   │
│  └────────────────┘  └──────────────┘  └───────────────────────┘   │
└─────────────────────────────────────────────────────────────────────┘
            │
            ▼
┌─────────────────────────────────────────────────────────────────────┐
│                        第三方依赖库                                   │
│  ┌───────────┐ ┌────────┐ ┌────────┐ ┌─────────┐ ┌──────────────┐   │
│  │  OpenSSL  │ │  GLib  │ │  LZO   │ │  LZ4    │ │   FFmpeg     │   │
│  │ SSL/TLS   │ │ 数据结构│ │ 压缩   │ │ 压缩    │ │  音视频解码  │   │
│  └───────────┘ └────────┘ └────────┘ └─────────┘ └──────────────┘   │
│  ┌───────────┐ ┌────────┐ ┌────────┐ ┌─────────┐ ┌──────────────┐   │
│  │  Pixman   │ │libjpeg │ │ libusb │ │  CELT   │ │   libasound  │   │
│  │ 像素操作  │ │ JPEG   │ │ USB    │ │  音频   │ │    ALSA      │   │
│  └───────────┘ └────────┘ └────────┘ └─────────┘ └──────────────┘   │
└─────────────────────────────────────────────────────────────────────┘
```


## 日志文件

### 日志格式说明
logcat.txt、logcat-TCAgent.txt、logcat-EasyConnect.txt日志文件中日志的格式为："时间 [ pid/ tid ] 级别 TAG: 日志内容"
例如：“04-28 18:24:01.330 [ 1188/ 1539] [ INFO] TCAgentSocket: socket begin to connect host:10.70.47.22, port:443 {c:-1}”
“04-28 18:24:01.330” 是今年的日志时间， 1188是进程号， 1539是线程号，INFO是日志级别， 日志TAG是TCAgentSocket， 日志内容是“socket begin to connect host:10.70.47.22, port:443”

### 关键日志文件

| 客户端日志 | tcagent日志 | sbc会话日志 | 虚拟桌面会话日志 | sbc2会话日志 | 工作站（pc纳管）会话日志 | 内核日志 | 系统日志 | 升级日志 |
|---------|---------|---------|---------|---------|-------------|-------------|-------------|-------------|
| logcat-EasyConnect.txt | logcat-TCAgent.txt | logcat-EasyConnect.txt | logcat-EasyConnect.txt | 无 | 无 | dmesg.txt、last_kmsg.txt | logcat.txt | last_log  |

### TCAgent 日志

| 日志 TAG | 说明 | 级别 |
|---------|------|------|
| TCAgent | TCAgent 主控日志 | INFO/DEBUG |
| TCProtocol | 协议处理日志 | INFO |
| TC_LOG | Native 日志库日志 | DEBUG |
| TC_IP | IP 冲突检测日志 | INFO |
| TC_CMD | Shell 命令执行日志 | DEBUG |
| TC_HASH | Hash 计算日志 | DEBUG |

**日志级别定义**:
- ERROR (0): 错误日志
- WARN (1): 警告日志
- INFO (2): 信息日志
- DEBUG (3): 调试日志

### EasyConnect 日志

| 日志 TAG | 说明 | 模块 |
|---------|------|------|
| TGS | SPICE/TGS 核心日志 | libatgs |
| SPICE | SPICE 协议日志 | libatgs |
| TGS_DISPLAY | 显示通道日志 | channel-display |
| TGS_INPUT | 输入通道日志 | channel-inputs |
| TGS_CURSOR | 光标通道日志 | channel-cursor |
| TGS_MAIN | 主通道日志 | channel-main |
| TGS_DVC | DVC 通道日志 | libtgsdvc |
| TGS_USBTRAY | USB 托盘日志 | libtgsusbtray |
| TGS_REDU | Redu 模块日志 | libredu |
| TGS_ZRSOFT | Zrsoft 模块日志 | libredu |
| BASE | EasyConnect 基础库日志 | libaecbase |
| MMR | 多媒体重定向日志 | libtvcmmr |
| MMFR | Flash 重定向日志 | libtvcmmfr |
| NGS | NGS/SRAP 协议日志 | libngs |
| TGS_CONN | 连接管理日志 | spice-session |
| TGS_RENDER | 渲染日志 | aspice_render |
| TGS_RDPDR | 驱动重定向日志 | libtvcdr |
| TGS_USBKEY | USB Key 日志 | libusbkey |

### 日志目录结构

```
./
├── debuggerd-ec-1.txt      # EasyConnect进程的线程堆栈1，提取日志时生成，不一定是问题现场信息
├── debuggerd-ec-2.txt      # EasyConnect进程的线程堆栈2，提取日志时生成，不一定是问题现场信息
├── dumpsys
│   ├── dumpsys_activity.txt # dumpsys activity服务的输出
│   ├── dumpsys_cpuinfo.txt  # dumpsys cpuinfo服务的输出
│   ├── dumpsys_media.camera.txt # dumpsys media.camera服务的输出
│   ├── dumpsys_media.player.txt # dumpsys media.player服务的输出
│   ├── dumpsys_meminfo.txt      # dumpsys meminfo服务的输出
│   └── dumpsys_SurfaceFlinger.txt # dumpsys SurfaceFlinger服务的输出，经常用来卸载排查黑屏问题，检查rdpview的显示区域和是否在最上层
├── history_logs
│   ├── 2025-12-20_10.58.17.tar.gz # 以备份时间命名的备份文件，2025-12-20_10.58.17打包的终端日志文件，可能有多个
├── kernel
│   ├── dmesg.txt # 通过dmesg dump的内核日志
│   └── last_kmsg.txt # 上次开机的内核日志
├── logcat-EasyConnect.txt # EasyConnect的日志文件
├── logcat-TCAgent.txt # TCAgent的日志文件
├── logcat-SangforUpdater.txt # SangforUpdater的日志，下载rom日志
├── logcat.txt # android系统的日志文件
├── network-log 
├── other
│   ├── rk29_display.cfg # 显示器相关的配置
│   ├── rtc_plan.xml  # 定时开关机计划配置
│   └── vga1_edid.bin   # 显示器的edid 数据
├── prop.txt  # 系统属性
├── recovery
│   ├── last_install  # 安装日志
│   ├── last_log # 上次的更新升级日志
│   └── log     # 更新升级日志
└── sysinfo.txt  # 系统信息
```


**关键流程日志实锚点（VDI 5.9.6R1 源码 + 真实样板核对）**

> 来源：《Android4 瘦终端关键日志与异常日志说明》，结合源码与真实样板日志生成。
> 包名 `com.sangfor.vpn.client.thinec`（UI）/ `com.sangfor.tcagent`（TCAgent），
> 样板机 `aDesk-Std`，Android 4.2.2 / SDK 17，`ro.board.platform=rk30xx`，镜像 `r1.s2925.20260327`。
>
> **证据口径**：「日志文件」列均为样板真实出现的文件名；「关键日志」列均为样板真实出现过的字符串
> （`<...>` 为可变部分）。标 `[代码埋点]` 者由源码产出但**本样板未触发**，不得表述为实测。
>
> **`{方法名:行号}` 是日志原文**：安卓侧 Log 封装自动追加（如 `{native_renderer_create_primary:1330}`、
> nvc 的 `[aspice_printer.c:313:...]`），grep 时连同花括号/方括号一起保留才能精确定位源码。
>
> **资源支持范围（易误判）**：android4 瘦终端**仅接入 sbc1 远程应用（NGS 协议）**，
> **不支持 SDX、不支持 sbc2 / pc 工作站**。打印能力本端**只注册监听器、无打印业务出口**。

### 日志文件清单与过滤口径

| 日志文件 | 内容 | 何时看 |
|---|---|---|
| `logcat-TCAgent.txt` | 终端 Agent（选路 / TCCM 长连接 / VDC 指令） | **选路、心跳、升级、注销上报**。样板仅 21 行，埋点很少 |
| `logcat-EasyConnect.txt` | VDI 客户端（登录、资源页、会话、渲染、输入、USB、极域） | **90% 的排障都在这份**（样板 2769 行） |
| `logcat.txt` | 系统 logcat（ActivityManager / 进程启停 / 崩溃） | 查 `Start proc`、`START u0`、进程被杀 |
| `debuggerd-ec-1.txt` / `debuggerd-ec-2.txt` | EasyConnect 进程的 **ANR/卡死现场**（`dump task 1285`） | 闪退、卡死、无响应 |
| `thinec/new/*.clog`、`history_logs/*.tar.gz` | 历史归档（tar 内含同结构 `last_log/`） | 需要更早时间窗时解包 |
| `prop.txt` / `sysinfo.txt` / `dumpsys/` / `kernel/` | 属性、系统信息、Activity/内存/SurfaceFlinger、dmesg/last_kmsg | 版本、内存、内核级 OOM 佐证 |

- 日志级别写法是 **`VERBO` 不是 `VERBOSE`**（`[VERBO]`），grep 级别时照写。
- **三大噪声 TAG，排障前先排除**：`ContextImpl`（`Calling a method in the system process without a qualified user`，属 Android 4.4 系统级 WARN，非故障）、`InputMethodManagerService`、`cache_mem`。
- **两类"ERROR 但其实正常"**：`TGS_RENDER: native_window_buffer_alloc`、`RdpViewActivity: initSgaxLayout: VM_GRAPHIC_CARD_NOT_FOUND`（详见 §4）。
- 样板里 `TcBaseNotifier` 只有构造/析构两条（`TcBaseNotifier` / `~TcBaseNotifier.`），**成对出现属正常**。
---

### 正常流程（15 条链路）


#### 正常 1 客户端启动（开机 → 登录界面）


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 客户端启动 | 拉 HOME（LaunchProxy） | `ActivityManager: START u0 {act=android.intent.action.MAIN cat=[android.intent.category.LAUNCHER] cmp=com.sangfor.tcagent/com.sangfor.launcher.LaunchProxy}` | logcat.txt | TCAgent `persistent` 无 `BOOT_COMPLETED`，靠 HOME 应用拉起，**开机没反应先查这行** |
| 客户端启动 | TCAgent 进程启动 | `ActivityManager: Start proc com.sangfor.tcagent for added application com.sangfor.tcagent: pid=<pid> uid=1000` | logcat-TCAgent.txt / logcat.txt | 选路的宿主进程，没这行则后续一定连锁失败 |
| 客户端启动 | 进 Loading 页 | `ActivityManager: START u0 {flg=0x800000 cmp=com.sangfor.tcagent/.guide.LoadingActivity} from pid <pid>` | logcat-TCAgent.txt | 开机动画/等待页 |
| 客户端启动 | TCAgentService 起来 | `TcBaseService: TcBaseService` | logcat-TCAgent.txt | 进程内 Service 入口（TCAgent 进程 pid=1263） |
| 客户端启动 | 硬件支持服务初始化 | `HwSupportService: HwSupportService::init.` | logcat-TCAgent.txt | 硬件标识可用的前提（终端认证 §3.13 依赖它） |
| 客户端启动 | 拉起 EasyConnect | `ActivityManager: START u0 {act=android.intent.action.MAIN cat=[android.intent.category.LAUNCHER] flg=0x14000000 cmp=com.sangfor.vpn.client.thinec/.ConnectActivity} from pid <pid>` | logcat-TCAgent.txt | **选路/握手成功的唯一间接证据**（TCAgent 自身不打握手日志） |
| 客户端启动 | EasyConnect 进程启动 | `ActivityManager: Start proc com.sangfor.vpn.client.thinec for added application com.sangfor.vpn.client.thinec: pid=<pid> uid=1000 gids={...}` | logcat-EasyConnect.txt | Dalvik 进程；**所有会话能力都在这个进程里**，它一崩全部会话断 |
| 客户端启动 | 客户端 Service 起来 | `TcBaseService: TcBaseService` / `HwSupportService: HwSupportService` | logcat-EasyConnect.txt | EasyConnect 进程 pid=1285，与 TCAgent 同名 TAG 靠 pid/文件区分 |
| 客户端启动 | 进 ConnectActivity | `ActivityManager: START u0 {cmp=com.sangfor.vpn.client.thinec/.ConnectActivity ...}` | logcat.txt | 版本检查入口（`checkUpdate` → 认证 或 离线教育） |

#### 正常 2 选路与 VDC 长连接（TCAgent 侧）


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 选路/长连接 | 连接 VDC 开始 | `TCAgentSocket: begin to connect to vdi server, address:<ip>` | logcat-TCAgent.txt `[代码埋点]` | 样板该份只有 21 行、**未打出**此埋点；现场若出现可按此 grep |
| 选路 | 纯 IP 跳过选路 | （无日志） | — | 纯 IP 地址不进 `LineHandler`，**样板 VDC 是纯 IP，所以看不到选路过程**，不是没生效 |
| 选路 | 域名/多 IP 选路 | `TCAgentSocket: begin mutilLine getLine.` / `end line select, mLinedVdiAddress:<ip>` | logcat-TCAgent.txt `[代码埋点]` | 仅在配置为域名/多线路时出现 |
| 长连接 | 握手成功回填地址 | `TCAgentSocket: handleShake with vdc server success, save address:<ip>` | logcat-TCAgent.txt `[代码埋点]` | 伪 TLS（TCProtocol），native 不打字节流，**只能靠它间接确认握手** |
| 长连接 | AIDL 属性下发（主证据） | `TCAgentService: aidl setPropValue, key:service.ec.visit.rcname, value:VIRTUALDESK` | logcat-TCAgent.txt | **AIDL 通道活着的直接证据**；进会话时成套出现（见 §1.10） |
| 长连接 | 心跳/时间同步 | `TCAgentService: aidl startTimeQuery session(<n>)` | logcat-TCAgent.txt `[代码埋点]` | tcmgr / timequery **复用同一条 443**，掉线先看这里是否断续 |
| 长连接 | 网络探测日志落盘 | `[NET-RECORD]: [NET-RECORD]new create file /mnt/sdcard/.sangfor/netdetect_log/<date>.` | logcat-TCAgent.txt | 紧跟一条 `open file ... failed` 是**正常当天轮转**，不是磁盘故障 |
| VDC 指令 | 收到文件类指令 | `TCAgentSystem: recv FileRequest msg:version:256 cmd:8 msgid:2 size:10 status:0 ...` | logcat-TCAgent.txt | 升级/配置下发/日志上传走它，**升级排查先找这行** |

#### 正常 3 用户认证（ConnectActivity → AuthActivity → 资源页）


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 认证 | 进认证界面 | `ActivityManager: START u0 {cmp=com.sangfor.vpn.client.thinec/.AuthActivity (has extras)}` | logcat.txt | 版本一致后进入；版本不一致则先走升级（§1.13） |
| 认证 | 绑定 TCAgent 服务 | `TCAgentProxy: bindTCAgentService.` | logcat-EasyConnect.txt | AIDL 绑定发起，**认证请求要带终端信息必须先绑上** |
| 认证 | 绑定成功 | `TCAgentProxy: EC has binded TCAgent.` | logcat-EasyConnect.txt | **认证阶段的前置信号**；没有这行=IPC 没通，后面认证请求不带终端信息 |
| 认证 | 终端认证方式生效 | （无专用日志）系统属性 `service.tc.auth_guest_flag` 非 0 即强制 `AUTH_GUEST` | logcat-EasyConnect.txt | 判据用 `getprop service.tc.auth_guest_flag`，**不要指望日志里写"终端认证"** |
| 认证 | 认证成功进资源页 | `ActivityManager: START u0 {cmp=com.sangfor.vpn.client.thinec/.resource.RcNavActivity (has extras)}` | logcat.txt | 登录成功的落地信号 |

#### 正常 4 资源列表与配置请求（RcNavActivity / RcGrpFragment / RcListFragment）


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 资源页 | 进入资源页 | `RcNavActivity: (onCreate 内 Common.setSystemUiVisibility 广播)` → 该行被 `ContextImpl` WARN 包裹 | logcat-EasyConnect.txt | 本端资源页**无专属业务日志**，主要靠 `ActivityManager: START ...RcNavActivity` 判断已进入 |
| 资源页 | 资源列表刷新 | `RcListFragment: (Common.sendBroadcast 紧跟的 mr/jO 方法)` | logcat-EasyConnect.txt | 同样被 `ContextImpl` WARN 包裹；**看 `RcListFragment` 方法名即可知资源页在动** |
| 资源页 | sbc2 被静默过滤 | （无日志） | — | `ResourceManager.filterRc` 直接丢弃 `protocol_version=2` 的资源，**"资源少一条"无任何日志**，见 §4.6 |
| 会话前探测 | 网络探测初始化 | `NetDetector: linkProto: 0 linkType: 0 linkMode: SRAP_LINK_MODE_DIRECT` | logcat-EasyConnect.txt | 直连/代理模式判据；代理会显示 `SRAP_LINK_MODE_PROXY` |
| 会话前探测 | 会话目标 IP | `NetDetector: mInitIp: <ip>` | logcat-EasyConnect.txt | **会话实际要连的 IP**，选路生效与否看这行比翻 TCAgent 可靠 |

#### 正常 5 会话分发与连接建立（RdpManager / RdpSession / TgsConn）


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 会话 | 会话类型确认 | `SvpnActivity: this is rdp activity` | logcat-EasyConnect.txt | 出现在**会话类型已确定之后**，即资源点击已被受理 |
| 会话 | 进入连接流程 | `a: 会话连接成功正在进入显示界面。`（`RdpManager`，String=`rdpsession_connect_success`） | logcat-EasyConnect.txt | RdpManager 确认拿到配置、准备进显示；TAG 被混淆成单字母 `a`，**按中文文案 grep** |
| 会话 | TGS 连接开始 | `TGS_CONN: tgs connect start {atgs_session_connect:843}` | logcat-EasyConnect.txt | 虚拟桌面走 SPICE/TGS 栈的起点 |
| 会话 | 拿到 vm_id | `TGS_CONN: session connect vmid:<id> vm_id:<id> {atgs_session_connect:868}` | logcat-EasyConnect.txt | **确认连的是哪台虚拟机**，多桌面环境用它对齐 |
| 会话 | 通道清单下发 | `TGS: channel id:0, type:1, desc:main`（依次 main/display/inputs/cursor/playback/record/usbredir） | logcat-EasyConnect.txt | 通道建齐的标志；缺哪个通道就少了对应能力 |
| 会话 | TCP 连到服务端 | `TGS: connected to server:<id> success. {spice_tcp_connect:98}` / `TGS: connect to desip = <ip> {spice_tcp_connect:138}` | logcat-EasyConnect.txt | `desip` 是**最终连到的虚拟机 IP**，可与 `NetDetector: mInitIp` 互证 |
| 会话 | 主通道连上 | `TGS: main-1:0 channel connect successs, proto:SRAP_LINK_PROTO_TCP mode:SRAP_LINK_MODE_DIRECT source port:<p> ...` | logcat-EasyConnect.txt | 注意源码拼写是 `successs`（三个 s），grep 别写错 |
| 会话 | **TGS 连接成功** | `TGS_SERVICE: tgs connect success. {spiceconn_connect:923}` | logcat-EasyConnect.txt | **虚拟桌面会话真正确立的关键行** |
| 会话 | Agent 连接状态 | `TGS: agent connected: yes {main_handle_init:...}` | logcat-EasyConnect.txt | 虚拟机内 agent 通了（USB/策略/水印等能力前提） |
| 会话 | 进入主循环 | `TGS_MAIN: update mouse mode <1|2> {atgs_update_mouse_mode:31}` → `TgsConn: Tgs start main loop.` → `TgsConn: Tgs Thread start.` | logcat-EasyConnect.txt | 主循环起来后画面与输入才真正流动 |
| 会话 | 会话状态回调 | `RdpSession: Session onStatusChange mConnStatus:<hex> status:<hex>` | logcat-EasyConnect.txt | 状态机总闸；`status` 低字节 `10000000`=已连、`20000000` 族=断开终态、`40000000`=重启中 |
| 会话 | 会话连接成功 | `RdpSession: Session connect success now.` | logcat-EasyConnect.txt | Java 侧会话成功回调 |
| 会话 | 会话界面显示 | `RdpViewActivity: 进入会话界面即显示虚拟桌面或者应用内容。` / `ActivityManager: Displayed ...RdpViewActivity: +<n>ms` | logcat-EasyConnect.txt、logcat.txt | 界面真正呈现的时间点 |

#### 正常 6 虚拟桌面渲染（TGS_RENDER / TGS_DISPLAY）


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 渲染 | 创建主 Surface | `TGS_RENDER: create primary, format <bpp> width <w> height <h> {native_renderer_create_primary:1330}` | logcat-EasyConnect.txt | **黑屏第一步：先看有没有这行**；没有=显示通道没建 |
| 渲染 | Surface 分配方式 | `TGS_RENDER: native_renderer_create_primary alloc_from_surface no {native_renderer_create_primary:1359}` | logcat-EasyConnect.txt | `alloc_from_surface no` 表示走堆内存渲染路径（非 surface 直写） |
| 渲染 | 分辨率变化 | `TGS: resolution w:<w> h:<h> bpp:32 {spice_display_set_surface_resolution:8104}` | logcat-EasyConnect.txt | 客户端向服务端下发分辨率 |
| 渲染 | 画布重建 | `TGS: destroy_canvas, surface id:0, width:<w>, height:<h>, stride:<s> {destroy_canvas:2624}` | logcat-EasyConnect.txt | 随分辨率调整重建；`stride` 非 4 倍数易触发斜屏（§4.5） |
| 渲染 | 上屏通知 | `TGS: [display]:NATIVE_SURFACE_CHANGED, surface:0x<h>, resolution:<w>x<h> {render_surface_notify:10392}` | logcat-EasyConnect.txt | 系统层 surface 已切换 |

#### 正常 7 输入（TGS_INPUT / TGS_MAIN）


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 输入 | 鼠标模式切换 | `TGS_MAIN: update mouse mode <1|2> {atgs_update_mouse_mode:31}` | logcat-EasyConnect.txt | 触摸/鼠标模式；**触摸屏问题先看这行有没有** |
| 输入 | 输入通道连通 | `TGS: inputs-3:0 channel connect successs, ...` | logcat-EasyConnect.txt | INPUTS 通道真正连上 |
| 输入 | 大小写/锁键状态 | `TGS_INPUT: update locks state: <n>. {atgs_locks_state_change:30}` | logcat-EasyConnect.txt | 键盘锁键同步 |
| 输入 | **输入通道未就绪** | `TGS_INPUT: key input channel is null. {atgs_send_key_input:103}`（WARN） | logcat-EasyConnect.txt | **偶发几条正常**（会话刚建/刚关的窗口期）；持续刷=INPUTS 通道一直没协商上，键盘全废 |

#### 正常 8 音频（放音 / 录音，TGS 通道层）


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 放音 | 播放开始 | `TGS: [Playback] playback start, use_snd_codec:1, mode:CELTN, channels:2, format:1, frequency:<f> ...` | logcat-EasyConnect.txt | 音频通道起来；**样板无中文"音频已连接"提示，按此 anchor grep** |
| 放音 | 收到播放启动 | `TGS: [Playback] receive playback start message, channels:2, format:1, frequency:<f> ...` | logcat-EasyConnect.txt | 服务端下发播放启动 |
| 放音 | 音量/静音 | `TGS: [Playback] receive set volume message, nchannels:2, volume:(<l>, <r>)` / `[Playback] receive set mute message, mute:<0|1>` | logcat-EasyConnect.txt | 排音量问题按这两条 |
| 放音 | 停止 | `TGS: [Playback] receive playback stop message` | logcat-EasyConnect.txt | 播放结束/切卡 |
| 录音 | 录音开始 | `TGS: [Record] Record start, use_snd_codec:1, mode:CELTN, channels:2, ...` | logcat-EasyConnect.txt | 麦克风采集通道 |
| 录音 | 音量/静音/停止 | `TGS: [Record] receive set volume message ...` / `[Record] receive set mute message ...` / `[Record] receive record stop message` | logcat-EasyConnect.txt | 同放音 |
| 音频 | 音频设备动作 | `USB: android_notify_audio_action :<n>` / `TGS: [Playback] do playback action, action:<n> ...` | logcat-EasyConnect.txt | 插拔音频设备时的重定向动作 |

#### 正常 9 DVC 动态通道（USB 托盘 / 打印 / MMR / 极域 / 3D）


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| DVC | 注册动态通道 | `TGS_CONN: plugin dvc register begin. {tgs_plugin_dvc_register:296}` | logcat-EasyConnect.txt | DVC 机制启动 |
| DVC | 注册监听器 | `TGS_DVC: "listener(name:SFMMR) register [Success]. (num:1)"`（SFMMR/SFMMFR/VDUSBTRAY/SFREDU/ZRSOFT/RVL_DYNC_PRINTER） | logcat-EasyConnect.txt | **六个 DVC 插件齐了才表明 DVC 机制活**；MMR/极域/USB/打印都挂这上面 |
| DVC | 初始化完成 | `TGS_CONN: tgs dvc channels init success! {atgs_dvc_channel_init:348}` | logcat-EasyConnect.txt | DVC 全部就绪 |
| 打印 | 打印监听器 | `rvlprinter: [aspice_printer.c:313:nvc_printer_listener_new]:begin new register printer listener.` | logcat-EasyConnect.txt | 本端**只注册监听器，无打印业务出口**（#26 不支持） |
| MMR | MMR 初始化 | `MMFR: mmfr init...{mmfr_init_callback:170}` | logcat-EasyConnect.txt | MMR 视频重定向在本地解码侧的初始化，挂 DVC |
| 极域 | 广播初始化 | `TGS_REDU: [REDU_INFO]redu_init_callback (<line>): redu init...` | logcat-EasyConnect.txt | 极域广播协议侧初始化 |
| 3D | SGAX 显卡能力 | `TGS_DVC: "ngs_set_sgax_graphic_caps: sgax_graphic = <n>"` (ERROR) | logcat-EasyConnect.txt | **`= 0` 是常态 ERROR**（未配 3D 卡），不代表没 3D 能力（§4.4） |

#### 正常 10 会话内主循环与 AIDL 属性（进/出会话标志）


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 会话态 | 进会话置属性 | `TCAgentService: aidl setPropValue, key:service.ec.visit.rcname, value:VIRTUALDESK` | logcat-TCAgent.txt | 每次进会话通过 AIDL 置；**AIDL+长连接基础好的直接证据** |
| 会话态 | 会话显示属性 | `TCAgentService: aidl setPropValue, key:service.ec.rdpview.show, value:1` | logcat-TCAgent.txt | 会话界面已显示 |
| 会话态 | 当前界面属性 | `TCAgentService: aidl setPropValue, key:sys.ec.which_activity, value:rdp` | logcat-TCAgent.txt | 当前在 rdp（会话）界面；回资源页会变回其他值 |
| 会话态 | 桌面参数变更 | `TgsConn: onSettingsChanged w:<w>, h:<h>, flag:<n>, sw:<w>, sh:<h> mIsSysLogon:<bool> sysType:4 mFirstConn:<bool>, mCanSendAgentMsg:<bool>` | logcat-EasyConnect.txt | `mIsSysLogon=true` 表示虚拟机系统已登录；`flag:1` 伴随分辨率变化 |
| 会话态 | 下发登录信息 | `TgsConn: sendVDILogonWinInfo: options.loginMode:0, loginUsername:<user>, ...` | logcat-EasyConnect.txt | 客户端把登录凭据（含域/绑定用户）送进虚拟机 |
| 会话态 | 下发客户端信息 | `TgsConn: sendVDeskClientInfo: IP:<ip>; version:<ver>` / `sendHardSNInfo: SN:<sn>` | logcat-EasyConnect.txt | 版本与硬件 SN 上送（虚拟机认证/审计用） |
| 会话态 | Xp 独享桌面登录 | `TgsConn: sendVDeskAuthInfo:options.loginMode:0, loginUsername:<user>` / `mFirstConn:true name:<user> domain:<dom> reset:<bool>` | logcat-EasyConnect.txt | XP 独享桌面走此路径补发登录 |

#### 正常 11 USB 映射 / 高拍仪（TGS_USBTRAY / TgsUSBDeviceManager / TGS）


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| USB | 注册上下文 | `TgsUSBDeviceManager: registerContext {registerContext:-1}` | logcat-EasyConnect.txt | 会话 Activity onResume 时注册；**可重复出现，不要求有 unRegister 配对** |
| USB | 刷新设备表 | `TgsUSBDeviceManager: reflash usb device map {bg:-1}` | logcat-EasyConnect.txt | **USB 插了没反应，第一步看这行** |
| USB | 扫描本地设备 | `TgsLocalUSBDeviceServer: get all usb devices, usbListBuff` / `getAllUSBDevices{"bus":"03","address":"05","redir":"0","usbid":"1c4f:0034","name":"Usb Mouse"}` | logcat-EasyConnect.txt | 本地设备清单，`redir:0/1` 表示是否已重定向 |
| USB | 解析设备条目 | `TgsLocalUSBDeviceServer: parseUSBDeviceItem new record:devName:<name>, busid:3, deviceId:<id>, ... isLocalHid:<bool>, usbip:<vid:pid>` | logcat-EasyConnect.txt | 设备被识别入库（含白名单/类别过滤标记） |
| USB | 底层设备枚举 | `USB: usb device list:{"bus":"03","address":"04","usbid":"300e:1006","name":"P2500D"}` | logcat-EasyConnect.txt | 原生层（`native_get_all_usb_devices1`）枚举结果 |
| USB | 打开/关闭重定向 | `TGS: spice_usbredir_channel_open_device host:0x<h> w_list:<n> ...` / `spice_usbredir_channel_close_device host:0x<h>.` | logcat-EasyConnect.txt | **open=开始映射，close/reset 成组=设备被拔/被占的正常回收** |
| USB | USB 托盘初始化 | `TGS_USBTRAY: usbtray success init.{usbtray_device_init_callback:114}` | logcat-EasyConnect.txt | 托盘通道就绪 |
| 高拍仪 | UVC 设备探测 | `TGS: CAMERA open /dev/video0 failed No such file or directory {is_uvc_camera_device:113}` (ERROR) | logcat-EasyConnect.txt | **无摄像节点时必然刷 ERROR，与高拍仪无关**（高拍仪走 USB 重定向，§4.3） |
| 高拍仪 | 命中 UVC 设备 | `TGS: CAMERA is_uvc_camera_device, src device busid:<b>, devid:<d>.` | logcat-EasyConnect.txt | 探测到真实 UVC 设备时出现 |
| USB 网卡 | 网卡共享策略 | `TGS: policy not enable nmsd {is_policy_enable_nmsd:745}`(INFO) + `{is_enable_nmsd:801}`(ERROR) | logcat-EasyConnect.txt | **成对出现，级别 ERROR 但含义只是"策略未启用"**；用户要 USB 网卡共享时这里就是根因 |

#### 正常 12 极域广播与课表切换（ReduOnlineSession / TGS_REDU / TGS_ZRSOFT / TCAgentProxy）


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 极域 | 在线会话创建 | `ReduOnlineSession: ReduOnlineSession =====================>onCreate` | logcat-EasyConnect.txt | 在线广播会话对象创建 |
| 极域 | 课表参数（在线） | `ReduOnlineSession: initCourceInfo :0 0 0 0 null` | logcat-EasyConnect.txt | **在线会话课表参数全 0/null 属正常**（课表参数只在离线教育/插件 bundle 里） |
| 极域 | 广播视图绑定 | `ReduOnlineSession: redu online session get redu view layout.id: <id>` | logcat-EasyConnect.txt | 拿到广播渲染视图 |
| 极域 | 插件初始化 | `PLUGIN: redu_on_init set redu obj: 0x<h>. {redu_on_init:109}` | logcat-EasyConnect.txt | 极域插件对象挂上 |
| 极域 | 设备侧初始化 | `TGS_ZRSOFT: aec_zrsoft_init start.{aec_zrsoft_init:823}` → `zrsoft listener init success.` → `TGS_DVC: "listener(name:ZRSOFT) register [Success]. (num:5)"` | logcat-EasyConnect.txt | **`aec_zrsoft_init start end.` 是 ERROR 级但表示成功**（源码 `zrsoft_log(EC_LOG_LEVEL_ERROR,...)`，§4.7） |
| 极域 | 广播停止/退出 | `TGS_REDU: [REDU_INFO]handle_redu_rtp_stop (<l>): handle_redu_rtp_stop begin....` → `redu_exit_callback (<l>): redu exit....` | logcat-EasyConnect.txt | **`TGS_REDU` 先 exit，`TGS_ZRSOFT` 再 stop**，顺序反了疑泄漏 |
| 极域 | 设备会话关闭 | `TGS_ZRSOFT: redu device session has been closed.{zrsoft_stop:648}` → `zrsoft_exit_callback {zrsoft_exit_callback:798}` | logcat-EasyConnect.txt | 设备侧收尾 |
| 课表 | 收到切课广播 | `TCAgentProxy: recv redu Broadcast cmd:<cmd> id:<rcId> cur_id:<curId>` | logcat-EasyConnect.txt | **"课表切了但没反应"第一步看这行** |
| 课表 | 同一虚拟机不切 | （`id == cur_id` 时直接 return） | logcat-EasyConnect.txt | 两节课指向同一虚拟机的预期行为，非故障 |
| 课表 | 上下文缺失失败 | `redu: redu switch failed, mContext is null` (WARN) | logcat-EasyConnect.txt | 当前 Activity 未向 `TCAgentProxy.registerContext` 注册 → 重启客户端 |
| 课表 | 会话级通知器 | `TcBaseNotifier: TcBaseNotifier` / `TcBaseNotifier: ~TcBaseNotifier.` | logcat-EasyConnect.txt | 成对出现属正常（会话级对象，构造/析构） |

#### 正常 13 客户端升级 / 电源 / 主题


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 升级 | 收到升级/文件指令 | `TCAgentSystem: recv FileRequest msg:version:256 cmd:8 ...` | logcat-TCAgent.txt | 指令到达终端的证据（`cmd:8` 文件类） |
| 升级 | 启动升级服务 | `TCAgentService: apk file, start update apk service.` | logcat-TCAgent.txt `[代码埋点]` | 进入 `SangforUpdater` 下载/静默安装（system UID） |
| 升级 | 版本检查 | `ActivityManager: START u0 {cmp=com.sangfor.vpn.client.thinec/.ConnectActivity ...}`（checkUpdate） | logcat.txt | 与 VDC 版本不一致时先走下载安装再重启客户端 |
| 电源 | 关机/重启/还原 | `RdpView: powerShutdownViaVDC()/powerReset()`（native `RDP_MSG_POWER_*`） | logcat-EasyConnect.txt `[代码埋点]` | 分"只关会话"与"关机"两个入口，**样板未触发**；注意「关机指令只关会话」的坑 |
| 主题 | 主题下发 | （无专用日志） | — | 本端主题需**重启客户端**才生效，无免重启机制 |
| 电源 | 虚拟机重启重连 | `TgsConn: <中文：Edu reboot guest.>`（`RdpSession: Edu reboot guest.`） | logcat-EasyConnect.txt `[代码埋点]` | 教学场景 edu guest 重启，不判为断线重连 |

#### 正常 14 注销 / 断开 / 退出


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 注销 | 用户主动注销 | `SvpnActivity: 用户主动注销退出资源管理界面。` | logcat-EasyConnect.txt | `logout_by_user_action`；用户点注销 |
| 注销 | 超时/被服务端注销 | `SvpnActivity: 用户被服务端注销或者网络断开太久或者长时间无操作导致超时注销。` | logcat-EasyConnect.txt | `logout_by_timequery`；心跳/超时类 |
| 退出会话 | 开始断连 | `TgsConn: Tgs begin to disconnect, current status is <hex> {disconnect:-1}` | logcat-EasyConnect.txt | Java 侧主动断连入口 |
| 退出会话 | 进入断连 | `TGS_CONN: begin to disconnect now. {atgs_session_disconnect:936}` | logcat-EasyConnect.txt | 原生侧断连开始 |
| 退出会话 | 通道逐个关闭 | `TGS: channel <name>-<n>:0 Closing the connection,ret=0` | logcat-EasyConnect.txt | 各通道逐个收尾 |
| 退出会话 | 线程结束 | `TgsConn: Tgs Thread end. {run:-1}` | logcat-EasyConnect.txt | TGS 主线程退出 |
| 退出会话 | **主循环正常退出** | `TGS_SERVICE: exit main loop, conn errno is 0 {spiceconn_loop:947}` | logcat-EasyConnect.txt | **`conn errno is 0` 是最好用的"正常关闭"判据**；非 0 直接指向失败原因 |
| 退出会话 | 返回资源页 | `RdpViewActivity: 退出会话界面返回到资源管理界面。` | logcat-EasyConnect.txt | `finish_rdpview_activity`（`isChangingConfigurations()` 时不打，避噪） |

#### 正常 15 重连（网络抖动 / 服务端重启）


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 重连 | 状态进入断开/重启 | `RdpSession: Session onStatusChange mConnStatus:10000000 status:40000000 {S:-1}` | logcat-EasyConnect.txt | `status:40000000`=RESTARTING 族，进入重连分支 |
| 重连 | 重连选项判定 | `RdpSession: reconnect deal options, current proto:SRAP_LINK_PROTO_TCP mode:SRAP_LINK_MODE_DIRECT timeout:<ms> connectTime:<ms>` | logcat-EasyConnect.txt | 直连超时 vs 代理（代理 timeout 置 0） |
| 重连 | 开始重连 | `TgsConn: 虚拟桌面开始重连，超时时间：<ms> ms mFirstReconn:<bool> agent:<bool>` | logcat-EasyConnect.txt | `agent:false` 表示走直连而非 agent 通道 |
| 重连 | 重连取配置 | `TgsConn: 进入重连并开始获取虚拟桌面详细配置。` | logcat-EasyConnect.txt | 重连前重新 queryConf |
| 重连 | 连 VDC 取配置 | `a: 开始连接VDC设备。`（`TsComm`，`begin_connect_vdc_for_query`） | logcat-EasyConnect.txt | TAG 混淆成 `a`，按中文文案 grep |
| 重连 | 与 VDC 握手 | `g: 开始和VDC服务端握手。` → `g: 成功的和VDC服务端握手。` | logcat-EasyConnect.txt | 重连要重新与 VDC 建链 |
| 重连 | 收配置 | `f: 开始向VDC服务端发送获取配置请求信息。` → `f: 成功的从VDC服务端接收到详细的配置信息。` | logcat-EasyConnect.txt | 配置往返完整 |
| 重连 | 重新接入 | `TgsConn: 获取配置成功，开始重新接入虚拟桌面。 {onReQueryConfFinish:-1}` | logcat-EasyConnect.txt | 收配置后重连会话 |
| 重连 | 重连上限 | （`TGS_RECONNECT_COUNT_MAX = 3`，仅用于虚拟机重启场景） | logcat-EasyConnect.txt | **重启中连 3 次重连是设计行为，不是故障**（§4.8） |

---

### 异常日志（8 类）


#### 异常 1 闪退 / 卡死 / 无响应


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 崩溃 | 进程被杀出 dump | `----- pid <1285> at <date> -----` / `Cmd line: com.sangfor.vpn.client.thinec` | debuggerd-ec-1.txt | **闪退一定先看 debuggerd**；样板 `-1` 与 `-2` 内容相同 |
| 崩溃 | ANR/卡死栈 | `"n.client.thinec" sysTid=<tid>` 后跟 `epoll_wait` / `Looper::pollInner` 等 | debuggerd-ec-1.txt | 主线程停在 Looper 多为主线程空转/等消息；停在 `libatgs.so` 多与渲染/原生会话相关 |
| 崩溃 | 进程重启证据 | `ActivityManager: Start proc com.sangfor.vpn.client.thinec ... pid=<新pid>`（旧 pid 消失） | logcat.txt | 连续两次 `Start proc` 且 pid 变化=进程崩过被拉起 |
| 崩溃 | 系统级 OOM 回收 | `lowmemorykiller` / `dmesg` 中 `out of memory` | kernel/dmesg.txt、kernel/last_kmsg.txt | Dalvik 内存紧张更易 OOM，**闪退优先怀疑内存**（样板此项为空） |

#### 异常 2 会话连接失败 / 断开（**最常用**）


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 会话异常 | **对端断开 socket** | `TGS: socket <fd> read failed, disconnected by remote server. [ERROR_CODE:0x80009105] {spice_tcp_read:180}` | logcat-EasyConnect.txt | **`0x80009105`=TGS_PEER_DISCONNECT**，服务端/网络主动断；样板 5 条 |
| 会话异常 | TCP 读失败 | `TGS: socket <fd> read failed, tcp errno: <n>. [ERROR_CODE:0x...] {spice_tcp_read:189}` | logcat-EasyConnect.txt | `errno` 指向具体网络错误（连接重置/超时等） |
| 会话异常 | 通道收包头失败 | `TGS: channel recv msg header failed, ret:-1. {spice_channel_recv_msg_nonblock:3221}` | logcat-EasyConnect.txt | 通道链路断裂的伴随行 |
| 会话异常 | 通道关闭 | `TGS: channel <name>-<n>:0 Closing the connection,ret=0` + `sock read failed.` | logcat-EasyConnect.txt | 断开时各通道成组出现 |
| 会话异常 | 主循环异常退出 | `TGS_SERVICE: exit main loop, conn errno is <非0> {spiceconn_loop:947}` | logcat-EasyConnect.txt | **非 0 即异常终止**，errno 直接指向原因（样板是 0=正常） |
| 会话异常 | 网线/WiFi 断开弹窗 | `RdpViewActivity: 连接中断，请检查网线是否被拔出或 WiFi 是否断开！`（`rdp_disconnected_network_offline`） | logcat-EasyConnect.txt | 第 4 步判网络；**没有此弹窗就不是网络层问题** |
| 会话异常 | 被服务端断开 | `RdpViewActivity: 会话被远程服务器断开而关闭，可能是管理员通过后台主动断开或者维护。`（`close_session_by_remote_disconn`） | logcat-EasyConnect.txt | `RDP_STATUS_DISC_BY_SERVER` |
| 会话异常 | HCI 维护模式 | `RdpViewActivity: HCI 处于维护模式，请稍后重试` | logcat-EasyConnect.txt | `VMP_MAINTANCE_MODE`，不重连 |
| 会话异常 | 系统负载过高 | `RdpViewActivity: 系统当前负载较大，请稍后再试！` | logcat-EasyConnect.txt | `VDI_HIGH_LOAD`，不重连 |
| 会话异常 | 会话被远程断开 | `RdpSession: Session onStatusChange mConnStatus:<hex> status:20000000`（CLOSED_END 族） | logcat-EasyConnect.txt | 终态后用户需手动重进 |
| 会话异常 | 网络离线 | `RdpSession: Session onStatusChange ... status:<NETWORK_OFFLINE>` | logcat-EasyConnect.txt | 依赖网络恢复事件才重连，部分定制镜像不回调（§4.8） |

#### 异常 3 显示异常


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 黑屏 | 无 create primary | （无 `TGS_RENDER: create primary` 行） | logcat-EasyConnect.txt | 显示通道没建 → 回 §1.5 查通道装配 |
| 黑屏 | 有 create primary 但画面不动 | `TGS_RENDER: create primary ...` 正常但无后续 `NATIVE_SURFACE_CHANGED` | logcat-EasyConnect.txt | surface 建了但没收到画面数据 |
| 资源占用 | 渲染 buffer 分配 | `TGS_RENDER: native_window_buffer_alloc` / `... alloc_from_surface` (ERROR) | logcat-EasyConnect.txt | **不是故障**：每帧都打 ERROR，行数应与 `create primary` 持平（§4.1） |
| 斜屏/错位 | stride 非对齐 | `TGS: destroy_canvas, ... stride:<s>` 中 `<s> % 32 != 0` | logcat-EasyConnect.txt | 宽非 4 倍数触发 RK 32 字节对齐断言（§4.5） |
| 3D 误报 | 显卡未找到 | `RdpViewActivity: initSgaxLayout: VM_GRAPHIC_CARD_NOT_FOUND` (ERROR) + `RdpSession: RdpSession: SGAX Graphic = 0` | logcat-EasyConnect.txt | **无 3D 卡的机器都打，属正常**（§4.4） |

#### 异常 4 输入异常


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 键盘失效 | 输入通道未就绪 | `TGS_INPUT: key input channel is null.`（连续刷屏） | logcat-EasyConnect.txt | 持续出现=INPUTS 通道一直没建，键盘不可用（§1.7） |
| 触摸偏移 | 鼠标模式 | 停在绝对坐标模式但屏参不对 | logcat-EasyConnect.txt | 查 `TGS_MAIN: update mouse mode` + 屏参 EDID（`other/vga1_edid.bin`） |

#### 异常 5 USB / 外设异常


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| USB 不生效 | 缺 registerContext | 无 `TgsUSBDeviceManager: registerContext` | logcat-EasyConnect.txt | 会话未 resume 或息屏时跳过注册 → 亮屏重进会话 |
| USB 不生效 | 上下文为空 | `USBDeviceManager: register usb broadcast, but context is null or disable usb map.` | logcat-EasyConnect.txt | `registerContext` 之前的空上下文提示 |
| USB 不生效 | 未启用映射 | `USBDeviceManager: Disable, or the session is not remote app, or USB vchannel not ready, or unable bind usb device.` | logcat-EasyConnect.txt | 映射能力未就绪 |
| 设备被占/拔出 | 回收链 | `spice_usbredir_channel_disconnect_device` → `close_device` → `usbredir_channel_reset` 成组 | logcat-EasyConnect.txt | 正常回收；设备列表有但映射失败时看这组是否被别的会话占用 |

#### 异常 6 极域 / 课表异常


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 课表不切 | 广播 id 相同 | `TCAgentProxy: recv redu Broadcast cmd:<cmd> id:<x> cur_id:<x>` | logcat-EasyConnect.txt | id==cur_id 直接 return，属预期 |
| 课表不切 | 广播没到 | 无 `recv redu Broadcast` | logcat-EasyConnect.txt | VDC 侧未下发（查 `tcmgrutil -c chgrc -r <rcid>` / 教师权限/聚类 RealServer） |
| 课表不切 | 上下文空 | `redu: redu switch failed, mContext is null` | logcat-EasyConnect.txt | 注册问题，重启客户端 |
| 离线教育不进登录页 | redu 使能 | 系统属性 `service.redu.enable=1` | prop.txt（`getprop`） | **预期行为**，不登录 VDC 直接进广播页 |
| 广播无声/花屏 | RTP 停止 | `TGS_REDU: handle_redu_rtp_stop ...` | logcat-EasyConnect.txt | 判断 RTP 是否在收 |
| 广播对象异常 | 接收器注册 | `ReduSession: DebugReceiver.registerReceiver` (ERROR) | logcat-EasyConnect.txt | 调试点接收器注册失败，多为调试组件缺失，一般不影响业务 |

#### 异常 7 认证 / 登录异常


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 认证前置失败 | IPC 没通 | 无 `TCAgentProxy: EC has binded TCAgent.` | logcat-EasyConnect.txt | 回 §1.2 查 TCAgent 是否活着 |
| 认证方式错 | 终端认证未生效 | `getprop service.tc.auth_guest_flag` 为空/0 | prop.txt | VDC 未下发终端认证属性 |
| 认证失败 | 终端时间偏差 | （无专用日志，看认证返回码） | logcat-EasyConnect.txt | 时间偏差超阈值导致 VRF/证书类拒绝，先 `date` 校准 |

#### 异常 8 升级异常


| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 升级不装 | 指令到、安装被拦 | `TCAgentSystem: recv FileRequest ...` 有，但无后续安装 | logcat-TCAgent.txt + logcat.txt | `SfApkInstaller` 以 system UID 安装被 MDM/安全策略拦 → 放开 `action.sf.com.java.updateapk` 或走 U 盘 |

---

### 按现象速查表

| 现象 | 先看 | 关键判据 |
|---|---|---|
| 开机停在 Loading 不进登录 | `logcat-TCAgent.txt` | 有无 `Start proc com.sangfor.tcagent`；后有无 `START u0 ...ConnectActivity` |
| 登录页不出现 / 认证卡住 | `logcat-EasyConnect.txt` | 有无 `EC has binded TCAgent`、有无 `START ...RcNavActivity` |
| 资源少一条 | VDC 原始 `/por/rclist.csp` 对比 | 缺的那条 `protocol_version=2` → 本端静默过滤（无日志） |
| 点资源无反应 | `logcat-EasyConnect.txt` | 有无 `NetDetector: mInitIp`；有无 `TGS_CONN: tgs connect start` |
| 虚拟桌面黑屏 | `logcat-EasyConnect.txt` | `grep TGS_RENDER` 有无 `create primary` |
| 键盘打不了字 | `logcat-EasyConnect.txt` | `grep TGS_INPUT` 是"偶发"还是"持续 key input channel is null" |
| 触摸不灵/偏移 | `logcat-EasyConnect.txt` | `TGS_MAIN: update mouse mode` + 屏参 EDID |
| 会话反复掉线 | `logcat-EasyConnect.txt` | 掉线间隔（30/60/120s 整数=保活与老化不匹配）；`Session onStatusChange` 的 status |
| 会话断了要重登 | `logcat-EasyConnect.txt` | 有无 `NETWORK_OFFLINE` 弹窗（有=网络层） |
| USB 插上没反应 | `logcat-EasyConnect.txt` | `registerContext` → `reflash usb device map` → `get all usb devices` 三行是否依次出现 |
| 高拍仪不可用 | `logcat-EasyConnect.txt` | 不要被 `CAMERA open /dev/videoX failed` 误导；查 `spice_usbredir_channel_open_device` |
| 课表不切换 | `logcat-EasyConnect.txt` | `recv redu Broadcast ... id:<x> cur_id:<x>` 两值是否相同 |
| 极域广播无声 | `logcat-EasyConnect.txt` | `grep TGS_REDU` 看 `handle_redu_rtp_stop` |
| 闪退 / 卡死 | `debuggerd-ec-1.txt` | 主线程栈停在哪个 so（`libatgs.so` 疑渲染/原生会话） |
| 升级包下载完不装 | `logcat-TCAgent.txt` | `recv FileRequest` 有、安装无 → 安装广播被拦 |
| 关机变只断开会话 | `logcat-EasyConnect.txt` | 区分 `closeSessionAndPoweroff` 的"只关会话"与"关机"分支 |
| 日志里一堆 ERROR 要不要管 | `logcat-EasyConnect.txt` | 逐一对照 §4"误判清单"，四类常态 ERROR 都不算故障 |
---

### 误判清单（ERROR/异常但正常，最易踩的 8 个坑）

> 这 8 条是 android4 排障里最容易踩的坑，全部有源码或样板统计支撑。
#### 4.1 `TGS_RENDER: native_window_buffer_alloc`（ERROR 级，正常）
`aspice_render.c` 的 `native_window_buffer_alloc` 两条分支都用 `NRLOGE`（映射 LOGE），**每成功走一次都打一条 ERROR**。样板 7 条 `create primary` 对应 7 条 `native_window_buffer_alloc`，一条不多一条不少。真正失败看它后面有没有 `ANativeWindow_lock() failed` 或 `oom for native_window_buffer bits`。
#### 4.2 `TGS: policy not enable nmsd`（同句 INFO+ERROR 各一条，正常）
`{is_policy_enable_nmsd:745}` 是 INFO，`{is_enable_nmsd:801}` 把同一条信息升级成 ERROR 再打一遍。**含义只是"USB 网卡共享策略未启用"**；用户要的正是 USB 网卡共享时，它就是根因，否则忽略。
#### 4.3 `TGS: CAMERA open /dev/video0 failed`（ERROR 级，与高拍仪无关）
`is_uvc_camera_device` 打开 `/dev/videoN` 探测 UVC，**无摄像节点必然刷 ERROR**（样板 `/dev/video0..3` 每台各 2 条、共 8 条，对应两次会话各扫一遍）。高拍仪走 **USB 重定向**（`spice_usbredir_channel_*`），不走 `/dev/videoN`。
#### 4.4 `VM_GRAPHIC_CARD_NOT_FOUND` / `sgax_graphic = 0`（ERROR 级，常态）
`initSgaxLayout` 只有 `case 0` 用 `Log.e`，所以**每一台没配 3D 显卡的 android4 都打这条 ERROR**。仅表示当前虚拟机没插显卡，**不代表本端没有 SGAX 能力**（#24 SGAX 本端支持，#25 SGAX2 才不支持）。判据看值不看有无。
#### 4.5 `stride` 非 32 对齐导致斜屏（真实问题，易被忽略）
`destroy_canvas` 打出的 `stride` 若不是 `NB_ALIGN=32` 的倍数会触发 `SPICE_ASSERT`（RK3188 32 字节对齐）。**分辨率宽必须是 4 的倍数**，否则必然斜屏。
#### 4.6 sbc2 资源"看不到"（无任何日志的预期过滤）
`ResourceManager.filterRc` 对 `protocol_version=2` 的 `REMOTEAPP` **静默 `return true` 丢弃**，不打日志。资源少一条且原 XML 里是协议 2.0 → 就是本端不支持（#36–44），**不是前端/网络问题**。
#### 4.7 `TGS_ZRSOFT: aec_zrsoft_init start end.`（ERROR 级，表示成功）
源码 `zrsoft_log(EC_LOG_LEVEL_ERROR, "aec_zrsoft_init start end.")`，成功路径也用了 ERROR 级。同理 `ZRSOFT: "zrsoft listener init success."` 与 `TGS_CONN: tgs_dvc_register_listener` 都是 ERROR 级正常信息。
#### 4.8 `TGS_RECONNECT_COUNT_MAX = 3` 连 3 次重连（设计行为）
该常量**只用于虚拟机重启场景**，不适用于网络掉线重连。虚拟桌面重启过程中看到连续 3 次重连是设计行为，不是故障；网络掉线用 `processDisconnected` 的超时判定。
---

### 样板实测速记（便于比对）

| 指标 | 样板值 | 含义 |
|---|---|---|
| `logcat-EasyConnect.txt` 行数 | 2769 | 覆盖 03-29 ~ 04-22 |
| `logcat-TCAgent.txt` 行数 | 21 | 埋点极少，**短 ≠ 没问题** |
| EasyConnect 进程 pid | 1285 | TCAgent 进程 pid=1263 |
| 设备/平台 | `aDesk-Std` / `rk30xx` / Android 4.2.2 (SDK 17) | RK30 平台，32 字节 stride |
| 会话目标 | `desip = 138.65.5.22`，VDC `138.65.5.31:443` | `NetDetector: mInitIp` 应与 desip 一致 |
| 关闭判据 | `exit main loop, conn errno is 0` | 0=正常关闭 |
| 对端断开错误码 | `0x80009105` (TGS_PEER_DISCONNECT) | 服务端/网络主动断 |
| DVC 插件数 | 6（SFMMR/SFMMFR/VDUSBTRAY/SFREDU/ZRSOFT/RVL_DYNC_PRINTER） | 六个齐=DVC 机制活 |
| 噪声三 TAG | `ContextImpl`、`InputMethodManagerService`、`cache_mem` | 排障前先排除 |
---

### 待确认项（代码未闭合，勿臆断）

1. `TcBaseNotifier` 在开源树零命中，日志 41 处成对出现，**具体承载哪条指令待反编译确认**。
2. `GuestAuth` 用 `dev_sn` 作硬件标识，`dev_sn` 具体取自 `ro.serialno`/MAC/定制分区**未逐行核实**。
3. `logcat-TCAgent.txt` 样板的选路/握手埋点（`begin to connect to vdi server` 等）本板未打出，若其余固件有输出，以现场为准。
4. `password/cert`（#3）认证未见独立 X509 分支，判断由 VDC 下发方式决定。
5. 部分 TAG 因混淆显示为单字母（`a`/`f`/`g`/`e`/`j` 等），本次按「中文文案 + `{方法名:行号}`」反查到 `TsComm`/`RdpManager`，其余单字母 TAG 未逐一归位。


## 核心功能详解

### 1. 远程桌面显示

- **模块**: libatgs (channel-display) + 渲染模块
- **功能**: 接收远程桌面图像流，解码并渲染到本地窗口
- **支持编码**:
  - MJPEG (libjpeg-turbo): JPEG 图像解码
  - GLZ (SPICE 压缩): LZ/QUIC 压缩解码
  - H.264 (mix264): 硬件加速解码
  - ZLIB: 无损压缩
- **特性**: 分辨率自适应、多显示器支持、全屏模式、RGA 渲染加速

### 2. 输入事件处理

- **模块**: libatgs (channel-inputs)
- **功能**: 捕获本地输入事件，传输到远程
- **支持**: 键盘（扫描码转换）、鼠标（坐标映射）、触摸屏（多点触控）

### 3. 音频处理

- **模块**: libatgs (channel-playback/record)
- **功能**: 音频播放和录制
- **后端**: OpenSLES（Android 标准）、ALSA（高级配置）
- **编码**: CELT 0.5.1（低延迟音频编码）

### 4. USB 重定向

- **模块**: libatgs (channel-usbredir) + libusbredirhost
- **功能**: USB 设备重定向到虚拟机
- **协议**: USBIP（USB over IP）
- **支持设备**: 智能卡读卡器、打印机、USB 存储、自定义设备

### 5. 多媒体重定向 (MMR)

- **模块**: libtvcmmr + libmmrplayer
- **功能**: 视频/音频本地播放，减轻服务器负载
- **解码**: FFmpeg（软件）、VPU（硬件 Rockchip）

### 6. SRAP 远程应用

- **模块**: libngs + srap_ad
- **功能**: 远程应用发布和运行
- **特性**: 窗口化显示、剪贴板同步、文件关联


## 技术栈

### 编程语言

- **Java**: Android 应用层开发，UI 和业务逻辑
- **C**: 原生库核心实现，性能关键代码
- **C++**: 多媒体解码、渲染、插件开发
- **JNI**: Java 与原生代码交互

### 框架和库

**Android 框架**:
- Android SDK (API 19+)
- Android NDK (r10e+)
- SurfaceView / TextureView (渲染)
- OpenSLES / ALSA (音频)
- AIDL (IPC 通信)

**图形渲染**:
- OpenGL ES (硬件加速)
- RGA (Rockchip 图形加速)
- VPU (视频处理单元)

**网络通信**:
- OpenSSL (SSL/TLS 加密)
- Socket (TCP/IP 通信)
- HTTP/HTTPS (Web 通信)

**编解码**:
- libjpeg-turbo (JPEG)
- mix264 (H.264)
- CELT 0.5.1 (音频)
- FFmpeg (通用解码)

**协议**:
- NGS (基于SPICE实现的第三代协议栈，用于独享桌面)
- NGS (基于FreeRdp实现的第二代协议栈（下一代），用于远程应用、共享桌面协议)
- REDU (远程教育、包含极域广播、课程表切换、卓软教育)
- USB/IP (USB 重定向)