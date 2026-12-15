# 通用平台知识库
  VDI是sangfor aDesk部门开发的桌面云产品，其包含五大平台：终端、vdc、qemu、资源服务端、IOM（可选）。
  **终端** ：分为android4瘦终端、android8瘦终端、debian瘦终端、linux客户端、mac客户端、windows客户端、iPhone客户端、aPhone客户端、sdxc客户端；其中VDI 客户端提供跟vdc登录认证、向vdc获取配置、资源列表、资源页面显示、请求资源策略、资源会话管理等功能
  **资源服务端**：虚拟桌面（linux 虚拟机、windows虚拟机）、远程应用(sbc1、sbc2)、pc工作站（又称pc纳管）。
  **vdc**：是vdi的终端、用户、角色、资源、认证、策略、虚拟机、虚拟机膜拜、远程应用服务器、个人盘、文件、软件分发、升级策略、主题商城、分布式防火墙、打印机、物理pc（工作站）的管理平台。aspace是vdc平台的一种扩展，提供功能跟vdc类似。
  **qemu**：其核心模块spice server是虚拟桌面协议的服务端，直接跟终端、虚拟桌面资源服务器通信。负责图像编码、图像帧控、图像画质控制、音频编码等功能，并打通终端和虚拟桌面资源服务器通信。
  **IOM**：深信服桌面云智能运营平台，是一个细化监控分析+智能诊断的软件运维平台，提供业界领先的桌面云监控分析+智能诊断方案，可以侦测并发现70%以上的桌面云性能使用瓶颈相关问题，并按需提供优化解决方案。

## 平台基础映射（权威源：`platform-index.md`）

> 以下五节已收敛到 `platform-index.md`（analyzer 高频读取的精简索引，亦为这些表的**单一权威源**；
> 本文件不再保留副本，以避免同一张表两处维护产生漂移）：
> - 关键名称（代码别名 → 平台术语）
> - 关键事项（协议 / 版本支持等约束）
> - 平台仓库（终端类型表、资源类型表、服务端平台表、公共模块表）
> - 代码仓库分支映射（版本 → 分支路径 → 版本默认路径）
> - 平台差异（同一功能模块在各终端 / 资源上的模块名）

## 专业名词说明

| 缩写 | 全称 | 说明 | 
|---------|---------|---------|
| VDI | Virtual Device Interfaces | 它提供了一个标准方法能够将虚拟设备的接口以软件组件的方式直接开放给其他软件组件使用，是虚拟桌面的一种基础架构 |
| VDC | Virtual Desktop Controller | 即虚拟桌面控制器，提供用户认证管理、细粒度的策略控制、桌面/云终端统一监控及管理等功能 |
| HCI | Virtualization Management Platform | 即虚拟化管理平台，为云桌面提供了可靠的运行平台和完善的管理功能 |
| SRAP | Sangfor Remote Appliction Protocol | 即深信服远程协议，Sangfor自主研发的远程协议，是VDI虚拟机的一种显示协议，支持无损、jpeg压缩，不支持SDT网络协议，支持MMR、H5MMR |
| HEDC | High Efficiency Desktop Coding | 即高效能桌面编码，是VDI虚拟机的一种显示协议，其支持plz、h264、h265编码压缩。支持SDT网络传输协议，对广域网场景优化较好，但在该协议下，不支持MMR、H5MMR |
| UPM | User Profile Management‌ | 用户数据漫游，当前仅sbc2远程应用、windows虚拟机支持该功能，linux虚拟机、sbc1远程应用、pc工作站不支持该功能 |
| UDM | Unified domain Management | 统一域名平台，即aSpace平台 |
| SDT | sangfor data transport | sangfor数据传输层，基于srt开发的、可靠的udp网络协议，走vdc代理时不支持该功能，显示走SRAP协议时不支持该功能，仅和HEDC显示协议搭配使用 |
| SDX | Sangfor Desktop eXperience | sangfor桌面融合传输协议，对接sbc2远程应用、pc工作站资源 |
| SDXC | Sangfor Desktop eXperience Client | sangfor桌面融合传输协议客户端，vdi5.9.8版本开始支持，仅windows、linux、mac客户端支持 |
| VM  | Virtual machine | 虚拟桌面，包括windows虚拟机、linux虚拟机 |
| vDesk | Virtual Desktop | 虚拟桌面，包括windows虚拟机、linux虚拟机 |
| EC | EasyConnect | vdi客户端的曾用名，其是 vdi client的前生 |
| SGAX | Sangfor Graphic Acceleration eXperience | sangfor 基于 KVM 的显卡虚拟化技术，用于云桌面 3D 图形加速 |
| TGS | Third Generation Protocol Stack | 第三代协议栈，基于spice 协议上封装的远程协议，用于对接虚拟桌面资源 |
| NGS | Next Generation Protocol Stack | 下一代协议栈，也是第二代协议栈，基于freerdp开源工程封装的远程协议，用于对接SBC1远程用用资源、共享桌面资源|
| RAPP | Remote Application | 远程应用，即sbc1远程应用、sbc2远程应用|
| MMR  | Multimedia Redirection | 多媒体重定向，当前仅支持windows 虚拟机，且只有android4、android8、debian瘦终端支持 |
| H5MMR  | HTML5 Multimedia Redirection | html5网页多媒体重定向，当前仅支持windows 虚拟机，且只有android4、android8、debian瘦终端支持，debian瘦终端采用的网页重定向的方案 |
| EDU | Education | 教育组件模块，主要指：课程表、机域广播功能 |
| REDU | Remote Education | 远程教育，主要指：课程表、机域广播功能  |
| SBC | ‌Server-Based Computing‌ | 服务器计算架构，当前基于windows server发布的远程应用，包括SBC1、SBC2远程应用 |
| TC | thin client ｜ 即瘦客户端，一种软、硬件一体化的终端设备，其自带系统、应用和硬件｜
| IOM | Intelligent operation and maintenance ｜ 深信服桌面云智能运营平台｜
| 派生的虚拟机 | Derived Virtual Machine ｜ 由模板派生出来的虚拟机，可以是专有模式的虚拟机，也可以是还原模式的虚拟机 ｜
| 模板虚拟机 | Template Virtual Machine ｜ 模板虚拟机 ｜
| 专有模式 | Dedicated/Private Mode ｜ 重启后，数据不会丢失，不会还原到模板虚拟机状态 ｜
| 还原模式 | Restore/Recover Mode | 关机后，还原到模板虚拟机状态，保存在系统盘的数据会丢失，但用户的绑定关系还在，下次接入还是同一台虚拟机 | 
| 池模式 | Pool Mode | 关机后，还原到模板虚拟机状态，保存在系统盘的数据会丢失，移动池里，并和用户进行解绑，下次接入从池里随机一台虚拟机，不一定是之前那台 | 
| sangfor | 深信服 | 深信服科技股份优先公司英文名称缩写 |
| aDesk | 深信服的桌面云部门 |  深信服的桌面云部门的别名 |

## 功能点列表

### 终端功能点
** 终端功能点列表：**
| 功能名称 | 功能分类 | 功能描述 | 技术细节 |
|---------|---------|---------|---------|
| VPN隧道 | 网络功能 | SSL VPN隧道建立和数据加密传输 | VDC加密隧道 |
| 多线路选路 | 网络功能 | 自动检测VDC线路连通性，选择最优线路 | 单线路/多线路选路 |
| 自动更新 | 系统管理 | 客户端版本检测和升级 | 在线/离线升级 |
| 日志收集 | 系统管理 | 日志收集、压缩、上传或导出 | 上传VDC或导出USB存储 |
| 终端配置同步 | 系统管理 | 从VDC获取终端配置参数 | 网络配置、系统时间、主题配置等 |
| 远程命令执行 | 系统管理 | 接收VDC下发的远程命令并执行 | 重启、关机、恢复出厂、分辨率设置等 |
| 终端信息上报 | 终端特有功能 | 上报终端ID、MAC、IP、名称、SN等设备信息 | 上报给VDC |
| 主题管理 | 终端特有功能 | 客户端名称、背景、Logo、壁纸、开机动画等主题内容管理 | 主题商城下载更新 |
| 定时开关机 | 终端特有功能 | 根据时间计划表自动开机或关机 | RTC定时开关机计划 |
| 网络唤醒 | 终端特有功能 | VDC发送网络包触发终端开机 | 需要网卡支持Wake-on-LAN |
| 上电自启 | 终端特有功能 | 上电时终端自动开机，依赖MCU芯片支持 | MCU芯片控制 |
| 双网切换 | 终端特有功能 | 双网盒子网络切换，单网卡多网络环境 | 切换开关控制 |
| 网络管理 | 终端特有功能 | 管理以太网/WiFi/双网卡网络类型切换和配置 | 网络配置管理 |
| 802.1X认证 | 终端特有功能 | 有线网络Dot1x认证 | EAP-MD5、EAP-TLS |
| OTA升级 | 终端特有功能 | 系统ROM固件OTA升级 | RecoverySystem安装 |
| 屏幕锁定 | 终端特有功能 | 屏幕锁定功能，支持密码保护 | 锁屏保护 |
| IP冲突检测 | 终端特有功能 | 检测IPv4 ARP冲突和IPv6 ND冲突 | ARP探测、IPv6 NS探测 |
| 进程守护 | 终端特有功能 | 监控关键进程心跳，超时自动重启 | Unix Socket心跳机制 |
| 关机一体化 | 终端特有功能 | 虚拟机关机时终端同步关机 | VDC配置下发 |
| TCMGR | 终端特有功能 | 维护终端在线状态，与VDC服务器保持心跳通信 | 定时发送HeartBeat消息 |
| TimeQuery | 终端特有功能 | 维护用户在线状态、更新超时时间、VDC主机切换时更新session | 用户状态维护 |
| 极域广播代理 | 教学场景功能 | 接收极域教学软件组播消息并转发 | 在线广播、代理广播、离线广播三种模式 |
| 课程切换 | 教学场景功能 | 处理极域教学软件课程切换命令 | 支持虚拟机切换/重启/关机 |
| 离线极域 | 教学场景功能 | 学生机终端离线，无法连接虚拟机 | 本地认证、离线策略 |
| 密码认证 | 认证与登录管理 | 用户名密码主认证 | 支持加密传输 |
| 证书认证 | 认证与登录管理 | 客户端数字证书认证 | 支持证书导入管理 |
| UKey认证 | 认证与登录管理 | USB Key设备认证 | 支持多种USB Key设备 |
| 短信认证 | 认证与登录管理 | 短信验证码二次认证 | 支持验证码输入界面 |
| 令牌认证 | 认证与登录管理 | 动态令牌(TOTP/HOTP)认证 | 支持动态口令输入 |
| Radius认证 | 认证与登录管理 | Radius服务器认证 | 支持LDAP、RADIUS |
| 硬件ID认证 | 认证与登录管理 | 硬件特征码认证 | 设备唯一标识 |
| 终端认证 | 认证与登录管理 | 终端设备认证 | 开机自动登录认证 |
| 访客认证 | 认证与登录管理 | 访客模式 | 无需认证的访客登录 |
| 挑战认证 | 认证与登录管理 | 挑战响应认证 | 挑战响应机制 |
| 离线认证 | 认证与登录管理 | 断网状态下使用本地缓存认证 | 本地缓存认证信息 |
| 嵌套登录 | 认证与登录管理 | 已登录状态下进行二次登录认证 | 二次认证流程 |
| WebUI代理 | 认证与登录管理 | 提供HTTP服务，与浏览器、云岫平台、atrust对接，并支持免认证登录、认证信息管理 | 联动登录认证 |
| 用户配置 | 配置请求 | 向vdc请求配置、解析配置 | 获取用户角色权限 |
| 资源列表 | 认证与登录管理 | 向vdc请求资源列表、解析资源列表、显示资源列表 | 获取用户绑定的资源 |
| 会话生命周期管理 | 会话管理 | 会话创建、连接、断开、重连、销毁 | 全生命周期管理 |
| 断线重连 | 会话管理 | 网络断开后自动重连虚拟机 | 保持会话状态 |
| 多会话管理 | 会话管理 | 支持多会话并发运行 | 最多12个会话，桌面会话最多4个 |
| 单点登录（SSO） | 认证与登录管理 | 根据VDC配置自动登录虚拟机 | 无需二次输入密码 |
| 虚拟桌面连接 | 核心远程桌面 | 建立与虚拟机连接 | 支持SPICE、RDP、NGS（FreeRdp）、TGS（SPICE）、SDX协议 |
| 虚拟桌面显示 | 显示与渲染 | 接收远程桌面图像流，解码渲染到本地视图 | 支持MJPEG、GLZ、H.264、H.265、PLZ编码，VPU/VAAPI/VGPU硬解 |
| SBC1远程应用 | 核心远程桌面 | 基于RDP协议，远程应用的发布、配置、启动与会话管理 | 基于RDP协议，支持应用窗口无缝集成到本地桌面 |
| SBC2远程应用 | 核心远程桌面 | 基于SDX协议，远程应用的发布、配置、启动与会话管理 | 基于SDX协议，支持应用窗口无缝集成到本地桌面 |
| 共享桌面 | 核心远程桌面 | 基于RDP协议，共享桌面会话管理，多人协作场景 | 基于RDP协议 |
| 独享桌面 | 核心远程桌面 | 独占虚拟机桌面会话 | 基于SPICE协议 |
| 分辨率同步 | 显示与渲染 | 终端与虚拟机分辨率双向同步 | 分辨率自适应调整 |
| 多显示器支持 | 显示与渲染 | 支持多显示器配置和分辨率自适应 | 多屏显示管理 |
| 全屏/窗口模式切换 | 显示与渲染 | 支持全屏和窗口模式显示切换 | 显示模式切换 |
| 显卡加速（SGAX） | 显示与渲染 | 3D加速渲染 | 支持显卡透传、共享显卡、vGPU |
| 光标同步 | 显示与渲染 | 同步远程桌面光标形状和位置 | 光标形状跟随 |
| 水印显示 | 显示与渲染 | 在远程桌面显示用户水印信息 | 用于安全审计，支持用户名、时间等信息 |
| 键盘输入 | 输入事件处理 | 捕获本地键盘输入，转换为协议格式发送到远程 | 支持组合键、修饰键、扫描码转换 |
| 鼠标输入 | 输入事件处理 | 捕获本地鼠标事件，转发到远程虚拟机 | 支持移动、点击、滚轮、触摸屏手势 |
| 虚拟键盘 | 输入事件处理 | 屏幕虚拟键盘输入支持 | 软键盘集成 |
| 音频播放 | 音频功能 | 播放远程虚拟机音频流 | 支持PCM、Opus格式，44100Hz采样率 |
| 录音重定向 | 音频功能 | 抓取本地麦克风音频，发送到远程虚拟机 | 双向音频传输 |
| USB重定向 | 设备重定向 | 将本地USB设备重定向到远程虚拟机 | 支持U盘、USB打印机、USB Key、摄像头、智能卡 |
| 摄像头/高拍仪重定向 | 设备重定向 | 本地摄像头视频流重定向到虚拟机 | 图像重新编码采样减少带宽消耗，VPU硬件编码 |
| 打印机重定向 | 设备重定向 | 本地打印机映射到远程虚拟机 | 打印任务重定向 |
| 智能卡重定向 | 设备重定向 | 智能卡/UKey设备重定向 | 安全设备支持 |
| 磁盘/文件系统重定向 | 设备重定向 | 本地磁盘/文件系统映射到远程虚拟机 | 文件系统映射 |
| 剪切板同步 | 剪切板功能 | 本地与远程剪贴板双向同步 | 支持文本、文件、图片格式 |
| 网络状态监控 | 网络功能 | 监控网络延迟、带宽等状态 | TCP探测5500端口、UDP ACK包探测 |
| SDT传输 | 网络功能 | 基于UDP的可靠网络传输 | UDP可靠传输协议 |
| 代理模式 | 网络功能 | AD代理、VDC代理数据中转 | 负载均衡设备中转 |
| 数据加密 | 网络功能 | 传输数据AES/RC4加密、解密 | AES/RC4加密 |
| 流量限速 | 网络功能 | 对通道带宽进行流量限制 | USB流控、剪贴板流控、磁盘映射流控、会话总流控 |
| 视频重定向 | 多媒体重定向 | 虚拟机视频流重定向到终端解码播放 | 暴风5/Media Player播放器支持 |
| H5视频重定向 | 多媒体重定向 | Chrome浏览器视频流重定向播放 | H5视频流重定向 |
| Flash多媒体重定向 | 多媒体重定向 | Flash内容重定向 | MMR/MMFR通道 |
| 托盘管理 | 系统管理 | 系统托盘图标管理，显示连接状态、消息通知 | 快捷操作菜单 |
| 悬浮导航栏 | 系统管理 | 远程桌面内悬浮操作菜单 | 快捷键、输入法切换、鼠标模式、分辨率调整 |
| 在线极域 | 教学场景功能 | 学生机终端正常接入虚拟机 | 本地认证、离线策略 |
| 自助服务 | 虚拟机管理 | 访问VDC自助运维页面，自助扩容和运维 | WebView访问自助页面 |
| 快照恢复 | 虚拟机管理 | 支持虚拟机快照恢复功能 | 快照管理 |
| 虚拟机电源管理 | 虚拟机管理 | 用户自助重启/关闭虚拟机 | 电源操作 |

### agent功能点
** agent功能点列表：**
| 功能名称 | 功能分类 | 功能描述 | 技术细节 |
|---------|---------|---------|---------|
| SPICE 协议处理 | 核心通信与协议 | 远程桌面连接协议处理，支持图像、输入、音频通道 | 基于 SPICE 协议，支持多种通道（Display/Input/Sound/USB），协议定义在 spice-protocol |
| gRPC 通信 | 核心通信与协议 | 工作站与管理平台的 gRPC 通信，处理注册、心跳、策略下发 | 使用 gRPC + Protocol Buffers，服务定义在 workstation_agent_service.proto，支持双向流通信 |
| DVC 动态虚拟通道 | 核心通信与协议 | 动态虚拟通道管理，支持自定义通道创建、数据传输 | 基于 SPICE DVC 协议，libdvcmanager 提供通道生命周期管理，支持通道创建/关闭/数据收发 |
| IPC 进程间通信 | 核心通信与协议 | 基于共享内存/信号量/nanomsg 的进程间通信 | xhelp/xdeskhelp 模块，基于共享内存+信号量（FastIPC）或 nanomsg/nng，PAIR 模式双向通信 |
| 桌面捕获 | 远程桌面显示 | 屏幕图像抓取，支持 DXGI/DD/GDI 等多种方式 | xcapture 模块，支持 DXGI Desktop Duplication、GDI BitBlt、DDraw 等捕获方式，脏区域编码优化 |
| 图像编码 | 远程桌面显示 | 支持 H.264、MJPEG、PLZ、JPEG444 等编码格式 | 使用 x264/libyuv 编码库，支持 H.264（mix264）、MJPEG、PLZ、JPEG444，帧率/码率自适应控制 |
| 分辨率同步 | 远程桌面显示 | 显示器分辨率自适应、多显示器支持 | DesktopLayout 模块处理，支持 SPICE 显示通道分辨率协商，登录分辨率配置 |
| DPI 缩放 | 远程桌面显示 | 高 DPI 显示器缩放支持 | sync_dpi_setting 模块，同步客户端和虚拟机 DPI 设置，支持 Windows DPI 感知 |
| 多显示器支持 | 远程桌面显示 | 多显示器配置，处理显示器位置、主显示器设置 | SPICE 多显示器协议支持，显示器布局管理，主显示器设置 |
| GPU 加速 | 远程桌面显示 | NVIDIA Grid/QXL/IDD 显卡支持，GPU 硬件编码 | VDGAX 模块，支持 NVIDIA NvAPI/NvFBC 硬件捕获和编码，QXL 虚拟显卡，IDD 驱动 |
| 显卡驱动 | 远程桌面显示 | QXL 虚拟显卡驱动，支持 IVSHMEM 通信 | xf86-video-qxl/xf86-video-xspice Xorg 驱动，支持 IVSHMEM 共享内存零拷贝通信 |
| 显示效果优化 | 远程桌面显示 | 壁纸控制、字体平滑、动画效果控制 | display_setting 模块，根据策略禁用/启用桌面壁纸、字体平滑、动画效果 |
| 鼠标输入处理 | 输入事件处理 | 接收客户端鼠标消息，转换为系统鼠标事件 | RVLAgent/xinput 模块，Windows 使用 SendInput API，Linux 使用 uinput 设备注入 |
| 键盘输入处理 | 输入事件处理 | 接收客户端键盘消息，注入系统输入子系统 | SPICE 输入通道接收，Windows 使用 SendInput/keybd_event，Linux 使用 uinput |
| 相对鼠标模式 | 输入事件处理 | 支持相对坐标鼠标模式（游戏等场景） | RelativeMouse 模块，支持相对坐标模式，用于游戏等需要精确控制的应用 |
| 光标同步 | 输入事件处理 | 光标形状和位置同步 | xcapture 光标捕获，SPICE 光标通道传输光标形状和位置 |
| 数位板支持 | 输入事件处理 | Wacom 数位板设备支持 | WacomTablet 模块，支持 Wacom 数位板设备驱动和输入处理 |
| 剪切板双向同步 | 剪切板同步 | 客户端与虚拟机之间的剪切板内容双向同步 | RVLClip/librvlclip 模块，基于 DVC 通道传输，支持格式协商 |
| 多格式支持 | 剪切板同步 | 支持文本、图片、文件等格式 | 支持 UTF-8 文本、BMP/PNG 图片、文件传输，格式 ID 协商机制 |
| 大文件传输 | 剪切板同步 | 大文件分片传输 | 文件分片传输机制，支持大文件分块传输和进度显示 |
| 剪切板审计 | 剪切板同步 | 记录剪切板操作，支持安全审计 | ClipAudit 模块，记录剪切板操作日志，支持安全审计策略 |
| 音频播放重定向 | 音频处理 | 抓取虚拟机音频播放内容发送给客户端 | PlaybackAudioCapture/xsound 模块，WASAPI 环回捕获/PulseAudio 采集，CELT 0.5.1 编码 |
| 音频录制 | 音频处理 | 麦克风输入音频采集 | xsound 模块，麦克风输入采集，支持多种采样率 |
| 音频编码 | 音频处理 | CELT/H.264 音频编解码 | 使用 CELT 0.5.1 编解码器，44100Hz 采样率，支持低延迟音频传输 |
| 打印机代理 | 打印重定向 | 代理客户端打印机，实现虚拟打印 | PrinterProxyAgent 模块，虚拟打印机驱动 + DVC 通道传输 |
| 打印机映射 | 打印重定向 | 客户端打印机与虚拟打印机的映射管理 | PrinterProxyManage 模块，管理打印机映射关系，自动驱动映射 |
| 打印任务处理 | 打印重定向 | 处理具体打印任务的创建、状态跟踪 | ProxyJob 模块，打印任务创建、状态跟踪、完成通知 |
| 打印文件转换 | 打印重定向 | 转换打印文件格式 | RemoteAppPrintConverter 模块，EMF/RAW 格式转换 |
| 端口监视器 | 打印重定向 | 打印端口监视器，实现打印重定向 | PortMonitor 模块，Windows Print Spooler 端口监视器，拦截打印请求 |
| USB 重定向 | 设备重定向 | USB 设备的重定向映射 | SPICE USB 重定向协议，USB 设备热插拔和重定向 |
| 串口重定向 | 设备重定向 | 串口设备重定向到客户端 | RVLSerialRedServer 模块，串口设备虚拟化和重定向 |
| 并口重定向 | 设备重定向 | 并口设备重定向到客户端 | RVLParportRedServer 模块，并口设备虚拟化和重定向 |
| 磁盘映射 | 设备重定向 | 客户端磁盘映射到虚拟机/服务器 | DiskMgrThread 模块，ShareFolders 虚拟磁盘驱动，SRAPDiskDrv 内核驱动 |
| 输入法状态同步 | 输入法同步 | 同步输入法状态给客户端 | VDIME/SfRemoteAppHook 模块，IME 状态同步，候选框位置上报 |
| 输入法位置上报 | 输入法同步 | 上报输入法候选框位置 | 输入法候选框位置捕获和上报，支持多输入法 |
| 输入法钩子 | 输入法同步 | API Hook 实现输入法重定向 | SfRemoteAppHook/RemoteAppApiHook 模块，使用 Microsoft Detours Hook API |
| TSF 框架支持 | 输入法同步 | 支持 TSF 输入框架 | 支持 Windows TSF（Text Services Framework）输入框架 |
| 浏览器流量重定向 | 浏览器重定向 | 将浏览器流量重定向到客户端 | VDBrowserRedir 模块，浏览器流量代理和重定向 |
| Chrome 支持 | 浏览器重定向 | 支持 Chrome 浏览器重定向 | RedirChromeService 模块，Chrome 浏览器代理配置 |
| WebSocket 代理 | 浏览器重定向 | 处理 WebSocket 连接代理 | RedirWebsocket 模块，WebSocket 连接代理 |
| 音频会话重定向 | 浏览器重定向 | 重定向浏览器音频播放 | RedirAudioSession 模块，浏览器音频会话重定向 |
| WFP 网络代理 | 网络代理 | 使用 Windows Filtering Platform 实现网络代理 | VDProxyWfp 模块，使用 Windows WFP 框架实现网络流量过滤和重定向 |
| 流量重定向 | 网络代理 | 将特定网络流量重定向到指定端口 | WfpProxy 模块，基于 WFP 的流量重定向 |
| 代理认证 | 网络代理 | 处理代理连接的认证 | vdProxyAuth 模块，使用 OpenSSL 进行代理认证 |
| 会话创建维护销毁 | 会话管理 | 管理用户会话的完整生命周期 | VDShell/xsessionmgr 模块，Windows Session API 监控会话状态 |
| 会话状态监控 | 会话管理 | 监控用户登录、断连、注销状态 | session_monitor 模块，监控 Windows Session 事件，上报管理平台 |
| 多会话支持 | 会话管理 | 支持多用户同时登录的会话隔离 | Windows Terminal Services 多会话模式，会话隔离 |
| Shell 替代 | 会话管理 | 替代 Windows Explorer 作为用户 Shell | SfRemoteAppShell/xShell 模块，替代 Explorer，管理桌面、托盘、窗口 |
| 远程协助 | 会话管理 | 支持管理员远程协助功能 | RemoteAssistance 模块，生成协助配置文件，支持管理员远程连接 |
| 策略接收解析 | 策略管理 | 接收管理平台下发的策略并解析 | MessageHandle 模块，策略 XML 解析，加密存储 |
| 策略存储恢复 | 策略管理 | 将策略加密存储，支持断线恢复 | 策略加密存储到 current_policy_encrypt.xml，断线后从本地恢复 |
| 策略校验 | 策略管理 | 校验策略 CheckSum 防止篡改 | Xcrypto 加密校验，CheckSum 验证 |
| 应用程序锁策略 | 策略管理 | AppLocker 应用程序白名单/黑名单 | AppLockerScript 模块，Windows AppLocker 策略配置 |
| 单点登录 (SSO) | 用户与域管理 | 实现单点登录功能 | VDsso/EnableSSO 模块，SSO 凭据传递，自动登录 |
| Gina/Credential Provider | 用户与域管理 | 替换 Windows 登录界面 | VDGina/SfGina/SfCredential 模块，自定义 Gina 和凭据提供程序 |
| 域加入管理 | 用户与域管理 | 处理虚拟机加入/退出 AD 域 | JoinADThread 模块，Windows AD API，域加入/退出 |
| 用户管理 | 用户与域管理 | 创建、删除、切换本地用户账户 | UserMgr 模块，Windows User API，本地用户账户管理 |
| 用户配置文件漫游(upm) | 用户配置漫游 | 用户配置文件同步，登录/注销时同步 | sfupm 模块，Windows Roaming Profile，登录/注销时配置同步 |
| 文件夹重定向 | 用户配置漫游 | 重定向桌面、文档等文件夹到网络位置 | FolderRedirectionMgr 模块，Windows Folder Redirection API |
| 配置数据回写 | 用户配置漫游 | 注销时回写配置数据 | DataWriteBack 模块，注销时配置数据回写到网络位置 |
| 共享文件夹 | 共享文件夹与云盘 | 实现共享文件夹功能 | ShareFolders 模块，虚拟磁盘和命名空间扩展 |
| 虚拟磁盘驱动 | 共享文件夹与云盘 | 内核态虚拟磁盘驱动 | SRAPDiskDrv 内核驱动，Windows Driver Framework |
| 云盘映射 | 共享文件夹与云盘 | 将云端存储映射为本地磁盘 | CloudDiskMap 模块，云盘映射为本地磁盘驱动器 |
| 应用发布管理 | 远程应用发布 | 发布远程应用，创建应用入口、图标提取 | sfAgentAppStore 模块，应用列表管理，IconExtractor 图标提取 |
| 进程监控 | 远程应用发布 | 监控远程应用进程状态 | process_monitor 模块，Windows Process API 监控进程状态 |
| 应用商店支持 | 远程应用发布 | 应用商店的应用下载、安装管理 | AgentAppStore 模块，应用商店集成和管理 |
| 系统准备 | 系统管理 | 执行系统准备和初始化配置 | SfSysPrep 模块，虚拟机模板部署时的系统配置 |
| Agent 更新 | 系统管理 | Agent 软件更新升级 | AgentUpdater/AgentUpdaterNew 模块，WinHTTP 下载和更新 |
| 内存盘管理 | 系统管理 | 虚拟内存盘的创建和挂载 | VDRamdiskMgr 模块，虚拟内存盘管理 |
| 电源管理 | 系统管理 | 关机、重启、远程唤醒等操作 | xagent 响应电源管理命令，VDSysProcess 内核驱动支持 |
| 心跳保活 | 系统管理 | 与控制端保持心跳连接 | VMHeartbeat 模块，定时心跳检测，连接状态监控 |
| 进程保护 | 系统管理 | 内核态进程保护，防止被恶意终止 | VDSysProcess 内核驱动，进程保护机制 |
| 服务监控 | 监控与日志 | 监控相关服务的运行状态 | VDMonitor 模块，服务进程状态监控，自动恢复 |
| 注册表监控 | 监控与日志 | 监控关键注册表变化 | RegMonitor 模块，注册表变化监控 |
| iom性能数据上报 | 监控与日志 | 定时上报 CPU、内存、显存、磁盘使用率 | CPdhCounter 模块，PDH 性能计数器采集 |
| 日志收集上报 | 监控与日志 | 收集并上传日志供平台分析 | VDLogTran 模块，日志收集和上传 |
| 日志压缩 | 监控与日志 | 收集并压缩日志文件 | LogCompressionThread 模块，日志压缩和上报 |
| 文件传输 | 文件传输 | 客户端与虚拟机之间的文件传输 | file_xfer 模块，SPICE 文件传输协议，双向传输 |
| 文件导出 | 文件传输 | 导出文件到客户端 | VDFileExport 模块，文件导出到客户端 |
| 电池图标显示 | 辅助功能 | 在托盘区显示虚拟机电池状态 | VDBatteryTray 模块，托盘图标显示 |
| 窗口跟踪 | 辅助功能 | 跟踪窗口状态变化 | VDWinTrack 模块，窗口状态跟踪，WinTrackSocket 通信 |
| 网络配置辅助 | 辅助功能 | 辅助网络配置 | VDNetCfgHelper 模块，网络配置辅助 |
| 光标优化 (AutoCAD/ZWCAD) | 辅助功能 | 优化 CAD 应用中的光标显示 | AutoCadCursorOpt/ZWCadCursorOpt 模块，ObjectARX/zrxsdk CAD 光标优化 |
| 登录界面 | 辅助功能 | LightDM/GTK 登录界面，支持分辨率自适应 | lightdm-gtk-greeter 模块，GTK3 登录界面，分辨率自适应 |
| 极域教育辅助 | 辅助功能 | 教育场景支持 | VDEdu 模块，教育数据/消息通道，教育工具 |

### vdc / qemu 平台功能列表（权威源：`server-platform-*.md`）

> `vdc` 与 `qemu` 的功能点列表分别以 `server-platform-vdc.md`「二、功能列表」与
> `server-platform-qemu.md` 对应章节为**单一权威源**，本文件不再保留副本。

## 关键业务流

### pc（windows、mac、linux）客户端登录流程
```
客户端启动-->连接选路-->连接vdc服务器--->检测更新--->预认证--->主认证-->多因子认证--->密码策略-->获取用户相关的配置-->获取资源列表--->启动timeqry服务--->启动tcmgr服务--->启动托盘--->显示资源列表

```

### pc（windows、mac、linux）浏览器登录流程
```
浏览器访问vdc服务器-->跳转到认证界面-->拉起终端agent，检测更新--->主认证-->多因子认证--->密码策略-->拉起vdi客户端--->获取资源列表--->启动timeqry服务--->启动tcmgr服务--->启动托盘--->显示资源列表

```

### 瘦终端（android4、android8、debian瘦终端）登录流程
```
开机启动终端agent-->连接选路--->连接vdc服务器-->主题检查更新--->rom检测更新--->拉起vdi客户端--->预认证--->主认证-->多因子认证--->密码策略--->启动timeqry服务-->获取用户相关的配置-->获取用户相关的配置-->获取资源列表---->显示资源列表

```

### 客户端（windows、mac、linux、android4、android8、debian瘦终端）注销流程
```
点击注销-->通知已打开的资源会话退出--->向vdc发送注销请求-->等待资源会话退出-->返回认证界面

```

### 客户端（windows、mac、linux、android4、android8、debian瘦终端）访问独享桌面（windows虚拟机、linux虚拟机）资源流程
```
点击独享桌面资源-->向vdc请求该资源配置-->解析配置--->检查虚拟机状态--->拉起资源会话（android4、android8、aphone、iphone是单进程，其它客户端是多进程）--->资源会话初始化--->主通道连接qemu(spice server)--->握手协商--->发送显示配置（分辨率、dpi、分辨率列表、显示器个数等）给虚拟机agent----->其它通道连接和握手协商----->显示通道接收来自qemu(spice server)的图像数据---->图像解码---->显示画面

```

### 客户端（windows、mac、linux、android4、android8瘦终端）访问sbc1远程应用资源流程
```
点击sbc1远程应用资源-->向vdc请求该资源配置-->解析配置--->拉起sbc1远程应用会话--->sbc1远程应用会话初始化---->主通道连接winserver（srapworker或者rdpserver）---->握手协商---->发送startapp消息给sbc1远程应用agent--->sbc1远程应用agent拉起应用---->sbc1远程应用agent把应用的窗口信息（大小、位置、属性）和刷新的画面发给sbc1远程应用会话---->sbc1远程应用会话接收窗口消息---->sbc1远程应用会话创建窗口---->接收应用画面---->显示画面

```

### 客户端（windows、mac、linux）访问sbc2远程应用资源流程
```
点击sbc2远程应用资源-->向vdc请求该资源配置-->解析配置--->拉起sbc2远程应用会话--->sbc2远程应用会话初始化--->主通道连接sbc2远程应用agent---->握手协商---->发送startapp消息给sbc2远程应用agent--->sbc2远程应用agent拉起应用---->sbc2远程应用agent把刷新的画面发给sbc2远程应用会话---->接收应用画面---->把非应用画面设置为透明区--->显示画面

```

### 2D虚拟机画面处理流程
```
虚拟机的画面更新-->虚拟显示驱动（qxl、titangpu）-->qemu（spice server）编码--->qemu（spice server）图像命令发送---->终端资源会话接收数据---->终端资源会话解码---->终端资源渲染图像

```

### 3D虚拟机画面处理流程
```
虚拟机的画面更新-->VDDisplay抓图-->VDDisplay编码--->虚拟显示驱动（qxl/TitanGPU)-->qemu（spice server）显示通道发送图像命令---->终端虚拟机会话显示通道接收数据---->终端虚拟机会话解码---->终端虚拟机会话渲染图像

```

### 虚拟机资源鼠标输入事件流程
```
客户端输入鼠标事件 → 终端虚拟机会话监听到输入事件 → 终端虚拟机会话input通道发送数据→ qemu（spice server）input通道接收input事件 →  virtio-serial端口 → RVLAgent接收 → 系统注入
```

### 虚拟机资源键盘输入事件流程
```
客户端输入键盘事件 → 终端虚拟机会话监听到输入事件 → 终端虚拟机会话input通道发送数据→ qemu（spice server）input通道接收input事件 → qemu ps2键盘中断→虚拟机ps驱动收到input事件
```

### 虚拟机资源音频数据流
```
系统音频 →RDP Server 采集 → 音频通道发送音频数据 → 终端sbc1远程应用会话音频通道接收数据 → sbc1远程应用会话播放音频数据
```

### sbc1资源画面处理流程
```
应用画面变化-->srapworker重新编码--->srapworker发送图像命令---->终端sbc1远程应用会话接收数据---->终端sbc1远程应用会话解码---->终端sbc1远程应用会话渲染图像

```

### sbc1资源输入事件流程
```
客户端输入事件 → 终端sbc1远程应用会话监听到输入事件 → 终端sbc1远程应用会话input通道发送数据→ srapworker转发数据给RDP Server→RDP Server处理输入事件→注入系统
```

### sbc1资源音频数据流
```
系统音频 →RDP Server 采集 → 音频通道发送音频数据 → 终端sbc1远程应用会话音频通道接收数据 → sbc1远程应用会话播放音频数据
```

### sbc2资源画面处理流程
```
应用画面变化-->xcapture 抓取 → 编码（H264/PLZ/JPEG）
    → IPC 共享内存 → xhost 显示通道---->终端sbc2远程应用会话显示通道接收数据---->终端sbc2远程应用会话sdx-client解码---->终端sbc2远程应用会话sdx-client渲染图像

```

### sbc2资源输入事件流程

```
客户端输入事件 → 终端sbc2远程应用会话监听到输入事件 → 终端sbc2远程应用会话input通道发送数据→ xhost输入通道收到数据 → → xinput 处理输入事件 → 系统注入（uinput/Windows API）
```

### sbc2资源音频数据流

```
系统音频 → xsound 采集 → CELT 编码 → IPC 共享内存 → xhost 音频通道发送音频数据 → 终端sbc2远程应用会话音频通道接收数据 → sbc2远程应用会话播放音频数据
```

### 虚拟机的主通道业务数据流
```
用户会话agent (vdagent.exe)  ←→  命名管道  ←→  系统服务agent (RVLAgent.exe)  ←→  virtio-serial端口  ←→  qemu（SPICE Server） ←→ 网络（直连、VDC代理、AD代理） ←→ 虚拟机会话（SfSpiceSession、RVLSession、vdi_session）

```

### VDC代理业务数据流
```
资源会话（sbc1远程应用、sbc2远程应用、虚拟桌面、纳管pc）←--tcp--→ vdc设备 ←--tcp--→资源服务器（qemu、srapworker、rdpserver、xhost）

```

### AD代理业务网络数据流
```
资源会话（sbc1远程应用、sbc2远程应用、虚拟桌面、纳管pc）←--tcp--→ AD（负载均衡）设备 ←--tcp--→资源服务器（qemu、srapworker、rdpserver、xhost）

```

### 视频重定向流程
```
windows虚拟机的播放器←→SRAPMMRFilter → DirectShow过滤器 → 拦截标准视频播放←→DVCHost ←→ virtio-serial端口  ←→  qemu（SPICE Server） ←→ mmr视频重定向通道（直连、VDC代理、AD代理） ←→ 客户端的虚拟机会话←→ mmr
```

### H5视频重定向流程
```
windows虚拟机的chrome浏览器 ←→ 浏览器插件 ←→ electron浏览器 ←→ ChromeMMRFilter ←→ 拦截Chrome视频渲染←→DVCHost ←→ virtio-serial端口  ←→  qemu（SPICE Server） ←→ mmr视频重定向通道（直连、VDC代理、AD代理） ←→ 客户端的虚拟机会话←→ mmr
```

### 网页重定向流程
```
windows虚拟机的chrome浏览器 ←→ 浏览器插件 ←→ VDBrowserRedir ←→ DVCHost ←→ virtio-serial端口  ←→  qemu（SPICE Server） ←→ 页面重定向通道（直连、VDC代理、AD代理） ←→ 客户端的虚拟机会话 ←→ electron浏览器
```

### 高拍仪优化流程
```
客户端camera设备插 → USB设备策略过滤 → 调用uvc抓图 → 图像jpeg/h264编码 ←→ usb camera通道 → qemu（SPICE Server）→ 图像jpeg/h264解码 → usb设备 → 虚拟机内部的uvc驱动 → 视频软件
```

### usb设备映射流程
```
客户端USB设备插入 → 客户端检测USB设备 → USB设备策略过滤 ←→ USB通道 ←→ qemu（SPICE Server）←→ usb虚拟设备 ←→ 虚拟机内部usb设备驱动 ←→ 应用软件

```

### 串口设备映射流程
```
客户端串口设备 → 客户端检测串口设备 ←→ 建立串口动态通道 ←→  qemu（SPICE Server）←→ virtio-serial端口  ←→ RVLSerialRedServer ←→ 虚拟机的串口驱动
```

### 并口设备映射流程
```
客户端并口设备 → 客户端检测并口设备 ←→ 建立并口串口通道 ←→  qemu（SPICE Server）←→ virtio-serial端口 ←→ RVLParportRedServer模块 ←→ 虚拟机的并口驱动
```

### 极域广播数据处理流程
```
虚拟机内部的极域广播软件 → edushell → eduDataChannel/eduMsgChannel ←→ DVCHost ←→ virtio-serial端口 ←→  qemu（SPICE Server） ←→ redu动态通道 ←→ 资源会话进程
```

### 课程表切换流程
```
课程切换服务端 → 点击切换课程 → vdc → vdc的edu_coursed → vdc的tcmgrdutil → vdc的tcmgrd → 终端的TcAgent → 客户端自动登陆认证 → 客户端自动打开课程对应的虚拟机 
```

### 水印刷新流程
```
客户端打开资源 → 检查vdc下发的水印配置 → 创建水印窗口 → 生成水印图像 → 渲染水印图像
```

### 网络探测处理流程
```
客户端打开虚拟机资源 → 连接资源服务器的5500端口 → 启动定时器 → 每秒钟发送一个网络探测数据包给资源服务器 → 接收响应数据包 → 统计发送~收到的时间 → 计算本次探测的延时
```

### 剪贴板映射流程
```
客户端打开虚拟机资源 ←→ 检查vdc下发的剪贴板配置 ←→ 监听系统剪贴板事件 ←→ 建立剪贴板动态通道 
监听到剪贴板事件 ←→ 向虚拟机发送剪贴板数据格式  ←→ 虚拟机检查数据格式是否支持  ←→ 请求剪贴板数据  ←→ 把数据写入剪贴板
```

### 磁盘映射处理流程
```
客户端打开虚拟机资源 ←→ 检查vdc下发的磁盘映射配置 ←→ 磁盘映射动态通道 ←→ qemu（SPICE Server）←→ virtio-serial端口 ←→  虚拟机的磁盘映射驱动 ←→ 虚拟机的磁盘映射服务
```

### 虚拟打印处理流程
```
客户端打开虚拟机资源 ←→ 检查vdc下发的虚拟打印配置 ←→ 打印机动态通道 ←→ qemu（SPICE Server）←→ virtio-serial端口 ←→ 虚拟机的RVLAgent
```

### 分辨率、dpi同步流程
```
客户端打开虚拟机资源 ←→ 获取本机分辨率列表、分辨率、dpi ←→ 主通道 ←→ qemu（SPICE Server）←→ virtio-serial端口 ←→ 虚拟机的RVLAgent ←→ 设置系统的分辨率列表、分辨率、dpi
```

### 单点登录（sso）流程
```
客户端打开虚拟机资源 ←→ 检查vdc下发的单点登录信息（账号、密码等）  ←→ 主通道 ←→ qemu（SPICE Server）←→ virtio-serial端口 ←→ 虚拟机的RVLAgent ←→ 登录虚拟机
```

