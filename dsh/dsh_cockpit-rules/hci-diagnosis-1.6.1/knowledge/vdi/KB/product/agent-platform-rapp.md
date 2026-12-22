# sbc1 Agent架构知识库

## 模块列表

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|----------|--------|--------|
| SfRemoteAppAgent | SfRemoteAppAgent.exe | 远程应用代理服务，核心服务进程，负责与客户端通信、会话管理、用户管理、磁盘映射、应用商店、Agent升级等 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppAgent` | app_agent.log |
| SfRemoteAppShell | SfRemoteAppShell.exe | 远程应用Shell程序，替代Windows Explorer作为用户会话的Shell，管理桌面环境、DPI缩放、桌面切换 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppShell` | app_shell.log |
| SfRemoteAppMonitor | SfRemoteAppMonitor.exe | 远程应用监控服务，监控Agent和SRAP服务的运行状态，进程守护 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppMonitor` | app_monitor.log |
| SfGina | SfGina.dll | 自定义Gina DLL，实现WinLogon自动登录和会话认证 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfGina` | logon.log |
| SfCredential | SfCredential.dll | Windows凭据提供程序DLL，用于Windows登录界面的认证 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfCredential` | SfCredential.log |
| RemoteAppBase | RemoteAppBase.dll | 远程应用基础库DLL，提供用户策略、共享内存、日志等基础功能 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/RemoteAppBase` | - |
| SfRemoteAppHook | SfRemoteAppHook.dll | 输入法钩子模块(32位DLL)，实现输入法重定向，注入到应用进程 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppHook` | - |
| SfRemoteAppHook64 | SfRemoteAppHook64.dll | 输入法钩子模块(64位DLL)，实现输入法重定向，注入到64位应用进程 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppHook64` | - |
| RemoteAppApiHook | RemoteAppApiHook.dll / RemoteAppApiHookX64.dll | API钩子模块DLL，Hook Shell文件夹、WIA设备等API，实现文件夹虚拟化 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/RemoteAppApiHook` | - |
| PortMonitor | portmon.dll | 打印端口监视器DLL，实现远程打印重定向 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/PortMonitor` | - |
| RemoteAppPrintConverter | RemoteAppPrintConverter.exe | 打印格式转换器，将打印数据转换为可传输格式 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/RemoteAppPrintConverter` | app_printconv.log |
| RemoteAppPrintUpdate | RemoteAppPrintUpdate.exe | 打印驱动更新程序 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/RemoteAppPrintUpdate` | app_printud.log |
| SfRemoteStarter | SfRemoteStarter.exe | 远程应用启动器，启动指定远程应用进程 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteStarter` | app_start.log |
| SfRemoteAppConsole | SfRemoteAppConsole.exe | 远程应用控制台程序 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppConsole` | app_console.log |
| SfRemoteAppInit | SfRemoteAppInit.exe | 远程应用初始化模块(32位)，初始化用户环境 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppInit` | app_init.log |
| SfRemoteAppInitx64 | SfRemoteAppInitx64.exe | 远程应用初始化模块(64位)，初始化用户环境 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppInitx64` | app_init.log |
| SangforIME | SangforIME.dll / SangforIME.ime | 深信服输入法模块DLL，实现TSF输入法框架 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SangforIME` | - |
| SangforTSF | SangforTSF.dll | 深信服TSF输入法框架DLL，实现文本服务框架 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SangforTSF` | - |
| SangforTSFInstall | SangforTSFInstall.exe | TSF输入法安装程序 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SangforTSFInstall` | - |
| RemoteAppIPoint | RemoteAppIPoint.dll | 智能滚动模块DLL，实现水平滚轮支持 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/RemoteAppIPoint` | - |
| RemoteAppNetAccCntl | RemoteAppNetAccCntl.dll | 网络访问控制LSP模块DLL，实现网络策略控制 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/RemoteAppNetAccCntl` | - |
| SfRdpwsx | SfRdpwsx.dll | RDP扩展虚拟通道DLL，实现RDP协议扩展 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRdpwsx` | - |
| SfSysPrep | SfSysPrep.exe | 系统准备工具，用于虚拟机部署前的系统配置 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfSysPrep` | - |
| SfSysPrepSetup | SfSysPrepSetup.exe | 系统准备工具安装程序 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfSysPrep/SfSysPrepSetup` | - |
| SFRemoteAppAgentUpdate | SFRemoteAppAgentUpdate.exe | Agent升级程序，负责自动更新 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SFRemoteAppAgentUpdate` | app_ud.log |
| etsc | etsc.exe | 终端服务连接启用工具，通过WMI启用终端服务连接 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/etsc` | - |
| WinserverWaterMark | WinserverWaterMark.exe | 水印显示程序，在桌面上叠加显示安全水印 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/WinserverWaterMark` | - |
| SfTaskSwitch | SfTaskSwitch.exe | 任务切换管理程序 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfTaskSwitch` | - |
| x64inst | x64inst.exe | 64位组件安装辅助程序 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/x64inst` | - |
| UserMgrUninstall | UserMgrUninstall.exe | 用户管理器卸载程序 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/UserMgrUninstall` | - |
| SfRemoteAppAgentTestTools | SfRemoteAppAgentTestTools.exe | Agent测试工具 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppAgentTestTools` | - |
| vssSnapDll | vssSnapDll.dll | VSS快照DLL，用于P2V场景下的卷影拷贝 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppFastio/p2v/windows/vssSnapDll` | - |
| sfvirtioservice | sfvirtioservice.exe | VirtIO服务程序，管理VirtIO设备 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppFastio/p2v/windows/sfvirtioservice` | - |
| RestoreVMwareIp | RestoreVMwareIp.exe | VMware IP恢复工具 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppFastio/p2v/windows/RestoreVMwareIp` | - |
| sfp2vuninst | sfp2vuninst.exe | P2V卸载程序 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppFastio/p2v/windows/sfp2vuninst` | - |
| VirtIOLib | VirtIOLib.lib | VirtIO静态库，提供VirtIO设备基础操作接口 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppFastio/vtp-Virtio-guest-windows-driver/VirtIO` | - |
| viostor | viostor.sys | VirtIO存储驱动(内核驱动)，Miniport驱动 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppFastio/vtp-Virtio-guest-windows-driver/viostor` | - |
| vioscsi | vioscsi.sys | VirtIO SCSI驱动(内核驱动)，Miniport驱动 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppFastio/vtp-Virtio-guest-windows-driver/vioscsi` | - |
| balloon | balloon.sys | VirtIO内存气球驱动(内核驱动)，KMDF驱动 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppFastio/vtp-Virtio-guest-windows-driver/Balloon/sys` | balloon.log |
| vioser | vioser.sys | VirtIO串口驱动(内核驱动)，KMDF驱动 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppFastio/vtp-Virtio-guest-windows-driver/vioserial/sys` | libtestsvc.log |
| NetKVM | netkvm.sys | VirtIO网络驱动(内核驱动)，WDM驱动 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppFastio/vtp-Virtio-guest-windows-driver/NetKVM` | - |
| netkvmco | netkvmco.dll | NetKVM协作安装DLL | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppFastio/vtp-Virtio-guest-windows-driver/NetKVM/CoInstaller` | - |
| SRAPSrv | SRAPSrv.exe | SRAP协议服务端，核心服务进程，负责SRAP协议编解码、会话管理、消息分发 | `<rcserver代码路径>/x86/vRemoteApp/SRAP/SRAPSrv` | SRAPSrv.log |
| SRAPWorker | SRAPWorker.exe | SRAP工作进程，负责具体SRAP数据处理和编解码工作 | `<rcserver代码路径>/x86/vRemoteApp/SRAP/SRAPWorker` | SRAPWorker.log |
| SfLogService | SfLogService.exe | SRAP日志服务，负责SRAP日志的收集、压缩和上传 | `<rcserver代码路径>/x86/vRemoteApp/SRAP/SfLogService` | - |
| SfLogServicePS | SfLogServicePS.dll | SfLogService代理/存根DLL | `<rcserver代码路径>/x86/vRemoteApp/SRAP/SfLogService` | - |
| SRAPCommon | SRAPCommon.dll | SRAP公共库DLL，提供SRAP协议通用功能、日志管理、编解码 | `<rcserver代码路径>/x86/vRemoteApp/SRAP/SRAPCommon` | - |
| libsrap_md | libsrap_md.dll | SRAP运动检测插件DLL，实现运动检测算法 | `<rcserver代码路径>/x86/vRemoteApp/SRAP/SRAPPlugin/libsrap_md` | - |
| libsrap_rle | libsrap_rle.dll | SRAP RLE压缩插件DLL，实现RLE行程编码 | `<rcserver代码路径>/x86/vRemoteApp/SRAP/SRAPPlugin/libsrap_rle` | - |
| libsrap_jpeg | libsrap_jpeg.dll | SRAP JPEG压缩插件DLL，实现JPEG编解码 | `<rcserver代码路径>/x86/vRemoteApp/SRAP/SRAPPlugin/libsrap_jpeg` | - |
| libsrap_cache_manager | libsrap_cache_manager.dll | SRAP缓存管理插件DLL，管理图像缓存 | `<rcserver代码路径>/x86/vRemoteApp/SRAP/SRAPPlugin/libsrap_cache_manager` | - |
| libsrap_cache_match | libsrap_cache_match.dll | SRAP缓存匹配插件DLL，实现图像缓存匹配算法 | `<rcserver代码路径>/x86/vRemoteApp/SRAP/SRAPPlugin/libsrap_cache_match` | - |
| libsrap_stream_probe | libsrap_stream_probe.dll | SRAP流探测插件DLL，实现数据流探测分析 | `<rcserver代码路径>/x86/vRemoteApp/SRAP/SRAPPlugin/libsrap_stream_probe` | - |
| libsrap_stream_merge | libsrap_stream_merge.dll | SRAP流合并插件DLL，实现数据流合并 | `<rcserver代码路径>/x86/vRemoteApp/SRAP/SRAPPlugin/libsrap_stream_merge` | - |
| libsrap_collect | libsrap_collect.dll | SRAP数据采集插件DLL，实现数据采集统计 | `<rcserver代码路径>/x86/vRemoteApp/SRAP/SRAPPlugin/libsrap_collect` | - |
| svolagent | svolagent.exe | 应用虚拟化Agent服务，核心服务进程，负责应用发布、磁盘虚拟化策略管理 | `<rcserver代码路径>/x86/vRemoteApp/sfapp/src/agent/svolagent` | svolagent.log |
| svolsvc | svolsvc.dll | 应用虚拟化服务DLL，实现应用虚拟化核心逻辑（RPC服务端） | `<rcserver代码路径>/x86/vRemoteApp/sfapp/src/agent/svolsvc` | - |
| svolpal | svolpal.dll | 应用虚拟化PAL（进程抽象层）DLL，实现进程级虚拟化 | `<rcserver代码路径>/x86/vRemoteApp/sfapp/src/agent/svolpal` | - |
| svolcmd | svolcmd.exe | 应用虚拟化命令行工具，提供命令行管理接口 | `<rcserver代码路径>/x86/vRemoteApp/sfapp/src/agent/svolcmd` | - |
| svolui | svolui.exe | 应用虚拟化UI程序，提供应用发布管理和用户交互界面 | `<rcserver代码路径>/x86/vRemoteApp/sfapp/src/agent/svolui` | - |
| svolbase | svolbase.lib | 应用虚拟化基础静态库，提供通用工具和基础设施 | `<rcserver代码路径>/x86/vRemoteApp/sfapp/src/agent/svolbase` | - |
| svolcmdcore | svolcmdbase.dll | 应用虚拟化命令核心DLL，提供服务配置、IME处理、字体处理 | `<rcserver代码路径>/x86/vRemoteApp/sfapp/src/agent/svolcmdcore` | - |
| errmsg | errmsg.dll | 应用虚拟化错误消息DLL | `<rcserver代码路径>/x86/vRemoteApp/sfapp/src/agent/errmsg` | - |
| svolrpc_stub | (工具项目) | 应用虚拟化RPC存根生成项目 | `<rcserver代码路径>/x86/vRemoteApp/sfapp/src/agent/svolrpc_stub` | - |
| svoldrv | svoldrv.sys | 应用虚拟化文件系统过滤驱动(内核驱动)，实现文件/注册表重定向 | `<rcserver代码路径>/x86/vRemoteApp/sfapp/src/drivers/svoldrv` | - |
| DuiLib | DuiLib.dll / DuiLib.lib | DirectUI界面库(动态库/静态库)，提供XML驱动的UI框架 | `<rcserver代码路径>/x86/vRemoteApp/RemoteAppUiLib/DuiLib` | - |

## 功能列表
| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|---------|---------|---------|
| SRAP协议会话管理 | SRAPSrv | 管理SRAP远程应用会话的创建、连接、断开、保活 | SRAPCommon, SRAPWorker |
| SRAP数据处理 | SRAPWorker | 执行SRAP数据编解码、图像压缩、缓存处理 | SRAPCommon, SRAPPlugin系列 |
| SRAP日志管理 | SfLogService | 收集、压缩、上传SRAP运行日志 | SRAPCommon |
| SRAP运动检测 | libsrap_md | 检测屏幕区域变化，驱动增量编码 | libsrap_cache_manager |
| SRAP图像压缩 | libsrap_jpeg, libsrap_rle | JPEG压缩和RLE行程编码，减少传输数据量 | libsrap_cache_match |
| SRAP缓存管理 | libsrap_cache_manager | 管理图像帧缓存，实现增量传输 | - |
| SRAP缓存匹配 | libsrap_cache_match | 匹配缓存图像块，减少重复传输 | libsrap_cache_manager |
| SRAP流探测 | libsrap_stream_probe | 探测分析数据流特征，优化编码策略 | - |
| SRAP流合并 | libsrap_stream_merge | 合并多个数据流，优化传输 | - |
| SRAP数据采集 | libsrap_collect | 采集统计数据，用于性能分析 | - |
| 会话代理服务 | SfRemoteAppAgent | 管理RemoteApp会话，处理客户端连接请求，维护用户会话状态 | RemoteAppBase, SRAP |
| 用户会话管理 | SfRemoteAppAgent | 管理终端服务会话，监听会话连接/断开事件 | TermService |
| Shell替代 | SfRemoteAppShell | 替代Windows Explorer，作为用户会话的Shell环境 | SfRemoteAppAgent |
| 自动登录 | SfGina/SfCredential | 实现用户自动登录，支持凭据传递 | WinLogon |
| 打印重定向 | PortMonitor, RemoteAppPrintConverter | 将本地打印请求重定向到客户端打印机 | Spooler |
| 输入法重定向 | SfRemoteAppHook, SangforTSF | 将客户端输入法输入重定向到服务器端 | - |
| 文件夹重定向 | RemoteAppApiHook | Hook Shell API，实现文件夹虚拟化 | Detours |
| 磁盘映射 | SfRemoteAppAgent | 将客户端磁盘映射到服务器端 | - |
| 进程监控 | SfRemoteAppMonitor | 监控Agent和SRAP进程运行状态，自动恢复 | - |
| DPI缩放 | SfRemoteAppShell | 支持高DPI显示器缩放 | - |
| 网络访问控制 | RemoteAppNetAccCntl | 实现网络访问策略控制，LSP层过滤 | Winsock LSP |
| Agent自动升级 | SFRemoteAppAgentUpdate | 从服务器下载更新包并安装 | WinHTTP |
| 安全水印 | WinserverWaterMark | 在桌面叠加显示安全水印，防截屏泄密 | - |
| 终端连接启用 | etsc | 通过WMI启用终端服务连接 | WMI |
| RDP虚拟通道 | SfRdpwsx | RDP协议扩展虚拟通道，传输RemoteApp数据 | RDP |
| 智能滚动 | RemoteAppIPoint | 实现水平滚轮支持，IE/Office等应用滚动优化 | - |
| VirtIO存储驱动 | viostor | VirtIO块设备Miniport驱动 | VirtIOLib |
| VirtIO SCSI驱动 | vioscsi | VirtIO SCSI Miniport驱动 | VirtIOLib |
| VirtIO内存气球 | balloon | VirtIO内存气球驱动，动态调整VM内存 | VirtIOLib |
| VirtIO串口驱动 | vioser | VirtIO串口驱动，提供VM间通信通道 | VirtIOLib |
| VirtIO网络驱动 | NetKVM | VirtIO网络驱动，提供高性能网络 | VirtIOLib |
| VSS快照 | vssSnapDll | VSS卷影拷贝快照DLL，P2V场景使用 | VSS |
| VirtIO服务 | sfvirtioservice | VirtIO设备管理服务 | - |
| VMware IP恢复 | RestoreVMwareIp | P2V迁移后恢复VMware虚拟机IP配置 | - |
| 系统准备 | SfSysPrep | 虚拟机部署前系统配置（加入域、计算机名等） | - |
| 任务切换 | SfTaskSwitch | 远程应用任务切换管理 | - |
| 应用虚拟化核心 | svolagent | 应用虚拟化Agent主服务，管理应用发布和策略 | svolsvc, svolpal |
| 应用发布管理 | svolsvc | 应用虚拟化服务DLL，管理应用卷挂载、环境准备、Office配置 | svolbase |
| 进程虚拟化 | svolpal | 进程抽象层(PAL)，实现进程级虚拟化隔离 | svolbase |
| 文件系统过滤 | svoldrv | 内核文件系统过滤驱动，实现文件/注册表重定向 | - |
| 应用虚拟化UI | svolui | 应用发布管理界面，显示应用列表和状态 | DuiLib, svolsvc |
| 命令行管理 | svolcmd | 命令行管理工具，提供服务控制命令 | svolcmdcore |
| 剪贴板同步 | Common/ClipdrCommon | 剪贴板数据同步，支持多种格式 | - |
| 应用商店 | Common/AppStoreCommon | 应用商店公共功能 | - |
| 共享文件夹 | Common/Include/ShareFolder | 共享文件夹虚拟通道通信 | - |
| 打印代理 | Common/PrinterProxy | 打印代理公共功能 | - |
| 用户配置漫游 | Common/upm | 用户数据文件夹重定向(UPM) | - |
| SBC窗口化 | Common/WinSBCCommon | SBC窗口化公共功能 | - |
| RC4加密 | RemoteAppCommon/rc4 | RC4加密算法实现 | - |
| SRAP加密 | RemoteAppCommon/srap_crypto | SRAP协议加密 | OpenSSL |
| 速率限制 | RemoteAppCommon/rate_limiter | 令牌桶速率限制器 | - |
| 循环缓冲区 | RemoteAppCommon/loopbuffer | 高效循环缓冲区实现 | - |
| 窗口消息过滤 | RemoteAppCommon/WindowMsgFilter, Common/WindowMsgFilter | 窗口消息过滤 | - |
| RDP协议转换 | RemoteAppCommon/rdp_proto_conv | RDP协议数据格式转换 | - |
| DirectUI界面 | RemoteAppUiLib/DuiLib | XML驱动的DirectUI界面框架 | - |

## 功能模块概览

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| SRAP会话管理 | SRAPSrv | SRAP服务端主入口，管理SRAP协议会话、消息分发、保活机制 | SRAPCommon, SRAPWorker |
| 会话管理 | SfRemoteAppAgent | RemoteApp主服务入口，管理与服务端的会话连接，处理客户端消息，维护会话状态 | SRAP, RemoteAppBase |
| Shell管理 | SfRemoteAppShell | 替代Explorer作为用户Shell，管理桌面、托盘、窗口 | SfRemoteAppAgent |
| 打印管理 | PortMonitor | 打印端口监视器，实现打印重定向 | RemoteAppPrintConverter |
| 登录认证 | SfGina | 自定义Gina，实现自动登录 | SfCredential |
| 应用虚拟化 | svolagent | 应用虚拟化Agent，管理应用发布和虚拟化策略 | svolsvc, svolpal |
| SRAP图像编码 | SRAPPlugin系列 | SRAP图像编解码插件集合，提供JPEG/RLE/缓存等编码能力 | SRAPCommon |

## 核心数据流

### 1. SRAP远程应用会话建立流程

```
客户端发起连接 → SfRemoteAppAgent接收请求 → 验证用户身份
    → 创建终端服务会话 → SRAPSrv建立SRAP通道
    → SRAPWorker启动编解码 → 加载SRAPPlugin插件
    → 启动SfRemoteAppShell作为Shell → 初始化用户环境 → 应用发布就绪
```

### 2. SRAP图像传输流程

```
应用界面渲染 → SRAPWorker捕获屏幕变化 → libsrap_md运动检测
    → libsrap_cache_manager缓存管理 → libsrap_cache_match缓存匹配
    → libsrap_jpeg/libsrap_rle压缩编码 → libsrap_stream_probe流探测优化
    → libsrap_stream_merge流合并 → SRAPSrv协议封装 → 网络传输
    → 客户端解码显示
```

### 3. 远程应用会话建立流程

```
客户端连接请求 → SfRemoteAppAgent监听端口 → 验证用户身份
    → 创建终端服务会话 → 启动SfRemoteAppShell作为Shell
    → 初始化用户环境(磁盘映射、打印机等) → 应用发布就绪
```

### 4. 打印重定向流程

```
应用打印请求 → Spooler服务 → PortMonitor端口监视器
    → RemoteAppPrintConverter格式转换 → 虚拟通道传输
    → 客户端接收 → 本地打印机输出
```

### 5. 输入法重定向流程

```
客户端输入法输入 → 虚拟通道传输 → SfRemoteAppHook钩子拦截
    → SangforTSF文本服务框架处理 → 转换为服务器输入法事件 → 应用程序接收
```

### 6. 自动登录流程

```
WinLogon启动 → 加载SfGina → 读取凭据信息
    → 调用SfCredential验证 → 自动创建用户会话
    → 启动SfRemoteAppShell → 进入桌面环境
```

### 7. 应用虚拟化流程

```
svolagent服务启动 → svolsvc初始化应用虚拟化环境
    → svoldrv内核驱动挂载文件系统过滤 → svolpal进程抽象层隔离
    → 挂载应用虚拟磁盘 → 配置Office/字体/输入法环境
    → svolui展示应用列表 → 用户点击启动应用
```

### 8. 输入事件流程

```
本地键鼠事件 → SfRemoteAppHook钩子捕获 → 虚拟通道传输
    → SRAPSrv协议处理 → 网络发送 → 客户端接收
    → 客户端输入注入
```

## 模块依赖关系图

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                      SfRemoteAppAgent (核心代理服务)                          │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────────────┐           │
│  │ 会话管理  │  │ 用户管理  │  │ 磁盘映射  │  │   应用商店        │           │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └──────────────────┘           │
└───────┼─────────────┼─────────────┼──────────────────────────────────────────┘
        │             │             │
        ▼             ▼             ▼
┌───────────────────────────────────────────────────────────────────────────────┐
│                         RemoteAppBase (基础库) + Common (公共库)                  │
│  ┌───────────────┐  ┌─────────────────┐  ┌─────────────────────┐            │
│  │ 用户策略管理   │  │ 共享内存管理     │  │    日志管理          │            │
│  │ ClipdrCommon   │  │ AppStoreCommon   │  │  PrinterProxy       │            │
│  └───────┬───────┘  └────────┬────────┘  └──────────┬──────────┘            │
└──────────┼───────────────────┼─────────────────────┼─────────────────────────┘
           │                   │                     │
           ▼                   ▼                     ▼
┌────────────────────┐  ┌─────────────────────────────────────────────────────┐
│ SfRemoteAppShell   │  │              SfGina + SfCredential                    │
│  ┌──────────┐      │  │  ┌──────────┐  ┌──────────┐  ┌───────────────┐    │
│  │ 桌面代理  │      │  │  │ Gina实现  │  │ 凭据提供器 │  │ 自动登录      │    │
│  │ 托盘管理  │      │  │  └──────────┘  └──────────┘  └───────────────┘    │
│  │ 窗口管理  │      │  └────────────────────────────────────────────────────┘
│  │ DPI缩放   │      │
│  └──────────┘      │
└────────────────────┘
        │
        ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                    输入法与API钩子层                                            │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐     │
│  │SfRemoteAppHook│  │SangforTSF    │  │RemoteAppApiHook│ │RemoteAppIPoint│    │
│  │(输入法钩子)   │  │(TSF框架)     │  │(Shell API Hook)│ │(智能滚动)    │    │
│  └──────────────┘  └──────────────┘  └──────────────┘  └──────────────┘     │
└──────────────────────────────────────────────────────────────────────────────┘
        │
        ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                    打印重定向层                                                 │
│  ┌──────────────┐  ┌────────────────────┐  ┌──────────────┐                  │
│  │PortMonitor   │  │RemoteAppPrintConv  │  │RemoteAppPrintUpdate│             │
│  │(端口监视器)  │  │(格式转换器)        │  │(驱动更新)     │                  │
│  └──────────────┘  └────────────────────┘  └──────────────┘                  │
└──────────────────────────────────────────────────────────────────────────────┘
        │
        ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                    SRAP协议层                                                  │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐                        │
│  │  SRAPSrv     │  │  SRAPWorker  │  │  SfLogService│                         │
│  │ (协议服务)   │  │ (数据处理)   │  │ (日志服务)   │                         │
│  └──────┬───────┘  └──────┬───────┘  └──────────────┘                        │
│         │                  │                                                   │
│  ┌──────┴──────────────────┴──────────────────────────────────────────┐     │
│  │                     SRAPPlugin 插件层                                │     │
│  │ ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐ │     │
│  │ │srap_md │ │srap_rle│ │srap_jpeg│ │cache_mg│ │cache_mt│ │stream_ │ │     │
│  │ │运动检测│ │RLE压缩 │ │JPEG压缩│ │缓存管理│ │缓存匹配│ │probe   │ │     │
│  │ └────────┘ └────────┘ └────────┘ └────────┘ └────────┘ └────────┘ │     │
│  └────────────────────────────────────────────────────────────────────┘     │
│  ┌──────────────────┐                                                       │
│  │ SRAPCommon (公共库)│                                                      │
│  └──────────────────┘                                                       │
└──────────────────────────────────────────────────────────────────────────────┘
        │
        ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                    应用虚拟化层 (sfapp)                                        │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐     │
│  │  svolagent   │  │   svolsvc    │  │   svolpal    │  │   svolui     │     │
│  │ (Agent服务)  │  │ (虚拟化服务) │  │ (进程抽象层) │  │ (管理界面)   │     │
│  └──────────────┘  └──────────────┘  └──────────────┘  └──────────────┘     │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐                        │
│  │  svoldrv.sys │  │  svolbase    │  │  svolcmd     │                        │
│  │ (文件系统驱动)│ │ (基础静态库) │  │ (命令行工具) │                        │
│  └──────────────┘  └──────────────┘  └──────────────┘                        │
└──────────────────────────────────────────────────────────────────────────────┘
        │
        ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                    VirtIO驱动层                                                │
│  ┌────────┐ ┌────────┐ ┌────────┐ ┌────────┐ ┌──────────┐ ┌───────────┐     │
│  │viostor │ │vioscsi │ │balloon │ │vioser  │ │ NetKVM   │ │VirtIOLib  │     │
│  │存储驱动│ │SCSI驱动│ │内存气球│ │串口驱动│ │ 网络驱动 │ │VirtIO静态库│    │
│  └────────┘ └────────┘ └────────┘ └────────┘ └──────────┘ └───────────┘     │
└──────────────────────────────────────────────────────────────────────────────┘
        │
        ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                    公共库与工具层                                              │
│  ┌────────────────┐  ┌──────────────────┐  ┌──────────────┐                 │
│  │ RemoteAppCommon│  │   Common          │  │ RemoteAppUiLib│                 │
│  │ (协议/编解码/加密│  │ (剪贴板/打印/UPM) │  │ (DuiLib UI库) │                 │
│  └────────────────┘  └──────────────────┘  └──────────────┘                 │
└──────────────────────────────────────────────────────────────────────────────┘
```

## 日志结构

### 日志格式说明

### 日志目录结构

RApp日志收集后，顶层目录格式为 `<主机名>-Logs`，其下存在两种主要布局：

#### 布局一：完整收集（含系统/环境/SRAP日志）

适用于通过远程应用服务器日志收集工具完整采集的场景。

```
└── <主机名>-Logs
    ├── Environment                          # 系统环境信息
    │   ├── AgentVersion-.txt                # rcserver版本信息
    │   ├── CpuSpeed.txt                     # CPU频率信息
    │   ├── ipconfig.txt                     # 网络配置
    │   ├── NumberOfCores.txt                # CPU核心数
    │   ├── ProcessList.txt                  # 进程列表
    │   ├── ProcessModuleList.txt            # 进程模块列表
    │   ├── set.txt                          # 环境变量
    │   └── sysinfo.txt                      # 系统信息
    ├── Windows-Logs                         # Windows事件日志
    │   ├── Application.evtx
    │   ├── ForwardedEvents.evtx
    │   ├── Security.evtx
    │   ├── Setup.evtx
    │   └── System.evtx
    ├── Windows-dump                         # Windows系统dump（如存在）
    ├── Windows-gp                           # 组策略结果（如存在）
    ├── vdi-Logs                             # VDI组件日志
    │   ├── SRAP/                            # SRAP协议日志
    │   ├── clip/                            # 剪贴板日志
    │   ├── upm/                             # 用户配置漫游日志
    │   ├── Logs/                            # 其他日志
    │   ├── RVLParport/                      # 并行端口重定向日志
    │   ├── RVLSerial/                       # 串口重定向日志
    │   ├── spicelog/                        # SPICE日志
    │   ├── VDOptAppUI/                      # 应用UI日志
    │   ├── VDsso/                           # SSO日志
    │   ├── Edu/                             # 教育特性日志
    │   ├── gpcapture/                       # 组策略捕获日志
    │   └── AgentAppLockerScripts/           # 应用锁脚本日志
    ├── vdedu                                # VD-EDU日志（如存在）
    ├── devicelog                            # 设备日志（如存在）
    ├── vmtools                              # VM Tools日志（如存在）
    ├── NVDIA                                # NVIDIA日志（如存在）
    └── sflogs                               # 核心服务日志
        └── rapp/                            # RemoteApp日志（核心目录）
            ├── <用户名>                      # 用户会话日志目录
            │   ├── app_shell.log            # Shell日志（SfRemoteAppShell）
            │   ├── app_start.log            # 应用启动日志
            │   ├── app_printconv.log         # 打印转换日志（部分用户有）
            │   └── app_agent.log            # 服务端Agent日志（部分用户有）
            ├── SYSTEM                       # 系统级日志目录
            │   ├── app_agent.log            # 服务端Agent日志（SfRemoteAppAgent）
            │   ├── app_console.log          # 控制台日志（SfRemoteAppConsole）
            │   ├── app_init.log             # 初始化日志（SfRemoteAppInit）
            │   ├── app_monitor.log          # 监控日志（SfRemoteAppMonitor）
            │   ├── app_printud.log          # 打印驱动更新日志（RemoteAppPrintUpdate）
            │   └── app_ud.log               # 升级日志（SFRemoteAppAgentUpdate）
            └── _VDI_<用户名>                 # VDI远程桌面用户日志目录
                ├── app_shell.log            # Shell日志
                └── app_start.log            # 应用启动日志
```

#### 布局二：仅核心日志（仅 sflogs/rapp）

仅包含 RemoteApp 核心日志，适用于从运行中的服务器直接拷贝的场景。

```
└── rapp
    ├── <用户名>                              # 普通用户日志目录
    │   ├── app_shell.log                    # Shell日志（SfRemoteAppShell）
    │   └── app_start.log                    # 应用启动日志
    ├── SYSTEM                               # 系统级日志目录
    │   ├── app_agent.log                    # 服务端Agent日志（SfRemoteAppAgent）
    │   ├── app_console.log                  # 控制台日志（SfRemoteAppConsole）
    │   ├── app_init.log                     # 初始化日志（SfRemoteAppInit）
    │   ├── app_monitor.log                  # 监控日志（SfRemoteAppMonitor）
    │   ├── app_printud.log                  # 打印驱动更新日志（RemoteAppPrintUpdate）
    │   └── app_ud.log                       # 升级日志（SFRemoteAppAgentUpdate）
    └── _VDI_<用户名>                         # VDI远程桌面用户日志目录
        ├── app_shell.log                    # Shell日志
        ├── app_start.log                    # 应用启动日志
        └── app_printconv.log                # 打印转换日志（部分用户）
```

> **日志文件与模块映射：**
> - `app_shell.log` → **SfRemoteAppShell**
> - `app_agent.log` → **SfRemoteAppAgent**
> - `app_monitor.log` → **SfRemoteAppMonitor**
> - `app_console.log` → **SfRemoteAppConsole**
> - `app_init.log` → **SfRemoteAppInit** / **SfRemoteAppInitx64**
> - `app_printud.log` → **RemoteAppPrintUpdate**
> - `app_ud.log` → **SFRemoteAppAgentUpdate**
> - `app_printconv.log` → **RemoteAppPrintConverter**
> - `app_start.log` → **SfRemoteStarter**
> - `app_uninstall.log` → 无关紧要，无对应模块
>
> **目录命名规则：**
> - 用户目录名即对应用户登录名
> - `_VDI_` 前缀表示VDI远程桌面用户
> - 部分用户目录下可能包含 `app_printconv.log`（打印转换）或 `app_agent.log`