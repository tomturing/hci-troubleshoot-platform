# agent-platform-sdx-index（精简模块索引）
> 从 `agent-platform-sdx.md` 抽出，仅含「模块名称 / 源码路径 / 日志文件」三列。
> 详细模块描述、功能列表、业务数据流等保留在原文件，按需深入。

| 模块名称 | 源码路径 | 日志文件 |
|---|---|---|
| xsessionmgr | `<rcserver代码路径>/xsessionmgr` | sessionmgr.log |
| xservice | `<rcserver代码路径>/xservice` | app_xservice.log |
| xdvc | `<rcserver代码路径>/xdvc/xclip` | app_xclip.log |
| ShareFolders | `<rcserver代码路径>/ShareFolders` | app_srapdisk.log |
| sfupm | `<rcserver代码路径>/sfupm` | upmanagement.log (在 upm/ 目录下) |
| xRemoteApp | `<rcserver代码路径>/xRemoteApp/xShell` | app_xshell.log |
| VDSysProcess | `<rcserver代码路径>/xDriver/VDSysProcess` | -（内核驱动，日志通过内核调试通道输出） |
| VDThunk | `<rcserver代码路径>/xDriver/VDSysProcess/VDThunk` | -（动态库，日志集成到宿主进程） |
| minifilter | `<rcserver代码路径>/xDriver/minifilter` | -（内核驱动，日志通过内核调试通道输出） |
| SfSysPrep | `<rcserver代码路径>/xDriver/SfSysPrep` | -（内核驱动，日志通过内核调试通道输出） |
| xdeskhelp | `<rcserver代码路径>/xdeskhelp` | app_xdhelp.log |
| MessageHandle | `<rcserver代码路径>/MessageHandle` | 无(静态库) |
| common | `<rcserver代码路径>/common` | 无(静态库) |
| xproto | `<rcserver代码路径>/xproto` | 无(静态库) |
| VDHelper | `<rcserver代码路径>/pack/MsiPack/VDHelper` | -（日志输出到 app_console.log 或系统日志） |
| SRAPDiskDrv | `<rcserver代码路径>/ShareFolders/SRAPDiskDrv` | -（内核驱动，日志通过内核调试通道输出） |
| SRAPDiskNP | `<rcserver代码路径>/ShareFolders/SRAPDiskNP` | -（动态库，日志集成到宿主进程） |
| Installer | `<rcserver代码路径>/ShareFolders/Installer` | -（安装程序，日志输出到 app_install.log） |
| SfRemoteAppAgent | `<rcserver代码路径>/sbcagent/SfRemoteAppAgent` | app_agent.log（`rapp\SYSTEM\`） |
| xAppInit | `<rcserver代码路径>/sbcagent/xAppInit` | app_init.log（`rapp\SYSTEM\`） |
| xAppApiHook | `<rcserver代码路径>/sbcagent/xAppApiHook` | -（日志集成到被注入的宿主进程） |
| xAppHook | `<rcserver代码路径>/sbcagent/xAppHook` | -（日志集成到被注入的宿主进程） |
| xAppTSF | `<rcserver代码路径>/sbcagent/xAppTSF` | -（日志集成到宿主进程） |
| xAppIME | `<rcserver代码路径>/sbcagent/xAppIME` | app_ime.log（`xdesk\SYSTEM\` 或 `xdesk\<username>\`） |
| xAppWatermark | `<rcserver代码路径>/sbcagent/xAppWatermark` | -（日志集成到 `app_shell.log`） |
| RemoteAppPrintConverter | `<rcserver代码路径>/sbcagent/RemoteAppPrintConverter` | app_printconv.log（`rapp\<username>\`） |
| RemoteAppPrintUpdate | `<rcserver代码路径>/sbcagent/RemoteAppPrintUpdate` | app_printud.log（`rapp\SYSTEM\`） |
| RemoteAppPrintUI | `<rcserver代码路径>/sbcagent/RemoteAppPrintUI` | -（日志集成到 `app_printud.log` 或系统日志） |
| PortMonitor | `<rcserver代码路径>/sbcagent/PortMonitor` | app_monitor.log（`rapp\SYSTEM\`） |
| UserMgrUninstall | `<rcserver代码路径>/sbcagent/UserMgrUninstall` | app_ud.log（`rapp\SYSTEM\`） |
| SangforTSFInstall | `<rcserver代码路径>/sbcagent/SangforTSFInstall` | -（安装程序，日志集成到 `app_install.log`） |
| sdxhost | `<sdx代码>/xhost` | sdx_<username>.log (在 xdesk/SYSTEM/ 下) |
| sdxcapture | `<sdx代码>/xcapture` | -（日志通过 xutil 日志系统输出到 sdxhost 或 syslog） |
| sdxinput | `<sdx代码>/xinput` | -（日志通过 xutil 日志系统输出到 sdxhost 或 syslog） |
| sdxsound | `<sdx代码>/xsound` | -（日志通过 xutil 日志系统输出到 sdxhost 或 syslog） |
| sdxconf | `<sdx代码>/xconf` | -（命令行工具，日志输出到 stderr/stdout） |
| sdxhelp | `<sdx代码>/xhelp` | -（动态库，日志集成到宿主进程） |
| mixenc | `<sdx代码>/xcapture/encoder/mixenc` | -（动态库，无独立日志文件） |
| xDeskProvider | `<sdx代码>/xapp/sbc/xDeskProvider` | -（COM DLL，日志集成到 rds 事件日志） |
| xRemoteAppHook | `<sdx代码>/xapp/sbc/xRemoteAppHook` | -（Hook DLL，日志集成到宿主进程） |
| xRemoteAppInit | `<sdx代码>/xapp/sbc/xRemoteAppInit` | app_init32.log / app_init64.log |
| xRemoteAppShell | `<sdx代码>/xapp/sbc/xRemoteAppShell` | app_xshell.log（与 xRemoteApp 共用） |
| xRemoteAppStarter | `<sdx代码>/xapp/sbc/xRemoteAppStarter` | -（日志集成到 app_xshell.log 或系统日志） |
| sdxendp | `<sdx代码>/xapp/sbc/sdxendp` | -（DLL，日志集成到宿主进程 sdxsound） |
| xutil | `<sdx代码>/xutil` | -（基础库，无独立日志文件） |
| xproto | `<sdx代码>/xproto` | -（头文件库，无独立日志文件） |
| xDeskBus | `<sdx代码>/drivers/windows/xCapture/xDeskBus` | 无 |
| xTitanGPU | `<sdx代码>/drivers/windows/xCapture/xTitanGPU` | 无 |
| xProxyGPU | `<sdx代码>/drivers/windows/xCapture/xProxyGPU` | 无 |
| xDeskIdd | `<sdx代码>/drivers/windows/xCapture/xDeskIdd` | 无 |
| xDeskUdd | `<sdx代码>/drivers/windows/xCapture/xDeskUdd` | 无 |
| xDeskVideoMiniport | `<sdx代码>/drivers/windows/xCapture/xDeskVideominiport` | 无 |
| hidriver | `<sdx代码>/drivers/windows/hidriver` | 无 |
| sdxinput | `<sdx代码>/drivers/windows/sdxinput/sdxinput` | 无 |
| sdxtsinpt | `<sdx代码>/drivers/windows/sdxinput/sdxtsinpt` | 无 |
| DriverInstallService | `<sdx代码>/drivers/windows/DriverInstallService` | 无 |