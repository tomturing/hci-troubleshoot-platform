# HCI虚拟机 架构知识库

深信服 HCI平台上支持创建HCI、VDI两种模式的虚拟机，VDI模式虚拟机主要是在VDI场景下使用，虚拟机默认需要安装VDI Agent和vmtool相关的组件；HCI模式虚拟机主要是HCI场景下使用，多数是windows server服务器，其主要了安装vmtool组件，其不需要使用VDI 客户端接入，一般通过HCI控制台来查看虚拟机画面。

## 环境信息

- 资源类型：HCI虚拟机
- platform_key：`agent-hcivm`
- 仓库路径：git@mq.code.sangfor.org:VT/aCloud/compute/p2v.git
- 相对目录：`./`
- 架构文件：agent-platform-hcivm.md
- 最低支持版本：VDI5.9.0

## 模块列表

### 一、linux 平台

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|----------|--------|--------|
| `p2vsvr`（可执行文件，子命令 `server`/`cli`/`agt`/`cliagt`/`bitmap`/`ovacompat`/`detectvmp`/`diskcopy`/`livemigrate`/`copysize`/`sfvdisk`/`parse`/`dynamic`/`detectkvm`/`qmp`/`aqmp`/`cqmp`/`msg2cli`） | - | p2v 迁移服务端主程序，通过子命令切换多种角色。负责调度迁移会话、连接 agent、转发迁移数据、维护迁移任务队列、心跳维持、QMP 控制接口等。冷/热/云三种迁移共用同一状态机。 | `<vmtool代码>/linux/svr/`（构建：`linux/Makefile`、`linux/Makefile.real`、`linux/make.sh`、`linux/svr/Makefile`） | `p2vsvr` 进程日志（`ReInitFileLog("p2vsvr")` 初始化，依赖 clog 库），不同子模式分别为 `p2vcli`/`p2vagt`/`p2vcliagt`/`p2vmsg2cli`/`p2vAgt2Cli` |
| sfvdisk 内核驱动 | `sfvdisk.ko`（内核模块） | 将 qcow2 等虚拟磁盘文件映射为 linux 块设备的内核驱动，提供块设备接口供迁移数据写入。定义 `sfvdisk` 块设备（major 220）与 `sfvdiskdev` 字符设备（major 221），通过 IOCTL（`SFVDISK_IOCTL_ADDDISK` 等）管理虚拟磁盘。 | `<vmtool代码>/linux/driver/`（`sfvdisk.c`、`sfvdisk.h`） | 内核日志（`printk`，通过 `dmesg` 查看） |
| p2v 公共头文件库 | 无（仅头文件） | 公共定义：端口、超时、QMP socket 路径、迁移类型枚举、错误码 `p2v_errno.h`、通用常量 `common_def.h`；包含 `event2/`、`google/protobuf`、`tinyxml`、`jsoncpp`、`zlib`、`capture_win` 等第三方依赖头文件。 | `<vmtool代码>/include/` | 无 |
| p2v i18n 资源 | `p2v_i18n.xml`（数据文件，安装到 `/sf/etc/`） | 迁移错误码与日志的国际化和本地化字符串映射表，供 `migrate_err.cpp` 将错误码翻译为可读字符串。 | `<vmtool代码>/linux/svr/i18n/` | 无 |
| 第三方依赖库（预编译） | `libevent_core.a`、`libprotobuf.a`（静态库） | 预编译 libevent core 与 protobuf 2.5.0 静态库，供 p2vsvr 链接使用。源码侧 `3rd/` 还包含 tinyxml/tinyxpath、msg.pb.cpp（protobuf 生成的迁移消息序列化代码）。 | `<vmtool代码>/linux/svr/lib/（静态库）；`linux/svr/3rd/`（源码+生成代码）` | 无 |

### 二、windows p2v 相关

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|----------|--------|--------|
| sfp2vdriver | `sfp2v.sys`（内核驱动） | 文件保护（防删/防改）驱动，通过 IOCTL 维护"受保护文件"链表，PE 迁移期间保护源盘关键文件。DriverEntry 注册 IRP_MJ_CREATE/CLOSE/SHUTDOWN/DEVICE_CONTROL 派发例程。 | `<vmtool代码>/windows/sfp2vdriver` | 无（仅 DbgPrint 内核调试输出，需 WinDbg/DbgView 捕获） |
| sfp2vloader | `sfp2vloader.exe`（x86/x64 控制台） | 用于安装/启动/停止/卸载 `sfp2v.sys` 内核驱动及 `sfp2vservice` 服务（通过 SCM/OpenSCManager），支持 `-start/-stop/-remove/-install/-instservice` 子命令。 | `<vmtool代码>/windows/sfp2vloader` | 无（控制台 `_tprintf` 输出至 stdout） |
| sfp2vservice | `sfp2vservice.exe`（Windows 服务，ATL/COM EXE） | 迁移完成后首启执行：安装 E1000 82540EM 网卡驱动、备份/恢复 IP 配置（NetworkAdapterMng）、修复设备（DeviceRepair）、调用 diskpart 等。 | `<vmtool代码>/windows/sfp2vservice` | Windows 事件日志（ReportEvent）；崩溃 dump 至 `%SystemRoot%\Temp\Sfp2v` |
| sfp2vuninst | `sfp2vuninst.exe`（MFC 对话框） | P2V 卸载向导，提供卸载 UI 引导用户卸载 p2v 相关组件。 | `<vmtool代码>/windows/sfp2vuninst` | 无；崩溃 dump 至 `%SystemRoot%\Temp\Sfp2v` |
| sfp2vuninstservice | `sfp2vuninstservice.exe`（Windows 服务） | 配合 sfp2vuninst.exe 提供卸载所需的特权操作（停止/删除服务、清理驱动、删除残留文件/注册表）。由 sfp2v_cef 通过 `%Systemroot%\system32\sfp2vuninstservice.exe` 调用。 | `<vmtool代码>/windows/sfp2vuninstservice` | Windows 事件日志（ReportEvent）；崩溃 dump 至 `%SystemRoot%\Temp\Sfp2v` |
| sfp2v_cef | `sfp2v_cef.exe`（sangforp2v.exe）（MFC + CEF3 应用） | P2V 迁移主程序（前端 UI + Web 渲染），基于 CEF 加载本地 Web 页面，提供迁移向导、源/目标配置、进度展示；通过 sfp2v_view 调度 winpe 镜像注入、VMP 生成、grub/boot.ini/bcd 引导修改、调起卸载服务等。 | `<vmtool代码>/windows/sfp2v_cef` | 自动化测试日志 `%SystemDrive%\auto_p2v_win.log`、结果 `%SystemDrive%\auto_p2v_win.json`；崩溃 dump 至 `%SystemRoot%\Temp\Sfp2v`；业务日志经 logging.h 输出（PRINT2LOG/WriteLog） |
| P2VPE（p2vsvr 工具） | `P2VPE.exe`（控制台） | HCI 后台使用的 P2V 兼容性预处理工具：枚举物理盘、检测动态盘、做 P2V 兼容性修改（P2VCompatModify）、生成磁盘/分区布局位图信息，供后台 p2vsvr 在迁移前预判源机磁盘兼容性。 | `<vmtool代码>/windows/vmpp2vpe/P2VPE` | 无（P2V_ERR/printf 输出至 stdout） |
| winpe（PE 迁移内核） | `winpe.exe`（控制台，依赖 libprotobuf + Ws2_32） | 运行在自定义 WinPE 中执行实际磁盘块级迁移：扫描磁盘，与 HCI 后台通过 protobuf 通信，下发迁移指令，读写源/目标盘数据；通过 InitLog 回调将日志回传后台并落地 winpe.log。 | `<vmtool代码>/windows/vmpp2vpe/winpe` | `<系统盘>:\windows\temp\winpe\log\YYYYMMDD\winpe.log`（迁移后保留）；运行时经 ComMsgLog protobuf 回传后台 |
| P2V_pack | 无（打包脚本集） | P2V 整包打包脚本集合，编译/打包 P2V 各组件产出安装包（`common_var.bat` 定义版本/路径变量，`p2v_compile.bat` 编译入口）。 | `<vmtool代码>/windows/P2V_pack` | 无（脚本控制台输出） |
| RestoreVMwareIp | `RestoreVMwareIp.exe`（MFC 对话框） | 纳管迁移（VMware 纳管到 HCI）IP 恢复工具：读取迁移前备份的网卡/IP 配置，在纳管后的虚拟机内恢复原 VMware 网卡 IP，支持多网卡、超时检测。 | `<vmtool代码>/windows/RestoreVMwareIp` | 经 logging.h LogInfo/LogWarn/LogDebug 输出（PRINT2LOG/WriteLog） |

### 三、windows vmtools 安装相关

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|----------|--------|--------|
| sfvirtioinstall (VirtioAutoInstall) | `VMOptimizationTools.exe` / `setup.exe` / `SangforVMSTools.exe`（MFC 对话框） | FastIO（vmtools）主安装程序。支持 `/quiet` `/autoupdate` `/updatenetwork` `/proxyinstall` `/scmtinstall` `/peinstall` 参数；校验管理员权限、系统版本（03/08/12/16/22/xp/win7/8/10/11），创建安装线程调用 `InstallVirtioDriver` 完成 virtio 驱动（blk/scsi/ser/net/balloon/nec-usb3/qxl）安装、证书、服务注册、IP 备份、自启项注册等；安装成功后重启或弹出完成对话框。 | `<vmtool代码>/windows/sfvirtioinstall` | `%SystemRoot%\Temp\Sfp2v\<YYYYMMDD>\<YYYYMMDDHH>.log`（CXLog，前缀 `[sfp2v]`）；安装结果文件 `C:\Windows\Temp\VMOptimizationToolsInstallResult`；异常 dump 至 `%SystemRoot%\Temp\Sfp2v` |
| VirtioInstallX64 | `FastIOx64.exe` / `NetIOx64.exe`（64 位控制台，隐藏窗口） | 64 位驱动安装/修复辅助程序。支持 `/devrepair [force] <hardwareID>` 修复设备、`/virtioinstall <inf> <hwid>` 在 64 位系统安装 virtio 驱动（virtioblk 走 `InstallVirBlk`，其它走 `DoUpdateDriverForPlugAndPlayDevices`）、`/virtiouninstall` 启用 VGA 驱动、`/quiesce-register` 与 `/quiesce-unregister` 注册/注销 VSS 快照提供者；用于 WOW64 下跨架构驱动操作。 | `<vmtool代码>/windows/VirtioInstallX64` | `%SystemRoot%\Temp\Sfp2v\<YYYYMMDD>\<YYYYMMDDHH>.log`；dump 至 `%SystemRoot%\Temp\Sfp2v` |
| sfvirtioservice | `sftoolservice.exe`（Windows 服务，ATL 服务，自动启动） | 开机自启动的检测服务。服务运行时根据注册表安装标志（FASTIO_NOT_INSTALL/INSTALL_NOT_FINISH/INSTALL_FINISHED/INSTALL_FINAL_TRY/UNINSTALL_*）执行 IP 还原、串口设备修复、virtio-blk 注册表修复、磁盘只读/在线状态修复、平台迁移检测（HCI/VMware 切换时启停对应服务）、鼠标注册表修改、调用 CheckNewDevice、启动 IP 接口监控线程备份 IP 配置、清理过期日志。 | `<vmtool代码>/windows/sfvirtioservice` | `%SystemRoot%\Temp\Sfp2v\<YYYYMMDD>\<YYYYMMDDHH>.log`；Windows 事件日志（服务名 sftoolservice）；dump 至 `%SystemRoot%\Temp\Sfp2v` |
| sfvirtionewdevicedetect | `CheckNewDevice.exe`（MFC 对话框，注册到 Run 项随登录启动，命令 `/install`） | 新设备检测并切换驱动服务。注册 NDIS 网络设备变更通知，`DBT_DEVICEARRIVAL`/`DBT_DEVNODES_CHANGED` 触发 `HandleDevceInstall` 线程执行 `DeviceRescan` + `NetworkAdapterScan`，对比注册表中设备数量，发现新 virtio 网卡则禁用硬件向导并调用 `InstallDeviceDriver` 安装驱动；支持 `/update` 参数仅修正鼠标精确度后退出。 | `<vmtool代码>/windows/sfvirtionewdevicedetect` | `%SystemRoot%\Temp\Sfp2v\<YYYYMMDD>\<YYYYMMDDHH>.log` |
| sfvirtiouninst | `uninstall.exe`（MFC 对话框，支持 `/quiet`） | FastIO（vmtools）卸载程序。调用 `VirtioUninstall`：64 位系统通过 `FastIOx64.exe` 卸载 QXL 显卡驱动；通知 Host 还原配置（`OP_UNINSTALL_VIRTIO`）；清安装/自更新标志；备份 IP；设置标志 `FASTIO_UNINSTALL_NOT_FINISH`；kill CheckNewDevice；卸载模块更新组件；删自启/卸载注册项/产品目录/驱动文件/临时目录；非静默模式显示进度与完成对话框并强制重启。 | `<vmtool代码>/windows/sfvirtiouninst` | `%SystemRoot%\Temp\Sfp2v\<YYYYMMDD>\<YYYYMMDDHH>.log`；dump 至 `%SystemRoot%\Temp\Sfp2v` |
| sfMoniterProxyInstallSvr | `sfMoniterProxyInstallSvr.exe`（控制台服务，服务名同名） | 代理安装监控服务（PE 注入场景下的开机触发器）。单实例互斥，从注册表 Param 读取参数（默认 `/proxyinstall`），禁用自身与 sfProxyInsvmstoolsrv 服务（一次性运行），检测 CPUID 是否为 KVM/HCI，是则以 SYSTEM 权限 `CreateProcessAsUser` 调用 `%ProgramFiles%\Sangfor VMSTool\FastIO\VMOptimizationTools.exe <param>` 完成代理安装。 | `<vmtool代码>/windows/sfMoniterProxyInstallSvr` | `C:\Windows\temp\sfp2v\log\<YYYYMMDD>\sfMoniterProxyInstallSvr.log` |
| sfProxyInsvmstoolsrv | `sfProxyInsvmstoolsrv.exe`（Windows 服务，服务名同名） | 代理安装执行服务（PE 注入场景）。与 sfMoniterProxyInstallSvr 几乎同构：单实例互斥，读注册表 Param 参数（默认 `/proxyinstall`），禁用两个代理服务（一次性），CPUID 检测 KVM/HCI，`CreateProcessAsUser` 调用 `VMOptimizationTools.exe <param>`。两者为同一逻辑的不同服务名实现，用于 PE 注入后首次进入系统时触发 vmtools 安装。 | `<vmtool代码>/windows/sfProxyInsvmstoolsrv` | `C:\Windows\temp\sfp2v\log\<YYYYMMDD>\sfProxyInsvmstoolsvr.log` |

### 四、windows vmtools 其他模块（报表/VSS/工具）

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|----------|--------|--------|
| sfreportservice | `sfreportservice.exe`（Win32 服务，Unicode，服务名 `sf_report_service`） | 虚拟机 Guest 内报表服务：采集 CPU/内存/磁盘/网卡/GPU（NVAPI+ADL/DXGI/PDH）性能信息，protobuf-c 序列化后经 vm_ipc/VMChannel 上报宿主机；接收宿主机控制命令（版本上报、netinfo 查询、环境检测、防截屏"隔离狗"插件下载安装）。 | `<vmtool代码>/windows/sfreportservice（实现依赖 `windows/include`）` | `C:\Windows\Temp\SfReport\Log\sfreportservice.log`（前缀 `[sfp2v]`） |
| sfutil | `sfutil.sys` + `sfutil.pdb`（内核驱动，DDK build） | "Sangfor Utils driver" 内核工具驱动：创建设备 `\Device\SFUtil`/`\DosDevices\SFUtil`，提供 3 个 IOCTL：取版本（SFUTIL_GET_VERSION）、枚举 System 进程（pid 4）句柄并复制出指向 pagefile.sys 的文件句柄（SFUTIL_GET_PAGEFILE_HANDLE）、查询句柄对象名（SFUTIL_GET_HANDLE_NAME_INFO）。 | `<vmtool代码>/windows/sfutil（install/ 存放各 OS/架构预编译 sys）` | 无文件日志，仅 `DbgPrint/KdPrint`，前缀 `[SFUTIL]` |
| SangforQuiesceProvider | `SangforQuiesceProvider.dll`（ATL COM in-proc DLL） | VSS 静默备份一站式 DLL：①实现 VSS 软件快照提供程序 coclass `QuiesceVssProvider`（CLSID F18B748C-F257-4BB5-9429-33CE24B02F38，ProgID `SangforQuiesceProvider.QuiesceVssProv.1`，Provider ID af5140b1-dc0a-4019-ad50-c9d6cc6add9e）；②内置 VSS 请求端 `CQuiesceVssRequestor`（动态加载 vssapi.dll）；③COM+ 服务注册（应用"Sangfor Quiesce Provider"）。对外导出 `RegisterService/UnregisterService/DoVssFreezeRequest/DoVssThawRequest`。 | `<vmtool代码>/windows/SangforQuiesceProvider（行为实现主要在 `windows/include/src/`）` | `%SystemRoot%\Temp\Sfp2v\Log\<YYYYMMDD>\<pid>_<exe>_<YYYYMMDDHH>.log`（CXLog 按小时滚动） |
| VssRegister | `VssRegister.exe`（控制台） | 命令行注册工具：识别 `help`/`/quiesce-register`/`/quiesce-unregister`，LoadLibrary `SangforQuiesceProvider.dll`（`%ProgramFiles(x86)%\Sangfor VMSTool\ModulesUpdate\`）并 GetProcAddress 调用其 `RegisterService`/`UnregisterService`，用于拆装静默提供程序的 VSS/COM+ 注册。 | `<vmtool代码>/windows/VssRegister/VssRegister/` | `%SystemRoot%\Temp\Sfp2v\Log\<YYYYMMDD>\<pid>_VssRegister_<YYYYMMDDHH>.log` |
| vssSnapDll | `vssSnap2003.dll` / `vssSnapXP.dll` / `vssSnapVista.dll` / `vssSnapVista64.dll`（按 OS 配置） | 原生 VSS 快照 helper DLL（同一 vcproj 按配置编各 OS 版本），导出 6 个 `sfvss_*` 函数供迁移代理调用来创建/删除卷快照。 | `<vmtool代码>/windows/vssSnapDll（实现主体 `windows/include/p2vlm/vssSnapDll.cpp`）` | `%SystemRoot%\Temp\Sfp2v\Log\<YYYYMMDD>\<pid>_<exe>_<YYYYMMDDHH>.log` |
| vssSnapx64 | `vssSnapVista.exe`（Win32）/ `vssSnapVista64.exe`（x64）（控制台 EXE） | 名为快照实为 P2V 在线迁移代理的可执行前端：`_tmain` 校验参数 `CfgFile SvrIp AgtIp CliIp MigratePort` 后调 `p2vlmLiveMigration()`；经 `vssPlatformSpec.cpp` 按 OS 版本 LoadLibrary+GetProcAddress 加载 vssSnap*DLL 的全部 `sfvss_*` 导出做源盘快照。 | `<vmtool代码>/windows/vssSnapx64（依赖 `windows/include/p2vlm`）` | `%SystemRoot%\Temp\Sfp2v\Log\<YYYYMMDD>\<pid>_<exe>_<YYYYMMDDHH>.log`；崩溃 dump 目录同 `%SystemRoot%\Temp\Sfp2v` |
| DriveBoot | `DriveBoot.exe`（Win32 控制台） | 启动配置探测工具：读取注册表 `SYSTEM\Setup\SystemPartition` + GPT/MBR 扫描识别系统引导卷，检测默认/当前启动的引导加载器类型（BOOTMGR vs NTLDR），并调 `bcdedit.exe /v` 枚举 BCD 启动菜单；不加载驱动不引导系统。 | `<vmtool代码>/windows/DriveBoot（实现 `windows/include/DriveBoot.cpp`、`BcdeditBoot.cpp`）` | `%SystemRoot%\Temp\Sfp2v\Log\<YYYYMMDD>\<pid>_DriveBoot_<YYYYMMDDHH>.log` |
| DriveXml | `DriveXml.exe`（Win32 控制台，MFC+libevent+openssl+tinyxml） | 生成 P2V 迁移用的宿主硬件信息 XML 报告（根节点 `SFP2VInfo`，schema `SFP2VInfo.xsd`：CPU/内存/磁盘分区/引导配置/网络/PCI 槽位）；当前 `main` 仅做 WMI 查询（Win32_DiskDrive/Win32_PhysicalMemory）后提前 return，XML 生成入口 `XmlFormatSFP2VInfo` 未被当前 main 走到。 | `<vmtool代码>/windows/DriveXml（实现 `windows/include/DriveXml.cpp`）` | `%SystemRoot%\Temp\Sfp2v\Log\<YYYYMMDD>\<pid>_DriveXml_<YYYYMMDDHH>.log`；自动测试另有 `%SystemDrive%\auto_p2v_win.log/json` |

### 五、windows 工具与构建（含第三方库）

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 来源 | 日志文件 |
|--------|----------|----------|--------|--------|--------|
| 7zSfxMod（7z 自解压模块·Sangfor 修改版） | `7zsd_$(ConfigurationName).sfx`（如 `7zsd_All.sfx`） | 7-Zip SFX 自解压壳源码（C++，VS2008 编译，选 "ALL"-"Win32"，MASM 参与汇编）。集成了 LZMA/Deflate/AES/BCJ/PPMd 等解压算法与解压界面，用于制作 P2V 迁移工具/驱动包的自解压安装包（stub）。 | `windows/7zsfx/7zSfxMod` | 同上（内嵌第三方源码） | 无 |
| 7-Zip（源码依赖） | `7z.exe` / `7z.dll`（由外部编译） | 7zsfx 依赖的 7-Zip 解压缩库源码（Asm/C/CPP/DOC），供 7zSfxMod 抽取解压引擎；本仓库不直接产出。 | `windows/7zsfx/7-Zip` | 第三方（7-Zip 官方） | 无 |
| 7-ZIP SFX Maker 3.3 | `7-ZIP SFX Maker.exe`（VB2008 图形化 SFX 制作工具） | 图形化配置"7z 压缩包 + SFX stub + 图标/语言/元数据"合成自解压程序；随附 `Join.exe`、`ResHacker.exe`、`GoRC.exe`、`upx.exe`、`windres.exe` 等工具。 | `windows/7-ZIP SFX Maker 3.3 Source` | 第三方（Open Source 7-Zip SFX Maker 3.3） | 无 |
| grub4dos | `stage2/grldr`、`grub.exe`、`grldr.mbr`、`bootlace.com` 等 | 第三方 grub4dos 0.4.6a 引导器源码（GNU GRUB 的 DOS/BIOS 变体）。Sangfor 定制产物见 `bin/grub`（sfldr、sfldr.mbr、bootx64.efi、grub_md5），用于迁移启动引导。 | `windows/grub4dos-src` | 第三方（github.com/chenall/grub4dos 0.4.6a） | 无 |
| cert_sign（证书签名工具包） | 无编译产物（工具+证书物料） | 驱动/文件代码签名工具集：`signdrv.bat` 调用 `signtool.exe` 对 .sys/.cat 使用 VeriSign/VeriSign Class 3 证书 + 时间戳签名；`mycert.pfx`（密码 sanfor）为驱动签名证书；含各 CA 证书及已签名驱动样例。 | `windows/cert_sign` | - | 无 |
| wimlib-imagex | `wimlib-imagex`（Linux x86_64 可执行，预编译） | 第三方 wimlib 的 imagex 命令行工具，用于 WIM 镜像（如 `BOOT/WIN7PE.WIM`）的文件更新与重建（`update --rebuild`），WinPE 打包专用；运行时需配合 `LD_PRELOAD=libwim.so.15`。 | `windows/wimlib-imagex` | 第三方（wimlib） | 无 |
| jsoncpp 库 | `jsoncppMT.lib` / `JsonCppLibd.lib` / `jsoncppMD.lib` / `jsoncppVS2010MT.lib` | 第三方 JsonCpp JSON 解析库静态库工程（`jsoncpp.sln`/`jsoncpp.vcproj`），多个编译配置/VS 版本产出不同 lib，供 P2V 各模块链接。 | `windows/jsoncpp` | 第三方（JsonCpp） | 无 |
| lib（公共库目录） | `libcurl.lib`、`libevent.lib`/`libevent64.lib`、`libprotobuf64.lib`、`libcef.lib`、`libcef_dll_wrapper.lib`、`zlib.lib`、`cfgmgr32.lib`、`DIFxAPI.lib` 及 jsoncpp 系列 lib | 预编译的第三方/系统导入库汇总，链接给各 Windows 模块。`README.txt` 记录 libcurl 7.55.1（nmake 编译，依赖 openssl 1.0.2k）等来源与编译方式。 | `windows/lib` | 第三方（curl/libevent/protobuf/CEF/zlib 等）+ Sangfor 自编 | 无 |
| include（windows 公共头文件/源码库） | 编译期随源（不单独产出） | - | `<vmtool代码>/windows/include` | - | 无 |
| p2v.sln（VS2008 解决方案） | 各工程 exe/dll 落到 `windows/bin/`（含 `fastio/bin`、`fastio/ModulesUpdate` 等） | VS2008 解决方案，编排编译 18 个 Windows 工程：`winpe`、`zlib`、`sfp2vloader`/`sfp2vuninst`、`VirtioAutoInstall`/`sfvirtiouninst`/`VirtioInstallX64`/`CheckNewDevice`/`sfvirtioservice`、`sfp2vservice`/`sfp2vuninstservice`、`sfreportservice`、`sfp2v_cef`、`vssSnapDll`/`vssSnapx64`、`RestoreVMwareIp`、`sfProxyInsvmstoolsrv`、`sfMoniterProxyInstallSvr`。 | `<vmtool代码>/windows/p2v.sln（工程源在各模块子目录）` | - | 无 |
| build_vmtools.sh | `ModulesUpdate.zip`、`VMOptimizationTools.zip`、`VMOptimizationTools.iso` → `$INSTALLROOT/boot/local/iso`，并更新 `Update.XML` 的 MD5 | vmtools 打包脚本：先打 ModulesUpdate.zip、再 VMOptimizationTools.zip、最后 iso（xorrisofs 制作，含 autorun.inf/资源/驱动/证书/ModulesUpdate/各 exe）；维护 `bin/fastio/ModulesUpdate/Update.XML`（ModulesUpdate + VMOptimizationTools 两模块的版本与 MD5）。 | `<vmtool代码>/windows/build_vmtools.sh` | - | 无（echo 打印，成功标志 `build_ModulesUpdate_zip success...` / `...VMOptimizationTools.zip/iso success...`；异常走 err_exit 打印 error:） |
| build_winpe.sh | `WinPE.iso` | WinPE 打包：svn 取最新 WinPE 与 bin → 7z 解包 → wimlib 解 WIM → 用 `update_cmd.txt` 收集差异文件（Sangfor 工具 dll/exe、virtio 串口/磁盘驱动、delete-drivers.xml、BCDEDIT.EXE 等）→ `wimlib-imagex update --rebuild` 重建 WIM → genisoimage 重打 iso → diff 校验。 | `<vmtool代码>/windows/build_winpe.sh` | - | 无（diff 校验输出，成功标志 `WinPE.iso is ok!!!`） |
| windows/Makefile | 无（执行外部脚本） | `all` → `replace_p2v_product_name.sh`（用 `${PRODUCT_NAME:-HCI}` 批量替换源码中 REPLACE_PRODUCT_NAME）；`install` → `check_sign.sh`（签名校验）与 `check_svn_commit.sh`（SVN 提交校验，目前被注释）。 | `<vmtool代码>/windows/Makefile` | - | 无 |
| vmtools-windows.spec | vmtools-windows RPM（内含 3 个制品 + Update.XML 到 `/boot/local/iso`） | bello/RPM 打包描述：`%install` 阶段在 windows 目录设置 INSTALLROOT 后执行 `build_vmtools.sh`，把 iso 发布到 `$RPM_BUILD_ROOT`。 | `<vmtool代码>/windows/vmtools-windows.spec` | - | 无 |
| bin（二进制产物集） | 见描述列（数百个 exe/dll/sys/iso/包） | windows 二进制发布目录：CEF 运行时（libcef.dll/icudtl.dat/*.pak/ffmpegsumo.dll）、7z 工具、dbghelp/libcurl/OpenSSL 等运行库；`fastio/` 下：`VMOptimizationTools.exe`（主工具，autorun 自启）、`uninstall.exe`、`bin/` 下 `FastIOx64.exe`、sftoolservice.exe、CheckNewDevice.exe、RestoreVMwareIp.exe、XP/2003 兼容 exe、PsExec.exe、SangforPrivilegeElevateClient.dll，`ModulesUpdate/` 下模块更新服务器/代理与上报服务（SangforModulesUpdateServer.exe、SangforUpdateServer.exe、sangfor_vm_backup*.exe、sfreportservice.exe、sfProxyInsvmstoolsrv.exe、vin/proxyd 等）、各 VirtIO 驱动（netkvm/nusb3/vioscsi/vioserial/viostor/balloon/qxl 分 WinXP~Win10、x86/x64）+ `cert/`（SfVirtio SHA1/SHA256 签名证书）；`grub/`（sfldr/sfldr.mbr/bootx64.efi/grub_md5）；`driver/`、`e1000/`、`intelide/`（旧版供迁移注入）；`res/`（p2vResCH/EN/EN_US.xml 界面多语言资源）、`html/`（CEF UI）；版本文件 `version.ini=5.4.15.4.1`。 | `<vmtool代码>/windows/bin` | - | 运行时日志见下方功能列表 |

---

## 功能列表

### 一、linux 平台功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 | 成功日志 | 异常日志 |
|--------|----------|--------|----------|--------|----------|
| p2v server 启动 | p2vsvr (`server`/`svr`) | 监听 4000 端口，初始化 MigrateSvr 与 DiscoverySvr，按集群主备判断 working/maintenance 模式；提供 QMP 控制 socket `/sangfor/vt/p2v/server/qmp` | MigrateSvr、DiscoverySvr、QmpServer、libevent | `p2v server working in working mode`、`migrate svr session '%u\|%d' has established` | `migrate svr session '%u\%d' has disconnect,msg '%s'`；maintenance 模式直接回 `Mig_MaintenanceMode` |
| 客户端迁移请求处理 | p2vsvr `MigrateConn::OnRecvMsg` | 接收 `CliMsgMigrate`，解析 XML 获取 vmname/agent_id/storage_id/bandwidth，校验 IP 与 agent id，调用 `AddMigTask` 做并发排队，构造 `SvrMsgMigrate` 转发给 agent | MigrateSvr、AddMigTask、DiscoverySvr | `migrate svr session '%u\%d' has recv migrate request` | `agent id of ip(%s) is empty!`；`check msg param safe failed`；`exceed max conn num`（`Mig_MaxConnLimit`） |
| 迁移任务并发排队 | p2vsvr `MigrateSvr::AddMigTask/DelMigTask` | 按 agent_id 维护 `MigTaskMap`，同一 host 最大并发 `MigrateSvrMaxConn`(2)，超限返回 `Mig_MaxConnLimit`；可恢复错误延迟 15min 删除以支持断点续传 | MigrateSvr | `add new task to task_id(%s), cli(%s), task num:%lu` | `exceed max conn num(%d) of task_id(%s), add cli(%s) failed`；`cli(%s) already exist on task_id(%s)` |
| 连接 agent 并转发迁移消息 | p2vsvr `MigrateConn::Connect2Agent`/`MigrateAgtClient` | 服务端作为客户端连接 agent(4002)，把 `SvrMsgMigrate` 转发到 agent，接收 agent 的进度/磁盘信息回执并转发给客户端 | MigrateAgtClient、TcpMsgClient | `migrate svr agent '%u' '%d' established` | `migrate svr agent '%d' occur error,no '%d',msg '%s'`（`Mig_SvrNetAgtReadErr/WriteErr`） |
| 心跳维持 | p2vsvr `MigrateConn::OnTimeoutEvent` | 客户端/agent 各自心跳计数器（`MigrateHeartbeatCnt`=120），超时触发 `Mig_CliTimeout`/`Mig_AgtTimeout` | EventWrapper 定时器 | `migrate svr session '%u' send heartbeat msg fail`（异常时） | `migrate svr session '%u' '%lx' timeout '%u'`；`migrate svr session '%u' '%lx' agt timeout '%u'` |
| 迁移会话脚本钩子 | p2vsvr `MigrateConn::LogStartSession`/`OnCloseSession` | 通过 `p2v_util.sh util runscript` 异步执行 `/sf/etc/hook.d/migrate/start.d` 与 `stop.d` 脚本，记录迁移开始/结束日志 | CommUtil::AsyncProcess、p2v_util.sh | `invoke start script`/`invoke stop script`；`create process '%lx' cmdline:%s` | `The showname:%s parameter is illegal`；`The m_agent_ip_ parameter:%s is illegal` |
| QMP 控制接口 | p2vsvr `QmpServer`/`QmpClient` | 通过 unix socket 提供 list/listitem/kill/info/shutdown/log/set_conn_num 等管理命令；`qmp`/`aqmp`/`cqmp` 分别对应 server/agent/client | QmpServer、QmpDelegate | （由各 QmpClient 子类实现） | `excute command '%s' fail` |
| agent 迁移执行 | p2vsvr (`agt`/`agent` 模式) `MigrateAgtSvr`/`MigrateAgtConn` | 监听 4002 端口，接收 `SvrMsgMigrate`，根据 `migrate_type` 选择 `util migrate`/`util livemigrate`/`util cloudmigrate` 异步脚本，启动数据拷贝子进程；维护回收队列 `RecycleMap` 支持断点续传 | MigrateAgtSvr、AsyncProcess、p2v_util.sh、DiskCopyer、sfvdisk | `migrate agent session '%u\%d' has recv migrate request`；`create migrate process '%lx' cmdline:%s` | `migrate agent session '%u\%d' occur error,no '%d',msg '%s'`；`check msg param safe failed`；`migrate agt session '%u' '%lx' timeout '%u'` |
| agent 回收对象管理 | p2vsvr `MigrateAgtSvr::RecycleObj` | 保存已结束迁移会话的 diskinfo 与已拷贝偏移，供同客户端重连续传；超时(24h)/上限(10)清理 | MigrateAgtSvr | `add recycle obj with id '%lu',session id '%s',cli ip '%s'` | `recycle obj '%lu' is delete when recycle list is full`；`recycle obj '%lu' copyed NONE data,drop it` |
| 冷迁移数据拷贝 | p2vsvr `DiskCopyer`（`diskcopy` 工具） | 按 bitmap 从源磁盘读取数据，经环形缓冲读写线程，通过 sendfile 写入 nbd 设备（sfvdisk 暴露的 qcow2）；支持跳过坏扇区、进度上报、坏扇区导出 | DiskCopyer、circle_buf、sfvdisk.ko、bitmap | `start to copy disk '%s' with offset '%lu'`；`copyed %lu,igro %lu,total %lu %f` | `Read '%d' '%lu\%d\%d'fail`；`sendfile '%d\%d' '%lu'fail`；`fsync fail, err: %d`；`failed to open bitmap: %s` |
| 热迁移(livemigrate) | p2vsvr `MigrateAgtCli`（`livemigrate` 工具） | agent 侧主动连接客户端拉取增量数据，写入 qcow2 nbd 设备，统计 64K 对齐情况，更新迁移状态 | MigrateAgtCli、TcpMsgClient、qcow2-nbd | `LiveMigrateAgent init. qcow2nbd:%s ...`；`Connection established!`；`Send msg successful, diskid=%s` | `failed to connect to '%s', port '%d'`；`failed to write data! offset: %lu`；`open '%s' fail` |
| 客户端（`cli`/`client`） | p2vsvr `MigrateCli` | 接收 server ip/agent ip/conf，初始化 nbd 与配置，连接 server，状态机 Stage_Null→Connecting→Running→Finished，失败按 `MigrateCliRetryIntervalSecond`(60s) 重试 `MigrateCliRetryCount` 次 | MigrateCli、TcpMsgClient、QmpServer | （连接成功进入 Running） | `reinit nbd server fail`；`do NOT need retry with event '%s' error '%s'`；`migrate svr session '%u' '%lx' timeout` |
| 客户端代理（`cliagt`） | p2vsvr `MigrateCliAgtSvr`/`MigrateCliAgtConn` | 监听 4003 端口，响应 server 的 `Svr2CliMsgMachineInfoReq`/`ComMsgBitmapStart`/`Svr2CliMsgStartMigReq`；上报机器信息、发送磁盘 bitmap、启动迁移客户端子进程；内置 UDP 广播探测 VMP 版本 | MigrateCliAgtSvr、CliProbeSvr、p2v_util.sh | `StartMigrate...`；`vmp %s answer: %s` | `vmp %s is unreachable!`；`StartMigrate() failed!`；`invalid msg type: %s` |
| VMP 探测（`detectvmp`） | p2vsvr `CliProbeSvr` | UDP 广播 `VMPWRU`/`IMHERE` 探测 VMP 版本与可达性，探测重试 45 次 | CliProbeSvr | `vmp %s answer: %s` | `vmp %s is unreachable!`；`Failed to send hello to vmp %s!` |
| bitmap 接收器（`bitmap`） | p2vsvr `BitmapReceiver` | 拉起 PE 虚拟机或直连 TCP，从客户端获取磁盘 bitmap 文件（含 MD5 校验），用于增量迁移 | BitmapReceiver、VmChannelClient、TcpChannelClient | `start bitmap receiver,retrys '%u'`；`recv serial bitmap with id '%s' succuss` | `can NOT recv serial bitmap with id '%s'`；`recv serial bitmap with id '%s' fail,retry '%u'` |
| OVA 兼容处理（`ovacompat`） | p2vsvr `OvaCompat` | 拉起 PE 虚拟机通过 vmchannel 修复导入 OVA 的 qcow2 系统盘注册表/启动配置，支持 Normal/Vmware/AdaptVirtio 三种来源 | OvaCompat、VmChannelClient | `start vmchannel receiver,retrys '%u'`；`recv serial response with id '%s' succuss` | `recv serial response with id '%s' fail,retry '%u'` |
| msg2cli 通知（`msg2cli`） | p2vsvr `MsgToCli` | 向 linux 迁移客户端下发 `GET_MACHINE_INFO`/`START_MIGRATE` 命令并接收响应 | MsgToCli、TcpMsgClient | （连接建立后发送请求） | `ParseArg() failed!`；`new MsgToCli() failed!` |
| 磁盘解析（`disk`/`parse`） | p2vsvr `disk_parse` | 解析磁盘 MBR/GPT 分区表，输出磁盘 identifier，用于迁移前磁盘识别 | disk_parse.cpp | （返回 identifier） | （未明确日志） |
| 动态磁盘检测（`dynamic`） | p2vsvr `disk_dynamic_check` | 判断指定磁盘是否为 windows 动态磁盘 | disk_parse.cpp | （返回 0/非 0） | （未明确日志） |
| KVM 平台检测（`detectkvm`） | p2vsvr `IsRunningInKVM` | 通过 cpuid 读取 hypervisor 标识字符串判断是否运行在 KVM（兼容 Microsoft Hv 嵌套场景） | kvm_detect.cpp | （返回 true/false） | （无日志） |
| sfvdisk 虚拟磁盘管理（`sfvdisk`/`sfvd`） | p2vsvr `sfvdiskutil.cpp` + 内核驱动 | 通过 IOCTL 加载/删除/查询 sfvdisk 虚拟磁盘，读取磁盘文件校验信息（magic 0x44564653） | sfvdisk.ko、tinyxml | `read offset %llu success!` | `Invalid Magic Number!0x%X`；`Invalid disk identifyer`；`open disk %s failed!` |
| copysize 计算（`copysize`） | p2vsvr `DiskCopyer::CalcCopySizeFromBitmap` | 从 bitmap 文件统计需要拷贝的字节数 | DiskCopyer | （打印字节数） | `failed to open bitmap: %s`；`file size error!` |
| 自动化测试日志 | p2vsvr `AutoLog*` 宏 | 向 `/cfs/auto_p2v_vmp.json`、`/cfs/auto_p2v_agent.json` 写入 JSON 格式自动化测试结果 | logging.h | `AutoLogProgress` 写 success=1 | `AutoLogErr` 写 success=0 |

### 二、windows p2v 相关功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 | 成功日志 | 异常日志 |
|--------|----------|--------|----------|--------|----------|
| 受保护文件链表管理 | sfp2vdriver | 维护 `g_ProtectFileList` 链表，通过 IOCTL 增/删/枚举受保护文件句柄，防止迁移期间源盘关键文件被改动 | sfp2vloader | DbgPrint `SFP2V: IRP_MJ_CREATE` | 无显式错误码回传 |
| 驱动分发 | sfp2vdriver | DriverEntry 注册 IRP_MJ_CREATE/CLOSE/SHUTDOWN/DEVICE_CONTROL 派发例程 SFP2VDispatch，处理用户态 IO 请求 | sfp2vloader | `SFP2V: IRP_MJ_*` 调试串 | IOCTL METHOD_NEITHER 缓冲校验失败返回错误 |
| 文件存在性保护查询 | sfp2vdriver | `IsFileExistProtect` 在链表中查找文件名，命中则返回已打开句柄，避免重复打开 | - | - | - |
| 驱动安装/启动/停止/卸载 | sfp2vloader | 通过 SCM 安装 sfp2v.sys 内核驱动或安装服务，支持 `-start/-stop/-remove/-install/-instservice` 命令行 | sfp2vdriver（被加载） | StartDriver/InstallDriver 返回成功 | `OpenSCManager failed!` |
| E1000 网卡驱动安装 | sfp2vservice | `TryInstallE1000Driver` 安装 E1000 82540EM 网卡驱动，使迁移后虚拟机网卡可用 | - | LogEvent `TryInstallE1000Driver() success.` | LogEvent `TryInstallE1000Driver() failed.` |
| IP 配置备份/恢复 | sfp2vservice | `NetworkAdapterMng.Backup` 在迁移后首启备份当前网卡 IP（迁移后写入注册表 `Software\Sangfor\Backup`），下次启动恢复；FastIO 适配器场景跳过 | - | LogEvent `Backup IP success!` / `Backuping IP...` | Backup 返回失败时 LogEvent |
| 设备修复 | sfp2vservice | `DeviceRepair` 修复迁移后异常设备（未知设备/黄叹号），重新枚举安装 | - | - | - |
| diskpart 磁盘处理 | sfp2vservice | 调用 diskpart 脚本对磁盘做清理/转换等处理 | - | - | - |
| FastIO 适配器判断 | sfp2vservice | 读注册表 `SANGFOR_VMP_REG\SANGFOR_FASTIO_ADAPTERS`，若启用则跳过 IP 备份恢复 | - | LogInfo `FastIO adapters is select, do not backup/restore ipconfig.` | - |
| SEH 异常转储 | sfp2vservice / sfp2v_cef / sfp2vuninst / sfp2vuninstservice | CSEHException 捕获崩溃，写 minidump 至 `%SystemRoot%\Temp\Sfp2v` | - | - | 崩溃时生成 .dmp |
| P2V 卸载向导 | sfp2vuninst | MFC 对话框引导用户卸载 p2v 组件，调起 sfp2vuninstservice 执行特权卸载 | sfp2vuninstservice | - | - |
| 特权卸载服务 | sfp2vuninstservice | 停止/删除 sfp2vservice、sfp2vdriver 等服务，清理文件/注册表残留 | sfp2vservice, sfp2vdriver | ReportEvent | ReportEvent |
| CEF 迁移主 UI | sfp2v_cef | 基于 CEF3 渲染本地 Web 向导页，JS 与 C++ 通过 js_delegate/bind_msg_handler/dom_msg_handler/windows_msg_handler 双向通信 | sfp2vservice, sfp2vuninstservice, winpe | - | - |
| 迁移参数生成 | sfp2v_cef (sfp2v_view) | 生成 p2vparams（kernel=.../SangforVMS/<vm>, initrd=.../SangforVMS/<rd>, vmpiso=.../SangforVMS/VMP.iso），写入 grub menu.lst / boot.ini / BCD 引导项 | winpe | - | `NotifyConformRes("vmpnetwork", false, szLog)` 失败提示 |
| SangforVMS 工作目录准备 | sfp2v_cef (sfp2v_view) | 在 `%SystemDrive%\SangforVMS` 下准备内核/initrd/VMP.iso/menu.lst 等 PE 引导文件，供重启后进入 PE 迁移 | winpe | - | - |
| 引导项修改 | sfp2v_cef (sfp2v_view) | 修改 boot.ini(BCD)/grub menu.lst 加入 SangforVMS 启动项，重启进入 PE；支持 `search --no-floppy -f /SangforVMS/<vm> --set=root` | - | - | - |
| 调起卸载服务 | sfp2v_cef (sfp2v_view) | 通过 `%Systemroot%\system32\sfp2vuninstservice.exe` 启动卸载服务 | sfp2vuninstservice | - | - |
| 自动化测试输出 | sfp2v_cef (sfp2v_cefDlg) | 展开 `AUTO_TEST_LOG`(`%SystemDrive%\auto_p2v_win.log`) / `AUTO_TEST_RESULT`(`%SystemDrive%\auto_p2v_win.json`) 写入自动化测试结果 | - | AutoSucceeded WriteAutoJson `{"success":1,...}` | AutoFailed WriteAutoJson `{"success":0,...}` |
| 进度上报 | sfp2v_cef (cef_msg_thread/Progress) | 接收 winpe 经 protobuf 上报的迁移进度，转发给 CEF 前端展示 | winpe | - | - |
| 物理盘枚举 | P2VPE | `GetAllPresentDisks` 枚举系统所有物理盘及系统盘号 | - | - | P2V_ERR `GetAllPresentDisks() has error...` |
| 动态盘检测 | P2VPE | `CheckDynamicDisk` 检测每块物理盘是否为动态盘，不支持动态盘迁移 | - | - | P2V_ERR `is dynamic-disk, not supporting.` |
| P2V 兼容性修改 | P2VPE | `P2VCompatModify` 对系统盘做 P2V 兼容性预处理（修正分区/引导属性） | - | - | P2V_ERR `P2VCompatModify() failed...` |
| 磁盘布局位图生成 | P2VPE | 为每块物理盘生成 `DRIVE_LAYOUT_BITMAP_INFO`（分区-盘符映射位图），交后台 p2vsvr 规划迁移 | - | - | - |
| PE 磁盘扫描/迁移执行 | winpe | 在自定义 WinPE 中扫描磁盘，通过 protobuf 与 HCI 后台通信，按指令读写源/目标盘块数据完成迁移 | sfp2vdriver, P2V_pack（打包） | WriteLog 落 winpe.log | `CreateFile of winpe.log is fail. Err:%u` / `WriteFile of winpe.log is fail. Err:%u` |
| PE 日志回传 | winpe (logging_imp) | WriteLog 既落地 winpe.log 又经 ComMsgLog protobuf 回传后台（s_logcb 回调） | - | - | s_szlogpath 为空时跳过本地落盘 |
| VMware IP 恢复 | RestoreVMwareIp | 读取迁移前备份的 VMware 网卡 IP 配置，在纳管后的虚拟机内恢复原 IP | sfp2vservice（IP 备份） | LogInfo `NICBackupNum:%u \| AdapterNum:%u` / `%s may be restored` | LogWarn `Can not Restore IP` / `Restore Adapter is timeout!` |
| 命令执行辅助 | RestoreVMwareIp (VmwareIpHelper) | CreateProcess 执行 netsh/ipconfig 等命令恢复 IP | - | LogInfo `Create Process success CmdLine=%s` | LogInfo `CreateProcess failed, CmdLine=%s, error code=%d` |

### 三、windows vmtools 安装相关功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 | 成功日志 | 异常日志 |
|--------|----------|--------|----------|--------|----------|
| 管理员权限校验 | sfvirtioinstall | `OnInitDialog` 中 `IsProcessRunAsAdmin` 校验，非管理员弹框退出 | 无 | (无显式成功日志) | `请以管理员权限运行本程序!`/`Please run this program as an administrator.` |
| 系统版本校验 | sfvirtioinstall | `GetTargetSystemVersion` 校验支持的 OS（03/08/12/16/19/22/xp/win7/8/10/11） | 无 | (继续执行) | `不支持的操作系统!`/MSG_SANGFOR_P2V_10 |
| 单实例互斥 | sfvirtioinstall | `CreateMutex(FASTIO_MUTEX)`，已存在则退出 | 无 | `Error!Already has a object running` | (同成功日志为错误) |
| 资源文件拷贝 | sfvirtioinstall | `CopyResourceFile` 拷贝资源到 System32 | 无 | (继续) | `无法复制资源文件到System32目录...`/`Cannot copy resource file to local disk` |
| 禁用代理安装服务 | sfvirtioinstall | `DisableProxyInsFunSrv` 删除/禁用 sfProxyInsvmstoolsrv 与 sfMoniterProxyInstallSvr 注册表 | 无 | `RegDeleteKeyA of ... is Success.` | `DisableSvr of ProxyInstall is fail.`/`DisableSvr of MoniterProxyInstall is fail.` |
| 命令行参数解析 | sfvirtioinstall | 解析 `/quiet` `/updatenetwork` `/autoupdate` `/proxyinstall` `/scmtinstall` `/peinstall`，设置 bQuiet/dwOp/全局标志 | 无 | (设置标志) | `nArgs is 2, %s is unknow!`/`invalid parameters! nArgs=%d` |
| virtio 驱动全量安装 | sfvirtioinstall | `InstallThread→InstallVirtioDriver→VirtioInstall`：EnvInit、InstallEnvClean、CopyFileToSystemDir、InstallBeforeReboot（证书/blk/scsi/ser/net/balloon/usb/qxl 驱动+服务+自启+IP备份）、RegisterAutoDeviceCheck、RestartReportService；CDROM 模式拷贝后从产品目录重启进程 | VirtioInstallX64（64位驱动）、sfvirtioservice、sfvirtionewdevicedetect、sfreportservice | `InstallVirtioDriver`/`Set virtio install flag to <FINAL_TRY>`/`Flushing Register cache...`/`Flushing Data to Disk...` | `Install hook failed`/`Install virtio failed, enable modules update`/各 VIRTIO_INSTALL_*_FAILED 错误码对应 MSG_SANGFOR_P2V_* |
| 自动更新（仅网络） | sfvirtioinstall | `/updatenetwork` 走 `UpdateDriver(UPDATE_ONLY_NETWORK)` 仅更新 netkvm | VirtioInstallX64 | `Netkvm already installed, just update...` | `cannot install hook`/UpdateDriver 返回非 0 |
| 自动更新（全量） | sfvirtioinstall | `/autoupdate` 走 `UpdateFastIO(UPDATE_WITHOUT_NETWORK)`；已安装（FINAL_TRY+有 virtio-blk）走 `UpdateFastIO(UPDATE_ALL)` | VirtioInstallX64 | `FastIO already installed, just update...` | `Install virtio failed, enable modules update` |
| 安装结果上报 | sfvirtioinstall | `CheckInstallResult` 按 dwRetVal 映射 MSG_SANGFOR_P2V_*，`ReportInstallResult` 写 `C:\Windows\Temp\VMOptimizationToolsInstallResult` | 无 | (成功时删除 REPORT_FILE_PATH) | `Delete %s failed, error code=%d` |
| 安装完成/重启 | sfvirtioinstall | 非静默弹 CFinishInstall 对话框，点确定 `RebootSystem(TRUE)`；proxyinstall 模式直接强制重启；预装模式设 FINAL_TRY 并 EnableModulesUpdate | 无 | `RebootSystem force!`/`Set virtio install flag to <FINAL_TRY>` | `RebootSystem`（失败） |
| 64 位驱动安装 | VirtioInstallX64 | `/virtioinstall <inf> <hwid>`：InstallHook + InstallVirBlk 或 DoUpdateDriverForPlugAndPlayDevices，完成后 UninstallHook | sfvirtioinstall（被调用） | `Starting Install Virtio In arch64...`/`Install PnP Device In Arch64 success`/`Install sys64 virtioblk device success` | `InstallHook failed`/`Install PnP Device In Arch64 fail`/`Install sys64 virtioblk device failed` |
| 64 位设备修复 | VirtioInstallX64 | `/devrepair [/force] <hwid>`：DeviceRepair 修复 virtio 网卡或串口设备 | 无 | (DeviceRepair 内部日志) | `Lack of Parameter when doing netrepair` |
| 64 位 VGA 启用 | VirtioInstallX64 | `/virtiouninstall`：EnableVGADriver 切换 QXL 回 VGA | 无 | (继续) | (无显式) |
| VSS Quiesce 注册/注销 | VirtioInstallX64 | `/quiesce-register`、`/quiesce-unregister` 调用 QuiesceRegister 注册/注销 VSS 快照提供者 | SangforQuiesceProvider | `Success to register quiesce provider on x64.`/`Success to unregister quiesce provider on x64.` | `Failed to register quiesce provider on x64.`/`Failed to unregister quiesce provider on x64.` |
| OEM 名查询 | VirtioInstallX64 | `GetOEMNameByHardwareID` 通过注册表 Enum→Class 查询硬件 ID 对应的 OEM inf 文件名 | 无 | `read InfPath success! InfPath=%s` | `Open %s for Read failed`/`driverStr length is 0!` |
| 开机 IP 还原 | sfvirtioservice | SangforService 按 dwVirtioFlag 状态机执行 `RestoreIPConfig`（轮询扫描硬件、NetworkAdapterMng.CheckRestore/Restore），失败则 PreDeviceRepair 删设备重装驱动后重试 | sfvirtionewdevicedetect | `start to RestoreIPConfig For %s...`/`No need to restore`/`Scan hardware timeout!` | `Restore IP failed, exit`/`Cannot find virtio net, may in physical. no need to restore` |
| 平台迁移检测与处理 | sfvirtioservice | Run 中比较 `dwCurrentPlatform` vs `dwLastPlatform`，不同则 `EnableModulesUpdate` + `CheckDiskStatus` + `RestoreIPConfig`(partly,byMac) | 无 | `Virtual Platform Migrate, need to Restore IP Config` | (无显式) |
| HCI/VMware 服务切换 | sfvirtioservice | `DetectKVM` 判定 HCI，HCI 下 `StopVMwareServices`+`StartSangforServices`，非 HCI 反之 | 无 | `The paltform is HCI`/`The paltform is not HCI` | `StartVMwareServices() is failed!`/`StopSangforServices() is failed!` |
| 磁盘状态修复 | sfvirtioservice | `CheckDiskStatus` 设置离线盘为在线，`CheckDiskReadOnly` 清除只读属性 | 无 | `Disk %u is online!`/`Clear Disk %u readonly success!` | `Set Disk %u online failed!`/`Clear Disk %u readonly attributes failed!` |
| virtio-blk 注册表修复 | sfvirtioservice | `FixVirtioblkRegistry` + `RemoveStartOverrideReg`（win10/2012/8）修复 7B 蓝屏 | 无 | (内部日志) | `RemoveStartOverrideReg() failed` |
| 串口设备修复 | sfvirtioservice | `s_get_serial_device_path` 失败则 PreDeviceRepair 修复串口 | 无 | (继续) | `s_get_serial_device_path error, repair it` |
| 自动登录账户创建/删除 | sfvirtioservice | FASTIO_AUTO_LOGIN 下 `CreateAccountThenReboot` 创建账户并重启；安装完成后 `WaitToDeleteUsrProfile` 等信号删除用户目录 | 无 | `Set install flag to <FINISHED>, create account then reboot`/`Recv DEL sangfor account dir signal` | `CreateNetUserAccount failed`/`Cannot get net user account` |
| IP 接口监控 | sfvirtioservice | `IpInterfaceMonitor` 线程，`NotifyAddrChange` 触发 `BackupIPConfig`（10s 间隔节流），50 次错误退出 | 无 | `Starting to monitor interface state...`/`ip change...` | `NotifyAddrChange error...`/`NotifyAddrChange error occur more than 50 times, exit` |
| 调用新设备检测 | sfvirtioservice | Run 中 `RunCheckNewDevice` 启动 CheckNewDevice.exe | sfvirtionewdevicedetect | `RunCheckNewDevice success` | `RunCheckNewDevice failed` |
| 过期日志清理 | sfvirtioservice | `CleanExpiredLogDir` | 无 | (内部) | (内部) |
| 新设备扫描与驱动安装 | sfvirtionewdevicedetect | `DetectionLoop` 周期(30s)扫描 `NetworkAdapterScan`，对比注册表 DeviceNumber，新增则 `DisableFoundNewHarewareWizardByForce` + `InstallDeviceDriver`(DoInstallVirtioNetOrSer TYPE_VIRTIO_NET) | VirtioInstallX64 | `Scan for new network device for the %d time`/`Update network device nubmer to:%d` | `Can not find fastio device, just exit!`/`InstallDeviceDriver failed, CurDevNum=%d, PreDevNum=%d` |
| 设备变更通知处理 | sfvirtionewdevicedetect | `OnDeviceChange` 处理 `DBT_DEVICEARRIVAL`/`DBT_DEVNODES_CHANGED`，触发 `HandleDevceInstall` 线程 | 无 | `DBT_DEVICEARRIVAL`/`DBT_DEVNODES_CHANGED` | `RegisterDeviceNotification failed`/`CreateThread Failed` |
| 鼠标精确度修正 | sfvirtionewdevicedetect | `/update` 参数下 `SystemParametersInfo(SPI_SETMOUSE)` 恢复鼠标默认设置 | 无 | `SystemParametersInfo success` | `SystemParametersInfo failed code=%d` |
| 卸载-通知 Host | sfvirtiouninst | `VirtioUninstall` 中 `NotifyHost(OP_UNINSTALL_VIRTIO)` 通知 Host 还原虚拟机配置 | 无 | `FastIO Uninstall...` | `NotifyHost failed, code=%u`；VIRTIO_VM_IN_PROTECT_MODE → `还原模式下无法卸载` |
| 卸载-IP 备份与标志 | sfvirtiouninst | `BackupIPConfig` + `RegisterSftoolService` + `SetVirtioInstallFlag(UNINSTALL_NOT_FINISH)` | sfvirtioservice | `Register sftoolservice...` | `SetVirtioInstallFlag to '<flag>' failed!` |
| 卸载-模块/注册表/文件清理 | sfvirtiouninst | `UninstallModulesUpdate`、`UnRegisterAutoDeviceCheck`、`DisableAutoRun`、`UnRegisterUninstallProgram`、`DeleteDirectory(ProductDir)`、`DeleteVirtioDriver`、`DeleteModTempPath` | sfvirtioservice（后续 IP 还原依赖） | `Uninstall Modules update...`/`Delete Register...`/`Delete FastIO Driver...`/`Uninstall virtio success` | `Delete Register failed`/`DeleteModTempPath falied` |
| 卸载-64 位驱动卸载 | sfvirtiouninst | 64 位系统 `CreateProcessToUninstallDriver(ProductDir, FastIOx64.exe)` | VirtioInstallX64 | `Uninstall driver in Arch64` | (调用失败) |
| 代理-KVM 环境检测 | sfMoniterProxyInstallSvr / sfProxyInsvmstoolsrv | `RuningInHCI` 通过 CPUID(0x40000000/0x40000100) 比对 `KVMKVMKVM`/`Microsoft Hv` 判断是否 HCI | 无 | (返回 true 进入安装) | `Proxy service running is not HCI.` |
| 代理-触发 vmtools 安装 | sfMoniterProxyInstallSvr / sfProxyInsvmstoolsrv | `DoInstallVMSTool`：以 SYSTEM 权限 `CreateProcessAsUser` 调用 `VMOptimizationTools.exe <param>` | sfvirtioinstall | `VMSTOOL path=...`/`start to install VMSTool by command ...` | `File(%s) is not exits`/`CreateProcessAsUser is fail.Err:%u`/`DoInstallVMSTool is fail.` |
| 代理-自禁用（一次性） | sfMoniterProxyInstallSvr / sfProxyInsvmstoolsrv | `DisableProxyInsFunSrv` 删除/禁用两个代理服务注册表，确保仅运行一次 | 无 | `RegDeleteKeyA of ... is Success.` | `DisableSvr of ProxyInstall is fail.`/`DisableSvr of MoniterProxyInstall is fail.` |
| 代理-单实例互斥 | sfMoniterProxyInstallSvr / sfProxyInsvmstoolsrv | `OpenEvent`/`CreateEvent(Global\RunProxyInsallvmstoolSingleInstance)` | 无 | (创建事件继续) | `it has a instance running.` |

### 四、windows vmtools 其他模块功能（报表/VSS/工具）

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 | 成功日志 | 异常日志 |
|--------|----------|--------|----------|--------|----------|
| 服务启动/主循环 | sfreportservice | `_tWinMain→ServiceMain→Run→StartVChannelServerThread→StartService`；`vm_ipc_init(VMODID_GUEST)` 注册各消息回调，跑 `cl_event_loop_once` | vm_ipc/vsmp 通道 | 无明确标记 | `get guest duid fail`（getinfoandprotobuf.cpp:2782） |
| Guest 数据周期上报 | sfreportservice | `SendInfo` 汇总 CPU/内存/磁盘/网卡/GPU 到 `s_guestMsg`，protobuf 编码发 `MSGID_SEND_GUEST_DATA`(10003) | vm_ipc、PDH、NVAPI、ADL | `Start send data pkg!`（:3060） | `LogError GetSystemTimes failed / PdhOpenQuery failed / PdhAddCounter failed:0x%x` |
| 版本上报 | sfreportservice | `SendVersion` 发 `MSGID_SEND_VERSION`(10001) | vm_ipc | 无明确标记 | 无 |
| 网卡信息上报 | sfreportservice | `Query_netinfo_fn`/`netinfo_send_to_host`，发 `MSGID_SEND_NETINFO`(10202) | vm_ipc | `send data req info success`（:4575） | 无明确 |
| GPU 使用率采集 | sfreportservice | NVIDIA 经 NVAPI（nvapi.dll: Initialize/EnumPhysicalGPUs/GPU_GetUsages），AMD 经 ADL+DXGI+PDH（phys3d/high3d）；输出 gpu_cnt/usage/显存 | nvapi.dll、ati ADL、DXGI、PDH | `[GetVGPUInfo] gpu_cnt=%d, gpu_usage=%u...`（:1883）；AMD `adapter info:%s vid...` | NVAPI 各步 `LoadLibraryW of nvapi.dll is fail / NvAPI_Initialize is fail...`；AMD 各步 `Load amd ati dll fail / Init amd gpu usege fail` |
| 环境检测（安全检查单） | sfreportservice | 控制命令触发 `check_vm_env_app`，按规则文件 `\RegRuleCH.dat`/`\RegRuleEN.dat` 扫描风险项并弹窗提示（去重 `%windir%\temp\WarnOnce.txt`） | 注册表规则库 | `IsActivedPlatform is succ.IsActived:%d`（:4208） | `LogError ...`（check_vm_env.cpp 各分支） |
| 控制命令执行/插件安装 | sfreportservice | `ExcuteControlCmd`（:4094）处理 flush注册表/磁盘、环境检测、`install_aops` 插件下载→`WriteDataToFile`→MD5 校验→`CreateProcess` 执行 | vm_ipc、md5.c | `WriteDataToFile success`（:4448）；`check md5 success, md5:%s`（:4479）；`create process success`（:4503） | `Write data to file error: 0x%x`（:4391）；`create process` LogWarn |
| 心跳/热插拔监测 | sfreportservice | 心跳：CPUID `KVM_VM_HEART_CMD`(0x4fff0001)（:4877）；热插拔：`ReportHandleWinProcMessage` 处理设备消息（:2013） | CPUID、WM_DEVICECHANGE | `recv device change message...event type:0x%X`（:2013） | 无明确 |
| 设备/版本/句柄查询驱动能力 | sfutil | `DriverEntry` 创建设备；IOCTL `SFUTIL_GET_VERSION`(0x00)/`SFUTIL_GET_PAGEFILE_HANDLE`(0x01)/`SFUTIL_GET_HANDLE_NAME_INFO`(0x02) 由 `SFUtilDeviceControl` 分发 | 内核 API（IoCreateDevice、ZwQuerySystemInformation 等） | `Welcome to SFUtil!`；`Get vertion :%d`；`GetPagefileHandle success...`；`ZwQueryObjectNameInfomation query... Name:%wZ` | `IoCreateDevice failed!Code:0x%X`；`Need more output buffer!`；`Unknow device_io_control request:%X` |
| 静默提供程序注册/反注册 | SangforQuiesceProvider | `RegisterService`/`UnregisterService`→`ServiceManager::Register`/`Unregister`→`ComService::RegisterProvider`（建 COM+ 应用/服务"Sangfor Quiesce Provider"、InstallComponent 本 DLL）→`RegisterProviderToVSS`（IVssAdmin::RegisterProvider，容忍 VSS_E_PROVIDER_ALREADY_REGISTERED） | COM+、VSS SDK（vssapi）、SCM | `Start to RegisterService.`；`Succeed to register vss provider to the COM+ Service.` | `COM+ Event System service disable.`；`Volume Shadow Copy service stopped.`；`Porvider service unregister.` |
| 冻结/解冻请求 | SangforQuiesceProvider | `DoVssFreezeRequest`/`DoVssThawRequest`→`ServiceManager::Freeze`/`Thaw`→`QuiesceClient::DoRequestorFreeze`/`Thaw`→`CQuiesceVssRequestor` 冻结窗口内等待/发事件；未注册 Provider 时先 `RegisterProviderToVSS` | VSS、全局事件 | `Vss freeze successed.`（QuiesceVssRequestor.cpp:446） | `... service disable/stopped/unregister.` 各服务检查失败分支 |
| VSS 提供程序快照提交 | SangforQuiesceProvider | coclass `CQuiesceVssProvider::CommitSnapshots`：SetEvent(`Global\QuiesceEvent-frozen`)告知请求端已冻结，等 thaw 事件，60s 超时 SetEvent(timeout)；`IsVolumeSupported` 探测 frozen 事件存在性 | Windows VSS（按 CLSID 实例化） | 无明确 | 超时日志（timeout 事件） |
| VSS 请求端建备份集 | SangforQuiesceProvider | `CQuiesceVssRequestor::CreateSnapshotSet`：InitVssBackup(LoadLibrary vssapi.dll)→GatherWriterMetadata→AddComponents→StartSnapshotSet→遍历固定盘 AddToSnapshotSet(vol, PROVIDER_ID)→PrepareForBackup→DoSnapshotSet，随后等 frozen 事件 | vssapi.dll、VSS | 同上 `Vss freeze successed.` | `CreateVssBackupComponents failed...` 等各步 LogError |
| VSS 注册命令行工具 | VssRegister | `main` 解析参数调 `QuiesceRegister::Register`/`UnRegister`（LoadLibrary 后调 `RegisterService`/`UnregisterService`） | SangforQuiesceProvider.dll | `Success to register quiesce provider on x64.`（main.cpp:41） | `argc params not correct.`；`Failed to register quiesce provider on x64.`；`Run unknow cmd name: %s` |
| 快照创建/删除/属性（原生 VSS） | vssSnapDll | 导出 6 个 `sfvss_*`：CreateSnapshot（PrepareForBackup→DoSnapshotSet）、CreateSnapshotSet、AddToSnapshotSet（默认 provider）、DeleteShapshot、GetSnapshotProp、ReleaseInterface | VSS（vssapi/VssApi.lib） | `Preparing for backup...`/`Taking snapshots...`（vssSnapDll.cpp:104/126） | `[sfvss_CreateSnapshotSet]Invalid param`；`CreateVssBackupComponents failed, code=0x%x` |
| P2V 在线迁移前端 | vssSnapx64 | `_tmain` 用参数调 `p2vlmLiveMigration()`；`vssPlatformSpec.cpp` 按 OS 加载 vssSnap2003/XP/Vista/Vista64 DLL 的 `sfvss_*` 做迁移源盘快照 | vssSnapDll(sfvss_*)、p2vlm 迁移库(lib) | `Migration success, Goodbye!`（vssSnapVista64.cpp:37） | `Usage: %s CfgFile SvrIp AgtIp CliIp MigratePort`；`GetProcAddress of 'sfvss_CreateSnapshot' failed...` |
| 引导配置探测 | DriveBoot | `GetSystemBootInfo`（注册表 SystemPartition+GPT/MBR 扫描引导卷、默认/当前引导类型 BootMgr vs NTLDR）→ `GetBootMgrSystemList`（bcdedit.exe /v 解析 BCD 菜单） | bcdedit.exe | `No more Boot Entry to be parsed.`（BcdeditBoot.cpp:324） | `GetSystemBootInfo() failed.`（main.cpp:14）；`Failed to get System Bootable Volume.`（DriveBoot.cpp:767）；`GetBootMgrSystemList() failed.`（main.cpp:25） |
| P2V 硬件信息 XML 生成 | DriveXml | `XmlFormatSFP2VInfo` 组 `SFP2VInfo` 根（含 `SFP2VInfo.xsd`，CPU/内存/磁盘布局/引导卷/网络/PCI 槽位）；当前 `main` 仅 WMI 查询（Win32_DiskDrive/PhysicalMemory）后提前 return | tinyxml、WMI、libevent、openssl | 无（XmlFormat 未在 main 内被调用/落盘） | `GetBasicCPUInfoFromRegistry failed!`；`GetSystemMemoryCfg failed!`；`GetDrivesLayoutInfo() failed.`；`GetDriveVolumeListEx() failed for P2V.` |

### 五、windows 工具与构建功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 | 成功日志 | 异常日志 |
|--------|----------|--------|----------|--------|----------|
| 7z 自解压（迁移包/SFX 制作） | 7zSfxMod + 7-ZIP SFX Maker | 将 7z 压缩数据封装为带解压界面/图标/语言配置的自解压 exe，Sangfor 用它打迁移工具与驱动包的自动安装壳 | 7-Zip 源码、MASM（rules）、MSVCRT.LIB | 编译出 `7zsd_*.sfx` / 打出自解压 exe | 编译/打包失败（VC 报错、ResHacker/GoRC 失败） |
| vmtools 打包（ModulesUpdate.zip→zip→iso） | build_vmtools.sh | 依次生成模块更新包、优化工具 zip、可启动 iso 并回写 MD5 到 Update.XML，产物发到 `boot/local/iso` | bin/fastio 全部文件、7za、xorrisofs、jq、Update.XML | `build_ModulesUpdate_zip success...` / `build_SangforVMSTool_zip success...` / `build_SangforVMSTool_iso success...` | `error:压缩...出现错误/codesan…`（err_exit） |
| 模块更新安装（ModulesUpdate） | ModulesUpdate 目录（Installer.exe、SangforModulesUpdateServer 等） | 在虚拟机内按 Update.XML（模块名+MD5+版本）增量升级/替换 Sangfor 工具模块与服务 | Update.XML、7z/7-zip.dll（解包）、SangforPrivilegeElevateService（提权） | 模块 MD5 更新成功、更新完成 | 校验 MD5 不一致、升级中断、提权失败 |
| VMOptimizationTools 主工具安装/自动运行 | VMOptimizationTools.exe + autorun.inf | 迁移源机的"虚拟机优化工具"，ISO 插入后 autorun 自动运行（`/autoupdate` 静默升级），负责装 VirtIO 驱动、调优系统 | DBGHELP、res 资源、fastio 下各驱动目录、ModulesUpdate | 工具正常启动、驱动安装 OK | 启动崩溃、驱动安装失败（日志见 `C:\Windows\Temp\sfp2v`） |
| FastIO 加速/虚拟化驱动注入 | FastIOx64.exe 及 sfutil/VirtIO 驱动（运行时） | 预装/注入 virtio 磁盘/网卡/串口驱动与 balloon 内存气球等，提升迁移后虚拟机性能 | netkvm/vioscsi/vioserial/viostor/balloon/nusb3/qxl 驱动、cert 签名证书 | 驱动设备就绪、服务运行 | 驱动签名/加载失败（"未签名/签名失效"） |
| WinPE 打包与 WIM 更新 | build_winpe.sh + wimlib-imagex + libwim.so.15 | 解包现有 WinPE.iso/WIN7PE.WIM，把 Sangfor 工具、virtio 驱动、delete-drivers.xml 等差异写入并 `--rebuild` 重建 WIM，再重打 iso | 7z、wimlib-imagex、libwim.so.15、genisoimage、bin 产物、svn | `WinPE.iso is ok!!!`（diff 为空） | `nothing to update!!!!`(exit 1)、wimlib/genisoimage 失败 |
| 产品名批量替换 | replace_p2v_product_name.sh（Makefile all） | 用 `${PRODUCT_NAME:-HCI}` 替换源码/资源中 `REPLACE_PRODUCT_NAME` 占位符，产出定制产品名 | Makefile、PRODUCT_NAME 环境变量 | 替换成功 | 无匹配文件/权限错误 |
| 制品签名校验/SVN 提交校验 | check_sign.sh、check_svn_commit.sh（Makefile install） | 打包/上库前对 bin 下改动二进制做签名检查与提交合规检查，ASV 打包也会调用 | bash、签名工具链、SVN | 校验通过 | 未签名二进制/未提交文件 → 校验失败 |
| RPM 化打包（整包 iso） | vmtools-windows.spec + 整包合包 | spec 内调用 build_vmtools.sh 产出 iso 封装 RPM；整包 ISO 再加 linux 侧 vmtools（VMOptimizationTools.deb、Linux tar、install.sh 等）合并为 VMOptimizationTools.iso | build_vmtools.sh、linux 侧包 | RPM 构建成功、整包 iso 生成 | spec/INSTALLROOT 或合包脚本失败 |
| P2V 迁移工具运行时（日志采集点） | bin 下各 exe（sangforp2v.exe 等） | 迁移工具运行过程中对磁盘识别、驱动注入、磁盘拷贝的状态/错误记录 | bin 全部、include 公共库 | 迁移成功结束 | 日志目录 `C:\Windows\Temp\sfp2v\` 下按时间命名的 `sangforp2v.exe` 日志，磁盘类型识别 DEBUG_HELP 行等 |

---

## 业务数据流

### 1. linux 平台 p2v 冷迁移 / 热迁移 / 云迁移业务数据流

```
                                  p2v 冷迁移 / 热迁移 / 云迁移 业务数据流（linux 平台）

  +---------------------+        +-----------------------+        +-----------------------+
  | HCI 控制台/VMP      |        | p2vsvr (server 模式)  |        | p2vsvr (agent 模式)   |
  |  触发迁移任务        |        |  监听 4000 端口       |        |  监听 4002 端口       |
  +----------+----------+        +-----------+-----------+        +-----------+-----------+
             |                               |                               |
             | 1. 调用 p2v_util.sh           |                               |
             |    启动 p2vsvr client         |                               |
             v                               v                               |
  +---------------------+        +-----------------------+                    |
  | p2v 客户端物理机     |        | DiscoverySvr (UDP 4001)|                   |
  | (运行 p2vsvr cli)   |        | 探测客户端 agent        |                   |
  |  + cliagt(4003)     |<-------+ VMPWRU/IMHERE 版本校验  |                   |
  |  | bitmap 收集      |        +-----------------------+                    |
  +--+-----+-----+-----+                                                       |
     |     |     |                                                              |
     | 2. bitmap 阶段: cliagt 上报机器信息 + 磁盘位图给 server                    |
     |   (Svr2CliMsgMachineInfoReq / ComMsgBitmapStart / bitmap 文件 + MD5)     |
     |     |     |                                                              |
     |     v     v                                                              |
     |   +-------+----------------------------------------------------------+   |
     |   | server 生成迁移配置 vm.conf/opt.conf, 选择目标存储                  |   |
     |   | AddMigTask 并发排队 (MigrateSvrMaxConn=2)                          |   |
     |   +-------+----------------------------------------------------------+   |
     |           |                                                              |
     | 3. 迁移启动: server 向 cliagt 发 Svr2CliMsgStartMigReq                   |
     |   cliagt 调用 p2vsvr cli <svrip> <agtip> <conf>                          |
     |           |                                                              |
     |           v                                                              |
     |   +-------+----------------------------------------------------------+   |
     |   | MigrateCli 连接 server(4000) 发送 CliMsgMigrate                    |   |
     |   | (含 nbdinfo / vminfo XML / migrateid / migrate_type)               |   |
     |   +-------+----------------------------------------------------------+   |
     |           |                                                              |
     |           v                                                              |
     |   +-------+----------------------------------------------------------+   |
     |   | MigrateSvr 解析 XML: vmname/agent_id/storage_id/bandwidth          |   |
     |   | 校验 IP/agent_id, AddMigTask, 转发 SvrMsgMigrate 到 agent -------->+   |
     |   +-------+----------------------------------------------------------+   |
     |                                                                       v   |
     |                                                              +--------+---+---+
     |                                                              | MigrateAgtSvr    |
     |                                                              | (agent 4002)    |
     |                                                              +----+------------+
     |                                                                   |
     | 4. agent 执行数据拷贝 (按 migrate_type 分发):                       |
     |    - TYPE_COLD_MIGRATION: p2v_util.sh util migrate                  |
     |    - TYPE_LIVE_MIGRATION: p2v_util.sh util livemigrate              |
     |    - TYPE_CLOUD_MIGRATION: p2v_util.sh util cloudmigrate           |
     |                                                                   |
     |    冷迁移: DiskCopyer 按 bitmap 从源盘读 -> circle_buf -> 写 nbd    |
     |            (nbd 设备由 sfvdisk.ko 映射 qcow2 文件)                  |
     |                                                                   |
     |    热迁移: MigrateAgtCli 主动连接客户端, 拉取增量数据写入 qcow2-nbd  |
     |            统计 64K 对齐, 上报 copyed_size/ignored_size             |
     |                                                                   |
     | 5. 进度上报: agent -> server -> client                             |
     |    AgtDiskInfo (diskid/total/used/copied) / UpdatePercent          |
     |    RecycleObj 保存断点续传偏移 (24h 生命周期, 最大 10 个)            |
     |                                                                   |
     | 6. 完成与清理:                                                      |
     |    agent 完成 -> MigMsgFinish -> server -> client                  |
     |    server 调用 stop.d 钩子脚本, DelMigTask (可恢复错误延迟 15min 删) |
     |    释放 nbd 设备, 关闭 qcow2, fsync                                |
     +-------------------------------------------------------------------+
```

要点：
- **角色与端口**：server(4000/TCP) + DiscoverySvr(4001/UDP) + agent(4002/TCP) + cliagt(4003/TCP)，QMP 控制通道为 unix socket（`/sangfor/vt/p2v/{server,agent,p2vcli}/qmp`）。
- **断点续传**：agent 端 `RecycleObj` 保存已拷贝偏移；同客户端重连时通过 `FindReycleObjByClientIP` 恢复，并回退 `MigrateAgtPreOffsetSize`(50MB) 防止数据丢失。
- **并发控制**：server 按 `agent_id`(hostid) 限制同一 host 最大并发 2 个迁移任务（`MigrateSvrMaxConn`），超限返回 `Mig_MaxConnLimit`。
- **数据通道**：冷迁移通过 sfvdisk.ko 将 qcow2 映射为块设备，agent 侧 `DiskCopyer` 用 sendfile 把源盘数据写入 nbd 设备；热迁移由 agent 主动连客户端拉取增量。
- **外部脚本**：迁移实际执行依赖 `/sf/bin/p2v_util.sh`，server/agent 只做调度与状态机管理；迁移前后钩子脚本位于 `/sf/etc/hook.d/migrate/{start.d,stop.d}`。

### 2. windows p2v PE 模式迁移业务数据流

```
================ PE 模式迁移数据流 ================

[HCI 后台 p2vsvr]
   │ 1. 下发迁移任务（含 P2VPE.exe）至源物理机
   ▼
[源物理机 Windows]  P2VPE.exe (windows/vmpp2vpe/P2VPE)
   │ - GetAllPresentDisks 枚举物理盘
   │ - CheckDynamicDisk 拒绝动态盘
   │ - P2VCompatModify 兼容性修改
   │ - 生成 DRIVE_LAYOUT_BITMAP_INFO 回传后台
   ▼
[HCI 后台 p2vsvr]  规划迁移方案，下发 sfp2v_cef 安装包 + winpe 镜像
   │
   ▼
[源物理机 Windows]  sfp2v_cef.exe (sangforp2v.exe, MFC+CEF3)
   │ 2. CEF 渲染本地 Web 向导页，用户配置源/目标
   │    - sfp2v_view 生成 p2vparams(kernel/initrd/vmpiso)
   │    - 在 %SystemDrive%\SangforVMS 准备 PE 引导文件
   │    - 写 grub menu.lst / boot.ini / BCD 引导项
   ▼
[源物理机] 重启 ──► 进入自定义 WinPE
   │ 3. sfp2vloader.exe 安装/启动 sfp2v.sys 内核驱动
   │    - OpenSCManager → InstallDriver/StartDriver
   ▼
[WinPE 内核]  sfp2v.sys 文件保护驱动
   │ - g_ProtectFileList 保护源盘关键文件
   ▼
[WinPE 用户态]  winpe.exe (libprotobuf + Ws2_32)
   │ 4. 扫描磁盘 ←protobuf→ HCI 后台 p2vsvr
   │    - 后台按磁盘布局位图下发块级迁移指令
   │    - winpe 读写源盘/目标盘数据块
   │    - ComMsgLog 经 s_logcb 回传进度 → winpe.log
   ▼
[HCI 后台 p2vsvr]  汇聚进度，写目标存储
   │
   ▼
[WinPE] 迁移完成，写回引导，重启
   ▼
[迁移后虚拟机 Windows]  sfp2vservice.exe (Windows 服务, 首启)
   │ 5. TryInstallE1000Driver 安装 E1000 网卡驱动
   │    - NetworkAdapterMng.Backup 备份 IP（写注册表 Software\Sangfor\Backup）
   │    - DeviceRepair 修复未知设备
   │    - diskpart 磁盘处理
   │    - 下次启动 NetworkAdapterMng 恢复 IP
   ▼
[迁移完成]  sfp2v_cef 界面展示成功 / 失败回滚
```

### 3. windows 纳管迁移（VMware → HCI）业务数据流

```
================ 纳管迁移（VMware → HCI）数据流 ================

[HCI 后台] 纳管迁移任务，纳管原 VMware 虚拟机
   │ 1. 迁移前在源 VMware 虚拟机内由 sfp2vservice 备份 IP 配置
   ▼
[源 VMware 虚拟机]  sfp2vservice.exe
   │ - NetworkAdapterMng.Backup 备份网卡 IP 至注册表
   ▼
[HCI 平台] 将 VMware 虚拟机纳管为 HCI 虚拟机（变更虚拟化平台）
   │ 2. 纳管后虚拟机网卡变更，IP 丢失
   ▼
[纳管后虚拟机]  RestoreVMwareIp.exe (MFC 对话框)
   │ 3. 读取迁移前备份的网卡 IP 配置
   │    - VmwareIpHelper.CreateProcess 执行 netsh/ipconfig 恢复
   │    - 多网卡轮询恢复，超时检测
   ▼
[纳管完成] 原 VMware IP 恢复成功
```

### 4. windows p2v 卸载业务数据流

```
================ 卸载数据流 ================

[迁移后虚拟机]  sfp2vuninst.exe (MFC 卸载向导)
   │ - 用户点击卸载
   ▼
   │ 调起 %Systemroot%\system32\sfp2vuninstservice.exe
   ▼
[特权服务]  sfp2vuninstservice.exe
   │ - 停止/删除 sfp2vservice、sfp2vdriver 等服务
   │ - 清理 SangforVMS 目录、注册表、引导项
   ▼
[卸载完成]
```

### 5. windows vmtools 正常安装业务数据流

```
==================== 正常安装（运行 VMOptimizationTools.exe） ====================

用户/脚本运行 VMOptimizationTools.exe [/quiet | /autoupdate | /updatenetwork]
        |
        v
[CVirtioAutoInstallApp::InitInstance]  设置 SEH dump 目录 %SystemRoot%\Temp\Sfp2v
        |
        v
[CVirtioAutoInstallDlg::OnInitDialog]
  CreateMutex(FASTIO_MUTEX) ──(已存在)──> 退出
  IsProcessRunAsAdmin ──(否)──> 弹框退出
  CopyResourceFile ──(失败)──> 弹框退出
  DisableProxyInsFunSrv()  // 删除 sfProxyInsvmstoolsrv / sfMoniterProxyInstallSvr 注册表
  解析命令行 → bQuiet / dwOp / g_bIsProxyInstallVmstool / g_blsDriverPreInstalled / g_bIsSCMTInstallVmstool
  GetTargetSystemVersion 校验 OS ──(不支持)──> 提示退出
  CheckRunningInCDROM → g_lpParam.bInCDROM
  CreateInstallThread(InstallThread)
        |
        v
[InstallThread]
  ReportInstallResult(MSG_SANGFOR_P2V_256)  // 预写"未知错误"结果文件
  InstallVirtioDriver(szCurDir, bInCDROM, dwOp)
        |
        v
[InstallVirtioDriver]  (virtio_net_setup.cpp)
  StartSangforServices()
  ├─ /autoupdate       → UpdateFastIO(UPDATE_WITHOUT_NETWORK) ──> 返回
  ├─ /updatenetwork    → UpdateDriver(UPDATE_ONLY_NETWORK) ──> 返回
  ├─ 已装(FINAL_TRY+virtio-blk) → UpdateFastIO(UPDATE_ALL) ──> 返回
  └─ 全新安装:
        EnableModulesUpdate(FALSE)
        VirtioInstall(WorkingDir, bInCDROM)
            |
            v
        [VirtioInstall]
          InstallHook()
          EnvInit → ProductDir / SystemType / dwArch64
          InstallEnvClean()
          CopyFileToSystemDir(ProductDir)
          ├─ bInCDROM → 从 ProductDir 重启 VMOptimizationTools.exe 并 ExitProcess
          InstallBeforeReboot(ProductDir, SystemType, dwArch64)
            ├─ 安装证书(CryptQueryObject)
            ├─ 安装 virtio-blk/scsi/ser/net/balloon/nec-usb3/qxl 驱动
            │    └─ 64位系统通过 FastIOx64.exe /virtioinstall 安装
            ├─ 注册 sftoolservice / vchannel 等服务
            ├─ 备份 IP 配置(BackupIPConfig)
            ├─ 注册自动设备检查(注册表 Run = CheckNewDevice.exe /install)
            └─ 注册卸载程序(Uninstall\FastIO卸载)
          RegisterAutoDeviceCheck / RestartReportService
          成功 → SetInstallFlag(TRUE)
          失败 → UnRegisterAutoDeviceCheck / UnRegisterUninstallProgram
          UninstallHook()
        |
        v
  (返回 dwRetVal)
        |
        v
[InstallThread 续]
  bInCDROM → goto TheEnd
  dwRetVal != 0 → CheckInstallResult → ReportInstallResult 写 C:\Windows\Temp\VMOptimizationToolsInstallResult
  dwRetVal == 0:
     删除 REPORT_FILE_PATH
     非 quiet:
       ├─ proxyinstall → RebootSystem(TRUE)
       └─ 其它 → CFinishInstall 对话框(确定→RebootSystem)
     预装模式(g_blsDriverPreInstalled) → SetVirtioInstallFlag(FINAL_TRY) + EnableModulesUpdate(TRUE)
  FlushRegKey / FlushSysDriveToDisk
  SendMessage(WM_VIRTIO_MSG) → 退出
        |
        v
  首次重启后 ──────────────────────────────────────────────>
        |
        v
[sftoolservice 服务(自动启动)]  (sfvirtioservice.cpp Run)
  读 dwVirtioFlag = GetVirtioInstallFlag()
  SangforService() 状态机:
   ├─ NOT_INSTALL → 设 INSTALL_NOT_FINISH
   ├─ INSTALL_NOT_FINISH / INSTALL_FINISHED
   │     NeedToRestoreIPConfig
   │       ├─ 无 virtio 网卡但有 virtio-blk → 设 FINAL_TRY + EnableModulesUpdate
   │       └─ 有 virtio 网卡:
   │            FASTIO_AUTO_LOGIN → CreateAccountThenReboot(创建账户+重启自动登录)
   │            RestoreIPConfigEntry → RestoreIPConfig(轮询扫描+NetworkAdapterMng.Restore)
   │              失败 → PreDeviceRepair 删设备 + 重装驱动 + 重试
   │            RestoreDiskInfo
   │            InstallAtTheEnd(删账户/发信号)
   │            RestartOracleService
   │     → 设 FINAL_TRY
   ├─ FINAL_TRY → 视需要 RestoreIPConfig(平台切换时) / EnableDHCP / RestartOracleService
   ├─ UNINSTALL_NOT_FINISH → RestoreIPConfig → 设 UNINSTALL_FINISHED
   └─ UNINSTALL_FINISHED → 不再处理
  平台迁移检测(平台不同 → RestoreIPConfig partly)
  HCI/VMware 服务切换(StopVMware/StartSangfor 或反之)
  CheckDiskStatus / FixVirtioblkRegistry / 串口修复
  RunCheckNewDevice → 启动 CheckNewDevice.exe
  BackupIPConfig + 启动 IpInterfaceMonitor 线程
  CleanExpiredLogDir
        |
        v
[CheckNewDevice.exe /install]  (sfvirtionewdevicedetectDlg)
  注册 NDIS 设备通知 + DetectionLoop 线程
  周期 NetworkAdapterScan: 对比注册表 DeviceNumber
    新增设备 → DisableFoundNewHarewareWizardByForce + InstallDeviceDriver
      └─ DoInstallVirtioNetOrSer(TYPE_VIRTIO_NET) [64位经 FastIOx64.exe]
  设备到达 → OnDeviceChange → HandleDevceInstall → NetworkAdapterScan
  更新注册表 DeviceNumber
```

### 6. windows vmtools PE 模式安装（代理注入安装）业务数据流

```
==================== PE 模式安装（代理注入安装） ====================

PE 阶段(离线系统)由 pe_virtio_install 注册以下到目标系统注册表:
  - Run 项: CheckNewDevice.exe /install
  - 服务: sfProxyInsvmstoolsrv / sfMoniterProxyInstallSvr (Param=/proxyinstall)
  - 卸载项 / sftoolservice 等
        |
        v
目标系统首次启动
        |
        v
[sfMoniterProxyInstallSvr 服务 / sfProxyInsvmstoolsrv 服务]
  GetProxyParam(读注册表 Param，默认 /proxyinstall)
  DisableProxyInsFunSrv()  // 删除两个代理服务(一次性)
  单实例互斥(Global\RunProxyInsallvmstoolSingleInstance)
  RuningInHCI(CPUID 检测 KVM)
    └─ 非 HCI → 退出
    └─ HCI:
       DoInstallVMSTool
         CreateProcessAsUser(SYSTEM, "%ProgramFiles%\Sangfor VMSTool\FastIO\VMOptimizationTools.exe /proxyinstall")
        |
        v
[VMOptimizationTools.exe /proxyinstall]
  g_bIsProxyInstallVmstool = TRUE
  InstallVirtioDriver → VirtioInstall(全量安装流程，同上)
  安装成功 → 非静默 → RebootSystem(TRUE)(代理安装直接强制重启)
  预装标志 g_blsDriverPreInstalled(/peinstall /scmtinstall) → 设 FINAL_TRY + EnableModulesUpdate
        |
        v
  后续重启 → sftoolservice 完成 IP 还原(同正常安装后续流程)
```

### 7. windows vmtools 纳管迁移安装（SCMT 迁移 / 平台迁移）业务数据流

```
==================== 纳管迁移安装（SCMT 迁移 / 平台迁移） ====================

场景A: SCMT 迁移预装
  VMOptimizationTools.exe /scmtinstall
    g_bIsSCMTInstallVmstool = TRUE
    g_blsDriverPreInstalled = TRUE (bQuiet)
    InstallVirtioDriver:
      若已装(FINAL_TRY+virtio-blk)且 scmt → "scmt install, no override, skip install" 返回 0
      否则全量安装 + 设 FINAL_TRY + EnableModulesUpdate(TRUE)
    非静默直接重启

场景B: 平台迁移(VMware↔HCI) 后首次启动
  sftoolservice.Run:
    dwCurrentPlatform vs dwLastPlatform 不同
      EnableModulesUpdate(TRUE)
      CheckDiskStatus (磁盘在线/只读修复)
      RestoreIPConfig(TRUE=partly, TRUE=byMac)  // 按 MAC 还原 IP
    SetLastRunPlatform(dwCurrentPlatform)
  后续 SangforService 状态机继续完成 IP 还原 / 服务切换
```

### 8. windows vmtools 升级与卸载业务数据流

```
==================== 升级流程 ====================

  VMOptimizationTools.exe /autoupdate   → UpdateFastIO(UPDATE_WITHOUT_NETWORK)  // 不动网络驱动
  VMOptimizationTools.exe /updatenetwork → UpdateDriver(UPDATE_ONLY_NETWORK)    // 仅更新 netkvm
  已装 + /quiet(默认) + 有 virtio-blk     → UpdateFastIO(UPDATE_ALL)             // 全量更新驱动


==================== 卸载流程 ====================

运行 uninstall.exe [/quiet]
        |
        v
[CsfvirtiouninstDlg::OnBnClickedOk]
  非静默 → UninstallProgress 线程显示进度对话框
  VirtioUninstall()
        |
        v
[VirtioUninstall]  (virtiouninstall.cpp)
  EnvInit
  64位 → CreateProcessToUninstallDriver(FastIOx64.exe)  // 卸载 QXL→VGA
  CheckVirtual:
    NotifyHost(OP_UNINSTALL_VIRTIO) ──(失败)──> VIRTIO_VM_IN_PROTECT_MODE/MODIFY_VM_CONFIG_FAIL → 返回
    ClearInstallFlag / ClearAutoUpdateFlag
  注册 sftoolservice (确保后续 IP 还原)
  BackupIPConfig
  SetVirtioInstallFlag(FASTIO_UNINSTALL_NOT_FINISH)
  KillProcessFromName(CheckNewDevice.exe)
  UninstallModulesUpdate
  UnRegisterAutoDeviceCheck / DisableAutoRun / UnRegisterUninstallProgram
  DeleteDirectory(ProductDir) / DeleteVirtioDriver / DeleteModTempPath
  返回
        |
        v
  非静默 → CFinishUninstall 对话框 → RebootSystem(TRUE)
        |
        v
  重启后 sftoolservice:
    dwVirtioFlag = UNINSTALL_NOT_FINISH → RestoreIPConfig → 设 UNINSTALL_FINISHED
    UNINSTALL_FINISHED → "Do Not restore ipconfig anymore"
```

### 9. VSS 快照/静默备份业务数据流

```
                        VSS 快照 / 静默备份 业务数据流

[注册阶段]
  外部安装/升级流程
      │ 执行 VssRegister.exe /quiesce-register
      ▼
  VssRegister::RunQuiesceCmd
      │ LoadLibrary + GetProcAddress
      │   %ProgramFiles(x86)%\Sangfor VMSTool\ModulesUpdate\
      ▼
  SangforQuiesceProvider.dll::RegisterService
      │
      ▼
  ServiceManager::Register
      │
      ├──> ComService::RegisterProvider
      │      创建 COM+ 应用/服务 "Sangfor Quiesce Provider"
      │      InstallComponent 本 DLL
      │
      └──> RegisterProviderToVSS
             IVssAdmin RegisterProvider
             ProviderID = af5140b1-...-6add9e

[冻结阶段]
  外部静默备份请求
      │ 调用 DoVssFreezeRequest
      ▼
  ServiceManager::Freeze
      │ 检查 EventSystem / COMSysApp / VSS / Provider 服务
      ▼
  QuiesceClient::DoRequestorFreeze
      ▼
  请求端 CQuiesceVssRequestor::CreateSnapshotSet
      │ 动态加载 vssapi.dll
      │ InitVssBackupComponents
      ▼
  GatherWriterMetadata → StartSnapshotSet
      │ 遍历固定盘 AddToSnapshotSet(vol, PROVIDER_ID)
      ▼
  PrepareForBackup → DoSnapshotSet
      │
      │ Windows VSS 服务按 CLSID 实例化本 DLL 的软件提供程序
      ▼
  CQuiesceVssProvider::CommitSnapshots
      │ SetEvent(Global\QuiesceEvent-frozen)
      │ 文件系统进入静默冻结
      ▼
  虚拟化层/宿主机在冻结窗口内摄取磁盘设备快照

[解冻阶段]
  快照摄取完成
      │ 调用 DoVssThawRequest
      ▼
  ServiceManager::Thaw
      ▼
  CQuiesceVssRequestor::QuerySnapshotSet
      │ SetEvent(Global\QuiesceEvent-thaw)
      │ BackupComplete
      ▼
  CQuiesceVssProvider 收到 thaw 解除冻结
      │ （超时 60s → SetEvent(Global\QuiesceEvent-timeout)）

[独立迁移快照链路]
  vssSnapVista64.exe (迁移代理)
      │ p2vlmLiveMigration
      │ LoadLibrary 按 OS 选 DLL
      ▼
  vssSnap2003/XP/Vista/Vista64.dll
      │ sfvss_CreateSnapshotSet / AddToSnapshotSet
      │ sfvss_CreateSnapshot (默认 provider)
      ▼
  Windows VSS 原生快照
```

要点：
- **静默备份链路（核心）** 全部收在一个 `SangforQuiesceProvider.dll` 内：C 侧 `CQuiesceVssRequestor`（请求端）与 `CQuiesceVssProvider`（提供程序）通过全局命名事件 `Global\QuiesceEvent-frozen / -thaw / -timeout` 在同一 DLL 内握手，事件 = 快照冻结窗口（由 GUI/外部调用方经 `DoVssFreezeRequest`/`DoVssThawRequest` 驱动）；`VssRegister.exe` 只负责装卸该 DLL 的 VSS/COM+ 注册。
- **迁移快照链路（相对独立）** `vssSnapx64`（vssSnapVista64.exe）→ `vssPlatformSpec` → `vssSnap*DLL` 的 `sfvss_*` 导出 → Windows VSS 原生快照（默认 provider），服务于 P2V 在线迁移源盘复制，与静默备份链路不互调。
- 两链路除 `sfutil.sys` 外均无自研内核驱动，也不存在 `\\.\` 设备/IOCTL 通信。

### 10. windows vmtools 打包构建业务数据流

```
                      windows vmtools 打包构建 业务数据流

  源码修改/新增模块（各 vcxproj）
      │
      ▼
  VS2008/2010 Windows 编译 (p2v.sln 编排 18 工程)
      │
      ▼
  二进制产物落位 bin/ 及子目录
      │   fastio  fastio/bin  fastio/ModulesUpdate
      ▼
  cert_sign 代码签名
      │   signdrv.bat + signtool/VeriSign 时间戳
      ▼
  上库: 源码 + 已签名二进制 + Update.XML
      │
      ▼
  打包环境/CI 拉取 (bello 打包 vmtools-windows.spec)
      │
      ▼
  build_vmtools.sh 执行
      │
      ├──> init 清空并复制基版 Update.XML
      │
      ├──> build_ModulesUpdate_zip
      │      ModulesUpdate目录 → ModulesUpdate.zip
      │      算 MD5 回写 Update.XML
      │
      ├──> build_SangforVMSTool_zip
      │      res/balloon/bin/cert/ModulesUpdate/netkvm/
      │      nusb3/vioscsi/vioserial/viostor/qxl/sfutil/
      │      VMOptimizationTools.exe/uninstall.exe/
      │      dbghelp.dll/autorun.inf → zip + MD5
      │
      └──> build_SangforVMSTool_iso
             xorrisofs 同样文件列表 → iso
             含更新后 Update.XML
             │
             ▼
  copy_all 制品拷贝到 $INSTALLROOT/boot/local/iso
             │
             ▼
  产出 RPM: ModulesUpdate.zip
            VMOptimizationTools.zip
            VMOptimizationTools.iso + Update.XML
             │
             ▼
  整包合包(补丁):
      │   加 linux vmtools (README/*.deb/
      │   VMOptimizationToolsLinux.tar.gz/install.sh)
      │   重新 xorrisofs → VMOptimizationTools.iso
      ▼
  发布/上库 build 仓库
```

## 日志路径

├── vmtools/                            # VMware Tools相关
│   ├── SfReport\
│   │   └──Log\
│   │       └──sfreportservice.exe.log  # vmtool 上报服务日志
│   ├── FastIO/
│   │   ├── G2HProxy/
│   │   │   └── G2HProxy.log  # vmtool跟host机（hci）的通信日志
│   │   ├── mod/
│   │   │   └── flags
│   │   └── VMToolsAgentAPI/
│   │       ├── app.log # 编排任务、执行host机命令、同步host机时间、设置ip、备份快照时静默冻结等的日志
│   │       └── app.log-2026-08-18 # 2026-08-18日期备份的app.log
│   └── Sfp2v/
│       └── Log/
│           └── 20260819/
│               ├── 5588_SangforModulesUpdateServer.exe_2026081917.log # 进程id为5588的SangforModulesUpdateServer.exe进程日志，模块更新的日志
│               ├── 5704_SangforModulesUpdateServer.exe_2026081917.log # 进程id为5704的SangforModulesUpdateServer.exe进程日志
│               ├── 6124_SangforPrivilegeElevateService.exe_2026081917.log # 进程id为6124的SangforPrivilegeElevateService.exe进程日志
│               ├── 6480_VMToolsAgentAPI.exe_2026081917.log# 进程id为6480的SangforPrivilegeElevateService.exe进程日志
│               └── 9560_SangforModulesUpdateServer.exe_2026081917.log # 进程id为9560的SangforModulesUpdateServer.exe进程日志
├── Environment
│   ├── CpuSpeed.txt # 终端cpu主频信息
│   ├── ipconfig.txt # 终端网络配置，ipconfig输出
│   ├── NumberOfCores.txt # 终端cpu核数
│   ├── ProcessList.txt # 终端导出日志时进程列表，不一定是故障时间的进程列表
│   ├── ProcessModuleList.txt # 主要进程加载的模块列表
│   ├── set.txt # 终端系统设置的环境变量信息
│   └── sysinfo.txt # 终端系统信息，包括系统类型、版本已经cpu硬件等信息
├── NVDIA # NVIDIA显卡驱动日志
│   └── Log.NVDisplay.Container.exe.log # 显卡鉴权相关的日志
└── Windows-Logs # windows系统的事件日志
    ├── Application.evtx # windows系统的应用事件日志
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
    ├── Security.evtx  # windows系统的安全事件日志
    ├── System.evtx  # windows系统的系统事件日志
    └── Windows PowerShell.evtx

## 最低版本

VDI5.9.0

## 备注

本文件为占位骨架，待用户提供 HCI虚拟机 的仓库路径、模块列表、日志路径等详情后补全。