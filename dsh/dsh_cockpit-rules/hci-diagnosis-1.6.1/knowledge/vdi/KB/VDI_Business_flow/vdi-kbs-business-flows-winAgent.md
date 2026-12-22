# Windows 虚拟桌面 Agent（winAgent）

> **端名**：`winAgent`｜**代码根**：`wins/x86/vRemoteApp/vDesktopServ/`（`RVLAgent/`、`VDAgent/`、`VDsso/`、`UPM/`、`VDAgentUpdate/`）
> **本册定位**：以 **winAgent（Windows 客户机内的服务端 Agent）为落点**，逐项梳理该端**承担**的业务在本端的实现流程。节点统一写成 `winAgent::<模块> <操作>`；链路上非本端的跳转节点带 **`▶`** 标记。
> **证据分级**：`[READ]` 直接读源码/日志确认；`[KB]` 仅知识库支撑；`[INFER]` 推断。无证据处直写 `[待确认]`。
> **样板环境**：Windows 客户机，日志根 `SFLogs/`（`SYSTEM/` 下按模块分文件）+ `vmtools/`（P2V 侧 `Sfp2v`、`FastIO`）。样板里 `upm.log` 2297 行、`vdsso.log` 1924 行、`rvlagent.log` 16692 行、`vdinit.log` 16239 行、`vdagent.log` 2255 行[READ]。
> **关联文档**：`vdi-kbs-business-flows.md`（总册，按业务）、`vdi-kbs-process.md`（进程矩阵）。

---

## 一、端描述

winAgent **不是面向用户的终端**，而是 **Windows 客户机（虚拟桌面 / 被投递应用的 VM）内部运行的服务端套件**。它部署在虚拟机里、以 SYSTEM 权限常驻，对外的唯一接口是与 VDC 之间的 VD Agent 会话通道；**它自身不弹界面、不产生用户操作**，所有可见行为（桌面、Shell、策略效果）都由它拉起的会话内组件呈现。

> **端边界**：本册只描述 winAgent 自身的进程、日志与业务实现。发起方（用户手上的任何客户端）不在本册范围内；本册也不依赖任何其它端的实现细节。

**winAgent 的六个关键特征**：

第一，**它是一组服务，不是一个进程**。样板日志里能看到的独立日志文件对应这些可执行体：`rvlagent.log`（`RVLAgent.exe`，主服务）、`vdagent.log`（`vdagent.exe`，会话内 Agent）、`vdinit.log`（`vdinit.exe`，会话初始化）、`upm.log`（`upm.exe`/`upmpal`，用户配置管理）、`vdsso.log`（`vdsso.dll` 被宿主加载）、`vdshell.log`（`vdshell.exe`，桌面 Shell）、另有 `rvlservice.log`、`vddisplay.log`、`dvchost.log`、`svolagent.log`、`smpservice.log`[READ]。**"客户机里出问题"要先判断是哪个服务**。

第二，**日志格式是统一的 `MM-DD HH:MM:SS  pid:tid  [级别]:模块  消息 {函数:行号}`**：**级别是单字母 `[I]`/`[E]`/`[W]`，模块名是全小写的日志文件名**（`vdsso`、`upm`、`rvlagent`…），函数锚点在行尾 `{函数名:行号}`[READ]。本册所有"关键字"都按这个形态给出。

第三，**这些服务都在客户机里、都以 SYSTEM 权限跑、且与 `vmtools`（P2V/VTP 侧）配合**。样板里 `vmtools/FastIO/VMToolsAgentAPI/app.log-*` 与 `vmtools/Sfp2v/Log/` 是配套的宿主侧日志，`SangforModulesUpdateServer.exe` 的日志在 `Sfp2v/Log/<日期>/` 下、**用 UTF-16LE 编码**（直接 `cat` 会看到乱码或空行）[READ]。

第四，**UPM、单点登录、虚拟机同步 IP、agent 升级这四条业务都由本端承载**。它们的实现主体是客户机内的服务，外部只负责"发起请求 / 提供凭据"，因此判断问题必须落到本端的日志与代码上。

第五，**日志里大量出现"失败但正常"的形态**。样板里 `vdinit.log` 的 `Failed to OpenProcess(process id = N),error code = N.` 有 **1035 条**、`VDShell create failed, try create again` 有 **1002 条**；`rvlagent.log` 的 `[monitor]guest display device index N exceed the monitors of client, so detached` 有 472 条[READ]。**这些是轮询/重试的正常表现**，逐条读会把注意力带偏。

第六，**客户机里的时间基准来自 VDC**，而校时、策略下发、升级下发全部复用 `vdagent` 与 VDC 之间的同一条会话通道。**"策略/升级/SSO 都不生效"时，第一个要查的是这条通道通不通，而不是各业务自己的逻辑。**

第七，**进程不是一条单链，而是两条线挂在 Windows 的会话事件上**：服务线是 `SCM → vdservice.exe →（以用户身份）→ RVLAgent.exe`；会话线是 `SCM → VDAgent.exe`（自身即服务，监听 `WTS_SESSION_LOGON`）`→ VDInit.exe/VDInit64.exe → VDShell.exe`。另有 `upm.exe` 作为**并行服务**，靠 Winlogon 回调干活。**`VDInit` 的父进程是 `VDAgent`，不是 `RVLAgent`——这是本端最容易搞错的一处归属**（源码 `VDAgent/ShellMsgHandler.cpp:925-980`）。**"桌面起不来"必须按系统进程阶段逐层定位**（§3.5），不能一上来就怀疑具体业务。

---

## 二、关键进程列表

> **本节只列 winAgent（Windows 客户机内）的组件**。VDC、应用服务器、宿主层组件不在本表。

### 2.1 角色总览与启动关系

| 角色 | 进程 / 模块（源码名） | 形态 | 日志 | 缺失时的表象 |
|---|---|---|---|---|
| ⓪ 服务宿主 | **`vdservice.exe`**（服务名 `RVLService`，显示名 `RVLAgent`） | Windows 服务（SYSTEM，`SERVICE_AUTO_START`，加载组 `Pointer Port`） | `SYSTEM/vdservice.log` | **`RVLAgent.exe` 不会被拉起**，后续全部链路不通 |
| ① 主服务 | **`RVLAgent.exe`** | 会话内进程（由 ⓪ 在 `Winsta0\default` 里拉起） | `SYSTEM/rvlagent.log` | 会话侧通道全断、显示器策略失效 |
| ② 会话初始化 | **`VDInit.exe`** / **`VDInit64.exe`** | 由 ③ `VDAgent` 按会话拉起（`WM_LAUNCH_VDINIT` → `CreateSysProcessInSession`） | `SYSTEM/vdinit.log` | 桌面 Shell 起不来、黑屏 |
| ③ 会话内 Agent | **`VDAgent.exe`** | Windows 服务（`SERVICE_AUTO_START`，注册 WTS 会话通知），**`VDInit` 的实际拉起者**；另负责向 VDC 取 `auth_code`（§3.6） | `SYSTEM/vdagent.log` | 客户机自检失败、剪贴板/分辨率/策略异常；**`VDInit` 完全不被拉起**；内嵌登录卡在取 `auth_code` |
| ④ 桌面 Shell | **`VDShell.exe`** | 会话内 Shell（③/② 创建） | `SYSTEM/vdshell.log` | 桌面图标/任务栏异常 |
| ⑤ 用户配置管理 | **`upm.exe`** / `upmpal` | Windows 服务 + 会话内 DLL | `SYSTEM/upm.log` | **UPM 策略不生效**（§3.1） |
| ⑥ 单点登录 | **`vdsso.dll`** | 被 winlogon/凭据提供程序加载 | `SYSTEM/vdsso.log`（另有 `sangfor/vdsso.log`） | **SSO 不自动填充/不自动登录**（§3.2） |
| ⑦ Agent 升级 | **`VDAgentUpdate.exe`** | 一次性服务 | 无独立日志（看 `vmtools/Sfp2v/Log/`） | **agent 版本停在旧版**（§3.4） |
| ⑧ 辅助 | `VDMonitor.exe`（`vddisplay`） / `dvchost` / `svolagent` / `smpservice` / `EduMsgChannel.exe` | 服务或会话内进程 | 同名 `.log` | 显示/动态通道/安全策略/教育通道 |

> **源码名与日志名不一样，现场容易对不上**：可执行体是 `RVLAgent.exe` / `VDAgent.exe` / `VDInit.exe` / `VDShell.exe`（`ProtoServerInternal.h:236/290/514/546`），日志文件却是 `rvlagent.log` / `vdagent.log` / `vdinit.log` / `vdshell.log`。**查进程用前者，查日志用后者。**[READ]

```mermaid
graph TD
    SCM[Windows SCM] --> VDS[vdservice.exe<br/>RVLService]
    SCM --> UPM[upm.exe<br/>用户配置管理服务]
    SCM --> AU[VDAgentUpdate.exe<br/>一次性]
    SCM --> VDAG[VDAgent.exe<br/>自身即服务]
    VDS -->|CreateProcessAsUser| RVA[RVLAgent.exe<br/>主服务进程]
    VDAG -->|WTS 会话事件 / ExplorerCreateEvent<br/>WM_LAUNCH_VDINIT| INIT[VDInit.exe + VDInit64.exe]
    INIT -->|CreateProcess| SH[VDShell.exe<br/>桌面 Shell]
    INIT -->|ReloadInitPlugins| EDU[EduMsgChannel.exe]
    INIT --> PCS[PCS 打印子系统]
    INIT -.->|等 ParseUserPolicyFinishedEvent| UPM
    VDAG --> SSO[vdsso.dll<br/>登录时被 winlogon 加载]
    UPM -->|upmpal| PAL[会话内 DLL]
    UPM -->|FindWindow + PostMessage<br/>窗口类 Sangfor VDesktop Agent| VDAG
    VDAG <-->|VD Agent 通道| VDC[▶ vdc::vmmgrd<br/>状态机 VM_AGENT_*]
```

> **最重要的结构事实**：**拉起 `VDInit` 的是 `VDAgent`，不是 `RVLAgent`**——`VDAgent` 自己是服务（`SERVICE_AUTO_START`，注册 WTS 会话通知），收到 `WTS_REMOTE_CONNECT`/`WTS_SESSION_LOGON` 后发 `WM_LAUNCH_VDINIT` 拉起 `VDInit`（`VDAgent/WtsMsgHandler.cpp:142-147`、`ShellMsgHandler.cpp:925`）。`RVLAgent.exe` 也不由 SCM 直接启动——SCM 启动 `vdservice.exe`，它再以 `Winsta0\default` 会话内进程的方式拉起 `RVLAgent.exe`。**所以"服务状态是运行中"（指的是 `RVLService`）并不代表 `RVLAgent.exe` 在跑**；同理，**`RVLAgent` 正常也不代表 `VDInit` 会被拉起——那要看 `VDAgent`**。完整时序见 **§3.5 虚拟机启动流程**。

### 2.2 ⓪ 服务宿主 —— `vdservice.exe`（服务名 `RVLService`）

| 项 | 内容 |
|---|---|
| 形态 | Windows 服务，`SERVICE_AUTO_START`，以 SYSTEM 运行，**加载组 `Pointer Port`**（`vdservice.cpp:36/39/470-472`）[READ] |
| 日志 | `SFLogs/SYSTEM/vdservice.log` |
| 职责 | 只有一件事：**把 `RVLAgent.exe` 拉进用户会话**（`Winsta0\default`），并在会话断开/重连时重新拉起 |
| 关键源码 | `wins/x86/vRemoteApp/vDesktopServ/RVLAgent/vdservice/vdservice.cpp`（`launch_agent`） |
| 排障要点 | **服务管理器里"`RVLAgent` 正在运行"指的是它**。`RVLAgent.exe` 是它拉起的会话内进程，**两者要分别查** |

### 2.3 ① 主服务 —— `RVLAgent.exe`

| 项 | 内容 |
|---|---|
| 日志 | `SFLogs/SYSTEM/rvlagent.log`（样板 16692 行）[READ] |
| 职责 | 与 VDC 的常驻通道、显示器拓扑下发、用户策略落地到注册表、动态虚拟通道宿主 |
| 关键源码 | `wins/x86/vRemoteApp/vDesktopServ/RVLAgent/`（工程 `vdagent/vdagent.vcxproj`，产出 `RVLAgent.exe`，日志 `rvlagent.log`）。**同名 C++ 类 `VDAgent` 也在这个工程里，但它属于 `RVLAgent.exe`，不是 `VDAgent.exe`** |
| 高频日志 | `[monitor]dev \\.\DISPLAYN - rect(...)`（1863）、`[UserPolicy]recv VD_AGENT_USER_POLICY from client`（421）、`[UserPolicy]handle_user_policy enter`（421）、`Set key ok(N)`（240）[READ] |
| 排障要点 | **`Set key ok`/`delete key` 是策略真正落到注册表的证据**，481 条合计——**没有这两行就是"策略到了但没写进去"** |

### 2.4 ③ 会话内 Agent —— `VDAgent.exe`

| 项 | 内容 |
|---|---|
| 日志 | `SFLogs/SYSTEM/vdagent.log`（样板 2255 行）[READ] |
| 职责 | 客户机自检（AgentCheck）、向 VDC 上报自检结果、异常上报、桌面重定向路径检查、SSO 登录模式查询 |
| 高频日志 | `[ReportAgentCheckResult]agentCheckResult=AGENT_CHECK_RESULT_OK,...`（214）、`recv agent exception report reply msg from vdc`（214）、`[AgentCheck]wait explorer startup done`（212）、`[AgentCheck]logon user name is sangfor`（212）[READ] |
| 排障要点 | **`agentCheckResult=AGENT_CHECK_RESULT_OK` 是客户机自检通过的判据**；不是 OK 就在 `agent check error list begin/end` 之间找原因 |

### 2.5 ② 会话初始化 —— `VDInit.exe` / `VDInit64.exe`

| 项 | 内容 |
|---|---|
| 日志 | `SFLogs/SYSTEM/vdinit.log`（样板 16239 行，**本端日志量最大**）[READ] |
| 职责 | 用户登录后的会话初始化：拉起 `vdshell`、下发 GPO、初始化打印（PCS）、拉起教育通道 `EduMsgChannel.exe`。**由 `VDAgent` 经 `WM_LAUNCH_VDINIT` 拉起**（见 §3.5 ⑤⑥） |
| 高频日志 | `Failed to OpenProcess(process id = N),error code = N.`（1035）、`VDShell create failed, try create again`（1002）、`[PCS]###### PCSInit is ok #######`（353）、`gpo write finish, result N`（677）、`CreateProcess(...EduMsgChannel.exe) successful,PID = N`（365）[READ] |
| 排障要点 | **`VDShell create failed, try create again` + `Failed to OpenProcess` 是同一次重试的两面**（一个等进程、一个建 Shell），**成对出现是正常重试**；要看的是**最终有没有 `vdshell` 进程** |

### 2.6 ⑤ 用户配置管理 —— `upm.exe`

| 项 | 内容 |
|---|---|
| 日志 | `SFLogs/SYSTEM/upm.log`（样板 2297 行）[READ] |
| 职责 | **UPM（用户配置文件管理）**：登录时拉取策略、决定是否漫游用户配置、与 `vdagent` 交互 |
| 关键源码 | `wins/x86/vRemoteApp/vDesktopServ/UPM/`（`CUPMWorker::RequestPolicy`、`CUPMWorker::WaitForPolicyEvent`、`CUPMWorker::NotifyPolicyArrived`、`CUPManagementModule::OnUserLogonNotify`） |
| 排障要点 | 见 **§3.1**（分"开机登录策略同步"与"关机前策略备份"两部分），**本端最有价值的日志都在这个文件里** |

### 2.7 ⑥ 单点登录 —— `vdsso.dll`

| 项 | 内容 |
|---|---|
| 日志 | `SFLogs/SYSTEM/vdsso.log`（1924 行）+ `SFLogs/sangfor/vdsso.log`（同一模块的**进程内视角**，含 HRESULT）[READ] |
| 职责 | 被登录流程加载，读注册表里的 SSO 登录模式，决定是否用客户端传来的凭据自动登录 |
| 关键源码 | `wins/x86/vRemoteApp/vDesktopServ/VDsso/`（`SSOComm.cpp` 的 `GetSSOLoginMode`） |
| 高频日志 | `{GetSSOLoginMode:88} query sso loginmode key : N`（**1396**）、`{DllGetClassObject:157} enter`（404）、`spdlog create logger:vdsso level: info success.`（124）[READ] |
| 排障要点 | **`query sso loginmode key : <n>` 的 n 就是当前的 SSO 模式**（样板恒为 `0` = 未启用）。**SSO 不生效第一步就看这个数** |

### 2.8 ⑦ Agent 升级 —— `VDAgentUpdate.exe`

| 项 | 内容 |
|---|---|
| 形态 | **一次性服务**：由 VDC 指令置位后运行，装完把自己禁用 |
| 关键源码 | `wins/x86/vRemoteApp/vDesktopServ/VDAgentUpdate/VDAgentUpdate.cpp`（`InstallAgentUpdate`） |
| 触发链 | `▶ vdc::agentd` 下发 → `VDAgent/VpnMsgHandler.cpp` 的 `OnDownloadAgentUpdate`（`:1015`）→ 状态置 `VDS_DESKTOP_DOWNLOAD_UPDATES` → 下载 → 置 `VDS_DESKTOP_INSTALL_UPDATES` → `VDAgentUpdate` 起来执行 |
| 升级包路径 | **注册表** `REG_VDESKTOP_VERSIONW` 下的 `REG_KEY_VDSERVER_FILEPATHW`（`ProtoServerInternal.h:740/875`）[READ] |
| 排障要点 | 见 **§3.4**，**关键在四个状态码** |

### 2.9 ④⑧ 桌面 Shell 与辅助

| 组件 | 职责 | 日志证据 |
|---|---|---|
| `vdshell.exe` | 会话桌面 Shell（图标/任务栏/开始菜单） | `SYSTEM/vdshell.log` |
| `vddisplay` | 显示驱动侧 | `SYSTEM/vddisplay.log` |
| `dvchost` | 动态虚拟通道宿主 | `SYSTEM/dvchost.log` |
| `rvlservice` | 辅助服务 | `SYSTEM/rvlservice.log` |
| `svolagent` | 安全策略/平台 RPC | `SYSTEM/svolagent.log`（样板全为 `Connect platform rpc server failed`，是**宿主 RPC 未就绪**的常态） |
| `smpservice` | 会话管理 | `SYSTEM/smpservice.log` |

---

## 三、关键业务流程

### 3.0 业务总览表

本册收 **winAgent 承担**的业务。五项业务的共同点是：**执行主体在客户机内的服务里，外部只是触发方**。另加两节与业务强相关但性质不同的内容——**虚拟机启动流程**（进程与系统组件的装配时序）与**客户机自检/显示器策略**（日常排障量最大的噪声源）。

| # | 业务 | 章节 | 本端要点 |
|---|---|---|---|
| 50 | **UPM 用户配置管理**（**开机登录策略同步** / **关机前策略备份** 两部分） | §3.1 | `PocilyStatus` / `SendToVdcFailed` / `OnUserLogoffNotify` |
| 51 | **虚拟桌面单点登录（SSO）** | §3.2 | `vdsso.dll` 的 `query sso loginmode key` |
| 53 | **虚拟机同步 IP** | §3.3 | `vdagent` 的 `send_guest_ip4_mac_address` / `VD_AGENT_GUEST_ADDRESS` |
| 54 | **agent 升级** | §3.4 | 四状态码 → `VDAgentUpdate` → 注册表路径 |
| — | **虚拟机启动流程**（按 Windows 系统进程分层的模块时序） | §3.5 | `smss`→`wininit`→`logonUI`→`winlogon`→`userinit`→`explorer`，titan/`vdservice`/`RVLAgent`/`VDAgent`/`VDInit`/`VDShell`/`upm` 各归其位 |
| 49 | **内嵌登录**（本端执行侧） | §3.6 | `[NestedLogin]iEnable` / `SBCNestConfig` / `BeginLaunchCSClient` / `AMT_GET_VM_SSO_INFO_REQ` |
| — | 附：客户机自检与显示器策略 | §附 3.7 | `AgentCheck` / `[monitor]`（不属于上述四项，但排障量最大） |

---

### 3.1 UPM 用户配置管理（#50）

#### 3.1.1 业务数据流

UPM 的思想是**"用户配置不留在本机"**：每次登录把配置拉下来，每次退出把配置推回去。因此它天然分成两半——

- **开机登录时：策略同步**（下行）。把"该用户该怎么用"的策略拉下来，再把用户配置从个人盘还原到本机。
- **关机前：策略备份**（上行）。把本机上的用户配置回写到个人盘，保证下次登录能拿到。

两半共用同一条 VD Agent 通道，但**触发者、执行者、失败形态完全不同**，排障必须分开看。

**（一）开机登录时：策略同步**

```
▶ vdc::policymgrd 下发用户策略（`upm_settings`）
  → winAgent::RVLAgent 经 SPICE 主通道收到 VD_AGENT_USER_POLICY（rvlagent.log）
  → winAgent::RVLAgent handle_user_policy（[UserPolicy]handle_user_policy enter）
        → 把策略逐项写注册表（Set key ok / delete key）
  → winAgent::upm CUPMWorker::RequestPolicy（向 VDAgent.exe 要策略，`vdagent.log`）
        → CUPMWorker::WaitForPolicyEvent（等策略到达）
              ├─ 成功 → NotifyPolicyArrived
              └─ 失败 → PocilyStatus is 3 (GET_FAILED) + SendToVdcFailed
  → CUPManagementModule::OnUserLogonNotify（Winlogon 登入通知）
  → 等个人盘就绪 → StartSync(DOWNLOAD) 把用户配置从个人盘还原到本机
  → 【TL 模式】CFslogixWorker::ProcessFslogixTask（FSLogix 容器挂载）
  → 用户配置就绪 → 桌面可用
```

> **链路**：▶ vdc::policymgrd 下发策略 → ▶ vdc::vmmgrd 经 HCI 投递到客户机 → winAgent::RVLAgent（收 `VD_AGENT_USER_POLICY` → `handle_user_policy` → `Set key ok`，`rvlagent.log`）→ winAgent::upm（`RequestPolicy` → `WaitForPolicyEvent` → `OnUserLogonNotify`）→ 个人盘就绪 → `StartSync` 还原 → 桌面可用

**（二）关机前：策略备份**

```
（路径 A：用户注销 / 关机 —— Winlogon 通知链）
winlogon 发出登出通知
  → CUPManagementModule::OnUserLogoffNotify（onUserLogoffNotify start）
        ├─ UPM 功能关闭 → 直接返回（不备份）
        ├─ 找不到该会话的 UserData → LOGERROR "not query session:%u userData, not process"
        │                            （upm 服务在该用户登录期间重启过 → 会话上下文丢失）
        └─ 正常：
              1. RemoveFilePolicyToDriver()   ← 先把文件策略从 minifilter 驱动撤掉
              2. RegBackUp()                  ← 回写 HKCU 注册表到个人盘（:1362）
              3. CopyUsrclassTask(CopyToPersonDisk)  ← 回写 UsrClass.dat（:1366）
              4. DeleteUserData(sessionid)    ← 释放会话上下文
  → 登出放行

（路径 B：定时备份 —— 不依赖登出）
CUPManagementModule::StartUsersRegBackup（服务装配时启动一次）
  → 到期 → DealWithRegbackupTask → 按策略备份当前用户注册表
  ※ 兜底路径：防止关机流程被跳过（断电、强杀）导致配置丢失
  ※ 前置条件是策略已到达；样板里因策略未到，全部以 CheckPolicyArrived failed 放弃
```

> **链路**：winlogon 登出通知 → winAgent::upm（`OnUserLogoffNotify` → `RemoveFilePolicyToDriver` → `RegBackUp` → `CopyUsrclassTask(CopyToPersonDisk)` → `DeleteUserData`）→ 配置写入个人盘；兜底：winAgent::upm（`StartUsersRegBackup` → `DealWithRegbackupTask`）定时备份

**关键实现点**：

- **两半的失败面完全不同**：登录失败是**拿不到策略**（`PocilyStatus is 3`），表现为"桌面像新装的"；备份失败是**根本没执行**（`onUserLogoffNotify start` 之后直接跳到别的进程日志），表现为"这次设置下次登录就没了"。**看到"配置丢了"要先问：是登录没拉下来，还是退出没推上去。**
- **策略有两条落地路径，必须分开看**：`RVLAgent` 负责**把策略写进注册表**（`Set key ok(N)` / `delete key N`），`upm` 负责**判断策略能不能用**。**"策略生效了但 UPM 没动作" = 写进去了但 upm 判断为不可用**；**"注册表里根本没键" = RVLAgent 侧没收到或没写**。[READ]
- **`onUserLogoffNotify` 的提前返回是备份丢失的头号原因**：`not query session:N userData, not process` 表示 `upm.exe` 在自己这次生命周期里没记录该会话（服务在用户登录期间重启过）。**服务重启 = 会话上下文丢失 = 该用户这次退出不备份。**[READ]
- **`StartUsersRegBackup` 的定时备份是兜底，不是主路径**。样板日志里它的 67 条记录全部是 `CheckPolicyArrived failed, not process`——**策略都没到，定时备份也不会真正执行**。[READ]
- **`PocilyStatus` 的拼写错误是原样**（`Pocily` 不是 `Policy`），grep 必须照拼错写。[READ]
- **`GET_FAILED`（值 3）会触发一次重试**：伴随 `WaitForPolicyEvent failed, SendToVdcFailed, retry again`，紧接着重新 `RequestPolicy`。**样板中 50 次 `3` 之后基本都有一次 `1`（成功）**——所以"偶发 `GET_FAILED`"是正常抖动，**"反复 `3` 且始终没有 `success`"才是上行真的不通**。
- **周期性出现是正常现象**：`NotifyPolicyArrived` 在样板里出现 101 次（`PocilyStatus is 1` 51 次、`is 3` 50 次），`nUserLogonNotify start` 61 次、`OnUserLogoffNotify start` 46 次。**同一次会话内策略会被重复询问（含重试），条数不等于登录次数。**[READ]
- **FSLogix 是 TL 模式下的实现**：`CFslogixWorker::ProcessFslogixTask` 是 UPM 的一种后端（用 FSLogix 容器承载用户配置文件）。**日志里出现它说明该客户机走的是 FSLogix 后端**，此时排障要连 FSLogix 侧一起看，且**个人盘同步那一步可能被 FSLogix 容器替代**。
- **个人盘是配置的真实载体**：`upm` 通过注册表 `VDI_DISK_DRIVERLETTERW` 取个人盘盘符（`GetPersonDiskDir`），并在 `WaitPersonDiskArrived` 里等它挂载完成。**个人盘没挂上，同步一定失败**——这一步在 `vdagent` 侧（客户机磁盘服务），不在 `upm` 里。

#### 3.1.2 关键日志

**（一）策略同步（登录侧）**

```
03-21 12:33:19   3124:4728   [I]:upm  {CUPManagementModule::OnUserLogonNotify:1000} nUserLogonNotify start, sessionid:1, threadid:4728
03-21 12:33:19   3124:4728   [I]:upm  {CUPMWorker::RequestPolicy:955} Send query upm policy message to vdagent
03-21 12:33:19   3124:4644   [I]:upm  {CUPMWorker::NotifyPolicyArrived:142} NotifyPolicyArrived PocilyStatus is 1(0:UNKNOW 1:DISENABLE 2:ENABLE 3:GET_FAILED)
03-21 12:33:19   3124:4728   [I]:upm  {CUPMWorker::WaitForPolicyEvent:1005} WaitForPolicyEvent success,upm funtion is 1(1:disenable 2:enable)
```

**策略没取到时是"重试一次"的形态**（样板实测，同一秒内）：

```
03-21 16:48:11   4088:4740   [I]:upm  {CUPMWorker::NotifyPolicyArrived:142} NotifyPolicyArrived PocilyStatus is 3(0:UNKNOW 1:DISENABLE 2:ENABLE 3:GET_FAILED)
03-21 16:48:11   4088:4788   [I]:upm  {CUPMWorker::WaitForPolicyEvent:1011} WaitForPolicyEvent failed, SendToVdcFailed, retry again
03-21 16:48:12   4088:4788   [I]:upm  {CUPMWorker::RequestPolicy:955} Send query upm policy message to vdagent      ← 重试
03-21 16:48:12   4088:4740   [I]:upm  {CUPMWorker::NotifyPolicyArrived:142} NotifyPolicyArrived PocilyStatus is 1(0:UNKNOW 1:DISENABLE 2:ENABLE 3:GET_FAILED)
03-21 16:48:12   4088:4788   [I]:upm  {CUPMWorker::WaitForPolicyEvent:1005} WaitForPolicyEvent success,upm funtion is 1(1:disenable 2:enable)
03-21 16:48:12   4088:4788   [I]:upm  {CFslogixWorker::ProcessFslogixTask:20} [FslogixPolicy]Start process fslogix policy
```

> **注意 `nUserLogonNotify`（少了一个 `O`）与 `upm funtion`（少了个 `c`）都是源码里的原样拼写**，grep 必须照错拼写。

配套看 `rvlagent.log`（策略是否写进注册表）：

```
03-21 12:02:04  516:2880   [I]:rvlagent  [UserPolicy]recv VD_AGENT_USER_POLICY from client
03-21 12:02:04  516:2880   [I]:rvlagent  [UserPolicy]handle_user_policy enter
03-21 12:02:04  516:2880   [I]:rvlagent  Set key ok(1)
03-21 12:02:04  516:2880   [I]:rvlagent  delete key 2
```

**`WaitForPolicyEvent success,upm funtion is N` 是登录侧最有价值的一行**：`1` = UPM 功能关闭（`disenable`，源码错拼），`2` = 启用。**这一行说明"策略已经判定完毕"，之后才有个人盘还原。**

> **`GET_FAILED` 不等于失败终态**：`SendToVdcFailed` 后面跟的是 `retry again`，**下一条就是新的 `RequestPolicy`**。样板里 `PocilyStatus is 3` 50 次、`PocilyStatus is 1` 51 次，**几乎一一对应——绝大多数"取不到"在重试后就成功了**。所以判据是**"有没有最终走到 `WaitForPolicyEvent success`"**，而不是"有没有出现过 `GET_FAILED`"。

**（二）策略备份（退出侧）**

退出时的第一条日志（样板实测，**注意它没有换行符，后面的日志直接粘上来**）：

```
03-21 14:06:11   3124:1316   [I]:upm  {CUPManagementModule::OnUserLogoffNotify:1130} CUPManagementModule::onUserLogoffNotify start03-21 16:48:10   4088:4092   [I]:upm spdlog module [upm] is executable process default logger.
                                                     ↑ 这一行在这里结束，紧接着就是 2 小时后新进程的第一行日志
```

**这条日志本身就是最好的判据**：`onUserLogoffNotify start` 之后**直接跟了另一个 pid 的启动日志**，说明 `upm` 服务在这次退出后重启了——**下一次退出必然报 `not query session`，该用户整段配置不会备份。**

两种**不备份**的情形（**都不会报 ERROR 级别之外的结论，极易漏读**）：

```
（服务在该用户登录期间重启过 → 会话上下文丢了）
03-21 ...   [E]:upm  {CUPManagementModule::OnUserLogoffNotify:1351} not query session:1 userData, not process
03-21 ...   [I]:upm  {CUPManagementModule::OnUserLogoffNotify:1374} CUPManagementModule::onUserLogoffNotify end ...

（UPM 功能关闭）
03-21 ...   [I]:upm  ... UPM function is disabled, not need backup
```

**读法**：

- **`not query session:1 userData, not process` 是 ERROR 级别**（`LOGERROR`，源码 `:1351`），但它的含义不是"备份失败"，而是"**根本没有可备份的会话上下文**"。样板里 46 次登录对应 42 条这个错误——**绝大多数退出都没有真正备份**。
- **`onUserLogoffNotify start` 是"开始备份流程"的唯一入口行**。**没有这一行 = 这次退出连备份流程都没进。**
- **`onUserLogoffNotify start` 这一行不带换行符**（日志 format 里缺 `\n`），下一条日志会直接粘在它后面。**grep 用 `OnUserLogoffNotify`，不要按行首匹配时间戳。**
- **注销侧没有 `StartSync`**：备份靠 `RegBackUp` + `CopyUsrclassTask` 两个动作完成，**不要按"上传同步"的思路去 grep `StartSync`**（`StartSync` 只在登录侧还原时调用，`UPMWorker.cpp:444`）。

**读法（本端 UPM 的分层判据）**：

| 要判断的事 | 看哪里 | 判据 |
|---|---|---|
| 登录时策略有没有收到 | `rvlagent.log` | `[UserPolicy]recv VD_AGENT_USER_POLICY from client` |
| 策略有没有写进注册表 | `rvlagent.log` | `Set key ok(N)` / `delete key N` |
| `upm` 认为策略能不能用 | `upm.log` | `PocilyStatus is <n>`；**关键看最终有没有 `WaitForPolicyEvent success`**（`3` 会重试） |
| 上行到 VDC 通不通 | `upm.log` | `SendToVdcFailed, retry again`；**重试后仍失败才算真不通** |
| 登录通知有没有进来 | `upm.log` | `OnUserLogonNotify` |
| 退出时走没走备份 | `upm.log` | `OnUserLogoffNotify` 之后有没有 `User:<name> logoff` / `... end ...`（中途被打断 = 没备份） |
| 为什么没备份 | `upm.log` | `not query session:N userData, not process`（服务重启）或 UPM 功能关闭 |
| 兜底备份有没有跑 | `upm.log` | `StartUsersRegBackup`；其后带 `CheckPolicyArrived failed` = 放弃 |

> **`recv VD_AGENT_USER_POLICY from client` 里的 "from client" 是协议视角**：这里的 "client" 指**发起侧（VD Agent 会话通道的对端）**，不是本机。**不要被这个词误导成本地进程间通信。**

#### 3.1.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 用户登录后桌面是"新桌面"，个人配置全丢（**登录侧**） | `upm.log` 反复 `PocilyStatus is 3 (GET_FAILED)` + `SendToVdcFailed, retry again`，**且始终没有 `WaitForPolicyEvent success`** → 按"无 UPM"处理 | 先修客户机到 VDC 的上行（这不是 UPM 问题）；策略到达后重新登录验证 |
| （LightRAG 汇总） | UPM 策略改了但客户机没变（**登录侧**） | `rvlagent.log` 有 `recv VD_AGENT_USER_POLICY`，但**没有 `Set key ok`** | 查 `RVLAgent` 写注册表的权限（服务未以 SYSTEM 运行会导致写失败） |
| （LightRAG 汇总） | 用户这次改的设置，下次登录全没了（**备份侧**） | `OnUserLogoffNotify` 未走到 `end`；常见是 `not query session:N userData, not process`（`upm` 服务在登录期间重启过） | 查 `upm` 服务是否异常重启；确认关机流程完整走完（不是强制断电） |
| （LightRAG 汇总） | 每次关机都丢最后一段时间的设置（**备份侧**） | 只依赖登出通知备份，关机流程被跳过；`StartUsersRegBackup` 定时兜底未生效 | 确认定时备份在跑；关机前留足同步时间 |
| （LightRAG 汇总） | FSLogix 后端下配置漫游慢（**后端差异**） | `CFslogixWorker::ProcessFslogixTask` 阶段耗时长 | 查 FSLogix 容器存储（网络盘）性能；与 UPM 逻辑无关 |

#### 3.1.4 排障指南

**先分两半**。用户说"配置丢了"，第一个问题永远是：**是这次登录没拉下来，还是上次退出没推上去？**

- **上次退出没推上去** → 查**备份侧**：`OnUserLogoffNotify` → 有没有 `... end ...` → 有没有 `not query session:N userData, not process`。
- **这次登录没拉下来** → 查**同步侧**：按下面四层顺序走。

**同步侧四层顺序**（不要跳步）：

1. **策略收到没有**：`rvlagent.log` 的 `recv VD_AGENT_USER_POLICY from client`。
2. **策略写进去没有**：`Set key ok(N)` / `delete key N`。
3. **`upm` 认为能不能用**：`PocilyStatus is <n>`；先看它会不会重试成功，**反复 `3` 且无 `success` 才去修通道**。
4. **登录通知有没有进来**：`OnUserLogonNotify`；进来了才谈"个人盘还原"。

其他要点：

1. **`PocilyStatus is 3 (GET_FAILED)` 是"重试一次"的信号，不是结论**；真正要判的是**有没有走到 `WaitForPolicyEvent success`**。反复 `3` 时再查网络上行。
2. **grep 用拼写错误原样**：`PocilyStatus`、`upm funtion`（都是源码里的错拼）。
3. **`OnUserLogoffNotify` 之后没有 `... end ...`，先找 `not query session:N userData, not process`**——这不是配置错误，是 `upm` 服务生命周期问题。
4. **个人盘没挂上时同步一定失败**：`GetPersonDiskDir` 取盘符、`WaitPersonDiskArrived` 等挂载，**这一步归客户机磁盘服务，不归 `upm`**；`upm` 只会在超时后失败。
5. **`upm.log` 只有 2297 行**，是整份读也可行的规模，UPM 问题建议全量读完再下结论。

---

### 3.2 虚拟桌面单点登录（#51）

#### 3.2.1 业务数据流

SSO 的**执行在客户机内的登录流程**里：`vdsso.dll` 被 winlogon/凭据提供程序加载，读注册表里的 SSO 登录模式，决定是否用客户端传来的凭据直接登录。

```
▶ vdc::policymgrd 在用户策略里下发 SSO 配置
  → winAgent::RVLAgent handle_user_policy → 写注册表
  → 【用户登录】winlogon 加载 winAgent::vdsso.dll
        → DllGetClassObject:157（凭据提供程序被创建）
        → GetSSOLoginMode:88（读注册表 SSO 登录模式）
              → query sso loginmode key : <n>
                  n = 0 → 不启用（样板恒为 0）
                  n ≠ 0 → 启用，按模式用客户端凭据登录
  → 登录成功（或回落到手动输入）
```

> **链路**：▶ vdc::policymgrd 下发 SSO 配置 → winAgent::RVLAgent 写注册表 → winlogon 加载 winAgent::vdsso.dll → `GetSSOLoginMode`（读模式）→ 按模式自动登录

**关键实现点**：

- **`query sso loginmode key : <n>` 是本端 SSO 的唯一开关证据**。样板 1396 条**全是 `0`**，即**这台客户机的 SSO 从未启用**。**"SSO 不生效"在样板场景下不是 bug，是配置没下。**[READ]
- **`GetSSOLoginMode` 会在一秒内被调用十几次**（样板同一秒 12 次）——这是凭据提供程序被枚举的正常行为，**不是重复登录**。[READ]
- **`sangfor/vdsso.log` 里的 HRESULT 是"COM 注册失败"类信息**：样板里出现 `-2147221164`（`0x80040154`，`REGDB_E_CLASSNOTREG`，**类未注册**）。**这是棘手的信号**——它意味着 `vdsso.dll` 的 COM 类没注册成功，凭据提供程序无法被创建。[READ]
- SSO 的**凭据来源在客户端侧**（用户在终端输入的账号密码/token），本端只负责"接收并用于登录"。**本端不做凭据获取。**

#### 3.2.2 关键日志

```
03-21 12:01:59   516:2880   [I]:vdsso spdlog create logger:vdsso level: info success.
03-21 12:01:59   516:2880   [I]:vdsso  {DllGetClassObject:157} enter
03-21 12:02:00   516:2880   [I]:vdsso  {GetSSOLoginMode:88} query sso loginmode key : 0
03-21 12:02:00   516:2880   [I]:vdsso  {GetSSOLoginMode:88} query sso loginmode key : 0
（共 12 次，同一秒）
```

`sangfor/vdsso.log`（进程内视角，带 HRESULT）：

```
（COM 创建失败时）
... vdsso ... 0x80040154 ...
```

**读法**：

- **`query sso loginmode key : 0` = SSO 未启用**。要启用必须让 VDC 把 SSO 策略下发下来并写进注册表（§3.1 的 `Set key ok`）。
- **`spdlog create logger:vdsso ... success`** 是模块被加载的铁证——**没有这行说明 `vdsso.dll` 根本没被加载**（COM 未注册时就是这个形态）。
- `DllGetClassObject:157 enter` 是**凭据提供程序被枚举**，出现它说明 COM 层是通的。

#### 3.2.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 虚拟桌面登录仍要输密码，SSO 不生效 | `query sso loginmode key : 0`——策略未下发，客户机按"不启用 SSO"处理 | 在 VDC 侧为该资源启用 SSO 并确认策略到达（核对 `rvlagent.log` 的 `Set key ok`） |
| （LightRAG 汇总） | `vdsso.log` 里没有 `spdlog create logger` | `vdsso.dll` 未注册（`REGDB_E_CLASSNOTREG`），凭据提供程序加载不到 | 重新注册组件（安装/修复 Agent）；确认客户机镜像里 DLL 路径正确 |

#### 3.2.4 排障指南

1. **先看 `query sso loginmode key` 的值**：`0` 就是没启用，**先解决"配置没下发"，不要查 SSO 逻辑**。
2. 值非 0 但登录仍要输密码 → 查客户端侧是否真的传了凭据。
3. **`vdsso.log` 完全没有 `spdlog create logger`** → DLL 没加载，查 COM 注册（`sangfor/vdsso.log` 的 HRESULT）。
4. **1396 条同样的 `0` 是正常的**（凭据提供程序被反复枚举），不要当"反复失败"。

---

### 3.3 虚拟机同步 IP（#53）

#### 3.3.1 业务数据流

"同步 IP"是 **VDC 要知道客户机当前的 IP/MAC**（用于资源列表显示、连接地址下发、审计）。**执行主体在客户机内的 `vdagent`**：`vdagent` 采集本机 IP/MAC 并回给 VDC。

```
▶ vdc::vmmgrd（经宿主侧 HCI）发起请求（VD_AGENT_GUEST_ADDRESS）
  → winAgent::RVLAgent 收到 VD_AGENT_GUEST_ADDRESS 请求（rvlagent.log）
  → winAgent::RVLAgent send_guest_ip4_mac_address（采集并回送）
        → get_guest_ip4_mac_address（读本机 IPv4 地址与 MAC）
  → ▶ vdc::vmmgrd 得到客户机 IP/MAC → 更新虚拟机状态
```

> **链路**：▶ vdc::vmmgrd `VD_AGENT_GUEST_ADDRESS` 请求 → winAgent::RVLAgent `send_guest_ip4_mac_address`（`get_guest_ip4_mac_address` 采集，`rvlagent.log`）→ ▶ vdc::vmmgrd

**关键实现点**：

- **这是"请求-应答"模型，不是客户机主动上报**：`VD_AGENT_GUEST_ADDRESS` 由**对端（VDC/宿主）发起**，`vdagent` 回应。**所以"IP 不同步"的第一嫌疑是"对端没来问"，而不是"客户机没上报"。**[READ]
- **采集函数是 `get_guest_ip4_mac_address`**（`vdagent.cpp:10779` 附近），回送是 `send_guest_ip4_mac_address`（`:10951` 附近）。**只支持 IPv4**（函数名即证据）；IPv6 未覆盖。[READ]
- **源 MAC 与 IP 是成对采集的**——这就是为什么叫"同步 IP"却要读 MAC：**VDC 侧用 MAC 作为客户机身份锚点**。
- **本端日志里不打印具体 IP 值**：`get_guest_ip4_mac_address` 与 `send_guest_ip4_mac_address` 都是内部函数，**样板 `vdagent.log` 里没有对应的 `{函数:行号}` 锚点**。**要看 IP 值只能抓包或在 VDC 侧看**。[READ]

#### 3.3.2 关键日志

```
# vdagent.log 里与本业务同通道的可见日志（IP 同步本身不打印）
03-21 12:02:04  516:2880   [I]:vdagent  [AgentCheck]logon user name is sangfor
03-21 12:02:04  516:2880   [I]:vdagent  [AgentCheck]wait explorer startup done
03-21 12:02:04  516:2880   [I]:vdagent  [ReportAgentCheckResult]agentCheckResult=AGENT_CHECK_RESULT_OK,buffSize=N,errMsg=,errMsgLenUtfN=N
03-21 12:02:04  516:2880   [I]:vdagent  recv agent exception report reply msg from vdc
```

**读法**：

- **本业务在日志上"看不见"**——这是与其它三项最大的差别。**`vdagent.log` 只能证明"客户机与 VDC 的会话通道是活的"**（`recv agent exception report reply msg from vdc` 是下行通的证据）。
- **`AGENT_CHECK_RESULT_OK` 说明客户机自检通过**；**如果自检都不通过（例如网络配置未就绪），IP 同步就没有意义**。
- 判据：**`recv ... reply msg from vdc` 在 → 通道活 → 可以认为 IP 同步请求能被应答**；不在 → 整条通道不通，先修通道。

#### 3.3.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | VDC 资源列表里客户机 IP 显示为旧值或空 | `vdagent` 与 VDC 通道不通（对端请求到不了） | 查 `vdagent.log` 有无 `recv ... reply msg from vdc`；不通先修会话通道 |
| （LightRAG 汇总） | 客户机改 IP 后 VDC 仍是旧 IP | 只在请求时才采集（**不主动上报**），VDC 侧未重新请求 | 触发一次资源刷新/重新连接；或等 VDC 的周期请求 |

#### 3.3.4 排障指南

1. **先确认通道**：`vdagent.log` 里有没有 `recv ... reply msg from vdc`。没有就到此为止。
2. **不要指望在日志里看到 IP 值**——本端不打印。要在 VDC 侧看，或抓 `vdagent` 与 VDC 的包。
3. IPv6 场景需注意：**采集函数只处理 IPv4**，IPv6-only 环境可能拿不到地址。
4. 自检未通过（`agentCheckResult` 不是 OK）时，IP 同步问题不具独立排查价值。

---

### 3.4 agent 升级（#54）

#### 3.4.1 业务数据流

agent 升级是 **VDC 推送 + 客户机内一次性服务执行**的两段式。**四个状态码是这条业务的全部骨架**。

```
▶ vdc::agentd 下发升级通知
  → winAgent::VDAgent VpnMsgHandler.cpp OnDownloadAgentUpdate（:1015）
  → 置状态 AGENT_UPDATE_DOWNLOADING（0）→ 下载升级包
        ├─ 成功 → AGENT_UPDATE_DOWNLOADCOMPLETE（1）
        └─ 失败 → AGENT_UPDATE_DOWNLOADERROR（2）
  → 置状态 VDS_DESKTOP_INSTALL_UPDATES
  → winAgent::VDAgentUpdate.exe 服务被拉起
        → InstallAgentUpdate（VDAgentUpdate.cpp）
        → 从注册表 REG_VDESKTOP_VERSIONW\REG_KEY_VDSERVER_FILEPATHW 读升级包路径
        → 执行安装包
        ├─ 失败 → AGENT_UPDATE_INSTALLERROR（3）
        └─ 成功 → 安装后重建服务
  → PostMessageLoop 把 VDAgentUpdate 服务自身禁用（一次性设计）
```

> **链路**：▶ vdc::agentd 下发 → winAgent::VDAgent（`OnDownloadAgentUpdate:1015`）→ 四状态码 → winAgent::VDAgentUpdate（`InstallAgentUpdate`，读注册表路径）→ 执行安装

**关键实现点**：

- **四个状态码（`ProtoMsg.h`）** [READ]：

| 值 | 常量 | 含义 |
|---|---|---|
| 0 | `AGENT_UPDATE_DOWNLOADING` | 正在下载 |
| 1 | `AGENT_UPDATE_DOWNLOADCOMPLETE` | 下载完成，待安装 |
| 2 | `AGENT_UPDATE_DOWNLOADERROR` | **下载失败** |
| 3 | `AGENT_UPDATE_INSTALLERROR` | **安装失败** |

- **`VDS_DESKTOP_DOWNLOAD_UPDATES` → `VDS_DESKTOP_INSTALL_UPDATES` 是两个 VDS 状态位**，由 `VpnMsgHandler.cpp:1055-1095` 推进。**"卡在下载"就是状态没从 DOWNLOAD 走到 INSTALL**。[READ]
- **升级包路径从注册表读，不是从命令行传**：`REG_VDESKTOP_VERSIONW`（`ProtoServerInternal.h:740`）下的 `REG_KEY_VDSERVER_FILEPATHW`（`:875`）。**"状态是 INSTALL 但装不上" → 先看这个注册表值指向的文件在不在。**[READ]
- **`VDAgentUpdate` 装完会把自己禁用**（`PostMessageLoop`），所以 **`ps`/服务列表里看不到它运行是正常的**，只在升级窗口期存在。
- **客户机侧没有 `VDAgentUpdate` 的 log4cxx 日志**；样板里与升级相关的可见日志在宿主侧 `vmtools/Sfp2v/Log/<日期>/*SangforModulesUpdateServer*`，**UTF-16LE 编码**，读取时需按 UTF-16LE 解码；DSH 可在 support_read 返回文本前由受控工具解码，无法解码时记录格式缺口。[READ]

#### 3.4.2 关键日志

```
# SFLogs/SYSTEM/ 下没有升级专用行；
# 宿主侧 vmtools/Sfp2v/Log/<日期>/*SangforModulesUpdateServer.exe_*.log（UTF-16LE）
正如上：安装模块更新包……
```

> **注意**：本端的升级日志**不在 `SFLogs/SYSTEM/` 里**，而在 `vmtools/Sfp2v/Log/` 下，且**是 UTF-16LE**。直接用 `grep` 会得到"文件是二进制"或空结果——**这是本端最容易"查不到日志"的一项**。[READ]

#### 3.4.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `11845` | agent 版本一直升不上去 | `AGENT_UPDATE_DOWNLOADERROR`（2）——升级包下载失败 | 查客户机到 VDC 的下载通路与磁盘空间 |
| （LightRAG 汇总） | 状态到 INSTALL 但装不上 | 注册表 `REG_KEY_VDSERVER_FILEPATHW` 指向的文件不存在/被删 | 核对注册表路径与实际文件；重新下发 |

#### 3.4.4 排障指南

1. **先看状态码到哪一步**（0/1/2/3），`2` 是下载、`3` 是安装，**这两个是不同排查方向**。
2. **INSTALL 阶段失败先看注册表**：`REG_VDESKTOP_VERSIONW\REG_KEY_VDSERVER_FILEPATHW` 指向的文件是否存在。
3. **本端没有升级日志**，要去 `vmtools/Sfp2v/Log/<日期>/` 找、并且**用 UTF-16LE 解码**。
4. `VDAgentUpdate.exe` 平时不在服务列表里是正常的（一次性）。

---

### 3.5 虚拟机启动流程（按 Windows 系统进程分层的模块时序）

> 这一节回答一个问题：**虚拟机从上电到桌面可用，titan（qxl 显示驱动）、`vdservice`、`RVLAgent`、`VDAgent`、`VDInit`、`VDShell`、`upm` 这些桌面云模块分别是被系统进程链里的哪一环拉起来的、又在和谁交互。**"开机黑屏 / 停在登录界面 / 登录后没桌面"这三类问题，都要先用这一节把断点对齐到某个系统进程阶段。

#### 3.5.1 业务数据流

**（一）系统进程链与桌面云模块的分层挂载点**

Windows 自身的启动链是固定的：`smss` → `wininit` → `logonUI` → `winlogon` → `userinit` → `explorer`。桌面云模块**不改变这条链**，只是在特定环节插入：

| 阶段 | 系统进程 | 谁在这一步拉起 | 桌面云模块做什么 | 证据 |
|---|---|---|---|---|
| ① 内核/驱动加载 | `System`（内核） | `smss` 加载启动驱动与服务前 | **`titan`（qxl WDDM 显示驱动）随内核加载，与桌面云进程无关** | `Drivers/TitanGPU/README`：`qxl-dod` = QXL WDDM Display-Only Driver [READ] |
| ② SMSS 起服务 | `smss.exe` | SCM 按 `SERVICE_AUTO_START` 起服务 | `vdservice.exe`（`RVLService`，加载组 `Pointer Port`）、`vddisplay_srv.exe`、`upm.exe`、`svolagent.exe` —— **互相独立，都在 Session 0** | `vdservice/vdservice.cpp:39/472` [READ] |
| ③ WININIT 起 Winlogon | `wininit.exe` → `winlogon.exe` | `wininit` 拉起 `winlogon` | `upm`/`svolagent` 把自己的回调**注册进 Winlogon 的通知表**（本阶段只注册，不执行） | `sfupm/.../UPManagementModule.cpp:1133-1145`；`upm.log` 实测 [READ] |
| ④ LOGONUI 登录界面 | `logonUI.exe` | `winlogon` 拉起 `logonUI` | **本端无专门动作**；`vdsso.dll` 在此阶段被 `winlogon` 加载（见 §3.2） | §3.2；`vdsso.log` `DllGetClassObject:157` [READ] |
| ⑤ WINLOGON 认证/建会话 | `winlogon.exe` | `LogonUser` 成功 → 建会话 → 投递 `WTS_SESSION_LOGON` | `vdservice` 收到会话事件后**以用户身份拉起 `RVLAgent.exe`**；`upm` 的 `pfnOnLogon` 被回调 | `rdp`/WTS 通知：`VDAgent/WtsMsgHandler.cpp:147`；`upm.log` `OnUserLogonNotify:1000` [READ] |
| ⑥ USERINIT 起 Shell | `userinit.exe` → `explorer.exe` | `winlogon` 拉起 `userinit`，`userinit` 拉起 `explorer` | `explorer` 起来后 `VDInit`（由 `VDAgent` 拉起）才拿得到它的 token 去建 `VDShell.exe`；`VDAgent` 的 `WaitExplorerThread` 也是等 explorer | `VDInit/LaunchVDShell.cpp:126-138`；`VDAgent/AgentWorkerWnd.cpp:670-686` [READ] |
| ⑦ EXPLORER 桌面可用 | `explorer.exe` | — | `VDShell.exe` 以 explorer 用户身份建立，并回连 `VDAgent` 的 Shell 套接字；UPM 做策略同步/备份 | `vdagent.log` `Accept VDShell connection success`（源码 `OnAcceptShellSocket`，`ShellMsgHandler.cpp:460`）[READ] |

> **关键结论**：**`titan` 属于①，早于所有桌面云进程；`vdservice` 属于②；`upm` 的注册属于③、真正干活属于⑤；`RVLAgent` 属于⑤；`VDInit` 与 `VDShell` 属于⑥——它们被"explorer 已经存在"这个条件卡住，不是卡在权限上。**

**（二）① 内核阶段：titan（qxl 驱动）先于一切**

```
虚拟机上电 → 内核加载启动驱动
  └─ titan（TitanGPU / qxl-dod，WDDM Display-Only 驱动）
        → 向系统注册显示适配器 "Sangfor TitanGPU controller"
        → 显示核心据此枚举出 \\.\\DISPLAY1..N
```

- **titan 是内核态显示驱动，不是进程**，没有"启动日志"可看；它的存在只能从**适配器名**反查：`rvlagent.log` 里 `[\\.\\DISPLAY1][Sangfor TitanGPU controller]` 出现，说明驱动已生效 [READ]。
- **如果 titan 没加载**，系统只剩 `Microsoft Basic Render Driver`（基础渲染器）——`vddisplay.log` 开机段实测就是这个状态：
```
03-21 12:01:27   [E]:vddisplay  {InitD3D11:163} There is no NVIDIA card in the vm system
03-21 12:01:27   [E]:vddisplay  {CDisplayMgr::InitTitanGpu:27} GetMonitorCount is nMonitor -1
03-21 12:01:27   [E]:vddisplay  {CDisplayMgr::Init:71} InitTitanGpu failed
```
- **`InitTitanGpu failed` + `nMonitor -1` 的含义是"此刻还拿不到 titan 的显示输出"**，常见于开机早期 titan 尚未就绪，**不能直接判为显卡故障**；判据是**同一台虚拟机的 `rvlagent.log` 里有没有 `Sangfor TitanGPU controller`**。有，就是时序问题；没有，才是驱动问题。

**（三）② SMSS 阶段：SCM 拉起四个互不依赖的服务**

```
smss.exe → SCM（services.exe）
  ├─ vdservice.exe      （RVLService，加载组 Pointer Port，SERVICE_AUTO_START）
  ├─ vddisplay_srv.exe  （显示服务，保活 vddisplay）
  ├─ upm.exe            （用户配置管理服务）
  └─ svolagent.exe      （共享盘/卷服务）
     ※ 四者都在 Session 0，互不依赖；任一失败不影响其它三个启动
```

- **`vdservice.exe` 是唯一的服务进程**（`RVLService`，`vdservice/vdservice.cpp:39` `Pointer Port`、`:472` `SERVICE_AUTO_START`）[READ]。**"服务管理器里看到 RVLAgent 在跑"是错觉——那里看到的是 `RVLService`。**
- **`vdservice` 启动后会立刻在 Session 0 里常驻，但此时还没有用户会话**，它打的 `Active console session id: 1` 只是记录当前活动会话号（`rvlservice.log` `execute:724`）[READ]。
- **`upm` 在本阶段只做"注册"，不做业务**：它的 `RegisterAppId` 进程与后来的常驻进程 **pid 不同**（`upm.log` 实测 `6564` → `3124`），后者在 `InitService → SysNotifyStartServer` 里等 `Global\TermSrvReadyEvent` [READ]。

**（四）③ WININIT / WINLOGON 阶段：注册通知，不干活**

```
wininit.exe → winlogon.exe
  ├─ upm：SysNotifyStartServer 注册 pfnOnLogon / pfnOnLogoff
  │     → 写 HKLM\SYSTEM\...\Winlogon\Notifications\Configurations\Default
  └─ svolagent：同样注册自己的 Winlogon 通知
     ※ 本阶段只"挂上去"，真正的回调要等到 ⑤
```

- **`upm` 走的是 `sysntfy.dll` 的代理注册**：`pfnSysNotifyStartServer(REGISTRY_WINLOGON_NOTIFY_KEY_NAMEA, ...)`，把 `OnUserLogonNotify` / `OnUserLogoffNotify` 两个函数指针交给系统（`UPManagementModule.cpp:1133-1145`）[READ]。**所以 UPM 的登录动作是 Winlogon 回调驱动的，不是服务自己轮询。**
- **注册成功的判据是 `end(bRet=1)`**（`upm.log` `RegistryWinlogonNotifications:331`）[READ]。表里有 `UPManager` 才算挂上（`Logon(UPManager,SessionEnv,Profiles,...)`）。
- **本阶段 `upm` 还会等终端服务就绪**：`Success wait Global\TermSrvReadyEvent set.`（`RegisterSessionNotifyThread:35`）——**没有这一行，UPM 后面所有登录回调都不会触发** [READ]。

**（五）④ LOGONUI 阶段：本端无动作，只有 SSO 模块被加载**

- `logonUI.exe` 是登录界面，**桌面云模块在这一步不参与**；显示器/分辨率尚未固定，`VDDisplay` 若在此时运行仍会拿到基础渲染器。
- **`vdsso.dll` 由 `winlogon` 加载**（`vdsso.log` `DllGetClassObject:157 enter`），SSO 判定逻辑见 §3.2；**`GetSSOLoginMode` 在登录界面阶段就被反复查询**（`query sso loginmode key : 0`）[READ]。

**（六）⑤ WINLOGON 认证通过：会话事件驱动两件事同时发生**

```
winlogon 认证成功 → 创建会话 → 广播 WTS 事件
  ├─【服务侧】vdservice 收到会话事件 → 以用户身份拉起 RVLAgent.exe（Winsta0\default）
  └─【会话侧】VDAgent 收到 WTS_REMOTE_CONNECT / WTS_SESSION_LOGON
        → SendMessage(WM_LAUNCH_VDINIT)  ← VDInit 的真正触发点在这里
        → 同时 upm 的 pfnOnLogon 被回调 → 向 VDAgent 要策略
```

- **`RVLAgent.exe` 是 `vdservice` 用 `create_process_as_user` 拉进 `Winsta0\default` 的会话内进程**（`vdservice.cpp:1235` `launch_agent` → `:1271`）[READ]。**它不在 Session 0，用服务管理器判断它是否存活不可靠。**
- **`VDInit` 不是 `RVLAgent` 拉起的，是 `VDAgent` 拉起的**：`WM_LAUNCH_VDINIT` → `CShellMsgHandler::OnLaunchInit` → `CreateSysProcessInSession(VDInit.exe)`，64 位系统再起 `VDInit64.exe`（`VDAgent/ShellMsgHandler.cpp:925-980`；`vdagent.log` `OnLaunchInit:882/905`）[READ]。**这是本端最容易搞错的一处归属。**
- **触发条件有两个，且不相同**：`WTS_REMOTE_CONNECT`（终端接入）直接触发；`WTS_SESSION_LOGON`（用户登录）则**必须先 `WTSQueryUserToken` 成功**才触发（`VDAgent/WtsMsgHandler.cpp:142-147`、`:149-165`）[READ]。**"连上了但没起 VDInit"和"登录了但没起 VDInit"要分开查**——后者要先看 `WTSQueryUserToken` 是否失败。
- **另有一条兜底路径**：`WaitExplorerThread` 等到 `ExplorerCreateEvent` 后再发一次 `WM_LAUNCH_VDINIT`（`AgentWorkerWnd.cpp:670-686`，`vdagent.log` `wait ExplorerCreateEvent successfully`）[READ]。`ExplorerCreateEvent` 是**外部命名事件**（生产者是 VDShell/explorer 侧），`VDAgent` 只是 `OpenEvent` 等待它 [READ]。**所以 VDInit 可能被拉起两次（会话事件一次、explorer 就绪一次）——第二次走的是 `IsInitProcessRunning` 复用，不会起两份。**

**（七）⑥ USERINIT / EXPLORER 阶段：VDInit 装配会话，卡点在 explorer**

```
userinit.exe → explorer.exe（用户 Shell）
  └─ VDInit 装配（顺序即日志顺序）：
        LoadInitPlugins  → 插件清单：Dvchost.exe + EduMsgChannel.exe（loadinitplugins:2）
        ReloadInitPlugins→ 逐个 CreateProcess（Dvchost.exe / EduMsgChannel.exe）
        CreateVDShellAsUser：
              FindProcessId(EXPLORER_EXEW, sessionid)
                 ├─ 取不到(=0) → OpenProcess(0) → error 87 → "create vdshell process error"
                 │                 → RunMsgLoop:1385 "VDShell create failed, try create again"（每秒一次）
                 └─ 取到 → OpenProcess → OpenProcessToken → DuplicateTokenEx → LaunchVDShellWithToken
        PCSInit（打印子系统）→ "###### PCSInit is ok #######"
        RecoverPrinterConfigThread → 等 ParseUserPolicyFinishedEvent（UPM 策略解析完成）
```

- **`VDShell create failed` 的根因是"explorer 还没起来"，不是权限问题**：`CreateVDShellAsUser` 先 `FindProcessId(EXPLORER_EXEW, dwSessionId)`，**取不到就 `OpenProcess(0)`，`GetLastError()` 返回 `87`（`ERROR_INVALID_PARAMETER`）**——`process id = 0` 是这条链的"因"，`error code = 87` 只是它的"果"（`VDInit/LaunchVDShell.cpp:126-138`）[READ]。**看到 `87` 不要去查权限，去查 explorer 进程。**
- **这句 ERROR 本身不代表 VDInit 启动失败**：它后面紧跟 `VDInit is running.`，`VDInit` 照常进入消息循环并继续重试（`vdinit.log` 实测顺序：`CreateVDShellAsUser:136` → `wWinMain:1230 create vdshell process error` → `wWinMain:1266 VDInit is running.` → `RunMsgLoop:1385` 重试）[READ]。**判据是"重试停没停、`VDShell.exe` 有没有出现"，不是"有没有这句 ERROR"。**
- **重试节奏约每秒一次**，`RunMsgLoop:1385` 与 `CreateVDShellAsUser:136` **成对刷**——`vdinit.log` 实测连续刷多条，这在 explorer 尚未就绪时是**正常等待**；explorer 起来后即消失 [READ]。
- **`VDShell` 起来后会回连 `VDAgent`**：`Accept VDShell connection success`（`ShellMsgHandler.cpp:460`）→ `[PCS]update session id 1`（`OnShellConnected` 内 `:1065`）[READ]。**这才是"桌面 Shell 已经挂到桌面云通道上"的判据。**
- **`VDInit` 与 `VDShell` 之间另有窗口消息通道 `OnCopyData`**：`[UserPolicy]receive user policy updated notification from VDShell` → `[UserPolicy]post user policy process result(1) message to VDShell now.` [READ]。
- **`Dvchost.exe` 与 `EduMsgChannel.exe` 是 `VDInit` 的插件**，`LoadInitPluginList:296 loadinitplugins:2` 是清单条数 [READ]；`EduMsgChannel.exe` 路径在 `VDEduStu` 目录下，**该目录缺失只影响这一个插件，不影响 Shell**。

**（八）⑦ EXPLORER 就绪后：UPM 策略同步与备份**

```
explorer 就绪 → upm 的 pfnOnLogon 已在 ⑤ 被回调
  ├─ RequestPolicy（找 VDAgent 要策略，窗口类 "Sangfor VDesktop Agent"）
  ├─ 开机登录：策略同步 → 下发到会话 → 回 VDInit 结果
  └─ 关机/注销：StartUsersRegBackup 策略备份（依赖 CheckPolicyArrived）
        ※ 用户策略解析完成的信号 = ParseUserPolicyFinishedEvent，VDInit 的打印恢复在等它
```

- **UPM 的登录动作由 Winlogon 回调触发**（`OnUserLogonNotify`），在回调里 `RequestPolicy()`；**它和 `VDInit`/`VDShell` 是并行两条线，没有先后依赖**（`UPManagementModule.cpp:1193-1221`）[READ]。
- **`upm` 与 `VDAgent` 之间是窗口消息**：`FindWindow(VD_AGENT_WND_CLASS)`（类名 `Sangfor VDesktop Agent`，`ProtoServerInternal.h:1973`）→ `PostMessage`（`upmcommon.cpp`）[READ]。**找不到窗口就报 `FindWindow VDagent main window failed`，表现与"策略没下发"完全一样。**
- **`VDInit` 的打印机恢复线程在等 UPM 的策略解析结果**：`RecoverPrinterConfigThread:1439 recv ParseUserPolicyFinishedEvent or timeout`，该事件由 `SetParseUserPolicyFinishedEvent` 触发，而后者发生在 VDShell 把用户策略交给 VDInit 之后（`vdinit.log` 实测 `receive user policy updated notification from VDShell` → `SetParseUserPolicyFinishedEvent` → `post user policy process result(1)`）[READ]。**这是 `VDInit` 与 `upm` 之间唯一的同步点。**

> **链路**：内核 `titan`(qxl) → `smss` → SCM → winAgent::vdservice(`RVLService`)/vddisplay_srv/upm → `wininit` → `winlogon`（upm 注册 `pfnOnLogon`）→ `logonUI`（vdsso.dll）→ `winlogon` 认证 → WTS 事件 → winAgent::RVLAgent(`Winsta0\default`) + winAgent::VDAgent(`WM_LAUNCH_VDINIT`) + winAgent::upm(`OnUserLogonNotify`) → `userinit` → `explorer` → winAgent::VDInit(Dvchost/EduMsgChannel 插件) → `ExplorerCreateEvent` → winAgent::VDShell → `Accept VDShell connection success` → 桌面可用

#### 3.5.2 关键日志

**（一）按系统进程阶段对照的判据表**

| 阶段 | 日志文件 | 该阶段"走通了"的判据 | 走不通时看什么 |
|---|---|---|---|
| ① titan | `rvlagent.log` | 出现 `[\\.\DISPLAY1][Sangfor TitanGPU controller]` | 只有 `Microsoft Basic Render Driver` → titan 未生效 |
| ② 服务 | `rvlservice.log` / `vddisplay_srv.log` / `upm.log` | `***RVLService started***` / `***Service started***` / `PreMessageLoop end....(hr=0).` | 服务未起 → 查 SCM 启动类型与依赖 |
| ③ Winlogon 注册 | `upm.log` | `RegistryWinlogonNotifications end(bRet=1).` + `Success wait Global\TermSrvReadyEvent set.` | 缺后者 → TermService 未就绪 |
| ④ LOGONUI | `vdsso.log` | `DllGetClassObject:157 enter` + `query sso loginmode key` | SSO 不生效 → 见 §3.2 |
| ⑤ 会话事件 | `rvlservice.log` / `vdagent.log` | `Session N LOGON` / `Create VDInit(...) process(N) session id (1) successful.` | `WTSQueryUserToken` 失败 → 日志 `Failed to WTSQueryUserToken` |
| ⑥ explorer/Shell | `vdinit.log` / `vdagent.log` | `VDInit is running.` → 重试停止 → `Accept VDShell connection success` | 重试不停 → explorer 未起（见下文） |
| ⑦ UPM 策略 | `upm.log` | `nUserLogonNotify start` → `WaitForPolicyEvent success` | `FindWindow VDagent main window failed` |

**（二）② 服务阶段实测**

```
03-21 11:59:24   6280:9116   [I]:vddisplay_srv  {CDeliveryService::main:461} ***Service started***
03-21 11:59:57   6564:6340   [I]:upm  {CUPManagementModule::RegisterAppId:143} ...RegisterAppId start....
03-21 11:59:57   6564:6340   [I]:upm  {...RegistryWinlogonNotifications:331} ...RegistryWinlogonNotifications end(bRet=1).....
03-21 12:01:59   2584:2860   [I]:rvlservice  {VDService::main:663} ***RVLService started***
03-21 12:01:59   2584:2860   [I]:rvlservice  {VDService::execute:724} Active console session id: 1
03-21 12:01:59   2584:2860   [I]:rvlservice  {VDService::execute:727} Connect state: 1
```

**读法**：`vddisplay_srv` 与 `upm` 早于 `vdservice`（11:59 vs 12:01），**印证四服务互不依赖、启动先后由 SCM 自行调度**。`Connect state: 1` 是 `vdservice` 自己维护的连接状态位，**不是"客户端已连上"**。

**（三）① titan 未就绪时的开机实测（`vddisplay.log`）**

```
03-21 12:01:27   6984:6000   [I]:vddisplay  {wWinMain:122} >>>>>>>>>>>>>>>>>VDDisplay start
03-21 12:01:27   6984:6000   [I]:vddisplay  {InitD3D11:155} adapter info:Microsoft Basic Render Driver vid is 5140, deviceid is 140
03-21 12:01:27   6984:6000   [E]:vddisplay  {InitD3D11:163} There is no NVIDIA card in the vm system
03-21 12:01:27   6984:6000   [E]:vddisplay  {CDisplayMgr::GetAllMonitorConfig:565} InitD3D11 error hr=80004005
03-21 12:01:27   6984:6000   [E]:vddisplay  {CDisplayMgr::InitTitanGpu:27} GetMonitorCount is nMonitor -1
03-21 12:01:27   6984:6000   [E]:vddisplay  {CDisplayMgr::Init:71} InitTitanGpu failed
03-21 12:01:28   6984:6000   [I]:vddisplay  {wWinMain:189} VDDisplay exit>>>>>>>>>>>>>>>>
03-21 12:02:00   2932:2936   [I]:vddisplay  {wWinMain:122} >>>>>>>>>>>>>>>>>VDDisplay start
03-21 12:02:00   2932:2936   [E]:vddisplay  {CDisplayMgr::InitTitanGpu:27} GetMonitorCount is nMonitor -1
03-21 12:02:08   2932:2936   [I]:vddisplay  {WndProc:279} Need get fresh rate.
```

**读法**：**`>>VDDisplay start` 到 `VDDisplay exit` 只隔 1 秒，且没有 `Need get fresh rate`**——这是"titan 尚未就绪就退出"的特征。**12:02:00 那次虽然是新 pid，仍在 `InitTitanGpu` 失败，但活了下来并打出 `Need get fresh rate`**——说明显示服务是**先起进程、后重试拿 titan**，不是等 titan 就绪才起。**所以"开机早期 InitTitanGpu failed"是常态，只要后续有 `Need get fresh rate` 且 `rvlagent.log` 里出现 TitanGPU 适配器，就不是故障。**

**（四）⑤ 会话事件驱动 VDInit 的实测（`vdagent.log`）**

```
04-13 10:49:38   4556:5540   [I]:vdagent  {CShellMsgHandler::OnLaunchInit:882} Create VDInit(C:\Program Files (x86)\Sangfor\SSL\VDI\VDInit.exe) process(6656) session id (1) successful.
04-13 10:49:38   4556:5540   [I]:vdagent  {CShellMsgHandler::OnLaunchInit:905} Create VDInit64(C:\Program Files (x86)\Sangfor\SSL\VDI\VDInit64.exe) process(6684) session id (1) successful.
04-13 10:49:42   4556:6120   [I]:vdagent  {WaitExplorerThread:520} wait ExplorerCreateEvent successfully
04-13 10:49:42   4556:5540   [I]:vdagent  {CShellMsgHandler::OnLaunchInit:882} Create VDInit(...) process(6656) session id (1) successful.
04-13 10:49:42   4556:5540   [I]:vdagent  {CShellMsgHandler::OnLaunchInit:905} Create VDInit64(...) process(7260) session id (1) successful.
04-13 10:49:49   4556:5540   [I]:vdagent  {CShellMsgHandler::OnAcceptShellSocket:452} Accept VDShell connection success.
04-13 10:49:49   4556:8036   [I]:vdagent  {USERSID::GetCurrentSessionLogonUserSid:1302} [AppStore] user sid:S-1-5-21-...
04-13 10:49:49   4556:5540   [I]:vdagent  {CShellMsgHandler::OnShellConnected:934} [PCS]update session id 1
```

**读法**：

- **`VDInit.exe` 的 pid 两次都是 `6656`**（复用，`IsInitProcessRunning` 挡住第二次），**`VDInit64.exe` 的 pid 从 `6684` 变成 `7260`**（重新起了一份）——**这是"32 位复用、64 位重建"的实测证据，排查时不要以为 `VDInit64` 重复启动是异常。**
- **`wait ExplorerCreateEvent successfully`（10:49:42）与第二次 `OnLaunchInit` 是同一秒**：走的是兜底路径（见 3.5.1（六））。
- **`Accept VDShell connection success` 在两路 VDInit 之后 7 秒出现**，且紧跟 `OnShellConnected` 的 `[PCS]update session id 1`——**这两行成对出现才是"Shell 已挂上桌面云通道"的完整判据。**（注：日志花括号里的 `:452`/`:934` 是该版本构建的日志标签，**与源码行号不一致**，查源码请用 `:460`/`:1065`。）

**（五）⑥ explorer 未就绪时的实测（`vdinit.log`）**

```
05-15 17:20:21   4020:3956   [I]:vdinit  {wWinMain:1122} VDInit is starting...
05-15 17:20:21   4020:3956   [I]:vdinit  {LoadInitPluginList:296} loadinitplugins:2
05-15 17:20:22   4020:3956   [I]:vdinit  {ReloadInitPlugins:747} CreateProcess(...\SrapDisk\Dvchost.exe) successful,PID = 6420.
05-15 17:20:22   4020:3956   [I]:vdinit  {ReloadInitPlugins:747} CreateProcess(...\VDEduStu\EduMsgChannel.exe) successful,PID = 6476.
05-15 17:20:22   4020:3956   [E]:vdinit  {CreateVDShellAsUser:136} Failed to OpenProcess(process id = 0),error code = 87.
05-15 17:20:22   4020:3956   [E]:vdinit  {wWinMain:1230} create vdshell process error.
05-15 17:20:22   4020:3956   [I]:vdinit  {wWinMain:1266} VDInit is running.
```

紧跟其后的重试循环：

```
03-14 17:36:56   5456:10220  [I]:vdinit  {RunMsgLoop:1385} VDShell create failed, try create again
03-14 17:36:56   5456:10220  [E]:vdinit  {CreateVDShellAsUser:136} Failed to OpenProcess(process id = 0),error code = 87.
03-14 17:36:57   5456:10220  [I]:vdinit  {RunMsgLoop:1385} VDShell create failed, try create again
03-14 17:36:57   5456:10220  [E]:vdinit  {CreateVDShellAsUser:136} Failed to OpenProcess(process id = 0),error code = 87.
```

**读法**：

- **`process id = 0` 是根因、`error code = 87` 是结果**：`FindProcessId(EXPLORER_EXEW, sessionid)` 返回 0 → `OpenProcess(0)` 必然返回 `ERROR_INVALID_PARAMETER(87)`（`LaunchVDShell.cpp:126-138`）[READ]。**查权限是错方向，要查 explorer 有没有在该会话里起来。**
- **出现 `create vdshell process error` 之后仍有 `VDInit is running.`**，说明 VDInit 主流程没有退出；**判断是否致命看后面有没有 `RunMsgLoop` 持续重试**。
- **重试约每秒一对**（`:1385` 与 `:136` 同秒、逐秒递增）。**explorer 起来后这一对自然消失**；**一直在刷 = explorer 始终没起来**（被组策略替换 Shell、Shell 被改、explorer 崩溃循环）。

**（六）⑦ UPM 登录回调实测（`upm.log`）**

```
03-21 12:02:02   3124:4724   [I]:upm  {RegisterSessionNotifyThread:35} Success wait Global\TermSrvReadyEvent set.
03-21 12:02:02   3124:4644   [I]:upm  {CUPManagementModule::StartUsersRegBackup:35} CheckPolicyArrived failed, not process
03-21 12:33:19   3124:4728   [I]:upm  {CUPManagementModule::OnUserLogonNotify:1000} nUserLogonNotify start, sessionid:1, threadid:4728
03-21 12:33:19   3124:4728   [I]:upm  {CUPMWorker::RequestPolicy:955} Send query upm policy message to vdagent
03-21 12:33:19   3124:4644   [I]:upm  {CUPMWorker::NotifyPolicyArrived:142} NotifyPolicyArrived PocilyStatus is 1(0:UNKNOW 1:DISENABLE 2:ENABLE 3:GET_FAILED)
03-21 12:33:19   3124:4728   [I]:upm  {CUPMWorker::WaitForPolicyEvent:1005} WaitForPolicyEvent success,upm funtion is 1(1:disenable 2:enable)
03-21 12:33:19   3124:4728   [I]:upm  {CUPManagementModule::OnUserLogonNotify:1026} UPM function is disabled,not need to do anything
03-21 14:06:11   3124:1316   [I]:upm  {CUPManagementModule::OnUserLogoffNotify:1130} CUPManagementModule::onUserLogoffNotify start
```

**读法**：

- **`OnUserLogonNotify` 与 `OnUserLogoffNotify` 成对存在，分别对应 Winlogon 的 Logon / Logoff 回调**（`UPManagementModule.cpp:1134-1135`）[READ]。**这两个函数名出现在日志里，就说明 ③ 的注册是成功的。**
- **`StartUsersRegBackup` 在服务起来时立刻跑一次并报 `CheckPolicyArrived failed` 是正常的**——此时还没有用户登录、没有策略（`UPManagementModule.cpp:20-35`）[READ]。
- **`PocilyStatus is 3(GET_FAILED)` 之后紧跟 `WaitForPolicyEvent failed, SendToVdcFailed, retry again` 并自行重试成功**（`upm.log` 16:48:11→16:48:12 实测）[READ]。**`GET_FAILED` 不是终态。**
- **`nUserLogonNotify start` 与 `RequestPolicy` 之间没有别的动作**——UPM 登录第一件事就是要策略，**策略链路（`VDAgent` 窗口在不在）决定 UPM 能否工作**。

**（七）`RVLAgent` 与系统组件广播会话变更（实测）**

```
01-01 10:59:07   2808:3996   [I]:rvlagent  {VDAgent::SendSessionConnectMsg:11515} post session connect message
01-01 10:59:07   2808:3996   [E]:rvlagent  {VDAgent::SendSessionConnectMsg:11531} VDGetShellWindow failed
01-01 10:59:07   2808:3996   [E]:rvlagent  {VDAgent::SendSessionConnectMsg:11544} find FLASH_RD_SESSION_CHANGE_CLASS failed 0
01-01 10:59:07   2808:3996   [E]:rvlagent  {VDAgent::SendSessionConnectMsg:11570} find EDU_MSG_WTSWND_CHANGE_CLASS failed 0
01-01 10:59:07   2808:3996   [E]:rvlagent  {VDAgent::SendSessionConnectMsg:11625} connect session: find SMPSERVICE failed 0
01-01 10:59:07   2808:3996   [E]:rvlagent  {VDAgent::SendSessionConnectMsg:11640} OpenEvent ReportServiceEvent failed, error = 2
```

**读法**：**`post`（异步投递）之后立刻逐个 `FindWindow`，此时这些组件还没建窗口，因此一批 ERROR 是设计行为** [READ]。**`VDGetShellWindow failed` 恰好说明 `VDShell` 还没建——与 ⑥ 的 `process id = 0` 是同一件事的两个观察点。**

#### 3.5.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 开机后桌面长时间空白，`vdinit.log` 每秒刷 `VDShell create failed` + `error code = 87` | `CreateVDShellAsUser` 拿不到 explorer 进程（`FindProcessId(EXPLORER_EXEW)` 返回 0），即 `userinit → explorer` 这一段没走通 | 查该会话里 `explorer.exe` 是否存在；核对 `Winlogon\Shell` 是否被组策略/第三方替换；确认 `userinit.exe` 正常退出 |
| （LightRAG 汇总） | 服务管理器显示 `RVLAgent` 运行中，但会话侧全无响应 | 用户看到的是 `RVLService`（`vdservice.exe`），真正的 `RVLAgent.exe` 已退出 | 看 `rvlagent.log` 有无新 `[monitor]` 行；必要时重启 `RVLService` |
| （LightRAG 汇总） | 登录后桌面云功能全无，`vdagent.log` 里没有 `Create VDInit(...)` | `WTS_SESSION_LOGON` 分支的 `WTSQueryUserToken` 失败，VDInit 未被拉起（`WtsMsgHandler.cpp:152-157`） | 查 `vdagent.log` 的 `Failed to WTSQueryUserToken`；核对 VDService 的 `SeTcbPrivilege`/`SeAssignPrimaryToken` |
| （LightRAG 汇总） | 开机黑屏，`vddisplay.log` 只有 `InitTitanGpu failed` 且无 `Need get fresh rate` | titan（qxl 显示驱动）未加载，系统停在 `Microsoft Basic Render Driver` | 设备管理器确认 `Sangfor TitanGPU controller` 存在；不存在则重装 titan 驱动；有则按"时序未就绪"等重试 |
| （LightRAG 汇总） | 登录后策略不生效，但 `upm.log` 里连 `OnUserLogonNotify` 都没有 | ③ 阶段 Winlogon 通知没有注册成功（`RegistryWinlogonNotifications` 非 `bRet=1`），回调不会触发 | 核对 `HKLM\SYSTEM\...\Winlogon\Notifications\Configurations\Default` 的 `Logon` 值里是否有 `UPManager`；重装 UPM |
| （LightRAG 汇总） | UPM 回调正常但 `RequestPolicy` 一直失败 | `VDAgent` 主窗口不存在，`FindWindow(VD_AGENT_WND_CLASS)` 失败（类名 `Sangfor VDesktop Agent`） | 确认会话内 `VDAgent.exe` 在运行且窗口类存在 |

#### 3.5.4 排障指南

**第一步：把故障钉到系统进程阶段**，七个阶段见下表；**不要一上来就重启服务**。

| 症状 | 先看 | 判据 / 下一步 |
|---|---|---|
| 开不了机 / 全程黑屏 | 设备管理器；`vddisplay.log` | 有无 `Sangfor TitanGPU controller`（①）；没有 → 驱动问题 |
| 停在登录界面之前 | `rvlservice.log`、`upm.log` | 有无 `***RVLService started***`、`PreMessageLoop end....(hr=0).`（②） |
| 登录界面出不来 / SSO 不生效 | `vdsso.log` | `DllGetClassObject:157 enter`；`query sso loginmode key`（④，详见 §3.2） |
| 能登录但桌面空白 | `vdinit.log` | 是否每秒刷 `VDShell create failed` + `87`（⑥）；是 → 查 explorer |
| 登录后桌面云无任何功能 | `vdagent.log` | 有无 `Create VDInit(...)`（⑤）；没有 → 查 `WTSQueryUserToken` |
| 桌面有但策略不生效 | `upm.log` | 有无 `nUserLogonNotify start`（⑦）；有但 `RequestPolicy` 失败 → 查 `VDAgent` 窗口 |

其它要点：

1. **`titan` 是驱动不是进程**：它没有启动日志，**只能用适配器名反查**。`InitTitanGpu failed` 单独出现不足以定性，**要看 `rvlagent.log` 里有没有 `Sangfor TitanGPU controller`**。
2. **`VDInit` 是 `VDAgent` 拉起的，不是 `RVLAgent` 拉起的**（`WM_LAUNCH_VDINIT` → `OnLaunchInit`）。**排 `VDInit` 起不来要先看 `vdagent.log`，不是 `rvlagent.log`。**
3. **`WTS_REMOTE_CONNECT` 与 `WTS_SESSION_LOGON` 是两个独立触发点**：终端接入就能触发，用户登录要 `WTSQueryUserToken` 通过才触发。**"连上了没桌面"与"登录了没桌面"是两条完全不同的路径。**
4. **`process id = 0` / `error code = 87` 一律指向 explorer 未就绪**，不要查权限。`87` 是 `OpenProcess(0)` 的必然返回值。
5. **`create vdshell process error` 之后还有 `VDInit is running.` 就不算 VDInit 失败**；判据是"重试有没有停、`VDShell.exe` 有没有出现"。
6. **`VDInit64.exe` pid 变化而 `VDInit.exe` pid 不变是正常现象**（前者重建、后者复用），见 3.5.2（四）。
7. **`Accept VDShell connection success` + `OnShellConnected` 成对出现**才是"Shell 挂上桌面云通道"；只有前半句说明回连尚未完成。
8. **`upm` 的 `StartUsersRegBackup → CheckPolicyArrived failed` 在服务刚起时必然出现**，不是故障；`PocilyStatus is 3(GET_FAILED)` 也不是终态，随后会自动重试。
9. **`SendSessionConnectMsg` 那一串 `FindWindow` ERROR 是异步投递后的即时探测**，客户端未接入时全部失败属正常；**客户端已接入仍失败才说明对应组件窗口没建。**
10. **四个服务（`vdservice`/`vddisplay_srv`/`upm`/`svolagent`）互不依赖**，启动先后的时间差（实测 `vddisplay_srv` 11:59、`vdservice` 12:01）不代表健康问题。

### 3.6 内嵌登录（#49，客户端侧视角）

> **外层支持全部终端**（按 62 项索引 #49：外层仅转发，内层为虚拟机内 windows 客户端）。**外层只做转发**，本节讲的全部动作都在虚拟机内完成。
>
> **与 `vdi-kbs-business-flows-windows.md` §3.25 的分工**：§3.25 讲**二次嵌套登录本身**（内层客户端如何索取 `auth_code` 并完成认证）；本节讲**桌面云模块在虚拟机一侧做了什么**——`RVLAgent` 怎么收地址、怎么解析 `SBCNestConfig`，`VDShell` 怎么拉起内层客户端，`VDAgent` 怎么向 VDC 换 `auth_code`。
> 同一个业务，**本端是"执行者"，windows 侧是"发起者"**。

#### 3.6.1 业务数据流

**（一）本端三个进程的分工**

| 进程 | 在本业务里的职责 | 关键判据 |
|---|---|---|
| `RVLAgent`（`rvlagent.log`） | 接收外层客户端送来的 VDC 地址端口（`VD_AGENT_NESTED_LOGIN_INFO`）；解析用户策略里的 `SBCNestConfig`；向 `VDShell` 提供地址与开关 | `[NestedLogin]get vdc addr info` / `[NestedLogin]iEnable` |
| `VDAgent`（`vdagent.log`） | 把 `SMT_NESTED_LOGIN_REQ` 转成 VDI 协议向 VDC 索取 `auth_code`；解析回包并落 `addr_vdc/port_vdc` | `[NestedLogin]send nested login msg to vdc` / `[NestedLogin]get nested login msg from vdc` / `[NestedLogin]auth addr` |
| `VDShell`（`vdshell.log`） | 读注册表开关；拉起内层客户端；与 `VDAgent`（**跨进程窗口消息**）交换 `SMT_NESTED_LOGIN_REQ/RSP`；把 `auth_code` 交给内层客户端 | `[NestedLogin]uEnable` / `nested login switch off` / `Req AuthCode from VDAgent is timeout` |

> **`RVLAgent` 与 `VDAgent` 是两个独立进程、两个独立工程、两份独立日志，不要混为一谈**：
> - `RVLAgent.exe` ← `RVLAgent/vdagent/vdagent.vcxproj`，日志 `rvlagent.log`（前缀 `rvlagent`）
> - `VDAgent.exe` / `VDAgentX64.exe` ← `VDAgent/VDAgent.vcxproj`，日志 `vdagent.log`（前缀 `vdagent`）
>
> **容易误判的一点**：`RVLAgent/vdagent/vdagent.cpp` 里有一个 C++ **类**叫 `VDAgent`（所以 `rvlagent.log` 会出现 `{VDAgent::dispatch_message:6602}` 这种花括号），**但它编译进的是 `RVLAgent.exe`**。**判断归属看日志文件，不看花括号里的类名。** [READ]

**（二）本端视角的数据流**

```
① winAgent::RVLAgent 接收外层客户端转发的 VDC 地址端口
        消息 VD_AGENT_NESTED_LOGIN_INFO（SPICE 主通道）
        ※ 外层可以是 windows/mac/linux/debian/android4/android8 任一端，本端只认这一个消息
        → RVLAgent 内 HandleVdcAddrInfo → 校验 addr 非空、port≠0
        → 写 HKLM\...\VDI\NestedLogin\addr、\port
   │
   ▼
② winAgent::RVLAgent 解析用户策略中的内嵌登录配置
        ParseUserPolicy::SetUserGrpolicy 读 <SBCNestConfig enable="N">
        → 写 HKLM\...\VDI\NestedLogin\enable
        ※ 与 ① 无先后依赖；实测 ① 常紧跟 ② 数秒内
   │
   ▼
③ winAgent::VDShell 收到策略文件后启动内层客户端
        CDesktopProxy::OnDealAgentUserPolicy → BeginLaunchCSClient
        → 定时器 IDT_CHECK_NESTED_ENABLE 轮询：
              开关=1 且 端口已写入(≠100) 且 用户在线 且 内层客户端未运行
        → LaunchCSClient → CreateProcessW(SangforCSClient.exe)
   │
   ▼
④ winAgent::VDShell 响应内层客户端的认证信息请求
        内层客户端 PostMessage(WM_NESTED_LOGIN_REQ) → OnGetCSClientMsg
        → SendShellMsgToAgent(SMT_NESTED_LOGIN_REQ) →（跨进程窗口消息）→ winAgent::VDAgent
        ※ 挂 10s 超时 IDT_NESTED_LOGIN_QUERY_TIMER
   │
   ▼
⑤ winAgent::VDAgent（独立进程 VDAgent.exe）向 VDC 换取 auth_code
        CVdcLogicHandler::OnReqNestedLogin → SendVDIMsg(AMT_GET_VM_SSO_INFO_REQ)
        ◀ ▶ vdc::agentd 回 AMT_GET_VM_SSO_INFO_RSP
        → 解析 json：code / auth_code / auth_addr / auth_port
        → 写 NestedLogin\addr_vdc、\port_vdc
        → 组 SMT_NESTED_LOGIN_RSP 回 winAgent::VDShell
   │
   ▼
⑥ winAgent::VDShell 把 auth_code 交给内层客户端
        SendMsgToCSClient → SendMessageTimeout(WM_COPYDATA, WM_NESTED_LOGIN_RSP)
        → cds.dwData = VDShell 主窗口句柄（防伪造）
   │
   ▼
⑦ 内层客户端凭 auth_code 完成认证（详见 windows 侧 §3.25）
        AUTH_NESTED → ▶ vdc::mod_twf → 资源界面
   │
   ▼
⑧ ▶ vdc::tcmgrd 把内层长连接标记为嵌套客户端
        TimeqryWorker 收 NestedClient → SetNestedClient(true) → AckNestedClient
        → 该连接跳过保活与准入条件检查
```

**（三）三个必须分清的"开关/地址/凭据"**

| 名称 | 写入者 | 注册表值名 | 含义 |
|---|---|---|---|
| 开关 | `RVLAgent`（解析策略） | `enable` | 是否启用内嵌登录；`VDShell` 只认 `== 1` |
| 外层地址 | `RVLAgent`（收 SPICE 消息） | `addr` / `port` | 瘦终端侧送上来的 VDC 地址；`port` 默认哨兵 `100` |
| VDC 下发地址 | `VDAgent`（解析 VDC 回包） | `addr_vdc` / `port_vdc` | 内层**优先**使用的地址 |
| 一次性凭据 | `VDAgent` → `VDShell` →内层客户端 | 不落注册表（`auth_code` 只在消息里传） | `auth_code`，一次性 |

> **最实用的一条**：`port` 的默认值是 `100`，`VDShell` 用它当"还没写进来"的哨兵（`uPort == uDefault`）。**如果 VDC 真的监听 100 端口，会被误判为未写入而永不拉起内层客户端。** 排查时若端口确实是 100，就是撞上了这个局限 [READ]。

**（四）拉起内层客户端的三道前置条件（缺一不可）**

`LaunchCSClient` / `BeginLaunchCSClient` 与轮询定时器共同构成四道闸门：

1. **开关**：`enable == 1`，否则 `[NestedLogin]nested login switch off` 直接放弃（`DesktopProxy.cpp:5199-5204`）[READ]。
2. **内层客户端未运行**：`IsCSClientExist()` 检查 `Global\Sangfor_VDI_CSClient_Singleton_Mutex`，存在则 `[NestedLogin]cs client is exist` 放弃（`:5205-5210`）[READ]。
3. **路径可读**：`HKLM\SOFTWARE\Sangfor\VDI\SangforCSClient\SangforCSClientPath`（`:5212-5222`）[READ]。
4. **定时器两条件**：`port != 100` 且 `IsUserOnline(USER_ONLINE_EVENT)`，二者满足才 `LaunchCSClient`（`:5262-5290`）[READ]。**最多 40 次（约 2 分钟）**，超时 `not find port, kill timer`。

**（五）向 VDC 索取 `auth_code` 的时序约束**

- **VDShell 只等 10 秒**（`IDT_NESTED_LOGIN_QUERY_TIMEOUT`）；超时打 `Req AuthCode from VDAgent is timeout...` 并把 `m_hCSClient` 置空 [READ]。
- **内层客户端等 30 秒**（windows 侧 `HandleInfoThread`），失败发 `ERR_NL_GET_AUTH_INFO` [READ]。
- **10 秒 < 30 秒**，所以**先超的必然是 VDShell 那层**——看到内层"卡住"而 VDShell 已经超时，根因在 VDAgent↔VDC 那一段。

> **链路**：瘦终端::虚拟桌面会话进程 →(`VD_AGENT_NESTED_LOGIN_INFO`)→ winAgent::RVLAgent(`HandleVdcAddrInfo`，`rvlagent.log`) → winAgent::RVLAgent(`ParseUserPolicy`:`SBCNestConfig`) → winAgent::VDShell(`BeginLaunchCSClient`→`LaunchCSClient`，`vdshell.log`) →(`WM_NESTED_LOGIN_REQ`)→ winAgent::VDShell(`OnGetCSClientMsg`→`SMT_NESTED_LOGIN_REQ`) →（跨进程窗口消息）→ winAgent::VDAgent(`OnReqNestedLogin`→`AMT_GET_VM_SSO_INFO_REQ`，`vdagent.log`) → ▶ vdc::agentd →(`SMT_NESTED_LOGIN_RSP`→`WM_COPYDATA`)→ 内层客户端(`AUTH_NESTED`) → ▶ vdc::mod_twf；内层长连接 ▶ vdc::tcmgrd 标记 `NestedClient`

#### 3.6.2 关键日志

**（一）本端三进程的判据（`rvlagent.log` / `vdshell.log` / `vdagent.log` 各一段）**

| 步骤 | 日志文件 | 走通了的判据 | 走不通看什么 |
|---|---|---|---|
| ① 收地址 | `rvlagent.log` | `[NestedLogin]get vdc addr info` | `[NestedLogin]data error,port:0` / `set addr to reg failed` / `param inValid` |
| ② 解析策略 | `rvlagent.log` | `[NestedLogin]SBCNestConfig node success!` + `iEnable:1` | 只有前者而 `iEnable:0` → 策略未启用；两者都无 → 策略未到达 |
| ③ 起内层客户端 | `vdshell.log` | `[NestedLogin]uEnable:1`，之后内层进程出现 | `nested login switch off` / `cs client is exist` / `get csclient path failed` / `current session is not active` / `not find port, kill timer` |
| ④ 转请求 | `vdshell.log` | `[NestedLogin]recv nested login msg from vdagent...` | `[NestedLogin]Req AuthCode from VDAgent is timeout...` |
| ⑤ 换 authcode | **`vdagent.log`** | `[NestedLogin]send nested login msg to vdc` → `[NestedLogin]get nested login msg from vdc` → `[NestedLogin]auth addr:%s, port:%d` | `[NestedLogin]json parse failed` / `[NestedLogin]recvice vdc msg is null` / `[NestedLogin]msg size is over 4KB` |
| ⑥ 交付 | `vdshell.log` | 无"成功"日志（只在失败时打） | `[NestedLogin]SendCopyDataMessage WM_NESTED_LOGIN_RSP msg failed!` |
| ⑧ VDC 标记嵌套 | `tcmgrd` 日志 | `client is nested client, session:%s, ip:%s` | 无此行 → 该连接会走主会话保活/准入，可能被提前注销 |

**（二）本端实测（`rvlagent.log`，开关关闭时）**

```
01-01 11:05:04   2808:2720   [I]:rvlagent  {ParseUserPolicy::SetUserGrpolicy:4506} [NestedLogin]SBCNestConfig node success!
01-01 11:05:04   2808:2720   [I]:rvlagent  {ParseUserPolicy::SetUserGrpolicy:4514} [NestedLogin]iEnable:0
01-01 11:05:04   2808:2720   [I]:rvlagent  {VDAgent::dispatch_message:6602} [NestedLogin]get vdc addr info
```

**读法**：

- **三行的顺序是"②→①"而非"①→②"**：策略解析先完成（同一时刻 `:05:04`），地址随后到达。**说明两者是并行的两条线，不要假定谁先谁后。**
- **`iEnable:0` 且 `get vdc addr info` 同时出现**是最常见的正常态：**链路通、功能关**。这一组在样例机器上每次登录都成对出现 [READ]。

**（三）本端实测（`vdshell.log`，开关关闭时）**

```
02-14 08:51:41   7544:1860   [I]:vdshell  {CDesktopProxy::BeginLaunchCSClient:5102} [NestedLogin]uEnable:0
02-14 08:51:41   7544:1860   [W]:vdshell  {CDesktopProxy::BeginLaunchCSClient:5106} [NestedLogin]nested login switch off
```

**读法**：**`uEnable` 由 `VDShell` 自己从注册表读一次**，与 `RVLAgent` 的 `iEnable` **是两个进程各读一次**——`iEnable` 是解析策略时的值，`uEnable` 是拉起时的值。**两者理论上应一致；不一致（如 `iEnable:1` 但 `uEnable:0`）说明策略写入注册表后又被改回，或两个进程读到的时间点不同。**

#### 3.6.3 历史案例

| 案例 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| 功能开了但内层客户端不起来 | `rvlagent.log` `iEnable:1`，`vdshell.log` `uEnable:1` 后无内层进程，2 分钟后 `not find port, kill timer` | 外层客户端未把 VDC 端口送进来，`port` 停在默认值 `100`；定时器 40 次后放弃 | 查瘦终端侧 `SendVdcAddrPortToAgent`；确认 `SangforCore.dll` 的 `GetVdcAddrInfo` 可用 |
| 内层客户端反复起不来 | `vdshell.log` `cs client is exist` | 上次会话的内层客户端未退净，单实例互斥仍被占用 | 等其退出后重登；持续出现查内层客户端是否有残留进程 |
| 内层登录卡住 | `vdshell.log` `Req AuthCode from VDAgent is timeout...` | 10 秒内未从 `VDAgent` 拿到 `auth_code`；VDC 未回包或回包解析失败 | 查 **`vdagent.log`** 有无 `send nested login msg to vdc` 与对应的 `get nested login msg from vdc` |
| VDC 回包被丢弃 | **`vdagent.log`** `[NestedLogin]msg size is over 4KB` | VDC 回包超过 `MAX_VDPACKET_SIZE` | 查 VDC 侧 `AMT_GET_VM_SSO_INFO_RSP` 内容是否异常膨胀 |
| 内层连错 VDC | 内层访问的地址与预期不同 | 内层优先用 `addr_vdc`（VDC 下发），`IsVPNAvailable()` 不通才回退 `addr`（外层送入） | 对比注册表 `NestedLogin` 下 `addr/port` 与 `addr_vdc/port_vdc` 两组值 |
| 内层会话被提前注销 | 内层登录后不久被踢 | ▶ `vdc::tcmgrd` 未收到 `NestedClient`，该连接按主会话做保活与准入检查 | 查 `tcmgrd` 日志有无 `client is nested client`；无则查客户端是否发送 `NestedClient` |
| 内层会话长时间在线不被踢 | 主会话到点注销，内层仍在 | 内层已被正确标记 `is_nested_client`，**设计上跳过准入检查** | 非故障；如需一并退出，应由外层注销连带关闭内层客户端 |

#### 3.6.4 排障指南

**第一步：先读开关，再谈链路。**

| 位置 | 关键字 | 结论 |
|---|---|---|
| `vdshell.log` | `[NestedLogin]uEnable:0` | 功能未启用，**结束排查**，去 VDC 开策略 |
| `rvlagent.log` | `[NestedLogin]iEnable:0` | 同上（策略里 `SBCNestConfig enable` 为 0） |
| 两处都为 `1` | — | 进入第二步 |

**第二步：按"哪一端没到位"分路。**

| 症状 | 判据 | 下一步 |
|---|---|---|
| 内层进程未出现 | `uEnable:1` 但无进程 | `not find port` → 查 ①；`current session is not active` → 查用户是否在线；`cs client is exist` → 查残留进程 |
| 内层出现但登录无响应 | `Req AuthCode ... timeout` | 查 **`vdagent.log`** 的 `send nested login msg to vdc` / `get nested login msg from vdc` 是否成对 |
| authcode 已回但仍失败 | `auth addr` 已有、内层报认证失败 | 转 windows 侧 §3.25（`AUTH_NESTED` / `mod_twf`） |
| 内层在线后被踢 | `tcmgrd` 无 `client is nested client` | 查客户端 `NestedClient` 消息发送 |

**其它要点：**

1. **`iEnable` 与 `uEnable` 是两个进程各读一次**，不要当成重复日志；**不一致本身就是一个线索**（写入后被改/读的时机不同）。
2. **`port` 默认值 `100` 是哨兵**：VDC 真跑在 100 端口时会被误判为"未写入"，这是代码局限，不要反复怀疑开关。
3. **`get vdc addr info` 不代表功能启用**，它只说明外层送来了地址；**开关只看 `iEnable`/`uEnable`**。
4. **`RegOpenKeyExA ... err(2)` 是"键不存在"**，从未启用过的机器必然出现，属正常。
5. **10 秒（VDShell）< 30 秒（内层客户端）**，先超的一定是 VDShell；看到 `Req AuthCode ... timeout` 就不要去查内层的 30 秒。
6. **`WM_COPYDATA` 携带 VDShell 主窗口句柄做防伪造**，句柄不符会被内层静默丢弃——表现为内层一直等而 `vdshell.log` 无失败记录。
7. **三个进程各管一段，先确定在哪一段**：`RVLAgent`（`rvlagent.log`）收地址 + 解析开关；`VDShell`（`vdshell.log`）拉起内层客户端；`VDAgent`（`vdagent.log`）换 `auth_code`。**"开关已开但没起客户端"去 `vdshell.log`；"起了但登录卡住"去 `vdagent.log`。**
8. **`AUTH_NESTED` 不读本地密码**，内层认证失败与密码无关，不要引导用户改密。
9. **`tcmgrd` 对内层连接跳过保活与准入检查是设计意图**（`CFdSocket.cpp:390-405`），故"内层不随时间计划被踢"属正常，不要当故障。
10. **只有首次嵌套登录才索取 `auth_code`**（windows 侧 `m_bFirstNestedLogin`），同一内层会话内重连不再走 ④⑤，应查内层客户端自身重连逻辑。

### 附 3.7 客户机自检与显示器策略（非上述四项，但本端日常排障量最大）

> 这一节不属于 UPM/SSO/同步 IP/agent 升级，但**占 `vdagent.log` 与 `rvlagent.log` 的绝大多数行**，且客户机侧问题有七成先表现成这两类，故列为附录。

#### 3.7.1 业务数据流

```
客户机启动 → winAgent::VDAgent AgentCheck（自检，vdagent.log）
  → 逐项检查（check agent items）→ 生成 error list
  → [ReportAgentCheckResult]agentCheckResult=AGENT_CHECK_RESULT_OK/NOT_OK
  → ▶ vdc::vmmgrd 收到自检结果
显示器拓扑：
  ▶ vdc::policymgrd / 客户端下发显示器配置 → winAgent::RVLAgent [monitor] 系列
  → dev \\.\DISPLAYN - rect(...) 枚举本机显示设备
  → guest display device index N exceed the monitors of client, so detached（超出即分离）
  → reply monitor config message to client
```

> **链路**：winAgent::VDAgent `AgentCheck`（`vdagent.log`）→ `AGENT_CHECK_RESULT_*` → ▶ vdc::vmmgrd；winAgent::RVLAgent `[monitor]`（`rvlagent.log`）→ 显示器拓扑

#### 3.7.2 关键日志

```
03-21 12:02:04  516:2880   [I]:vdagent  [AgentCheck]logon user name is sangfor
03-21 12:02:04  516:2880   [I]:vdagent  [AgentCheck]wait explorer startup done
03-21 12:02:04  516:2880   [I]:vdagent  [AgentCheck]++++++++++++++ agent check error list begin +++++++++++++++++++++++++++
03-21 12:02:04  516:2880   [I]:vdagent  [AgentCheck]check agent items 1x1F
03-21 12:02:04  516:2880   [I]:vdagent  [AgentCheck]-------------- agent check error list end --------------------------
03-21 12:02:04  516:2880   [I]:vdagent  [ReportAgentCheckResult]agentCheckResult=AGENT_CHECK_RESULT_OK,buffSize=0,errMsg=,errMsgLenUtf8=0
03-21 12:02:04  516:2880   [I]:rvlagent  [monitor]dev \\.\DISPLAY1 - rect(0, 0, 1920, 1080), primary device 1, attached 1
03-21 12:02:04  516:2880   [I]:rvlagent  [monitor]guest display device index 2 exceed the monitors of client, so detached
```

**读法**：

- **自检结论只看两处**：`agent check error list begin` 与 `end` **之间有没有内容**（有 = 有错项），以及 `agentCheckResult` 的值。
- **`check agent items 1x1F` 是"检查项数 × 结果位图"**，`1x1F` 是正常的位模式。
- **`exceed the monitors of client, so detached`（472 条）是"客户机显示器比客户端多，多出来的被分离"**——**这是正确行为**，不是故障。样板里它大量出现，说明该客户机配了多个虚拟显示器而客户端只有一个。

#### 3.7.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | VDC 显示客户机"自检异常" | error list 里有项；`agentCheckResult` 非 OK | 按 `begin`/`end` 之间的项逐条查 |
| （LightRAG 汇总） | 客户机只有一块屏 | `[monitor] guest display device index N exceed ... detached` | 属正确行为（虚拟显示器多于客户端）；如需全部显示，客户端侧要多屏配置 |

#### 3.7.4 排障指南

1. 自检：看 `error list begin` 与 `end` 之间。
2. 显示器：`[monitor]` 的 `detached` 是正常行为，**只有"客户端应有却 detached"才是故障**。
3. `vdinit.log` 的 `Failed to OpenProcess` / `VDShell create failed` **是重试常态**（各 1000+ 条），判据是**最终 `vdshell` 进程在不在**。

---

## 四、本端专有坑

| 坑 | winAgent 的表现 | 说明 |
|---|---|---|
| **它是服务端套件** | 部署在客户机内、SYSTEM 常驻、不弹界面 | 排障从"哪个服务 / 哪份日志"入手 |
| **一组服务而非一个进程** | `rvlagent`/`vdagent`/`vdinit`/`upm`/`vdsso`/`vdshell` 各有日志 | 先判断"是哪个服务" |
| **日志格式** | `MM-DD HH:MM:SS pid:tid [I]:模块  消息 {函数:行号}` | 级别单字母、模块名全小写 |
| **UPM 拼写错误** | `PocilyStatus`、`upm funtion` | **grep 必须照原样** |
| **UPM 三层判据** | 收到 → 写入 → 可用 | `recv VD_AGENT_USER_POLICY` → `Set key ok` → `PocilyStatus` |
| **SSO 的 1396 条同值日志** | `query sso loginmode key : 0` 反复出现 | 凭据提供程序被枚举，**不是反复失败** |
| **同步 IP 无日志** | `send_guest_ip4_mac_address` 不打印 IP | 只能用通道是否活间接判断 |
| **同步 IP 是应答制** | `VD_AGENT_GUEST_ADDRESS` 由对端发起 | "不同步"先怀疑对端没问 |
| **升级日志不在 SFLogs** | 在 `vmtools/Sfp2v/Log/`，**UTF-16LE** | 直接 grep 会失败 |
| **`VDAgentUpdate` 是一次性的** | 装完自我禁用 | 服务列表里看不到是正常 |
| **大量"失败但正常"** | `Failed to OpenProcess`(1035)、`VDShell create failed`(1002)、`detached`(472) | 都是重试/正确行为 |
| **`svolagent` 全是 RPC 失败** | `Connect platform rpc server failed` | 宿主 RPC 未就绪的常态 |

---

## 五、待确认项

| # | 待确认内容 | 已掌握 | 缺什么 |
|---|---|---|---|
| 1 | 同步 IP 的完整请求链 | `VD_AGENT_GUEST_ADDRESS` + `get/send_guest_ip4_mac_address` | 未确认发起方是 VDC 还是宿主的 vmtools 侧 |
| 2 | 同步 IP 是否支持 IPv6 | 函数名只有 `ip4` | 未查到 v6 分支 |
| 3 | `GetSSOLoginMode` 返回值枚举 | 样板只有 `0` | 未拿到 `1..N` 各模式含义 |
| 4 | `PocilyStatus` 各值含义 | 已知 `3 = GET_FAILED` | 未拿到 `0/1/2` 定义 |
| 5 | `VDAgentUpdate` 安装后的服务重建细节 | `PostMessageLoop` 自我禁用 | `InstallAgentUpdate` 后半段未逐行读完 |
| 6 | `AGENT_UPDATE_*` 状态是否有第 4 种 | 已确认 0–3 | 未确认是否有"已是最新"状态位 |
| 7 | `upm` 与 `vdagent` 的本地通道协议 | `send query upm policy message to vdagent` | 未查本地通道的消息定义 |
| 8 | `check agent items 1x1F` 的位图含义 | 样板恒为 `1x1F` | 未查位定义 |

---