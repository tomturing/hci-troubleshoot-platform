# linux客户端平台知识库

## 项目简介
VDI Linux通用客户端是深信服桌面虚拟化（VDI）产品的Linux平台客户端，采用 SPICE/NGS/RDP 协议实现独享桌面、sbc2远程应用、sbc1远程应用连接。项目采用 C/C++ 开发，包含多个独立的进程模块，通过 IPC（进程间通信）和 Socket 协作完成远程桌面功能。

## **linux客户端注意事项**
- VDI5.9.6版本开始支持sbc2远程应用
- 支持的linux系统有ubuntu、kylin、uos、debian、centos，其它linux系统不支持
- VDI5.9.8版本开始支持sdxc客户端
- VDI5.9.8版本开始支持usbmagic
- 不支持串口设备映射和并口设备映射，但支持使用usb转串口接头，让串口设备和并口设备走usb映射

## 模块列表

| 模块名称 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|--------|---------|
| vdi_local_client | VDI5.9.8之前版本（不含VDI5.9.8）支持，VDI本地客户端UI主程序，提供登录界面、资源列表、用户设置等图形界面功能 | `<终端代码路径>/src/vdi_local_client` | vdi_login_client.log |
| vdi_client | VDI5.9.8之前版本（不含VDI5.9.8）支持，VDI客户端核心模块，管理与VDC的通信、会话管理、消息处理等核心功能 | `<终端代码路径>/src/vdi_client` | vdi_client.log |
| vdi_session | SPICE远程桌面会话模块，基于SPICE协议实现独享桌面连接，包含图像渲染、音频、剪贴板等功能 | `<终端代码路径>/src/vdi_session` | vdi_session.log |
| rapp_session | FreeRDP远程应用会话模块，基于RDP协议实现远程应用(SBC)连接 | `<终端代码路径>/src/rapp_session` | rapp_session.log |
| vdi_super_agent | VDI5.9.8之前版本（不含VDI5.9.8）支持，超级代理模块，以root权限运行的后台服务程序，执行需要管理员权限的操作 | `<终端代码路径>/src/vdi_super_agent` | vdi_super_agent.log |
| vdi_webui_agent | VDI5.9.8之前版本（不含VDI5.9.8）支持，WebUI代理模块，提供HTTP服务，与浏览器、云岫平台、atrust对接，支持免认证登录、认证信息管理 | `<终端代码路径>/src/vdi_webui_agent` | vdi_webui_agent.log |
| vdi_bar | 导航栏模块，提供会话期间的悬浮导航条，包含关闭、最小化、网络状态、USB管理等功能按钮 | `<终端代码路径>/src/vdi_bar` | vdi_bar.log |
| vdi_tray | 系统托盘模块，提供系统托盘图标，管理资源列表、快捷方式、个人设置、历史消息等菜单 | `<终端代码路径>/src/vdi_tray` | vdi_tray.log |
| vdi_update | VDI5.9.8之前版本（不含VDI5.9.8）支持，自动升级模块，支持客户端自动下载和安装升级包，显示升级进度条 | `<终端代码路径>/src/vdi_update` | vdi_update.log |
| vdi_shortcut | 快捷方式管理模块，创建和管理VDI资源桌面快捷方式 | `<终端代码路径>/src/vdi_shortcut` | vdi_shortcut.log |
| vdi_usbip | VDI5.9.8之前版本（不含VDI5.9.8）支持，USB设备映射模块，基于USBIP协议实现本地USB设备重定向到虚拟机 | `<终端代码路径>/src/vdi_usbip` | usbip.log |
| vdi_usbmagic | VDI5.9.8之前版本（不含VDI5.9.8）支持，USB设备管理模块，提供USB设备管理界面，支持设备的映射、解映射和冲突检测 | `<终端代码路径>/src/vdi_usbmagic` | usbmagicd.log |
| sbc_taskbar | SBC任务栏模块，提供远程应用(SBC)会话期间的Linux任务栏图标 | `<终端代码路径>/src/sbc_taskbar` | sbc_taskbar.log |
| sbc_widget_mgr | SBC窗口管理模块，管理远程应用的系统托盘图标和任务栏窗口 | `<终端代码路径>/src/sbc_widget_mgr` | sbc_widget_mgr.log |
| vdi_tool | VDI工具集模块，包含性能测试工具、配置读写工具等辅助工具 | `<终端代码路径>/src/vdi_tool` | vdi_tool.log |
| vdi_test | VDI测试模块，包含sbc_widget_mgr的测试用例 | `<终端代码路径>/src/vdi_test` | - |
| vdi_libs | VDI公共库模块，包含事件处理库、基础库、工具库等公共依赖 | `<终端代码路径>/src/vdi_libs` | - |
| vdi_third_part | 第三方依赖模块，包含boost、curl、openssl、rttr等第三方库 | `<终端代码路径>/src/vdi_third_part` | - |
| rapp_shell | 远程应用Shell模块，提供远程应用的Shell环境支持 | `<终端代码路径>/src/rapp_shell` | - |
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



## 功能表

### 核心功能模块

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 会话管理 | vdi_client | 管理VDI会话的生命周期，包括创建、销毁、查询会话信息，支持多会话并发 | vdi_session, rapp_session |
| Agent通信服务 | vdi_client | 与VDC建立socket连接，处理心跳、配置下发、资源信息等消息 | vdi_webui_agent |
| 远程桌面连接 | vdi_session (spice) | 基于SPICE协议连接独享桌面虚拟机，接收并渲染桌面图像 | libjpeg-turbo, libyuv |
| 远程应用连接 | rapp_session (FreeRDP) | 基于RDP协议连接Windows远程应用，支持RDS和WinServer SBC场景 | FreeRDP |
| 导航栏 | vdi_bar | 提供虚拟机会话期间的悬浮导航条，包含关闭、最小化、网络状态、USB管理等功能按钮 | vdi_session, vdi_client |
| 系统托盘 | vdi_tray | 提供系统托盘图标，管理资源列表、快捷方式、个人设置、历史消息等菜单 | vdi_client |
| 自动升级 | vdi_update | 支持客户端自动下载和安装升级包，显示升级进度条 | vdi_client |
| 快捷方式管理 | vdi_shortcut | 创建和管理VDI资源桌面快捷方式 | vdi_client |
| USB设备映射 | vdi_usbip | 基于USBIP协议实现本地USB设备重定向到虚拟机 | usbredir |
| USB设备重定向 | vdi_usbmagic | 提供USB设备管理界面，支持设备的映射、解映射和冲突检测 | vdi_usbip |
| WebUI代理 | vdi_webui_agent | 提供HTTP服务，与浏览器、云岫平台、atrust对接，并支持免认证登录、认证信息管理 | vdi_client |
| SBC任务栏 | sbc_taskbar | 提供远程应用(SBC)会话期间的Linux任务栏图标 | sbc_widget_mgr |
| SBC窗口管理 | sbc_widget_mgr | 管理远程应用的系统托盘图标和任务栏窗口 | sbc_taskbar, rapp_session |
| 免认证管理 | vdi_webui_agent | 管理免认证登录信息，保存认证数据到配置文件 | vdc服务 |
| 特权操作执行 | vdi_super_agent | 以root权限执行需要管理员权限的操作，如创建快捷方式、执行Shell命令等 | 无 |

### 远程桌面(SPICE)功能详情

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 桌面图像渲染 | vdi_session/spice | 支持多种图像解码器(JPEG/MJPEG/ZLIB/GLZ)，实现高效的桌面图像渲染 | libjpeg-turbo |
| 音频播放 | vdi_session/spice | 接收并播放虚拟机传来的音频流，支持PulseAudio/ALSA/OSS后端 | PulseAudio/ALSA |
| 音频录制 | vdi_session/spice | 将本地麦克风音频发送到虚拟机 | PulseAudio/ALSA |
| 输入设备同步 | vdi_session/spice | 将本地键盘鼠标输入同步到虚拟机 | 无 |
| 剪贴板同步 | vdi_session/spice | 实现本地与虚拟机之间的剪贴板内容同步 | librvlclip |
| 分辨率同步 | vdi_session/spice | 接收虚拟机分辨率变化通知，调整本地窗口大小 | X11/XRandR |
| 多显示器支持 | vdi_session/spice | 支持多显示器配置，可指定会话显示在特定屏幕 | X11/XRandR |
| USB重定向 | vdi_session/spice | 将本地USB设备重定向到虚拟机，支持存储/打印机/智能卡等 | usbredir |
| 网络状态检测 | vdi_session/spice | 检测网络延迟和丢包率，在导航栏显示网络质量 | 无 |
| 快照恢复 | vdi_session/spice | 支持虚拟机快照列表查询和快照恢复功能 | VMP服务 |
| 自助服务 | vdi_session/spice | 打开自助服务系统Web页面 | 浏览器 |
| 文件传输 | vdi_session/spice | 支持本地与虚拟机之间的文件拖拽传输 | librvlclip |
| 打印机重定向 | vdi_session/spice | 将本地打印机映射到虚拟机，支持CUPS打印系统 | CUPS |
| 智能卡重定向 | vdi_session/spice | 支持智能卡设备重定向到虚拟机 | 无 |
| 摄像头重定向 | vdi_session/libuvc | 支持本地摄像头重定向到虚拟机 | libuvc |

### 远程应用(FreeRDP)功能详情

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 远程应用启动 | rapp_session | 启动Windows远程应用程序，支持命令行参数传递 | FreeRDP |
| 窗口管理 | rapp_session | 管理远程应用窗口，支持移动、缩放、最小化、最大化 | X11 |
| 剪贴板同步 | rapp_session/cliprdr | 实现本地与远程应用之间的剪贴板同步 | FreeRDP |
| 磁盘映射 | rapp_session/drive | 将本地目录映射为远程应用的网络驱动器 | FreeRDP |
| 打印机重定向 | rapp_session/printer | 将本地打印机映射到远程应用会话 | FreeRDP/CUPS |
| 音频播放 | rapp_session/rdpsnd | 播放远程应用的音频输出 | PulseAudio/ALSA |
| 音频输入 | rapp_session/audin | 将本地麦克风输入发送到远程应用 | PulseAudio/ALSA |
| 显示器同步 | rapp_session/disp | 同步远程应用的显示器信息 | X11 |
| 视频重定向 | rapp_session/video | 支持远程应用的摄像头视频重定向 | 无 |
| USB重定向 | rapp_session/urbdrc | 支持USB设备重定向到远程应用会话 | libusb |
| 远程应用图标 | rapp_session | 在本地创建远程应用快捷方式图标 | 无 |
| 多显示器支持 | rapp_session | 支持远程应用窗口在多显示器间移动 | X11 |
| 会话管理 | rapp_session | 管理远程应用会话状态，支持断开重连 | FreeRDP |

### 通道(Channel)功能详情

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 音频输入通道 | channels/audin | 音频输入通道，支持麦克风数据传输 | PulseAudio/ALSA/OSS |
| 音频输出通道 | channels/rdpsnd | 音频输出通道，支持音频播放 | PulseAudio/ALSA/OSS |
| 剪贴板通道 | channels/cliprdr | 剪贴板数据同步通道 | FreeRDP |
| 显示通道 | channels/disp | 显示器信息同步通道 | X11 |
| 动态虚拟通道 | channels/drdynvc | 动态虚拟通道管理，支持运行时创建通道 | FreeRDP |
| 磁盘通道 | channels/drive | 磁盘映射通道，支持本地目录映射 | FreeRDP |
| 回显通道 | channels/echo | 心跳保活通道，用于连接状态检测 | 无 |
| 几何通道 | channels/geometry | 窗口几何信息同步通道 | X11 |
| 并口通道 | channels/parallel | 并口设备重定向通道 | 无 |
| 打印机通道 | channels/printer | 打印机重定向通道 | CUPS |
| 远程应用通道 | channels/rail | 远程应用集成通道，支持Seamless窗口 | FreeRDP |
| 设备重定向通道 | channels/rdpdr | 设备重定向通道，支持多种设备类型 | FreeRDP |
| 触摸输入通道 | channels/rdpei | 增强触摸输入通道，支持多点触控 | 无 |
| 图形通道 | channels/rdpgfx | RDP图形管道，支持高效图形传输 | FreeRDP |
| 远程桌面通道 | channels/remdesk | 远程桌面协助通道 | FreeRDP |
| 智能卡通道 | channels/smartcard | 智能卡设备重定向通道 | 无 |
| 串口通道 | channels/serial | 串口设备重定向通道 | 无 |
| 多媒体流通道 | channels/tsmf | 多媒体流传输通道，支持视频音频流 | FFmpeg/GStreamer |
| SSH代理通道 | channels/sshagent | SSH代理通道，支持SSH密钥转发 | 无 |
| USB重定向通道 | channels/urbdrc | USB设备重定向通道 | libusb |
| 视频通道 | channels/video | 摄像头视频重定向通道 | 无 |

### 工具库功能详情

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 事件处理库 | vdi_libs/libevent | 提供事件驱动编程框架，支持网络和定时器事件 | 无 |
| 公共基础库 | vdi_libs/libecbase | 提供日志、线程、网络等基础功能封装 | 无 |
| HTTP客户端库 | vdi_libs/libecbase | 提供HTTP请求封装，支持GET/POST等操作 | libcurl |
| XML/JSON解析 | vdi_libs/libecbase | 提供XML和JSON数据解析功能 | 无 |
| VDI基础库 | vdi_libs/libvdibase | 提供VDI客户端通用数据类型和宏定义 | 无 |
| 视频编解码库 | vdi_session/libs264 | H.264视频编解码库，用于高效视频传输 | 无 |
| YUV图像处理 | vdi_session/libyuv | YUV格式图像转换和处理库 | 无 |
| USB协议库 | vdi_session/libusb | USB设备访问库，提供用户态USB操作接口 | 无 |
| 虚拟盒共享文件夹 | vdi_session/libvbsf | VirtualBox共享文件夹协议支持 | 无 |

### 用户界面功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 登录界面 | vdi_local_client | 提供用户登录界面，支持账号密码、短信验证码、令牌等多种认证方式 | Qt |
| 资源列表 | vdi_local_client | 显示可用的VDI资源列表，支持独享桌面和远程应用 | Qt |
| 用户设置 | vdi_local_client | 提供用户设置界面，支持修改密码、个人信息等 | Qt |
| 找回密码 | vdi_local_client | 提供找回密码功能，支持短信验证码方式 | Qt |
| 导航栏显示/隐藏 | vdi_bar | 鼠标悬停屏幕顶部自动显示导航栏，离开自动隐藏 | Qt |
| 网络状态显示 | vdi_bar | 显示网络延迟和信号强度，点击显示详细网络信息 | Qt |
| USB设备管理 | vdi_bar | 打开USB设备管理界面，显示设备列表和映射状态 | vdi_usbmagic |
| 资源切换 | vdi_bar | 在多个VDI资源之间快速切换 | vdi_client |
| 虚拟机控制 | vdi_bar | 提供虚拟机重启、关机、重置等操作按钮 | VDC/VMP |
| 全屏/窗口切换 | vdi_bar | 切换桌面显示模式(全屏/窗口化) | Qt |
| 系统托盘菜单 | vdi_tray | 显示资源列表、设置、导出日志、退出等菜单项 | Qt |
| 进度条显示 | vdi_tray | 显示会话连接进度和状态提示 | Qt |
| 错误提示框 | vdi_tray | 显示连接失败、认证失败等错误提示 | Qt |
| 快捷方式管理 | vdi_tray | 创建、刷新、重置桌面快捷方式 | 无 |
| 个人设置 | vdi_tray | 打开个人设置Web页面 | 浏览器 |

### 认证功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 账号密码认证 | vdi_local_client | 支持用户名密码登录认证 | VDC服务 |
| 短信验证码认证 | vdi_local_client | 支持短信验证码方式登录 | 短信网关 |
| 动态令牌认证 | vdi_local_client | 支持TOTP动态令牌认证 | 无 |
| 硬件特征码认证 | vdi_local_client | 支持硬件特征码绑定认证 | 无 |
| UKey认证 | vdi_local_client/ukey_auth | 支持UKey硬件密钥认证 | UKey驱动 |
| 免认证登录 | vdi_webui_agent | 支持Web端免认证登录 | VDC服务 |
| 用户协议 | vdi_local_client | 显示用户协议并要求确认 | 无 |
| 弱密码检测 | vdi_local_client | 检测密码强度并提示 | 无 |

### 安全功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 认证信息加密 | vdi_webui_agent | 对认证密钥进行加密存储 | 无 |
| 会话超时检测 | vdi_client | 检测无输入超时，自动断开连接 | 无 |
| 密码保护退出 | vdi_bar | 可配置退出时需要输入密码确认 | 无 |
| USB黑白名单 | vdi_usbip | 支持USB设备黑白名单过滤 | 无 |


## 功能模块概览

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 会话管理 | vdi_client | 管理VDI/RAP/SBC会话的创建、连接、断开 | vdi_webui_agent |
| 托盘管理 | vdi_tray | 系统托盘图标管理，显示连接状态、消息通知 | vdi_client |
| Web API服务 | vdi_webui_agent | HTTP API服务，接收Web Portal的请求并转发 | vdi_client |
| 登录认证 | vdi_local_client | 用户登录界面，支持多种认证方式（密码、短信、令牌等） | vdi_webui_agent |
| 用户配置请求 | vdi_client | 认证成功后请求，请求用户相关的配置，访问conf.csp | 无 |
| 资源列表请求 | vdi_client | 认证成功后请求，请求用户相关的资源列表，访问rclist.csp | 无 |
| 资源策略请求 | vdi_client | 打开资源时，向vdc请求虚拟机的状态和策略，如果虚拟机是关机状态，会出发虚拟机开机，开机完成后，会返回虚拟机的策略 | 无 |

## 核心数据流

### 1. VDC连接建立流程

```
用户输入VDC地址 → vdi_local_client/logindialog.cpp:用户输入VDC IP/域名
    → localwebrequester.cpp:HTTP请求 /por/conf.csp 获取VDC配置
    → AdeskClient::ConnectSSLVpn():与VDC建立SSL连接
        ├─ 发送 client_hello TLS握手包 (AdeskClient.h:61-82)
        ├─ 接收 server_hello (AdeskClient.h:85-114)
        ├─ 发送 client_ack (AdeskClient.h:117-128)
        ├─ RC4密钥协商:基于用户密码+随机数生成RC4对称密钥
        └─ SSL连接建立成功，获取twfid会话ID
    → AdeskClient::UpdateTwfID():从响应Cookie中更新twfid
    → TimeQryService::定时心跳保活(TIMQ协议)
```

**关键组件**:
- `vdi_local_client`: Qt GUI客户端，登录界面、资源页面
- `AdeskClient`: VDC通信核心类，SSL连接、资源查询、电源操作
- `TimeQryService`: 会话心跳保活，定时向VDC发送TIMQ心跳
- `localwebrequester`: HTTP/HTTPS请求封装，与VDC Web接口通信
- `SvpnProtocol`: TIMQ心跳协议定义，4字节头部+消息体

---

### 2. 用户登录认证流程

```
用户点击登录 → logindialog.cpp:OnLoginClicked()
    → localwebrequester.cpp:POST /por/login_auth.csp 提交用户名/密码
        ├─ 密码RSA加密 (rsaencryptutility.cpp)
        ├─ 支持多种认证方式:
        │   ├─ 普通密码认证
        │   ├─ 短信认证 (smsauthdialog.cpp)
        │   ├─ 令牌认证 (tokenauthdialog.cpp)
        │   ├─ TOTP认证 (totpauthdialog.cpp)
        │   ├─ 硬件ID认证 (hardidauthdialog.cpp)
        │   └─ UKey证书认证 (ukey_auth/CertAuth.cpp, SkfAuth.cpp)
        └─ VDC返回认证结果+twfid
    → 认证成功 → AdeskClient::ConnectSSLVpn():建立SSL隧道
    → 认证失败 → 显示错误信息，允许重试
```

**关键组件**:
- `logindialog`: 登录对话框，支持多种认证方式
- `prelogindialog`: 预登录界面，获取VDC配置和认证策略
- `rsaencryptutility`: RSA加密工具，用于密码传输加密
- `ukey_auth/`: UKey/证书认证模块，支持SKF接口
- `localencryptutility`: 本地加密存储工具

---

### 3. 用户注销流程

```
用户点击注销 → AdeskClient::LogoutVDC()
    → SessionManager::NotifyCloseAllSession():通知关闭所有会话
        ├─ 向每个vdi_session进程发送SIGTERM信号
        └─ SessionManager::WaitAllSessionClosed():等待子进程退出
    → HTTP请求 /por/logout.csp:通知VDC注销
    → AdeskClient::ClearVDCInfo():清除VDC连接信息(twfid等)
    → AdeskClient::ClearSpicec():清理spice连接
    → TimeQryService::SetTimeQryUpdate(false):停止心跳
    → InputWatch::Stop():停止输入监控
    → 回到登录界面
```

**关键组件**:
- `AdeskClient::LogoutVDC`: 注销主入口
- `SessionManager`: 会话管理器，管理所有vdi_session/rapp_session子进程
- `TimeQryService`: 停止TIMQ心跳
- `InputWatch`: 停止输入设备监控

---

### 4. 访问虚拟机（独享桌面）资源流程

```
用户选择资源 → resourcepage.cpp:用户点击独享桌面资源
    → vdi_session进程启动 (通过fork+execv)
    → AdeskClient::VDesktopQuery(resid, needStart):查询资源
        ├─ 构建VDI消息: CM_QUERY_RES(0xF101) + vdi_msg_query_res
        ├─ SSL封装发送 → VDC(vdictrl)处理
        ├─ VDC返回虚拟桌面状态信息(XML)
        └─ AdeskClient::ParseResourceInfo():解析XML资源配置
            ├─ 提取: spice_host, spice_port, spice_pwd, ticket
            ├─ 提取: 分辨率、显卡类型(2D/3D)、磁盘映射权限
            └─ 存入mRcVdMap[resId]
    → vdi_session/spice-0.12.5/application.cpp:启动spice客户端
        ├─ 解析命令行参数: --host, --port, --password, --ticket
        ├─ Application::connect():建立与spice-server的连接
        ├─ spice_client_channel_connect():建立main通道
        └─ 启动各子通道(显示/输入/音频/USB等)
```

**关键组件**:
- `AdeskClient::VDesktopQuery`: 通过VDI协议查询虚拟机资源信息
- `AdeskClient::VDesktopQueryLoop`: 轮询查询资源状态(等待VM启动)
- `AdeskClient::ParseResourceInfo`: 解析VDC返回的XML资源配置
- `vdi_session/spice-0.12.5/application.cpp`: spice客户端入口
- `vdi_type.h`: 资源状态定义(RES_STATE_*)

---

### 5. 音频播放流程

```
VM内音频输出 → spice-server/sound.cpp:SND_CHANNEL_PLAYBACK
    ├─ VDAgent/RVLAgent/AudioSettings:捕获VM音频流
    ├─ spice_server:audio_data_push_in():接收PCM音频数据
    │   ├─ SpicePlaybackChannel:封装为SPICE_AUDIO_DATA消息
    │   └─ 通过音频通道发送到客户端
    └─ vdi-linux-client/spice-0.12.5/client/audio_channels.h
        ├─ PlaybackChannel::接收音频数据
        ├─ 解码PCM音频流(根据格式: S16/AC3等)
        ├─ PulseAudio/ALSA:播放音频
        └─ 音频同步:基于时间戳的播放速率控制
```

**关键组件**:
- `spice-server/sound.cpp`: 服务端音频通道，处理playback和record
- `SpicePlaybackChannel`: SPICE音频播放通道
- `vdi_session/audio_channels.h`: 客户端音频通道处理
- `RVLAgent/AudioSettings`: Windows端音频设置代理
- `PulseAudio`: Linux客户端音频输出

---

### 6. 音频录音流程

```
Linux客户端录音 → PulseAudio录音源
    → vdi_session/audio_channels.h:RecordChannel
        ├─ 捕获麦克风音频数据(PCM)
        ├─ 封装为SPICE_RECORD_DATA消息
        └─ 通过音频record通道发送到spice-server
    → spice-server/sound.cpp:SND_CHANNEL_RECORD
        ├─ SpiceRecordChannel:接收客户端录音数据
        └─ 转发到VM虚拟声卡
    → VDAgent/RVLAgent:注入到VM音频输入设备
```

**关键组件**:
- `SpiceRecordChannel`: SPICE音频录音通道
- `vdi_session/audio_channels.h`: 客户端录音通道
- `spice-server/sound.cpp`: 服务端录音处理
- `PulseAudio`: Linux客户端音频输入

---

### 7. 多显示器支持流程

```
VM多显示器配置变更 → QXL驱动通知spice-server
    → spice-server/display-channel.cpp:monitors_config更新
        ├─ red_dispatch_monitors_config():处理显示器配置
        ├─ 通知所有display_channel_client更新
        └─ 发送SPICE_MSG_DISPLAY_MONITORS_CONFIG到客户端
    → vdi_session/display_manager.cpp:DisplayManager
        ├─ 接收monitors_config消息
        ├─ 根据配置创建/调整多个Surface
        ├─ X11/XRandR:设置多显示器布局
        └─ 每个显示器独立渲染
    → vDesktopServ/VDDisplay:Windows端
        ├─ VDDisplayService:监控显示器变化
        ├─ SetPrimaryScreen:设置主显示器
        └─ QXL驱动:多显示器输出
```

**关键组件**:
- `spice-server/display-channel.cpp`: 多显示器配置分发
- `vdi_session/display_manager.cpp`: 客户端多显示器管理
- `VDDisplay/VDDisplayService`: Windows端显示服务
- `SetPrimaryScreen`: 主显示器设置工具
- `X11/XRandR`: Linux客户端多显示器配置

---

### 8. 2D虚拟机画面处理流程

```
VM 2D渲染 → QXL驱动提交绘图命令
    → spice-server/display-channel.cpp
        ├─ red_process_display():处理QXL命令
        ├─ red_drawable_add():添加到显示流水线
        ├─ dcc.cpp:DCC(DisplayChannelClient)编码发送
        │   ├─ 2D图像编码: SPICE_IMAGE_COMPRESS_OFF/LZ/GLZ
        │   ├─ 增量更新:只发送变化区域
        │   └─ 图像缓存:pixmap_cache减少重复传输
        └─ 发送SPICE_MSG_DISPLAY_DRAW/FLUSH到客户端
    → vdi_session/display_channel.cpp
        ├─ 接收2D绘图命令
        ├─ canvas.cpp:SW Canvas软件渲染
        │   ├─ 解码图像数据(LZ/GLZ/QUIC)
        │   ├─ 增量更新:合并到当前画面
        │   └─ X11/XRender:渲染到窗口Surface
        └─ 显示刷新
```

**关键组件**:
- `spice-server/display-channel.cpp`: 2D显示通道核心
- `spice-server/dcc.cpp`: DCC编码和发送控制
- `spice-server/image-encoders.cpp`: 图像编码器(LZ/GLZ/QUIC)
- `spice-server/pixmap-cache.cpp`: 像素缓存
- `vdi_session/display_channel.cpp`: 客户端2D显示处理
- `vdi_session/canvas.cpp`: SW Canvas软件渲染

---

### 9. 3D虚拟机画面处理流程

```
VM 3D渲染 → GPU驱动(VGPUProxy/TitanGPU)渲染帧
    → spice-server/srap/ 目录 (SRAP=SRAP远程应用协议,深信服扩展)
        ├─ srap_worker.cpp:SRAP工作线程处理3D帧
        │   ├─ 接收3D渲染帧(来自VM GPU)
        │   ├─ frc.cpp:FRC(帧率控制)动态调整帧率
        │   └─ 根据网络质量选择编码策略
        ├─ mix264_worker.cpp:H.264编码
        │   ├─ mix264_encoder.cpp:MIX264 H.264编码器
        │   ├─ mix264_fqp.cpp:帧级质量参数调整
        │   └─ 输出H.264码流
        ├─ srap_dcc.cpp:SRAP DCC通道控制
        │   ├─ 封装为SPICE_MSG_DISPLAY_STREAM_DATA
        │   └─ 通过显示通道发送
        ├─ hedc.cpp:HEDC(高效桌面编码)协议
        └─ channel_conf.cpp:通道配置(编码参数/码率控制)
    → vdi_session/libmix264clnt/:H.264客户端解码
        ├─ mix264client:H.264解码器
        ├─ 解码后YUV→RGB转换
        ├─ libs264/:S264辅助解码
        └─ OpenGL/VAAPI:硬件加速渲染
    → vdi_session/sdt/:SRAP显示传输层
        └─ srap_transport.cpp:SRAP传输层协议处理
```

**关键组件**:
- `spice-server/srap/srap_worker.cpp`: SRAP 3D帧处理工作线程
- `spice-server/srap/mix264_worker.cpp`: MIX264 H.264编码
- `spice-server/srap/frc.cpp`: 帧率控制
- `spice-server/srap/hedc.cpp`: HEDC高效桌面编码协议
- `vdi_session/libmix264clnt/`: H.264客户端解码库
- `vDesktopServ/VDGAX/`: Windows GPU代理
- `vDesktopServ/IOMG/`: I/O优化GPU请求
- `vDesktopServ/Drivers/VDGPUProxy/`: GPU代理驱动

---

### 10. 鼠标输入事件处理流程

```
Linux客户端鼠标事件 → X11 XInput捕获
    → vdi_session/spice-0.12.5/input_handler.cpp
        ├─ 捕获鼠标移动/点击/滚轮事件
        ├─ 坐标转换:窗口坐标→SPICE坐标
        └─ 封装为SPICE_MSGC_INPUTS_MOUSE_MOVE/_DOWN/_UP
    → spice-server/inputs-channel.cpp
        ├─ InputsChannel::handle_message():处理输入消息
        ├─ 转发到QXL驱动
        └─ 注入到VM输入设备
    → vDesktopServ/Drivers/SangforVMice/:Windows端虚拟鼠标驱动
        ├─ 接收鼠标事件
        └─ 注入到Windows输入子系统

    → 鼠标模式:
        ├─ 服务端鼠标:VM控制鼠标位置(高延迟场景)
        └─ 客户端鼠标:本地立即响应,定期同步(低延迟)
```

**关键组件**:
- `spice-server/inputs-channel.cpp`: 输入通道服务端
- `vdi_session/input_handler.cpp`: 客户端输入捕获
- `SangforVMice`: Windows虚拟鼠标驱动
- `cursor_channel.cpp`: 光标通道，处理光标形状和位置

---

### 11. 键盘输入事件处理流程

```
Linux客户端键盘事件 → X11 XKB捕获
    → vdi_session/spice-0.12.5/input_handler.cpp
        ├─ 捕获按键按下/释放事件
        ├─ KeySym→SPICE keycode转换
        └─ 封装为SPICE_MSGC_INPUTS_KEY_DOWN/_UP
    → spice-server/inputs-channel.cpp
        ├─ InputsChannel::handle_message():处理键盘消息
        ├─ 转发到QXL驱动
        └─ 注入到VM键盘设备
    → vDesktopServ/VDIME/:Windows端输入法管理
        ├─ SangforIME.cpp:深信服输入法桥接
        ├─ VDIMEInstall.cpp:IME安装
        └─ IMMInterface.cpp:输入法管理器接口

    → 输入法协同:
        ├─ 本地输入法模式:客户端输入法,提交文字
        ├─ 服务端输入法模式:VM输入法,发送键码
        └─ AdeskClient::SaveImeModeToConf():保存输入法配置
```

**关键组件**:
- `spice-server/inputs-channel.cpp`: 键盘通道服务端
- `vdi_session/input_handler.cpp`: 客户端键盘捕获
- `VDIME/SangforIME.cpp`: Windows输入法桥接
- `AdeskClient`: 输入法模式配置(本地/服务端)
- `dvc_ime.cpp`: IME设备通道(SPICE虚拟通道)

---

### 12. 主通道业务数据流

```
spice-server/main-channel.cpp:MainChannel
    ├─ 连接管理:
    │   ├─ SPICE_MSG_MAIN_INIT:初始化消息(通道列表/密码)
    │   ├─ SPICE_MSG_MAIN_CHANNELS_LIST:通道列表
    │   └─ SPICE_MSG_MAIN_AGENT_CONNECTED:VDAgent连接通知
    ├─ 网络状态检测:
    │   ├─ main_channel_client.cpp:网络延迟测量
    │   ├─ 网络等级切换(NET_STATE_LEVEL_0~3)
    │   └─ 根据网络质量调整编码策略
    ├─ VDAgent消息:
    │   ├─ SPICE_MSG_MAIN_AGENT_DATA:代理数据(剪贴板/显示器配置等)
    │   └─ agent-msg-filter.c:代理消息过滤
    ├─ 多媒体重定向:
    │   └─ SPICE_MSG_MAIN_MULTIMEDIA_TIME:多媒体时间同步
    └─ 自定义扩展(深信服):
        ├─ 水印相关:获取VDC时间用于水印
        ├─ 网络探测参数同步
        └─ 电源操作通知

vdi-linux-client/vdi_client/AdeskClient.cpp:
    ├─ 通过Unix Socket与vdi_session通信(JSON-RPC 2.0)
    ├─ VDI消息处理:InitLocalMsghandlerMap()注册消息处理函数
    ├─ 远程应用消息:REMOTEAPP_PACKET_HEADER协议("_@RemoteApp@")
    └─ VDI协议消息:ssl_header + vdi_header + 业务数据
```

**关键组件**:
- `spice-server/main-channel.cpp`: 主通道核心
- `spice-server/main-channel-client.cpp`: 主通道客户端管理
- `spice-server/agent-msg-filter.c`: VDAgent消息过滤
- `AdeskClient`: VDI业务通信核心
- `SfJsonRpc`: JSON-RPC 2.0消息构建/解析

---

### 13. 通道建立流程

```
spice客户端连接 → Application::connect()
    ├─ reds.cpp:reds_handle_new_client():接受客户端连接
    ├─ SPICE_MSG_MAIN_INIT:发送初始化消息
    │   └─ 包含:session_id, 通道能力列表, 代理令牌
    ├─ 客户端请求建立各通道:
    │   ├─ SPICE_CHANNEL_MAIN:主通道(TCP连接+认证)
    │   ├─ SPICE_CHANNEL_DISPLAY:显示通道
    │   │   ├─ 协商:编码能力(MJPEG/GLZ/H.264/AV1)
    │   │   ├─ 协商:显示能力(多显示器/流式传输)
    │   │   └─ display_channel.cpp:通道初始化
    │   ├─ SPICE_CHANNEL_INPUTS:输入通道
    │   │   └─ inputs_channel.cpp:注册键盘/鼠标处理器
    │   ├─ SPICE_CHANNEL_CURSOR:光标通道
    │   │   └─ cursor_channel.cpp:光标形状和位置同步
    │   ├─ SPICE_CHANNEL_PLAYBACK:音频播放通道
    │   ├─ SPICE_CHANNEL_RECORD:音频录音通道
    │   ├─ SPICE_CHANNEL_USBREDIR:USB重定向通道
    │   └─ SPICE_CHANNEL_SMARTCARD:智能卡通道
    ├─ SRAP扩展通道(深信服):
    │   ├─ HEDC通道:3D高效编码
    │   └─ 虚拟设备通道(DVC):
    │       ├─ dvc_ime:输入法通道
    │       ├─ dvc_printer:虚拟打印通道
    │       ├─ dvc_rvlclip:剪贴板通道
    │       ├─ dvc_rvldisk:磁盘映射通道
    │       ├─ dvc_rvlxdesk:桌面配置通道
    │       └─ dvc_rvlxshell:Shell配置通道
    └─ dvc_manager.cpp:虚拟设备通道管理器
```

**关键组件**:
- `spice-server/reds.cpp`: 连接和通道管理入口
- `spice-server/red-channel.cpp`: 通用通道基类
- `spice-server/red-channel-client.cpp`: 通道客户端管理
- `vdi_session/dvc_manager.cpp`: 虚拟设备通道管理
- `vdi_session/dvc_common.cpp`: DVC通用处理

---

### 14. 分辨率同步流程

```
VM分辨率变更 → QXL驱动通知
    → spice-server/display-channel.cpp
        ├─ red_dispatch_monitors_config():处理显示器配置
        ├─ 更新surface尺寸
        └─ SPICE_MSG_DISPLAY_MONITORS_CONFIG→客户端
    → vdi_session/display_manager.cpp
        ├─ 根据配置调整窗口大小
        ├─ X11/XRandR:设置客户端显示器分辨率
        └─ 如果全屏模式:匹配VM分辨率
    → 反向:客户端分辨率变更
        ├─ VDAgent检测客户端显示器配置
        ├─ 通过agent消息发送到VM
        └─ VM调整分辨率匹配客户端
    → vDesktopServ/VDDisplay/VDDisplayService:
        ├─ 监控Windows显示器变化
        └─ 通知spice-server更新
```

**关键组件**:
- `spice-server/display-channel.cpp`: 显示器配置处理
- `vdi_session/display_manager.cpp`: 客户端显示器管理
- `VDDisplay/VDDisplayService`: Windows端显示服务
- `VDAgent`: VM端代理，检测并同步分辨率

---

### 15. DPI同步流程

```
VM DPI变更 → VDAgent检测系统DPI设置
    → spice-server/main-channel.cpp:Agent消息
        ├─ SPICE_MSG_MAIN_AGENT_DATA:包含DPI信息
        ├─ VDI_MSG_AGENT_DISPLAY_CONFIG:DPI/缩放比例
        └─ 通过main通道agent数据发送到客户端
    → vdi_session/接收agent消息
        ├─ 解析DPI/缩放比例
        ├─ 调整客户端渲染缩放
        └─ 确保UI元素大小匹配
    → vDesktopServ/VDAgent:
        ├─ 检测Windows DPI设置变化
        └─ 发送DPI更新消息
```

**关键组件**:
- `VDAgent`: 检测和发送DPI变更
- `spice-server/agent-msg-filter.c`: Agent消息过滤和路由
- `vdi_session`: 客户端DPI适配

---

### 16. 会话水印刷新流程

```
VDC下发水印配置 → AdeskClient::HandlerGetVdcTime()
    ├─ vdi_session发送VIRTUAL_DESKTOP_VDC_TIME消息
    ├─ AdeskClient向VDC查询当前时间(HTTP)
    └─ 返回VDC时间给vdi_session用于水印时间戳
    → vdi_session/spice-0.12.5/水印渲染
        ├─ 在显示帧上叠加水印文字
        ├─ 水印内容:用户名+IP+时间戳
        ├─ 水印位置:半透明斜角覆盖
        └─ 定期刷新水印(时间戳变化)

    → spice-server端:
        ├─ srap/spice_conf.cpp:水印配置
        └─ srap_dcc.cpp:水印数据通道
```

**关键组件**:
- `AdeskClient::HandlerGetVdcTime`: 处理VDC时间查询(水印用)
- `vdi_session`: 水印渲染和叠加
- `spice-server/srap/spice_conf.cpp`: 水印配置
- `VDAgent`: Windows端水印信息收集

---

### 17. 单点登录（SSO）流程

```
UDM/Aspace SSO认证 → AdeskClient::AuthVDCByUDM()
    ├─ 输入:vdcAddr(UDM地址) + authCode(授权码) + accessKey
    ├─ HTTP请求: UDM_SSO_AUTH_URL("/por/udm_sso_auth.csp")
    │   ├─ 携带authCode和accessKey
    │   ├─ UDM验证授权码有效性
    │   └─ 返回twfid(会话ID)
    ├─ AdeskClient::UpdateTwfID():更新会话ID
    ├─ SSO超时: SSO_AUTH_TIMEOUT(60秒)
    └─ 后续流程与普通登录相同:ConnectSSLVpn→资源查询
    → vDesktopServ/VDsso/:Windows端SSO
        ├─ Windows凭据管理器集成
        ├─ 域用户自动登录
        └─ SSO凭据缓存和刷新
```

**关键组件**:
- `AdeskClient::AuthVDCByUDM`: UDM SSO认证入口
- `AdeskClient::UpdateTwfID`: 更新会话ID
- `VDsso/`: Windows端SSO组件
- `udmheartbeat.cpp`: UDM心跳保活

---

### 18. USB设备映射流程

```
USB设备插入 → Linux udev事件
    → vdi_usbmagic/usbmagicd:USB设备监控守护进程
        ├─ libusbmagic:USB设备枚举和策略匹配
        ├─ 根据USB策略决定是否重定向到VM
        └─ 通知vdi_client USB事件
    → AdeskClient::HandlerUSBMapEventReport():处理USB映射报告
    → UsbService:USB重定向服务
        ├─ UsbService::HandlerGetNeedMapDevice():获取需要映射的设备列表
        ├─ UsbService::HandlerUpdateUsbDeviceInfo():更新USB设备信息
        └─ 通知vdi_bar显示USB管理界面
    → USB重定向通道(SPICE_CHANNEL_USBREDIR):
        ├─ vdi_session/usbredir-0.7/:USB重定向协议库
        ├─ spice-server:创建USB重定向通道
        └─ spice-server→QEMU:USB设备直通到VM
    → vdi_usbip/:USB/IP协议(替代方案)
        ├─ usbipd:USB/IP服务端守护进程
        ├─ usbiptool:USB/IP命令行工具
        └─ libusbip:USB/IP协议库
    → vDesktopServ/VDAgent:Windows端
        └─ VDAgent通知VM内USB设备变更
```

**关键组件**:
- `vdi_usbmagic/usbmagicd`: USB设备监控和策略
- `UsbService`: USB重定向服务
- `vdi_session/usbredir-0.7/`: USB重定向协议库
- `vdi_usbip/`: USB/IP协议实现
- `spice-server`: USB重定向通道
- `vdi_bar`: USB管理UI界面

---

### 19. 高拍仪（Camera）优化流程

```
高拍仪设备接入 → uvc视频设备(dev/video*)
    → vdi_session/libuvc/:UVC摄像头客户端库
        ├─ 捕获高拍仪视频流
        ├─ libcameraclnt/:摄像头客户端
        ├─ 视频压缩:libyuv/:YUV格式转换和压缩
        └─ 通过DVC通道传输视频流到VM
    → spice-server:接收摄像头视频流
        ├─ 转发到VM虚拟USB摄像头设备
        └─ VDAgent:注入到Windows WFD/WDM
    → vDesktopServ/VDAgent:
        ├─ 检测高拍仪设备类型
        ├─ 优化:降低分辨率/帧率以减少带宽
        └─ 智能识别:文档扫描模式 vs 实时预览模式
```

**关键组件**:
- `vdi_session/libuvc/`: UVC摄像头客户端
- `vdi_session/libcameraclnt/`: 摄像头客户端
- `vdi_session/libyuv/`: YUV图像处理
- `VDAgent`: Windows端高拍仪代理

---

### 20. 虚拟机关闭电源处理流程

```
用户点击关机 → AdeskClient::VDesktopShutdown(resid)
    ├─ 构建VDI消息: CM_VM_POWER(0xF103) + vdi_msg_vm_power
    │   ├─ cmd = VM_OP_POWER_SHUTDOWN(3):优雅关机
    │   └─ resid + twfid
    ├─ SSL封装发送 → VDC
    ├─ VDC→虚拟化管理平台→VM:发送关机命令
    └─ 等待VM关闭
    → AdeskClient::VDesktopPowerOff(resid)
        └─ cmd = VM_OP_POWER_STOP(2):强制断电(备用)
    → vdi_session:检测到连接断开
        ├─ spice_client_disconnect():断开SPICE连接
        ├─ SessionManager::ClearSessionInfoByPid():清理会话
        └─ 通知UI更新资源状态
```

**关键组件**:
- `AdeskClient::VDesktopShutdown`: 优雅关机
- `AdeskClient::VDesktopPowerOff`: 强制断电
- `vdi_msg_vm_power`: 电源操作消息结构
- `SessionManager`: 会话清理
- `VDAgent`: Windows端协助关机(保存状态)

---

### 21. 虚拟机重启电源处理流程

```
用户点击重启 → AdeskClient::VDesktopReset(resid)
    ├─ 构建VDI消息: CM_VM_POWER(0xF103)
    │   └─ cmd = VM_OP_POWER_RESET(4):重启
    ├─ SSL封装发送 → VDC
    ├─ VDC→虚拟化管理平台→VM:发送重启命令
    └─ VM执行重启
    → vdi_session:检测连接断开→重连
        ├─ 等待VM启动(心跳检测)
        ├─ 重新建立SPICE连接
        └─ 恢复会话
```

**关键组件**:
- `AdeskClient::VDesktopReset`: 重启VM
- `VM_OP_POWER_RESET`: 重启操作码
- `vdi_session`: 自动重连机制

---

### 22. 还原快照处理流程

```
用户选择快照 → AdeskClient::SnatshotQuery(resid)
    ├─ 构建VDI消息: CMT_VM_SNATSHOP_INFO_REQ(0xF105)
    ├─ VDC返回快照列表(JSON)
    └─ AdeskClient::GetSnapshotQueryList():获取快照列表
    → 用户选择恢复 → AdeskClient::SnatshotRecover(resid, snatshot_id, cmd, snatshot_name)
        ├─ 构建消息: CMT_VM_RECOVER_SNATSHOP_REQ(0xF106)
        │   ├─ client_msg_vm_recover结构
        │   ├─ cmd: SNATSHOP_CMD_RECOVER(1)或SNATSHOP_CMD_TPL(0)
        │   └─ snatshot_id + snatshot_name
        ├─ VDC执行快照恢复
        └─ AdeskClient::SnatshotQueryStatus(resid)
            ├─ 轮询查询恢复状态: CMT_VM_QUERY_RECOVER_STAT(0xF107)
            ├─ client_msg_vm_recover_stat结构
            └─ CM_VM_RECOVER_SNATSHOP_RSP/CM_VM_RECOVER_STAT_RSP
    → 快照恢复完成 → VM重启 → vdi_session自动重连
```

**关键组件**:
- `AdeskClient::SnatshotQuery`: 查询快照列表
- `AdeskClient::SnatshotRecover`: 恢复快照
- `AdeskClient::SnatshotQueryStatus`: 查询恢复状态
- `client_msg_vm_recover`: 快照恢复请求结构
- `_snapshotNode`: 快照节点信息

---

### 23. 网络探测处理流程

```
网络质量检测 → vdi_session:网络延迟/丢包率监控
    → AdeskClient::HandlerNetDetectParmSync():处理网络探测参数同步
        ├─ vdi_session→vdi_client:网络探测参数
        ├─ vdi_client→vdi_bar:转发网络状态
        └─ vdi_bar:显示网络质量指示
    → spice-server/main-channel.cpp:网络等级检测
        ├─ main_channel_client.cpp:RTT测量
        │   ├─ 发送心跳包测量往返延迟
        │   ├─ 统计最近N个包的最大/最小延迟
        │   └─ 计算网络等级(NET_STATE_LEVEL_0~3)
        ├─ 网络等级切换:
        │   ├─ NET_STATE_LEVEL_0:优秀(延迟<50ms)
        │   ├─ NET_STATE_LEVEL_1:良好(50-100ms)
        │   ├─ NET_STATE_LEVEL_2:一般(100-200ms)
        │   └─ NET_STATE_LEVEL_3:差(>200ms)
        └─ 根据等级调整编码策略:
            ├─ 优秀:H.264高码率
            ├─ 良好:H.264中码率
            ├─ 一般:MJPEG/LZ压缩
            └─ 差:降低帧率+强压缩
```

**关键组件**:
- `AdeskClient::HandlerNetDetectParmSync`: 网络探测参数同步
- `spice-server/main-channel.cpp`: 网络等级检测
- `spice-server/srap/frc.cpp`: 帧率控制(根据网络调整)
- `vdi_bar`: 网络质量UI指示

---

### 24. Aspace（UDM）登录流程

```
用户从Aspace/UDM平台跳转 → vdi_local_client接收UDM认证
    → AdeskClient::AuthVDCByUDM(vdcAddr, authCode, accessKey)
        ├─ 构造HTTP请求: /por/udm_sso_auth.csp
        │   ├─ 参数:authCode(授权码), accessKey(访问密钥)
        │   └─ Cookie:包含UDM会话信息
        ├─ UDM验证authCode→返回VDC twfid
        ├─ AdeskClient::UpdateTwfID():保存twfid
        ├─ AdeskClient::SetCurVDCInfo():保存VDC信息(id, accessKey)
        └─ 自动进入资源页面(无需二次登录)
    → udmheartbeat.cpp:UDM心跳保活
        ├─ 定期发送心跳维持UDM会话
        └─ 超时处理:通知用户重新认证
    → 嵌套登录:EC_TIMEQRY_REQ_MSG_TYPE_NESTED_LOGIN(6)
        └─ 内部客户端(VM内VDI客户端)嵌套登录
```

**关键组件**:
- `AdeskClient::AuthVDCByUDM`: UDM SSO认证
- `AdeskClient::UpdateTwfID`: 更新会话ID
- `AdeskClient::SetCurVDCInfo`: 保存VDC信息
- `udmheartbeat.cpp`: UDM心跳保活
- `SvpnProtocol.h`: 嵌套登录协议扩展

---

### 25. VDC代理业务数据流

```
VDC代理(vdictrl) ↔ AdeskClient:VDI协议通信
    ├─ 协议栈:SSL Header(5B) + VDI Header(20B) + 业务数据
    │   ├─ ssl_header: 0x17 0x03 0x01 + 长度(2B)
    │   ├─ vdi_header: "VDI\0" + version + msgtype + flag + chk + msgid + dlen
    │   └─ RC4加密业务数据(基于用户密码生成的密钥)
    ├─ 消息类型:
    │   ├─ CM_QUERY_RES(0xF101):查询资源
    │   ├─ CM_VM_POWER(0xF103):电源操作
    │   ├─ CMT_VM_SNATSHOP_INFO_REQ(0xF105):快照查询
    │   ├─ CMT_VM_RECOVER_SNATSHOP_REQ(0xF106):快照恢复
    │   └─ CMT_VM_QUERY_RECOVER_STAT(0xF107):恢复状态
    ├─ 远程应用消息(独立协议):
    │   ├─ REMOTEAPP_PACKET_HEADER: "_@RemoteApp@" + msgtype + flag + chk + msgid + bufsize
    │   ├─ CMT_QUERY_RES_RAPP(0x1001):远程应用资源查询
    │   └─ CMT_LOGOUT_SBC_SESSION(0x1012):SBC会话注销
    └─ 心跳协议(TIMQ):
        ├─ TIMEQRY_MESSAGE_CLIENT: "TIMQ" + type + timestamp + session
        └─ TIMEQRY_MESSAGE_SERVER: "ACKQ" + type + timestamp + timeout + 流量信息 + 广播消息
```

**关键组件**:
- `AdeskClient`: VDC代理通信核心
- `vdi_header`: VDI协议头部
- `ssl_header`: SSL封装层
- `REMOTEAPP_PACKET_HEADER`: 远程应用消息头
- `RcParser`: RC4加密/解密
- `TimeQryService`: TIMQ心跳服务

---

### 26. AD代理业务网络数据流

```
AD域认证数据流:
    → vdi_local_client:用户输入域账号/密码
    → AdeskClient:通过VDC代理转发AD认证请求
        ├─ VDC→AD域控制器:LDAP/Kerberos认证
        └─ 返回域用户信息+权限
    → vDesktopServ/VDProxyProvider/:AD代理网络数据
        ├─ VDProxyProvider:代理Provider配置
        ├─ VDProxyWfp/WfpProxy.cpp:WFP(Windows Filtering Platform)网络过滤
        │   ├─ WfpDriver.cpp:WFP驱动层网络拦截
        │   ├─ WfpComon.cpp:WFP通用操作
        │   └─ wfpmem.cpp:WFP内存管理
        └─ 网络代理策略:
            ├─ 域用户网络流量重定向
            ├─ AD组策略下发
            └─ 网络访问控制列表
```

**关键组件**:
- `VDProxyProvider`: 代理Provider配置
- `VDProxyWfp/WfpProxy.cpp`: WFP网络代理
- `VDProxyWfp/WfpDriver.cpp`: WFP内核驱动
- `AdeskClient`: VDC代理转发AD认证
- `loginArgs.bind_domain/bind_user`: 域绑定信息

---

### 27. 升级更新流程

```
VDC下发升级通知 → AdeskClient::SendUpgradeMsg2Tray()
    ├─ 参数:vdcIp, port, eventId, rcId, accessKey
    ├─ 通过Unix Socket通知vdi_tray
    └─ vdi_tray:显示升级提示
    → vdi_update/:升级客户端
        ├─ 接收升级参数(VDC地址/端口/事件ID)
        ├─ 从VDC下载升级包(HTTP)
        ├─ 校验升级包完整性(MD5/SHA256)
        ├─ 执行升级(替换二进制文件)
        └─ 重启相关服务
    → AdeskClient::HandlerCancelUpgrade():取消升级
    → vDesktopServ/VDAgentUpdate/:Windows端升级
        ├─ VDAgentUpdate服务:定期检查更新
        └─ 下载并安装VDAgent更新
```

**关键组件**:
- `AdeskClient::SendUpgradeMsg2Tray`: 升级通知
- `vdi_update/`: Linux客户端升级模块
- `VDAgentUpdate/`: Windows端VDAgent升级服务
- `vdi_tray`: 托盘程序(显示升级提示)

---

### 28. 剪贴板同步流程

```
VM剪贴板变更 → VDAgent捕获剪贴板内容
    → spice-server/agent-msg-filter.c
        ├─ SPICE_MSG_MAIN_AGENT_DATA:剪贴板数据
        ├─ VD_AGENT_CLIPBOARD:剪贴板代理消息类型
        └─ 通过main通道agent数据发送
    → vdi_session/dvc_rvlclip.cpp:RVLClip虚拟通道(深信服扩展)
        ├─ 接收剪贴板数据
        ├─ 格式转换:Windows格式→Linux格式
        │   ├─ 文本:CF_TEXT→UTF-8
        │   ├─ 图片:CF_DIB→PNG/BMP
        │   └─ 文件:CF_HDROP→URI列表
        ├─ 写入X11剪贴板(Xt/CLIPBOARD)
        └─ 剪贴板审计:ClipAudit模块(安全合规)
    → 反向:Linux客户端复制→VM
        ├─ X11剪贴板选择事件
        ├─ dvc_rvlclip:封装为agent消息
        └─ 发送到VDAgent→写入VM剪贴板
    → vDesktopServ/RVLClip/:Windows端剪贴板
        ├─ RVLClip库:剪贴板重定向
        └─ ClipAudit:剪贴板审计(记录复制粘贴操作)
```

**关键组件**:
- `vdi_session/dvc_rvlclip.cpp`: 客户端剪贴板通道
- `spice-server/agent-msg-filter.c`: Agent消息路由
- `RVLClip/`: Windows端剪贴板重定向
- `ClipAudit`: 剪贴板安全审计

---

### 29. 磁盘映射流程

```
客户端磁盘映射 → AdeskClient::SetDiskMapRight():设置磁盘映射权限
    ├─ 权限:RW_ACCESS("7")/ONLY_READ_ACCESS("4")/NOT_ALLOW_SHARE_FLODER("0")
    └─ LOCALDISK_MAP_ENABLE/LOCALDISK_MAP_WR:映射标志
    → vdi_session/dvc_rvldisk.cpp:RVL Disk虚拟通道
        ├─ 接收磁盘映射配置
        ├─ dvc_rvldisk_proto.h:磁盘映射协议定义
        ├─ 挂载客户端目录到VM
        │   ├─ Linux:通过FUSE/9P/SMB协议
        │   └─ 映射路径:mHomePath, mDesktopPath
        └─ 文件操作代理:
            ├─ 文件列表/创建/删除/重命名
            ├─ 文件读/写(根据权限控制)
            └─ 目录遍历
    → vDesktopServ/ShareFolders/:Windows端磁盘映射
        ├─ SRAPDiskDrv:SRAP磁盘驱动(内核级)
        ├─ SRAPDiskNP:SRAP磁盘命名空间扩展
        ├─ SRAPDiskService:SRAP磁盘服务
        ├─ Comm:共享通信
        └─ Installer:驱动安装程序
```

**关键组件**:
- `vdi_session/dvc_rvldisk.cpp`: 客户端磁盘映射通道
- `dvc_rvldisk_proto.h`: 磁盘映射协议
- `ShareFolders/SRAPDiskDrv`: Windows端SRAP磁盘驱动
- `ShareFolders/SRAPDiskService`: 磁盘映射服务
- `AdeskClient::SetDiskMapRight`: 映射权限设置

---

### 30. 虚拟打印流程

```
VM打印任务 → VDAgent/PrinterProxyAgent拦截打印请求
    → vDesktopServ/PrinterProxyAgent/
        ├─ PrinterDvcChannel.cpp:打印设备通道
        │   ├─ 通过SPICE虚拟设备通道传输打印数据
        │   └─ IPrinterInterface.h:打印接口定义
        ├─ PrinterProxy.cpp:打印代理
        │   ├─ 拦截Windows打印假脱机
        │   ├─ EMF/XPS→PDF转换
        │   └─ 发送打印数据到客户端
        ├─ PrinterProxyManage.cpp:打印代理管理(打印机列表)
        ├─ ProxyJob.cpp:打印作业管理
        └─ rvlvprinter/:虚拟打印机驱动
            ├─ 安装虚拟打印机驱动到VM
            └─ 重定向打印输出到客户端
    → vdi_session/dvc_printer.cpp:客户端打印通道
        ├─ 接收打印数据
        ├─ 解析打印格式(EMF/PDF)
        └─ 调用本地打印系统(CUPS)打印
    → vDesktopServ/RemoteAppPrintConverter/:远程应用打印转换
        ├─ EMF→PDF转换
        └─ RemoteAppPrintUI:打印界面
```

**关键组件**:
- `PrinterProxyAgent/PrinterDvcChannel.cpp`: 打印设备通道
- `PrinterProxyAgent/PrinterProxy.cpp`: 打印代理
- `PrinterProxyManage.cpp`: 打印机管理
- `rvlvprinter/`: 虚拟打印机驱动
- `vdi_session/dvc_printer.cpp`: 客户端打印处理
- `RemoteAppPrintConverter/`: 打印格式转换

---

## 模块依赖关系图

```
┌───────────────────────┐        ┌─────────────────────────────┐
│  Web Portal(浏览器)   │         │   vdi_local_client         │
└───────────┼────────────┘       └───────────────┼─────────────┘
            │ HTTP                               │ tcp 
            ▼                                    ▼ 
┌───────────────────────────────────────────────────────────────────┐
│                      vdi_webui_agent                              │
│  ┌──────────┐  ┌──────────┐  ┌──────────────────┐               │
│  │WebServer │  │SocketServer│ │AuthService       │               │
│  └────┬─────┘  └────┬─────┘  └──────────────────┘               │
└───────┼─────────────┼───────────────────────────────────────────┘
        │             │
        ▼             ▼
┌───────────────────────────────────────────────────────────────────┐
│                         vdi_client                                 │
│  ┌───────────────┐  ┌─────────────────┐  ┌─────────────────────┐ │
│  │ServiceManager │  │ SessionManager  │  │   AgentService      │ │
│  └───────┬───────┘  └────────┬────────┘  └──────────┬──────────┘ │
└──────────┼───────────────────┼─────────────────────┼──────────────┘
           │                   │                     │
           ▼                   ▼                     ▼
┌────────────────┐  ┌────────────────────────────────────────────────┐
│   vdi_tray     │  │              vdi_session / rapp_session        │
│  ┌──────────┐  │  │  ┌──────────┐  ┌──────────┐  ┌───────────────┐  │
│  │SystemTray│  │  │  │ 显示通道  │  │ 输入通道  │  │   音频通道    │  │
│  └──────────┘  │  │  └──────────┘  └──────────┘  └───────────────┘  │
└────────────────┘  │  ┌──────────┐  ┌──────────┐  ┌───────────────┐  │
                    │  │ USB重定向 │  │ 剪切板    │  │   磁盘重定向  │  │
                    │  └──────────┘  └──────────┘  └───────────────┘  │
                    └────────────────────────────────────────────────┘
                            │                     │
                            ▼                     ▼
              ┌────────────────────────┐  ┌─────────────────────────┐
              │      vdi_usbmagic      │  │     sbc_taskbar         │
              │  ┌────────────────┐   │  │  ┌─────────────────────┐ │
              │  │USB重定向守护进程│   │  │  │任务栏窗口管理       │ │
              │  └────────────────┘   │  │  └─────────────────────┘ │
              └────────────────────────┘  └─────────────────────────┘
```



## 日志文件

### 日志格式说明
vdi_login_client.log、vdi_client.log、vdi_session.log日志文件的日志格式为："时间 级别[pid:tid] [源码文件名:行号] 日志内容"
例如：“2026-04-15 13:32:48.181[D][16541:16511][sangfordialogbase.cpp:68]:setupUI:setup tittlebar ui success.”
“2026-04-15 13:32:48.181” 是日志时间，D是日志级别，16541是进程号，16511是线程号，文件名为"sangfordialogbase.cpp"，86为文件的行号，日志内容是“setupUI:setup tittlebar ui success.”


### ### 关键日志文件
| 客户端日志 | tcagent日志 | sbc会话日志 | 虚拟桌面会话日志 | sbc2会话日志 | 工作站（pc纳管）会话日志 | 内核日志 | 系统日志 | 升级日志 | usb映射日志 |
|---------|---------|---------|---------|---------|-------------|-------------|-------------|-------------|-------------|-------------|
| vdi_client.log、vdi_login_client.log | vdi_super_agent.log、vdi_webui_agent.log | rapp_session.log | vdi_session.log | vdi_session.log | vdi_session.log | kern.log | system.log | vdi_update.log | libusbmagic_map_control.log、libusbmagic_redir.log、vdi_usbip.log、vdi_session.log |

### 日志目录结构

#### **VDI5.9.8之前版本（不含VDI5.9.8版本）**的客户端日志目录结构如下：
```
.
└── var
    └── log
        └── sangfor
            └── vdiclient
                ├── bugreport
                ├── depend_install
                │   └── install.log # 系统依赖包的日志
                ├── libusbmagic_map_control.log # usb映射控制模块日志
                ├── libusbmagic_redir.log # usb重定向模块日志
                ├── NetStatus
                │   └── 2026-04-09 # 网络延时数据，以日期命名
                ├── usbmagicd.log
                ├── vdi_client.bak.log # vdi_client.log备份文件
                ├── vdi_client.log # vdi 客户端日志
                ├── vdi-install.log # 安装的的日志
                ├── vdi_login_client.log # 登录客户端的日志文件
                ├── vdi_login_client.log.*.gz # vdi_login_client.log的备份文件压缩包
                ├── vdi_session.log # vdi_session进程的日志
                ├── vdi_session.log.*.gz # vdi_session.log的备份文件压缩包
                ├── vdi_super_agent.log # vdi_super_agent的日志
                ├── vdi_tray.log  # 托盘相关的日志
                ├── vdi_update.log  # vdi 升级相关的日志
                ├── vdi_usbip.log   # usb映射相关的日志文件
                ├── vdi_usbip.log.*.gz # vdi_usbip.log备份文件
                └── vdi_webui_agent.log # vdi_webui_agent进程日志文件

```

#### **VDI5.9.8及以上（大于vdi5.9.8）** 版本的客户端日志目录结构如下：
```
.
└── sdxc_client
    ├── gyz_local # linux系统登陆用户名gyz相关的日志
    │   ├── nav_bar
    │   │   ├── nav_bar.6481FD537CF9A796F2C83F9994251928_34-34.log # 资源id为34的导航栏日志
    │   │   └── nav_bar.6481FD537CF9A796F2C83F9994251928_372-372.log # 资源id为372的导航栏日志
    │   ├── sdxc_client.log # VDI 5.9.8版本VDI客户端的日志
    │   └── vdi_session
    │       ├── vdi_session.6481FD537CF9A796F2C83F9994251928_34.log # 资源id为34的资源会话（vdi_session）日志
    │       └── vdi_session.6481FD537CF9A796F2C83F9994251928_372.log # 资源id为372的资源会话（vdi_session）日志
    └── root_local
        ├── blackbox # 黑匣子日志
        │   └── 2026-08-27 # 日志时间
        │       ├── 260827
        │       └── since-20260827-1528
        │           ├── net
        │           ├── ps
        │           ├── slabinfo
        │           └── Top10
        ├── NetStatus # 网络状态信息
        │   └── 199.200.15.10 # vdi客户端连接199.200.15.10的网络状态信息，主要是网络延时情况
        │       └── 2026-08-27 # 2026-08-27日志的网络状态信息
        ├── sdxc_agent.log  # 终端agent相关的日志信息
        ├── sdxc_cfgtool.log # 终端cfgtool进程的日志
        ├── sdxc_monitor.log # 终端Agent守护进程sdxc_monitor的日志
        ├── sdxc_update.log # 终端升级的日志
        ├── sysinfo # 终端系统（linux）的信息
        │   ├── arch.txt # 终端cpu架构信息
        │   ├── cpu.txt  # 终端 cpu信息
        │   ├── disk.txt # 终端磁盘信息
        │   ├── dpkg.log # 终端dpkg安装的软件列表信息
        │   ├── dpkg.log.1
        │   ├── env.txt # 环境变量信息
        │   ├── gpu.txt # gpu信息
        │   ├── history.log
        │   ├── history.log.1.gz
        │   ├── kern.log  # 内核日志
        │   ├── kern.log.1 # 终端系统内核日志备份文件
        │   ├── memory.txt # 终端内存信息
        │   ├── model.txt
        │   ├── network.txt # 终端网络信息
        │   ├── os-release # 终端系统版本信息
        │   ├── os.txt #终端系统信息
        │   ├── programlist.txt
        │   ├── system.log # 系统日志
        │   └── user.txt # 系统用户信息
        ├── usbmagicd.log # usb管理日志
        ├── vdi_install.log # 终端安装的日志
        └── vdi_usbip.log # 终端usbip模块日志，跟usb重定向功能相关

```


**关键流程日志实锚点（VDI 5.9.6R1 源码 + 真实样本核对）**

> 来源：《Linux 客户端关键日志与异常日志说明》，结合 `vdi-linux-client/src/` 代码与
> `linux/var/log/sangfor/vdiclient/` 真实样本日志生成。代码版本 **VDI 5.9.6R1**。
>
> **证据分级**：`[LOG]` 样本日志中实测出现（已 grep 校验）；`[KB]` 仅知识库排障指南支撑、
> 样本未捕获；`[READ]` 仅源码确认。排障引用时**不要把 [KB]/[READ] 说成"日志里看到的"**——
> 它们表示「按代码/文档应当出现」，实际是否出现需回日志核实。
>
> **日志格式差异**：`vdi_client`/`vdi_shortcut`/`vdi_super_agent`/`vdi_update`/`vdi_tray` 为
> `时间[级别][pid:tid][文件名:行号]:函数名: 内容`；`vdi_session` 为
> `时间 级别 [pid:tid] [文件.cpp:行号:类::函数] 内容`（transport 层带 `[transport]` 前缀）；
> `rapp_session` 为 `[时:分:秒:毫秒][pid:tid][级别][文件:行号]:函数名 - 内容`。
>
> **样本场景提示**：样本横跨两个采集场景——2024-10-21～23（登录/选路/主进程/托盘/Agent/USB/
> 升级链路完整，密码认证场景，无桌面会话）；2026-04-14～15（仅 `vdi_session.log`，一次虚拟桌面
> 会话正常运行 + 远端断连片段）。因此桌面会话「连接建链」类日志多为 `[KB]`，
> 「远端断连/通道断开」有 `[LOG]` 实锤。

### 关键流程日志实锚点：正常流程


#### 正常 1.1 客户端启动（vdi_shortcut → vdi_local_client → vdi_webui_agent → vdi_client）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| VDI客户端启动 | 启动器单实例校验 | `there is another vdi_shortcut is running`（未出现即获锁） | vdi_shortcut.log | 未打印表示单实例锁获取成功；出现则直接退出，表现为"双击无反应" [KB] |
| VDI客户端启动 | 连接 webui_agent | `SendAndRecvMsg:socket create success! sockfd:%d` | vdi_shortcut.log | 向 `vdi_webui_agent.sock` 建连成功 [LOG] |
| VDI客户端启动 | 登录态判定 | `CheckHasLogined:check logined failed!` | vdi_shortcut.log | 应答非"已登录"属正常判定，继续走 KeyAuth/拉起登录界面 [LOG] |
| VDI客户端启动 | 免密保活成功 | `StartKeyAuth:keyauth success!` | vdi_shortcut.log | 凭证保持成功，跳过登录界面直接启动资源 [LOG] |
| VDI客户端启动 | 拉起远程应用 | `Send msg is {"jsonrpc":"2.0","method":"start_up_remote_app","params":{"resid":5}}` | vdi_shortcut.log | 通知 vdi_client 启动指定资源远程应用 [LOG] |
| VDI客户端启动 | 登录界面参数 | `main:get url is , isHidePage:0, startType:, sourceID:, filePath:` | vdi_login_client.log | 记录登录界面启动参数 [LOG] |
| VDI客户端启动 | 本地配置加载 | `load local config data` | vdi_login_client.log | 读取本地用户配置 [LOG] |
| VDI客户端启动 | 读取 Agent 端口 | `read port:31113` / `webui agent service port: 31113` | vdi_login_client.log | 从端口文件读出本地 Agent 端口 [LOG] |
| VDI客户端启动 | 显示登录框 | `nested login disabled, show dialog` | vdi_login_client.log | 非嵌套场景显示本地登录窗口 [LOG] |
| VDI客户端启动 | Agent 消息表注册 | `[WebServer] InitMsgHandlerMap` | vdi_webui_agent.log | vdi_webui_agent 首次启动的第一个正常锚点 [LOG] |
| VDI客户端启动 | 读取硬件指纹 | `Get SN:[%s], Mac:[%s], HardId:[%s], AllHardId:[%s]  ClientIp:[%s]from superagent` | vdi_webui_agent.log | 向 super_agent 取硬件特征，鉴权保活依赖该 HardId [LOG] |
| VDI客户端启动 | 加载客户端版本 | `LoadCurrentVersion:app version is 5.9.6.282` | vdi_webui_agent.log | 读出当前版本号，作升级比较基准 [LOG] |
| VDI客户端启动 | 监听本地端口 | `[WebServer] listen port:31113` | vdi_webui_agent.log | 固定监听 `127.0.0.1:31113`，浏览器/aTrust 入口 [LOG] |
| VDI客户端启动 | HTTPS 服务启动 | `RunWebServer:[main] webserver started.` | vdi_webui_agent.log | web 服务主循环启动，可接受本地请求 [LOG] |
| VDI客户端启动 | 鉴权保活初始化 | `[main] AuthKeepManager init.` / `AuthKeepManager GetEncryKey success!` | vdi_webui_agent.log | 鉴权保活线程启动，获取保活配置加密密钥 [LOG] |
| VDI客户端启动 | 拉起主进程 | `vdi_client starting......` → `start vdi_client success!` | vdi_webui_agent.log | `op=START_SERVICE` 时 fork/exec 拉起 vdi_client 并确认就绪 [LOG] |
| VDI客户端启动 | 主进程命令行 | `ProcessCmdLine:[main] host:10.70.30.50, port:443, sessionid:MDUwxf_noSPn95LD, startType:client, language:zh_CN` | vdi_client.log | 记录 VDC 地址、端口、会话 ID、启动来源 [LOG] |
| VDI客户端启动 | 与 Agent 握手 | `SendHello:send to webui agent hello` / `HandleHelloRes:recv webui agent hello respond` | vdi_client.log | 主进程与 vdi_webui_agent 建立 IPC 链路 [LOG] |
| VDI客户端启动 | 各服务启动成功 | `StartServices:[cs] UsbService service start success.` / `[cs] AgentService service start success.` | vdi_client.log | 依次启动 BackTask/USB/Agent/TimeQry/Client 子服务 [LOG] |
| VDI客户端启动 | 托盘就绪上报 | `send notify has started tray to vdi_client` | vdi_tray.log | 托盘通过 `vdi_client.sock` 通知主进程自己已就绪 [LOG] |

#### 正常 1.2 选路连接与认证

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 选路连接 | 逐线路连接 VDC | `ConnectToAddr(%s) success. ret=%d.` | vdi_login_client.log | 按地址列表逐一连接，成功即选定线路 [LOG] |
| 选路连接 | 选定实际 IP | `VDC real ip is %s.` | vdi_login_client.log | 确定 VDC 实际可达 IP，后续认证复用 [LOG] |
| 用户名认证 | 发起预登录 | `handle pre login request!` | vdi_login_client.log | 进入预登录流程 [LOG] |
| 用户名认证 | 经 Agent 交互 | `url:https://127.0.0.1:31113/CSAgent?op=GET_TOKEN` | vdi_login_client.log | 经本地 Agent 完成 GET_TOKEN/SET_SERVER 等交互 [LOG] |
| 用户名认证 | 预登录完成 | `preLoginFnihsed finished signal!` | vdi_login_client.log | 预登录结束（源码拼写 Fnihsed）[LOG] |
| 用户名认证 | 进入登录页 | `start login page!` | vdi_login_client.log | 切到认证页 [LOG] |
| 用户名认证 | 密码认证发起 | `Psw Auth login!` | vdi_login_client.log | 密码认证分支开始 [LOG] |
| 用户名认证 | 认证结果判定 | `auth result is %d, NextAuht auth is %d` | vdi_login_client.log | Result=1、NextAuth=-1 为认证成功 [LOG] |
| 用户名认证 | 认证成功 | `auth success` | vdi_login_client.log | 认证通过，进入资源拉取 [LOG] |
| 用户名认证 | 保存登录信息 | `save login info` | vdi_login_client.log | 保存用户名/twfid 到本地配置 [LOG] |
| 证书认证 | UKey 认证发起 | `ukey login` | vdi_login_client.log | 证书认证分支（样本为密码场景未出现）[KB] |
| 证书认证 | 证书认证结果 | `parse ukey authentication result` / `code:%d` | vdi_login_client.log | code=200 成功；11118136 PIN 错 / 11118137 锁定 / 11118001 失败 [READ] |

#### 正常 1.3 资源请求与主进程长连接（vdi_client）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 资源请求 | 拉起后台服务 | `start client service!` | vdi_login_client.log | 资源页请求 `op=START_SERVICE` 拉起主进程 [LOG] |
| 资源请求 | VDC TCP 建连成功 | `connect vdc success` | vdi_client.log | 与 VDC 完成 TCP + chello/shello/cack 握手 [LOG] |
| 资源请求 | 接收资源 XML | `begin receive resource xml` / `end receive resource xml` | vdi_client.log | 从 Agent 收资源列表并解析 [LOG] |
| 资源请求 | 资源解析结束 | `client get resource has finished!` | vdi_client.log | 资源（桌面/SBC/应用）解析完成 [LOG] |
| 资源请求 | 资源页展示 | `show resource page` | vdi_login_client.log | 资源列表渲染到登录界面 [LOG] |
| 资源配置 | 接收配置 XML | `begin receive config xml` / `end receive config xml` | vdi_client.log | 接收交互配置（输入法等）[LOG] |
| 浏览器类型 | 记录发起端类型 | `browserType:%d` / `service start type:%s` | vdi_webui_agent.log | 记录 START_SERVICE 发起端（client/browser）[LOG] |
| tcmgr 长连接 | 长连接建立 | `[TcmgrdWorkerProc]Long Connection Build Succeed` | vdi_client.log | tcmgr 长连接（RC4 加密）建立成功 [LOG] |
| tcmgr 长连接 | 心跳/收发成功 | `recv heart beat success.` | vdi_client.log | 长连接心跳正常 [KB] |
| tcmgr 长连接 | 登录取版本 | `[TcmgrdWorker] [RecvLogonReply] pkgcoun=%u` | vdi_client.log | login 应答，获取 VDC 版本与包数 [LOG] |
| timequery 长连接 | 线程启动与握手 | `[timeqry]time query thread started.` / `[timeqry] Hand Shake success.` | vdi_client.log | 时间同步线程启动并完成 SSL 握手 [LOG] |
| timequery 长连接 | 时间同步就绪 | `[timeqry] connect server ok.` | vdi_client.log | 时间服务连接成功 [LOG] |
| 会话进程分发 | 拉起 sbc1 会话 | `start rapp session, child id is :%d` | vdi_client.log | fork+execlp 拉起 rapp_session（样本 18 次）[LOG] |
| 会话进程分发 | 拉起桌面/sbc2 会话 | `start session, spicec child id is :%d` | vdi_client.log | fork+execlp 拉起 vdi_session（spicec），样本未出现 [READ] |

#### 正常 1.4 虚拟桌面 / sbc2 会话（vdi_session）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 会话启动 | SPICE 版本 | `Application::main] starting 0.12.5` | vdi_session.log | 会话进程启动、输出 SPICE 客户端版本 [LOG] |
| 会话启动 | 拉取会话参数 | `send_json: {"jsonrpc":"2.0","id":1,"method":"get_session_params"` | vdi_session.log | 反向向 vdi_client 拉取配置（失败则会话起不来）[LOG] |
| 通道连接 | main 通道工作线程 | `channel main 1-0 start work main thread` | vdi_session.log | main 通道 worker 启动，其余通道的调度中枢 [LOG] |
| 通道连接 | main 通道 link | `channel:main, id:(1-0) link responsed` | vdi_session.log | 收到服务端 main link 应答 [LOG] |
| 通道连接 | 通道建链成功 | `channel display 2-1-1 connect_unsecure ok` | vdi_session.log | display/input 等通道连接成功（`connect_unsecure ok` 样本 12 次）[LOG] |
| 显示解码 | 软渲染画布 | `DisplayChannel::create_sw_canvas] display 0: using sw` | vdi_session.log | 采用软件渲染画布 [KB] |
| 输入 | 按键命令 | `Application::on_key_down] command 9` | vdi_session.log | 按键命令触发（本机/整机模式切换）[LOG] |
| 水印 | 水印开关下发 | `open_request_for_watermark] no watermark. watermark_settings[0]` | vdi_session.log | `[0]` 无水印 / `[1]` 叠加水印 [KB] |
| 正常退出 | 主循环返回 | `Application::main] app->run ret 0` | vdi_session.log | 会话主循环正常返回 [LOG] |
| 正常退出 | 进程终止码 | `Spice client terminated (exitcode = 0)` | vdi_session.log | exitcode 非 0 即异常终止 [KB] |

#### 正常 1.5 sbc1 远程应用会话（rapp_session）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 会话启动 | 读会话配置 | `show_rapp_session_conf - rapp: wait_state_time` …`ms` | rapp_session/rapp_session_<id>.log | 打印 debug/边框窗/等待时长配置 [LOG] |
| 会话启动 | X11 客户端初始化 | `xfreerdp_client_new - init x11 client ok` | rapp_session/rapp_session_<id>.log | X11 客户端上下文创建成功 [LOG] |
| 会话启动 | 监听本地 socket | `CreateUnixSocket:init local socket success, path:/run/sangfor/vdiclient/rapp_session.sock.` | rapp_session/rapp_session_<id>.log | 建立会话控制 UDS [LOG] |
| 会话启动 | 解析 VDC 信息 | `parse_tcconf_config - szVdcHost:10.70.30.50` | rapp_session/rapp_session_<id>.log | 解析 VDC 地址端口与链路模式 [LOG] |
| 会话启动 | 解析资源开关 | `parse_remote_app_config - ClipboardMap=5` | rapp_session/rapp_session_<id>.log | 解析剪贴板/磁盘/打印/IME 等开关 [LOG] |
| 会话启动 | 收到启动指令 | `msg_handle - recved start_rapp!` | rapp_session/rapp_session_<id>.log | 收到启动远程应用指令，进入 RDP 连接 [LOG] |
| RDP 建链 | 连接参数 | `main - ServerHostname:` / `SupportGraphicsPipeline:` | rapp_session/rapp_session_<id>.log | RDP 服务器与图形管线参数 [LOG] |
| RDP 建链 | 加载通道 | `loading channelEx rdpdr` / `loading channelEx rdpsnd` | rapp_session/rapp_session_<id>.log | 加载设备重定向/声音通道 [LOG] |
| RDP 建链 | 深信服通道 | `loading channel SfC2Svc` / `loading channel SfDUSB` | rapp_session/rapp_session_<id>.log | 加载 shell/USB 等 Sf 自定义通道 [LOG] |
| RDP 建链 | 帧缓冲初始化 | `gdi_init_ex - Local framebuffer format` | rapp_session/rapp_session_<id>.log | 进入图形阶段 [LOG] |
| 远程应用 | 启动目标应用 | `start_remote_application - psa->szAppPath:` | rapp_session/rapp_session_<id>.log | 在会话内启动目标应用 [LOG] |
| 远程应用 | 应用窗口创建 | `xf_AppWindowCreate - appwin handle` | rapp_session/rapp_session_<id>.log | RAIL 应用窗口创建 [LOG] |
| 剪贴板 | 剪贴板能力 | `cliprdr_client_format_list - [clipboard]ClientFormatList: numFormats:` | rapp_session/rapp_session_<id>.log | 剪贴板格式列表同步 [LOG] |
| 正常退出 | 退出码 | `main - session process has exited, rc 0x0` | rapp_session/rapp_session_<id>.log | rc 0x0 为正常退出 [LOG] |

#### 正常 1.6 sbc2 窗口/任务栏融合（sbc_widget_mgr / sbc_taskbar）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 任务栏融合 | 管理器初始化 | `SbcWidgetManager init begin` / `SbcWidgetManager init end` | sbc_widget_mgr_<n>.log | 按 serverId 启动并设置快捷方式目录 [LOG] |
| 任务栏融合 | 建立会话服务 | `create server[Session <-> SbcwidgetManager] success:` | sbc_widget_mgr_<n>.log | 供 vdi_session 接入 [LOG] |
| 任务栏融合 | 建立任务栏服务 | `create server[SbcwidgetManager <-> Taskbar] success:` | sbc_widget_mgr_<n>.log | 供 sbc_taskbar 接入 [LOG] |
| 任务栏融合 | 会话接入 | `Session connect SbcWidgetManager success:` | sbc_widget_mgr_<n>.log | 窗口消息通路建立 [KB] |
| 任务栏融合 | 拉任务栏页签 | `handle taskbar create(` | sbc_widget_mgr_<n>.log | 收到 App 窗口创建，拉起对应 sbc_taskbar [KB] |
| 任务栏融合 | 管理器握手 | `connect to SbcWidgetManager:` / `msg:kClientReady` | sbc_widget_mgr_<n>.log | taskbar 侧连上并上报就绪 [KB] |
| 任务栏融合 | 标题同步 | `change title:` | sbc_widget_mgr_<n>.log | 远程窗口标题同步到本地页签 [KB] |

#### 正常 1.7 USB 重定向

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| USB重定向 | 服务初始化 | `UsbService init` / `start monitoring hotplug event` | vdi_client.log | 主进程 USB 服务初始化并注册热插拔 [LOG] |
| USB重定向 | 热插拔到达 | `usb device (0e0f:0003:0103) plug in on 2-1` | vdi_client.log | 检测到 USB 设备插入 [LOG] |
| USB重定向 | usbmagicd 映射就绪 | `enable map service` | usbmagicd.log | USBmagic 映射服务启用，设备可映射进虚拟机 [LOG] |
| USB重定向 | 设备到达 | `[device arrived] id=` | usbmagicd.log | 枚举/热插拔到 USB 设备 [KB] |
| USB重定向 | 会话接入 | `session connectd, fd=` | usbmagicd.log | vdi_session 接入 usbmagicd（样本 32 次）[LOG] |
| USB重定向 | usbipd 启动 | `starting usbipd (usbip-utils` | vdi_usbip.log | USB-IP 守护进程启动（备用方案）[LOG] |
| USB重定向 | 重定向通道 | `channel usbredir 9-44-0 connect_unsecure ok` | vdi_session.log | usbredir 通道连接成功 [KB] |

#### 正常 1.8 客户端升级（vdi_update）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 客户端升级 | 升级策略拉取 | `auto update setting get req path: %s` | vdi_webui_agent.log | Agent 定时向 VDC 拉取升级策略 [LOG] |
| 客户端升级 | 进入升级 | `StartUpdate windowsType:1` / `linux client begin update` | vdi_update.log | 开始客户端自身升级 [LOG] |
| 客户端升级 | 检查空间 | `update step[1]: check space success!` | vdi_update.log | 检查占用与磁盘空间 [LOG] |
| 客户端升级 | 下载完成 | `update step[2]: download linux client rom success!` | vdi_update.log | 安装包下载完成 [LOG] |
| 客户端升级 | 安装依赖 | `install step[1]: install dependencies sucess!` | vdi_update.log | 依赖安装成功 [LOG] |
| 客户端升级 | 导入证书 | `install step[2]: import browser cert sucess!` | vdi_update.log | 安装阶段导入证书 [LOG] |
| 客户端升级 | 收尾拉起新端 | `update step[3]: end client install` / `vdi_local_client -update & ret is 0.` | vdi_update.log | 安装结束并拉起新客户端，升级闭环 [LOG] |
| 客户端升级 | 清理升级锁 | `rm -rf /run/sangfor/vdiclient/is_updating success.` | vdi_update.log | 删除升级标记，解除升级锁 [KB] |

#### 正常 1.9 提权代理（vdi_super_agent）与托盘（vdi_tray）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 提权代理 | 代理启动 | `[SuperAagent main] init...` | vdi_super_agent.log | root 提权代理启动入口（源码拼写 SuperAagent）[LOG] |
| 提权代理 | 采集硬件指纹 | `tc sn is :[ 9LXA5365FD ],  mac addr is :[ 00:0c:29:cd:c6:0a ]` | vdi_super_agent.log | 采集 SN/MAC 作授权绑定依据 [LOG] |
| 提权代理 | 导入浏览器证书 | `import browser cert success.` | vdi_super_agent.log | root 向系统/浏览器导入 VDC 证书 [LOG] |
| 提权代理 | 本地 socket 监听 | `socket service begin listen. fd:` | vdi_super_agent.log | 向 vdi_client 提供本地服务 [LOG] |
| 托盘 | 加载语言/图标 | `set language to [ zh_CN ]` | vdi_tray.log | 托盘初始化语言包与图标 [LOG] |
| 托盘 | 接收主进程消息 | `read message:{` | vdi_tray.log | 打印来自 vdi_client 的 JSON-RPC（method 即业务类型）[LOG] |
| 托盘 | 同步 SBC 资源 | `sbc resources configured.` | vdi_tray.log | 同步 SBC 资源与输入法模式 [LOG] |
| 托盘 | 以浏览器打开资源 | `startType is browser` / `open(0) url:` | vdi_tray.log | 浏览器模式打开 VDC 资源链接 [LOG] |
| 托盘 | 进度查询成功 | `ProcessQueryStateSuccess` / `"update_progress_state":"success"` | vdi_tray.log | 连接/开机进度查询成功并隐藏进度框 [KB] |

---

### 关键流程日志实锚点：异常日志


#### 异常 1.1 客户端启动 / 登录界面异常

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| VDI客户端启动 | Agent 端口读取失败 | `read port line failed.` / `parse port failed, to be parsed: %s` | vdi_login_client.log | 端口文件缺失/非法，回落默认端口 [KB] |
| VDI客户端启动 | 未读到端口 | `no webui agent service port found, use defalut:%u` | vdi_login_client.log | WARN，使用默认端口 31113 [KB] |
| VDI客户端启动 | 界面构建失败 | `setup page ui failed, ret = %d` | vdi_login_client.log | 确认页/登录页/资源页构建失败，白屏 [KB] |
| VDI客户端启动 | 登录界面单实例冲突 | `there is another vdi login client is running!` | vdi_login_client.log | 已有实例，本次退出，二次启动无窗口 [KB] |
| VDI客户端启动 | Agent 与 superagent 通信失败 | `SendLocalMessage:unix socket read error: %d, %s` | vdi_webui_agent.log | errno=104 连接被重置，硬件信息拿不到 [LOG] |
| VDI客户端启动 | 加载硬件失败 | `Load hardware failed` | vdi_webui_agent.log | 硬件获取失败导致 WebServer 无法启动 [LOG] |
| VDI客户端启动 | HTTPS 服务启动失败 | `[main] webserver start failed.` | vdi_webui_agent.log | 本轮进程退出，浏览器/aTrust 入口不可用 [LOG] |
| VDI客户端启动 | 等待就绪超时 | `wait service event timeout !` | vdi_webui_agent.log | 等不到 vdi_client"服务已起"事件，START_SERVICE 失败 [LOG] |
| VDI客户端启动 | 端口被占用 | `[WebServer] port %d can not use` / `[WebServer] mongoose bind failed` | vdi_webui_agent.log | 31113 被占用，本地服务起不来 [KB] |
| VDI客户端启动 | 主进程参数解析失败 | `[main] set host failed` / `[main] set sessionid failed` | vdi_client.log | 命令行参数缺失/非法，无法正确初始化 [KB] |

#### 异常 1.2 选路 / 认证异常

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 选路连接 | 单线路超时 | `ConnectToAddr(%s) timeout. ret=-2.` | vdi_login_client.log | WARN，该线路 5s 超时转下一线路，全失败则连不上 VDC [LOG] |
| 选路连接 | 套接字等待超时 | `select timeout, errno=%d, reason=%s` | vdi_login_client.log | errno=115，连 VDC 等待超时 [LOG] |
| 选路连接 | 线路不可达 | `ConnectToAddr(%s) failed. ret=%d.` | vdi_login_client.log | WARN，该线路连接失败 [KB] |
| 用户名认证 | 预登录请求失败 | `get preLogin request failed!` | vdi_login_client.log | 连不上 VDC/接口异常，提示检查网络 [KB] |
| 用户名认证 | 取 Agent Token 失败 | `get vdi_webuiAgent token failed` | vdi_login_client.log | 本地 Agent 不可用，预登录失败 [KB] |
| 用户名认证 | 密码错误/认证失败 | `login auth failed, msg is %s` | vdi_login_client.log | msg 为服务端提示（如"用户名或密码错误"）[LOG] |
| 用户名认证 | 认证结果失败 | `auth result is 0, NextAuht auth is -1` | vdi_login_client.log | Result=0 表示认证失败 [LOG] |
| 用户名认证 | 错误弹窗 | `recieve error msg is %s` | vdi_login_client.log | 弹窗展示错误（如"vdi资源获取失败，请检查网络"）[LOG] |
| 用户名认证 | 不支持的认证因子 | `unsupport auth type %d` | vdi_login_client.log | 服务端下发未知 NextAuth，认证无法继续 [KB] |
| 证书认证 | 无可用证书 | `parse Ukey certificate list failed` / `there is no cert info` | vdi_login_client.log | 无证书，证书认证不可用 [READ] |

#### 异常 1.3 主进程：连 VDC / 长连接异常

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 资源请求 | TCP 建连失败 | `tcp_connect_host fail, sfd=%d, errno=%d, strerror=%s` | vdi_client.log | 连接 VDC 失败（拒绝/不可达）[KB] |
| 资源请求 | TCP 建连超时 | `tcp_connect_host timeout, sfd=%d, errno=%d, strerror=%s` | vdi_client.log | 到 VDC 443 建连超时（防火墙/路由/VDC 宕）[KB] |
| 资源请求 | 域名解析失败 | `resolvehost failed, vdcHost: %s, use ip: %s` | vdi_client.log | VDC 域名解析失败，退化为 IP [KB] |
| 资源请求 | SSL 上下文异常 | `get sslctx failed` / `invalid twfid or sslctx, strlen(twfid)=%ld` | vdi_client.log | 握手前 SSL 上下文/twfid 无效 [KB] |
| 资源请求 | chello/shello 失败 | `write fail, chello, ...` / `recv timeout, shello, ...` | vdi_client.log | 握手包发送/接收失败或超时 [KB] |
| tcmgr 长连接 | 长连接建立失败 | `[TcmgrdWorkerProc]Long Connection Build fail,err=%d` | vdi_client.log | 握手失败，5s 后重连（样本 76 次）[LOG] |
| tcmgr 长连接 | 心跳失败 | `ekam heart beat fail.` | vdi_client.log | 心跳应答解析失败 [LOG] |
| tcmgr 长连接 | 心跳超限 | `[TcmgrdWorkerProc]Heartbeat timeout exceeded the maximum number of times.` | vdi_client.log | 连续无应答超 6 次（MAX_HEART_BEAT_TIMER），置断并重连 [KB] |
| tcmgr 长连接 | 重连超时注销 | `[TcmgrdWorkerProc]Reconnect timeout, max duration %d seconds exceeded, logout` | vdi_client.log | 重连累计超 30min（MAX_RECONNECT_DURATION），执行注销 [KB] |
| timequery 长连接 | 握手/连接失败 | `[timeqry] shake handle failed,cur time %u.` | vdi_client.log | 时间服务握手失败（样本 2 次）[LOG] |
| timequery 长连接 | 消息收发失败 | `send or recv time query msg failed , exit` | vdi_client.log | 时间同步报文失败，线程退出 [LOG] |
| 资源请求 | 资源解析失败 | `ParseResourceInfo failed` / `get resource list failed` | vdi_client.log | 资源列表为空或解析失败，桌面图标/资源可能缺失 [KB] |
| 资源请求 | 资源节点缺失 | `RcParser rc node not found %s.` / `RcParser init xmldata failed.` | vdi_client.log | 资源 XML 结构异常 [KB] |
| 会话进程分发 | 桌面/SBC 数超限 | `start remote session, desktop count over max` / `... windows sbc count over max, switch rc` | vdi_client.log | 打开的桌面/SBC 超上限，需先关闭或切换 [KB] |
| 会话进程分发 | fork/execl 失败 | `fork spicec failed` / `execl ret %d, errno=%d, strerror=%s` | vdi_client.log | 拉起会话子进程失败（资源耗尽/二进制缺失/权限）[KB] |
| 会话进程分发 | 会话未找到 | `there is no session for sessid:%s` | vdi_client.log | 会话列表无对应 sessid（样本 18 次），USB 映射等操作失败 [LOG] |
| 会话进程分发 | 资源页拉起会话失败 | `operate webuiagent failed, ret=0, result:type:START_REMOTE_SESSION,success:false,...,errcode:8` | vdi_login_client.log | 远程会话启动失败（errcode=8）[LOG] |

#### 异常 1.4 虚拟桌面 / sbc2 会话异常

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 会话断链 | 远端断开 | `[srap_tcp.cpp:279] socket %d recv failed, disconnected by remote server.` | vdi_session.log | 服务端关闭连接，每条 substream 各一次（样本 24 次）[LOG] |
| 会话断链 | 收数据失败 | `[srap_tcp.cpp:601] recv data failed, 资源暂时不可用 (11)` | vdi_session.log | recv 返回 EAGAIN(11)，多为断连后残留读 [LOG] |
| 会话断链 | vdc代理收头失败 | `[sslvpn.cpp:438] recv header failed error(-1).` | vdi_session.log | VDC代理下，通道封装层读帧头失败，随远端断连出现 [LOG] |
| 会话断链 | vdc代理收数据失败 | `[vpn.cpp:191] sslvpn recv data failed, 资源暂时不可用 (11)` | vdi_session.log | 链路已断 [LOG] |
| 通道异常 | 通道断连 | `channel main 1-0 get DisconnectedException, _error 15` | vdi_session.log | _error 15 断连异常，main 断即整会话失效 [LOG] |
| 通道异常 | 通道 disconnect | `channel display 2-1 disconnect, _action 0` | vdi_session.log | 通道进入断开流程 [LOG] |
| 通道异常 | 通道 link 失败 | `connect failed %u` / `channel %s %u-%u connect failed and exit, error:%d` | vdi_session.log | 通道 link 应答失败，对应功能不可用 [KB] |
| 重连 | 取消重连定时器 | `ReconnectTimer::deactive] reconnect timer deactive` | vdi_session.log | 断连时取消重连定时器 [LOG] |
| 重连 | 定时器超时重连 | `reconnect timer timeout, client try to reconnect` | vdi_session.log | 链路超时触发自动重连 [KB] |
| 显示解码 | 硬解初始化失败 | `[s264_vadec.c:217:s264_vadec_init] fail to create specified HW device, ret -5` | vdi_session.log | 回退软解，可能卡顿/CPU 高 [LOG] |
| 进程异常 | 未捕获异常 | `unhandled exception:` | vdi_session.log | main 捕获异常，进程异常退出 [KB] |

#### 异常 1.5 sbc1 会话异常（rapp_session）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 会话启动 | 配置文件解析失败 | `parse_rapp_session_conf - failed to parse ini file: /etc/sangfor/vdiclient/rapp_session.conf` | rapp_session/rapp_session_<id>.log | 配置缺失/格式错，回退默认配置（每次启动均出现）[LOG] |
| RDP 建链 | 连接失败退出 | `Freerdp connect error exit status` | rapp_session/rapp_session_<id>.log | freerdp_connect 返回失败 [READ] |
| RDP 建链 | 安全协商失败 | `Error: protocol security negotiation or connection failure` | rapp_session/rapp_session_<id>.log | NLA/TLS 协商失败或连接层断裂 [READ] |
| 认证 | 认证失败 | `freerdp_set_last_error_ex` …`AUTHENTICATION_FAILED` | rapp_session/rapp_session_<id>.log | 账号密码/凭据错误 [READ] |
| 会话保持 | 被强制注销 | `rdp_print_errinfo - ERRINFO_RPC_INITIATED_LOGOFF` | rapp_session/rapp_session_<id>.log | 管理员在其他会话注销用户，被强制断开 [LOG] |
| 远程应用 | 无应用运行退出 | `[idle check] no app run, exit process, disable auto reconnection this time` | rapp_session/rapp_session_<id>.log | 无应用运行主动退出且禁用本次重连 [LOG] |
| 远程应用 | 应用异常通知 | `error_notify - enter error_notify key=` …`errorid=` | rapp_session/rapp_session_<id>.log | 应用异常退出上报 [LOG] |
| USB | USB 通道断开 | `CHANNEL_EVENT_DISCONNECTED, event =` | rapp_session/rapp_session_<id>.log | USB 通道断开并释放重定向资源 [LOG] |
| 时区 | 时区映射失败 | `winpr_detect_windows_time_zone - Unable to find a match for unix timezone:` | rapp_session/rapp_session_<id>.log | 本机时区无法映射到 Windows，应用内时间可能偏差 [LOG] |
| 退出 | 异常退出码 | `main - session process has exited, rc 0x2` | rapp_session/rapp_session_<id>.log | rc 非 0 异常退出，结合 rdp_print_errinfo 定位 [LOG] |

#### 异常 1.6 sbc2 窗口/任务栏融合异常

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 任务栏融合 | 父进程退出 | `SbcWidgetManager parent pid not exist,now exit` | sbc_widget_mgr_<n>.log | vdi_session 退出后管理器自动退出，频繁出现说明 session 崩溃/重启 [KB] |
| 任务栏融合 | 服务建立失败 | `create Local server failed!` / `create Taskbar server failed!` | sbc_widget_mgr_<n>.log | 监听失败，融合不生效 [KB] |
| 任务栏融合 | 任务栏过期强杀 | `the taskbar has expired, kill it` | sbc_widget_mgr_<n>.log | 任务栏进程挂死被强杀重建 [KB] |
| 任务栏融合 | 内存超限 | `Warning: Process memory usage exceeded limit: %ld MB.` | sbc_widget_mgr_<n>.log | 超限可能被回收导致融合栏消失 [KB] |
| 任务栏融合 | 点击页签失败 | `send CMT_CLIENT_CLICK_TASKBAR msg to vd session failed` | sbc_widget_mgr_<n>.log | 点击本地页签无法切回远程窗口 [KB] |

#### 异常 1.7 USB 重定向异常

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| USB重定向 | usbmagicd 异常重启 | `file exist, that means usbmagicd is restart from abort` | usbmagicd.log | 上次异常退出，延迟启用映射，短时间内插拔不生效 [LOG] |
| USB重定向 | 映射服务未启用 | `map service not enabled, ignore this map control msg` | usbmagicd.log | 映射指令被忽略，USB 不映射到虚拟机 [KB] |
| USB重定向 | 映射失败 | `map device failed, deivce_id=` / `this device is not mapped on this session` | usbmagicd.log | 设备映射失败，虚拟机内不可用 [KB] |
| USB重定向 | libusb 初始化失败 | `libusb init failed, ret=%d, %s` / `libusb hotplug register failed, ret=%d, %s` | usbmagicd.log | 设备枚举/热插拔不可用，USB 无法识别 [KB] |
| USB重定向 | usbipd 监听失败 | `createUnixSocket fail, file=` / `bind error` | vdi_usbip.log | USB-IP 备用方案失效 [KB] |

#### 异常 1.8 升级 / 提权 / 托盘异常

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------|
| 客户端升级 | 升级配置拉取失败 | `FetchFromVDC:[Agent] status(0): error(Couldn't resolve host name), url(%s)` | vdi_webui_agent.log | status=0 表示 DNS 解析失败，升级配置拿不到 [LOG] |
| 客户端升级 | 升级程序拉起失败 | `ConnectVDIUpdate] failed errno:%d, %s, retryTimes:%d` | vdi_webui_agent.log | 与 vdi_update 通信失败，重试 [LOG] |
| 客户端升级 | 安装在升级中 | `client is updating, exit` / `waiting for last vdi_client exit...` | vdi_webui_agent.log | 客户端正在自升级，本次启动中止 [KB] |
| 提权代理 | 磁盘序列号读取失败 | `[hardid] ioctl hdio get identity error` | vdi_super_agent.log | 磁盘 ioctl 失败，hardid 降级为 MAC，硬件特征码可能变化 [LOG] |
| 提权代理 | 证书导入失败 | `import browser cert`（无 success 伴随） | vdi_super_agent.log | 未打印 success 即导入失败，HTTPS 资源可能提示证书错误 [KB] |
| 托盘 | 连接状态查询失败 | `ProcessQueryStateFailed` / `emit signal to Progress stop` | vdi_tray.log | 轮询连接状态失败即停进度，会话可能未建立 [KB] |
| 托盘 | 资源错误码无法翻译 | `invalid resError id:[` | vdi_tray.log | res_error 无对应文案，仅显示通用失败 [KB] |
| 托盘 | 系统不支持托盘 | `current system is not support system tray, please install qt component.` | vdi_tray.log | 桌面缺 Qt 托盘组件，无托盘入口 [READ] |

---

### 关键流程日志实锚点：排障速查（现象 → 日志）


| 现象 | 优先查看 | 关键日志定位 |
|---|---|---|
| 登录界面打不开 / 双击无反应 | `vdi_shortcut.log`、`vdi_login_client.log` | `there is another ... running`、`show dialog`、`setup page ui failed` |
| 连不上 VDC | `vdi_login_client.log`(选路)、`vdi_client.log`(SSL) | `ConnectToAddr(...) timeout/failed`、`tcp_connect_host fail/timeout`、`connect vdc success` |
| 认证失败 | `vdi_login_client.log` | `login auth failed, msg is`、`auth result is 0` |
| 浏览器/aTrust 点 VDI 无反应 | `vdi_webui_agent.log` | `listen port:31113`、`webserver start failed`、`Load hardware failed` |
| 长时间掉线 | `vdi_client.log` | `Heartbeat timeout exceeded`、`Reconnect timeout ... logout` |
| 桌面/sbc2 会话断开 | `vdi_session.log` | `disconnected by remote server`、`_error 15`、`sslvpn recv header failed` |
| sbc1 远程应用打不开 | `rapp_session/rapp_session_<id>.log` | `recved start_rapp`、`Freerdp connect error`、`AUTHENTICATION_FAILED` |
| sbc2 任务栏/应用窗口异常 | `sbc_widget_mgr_<n>.log` | `parent pid not exist`、`create Taskbar server failed`、`taskbar has expired` |
| USB 不映射 | `usbmagicd.log`、`vdi_client.log`、`vdi_usbip.log` | `map service not enabled`、`map device failed`、`UsbService init` |
| 升级不生效 | `vdi_update.log`、`vdi_webui_agent.log` | `download linux client rom success`、`FetchFromVDC ... error` |
| 授权/绑定异常 | `vdi_super_agent.log` | `tc sn is`、`ioctl hdio get identity error`、`import browser cert success` |

> **IPC 底座排查优先**：`ls -l /run/sangfor/vdiclient/` 看 socket 是否齐全（`vdi_client.sock` / `vdi_webui_agent.sock` / `vdi_super_agent.sock` / `spicec/socket.[seq]` / `rapp_session.sock.[seq]` / `vdi_client_usb_service.sock`），比翻日志更快定位"谁没起来"。会话进程受 `PR_SET_PDEATHSIG` 绑定，**`vdi_client` 一退出所有会话立即失效属设计行为**。

## 核心功能详解

### 1. 远程桌面显示

**模块**: spice-0.12.5 (display_channel) + libmix264clnt
**功能**: 接收远程桌面图像流，解码并渲染到本地窗口
**支持编码**:
- MJPEG: 基于JPEG的图像压缩
- GLZ: SPICE专用的无损压缩格式
- H.264 (mix264): 高效视频编码
- PLZ: 快速无损压缩

**特性**:
- 分辨率自适应：支持动态分辨率调整
- 多显示器支持：支持多显示器配置
- 全屏模式：支持全屏和窗口模式切换
- 帧率控制：自适应网络带宽调整帧率

### 2. USB重定向

**模块**: vdi_usbip + usbredir-0.7 + vdi_usbmagic
**功能**: 将本地USB设备重定向到远程虚拟机
**支持设备**:
- USB存储设备：U盘、移动硬盘
- USB输入设备：键盘、鼠标
- USB音频设备：麦克风、扬声器
- USB打印设备：打印机
- 其他USB设备：扫描仪、摄像头等

**实现方式**:
- USB/IP协议：通过网络传输USB设备
- usbredir协议：SPICE专用的USB重定向协议
- 权限提升：通过vdi_super_agent获取root权限

### 3. 共享文件夹

**模块**: libvbsf (VirtualBox Shared Folder)
**功能**: 将本地文件夹共享到远程虚拟机
**特性**:
- 自动挂载：会话建立时自动挂载
- 权限控制：支持只读和读写权限
- 多文件夹支持：支持多个共享文件夹
- 拖放支持：支持文件拖放传输

### 4. 剪贴板同步

**模块**: spice-0.12.5 (ClipdrChannel)
**功能**: 本地和远程剪贴板双向同步
**支持格式**:
- 纯文本格式
- HTML格式
- 图片格式（部分支持）
- 文件列表（通过共享文件夹）

### 5. 音频传输

**模块**: spice-0.12.5 (audio_channel)
**功能**: 双向音频传输
**支持**:
- 音频播放：远程桌面音频播放到本地
- 音频录制：本地麦克风录制到远程
- 编码格式：CELT、Opus、Speex

### 6. 多显示器支持

**模块**: spice-0.12.5 (display_channel) + X11
**功能**: 支持多显示器配置
**特性**:
- 自动检测：自动检测本地显示器配置
- 分辨率适配：根据显示器分辨率调整
- 显示器映射：支持指定显示器显示远程桌面
- 全屏跨屏：支持跨多个显示器全屏显示

## 技术栈

### 编程语言
- **主要语言**: C++ (C++11), C
- **UI框架**: Qt5 (Widgets, Network, GUI)
- **脚本语言**: Shell Script

### 核心框架和库
- **远程桌面协议**: SPICE (spice-0.12.5)
- **远程应用协议**: FreeRDP (rapp_session)
- **图形渲染**: X11, OpenGL (可选)
- **网络通信**: libcurl, OpenSSL
- **序列化**: JSON (xml2json), XML (tinyxml)
- **日志**: 自定义日志库 (libecbase/liblog)

### 编解码技术
- **视频编码**: H.264 (libmix264clnt), MJPEG, GLZ, PLZ
- **音频编码**: CELT, Opus, Speex
- **图像处理**: libjpeg-turbo, libpng, libyuv

### 设备和驱动
- **USB**: libusb-1.0, usbredir, USB/IP
- **输入**: X11 Input Extension
- **显示**: X11, XRandR

### 进程间通信
- **IPC**: Unix Domain Socket
- **消息总线**: DBus
- **共享内存**: POSIX Shared Memory

### 多媒体
- **音频**: PulseAudio (可选), ALSA
- **摄像头**: libuvc, libcameraclnt

### 数据库和配置
- **配置文件**: INI格式, XML格式
- **文件锁**: POSIX File Lock

### 构建工具
- **构建系统**: Make, QMake, CMake
- **编译器**: GCC (支持多架构)
- **包管理**: Debian Package (deb)

### 支持架构
- x86_64 (AMD64)
- ARM64 (aarch64)
- MIPS64 (mips64el)
- LoongArch64 (loongarch64)

### 支持操作系统
- Ubuntu 14.04+
- Debian 8+
- CentOS 7+
- UOS (UnionTech OS)
- Kylin OS
- 其他Linux发行版
