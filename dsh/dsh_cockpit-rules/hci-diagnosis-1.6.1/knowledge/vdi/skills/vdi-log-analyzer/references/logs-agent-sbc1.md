# sbc1远程应用 日志知识库

> 本文档由平台架构文档 `references/agent-platform-rapp.md` 的"日志目录结构"章节抽取并补充而成；
> §3.1 业务链路关键节点日志依据 `references/server-sbc-业务流程.md`（VDI5.9.6R1，源码核对）整合。
> 用途：指导 LLM 在排障时按本端类型分析问题相关日志。

> **重要事实**：sbc1 远程应用服务端基于 **SRAP/RDP 协议**（FreeRDP 改造，深信服私有 SRAP 封装层）。**关键端口**：SRAPSrv 监听 7172、SRAP 数据通道 7171、Debug 7175。**关键进程**：`SfRemoteAppAgent.exe`（系统服务 Agent，会话管理/磁盘映射/Agent 升级/应用商店）；`SRAPSrv.exe`（SRAP 协议转发器 + Worker 工厂，监听 7172，通过 WorkerFactory 拉起 SRAPWorker 子进程并经 `WSADuplicateSocket` 转交 socket）；`SRAPWorker.exe`（用户会话 Worker，单会话进程，含 rdp server 转换/编解码，作为 RDP 客户端连接本机 TermService:3389）；`SfRdpwsx.dll`（rdpwsx 的 Wsx* 接口包装，注入 TermService 作为 RDP WinStation 扩展）；`SRAPDiskDrv.sys` + `SRAPDiskService`（磁盘映射内核驱动 + 服务，由 SfRemoteAppAgent 的 `DiskMgrThread` 管理）。**通道**：MCS_GLOBAL_CHANNEL(1003) 主通道；虚拟通道 rdpdr（磁盘/打印机/智能卡重定向，RDPDR_MAX_DEVICES=0x10）/rdpsnd（音频）/cliprdr（剪贴板）/vdhook/vdshell（虚拟打印 hook，深信服扩展）/Echo（SRAP 心跳探测）；CHANNEL_MAX_NUM=16。**降级机制**：注册表 `ForceUseRDP=1` 时绕过 SRAP 改走 RDP，用于 SRAP 不兼容场景的降级。
> **TAG 约定**：日志通过 `xutil` / FreeRDP log / `cm_log` / `DebugPrint` 等机制输出，主要 TAG 包括 `SRAPLOGINFO/SRAPLOGERROR/SRAPLOGWARN/SRAPLOGDBG`（SRAPSrv）、`WLOG_INFO/WLOG_ERR/WLOG_WARN/WLOG_DBG/WLOG_USR`（SRAPWorker）、`LOG_INFO/LOG_ERROR/LOG_DEBUG/WLOG_*`（SfRemoteAppAgent/SfRemoteAppShell/SfRemoteStarter）、`LOG_TRACE/LOG_ERROR`（带 `_SFLOG_RAPP_WSX_` 宏，SfRdpwsx）、`DebugPrint(ErrorMsg/FuncMsg/...)`（PortMonitor portmon.dll 与 RemoteAppPrintUI.dll）；SRAPWorker 的 RDP 协议端日志（`iso.c` / `mcs.c` / `secure.c` / `rdp.c` / `rdp_parser.c` / `channel.c` / `srap_parser.c` / `stream_controller.c` / `stream_writer.c` / `plugin_manager.c` / `filter_manager.c` / `conn_init.c` / `main.c`）统一输出到 `SRAPWorker.log`；SRAPSrv 日志输出到 `SRAPSrv.log`；SfRemoteAppAgent/SfRemoteAppShell/SfRemoteStarter 日志输出到 `app_agent.log`/`app_shell.log`/`app_start.log`；打印相关日志输出到 `app_printconv.log`/`app_printud.log`。

## 1. 日志目录结构

RApp 日志收集后，顶层目录格式为 `<主机名>-Logs`，存在两种主要布局。数据来源：agent-platform-rapp.md §日志目录结构。

> 本节由「1.1 布局树（顶层分区）+ 1.2 目录规则表（行自包含，含完整相对路径）」组成。

### 1.1 布局

布局一：完整收集（含系统/环境/SRAP 日志），适用于通过远程应用服务器日志收集工具完整采集的场景。

```
<主机名>-Logs\                       # 收集包根目录（顶层格式 <主机名>-Logs）
├── Environment\                     # 系统环境信息
├── Windows-Logs\                    # Windows 事件日志
├── Windows-dump\                    # Windows 系统 dump（如存在）
├── Windows-gp\                      # 组策略结果（如存在）
├── vdi-Logs\                        # VDI 组件日志（各模块独立子目录）
├── vdedu\                           # VD-EDU 日志（如存在）
├── devicelog\                       # 设备日志（如存在）
├── vmtools\                         # VM Tools 日志（如存在）
├── NVDIA\                           # NVIDIA 日志（如存在）
└── sflogs\rapp\                     # 核心服务日志（RemoteApp 核心目录）
```

布局二：仅核心日志（仅 sflogs/rapp），适用于从运行中的服务器直接拷贝的场景，顶层根即 `rapp\`。

```
rapp\                                # 仅核心日志
├── <用户名>\                        # 用户日志目录（普通用户日志目录 / 用户会话日志目录）
├── SYSTEM\                          # 系统级日志目录
└── _VDI_<用户名>\                   # VDI 远程桌面用户日志目录
```

### 1.2 目录规则表

| 版本/场景 | 日志根目录 | 模块组 | 文件命名模式 | 说明 |
|---|---|---|---|---|
| 布局一：完整收集 | `<主机名>-Logs\` | Environment / Windows-Logs / Windows-dump / Windows-gp / vdi-Logs / vdedu / devicelog / vmtools / NVDIA | `AgentVersion-*.txt` / `*.evtx` / 各模块子目录 | 通过远程应用服务器日志收集工具完整采集 |
| 布局二：仅核心日志 | `rapp\` | `<用户名>` / `SYSTEM` / `_VDI_<用户名>` | `app_*.log` | 从运行中的服务器直接拷贝；布局一中的 `sflogs\rapp\` 与布局二根目录内容同构 |

下表列出两种布局下可唯一还原的完整相对路径（布局一以 `<主机名>-Logs\` 为根，布局二以 `rapp\` 为根；标注「布局一」者仅在布局一存在，标注「布局二」者仅在布局二存在，其余两者共有且路径主体相同）。

| 目录（完整相对路径） | 日志文件 | 用途 | 读取方式 | 注意 |
| --- | --- | --- | --- | --- |
| `Environment\`（布局一） | `AgentVersion-*.txt`（Agent 版本信息）/ `CpuSpeed.txt`（CPU 频率信息）/ `ipconfig.txt`（网络配置）/ `NumberOfCores.txt`（CPU 核心数）/ `ProcessList.txt`（进程列表）/ `ProcessModuleList.txt`（进程模块列表）/ `set.txt`（环境变量）/ `sysinfo.txt`（系统信息） | 系统环境信息 | 文本 | 快速排查用 |
| `Windows-Logs\`（布局一） | `Application.evtx` / `ForwardedEvents.evtx` / `Security.evtx` / `Setup.evtx` / `System.evtx` | Windows 事件日志 | 文本 | — |
| `Windows-dump\`（布局一） | （系统 dump 文件） | Windows 系统 dump | 二进制 | 如存在 |
| `Windows-gp\`（布局一） | （组策略结果） | 组策略结果 | 文本 | 如存在 |
| `vdedu\`（布局一） | （VD-EDU 日志） | VD-EDU 日志 | 文本 | 如存在 |
| `devicelog\`（布局一） | （设备日志） | 设备日志 | 文本 | 如存在 |
| `vmtools\`（布局一） | （VM Tools 日志） | VM Tools 日志 | 文本 | 如存在 |
| `NVDIA\`（布局一） | （NVIDIA 日志） | NVIDIA 日志 | 文本 | 如存在 |
| `vdi-Logs\SRAP\` | （SRAP 协议日志） | SRAP 协议日志 | 文本 | 布局一 |
| `vdi-Logs\clip\` | （剪贴板日志） | 剪贴板日志 | 文本 | 布局一；复用虚拟机端 RVLClip |
| `vdi-Logs\upm\` | （用户配置漫游日志） | 用户配置漫游日志 | 文本 | 布局一 |
| `vdi-Logs\Logs\` | （其他日志） | 其他日志 | 文本 | 布局一 |
| `vdi-Logs\RVLParport\` | （并行端口重定向日志） | 并行端口重定向日志 | 文本 | 布局一 |
| `vdi-Logs\RVLSerial\` | （串口重定向日志） | 串口重定向日志 | 文本 | 布局一 |
| `vdi-Logs\spicelog\` | （SPICE 日志） | SPICE 日志 | 文本 | 布局一 |
| `vdi-Logs\VDOptAppUI\` | （应用 UI 日志） | 应用 UI 日志 | 文本 | 布局一 |
| `vdi-Logs\VDsso\` | （SSO 日志） | SSO 日志 | 文本 | 布局一 |
| `vdi-Logs\Edu\` | （教育特性日志） | 教育特性日志 | 文本 | 布局一 |
| `vdi-Logs\gpcapture\` | （组策略捕获日志） | 组策略捕获日志 | 文本 | 布局一；3D 场景 |
| `vdi-Logs\AgentAppLockerScripts\` | （应用锁脚本日志） | 应用锁脚本日志 | 文本 | 布局一 |
| `sflogs\rapp\SYSTEM\`（布局一）/ `SYSTEM\`（布局二） | `app_agent.log` | Agent 日志（SfRemoteAppAgent） | 文本 | 部分用户目录也有 |
| `sflogs\rapp\SYSTEM\`（布局一）/ `SYSTEM\`（布局二） | `app_console.log` | 控制台日志（SfRemoteAppConsole） | 文本 | — |
| `sflogs\rapp\SYSTEM\`（布局一）/ `SYSTEM\`（布局二） | `app_init.log` | 初始化日志（SfRemoteAppInit） | 文本 | — |
| `sflogs\rapp\SYSTEM\`（布局一）/ `SYSTEM\`（布局二） | `app_monitor.log` | 监控日志（SfRemoteAppMonitor） | 文本 | — |
| `sflogs\rapp\SYSTEM\`（布局一）/ `SYSTEM\`（布局二） | `app_printud.log` | 打印驱动更新日志（RemoteAppPrintUpdate） | 文本 | — |
| `sflogs\rapp\SYSTEM\`（布局一）/ `SYSTEM\`（布局二） | `app_ud.log` | 升级日志（SFRemoteAppAgentUpdate） | 文本 | — |
| `sflogs\rapp\<用户名>\`（布局一）/ `<用户名>\`（布局二） | `app_shell.log` | Shell 日志（SfRemoteAppShell） | 文本 | — |
| `sflogs\rapp\<用户名>\`（布局一）/ `<用户名>\`（布局二） | `app_start.log` | 应用启动日志 | 文本 | — |
| `sflogs\rapp\<用户名>\`（布局一）/ `<用户名>\`（布局二） | `app_printconv.log` | 打印转换日志 | 文本 | 部分用户有 |
| `sflogs\rapp\<用户名>\`（布局一） | `app_agent.log` | Agent 日志 | 文本 | 部分用户有（布局一独有） |
| `sflogs\rapp\_VDI_<用户名>\`（布局一）/ `_VDI_<用户名>\`（布局二） | `app_shell.log` | Shell 日志 | 文本 | — |
| `sflogs\rapp\_VDI_<用户名>\`（布局一）/ `_VDI_<用户名>\`（布局二） | `app_start.log` | 应用启动日志 | 文本 | — |
| `sflogs\rapp\_VDI_<用户名>\`（布局二） | `app_printconv.log` | 打印转换日志 | 文本 | 部分用户（布局二独有） |

## 2. 日志文件清单

| 日志文件 | 所属模块 | 格式 | 说明 |
|---|---|---|---|
| app_agent.log | SfRemoteAppAgent | 文本 | Agent 主日志（位于 SYSTEM/ 或部分用户目录） |
| app_shell.log | SfRemoteAppShell | 文本 | Shell 日志（位于 <用户名>/ 或 _VDI_<用户名>/） |
| app_start.log | SfRemoteStarter | 文本 | 应用启动日志 |
| app_console.log | SfRemoteAppConsole | 文本 | 控制台日志（SYSTEM/） |
| app_init.log | SfRemoteAppInit / SfRemoteAppInitx64 | 文本 | 初始化日志（SYSTEM/） |
| app_monitor.log | SfRemoteAppMonitor | 文本 | 监控日志（SYSTEM/） |
| app_printud.log | RemoteAppPrintUpdate | 文本 | 打印驱动更新日志（SYSTEM/） |
| app_printconv.log | RemoteAppPrintConverter | 文本 | 打印转换日志（部分用户） |
| app_ud.log | SFRemoteAppAgentUpdate | 文本 | 升级日志（SYSTEM/） |
| SRAP/ | SRAP 协议 | 文本 | SRAP 协议日志（vdi-Logs/） |
| clip/ | 剪贴板 | 文本 | 剪贴板日志（vdi-Logs/） |
| upm/ | UPM | 文本 | 用户配置漫游日志（vdi-Logs/） |
| VDsso/ | VDsso | 文本 | SSO 日志（vdi-Logs/） |
| RVLParport/ | 并口重定向 | 文本 | 并行端口重定向日志 |
| RVLSerial/ | 串口重定向 | 文本 | 串口重定向日志 |
| spicelog/ | SPICE | 文本 | SPICE 协议日志 |
| VDOptAppUI/ | 应用 UI | 文本 | 应用 UI 日志 |
| Edu/ | 教育特性 | 文本 | 教育特性日志 |
| gpcapture/ | GPCapture | 文本 | 组策略捕获日志（3D 场景） |
| *.evtx | Windows 事件 | evtx | Application/System/Security/Setup/ForwardedEvents（Windows-Logs/，仅布局一） |

## 3. 关键日志列表

按问题类别分类的日志查找指引：

- **应用启动/Shell 异常**：app_shell.log + app_start.log（用户级）→ app_init.log（SYSTEM/）
- **Agent 主流程**：app_agent.log（SYSTEM/，部分用户级也有）
- **会话监控**：app_monitor.log（SYSTEM/）
- **应用升级**：app_ud.log（SYSTEM/）
- **打印**：app_printud.log + app_printconv.log
- **SRAP 协议**：vdi-Logs/SRAP/
- **剪贴板**：vdi-Logs/clip/
- **SSO 单点登录**：vdi-Logs/VDsso/
- **并口/串口重定向**：vdi-Logs/RVLParport/、vdi-Logs/RVLSerial/
- **UPM 用户配置漫游**：vdi-Logs/upm/
- **SPICE 协议**：vdi-Logs/spicelog/
- **3D GPCapture**：vdi-Logs/gpcapture/

### 3.1 业务链路关键节点日志（按链路索引）

> 本节按 sbc1 服务端的 9 条核心业务链路索引关键节点日志，源码基线 `VDI596R1/wins/x86/vRemoteApp`（含 `vRemoteAppServer` 与 `SRAP` 两大子目录）。资源范围：sbc1 仅承载"远程应用（RApp）"资源类型；协议链路涵盖 SRAPSrv 监听 → Worker 工厂拉起 → RDP 握手 → startapp/画面/输入/音频/打印/磁盘/剪贴板/重连。模块与日志文件对应：**SRAPSrv** → `vdi-Logs/SRAP/SRAPSrv.log`（TAG：`SRAPLOGINFO/SRAPLOGERROR/SRAPLOGWARN/SRAPLOGDBG`）；**SRAPWorker** → `vdi-Logs/SRAP/SRAPWorker.log`（TAG：`WLOG_INFO/WLOG_ERR/WLOG_WARN/WLOG_DBG/WLOG_USR`，含 RDP 协议端 `iso.c`/`mcs.c`/`secure.c`/`rdp.c`/`rdp_parser.c`/`channel.c`/`srap_parser.c`/`stream_controller.c`/`stream_writer.c`/`plugin_manager.c`/`filter_manager.c`/`conn_init.c`/`main.c` 全部输出到该文件）；**SfRemoteAppAgent** → `sflogs/rapp/SYSTEM/app_agent.log`（TAG：`LOG_INFO/LOG_ERROR/LOG_DEBUG/WLOG_*`，部分用户目录也有）；**SfRemoteAppShell** → `sflogs/rapp/<用户名>/app_shell.log`；**SfRemoteStarter** → `sflogs/rapp/<用户名>/app_start.log`；**SfRemoteAppMonitor** → `sflogs/rapp/SYSTEM/app_monitor.log`；**SfRemoteAppInit** → `sflogs/rapp/SYSTEM/app_init.log`；**SfRemoteAppConsole** → `sflogs/rapp/SYSTEM/app_console.log`；**SFRemoteAppAgentUpdate** → `sflogs/rapp/SYSTEM/app_ud.log`；**RemoteAppPrintUI**（`printui`） → DebugPrint 输出，与 `portmon.dll` 一起记录在 spooler 进程上下文；**PortMonitor**（`portmon.dll`） → DebugPrint，`app_printconv.log` 关联；**RemoteAppPrintConverter**（`printconv`） → `sflogs/rapp/<用户名>/app_printconv.log`；**RemoteAppPrintUpdate** → `sflogs/rapp/SYSTEM/app_printud.log`；**SfRdpwsx** → 注入 TermService 进程上下文输出（TAG：`LOG_TRACE/LOG_ERROR` 带 `_SFLOG_RAPP_WSX_` 宏）；**DiskMgrThread**（SfRemoteAppAgent 子线程） → `app_agent.log`；**剪贴板 RVLClip** → `vdi-Logs/clip/`（与虚拟机端复用）。
> 排障时建议先按 §3.1.10 快速定位表锁定问题相关日志文件，再回到对应链路 §3.1.1-§3.1.9 查具体节点日志和异常场景说明。

#### 3.1.1 链路 1：会话连接（client → vdc proxy → SRAPWorker/rdpserver 握手）

客户端经 VDC 代理转发至 sbc1 SRAPSrv 监听端口（默认 7172），SRAPSrv 通过 WorkerFactory 拉起 SRAPWorker 子进程并把客户端 socket 经 `WSADuplicateSocket` 转交给 Worker；Worker 与本机 RDP Server（TermService:3389）建立 RDP 连接，完成 ISO/MCS/SEC/RDP 协商与登录。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| srapsrv 服务初始化 | server-sbc | `SRAPSrv.log` | `SRAPSrv is running.` | `Initialize SRAPSrvWorker failed.` / `error %d starting winsock.` |
| srapsrv 监听端口 | server-sbc | `SRAPSrv.log` | （`cm_config_set_uint` 写入注册表 `ListenerPort`） | `bind10 error: %d port=%d` / `listen returned %d.` |
| srapsrv 防火墙放行 | server-sbc | `SRAPSrv.log` | `cm_config_get_uint(... vmkey:%d)` | `cm_config_set_string(%s) error: %d` |
| srapsrv Worker 拉起 | server-sbc | `SRAPSrv.log` | `initialize CWorkerProcess success.` | `CreateProcessAsUser failed: %d, use CreateProcess.` / `CreateProcess failed: %d.` |
| srapsrv socket 转交 | server-sbc | `SRAPSrv.log` | （`WSADuplicateSocketW` 成功） | `WSADuplicateSocket failed: %d.` |
| srapsrv 心跳监控 | server-sbc | `SRAPSrv.log` | `SRAPWorker process idle timeout : %d.` | `create socket error: %d` / `bind error: %d` |
| srapworker 进程启动 | server-sbc | `SRAPWorker.log` | `SRAPWorker Start !` / `SRAPWorker Running!` | `WSAStartup failed,error is %d.` / `Get pipe fd failed,error is %d.` |
| srapworker 模块初始化 | server-sbc | `SRAPWorker.log` | `Process srap mvcon info success!` | `Filter manager init failed!` / `Plugin manager init failed!` / `Connect accept failed!` |
| srapworker 通道数据 | server-sbc | `SRAPWorker.log` | `Process srap logon request success!` | `srap process logon request failed.` / `Logon info length is error!` |
| srapworker 能力协商 | server-sbc | `SRAPWorker.log` | `Process srap caps request success!` | `srap process cpas request failed.` |
| srapworker 登录成功 | server-sbc | `SRAPWorker.log` | `User:%ws form IP:%ws Login Success!` | - |
| srapworker RDP 握手 | server-sbc | `SRAPWorker.log` | `server finally choose color depth=%d` | `rdp_connect fail.` / `Secure connect failed!` / `Mcs connect failed!` |
| srapworker MCS | server-sbc | `SRAPWorker.log` | （`MCS connect: %d` result=0） | `MCS connect: %d` (非 0) / `Mcs connect initial failed!` / `ISO send connection request failed!` |
| srapworker 通道注册 | server-sbc | `SRAPWorker.log` | `Requesting channel %.*s(%d)` | - |
| srapworker Auto-Reconnect Cookie | server-sbc | `SRAPWorker.log` | `Saving auto-reconnect cookie, id=%u` | `Invalid length in Auto-Reconnect packet.` / `Unsupported version of Auto-Reconnect packet.` |

异常/降级：
- 端口被占用：`bind10 error: %d port=%d` → SRAPSrv 自动从 7400 开始递增重试 200 次；超过即 `StartListening` 失败。
- Worker 拉起失败：`CreateProcessAsUser failed` 回退 `CreateProcess`，仍失败则 `goto Cleanup` 返回 pid=0，srapsrv 通过 `OnCreateWorkerNotify` 回送 `srap_error_packet`（PT_ERROR_INFO）。
- Worker 死锁：`OnTimerMonitorWorker` 周期检查 `IsDeadLock`（默认 30s），命中后 `Terminate the SRAPWorker process : %d.`，回收并清理 `m_ProcessesMap`。
- SRAP 加密协商失败：`encrypt_type` 既非 `ARC4_FLAG` 也非 `NO_ENCRYPT_FLAG` → 打印错误并 `return False`，导致 `srap process mvcon request failed.` → 整体连接失败。
- Logon 信息长度异常：`Logon info length is error!` / `Logon ipaddr info length is error!` / `Logon dll length is error!` → 拒绝连接。
- RDP Server 不可达：`rdp_connect fail.` → srapsrv 端日志会显示 `Rdp server reconnect failed!`，客户端收到 PT_ERROR_INFO。
- 强制走 RDP：注册表 `ForceUseRDP=1` 时绕过 SRAP 改走 RDP，用于 SRAP 不兼容场景的降级。

#### 3.1.2 链路 2：startapp 消息处理

客户端在 SRAP 通道建立后，通过自定义 PDU 发起 startapp 请求。srapworker 解析后通过 RDP 通道下发到 rdpserver（TermService）触发的应用启动，实际拉起进程由 SfRemoteStarter / SfRemoteAppShell 协作完成。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 接收 SRAP path | server-sbc | `SRAPWorker.log` | `Recive srap path data type (%d).` | - |
| ECHO 探测 | server-sbc | `SRAPWorker.log` | `Recive PT_ECHO_REQ` | - |
| 分辨率设置 | server-sbc | `SRAPWorker.log` | `Set resolution is width(%d) height(%d)` / `Set resolution width(%d) height(%d) success!` | `RDP event process reconnect failed!` |
| 应用启动 | server-sbc | `app_start.log` | （由 SfRemoteStarter 写 `app_start.log`） | - |
| 转发 PDU | server-sbc | `SRAPWorker.log` | `Client data PDU %d` | `Forward data pdu failed!` / `Forward srap echo ack pdu failed!` |
| CONFIRM_ACTIVE | server-sbc | `SRAPWorker.log` | `Recive client CONFIRM_ACTIVE(%d)` | `Fatal error when process client confirm active!` / `Send confirm active failed!` |

异常/降级：
- 未知 PDU 类型：`Recive srap path data type (%d).` → 默认分支仅记录日志不处理，可能导致应用启动指令丢失，需要核对客户端/服务端 SRAP_PATH_VERSION（0xa0）是否一致。
- set_resolution 失败：`RDP event process reconnect failed!` → ARISE_ERR 上报错误包，客户端收到 PT_ERROR_INFO；RDP 通道未重建成功则应用画面无法显示。
- CONFIRM_ACTIVE 处理失败：`Fatal error when process client confirm active!` → 直接 ARISE_ERR，连接断开。
- 应用启动失败：由 SfRemoteStarter 在 `app_start.log` 记录，本模块仅负责转发。

#### 3.1.3 链路 3：应用画面处理（SRAPWorker 抓图编码 → SRAPSrv 转发 → TCP → 客户端）

应用画面由 rdpserver（TermService）以 RDP UPDATE PDU 形式输出，srapworker 解析后通过 SRAPPlugin（srap_md / srap_jpeg / srap_rle / cache_manager / cache_match）做运动检测、缓存匹配、压缩，再由 SRAPSrv 的 socket 直接转发到客户端。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| RDP UPDATE 接收 | server-sbc | `SRAPWorker.log` | `update PDU %d` | - |
| 缓存/压缩 | server-sbc | `SRAPWorker.log` | `Load plugin key(0x%x) dll(%s) success!` | `Load plugin %.*s failed!` |
| 卸载插件 | server-sbc | `SRAPWorker.log` | `Unload plugin (key 0x%x name %s) success!` | - |
| PDU 队列 | server-sbc | `SRAPWorker.log` | - | `Pdu queue is full!` |
| fast-path 数据 | server-sbc | `SRAPWorker.log` | - | `Recv fast-path data when didn't connected!` |
| 虚拟通道数据 | server-sbc | `SRAPWorker.log` | - | `Recv virtual channel data when didn't connected!` |
| 颜色深度 | server-sbc | `SRAPWorker.log` | `server finally choose color depth=%d` | - |
| 能力集 | server-sbc | `SRAPWorker.log` | `Recv capability type %d` | `Recv unknown capability type %d` |
| SRAP 流封装 | server-sbc | `SRAPWorker.log` | `srap stream version = %d length %d channel %d` | - |
| 通道数据 | server-sbc | `SRAPWorker.log` | `Channel Data for %d lenght(%d)` | - |

异常/降级：
- Pdu queue 满：`Pdu queue is full!` → 丢帧（编码端反压），客户端表现为画面卡顿。可通过调高 `MaxPluginNum`、降低 `LossCompressQuality` 缓解。
- 插件加载失败：`Load plugin %.*s failed!` → 退回无压缩 / RLE 降级；注册表 `LoadPlugin` 配置缺失或 DLL 路径错误。
- 颜色深度协商失败：未拿到 finalColorDepth → 默认 16/24bit 降级，画面质量下降。
- 未连接收到数据：`Recv fast-path data when didn't connected!` → 协议状态机异常，连接被重置。
- 强制使用 RDP：注册表 `ForceUseRDP=1` → 跳过 SRAPPlugin 编解码，直接走 RDP 原生压缩，吞吐上升但带宽占用增加。

#### 3.1.4 链路 4：输入事件（client → rdp 通道 → srapworker 转发给 RDP Server → 注入系统）

键盘/鼠标事件由客户端封装为 RDP 输入 PDU，经 SRAP 通道发到 srapworker，再由 g_srap_ctler 转给 g_rdp_ctler 投递到本机 RDP Server，最终由 TermService 注入到当前会话的桌面。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| slowpath 接收 | server-sbc | `SRAPWorker.log` | `Client data PDU %d` | `recv srap client error packet len, (packet length:%d)(stream length:%d).` |
| CTL PDU 转发 | server-sbc | `SRAPWorker.log` | `Recive Client CTL PDU %d` | `forward ctl pdu failed!` / `Process srap client ctl data error!` |
| CONFIRM_ACTIVE | server-sbc | `SRAPWorker.log` | `Recive client CONFIRM_ACTIVE(%d)` | `Fatal error when process client confirm active!` / `Send confirm active failed!` |
| 错误过滤 | server-sbc | `SRAPWorker.log` | `Register error filter type %d.` / `Unregister error filter type %d.` | - |

异常/降级：
- 包长度越界：`recv srap client error packet len` → 直接 return，本批输入事件被丢弃；通常是 vdcproxy 转发中途粘包/拆包异常。
- forward_ctl_pdu 失败：`forward ctl pdu failed!` → rdp_ctler 队列满或状态机错误，键鼠输入卡顿。
- filter_manager 过滤：注册 `error filter type` 后屏蔽部分错误日志，避免输入处理被噪声淹没；异常情况下可关闭 filter 以观察真实错误。
- 输入法重定向：输入法由 `SfRemoteAppHook.dll` / `SfRemoteAppHook64.dll` 在应用进程内拦截，通过 `SangforTSF` 文本服务框架转回客户端输入法，与输入事件链路并行。

#### 3.1.5 链路 5：音频数据流（系统音频 → RDP Server 采集 → 音频通道 → 客户端）

sbc1 通过 RDP 的 rdpsnd 虚拟通道把系统音频采集后转发给客户端。SRAPWorker 在通道注册阶段（`Requesting channel rdpsnd`）协商通道，运行时把 rdpserver 推来的音频 PDU 经 g_rdp_ctler 转给 g_srap_ctler，再通过 srapsrv socket 发送到客户端。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 通道注册 | server-sbc | `SRAPWorker.log` | `Requesting channel %.*s(%d)`（rdpsnd） | - |
| 通道数据接收 | server-sbc | `SRAPWorker.log` | `Channel Data for %d lenght(%d)` | - |
| 通道查找 | server-sbc | `SRAPWorker.log` | - | `Don't find the channel id(%d)!` |
| 能力集 | server-sbc | `SRAPWorker.log` | `Recv capability type %d`（RDP_CAPSET_SOUND=0x000C） | - |
| Logon 音频保留 | server-sbc | `SRAPWorker.log` | （`RDP_LOGON_LEAVE_AUDIO=0x2000` 协商位） | - |

异常/降级：
- rdpsnd 通道未协商：`Don't find the channel id(%d)!` → 客户端无声。常见原因：客户端未在通道列表中声明 rdpsnd，或 `RDP_LOGON_LEAVE_AUDIO` 设置错误导致服务端不发音频。
- RDP_CAPSET_SOUND 缺失：能力集未包含声音能力 → rdpserver 不采集，通道空跑。
- 音频延迟高：Pdu queue 满时音频 PDU 同样被反压；可调高 `SRAPSharkTimeout` 或降低视频帧率。
- 本机保留音频：`RDP_LOGON_LEAVE_AUDIO=0x2000` → 服务端本地仍发声（用于双屏调试），不重定向到客户端。

#### 3.1.6 链路 6：虚拟打印（portmon + RemoteAppPrintConverter + vdhook/vdshell）

虚拟打印链路：应用打印 → spooler → portmon 端口监视器 → RemoteAppPrintConverter 转换 → 虚拟打印虚拟通道（vdhook/vdshell）→ SRAPWorker 转发 → 客户端虚拟打印虚拟通道 → librvlvprinter → srapsession → fRemoteAppClient → 拉起 pdf 软件打印。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| printui 初始化 | server-sbc | spooler 进程上下文 | `hrPrinterPropertyPage() fill out items.` | `GetPrinterData` 失败 |
| 客户端设置获取 | server-sbc | spooler 进程上下文 | `GetClientPrinter Settings Success` | `KillTimer Fail,Code=%ld` |
| 端口打开 | server-sbc | spooler 进程上下文 | （`OpenPrinter` 成功） | `OpenPrinter Fail,Code=%ld` / `unknown port` |
| 转换初始化 | server-sbc | spooler 进程上下文 | （`InitPrintConvert` 成功） | `InitPrintConvert failed` |
| 删除任务 | server-sbc | spooler 进程上下文 | （`SetJob` 删除成功） | `PrintConv Exit,but Delete Job Fail,Code=%ld` |
| Job 状态 | server-sbc | spooler 进程上下文 | （`GetJob` 成功） | `Get JOB_INFO_1 Size Fail,Code=%ld` / `Get JOB_INFO_1 Value Fail,Code=%ld` / `Alloc pInfo Fail` |
| 通道转发 | server-sbc | `SRAPWorker.log` | `Channel Data for %d lenght(%d)` | `Don't find the channel id(%d)!` |
| 驱动更新 | server-sbc | `app_printud.log` | （`app_printud.log`） | `app_printud.log` |
| 格式转换 | server-sbc | `app_printconv.log` | （`app_printconv.log`） | `app_printconv.log` |

异常/降级：
- 打印驱动未安装：printui 的 `GetPrinterData` 失败 → 退回默认 OEM 项；`RemoteAppPrintUpdate.exe` 负责驱动更新，需检查 `app_printud.log`。
- 客户端设置获取失败：`GetClient printer Settings` 失败 → 使用服务端默认设置，可能导致纸张/方向不匹配。
- OpenPrinter 失败：`OpenPrinter Fail,Code=%ld` → 客户端打印机名未通过虚拟通道同步上来，portmon 无法找到目标打印机；此时打印任务被 `SetJob(JOB_CONTROL_DELETE)` 删除。
- InitPrintConvert 失败：`InitPrintConvert failed` → 转换器进程拉起失败，打印任务被删除；检查 `app_printconv.log` 是否生成。
- 通道丢失：`Don't find the channel id(%d)!` → 客户端未注册 vdhook/vdshell 通道，打印数据被丢弃。
- GetJob 失败：`Get JOB_INFO_1 Size Fail` → 后续无法跟踪任务状态，任务可能挂起。

#### 3.1.7 链路 7：磁盘映射（RDPDR + SRAPDiskDrv.sys + DiskMgrThread）

sbc1 把客户端磁盘通过 RDPDR 虚拟通道 + SRAPDiskDrv.sys 内核驱动映射到服务端，由 SfRemoteAppAgent 的 DiskMgrThread 管理磁盘的上线/初始化/扩展/挂载点。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 线程启动 | server-sbc | `app_agent.log` | `Start disk mannager thread successful.` | `Failed to CreateEvent, error code = %u` / `Failed to start disk mannager thread.` |
| 磁盘查找 | server-sbc | `app_agent.log` | `vdi disk id:%u` | `[disk]not find person disk` |
| 在线 | server-sbc | `app_agent.log` | （`OnlineDisk` 成功） | - |
| 初始化 | server-sbc | `app_agent.log` | `uTryCount = %d` | - |
| 挂载点 | server-sbc | `app_agent.log` | `has mount point, i = %d` | - |
| 扩容 | server-sbc | `app_agent.log` | （`ExtendDisk` 成功） | `extend disk failed %d` / `disable fs redirect failed %d` |
| 线程停止 | server-sbc | `app_agent.log` | （`Stop` 成功） | `Failed to stop disk manager thread.` |
| 超时 | server-sbc | `app_agent.log` | （注册表 `DiskMgrTimeout`） | - |
| 通道转发 | server-sbc | `SRAPWorker.log` | `Channel Data for %d lenght(%d)` | `Don't find the channel id(%d)!` |
| 设备类型 | server-sbc | `SRAPWorker.log` | （`DEVICE_TYPE_PRINTER=0x04` 等枚举） | - |

异常/降级：
- 个人盘找不到：`[disk]not find person disk` → DiskMgrThread 退出磁盘处理；可能是磁盘序列号 `VDI_DISK_SERIALA` 未匹配，或客户端未映射盘。
- CreateEvent 失败：`Failed to CreateEvent, error code = %u` → DiskMgrThread 无法同步，磁盘映射不可用。
- 扩容失败：`extend disk failed %d` → 客户端磁盘容量扩展未生效，用户只能用原始大小。
- fs redirect 失败：`disable fs redirect failed %d` → 32位应用在 WOW64 下文件系统重定向未关闭，可能写入到错误路径。
- rdpdr 通道未注册：`Don't find the channel id(%d)!` → 客户端磁盘通道未协商，磁盘映射完全不可用。
- 设备数超限：RDPDR_MAX_DEVICES=0x10，超过 16 个设备会被丢弃。

#### 3.1.8 链路 8：剪贴板（cliprdr 通道，复用 RVLClip）

剪贴板通过 RDPDR 的 cliprdr 子通道在客户端和服务端之间同步，由 SRAPWorker 的 channel.c 转发，复用虚拟机的 RVLClip 模块。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 通道注册 | server-sbc | `SRAPWorker.log` | `Requesting channel %.*s(%d)`（cliprdr） | - |
| 通道数据 | server-sbc | `SRAPWorker.log` | `Channel Data for %d lenght(%d)` | `Don't find the channel id(%d)!` |
| 流封装 | server-sbc | `SRAPWorker.log` | `srap stream version = %d length %d channel %d` | - |
| RVLClip 复用 | server-sbc | `vdi-Logs/clip/` | （RVLClip 模块日志） | - |

异常/降级：
- cliprdr 通道未注册：`Don't find the channel id(%d)!` → 剪贴板同步完全失效；客户端需在通道列表声明 cliprdr。
- 大数据剪贴板：超出 Pdu queue 容量时 `Pdu queue is full!`，部分剪贴板格式（如大位图）丢失。
- 格式不支持：服务端/客户端格式协商失败 → 自动降级为 CF_TEXT 或丢弃。
- RVLClip 复用：sbc1 复用虚拟机端的 RVLClip 模块，因此剪贴板日志路径与虚拟机一致（`vdi-Logs/clip/`）。

#### 3.1.9 链路 9：会话重连（SRAP 重连 + RDP Auto-Reconnect）

会话重连分两种：客户端发起的 SRAP 重连（断网恢复）和 RDP 层的 Auto-Reconnect（基于 SaveSessionInfo 的 cookie）。SRAPWorker 通过 g_rdp_ctler 的 reconnect 接口重新建立到 rdpserver 的 RDP 连接，并恢复 SRAP 通道。

| 关键节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 分辨率请求 | server-sbc | `SRAPWorker.log` | `Recive PT_SET_RESOLUTION_REQ` / `Set resolution is width(%d) height(%d)` | - |
| RDP 重连 | server-sbc | `SRAPWorker.log` | `Set resolution width(%d) height(%d) success!` | `RDP event process reconnect failed!` / `Rdp server reconnect failed!` |
| 保存 Cookie | server-sbc | `SRAPWorker.log` | `Saving auto-reconnect cookie, id=%u` | `Invalid length in Auto-Reconnect packet.` / `Unsupported version of Auto-Reconnect packet.` |
| 断开通知 | server-sbc | `SRAPWorker.log` | `Recive server disconnect : code is %u` | - |
| 重新连接 | server-sbc | `SRAPWorker.log` | （`Secure connect` 成功） | `Can't reconnect,Because don't recv save session info!` / `Secure connect failed!` |
| ACK 回送 | server-sbc | `SRAPWorker.log` | （forward_srappath_pdu PT_SET_RESOLUTION_ACK 成功） | `Forward srap echo ack pdu failed!` |
| 通道恢复 | server-sbc | `SRAPWorker.log` | `Requesting channel %.*s(%d)` | - |

异常/降级：
- 未保存 SaveSessionInfo：`Can't reconnect,Because don't recv save session info!` → 无法走 Auto-Reconnect，必须重新完整登录，应用状态丢失。
- Auto-Reconnect Cookie 长度/版本错：`Invalid length in Auto-Reconnect packet.` / `Unsupported version of Auto-Reconnect packet.` → 跳过 Cookie 保存，下次重连退化为完整登录。
- RDP Server 不可达：`Rdp server reconnect failed!` → ARISE_ERR 上报，客户端收到 PT_ERROR_INFO，需要客户端重新建立 SRAP 连接。
- 服务端主动断开：`Recive server disconnect : code is %u` → 携带 exit_reason，客户端按 code 决定是否重连（如 0x3 = 超时断开可重连）。
- set_settings 失败：peer->set_settings 静默忽略返回值（代码使用 `(void)` 强转），分辨率不一致可能导致画面错位但不影响重连。
- Worker 死锁重连期间：srapsrv 的 `OnTimerMonitorWorker` 在重连耗时较长时可能误判死锁，触发 `Terminate the SRAPWorker process`，重连被强行中断；可通过调高 `SRAPWorkerHBTime` 缓解。

#### 3.1.10 常见问题 → 目标日志快速定位表

> 排障入口：先按下表锁定问题相关日志文件与链路章节，再回到对应 §3.1.X 查节点日志和异常场景说明。多链路叠加问题（如重连 + 输入卡顿）请并行查多链路。

| 问题表现 | 主要日志文件 | 关键 TAG/关键字 | 对应链路 |
|---------|------------|----------------|---------|
| 端口被占用 / srapsrv 启动失败 | `SRAPWorker.log`(父) / `SRAPSrv.log` | `bind10 error` / `listen returned` / `SRAPSrv is running` | §3.1.1 |
| Worker 拉起失败 | `SRAPSrv.log` | `CreateProcessAsUser failed` / `CreateProcess failed` / `initialize CWorkerProcess success` | §3.1.1 |
| Worker 死锁 / 心跳超时 | `SRAPSrv.log` | `SRAPWorker process idle timeout` / `Terminate the SRAPWorker process` | §3.1.1 / §3.1.9 |
| SRAP 加密协商失败 | `SRAPWorker.log` | `srap process mvcon request failed` / `encrypt_type` | §3.1.1 |
| Logon 信息长度异常 | `SRAPWorker.log` | `Logon info length is error!` / `Logon ipaddr info length is error!` / `Logon dll length is error!` | §3.1.1 |
| RDP Server 不可达 / rdp_connect fail | `SRAPWorker.log` | `rdp_connect fail.` / `Secure connect failed!` / `Mcs connect failed!` | §3.1.1 / §3.1.9 |
| 强制走 RDP 降级 | `SRAPWorker.log` / 注册表 | `ForceUseRDP=1` | §3.1.1 / §3.1.3 |
| 未知 PDU 类型 / startapp 丢失 | `SRAPWorker.log` | `Recive srap path data type (%d).` | §3.1.2 |
| set_resolution 失败 | `SRAPWorker.log` | `RDP event process reconnect failed!` / `Set resolution is width` | §3.1.2 / §3.1.9 |
| CONFIRM_ACTIVE 失败 | `SRAPWorker.log` | `Fatal error when process client confirm active!` / `Send confirm active failed!` | §3.1.2 / §3.1.4 |
| Pdu queue 满 / 画面卡顿 | `SRAPWorker.log` | `Pdu queue is full!` | §3.1.3 / §3.1.5 / §3.1.8 |
| 插件加载失败 / 编解码降级 | `SRAPWorker.log` | `Load plugin %.*s failed!` / `Unload plugin` | §3.1.3 |
| 颜色深度协商失败 / 画面质量下降 | `SRAPWorker.log` | `server finally choose color depth=%d` | §3.1.1 / §3.1.3 |
| 未连接收到数据 / 状态机异常 | `SRAPWorker.log` | `Recv fast-path data when didn't connected!` / `Recv virtual channel data when didn't connected!` | §3.1.3 |
| 包长度越界 / 输入丢失 | `SRAPWorker.log` | `recv srap client error packet len` | §3.1.4 |
| forward_ctl_pdu 失败 / 键鼠卡顿 | `SRAPWorker.log` | `forward ctl pdu failed!` / `Process srap client ctl data error!` | §3.1.4 |
| 错误过滤 / 噪声屏蔽 | `SRAPWorker.log` | `Register error filter type %d.` / `Unregister error filter type %d.` | §3.1.4 |
| rdpsnd 通道未协商 / 无声 | `SRAPWorker.log` | `Don't find the channel id(%d)!` / `Requesting channel rdpsnd` | §3.1.5 |
| RDP_CAPSET_SOUND 缺失 | `SRAPWorker.log` | `Recv capability type %d` (RDP_CAPSET_SOUND=0x000C) | §3.1.5 |
| Logon 音频保留 / 本机发声 | `SRAPWorker.log` | `RDP_LOGON_LEAVE_AUDIO=0x2000` | §3.1.5 |
| 打印驱动未安装 / OEM 默认项 | spooler / `app_printud.log` | `GetPrinterData` 失败 / `RemoteAppPrintUpdate.exe` | §3.1.6 |
| OpenPrinter 失败 | spooler 进程上下文 | `OpenPrinter Fail,Code=%ld` / `unknown port` | §3.1.6 |
| InitPrintConvert 失败 | spooler / `app_printconv.log` | `InitPrintConvert failed` | §3.1.6 |
| 打印通道丢失 | `SRAPWorker.log` | `Don't find the channel id(%d)!`（vdhook/vdshell） | §3.1.6 |
| GetJob 失败 / 任务状态异常 | spooler 进程上下文 | `Get JOB_INFO_1 Size Fail` / `Get JOB_INFO_1 Value Fail` / `Alloc pInfo Fail` | §3.1.6 |
| 打印任务删除 / 转换失败 | spooler / `app_printconv.log` | `PrintConv Exit,but Delete Job Fail,Code=%ld` | §3.1.6 |
| 个人盘找不到 / DiskMgrThread 退出 | `app_agent.log` | `[disk]not find person disk` / `vdi disk id:%u` | §3.1.7 |
| CreateEvent 失败 / 磁盘映射不可用 | `app_agent.log` | `Failed to CreateEvent, error code = %u` | §3.1.7 |
| 扩容失败 / 客户盘容量未生效 | `app_agent.log` | `extend disk failed %d` | §3.1.7 |
| fs redirect 失败 / WOW64 路径错 | `app_agent.log` | `disable fs redirect failed %d` | §3.1.7 |
| rdpdr 通道未注册 / 磁盘映射不可用 | `SRAPWorker.log` | `Don't find the channel id(%d)!`（rdpdr） | §3.1.7 |
| 设备数超限 / 客户盘丢 | `SRAPWorker.log` | `RDPDR_MAX_DEVICES=0x10` | §3.1.7 |
| cliprdr 通道未注册 / 剪贴板失效 | `SRAPWorker.log` / `vdi-Logs/clip/` | `Don't find the channel id(%d)!`（cliprdr） / `Requesting channel cliprdr` | §3.1.8 |
| 大数据剪贴板 / 格式丢失 | `SRAPWorker.log` | `Pdu queue is full!` | §3.1.8 |
| 剪贴板格式不支持 / 降级 CF_TEXT | `SRAPWorker.log` / `vdi-Logs/clip/` | （格式协商失败） | §3.1.8 |
| 未保存 SaveSessionInfo / 无法 Auto-Reconnect | `SRAPWorker.log` | `Can't reconnect,Because don't recv save session info!` | §3.1.9 |
| Auto-Reconnect Cookie 长度/版本错 | `SRAPWorker.log` | `Invalid length in Auto-Reconnect packet.` / `Unsupported version of Auto-Reconnect packet.` | §3.1.9 |
| RDP Server 重连失败 / 服务端不可达 | `SRAPWorker.log` | `Rdp server reconnect failed!` / `RDP event process reconnect failed!` | §3.1.9 |
| 服务端主动断开 / exit_reason | `SRAPWorker.log` | `Recive server disconnect : code is %u` | §3.1.9 |
| set_settings 失败 / 分辨率不一致 | `SRAPWorker.log` | （peer->set_settings 静默忽略） | §3.1.9 |
| 重连期间 Worker 死锁 / 中断 | `SRAPSrv.log` / `SRAPWorker.log` | `Terminate the SRAPWorker process` / `SRAPWorkerHBTime` | §3.1.9 / §3.1.1 |
| 应用启动失败 / starter 异常 | `app_start.log` / `app_shell.log` | （SfRemoteStarter 输出） | §3.1.2 |
| Agent 主流程异常 | `app_agent.log`（SYSTEM/） | `LOG_INFO` / `LOG_ERROR` / `LOG_DEBUG` | 全链路（系统服务侧） |
| 监控异常 | `app_monitor.log` | （SfRemoteAppMonitor 输出） | 全链路 |
| Agent 升级异常 | `app_ud.log` | （SFRemoteAppAgentUpdate 输出） | 全链路 |
| SfRdpwsx 注入异常 | TermService 进程上下文 | `LOG_TRACE` / `LOG_ERROR`（`_SFLOG_RAPP_WSX_`） | §3.1.1 |
| 通道注册整体异常 | `SRAPWorker.log` | `Requesting channel %.*s(%d)` | §3.1.1 / §3.1.5 / §3.1.7 / §3.1.8 / §3.1.9 |

## 4. 错误日志白名单

| 错误关键字/错误码 | 出现日志 | 原因说明 | 是否可忽略 |
|---|---|---|---|
| `timeout while waiting for agent response` | 会话 red_client 日志（`SBCSession/red_client.cpp`） | agent 响应超时，重试即可 | 是 |
| `config value:%d invalid, use default agent_filter_timeout` | usbredir 日志（`SBCSession/usbredir_channel.cpp`） | 过滤超时配置非法，回落默认 | 是 |
| `load ad proxy setting failed, ignore ad proxy` | red_client 日志 | 未配置 AD 代理时属正常 | 是 |
| `unsupported cursor type %d` / `Unsupported cursor %hu` | cursor 日志（`SBCSession/cursor_channel.cpp`） | 光标类型不支持，保留原光标 | 是 |

## 5. 分析工具（可选）

sbc1 远程应用暂无独立分析工具，按本知识库 §3 关键日志 + §4 白名单人工分析即可。
