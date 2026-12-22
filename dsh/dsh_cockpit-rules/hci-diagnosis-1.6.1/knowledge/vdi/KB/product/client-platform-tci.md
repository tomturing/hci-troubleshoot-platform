# TCI胖终端 架构文件

> 占位文件，待补全。**TODO**：仓库路径、相对目录、模块列表（含"源码路径"列占位符）、日志文件路径、最低版本、模块描述等需用户补充。

## 环境信息

- 终端类型：TCI胖终端
- platform_key：`client-tci`
- 仓库路径：TODO
- 相对目录：`./`
- 知识库路径：kb/vdi-kb/客户端/TCI胖终端
- 架构文件：client-platform-tci.md
- 最低支持版本：TODO

## 模块列表

### UCC/origin/module 核心模块

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|----------|--------|--------|
| tcserver | server 安装目录（systemd 单元 tcs-*.service + opt/tci/bin 工具脚本 + xampp/dnsmasq/TFTP 配置） | 服务器端组件包：定义并安装 UCC 服务器所需服务单元、网络/镜像/投递/许可证等命令行工具与配置 | `<终端代码路径>/UCC/origin/module/tcserver` | messages、system.log |
| tcentry2-webui | tcentry2（Qt 可执行程序，安装到 usr/sbin/tc/） | 预启动图形 UI 入口：基于 Qt WebView 的全屏网页浏览器，用于终端启动交互 | `<终端代码路径>/UCC/origin/module/tcentry2/webui` | system.log |
| tcentry2-bserver | bserver（Python Flask，bserver.py 及静态资源，安装到 usr/sbin/tc/bserver/） | 预启动 Web UI 后端：登录/注册、设置、键盘映射、镜像下载管理、客户端上下文服务 | `<终端代码路径>/UCC/origin/module/tcentry2/bserver` | system.log |
| webconsole | PHP 源码（安装到 server/opt/tci/webconsole） | UCC 服务器 Web 管理控制台：客户端/镜像/分组/任务/备份等管理页面与 REST 接口 | `<终端代码路径>/UCC/origin/module/webconsole` | messages（syslog TC_L/TC_W/TC_E 前缀） |
| tsautocal | tsautocal（可执行程序，安装到 usr/sbin/tc/） | 触摸屏自动校准工具（读取 fb/input 触摸坐标并计算校准参数） | `<终端代码路径>/UCC/origin/module/tsautocal` | system.log |
| tcperm | tc-perm（可执行程序，安装到 opt/tci/bin/） | setuid 权限代理工具：交换 uid/euid 后以提权身份执行指定命令 | `<终端代码路径>/UCC/origin/module/tcperm` | 无 |
| gendtag | gendtag（可执行程序，安装到 usr/sbin/tc/） | 磁盘标签生成工具：读取磁盘签名与分区2偏移并写出 pagefile.disk 标签文件 | `<终端代码路径>/UCC/origin/module/gendtag` | system.log |
| legacyloader | kloader.legacy、kloader.legacy.debug（+bootLoader，安装到 usr/sbin/tc/） | Legacy BIOS 引导加载器：加载 ext4/ntfs 内核与固件，支持调试变体 | `<终端代码路径>/UCC/origin/module/loaders/Legacy` | 无（串口输出由闭源 SDK 实现） |
| efiloader | kloader.uefi、kloader.uefi.debug（由 Csm16/Efildr20/EfiMfd 链接，安装到 usr/sbin/tc/） | UEFI 引导加载器：UEFI/CSM/MFD 组件封装与链接，加载固件与启动项 | `<终端代码路径>/UCC/origin/module/loaders/UEFI/kloader_UEFI` | 无 |
| ramdisk | out/preboot.iso、out/imagecreator.iso、out/tc_firmware | initramfs/ramdisk 镜像构建：由 build-ramdisk.sh 组装 rootfs 与各 diff 目录生成启动镜像 | `<终端代码路径>/UCC/origin/module/ramdisk` | messages、/var/log/udhcpc.log |
| rpm_specs-tci-server | ucc-server RPM | UCC 服务器主服务打包 | `<终端代码路径>/UCC/origin/module/rpm_specs` | messages |
| rpm_specs-tci-database | ucc-database RPM | UCC 数据库服务打包（mysql-libs、lampp） | `<终端代码路径>/UCC/origin/module/rpm_specs` | messages |
| rpm_specs-tci-license-server | ucc-license-server RPM | UCC 许可证服务器服务打包 | `<终端代码路径>/UCC/origin/module/rpm_specs` | messages |
| rpm_specs-tci-netboot | ucc-netboot RPM | UCC PXE 网络启动服务打包（dnsmasq） | `<终端代码路径>/UCC/origin/module/rpm_specs` | messages |
| rpm_specs-tci-client | ucc-client RPM | UCC 客户端 PXE 镜像打包 | `<终端代码路径>/UCC/origin/module/rpm_specs` | messages |
| rpm_specs-tci-webui | ucc-webui RPM | UCC Web UI 服务打包 | `<终端代码路径>/UCC/origin/module/rpm_specs` | messages |
| rpm_specs-tci-manual | ucc-manual RPM | UCC 手册打包 | `<终端代码路径>/UCC/origin/module/rpm_specs` | 无 |
| rpm_specs-tci-lua-server | ucc-lua-server RPM | UCC lua 服务器服务打包 | `<终端代码路径>/UCC/origin/module/rpm_specs` | messages |
| 3rdparty1 | bootstrap-3.3.6、bootstrap-5.0.2、jquery、bootbox、chart.bundle.min.js（静态资源） | Web 前端静态资源库：bootstrap3 供服务器 webconsole 使用，bootstrap5/jquery3 供预启动 bserver 使用 | `<终端代码路径>/UCC/origin/3rdparty1` | 无 |
| basetool | tci-parser（x86-64 ELF 可执行程序） | 基础工具集：TCI 键值/配置解析工具（基于 TcKvParser/TcKeyValueLib2） | `<终端代码路径>/UCC/origin/basetool` | 无 |
| efilongjmp | 无（空目录，仅 .gitignore） | 目录当前为空，预留位置 | `<终端代码路径>/UCC/origin/module/efilongjmp` | 无 |

### UCC/origin/module/applications 应用模块

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|----------|--------|--------|
| TCUpdate | TCUpdate.exe | Windows MFC 对话框程序，运行并监控 res/UpdatePkg.exe 执行升级包（升级固件/镜像） | `<终端代码路径>/UCC/origin/module/applications/TCUpdate` | 无 |
| tc-sync-client | tc-sync-client、tc-sync-client.x86_64 | TC 同步客户端，与同步服务端建立会话、上报客户端状态并接收镜像同步/部署指令 | `<终端代码路径>/UCC/origin/module/applications/syncClient` | syncclient.log |
| tc-sync-server | tc-sync-server、createMdfUdf、merge、fixMdfUdf | TC 同步服务端，管理客户端会话与状态机、读写 MySQL 配置，控制镜像/差异数据下发；附带 MDF/UDF 差异镜像的创建、合并、修复工具 | `<终端代码路径>/UCC/origin/module/applications/syncServer` | syslog |
| msock | tcdclt、tcdreg、tcdactusr、tcdsrv、tcdctl（tc-client-control、tc-client-control-server） | TC 客户端部署/控制套件：tcdsrv 部署服务端(发送端)、tcdclt 部署客户端(接收端)、tcdctl 部署控制器、tcdreg 注册检查工具、tcdactusr 活动用户测试 | `<终端代码路径>/UCC/origin/module/applications/msock` | tcd.log |
| NtFileUtils | LibNtFile.dll、NtFileCat.exe、NtFileOut.exe、NtFileTest.exe、NtFileTrunc.exe、NtVolInfo.exe | Windows 文件工具集，提供动态库与多个命令行工具，用于 Windows 侧文件读写、截断、卷信息查询与测试 | `<终端代码路径>/UCC/origin/module/applications/NtFileUtils` | 无 |
| liblitep2p (client) | liblitep2p.a | P2P 通信静态库（客户端）：连接/Reactor/会话管理、TCP/UDP/组播、加解密(SHA1/DEFLATE)、种子、上下行会话等原语 | `<终端代码路径>/UCC/origin/module/applications/litep2p_client/liblitep2p` | 无 |
| p2pnode (client) | SimpleP2PNode (p2p-node-lite) | P2P 节点程序（客户端 simple 变体），发起/接收种子下载；附 console(LiteP2PNode)、mcast(MCastP2PNode) 变体 | `<终端代码路径>/UCC/origin/module/applications/litep2p_client/p2pnode` | 无 |
| proxyserver (client) | ProxyServer | P2P 代理服务器，转发/中转 P2P 连接 | `<终端代码路径>/UCC/origin/module/applications/litep2p_client/proxyserver` | 无 |
| trackerserver (client) | TrackerServer (p2p-tracker-server)、StaticTracker | Tracker 服务：console 动态发现节点，static 静态节点列表 | `<终端代码路径>/UCC/origin/module/applications/litep2p_client/trackerserver` | 无 |
| mudfnode (client) | NbdServer、MUdfServer、MUdfClient、CreateDiffTarget、MergeDiffTarget、CombineDiffTarget、CreateVdf、TuneMUdf | MUdf 差异镜像工具集：差异数据传输服务端/客户端、差异目标创建/合并/组合、VDF 创建、MUdf 清理调优 | `<终端代码路径>/UCC/origin/module/applications/litep2p_client/mudfnode` | 无 |
| verifytarget (client) | VerifyTarget (p2p-verify-target) | 校验种子目标文件哈希一致性 | `<终端代码路径>/UCC/origin/module/applications/litep2p_client/verifytarget` | 无 |
| createcache (client) | CreateCache (tc-createbitmap) | 按位图创建 P2P 缓存文件 | `<终端代码路径>/UCC/origin/module/applications/litep2p_client/createcache` | 无 |
| createseed (client) | CreateSeed (p2p-create-seed) | 从文件创建 P2P 种子（内容发布） | `<终端代码路径>/UCC/origin/module/applications/litep2p_client/createseed` | 无 |
| extfsbitmap (client) | ExtFsBitmap | 导出 ext2/3/4 文件系统块位图，供增量/差异计算 | `<终端代码路径>/UCC/origin/module/applications/litep2p_client/extfsbitmap` | 无 |
| fastcat (client) | FastCat | 按位图快速拼接/读出文件 | `<终端代码路径>/UCC/origin/module/applications/litep2p_client/fastcat` | 无 |
| fastcopy (client) | FastCopy | 按位图多线程快速复制整盘/文件 | `<终端代码路径>/UCC/origin/module/applications/litep2p_client/fastcopy` | 无 |
| fixgptimg (client) | FixGptImg | 修复 GPT 镜像/分区表 | `<终端代码路径>/UCC/origin/module/applications/litep2p_client/fixgptimg` | 无 |
| security (client) | PBKDF2Passwd | PBKDF2 口令哈希生成工具 | `<终端代码路径>/UCC/origin/module/applications/litep2p_client/security` | 无 |
| liblitep2p (server) | liblitep2p.a | P2P 通信静态库（服务端编译，含 SqlWrapper/MySQL 支持） | `<终端代码路径>/UCC/origin/module/applications/litep2p_server/liblitep2p` | 无 |
| p2pnode (server) | TCServP2PNode (tc-delivery-core-server)、LiteP2PNode、MCastP2PNode | P2P 分发服务器节点：tcserver 版集成分发服务器+MySQL，另有 console、mcast 变体 | `<终端代码路径>/UCC/origin/module/applications/litep2p_server/p2pnode` | /var/log/tc-delivery-core-server-*.log |
| proxyserver (server) | ProxyServer | P2P 代理服务器（服务端编译） | `<终端代码路径>/UCC/origin/module/applications/litep2p_server/proxyserver` | 无 |
| trackerserver (server) | TrackerServer (tc-delivery-core-tracker)、StaticTracker (tc-delivery-static-tracker) | Tracker 服务：console 动态发现节点，static 静态节点列表 | `<终端代码路径>/UCC/origin/module/applications/litep2p_server/trackerserver` | /var/log/tc-delivery-core-tracker-*.log |
| mudfnode (server) | NbdServer (tc-nbdserver)、MUdfServer (tc-mudf-core-server)、MUdfClient、CreateDiffTarget、MergeDiffTarget、CombineDiffTarget、CreateVdf、TuneMUdf (tc-wipemudf) | MUdf 差异镜像工具集：差异数据传输服务端/客户端、差异目标创建/合并/组合、VDF 创建、MUdf 清理调优 | `<终端代码路径>/UCC/origin/module/applications/litep2p_server/mudfnode` | /var/log/tc-mudf-core-server-*.log |
| verifytarget (server) | VerifyTarget | 校验种子目标文件哈希一致性 | `<终端代码路径>/UCC/origin/module/applications/litep2p_server/verifytarget` | 无 |
| createcache (server) | CreateCache (tc-createbitmap) | 按位图创建 P2P 缓存文件 | `<终端代码路径>/UCC/origin/module/applications/litep2p_server/createcache` | 无 |
| createseed (server) | CreateSeed (tc-delivery-core-import) | 从文件创建 P2P 种子（内容导入发布） | `<终端代码路径>/UCC/origin/module/applications/litep2p_server/createseed` | /var/log/tc-delivery-import.log-*.log |
| extfsbitmap (server) | ExtFsBitmap (tc-extfsbitmap) | 导出 ext2/3/4 文件系统块位图 | `<终端代码路径>/UCC/origin/module/applications/litep2p_server/extfsbitmap` | 无 |
| fastcat (server) | FastCat (tc-fastcat) | 按位图快速拼接/读出文件 | `<终端代码路径>/UCC/origin/module/applications/litep2p_server/fastcat` | 无 |
| fastcopy (server) | FastCopy (tc-fastcopy) | 按位图多线程快速复制整盘/文件 | `<终端代码路径>/UCC/origin/module/applications/litep2p_server/fastcopy` | 无 |
| fixgptimg (server) | FixGptImg (tc-fixgptimg) | 修复 GPT 镜像/分区表 | `<终端代码路径>/UCC/origin/module/applications/litep2p_server/fixgptimg` | 无 |
| security (server) | PBKDF2Passwd | PBKDF2 口令哈希生成工具 | `<终端代码路径>/UCC/origin/module/applications/litep2p_server/security` | 无 |
| luaserver | luaserver (启动脚本)、openresty-bin、uccluascript/*.lua | 基于 openresty(nginx) 的 Lua 业务服务端，提供 UCC 客户端状态统计、P2P 下载控制等业务；含 conf(nginx 配置)、bin/ctrl 控制脚本、client(ramdisk 侧 lua 客户端) | `<终端代码路径>/UCC/origin/module/applications/luaserver` | logs/error.log |
| tc-net | tc-net | VDC IP 广播发现服务端，守护进程监听 UDP 9999，应答 IP_FOUND 并回报 VDC IP | `<终端代码路径>/UCC/origin/module/applications/tcnet` | syslog（openlog "tc-net"） |
| tc-net-cli | tc-net-cli | VDC IP 广播发现客户端，广播 IP_FOUND、解析 ACK 并把 VDC IP 写入指定文件 | `<终端代码路径>/UCC/origin/module/applications/tcnet-client` | 无 |
| NbdServer (独立) | NbdServer (安装映射为 tc-client) | 静态链接 liblitep2p 与 RawImageFile/Qcow2ImageFile/Qcow2FileLib 的 NBD 服务器，导出块设备/镜像 | `<终端代码路径>/UCC/origin/module/applications/NbdServer` | 无 |

### UCC/origin/module/os-agents 模块

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|----------|--------|--------|
| ucc_setup | ucc_install.bat、各子目录 *_install.bat、tciunzip.vbs | Windows 瘦终端 OS 基线部署脚本集：一键安装 FS/存储/VFS/VRS 驱动、UCC 应用/服务、凭据提供程序、证书与 SSL 库并启用 RDP | `<终端代码路径>/UCC/origin/module/os-agents/ucc_setup` | C:\ifsetup2.log |
| clientControl21 | tcdclt.lite、shutdown-notify、TcDumpNic、TcKvParser | TCI 瘦终端 Meta OS 预启动环境客户端控制守护进程与配套工具（BUILD_ARGS=META_OS=1，install.preboot） | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21` | 无（DEBUG 宏输出） |
| clientControl22 | tcctl.linux、tcctl.static.and | 面向通用 Linux / Android（静态）环境的终端控制套件；源文件与 clientControl21 相同 | `<终端代码路径>/UCC/origin/module/os-agents/clientControl22` | 无 |
| TcService | tcdclt.lite、tcctl.linux、tcctl.static.and、shutdown-notify；Win32: TcSvcMonitor.exe | 终端客户端控制守护进程：与 192.168.0.1:9218 服务器通信（注册/心跳/状态上报、部署/重启/关机/初始化/格式化/升级固件/改分辨率/USB 控制命令），组播 226.1.1.1:20000 收发数据；Windows 侧为监视服务 | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcService` | 无 |
| TcDumpNic | TcDumpNic | 枚举本地网卡并输出 IP/MAC/名称 | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcDumpNic` | 无 |
| TcKvParser | TcKvParser | key=value 配置解析命令行工具（输出 CSV 字段值） | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcKvParser` | 无 |
| TcChgres | tcchgres.exe | Windows 屏幕分辨率读取/设置/保存 | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcChgres` | 无 |
| TcCredProvider | TcCredProvider.dll | Windows 凭据(Credential)提供程序：登录界面用户名/密码/PIN、首次登录改密 | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcCredProvider` | 无 |
| TcGetNetworkConfig | getnetcfg.exe | 读取/校验 tcnet.conf 网络参数（BOOTPROTO/HWADDR/IP/NETMASK/GATEWAY/DNS） | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcGetNetworkConfig` | 无 |
| TcGetUsername | getusername.exe | 从 .tc.passwd 读取登录用户名并打印 | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcGetUsername` | 无 |
| TcMd5sum | md5sum.exe | SHA256/MD5 校验和计算与校验工具 | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcMd5sum` | 无 |
| TcDebugLib | libTcDebugLib.a | 调试/日志输出库 | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcDebugLib` | 无 |
| TcNtLib | libTcNtLib.a | 跨平台文件读写/内存打包等基础工具库 | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcNtLib` | 无 |
| TcKeyValueLib | libTcKeyValueLib.a | key-value 配置解析库（v1，供 getnetcfg/getusername/TcKvParser 使用） | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcKeyValueLib` | 无 |
| TcKeyValueLib2 | libTcKeyValueLib2.a | key-value 配置解析库（v2） | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcKeyValueLib2` | 无 |
| TcGetoptLib | libTcGetoptLib.a | getopt 风格命令行参数解析库 | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcGetoptLib` | 无 |
| TcHashLib | 静态库（Windows CryptAPI 封装） | MD5/SHA256 哈希库（供 TcMd5sum 使用） | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcHashLib` | 无 |
| TcNtLib2 | 库（.cpp 仅 Windows 工程） | Windows NT 工具库 v2 | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcNtLib2` | 无 |
| tc_drv (存储驱动) | tccdriver.sys（win7/win10×i386/x64）、tccon.exe、安装脚本 | UCC 存储适配器驱动（SCSIAdapter，tcc.inf），附带测试签名/隐藏 D 盘/页面文件迁移/关休眠与 Windows Update 等配置 | `<终端代码路径>/UCC/origin/module/os-agents/ucc_setup/tc_drv` | 无 |
| tcvfs_drv (VFS 驱动) | TcVfs.sys、tcvfs.cat、TcVfs.inf | VFS 文件系统过滤驱动（ActivityMonitor 类） | `<终端代码路径>/UCC/origin/module/os-agents/ucc_setup/tcvfs_drv` | 无 |
| tcvrs_drv (VRS 驱动) | TcVrs.sys、tcvrs.cat、TcVrs.inf | VRS 过滤驱动（ActivityMonitor 类） | `<终端代码路径>/UCC/origin/module/os-agents/ucc_setup/tcvrs_drv` | 无 |
| tc_cred (凭据安装包) | TcCredProvider.dll(amd64/x86)、install/uninstall.bat、reg 文件 | 登录凭据提供程序的安装/注册/卸载/移除 | `<终端代码路径>/UCC/origin/module/os-agents/ucc_setup/tc_cred` | 无 |
| ext2fsd | 引用 Ext2Fsd-0.62.zip、tciunzip.vbs | 安装 Ext2/3/4 文件系统驱动，使 Windows 可访问 Linux 数据分区 | `<终端代码路径>/UCC/origin/module/os-agents/ucc_setup/ext2fsd` | 无 |
| tc_app (应用/服务包) | TcSvcMonitor.exe、MUdfClientSvc.exe+liblz4.dll、TCUpdate.exe、TcKvParser.exe、md5sum.exe、getusername.exe、getnetcfg.exe、tcchgres.exe、setcon.exe、TcUsbCtrl.bat、ifsetup2.bat、delDosDev.bat、SSL DLL | 安装 UCC 应用/Windows 服务（TcSvcMonitor、MUdfClientSvc）、防火墙放行、注册开机启动（TCUpdate.exe）、复制证书与 SSL 库、启用 RDP | `<终端代码路径>/UCC/origin/module/os-agents/ucc_setup/tc_app` | C:\ifsetup2.log |

### UCC/3rdParty 第三方模块

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|----------|--------|--------|
| kernel (Linux 5.10) | bzImageEfi、bzImageRam (vmlinuz/bzImage) | Linux 5.10 内核，含 TCI 自定义补丁 (linux-5.10-efi.patch / linux-5.10-ram.patch) 与 EFI/RAM 两套 .config；同时签名 longjmp.bin 为 longjmp.signed.bin | `<终端代码路径>/UCC/3rdParty/kernel` | dmesg / kernel.log |
| qemu | qemu-system-x86_64 | QEMU 6.0.0 虚拟机监视器，含 br2.patch 与 qemu-6.0.0.patch，启用 system/kvm/vnc/sdl/vhost-net，目标 x86_64-softmmu | `<终端代码路径>/UCC/3rdParty/qemu` | 无 |
| seabios-legacy | Csm16.bin (bin/release/)、Csm16-debug.bin (bin/debug/) | SeaBIOS 1.9.0 旧版 BIOS 固件，含 seabios-legacy.patch，安装至 loaders/Legacy/kloader | `<终端代码路径>/UCC/3rdParty/seabios-legacy` | 无 |
| seabios-uefi | Csm16.bin (bin/release/)、Csm16-debug.bin (bin/debug/) | SeaBIOS 1.9.0 UEFI 版 BIOS 固件，含 seabios-uefi.patch，安装至 loaders/UEFI/kloader_UEFI | `<终端代码路径>/UCC/3rdParty/seabios-uefi` | 无 |
| e1000e | e1000e.ko | Intel e1000e 网卡驱动补丁，修正 netdev.c 中 CONFIG_PM 守卫下 e1000e_pm_thaw 调用 | `<终端代码路径>/UCC/3rdParty/e1000e` | 无 |
| busybox | busybox | 嵌入式 Linux 工具集，提供 busybox.config 配置 (CONFIG_BUSYBOX，交叉编译 x86_64-linux-) 供 buildroot 集成 | `<终端代码路径>/UCC/3rdParty/busybox` | 无 |
| xampp | lampp-8.1.6.0-el8.x86_64.rpm（含 httpd、mysqld 等） | XAMPP 8.1.6 AMP 集成包 (Apache+MySQL+PHP)，通过 lampp.spec 打包成 RPM，安装至 /opt/lampp | `<终端代码路径>/UCC/3rdParty/xampp` | 无 |
| ramdisk | VBoxExt4.efi | initramfs 启动盘构建，提供 VBoxExt4.efi 用于 EXT4 文件系统引导 | `<终端代码路径>/UCC/3rdParty/ramdisk` | 无 |
| buildroot | buildroot staging/rootfs 目录树、bzImage (Linux 5.15.15) | Buildroot 2021.11 嵌入式 Linux 构建系统，含 ucc-buildroot.patch；内建 Linux 5.15.15 内核，hostname=UCC；rootfs 各 TARGET_ROOTFS_* 均禁用，产物为 staging/rootfs 目录树 | `<终端代码路径>/UCC/3rdParty/buildroot` | 无 |
| fs-legacy | ext4.c、ntfs.c (grub 文件系统模块) | 旧版客户端文件系统支持，基于 grub-0.97 (ext2fs) 与 grub-2.02-beta3 (ntfs)，通过 fs-legacy.patch 修改 | `<终端代码路径>/UCC/3rdParty/fs-legacy` | 无 |

### UCC 打包/工具/部署目录

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|----------|--------|--------|
| docker (构建环境镜像) | tci-buildenv 镜像 | UCC 编译打包用的基础构建环境镜像定义 | `<终端代码路径>/UCC/docker` | 无 |
| tools (menuconfig 工具) | dialog-1.3-13.20171209.el8.x86_64.rpm；menuconfigd、menuconfig.sh | 字符界面 IP/网卡配置工具集：menuconfigd 守护进程 + menuconfig.sh 配置脚本，install.sh 安装 dialog RPM 并注册 tcs-menuconfigd systemd 服务常驻 | `<终端代码路径>/UCC/tools` | /var/log/menu_error.log |
| misc (EFI Shell 工具) | Shell.efi、ShellD.efi、GetDeviceId.efi、AutoResizeConsole.efi | 预启动(EFI/BIOS 阶段)辅助工具：EFI Shell、设备 ID 获取、控制台自动缩放 | `<终端代码路径>/UCC/misc` | 无 |
| preboot (预启动加载器) | kloader.uefi、DiskImgDxe.efi、DiskImgDxe-debug.efi | UEFI 启动阶段内核加载器与磁盘镜像 DXE 驱动，装配进 preboot 启动镜像发布 | `<终端代码路径>/UCC/preboot` | 无 |
| win32 | 无（空目录，仅 .gitignore） | Windows 端工具/产出预留位置，本版本为空 | `<终端代码路径>/UCC/win32` | 无 |
| containerization | ucc-server.docker.tar.gz | 容器化全流程：prepare-repo.sh 制作本地 docker-ce yum 源、package.sh 将 RPM+licensed 打进镜像并打包、localinstall.sh 离线装 docker-ce、ucc-server.sh 加载/启动/停止容器、ucc-licensed.sh 启动 license server、setup/post_setup.sh 容器内初始化数据库与 PXE | `<终端代码路径>/UCC/containerization` | 无 |
| linux | 无（空目录，仅 .gitignore） | Linux 端工具/产出预留位置，本版本为空 | `<终端代码路径>/UCC/linux` | 无 |
| server/opt/tci/licensed | tci-license-server、tci-license-server-env | UCC license 服务器二进制及运行环境定义（MySQL 连接、license 目录），供容器化与 RPM 打包部署 | `<终端代码路径>/UCC/server/opt/tci/licensed` | 无 |
| origin (TCI 构建系统主入口) | ucc 系列 RPM 及 output/dist 安装包 | origin 顶层构建脚本组：bld.sh、tcibld.sh、tcisetup.sh、tci-build-check.sh+tci-checker.py、tci-fetch.py、tci-get-module-order.py，及 project.tcidsc/project.tcirepo/env.tcilst/env-pre.tcilst/version 等配置清单 | `<终端代码路径>/UCC/origin` | 无 |

### UCC-webui 前端模块

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|----------|--------|--------|
| UCC-webui 工程配置 | dist/ 静态资源包 | 前端构建工程配置（package.json、vite.config.js、vue.config.js、theme.config.json、tsconfig.json、babel.config.js、yarn.lock） | `<终端代码路径>/UCC-webui/` | 无 |
| src 应用主程序 | dist/ | Vue 应用入口（src/app.ts）与全局路由（src/router/index.ts），路由含 boot/guide/login/resource/setting 五个页面 | `<终端代码路径>/UCC-webui/src/` | 浏览器控制台 |
| boot 启动环境检测 | dist/ | 终端开机环境探测：检测 VDC 网络连通、认证方式，检查固件更新与镜像更新后跳转引导/登录页 | `<终端代码路径>/UCC-webui/src/views/boot/` | 浏览器控制台 |
| guide 首次引导向导 | dist/ | 首次使用引导（三步向导）：设置终端名称、网络配置、注册 VDC 地址 | `<终端代码路径>/UCC-webui/src/views/guide/` | 浏览器控制台 |
| login 登录认证 | dist/ | 登录页：用户名密码认证 / 终端认证、记住密码、自动登录、磁盘健康检查弹窗 | `<终端代码路径>/UCC-webui/src/views/login/` | 浏览器控制台 |
| resource 资源(镜像)管理 | dist/ | 镜像资源列表：更新/上传/下载进度、镜像校验、删除、进入系统、强制注销与磁盘清理 | `<终端代码路径>/UCC-webui/src/views/resource/` | 浏览器控制台 |
| setting 系统设置 | dist/ | 系统设置中心（导航含4个子页）：终端名称、VDC 地址、网络配置、系统重置 | `<终端代码路径>/UCC-webui/src/views/setting/` | 浏览器控制台 |
| components 公共组件 | dist/ | 公共组件：system_bar 系统顶栏（返回/注销/设置/重启/关机/管理员密码确认/磁盘弹窗）、update 镜像更新进度/校验/排队弹窗、svg_icon | `<终端代码路径>/UCC-webui/src/components/` | 浏览器控制台 |
| api 后端接口封装 | dist/ | 后端接口客户端：guide、login、image、settings、system 五个 Server 类（axios 封装） | `<终端代码路径>/UCC-webui/src/api/` | 浏览器控制台 |
| stores 状态管理 | dist/ | Pinia store：镜像更新状态/操作类型/上传/进入系统遮罩（image.ts）、页面来源记录（route_info.ts） | `<终端代码路径>/UCC-webui/src/stores/` | 浏览器控制台 |
| hooks 组合式逻辑 | dist/ | 组合式逻辑：update（镜像上传/下载/校验流程）、mask、modal、message、message_box、canceler、log、proxy、验证表单等 | `<终端代码路径>/UCC-webui/src/hooks/` | 浏览器控制台 |
| utils/const/i18n 基础设施 | dist/ | axios 封装与拦截器（utils/axios）、表单校验（utils/validations）、全局常量与枚举（const/）、国际化语言包 zh-CN/en-US（i18n/） | `<终端代码路径>/UCC-webui/src/` | 浏览器控制台 |
| bin 工具脚本 | 无（开发辅助） | IE11 调试/清理脚本（debug_ie11.js、undebug_ie11.js、remove_use_strict.js、sync_theme.js、ie11_tool.js） | `<终端代码路径>/UCC-webui/bin/` | 无 |
| public/static 静态资源 | dist/ | 静态资源：index.html、login.html（登录入口页）、theme、locale 语言包目录 | `<终端代码路径>/UCC-webui/public/、UCC-webui/static/` | 浏览器控制台 |
| legacy_lib 遗留库 | 无 | 目录存在但内容为空（无代码） | `<终端代码路径>/UCC-webui/legacy_lib/` | 无 |

---

## 功能列表

> 说明：成功日志/异常日志列中，"[READ]" 表示从源码中直接读到的字符串；"[INFER]" 表示基于功能语义推断。

### A. UCC/origin/module 核心功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 | 成功日志 | 异常日志 |
|--------|----------|--------|----------|--------|----------|
| MySQL 数据库服务 (tcs-data.service) | tcserver | systemd 单元：启动 /opt/lampp/bin/mysql.server | 无 | "UCC Server Database Service" (journalctl) [INFER] | "tcs-data.service: Scheduled restart job"、"Failed to start UCC Server Database Service" [INFER] |
| Apache/XAMPP Web 服务 (tcs-web.service) | tcserver | systemd 单元：/opt/lampp/lampp startapache | tcs-data | "UCC Server Web Service"、"startapache" | "tcs-web.service: Scheduled restart job" [INFER] |
| 环境初始化 (tcs-setup.service → setup_services) | tcserver | After=tcs-data+tcs-web；清 /opt/tci/var/*、chmod tftpboot、清残留 pid | tcs-data、tcs-web | "===================================================================="、"chmod ... 755 /opt/tci/tftpboot" | "rm --force --verbose ... pid"（清 mysql/sync/ccontrol 残留 pid） |
| 网络服务 (tcs-net-server) | tcserver | systemd 单元：tc-net -p 9999 | 无 | "UCC net server service"、端口 9999 监听 | "Restart=on-failure"、"Failed to start UCC net server service" [INFER] |
| 客户端控制服务 (tcs-ccontrol-server) | tcserver | systemd 单元：tc-client-control-server --daemon 9218 | tcs-setup | "UCC client control service"、端口 9218 | ExecStartPre "rm -f /opt/tci/var/tc-ccontrol-server.pid"、"Restart=on-failure" |
| 磁盘镜像服务 (tcs-disk-server) | tcserver | systemd 单元：tc-sync-server -r -p 9228 | tcs-setup | "UCC disk image server service"、端口 9228 | setup_services 清 pid、"Restart=on-failure" |
| P2P tracker (tc-delivery-tracker) | tcserver | 启动 tc-delivery-core-tracker (max_nodes=500, max_seeds=2000) | tcs-setup | "Starting tc-delivery-core-tracker: "、"0" (RETVAL=0) | check 失败 exit 4(非root)/5(无执行权限)、"Stopping tc-delivery-core-tracker" |
| P2P node (tc-delivery-server) | tcserver | 启动 tc-delivery-core-server (node_name=tcserver)，等待 MySQL ready | tcs-disk-server | "Starting tc-delivery-core-server: "、"status=0"、"waiting for MySQL ready..." 等到 | "waiting for MySQL ready..." 超时 10 次、"not running, execute it..."、"status=1" |
| 种子制作 (tc-delivery-import) | tcserver | 调用 createseed=tc-delivery-import 制作 P2P 种子 | tc-delivery-server | "$seed_file already exist" (幂等)、"create cache file for raw os img" | "create seed failed: $RETVAL" |
| 镜像 MD5 计算 (tc-image-md5sum) | tcserver | 生成镜像 .md5sum 校验文件 | 无 | md5sum stdout 输出 | "Usage: tc-image-md5sum <osimg>"、"create cache failed" |
| MUDF 服务 (tc-mudf-server) | tcserver | 启动 tc-mudf-core-server (psup_root=/opt/tci/upload/ps, psdw_root=/opt/tci/psroot) | tc-delivery-tracker | "Starting tc-mudf-core-server: "、"OK" (stop) | check 失败 exit 4/5、"status=1" |
| 静态/WAN tracker (tcs-delivery-static-tracker) | tcserver | tc-delivery-static-tracker 1000 /opt/tci/etc/tcs-wan | 无 | "UCC delivery static tracker" [INFER] | "Restart=on-failure" [INFER] |
| 服务看护 (ucc-service-monitor) | tcserver | 每分钟 cron 巡检 mysqld/httpd/tc-client-control-server/tc-sync-server/tc-net/tc-mudf-core-server/tc-delivery-core-{tracker,server}/luaserver，重启失败服务 | 全部服务 | "ucc-service-monitor restart ${service}" 后服务存活 (process_alive/service_alive 通过) | "process_alive 参数错误"、"service_alive 参数错误"、systemctl restart 失败 |
| VDC 每 10 分钟同步 (vdc-10min-data-sync) | tcserver | cron 每 10min 取 VDC 时间校时，清理过期文件 | 无 | tci_sync_vdc_time 取到 time + date 校时成功、walk_dir_rm 完成 | "系统错误：UCC配置文件$TC_INI不存在！"、"系统错误：VDC IP为空！"、"系统错误：wget执行失败！"、"系统错误：获取时间为空！" |
| Edge 节点管理 (ucc-edge-admin) | tcserver | deploy/auth/pull/push/firmware/deploy_id 子命令对 edge 节点做远程运维（SSH/rsync） | tc-perm | deploy: ssh-copy-id 成功；auth: "ssh -oBatchMode=yes root@ip who" 返回 0；pull/push rsync 成功；firmware: tc-config fw.version/fw.upgrade 成功 | ping -c 1 失败、ssh BatchMode 认证失败、rsync 非零返回 [INFER] |
| 初始化后配置 (post_setup) | tcserver | 容器/RPM 安装后初始化：tci-db-manager、写 /opt/tci/etc/done | 无 | "tci-db-manager db.logbin/db.init/user.init"、"done" | "Warn: No TCI client firmwrae found"（缺 /opt/tci/etc/fw/tc_firmware） |
| tc-config 配置工具 | tcserver | 服务器配置命令行工具，配置 NIC IP/dnsmasq/网卡等 | 无 | "status=0"、"dnsmasq.dhcp/dns start" 生效 | exit $EXIT_USAGE_ERROR、"Input the IP address for NIC ... in CIDR notation"（输入非法循环） |
| 服务器备份 (tcs-backup.service/.timer) | tcserver | systemd timer：tc-ar push ${backup_mode} ... 备份 | 无 | "UCC server backup service"、"tc-ar push ${backup_mode} ..." 成功 [INFER] | tc-ar push 非零返回 [INFER] |
| dnsmasq DHCP/TFTP | tcserver | dnsmasq.conf + dnsmasq-tftp.conf + conf-dir=/etc/dnsmasq.d 提供 DHCP/TFTP | 无 | journalctl -u dnsmasq: "DHCPDISCOVER"、"DHCPOFFER"、"DHCPACK"、TFTP "RRQ" | "dnsmasq: failed to create listening socket"、"no address range available for DHCP request" [INFER] |
| 预启动 Web UI 后端 | tcentry2-bserver | bserver.py (Flask)：终端预启动界面登录/注册、设置、键盘映射、镜像下载管理、客户端上下文与 RSA 认证 | 3rdparty1、tcentry2-webui | "[bserver-log] ... \"success\": True"、tc-auth.sh ret=0、"offline = %s ,return code: ret=0" | "[bserver-log] ... return code: ret=%d ; out=%s ; err=%s"、"error_message"、RSA 加密 err_msg |
| 预启动全屏界面 | tcentry2-webui | tcentry2 (Qt WebView)：全屏显示 bserver 网页 UI，支持 F1/F2 调试热键 | tcentry2-bserver | F1 帮助 "F1 - show this help message"、"current url: %s" | onUrlChanged 跳转异常 [INFER] |
| 触摸屏自动校准 | tsautocal | 读取 fb 显示分辨率与触摸输入绝对坐标，计算触摸屏校准参数 | 无 | stdout "screen: (%u, %u)"、"touch: (%u, %u)"、输出 7 个校准参数 "%d %d %d %d %d %d %d" | "tscalibrate <fbdev> <tsdev>"、"open(%s) failed: %d"、"ioctl(FBIOGET_VSCREENINFO) failed: %d"、"ioctl(ABS_X) failed: %d"、"ioctl(ABS_Y) failed: %d" |
| setuid 权限代理 | tcperm | tc-perm 交换 uid/euid 后以特权执行命令 | 无 | "tcperm <cmd>" 成功执行 [INFER] | "usage:" |
| 磁盘标签生成 | gendtag | 读取磁盘 MBR 签名与分区2偏移，写入 pagefile.disk 标签文件 | 无 | "sig=..., offset=..." (读出签名与偏移并写入) | "gendtag </dev/sda> </mnt/disk/pagefile.disk>"、"open %s failed: %d"、"read hd sig failed: %d"、"read p2 offset failed: %d" |
| Legacy BIOS 引导 | legacyloader | kloader.legacy 在 Legacy BIOS 环境加载内核/固件 | ramdisk、gendtag | 串口输出（闭源 SDK）[INFER] | 串口输出（闭源 SDK）[INFER] |
| UEFI 引导 | efiloader | kloader.uefi 封装 UEFI/CSM/MFD 组件加载引导 | ramdisk | 串口输出 [INFER] | 串口输出 [INFER] |
| ramdisk 镜像构建 | ramdisk | build-ramdisk.sh 组装 rootfs、网络/ssh/qemu/wpa 组件与 tc 脚本，生成 preboot.iso、tcinimagecreator.iso、tc_firmware | tcentry2、gendtag、tsautocal、legacyloader、efiloader、tcserver | "prepare 3rd packages"、"create build directory..."、"install prebuilt into build rootfs..."、"install vboxext4.efi..." | "error: can not find file $tmpfile"、"error: fail to prepare ingredients for ramdisk"、"error: $VBOXEXT_FILE : missing file" |
| 终端有线网络配置 (tc-cfgnet.sh) | ramdisk | 终端启动后通过 dhcpc 或静态配置网卡 | 无 | "set $IFACE: $ip/$mask"、"set gateway: $gw"、"use dhcpc on $IFACE"、写 OSNET_CONF | "net status: line down"、"$IFACE not exit"、"ifconfig failed"、/var/log/udhcpc.log |
| 终端 WiFi 配置 (tc-cfgwifi.sh) | ramdisk | 通过 wpa_cli 配置 WiFi 连接 | 无 | "CONNECTED" (wpa_cli CTRL-EVENT-CONNECTED) | "NETWORK-NOT-FOUND"、"auth_failures"、"wpa_supplicant not running"、"$WLANCFG_FILE not exist" |
| 终端镜像获取 (get_img.sh.net) | ramdisk | 终端向 VDC 请求并下载/合并镜像 | tc-server、tc-mudf-server、tc-delivery | "shell start $0 $@"、"$4: id_c=$CURID, id_s=$osid"、"merge success, delete: local updated"、"merge img ret = 0"、"mudf version: s=$mudf_sver, c=$mudf_cver" | "OS img id not match"、"get OS sync info failed"、"os sync is empty"、"sync OS failed"、"create mdf/udf failed"、用户可见错误："镜像下载失败，请检查网络"/"镜像合并失败，请联系管理员"/"镜像校验失败，请联系管理员"/"获取镜像seed文件失败，请联系管理员"/"磁盘剩余空间不足，下载失败!" |
| 终端镜像增量更新 (image_update.sh) | ramdisk | 终端镜像增量更新流程 | tc-mudf-server | "OS img id not match, delete it..."、"merge success..."、"merge img ret = 0" | "get OS sync info failed"、"sync OS failed, ret = "、上述中文错误信息同 get_img |
| 个人数据同步 (sync_img.sh) | ramdisk | 终端关机/注销时上传 mdf/udf 个人数据差异到服务器 | tc-mudf-server | "shell: sync_img.sh"、"sync ($4-$2.mdf/udf -> $DFNAME.mdf/udf)..."、"update mdf/udf version: $mudf_sver -> $mudf_cver"、"<$UPLOADSYSDATA>" | "OS img id not match"、"permission denied"、"check failed: server refused to accept the cache"、"communicate with server timeout"、"get mdf/udf version failed"、"mdf/udf version not match: s=, c="、"upload mdf/udf files failed"、"update mdf/udf version failed" |
| P2P 下载许可 (tc-download-start.sh) | ramdisk | 终端向 luaserver 申请 P2P 下载许可 | luaserver | exit 0 (luaclient.lua $server 9230 $sn p2p_dl_ctrl sdl 返回 success=true) | tci_err "request: download allow check failed!, success = false"、"...failed: err = $err_info"、"...failed: result = $result"、exit 1/2/3/4/5 |
| P2P 下载完成上报 (tc-download-end.sh) | ramdisk | 终端 P2P 下载完成向 luaserver 上报 | luaserver | tci_info "request: download finished  success: result = $result" | tci_err "request: download finished  failed!, success = false"/"...failed: err = $err_info"/"...failed: result = $result" |
| 镜像 MD5 校验 (verify_img.sh) | ramdisk | 终端下载后对镜像做 MD5 校验 | 无 | "verify $TARGET_FILE($MD5SUM_FILE)"、"client's checksum=$c_sum" == "server's checksum=$s_sum" | "<$CHKSUMNOTMATCH>, rm $TARGET_PATH/$TARGET_FILE"（校验失败删除） |
| 终端启动入口 (start_tcentry2.sh) | ramdisk | 挂载 system partition 后启动 tcentry2 | tcentry2 | "mount system partition" 成功 (rsvd_err=0)、record_launch_time | rsvd_err=14 (mount 失败)、"shutdown system..."；rsvd_err: 0=ready,1=fschking,2=full,3=not mounted,11=partition not exist,12=fschk failed,13=need reboot,14=mount failed,15=invalid TC partition |
| 服务器 RPM 打包 | rpm_specs | 8 个 spec 将服务器各组件打成 ucc-server/ucc-database/ucc-license-server/ucc-netboot/ucc-client/ucc-webui/ucc-manual/ucc-lua-server RPM | tcserver、webconsole、3rdparty1、ramdisk | rpmbuild "Wrote: ...rpm" [INFER] | rpmbuild error [INFER] |
| Web 前端静态资源 | 3rdparty1 | bootstrap3.3.6 供 webconsole，bootstrap5.0.2/jquery3/bootbox/chart.js 供 bserver 与 webconsole | 无 | — | — |
| TCI 配置解析 | basetool | tci-parser 对 TCI 键值/配置文件（tcim/tcilst 类）做解析 | 无 | 解析成功输出键值 [INFER] | 解析失败返回非零 [INFER] |
| webconsole 登录页展示 | webconsole | 渲染管理员登录页，做安装/管理员检查 | 无 | login.php 渲染 | HTTP/1.1 403 Forbidden（缺 TC_UCC_WEB_ENABLE_CHECK_PATH）、跳转 setup_denied.php / create_admin.php / zbroswer_denied.html |
| webconsole 管理员登录 (rest/auth.php) | webconsole | 校验用户名/密文密码，建立 session | 无 | "TC_L Auth session ..."、rest_result_ok(login_page)、$_SESSION["uid"] | "TC_W Auth Error, missing name/password"、rest_error("e_fail_login"/"e_account_locked"/"e_account_not_approved"/"e_invalid_password")、rest_error_mysql("e_database")、"TC_E cannot reset user password in database" |
| webconsole 镜像上传 (osimage_disk_file_upload.php) | webconsole | 分片上传镜像（9527uploadtmp_* 前缀） | 无 | "TC_L clear_old_upload_tmp_folder $c_time - $f_time"、check_upload_finished | "e_tpl_osimages_upload_file_too_small"、"e_tpl_osimages_upload_file_disk_full"、"e_tpl_osimages_upload_file_write_error"、"TC_L $file_name error:..."、$_FILES["file"]["error"] != 0 |
| webconsole 镜像导入/编辑 (bootimage2.php) | webconsole | PUT/POST 客户端镜像，写 image 表与 imageupdatehistory，调 seed_create | tc-delivery-server | "TC_L PUT on client image, $ciid"、"TC_L updated acl_group_personalization: $ps_gids_after"、"TC_L updated acl_group_diffwrite"、"TC_L updated acl_group_read"、"TC_L ACL GroupRead: ..." | "TC_E Cannot create folder for sync image"、"TC_W Cannot clear autoboot flag of all images"、"TC_W Cannot edit bootimage $ciid"、"TC_W Bootimage $image_id not found in database"、"TC_E Cloud FWD error: {json}"、"TC_E failed to update user revision"、"TC_E failed to add history record"、"TC_E cannot create UDF revision record"、seed 表 status="error"/"missing" |
| webconsole P2P 种子管理 (libtc.php seed_create/seed_delete) | webconsole | run_bin_as_root 调 tc-delivery-server add/del seed | tc-delivery-server | run_bin_as_root('tc-delivery-server', "add $seed_id $file_path $seed_path") 成功 [INFER] | DBAL::insert2_table 返回 NULL [INFER] |
| webconsole P2P 服务健康检查 (bootimage2.php) | webconsole | systemd_service_alive("tcs-delivery-server") 检查投递服务 | tc-delivery-server | systemd_service_alive 返回 true | 返回 false [INFER] |

### B. UCC/origin/module/applications 功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 | 成功日志 | 异常日志 |
|--------|----------|--------|----------|--------|----------|
| 升级包执行 | TCUpdate | Windows MFC 对话框工具，启动并监控 UpdatePkg 升级程序 | 无 | [INFER] 启动 tcuppkg.exe -y 成功无显式串 | [INFER] CreateProcess 失败 |
| 客户端同步/部署指令执行 | tc-sync-client | 与同步服务端建立会话，上报客户端状态，接收并执行镜像同步/部署指令 | libcrypto/libssl | [INFER] 登录成功后进入 oslist 选择，无显式 "login ok" 串 | "Error: Incorrect username or password"、"%d times left"、"Error: User with selected OS has been online already"、"Error: maximum login failure times reached"、"Error: User was locked" |
| 获取镜像列表 (syncClient) | tc-sync-client | 同步客户端获取服务端镜像列表 | tc-sync-server | "oslist" (DEBUG 注释)、"Syncing %s ..." | "failed to get oslist"、"send_conf_cmd error"、"tc_cmd in select_osimage error" |
| 镜像同步 | tc-sync-client | 与服务端做镜像数据同步 | tc-sync-server | "Syncing %s ..."、"cmd is RESET_CONF, remove tokenfile" | "Fail to sync %s"、"Sync_os: hd is null"、"select_osimage error"、"do_sync_data send_conf_cmd error" |
| 会话错误处理 (syncClient) | tc-sync-client | 处理与同步服务端的连接/认证/权限错误 | 无 | [INFER] 收到 ACK 即继续 | "Error: Connection has been closed by server"、"Error: Receive failure :%s"、"Error: Send failure :%s"、"Error: You did not login or session timeout"、"Error: Os image version on client differs from the one on server"、"Error: User permission error"、"Error: Image was being locked"、"Error: Image was not ready"、"Error: Server set the response error bit: 0x%x" |
| 服务端守护化 (syncServer) | tc-sync-server | daemonize 守护进程化 | 无 | [INFER] daemonize 成功无显式串 | "Error in daemonize: %s"、"signal error (%s)" |
| 服务端配置加载 (syncServer) | tc-sync-server | 加载 TLS 证书、密钥配置 | 无 | [INFER] 配置加载成功无显式串 | "Failed to get cert dir"、"Failed to set up ca file path: %s"、"Failed to set up cert file path: %s"、"Failed to set up key file path: %s"、"ERROR: server configuration object is NULL" |
| 服务端单实例锁 (syncServer) | tc-sync-server | 文件锁防止单实例冲突 | 无 | [INFER] 获取锁成功 | "Failed opening lock file (%s): %s"、"Failed to delete file (%s): %s" |
| MDF/UDF 差异镜像创建 | createMdfUdf | 基于基础镜像生成 MDF/UDF 差异文件 | 无 | [INFER] 生成成功 | [INFER] 生成失败 |
| MDF/UDF 差异镜像合并 | merge | 将差异文件合并到基础镜像 | 无 | [INFER] 合并成功 | [INFER] 合并失败 |
| MDF/UDF 差异镜像修复 | fixMdfUdf | 修复不一致/损坏的差异镜像 | 无 | [INFER] 修复成功 | [INFER] 修复失败 |
| 部署服务端(发送端) | msock tcdsrv | TC Deployment Server(Sender)，向部署客户端发送镜像/部署数据 | mysqlclient、libssl/libcrypto、libcurl | "register request %s:%d"、"regack send ..."、"chkregack send ..."、"update-reg-ack send ..."、"send_bulk: bulk#: [%d] slots: [%d] hasnext: [%d]"、"start send file [%s] to [%d] clients" | "register request %s:%d: mount local hard drive failed, kicked out"、"regack_send: request buffer failed"、"data_send: request buffer failed" |
| 部署状态机切换 | msock tcdsrv | 服务端状态机 SRV_STATE_INIT/READY/RUN/STOP 切换 | msock | "server: change state to [SRV_STATE_INIT/READY/RUN/STOP]" (tcd_syslog) | [INFER] 状态机异常切换无显式错误串 |
| 部署完成 | msock tcdsrv | 镜像 bulk 发送完成 | msock | "file [%s] sending done" (tcd_syslog)、"finish send file [%s] to [%d] clients"、print_svr_summary_speed | [INFER] 部署超时/丢包重传无显式错误串 |
| 命令分发 | msock tcdsrv | reboot/shutdown/format/initialize/updatefirmware 等命令广播 | msock | [INFER] 各 *_broadcast/*_unicast 发送成功无显式串 | "shutdown_broadcast: request buffer failed"、"reboot_broadcast: request buffer failed"、"format_broadcast: request buffer failed"、"initialize_broadcast: request buffer failed"、"updatefirmware_broadcast: request buffer failed" |
| 部署客户端(接收端) | msock tcdclt | TC Deployment Client(Receiver)，接收部署数据并应用 | msock | "create <%s> successfully"、"pktack_send: bulk# [%d], cbulk: [%d]"、"=====>>>>> invoke weiyu's script: id=%d image=[%s]" | "do not mount local hard disk, so cannot deploy"、"create <%s> failed"、"bulk# mismatch: incoming bulk [%d-%d] --- cbulk [%d]"、"loss slots in bulk #%d"、"last packet of the whole file, exit"、"---------->>>> cbulk mismatch: client [%d] and server [%d]" |
| 部署注册检查 | msock tcdreg | 检查本地客户端是否已注册 | msock | "proc_tcdmsg_reg: chkreg ack"、"proc_tcdmsg_reg: reg ack"、"proc_tcdmsg_reg: reg-update ack" | "unknown tcdmsg type @ client: [%d]" |
| 活动用户检测 | msock tcdactusr | 测试客户端活动用户状态 | msock | [INFER] msg->type=TCDMSG_ACTUSR 发送成功无显式串 | "malloc" (perror) |
| 部署控制器 | msock tcdctl | 命令行下发部署控制操作 | msock | [INFER] cmdstart/cmdrun/cmdlist/cmdquit/cmdreboot/cmdshutdown 发送成功无显式串 | "regack_send: request buffer failed"、"notify_send: request buffer failed"、"sendto: notify_send" (perror) |
| Windows 文件/卷工具 | NtFileUtils | LibNtFile 动态库与 cat/out/trunc/volinfo/test 工具 | 无 | [INFER] 文件操作成功 | [INFER] 文件操作失败 |
| P2P 通信原语库 | liblitep2p | 连接/Reactor、TCP/UDP/组播、加解密、种子管理、上下行会话 | libssl/libcrypto、liblz4 | [INFER] DBG 宏无统一成功串 | [INFER] DBG 输出错误信息 |
| P2P 节点(分发) | p2pnode | P2P 节点收发种子数据 | liblitep2p、mysqlclient(tcserver) | [INFER] printf/cout 无统一成功串 | [INFER] printf/cout 输出错误 |
| P2P 代理中转 | proxyserver | 转发/中转 P2P 连接 | liblitep2p | [INFER] | [INFER] |
| 节点 Tracker 服务 | trackerserver | 节点发现/tracker 服务 | liblitep2p | [INFER] | [INFER] |
| 差异数据上传/下载服务端 | mudfnode MUdfServer | 管理 psup/psdown/osdata/osimg 目录，提供差异目标传输 | liblitep2p | [INFER] | [INFER] |
| 差异数据上传/下载客户端 | mudfnode MUdfClient | 上传/下载差异目标数据 | liblitep2p | [INFER] | [INFER] |
| 差异目标创建/合并/组合 | mudfnode CreateDiffTarget/MergeDiffTarget/CombineDiffTarget | QCOW2/Raw 差异目标的创建、合并与组合 | liblitep2p | [INFER] | [INFER] |
| VDF 文件创建 | mudfnode CreateVdf | 创建 VDF 格式文件 | liblitep2p | [INFER] | [INFER] |
| MUdf 清理调优 | mudfnode TuneMUdf | 清理/调校 MUdf (安装为 tc-wipemudf) | liblitep2p | [INFER] | [INFER] |
| 块设备 NBD 导出 | mudfnode NbdServer | 通过 NBD 协议导出块设备/镜像 | liblitep2p、libnl-genl-3/libnl-3 | [INFER] | [INFER] |
| 种子目标校验 | verifytarget | 校验种子目标文件哈希/一致性 | liblitep2p | [INFER] | [INFER] |
| 缓存创建 | createcache | 按位图创建 P2P 缓存文件 | liblitep2p | [INFER] | [INFER] |
| 种子创建(发布) | createseed | 从文件创建种子并发布/导入 | liblitep2p | [INFER] | [INFER] |
| ext 文件系统位图 | extfsbitmap | 解析 ext2/3/4 超级块/块组导出块位图 | liblitep2p | [INFER] | [INFER] |
| 快速拼接读出 | fastcat | 只读需要的块，按位图拼接输出文件 | liblitep2p | [INFER] | [INFER] |
| 快速复制 | fastcopy | 多线程按位图快速复制整盘/文件 | liblitep2p | [INFER] | [INFER] |
| GPT 镜像修复 | fixgptimg | 解析 MBR/GPT 分区表并修复 GPT 镜像 | liblitep2p | [INFER] | [INFER] |
| 口令生成 | security PBKDF2Passwd | 用 OpenSSL EVP 生成 PBKDF2 口令哈希 | libcrypto | [INFER] | [INFER] |
| Lua 业务服务 | luaserver | openresty(nginx) 承载的 Lua 业务：客户端状态统计、P2P 下载控制等 | openresty | [INFER] comm_mylog.lua log 记录 | [INFER] log/err 记录失败 |
| VDC IP 广播发现(服务端) | tc-net | 守护进程监听 UDP 9999，应答 IP_FOUND | 无 | "[tcnet]get vdc ip success, ip:%s"、"Client connection information, IP: %s, Port: %d"、"[tcnet]send ack to client: count:%d, buffer:%s"、"select return, ret:%d" | "Error in daemonize: %s"、"create sock error, sock:%d"、"bind error, ret:%d"、"[tcnet]get vdc ip failed"、"[tcnet]recv invalid msg, msg:%s, client_ip:%s"、"select error"、"select timeout" |
| VDC IP 广播发现(客户端) | tc-net-cli | 广播 IP_FOUND，解析 IP_FOUND_ACK 得到 VDC IP | 无 | [INFER] 收到 "IP_FOUND_ACK\|<vdc_ip>" 即解析成功 | [INFER] recvfrom 超时/失败、ACK 格式错误 |
| NBD 镜像服务(独立模块) | NbdServer | 基于 liblitep2p+QCOW2/Raw 文件库的 NBD 服务器 | liblitep2p | [INFER] | [INFER] |

### C. UCC/origin/module/os-agents 功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 | 成功日志 | 异常日志 |
|--------|----------|--------|----------|--------|----------|
| OS 基线一键部署 | ucc_setup/ucc_install.bat | 依次安装 FS 驱动→UCC 应用→存储驱动→VFS 驱动→VRS 驱动→凭据 | ucc_setup 各子包 | [INFER] 各子脚本执行返回 0 | [INFER] 子脚本非零返回 |
| TcService 启动初始化/获取本地IP | TcService (tcctl.c) | 启动后通过 ifn2ip_str 获取本地 IP 与 MAC | TcDebugLib、TcNtLib | "successfully get ip from local disk"、"==========>>>>>>> local ip:"、"==========>>>>>>> eth mac:" | "fail to get ip from local disk, will use %hs instead"、"Failed getting local ip of %hs, will try again in 1s later"、"ifn2ip_str"、"ifn2mac" |
| TcService 创建状态/组播套接字 | TcService | 创建 g_statusSock 与组播 g_clt_sock | TcDebugLib | "TC Control Client" | "Status socket"、"socket"、"Failed creating g_clt_sock"、"Failed to start up winsock" |
| TcService 周期状态上报 (actusr_send) | TcService | 周期向 VDC 上报 status/uname/osid/disk/mem/cpu | TcNtLib | "actusr_send: msgtype: %d"、"send status[%d s]: status[%d],uname[%hs],osid[%hs],disk[%d],mem[%d],cpu[%hs]" | "actusr_send: request buffer failed" |
| TcService 通知上报 (notify_send NF_*) | TcService | 上报 INITIALIZE/UPDATEFIRMWARE 等事件 | TcNtLib | [INFER] notify_send 成功发送无显式成功串 | "sendto(): notify_send"、"notify_send: request buffer failed" |
| TcService 接收处理 VDC 命令 | TcService | clt_fsm_main select 循环接收 VDC 命令并执行 | TcDebugLib、TcNtLib、TcKeyValueLib | [INFER] 按 TCDMSG_SHUTDOWN/REBOOT/INITIALIZE/UPDATEFIRMWARE/CGSVRIP 分支静默执行 | "clt_fsm_main: recv failed!"、"clt_fsm_main: exit code: 0x%x" |
| TcService 命令行参数解析 | TcService | 解析启动参数 | 无 | "argc=%d"、"argv[%d]=%hs" | "parms is NULL"、"status string should be \"status:userid:imageid\"..."、"Failed to allocate mem for cifn" |
| 关机通知 (shutdown-notify) | TcService/shutdown-notify | 通过本地 UNIX socket /tmp/notify_sock.server 下发 poweroff/reboot | TcDebugLib | [INFER] 通过本地 socket 发送关机事件，无显式成功串 | [INFER] sendto/local socket 错误时 perror 输出 |
| 跨会话启动进程 (TcLaunchApp) | TcService/TcLaunchApp | 以本地系统账户在任意用户会话启动进程 | TcService | [INFER] 成功创建进程后无显式日志 | [INFER] CreateProcess 失败时 DEBUG((D_ERROR,...)) |
| 网卡信息导出 | TcDumpNic | 枚举网卡 IP/MAC/名称并输出 | TcDebugLib、TcGetoptLib | PRINT 输出 "ifname,field,ipstr" | "socket"、"Failed to get nic info: %hs"、"ioctl: %hs" (DEBUG D_ERROR) |
| KV 配置解析 | TcKvParser | 解析 key=value 配置并打印 CSV | TcKeyValueLib2、TcGetoptLib | [INFER] 解析成功输出键值到 stdout | [INFER] 解析失败返回非零 |
| 分辨率读取 | TcChgres | 读取当前屏幕分辨率 | TcNtLib、TcDebugLib | "Get current screen resolution width: %d"、"Get current screen resolution height: %d"、"Get current display width: %d"、"Get current display height: %d" | "Fail to get current screen resolution width: 0x%X"、"Fail to get current screen resolution height: 0x%X"、"fail to get current display settings"、"Display was not attached to PC"、"EnumDisplayDevices()" |
| 分辨率切换 | TcChgres | 设置/查询 Windows 屏幕分辨率 | TcNtLib、TcDebugLib、TcGetoptLib | "Change resolution successfully" | "Mode not supported"、"The computer needs to restart before the change takes effect"、"TcChangeDisplayResolution: fail to set the settings"、"TcOneTimeNtWriteFile: fail to write buf" |
| Windows 登录凭据/首登改密 | TcCredProvider | 登录 UI 凭据提供程序：用户名/密码/PIN、首次登录改密 | 无（由 ucc_setup/tc_cred 安装注册） | "load data successfully"、m_logon_failed=0 [INFER] | "fail to load data, exit code: %d"、"memory allocation failure"、"fail to convert username"、"fail to convert pin"、"fail to hash %hs"、"fail to convert hashed info"、"log on failed!!" (MessageBox) |
| 网络配置读取 | TcGetNetworkConfig (getnetcfg.exe) | 从 tcnet.conf 读取 BOOTPROTO/HWADDR/IP/NETMASK/GATEWAY/DNS | TcNtLib、TcKeyValueLib、TcDebugLib、TcGetoptLib | "set key-value pair [%hs, %hs]" (DEBUG D_INFO)、PRINT 输出配置值 | [INFER] 配置缺失/读取失败返回非零 |
| 登录用户名读取 | TcGetUsername (getusername.exe) | 从 .tc.passwd 读取当前登录用户 | TcNtLib、TcKeyValueLib | "get_key_value(): bytes = %d"、"get_key_val(): got %d items"、"get_key_val(): find key: %hs"、"get_key_val(): find key value for key [%hs, %hs]"、printf 输出 username | "get_key_val(): illegal arguments"、"get_key_val(): impropper arguments"、"get_key_val(): found empty value for key"、"get_key_val(): failed to alloc memory"、"get_key_val(): cannot find (key,value) pair with key"、"main(): get_key_val() return with NULL" |
| 文件校验和 | TcMd5sum | 计算/校验 SHA256、MD5 摘要 | TcHashLib、TcDebugLib、TcGetoptLib | PRINT "<digest>  <file>"、"<file>: OK" | "Fail to compute hash for file %ls"、"Fail to compute hash for stdin"、"<file>: FAILED"、"%d of %d computed checksums did NOT match"、"Invalid arguments"、"fopen_s(): fail to open file %hs"、"fail to parse arguments."、"unknown option"、"too long file names" |
| 网络配置设置脚本 | ucc_setup/tc_app/ifsetup2.bat | 命令行/配置文件方式设置网络参数 | getnetcfg 等工具 | [INFER] 设置成功 | 写日志 C:\ifsetup2.log 错误信息 |
| USB 存储访问控制 | ucc_setup/tc_app/TcUsbCtrl.bat | 启用/禁用 USB 存储设备访问 (--enable 0/1) | TcService | [INFER] 启用/禁用成功 | [INFER] 失败时由服务命令触发反馈 |
| Windows 服务监视 | TcService → TcSvcMonitor.exe | Windows 服务（服务名 TcSvcMonitor）：监听服务器消息并执行关机/重启/改分辨率/USB 控制 | TcNtLib | [INFER] 服务运行无显式串 | [INFER] 服务异常时 Windows 事件日志 |
| UCC 存储驱动 | ucc_setup/tc_drv (tccdriver.sys) | SCSI 虚拟盘适配驱动；配套测试签名、隐藏 D 盘、页面文件迁至 E:、关休眠/Windows Update | 无 | [INFER] 驱动加载成功 | [INFER] 驱动加载失败 |
| VFS 过滤驱动 | ucc_setup/tcvfs_drv (TcVfs.sys) | ActivityMonitor 类文件系统过滤驱动 | 无 | [INFER] | [INFER] |
| VRS 过滤驱动 | ucc_setup/tcvrs_drv (TcVrs.sys) | ActivityMonitor 类过滤驱动 | 无 | [INFER] | [INFER] |
| Ext2/3/4 分区访问 | ucc_setup/ext2fsd/fs_install.bat | 解压并安装 Ext2Fsd-0.62 | tciunzip.vbs | [INFER] 安装成功 | [INFER] 安装失败 |
| 凭据提供程序注册/卸载 | ucc_setup/tc_cred/install.bat、uninstall.bat | 注册/注销 TcCredProvider.dll | TcCredProvider | [INFER] reg 注册成功 | [INFER] reg 注册失败 |
| OS 镜像更新 | ucc_setup/tc_app/TCUpdate.exe | 开机启动的 OS 更新程序（注册表 Run 键） | 无 | [INFER] | [INFER] |
| 客户端文件/状态上传服务 | ucc_setup/tc_app/TcSvcPsUpload/MUdfClientSvc.exe | 带 liblz4 的上传 Windows 服务（服务名 MUdfClientService） | 无 | [INFER] | [INFER] |

### D. UCC/3rdParty 第三方功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 | 成功日志 | 异常日志 |
|--------|----------|--------|----------|--------|----------|
| Linux 内核引导 (EFI) | kernel | 构建 EFI 引导内核 bzImageEfi，应用 linux-5.10-efi.patch/efi.config，签名 longjmp.bin | 无 | [INFER] 内核编译完成 | [INFER] 编译失败 |
| Linux 内核引导 (RAM) | kernel | 构建 RAM 盘引导内核 bzImageRam，应用 linux-5.10-ram.patch/ram.config | 无 | [INFER] 内核编译完成 | [INFER] 编译失败 |
| longjmp 安全跳转签名 | kernel | 用 scripts/sign-file 对 longjmp.bin 做 SHA256 签名生成 longjmp.signed.bin | 无 | [INFER] 签名成功 | [INFER] 签名失败 |
| 虚拟机监视 | qemu | 基于 QEMU 6.0.0 提供 x86_64 系统虚拟化 | buildroot | [INFER] qemu 启动成功 | [INFER] qemu 启动失败 |
| 旧版 BIOS 固件 | seabios-legacy | 构建 SeaBIOS 1.9.0 CSM16 旧版 BIOS 固件 | 无 | [INFER] 编译成功 | [INFER] 编译失败 |
| UEFI BIOS 固件 | seabios-uefi | 构建 SeaBIOS 1.9.0 CSM16 UEFI 版 BIOS 固件 | 无 | [INFER] 编译成功 | [INFER] 编译失败 |
| Intel 网卡驱动 | e1000e | 为 e1000e 驱动打补丁修复电源管理 | 无 | [INFER] 编译成功 | [INFER] 编译失败 |
| 嵌入式工具集 | busybox | 提供 busybox.config 配置 busybox 工具集 | 无 | [INFER] 编译成功 | [INFER] 编译失败 |
| AMP Web 服务 | xampp | 打包 XAMPP 8.1.6 安装器为 lampp RPM | 无 | [INFER] 打包成功 | [INFER] 打包失败 |
| initramfs / EXT4 EFI 引导 | ramdisk | 提供 VBoxExt4.efi 用于 initramfs 中 EXT4 文件系统引导 | 无 | [INFER] | [INFER] |
| 嵌入式 Linux 根文件系统构建 | buildroot | 基于 Buildroot 2021.11 构建嵌入式 Linux | busybox、kernel (5.15.15) | [INFER] 构建成功 | [INFER] 构建失败 |
| 旧版客户端文件系统支持 | fs-legacy | 基于 grub-0.97 与 grub-2.02-beta3 提供文件系统驱动 | 无 | [INFER] 编译成功 | [INFER] 编译失败 |

### E. UCC 打包/工具/部署功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 | 成功日志 | 异常日志 |
|--------|----------|--------|----------|--------|----------|
| 构建总入口与打包 | origin (bld.sh) | 解析 build/install/clean/package 等子命令，调用 tcibld.sh 编译，package 阶段生成 ucc 系列 RPM | tcibld.sh、tcisetup.sh、tci-build-check.sh、module/rpm_specs、3rdParty/xampp | [INFER] 构建成功 | [INFER] 构建失败 |
| 模块构建引擎 | origin (tcibld.sh) | 解析 project.tcidsc，按依赖顺序构建各 *.tcim 模块 | basetool/tci-parser、tci-get-module-order.py | [INFER] 各模块 build 成功 | [INFER] 模块构建失败 |
| 构建环境变量初始化 | origin (tcisetup.sh) | source 后设置 TCI_WORKSPACE、TCI_PARSER_APP、PATH、TCI_VERSION_* | basetool/tci-parser | [INFER] 环境就绪 | [INFER] |
| 构建前后检查 | origin (tci-build-check.sh、tci-checker.py) | 检查 ext4/ntfs 文件系统驱动源码、env.tcilst/env-pre.tcilst 所列文件 | tci-checker.py | [INFER] 检查通过 | [INFER] 检查失败 |
| 源码仓库拉取 | origin (tci-fetch.py) | 按 project.tcirepo manifest 用 git clone/wget 拉取仓库 | basetool/tci-parser、project.tcirepo | [INFER] 仓库拉取成功 | [INFER] 拉取失败 |
| 模块构建顺序计算 | origin (tci-get-module-order.py) | 解析各模块 tcim 的 [dependency]，拓扑排序 | basetool/tci-parser | [INFER] 拓扑排序成功 | [INFER] 循环依赖 |
| 工程描述与文件清单 | origin (project.tcidsc、env.tcilst、version) | 定义模块映射、输出目录、构建目标 | 无 | — | — |
| 构建环境镜像 | docker (Dockerfile) | 定义 UCC 构建所依赖的基础镜像 | docker-compose.yml、CentOS 基础镜像 | [INFER] 镜像构建成功 | [INFER] 镜像构建失败 |
| 图形化 IP 配置服务 | tools (menuconfigd、menuconfig.sh) | 在 tty7 提供 IP/网卡图形化配置；menuconfigd 背景守护 | dialog RPM、systemd | [INFER] 配置成功 | /var/log/menu_error.log 写入错误 |
| EFI 引导辅助工具 | misc (4 个 .efi) | EFI Shell、设备 ID 获取、控制台自动缩放 | 无 | [INFER] | [INFER] |
| UEFI 启动加载器 | preboot (kloader.uefi、DiskImgDxe.efi) | UEFI 启动阶段自研内核加载器与磁盘镜像 DXE 驱动 | 无 | [INFER] | [INFER] |
| 容器镜像打包 | containerization (package.sh、prepare-repo.sh) | 将 RPM+licensed 打进 docker-compose 镜像并 docker save | downloads、3rdParty RPM、licensed | [INFER] 镜像打包成功 | [INFER] 打包失败 |
| 容器化部署 | containerization (ucc-server.sh、ucc-licensed.sh、localinstall.sh) | 加载/启动/停止容器；离线装 docker-ce；容器内初始化 MySQL、PXE 网卡 | docker-ce、ucc.repo、tci-license-server | [INFER] 容器启动成功 | [INFER] 容器启动失败 |
| 许可证服务 | server/opt/tci/licensed | tci-license-server 可执行程序与运行环境配置 | MySQL | [INFER] 服务启动成功 | [INFER] 服务启动失败 |
| Windows/Linux 预留位 | win32、linux | 空预留目录 | 无 | — | — |

### F. UCC-webui 前端功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 | 成功日志 | 异常日志 |
|--------|----------|--------|----------|--------|----------|
| 登录认证（用户名密码） | login | POST /auth，认证成功跳转 resource | api/login.ts、api/guide.ts、utils/axios | POST /auth 返回 success===true / HTTP 200 → 跳 resource | "登录失败" (login.fail.message)、HTTP 401→"重新登录"、403→"拒绝访问"、408→"请求超时"、500→"服务器内部错误" |
| 登录认证（终端认证） | login | POST /auth_client，终端认证 | api/login.ts | POST /auth_client 返回 success===true → 跳 resource | 同上 fail 分支；认证失败明细由后端 error_message 下发 [INFER] |
| 认证方式切换 | login | /auth 返回 code===12 (CHANGE_AUTH_TYPE_CODE) 重新初始化页面 | api/login.ts | code===12 → initPage() 重载认证方式 | 同 fail 分支 |
| 登录信息回显 | login | GET /remember 回填用户名/密码/记住/自动登录 | api/login.ts、api/guide.ts | GET /remember 回填成功 | GetClientName !success → "获取终端名称失败" (settings.client-name.get.error) |
| 磁盘健康检查 | login | GET /disk_status，异常弹窗 | api/login.ts | disk_status===0 正常（无提示为成功标志） | disk_status!==0 → 弹出磁盘剩余空间告警 (login.disk.*) |
| 开机环境探测 | boot | GET /g_system_info 探测 VDC 网络与认证方式 | api/guide.ts、api/image.ts、hooks/update.ts | guide===true 转 guide；network===true 继续固件/镜像检测 | network===false 或 auth_type===-1 时每 2s 重探，count>=15 (MAX_DETECT_TIME) 仍失败直接落 login；文案 "正在进行环境检测" (boot.detect.env) |
| 固件更新检测 | boot | GET /firmware | api/guide.ts | !updating → 转 checkUpdate | 有更新 → "正在更新终端固件..." (boot.do-firmware) 2s 轮询；请求异常静默跳过 |
| 镜像更新检测（boot 阶段） | boot | GET /checkimg | api/image.ts | success===true 且 data.length>0 进入镜像更新；length<1 跳 login | 请求异常/!success → 静默跳 login |
| 引导-终端名 | guide | POST /device_name 本地保存终端名 | api/settings.ts | POST /device_name success===true → 跳下一步 | !success → "保存失败" (save.failed)；获取名失败 → "获取终端名称失败"；20s 未操作自动跳过 |
| 引导-网络检测/配置 | guide | GET /local_network + /settings/read_local_net → POST /settings/change_local_net | api/settings.ts | 网络 OK 自动进入 VDC 步 | GET 失败且无网线 → "无法连接到网络" (NETWORK_STATUS.wireless)；POST 失败 → "网络连接失败" (connectionFail)；网口变更 → POST /reboot 提示 "正在重启" |
| 引导-VDC 注册 | guide | GET /get_vdc_and_reg_client 自动注册或 POST /settings/change_server_ip 手动 | api/settings.ts | 自动注册成功，或手动设置成功 → onGuideEnd() | 自动注册失败/超时（最多 5 次）→ 转手动设置；手动设置失败 → "中心端地址连接失败" (connectionFail)；MAX_REG_TIMES=5 |
| 引导结束通知 | guide | POST /guide_end | api/settings.ts | POST /guide_end success===true → 跳转 boot | !success → "请求失败" (request.error) |
| 获取镜像列表 | resource | GET /image_list | api/image.ts、stores/image.ts | clientimages 渲染；单镜像+auto_enter → 直接进系 | 镜像为空显示 "当前无可用资源..." (resource.null.tip)；disk_status===1 显示个人盘删除提醒 |
| 进入虚拟机 (boot) | resource | POST /boot | api/image.ts | POST /boot success===true → 遮罩 "正在进入操作系统" 并查 isUpdating | !success → "启动虚拟机失败" (resource.boot.error)；code===2 (IMAGE_NOT_EXIST_CODE) → 重新拉列表；disk_status===1 → "磁盘空间不足，无法进入操作系统" |
| 更新/上传镜像 | resource + hooks/update | POST /updateimg 或 /pending | api/image.ts、hooks/update.ts、components/update/、stores/image.ts | success===true → 显示进度框；"镜像更新成功" (resource.update.success) | !success → "镜像更新失败" (resource.update.error)；reUpdate 无网络 → "镜像下载失败，请检查网络" (resource.update.networkerror) |
| 排队控制 | hooks/update | GET /img_dl_allow | api/image.ts | data.code===0 放行 | !==0 → UPDATE_QUEING 排队框 (resource.queue.title)，1min 轮询；获取失败 → "请求失败"/"请求超时" 跳 login |
| 更新进度轮询 | components/update | GET /logging (filter=i18n,paging=20,offset 递增) 每 2s 轮询 | api/image.ts、hooks/update.ts | progress>=100 → CHECK_PENDING | !success → UPDATE_ERROR+"未知原因"/"请求超时"；errTimes>=150 (5min 无进展) → 更新失败弹窗 "请求超时" |
| 镜像校验 | hooks/update | POST /is_verifyimg → POST /verifyimg | api/image.ts、hooks/update.ts、components/update/check.vue | state===2 (RESPONSE_CHECK_COMPLETE) 完成 | state 非 1/2 或超时 → UPDATE_ERROR+fail(error_message\|\|"未知原因")；MAX_CHECK_IMAGE=120 ≈ 10min |
| 删除镜像/个人盘 | resource | POST /delete_img | api/image.ts | success===true → location.reload | !success → "删除失败" (deletion.failure) |
| 登录态注销（系统栏） | system_bar | GET /logout | api/system.ts | success===true → router.push('login') | !success → "请求失败"/"请求超时" |
| 修改终端名称 | setting | POST /modify_device_name (与 VDC 同步) | api/settings.ts | success===true → "保存成功" (save.success) | !success → "保存失败"/"获取终端名称失败"；ECONNABORTED → "请求超时" |
| 修改 VDC 地址 | setting | POST /settings/change_server_ip | api/settings.ts | success===true → "保存成功"；从 resource 进入且地址变更先 GET /logout | !success → "保存失败"；退出注销失败 → "请求失败"；获取地址失败 → "获取VDC中心端地址失败" |
| 网络配置 | setting | POST /settings/change_local_net | api/settings.ts | success===true → "保存成功"；网口变更 → POST /reboot ("正在重启") | !success → "保存失败"/"请求失败"；重启失败 → "请求失败" |
| 恢复出厂设置 | setting | POST /settings/system_recovery (timeout 5min) | api/settings.ts | success===true → 全屏遮罩 "恢复出厂设置中..."（无报错即成功） | !success → "保存失败"/"请求失败" 并移除遮罩 |
| 管理员认证进入设置 | system_bar | POST /admin_auth (name 固定 admin) | api/system.ts | success===true → 跳 /setting/clientNameSetting | !success → fail(error_message\|\|"请求失败")；密码错误等由后端 error_message 下发 [INFER] |
| 注销 | system_bar | GET /logout | api/system.ts | success===true → 关遮罩跳 login | !success → "请求失败"/"请求超时" |
| 关机 | system_bar | POST /poweroff | api/system.ts | success===true → 保持 "正在关机..." 遮罩 | !success → "请求失败" |
| 重启 | system_bar | POST /reboot | api/system.ts | success===true → 保持 "正在重启..." 遮罩 | !success → "请求失败" |
| 授权挤占强制注销 | resource | 每 10s 轮询 /g_system_info → /time_query | api/image.ts、api/system.ts、components/forceLogout.vue | data.network===true 且 ret.data.force_logout===true → showLogoutModal() + clock(MAX_FORCE_LOGOUT_SECONDS=6) | 网络断开期间只更新在线/离线标志，不触发强制注销；恢复在线后才判定 time_query |
| 国际语言支持 | i18n | 中英文语言包 zh-CN/en-US，基于 @sxf/intl 与 vite 注入 | i18n/、static/public/locale/ | [INFER] 语言切换成功 | [INFER] |
| 主题切换 | theme | 基于 css var 与 sf-theme/dynamic-theme 动态加载主题样式 | UCC-webui/theme.config.json、bin/sync_theme.js | [INFER] 主题切换成功 | [INFER] |

---

## 业务数据流

### A. 服务器侧业务数据流

#### A.1 UCC 服务器初始化启动流程
```
systemd multi-user.target --> tcs-data.service (/opt/lampp/bin/mysql.server start, After=network.target)
  --> tcs-web.service (/opt/lampp/lampp startapache, After=network-online)
  --> tcs-setup.service (After=tcs-data+tcs-web; /opt/tci/etc/setup_services: 清 /opt/tci/var/*、chmod tftpboot、清 mysql/disk-server/ccontrol-server 残留 pid)
  --> tcs-net-server.service (tc-net -p 9999) --> tcs-ccontrol-server.service (tc-client-control-server --daemon ${ipv4} 9218)
  --> tcs-disk-server.service (tc-sync-server -r -p 9228) --> tcs-delivery-tracker.service (tc-delivery-core-tracker, max_nodes=500/max_seeds=2000)
  --> tcs-mudf-server.service (tc-mudf-core-server, After=tracker; psup_root=/opt/tci/upload/ps, psdw_root=/opt/tci/psroot)
  --> tcs-delivery-server.service (tc-delivery-core-server, node_name=tcserver, db 127.0.0.1:3306) --> tcs-delivery-static-tracker.service (1000 /opt/tci/etc/tcs-wan)
  --> tcs-lua-server.service (openresty luaserver)
  ; ucc-service-monitor 每分钟 process_alive/service_alive 全量巡检并 systemctl restart
  （许可证服务器为外部组件：tcs-env license_server_ipv4=127.0.0.1 port=63400；post_setup 中 tci-license-server-env 已注释）
```

#### A.2 镜像制作/上传流程
```
浏览器上传 (webconsole/rest/osimage_disk_file_upload.php, 分片 9527uploadtmp_*, 磁盘满报 e_tpl_osimages_upload_file_disk_full)
  --> rest/bootimage2.php POST ("TC_L PUT on client image, $ciid", 写 image 表 + imageupdatehistory)
  --> seed_create (libs/libtc.php: insert seed 表 file_type/file_path/file_size/seed_path=TC_P2P_SEED/*.seed)
  --> run_bin_as_root('tc-delivery-server', "add $seed_id $file_path $seed_path") --> tc-delivery-core-server 内部调 createseed=tc-delivery-import
  --> tc-fixgptimg 修 GPT --> tc-create-cache/tc-fastcat (raw img 建 cache) --> tc-image-md5sum 生成 .md5sum
  --> seed 落盘 .seed 文件；bootimage2.php 轮询 seed 表 status (missing/error 为异常, "TC_E failed to add history record")
  --> /opt/tci/diskimage/ 镜像正式目录 (mudf-server osimg_root)
```

#### A.3 镜像 P2P 投递流程
```
webconsole 触发 (seed_create/add) --> tc-delivery-server (tc-delivery-core-server, upload_num=20, read_num=3)
  --> trackerserver (tc-delivery-tracker 启动 tc-delivery-core-tracker, 日志 /var/log/tc-delivery-core-tracker-<ts>.log)
  --> tcs-delivery-static-tracker (tc-delivery-static-tracker 1000 /opt/tci/etc/tcs-wan, WAN 多站点分发)
  --> p2pnode (各 UCC 节点的 tc-delivery-core-server 互为 seed/peer)
  --> 终端下载前许可: tc-download-start.sh (luaclient.lua $server 9230 $sn p2p_dl_ctrl sdl, success=true/result=true → exit 0 允许)
  --> 终端 P2P 下载镜像/增量 (get_img.sh.net: curl OS sync + wget mudfver.json)
  --> 完成上报: tc-download-end.sh ("request: download finished  success") 
  --> 完整性校验 (verify_img.sh: "client's checksum" vs "server's checksum", 不匹配 <$CHKSUMNOTMATCH> 删文件重下)
  --> get_img.sh.net merge ("merge success") --> 启动镜像
```

#### A.4 VDC 数据同步流程（vdc-10min-data-sync + ucc-edge-admin）
```
cron 每 10 分钟 --> vdc-10min-data-sync tci_sync_vdc_time
  --> wget https://$vdc_ip/por/tci_get_vdc_time.csp --no-check-certificate
  --> 解析 time 字段 --> date --date 校时 (失败: "系统错误：wget执行失败！"/"系统错误：获取时间为空！")
  --> walk_dir_rm 按天数清理过期文件

云边同步 (手工/管理触发): ucc-edge-admin deploy (ssh-copy-id -i ID_FILE root@edge) 
  --> auth (tc-perm "ssh -oBatchMode=yes root@edge who") --> deploy_id (tc-perm edge.id <id>)
  --> push (rsync 云-->edge /opt/tci/) / pull (rsync edge-->云 BLOB, 可 --prune 远端 rm)
  --> firmware (rsync /opt/tci/etc/fw/tc_firmware --> edge, 再 tc-config fw.upgrade 下发)
```

#### A.5 Web 管理控制台登录流程
```
浏览器 GET /login.php --> 检查 TC_UCC_WEB_ENABLE_CHECK_PATH (无则 403 Forbidden) 
  --> 检查 TC_POST_INSTALLATION_CHECK_PATH (无则跳 system/setup_denied.php) 
  --> check_admin_exsit() 为假跳 system/create_admin.php --> IE 浏览器跳 zbroswer_denied.html
  --> 表单 POST rest/auth.php --> tci_session_start() --> DB 校验用户名/密文密码
  --> 成功: rest_result_ok(login_page($profile)) + $_SESSION["uid"]/["user_name"], 可选 user_update_password
  --> 失败: rest_error("e_fail_login"/"e_account_locked"/"e_account_not_approved"/"e_invalid_password") 或 rest_error_mysql("e_database")
  --> 日志: syslog "TC_L/TC_W Auth Error, ..." (libs/inc.linux.php log_info/log_warning/log_error)
  --> 登出: do_session_delete (session_unset + session_destroy; 异常 "TC_W Auth, delete no user session")
```

#### A.6 许可证发放流程
```
UCC 主服务 (tcserver) 启动 --> /opt/tci/etc/tcs-env 读取 license_server_ipv4=127.0.0.1 / license_server_port=63400
  --> /opt/tci/etc/tc.ini 记录 license_status (E_SUCCESS 为正常)
  --> 安装期: post_setup 曾设计读取 /opt/tci/etc/local.ini 的 tclic_pass 写入 tci-license-server-env (TCI_DB_PASS) —— 当前该段已注释 ("去掉Intel的授权"), license 服务器为独立安装包
  --> tci-license-server (外部组件) --> MySQL (经 tci-db-manager 初始化的库) 校验/写授权
  --> 授权异常时业务脚本按 license_status 降级 [INFER]（仓内无 license server 源码，仅见配置引用）
```

#### A.7 客户端磁盘/个人数据 (MDF/UDF) 回传流程
```
终端关机/注销 --> start_tcentry2.sh 检测 POWEROFF_SIG_FILE + AUTOUPLOAD_INFO_FILE --> syncdata_entry.sh
  --> sync_img.sh: 对比 mdf/udf 版本 (s=server, c=client) --> 向 tc-mudf-server (tc-mudf-core-server, 端口经 luaclient 9230 通道) 发起
  --> 先 "check failed: server refused to accept the cache" 预检 --> <UPLOADSYSDATA> 上传 mdf/udf
  --> 服务端落盘 /opt/tci/upload/ps/ (psup_root) 与 /opt/tci/upload/diskdelta/ (osdata_root)
  --> 成功: "update mdf/udf version: s -> c" + 写 $DISKDIR/$4-$2.ver
  --> 失败: "upload mdf/udf files failed"/"communicate with server timeout"/"update mdf/udf version failed"
  --> webconsole/管理员经 mudf-server psdw_root=/opt/tci/psroot/ 下发漫游数据 (get_img.sh.net "download admin's roaming data")
```

### B. 终端侧业务数据流

#### B.1 终端开机启动流程
```
上电 --> BIOS/UEFI (SeaBIOS Csm16.bin) --> kloader (Legacy kloader.legacy / UEFI kloader.uefi 引导) 
  --> Linux 5.10 内核 (bzImageEfi / bzImageRam) --> initramfs (VBoxExt4.efi + ramdisk 挂载 ext4 分区) 
  --> 启动 tc 控制守护进程 (TcService: tcdclt.lite / tcctl.linux ServiceWorkerThread) 
  --> ifn2ip_str 获取本地 IP (重试直到非 127/169.254) --> socket(AF_INET,SOCK_DGRAM) g_statusSock 
  --> 连接 VDC 状态服务器 (dstip:dstport, 默认 192.168.0.1:9218) + 组播组 (GROUP_IP:GROUP_PORT 226.1.1.1:20000) 
  --> 等待 VDC 发现/部署 (clt_fsm_main select 循环监听 groupSock/g_clt_sock)
```

#### B.2 终端注册到 VDC 服务器流程
```
TcService ServiceWorkerThread 启动 --> 解析 dstip (argv[1] 或 IP_CONFIG_FILE 或 CTRL_SRV_IP) 
  --> 创建 g_statusSock (SOCK_DGRAM) --> g_ctrl_sock_addr 指向 192.168.0.1:9218 
  --> 周期 actusr_send(g_statusSock, g_ctrl_sock_addr, uname, imageid, ACT_RUNNING) 上报状态 
  --> 服务端 tcdsrv 收到 TCDMSG_ACTUSR --> 更新 cltdb 客户端状态 
  --> 客户端 notify_send(NF_INITIALIZE/NF_UPDATEFIRMWARE...) 上报事件 
  --> clt_fsm_main select 循环接收 VDC 命令 (TCDMSG_SHUTDOWN/REBOOT/FORMAT/INITIALIZE/UPDATEFIRMWARE/CGSVRIP/RM_IMAGE/SET_RESOLUTION/CLIENT_CMD...) 
  --> 执行对应操作 (reboot/shutdown/format/初始化脚本/固件更新) --> notify_send 回传结果 (NF_INITIALIZE+exitcode)
```

#### B.3 终端 OS 镜像部署/同步流程 (msock)
```
VDC tcdsrv 启动 --> SRV_STATE_INIT --> hello_broadcast 广播 TCDMSG_HELLO 
  --> 终端 tcdclt 收到 hello --> CLT_STATE_INIT→READY 
  --> 客户端 regreq_send (TCDMSG_REGREQ, 携带 mac/sysinfo) --> tcdsrv 收到 register request 
  --> 检查 mount 状态 --> regack_send (TCDMSG_REGACK) --> 客户端 CLT_STATE_READY 
  --> tcdsrv 接收 VDC 控制台 cmdstart --> cmdrun (TCDMSG_RUNREQ, 携带 fname/tslots/部署参数) --> SRV_STATE_RUN 
  --> 客户端 runack_send (TCDMSG_RUNACK) --> CLT_STATE_RUN 
  --> tcdsrv send_bulk 多播 TCDMSG_DATA (bulk/slot/data) 
  --> 客户端 fl_write_slot 写入镜像文件 + pktack_send (TCDMSG_PKTACK, bulkmap) 
  --> tcdsrv pktack_check 广播核对重传 --> "file [%s] sending done" 
  --> 客户端 last packet "exit" --> 调用 /usr/sbin/tc/deploy_trigger.sh --> CLT_STATE_STOP
```

#### B.4 终端镜像同步流程 (syncClient/syncServer)
```
syncClient 启动 --> 读取配置/tokenfile --> 连接 syncServer (TLS, port/SRV_IP/NIC_NAME) 
  --> send_conf_cmd 发送 username/password/sn --> syncServer 认证 
  --> 返回 TC_ERR_* (ONLINE/PWD_UNAME/MAXIUM_FAILURE/USER_BLOCKED) 或通过 
  --> 返回 oslist --> syncClient select_osimage 选择镜像 --> "Syncing %s ..." 
  --> do_sync_data/do_sync 传输镜像数据 --> "Fail to sync %s" 或同步完成 
  --> 服务端 TC_OUTPUT/MSG/ERR/syslog 记录
```

#### B.5 终端镜像更新流程 (TCUpdate + P2P)
```
TCUpdate.exe 启动 --> TCUpdateDlg --> 检测 UpdatePkg --> 启动 tcuppkg.exe -y 解包 
  --> 或 bash.exe update_os.sh 执行更新脚本 --> tc-update-img/image_update.sh/tci-download-* (ramdisk) 
  --> 下载/校验镜像 (TcMd5sum 校验 "OK"/"FAILED") --> 写入分区 --> 重启生效 
  --> 可选 litep2p P2P 投递 (createcache/createseed 准备缓存种子 --> trackerserver 跟踪 --> p2pnode tcserver/mcast 分发 --> mudfnode/NbdServer 提供块设备 --> verifytarget 校验)
```

#### B.6 终端 IP 网络配置流程
```
终端启动 --> tcnet-client 广播 "IP_FOUND" (UDP 9999) 
  --> tcnet 守护进程 (tcnet main.c, openlog "tc-net") 收到 
  --> get_ini_conf(/opt/tci/etc/tc.ini, "vdc_ip") --> sendto "IP_FOUND_ACK|<vdc_ip>" 
  --> tcnet-client 解析 VDC IP --> tc-cfgnet/menuconfig 配置网卡 (TcGetNetworkConfig 读取 tcnet.conf: BOOTPROTO/HWADDR/IPADDR/NETMASK/GATEWAY/DNS/DNS2) 
  --> TcDumpNic 转储网卡信息 --> 写入配置 --> 供 TcService 连接 VDC
```

#### B.7 终端预启动登录流程 (tcentry2 + bserver)
```
终端 ramdisk 启动 --> start_tcentry2.sh (mount --rsvdpart, record_launch_time; 失败 rsvd_err=14)
  --> launch_bserver.sh (tci_info "system: start bserver --start" --> python3 bserver.py Flask)
  --> webui Qt WebView (TciWebView setUrl 全屏加载 bserver 页面)
  --> POST /auth (bserver.py): tc_query_server 探活 --> is_on_line 判断在线/离线
  --> 在线: rsa_encryption(password) RSA 加密 --> tc-auth.sh.net <user> <pwd> <pwd_enc> <server_ip>; 离线: tc-auth.sh.local
  --> 成功: Util.trace("offline = %s ,return code: ret=0") + "success": True + redirect "profile" (记住密码写 config)
  --> /getimg (clientimages 镜像列表) --> /boot ("boot ciid") --> get_img.sh.net/image_update.sh 下载合并镜像
  --> /verifyimg 校验 --> /auto_boot (tc-auth.sh.autoboot 自动登录令牌) --> BootEvent(m_op_auto_boot_img) --> 启动客户 OS
  （注册分支: /register --> run_reg_machine --> "notify register machine"; VDC 场景: /get_vdc_and_reg_client）
```

### C. UCC-webui 前端业务数据流

#### C.1 终端首次开机引导流程
```
`/` --redirect--> boot (boot/index.vue)
boot.initPage --GET /g_system_info (GuideServer.GetSystemInfo)-->
  ├─ guide===true --> guide (guide/index.vue 三步向导)
  ├─ network===false 或 auth_type===-1 且 count<15(MAX_DETECT_TIME) --> 每2s重探
  └─ network===true --> GET /firmware(固件) --> GET /checkimg(镜像) --> 有更新则 useUpdate.updateImage()，无则跳 login

guide 向导 (guide/index.vue 的 STEP{clientName,network,vdcAddress}):
  client_name_setting.vue --POST /device_name (setClientNameForBoot,本地保存)--> 20s自动跳过
  --> network_setting.vue --GET /local_network + /settings/read_local_net --> POST /settings/change_local_net (SetNetworInfo)-->
      网口变更则 POST /reboot，否则下一大步
  --> vdc_address_setting.vue --GET /get_vdc_and_reg_client(RegVdc自动注册,失败转手动) 或 POST /settings/change_server_ip-->
  --> onGuideEnd() --POST /guide_end (guideEnd)--> 成功 router.push('boot') --> 重新探测 --> login (login/index.vue)
```

#### C.2 终端登录认证流程
```
login (login/index.vue) onMounted.initPage:
  GET /g_system_info (getAuthType,取 auth_type 决定 AUTH_TYPE.USER_PASS/CLIENT)
  --> GET /remember (getLoginInfo,回显用户名/密码/记住/自动登录; CLIENT或auto_login 且 store.autoLogin 时直接 loginSubmit)
  --> GET /get_device_name (getClientName,终端名) --> GET /disk_status (getDiskHealth,磁盘告警)

loginSubmit() [views/login/index.vue:207]:
  AUTH_TYPE.CLIENT --> POST /auth_client (LoginForClient, rnd='')
  AUTH_TYPE.USER_PASS --> POST /auth (LoginForUserPass, 用户名密码+remember+auto_login)
  --> ret.code===12(CHANGE_AUTH_TYPE_CODE) --> initPage() 重载认证方式
  --> ret.success===true --> router.push('resource') (成功跳转资源页)
  --> !success --> fail(error_message || '登录失败'); 网络层 ECONNABORTED+timeout --> fail('请求超时')

记住密码/自动登录: formData.remember<->auto_login 互相关联 watch [views/login/index.vue:127-137]
```

#### C.3 镜像更新 / 进入系统流程
```
resource (resource/index.vue) initPage --GET /image_list--> clientimages
  └─ 唯一镜像 且 auto_enter 且 disk_status!==1 --> 直接 onBoot()

onBoot() [views/resource/index.vue:272]:
  POST /boot (ImageServer.Boot, boot成功标志=遮罩"正在进入操作系统")
  --> POST /is_updateimg (isUpdating) --> success 则 useUpdate.doUpdateImage(BOOT_UPDATE)

boot 阶段同样入口: GET /checkimg 命中更新 --> store 设置 UPDATE 操作类型 --> updateImage()

useUpdate.updateImage [hooks/update.ts:108]:
  --> GET /img_dl_allow (NeedQueue) --> data.code===0 放行; !==0 进入 UPDATE_QUEING 排队框且1min轮询
  --> POST /updateimg (sendUpdateImageRequest, 更新) 或 POST /pending (sendUploadImageRequest, 上传)
  --> showUpdateProgress --> update.vue.getUpdateProgress [components/update/update.vue:79]:
        GET /logging?filter=i18n&paging=20&offset=xx 每2s轮询, 进度<100 继续, >=100 置 CHECK_PENDING
  --> checkImage [hooks/update.ts:232]: POST /is_verifyimg (needImageCheck) -->
        POST /verifyimg (checkImage) state===1(校验中)每5s轮询(上限120次/10min), state===2(完成)置 UPDATE_COMPLETE
  --> 下一镜像 或 UPDATE_COMPLETE; BOOT_UPDATE 无更新则后端直拉虚拟机、前端保持进入遮罩(showBootMask)

异常分支: 更新失败 UPDATE_ERROR-->update_error.vue 弹窗-->重新更新(UPDATE_RETRY)或取消(UPDATE_CANCELED)
```

#### C.4 系统设置流程
```
入口: 任意页 顶栏 system_bar/index.vue 设置按钮 --> showAdminPassModal() --> admin_pass_confirm.vue
  --> POST /admin_auth (adminLogin, name固定admin) --> success 跳 /setting/clientNameSetting
    (router.beforeEach [src/router/index.ts:77] 记录 pageBack=from.name: login/resource)

路由组 setting [src/router/index.ts:53]: clientNameSetting / vdcAddressSetting / networkSetting / reset
  终端名: client_name_setting/index.vue GET /get_device_name --> POST /modify_device_name(与VDC同步) --> ok('保存成功')
  VDC地址:   vdc_address_setting/index.vue GET /get_vdc_addr --> POST /settings/change_server_ip;
              若pageBack===resource且地址变更 --> 先 GET /logout 注销 --> setPageBack('login') 返回登录
  网络:      network_setting/index.vue GET /settings/read_local_net --> POST /settings/change_local_net;
              网口(oldNetAccess)变更 --> showRebootModal --> POST /reboot
  重置:      reset/index.vue confirm --> POST /settings/system_recovery (timeout 5min, 全屏"恢复出厂设置中") 

返回: system_bar back() --> router.push(routeInfoStore.pageBack) (login 或 resource)
```

#### C.5 授权挤占强制注销流程
```
resource detectNetwork() [views/resource/index.vue:191] 每10s轮询:
  GET /g_system_info (GuideServer.GetSystemInfo) --> isOnline = data.network (在线/离线标志 resource.online/offline)
  --> data.network===true --> GET /time_query (ImageServer.forceToLogout)
  --> ret.success && ret.data.force_logout===true --> showLogoutModal() [views/resource/index.vue:210]
        useModal(ForceLogout, forceLogout.vue, 400x200 不可ESC)  + clock(MAX_FORCE_LOGOUT_SECONDS=6)

forceLogout.vue [views/resource/components/forceLogout.vue:20] 独立每秒递减 seconds(6→1), 展示"用户会话已超时, Ns后自动注销账号"
resource clock() [views/resource/index.vue:224] 触发点: timer<=1 --> forceLogoutModal.hide() --> doLogout():
        GET /logout (SystemServer.logout) --> router.push('login')

(网络断开期间 /g_system_info 返回 network=false 时只更新在线/离线标志，不触发强制注销; 恢复在线后才判定 time_query)
```

#### C.6 系统栏全局操作流程（注销/关机/重启）
```
resource 顶栏 system_bar/index.vue:
  logout   --> confirm("确定要注销吗") --> GET /logout( "正在注销") --> success 跳 login
  shutdown --> confirm("确定要关机吗") --> POST /poweroff (rnd='', "正在关机") --> success 保持遮罩
  reboot   --> confirm("确定要重启吗") --> POST /reboot (rnd='', "正在重启") --> success 保持遮罩

安全出口统一: 全部失败分支 fail(error_message || '请求失败' / '请求超时')
```

## 日志路径

### 日志目录结构
```
.
├── 2026-03-22_19.49.54.tar.gz # 2026-03-22 19:49:54 备份的日志，需要解压
├── 2026-03-22_19.57.56.tar.gz # 2026-03-22 19:49:54 备份的日志，需要解压
└── log # 当前（提取日志时）日志
    ├── bserver.log # 后端服务（module/tcentry2/bserver/）的日志，bserver是UCC 客户端的本地 Web 管理后端 + 客户端控制代理 + 后台事件线程，对外给用户提供浏览器操作界面，对内承接开机脚本的 notify  通知、驱动镜像下载/上传/更新与设备注册认证
    ├── detect-legacyfs.log # 由 start_tcentry2.sh 执行 detect-legacyfs.sh 时重定向产生（preboot_entry.sh 里同款命令已注释）。它检测 legacy kloader（kloader.uefi）内置了哪些文件系统驱动，输出形如 ntfs:ext4:ext3 的串，供后续选择挂载方式
    ├── diskenv.log # 记录磁盘/分区环境探测：MBR 校验（AA55）、UCC 可引导 MBR 识别、分区表解析（start/count/type）、系统盘/保留分区/用户分区的判定（sys_part/rsvd_part/user_part）
    ├── kernel
    │   └── dmesg.txt # 执行dmesg命令生成，是内核环形缓冲区日志（示例里含 i915/DRM、AHCI/SATA等驱动信息），用于排查内核、驱动、硬件层面的问题
    ├── ntfsfix.log # 由 syspart-fix-mount.sh 写入（log_file=/tmp/ntfsfix.log）。文件开头是一段 bit 位说明注释，记录系统分区挂载状态位图：bit0/1 首次挂载成功与可写、bit4/5 二次挂载成功与可写、bit6 是否触发 ntfsfix 修复
    ├── sysinfo.txt # 系统运行信息快照，依次记录 ifconfig（网卡与收发统计）、ps（进程列表）、cat /proc/meminfo（内存详情）
    ├── tc-cfgnet.log # 由 tc-cfgnet.sh 用 exec >>/var/log/tc-cfgnet.log 追加产生，记录网络配置过程：网卡枚举与跳过、路由删除、是否走 DHCP（use dhcpc on eth0）等
    ├── tc-ethnserv.log # 由 tc-ethnserv.sh 重定向产生，是一个轮询网卡链路状态的守护脚本，每 5 秒记录一次载波状态，如 eth0's carrier=1/0
    ├── tci-delete-image.log # 由 tc-auth.sh.net 在调用认证程序（$AUTH_APP 带 -l 等参数做镜像删除/授权）时用 >> 追加，记录镜像删除相关的协议交互
    ├── tci.log # 主控日志，记录整机启动流程的关键节点：网络配置、bserver 拉起、tc 分区挂载与 disk 状态上报、web 服务、SN 写入、tcctl_daemon、ping 服务器、查询ucc/vdc 服务状态等。
    ├── tci-mount.log # 记录 tc 系统分区的挂载与 NTFS 卷信息（ntfsinfo 输出、mount）
    ├── tci-update-global-partinfo.log # 记录全局分区信息表（partinfo）的更新过程
    ├── tc-status.log # 由 tc-status.sh（或 tc-status-synnow.sh）周期性写入，内容就是硬件信息三元组：disk / memory / cpu，类似这种： disk: 244198 MiB / memory: 7743 MiB / cpu: 12th Gen Intel
    ├── tc-wifiserv.log # 由 tc-wifiserv.sh 重定向产生，负责无线网卡初始化（拉起 wpa_supplicant、监听carrier）。示例中为空，说明本次环境不涉及 WiFi
    └── udhcpc.log # 由 tc-cfgnet.sh 启动 udhcpc 时重定向（udhcpc -i $IFACE -f >>$LOG_FILE）产生，记录 DHCP客户端获取租约的全过程（discover/select/lease、设置 IP、写 DNS、收到 SIGTERM）
```

总结：tci.log 是启动主流程总账，bserver.log/tc-status.log 是后端与周期状态，diskenv/tci-mount/ntfsfix/detect-legacyfs/tci-update-global-partinfo
  围绕磁盘与文件系统，tc-cfgnet/udhcpc/tc-ethnserv/tc-wifiserv 围绕网络，sysinfo.txt 和 kernel/dmesg.txt 是系统与内核快照

## 最低版本

TODO

## 备注

本文件为占位骨架，待用户提供 TCI胖终端 的仓库路径、模块列表、日志路径等详情后补全。

