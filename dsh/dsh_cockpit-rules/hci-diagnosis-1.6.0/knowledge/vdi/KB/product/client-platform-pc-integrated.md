# PC一体化客户端 架构知识库

> PC一体化由 SfSso、SfVDRegFltr、SfShellAgent、nw.exe 和 SangforCSClient 等模块组成，通过 install-in-one.exe 手动安装，实现了将老旧PC转化为可访问虚拟机的轻量级终端。

## 环境信息

- 终端类型：PC一体化客户端
- platform_key：`client-pc-integrated`
- 仓库路径：git@cs.devops.sangfor.org:VDI/Windows/wins.git
- 相对目录：`./`
- 知识库路径：kb/vdi-kb/客户端/PC一体化客户端
- 架构文件：client-platform-pc-integrated.md
- 最低支持版本：VDI5.4.5

## 项目简介

PC一体化客户端是 VDI windows 通用客户端的一种安装模式（另一种为普通模式）。管理员通过 `install-in-one.exe`（NSIS 打包）把一体化组件安装到一台普通 PC 上，即可把这台老旧 PC 转变为只能访问虚拟机的轻量级终端。其核心行为：

1. 安装时自动注册本地管理员账号 `sangforsslvdi`（备注"VDI专用账户"），并写入开机自启动策略。
2. 系统开机后由 `winlogon` 通过 `RedirUserinit` 注册表项拉起 `SfShellAgent.exe`，`SfSso` 凭据提供者实现该账号的自动登录（AutoLogon）。
3. 登录后不启动 `explorer.exe`，由 `SfShellAgent.exe` 接管 Windows 窗口管理器（shell），创建独立的 VDI 桌面 `SangforSslVdiClientDesktop` 并切换过去。
4. 在 VDI 桌面上全屏置顶拉起 `nw.exe`（node-webkit）渲染 VDI_PORTAL 资源门户，用户只能看到资源列表，无法进入系统桌面、任务栏、系统设置。
5. `SfVDRegFltr.sys` 内核微过滤驱动在注册表层面拦截对 `UserInit` 的读取，返回 `SfShellAgent.exe`，从内核层阻止 explorer 启动、拦截任务管理器启动。
6. `SangforCSClient.exe` 检测到处于一体化环境后，自动隐藏登录界面、强制自动登录、跳过资源网页、使用更长的远程应用重试策略。

不安装一体化组件时为普通（PC）模式：可以进入系统桌面、系统设置、任务栏等系统组件，`RedirUserinit` 不生效、`SfShellAgent` 不发生桌面接管。

**关键区别速览**

| 维度 | 普通模式 | PC一体化模式 |
|------|----------|--------------|
| explorer | 正常启动 | 被禁止启动（`RedirUserinit` + 驱动过滤） |
| 系统桌面 | 可进入 | 被 VDI 桌面 `SangforSslVdiClientDesktop` 接管 |
| 任务栏/系统设置 | 可用 | 被禁用/拦截 |
| 登录方式 | 用户手动输入 | `sangforsslvdi` 自动登录（SfSso） |
| 资源入口 | 客户端主界面 | nw.exe 全屏渲染 VDI_PORTAL |
| 虚拟打印 | 支持 | **不支持**（见注意事项） |

## 关键事项（注意事项）

- PC一体化场景下，**不支持虚拟打印功能**。
- 一体化组件安装前会检查是否已存在 `VDsso.dll`/`xsso.dll`（深信服VDI已安装），若存在则中止安装（详见"安装与卸载"）。
- 一体化组件安装依赖独占互斥体 `Global\SSLUSR_VDI_LOGIN`，若已存在说明已有终端在一体化会话中，安装会中止并返回 1603。
- 卸载 `SfSso` 时会把 `RedirUserinit` 恢复为 `Userinit` 的值，并反注册 SfSso 凭据提供者；`sangforsslvdi` 账号只被禁止（`UF_ACCOUNTDISABLE`）而不删除。
- 一体化模式下，`nw.exe` 及资源列表中不展示远程应用（REMOTEAPP）与共享桌面（SHAREDESK）资源（一体化去掉了这两类资源的显示，保留独享桌面 `VIRTUALDESK`）。
- 一体化模式下 SangforCSClient 自身退出后**不会自动重启**（由 SfShellAgent 的进程守护负责拉起）。
- 用户可以在 VDI 桌面与 Default 桌面之间切换（热键 Alt+F9 回默认桌面，Alt+F10 回 VDI 桌面），退出 VDI 桌面需校验管理员密码。

## 模块列表

一体化相关模块（本模式独有的核心模块）：

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|----------|--------|--------|
| SfSso | SfSsoXP.dll / SfSsoX86.dll / SfSsoX64.dll | 一体化 SSO 库。通过 Credential Provider（Win7+）或 GINA（XP）实现 `sangforsslvdi` 账号的自动登录；注册本地管理员账号、下发系统组策略、写入 `RedirUserinit` 自启动项；通过 minifilter 驱动设备读写"是否自动登录"状态 | `<终端代码路径>/x86/SfSso` | - （`_SFLOG_CS_SFSSO_` 标签） |
| SfVDRegFltr | SfVDRegFltr.sys | 一体化注册表微过滤内核驱动（基于 minifilter，RegFlt.c）。开机时过滤 winlogon 对 `HKLM\...\Winlogon\UserInit` 的查询，将返回值改写为 `SfShellAgent.exe`，从而禁止 explorer 启动并拦截任务管理器进程启动；同时对外提供 IOCTL 供 SfSso 读写自动登录状态 | `<终端代码路径>/x86/Drivers/FltDrv/SfVDRegFltr` | - |
| SfShellAgent | SfShellAgent.exe | 一体化 shell 控制器，替换系统 explorer。登录后创建并切换到 VDI 桌面 `SangforSslVdiClientDesktop`，全屏置顶拉起并守护 `nw.exe` 与 `SangforCSClient.exe`；提供桌面切换/退出校验/网络设置/管理中心等 UI | `<终端代码路径>/x86/SfShellAgent` | - （`_SFLOG_CS_SHELL_` 标签） |
| nw | nw.exe | 基于 node-webkit 的浏览器进程，全屏渲染 VDI_PORTAL 资源门户（一体化终端的"桌面"界面）。作为 SfShellAgent 的守护子进程运行于 VDI 桌面 | `<终端代码路径>/x86/SangforWebkit`（安装包路径 `SangforWebkit\nw.exe`） | - |
| VDI_PORTAL | index.html + js/ + conf.xml + rclist.xml | nw.exe 全屏渲染的资源门户（一体化终端外观）。顶部面板（时钟/连接/退出/用户菜单/网络托盘/电源菜单）+ 资源列表 `#rcvdcs`/`#rcgrps`/`#rclist`；通过 NPAPI 插件 `SFChrome` 与客户端进程 IPC | `AutoInstallPack\Windows\install\SangforWebkit\VDI_PORTAL` | - |

与普通模式共享的模块（完整列表见 `client-platform-windows.md`）中，一体化场景会被特殊使用的模块：

| 模块名称 | 输出文件 | 一体化场景下的作用 | 源码路径 | 日志文件 |
|--------|----------|--------------------|--------|--------|
| SangforCSClient | SangforCSClient.exe | 客户端主程序。启动时通过 `SetVdiRunMode()` 检测一体化环境，切换 UI 为自动登录模式、隐藏地址/语言栏、跳过资源网页、使用一体化重试参数；支持 `/ShortCutAutoLogin`、`/DtpArgHide`、`/DtpArgShow` 命令行 | `<终端代码路径>/x86/SangforCSClient` | CSClient.log |
| SangforECPlugin | SangforECPlugin.dll | NPAPI 插件，向 VDI_PORTAL 暴露 `SFChrome` 桥接对象（`ShowWindowCommand`/`PowerCommand`/`GetUDMRes`/`Wifi*` 等），实现门户页面与客户端进程的双向通信 | `<终端代码路径>/x86/SangforECPlugin` | - |
| SfRemoteAppClient | SfRemoteAppClient.exe | 远程应用资源调度中心，含"系统运行模式检测（PC一体化判断）"功能 | `<终端代码路径>/x86/vRemoteApp/vRemoteAppClient/SfRemoteAppClient` | app_client.log |

> 说明：一体化模式与普通模式共享绝大部分底层模块（会话进程、重定向插件、USB 组件等），此处不再重复，请参见 `client-platform-windows.md` 的"模块列表"。蓝牙能力由通用模块 BluetoothDeviceManager/BDManager.exe 提供（SfRemoteAppClient 在 `GetVdiRunMode()` 一体化判定 + Win10 及以上时拉起），一体化本身没有专门的蓝牙实现，故不作为一体化专属能力列出。

## 子模块与关键实现细节

### SfSso

- **账号注册**：创建本地用户 `sangforsslvdi`（`PC_ONE_USER_NAME`），通过 `NetUserAdd`（level 1）建立用户并加入 `Administrators` 本地组（本地管理员）；账号标志 `UF_SCRIPT | UF_DONT_EXPIRE_PASSWD | UF_PASSWD_CANT_CHANGE`，注释为"VDI专用账户"。默认密码经双重异或混淆存储（`LOGON_USER_KEY = 0x12`）。`UnRegisterVDIUser` 仅禁用账号（`UF_ACCOUNTDISABLE`），不删除。
- **凭据提供者 CLSID**：Provider `{69661373-9518-4959-9A48-236575284657}`，Filter `{97986B4D-D2DA-430A-940D-303BB1ED5726}`；注册表值名 `SangforSslCredentialProvider` / `SangforSslCredentialFilter`。
- **自动登录**：`SSOProvider::GetCredentialCount` 对 `CPUS_LOGON`/`CPUS_CREDUI`（或 `CSsoLogon::QuerySsoAutoLogon()` 时的 `CPUS_UNLOCK_WORKSTATION`）设置 `*pbAutoLogonWithDefault=TRUE, *pdwDefault=0`，即自动选用默认凭据登录；`SetSelected` 恒返回 FALSE（设计如此，避免用户看到凭据 UI）。
- **凭据过滤器**：`SSOCredentialFilter::Filter` 在 `CPUS_LOGON` 且驱动报告"不自动登录"且当前为 `IsSangforsslvdiLogon()` 时，设置 `g_bIsAutoLogin=TRUE` 并把 cpus 改写为 `CPUS_UNLOCK_WORKSTATION`（走解锁流程而非登录流程）；解锁时拒绝其他所有凭据提供者。
- **密码存储**：从 `HKLM\SOFTWARE\Sangfor\VDI\SangforCSClient\CSUserInfo`（`REG_BINARY`，`KEY_WOW64_32KEY`）读取，RC4 密钥 `SangforUIAutoLogin`，明文格式 `user\0...\tpassword`；临时脏值键 `CSUserInfoTmp`。
- **驱动 IPC**：`QuerySsoAutoLogon`/`SetSsoAutoLogon` 通过设备 `\\.\SfRegFilterDevice` 及 IOCTL `FLT_DRV_CTL_CODE_QUERY_SSO`/`_SET_SSO` 读写自动登录状态。
- **注册时下发的策略**：`DisableCAD=1`、`AutoAdminLogon="0"`、`DisableLockWorkstation=1`、`HideFastUserSwitching=1`、Win8+ 的 `AllowLockScreen=0`/`NoLockScreen=1`、Run 项 `SfShellAgent=%WinDir%\SfShellAgent.exe`。
- **XP GINA 模式**：`GinaDll` 指向 `SfSsoXP.dll`，Hook `WlxDialogBoxParam`；登录/注销对话框模板 ID 1450/1500（注销）、1850/1950（锁定），控件 ID 1502/1503/1504（注销）、1953/1954/1956（锁定）。
- **IPC**：互斥体 `Global\SSLUSR_VDI_LOGIN`；`IsUserLogon()`、`IsSangforsslvdiLogon()`（基于 WTS 会话）。

### SfShellAgent

- **三种启动角色**（命令行）：
  - 无参数 → `DoClientInitApp`（初始化，等待 shell ready）
  - `/DoAgent` → `DoVdiShellAgent`（VDI 桌面 shell 主逻辑）
  - `/DoManagerCenter` → `DoVdiManagerCenter`（管理中心，安装包最后一步调用）
- **TCI 判断**：`GoRunThread()` 读取 `ReadTciLoginInfo()`，若非 `LOGINMODE_ONLINE`/`LOGINMODE_UNUSED`（即非 TCI 在线登录模式），则 `EnableFltrDrvFltered(FALSE)` 关闭驱动过滤并 `LaunchUserinitProcess()` 直接启动普通 shell（不接管桌面）。
- **VDI 桌面接管**：`CreateVdiDesktop()` 创建桌面 `SangforSslVdiClientDesktop`（`DF_ALLOWOTHERACCOUNTHOOK`、`GENERIC_ALL`），随后 `SwitchDesktop` 切换，并对桌面内核对象设置低完整性 `S:(ML;;NW;;;LW)`。
- **单实例与清理**：`DoVdiShellAgent` 用互斥体 `SfSslShellAgentAgentInstanceMutex` 保证单实例；清理 `HKCU\Software\Sangfor\VDI\TciLogout`；`EnableShellDesktopSwitch()`；`CreatePcInOneEvent()` 创建事件 `SfSslEventPcInOne`；`InitAgentShareMem()` 建立共享内存 `SangforSslVdiPcInOneShareMem`（结构 `PcAgentCommData`，含 `m_bFirstCSLogon`）；启动 3 个工作线程（VdiDesktopAgent/DefaultDesktopAgent/VdiMonitorAgent）。
- **进程守护 CVdiProcMonitor**：先把 CS 客户端加入守护列表（`AddCSClientToRunList`，路径取自注册表 `SOFTWARE\Sangfor\VDI\SangforCSClient\SangforCSClientPath`，默认 `"%ProgramFiles%\Sangfor\VDI\SangforCSClient\SangforCSClient.exe" /ShortCutAutoLogin`），再加入 `nw.exe`（`%ProgramFiles%\Sangfor\VDI\SangforWebkit\nw.exe`）；最多重启 5 次，进程退出即重启，在 VDI 桌面上通过 `LaunchProcessInVdiDesk`/`CreateProcessBySangfor` 拉起；退出事件 `SangforSslEventProcMonExit`。
- **互斥体/事件**：`SfSslShellAgentInitInstanceMutex`、`SfSslShellAgentAgentInstanceMutex`；事件 `ShellDesktopSwitchEvent`、`ShellReadyEvent`（`EXPLORER_SHELL_READY_EVENT`，INIT 最多等 30s）、`SfSslEventPcInOne`、`SangforSslEventProcMonExit`。
- **窗口**：主窗口名 `VDIDESKTOP_MAIN`（CSClient 用 `FindWindow("VDIDESKTOP_MAIN")` 定位）；对话框 SfVDShellAgentDlg（隐藏，经 `UM_MSG_SHELLAGENT_SHUTDOWN` 关闭）、VdiDeskAgentDlg（全屏 VDI 桌面，含 300ms 桌面重切定时器、屏蔽 Alt+F4、管理员密码校验）、ManagerCenterDlg（VDC IP）、IpSettingDlg、AdminVerifyDlg（MD5 比对 `HKLM\SVPN_REG_PCINONE\AdminInfo`）、DefaultDeskAgentDlg、VdiBkDlg（副屏壁纸）。
- **注册表/消息**：写 `HKCU\...\Policies\System\DisableTaskMgr`、`HKLM\SVPN_REG_LOGININFO\LoginInfo0`（VDC 地址）、`HKCU\...\CTF\LangBar\ShowStatus`；窗口消息 `WM_SWTICH_TO_DEFAULT (WM_USER+1001)`、`WM_VDIDESKTOP_HIDE`、`WM_SHOW_ETHERNET`、`WM_LOGONUI_REDRAW (WM_USER+1059)`。
- **热键**：默认桌面热键 Alt+F9（`DEFAULT_DESK_HOTKEY`），VDI 桌面热键 Alt+F10（`VDI_DESK_HOTKEY`）。

### SangforCSClient 的一体化处理

- **环境检测**：`CSangforCSClientApp::SetVdiRunMode()`（在 `InitInstance` 中调用）判定：事件 `SfSslEventPcInOne` 存在 **且** 当前线程桌面名为 `SangforSslVdiClientDesktop` → `m_bVdiPcInOne=TRUE`（全局宏 `g_bIsVdiPcInOne`）。
- **界面状态机**（`SvpnAddressDlg.h`）：`MODE_NORMAL`、`MODE_PC_IN_ONE_AUTO_LOGON`、`MODE_PC_IN_ONE_SETTING`、`MODE_PC_IN_ONE_CONN_SETTING`、`MODE_PC_IN_ONE_SAVING`；菜单消息 `UM_SHOW_PCINONE_WND (WM_USER+1)`。
- **一体化行为**：隐藏地址栏/语言栏；强制进入自动登录模式；禁止窗口拖动（屏蔽 `SC_MOVE`）；跳过资源网页（`CSLogonManager.cpp`）；远程应用重试更久（`SLEEP_TIMES_PCINONE`=500ms、`STRAT_REMOTEAPP_TIMES_PCINONE`=100）；超时注销时显示 `CTimeoutTipDlg` 而不调 `TimeOutExe`；**一体化模式下 CSClient 自身不重启**（由 SfShellAgent 守护拉起）；进/出会话时 `DisableLockWorkstation(TRUE)`，登录成功时 `DisableLockWorkstation(FALSE)` 并 `UpdatePCOneRegPWD`。
- **密码与账号**：`SaveUserPasswordForPCOneLock`/`GetUserPasswordForPCOneLock`（RC4 密钥 `SINFORUI_RC4CPY = "SangforUIAutoLogin"`）；`UpdatePCOneRegPWD` 将 `CSUserInfoTmp` 提升为 `CSUserInfo`；`createTciLogoutKey` 建 `HKCU\Software\Sangfor\VDI\TciLogout`；`DecryptUserInfo`/`EncryptUserInfo`。
- **注册表**：`HKLM\SOFTWARE\Sangfor\VDI\PCINONE`（`IsNeedPassword`、`IsEditlogininfo`）、`HKLM\SOFTWARE\Sangfor\VDI\SangforCSClient\CSUserInfo[_Tmp]`、`HKCU\Software\Sangfor\VDI\TciLogout`、`HKLM\SANGFOR_TCI_OSAGENT_REG_KEY\SANGFOR_TCI_LOGININFO`（WOW64_32）。
- **崩溃日志**：`C:\SangforCSClient_%d%d%d.log`、`C:\SangforCSClient.dmp`；日志标签 `_SFLOG_CS_CLIENT_`。

### VDI_PORTAL（nw.exe 渲染的门户）

- 一体化终端的"桌面"是一个 node-webkit 全屏窗口：`package.json` 的 `main = ../SangforWebkit/VDI_PORTAL/index.html`，窗口 `frame:false`、`toolbar:false`、`fullscreen:true`。
- `index.html`：顶部面板（时钟、连接/退出、用户菜单：改密/手机/系统设置、消息框、网络/WiFi 托盘、电源菜单：注销/重启/切到本地/关机）；主体容器 `#rcvdcs`/`#rcgrps`/`#rclist`；加载遮罩 `#mask`；NPAPI `<embed id="SFChrome" type="application/x-npECWebkitPlugin">`；onload 调 `CscmObj.ShowWindowCommand("VDITOPHIDE")`。
- 所有与客户端进程的交互均通过 `SFChrome` 插件（无 WebSocket/无 nw API）：`ShowWindowCommand`、`doConfigure("CONF SETTING RAPPEXEC ...")`、`CONF STARTPROGRAM`（base64）、`GetUDMRes`、`Wifi*`、`PowerCommand`、`CheckCloseRes`、`IsUserLogin`、`logout`。
- 每 3 秒轮询一次资源；单资源时自动拉起；一体化模式下过滤掉 REMOTEAPP/SHAREDESK 资源；追加一个合成的"本地桌面"分组 `LOCALDESK`（id `-4`）。
- 配置：`config.js`（`VDI_CLIENT_CONFIG` VERSION 4.3、`PROXY ./rclist.xml`、`AUTH_SVR ./conf.xml`、`PAGE_SIZE 15`）；`conf.xml`（`<Other login_name enableautologin=1 deviceversion="VDI4.3">`、TcConf `vdc_lan_ip`/`vdc_lan_port 443`、Sso `enable=1`）；`rclist.xml`（Rc 属性 name/id/type/proto/svc/host/port，Group `id`/`name`/`type`，示例 `svc="VIRTUALDESK" rc_grp_id=5`）。

## 核心数据流

### 一体化终端启动 → 自动登录 → shell 接管

```
上电 → BIOS → Windows 启动
  │
  ├─ 内核加载 SfVDRegFltr.sys（微过滤驱动）
  │     └─ 拦截 winlogon 读取 HKLM\...\Winlogon\UserInit
  │           └─ 返回 "SfShellAgent.exe"（而非 explorer.exe）
  │
  ├─ winlogon 依据 RedirUserinit 拉起 SfShellAgent.exe
  │
  ├─ SfSso（凭据提供者）触发自动登录
  │     ├─ SSOProvider::GetCredentialCount → pbAutoLogonWithDefault=TRUE
  │     ├─ 从 HKLM\...\SangforCSClient\CSUserInfo 取 RC4 加密的 user\pwd
  │     └─ 以 sangforsslvdi 账号登录（AutoLogon）
  │
  ├─ SfShellAgent 接管 shell
  │     ├─ GoRunThread() → ReadTciLoginInfo()，判定是否 TCI 在线登录
  │     │     └─ 非在线 → 关闭驱动过滤 + LaunchUserinitProcess()（普通 shell，退出流程）
  │     ├─ CreateVdiDesktop("SangforSslVdiClientDesktop") + SwitchDesktop + 低完整性
  │     ├─ CreatePcInOneEvent("SfSslEventPcInOne")
  │     ├─ InitAgentShareMem("SangforSslVdiPcInOneShareMem", PcAgentCommData)
  │     ├─ 启动 3 个桌面/监控线程
  │     └─ CVdiProcMonitor 守护并拉起：
  │           ├─ nw.exe（%ProgramFiles%\Sangfor\VDI\SangforWebkit\nw.exe）
  │           └─ SangforCSClient.exe /ShortCutAutoLogin
  │
  ├─ nw.exe 全屏渲染 VDI_PORTAL（index.html）
  │     └─ 通过 NPAPI SFChrome 插件与客户端进程 IPC（GetUDMRes/PowerCommand/…）
  │           └─ 3s 轮询资源列表，一体化模式下过滤 REMOTEAPP/SHAREDESK
  │
  └─ SangforCSClient 启动
        ├─ SetVdiRunMode()：SfSslEventPcInOne 存在 + 桌面名为 SangforSslVdiClientDesktop
        │     → g_bIsVdiPcInOne = TRUE
        ├─ 切 UI 为 MODE_PC_IN_ONE_AUTO_LOGON，隐藏地址/语言栏，禁止窗口拖动
        ├─ 跳过资源网页，直接进入连接流程
        └─ 连接成功 → DisableLockWorkstation(FALSE) + UpdatePCOneRegPWD
```

### 桌面切换与退出

```
VDI 桌面 (SangforSslVdiClientDesktop)  ←→  Default 桌面
   │                                        │
   │ Alt+F9 (DEFAULT_DESK_HOTKEY) ──────────┘
   └──────── Alt+F10 (VDI_DESK_HOTKEY)
   │
   └─ VdiDeskAgentDlg 300ms 定时器 → 切换后重新置顶
         └─ 退出 VDI 桌面需 AdminVerifyDlg 校验管理员密码（MD5 vs HKLM\SVPN_REG_PCINONE\AdminInfo）
```

### 安装流程（install-in-one.exe）

```
install-in-one.exe (.onInit)
  ├─ 创建互斥体 Global\SSLUSR_VDI_LOGIN（已存在则中止，返回 1603）
  └─ CheckSSOFile：若存在 VDsso.dll/xsso.dll 则中止（避免与 VDI客户端冲突）
  │
  ├─ 依次安装 15 个子安装包：
  │   ECBase → ECAgent → SuperExe → SuperService → SangforServiceClient →
  │   SangforCSClient → VC2010Redist → HTP → SangforUpdate → SangforRApp →
  │   VDFilter(SfVDRegFltr) → SfSso → SangforWebkit → Webkit → SangforECPlugin
  │
  ├─ 写注册表 IsEnableDpiSync=0、UsePrimaryDpi=0、ModuleMD5
  ├─ SangforSso.nsi：拷贝 SfSsoXP/X86/X64.dll、ComHelper、SfShellAgent.exe
  │     └─ 写 Winlogon\RedirUserinit = "$WINDIR\SfShellAgent.exe,"
  ├─ SfVDRegFltr.nsi：安装 SfVDRegFltr.sys 驱动（SfFltDrvInst.exe /Install，DrvType "Fltr"）
  │
  └─ ExecWait '"$PROGRAMFILES\Sangfor\VDI\SangforSso\SfShellAgent.exe" /DoManagerCenter'
        └─ 安装完成提示重启（依据 HKLM\SOFTWARE\Sangfor\VDI\RemoteAppClient\NeedRestart）
```

## 模块依赖关系图

```
                        ┌──────────────────────────┐
                        │  winlogon（系统）         │
                        └─────────────┬────────────┘
                                      │ RedirUserinit = SfShellAgent.exe,
                                      ▼
     ┌──────────────────┐   ┌──────────────────────────┐
     │ SfVDRegFltr.sys  │◄──┤      SfShellAgent.exe     │
     │ （微过滤驱动）     │   │  （shell 控制器/守护）     │
     │  · 过滤 UserInit  │   └───┬──────────────────┬───┘
     │  · IOCTL 自动登录  │       │ 创建/切换桌面      │ 守护并拉起
     └────────▲─────────┘       ▼                  ▼
              │ IOCTL      ┌──────────────┐  ┌──────────────┐
              │             │ VDI 桌面      │  │  nw.exe      │
     ┌────────┴─────────┐   │ SangforSslVdi│  │  (VDI_PORTAL)│
     │    SfSso.dll     │   │ ClientDesktop│  └──────┬───────┘
     │ （凭据提供者）    │   └──────────────┘         │ NPAPI SFChrome
     │  · 注册账号       │                            ▼
     │  · 自动登录       │                    ┌──────────────────┐
     └────────┬─────────┘                    │ SangforECPlugin  │
              │ 读 CSUserInfo(RC4)            └──────────────────┘
              ▼
     ┌──────────────────┐
     │  SangforCSClient │
     │  /ShortCutAuto   │
     │  Login 自动登录    │
     └──────────────────┘
```

## 日志文件

一体化模块自身多使用统一日志库（`_SFLOG_CS_SFSSO_` / `_SFLOG_CS_SHELL_` / `_SFLOG_CS_CLIENT_` 标签），日志落在统一目录结构中；CS 客户端崩溃另有独立文件。

| 日志文件 | 来源模块 | 说明 |
|----------|----------|------|
| CSClient.log | SangforCSClient | 客户端主日志（`_SFLOG_CS_CLIENT_`），含一体化模式检测、自动登录、注册表写入等 |
| `C:\SangforCSClient_%d%d%d.log` | SangforCSClient | 客户端崩溃日志 |
| `C:\SangforCSClient.dmp` | SangforCSClient | 客户端崩溃转储 |
| app_client.log | SfRemoteAppClient | 远程应用调度日志（含一体化模式判断） |

SfSso / SfShellAgent 未输出独立文件，可在一体化终端统一日志目录中以标签筛选：
- `SfSso`：`_SFLOG_CS_SFSSO_`（关键串如 `Recv cpus:%d!`、`Sangforsslvdi is logon, but cups is CPUS_LOGON!`、`open driver device failed`、`RegOpenKeyEx failed, key = SOFTWARE\Sangfor\VDI\SangforCSClient`）
- `SfShellAgent`：`_SFLOG_CS_SHELL_`（宏 Trace/Info/Warn/Err → WLOG_*/LOG_*）
- `SangforCSClient`：`_SFLOG_CS_CLIENT_` / CSClient.log（关键串如 `TCI is online, logout`、`autologin`、`ReadTciLoginInfo user %s pwd success/failed.`、`get thread desktop failed when set vdi run mode`、`FindWindow(%s) failed`、`[InitAgentShareMem] open share memory mapping failed`、`SaveUserPasswordForPCOneLock`）

## 日志目录结构

读取方式与日志目录结构同 `client-platform-windows.md`（`vdi/KB/product/client-platform-windows.md`）。

## 一体化关键标识常量汇总（排障速查）

| 类型 | 常量 / 名称 | 实际值 |
|------|-------------|--------|
| 事件 | `SF_VDI_PC_IN_ONE_EVENT` | `SfSslEventPcInOne` |
| 事件 | 守护退出事件 | `SangforSslEventProcMonExit` |
| 共享内存 | `VDI_PC_IN_ONE_COMMDATA_NAME` | `SangforSslVdiPcInOneShareMem` |
| 桌面 | `VDI_PC_IN_ONE_DESKTOP` | `SangforSslVdiClientDesktop` |
| 窗口 | `VDI_SHELL_AGENT_MAIN_WND_NAME` | `VDIDESKTOP_MAIN` |
| 互斥体 | 安装独占 | `Global\SSLUSR_VDI_LOGIN` |
| 互斥体 | SfShellAgent 单实例 | `SfSslShellAgentAgentInstanceMutex` / `SfSslShellAgentInitInstanceMutex` |
| 账号 | `PC_ONE_USER_NAME` / `PC_ONE_VDIUSER_NAME` | `sangforsslvdi` |
| RC4 密钥 | `SINFORUI_RC4CPY` | `SangforUIAutoLogin` |
| 驱动设备 | minifilter 设备名 | `\\.\SfRegFilterDevice` |
| 注册表 | 一体化开关 | `HKLM\SOFTWARE\Sangfor\VDI\PCINONE`（`IsNeedPassword`/`IsEditlogininfo`） |
| 注册表 | 自动登录凭据 | `HKLM\SOFTWARE\Sangfor\VDI\SangforCSClient\CSUserInfo[_Tmp]` |
| 注册表 | Shell 劫持 | `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon\RedirUserinit` |
| 注册表 | TCI 注销 | `HKCU\Software\Sangfor\VDI\TciLogout` |
| 消息 | 桌面相关 | `WM_SWTICH_TO_DEFAULT(WM_USER+1001)`、`WM_VDIDESKTOP_HIDE`、`UM_SHOW_PCINONE_WND(WM_USER+1)` |
| 消息 | Shell 交互 | `UM_MSG_SHELLAGENT_PWD_VERY(WM_USER+0x100)`、`UM_MSG_SHELLAGENT_SHUTDOWN(WM_USER+0x101)` |
| 命令行 | CS 客户端 | `/ShortCutAutoLogin`、`/DtpArgHide`、`/DtpArgShow` |
| 热键 | 桌面切换 | 默认桌面 Alt+F9、VDI 桌面 Alt+F10 |

## 最低版本

VDI5.4.5

## 安装与卸载

- **安装**：`install-in-one.exe`（NSIS）。安装路径 `$PROGRAMFILES\Sangfor\VDI\ClientComponent`，SSO 路径 `$PROGRAMFILES\Sangfor\VDI\SangforSso`。安装顺序见上文"核心数据流 → 安装流程"。
- **版本元数据**：`install/VERSION` VER=5.9.8 BUILDNUM=334；`WindowsModule.xml` CSClientModule 5,9,8,61。
- **卸载**：`SangforSso.nsi` 的卸载逻辑会把 `RedirUserinit` 恢复为 `Userinit` 的原值，并反注册 SfSso 凭据提供者；账号 `sangforsslvdi` 仅被禁用不删除。
- 注意：`SangforSSLVDI.nsh` 仅包含工具宏（LogEx、RenameAndDeleteFile、MD5PatchCopy），不负责账号注册；账号注册在 `SfSso` 运行时完成。

## 备注

本文件聚焦 PC一体化模式独有/特有行为。与普通模式共享的模块（会话进程、重定向插件、USB 组件、SDXC 等）的完整清单、功能列表与日志结构请参见 `vdi/KB/product/client-platform-windows.md`，本文件不再重复。
