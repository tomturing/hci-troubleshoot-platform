# windows Agent 平台架构知识库

## 项目简介
vDesktopServ 是深信服 VDI 桌面虚拟化解决方案的 Windows 虚拟机（独享桌面）代理组件，运行在虚拟机内部，负责处理客户端与虚拟机之间的交互，抓取虚拟机的图像、音频等数据发送给终端。

## 关键事项
- VDI5.9.8之前版本最多支持双屏
- 如果虚拟机没有安装VDAgent、RVLAgent驱动，vdi客户端访问该虚拟机时，无法同步客户端的分辨率和dpi，鼠标点击可能出现不准确
- 如果虚拟机没有安装qxl驱动，虚拟机默认会启用VGA标准显示器，hci控制台还是能正常显示虚拟机的画面
- HCI 的windows server虚拟机，不需要安装qxl驱动或VDAgent，其不需要依赖vdc管理，不需要vdi客户端端接入，不支持UPM、剪贴板等功能。
- NVidia 显卡的3D虚拟机，需要NVIDIA的软件授权，鉴权成功才能正常使用；否则容易出现卡慢或者分辨率无法修改（仅能使用1280x720分辨率）等问题
- 3D 虚拟机的显卡选型与兼容性以「显卡（GPU/vGPU）兼容性列表」为准：**型号未收录、现场 VDI 版本低于该型号「最低支持VDI版本」、或把仅支持直通的型号（`是否支持vgpu=0`）按 vGPU 切分部署，均属于不受支持（能力边界），不应按驱动/协议故障排查**
- UPM同步数据量过大时，影响系统开关机速度

## 模块列表

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|----------|--------|--------|
| VDAgent | VDAgent.exe | VDI虚拟桌面Agent核心模块，负责与VDC控制器通信、会话管理、策略下发、应用商店管理、域加入等功能 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDAgent` | vdagent.log |
| RVLAgent | RVLAgent.exe | 基于SPICE协议的VDI Agent核心，负责处理spice协议消息的收发、显示设置、音频处理、用户策略解析、分辨率同步、鼠标输入、客户端心跳维护等 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/RVLAgent/vdagent` | rvlagent.log |
| VDShell | VDShell.exe | VDI虚拟桌面用户权限Shell进程，负责用户桌面重定向,策略应用,远程协助,个人云盘等功能,负责RVLClip.exe、CheckEnv.exe、Dvchost.exe、rvlvprinter.exe、sfproxy.exe等进程创建守护等 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDShell` | vdshell.log |
| VDDisplay | VDDisplay.exe | 仅支持3D虚拟机，2D虚拟机不支持该模块。是3D虚拟桌面sgax2.0协议抓图编码模块，负责屏幕捕获、视频编码(H264/HEVC)、显示器管理，支持NVIDIA NVENC和AMD AMF GPU硬件加速 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDDisplay/VDDisplay` | vddisplay.log |
| VDEncoder | VDEncoder.dll | 3D虚拟桌面sgax2.0协议视频编码动态库，提供H264/HEVC编码能力，支持GPU硬件加速 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDDisplay/VDEncoder` | vddisplay.log |
| VDDisplayService | VDDisplayService.exe | 监控模块负责VDDisplay进程的启动和保活，如果VDDisplayService没有启动3D会自动切换为sgax1.0协议 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDDisplay/VDDisplayService` | vddisplay_srv.log |
| VDHook | VDHook.dll / VDHook64.dll | API Hook动态库，基于Detours库拦截和重定向系统API调用，包含User32/Kernel32/Advapi32/NtDll/Shell32/GDI32/D3D9/DirectDraw/Comctl32/WinSpool/ws2_32等DLL的Hook实现，覆盖显示分辨率管理、远程会话伪装、屏幕保护控制、CAD光标优化(D3D渲染管线和GDI)、虚拟打印机重定向、Wacom数位板校准、极域电子教室兼容、暴风影音/WMP视频优化、进程白名单过滤、服务端光标控制等功能 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDHook` | vdhook.log |
| VDBase | VDBase.dll / VDBase64.dll | 基础库动态库，提供公共组件如CAD光标优化、事件日志、共享内存、会话控制、AppLocker等基础功能 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDBase` | - |
| SRAPDiskService | SRAPDiskService.dll | 磁盘映射服务，实现虚拟机与客户端之间的磁盘映射spice通道功能，基于VirtualBox共享文件夹协议 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/ShareFolders/SRAPDiskService` | dvchost.log |
| SRAPDiskNP | SRAPDiskNP.dll | 磁盘映射网络提供者动态库，实现网络磁盘挂载和文件系统代理 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/ShareFolders/SRAPDiskNP` | - |
| SRAPDiskDrv | SRAPDiskDrv.sys | 磁盘映射核心内核驱动，实现文件系统微过滤驱动和磁盘通信，代理虚拟机磁盘映射irp请求并通过SRAPDiskService发送给客户端 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/ShareFolders/SRAPDiskDrv` | - |
| ShareFolders Installer | Installer.exe | 磁盘映射安装程序 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/ShareFolders/Installer` | - |
| VDEdu | EduTool.exe (EduAssistService) | 极域功能服务，包含屏幕广播、音频采集、远程协助等教学功能 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDEdu` | VDEdu.log |
| VDEduShell | VDEduShell.exe | 极域Shell程序，极域环境管理 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDEdu/VDEduShell` | VDEduShell.log |
| EduAssistService | EduAssistService.exe | 极域辅助服务程序，管理教师端辅助功能 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDEdu/EduAssistService` | EduAssistService.log |
| EduAssistDll | EduAssistDll.dll | 极域辅助动态库，实现辅助功能的DLL注入 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDEdu/EduAssistDll` | EduAssistDll.log |
| EduRemoteStart | EduRemoteStart.dll | 极域远程启动动态库，实现远程启动极域应用 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDEdu/EduRemoteStart` | EduRemoteStart.log |
| EduUpdate | EduUpdate.exe | 极域更新程序，管理极域组件版本升级 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDEdu/EduUpdate` | EduUpdate.log |
| EduMsgChannel | EduMsgChannel.exe | 极域消息通道程序，实现极域场景消息传递 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDEdu/EduMsgChannel` | EduMsgChannel.log |
| EduIGMPTool | EduIGMPTool.exe | 极域IGMP组播工具，支持组播网络管理 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDEdu/EduIGMPTool` | EduIGMPTool.log |
| EduMythwareMonitor | EduMythwareMonitor.exe |极域监控程序，兼容极域电子教室 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDEdu/EduMythwareMonitor` | EduMythwareMonitor.log |
| EduProxyScreen | EduProxyScreen.dll | 极域屏幕代理动态库，实现屏幕广播代理 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDEdu/EduProxyScreen` | EduProxyScreen.log |
| EduDataChannel | EduDataChannel.dll |极域数据通道动态库，用于极域场景的数据传输 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDEdu/EduDataChannel` | EduDataChannel.log |
| Redirection | Redirection.dll |极域重定向动态库，实现极域场景设备重定向 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDEdu/Redirection` | Redirection.log |
| RedirectionPlugins | EduMediaRedirectZR.dll | 极域媒体重定向插件，支持ZR媒体重定向 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDEdu/RedirectionPlugins` | EduMediaRedirectZR.log |
| SRAPMMRFilter | SRAPMMRFilter.ax | 多媒体重定向(MMR) DirectShow滤镜，支持将虚拟机的Windows Media Player、暴风影音等视频重定向到客户端本地解码播放 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDSRAPMMR/SRAPMMRFilter` | dvchost.log |
| ChromeMMRFilter | ChromeMMRFilter.ax | Chrome浏览器视频重定向DirectShow滤镜，支持Chrome浏览器视频重定向到客户端本地解码播放 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDSRAPMMR/ChromeMMRFilter` | dvchost.log |
| DVCHost | DVCHost.exe | DVC宿主程序，一个DVCHost包含多个插件功能。为减少进程数量，采用类似Windows svchost服务的设计思路 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDSRAPMMR/DVCHost` | dvchost.log |
| SRAPMMRService | SRAPMMRService.dll | MMR服务动态库 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDSRAPMMR/SRAPMMRService` | - |
| ProxyGraph | ProxyGraph.dll | 代理图动态库，用于DirectShow滤镜链 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDSRAPMMR/ProxyGraph` | - |
| SRAPTransformFilter | SRAPTransformFilter.ax | MMR转换DirectShow滤镜，实现视频格式转换 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDSRAPMMR/SRAPTransformFilter` | - |
| MMRConfiger | MMRConfiger.exe | MMR配置工具，配置多媒体重定向参数 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDSRAPMMR/MMRConfiger` | - |
| RegACL | RegACL.exe | 注册表ACL工具，管理MMR相关注册表权限 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDSRAPMMR/RegACL` | - |
| SangforMMRSetup | SangforMMRSetup.exe | MMR安装程序，安装MMR组件 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDSRAPMMR/SangforMMRSetup` | - |
| WindowTracker | WindowTracker.dll | 窗口追踪器动态库，用于视频重定向功能的窗口位置大小追踪 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDSRAPMMR/WindowTracker` | - |
| FlashRedirectObj | FlashRedirectObj.dll | Flash重定向COM对象，实现Flash内容远程播放 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDSRAPFR/FlashRedirectObj` | - |
| npFlashRedirect | npFlashRedirect.dll | Flash重定向NPAPI浏览器插件 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDSRAPFR/npFlashRedirect` | - |
| FlashDataChannel | FlashDataChannel.dll | Flash数据通道动态库 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDSRAPFR/FlashDataChannel` | - |
| InitPlugin | InitPlugin.exe | Flash重定向初始化插件程序 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDSRAPFR/InitPlugin` | - |
| CheckEnv | CheckEnv.exe | Flash重定向环境检查程序，检查Flash运行环境 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDSRAPFR/CheckEnv` | - |
| VDIME | VDIME.ime / VDIME64.ime | 已经废弃 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDIME` | - |
| VDTray | VDTray.exe | 系统托盘程序，显示连接状态、提供USB映射配置等功能入口 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDTray/VDTray` | - |
| VDInit | VDInit.exe / VDInit64.exe | 提权模块，负责启动VDShell、高权限注册表操作、组策略应用等 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDInit` | vdinit.log |
| VDGina | VDGina.dll | xp登录凭证模块(GINA)，处理Windows登录认证和域登录,已废弃 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDGina` | - |
| VDsso | VDsso.dll / VDssoxp.dll / VDssox64.dll | 单点登录(SSO)动态库，实现用户自动登录 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDsso` | vdsso.log |
| VDIControl | VDIControl.exe | VDI控制模块，提供虚拟桌面连接控制接口 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDIControl` | - |
| VDMonitor | VDMonitor.exe | 显示器监控模块，监控显示器状态变化 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDMonitor` | vdmonitor.log |
| VDOptApp | VDOptApp.exe / VDOptApp64.exe | Windows 10性能优化工具，基本已废弃，功能已集成到SangforCDOpti | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDOptApp` | vdoptapp.log |
| VDOptAppUI | VDOptAppUI.exe | 优化应用UI模块，基于DuiLib提供桌面优化配置界面 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDOptAppUI` | VDOptAppUI.log |
| VDWinTrack | VDWinTrack.exe | windows10 sbc资源模块，窗口追踪模块，追踪窗口位置和状态变化 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDWinTrack` | - |
| VDRamdiskMgr | VDRamdiskMgrx86.exe / VDRamdiskMgrx64.exe | 内存磁盘管理模块，管理虚拟内存盘 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDRamdiskMgr` | - |
| RVLClip | RVLClip.exe | 剪贴板模块，实现本地与远程剪贴板同步，含剪贴板审计功能 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/RVLClip` | rvlclip.log |
| RVLSerialRedServer | RVLSerialRedServer.dll | 串口重定向服务端，实现串口设备远程重定向 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/RVLSerialRedServer` | - |
| RVLParportRedServer | RVLParportRedServer.dll | 并口重定向服务端，实现并口设备远程重定向 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/RVLParportRedServer/RVLParportRedServer` | - |
| rvlvprinter | rvlvprinter.exe | 虚拟打印机模块，实现打印任务远程重定向 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/rvlvprinter` | rvlvprinter.log |
| VDBrowserRedir | VDBrowserRedir.dll | 浏览器重定向动态库，实现浏览器内容重定向 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDBrowserRedir` | - |
| VDProxyProvider | VDProxyProvider.dll / VDProxyProvider64.dll | 代理提供者动态库，提供网络代理功能 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDProxyProvider` | - |
| VDProxyWfp | VDProxyWfp.sys | WFP(Windows Filtering Platform)内核驱动，主要为实现就近打印功能添加，让虚拟机和客户端的共享打印机网络可以通 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDProxyWfp` | - |
| VDDrvInstall | VDDrvInstall.exe | WFP驱动安装程序 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDProxyWfp/VDDrvInstall` | - |
| VDLogTran | VDLogTran.dll | 日志传输动态库，负责日志收集和上报 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDLogTran` | - |
| VDFileExport | VDFileExport.exe | 文件导出模块，实现文件导出功能 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDFileExport/VDFileExport` | vdexport.log |
| VDFileExportShlMenu | VDFileExportShlMenu.dll | 文件导出Shell菜单扩展 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDFileExport/VDFileExportShlMenu` | - |
| VDBatteryTray | VDBatteryTray.exe | 电池托盘模块，显示虚拟机电池状态 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDBatteryTray/VDBatteryTray` | - |
| VDNetCfgHelper | VDNetCfgHelper.exe | 网络配置助手模块，辅助网络配置 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDNetCfgHelper` | - |
| VDAppLockerHelper | VDAppLockerHelper.exe | 应用锁定助手模块，实现应用白名单控制 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDAppLockerHelper` | - |
| VDPluginHook | VDPluginHook.exe | 插件Hook模块，实现插件级别的API拦截 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDPluginHook` | - |
| SVOLAgent | svolagent.exe | 软件分发录制(Software Volume License)服务，以Windows服务形式运行，负责软件分发录制功能，通过Winlogon通知接收登录/注销事件，与svolsvc.dll协同完成软件分发任务的录制与上报 | `<rcserver代码路径>/x86/vRemoteApp/sfapp/src/agent/svolagent` | svolagent.log |
| SangforCDOpti | SangforCDOpti.exe | 优化应用模块，提供桌面性能优化配置,打印机代理配置,打印机配置保留,应用商城等功能实现 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/SangforCDOpti/SangforCDOpti` | sfcdopt.log |
| RemoteAppPrintUpdate | RemoteAppPrintUpdate.exe | 虚拟打印更新模块，管理打印驱动更新 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/RemoteAppPrintUpdate` | RemoteAppPrintUpdate.log |
| RemoteAppPrintConverter | RemoteAppPrintConverter.exe | 虚拟打印转换模块，转换打印文档格式 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/RemoteAppPrintConverter` | RemoteAppPrintConverter.log |
| PrinterProxyAgent | PrinterProxyAgent.dll | 打印机代理动态库，处理打印任务代理 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/PrinterProxyAgent` | - |
| VDAgentUpdate | VDAgentUpdate.exe | Agent更新模块，处理Agent自动升级 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDAgentUpdate` | vdupdater.log |
| VDIMEInstaller | VDIMEInstaller.exe | 已废弃，输入法安装模块，安装输入法组件 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDIMEInstaller` | - |
| VDesktopHelper | VDesktopHelper.exe | 桌面助手模块，提供辅助功能如语言配置、热修复检测等 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDesktopHelper` | vdhelper.log |
| vdservice | vdservice.exe | 负责拉起RVLAgent进程，并守护RVLAgent进程 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/RVLAgent/vdservice` | rvlservice.log |
| SMPService | SMPService.dll | 进程优先级,进程绑核,锁屏降核等功能实现 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/RVLAgent/SMPService` | smpservice.log |
| vdProxyAuth | vdProxyAuth.exe | USB代理认证模块 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/RVLAgent/vdProxyAuth` | - |
| SfRdpwsx | SfRdpwsx.dll / SfRdpwsxX64.dll | 已废弃 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/SfRdpwsx` | - |
| ChangeComPort | ChangeComPort.exe | COM口修改模块，修改串口配置 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/ChangeComPort` | - |
| SetPrimaryScreen | SetPrimaryScreen.exe | 已废弃 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/SetPrimaryScreen` | - |
| AdjustWinServer | AdjustWinServer.exe / AdjustWinServer64.exe | 在VDI 5.9.6之前版本，VDI不支持Windows Server虚拟机。该模块修改Windows Server相关配置，使VDI Agent能在Windows Server虚拟机上安装运行 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/AdjustWinServer` | AdjustWinServer.log |
| SfSysPrep | SfSysPrep.sys | boot驱动,主要实现cpuid下发,计算机名称修改,指定ip地址 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/SfSysPrep` | - |
| KDLaunch | KDLaunch.exe | 内核调试启动器，支持虚拟机内核调试 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VirtualKD/KDLaunch` | - |
| kdclient | kdclient.dll | 内核调试客户端动态库 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VirtualKD/kdclient` | - |
| kdvm | kdvm.dll | 内核调试虚拟机模块动态库 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VirtualKD/kdvm` | - |
| kdkvm | kdkvm.sys | 内核调试驱动 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VirtualKD/kdkvm` | - |
| TitanRenderer | TitanRenderer.exe | 已废弃，Titan渲染器后端程序，G2G 3D重定向 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDGAX/G2G/render/backend/TitanRenderer` | - |
| TitanOGL | TitanOGL.dll | 已废弃，Titan OpenGL动态库 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDGAX/G2G/render/frontend/TitanOGL` | - |
| TitanSGAXService | TitanSGAXService.dll | 已废弃，Titan SGAX服务动态库 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDGAX/G2G/render/frontend/TitanSGAXService` | - |
| d3d9 | d3d9.dll | 已废弃，Direct3D 9替换动态库，用于G2H 3D重定向 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDGAX/G2H/Titan3D/gl/frontend/d3d9` | - |
| GPCapture | GPCapture.dll | 3D虚拟桌面sgax1.0协议的抓图模块，GPU捕获动态库 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDGAX/G2H/Titan3D/gl/frontend/GPCapture` | GPCapture.log |
| FPBack | FPBack.sys | sgax1.0使用，后端内核驱动 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDGAX/G2H/Titan3D/fp-drivers/FPBack` | - |
| FPFront | FPFront.sys | sgax1.0使用，前端处理器内核驱动，GPCapture抓图后通过该驱动将图像数据传输给HCI | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDGAX/G2H/Titan3D/fp-drivers/FPFront` | - |
| iom_filter | iom_filter.lib | 已废弃,IO管理过滤静态库 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/IOMG/IOMG_vs/iom_filter` | - |
| ServiceHost | ServiceHost.sys | 注册表保护内核驱动，实现还原/池模式虚拟机加域、DPI同步、VDI重要服务驱动的注册表守护 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/Drivers/ServiceHost` | - |
| RVLParallelBus | RVLParallelBus.sys | 并口总线内核驱动 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/Drivers/RVLParallel/RVLParallelBus` | - |
| RVLParport | RVLParport.sys | 并口重定向内核驱动 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/Drivers/RVLParallel/RVLParport` | - |
| VDSysProcess | VDSysProcess.sys | 驱动级Hook注入，配合VDHook.dll使用，将VDHook注入到第三方进程 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/Drivers/VDSysProcess/Driver` | - |
| ChannelAPI | ChannelAPI.dll | VirtIO通道API动态库，提供VirtIO通信接口 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/Drivers/VirtioWin/ChannelAPI` | ChannelAPI.log |
| VDFileGuard | VDFileGuard.exe | 文件保护应用 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/Drivers/VDFileGuard` | VDFileGuard.log |
| IOMRing | IOMRing.sys | 已废弃,IOM环形缓冲区内核驱动，提供IO请求跟踪 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/Drivers/IOMRing` | - |
| MiniFilterInstall | MiniFilterInstall.exe | 文件系统微过滤驱动安装程序 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/Drivers/MiniFilterInstall` | - |
| ServiceProtInstall | ServiceHost.exe | 注册表保护驱动安装程序 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/Drivers/ServiceProtInstall` | ServiceProtInstall.log |
| minifilter | minifilter.sys | 文件系统微过滤驱动,UPM文件夹重定向功能实现,explorer进程启动监控,文件导入导出审计实现 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/Drivers/minifilter` | - |
| sfstorfilter | sfstorfilter.sys | 存储过滤内核驱动 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/Drivers/sfstorfilter` | - |
| sfstorfilterInstall | sfstorfilterInstall.exe | 存储过滤驱动安装程序 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/Drivers/sfstorfilterInstall` | - |
| VirtIO | VirtIO.lib | VirtIO核心库，提供VirtIO设备通信接口 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/Drivers/VirtioWin/VirtIO` | - |
| TitanGPU | TitanGPU.sys | 2D虚拟机 windows 10/11虚拟机的qxl显示驱动，基于qxl源码上开发的Titan GPU内核驱动 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/Drivers/TitanGPU/TitanGPU` | - |
| TitanPort | TitanPort.sys | windows 7/xp虚拟机的qxl显示驱动，Titan GPU内核驱动 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/Drivers/qxl/miniport` | - |
| TitanDisplay | TitanDisplay.dll | windows 7/xp虚拟机的显示驱动，Titan GPU内核驱动 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/Drivers/qxl/display` | - |
| VDGPUProxy | VDGPUProxy.dll | 3D WIN10/WIN11虚拟显示器,在amd显卡,消费级NV显卡直通等显卡不挂载显示器场景下,虚拟出显卡对应的显示器 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/Drivers/VDGPUProxy/VDGPUProxy` | VDGPUProxy.log |
| AutoCadCursorOpt | AutoCadCursorOpt.arx | AutoCAD光标优化动态库，优化AutoCAD系列软件光标显示 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/AutoCadCursorOpt` | AutoCadCursorOpt.log |
| ZwCadCursorOpt | ZwCadCursorOpt.zrx | ZWCAD光标优化动态库，优化中望CAD软件光标显示 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/ZWCadCursorOpt` | ZWCadCursorOpt.log |
| SangforInstaller | SangforInstaller.exe | 安装程序模块，提供软件安装卸载功能 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/SangforInstaller/Installer` | Installer.log |
| Packager | Packager.exe | 打包程序模块，生成安装包 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/SangforInstaller/Packager` | Packager.log |
| VDAgentPS | VDAgentPS.dll | VDAgent代理/存根动态库(COM) | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDAgent` | - |
| VDMonitorPS | VDMonitorPS.dll | VDMonitor代理/存根动态库(COM) | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDMonitor` | - |
| base | base.lib | 基础静态库，提供公共工具函数(文件/注册表/版本检测) | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/Tools/base` | - |
| VDSysCfgSync | VDSysCfgSync.dll | 系统配置同步动态库 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/Tools/VDSysCfgSync` | VDSysCfgSync.log |
| VDSysCfgSyncTool | VDSysCfgSyncTool.exe | 系统配置同步工具 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/Tools/VDSysCfgSyncTool` | VDSysCfgSyncTool.log |
| VDGetMD5 | VDGetMD5.exe | MD5校验工具 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/Tools/VDGetMD5` | - |
| upmanagement | upmanagement.exe | UPM(用户配置文件管理)服务主程序，以Windows服务形式运行，接收Winlogon登录/注销通知 | `<rcserver代码路径>/x86/vRemoteApp/sfupm/src/agent/upmanagement` | upmanagement.log |
| upmsvc | upmsvc.dll | UPM核心服务DLL，实现用户配置文件同步、文件夹重定向、策略引擎、FSLogix策略、磁盘管理等核心功能 | `<rcserver代码路径>/x86/vRemoteApp/sfupm/src/agent/upmsvc` | upmanagement.log |
| upmpal | upmpal.dll | UPM平台抽象层DLL，实现与宿主(物理机/虚拟机)的交互接口 | `<rcserver代码路径>/x86/vRemoteApp/sfupm/src/agent/upmpal` | upmanagement.log |
| upmbase | upmbase.lib | UPM基础静态库，提供RPC/注册表/文件/磁盘/安全/服务控制/驱动辅助等公共工具 | `<rcserver代码路径>/x86/vRemoteApp/sfupm/src/agent/upmbase` | - |
| upmrpc_stub | (无二进制输出) | UPM RPC存根生成项目，编译IDL文件(iupmagent.idl/iupmpal.idl/upmcommon.idl)生成RPC客户端/服务端桩代码 | `<rcserver代码路径>/x86/vRemoteApp/sfupm/src/agent/upmrpc_stub` | - |
| UpmDataSyncUI | UpmDataSyncUI.exe | UPM数据同步UI程序，基于DuiLib显示数据同步进度界面(仅Win32) | `<rcserver代码路径>/x86/vRemoteApp/sfupm/src/agent/UpmDataSyncUI` | UpmDataSyncUI.log |
| msgtips | msgtips.exe | UPM消息提示程序，基于MFC显示消息通知 | `<rcserver代码路径>/x86/vRemoteApp/sfupm/src/agent/msgtips` | msgtips.log |
| errmsg | errmsg.dll | UPM错误消息资源DLL，编译消息定义文件(.mc)生成错误码资源(ErrorCode.h) | `<rcserver代码路径>/x86/vRemoteApp/sfupm/src/agent/errmsg` | - |
| UpmTool | UpmTool.exe | UPM诊断工具，提供驱动控制和文件系统过滤器管理功能 | `<rcserver代码路径>/x86/vRemoteApp/sfupm/src/tool/UpmTool` | UpmTool.log |
| CrossFrameworkDrv | sfPathEngine.sys | UPM文件系统路径引擎内核驱动，实现文件路径重定向和过滤，拦截文件IO请求进行路径映射 | `<rcserver代码路径>/x86/vRemoteApp/sfupm/src/crossframework/CrossFrameworkDrv` | - |
| CrossFrameworkDll | sfPathEngine.dll | UPM文件系统路径引擎用户态DLL，提供路径重定向的用户态接口，与sfPathEngine.sys驱动配合工作 | `<rcserver代码路径>/x86/vRemoteApp/sfupm/src/crossframework/CrossFrameworkDll` | sfPathEngine.log |
| host-renderer | sgax1协议转发进程 | win7 3d虚拟机图像数据转发进程 | `<rcserver代码路径>/wins/x86/vRemoteApp/vDesktopServ/VDGAX/G2H/Titan3D/host-renderer` | sfvt_renderer_*.log |
| sfp2vdriver | sfp2v.sys | vdi5.9.0及以后版本，hci架构上的vmtool模块。Windows 内核驱动程序，为 P2V 迁移过程提供文件保护能力。通过 IoCreateFile 以独占/共享方式打开受保护文件并保持句柄不释放，防止迁移期间源文件被修改或删除；维护受保护文件链表(g_ProtectFileList)并持久化到注册表 HKLM\SYSTEM\CurrentControlSet\Services\SFP2V\File，驱动启动时自动枚举注册表重建保护列表。提供 IOCTL 接口支持版本查询、添加/移除保护文件、查询保护数量与列表、读取受保护文件内容（Section 映射方式）、获取文件检索指针、查询 BIOS 是否禁用 VT（读取 MSR_IA32_FEATURE_CONTROL 寄存器）、清理全部保护文件等操作。WDK 编译，包含 AMD64 平台 msr.asm 汇编文件 | <vmtool代码路径>/windows/sfp2vdriver | G2HProxy.log |
| sfreportservice | sfreportservice.exe | vdi5.9.0及以后版本，hci架构上的vmtool模块。Windows 平台 vmtools 报表服务，作为 ATL/COM Win32 服务（sf_report_service）运行，通过 vm_ipc 与宿主机通信，采集并上报虚拟机信息（CPU/内存/网络/IP/GPU/磁盘/系统环境），支持 Balloon 内存回收、网卡/IP 变更监听、IPv6 监控、Aops 插件下载等控制命令 | <vmtool代码路径>/windows/sfreportservice | sfreportservice.exe.log |
| RestoreVMwareIp | RestoreVMwareIp.exe | vdi5.9.0及以后版本，hci架构上的vmtool模块。基于 MFC 的对话框程序，迁移到 VMware 平台后自动拉起。枚举备份的非 DHCP 网卡 IP 配置与当前 VMware 网卡，由用户选择映射关系后恢复 IP/网卡名/启用状态等网络配置信息 | <vmtool代码路径>/windows/RestoreVMwareIp | - |
| sfp2vservice | sfp2vservice.exe | vdi5.9.0及以后版本，hci架构上的vmtool模块。Windows 系统服务程序（ATL/MFC 服务），作为 P2V 迁移后 vmtools 主服务运行（服务名 sfp2vservice，SERVICE_AUTO_START，依赖 RPCSS）。检测当前是否运行在虚拟机环境(CheckVirtual)，物理机下备份网卡 IP 配置，KVM 虚拟机下恢复 IP 配置到新加载的 virtio 网卡；尝试安装 Intel E1000 82540EM 网卡驱动；恢复完成后检查磁盘状态并清除只读属性；支持 -RegServer/-UnregServer/-Service 命令行参数完成 COM 服务注册/注销；集成 SEH 异常捕获生成 dump 到 %SystemRoot%\Temp\Sfp2v | <vmtool代码路径>/windows/sfp2vservice | G2HProxy.log |
| sfp2vserviceps | sfp2vserviceps.dll | vdi5.9.0及以后版本，hci架构上的vmtool模块。sfp2vservice 的 COM Proxy/Stub DLL（由 sfp2vserviceps.mk + sfp2vserviceps.def 定义），通过 nmake 单独构建。导出 DllGetClassObject、DllCanUnloadNow、GetProxyDllInfo、DllRegisterServer、DllUnregisterServer 五个标准 OLE 接口，用于跨进程 COM 调用的接口 marshalling | <vmtool代码路径>/windows/sfp2vservice | 无（无独立日志） |
| sfvirtionewdevicedetect | CheckNewDevice.exe | vdi5.9.0及以后版本，hci架构上的vmtool模块。新网络设备检测/驱动更新服务程序（隐藏窗口 EXE）。启动后循环调用 NetworkAdapterScan 扫描新增 virtio 网卡设备并安装驱动，支持 /update、/install（注册设备变化通知，监听 DBT_DEVICEARRIVAL/DBT_DEVNODES_CHANGED 事件，热插拔时自动触发驱动安装），通过注册表 DeviceNumber 记录设备编号 | <vmtool代码路径>/windows/sfvirtionewdevicedetect | G2HProxy.log |
| sfvirtioservice | sftoolservice.exe | vdi5.9.0及以后版本，hci架构上的vmtool模块。virtio 工具核心后台 Windows 服务（ATL COM 服务）。服务启动后判断虚拟平台是否迁移（vmware<->HCI），迁移时启用模块更新、修复磁盘状态并恢复 IP 配置；非迁移则执行 SangforService。支持创建自动登录用户并重启、删除 Sangfor 账户、IP 配置恢复、virtio 安装标志位管理、鼠标注册表修改、调用设备检测、磁盘状态检查、平台权限授权 | <vmtool代码路径>/windows/sfvirtioservice | G2HProxy.log |
| vssSnapDll | vssSnapDll.dll | vdi5.9.0之前版本，vmp架构上的vmtool模块。VSS快照DLL，用于P2V场景下的卷影拷贝 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppFastio/p2v/windows/vssSnapDll` | - |
| sfvirtioservice | sfvirtioservice.exe | vdi5.9.0之前版本，vmp架构上的vmtool模块。VirtIO服务程序，管理VirtIO设备 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppFastio/p2v/windows/sfvirtioservice` | - |
| RestoreVMwareIp | RestoreVMwareIp.exe | vdi5.9.0之前版本，vmp架构上的vmtool模块。VMware IP恢复工具 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppFastio/p2v/windows/RestoreVMwareIp` | - |
| sfp2vuninst | sfp2vuninst.exe | vdi5.9.0之前版本，vmp架构上的vmtool模块。P2V卸载程序 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppFastio/p2v/windows/sfp2vuninst` | - |
| VirtIOLib | VirtIOLib.lib | vdi5.9.0之前版本，vmp架构上的vmtool模块。VirtIO静态库，提供VirtIO设备基础操作接口 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppFastio/vtp-Virtio-guest-windows-driver/VirtIO` | - |
| viostor | viostor.sys | vdi5.9.0之前版本，vmp架构上的vmtool模块。VirtIO存储驱动(内核驱动)，Miniport驱动 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppFastio/vtp-Virtio-guest-windows-driver/viostor` | - |
| vioscsi | vioscsi.sys | vdi5.9.0之前版本，vmp架构上的vmtool模块。VirtIO SCSI驱动(内核驱动)，Miniport驱动 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppFastio/vtp-Virtio-guest-windows-driver/vioscsi` | - |
| balloon | balloon.sys | vdi5.9.0之前版本，vmp架构上的vmtool模块。VirtIO内存气球驱动(内核驱动)，KMDF驱动 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppFastio/vtp-Virtio-guest-windows-driver/Balloon/sys` | balloon.log |
| vioser | vioser.sys | vdi5.9.0之前版本，vmp架构上的vmtool模块。VirtIO串口驱动(内核驱动)，KMDF驱动 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppFastio/vtp-Virtio-guest-windows-driver/vioserial/sys` | libtestsvc.log |
| NetKVM | netkvm.sys | vdi5.9.0之前版本，vmp架构上的vmtool模块。VirtIO网络驱动(内核驱动)，WDM驱动 | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppFastio/vtp-Virtio-guest-windows-driver/NetKVM` | - |
| netkvmco | netkvmco.dll | vdi5.9.0之前版本，vmp架构上的vmtool模块。NetKVM协作安装DLL | `<rcserver代码路径>/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppFastio/vtp-Virtio-guest-windows-driver/NetKVM/CoInstaller` | - |

## 常驻服务列表

> 实测环境：Windows 10 虚拟机，VDAgent 5.9.8.10。下表为 Agent 安装后由 SCM 注册的常驻服务；「自启」列取注册表 `Start` 值（2=自动，3=手动，4=禁用）与实测状态，现场可用 `sc query <服务名>` / `sc qc <服务名>` 复核。不同版本服务名与显示名可能略有差异。

### Agent 用户态服务（`C:\Program Files (x86)\Sangfor\SSL\VDI`）

| 服务名 (Service Name) | 显示名 (Display Name) | 可执行 | 自启 | 用途 |
|---|---|---|---|---|
| VDAgent | Agent Service | VDAgent.exe | 是（自动，运行中） | Agent 主服务。经 VirtIO 通道与 VDC 通信，负责会话管理、用户策略下发、应用商店、自动加域、虚拟机心跳、组件检查、日志压缩上报等 |
| RVLService | RVLAgent | RVLService.exe | 是（自动，运行中） | RVL/SPICE 主服务。负责创建并守护 RVLAgent.exe；RVLAgent 本身不是 Windows 服务，服务管理器里看到的 "RVLAgent" 实际是 RVLService（旧版本对应模块表中的 vdservice.exe） |
| VDDisplayService | VDDisplayService | VDDisplayService.exe | 是（自动，运行中） | 3D 抓图进程 VDDisplay.exe 的守护服务，监控捕获线程健康并在异常时重启；未运行或启动失败时 3D 自动回落 sgax1.0 协议 |
| VDMonitor | Monitor Service | VDMonitor.exe | 是（自动，运行中） | 服务/进程与注册表守护。按 `VDMonitor\SvcList` 监控 VDAgent、VDFileGuard、SRAPSrv、UPManagement，内置监控 RVLService、VDDisplayService；同时拉起、守护 IOM 采集进程 Pagent.exe（异常退出或会话切换时重启，凌晨定时重启）；监听 WTS 会话变化触发脚本；按资源恢复被篡改的关键注册表值 |
| VDFileGuard | File Guard Service | VDFileGuard\VDFileGuard.exe | 是（自动，运行中） | 文件保护服务，配合 `sfvdi_minifilter.sys` 微过滤驱动守护 Agent 关键文件，防篡改/防删除 |
| SRAPSrv | SRAP Service | SRAP\SRAPSrv.exe | 是（自动，运行中） | 磁盘/文件夹映射用户态服务（对应模块表中的 SRAPDiskService），与 `SRAPDiskSvr`(SRAPDiskDrv.sys) 驱动配合，通过 SPICE DVC 完成客户端磁盘映射 |
| UPManagement | Sangfor User Profile Management | upm\UPManagement.exe | 是（自动，运行中） | UPM 用户配置文件管理核心服务（对应模块 upmanagement.exe / upmsvc.dll），接收 Winlogon 登录/注销通知，执行配置文件同步、文件夹重定向、FSLogix 策略 |
| svolagent | Sangfor Software Distribution Agent | VDApp\svolagent.exe | 是（自动，运行中） | SFAPP 软件分发/录制服务（AppStack），通过 Winlogon 通知接收登录/注销事件，与 svolpal.dll 协同完成规则下载与录制上报 |
| VDAgentUpdate | Agent Update Service | VDAgentUpdate.exe | 否（注册为禁用，实测已停止） | Agent 自动升级服务。默认不常驻，仅在升级/修复场景按需启动（`Start=4`） |

### vmtools 侧常驻服务（HCI 虚拟机，`C:\Program Files (x86)\Sangfor VMSTool\ModulesUpdate`）

| 服务名 (Service Name) | 显示名 (Display Name) | 可执行 | 自启 | 用途 |
|---|---|---|---|---|
| sfreportservice | sfreportservice | sfreportservice.exe | 是（自动，运行中） | vmtools 上报服务。经 vm_ipc 向宿主采集上报 CPU/内存/网络/IP/GPU/磁盘信息，处理 Balloon 内存回收、网卡/IP 变更监听等控制命令 |
| sftoolservice | sftoolservice | sftoolservice.exe（模块 sfvirtioservice） | 是（自动；实测已停止，System32 下文件缺失） | virtio 工具主服务：迁移检测（VMware↔HCI）、IP 配置恢复、virtio 驱动/模块更新、磁盘只读状态修复 |
| Sangfor Vm Proxy Service | Sangfor Vm Proxy Service | G2HProxy.exe | 是（自动，运行中） | G2H 代理服务，为虚拟机与宿主/迁移流程提供代理通道（日志 G2HProxy.log） |
| Sangfor Vm Backup Service | Sangfor Vm Backup Service | sangfor_vm_backup_srv.exe | 是（自动，运行中） | 虚拟机备份配套服务（二进制描述为“深信服虚拟串口代理”），配合备份/快照流程 |
| Sangfor VMToolsAgentAPI Service | Sangfor VMToolsAgentAPI Service | VMToolsAgentAPI.exe | 是（自动，运行中） | VMTools Agent API 服务，向宿主侧暴露虚拟机操作接口 |
| SangforModulesUpdateServer | SangforModulesUpdateServer | SangforModulesUpdateServer.exe | 是（自动，运行中） | vmtools 模块升级服务（二进制描述“深信服虚拟机模块升级工具”） |
| SangforPrivilegeElevateService | SangforPrivilegeElevateService | SangforPrivilegeElevateService.exe | 是（自动，运行中） | vmtools 模块升级的提权服务 |
| sfp2vservice | sfp2vservice | sfp2vservice.exe | 是（自动，依赖 RPCSS） | 仅 P2V 迁移环境存在：备份物理机网卡 IP，迁入 KVM 后恢复到新建 virtio 网卡，并清理磁盘只读状态；通用环境无此服务属正常 |

### 内核驱动/设备服务

| 服务名 (Service Name) | 显示名 (Display Name) | 可执行 | 自启 | 用途 |
|---|---|---|---|---|
| SRAPDiskSvr | SRAPDiskSvr | SRAPDiskDrv.sys | 是（自动，运行中） | 磁盘映射核心驱动：RDBSS 微重定向器文件系统 + IO 重定向设备，代理磁盘 IRP 并与 SRAPSrv 通信 |
| sangfor_ssl_fileguard_service | sangfor_ssl_fileguard_service | sfvdi_minifilter.sys | 是（自动，运行中） | Agent 文件保护微过滤驱动（VDFileGuard 的内核侧） |
| Sfstorfilter | Sfstorfilter | sfstorfilter.sys | 系统加载（运行中） | 存储过滤内核驱动 |
| ServiceHost | ServiceHost | ServiceHost.sys | 系统加载（运行中） | 注册表保护驱动：还原/池模式虚拟机加域、DPI 同步、VDI 重要服务与驱动的注册表守护 |
| VDSysProcess | VDSysProcess | VDSysProcess.sys | 是（自动，运行中） | 驱动级 Hook 注入：把 VDHook.dll 注入第三方进程 |
| SfSysPrep | SfSysPrep | SfPrep.sys | Boot（运行中） | Boot 驱动：cpuid 下发、计算机名修改、指定 IP 地址 |
| VDProxyWfp | VDProxyWfp | VDProxyWfp.sys | 是（自动，运行中） | WFP 驱动，就近打印：抓取指定打印机 IP 的流量，经 SPICE 通道转发到客户端再发往目标 IP |
| TitanGPU | TitanGPU | TitanGPU.sys | 手动（运行中） | Win10/11 2D 虚拟机 qxl 显示驱动（Titan GPU/WDDM） |
| RVLSerialBus | Sangfor Tech Bus | RVLSerialBus.sys | 是（自动，运行中） | 串口重定向总线驱动 |
| RVLParportBus | Sangfor Parallel Bus | RVLParportBus.sys | 手动（运行中） | 并口重定向总线驱动 |
| viostor | viostor | viostor.sys | Boot（运行中） | VirtIO 存储驱动 |
| netkvm | Sangfor FastIO Ethernet Adapter Service | netkvm.sys | 手动（运行中） | VirtIO 网卡驱动 |
| FastIOSerial | Sangfor FastIO Serial Service | vioser.sys | 手动（运行中） | VirtIO 串口驱动，vm_ipc / virtio-serial 通道的承载 |

> 驱动表的「手动」表示注册为按需启动，不代表未运行：设备被 PnP 枚举时仍会加载，现场以 `sc query <服务名>` 的 STATE 为准。

> **不是服务、但常驻或由服务拉起的进程**：`RVLAgent.exe`（由 RVLService 创建）、`VDDisplay.exe`（由 VDDisplayService 创建）、`Pagent.exe`（IOM 监控采集进程，由 VDMonitor 创建并守护）、`VDInit.exe` / `VDInit64.exe`（由 VDAgent 在用户会话内创建，负责提权并拉起 VDShell）、`VDShell.exe`（用户会话 Shell，由 VDInit 创建）、`DVCHost.exe`（DVC 宿主：`--system` 实例由 VDInit 拉起，MMR 实例由 VDShell 拉起）、`VDTray.exe`（用户会话托盘）。排查时不要用 `sc query` 查找这些进程。注意 `VDInit` 不在 VDMonitor 的守护范围内，其创建与重启由 VDAgent 自己负责（`CShellMsgHandler::OnLaunchInit` / `CreateRestartVDInitTimer`）。

## 注册表关键项

> Agent 主体是 32 位程序，配置写在 WOW64 重定向后的 `HKLM\SOFTWARE\WOW6432Node\Sangfor\SSL\VDI\...`；在 32 位视图（`reg query ... /reg:32` 或 32 位 regedit）里对应 `HKLM\SOFTWARE\Sangfor\SSL\VDI\...`。下表路径省略 `HKLM\SOFTWARE` 前缀，每条都标了在 `598-JG02` 源码或 NSIS 安装脚本中的读写点。

### 版本与安装配置

| 注册表路径 | 关键值 | 依据与说明 |
|---|---|---|
| `\Wow6432Node\Sangfor\SSL\VDI\Module` | 每模块一个版本值（VDAgent、RVLAgent、VDShell、SangforUpm、ServiceHost 等）；`Action`=Reboot/LogOff | 安装器写入（`vdesktop-serv-install\AgentCallFun.nsh` 的 `PRODUCT_VERSION_REG_KEY`、`SangforSSLVDI.nsh` 的 `MODEL_VERSION_REG_KEY`）。升级是否完成对比此表；`Action` 是安装器的退出动作标记 |
| `\Wow6432Node\Sangfor\SSL\VDI\VDAgent` | `LocalPort`=8523（VDShell 通信端口）、`SsoUserName`（安装器写入）、`VDISsoUserName`（RVLAgent 写入、VDsso 读取）、`AutoRestartShell`=1、`DomainReadly` | 端口读写：`Common\VdiCommon.cpp:259-293` 的 `SaveShellListenPort`/`GetShellListenPort`；安装器：`VDAgent.nsi:198-200`、`VDICommon.nsi:434`；`VDISsoUserName` 写入：`RVLAgent\vdagent\vdagent.cpp:13687`，读取：`VDsso\SSOCredential.cpp:141-167`；`AutoRestartShell` 读取：`VDAgent\ShellMsgHandler.cpp:1188`；`DomainReadly` 读写：`VDAgent\JoinADThread.cpp:265/322`（加域/域信任就绪标记） |
| `\Wow6432Node\Sangfor\SSL\VDI\UPM` | `path`；`UpmDisabled\<用户名>`=1 表示禁用；`DriveLetterHidden\<VHDX 路径>`=盘符；`ExcludeList\<排除路径>`（安装器先写 `%windir%`，本仓库未见读取点） | 源码：`sfupm\src\agent\upmsvc\UpmSvcCtrl.cpp`（按用户名读禁用标记）、`UpmVhdManager.cpp`（写 VHDX→盘符缓存，用于隐藏容器盘）；`ExcludeList` 由 `vdesktop-serv-install\shell\VDShell.nsi` 写入 |
| `\Wow6432Node\Sangfor\SSL\VDI\VirtualPrint` 与 `\Wow6432Node\Sangfor\SSL\RemoteAppServer\RemoteAppPrint` | `EnableVitualPrinter`、`HistoryClientVersion`；`Path`=…\SFPrint | `EnableVitualPrinter` 由 RVLAgent 按策略写入（`vdagent.cpp:11519`），VDHook 读取（`VDHook\PrinterHook.cpp:306`）决定是否拦截打印；`HistoryClientVersion` 由 RVLAgent 写入（`vdagent.cpp:11565`）、`rvlvprinter\DesktopProxy.cpp:818` 读取 |
| `\Wow6432Node\Sangfor\SSL\SRAPServer\SRAPSrv` | `ListenerPort`(0x1C04=7172)、`LocalPort`(本机端口)、`LogLevel`、`LogType` | 源码：`SRAP\SRAPSrv\SRAPConfig.cpp`、`SRAP\include\proto_srap_internal.h`。ListenerPort 为服务监听端口，LocalPort 为本机端口，默认均为 7172 |
| `\Wow6432Node\Sangfor\SSL\VDI\OptApp` | `EnableOptAPP`（策略写入，VDOptAppUI 读取）、`allowAllOpt`=1（安装器写入，读取点未定位）、`DelayLowerThresholdValue`=30、`TopUsuallyCounts`=5、`serverPort`、`BoundStatus`/`LSRNBoundStatus` | 策略写入：`RVLAgent\vdagent\ParseUserPolicy.cpp:4554`；安装器写入：`vdesktop-serv-install\SpiceModule\SpiceModule.nsi:250-252`；读取：`VDOptApp\COptConfig.cpp`（延迟阈值、常用软件数）、`VDOptAppUI\business_communication.cpp`（serverPort）、`RVLAgent\SMPService\VmpCommunication.cpp` 与 `vmpboundcore.cpp`（绑核状态） |

### 画面/3D 与编码

| 注册表路径 | 关键值 | 依据与说明 |
|---|---|---|
| `\Wow6432Node\Sangfor\SSL\VDI\VDDisplay` | `Sgax1.0`（=1 强制走 sgax1.0）、`support_lossless`、`DualStream`、`EnableMaxRefreshRate`、`PrimaryRefreshRate`/`SecondRefreshRate`(0x3C=60) | 源码：`VDDisplay\VDDisplay\StreamConfig.cpp`（协议、无损、双流）、`RVLAgent\vdagent\nv_display.h` 与 `VDDisplay\MonitorImageProcessor.cpp`（高刷）。黑屏、花屏、帧率异常时先对照实际落盘值 |
| `\Wow6432Node\Sangfor\SSL\VDI\VDGAX` | `CAD3DCursorOptDisable`、`ClientDisableCAD3DCursorOpt`、`GraphicsAcc`、`OptiCursor`/`OptiCursorTrace`、`PauseMonitor` | 源码：`VDBase\CADCursorOpt.cpp`（CAD 3D 光标优化、GraphicsAcc）、`RVLAgent\vdagent\RelativeMouse.cpp`（OptiCursor 相对光标优化，默认 0 关闭）、`VDMonitor\VDDisplayServiceMonitor.cpp`（PauseMonitor=1 暂停 VDDisplayService 监控） |
| `\Wow6432Node\Sangfor\SSL\VDI\VDGAX\EdgeCursorOpt`、`\...\VDGAX\optCurExes` | 进程名子键（Edge 光标优化名单、普通光标优化名单） | 源码：`RVLAgent\vdagent\RelativeMouse.h` 的 `VD_EDGE_CURSOR_OPT_PATH`、`RelativeMouse.cpp:126` 与 `vdagent.cpp:6309` 读取 `optCurExes` 名单 |
| `\Wow6432Node\Sangfor\SSL\VDI\VDWintrack` | `NeedAddProcess` 等名单（安装器在 SBC 场景写 3Done.exe、ZwAppLm.exe） | 安装器写入：`vdesktop-serv-install\SpiceModule\SpiceModule.nsi:245-246`；用于窗口追踪目标进程 |
| `\Wow6432Node\Sangfor\SSL\VDI\NoLossyRule` | `ProcRule`、`ProcRuleBak` | 策略写入：`RVLAgent\vdagent\ParseUserPolicy.cpp:1694-1755`（新规则追加到 ProcRule，ProcRuleBak 存本次策略值）；读取：`VDShell\StreamOpt.cpp\SetNoLossyProcNameToQxl` 下发给 QXL |
| `\Wow6432Node\Sangfor\SSL\VDI\UseJpegRule` | `ProcRule` | 读取：`VDShell\StreamOpt.cpp\SetUseJpegProcNameToQxl` 下发给 QXL |
| `HKCU\Software\Sangfor\SSL\VDI\Stream`（用户态，无 Wow6432Node） | `KillVDShellTimes` | 源码：`VDShell\StreamOpt.cpp\ExitProcAndLog`。VDShell 连续异常退出计数，达到 3 次后不再自动重启。用户策略里的 `IsWhiteRule`/`ProcRule` 是经 ExtEscape 直接下发给 QXL 的，不从该键读取。另有 HKLM 的 `...\VDI\Stream` 键，当前源码未见读写点 |

### 守护、DVC 与 Hook

| 注册表路径 | 关键值 | 依据与说明 |
|---|---|---|
| `\Wow6432Node\Sangfor\SSL\VDI\VDMonitor\SvcList\Agent`、`FileGuard`、`SRAP`、`upm` | `SvcName`、`SvcMutexName`、`SvcEventName`、`MaxIdleTime` | 源码：`VDMonitor\SvcList.cpp`、`Common\SvcMonitor.cpp`。靠 Mutex 判断服务是否存活，KeepAlive 事件超过 `MaxIdleTime` 秒（上限 1200）判定卡死并重启；Mutex 被遗弃（服务异常退出）时重启，最多 5 次 |
| `\Wow6432Node\Sangfor\SSL\VDI\VDMonitor\IomConf` | `switch`、`IomIp`、`IomPort`(0x255B=9563)、`VdcIp`、`VmpIp`、`HostId`、`UserGroupName` | 源码：`VDMonitor\IOMPlus\StrategyMgr.cpp` 读取并拼出 Pagent 启动参数 |
| `\Wow6432Node\Sangfor\SSL\VDI\VDMonitor\TimerTasks\<任务名>` | `Command`、`Interval`、`RunOnce`、`RunWhenMonStart` | 源码：`VDMonitor\TimerTaskThread.cpp`。`RunOnce=0` 且 `Interval` 过小时任务被忽略；`RunWhenMonStart` 控制监控启动时是否先执行一次 |
| `\Wow6432Node\Sangfor\SSL\VDI\DVCHost\SysPluginList` | 值名=插件名，值=插件 DLL 路径（实测 SrapDisk→SRAPDiskService.dll、printerproxyagent→PrinterProxyAgent.dll） | 源码：`VDSRAPMMR\DVCHost\main.cpp` 用 `RegEnumValue` 遍历加载；插件缺失会直接导致磁盘映射或打印代理失效 |
| `\Wow6432Node\Sangfor\SSL\VDI\DVCHost\Debug\GLOBAL` 与 `\...\Debug\<模块名>` | `TIMING`/`TRACE`/`MEMORY`/`LOCKING`/`ERROR`/`CUSTOM1..5`、`TIMEOUT`、`MaxLogSizeMB`、`MaxLogFileCount` | 源码：`VDGAX\G2H\Titan3D\gl\glcommon\win32\wxdbg.cxx`（读取/回写日志级别与文件大小）；调试键基路径见 `GPCapture\NvEncEncoder.cpp:161` 的 `SOFTWARE\SANGFOR\SSL\VDI\DVCHost\Debug` |
| `\Wow6432Node\Sangfor\SSL\VDI\VDHook\NotHookExeName`、`NeedHookExeName`、`ExplorerClassPro`、`ServerCursorHookExeName`、`NetPrintAgentList`、`DirectDrawPlayer`、`D3dHook`、`SetPixelOpt` | 进程名子键（值为空） | 策略写入：`RVLAgent\vdagent\ParseUserPolicy.cpp:1626-1688` 的 `SetRegFromGpo` 依次写 directdrawplayer、D3dHook、ExplorerClassPro、NotHookExeName、NetPrintAgent、NeedHookExeName、ServerCursor；读取：`VDHook\ApiHook.cpp`（NotHookExeName 白名单）、`VDHook\VDHookCommon.cpp`（ExplorerClassPro、SetPixelOpt），内核侧 `Drivers\VDSysProcess\Driver\Core\Public.h` 定义了 DirectDrawPlayer、ServerCursorHookExeName、NetPrintAgentList 等注入名单 |
| `\Wow6432Node\Sangfor\SSL\VDI\VDShell\PluginList` | 插件子键（实测 CheckEnv.exe、DVCHost.exe、RVLClip.exe、rvlvprinter.exe、VDTray.exe 等） | 源码：`VDShell\ShellPlugins.cpp` 的 `LoadShellPluginList` 枚举 |
| `\Wow6432Node\Sangfor\SSL\VDI\VDInit\PluginList` | 插件子键（实测 Dvchost.exe） | 源码：`VDInit\InitPlugins.cpp` 的 `LoadInitPluginList` 枚举 |

### 系统级键

| 注册表路径 | 关键值 | 依据与说明 |
|---|---|---|
| `HKLM\SYSTEM\CurrentControlSet\Control\NetworkProvider\Order` 与 `HwOrder` | `ProviderOrder`=SRAPDiskSvr,RDPNP,LanmanWorkstation,webclient | 源码：`ShareFolders\SRAPDiskService\MainWork.cpp:41-82` 启动时读取 ProviderOrder，缺 `SRAPDiskSvr` 会写回；映射盘枚举异常时先核对这一项 |
| `HKLM\SYSTEM\CurrentControlSet\Services\<服务或驱动名>` | `Start`（0 Boot / 1 System / 2 Auto / 3 Manual / 4 Disabled）、`ImagePath`、`DisplayName`、`Group` | 服务/驱动的启动类型与路径；服务清单见上一节 |
| `HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Authentication\Credential Providers\{00C11A12-5736-47c1-B88E-07ABE07809EC}` | `VDSSOProvider`，`InprocServer32`=`VDsso.dll` | 安装器写入（`vdesktop-serv-install\Common\VDICommon.nsi:112`）；SSO 自动登录凭据提供者 |
| `HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Authentication\Credential Providers\{69661373-9518-4959-9A48-236575284657}` 与 `Credential Provider Filters\{97986B4D-D2DA-430A-940D-303BB1ED5726}` | `SangforSslCredentialProvider`、`SangforSslCredentialFilter` | 源码：`SfSso\Provider\ProviderRegSvr.cpp:11-20` 注册凭据提供者与过滤器 |

## 功能列表

### VDAgent 功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|---------|---------|---------|
| VDC通信 | VDAgent | 与VDC控制器通过VirtIO通道建立隧道连接，进行消息收发 | VirtIO |
| 用户策略下发 | VDAgent | 接收VDC下发的用户策略，转发给VDShell执行 | VDShell |
| Shell通信 | VDAgent | 与VDShell建立Socket通信，转发策略和消息 | 无 |
| 应用商店管理 | VDAgent | 管理应用商店的应用下载、安装、卸载 | VDShell |
| AppLocker策略 | VDAgent | 应用白名单策略管理，控制应用执行权限 | VDShell |
| AppStack管理 | VDAgent | 软件分发通信管理，负责与svolpal.dll协作完成规则下载、录制状态上报、AppStack标识获取等软件分发相关通信 | sfapp |
| 域加入 | VDAgent | 自动加入Windows域，处理域认证 | JoinADThread |
| Agent更新 | VDAgent | 自动检测并执行rcserver版本更新 | VDAgentUpdate |
| 隐藏磁盘管理 | VDAgent | 管理隐藏磁盘分区，保护系统文件 | BaseDiskMgr |
| 虚拟机心跳 | VDAgent | 周期性检测虚拟机操作系统是否卡死或蓝屏 | VDC |
| 认证管理 | VDAgent | 管理用户认证信息，支持自动登录和USBKey认证 | VDsso |
| WSUS配置修复 | VDAgent | 配置和修复Windows更新服务 | 无 |
| 基础磁盘管理 | VDAgent | 管理虚拟磁盘的挂载和卸载 | 无 |
| 日志压缩上报 | VDAgent | 压缩并上报系统日志到VDC | 无 |
| 组件检查 | VDAgent | 检查Agent组件完整性和版本一致性 | 无 |
| 统计信息上报 | VDAgent | 收集并上报虚拟机运行统计信息 | VDC |
| 内存盘管理 | VDAgent | 已废弃，创建和管理虚拟内存盘，提升IO性能 | 无 |

### RVLAgent 功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|---------|---------|---------|
| 分辨率同步 | RVLAgent | 接收客户端分辨率并设置到系统显示器；通过IOCTL/NVAPI同步分辨率列表给显卡；特殊分辨率时生成对应的自定义分辨率 | TitanDisplay |
| 显示设置优化 | RVLAgent | 根据策略禁用壁纸、字体平滑、动画等以提升性能 | 无 |
| 音频处理 | RVLAgent | 处理音频播放和采集，支持音频重定向 | VDSRAPMMR |
| 相对鼠标模式 | RVLAgent | 支持相对鼠标坐标模式，适用于游戏场景 | 无 |
| 用户策略解析 | RVLAgent | 解析并应用用户策略配置 | VDAgent |
| 线程保活 | RVLAgent | 启动独立线程监控RVLAgent主线程，基于事件对象实现主线程保活检测和恢复 | 无 |
| Flash重定向处理 | RVLAgent | 处理Flash重定向请求 | VDSRAPFR |
| 光标位置同步 | RVLAgent | 相对光标模式下，同步客户端和服务端光标位置 | 无 |
| 客户端消息交互 | RVLAgent | 处理spice协议消息的收发 | VirtIO |
| 多显示器支持 | RVLAgent | 支持多显示器配置和布局管理 | 无 |
| DPI同步 | RVLAgent | 同步客户端和服务端的DPI缩放设置 | 无 |
| 文件传输 | RVLAgent | 已废弃，开源SPICE协议的剪贴板文件传输功能 | 无 |
| 会话管理 | RVLAgent | 管理Windows会话的断开/注销及用户信息查询 | 无 |
| Wacom服务监控 | RVLAgent | 监控Wacom手写板服务进程，支持服务重启和配置监控 | 无 |
| USB安全加固 | RVLAgent | 监控minifilter文件系统微过滤驱动运行状态，防止USB存储设备读写控制失效造成数据泄露，异常时拉起VDTray提示用户 | VDTray |
| 显示器管理 | RVLAgent | 根据场景管理虚拟显示器：2D时通过IOCTL通知TitanDisplay驱动生成虚拟显示器；3D时禁用2D显示器；AMD/NV消费级显卡直通时启动VDGPUProxy虚拟出显示器；根据能力协商信息设置单屏/双屏 | TitanDisplay, VDGPUProxy |
| 用户策略应用 | RVLAgent | 接收客户端下发的用户策略信息，将策略文件写入VDBase共享内存，设置策略更新事件并通知VDAgent和VDShell；VDAgent等待事件后根据策略判断是否重定向桌面 | VDBase, VDAgent, VDShell |
| NVIDIA显示管理 | RVLAgent | 使用NVAPI管理NVIDIA显卡的显示分辨率、显示拓扑和刷新率 | Nvidia驱动/NVAPI |
| 窗口追踪 | RVLAgent | Win7下对DDRAW( DirectDraw)窗口进行追踪：根据策略匹配指定的DDRAW窗口，将窗口位置和大小同步给QXL驱动 | TitanGPU驱动 |
| 高刷新率同步 | RVLAgent | 3D NV切分显卡场景下，接收客户端能力协商中的刷新率信息，修改NV切分显卡EDID并同步刷新率，实现3D无损120帧或有损144帧 | Nvidia驱动/NVAPI |

### VDDisplay 功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|---------|---------|---------|
| 共享内存数据传输 | CDisplayChannel | VDDisplay捕获画面后，将数据写入共享内存，通过IOCTL通知TitanGPU驱动，由驱动从共享内存读取数据后转发给HCI | TitanGPU驱动 |
| TitanGPU驱动恢复 | CDisplayMgr | 检测TitanGPU(QXL显卡)驱动异常状态，异常时通过devcon重新禁用再启用TitanGPU设备，恢复驱动正常工作 | TitanGPU驱动 |
| DXGI屏幕捕获 | CMonitorImageProcessor | 使用DXGI Output Duplication API捕获桌面屏幕图像，每个显示器独立捕获线程 | D3D11 |
| IDD捕获 | CMonitorImageProcessor | 使用Sangfor自研IDD(间接显示)驱动，通过共享纹理/共享内存/事件机制直接从驱动获取画面和鼠标变化数据，效率优于DXGI捕获 | TitanDisplay驱动 |
| 变化区域检测 | DirtyHelper | 检测屏幕变化区域(脏矩形)和移动区域(移动矩形)，优化编码传输 | 无 |
| 光标捕获与同步 | CMonitorImageProcessor | 捕获系统光标形状和位置变化，通过共享内存同步到TitanGPU | TitanGPU驱动 |
| 异步编码 | CMonitorImageProcessor | 使用独立编码循环线程异步执行GPU编码，不阻塞捕获线程 | VDEncoder |
| 分辨率变更处理 | CMonitorImageProcessor | 检测系统分辨率变化，通过TitanGPU驱动通道通知客户端重新创建对应大小的Surface | TitanGPU驱动 |
| 动态帧率控制 | CMonitorImageProcessor | 根据客户端反馈和HCI libspice模块判断，动态调整捕获帧率 | VDEncoder |
| 编码器管理 | VDDisplay | 动态加载VDEncoder.dll，创建/销毁NVENC或AMF编码器实例 | VDEncoder |
| 桌面切换处理 | CDisplayMgr | VDDisplay为SYSTEM用户进程与用户桌面不在同一桌面，监听WinSta0桌面切换事件，用户切换桌面时重新绑定捕获线程到目标桌面 | 无 |
| 服务保活 | VDDisplayService | Windows服务守护VDDisplay进程，监控捕获线程健康状态，异常时重启 | 无 |
| 双流编码 | CMonitorImageProcessor | 为解决盒子不支持H264 YUV444无损解码/AMD V620不支持YUV444编码问题，将YUV444通过着色器均匀拆分为两个YUV420，分别进行H264 YUV420编码，实现等效无损编码 | VDEncoder |
| 动态QP调整 | CMonitorImageProcessor | 根据SpiceServer动态调整编码器最小QP值，优化画质和码率 | VDEncoder |
| 无编码直传 | CMonitorImageProcessor | 策略配置3D走2D协议时，画面捕获后不经编码直接封装，通过共享内存+IOCTL发送给TitanGPU驱动转发HCI | TitanGPU驱动 |
| 编码传输 | CMonitorImageProcessor | 策略配置非3D走2D协议时，画面捕获后经H264编码(有损/无损/双流)再写入共享内存，通过IOCTL发送给TitanGPU驱动转发HCI | VDEncoder, TitanGPU驱动 |

### VDEncoder 功能

> **说明**：VDEncoder.dll 是 VDDisplay 动态加载的编码器DLL，提供 NVIDIA NVENC 和 AMD AMF 两种硬件编码实现。

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|---------|---------|---------|
| NVENC编码 | CStreamEncoder | 使用NVIDIA NVENC API进行H264/HEVC硬件编码，支持ARGB/NV12输入格式 | NVIDIA驱动 |
| AMF编码 | CStreamAmdEncoder | 使用AMD AMF框架进行H264/HEVC硬件编码(VideoEncoderVCE/VideoEncoderHEVC) | AMD驱动 |
| 编码重配置 | CStreamEncoder | 分辨率/码率/帧率变化时重新初始化编码器 | 无 |
| 编码数据读取 | CStreamEncoder | 从编码器内部缓冲区读取编码后的H264/HEVC数据流 | 无 |
| IDR帧强制 | CStreamEncoder | 强制输出IDR(关键帧)，用于客户端请求或I帧同步 | 无 |
| 最小QP控制 | CStreamEncoder | 动态调整编码器最小量化参数(QP)，控制画质与码率平衡 | 无 |

### VDShell 功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|---------|---------|---------|
| VDAgent消息通道 | CDesktopProxy | 通过Socket与VDAgent建立通信，收发各类控制消息 | VDAgent |
| 会话管理 | CDesktopProxy | 监听终端服务会话事件(WTS)，处理会话连接/断开/注销 | 无 |
| Agent心跳与重连 | CDesktopProxy | 定时检测VDAgent连接状态，断线时自动重连 | VDAgent |
| 用户桌面重定向 | CDesktopProxy | 通过修改注册表将用户桌面目录重定向到网络盘或个人磁盘 | RVLAgent |
| 用户策略获取 | CDesktopProxy | 通过RVLAgent窗口发送WM_COPYDATA消息请求组策略，由RVLAgent向客户端请求后返回，不再通过VDAgent向VDC请求 | RVLAgent |
| 用户策略应用 | CDesktopProxy | 接收并应用用户策略配置 | RVLAgent |
| 用户环境初始化 | CDesktopProxy | 初始化用户桌面环境：桌面重定向、自定义脚本执行 | VDAgent |
| 远程应用启动(Win10远程应用) | CDesktopProxy | 启动和管理远程应用进程，仅Win10远程应用小众场景使用 | VDAgent |
| 应用商店管理 | CDesktopProxy | 与应用商店进程(sangforcdopti.exe)交互，处理应用下载/安装/取消 | VDAgent |
| 远程协助(MSRA) | CDesktopProxy | 启动和管理Windows远程协助(msra.exe)，处理ticket认证与会话管理 | 无 |
| 嵌套SBC登录 | CDesktopProxy | 通过VDAgent转发嵌套登录认证信息，启动CSClient进程(SangforCSClient)进行SBC嵌套登录 | VDAgent |
| 打印重定向 | CDesktopProxy | 重定向打印任务到客户端打印机 | rvlvprinter |
| PDF打印处理 | CDesktopProxy | 处理PDF文件打印转换与传输 | RemoteAppPrintConverter |
| 打印作业管理 | CDesktopProxy | 跟踪打印任务状态，处理客户端确认和超时 | 无 |
| PCS就近打印配置 | CDesktopProxy | 与PCS服务通信，管理打印机配置、身份验证、配置上传/下载 | VDC |
| 网络个人盘和公有盘映射 | CDesktopProxy | 使用Windows WNet API(WNetAddConnection2W)进行网络磁盘映射，映射公共目录和个人目录到本地盘符，配置由RVLAgent解析策略后通过共享内存提供 | RVLAgent |
| 系统性能优化 | CDesktopProxy | 根据策略关闭系统视觉效果、动画、DWM优化等提升性能 | 无 |
| 线程保活监控 | CDesktopProxy | 监控核心线程活性，检测线程是否卡死 | 无 |
| 空闲时长上报 | CDesktopProxy | 定时通过GetLastInputInfo获取用户最后输入时间，通过SMT_SHELL_LAST_INPUT_TICK消息上报VDAgent | VDAgent |
| 文件云认证 | CDesktopProxy | 文件云(FileCloud)登录认证码获取和传递 | VDAgent |
| 文件分发与脚本执行 | CDesktopProxy | 接收VDAgent下发的文件，执行交付脚本 | VDAgent |
| 内存盘同步 | CDesktopProxy | 与VDAgent同步内存盘状态 | VDAgent |
| UPM状态检查 | CDesktopProxy | 检查UPM组件是否正常运行，异常时提示用户 | sfupm |


### VDHook 功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|---------|---------|---------|
| Detours Hook框架 | ApiHookBase.h | 基于Detours库的API Hook基础框架，提供HOOK_FUNCTION/UNHOOK_FUNCTION宏和事务管理(BEGIN_HOOK/END_HOOK) | Detours库 |
| IAT Hook | api_hooker.cpp | 导入地址表Hook实现，直接修改PE导入表项替换API函数地址，用于Hook comctl32等DLL中通过IAT调用的函数 | 无 |
| 延迟导入Hook | DIHook.cpp | 修改延迟导入表(IAT)的Hook机制，使DLL延迟加载的函数也能被拦截 | 无 |
| PE解析器 | pe_parser.cpp | 提供PE文件解析功能：判断模块32/64位、获取导出函数RVA、替换导入DLL、加载PE文件到内存 | 无 |
| DLL注入辅助 | injectHelper.cpp | 通过修改目标进程线程EIP实现远程DLL注入，使线程执行流跳转执行LoadLibraryW加载VDHook.dll | VDSysProcess |
| User32 Hook | User32Fun.cpp | 拦截User32.dll API：EnumDisplaySettings/ChangeDisplaySettings(3D直通场景分辨率控制，遗留代码，进入此逻辑属异常)、SetCursorPos(老相对光标模式服务端光标控制，遗留代码，进入此逻辑属异常)、GetSystemMetrics(让配置了ExplorerClassPro注册表名单的进程以为运行在RDP环境下，部分程序对RDP有特殊优化，通过此API判断运行环境)、RegisterClassExW(为123D Design.exe窗口强制添加CS_OWNDC属性保证DC唯一性，历史遗留规避方案) | VDDisplay, RVLAgent |
| Kernel32 Hook | Kernel32Fun.cpp | 拦截Kernel32.dll API：CreateProcessW(消息注入模式下将新建子进程挂起后通过修改EIP注入VDHook.dll，排除IE和安装程序；对QQProtect.exe通知VDInit执行脚本)、CreateMutexW(学生端/教师端/AVRecver互斥体管理)、VirtualProtect(极域电子教室兼容，恢复被Hook的DirectShow COM虚表)、LoadLibraryExW(wmplayer/StormPlayer禁止加载evr.dll解决视频渲染问题)、MoveFileExW(UPM3.0路径重定向场景下，Explorer删除重定向路径文件到回收站时路径不一致的规避方案：拦截MoveFileExW，当目标为回收站且源路径为UPM重定向路径时，通过GetFinalPathNameByHandleW获取真实路径再调用DeleteFileToRecyleBin删除)、GetFinalPathNameByHandleW(UPM3.0路径重定向场景下，msiexec等进程通过文件句柄获取路径时看到的是UPM虚拟路径(sangforupm\$DRIVE_C$\...)，将其替换回真实盘符路径，规避安装程序等无法识别虚拟路径的问题)、WTSGetActiveConsoleSessionId(会话ID伪装)；其中CreateFileW/WriteFile/CloseHandle用于Wacom数位板校准功能(见Wacom数位板校准条目) | VDAgent, minifilter |
| Advapi32 Hook | Advapi32Fun.cpp | 拦截Advapi32.dll API：CreateProcessAsUserW(学生端进程创建控制)、InitiateSystemShutdownExW(关机通知，在虚拟机内应用触发关机时通知RVLAgent通过SPICE通道告知客户端)、GetUserNameA/W(用户名伪装，用于学生端/教师端环境) | VDAgent |
| NtDll Hook | NtDllFun.cpp | 拦截ntdll.dll API：ZwQueryValueKey/ZwSetValueKey/ZwDeleteValueKey(CAD注册表光标配置读写，用于光标颜色和尺寸配置注入)、NtOpenFile/NtCreateFile(文件访问控制，用于网络驱动器和磁盘映射路径过滤)、WNetAddConnection3W(网络驱动器映射控制)、ZwQueryVolumeInformationFile(卷信息查询控制) | VDBase, ShareFolders |
| Shell32 Hook | Shell32Fun.cpp | 拦截Shell32.dll的Shell_NotifyIconW API，控制Explorer系统托盘图标的添加/修改/删除，防止虚拟机内应用在系统托盘显示不必要图标 | VDShell |
| Comctl32 Hook | WinscardFun.cpp | 通过IAT Hook拦截comctl32.dll对user32.dll GetSystemMetrics的调用，让配置了ExplorerClassPro注册表名单的进程以为自己运行在RDP环境下(部分程序针对RDP环境有特殊优化)；同时Hook WinStationIsSessionRemoteable和WinStationGetCurrentSessionCapabilities，配合GetSystemMetrics使进程无法识别自己运行在VDI远程会话中，而是认为运行在RDP环境 | 无 |
| GDI Hook | GDI32Fun.cpp | 拦截GDI32.dll API：SetPixel(SetPixel优化，将逐像素绘制重定向到本地画布批量处理以提升性能)、CreatePalette(CAD调色板优化，将光标颜色注入调色板)、DeleteDC(本地画布资源清理)、Polyline/SelectClipRgn/BitBlt(用于ZWCAD光标优化) | VDDisplay, VDBase |
| D3D9 Hook | D3dFun.cpp | 拦截Direct3D9 API：Direct3DCreate9/CreateDevice(捕获D3D设备创建)、GetDeviceCaps(伪装显卡能力)、CheckDeviceFormatConversion(控制格式转换检查)、LockRect/UnlockRect(表面锁定控制，用于D3D表面数据读取优化)、StretchRect/CreateOffscreenPlainSurface(离屏表面创建和拉伸控制)；仅非vGPU模式启用 | VDDisplay |
| DirectDraw Hook | D3dFun.cpp | 拦截DirectDraw的DirectDrawCreateEx API，用于2D游戏和DDRAW应用的图形捕获优化；仅非vGPU模式启用 | VDDisplay |
| AutoCAD D3D光标优化 | AutocadD3DFun.cpp | 通过Hook Direct3D9/D3D11的渲染管线(CreateDevice/CreateVertexBuffer/SetStreamSource/DrawIndexedPrimitive/DrawPrimitive)识别和修改AutoCAD光标绘制：检测十字线、pickbox等光标图元的顶点数据和像素颜色，替换为可被VDDisplay识别的光标颜色；仅vGPU模式下CAD进程启用 | VDDisplay, AutoCadCursorOpt |
| ZWCAD光标优化 | ZWCAD.cpp | 通过工厂模式按版本创建ZWCAD光标优化对象：2018-2020版本Hook Polyline/SelectClipRgn替换光标绘制；2022版本Hook BitBlt/blitPolyline(ZWDR.dll)替换光标绘制；使ZWCAD光标可被VDDisplay正确捕获 | VDDisplay, ZwCadCursorOpt |
| 屏幕保护控制 | ProcHookFun.cpp | Hook rundll32.exe进程的FindFirstFileW/FindNextFileW(过滤屏保文件列表，隐藏VDI屏保项)和PhotoScreensaver.scr进程的SendMessageW(过滤屏保设置项)，实现VDI场景下屏保策略控制 | VDAgent |
| 暴风影音视频优化 | BaofengStormHook.cpp + quartzFun.cpp | Hook quartz.dll的DirectShow Filter Graph(DllGetClassObject/DllGetClassObjectEx)，为暴风影音播放器插入代理Filter实现视频重定向：控制关键帧传输策略、配置视频采样参数 | VDSRAPMMR |
| WMP视频优化 | WmpHook.cpp | Hook Windows Media Player COM接口(IWMPPlayer2/3/4)的put_windowlessVideo方法，控制IE/360浏览器中嵌入WMP的无窗口视频渲染模式，优化嵌入式播放体验 | VDSRAPMMR |
| 虚拟打印机重定向 | PrinterHook.cpp | Hook WinSpool.drv的AddJobW/A和StartDocPrinterW/A，对深信服虚拟打印机(SfVirtualPrinter)的打印任务进行拦截和重定向处理，防止非虚拟打印机的打印任务泄露到虚拟机本地 | rvlvprinter |
| 网络打印代理通信 | WS2SockFun.cpp | Hook ws2_32.dll的IcmpSendEcho2和getnameinfo，为NPA(网络打印代理)进程提供网络通信代理，拦截ICMP回显和DNS解析，使打印流量通过VDProxyWfp驱动重定向到客户端 | VDProxyWfp |
| Wacom数位板校准 | WacomTablet.cpp | 优化Wacom手写笔在插拔、复制屏/扩展屏切换场景的自动校准问题。拦截CreateFileW/WriteFile/CloseHandle修改Wacom数位板配置文件(Wacom_Tablet.dat)，检测单屏下错误校准数据并删除重启Wacom服务，双屏下用备份配置恢复，确保数位板在多屏切换后校准数据正确。采用规避方案，需覆盖Win7/Win10、32位/64位、2D/3D、复制屏/扩展屏、插拔手写屏、断开会话重连、重启虚拟机等场景测试 | 无 |
| 极域电子教室兼容 | MythwareHook.cpp | 恢复极域(Mythware)电子教室软件被Hook修改的DirectShow接口：通过内存补丁恢复IFileMapper2(quartz.dll)和ICreateDevEnum(devenum.dll)的COM虚表，确保极域屏幕广播功能正常 | VDEdu |
| 学生端/教师端兼容 | StudentMainHook.cpp | 识别StudentMain.exe/TeacherMain.exe/AVRecver.dll进程，对其CreateProcessAsUserW(子进程创建)和关机操作进行特殊处理，确保电子教室软件在VDI环境下正常运行 | VDEdu |
| Windows消息Hook | VDHook.cpp | 通过SetWindowsHookEx安装全局消息Hook：WH_KEYBOARD_LL(屏蔽Win+P投影快捷键、处理ESC退出全屏重定向)、WH_GETMESSAGE(输入法CTF窗口状态监控)、WH_CALLWNDPROC(Lotus Notes窗口尺寸修复) | VDShell |
| 进程白名单过滤 | ApiHook.cpp | 通过注册表白名单(REG_KEY_NOTHOOKLIST)控制哪些进程不需要Hook注入，白名单内进程跳过全部API Hook安装 | 无 |
| 远程会话伪装 | ApiHook.cpp + WinscardFun.cpp | 通过Hook GetSystemMetrics/WinStationIsSessionRemoteable/WinStationGetCurrentSessionCapabilities等，让配置了ExplorerClassPro注册表名单的进程以为自己运行在RDP环境下，部分程序针对RDP环境有特殊优化(如界面渲染、性能策略等)，通过这些API判断运行环境，Hook使这些程序能获得RDP环境的优化效果 | 无 |

### ShareFolders 功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|---------|---------|---------|
| SPICE DVC通道通信 | SRAPDiskService(DiskChannel) | 建立SPICE动态虚拟通道与客户端通信，完成协议版本握手(Shark)，转发磁盘IRP数据到客户端(DVC_MSG_DISK_CMD)，接收文件夹映射/取消映射指令(DVC_MSG_ADD_FOLDER_MAP/DVC_MSG_REMOVE_FOLDER_MAP) | VDAgent |
| | 磁盘IRP代理 | SRAPDiskService(DiskProxy) | 通过Overlapped IO与内核IO重定向设备(sfssl_sfredirect_io_object)(SRAPDiskDrv驱动设备)通信，将内核驱动的文件系统IRP请求转发到SPICE DVC通道，将客户端返回的IRP响应写回内核驱动 | SRAPDiskDrv |
| 文件夹映射管理 | SRAPDiskService(MainWork) | 接收客户端映射指令后调用WNetAddConnection2A完成挂载，负责盘符分配(优先O-X，回退A-M)、Explorer设备变更通知(DBT_DEVICEARRIVAL/DBT_DEVICEREMOVECOMPLETE)、注册表盘符标签记录(MountPoints2)，支持添加/移除/重置全部映射 | SRAPDiskNP |
| 会话生命周期管理 | SRAPDiskService(MainWork) | 监听WTS会话变化(WTS_CONSOLE_CONNECT/WTS_CONSOLE_DISCONNECT/WTS_REMOTE_CONNECT)，会话连接时建立DVC通道和DiskProxy，断开时清理所有映射并停止通道 | SRAPDiskDrv |
| 磁盘映射开关检测 | SRAPDiskService(DiskChannel) | 通过共享内存获取磁盘映射权限配置，检测本地磁盘/光驱/USB存储/USB光驱映射是否启用，未启用则不创建DVC通道 | VDBase |
| 网络提供者注册表管理 | SRAPDiskService(MainWork) | 启动时检查NetworkProvider Order/HwOrder注册表，确保SRAPDiskSvr在网络提供者列表中，不在则添加 | 无 |
| RDBSS微重定向器文件系统 | SRAPDiskDrv(vbsf) | 基于VirtualBox共享文件夹HGCM协议实现完整的RDBSS微重定向器文件系统分发表：Create/Close/Read/Write/Lock/Rename/Remove/QueryDirectory/QueryFileInfo/SetFileInfo/QueryVolumeInfo/Symlink等，将Windows文件系统IRP转换为HGCM调用与客户端通信 | SRAPDiskService |
| | IO重定向设备 | SRAPDiskDrv(iosf) | 独立的IO重定向设备(sfssl_sfredirect_io_object)(SRAPDiskDrv驱动设备)，作为内核驱动与SRAPDiskService用户空间之间的IRP通信桥梁，通过ReadFile/WriteFile Overlapped IO传递VMMDevRequest请求和响应 | SRAPDiskService |
| IO读取缓存 | SRAPDiskDrv(rcache) | 内核驱动中的两级缓存：Read Cache(32个哈希桶，单条最大32KB，总上限8MB，超时1秒)和FileStandardInformation缓存(32个哈希桶，总上限64KB，超时1秒)，支持通过注册表和IOCTL控制启停 | 无 |
| 权限控制 | SRAPDiskDrv | 内核驱动支持白名单进程(dwWhitePID，通过IOCTL_MRX_NETDISK_WHITEPROC设置)、只读/读写权限(IOCTL_MRX_NETDISK_SETPERMISSION)、进程阻止计数(dwBlockedCount) | SRAPDiskService |
| 网络提供者 | SRAPDiskNP | 实现Windows网络提供者接口(NP*系列函数)：NPAddConnection/NPAddConnection3(添加网络连接，通过IOCTL与驱动通信并调用DefineDosDevice创建盘符映射)、NPCancelConnection(取消连接)、NPGetConnection(获取连接信息)、NPOpenEnum/NPEnumResource/NPCloseEnum(枚举资源，支持RESOURCE_CONNECTED/RESOURCE_GLOBALNET/SHAREABLE三种范围)、NPGetCaps(能力查询)、NPGetResourceParent/NPGetResourceInformation(资源信息查询) | SRAPDiskDrv |
| 安装程序 | Installer | 安装/卸载SRAPDisk驱动和服务 | 无 |

### VDEdu 功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|---------|---------|---------|
| 屏幕广播 | VDEdu | 教师端广播屏幕到学生端 | VDDisplay |
| 音频采集 | VDEdu | 采集麦克风和系统音频 | VDSRAPMMR |
| 远程协助 | VDEdu | 支持教师远程协助学生 | VDAgent |
| H264编码传输 | VDEdu | 使用H264编码传输屏幕内容 | VDDisplay |

### VDSRAPMMR 功能

> **说明**：MMR（多媒体重定向）仅支持瘦客户端（盒子/TC）接入，不支持PC客户端。

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|---------|---------|---------|
| 视频重定向 | SRAPMMRFilter | 将视频解码任务重定向到客户端 | VDDisplay |
| 音频重定向 | SRAPMMRFilter | 将音频解码任务重定向到客户端 | 无 |
| Chrome视频重定向 | ChromeMMRFilter | 支持Chrome浏览器视频重定向 | VDSRAPFR |
| DirectShow滤镜 | SRAPMMRFilter | 实现DirectShow滤镜链 | 无 |
| DVC通道 | DVCHost | 管理动态虚拟通道 | 无 |

### VDSRAPFR 功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|---------|---------|---------|
| Flash重定向 | FlashRedirectObj | 重定向Flash内容到客户端 | VDSRAPMMR |
| NPAPI插件 | npFlashRedirect | 提供NPAPI浏览器插件 | VDBrowserRedir |
| 数据通道 | FlashDataChannel | Flash重定向数据传输通道 | 无 |

### 其他设备重定向功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|---------|---------|---------|
| 串口重定向 | RVLSerialRedServer | 重定向串口设备到客户端 | Drivers/RVLSerial |
| 并口重定向 | RVLParportRedServer | 重定向并口设备到客户端 | Drivers/RVLParallel |
| 打印任务处理 | rvlvprinter | 处理虚拟打印机任务 | RemoteAppPrintConverter |
| 输入法同步 | VDIME | 同步输入法状态和候选词 | 无 |
| 本地输入法代理 | VDIME | 使用本地输入法进行输入 | 无 |
| 浏览器重定向 | VDBrowserRedir | 实现浏览器内容重定向 | VDSRAPMMR |

### 网络与安全功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|---------|---------|---------|
| 网络代理 | VDProxyProvider | 提供网络代理功能 | VDProxyWfp |
| WFP就近打印 | VDProxyWfp | 虚拟机内配置打印机网络IP，VDProxyWfp驱动抓取指定IP数据，通过SPICE通道发送到客户端转发到指定IP，实现虚拟机和客户端本地打印网络互通 | 无 |
| 单点登录 | VDsso | 实现用户自动登录 | VDGina |
| GINA认证 | VDGina | 处理Windows登录认证和域登录 | 无 |
| RDP Hook | SfRdpwsx | Hook RDP相关API，支持RDP WebSocket | 无 |

### UPM(sfupm) 功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|---------|---------|---------|
| 用户配置文件同步 | upmsvc | 同步用户配置文件(VHD/本地磁盘)，支持6种拷贝方向(Vhd2PD/PD2Vhd/Local2PD等) | upmbase |
| 文件夹重定向 | upmsvc | 将用户特殊文件夹重定向到VHD或指定路径 | upmbase |
| 策略引擎 | upmsvc | 解析和应用VDC下发的UPM策略 | upmbase |
| FSLogix策略 | upmsvc | 支持FSLogix配置文件容器管理 | upmbase |
| 磁盘管理 | upmsvc | VHD虚拟磁盘创建/挂载/卸载/快照管理 | upmbase, virtdisk.lib |
| 文件系统过滤 | upmsvc | 通过微过滤驱动控制文件系统访问 | upmbase, FltLib.lib |
| 用户登录检查 | upmsvc | 检测用户登录状态，触发策略应用 | upmbase |
| 用户权限管理 | upmsvc | 管理用户配置文件权限 | upmbase |
| 特殊目录漫游 | upmsvc | 特殊目录(AppData/Roaming等)的漫游同步 | upmbase |
| 注册表漫游 | upmsvc | 注册表配置的漫游同步 | upmbase |
| 策略后处理 | upmsvc | 用户登录后策略应用后的后续处理 | upmbase |
| 日志备份 | upmsvc | UPM日志备份管理 | upmbase |
| UPM重置 | upmsvc | VDC要求重置虚拟机UPM | upmbase |
| 网络资源管理 | upmsvc | 网络资源状态监测 | upmbase |
| 驱动控制 | upmsvc | 控制文件系统微过滤驱动的启停 | upmbase, FltLib.lib |
| 路径引擎-内核驱动 | CrossFrameworkDrv | 文件系统路径引擎内核驱动，拦截文件IO请求进行路径映射和重定向 | upmbase |
| 路径引擎-用户态 | CrossFrameworkDll | 路径引擎用户态DLL，与sfPathEngine.sys配合，提供路径重定向的用户态接口 | upmbase |
| 平台抽象 | upmpal | 为UPM服务提供宿主平台交互接口(获取VM模式/策略/个人盘信息) | upmbase |
| RPC通信 | upmsvc/upmpal | upmsvc与upmpal之间通过Windows RPC通信 | upmrpc_stub |
| 数据同步UI | UpmDataSyncUI | 显示用户数据同步进度界面 | DuiLib, upmbase |
| 消息提示 | msgtips | 显示UPM消息通知 | upmbase |
| 诊断工具 | UpmTool | UPM诊断和驱动管理工具 | upmbase |
| 服务控制 | upmanagement | 以Windows服务运行，接收Winlogon登录/注销通知，加载upmsvc.dll | upmbase |
| Winlogon通知 | upmanagement | 注册Winlogon通知，在用户登录/注销时触发UPM流程 | upmbase |

### vmtool功能
| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---|---|---|---|
| Windows 服务框架（注册/安装/卸载/启动） | sfreportservice | 基于 CServiceModule(ATL) 实现 sf_report_service 服务的注册表注册、服务安装/卸载、ServiceMain/HandlerEx 控制处理、SCM 注册与设备通知 | 无 |
| Balloon 驱动内存回收 | sfreportservice | DoRecoverMemoryThreadProc 线程轮询 Balloon 驱动（GUID_DEVINTERFACE_BALLOON）是否存在，存在则 SuspendZeroThread 挂起零线程并通过 SendCPUIDWithMem 触发内存回收，用于迁移后内存回收 | Balloon 驱动 (virtio-guest-windows-driver) |
| vm_ipc 主机通信与控制命令 | sfreportservice | StartService 中 vm_ipc_init(VMODID_GUEST) 注册并回调 MSGID_RECV_REPLY_VERSION/MSGID_RECV_CONTROL_CMD/MESSAGE_DOWNLOAD_PLUGIN_REP_WINDOWS/MSGID_RECV_GET_NETINFO，通过 cl_event_loop_once 循环处理主机下发的控制命令与 Aops 数据 | libvm_ipc、cl_ev |
| 虚拟机信息采集与上报 | sfreportservice | getinfoandprotobuf.cpp 实现 GetGuestInfo/采集 CPU/内存/磁盘/网卡/系统等信息，按 getguest.proto 的 protobuf-c 结构打包并通过 vm_ipc 上报宿主机 | protobuf-c、getguest.proto |
| 心跳与请求定时器 | sfreportservice | StartHeartTimer/StartRequestTimer/MemoryCheckTimer 定时上报心跳、轮询请求与内存检查，维持与宿主机联动状态 | cl_ev、libvm_ipc |
| 网卡 IP 配置监听 | sfreportservice | IpInterfaceMonitor 线程监听网卡接口变更，IPv6 网络变更在 Vista 后由 Ipv6ChangerMonitor 处理，Win2003 由 Win2003IPv6Notify 线程处理，并向主机回报 Query_netinfo | libvm_ipc、network_adapter |
| AMD GPU 资源采集 | sfreportservice | AmdGpuUsege 单例通过 ADL（动态加载 atiadlxx）与 DXGI 枚举 AMD 显卡，查询显存大小/使用率/GPU 使用率，填充 VgpuInfo 上报 | AMD ADL 库、DXGI |
| NVIDIA GPU 资源采集 | sfreportservice | NvidiaGPUResourceUsage 通过 NvAPI（动态加载 nvapi）枚举物理 GPU 数量、驱动版本、显存及使用率，填充 GPUResourceUsageData 上报 | NVIDIA NvAPI |
| 虚拟机环境检测 | sfreportservice | check_vm_env_app 按 RegRuleCH.dat/RegRuleEN.dat 注册表规则扫描，判断当前是否处于虚拟机环境 | 无 |
| Provider 服务注册 | SangforQuiesceProvider | 将自定义的知名 VSS Provider（PROVIDER_ID）以 COM+ 应用（服务）方式注册进系统，LogInfo 记录注册过程，并做系统支持性、Provider 是否已注册等前置检查 | 无 |
| Provider 服务注销 | SangforQuiesceProvider | 停止已注册的 COM+ 应用服务并卸载 Provider 服务，先置位解冻事件确保无残留冻结 | 无 |
| 文件系统冻结（Freeze） | SangforQuiesceProvider | 单线程适配器中依次检查 COM+ Event System、COM System App、VSS 服务、Provider 服务是否可用，将 Provider 注册到 VSS 协调器，作为 Requestor 初始化 IVssBackupComponents 并创建快照集；通过命名事件通知宿主文件系统已冻结 | 无 |
| 文件系统解冻（Thaw） | SangforQuiesceProvider | 作为 Requestor 查询快照集状态确认卷影已创建，随后停止 COM+ 服务并将 Provider 从 VSS 反注册，完成文件系统解冻 | 无 |
| 居中（静默）Provider 协调 | SangforQuiesceProvider | 实现 IVssSoftwareSnapshotProvider 等接口，在 CommitSnapshots 中设置 frozen 事件等待宿主完成真实快照（超时 60s），通过 thaw/timeout 事件同步宿主与系统卷影 | 无 |
| 记录冻结/解冻事件 | SangforQuiesceProvider | 单线程适配器（QuiesceSingleThreadAdapter）用独立线程串行执行冻结与解冻，避免同时调用问题，记录各步返回码与 HRESULT | 无 |
| VSS Provider 命令行注册 | VssRegister | 解析 /quiesce-register、/quiesce-unregister 命令，动态加载 SangforQuiesceProvider.dll，按 32/64 位系统从 Program Files 安装目录定位 DLL 并调用其 RegisterService/UnregisterService | SangforQuiesceProvider |
| 创建卷影副本 | vssSnapDll | 封装 VSS API：CreateVssBackupComponents、添加快照集、准备并执行 DoSnapshotSet，返回快照结果，供迁移读取 | VSSSDK72 |
| 快照集销毁与清理 | vssSnapDll | 通过 IVssBackupComponents 查询/删除指定 VSS_ID 的卷影副本，处理 XP 下 SetContext 不支持等兼容分支 | VSSSDK72 |
| 磁盘枚举与兼容性修改 | vmpp2vpe (P2VPE) | 启用 SE_BACKUP/SE_RESTORE 特权后通过 GetAllPresentDisks 枚举所有物理磁盘，CheckDynamicDisk 检测动态磁盘并拒绝，对系统盘执行 P2V 兼容性修改（注入驱动/注册表修复）。提供物理/逻辑磁盘信息查询、卷位图、磁盘 identifier 等大量辅助函数 | 无 |
| 磁盘位图扫描与上报 | vmpp2vpe (winpe) | DiskScan 通过 disk_scanner 扫描源磁盘 bitmap，通过 SendRawData/SenderBitmap 将 bitmap 数据按 ComMsgBitmap protobuf 消息上报 p2vsvr，作为迁移数据复制依据 | pe_virtio_install、msgutil |
| PE 内引导项删除 | vmpp2vpe (winpe) | DeleteBoot 处理 ComMsgBootStart 消息，根据 bootloader（BOOTMGR/NTLDR）调用 DeleteBootOption 删除 PE 引导项，DeleteRegisterInfo 通过 P2VCompatModify(CompatUninstall) 清除兼容性注册表信息，FlushRegKey 刷新注册表与磁盘 flush | DriveBoot、P2VCompatModify |
| OVA/Vmware 兼容性修改 | vmpp2vpe (winpe) | 处理 ComMsgOvaCompatModify/ComMsgVmwareCompatModify/ComMsgVmwareCompatVirtio 消息，通过 OvaCompatModifyEx/P2VCompatModify 注入 virtio 驱动、修复注册表，支持 vmware 来源适配 | pe_virtio_install |
| PE 关机 | vmpp2vpe (winpe) | WinPeShutdown 处理 ComMsgVmPoweroff 消息，触发 PE 虚拟机安全关机完成迁移收尾 | 无 |
| PE 内 virtio 驱动安装 | vmpp2vpe (winpe) | 通过 pe_virtio_install 模块在 PE 环境注入 virtio 驱动文件并安装，使目标虚拟机首次启动即可识别 virtio 设备 | pe_virtio_install |
| Windows 服务主框架 | sfp2vservice | 基于 ATL CServiceModule 实现 Windows 服务框架。_tWinMain 解析 -RegServer/-UnregServer/-Service 命令行参数完成 COM 注册/注销与服务注册；Start 通过 StartServiceCtrlDispatcher 启动服务调度；ServiceMain/Handler 处理 SERVICE_CONTROL_STOP 等控制码并维护服务状态；Install 创建 SERVICE_AUTO_START 服务并依赖 RPCSS；Uninstall 停止并删除服务 | sfp2vserviceps |
| IP 配置备份 | sfp2vservice | 物理机环境下（CheckVirtual 返回 FALSE）调用 NetworkAdapterMng::Backup 备份当前网卡 IP 配置（IP 地址、网关、DNS、IPv6、网络提供者顺序、打印提供者顺序等），备份存储到注册表 Software\Sangfor\vmp\network\ 目录下 | 无 |
| IP 配置恢复 | sfp2vservice | KVM 虚拟机环境下调用 RestoreIPConfig 恢复 IP。循环调用 NetworkAdapterMng::CheckRestore 检查是否需要恢复、网卡是否已加载；若未加载则 ScanForHardwareChanges 强制扫描硬件并 Sleep 5 秒重试；超时后调用 Restore(TRUE) 部分恢复；成功后 SaveVirtualAdapter 保存虚拟网卡信息。根据 SANGFOR_FASTIO_ADAPTERS 值判断 FastIO 模式跳过备份恢复 | 无 |
| E1000 网卡驱动安装 | sfp2vservice | TryInstallE1000Driver 探测系统是否已安装 Intel E1000 82540EM 网卡驱动，未安装则从 VMP 安装目录拷贝并安装对应系统版本（NT5x/NT6x、x86/x64）的 E1000 驱动，用于迁移过程中网卡兼容回退 | 无 |
| 磁盘状态检查与只读清除 | sfp2vservice | 迁移完成后调用 CheckDiskStatus 获取磁盘列表，对离线磁盘调用 SetDiskStatus 联机；对在线磁盘调用 CheckDiskReadOnly 检查只读属性，若只读则调用 SetDiskReadOnly（底层通过 diskpart 执行 attributes disk clear readonly）清除只读属性，最多重试 5 次 | 无 |
| 字符设备注册与管理 | sfvdisk | sfvdisk_dev_init/sfvdisk_dev_exit 注册字符设备 sfvdiskdev（主设备号221，可静态指定或动态分配），初始化 cdev 并关联 file_operations、创建 device class 与设备节点，为应用层提供 ioctl 控制通道；模块卸载时逐一释放虚拟盘并注销字符设备 | 无 |
| ioctl 命令分发 | sfvdisk | sfvdisk_dev_ioctl 校验命令幻数(SFVDISK_MAGIC)、命令号(_IOC_NR)与内存访问权限(access_ok)，并将 SFVDISK_IOCTL_ADDDISK/DISKCOUNT/DISKDETAIL/DELDISK/FILE_INFO/GET_DISK_NO/GET_FILE_INFO 分发给各处理函数 | 无 |
| 创建逻辑块设备 | sfvdisk | sfvdisk_new 注册块设备主设备号(220，静态或动态分配)，为虚拟盘分配卷号 vdiskdevno，创建并初始化 request_queue(绑定 sfvdisk_split_make_request)、gendisk、设置容量与磁盘名，加入双向循环链表 g_device_list，更新 g_vdisk/g_vdisk_count 状态 | 无 |
| 释放逻辑块设备 | sfvdisk | sfvdisk_free 清理 request_queue、删除 gendisk、关闭全部源文件 fd(filp_close)并释放 filelist/pdisk/device 内存，更新 g_vdisk/g_vdisk_count，最后一个设备时注销块设备和字符设备号 | 无 |
| 添加虚拟盘 | sfvdisk | sfvdisk_add_disk 从用户态拷贝 sfvdisk_disk 信息，校验类型为 SFVDISK_TYPE_VDISK 且未超过最大设备数，初始化后调用 sfvdisk_new 创建块设备并回写分配到的卷号 | 无 |
| 删除虚拟盘 | sfvdisk | sfvdisk_del_disk 按 vdiskdevno 查找对应设备并调用 sfvdisk_free 释放虚拟盘全部资源 | 无 |
| 查询虚拟盘数量 | sfvdisk | SFVDISK_IOCTL_DISKCOUNT 处理，将当前 g_vdisk_count 拷贝给用户态 | 无 |
| 查询虚拟盘详情 | sfvdisk | sfvdisk_get_disk_detail 按 vdiskdevno 查找设备并返回其 sfvdisk_disk 详细信息 | 无 |
| 按名称查询虚拟盘 | sfvdisk | sfvdisk_get_disk_by_name 按 vdiskname 字符串查找设备并返回虚拟盘信息及对应卷号 | 无 |
| 添加源文件映射 | sfvdisk | sfvdisk_add_disk_file 从用户态拷贝源文件信息及 extent 表，校验类型与文件查重，filp_open 打开真实磁盘文件，将文件(含 virtualaddress 累加偏移)挂入虚拟盘 filelist，追加文件大小并 set_capacity；首文件触发 add_disk 使设备可达，同时置 init 标记 | 无 |
| 查询源文件信息 | sfvdisk | sfvdisk_get_file_info 按 fileno 查找源文件并返回其 extent 列表等信息；extent 数超限时返回 -ENOMEM 提示用户扩大缓冲区 | 无 |
| bio 重建/定位 | sfvdisk | sfvdisk_rebuild_bio 参考 RAID0 算法将虚拟盘逻辑偏移映射到源文件的具体 extent（含 Lcn/clustersize 换算），重建 bio 指向源文件所在底层块设备；跨 extent 或 bvec 不连续时通过 bio_split 拆分并递归下放 | 无 |
| bio 拆分 | sfvdisk | sfvdisk_split_bio 当 bvec 跨 extent 时按 segment 逐段 vmalloc 结构与 bio_clone_bioset 克隆为单 bvec 的 bio 下发，通过 split_clone_endio 以原子计数汇总错误并对原始 bio 调用 bio_endio | 无 |
| make_request 入口 | sfvdisk | sfvdisk_split_make_request 注册为队列的 make_request，校验设备初始化状态与偏移是否越界，调用 sfvdisk_rebuild_bio，处理 rebuild_failed/rebuild_split_bvec/rebuild_split_bio 各路径及 DISCARD 请求(忽略或报错) | 无 |
| 块设备文件操作 | sfvdisk | sfvdisk_fops 提供 open/release(维护模块引用计数 try_module_get/module_put)与 ioctl(仅支持 BLKFLSBUF 刷新缓存，加 bd_mutex 保护后 truncate_inode_pages) | 无 |
| 设备/文件查找辅助 | sfvdisk | 提供 find_sfvdisk_device(按卷号)、find_sfvdisk_device_by_name(按名称)、find_sfvdisk_file(查重)、find_sfvdisk_file_by_num(按文件号)、find_file_info(按偏移定位文件)等查找辅助函数，供各 ioctl 与 IO 路径复用 | 无 |
| P2V 迁移服务器 (svr) | p2vsvr (migrate_svr) | 接收物理机迁移客户端发起的 p2v 迁移请求，建立与 agent 的数据通道，管理会话状态机、心跳、带宽限速、任务排队与回收，处理错误并汇报进度 | p2vsvr (msgutil)、p2vsvr (migrate_agt)、p2vsvr (discoverysvr)、p2vsvr (qmp)、p2vsvr (eventwrapper) |
| 迁移数据接收 (agt) | p2vsvr (migrate_agt) | 作为 agent 接收客户端磁盘数据，通过 DiskCopyer 写入 qcow2/NBD，实时更新磁盘复制百分比、速度与坏道信息，迁移结束回收会话 | p2vsvr (disk_copy)、p2vsvr (serial_client)、p2vsvr (msgutil)、p2vsvr (qmp) |
| 实时迁移客户端 (livemigrate) | p2vsvr (migrate_agt MigrateAgtCli) | agent 侧实时迁移，连接 client 接收实时数据写入 qcow2，统计 64K/非64K对齐 | p2vsvr (disk_copy)、p2vsvr (msgutil)、p2vsvr (sockutil) |
| 迁移客户端 (cli) | p2vsvr (migrate_cli) | 运行于被迁移物理机，读取磁盘读取位图信息，经 agent 通道复制数据到目标，向 svr 汇报进度与心跳 | p2vsvr (msgutil)、p2vsvr (qmp)、p2vsvr (sockutil) |
| 纳管迁移/vmtools自动安装 (cliagt) | p2vsvr (migrate_cli_agt) | 客户端 agent，与运行 PE 的虚拟机通信，下发 bitmap、获取机器信息、请求启动迁移，拉起 p2v cli 子进程，实现 shutdown 时 vmtools 自动安装 | p2vsvr (discoverysvr)、p2vsvr (migrate_cli)、p2vsvr (serial_client)、p2vsvr (msgutil) |
| VMP 探测/发现 (detectvmp) | p2vsvr (discoverysvr / migrate_cli_agt) | UDP 广播或定向探测 VMP 服务版本（checkmaster），校验版本，维护 client agent IP 列表 | p2vsvr (migrate_svr)、p2vsvr (sockutil) |
| 磁盘复制 (diskcopy) | p2vsvr (disk_copy) | 按磁盘 bitmap 将裸设备/dev 复制为 qcow2 镜像，跳过未使用扇区与坏道，计算待复制大小(copysize)，支持坏道信息导出 | p2vsvr (circle_buf)、p2vsvr (sockutil)、p2vsvr (serial_client) |
| 磁盘解析 (disk/parse) | p2vsvr (disk_parse) | 解析磁盘 MBR/GPT 分区结构，获取磁盘 identifier；检测磁盘是否为动态磁盘(LDM,dynamic) | p2vsvr (commutil) |
| sfvdisk 虚拟磁盘管理 (sfvdisk) | p2vsvr (sfvdiskutil) | 初始化/加载/删除/查询虚拟磁盘(sfvdisk)，按标识符(identifier)通过 p2v_util.sh 工具获取磁盘路径 | p2vsvr (commutil)、p2vsvr (sockutil) |
| 引导恢复 (recover) | p2vsvr (boot_recover) | 恢复引导程序模块（当前在代码中被 #if 0 禁用，未参与编译） | 无（禁用） |
| bitmap 收集 (bitmap) | p2vsvr (bitmap_receiver) | 为迁移准备，通过 VmChannelClient(PE) 或 TcpChannelClient(Linux) 从源机接收各磁盘 bitmap 文件并落盘 | p2vsvr (serial_client)、p2vsvr (vmchannel_adapter)、p2vsvr (msgutil) |

### 系统管理与工具功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|---------|---------|---------|
| 系统准备 | SfSysPrep | 执行Sysprep系统准备(修改CPUID/VM IP) | 无 |
| 安装管理 | SangforInstaller | 管理软件安装卸载 | 无 |
| 光驱优化 | SangforCDOpti | 优化CD/DVD驱动器性能 | 无 |
| CAD光标优化-AutoCAD | AutoCadCursorOpt | 优化AutoCAD系列软件光标 | VDHook |
| CAD光标优化-ZWCAD | ZwCadCursorOpt | 优化中望CAD软件光标 | VDHook |
| 内核调试支持 | VirtualKD | 支持虚拟机内核调试 | 无 |
| 3D重定向-G2G | VDGAX/TitanRenderer | 3D图形重定向，支持OpenGL应用 | 无 |
| 3D重定向-G2H | VDGAX/d3d9/GPCapture | 3D图形重定向，支持Direct3D应用 | 无 |
| IO请求管理 | IOMG | 管理IO请求和GPU请求 | Drivers |
| 日志收集上报 | VDLogTran | 收集并上报各模块日志 | VDAgent |
| 托盘图标显示 | VDTray | 显示连接状态托盘图标 | VDAgent |
| USB映射配置 | VDTray | 提供USB设备映射配置界面 | VDAgent |
| 电池状态 | VDBatteryTray | 显示虚拟机电池状态 | VDAgent |
| 文件导出 | VDFileExport | 实现文件导出功能 | 无 |
| COM口修改 | ChangeComPort | 修改串口配置 | 无 |
| 主显示器设置 | SetPrimaryScreen | 设置主显示器 | 无 |
| Windows服务器调整 | AdjustWinServer | 处理LSA/任务计划/VDS等配置 | 无 |
| 应用锁定 | VDAppLockerHelper | 实现应用白名单控制 | VDBase |
| 插件Hook | VDPluginHook | 实现插件级别的API拦截 | VDBase |
| 代理认证 | vdProxyAuth | 代理认证模块 | 无 |
| VDI控制 | VDIControl | 提供虚拟桌面连接控制接口 | VDBase |

### 内核驱动功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|---------|---------|---------|
| 共享文件夹驱动 | SRAPDiskDrv | 文件系统微过滤驱动，实现本地磁盘映射通信 | 无 |
| WFP驱动 | VDProxyWfp | 就近打印功能驱动，抓取指定IP网络数据，通过SPICE通道发送到客户端转发 | 无 |
| Sysprep驱动 | SfSysPrep | 修改CPUID和VM IP的内核驱动 | 无 |
| 注册表保护驱动 | ServiceHost | 注册表保护内核驱动 | 无 |
| GPU内核驱动 | TitanGPU | Titan GPU 2D显卡驱动,本身为微软的displayonly驱动 | 无 |
| 并口总线驱动 | RVLParallelBus | 并口总线内核驱动 | 无 |
| 并口重定向驱动 | RVLParport | 并口重定向内核驱动 | RVLParallelBus |
| 文件系统微过滤驱动 | minifilter | 文件系统微过滤驱动，配合UPM路径引擎 | sfPathEngine |
| 存储过滤驱动 | sfstorfilter | 存储过滤内核驱动 | 无 |
| IOM环形缓冲区驱动 | IOMRing | IOM环形缓冲区内核驱动，提供IO请求跟踪 | 无 |
| 系统进程保护驱动 | VDSysProcess | 挂钩注入驱动，将VDHOOK.dll注入到第三方进程 | 无 |
| FP后端驱动 | FPBack | 3D sgax1.0的G2H 3D重定向后端处理器驱动 | 无 |
| FP前端驱动 | FPFront | 3D sgax1.0的G2H 3D重定向前端处理器驱动 | 无 |


## 功能模块概览

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 虚拟桌面 | VDAgent+RVLAgent+VDDisplay | 建立与VDC的通信，通过SPICE协议传输桌面画面 | VDC, VDShell |
| 用户配置文件管理 | sfupm(upmanagement+upmsvc+upmpal) | 用户登录/注销时同步配置文件，文件夹重定向，策略应用 | VDAgent |
| 设备重定向 | RVLClip+RVLSerialRedServer+RVLParportRedServer+rvlvprinter | 剪贴板/串口/并口/打印机的远程重定向 | ChannelAPI |
| 多媒体重定向 | VDSRAPMMR+VDSRAPFR | Flash/Chrome视频/音频的本地解码重定向 | VDDisplay |
| 3D图形加速 | VDGAX+VDHook | 已废弃，G2G(OpenGL) 3D重定向已移除，仅保留G2H(D3D)重定向 | GPU驱动 |
| 网络代理 | VDProxyProvider+VDProxyWfp | 提供网络代理功能 | 内核驱动 |
| WFP就近打印 | VDProxyWfp | 抓取指定打印机IP网络数据，通过SPICE通道转发到客户端 | VDProxyWfp.sys |
| 教育场景 | VDEdu | 屏幕广播/音频采集/远程协助 | VDDisplay |
| 安全认证 | VDGina+VDsso | GINA登录/单点登录 | Winlogon |
| 输入法代理 | VDIME | 远程输入法同步 | 无 |


## 核心数据流

### 1. 桌面会话建立流程

```
用户登录 → VDGina/VDsso拦截登录 → Winlogon通知upmanagement服务
    → upmsvc同步用户配置文件 → VDShell/VDInit请求VDAgent
    → VDAgent通过免IP通道向VDC请求策略 → VDC下发策略
    → VDShell/VDInit加载应用策略 → VDAgent("Agent Service")与VDC建立隧道
    → vdservice拉起RVLAgent进程 → RVLAgent建立SPICE通道
    ├─ (2D模式) TitanDisplay(displayonly驱动)捕获图像 → 共享内存→HCI
    ├─ (3D Win7模式) RVLAgent捕获变化区域并编码 → FPFront驱动→HCI
    └─ (3D Win10模式) VDDisplay捕获屏幕并编码 → TitanDisplay驱动→共享内存→HCI
    → SPICE协议封装 → 网络发送 → 客户端显示
```

### 2. 用户配置文件管理流程

```
用户登录 → Winlogon通知upmanagement服务
    → upmsvc处理PreStart事件 → 挂载VHD/同步配置文件
    → upmsvc处理PostStart事件 → 应用策略(文件夹重定向/注册表漫游/权限)
    → 用户使用桌面 → 配置文件变化实时同步
    → 用户注销 → upmsvc处理PreStop → 保存配置文件
    → upmsvc处理PostStop → 卸载VHD
```

### 3. 输入事件流程

```
客户端键鼠事件 → SPICE协议封装 → 网络发送 → RVLAgent接收
    → 注入系统输入队列 → 系统处理输入 → 应用响应
```

### 4. 屏幕捕获编码流程

```
2D模式：
桌面画面变化 → TitanDisplay(displayonly驱动)捕获图像
    → 通过共享内存传输给HCI → SPICE协议封装 → 网络发送
    → 客户端解码显示

3D模式(Win7 sgax1.0)：
桌面画面变化 → RVLAgent捕获变化区域
    → VDEncoder编码(H264/HEVC) → GPU硬件加速(NVENC/AMF)
    → 通过FPFront驱动将数据发送给HCI
    → SPICE协议封装 → 网络发送 → 客户端解码显示

3D模式(Win10 sgax2.0)：
桌面画面变化 → VDDisplay捕获变化区域
    → VDEncoder编码(H264/HEVC) → GPU硬件加速(NVENC/AMF)
    → 数据发送给TitanDisplay驱动 → 通过共享内存传输给HCI
    → SPICE协议封装 → 网络发送 → 客户端解码显示
```

### 5. UPM RPC通信流程

```
upmanagement服务 → 加载upmsvc.dll(服务端)
    → upmsvc通过RPC监听 → upmpal.dll(客户端)发起RPC调用
    → upmpal与宿主交互(获取VM模式/策略/个人盘信息)
    → upmsvc执行策略(同步/重定向/权限)
    → sfPathEngine.sys内核驱动拦截文件IO → sfPathEngine.dll用户态路径映射
    → 文件路径重定向(漫游目录→VHD/个人盘)
```

### 6. 网络代理流程

```
应用程序网络请求 → VDProxyWfp.sys内核过滤
    → VDProxyProvider.dll用户态处理
    → 代理服务器转发 → 目标服务器响应
    → 响应返回应用程序
```

### 7. 共享文件夹流程

```
用户访问共享文件夹 → SRAPDiskNP.dll网络提供者挂载
    → 文件系统操作 → SRAPDiskService.dll代理
    → SPICE通道通信 → 宿主机处理 → 结果返回
```

## 模块依赖关系图

```
┌─────────────────────────────────────────────────────────────────────┐
│                        VDAgent (主控模块)                              │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────────────┐   │
│  │ VDC通信   │  │ 策略管理  │  │ 会话管理  │  │  应用商店管理     │   │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └────────┬─────────┘   │
└───────┼─────────────┼─────────────┼──────────────────┼────────────┘
        │             │             │                  │
        ▼             ▼             ▼                  ▼
┌──────────────────────────────────────────────────────────────────────┐
│                     RVLAgent (SPICE通道)                              │
│  ┌───────────┐  ┌───────────┐  ┌───────────┐  ┌────────────────┐  │
│  │ 显示通道   │  │ 输入通道  │  │ 音频通道   │  │  光标通道      │  │
│  └─────┬─────┘  └───────────┘  └─────┬─────┘  └────────────────┘  │
└────────┼──────────────────────────────┼────────────────────────────┘
         │                              │
         ▼                              ▼
┌──────────────────┐     ┌────────────────────────────────────────────┐
│   VDDisplay      │     │        VDShell (远程应用Shell)              │
│  ┌──────────┐   │     │  ┌──────────┐  ┌──────────┐  ┌──────────┐ │
│  │VDEncoder │   │     │  │RDP处理   │  │剪贴板    │  │打印重定向│ │
│  └──────────┘   │     │  └──────────┘  └──────────┘  └──────────┘ │
└──────────────────┘     └────────────────────────────────────────────┘
        │                              │
        ▼                              ▼
┌──────────────────────────────────────────────────────────────────────┐
│                       公共基础层 (Common + VDBase)                      │
│  ┌────────┐  ┌────────┐  ┌────────┐  ┌────────┐  ┌────────────────┐│
│  │VDBase  │  │spdlog  │  │ProtoMsg│  │ErrorCode│ │ ChannelAPI     ││
│  └────────┘  └────────┘  └────────┘  └────────┘  └────────────────┘│
└──────────────────────────────────────────────────────────────────────┘
        │                              │
        ▼                              ▼
┌────────────────────────────┐  ┌─────────────────────────────────────┐
│   sfupm (用户配置文件管理)  │  │          内核驱动层                    │
│  ┌──────────────────┐     │  │  ┌──────────┐  ┌────────────────┐   │
│  │upmanagement.exe  │     │  │  │VDProxyWfp│  │SRAPDiskDrv    │   │
│  │   └→upmsvc.dll   │     │  │  └──────────┘  └────────────────┘   │
│  │   └→upmpal.dll   │     │  │  ┌──────────┐  ┌────────────────┐   │
│  │   └→upmbase.lib   │     │  │  │SfSysPrep │  │TitanGPU       │   │
│  │   └→sfPathEngine │     │  │  └──────────┘  └────────────────┘   │
│  └──────────────────┘     │  │  ┌──────────┐  ┌────────────────┐   │
│   (.sys驱动+.dll用户态)    │  │  │IOMRing   │  │VDSysProcess   │   │
│                            │  │  └──────────┘  └────────────────┘   │
└────────────────────────────┘  └─────────────────────────────────────┘
        │                              │
        ▼                              ▼
┌──────────────────────────────────────────────────────────────────────┐
│                       外围功能模块                                      │
│  ┌────────┐  ┌────────┐  ┌────────┐  ┌────────┐  ┌────────────────┐│
│  │VDHook  │  │VDGAX   │  │VDEdu   │  │VDSRAPMMR│ │ ShareFolders  ││
│  │VDGina  │  │VDsso   │  │VDTray  │  │VDRamdisk│ │ VDFileExport  ││
│  └────────┘  └────────┘  └────────┘  └────────┘  └────────────────┘│
└──────────────────────────────────────────────────────────────────────┘
```


## 日志结构

> **说明**：rcserver日志包有两种布局形态，取决于导出工具/rcserver版本的差异，但**核心日志文件（vdagent.log、rvlagent.log等）的内容和优先级完全一致**。

### 布局一：`SFLogs/` 结构（新版Agent默认）

导出的日志包命名格式：`vmlog_{主机名}_{用户}@{域名}_{会话ID}_{日期}\`

```
.
└── SFLogs
    ├── SYSTEM/                         # ★ 系统权限日志（核心排障目录）
    │   ├── vdagent.log                 # P1: VDAgent进程主日志
    │   ├── rvlagent.log                # P0: RVLAgent SPICE通信日志（最重要）
    │   ├── rvlagent.1.log              # rvlagent.log 滚动备份
    │   ├── vddisplay.log               # P2: VDDisplay抓图编码日志（3D场景）
    │   ├── vddisplay_srv.log           # VDDisplay守护进程日志
    │   ├── vdinit.log                  # VDInit提权进程日志
    │   ├── vdmonitor.log               # 监控进程日志（Agent服务状态监控）
    │   ├── vdhelper.log                # Agent升级免IP功能日志
    │   ├── vdsso.log                   # 单点登录日志
    │   ├── dvchost.log                 # DVC宿主日志（磁盘映射/动态通道）
    │   ├── rvlservice.log              # RVLAgent守护进程日志
    │   ├── smpservice.log              # SMP性能优化日志（较少使用）
    │   ├── svolagent.log               # 软件分发录制日志
    │   ├── upmanagement.log            # UPM用户配置文件管理日志
    │   ├── cfgtool.log                 # 配置工具日志
    │   ├── RemoteAppPrintUpdate.log    # 虚拟打印自动更新日志
    │   ├── TCMonitor.log               # TC监控日志
    │   └── vdupdater.log               # 升级程序日志
    │
    ├── {用户名}/                       # 用户级日志（如 Administrator、sangfor 等）
    │   ├── vdagent.log                 # VDAgent日志（该用户上下文）
    │   ├── vdshell.log                 # VDShell用户态日志
    │   ├── vdsso.log                   # 单点登录日志
    │   ├── vdhelper.log                # Agent升级免IP日志
    │   ├── vdmonitor.log               # 监控进程日志
    │   ├── vddisplay_srv.log           # VDDisplay守护日志
    │   ├── dvchost.log                 # DVC宿主日志
    │   ├── rvlclip.log                 # 剪贴板同步日志
    │   ├── rvlvprinter.log             # 虚拟打印日志
    │   ├── rvlservice.log              # RVLAgent守护进程日志
    │   ├── svolagent.log               # 软件分发录制日志
    │   ├── upmanagement.log            # UPM日志
    │   ├── vdupdater.log               # 升级程序日志
    │   ├── RemoteAppPrintUpdate.log    # 打印更新日志
    │   ├── sfcdopt.log                 # 光驱优化日志
    │   ├── vdexport.log                # 文件导出日志
    │   └── TCMonitor.log               # TC监控日志
    │
    ├── event/                          # ★ Windows事件日志（.evtx格式）
    │   ├── Application.evtx            # 应用程序事件日志
    │   ├── System.evtx                 # 系统事件日志
    │   ├── Security.evtx               # 安全事件日志
    │   └── Setup.evtx                  # 安装事件日志
    │
    ├── client/                         # 客户端日志
    │   ├── SYSTEM/
    │   │   └── csclient.log            # 客户端通信日志（系统级）
    │   └── {SID}/
    │       └── csclient.log            # 客户端通信日志（用户级）
    │
    └── reclog/                         # 录制回放日志，仅还原模式或池模式虚拟机使用
        ├── SYSTEM/                     # （结构与SYSTEM/目录相同）
        │   ├── vdagent.log
        │   ├── rvlagent.log
        │   └── ...
        └── {SID}/
            ├── dvchost.log
            ├── rvlclip.log
            ├── rvlvprinter.log
            └── vdshell.log
```

### 布局二：`sflogs/agent/` + `vdi-Logs/` 结构（老版本Agent，如 5.9.x）

老版本日志包常见命名：`{用户名}-{主机名}-Logs\`，顶层包含环境信息和rcserver日志：

```
.
├── Environment/                        # ★ 虚拟机环境信息（快速排查用）
│   ├── AgentVersion-5.9.1.3600.txt     # rcserver版本号
│   ├── sysinfo.txt                     # 系统信息
│   ├── ipconfig.txt                    # 网络配置
│   ├── ProcessList.txt                 # 进程列表
│   ├── ProcessModuleList.txt           # 进程模块列表
│   ├── CpuSpeed.txt                    # CPU频率
│   ├── NumberOfCores.txt               # CPU核心数
│   ├── set.txt                         # 环境变量
│   └── AgentVersion-*.txt              # rcserver版本
│
├── NVDIA/                              # NVIDIA显卡驱动日志
│   └── Log.NVDisplay.Container.exe.log  # 显卡鉴权相关的日志
│
├── Windows-dump/                       # Windows蓝屏dump文件
│   └── *.dmp
│
├── Windows-gp/                         # 组策略结果
│
├── Windows-Logs/                       # Windows事件日志（.evtx，同布局一 event/）
│   ├── Application.evtx
│   ├── System.evtx
│   ├── Security.evtx
│   └── ...
│
├── devicelog/                          # 设备安装日志
│   └── setupapi.dev.log
│
├── vmtools/                            # VMware Tools相关
│   ├── SfReport\
│   │   └──Log\
│   │       └──sfreportservice.exe.log  # vmtool 上报服务日志
│   ├── FastIO/
│   │   ├── G2HProxy/
│   │   │   └── G2HProxy.log
│   │   ├── mod/
│   │   │   └── flags
│   │   └── VMToolsAgentAPI/
│   │       ├── app.log
│   │       └── app.log-2026-08-18
│   └── Sfp2v/
│       └── Log/
│           └── 20260819/
│               ├── 5588_SangforModulesUpdateServer.exe_2026081917.log 
│               ├── 5704_SangforModulesUpdateServer.exe_2026081917.log
│               ├── 6124_SangforPrivilegeElevateService.exe_2026081917.log
│               ├── 6480_VMToolsAgentAPI.exe_2026081917.log
│               └── 9560_SangforModulesUpdateServer.exe_2026081917.log
│
├── vdedu/                              # 极域电子教室日志
│
│
├── sflogs/agent/                       # ★ Agent日志根目录（小写）
│   ├── SYSTEM/                         # 系统权限日志
│   │   ├── vdagent.log                 # （内容与布局一完全一致）
│   │   ├── vdagent.1.log              # 滚动备份
│   │   ├── rvlagent.log
│   │   ├── rvlagent.1.log
│   │   ├── vddisplay.log
│   │   ├── vddisplay.1.log
│   │   ├── vddisplay_srv.log
│   │   ├── vdinit.log
│   │   ├── vdmonitor.log
│   │   ├── vdmonitor.1.log
│   │   ├── vdhelper.log
│   │   ├── vdsso.log
│   │   ├── vdsso.1.log
│   │   ├── dvchost.log
│   │   ├── rvlservice.log
│   │   ├── smpservice.log
│   │   ├── smpservice.1.log
│   │   ├── svolagent.log
│   │   ├── upmanagement.log
│   │   ├── cfgtool.log
│   │   ├── RemoteAppPrintUpdate.log
│   │   └── vdupdater.log
│   │
│   ├── {用户名}/                       # 用户级日志
│   │   ├── vdagent.log
│   │   ├── vdshell.log
│   │   ├── vdshell.1.log              # 滚动备份
│   │   ├── vdsso.log                  # 单点登录认证日志
│   │   ├── vdhelper.log
│   │   ├── vdmonitor.log
│   │   ├── vddisplay_srv.log         # vddisplay进程守护服务进程
│   │   ├── dvchost.log               # 动态通道日志
│   │   ├── rvlclip.log               # 剪贴板模块日志
│   │   ├── rvlclip.1.log
│   │   ├── rvlvprinter.log           # 虚拟机打印日志
│   │   ├── rvlservice.log
│   │   ├── svolagent.log             # 软件分发日志
│   │   ├── upmanagement.log          # upm日志
│   │   ├── vdupdater.log
│   │   ├── RemoteAppPrintUpdate.log
│   │   ├── sfcdopt.log
│   │   └── vdexport.log
│   │
│   └── everyone/                       # ★ 所有用户共享的日志
│       └── vddisplay_srv.log           # VDDisplay守护日志（共享级）
│
└── vdi-Logs/                           # ★ 各模块独立子目录日志
    ├── install.log                     # Agent安装日志
    ├── AgentCheckList.json             # Agent组件检查清单
    ├── AgentAppLockerScripts/          # AppLocker策略脚本
    │   ├── ApplockerPolicy.xml
    │   └── ImportPS.ps1
    ├── clip/                           # 剪贴板相关
    ├── Edu/                            # 极域电子教室日志
    │   ├── EduDataChannel.dll.log
    │   ├── EduMsgChannel.exe.log
    │   └── install.log
    ├── gpcapture/                      # windows7 3D虚拟机的GPCapture抓图日志（sgax1.0 3D虚拟机场景）
    │   ├── GPCapture.log
    │   ├── GPCapture_1.log
    │   └── install.log
    ├── Logs/                           # iom pagent日志（按时间分片）
    │   ├── pagent-2026-06-09T04-32-20.775.log
    │   └── pagent.dll.log
    ├── spicelog/                       # SPICE协议异常dump
    │   └── rvlagent_exception.dmp
    ├── SRAP/                           # 磁盘映射SRAP服务日志
    │   └── 0_SRAPSrv.exe_{PID}_{Timestamp}.log
    ├── upm/                            # UPM组件（二进制+安装日志）
    │   ├── install.log
    │   ├── UPManagement.exe
    │   └── upmsvc.dll
    ├── RVLSerial/                      # 串口重定向日志
    ├── RVLParport/                     # 并口重定向日志
    ├── VDOptAppUI/                     # 优化应用UI日志
    ├── VDsso/                          # 单点登录日志
    └── ...
```

## 显卡（GPU/vGPU）兼容性列表

> **用途**：3D 虚拟机（vGPU 切分 / 显卡直通）的显卡选型与兼容性判定，一律以本节为准。
> `vdi-vdesk-3d-analyzer` 分析显卡兼容性类问题（显卡型号不受支持、3D 开启无效、切分不可用、
> 直通不可用、驱动与型号不匹配）时，必须读取本节并按下方「兼容性判定方法」逐项核对。
>
> **数据来源**：《兼容数据黑白名单导出表格_2026-10-31.xls》工作表 `VDI_GPU`。

### 字段说明

| 字段 | 含义 |
| --- | --- |
| 显卡型号 | GPU 产品型号 |
| 显卡厂商 | 显卡芯片厂商 |
| 架构 | 服务器指令集架构 |
| 最低支持VDI版本 | 支持该显卡的最低 aDesk（VDI）版本 |
| 显存大小 | 单卡或单卡多芯显存容量 |
| 核数 | GPU 核心数（多芯卡为 N*核心） |
| cuda数量 | CUDA 核心数量 |
| 是否支持vgpu | 1 = 支持 vGPU 切分；0 = 仅支持直通 |
| 备注 | 限制条件、定制包要求等 |

### 兼容性列表

| 显卡型号 | 显卡厂商 | 架构 | 最低支持VDI版本 | 显存大小 | 核数 | cuda数量 | 是否支持vgpu | 备注 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| M10 | 英伟达/Nvidia | x86 | VDI5.2 | 4*8GB | 4 | 4*640 | 1 |  |
| M60 | 英伟达/Nvidia | x86 | VDI5.2 | 2*8GB | 2 | 2*2048 | 1 |  |
| P40 | 英伟达/Nvidia | x86 | VDI5.4.0R1 | 1*24GB | 1 | 3840 | 1 |  |
| T4 | 英伟达/Nvidia | x86 | VDI5.4.0R2 | 1*16GB | 1 | 2560 | 1 | 不支持直通，VDI560直通支持 |
| RTX6000 | 英伟达/Nvidia | x86 | VDI5.4.10R1 | 1*24GB | 1 | 4608 | 1 | 不支持直通，直通存在缺陷：分辨率小于1K；如果需要直通效果，可以配置为切分方式，显存配置最大24G |
| RTX8000 | 英伟达/Nvidia | x86 | VDI5.4.10R1 | 1*48GB | 1 | 4608 | 1 | 不支持直通，直通存在缺陷 |
| A40 | 英伟达/Nvidia | x86 | VDI5.5.2 | 1*48GB | 1 | 10752 | 1 |  |
| A16 | 英伟达/Nvidia | x86 | VDI5.5.2 | 4*16GB | 4 | 4*1280 | 1 |  |
| A30 | 英伟达/Nvidia | x86 | VDI5.6.0 | 1*24GB | 1 | 3584 | 1 | windows系统下仅支持直通；此卡仅作为计算卡使用 |
| A10 | 英伟达/Nvidia | x86 | VDI5.6.0 | 1*24GB | 1 | 9216 | 1 |  |
| A100 | 英伟达/Nvidia | x86 | VDI5.6.0 | 1*80GB | 1 | 6912 | 1 | windows系统下仅支持直通；此卡仅作为计算卡使用 |
| RTX3080LHR | 英伟达/Nvidia | x86 | VDI5.6.0 | 1*10GB | 1 | 8960 | 0 | 仅直通 |
| RTX3090 | 英伟达/Nvidia | x86 | VDI5.6.0 | 1*24GB | 1 | 10496 | 0 | 仅直通 |
| RTX3080 | 英伟达/Nvidia | x86 | VDI5.6.0 | 1*10GB | 1 | 8704 | 0 | 仅直通 |
| RTX2080Ti | 英伟达/Nvidia | x86 | VDI5.6.0 | 1*11GB | 1 | 4352 | 0 | 仅直通 |
| V100 | 英伟达/Nvidia | x86 | VDI5.6.0 | 1*16GB | 1 | 5120 | 1 |  |
| V100S | 英伟达/Nvidia | x86 | VDI5.6.0 | 1*32GB | 1 | 5120 | 1 |  |
| T1000 4G | 英伟达/Nvidia | x86 | VDI5.9.0 | 4GB | 1 | 896 | 0 |  |
| T1000 8G | 英伟达/Nvidia | x86 | VDI5.9.0 | 8GB | 1 | 896 | 0 |  |
| RTX A4000 | 英伟达/Nvidia | x86 | VDI5.9.0 | 16GB | 1 | 6144 | 0 | 支持直通 |
| AMD-V620 | AMD | x86 | VDI5.9.1 | 32GGB | N/A | 0 | 1 | 1、定制在VDI591-HCI691支持，正式版本在VDI596-HCI6111支持<br>2、实施方案必须严格按照 https://support.sangfor.com.cn/productDocument/read?product_id=26&version_id=969&category_id=282825 文档 |
| L20 | 英伟达/Nvidia | x86 | VDI5.9.1R2 | 48GB | 1 | 10240 | 1 | X86使用HCI6.11.1及以后版本(对应VDI5.9.1R2及以后版本)；C86(海光7490、7470)需使用HCI6.12.0+VDI5.9.8 |
| GeForce RTX 4090 | 英伟达/Nvidia | x86 | VDI5.9.1R1 | 24GB | 1 | 16384 | 0 | 使用610R1+4090定制，最大支持8卡直通 |
| GeForce RTXA6000 | 英伟达/Nvidia | x86 | VDI5.9.0 | 48GB | 1 | 10752 | 1 | 显卡：680R1定制支持切分，其他版本只支持直通<br>虚拟机：需要打VDI定制包 |
| NVIDIA RTX A1000 | 英伟达/Nvidia | x86 | VDI5.9.6 | 8GB | N/A | 2304 | 0 | 1. 第三方服务器支持：BladePC刀片一体机直通、睿启R740G多卡直通服务器<br>2. HCI需要打定制包，定制包咨询朱朝阳<br>3. 目前仅支持直通<br>4. 目前已在如下项目测试：浙江昌德成电器有限公司/中科富海（中山）低温装备制造有限公司/珠海中科富海3D桌面云 |

### 兼容性判定方法（3D 虚拟机）

按 **型号 → 架构 → 最低支持 VDI 版本 → 是否支持 vGPU → 备注** 的顺序逐项核对现场实际值：

1. **取现场实际型号**：HCI 控制台「显卡管理」、虚拟机设备管理器或宿主 `nvidia-smi` 读到的具体型号，与本表「显卡型号」**精确匹配**（注意 `T1000 4G` / `T1000 8G`、`RTX A4000`、`GeForce RTXA6000`、`NVIDIA RTX A1000` 等命名差异）。**未收录即不在支持范围**，按能力边界答复。
2. **架构**：本表均为 `x86`；C86（海光）等场景按备注处理（如 `L20` 需 HCI6.12.0 + VDI5.9.8）。
3. **版本**：现场 VDI 版本必须 **≥** 该型号「最低支持VDI版本」。低于最低版本 = 不受支持（能力边界，不是驱动/协议故障）。
4. **切分能力**：`是否支持vgpu = 1` 才可按 vGPU 切分部署；`= 0` 为**仅支持直通**，不能承诺切分或密度部署。
5. **备注优先**：备注中的限制条件优先于其它文档的经验口径，典型如：
   - `A30` / `A100`：Windows 系统下**仅支持直通**，且仅作为计算卡；
   - `T4` / `RTX6000` / `RTX8000`：**不支持直通**（T4 自 VDI560 起支持直通；RTX6000 直通分辨率 <1K，需要直通效果时改为切分、显存最大 24G）；
   - `AMD-V620`：定制在 VDI591-HCI691 支持，正式版本在 VDI596-HCI6111 支持，实施须严格按备注链接文档；
   - `GeForce RTX 4090`：需 610R1+4090 定制，最大 8 卡直通；
   - `GeForce RTXA6000`：680R1 定制支持切分，其它版本仅直通，虚拟机需打 VDI 定制包；
   - `NVIDIA RTX A1000`：仅直通，第三方服务器/HCI 需定制包。

**结论口径**：任一项不满足（型号未收录 / 架构或版本不符 / 仅直通型号按切分部署 / 备注前置未满足）→ 判定为**不受支持（能力边界）**，给出换型号、升级 VDI/HCI 版本或打定制包的建议，**不要继续按驱动缺失、授权异常、协议链路故障排查**；仅当型号、版本、切分能力与备注前置全部满足时，才按显卡驱动 / NV 授权 / SGAX 链路继续分析。

> 表中内容（含 `是否支持vgpu` 取值、显存写法如 `32GGB`、CUDA 列 `0` 等）均按原表原样保留，未作修订；各型号的限制条件、定制包要求与已测试场景以「备注」列为准。