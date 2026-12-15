# client-platform-tci-index（精简模块索引）
> 从 `client-platform-tci.md` 抽出，仅含「模块名称 / 源码路径 / 日志文件」三列。
> 详细模块描述、功能列表、业务数据流等保留在原文件，按需深入。

| 模块名称 | 源码路径 | 日志文件 |
|---|---|---|
| tcserver | `<终端代码路径>/UCC/origin/module/tcserver` | messages、system.log |
| tcentry2-webui | `<终端代码路径>/UCC/origin/module/tcentry2/webui` | system.log |
| tcentry2-bserver | `<终端代码路径>/UCC/origin/module/tcentry2/bserver` | system.log |
| webconsole | `<终端代码路径>/UCC/origin/module/webconsole` | messages（syslog TC_L/TC_W/TC_E 前缀） |
| tsautocal | `<终端代码路径>/UCC/origin/module/tsautocal` | system.log |
| tcperm | `<终端代码路径>/UCC/origin/module/tcperm` | 无 |
| gendtag | `<终端代码路径>/UCC/origin/module/gendtag` | system.log |
| legacyloader | `<终端代码路径>/UCC/origin/module/loaders/Legacy` | 无（串口输出由闭源 SDK 实现） |
| efiloader | `<终端代码路径>/UCC/origin/module/loaders/UEFI/kloader_UEFI` | 无 |
| ramdisk | `<终端代码路径>/UCC/origin/module/ramdisk` | messages、/var/log/udhcpc.log |
| rpm_specs-tci-server | `<终端代码路径>/UCC/origin/module/rpm_specs` | messages |
| rpm_specs-tci-database | `<终端代码路径>/UCC/origin/module/rpm_specs` | messages |
| rpm_specs-tci-license-server | `<终端代码路径>/UCC/origin/module/rpm_specs` | messages |
| rpm_specs-tci-netboot | `<终端代码路径>/UCC/origin/module/rpm_specs` | messages |
| rpm_specs-tci-client | `<终端代码路径>/UCC/origin/module/rpm_specs` | messages |
| rpm_specs-tci-webui | `<终端代码路径>/UCC/origin/module/rpm_specs` | messages |
| rpm_specs-tci-manual | `<终端代码路径>/UCC/origin/module/rpm_specs` | 无 |
| rpm_specs-tci-lua-server | `<终端代码路径>/UCC/origin/module/rpm_specs` | messages |
| 3rdparty1 | `<终端代码路径>/UCC/origin/3rdparty1` | 无 |
| basetool | `<终端代码路径>/UCC/origin/basetool` | 无 |
| efilongjmp | `<终端代码路径>/UCC/origin/module/efilongjmp` | 无 |
| TCUpdate | `<终端代码路径>/UCC/origin/module/applications/TCUpdate` | 无 |
| tc-sync-client | `<终端代码路径>/UCC/origin/module/applications/syncClient` | syncclient.log |
| tc-sync-server | `<终端代码路径>/UCC/origin/module/applications/syncServer` | syslog |
| msock | `<终端代码路径>/UCC/origin/module/applications/msock` | tcd.log |
| NtFileUtils | `<终端代码路径>/UCC/origin/module/applications/NtFileUtils` | 无 |
| liblitep2p (client) | `<终端代码路径>/UCC/origin/module/applications/litep2p_client/liblitep2p` | 无 |
| p2pnode (client) | `<终端代码路径>/UCC/origin/module/applications/litep2p_client/p2pnode` | 无 |
| proxyserver (client) | `<终端代码路径>/UCC/origin/module/applications/litep2p_client/proxyserver` | 无 |
| trackerserver (client) | `<终端代码路径>/UCC/origin/module/applications/litep2p_client/trackerserver` | 无 |
| mudfnode (client) | `<终端代码路径>/UCC/origin/module/applications/litep2p_client/mudfnode` | 无 |
| verifytarget (client) | `<终端代码路径>/UCC/origin/module/applications/litep2p_client/verifytarget` | 无 |
| createcache (client) | `<终端代码路径>/UCC/origin/module/applications/litep2p_client/createcache` | 无 |
| createseed (client) | `<终端代码路径>/UCC/origin/module/applications/litep2p_client/createseed` | 无 |
| extfsbitmap (client) | `<终端代码路径>/UCC/origin/module/applications/litep2p_client/extfsbitmap` | 无 |
| fastcat (client) | `<终端代码路径>/UCC/origin/module/applications/litep2p_client/fastcat` | 无 |
| fastcopy (client) | `<终端代码路径>/UCC/origin/module/applications/litep2p_client/fastcopy` | 无 |
| fixgptimg (client) | `<终端代码路径>/UCC/origin/module/applications/litep2p_client/fixgptimg` | 无 |
| security (client) | `<终端代码路径>/UCC/origin/module/applications/litep2p_client/security` | 无 |
| liblitep2p (server) | `<终端代码路径>/UCC/origin/module/applications/litep2p_server/liblitep2p` | 无 |
| p2pnode (server) | `<终端代码路径>/UCC/origin/module/applications/litep2p_server/p2pnode` | /var/log/tc-delivery-core-server-*.log |
| proxyserver (server) | `<终端代码路径>/UCC/origin/module/applications/litep2p_server/proxyserver` | 无 |
| trackerserver (server) | `<终端代码路径>/UCC/origin/module/applications/litep2p_server/trackerserver` | /var/log/tc-delivery-core-tracker-*.log |
| mudfnode (server) | `<终端代码路径>/UCC/origin/module/applications/litep2p_server/mudfnode` | /var/log/tc-mudf-core-server-*.log |
| verifytarget (server) | `<终端代码路径>/UCC/origin/module/applications/litep2p_server/verifytarget` | 无 |
| createcache (server) | `<终端代码路径>/UCC/origin/module/applications/litep2p_server/createcache` | 无 |
| createseed (server) | `<终端代码路径>/UCC/origin/module/applications/litep2p_server/createseed` | /var/log/tc-delivery-import.log-*.log |
| extfsbitmap (server) | `<终端代码路径>/UCC/origin/module/applications/litep2p_server/extfsbitmap` | 无 |
| fastcat (server) | `<终端代码路径>/UCC/origin/module/applications/litep2p_server/fastcat` | 无 |
| fastcopy (server) | `<终端代码路径>/UCC/origin/module/applications/litep2p_server/fastcopy` | 无 |
| fixgptimg (server) | `<终端代码路径>/UCC/origin/module/applications/litep2p_server/fixgptimg` | 无 |
| security (server) | `<终端代码路径>/UCC/origin/module/applications/litep2p_server/security` | 无 |
| luaserver | `<终端代码路径>/UCC/origin/module/applications/luaserver` | logs/error.log |
| tc-net | `<终端代码路径>/UCC/origin/module/applications/tcnet` | syslog（openlog "tc-net"） |
| tc-net-cli | `<终端代码路径>/UCC/origin/module/applications/tcnet-client` | 无 |
| NbdServer (独立) | `<终端代码路径>/UCC/origin/module/applications/NbdServer` | 无 |
| ucc_setup | `<终端代码路径>/UCC/origin/module/os-agents/ucc_setup` | C:\ifsetup2.log |
| clientControl21 | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21` | 无（DEBUG 宏输出） |
| clientControl22 | `<终端代码路径>/UCC/origin/module/os-agents/clientControl22` | 无 |
| TcService | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcService` | 无 |
| TcDumpNic | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcDumpNic` | 无 |
| TcKvParser | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcKvParser` | 无 |
| TcChgres | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcChgres` | 无 |
| TcCredProvider | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcCredProvider` | 无 |
| TcGetNetworkConfig | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcGetNetworkConfig` | 无 |
| TcGetUsername | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcGetUsername` | 无 |
| TcMd5sum | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcMd5sum` | 无 |
| TcDebugLib | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcDebugLib` | 无 |
| TcNtLib | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcNtLib` | 无 |
| TcKeyValueLib | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcKeyValueLib` | 无 |
| TcKeyValueLib2 | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcKeyValueLib2` | 无 |
| TcGetoptLib | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcGetoptLib` | 无 |
| TcHashLib | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcHashLib` | 无 |
| TcNtLib2 | `<终端代码路径>/UCC/origin/module/os-agents/clientControl21/TcNtLib2` | 无 |
| tc_drv (存储驱动) | `<终端代码路径>/UCC/origin/module/os-agents/ucc_setup/tc_drv` | 无 |
| tcvfs_drv (VFS 驱动) | `<终端代码路径>/UCC/origin/module/os-agents/ucc_setup/tcvfs_drv` | 无 |
| tcvrs_drv (VRS 驱动) | `<终端代码路径>/UCC/origin/module/os-agents/ucc_setup/tcvrs_drv` | 无 |
| tc_cred (凭据安装包) | `<终端代码路径>/UCC/origin/module/os-agents/ucc_setup/tc_cred` | 无 |
| ext2fsd | `<终端代码路径>/UCC/origin/module/os-agents/ucc_setup/ext2fsd` | 无 |
| tc_app (应用/服务包) | `<终端代码路径>/UCC/origin/module/os-agents/ucc_setup/tc_app` | C:\ifsetup2.log |
| kernel (Linux 5.10) | `<终端代码路径>/UCC/3rdParty/kernel` | dmesg / kernel.log |
| qemu | `<终端代码路径>/UCC/3rdParty/qemu` | 无 |
| seabios-legacy | `<终端代码路径>/UCC/3rdParty/seabios-legacy` | 无 |
| seabios-uefi | `<终端代码路径>/UCC/3rdParty/seabios-uefi` | 无 |
| e1000e | `<终端代码路径>/UCC/3rdParty/e1000e` | 无 |
| busybox | `<终端代码路径>/UCC/3rdParty/busybox` | 无 |
| xampp | `<终端代码路径>/UCC/3rdParty/xampp` | 无 |
| ramdisk | `<终端代码路径>/UCC/3rdParty/ramdisk` | 无 |
| buildroot | `<终端代码路径>/UCC/3rdParty/buildroot` | 无 |
| fs-legacy | `<终端代码路径>/UCC/3rdParty/fs-legacy` | 无 |
| docker (构建环境镜像) | `<终端代码路径>/UCC/docker` | 无 |
| tools (menuconfig 工具) | `<终端代码路径>/UCC/tools` | /var/log/menu_error.log |
| misc (EFI Shell 工具) | `<终端代码路径>/UCC/misc` | 无 |
| preboot (预启动加载器) | `<终端代码路径>/UCC/preboot` | 无 |
| win32 | `<终端代码路径>/UCC/win32` | 无 |
| containerization | `<终端代码路径>/UCC/containerization` | 无 |
| linux | `<终端代码路径>/UCC/linux` | 无 |
| server/opt/tci/licensed | `<终端代码路径>/UCC/server/opt/tci/licensed` | 无 |
| origin (TCI 构建系统主入口) | `<终端代码路径>/UCC/origin` | 无 |
| UCC-webui 工程配置 | `<终端代码路径>/UCC-webui/` | 无 |
| src 应用主程序 | `<终端代码路径>/UCC-webui/src/` | 浏览器控制台 |
| boot 启动环境检测 | `<终端代码路径>/UCC-webui/src/views/boot/` | 浏览器控制台 |
| guide 首次引导向导 | `<终端代码路径>/UCC-webui/src/views/guide/` | 浏览器控制台 |
| login 登录认证 | `<终端代码路径>/UCC-webui/src/views/login/` | 浏览器控制台 |
| resource 资源(镜像)管理 | `<终端代码路径>/UCC-webui/src/views/resource/` | 浏览器控制台 |
| setting 系统设置 | `<终端代码路径>/UCC-webui/src/views/setting/` | 浏览器控制台 |
| components 公共组件 | `<终端代码路径>/UCC-webui/src/components/` | 浏览器控制台 |
| api 后端接口封装 | `<终端代码路径>/UCC-webui/src/api/` | 浏览器控制台 |
| stores 状态管理 | `<终端代码路径>/UCC-webui/src/stores/` | 浏览器控制台 |
| hooks 组合式逻辑 | `<终端代码路径>/UCC-webui/src/hooks/` | 浏览器控制台 |
| utils/const/i18n 基础设施 | `<终端代码路径>/UCC-webui/src/` | 浏览器控制台 |
| bin 工具脚本 | `<终端代码路径>/UCC-webui/bin/` | 无 |
| public/static 静态资源 | `<终端代码路径>/UCC-webui/public/、UCC-webui/static/` | 浏览器控制台 |
| legacy_lib 遗留库 | `<终端代码路径>/UCC-webui/legacy_lib/` | 无 |

