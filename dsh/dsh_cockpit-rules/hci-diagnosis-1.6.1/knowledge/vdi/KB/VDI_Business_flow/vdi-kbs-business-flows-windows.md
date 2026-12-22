# Windows PC 客户端（windows）

> **端名**：`windows`｜**代码根**：`wins/`（主工程 `wins/x86/SangforCSClient`）
> **本册定位**：以 **windows 终端为落点**，逐项梳理该端**支持**的业务在本端的实现流程。节点统一写成 `windows::<模块> <操作>`；链路上非本端的跳转节点带 **`▶`** 标记，格式仍为 `<端名>::<模块> <操作>`，便于看清"这一步不在本端、该去哪台机器查"。
> **证据分级**：`[READ]` 直接读源码/日志确认；`[KB]` 仅知识库或 KB 文档支撑；`[INFER]` 依据命名与调用关系推断。无证据处直写 `[待确认]`。
> **历史案例**：来自 LightRAG（http://10.70.87.151:8025）检索，每条给出案例号，可回溯原始问题单。
> **关联文档**：`vdi-kbs-business-flows.md`（全平台总册）、`vdi-kbs-process.md`（进程清单）、`vdi-kbs-workflow-windows.md`（windows 链路速查）。

---

## 一、终端描述

windows 端是 aDesk 的 PC 胖终端形态之一：用户在自己或单位配发的 Windows 电脑上安装 VDI 客户端（`C:\Program Files (x86)\Sangfor\VDI\`），客户端以**本地 MFC 原生窗口**完成登录、资源展示与会话承载。**客户端装在通用 Windows 上、与系统共存**，不是整机镜像；因此本端必须处理与系统其它软件的共存（端口占用、提权、`%appdata%` 配置残留）。

三个与本端强相关的结构特征，是排障时最常踩坑的地方：

第一，**windows 把"登录界面"与"会话"放在同一个进程族里**。`SangforCSClient.exe` 既是登录窗口，也是会话管理器与 IPC 中枢；会话进程（`RVLSession.exe` / `SBCSession.exe` / `SRAPSession2.exe` / `SfRemoteAppSession.exe`）是它 `CreateProcess` 出来的**独立进程**，因此会话崩溃不会带走主进程，但主进程退出会清理全部会话（`CleanRemoteAppEnvironment`，`SangforCSClient.cpp:327-334`）[READ]。

第二，**资源类型的判定依据是配置里的服务名字符串，不是常量**。`StartSession` 先调 `GetAppType(nResId)` 在 `s_appInfo` 里按 `szSvc` 匹配：`WORKSTATION` → 工作站，`VIRTUALDESK` → 虚拟桌面，`SHAREDESK` → 共享桌面，`remoteapp` → 远程应用；再用 `IsSpiceProto` 判 `WorkStation || VirtualDesktop` 走 SPICE（`rapp_client_common.cpp:3971-4041`、`rapp_client_common.h:62-68`）[READ]。这解释了为什么"同一份资源在 VDC 上改类型后客户端行为变了"——客户端是拿字符串重新分流的。

第三，**浏览器/外部程序联动走的是 `vECAgent.exe`，端口不是固定的 31113**。vECAgent 在 `127.0.0.1` 上监听，端口从 `53430` 起、步长 `11`、共 7 个候选，逐个探测可用性，全占用才回退到随机端口（`ECAgent/utils.cpp:53-140`）[READ]；样板日志实测为 `53430`（`ecagent.log` `{web_agent::threadProc:103} listen : 53430`）。**本端端口是动态的，按固定端口号排查必然找不到——先从日志或 `netstat` 拿真实端口。**

---

## 终端关键进程列表

> **本节只列 windows 终端侧（跑在用户电脑上）的进程**。虚拟机内的 `RVLAgent`/`VDAgent`/`VDGina`/`SRAPDiskService`、应用服务器上的 `sdxhost`/`xapp`、宿主层的 `spice-server` 都**不在本表**，查它们请到对应端文档。

| 名称 | 二进制 | 类型 | 日志 | 职责 |
| --- | --- | --- | --- | --- |
| 终端Agent | `vECAgent.exe` | 用户态进程 | `ecagent.log` | 浏览器 / VDI 客户端 / aTrust 通信的本地 HTTPS 桥。**VDI5.9.8 之前** |
| 终端Agent | `sdxc_agent.exe` | 用户态进程 | `sdxc_agent*.log` | 浏览器 / VDI 客户端 / aTrust 通信的本地 HTTPS 桥，**VDI5.9.8+** |
| vdi客户端 | `SangforCSClient.exe` | 用户态进程 | `csclient.log` | 登录、资源列表、会话生命周期、注销。**VDI5.9.8 之前版本** |
| vdi客户端 | `sdxc_client.exe` | 用户态进程 | `sdxc_client*.log` | 登录、资源列表、会话生命周期、注销。**VDI5.9.8 及之后版本** |
| 虚拟机会话进程 | `RVLSession.exe` | 用户态进程 | `rvlsession_<ResId>.log` | 虚拟桌面通道连接、图像解码、渲染、音频、录音等功能实现 |
| sbc1应用会话 | `SRAPSession2.exe` | 用户态进程 | `srap_session.log` | sbc1 远程应用的通道连接、图像解码、渲染、音频、录音等功能实现 |
| sbc2应用会话 | `SBCSession.exe` | 用户态进程 | `SBCSession_<serverId>.log` | sbc2 远程应用的通道连接、图像解码、渲染、音频、录音等功能实现 |
| pc工作站会话进程 | `RVLSession.exe` | 用户态进程 | `rvlsession_<ResId>.log` | pc 工作站的通道连接、图像解码、渲染、音频、录音等功能实现 |
| 客户端更新进程 | `SangforUD.exe` | 用户态进程 | `SangforUpdate.log` | 客户端自更新：拉 `WindowsModule.xml`、比对组件版本、下载安装 |

> **同角色多版本并存**：终端 Agent 与 vdi 客户端各有两代实现，**按 VDI 版本用其一**——5.9.8 之前是 `vECAgent.exe` + `SangforCSClient.exe`，5.9.8 及之后改为 `sdxc_agent.exe` + `sdxc_client.exe`。**排障先确认版本，别在 5.9.8+ 的机器上找 `csclient.log`。**（`sdxc_client` 的日志名取自进程名，见 `sdxc/sdxc-log/src/vdilog_spdlog.cpp:124`）[READ]

> **`RVLSession.exe` 出现两行不是重复**：虚拟桌面与 pc 工作站共用同一个会话二进制与同一条 SPICE 通道栈，差别只在资源类型（`ResId`）。**看到两个 `rvlsession_<ResId>.log` 说明同时开了两类资源**，按 `ResId` 区分即可。

### 2.1 角色总览与启动关系

| 角色组 | 进程 | 谁拉起它 | 缺失时的表象 |
|---|---|---|---|
| ① 终端 Agent（外部唤醒入口） | `vECAgent.exe`（≤5.9.6R1） / `sdxc_agent.exe`（5.9.8+） | 开机自启（服务/自启动项） | 浏览器/aTrust 点 VDI **无任何反应** |
| ② VDI 客户端（主进程 / IPC 中枢） | `SangforCSClient.exe`（≤5.9.6R1） / `sdxc_client.exe`（5.9.8+） | ① 或 用户双击 | 无登录界面、无资源页 |
| ③ 虚拟桌面会话进程 | `RVLSession.exe` | ② → `SfRemoteAppClient` | 点了独享桌面**没有任何窗口** |
| ④ sbc1 / sbc2 会话进程 | `SRAPSession2.exe` / `SRAPSession.exe` / `SBCSession.exe` / `SfRemoteAppSession.exe` | ② → `SfRemoteAppClient` | 远程应用点了没窗口 |
| ⑤ 会话内配套 | `SfRemoteAppClient.exe`、`SangforGNavBar.exe`、`SBCTaskbar.exe`、`SangforServiceClient.exe` | ② 或会话进程 | 有窗口但**无导航条/无任务栏按钮/无本地外设** |
| ⑥ 终端后台服务 | `SangforPromoteService.exe`、`SangforUD.exe` | 系统服务 / ② | 提权动作失败、更新不生效 |

### 2.1 角色总览与启动关系

| 角色组 | 进程 | 谁拉起它 | 缺失时的表象 |
|---|---|---|---|
| ① 终端 Agent（外部唤醒入口） | `vECAgent.exe` | 开机自启（服务/自启动项） | 浏览器/aTrust 点 VDI **无任何反应** |
| ② VDI 客户端（主进程 / IPC 中枢） | `SangforCSClient.exe` | ① 或 用户双击 | 无登录界面、无资源页 |
| ③ 虚拟桌面会话进程 | `RVLSession.exe` | ② → `SfRemoteAppClient` | 点了独享桌面**没有任何窗口** |
| ④ sbc1 / sbc2 会话进程 | `SRAPSession2.exe` / `SRAPSession.exe` / `SBCSession.exe` / `SfRemoteAppSession.exe` | ② → `SfRemoteAppClient` | 远程应用点了没窗口 |
| ⑤ 会话内配套 | `SfRemoteAppClient.exe`、`SangforGNavBar.exe`、`SBCTaskbar.exe`、`SangforServiceClient.exe` | ② 或会话进程 | 有窗口但**无导航条/无任务栏按钮/无本地外设** |
| ⑥ 终端后台服务 | `SangforPromoteService.exe`、`SangforUD.exe` | 系统服务 / ② | 提权动作失败、更新不生效 |

```mermaid
graph LR
    EXT[浏览器 / aTrust / 第三方程序] --> A1[vECAgent.exe]
    A1 --> A2[SangforCSClient.exe]
    USER[用户双击] --> A2
    A2 --> RAC[SfRemoteAppClient.exe]
    RAC --> S1[RVLSession.exe<br/>SPICE 虚拟桌面]
    RAC --> S2[SRAPSession2.exe / SRAPSession.exe<br/>sbc1 NGS2 / NGS1]
    RAC --> S3[SBCSession.exe<br/>sbc2 SDX]
    RAC --> S4[SfRemoteAppSession.exe<br/>老 RDP]
    S1 --> NB[SangforGNavBar.exe]
    S3 --> TB[SBCTaskbar.exe]
    S1 --> SVC[SangforServiceClient.exe]
    A2 --> PRM[SangforPromoteService.exe]
    A2 --> UPD[SangforUD.exe]
```

### 2.2 ① 终端 Agent —— `vECAgent.exe`

| 项 | 内容 |
|---|---|
| 二进制 | `vECAgent.exe`（`wins/x86/ECAgent`，`module_build_bin = vECAgent.exe`）[READ] |
| 日志 | `ecagent.log` |
| 职责 | 本地 HTTPS Agent。监听 `127.0.0.1`，承接浏览器 / aTrust / 外部程序的 `op=` 调用，校验 token 后**拉起 `SangforCSClient.exe`**。窗口探测、服务地址配置也经它下发 |
| 监听端口 | **不固定**：`53430` 起、步长 `11`、7 个候选逐个探测，全占用回退随机口（`ECAgent/utils.cpp:53-140`）[READ]；样板实测 `53430` |
| 关键命令行 | 只有**远程应用快捷方式**带参数启动：`SangforCSClient.exe lnkstart resid=<资源ID>`（`SBCQuickStart.h:32-37`：`STR_QUICK_START_CMD=L"lnkstart"`、`STR_QUICK_START_PARAM=L"resid="`、必须是 3 个参数、`argv[1]` 为命令、`argv[2]` 为 `resid=`），命中后**跳过登录界面**直接 `StartRemoteApp`（`SBCQuickStart.cpp:587-608`）。**普通启动无参数。** [READ] |
| 常见故障 | 端口被占导致外部唤醒失败；COM 注册损坏（日志 `CLSIDFromProgID(...) failed`）；判断主客户端"还活着"而实际已无 VDC 连接（案例 Q2026010500785） |

### 2.3 ② VDI 客户端主进程 —— `SangforCSClient.exe`

| 项 | 内容 |
|---|---|
| 二进制 | `SangforCSClient.exe`（`wins/x86/SangforCSClient`，`module = SangforCSClient`）[READ] |
| 日志 | `csclient.log`（主）、`app_client.log` 由 `SfRemoteAppClient` 落 |
| 职责 | **唯一的主进程**：本地 MFC 登录窗口（`LoginDlg`/`PreLoginDlg`）、资源页（`SangforCSClientDlg`）、认证（`SangforCore/Auth.cpp`）、选路（`SangforCore/MLines.cpp`）、tcmgr / timequery 长连接、会话管理与登出清理 |
| 内置线程 | `TcmgrdWorker`（策略长连接）、`TimeQuery`（校时/在线/网络上报）、`TCPLineDetectedMain`（选路探测） |
| 常见故障 | 会话进程杀不干净（`CleanRemoteAppEnvironment`）、注销卡在 `OnLogoutClear`、认证方式弹窗与 VDC 不符 |

### 2.4 ③ 虚拟桌面会话进程 —— `RVLSession.exe`

| 项 | 内容 |
|---|---|
| 二进制 | `RVLSession.exe`（`wins/x86/vRemoteApp/vRemoteAppClient/SfSpiceSession`；注意该工程 `module = redc`，产物名才是 `RVLSession.exe`）[READ] |
| 日志 | `rvlsession_<sessid>.log`，**按会话独立成文件** |
| 协议 | SPICE（对端 `qemu::spice-server`） |
| 承载资源 | `WORKSTATION`（工作站）、`VIRTUALDESK`（虚拟桌面）——即 `IsSpiceProto()` 为真者 |
| 命令行 | `"RVLSession.exe" <session_id> <appType> "<resName>" <nInitResId> "<user>"`（位置参数，5 个）[READ] |
| 生命周期 | 由 `SfRemoteAppClient::StartSession` 以 `CREATE_SUSPENDED` 创建后 Resume；主进程注销时被 `CleanRemoteAppEnvironment` 结束 |
| 常见故障 | 黑屏（`vddisplay` 死锁/未保活）、重连后停在最后一帧、双屏拖拽闪退 |

### 2.5 ④ sbc1 / sbc2 会话进程（四个二进制，**不要混用**）

> 这是本端最容易搞错的一组。先记住两个**一一对应**关系：**`SBCSession.exe` 是 sbc2 会话进程**（SDX 协议），**`SRAPSession2.exe` 是 sbc1 会话进程**（NGS2 协议）。剩下两个 `SRAPSession.exe`、`SfRemoteAppSession.exe` 都是 sbc1 的**历史版本**，只在老版本环境里出现。
>
> 判定依据是 `conf.csp` 返回的 `dwUseSDX` / `bEnableSrap` / `bUseNgs2`，不是应用名字（`SfRemoteAppClient.cpp:4236-4280`）[READ]。

| 二进制 | **归属** | 协议 | 对端服务端 | 日志文件 | 命令行（位置参数个数） |
|---|---|---|---|---|---|
| `SBCSession.exe` | **sbc2 会话进程** | **SDX** | `sbc2应用服务端`（`sdxhost`） | `SBCSession_<id>.log` | 9 个：`session_id appType resName resId user serverId antiScreenshotV2 port bMapLocalIme` |
| `SRAPSession2.exe` | **sbc1 会话进程** | **NGS2** | `sbc1应用服务端`（`SRAPWorker`） | 会话侧未单独落文件，排查看 `sbc1应用服务端` 的 `SRAP/0_SRAPSrv.exe_<pid>_<ts>.log` | 3 个：`session_id appType resName` |
| `SRAPSession.exe` | sbc1 会话进程 | NGS1（老版本 sbc1） | `sbc1应用服务端` | `srap_session.log`（与 `SRAPSession2` 共用配置，见 `sflog_cfg_client.cpp:251` 注释 `SRAPSession.exe ;SRAPSession2.exe`） | 3 个 |
| `SfRemoteAppSession.exe` | sbc1 会话进程（最老） | 老 RDP | `sbc1应用服务端`（客户机 RDP 服务） | `app_session.log`（`sflog_cfg_client.cpp:239` 前缀 `"app_session"`，宏 `_SFLOG_CS_APPSESSION_`） | 3 个 |

补充说明：

- `SRAPSession2.exe` 与 `SRAPSession.exe` 来自**同一个工程** `SRAPSession`（`ngs2_module_build = Release-ngs2|Win32`、`ngs2_module_build_bin = SRAPSession2.exe`）[READ]——是同一套代码的两个编译配置，不是两个独立代码库。
- `SBCSession.exe` 的工程目录名是 `vRemoteAppClient/SBCSession`，但 `module_dsp = windows/redc.vcxproj`，与 `RVLSession` 同属 `redc` 代码系[READ]。
- **SDX 会话端口**：`12000 + (已开应用数-1) × 5`（`SBCSESSION_DOWN_PORT` / `SBCSESSION_PORT_FAULT_TOLERANT`）[READ]，每个远程应用占一个端口，避免 tcptable 残留占用。

### 2.6 ⑤ 会话内配套进程

| 二进制 | 日志 | 职责 |
| --- | --- | --- |
| `SfRemoteAppClient.exe` | `app_client.log` | 远程应用壳与**会话分发器**：`StartSession` 按资源类型拉起 ③/④；管理应用窗口与任务栏 |
| `SangforGNavBar.exe` | `SangforGNavBar.log` | **虚拟桌面会话**的导航条：弹菜单、网络等级、锁屏、关机。走窗口消息 `WM_NAVBAR_NOTIFY` |
| `SBCTaskbar.exe` | `SBCTaskBar.log` | **sbc2 远程应用**的任务栏融合：把远端应用窗口映射为本地任务栏按钮。入参 `server_port` + `owner_id`，每窗口一个实例 |
| `SangforServiceClient.exe` | `client_srv.log` | 会话内本地服务：外设、打印作业接收、`[DPI]` 屏幕枚举 |

> 三者的共同点：**不是会话本身**，而是会话的"外壳与本地配套"。所以"窗口出来了但没导航条""能看画面但打印不动"这类问题要查这一组，而不是查 `RVLSession`/`SBCSession`。

### 2.7 ⑥ 终端后台服务与驱动

| 名称 | 类型 | 日志 | 职责 |
| --- | --- | --- | --- |
| `SangforPromoteService.exe` | 系统服务 | `SangforPromoteService.log` | **高权限**服务，为 `SangforPromote.exe` 提供提权能力 |
| `SangforPromote.exe` | 用户态进程 | `SangforPromote.log` | 普通权限侧，向 Service 发起提权请求（配对的一对） |
| `SangforUD.exe` | 用户态进程 | `SangforUpdate.log` | 客户端自更新：拉 `WindowsModule.xml`、比对组件版本、下载安装 |
| `SfUsbRedirector.exe` | 用户态进程 | `lib_usbcam.log` / usb 日志 | USB / 摄像头重定向终端侧 |
| `SfVirtualBus`（`busenum`） | **内核驱动** | `KernelFileLog` | USB 虚拟总线驱动，为 UVC/USB 设备提供虚拟挂载点 |
| `SfSsoXP.dll`（含 GINA 钩子 + 凭据提供者） | **DLL，非进程** | `SfSso*.log` | 单点登录：登录界面钩子与凭据采集；注入 guest 后由 `虚拟机服务端::SSOCredentialFilter` 落地 |
| `SangforCourseManager.exe` | 用户态进程 | 课程管理日志 | 教学课表管理，单实例互斥 + 事件唤醒。**注意：这是虚拟机内教学组件在本机安装的副本，不承担终端切课职责**（见 §3.29） |

> **三个易错点**：① 更新进程叫 `SangforUD.exe`，不是 `SangforUpdate.exe`——日志文件名仍是 `SangforUpdate.log`，很容易看错；② `SfVirtualBus` 是驱动不是进程，`tasklist` 里找不到；③ `SfSso` 是 DLL 不是进程，且**它在 guest 侧才真正干活**，终端侧只负责采集与钩子。

---

## 三、终端关键业务流程

### 3.0 业务总览表

本册只收 **windows 端支持**的业务（**45 项**，按 62 项索引 2026-10 更新口径统计），编号与总册 §0.2 索引表**逐条对齐**，便于双向查找；不支持的项在 §3.29 单列原因与证据，不写流程。

> 注：总册共 62 项，其中 #59–#62 是 VDC 自身业务（与终端无关），#45/#48/#53 本端均不在其列。

| # | 业务 | 章节 | 本端一句话流程 |
|---|---|---|---|
| 1 | 选路连接 | §3.1 | TCP 直连探测各线路 → 选最优 VDC |
| 2 | 用户名认证 | §3.2 | `login_auth.csp` → twfid |
| 3 | 证书认证 | §3.3 | 本地证书 + `login_cert.csp` |
| 4 | tcmgr 长连接 | §3.4 | 策略下发长连接 |
| 5 | timequery 长连接 | §3.5 | 校时 + 在线状态 + twfid 切换 |
| 6 | 资源请求 | §3.6 | `/por/rclist.csp` |
| 7 | 资源配置请求 | §3.7 | `/por/conf.csp` 取会话参数 |
| 8 | 会话进程分发（非业务项，解释 #9/#15/#36 分流的机制） | §3.8 | 按 `szSvc` + 三个布尔值四路分流 |
| 8–14 | sbc1 远程应用（连接/重连/input/显示/水印/放音/录音） | §3.9 | `SRAPSession2.exe`（sbc1 / NGS2） |
| 15 | 虚拟桌面通道连接 | §3.10 | `RVLSession.exe` SPICE 握手 |
| 16–17 | 虚拟桌面 input / 显示 | §3.11 | SPICE INPUTS / 显示流解码渲染 |
| 18 | 虚拟桌面水印 | §3.12 | 终端侧水印叠加 |
| 19–20 | 虚拟桌面放音 / 录音 | §3.13 | PLAYBACK / RECORD 通道 |
| 21 | 虚拟桌面剪贴板映射 | §3.14 | 剪贴板通道双向同步 |
| 22 | 虚拟桌面重连 | §3.15 | 断线重连与"停在最后一帧" |
| 23 | 虚拟桌面分辨率同步 | §3.16 | 窗口尺寸 / DPI → 虚拟机调整 |
| 24–25 | SGAX / SGAX2 | §3.17 | 3D 重定向；`VDDisplay`→`qxl`→qemu display 通道（索引 #24/#25 **都含 windows**） |
| 26 | 虚拟桌面虚拟打印 | §3.18 | 打印重定向 |
| 31 | 虚拟桌面 USB 映射 | §3.19 | `SfUsbRedirector` → 虚拟机服务端 |
| 32 | 虚拟桌面高拍仪 | §3.20 | UVC 重定向 |
| 34 | 虚拟桌面触摸屏 | §3.21 | 触摸事件映射（方案 B 走 USB） |
| 35 | 虚拟桌面磁盘映射 | §3.22 | `SRAPDiskNP` → `SRAPDiskService`（**仅 windows**） |
| 36–44 | sbc2 远程应用（连接/input/显示/水印/放音/录音/会话管理/upm/重连） | §3.23 | `SBCSession.exe`（sbc2 / SDX） |
| 46 | 浏览器联动登录 | §3.24 | `vECAgent` `53430+11n` → 拉起主客户端 |
| 47 | aTrust 联动登录 | §3.24 | `CAuthAtrust` 外部认证 |
| 49 | 内嵌套登录 | §3.25 | 免密保活嵌套（**索引 #49 支持全部端、外层仅转发**；本节记 windows 作为外层的实现，其余端对应函数见总册 §1.8.2 对照表） |
| 51 | 虚拟桌面单点登录 | §3.26 | **本端只采集并上送**凭据（`SfSso`） |
| 52 | 客户端升级更新 | §3.27 | `SangforUD.exe` 拉 `WindowsModule.xml` |
| 55–57 | 关机 / 重启 / 还原快照 | §3.27 | 客户端指令 → VDC → VMP |
| 58 | 客户端主题更新 | §3.27 | 主题包 MD5 比对，**本端无需重启** |
| — | 关闭会话、注销、退出 | §3.28 | 会话清理与 `CleanRemoteAppEnvironment` |

> **#50 UPM / #54 agent 升级不在本端支持面**：按 62 项索引，这两项属**虚拟机侧业务**（支持端列为"虚拟机侧业务"，不属于任何终端），本端只在其流程中显示结果或触发。故不列入上表，详见 winAgent 分册。

---


### 3.1 选路连接（client-line）

#### 3.1.1 业务数据流

**本端实现要点**：windows 的选路是**纯 TCP 直连探测**，不下载任何页面。`TCPLineDetectedMain` 线程按固定间隔循环，每轮把所有候选线路的 `ip:port` 各建一个非阻塞 socket，用 `select` 的**写集合**一次性判断哪些线路 `connect` 成功，返回第一个可写线路（`MLines.cpp:388-470`、`679-790`）[READ]。

```
windows::SangforCSClient 读取 ▶ vdc::config_servlet 下发的多线路列表（`g_ulLineIP[]` / `g_ulPort[]`）
   │
   ▼
windows::SangforCore/MLines TCPLineDetectedMain 循环探测（间隔 g_dwTcpDetectIntervalMillSec）
   │
   ├─ 对每条线路建非阻塞 socket，FD_SET 写集合
   ▼
windows::SangforCore/MLines GetAvailableLine 用 select 判可写（超时 g_dwDiscConnSec）
   │
   ├─ 超时 → 记录 "Try to connect %u address, But all of them are timeout"
   ▼
windows::SangforCore/MLines 选中首个可写线路，写 g_ulCurrentTCPLineIP / g_ulCurrentPort
   │
   ▼
windows::SangforCore/MLines IsTimeQueryThreadExit 判断 TimeQuery 存活，决定是否继续探测
   │
   ▼
 ▶ vdc::mod_twf_cluster 接受该线路的接入连接
```

**关键判定**：`GetAvailableLine` 开头先 `OpenMutex(SVPN_SSLUSR_LOGIN)`，**拿不到登录互斥体就直接返回 0**——即本线程只在"已登录"后才有意义（`MLines.cpp:391-398`）[READ]。因此登录前的连通性判断发生在别处（预认证阶段），不要把"选路线程没跑"当成故障。

**本端特征**：选路走**多路并行探测 + `select` 写集合**，日志前缀固定为 `[CSCM] [MLines]`。**这是本端选路日志唯一的入口，按 `MLines` 过滤即可看到全部候选线路的探测过程。**

> **链路**：windows::SangforCSClient 取多线路列表 -> windows::SangforCore/MLines TCPLineDetectedMain 并行探测 -> windows::SangforCore/MLines GetAvailableLine select 判可写 -> windows::SangforCSClient 使用选中线路

#### 3.1.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `csclient.log` | `[CSCM] [MLines] [Info] TCPLineDetectedMain Works` | 探测线程已启动 |
| `csclient.log` | `[CSCM] [MLines] [GetAvailableLine] [Info] Current Lines = %u` | 本轮实际建成的 socket 数 |
| `csclient.log` | `MLines Try to use Port=%u to connect %s:%u` | 正在尝试某条线路（含本地端口、目标 IP、目标端口） |
| `csclient.log` | `[GetAvailableLine] [Error] Try to connect %u address, But all of them are timeout` | **全部线路超时**，选路失败 |

#### 3.1.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2024061900909 | 客户端登录获取服务端配置失败，但网页登录正常 | VDC 映射的外网端口被其它业务占用 | 修改外网映射端口后恢复 |
| Q2025121700019 | 所有客户端无法登录 | 客户侧网络环境问题，终端与 VDC 不通 | 调优网络处理（如重启分发器） |
| Q2026041400266 | 客户端接入资源界面报错 | 网络限制 | 放通网络 |
| Q2024061702880 | 认证失败 | 22 端口不通 | 关闭防火墙 |

#### 3.1.4 排障指南

1. 先确认是**全部线路超时**还是"选中了一条不可用的线路"。前者看 `all of them are timeout`，后者看 `Try to use Port=` 之后无后续。
2. 全部超时时，从终端上对每条线路的 `ip:port` 做 `telnet`/`Test-NetConnection` 验证。windows 客户端**不做 ICMP 探测**，所以"能 ping 通但选路失败"是正常现象，必须验 TCP。
3. 端口被占用类问题（案例 Q2024061900909）的特征是**网页能登录、客户端不能**——因为网页走的是 VDC 的 Web 端口，客户端走的是另一条映射端口。
4. 选路线程本身要"已登录"才工作，未登录状态下看不到 `TCPLineDetectedMain Works` 属正常。

---

### 3.2 用户名认证（client-userauth）

#### 3.2.1 业务数据流

**本端实现要点**：认证在 `SangforCore/Auth.cpp`，按 VDC 预认证返回支持的认证方式弹出对应对话框（`AuthPwdDlg` / `AuthSmsDlg` / `AuthTokenDlg` / `AuthTOTPDlg` / `AuthUsbKeyDlg` / `AuthCertDlg` / `AuthHIDDlg`），认证成功拿到 `twfid` 与会话 Cookie，后续所有 `/por/*.csp` 都带这个凭据（`wins/x86/SangforCSClient/Auth*.cpp`、`SangforCore/Auth.cpp`）[READ]。

```
windows::SangforCSClient 预认证：拉取 ▶ vdc::login_auth_servlet 支持的认证方式列表
   │
   ▼
 ▶ windows::SangforCSClient 按方式创建对话框（AuthPwdDlg / AuthSmsDlg / AuthTOTPDlg…）
   │
   ▼
windows::SangforCore/Auth PswAuthLogin 提交用户名密码
   │
   ▼
 ▶ vdc::mod_twf_cluster /por/login_auth.csp 校验并签发 twfid
   │
   ▼
windows::SangforCore/Auth 保存 twfid + Cookie 到本地登录态
   │
   ▼
windows::SangforCSClient 进入资源页（SangforCSClientDlg）
```

**关键判定**：认证方式不是客户端硬编码决定的，而是**先问 VDC**。所以"同一客户端在不同 VDC 上弹出的认证界面不同"是设计行为，不是版本问题。

> **链路**：windows::SangforCSClient 取认证方式 -> windows::SangforCore/Auth PswAuthLogin 提交 -> vdc::mod_twf_cluster login_auth.csp 签发 twfid -> windows::SangforCore/Auth 保存登录态

#### 3.2.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `csclient.log` | `login_auth` / `PswAuthLogin` | 密码认证请求与结果 |
| `csclient.log` | `twfid` | 凭据签发落库 |
| `csclient.log` | `[Logout] ProcessLogoutRequest()` | 反向确认当前登录态存在 |

#### 3.2.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2024081601002 | 登录云桌面提示"操作失败，可能服务器太忙" | VDC 上该用户的认证未启用（5.5.6R1 之前版本特性） | 编辑用户并重新保存，重新触发用户认证信息 |
| 11682 | 登录失败，提示"请使用 IE 内核浏览器" | VDC 端点安全策略勾选了"启用登录前检查（不通过则不允许登录）" | 取消勾选该策略 |
| 2025082300009 | 用域名登录时拿不到 Cookie，短信验证码获取失败 | 登录时用的是 IP，改用域名后 Cookie 域名不匹配 | 获取验证码时同样使用 IP 访问 VDC |
| Q2025111000933 | 单个用户登录失败，多次重试可成功 | 与回调机制有关 | 研发出补丁包修复 |

#### 3.2.4 排障指南

1. 先分清"认证被拒"与"认证通过但后续失败"。前者日志停在认证请求；后者会继续出现 `rclist` / `conf.csp` 请求。
2. `请使用 IE 内核浏览器` 这类文案**不是浏览器问题**，而是 VDC 的登录前检查策略拦截（案例 11682），在 windows 客户端上同样会出现。
3. 域名/IP 混用导致 Cookie 失效（案例 2025082300009）的判定方法：比对认证请求 URL 的 host 与后续 `rclist` 请求的 host 是否一致。
4. 用户认证未启用（案例 Q2024081601002）在 VDC 侧表现为该用户"认证开关未打开"，客户端侧无异常日志，需要到 VDC 控制台核对。

---

### 3.3 证书认证（client-certauth）

#### 3.3.1 业务数据流

**本端实现要点**：证书认证走 `AuthCertDlg` + `SangforCore/Auth.cpp` 的证书分支，凭据来源可以是本地证书存储、USB Key（`AuthUsbKeyDlg`）或 HID 设备（`AuthHIDDlg`）。与用户名认证共用同一套 `twfid` 签发流程，差异只在凭据类型（`AuthCertDlg.cpp`、`AuthUsbKeyDlg.cpp`、`AuthHIDDlg.cpp`）[READ]。

```
windows::SangforCSClient/AuthCertDlg 选择本地证书（或 AuthUsbKeyDlg / AuthHIDDlg）
   │
   ▼
windows::SangforCore/Auth 用证书私钥签名认证请求
   │
   ▼
 ▶ vdc::mod_twf_cluster /por/login_cert.csp 校验证书链并签发 twfid
   │
   ▼
windows::SangforCore/Auth 保存登录态
```

**关键判定**：证书认证与密码认证**共用 twfid 之后的全部链路**，所以证书认证成功后若资源取不到，问题不在证书环节，直接查 §3.6/§3.7。

> **链路**：windows::SangforCSClient/AuthCertDlg 选证书 -> windows::SangforCore/Auth 签名 -> vdc::mod_twf_cluster login_cert.csp 校验 -> windows::SangforCore/Auth 保存登录态

#### 3.3.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `csclient.log` | `AUTH_CERT` | 走证书分支 |
| `csclient.log` | `cert` / `Cert` | 证书选择与校验过程 |

#### 3.3.3 历史案例

暂无针对 windows 证书认证的独立案例。可复用 §3.2 的认证类案例判定逻辑（认证被拒 vs 认证通过后失败）。

#### 3.3.4 排障指南

1. 证书认证失败先排除**证书本身**：有效期、是否被 VDC 信任、私钥是否可访问。
2. windows 上证书私钥访问受权限控制；`SangforPromote.exe` 提权代理异常时可能拿不到私钥（提权链路见 §3.27）。
3. 若使用 USB Key，先确认 Key 被系统识别，再查 §3.19 的 USB 重定向（USB Key 不走重定向，但驱动冲突会同时影响两者）。

---

### 3.4 tcmgr 长连接（client-tcmgr）

#### 3.4.1 业务数据流

**本端实现要点**：tcmgr 是**策略下发与指令通道**，由 `SangforCSClient` 内的 `TcmgrdWorker` 维持长连接。它与 timequery 分工明确：tcmgr 收"要你做什么"（策略变更、切课、关机指令），timequery 负责"你是不是还活着"与校时（`csclient.log` 中 `TcmgrdWorker` 数百处）[READ]。

```
windows::SangforCSClient 登录成功后启动 TcmgrdWorker 线程
   │
   ▼
windows::TcmgrdWorker 与 ▶ vdc::tcmgrd 建立长连接（TLS）
   │
   ▼
 ▶ vdc::tcmgrd 下发策略/指令
   │
   ▼
windows::TcmgrdWorker 解析指令并按类型分发（策略刷新 / 资源控制 / 电源类指令）
   │
   ├─ 需重建资源 → 通知 SangforCSClient 刷新资源页
   └─ 需重连     → 通知会话进程
```

**关键判定**：tcmgr 断开**不会立刻导致会话中断**，但会导致策略不再更新——典型表现是"VDC 改了策略，客户端长时间不生效，重新登录后立刻生效"。这是区分 tcmgr 断连与会话故障的关键信号。

> **链路**：windows::SangforCSClient 启动 TcmgrdWorker -> windows::TcmgrdWorker 建 TLS 长连接 -> vdc::tcmgrd 下发指令 -> windows::TcmgrdWorker 分发处理

#### 3.4.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `csclient.log` | `TcmgrdWorker` | 长连接工作线程的收发与心跳 |
| `csclient.log` | `tcmgr` | 连接建立/断开 |

#### 3.4.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2025111201375 | 资源接入/会话协商异常，影响登录 | VDC 与 VMP/HCI 及分发器之间 SSH 免密互信失效 | 重启恢复并重新校验免密配置 |

> 该案例根因在 VDC 侧互信，但**客户端表现是经 tcmgr 下发异常**，因此归入本节。

#### 3.4.4 排障指南

1. 判定标准：策略改动后长时间不生效 + 重新登录立刻生效 = tcmgr 断连。
2. tcmgr 断连时先查网络长连接是否被中间设备（防火墙/代理）按空闲超时切断。
3. VDC 侧互信问题（案例 Q2025111201375）会同时影响多用户，特征是**大面积**而非单点。

---

### 3.5 timequery 长连接（client-timequery）

#### 3.5.1 业务数据流

**本端实现要点**：timequery 是**校时 + 在线状态 + twfid 切换 + 系统通知 + 网络质量上报**的复合通道，在 `SangforCore/TimeQuery.cpp`。它与选路线程强耦合：`TCPLineDetectedMain` 每轮都检查 `IsTimeQueryThreadExit()`，timequery 退出则选路线程也停止（`MLines.cpp:418/448`）[READ]。

```
windows::SangforCSClient 登录后启动 TimeQuery 线程
   │
   ▼
windows::SangforCore/TimeQuery 与 ▶ vdc::tcmgrd 建 TLS 长 TCP
   │
   ├─ 校时：接收 ▶ vdc::tcmgrd 时间并校正本地（避免证书/票据时间偏差）
   ├─ 在线状态：周期性上报，▶ vdc::tcmgrd 据此判断终端在线
   ├─ 系统通知：接收广播类消息
   ├─ twfid 切换：凭据轮换
   └─ 网络上报：上报本端网络质量
   │
   ▼
 ▶ vdc::mod_twf_cluster（时间与在线状态服务）
   │
   ▼
windows::SangforCore/MLines TCPLineDetectedMain 读取 TimeQuery 存活状态决定是否继续探测
```

**关键判定**：**timequery 是选路的"心跳依赖"**。timequery 挂了不仅校时失败，选路线程也会停，表现为"网络切换后选路不更新"。这条依赖关系是本端特有的排障要点。

> **链路**：windows::SangforCSClient 启动 TimeQuery -> windows::SangforCore/TimeQuery 建 TLS 长 TCP -> vdc::mod_twf_cluster 校时/在线状态 -> windows::SangforCore/MLines 依赖其存活

#### 3.5.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `csclient.log` | `TimeQuery` / `TimeQry` / `timequery` | 连接、校时、上报全过程 |

#### 3.5.3 历史案例

暂无 windows 端 timequery 专有案例。相关表现可参考 §3.1 的网络类案例。

#### 3.5.4 排障指南

1. timequery 异常先看**是否与选路异常同时出现**——两者同源，先修 timequery 再谈选路。
2. 校时失败会导致证书认证报"证书尚未生效/已过期"这类误导性错误，先排除 timequery 再怀疑证书。
3. 在线状态上报失败在 VDC 侧表现为"终端显示离线但实际在用"，客户端侧不一定有显式错误。

---

### 3.6 资源请求（client-rclist）

#### 3.6.1 业务数据流

**本端实现要点**：登录成功后 `SangforCSClient` 请求 `/por/rclist.csp` 拿资源列表，解析成资源页条目。资源条目里带 `szSvc`（`WORKSTATION`/`VIRTUALDESK`/`SHAREDESK`/`remoteapp`），这个字段**决定了后续走哪个会话进程**（见 §3.8）。

```
windows::SangforCSClient 带 twfid 请求 /por/rclist.csp
   │
   ▼
 ▶ vdc::mod_twf_cluster 按用户权限与策略返回资源列表
   │
   ▼
windows::SangforCSClient 解析资源条目（含 szSvc 资源类型字段）
   │
   ▼
windows::SangforCSClientDlg 渲染资源页
```

> **链路**：windows::SangforCSClient 请求 rclist -> vdc::mod_twf_cluster 返回资源列表 -> windows::SangforCSClient 解析 szSvc -> windows::SangforCSClientDlg 渲染资源页

#### 3.6.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `csclient.log` | `rclist` / `RcList` / `RCLIST` | 资源列表请求与解析 |

#### 3.6.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2024080700889 | 提示"连接资源的网络超时或开启了 E 代理" | IE 选项勾选了"启用弹出窗口阻止程序" | 取消勾选 |
| 27014 | 获取独享桌面配置失败 | `vdid` 通过 Unix socket 发送结构体过大（策略信息预分配 100K），长时间运行后连续内存不足 | 打包修复并重启 `vdid`（5410R1 以下版本） |
| Q2024061900909 | 登录获取服务端配置失败，网页正常 | VDC 映射端口被占用 | 修改外网映射端口 |

> 表内后两条的根因在服务端，但**用户感知都是"资源取不到"**，因此在本端排障时要同时看客户端日志与 VDC 侧。

#### 3.6.4 排障指南

1. 资源页为空先区分三种：请求没发出（认证态失效）、请求发出被拒（权限/策略）、请求成功但解析出 0 条（勾选过滤）。
2. windows 客户端历史上有 IE 设置影响资源获取的坑（案例 Q2024080700889），这是**本端特有**——因为老版本借用了 WinINet。排查时检查 IE 的弹窗阻止、代理设置。
3. 用户 `temp` 目录权限异常会导致资源页渲染失败（组件与缓存写不进去），检查 `C:\Users\<user>\AppData\Local\Temp` 是否可写。

---

### 3.7 资源配置请求（client-rcvisitor）

#### 3.7.1 业务数据流

**本端实现要点**：点击资源后，客户端`按 rcId` 取该次接入的会话参数（`/por/conf.csp`），解析出的字段直接决定 §3.8 的四路分流——最关键是 `szSvc`、`dwUseSDX`、`bEnableSrap`、`bUseNgs2`（`SfRemoteAppClient.cpp:4135-4200`）[READ]。

```
windows::SangforCSClient 点击资源条目（携带 rcId）
   │
   ▼
windows::SangforCSClient 请求 /por/conf.csp?rcid=<rcId>
   │
   ▼
 ▶ vdc::mod_twf_cluster 返回资源配置（szSvc / dwUseSDX / bEnableSrap / bUseNgs2）
   │
   ▼
windows::SangforCSClient 解析配置写入 s_appInfo
   │
   ▼
windows::SfRemoteAppClient GetAppType(rcId) 按 szSvc 判定资源类型（见 §3.8）
```

**关键判定**：`conf.csp` 返回的**不只是一个地址**，而是"用哪个协议、连哪个服务端、要不要走 SDX"的完整决策输入。因此"点资源没反应"必须看 `conf.csp` 是否返回成功，而不是直接看会话进程日志——**会话进程根本还没被创建**。

> **链路**：windows::SangforCSClient 请求 conf.csp?rcid -> vdc::mod_twf_cluster 返回资源配置 -> windows::SangforCSClient 写入 s_appInfo -> windows::SfRemoteAppClient GetAppType 判定资源类型

#### 3.7.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `csclient.log` | `conf.csp` | 配置请求与返回 |
| `app_client.log` | `GetAppType` | 资源类型判定 |

#### 3.7.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2024080700889 | 获取独享桌面配置失败 | IE 弹窗阻止程序被勾选 | 取消勾选 |
| Q2026040301663 | 接入资源超时 | 显存不足导致 `vddisplay` 初始化 D3D 设备失败 | 避免跑满显存 |
| 2024110700172 | 自动登录失败 | VDI 密码太简单，同步修改 Windows 密码时被密码策略拒绝 | 关闭 Windows 密码复杂度要求，或设置更复杂的密码 |

#### 3.7.4 排障指南

1. 顺序必须是：`conf.csp` 有响应 → `GetAppType` 能判出类型 → 会话进程被创建。卡在哪一步就查哪一步。
2. `GetAppType` 返回 `NotFind`/`UnKnownApp` 说明配置里的 `szSvc` 不认识，通常是 VDC 侧资源类型配置异常或客户端版本过老（`rapp_client_common.cpp:3971-4006`）。
3. 若配置成功而会话仍起不来，转到 §3.8 判定分流是否正确。

---
### 3.8 会话进程分发（windows 独有：四路分流）

#### 3.8.1 会话分发数据流

**本端实现要点**：这是 windows 端**最关键、也最容易看漏**的一段。点资源后并不是"启动 VDI 会话"，而是 `SfRemoteAppClient::StartSession` 按配置做**四路分流**，落到四个不同的 `.exe`（`SfRemoteAppClient.cpp:4135-4280`）[READ]。

```
windows::SangforCSClient 点击资源 → 取到 conf.csp 配置
   │
   ▼
windows::SfRemoteAppClient StartSession(session_id, pSessData)
   │
   ├─ AppType = GetAppType(nInitResId)   // 按 szSvc 匹配
   │     WORKSTATION→WorkStation  VIRTUALDESK→VirtualDesktop
   │     SHAREDESK→ShareDesktop    remoteapp→RemoteApp
   ▼
 ├─ IsSpiceProto(AppType)（WorkStation || VirtualDesktop）？
 │     YES → 启动 RVLSession.exe    → 走 SPICE         → §3.10
 │
 └─ NO → 检查 SF_VDI_PC_IN_ONE_EVENT（PC 一体机场景，存在则直接放弃启动）
        │
        ├─ dwUseSDX   = true  → 启动 SBCSession.exe        （sbc2 / SDX）→ §3.23
        ├─ bEnableSrap = true
        │     ├─ bUseNgs2 = false → 启动 SRAPSession.exe   （sbc1 / NGS1）→ §3.9
        │     └─ bUseNgs2 = true  → 启动 SRAPSession2.exe  （sbc1 / NGS2）→ §3.9
        └─ 其余                 → 启动 SfRemoteAppSession.exe（sbc1 / 老 RDP）→ §3.9
   │
   ▼
windows::SfRemoteAppClient CreateProcessBySangfor 以 CREATE_SUSPENDED 启动，
                           lpDesktop = "WinSta0\\Default" 或 SD 桌面（bRappInSD）
```

**命令行是位置参数**，不是键值对，因此**参数个数改变就是协议改变**（`SfRemoteAppClient.cpp:4236-4280`）[READ]：

| 分支 | 命令行 |
|---|---|
| SPICE（RVLSession） | `"<exe>" <session_id> <appType> "<resName>" <nInitResId> "<user>"` |
| SDX（SBCSession） | `"<exe>" <session_id> <appType> "<resName>" <nInitResId> "<user>" <nServerId> <antiScreenshotV2> <port> <bMapLocalIme>` |
| 其它（SRAPSession*） | `"<exe>" <session_id> <appType> "<resName>"` |

**SDX 分支的端口算法**：`port = 12000 + (app_count - 1) * 5`（`SBCSESSION_DOWN_PORT` / `SBCSESSION_PORT_FAULT_TOLERANT`，`SfRemoteAppClient.cpp:80-81`）[READ]。设计意图是"每多开一个远程应用就换一个端口，避免 tcptable 里残留占用导致 bind 失败"（源码注释引用 TD 2024062100059）。

> **链路**：windows::SangforCSClient 点击资源 -> windows::SfRemoteAppClient GetAppType 按 szSvc 判类型 -> windows::SfRemoteAppClient IsSpiceProto 分流 -> windows::RVLSession 或 windows::SBCSession 或 windows::SRAPSession2 启动

#### 3.8.2 关键日志与失败断点

| 断点 | 日志位置 | 关键字 | 含义 |
|---|---|---|---|
| ① 资源类型判不出 | `app_client.log` | `GetAppType` / `NotFind` | `szSvc` 不认识，配置或版本问题 |
| ② SPICE 分支 | `csclient.log` / `app_client.log` | `RVLSession` | 会创建 `rvlsession_<id>.log` |
| ③ PC 一体机拦截 | `app_client.log` | `SF_VDI_PC_IN_ONE_EVENT` | 该事件存在时**主动不启动**，非故障 |
| ④ 进程创建失败 | `app_client.log` | `start session fail(Err:%u) so connect virtualdesktop failed!` | `CreateProcessBySangfor` 失败，看 `GetLastError` |
| ⑤ 会话进程秒退 | 对应会话日志 | 见各节 | 进程起来了但握手失败 |

#### 3.8.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2025122800122 | 单终端登录不上 | aTrust 场景下不需要直连访问 | 替换 `rvlsession.exe` 强制走代理 |
| 2024030700006 | 客户端更新被拦截并导致蓝屏 | "天擎"安全软件拦截 `sangforud` 的 TCP 更新逻辑 | 去掉 TCP 更新逻辑规避 |

#### 3.8.4 排障指南

1. **先看 `app_client.log` 有没有 `start session fail`**。没有这句说明分流走的是另一条分支，或根本没走到 `StartSession`。
2. 判定该起哪个进程：看 `conf.csp` 里 `dwUseSDX` / `bEnableSrap` / `bUseNgs2` 三个布尔值，与上表比对。**不要凭资源名字猜**。
3. 会话进程起来了但立刻退出，属于会话侧问题，转对应章节（SPICE → §3.10，SDX → §3.23）。
4. 多开远程应用时出现"第 N 个应用打不开"，先看端口是否落在 `12000+5n` 上且被其它程序占用。

---

### 3.9 sbc1 远程应用（#8–#14，`SRAPSession2.exe` + NGS2）

#### 3.9.1 业务数据流

**本端实现要点**：sbc1 会话由 **`SRAPSession2.exe`（NGS2）** 承载，对接 `sbc1应用服务端`（`SRAPSrv`/`SRAPWorker`）。它与 sbc2 的 `SBCSession.exe` 是**完全不同的两条实现**：sbc2 走 SDX 自研协议，sbc1 走 SRAPC + RDP 通道，虽然都叫"远程应用"，代码、日志、服务端进程三者都不相通。

一个工程出两个二进制，靠编译配置区分（`wins/x86/vRemoteApp/vRemoteAppClient/SRAPSession/pack/module.properties`）[READ]：

| 编译配置 | 产物 | 链接的 SRAPC 库 | 说明 |
|---|---|---|---|
| `ReleaseVDI\|Win32` | `SRAPSession.exe` | `libsrapc.dll` | **NGS1**（老） |
| `Release-ngs2\|Win32` | `SRAPSession2.exe` | `libsrapc2.dll` | **NGS2**（当前） |

切换点是一行宏：`#ifdef NGS20` → `#import "../../Common/Library/SRAPC/libsrapc2.dll"`，否则 `libsrapc.dll`（`srapc.h:10-14`）[READ]。**因此判断环境跑的是 NGS1 还是 NGS2，看 `SangforRemoteAppClient` 安装目录下是 `libsrapc.dll` 还是 `libsrapc2.dll` 即可。**

```
windows::SangforCSClient 点击远程应用资源 → conf.csp 返回 bEnableSrap=true
   │
   ▼
windows::SfRemoteAppClient StartSession 判定 bUseNgs2
   │
   ├─ bUseNgs2=true  → 启动 SRAPSession2.exe（链接 libsrapc2.dll）
   └─ bUseNgs2=false → 启动 SRAPSession.exe （链接 libsrapc.dll）
   │
   ▼
windows::SRAPSession2 初始化 SRAPC（g_srapClient / g_hsrapc）
   │
   ▼
windows::SRAPSession2 NgsChannel::Init + ConnectCallback 建 NGS 通道
   │
   ▼
 ▶ sbc1应用服务端::SRAPWorker 接受会话、分配会话 ID
   │
   ▼
 ▶ sbc1应用服务端::SRAPWorker 在客户机内创建应用进程（RDP 会话侧）
   │
   ▼
windows::SRAPSession2 经 NGS 通道收发画面/输入/音频
   │
   ▼
 ▶ 客户机 RDP 服务 提供桌面与应用窗口
```

**NGS 通道的回调链**是排查 sbc1 的抓手，`ngs_channel.h` 里六个回调对应六个阶段[READ]：`InitCallback`（通道就绪）→ `ConnectCallback`（连上服务端）→ `RecvCallback`（收到数据）→ `ReconCallback`（重连）→ `TerminateCallback`（终止）→ `ExitCallback`（退出）。**卡在哪个回调没触发，就知道断在哪一步。**

> **链路**：windows::SangforCSClient 点击资源 -> windows::SfRemoteAppClient 判 bUseNgs2 -> windows::SRAPSession2 初始化 SRAPC -> windows::SRAPSession2 NgsChannel 建 NGS 通道 -> sbc1应用服务端::SRAPWorker 接受并拉起应用 -> 客户机 RDP 服务 承载窗口

#### 3.9.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `app_client.log`（前缀 `app_client`） | `WM_SRAP_SESSION_RECONNECT`、`srap:1,srapport:..`（`CRAppClientWnd::SetVDSessionData:5391`） | **sbc1 会话的客户端侧主日志**；`srap:1` 表示走 sbc1。**不要去看 `SBCSession_*.log`**（那属于 sbc2） |
| `rvlsession_<id>.log`（前缀 `rvlsession`） | `RedClient` / `SendVdcAddrPortToAgent` | 虚拟桌面会话；仅在“桌面”资源时出现，sbc1/sbc2 不走这条 |
| 服务端 `SRAP/0_SRAPSrv.exe_<pid>_<ts>.log` | `session` / `app` | **服务端侧**会话与应用拉起，sbc1 排查必看 |

#### 3.9.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | sbc1 远程应用打不开 | 发布资源的"工作目录"填成了含执行文件的完整路径 | 只填路径，启动参数另填 |
| （LightRAG 汇总） | 应用窗口黑屏 | 客户机侧 `SRAPWorker` 未正常拉起应用 | 查客户机 `SRAPWorker.log` |

> sbc1 场景的专有案例在 LightRAG 中较少，多数"远程应用"案例实为 sbc2。检索时建议加 `sbc1`、`NGS` 关键词区分。

#### 3.9.4 排障指南

1. **先确认是 sbc1 还是 sbc2**：看 `app_client.log` 启动的是 `SRAPSession2.exe` 还是 `SBCSession.exe`，或看是否生成了 `SBCSession_*.log`。conf 里 `dwUseSDX=true` 的是 sbc2。
2. NGS1/NGS2 判版本：看 `SangforRemoteAppClient` 目录下的 `libsrapc.dll` / `libsrapc2.dll`。
3. sbc1 的日志主体在**客户机**（`SRAPWorker.log`），终端日志只能看到会话进程是否起来、通道是否连上。终端侧正常而应用打不开，直接去客户机查。
4. **不要用 sbc2 的 step 链排障思路套 sbc1**——`SBCSession_*.log` 里的 `step/next` 是 SDX 专有结构，sbc1 日志里没有。

---

### 3.10 虚拟桌面通道连接（vdesk-connect）

#### 3.10.1 业务数据流

**本端实现要点**：`RVLSession.exe` 承载 SPICE 会话。进程启动后**不接收完整配置**（配置已在命令行里给了一部分），实际通道参数通过后续交互补齐，然后依次建主通道与各子通道。样板日志显示通道建立顺序清晰可查（`rvlsession_80.log`）[READ]。

```
windows::RVLSession 进程启动（session_id / appType / resName / resId / user）
   │
   ▼
windows::RVLSession 解析命令行 → 向 ▶ vdc::conf_data_servlet / 配置源补齐通道参数
   │
   ▼
 ▶ qemu::spice-server 主通道握手（TCP/SSL）
   │
   ├─ inputs    通道（键鼠）
   ├─ display   通道（画面）
   ├─ playback / record
   ├─ clipboard
   └─ usbredir / 其它重定向通道
   │
   ▼
 ▶ 虚拟机服务端::RVLAgent 会话内 agent 就绪
   │
   ▼
windows::RVLSession 渲染首帧 → 进入会话
```

**关键判定**：主通道握手成功但某个子通道失败时，**会话能进但该功能不可用**（如能看画面但不能复制）。因此"某功能单独失效"应查对应子通道，而不是整体重连。

> **链路**：windows::RVLSession 启动 -> qemu::spice-server 主通道握手 -> 各子通道建立 -> 虚拟机服务端::RVLAgent 就绪 -> windows::RVLSession 出首帧

#### 3.10.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `rvlsession_<id>.log` | `channel type:<n>` | 各子通道建立 |
| `rvlsession_<id>.log` | `RedChannel::run` | 通道工作循环启动 |
| `rvlsession_<id>.log` | `connect to server timeout, peer:` | 连不上某一跳（peer 是 hex 编码的地址串） |

#### 3.10.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2025042702921 | 虚拟桌面黑屏无法接入 | 虚拟机内 `vddisplay` 组件死锁 | 降低 `vddisplay` 优先级缓解；5.9.6R1 已修复保活问题 |
| 2024110400126 | 连接超时 | `vddisplay` 退出后未被 `vddisplayService` 保活 | 升级到含保活修复的版本 |
| Q2026011400938 | 重连后停在最后一帧（假黑屏） | 网络多次中断后，重连成功时间点与重连定时器失败点重合，重连标志被错误置位 | 重连成功时把 `g_bReconFailed` 重置为 false |
| 2023011000080 | 3D 虚拟机不定时黑屏 | NVIDIA 驱动与 Win7 的 QXL 驱动不兼容 | 升级到 Win10（已优化） |
| 2023121400017 | 接入后黑屏 | 向日葵等第三方软件的虚拟显示设备与 QXL 驱动冲突 | 卸载冲突软件，或禁用后重新启用 QXL 驱动 |
| 13499 | 黑屏 / 登录不上 | 虚拟机内存或虚拟内存不足 | 调大虚拟内存或内存，卸载高占用软件 |

#### 3.10.4 排障指南

1. 黑屏先分类：**从没出过画面**（连接失败）vs **出过画面后停在最后一帧**（重连标志问题，案例 Q2026011400938）。两者根因完全不同。
2. 连接失败看 `connect to server timeout, peer:`，把 peer 的 hex 解回 IP 后判断是哪一跳不通。
3. 大范围黑屏请看客户机侧 `vddisplay` / `vddisplayService` 状态，不要只看终端（案例 Q2025042702921、2024110400126）。
4. "远程工具查看时黑屏、本地看正常"是**PC 防截屏策略**，不是故障。

---

### 3.11 虚拟桌面 input 与显示（vdesk-input / vdesk-display）

#### 3.11.1 业务数据流

**本端实现要点**：input 与显示共用 SPICE 主通道下的独立子通道。输入事件从 Windows 消息循环转成 SPICE INPUTS 报文；显示为服务端推流、客户端解码渲染。`client_srv.log` 中的 `[DPI]` 段记录了屏幕枚举，是多屏与 DPI 问题的第一手证据（`client_srv.log`）[READ]。

```
windows::RVLSession 捕获本地键盘/鼠标消息
   │
   ▼
windows::RVLSession 转为 SPICE INPUTS 报文（含扫描码/坐标/按键掩码）
   │
   ▼
 ▶ qemu::spice-server 分发到虚拟显卡/输入设备
   │
   ▼
 ▶ 虚拟机服务端::guest 键盘/鼠标驱动 注入
   │
   （反向）
 ▶ qemu::spice-server 显示流推送
   │
   ▼
windows::RVLSession 解码 → 渲染到窗口
```

> **链路**：windows::RVLSession 捕获输入 -> qemu::spice-server 分发 -> 虚拟机服务端::guest 输入驱动注入；显示反向：qemu::spice-server 推流 -> windows::RVLSession 解码渲染

#### 3.11.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `rvlsession_<id>.log` | `inputs` / `keyboard` / `mouse` | 输入通道收发 |
| `rvlsession_<id>.log` | `display` / `draw` | 显示通道与绘制 |
| `client_srv.log` | `[DPI] ID:<n> name :\\.\DISPLAY<n> status:<s>` | 屏幕枚举与状态（多屏/DPI 问题必看） |

#### 3.11.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026060900275 | 接入后黑屏 | 客户端绑定显示器 ID 时注册表项值未创建，打开失败 | 修复注册表项缺失时的处理逻辑 |
| Q2024102201171 | 画面卡死 | 老旧显卡对多线程解码渲染支持不佳 | 评估硬件兼容性 |
| Q2026020600929 | 客户端闪退 | 存在两个 PID 相同的摄像头 | 禁用摄像头规避，后续版本修复 |
| Q2026052800707 | 连接异常 | 客户端环境 DLL 缺失 | 更新客户端 |

#### 3.11.4 排障指南

1. 输入无效但画面正常 → 查输入子通道与 guest 输入驱动，不要去重连。
2. 多屏相关异常先看 `client_srv.log` 的 `[DPI]` 段，确认每个 `\\.\DISPLAYn` 的 `status`（`status:5` 表示当前活动屏）。
3. 画面卡死要区分"解码慢"（GPU 能力）与"渲染卡"（显卡驱动/多线程）。老旧显卡是常见根因（案例 Q2024102201171）。

---

### 3.12 虚拟桌面水印（vdesk-watermark）

#### 3.12.1 业务数据流

**本端实现要点**：windows 的水印在**终端侧**叠加，由客户端渲染层实现，不属于服务端水印。因此"水印不显示"要看客户端渲染，"水印内容不对"要看 VDC 下发的策略。

```
 ▶ vdc::策略下发 水印内容/样式策略
   │
   ▼
windows::SangforCSClient 接收并缓存水印策略
   │
   ▼
windows::RVLSession 在渲染层对画面叠加水印
   │
   ▼
显示到用户窗口
```

> **链路**：vdc 下发水印策略 -> windows::SangforCSClient 缓存 -> windows::RVLSession 渲染层叠加 -> 用户窗口

#### 3.12.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `rvlsession_<id>.log` | `watermark` / `WaterMark` | 水印策略生效与绘制 |

#### 3.12.3 历史案例

暂无 windows 水印专有案例。相关类目可参考 §3.11 的渲染类案例。

#### 3.12.4 排障指南

1. "水印消失"先确认策略是否仍在下发（tcmgr 是否断连，见 §3.4）。
2. "水印内容不对"通常是策略里变量替换失败（如用户名未取到），查 VDC 侧策略。
3. 截图/录屏类工具下看不到水印属正常，水印只在客户端渲染层，部分采集方式会绕过。

---

### 3.13 虚拟桌面放音 / 录音（vdesk-playback / vdesk-record）

#### 3.13.1 业务数据流

**本端实现要点**：音频走 SPICE 的 `playback`（下行）与 `record`（上行）两个子通道，终端用 Windows 音频 API（WASAPI/旧版 waveX）输出与采集。若终端无音频设备或驱动异常，通道能建但无声音。

```
 ▶ qemu::spice-server playback 通道推送音频包
   │
   ▼
windows::RVLSession 解码 → Windows 音频输出设备播放
   │
   （录音反向）
windows::RVLSession 采集本地麦克风 → 编码 → record 通道
   │
   ▼
 ▶ qemu::spice-server → 虚拟机服务端::guest 音频驱动
```

> **链路**：qemu::spice-server 推音频 -> windows::RVLSession 解码播放；录音反向：windows::RVLSession 采集编码 -> qemu::spice-server -> 虚拟机服务端::guest 音频驱动

#### 3.13.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `rvlsession_<id>.log` | `playback` / `record` | 音频通道建立与收包 |

#### 3.13.3 历史案例

暂无 windows 音频专有案例。

#### 3.13.4 排障指南

1. 无声先分三层：**通道没建**（日志无 playback）、**通道建了没包**（服务端未推）、**有包没声**（终端设备/驱动）。
2. 终端有多个输出设备时，会话可能绑定了非当前默认设备。切换默认设备后需重连会话。
3. 录音无声音先确认 Windows 隐私设置是否允许应用访问麦克风——这在新版 Windows 上是高频原因。

---

### 3.14 虚拟桌面剪贴板映射（vdesk-clipboard）

#### 3.14.1 业务数据流

**本端实现要点**：剪贴板走 SPICE `clipboard` 子通道，终端侧由独立模块与系统剪贴板交互。windows 的剪贴板是最容易被第三方软件抢占的环节，日志中会反复出现 `0x800401d0`（set clip board failed）。

```
windows::RVLSession clipboard 子通道
   │
   ├─ 方向1：虚拟机 → 终端：收到剪贴板数据 → 写入 Windows 系统剪贴板
   └─ 方向2：终端 → 虚拟机：Windows 剪贴板变化 → 打包上送
   │
   ▼
 ▶ qemu::spice-server → 虚拟机服务端::RVLClip 与 guest 剪贴板同步
```

> **链路**：windows::RVLSession 剪贴板子通道 <-> qemu::spice-server <-> 虚拟机服务端::RVLClip

#### 3.14.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `rvlsession_<id>.log` | `clipboard` | 剪贴板通道与同步 |
| 客户机 `rvlclip.log` | `0x800401d0` / `set clip board failed` | 剪贴板被占用/打开失败 |

#### 3.14.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| —（LightRAG 汇总） | 剪贴板无法双向复制 | 第三方软件（`multidesk`、远程桌面工具、杀软）长期占用系统剪贴板且不释放，日志反复出现 `0x800401d0` | 卸载/关闭冲突软件；此类不属产品缺陷 |
| —（LightRAG 汇总） | 剪贴板单向可用 | VDC 策略设为单向，或用户命中禁止外设的条件策略组 | 改为"双向拷贝"策略，注销重登生效 |
| —（LightRAG 汇总） | 拷贝间歇性失败，重登后恢复 | 客户机内 `rvlclip` 进程未拉起 | 重启虚拟机或重新拉起 `rvlclip` |
| —（LightRAG 汇总） | SBC 场景网页文字无法复制到本地 | SBC 服务器加域后受域控策略影响 | 调整域控策略或退域 |

#### 3.14.4 排障指南

1. 先在 `rvlsession_<id>.log` 搜 `clipboard`，确认通道是否建立。通道没建 → 协议/策略问题；通道建了但失败 → 被占用。
2. 反复出现 `0x800401d0` 基本可判定**第三方软件抢占**，用"干净启动"（`msconfig` 禁用非微软服务）复验。
3. 策略类问题必须在 VDC 侧确认是"单向"还是"双向"，并注意**改策略后要注销重登**。
4. **开启剪切板审计后本端仍可正常双向同步**；若审计场景下剪贴板异常，先查审计日志而不是通道。

---

### 3.15 虚拟桌面重连（vdesk-reconnect）

#### 3.15.1 业务数据流

**本端实现要点**：断线后 `RVLSession` 按重连策略重试，重连成功会重新建全部子通道。windows 上历史出现过"重连成功但画面不刷新"的缺陷，根因是重连标志位被错误置位（案例 Q2026011400938）。

```
windows::RVLSession 检测到通道断开
   │
   ▼
windows::RVLSession 启动重连定时器，按间隔重试
   │
   ├─ 重连成功 → 重建子通道 → 请求关键帧重绘
   └─ 重连超限 → 提示断线，交由用户重开
   │
   ▼
 ▶ qemu::spice-server 接受重连
```

> **链路**：windows::RVLSession 检测断链 -> windows::RVLSession 重连定时器 -> qemu::spice-server 接受重连 -> 重建子通道并重绘

#### 3.15.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `rvlsession_<id>.log` | `reconnect` / `Reconnect` | 重连流程 |
| `rvlsession_<id>.log` | `g_bReconFailed` | 重连失败标志（缺陷关键点） |

#### 3.15.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026011400938 | 重连成功但停在最后一帧 | 重连成功与重连定时器失败时间点重合，`g_bReconFailed` 被错误置位 | 重连成功时重置该标志 |
| Q2026061600702 | 双屏拖动时客户端闪退 | 某显卡渲染不兼容 | 将 `RVLSession` 加入显卡高性能设置 |

#### 3.15.4 排障指南

1. "断线后自动恢复但画面不动"优先怀疑重连标志类缺陷（案例 Q2026011400938），而非网络。
2. 需要区分"重连"与"重开会话"：重连保留会话状态，重开会话会重新走 §3.7/§3.8。
3. 重连风暴（反复重连）通常是底层网络不稳定，此时看 §3.5 的 timequery 与网络质量上报。

---

### 3.16 虚拟桌面分辨率同步与多屏（vdesk-resolution）

#### 3.16.1 业务数据流

**本端实现要点**：窗口尺寸/DPI 变化时客户端通知服务端调整虚拟显示器分辨率。windows 的多屏通过为每个 `\\.\DISPLAYn` 建独立显示区域实现，`client_srv.log` 的 `[DPI]` 段是其状态快照。

```
windows::SangforCSClient 窗口尺寸/DPI 变化（或显示器数量变化）
   │
   ▼
windows::client_srv 重新枚举显示器（[DPI] 段）→ 计算新布局
   │
   ▼
windows::RVLSession 通过 display 通道下发新的分辨率/显示器拓扑
   │
   ▼
 ▶ qemu::spice-server 调整虚拟显卡模式
   │
   ▼
 ▶ 虚拟机服务端::VDDisplay 调整 guest 分辨率
```

> **链路**：windows::SangforCSClient 捕获尺寸变化 -> windows::client_srv 重算显示器布局 -> windows::RVLSession 下发拓扑 -> qemu::spice-server 调整显卡 -> 虚拟机服务端::VDDisplay 调整 guest

#### 3.16.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `client_srv.log` | `[DPI] ID:<n> name :\\.\DISPLAY<n> status:<s>` | 显示器枚举 |
| `rvlsession_<id>.log` | `resolution` / `monitor` | 分辨率与拓扑下发 |

#### 3.16.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| 29299 | 黑屏 | 模板 `%vdi%` 目录缺 `devcon.exe`，启动时禁用/启用 GPU 失败 | 补回 `devcon.exe` 并更新模板 |
| 12723 | "显示虚拟机画面超时" | 主机间通信口未正确配置 | 调整为实际管理口并正确配置终端通信口 |

#### 3.16.4 排障指南

1. 多屏异常先看 `[DPI]` 段是否把每个屏都枚举到，`status` 是否符合预期。
2. "改分辨率后黑屏"多为虚拟显卡模式切换失败，查 `qemu::spice-server` 与 guest 的 `VDDisplay`。
3. 高 DPI 屏上模糊/错位属缩放问题，不是分辨率同步失败。

---
### 3.17 SGAX / SGAX2 3D 重定向（vdesk-sgax / vdesk-sgax2）

#### 3.17.1 业务数据流

**本端实现要点**：windows 的 3D 能力分**两代**，走完全不同的路径，不要混为一谈。

SGAX 走 **fastpath 旁路**：客户机 `VDGAX`（`G2H`/`G2G` 两个方向）把 OpenGL 调用截获后通过 PCI/host-render 旁路直通宿主的渲染进程，不走 display 通道，能力上限 **1920x1200@60fps**。SGAX2 走 **display 通道复用**：客户机 `VDDisplay` 采集 → `qxl` → `qemu` display 通道，能力上限 **1920x1200@144fps**（`wins/x86/vRemoteApp/vDesktopServ/VDGAX/`）[READ]+[KB]。

```
（SGAX）
 ▶ 虚拟机服务端::guest 应用调用 OpenGL
   │
   ▼
 ▶ 虚拟机服务端::VDGAX/G2H 截获图形调用
   │
   ▼
 ▶ qemu::host-renderer（fastpath PCI 旁路）
   │
   ▼
 ▶ qemu::spice-server 编码 → windows::RVLSession 渲染

（SGAX2）
 ▶ 虚拟机服务端::VDDisplay 采集桌面/应用画面
   │
   ▼
 ▶ 虚拟机服务端::qxl 提供显示设备
   │
   ▼
 ▶ qemu::spice-server display 通道
   │
   ▼
windows::RVLSession 解码渲染（支持 144fps）
```

> **链路**：SGAX：虚拟机服务端::VDGAX 截获 -> qemu::host-renderer 旁路 -> qemu::spice-server -> windows::RVLSession；SGAX2：虚拟机服务端::VDDisplay -> 虚拟机服务端::qxl -> qemu::spice-server -> windows::RVLSession

#### 3.17.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `rvlsession_<id>.log` | `gax` / `GAX` / `3d` | 3D 通道与协商 |
| 客户机 `GPCapture.log` / `vddisplay.log` | `D3D` / `device` | 3D 设备初始化（SGAX2 路径） |

#### 3.17.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026040301663 | 接入资源超时 | 显存不足导致 `vddisplay` 初始化 D3D 设备失败 | 与用户确认使用方式，避免跑满显存 |
| 2023011000080 | 3D 虚拟机不定时黑屏 | NVIDIA 驱动与 Win7 QXL 驱动不兼容 | 升级到 Win10 |

#### 3.17.4 排障指南

1. 先确认业务走的是 SGAX 还是 SGAX2——**两者的排障入口完全不同**。SGAX 看 `host-renderer`，SGAX2 看 `VDDisplay`/`qxl`。
2. 帧率上不去先看是否被协议上限约束（60 / 144fps），再谈显卡能力。
3. 显存打满是 3D 场景的高频根因（案例 Q2026040301663），在客户端侧表现为"接入超时"而非"画面卡"。

---

### 3.18 虚拟桌面虚拟打印（vdesk-printer）

#### 3.18.1 业务数据流

**本端实现要点**：打印重定向在客户机侧由 `rvlvprinter` / `PrinterProxyAgent` 提供虚拟打印机，通道走 SPICE 或 SRAP 的打印子通道，终端侧由 `SangforServiceClient` 承接实际打印。

```
 ▶ 虚拟机服务端::guest 应用发起打印
   │
   ▼
 ▶ 虚拟机服务端::rvlvprinter 虚拟打印机截获作业
   │
   ▼
 ▶ 虚拟机服务端::PrinterProxyAgent 通过打印通道上送
   │
   ▼
 ▶ qemu::spice-server 或 sbc1/sbc2 应用服务端 转发
   │
   ▼
windows::SangforServiceClient 接收作业 → 调用本地打印机驱动
```

> **链路**：虚拟机服务端::rvlvprinter 截获 -> 虚拟机服务端::PrinterProxyAgent 上送 -> windows::SangforServiceClient 本地打印

#### 3.18.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `client_srv.log` | `print` / `printer` | 打印作业接收与转发 |

#### 3.18.3 历史案例

暂无 windows 虚拟打印专有案例。

#### 3.18.4 排障指南

1. 打印不出来先看虚拟机内是否存在虚拟打印机——没有则问题在客户机侧，与终端无关。
2. 本地打印机型号特殊（如需要专有驱动的票据机）时，终端侧驱动缺失是常见原因。
3. 打印卡住不动通常是作业体积过大，检查是否走了"打印到文件"路径。

---

### 3.19 虚拟桌面 USB 映射（vdesk-usbredir）

#### 3.19.1 业务数据流

**本端实现要点**：windows 端 USB 重定向由 `SfUsbRedirector` + `SfVirtualBus`（USB 虚拟总线驱动）实现，配合 `lib_usbcam.log` 处理摄像头。设备需被策略允许才能进入虚拟机。

```
windows::SfVirtualBus(busenum) 枚举本地 USB 设备（虚拟总线驱动挂载）
   │
   ▼
windows::SfUsbRedirector 按策略筛选可映射设备
   │
   ▼
 ▶ vdc::policymgrd 下发 USB 白/黑名单（`aspace_ext_policy`）决定哪些设备可映射
   │
   ▼
windows::RVLSession usbredir 子通道 建立设备通道
   │
   ▼
 ▶ qemu::spice-server → 虚拟机服务端::guest USB 功能驱动 加载设备
```

> **链路**：windows::SfVirtualBus(busenum) 枚举 -> windows::SfUsbRedirector 筛选 -> windows::RVLSession usbredir 通道 -> qemu::spice-server -> 虚拟机服务端::guest USB 驱动

#### 3.19.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `lib_usbcam.log` | `device` / `hotplug` | 摄像头类设备的插拔与映射 |
| `rvlsession_<id>.log` | `usbredir` / `usb` | USB 子通道 |
| `client_srv.log` | `usb` | 本地服务侧 USB 处理 |

#### 3.19.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总·案例 7 类） | USB 设备无法识别 | 物理机上 `Sangfor VDI Usbhub`（`sfusbhub`）驱动未安装或被禁用 | 设备管理器中启用/重装驱动 |
| （LightRAG 汇总·案例 4 类） | U 盘不映射 | 设备未在白名单，或未启用对应 USB 类型 | 策略组中允许对应类型，或为设备配置映射白名单 |
| （LightRAG 汇总·案例 7 类） | 设备在 A 资源可见、B 资源不可见 | 设备已被"连接规则"绑定到另一虚拟机 | 删除 `%appdata%\SangforUsb` 下的 XML 清除连接规则 |
| （LightRAG 汇总·案例 4 类） | 映射失败 | "USB 例外名单"中该设备 PVID 被配为"驱动器映射黑名单" | 删除/禁用该黑名单策略 |
| （LightRAG 汇总·案例 12 类） | USB Hub 无法映射 | Hub 不支持白名单配置 | 为 Hub 配置黑名单 |
| （LightRAG 汇总·案例 15 类） | U 盘反复映射 / 打印机反复插拔 | 设备兼容性问题 | 配置 reset 名单（`quirk=1/2/3`） |
| （LightRAG 汇总·案例 8 类） | 加密 U 盘开启 USB 加速后映射失败 | 传输状态赋值时机错误（朗科 US1） | 升级到 5.9.8 |

#### 3.19.4 排障指南

1. **先确认设备在终端是否被识别**（设备管理器里是否出现），再谈映射。终端没识别到，任何策略都无效。
2. 高频根因排序：驱动未装/被禁用 → 策略未允许 → 连接规则残留 → 黑名单误配。
3. 连接规则残留（案例 7 类）的清理方法是删除 `%appdata%\SangforUsb` 下所有 XML，这是 windows 端特有的路径。
4. 排查时注意与杀软/加密软件的冲突——它们会在驱动层拦截 USB，日志上看不出明确错误。

---

### 3.20 虚拟桌面高拍仪（vdesk-uvcredir）

#### 3.20.1 业务数据流

**本端实现要点**：高拍仪本质是 UVC 摄像头，走 UVC 重定向（比普通 USB 通道更高效）。windows 侧由 `lib_usbcam` 处理 UVC 设备，日志中 `device` 与 `hotplug` 记录密集。

```
windows::SfVirtualBus(busenum) 枚举 UVC 设备
   │
   ▼
windows::lib_usbcam 识别为 UVC 类 → 走 UVC 重定向（非普通 USB 通道）
   │
   ▼
windows::RVLSession UVC 子通道
   │
   ▼
 ▶ qemu::spice-server → 虚拟机服务端::guest UVC 驱动
```

> **链路**：windows::SfVirtualBus(busenum) 枚举 -> windows::lib_usbcam 识别 UVC -> windows::RVLSession UVC 通道 -> 虚拟机服务端::guest UVC 驱动

#### 3.20.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `lib_usbcam.log` | `UVC` / `device` | UVC 设备识别 |
| `lib_usbcam.log` | `hotplug` | 插拔事件 |
| `rvlsession_<id>.log` | `uvc` / `camera` | UVC 通道 |

#### 3.20.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 腾讯会议 / 钉钉视频会议闪退 | 摄像头未被重定向到虚拟机 | 把摄像头加入名单强制走 USB 重定向 |
| （LightRAG 汇总） | 专项通道（高拍仪）用不了 | 设备被专属通道占用 | 配置映射白名单，让设备走普通 USB 通道 |

#### 3.20.4 排障指南

1. 高拍仪不工作先看 `lib_usbcam.log` 是否识别为 UVC；识别失败说明终端驱动层问题。
2. 视频会议软件闪退常与摄像头重定向方式有关（案例见上），改用强制 USB 重定向常能规避。
3. 高拍仪帧率高、带宽大，无线网络下容易花屏，先验有线。

---

### 3.21 虚拟桌面触摸屏（vdesk-touchscreen）

#### 3.21.1 业务数据流

**本端实现要点**：windows 端有两种方案。**方案 A**（推荐）复用 SPICE inputs 通道，把触摸事件映射为绝对坐标的鼠标事件，无需额外重定向；**方案 B** 把触摸屏当作 USB 设备整体重定向进虚拟机。windows 主要走方案 A。

```
（方案 A）
windows::RVLSession 接收 Windows 触摸消息（WM_POINTER / WM_TOUCH）
   │
   ▼
windows::RVLSession 转为绝对坐标鼠标事件 → SPICE inputs
   │
   ▼
 ▶ qemu::spice-server → 虚拟机服务端::guest 触摸屏驱动

（方案 B）
windows::SfUsbRedirector 将触摸屏整体作为 USB 设备重定向
```

> **链路**：windows::RVLSession 触摸消息 -> 转绝对坐标 -> qemu::spice-server inputs -> 虚拟机服务端::guest 触摸屏驱动

#### 3.21.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `rvlsession_<id>.log` | `touch` / `pointer` | 触摸事件映射 |

#### 3.21.3 历史案例

暂无 windows 触摸屏专有案例。

#### 3.21.4 排障指南

1. 先确认走的是方案 A 还是 B（是否把设备加入了 USB 白名单）。
2. 触点和光标错位属坐标换算问题，检查多屏与 DPI（§3.16）。
3. 触摸屏同时被方案 A/B 接管会冲突，二选一。

---

### 3.22 虚拟桌面磁盘映射（vdesk-diskmap，仅 windows）

#### 3.22.1 业务数据流

**本端实现要点**：**这是 windows 独有的能力**。客户机侧由三层组成：`SRAPDiskNP`（网络提供者，注册到 `ProviderOrder`）→ `SRAPDiskDrv`（minifilter 文件系统过滤驱动）→ `SRAPDiskService`（通道服务），终端侧磁盘通过 `DiskChannel` 暴露给虚拟机（`wins/x86/vRemoteApp/vDesktopServ/ShareFolders/`）[READ]。

```
windows::SangforCSClient 按策略选择可映射的本地盘
   │
   ▼
windows::RVLSession 建立 disk 通道（DiskChannel）
   │
   ▼
 ▶ qemu::spice-server 转发
   │
   ▼
 ▶ 虚拟机服务端::SRAPDiskService 接收并暴露为网络盘
   │
   ▼
 ▶ 虚拟机服务端::SRAPDiskNP 注册网络提供者（ProviderOrder 含 SRAPDiskSvr）
   │
   ▼
 ▶ 虚拟机服务端::SRAPDiskDrv minifilter 接管文件 IO → 回传终端
```

**关键判定**：`SRAPDiskService` 启动时会校验 `ProviderOrder` 是否含 `SRAPDiskSvr`，缺了就**主动补注册**（`SRAPDiskService/MainWork.cpp:14-50`）[READ]。因此"网络位置里看不到映射盘"首先要看虚拟机的 `ProviderOrder` 注册表值。

> **链路**：windows::SangforCSClient 选盘 -> windows::RVLSession disk 通道 -> qemu::spice-server -> 虚拟机服务端::SRAPDiskService -> 虚拟机服务端::SRAPDiskNP 注册提供者 -> 虚拟机服务端::SRAPDiskDrv 过滤 IO

#### 3.22.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `rvlsession_<id>.log` | `disk` / `DiskChannel` | 磁盘通道 |
| 客户机 `SRAPDiskService` 日志 | `ProviderOrder` | 网络提供者注册校验 |

#### 3.22.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | U 盘不映射 | 标准存储设备建议优先用磁盘重定向而非 USB 白名单 | 配置磁盘重定向策略 |

#### 3.22.4 排障指南

1. 三层分别失效表现不同：`SRAPDiskService` 没起 → 完全无盘；`SRAPDiskNP` 未注册 → 有盘但打不开；`SRAPDiskDrv` 未加载 → 打开后 IO 报错。
2. 该能力由本端独立实现（见 §3.19），**排障只看本端的虚拟总线与 `%appdata%` 规则**。
3. minifilter 驱动易被杀软拦截，排查时注意杀软驱动冲突。

---

### 3.23 sbc2 远程应用（#36–#44，`SBCSession.exe` + SDX）

#### 3.23.1 业务数据流

**本端实现要点**：sbc2 会话由 `SBCSession.exe` 承载，走 SDX 协议。样板日志中 SDX 登录是**一串有明确 next 指向的步骤**，这是排查 sbc2 最快的抓手（`SBCSession_50.log`）[READ]：

```
windows::SBCSession 启动（命令行含 session_id/appType/resName/resId/user/serverId/port/…）
   │
   ▼ step=SBCSession_start            next=SBCSession_process_ready
windows::SBCSession 进程就绪
   │
   ▼ step=SBCSession_process_ready    next=SfRemoteAppClient_send_connect_info
windows::SfRemoteAppClient 下发连接信息
   │
   ▼ step=SBCSession_connect          next=[connect_main, connect_display, connect_sbc]
windows::SBCSession 三路并行建连
   │
   ├─ step=SBCSession_connect_main    → SBCSession_sdx_ready
   ├─ step=SBCSession_connect_display → SBCSession_sdx_ready
   └─ step=SBCSession_connect_sbc     → SBCSession_sdx_ready
   ▼
 ▶ sbc2应用服务端::sdxhost 监听 8800-8809（实测常用 8803）
   │
   ▼ step=SBCSession_sdx_ready        next=SfRemoteAppClient_send_app_info
   │
   ▼ step=SBCSession_start_app  app_name=<应用名>  resource_id=<rcId>
 ▶ sbc2应用服务端::xapp 拉起应用
   │
   ▼
 ▶ sbc2应用服务端::xcapture 抓窗口 → xhost 下发画面 → windows::SBCSession 渲染
```

**连接与显示的三路并行**是 sbc2 的重要特征：`connect_main` / `connect_display` / `connect_sbc` 各自独立建连，任一未达 `sdx_ready` 则整体不就绪。样板日志中三者耗时分别约 15s / 1s / 3s，其中 `connect_main` 最慢[READ]。

> **链路**：windows::SBCSession 启动 -> windows::SfRemoteAppClient 下发 connect_info -> windows::SBCSession 三路建连 -> sbc2应用服务端::sdxhost 接入 -> windows::SBCSession start_app -> sbc2应用服务端::xapp 拉起应用

#### 3.23.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `SBCSession_<id>.log` | `{"step":"...","next":"..."}` | SDX 登录步骤链，**排障主抓手** |
| `SBCSession_<id>.log` | `[SDX-NET] ... connect to server timeout, peer:` | 某一路建连超时 |
| `app_client.log` | `StartSession` | 会话进程创建 |
| 客户机 `sdx_<user>.log` | `xsound` / `xcapture` | 服务端侧各子模块 |

#### 3.23.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| 11845 | 远程应用启动失败，会话进程异常退出 | SBC 应用服务器的 RD 授权模式被配成"每设备"，而 SBC 要求"每用户" | 通过 AD 域策略或本地组策略改为"按用户"，并确认购买的 RD 授权为每用户 |
| 30933 | 远程应用启动失败并会话中断 | VDC 策略为"直连"且客户端与应用服务器网络不通 | 开启"强制代理"，或保证网络畅通 |
| 27612 | 走 AD 代理连接失败 | EDR 拦截（存在暴力破解拦截记录），健康检查探测 7171/7172 失败 | EDR 控制台放通拦截策略 |
| 35443 | 发布的应用（如搜狗浏览器）打不开 | "远程应用高级权限控制项"禁用了该应用依赖的功能（如资源管理器控制项） | 取消对应禁用项，或去除高级权限限制 |
| （LightRAG 汇总） | 多用户首次打开提示"会话进程异常退出" | 服务器模板部署有问题 | 重新初始化授权服务器后更新模板 |
| （LightRAG 汇总） | 提示"目录名称无效" | 发布资源时"工作目录"填成了含执行文件的完整路径 | 删除错误内容，只填路径并添加正确启动参数 |
| （LightRAG 汇总） | 应用打不开 | 窗口类名被过滤（信创终端） | 修改应用服务器注册表 `NeedFilterWndClass` 下的类名 |

#### 3.23.4 排障指南

1. **从 `SBCSession_<id>.log` 的 step 链定位断点**：断在 `connect_main` = 主通道；`connect_display` = 画面；`connect_sbc` = 应用通道。三路都到 `sdx_ready` 才说明 SDX 侧通。
2. `start_app` 之后失败属**应用侧**问题（授权、权限、应用本身），此时 SDX 已通，不必再查网络。
3. RD 授权模式（案例 11845）是最常见根因之一，判定方法是看应用服务器的事件日志有授权相关报错。
4. 7171/7172 端口探测失败而端口实际在监听，说明中间有安全设备在拦（案例 27612）。

---

### 3.24 浏览器联动登录 / aTrust 联动登录（browser-login / atrust-login）

#### 3.24.1 业务数据流

**本端实现要点**：windows 用 `vECAgent.exe` 作为本地 HTTPS Agent 承接浏览器/外部程序调用。**端口不固定**：从 `53430` 起、步长 `11`、7 个候选，逐个探测，全占用才回退随机口（`ECAgent/utils.cpp:53-140`）[READ]；样板实测 `53430`。aTrust 联动走 `CAuthAtrust` 外部认证分支。

```
浏览器点击「打开 VDI 客户端」
   │
   ▼
 ▶ windows::浏览器 调用 https://127.0.0.1:<port>/ECAgent/?op=...
   │
   ▼
windows::vECAgent 校验 token（szSessionHash）→ 处理 op
   │
   ├─ __check_alive__    → 探活
   ├─ __restart_ecagent__→ 重启自身
   └─ __stop_ecagent__   → 停止
   │
   ▼
windows::vECAgent 拉起 windows::SangforCSClient（带登录/资源参数）
   │
   ▼
windows::SangforCSClient 走 §3.2 认证
```

> **链路**：浏览器 -> windows::vECAgent(127.0.0.1:53430+11n) 校验 token -> windows::vECAgent 拉起 windows::SangforCSClient -> 认证

#### 3.24.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `ecagent.log` | `{web_agent::threadProc:103} listen : <port>` | **实际监听端口**，排障第一步 |
| `ecagent.log` | `OP_DoConfigure` / `SET SERVADDR <ip> <port>` | 被设置的服务端地址 |
| `ecagent.log` | `CLSIDFromProgID(CSClientManagerPrjVDI.CSClientManager.1) failed` | COM 组件注册异常（登录态相关） |

#### 3.24.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026010500785 | 网络异常恢复后无法登录虚拟机 | vecagent 判断客户端进程存在，不重启客户端，导致后续没有连接 VDC 的流程 | 替换客户端文件 |
| （LightRAG 汇总） | 后台进程 `csagent` 无法解析域名，浏览器可解析 | 代理软件未做系统级流量代理 | 让代理软件做系统级代理，或写 `/etc/hosts` |
| Q2025122800122 | 单终端登录不上（aTrust 场景） | aTrust 场景不需要直连访问 | 替换 `rvlsession.exe` 强制走代理 |

#### 3.24.4 排障指南

1. **本端 Agent 端口是动态的**。先 `netstat -ano | findstr ecagent` 或看日志 `listen : <port>` 拿真实端口，再去连。
2. `CLSIDFromProgID ... failed` 表示 COM 注册损坏，需修复/重装客户端。
3. 代理类问题（案例见上）特征是"浏览器能开网页、客户端不行"，因为浏览器本身走代理而客户端进程不走。

---

### 3.25 内嵌套登录（nest-login，windows 作为外层时）

> **一句话**：外层会话已经在桌面里了，内层还要再登一次 VDC——**外层不人工输入密码，改为由桌面内 Agent 向 VDC 要一次性的 `auth_code`，交给内层客户端免密登录**。它解决的是"SBC/虚拟桌面里再打开一个 VDI 客户端"时，用户在第二层不该再输一次账号的问题。

> **分册落点**：桌面云模块（`RVLAgent` 收地址与解析 `SBCNestConfig`、`VDShell` 拉起内层客户端、`VDAgent` 向 VDC 换 `auth_code`）的一侧见 **`vdi-kbs-business-flows-winAgent.md` §3.6**。本节只讲本端（内层客户端）如何索取并提交 `auth_code`。

> **按 62 项索引 #49，支持端仅 windows**（此前"外层全部端"的说法已作废，以索引为准）。外层唯一的职责是**转发**——把 VDC 地址端口和嵌套登录开关送进虚拟机（消息 `VD_AGENT_NESTED_LOGIN_INFO`，结构 `VdcAddrPortInfo`）；**其余动作（解析开关、拉起内层客户端、取 `auth_code`）都在虚拟机内完成**。总册 §1.8.2 列了各端同名代码动作（仅作代码同构参考，不代表支持）。

#### 3.25.1 业务数据流

**（一）先明确两个"客户端"和三条通道**

这一节最容易读混的地方，是有两个不同进程都叫"客户端"：

| 称谓 | 实际进程 | 位置 | 在本业务里的角色 |
|---|---|---|---|
| **外层客户端 / 虚拟桌面会话进程** | `SBCSession` 或 `SfSpiceSession` 的会话进程（`RedClient`） | **瘦终端一侧**（**任何终端都可以**，不限 windows），连的是本虚拟机的 SPICE 通道 | **只做转发**：把 VDC 地址端口与嵌套登录开关送进桌面；并显示内层客户端的窗口 |
| **内层客户端** | `SangforCSClient.exe`（`CSLogonManager` / `CAuthNest`） | **虚拟机桌面内**，由 VDShell 拉起 | 拿 `auth_code` 向 VDC 完成第二层登录 |

三条通道各不相同，**排障时必须分清是哪一条断了**：

1. **SPICE 主通道（`VD_AGENT_*` 消息）**：外层客户端 ↔ `RVLAgent`（虚拟机内的 `RVLAgent.exe`，日志 `rvlagent.log`）。地址端口从这里进桌面。
2. **`WM_COPYDATA` 窗口消息**：`VDShell` ↔ `RVLAgent`、`VDShell` ↔ 内层客户端。策略与 `auth_code` 在这里流转。
3. **VDI 协议（`SendVDIMsg`）**：`VDAgent`（**另一个独立进程 `VDAgent.exe`，日志 `vdagent.log`**）↔ ▶ `vdc::agentd`。`auth_code` 的真正签发者是 VDC。

**（二）完整流程（按你给的方向补全后的实际链路）**

```
① 外层：瘦终端侧虚拟桌面会话进程 连接服务端 Agent（SPICE 主通道建立）
        Watching: rvlsession_*.log  {RedClient::SendVdcAddrPortToAgent}
   │
② 外层：虚拟桌面会话进程 把 VDC 地址/端口转发给服务端 Agent
        SangforCore.dll 导出 GetVdcAddrInfo → 组 VD_AGENT_NESTED_LOGIN_INFO
   │
   ▼
③ winAgent::RVLAgent 接收客户端下发的信息
        {VDAgent::dispatch_message}="[NestedLogin]get vdc addr info"
        → HandleVdcAddrInfo → 写 HKLM\...\NestedLogin\addr、\port
   │
   ▼
④ winAgent::RVLAgent 解析用户策略里的内嵌登录配置（与 ② 无先后依赖，可先可后）
        ParseUserPolicy::SetUserGrpolicy → 读 <SBCNestConfig enable="1">
        → 写 HKLM\...\NestedLogin\enable
        Watching: rvlagent.log "[NestedLogin]SBCNestConfig node success!" / "[NestedLogin]iEnable:1"
   │
   ▼
⑤ winAgent::VDShell 判断开关并拉起内层客户端
        CDesktopProxy::OnDealAgentUserPolicy（收到策略文件后）→ BeginLaunchCSClient
        → 定时器等待 port 与用户在线 → LaunchCSClient → CreateProcessW(SangforCSClient.exe)
        ※ 真正拉起内层客户端的是 VDShell，不是 RVLAgent
   │
   ▼
⑥ 内层客户端 找 VDShell 并请求认证信息
        FindWindow("VDI Proxy Desktop","Sangfor VDI DesktopProxy") → PostMessage(WM_NESTED_LOGIN_REQ)
        → VDShell CDesktopProxy::OnGetCSClientMsg → SendShellMsgToAgent(SMT_NESTED_LOGIN_REQ)
   │
   ▼
⑦ 认证信息经 winAgent::VDShell → winAgent::VDAgent 向 VDC 索取
        VDShell ↔ VDAgent 走 SMT_NESTED_LOGIN_REQ / SMT_NESTED_LOGIN_RSP（跨进程窗口消息）
        VDAgent.exe → ▶ vdc::agentd  SendVDIMsg(AMT_GET_VM_SSO_INFO_REQ)
        ◀ 回包 json: code / auth_code / auth_addr / auth_port
        → VDAgent 写 auth_addr/auth_port 到 NestedLogin\addr_vdc\port_vdc
        → 组 SMT_NESTED_LOGIN_RSP 回 VDShell
   │
   ▼
⑧ windows::VDShell 把 auth_code 交给内层客户端
        SendMsgToCSClient → WM_COPYDATA(WM_NESTED_LOGIN_RSP, dwData=VDShell主窗口句柄)
        → 内层 SetEvent(m_hNestEvent)
   │
   ▼
⑨ 内层客户端 发送认证请求
        CAuthNest::OnLogin → GetAuthCodeInfo 加密 auth_code → CREATE_A_JOB(CJobAuth, AUTH_NESTED)
        → ▶ vdc::mod_twf 校验 auth_code 并签发 twfid
   │
   ▼
⑩ 认证成功跳转到资源界面
        Refresh() → OnAutoConnect() → 资源列表
```

**（三）每一步的证据与关键细节**

**① 外层会话先把 VDC 地址送进桌面**：发送点在瘦终端侧 `RedClient::SendVdcAddrPortToAgent`（`SBCSession/red_client.cpp:2597`、`SfSpiceSession/red_client.cpp:6058`），地址来源是 `SangforCore.dll` 的导出函数 `GetVdcAddrInfo`（`red_client.cpp:2561-2574`）[READ]。日志实测 `[NestedLogin]addr:https://cvd.teg.cn,port:443` [READ]。

> **注意**：这一步**与内嵌登录开关无关**——开关是 `0` 时外层照样把地址送进来（`rvlagent.log` 里 `iEnable:0` 与 `get vdc addr info` 每次都成对出现）。**所以看到 `get vdc addr info` 不能反推"内嵌登录已启用"。**

**② 服务端写入注册表**：`RVLAgent` 内的 `HandleVdcAddrInfo` 校验 `szVdcAddr` 非空且 `wPort != 0`，然后写 `REG_NESTED_LOGIN_ADDR` / `REG_NESTED_LOGIN_PORT`（`RVLAgent/vdagent/vdagent.cpp:7601-7627`）[READ]。注册表根是 `HKLM\SOFTWARE\Sangfor\SSL\VDI\NestedLogin`（日志 `RegOpenKeyExA ... NestedLogin`）[READ]。

**③ 策略解析（第 4 步的实际代码位置）**：`ParseUserPolicy::SetUserGrpolicy` 里取 `SBCNestConfig` 节点的 `enable` 属性，转为整数后 `config_set_uint(REG_NESTED_LOGIN_CONFIG, REG_NESTED_LOGIN_SWITCH, iEnable)`（`RVLAgent/vdagent/ParseUserPolicy.cpp:4670-4690`）[READ]。**日志标签是 `[NestedLogin]`**，所以这一段的排查要在大堆 `[UserPolicy]` 里搜 `[NestedLogin]` [READ]。

**④ 拉起内层客户端的是 VDShell**：`CDesktopProxy::LaunchCSClient` 的三道前置条件依次是——注册表 `enable == 1`（否则 `[NestedLogin]nested login switch off` 直接返回）、内层客户端不在（`IsCSClientExist` 用 `Global\Sangfor_VDI_CSClient_Singleton_Mutex` 判断）、从 `HKLM\SOFTWARE\Sangfor\VDI\SangforCSClient\SangforCSClientPath` 取到路径（`VDShell/DesktopProxy.cpp:5193-5233`）[READ]。

> **这里是最容易误判的一处**：`LaunchCSClient` **不是**在策略到达时同步调用，而是由 `BeginLaunchCSClient` 起一个定时器（`IDT_CHECK_NESTED_ENABLE`）轮询：**端口必须已被写入（不等于默认值 `100`）、且 SPICE 用户已在线（`IsUserOnline`）** 才真正拉起（`DesktopProxy.cpp:5235-5290`）[READ]。定时器**最多 40 次，约 2 分钟**，超时打 `[NestedLogin]not find port, kill timer` 并放弃 [READ]。
> **所以"策略已下发但仍没起内层客户端"的两种典型原因**：端口迟迟没写进来（② 没成功），或用户尚未在线。**这两种都不是开关问题。**

**⑤ 触发向上索取的是内层客户端自己**：内层客户端起来后按类名/标题找 VDShell 主窗口（`VDI Proxy Desktop` / `Sangfor VDI DesktopProxy`），`PostMessage(WM_NESTED_LOGIN_REQ, LogonUI 窗口)`（`SvpnAddressDlg.cpp:1533-1549`）[READ]。**找不到主窗口就报 `[NestedLogin]find VDShell main window failed`，内层客户端停在登录界面前。** 触发条件另有 `g_iCSLogin == NESTED_START_VDICLIENT && m_bFirstNestedLogin`（`:665-669`），即**只有首次登录才索取** [READ]。

**⑥ VDShell 与 VDAgent 之间的窗口消息**：VDShell 收到后 `SendShellMsgToAgent(SMT_NESTED_LOGIN_REQ)`，并挂 **10 秒**超时定时器（`IDT_NESTED_LOGIN_QUERY_TIMER`）；超时打 `[NestedLogin]Req AuthCode from VDAgent is timeout...` 并把 `m_hCSClient` 置空（`DesktopProxy.cpp:5045-5082`）[READ]。**10 秒是一个很硬的判据——超过就是 VDAgent 或 VDC 侧慢/不通。**

**⑦ `auth_code` 由 VDC 签发**：`VDAgent.exe`（独立进程，日志 `vdagent.log`）收到 `SMT_NESTED_LOGIN_REQ`（`ShellMsgHandler.cpp:759`）→ `CVdcLogicHandler::OnReqNestedLogin` → `SendVDIMsg(AMT_GET_VM_SSO_INFO_REQ)`；回包 `AMT_GET_VM_SSO_INFO_RSP` → `OnGetNestedLoginRsq` 解析 json 的 `code` / `auth_code` / `auth_addr` / `auth_port`，落注册表 `REG_NESTED_LOGIN_ADDR_VDC` / `REG_NESTED_LOGIN_PORT_VDC`，再组 `SMT_NESTED_LOGIN_RSP` 回 VDShell（`VDAgent/VdcLogicHandler.cpp:5966-6043`）[READ]。**回包大小上限 4KB**（`MAX_VDPACKET_SIZE`），超了打 `msg size is over 4KB` [READ]。

> **注意 `addr` 与 `addr_vdc` 是两套**：`addr/port` 来自外层客户端（②），`addr_vdc/port_vdc` 来自 VDC 回包（⑦）。内层客户端**优先用 VDC 下发的 `addr_vdc`**，`IsVPNAvailable()` 判不通时才回退到注册表里外层送进来的 `addr`（`SvpnAddressDlg.cpp:1567-1594`）[READ]。**"内层登录走错 VDC"要查这两组值。**

**⑧ 交付方式与安全校验**：`SendMsgToCSClient` 组 `SvpnCSLogonMessage`，`msgType = WM_NESTED_LOGIN_RSP`，用 `SendMessageTimeout(WM_COPYDATA, dwTimeout=2000ms)` 发出，**`cds.dwData` 里放 VDShell 主窗口句柄，内层客户端回收到后比对 `hVDShellWnd != m_hVDShell` 不一致即丢弃**（`DesktopProxy.cpp:5117-5168`；`SvpnAddressDlg.cpp:1431-1436`）[READ]。**这是防伪造的握手，句柄对不上就静默丢弃。**

**⑨ 认证是独立的 job 类型**：`CAuthNest::OnLogin` 先 `CheckAuthParam`，再 `GetAuthCodeInfo` 把 `auth_code` 加密成 `szEncryptData`，然后 `CREATE_A_JOB(CJobAuth, 0, AUTH_NESTED, ...)`（`SangforCSClient/CAuthNest.cpp:120-148`）[READ]。**`AUTH_NESTED` 是与普通密码认证并列的独立任务类型**，所以它不读本地密码、也不做用户输入校验。失败统一发 `WM_INIT_FAILED` + `ERR_NL_AUTH_FAILED`（`CAuthNest.cpp:145`）[READ]。

**⑩ 等待与超时**：内层客户端在 `HandleInfoThread` 里等事件，**超时 30 秒**（`SvpnAddressDlg.cpp:1553-1556`），失败发 `ERR_NL_GET_AUTH_INFO` [READ]。**30 秒（内层等 VDShell）> 10 秒（VDShell 等 VDAgent），两个超时嵌套，先超的一定是 VDShell 那 10 秒。**

**（四）VDC 侧如何看待这条连接**

- **内层客户端的 TCCM 长连接会被 `tcmgrd` 单独标记**：客户端在时间查询通道发 `NestedClient` 请求，▶ `vdc::tcmgrd` 的 `TimeqryWorker` 命中后 `SetNestedClient(true)` 并回 `AckNestedClient`（`linuxs/linux-server/tcmgrd/src/TimeqryWorker.cpp:313-319`；协议枚举 `libtcrdb/tcdef.h:70/81`）[READ]。日志 `client is nested client, session:%s, ip:%s` [READ]。
- **被标记后，该连接不再做会话保活与准入条件（时间计划）检查**：`if (!m_is_nested_client) { hp_session_keepalive(...); is_valid_access_condition(...) }`（`tcmgrd/src/CFdSocket.cpp:390-405`）[READ]。**这是设计意图——嵌套会话是主会话的派生，重复保活/重复准入会与主会话冲突。**
- **因此"内层会话不按时长计划被踢"是正常的**；反过来，**若内层会话被踢，说明它没被识别成嵌套客户端**，去查 `NestedClient` 消息有没有发到。

> **链路**：瘦终端::虚拟桌面会话进程(`RedClient::SendVdcAddrPortToAgent`) →(`VD_AGENT_NESTED_LOGIN_INFO`)→ winAgent::RVLAgent(`HandleVdcAddrInfo`) → winAgent::RVLAgent(`ParseUserPolicy` 读 `SBCNestConfig`) → winAgent::VDShell(`BeginLaunchCSClient`→`LaunchCSClient`) → 虚拟机::SangforCSClient(`WM_NESTED_LOGIN_REQ`) → winAgent::VDShell(`SMT_NESTED_LOGIN_REQ`) → winAgent::VDAgent → ▶ vdc::agentd(`AMT_GET_VM_SSO_INFO_REQ/RSP`) → winAgent::VDShell(`WM_NESTED_LOGIN_RSP`) → 虚拟机::SangforCSClient(`AUTH_NESTED`) → ▶ vdc::mod_twf → 资源界面

#### 3.25.2 关键日志

**（一）按阶段对照的判据表**

| 阶段 | 日志文件 | 走通了的判据 | 走不通看什么 |
|---|---|---|---|
| ② 地址进桌面 | `rvlsession_*.log` | `[NestedLogin]addr:%s,port:%d` | `get sangforcore functions failed` / `vdc ip or port failed` |
| ③ 服务端收地址 | `rvlagent.log` | `[NestedLogin]get vdc addr info` | `[NestedLogin]data error,port:0` / `set addr to reg failed` |
| ④ 策略解析 | `rvlagent.log` | `[NestedLogin]SBCNestConfig node success!` + `[NestedLogin]iEnable:1` | 只有 `SBCNestConfig node success!` 而 `iEnable:0` → **VDC 上没开开关**；连前者都没有 → 策略没到 |
| ⑤ 拉起内层客户端 | `vdshell.log` | `[NestedLogin]uEnable:1` 且之后无 `switch off`，内层客户端进程出现 | `nested login switch off`；`cs client is exist`；`get csclient path failed`；`not find port, kill timer`；`current session is not active` |
| ⑥ 内层找 VDShell | `csclient.log` | 内层进到地址/登录界面 | `[NestedLogin]find VDShell main window failed` |
| ⑦ 要 authcode | `vdshell.log` | `[NestedLogin]recv nested login msg from vdagent...` | `[NestedLogin]Req AuthCode from VDAgent is timeout...`（10s） |
| ⑦ 服务端取 authcode | **`vdagent.log`** | `[NestedLogin]send nested login msg to vdc` → `[NestedLogin]get nested login msg from vdc` | `json parse failed`；`recvice vdc msg is null`；`msg size is over 4KB` |
| ⑨ 内层认证 | `csclient.log` | 进入资源界面 | `get authcode info failed`；`CheckAuthParam failed`；`OnLogin login vdi failed` |

**（二）实测：开关关闭时的完整特征（最常见）**

```
# vdshell.log
02-14 08:51:41   7544:1860   [I]:vdshell  {CDesktopProxy::BeginLaunchCSClient:5102} [NestedLogin]uEnable:0
02-14 08:51:41   7544:1860   [W]:vdshell  {CDesktopProxy::BeginLaunchCSClient:5106} [NestedLogin]nested login switch off

# rvlagent.log —— 注意地址照样被送进来了
01-01 11:05:04   2808:2720   [I]:rvlagent  {ParseUserPolicy::SetUserGrpolicy:4506} [NestedLogin]SBCNestConfig node success!
01-01 11:05:04   2808:2720   [I]:rvlagent  {ParseUserPolicy::SetUserGrpolicy:4514} [NestedLogin]iEnable:0
01-01 11:05:04   2808:2720   [I]:rvlagent  {VDAgent::dispatch_message:6602} [NestedLogin]get vdc addr info
```

**读法**：`SBCNestConfig node success!` 只说明**VDC 下发的策略里有这个节点**；`iEnable:0` 才是"没启用"。**这两行同时出现且 `iEnable:0`，判据是"功能未开启"，不是"功能故障"**——`rvlagent.log` 里反复出现这一组（每次登录一对）正说明整条链路一直是通的，只是开关关着 [READ]。

**（三）实测：外层把地址送进桌面（瘦终端侧）**

```
04-15 14:16:15  24448:2072   [I]:  {RedClient::SendVdcAddrPortToAgent:6031} [NestedLogin]addr:https://cvd.teg.cn,port:443
02-04 14:26:38  15336:16812  [I] sfcore [NestedLogin]SetVdcAddrInfo enter
02-04 14:26:38  15336:16812  [I] sfcore [NestedLogin]vdcAddr:https://cvd.teg.cn,port:443
02-04 14:26:18  15336:15076  [E] csclient RegOpenKeyExA failed, PathName(SOFTWARE\Sangfor\SSL\VDI\NestedLogin) err(2)
02-04 14:26:19  15336:15076  [I] csclient [NestedLogin]uEnable:0
```

**读法**：

- **`err(2)` = `ERROR_FILE_NOT_FOUND`，"注册表键不存在"**，不是权限问题。**在从未启用过内嵌登录的机器上，这条 ERROR 必然出现，属正常** [READ]。
- **`csclient.log` 里也会打 `uEnable:0`**（内层客户端自己也读一次开关），**与 `vdshell.log` 的 `uEnable` 是两个进程各读一次，不要当成重复日志** [READ]。
- **内层客户端的 `RegOpenKeyExA` 失败发生在 `uEnable` 读取之前**，因为键不存在直接回退默认值 `0` [READ]。

**（四）`vdshell.log` 中三类失败的确切文案**

| 文案 | 触发条件 | 对应代码 |
|---|---|---|
| `[NestedLogin]nested login switch off` | `enable != 1` | `DesktopProxy.cpp:5201` |
| `[NestedLogin]cs client is exist` | `Global\Sangfor_VDI_CSClient_Singleton_Mutex` 已存在 | `:5207` |
| `[NestedLogin]get csclient path failed,reg(%s),key(%s)` | `SangforCSClientPath` 读不到 | `:5217` |
| `[NestedLogin]current session is not active` | 非活动会话不轮询 | `:5252` |
| `[NestedLogin]not find port, kill timer` | 40 次≈2min 内端口仍未写入 | `:5276` |
| `[NestedLogin]Req AuthCode from VDAgent is timeout...` | 10s 内没收到 `SMT_NESTED_LOGIN_RSP` | `:5047` |

> 日志花括号里的 `:5102`/`:5106` 等是该版本构建的日志标签，**与源码行号不一致**，查源码请以上表为准。

#### 3.25.3 历史案例

| 案例 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| 开关看似已开但仍不生效 | `rvlagent.log` 每次登录都打 `iEnable:0`，`vdshell.log` 打 `nested login switch off` | VDC 控制台未对该用户/该资源组启用嵌套 SBC，下发的 XML 里 `SBCNestConfig enable` 为 0 | 在 VDC 侧开启内嵌登录策略后让用户重新登录（策略随登录下发，不是实时推送） |
| 策略已下发但内层客户端不起 | `uEnable:1` 但无 `cs client is exist` 之外的记录，最终 2 分钟后 `not find port, kill timer` | 外层客户端没把 VDC 端口送进来（`rvlagent.log` 无 `get vdc addr info`），`port` 一直是默认值 `100` | 查瘦终端侧 `rvlsession_*.log` 的 `SendVdcAddrPortToAgent`；`SangforCore.dll` 的 `GetVdcAddrInfo` 是否可用 |
| 内层客户端起不来、反复闪退 | 进程起来即退，或日志 `find VDShell main window failed` | VDShell 主窗口不存在（Shell 未起或类名/标题不匹配），内层找不到入口 | 先按 §3.5 ⑥ 确认 `VDShell.exe` 已起来且 `Accept VDShell connection success` |
| 内层登录卡住不报错 | `vdshell.log` 打 `Req AuthCode from VDAgent is timeout...`，内层界面停在登录前 | 10 秒内未从 `VDAgent.exe` 拿到 `auth_code`；VDAgent 未收到回包或 ▶ `vdc::agentd` 请求失败 | 查 **`vdagent.log`** 有无 `send nested login msg to vdc`；有发送无 `get nested login msg from vdc` 即为 VDC 侧无响应 |
| 内层登录报认证失败 | `csclient.log` `OnLogin login vdi failed` / `get authcode info failed` | `auth_code` 失效或非法（一次性凭据，被复用/超时），或认证任务被拒 | 让用户重新触发内层登录重新取 code；查 ▶ `vdc::mod_twf` 的 `lp_retcode` |
| 内层会话不被时间计划踢下线 | 主会话到点被注销，内层会话仍在 | 内层被正确标记为 `is_nested_client`，**设计上跳过准入检查** | 非故障；若期望内层一并退出，应由外层注销时连带关闭内层客户端 |
| 内层会话被莫名踢下线 | 内层 `AckShutDown` / 日志 `invalid session` | 该连接**未**被识别为 nested，走了主会话的保活与准入检查 | 查 ▶ `vdc::tcmgrd` 是否收到 `NestedClient` 请求；对照 `client is nested client` 日志有无 |

#### 3.25.4 排障指南

**第一步：先确定开关状态，再谈其它。**

```
vdshell.log    搜 [NestedLogin]uEnable
        ├─ uEnable:0 → 功能未启用。去 VDC 开策略，不要往下查
        └─ uEnable:1 → 进入第二步
```

**第二步：按"谁没到位"分三路。**

| 症状 | 判据 | 下一步 |
|---|---|---|
| 内层客户端进程根本没出现 | `uEnable:1` 但无内层进程 | 查 `port` 是否写入（`rvlagent.log` 有 `get vdc addr info`）；查用户是否在线（`current session is not active`） |
| 内层客户端出现但找不到 Shell | `csclient.log` `find VDShell main window failed` | 先修 VDShell（§3.5 ⑥） |
| 内层客户端停在登录前、无报错 | `vdshell.log` `Req AuthCode from VDAgent is timeout...` | 查 **`vdagent.log`** 的 `send nested login msg to vdc` / `get nested login msg from vdc` 这一对 |

**其它要点：**

1. **两个超时要一起看**：内层客户端的 **30 秒**（`HandleInfoThread`）包着 VDShell 的 **10 秒**（等 VDAgent）。**先超的一定是 10 秒那层**，所以 `Req AuthCode ... timeout` 出现时，不要去查内层客户端的 30 秒。
2. **`port` 默认值 `100` 是"未写入"的哨兵值**：`OnGetCheckNestedEnableTimer` 用 `uPort == uDefault(100)` 判断"还没写进来"（`DesktopProxy.cpp:5279-5282`）。**如果 VDC 真的跑在 100 端口上，会被误判为未写入**——这是代码里的一个已知局限 [READ]。
3. **`get vdc addr info` 不代表功能已启用**，只代表外层把地址送进来了；**开关只看 `iEnable` / `uEnable`**。
4. **`RegOpenKeyExA ... err(2)` 是"键不存在"，属正常**；只有在开关本该为 `1` 的机器上出现才是异常。
5. **`cs client is exist`** 常出现在用户注销后又快速重新登录时——上一次的内层客户端还没退干净（单实例互斥未被释放），**等其退出后自动恢复**。
6. **`addr` 与 `addr_vdc` 是两套地址**：前者来自外层客户端，后者来自 VDC 回包；内层优先用 `addr_vdc`，`IsVPNAvailable()` 不通才回退。**"内层连错 VDC"先比这两组注册表值。**
7. **`WM_COPYDATA` 的 `dwData` 是 VDShell 窗口句柄，对不上会被静默丢弃**——表现为内层一直等，日志里却没有任何"收到"的记录。
8. **`AUTH_NESTED` 是独立 job 类型**，不读本地密码；**内层认证失败与"密码错"无关**，不要引导用户改密。
9. **只有首次登录才索取 `auth_code`**（`m_bFirstNestedLogin`）：同一内层会话内断线重连不会再走 ⑥⑦，**此时应看内层客户端自己的重连逻辑，不是本业务的链路**。
10. **VDC 侧 `tcmgrd` 把内层连接标记为 nested 后跳过保活与准入检查**，故**内层不随时间计划被踢是预期行为**，不要当故障处理。

### 3.26 虚拟桌面 UPM / 单点登录（vdesk-upm / vdesk-sso）——本端所承担的部分

#### 3.26.1 业务数据流

**本端只承担这条链路的两端**：登录完成后刷新 UPM 状态界面；SSO 则在会话建立时把用户已登录的凭据上送。**中间全部环节在客户机内**，本端不参与，也不产生对应日志。

```
（UPM —— 本端只做最后一步）
windows::SangforCSClient 完成用户登录
   │
   ▼
 ▶ 客户机内完成配置盘的挂载、还原与状态上报
   │
   ▼
 ▶ vdc::vmmgrd 接收状态（`VM_UPM_*`）并落库
   │
   ▼
windows::SangforCSClient 收到状态刷新界面

（SSO —— 本端只做第一步）
windows::SfSsoXP.dll 采集用户凭据
   │
   ▼
windows::RVLSession 经主通道上送凭据
   │
   ▼
 ▶ 主通道搬运至客户机
   │
   ▼
 ▶ 客户机内完成自动登录
```

> **链路**：UPM：windows::SangforCSClient 登录 -> 客户机内挂载还原与上报 -> ▶ vdc::vmmgrd 落库 -> windows::SangforCSClient 刷新界面；SSO：windows::SfSsoXP.dll 采集 -> windows::RVLSession 上送 -> 客户机内注入并自动登录

#### 3.26.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `SfSsoXP` 相关日志 | `SSO` / `credential` / `sso token` | 凭据采集与上送是否发生 |
| `SangforCSClient` 日志 | `RefreshRC` / `resource` | 登录后资源/状态刷新 |

> **本端看不到 UPM 的挂载与还原日志**：`upmanagement.log` 之类的文件在客户机内产生，不在终端上。**在终端日志里找 UPM 挂载失败必然找不到。**

#### 3.26.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `2024110700172` | 自动登录失败 | VDI 密码太简单，同步修改 Windows 密码时被密码策略拒绝 | 关闭 Windows 密码复杂度要求，或设置更复杂的密码 |
| （LightRAG 汇总） | 登录失效（开机风暴时） | 单点登录通知线程超时时间过短，系统繁忙时启动慢 | 通知线程超时延长至 10 分钟 |

#### 3.26.4 排障指南

1. **UPM 报障先判"是不是本端的问题"**：本端只刷新界面。**若界面根本不刷新，是本端问题；若界面刷了但配置没还原，问题在客户机内，本端日志里不会有任何证据。**
2. **SSO 失败分两步判**：先看 `SfSsoXP` 有没有采集到凭据并上送——**本端没上送，后面必然失败**；本端上送了仍不自动登录，问题在客户机侧。
3. 开机风暴场景下的 SSO 失效是超时问题（案例见上），不是凭据错误，特征是"重试能成功"。
4. **不要用本端日志去判断 UPM/SSO 的最终结果**——本端能证明的只有"采集并上送了"和"界面刷新了"这两件事。

---


### 3.27 客户端升级 / 主题更新 / 电源与快照（client-update / client-themeupdate / vdesk-shutdown…）

#### 3.27.1 业务数据流

**本端实现要点**：更新链路是"拉版本清单 → 比对本地注册表 → 差异则下载安装"。样板日志实证：`SangforUD.exe`（`SangforUpdate` 工程产物）从 `https://<vdc>/com/WindowsModule.xml` 下载清单到 `%TEMP%\UD_WindowsModule.xml`，再逐组件比对（`SangforUpdate.log`）[READ]。主题更新在本端**无需重启**（`OnUpdateThemedWindow`，`SangforCSClientDlg.cpp:713`）[READ]，窗口会即时重建。**注意：清单文件名是 `WindowsModule.xml`，这里的 `Windows` 指本端所属的平台包名，不是终端名的引用。**

```
（升级）
windows::SangforCSClient 登录时触发检查
   │
   ▼
windows::SangforUD.exe 下载 https://<vdc>/com/WindowsModule.xml
   │
   ▼
windows::SangforUD.exe 比对本地注册表组件版本（含 MD5）
   │
   ├─ 一致 → 结束
   └─ 不一致 → 下载对应组件 → 反注册旧 DLL → 安装 → 上报结果
   │
   ▼
windows::SangforUD.exe 通过 SendUpdateResultToQuestor 上报 ▶ vdc::agentd

（主题更新）
windows::SangforCSClient 连接 ▶ vdc::tcmgrd 后取 `<PcTheme enable ThemeMd5 ThemePath>`
   │
   ▼
windows::SangforCSClient 比对远端 md5 与本地主题 md5
   │
   ├─ 相同 → 结束
   └─ 不同 → 下载主题包 → 解压替换 → OnUpdateThemedWindow 即时重建窗口（无需重启）
```

> **链路**：升级：windows::SangforUD.exe 拉 WindowsModule.xml -> 比对注册表 -> 下载安装 -> 上报；主题：windows::SangforCSClient 取 PcTheme -> 比对 md5 -> 下载替换 -> OnUpdateThemedWindow 即时生效

#### 3.27.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `SangforUpdate.log` | `down url https://<vdc>/com/WindowsModule.xml` | 下载版本清单 |
| `SangforUpdate.log` | `{client_curl::DownFile:302}` | 具体下载动作 |
| `SangforUpdate.log` | `SendUpdateResultToQuestor` | 上报更新结果 |
| `csclient.log` | `SangforPromote` | 提权代理参与安装 |

#### 3.27.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| 2024030700006 | 客户端更新失败并导致系统蓝屏 | 天擎安全软件拦截更新流程 | 去掉 TCP 更新逻辑规避 |
| 2024030400043 | 反复更新或更新失败 | 反注册 DLL 失败不清理文件，残留超 256 个上限 | 修改逻辑，反注册失败也清理 |
| 11500 | 反复更新 | VDC 打了通用补丁后组件版本与本地注册表不一致（多 VDC 补丁不同） | 修改 `WindowsModule.xml` 组件版本与注册表一致，无需重启服务 |
| 10973 | Agent 升级后无法自动更新 | 升级前部分虚拟机 Agent 服务未运行 | 修改注册表把 Win10 版本号改为 1709+ 满足安装要求 |
| Q2025112101902 | 手机端应用无法应用内升级 | 通过"应用宝"等第三方渠道安装，渠道包更新机制异常 | 改从 VDC 网页下载安装 |

#### 3.27.4 排障指南

1. 更新类问题先看 `SangforUpdate.log` 有没有下载到 `WindowsModule.xml`。下载失败是网络/代理问题，下载成功但反复更新是版本比对问题。
2. **反复更新**（案例 11500）的判定：日志里同一组件反复出现下载安装，且版本号在两次之间没变。根因在 VDC 侧的清单版本。
3. 主题更新在 windows 上**不需要重启客户端**。若用户反馈"重启后才生效"，说明终端侧实现与源码不符（可能是更老版本），需确认版本。
4. 电源/快照类操作（#55–#57）由客户端发起指令、VDC/VMP 执行，终端侧只等结果；失败时查 VDC 侧而非终端。

---

### 3.28 关闭会话 / 注销 / 退出

#### 3.28.1 业务数据流

**本端实现要点**：注销时 `SangforCSClient` 先清理远程应用进程族，再清理自身状态。清理列表硬编码在 `s_RAppProcesses[]`（`SangforCSClient.cpp:325-334`）[READ]，另一张表 `s_szClearProcess[]` 列出 `SangforServiceClient.exe` / `SangforGNavBar.exe` / `SangforPromote.exe`（`:60-65`）[READ]。

```
windows::SangforCSClient 收到注销请求 / 用户点击注销
   │
   ▼
windows::SangforCSClient ProcessLogoutRequest()
   │
   ▼
windows::SangforCSClient CleanRemoteAppEnvironment 枚举并结束会话进程族：
     RVLSession / SfRemoteAppClient / SfRemoteAppSession / SangforServiceClient
     / SRAPSession / SRAPSession2 / SBCSession
   │
   ▼
windows::SangforCSClient 清理 s_szClearProcess：SangforServiceClient / SangforGNavBar / SangforPromote
   │
   ▼
windows::SangforCore OnLogoutClear 清理登录态（twfid / Cookie）
   │
   ▼
windows::SangforCSClient 回到登录界面
```

> **链路**：windows::SangforCSClient ProcessLogoutRequest -> windows::SangforCSClient CleanRemoteAppEnvironment 结束会话族 -> windows::SangforCore OnLogoutClear 清登录态 -> 回登录界面

#### 3.28.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `csclient.log` | `[Logout] ProcessLogoutRequest()` | 注销开始 |
| `csclient.log` | `[RemoteApp]CleanRemoteAppEnvironment, Find RAPP <pid> - <name>. kill it.` | 逐个结束会话进程 |
| `csclient.log` | `sfcore OnLogoutClear Start/end wait <ms>` | 清理登录态（含耗时，耗时异常长说明有进程未退出） |

#### 3.28.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2025111000933 | 单用户登录失败、重试可成功 | 回调机制问题 | 研发出补丁包 |

> 注销/清理本身缺少独立案例；上述案例与"注销后重登"路径相关，列此备查。

#### 3.28.4 排障指南

1. "注销后还能看到残留会话窗口"说明 `CleanRemoteAppEnvironment` 未杀干净，看日志里是否每个进程都有 `kill it.`。
2. `OnLogoutClear Start/end wait` 耗时过长（样板约 6 秒）说明有进程未响应，会导致注销卡住。
3. 注销后"资源还能打开"通常是登录态未清干净，需检查 `OnLogoutClear exit` 是否出现。

---

### 3.29 windows 不支持 / 不适用的业务

#### 3.29.1 不支持清单与原因

| # | 业务 | 原因 | 证据 |
|---|---|---|---|
| 27 | 虚拟桌面视频重定向（MMR） | 本端无客户端实现（`VDSRAPMMR` 是客户机侧服务端能力，客户端没有消费端） | 总册 §5.3 支持端声明 |
| 28 | 虚拟桌面网页视频重定向（H5MMR） | 本端无此能力 | 总册 §5.4 |
| 29 | 虚拟桌面极域广播 | 本端无此能力 | 总册 §5.5 |
| 30 | 虚拟桌面课表切换 | 本端**不承担终端切课**。本仓里的 `CourseManager` 与 `VDEdu` 作用是在**虚拟机内部**管理课表/远程开机，不属终端侧 | `wins/x86/CourseManager`、`VDEdu/EduRemoteStart` [READ]；总册 §6.1 支持端声明 |
| 33 | 虚拟桌面手写屏（DisplayLink） | 本端无 DisplayLink 专用优化，走普通 USB 映射（见 §3.19） | 总册 §5.8 |
| 45 | 双网切换 | 本端装在通用 PC 上，**没有网卡切换概念** | 总册 §1.6 |
| 48 | 客户机认证 | 本端无整机镜像硬件标识，不支持 | 总册 §1.8 |
| 53 | 虚拟机同步 ip | 本端不承担该业务（链路为 VDC→HCI/VMP→qemu→guest） | 总册 §6.5 |
| 59–62 | VDC 控制台登录 / 查询虚拟机状态 / 通知终端开机 / 同步模板 | VDC 自身业务，与终端无关 | 总册 §7 |
| — | 水印防截屏（PC 防截屏策略） | 本端支持策略但**远程查看必然黑屏**，属设计行为 | 案例 Q2025042702921 同类 |

> **关于 #30 的特别说明**：`wins/x86/CourseManager` 存在且 `VDEdu/EduRemoteStart` 能拉起 `SangforCourseManager.exe EduRemoteStart "<vdi>"`，但这条路径是**虚拟机内的教学管理组件**（`SetNeedRemoteStartStuVDI`，`EduRemoteStart.cpp:12-80`）[READ]，服务于"虚拟机内远程开机/课表管理"，**不是**终端侧的切课实现。**不要因为本仓有 `CourseManager` 就认为本端支持 #30。**

> **链路**：无（本节为不支持项说明，不构成业务链路）
---

## 四、本端专有坑

> 全部按 windows 自身的日志与代码给出判断，不依赖任何其它端的实现。

| 坑 | windows 的表现 | 判读与排障动作 |
|---|---|---|
| **主进程是 IPC 中枢** | `SangforCSClient.exe` 同时是登录窗口、会话管理器、IPC 枢纽 | **主进程退出会清理全部会话**（`CleanRemoteAppEnvironment`，`SangforCSClient.cpp:327-334`） |
| **会话是独立进程** | `RVLSession` / `SBCSession` / `SRAPSession2` / `SfRemoteAppSession` 各自 `.exe` | 会话崩**不会**带走主进程；反之主进程崩必然带走全部会话 |
| **资源类型按字符串判定** | `GetAppType` 在 `s_appInfo` 里匹配 `szSvc`（`WORKSTATION`/`VIRTUALDESK`/`SHAREDESK`/`remoteapp`） | **VDC 上改了资源类型，客户端行为就会变**，不是客户端 bug |
| **Agent 端口是动态的** | `vECAgent` 从 `53430` 起、步长 `11`、7 个候选（`ECAgent/utils.cpp:53-140`） | **按固定端口排查必然找不到**；先从日志 `listen : <port>` 或 `netstat` 拿 |
| **提权依赖 `SangforPromote`** | 提权失败时部分功能静默不可用 | 先确认提权结果，再查功能本身 |
| **USB 规则残留在 `%appdata%`** | `SangforUsb` 连接规则落在用户目录 | **换了用户/机器后规则残留**会导致设备行为与策略不符 |
| **主题更新无需重启** | `OnUpdateThemedWindow` 即时重建窗口 | 更新后**立刻**生效，看不到变化说明更新没到 |
| **剪切板审计本端支持** | 开启后仍可双向同步 | 审计场景下剪贴板异常，**先查审计日志不是通道** |
| **`[CSCM] [MLines]` 是选路唯一入口** | 多路并行探测 + `select` 写集合 | 按 `MLines` 过滤即可看到全部候选线路 |
| **#30 的 `CourseManager` 不属终端侧** | `VDEdu/EduRemoteStart` 是虚拟机内教学管理组件 | **别因为本仓有它就认为支持终端切课** |

---

## 五、待确认项

| # | 事项 | 现状 | 需要什么 |
|---|---|---|---|
| 1 | `SfSpiceSession` 与 `RVLSession` 的代码目录对应关系 | `RVLSession.exe` 由 `SfSpiceSession` 工程产出属推断 | 查 `build.xml` 或安装包文件清单确认 |
| 2 | 本端 MMR 是否真的完全没有实现 | 总册声明本端不支持，但 `VDSRAPMMR/ChromeMMRFilter` 存在于客户机侧（服务端能力） | 确认客户端是否有对应消费端 |
| 3 | `SangforPromote` 提权失败的典型表现 | 未取到专有案例 | 补充案例或源码分析 |
| 4 | 触摸屏方案 A/B 在本端的默认选择策略 | 依据 §5.9 总册推断为方案 A | 需源码或策略文档确认 |
| 5 | `client_srv.log` 中 `[DPI] status` 各取值的完整语义 | 仅确认 `5` = 活动屏 | 需源码枚举 |