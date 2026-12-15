# VDI 5.9.6R1 关键进程知识库（vdi-kbs-process）

> **定位**：本文汇集深信服桌面云 VDI 5.9.6R1 各端（终端客户端 / 资源服务器 Agent / 平台服务器）的**关键进程清单**——进程名、日志文件、职责、模块依赖，并提供**各端的进程模块依赖图**。
>
> **配套文档**：按"业务"组织的 57 项跨端数据流（连接/认证/资源获取/会话接入/通道/外设/生命周期）见 `vdi-kbs-business-flows.md`；本文件只负责"进程与日志归属"，不展开业务链路。
>
> **取证方式与本环境的重要前提**：
> 1. **证据分三层**：① `doc/kb/**/*.md` 知识库（6529 个 md）；② **关键项已回读源码**（`x86/**.cpp/.h`、`sdx/**`、`macs/**`、`debians/**`、`UDM/**` 等，本工作区确有源码）；③ **样板日志实测**（`/home/sangfor/data/logs/*`）。三者冲突时以 ③ 最优先、② 次之，并显式标注。
> 2. **样板日志**：`/home/sangfor/data/logs/{windows,mac,linux,android4,android8,debian,aphone,iphone,winAgent,linuxAgent,sbc1,sbc2,xdesk,vdc,aspace,qemu,iom}` 中的真实文件名为**最强证据**。本文用 ✅ 标注"样板日志中存在同名文件"。
> 3. 无证据项标注 **【待确认】**，不做臆测；**本版（2026-10-20）已将全部待确认项结项**，结论见 §9。
>
> **版本口径**：
> - `VDI5.9.6R1` 主线：wins / macs / vdi-linux-client / android / Android8.1 / debians / phone / linuxs / hci / IOM / xdesk / sdx。
> - **VDI5.9.8 引入 SDXC 新进程模型**（`sdxc_agent` / `sdxc_client` / `sdxc_service` / `sdxc_link` / `sdxc_monitor`），替换 5.9.8 之前的 ECAgent + SangforCSClient 旧模型。本文以 `【5.9.8+】` 标注。
> - 公共模块 `sdxc` / `usbmagic` 取自 `VDI598/`；其余公共模块取自 `VDI596R1/`。
>
> **生成时间**：2026-10-19；**待确认项结项**：2026-10-20；**配套业务流总册**：`vdi-kbs-business-flows.md`（2026-10-20）。

---

## 1. 端 → 样板日志 映射总表

### 1.1 终端客户端

| 端 | 终端名 | 样板日志目录 |
| --- | -------- | ----------- |
| windows客户端 | windows | `/home/sangfor/data/logs/windows` |
| mac客户端 | mac | `/home/sangfor/data/logs/mac` |
| linux客户端 | linux | `/home/sangfor/data/logs/linux` |
| android4瘦终端 | android4 | `/home/sangfor/data/logs/android4` |
| android8瘦终端 | android8 | `/home/sangfor/data/logs/android8` |
| debian瘦终端 | debian | `/home/sangfor/data/logs/debian` |
| aPhone移动端 | aphone | `/home/sangfor/data/logs/aphone` |
| iPhone移动端 | iphone | `/home/sangfor/data/logs/iphone` |

### 1.2 资源服务器 Agent

| 端 | agent名 | 样板日志目录 |
| --- | -------- | ----------- |
| windows虚拟机 | windows-agent | `/home/sangfor/data/logs/winAgent` |
| linux虚拟机 | linux-agent | `/home/sangfor/data/logs/linuxAgent` |
| sbc1远程应用 | rapp-agent | `/home/sangfor/data/logs/sbc1` |
| sbc2远程应用 | sbc-agent | `/home/sangfor/data/logs/sbc2` |
| PC工作站 | pc-agent | `/home/sangfor/data/logs/xdesk` |

### 1.3 平台服务器

| 端 | 服务名 | 样板日志目录 |
| --- | -------- | ----------- |
| vmp | qemu | `/home/sangfor/data/logs/qemu` |
| hci | qemu | `/home/sangfor/data/logs/qemu` |
| vdc | vdc | `/home/sangfor/data/logs/vdc` |
| aspace | aspace | `/home/sangfor/data/logs/aspace` |
| iom | iom | `/home/sangfor/data/logs/iom` |

### 1.4 公共模块

| 模块 | 版本 | 构建产物 |
| ------ | ------ | --------- |
| sdxc | VDI5.9.8 | 多子模块（见 §7） |
| usbmagic | VDI5.9.8 | `libusbmagic_*.so/dll` + `usbmagicd` |
| SDT | VDI5.4.11 | `libsdt`（SRT 可靠传输，含 HEDC 拥塞控制） |
| sdx-net | VDI5.9.6 | `sdx_net_client` / `sdx_net_server`（SHARED） |
| sdx-client | VDI5.9.6 | `sdx-disp`（SHARED）/ `mix264`（STATIC） |
| libuvcsrv | VDI5.9.0 | `libredirect2.so`（UVC/高拍仪重定向） |
| vmtool | VDI5.9.0 | vmtools / p2v / virtio 驱动 |
| host-render | VDI5.9.0 | `host-renderer`（VM 侧 3D 渲染代理） |
| adesk-common | VDI5.9.6 | 瘦终端公共组件族：`adesk-bar`（任务栏/会话导航栏）、`adesk-screen-lock`、`adesk-power-manager`、`adesk-hints-frontend`、`adesk-lanswitch-frontend`；公共日志封装 `logs.c`（**syslog**，落 `/var/log/system.log`） |

---

## 2. 终端客户端关键进程

> **终端模型分三类，决定了进程数量**：
> - **PC 胖终端（windows / mac / linux）**：多进程——终端 Agent（本地 HTTP 桥）+ VDI 主客户端 + **每个资源一个独立会话进程**。
> - **瘦终端（android4 / android8）**：2 个系统级常驻 APK（`TCAgent` + `EasyConnect`），协议栈走**同进程 JNI**，无独立会话进程。
> - **debian 瘦终端**：多进程——NW.js 登录前端 + Agent + spicec（无 sdxc）。
> - **移动端（aphone / iphone）**：1 个 App，一切在进程内。

### 2.1 终端 Agent 进程

| 端 | 进程名称 | 日志文件 | 说明 |
| -------- | -------- | ----------- | ----------- |
| windows | `vECAgent.exe` | `ecagent.log` ✅ | 浏览器 / VDI 客户端 / aTrust 通信的本地 HTTPS 桥（mongoose 6.0 内嵌 HTTPS + JSONP）。**VDI5.9.8 之前**。监听端口**非固定**：来自共享内存 `uListenPort`，默认基数 `ECAGENT_PORT_MIN=53430`、步长 11、探测 7 次（KB `ECAgent/utils.cpp:54/59/64`、`detect_usable_port:113`；SSL 初始化 `ECAgent/web_agent.cpp:109/140`）。⚠️ **KB 中未见 31113 常量**（"31113"是旧版/其他端口径），排障时应以日志中打印的实际端口为准 |
| windows | `sdxc_agent.exe` | `sdxc_agent*.log` | SDXC 终端 Agent（oatpp HTTP(S) + nng IPC + COM + USB Key），**VDI5.9.8+** |
| mac | `CSAgent` | `CSAgent.log` ✅ | 本地 HTTPS + UNIX Socket（`/tmp/.sangfor_csagent.sock`）守护；承担登录阶段全部能力（选路/检查更新/用户配置/资源列表）；内部完成升级（下载 DMG + `autoUpdateDmg.sh`，**无独立升级进程**）。日志 `CSAgent/Sources/Common/Common.mm:92` |
| mac | `sdxc_agent` | `sdxc_agent*.log` | **VDI5.9.8+** |
| linux | `vdi_webui_agent` | `vdi_webui_agent.log` ✅ | 本地 HTTPS(mongoose) 代理 `127.0.0.1:31113/CSAgent?op=`，供浏览器/aTrust 联动；`fork/exec` 拉起 `vdi_client`。日志初始化 `src/vdi_webui_agent/src/main.cpp:16-29` ✅ |
| linux | `sdxc_agent` | `sdxc_agent*.log` | **VDI5.9.8+** |
| android4 | `TCAgent`（`com.sangfor.tcagent`） | logcat（`logcat-TCAgent.txt`）✅ | 系统级常驻（`persistent=true`）：选路、VDC 握手、信息上报、策略/远程命令、双网切换，经 **Intent/广播 + AIDL `TCAgentIpc`** 拉起并服务 EasyConnect。**无独立日志文件**（⚠️ 旧文档所写 `mWiredManager.log` 在样板中不存在） |
| android8 | `TCAgent`（`com.sangfor.tcagent`） | `logcat.txt` | 同上；另内置极域广播代理 `libredu_agent`、29 个 JNI native |
| debian | `adesk-agent` | `system.log` | 瘦终端代理：VDC/UDM 长连接（自研 STLS/RC4）、配置下发、心跳、时间同步、ROM 升级、定时开关机、电源/快照指令。⚠️ **不存在独立的 `adesk-agent.log` 文件** |
| aphone | 无独立 Agent（进程内） | `sangfor/process/com.sangfor.vdi.client.tablet.log` ✅（另有 `logcat_snapshot.log`、`DeviceInfo.log`、`appversion.log`） | 选路/预认证/认证全在 EasyConn 进程内；与 `com.sangfor.tcagent` 之间用 AIDL |
| iphone | 无独立 Agent（进程内） | `EasyConn.*` | 同上（iOS 无跨进程 Agent） |

### 2.2 VDI 客户端进程（登录 / 资源列表 / 会话编排 / 注销）

| 端 | 进程名称 | 日志文件 | 说明 |
| -------- | -------- | ----------- | ----------- |
| windows | `SangforCSClient.exe` | `csclient.log` ✅、`client_srv.log` ✅（崩溃日志 `SangforCSClient_<Y><M><D>.log`，KB `排障指南.md:11`） | 登录、资源列表、会话生命周期、注销；随宿主落盘 `SangforCore.dll` 的 `sfcore.log`。**VDI5.9.8 之前版本** |
| windows | `sdxc_client.exe` | `sdxc_client*.log` | Qt/QML 主客户端，业务下沉 `sdxc_service` 库。**VDI5.9.8及之后版本** |
| mac | `SangforVDIClient.app` | `SangforVDIClient.log` ✅、`SangforVDIClient.install.log` ✅ | 主应用（LSUIElement）：服务管理、配置解析、会话编排、托盘、长连接；**被 CSAgent 拉起** |
| mac | `sdxc_client` | `sdxc_client*.log` | **VDI5.9.8及之后版本** |
| linux | `vdi_local_client`（Qt GUI） | `vdi_login_client.log` ✅（`main.cpp:37`） | **本地 Qt 原生登录界面**（PreLoginDialog/LoginDialog）、认证、资源页；由 `vdi_shortcut` 保活拉起 |
| linux | `vdi_client` | `vdi_client.log` ✅（`main.cpp:48/52`）、`sess_mgr.log`（`SessionManager.h:155`，⚠️样板未见）、`vdi_client.bak.log` ✅ | 后台服务主进程 / IPC Hub：拉起托盘与会话进程、timequery/tcmgr 长连接、会话生命周期 |
| linux | `sdxc_client` | `sdxc_client*.log` | **VDI5.9.8及之后版本** |
| android4 | `EasyConnect`（`com.sangfor.vpn.client.thinec`） | logcat（`logcat-EasyConnect.txt`）✅ | 登录认证 + 资源导航 + 会话 + 外设；`sharedUserId=android.uid.system`；HTTP 与 SPICE/NGS 协议栈均经 JNI 在本进程内 |
| android8 | `EasyConnect` | logcat（`logcat-EasyConnect.txt`）✅ | 同上 |
| debian | `adesk-ec`（NW.js `nw` 加载） | `/var/log/adesk-ec.log` ⚠️（⚠️样板中未见该文件；EC 侧经 syslog 落盘，见 §5） | NW.js 登录前端；**操作意图汇聚中枢**；经 `/run/adesk/ec/socket` 与 bar、经 `/run/adesk/agent/socket` 与 agent 协作 |
| aphone | `EasyConn`（`com.sangfor.vdi.client.tablet`） | `sangfor/process/com.sangfor.vdi.client.tablet.log` ✅ | Android 手机/平板 VDI 客户端 |
| iphone | `EasyConn`（Bundle ID `com.sangfor.vdi.client`，显示名 "VDI Client"） | `EasyConn.log` ✅ | iOS VDI 客户端 |

### 2.3 虚拟桌面会话进程（SPICE）

| 端 | 进程名称 | 日志文件 | 说明 |
| -------- | -------- | ----------- | ----------- |
| windows | `RVLSession.exe` | `rvlsession_<ResId>.log` ✅（样板 `rvlsession_80.log`、`rvlsession_80.1.log`，后缀为资源 ID） | 虚拟桌面 → **SPICE**。日志名模板 `SfSpiceSession/windows/main.cpp:289`、前缀 `mylog.cpp:76` |
| mac | `RVLSession.app` | `<App>/Contents/Resources/logs_<user>/RVLSession.log` ✅（样板 `RVLSession_15_*/RVLSession.log`） | libtgs（SPICE 衍生）承载；同目录另有 `rvlclip.log` ✅、`tgs.log` ✅、`audio.log` ✅。路径构造 `RVLSession/Source/AppDelegate.m:76` |
| linux | `vdi_session`（`SPICEC_NAME="vdi_session"`） | `vdi_session.log` ✅ | SPICE 0.12.5；每会话一进程 |
| android4 | 同进程 JNI `libspice` | logcat（前缀 `spiceconn_*`）✅ | 无独立进程 |
| android8 | 同进程 JNI `libtgsdvc.so` / `libtgsc.so`（`TgsConn`） | logcat ✅ | 无独立进程 |
| debian | `adesk-spicec` | `spicec.log` ✅（`/var/log/spicec/spicec.log`，路径构造 `client/application.cpp:4265-4268`） | SPICE 直连 VMP/HCI |
| aphone | 同进程 JNI `libatgs` + `spice`（`TgsConn`） | 进程日志 ✅ | 无独立进程 |
| iphone | 同 App 内 C `rdesktop`（`rdp.m`/`secsrap.m`，`RDInstance` 按 `bUseSRAP` 分流） | `EasyConn.log` ✅（`[RDP]`/`[SRAP]` 标签） | 无独立进程 |

### 2.4 sbc1 会话进程（NGS2 / SRAP）

| 端 | 进程名称 | 日志文件 | 说明 |
| -------- | -------- | ----------- | ----------- |
| windows | `SRAPSession2.exe` | `srap_session.log` | sbc1 远程应用，**NGS2** 协议；同工程另有旧 `SRAPSession.exe`（非 NGS2） |
| mac | `RSessionClient.app`（内部名 `RSession`） | `RSession.log` | NGS（libngs / 内嵌 FreeRDP 1.1.0，`ngs_new(NGS_VERSION=1)`） |
| linux | `rapp_session` | `rapp_session_<sessid>.log` | FreeRDP 2.5.0（RDP / RemoteApp）；`RC_TYPE_WINSERVERSBC` |
| android4 | 同进程 JNI `libngs` + `librdp`（`ngsInstance`） | logcat（`rdpconn_*`/`ngs_*`）✅ | 无独立进程 |
| android8 | 同进程 JNI `libngs.so`（`NgsConn`） | logcat ✅ | 无独立进程 |
| debian | **无独立 sbc1 进程** | `spicec/spicec.log` ✅ | 本仓库无 NGS/RDP 栈，也无 `SRAPSession2`；远程应用类能力只能以 SPICE + DVC 插件承载。**支持矩阵**：sbc1(NGS2) ❌、sbc2(SDX) ❌ 独立进程；SRAP/SDX 仅作传输/插件在 `adesk-spicec` 进程内 |
| aphone | 同进程 JNI `libangs`（`NgsConn`） | 进程日志 ✅ | 无独立进程 |
| iphone | 无 NGS；远程应用复用 **SRAP/SPICE** | `EasyConn.log` ✅ | 与 Android 的架构差异点 |

### 2.5 sbc2 会话进程（SDX）

| 端 | 进程名称 | 日志文件 | 说明 |
| -------- | -------- | ----------- | ----------- |
| windows | `SBCSession.exe` | `SBCSession_<serverId>.log` ✅（样板 `SBCSession_50.log`） | sbc2 远程应用，**SDX** 协议。前缀 `SBCSession/windows/main.cpp:52`、tag 拼接 `main.cpp:310` |
| mac | `RVLSession.app`（`rcid=sdx_sbc`） | `RVLSession.log` | SBC2 由 RVLSession + libtgs + libsdx_net_client 承载；判定见 §2.6 说明 |
| linux | `vdi_session`（`RC_TYPE_SPICEC_SBC` / `RC_TYPE_WINDOWSBC`） | `vdi_session.log` ✅ | v5.9.6 起 sbc2 走 sdx-sbc 新协议（`RC_TYPE_SPICEC_SBC`） |
| android4/8 | **不支持** | — | 无 sbc2/SDX 实现，协议 2.0 资源在 `ResourceManager.filterRc` 被过滤（KB `ResourceManager.java:1188`） |
| aphone/iphone | **不支持** | — | 无原生 SDX 栈 |

> sbc2 远程应用的**任务栏图标融合**另有独立进程，详见 §2.5.1。**当前仅 PC 客户端（windows / linux / mac）支持 sbc2 远程应用**，故任务栏进程也只有这三端有；android4/8、aphone/iphone、debian 瘦终端**均无**（debian 全仓 grep `sbc_taskbar` 零命中，见 §2.5.1 末行）。

### 2.5.1 sbc2 远程应用任务栏进程（SBCTaskBar / SbcTaskbar）

> **口径与形态差异（重要）**：三端同名但形态不同——windows 是**每个窗口一个 taskbar 客户端实例连到 SBCSession 的 TCP 端口**；mac/linux 是**每个 serverId 一个 taskbar 进程，由 SbcWidgetManager 拉起**并承载该服务器下多个应用图标。三端共同点：都是**独立子进程**、都随父进程（SBCSession / SbcWidgetManager）退出。

| 端 | 进程名称 | 日志文件 | 说明 |
| -------- | -------- | ----------- | ----------- |
| windows | `SBCTaskbar.exe`（工程 `SBCTaskbar`） | `SBCTaskBar.log` ✅（样板 `windows/SFLogs/<uid>/SBCTaskBar.log`；logger 名 `SBCTaskBar`，`SFLOG_PATH_CLIENT` + `SFLOG_SIZE_8M` + `SFLOG_LOOP_0` 不轮转，`sflog_cfg_client.cpp:268-279`） | MFC 进程（`SBCTaskbar.cpp:108 wWinMain`）。入参 `argv[1]=server_port`、`argv[2]=owner_id`（`TaskBarMgr.cpp:592 ParseArgs`，日志实证 `server_port = 12000`、`owner_id = ...`）。连上 SBCSession 后即上报 `kClientReady`（`TaskBarMgr.cpp:640-641`，携带 taskbarID），由 `SBCSession` 侧 `GetSessionDownPort()` 决定端口（`SBCSession/util.cpp:835`）。职责：把远端应用窗口映射为**本地任务栏按钮**（KB 核心业务领域记为"任务栏融合"） |
| mac | `SbcTaskbar.app`（`Contents/MacOS/SbcTaskbar`） | `SbcWidgetManager.log` ✅（**不是** `SbcTaskbar.log`）：`RVLSession_sdx_sbc_<serverId>/SbcWidgetManager.log`，基目录 `/Users/<user>/Library/Logs/com.sangfor.SangforVDIClient`（`SbcTaskbar/main.cpp:47`；`vdiType/vdi_type.h:23`） | Qt 进程。由 `SbcWidgetManager` 以 `QProcess::start` 拉起，入参 `--hWnd` + `--srvid`（`SbcWidgetManager.cpp:1083`），二进制从 `SbcTaskbar_<i>.app` 副本池取（最多 10 份，`SbcWidgetManager.h:73-79`，源码拷贝逻辑在 `:1437 checkSbcTaskbarPath`）。自监听父进程退出即自我结束（`SbcTaskbar/main.cpp:startMonitorConnect` 定时器 `getppid()==1` 判定）。与 SbcWidgetManager 之间用自定义消息头通信，含 `kClientReady` 就绪/重拉竞态处理（`SbcWidgetManager.cpp:585-589` 注释） |
| linux | `sbc_taskbar`（**伪装进程名** `sbc_taskbar.<appPid>.<serverId>`） | `sbc_widget_mgr_<serverId>.log` ⚠️（**不是** `sbc_taskbar.log`）：`SBC_WIDGET_LOG "/var/log/sangfor/vdiclient/sbc_widget_mgr_"` + serverId + `".log"`（`sbc_widget_mgr/SbcWidgetCommon.h:66-68`；调用点 `sbc_taskbar/main.cpp:26-32`） | Qt + xcb。`sbc_widget_mgr` 先 `fork` 再 `execv("/usr/local/sangfor/vdiclient/bin/sbc_taskbar")`（`SbcWidgetManager.h:113`、`SbcWidgetManager.cpp:1585-1616`）；进程名故意用 `.` 分隔以免 dock 图标合并，并生成同名 `.desktop` 快捷方式（兼容 9006C 芯片）。置 `PR_SET_PDEATHSIG=SIGTERM`（`:1600`），父进程死则子进程随退。**每会话一进程**，与 `vdi_bar`（会话导航栏）是两个不同进程 |
| debian瘦终端 | **无** | — | 当前 sbc2 只支持 PC 客户端；debian 全仓无 `sbc_taskbar`/`SbcTaskbar` 实现（grep 零命中），瘦终端远程应用走 `adesk-spicec` + DVC 插件路径 |
| android4/8 瘦终端 | **无** | — | 不支持 sbc2（§2.5），自然无任务栏进程 |
| aphone/iphone | **无** | — | 不支持 sbc2（§2.5） |

> ⚠️ **与 §2.7.2 的区别**：本节的 `SBCTaskbar`/`SbcTaskbar` 处理的是 **SBC 远程应用窗口 → 本地任务栏按钮**；§2.7.2 的 `SangforGNavBar`/`vdi_bar`/`adesk-bar` 是**虚拟桌面会话导航条**。两者可同时存在于同一会话，不可混用。

### 2.6 PC 纳管会话进程（SDX）

| 端 | 进程名称 | 日志文件 | 说明 |
| -------- | -------- | ----------- | ----------- |
| windows | `RVLSession.exe` | `rvlsession_<ResId>.log` ✅ | **PC 工作站资源 → SDX**（`svc=="WORKSTATION"`，`libxdeskdvc` 承载），与虚拟桌面**共用同进程**、按协议分流 |
| mac | `RVLSession.app` | `RVLSession.log` | 分流机制：`checkIsSdxSbc` 读取 `<resourcePath>/conf_<user>/isSdxSbc` 标记文件（`RVLSession/Source/SfSessionMgr.m:153`），或服务端下发 `RSEST_START_SDX_SBC` → `SessionService.mm:440 handleStartSdxSbc:` |
| linux | `vdi_session` | `vdi_session.log` ✅ | 同上（`RC_TYPE_*` 分流，见 §2.8） |
| android4/8 | 不区分（走 NGS2） | — | Android 端 PC 工作站等价走 NGS2 |
| debian | **无独立进程**（DVC 插件） | `spicec/spicec.log` ✅（`starting 0.12.5` / `rctype: WORKSTATION`） | 本仓库无 `SRAPSession2`/`SBCSession` 二进制；SRAP(`transport/`)、SDX、Redu/MMR/H5 均作 DVC 插件内嵌 `adesk-spicec` |

### 2.7 其它常驻辅助进程（排障常需，非产品口径"关键进程"）

| 端 | 进程 | 目录 | 日志 | 职责 |
|---|---|---|---|---|
| windows | `SfRemoteAppClient.exe` | `x86/vRemoteApp/vRemoteAppClient/SfRemoteAppClient` | `app_client.log` ✅ | **会话调度中心**：接收资源点击，按类型拉起会话进程（见 §2.8） |
| windows | `SangforPromoteService.exe` | `x86/SangforPromoteService` | `sf_promote.log` ✅ | SYSTEM 提权服务：托管提权代理、**拉起并守护 vECAgent**（KB `SinforPromoteService.cpp:1500/1925`，`CreateProcessAsUser:1219/1982`） |
| windows | `SangforPromote.exe` | `x86/SangforPromote` | `sf_promote.log` ✅ | 提权代理（本地 TCP 41000 + RC4） |
| windows | `SangforUD.exe` | `x86/SangforUpdate` | `SangforUpdate.log` ✅ | 控件检测/下载/安装/升级（**不轮转**：`sflog_updater.cpp:31 SFLOG_LOOP_0`，6MB 后单文件覆盖；详见 §2.7.1） |
| windows | `SfShellAgent.exe`（工程名 `SfVDShellAgent`） | `x86/SfShellAgent` | **无独立日志**（`Log.h` 只 include `sflog_helper.h` 并用 `LOG_*` 宏，`CSfVDShellAgentApp::InitInstance` 未调任何日志初始化 → 宏不落盘） | PC 一体化 shell 控制器（`SfVDShellAgent.cpp:179 InitInstance` → `GoRunThread`） |
| windows | `SangforServiceClient` / `SangforECPlugin` / `SfSso` / `SfUsbRedirector` / `CourseManager` | `x86/*` | `SfSso` **无独立日志**（`SfSso/Log.h` 同为 `sflog_helper.h` 宏封装，无初始化点）；其余见各行/⚠️ 标注 | 服务客户端 / 浏览器插件 / SSO（Credential Provider + GINA，`ProviderRegSvr.cpp:20`）/ USB 重定向 / 课程表（`CourseManager` 内含 `CLongConnTimeQuery` 长连接实现，KB `CourseManager/TimeQuery.h:65`、`TimeQuery.cpp:712`） |
| windows | `SBCTaskBar` | `x86/vRemoteApp/vRemoteAppClient/SBCTaskbar` | `SBCTaskBar.log` ✅ | sbc 任务栏（x86 MFC 进程，`SBCTaskbar.cpp:108 wWinMain`）；以 `server_port`(样板 12000) + `owner_id` 参数接入 `SBCSession`，连上即上报 `kClientReady`（`TaskBarMgr.cpp:611/640`），连接关闭后自行退出 |
| windows | `vdi_curl`（库） | Common | `vdi_curl.log` ✅ | HTTP 传输层（随宿主落盘） |
| windows | `lib_usbcam`（库） | Common | `lib_usbcam.log` ✅ | 摄像头重定向 |
| mac | `CSAgentProxy` | `CSAgentProxy/` | `CSAgentProxy_<user>.log` ✅（样板 `CSAgentProxy_farben.log`） | 用户态证书代理（FIFO，供证书认证/导入） |
| mac | `CSMonitor` | `CSMonitor/` | `CSMonitor.log` ✅ | root 看门狗：文件锁 + 本地 HTTPS 探活，失败拉起/恢复 CSAgent（`CheckCSAgent:95`）；自身由 launchd `KeepAlive` 常驻 |
| mac | `SbcWidgetManager.app` / `SbcTaskbar.app` | `SbcWidgetManager/`、`SbcTaskbar/` | `RVLSession_sdx_sbc_<srvid>/SbcWidgetManager.log` ⚠️（两者**共用**同一日志文件，`SbcTaskbar/main.cpp:47`；样板未见；详见 §2.5.1） | SBC2 任务栏/窗口管理（Qt）；**由 RVLSession 进程内 libtgs `lunch_sbc_widget_manager` 经 `execlp` 拉起**（KB `platform.cpp:5189/5198`） |
| mac | `MouseEventListener` | `MouseEventListener/` | 无独立日志（stdout） | 全局鼠标监听（Qt） |
| linux | `vdi_shortcut` | `src/vdi_shortcut` | `vdi_shortcut.log` ⚠️（样板未见） | 免密保活启动器：`CheckHasLogined` 失败则 `exec vdi_local_client`（`main.cpp:24`） |
| linux | `sbc_widget_mgr` | `src/sbc_widget_mgr` | `sbc_widget_mgr_<serverId>.log` ⚠️（样板未见） | sbc2 远程应用的窗口管理器：为每个 serverId `fork/execv` 拉起 `sbc_taskbar`（`SbcWidgetManager.cpp:1585-1616`）、维护图标与 `.desktop` 快捷方式；`sbc_taskbar` 详见 §2.5.1 |
| linux | `vdi_tray` / `vdi_bar` | `src/vdi_tray`、`src/vdi_bar` | `vdi_tray.log` ✅ / `nav_bar/nav_bar.<sessid>.log` ⚠️ | 托盘 / **虚拟桌面会话导航栏**（详见 §2.7.2；`vdi_bar` 是**按会话一个进程**、日志按 sessid 分文件，故不存在固定名 `vdi_bar.log`） |
| linux | `vdi_super_agent` | `src/vdi_super_agent` | `vdi_super_agent.log` ✅ | root 提权代理（`chmod 0777` socket） |
| linux | `vdi_update` | `src/vdi_update` | `vdi_update.log` ✅ | 升级（`main.cpp:29-31`） |
| linux | `usbmagicd` / `vdi_usbip` | `src/vdi_usbmagic`、`src/vdi_usbip` | `usbmagicd.log` ✅、`vdi_usbip.log` ✅、`libusbmagic_redir.log` ✅、`libusbmagic_map_control.log` ✅ | USB 重定向（usbmagic / USB-IP） |
| linux | `vdi_tool` | `src/vdi_tool` | — | 诊断工具族：`vdi_socket_tool` / `ssl_cert` / `vdi_perf_tool` |
| debian | `adesk-monitor` | `adesk-monitor/src` | 无独立日志 | 看门狗：UDS 心跳超时则杀进程自愈（保活 agent/spicec 等） |
| debian | `adesk-client` | `adesk-client/src` | stdout JSON | VDC 加密命令行通道（伪 TLS/RC4，复用 `twfid`） |
| debian | `adesk-bar` | `adesk-common/adesk-bar` | **syslog**（同上 `logs.c`），落 `system.log` ✅ | Qt 任务栏。⚠️ **不存在 `adesk-common.log`** |
| debian | `adesk-screen-lock` / `adesk-power-manager` / `adesk-hints-frontend` / `adesk-lanswitch-frontend` | `adesk-common/...`、`adesk-hints/` | — | 锁屏 / 电源管理 / 提示框 / 双网等待 |
| debian | `adesk-update`（shell 编排）+ `adesk-update2`（实际执行体）+ `adesk-update-frontend`（Qt 前端） | `adesk-update/` | `adesk-update.log` ✅（样板 `/var/log/adesk-update.log` 存在；`LOG_FILE` 定义在 `package/usr/local/bin/adesk-update:11`，`BIN_NAME=adesk-update2`），Qt 前端 TARGET=`adesk-update-frontend`（`.pro:11`） | 升级进度：`adesk-update` 取锁后转调 `adesk-update2`，日志行首标识 `adesk-update(<pid>)` |
| debian | `adesk-ipconflict` | `adesk-ipconflict/src` | — | ARP/NS 冲突探测，写 `/run/adesk/ipconflict` |
| android4/8 | `SangforUpdater` / `WiredService` / `SangforConsle` / `SangforWebView`（android8 另 `FactoryReset`） | `packages/apps/...`、`sangfor/apps/...` | 无独立日志（走 logcat） | OTA / 有线认证 / 控制台 / Web 内核 |

### 2.7.1 VDI 客户端升级进程（按端）

| 端 | 进程名称 | 日志文件 | 说明 |
| -------- | -------- | ----------- | ----------- |
| windows客户端 | `SangforUD.exe`（工程名 `SangforUpdate`；64 位为 `SangforUDX64.exe`） | `SangforUpdate.log` ✅（循环，样板 619KB） | 控件检测/下载/安装/升级。**独立进程**，装于 `%ProgramFiles%\Sangfor\VSP\SangforUpdate\SangforUD.exe`（`Common/ControlsCommonHeader.h:389-391`、`:425-427`；版本资源 `SangforUpdateVDI.rc:194 OriginalFilename "SangforUD.EXE"`）。日志配置自带、动态加载 `sflog_base.dll`（`sflog_updater.cpp:23-33`：`SFLOG_TYPE_D_LOOPFILE` / logname `SangforUpdate` / `SFLOG_SIZE_6M` / `SFLOG_LOOP_0` 即**不轮转**）。⚠️ 与 KB 及本文 §2.7 原记的"循环日志"不一致——源码 `SFLOG_LOOP_0` 表示单文件覆盖不轮转，仅 Debug 配置额外挂 DebugView |
| mac客户端 | **无独立进程**（`CSAgent` 进程内 + 壳脚本） | `CSAgent.log` ✅ | 升级由常驻 `CSAgent` 内部完成：下载 DMG → 调 `autoUpdateDmg.sh` 安装，不另起升级进程（本文 §2.1 同口径）。无 `*Update*` 独立日志 |
| linux客户端 | `vdi_update` | `vdi_update.log` ✅（`/var/log/sangfor/vdiclient/vdi_update.log`） | **独立进程**（Qt）。日志初始化 `main.cpp:29-32`：`ECHOME="/var/log/sangfor/vdiclient"`（`libecbase/include/Util.hpp:24`）+ `/vdi_update.log`。另有单实例互斥："there is another vdi update is running"（`main.cpp:119/124`） |
| android4瘦终端 | `SangforUpdater`（APK，服务 `SfUpdaterService`，非独立 native 进程） | **无独立文件**（走 `logcat.txt`，tag 见系统 logcat） | 收 `sangfor.action.ota.updater` 广播静默安装 APK / OTA 升级。样板 android4 的 `logcat.txt` 未见 updater 关键字，android8 有 |
| android8瘦终端 | `SangforUpdater`（同上） | **无独立文件**（走 `logcat.txt`） | 同上，含 Android 8.1 未知来源安装权限适配 |
| debian瘦终端 | `adesk-update`（shell 编排）→ `adesk-update2`（执行体）+ `adesk-update-frontend`（Qt 前端） | `adesk-update.log` ✅（`/var/log/adesk-update.log`，行首 `adesk-update(<pid>)`） | 取锁后转调 `adesk-update2`，见 §2.7 同名行；`LOG_FILE` 定义 `adesk-update:11`、`BIN_NAME=adesk-update2` |
| aPhone移动端 | **无独立进程**（单 APK 内模块） | `sangfor/process/com.sangfor.vdi.client.tablet.log` + logcat | `EasyConn`（包 `com.sangfor.vdi.client.tablet`）App 内"检查更新"；同类升级 UI 见 `res` 下 update 资源。⚠️ aPhone **无** `EasyConn.log`（该文件是 iPhone 侧的） |
| iPhone移动端 | **无独立进程**（单 App 内模块） | `EasyConn.log` ✅ | 升级走 App 内检查更新 / App Store；同 `EasyConn` 进程记日志 |

**小结（按承担方式）**：**独立进程** 3 个端 —— windows `SangforUD.exe`、linux `vdi_update`、debian `adesk-update`(+`2`)；**宿主进程内** 5 个端 —— mac（`CSAgent`）、android4/8（`SangforUpdater` 为 APK 服务）、aphone/iphone（`EasyConn` 内模块）。

### 2.7.2 虚拟桌面会话导航栏进程（按端）

> **口径**：指**虚拟桌面会话建立后浮在桌面顶部/边缘**的会话导航条（弹菜单、网络等级、锁屏、关机等）。**不含**登录后的资源列表页，也**不含** SBC 远程应用任务栏（`SBCTaskBar`/`SbcTaskbar`/`sbc_taskbar`，那是 sbc2 会话专用，见 §2.5.1）。

| 端 | 进程名称 | 日志文件 | 说明 |
| -------- | -------- | ----------- | ----------- |
| windows客户端 | `SangforGNavBar.exe` | `SangforGNavBar.log` ✅（`%appdata%\SangforGNavBar\`） | **独立进程**（MFC，`main.cpp:810 _tWinMain`）。通信走**窗口消息** `WM_NAVBAR_NOTIFY = WM_USER+1`（`navigate_def.h:36`，主循环 `main.cpp:691`）。路径以注册表键 `SangforGNavBarPath` 分发（`Common/CommonHeader.h:1193/1207`）；登录前由 `SangforCSClient` 清理（`SangforCSClient.cpp:65` 在 `s_szClearProcess` 列表），`SfShellAgent` 维持其进程剪贴板/输入列表优先级（`SfVDShellAgentDlg.cpp:444`）。KB 日志采集表明确其路径（`SangforCore/TcmgrdWorker.h:172`） |
| mac客户端 | **无独立进程**（`RVLSession.app` 内的 Cocoa 视图/菜单） | 随 `RVLSession.log`（无独立日志） | 全屏会话**鼠标悬停屏幕顶部**触发下拉菜单栏（`SfView.m:532` 注释；KB 排障指南 `MAX_SHOW_MENU_AFTER_DELAY` 鼠标在顶部保持 1s 才弹出） |
| linux客户端 | `vdi_bar` | `nav_bar/nav_bar.<sessid>.log` ⚠️（**注意**：不是 `vdi_bar.log`；`main.cpp:130` 拼 `VDI_COMMON_LOG_DIR + "/nav_bar/nav_bar." + sessid + ".log"`，`VDI_COMMON_LOG_DIR="/var/log/sangfor/vdiclient"` 见 `vdi_type.h:31`；样板未采集到，KB 旧文误记为 `vdi_bar.log`） | **独立进程**，入口参数含 `--sessid/--sesseq/--rctype/--vdc_port`（`main.cpp:110-125`）；IPC 走 `vdi_client.sock`（UDS + JSON-RPC 2.0，client 侧）。与 `vdi_tray`（托盘）是两个不同进程 |
| android4瘦终端 | **无**（无独立导航栏） | 走 `logcat.txt` | 会话为 `EasyConnect` 内全屏 Activity + 系统导航，无悬浮条/悬浮球；"资源导航"由 `EasyConnect` 登录后的列表页承担，非会话内浮条 |
| android8瘦终端 | **无**（无独立导航栏） | 走 `logcat.txt` | 同 android4；`EasyConnect` 承担登录/资源导航/SPICE·NGS2 会话 |
| debian瘦终端 | `adesk-bar` | **syslog → `system.log`** ✅（`PROGRAM_NAME "adesk-bar"`，`main.cpp:18`；`logs_init` → `openlog(ident, LOG_PID` + `LOG_NDELAY, LOG_USER)`，`adesk-common/log/logs.c:19`）。样板 `system.log` 46 条 `adesk-bar[pid]` | **独立进程**（Qt），`adesk-bar` 乘 `nvabarres`/`navbarres.qrc`；IPC 走 `/run/adesk/ec/socket`（对 `adesk-ec`）与 `/run/adesk/spicec/socket.<vmid>`（对 `adesk-spicec`），UDS + JSON。⚠️ **不存在 `adesk-common.log`** |
| aPhone移动端 | **无独立进程**（宿主 App 内悬浮球 View） | logcat（无独立文件） | 会话中 `WindowManager` 添加的**悬浮球 + 展开菜单**（`VdiMenu.java:21-22`"没有菜单时，关闭状态的悬浮球 View/Window"；默认停靠右下角 `FloatMenuUtils.java:20`）。形态为悬浮球，非桌面边缘导航条 |
| iPhone移动端 | **无独立进程**（宿主 App 内 Toolbar） | stdout / NSLog（无独立文件） | 会话内工具栏（应用列表 `RDCAppListButton`、键盘 `RDCKeyBoardView`、横向滚动 `RDCHScrollerView`），随 `RDCController` 会话视图内置；手势由 `CustomGestureRecognizer.m` |

**小结**：**独立进程** 3 个端 —— windows `SangforGNavBar.exe`、linux `vdi_bar`、debian `adesk-bar`；**宿主进程内** 5 个端 —— mac（`RVLSession` 内 Cocoa 视图）、android4/8（**无**，全屏 Activity）、aphone（悬浮球 View）、iphone（会话内 Toolbar）。三端独立进程的通信底座各不相同：windows 用窗口消息，linux 用 `vdi_client.sock` JSON-RPC，debian 用 `/run/adesk/**` UDS。

> ⚠️ **易混项**：`SBCTaskBar`(wins)/`SbcTaskbar.app`(macs)/`sbc_taskbar`(linux) 是 **SBC 远程应用会话**的任务栏，与上表"虚拟桌面导航栏"无关，详见 §2.5.1；`wins/x86/VDEdu/EduNavBarDlg` 是教学场景专用浮条，也不在本表口径内。

### 2.8 会话进程的类型分流（三端共同规律）

**Windows**：会话调度在 `SfRemoteAppClient::StartSession`（KB `SfRemoteAppClient.cpp:4164` 起），统一用 `CreateProcessBySangfor`（挂起创建 + ResumeThread，`:4293`）：

| 判定条件 | 会话进程 | 协议 |
|---|---|---|
| `IsSpiceProto(AppType)` | `RVLSession.exe` | SPICE |
| `rtd.dwUseSDX` | `SBCSession.exe` | SDX（sbc2 / PC 工作站） |
| `rtd.bEnableSrap && !bUseNgs2` | `SRAPSession.exe` | SRAP 旧 |
| `rtd.bEnableSrap && bUseNgs2` | `SRAPSession2.exe` | NGS2（sbc1） |
| 默认 | `SfRemoteAppSession.exe` | RDP 回退（ActiveX mstscax） |

**Linux**：`vdi_client/src/AgentService.cpp:2693 StartRemoteSession` 分流，`fork()`（`:2152`）+ `execlp(SPICEC_NAME, ..., "-i", sessId, "-s", sessSeq)`（`:2166-2172`）；`StartRappSession:2113` 拉起 `rapp_session`。会话进程再经 JSON-RPC `get_session_params` 反向向 `vdi_client` 取配置。资源类型枚举 `libecbase/include/vdi_type.h:1004-1008`：`RC_TYPE_VDI=0` / `RC_TYPE_WINDOWSBC=1` / `RC_TYPE_WINSERVERSBC=2` / `RC_TYPE_SPICEC_SBC=4`。

**mac**：`RVLSession.app` 承担 虚拟桌面(SPICE) + sbc2(SDX) + PC 纳管(SDX)；sbc1 单独由 `RSessionClient.app`（NGS）。分流靠 `isSdxSbc` 标记文件或 `RSEST_START_SDX_SBC` 消息（协议常量 `RSEST_START_SDX_SBC = 0xF0013`，`macs/Common/ECBase/Include/ECRSessionProto.h:129`；`SessionService.mm:895` 分发 → `:440 handleStartSdxSbc:`）。

> **协议版本口径（已核实到的具体常量）**：
> - mac sbc1 走 `ngs`（内嵌 **FreeRDP 1.1.0**，`macs/ngs/ngs/libngs/freerdp/config.h:4-8`），对 `libngs.dylib` 的调用版本号 `NGS_VERSION = 1`（`RSessionClient/RSessionClient/Libs/includes/ngs/ngs.h:21`，`NgsInstance.m:646 ngs_new(NGS_VERSION)`）；RDP 侧协商常量见 `libfreerdp/core/gcc.h:43-44`（`RDP_VERSION_4=0x00080001` / `RDP_VERSION_5_PLUS=0x00080004`）、`nego.h:32 PROTOCOL_RDP`。
> - mac sbc2 走 sdx-sbc（`RVLSession` 内经 `libtgs`/`sdx-net` 的 SRAP/SDX 传输，见 `macs/Common/transport/srap_*`）；其"协议版本"是 sdx 自有线协议（`sdx-net` 的 `sdx-protocol.h`），**不是** RDP/SPICE 版本号——因此不存在与 sbc1 对应的"NGS2 版本号"概念。
> - 对照：Linux 客户端 sbc2 在 v5.9.6 起由 `RC_TYPE_WINDOWSBC`(=1) 迁到 `RC_TYPE_SPICEC_SBC`(=4)（`src/vdi_libs/libecbase/include/vdi_type.h:1004-1008`）。

**【5.9.8+】**：以上分流全部上移到 `sdxc_service` 插件——`CSdxcPluginVm::OpenSessionProcess`（`CSdxcPluginVm.cpp:586`）拉虚拟桌面会话，`CSdxcPluginSbc::OpenSessionProcess`（`CSdxcPluginSbc.cpp:790`）拉 `SRAPSession2` / `SfRemoteAppSession` / `SBCSession`。

---

## 3. 资源服务器 Agent 关键进程

### 3.1 网络监控进程（协议主机 / 通道编排）

| 端 | 进程名称 | 日志文件 | 说明 |
| --- | --- | --- | --- |
| vmp | `qemu` | `sfvt_qemu_<vmid>.log` | VDI5.6.0 之前 |
| hci | `qemu` | `sfvt_qemu_<vmid>.log` ✅（样板 `sfvt_qemu_7079474029224.log`，当前为 0 字节） | VDI5.9.0+；`libsrap-server.la` 把 QXL 图形命令编码为 SRAP 流，经 SRT(SDT) 传输。QEMU 重定向 stdout 落盘（KB `spice-server/排障指南.md:59`） |
| sbc1 | `SRAPSrv.exe` | `SRAPSrv.exe_<pid>_<ts>.log` ✅（样板 `SRAP/0_SRAPSrv.exe_4984_1775818250.log`）、`slog<N>.txt` ✅ | SRAP 服务端接入：连接端口 **7171**，按连接孵化 Worker；COM 服务化（`SRAPSrv.idl`） |
| sbc1 | `SRAPWorker.exe` | `SRAPWorker.log` ⚠️（样板未见）；另 `SRAP/slog<N>.txt` ✅ | MCS/ISO/RDP 解析转发引擎；监听 **7172**（调试 7175）；动态加载 8 个 `libsrap_*` 插件；再向本机 RDP/终端服务发起 TCP |
| sbc2 | `sdxhost.exe`（`xhost`） | `sdx_<user>.log` ✅（样板 `system/sdx__VDI_zz.log`） | SPICE 服务端核心；绑定 **8800-8809**（`DEFAULT_DOWN_PORT=8800`→`DEFAULT_UP_PORT=8809`，失败按 `--retry` 递增；**sbc2 实测落 8803**）；是 **sdx-net 唯一 server 侧** |
| sbc2 | `sdxinput.exe` | 经 xlog 汇聚（无独立文件） | 输入注入（Windows Input API + FastIPC） |
| sbc2 | `sdxsound.exe` | 经 xlog 汇聚 | 音频采集/播放（CELT） |
| sbc2 | `sdxconf.exe` | **无 xlog 汇聚**（`xconf.cpp` 仅 `#include "ipcpp/fipc_log.h"`，全程用 `printf` 打 stdout；未调 `InitLoggerClient`，故无 self_name、不落 `sdx_<user>.log`） | 无状态 CLI：保活控制（`--disablekeeplive`）/ SDX ID 查询 / 桩用户设置（P2P `P2PMSG_TYPE_USER_INFO`）/ 配置通知（命名信号量 `{name}{id}_conf`） |
| pc工作站 | `sdxhost.exe` / `sdxinput` / `sdxsound` / `sdxconf` | 同 sbc2（样板 `sflogs/xdesk/SYSTEM/sdx_0.log` ✅） | PC 工作站复用 xdesk/sdx 栈 |

> **关键点：sdx 子进程不各自落盘。** 只有 `xhost` 内建 xlog 服务写文件（`{SfLogPathDir}/sdx_<user_name>.log`，轮转 50MB，KB `sdx/排障指南.md:23-27`，`log.cc:22/42/95`）。`xcapture`/`xinput`/`xsound` 以 `fipc::LoggerClient(service_name=xlog, cross_session=true)` 经 FastIPC 上报给 xhost 的 xlog（`:19`、`:35-43`）；连接失败会打印 `init capture/input/sound log fail, please check log server ready`（`:63-65`）。**排障时"找不到 xinput.log"属正常现象，要看 `sdx_<user>.log`。**

### 3.2 图像编码进程

| 端 | 进程名称 | 日志文件 | 说明 |
| --- | --- | --- | --- |
| vmp | `qemu` | `sfvt_qemu_<vmid>.log` | VDI5.6.0 之前 |
| hci | `qemu` | `sfvt_qemu_<vmid>.log` ✅ | VDI5.9.0+（srap-server / mix264svr / srap-encoder） |
| hci（渲染） | `sfvt_renderer`（渲染器） | `sfvt_renderer_<vmid>.log` ✅ | 服务端渲染；KB 无文件名断言（样板该文件为空，仅证落盘名） |
| hci（摄像头） | **无独立进程**（库） | `vdi_camera_<vmid>.log` ✅ | UVC/高拍仪重定向；日志名由宿主侧（qemu）按 vmid 指定，`libuvcsrv` 自身仅 `EX_INFO` 写日志、无文件名常量 |
| sgax1 协议 | `GPCapture.dll` | `GPCapture.log` | 2D/3D 图形捕获（`target_link_libraries(GPCapture fp-channel setupapi nvapi VDBase.lib)`） |
| sgax2 协议 | `VDDisplay.exe` | `vddisplay.log` ✅ | 桌面复制抓图 + 编码（`VDEncoder.dll`，NVENC/AMF）；由 `VDDisplayService.exe` 托管保活 |
| sbc1 | `SRAPSrv.exe` | `SRAPSrv.exe_<pid>_<ts>.log` ✅ | 采集 + 编码 |
| sbc2 | `sdxcapture.exe` | 经 xlog 汇聚 | 屏幕捕获 + 视频编码（NVENC / mixenc） |
| pc工作站 | `sdxcapture.exe` | 经 xlog 汇聚 | 同上 |

### 3.3 服务端 Agent 进程

| 端 | 进程名称 | 日志文件 | 说明 |
| --- | --- | --- | --- |
| windows虚拟机 | `RVLAgent.exe`（vdagent） | `rvlagent.log` ✅（另有运行期 `vdagent.log` ✅） | 主通道设备名 `\.\Global\com.redhat.spice.0`（`RVL_CHANNLE_DEVICE_NAME`），图形/鼠标子通道 `\RVL-LVC`、`\RVL-MVC`、`\RVL-DYNVC-`；统一经 `ChannelAPI` 开 VirtIO 动态通道；WinSBC WinTrack（端口 8715） |
| windows虚拟机 | `vdservice`（服务显示名 `RVLAgent`） | `rvlservice.log` ✅ | 系统服务：`CreateProcessAsUser` 拉起并保活 RVLAgent（重启上限 30 次） |
| windows虚拟机 | `SMPService.exe` | `smpservice.log` ✅ | 与 VMP Hypervisor 经 `libvm_ipc` 交互（策略下发/状态上报/CPU 绑核） |
| windows虚拟机 | `VDAgent.exe` | `vdagent.log` ✅ | 隧道/策略/会话/心跳/Shell 通道；被 `SfRemoteAppShell` 经本地 TCP `ConnectAgent` 访问 |
| windows虚拟机 | `VDDisplayService.exe` | `vddisplay_srv.log` ✅ | 托管/保活 `VDDisplay.exe` |
| windows虚拟机 | `vdProxyAuth.exe` | `VDProxyProvider.log` ⚠️（样板未覆盖） | USBKey/证书代理认证，经共享内存与 vdagent 交互 |
| windows虚拟机 | `vd*.exe` 辅助族 | `vdhelper.log` / `vdmonitor.log` / `vdshell.log` / `vdsso.log` / `vdinit.log` / `upm.log` / `svolagent.log` / `dvchost.log` / `rvlclip.log` / `rvlvprinter.log` / `cfgtool.log` / `RemoteAppPrintUpdate.log` ✅ | 进程守护 / SSO / shell / UPM / 磁盘（svolagent）/ 视频重定向（dvchost）/ 剪贴板 / 虚拟打印 |
| linux虚拟机 | `spice-vdagent` | `system.log` ✅、`VDAgent.log` ✅、`VDAgent_DVC.log` ✅ | Linux 虚拟机 Agent |
| linux虚拟机 | `p2v*` / vmtools | `p2vsvr`/`p2vagt`（`ReInitFileLog("<name>")`） | vmtool（virtio 驱动/性能监控/IP 配置），含 Linux `serial_client.cpp` virtio-serial 客户端 |
| sbc1 | `SfRemoteAppAgent.exe` | `app_agent.log` ✅（目录 `c:/sflogs/rapp/`） | sbc1 会话 Agent |
| sbc1 | `SfRemoteAppShell` / `SfRemoteStarter` | `app_shell.log` ✅、`app_start.log` ✅ | 会话内 RDP 虚拟通道收发（`WTSVirtualChannelOpen`）/ 启动被发布应用 |
| sbc1 | `app_ud` / `app_printud` / `app_monitor` / `app_console` / `app_init` | 同名日志 ✅ | sbc1 服务端辅助进程 |
| sbc2 | `SBCAgent.exe`（工程名 `SfRemoteAppAgent`） | `app_agent.log` ✅ | sbc2 会话 Agent |
| sbc2 | `xagent.exe` | `app_agent.log` ✅ | 用户会话代理 |
| sbc2 | `xservice.exe` | `app_xservice.log` ✅ | 系统服务（Agent 安装/运行） |
| sbc2 | `sessionmgr` / `messagehandle` / `xdynenc` / `xclip` / `xdhelp` / `xshell` / `srapdisk` / `ime` / `xcrypto` | `sessionmgr.log` ✅、`messagehandle.log` ✅、`xdynenc.log` ✅、`app_xclip.log` ✅、`app_xdhelp.log` ✅、`app_xshell.log` ✅、`app_srapdisk.log` ✅、`app_ime.log` ✅、`app_xcrypto.log` ✅ | sbc2 会话管理/剪贴板/动态加密/IME 等 |
| sbc2 | `sdx_rds`（运行于 `svchost -k termsvcs -s TermService`） | `sdx_rds.log` ✅ | RDS 会话桥 |
| sbc2 | `xRemoteAppShell` / `xRemoteAppStarter` / `xRemoteAppInit` | 经 xlog / app_* 族 | 远程应用壳与启动器，经 fipc `sangfor_xsbc_server{id}` 通信 |
| pc工作站 | `xagent.exe` 等 | `app_agent.log` ✅ | PC 工作站复用 xdesk 栈 |

---

## 4. 平台服务器关键进程

### 4.1 vmp / hci（虚拟化平台）

| 端 | 进程 | 日志 | 说明 |
| --- | --- | --- | --- |
| vmp | `qemu`（含 spice-0.15.0） | `sfvt_qemu_<vmid>.log` | VDI5.6.0 之前 |
| hci | `qemu` | `sfvt_qemu_<vmid>.log` ✅ | VDI5.9.0+ |
| linux虚拟机 | `spice-vdagent` | `VDAgent.log` ✅ / `system.log` ✅ | Linux 虚拟机 Agent |

### 4.2 vdc（虚拟桌面控制器，认证服务器）

VDC = Go gRPC 微服务集（**zion** 框架）+ C/C++ 守护进程（linux-server）+ Go 集群（cluster）。服务端口 **61000–61131**（每服务占 10 号段，gRPC 与 gateway 成对；权威清单 `linuxs/Package/sf/etc/services`，KB `linuxs/doc/kb/外部接入指南.md:35-52`）。
样板日志根：`/home/sangfor/data/logs/vdc/sf/log/<service>/`，每个微服务目录下含 `<service>.log`（业务）+ `grpc.log`（RPC 框架）+ `zion.log`（zion 框架）。

| 子系统 | 服务/进程 | 端口 | 日志 | 职责 |
| --- | --- | --- | --- | --- |
| vdc-services | `userd` | 61000/61001 | `userd/` ✅ | 用户/会话/认证/登录/保活/注销（LDAP） |
| vdc-services | `license_ng` | 61010/61011 | `license_ng/` ✅ | 授权 |
| vdc-services | `desktopd` | 61020/61021 | `desktopd/` ✅ | 桌面管理 |
| vdc-services | `tplmgrd` | 61030/61031 | `tplmgrd/` ✅ | 模板管理 |
| vdc-services | `taskd` | 61050/61051 | `taskd/` ✅ | 任务中心 |
| vdc-services | `vmmgrd` | 61060/61061 | `vmmgrd/` ✅ | 虚拟机生命周期 |
| vdc-services | `cloudmgrd` | 61070+61072 / 61071+61073 | `cloudmgrd/` ✅ | HCI/VTP 适配 |
| vdc-services | `policymgrd` | 61080/61081 | `policymgrd/` ✅ | 策略管理 / ACL 下发 |
| vdc-services | `agentd` | 61101/61102（另 TLS **8871**） | `agentd/` ✅ | **终端 Agent 接入**（注册/心跳/远程电源/策略下发），`agentd.log` 中可见 `failed to send policy of user ...`（`workstation_conn_info.go:169`） |
| vdc-services | `iomproxyd` | 61110/61111 | `iomproxyd/` ✅ | IOM 代理（VDC↔IOM） |
| vdc-services | `dfwmgrd` | 61120/61121 | `dfwmgrd/` ✅ | 分布式防火墙 |
| vdc-services | `appstackmgrd` | 61130/61131 | `appstackmgrd/` ✅ | 应用栈 |
| vdc-services（源码存在但未注册） | `xclientd`(61140/61142) / `applicationd`(61150/61151) / `dbctl` | — | 无运行期日志目录 | 客户端/应用服务骨架、DB 运维 |
| vdc-services | `spbetter`（= `sfpkgrest`），另有 zion 插件 | `127.0.0.1:8121` | `.../spbetter`（运行期 `.../spbetter/{plugin,zion}.log` + `spbetter/<启动时间>.<pid>.log` ✅） | 升级插件：`/usr/local/spbetter/bin/sfpkgrest`，REST 监听 `127.0.0.1:8121`，auto-update 30m/首次 10m（样板日志 `bg.go:298`） |
| linux-server（C 守护） | `tcmgrd`（= `sangfor-tcmgrd`） | `tcmgrutil` TCP **8870** | ⚠️ 样板**无** `tcmgrd/` 目录（未触发瘦终端接入） | **TC 瘦终端接入 + Timeqry 定时查询**（`TimeqryWorker`）；`tcmgrd` 是"服务端 tcmgr"的落点 |
| linux-server（C 守护） | `edu_coursed`（`sangfor-edu_coursed`） | 经 `tcmgrutil` + `vdagent-notifier` | ⚠️ 样板**无** `edu_coursed/` 目录（未部署教育模块） | **课程表切换调度**（切课/关机） |
| linux-server（C 守护） | `vdid` / `vdagentd` / `vdictrl` / `tsmanager` / `noded` / `proxy` / `rpc_proxy` / `dcagent` / `fsmanager` / `applocker_update` / `smbnetfs` / `sslnotifier` | — | `vdid/` ✅、`tsmanager/` ✅、`scp_auth_agent/` ✅、`xcentral_auth_agent/` ✅、`xcentral_auth_rest/` ✅、`ztatoken/` ✅（其余 ⚠️） | 身份/Agent 守护/终端控制/TS 管理/节点/代理/域接入/文件系统等；完整 systemd 启动序见 `linuxs/Package/doc/kb/仓库架构.md:189` |
| linux-server（Web/CGI） | `sangfor-apache`（`httpd`）+ `boa` + `php-cgi` | 443 | `httpd/` ✅（`vdi.log`、`access_log`、`error_log`）、`boa/` ✅（`boa.log`/`login.log`） | 门户 Web 层。**`/por/*.csp` 由 Apache 模块 `mod_twf_cluster` 提供**：`por/conf.csp`→`conf_data_servlet.c`、`por/udm_get_rclist.csp`→`udm_get_rclist.c`、`por/logout.csp`→`logout_servlet.c`（KB `mod_twf_cluster/仓库架构.md:495/500/508`） |
| 集群 | `cluster-server` / `cluster-agent` / `cluster-dns` / `cluster-tun` / `cluster-balancer` | 8850–8855 | `cluster/agent/`、`cluster/server/` ✅、`clusterd/` ✅ | 集群主控/节点代理/DNS/隧道/负载均衡；集群单元分组见 `linuxs/cluster/units/doc/kb/仓库概览.md:26-32` |
| 基础 | `opengauss` / `redis` / `alarm` / `persistence` / `daemon` / `upgrade` / `blackbox` | — | `opengauss/`、`redis/`、`alarm/`、`persistence/`、`daemon/`、`upgrade/`、`blackbox/` ✅ | 数据库/缓存/告警/审计/日志落库/升级/黑匣子 |

> **两条易混口径**：
> - **`/por/rcvisitor`**：对工作区全量 KB + 源码 grep `rcvisitor` **零命中**，故**不存在独立 rcvisitor 服务**——`/por/*` 前缀是 Apache 模块 `mod_twf_cluster` 的 servlet 路由；资源会话配置由 `/por/rclist.csp`、`/por/conf.csp`、`/por/udm_get_rclist.csp` 返回。
> - **`tcmgrdutil`**：KB 中的真实名是 **`tcmgrutil`**（`linuxs/linux-server/edu_coursed/doc/kb/仓库概览.md:29`），无 `tcmgrdutil`。

### 4.3 aspace / UDM（认证服务器，VDC 的上层多租户平台）

> 本工作区**无 aspace/UDM 源码仓库**，但**有样板日志**：`/home/sangfor/data/logs/aspace/svpnlog_172.16.9.141` 与 `.142`（两台同构）。版本：`aSpace5.9.6.58 R1 Build20260514`（`sf/etc/appversion`）。日志根 `sf/log/<service>/`，形态与 VDC 高度同构（同为 zion 框架微服务）。

| 子系统 | 服务 | 日志 | 职责（日志取证） |
|---|---|---|---|
| 认证/用户 | `udmd` | `udmd/udmd.log`、`grpc.log`、`zion.log` ✅ | UDM 用户目录/LDAP 数据管理（日志中 `user ... ldap digest changed`，`service.go:99`） |
| 多租户 | `vdcmgrd` | `vdcmgrd/vdcmgrd.log`、`grpc.log`、`zion.log` ✅ | **纳管下属/卫星 VDC**：`vdc.VdcInfoRepo.Query`（`vdcmgr.go:73`）、`CheckVDCFeature`（`cron_check_vdc_ability.go`） |
| 会话 | `session_ng` | `session_ng/session_ng.log` ✅ | 会话调度/过期/注销（`process_expire.go:67`） |
| 策略 | `policymgrd` | `policymgrd/policymgrd.log` ✅ | 全局策略 / 二次认证策略（日志打印 `GlobalGrPolicyConf`、`SecondaryAuthPolicyConf`） |
| 数据代理 | `dbproxyd` | `dbproxyd/dbproxyd.log` ✅ | DB 代理，gRPC **61040**（`SyncPort:61040`），向 opengauss 转发；vdcmgrd 依赖它 |
| Web/门户 | `sangfor-apache`(httpd) + `boa` | `httpd/vdi.log` ✅、`httpd/error_log` ✅、`boa/boa.log`、`boa/login.log`、`boa/php.log` ✅ | 门户 + TWF 会话（`vdi.log` 中 `[MOD_TWF] session length is zero`，`session_imp.c:119`） |
| 基础 | `redis` / `alarm` / `persistence` / `daemon` / `cron` / `upgrade` / `blackbox` | `redis/redis.log` ✅、`alarm/`、`persistence/`、`daemon/`、`cron/`、`upgrade/`、`blackbox/` ✅ | 缓存/告警/审计/落库/定时/升级/黑匣子 |
| 集群 | `clusterd` | `etc/runtime/clusterd/log/{core,ctrlmod,svpnmod,webuimod}.log` ✅（**注意 aspace 的集群日志不在 `sf/log/` 下**） | 集群主控 |

> aspace 与 VDC 的关系：终端在 aspace 完成"获取所属 VDC → AK 握手"，再到所属 VDC 认证与取资源列表；aspace 侧由 `vdcmgrd` 反向下管各 VDC。
>
> **aspace 可执行名（已按样板 + UDM 源码确认）**：与进程同名的服务名即二进制名，统一装于 `/sf/sbin/<svc>`，配置在 `/sf/etc/<svc>/`，日志在 `/sf/log/<svc>/`。例：`udmd` 由 `configs/udmd.service`（`ExecStart=/sf/libexec/udmd/udmd_ctrl start`）经 `scripts/udmd_ctrl` 拉起 `/sf/sbin/udmd --config /sf/etc/udmd/udmd.yaml`；运行期样板可见 `sf/etc/udmd/udmd.yaml`、`sf/log/udmd/{udmd,grpc}.log`。VDC 侧的 `cloudmgrd`/`policymgrd`/`agentd` 等同理，均为独立可执行文件（非 inetd/CGI）。

### 4.4 iom（智能运维管理平台）

| 子系统 | 进程 | 日志 | 职责 |
| --- | --- | --- | --- |
| 采集端 | `iom-pagent`（Go Agent，Windows/Linux） | 本地 Prometheus exporter `localhost:9562`；上报 InfluxDB 经 IOM Proxy | 采集终端/主机指标、VDC/HCI/VMP 数据，向 CMDB 上报指标/告警/心跳/拓扑，支持命令处置与自动升级 |
| 平台端 | `cmdb`（Go + gin） | — | 数据汇聚：接收探针上报、批量落库、命令下发中枢 |
| 平台端 | `laganalyser`（Python + Django + gunicorn） | — | 分析引擎 + Web 后端（体验评分/RCA/根因） |
| 平台端 | `webui`（Vue SPA） | — | 运维控制台 |
| 平台端 | `httpd` + `mig` | `iomlog/httpd/access.log` ✅、`iomlog/mig/mig.log` ✅ | 接入 / 迁移 |
| 业务日志 | 各模块 | `iomlog/web/iom/iom_web_info.log` ✅、`iomlog/cache/iom_cache_info.log` ✅、`iomlog/periodic/iom/iom_web_info.log` ✅ | Web/缓存/周期任务三类滚动日志（含大量 `.zip` 归档） |
| linux虚拟机 | IOM 采集 | `/home/sangfor/data/logs/linuxAgent/.../iom.log` ✅ | 虚拟机内 IOM 采集 |

> **系统链路**：采集（pagent）→ 转发（cmdb）→ 分析（laganalyser）→ 展示（webui）。

---

## 5. 关键进程 → 日志文件速查表

> ✅ = 样板日志中找到同名文件；⚠️ = KB/doc 给出但样板未覆盖（不代表不存在，可能样例未触发该业务）。

| 端 | 进程 | 日志 | 实测 |
|---|---|---|---|
| windows | vECAgent.exe | `ecagent.log` | ✅ |
| windows | SangforCSClient.exe | `csclient.log` / `client_srv.log` | ✅ |
| windows | SfRemoteAppClient.exe | `app_client.log` | ✅ |
| windows | RVLSession.exe | `rvlsession_<ResId>.log` | ✅（`rvlsession_80.log`） |
| windows | SRAPSession2.exe | `srap_session.log` | ⚠️ |
| windows | SBCSession.exe | `SBCSession_<serverId>.log` | ✅（`SBCSession_50.log`） |
| windows | SangforPromoteService.exe / SangforPromote.exe | `sf_promote.log` | ✅ |
| windows | SangforUD.exe | `SangforUpdate.log` | ✅ |
| windows | SangforGNavBar.exe | `SangforGNavBar.log`（`%appdata%\SangforGNavBar\`） | ⚠️（KB 采集表已列，样板未采集） |
| windows | SBCTaskBar | `SBCTaskBar.log` | ✅ |
| linux | sbc_taskbar（进程名 `sbc_taskbar.<appPid>.<serverId>`） | `sbc_widget_mgr_<serverId>.log` | ⚠️（按 serverId 分文件，样板未采集；详见 §2.5.1） |
| windows | vdi_curl(库) | `vdi_curl.log` | ✅ |
| windows | lib_usbcam(库) | `lib_usbcam.log` | ✅ |
| mac | CSAgent | `CSAgent.log` | ✅ |
| mac | CSAgentProxy | `CSAgentProxy_<user>.log` | ✅ |
| mac | CSMonitor | `CSMonitor.log` | ✅ |
| mac | SangforVDIClient.app | `SangforVDIClient.log` / `SangforVDIClient.install.log` | ✅ |
| mac | RVLSession.app | `logs_<user>/RVLSession.log` | ✅ |
| mac | RVLSession 附属 | `tgs.log` / `rvlclip.log` / `audio.log` | ✅ |
| mac | RSessionClient.app | `logs_<user>/RSession.log` | ⚠️ |
| mac | SbcWidgetManager/SbcTaskbar | `RVLSession_sdx_sbc_<srvid>/SbcWidgetManager.log` | ⚠️ |
| mac | 崩溃 | `crash/SangforVDIClient-*.ips` | ✅ |
| linux | vdi_client | `vdi_client.log` / `vdi_client.bak.log` / `sess_mgr.log` | ✅ / ✅ / ⚠️ |
| linux | vdi_local_client | `vdi_login_client.log` | ✅ |
| linux | vdi_session | `vdi_session.log` | ✅ |
| linux | rapp_session | `rapp_session/rapp_session_<sessid>.log` | ⚠️ |
| linux | vdi_webui_agent | `vdi_webui_agent.log` | ✅ |
| linux | vdi_super_agent | `vdi_super_agent.log` | ✅ |
| linux | vdi_tray / vdi_update / vdi_shortcut | `vdi_tray.log` / `vdi_update.log` / `vdi_shortcut.log` | ✅ / ✅ / ⚠️ |
| linux | vdi_bar（会话导航栏，SBC/桌面会话各一进程） | `nav_bar/nav_bar.<sessid>.log` | ⚠️ |
| linux | usbmagicd / vdi_usbip | `usbmagicd.log` / `vdi_usbip.log` / `libusbmagic_redir.log` / `libusbmagic_map_control.log` | ✅ |
| linux | 网络探测 | `NetStatus/<date>` | ✅ |
| android4 | TCAgent / EasyConnect | `logcat-TCAgent.txt` / `logcat-EasyConnect.txt` / `logcat.txt` | ✅ |
| android8 | TCAgent / EasyConnect | `logcat-TCAgent.txt` / `logcat-EasyConnect.txt` / `last_logcat.txt` / `logcatDump/*.gz` | ✅ |
| debian | adesk-spicec | `spicec.log` | ✅ |
| debian | adesk-agent / adesk-bar | **syslog** → `system.log` | ✅ |
| debian | adesk-ec | `adesk-ec.log`（syslog） | ⚠️ |
| debian | adesk-update / adesk-update2 | `adesk-update.log` | ✅ |
| debian | 系统 | `system.log` / `auth.log` / `daemon.log` / `kern.log` | ✅ |
| aphone | EasyConn | `sangfor/process/com.sangfor.vdi.client.tablet.log` / `logcat_snapshot.log` / `DeviceInfo.log` / `appversion.log` | ✅ |
| iphone | EasyConn | `EasyConn.log` / `EasyConn.bak.log` | ✅ |
| winAgent | RVLAgent.exe | `rvlagent.log` / `vdagent.log` | ✅ |
| winAgent | vdservice | `rvlservice.log` | ✅ |
| winAgent | SMPService.exe | `smpservice.log` | ✅ |
| winAgent | VDDisplay.exe / VDDisplayService.exe | `vddisplay.log` / `vddisplay_srv.log` | ✅ |
| winAgent | 辅助族 | `vdhelper.log` / `vdmonitor.log` / `vdshell.log` / `vdsso.log` / `vdinit.log` / `upm.log` / `svolagent.log` / `dvchost.log` / `rvlclip.log` / `rvlvprinter.log` / `cfgtool.log` / `RemoteAppPrintUpdate.log` | ✅ |
| winAgent | vdProxyAuth.exe | `VDProxyProvider.log` | ⚠️ |
| linuxAgent | spice-vdagent | `VDAgent.log` / `VDAgent_DVC.log` / `system.log` | ✅ |
| linuxAgent | IOM 采集 | `iom.log` | ✅ |
| sbc1 | SfRemoteAppAgent.exe 及辅助 | `app_agent.log` / `app_shell.log` / `app_start.log` / `app_ud.log` / `app_printud.log` / `app_monitor.log` / `app_console.log` / `app_init.log` | ✅ |
| sbc1 | SRAPSrv.exe | `SRAPSrv.exe_<pid>_<ts>.log`、`slog<N>.txt` | ✅ |
| sbc1 | SRAPWorker.exe | `SRAPWorker.log` | ⚠️ |
| sbc2 | SBCAgent / xagent | `app_agent.log` | ✅ |
| sbc2 | xservice / xclip / xdhelp / xshell / srapdisk / ime / xcrypto | `app_xservice.log` / `app_xclip.log` / `app_xdhelp.log` / `app_xshell.log` / `app_srapdisk.log` / `app_ime.log` / `app_xcrypto.log` | ✅ |
| sbc2 | sessionmgr / messagehandle / xdynenc | `sessionmgr.log` / `messagehandle.log` / `xdynenc.log` | ✅ |
| sbc2 | sdx_rds | `sdx_rds.log` | ✅ |
| sbc2 | **xhost（xlog 汇聚点）** | `sdx_<user>.log` | ✅（`sdx__VDI_zz.log`） |
| sbc2 | xcapture / xinput / xsound | **无独立文件**，经 xlog 汇聚到 `sdx_<user>.log`（样板 `sdx__VDI_zz.log` 中 self_name 实测为 `xcapture`/`xinput`/`xsound`/`xhost`/`sdx-net`/`xRemoteAppShell`/`xRemoteAppInit`/`mix264`/`xstarter`） | ✅（确认无独立文件） |
| sbc2 | xconf | **既不独立落盘、也不进 xlog**（只打 stdout） | —（样板 `sdx_*.log` 中无 `xconf` self_name，与源码一致） |
| sbc2 | 驱动 / GPU | `sdxdriver/vhciLog.log`、`xDeskSbcBusLog.log`、`LOCAL SERVICE/xproxygpu_*.log` | ✅ |
| pc工作站 | xhost / xdesk 族 | `sflogs/xdesk/SYSTEM/sdx_0.log` 等同 sbc2 | ✅ |
| vdc | userd/desktopd/agentd/vmmgrd/cloudmgrd/policymgrd/license_ng/taskd/tplmgrd/dfwmgrd/iomproxyd/appstackmgrd | `sf/log/<service>/<service>.log` + `grpc.log` + `zion.log` | ✅ |
| vdc | vdid / tsmanager / scp_auth_agent / xcentral_auth_agent / xcentral_auth_rest / ztatoken / spbetter | `sf/log/vdid/`、`sf/log/tsmanager/`、`sf/log/scp_auth_agent/`、`sf/log/xcentral_auth_*/`、`sf/log/ztatoken/`、`sf/log/spbetter/` | ✅ |
| vdc | tcmgrd / edu_coursed | `sf/log/tcmgrd/`、`sf/log/edu_coursed/` | ⚠️ 样板无此目录 |
| vdc | httpd（Apache + mod_twf_cluster） | `sf/log/httpd/vdi.log`、`access_log`、`error_log` | ✅ |
| vdc | boa + php-cgi | `sf/log/boa/{boa,login,upload_appstore_file}.log`、`sf/log/php-cgi/` | ✅ |
| vdc | cluster | `sf/log/cluster/{agent,server}/`、`sf/log/clusterd/clusterd.log` | ✅ |
| aspace | udmd / vdcmgrd / session_ng / policymgrd / dbproxyd | `sf/log/<svc>/<svc>.log` + `grpc.log` + `zion.log` | ✅ |
| aspace | httpd / boa | `sf/log/httpd/vdi.log`、`sf/log/boa/{boa,login,php}.log` | ✅ |
| aspace | clusterd | `etc/runtime/clusterd/log/*.log` | ✅ |
| hci | qemu | `sfvt_qemu_<vmid>.log` | ✅（0 字节样例） |
| hci | renderer / camera | `sfvt_renderer_<vmid>.log`、`vdi_camera_<vmid>.log` | ✅（0 字节样例） |
| hci | kernel | `kernel.log` | ✅ |
| iom | web / cache / periodic / httpd / mig | `iomlog/{web,cache,periodic}/iom/*.log`、`iomlog/httpd/access.log`、`iomlog/mig/mig.log` | ✅ |

---

## 6. 各端进程模块依赖图

> 图例：`-->` = 拉起 / 强依赖；`-.->` = 弱依赖 / IPC / 共享内存 / 共享信号量；`[库]` = 进程内链接的动态库。

### 6.1 Windows 客户端（VDI5.9.8 之前：ECAgent + CSClient 模型）

```mermaid
graph TB
    subgraph 外部
        BR[浏览器/门户]
        AT[aTrust]
        VDC[(VDC/aspace)]
    end
    subgraph 提权与更新
        PROM[提权服务层<br/>SangforPromoteService.exe]
        UD[SangforUD.exe]
    end
    subgraph 终端Agent层
        EC[vECAgent.exe<br/>mongoose HTTPS 53430+]
        SHM[(共享内存<br/>ECAGENTSHARECONFIG)]
    end
    subgraph 客户端层
        CS[SangforCSClient.exe]
        CORE[SangforCore.dll]
    end
    subgraph 会话编排
        RAC[SfRemoteAppClient.exe]
    end
    subgraph 会话进程
        RVL[RVLSession.exe]
        SRAP[SRAPSession2.exe]
        SBC[SBCSession.exe]
        RDPS[SfRemoteAppSession.exe]
    end
    GNB[SangforGNavBar.exe<br/>会话导航栏]
    subgraph 资源服务器
        HCI[(HCI/qemu)]
        SBC1[(sbc1 SRAPSrv)]
        SBC2[(sbc2 xhost)]
        PC[(PC工作站 xhost)]
    end
    BR -->|本地HTTPS| EC
    AT -->|命名事件 + 本地HTTPS| EC
    PROM -->|CreateProcessAsUser 拉起<BR/>并创建持有共享内存| EC
    PROM -->|创建持有 ECAGENTSHARECONFIG| SHM
    UD -.->|升级包| EC
    EC -.->|只读映射 uListenPort / sessionHash| SHM
    SHM <-->|CSClient 写入 szSession/twfid| CS
    CS --> CORE
    CS -.->|socket 5050/5051| RAC
    RAC -->|SPICE| RVL
    RAC -->|NGS2| SRAP
    RAC -->|SDX| SBC
    RAC -->|RDP 回退| RDPS
    RVL -->|拉起 / 窗口消息 WM_NAVBAR_NOTIFY| GNB
    CS -->|登录前清理| GNB
    GNB -.->|窗口消息| RAC
    RVL -->|SPICE| HCI
    RVL -->|SDX| PC
    SRAP -->|NGS2/RDP| SBC1
    SBC -->|SDX| SBC2
    CS -->|HTTPS/TLS| VDC
    CORE -->|timequery/tcmgr| VDC
```

### 6.2 Windows 客户端（VDI5.9.8+：SDXC 服务化模型）

```mermaid
graph TB
    subgraph 外部
        BR[浏览器]
        AT[aTrust]
        VDC[(VDC/aspace)]
    end
    AG[sdxc_agent.exe<br/>oatpp HTTP + nng IPC]
    CLI[sdxc_client.exe<br/>Qt/QML]
    SVC[sdxc_service.dll<br/>业务核心]
    MON[sdxc_monitor.exe<br/>守护]
    IPC[sdxc_ipc<br/>nng 五种模式]
    LINK[sdxc_link<br/>会话后桥接]
    subgraph 会话进程
        RVL[RVLSession.exe]
        SRAP[SRAPSession2.exe / SRAPSession.exe]
        SBC[SBCSession.exe]
        RDPS[SfRemoteAppSession.exe]
    end
    UBM[usbmagicd + libusbmagic_ctrl]
    GNB[SangforGNavBar.exe<br/>会话导航栏]
    TB[SBCTaskbar.exe<br/>sbc2 任务栏融合]
    BR -->|HTTP API| AG
    AT -->|HTTP API| AG
    MON -.->|IPC 心跳保活| AG
    MON -.->|IPC 心跳保活| UBM
    AG -->|拉起 / nng| CLI
    CLI -->|QLibrary 加载| SVC
    SVC <-->|nng ReqRep| IPC
    AG <-->|nng| IPC
    SVC -->|HTTP/HTTPS/TCP| VDC
    SVC -->|CreateProcess + IPC 下发配置| RVL
    SVC -->|拉起| SRAP
    SVC -->|拉起| SBC
    SVC -->|拉起| RDPS
    SVC -.->|动态加载| UBM
    SVC -->|拉起| CLI
    SBC -->|拉起 + server_port/owner_id| TB
    TB -.->|TCP 上报 kClientReady| SBC
    RVL -->|拉起 / 窗口消息| GNB
    GNB -.->|窗口消息| RVL
    RVL --> LINK
    SRAP --> LINK
    SBC --> LINK
    LINK -.->|bus_sdxc_link_| SVC
```

### 6.3 macOS 客户端

```mermaid
graph TB
    LAUNCHD[launchd<br/>KeepAlive]
    VDC[(VDC/aspace)]
    subgraph 终端Agent层
        AG[CSAgent<br/>HTTPS + /tmp/.sangfor_csagent.sock]
        AGP[CSAgentProxy<br/>FIFO 证书代理]
        MON[CSMonitor<br/>root 看门狗]
    end
    VDCAPP[SangforVDIClient.app]
    subgraph 会话进程
        RVM[RVLSession.app]
        RSC[RSessionClient.app]
    end
    subgraph 协议与能力库
        TGS[libtgs<br/>SPICE 衍生]
        NGS[libngs<br/>FreeRDP 衍生]
        VGPU[libvgpu]
        MIX[libmix264_clnt]
        AUD[libaudio]
        CLIP[librvlclip]
        SDTN[libsdt]
        SDXN[libsdx_net_client.dylib]
        SDXD[libsdx-disp.dylib]
    end
    subgraph SBC2挂件
        SWM[SbcWidgetManager.app]
        STB[SbcTaskbar.app]
        MEL[MouseEventListener]
    end
    LAUNCHD --> MON
    MON -.->|探活 CHECK_ALIVE / 拉起| AG
    AG <-->|FIFO| AGP
    AG -->|startService.sh / NSTask| VDCAPP
    VDCAPP -.->|UNIX socket| AG
    VDCAPP -->|sh StartRVL.sh → open -a| RVM
    VDCAPP -->|sh StartSBC1.sh| RSC
    RVM --> TGS
    TGS --> VGPU
    TGS --> MIX
    TGS --> AUD
    TGS -.->|dlopen| CLIP
    TGS --> SDTN
    TGS --> SDXN
    TGS --> SDXD
    TGS -->|execlp lunch_sbc_widget_manager| SWM
    VDCAPP -.->|导航栏 = 进程内 Cocoa 视图（无独立进程）| RVM
    RSC --> NGS
    SWM --> STB
    SWM --> MEL
    VDCAPP -->|TLS| VDC
```

### 6.4 Linux 客户端

```mermaid
graph TB
    VDC[(VDC/aspace)]
    SC[vdi_shortcut<br/>免密保活启动器]
    LC[vdi_local_client<br/>Qt 登录界面]
    WA[vdi_webui_agent<br/>mongoose HTTPS :31113]
    SA[vdi_super_agent<br/>root 提权]
    VC[vdi_client<br/>IPC Hub / 后台服务]
    TRAY[vdi_tray]
    BAR[vdi_bar]
    UPD[vdi_update]
    UBM[usbmagicd / vdi_usbip]
    subgraph 会话进程
        SESS[vdi_session<br/>SPICE / sdx-sbc]
        RAPP[rapp_session<br/>FreeRDP]
    end
    subgraph sbc2 远程应用
        SWM[sbc_widget_mgr]
        STB[sbc_taskbar<br/>每 serverId 一进程]
    end
    SC -->|保活失败 fork/exec| LC
    LC -->|vdi_webui_agent.sock| WA
    WA -->|fork/exec| VC
    WA -.->|JSON-RPC| SA
    VC -->|拉起| TRAY
    VC -->|fork/exec -i -s| SESS
    VC -->|fork/exec| RAPP
    VC -->|拉起| UPD
    RAPP -.->|rapp_session.sock.seq| VC
    SESS --> BAR
    SESS -->|sbc2| SWM
    SWM -->|fork/execv| STB
    SESS -.->|spicec/socket.sesseq| VC
    TRAY -.->|vdi_tray.sock| SESS
    TRAY -.->|UDS JSON-RPC 2.0| UBM
    LC -->|UDS| VDC
    VC -->|timequery/tcmgr| VDC
    SESS -->|SPICE/SDX| VDC
```

> IPC 底座：`/run/sangfor/vdiclient/` 下 Unix Domain Socket + JSON-RPC 2.0（`SfJsonRpc`，位于 `libvdibase`）。服务端注册表为 `std::map<std::string, LocalMsgHandleCallback>`。socket 清单：`vdi_client.sock`（server=vdi_client，client=vdi_bar/vdi_session/vdi_tray/sbc_*/rapp_shell/vdi_shortcut）、`vdi_webui_agent.sock`、`vdi_super_agent.sock`、`vdi_update.sock`、`vdi_local_client.sock`、`vdi_tray.sock`、`rapp_session.sock.<seq>`、`spicec/socket.<sesseq>`、`sbcWidgetManager_<serverId>`、`taskbarSrv_<serverId>`（KB `vdi_type.h:340-378`）。

### 6.5 Android 瘦终端（android4 / android8）

```mermaid
graph TB
    VDC[(VDC/aspace)]
    subgraph TCAgent进程
        TCS[TCAgentService<br/>persistent]
        TCIPC[TCAgentIpc<br/>AIDL]
        TCSOCK[选路 / VDC 握手 / TCP]
        TCQ[TimeQuery / tcmgrd 长连接]
        REDU[libredu_agent<br/>android8 only]
    end
    subgraph EasyConnect进程
        CA[ConnectActivity 登录]
        HTTP[HttpConnect /por/*.csp]
        RM[RdpManager / TsComm]
        subgraph JNI原生库
            SPICE["libspice (a4)<br/>libtgsdvc.so + libtgsc.so (a8)"]
            NGS["librdp + libngs (a4)<br/>libngs.so (a8)"]
        end
    end
    UPD[SangforUpdater<br/>APK 服务 · 无独立日志]
    WS[WiredService]
    WEB[SangforWebView/XWalk]
    HAL[android.hardware.vdi@1.0-service]
    VDC <-->|AIDL / 广播| TCS
    TCS --> TCIPC
    TCS --> TCSOCK
    TCS --> TCQ
    TCS --> REDU
    TCS -->|Intent/HOME 拉起| CA
    CA --> HTTP
    CA --> RM
    RM --> SPICE
    RM --> NGS
    UPD -.->|OTA 广播| TCS
    WS -.->|AIDL IWiredManager| TCS
    CA -.->|HIDL| HAL
    WEB -.->|IXWalkViewService| CA
    HTTP -->|HTTPS| VDC
```

### 6.6 Debian 瘦终端

```mermaid
graph TB
    VDC[(VDC/UDM)]
    EC[adesk-ec<br/>NW.js 登录前端]
    AG[adesk-agent<br/>VDC/UDM 长连接 STLS/RC4]
    CLI[adesk-client<br/>加密命令行通道]
    MON[adesk-monitor<br/>看门狗]
    IPC[adesk-ipconflict]
    subgraph GUI
        BAR[adesk-bar]
        LOCK[adesk-screen-lock]
        PWR[adesk-power-manager]
        UPD[adesk-update-frontend<br/>→ adesk-update → adesk-update2]
        HINTS[adesk-hints-frontend]
        LAN[adesk-lanswitch-frontend]
    end
    SPICEC[adesk-spicec<br/>SPICE 0.12.5]
    VMP[(虚拟机 VMP/HCI)]
    EC -.->|/run/adesk/agent/socket| AG
    AG -->|STLS/RC4| VDC
    CLI -->|伪TLS/RC4 复用 twfid| VDC
    MON -.->|UDS 心跳超时杀进程| AG
    MON -.->|UDS 心跳| SPICEC
    BAR -.->|/run/adesk/ec/socket| EC
    BAR -.->|/run/adesk/spicec/socket.vmid| SPICEC
    LOCK -.->|会话控制/SSO| SPICEC
    EC -->|拉起| SPICEC
    SPICEC -->|SPICE| VMP
    IPC -.->|标志文件 /run/adesk/ipconflict| AG
```

> IPC 底座：`/run/adesk/*` Unix Domain Socket + JSON 文本协议 + 标志文件。**注意 adesk-agent 与 adesk-bar 无独立日志文件，日志走 syslog**。

### 6.7 资源服务器 Agent：Windows 虚拟机（vDesktopServ）

```mermaid
graph TB
    subgraph 系统服务层
        SVC[vdservice / RVLService]
        VDS[VDDisplayService.exe]
        SMP[SMPService.exe]
        VDA[VDAgent.exe]
    end
    subgraph 会话进程
        AGT[RVLAgent.exe / vdagent]
        PAUTH[vdProxyAuth.exe]
        DISP[VDDisplay.exe]
        ENC[VDEncoder.dll]
        GPC[GPCapture.dll]
        HR[host-renderer]
        DVCH[DVCHost]
    end
    HYPER[(VMP Hypervisor<br/>libvm_ipc)]
    VDC[(VDC 443)]
    QEMU[(QEMU / SPICE 宿主)]
    WINTRACK[(WinSBC WinTrack :8715)]
    SVC -->|CreateProcessAsUser 拉起保活| AGT
    SVC -.->|拉起| SMP
    VDS -->|托管/保活| DISP
    AGT -->|CreateProcessW| PAUTH
    AGT -.->|共享内存 VDProxyAuth| PAUTH
    PAUTH -->|TLS 443| VDC
    AGT -->|virtio-serial com.redhat.spice.0<br/>RVL-LVC / RVL-MVC / RVL-DYNVC-| QEMU
    AGT -->|TCP 8715| WINTRACK
    VDA <-->|本地 TCP ConnectAgent| AGT
    SMP -->|libvm_ipc| HYPER
    DISP -->|LoadLibrary| ENC
    DISP -->|DeviceIoControl SangforGPU| QEMU
    GPC -->|命名管道| QEMU
    QEMU -->|AF_UNIX + fd passing| HR
    ENC -->|NVENC/AMF| GPU[(GPU)]
    DVCH -->|virtio-serial| QEMU
```

### 6.8 资源服务器 Agent：sbc1（SRAP / NGS 服务端）

```mermaid
graph TB
    S[SRAPSrv.exe<br/>:7171 孵化 Worker]
    W[SRAPWorker.exe<br/>:7172 调试 7175]
    PLUG[SRAPPlugin/*<br/>8 个 libsrap_*]
    A[SfRemoteAppAgent.exe<br/>c:/sflogs/rapp/]
    SHELL[SfRemoteAppShell<br/>RDP 虚拟通道]
    START[SfRemoteStarter<br/>启动应用]
    AUX[app_shell / app_start / app_ud / app_printud<br/>app_monitor / app_console / app_init]
    RDP[(本机 RDP / 终端服务)]
    CLIENT[(客户端 SRAPSession2/RSessionClient)]
    S -->|按连接派生| W
    W -->|动态加载| PLUG
    W -->|MCS/ISO/RDP 转发| RDP
    A --> AUX
    A --> SHELL
    A --> START
    SHELL -->|WTSVirtualChannelOpen| RDP
    S -->|SRAP/SRT 编码| CLIENT
    A -.->|cm_logger| S
```

### 6.9 资源服务器 Agent：sbc2 / PC 工作站（xdesk + sdx）

```mermaid
graph TB
    subgraph xhost进程
        XH[xhost.exe<br/>SPICE 服务端 :8800-8809<br/>内建 xlog 日志服务]
        XDVC[xdvc 动态通道]
        OS[os-session]
        VDAG[vdagent]
    end
    subgraph 子进程 FastIPC
        XCAP[sdxcapture.exe<br/>捕获+编码]
        XIN[sdxinput.exe]
        XSND[sdxsound.exe]
        XCONF[sdxconf.exe]
    end
    subgraph xdesk服务端
        XAG[xagent.exe]
        XSVC[xservice]
        RDS[sdx_rds<br/>svchost termsvcs]
        SMGR[sessionmgr]
        MSG[messagehandle]
        CLIP[xclip]
        IME[ime]
    end
    AGENT[SBCAgent.exe / SfRemoteAppAgent.exe]
    NET[(sdx-net<br/>sdx_net_server)]
    CLIENT[(客户端 SBCSession/RSession)]
    LOG[(sdx_小于user>.log)]
    XH -->|CreateProcess + FastIPC 共享内存| XCAP
    XH -->|FastIPC| XIN
    XH -->|FastIPC| XSND
    XH -->|FastIPC| XCONF
    XCAP -.->|LoggerClient service_name=xlog| XH
    XIN -.->|LoggerClient| XH
    XSND -.->|LoggerClient| XH
    XH --> LOG
    XH --> XDVC
    XH --> OS
    XH --> VDAG
    XH -.->|fipc xrds_server| RDS
    XH -->|sdxn_*| NET
    NET <-->|SDX 协议| CLIENT
    XH -.->|P2PMsg 通知注销| XAG
    OS --> RDS
    AGENT --> XSVC
    XSVC --> SMGR
    XSVC --> MSG
    XSVC --> CLIP
    XSVC --> IME
    XCAP -->|NVENC/mixenc| GPU[(GPU)]
```

### 6.10 平台服务器：vdc / aspace / iom

```mermaid
graph TB
    subgraph 终端与网关
        TERM[终端 Agent / VDI 客户端]
    end
    subgraph 门户层
        APACHE[sangfor-apache httpd<br/>mod_twf_cluster /por/*.csp]
        BOA[boa + php-cgi]
    end
    subgraph vdc微服务 zion
        USERD[userd :61000]
        DESK[desktopd :61020]
        AGD[agentd :61101 / TLS 8871]
        VMM[vmmgrd :61060]
        CLOUD[cloudmgrd :61070]
        POL[policymgrd :61080]
        LIC[license_ng :61010]
        TASK[taskd :61050]
        TPL[tplmgrd :61030]
        DFW[dfwmgrd :61120]
        IOMX[iomproxyd :61110]
        APPSTK[appstackmgrd :61130]
    end
    subgraph vdc C守护
        TCMGRD[tcmgrd<br/>tcmgrutil :8870]
        EDU[edu_coursed]
        VDID[vdid / vdagentd / vdictrl]
    end
    subgraph vdc集群
        CS[cluster-server]
        CAG[cluster-agent]
        CDNS[cluster-dns]
        CTUN[cluster-tun]
    end
    subgraph aspace
        UDMD[udmd]
        VDCMGRD[vdcmgrd]
        SESSNG[session_ng]
        ASPOL[policymgrd]
        DBPX[dbproxyd :61040]
    end
    IOM[(IOM: pagent→cmdb→laganalyser→webui)]
    TERM <-->|443 HTTPS /por/*.csp| APACHE
    TERM <-->|8871 Agent 接入| AGD
    TERM <-->|8870 tcmgr/timequery| TCMGRD
    APACHE --> USERD
    APACHE --> AGD
    BOA --> USERD
    USERD -->|gRPC| DESK
    USERD --> AGD
    AGD --> VMM
    VMM --> CLOUD
    CLOUD --> HCI[(HCI/VTP)]
    POL --> DFW
    TCMGRD --> EDU
    EDU -->|tcmgrutil| TERM
    AGD <-->|AK 握手 / UDM 单点| VDCMGRD
    VDCMGRD --> DBPX
    VDCMGRD --> UDMD
    SESSNG --> ASPOL
    CS --> CAG
    CS --> CDNS
    CS --> CTUN
    AGD -->|策略/电源| IOMX
    IOMX --> IOM
    VDID --> TCMGRD
```

### 6.11 公共模块依赖关系

```mermaid
graph LR
    SDXC[sdxc 家族] --> SDXIPC[sdxc-ipc nng]
    SDXC --> SDN[sdx-net]
    SDXC --> SDXDISP[sdx-client / sdx-disp]
    SDXC --> UBMM[usbmagic]
    SDN --> SDT[SDT / SRT + HEDC]
    SDXDISP --> MIX[libmix264]
    SDXDISP --> FF[FFmpeg]
    SDXC --> QT[Qt5/QML]
    SDXC --> OATPP[oatpp HTTP]
    HCI[hci/spice-server = srap-server] --> SDT
    SDX[sdx] --> SDN
    SDX --> SDXDISP
    VDESK[vDesktopServ] --> HR[host-renderer]
    VDESK --> UVC[libuvcsrv]
    HCI --> UVC
    HCI --> VMTOOL[vmtool/p2v + libvm_ipc]
```

---

## 7. 公共模块进程/库速查

| 模块 | 产物 | 源码子目录 | 协议/机制 | 消费平台 |
|---|---|---|---|---|
| sdxc-agent | `sdxc_agent` | `sdxc-agent/` | oatpp HTTP(S)、nng IPC、COM、USB Key、launcher 提权 | Win/Linux/macOS |
| sdxc-client-qt | `sdxc_client` | `sdxc-client-qt` | Qt5/QML + `QLibrary` 加载 service | Win/Linux/macOS |
| sdxc-service | `sdxc_service` | `sdxc-service` | VDC HTTP/HTTPS `/por/*.csp`、TCP tccm、TLS、nng IPC、插件化（`CSdxcPluginVdc/Vm/Sbc/Resource`） | Win/Linux/macOS |
| sdxc-link | `sdxc_link`（SHARED，dlopen） | `sdxc-link` | 会话子进程加载，经 `ipc://bus_sdxc_link_` 与 service 交互，导出 `ISdxcLink` | 会话子进程 |
| sdxc-monitor | `sdxc_monitor` | `sdxc-monitor` | IPC 心跳喂狗，守护 agent / usbmagicd | Win/Linux/macOS |
| sdxc-ipc | `sdxc_ipc`（SHARED） | `sdxc-ipc` | nng 五种模式（pair/bus/pub-sub/req-rep/survey），统一帧 `[tag=123321][msgId][body]` | 跨平台 |
| sdxc-common | 纯头文件 | `sdxc-common` | 命令字/结构、客户端↔会话进程二进制协议 | 跨平台 |
| sdxc-cfg / sdxc-log | `sdxc_cfg` / `sdxc_log` | `sdxc-cfg`、`sdxc-log` | Protobuf 六前缀键值 / 加密日志 RAII | 跨平台 |
| sdxc-client-proxy | `sdxc_client_proxy` | `sdxc-client-proxy` | HTTP 代理 / Atrust 联动 / 嵌套登录 | Win/Linux/macOS |
| sdxc-update-qt | `sdxc_update` | `sdxc-update-qt` | Qt/QML 升级安装器 | Win/Linux/macOS |
| usbmagic | `libusbmagic_*.so/dll` + `usbmagicd` | 分散于 `sdxc-common` 头 + `sdxc-service` 动态加载 | USB 映射控制 C 接口 | Win/Linux |
| SDT | `libsdt` | `SDT/{srtcore,haicrypt,apps}` | SRT 可靠传输（HEDC 拥塞控制 + 内嵌 QUIC） | 跨平台 / sdx-net / spice-server |
| sdx-net | `sdx_net_client` / `sdx_net_server` | `sdx-net/{client,server,common,include}` | 自研 SDX 线协议 `sdx-protocol.h`、多路径 TCP/SDT、加密协商、子流复用、分片重传、BBR | sbc2 / PC 工作站 / 客户端 SDX |
| sdx-client(xdisplay) | `sdx-disp` / `mix264` | `sdx-client/xdisplay/{sdx-disp,libmix264}` | SDX/MIX 解析 → 解码 → 渲染 + 水印（纯 C ABI `SDXD_API`） | sbc2 / PC 工作站显示管线 |
| libuvcsrv | `libredirect2.so` | `hci/lib/libuvcsrv/{srv,usb_parse,uvc_parse}` | UVC 描述符解析/控制转发/视频流（H264/MJPEG） | qemu / 客户机代理 |
| vmtool | vmtools/p2v/virtio 驱动 | `hci/p2v` | QMP、VSS、virtio、libvm_ipc | HCI |
| host-render | `host-renderer` | `.../Titan3D/host-renderer` | AF_UNIX + fd passing、fast-path、sf_super_encode | vDesktopServ |

**nng IPC 通道前缀**（`sdxc`，KB `仓库依赖.md:221-229`）：`reqrep_sdxc_client_{sessionid}`、`bus_sdxc_monitor_`、`bus_sdxc_agent_`、`bus_sdxc_link_`、`bus_sdxc_session_`、`bus_clip_proxy_`、`sdxc_log_`。

**FastIPC 命名对象**（`sdx`，KB `仓库架构.md:570`）：`xhelp_sdx`、`xdvc_server`、`xrds_server`、`sangfor_xsbc_server{id}`。

---

## 8. 版本差异要点（排障必读）

1. **终端 Agent 换代**：`vECAgent.exe`（≤5.9.6）→ `sdxc_agent.exe`（5.9.8+）；mac/linux 对应 `CSAgent`/`vdi_webui_agent` → `sdxc_agent`。
2. **VDI 客户端换代**：`SangforCSClient.exe`（≤5.9.6）→ `sdxc_client.exe`（5.9.8+）；业务逻辑从 EXE 内聚迁到 `sdxc_service` 库。
3. **会话编排换代**：`SfRemoteAppClient.exe`（Windows 旧模型）→ `sdxc_service` 插件（`CSdxcPluginVm/Sbc.cpp`）直接拉起会话进程。
4. **sbc2 协议演进**：Linux 客户端 v5.9.6 起 sbc2 由 `RC_TYPE_WINDOWSBC` 迁到 `RC_TYPE_SPICEC_SBC`（sdx-sbc 新协议）。
5. **Android 瘦终端无 sbc2**：协议 2.0 资源在 `ResourceManager.filterRc` 层被过滤丢弃，远程应用统一走 NGS2。
6. **qemu/spice-server 换代**：vmp（VDI5.6.0 前，`spice-0.15.0`）→ hci（VDI5.9.0+，`hci/spice-server` = srap-server，加载 `libsrap-server.la`）。
7. **vmp 目录缺失**：本工作区无独立 `vmp` 仓库，VMP 侧以 `spice-0.15.0` 口径描述。
8. **端口口径修正**：`vECAgent` 端口**不是固定 31113**，而是从 `uListenPort` 共享内存读取、默认从 53430 起步进 11 探测；只有 linux `vdi_webui_agent` 明确固定 `127.0.0.1:31113`。

---

## 9. 待确认清单（本版已全部结项）

> 结论分三级：**已确认**（有源码常量/配置/样板三重证据）、**已定性**（确认"不存在/无此物"，比"待确认"更强的结论）、**仍受限**（受仓库缺失物理限制，已给出可复核的替代证据）。

| # | 原待确认项 | 结论 | 证据 |
|---|---|---|---|
| 1 | aspace/UDM 进程可执行名 | **已确认** | `udmd` 服务单元 `configs/udmd.service`（`ExecStart=/sf/libexec/udmd/udmd_ctrl start`）→ `scripts/udmd_ctrl:start` 调 `/sf/sbin/udmd --config /sf/etc/udmd/udmd.yaml`；样板 `sf/etc/udmd/udmd.yaml`、`sf/log/udmd/{udmd,grpc}.log` 齐全。通用规律：服务名 = 二进制名 = `/sf/sbin/<svc>` |
| 2 | hci `sfvt_renderer` / `vdi_camera` 组件归属 | **渲染器：已定性（非 hci 独立模块）；摄像头：已确认（无独立进程）** | hci 侧只有 `spice-server/spice-0.15.0/server/reds.cpp:5531 renderer_names`、`display-channel.cpp:2844 create_canvas_for_surface` 这类进程内 renderer 枚举，无 `sfvt_renderer` 二进制；`vdi_camera` 由 `hci/lib/libuvcsrv`（`libredirect2.so`，`srv/uvc_srv.cpp:104`）以库形式被 qemu dlopen，日志名由宿主按 vmid 指定 |
| 3 | `/por/rcvisitor` 是否为独立服务 | **已定性：不存在** | DB/源码/KB 全量 grep `rcvisitor` 零命中；`/por/*` 是 Apache 模块 `mod_twf_cluster` 的 servlet 路由（`rclist.csp`/`conf.csp`/`udm_get_rclist.csp`） |
| 4 | debian 的 sbc1/sbc2 支持矩阵 | **已确认** | 仓库无 `SRAPSession2`/`SBCSession`/NGS 栈；`debians/adesk-spicec/spice-0.12.5/transport/srap_*` 只在 `adesk-spicec` 内作传输层，能力经 `dvc_manager.cpp:74` 的 DVC 插件承载；样板 `spicec/spicec.log` 仅有 `rctype: WORKSTATION`，无 sbc 会话 |
| 5 | mac sbc1/sbc2 协议版本 | **已确认到常量级** | sbc1：`ngs_new(NGS_VERSION=1)`（`ngs.h:21`、`NgsInstance.m:646`）+ 内嵌 `FREERDP_VERSION_FULL "1.1.0"`（`freerdp/config.h:4-8`）、`RDP_VERSION_5_PLUS 0x00080004`（`gcc.h:44`）；sbc2：走 sdx 自有线协议，版本常量 `SDXN_VERSION_MAJOR 0x0000` / `SDXN_VERSION_MINOR 0x0001`（`sdx-net/common/sdx-protocol.h:29/31`），无 RDP/NGS 版本号；分流消息 `RSEST_START_SDX_SBC = 0xF0013`（`ECRSessionProto.h:129`） |
| 6 | windows `SBCTaskBar` 代码目录；`SfShellAgent`/`SfSso` 日志归属 | **已确认** | 目录 `x86/vRemoteApp/vRemoteAppClient/SBCTaskbar`；`SfShellAgent`/`SfSso` 均**无独立日志文件**（各自 `Log.h` 只是 `sflog_helper.h` 宏封装，`InitInstance`/入口无日志初始化，宏不落盘） |
| 7 | `sdxconf` 的 xlog self_name | **已定性：无（不接 xlog）** | `sdx/xconf/xconf.cpp:1` 仅 include `ipcpp/fipc_log.h` 但全文只用 `printf`，无 `InitLoggerClient`；样板 `sdx_*.log` 的 self_name 集合为 `xhost/sdx-net/xcapture/xinput/xsound/xRemoteAppShell/xRemoteAppInit/mix264/xstarter`，无 `xconf` |
| 8 | `vdProxyAuth`/`SRAPWorker`/`RSessionClient`/`vdi_shortcut`/`adesk-ec`/`adesk-update` 日志 | **adesk-update：已确认存在；其余：仍受限（样板未覆盖）** | `adesk-update` 样板 `/var/log/adesk-update.log` ✅（50732 字节，行首 `adesk-update(pid)`，编排脚本转调 `adesk-update2`）；其余 5 项在现有样板中确无文件，保持 ⚠️ |
| 9 | KB 与样板冲突项 | **已确认（以样板为准）** | android 无 `mWiredManager.log`/`id.log`/`FactoryRest.log`（只 `logcat.txt`、`last_logcat.txt`、`logcatDump/`）；`DeviceInfo.log` 在 **aphone** 存在（`aphone/DeviceInfo.log` ✅，android8 无，原文混写已分开）；aphone 无 `EasyConn.log`/`Crash.log`/`L3VPN.log`，落 `sangfor/process/com.sangfor.vdi.client.tablet.log` + `logcat_snapshot.log`；iphone 无 `Crash.log`/`L3VPN.log`，落 `EasyConn.log`/`EasyConn.bak.log`；debian 无 `adesk-agent.log`/`adesk-common.log`，走 syslog → `system.log` ✅ |

**仍受限项（受仓库缺失限制，非结论缺失）**：`vdProxyAuth`、`SRAPWorker`、mac `RSessionClient` 的 `RSession.log`、linux `vdi_shortcut`、debian `adesk-ec.log` —— 代码锚点已在正文标注，但现有样板未采集到对应文件，需补充该场景样板日志方可 ✅ 化。

### 9.1 本轮新增章节的取证口径（§2.7.1 升级 / §2.7.2 导航栏）

| 项 | 结论级别 | 需注意的纠偏 |
|---|---|---|
| windows `SangforUD.exe` | 已确认 | 进程名来自版本资源 `SangforUpdateVDI.rc:194`（内部名 `SangforUD`）而非 .dsp 工程名；64 位 `SangforUDX64.exe`。**"循环日志"表述有误**：源码 `sflog_updater.cpp:31` 为 `SFLOG_LOOP_0`（不轮转、6MB 单文件覆盖），已改 |
| linux `vdi_bar` 日志名 | 已确认 | **不是 `vdi_bar.log`**：`src/vdi_bar/main.cpp:130` 按会话拼 `nav_bar/nav_bar.<sessid>.log`。原 §2.7/§5 记作 `vdi_bar.log` 属误记，已双处修正 |
| linux `vdi_update` 日志 | 已确认 | `ECHOME="/var/log/sangfor/vdiclient"`（`Util.hpp:24`）+ `/vdi_update.log`（`main.cpp:29-32`） |
| debian `adesk-bar` | 已确认 | syslog ident 即 `PROGRAM_NAME "adesk-bar"`（`main.cpp:18`），`openlog(ident, LOG_PID` + `LOG_NDELAY, LOG_USER)`（`adesk-common/log/logs.c:19`）；样板 `system.log` 有 46 条 `adesk-bar[pid]` 实证 |
| windows `SangforGNavBar.exe` | 已确认（日志 ⚠️） | 源码入口 `main.cpp:810 _tWinMain`；日志路径经 `SangforCore/TcmgrdWorker.h:172` 采集表确认，但**样板未采集该文件**。另注意 `sflog_cfg_client.cpp:514` 的 logname 为 `app_gnavbar`，与采集表文件名 `SangforGNavBar.log` **不一致**，实际落盘名待样板复核 |
| mac / android4·8 / aphone / iphone 导航栏 | 已定性（无独立进程） | 分别为 `RVLSession` 内 Cocoa 视图、`EasyConnect` 全屏 Activity、`floatmenu` 悬浮球、`Classes/Desktop/Toolbar`。**aphone 的 `EasyConn.log` 不存在**（属 iphone），已单列 |
| android4/8 `SangforUpdater` | 已确认（日志走 logcat） | APK 服务（`SfUpdaterService`）而非 native 独立进程；android4 样板 logcat **未命中** updater 关键字，android8 命中 |
| sbc2 任务栏（§2.5.1）支持面 | 已确认 | 仅 windows / linux / mac 三端有实现：wins `SBCTaskbar/`、linux `src/sbc_taskbar`（拉起方 `src/sbc_widget_mgr`）、macs `SbcTaskbar/`（拉起方 `SbcWidgetManager/`）。**debian 全仓 grep `sbc_taskbar`/`SbcTaskbar` 零命中**，与"当前 sbc2 仅支持 PC 客户端"一致 |
| mac `SbcTaskbar` 日志名 | 已确认为 `SbcWidgetManager.log` | **不是** `SbcTaskbar.log`：日志路径由 `SbcTaskbar/main.cpp:47` 拼成 `RVLSession_sdx_sbc_<serverId>/SbcWidgetManager.log`，与 `SbcWidgetManager` **共用**同一文件 |
| linux `sbc_taskbar` 日志名 | 已确认为 `sbc_widget_mgr_<serverId>.log` | **不是** `sbc_taskbar.log`：`SbcWidgetCommon.h:66` `SBC_WIDGET_LOG` 前缀 + serverId + `.log`，与 `sbc_widget_mgr` **共用**同一文件 |
| wins `SBCTaskBar.log` logger 名 | 已确认（大小写不一致） | 采集到的文件名是 `SBCTaskBar.log`（大写 T/B），源码 logname 亦为 `SBCTaskBar`（`sflog_cfg_client.cpp:270`）；但**可执行文件名**是 `SBCTaskbar.exe`（小写 b，`Language.cpp:277`、`module.properties:62`）——三者大小写不同，检索时需注意 |