# agent-platform-hcivm-index（精简模块索引）
> 从 `agent-platform-hcivm.md` 抽出，仅含「模块名称 / 源码路径 / 日志文件」三列。
> 详细模块描述、功能列表、业务数据流等保留在原文件，按需深入。

| 模块名称 | 源码路径 | 日志文件 |
|---|---|---|
| `p2vsvr`（可执行文件，子命令 `server`/`cli`/`agt`/`cliagt`/`bitmap`/`ovacompat`/`detectvmp`/`diskcopy`/`livemigrate`/`copysize`/`sfvdisk`/`parse`/`dynamic`/`detectkvm`/`qmp`/`aqmp`/`cqmp`/`msg2cli`） | `<vmtool代码>/linux/svr/`（构建：`linux/Makefile`、`linux/Makefile.real`、`linux/make.sh`、`linux/svr/Makefile`） | `p2vsvr` 进程日志（`ReInitFileLog("p2vsvr")` 初始化，依赖 clog 库），不同子模式分别为 `p2vcli`/`p2vagt`/`p2vcliagt`/`p2vmsg2cli`/`p2vAgt2Cli` |
| sfvdisk 内核驱动 | `<vmtool代码>/linux/driver/`（`sfvdisk.c`、`sfvdisk.h`） | 内核日志（`printk`，通过 `dmesg` 查看） |
| p2v 公共头文件库 | `<vmtool代码>/include/` | 无 |
| p2v i18n 资源 | `<vmtool代码>/linux/svr/i18n/` | 无 |
| 第三方依赖库（预编译） | `<vmtool代码>/linux/svr/lib/（静态库）；`linux/svr/3rd/`（源码+生成代码）` | 无 |
| sfp2vdriver | `<vmtool代码>/windows/sfp2vdriver` | 无（仅 DbgPrint 内核调试输出，需 WinDbg/DbgView 捕获） |
| sfp2vloader | `<vmtool代码>/windows/sfp2vloader` | 无（控制台 `_tprintf` 输出至 stdout） |
| sfp2vservice | `<vmtool代码>/windows/sfp2vservice` | Windows 事件日志（ReportEvent）；崩溃 dump 至 `%SystemRoot%\Temp\Sfp2v` |
| sfp2vuninst | `<vmtool代码>/windows/sfp2vuninst` | 无；崩溃 dump 至 `%SystemRoot%\Temp\Sfp2v` |
| sfp2vuninstservice | `<vmtool代码>/windows/sfp2vuninstservice` | Windows 事件日志（ReportEvent）；崩溃 dump 至 `%SystemRoot%\Temp\Sfp2v` |
| sfp2v_cef | `<vmtool代码>/windows/sfp2v_cef` | 自动化测试日志 `%SystemDrive%\auto_p2v_win.log`、结果 `%SystemDrive%\auto_p2v_win.json`；崩溃 dump 至 `%SystemRoot%\Temp\Sfp2v`；业务日志经 logging.h 输出（PRINT2LOG/WriteLog） |
| P2VPE（p2vsvr 工具） | `<vmtool代码>/windows/vmpp2vpe/P2VPE` | 无（P2V_ERR/printf 输出至 stdout） |
| winpe（PE 迁移内核） | `<vmtool代码>/windows/vmpp2vpe/winpe` | `<系统盘>:\windows\temp\winpe\log\YYYYMMDD\winpe.log`（迁移后保留）；运行时经 ComMsgLog protobuf 回传后台 |
| P2V_pack | `<vmtool代码>/windows/P2V_pack` | 无（脚本控制台输出） |
| RestoreVMwareIp | `<vmtool代码>/windows/RestoreVMwareIp` | 经 logging.h LogInfo/LogWarn/LogDebug 输出（PRINT2LOG/WriteLog） |
| sfvirtioinstall (VirtioAutoInstall) | `<vmtool代码>/windows/sfvirtioinstall` | `%SystemRoot%\Temp\Sfp2v\<YYYYMMDD>\<YYYYMMDDHH>.log`（CXLog，前缀 `[sfp2v]`）；安装结果文件 `C:\Windows\Temp\VMOptimizationToolsInstallResult`；异常 dump 至 `%SystemRoot%\Temp\Sfp2v` |
| VirtioInstallX64 | `<vmtool代码>/windows/VirtioInstallX64` | `%SystemRoot%\Temp\Sfp2v\<YYYYMMDD>\<YYYYMMDDHH>.log`；dump 至 `%SystemRoot%\Temp\Sfp2v` |
| sfvirtioservice | `<vmtool代码>/windows/sfvirtioservice` | `%SystemRoot%\Temp\Sfp2v\<YYYYMMDD>\<YYYYMMDDHH>.log`；Windows 事件日志（服务名 sftoolservice）；dump 至 `%SystemRoot%\Temp\Sfp2v` |
| sfvirtionewdevicedetect | `<vmtool代码>/windows/sfvirtionewdevicedetect` | `%SystemRoot%\Temp\Sfp2v\<YYYYMMDD>\<YYYYMMDDHH>.log` |
| sfvirtiouninst | `<vmtool代码>/windows/sfvirtiouninst` | `%SystemRoot%\Temp\Sfp2v\<YYYYMMDD>\<YYYYMMDDHH>.log`；dump 至 `%SystemRoot%\Temp\Sfp2v` |
| sfMoniterProxyInstallSvr | `<vmtool代码>/windows/sfMoniterProxyInstallSvr` | `C:\Windows\temp\sfp2v\log\<YYYYMMDD>\sfMoniterProxyInstallSvr.log` |
| sfProxyInsvmstoolsrv | `<vmtool代码>/windows/sfProxyInsvmstoolsrv` | `C:\Windows\temp\sfp2v\log\<YYYYMMDD>\sfProxyInsvmstoolsvr.log` |
| sfreportservice | `<vmtool代码>/windows/sfreportservice（实现依赖 `windows/include`）` | `C:\Windows\Temp\SfReport\Log\sfreportservice.log`（前缀 `[sfp2v]`） |
| sfutil | `<vmtool代码>/windows/sfutil（install/ 存放各 OS/架构预编译 sys）` | 无文件日志，仅 `DbgPrint/KdPrint`，前缀 `[SFUTIL]` |
| SangforQuiesceProvider | `<vmtool代码>/windows/SangforQuiesceProvider（行为实现主要在 `windows/include/src/`）` | `%SystemRoot%\Temp\Sfp2v\Log\<YYYYMMDD>\<pid>_<exe>_<YYYYMMDDHH>.log`（CXLog 按小时滚动） |
| VssRegister | `<vmtool代码>/windows/VssRegister/VssRegister/` | `%SystemRoot%\Temp\Sfp2v\Log\<YYYYMMDD>\<pid>_VssRegister_<YYYYMMDDHH>.log` |
| vssSnapDll | `<vmtool代码>/windows/vssSnapDll（实现主体 `windows/include/p2vlm/vssSnapDll.cpp`）` | `%SystemRoot%\Temp\Sfp2v\Log\<YYYYMMDD>\<pid>_<exe>_<YYYYMMDDHH>.log` |
| vssSnapx64 | `<vmtool代码>/windows/vssSnapx64（依赖 `windows/include/p2vlm`）` | `%SystemRoot%\Temp\Sfp2v\Log\<YYYYMMDD>\<pid>_<exe>_<YYYYMMDDHH>.log`；崩溃 dump 目录同 `%SystemRoot%\Temp\Sfp2v` |
| DriveBoot | `<vmtool代码>/windows/DriveBoot（实现 `windows/include/DriveBoot.cpp`、`BcdeditBoot.cpp`）` | `%SystemRoot%\Temp\Sfp2v\Log\<YYYYMMDD>\<pid>_DriveBoot_<YYYYMMDDHH>.log` |
| DriveXml | `<vmtool代码>/windows/DriveXml（实现 `windows/include/DriveXml.cpp`）` | `%SystemRoot%\Temp\Sfp2v\Log\<YYYYMMDD>\<pid>_DriveXml_<YYYYMMDDHH>.log`；自动测试另有 `%SystemDrive%\auto_p2v_win.log/json` |
| 7zSfxMod（7z 自解压模块·Sangfor 修改版） | `windows/7zsfx/7zSfxMod` | 无 |
| 7-Zip（源码依赖） | `windows/7zsfx/7-Zip` | 无 |
| 7-ZIP SFX Maker 3.3 | `windows/7-ZIP SFX Maker 3.3 Source` | 无 |
| grub4dos | `windows/grub4dos-src` | 无 |
| cert_sign（证书签名工具包） | `windows/cert_sign` | 无 |
| wimlib-imagex | `windows/wimlib-imagex` | 无 |
| jsoncpp 库 | `windows/jsoncpp` | 无 |
| lib（公共库目录） | `windows/lib` | 无 |
| include（windows 公共头文件/源码库） | `<vmtool代码>/windows/include` | 无 |
| p2v.sln（VS2008 解决方案） | `<vmtool代码>/windows/p2v.sln（工程源在各模块子目录）` | 无 |
| build_vmtools.sh | `<vmtool代码>/windows/build_vmtools.sh` | 无（echo 打印，成功标志 `build_ModulesUpdate_zip success...` / `...VMOptimizationTools.zip/iso success...`；异常走 err_exit 打印 error:） |
| build_winpe.sh | `<vmtool代码>/windows/build_winpe.sh` | 无（diff 校验输出，成功标志 `WinPE.iso is ok!!!`） |
| windows/Makefile | `<vmtool代码>/windows/Makefile` | 无 |
| vmtools-windows.spec | `<vmtool代码>/windows/vmtools-windows.spec` | 无 |
| bin（二进制产物集） | `<vmtool代码>/windows/bin` | 运行时日志见下方功能列表 |