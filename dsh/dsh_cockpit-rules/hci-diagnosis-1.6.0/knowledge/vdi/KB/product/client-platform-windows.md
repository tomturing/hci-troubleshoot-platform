# windows客户端平台知识库

## 项目简介
VDI windows通用客户端是深信服桌面虚拟化（VDI）产品的windows平台客户端，采用 SPICE/NGS/RDP 协议实现独享桌面、sbc2远程应用、sbc1远程应用连接。项目采用 C/C++ 开发，包含多个独立的进程模块，通过 IPC（进程间通信）和 Socket 协作完成远程桌面功能。PC客户端有两种安装模式：普通模式、一体化模式。
一体化模式需要安装一体化的组件；安装PC一体化组件后，一体化组件会自动注册Sangforsslvdi的windows账号，开机后自动登陆该账号，并直接接管终端windows系统窗口管理器。拉起nw进程并全屏置顶，不启动explorer进程；不允许进入windows系统桌面、不显示系统任务栏等。
pc模式下不需要安装一体化的组件，不需要接管终端的windows窗口管理器，可以进入桌面、系统设置、任务栏等系统组件。

> 关于 PC一体化模式的完整架构、模块细节、启动/登录/桌面接管数据流与关键标识常量，请参见 `vdi/KB/product/client-platform-pc-integrated.md`。

## **windows客户端注意事项**
- PC一体化场景下，不支持虚拟打印功能
- 最大支持60fps@4k双屏，但对外宣传进支持4k+1k双屏，因为双屏4k下，性能消耗较高，体验不是很流畅，但没有做特殊限制
- 3D虚拟机支持有损编码、无损编码、无损双流编码，有损编码下最大支持144fps@1080p，无损双流下最大支持120fps@1080p
- 不支持display-link屏优化，需要添加外设白名单走usb映射，但体验性可能较差
- 支持相对光标、CAD光标优化

## 模块列表
| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|----------|--------|--------|
| BluetoothDeviceManager | BDManager.exe | PC一体化组件，蓝牙设备管理器，负责管理本地蓝牙设备的配对、连接、断开和枚举操作，提供蓝牙状态轮询和UI交互 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/BluetoothDeviceManager` | bd_manager.log |
| SBCTaskbar | SBCTaskbar.exe | SBC 模式下的任务栏客户端，负责管理远程应用的任务栏标签创建、删除、闪烁、图标标题更新以及窗口Z序管理 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/SBCTaskbar` | SBCTaskBar.log |
| SfRemoteAppClientHook | SfRemoteAppClientHook.dll | 远程应用客户端Hook DLL，被SfRemoteAppClientHost加载。导出12个接口：SetHooks(WH_CALLWNDPROCRET窗口消息钩子，当前已废弃)/RemoveHooks(卸载钩子)；SetKeyBoardHooks(WH_KEYBOARD_LL低级键盘钩子，拦截Win/Tab/Esc/Alt键转发给Session窗口)/RemoveKeyBoardHooks/SetKeyBoardFlags(键盘钩子开关)；QueryLocalPrinterName(注册表查询本地打印机名)/SetLocalPrinterName(通过WM_COPYDATA发送给SfRemoteAppClientHost持久化)/GetLocalPrinterName(获取打印机名含提示弹窗)/PrinterExists(本地+网络打印机存在性检测)；GetPdfNameByJobId(在%AppData%\SangforRemoteApp\print\目录下生成PDF路径)/SaveDevMode(保存打印机DEVMODE到内存映射文件)/RemoveDevMode(删除内存映射文件) | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/SfRemoteAppClientHook` | SfRemoteAppClientHook.log |
| SRAPSession | SRAPSession.exe / SRAPSession2.exe | SBC1远程应用会话宿主进程(EXE)，基于SRAP(NGS1.0)/NGS2双协议实现。核心功能：1)加载libsrapc/libsrapc2核心库创建远程桌面连接；2)远程应用窗口管理(Z-order、裁剪、焦点、位置)；3)NGS静态通道通信(Shell消息、打印、登录)；4)虚拟打印重定向(CPrinterAdapter+CVirtualPrintMan)；5)会话心跳保活与自动重连机制；6)键盘钩子(HookKeyboardLL)；7)多显示器支持(NGS2)；8)中英文语言切换与IME输入法映射 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/SRAPSession` | srap_session.log |
| libredirect2 | libusbredir2.lib | 虚拟桌面调用的usb重定向依赖库，USB 设备重定向核心库（第三方预编译库），提供摄像头/USB 设备重定向的初始化、通道管理等功能 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libredirect2` | rvlsession_*.log |
| SfRemoteAppClientHost | SfRemoteAppClientHost.exe | SfRemoteAppClient宿主进程(EXE)，为远程应用客户端提供进程外壳和配置存储服务。核心功能：1)SfRemoteAppClientHook钩子管理(加载SfRemoteAppClientHook.dll，调用SetHooks挂接窗口消息钩子/RemoveHooks卸载)；2)远程应用配置持久化(接收WM_COPYDATA/HOSTMSG_SAVE_APPSETTING消息，将RAPP_SETTING_DATA写入注册表包括：设备重定向掩码/颜色深度/壁纸/音频模式/输入法/输入法同步/打印机名称/打印模式/SRAP编码参数/SBC1.0 DPI同步)；3)打印机名称持久化(HOSTMSG_SAVE_PRINTERNAME)；4)客户端进程监控(1000ms定时器WaitForSingleObject监视RemoteAppClient进程，进程退出时Host自动退出)；5)USB设备重启(WM_DISENABLE_USB消息，通过SetupAPI SetupDiChangeState对指定VID/PID的USB设备执行禁用再启用)；6)进程结束服务(WM_CHOST_KILL_PROC消息，通过KillProcByPid结束指定进程)；7)CUAS高对比度UI辅助功能管理(EnableCUAS，控制Windows XP注册表CUAS开关) | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/SfRemoteAppClientHost` | cshost.log |
| libsrapc | libsrapc.dll / libsrapc2.dll | 仅sbc1远程应用使用，SRAP（Sangfor Remote Application Protocol）核心 COM 组件，提供远程桌面协议接口，包含连接管理、图形渲染、输入处理、NGS 协议栈通信、插件系统及 COM 自动化接口 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapc` | srap_session.log |
| SangforGNavBar | SangforGNavBar.exe | 窗口化等功能导航栏工具，提供窗口控制按钮（最小化、最大化、关闭等），已废弃 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/SangforGNavBar` | 无 |
| cameraDriver | cameraDriver.exe | USB 摄像头驱动安装工具（控制台程序） | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/SfRemoteAPPCamera/cameraDriver` | 无 |
| CameraDriverSetUp | CameraDriverSetUp.exe | 摄像头驱动安装设置向导程序（MFC UI） | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/SfRemoteAPPCamera/CameraDriverSetUp` | vdlog.log |
| CameraTool | CameraTool.exe | 摄像头测试工具（MFC UI 程序） | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/SfRemoteAPPCamera/CameraTool` | CameraTool.log |
| baseclasses | baseclasses.lib / strmbase.lib | DirectShow 基类静态库，用于摄像头等媒体处理 filter 开发 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/SfRemoteAPPCamera/common/BaseClasses` | 无 |
| libusbredir2 (SfRemoteAPPCamera) | libusbredir2.dll | USB 摄像头重定向功能 DLL，基于 USB/IP 协议实现摄像头数据重定向 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/SfRemoteAPPCamera/libusbredir2` | lib_usbcam.log |
| SfRemoteAppSession | SfRemoteAppSession.exe | ngs1远程应用会话管理进程，管理 RDP 会话生命周期，包含通道消息同步、输入法映射、打印机重定向、心跳检测、本地 API Hook、重连对话框等 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/SfRemoteAppSession` | app_session.log |
| libaudin | libaudin.dll | 音频输入捕获插件（麦克风重定向），将本地麦克风音频输入捕获并重定向到远程桌面 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/libaudin` | rvlsession_*.log |
| libdualstream | libdualstream.dll | 3D虚拟桌面的双流/数据流处理插件，处理远程桌面的双通道数据流（视频+控制） | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/libdualstream` | rvlsession_*.log |
| libmix | libmix.dll / libmixXp.dll | 视频解码混合/渲染插件，支持软件/硬件解码 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/libmix` | rvlsession_*.log |
| libmix264 | Mix264.dll | H.264 视频编解码混合处理插件 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/libmix264` | rvlsession_*.log |
| librdpclip | librdpclip.dll / librdpclip2.dll | SBC远程应用的剪贴板重定向插件，实现剪贴板文本/文件双向同步 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/librdpclip` | srap_session.log |
| librdpdr | librdpdr.dll / librdpdr2.dll | SBC远程应用的磁盘/设备重定向插件，将本地磁盘/目录映射到远程桌面 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/librdpdr` | srap_session.log |
| librdpgfx | librdpgfx.dll | SBC远程应用的图形/GPU 加速重定向插件，支持 H.264 编码的 RemoteFX 图形加速 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/librdpgfx` | srap_session.log |
| librdpsnd | librdpsnd.dll / librdpsnd2.dll | SBC远程应用的的音频输出重定向插件，将远程音频播放到本地设备 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/librdpsnd` | srap_session.log |
| librvlclip | librvlclip.dll | 虚拟桌面的剪贴板重定向插件（SPICE 协议），实现剪贴板双向同步 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/librvlclip` | rvlsession_*.log |
| librvldisk | librvldisk.dll | 虚拟桌面的磁盘/USB 存储重定向插件（SPICE 协议） | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/librvldisk` | rvlsession_*.log |
| librvldr | librvldr.dll | 虚拟桌面的通用设备重定向插件（SPICE 协议） | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/librvldr` | rvlsession_*.log |
| librvlhook | librvlhook.dll | 虚拟桌面的消息钩子插件，安装本地键盘/鼠标钩子，捕获输入事件 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/librvlhook` | librvlhook.log |
| librvlmmr | librvlmmr.dll | 虚拟桌面的多媒体重定向插件，支持 SPICE 协议多媒体内容重定向播放 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/librvlmmr` | librvlmmr.log |
| librvlpar | librvlpar.dll | 虚拟桌面的并行端口重定向插件（SPICE 协议 LPT 重定向） | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/librvlpar` | rvlsession_*.log |
| librvlvprinter | librvlvprinter.dll | 虚拟桌面的虚拟打印机重定向插件，支持 PDF/XPS 等虚拟打印机重定向 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/librvlvprinter` | rvlsession_*.log |
| libsgax | libsgax.dll | 3d虚拟桌面的音视频图形加速插件，集成 FFmpeg 实现软/硬件编解码加速 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/libsgax` | rvlsession_*.log |
| libusbtray | libusbtray.dll | USB 设备托盘图标管理插件，提供 USB 设备连接/断开的系统托盘状态图标 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/libusbtray` | lib_usbtray.log |
| libxdeskdvc | libxdeskdvc.dll | 纳管工作站的通道插件，支持 VirtualBox HGCM 共享文件夹/剪贴板通道 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/libxdeskdvc` | lib_xdesk.log |
| rvlprinter | rvlprinter.dll | SPICE 虚拟打印机插件，提供虚拟打印机驱动程序 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/rvlprinter` | rvlprinter.log |
| libusbman | libusbman.dll | USB 设备管理 DLL，提供 USB 设备枚举、热插拔监控和管理 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/usbredir/libusbman` | lib_usbman.log |
| libusbredir | libusbredir.dll | USB 重定向协议实现 DLL，实现 USB/IP 协议栈 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/usbredir/libusbredir` | lib_usbredir.log |
| SangforUsbService | SangforUsbService.exe | USB 重定向 Windows 服务（后台服务进程），提供权限提升和 USB 设备访问 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/usbredir/SangforUsbService` | SangforUsbService.log |
| SangforXPSignHelper | SangforXPSignHelper.exe | USB 驱动签名辅助工具（XP 签名工具） | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/usbredir/SangforXPSignHelper` | 无 |
| sfusbhub | sfusbhub.sys | USB Hub 虚拟驱动（Windows 内核驱动） | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/usbredir/sfusbhub` | 内核日志 |
| sfvusb | sfvusb_dll.dll | USB 虚拟化动态链接库（基于 libusb-win32） | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/usbredir/sfvusb` | sfvusb_dll-dll.log |
| usb0coinst | usb0coinst.dll | USB 设备协同安装程序 DLL | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/usbredir/usb0coinst` | usb0coinst.log |
| SBCSession | SBCSession.exe | 基于SPICE协议实现SBC2远程应用会话的客户端进程(EXE)，基于Red Hat SPICE开源客户端深度定制增强，工程名redc(与SfSpiceSession同源)。核心功能：1)SPICE全协议栈实现(RedPeer/RedChannel/RedClient，含通道工厂创建5种通道类型)；2)XRDC远程桌面管理(XrdcMan，集成远程应用窗口创建/销毁/激活/标题/图标管理、任务栏管理(LocalWinMan)、托盘管理(LocalTrayMan)、DPI感知、剪贴板停止、全屏处理)；3)SDX通道协议(proto_rdp_channel.h，通过Shell DVC承载SDX消息实现Shell配置初始化、桌面切换、磁盘映射完成通知)；4)显示通道(DisplayChannel，兼容SrapDisplay协议扩展)；5)输入通道(InputsChannel，键盘扫描码表+鼠标位置/滚轮事件+状态修饰符同步)；6)光标通道(CursorChannel，1024条目LRU光标缓存+CAD光标)；7)音频通道(Playback/Record，CELT编解码+Speex AEC/AGC/ANS音频预处理)；8)USB重定向(UsbRedirChannel，LZ4压缩+速率限制+NMSD存储管控+USB Callback线程安全回调)；9)SRT协议(srt/srt_vdi.h，安全可靠传输集成)；10)SDXN/SDT隧道网络连接(srap_sdxn_sock/srap_sock)，支持TCP直连/VDC代理/AD代理3种连接类型；11)AppClient IPC(通过Windows消息/WM_COPYDATA与SfRemoteAppClient通信，处理重连/会话错误通知/消息传递)；12)全局低级键盘/鼠标钩子(LowLevelKeyboardProc/LowLevelMouseProc，拦截Win+方向键/Alt+Space/Win+Space组合键/Shift双键/Alt+Tab/Win键)；13)多类型水印(4种水印模式：SINGLE/MULTI/SIMPLE/DEFAULT，支持VDI用户名/Guest IP/Guest MAC/VDC时间字段)；14)虚拟打印(PrintManager，PDF打印作业创建/数据传输/选项设置/打印状态通知)；15)IME输入法映射(ime_hook输入法钩子+ImeDvc通道+Lim输入法上下文处理+讯飞输入法支持)；16)ffmpeg多媒体引擎集成；17)DVC动态虚拟通道管理(DvcManager)；18)网络探测(NetDetect端口5500)；19)会话生命周期管理+自动重连循环(main循环重连)；20)SSO登录类型支持(5种：LOCAL/DOMAIN/ATRUST_LOCAL/ATRUST_DOMAIN/PRIVATE_UOS)；21)LayerWin分层窗口渲染层(含防截屏InitAntiScreenshot功能)；22)PrintDvc打印DVC通道(基于Shell DVC的打印数据通道)。 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/SBCSession/windows` | SBCSession_*.log |
| SBCSessionTestTool | SBCSessionTestTool.exe | SBC 会话测试工具 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/SBCSession/SBCSessionTestTool` | 无 |
| SfRemoteAppClient | SfRemoteAppClient.exe | 远程应用资源调度与管理中心(EXE)，接收SangforCSClient发来的资源请求，根据资源类型拉起对应的会话进程(SRAPSession/SBCSession/SfSpiceSession)。核心功能：1)会话生命周期管理：创建/监控/回收会话进程；2)USB设备管理：热插拔监控、设备过滤策略、绑定资源、驱动安装(CUSBCenterManage)；3)多会话管理：独享桌面多会话状态维护(CMultiSessionMgr)；4)策略管理：桌面策略+用户策略两级策略体系(CPolicyBase)；5)网络状态检测与记录(NetRecord/NetMemoryWrite)，按SRAP/HEDC/3D协议分别记录；6)虚拟打印管理(CPrintManagerWnd)；7)应用启动追踪(CAppTracer)；8)虚拟机快照管理(CSnapshotPromptDlg)；9)系统运行模式检测(PC一体化判断)；10)音频设备变更通知(CAudioDevicesNotify)。 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/SfRemoteAppClient` | app_client.log |
| SfSpiceSession | RVLSession.exe / spicec.exe |基于SPICE协议实现独享桌面/虚拟桌面/PC纳管会话的桌面客户端进程(EXE)，核心功能：1)SPICE全协议栈实现(RedPeer/RedChannel/RedClient，含通道工厂创建8种通道类型)；2)显示通道(DisplayChannel)，3D图形加速双引擎(SGAX+MixWrapper HEDC，支持H.264/HEVC DXVA硬解+YUV渲染)；3)输入通道(InputsChannel，键盘扫描码表+鼠标相对/绝对模式)；4)光标通道(CursorChannel，1024条目LRU缓存)；5)音频通道(Playback/Record，CELT编解码+Speex+AEC/AGC/ANS预处理)；6)USB重定向(UsbRedirChannel 0-44通道号规划+LZ4压缩+速率限制，集成libusbman/libusbredir/usbmagic)；7)智能卡重定向(SmartCardChannel，VSCard协议)；8)DVC动态虚拟通道管理(DvcManager，承载剪贴板/磁盘/打印/托盘等插件)；9)6种网络连接方式(TCP直连/VDC代理/AD代理 + SDT隧道 + SDXN)，SSL/TLS加密；10)全屏/多显示器管理(MonitorsMgr+RedScreen+ScreenLayer)；11)导航栏(NavBar，USB管理/音频/蓝牙/网络/会话控制)；12)水印(WatermarkMgr水印叠加层，多屏显示字符串水印)；13)防截屏(Anti ScreenShot，SGAX_CFG.anti_screen_shot+SGAX/MixWrapper.enable_screen_shot双重配置，阻止截屏工具抓取VDI画面)；14)虚拟打印(PrinterOperation)；15)2D多格式画面解码(GLZ/JPEG/MJPEG/QUIC/ZLIB/LZ4/MPPC/LZO)；16)剪贴板同步(SPICE Agent协议)；17)Agent通信与策略下发(VD_AGENT协议，SSO/显示配置/DPI同步/帧率控制)；18)会话生命周期管理+自动重连(ReconnectTimer+心跳保活)；19)GUI界面系统(CEGUI 0.6.2软渲染+FreeType)；20)ffmpeg多媒体引擎集成；21)控制器IPC(NamedPipe Controller+CSessionAdapter)。 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/SfSpiceSession/windows` | rvlsession_*.log |
| AtrustLib | aTrustSDK.lib | aTrust 认证 SDK 静态库 | `<终端代码路径>/Common/AtrustLib` | 无独立日志 |
| spdlog | sflog_base.dll / sflog_base64.dll | 日志记录基础库，封装 spdlog，提供统一的日志写入能力 | `<终端代码路径>/Common/spdlog/sflog_base` | 无 |
| ngs2 | libngs2.dll | NGS（Next Generation Screen）远程桌面协议实现，基于 FreeRDP 2.0 改造，提供 RDP 客户端核心能力 | `<终端代码路径>/xcross/ngs2/libfreerdp` | srap_session.log |
| winpr | winpr.dll | Windows Portable Runtime 库，提供线程、内存、文件、注册表、加密等 Win32 API 的跨平台实现 | `<终端代码路径>/xcross/ngs2/winpr` | srap_session.log |
| makecert-cli | makecert.exe | 证书生成命令行工具 | `<终端代码路径>/xcross/ngs2/winpr/tools/makecert-cli` | 无 |
| hash-cli | hash.exe | 哈希计算命令行工具 | `<终端代码路径>/xcross/ngs2/winpr/tools/hash-cli` | 无 |
| CSClientManagerPrj | CSClientManagerPrj.dll | L3VPN 客户端管理器 COM 组件，负责 VPN 隧道建立、代理认证、网络配置管理 | `<终端代码路径>/x86/CSClientManagerPrj` | csclient.log |
| CourseManager | SangforCourseManager.exe | 课程/桌面管理程序，提供课程列表、计划调度、考试管理、远程启动等功能 | `<终端代码路径>/x86/CourseManager` | coursemanager.log |
| ECAgent | vECAgent.exe | VDI5.9.8之前版本（不含VDI5.9.8）的终端Agent，终端云桌面代理，负责 WebSocket 通信、SSL 加密、NSS/NSPR 集成、XML 与 JSON 转换 | `<终端代码路径>/x86/ECAgent` | ecagent.log |
| ECBase | ECBase.dll | 终端云桌面基础库 DLL，提供共享的基础功能接口（XML 解析、注册表、FTUsbKey 等） | `<终端代码路径>/x86/ECBase` | ecagent.log |
| SangforCore | SangforCore.dll | 深信服核心 COM 组件，负责 VDI/VSP/SSL 接入认证、TCP 长连接管理、安全检测、心跳维持、文件分发等 | `<终端代码路径>/x86/SangforCore` | csclient.log |
| SangforPromote | SangforPromote.exe | 提升权限工具（用户态进程），执行 WinSock LSP 备份还原、开机自启等需要普通用户权限的操作 | `<终端代码路径>/x86/SangforPromote` | sf_promote.log |
| SangforPromoteService | SangforPromoteService.exe | 提升权限服务（系统服务），以 SYSTEM 权限运行，执行 WinSock Catalog 恢复、WTS 会话监听等操作 | `<终端代码路径>/x86/SangforPromoteService` | sf_promote.log |
| SangforServiceClient | SangforServiceClient.exe | VDI服务客户端，负责任务栏图标、模块启动/停止、日志转发、HTP 集成、Multi-line 切换 | `<终端代码路径>/x86/SangforServiceClient` | client_srv.log |
| SangforClearCache | SangforClearCache.exe / ClearCache.exe | 缓存清理工具，清理 VDI 客户端本地缓存 | `<终端代码路径>/x86/SangforServiceClient/SangforClearCache` | 无 |
| SangforUpdate | SangforUD.exe | VDI5.9.8之前版本（不含VDI5.9.8）的VDI 客户端更新程序，支持自动升级更新、文件下载解压替换 | `<终端代码路径>/x86/SangforUpdate` | sangforupdate.log |
| Tips | Tips.exe | 提示弹窗工具（SangforUpdate 的附属组件），向用户展示更新进度和提示信息 | `<终端代码路径>/x86/SangforUpdate/Tips` | 无 |
| ComHelper | ComHelperX64.exe | COM 辅助安装/卸载工具（x86/x64），辅助安装/卸载 COM 组件 | `<终端代码路径>/x86/SangforUpdate/ComHelperX64` | 无 |
| SfUsbRedirector | SfUsbRedirector.exe | USB 重定向客户端，通过虚拟通道将本地 USB 设备映射到远程桌面 | `<终端代码路径>/x86/SfUsbRedirector/SfUsbRedirector` | usbredirector.log |
| SfUSBIsolater | SfUSBIsolater.exe | USB 隔离器服务，负责 USB 设备事件监控、RPC 通信、进程隔离 | `<终端代码路径>/x86/SfUsbRedirector/SfUSBIsolater` | SfUSBIsolater.log |
| SCardSvrShadow | SCardSvrShadow.dll | 智能卡服务影子 DLL，Hook SCard 接口以支持 USB 智能卡重定向 | `<终端代码路径>/x86/SfUsbRedirector/SfUSBIsolater/SCardSvrShadow` | 无 |
| USBEventExtension | USBEventExtension.dll | USB 事件扩展模块，处理各种 USB 设备类型（CDROM、DISK、IMAGE、PRINTER、SCARD、VIDEO）的重定向事件 | `<终端代码路径>/x86/SfUsbRedirector/SfUSBIsolater/USBEventExtension` | USBEventExtension.log |
| SangforCSClient | SangforCSClient.exe | VDI5.9.8之前版本（不含VDI5.9.8）的VDI 客户端主程序，提供用户登录、认证、桌面连接、应用发布、安全认证、会话管理、timequery连接、tcmgr连接等核心功能 | `<终端代码路径>/x86/SangforCSClient` | CSClient.log |
| sdxc-service | sdxc_service.dll | VDI5.9.8及以上版本支持，核心服务守护进程，插件化架构，管理VDC连接、用户认证、资源会话、USB设备、共享打印等 | `<sdxc代码>/sdxc-service` | sdxc_client.log |
| sdxc-agent | sdxc_agent.exe | VDI5.9.8及以上版本支持，终端本地守护进程，提供HTTP服务供第三方应用拉起客户端，管理USB Key认证，与service通过COM+nng通信 | `<sdxc代码>/sdxc-agent` | sdxc_agent.log |
| sdxc-client-qt | sdxc_client.exe | VDI5.9.8及以上版本支持，Qt/QML主客户端UI，包含用户登录、资源列表、连接管理、主题切换等界面 | `<sdxc代码>/sdxc-client-qt` | sdxc_client.log |
| sdxc-ipc | sdxc_ipc.dll | VDI5.9.8及以上版本支持，进程间通信封装层，基于nng，提供Request/Response、Bus、Pair、Publisher/Subscriber、Survey五种IPC模式 | `<sdxc代码>/sdxc-ipc` | - |
| sdxc-link | sdxc_link.dll | VDI5.9.8及以上版本支持，动态库，被会话后子进程加载，通过IPC与service通信，管理资源会话的数据交互 | `<sdxc代码>/sdxc-link` | - |
| sdxc-client-proxy | sdxc_client_proxy.exe | VDI5.9.8及以上版本支持，客户端代理服务器（HTTP），兼容老Atrust联动VDI场景，支持嵌套登录，提供代理端口转发和消息转发 | `<sdxc代码>/sdxc-client-proxy` | - |
| sdxc-cfg | sdxc_cfg.dll | VDI5.9.8及以上版本支持，配置管理，键值对存储（Protobuf序列化），支持local/server/user/res/install/module六类配置分离 | `<sdxc代码>/sdxc-cfg` | - |
| sdxc-log | sdxc_log.dll | VDI5.9.8及以上版本支持，日志系统，动态库，RAII管理日志实例，支持文件和控制台输出，基于spdlog | `<sdxc代码>/sdxc-log` | - |
| sdxc-monitor | sdxc_monitor.exe| VDI5.9.8及以上版本支持，进程守护监控，监控sdxc-agent、usbmagicd等子进程存活，定期喂心跳，崩溃后重启 | `<sdxc代码>/sdxc-monitor` | sdxc_monitor.log |
| sdxc-signal | sdxc_signal.exe | VDI5.9.8及以上版本支持，信号管理工具，命令行程序，用于发送、查询、监听跨进程信号 | `<sdxc代码>/sdxc-signal` | - |
| sdxc-share-printer | sdxc_share_printer.dll | VDI5.9.8及以上版本支持，虚拟共享打印，跨平台打印服务，支持PDF打印任务管理，Windows/macOS/Linux平台实现分离 | `<sdxc代码>/sdxc-share-printer` | - |
| sdxc-uninstall-qt | sdxc_uninstall.exe | VDI5.9.8及以上版本支持，卸载程序UI，Qt/QML独立卸载界面，包含卸载进度、组件选择、清理确认 | `<sdxc代码>/sdxc-uninstall-qt` | sdxc_uninstall.log |
| sdxc-update-qt | sdxc_update.exe | VDI5.9.8及以上版本支持，更新客户端UI，Qt/QML独立升级程序，包含版本检查、下载进度、更新控制（支持直接更新和回滚） | `<sdxc代码>/sdxc-update-qt` | sdxc_update.log |
| sdxc-webengine-preload | sdxc_webengine_preload | VDI5.9.8及以上版本支持，WebEngine预加载工具（仅macOS），创建QWebEngineView预热Qt WebEngine进程 | `<sdxc代码>/sdxc-webengine-preload` | - |
| vdiDiagnosisTool | vdiDiagnosisTool.exe | VDI5.9.8及以上版本支持，Qt/QML诊断工具主UI，包含诊断主页、日志收集、客户端登录检查、操作记录查看等页面 | `<sdxc代码>/vdiDiagnosisTool/vdiDiagnosisTool` | vdiDiagnosisTool.log |
| diagnosisOuter | diagnosisOuter.dll | VDI5.9.8及以上版本支持，诊断逻辑共享库，包含DrItem诊断项基接口（IDrItem）和具体诊断项实现 | `<sdxc代码>/vdiDiagnosisTool/diagnosisOuter` | - |
| diagnosisInner | diagnosisInner.dll | VDI5.9.8及以上版本支持，系统信息采集核心层，Windows/macOS/Linux平台特定实现，采集CPU/GPU/网络适配器/驱动版本等系统信息 | `<sdxc代码>/vdiDiagnosisTool/diagnosisInner` | - |
| libusbmagic_ctrl | libusbmagic_ctrl.dll | VDI5.9.8及以上版本支持，USB映射控制库(USB管理界面UI进程加载) | `<usbmagic代码>/usbmagic/libusbmagic_ctrl` | — |
| libusbmagic_redir  | libusbmagic_redir.dll | VDI5.9.8及以上版本支持，USB重定向库(客户端加载) | `<usbmagic代码>/usbmagic/libusbmagic_redir` | — |
| libusbmagic_common  | libusbmagic_common.dll | VDI5.9.8及以上版本支持，usb映射公共模块，通用代码、跨平台封装 | `<usbmagic代码>/usbmagic/libusbmagic_common` | — |
| usbmagicd  | sdxc_usbmagicd.exe | VDI5.9.8及以上版本支持，USB映射管理服务程序 | `<usbmagic代码>/usbmagic/usbmagicd` | usbmagicd.log |
| SfSso | SfSso.dll | pc一体化组件，单点登录 SSO 库(SfSso)，通过 GINA/Credential Provider方实现 VDI 登录会话的 SSO 集成，注册 Sangforsslvdi 用户、禁用相关系统组策略、 自动登录操作系统（详见 client-platform-pc-integrated.md） | `<终端代码路径>/x86/SfSso` | - |
| SfVDRegFltr | SfVDRegFltr.sys | pc一体化组件，注册表微过滤内核驱动，基于 minifilter(RegFlt.c)对注册表访问进行过滤，开机的时候过滤winlogon查询注册表 \\REGISTRY\\MACHINE\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon\\USerInit 为 SfShellAgent,禁止启动explorer进程并拦截任务管理器进程的启动 | <终端代码路径>/x86/Drivers/FltDrv/SfVDRegFltr | - |
| SfShellAgent | SfShellAgent.exe | pc一体化组件，替换系统的explorer进程，启动并监控 nw.exe ，sangforcsclient等进程)（详见 client-platform-pc-integrated.md） | <终端代码路径>/x86/SfShellAgent | - |


## 功能列表

### vRemoteApp/vRemoteAppClient 模块功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 蓝牙状态获取 | BluetoothDeviceManager | 查询当前蓝牙开关状态（开/关/错误） | WinRT API |
| 蓝牙状态设置 | BluetoothDeviceManager | 开启或关闭蓝牙适配器 | WinRT API |
| 已配对设备枚举 | BluetoothDeviceManager | 枚举已配对的蓝牙经典设备和低功耗（LE）设备 | WinRT API |
| 未配对设备扫描 | BluetoothDeviceManager | 扫描发现周围未配对的蓝牙设备（经典+LE） | Bluetooth LE Advertisement API |
| 蓝牙设备连接 | BluetoothDeviceManager | 连接指定的蓝牙设备（支持已配对和未配对两种方式） | WinRT API |
| 蓝牙设备断开 | BluetoothDeviceManager | 断开与指定蓝牙设备的连接 | Win32 Bluetooth API |
| 蓝牙设备移除 | BluetoothDeviceManager | 移除（取消配对）指定的蓝牙设备 | Win32 Bluetooth API |
| 蓝牙PIN码交互 | BluetoothDeviceManager | 向 UI 发送蓝牙配对 PIN 码 | 无 |
| 蓝牙线程池任务调度 | BluetoothDeviceManager | 使用 5 线程的线程池异步执行蓝牙操作，避免阻塞 UI | 无 |
| 蓝牙状态轮询 | BluetoothDeviceManager | 后台线程每秒轮询蓝牙状态变化并通知 UI | 无 |
| 蓝牙异常崩溃 Dump | BluetoothDeviceManager | 捕获未处理异常并生成 MiniDump 文件到 %AppData% 目录 | dbghelp.dll |
| 任务栏标签创建 | SBCTaskbar | 在本地任务栏中为远程应用创建对应的标签按钮 | SBCSession |
| 任务栏标签删除 | SBCTaskbar | 远程应用关闭时删除对应的任务栏标签 | 无 |
| 任务栏图标/标题更新 | SBCTaskbar | 更新远程应用在任务栏上的图标和标题文字 | 无 |
| 任务栏窗口闪烁 | SBCTaskbar | 远程应用需要用户注意时闪烁对应的任务栏标签 | 无 |
| 窗口Z序管理 | SBCTaskbar | 管理远程应用窗口在任务栏的前后顺序 | 无 |
| 任务栏预览禁用 | SBCTaskbar | 禁用任务栏缩略图预览功能 | 无 |
| 屏幕录制标记 | SBCTaskbar | 为任务栏标签设置/获取屏幕录制 ID | 无 |
| Socket通信客户端 | SBCTaskbar | 通过 TCP Socket 与 SBC Session 通信，收发 TaskbarCommand 消息 | evpp 库、libevent |
| 工作区更新 | SBCTaskbar | 响应显示器变化更新远程应用的工作区域 | 无 |
| SBCTaskbar 异常 Dump | SBCTaskbar | 捕获 SIGABRT 和未处理异常，写入 minidump 到 %TEMP% 目录 | dbghelp.dll, Werapi.dll |
| 窗口消息钩子设置 | SfRemoteAppClientHook | 安装 WH_CALLWNDPROCRET 钩子，监控窗口激活消息并通知客户端 | 无 |
| 窗口消息钩子移除 | SfRemoteAppClientHook | 卸载窗口消息钩子 | 无 |
| 键盘低级钩子设置 | SfRemoteAppClientHook | 安装 WH_KEYBOARD_LL 钩子，拦截 Win 键/Tab/Esc/Alt 键并转发到 Session | 无 |
| 键盘钩子移除 | SfRemoteAppClientHook | 卸载键盘钩子 | 无 |
| 键盘钩子标志控制 | SfRemoteAppClientHook | 设置是否启用键盘过滤的标志 | 无 |
| 本地打印机名称查询 | SfRemoteAppClientHook | 从注册表查询用户设置的本地打印机名称 | WinSpool.lib |
| 本地打印机名称设置 | SfRemoteAppClientHook | 将选择的打印机名称保存到注册表 | 无 |
| 本地打印机名称获取 | SfRemoteAppClientHook | 获取本地打印机名称（弹出选择对话框让用户选择） | WinSpool.lib |
| PDF文件名生成 | SfRemoteAppClientHook | 根据 JobId 和文档名生成 PDF 文件路径 | 无 |
| 打印机存在性检查 | SfRemoteAppClientHook | 根据打印机名称判断打印机是否存在于系统中 | WinSpool.lib |
| 打印机 DevMode 保存 | SfRemoteAppClientHook | 将打印机设备模式设置保存到共享内存映射文件 | 无 |
| 打印机 DevMode 移除 | SfRemoteAppClientHook | 删除打印机设备模式的共享内存映射文件 | 无 |
| NGS 通道初始化与管理 | SRAPSession | 初始化 NGS 虚拟通道，管理连接/断开/重连/退出等状态 | libsrapc, ngs2 |
| Shell 消息读取通道 | SRAPSession | 接收来自 Shell（远程桌面代理）的通道消息 | ngs2 |
| Shell 消息写入通道 | SRAPSession | 向 Shell 发送通道消息 | ngs2 |
| 打印消息通道 | SRAPSession | 接收来自远程桌面的打印任务数据 | ngs2 |
| 登录消息通道 | SRAPSession | 接收/发送登录凭证相关消息 | ngs2 |
| 远程应用窗口管理 | SRAPSession | 管理远程应用的虚拟窗口（创建、销毁、移动、Z序、标题、图标等） | SfRemoteAppClientHook |
| 远程应用启动/停止 | SRAPSession | 启动和停止指定的远程应用程序 | 无 |
| 心跳保活 | SRAPSession | 定时向 Shell 发送心跳包，检测连接状态 | 无 |
| 虚拟打印管理 | SRAPSession | 管理虚拟打印机任务，包括 PDF 文件传输、打印选项设置、打印作业状态跟踪 | libsrapc |
| 打印任务对象管理 | SRAPSession | 封装单个打印任务的远程 JobId、本地 JobId、文件名、DevMode 等信息 | 无 |
| PDF 打印数据传输 | SRAPSession | 接收分段的 PDF 打印数据，拼接写入本地文件 | 无 |
| 打印选项对话框 | SRAPSession | 弹出打印选项设置对话框，处理用户选择的打印参数 | 无 |
| 输入法状态同步 | SRAPSession | 同步本地输入法状态到远程桌面（IME Compos/Context Change） | 无 |
| 本地键盘钩子 | SRAPSession | 安装低层键盘钩子，拦截系统键（Win 键等） | 无 |
| mstscax API 钩子 | SRAPSession | 对 MSTSCAX（微软 RDP ActiveX 控件）进行 API 钩子 | 无 |
| 断线重连对话框 | SRAPSession | 连接断开时显示重连提示对话框 | 无 |
| 分辨率管理 | SRAPSession | 管理多显示器分辨率和屏幕位置 | 无 |
| 会话配置管理 | SRAPSession | 管理会话参数（磁盘映射、剪贴板、打印机、串口、输入法等） | 无 |
| 密码解密 | SRAPSession | 使用 AES-256-CBC + hex 编码解密用户凭证 | 无 |
| USB/摄像头重定向通道 | libredirect2 | 提供摄像头和 USB 设备的重定向初始化、通道管理（添加/删除通道）、数据收发回调注册等功能 | ngs2 |
| 宿主进程初始化 | SfRemoteAppClientHost | 创建宿主窗口，设置安全桌面，查找客户端窗口并建立连接 | 无 |
| 窗口钩子安装/卸载 | SfRemoteAppClientHost | 动态加载 SfRemoteAppClientHook.dll 并调用 SetHooks/RemoveHooks | SfRemoteAppClientHook |
| 客户端配置持久化 | SfRemoteAppClientHost | 将远程应用设置（设备重定向、颜色深度、音频模式、壁纸、打印机等）保存到注册表 | 无 |
| 客户端进程监控 | SfRemoteAppClientHost | 定时器监控 RemoteAppClient 进程是否存活，退出时自动退出宿主 | 无 |
| 高对比度设置管理 | SfRemoteAppClientHost | 在启动时关闭/恢复 Windows 高对比度辅助功能（CUAS） | 无 |
| USB 设备禁用/启用 | SfRemoteAppClientHost | 根据 VID/PID 查找 USB 设备并执行禁用/启用操作（设备重启） | Setupapi.lib |
| 进程终止 | SfRemoteAppClientHost | 根据 PID 终止指定进程 | 无 |
| 安全桌面支持 | SfRemoteAppClientHost | 支持在安全桌面（Secure Desktop）中运行宿主进程 | 无 |
| SRAP 客户端 COM 对象 | libsrapc | 实现 ISrapClient COM 接口，提供 Connect/Disconnect/Reconnect/Initialize 等核心方法 | ngs2 |
| 高级设置 COM 对象 | libsrapc | 实现 ISrapAdvanceSettings COM 接口，配置剪贴板、磁盘、声音重定向、SRAP 压缩/缓存/流合并等 | 无 |
| 扩展设置 COM 对象 | libsrapc | 实现 ISrapExtSettings COM 接口，配置桌面边框、断开时关闭、关闭确认等 UI 行为 | 无 |
| NGS 协议栈集成 | libsrapc | 集成 NGS（Next Generation Protocol）协议栈，管理与服务器的连接/断开/错误处理 | ngs2 |
| 图形渲染引擎 | libsrapc | 管理远程桌面图形的内存渲染、表面管理、事件/定时器渲染、刷新频率统计 | 无 |
| 输入处理 | libsrapc | 处理键盘和鼠标输入，安装低层钩子，通过 NGS 接口将输入事件发送到服务器 | 无 |
| 插件系统 | libsrapc | 加载和管理扩展插件 DLL，管理插件线程生命周期（剪贴板、磁盘、打印机等插件） | 无 |
| 线程管理 | libsrapc | 管理 UI 线程、NGS 线程、位图线程的创建、同步和销毁 | 无 |
| 全局上下文管理 | libsrapc | 管理 SRAP 会话的全局上下文，包含连接配置、扩展配置、VDC代理配置、UI 上下文、NGS 上下文等 | 无 |
| NGS 日志 Dump | libsrapc | 注册并获取 NGS 协议栈的绘制和调试信息 | ngs2 |
| SRAP UI 主窗口 | libsrapc | 创建和管理 SRAP 桌面主窗口，处理窗口消息循环，注册/注销窗口类 | 无 |
| VDI导航栏 UI | SangforGNavBar | 提供 VDI 安全桌面的导航栏窗口界面 | WTL, Common |
| AC 认证后端 | SangforGNavBar | 实现 AC（Access Control）安全桌面认证逻辑 | Common |
| SSL 后端通信 | SangforGNavBar | 实现VDC后端通信逻辑 | Common, SSLConnect |
| 默认后端 | SangforGNavBar | 提供默认的后端处理逻辑 | Common |
| 按键锁定/解锁 | SangforGNavBar | 支持锁定和解锁远程桌面按键 | 无 |
| VSP 窗口化 | SangforGNavBar | 支持 VSP（虚拟安全桌面）窗口化/恢复 | 无 |
| 资源管理器 | SangforGNavBar | 管理 UI 资源（图片加载、缓存等） | Common |
| 摄像头驱动安装 | cameraDriver | 安装 USB 摄像头内核驱动（控制台工具） | 无 |
| 驱动安装向导 | CameraDriverSetUp | 提供摄像头驱动安装的图形化向导界面 | MFC |
| 摄像头测试工具 | CameraTool | 摄像头功能测试验证工具 | MFC, DirectShow |
| DirectShow 基类 | baseclasses | DirectShow filter 开发所需的基类库 | DirectShow SDK |
| USB 摄像头重定向 | libusbredir2 (SfRemoteAPPCamera) | 实现 USB 摄像头数据重定向通道（USB/IP 协议） | libusbman, libsgax, libredirect2 |
| 摄像头图像处理 | libusbredir2 (SfRemoteAPPCamera) | 摄像头图像编解码（x264/JPEG）处理 | libsgax (ffmpeg) |
| 摄像头配置管理 | cameraDriver | 管理 USB 驱动 inf 文件和设备配置 | 无 |
| RDP 会话管理 | SfRemoteAppSession | 管理远程桌面 RDP 会话的创建、连接和断开 | librdpdr, librdpclip, librdpsnd, librdpgfx |
| 通道消息同步 | SfRemoteAppSession | 处理 MSTSC 虚拟通道消息的同步和路由 | RemoteAppCommon |
| 输入法映射 | SfRemoteAppSession | 本地输入法状态与远程桌面输入法映射 | Msctf, TfLangBar |
| 打印机重定向 | SfRemoteAppSession | 管理远程打印任务的重定向 | PdfPrintJob, PrintJob, VirtualPrintMan |
| 心跳检测 | SfRemoteAppSession | 会话心跳保活检测线程 | 无 |
| 本地 API Hook | SfRemoteAppSession | 注入远程桌面进程的 API 钩子 | InprocApiHook, LocalHooker |
| 导航栏等待 | SfRemoteAppSession | 等待导航栏就绪的线程管理 | WaitNavBarThread |
| 客户端等待 | SfRemoteAppSession | 等待客户端连接的线程管理 | WaitClientThread |
| RDP IO 窗口代理 | SfRemoteAppSession | RDP 输入输出窗口消息代理转发 | RdpIoWndProxy |
| 重连对话框 | SfRemoteAppSession | 网络断开时的重连提示对话框 | RemoteAppSessionDlg |
| 远程应用管理器 | SfRemoteAppSession | 远程应用进程的启动和管理 | RemoteAppMan |
| 音频输入捕获 | libaudin | 本地麦克风音频输入捕获并重定向到远程桌面 | WASAPI, librdpsnd |
| 双流数据处理 | libdualstream | 处理远程桌面的双通道数据流（视频+控制） | 无 |
| 视频解码混合 | libmix | 视频帧解码、混合渲染（软件/硬件解码） | libsgax (ffmpeg), DirectX |
| H.264 混合处理 | libmix264 | H.264 视频流解码和混合渲染 | libmix, libsgax |
| 剪贴板重定向(RDP) | librdpclip | RDP 协议剪贴板文本/文件双向同步 | RDP 虚拟通道 |
| 磁盘设备重定向(RDP) | librdpdr | RDP 协议本地磁盘/目录映射到远程桌面 | RDP 虚拟通道 |
| 图形加速(RDP) | librdpgfx | RDP 协议 GPU 图形加速（H.264 编码） | RemoteFX, libmix264 |
| 音频输出重定向(RDP) | librdpsnd | RDP 协议远程音频播放到本地设备 | WASAPI |
| 剪贴板重定向(SPICE) | librvlclip | SPICE 协议剪贴板双向同步 | SPICE 虚拟通道 |
| 磁盘重定向(SPICE) | librvldisk | SPICE 协议 USB 存储/磁盘映射 | SPICE, libxdeskdvc |
| 设备重定向(SPICE) | librvldr | SPICE 协议通用设备重定向管理 | SPICE, librvlclip |
| 消息钩子 | librvlhook | 本地键盘/鼠标消息钩子，捕获输入事件 | Windows Hook API |
| 多媒体重定向 | librvlmmr | SPICE 协议多媒体内容重定向播放 | SPICE, DirectShow |
| 并行端口重定向 | librvlpar | SPICE 协议 LPT 并行端口重定向 | SPICE |
| 虚拟打印机重定向 | librvlvprinter | SPICE 协议虚拟打印机（PDF/XPS 等）重定向 | SPICE, rvlprinter |
| 图形加速(SPICE) | libsgax | 基于 FFmpeg 的软/硬件编解码加速库 | FFmpeg, DirectX |
| USB 托盘管理 | libusbtray | USB 设备连接/断开的系统托盘状态图标 | libusbman |
| 虚拟桌面通道 | libxdeskdvc | VirtualBox HGCM 共享文件夹/剪贴板通道 | VirtualBox SDK, SPICE |
| SPICE 打印机驱动 | rvlprinter | SPICE 协议虚拟打印机驱动程序 | SPICE, WinSpool |
| USB 设备管理 | libusbman | USB 设备枚举、热插拔监控和管理 | WinUSB API |
| USB 重定向协议 | libusbredir | USB/IP 协议实现（usbredir 协议栈） | libusbman |
| USB 后台服务 | SangforUsbService | USB 重定向的 Windows 服务（权限提升） | libusbman, libusbredir |
| USB 签名辅助 | SangforXPSignHelper | USB 驱动数字签名辅助工具 | 无 |
| USB Hub 驱动 | sfusbhub | 虚拟 USB Hub 内核驱动 | Windows WDK |
| SPICE 协议会话 | SBCSession | SBC（Server-Based Computing）SPICE 协议会话管理 | SPICE 协议栈 |
| 显示渲染 | SBCSession | 远程桌面显示渲染（CEGUI/CxImage） | CEGUI, CxImage, pixman |
| 输入处理 | SBCSession | 键盘/鼠标输入捕获和发送 | Windows Hook |
| 音频播放 | SBCSession | 远程音频播放（CELT 编解码） | libcelt, libspeexdsp |
| USB 重定向 | SBCSession | USB 设备重定向支持（存储、ACC、NMSD） | libusbredir, usbredirnmsd, usbrediracc |
| 剪贴板同步 | SBCSession | 剪贴板文本双向同步 | librvlclip |
| 磁盘映射 | SBCSession | 本地磁盘/共享文件夹映射 | librvldisk |
| 打印机重定向 | SBCSession | 远程打印机任务重定向 | rvlprinter |
| 登录认证 | SBCSession | 远程桌面登录认证（SSO/域登录） | SDT, SDXN |
| 网络状态检测 | SBCSession | 网络连接状态监控和重连 | libevent |
| 双流显示 | SBCSession | 双流显示通道（Mix264 渲染） | libmix264 |
| 导航栏集成 | SBCSession | 与 SangforGNavBar 导航栏通信 | SangforGNavBar |
| 应用客户端主入口 | SfRemoteAppClient | 远程应用客户端程序入口和主窗口管理 | 所有模块 |
| 多会话管理 | SfRemoteAppClient | 管理多个远程应用会话的创建和切换 | MultiSessionMgr |
| 策略管理 | SfRemoteAppClient | 加载和管理远程桌面策略（XML 策略） | SDXPolicy, PolicyLog |
| 虚拟桌面策略 | SfRemoteAppClient | 管理虚拟桌面连接策略 | VirtualDesktopPolicy |
| USB 中心管理 | SfRemoteAppClient | USB 设备集中管理和策略控制 | USBCenterManage, libusbman |
| 打印机管理 | SfRemoteAppClient | 打印机状态监控和打印任务队列管理 | PrintJobManager, PrintQueueMonitor |
| 快捷方式管理 | SfRemoteAppClient | 远程应用快捷方式的创建和删除 | RappShortcutMgr |
| 网络记录 | SfRemoteAppClient | 网络连接记录和日志文件管理 | NetRecord |
| 音频设备通知 | SfRemoteAppClient | 音频设备热插拔事件通知处理 | AudioDevicesNotify |
| 蓝牙设备管理 | SfRemoteAppClient | 蓝牙设备重定向控制 | BDManagerControl |
| SVPN 同步 | SfRemoteAppClient | SSL VPN 连接状态同步 | SvpnSyncer |
| 应用追踪 | SfRemoteAppClient | 应用启动追踪和日志记录 | AppTracer |
| 代理认证 | SfRemoteAppClient | AD 域代理认证握手 | ad_proxy_shake |
| 安全密钥管理 | SfRemoteAppClient | 安全密钥加密/解密管理 | vdi_safe_key |
| 设置对话框 | SfRemoteAppClient | 远程应用设置配置界面 | RemoteAppSettingsDlg |
| 快照状态 | SfRemoteAppClient | 虚拟桌面快照状态管理 | SnapshotDlgs |
| SPICE 协议会话管理 | SfSpiceSession | SPICE 协议虚拟桌面会话进程（VDI 桌面入口） | SPICE 协议栈 |
| 虚拟桌面显示渲染 | SfSpiceSession | 远程桌面显示渲染（支持多显示器） | CEGUI, pixman, CxImage |
| 虚拟桌面输入处理 | SfSpiceSession | 键盘/鼠标/触摸输入事件处理 | Windows API |
| 虚拟桌面音频重定向 | SfSpiceSession | 远程音频输入输出（CELT 编解码） | libcelt, WASAPI |
| 虚拟桌面USB重定向 | SfSpiceSession | USB 设备重定向（存储、智能卡等） | libusbredir, libusbman |
| 虚拟桌面剪贴板同步 | SfSpiceSession | 剪贴板文本/文件双向同步 | librvlclip |
| 虚拟桌面磁盘映射 | SfSpiceSession | 本地磁盘/文件夹映射到远程桌面 | librvldisk, libxdeskdvc |
| 虚拟桌面打印机重定向 | SfSpiceSession | 远程打印机任务重定向 | rvlprinter |
| 智能卡重定向 | SfSpiceSession | 智能卡/USB-CCID 设备重定向 | usbrediracc |
| 大容量存储 | SfSpiceSession | USB 大容量存储设备重定向（NMSD） | usbredirnmsd |
| 虚拟桌面导航栏集成 | SfSpiceSession | 与 SangforGNavBar 导航栏通信集成 | SangforGNavBar |
| 虚拟桌面登录认证(RVL) | SfSpiceSession | 远程桌面 SSO/域登录认证 | SDT, SDXN, SSL |
| SDT 网络隧道 | SfSpiceSession | SDT 安全隧道协议支持 | libsdt |
| 音频设备管理 | SfSpiceSession | 音频设备热插拔检测和管理 | AudioDeviceManager |
| 多屏支持 | SfSpiceSession | 多显示器扩展显示支持 | SPICE multi-monitor |
| aTrust 认证集成 | AtrustLib | 集成 aTrust 同步 SDK 进行第三方身份认证 | AtrustLib (静态库) |
| AES 加解密 | DataCrypt | 提供 AES 加密/解密算法实现 | 无 |
| Base 数据加密 | DataCrypt | 基础数据加密/解密管理器 | 无 |
| MD5 哈希 | Encode | MD5 摘要算法 | 无 |
| RC4 加密/解密 | Encode | RC4 流加密算法 | 无 |
| SHA1 哈希 | Encode | SHA-1 摘要算法 | 无 |
| 文件下载辅助 | helper | 提供下载 URL 文件到本地目录的辅助功能 | 无 |
| 进程辅助管理 | helper | 进程创建、枚举、终止等辅助操作 | 无 |
| 注册表辅助操作 | helper | 注册表键值读写辅助 | 无 |
| UI 标签控件 | Interface | ATL 自定义标签控件 | 无 |
| UI 按钮扩展 | Interface | 按钮控件功能扩展 | 无 |
| UI 进度条扩展 | Interface | 进度条控件高级功能 | 无 |
| 日志客户端接口 | Logger | 日志采集客户端 API（DebugPrint/LogE/LogD 等） | 无 |
| 日志服务端接口 | Logger | 日志接收服务器接口（初始化/清理） | 无 |
| 进程挂起检测 | SecurityDesktop | 检测系统或指定进程是否处于暂停/挂起状态 | 无 |
| spdlog 日志库 | spdlog | 高性能异步日志库，支持多文件、循环写入、按大小/时间滚动 | spdlog(common) |
| sflog 日志适配层 | spdlog/common | 各模块的日志宏定义适配层（_SFLOG_CS_xxx_ 系列） | spdlog |
| sflog_base DLL 加载器 | spdlog/sflog_base | 动态加载 sflog_base.dll，提供日志实例 | spdlog(common) |
| SSL/TLS 安全通信 | SSLConnect | 基于 OpenSSL 的 SSL/TLS 加密通信能力封装 | OpenSSL, SSLConnect |
| HTTPS 可达性检查 | Util | 检测指定 HTTPS 服务器是否可以连通 | SSLConnect |
| 端口转发进程检测 | Util | 检测系统中是否存在端口转发进程 | 无 |
| 进程权限提升 | Util | SangforPromote 进程提权调用接口 | SangforPromote |
| 安全桌面命名规则 | Util | 安全桌面名称生成规则工具 | 无 |
| 字符串处理工具 | Util | 字符串编码转换、切割、格式化等通用工具 | 无 |
| 文件签名验证 | VarySign | 数字签名验证工具类 | 无 |
| 广告代理握手 | vdi-adproxy | VDI 广告代理握手协议处理 | 无 |
| HTTP 传输封装 | vdi-curl | 基于 libcurl 的 HTTP/HTTPS 请求封装，支持 SSL | OpenSSL, libcurl |
| TinyXML XML 解析 | XmlReader | XML 文档解析相关工具函数和字符串工具 | TinyXML |
| JSON 解析 | Common | cJSON 库，支持 JSON 构建和解析 | 无 |
| ZIP 压缩/解压 | Common | minizip 封装的 ZIP 文件压缩和解压 | 无 |
| 进程内存操作 | Common | 进程模块/服务的内存共享映射管理 | 无 |
| 网络公共函数 | Common | 网络连接检测、IP 地址获取、端口扫描等 | 无 |
| 语言国际化 | Common | 多语言支持（中文/英文） | 无 |
| 安全密钥管理 | Common | VDI 客户端密钥的存取与安全校验 | 无 |
| 远程桌面协议连接 | libfreerdp | 基于 FreeRDP 的远程桌面协议实现，提供 RDP 客户端核心能力 | winpr |
| 图形编解码 | libfreerdp | 远程桌面图形数据编解码（Bitmap、GDI、Codec） | winpr |
| 远程桌面加密 | libfreerdp | RDP 加密通信（TLS、NLA、CredSSP） | OpenSSL, winpr |
| 跨平台运行时 | winpr | 提供线程、同步、内存、文件、注册表、管道、DNS 等跨平台实现 | 无 |
| 证书生成工具 | makecert-cli | 自签名证书生成命令行工具 | winpr |
| 哈希计算工具 | hash-cli | 文件哈希值计算命令行工具 | winpr |
| L3VPN 隧道管理 | CSClientManagerPrj | VPN隧道建立、断开、重连管理 | SangforCore, SSLConnect |
| 代理认证 | CSClientManagerPrj | HTTP 代理认证对话框管理和认证流程 | SangforCore |
| 网络配置管理 | CSClientManagerPrj | 客户端网络配置读写和策略应用 | Common(Util) |
| 课程列表展示 | CourseManager | 课程桌面列表的展示与管理 | SangforCore |
| 计划调度 | CourseManager | 课程的预约、计划安排和自动调度 | SangforCore |
| 考试模式管理 | CourseManager | 考试环境锁定和恢复 | SangforCore |
| 远程启动 | CourseManager | 远程唤醒/启动课程桌面 | wake_on_lan |
| SVPN 同步 | CourseManager | SSL VPN 连接状态同步 | SvpnSyncer |
| 云桌面 WebSocket 代理 | ECAgent | 使用 WebSocket 与 Nginx 通信转发云桌面请求 | SSLConnect, vdi-curl |
| SSL 证书管理 | ECAgent | TLS/SSL 证书验证和双向认证 | NSS/NSPR, SSLConnect |
| XML 转 JSON | ECAgent | 配置数据的 XML 到 JSON 格式转换 | xml2json |
| 基础功能库 | ECBase | 各 EC 模块共享的基础功能接口（XML 解析、注册表、FTUsbKey 等） | Common, SangforCore |
| VDI 登录认证 | SangforCore | 用户登录认证，支持密码、证书、短信、Token、HID、USBKey、TOTP 多种方式 | SSLConnect |
| TCP 长连接管理 | SangforCore | 与 VDC 维持 TCP 长连接，心跳保活，数据包收发 | SSLConnect, vdi-adproxy |
| 安全桌面检测 | SangforCore | 客户端安全基线检查（进程、补丁、杀软、端口等） | SecurityDesktop |
| 日志收集压缩 | SangforCore | 收集 VDI 各模块日志并压缩上传给 VDC | zlib, 7z |
| 时间同步 | SangforCore | 与 VDC 时间同步（TimeQuery 协议） | SSLConnect |
| 文件分发管理 | SangforCore | 接收 VDC 下发的文件（壁纸、Agent、证书等） | 无 |
| RemoteApp 集成 | SangforCore | 远程应用发布会话管理 | Common |
| 网络状态监测 | SangforCore | 客户端网络连通性监测并上报 VDC | Common(NetCommon) |
| IE 代理处理 | SangforCore | 处理 IE 代理设置 | 无 |
| IE 选项管理 | SangforCore | IE 浏览器选项管理 | 无 |
| 流量统计 | SangforCore | 客户端网络流量统计和上报 | 无 |
| 流控管理 | SangforCore | 客户端流量控制策略 | 无 |
| WinSock LSP 备份 | SangforPromote | 备份 WinSock LSP（Protocol_Catalog9 / NameSpace_Catalog5） | 无 |
| 开机自启设置 | SangforPromote | 设置 VDI 客户端的开机自动启动注册表项 | 无 |
| 用户态提权操作 | SangforPromote | 以当前用户权限执行特定系统操作 | 无 |
| WinSock Catalog 恢复 | SangforPromoteService | 以 SYSTEM 权限恢复 WinSock LSP/NSP 配置 | 无 |
| 系统会话监听 | SangforPromoteService | 监听 WTS 会话（登录/注销/锁定/解锁）事件 | 无 |
| 任务栏图标服务 | SangforServiceClient | 系统托盘图标管理，右键菜单显示模块控制面板 | SangforCore |
| 模块生命周期管理 | SangforServiceClient | 各子模块（Core、ECAgent、VPN 等）的启动/停止控制 | SangforCore, ECAgent, CSClientManagerPrj |
| 日志转发服务 | SangforServiceClient | 日志文件转发服务，监听 Socket 端口转发日志 | Logger |
| HTP 协议集成 | SangforServiceClient | 触控板通信协议集成 | 无 |
| 多线路切换 | SangforServiceClient | 根据网络状况自动/手动切换接入线路 | SangforCore |
| 缓存清理 | SangforClearCache | 清理 VDI 客户端本地缓存 | 无 |
| 客户端自动更新 | SangforUpdate | 检测 VDC 更新版本，下载更新包并执行升级 | vdi-curl, sflog_base |
| 更新提示弹窗 | Tips | 向用户展示更新进度和提示信息 | SangforUpdate |
| COM 组件注册管理 | ComHelper | 辅助安装/卸载 COM 组件 | 无 |
| USB 虚拟通道通信 | SfUsbRedirector | 基于 RDP 虚拟通道的 USB 重定向通信 | FreeRDP(ngs2) |
| USB 协议处理 | SfUsbRedirector | USB 协议数据包的封装与解析 | 无 |
| USB 设备枚举 | SfUsbRedirector | 本地 USB 设备枚举与状态检测 | 无 |
| USB 设备事件监控 | SfUSBIsolater | 监控 USB 设备插拔事件并进行处理 | 无 |
| USB 隔离器 RPC 服务 | SfUSBIsolater | RPC 服务端，接收隔离器 API 请求 | RPC |
| USB 管道客户端 | SfUSBIsolater | USB 重定向管道客户端通信 | 无 |
| USB 事件队列处理 | SfUSBIsolater | USB 事件队列管理、线程池调度 | 无 |
| 智能卡影子服务 | SCardSvrShadow | 拦截 SCard API 调用，重定向智能卡请求到远程桌面 | 无 |
| CDROM 事件处理 | USBEventExtension | CDROM 类型 USB 设备的热插拔事件处理 | 无 |
| DISK 事件处理 | USBEventExtension | 磁盘/U 盘类 USB 设备的热插拔事件处理 | 无 |
| IMAGE 事件处理 | USBEventExtension | 图像类 (MTP) USB 设备的热插拔事件处理 | 无 |
| PRINTER 事件处理 | USBEventExtension | 打印机类 USB 设备的热插拔事件处理 | 无 |
| SCARD 事件处理 | USBEventExtension | 智能卡读卡器类 USB 设备的热插拔事件处理 | 无 |
| VIDEO 事件处理 | USBEventExtension | 摄像头类 USB 设备的热插拔事件处理 | 无 |
| VDI 客户端登录 | SangforCSClient | 用户登录界面，支持密码/证书/短信/Token/HID/TOTP/USBKey/图形码多种认证方式 | SangforCore, Common |
| 桌面列表/应用发布 | SangforCSClient | 远程桌面和应用资源的展示与启动 | SangforCore |
| 文件夹重定向 | SangforCSClient | 本地文件夹到远程桌面的映射 | SangforCore |
| 外设重定向管理 | SangforCSClient | USB、打印机、智能卡等外设重定向的开关控制 | SfUsbRedirector, SangforCore |
| 安全登录检测 | SangforCSClient | 客户端安全基线联动检测 | SangforCore(securityCheck) |
| 本地缓存管理 | SangforCSClient | 客户端本地缓存清理管理 | Common |

## 核心数据流

### 1. VDC连接建立流程

```
用户点击连接 → SangforCSClient::CSvpnFloatingWnd::OnResourceClick
    → CSLogonManager::Run (CSLogonManager.cpp:1065) → 启动模式分发:
        ├─ "BS" → BROWSER_START_VDICLIENT → 浏览器联动模式
        ├─ "ATRUST" → ATRUST_START_VDICLIENT → aTrust启动模式
        ├─ "EXTERNSSO" → EXTERN_LOGIN → 外部SSO模式
        ├─ 嵌套注册表=1 → NESTED_START_VDICLIENT → 嵌套SBC模式
        └─ 默认 → CS_MODE → 正常CS客户端模式
    → CWebSyner::SendRemoteAppRequest → 构造资源访问请求
    → SangforCoreAPI::InitSslVpn → 初始化SSL VPN隧道
    → SangforCore::Auth.cpp::ProxySSLHandshake → SSL握手建立加密通道
    → SangforCoreAPI::ConnectVDC → 连接VDC服务器获取虚拟机分配
    → VDC返回连接信息 (IP/端口/Ticket/协议类型)
    → SangforCSClient::CSLogonManager::DealConnectResult → 处理连接结果
    → SfRemoteAppClient::CRAppClientWnd::OnMsgExecApp (SfRemoteAppClient.cpp:2168) → 处理应用执行请求
        → CAppTracer → 跟踪应用启动生命周期
        → CRAppClientWnd::StartSession (line:4130) → 创建会话进程
            ├─ IsSpiceProto()=TRUE → 启动RVL_SESSION_MODULENAME (RVLSession.exe)
            ├─ SRAP模式 → 启动SRAPSession.exe/SRAPSession2.exe
            └─ SDX模式 → 启动SBCSession.exe
    → SangforServiceClient::启动SPICE/RVL连接 → 建立RVL协议通道
    → 客户端SfSpiceSession::Application::connect
        → RedClient (red_client.h:432): class RedClient: public RedChannel, public Platform::ClipboardListener
          继承链: RedPeer(socket I/O) → RedChannelBase(能力/链路) → RedChannel(消息循环/工作线程) → RedClient(主通道/Agent协议/通道管理)
        → RedClient::connect (red_client.h:451) → TCP连接到虚拟机SPICE端口
        → SPICE链路协商（加密/认证/版本）
        → RedClient::register_channel_factory (red_client.cpp:4669) → 注册通道工厂
            ├─ DisplayChannel::Factory()  (application.cpp:3539, audio_channels.h:32定义)
            │   class DisplayChannel: public RedChannel, public ScreenLayer (display_channel.h:162)
            │   关键方法: handle_stream_create/data (line:312/313), handle_frame_data_for_sdx (line:315)
            ├─ CursorChannel::Factory()   (application.cpp:3543)
            ├─ InputsChannel::Factory()   (application.cpp:3547, inputs_channel.h:42定义)
            │   class InputsChannel: public RedChannel, public KeyHandler, public MouseHandler
            │   关键方法: on_mouse_motion/down/up (line:47-49), on_key_down/up (line:50-51), on_mouse_position (line:56)
            ├─ PlaybackChannel::Factory() (application.cpp:3551, audio_channels.h:32定义)
            │   class PlaybackChannel: public RedChannel (audio_channels.h:32)
            │   关键方法: handle_mode/start/stop (line:44-48), handle_raw_data (line:49), handle_compressed_data (line:50)
            ├─ RecordChannel::Factory()   (application.cpp:3555, audio_channels.h:90定义)
            │   class RecordChannel: public RedChannel, private Platform::RecordClient (audio_channels.h:90)
            │   关键方法: handle_start/stop (line:103/104), push_frame (line:110)
            ├─ UsbRedirChannel::Factory() (application.cpp:3559)
            └─ SmartCardChannel::Factory() (application.cpp:3566)
        → H264DualStream::getInstance() → 初始化双流解码器 (red_client.cpp:878)
        → DvcManager::Init(RedClient*) (dvcManager.h:15, dvcManager.cpp:14) → 初始化DVC动态虚拟通道
          → DvcManager::DvcChannelInit (dvcManager.cpp:164) → ngs_dvc_manager_init() + NgsLoadPlugins()
        → VPN/SSLVPN隧道传输
          ├─ vpn.h: vpn_connect/vpn_write/vpn_read (line:71-80), vpn_make_data (line:82)
          ├─ sslvpn.h: sslvpn_connect (line:99), SpiceSslConnect (line:112), sslvpn_send/recv (line:141-157)
          └─ SDX-NET传输: create_sdxn_inst/destroy_sdxn_inst/setup_sdxn (red_client.h:910-917)
        → 连接选项链（重试策略）
          ├─ get_conn_ops_chain_default() (red_client.h:688)
          ├─ get_conn_ops_chain_direct() (red_client.h:700)
          ├─ get_conn_ops_chain_vdc_proxy() (red_client.h:710)
          └─ get_conn_ops_chain_ad_proxy() (red_client.h:724)
    → RVLService::vdservice.cpp::VDService::launch_agent → 启动RVLAgent
    → RVLAgent::vdagent.cpp::VDAgent::run (line:3125) → 初始化Agent主循环
        ├─ VDAgent::init_vio_serial (line:6794) → 初始化virtio-serial通道
        ├─ VDAgent::send_announce_capabilities (line:5950) → 协商Agent能力集
        ├─ VDAgent::request_client_resolutions (line:5601) → 请求客户端分辨率
        └─ VDAgent::request_user_policy_for_connect (line:11572) → 请求用户策略
    → SPICE/RVL各虚拟通道建立完成
```

**关键组件**:
- `SangforCSClient`: VDI客户端主程序，管理用户交互和VDC连接
- `CSLogonManager`: 主应用线程 (CSLogonManager.cpp:1065)，启动模式分发(BS/ATRUST/EXTERNSSO/CS/Nested)
- `SangforCore`: 核心通信库，处理SSL VPN隧道和认证协议
- `SangforServiceClient`: 服务客户端，管理SPICE/RVL连接生命周期
    → GlobalData主状态结构 (public.h:267)，服务标志/模块句柄/登录信息/同步对象
- `SfRemoteAppClient::CRAppClientWnd`: 远程应用客户端主窗口 (SfRemoteAppClient.h:126)，会话生命周期管理，SESSION_MAP跟踪活动会话
- `CAppTracer`: 应用启动追踪器 (AppTracer.h)，跟踪远程应用启动请求到完成的完整生命周期
- `SfSpiceSession::RedClient`: 客户端SPICE连接器 (red_client.h:432)，继承链 RedPeer→RedChannelBase→RedChannel→RedClient
- `SfSpiceSession::Application`: SPICE应用层，通道创建和连接管理 (application.h:176)
- `ChannelFactory模式`: 通道工厂注册 (red_client.h:139-148)，find_factory()+factory→construct()
- `DvcManager`: DVC动态虚拟通道管理器 (dvcManager.h:7, dvcManager.cpp:14)
- `VPN/SSLVPN`: 传输层隧道 (vpn.h:54, sslvpn.h:49)，SDX-NET现代传输 (red_client.h:910)
- `RVLService`: 虚拟机侧服务进程，管理RVLAgent启停
- `RVLAgent`: 虚拟机侧Agent，基于SPICE协议扩展的深信服桌面云代理

---

### 2. 用户登录认证流程

```
用户输入VDC地址 → SvpnAddressDlg::SubmitAddress
    → SvpnAddressDlg::SubmitAddressProc → 连接选路线程
    → SangforCoreAPI::SetVdcAddrInfo → 设置VDC地址
    → SangforCoreAPI::InitSslVpn → 初始化SSL VPN
    → SangforCore::Auth.cpp::ProxySSLHandshake → SSL握手
    → CSLogonManager::DealInitSslVpn → 处理初始化结果
    → SangforCoreAPI::GetBeforeLoginConfigEx → 获取预登录配置
    → SvpnLogonUIDlg::显示认证界面
    → 用户选择认证方式
        ├─ AuthPwdDlg::OnLogin → 用户名密码认证（RSA加密密码→LoginSslVpn）
        ├─ AuthCertDlg::OnLogin → 证书认证
        ├─ AuthTokenDlg → 动态令牌认证
        ├─ AuthSmsDlg → 短信验证码认证
        ├─ AuthTOTPDlg → TOTP认证
        ├─ AuthUsbKeyDlg::OnLogin → USB Key认证
        ├─ CAuthAtrust::OnLogin → aTrust认证
        ├─ CAuthNest::OnLogin → 嵌套登录
        ├─ CAuthUDM::OnLogin → UDM(aspace)登录
        └─ CAuthExtern::OnLogin → 外部认证
    → SangforCoreAPI::LoginSslVpn → 提交认证请求到VDC
        → 认证作业调度: CREATE_A_JOB(CJobAuth, 0, AUTH_XX, data, len, TRUE)
          → CSvpnJobManager双队列调度 (优先队列+普通队列, SvpnJobManager.h)
          → CJobAuth::Execute() (SvpnJob.cpp:1039) → SetCookies(IP/MAC/SN) → g_CoreApi.LoginSslVpn(authType, data, len, &needType, &note)
    → VDC返回认证结果 (LOGINRESULT枚举, CommonHeader.h:840)
        ├─ LoginSucess → ProcessLoginSuccessWorker (SvpnJob.cpp:1579)
        │   → GetSessionID(TWFID) → NotifyECAgentSessionChange → SetECAgentSharedSessionEx
        │   → StartSvpnService → PostLoginSuccess(打开浏览器服务页) → 显示托盘提示
        ├─ LoginNeedOtherAuth → ProcessNextAuth(needType, pszNote) (SvpnJob.cpp:1850)
        │   → AUTHTYPE→SvpnUIDspType映射 (SvpnJob.cpp:1717-1747):
        │     AUTH_PSW→DSP_USER_PASSWORD, AUTH_SMS→DSP_SMS, AUTH_TOTPTOKEN→DSP_TOTP_TOKEN
        │     AUTH_TOKEN→DSP_TOKEN, AUTH_RADIUS→DSP_RADIUS, AUTH_HID→DSP_HID
        │   → MSG_DSP_REQUEST → SvpnLogonUIDlg::ProcessDspRequest → 显示二次认证对话框
        └─ LOGIN_FAILED/LOGIN_TIMEOUT → 显示错误/超时信息
    → PWD_Strategy::ProcessPasswordPolicy → 处理密码策略
    → SangforCoreAPI::GetUserConfig → 获取用户配置
    → SangforCoreAPI::GetResourceList → 获取资源列表
    → SvpnLogonUIDlg::OnLoginSuccess → 登录成功，显示资源
```

**关键组件**:
- `SvpnAddressDlg`: 地址输入和连接选路
- `SvpnLogonUIDlg`: 登录UI管理，调度多种认证方式
- `AuthPwdDlg/AuthCertDlg/AuthSmsDlg`等: 各种认证方式的实现
- `SangforCoreAPI`: 核心API封装，调用SangforCore DLL
- `SangforCore::Auth.h`: 认证API头文件，定义15+种认证类型 (AUTH_PSW/CERT/SMS/TOKEN/UKEY/HID/DOMAIN_SSO/RADIUS/TOTP/ATRUST/EXTERN/UDM/NESTED)
- `CSvpnJobManager`: 双队列作业调度器 (SvpnJobManager.h)，优先队列+普通队列
- `CJobAuth`: 认证作业类 (SvpnJob.h/.cpp:1039)，调用g_CoreApi.LoginSslVpn()
- `CREATE_A_JOB宏`: 统一作业创建入口，支持优先级标记
- `PWD_Strategy`: 密码策略处理（过期提醒、强制修改等）

---

### 3. 用户注销流程

```
用户点击注销/超时注销 → CSvpnSysTray::OnUserLogout / CSvpnFloatingWnd::OnUserLogout
    → CREATE_A_JOB(CJobLogout, 0, 0, NULL, 0, TRUE) → 创建注销作业
    → CJobLogout::Execute() → g_CoreApi.LogoutSslVpn() → 调用核心库注销
    → CWebSyner::DoLogout → 构造注销请求
    → CWebSyner::DoLogoutVDC → 发送VDC注销消息
    → SangforCoreAPI::LogoutVDC → 断开VDC连接
    → 关闭RVL/SPICE连接
    → RVLAgent::VDAgent::cleanup (line:4375) → 虚拟机侧Agent清理
        ├─ 通知VDDisplay断开连接
        ├─ 停止GPU捕获线程
        ├─ 释放剪贴板监听
        ├─ 关闭virtio-serial通道
        └─ 停止Agent主循环
    → 释放VPN隧道
    → 清理客户端资源
        ├─ SetIEProxy(FALSE) → 关闭IE代理
        ├─ CloseMonitor → 关闭监控
        ├─ 清理Session/通知Web页面
        └─ 断开命名管道、关闭服务
    → 重置登录状态 → 返回登录界面
```

**关键组件**:
- `CSvpnSysTray`: 系统托盘注销入口
- `CJobLogout`: 注销作业类 (SvpnJob.h/.cpp)，调用g_CoreApi.LogoutSslVpn()
- `CWebSyner`: 浏览器协同，处理Web端注销和VDC注销
- `SangforCoreAPI::LogoutSslVpn/LogoutVDC`: 核心注销接口 (Auth.h:323/1047)
- `VDAgent::cleanup (line:4375)`: 虚拟机侧清理

---

### 4. 访问虚拟机（独显桌面）资源流程

```
用户点击桌面资源 → CSvpnFloatingWnd::OnResourceClick
    → CWebSyner::SendRemoteAppRequest → 发送资源访问请求
    → VDC分配虚拟机 → 返回连接信息（含GPU类型标识）
    → SangforServiceClient::建立RVL连接
    → 客户端SfSpiceSession::Application::connect → 建立SPICE通道
        → RedClient::register_channel_factory → 注册所有通道
        → H264DualStream::getInstance() → 初始化3D双流解码 (red_client.cpp:878)
    → RVLService::launch_agent → 启动RVLAgent
    → VDAgent::run (line:3125) → Agent初始化
        ├─ VDAgent::init_vio_serial (line:6794) → 初始化virtio-serial字符通道
        ├─ VDAgent::send_announce_capabilities(true) (line:5950) → 主动协商能力
        │   └─ 客户端回复announce_capabilities → VDAgent::handle_announce_capabilities
        │       ├─ 解析客户端支持的编码格式（MJPEG/GLZ/H264/YUV444/YUV420）
        │       ├─ 解析客户端SGAX能力（3D加速/软件渲染/无损/区域渲染/AMD支持）
        │       ├─ 解析客户端类型和版本
        │       └─ send_system_info() → 发送系统信息 (dispatch_message line:7163)
        ├─ VDAgent::request_client_resolutions (line:5601) → 请求客户端显示器配置
        │   └─ 客户端回复VD_AGENT_MONITORS_CONFIG → VDAgent::handle_mon_config (line:5699)
        │       ├─ DesktopLayout::set_displays → 设置虚拟机分辨率
        │       ├─ Is3DEnv → 检测GPU环境（NVIDIA/AMD）
        │       ├─ 独显(GPU Passthrough)：启动VDDisplayService
        │       │   ├─ VDDisplay → DDA截屏/NvFBC捕获 → H.264编码 → 发送
        │       │   └─ VDGAX::G2H/Titan3D → OpenGL Hook截屏
        │       └─ 集显(QXL)：SPICE原生显示通道 → GLZ/MJPEG编码
        └─ VDAgent::request_user_policy_for_connect (line:11572) → 获取用户策略
    → 客户端3D解码路径
        ├─ SgaxWrapper::get_instance() → SGAX 3D流解码 (screen.cpp:474)
        │   ├─ SgaxWrapper::is_sgax1() → SGAX1模式检测 (screen.cpp:640)
        │   ├─ SgaxWrapper::get_decoding_flag() → 解码标志 (screen.cpp:643)
        │   └─ SgaxWrapper::is_rendering() → 渲染状态 (screen.cpp:474)
        └─ MixWrapper::get_instance() → Mix264软解码 (screen.cpp:674)
            ├─ MixWrapper::is_use_mix() → 混合解码检测 (screen.cpp:674)
            └─ MixWrapper::restore_mix_image() → 图像恢复 (screen.cpp:675)
    → 显示通道建立完成 → 远程桌面画面传输开始
```

**关键组件**:
- `VDAgent (line:3125)`: 虚拟机侧Agent，管理连接初始化和能力协商
- `VDDisplay`: 3D显示服务，DDA/NvFBC/AMD DXGI+IDD截屏和H.264编码
- `VDGAX/G2H/Titan3D`: GPU加速截屏模块
- `DesktopLayout`: 桌面布局管理，多显示器分辨率设置
- `Is3DEnv`: GPU环境检测（NVIDIA GRID/AMD MxGPU）
- `SgaxWrapper`: 客户端SGAX 3D硬件加速解码 (screen.cpp:34)
- `MixWrapper`: 客户端Mix264软件解码 (screen.cpp:36)
- `H264DualStream`: 客户端双流管理 (red_client.cpp:878)

---

### 5. 音频播放流程

```
SPICE客户端接收音频数据 → SfSpiceSession::PlaybackChannel解码
    → PlaybackChannel::Factory() → 音频播放通道创建 (application.cpp:3551)
    → 音频PCM数据 → Windows音频API播放
    ---
    虚拟机侧（音频优化）:
    RVLAgent → PlaybackAudioCapture.cpp::CPlaybackCaptureImpl
    → CPlaybackCaptureImpl::Initialize (line:1882) → 初始化捕获器
    → CPlaybackCaptureImpl::Start (line:2075) → 启动捕获
    → CPlaybackCaptureImpl::InitLoopbackContex (line:609) → 初始化WASAPI Loopback
        ├─ IMMDeviceEnumerator::GetDefaultAudioEndpoint → 获取默认音频端点
        ├─ IAudioClient::Initialize → 初始化Audio Client（共享模式）
        ├─ IAudioClient::GetService(IAudioCaptureClient) → 获取捕获接口
        └─ IAudioCaptureClient::Start → 开始音频数据捕获循环
    → CPlaybackCaptureImpl::CaptureTheadProc (line:558) → 捕获线程主循环
    → CPlaybackCaptureImpl::CaptureAudio (line:345) → 音频数据采集
        ├─ IAudioCaptureClient::GetBuffer → 获取音频缓冲区
        ├─ CPlaybackCaptureImpl::AdjustFormatTo16Bits (line:266) → 格式转换（44100Hz/S16LE）
        ├─ 缓冲区管理（动态调整缓存大小，50ms-250ms）
        └─ IAudioCaptureClient::ReleaseBuffer → 释放缓冲区
    → 通过SPICE音频通道发送到客户端
    → VDAgent::AudioOptStart (dispatch_message line:7465) → 开始音频优化
    → VDAgent::AudioOptStop (line:2907) → 停止音频优化
```

**关键组件**:
- `SfSpiceSession::PlaybackChannel`: 客户端音频播放通道 (audio_channels.h:32, application.cpp:3551)
  - handle_mode/start/stop (line:44-48), handle_raw_data (line:49), handle_compressed_data (line:50)
- `CPlaybackCaptureImpl (line:1882)`: 音频回放捕获器（WASAPI Loopback模式）
- `CPlaybackCaptureImpl::InitLoopbackContex (line:609)`: WASAPI初始化
- `CPlaybackCaptureImpl::CaptureAudio (line:345)`: 音频采集核心
- `VDAgent::AudioOptStop (line:2907)`: 停止音频优化

---

### 6. 音频录音流程

```
客户端麦克风输入 → SfSpiceSession::RecordChannel
    → RecordChannel::Factory() → 录音通道创建 (application.cpp:3555)
    → RecordChannel::RecordChannel (record_channel.cpp:83) → 构造录音通道
    → RecordHandler → SPICE_MSG_RECORD处理 (record_channel.cpp:67)
    → SPICE协议将麦克风数据发送到虚拟机
    → 虚拟机SPICE服务端接收 → 音频输入通道处理
    → 写入虚拟机音频设备 → 应用程序获取录音数据
```

**关键组件**:
- `SfSpiceSession::RecordChannel`: 客户端麦克风录音通道 (audio_channels.h:90, record_channel.cpp:83)
  - handle_start/stop (line:103/104), push_frame (line:110), build_recorder (line:98)
- `RecordHandler (record_channel.cpp:67)`: 录音消息处理器
- `SPICE音频输入通道`: 麦克风数据传输通道

---

### 7. 音频录音(麦克风)流程

```
用户在客户端说话 → 客户端麦克风采集
    → SfSpiceSession::RecordChannel → 发送到虚拟机侧
    → RecordChannel::RecordChannel (record_channel.cpp:83) → 通道初始化
    → SPICE音频输入通道 → 发送到虚拟机侧
    → 虚拟机侧VDAgent接收麦克风数据
    → VDAgent::handle_camera_info_list (line:5119)（处理设备信息时关联音频设备）
    → 写入虚拟音频设备
    → 虚拟机内应用程序获取录音数据
    → CPlaybackCaptureImpl::OnCommandRecordHelp (line:1137) → 录音辅助
    → CPlaybackCaptureImpl::StartRecordHelp (line:1217) → 启动录音辅助
    → CPlaybackCaptureImpl::StopRecordHelp (line:1203) → 停止录音辅助
```

**关键组件**:
- `SfSpiceSession::RecordChannel`: 客户端麦克风数据传输 (record_channel.cpp:83)
- `VDAgent::handle_camera_info_list (line:5119)`: 处理客户端音频/视频设备信息
- `CPlaybackCaptureImpl::StartRecordHelp (line:1217)`: 录音辅助

---

### 8. 多显示器支持流程

```
客户端多显示器配置变更 → VD_AGENT_MONITORS_CONFIG消息
    → VDAgent::handle_mon_config (line:5699) → 处理显示器配置
        ├─ 解析mon_config->num_of_monitors → 客户端显示器数量
        ├─ 遍历每个显示器配置（位置/分辨率/色深）
        ├─ DesktopLayout::set_res → 设置每个显示器分辨率
        ├─ DesktopLayout::set_pos → 设置显示器位置（扩展模式）
        ├─ 单屏 → DesktopLayout::set_internal → 复制模式
        ├─ 双屏 → DesktopLayout::set_extend → 扩展模式
        ├─ set_win10_display_resolution → Win10任意分辨率设置
        ├─ set_display_resolution → 传统分辨率设置
        └─ DesktopLayout::set_displays → 应用所有显示器配置
    → 独显模式：VDDisplay检测分辨率变化 → 重新初始化截屏区域
    → 通知VDDisplay更新 → VDAgent::notify_display_change (dispatch_message line:7476)
    → 3D模式：VDAgent::notify_VDDisplay_start → 重启VDDisplay服务
    → 客户端侧：SfSpiceSession::screen.cpp → 多显示器窗口管理
        ├─ g_waterMarkMgr->UpdateWaterMarkById() → 更新各屏水印 (application.cpp:1309)
        └─ 多显示器缩放和布局
```

**关键组件**:
- `VDAgent::handle_mon_config (line:5699)`: 多显示器配置处理核心
- `DesktopLayout`: 桌面布局管理（分辨率/位置/模式）
- `VDDisplay`: 显示服务（3D环境下截屏区域更新）
- `VDAgent::notify_display_change (dispatch_message line:7476)`: 显示变更通知

---

### 9. 2D虚拟机画面处理流程

```
虚拟机画面更新 → QXL设备驱动截获
    → QXL命令（绘图/位块传输/填充等）入队
    → SPICE Server读取QXL命令
    → 编码选择
        ├─ GLZ编码 → 重复区域检测+LZ压缩（适合文本/2D桌面）
        ├─ MJPEG编码 → Motion JPEG（适合视频/动画）
        └─ Quic编码 → 快速图像压缩
    → SPICE显示通道发送编码后图像
    → 客户端SfSpiceSession::DisplayChannel接收
        → DisplayChannel::Factory() (application.cpp:3539)
        → DisplayChannel解码渲染
        → MixWrapper::is_use_mix() → 检查是否使用Mix264 (screen.cpp:674)
        → 非SGAX/Mix模式 → SPICE原生GLZ/MJPEG解码
    → 渲染到显示窗口
```

**关键组件**:
- `QXL驱动`: 虚拟GPU驱动，截获GDI/DirectDraw绘制命令
- `SPICE Server`: 编码和传输显示数据
- `SfSpiceSession::DisplayChannel`: 客户端显示通道 (application.cpp:3539)
- `MixWrapper`: 客户端混合解码 (screen.cpp:674)

---

### 10. 3D虚拟机画面处理流程

```
虚拟机3D应用渲染 → GPU帧缓冲区更新
    → VDDisplay启动截屏 → VDAgent::notify_VDDisplay_start
    → 截屏方式选择
        ├─ DDA (Desktop Duplication API, Win8+)
        │   └─ IDXGIOutputDuplication::AcquireNextFrame → 获取帧数据
        ├─ AMD DXGI + IDD驱动 → 共享纹理方式捕获传输
        ├─ NvFBC (NVIDIA Frame Buffer Capture, Win7 + VDGAX)
        │   └─ NvFBCLibrary → NvFBC捕获GPU帧缓冲
        └─ VDGAX/G2H/Titan3D → OpenGL Hook截屏 (Win7)
    → 编码参数配置 → VDAgent::change_capture_config
        ├─ ImageEncodeFormat3D: YUV420/YUV444
        ├─ HardwareCompress: 硬件编码开关
        ├─ AverageBitRate3D: 平均码率
        ├─ FrameRate3D: 帧率控制
        └─ ProfileLevel3D: H.264 Profile
    → H.264编码（NVENC/AMD VCE/软件编码）
    → SPICE显示通道发送编码流
    → VDAgent::notify_stream_config_changed → 编码配置变更通知
    → VDAgent::notify_force_idr_frame (dispatch_message line:7278) → 强制I帧请求
    → VDAgent::notify_VDDisplay_frame_control (dispatch_message line:7417) → 帧率控制
    → 客户端3D解码渲染
        ├─ RedClient::is_guest_support_sgax() → 检测SGAX支持 (screen.cpp:474)
        ├─ SgaxWrapper路径
        │   ├─ SgaxWrapper::is_sgax1() → SGAX1模式 (screen.cpp:640)
        │   ├─ SgaxWrapper::get_decoding_flag() → 解码标志 (screen.cpp:643)
        │   ├─ SgaxWrapper::get_draw_status() → 绘制状态 (screen.cpp:645/656)
        │   └─ SGAX硬件解码 + DXVA加速渲染
        ├─ MixWrapper路径
        │   ├─ MixWrapper::is_use_mix() → 混合解码 (screen.cpp:674)
        │   ├─ MixWrapper::restore_mix_image() → 图像恢复 (screen.cpp:675)
        │   └─ Mix264软件解码
        └─ H264DualStream双流路径
            ├─ H264DualStream::getInstance() → 双流实例 (red_client.cpp:878)
            ├─ H264DualStream::WhetherSupportDualStream() → 双流支持检测 (red_client.cpp:2087)
            ├─ RedClient::FixRefreshRate() → 双流帧率调整 (red_client.cpp:1788)
            └─ 主流(低延迟) + 辅流(高画质) 并行解码
```

**关键组件**:
- `VDDisplay`: 3D显示服务进程，管理截屏和编码
- `VDEncoder/NvCodec`: NVIDIA硬件编码（NVENC）
- `AMD DXGI + IDD驱动`: AMD共享纹理方案（Win8+），使用DXGI采集+IDD驱动传输
- `NvFBCLibrary`: NVIDIA帧缓冲捕获（仅Win7 + VDGAX场景）
- `VDGAX/G2H/Titan3D`: OpenGL Hook截屏（Win7）
- `VDAgent`: 编码配置管理和VDDisplay通信
- `SgaxWrapper`: 客户端SGAX 3D硬件解码 (screen.cpp:34/474)
- `MixWrapper`: 客户端Mix264软件解码 (screen.cpp:36/674)
- `H264DualStream`: 客户端双流管理 (red_client.cpp:878/2087)

---

### 11. 鼠标输入事件处理流程

```
客户端鼠标操作 → SfSpiceSession::InputsChannel捕获鼠标事件
    → InputsChannel::Factory() → 输入通道创建 (application.cpp:3547)
    → class InputsChannel: public RedChannel, public KeyHandler, public MouseHandler (inputs_channel.h:42)
    → InputsChannel::on_mouse_motion() (line:47) → 鼠标移动
    → InputsChannel::on_mouse_down/up() (line:48/49) → 鼠标按键
    → InputsChannel::on_mouse_position() (line:56) → 绝对位置(含display_id)
    → SPICE输入通道 → VD_AGENT_MOUSE_STATE消息
    → VDAgent::dispatch_message(VD_AGENT_MOUSE_STATE, line:7096)
    → VDAgent::handle_mouse_event (line:5261) → 处理鼠标状态
        ├─ 绝对坐标模式
        │   ├─ 计算虚拟机桌面坐标（client→guest坐标映射）
        │   └─ SetCursorPos → 设置鼠标位置
        ├─ 相对坐标模式（3D应用/游戏）
        │   ├─ RelativeMouse::SendRelativeInput → 发送相对移动
        │   └─ 驱动级鼠标（SangforVMice） → 直接注入驱动
        ├─ 按键事件
        │   └─ mouse_event/send_input → 注入鼠标点击/滚轮
        └─ 触控板事件
            ├─ VD_AGENT_TOUCH_CONTROL_BOARD消息 (dispatch_message line:7100)
            └─ handle_touch_pad_wheel_event → 处理触控板双指滑动
    → VDAgent::send_input → 执行输入注入
    → VDAgent::DelayedPositionSynchronization → 延迟位置同步
```

**关键组件**:
- `SfSpiceSession::InputsChannel`: 客户端输入通道 (application.cpp:3547)
- `VDAgent::handle_mouse_event (line:5261)`: 鼠标事件处理核心
- `RelativeMouse`: 相对鼠标模式（3D应用优化）
- `SangforVMice`: 驱动级虚拟鼠标设备
- `VDAgent::handle_touch_pad_wheel_event`: 触控板事件 (dispatch_message line:7100)

---

### 12. 键盘输入事件处理流程

```
客户端键盘操作 → SfSpiceSession::InputsChannel捕获键盘事件
    → InputsChannel::Factory() → 输入通道创建 (application.cpp:3547)
    → class InputsChannel: public RedChannel, public KeyHandler, public MouseHandler (inputs_channel.h:42)
    → InputsChannel::on_key_down/up() (line:50/51) → 键盘按下/释放
    → InputsChannel::on_focus_in/out() (line:52/53) → 焦点进入/离开
    → InputsChannel::send_modifiers_to_server() (line:57) → 发送修饰键状态
    → SPICE输入通道 → 键盘消息
    → VDAgent::input_desktop_message_loop → 输入桌面消息循环
        ├─ 关联当前输入桌面（OpenInputDesktop）
        ├─ 接收键盘事件
        ├─ 扫描码转换（客户端→Windows虚拟键码）
        └─ SendInput/keybd_event → 注入键盘事件
    → VDAgent::send_input → 执行键盘输入注入
    → 特殊键处理
        ├─ CAD (Ctrl+Alt+Del) → SAS窗口消息
        ├─ WinKey → 处理Windows键
        └─ IME相关 → VDIME输入法协同
```

**关键组件**:
- `SfSpiceSession::InputsChannel`: 客户端键盘输入通道 (application.cpp:3547)
- `VDAgent::input_desktop_message_loop`: 输入消息循环
- `VDAgent::send_input`: 输入注入执行
- `VDIME`: 输入法协同模块

---

### 13. 主通道业务数据流

```
VDAgent主通道通信架构:
    客户端 ←→ SPICE主通道 ←→ virtio-serial字符通道 ←→ VDAgent

数据流:
    客户端发送命令
    → SPICE Client写入VDAgent消息到virtio-serial
    → VDIChunk读取（ReadFileEx/DynamicChannelRead）
    → read_completion回调 → 消息解析
    → VDAgent::dispatch_message (line:7082) → 消息分发
        ├─ VD_AGENT_FOCUS_ACTIVATED_STATUS (line:7086) → handle_focus_changed()
        ├─ VD_AGENT_GET_LOCAL_DPI_SCALE (line:7090) → handle_local_sync_dpi_request()
        ├─ VD_AGENT_CAMERA_INFO_LIST (line:7093) → handle_camera_info_list()
        ├─ VD_AGENT_MOUSE_STATE (line:7096) → handle_mouse_event()
        ├─ VD_AGENT_TOUCH_CONTROL_BOARD (line:7100) → handle_touch_pad_wheel_event()
        ├─ VD_AGENT_MONITORS_CONFIG (line:7104) → handle_mon_config()
        ├─ VD_AGENT_CLIPBOARD (line:7144) → handle_clipboard()
        ├─ VD_AGENT_CLIPBOARD_GRAB (line:7147) → handle_clipboard_grab()
        ├─ VD_AGENT_CLIPBOARD_REQUEST (line:7150) → 剪贴板数据请求
        ├─ VD_AGENT_CLIPBOARD_RELEASE (line:7157) → handle_clipboard_release()
        ├─ VD_AGENT_DISPLAY_CONFIG (line:7160) → handle_display_config()
        ├─ VD_AGENT_ANNOUNCE_CAPABILITIES (line:7163) → handle_announce_capabilities() + send_system_info()
        ├─ VD_AGENT_VIRTUALPRINT (line:7175) → handle_virprint_info()
        ├─ VD_AGENT_CLIENT_INFO_V2 (line:7178) → handle_client_info_v2()
        ├─ VD_AGENT_VDESKTOP_SSO (line:7206) → SaveSsoInfo() + notify_sso_login()
        ├─ VD_AGENT_FILE_XFER_START/STATUS/DATA (line:7222-7230) → _file_xfer.dispatch()
        ├─ VD_AGENT_CLIENT_DISCONNECTED (line:7231) → set_control_event(CONTROL_STOP)
        ├─ VD_AGENT_CLIENT_CONNECTED (line:7236) → notify_display_channel_established()
        ├─ VD_AGENT_SERVER_RESOLUTIONS (line:7254) → save_support_resolution()
        ├─ VD_AGENT_VDESKTOP_SHUTDOWN (line:7265) → ShutdownSystem()
        ├─ VD_AGENT_PROXY_LOGIN (line:7271) → handle_proxy_auth()
        ├─ VD_AGENT_FORCE_IDR_FRAME (line:7278) → notify_force_idr_frame()
        ├─ VD_AGENT_CLIENT_TYPE (line:7285) → set_client_type()
        ├─ VD_AGENT_USER_POLICY (line:7299) → handle_user_policy()
        ├─ VD_AGENT_START_AUTIO_OPT (line:7465) → AudioOptStart()
        ├─ VD_AGENT_STOP_AUTIO_OPT (line:7469) → AudioOptStop()
        ├─ WINSBC_RC_TYPE (line:7330) → SetResourceType()
        ├─ WINSBC_WINDOW_OPEN_APP (line:7335) → HandleWinSBCOpenApp()
        ├─ WINSBC_VM_LOGOFF (line:7404) → LogOffSystem()
        └─ default (line:7486) → LOG_ERROR
    → VDAgent::write_message → 发送响应消息
    → 写入virtio-serial → SPICE传输到客户端
```

**关键组件**:
- `virtio-serial`: 虚拟串口设备，VDAgent通信通道
- `VDIChunk`: SPICE消息分帧格式
- `VDAgent::dispatch_message (line:7082)`: 消息分发核心，处理40+消息类型
- `VDAgent::write_message`: 消息发送

---

### 14. 通道建立流程

```
RVL/SPICE连接建立 → 客户端SfSpiceSession::RedClient发起SPICE连接
    → RedClient::connect → TCP连接到虚拟机SPICE端口
    → SPICE链路协商（加密/认证/版本）
    → 主通道建立（main channel）
    → RedClient::register_channel_factory → 注册通道工厂 (red_client.cpp:4669)
    → 通道协商和创建
        ├─ 显示通道（DisplayChannel）
        │   └─ DisplayChannel::Factory() (application.cpp:3539)
        │   └─ 图像数据传输通道（QXL命令流/编码帧）
        ├─ 输入通道（InputsChannel）
        │   └─ InputsChannel::Factory() (application.cpp:3547)
        │   └─ 鼠标/键盘输入通道
        ├─ 音频播放通道（PlaybackChannel）
        │   └─ PlaybackChannel::Factory() (application.cpp:3551)
        │   └─ 音频PCM数据通道（CELT/Opus压缩）
        ├─ 音频输入通道（RecordChannel）
        │   └─ RecordChannel::Factory() (application.cpp:3555)
        │   └─ 麦克风数据通道
        ├─ 光标通道（CursorChannel）
        │   └─ CursorChannel::Factory() (application.cpp:3543)
        │   └─ 鼠标光标形状/位置通道
        ├─ USB重定向通道（UsbRedirChannel）
        │   └─ UsbRedirChannel::Factory() (application.cpp:3559)
        │   └─ USB设备数据通道
        └─ 智能卡通道（SmartCardChannel）
            └─ SmartCardChannel::Factory() (application.cpp:3566)
            └─ 智能卡设备通道
    → DVC动态虚拟通道加载
        ├─ DvcManager::Init(RedClient*) (dvcManager.h:15, dvcManager.cpp:14)
        ├─ DvcManager::DvcChannelInit (dvcManager.cpp:164) → ngs_dvc_manager_init() + NgsLoadPlugins()
        ├─ NgsLoadPlugins() (plugin.cpp:313) → 主插件加载器，按配置加载DLL:
        │   ├─ librvldr.dll → 串口重定向 (NPT_RDPDR)
        │   ├─ libusbtray.dll → USB托盘 (NPT_USBTRAY)
        │   ├─ librvlclip.dll → 剪贴板 (NPT_RVLCLIP)
        │   ├─ librvlvprinter.dll → 虚拟打印机
        │   ├─ libxdeskdvc.dll → xdesk DVC工作站
        │   ├─ librvlmmr.dll → MMR多媒体重定向
        │   ├─ librvldisk.dll → 磁盘映射
        │   ├─ librvlpar.dll → 并口重定向
        │   └─ rvlprinter.dll → 网络打印机
        ├─ ngs_dvc_load_plugin() (plugin.cpp:137) → 单个DLL加载
        │   └─ LoadLibraryBySangforA() → GetProcAddress("dvc_plugin_init") → 调用入口
        ├─ DVC通道类型 (plugin.h:51)
        │   ├─ DVC_RDPGFX → RDP图形扩展
        │   └─ DVC_AUDIN → 音频输入
        ├─ DVC核心API (spice_dvc.h/spice_dvc.cpp)
        │   ├─ ngs_dvc_register_listener() → 注册DVC监听器
        │   ├─ ngs_dvc_unregister_listener() → 取消DVC监听器
        │   └─ ngs_dvc_remove_ins() → 移除DVC实例
        └─ NGS_MAX_DVC_LISTENER_NUM = 32 (spice_dvc.cpp:34)
    → 各DVC插件入口函数 (dvc_plugin_init)
        ├─ librvldr: dllmain.cpp:38
        ├─ librvlpar: dllmain.cpp:28
        ├─ librvlclip: dllmain.cpp:35
        ├─ librvlvprinter: ChannelLib.cpp:157
        ├─ librvlmmr: dllmain.cpp:21
        └─ rvlprinter: dllmain.cpp:31
    → VDAgent通过virtio-serial建立字符通道
    → 字符通道子通道
        ├─ VDAgent消息通道（默认端口）
        ├─ USB重定向子通道
        ├─ 文件传输子通道
        └─ 自定义虚拟通道（如SMPService/EduChannel）
    → 各通道初始化完成 → 数据传输开始
    ---
    备选会话通道:
    → SBCSession (SBC窗口化/RVL精简客户端)
        ├─ RedClient (red_client.h:93): class RedClient: public RedChannel
        ├─ 与SfSpiceSession RedClient相比缺少: 迁移支持/glz解码/pixmap缓存/光标通道/NetDetect/双流
        ├─ 包含: 通道创建/DVC管理/SDX-NET/水印/重连
        ├─ PlaybackChannel (audio_channels.h:33) / RecordChannel (audio_channels.h:93)
        ├─ DisplayChannel (display_channel.h:122): SetWaterMarkTime (line:168), set_clip_mode (line:166)
        ├─ InputsChannel (inputs_channel.h:26)
        └─ DvcManager (dvcManager.h:8) 含 CFlowCtrlMgr
    → SRAPSession (RDP/NGS远程应用会话)
        ├─ CRAppSessionModule (SfRemoteAppSession.h:14): class CRAppSessionModule: public CComModule
        ├─ CRemoteAppMan AppMan (line:37) → 远程应用管理器
        ├─ CVirtualPrintMan VPrintMan (line:39) → 虚拟打印管理器
        ├─ CNsgStaticChannel (ngs_channel.h:76) → NGS静态通道基类
        │   ├─ CShellMsgReadChannel (line:218) / CShellMsgWriteChannel (line:258)
        │   ├─ CPrintMsgReadChannel (line:302)
        │   ├─ CLogonMsgReadChannel (line:341) / CLogonMsgWriteChannel (line:384)
        │   └─ Init/UnInit/SendMessage (line:99/106/144)
```

**关键组件**:
- `SfSpiceSession::RedClient`: SPICE客户端连接管理 (red_client.h:432)
- `SPICE协议`: 显示/输入/音频/光标通道
- `DvcManager`: DVC动态虚拟通道管理 (dvcManager.h:7, dvcManager.cpp:14/164)
- `NgsLoadPlugins`: DVC插件加载器 (plugin.cpp:313)，9个插件DLL
- `ngs_dvc_load_plugin`: 单插件加载 (plugin.cpp:137)，LoadLibrary+dvc_plugin_init
- `DVC核心API`: ngs_dvc_register/unregister_listener, ngs_dvc_remove_ins (spice_dvc.h)
- `virtio-serial`: VDAgent通信通道
- `VDAgent::DynamicChannelRead`: 支持通道复用
- `SBCSession::RedClient`: SBC精简客户端 (red_client.h:93)
- `SRAPSession::CRAppSessionModule`: RDP远程应用会话 (SfRemoteAppSession.h:14)
- `CNsgStaticChannel`: NGS通道基类 (ngs_channel.h:76)

---

### 15. VDC代理业务数据流

```
VDC代理数据流架构:
    客户端 ←→ VDC/Controller ←→ 虚拟机VDAgent

    VDC通信路径(双路冗余):
        路径1: Virtio Serial隧道(主路径)
            → CVdcMsgHandler (VdcMsgHandler.h:47) extends CVdcLogicHandler
            → channel_api.h: DynamicChannelOpen/Read/Write/Close
            → 隧道协议 (TunnelProto.h):
              控制消息: CMSG_CONNECT_VDC, CMSG_GET_PACK, CMSG_CLOSE
              数据段: PROXY_CTRL_REQ/REP, PROXY_DATA
              数据块: VDIChunk + VDAgentMessage (line:138-154)
            → 状态机: TUNNEL_PROXY_CLOSED → TUNNEL_PROXY_ESTABLISHED → TUNNEL_PROXY_PROXY_CONNECTED → TUNNEL_PROXY_VDC_CONNECTED
            → CConnectTunnel线程 (ConnectTunnel.h:5) 异步建立隧道
        路径2: VPN Socket(备用路径)
            → CVpnMsgHandler (VpnMsgHandler.h:18) extends CVdcLogicHandler
            → ConnectVdiCtrl() (line:95) 建立异步连接
            → LoopBuffer收发缓冲

    VDC协议握手:
        → CVdcLogicHandler::SendClientHello (VdcLogicHandler.h:120) → AM_CLIENT_HELLO(VM ID/IP/rcserver版本)
        → CVdcLogicHandler::OnGetServerHello (VdcLogicHandler.cpp:2133) → AM_SERVER_HELLO(配置标志/心跳参数)
        → CVdcLogicHandler::SendClientOk (VdcLogicHandler.h:137) → 确认握手
        → 心跳: SendHeartBeat (line:199) 每15秒, OnGetHeartBeat (line:1478)

    VDC消息分发:
        → CVdcLogicHandler::DispatchVDIMsg (VdcLogicHandler.cpp:1548) → s_msgEntries[]静态分发表 (line:124-163)
        → 消息类型→成员函数指针映射: AMT_SERVER_HELLO→OnGetServerHello, AMT_JOIN_DOMAIN→OnGetJoinDomain等

业务数据流类型:
    1. 策略数据流
       VDC → 客户端 → VDAgent::request_user_policy_for_connect (line:11572)
       → VDAgent::handle_user_policy (dispatch_message line:7299)
       → ParseUserPolicy → 解析用户策略
       → 应用策略（USB策略/剪贴板策略/打印策略等）

    2. 能力协商数据流
       VDAgent → 客户端：VD_AGENT_ANNOUNCE_CAPABILITIES
       客户端 → VDAgent：announce_capabilities响应
       → VDAgent::handle_announce_capabilities (dispatch_message line:7163)
       → 协商编码格式/SGAX/浏览器重定向/焦点同步等能力

    3. 客户端信息数据流
       客户端 → VDAgent：VD_AGENT_CLIENT_INFO_V2 (dispatch_message line:7178)
       → VDAgent::handle_client_info_v2 → 处理客户端连接信息（IP/版本/协议/显示器配置）

    4. SBC(窗口化)数据流
       客户端 → VDAgent
       ├─ WINSBC_RC_TYPE (line:7330) → SetResourceType() → 资源类型
       ├─ WINSBC_WINDOW_OPEN_APP (line:7335) → HandleWinSBCOpenApp() → 窗口打开
       ├─ WINSBC_WINDOW_POSCHANGE_RECT (line:7340) → HandleWinSBCPosChangeApp() → 窗口位置
       ├─ WINSBC_WINDOW_OPEN_FILE (line:7345) → HandleWinSBCOpenFile() → 文件打开
       └─ WINSBC_WINDOW_ACTIVE (line:7388) → SBCActiveWnd() → 窗口激活

    5. 流量统计数据流
       VDAgent → VDOptApp → SangforCDOpti：查询客户端网络信息
       → VDAgent::send_client_info_to_sangforOpti (dispatch_message line:7439)
       → VDAgent::send_client_realtnetinfo_to_cdopti (dispatch_message line:7445)
```

**关键组件**:
- `VDAgent::dispatch_message (line:7082)`: 代理消息处理和策略执行
- `CVdcLogicHandler (VdcLogicHandler.h:50)`: VDC业务逻辑核心，s_msgEntries[]分发表，50+消息类型
- `CVdcMsgHandler (VdcMsgHandler.h:47)`: Virtio Serial隧道VDC通信(主路径)
- `CVpnMsgHandler (VpnMsgHandler.h:18)`: VPN Socket VDC通信(备用路径)
- `CConnectTunnel (ConnectTunnel.h:5)`: 异步隧道建立线程
- `TunnelProto.h`: 隧道协议定义(VDIChunk+VDAgentMessage/PROXY_CTRL/DATA)
- `channel_api.h`: Virtio Serial通道I/O API
- `ParseUserPolicy/handle_user_policy`: 用户策略解析
- `VDOptApp/SangforCDOpti`: 云桌面优化，流量统计
- `VDC Controller`: 策略下发和虚拟机管理
- `WinSBC消息系列 (line:7330-7404)`: SBC窗口化应用控制

---

### 16. 分辨率同步流程

```
客户端分辨率变更 → VD_AGENT_MONITORS_CONFIG消息
    → VDAgent::handle_mon_config (line:5699)
        ├─ 解析mon_config中每个显示器的width/height/depth
        ├─ 奇数宽度调整（避免GPU蓝屏，mon->width = width/2*2）
        ├─ 单屏设置：mode->set_res → set_win10_display_resolution
        ├─ 多屏设置：DesktopLayout::set_extend + set_pos
        ├─ Win8+/3D模式：SetDisplayConfig API（任意分辨率）
        └─ 传统模式：ChangeDisplaySettingsEx
    → DesktopLayout::set_displays → 应用分辨率
    → 独显3D模式
        ├─ DesktopLayout::SetSelfChange → 防止循环通知
        ├─ DesktopLayout::update_client_monitor_config → 更新配置
        ├─ VDAgent::notify_display_change (dispatch_message line:7476) → 通知VDDisplay
        └─ VDDisplay重新初始化截屏 → 按新分辨率编码
    → VDAgent::reply_max_resolution → 回复最大支持分辨率
    → VDAgent::save_support_resolution → 保存支持的分辨率列表
        ├─ VD_AGENT_SERVER_RESOLUTIONS (dispatch_message line:7254) → 主屏
        └─ VD_AGENT_SERVER_RESOLUTIONS_SECOND (dispatch_message line:7262) → 副屏
    → VDAgent::enum_display_settings → 枚举显示器设置
    → 客户端侧：DisplayChannel检测分辨率变更 → 重新调整窗口
```

**关键组件**:
- `VDAgent::handle_mon_config (line:5699)`: 分辨率配置处理核心
- `DesktopLayout`: 分辨率管理和应用
- `VDDisplay`: 3D环境下截屏区域更新
- `VDAgent::set_win10_display_resolution`: Win10任意分辨率
- `save_support_resolution`: 分辨率列表保存 (dispatch_message line:7254/7262)

---

### 17. DPI同步流程

```
客户端DPI变更 → VD_AGENT_GET_LOCAL_DPI_SCALE消息
    → VDAgent::dispatch_message(VD_AGENT_GET_LOCAL_DPI_SCALE, line:7090)
    → VDAgent::handle_local_sync_dpi_request (line:4936)
    → sync_dpi_setting.cpp::SyncDpiSetting类处理DPI同步
        ├─ SyncDpiSetting::Init (line:491) → 初始化（clientType/hardID/dpi值）
        ├─ SyncDpiSetting::SyncClientDpiEx (line:353) → 同步客户端DPI扩展
        ├─ SyncDpiSetting::SyncClientDpi (line:1193) → 同步客户端DPI
        ├─ SyncDpiSetting::SetDPiEx (line:1997) → 设置DPI扩展
        ├─ 解析客户端DPI缩放百分比
        ├─ 转换为Windows LogPixels值（DPI百分比×0.96）
        ├─ 获取用户SID和注册表路径
        │   ├─ SyncDpiSetting::GetCurrentSessionLogonUserSid (line:786)
        │   └─ SyncDpiSetting::GetCurrentSessionLogonUserToken (line:710)
        ├─ 写入用户DPI注册表
        │   ├─ HKEY_CURRENT_USER\Control Panel\Desktop\LogPixels
        │   ├─ HKEY_CURRENT_USER\Control Panel\Desktop\Win8DpiScaling
        │   └─ HKEY_CURRENT_USER\Control Panel\Desktop\WindowMetrics\AppliedDPI
        └─ 通知系统刷新DPI设置
            ├─ SyncDpiSetting::DoCheckExplorerReady (line:2042) → 等待Explorer就绪
            └─ SyncDpiSetting::CalculateFocusBorderSize (line:1143) → 计算焦点边框
    → 分辨率变更时同步DPI
        ├─ VDAgent::handle_mon_config (line:5699) → 设置VD_TIMER_CHECK_DPI定时器
        ├─ Win7: SyncDpiSetting::RequestSyncDpi (line:545) → 请求DPI同步
        └─ Win8+: VDAgent::sync_dpi_action → 直接DPI同步动作
    → VDAgent::handle_local_sync_dpi_request (line:4936) → 响应客户端DPI请求
    → SyncDpiSetting::SaveClientDpi (line:1164) → 保存客户端DPI
    → SyncDpiSetting::SaveVirtualDpi (line:1303) → 保存虚拟DPI
    → SyncDpiSetting::SyncSystenDefaultDpi (line:1617) → 同步系统默认DPI
    → 记录客户端硬件ID → 避免不同客户端DPI冲突
        └─ SyncDpiSetting::RemoveCurrentHardID (line:578) → 移除当前硬件ID
```

**关键组件**:
- `SyncDpiSetting::Init (line:491)`: DPI同步初始化
- `SyncDpiSetting::SyncClientDpi (line:1193)`: DPI同步核心实现
- `SyncDpiSetting::SetDPiEx (line:1997)`: DPI设置扩展
- `VDAgent::handle_local_sync_dpi_request (line:4936)`: DPI消息处理
- `VD_TIMER_CHECK_DPI`: DPI检查定时器
- `SyncDpiSetting::GetCurrentSessionLogonUserSid (line:786)`: 用户SID获取

---

### 18. 会话水印刷新流程

```
VDC下发水印策略 → 客户端接收水印配置
    → 水印参数（文字/位置/透明度/颜色/字体大小等）
    → 客户端SfSpiceSession水印模块
        ├─ WatermarkMgr::SetWaterMarkSettings (WatermarkMgr.h:18)
        │   └─ 设置水印配置（从VDC策略获取参数）
        ├─ WatermarkMgr::IsEnableWaterMark → 检查水印开关 (red_client.cpp:2638)
        ├─ WatermarkMgr::TryAttachWaterMarkLayer (WatermarkMgr.h:19)
        ├─ WatermarkMgr::UseWaterMarkScreenLayer → 检查屏幕层水印 (screen.cpp:2184)
        ├─ WatermarkMgr::ShowWaterMarkLayer → 显示水印层 (screen.cpp:2186)
        ├─ WatermarkMgr::UpdateWaterMarkById → 更新指定屏幕水印 (application.cpp:1309/2666)
        └─ WatermarkMgr::GetMainWaterMark → 获取主屏水印 (red_ui_frame.cpp:421)
    → WaterMark类 (WaterMark.h:114) → 水印绘制和刷新
        ├─ WaterMark::Create(HINSTANCE) (line:122) → 创建水印窗口
        ├─ WaterMark::InitWaterMarkInfo() (line:123) → 初始化水印信息
        ├─ WaterMark::UpdateWaterMark() (line:126) → 更新水印
        ├─ WaterMark::DelayUpdateWaterMark() (line:127) → 延迟更新
        ├─ WaterMark::DrawSingleWaterMark() (line:128) → 绘制单屏水印
        ├─ WaterMark::DrawMultiWaterMark() (line:129) → 绘制多屏水印
        ├─ WaterMark::DrawSimpleWaterMark() (line:130) → 绘制简单水印
        ├─ WaterMark::IsWaterMarkEnable() (line:155) → 水印开关检测
        ├─ WaterMark::SaveWaterMarkSettingInfo() (line:159) → 保存设置
        ├─ WaterMark::m_hWaterMark → 水印窗口句柄
        ├─ 水印窗口跟随导航栏位置 (red_ui_frame.cpp:426)
        └─ SetWindowPos → 调整水印位置
    → 水印绘制到显示画面上
    → 定时刷新水印（避免静态截图，REDRAW_TIME=1000ms）
    → 水印内容包含：用户名/IP/时间戳
    → 虚拟机侧：WinserverWaterMark.exe
        ├─ 命令行参数解析 /setting /typeface /font /tran /slope /color /content /username
        ├─ cmdLineParse() → 解析水印参数 (WinserverWaterMark.cpp:120)
        ├─ CalcWaterMarkSize() → 计算水印尺寸覆盖所有显示器 (WinserverWaterMark.cpp:430)
        ├─ EnumDisplayMonitors → 枚举显示器 (CalcWaterMarkSize)
        ├─ SetWindowPos(HWND_TOPMOST) → 保持置顶 (WinserverWaterMark.cpp:287)
        ├─ SetTimer(TID_TOPMOST, REDRAW_TIME) → 定时置顶 (WinserverWaterMark.cpp:298)
        ├─ SetLayeredWindowAttributes → 设置透明度 (WinserverWaterMark.cpp:274)
        └─ WM_UPDATESCREEN → 屏幕更新时重新计算尺寸 (WinserverWaterMark.cpp:388)
```

**关键组件**:
- `CWatermarkMgr`: 客户端水印管理器 (WatermarkMgr.h:11)
  - SetWaterMarkSettings (line:18), TryAttachWaterMarkLayer (line:19)
  - UpdateWaterMark (line:22), UpdateWaterMarkById (line:23)
  - ShowWaterMarkLayer (line:41), UpdateAddress (line:42), SetVDCTime (line:43)
- `WaterMark`: 客户端水印窗口类 (WaterMark.h:114)
  - Create (line:122), DrawSingle/Multi/SimpleWaterMark (line:128-130)
- `WinserverWaterMark.exe`: 虚拟机侧水印进程 (WinserverWaterMark.cpp)
- `VDC策略`: 水印配置下发
- `SBCSession水印`: SetWaterMarkTime (display_channel.h:168), WaterMarkInit (sdxd_wrapper.h:54)

---

### 19. 单点登录(SSO)流程

```
用户首次登录VDC成功 → SangforCSClient::PostLoginSuccess
    → 保存登录凭证到本地（加密存储，RC4密钥: g_rcEncryptKey）
    → SSO事件创建 → VD_SSO_LOGINED_EVENT ("Global\\SANGFOR_VDESKTOP_LOGINED_EVENT")
    → DealSSO.cpp::SSO处理模块
        ├─ LoginSSO → 执行SSO登录
        ├─ SetSSOConfig → 设置SSO配置
        ├─ SetBsSSOConfig → 设置业务系统SSO配置
        ├─ SetBsConfigEnd → 业务配置结束
        ├─ SetSSOConfigUB → UB版SSO配置
        ├─ SetTimeout → 设置超时
        └─ StopSSO → 停止SSO
    → 浏览器联动SSO
        ├─ CreateIEWithHandle → 创建IE浏览器窗口
        ├─ 自动填入登录凭证
        └─ DomainSSODlg → 域SSO对话框
    → 虚拟机侧SSO(Windows Credential Provider架构)
        ├─ CSSOCredentialFilter (SSOCredentialFilter.h:14)
        │   → ICredentialProviderFilter → 过滤其他凭据提供程序，强制SSO
        ├─ CSSOProvider (SSOProvider.h:10)
        │   → ICredentialProvider → 枚举凭据，管理自动登录
        │   → SetUsageScenario() → 确定凭据提供程序使用上下文
        │   → SetSerialization() → 接收VDC预序列化凭据
        ├─ CSSOCredential (SSOCredential.h:14)
        │   → ICredentialProviderCredential → 凭据序列化
        │   → GetSerialization() (line:120-124) → 序列化凭据给WinLogon
        │   → SetSelected() (line:68) → pbAutoLogon=TRUE启用自动登录
        │   → LoginWinSystem() (line:142-148) → Windows登录(domain/username/password)
        ├─ WM_VDSSO_USERLOGIN消息 (agentcomm.h:14) → VDsso DLL→RVLAgent通信
        ├─ VDAgent接收VD_AGENT_VDESKTOP_SSO消息 (dispatch_message line:7206)
        ├─ SaveSsoInfo() → 保存SSO信息
        ├─ notify_sso_login() → 通知SSO登录
        ├─ 读取本地保存的加密凭证
        ├─ RC4解密 → 获取用户名/密码
        └─ 自动登录Windows会话
    → WebSyner::DoLogout时清除SSO状态
```

**关键组件**:
- `DealSSO.cpp`: 客户端SSO核心处理
- `CSSOProvider (SSOProvider.h:10)`: Windows Credential Provider，ICredentialProvider接口
- `CSSOCredential (SSOCredential.h:14)`: ICredentialProviderCredential，凭据序列化和自动登录
- `CSSOCredentialFilter (SSOCredentialFilter.h:14)`: ICredentialProviderFilter，过滤其他凭据提供程序
- `DomainSSODlg`: 域SSO对话框
- `VDAgent::dispatch_message(VD_AGENT_VDESKTOP_SSO, line:7206)`: 虚拟机侧SSO事件处理
- `SaveSsoInfo/notify_sso_login`: SSO信息保存和通知
- `g_rcEncryptKey`: SSO凭证加密密钥
- `VD_UPM_SSO_EVENT`: UPM SSO同步事件

---

### 20. USB设备映射流程

```
客户端USB设备插入 → 客户端检测USB设备
    → USB设备策略过滤（VDC下发的USB策略）
    → SPICE USB重定向通道建立
        ├─ UsbRedirChannel::Factory() (application.cpp:3559)
        └─ usbredir协议 → USB请求数据包传输
    → 虚拟机侧USB接收
    → 驱动层映射
        ├─ USB设备枚举 → SetupDiGetClassDevs
        ├─ 设备VID/PID匹配策略
        ├─ 创建虚拟USB设备
        └─ 设备功能映射（存储/打印/智能卡等）
    → USB Key认证
        ├─ RVLAgent::vdProxyAuth::OnUsbKeyAuth
        ├─ VDAgent::handle_proxy_auth (dispatch_message line:7271) → 代理认证
        ├─ 读取USB Key证书
        └─ 完成认证流程
    → USB设备拔出
        ├─ 客户端检测设备移除
        └─ 清理虚拟机侧USB映射
```

**关键组件**:
- `SfSpiceSession::UsbRedirChannel`: 客户端USB重定向通道 (application.cpp:3559)
- `usbredir协议`: USB重定向协议
- `RVLAgent::vdProxyAuth::OnUsbKeyAuth`: USB Key认证
- `VDAgent::handle_proxy_auth (dispatch_message line:7271)`: 代理认证处理
- `DkeyDetect`: USB Key检测

---

### 21. 高拍仪(Camera)优化流程

```
高拍仪设备连接 → 客户端检测高拍仪设备
    → USB重定向通道 → 设备数据传输
    → VDAgent::dispatch_message(VD_AGENT_CAMERA_INFO_LIST, line:7093)
    → VDAgent::handle_camera_info_list (line:5119) → 处理摄像头/高拍仪信息
        ├─ 解析摄像头设备列表
        ├─ 获取摄像头编码配置
        │   ├─ ECodeFormat: H264/JPEG编码选择
        │   ├─ UseHard: 硬件编码开关
        │   ├─ FPS: 帧率
        │   └─ BitRate: 码率
        └─ 优化参数设置到注册表
    → 摄像头数据优化传输
        ├─ H.264编码 → 降低带宽（适合视频会议）
        ├─ JPEG编码 → 低延迟（适合文档拍摄）
        └─ 分辨率/帧率动态调整
    → VDC注册表配置路径: Software\Sangfor\VDI\SangforCSClient\CameraSetting\VDC
```

**关键组件**:
- `VDAgent::handle_camera_info_list (line:5119)`: 摄像头/高拍仪信息处理
- `VDC_REG_KEY_CAMERA_SETTING`: 摄像头配置注册表
- `ECodeFormat`: 编码格式选择（H264/JPEG）

---

### 22. 虚拟机关闭电源处理流程

```
VDC/用户发起关机 → VDAgent接收关机指令
    → CVdcLogicHandler::OnSystemShutdown (VdcLogicHandler.cpp:717)
        ├─ EWX_REBOOT标志 → 发送AMT_POWERRESTART到VDC (line:735)
        └─ 否则 → 发送AMT_POWEROFFING到VDC (line:739)
        → 设置VDS_DESKTOP_SHUTINGDOWN状态 (line:743)
        → SendSessionEvent(FALSE) → 通知VDC用户离线 (line:731)
    → CVDAgentModule::OnShutdown (VDAgent.cpp:574) → 调用OnSystemShutdown()
    → VDAgent::dispatch_message(VD_AGENT_VDESKTOP_SHUTDOWN, line:7265)
    → VDAgent::ShutdownSystem → 执行系统关机
    → VDAgent::LogOffSystem (line:4891) → 执行系统注销
        ├─ ExitWindowsEx(EWX_LOGOFF) → 注销当前用户
        └─ 或 ExitWindowsEx(EWX_SHUTDOWN) → 关闭系统
    → VDAgent::dispatch_message(WINSBC_VM_LOGOFF, line:7404)
    → RVLService::VDService::stop → 停止服务
    → VDAgent::cleanup (line:4375) → 清理Agent资源
    → VDC下发关机命令 → QEMU/Guest Agent执行ACPI关机
    → 虚拟机关闭
```

**关键组件**:
- `VDAgent::ShutdownSystem`: 虚拟机关机 (dispatch_message line:7265)
- `VDAgent::LogOffSystem (line:4891)`: 系统注销/关机
- `VDAgent::OnWTSSessionChange`: 会话变更检测
- `RVLService::stop`: 服务停止
- `VDAgent::cleanup (line:4375)`: Agent清理

---

### 23. 虚拟机重启电源处理流程

```
VDC/用户发起重启 → VDAgent接收重启指令
    → RVLService::VDService::set_control_event(VD_CONTROL_RESTART_AGENT)
    → VDAgent::cleanup (line:4375) → 清理Agent资源
        ├─ 通知VDDisplay断开
        ├─ 停止GPU线程
        ├─ 释放剪贴板监听
        └─ 关闭virtio-serial通道
    → VDC下发重启命令 → QEMU执行ACPI重启
    → 虚拟机重启
    → RVLService::VDService::restart_agent → 重启Agent
    → VDAgent::run (line:3125) → 重新初始化
```

**关键组件**:
- `RVLService::restart_agent`: Agent重启
- `VDAgent::cleanup (line:4375)`: Agent清理
- `VDAgent::run (line:3125)`: Agent重新初始化

---

### 24. 还原快照处理流程

```
VDC下发还原快照指令 → QEMU执行快照还原
    → 虚拟机状态回滚到快照点
    → 虚拟机可能重启
    → CAgentWorkerWnd::Initialize (AgentWorkerWnd.cpp:75)
        → ReadVMMode() (line:88-89) → 读取VM模式
        → VM_RECOVER_MODEL(还原模式) → 创建CHideDiskMgrThread处理隐藏磁盘配置 (line:91-98)
        → 隐藏磁盘管理: 处理跨快照还原的持久化存储
    → CVdcLogicHandler::OnGetServerHello (VdcLogicHandler.cpp:2192-2200)
        → SetVDesktopMode() → 设置虚拟桌面模式
    → RVLService::restart_agent → 重启Agent
    → VDAgent::run (line:3125) → 重新初始化
        ├─ send_announce_capabilities (line:5950) → 重新协商能力
        ├─ request_client_resolutions (line:5601) → 重新请求分辨率
        └─ request_user_policy_for_connect (line:11572) → 重新获取策略
    → VDInit模块执行初始化
        ├─ VDInit::pcs → 个人化配置设置
        ├─ VDInit::UnitBin → 单元初始化
        └─ 恢复快照前的系统配置
```

**关键组件**:
- `VDC/QEMU`: 快照管理
- `CAgentWorkerWnd::Initialize (AgentWorkerWnd.cpp:75)`: Agent初始化，ReadVMMode检测还原模式
- `CHideDiskMgrThread`: 隐藏磁盘管理线程，处理跨快照持久化存储
- `CVdcLogicHandler::OnGetServerHello (VdcLogicHandler.cpp:2192)`: 设置VDesktopMode
- `RVLService::restart_agent`: Agent重启
- `VDInit`: 虚拟机初始化
- `VDAgent::run (line:3125)`: Agent重新初始化入口

---

### 25. 网络探测处理流程

```
客户端网络状态变更 → 网络探测检测
    → SangforCore::网络探测接口
    → 检测VDC服务器连通性
    → 检测VPN隧道状态
    → 检测虚拟机网络连通性
        ├─ ping VDC服务器
        ├─ TCP端口检测
        └─ HTTP/HTTPS探测
    → 网络中断处理
        ├─ 客户端：显示断线提示 → 自动重连
        ├─ 虚拟机侧：VDAgent::ThreadKeepAlive → 保持连接心跳
        └─ 超时处理 → VDAgent::cleanup (line:4375) → 断开连接
    → 网络恢复处理
        ├─ 自动重连SPICE通道
        ├─ VDAgent::init_vio_serial (line:6794) → 重新初始化通道
        └─ 重新协商能力和分辨率
    → VDAgent::dispatch_message(VD_AGENT_CLIENT_DISCONNECTED, line:7231)
        └─ set_control_event(CONTROL_STOP) → 客户端断连时停止Agent
    → VDAgent::dispatch_message(VD_AGENT_BATTERY_STATUS, line:7473)
        └─ OnHandlePowerStatus() → 处理电池/电源状态
```

**关键组件**:
- `SangforCore`: 网络探测和连通性检测
- `VDAgent::ThreadKeepAlive`: 连接心跳保活
- `VDAgent::init_vio_serial (line:6794)`: 通道重连
- `VD_AGENT_CLIENT_DISCONNECTED (line:7231)`: 客户端断连处理

---

### 26. 浏览器联动登录流程

```
用户在VDC Web控制台操作 → 浏览器通过多种路径与客户端通信
    → 路径1: ECAgent HTTPS代理
        → ECAgent::web_agent::threadProc → 启动mongoose HTTP服务器
        → web_agent::ev_handler → 处理HTTP请求
        → web_agent::query_dispatch → 操作名路由到处理函数
        → ECBase::DeliverWebCmd → 转发到CSCM COM对象
        → ECBaseCommon::g_arrOPPairs[] (ECBaseCommon.cpp:45) → 操作映射表:
            DoConfigure/DoXmlConfigure/DoUDMConfigure/StartVdiClientAndAuth
            /AtrustCheckRelogin/CheckRelogin/Logout/LogoutVDC/UpdateControls/PeekBestIP
        → CCSClientManager COM → 执行实际操作(配置/登录/注销/更新等)
    → 路径2: CWebSyner Socket通信
        → CWebSyner监听端口5050 → 接收浏览器XML/JSON消息
        → 解析Web请求类型（登录/资源访问/注销/配置）
        → 验证Web会话Token
        → 执行对应操作
    → 路径3: DealSSO Socket SSO通信
        → DealSSO::RecvSSORequestThread (DealSSO.cpp:727) → 监听localhost:5052
        → 注册端口到注册表 CSCLIENT_SSO_LISTEN_PORT
        → "helloworld"握手协议
        → DealSSO (line:660) → g_SSOFunTalbe[]请求分发:
            SSOLOGIN→LoginSSO(加载SvpnComSSOClientWebW.dll)
            SETSSOCONFIG→SetSSOConfig(配置SSO信息/rcType/app路径)
            STOPSSO→StopSSO
            SETBSSSOCONFIG/SETBSCONFIGEND/SETSSOCONFIGUB→浏览器SSO配置
    → 浏览器联动登录
        ├─ DealSSO::CreateIEWithHandle → 创建IE窗口并注入SSO凭证
        ├─ DomainSSODlg → 域SSO配置
        └─ 自动提交登录表单
    → 浏览器资源访问
        ├─ CWebSyner::SendRemoteAppRequest → 发起资源访问
        └─ WebSyner::NotifyWebPageLogout → 通知Web页面注销
    → 命名管道通信(安全桌面)
        ├─ CCommunicateNamePipe → \\.\pipe\SangforDD2SDPipe (CommunicateNamePipe.h:24)
        ├─ 管道协议: CommDataHeader("CMNP"+命令+数据大小) + CPipeDataAnalyzer("PIPD"+类型化数据项)
        ├─ 单例模式: getInstance()
        ├─ 最大客户端: 63 (MAX_CLIENT), 缓冲区: 8KB (PIPE_BUFFSIZE)
        └─ OnClientConnected/OnCanRead/OnClientDisconnect回调
    → CSClientManagerPrj COM接口
        ├─ CCSClientManager COM类 (CSClientManager.h:278-682)
        │   → 浏览器BHO/JavaScript → ICSClientManager接口
        │   → 通信协议: COMANDCSMSG(40字节头"CMSC"+源/目模块名+长度+XML载荷)
        │   → 命令分发表: m_CmdFunTable/m_SetLocalInfoFunTable/m_ConfigureFunTable/m_QueryStateFunTable
        │   → 异步: AsyncExec()→ASyncExecTread, 同步: SyncExec()→SyncExecTread
        │   → SSL握手: HandShakeWithCSClient()/ProxySSLHandshake()/TryHandShakeWithVPN()
        │   → 安全检查: IsSafeCall()验证深信服签名和URL匹配
        └─ ClusterPath::GetBestIP → VDC集群最佳IP选择(32线程并发测速)
```

**关键组件**:
- `ECAgent::web_agent`: EC代理HTTPS服务器(mongoose)，浏览器→客户端转发 (web_agent.h/.cpp)
- `ECBase::ECBaseCommon`: EC基础库，操作映射表g_arrOPPairs[] (ECBaseCommon.cpp:45)
- `CWebSyner`: 浏览器协同核心，Socket监听端口5050 (WebSyner.h/.cpp)
- `DealSSO`: SSO Socket通信，监听localhost:5052 (DealSSO.cpp:727)，g_SSOFunTalbe请求分发
- `CCommunicateNamePipe`: 命名管道\\.\pipe\SangforDD2SDPipe，安全桌面IPC (CommunicateNamePipe.h:24)
- `CPipeDataAnalyzer`: 管道二进制序列化("PIPD"头+类型化数据项) (PipeDataAnalyzer.h/.cpp)
- `CCSClientManager`: COM桥接类(CSClientManager.h:278)，BHO/JS→本地客户端，COMANDCSMSG协议
- `ClusterPath::GetBestIP`: VDC集群最佳IP选择，32线程并发下载测速 (ClusterPath.h/.cpp)
- `DomainSSODlg`: 域SSO对话框

---

### 27. aspace(UDM)登录流程

```
aspace/UDM统一桌面管理 → CAuthUDM::OnAccessResouce (CAuthUDM.cpp:169)
    → 检查并发登录: g_bUDMLoginningVDC标志防止并发
        ├─ 同一Token: 直接SendRemoteAppRequest()
        └─ 不同Token: 先LogoutVDC当前连接
    → CAuthUDM::CheckAuthParam → 验证认证参数
        ├─ 检查AuthCode非空
        ├─ 检查AK（AccessKey）非空
        ├─ 检查AuthCode长度 ≤ MAX_AUTH_CODE
        └─ 检查AK长度 ≤ MAX_AK_LEN
    → GetLanIPAndWanIP(m_szAk) → 获取LAN/WAN IP (SangforCore::Auth.h:1010)
    → GetAuthCode → HTTP请求/por/get_auth_code.csp → 获取认证码(JSON: auth_code字段)
    → ConnectLanAndWan → 网络探测(LAN/WAN连通性)
    → SetVpnInfo → 设置VPN设备地址/端口
    → g_CoreApi.SetUDMStatus(IS_UDM_ACCESS_VDC) → 设置UDM访问状态
    → g_CoreApi.InitSslVpn → 初始化SSL VPN (SvpnStatusProc回调)
    → SetVdcAddrToCore → 设置VDC地址到核心库
    → 构造认证信息 → szAuthInfo = "<ak>\r\n<authcode>\r\n"
    → CAuthUDM::OnLogin (line:67) → CREATE_A_JOB(CJobAuth, 0, AUTH_UDM, szAuthInfo, infoLen, TRUE)
    → SangforCoreAPI::LoginSslVpn → 提交UDM认证到VDC
    → VDC验证UDM Token → 返回认证结果
    → CAuthUDM::OnLoginSuccess → 登录成功处理
        ├─ KillUDMTimer → 停止超时定时器
        ├─ 设置g_bUDMLoginningVDC = FALSE
        └─ SendRemoteAppRequest → 获取资源列表
    → UDM会话保活
        ├─ OnInitUDMTimeout → 初始化定时器
        ├─ UDM_HEARTBEAT_TIMER → SendHeartBeatMessage→/por/udm_keepalive.csp
        └─ UDM_TIMEROUT_TIMER → 会话超时自动注销
    → UDM Token失效 → g_UDMTokenInvalidLogout = TRUE
    → LogoutUDM → PostMessage(WN_LOGOUT_VDC/WM_USER_LOGOUT)
    → VDAgent侧：VD_AGENT_NESTED_LOGIN_INFO (dispatch_message line:7458)
        └─ HandleVdcAddrInfo() → 处理嵌套登录VDC地址信息
```

**关键组件**:
- `CAuthUDM`: UDM认证核心实现
- `CJobAuth(AUTH_UDM)`: UDM认证任务
- `/por/get_auth_code.csp / /por/udm_keepalive.csp`: UDM服务端接口
- `UDM_HEARTBEAT_TIMER/UDM_TIMEROUT_TIMER`: UDM会话保活
- `g_UDMTokenInvalidLogout`: UDM Token失效标记
- `VDAgent::HandleVdcAddrInfo (dispatch_message line:7458)`: 嵌套登录处理

---

### 28. 剪贴板同步流程

```
虚拟机侧剪贴板变更 → Windows WM_CLIPBOARDUPDATE消息
    → VDAgent::on_clipboard_grab → 通知客户端剪贴板抓取
        ├─ 枚举剪贴板格式（CF_TEXT/CF_UNICODETEXT/CF_DIB/CF_HDROP等）
        ├─ VDAgent::write_message(VD_AGENT_CLIPBOARD_GRAB) → 发送到客户端
        └─ 设置_clipboard_owner = owner_guest
    → RVLClip模块(Guest侧)
        ├─ CClipdrManagerGuest (ClipdrManagerGuest.h) → 管理剪贴板数据格式
        ├─ CClipdrOperationGuest (ClipdrOperationGuest.h) → 剪贴板操作(复制/粘贴)
        ├─ CChannelDvcGuest (ChannelDvcGuest.h) → 动态虚拟通道剪贴板
        └─ ClipAuditManager (ClipAudit/ClipAuditManager.h) → 剪贴板审计日志
    → 共享内存剪贴板控制
        ├─ SHARE_DATA_BASE::clipControl (sharedatatype.h:74) → 剪贴板控制标志
        ├─ SHARE_DATA_BASE::clipRevCpySize (line:75) → 反向复制大小限制
        └─ SHARE_DATA_BASE::dwClipMapRateLimite (line:106) → 剪贴板速率限制
    → 客户端侧剪贴板接收
        ├─ RedClient::on_clipboard_grab (red_client.cpp:3333) → 处理剪贴板抓取
        ├─ ClipboardGrabEvent/ClipboardRequestEvent/ClipboardNotifyEvent/ClipboardReleaseEvent (red_client.h:205-266)
        └─ 剪贴板数据传输
    → 客户端请求剪贴板数据 → VD_AGENT_CLIPBOARD_REQUEST
    → VDAgent::dispatch_message(VD_AGENT_CLIPBOARD_REQUEST, line:7150)
        ├─ OpenClipboard → 打开剪贴板
        ├─ GetClipboardData → 获取剪贴板数据
        ├─ 格式转换（Unicode→ANSI等）
        ├─ VDAgent::write_clipboard → 写入剪贴板消息
        └─ CloseClipboard → 关闭剪贴板
    → 客户端侧剪贴板变更 → VD_AGENT_CLIPBOARD消息
    → VDAgent::dispatch_message(VD_AGENT_CLIPBOARD, line:7144)
    → VDAgent::handle_clipboard (line:5848)
        ├─ 解析剪贴板格式和数据
        ├─ SetClipboardData → 设置虚拟机剪贴板
        └─ 剪贴板策略过滤（根据VDC策略限制复制粘贴）
    → VD_AGENT_CLIPBOARD_RELEASE → 释放剪贴板所有权
    → VDAgent::dispatch_message(VD_AGENT_CLIPBOARD_RELEASE, line:7157)
    → VDAgent::handle_clipboard_release → 处理剪贴板释放
    → Shell侧监控: CRdpclipMonitor (VDShell/RdpclipMonitor.h) → 监控剪贴板重定向状态
    → 剪贴板超时 → VD_CLIPBOARD_TIMEOUT_MS (3000ms)
```

**关键组件**:
- `VDAgent::handle_clipboard (line:5848)`: 客户端→虚拟机剪贴板同步
- `VDAgent::on_clipboard_grab`: 虚拟机→客户端剪贴板通知
- `CClipdrManagerGuest (RVLClip/ClipdrManagerGuest.h)`: Guest侧剪贴板数据格式管理
- `CClipdrOperationGuest (RVLClip/ClipdrOperationGuest.h)`: 剪贴板操作处理
- `CChannelDvcGuest (RVLClip/ChannelDvcGuest.h)`: DVC动态虚拟通道剪贴板
- `ClipAuditManager (RVLClip/ClipAudit/ClipAuditManager.h)`: 剪贴板审计日志
- `CRdpclipMonitor (VDShell/RdpclipMonitor.h)`: Shell侧剪贴板监控
- `RedClient::on_clipboard_grab (red_client.cpp:3333)`: 客户端剪贴板抓取
- `ClipboardGrabEvent/RequestEvent/NotifyEvent/ReleaseEvent (red_client.h:205-266)`: 剪贴板事件类
- `SHARE_DATA_BASE::clipControl/clipRevCpySize/dwClipMapRateLimite (sharedatatype.h)`: 共享内存剪贴板控制
- `VDAgent::handle_clipboard_release (dispatch_message line:7157)`: 剪贴板释放
- `VD_CLIPBOARD_TIMEOUT_MS`: 剪贴板操作超时

---

### 29. 磁盘映射流程

```
客户端磁盘/文件夹共享 → ShareFolders模块
    → SRAPDiskService → 共享文件夹服务
        ├─ 枚举客户端共享的磁盘/文件夹
        ├─ 创建共享映射配置
        └─ 启动SRAP磁盘重定向服务
    → SRAPDiskDrv → 磁盘重定向驱动（文件系统过滤驱动）
        ├─ 文件操作拦截（Create/Read/Write/Close/Delete）
        ├─ 重定向到客户端磁盘
        └─ 路径映射（虚拟机路径 → 客户端路径）
    → SRAPDiskNP → 命名空间扩展（Shell文件夹显示）
        ├─ 虚拟机资源管理器中显示共享文件夹
        └─ 用户可像本地磁盘一样访问
    → 文件传输
        ├─ VDAgent::dispatch_message(VD_AGENT_FILE_XFER_START, line:7222)
        ├─ FileXfer::handle_start (file_xfer.cpp:45) → 文件传输开始
        ├─ VD_AGENT_FILE_XFER_DATA (line:7226) → 文件数据传输
        ├─ VD_AGENT_FILE_XFER_STATUS (line:7230) → 文件传输状态
        └─ _file_xfer.dispatch() → 文件传输消息分发
    → 安全控制
        ├─ storage_security.cpp → 存储安全策略
        └─ 读写权限控制（只读/读写）
```

**关键组件**:
- `ShareFolders/SRAPDiskService`: 共享文件夹服务
- `ShareFolders/SRAPDiskDrv`: 磁盘重定向驱动
- `ShareFolders/SRAPDiskNP`: Shell命名空间扩展
- `FileXfer::handle_start (file_xfer.cpp:45)`: SPICE文件传输通道
- `storage_security`: 存储安全策略
- `_file_xfer.dispatch()`: 文件传输消息分发 (dispatch_message line:7222-7230)

---

### 30. 虚拟打印流程

```
客户端打印机列表 → VD_AGENT_VIRTUALPRINT消息
    → VDAgent::dispatch_message(VD_AGENT_VIRTUALPRINT, line:7175)
    → VDAgent::handle_virprint_info (line:11234) → 处理虚拟打印信息
        ├─ 解析打印机名称/驱动/端口配置
        ├─ 注册虚拟打印机到虚拟机
        └─ 设置打印机默认参数
    → 虚拟打印驱动安装
        ├─ PrinterProxyAgent → 打印代理服务
        ├─ rvlvprinter → RVL虚拟打印机驱动
        ├─ RemoteAppPrintConverter → 打印任务转换
        └─ RemoteAppPrintUI → 打印UI
    → 用户在虚拟机内打印 → 拦截打印任务
        ├─ 打印数据渲染（EMF/PCL/PS格式）
        ├─ 打印数据编码压缩
        └─ 通过DVC通道RVL_DYNVC_RVLVP发送到客户端
    → 客户端接收打印数据
        ├─ SRAPSession::CVirtualPrintMan → 客户端虚拟打印管理 (VirtualPrintMan.h:12)
        │   class CVirtualPrintMan : public CThread (line:14)
        │   ├─ CVirtualPrintMan::Initialize() (VirtualPrintMan.cpp:47) → 初始化
        │   ├─ CVirtualPrintMan::Run() (VirtualPrintMan.cpp:83) → 打印消息循环
        │   ├─ CVirtualPrintMan::ProcessChannelMessage() (VirtualPrintMan.cpp:213) → 通道消息处理
        │   ├─ CVirtualPrintMan::ProcessPrintChannelMessage() (VirtualPrintMan.cpp:254) → 打印消息处理
        │   ├─ CVirtualPrintMan::OnServerNewPrintJob() (VirtualPrintMan.cpp:293) → 新打印任务
        │   ├─ CVirtualPrintMan::OnServerSetPrinterProperties() (VirtualPrintMan.cpp:496) → 打印属性设置
        │   ├─ CVirtualPrintMan::OnPrintFileBegin() (VirtualPrintMan.cpp:685) → 打印文件开始
        │   ├─ CVirtualPrintMan::OnPrintFileData() → 打印文件数据
        │   ├─ CVirtualPrintMan::OnPrintFileEnd() → 打印文件结束
        │   └─ CVirtualPrintMan::OnServerProcessExit() (VirtualPrintMan.cpp:671) → 进程退出清理
        ├─ libsrapcPlugin::CVirtualPrintMan → DVC虚拟打印 (librvlvprinter/VirtualPrintMan.h:12)
        │   └─ 精简版: 无CThread基类，同接口方法
        ├─ rvlprinter插件 → 网络打印机 (PrinterClient.h, PrinterProxy.h)
        ├─ 解码打印数据
        ├─ 调用本地打印机驱动
        └─ 输出到客户端打印机
    → 虚拟打印开关控制
        ├─ REG_KEY_VIRPRINT: VDESKTOP版本\\VirtualPrint
        ├─ VIRTUAL_PRINTER_KEY: EnableVitualPrinter
        └─ VDAgent注册表路径管理
```

**关键组件**:
- `VDAgent::handle_virprint_info (line:11234)`: 虚拟打印信息处理
- `PrinterProxyAgent`: 打印代理服务
- `rvlvprinter`: RVL虚拟打印机驱动
- `RemoteAppPrintConverter`: 打印任务格式转换
- `CVirtualPrintMan`: 客户端虚拟打印管理 (VirtualPrintMan.h:12, VirtualPrintMan.cpp:47)
- `RVL_DYNVC_RVLVP`: 打印DVC通道
- `REG_KEY_VIRPRINT`: 虚拟打印注册表路径

---

### 31. 串口设备重定向流程

```
客户端串口设备 → RVLSerialRedServer模块
    → 串口重定向服务启动
        ├─ 枚举客户端COM端口
        ├─ 建立SPICE串口通道
        └─ ChangeComPort → COM端口配置修改
    → 串口数据传输
        ├─ 客户端COM端口读取 → SPICE通道 → 虚拟机COM端口写入
        ├─ 虚拟机COM端口读取 → SPICE通道 → 客户端COM端口写入
        └─ VirtioWin/vioserial → virtio-serial驱动支持
    → 串口设备管理
        ├─ 设备插拔检测
        ├─ 波特率/数据位/停止位/校验位配置
        └─ 流控制（RTS/CTS/XON/XOFF）
    → 客户端SRAPSession侧
        ├─ ngs_channel.cpp → NGS通道（RDP兼容模式）
        └─ 串口通道数据读写
```

**关键组件**:
- `RVLSerialRedServer`: 串口重定向服务
- `ChangeComPort`: COM端口配置修改
- `VirtioWin/vioserial`: virtio串口驱动
- `SRAPSession::ngs_channel`: NGS通道（RDP兼容模式）

---

### 32. 并口设备映射流程

```
客户端并口设备 → RVLParportRedServer模块
    → 并口重定向服务启动
        ├─ 枚举客户端LPT端口
        ├─ 建立SPICE并口通道
        └─ 并口打印机映射
    → 并口数据传输
        ├─ 客户端LPT端口读取 → SPICE通道 → 虚拟机LPT端口写入
        ├─ 虚拟机LPT端口读取 → SPICE通道 → 客户端LPT端口写入
        └─ 并口设备通常用于打印机连接
    → 并口设备管理
        ├─ 设备插拔检测
        ├─ 并口模式设置（SPP/EPP/ECP）
        └─ 打印机端口映射
    → 客户端SRAPSession侧
        ├─ ngs_channel.cpp → NGS通道（RDP兼容模式）
        └─ 并口通道数据读写
```

**关键组件**:
- `RVLParportRedServer`: 并口重定向服务
- `RVLParportDriverTest`: 并口驱动测试
- `SPICE并口通道`: 并口数据传输
- `SRAPSession::ngs_channel`: NGS通道（RDP兼容模式）

---

### 33. CAD光标优化流程

```
VM CAD应用(AutoCAD/ZWCad) → 自定义光标渲染
    → AutoCadCursorOpt → AutoCAD光标优化模块(ObjectARX插件)
        → AutoCadCursorOpt.h → CAD光标优化入口
        → 通过ObjectARX SDK拦截CAD自定义光标绘制
        → 将光标数据转为SGAX协议传输
    → ZWCadCursorOpt → 中望CAD光标优化模块(ZRX插件)
        → 通过ZRX SDK拦截ZWCad自定义光标
    → SGAX硬件光标通道:
        → SGAXHWCursorHead → SGAX硬件光标头(类型/顶点数/颜色)
        → ACADCURSORData → CAD光标数据(顶点坐标/颜色)
    → 客户端3D光标渲染:
        → CAcadD3dCursor → CAD光标D3D渲染器
            → CAcadD3dCursor::UpdateCursor(PSGAXHWCursorHead) → 解析光标头+数据
            → ACADCursorVertex → 光标顶点(坐标x/y/z/rhw/color)
            → CAcadD3dCursor::UpdateVertex → 更新顶点缓冲区
            → CAcadD3dCursor::OnDraw(hWnd, pDevice) → D3D设备渲染光标
            → 顶点模式渲染: DrawPrimitiveUP(D3DPT_LINESTRIP)
        → CDxRender::UpdateCadCursor → DxRender中集成CAD光标
            → IDxRender::UpdateCadCursor → 虚拟接口
            → CDxRender::m_pCadCursor → CAD光标渲染器实例
    → 优化效果:
        → 避免CAD大尺寸十字光标通过显示通道位图传输(节省带宽)
        → 使用D3D硬件加速渲染矢量光标(低延迟、高精度)
        → 支持光标颜色/线宽自定义
        → 3D游戏/设计软件中光标不闪烁
```

**关键组件**:
- `AutoCadCursorOpt`: AutoCAD光标优化(ObjectARX 2010插件)
- `ZWCadCursorOpt`: ZWCad光标优化(ZRX 2018-2023插件)
- `CAcadD3dCursor`: 客户端CAD光标D3D渲染器
- `CDxRender/IDxRender`: DxRender中CAD光标渲染接口
- `SGAXHWCursorHead/ACADCURSORData`: SGAX光标协议数据结构
- 代码位置:
  - `x86/vRemoteApp/vDesktopServ/AutoCadCursorOpt/AutoCadCursorOpt.h`
  - `x86/vRemoteApp/vRemoteAppClient/SfSpiceSession/windows/acad_d3d_cursor.h`
  - `x86/vRemoteApp/vRemoteAppClient/SfSpiceSession/windows/DxRender.h`

---

### 34. 相对光标处理流程

```
客户端鼠标移动 → SPICE inputs通道 → VDAgentMouseState
    → RVLAgent/vdagent → 接收鼠标状态消息
    → DealRelativeMouse::DealMousePositionForRelativeMouse
        → 判断是否需要切换到相对模式:
            → IRelativeMouse::NeedSwitchRelative
            → CRelativeMouse::NeedSwitchRelative
            → 条件: 光标隐藏(MS_SHOW=FALSE)/到达屏幕边缘/特定进程
        → 相对模式处理:
            → DealRelativeMouse::SimulationMouseMessage → 生成模拟鼠标消息
            → VMouseInputData → 虚拟鼠标输入数据(坐标变化+按键状态)
            → SangforVMice驱动 → IOCTL_VMOUSE_SEND → 注入鼠标事件
            → DPI缩放补偿: GetAndDealMouseDpi → 不同DPI显示器间鼠标精度修正
            → 多显示器坐标映射: GetGuestModeFromDisplayId → DisplayId→Guest坐标
        → 绝对模式处理:
            → 直接SetCursorPos设置光标绝对位置
        → 边缘光标优化(EdgeCursorOpt):
            → DealRelativeMouse::HandleEdgeCursor → 鼠标到达边缘时切换相对模式
            → 注册表配置: VD_EDGE_CURSOR_OPT_PATH → 指定需优化的进程名
            → m_mapEdgeCursorOpt → 进程名→优化类型映射
            → IsEdgeCursorOpt(HWND) → 判断当前窗口是否需要边缘优化
        → 位置同步机制:
            → DealRelativeMouse::DelayedPositionSynchronization → 延迟位置同步
            → DealRelativeMouse::DealMouseSyn → 强制同步光标位置
            → IVDAgentRelativeMouse::RelativeForceClientSyncCursorPos → 通知客户端同步
            → VD_TIMER_SYN_RELATIVE_CURSOR(1007) → 同步定时器
            → VD_TIMER_SYN_RELATIVE_CURSOR_TIMEOUT(100ms) → 同步超时
        → 进程级光标属性管理:
            → CRelativeMouse::PROPERTY → 每个进程独立光标属性
            → PROPERTY::bLBTNDown/bMBTNDown/bRBTNDown → 按键状态
            → PROPERTY::bCursorHide/bCursorAlwaysHide → 光标可见性
            → PROPERTY::dwSyncPixel → 同步像素阈值
            → SelectCurPosProc → 根据当前进程选择光标属性
    → RawInput处理(3D应用):
        → DealRelativeMouse::DealRawinputMouseMove → 处理RawInput鼠标数据
        → GetMouseData(HRAWINPUT) → 解析RawInput数据
        → 注册RawInput设备: StartAndInitRelativeMouse → RegisterRawInputDevices
    → 客户端侧:
        → g_dwCursorMode → 全局光标模式(0=测试/1=测试)
        → SPICE cursor通道 → 光标位置同步
        → RedWindow → SENDINPUT_FLAG(0x728826) → 鼠标事件发送标记
```

**关键组件**:
- `DealRelativeMouse`: 相对光标处理核心(继承CVDThread+IDealRelativeMouse)
- `IRelativeMouse/CRelativeMouse`: 光标属性管理接口/实现
- `IVDAgentRelativeMouse`: VDAgent相对光标回调接口
- `IDealRelativeMouse`: 相对光标处理接口
- `SangforVMice驱动`: 虚拟鼠标设备驱动(IOCTL_VMOUSE_SEND)
- `VMouseInputData`: 虚拟鼠标输入数据结构
- `MOUSE_BUTTON_INFO`: 鼠标按键信息结构
- 代码位置:
  - `x86/vRemoteApp/vDesktopServ/RVLAgent/vdagent/RelativeMouse.h` (831行完整定义)
  - `x86/vRemoteApp/vDesktopServ/RVLAgent/vdagent/RelativeMouse.cpp`
  - `x86/vRemoteApp/vRemoteAppClient/SfSpiceSession/windows/red_window.cpp`

---

**关键组件**:
- `DealSSO.cpp`: SSO单点登录处理
- `SBCQuickStart.cpp`: 快速启动模块
- `DomainSSODlg.cpp`: 域SSO认证对话框
- `CSClientCommon.cpp`: 客户端公共功能

### 7. 音频播放流程

```
远程应用播放音频 → 虚拟机音频驱动捕获
    → 通过NGS音频输出通道(librdpsnd)封装
    → 网络传输到客户端
    → libsrapcPlugin/librdpsnd接收音频数据
    → 解码音频流(PCM/Opus格式)
    → 调用Windows音频API(waveOut系列)
    → 本地声卡播放
    → 音量同步控制
```

**音频输出通道**:
- **通道名称**: rdpsnd
- **插件**: librdpsnd.dll
- **依赖库**: MSAcm32.lib, Winmm.lib
- **支持格式**: PCM, Opus
- **特性**: 音量同步、设备热插拔

### 8. 音频录音(麦克风)流程

```
本地麦克风输入 → Windows音频API(waveIn)捕获
    → libsrapcPlugin/libaudin接收音频数据
    → 编码音频流(PCM格式)
    → 通过NGS音频输入通道封装
    → 网络传输到虚拟机
    → 虚拟机音频驱动接收
    → 远程应用获取麦克风输入
```

**音频输入通道**:
- **通道名称**: audin
- **插件**: libaudin.dll
- **依赖库**: MSAcm32.lib, Winmm.lib
- **采样率**: 8000/16000/44100 Hz
- **通道数**: 单声道/立体声

### 9. 剪贴板同步流程

```
[本地→远程]
用户复制内容到剪贴板 → CRVLClip检测剪贴板变化
    → OnDrawClipBoard()事件触发
    → 判断剪贴板内容类型(文本/图片/文件)
    → 文本: 直接封装发送
    → 图片: 转换为DIB格式后发送
    → 文件: 遍历文件列表,分块传输
    → 通过RVLCLIP通道发送
    → 远程接收并设置到远程剪贴板

[远程→本地]
远程剪贴板变化 → 接收通道数据
    → 解析数据类型
    → 文本: 直接写入本地剪贴板
    → 图片: 转换后写入剪贴板
    → 文件: 保存到临时目录后写入剪贴板引用
    → 通知本地剪贴板更新
```

**剪贴板通道**:
- **通道名称**: RVLCLIP CHANNEL
- **插件**: librdpclip.dll, librvlclip.dll
- **支持格式**:
  - 文本(Unicode/ANSI)
  - 图片(DIB/BMP)
  - 文件列表(文件拖拽)
- **数据包类型**:
  - RFCD_DIR: 目录数据
  - RFCD_FILEINFO: 文件信息
  - RFCD_FILEDATA: 文件数据
  - RFCD_INIT: 初始化目录
  - RFCD_COMPLETE: 传输完成
  - RFCD_CANCEL: 取消传输
- **传输缓冲**: 2MB发送缓冲, 2MB+接收缓冲

### 10. 磁盘映射流程

```
[映射初始化]
用户配置磁盘映射 → 设置界面选择要映射的本地磁盘/文件夹
    → 会话建立时发送映射配置
    → libsrapcPlugin/librvldr加载磁盘重定向插件
    → 通过RDPDR通道注册磁盘设备
    → 虚拟机识别新磁盘设备
    → 加载磁盘驱动
    → 磁盘在远程可用

[文件操作]
远程应用访问映射磁盘 → 虚拟机文件系统拦截
    → 通过RDPDR通道发送文件操作请求
    → 客户端librvldr接收请求
    → 在本地磁盘执行文件操作
    → 返回操作结果给虚拟机
    → 远程应用获得文件内容

[读写流程]
读取: 远程请求 → 通道传输 → 本地读取 → 数据返回 → 远程显示
写入: 远程写入 → 通道传输 → 本地写入 → 结果返回 → 远程确认
```

**磁盘重定向插件**:
- **插件**: librvldr.dll, librvldisk.dll
- **支持类型**:
  - 本地磁盘(C:, D:等)
  - 网络共享文件夹
  - 可移动存储
- **权限控制**:
  - 只读模式
  - 读写模式
  - 禁止映射

### 11. 虚拟打印流程

```
[打印任务创建]
远程应用发起打印 → 虚拟打印机驱动接收
    → CVirtualPrintMan接收打印请求
    → 创建打印任务(CPrintJob)
    → 分配远程任务ID
    → 通过打印通道发送任务创建消息

[打印数据传输]
远程应用输出打印数据 → 虚拟打印机驱动捕获
    → 数据编码为PDF格式
    → OnPrintFileBegin()开始传输
    → OnPrintFileData()分块传输打印数据
    → 数据通过打印通道发送
    → OnPrintFileEnd()结束传输

[本地打印]
客户端接收打印数据 → CVirtualPrintMan处理
    → 解析打印任务配置
    → 选择本地打印机
    → 设置打印选项(纸张大小、方向等)
    → 创建PDF打印作业(CPdfPrintJob)
    → 发送到本地打印机队列
    → 监控打印状态
    → 反馈打印结果给远程
```

**虚拟打印组件**:
- **插件**: rvlprinter.dll, librvlvprinter.dll
- **核心类**:
  - CVirtualPrintMan: 虚拟打印管理器
  - CPrintJob: 打印任务基类
  - CPdfPrintJob: PDF打印任务
- **通道消息类型**:
  - CMSG_PRINT_FILE_BEGIN: 打印开始
  - CMSG_PRINT_FILE_DATA: 打印数据
  - CMSG_PRINT_FILE_END: 打印结束
  - CMSG_PRINT_JOB_ADD: 新增打印任务
  - CMSG_PRINT_JOB_STATECHANGE: 状态变化
- **打印流程状态**:
  - 任务创建 → 数据传输 → 本地打印 → 完成/取消

### 12. 多显示器支持流程

```
检测本地显示器配置 → 获取显示器数量和分辨率
    → 会话建立时发送显示器配置
    → 虚拟机根据配置调整桌面布局
    → 支持主显示器/副显示器切换
    → 窗口化模式下支持多显示器映射
    → 全屏模式支持跨显示器显示
```

## 模块依赖关系图

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           SangforCSClient (主客户端)                          │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────────┐  │
│  │   登录认证    │  │   资源管理    │  │   托盘管理    │  │    会话管理      │  │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘  └────────┬─────────┘  │
└─────────┼─────────────────┼──────────────────┼──────────────────┼────────────┘
          │                 │                   │                  │
          ▼                 ▼                   ▼                  ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                              Service Layer                                    │
│  ┌───────────────────┐  ┌─────────────────────┐  ┌───────────────────────┐   │ 
│  │ CSClientManagerPrj │  │   SangforServiceClient│  │    SangforCore        │   │
│  │   (COM组件)        │  │   (服务通信)          │  │   (核心功能)          │   │
│  └───────────────────┘  └─────────────────────┘  └───────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────────┘
          │
          ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                           Remote Session Layer                                │
│  ┌──────────────────┐  ┌──────────────────┐  ┌────────────────────────────┐  │
│  │  SRAPSession      │  │ SfRemoteAppClient │  │     SfSpiceSession          │  │
│  │  (SRAP会话)       │  │   (SBC客户端)     │  │     (SPICE桌面)             │  │
│  └────────┬─────────┘  └────────┬─────────┘  └────────────┬───────────────┘  │
└───────────┼─────────────────────┼──────────────────────────┼─────────────────┘
            │                     │                          │
            ▼                     ▼                          ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                           Protocol Layer                                      │
│  ┌──────────────────────────────────────────────────────────────────────┐   │
│  │                           libsrapc                                     │   │
│  │  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌───────────┐ │   │
│  │  │ NGS协议实现  │  │ 通道管理     │  │ 数据编解码   │  │ 会话管理  │ │   │
│  │  └──────────────┘  └──────────────┘  └──────────────┘  └───────────┘ │   │
│  └──────────────────────────────────────────────────────────────────────┘   │
│  ┌──────────────────────────────────────────────────────────────────────┐   │
│  │                            ngs2                                       │   │
│  │  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌───────────┐ │   │
│  │  │ FreeRDP核心  │  │ 图形通道     │  │ 输入通道     │  │ 音频通道  │ │   │
│  │  └──────────────┘  └──────────────┘  └──────────────┘  └───────────┘ │   │
│  └──────────────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────────┘
            │
            ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                           Plugin Layer                                        │
│  ┌──────────────────────────────────────────────────────────────────────┐   │
│  │                         libsrapcPlugin                                 │   │
│  │  ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌────────────┐          │   │
│  │  │librdpclip  │ │ librdpsnd  │ │ librdpdr   │ │librvlhook  │          │   │
│  │  │(剪贴板)    │ │ (音频)     │ │ (磁盘)     │ │ (Hook)     │          │   │
│  │  └────────────┘ └────────────┘ └────────────┘ └────────────┘          │   │
│  │  ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌────────────┐          │   │
│  │  │rvlprinter  │ │ libusbredir│ │ librvlpar  │ │librvldisk  │          │   │
│  │  │(打印机)    │ │ (USB)      │ │ (并口)     │ │ (磁盘)     │          │   │
│  │  └────────────┘ └────────────┘ └────────────┘ └────────────┘          │   │
│  └──────────────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────────┘
            │
            ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                           UI Layer                                            │
│  ┌──────────────────┐  ┌──────────────────┐  ┌────────────────────────────┐  │
│  │  SangforGNavBar  │  │   SBCTaskbar      │  │ SfRemoteAppClientHook      │  │
│  │  (导航栏)        │  │   (任务栏)        │  │   (窗口Hook)               │  │
│  └──────────────────┘  └──────────────────┘  └────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────────┘
```

## 日志文件

| 日志文件 | 说明 | 格式 |
|---------|------|------|
| app_client.log | 资源请求与调度中心日志（SfRemoteAppClient），负责接收资源请求并拉起SBC1/SBC2/独享桌面会话进程 | "时间 [pid/tid] 级别 TAG: 日志内容" |
| client_srv.log | 服务客户端日志（SangforServiceClient） | "时间 [pid/tid] 级别 TAG: 日志内容" |
| SangforCourseManager.exe.log | 课程管理日志（CourseManager，教育版），按日志名模糊匹配定位，目录可能为 VDEdu\Logs\ | "时间 [pid/tid] 级别 TAG: 日志内容" |
| csclient.log | 主客户端日志（SangforCSClient / SangforCore / CSClientManagerPrj / SRAPSession / ngs2） | "时间 [pid/tid] 级别 TAG: 日志内容" |
| ecagent.log | EC代理日志（ECAgent / ECBase） | "时间 [pid/tid] 级别 TAG: 日志内容" |
| lib_usbcam.log | 摄像头重定向日志（SfRemoteAPPCamera） | "时间 [pid/tid] 级别 TAG: 日志内容" |
| SangforUpdate.log | 升级模块日志（SangforUpdate） | "时间 [pid/tid] 级别 TAG: 日志内容" |
| SBCSession_<资源ID>.log | SBC2远程应用会话日志（SBCSession） | "时间 [pid/tid] 级别 TAG: 日志内容" |
| SBCTaskBar.log | SBC任务栏日志（SBCTaskbar） | "时间 [pid/tid] 级别 TAG: 日志内容" |
| sf_promote.log | 推广模块日志（SangforPromote / SangforPromoteService） | "时间 [pid/tid] 级别 TAG: 日志内容" |
| srap_session.log | SRAP会话日志（SRAPSession / ngs2，集成RDP插件日志：librdp_snd/librdp_gfx/librdp_audin/librdp_clip/librdp_disk，SBC1远程应用） | "时间 [pid/tid] 级别 TAG: 日志内容" |
| rvlsession_<资源ID>.log | SPICE桌面会话日志（SfSpiceSession，集成libsrapcPlugin插件日志：lib_usbman/libusbredir/libusbtray/UsbSrv/lib_dstream/lib_mix/lib_sgax/lib_xdeskdvc/lib_clip/lib_disk/lib_dr/[TSMF_PLAYER]/rvlprinter/[lib Printer]/mix264），仅独享桌面时产生 | "时间 [pid/tid] 级别 TAG: 日志内容" |
| vdi_curl.log | HTTP请求日志（公共库，无独立模块） | "时间 [pid/tid] 级别 TAG: 日志内容" |

### 关键日志文件
| 客户端日志 | tcagent日志 | sbc会话日志 | 虚拟桌面会话日志 | sbc2会话日志 | 工作站（pc纳管）会话日志 | 内核日志 | 系统日志 | 升级日志 |
|---------|---------|---------|---------|---------|-------------|-------------|-------------|-------------|
| csclient.log | ecagent.log | srap_sessio*.log | rvlsession_*.log | SBCSession_*.log | rvlsession_*.log | System.evtx | System.evtx  | SangforUpdate.log |

### 日志目录结构

#### **VDI5.9.8之前版本（不含VDI5.9.8版本）**的客户端日志目录结构如下：
```
.
├── Environment
│   ├── AgentVersion-5.9.1.2503.txt
│   ├── CpuSpeed.txt # 终端cpu主频信息
│   ├── ipconfig.txt # 终端网络配置，ipconfig输出
│   ├── NumberOfCores.txt # 终端cpu核数
│   ├── ProcessList.txt # 终端导出日志时进程列表，不一定是故障时间的进程列表
│   ├── ProcessModuleList.txt # 主要进程加载的模块列表
│   ├── set.txt # 终端系统设置的环境变量信息
│   └── sysinfo.txt # 终端系统信息，包括系统类型、版本已经cpu硬件等信息
├── NVDIA
│   └── Log.NVDisplay.Container.exe.log # 显卡鉴权相关的日志
├── SFLogs
│    ├── 20095041 # windows系统登录账号命名，不同用户不一样
│    │   ├── app_client.1.log                 # app_client.log 备份文件
│    │   ├── app_client.log                   # SBC客户端日志（SfRemoteAppClient）
│    │   ├── client_srv.log                   # 服务客户端日志（SangforServiceClient）
│    │   ├── coursemanager.log               # 课程管理模块日志（CourseManager）
│    │   ├── csclient.log                     # VDI主客户端日志（SangforCSClient）
│    │   ├── ecagent.log                      # EC代理日志（ECAgent）
│    │   ├── lib_usbcam.log                   # 摄像头重定向日志（SfRemoteAPPCamera）
│    │   ├── rvlsession_80.1.log              # rvlsession_80.log 备份文件,80是资源id，不同资源这个值不同
│    │   ├── rvlsession_80.log                # RVLSession（SPICE独享桌面）日志（SfSpiceSession）
│    │   ├── sangforupdate.log                # 升级模块日志（SangforUpdate）
│    │   ├── SBCSession_50.log                # SBCSession（SBC2远程应用）日志,50是资源id，不同资源这个值不同
│    │   ├── SBCTaskBar.log                   # SBCTaskBar 进程日志
│    │   ├── srap_session.log                  # SRAP会话日志（SRAPSession，SBC1远程应用）
│    │   ├── srap_session.1.log                # srapsession.log 备份文件
│    │   ├── usbredirector.log                # USB重定向日志（SfUsbRedirector）
│    │   └── vdi_curl.log                     # HTTP请求日志（公共库，无独立模块）
│    └── SYSTEM                               # 系统用户
│        ├── app_client.log                   # 资源请求与调度中心日志（SfRemoteAppClient）
│        ├── client_srv.log                   # 服务客户端日志（SangforServiceClient）
│        ├── ecagent.log                      # EC代理日志（ECAgent/ ECBase）
│        ├── sf_promote.1.log                 # sf_promote.log 备份文件（部分版本有）
│        ├── sf_promote.log                   # 推广模块日志（SangforPromote / SangforPromoteService）
│        └── vdi_curl.log                     # HTTP请求日志（公共库，无独立模块）
└── Windows-Logs
    ├── Application.evtx # 应用事件日志
    ├── LHCoreEng.evtx
    ├── LHCoreEngInj.evtx
    ├── Microsoft-Client-License-ESU%4Admin.evtx
    ├── Microsoft-Client-Licensing-Platform%4Admin.evtx
    ├── Microsoft-Windows-AAD%4Operational.evtx
    ├── Microsoft-Windows-AppID%4Operational.evtx
    ├── Microsoft-Windows-Application-Experience%4Program-Telemetry.evtx
    ├── Microsoft-Windows-AppLocker%4EXE and DLL.evtx
    ├── Microsoft-Windows-AppModel-Runtime%4Admin.evtx
    ├── Microsoft-Windows-AppXDeployment%4Operational.evtx
    ├── Microsoft-Windows-AppXDeploymentServer%4Operational.evtx
    ├── Microsoft-Windows-AppxPackaging%4Operational.evtx
    ├── Microsoft-Windows-BackgroundTaskInfrastructure%4Operational.evtx
    ├── Microsoft-Windows-BitLocker%4BitLocker Management.evtx
    ├── Microsoft-Windows-Bits-Client%4Operational.evtx
    ├── Microsoft-Windows-CloudRestoreLauncher%4Operational.evtx
    ├── Microsoft-Windows-CloudStore%4Initialization.evtx
    ├── Microsoft-Windows-CloudStore%4Operational.evtx
    ├── Microsoft-Windows-CodeIntegrity%4Operational.evtx
    ├── Microsoft-Windows-Containers-BindFlt%4Operational.evtx
    ├── Microsoft-Windows-Containers-Wcifs%4Operational.evtx
    ├── Microsoft-Windows-Crypto-DPAPI%4Operational.evtx
    ├── Microsoft-Windows-Crypto-NCrypt%4Operational.evtx
    ├── Microsoft-Windows-DeviceSetupManager%4Admin.evtx
    ├── Microsoft-Windows-Dhcp-Client%4Admin.evtx
    ├── Microsoft-Windows-Diagnosis-PCW%4Operational.evtx
    ├── Microsoft-Windows-GroupPolicy%4Operational.evtx
    ├── Microsoft-Windows-HelloForBusiness%4Operational.evtx
    ├── Microsoft-Windows-Kernel-Boot%4Operational.evtx
    ├── Microsoft-Windows-Kernel-EventTracing%4Admin.evtx
    ├── Microsoft-Windows-Kernel-PnP%4Configuration.evtx
    ├── Microsoft-Windows-Kernel-ShimEngine%4Operational.evtx
    ├── Microsoft-Windows-Kernel-WHEA%4Operational.evtx
    ├── Microsoft-Windows-Known Folders API Service.evtx
    ├── Microsoft-Windows-LAPS%4Operational.evtx
    ├── Microsoft-Windows-LiveId%4Operational.evtx
    ├── Microsoft-Windows-NCSI%4Operational.evtx
    ├── Microsoft-Windows-NetworkProfile%4Operational.evtx
    ├── Microsoft-Windows-NlaSvc%4Operational.evtx
    ├── Microsoft-Windows-Ntfs%4Operational.evtx
    ├── Microsoft-Windows-Ntfs%4WHC.evtx
    ├── Microsoft-Windows-Partition%4Diagnostic.evtx
    ├── Microsoft-Windows-PowerShell%4Operational.evtx
    ├── Microsoft-Windows-Privacy-Auditing%4Operational.evtx
    ├── Microsoft-Windows-PushNotification-Platform%4Operational.evtx
    ├── Microsoft-Windows-RemoteDesktopServices-RdpCoreTS%4Operational.evtx
    ├── Microsoft-Windows-Security-LessPrivilegedAppContainer%4Operational.evtx
    ├── Microsoft-Windows-Security-Mitigations%4KernelMode.evtx
    ├── Microsoft-Windows-Security-SPP-UX-Notifications%4ActionCenter.evtx
    ├── Microsoft-Windows-SettingSync%4Debug.evtx
    ├── Microsoft-Windows-ShellCommon-StartLayoutPopulation%4Operational.evtx
    ├── Microsoft-Windows-Shell-Core%4AppDefaults.evtx
    ├── Microsoft-Windows-Shell-Core%4Operational.evtx
    ├── Microsoft-Windows-SmbClient%4Connectivity.evtx
    ├── Microsoft-Windows-SmbClient%4Security.evtx
    ├── Microsoft-Windows-SMBServer%4Operational.evtx
    ├── Microsoft-Windows-StateRepository%4Operational.evtx
    ├── Microsoft-Windows-Storage-ClassPnP%4Operational.evtx
    ├── Microsoft-Windows-StorageSpaces-Driver%4Operational.evtx
    ├── Microsoft-Windows-Storage-Storport%4Operational.evtx
    ├── Microsoft-Windows-Store%4Operational.evtx
    ├── Microsoft-Windows-TaskScheduler%4Maintenance.evtx
    ├── Microsoft-Windows-TaskScheduler%4Operational.evtx
    ├── Microsoft-Windows-TerminalServices-LocalSessionManager%4Operational.evtx
    ├── Microsoft-Windows-TerminalServices-RDPClient%4Operational.evtx
    ├── Microsoft-Windows-TerminalServices-RemoteConnectionManager%4Admin.evtx
    ├── Microsoft-Windows-TerminalServices-RemoteConnectionManager%4Operational.evtx
    ├── Microsoft-Windows-Time-Service%4Operational.evtx
    ├── Microsoft-Windows-TWinUI%4Operational.evtx
    ├── Microsoft-Windows-User Device Registration%4Admin.evtx
    ├── Microsoft-Windows-UserPnp%4DeviceInstall.evtx
    ├── Microsoft-Windows-User Profile Service%4Operational.evtx
    ├── Microsoft-Windows-VHDMP-Operational.evtx
    ├── Microsoft-Windows-VolumeSnapshot-Driver%4Operational.evtx
    ├── Microsoft-Windows-Wcmsvc%4Operational.evtx
    ├── Microsoft-Windows-WebAuthN%4Operational.evtx
    ├── Microsoft-Windows-WFP%4Operational.evtx
    ├── Microsoft-Windows-Windows Firewall With Advanced Security%4FirewallDiagnostics.evtx
    ├── Microsoft-Windows-Windows Firewall With Advanced Security%4Firewall.evtx
    ├── Microsoft-Windows-Winlogon%4Operational.evtx
    ├── Microsoft-Windows-WinRM%4Operational.evtx
    ├── Microsoft-Windows-WMI-Activity%4Operational.evtx
    ├── Security.evtx  # 安全事件日志
    ├── System.evtx  # 系统事件日志
    └── Windows PowerShell.evtx

```

#### **VDI5.9.8及以上（大于vdi5.9.8）** 版本的客户端日志目录结构如下：

```
./
├── client
│   ├── <终端用户>\rvlsession_994251928_372_2.log   # 资源类型为2（虚拟桌面），id为372的rvlsession会话日志，<终端用户>为终端系统当前用户
│   ├── <终端用户>\rvlsession_9994251928_34_2.log   # 资源类型为2（虚拟桌面），id为34的rvlsession会话日志，<终端用户>为终端系统当前用户
│   └── SYSTEM\usbmagicd.log # usb重定向管理模块日志
└── sdxc_client
    ├── Environment\CpuSpeed.txt  # 终端cpu主频信息
    ├── Environment\ipconfig.txt  # 终端网络配置，ipconfig输出
    ├── Environment\NumberOfCores.txt # 终端cpu核数
    ├── Environment\ProcessList.txt # # 终端导出日志时进程列表，不一定是故障时间的进程列表
    ├── Environment\ProcessModuleList.txt # 主要进程加载的模块列表
    ├── Environment\set.txt # 终端系统（windows）设置的环境变量信息
    ├── Environment\sysinfo.txt # 终端系统信息，包括系统类型、版本已经cpu硬件等信息
    ├── <终端用户>_local\sdxc_cfgtool.log # 用户（<终端用户>）会话sdxc_cfgtool进程日志
    ├── <终端用户>_local\sdxc_client.log # VDI5.9.8 VDI客户端的日志
    ├── install\CameraDriverSetUp.log # 高拍仪或摄像头优化驱动模块的启动日志
    ├── install\install.log # VDI客户端安装或更新相关的日志
    ├── install\sfremoteappclient.log # vdi客户端的sfremoteappclient进程日志，主要向vdc请求资源的配置信息
    ├── NetStatus\199.200.15.10\2026-08-27 # 2026-08-27日终端的网络状态数据，199.200.15.10为vdi客户端登陆的vdc地址
    ├── SYSTEM_local\sdxc_agent.log # VDI5.9.8 终端Agent的日志
    ├── SYSTEM_local\sdxc_cfgtool.log # 系统会话sdxc_cfgtool的日志
    └── SYSTEM_local\sdxc_monitor.log # 终端Agent守护模块（sdxc_monitor）的日志

```

## 关键流程日志实锚点（VDI 5.9.6R1 源码 + 真实样本核对）

> 来源：《Windows 客户端关键日志与异常日志说明》，结合 `wins/` 代码与真实样本日志生成。
> 代码版本 **VDI 5.9.6R1**（主工程 `wins/x86/SangforCSClient`）；样本取自 `windows/` 三个采集目录
> （`20095041` / `dillj` / `SYSTEM`），样例文本为真实日志行。
>
> **证据分级**：`[READ]` 读源码确认字符串；`[LOG]` 样本日志实测出现；`[KB]` 仅知识库/工作流支撑、样本未捕获。
> 引用时 **`[READ]`/`[KB]` 不得说成"日志里看到的"**。
>
> **版本代际（关键）**：本样本属 **5.9.6 之前**的 `vECAgent.exe + SangforCSClient.exe` 代际
> （`csclient.log` / `ecagent.log`）。**5.9.8 及之后改为 `sdxc_agent.exe + sdxc_client.exe`，
> 日志名变为 `sdxc_client*.log` / `sdxc_agent*.log`，本文关键字不再适用**——排障前先确认客户端版本。
>
> **三个易错点**：① 更新进程产物名 `SangforUD.exe`，日志名却是 `SangforUpdate.log`；
> ② `SBCSession_<资源ID>.log` 属 **sbc2**，sbc1 是 `srap_session.log`，不可混用；
> ③ `rvlsession_<id>.log` 的 `<id>` 是**资源 ID（ResId）**，不是会话序号。

### 正常流程（按业务功能）

#### 1.1 VDI 客户端启动与外部唤醒

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 终端Agent启动 | Agent 初始化 | `{ecagent_app::initialize:339} enter` | ecagent.log | `vECAgent.exe` 进程启动入口 `[READ]` |
| 终端Agent启动 | 绑定本地监听端口 | `{web_agent::threadProc:103} listen : 53430` | ecagent.log | **实际监听端口，排障第一步**；端口从 53430 起、步长 11、7 个候选动态探测 `[READ][LOG]` |
| 浏览器/aTrust 联动 | 下发服务端地址 | `[OP_DoConfigure] to set config SET SERVADDR 10.184.84.11 443` | ecagent.log | 外部程序传入 VDC 地址端口，Agent 转发给 CSCM `[READ][LOG]` |
| 浏览器/aTrust 联动 | 拉起主客户端服务 | `[StartServiceEx] invoke cscm` | ecagent.log | Agent 通过 COM 唤起主进程 `[LOG]` |
| VDI客户端启动 | 快捷方式参数检查 | `[SbcShortcut]Enter and start to check argc` | csclient.log | 主进程入口；带 `lnkstart resid=` 时跳过登录界面直连远程应用 `[READ][LOG]` |
| VDI客户端启动 | 客户端版本 | `current Client version: 5,9,6,602` | csclient.log | 打印当前客户端版本，核对补丁级别必看 `[LOG]` |
| VDI客户端启动 | 登录互斥体检查 | `[IsMutexExist]OpenMutex Global\SSLUSR_VDI_LOGIN failed,LastEr:2` | csclient.log | `LastEr:2`=此前无实例，属**正常现象**；非 2 说明已有实例阻塞 `[LOG]` |
| VDI客户端启动 | 单实例/许可证确认 | `client begin check license agree.` / `Service SangforSPVDI is  running` | csclient.log | 许可协议与依赖服务存活确认 `[LOG]` |

#### 1.2 紧凑源服务（vdi_curl）与依赖服务

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 下载子模块 | 加载日志基座 | `{load_sflog:61} [vdi-curl] load sflog_base success` | vdi_curl.log | 下载库就绪；同名行也会并入 `client_srv.log` `[LOG]` |
| 会话本地服务 | 服务初始化 | `spdlog module [client_srv] is executable process default logger.` | client_srv.log | `SangforServiceClient` 启动、日志就绪 `[LOG]` |
| 会话本地服务 | 服务器类型判定 | `sfcore [UDM]The current server is vdc.` | client_srv.log | 判定接入对象为 VDC（非 UPM/一体机） `[LOG]` |

#### 1.3 选路连接（client-line）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 选路连接 | 探测线程启动 | `[CSCM] [MLines] [Info] TCPLineDetectedMain Works` | csclient.log | 多路并行探测线程已启动；**仅登录后运行** `[READ]` |
| 选路连接 | 本轮有效线路数 | `[CSCM] [MLines] [GetAvailableLine] [Info] Current Lines = 2` | csclient.log | 本轮实际建成 socket 的线路数 `[READ]` |
| 选路连接 | 尝试某条线路 | `MLines Try to use Port=51324 to connect 10.184.84.11:443` | csclient.log | 含本地端口、目标 IP、目标端口 `[READ]` |
| 选路连接 | 选中可用线路 | `g_ulCurrentTCPLineIP / g_ulCurrentPort` 更新后继续 `TimeQuery` | csclient.log | 首条可写线路被选中，后续认证走该线路 `[KB]` |

#### 1.4 认证（client-userauth / client-certauth）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 用户名认证 | 预认证拉取认证方式 | `sfcore ReadVpnData <?xml version="1.0"...><Auth><Result>1</Result><CurAuth>1</CurAuth><NextAuth>-1</NextAuth>...` | csclient.log | `Result=1` 认证通过；`CurAuth`/`NextAuth` 决定弹出哪个认证对话框 `[LOG]` |
| 用户名认证 | 认证请求发出 | `sfcore curl get https://10.184.84.11:443 twfid MDEzqE91sZ_B4tT2` | csclient.log | 携带 twfid 的后续请求（亦可见于预认证阶段分配） `[LOG]` |
| 用户名认证 | 认证成功 | `csclient [CS][ProcessLoginSuccess]Login success! twfid = MDEzNP0ZE_2HCPIq` | csclient.log | **登录成功判据**，twfid 为后续全部 `/por/*.csp` 的凭据 `[LOG]` |
| 证书认证 | 走证书分支 | `AUTH_CERT` | csclient.log | 证书/USBKey/HID 认证分支标识 `[KB]` |

#### 1.5 长连接（tcmgr / timequery）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 策略长连接 | tcmgr 建链成功 | `sfcore [TcmgrdWorkerProc]Long Connection Build Succeed` | csclient.log | 策略/指令通道就绪 `[READ][LOG]` |
| 策略长连接 | 上送客户端名 | `[TcmgrdWorkerProc] client name :8PCca88b18` | csclient.log | 客户端向 tcmgrd 注册主机名 `[LOG]` |
| 策略长连接 | 接收策略更新 | `[TcmgrdWorker]recv tccm_clientconfig_update_rep datalen:10, retcode:0 .` | csclient.log | `retcode:0` 策略下发成功 `[LOG]` |
| 校时长连接 | timequery 建链成功 | `sfcore [CSCM] [TimeQuery] Long Connection Build Succeed` | csclient.log | 校时/在线状态通道就绪；**timequery 挂了选路线程也会停** `[READ][LOG]` |

#### 1.6 资源获取与会话拉起

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 资源请求 | 拉取资源列表 | `sfcore down url https://10.184.84.11:443/por/rclist.csp?type=cs&dev=win-pc&language=zh_CN... file ...\0rclist.csp success` | csclient.log | `/por/rclist.csp` 成功落临时文件 `[LOG]` |
| 资源配置请求 | 拉取资源配置 | `sfcore request conf.csp strURL/por/conf.csp?clientver=5.9.6.602&language=zh_CN...` | csclient.log | 取 `szSvc`/`dwUseSDX`/`bEnableSrap`/`bUseNgs2` 决定四路分流 `[LOG]` |
| 资源解析 | 资源 XML 解析 | `csclient create map ResourceXmlVDI data size:16933` | csclient.log | 资源列表解析成内存结构 `[LOG]` |
| 资源解析 | 资源容器就绪 | `csclient [DoResource] on m_hResMem = 0 m_hConfMem = 0` | csclient.log | 共享内存资源容器建立，资源页可渲染 `[LOG]` |
| 会话拉起 | 点击远程应用 | `csclient [DoRAppExec] start remote app resource, ResId = 80` | csclient.log | 主进程把该 ResId 交给 `SfRemoteAppClient` 拉起会话 `[LOG]` |
| 会话派遣 | 远程应用壳启动 | `{wWinMain:603} RemoteAppClient start` + `{wWinMain:712} Remote App running in Default Desktop` | app_client.log | `SfRemoteAppClient.exe` 启动并选定运行桌面 `[LOG]` |
| 会话派遣 | sbc1 分流 | `{CRAppClientWnd::SetSrapSeesonDpi:4046} SetSrapSeesonDpi(SRAPSession2) success!` | app_client.log | 拉起 `SRAPSession2.exe`（字节 `sbc1/NGS2`） `[LOG]` |
| 会话派遣 | sbc2 分流步骤链 | `{LogSdxLogin:75} {"step":"SfRemoteAppClient_resource_got", "next":"SBCSession_start", "app_name":"Python", "resource_id":"75", "server_id":"18"}` | app_client.log | SDX 分发开始的 step 链，`next` 指示下一步 `[READ][LOG]` |

#### 1.7 虚拟桌面会话（rvlsession）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 桌面通道连接 | 主通道连上 | `{RedChannel::run:1118} channel type:1, id:0 connect...` | rvlsession_<id>.log | `type:1` 为主通道；随后 type 2/3/4/5/6/9 依次建立 `[LOG]` |
| 桌面通道连接 | 附加子通道 | `{RedClient::send_main_attach_channels:3800} [trace][RedClient::send_main_attach_channels] enter _msg_attach_channels_sent:1` | rvlsession_<id>.log | 主通道完成后挂载各子通道 `[READ][LOG]` |
| 桌面通道连接 | 嵌套登录地址下发 | `{RedClient::SendVdcAddrPortToAgent:6031} [NestedLogin]addr:https://cvd.teg.cn,port:443` | rvlsession_<id>.log | 把 VDC 地址传给虚拟机 RVLAgent（嵌套登录/纳管） `[READ][LOG]` |
| 显示与窗口 | 窗口尺寸协商 | `{RedWindow::move_and_resize:2334} [move_and_resize] x=0, y=0, width=1920, height=1080` | rvlsession_<id>.log | 首帧前的窗口/分辨率同步 `[LOG]` |
| 显示与分辨率 | 下发显示器拓扑 | `{RedClient::send_agent_resolution:4968} [send_agent_resolution] num_of_dislpay that sends to guest is 17` | rvlsession_<id>.log | 多屏/DPI 场景下发屏数 `[LOG]` |
| 音频通道 | 音频能力协商 | `{PlaybackChannel::PlaybackChannel:227} playback client caps, compress:1, celt051:1, opus:0`<br>`{RecordChannel::RecordChannel:127} record client caps...` | rvlsession_<id>.log | 放音/录音通道编解码能力 `[LOG]` |
| 音频配置 | 音频策略生效 | `{RedScreen::OnCopyData:1666} audio config, enable:1, playback:(lossy:1...), record:(lossy:1...)` | rvlsession_<id>.log | 立体声/有损策略应用 `[LOG]` |
| 水印 | 水印更新 | `{CWatermarkMgr::UpdateWaterMarkById:228} UpdateWaterMark mix` | rvlsession_<id>.log | 终端侧水印叠加更新（`mix` 为混合模式） `[LOG]` |
| 输入与焦点 | 会话焦点变化 | `{RedClient::send_local_focus_status:4151} client session focus in` | rvlsession_<id>.log | 会话获得/失去焦点，USB 重定向据此切换 `[LOG]` |

#### 1.8 sbc2 远程应用会话（SBCSession / SDX）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| sbc2 连接 | 会话进程就绪 | `{LogSdxLogin:73} {"step":"SBCSession_start", "next":"SBCSession_process_ready", "server_id":"50", "user":"20095041"}` | SBCSession_<id>.log | step 链起点 `[READ][LOG]` |
| sbc2 连接 | 连接阶段展开 | `{"step":"SBCSession_connect", "next":["SBCSession_connect_main", "SBCSession_connect_display", "SBCSession_connect_sbc"]}` | SBCSession_<id>.log | 三路子连接并行 `[READ][LOG]` |
| sbc2 连接 | 网络栈初始化 | `[SDX-NET][sdxn_init:196] [053958F8] begin, net_instid: 1` | SBCSession_<id>.log | SDXN/SDT 隧道网络实例初始化 `[LOG]` |
| sbc2 连接 | 某路连上 | `[SDX-NET][Sdxn::TcpConnector::after_connected:152] ... connect to server successfully, peer: 31302e3138342e38342e313101bb` | SBCSession_<id>.log | `peer` 为 hex 编码地址，需解码 `[LOG]` |
| sbc2 连接 | SDX 就绪 | `{"step":"SBCSession_sdx_ready", "next":"SfRemoteAppClient_send_app_info"}` | SBCSession_<id>.log | 网络就绪、进入应用信息阶段 `[READ][LOG]` |
| sbc2 会话 | 托盘/任务栏就绪 | `{xrdc::LocalTrayMan::Start:40} tray thread id: 13088` | SBCSession_<id>.log | 本地托盘线程启动 `[LOG]` |
| 任务栏融合 | 任务栏客户端连接 | `{SBCTaskBarMgr::ParseArgs:611} server_port = 12000` + `{SBCTaskBarMgr::OnConn:640} connection established` | SBCTaskBar.log | 每窗口一实例，连 `127.0.0.1:12000` `[LOG]` |
| 任务栏融合 | 创建标签 | `{SBCTaskBarMgr::CreateTab:1028} create tab window(id:300a0, parent id:0)` | SBCTaskBar.log | 远端窗口映射为本地任务栏按钮 `[LOG]` |
| sbc2 退出 | 进程正常结束 | `{WinMain:405} client terminated (exitcode = 0)` | SBCSession_<id>.log | `exitcode=0` 为正常退出 `[LOG]` |

#### 1.9 sbc1 远程应用会话（srap）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| sbc1 连接 | 连接参数 | `librdp_srap {NgsConnect:797} Sraplinkmode flag:0, uADIP:0 uADPort:0` | srap_session.log | 进入 NGS 连接；`Sraplinkmode` 决定直连/代理模式 `[LOG]` |
| sbc1 连接 | 目标服务端 | `[adproxy] [NGS][print_ip_port_info:198]:"Connect IP:Port(57192D...)"` | srap_session.log | hex 编码的目标 IP:Port `[LOG]` |
| sbc1 会话 | 连接服务端 | `{CRAppSessionDlg::ConnectTerminalServer:730} get AppClient DisableCapture flag:0` | srap_session.log | 进入 RDP/NGS 通道连接，读取防截屏标志 `[LOG]` |
| sbc1 会话 | 会话保活时长 | `{CRAppSessionDlg::ConnectTerminalServer:732} session keeptime:900` | srap_session.log | 会话保活 900 秒 `[LOG]` |
| sbc1 重定向 | 磁盘通道初始化 | `librdp_disk {svc_plugin_init:59} dwDrivesMode:0x3,dwComPortsMode:0x0,dwLptPortsMode:0x0` | srap_session.log | 磁盘/串并口重定向策略位 `[LOG]` |
| sbc1 显示 | 多屏拓扑 | `librdp_srap {InitMonitors:634} [screen] g_iScreenMinLeft:-1920. g_iScreenMinTop:0, count:3` | srap_session.log | 3 屏、主屏坐标原点，多屏问题必看 `[LOG]` |
| sbc1 显示 | 单屏 DPI | `librdp_srap {GetDisplayDevicesDpi:491} device_id:0 device_name:\\.\DISPLAY1 status:5 uCurDpiScale:100` | srap_session.log | 每屏状态与 DPI 缩放 `[LOG]` |

#### 1.10 客户端更新 / 提权 / 打印与显示器

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|------|
| 客户端更新 | 开始检查 | `SangforUpdate [CheckAndUpdate]begin CheckAndUpdate...` | SangforUpdate.log | 更新周期开始 `[LOG]` |
| 客户端更新 | 下载版本清单 | `{client_curl::DownFile:302} down url https://cvd.teg.cn:443/com/WindowsModule.xml` | SangforUpdate.log | 拉取组件版本清单 `[READ][LOG]` |
| 客户端更新 | 组件状态上报 | `[SendUpdateResultToQuestor] The No.4 ActiveX control update state is 3, control name: CSClientModule` | SangforUpdate.log | `3`=最新版本、`0`=检查中/安装中、`1`=失败、`2`=成功 `[LOG]` |
| 客户端更新 | 检查结束 | `SangforUpdate [CheckAndUpdate]end CheckAndUpdate...` | SangforUpdate.log | 一轮更新结束 `[LOG]` |
| 提权代理 | 提权进程启动 | `sf_promote Enter SangforPromte:1,` | sf_promote.log | `SangforPromote.exe` 启动（`1`=提权模式） `[LOG]` |
| 提权代理 | 绑定回环端口 | `[Promote] bind socket 127.0.0.1,port:41000` | sf_promote.log | 提权通道本地端口（默认 41000） `[LOG]` |
| 显示器枚举 | 屏幕状态 | `client_srv [DPI] ID:0 name :\\.\DISPLAY1 status:5` | client_srv.log | `status:5`=当前活动屏，`0`=未激活；多屏/DPI 问题必看 `[READ][LOG]` |

---

### 异常日志（失败、错误与噪声）

> 描述“正常但不影响功能”的常见噪声也一并列出，避免误判。

#### 2.1 认证与配置异常

| 业务功能 | 异常节点 | 关键日志 | 日志文件 | 说明与判定 |
|---------|---------|---------|---------|------|
| 认证 | 认证被拒 | `ReadVpnData ...<Result>0</Result>` 或认证后无 `Login success` | csclient.log | 停在认证请求=认证被拒；继续出现 `rclist`=认证通过但后续失败 `[KB]` |
| 认证 | 短信验证码无效 | `m_AuthSmsDlg SW_HIDE bRet:0` + 无 twfid | csclient.log | 短信对话框被关闭且未拿凭据 `[LOG]` |
| 认证 | Adobe/域名Cookie失效 | `[CAuthPwdDlg::RequestAuth]get atrust info failed.` | csclient.log | atrust 信息获取失败（联动场景）；域名/IP 混用导致 Cookie 域不匹配时也会出现 `[LOG]` |
| 启动 | 代理注册表缺失 | `GetProxySetting: RegOpenKeyEx failed, key = SOFTWARE\Sangfor\VDI\SangforCSClient, err = 2` | csclient.log | `err=2` 属**常见噪声**，无代理配置时正常 `[LOG]` |
| 启动 | 嵌套登录注册表缺失 | `RegOpenKeyExA failed, PathName(SOFTWARE\Sangfor\SSL\VDI\NestedLogin) err(2)` | csclient.log | 未做嵌套登录配置时正常 `[LOG]` |
| 启动 | IE 安全协议读取失败 | `RegQueryValueExA ... ValueName:SecureProtocols failed, lret:0x2` | csclient.log | 常见噪声；若同时出现“网络超时/开启了E代理”提示，需查 IE 弹窗阻止与代理（案例 Q2024080700889） `[LOG][KB]` |
| 用户配置 | 用户注册项无效 | `[CSDSettingDlg][GetUserKeyData] Invalid User RegKey.` | csclient.log | 新用户/首次登录时正常；反复出现说明注册表权限异常 `[LOG]` |

#### 2.2 选路与长连接断链

| 业务功能 | 异常节点 | 关键日志 | 日志文件 | 说明与判定 |
|---------|---------|---------|---------|------|
| 选路连接 | 全部线路超时 | `[CSCM] [MLines] [GetAvailableLine] [Error] Try to connect 4 address, But all of them are timeout` | csclient.log | **选路失败**；从终端对每条 `ip:port` 做 TCP 验证（客户端不做 ICMP） `[READ]` |
| 策略长连接 | tcmgr 发送失败 | `[TcmgrdWorker] [SendRequest] [Error] Err = 10054` + `[TcmgrdWorkerProc]send request fail,err=4294967281.` | csclient.log | `10054`=连接被对端重置；策略将不再更新 `[LOG]` |
| 校时连接 | timequery 发送失败 | `[TimeQuery] [SendRequest] [Error] Err = 10054` | csclient.log | 校时/在线通道断链 `[LOG]` |
| 校时连接 | 尝试保会话 | `[CSCM] [TimeQueryProc]TimeQuery failed, try to keep rvlsession...` | csclient.log | 断链时尝试保会话，避免连带断桌面 `[READ][LOG]` |
| 校时连接 | 网络质量问题 | `TimeQuery QueryLeftTime network between sangforcsclient and vdi has problem.[ERROR_CODE:0x90200100]` | csclient.log | 客户端与 VDC 网络异常 `[READ][LOG]` |
| 关机指令 | 收到关机下行 | `TimeQuery Server Send ShutDown Message.[ERROR_CODE:0x90200300]` | csclient.log | **VDC 下发关机**（#55/#56 终点），非客户端故障 `[LOG]` |

#### 2.3 资源与会话拉起异常

| 业务功能 | 异常节点 | 关键日志 | 日志文件 | 说明与判定 |
|---------|---------|---------|---------|------|
| 会话派遣 | 进程创建失败 | `start session fail(Err:%u) so connect virtualdesktop failed!` | app_client.log | `CreateProcessBySangfor` 失败，看 `GetLastError`；**没有这句说明未走到 StartSession** `[READ]` |
| 会话派遣 | vmid 查找失败 | `{CRAppClientWnd::SendVMIdToRVLSession:1966} FindSession failed,vmid=0` | app_client.log | VMID 未就绪时的常见噪声；持续出现需查 VMID 下发 `[LOG]` |
| 会话派遣 | 资源类型未知 | `GetAppType` 返回 `NotFind`/`UnKnownApp` | app_client.log | `szSvc` 不认识：VDC 资源类型配错或客户端过老 `[KB]` |
| SDX 建连 | 建连超时 | `[SDX-NET][Sdxn::TcpConnector::connect_notifier_proc:181] ... connect to server timeout, peer: 31302e3138342e38342e35352266` | SBCSession_<id>.log | 某一路超时；`peer` hex 解码后定位哪一跳不通 `[LOG]` |
| SDX 会话 | 屏幕状态异常 | `{xrdc::XrdcMan::HideCursor:1420} unknown screen(id:1)` | SBCSession_<id>.log | 远端屏幕 id 未知，轻提示；大面积出现影响光标 `[LOG]` |
| SDX 会话 | Hook 注册失败 | `{SetHookedLibs:48} RegOpenKeyEx err 127` | SBCSession_<id>.log | 注册表项不存在（`127`=找不到项），通常为非功能阻塞 `[LOG]` |

#### 2.4 虚拟桌面会话异常

| 业务功能 | 异常节点 | 关键日志 | 日志文件 | 说明与判定 |
|---------|---------|---------|---------|------|
| 桌面通道 | 通道断链 | `{RedChannel::run:1191} catch DisException so conn vmp disconnect(4)(...senderr:Connection was broken (4)...).[ERROR_CODE:0x90100100]` | rvlsession_<id>.log | 与 VMP 连接被断；`channel type` 标识断的是哪条通道 `[LOG]` |
| 桌面通道 | 某通道断开 | `{RedChannel::run:1214} channel type:3, id:0 disconnect...` | rvlsession_<id>.log | 定位断开的子通道（type 2/3/4/5/6/9…） `[LOG]` |
| 桌面重连 | 不需要重连即退出 | `{Application::on_disconnected:1109} app on_disconnected, but not need reconnect, so processloop quit,error_code:0` | rvlsession_<id>.log | 主动退出/正常断开，`error_code:0` 非异常 `[LOG]` |
| 桌面重连 | 需要重连 | `{Application::main:4081} need session reconnect...` + `{Application::run:763} session is reconnecting......` | rvlsession_<id>.log | 进入重连流程 `[READ][LOG]` |
| 桌面重连 | 重连成功 | `{RedWindow_p::WindowProc:1019} [reconnect]recv WM_RAPP_DISCON_RECON_SUC` | rvlsession_<id>.log | 重连成功信号 `[LOG]` |
| 桌面网络 | 会话断开检测 | `[NET-DETECT] recv seession disconnect.` / `[NET-DETECT] recv seession connect.` | rvlsession_<id>.log | 网络探测通道（端口 5500）识别会话断/连 `[LOG]` |

#### 2.5 sbc1 会话异常

| 业务功能 | 异常节点 | 关键日志 | 日志文件 | 说明与判定 |
|---------|---------|---------|---------|------|
| sbc1 连接 | 证书名不匹配 | `librdp_srap {OnNgsLogCallback:541} [ERROR][com.ngs2.crypto] - WARNING: CERTIFICATE NAME MISMATCH!` | srap_session.log | NGS2 证书主机名不匹配；**凡出现需核对 VDC 证书 CN/SAN** `[LOG]` |
| sbc1 连接 | 注册表配置缺失 | `{CRAppSessionDlg::GetGraphicMode:1257} query HKEY_LOCAL_MACHINE S ValueName:G failed, err:2`（随后 `{GetGraphicMode:1269} graphic mode:0`） | srap_session.log | 显示/音频模式未配置（`err:2`=无此项），**回落默认值 0，属噪声** `[LOG]` |
| sbc1 输入 | 同步键鼠失败 | `librdp_srap {InputSynchronizeKbdState:583} ngs_input_send_synchronize failed: 0x2.` | srap_session.log | 键鼠同步初次/早期失败；持续出现说明输入通道不通 `[LOG]` |
| sbc1 链路 | 链路模式 | `{NgsConnect:797} Sraplinkmode flag:0, uADIP:0 uADPort:0` + 后续无 `ConnectTerminalServer` | srap_session.log | 卡在建连：链路模式/代理地址为空会止步于此 `[LOG]` |

#### 2.6 外设、打印与提权异常

| 业务功能 | 异常节点 | 关键日志 | 日志文件 | 说明与判定 |
|---------|---------|---------|---------|------|
| 摄像头重定向 | 设备被策略禁止 | `{HelpIsAllowedMapping:679} 0xbda:0x5549 forbid video class, so forbid video redirect it` + `{EnumerateUsbHubSubDevs:5875} finaly forbid it redirect!` | lib_usbcam.log | 该 VID:PID 在禁用策略内，**属策略预期** `[LOG]` |
| 摄像头重定向 | 设备策略加载 | `{HelpShowCameraConfig:792} camera device policy` + `[n]vid:0x.. pid:0x..` | lib_usbcam.log | 策略清单；设备不在清单且策略为白名单时不会重定向 `[LOG]` |
| USB 重定向 | 设备枚举失败 | `lib_usbredir {LibusbManager::PrepareHubDeviceList:357} enum 2 interface failed!err 259` | rvlsession_<id>.log | `259`=无更多数据，**常见噪声**；大量设备缺失才需关注驱动 `[LOG]` |
| USB 重定向 | 设备标识读取失败 | `lib_usbredir {LibusbDevice::GetLangId:1990} could not access LANGID header ... : 31` | rvlsession_<id>.log | 设备描述读取失败（`31`=设备未就绪），通常不影响主功能 `[LOG]` |
| 任务栏融合 | 崩溃排除注册失败 | `{SetCrashHandler:99} add current exe to WER exclude list fail, hr:80004005` | SBCTaskBar.log | `80004005`=访问被拒，**常见噪声**不影响任务栏 `[LOG]` |
| 任务栏融合 | 连接关闭 | `{SBCTaskBarMgr::OnConn:634} connection closed, quit process` | SBCTaskBar.log | 会话结束/主壳退出，任务栏实例随之退出 `[LOG]` |
| 客户端更新 | 更新被安全软件拦截 | 更新后无 `state is 2`、或进程被结束 | SangforUpdate.log | 案例 2024030700006"天擎"拦截 `sangforud` 更新 `[KB]` |
| 提权 | 提权通道未绑定 | 无 `[Promote] bind socket 127.0.0.1,port:41000` | sf_promote.log | 提权通道未就绪，证书私钥/自动登录等依赖提权功能会静默不可用 `[KB]` |

#### 2.7 干净退出与注销（不是异常）

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明与判定 |
|---------|---------|---------|---------|------|
| 注销 | 注销开始 | `[Logout] ProcessLogoutRequest()...` | csclient.log | 注销流程起点 `[READ][LOG]` |
| 注销 | 逐个结束会话 | `[RemoteApp]CleanRemoteAppEnvironment, Find RAPP 12345 - RVLSession.exe. kill it.` | csclient.log | 主进程退出会清理全部会话进程 `[READ][KB]` |
| 注销 | 清理登录态 | `sfcore OnLogoutClear Start wait 6093` / `sfcore OnLogoutClear end wait 6095` | csclient.log | 含耗时；**耗时异常长通常有进程未退出** `[READ][LOG]` |

---

### 排障速查（现象 → 日志）

1. **先确认版本**：样本目录属 ≤5.9.6 代际，查 `csclient.log`/`ecagent.log`；5.9.8+ 改查 `sdxc_client*.log`。
2. **登录问题**：`ecagent.log` 找 `listen : <port>` 拿真实端口 → `csclient.log` 找 `login success! twfid` 判是否登录成功 → `rclist`/`conf.csp` 判资源是否取到。
3. **点资源没反应**：`app_client.log` 找 `start session fail` 与 `{LogSdxLogin}` step 链，先判断分流到 `RVLSession`（桌面）还是 `SBCSession`/`SRAPSession2`（远程应用）。
4. **黑屏/断线**：`rvlsession_<id>.log` 看 `channel type:* connect` 是否齐全、`RedChannel::run ... disconnect` 断在哪条通道、`need session reconnect` 是否进入重连。
5. **远程应用**：sbc2 看 `SBCSession_<id>.log` 的 JSON `step` 链（`SBCSession_sdx_ready` 前卡住即网络未就绪）；sbc1 看 `srap_session.log` 的 `NgsConnect` 与 `CERTIFICATE NAME MISMATCH`。
6. **策略/校时异常**：`csclient.log` 中 `Err = 10054` 与 `TimeQuery ... has problem` 表示长连接被断；策略久不生效优先怀疑 tcmgr 断链。
7. **噪声清单（勿误判）**：`OpenMutex ... failed,LastEr:2`、`RegOpenKeyEx failed, err = 2`、`enum ... failed!err 259`、`add current exe to WER exclude list fail`、`forbid video redirect it`。

