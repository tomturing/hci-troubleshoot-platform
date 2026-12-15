# sdx Agent 平台架构知识库

# 项目简介
SDX 是深信服桌面虚拟化（VDI）产品的核心协议组件，采用 SPICE 协议实现sbc
2远程应用资源连接。项目采用 C++17 开发，包含多个独立的进程模块，通过 IPC（进程间通信）和共享内存协作完成远程桌面功能。支持 Windows 和 Linux 双平台。
xdesk 是深信服桌面虚拟化（VDI）产品的 Windows工作站、sbc2远程应用的代理组件，采用 C++ 开发，包含多个独立进程模块，通过 IPC（进程间通信）协作完成虚拟桌面的接入、远程应用、策略管理、用户配置漫游等功能。

## 模块列表

### xdesk 仓库模块

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|----------|--------|--------|
| xsessionmgr | xsessionmgr.exe | 会话管理器，管理多会话的创建、销毁和消息分发，支持最多200个并发会话 | `<rcserver代码路径>/xsessionmgr` | sessionmgr.log |
| xservice | xservice.exe | Windows服务管理模块，负责Agent服务的安装、卸载和运行 | `<rcserver代码路径>/xservice` | app_xservice.log |
| xdvc | xclip.exe | 剪贴板同步模块，实现客户端与虚拟机之间的剪贴板数据同步 | `<rcserver代码路径>/xdvc/xclip` | app_xclip.log |
| ShareFolders | SRAPDiskService.exe | 共享文件夹模块，提供虚拟机与客户端之间的文件共享能力 | `<rcserver代码路径>/ShareFolders` | app_srapdisk.log |
| sfupm | upmsvc.dll | 用户配置漫游模块，实现用户配置文件的漫游和同步 | `<rcserver代码路径>/sfupm` | upmanagement.log (在 upm/ 目录下) |
| xRemoteApp | xShell.exe | 远程应用Shell模块，负责应用发布后的界面显示和交互 | `<rcserver代码路径>/xRemoteApp/xShell` | app_xshell.log |
| VDSysProcess | VDSysProcess.sys | 系统进程驱动，包含进程注入、系统监控等内核级功能 | `<rcserver代码路径>/xDriver/VDSysProcess` | -（内核驱动，日志通过内核调试通道输出） |
| VDThunk | VDThunk.dll | 用户态调用桥接库，提供用户态到内核驱动的调用接口 | `<rcserver代码路径>/xDriver/VDSysProcess/VDThunk` | -（动态库，日志集成到宿主进程） |
| minifilter | minifilter.sys | 文件系统微过滤驱动，实现文件系统级别的监控和拦截 | `<rcserver代码路径>/xDriver/minifilter` | -（内核驱动，日志通过内核调试通道输出） |
| SfSysPrep | SfSysPrep.sys | 系统准备驱动，提供虚拟化环境检测和系统初始化 | `<rcserver代码路径>/xDriver/SfSysPrep` | -（内核驱动，日志通过内核调试通道输出） |
| xdeskhelp | xdeskhelp.dll | IPC通信辅助库，提供进程间通信能力（基于NNG框架） | `<rcserver代码路径>/xdeskhelp` | app_xdhelp.log |
| MessageHandle | MessageHandle.dll | 消息处理模块，负责消息的序列化和反序列化 | `<rcserver代码路径>/MessageHandle` | 无(静态库) |
| common | common.lib | 公共基础库，包含日志(spdlog)、IPC、Spice协议等基础设施 | `<rcserver代码路径>/common` | 无(静态库) |
| xproto | xproto.lib | 协议定义模块，定义各模块间通信的protobuf协议 | `<rcserver代码路径>/xproto` | 无(静态库) |
| VDHelper | VDesktopHelper.exe | 虚拟桌面辅助工具，提供托盘图标和用户交互界面 | `<rcserver代码路径>/pack/MsiPack/VDHelper` | -（日志输出到 app_console.log 或系统日志） |
| SRAPDiskDrv | SRAPDiskDrv.sys | 共享文件夹内核驱动，基于VirtualBox VBoxSF实现 | `<rcserver代码路径>/ShareFolders/SRAPDiskDrv` | -（内核驱动，日志通过内核调试通道输出） |
| SRAPDiskNP | SRAPDiskNP.dll | 共享文件夹命名空间扩展 | `<rcserver代码路径>/ShareFolders/SRAPDiskNP` | -（动态库，日志集成到宿主进程） |
| Installer | Installer.exe | 共享文件夹安装程序 | `<rcserver代码路径>/ShareFolders/Installer` | -（安装程序，日志输出到 app_install.log） |

#### sbcagent 子模块

| 子模块名称 | 输出文件 | 描述 | 源码路径 | 日志文件 |
|--------|----------|------|-------|--------|
| SfRemoteAppAgent | SfRemoteAppAgent.exe | 远程应用代理核心 | `<rcserver代码路径>/sbcagent/SfRemoteAppAgent` | app_agent.log（`rapp\SYSTEM\`） |
| xAppInit | xAppInit.dll | 应用初始化 | `<rcserver代码路径>/sbcagent/xAppInit` | app_init.log（`rapp\SYSTEM\`） |
| xAppApiHook | xAppApiHook.dll | API钩子注入（基于Detours） | `<rcserver代码路径>/sbcagent/xAppApiHook` | -（日志集成到被注入的宿主进程） |
| xAppHook | xAppHook.dll | 输入法相关的应用钩子 | `<rcserver代码路径>/sbcagent/xAppHook` | -（日志集成到被注入的宿主进程） |
| xAppTSF | SangforTSF.dll | 文本服务框架 | `<rcserver代码路径>/sbcagent/xAppTSF` | -（日志集成到宿主进程） |
| xAppIME | SangforIME.dll | 输入法管理 | `<rcserver代码路径>/sbcagent/xAppIME` | app_ime.log（`xdesk\SYSTEM\` 或 `xdesk\<username>\`） |
| xAppWatermark | xAppWatermark.exe | 水印功能，废弃模块，不再使用 | `<rcserver代码路径>/sbcagent/xAppWatermark` | -（日志集成到 `app_shell.log`） |
| RemoteAppPrintConverter | RemoteAppPrintConverter.exe | 打印转换器 | `<rcserver代码路径>/sbcagent/RemoteAppPrintConverter` | app_printconv.log（`rapp\<username>\`） |
| RemoteAppPrintUpdate | RemoteAppPrintUpdate.exe | 打印更新 | `<rcserver代码路径>/sbcagent/RemoteAppPrintUpdate` | app_printud.log（`rapp\SYSTEM\`） |
| RemoteAppPrintUI | RemoteAppPrintUI.exe | 打印界面 | `<rcserver代码路径>/sbcagent/RemoteAppPrintUI` | -（日志集成到 `app_printud.log` 或系统日志） |
| PortMonitor | portmon.dll | 端口监控 | `<rcserver代码路径>/sbcagent/PortMonitor` | app_monitor.log（`rapp\SYSTEM\`） |
| UserMgrUninstall | UserMgrUninstall.exe | 用户管理卸载 | `<rcserver代码路径>/sbcagent/UserMgrUninstall` | app_ud.log（`rapp\SYSTEM\`） |
| SangforTSFInstall | SangforTSFInstall.exe | TSF安装 | `<rcserver代码路径>/sbcagent/SangforTSFInstall` | -（安装程序，日志集成到 `app_install.log`） |
### sdx 仓库模块

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|----------|--------|--------|
| sdxhost | sdxhost.exe (Windows) / sdxhost (Linux) | VDI桌面协议主机端服务，管理客户端连接、会话、通道和服务协调，是SPICE协议服务端的核心实现，监听端口8800-8809 | `<sdx代码>/xhost` | sdx_<username>.log (在 xdesk/SYSTEM/ 下) |
| sdxcapture | sdxcapture.exe (Windows) / sdxcapture (Linux) | 屏幕捕获模块，负责桌面图像采集、编码和传输，支持DXGI/DOD/IDD/DMD多种捕获方式和硬件加速编码 | `<sdx代码>/xcapture` | -（日志通过 xutil 日志系统输出到 sdxhost 或 syslog） |
| sdxinput | sdxinput.exe (Windows) / sdxinput (Linux) | 输入处理模块，负责键盘鼠标输入的接收和注入系统，支持Win32 API和内核驱动两种注入方式 | `<sdx代码>/xinput` | -（日志通过 xutil 日志系统输出到 sdxhost 或 syslog） |
| sdxsound | sdxsound.exe (Windows) / sdxsound (Linux) | 音频处理模块，负责音频播放采集和录音传输，支持CELT编解码和WASAPI/sdxendp两种音频后端 | `<sdx代码>/xsound` | -（日志通过 xutil 日志系统输出到 sdxhost 或 syslog） |
| sdxconf | sdxconf.exe (Windows) / sdxconf (Linux) | 配置管理工具，提供配置查询、修改、SDX ID查询和进程间通信管理 | `<sdx代码>/xconf` | -（命令行工具，日志输出到 stderr/stdout） |
| sdxhelp | sdxhelp.dll (Windows) / libsdxhelp.so (Linux) | 帮助库模块，提供DVC通道、会话管理和P2P消息通信接口（ISdxSession/ISdxDvcChannel/ISdxUtil），供第三方应用集成 | `<sdx代码>/xhelp` | -（动态库，日志集成到宿主进程） |
| mixenc | mixenc.dll (Windows) / libmixenc.so (Linux) | 混合编码库，实现 H.264/AVC + PLZ(JPEG) 双流编码（MIX264），支持NVENC硬件加速和分区并行编码 | `<sdx代码>/xcapture/encoder/mixenc` | -（动态库，无独立日志文件） |
| xDeskProvider | xDeskProvider.dll | Windows RDS协议提供者，实现IWRdsProtocolManager等COM接口，用于虚拟桌面接入 | `<sdx代码>/xapp/sbc/xDeskProvider` | -（COM DLL，日志集成到 rds 事件日志） |
| xRemoteAppHook | xRemoteAppHook.dll (x64) / xRemoteAppHook32.dll (x86) | 远程应用窗口Hook库，使用Detours框架Hook Windows API实现窗口透明化、任务栏管理、显示器配置保护 | `<sdx代码>/xapp/sbc/xRemoteAppHook` | -（Hook DLL，日志集成到宿主进程） |
| xRemoteAppInit | xRemoteAppInit.exe (x64) / xRemoteAppInit32.exe (x86) | 远程应用初始化进程，管理进程启动和UAC切换，注入xRemoteAppHook DLL到目标进程 | `<sdx代码>/xapp/sbc/xRemoteAppInit` | app_init32.log / app_init64.log |
| xRemoteAppShell | xRemoteAppShell.exe | 远程应用Shell进程，提供远程应用的Shell环境，管理桌面代理窗口、进程生命周期、托盘代理、区域计算 | `<sdx代码>/xapp/sbc/xRemoteAppShell` | app_xshell.log（与 xRemoteApp 共用） |
| xRemoteAppStarter | xRemoteAppStarter.exe | 远程应用启动器，启动和管理远程应用进程，通过SBC IPC通信接收启动命令 | `<sdx代码>/xapp/sbc/xRemoteAppStarter` | -（日志集成到 app_xshell.log 或系统日志） |
| sdxendp | sdxendp.dll | 音频端点设备DLL，提供虚拟音频端点设备管理（IAudioEndpoint），与Windows音频引擎集成 | `<sdx代码>/xapp/sbc/sdxendp` | -（DLL，日志集成到宿主进程 sdxsound） |
| xutil | 头文件库（无独立编译输出） | 公共工具库，提供事件循环(TaskQueue)、配置管理(ConfBaseDouble)、日志(fipc::Logger)、崩溃处理(xcrash)、FastIPC等基础工具 | `<sdx代码>/xutil` | -（基础库，无独立日志文件） |
| xproto | 头文件库（无独立编译输出） | 协议定义模块，包含Spice协议和xDesk私有协议定义（captureproto/inputproto/soundproto/xhelp_proto等12个协议头文件） | `<sdx代码>/xproto` | -（头文件库，无独立日志文件） |

#### sdx 内核驱动模块

| 模块名称 | 输出文件 | 模块描述 | 源码路径 |
|--------|----------|----------|--------|
| xDeskBus | xDeskBus.sys | Windows总线驱动，枚举和管理虚拟显示设备PDO | `<sdx代码>/drivers/windows/xCapture/xDeskBus` |
| xTitanGPU | xTitanGPU.sys | NVIDIA GPU虚拟化显示驱动（DOD），用于vGPU场景，通过IOCTL提供分辨率设置和抓图接口 | `<sdx代码>/drivers/windows/xCapture/xTitanGPU` |
| xProxyGPU | xProxyGPU.dll | 间接GPU显示驱动，支持GPU加速捕获和SwapChain处理 | `<sdx代码>/drivers/windows/xCapture/xProxyGPU` |
| xDeskIdd | xDeskIdd.dll | Indirect Display Driver，支持GPU加速的间接显示驱动，通过共享内存传输图像 | `<sdx代码>/drivers/windows/xCapture/xDeskIdd` |
| xDeskUdd | xDeskUdd.dll | User Mode Display Driver (UDD)，用于镜像驱动的用户态显示驱动 | `<sdx代码>/drivers/windows/xCapture/xDeskUdd` |
| xDeskVideoMiniport | xDeskVideoMiniport.sys | 视频微型端口驱动，配合镜像驱动使用 | `<sdx代码>/drivers/windows/xCapture/xDeskVideominiport` |
| hidriver | hidriver.sys | Windows HID设备内核驱动，用于输入设备（键盘/鼠标）重定向 | `<sdx代码>/drivers/windows/hidriver` |
| sdxinput | sdxinput.sys | Windows输入设备内核驱动，通过IOCTL注入键鼠事件，支持桌面和SBC两种设备发现模式 | `<sdx代码>/drivers/windows/sdxinput/sdxinput` |
| sdxtsinpt | sdxtsinpt.sys | Windows终端服务输入驱动（x64专用），用于RDS场景下的输入注入 | `<sdx代码>/drivers/windows/sdxinput/sdxtsinpt` |
| DriverInstallService | DriverInstallService.exe | Windows服务程序，管理驱动的安装和卸载 | `<sdx代码>/drivers/windows/DriverInstallService` |

## 功能列表

### xdesk 功能


#### 会话管理功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 会话创建 | xsessionmgr | 创建并管理多个桌面会话实例，支持最多200个并发会话 | xdeskhelp |
| 会话销毁 | xsessionmgr | 销毁已结束的会话，释放资源 | 无 |
| 会话消息分发 | xsessionmgr | 将消息分发到对应的会话处理 | xdeskhelp |
| 会话超时管理 | xsessionmgr | 超时会话自动清理，默认1440分钟 | 无 |
| 用户策略请求 | xsessionmgr | 处理用户策略请求并返回 | xdeskhelp |
| DVC通道管理 | xsessionmgr | 管理桌面虚拟通道连接 | common |

#### 远程应用功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 应用发布 | sbcagent/SfRemoteAppAgent | 发布指定应用到客户端 | xsessionmgr |
| 应用卸载 | sbcagent/SfRemoteAppAgent | 卸载已发布的远程应用 | 无 |
| 进程监控 | sbcagent/SfRemoteAppAgent | 监控远程应用进程状态 | xDriver/VDSysProcess |
| 域加入 | sbcagent/SfRemoteAppAgent | 自动加入AD域 | 无 |
| 磁盘映射 | sbcagent | 映射客户端磁盘到虚拟机 | xRemoteApp/xShell |
| 隐藏本地磁盘 | xRemoteApp/xShell/HideLocalDisk | 隐藏虚拟机本地磁盘 | 无 |
| 云盘映射 | xRemoteApp/xShell/CloudDiskMap | 映射云存储为本地磁盘 | 无 |
| 打印重定向 | xRemoteApp/xShell/print | 重定向打印任务到客户端打印机 | RemoteAppPrintConverter |
| 打印转换 | sbcagent/RemoteAppPrintConverter | 转换打印文件格式 | 无 |
| 输入法同步 | xRemoteApp/xShell/ime | 同步客户端输入法状态 | xAppIME |
| API钩子注入 | sbcagent/xAppApiHook | 注入API钩子实现功能拦截 | xDriver/VDSysProcess |
| 应用初始化 | sbcagent/xAppInit | 远程应用启动初始化 | 无 |
| TSF文本服务 | sbcagent/xAppTSF | 文本服务框架支持 | 无 |
| 端口监控 | sbcagent/PortMonitor | 监控指定端口状态 | 无 |
| 桌面代理 | xRemoteApp/xShell/DesktopProxy | 代理桌面会话交互 | 无 |

#### 用户管理功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 单点登录 | xsso/xsso | 实现Windows自动登录，通过凭证提供者实现 | xassist |
| 用户创建 | xsso/xsso | 根据VDC下发信息创建本地用户 | 无 |
| 密码同步 | xsso/xsso | 同步用户密码到本地账户 | 无 |
| 凭证提供者 | xsso/xsso | Windows登录凭证提供者实现，支持ICredentialProvider接口 | 无 |
| 登录信息获取 | xsso/xsso | 从共享内存获取登录信息 | xassist |
| 用户配置漫游 | sfupm | 登录时漫游用户配置，登出时回写 | common |
| 文件夹重定向 | sfupm | 重定向用户文件夹到网络位置 | 无 |
| 用户权限同步 | sfupm | 同步用户权限设置 | 无 |
| 漫游条件检测 | sfupm | 检测是否满足漫游条件 | 无 |
| 注册表授权管理 | sfupm | 管理注册表授权 | 无 |
| 策略路径引擎 | sfupm/policypathengine | 解析和处理漫游策略路径 | 无 |
| UPM进度上报 | xdeskhelp | 上报用户配置漫游进度到客户端 | xsessionmgr |

#### 数据同步功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 剪贴板同步 | xdvc/xclip | 同步剪贴板内容（文本、文件、图片），支持多种格式 | common |
| 文件共享 | ShareFolders | 虚拟机与客户端文件共享 | ShareFolders/SRAPDiskDrv |
| 共享文件夹映射管理 | ShareFolders | 管理主机与虚拟机之间的共享文件夹映射关系 | VBox HGCM服务 |
| 共享文件夹创建 | ShareFolders | 在共享文件夹中创建文件或目录 | 映射管理模块 |
| 共享文件夹读取 | ShareFolders | 从共享文件夹中读取文件内容，支持缓存优化 | 映射管理模块、IO缓存模块 |
| 共享文件夹写入 | ShareFolders | 向共享文件夹中写入文件内容 | 映射管理模块 |
| 共享文件夹目录列表 | ShareFolders | 枚举共享文件夹中的目录内容 | 映射管理模块 |
| 共享文件夹信息查询 | ShareFolders | 查询文件或目录的属性信息 | 映射管理模块 |
| 共享文件夹删除 | ShareFolders | 删除共享文件夹中的文件或目录 | 映射管理模块 |
| 共享文件夹重命名 | ShareFolders | 重命名或移动共享文件夹中的文件或目录 | 映射管理模块 |
| 共享文件夹文件锁 | ShareFolders | 对共享文件夹中的文件进行区域锁定或解锁 | 映射管理模块 |
| 共享文件夹驱动 | ShareFolders/SRAPDiskDrv | 内核驱动实现共享文件夹访问，基于VirtualBox HGCM | 无 |
| 共享文件夹服务 | ShareFolders/SRAPDiskService | 用户态服务管理共享文件夹 | ShareFolders/SRAPDiskDrv |
| 读缓存管理 | SRAPDiskDrv | 缓存共享文件夹的文件读取数据，减少IO操作，最大32KB×32项 | 内核驱动框架 |
| 文件标准信息缓存 | SRAPDiskDrv | 缓存文件的FILE_STANDARD_INFORMATION信息 | 内核驱动框架 |
| 缓存清理线程 | SRAPDiskDrv | 定期清理过期的缓存数据，超时时间1000ms | 无 |

#### 系统服务功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 服务安装 | xservice | 安装Agent为Windows服务 | 无 |
| 服务卸载 | xservice | 卸载Agent服务 | 无 |
| 服务监控 | xservice | 监控关键服务状态并自动恢复 | common |
| 进程注入 | xDriver/VDSysProcess | 内核级进程监控和注入 | 无 |
| 系统锁定 | xDriver/VDSysProcess | 锁定系统防止非法操作 | 无 |
| 进程哈希验证 | xDriver/VDSysProcess | 验证进程完整性 | 无 |
| 文件系统过滤 | xDriver/minifilter | 文件系统微过滤驱动，监控文件操作 | 无 |
| 系统准备 | xDriver/SfSysPrep | 虚拟化环境检测和系统初始化 | 无 |

#### 通信与消息功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| IPC通信 | xdeskhelp | 进程间消息传递，基于NNG框架实现Req/Rep模式 | common |
| 消息封装 | MessageHandle | 消息的序列化和反序列化 | 无 |
| 客户端连接管理 | ShareFolders | 管理虚拟机客户端与共享文件夹服务的连接 | VBox HGCM框架 |
| HGCM服务加载 | ShareFolders | 初始化并加载共享文件夹HGCM服务 | VBox HGCM框架 |
| UPM策略请求 | xdeskhelp | 向VDC请求用户配置漫游策略 | xsessionmgr |

#### 辅助功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| Agent更新 | xassist | 支持VDC下发Agent升级包并自动更新 | xagent |
| GPU信息采集 | xassist | 采集NVIDIA GPU信息 | 无 |
| 日志压缩 | xassist | 压缩历史日志节省空间 | 无 |
| 服务监控 | xassist | 监控关键服务运行状态 | 无 |
| WMI查询 | xassist | 通过WMI查询系统信息 | 无 |
| Spice事件处理 | xassist | 处理Spice协议事件 | common/spice |
| 调试日志输出 | common | 输出调试日志到DebugView或会话日志，基于spdlog | 无 |
| 会话日志写入 | common | 将日志写入会话内存供后续读取分析 | 会话管理模块 |
| 日志级别控制 | common | 支持DEBUG/INFO/WARN/ERROR四级日志级别 | 无 |
| AES加密 | common | 提供AES安全加密功能 | 无 |

### sdx 功能

#### 显示相关功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 屏幕采集 | sdxcapture | 采集服务端桌面屏幕内容，支持最多2个显示器，通过 FastIPC "capturechannel" 发送编码后的帧数据给 sdxhost | sdxhost |
| DXGI 捕获 | sdxcapture | 使用 DXGI Desktop Duplication API 捕获 Windows 桌面，支持GPU加速 | Windows 图形 API |
| DOD 捕获 | sdxcapture | 使用 Display Only Driver 模式捕获桌面，通过IOCTL与xTitanGPU驱动通信 | xTitanGPU.sys |
| IDD 捕获 | sdxcapture | 使用 Indirect Display Driver 模式捕获桌面，通过共享内存与xDeskIdd通信，支持GPU加速 | xDeskIdd.dll |
| DMD 捕获 | sdxcapture | 使用远程桌面服务镜像驱动捕获桌面，用于RDS场景，通过Escape调用与驱动通信 | xDeskUdd.dll, xDeskVideoMiniport.sys |
| 自动检测显示模式 | sdxcapture | 自动检测可用的显示捕获方式（DXGI/DOD/IDD/DMD/NvGRID），按优先级选择最佳方案 | 无 |
| H.264 硬件编码 | mixenc | 使用 NVIDIA NVENC 进行 H.264/AVC 硬件加速编码，支持420/444格式 | NVIDIA NVENC |
| PLZ 软件编码 | mixenc | 使用 JPEG 编码进行软件编码，支持420/444格式，用于小图片和补帧 | libjpeg-turbo |
| MIX264 双流编码 | mixenc | 同时输出 H.264 和 PLZ(JPEG) 双流数据（SdxMixFrame），客户端可选择解码方式 | x264, libjpeg-turbo |
| 分区并行编码 | mixenc | 支持将画面分成多个分区并行编码（b_slice_mode），提升编码效率 | 无 |
| 帧平滑处理 | sdxcapture | 对捕获的帧进行插帧平滑处理（smooth模块），提升显示流畅度 | 无 |
| 帧队列管理 | sdxcapture | 管理帧队列，处理 ACK 反馈和丢帧策略，支持IDR帧请求 | 无 |
| FQPC 视频策略 | sdxcapture | 柔性带宽质量控制（FQPC），支持平衡/画质优先/帧率优先三种策略 | 无 |
| 多显示器管理 | sdxcapture | 支持最多2个显示器配置和热插拔，动态调整显示区域 | 显示器驱动 |
| 分辨率设置 | sdxcapture | 动态设置显示器分辨率和刷新率，支持最高8K(7680x4320)分辨率 | 显示驱动 |
| 光标捕获 | sdxcapture | 捕获和同步鼠标光标图像和位置，支持光标缓存和可见性控制 | 无 |
| 脏矩形处理 | sdxcapture | 只捕获和传输变化的屏幕区域，优化带宽使用 | 无 |
| SBC区域管理 | sdxcapture | 管理SBC场景下的桌面区域，通过共享内存传递区域数据 | xrdsproto |
| 渐进显示 | sdxcapture | 支持渐进性显示，先发送低质量图像再逐步提升 | 无 |
| 补帧机制 | sdxcapture | 当图像长时间无变化时触发补帧，使用JPEG444高质量编码 | 无 |
| 显示通道服务 | sdxhost/display | 管理 SPICE 显示通道，接收 sdxcapture 的帧数据发送给客户端 | sdxcapture |
| 光标同步 | sdxhost/display | 同步服务端鼠标光标位置和形状到客户端 | 无 |
| 带宽统计与反馈 | sdxhost/display | 统计显示通道的网络带宽使用情况，反馈给编码模块进行码率调整 | 无 |

#### 输入相关功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 键盘输入注入 | sdxinput | 接收客户端键盘输入事件，注入到服务端操作系统 | sdxhost |
| 鼠标输入注入 | sdxinput | 接收客户端鼠标移动、点击、滚轮事件，注入到服务端操作系统 | sdxhost |
| Win32 API输入注入 | sdxinput | 使用SendInput() API注入键鼠事件 | Windows API |
| 内核驱动输入注入 | sdxinput | 通过sdxinput内核驱动DeviceIoControl注入键鼠事件，绕过会话隔离 | sdxinput.sys |
| 键盘 LED 同步 | sdxinput | 同步键盘 NumLock/CapsLock/ScrollLock LED状态到客户端 | 无 |
| 光标位置反馈 | sdxinput | 反馈服务端光标位置给客户端进行同步 | sdxhost |
| 相对鼠标模式 | sdxinput | 支持相对鼠标移动模式，禁用系统鼠标加速 | 无 |
| DPI感知处理 | sdxinput | 支持Per-Monitor DPI感知，正确处理不同DPI缩放下坐标映射 | Windows Shcore.dll |
| 显示器旋转处理 | sdxinput | 支持90/180/270度显示器旋转的坐标变换 | 无 |
| 输入通道服务 | sdxhost/input | 管理 SPICE 输入通道，接收客户端键鼠消息并转发给 sdxinput | sdxinput |

#### 音频相关功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 音频播放 | sdxsound | 接收客户端音频数据，解码后播放到服务端扬声器 | sdxhost |
| 音频录制 | sdxsound | 采集服务端麦克风音频，编码后发送给客户端 | sdxhost |
| 音频编解码 | sdxsound | 使用 CELT 0.5.1 编解码音频数据 | celt051 |
| WASAPI音频捕获 | sdxsound | 使用Windows Audio Session API捕获和播放音频 | Windows Core Audio |
| sdxendp音频端点 | sdxsound | 通过sdxendp虚拟音频端点设备捕获/播放音频，用于RDS场景 | sdxendp.dll |
| 音量控制 | sdxsound | 同步和控制系统音量、静音状态 | 无 |
| 音频通道服务 | sdxhost/sound | 管理 SPICE 音频通道，协调 sdxsound 进程处理播放和录制数据 | sdxsound |

#### 会话与通道功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| USB 重定向 | sdxhost/usb | 将客户端 USB 设备重定向到服务端，支持热插拔 | usbredir |
| VDAgent消息处理 | sdxhost/vdagent | 处理客户端 Agent 消息，包括分辨率同步、剪贴板、策略下发等 | sdxhost |
| 剪贴板同步 | sdxhost/vdagent | 同步服务端和客户端剪贴板内容 | VDAgent |
| 动态虚拟通道管理 | sdxhost/xdvc | 管理动态虚拟通道（DVC），支持第三方扩展通道 | sdxhelp |
| 会话管理 | sdxhost/session | 管理远程桌面会话生命周期 | sdxhost |
| sdxn网络管理 | sdxhost | 管理SDX网络连接，支持TCP/SDT传输，监听端口8800+ | sdx-net |
| 主服务协调 | sdxhost/main | sdxhost 主进程，启动并协调各子通道服务 | display, input, sound, usb, vdagent |
| 防火墙规则管理 | sdxhost | 自动添加xhost到Windows防火墙白名单 | Windows Firewall API |
| 阻止系统休眠 | sdxhost | 在远程桌面会话期间阻止系统进入休眠状态 | Windows Power Management |
| OS会话管理 | sdxhost/os-session | 管理Windows/Linux操作系统会话，处理用户登录认证 | session |
| SPICE能力协商 | sdxhost/spice | 处理SPICE协议能力协商 | 无 |
| 连接状态上报 | sdxhost | 通过IPC向VDC上报连接状态和心跳 | VDC |

#### 辅助库与协议功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| P2P 消息通信 | sdxhelp | 提供进程间点对点消息通信能力，基于共享内存的无锁环形缓冲区 | 共享内存 |
| DVC通道接口 | sdxhelp | 提供动态虚拟通道（DVC）接口（ISdxDvcChannel），支持异步读写 | sdxhost |
| 会话请求接口 | sdxhelp | 提供向xhost发送请求的能力（ISdxSession::DoRequest） | sdxhost |
| 用户 ID 查询 | sdxhelp | 根据用户名查询 xhost 会话 ID，基于共享内存哈希表 | 共享内存 |
| 配置通知 | sdxconf | 通过信号量通知 SDX 进程配置已变更 | 信号量 |
| IPC 保活控制 | sdxconf | 禁用/启用 IPC 保活，用于调试 | sdxhelp |
| SDX ID 查询 | sdxconf | 查询当前登录用户对应的xhost ID | 共享内存 |
| FastIPC 服务端 | xutil/ipcpp | 提供高性能进程间通信服务端能力 | 共享内存 |
| FastIPC 客户端 | xutil/ipcpp | 提供高性能进程间通信客户端能力，支持自动重连 | 共享内存 |
| 配置文件管理 | xutil | 提供 ini/xml 配置文件读写能力，支持双缓冲更新 | pugixml |
| 配置热更新 | xutil | 支持运行时动态更新配置，通过信号量通知机制触发回调 | 无 |
| 日志系统 | xutil/ipcpp | 提供跨进程日志收集服务（fipc::Logger） | 无 |
| 任务队列 | xutil | 提供异步任务执行队列（TaskQueue） | 无 |
| 事件循环 | xutil | 提供事件驱动的主循环框架（LoopContext） | 无 |
| 崩溃处理 | xutil | 提供崩溃捕获和转储能力（xcrash） | 无 |
| 命令行解析 | xutil | 提供命令行参数解析能力（cmdline） | 无 |
| 单例模式 | xutil | 提供线程安全的单例模式实现（singleton） | 无 |
| 进程存活监控 | xutil | 监控进程存活状态，支持看门狗 | 无 |

#### SBC远程应用功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| RDS协议提供者 | xapp/sbc/xDeskProvider | 实现Windows RDS协议COM接口，用于虚拟桌面接入 | Windows RDS |
| 远程应用窗口Hook | xapp/sbc/xRemoteAppHook | Hook Windows API实现远程应用窗口透明化、任务栏管理 | detours |
| 窗口透明度控制 | xapp/sbc/xRemoteAppHook | 控制远程应用窗口的透明度和层级，实现无缝窗口体验 | DWM API |
| 显示器配置保护 | xapp/sbc/xRemoteAppHook | 阻止远程应用修改显示器配置，防止分辨率错乱 | user32 Hook |
| 任务栏管理 | xapp/sbc/xRemoteAppHook | 管理远程应用在任务栏的显示，支持虚拟任务栏 | Shell API |
| 远程应用Shell | xapp/sbc/xRemoteAppShell | 提供远程应用的Shell环境，管理桌面代理窗口 | 无 |
| 进程管理 | xapp/sbc/xRemoteAppShell | 管理远程应用进程生命周期 | 无 |
| 托盘窗口代理 | xapp/sbc/xRemoteAppShell | 代理系统托盘窗口，实现远程托盘功能 | Shell API |
| 区域计算 | xapp/sbc/xRemoteAppShell | 计算远程应用的显示区域，实现窗口裁剪 | 无 |
| 远程应用启动器 | xapp/sbc/xRemoteAppStarter | 启动和管理远程应用进程 | xRemoteAppShell |
| 远程应用初始化 | xapp/sbc/xRemoteAppInit | 管理进程启动和UAC切换，注入xRemoteAppHook DLL | xRemoteAppHook |
| 音频端点管理 | xapp/sbc/sdxendp | 提供虚拟音频端点设备管理 | Windows MMDevice API |
| 音频RT队列 | xapp/sbc/sdxendp | 提供实时音频数据环形缓冲区 | 共享内存 |

#### 协议定义功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 捕获协议 | xproto/xdesk-protocol | 定义 sdxcapture 和客户端之间的通信协议（captureproto.h） | 无 |
| 输入协议 | xproto/xdesk-protocol | 定义 sdxinput 和客户端之间的通信协议（inputproto.h） | 无 |
| 音频协议 | xproto/xdesk-protocol | 定义 sdxsound 和客户端之间的通信协议（soundproto.h） | 无 |
| xhelp协议 | xproto/xdesk-protocol | 定义sdxhelp库与xhost之间的通信协议（xhelp_proto.h） | 无 |
| DVC协议 | xproto/xdesk-protocol | 定义动态虚拟通道通信协议（xdvcproto.h） | 无 |
| RDS协议 | xproto/xdesk-protocol | 定义OS会话和RDS相关的通信协议（xrdsproto.h） | 无 |
| SBC Shell协议 | xproto/xdesk-protocol | 定义SBC Shell进程间通信协议（xshellproto.h） | 无 |
| OS Session协议 | xproto/xdesk-protocol | 定义OS Session P2P消息协议（ossessionproto.h） | 无 |
| sdxendp协议 | xproto/xdesk-protocol | 定义音频端点设备共享内存数据结构（sdxendp_proto.h） | 无 |
| 显示驱动协议 | xproto/xdesk-protocol | 定义显示驱动IOCTL通信协议（xdrv_proto.h） | 无 |
| SPICE 协议定义 | xproto/spice-protocol | SPICE 协议定义和枚举类型 | 无 |

## 功能模块概览

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 会话管理 | xsessionmgr (xdesk) | 多会话(200)创建/销毁/消息分发/超时管理 | xdeskhelp |
| 远程应用 | sbcagent + xRemoteApp (xdesk) | 远程应用发布/卸载/磁盘映射/打印重定向/水印 | xsessionmgr, xDriver |
| 单点登录 | xsso (xdesk) | Windows ICredentialProvider自动登录/用户创建/密码同步 | xassist |
| 用户配置漫游 | sfupm (xdesk) | 登录/登出时漫游用户配置、文件夹重定向 | common |
| 剪贴板同步 | xdvc/xclip (xdesk) | 剪贴板内容同步（文本/文件/图片） | common |
| 文件共享 | ShareFolders (xdesk) | 基于VirtualBox HGCM的共享文件夹，含内核驱动缓存优化 | SRAPDiskDrv |
| 桌面会话管理 | sdxhost (sdx) | SPICE协议服务端核心，监听TCP端口8800-8809，管理通道/会话/网络 | sdx-net |
| 显示通道 | sdxcapture + sdxhost (sdx) | 采集桌面图像流，H.264/JPEG/GLZ多编码，FQPC码控反馈 | mixenc |
| 输入通道 | sdxinput + sdxhost (sdx) | 键鼠事件注入（API/驱动双模式），LED/光标同步 | sdxinput.sys |
| 音频通道 | sdxsound + sdxhost (sdx) | 双向音频重定向，CELT编解码，WASAPI/sdxendp后端 | celt051 |
| SBC远程应用 | xapp/sbc (sdx) | RDS协议接入、窗口Hook、Shell管理、音频端点 | xDeskProvider, xRemoteAppHook |
| DVC通道 | sdxhelp (sdx) | 动态虚拟通道创建/数据收发/流控管理 | sdxipc |
| P2P消息 | sdxhelp (sdx) | 进程间点对点消息通信，共享内存环形缓冲区 | sdxipc |
| 配置管理 | sdxconf + xutil (sdx) | XML/INI统一配置管理，双缓冲热更新 | pugixml |

## 核心数据流

> 本节与「模块依赖关系图」为 **sbc2 远程应用 / pc 纳管共用**（同一 `xdesk` + `sdx` 代码库），
> 为这两节的单一权威源；`agent-platform-pc.md` 已改为指向本节。

### 1. 远程桌面会话建立流程

```
客户端连接 → sdxhost监听端口8800+ → SPICE协议握手 → 能力协商(Capabilities)
    → sdxhost创建Session → 启动各子通道服务（display/input/sound/usb）
    → 通过FastIPC启动sdxcapture/sdxinput/sdxsound进程
    → 各子进程与sdxhost建立IPC通道（capturechannel/inputchannel/soundchannel）
    → 客户端显示远程桌面
```

### 2. 工作站注册流程（xdesk）

```
xagent启动 → 读取配置文件 → 生成UUID → 向VDC发送GetAuthorizedToken请求
    → 获取Token → 向VDC发送RegisterWorkstation请求
    → 注册成功 → 建立ServerRequestStream双向流
    → 接收VDC策略和指令
```

### 3. 策略下发流程（xdesk）

```
VDC策略变更 → gRPC ServerRequestStream推送策略消息
    → xagent接收BodySendPolicy消息 → 解析策略JSON
    → 通过IPC发送到xassist → xassist分发给各模块
    → 各模块应用策略并响应
```

### 4. 屏幕捕获与显示数据流（sdx）

```
sdxcapture（捕获进程）:
  桌面图像 → 自动检测显示模式(DXGI/DOD/IDD/DMD) → 捕获桌面帧
    → 脏矩形检测 → FQPC策略决策 → 编码决策(H.264/PLZ/JPEG)
    → mixenc编码(H.264+PLZ双流) → 组装SdxMixFrame结构
    → 通过FastIPC "capturechannel" 发送到 sdxhost

sdxhost（主服务进程）:
  接收SdxMixFrame → CaptureServer(显示通道服务)
    → 消费者反馈处理(ACK/带宽/暂停/IDR请求)
    → SPICE协议封装 → sdxn网络栈发送 → 客户端
```

### 5. 输入事件数据流（sdx）

```
客户端键鼠事件 → SPICE协议 → sdxn网络栈 → sdxhost
  → InputServer(输入通道) → FastIPC "inputchannel" → sdxinput
  → InputBase::DoKbdInput/DoMouInput → 工作线程
  → DriverInput(优先): DeviceIoControl(IOCTL_TERMSRV_KBD_DATA/MOU_DATA) → sdxinput.sys → 系统
  → ApiInput(回退): SendInput() → 系统键盘/鼠标
  → 反馈: 光标位置/LED状态 → SyncPos → sdxhost → 客户端
```

### 6. 音频数据流（sdx）

```
播放方向:
  客户端音频数据 → SPICE协议 → sdxn网络栈 → sdxhost(PlaybackServer)
    → FastIPC "soundchannel" → sdxsound → CELT解码
    → WASAPI播放 / sdxendp端点播放 → 扬声器

录制方向:
  麦克风 → WASAPI采集 / sdxendp端点采集 → sdxsound
    → CELT编码 → FastIPC → sdxhost(RecordServer)
    → SPICE协议 → sdxn网络栈 → 客户端
```

### 7. 会话创建流程（xdesk）

```
用户接入请求 → xagent接收BodyWorkstationConnInfo请求
    → 通过IPC通知xsessionmgr创建会话
    → xsessionmgr创建会话实例，分配会话ID
    → 启动桌面相关服务 → 建立DVC通道
    → 返回会话信息给xagent → 响应VDC
```

### 8. 远程应用发布流程（xdesk + sdx）

```
客户端请求远程应用 → sdxhost → RDS协议 → xDeskProvider(COM接口)
  → 创建RDS会话 → 启动xRemoteAppInit → 注入xRemoteAppHook DLL到目标进程
  → xRemoteAppShell通过SBC IPC(sangfor_xsbc_server)接收应用启动命令
  → xRemoteAppStarter启动远程应用
  → xRemoteAppHook Hook窗口API → 窗口透明化/裁剪/任务栏管理
  → sdxcapture仅捕获SBC区域(共享内存) → 编码传输

xdesk侧:
  应用发布请求 → xagent接收 → 通过IPC发送到sbcagent
    → SfRemoteAppAgent处理发布请求 → 创建应用快捷方式
    → 注册应用到应用商店 → 启动xShell
    → xShell显示应用界面 → 监控应用进程状态
```

### 9. 单点登录流程（xdesk）

```
Windows登录界面显示 → xsso凭证提供者被调用
    → 从共享内存读取登录信息 → 填充用户名密码
    → Windows验证登录 → sfupm开始用户配置漫游
    → 下载用户配置文件 → 应用配置到本地
    → 用户桌面显示
```

### 10. 用户配置漫游流程（xdesk）

```
用户登录触发 → sfupm检测漫游条件 → 向VDC请求漫游策略
    → 获取策略路径 → 解析策略路径引擎
    → 遍历漫游文件列表 → 下载文件到本地
    → 注册表重定向 → 文件夹重定向
    → 漫游完成通知 → 继续登录流程
```

### 11. 共享文件夹访问流程（xdesk）

```
应用程序访问共享路径 → SRAPDiskDrv驱动拦截
    → 查询缓存 → 缓存未命中则通过HGCM发送请求到客户端
    → 客户端访问本地文件系统 → 返回文件数据
    → 驱动缓存数据 → 返回给应用程序
```

### 12. 动态虚拟通道(DVC)数据流（sdx）

```
第三方应用 → SdxOpenSession(id) → sdxhelp.dll
  → ISdxSession::DvcOpen(name) → FastIPC "xdvc_server{id}" → sdxhost(XdvcManagerServer)
  → SPICE DVC通道 → 客户端
```

### 13. 配置热更新数据流（sdx）

```
外部修改配置XML → sdxconf.exe --name=xhost --id=N
  → 打开信号量 "xhostN_conf" → sem_post通知
  → sdxhost收到通知 → ConfBaseDouble双缓冲切换(读索引翻转)
  → 读取新配置 → 触发回调
```

### 14. P2P消息通信数据流（sdx）

```
进程A → SdxOpenUtil() → RegisterP2PMsg(name, is_server, ...)
  → 创建共享内存环形缓冲区 + 条件变量
  → SendP2PMsg(id, type, data) → 写入环形缓冲区 → 广播条件变量
  → 进程B watch线程唤醒 → 读取缓冲区 → 回调处理
```

### 15. IPC 通信流程

```
发送方:
数据 → MallocBuf(共享内存) → Send(消息队列) → 信号量通知 → 接收方

接收方:
WaitRecv(阻塞等待) → Recv(获取数据) → 处理 → 释放共享内存
```

### 16. 会话状态监控流程

```
用户登录 → Windows Session事件
    → session_monitor捕获 → xsessionmgr处理
    → NotifyEvent(ConnectEvent) → 上报管理平台
    → 用户断连 → DisconnectEvent
    → 用户注销 → LogoutEvent
```

## 模块依赖关系图

```
                    ┌─────────────┐
                    │   xhost     │
                    │ (主服务端)  │
                    └──────┬──────┘
                           │
          ┌────────────────┼────────────────┐
          │                │                │
          ▼                ▼                ▼
    ┌──────────┐     ┌──────────┐     ┌──────────┐
    │ xcapture │     │  xinput  │     │  xsound  │
    │(屏幕采集)│     │ (输入)   │     │ (音频)   │
    └──────────┘     └──────────┘     └──────────┘
          │                │                │
          └────────────────┼────────────────┘
                           │
              ┌────────────┼────────────┐
              │            │            │
              ▼            ▼            ▼
        ┌──────────┐ ┌──────────┐ ┌──────────┐
        │  xhelp   │ │  xconf   │ │  xutil   │
        │(辅助库)  │ │ (配置)   │ │(公共工具)│
        └──────────┘ └──────────┘ └──────────┘
              │            │            │
              └────────────┼────────────┘
                           │
                           ▼
                    ┌───────────┐
                    │   xproto   │
                    │(协议定义) │
                    └───────────┘

        ┌────────────────────────────────────┐
        │           drivers (内核态驱动)        │
        │  DOD | IDD | ProxyGPU | HID | sdxinput │
        └────────────────────────────────────┘

        ┌────────────────────────────────────┐
        │           xapp/sbc (SBC应用)         │
        │  xDeskProvider | xRemoteAppShell    │
        │  xRemoteAppHook | xRemoteAppInit    │
        └────────────────────────────────────┘
```

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        管理平台 (gRPC Server)                             │
└─────────────────────────────────────────────────────────────────────────┘
                                    │
                                    │ gRPC (WorkstationAgentService)
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                              xagent                                      │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────────────────┐   │
│  │ grpc_client  │  │ xagent_mgr  │  │  grpc_ipc_msg_handler        │   │
│  └──────┬───────┘  └──────┬───────┘  └──────────────┬───────────────┘   │
└─────────┼─────────────────┼─────────────────────────┼───────────────────┘
          │                 │                         │
          │                 │                         │ IPC (xdeskhelp/nng)
          ▼                 ▼                         ▼
┌──────────────────────────────────────────────────────────────────────────┐
│                          xsessionmgr                                     │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌─────────────┐  │
│  │session_monitor│  │xsessionmgr   │  │ sessiondvc  │  │component_mon│  │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘  └─────────────┘  │
└─────────┼─────────────────┼─────────────────┼──────────────────────────┘
          │                 │                 │
          │ IPC             │ IPC             │ SPICE DVC
          ▼                 ▼                 ▼
┌──────────────────────────────────────────────────────────────────────────┐
│                       SfRemoteAppAgent                                   │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌─────────────┐  │
│  │sfAgentAppStore│  │DiskMgrThread│  │UserMgr      │  │JoinADThread │  │
│  └──────────────┘  └──────┬───────┘  └──────────────┘  └─────────────┘  │
└───────────────────────────┼──────────────────────────────────────────────┘
                            │
                            │ Kernel Driver
                            ▼
┌──────────────────────────────────────────────────────────────────────────┐
│                          xDriver                                          │
│  ┌──────────────────┐  ┌──────────────────┐  ┌────────────────────────┐  │
│  │  VDSysProcess    │  │   SfSysPrep      │  │   minifilter          │  │
│  │  (进程保护)       │  │  (系统准备)       │  │   (文件过滤)          │  │
│  └──────────────────┘  └──────────────────┘  └────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────────┐
│                          ShareFolders                                    │
│  ┌──────────────────┐  ┌──────────────────┐  ┌────────────────────────┐  │
│  │  SRAPDiskDrv     │  │   SRAPDiskNP     │  │   SRAPDiskService    │  │
│  │  (内核驱动)       │  │   (命名空间扩展)   │  │   (用户态服务)        │  │
│  └──────────────────┘  └──────────────────┘  └────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────────┐
│                              sfupm                                       │
│  ┌──────────────────┐  ┌──────────────────┐  ┌────────────────────────┐  │
│  │  PolicyEngine    │  │FolderRedirection │  │ PrepareUserProfile   │  │
│  │  (策略引擎)       │  │Mgr (文件夹重定向) │  │  (配置准备)           │  │
│  └──────────────────┘  └──────────────────┘  └────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────────┐
│                              xShell                                      │
│  ┌──────────────────┐  ┌──────────────────┐  ┌────────────────────────┐  │
│  │  DesktopProxy    │  │   PrintChannel   │  │   ImeChannel         │  │
│  │  (桌面代理)       │  │   (打印通道)       │  │   (输入法通道)        │  │
│  └──────────────────┘  └──────────────────┘  └────────────────────────┘  │
│  ┌──────────────────┐  ┌──────────────────┐                              │
│  │  CloudDiskMap    │  │  HideLocalDisk   │                              │
│  │  (云盘映射)       │  │  (隐藏本地磁盘)    │                              │
│  └──────────────────┘  └──────────────────┘                              │
└──────────────────────────────────────────────────────────────────────────┘
```


## 日志结构

### 日志格式说明

> 日志格式统一为 `[时间] [级别] [模块] 日志内容`。

| 日志文件 | 说明 |
|---------|------|
| `app_agent.log` | 工作站代理日志（xagent），记录注册、心跳、策略接收等 |
| `sessionmgr.log` | 会话管理日志（xsessionmgr），记录用户登录、断连、注销等 |
| `app_ime.log` | 输入法管理日志 |
| `app_init32.log` / `app_init64.log` | 远程应用初始化日志（x86/x64） |
| `app_srapdisk.log` | 共享文件夹服务日志（SRAPDiskService） |
| `app_xclip.log` | 剪贴板服务日志（xclip） |
| `app_xdhelp.log` | IPC通信辅助库日志（xdeskhelp） |
| `app_xshell.log` | Shell 扩展日志，记录桌面代理、打印、IME 等 |
| `app_xservice.log` | Windows服务管理日志（xservice） |
| `app_xcrypto.log` | 加密模块日志 |
| `app_install.log` | Agent 安装日志 |
| `app_console.log` | 控制台日志（仅Administrator用户目录下） |
| `messagehandle.log` | 消息处理模块日志 |
| `sdx_<username>.log` | SDX 协议主机端日志（sdxhost），每个用户一个文件 |
| `sdx__<username>.log` | SDX 协议主机端日志（sdxhost），用户名带前缀格式 |
| `sdx_rds.log` | SDX RDS 场景日志 |
| `xproxygpu_<n>.log` | ProxyGPU 间接GPU显示驱动日志，按 GPU 实例编号 |
| `vhciLog.log` | USB 虚拟 HCI 控制器驱动日志 |
| `xDeskSbcBusLog.log` | SBC 总线驱动日志 |
| `gpupdate*.txt` | 组策略更新日志，文件名格式: `gpupdateS-<安全标识符>-<索引>.txt` |
| `upmanagement.log` | 用户配置漫游日志（sfupm/UPM） |

### 日志目录结构

> **说明**: 以下目录结构来自实际 rcserver日志收集包中的 `sflogs\xdesk\` 目录，对应 Agent 安装目录 `C:\ProgramData\SBCSFLogs\` 的用户日志部分。

```
sflogs\xdesk\                        # 对应 SBCSFLogs 根目录（用户日志子集）
│
├── SYSTEM\                           # 系统级日志（SYSTEM 账户运行）
│   ├── app_agent.log                 #   工作站代理日志
│   ├── app_agent.1.log               #   代理日志（轮转）
│   ├── app_ime.log                   #   输入法管理日志
│   ├── app_init32.log                #   x86 远程应用初始化日志
│   ├── app_init32.1.log              #   初始化日志（轮转）
│   ├── app_init64.log                #   x64 远程应用初始化日志
│   ├── app_install.log               #   Agent 安装日志
│   ├── app_xcrypto.log               #   加密模块日志
│   ├── app_xdhelp.log                #   IPC 辅助库日志
│   ├── app_xservice.log              #   服务管理日志
│   ├── app_xservice.1.log            #   服务日志（轮转）
│   ├── messagehandle.log             #   消息处理日志
│   ├── sessionmgr.log                #   会话管理日志
│   ├── sessionmgr.1.log              #   会话日志（轮转）
│   ├── app_vminfo.log                #   VM 信息日志（部分环境有）
│   ├── sdx_rds.log                   #   RDS 场景日志
│   ├── sdx_<username>.log            #   sdxhost 日志（每个用户一个）
│   ├── sdx__<username>.log           #   sdxhost 日志（带下划线前缀）
│   └── sdx__<username>.log.bak       #   sdxhost 日志备份
│
├── LOCAL SERVICE\                    # LOCAL SERVICE 账户日志
│   ├── xproxygpu_2.log               #   ProxyGPU 实例 2 日志
│   ├── xproxygpu_3.log               #   ProxyGPU 实例 3 日志
│   ├── xproxygpu_4.log               #   ProxyGPU 实例 4 日志
│   ├── ...                           #   更多 GPU 实例（随环境变动）
│   └── xproxygpu_84.log              #   ProxyGPU 实例 84 日志
│
├── sdxdriver\                        # SDX 驱动日志（部分环境有）
│   ├── vhciLog.log                   #   USB 虚拟 HCI 控制器日志
│   └── xDeskSbcBusLog.log            #   SBC 总线驱动日志
│
├── <username>\                       # 用户级日志（每个登录用户一个目录）
│   ├── app_srapdisk.log              #   共享文件夹服务日志
│   ├── app_xclip.log                 #   剪贴板服务日志
│   ├── app_xclip.1.log               #   剪贴板日志（轮转）
│   ├── app_xdhelp.log                #   IPC 辅助库日志
│   └── app_xshell.log                #   Shell 扩展日志
│
├── <COMPUTERNAME>$\                  # 计算机账户日志
│   └── sdx_rds.log                   #   RDS 场景日志
│   └── sdx_rds.log.1                 #   RDS 日志（轮转）
│
├── Administrator\                    # Administrator 用户日志（部分环境有）
│   ├── app_console.log               #   控制台日志
│   ├── app_console.1.log             #   控制台日志（轮转）
│   └── app_ime.log                   #   输入法日志
│
├── _VDI_<userid>\                    # VDI 虚拟用户日志（多租户场景）
│   ├── app_ime.log                   #   输入法日志
│   ├── app_srapdisk.log              #   共享文件夹日志
│   ├── app_xclip.log                 #   剪贴板日志
│   ├── app_xdhelp.log                #   IPC 辅助库日志
│   └── app_xshell.log                #   Shell 扩展日志
│
└── gpupdateS-<sid>-<index>.txt       # 组策略更新日志（根级，多个文件）
```

### 目录说明

| 目录/文件 | 说明 |
|-----------|------|
| `SYSTEM\` | 系统级日志，存放 Agent 核心模块在 SYSTEM 账户下运行产生的日志，含 `sdx_<username>.log`（每个用户一个 sdxhost 实例日志） |
| `LOCAL SERVICE\` | LOCAL SERVICE 账户日志，主要是 `xproxygpu_<n>.log`（ProxyGPU 显示驱动按实例编号输出日志） |
| `sdxdriver\` | SDX 驱动日志，仅在部分环境存在，含 USB 重定向和 SBC 总线驱动日志 |
| `<username>\` | 用户级日志目录，每个登录用户一个目录，含共享文件夹、剪贴板、IPC、Shell 日志 |
| `<COMPUTERNAME>$\` | 计算机账户目录，以 `计算机名$` 命名，含 RDS 场景日志 |
| `_VDI_<userid>\` | VDI 虚拟用户目录，多租户场景下以 `_VDI_` 前缀的用户 ID 命名 |
| `gpupdate*.txt` | 组策略更新执行日志，按安全标识符（SID）和索引编号命名 |

### 模块与日志文件对应关系

> **重要说明**:
> 1. **日志路径混淆**: sbc2.0（sbcagent）的多个模块（包括 SfRemoteAppAgent.exe 自身）虽然逻辑上属于远程应用功能，但其日志写入 `xdesk\` 目录（`SFLOG_PATH_XDESK`），而非 `rapp\` 目录。详见下方表格。
> 2. **xdesk 侧 vs sbc2.0 侧同名模块**: xsso.dll、xclip.dll、xshell.exe 等模块同时存在于 xdesk 仓库和 sbcagent 子模块中，使用相同的日志文件名输出到 `xdesk\` 目录，通过日志内容中的模块标识区分。
> 3. **`rapp\` 目录的实际用途**: 仅存放 sbc2.0 中明确使用 `SFLOG_PATH_RAPP` 的模块日志（shell、starter、monitor、print 等）。

#### xdesk 模块日志映射（含共用在 xdesk\ 目录下的 sbc2.0 模块）

| 模块 | 输出文件 | 日志文件 | 存放位置 | 源码来源 |
|------|---------|---------|---------|---------|
| SBCAgent | SBCAgent.exe | app_agent.log | `xdesk\<username>\` | `sflog_cfg_xdesk.cpp:_SFLOG_XDESK_AGENT_` |
| xsessionmgr | xsessionmgr.exe | sessionmgr.log | `xdesk\<username>\` | `sflog_cfg_rapp.cpp:_SFLOG_RAPP_SESSIONMGR_` |
| messagehandle | messagehandle.dll | messagehandle.log | `xdesk\<username>\` | `sflog_cfg_xdesk.cpp:_SFLOG_XDESK_SESSIONMGR_` |
| xservice/xserviceR | xservice.dll | app_xservice.log | `xdesk\<username>\` | `sflog_cfg_xdesk.cpp:_SFLOG_XDESK_XSERVICE_` |
| xdvc (clip) | xclip.exe/xclip.dll | app_xclip.log | `xdesk\<username>\` | `sflog_cfg_xdesk.cpp:_SFLOG_XDESK_XCLIP_` |
| ShareFolders | SRAPDiskService.dll | app_srapdisk.log | `xdesk\<username>\` | `sflog_cfg_xdesk.cpp:_SFLOG_XDESK_SRAPDISKSERVICE_` |
| xRemoteApp | xShell.exe | app_xshell.log | `xdesk\<username>\` | `sflog_cfg_xdesk.cpp:_SFLOG_XDESK_XSHELL_` |
| xdeskhelp | xdeskhelp.dll | app_xdhelp.log | `xdesk\<username>\` | `sflog_cfg_xdesk.cpp:_SFLOG_XDESK_XDHELP_` |
| xcrypto | xcrypto.dll | app_xcrypto.log | `xdesk\<username>\` | `sflog_cfg_xdesk.cpp:_SFLOG_XDESK_XCRYPTO_` |
| xAppIME | SangforIME.dll/SangforIME.ime | app_ime.log | `xdesk\<username>\` | `sflog_cfg_rapp.cpp:_SFLOG_RAPP_IME_` |
| xRemoteAppInit (xdesk侧) | SfRemoteAppInit.exe | app_init32.log / app_init64.log | `xdesk\<username>\` | `sflog_cfg_rapp.cpp:_SFLOG_RAPP_INIT_` |
| xAppVMInfo | xAppVMInfo.exe | app_vminfo.log | `xdesk\<username>\` | `sflog_cfg_rapp.cpp:_SFLOG_RAPP_XAPPVMINFO_` |
| xAppHook | xAppHook.dll | app_hook.log | `xdesk\<username>\` | `sflog_cfg_rapp.cpp:_SFLOG_RAPP_HOOK_` |
| xAppWatermark | xAppWatermark.exe | xappWatermark.log | `xdesk\<username>\` | `sflog_cfg_rapp.cpp:_SFLOG_RAPP_XAPPWATERMARK` |
| Installer | Installer.exe | app_install.log | `xdesk\<username>\` | `sflog_cfg_xdesk.cpp:_SFLOG_XDESK_INSTALL_` |
| UserMgrUninstall (xdesk侧) | UserMgrUninstall.exe | app_uinstall.log | `xdesk\<username>\` | `sflog_cfg_xdesk.cpp:_SFLOG_XDESK_USER_UNINSTALL_` |
| SfRemoteAppConsole | SfRemoteAppConsole.exe | app_console.log | `xdesk\<username>\` | `sflog_cfg_xdesk.cpp:_SFLOG_XDESK_CONSOLE_` |
| xProxyGPU | xProxyGPU.dll | xproxygpu_<n>.log | `xdesk\LOCAL SERVICE\` | 其他配置 |
| sfupm | upmsvc.dll | upmanagement.log | `upm\SYSTEM\` | `sflog_cfg_sfupm.cpp:_SFLOG_AG_UPM_AGENT_` |
| VDHelper | VDesktopHelper.exe | vdhelper.log | `agent\SYSTEM\` | `sflog_cfg_agent.cpp:_SFLOG_AG_AGENT_HELPER_` |

> **注意**: `app_console.log` 由 SfRemoteAppConsole.exe 输出（源码 `_SFLOG_XDESK_CONSOLE_`），文档先前误映射为 VDHelper(VDesktopHelper.exe)，VDHelper 实际输出 `vdhelper.log` 到 `agent\` 目录。

#### sbc2.0 模块日志映射

sbc2.0 模块（sbcagent 子模块）的日志按写入路径分为两组：

**A. 日志写入 `xdesk\` 目录（使用 SFLOG_PATH_XDESK）：**

| 子模块 | 输出文件 | 日志文件 | 存放位置 |
|--------|---------|---------|---------|
| SfRemoteAppAgent | SfRemoteAppAgent.exe | app_agent.log | `xdesk\<username>\` |
| xRemoteAppInit | SfRemoteAppInit.exe | app_init32.log / app_init64.log | `xdesk\<username>\` |
| xRemoteAppConsole | SfRemoteAppConsole.exe | app_console.log | `xdesk\<username>\` |

**B. 日志写入 `rapp\` 目录（使用 SFLOG_PATH_RAPP）：**

| 子模块 | 输出文件 | 日志文件 | 存放位置 |
|--------|---------|---------|---------|
| xRemoteAppShell | SfRemoteAppShell.exe | app_shell.log | `rapp\<username>\` |
| xRemoteAppStarter | SfRemoteStarter.exe | app_start.log | `rapp\<username>\` |
| SfRemoteAppMonitor | SfRemoteAppMonitor.exe | app_monitor.log | `rapp\<username>\` |
| SBC PrintConverter | RemoteAppPrintConverter.exe | app_printconv.log | `rapp\<username>\` |
| SBC PrintUpdate | RemoteAppPrintUpdate.exe | app_printud.log | `rapp\<username>\` |
| UserMgrUninstall (sbc2.0侧) | UserMgrUninstall.exe | app_uninstall.log | `rapp\<username>\` |
| SFRemoteAppAgentUpdate | SFRemoteAppAgentUpdate.exe | app_ud.log | `rapp\<username>\` |
| PortMonitor | portmon.dll | app_monitor.log | `rapp\<username>\` |
| xAppNetDom | SfRdpNetDom.dll | app_netdom.log | `rapp\<username>\` |
| xAppSSO (sbc2.0侧) | SfGina.dll / SfCredential.dll | app_sso.log | `rapp\<username>\` |

#### sdx 模块日志映射

| 模块 | 输出文件 | 日志文件 | 存放位置 |
|------|---------|---------|---------|
| sdxhost | sdxhost.exe | sdx_<username>.log | `xdesk\SYSTEM\` |
| sdxconf | sdxconf.exe | -（命令行工具，stdout/stderr） | - |
| xDeskBus | xDeskBus.sys | xDeskSbcBusLog.log | `xdesk\sdxdriver\` |
| USB重定向 | vhci驱动 | vhciLog.log | `xdesk\sdxdriver\` |

#### 无独立日志文件的模块

以下模块的日志**集成到其他进程的日志文件中**，或**无日志输出**：

| 模块 | 类型 | 日志去向说明 |
|------|------|-------------|
| VDSysProcess | 内核驱动（.sys） | 无日志文件，日志通过内核调试通道(DbgView)输出 |
| VDThunk | DLL（桥接库） | 日志集成到宿主调用进程 |
| minifilter | 内核驱动（.sys） | 无日志文件，日志通过内核调试通道(DbgView)输出 |
| SfSysPrep | 内核驱动（.sys） | 无日志文件，日志通过内核调试通道(DbgView)输出 |
| SRAPDiskDrv | 内核驱动（.sys） | 无日志文件，日志通过内核调试通道(DbgView)输出 |
| SRAPDiskNP | DLL（命名空间扩展） | 日志集成到宿主进程(explorer.exe) |
| MessageHandle | 静态库（.lib） | 无日志输出（纯消息序列化/反序列化） |
| common | 静态库（.lib） | 底层基础库，提供日志框架，自身不产生独立日志 |
| xproto（xdesk） | 静态库（.lib） | 无日志输出（纯协议头文件定义） |
| xAppApiHook | DLL（API钩子注入） | 日志集成到被注入的宿主进程（DEBUGVIEW模式） |
| xAppTSF | DLL（文本服务框架） | 日志集成到宿主进程 |
| RemoteAppPrintUI | EXE（打印界面） | 日志集成到 `app_printud.log` 或系统日志 |
| SangforTSFInstall | EXE（TSF安装） | 日志集成到 `app_install.log`（安装器） |
| sdxcapture | EXE（屏幕采集） | 日志通过 `xutil` 日志系统输出到 sdxhost 或 syslog |
| sdxinput | EXE（输入处理） | 日志通过 `xutil` 日志系统输出到 sdxhost 或 syslog |
| sdxsound | EXE（音频处理） | 日志通过 `xutil` 日志系统输出到 sdxhost 或 syslog |
| sdxhelp | DLL（辅助库） | 日志集成到宿主进程 |
| mixenc | DLL（编码库） | 无独立日志文件（纯编码算法库） |
| xDeskProvider | COM DLL（RDS协议） | 日志集成到 RDS 事件日志或系统事件日志 |
| xRemoteAppHook | Hook DLL | 日志集成到被注入的宿主进程 |
| sdxendp | DLL（音频端点） | 日志集成到宿主进程 sdxsound |
| xutil | 头文件库 | 基础工具库，提供日志框架(fipc::Logger)，自身不产生独立日志 |
| xproto（sdx） | 头文件库 | 无日志输出（纯协议头文件定义） |
| RemoteAppBase (xdesk侧) | DLL（RemoteAppBase.dll） | DEBUGVIEW模式，无日志文件 |
| RemoteAppBase (sbc2.0侧) | DLL（RemoteAppBase.dll） | DEBUGVIEW模式，无日志文件 |
| RemoteAppIPoint | DLL（RemoteAppIPoint.dll） | DEBUGVIEW模式，无日志文件 |
| RemoteAppNetAccCntl | DLL（RemoteAppNetAccCntl.dll） | DEBUGVIEW模式，无日志文件 |
| RemoteAppApiHook | DLL（RemoteAppApiHookx64.dll） | DEBUGVIEW模式，无日志文件 |
| SfRdpwsx | DLL（SfRdpwsx.dll） | DEBUGVIEW模式，无日志文件 |
| xAppHook (sbc2.0侧) | DLL（xAppHook.dll） | DEBUGVIEW模式，无日志文件（仅sbc2.0侧） |
| UpmTool | EXE（UpmTool.exe） | DEBUGVIEW模式，无日志文件 |
| VDSysCfgSync | DLL（VDSysCfgSync.dll） | DEBUGVIEW模式，无日志文件 |
| svolsvc | DLL（svolsvc.dll） | DEBUGVIEW模式，无日志文件 |
| svolpal | DLL（svolpal.dll） | DEBUGVIEW模式，无日志文件 |
| svolcmdcore | DLL（svolcmdcore.dll） | DEBUGVIEW模式，无日志文件 |

> **提示**:
> - 源码中 `xsso`（xsso.dll）和 `xassist`（xassist.exe）**有独立日志文件**（`app_xsso.log` 和 `app_xassist.log`），此前文档误列为"无独立日志"，现已修正到映射表中。
> - `xAppWatermark`（xAppWatermark.exe）**有独立日志文件**（`xappWatermark.log`），此前文档误列为"集成到 app_shell.log"，现已修正。
> - `xRemoteAppStarter`（SfRemoteStarter.exe）**有独立日志文件**（`app_start.log`→`rapp\`），此前文档误列为"集成到 app_shell.log"，现已修正。
> - `xAppHook`（xAppHook.dll）在 **xdesk 侧**（`_SFLOG_RAPP_HOOK_`）有独立日志到 `app_hook.log`，但在 **sbc2.0 侧**是 DEBUGVIEW 模式。