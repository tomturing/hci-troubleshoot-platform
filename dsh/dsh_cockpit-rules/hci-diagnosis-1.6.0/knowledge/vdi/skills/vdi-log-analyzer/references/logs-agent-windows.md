# windows虚拟机 日志知识库

> 本文档由平台架构文档 `references/agent-platform-windows.md` 的"日志结构"章节抽取并补充而成；
> §3.1 业务链路关键节点日志依据 `references/server-windows-业务流程.md`（VDI5.9.6R1，源码核对）整合。
> 用途：指导 LLM 在排障时按本端类型分析问题相关日志。

> **重要事实**：windows 虚拟机 Agent 基于 **spice-vdagent windows 移植 + Sangfor 扩展**。**关键进程**：`VDAgent.exe`（spice-vdagent windows 移植 + Sangfor 扩展，常驻系统服务，处理 virtio-serial 收发、能力协商、显示/输入/剪贴板/音频/USB/文件传输）；`RVLAgent.exe`（用户会话代理，每个用户会话一个，与 VDAgent 经 windows 内部 IPC 通信）；`agentd.exe`（VDC 守护进程，独立通道，与 vdc vmmgrd 通信，处理心跳/策略/升级/个人盘/域加入/嵌套登录）；`sfupm.exe` / `upmsvc.dll`（UPM 守护进程，仅 windows 虚拟机支持，用户配置漫游）；`VDDisplay.sys`（windows 虚拟机特有的间接显示驱动 IddCx 框架，区别于 linux 直接 X11）；`ChannelSerial.sys`（virtio-serial 驱动，`\\.\COM3` 等命名管道，与 qemu spice-server 通信）；`SGAX.exe`（3D 服务端，8888 端口）。**与 server-linux 关键差异**：windows 虚拟机**支持 UPM**（sfupm 进程），而 server-linux 不支持；windows 用 VDDisplay IddCx 而非 X11 RandR；windows 用 SendInput API 注入键鼠，linux 用 uinput/XTest；windows 用 WASAPI loopback/render，linux 用 ALSA；windows 用 EnumDisplayDevices/ChangeDisplaySettings 配置多显示器，linux 用 X11 RandR；windows 用 WinSCard 智能卡，linux 用 PCSC-Lite；windows 用 webdav 网络驱动器挂载客户端盘，linux 用 webdav/个人盘。**采集与编码**：DXGI Desktop Duplication（优先） / GDI BitBlt（回退） / VDDisplay 间接显示 → spice-server 编码（mix264 / MJPEG / GLZ / QUIC）。**spice 通道**：main / display / inputs / cursor / playback / record / clip / usbredir / smartcard / file-xfers。
> **TAG 约定**：日志通过 Sangfor VDI logger 输出，主要 TAG 包括 `VDAgent`（VDAgent.exe，含 display.cpp / mouse.cpp / keyboard.cpp / clipboard.cpp / audio.cpp / usb.cpp 全部子模块输出到 `VDAgent.log`）、`RVLAgent`（RVLAgent.exe，输出到 `RVLAgent.log` / `rvlsession_*.log`）、`agentd`（agentd.exe，输出到 `agentd.log`）、`UPM`（sfupm.exe / upmsvc.dll，输出到 `upm.log` / `upmanagement.log`）、`VDDisplay`（VDDisplay.sys，输出到 `VDDisplay.log` / `vddisplay_srv.log`）、`SGAX` / `SGAX2`（3D 服务，输出到 `sgax.log`）、`vmmgrd`（vdc vmmgrd 端，agentd 通道对端）；windows 事件日志（`Application.evtx` / `System.evtx` / `Security.evtx` / `Setup.evtx`）由 Windows 事件查看器管理。日志文件路径：`ProgramData/Sangfor/VDI/Logs/VDAgent/` / `RVLAgent/` / `agentd/` / `UPM/` / `SGAX/`，驱动日志 `Windows/System32/drivers/VDDisplay/`。

## 1. 日志目录结构

> **说明**：Agent 日志包有两种布局形态，取决于导出工具/Agent 版本的差异，但**核心日志文件（vdagent.log、rvlagent.log 等）的内容和优先级完全一致**。数据来源：agent-platform-windows.md §日志结构。

> 本节由「1.1 布局树（顶层分区）+ 1.2 目录规则表（行自包含，含完整相对路径）」组成。

### 1.1 布局

布局一：`SFLogs/` 结构（新版 Agent 默认），导出的日志包命名格式：`vmlog_{主机名}_{用户}@{域名}_{会话ID}_{日期}\`。

```
.                                    # 日志包根目录 vmlog_{主机名}_{用户}@{域名}_{会话ID}_{日期}\
└── SFLogs\                          # 新版 Agent 默认布局根
    ├── SYSTEM\                      # ★ 系统权限日志（核心排障目录）
    ├── {用户名}\                    # 用户级日志（如 Administrator、sangfor 等）
    ├── event\                       # ★ Windows 事件日志（.evtx 格式）
    ├── client\                      # 客户端日志
    └── reclog\                      # 录制回放日志，仅还原模式或池模式虚拟机使用
```

布局二：`sflogs/agent/` + `vdi-Logs/` 结构（老版本 Agent，如 5.9.x），老版本日志包常见命名：`{用户名}-{主机名}-Logs\`，顶层包含环境信息和 Agent 日志。

```
.                                    # 日志包根目录 {用户名}-{主机名}-Logs\
├── Environment\                     # ★ 虚拟机环境信息（快速排查用）
├── NVDIA\                           # NVIDIA 显卡驱动日志
├── Windows-dump\                    # Windows 蓝屏 dump 文件
├── Windows-gp\                      # 组策略结果
├── Windows-Logs\                    # Windows 事件日志（.evtx，同布局一 event/）
├── devicelog\                       # 设备安装日志
├── vmtools\                         # VMware Tools相关
├── vdedu\                           # 极域电子教室日志
├── sflogs\agent\                    # ★ Agent 日志根目录（小写）
└── vdi-Logs\                        # ★ 各模块独立子目录日志
```

### 1.2 目录规则表

| 版本/场景 | 日志根目录 | 模块组 | 文件命名模式 | 说明 |
|---|---|---|---|---|
| 布局一：SFLogs（新版 Agent 默认） | `SFLogs\` | SYSTEM / {用户名} / event / client / reclog | `*.log`（含 `.1.log` 滚动备份）/ `*.evtx` | 导出包名 `vmlog_{主机名}_{用户}@{域名}_{会话ID}_{日期}\` |
| 布局二：sflogs/agent + vdi-Logs（老版本 Agent，如 5.9.x） | `sflogs\agent\` + `vdi-Logs\` | SYSTEM / {用户名} / everyone / Environment / NVDIA / Windows-dump / Windows-gp / Windows-Logs / devicelog / vmtools / vdedu | `*.log`（含 `.1.log`）/ `*.evtx` / `*.dmp` / 模块子目录 | 导出包名 `{用户名}-{主机名}-Logs\`；SYSTEM/ 内容与布局一完全一致 |

**SYSTEM/ 系统权限日志**（布局一 `SFLogs\SYSTEM\`；布局二 `sflogs\agent\SYSTEM\`）

| 目录（完整相对路径） | 日志文件 | 用途 | 归档/时效 | 读取方式 | 注意 |
|---|---|---|---|---|---|
| `SFLogs\SYSTEM\` / `sflogs\agent\SYSTEM\` | `vdagent.log` | VDAgent 进程主日志（P1） | 布局二含 `vdagent.1.log` 滚动备份 | 文本 | 内容与布局一完全一致 |
| `SFLogs\SYSTEM\` / `sflogs\agent\SYSTEM\` | `rvlagent.log` | RVLAgent SPICE 通信日志（P0） | 布局二含 `rvlagent.1.log` 滚动备份 | 文本 | **最重要** |
| `SFLogs\SYSTEM\` / `sflogs\agent\SYSTEM\` | `vddisplay.log` | VDDisplay 抓图编码日志（P2，3D 场景） | 布局二含 `vddisplay.1.log` 滚动备份 | 文本 | — |
| `SFLogs\SYSTEM\` / `sflogs\agent\SYSTEM\` | `vddisplay_srv.log` | VDDisplay 守护进程日志 | — | 文本 | — |
| `SFLogs\SYSTEM\` / `sflogs\agent\SYSTEM\` | `vdinit.log` | VDInit 提权进程日志 | — | 文本 | — |
| `SFLogs\SYSTEM\` / `sflogs\agent\SYSTEM\` | `vdmonitor.log` | 监控进程日志（Agent 服务状态监控） | 布局二含 `vdmonitor.1.log` 滚动备份 | 文本 | — |
| `SFLogs\SYSTEM\` / `sflogs\agent\SYSTEM\` | `vdhelper.log` | Agent 升级免 IP 功能日志 | — | 文本 | — |
| `SFLogs\SYSTEM\` / `sflogs\agent\SYSTEM\` | `vdsso.log` | 单点登录日志 | 布局二含 `vdsso.1.log` 滚动备份 | 文本 | — |
| `SFLogs\SYSTEM\` / `sflogs\agent\SYSTEM\` | `dvchost.log` | DVC 宿主日志（磁盘映射/动态通道） | — | 文本 | — |
| `SFLogs\SYSTEM\` / `sflogs\agent\SYSTEM\` | `rvlservice.log` | RVLAgent 守护进程日志 | — | 文本 | — |
| `SFLogs\SYSTEM\` / `sflogs\agent\SYSTEM\` | `smpservice.log` | SMP 性能优化日志 | 布局二含 `smpservice.1.log` 滚动备份 | 文本 | 较少使用 |
| `SFLogs\SYSTEM\` / `sflogs\agent\SYSTEM\` | `svolagent.log` | 软件分发录制日志 | — | 文本 | — |
| `SFLogs\SYSTEM\` / `sflogs\agent\SYSTEM\` | `upmanagement.log` | UPM 用户配置文件管理日志 | — | 文本 | — |
| `SFLogs\SYSTEM\` / `sflogs\agent\SYSTEM\` | `cfgtool.log` | 配置工具日志 | — | 文本 | — |
| `SFLogs\SYSTEM\` / `sflogs\agent\SYSTEM\` | `RemoteAppPrintUpdate.log` | 虚拟打印自动更新日志 | — | 文本 | — |
| `SFLogs\SYSTEM\` / `sflogs\agent\SYSTEM\` | `TCMonitor.log` | TC 监控日志 | — | 文本 | — |
| `SFLogs\SYSTEM\` / `sflogs\agent\SYSTEM\` | `vdupdater.log` | 升级程序日志 | — | 文本 | — |

**{用户名}/ 用户级日志**（布局一 `SFLogs\{用户名}\`；布局二 `sflogs\agent\{用户名}\`；`{用户名}` 如 Administrator、sangfor 等）

| 目录（完整相对路径） | 日志文件 | 用途 | 归档/时效 | 读取方式 | 注意 |
|---|---|---|---|---|---|
| `SFLogs\{用户名}\` / `sflogs\agent\{用户名}\` | `vdagent.log` | VDAgent 日志（该用户上下文） | — | 文本 | — |
| `SFLogs\{用户名}\` / `sflogs\agent\{用户名}\` | `vdshell.log` | VDShell 用户态日志 | 布局二含 `vdshell.1.log` 滚动备份 | 文本 | — |
| `SFLogs\{用户名}\` / `sflogs\agent\{用户名}\` | `vdsso.log` | 单点登录日志 / 单点登录认证日志 | — | 文本 | — |
| `SFLogs\{用户名}\` / `sflogs\agent\{用户名}\` | `vdhelper.log` | Agent 升级免 IP 日志 | — | 文本 | — |
| `SFLogs\{用户名}\` / `sflogs\agent\{用户名}\` | `vdmonitor.log` | 监控进程日志 | — | 文本 | — |
| `SFLogs\{用户名}\` / `sflogs\agent\{用户名}\` | `vddisplay_srv.log` | VDDisplay 守护日志 | — | 文本 | 布局二中为 vddisplay 进程守护服务进程 |
| `SFLogs\{用户名}\` / `sflogs\agent\{用户名}\` | `dvchost.log` | DVC 宿主日志 / 动态通道日志 | — | 文本 | — |
| `SFLogs\{用户名}\` / `sflogs\agent\{用户名}\` | `rvlclip.log` | 剪贴板同步日志 / 剪贴板模块日志 | 布局二含 `rvlclip.1.log` | 文本 | — |
| `SFLogs\{用户名}\` / `sflogs\agent\{用户名}\` | `rvlvprinter.log` | 虚拟打印日志 / 虚拟机打印日志 | — | 文本 | — |
| `SFLogs\{用户名}\` / `sflogs\agent\{用户名}\` | `rvlservice.log` | RVLAgent 守护进程日志 | — | 文本 | — |
| `SFLogs\{用户名}\` / `sflogs\agent\{用户名}\` | `svolagent.log` | 软件分发录制日志 / 软件分发日志 | — | 文本 | — |
| `SFLogs\{用户名}\` / `sflogs\agent\{用户名}\` | `upmanagement.log` | UPM 日志 / upm 日志 | — | 文本 | — |
| `SFLogs\{用户名}\` / `sflogs\agent\{用户名}\` | `vdupdater.log` | 升级程序日志 | — | 文本 | — |
| `SFLogs\{用户名}\` / `sflogs\agent\{用户名}\` | `RemoteAppPrintUpdate.log` | 打印更新日志 | — | 文本 | — |
| `SFLogs\{用户名}\` / `sflogs\agent\{用户名}\` | `sfcdopt.log` | 光驱优化日志 | — | 文本 | — |
| `SFLogs\{用户名}\` / `sflogs\agent\{用户名}\` | `vdexport.log` | 文件导出日志 | — | 文本 | — |
| `SFLogs\{用户名}\` / `sflogs\agent\{用户名}\` | `TCMonitor.log` | TC 监控日志 | — | 文本 | — |

**布局一其余分区**

| 目录（完整相对路径） | 日志文件 | 用途 | 读取方式 | 注意 |
| --- | --- | --- | --- | --- |
| `SFLogs\event\` | `Application.evtx`（应用程序事件日志）/ `System.evtx`（系统事件日志）/ `Security.evtx`（安全事件日志）/ `Setup.evtx`（安装事件日志） | Windows 事件日志 | 文本 | ★ 事件查看器管理 |
| `SFLogs\client\SYSTEM\` | `csclient.log` | 客户端通信日志（系统级） | 文本 | — |
| `SFLogs\client\{SID}\` | `csclient.log` | 客户端通信日志（用户级） | 文本 | — |
| `SFLogs\reclog\SYSTEM\` | 同 `SFLogs\SYSTEM\` 全部文件（`vdagent.log` / `rvlagent.log` 等） | 录制回放日志（系统级） | 文本 | 结构与 `SYSTEM/` 目录相同；仅还原模式或池模式虚拟机使用 |
| `SFLogs\reclog\{SID}\` | `dvchost.log` / `rvlclip.log` / `rvlvprinter.log` / `vdshell.log` | 录制回放日志（用户级） | 文本 | 仅还原模式或池模式虚拟机使用 |
| `sflogs\agent\everyone\` | `vddisplay_srv.log` | VDDisplay 守护日志（共享级） | 文本 | ★ 所有用户共享的日志（布局二独有） |

**布局二其余分区**

| 目录（完整相对路径） | 日志文件 | 用途 | 归档/时效 | 读取方式 | 注意 |
|---|---|---|---|---|---|
| `Environment\`（布局二） | `AgentVersion-5.9.1.3600.txt` / `sysinfo.txt` / `ipconfig.txt` / `ProcessList.txt` / `ProcessModuleList.txt` / `CpuSpeed.txt` / `NumberOfCores.txt` / `set.txt` | 虚拟机环境信息（Agent 版本号/系统信息/网络配置/进程列表/进程模块列表/CPU 频率/CPU 核心数/环境变量） | — | 文本 | ★ 快速排查用 |
| `NVDIA\`（布局二） | `Log.NVDisplay.Container.exe.log` | NVIDIA 显卡驱动日志 | — | 文本 | 显卡鉴权相关的日志 |
| `Windows-dump\`（布局二） | `*.dmp` | Windows 蓝屏 dump 文件 | — | 二进制 | — |
| `Windows-gp\`（布局二） | （组策略结果） | 组策略结果 | — | 文本 | — |
| `Windows-Logs\`（布局二） | `Application.evtx` / `System.evtx` / `Security.evtx` / 等 | Windows 事件日志（.evtx） | — | 文本 | 同布局一 `event/` |
| `devicelog\`（布局二） | `setupapi.dev.log` | 设备安装日志 | — | 文本 | — |
| `vmtools\SfReport\Log\`（布局二） | `sfreportservice.exe.log` | vmtool 上报服务日志 | — | 文本 | — |
| `vmtools\FastIO\G2HProxy\`（布局二） | `G2HProxy.log` | FastIO G2HProxy 日志 | — | 文本 | — |
| `vmtools\FastIO\mod\`（布局二） | `flags` | FastIO mod 标志 | — | 文本 | — |
| `vmtools\FastIO\VMToolsAgentAPI\`（布局二） | `app.log` / `app.log-2026-08-18` | VMToolsAgentAPI 日志 | `app.log-<日期>` 为按日期归档 | 文本 | — |
| `vmtools\Sfp2v\Log\20260819\`（布局二） | `5588_SangforModulesUpdateServer.exe_2026081917.log` / `5704_SangforModulesUpdateServer.exe_2026081917.log` / `9560_SangforModulesUpdateServer.exe_2026081917.log` / `6124_SangforPrivilegeElevateService.exe_2026081917.log` / `6480_VMToolsAgentAPI.exe_2026081917.log` | Sfp2v 各进程日志 | 目录名 `YYYYMMDD` 按日期归档 | 文本 | 文件名模式 `{pid}_{进程名}_{YYYYMMDDHH}.log` |
| `vdedu\`（布局二） | （极域电子教室日志） | 极域电子教室日志 | — | 文本 | — |
| `vdi-Logs\install.log`（布局二） | `install.log` | Agent 安装日志 | — | 文本 | ★ 布局二 |
| `vdi-Logs\AgentCheckList.json`（布局二） | `AgentCheckList.json` | Agent 组件检查清单 | — | 文本 | ★ 布局二 |
| `vdi-Logs\AgentAppLockerScripts\`（布局二） | （AppLocker 策略脚本） | AppLocker 策略脚本 | — | 文本 | ★ 布局二 |
| `vdi-Logs\clip\`（布局二） | （剪贴板相关） | 剪贴板相关 | — | 文本 | ★ 布局二 |
| `vdi-Logs\Edu\`（布局二） | （极域电子教室日志） | 极域电子教室日志 | — | 文本 | ★ 布局二 |
| `vdi-Logs\gpcapture\`（布局二） | `GPCapture*.log` | GPCapture 抓图日志 | — | 文本 | sgax1.0 3D 场景 |
| `vdi-Logs\Logs\`（布局二） | （pagent 日志） | pagent 日志 | 按时间分片 | 文本 | ★ 布局二 |
| `vdi-Logs\spicelog\`（布局二） | （SPICE 协议异常 dump） | SPICE 协议异常 dump | — | 文本 | ★ 布局二 |
| `vdi-Logs\SRAP\`（布局二） | （磁盘映射 SRAP 服务日志） | 磁盘映射 SRAP 服务日志 | — | 文本 | ★ 布局二 |
| `vdi-Logs\upm\`（布局二） | （UPM 组件日志） | UPM 组件日志 | — | 文本 | ★ 布局二 |

## 2. 日志文件清单

| 日志文件 | 所属模块 | 格式 | 说明 |
|---|---|---|---|
| vdagent.log | VDAgent | 文本 | VDAgent 进程主日志，处理 SPICE 通道、设备重定向、单点登录等；存在 SYSTEM 与各用户上下文两份 |
| rvlagent.log | RVLAgent | 文本 | RVLAgent SPICE 通信日志，**优先级最高**（P0），含显示/输入/光标/音频等通道事件 |
| vddisplay.log | VDDisplay | 文本 | 抓图与编码日志（MJPEG/GLZ/H.264），3D 场景关键 |
| vddisplay_srv.log | VDDisplay 守护 | 文本 | VDDisplay 守护进程日志 |
| vdinit.log | VDInit | 文本 | 提权进程日志 |
| vdmonitor.log | VDMonitor | 文本 | Agent 服务状态监控日志 |
| vdhelper.log | VDHelper | 文本 | Agent 升级免 IP 功能日志 |
| vdsso.log | VDsso | 文本 | 单点登录认证日志 |
| dvchost.log | DVCHost | 文本 | DVC 宿主日志（磁盘映射/动态通道） |
| rvlservice.log | RVLService | 文本 | RVLAgent 守护进程日志 |
| smpservice.log | SMPService | 文本 | SMP 性能优化日志（较少使用） |
| svolagent.log | SvolAgent | 文本 | 软件分发录制日志 |
| upmanagement.log | UPM (sfupm) | 文本 | 用户配置文件管理日志 |
| cfgtool.log | cfgtool | 文本 | 配置工具日志 |
| RemoteAppPrintUpdate.log | 虚拟打印 | 文本 | 虚拟打印自动更新日志 |
| TCMonitor.log | TCMonitor | 文本 | TC 监控日志 |
| vdupdater.log | VDUpdater | 文本 | 升级程序日志 |
| vdshell.log | VDShell | 文本 | 用户态 Shell 日志（仅用户级目录） |
| rvlclip.log | RVLClip | 文本 | 剪贴板同步日志（仅用户级目录） |
| rvlvprinter.log | RVLVPrinter | 文本 | 虚拟打印日志（仅用户级目录） |
| sfcdopt.log | SFCdOpt | 文本 | 光驱优化日志（仅用户级目录） |
| vdexport.log | VDExport | 文本 | 文件导出日志（仅用户级目录） |
| csclient.log | csclient | 文本 | 客户端通信日志（client/SYSTEM/ 与 client/{SID}/ 各一份） |
| *.evtx | Windows 事件日志 | evtx | Application/System/Security/Setup 四类，事件日志（位于 event/ 或 Windows-Logs/） |
| *.dmp | Windows 蓝屏 | 二进制 | 蓝屏 dump 文件（Windows-dump/，仅布局二） |
| setupapi.dev.log | Windows 设备安装 | 文本 | 设备安装日志（devicelog/，仅布局二） |
| install.log | Agent 安装 | 文本 | Agent 安装日志（vdi-Logs/install.log，仅布局二） |
| AgentCheckList.json | Agent 自检 | JSON | Agent 组件检查清单（仅布局二） |

## 3. 关键日志列表

按问题类别分类的日志查找指引：

- **连接/认证/断线**：rvlagent.log (P0) → vdagent.log → dvchost.log
- **显示/3D 渲染**：vddisplay.log + vddisplay_srv.log → rvlagent.log（spice display 通道）
- **单点登录 (SSO)**：vdsso.log → vdagent.log → rvlservice.log
- **剪贴板**：rvlclip.log（用户级） → vdshell.log
- **打印**：rvlvprinter.log（用户级） → RemoteAppPrintUpdate.log
- **软件分发/UPM**：svolagent.log + upmanagement.log → vdagent.log
- **USB 重定向/磁盘映射**：dvchost.log → vdagent.log → vdi-Logs/SRAP/
- **升级/Agent 启动**：vdupdater.log + vdinit.log + vdhelper.log → vdmonitor.log
- **3D sgax1.0 协议**：vdi-Logs/gpcapture/GPCapture*.log（仅布局二）

### 3.1 业务链路关键节点日志（按链路索引）

> 本节按 windows 虚拟机 Agent 在 spice 协议下的 19 条核心业务链路索引关键节点日志，源码基线 `/home/sangfor/sources/projects/VDI596R1/wins/x86/`（含 `VDAgent/` / `agentd/` / `sfupm/` / `VDDisplay/` / `SGAX/` 等子目录）。资源范围：windows 虚拟桌面（运行 win7/10/11 等系统的虚拟机）；协议链路涵盖 spice 通道建立 → 显示采集与编码 → 键鼠/剪贴板/音频/USB/智能卡/磁盘重定向 → 多显示器/DPI/分辨率同步 → 水印刷新 → 客户端连接 → 会话重连 → 电源与快照 → UPM → 3D SGAX → VDDisplay。模块与日志文件对应：**VDAgent**（含 `vdagent.cpp` / `display.cpp` / `mouse.cpp` / `keyboard.cpp` / `clipboard.cpp` / `audio.cpp` / `usb.cpp` 全部子模块）→ `SFLogs/SYSTEM/vdagent.log` 或 `sflogs/agent/SYSTEM/vdagent.log`（TAG：`VDAgent`）；**RVLAgent** → `SFLogs/SYSTEM/rvlagent.log` 或 `sflogs/agent/SYSTEM/rvlagent.log`（TAG：`RVLAgent`，**P0 最高优先级**）；**RVLSession** → `rvlsession_*.log`；**agentd** → `SFLogs/SYSTEM/agentd.log` 或 `sflogs/agent/SYSTEM/agentd.log`（TAG：`agentd`）；**sfupm** → `SFLogs/SYSTEM/upm.log` 或 `upmanagement.log`（TAG：`UPM`）；**VDDisplay** → `SFLogs/SYSTEM/vddisplay.log` + `vddisplay_srv.log`（TAG：`VDDisplay`）；**SGAX / SGAX2** → `sgax.log`（TAG：`SGAX` / `SGAX2`）；**vmmgrd**（vdc 端）→ vdc 端日志（TAG：`vmmgrd`，与 agentd 通道对端）；**剪贴板** → `rvlclip.log`（用户级，RVLClip 模块）；**虚拟打印** → `rvlvprinter.log`（用户级） + `RemoteAppPrintUpdate.log`；**VDShell** → `vdshell.log`（用户级）。
> 排障时建议先按 §3.1.20 快速定位表锁定问题相关日志文件，再回到对应链路 §3.1.1-§3.1.19 查具体节点日志和异常场景说明。

#### 3.1.1 链路 1：agent 启动（VDAgent.exe 启动、ChannelSerial 驱动探测、与 qemu spice-server 建立连接）

VDAgent.exe 作为系统服务启动，打开 virtio-serial 设备（`\\.\COM3` 等命名管道，由 ChannelSerial.sys 驱动），通过该端口与 qemu 内的 spice-server 互通 spice 协议；同时启动 windows 内部 IPC 等待用户会话子进程 RVLAgent 接入，并初始化 agentd 通道与 VDC 建立连接、发送 client_hello。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| VDAgent 进程启动 | server-windows | `vdagent.log` | `VDAgent: service start, version=<ver>` | `VDAgent: service start failed, errno=<n>` |
| ChannelSerial 探测 | server-windows | `vdagent.log` | `VDAgent: open virtio-serial: \\.\COM3 success` | `VDAgent: open virtio-serial failed, errno=<n>` |
| spice 握手 | server-windows | `vdagent.log` | `VDAgent: spice link ok, magic=<magic>, major=<v>` | `VDAgent: spice link failed, code=<n>` |
| 通道创建 | server-windows | `vdagent.log` | `VDAgent: channel created, name=<name>, id=<id>` | `VDAgent: channel create failed, name=<name>` |
| 主通道初始化 | server-windows | `vdagent.log` | `VDAgent: main channel init, name=<name>` | `VDAgent: main channel init failed` |
| RVLAgent 启动 | server-windows | `vdagent.log` | `VDAgent: launch RVLAgent, user=<user>, pid=<pid>` | `VDAgent: launch RVLAgent failed` |
| agentd 通道 | server-windows | `agentd.log` | `agentd: connect vdc vmmgrd success` | `agentd: connect vdc vmmgrd failed` |
| client_hello | server-windows | `agentd.log` | `agentd: send client_hello, agent_version=<v>` | `agentd: send client_hello failed` |

异常/降级：
- ChannelSerial 驱动未加载：UI 提示"未安装 virtio-serial 驱动"，spice 通道不可用。
- spice 握手失败：重试 3 次，仍失败则退出主循环，等待 vdc 重新拉起。
- RVLAgent 启动失败：UI 提示用户会话不可用，仍保留系统通道。
- agentd 通道失败：进入降级模式，本地操作仍可用，但策略/升级/UPM 不可用。

#### 3.1.2 链路 2：显示采集与编码（DXGI/GDI 抓图、mix264 编码）

VDAgent 通过 DXGI Desktop Duplication API 优先采集桌面帧，GDI 回退，VDDisplay 间接显示驱动提供虚拟显示器，通过 display 通道发送到 spice-server 编码（mix264：H.264/AVC + PLZ/JPEG）。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| DXGI 初始化 | server-windows | `vdagent.log` | `VDAgent: dxgi init success, adapter=<name>` | `VDAgent: dxgi init failed, fallback to gdi` |
| DXGI 采集 | server-windows | `vdagent.log` | `VDAgent: dxgi capture frame, w=<w>, h=<h>, dirty=<n>` | `VDAgent: dxgi capture failed, code=<n>` |
| GDI 回退 | server-windows | `vdagent.log` | `VDAgent: gdi capture frame, w=<w>, h=<h>` | `VDAgent: gdi capture failed` |
| VDDisplay 同步 | server-windows | `vddisplay.log` | `VDDisplay: monitor config update, count=<n>` | `VDDisplay: monitor config failed` |
| 帧发送 | server-windows | `vdagent.log` | `VDAgent: send frame, w=<w>, h=<h>, size=<n>` | `VDAgent: send frame failed` |
| fps 统计 | server-windows | `vdagent.log` | `VDAgent: fps=<n>, avg=<n>` | - |

异常/降级：
- DXGI 不可用：降级到 GDI BitBlt（性能下降，CPU 占用高）。
- VDDisplay 驱动未加载：使用物理显示器，分辨率不能动态调整。
- 采集失败：丢弃帧，记录 fps 下降。
- 3D 应用全屏：DXGI 优先，全屏独占模式特殊处理。
- 多显示器：分别采集，多 stream 发送。

#### 3.1.3 链路 3：键鼠注入（接收 client 键鼠事件，通过 SendInput 注入到 windows 系统）

VDAgent 接收 client 通过 spice inputs 通道发送的键鼠事件，通过 SendInput API 注入到 windows 系统。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 键盘事件接收 | server-windows | `vdagent.log` | `VDAgent: key event recv, code=<n>, down=<bool>` | - |
| 鼠标事件接收 | server-windows | `vdagent.log` | `VDAgent: mouse event recv, x=<x>, y=<y>, btn=<b>` | - |
| 坐标映射 | server-windows | `vdagent.log` | `VDAgent: map coord, src=(<x>,<y>), dst=(<x>,<y>)` | - |
| SendInput 注入 | server-windows | `vdagent.log` | `VDAgent: SendInput success, type=<type>, count=<n>` | `VDAgent: SendInput failed, errno=<n>` |
| 输入法 | server-windows | `vdagent.log` | `VDAgent: IME composition, str=<str>` | - |
| 快捷键 | server-windows | `vdagent.log` | `VDAgent: hotkey injected, key=<n>` | - |

异常/降级：
- SendInput 失败：UI 错误，但仅记录不重试（避免事件风暴）。
- UAC 提权窗口：SendInput 默认无法注入到 Secure Desktop，需特殊处理。
- 键盘布局不一致：通过 keycode 发送，windows 端按布局映射。
- 鼠标坐标越界：clamp 到 display 边界。

#### 3.1.4 链路 4：剪贴板同步（clip 通道双向，windows clipboard API 转换为 spice clip）

VDAgent 通过 windows clipboard API 监听剪贴板变化，转换为 spice clip 格式通过 clip 通道双向同步。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 通道建立 | server-windows | `vdagent.log` / `rvlclip.log` | `VDAgent: clip channel created` | `VDAgent: clip channel failed` |
| 本地变化 | server-windows | `vdagent.log` | `VDAgent: clip changed, fmt=<fmt>, size=<n>` | - |
| 策略过滤 | server-windows | `vdagent.log` | `VDAgent: clip policy allow, fmt=<fmt>` | `VDAgent: clip policy deny, fmt=<fmt>` |
| 发送 | server-windows | `vdagent.log` | `VDAgent: send clip, fmt=<fmt>, size=<n>` | `VDAgent: send clip failed` |
| 反向接收 | server-windows | `vdagent.log` | `VDAgent: recv clip from client, fmt=<fmt>, size=<n>` | `VDAgent: recv clip failed` |
| 文件拷贝 | server-windows | `vdagent.log` / `rvlclip.log` | `VDAgent: clip file, count=<n>, size=<n>` | `VDAgent: clip file denied` |
| 图片 | server-windows | `vdagent.log` | `VDAgent: clip image, w=<w>, h=<h>, size=<n>` | - |

异常/降级：
- 策略禁止：单向或全禁。
- 大文件拷贝：分块传输。
- 跨平台格式转换：CF_UNICODETEXT ↔ UTF-8。
- 加密剪贴板：策略允许时加密传输。

#### 3.1.5 链路 5：音频采集与传输（WASAPI loopback 录音，playback 通道发送到 client）

VDAgent 通过 WASAPI loopback API 采集系统音频（扬声器输出），通过 playback 通道发送到 client 播放。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 设备打开 | server-windows | `vdagent.log` | `VDAgent: wasapi loopback open, dev=<dev>, fmt=<fmt>` | `VDAgent: wasapi open failed, errno=<n>` |
| 采集 | server-windows | `vdagent.log` | `VDAgent: capture pcm, size=<n>` | `VDAgent: capture failed` |
| 编码 | server-windows | `vdagent.log` | `VDAgent: encode audio, codec=<codec>, samples=<n>` | `VDAgent: encode failed` |
| 通道发送 | server-windows | `vdagent.log` | `VDAgent: send playback, size=<n>` | `VDAgent: send playback failed` |
| 设备切换 | server-windows | `vdagent.log` | `VDAgent: audio device switch, dev=<dev>` | - |

异常/降级：
- WASAPI 不可用：降级到 DirectSound（性能下降）。
- 无音频输出：返回错误码，记录但不阻塞会话。
- 采样率不匹配：客户端重采样。
- 静音：仍发送静音帧，保持通道活跃。

#### 3.1.6 链路 6：音频录音回传（record 通道接收 client 音频，注入到虚拟麦克风）

VDAgent 通过 record 通道接收 client 麦克风音频，注入到 windows 虚拟麦克风设备（WASAPI capture device）。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 通道接收 | server-windows | `vdagent.log` | `VDAgent: recv record data, size=<n>` | `VDAgent: recv record failed` |
| 解码 | server-windows | `vdagent.log` | `VDAgent: decode audio, codec=<codec>, samples=<n>` | `VDAgent: decode failed` |
| 设备注入 | server-windows | `vdagent.log` | `VDAgent: inject to virtual mic, size=<n>` | `VDAgent: inject failed, errno=<n>` |
| 缓冲控制 | server-windows | `vdagent.log` | `VDAgent: record buffer, level=<n>` | - |

异常/降级：
- 无虚拟麦克风设备：丢弃音频，UI 警告。
- 设备占用：等待释放或换设备。
- 编码失败：降级到 PCM 透传。

#### 3.1.7 链路 7：USB 重定向（接收 client USB 描述符，通过 usbhub 驱动注入到本地 USB subsystem）

VDAgent 通过 usbredirparser 接收 client USB 设备描述符与数据，通过 usbhub 驱动注入到 windows 本地 USB subsystem。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 描述符接收 | server-windows | `vdagent.log` | `VDAgent: usb descriptor recv, vid=<v>, pid=<p>, class=<c>` | `VDAgent: usb descriptor failed` |
| 通道建立 | server-windows | `vdagent.log` | `VDAgent: usbredir channel created` | `VDAgent: usbredir channel failed` |
| usbhub 注入 | server-windows | `vdagent.log` | `VDAgent: usbhub attach, vid=<v>, pid=<p>` | `VDAgent: usbhub attach failed, errno=<n>` |
| 数据传输 | server-windows | `vdagent.log` | `VDAgent: usb data, size=<n>, dir=<in/out>` | `VDAgent: usb data failed` |
| server 识别 | server-windows | `vdagent.log` | `VDAgent: usb device attached, vid=<v>, pid=<p>` | `VDAgent: usb attach failed` |
| 设备拔出 | server-windows | `vdagent.log` | `VDAgent: usb device removed, vid=<v>, pid=<p>` | - |

异常/降级：
- 设备被本地占用：先卸载本地驱动，再重定向。
- server 端驱动缺失：UI 提示"目标系统未安装驱动"。
- 加密狗：通过 USB 重定向透传。
- USB 3.0 设备：走 usbredir 高速通道。

#### 3.1.8 链路 8：多显示器（monitor_config 同步，ChangeDisplaySettings 配置）

VDAgent 通过 monitor_config 通道接收 client 显示器配置，通过 ChangeDisplaySettings / EnumDisplayDevices 配置 windows 多显示器布局。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 配置接收 | server-windows | `vdagent.log` | `VDAgent: monitor config recv, count=<n>` | - |
| 枚举 | server-windows | `vdagent.log` | `VDAgent: enum display, count=<n>` | - |
| 配置应用 | server-windows | `vdagent.log` | `VDAgent: ChangeDisplaySettings success, id=<id>, w=<w>, h=<h>, pos=(<x>,<y>)` | `VDAgent: ChangeDisplaySettings failed, errno=<n>` |
| VDDisplay 同步 | server-windows | `vddisplay.log` | `VDDisplay: monitor update, count=<n>` | `VDDisplay: monitor update failed` |

异常/降级：
- 配置失败：保留默认分辨率，记录错误。
- 超 4 显示器：windows 限制最多 4 个。
- 显示器断开：动态调整，移除对应 stream。

#### 3.1.9 链路 9：分辨率同步（ChangeDisplaySettings 与 client display 分辨率匹配）

VDAgent 监听 client display 分辨率变化，通过 ChangeDisplaySettings 动态调整 windows 虚拟显示器分辨率。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 接收 | server-windows | `vdagent.log` | `VDAgent: resolution recv, w=<w>, h=<h>` | - |
| 应用 | server-windows | `vdagent.log` | `VDAgent: ChangeDisplaySettings success, w=<w>, h=<h>` | `VDAgent: ChangeDisplaySettings failed` |
| VDDisplay | server-windows | `vddisplay.log` | `VDDisplay: resolution update, w=<w>, h=<h>` | `VDDisplay: resolution update failed` |

异常/降级：
- 不支持分辨率：windows 强制使用最接近的分辨率。
- 应用失败：保留原分辨率。
- 跨显示器：分别调整。

#### 3.1.10 链路 10：DPI 同步（SetProcessDPIAware + SystemParametersInfo）

VDAgent 接收 client DPI 配置，通过 SetProcessDPIAware + SystemParametersInfo 调整 windows DPI 设置。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 接收 | server-windows | `vdagent.log` | `VDAgent: dpi recv, dpi=<dpi>` | - |
| 进程 DPI 感知 | server-windows | `vdagent.log` | `VDAgent: SetProcessDPIAware success` | `VDAgent: SetProcessDPIAware failed` |
| 系统 DPI | server-windows | `vdagent.log` | `VDAgent: SystemParametersInfo success, dpi=<dpi>` | `VDAgent: SystemParametersInfo failed` |

异常/降级：
- DPI 不支持：使用默认 96 DPI。
- DPI 切换需重新登录：部分场景需用户重新登录 windows。
- 高 DPI 缩放：UI 自动调整。

#### 3.1.11 链路 11：水印刷新（VDAgent 在桌面绘制水印）

VDAgent 在桌面绘制水印（用户名、IP、时间等），通过透明窗口或直接绘制到桌面 DC。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 策略接收 | server-windows | `vdagent.log` / `agentd.log` | `VDAgent: watermark policy recv, content=<content>, pos=<pos>` | - |
| 窗口创建 | server-windows | `vdagent.log` | `VDAgent: watermark window created` | `VDAgent: watermark window failed` |
| 绘制 | server-windows | `vdagent.log` | `VDAgent: watermark draw, text=<text>` | `VDAgent: watermark draw failed` |
| 刷新 | server-windows | `vdagent.log` | `VDAgent: watermark refresh, interval=<n>` | - |

异常/降级：
- 水印被遮挡：定时刷新置顶。
- 策略变更：动态更新水印内容。

#### 3.1.12 链路 12：智能卡重定向（smartcard 通道）

VDAgent 通过 smartcard 通道接收 client 智能卡读卡器事件，注入到 windows 智能卡子系统。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 通道建立 | server-windows | `vdagent.log` | `VDAgent: smartcard channel created` | `VDAgent: smartcard channel failed` |
| APDU 接收 | server-windows | `vdagent.log` | `VDAgent: smartcard apdu recv, size=<n>` | `VDAgent: smartcard apdu failed` |
| 注入 | server-windows | `vdagent.log` | `VDAgent: smartcard inject success` | `VDAgent: smartcard inject failed` |

异常/降级：
- 读卡器被本地占用：等待释放。
- APDU 超时：返回错误码。

#### 3.1.13 链路 13：磁盘映射（webdav 挂载，spice 共享目录）

VDAgent 通过 spice 共享目录接收 client 共享磁盘，挂载为 webdav 网络驱动器。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 通道建立 | server-windows | `vdagent.log` | `VDAgent: file xfer channel created` | `VDAgent: file xfer channel failed` |
| 挂载 | server-windows | `vdagent.log` | `VDAgent: webdav mount, drive=<drive>, path=<path>` | `VDAgent: webdav mount failed, errno=<n>` |
| 文件读写 | server-windows | `vdagent.log` | `VDAgent: file io, op=<read/write>, path=<path>, size=<n>` | `VDAgent: file io failed` |

异常/降级：
- 磁盘只读：策略强制只读。
- 磁盘加密：客户端加密，server 端解密。
- 共享目录权限：按 client 用户权限。
- 大文件拷贝：分块传输。

#### 3.1.14 链路 14：客户端连接（client 通过 spice 握手连接到 spice-server，agent 通道初始化）

client 通过 spice 握手连接到 qemu spice-server，spice-server 转发到 virtio-serial，VDAgent 接收握手并初始化 agent 通道。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| spice 握手 | server-windows | `vdagent.log` | `VDAgent: spice link ok` | `VDAgent: spice link failed` |
| 通道创建 | server-windows | `vdagent.log` | `VDAgent: channel created, name=<name>` | `VDAgent: channel create failed` |
| agent 握手 | server-windows | `vdagent.log` | `VDAgent: agent handshake, capabilities=<flags>` | `VDAgent: agent handshake failed` |

异常/降级：
- 握手失败：重试 3 次。
- 能力不匹配：降级到基础能力。

#### 3.1.15 链路 15：会话重连（spice migrations 机制）

会话重连指网络抖动后通过 spice migrations 机制迁移到新 qemu 端口，VDAgent 重新连接 spice-server。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 断线探测 | server-windows | `vdagent.log` | `VDAgent: connection lost, errno=<n>` | - |
| 重连发起 | server-windows | `vdagent.log` | `VDAgent: reconnect start` | - |
| spice migrations | server-windows | `vdagent.log` | `VDAgent: migrate success, new port=<port>` | `VDAgent: migrate failed` |
| 通道恢复 | server-windows | `vdagent.log` | `VDAgent: channels restored, count=<n>` | `VDAgent: channels restore failed` |

异常/降级：
- 重连超时：30s 内未恢复，会话中止。
- 重连次数超限：3 次失败后中止。
- 跨 qemu 迁移：VM 热迁移场景。

#### 3.1.16 链路 16：虚拟机电源与快照（与 vdc vmmgrd 协同，agentd 接收指令）

VDAgent 通过 agentd 通道接收 vdc vmmgrd 的电源与快照指令，部分指令直接由 qemu monitor 执行，agentd 协同处理（如关机前清理、快照前同步）。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 电源指令接收 | server-windows | `agentd.log` | `agentd: power op recv, op=<op>` | - |
| 关机前清理 | server-windows | `vdagent.log` | `VDAgent: pre-shutdown cleanup, save UPM done` | `VDAgent: cleanup failed` |
| qemu 执行 | vdc | `vmmgrd` 端 | `vmmgrd: qemu monitor power op success` | `vmmgrd: qemu power op failed` |
| 快照指令接收 | server-windows | `agentd.log` | `agentd: snapshot op recv, op=<op>` | - |
| 快照前同步 | server-windows | `vdagent.log` | `VDAgent: pre-snapshot sync, flush disk done` | `VDAgent: sync failed` |
| 快照 qemu 执行 | vdc | `vmmgrd` 端 | `vmmgrd: qemu snapshot op success` | `vmmgrd: snapshot op failed` |

异常/降级：
- 清理超时：vmmgrd 等待 30s 后强制执行。
- 快照前 UPM 未保存：记录失败，下次登录重新同步。
- qemu 执行失败：返回错误码到 client。

#### 3.1.17 链路 17：UPM（支持，sfupm 进程或 vdc userd 协同，与 server-linux 关键差异）

windows 虚拟机支持 UPM（用户配置漫游）。sfupm 守护进程完成首次上传、后续下载、增量同步、登出回写。vdc userd 提供 UPM 文件服务器。这是 server-windows 与 server-linux 的关键差异。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| agentd 触发 | server-windows | `agentd.log` | `agentd: upm trigger, user=<user>, sid=<sid>` | `agentd: upm trigger failed` |
| 文件服务器连接 | server-windows | `upm.log` / `upmanagement.log` | `sfupm: connect vdc userd success` | `sfupm: connect vdc userd failed` |
| 下载 profile | server-windows | `upm.log` / `upmanagement.log` | `sfupm: download profile, user=<user>, size=<n>, files=<n>` | `sfupm: download failed, code=<n>` |
| 上传 profile | server-windows | `upm.log` / `upmanagement.log` | `sfupm: upload profile, user=<user>, size=<n>, files=<n>` | `sfupm: upload failed, code=<n>` |
| 增量同步 | server-windows | `upm.log` / `upmanagement.log` | `sfupm: sync delta, user=<user>, files=<n>, size=<n>` | `sfupm: sync delta failed` |
| profile 注入 | server-windows | `agentd.log` | `agentd: profile injected, user=<user>, dir=<dir>` | `agentd: profile inject failed` |
| 登出回写 | server-windows | `upm.log` / `upmanagement.log` | `sfupm: writeback on logout, user=<user>, size=<n>` | `sfupm: writeback failed` |
| 文件冲突 | server-windows | `upm.log` | `sfupm: conflict resolve, file=<path>, strategy=<latest/version>` | - |

异常/降级：
- UPM 文件服务器不可用：使用本地临时 profile，记录失败，下次重试。
- profile 文件过大：分块上传/下载，进度条提示。
- 文件冲突：按策略合并（时间最新 / 用户选择）。
- 登出回写超时：异步完成，不阻塞登出。
- 跨 vdc 漫游：通过 UDM 统一管理。
- 加密 profile：传输加密 + 存储加密。
- UPM 失败：降级到本地 profile（无漫游）。

#### 3.1.18 链路 18：3D SGAX 服务（虚拟机内 SGAX 3D 服务，spice-server 转发 8888 端口，VDDisplay GPU 直通）

windows 虚拟机内运行 SGAX 3D 服务端，监听 8888 端口。spice-server 转发 8888 端口到 client，client 通过 SGAX 协议直接连接虚拟机内 SGAX 服务。VDDisplay 支持 GPU 直通。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 服务启动 | server-windows | `sgax.log` | `SGAX: service start, port=8888` | `SGAX: service start failed` |
| client 连接 | server-windows | `sgax.log` | `SGAX: client connect, ip=<ip>, port=<port>` | - |
| 渲染指令 | server-windows | `sgax.log` | `SGAX: render cmd, type=<type>, count=<n>` | - |
| 帧发送 | server-windows | `sgax.log` | `SGAX: send frame, size=<n>, fps=<n>` | `SGAX: send frame failed` |
| VDDisplay GPU 直通 | server-windows | `vddisplay.log` | `VDDisplay: gpu passthrough, adapter=<name>` | `VDDisplay: gpu passthrough failed` |
| SGAX2 双流建立 | server-windows | `sgax.log` | `SGAX2: dual stream established` | `SGAX2: dual stream failed` |
| SGAX2 主流 | server-windows | `sgax.log` | `SGAX2: main stream fps=<n>` | `SGAX2: main stream failed` |
| SGAX2 辅流 | server-windows | `sgax.log` | `SGAX2: aux stream fps=<n>` | `SGAX2: aux stream failed` |

异常/降级：
- SGAX 服务未启动：降级到 2D 显示。
- client 不支持 SGAX：使用 2D 显示。
- GPU 直通失败：使用软件渲染（性能下降）。
- SGAX2 主流失败：自动切换到辅流。

#### 3.1.19 链路 19：VDDisplay 显示驱动（windows 虚拟机特有的间接显示驱动，区别于 linux 直接 X11）

VDDisplay.sys 是 windows 虚拟机特有的间接显示驱动（Indirect Display Driver，IDD），提供虚拟显示器，与 client display_config 同步分辨率与多显示器布局。区别于 server-linux 直接使用 X11 RandR。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 驱动加载 | server-windows | `vddisplay.log` / `vddisplay_srv.log` | `VDDisplay: driver load success` | `VDDisplay: driver load failed` |
| 显示器创建 | server-windows | `vddisplay.log` | `VDDisplay: monitor create, id=<id>, w=<w>, h=<h>` | `VDDisplay: monitor create failed` |
| 分辨率调整 | server-windows | `vddisplay.log` | `VDDisplay: resolution update, w=<w>, h=<h>` | `VDDisplay: resolution update failed` |
| 多显示器 | server-windows | `vddisplay.log` | `VDDisplay: monitor count update, count=<n>` | `VDDisplay: monitor count update failed` |
| 显示器移除 | server-windows | `vddisplay.log` | `VDDisplay: monitor remove, id=<id>` | - |
| DXGI 采集 | server-windows | `vddisplay.log` | `VDDisplay: dxgi capture from virtual monitor, w=<w>, h=<h>` | - |

异常/降级：
- VDDisplay 驱动未加载：使用物理显示器，分辨率不能动态调整。
- IddCx 不可用：降级到 GDI 软件渲染。
- 多显示器超 4：windows 限制。
- GPU 直通冲突：VDDisplay 优先使用虚拟显示器。

#### 3.1.20 常见问题 → 目标日志快速定位表

> 排障入口：先按下表锁定问题相关日志文件与链路章节，再回到对应 §3.1.X 查节点日志和异常场景说明。多链路叠加问题（如重连 + 显示异常）请并行查多链路。

| 问题表现 | 主要日志文件 | 关键 TAG/关键字 | 对应链路 |
|---------|------------|----------------|---------|
| ChannelSerial 驱动未加载 | `vdagent.log` | `VDAgent: open virtio-serial failed` / `\\.\COM3` | §3.1.1 |
| spice 握手失败 / 重试 3 次 | `vdagent.log` | `VDAgent: spice link failed` / `spice link ok` | §3.1.1 / §3.1.14 |
| 通道创建失败 | `vdagent.log` | `VDAgent: channel create failed` / `channel created` | §3.1.1 / §3.1.14 |
| RVLAgent 启动失败 | `vdagent.log` | `VDAgent: launch RVLAgent failed` | §3.1.1 |
| agentd 通道失败 / vmmgrd 不可达 | `agentd.log` | `agentd: connect vdc vmmgrd failed` | §3.1.1 |
| client_hello 失败 / 能力协商失败 | `agentd.log` | `agentd: send client_hello failed` | §3.1.1 |
| DXGI 不可用 / 降级 GDI | `vdagent.log` | `VDAgent: dxgi init failed, fallback to gdi` / `dxgi capture failed` | §3.1.2 |
| 采集失败 / 丢帧 / fps 下降 | `vdagent.log` | `VDAgent: dxgi capture failed` / `gdi capture failed` / `fps=<n>` | §3.1.2 |
| VDDisplay 驱动未加载 | `vddisplay.log` / `vddisplay_srv.log` | `VDDisplay: driver load failed` / `monitor config failed` | §3.1.2 / §3.1.8 / §3.1.19 |
| 帧发送失败 / display 通道异常 | `vdagent.log` | `VDAgent: send frame failed` | §3.1.2 |
| SendInput 失败 / 键鼠不响应 | `vdagent.log` | `VDAgent: SendInput failed` / `key event recv` / `mouse event recv` | §3.1.3 |
| UAC 提权窗口注入失败 | `vdagent.log` | `VDAgent: SendInput failed` (Secure Desktop) | §3.1.3 |
| 输入法 / IME 异常 | `vdagent.log` | `VDAgent: IME composition` | §3.1.3 |
| 坐标映射异常 / 鼠标越界 | `vdagent.log` | `VDAgent: map coord` | §3.1.3 |
| 剪贴板策略禁止 | `vdagent.log` / `rvlclip.log` | `VDAgent: clip policy deny` / `clip channel failed` | §3.1.4 |
| 剪贴板大文件拷贝失败 | `vdagent.log` / `rvlclip.log` | `VDAgent: clip file` / `clip file denied` | §3.1.4 |
| 剪贴板反向接收失败 | `vdagent.log` | `VDAgent: recv clip failed` | §3.1.4 |
| WASAPI 不可用 / 降级 DirectSound | `vdagent.log` | `VDAgent: wasapi open failed` | §3.1.5 |
| 音频编码失败 | `vdagent.log` | `VDAgent: encode failed` / `capture failed` | §3.1.5 |
| playback 通道发送失败 | `vdagent.log` | `VDAgent: send playback failed` | §3.1.5 |
| 音频设备切换 / 默认设备变更 | `vdagent.log` | `VDAgent: audio device switch` | §3.1.5 |
| 麦克风注入失败 / 无虚拟麦克风 | `vdagent.log` | `VDAgent: inject failed` / `recv record failed` | §3.1.6 |
| 录音解码失败 / PCM 降级 | `vdagent.log` | `VDAgent: decode failed` | §3.1.6 |
| USB 描述符接收失败 | `vdagent.log` | `VDAgent: usb descriptor failed` / `usbredir channel failed` | §3.1.7 |
| USB 注入失败 / server 端驱动缺失 | `vdagent.log` | `VDAgent: usbhub attach failed` / `usb attach failed` | §3.1.7 |
| USB 设备拔出 / 重定向断开 | `vdagent.log` | `VDAgent: usb device removed` | §3.1.7 |
| 多显示器配置失败 | `vdagent.log` / `vddisplay.log` | `VDAgent: ChangeDisplaySettings failed` / `VDDisplay: monitor update failed` | §3.1.8 / §3.1.19 |
| 超 4 显示器 / 显示器限制 | `vdagent.log` | `VDAgent: monitor config recv` / count>4 | §3.1.8 / §3.1.19 |
| 分辨率同步失败 | `vdagent.log` / `vddisplay.log` | `VDAgent: ChangeDisplaySettings failed` / `VDDisplay: resolution update failed` | §3.1.9 |
| DPI 同步失败 | `vdagent.log` | `VDAgent: SetProcessDPIAware failed` / `SystemParametersInfo failed` | §3.1.10 |
| DPI 切换需重新登录 | `vdagent.log` | `VDAgent: SystemParametersInfo success` | §3.1.10 |
| 水印窗口创建失败 | `vdagent.log` | `VDAgent: watermark window failed` / `watermark draw failed` | §3.1.11 |
| 水印策略接收 | `agentd.log` / `vdagent.log` | `VDAgent: watermark policy recv` | §3.1.11 |
| 智能卡通道失败 | `vdagent.log` | `VDAgent: smartcard channel failed` / `smartcard apdu failed` | §3.1.12 |
| 智能卡注入失败 | `vdagent.log` | `VDAgent: smartcard inject failed` | §3.1.12 |
| webdav 挂载失败 | `vdagent.log` | `VDAgent: webdav mount failed` / `file xfer channel failed` | §3.1.13 |
| 文件 IO 失败 | `vdagent.log` | `VDAgent: file io failed` | §3.1.13 |
| 客户端连接握手失败 | `vdagent.log` | `VDAgent: spice link failed` / `agent handshake failed` | §3.1.14 |
| 能力不匹配 / 降级基础能力 | `vdagent.log` | `VDAgent: agent handshake` | §3.1.14 |
| 断线探测 / 重连发起 | `vdagent.log` | `VDAgent: connection lost` / `reconnect start` | §3.1.15 |
| spice migrations 失败 | `vdagent.log` | `VDAgent: migrate failed` / `migrate success` | §3.1.15 |
| 通道恢复失败 / 会话中止 | `vdagent.log` | `VDAgent: channels restore failed` | §3.1.15 |
| 重连超时 / 30s 未恢复 | `vdagent.log` | `VDAgent: connection lost` (timeout) | §3.1.15 |
| 电源指令接收 / 关机前清理 | `agentd.log` / `vdagent.log` | `agentd: power op recv` / `VDAgent: pre-shutdown cleanup` | §3.1.16 |
| 关机前 UPM 未保存 | `vdagent.log` | `VDAgent: cleanup failed` | §3.1.16 / §3.1.17 |
| 快照前同步失败 | `vdagent.log` | `VDAgent: pre-snapshot sync` / `sync failed` | §3.1.16 |
| qemu 执行失败 | vdc 端 `vmmgrd` 日志 | `vmmgrd: qemu power op failed` / `qemu snapshot op failed` | §3.1.16 |
| UPM agentd 触发失败 | `agentd.log` | `agentd: upm trigger failed` | §3.1.17 |
| UPM 文件服务器连接失败 | `upm.log` / `upmanagement.log` | `sfupm: connect vdc userd failed` | §3.1.17 |
| UPM 下载 profile 失败 | `upm.log` / `upmanagement.log` | `sfupm: download failed` | §3.1.17 |
| UPM 上传 profile 失败 | `upm.log` / `upmanagement.log` | `sfupm: upload failed` | §3.1.17 |
| UPM 增量同步失败 | `upm.log` | `sfupm: sync delta failed` | §3.1.17 |
| UPM profile 注入失败 | `agentd.log` | `agentd: profile inject failed` | §3.1.17 |
| UPM 登出回写失败 | `upm.log` | `sfupm: writeback failed` | §3.1.17 |
| UPM 文件冲突 | `upm.log` | `sfupm: conflict resolve` | §3.1.17 |
| UPM 失败 / 降级本地 profile | `upm.log` | `sfupm: download failed` (fallback) | §3.1.17 |
| SGAX 服务启动失败 | `sgax.log` | `SGAX: service start failed` | §3.1.18 |
| SGAX client 连接 | `sgax.log` | `SGAX: client connect` | §3.1.18 |
| SGAX 帧发送失败 | `sgax.log` | `SGAX: send frame failed` | §3.1.18 |
| SGAX2 双流失败 | `sgax.log` | `SGAX2: dual stream failed` | §3.1.18 |
| SGAX2 主流失败 / 切辅流 | `sgax.log` | `SGAX2: main stream failed` | §3.1.18 |
| GPU 直通失败 / 软件渲染降级 | `vddisplay.log` | `VDDisplay: gpu passthrough failed` | §3.1.18 / §3.1.19 |
| VDDisplay 驱动加载失败 | `vddisplay.log` / `vddisplay_srv.log` | `VDDisplay: driver load failed` | §3.1.19 |
| VDDisplay 显示器创建失败 | `vddisplay.log` | `VDDisplay: monitor create failed` | §3.1.19 |
| VDDisplay 多显示器超限 | `vddisplay.log` | `VDDisplay: monitor count update` (count>4) | §3.1.19 |
| IddCx 不可用 / GDI 软件渲染降级 | `vddisplay.log` | `VDDisplay: driver load failed` (IddCx) | §3.1.19 |
| SSO 单点登录异常 | `vdsso.log` → `vdagent.log` → `rvlservice.log` | （VDsso 输出） | §3.1.1 |
| 升级 / Agent 启动异常 | `vdupdater.log` + `vdinit.log` + `vdhelper.log` → `vdmonitor.log` | （VDUpdater / VDInit / VDHelper 输出） | §3.1.1 |
| 软件分发 / SvolAgent 异常 | `svolagent.log` | （SvolAgent 输出） | §3.1.1 |
| 虚拟打印异常 | `rvlvprinter.log`（用户级） / `RemoteAppPrintUpdate.log` | （RVLVPrinter / RemoteAppPrintUpdate 输出） | §3.1.4 / §3.1.13 |
| VDShell 用户态异常 | `vdshell.log`（用户级） | （VDShell 输出） | §3.1.4 |
| DVC 宿主异常 / 磁盘映射通道 | `dvchost.log` | （DVCHost 输出） | §3.1.7 / §3.1.13 |
| RVLAgent SPICE 通信异常（P0） | `rvlagent.log` | （RVLAgent 输出） | 全链路（显示/输入/光标/音频通道） |
| Windows 事件日志异常 | `event/*.evtx` 或 `Windows-Logs/*.evtx` | Application/System/Security/Setup | 全链路（系统事件） |

## 4. 错误日志白名单

| 错误关键字/错误码 | 出现日志 | 原因说明 | 是否可忽略 |
|---|---|---|---|
| `ignore store type of %d.` | 客户机 agent 日志（`SfRemoteAppAgent/UserMgr.cpp`） | 未识别的存储类型被忽略 | 是 |
| `get window minmax size timeout, err=%0x.` | 客户机 Shell 日志（`SfRemoteAppShell/RemoteAppWinMgrUtils.cpp`） | 取窗口最大最小尺寸超时 | 视场景 |
| `max win ignore change pos` | 客户机 Shell 日志（`DesktopProxy.cpp`） | 最大化窗口忽略位置变更 | 是 |
| `read Interval is 0, ignore this task.` | 客户机 Monitor 日志（`TimerThread.cpp`） | 间隔为 0 的定时任务被跳过 | 是 |

## 5. 分析工具（可选）

windows 虚拟机暂无独立分析工具，按本知识库 §3 关键日志 + §4 白名单人工分析即可。
