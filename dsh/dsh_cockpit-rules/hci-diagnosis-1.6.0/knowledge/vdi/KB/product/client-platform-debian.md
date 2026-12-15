# debian瘦终端平台知识库

## 项目简介
debians瘦终端是基于debians系统上开发的瘦终端，其提供了深信服VDI产品的连接vdc、登录认证、资源（独享桌面）访问等功能。采用 SPICE 协议实现独享桌面连接。项目采用 C/C++ 开发，包含多个独立的进程模块，通过 Unix Socket 和 IPC 协作完成远程桌面功能。支持 x86_64 和 arm64 双架构。

## 关键事项
- 不支持串口设备映射和并口设备映射，但支持使用usb转串口接头，让串口设备和并口设备走usb映射
- 不支持sbc1远程应用资源
- 不支持sbc2远程应用资源
- H5在线视频重定向走的是网页重定向
- 最多仅支持双屏，且扩展屏模式下不支持同时两个屏都是4k分辨率，最大支持一个4k屏+一个1k屏。且仅std-620、std-720型号的盒子才支持

## 模块列表

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|----------|--------|--------|
| adesk-spicec | adesk-spicec | SPICE协议虚拟桌面客户端主程序，负责与虚拟机建立SPICE连接，处理远程桌面显示、键鼠输入转发、音频播放/录制、USB重定向、光标同步等核心功能 | `<终端代码路径>/adesk-spicec` | spicec.log|
| libsgax | libsgax.so | 3D加速渲染动态库，提供OpenGL硬件加速渲染能力，对接SPICE显示通道进行GPU渲染 | `<终端代码路径>/adesk-spicec/spice-0.12.5/libsgax` | sgax_log |
| libsrap-transport | libsrap-transport.so | SRAP网络传输动态库，实现SPICE协议的SRAP加速传输通道，支持TCP/SSL/SDX/VPN等多种连接方式 | `<终端代码路径>/adesk-spicec/spice-0.12.5/transport` | spicec.log |
| libproxyRequest | libproxyRequest.so | H5代理请求动态库，实现H5应用重定向的数据通道代理 | `<终端代码路径>/adesk-spicec/spice-0.12.5/ProxyRequest` | spicec.log |
| libos_apc | libos_apc.so | APC进程通信动态库，用于SPICE 3D渲染进程间通信 | `<终端代码路径>/adesk-spicec/spice-0.12.5/libsgax/cross` | spicec.log |
| librvlprinter | librvlprinter.so | 远程打印重定向动态库，实现虚拟机端打印机重定向到本地 | `<终端代码路径>/adesk-spicec/spice-0.12.5/librvlprinter` | spicec.log |
| libusbredirhost | libusbredirhost.so | USB重定向主机端动态库，实现USB设备重定向协议的主机端处理 | `<终端代码路径>/adesk-spicec/usbredir-0.7/usbredirhost` | spicec.log |
| libusbredirparser | libusbredirparser.so | USB重定向协议解析动态库，解析USB重定向协议报文 | `<终端代码路径>/adesk-spicec/usbredir-0.7/usbredirparser` | spicec.log |
| libusb-1.0 | libusb-1.0.so | USB设备访问动态库，提供用户态USB设备访问接口 | `<终端代码路径>/adesk-spicec/libusb-1.0.19` | spicec.log |
| libuvc | libuvc.so | USB视频设备类动态库，用于摄像头设备访问和UVC协议处理 | `<终端代码路径>/adesk-spicec/libuvc` | spicec.log |
| libcameraclnt | libcameraclnt.so | 摄像头客户端动态库，实现摄像头设备重定向到虚拟机的客户端逻辑 | `<终端代码路径>/adesk-spicec/libcameraclnt` | camera_clnt.log |
| libmix264clnt | libmix264clnt.so | MIX264视频编码客户端动态库，实现MIX264/PLZ编码格式的视频解码 | `<终端代码路径>/adesk-spicec/libmix264clnt` | spicec.log |
| libs264 | libs264.so | S264视频编解码动态库，实现S264格式视频编解码 | `<终端代码路径>/adesk-spicec/libs264/src` | spicec.log |
| libSpiceUtils | libSpiceUtils.so | SPICE工具函数动态库，提供SPICE客户端公共工具函数 | `<终端代码路径>/adesk-spicec/libspiceutil` | spicec.log |
| libglad | libglad.so | OpenGL加载动态库，运行时动态加载OpenGL/EGL函数指针 | `<终端代码路径>/adesk-spicec/libglad` | spicec.log |
| libmmr | libmmr.so | 多媒体重定向(MMR)动态库，实现多媒体文件的重定向播放 | `<终端代码路径>/adesk-spicec/mmr` | spicec.log |
| libmmr_backend_player | libmmr_backend_player.so | MMR后端播放器动态库，实现多媒体流的解码和渲染 | `<终端代码路径>/adesk-spicec/mmr/src/backend` | spicec.log |
| libmmr_dummy_player | libmmr_dummy_player.so | MMR Dummy播放器动态库，TSMF流媒体的占位播放器实现 | `<终端代码路径>/adesk-spicec/mmr/src/tsmf_player/dummy` | spicec.log |
| libredu | libredu.so | 极域离线模式动态库，实现极域教学软件的代理通信和数据通道 | `<终端代码路径>/adesk-spicec/redu` | spicec.log |
| adesk-redu | adesk-redu | 极域离线模式可执行程序，在无网络时启动本地极域教学软件 | `<终端代码路径>/adesk-spicec/redu/cmd` | spicec.log |
| wakeonlan | wakeonlan | 网络唤醒可执行程序，支持通过WOL协议远程唤醒设备 | `<终端代码路径>/adesk-spicec/wakeonlan` | spicec.log |
| mix264_test | mix264_test | MIX264编码测试工具可执行程序 | `<终端代码路径>/adesk-spicec/tests/mix264_test` | 无 |
| s264_vadec_tool | s264_vadec_tool | S264视频解码测试工具可执行程序 | `<终端代码路径>/adesk-spicec/libs264/tests/s264_vadec_tool` | 无 |
| usbiptool | usbiptool | USB IP工具可执行程序，用于USB设备网络共享 | `<终端代码路径>/adesk-spicec/tests/usbiptool` | 无 |
| s264_hwdec | s264_hwdec | S264硬件解码测试工具可执行程序（仅ARM64） | `<终端代码路径>/adesk-spicec/libs264/tests/s264_hwdec` | 无 |
| libyuv | libyuv.a | YUV格式转换静态库，提供YUV图像格式转换函数 | `<终端代码路径>/adesk-spicec/libyuv` | spicec.log |
| libmd | libmd.a | MD消息摘要静态库，SPICE内部消息摘要计算 | `<终端代码路径>/adesk-spicec/spice-0.12.5/md` | spicec.log |
| librc4 | librc4.a | RC4加密静态库，SPICE SRAP通道RC4加密 | `<终端代码路径>/adesk-spicec/spice-0.12.5/rc4` | spicec.log |
| libsf_xrandr | libsf_xrandr.a | XRandR屏幕配置静态库，显示器分辨率和布局管理 | `<终端代码路径>/adesk-spicec/spice-0.12.5/sf_xrandr` | spicec.log |
| libbugreport | libbugreport.a | Bug报告静态库，SPICE客户端故障信息收集（仅x86） | `<终端代码路径>/adesk-spicec/spice-0.12.5/bugreport` | 无 |
| libtinyxml | libtinyxml.a | XML解析静态库，轻量级XML文档解析 | `<终端代码路径>/adesk-common/tinyxml` | spicec.log |
| libjemalloc | libjemalloc.so | 内存分配器动态库，替代glibc malloc提升内存分配性能 | `<终端代码路径>/adesk-spicec/jemalloc-5.3.0` | spicec.log |
| adesk-agent | adesk-agent | 瘦客户端代理程序，与VDC控制器通信，管理桌面会话生命周期、配置下发、心跳保活、定时开关机、信息上报 | `<终端代码路径>/adesk-agent/src` | system.log |
| libExUtils | libExUtils.so | Agent扩展工具动态库，提供日志记录、文件锁、网络状态记录、环形缓冲区等公共工具 | `<终端代码路径>/adesk-agent/src/ExUtils` | system.log |
| adesk-monitor | adesk-monitor | 进程监控程序，监控关键进程(adesk-agent/adesk-spicec/adesk-ec)运行状态，超时自动重启 | `<终端代码路径>/adesk-monitor/src` | system.log |
| adesk-client | adesk-client | 客户端通信程序，与VDC建立加密通信通道，传递认证信息，支持双因子认证 | `<终端代码路径>/adesk-client/src` | system.log |
| adesk-ipconflict | adesk-ipconflict | IP冲突检测程序，检测IPv4/IPv6地址冲突并处理 | `<终端代码路径>/adesk-ipconflict/src` | system.log |
| adesk-bar | adesk-bar | 系统任务栏程序，基于Qt实现桌面任务栏界面 | `<终端代码路径>/adesk-common/adesk-bar` | system.log |
| adesk-power-manager | adesk-power-manager | 电源管理界面程序，基于Qt实现电源管理GUI | `<终端代码路径>/adesk-common/adesk-power-manager` | system.log |
| adesk-screen-lock | adesk-screen-lock | 屏幕锁定程序，基于Qt实现屏幕锁定/解锁界面 | `<终端代码路径>/adesk-common/adesk-screen-lock` | system.log |
| adesk-lanswitch-frontend | adesk-lanswitch-frontend | 网络切换前端程序，基于Qt实现网络配置切换界面 | `<终端代码路径>/adesk-common/adesk-lanswitch-frontend` | system.log |
| adesk-power | adesk-power | 电源操作程序，处理系统关机、重启、睡眠等电源操作 | `<终端代码路径>/adesk-common` | system.log |
| adesk-shortcut | adesk-shortcut | 快捷键程序，支持自定义热键快捷操作 | `<终端代码路径>/adesk-common` | system.log |
| adesk-ethwatch | adesk-ethwatch | 以太网监控程序，监控以太网接口状态变化 | `<终端代码路径>/adesk-common` | system.log |
| auth_ukey | auth_ukey | UKey认证程序，支持国密UKey硬件认证（仅涉密版本） | `<终端代码路径>/adesk-common/adesk-auth` | system.log |
| libSkfApi | libSkfApi.so | SKF API动态库，国密UKey设备接口封装（仅涉密版本） | `<终端代码路径>/adesk-common/adesk-auth` | system.log |
| libauthcertificate | libauthcertificate.a | CA证书认证静态库，基于CA证书的身份认证（仅涉密版本） | `<终端代码路径>/adesk-common/adesk-auth/auth-certificate` | system.log |
| libNetwork | libNetwork.a | 网络通信静态库，UKey认证模块的网络通信层（仅涉密版本） | `<终端代码路径>/adesk-common/adesk-auth/network/src` | system.log |
| libsfutils | libsfutils.so | 公共工具函数动态库，提供字符串处理、文件操作等公共功能 | `<终端代码路径>/adesk-common/libsfutils` | system.log |
| libsflog | libsflog.so | 日志管理动态库，提供统一的日志记录API | `<终端代码路径>/adesk-common/log` | 无 |
| adesk-hints-frontend | adesk-hints-frontend | 用户提示前端程序，基于Qt实现状态提示和快捷入口界面 | `<终端代码路径>/adesk-hints/adesk-hints-frontend` | system.log |
| adesk-update-frontend | adesk-update-frontend | 系统更新前端程序，基于Qt实现系统更新检查和安装界面 | `<终端代码路径>/adesk-update/adesk-update-frontend` | system.log |
| adesk-autotest | adesk-autotest | 自动化测试程序，用于瘦客户端自动化测试 | `<终端代码路径>/adesk-autotest/adesk-autotest` | system.log |
| send_msg2unixsock | send_msg2unixsock | Unix Socket消息发送工具程序，用于向Unix Socket发送测试消息 | `<终端代码路径>/adesk-autotest/send_msg2unixsock` | system.log |
| adesk-kernel | usbcore.ko, uvcvideo.ko | 内核驱动补丁包，包含定制修改的USB核心驱动(usbcore)和UVC摄像头驱动(uvcvideo)模块，适配瘦客户端USB重定向需求 | `<终端代码路径>/adesk-kernel/src` | dmesg/kern.log |
| adesk-ec | Node.js Web应用 | EasyConnect登录客户端，基于Node.js + NW.js实现的Web登录界面 | `<终端代码路径>/EasyConnect_x86/adesk-ec` | system.log |
| adesk-nw | NW.js运行时 | NodeWebkit运行时环境，为adesk-ec提供本地Web应用运行容器 | `<终端代码路径>/EasyConnect_x86/adesk-nw` | system.log |
| displaylink-base | DisplayLink驱动包 | DisplayLink多屏显示驱动支持包，包含DisplayLink USB显示适配器驱动 | `<终端代码路径>/displaylink-base` | displaylink |
| libmxml | libmxml.so.1.6 | Mini-XML解析动态库，轻量级XML解析库，用于Agent配置文件解析 | `<终端代码路径>/adesk-agent/mxml-3.2` | system.log |
| adesk-base | 配置文件包 | 基础配置包，包含系统基础配置文件、桌面环境配置、udev规则等 | `<终端代码路径>/adesk-base` | system.log |
| adesk-bootanimation | Plymouth主题包 | 开机动画包，基于Plymouth框架的系统启动动画主题 | `<终端代码路径>/adesk-bootanimation` | system.log |
| adesk-kao | kao_client | KAO烤机测试模块（仅在烤机时测试，客户环境不会使用），硬件健康检测和压力测试 | `<终端代码路径>/adesk-kao/kao_tar/src/kao_client` | system.log |
| libusbmagic_ctrl | libusbmagic_ctrl.so| VDI5.9.8及以上版本支持，USB映射控制库(USB管理界面UI进程加载) | `<usbmagic代码>/usbmagic/libusbmagic_ctrl` | — |
| libusbmagic_redir  | libusbmagic_redir.so | VDI5.9.8及以上版本支持，USB重定向库(客户端加载) | `<usbmagic代码>/usbmagic/libusbmagic_redir` | — |
| libusbmagic_common  | libusbmagic_common.so | VDI5.9.8及以上版本支持，usb映射公共模块，通用代码、跨平台封装 | `<usbmagic代码>/usbmagic/libusbmagic_common` | — |
| usbmagicd  | sdxc_usbmagicd | VDI5.9.8及以上版本支持，USB映射管理服务程序 | `<usbmagic代码>/usbmagic/usbmagicd` | usbmagicd.log |


## 功能列表

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 键鼠输入转发 | inputs_channel | 接收本地键鼠事件，通过SPICE协议发送到虚拟机 | spice-client |
| 鼠标光标同步 | cursor_channel | 同步虚拟机端的光标位置和形状到本地显示 | display_channel |
| 显示输出渲染 | display_channel | 接收SPICE服务端的显示数据并渲染到本地屏幕 | libsgax |
| H264视频解码 | h264_decoder | 对服务端发送的H264视频流进行硬件/软件解码 | libva, ffmpeg |
| MJPEG解码 | mjpeg_decoder | 对MJPEG格式视频流进行解码显示 | libjpeg-turbo |
| 音频播放 | playback_channel | 接收虚拟机端音频流并播放到本地扬声器 | PulseAudio |
| 音频录制 | record_channel | 捕获本地麦克风音频并发送到虚拟机 | PulseAudio |
| USB重定向 | usbredir_channel | 将本地USB设备重定向到虚拟机使用 | usbredir-0.7, libusb-1.0.19 |
| USB摄像头重定向 | libuvc, libcameraclnt | 将本地摄像头设备重定向到虚拟机 | libuvc |
| 智能卡重定向 | smartcard_channel | 将本地智能卡读卡器重定向到虚拟机 | libcacard |
| 分辨率同步 | display_manager | 根据虚拟机分辨率变化调整本地显示器分辨率 | XRandR |
| 多显示器支持 | display_manager | 支持多显示器配置和显示布局同步 | X11 |
| 极域离线模式 | dvc_redu, redu | 在无网络连接时启动本地极域教学软件 | adesk-redu |
| H5重定向代理 | dvc_h5_redirct, dvc_proxy_request | 代理H5应用请求，实现网页重定向功能 | ProxyRequest |
| 3D加速渲染 | libsgax, sgax_wrapper | 使用OpenGL进行硬件加速渲染 | libsgax, OpenGL |
| MMR多媒体重定向 | dvc_mmr, mmr | 多媒体文件重定向播放 | ffmpeg |
| 会话管理 | adesk-agent (sess.c) | 与VDC控制器建立TLS连接，管理桌面会话生命周期 | OpenSSL |
| 心跳保活 | adesk-agent (main.c) | 定时向VDC发送心跳，维持会话连接 | 无 |
| 配置下发 | adesk-agent (conf.c) | 接收VDC下发的网络配置、壁纸、策略等配置 | mxml |
| 信息上报 | adesk-agent (info.c) | 上报瘦客户端硬件信息、网络状态等到VDC | 无 |
| 定时开关机 | adesk-agent (timing_switch.c) | 根据配置的计划任务执行自动开机和关机 | rtcwake |
| 网络配置 | adesk-agent | 配置瘦客户端的IP地址、DNS等网络参数 | systemd-networkd |
| 壁纸管理 | adesk-agent | 接收并应用VDC下发的桌面壁纸 | 无 |
| 文件传输 | adesk-agent | 支持日志文件上传和配置文件下载 | 无 |
| 进程监控 | adesk-monitor (monitor.c) | 监控关键进程运行状态，异常时自动重启 | 无 |
| 心跳监控 | adesk-monitor (inner_timer.c) | 监控adesk-agent、adesk-spicec等进程心跳 | 无 |
| 用户界面提示 | adesk-hints | 显示瘦客户端状态提示、快捷入口等界面元素 | Qt |
| 系统更新 | adesk-update | 检查并安装瘦客户端系统更新包 | 无 |
| 锁屏功能 | adesk-screen-lock | 提供屏幕锁定和解锁功能 | adesk-auth |
| 电源管理 | adesk-power | 处理系统关机、重启、睡眠等电源操作 | systemd |
| IP冲突检测 | adesk-ipconflict | 检测并处理IPv4/IPv6地址冲突问题 | arping |
| 开机动画 | adesk-bootanimation | 显示系统启动过程中的动画界面 | Plymouth |
| 保持激活 | adesk-kao | 与保持激活服务器通信，防止会话超时断开 | 无 |
| 身份认证 | adesk-auth | 支持AD域认证、证书认证、UKey认证等多种认证方式 | LDAP, SKF |
| UKey认证 | adesk-auth/skfapi | 支持国密UKey硬件认证 | libskf |
| 日志管理 | log | 统一的日志记录和管理模块 | syslog |
| 公共工具库 | libsfutils | 提供公共函数库，包括字符串处理、文件操作等 | 无 |
| 剪贴板同步 | spice-client | 同步本地和虚拟机之间的剪贴板内容 | 无 |
| 热键支持 | hot_keys | 支持自定义热键快捷操作 | 无 |
| 双因子认证 | adesk-client | 与VDC建立加密通信通道，支持双因子认证 | OpenSSL |
| 客户端通信 | adesk-client (client.c) | 与VDC管理平台进行加密通信，传递认证信息 | RC4 |
| 网络状态记录 | NetRecord | 记录网络质量数据，用于故障分析 | 无 |
| 网络检测 | NetDetect | 检测网络连接状态 | 无 |
| 显卡加速 | video_out_vaapi, video_out_egl | 使用Intel核显进行视频解码加速 | libva, iHD |
| USB设备管理 | usb_redirector_manager | 管理USB设备的重定向策略 | usbredir-0.7 |
| 第三方库构建 | adesk-third-part | 构建OpenSSL、CURL、Boost等第三方依赖库 | 无 |
| OpenSSL国密支持 | openssl-gm | 支持国密算法的OpenSSL库 | 无 |
| RTTI运行时类型信息 | rttr | RTTR库，支持运行时类型反射 | 无 |
| JSON处理 | cJSON, rapidjson | JSON数据解析和生成 | 无 |
| XML解析 | tinyxml, mxml | XML配置文件解析 | 无 |
| 极域代理通信 | redu (redu_agent) | 极域教学软件代理通信模块 | 无 |
| MMR后端处理 | mmr/backend | 多媒体重定向后端处理 | ffmpeg |
| TSMF播放器 | mmr/tsmf_player | TSMF流媒体播放器实现 | 无 |
| 网络唤醒 | wakeonlan | 支持网络唤醒功能 | 无 |
| CA证书认证 | adesk-auth/auth-certificate | 基于CA证书的身份认证 | OpenSSL |
| 网络认证 | adesk-auth/network | 网络认证模块 | 无 |
| 外设菜单 | foreign_menu | 外设重定向菜单管理 | 无 |
| 令牌桶限流 | rate_limiter, token_bucket | 网络流量限流控制 | 无 |
| GLZ解码 | glz_decoder | GLZ压缩图像解码 | 无 |
| Zlib解码 | zlib_decoder | Zlib压缩数据解码 | zlib |
| 用户配置请求 | adesk-client | 认证成功后请求，请求用户相关的配置，访问conf.csp | 无 |
| 资源列表请求 | adesk-client | 认证成功后请求，请求用户相关的资源列表，访问rclist.csp | 无 |
| 资源策略请求 | adesk-client | 打开资源时，向vdc请求虚拟机的状态和策略，如果虚拟机是关机状态，会出发虚拟机开机，开机完成后，会返回虚拟机的策略 | 无 |

## 核心数据流

### 1. VDC连接建立流程

```
adesk-agent::main() → common_main(argc, argv, conf, &func)
    → init() → 建立Unix Socket监听(/run/adesk/agent/socket)
    → sess_open()/sess_open_ex() → 初始化VDC会话管理
    → stls_init() → 与VDC建立TLS连接(OpenSSL)
        ├─ SSL_CTX_new() → 创建SSL上下文
        ├─ SSL_connect() → TLS握手
        └─ 双向证书验证
    → TCCM_HELLO消息 → 发送HelloRequest(终端硬件信息/特征码)
    → 接收HelloReply(心跳间隔/VDC时间/特性标志)
    → TCCM_LOGON消息 → 发送LogonRequest(硬件信息/TCVarInfo/TCFixedInfo)
    → 接收LogonReply(VDI配置/ROM版本)
    → info_send() → INFO_CONNECTION2VDC_ON信号 → 通知adesk-spicec可用
```

**关键组件**:
- `adesk-agent`: 瘦客户端代理服务，管理VDC连接生命周期
- `sess.c/stls.c`: TLS会话管理，SSL握手和加密通信
- `conf.c`: 配置解析(mxml解析XML配置 + cJSON构建JSON)
- `OpenSSL`: 加密通信库(含国密版本 openssl-gm)

---

### 2. 用户登录认证流程

```
adesk-ec(EasyConnect)::用户输入VDC地址 → Node.js Web界面
    → 用户输入用户名/密码
    → adesk-client::vd_open() → 与VDC建立SSL加密通道
        ├─ SSL连接VDC 443端口
        ├─ client_hello[]字节构造 + send_data() → 发送客户端Hello消息
        ├─ recv_data() → 接收服务端响应，协商通信参数
        ├─ RC4加密(OpenSSL/rc4.h) → RC4密钥加密通信
        └→ 获取会话票据(Ticket)
    → VDC验证身份 → 下发会话信息(IP/端口/Ticket/协议类型)
    → adesk-agent::sess_open() → 接收会话配置
    → 启动adesk-spicec进程 → SPICE连接虚拟机
    → adesk-common/adesk-auth::auth_ukey → UKey国密认证(仅涉密版本)
        ├─ libSkfApi.so → SKF接口与UKey设备通信
        ├─ libauthcertificate.a → CA证书认证
        └→ libNetwork.a → 网络通信层
```

**关键组件**:
- `adesk-ec`: EasyConnect Web登录界面(Node.js + NW.js)
- `adesk-client`: 认证客户端，SSL加密通信，RC4密钥协商(vd_open/send_data/recv_data)
- `adesk-agent::sess.c`: 会话管理，接收VDC下发配置
- `adesk-auth`: 身份认证模块(AD域/CA证书/UKey国密)
- `OpenSSL-GM`: 国密SM2/SM3/SM4算法支持

---

### 3. 用户注销流程

```
用户点击注销 → adesk-bar任务栏 → adesk-agent
    → adesk-spicec::断开SPICE连接
        ├─ 关闭所有SPICE通道(显示/输入/音频/USB/光标/剪贴板)
        └→ RedClient::disconnect()/RedChannel::on_disconnect()
    → adesk-agent::sess_logoff() → 发送TCCM_LOGOFF消息(LogoffRequest)到VDC
    → info_send() → INFO_SHUTDOWN_ADESK信号 → 通知adesk-spicec关闭
    → VDC清除会话 → 返回登录界面
    → adesk-ec::显示EasyConnect登录界面
    → 清理会话状态文件(/run/adesk/下)
```

**关键组件**:
- `adesk-bar`: 系统任务栏，注销操作入口(Qt4)
- `adesk-spicec`: SPICE客户端，断开连接和关闭通道
- `adesk-agent::sess.c`: VDC会话注销消息(TCCM_LOGOFF)
- `info_send()/INFO_SHUTDOWN_ADESK`: 关机信号通知
- `adesk-ec`: 登录界面恢复

---

### 4. 访问虚拟机（独享桌面）资源流程

```
用户登录后 → VDC下发可用资源列表
    → 用户选择独享桌面资源
    → adesk-agent::sess_open() → 解析VDC返回连接信息(IP/端口/Ticket/协议)
    → adesk-agent通过Unix Socket通知adesk-spicec
    → adesk-spicec::Application::connect() → Application::do_connect()
        ├─ libsrap-transport::建立SRAP加速通道(TCP/SSL/SDT/SDX)
        ├→ RedClient::on_connect() → TCP连接虚拟机SPICE端口
        ├→ RedChannel::send_spice_ticket() + RedChannel::send_spice_enc_mechanism() → Ticket认证(SRAP/VMID)
        ├→ RedClient::handle_monitors_config() → 处理显示器配置
        └→ RedChannel::connect() → 建立各SPICE通道
    → 启动各虚拟通道
        ├─ display_channel → 连接和初始化
        ├─ inputs_channel → 连接和初始化
        ├─ playback_channel/record_channel → 连接和初始化
        ├─ cursor_channel → 连接和初始化
        ├─ usbredir_channel → 连接和初始化
        ├─ smartcard_channel → 连接和初始化
        └→ clipboard → 连接和初始化
    → display_channel接收图像 → 解码渲染到本地窗口
```

**关键组件**:
- `adesk-agent::sess.c`: 会话管理，接收VDC连接配置
- `adesk-spicec`: SPICE客户端主程序
- `libsrap-transport`: SRAP加速传输通道
- `spice-0.12.5/client`: SPICE协议客户端核心(red_client, spice_session)
- `display_channel`: 远程桌面图像接收和解码

---

### 5. 音频播放流程

```
服务端(VM - spice-server):
  spice-server::PlaybackChannel::spice_server_playback_start()
    → snd_set_playback_rate() → SND_CHANNEL_STATE_READY
    → spice_server_playback_put_samples() → 编码PCM/Opus数据
    → PlaybackChannelClient::push_packet() → 发送SPICE_MSG_PLAYBACK_DATA
    → spice_server_playback_stop() → SND_CHANNEL_STATE_STOP

客户端(Debian瘦客户端):
  adesk-spicec::playback_channel(x11/playback_pulse.cpp)::接收SPICE_MSG_PLAYBACK_DATA
    → playback_channel_process() → 解码音频数据
    → PulseAudio::pa_simple_write() → PCM数据写入PulseAudio缓冲区
    → PulseAudio::pa_simple_drain() → 播放音频
    → 处理SPICE_MSG_PLAYBACK_MODE → 切换播放模式(PCM/Opus)
    → 处理SPICE_MSG_PLAYBACK_STOP → 停止播放
```

**关键组件**:
- `spice-server::PlaybackChannel`: 服务端音频播放通道
- `adesk-spicec::playback_channel(x11/playback_pulse.cpp)`: 客户端音频播放通道(PulseAudio后端)
- `PulseAudio`: Linux音频子系统
- `pa_simple_write()/pa_simple_drain()`: PulseAudio写入和播放API
- `snd_set_playback_rate()`: 设置播放采样率

---

### 6. 音频录音流程

```
客户端(Debian瘦客户端):
  服务端发送SPICE_MSG_RECORD_START → adesk-spicec::record_channel(x11/record_pulse.cpp)接收
    → record_channel_start() → 创建PulseAudio录音流
    → PulseAudio::pa_simple_new() → 配置录音参数(MIC, 采样率, 通道, 格式)
    → PulseAudio::pa_simple_read() → 循环读取麦克风PCM数据
    → record_channel_send_data() → 编码音频数据
    → adesk-spicec::发送SPICE_MSGC_RECORD_DATA到服务端

  格式变更: MSG_SNDIN_MSGTYPE_SETFORMAT → record_channel_change_format()
  关闭录音: MSG_SNDIN_MSGTYPE_CLOSE → record_channel_stop()

服务端(VM - spice-server):
  spice-server::RecordChannelClient::handle_message()
    → snd_record_handle_write() → 处理客户端录音数据
    → spice_server_record_get_samples() → 交付PCM数据给虚拟机
    → spice_server_record_stop() → 停止录音
```

**关键组件**:
- `adesk-spicec::record_channel(x11/record_pulse.cpp)`: 客户端音频录制通道(PulseAudio后端)
- `PulseAudio`: Linux录音API(pa_simple_read)
- `spice-server::RecordChannel`: 服务端录音通道
- `snd_record_handle_write()`: 服务端录音数据处理

---

### 7. 多显示器支持流程

```
客户端(Debian瘦客户端):
  adesk-spicec::DisplayManager检测显示器变化
    → Application::on_monitors_change() → 显示器变更回调
    → Application::resize_monitor() → 调整单个显示器尺寸
    → Application::resize_screen() → 调整整体屏幕尺寸
    → libsf_xrandr::XRRGetScreenInfo() → 获取XRandR显示器布局
    → 发送显示器配置到服务端

服务端(spice-server):
  Guest::QXL_MONITORS_CONFIG命令 → RedWorker::handle_dev_monitors_config_async()
    → display_channel_update_monitors_config() → 更新MonitorsConfig(QXLHead数组)
    → dcc_push_monitors_config() → 发送SPICE_MSG_DISPLAY_MONITORS_CONFIG到客户端

  客户端请求分辨率变更:
    VDAgentMonitorsConfig → reds_on_main_agent_monitors_config()
    → reds_client_monitors_config() → red_qxl_client_monitors_config() → 发送到Guest

服务端(Windows vdagent):
  DesktopLayout::update_client_monitor_config() → 接收客户端显示器配置
    → DesktopLayout::set_displays() → ChangeDisplaySettingsEx() → 应用分辨率
    → CDisplayDevice::AddCustomResolution_QXL/IDD → 添加自定义分辨率

客户端DisplayLink多屏:
  displaylink-base::DisplayLink USB显示适配器驱动
    → udev规则触发 → 加载DisplayLink驱动
    → 扩展桌面到USB显示器
```

**关键组件**:
- `adesk-spicec::DisplayManager`: 客户端显示器管理
- `Application::resize_screen()/resize_monitor()/on_monitors_change()`: 显示器尺寸和变更处理
- `libsf_xrandr`: XRandR屏幕配置库
- `spice-server::DisplayChannel`: 服务端显示器配置管理
- `MonitorsConfig/QXLHead`: 多显示器配置数据结构
- `DesktopLayout/CDisplayDevice`: Windows端桌面布局管理
- `displaylink-base`: DisplayLink USB多屏驱动

---

### 8. 2D虚拟机画面处理流程

```
服务端(spice-server):
  QXL Device::spice_qxl_update_area() / spice_qxl_wakeup()
    → RedWorker::接收Dispatcher消息
    → red_qxl_get_command() → 获取QXL绘制命令
    → red_get_drawable() → 解析QXL命令为RedDrawable(red-parse-qxl.cpp)
    → display_channel_process_draw() → 处理绘制对象
    → pipes_add_drawable() → 添加到客户端管道
    → dcc_compress_image() → GLZ/LZ/JPEG/LZ4/QUIC压缩
    → DisplayChannelClient::send_item() → 发送SPICE_MSG_DISPLAY_DRAW

  SRAP增强编码:
    srap_worker::SRAP消息封装 → 增量压缩 → 位域优化
    → mix264_encoder::视频区域H.264 + 非视频区域PLZ无损

客户端(Debian瘦客户端):
  adesk-spicec::display_channel::接收SPICE_MSG_DISPLAY_DRAW
    → display_channel_process() → 解码分发
    ├─ GLZ图像 → glz_decoder解码
    ├─ MJPEG图像 → mjpeg_decoder解码(libjpeg-turbo)
    ├─ H264视频 → h264_decoder解码(libva/ffmpeg)
    ├─ MIX264视频 → libmix264clnt解码(libs264)
    └─ PLZ图像 → PLZ解码
    → canvas绘制 → X11显示
```

**关键组件**:
- `spice-server::RedWorker`: 工作线程，处理QXL绘制命令
- `spice-server::DisplayChannel/DCC`: 显示通道，图像压缩和发送
- `red_get_drawable()`: QXL命令解析(red-parse-qxl.cpp)
- `dcc_compress_image()`: 图像压缩(GLZ/LZ/JPEG/LZ4/QUIC)
- `srap_worker`: SRAP协议增强(增量压缩/位域优化)
- `mix264_encoder`: H.264+PLZ混合编码器
- `adesk-spicec::display_channel`: 客户端2D显示通道
- `libmix264clnt/libs264`: MIX264/PLZ解码库
- `libjpeg-turbo/libva/ffmpeg`: MJPEG/H.264解码

---

### 9. 3D虚拟机画面处理流程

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

客户端(Debian瘦客户端):
  adesk-spicec::检测3D加速标志
    → sgax_wrapper::创建3D渲染进程
    → libsgax::初始化OpenGL/EGL上下文(libglad加载函数指针)
    → libos_apc::进程间通信(APC协议)
    → SGAX流解码渲染 → OpenGL硬件渲染到窗口
    → 2D叠加元素(光标/工具栏/水印)由主进程渲染
```

**关键组件**:
- `spice-server::gl_scanout/gl_draw`: 3D显示通道命令
- `VDDisplay/AsyncCaptureWin`: Windows 3D截屏和编码
- `CStreamEncoder(NvEncoder)`: H264/HEVC硬件编码
- `VDGAX/TitanRenderer`: GPU-to-GPU 3D渲染
- `adesk-spicec::sgax_wrapper`: 3D渲染包装器
- `libsgax`: 3D加速渲染动态库(OpenGL/EGL)
- `libglad`: OpenGL函数加载库
- `libos_apc`: 3D渲染进程间通信

---

### 10. 鼠标输入事件处理流程

```
客户端(Debian瘦客户端):
  X11::XNextEvent() → 捕获鼠标事件(MotionNotify/ButtonPress/ButtonRelease)
    → adesk-spicec::InputsChannel::处理鼠标事件
        ├─ InputsChannel::on_mouse_position(x, y, buttons_state, display_id, mouse_sync_type) → 绝对位置
        ├─ InputsChannel::on_mouse_motion(dx, dy, buttons_state) → 相对位移
        └─ InputsChannel::on_mouse_down/up(button, buttons_state) → 按键按下/释放
    → SPICE协议封装 → libsrap-transport::SRAP通道发送
    → 网络传输到虚拟机

服务端(spice-server):
  InputsChannelClient::handle_message() → SPICE_MSGC_INPUTS_MOUSE_POSITION/MOTION/BUTTONS
    → Server鼠标模式: SpiceTabletInterface::position() / SpiceMouseInterface::motion()
    → Client鼠标模式: reds_handle_agent_mouse_event() → VDAgentMouseState
    → reds_adjust_mouse_pos() → Sangfor鼠标位置调整

服务端(Windows vdagent):
  vdagent.cpp::处理VD_AGENT_MOUSE_STATE
    → 绝对模式: SetCursorPos()
    → 相对模式: DealRelativeMouse → SangforVMice驱动(IOCTL_VMOUSE_SEND)注入
    → 边缘光标优化: AutoCadCursorOpt/ZWCadCursorOpt → 按应用配置调整

服务端(Linux vdagent):
  spice-vdagent::uinput设备 → write(uinput_fd) → 虚拟机内核输入
```

**关键组件**:
- `adesk-spicec::InputsChannel`: 客户端鼠标事件捕获和转发
- `InputsChannel::on_mouse_position/on_mouse_motion/on_mouse_down/up`: 鼠标事件分发
- `X11/XNextEvent()`: Linux鼠标事件捕获
- `spice-server::InputsChannel`: 服务端输入通道
- `DealRelativeMouse`: Windows相对鼠标处理
- `SangforVMice`: 内核鼠标过滤驱动
- `AutoCadCursorOpt/ZWCadCursorOpt`: CAD光标优化
- `spice-vdagent::uinput`: Linux虚拟输入设备

---

### 11. 键盘输入事件处理流程

```
客户端(Debian瘦客户端):
  X11::XNextEvent() → 捕获键盘事件(KeyPress/KeyRelease)
    → adesk-spicec::InputsChannel::处理键盘事件
        ├─ InputsChannel::on_key_down(RedKey key) → 按键按下
        └─ InputsChannel::on_key_up(RedKey key) → 按键释放
    → XKeysymToKeycode() → 键码映射
    → SPICE协议封装 → libsrap-transport::SRAP通道发送

  鼠标捕获模式:
    Application::capture_mouse() → 捕获鼠标到SPICE窗口(隐藏本地光标)
    Application::release_mouse_capture() → 释放鼠标捕获(显示本地光标)

  修饰键同步:
    inputs_channel::同步Ctrl/Shift/Alt/Lock状态
    → set_need_update_kb_state(KEY_SYNS_ALL) → 重同步修饰键释放

  特殊热键:
    adesk-shortcut::快捷键处理 → 自定义热键操作
    → Ctrl+Alt+Del等特殊组合键

服务端(spice-server):
  InputsChannelClient::handle_message() → SPICE_MSGC_INPUTS_KEY_DOWN/UP
    → SpiceKbdInterface::push_scan_freg() → 发送scancode到Guest
    → spice_server_kbd_leds() → 推送LED状态到客户端

服务端(Windows):
  VDHook::WH_KEYBOARD_LL钩子 → 拦截ESC退出全屏
    → SendInput/keybd_event → 注入键盘事件
```

**关键组件**:
- `adesk-spicec::InputsChannel`: 客户端键盘事件捕获和转发
- `InputsChannel::on_key_down/up(RedKey key)`: 键盘事件分发
- `Application::capture_mouse()/release_mouse_capture()`: 鼠标捕获模式控制
- `X11/XKeysymToKeycode()`: Linux键码映射
- `adesk-shortcut`: 自定义热键支持
- `spice-server::InputsChannel`: 服务端键盘输入处理
- `SpiceKbdInterface::push_scan_freg()`: scancode注入到Guest
- `VDHook`: Windows键盘钩子

---

### 12. 主通道业务数据流

```
客户端(Debian瘦客户端):
  adesk-spicec::主通道消息处理
    ├─ SPICE_MSG_MAIN_INIT → 初始化消息(通道提示/鼠标模式/多媒体时间)
    ├─ SPICE_MSG_MAIN_CHANNELS_LIST → 通道枚举
    ├─ SPICE_MSG_MAIN_PING → 延迟探测响应
    ├─ SPICE_MSG_MAIN_MOUSE_MODE → 鼠标模式变更通知
    ├─ SPICE_MSG_MAIN_AGENT_DATA → VDI代理数据
    ├─ SPICE_MSG_MAIN_SYNC_TIME → 时间同步(Sangfor扩展)
    └→ SPICE_MSG_MAIN_USB_CHANNEL_REQ → USB通道请求(Sangfor扩展)

  客户端→服务端:
    ├─ SPICE_MSGC_MAIN_AGENT_DATA → 发送代理数据
    ├─ SPICE_MSGC_MAIN_PONG → 延迟探测响应
    └→ SPICE_MSGC_MAIN_MIGRATE_END → 迁移完成

服务端(spice-server):
  MainChannel::pipe item类型
    ├─ RED_PIPE_ITEM_TYPE_MAIN_CHANNELS_LIST → 通道枚举
    ├─ RED_PIPE_ITEM_TYPE_MAIN_PING → 延迟探测
    ├─ RED_PIPE_ITEM_TYPE_MAIN_MOUSE_MODE → 鼠标模式变更
    ├─ RED_PIPE_ITEM_TYPE_MAIN_AGENT_DATA → VDI代理数据
    ├─ RED_PIPE_ITEM_TYPE_MAIN_INIT → 初始化消息
    ├─ RED_PIPE_ITEM_TYPE_MAIN_SYNC_TIME → 时间同步(Sangfor)
    └→ RED_PIPE_ITEM_TYPE_MAIN_USB_CHANNEL_REQ → USB通道请求(Sangfor)

  Init消息: MainChannelClient::push_init()
    → 显示通道提示/鼠标模式/多媒体时间/RAM提示

  主通道能力协商:
    ├─ SPICE_MAIN_CAP_TIME_SYNC → 时间同步能力(Sangfor扩展)
    ├─ SPICE_MAIN_CAP_PING → 延迟探测能力
    └→ SPICE_MAIN_CAP_USB3 → USB3重定向能力(Sangfor扩展)
```

**关键组件**:
- `adesk-spicec::main_channel`: 客户端主通道处理
- `spice-server::MainChannel`: SPICE主通道
- `MainChannelClient`: 主通道客户端状态管理
- `reds_on_main_agent_data()`: VDI代理数据处理

---

### 13. 通道建立流程

```
客户端(Debian瘦客户端):
  adesk-spicec::Application::connect() → Application::do_connect()
    → libsrap-transport::建立SRAP加速通道(TCP/SSL/SDT/SDX/VPN)
    → RedClient::channel_connect_all()

  SPICE通道初始化:
    ├─ DisplayChannel::连接和初始化(能力协商/编码格式/缓存大小)
    ├─ InputsChannel::连接和初始化(键盘/鼠标/触控板)
    ├─ PlaybackChannel/RecordChannel → 连接和初始化(音频格式协商)
    ├─ CursorChannel → 连接和初始化(光标形状缓存/位置同步)
    ├─ SpicevmcChannel(USB) → 连接和初始化(USB重定向协议)
    ├─ SpicevmcChannel(Smartcard) → 连接和初始化
    ├─ SpicevmcChannel(Clipboard) → 连接和初始化(剪贴板格式协商)
    └→ DVC动态虚拟通道
        ├─ dvc_mmr → 多媒体重定向
        ├─ dvc_h5_redirct/dvc_proxy_request → H5应用重定向
        ├─ dvc_redu → 极域教学DVC通道
        ├─ dvc_printer → 打印机重定向(librvlprinter)
        └→ dvc_camera → 摄像头重定向(libcameraclnt)

服务端(spice-server):
  reds::新客户端连接:
    → reds_accept() → 接受TCP连接
    → reds_init_client_connection() → 初始化客户端连接
    → reds_handle_new_link() → 处理新连接
    → reds_handle_read_magic_done() → 读取SPICE魔数
    → reds_handle_read_header_done() → 读取SPICE头
    → reds_handle_read_link_done() → 完成链路协商
    → channel::on_connect() → 各通道连接回调
    → RedChannel::create_client()
    → 能力协商(SPICE_COMMON_CAP_*)
    → 认证: spice_server_set_ticket() → RSA加密Ticket认证
    → 通道注册和初始化
    → MainChannel::push_init() → 发送初始化消息

服务端(Windows vDesktopServ):
  RVLAgent::RVL_CHANNEL_TYPE_MAIN → 主VirtIO串口(SPICE协议)
  RVL_CHANNEL_TYPE_DYNVC → 动态虚拟通道
    → DynamicChannelOpen() → 优先级(LOW/MID/HIGH)
    → 通道生命周期: ESTABLISHED_WAIT → ESTABLISHED → CLOSE_WAIT → CLOSE
```

**关键组件**:
- `adesk-spicec::RedClient`: SPICE客户端连接管理
- `libsrap-transport`: SRAP加速传输通道
- `spice-server::RedChannel`: 服务端通道管理
- `RVLAgent/RVL_CHANNEL_TYPE_DYNVC`: Windows端动态虚拟通道
- `dvc_*`: 各类动态虚拟通道(mmr/h5/camera/printer/redu)

---

### 14. VDC代理业务数据流

```
客户端(Debian瘦客户端):
  SRAP连接模式 == VDC代理 → libsrap-transport::代理模式
    → adesk-agent::sess数据流经VDC代理隧道
    → srap_sdx.cpp → SDX传输通道
    → srap_sdt.cpp → SDT传输通道
    → ad_sdt_proxy.cpp → AD SDT代理
    → SRAP通道加密 → RC4/SSL加密
    → 认证: VDC票据 + 会话密钥
    → 心跳维持代理连接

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
- `libsrap-transport(srap_sdx.cpp/srap_sdt.cpp)`: SRAP传输库，VDC代理模式连接(SDX/SDT传输)
- `ad_sdt_proxy.cpp`: AD SDT代理实现
- `adesk-agent::sess.c`: VDC代理隧道通信
- `CVdcMsgHandler`: Windows端VDC代理消息处理
- `CVdcLogicHandler`: VDC逻辑分发
- `VDAgentMessage/VDIChunk`: VDC代理协议数据结构

---

### 15. 分辨率同步流程

```
客户端(Debian瘦客户端):
  adesk-spicec::display_manager检测分辨率变化
    → libsf_xrandr::XRRGetScreenInfo() → 获取当前显示器分辨率和布局
    → 发送VDAgentMonitorsConfig到服务端 → 通知虚拟机调整分辨率

  会话连接后服务端分辨率变更:
    DisplayChannel::接收SPICE_MSG_DISPLAY_MONITORS_CONFIG
    → display_channel_update_monitors_config() → 更新本地显示器布局
    → libsf_xrandr::XRRSetScreenConfig() → 应用分辨率变更
    → canvas重绘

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
- `adesk-spicec::display_manager`: 客户端分辨率管理
- `libsf_xrandr`: XRandR屏幕配置库
- `spice-server::MonitorsConfig`: 服务端显示器配置
- `VDAgentMonitorsConfig`: 客户端请求分辨率变更消息
- `DesktopLayout/CDisplayDevice`: Windows端分辨率管理

---

### 16. DPI同步流程

```
客户端(Debian瘦客户端):
  adesk-spicec::接收VDC DPI配置
    → X11::XRRGetScreenInfo() → 读取当前DPI/density
    → 发送DPI信息到服务端(通过Agent通道)

服务端(Windows vdagent):
  SyncDpiSetting::Init() → 接收客户端DPI百分比
    → SyncDpiSetting::RequestSyncDpi() → 专用DPI同步线程
    → 读取当前系统DPI → 写入注册表(LogPixels, FocusBorderHeight/Width)
    → 触发Explorer刷新 → DPI生效
```

**关键组件**:
- `adesk-spicec`: 客户端DPI信息获取和发送
- `X11/XRandR`: Linux DPI读取
- `SyncDpiSetting`: Windows端DPI同步管理
- `注册表项`: LogPixels, FocusBorderHeight/Width

---

### 17. 会话水印刷新流程

```
客户端(Debian瘦客户端):
  adesk-spicec::接收VDC水印配置(通过Agent通道)
    → Application::open_request_for_watermark() → 请求水印配置
    → 解析水印设置(颜色/透明度/斜率/布局/内容/类型)
    → WaterMarkTimer::activate() → 启动水印定时刷新
    → 创建水印渲染层(adesk-bar/waterMark.cpp) → 叠加到远程桌面视图上
    → 定时刷新动态水印内容
        ├─ VDC时间戳 → LocalSocket::update_watermark_vdc_time_conf() → 从adesk-agent获取VDC时间
        ├─ VM IP/MAC → 从Agent通道查询虚拟机IP/MAC
        └→ 水印位图更新 → 重新渲染水印文本
    → onDraw() → 根据布局(3x4/全屏/单个)平铺缓存位图
    → WaterMarkTimer::deactivate() → 停止水印定时刷新
```

**关键组件**:
- `adesk-spicec`: 水印渲染和叠加
- `WaterMarkTimer`: 水印定时刷新管理(activate/deactivate)
- `Application::open_request_for_watermark()`: 水印配置请求
- `LocalSocket::update_watermark_vdc_time_conf()`: VDC时间配置更新
- `adesk-bar/waterMark.cpp`: 水印渲染实现
- `adesk-agent`: VDC时间和VM信息查询
- `VDC`: 水印策略下发

---

### 18. 单点登录(SSO)流程

```
客户端(Debian瘦客户端):
  认证完成后 → adesk-agent::获取SSO配置
    → VDC下发SSO项目列表(id, name, account, type, service)
    → 存储SSO凭证 → 连接远程应用资源时自动填入

服务端(Windows):
  VDAgent::接收VDC凭证 → WM_VDSSO_USERLOGIN消息
    → SSOComm::共享内存/事件传递凭证到VDsso
    → CSSOProvider::注册Windows凭据提供程序
    → Windows登录界面 → CSSOCredential::GetSerialization() → 返回预填凭证
    → CSSOCredential::SetSelected() → pbAutoLogon = TRUE → 自动登录
    → XP兼容: SSOGinaHook → WlxDialogBoxParam钩子 → 自动填入

服务端(Linux vdagent):
  spice-vdagent::接收SSO凭证
    → 调用lightdm-gtk-greeter接口 → 自动填入登录信息
```

**关键组件**:
- `adesk-agent`: SSO配置接收和存储
- `CSSOProvider`: Windows凭据提供程序COM组件
- `CSSOCredential`: 自动登录凭据实现
- `SSOComm`: 共享内存/事件通信
- `SSOGinaHook`: XP时代自动登录钩子
- `spice-vdagent/lightdm-gtk-greeter`: Linux端SSO支持

---

### 19. USB设备映射流程

```
客户端(Debian瘦客户端):
  udev规则触发 → USB设备插入/移除事件
    → adesk-agent::startUsbMonitor() → 启动USB设备监控
    → adesk-spicec::UsbRedirectorManager::处理USB事件
    → libusb-1.0::libusb_get_device_list() → 枚举USB设备
    → 应用USB过滤规则(类/黑白名单)
    → libusbredirhost::usbredirhost_open() → 打开USB设备
    → libusbredirparser::协议封装 → SPICE USB通道传输
    → SPICE_MAIN_CAP_USB3 → USB3重定向能力协商
    → 虚拟机端USB驱动接收 → 设备可用

  USB设备热插拔:
    udev监控 → 设备变更通知
    → 自动连接已配置设备到当前会话
    → 最多支持12个USB设备

  USB监控停止:
    adesk-agent::stopUsbMonitor() → 停止USB设备监控

  USB内核驱动补丁(adesk-kernel):
    usbcore.ko → USB核心驱动(包含ban.o USB设备禁用策略)
    uvcvideo.ko → UVC摄像头驱动(VID/PID过滤和帧格式协商)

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
- `adesk-spicec::UsbRedirectorManager`: 客户端USB重定向管理
- `adesk-agent::startUsbMonitor()/stopUsbMonitor()`: USB设备监控启停
- `usbredirhost_open()`: USB设备打开(libusbredirhost)
- `libusb-1.0`: USB设备访问库
- `libusbredirhost/libusbredirparser`: USB重定向协议库
- `adesk-kernel(usbcore.ko/uvcvideo.ko)`: USB内核驱动补丁
- `spice-server::spicevmc`: SPICE USB重定向通道
- `CVdcLogicHandler/VDTray`: Windows端USB策略和UI
- `sfstorfilter/WinscardFun`: Windows端USB存储和智能卡驱动

---

### 20. 高拍仪(Camera)优化流程

```
客户端(Debian瘦客户端):
  VDC下发摄像头配置 → adesk-agent::解析摄像头优化策略
    → adesk-spicec::dvc_camera通道配置
    → libcameraclnt::摄像头客户端初始化
    → libuvc::UVC设备访问(uvc_init/uvc_open)
    → 优化标志位:
        ├─ 硬件加速 → USB摄像头H.264硬编码
        ├─ 代理模式 → 代理请求模式
        ├─ 分辨率覆盖 → mWidth/mHeight配置
        └→ 格式覆盖 → mFormat(像素格式)配置
    → adesk-kernel::uvcvideo.ko → UVC帧格式协商优化
    → USB批量传输缓存优化 → usbredirhost_bulk_cache_list_item/bulk_cache_list_param

服务端(Windows):
  ParseUserPolicy::解析摄像头优化策略
    → ChinesePolicyLog::SaveCameraOptimization() → 审计日志
    → RVLAgent::应用摄像头重定向质量/性能配置
```

**关键组件**:
- `adesk-spicec::dvc_camera`: 摄像头DVC通道
- `libcameraclnt`: 摄像头客户端动态库
- `libuvc`: USB视频设备类库(UVC协议)
- `adesk-kernel::uvcvideo.ko`: UVC摄像头驱动内核补丁
- `ParseUserPolicy/ChinesePolicyLog`: 策略解析和审计

---

### 21. 虚拟机关闭电源处理流程

```
客户端(Debian瘦客户端):
  用户点击关机 → adesk-bar/adesk-power-manager
    → adesk-power-manager::adeskPower::JSON消息(shutdown_vdesktop/shutdown_vdesktop_all)
    → adesk-agent::vdesktop_shutdown() → 通过VDC控制器关机
        adesk-agent::发送电源操作请求到VDC
        → VDC转发关机命令到虚拟机
    → 直接通过SPICE协议关机:
        adesk-spicec::发送关机命令

服务端(Windows):
  VDC → CVdcLogicHandler::OnSystemShutdown() → 处理VDC发起的关机
    → VDIControl::命令行工具(shutdown/reboot/logoff)
    → CSessionManage::DisconnectSession/LogoffSession/LogoffUser → WTS会话管理
    → VDMonitor::监控显示/服务状态 → WTS事件监控
```

**关键组件**:
- `adesk-power-manager/adesk-power`: 客户端电源操作入口(Qt4 GUI/命令行)
- `adesk-agent`: VDC关机消息转发
- `CVdcLogicHandler`: Windows端VDC关机命令处理
- `VDIControl/CSessionManage`: Windows端关机/会话管理
- `VDMonitor`: 服务监控

---

### 22. 虚拟机重启电源处理流程

```
客户端(Debian瘦客户端):
  用户点击重启 → adesk-bar/adesk-power-manager
    → adesk-power-manager::adeskPower::JSON消息(reboot_vdesktop/reboot_vdesktop_all)
    → adesk-agent::vdesktop_reset() → 发送重启请求到VDC
    → adesk-spicec::断开SPICE连接
    → 等待虚拟机重启完成
    → 重新查询VM状态(adesk-agent轮询VDC)
    → VM恢复在线 → 创建新会话并连接
    → 重连尝试(最多3次)

服务端(Windows):
  CVdcLogicHandler::OnSystemReboot() → 处理VDC重启命令
    → VDIControl::reboot命令
    → CSessionManage::会话清理
    → 虚拟机重启 → SPICE服务端重新监听
```

**关键组件**:
- `adesk-power-manager/adesk-power`: 重启操作入口
- `adesk-agent`: VDC重启消息和状态轮询
- `adesk-spicec`: 连接断开和重连
- `CVdcLogicHandler/VDIControl`: Windows端重启处理

---

### 23. 还原快照处理流程

```
客户端(Debian瘦客户端):
  用户触发快照还原 → adesk-agent::发送快照请求到VDC
    → VDC返回快照列表 → 缓存列表并显示选择界面
    → 用户选择快照 → 发送恢复请求(VDI_TSMSG_RECOVER_SNAPSHOT_REQ)
    → 显示恢复中界面 → 开始状态轮询
    → 每30秒查询恢复状态(VDI_TSMSG_SNAPSHOT_STATE_QRY)
        ├─ RECOVERYING → 继续轮询
        ├─ SUCCESS → 恢复成功
        └→ FAILED → 恢复失败
    → 超时处理: 3分钟超时
    → 恢复期间: SPICE断连后重启重连
```

**关键组件**:
- `adesk-agent`: 快照管理器和VDC通信
- `VDC`: 快照操作执行和状态管理
- `adesk-spicec`: 恢复期间连接状态管理

---

### 24. 网络探测处理流程

```
客户端(Debian瘦客户端):
  会话前网络探测:
    adesk-agent::启动网络检测
    → 连接VDC 443端口(3秒超时) → 检查连通性
    → NetDetect::Init()/GetNetStatus() → 返回NetStatus/NvBarNetStatus
    → 结果写入配置

  会话内网络探测:
    adesk-spicec::NetDetect/NetRecord → 检测网络连接状态
    → 测量延迟/抖动 → 缓存结果 → 通知UI
    → 定期发送NetStatusLog到adesk-agent → 转发VDC
    → IP变更检测 → 延迟异常且IP变更 → onIpChanged回调

  IP冲突检测:
    adesk-ipconflict::启动
    → 发送ARP探测/IPv6 NS探测包 → 监听响应
    → 检测到冲突 → 写入/run/adesk/ipconflict标记文件
    → adesk-ec读取并显示告警

  以太网监控:
    adesk-ethwatch::监控以太网接口状态变化
    → 网络恢复 → 通知adesk-agent重连VDC
```

**关键组件**:
- `adesk-spicec::NetDetect/NetRecord`: 会话内网络探测
- `adesk-agent`: VDC连通性检查
- `adesk-ipconflict`: IP冲突检测(ARP/IPv6 ND)
- `adesk-ethwatch`: 以太网接口状态监控
- `NetStatusLog`: 网络状态日志数据结构

---

### 25. Aspace(UDM)登录流程

```
客户端(Debian瘦客户端):
  UDM场景检测: adesk-agent::检测UDM环境
    → 用户选择不同VDC资源 → 需切换VDC
    → /por/get_auth_code.csp → 获取auth_code(UDM)
    → 发送access_key + auth_code到VDC /por/udm_sso_auth.csp
    → 成功 → 保存TWFID → VDC登录完成
    → sendRequestkeepAlive() → /por/udm_keepalive.csp → 定期保活
    → tryConnVdcAddress() → ping lan_ip/wan_ip → VDC地址可达性
    → VDC切换后: 清除旧会话 → 建立新VDC会话
```

**关键组件**:
- `adesk-agent`: UDM设备状态管理
- `VDC /por/udm_sso_auth.csp`: UDM SSO认证接口
- `/por/udm_keepalive.csp`: UDM保活接口
- `TWFID`: VDC会话凭证

---

### 26. 视频重定向流程

```
服务端(Windows MMR):
  SRAPMMRFilter → DirectShow过滤器 → 拦截标准视频播放
  ChromeMMRFilter → 拦截Chrome视频渲染
    → mmr_channel(FSM状态机) → 共享内存IPC → DVC Host → 转发到客户端
  mmr_service → MMR服务初始化/清理

客户端(Debian瘦客户端):
  adesk-spicec::dvc_mmr::接收MMR数据
    → libmmr::多媒体重定向动态库处理
    → libmmr_backend_player::MMR后端播放器解码渲染
    → ffmpeg解码 → 本地播放
    → 停止: MMR通道关闭 → 释放播放器资源
```

**关键组件**:
- `SRAPMMRFilter/ChromeMMRFilter`: Windows端DirectShow过滤器
- `mmr_channel`: MMR动态虚拟通道(FSM状态机)
- `adesk-spicec::dvc_mmr`: 客户端MMR通道
- `libmmr/libmmr_backend_player`: MMR解码播放库
- `ffmpeg`: 音视频解码

---

### 27. H5视频重定向流程

```
客户端(Debian瘦客户端):
  adesk-spicec::dvc_h5_redirct::接收H5重定向请求
    → H5redirect类::H5视频重定向处理
        ├─ H5redirect::start_h5browser() → 启动H5浏览器
        ├─ H5redirect::process_label_new_url() → 处理新URL标签
        ├─ H5redirect::send_heart_beat() → 发送心跳保活
        └─ H5redirect::process_label_visible_regions() → 处理可见区域标签
    → H5RedirectHeartBeatChecker → 心跳超时检测
    → dvc_proxy_request通道::libproxyRequest::H5代理请求
    → 代理H5应用网络请求
    → H5视频位置和尺寸更新

服务端(Windows):
  VDBrowserRedir → 浏览器重定向DLL
    → BrowserRedirProtocol → DVC协议(URL/region/active/hide/close/heartbeat/fullscreen/zoom/proxy_data)
    → RedirChromeService → Chrome服务
    → RedirWebsocket → WebSocket代理
    → pres_proxy::H5视频重定向代理
    → VDBase::SetClientH5RedirCap()/GetClientH5RedirCap() → H5重定向能力设置
```

**关键组件**:
- `adesk-spicec::dvc_h5_redirct/dvc_proxy_request`: 客户端H5重定向通道
- `H5redirect`: H5视频重定向类(start_h5browser/process_label_new_url/send_heart_beat/process_label_visible_regions)
- `H5RedirectHeartBeatChecker`: H5心跳超时检测
- `libproxyRequest`: H5代理请求动态库
- `VDBrowserRedir/BrowserRedirProtocol`: Windows端浏览器重定向
- `RedirChromeService/RedirWebsocket`: Chrome服务和WebSocket代理

---

### 28. 网页重定向流程

```
客户端(Debian瘦客户端):
  adesk-spicec::dvc_proxy_request::接收网页重定向请求
    → libproxyRequest::代理HTTP请求
    → 本地浏览器/WebView加载URL
    → 返回渲染结果到虚拟机

服务端(Windows):
  VDBrowserRedir::浏览器重定向模块
    → BrowserRedirProtocol → 控制消息(URL/region/active/hide/close)
    → RedirChromeService → Chrome浏览器服务管理
    → RedirWebsocket → WebSocket代理连接
    → RedirAudioSession → 浏览器音频会话重定向
    → RedirVolMonitor → 卷变化监控
```

**关键组件**:
- `adesk-spicec::dvc_proxy_request`: 客户端网页代理通道
- `libproxyRequest`: 代理请求动态库
- `VDBrowserRedir`: Windows端浏览器重定向模块
- `RedirChromeService/RedirWebsocket`: Chrome服务和WebSocket代理

---

### 29. 极域广播(Redu)流程

```
VDC下发广播命令 → adesk-agent::接收广播配置
    → adesk-agent::redu_agent_start() → 启动极域代理(redu/include/api/redu.h)
    → adesk-agent::reduoff_session_open() → 打开极域离线会话(agent.c)

客户端在线模式(Debian瘦客户端):
  adesk-spicec::DvcRedu::接收SPICE DVC通道广播视频/音频流
    → libredu::极域离线模式动态库处理
    → 解码渲染视频流(JPEG/H.264)
    → adesk-redu::离线极域进程(无网络时启动)

  课程调度广播:
    VDC下发课程切换命令 → adesk-agent通知adesk-spicec
    → REDU_VDESK_SHUTDOWN/SHUTDOWN_NOW/RESTART → 倒计时对话框
    → 广播视频/音频渲染

客户端离线模式:
  adesk-redu::连接RTP/组播广播服务器
    → 解码渲染
    → 最多5次自动重试
    → 停止广播: 关闭连接
    → adesk-agent::reduoff_session_close() → 关闭极域离线会话(agent.c)
    → adesk-agent::redu_agent_stop() → 停止极域代理

服务端(Windows):
  VDEdu::EduAssistService → 教育辅助服务
  VDEdu::EduComn::AudioCapture → 教育音频捕获
  EduDataChannel/EduMsgChannel → 教育数据/消息通道
```

**关键组件**:
- `adesk-spicec::DvcRedu`: 客户端极域DVC通道
- `adesk-agent::redu_agent_start()/redu_agent_stop()`: 极域代理启停(redu/include/api/redu.h)
- `adesk-agent::reduoff_session_open()/reduoff_session_close()`: 极域离线会话管理(agent.c)
- `libredu`: 极域离线模式动态库
- `adesk-redu`: 离线极域可执行程序
- `VDEdu/EduAssistService`: Windows端教育辅助服务
- `EduDataChannel/EduMsgChannel`: 教育数据/消息通道

---

### 30. 课程表切换流程

```
VDC下发课程切换命令:
  adesk-agent::接收VDC课程命令
    → 映射命令到广播:
        ├─ 课程切换 → REDU_VDESK_CHANGE
        ├─ 关机VM → REDU_VDESK_SHUTDOWN
        ├─ 重启VM → REDU_VDESK_RESTART
        └→ 立即关机 → REDU_VDESK_SHUTDOWN_NOW
    → 通知adesk-spicec处理课程切换
    → 倒计时对话框(首次提示/下次提示/最后提示/强制关机)
    → 断开当前会话 → 连接新课表资源

服务端(Windows):
  EduRcShutDownInfo → 教育课程资源关机信息
  VDEdu::EduAssistService → 教育辅助服务
  VDEdu::EduComn::AudioCapture → 教育音频捕获
```

**关键组件**:
- `adesk-agent`: VDC课程命令路由
- `adesk-spicec`: 课程切换处理和会话管理
- `EduRcShutDownInfo`: 教育关机信息
- `VDEdu/EduAssistService`: 教育辅助服务

---

### 31. 双网切换流程

```
客户端(Debian瘦客户端):
  adesk-ethwatch::监控以太网接口状态变化
    → 网络状态变更事件
    → adesk-agent::检测网络变更
        ├─ check_network_enable() → 检查网络使能状态
        ├─ conf_re_init_network() → 重新初始化网络配置(conf.h)
        ├─ 断网: 断开所有会话 → 等待网络恢复
        └→ 恢复: 重新连接VDC → 恢复会话

  硬件网络开关:
    读取硬件开关状态(sys/class/switch/sxf-lan-switch/state)
    → 判断是否发生网络变更
    → 通知adesk-agent → 关闭旧连接 → 建立新网络连接

  adesk-common/adesk-lanswitch-frontend:
    Qt4网络切换界面 → 有线/无线网络切换
    → 网络配置变更 → 通知adesk-agent

  adesk-ipconflict:
    IP冲突检测 → 防止双网IP冲突
```

**关键组件**:
- `adesk-ethwatch`: 以太网接口状态监控
- `adesk-agent`: 网络切换处理和VDC重连
- `adesk-agent::check_network_enable()`: 网络使能状态检查
- `adesk-agent::conf_re_init_network()`: 网络配置重新初始化(conf.h)
- `adesk-lanswitch-frontend`: 网络切换界面(Qt4)
- `adesk-ipconflict`: IP冲突检测

---

### 32. ROM升级更新流程

```
客户端(Debian瘦客户端):
  版本检查:
    adesk-agent::接收VDC版本通知
    → 检查当前ROM版本 → 比较VDC下发版本
    → 需要更新 → 通知用户

  系统更新:
    adesk-update/adesk-update-frontend::系统更新(Qt4 GUI)
    → 检查更新源 → 下载升级包
    → 支持在线和离线升级
    → 安装升级包 → 重启系统

  TCAgent ROM更新:
    adesk-agent::TCCM_SETCONF → SetConfRequest(文件信息)
    → 处理文件传输 → 下载新版本
    → TCCM_FILE → FileRequest/FileReply → 文件分块传输
    → 安装升级包 → 重启Agent服务
```

**关键组件**:
- `adesk-agent`: VDC版本通知和文件传输
- `adesk-update/adesk-update-frontend`: 系统更新(Qt4 GUI)
- `TCCM_SETCONF/TCCM_FILE`: VDC配置下发和文件传输协议

---

### 33. AD代理业务网络数据流

```
客户端(Debian瘦客户端):
  SRAP连接模式 == AD代理 → libsrap-transport::AD代理模式
    → AD加密密钥: 多段密钥加密
    → 加密通信 → 通过AD代理连接虚拟机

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
- `libsrap-transport`: SRAP传输库，AD代理模式
- `CJoinADThread`: Windows端AD域加入
- `CVdcLogicHandler`: AD域命令处理
- `VDProxyWfp/VDProxyProvider`: AD网络代理驱动和服务
- `ProxyFilter/ProxyCredential`: 流量过滤和认证凭据

## 模块依赖关系图

```
┌─────────────────────────────────────────────────────────────────┐
│                      应用层 (Applications)                        │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────────────┐  │
│  │adesk     │  │adesk     │  │adesk     │  │   adesk          │  │
│  │-client   │  │-agent    │  │-monitor  │  │   -autotest      │  │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └──────────────────┘  │
└───────┼─────────────┼─────────────┼───────────────────────────────┘
        │             │             │
        ▼             ▼             ▼
┌───────────────────────────────────────────────────────────────────┐
│                    服务层 (Service Layer)                          │
│  ┌───────────────┐  ┌─────────────────┐  ┌─────────────────────┐  │
│  │ adesk-spicec  │  │ adesk-update    │  │   adesk-kao         │  │
│  │  ┌─────────┐  │  │                 │  │                     │  │
│  │  │显示通道 │  │  └─────────────────┘  └─────────────────────┘  │
│  │  │音频通道 │  │                                                   │
│  │  │USB通道  │  │                                                   │
│  │  │输入通道 │  │                                                   │
│  │  └─────────┘  │                                                   │
│  └───────────────┘                                                   │
└───────────────────────────────────────────────────────────────────┘
        │                   │                     │
        ▼                   ▼                     ▼
┌────────────────┐  ┌────────────────────────────────────────────────┐
│  adesk-common  │  │           外部依赖 (Dependencies)              │
│  ┌──────────┐  │  │  ┌──────────┐  ┌──────────┐  ┌───────────────┐│
│  │libsfutils│  │  │  │libusb    │  │OpenSSL   │  │   Qt5         ││
│  │log库     │  │  │  │libjpeg   │  │cJSON     │  │   tinyxml     ││
│  │认证库    │  │  │  │-turbo    │  │          │  │               ││
│  └──────────┘  │  │  └──────────┘  └──────────┘  └───────────────┘│
└────────────────┘  └────────────────────────────────────────────────┘
        │                                  │
        ▼                                  ▼
┌────────────────┐              ┌─────────────────────────────────────┐
│  adesk-base    │              │         系统层 (System)              │
│  ┌──────────┐  │              │  ┌──────────┐  ┌────────────────┐  │
│  │Cgroup配置│  │              │  │Debian OS │  │ X11/Openbox   │  │
│  │窗口管理  │  │              │  │systemd   │  │ PulseAudio     │  │
│  │系统配置  │  │              │  └──────────┘  └────────────────┘  │
│  └──────────┘  │              └─────────────────────────────────────┘
└────────────────┘
```

## 日志文件

### 日志格式说明
spicec/spicec.log日志格式:"时间 级别 [pid:tid] [源码文件:行号:函数名] 日志内容"

例如：
"2026-04-10 14:12:29 INFO  [4781:4789] [red_client.cpp:1010:RedClient::setup_sdxn] sdx init sdx-net"
日志时间是"2026-04-10 14:12:29", INFO是日志级别，4781是进程id，4789是线程id，RedClient::setup_sdxn是函数名称，"red_client.cpp:1010"表示red_client.cpp文件的1010行打印的日志,日志内容是"sdx init sdx-net"

user.log日志格式："时间 TAG 进程名称[pid]: 函数名称:源码文件:行号 日志内容"
例如:
"Dec 14 11:51:38 adesk adesk-agent[637]: readline:util.c:333: recvn finish, no data recv"
日志时间是今年的"Dec 14 11:51:38", adesk是TAG，adesk-agent是进程名称，637是进程id，readline是函数名称，"util.c:333"表示util.c文件的333行打印的日志，日志内容是"recvn finish, no data recv"

### 关键日志文件
| 客户端日志 | tcagent日志 | sbc会话日志 | 虚拟桌面会话日志 | sbc2会话日志 | 工作站（pc纳管）会话日志 | 内核日志 | 系统日志 | 升级日志 |
|---------|---------|---------|---------|---------|-------------|-------------|-------------|-------------|
| system.log | system.log | 无 | spicec.log | 无 | 无 | kern.log | system.log | adesk-update.log |

### 日志目录结构

```
.
└── var
    └── log
        ├── 2026-04-14.tar.gz
        ├── adesk-update.log
        ├── apt
        │   ├── eipp.log.xz
        │   ├── history.log
        │   ├── history.log.*.gz
        │   ├── term.log
        │   ├── term.log.*.gz
        ├── auth.log # 系统登录认证日志
        ├── auth.log.1
        ├── boot.log    # 启动日志
        ├── boot.log.*  # boot.log文件备份
        ├── btmp
        ├── btmp.1
        ├── bugreport # 进程奔溃相关对堆栈目录
        ├── camera_clnt.log # 高拍仪优化的日志
        ├── clean_os_vendor.log
        ├── daemon.log
        ├── daemon.log.1
        ├── debug
        ├── debug.1
        ├── displaylink # displaylink 手写屏相关日志
        ├── displaylink-base-install-log.txt
        ├── dpkg.log  # dpkg 安装日志
        ├── dpkg.log.1 # dpkg.log日志备份
        ├── edid
        │   └── sys
        │       └── devices
        │           └── pci0000:00
        │               └── 0000:00:02.0
        │                   └── drm
        │                       └── card0
        │                           ├── card0-HDMI-A-1
        │                           │   └── edid  # HDMI 显示器的edid数据
        │                           └── card0-HDMI-A-2
        │                               └── edid # HDMI 显示器的edid数据
        ├── fontconfig.log
        ├── kern.log # 内核日志
        ├── kern.log.1.gz
        ├── kmsg   # kmsg 打印的内核日志
        ├── lastlog
        ├── lightdm
        │   ├── lightdm.log
        │   ├── lightdm.log.old
        │   ├── x-0.log
        │   └── x-0.log.old
        ├── lost+found
        ├── messages
        ├── messages.1.gz
        ├── moreSysMessage
        ├── NetStatus
        │   ├── 2026-04-10 # 网络延时上报数据
        ├── private
        ├── spicec
        │   └── spicec.log # spices （独享桌面）的日志
        ├── syslog
        ├── syslog.1
        ├── system.log  # 系统日志、adesk-ec日志
        ├── themeLog
        ├── user.log   # adesk日志
        ├── user.log.1 # user.log文件备份
        ├── wtmp
        ├── Xorg.0.log  # Xorg 日志
        └── Xorg.0.log.old
```

**关键流程日志实锚点（VDI 5.9.6R1 源码 + 真实样本核对）**

> 来源：《Debian 瘦终端关键日志与异常日志说明》，结合源码与真实样本日志生成，版本 **VDI 5.9.6R1**。
> 日志采集目录 `/var/log/`（下文文件路径均相对于该目录）。
>
> **证据分级**：`⭐` = 该日志串已在样本日志中**逐字命中**，可作为"日志中看到"引用；
> 未标 `⭐` 者依据源码 `MSG()/LOG_*()` 与函数定位，**本样本未采集到**（DEBUG 级被过滤或未触发），
> 只能说"按代码应当出现"，需回日志核实。
>
> **时间可信度**：日志时间戳受 VDC 时间同步影响（`set time:` 会改写终端时间），跨机比对前先确认时间戳来源；
> 同一进程内先按 PID 过滤再排序，否则多进程日志交错会误判时序。
>
> **资源范围**：debian 瘦终端**仅支持独享桌面**（hedc/mix264），**不支持 sbc1/sbc2 远程应用 / pc 工作站**
> （不启用 SDX 协议）。`sdx-net` 是通用 TCP/UDP 通信库（含断线重连），tgs/spice 初始化也会调用，
> **与 sbc2 远程应用协议无关**——看到 sdx-net 日志不要据此推断"用了 sbc2"。

### 正常流程（13 条链路）

#### 1.1 SSH 登录后相关服务重启（vdi-ssh 拉起）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| SSH 登陆后相关服务重启 | adesk agent 被停止 | `... is stopping...` | system.log | ⭐`main.c`。agent 进程收到停止信号 |
| SSH 登陆后相关服务重启 | adesk agent 被拉起 | `... is starting...` | system.log | ⭐`main.c`。agent 进程重新启动入口 |
| SSH 登陆后相关服务重启 | systemd 拉起 agent | `Started adesk agent` | system.log | ⭐systemd unit 启动成功 |
| SSH 登陆后相关服务重启 | systemd 停止 agent | `Stopped adesk agent` | system.log | ⭐systemd unit 停止成功 |

#### 1.2 VDI 客户端启动（deskpro 主入口）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| VDI 客户端启动 | NetworkManager/desktop 加载 | `desktop 桌面程序` | system.log | 桌面环境加载 |
| VDI 客户端启动 | 开机脚本拉起 ec/agent | `ads` 相关 systemd 单元 | boot.log.* | 开机启动项确认 |
| VDI 客户端启动 | agent 核心初始化完成 | `redu_agent_start success.` | system.log | ⭐`sess.c`。agent 瘦终端通道初始化成功，其后开始与 VDC 建立会话 |
| VDI 客户端启动 | agent 采集终端指纹 | `adesk-getsn info sn:... model:... ver:... iface:...` | system.log | ⭐`sess.c`。上报 VDC 的设备指纹（SN/型号/版本/网卡） |
| VDI 客户端启动 | 创建代理节点 | `create adesk-ec` | system.log | ⭐`nodemain.js:106`。ec 主进程拉起 node 侧服务 |
| VDI 客户端启动 | ec 本地 socket 监听 | `adesk-ec socket server on listening` | system.log | ⭐`node_main/nodemain.js:120`。ec 与 spicec/bar 通信的本地 socket 就绪 |

#### 1.3 VDI 客户端连接 VDC（adesk-agent 会话建立）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 连接 VDC | agent 发起连接 | `connect to vdc on ...` | system.log | ⭐`adesk-agent/src/agent.c`。agent 连接成功 VDC 地址 |
| 连接 VDC | 连接失败 | `sess_open failed` | system.log | ⭐`agent.c`。连接 VDC 失败（见 2.2） |
| 连接 VDC | 接收 hello 应答 | `hello rep: ...` | system.log | ⭐`sess.c`。与 VDC 完成握手应答 |
| 连接 VDC | 上报硬件信息判定 | `vdc is need to report hareware info` | system.log | ⭐均为条件日志：VDC 要求上报硬件信息 |
| 连接 VDC | IPv6 能力协商 | `support ipv6` | system.log | ⭐`sess.c`。协商 IPv6 支持 |
| 连接 VDC | 时间同步 | `set time: <秒>` | system.log | ⭐`sess.c`。接收 VDC 下发的标准时间并设置 |
| 连接 VDC | 请求配置 | `sess_send_getconf_req` | system.log | ⭐`sess.c`。向 VDC 请求终端配置 |
| 连接 VDC | 登录上报 | `send logon` / `recv logon` | system.log | `sess.c`。登录请求/应答（DEBUG 级，样本未采到） |
| 连接 VDC | 心跳维持 | `TCCM_HEARTBEAT` | system.log | `sess.c`。周期性心跳，缺失即视为断链 |

#### 1.4 VDI 客户端查询桌面并启动 SPICE（ec → spicec）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 查询桌面 | 导航栏切换/拉起会话列表 | `getAllRcList` | system.log | ⭐`login.js:4232 / ui.js:2868`。ec 拉取该账号可接入的桌面列表 |
| 查询桌面 | 请求虚拟桌面 | `queryVDesktop` | system.log | 触发桌面查询 |
| 查询桌面 | 查询桌面成功 | `queryVDesktop success.`  | system.log | ⭐`ui.js:2715`。ec 查询虚拟桌面成功，随后将结果透传给 spicec |
| 查询桌面 | 查询桌面配置 | `query vm config state successed: ...` | system.log | ⭐`ui.js:2068`。获取虚拟机配置 |
| 查询桌面 | 记录 spicec 使用的 vmid | `spicecVmid, ...` | system.log | ⭐`ui.js:2151/2154`。ec 记录的 `vmid`，用于拉起 spicec |
| 查询桌面 | 结果回传 spicec | `sendResultToSpicec` | system.log | ⭐`ui.js:2731~2755`。ec 通过本地 socket 把桌面结果回传给 spicec |
| 启动 SPICE | spicec 主流程开始 | `starting 0.12.5` | spicec/spicec.log | ⭐`application.cpp`。spicec 客户端主体初始化 |
| 启动 SPICE | 客户端类型 | `rctype: WORKSTATION` | spicec/spicec.log | ⭐`application.cpp`。瘦终端（WORKSTATION）模式 |
| 启动 SPICE | 初始化显示器 | `id 0 screen 0 depth 24, size (1920x1200), position (0x0)` | spicec/spicec.log | ⭐`application.cpp`。本地屏幕分辨率/位深 |
| 启动 SPICE | 全屏/导航栏/消息循环 | `set_full_screen: 1` → `lunch_navbar` → `app->run` | spicec/spicec.log | ⭐`application.cpp`。进入本地主循环 |
| 启动 SPICE | 本地 socket 监听 | `init local socket success` | spicec/spicec.log | ⭐`application.cpp`。spicec 监听本地 socket，等待 ec 透传 |
| 启动 SPICE | 读取显示器配置 | `read monitor config: primary_monitor ...` | spicec/spicec.log | ⭐`application.cpp`。读取主/副显示器映射 |
| 启动 SPICE | 锁定分辨率 | `is_lock_resolution` | spicec/spicec.log | ⭐`application.cpp`。是否锁定分辨率策略 |

#### 1.5 SPICE 通道建立（客户端 → 虚拟机）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| SPICE 连接 | SDX 日志初始化 | `setup_sdx_log ...` | spicec/spicec.log | ⭐`application.cpp`。SDX 传输日志落盘 |
| SPICE 连接 | 初始化 SDX 网络 | `sdx init sdx-net` | spicec/spicec.log | ⭐`red_client.cpp`。初始化接入网络（SDX） |
| SPICE 连接 | 强制 SDX 模式 | `force sdx mode` | spicec/spicec.log | ⭐`red_peer.cpp`。强制走 SDX 代理通道 |
| SPICE 连接 | 加载 VDC 地址/会话 Id | `LoadSvpnAddressAndSessId ...` | spicec/spicec.log | ⭐`application.cpp`。从 ec 透传的数据中加载 VDC 地址与会话标识 |
| SPICE 连接 | 发起连接 | `begin connect, host: ...  link mode: sdx net, ...` | spicec/spicec.log | ⭐`red_peer.cpp`。开始连接 peer，host 为 hex 编码的目标地址 |
| SPICE 连接 | 连接超时配置 | `begin connect timeout:1000` | spicec/spicec.log | ⭐`red_peer.cpp`。单次连接超时 1000ms |
| SPICE 连接 | 主通道初始化 | `main channel 1-0 init` | spicec/spicec.log | ⭐`red_channel`。主通道初始化（一条会话对应 1-0） |
| SPICE 连接 | 主通道工作线程 | `channel main 1-0 start work main thread` | spicec/spicec.log | ⭐`red_channel`。主通道工作线程启动，通道真正承载数据 |
| SPICE 连接 | 断链状态置位 | `channel main 1-0 get Exception` | spicec/spicec.log | ⭐`red_channel`。通道异常（连接中断时出现，见 2.4） |
| SPICE 连接 | 未连上时 ping 被跳过 | `no ping to server because not CONNECTED_STATE` | spicec/spicec.log | ⭐`red_client.cpp`。**连接未建立或已断开**时触发，属警告 |

#### 1.6 显示 / 分辨率 / 显示器映射

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 显示 | 虚拟显示器名映射为真实输出 | `VIRTUAL_MONITOR_NAME1=VGA1, REAL_MONITOR_NAME1=HDMI-1 ...` | system.log | ⭐`adesk-xrandr-virtual`。虚拟机期望的显示器名 `VGA1/HDMI1/DVI-1-0` 映射到物理输出 `HDMI-1/HDMI-2/DVI-I-1-1` |
| 显示 | 锁定显示器配置锁 | `flock /var/lock/config_monitor.lock success` | spicec/spicec.log | ⭐`MonitorLock`。读取显示器配置前加锁，避免并发改写 |
| 显示 | 加载显示器配置 | `read_monitor_conf` | spicec/spicec.log | `application.cpp`。加载显示器配置文件（本样本未命中，依源码定位） |

#### 1.7 断连与重连（Session 保活/自愈）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 断连重连 | 断链广播 | `connection2svr_break` | system.log | ⭐`spicec/x11/platform.cpp:3821`、`adesk-bar-src/adeskbar.cpp:48`。spicec/bar 广播"与服务器断开"，通知各模块进入重连 |
| 断连重连 | 重连窗口弹出 | `reconnecting windows is showing` | spicec/spicec.log | `red_client`。显示"正在重连"浮层 |
| 断连重连 | 客户端推重连事件 | `spice client push ReConnectEvent` | spicec/spicec.log | ⭐`application.cpp`。spicec 内部触发重连事件 |
| 断连重连 | 重连超时上限 | `The reconnection operation has already taken the maximum time, reconnect failed, exited` | spicec/spicec.log | ⭐`application.cpp`。重连超过上限，判定失败（见 2.5） |
| 断连重连 | 重连成功关窗 | `close reconnecting windows` | spicec/spicec.log | ⭐`application.cpp`。重连成功，关闭重连浮层 |
| 断连重连 | 退出窗口 | `hide_and_abort` | spicec/spicec.log | ⭐`application.cpp`。静默退出（重连失败/用户主动断开时） |

#### 1.8 水印

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 水印 | 读取水印配置 | `no watermark. watermark_settings[<val>]` | spicec/spicec.log | ⭐`application.cpp`。`watermark_settings` 未包含 `DISPLAY_WATERMARK` 位即不显示水印；含 `MASK_VDC_TIME/MASK_GUEST_IP/MASK_GUEST_MAC` 时按位渲染对应要素 |

#### 1.9 网络检测（时延/抖动）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 网络检测 | agent 下发检测参数 | `netdetect_parm_sync:{...latency_threshold_srap/jitter_threshold_srap...}` | system.log | ⭐`sess.c`。agent 从 VDC 同步网络检测阈值 |
| 网络检测 | bar 同步检测参数 | `AdeskbarSyncNetDetectParms: jsonString:{...}` | system.log | ⭐`adesk-bar-src/adeskbar.cpp:221`。bar 侧接收并同步检测参数 |
| 网络检测 | 检测结果落盘 | `NetStatus/<date>` 内容 | NetStatus/<date> | 网络质量检测结果（供时延/抖动类问题分析） |

#### 1.10 版本检查 / 升级（adesk-update）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 客户端升级 | 查询升级地址 | adesk-update 主流程日志 | adesk-update.log | 按 `adesk-update` 前缀行跟踪 |
| 客户端升级 | 校验/下载更新 | adesk-update 下载/校验记录 | adesk-update.log | 升级失败时关注 4xx/超时/校验失败 |

#### 1.11 USB 重定向

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| USB 重定向 | USB 服务 socket 就绪 | `vdi_client_usb_service.sock` 监听 | system.log | `adesk-agent`/ec 提供 USB 重定向本地 socket |
| USB 重定向 | USB 服务重复监听告警 | `create adesk-ec1111 socket server error, {"code":"EADDRINUSE",...,"address":"/run/adesk/agent/vdi_client_usb_service.sock"}` | system.log | ⭐`systemcall.js:2618`。已存在实例在监听时出现，多为 ec 重启与旧进程竞争 |
| USB 重定向 | USB 白/黑名单初始化 | `init_usbacc_blacklist` / `init_usb_int_normal_list` / `init_same_model_printer_list` / `init_bulk_cache_list` | spicec/spicec.log | `application.cpp`。spicec 加载 USB 重定向名单 |

#### 1.12 主题 / 桌面环境

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 主题恢复 | 开始恢复主题 | `[start] recover adesk theme type: <type>` | themeLog | ⭐`adesk-agent` TCCM_THEMEINFO。开始应用 VDC 下发主题 |
| 主题恢复 | 恢复成功 | `[end]recover adesk theme success` | themeLog | ⭐恢复主题成功（每段以时间戳分隔） |

#### 1.13 关机 / 退出

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 关机/退出 | bar 强制结束 spicec | `sendKillSigToSpicec: ... Force exit ...` | system.log | ⭐`adesk-bar-src/adeskbar.cpp:2810`。bar 强杀 spicec |
| 关机/退出 | spicec 反初始化 | `deconstruction started` → `uninit DvcManager` → `deconstruction finished` | spicec/spicec.log | ⭐`application.cpp`。通道/DVC/管理器依次销毁 |
| 关机/退出 | 主通道退出 | `channel main 1-0 quit, QUIT_ACTION` | spicec/spicec.log | ⭐`red_channel`。主通道正常退出 |

---

### 异常日志

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 连接 VDC | 连接 VDC 失败 | `sess_open failed` | system.log | ⭐`agent.c`。连接 VDC 地址失败：网络不通/端口被拦/地址错误 |
| 连接 VDC | 连接无响应 | `connect is in progress, but select timeout` | system.log | 连接中 select 超时，通常为链路可达但 VDC 未响应 |
| 连接 VDC | 连接错误 | `getsockopt ok, but socket error` | system.log | TCP 建连后取错误，常见 RST/被中间设备重置 |
| SPICE 连接 | 连不上 peer | `connect to peer, host: <hex> failed.` | spicec/spicec.log | ⭐`red_peer.cpp`。连接虚拟机 peer 失败（SDX 未起/代理链路不通） |
| SPICE 连接 | 连接超时 | `connect to server timeout` | spicec/spicec.log | ⭐`red_peer`。连接虚拟机超时（>1000ms 未建立） |
| SPICE 连接 | 未处于连接态 | `no ping to server because not CONNECTED_STATE` | spicec/spicec.log | ⭐`red_client.cpp`。稀疏上报，代表当前不在已连接态，需结合前后文判断是启动前期还是断链 |
| SPICE 连接 | 通道异常 | `channel main 1-0 get Exception` | spicec/spicec.log | ⭐`red_channel`。主通道出错（对端关闭/网络中断） |
| 断连重连 | 重连达上限 | `The reconnection operation has already taken the maximum time, reconnect failed, exited` | spicec/spicec.log | ⭐`application.cpp`。重连彻底失败并退出，用户侧表现为回到桌面/黑屏 |
| 断连重连 | 重连时 SDX 未初始化 | `sdxn not inited` | spicec/spicec.log | ⭐`red_peer`。重连时发现 SDX 未初始化，可能退化为重连失败 |
| 断连重连 | 隐藏并中止 | `spicec hide_and_abort` | spicec/spicec.log | ⭐`application.cpp`。异常路径退出，与上条同段出现 |
| 配置读取 | 配置键缺失 | `conf_get_int: can not find key ...` | spicec/spicec.log | ⭐`conf_get_int`。读取配置项不存在，可能导致后续策略缺失/默认值 |
| USB 重定向 | USB 服务端口占用 | `operateUsbDriver, {"code":"EADDRINUSE",...,"address":"/run/adesk/agent/vdi_client_usb_service.sock"}` | system.log | ⭐`systemcall.js`。USB 服务 socket 被占用，USB 重定向可能异常 |
| 网络检测 | lanswitch 进程缺失 | `adesk-lanswitch: 未找到进程` | system.log | ⭐`systemcall.js:48`。调用 `adesk-lanswitch` 时未找到进程（stderr），影响 VLAN/网段切换类功能 |
| 网络检测 | 断链广播 | `connection2svr_break` | system.log | ⭐`platform.cpp`/`adeskbar.cpp`。与服务器断开，触发全局重连 |
| 显示器 | 显示器配置被并发占用 | `flock /var/lock/config_monitor.lock` 失败 | spicec/spicec.log | `MonitorLock`。配置锁竞争失败，显示器配置读取/改写可能遗漏 |

---

### 排查要点（结合工作流）

1. **先定端再定层**：瘦终端故障先看 `system.log` 中 `adesk-agent` 是否 `connect to vdc on`、`redu_agent_start success`，再看 `spicec/log` 的 `begin connect`/`connect to peer ... failed`。`agent` 连不上 VDC 属"接入层"，`spicec` 连不上虚拟机属"会话层"。
2. **ec 与 spicec 是两个进程**：`queryVDesktop success./sendResultToSpicec` 属 ec；`starting 0.12.5` 属 spicec。若 ec 有结果但 spicec 无 `starting`，问题在拉起环节（`spicecVmid`/本地 socket）。
3. **断链类**：`connection2svr_break` 为起点，重连失败看 `The reconnection operation ... maximum time` 与 `sdxn not inited`。
4. **同一 PID 内排序**：`system.log` 混入多进程，分析某一进程时先按 PID 过滤（如 `adesk-agent[1029161]`），再按时间排序。
5. **时间可信度**：`set time:` 说明终端时间由 VDC 下发修正，跨机比对前先确认时间戳来源。

> 本文件由真实样本日志、VDI 5.9.6R1 源码、业务工作流与知识库 `client-platform-debian.md` 交叉核对生成；⭐ 标注项已在样本中逐字命中。

### 附录 A：关键文件速查（进程 ↔ 文件）

| 日志文件 | 产出进程 | 说明 |
|---------|---------|------|
| `system.log` | rsyslog 汇总（`adesk-agent / adesk-ec / adesk-bar / adesk-ipconflict / adesk-xrandr-virtual / adesk-monitor` 等） | **最核心**。桌面进程的 journal、`adesk-*` 各组件 stdout 均汇入此文件 |
| `spicec/spicec.log` | `adesk-spicec`（瘦终端侧的 SPICE 客户端） | 连接/重连/显示/USB/水印等会话层关键日志，格式 `LEVEL [pid:tid] [file:line:Func] msg` |
| `adesk-update.log` | `adesk-update` | 客户端/组件版本检查与升级 |
| `themeLog` | `adesk-agent`（TCCM_THEMEINFO 处理） | 主题恢复记录，每次成功恢复一段 |
| `boot.log.*` / `syslog` | systemd / rsyslog | 开机启动项、服务拉起（`system.log` 为 syslog 过滤后产物，二者存在重复） |
| `lightdm/lightdm.log` | lightdm | 桌面会话/登录会话拉起 |
| `Xorg.0.log` | Xorg | 虚拟显示器、分辨率与输出（与 `adesk-xrandr-virtual` 配套） |
| `NetStatus/<date>` | `adesk-agent` 网络检测 | 网络质量/时延抖动检测结果 |
| `adesk-agent.log` / `adesk-agent.logs/*` | `adesk-agent` | agent 自身滚动日志（与 `system.log` 中 `adesk-agent` 段一致，含更多历史） |

---


## 技术栈概览

| 技术领域 | 使用技术 |
|---------|---------|
| 远程桌面协议 | SPICE 0.12.5 |
| 视频编解码 | H.264 (libva/ffmpeg), MJPEG, MIX264 |
| 音频处理 | PulseAudio |
| USB重定向 | usbredir, libusb, libuvc |
| 智能卡重定向 | libcacard |
| 3D渲染 | OpenGL, libsgax |
| GUI框架 | Qt (部分模块) |
| 系统接口 | X11, systemd, DBus |
| 加密通信 | OpenSSL, RC4 |
| XML解析 | tinyxml, mxml |
| JSON解析 | cJSON, rapidjson |
| 认证协议 | LDAP, AD, 证书, UKey(SKF) |

## 核心功能详解

### 1. 远程桌面显示
- **模块**: adesk-spicec (spice-0.12.5)
- **功能**: 接收远程桌面图像流，解码并渲染到本地窗口
- **支持编码**: MJPEG、GLZ、H.264 (mix264)
- **特性**: 分辨率自适应、多显示器支持、全屏模式
- **关键库**: libyuv, libmix264clnt, libs264, OpenGL

### 2. USB重定向
- **模块**: adesk-spicec/usbredir-0.7
- **功能**: 将本地USB设备重定向到虚拟机
- **支持设备**: USB存储设备、扫描仪、打印机等
- **特性**: 支持扫描仪压缩传输、Bulk传输优化
- **依赖**: libusb-1.0.19

### 3. 音频处理
- **模块**: adesk-spicec/spice-0.12.5
- **功能**: 音频播放和录制重定向
- **音频系统**: PulseAudio
- **配置文件**: `etc/adesk/sound_template1-*.conf`, `etc/adesk/pulse_*.conf`

### 4. 客户端通信
- **模块**: adesk-client
- **协议**: 自定义VDI协议（基于SSL/TLS）
- **功能**: 会话管理、资源请求、虚拟机电源操作
- **加密**: RC4对称加密、TLS握手

### 5. 会话管理
- **模块**: adesk-agent
- **功能**: 本地会话管理、USB监控、定时任务
- **特性**: 网络数据记录、RingBuffer缓冲、文件锁
- **协议**: Unix Socket通信

### 6. 显示器配置
- **模块**: adesk-common
- **配置**: 多平台虚拟显示器配置
- **支持平台**: RK3568、N5105、Kylin、UOS、GX420等
- **配置文件**: `etc/adesk/virtual_monitor_*.conf`

## 技术栈

### 编程语言
- **C语言**: 核心模块、SPICE客户端、USB重定向
- **C++**: 部分工具库、Qt界面组件
- **Shell**: 构建脚本、系统配置脚本
- **Makefile/CMake**: 构建系统

### 核心框架和库
- **SPICE**: spice-0.12.5（远程桌面协议）
- **Qt5**: UI框架（用于工具栏、状态栏等）
- **OpenSSL**: 加密通信、RC4加密
- **cJSON**: JSON解析库
- **tinyxml**: XML解析库
- **libusb**: USB设备访问（libusb-1.0.19）

### 图形和多媒体
- **libjpeg-turbo**: JPEG编解码（v1.4.1）
- **libyuv**: YUV格式转换
- **libmix264clnt**: H.264解码客户端
- **libs264**: S264编解码库
- **OpenGL**: 图形渲染
- **PulseAudio**: 音频服务

### 系统组件
- **Debian**: 基础操作系统（Debian 8/9/10/11）
- **systemd**: 服务管理
- **Openbox**: 窗口管理器
- **X11**: 图形显示服务器
- **Cgroup**: 资源限制

### 构建工具
- **Make**: 构建工具
- **CMake**: 部分模块构建
- **dpkg-deb**: DEB包打包
- **autotools**: 部分第三方库构建

### 第三方依赖
- **usbredir**: USB重定向库（v0.7）
- **jemalloc**: 内存分配器（v5.3.0）
- **libuvc**: USB视频设备库
- **libcameraclnt**: 摄像头客户端库

