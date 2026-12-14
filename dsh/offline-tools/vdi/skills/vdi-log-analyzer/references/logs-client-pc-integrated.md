# PC一体化客户端 日志知识库

> 本文档由平台架构文档 `references/client-platform-pc-integrated.md` 的"日志文件 / 日志目录结构"章节抽取并补充而成；§3.6 业务链路关键节点日志依据 `references/client-platform-pc-integrated.md`（源码版本元数据 VER=5.9.8）中的核心数据流、模块依赖关系图与关键标识常量整理。共享模块（会话进程、重定向插件、USB 组件、SDXC 等）的完整清单见 `logs-client-windows.md`。

## 重要事实

- **PC一体化客户端是 windows客户端的另一种存在模式**，不是独立产品：它完全接管终端系统，系统启动后调用其插件完成认证，认证完成后拉起自身客户端，使用户无法进入原系统桌面、无法拉起第三方软件。
- **代码仓库与 pc 客户端共用**（`git@cs.devops.sangfor.org:VDI/Windows/wins.git`），大部分代码相同；一体化模式独有模块为 `SfShellAgent.exe`、`SfSso.dll`、`SfVDRegFltr.sys`、`SangforCSClient` 一体化分支。
- **版本策略（重要）**：VDI5.9.8 版本的 windows客户端 已改用 sdxc 组件（QT 实现 UI），但 **PC一体化客户端仍沿用 VDI5.9.6 版本的代码与方案**。因此排查 PC一体化客户端日志时，应使用 **VDI5.9.6 的日志布局**，不要套用 VDI5.9.8 的 sdxc 布局。（此版本策略来自领域知识约定，非本文档所引源文档 `client-platform-pc-integrated.md` 的结论——该源文档仅声明"最低支持版本 VDI5.4.5"，并附版本元数据 VER=5.9.8。）
- **日志目录与 windows客户端 一致**：读取方式与目录结构同 `references/client-platform-windows.md`（该文档已声明一体化模式共用同一套客户端日志目录）。一体化模块自身不新增日志目录。
- 一体化模式的 **功能集小于普通模式**：不支持 SDXC 组件的 QT UI，不支持 UPM；只有 windows 虚拟机的完整桌面会话能力。
- **启动链**：`winlogon` → `RedirUserinit = SfShellAgent.exe,` → `SfShellAgent.exe`（shell 控制器/守护）→ 创建/切换 VDI 桌面 `SangforSslVdiClientDesktop`，并守护拉起 `nw.exe`(VDI_PORTAL) / `SangforCSClient`。
- **认证链**：`SfSso.dll`（凭据提供者，注册账号 `sangforsslvdi`）→ 读写 `HKLM\SOFTWARE\Sangfor\VDI\SangforCSClient\CSUserInfo`（RC4 密钥 `SangforUIAutoLogin`）→ `SangforCSClient /ShortCutAutoLogin` 自动登录；`SfVDRegFltr.sys` 微过滤驱动通过 IOCTL 完成自动登录辅助。
- **桌面切换热键**：默认桌面 `Alt+F9`、VDI 桌面 `Alt+F10`；切换消息 `WM_SWTICH_TO_DEFAULT(WM_USER+1001)` / `WM_VDIDESKTOP_HIDE`。

### 关键标识常量（排障速查）

> 以下常量用于在日志中 grep 定位一体化模式特有流程，源自源文档"一体化关键标识常量汇总"。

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
| 注册表 | 安装重启标记 | `HKLM\SOFTWARE\Sangfor\VDI\RemoteAppClient\NeedRestart` |
| 消息 | 桌面相关 | `WM_SWTICH_TO_DEFAULT(WM_USER+1001)`、`WM_VDIDESKTOP_HIDE`、`UM_SHOW_PCINONE_WND(WM_USER+1)` |
| 消息 | Shell 交互 | `UM_MSG_SHELLAGENT_PWD_VERY(WM_USER+0x100)`、`UM_MSG_SHELLAGENT_SHUTDOWN(WM_USER+0x101)` |
| 命令行 | CS 客户端 | `/ShortCutAutoLogin`、`/DtpArgHide`、`/DtpArgShow` |
| 热键 | 桌面切换 | 默认桌面 Alt+F9、VDI 桌面 Alt+F10 |

## 1. 日志目录结构

> 本节由「1.1 布局树（顶层分区）+ 1.2 目录规则表（行自包含，含完整相对路径）」组成。

PC一体化客户端的日志目录结构与 windows客户端 **完全一致**（见 `logs-client-windows.md` §1），一体化模块不新增目录。

> **版本提示**：PC一体化客户端沿用 **VDI5.9.6** 代码与方案，故对应 `logs-client-windows.md` 的 **§1.1 VDI5.9.8 之前版本** 布局（`SFLogs/` 目录树）。**不要**套用 §1.2 的 VDI5.9.8 sdxc 布局。

### 1.1 布局

```
SFLogs/                              # 终端统一日志根目录
├── SYSTEM/                          # 系统级日志（一体化模式相关日志主要在此）
├── SYSTEM/{用户名}/                  # 每用户日志
└── SYSTEM/event/                    # 事件日志
```

### 1.2 目录规则表

| 目录（完整相对路径） | 用途 | 读取方式 | 注意 |
| --- | --- | --- | --- |
| `SFLogs/SYSTEM/CSClient/` | SangforCSClient 主客户端（含一体化模式检测、自动登录） | 文本 | 具体日志文件见 §2 |
| `SFLogs/SYSTEM/ECAgent/` | 终端 agent | 文本 | — |
| `SFLogs/SYSTEM/RVLSession/` | SPICE 会话（虚拟桌面） | 文本 | — |
| `SFLogs/SYSTEM/SBCSession/` | SDX 会话（sbc2 / pc 纳管） | 文本 | — |
| `SFLogs/SYSTEM/SRAPSession/` | NGS 会话（sbc1） | 文本 | — |
| `SFLogs/SYSTEM/ServiceClient/` | 服务客户端（拉起 CSClient/ECAgent） | 文本 | — |
| `SFLogs/SYSTEM/UsbService/` | USB 服务 | 文本 | — |
| `SFLogs/SYSTEM/{用户名}/` | 每用户日志 | 文本 | — |
| `SFLogs/SYSTEM/event/` | 事件日志 | 文本 | — |

> 一体化模块的日志标签统一走 `SFLogs` 下的统一日志库，SfSso / SfShellAgent **不输出独立文件**，需按标签在统一目录中筛选（见 §2）。

## 2. 日志文件清单

| 日志文件 | 来源模块 | 说明 |
|----------|----------|------|
| CSClient.log | SangforCSClient | 客户端主日志（标签 `_SFLOG_CS_CLIENT_`），含一体化模式检测、自动登录、注册表写入等 |
| `C:\SangforCSClient_%d%d%d.log` | SangforCSClient | 客户端崩溃日志 |
| `C:\SangforCSClient.dmp` | SangforCSClient | 客户端崩溃转储 |
| app_client.log | SfRemoteAppClient | 远程应用调度日志（含一体化模式判断） |

**无独立文件模块（按标签筛选）**

| 模块 | grep 标签 | 典型关键串 |
|------|-----------|-----------|
| SfSso（凭据提供者） | `_SFLOG_CS_SFSSO_` | `Recv cpus:%d!`、`Sangforsslvdi is logon, but cups is CPUS_LOGON!`、`open driver device failed`、`RegOpenKeyEx failed, key = SOFTWARE\Sangfor\VDI\SangforCSClient` |
| SfShellAgent（shell 控制器） | `_SFLOG_CS_SHELL_` | 宏 Trace/Info/Warn/Err → `WLOG_*` / `LOG_*` |
| SangforCSClient（一体化分支） | `_SFLOG_CS_CLIENT_` / CSClient.log | `TCI is online, logout`、`autologin`、`ReadTciLoginInfo user %s pwd success/failed.`、`get thread desktop failed when set vdi run mode`、`FindWindow(%s) failed`、`[InitAgentShareMem] open share memory mapping failed`、`SaveUserPasswordForPCOneLock` |

## 3. 关键日志列表

> PC一体化客户端的功能集小于 windows客户端：支持 windows 虚拟机桌面会话，**不支持 SDXC（QT UI）、不支持 UPM**。共享模块（会话进程、重定向插件、USB 组件）的日志见 `logs-client-windows.md` §3。

### 3.1 一体化模式检测与注册表

| 关键字 | 说明 |
|--------|------|
| `PcInOne` / `SfSslEventPcInOne` | 一体化模式事件 |
| `HKLM\SOFTWARE\Sangfor\VDI\PCINONE` | 一体化开关读取（`IsNeedPassword`/`IsEditlogininfo`） |
| `IsEnableDpiSync=0`、`UsePrimaryDpi=0` | 安装期写入的注册表项 |
| `ModuleMD5` | 模块校验 |

### 3.2 自动登录（SangforCSClient）

| 关键字 | 说明 |
|--------|------|
| `/ShortCutAutoLogin` | 自动登录命令行 |
| `autologin` | 自动登录流程 |
| `ReadTciLoginInfo user %s pwd success.` / `... failed.` | 读取 TCI 登录信息（成功/失败） |
| `SaveUserPasswordForPCOneLock` | 保存一体化锁定密码 |

### 3.3 Shell / 桌面（SfShellAgent）

| 关键字 | 说明 |
|--------|------|
| `RedirUserinit` | Winlogon Shell 劫持点 |
| `SangforSslVdiClientDesktop` | VDI 桌面名 |
| `VDIDESKTOP_MAIN` | Shell Agent 主窗口名 |
| `get thread desktop failed when set vdi run mode` | 设置 VDI 运行模式时切换桌面失败 |
| `FindWindow(%s) failed` | 查找窗口失败 |
| `SfSslShellAgentAgentInstanceMutex` | 单实例互斥体 |

### 3.4 凭据 / SSO（SfSso）

| 关键字 | 说明 |
|--------|------|
| `Recv cpus:%d!` | 收到 CPUS 凭据 |
| `Sangforsslvdi is logon, but cups is CPUS_LOGON!` | 账号已登录状态异常 |
| `open driver device failed` | 打开 `\\.\SfRegFilterDevice` 失败 |
| `RegOpenKeyEx failed, key = SOFTWARE\Sangfor\VDI\SangforCSClient` | 读凭据注册表失败 |

### 3.5 崩溃

| 关键字 | 说明 |
|--------|------|
| `C:\SangforCSClient_*.log` | 崩溃日志文件 |
| `C:\SangforCSClient.dmp` | 崩溃转储 |

### 3.6 业务链路关键节点日志（按链路索引）

> 依据 `references/client-platform-pc-integrated.md`（源码版本元数据 VER=5.9.8）的核心数据流、模块依赖关系图整理。PC一体化客户端以 **安装 → 启动 → SSO 认证 → 自动登录 → 桌面接管 → 会话建立** 为主线，覆盖 9 条核心链路。
>
> **关键模块与进程**：
> - `SfShellAgent.exe` → 标签 `_SFLOG_CS_SHELL_`（shell 控制器/守护，winlogon 劫持后首个拉起）
> - `SfSso.dll` → 标签 `_SFLOG_CS_SFSSO_`（凭据提供者，注册账号/自动登录）
> - `SfVDRegFltr.sys` → `\\.\SfRegFilterDevice`（微过滤驱动，过滤 UserInit + IOCTL 自动登录）
> - `SangforCSClient.exe` → `CSClient` / `CSClient.log`（主客户端，一体化分支）
> - `nw.exe`（VDI_PORTAL）→ NPAPI SFChrome + `SangforECPlugin`（认证页承载）
> - `SfRemoteAppClient.exe` → `app_client.log`（远程应用调度）
>
> **排障入口**：一体化模式问题优先 grep `PcInOne` / `SangforSslVdiClientDesktop` / `RedirUserinit` / `/ShortCutAutoLogin` 四个关键字，再按下方链路定位。

#### 3.6.1 链路1 安装与注册表写入

> `install-in-one.exe`（NSIS）安装一体化组件：安装路径 `$PROGRAMFILES\Sangfor\VDI\ClientComponent`，SSO 路径 `$PROGRAMFILES\Sangfor\VDI\SangforSso`。运行 `SangforSso.nsi` 拷贝 `SfSsoXP/X86/X64.dll`、`ComHelper`、`SfShellAgent.exe`，写 `RedirUserinit`；`SfVDRegFltr.nsi` 安装 `SfVDRegFltr.sys` 驱动；最后 `ExecWait SfShellAgent.exe /DoManagerCenter`。

| 关键节点 | 日志文件/标签 | 成功日志关键字 | 失败日志备注 |
|---------|--------------|---------------|-------------|
| 安装启动 | install-in-one 安装日志 | 安装路径 `$PROGRAMFILES\Sangfor\VDI\ClientComponent` | 安装失败检查 NSIS 日志 |
| SSO 拷贝 | `SangforSso.nsi` | 拷贝 `SfSsoXP/X86/X64.dll`、`ComHelper`、`SfShellAgent.exe` | 文件缺失导致后续 SSO 不注册 |
| 写 Winlogon | 注册表 | `Winlogon\RedirUserinit = "$WINDIR\SfShellAgent.exe,"` | 未写入则系统启动不拉起一体化 |
| 注册表开关 | 注册表 | `IsEnableDpiSync=0`、`UsePrimaryDpi=0`、`ModuleMD5` | — |
| 装驱动 | `SfVDRegFltr.nsi` → `SfFltDrvInst.exe /Install` | 驱动 `SfVDRegFltr.sys`（DrvType "Fltr"） | `DrvType` 非 Fltr 或安装失败 → IOCTL 自动登录不可用 |
| 初始化 | `SfShellAgent.exe /DoManagerCenter` | 拉起成功 | 依据 `HKLM\SOFTWARE\Sangfor\VDI\RemoteAppClient\NeedRestart` 提示重启 |

#### 3.6.2 链路2 系统启动 / Shell 接管

> `winlogon` 读 `RedirUserinit` 拉起 `SfShellAgent.exe`，由它创建/切换 VDI 桌面并守护 `nw.exe` / `SangforCSClient`，用户无法进入原系统桌面。

| 关键节点 | 日志文件/标签 | 成功日志关键字 | 失败日志备注 |
|---------|--------------|---------------|-------------|
| Shell 接管 | `_SFLOG_CS_SHELL_` | 进程 `SfShellAgent.exe` 启动 | `RedirUserinit` 未生效 → 进入原桌面 |
| 单实例 | `_SFLOG_CS_SHELL_` | 互斥体 `SfSslShellAgentAgentInstanceMutex` / `SfSslShellAgentInitInstanceMutex` | 互斥体冲突 → 重复实例 |
| 创建桌面 | `_SFLOG_CS_SHELL_` | 桌面名 `SangforSslVdiClientDesktop` | `get thread desktop failed when set vdi run mode` |
| 主窗口 | `_SFLOG_CS_SHELL_` | 窗口名 `VDIDESKTOP_MAIN` | `FindWindow(%s) failed` |
| 守护进程 | `_SFLOG_CS_SHELL_` | 守护退出事件 `SangforSslEventProcMonExit` | 守护退出 → 一体化失效 |

#### 3.6.3 链路3 SSO 认证与账号注册

> `SfSso.dll` 作为凭据提供者注册账号 `sangforsslvdi`，通过 `SfVDRegFltr.sys` 的 IOCTL 完成自动登录辅助。

| 关键节点 | 日志文件/标签 | 成功日志关键字 | 失败日志备注 |
|---------|--------------|---------------|-------------|
| 收凭据 | `_SFLOG_CS_SFSSO_` | `Recv cpus:%d!` | 无凭据 → 走手工登录 |
| 账号注册 | `_SFLOG_CS_SFSSO_` | 账号 `sangforsslvdi` 注册成功 | 卸载时仅禁用不删除 |
| 登录态校验 | `_SFLOG_CS_SFSSO_` | — | `Sangforsslvdi is logon, but cups is CPUS_LOGON!` |
| 驱动 IOCTL | `_SFLOG_CS_SFSSO_` | 打开 `\\.\SfRegFilterDevice` 成功 | `open driver device failed` |
| 读凭据注册表 | `_SFLOG_CS_SFSSO_` | 读 `CSUserInfo` 成功 | `RegOpenKeyEx failed, key = SOFTWARE\Sangfor\VDI\SangforCSClient` |

#### 3.6.4 链路4 一体化模式判定

> `SangforCSClient` 启动时读取 `HKLM\SOFTWARE\Sangfor\VDI\PCINONE` 判定是否一体化模式，并读取 `IsNeedPassword`/`IsEditlogininfo` 决定是否需密码。

| 关键节点 | 日志文件/标签 | 成功日志关键字 | 失败日志备注 |
|---------|--------------|---------------|-------------|
| 读开关 | CSClient.log（`_SFLOG_CS_CLIENT_`） | 读 `HKLM\SOFTWARE\Sangfor\VDI\PCINONE` | 键缺失 → 非一体化模式 |
| 事件通知 | CSClient.log | 事件 `SfSslEventPcInOne` | 事件未触发 → 流程不走一体化分支 |
| 是否需要密码 | CSClient.log | `IsNeedPassword` / `IsEditlogininfo` | — |
| 共享内存 | CSClient.log | `SangforSslVdiPcInOneShareMem` | `[InitAgentShareMem] open share memory mapping failed` |

#### 3.6.5 链路5 自动登录

> `SangforCSClient /ShortCutAutoLogin` 触发自动登录，读取 `CSUserInfo`（RC4 密钥 `SangforUIAutoLogin`）解密出账号密码完成登录。

| 关键节点 | 日志文件/标签 | 成功日志关键字 | 失败日志备注 |
|---------|--------------|---------------|-------------|
| 触发自动登录 | CSClient.log | `/ShortCutAutoLogin` | 未带该参数 → 手工登录 |
| 自动登录流程 | CSClient.log | `autologin` | — |
| 读取登录信息 | CSClient.log | `ReadTciLoginInfo user %s pwd success.` | `ReadTciLoginInfo user %s pwd failed.` |
| 保存密码 | CSClient.log | `SaveUserPasswordForPCOneLock` | — |
| TCI 注销 | CSClient.log / 注册表 | `HKCU\Software\Sangfor\VDI\TciLogout` | `TCI is online, logout`（TCI 在线时登出） |

#### 3.6.6 链路6 桌面切换

> 一体化模式在默认桌面与 VDI 桌面之间切换，默认桌面 `Alt+F9`、VDI 桌面 `Alt+F10`；切换通过窗口消息通知。

| 关键节点 | 日志文件/标签 | 成功日志关键字 | 失败日志备注 |
|---------|--------------|---------------|-------------|
| 切换默认桌面 | `_SFLOG_CS_SHELL_` | `WM_SWTICH_TO_DEFAULT(WM_USER+1001)` | 切不过去 → 热键被占用/桌面创建失败 |
| 隐藏 VDI 桌面 | `_SFLOG_CS_SHELL_` | `WM_VDIDESKTOP_HIDE` | — |
| 显示一体化窗口 | `_SFLOG_CS_SHELL_` | `UM_SHOW_PCINONE_WND(WM_USER+1)` | — |
| 密码校验消息 | `_SFLOG_CS_SHELL_` | `UM_MSG_SHELLAGENT_PWD_VERY(WM_USER+0x100)` | — |
| 关闭消息 | `_SFLOG_CS_SHELL_` | `UM_MSG_SHELLAGENT_SHUTDOWN(WM_USER+0x101)` | — |
| 热键 | 无独立日志 | Alt+F9 / Alt+F10 | 热键无效检查桌面创建与消息循环 |

#### 3.6.7 链路7 打开 VDI 认证页

> `SfShellAgent` 守护拉起 `nw.exe`(VDI_PORTAL)，通过 NPAPI SFChrome 加载 `SangforECPlugin` 承载认证页。

| 关键节点 | 日志文件/标签 | 成功日志关键字 | 失败日志备注 |
|---------|--------------|---------------|-------------|
| 拉起门户 | 进程 | `nw.exe` (VDI_PORTAL) 启动 | 未拉起 → `SfShellAgent` 守护异常 |
| 加载插件 | NPAPI SFChrome | `SangforECPlugin` 加载成功 | 插件未加载 → 认证页空白 |
| 认证页展示 | 无独立日志 | 认证页可见 | 页面异常查 `SangforCSClient` UI 日志 |

#### 3.6.8 链路8 访问 windows 虚拟机桌面（TGS 协议）

> 认证通过后 `SangforCSClient` 获取资源列表，拉起 `RVLSession.exe`（SfSpiceSession）以 TGS 协议（spice 衍生）建立虚拟桌面会话。**PC一体化客户端仅支持 windows 虚拟机桌面，不支持 sbc1/sbc2/pc 纳管资源。**

| 关键节点 | 日志文件/标签 | 成功日志关键字 | 失败日志备注 |
|---------|--------------|---------------|-------------|
| 获取资源列表 | CSClient.log | 资源列表返回成功 | 列表为空 → 认证/权限问题 |
| 拉起会话进程 | 进程 | `RVLSession.exe`（SfSpiceSession）启动 | 拉起失败 → 查 `CSClient.log` |
| TGS 连接 | `rvlsession_<资源ID>.log` | TGS 通道协商成功 | 见 `logs-client-windows.md` §3.10.6 |
| 桌面显示 | `rvlsession_<资源ID>.log` | 首帧渲染成功 | 见 §3.10.13 显示链路 |

#### 3.6.9 链路9 卸载与还原

> `SangforSso.nsi` 卸载逻辑把 `RedirUserinit` 恢复为 `Userinit` 原值，并反注册 SfSso 凭据提供者；账号 `sangforsslvdi` **仅禁用不删除**。

| 关键节点 | 日志文件/标签 | 成功日志关键字 | 失败日志备注 |
|---------|--------------|---------------|-------------|
| 恢复 Shell | 注册表 | `RedirUserinit` 恢复为 `Userinit` 原值 | 未恢复 → 卸载后系统仍走一体化 |
| 反注册 SSO | `SangforSso.nsi` | 凭据提供者反注册成功 | 残留 → 登录界面出现异常账号 |
| 账号处理 | 注册表 | 账号 `sangforsslvdi` 被禁用 | 仅禁用不删除（设计如此） |
| 卸载驱动 | `SfVDRegFltr.nsi` | `SfVDRegFltr.sys` 卸载 | 驱动残留 → 注册表过滤异常 |

#### 3.6.10 常见问题 → 目标日志快速定位表

| 故障现象 | 优先查看日志 | 关键关键字 |
|---------|-------------|-----------|
| 开机进入原系统桌面（未接管） | 注册表 + `_SFLOG_CS_SHELL_` | `RedirUserinit`、`SfShellAgent.exe`、`SangforSslVdiClientDesktop` |
| 认证后未自动拉起客户端 | CSClient.log | `/ShortCutAutoLogin`、`autologin`、`ReadTciLoginInfo` |
| 自动登录失败 | CSClient.log（`_SFLOG_CS_SFSSO_` / `_SFLOG_CS_CLIENT_`） | `Recv cpus`、`CSUserInfo`、`open driver device failed` |
| 桌面切换热键无效 | `_SFLOG_CS_SHELL_` | `WM_SWTICH_TO_DEFAULT`、`get thread desktop failed when set vdi run mode` |
| 认证页空白 | 进程 + NPAPI | `nw.exe`、`SangforECPlugin` |
| 客户端崩溃 | `C:\SangforCSClient.dmp`、`C:\SangforCSClient_*.log` | 崩溃栈 |
| 一体化模式未生效 | CSClient.log | `PcInOne`、`SfSslEventPcInOne`、`HKLM\SOFTWARE\Sangfor\VDI\PCINONE` |
| 共享内存失败 | CSClient.log | `[InitAgentShareMem] open share memory mapping failed` |
| 卸载后仍一体化 | 注册表 | `RedirUserinit` 是否恢复为 `Userinit` |

## 4. 错误日志白名单

| 错误关键字/错误码 | 出现日志 | 原因说明 | 是否可忽略 |
|---|---|---|---|
| `Sangforsslvdi is logon, but cups is CPUS_LOGON!` | CSClient.log（`_SFLOG_CS_SFSSO_`） | 账号 `sangforsslvdi` 已处于登录态时的重复登录提示，若后续自动登录成功，可忽略 | 是 |
| `RegOpenKeyEx failed, key = SOFTWARE\Sangfor\VDI\SangforCSClient` | CSClient.log | 首次安装尚未写入 `CSUserInfo` 凭据时的常规读取失败，待 SSO 注册完成后恢复 | 是 |
| `open driver device failed` | CSClient.log | `SfVDRegFltr.sys` 驱动尚未加载完成时的暂时性打开失败，驱动就绪后恢复 | 是 |
| `timeout while waiting for agent response` | red_client 日志（`SfSpiceSession/red_client.cpp`） | agent 响应超时，重试即可 | 是 |
| `no agent running, display options have been ignored` | red_client 日志 | 桌面内 agent 未启动，显示参数被忽略 | 视场景 |
| `unsupported cursor type %d` | platform 日志 | 光标类型不支持，保留原光标 | 是 |

## 5. 分析工具（可选）

PC一体化客户端无独立分析工具，按本知识库 §3 关键日志 + §4 白名单，结合 `logs-client-windows.md` 的共享模块日志人工分析即可。崩溃场景优先取 `C:\SangforCSClient.dmp` 与 `C:\SangforCSClient_*.log` 交叉分析。
