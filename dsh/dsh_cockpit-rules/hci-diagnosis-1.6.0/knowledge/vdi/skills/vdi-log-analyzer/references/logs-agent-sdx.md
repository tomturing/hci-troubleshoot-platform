# sbc2远程应用 日志知识库

> 本文档由平台架构文档 `references/agent-platform-sdx.md` 的"日志结构"章节抽取并补充而成；
> §3.1 业务链路关键节点日志依据 `references/server-sdx-业务流程.md`（VDI5.9.6R1，`proto_type=1` eptSBC 分支，源码核对）整合。
> 用途：指导 LLM 在排障时按本端类型分析问题相关日志。

> **重要事实**：sbc2 远程应用服务端基于 **xdesk + sdx 代码（与 server-pc 共用，`proto_type=1` eptSBC 分支）**。**关键进程**：`xagent.exe`（系统服务代理，SYSTEM，gRPC 8871）/ `SfRemoteAppAgent.exe`（用户会话代理，AD 域 + 应用发布 + 磁盘 + UPM 状态转发）/ `xsessionmgr.exe`（会话管理，拉起 sdxhost，proto_type=1 SBC 模式）/ `sdxhost.exe`（sdx 协议主机，监听 8800-8809，XOsSessionServer 协调三就绪位）/ `sdxcapture.exe`（采集，DXGI/DOD/IDD/DMD，SBC 区域裁剪，mix264 编码）/ `sdxinput.exe`（键鼠注入 RDS OS Session）/ `sdxsound.exe`（音频，WASAPI + sdxendp）/ `xRemoteAppInit.exe` + `xShell.exe` + `xStarter.exe`（远程应用拉起，仅 SBC）/ `sfupm`（upmsvc.dll/upmanagement.dll/upmbase.dll，UPM 用户配置漫游，**pc 不支持**）。**sdx 协议**：spice 衍生 + mix264（H.264 + PLZ/JPEG 双流）+ sdx-net（TCP/SDT 切换）。**RDS 协议**：通过 `xDeskProvider` COM 接口创建 RDS 会话。**与 server-pc 关键差异**：`proto_type=1` eptSBC 走 RDS OpenSession（vs pc 的 `eSessionIdActiveConsole`）、支持 UPM（vs pc 不支持）、走 xRemoteAppInit/xShell/xStarter 远程应用拉起链路（vs pc 不走）、SBC 模式下抓图走区域裁剪（vs pc 全桌面）、SBC 模式下音频走 sdxendp 虚拟端点（vs pc 走 WASAPI）、ticket 生成规则为 `user_name + unique_id` 反转截断（vs pc 走 `GetRandomString`）。
>
> **TAG 约定**：`XINFO`/`XERR`/`XWARN`（xagent → app_agent.log；sdxhost → sdx_<username>.log；sdxinput/sdxsound → sdx_<username>.log）；`XSINFO`（sdxhost 详细信息 → sdx_<username>.log）；`LOG_INFO`/`LOG_ERROR`（SfRemoteAppAgent → app_agent.log；xRemoteAppInit → app_init64.log/app_init32.log）；`WLOG_INFO`/`WLOG_ERROR`（xsessionmgr → sessionmgr.log）；`SDXN_INFO`/`SDXN_WARN`/`SDXN_ERR`/`STREAM_INFO`/`STREAM_DBG`/`NCTRL_ERR`（sdx-net 集成到 sdxhost 日志）；`LOGINFOW`/`LOGERRORW`/`LOGDBGW`/`LOGINFOA`（sfupm → upm_<username>.log）；`XINFO`/`XWARN`（xShell → xshell.log）；`DebugPrint`（RemoteAppPrintConverter → app_printconv.log；RemoteAppPrintUpdate → app_printud.log）。**SDX_LOGIN 链路埋点**：`SDX_LOGIN_SDXHOST_START`/`CLIENT_CONNECT`/`RDS_CONNECT`/`USER_GOT`/`OPEN_SESSION`/`SESSION_GOT`/`SURFACE_CREATE`/`XSHELL_SBC_READY` 集成在 sdxhost 日志中。

## 1. 日志目录结构

sbc2（SDX）远程应用 Agent 日志位于 `sflogs\xdesk\` 目录，对应 Agent 安装目录 `C:\ProgramData\SBCSFLogs\` 的用户日志子集。数据来源：agent-platform-sdx.md §日志目录结构。

> **重要说明**：
> 1. **日志路径混淆**：sbc2.0（sbcagent）的多个模块（包括 SfRemoteAppAgent.exe 自身）虽然逻辑上属于远程应用功能，但其日志写入 `xdesk\` 目录（`SFLOG_PATH_XDESK`），而非 `rapp\` 目录。
> 2. **xdesk 侧 vs sbc2.0 侧同名模块**：xsso.dll、xclip.dll、xshell.exe 等模块同时存在于 xdesk 仓库和 sbcagent 子模块中，使用相同的日志文件名输出到 `xdesk\` 目录，通过日志内容中的模块标识区分。
> 3. **`rapp\` 目录的实际用途**：仅存放 sbc2.0 中明确使用 `SFLOG_PATH_RAPP` 的模块日志（shell、starter、monitor、print 等）。

> 本节由「1.1 布局树（顶层分区）+ 1.2 目录规则表（行自包含，含完整相对路径）」组成。

### 1.1 布局

```
sflogs\xdesk\                        # 对应 SBCSFLogs 根目录（用户日志子集）
├── SYSTEM\                          # 系统级日志（SYSTEM 账户运行）
├── LOCAL SERVICE\                   # LOCAL SERVICE 账户日志
├── sdxdriver\                       # SDX 驱动日志（部分环境有）
├── <username>\                      # 用户级日志（每个登录用户一个目录）
├── <COMPUTERNAME>$\                 # 计算机账户日志
├── Administrator\                   # Administrator 用户日志（部分环境有）
├── _VDI_<userid>\                   # VDI 虚拟用户日志（多租户场景）
└── gpupdateS-<sid>-<index>.txt      # 组策略更新日志（根级，多个文件）
```

### 1.2 目录规则表

| 目录（完整相对路径） | 日志文件 | 用途 | 归档/时效 | 读取方式 | 注意 |
|---|---|---|---|---|---|
| `sflogs\xdesk\SYSTEM\` | `app_agent.log` / `app_agent.1.log` | 工作站代理日志 | `.1.log` 为轮转备份 | 文本 | — |
| `sflogs\xdesk\SYSTEM\` | `app_ime.log` | 输入法管理日志 | — | 文本 | — |
| `sflogs\xdesk\SYSTEM\` | `app_init32.log` / `app_init32.1.log` | x86 远程应用初始化日志 | `.1.log` 为轮转备份 | 文本 | — |
| `sflogs\xdesk\SYSTEM\` | `app_init64.log` | x64 远程应用初始化日志 | — | 文本 | — |
| `sflogs\xdesk\SYSTEM\` | `app_install.log` | Agent 安装日志 | — | 文本 | — |
| `sflogs\xdesk\SYSTEM\` | `app_xcrypto.log` | 加密模块日志 | — | 文本 | — |
| `sflogs\xdesk\SYSTEM\` | `app_xdhelp.log` | IPC 辅助库日志 | — | 文本 | — |
| `sflogs\xdesk\SYSTEM\` | `app_xservice.log` / `app_xservice.1.log` | 服务管理日志 | `.1.log` 为轮转备份 | 文本 | — |
| `sflogs\xdesk\SYSTEM\` | `messagehandle.log` | 消息处理日志 | — | 文本 | — |
| `sflogs\xdesk\SYSTEM\` | `sessionmgr.log` / `sessionmgr.1.log` | 会话管理日志 / 会话日志 | `.1.log` 为轮转备份 | 文本 | — |
| `sflogs\xdesk\SYSTEM\` | `app_vminfo.log` | VM 信息日志 | — | 文本 | 部分环境有 |
| `sflogs\xdesk\SYSTEM\` | `sdx_rds.log` | RDS 场景日志 | — | 文本 | — |
| `sflogs\xdesk\SYSTEM\` | `sdx_<username>.log` | sdxhost 日志 | — | 文本 | 每个用户一个 |
| `sflogs\xdesk\SYSTEM\` | `sdx__<username>.log` / `sdx__<username>.log.bak` | sdxhost 日志（带下划线前缀） | `.bak` 为 sdxhost 日志备份 | 文本 | — |
| `sflogs\xdesk\LOCAL SERVICE\` | `xproxygpu_<n>.log` | ProxyGPU 间接 GPU 显示驱动日志，按 GPU 实例编号 | 更多 GPU 实例随环境变动 | 文本 | 实例编号 2/3/4…84，中间实例省略，详见 §2 完整列表 |
| `sflogs\xdesk\sdxdriver\` | `vhciLog.log` | USB 虚拟 HCI 控制器日志 | — | 文本 | 部分环境有 |
| `sflogs\xdesk\sdxdriver\` | `xDeskSbcBusLog.log` | SBC 总线驱动日志 | — | 文本 | 部分环境有 |
| `sflogs\xdesk\<username>\` | 见「子目录差异项」小表 | 用户级日志 | — | 文本 | 每个登录用户一个目录 |
| `sflogs\xdesk\<COMPUTERNAME>$\` | `sdx_rds.log` / `sdx_rds.log.1` | RDS 场景日志 | `.1` 为轮转备份 | 文本 | — |
| `sflogs\xdesk\Administrator\` | `app_console.log` / `app_console.1.log` | 控制台日志 | `.1.log` 为轮转备份 | 文本 | 部分环境有 |
| `sflogs\xdesk\Administrator\` | `app_ime.log` | 输入法日志 | — | 文本 | 部分环境有 |
| `sflogs\xdesk\_VDI_<userid>\` | 见「子目录差异项」小表 | VDI 虚拟用户日志 | — | 文本 | 多租户场景 |
| `sflogs\xdesk\`（根级） | `gpupdateS-<sid>-<index>.txt` | 组策略更新日志 | — | 文本 | 根级，多个文件 |

**子目录差异项**（`<username>\` 与 `_VDI_<userid>\` 结构同构：通用文件 `app_xdhelp.log`（IPC 辅助库日志）、`app_xshell.log`（Shell 扩展日志）两目录均有；`app_ime.log` 仅 `_VDI_<userid>\` 独有。下表仅列非通用文件）

| 目录（完整相对路径） | 独有文件 | 用途 | 归档/时效 | 读取方式 |
| --- | --- | --- | --- | --- |
| `sflogs\xdesk\<username>\` | `app_srapdisk.log` | 共享文件夹服务日志 | — | 文本 |
| `sflogs\xdesk\<username>\` | `app_xclip.log` / `app_xclip.1.log` | 剪贴板服务日志 | `.1.log` 为轮转备份 | 文本 |
| `sflogs\xdesk\_VDI_<userid>\` | `app_ime.log` | 输入法日志 | — | 文本 |
| `sflogs\xdesk\_VDI_<userid>\` | `app_srapdisk.log` | 共享文件夹日志 | — | 文本 |
| `sflogs\xdesk\_VDI_<userid>\` | `app_xclip.log` | 剪贴板日志 | — | 文本 |

## 2. 日志文件清单

| 日志文件 | 所属模块 | 格式 | 说明 |
|---|---|---|---|
| app_agent.log | SBCAgent / SfRemoteAppAgent | 文本 | 工作站代理主日志（SYSTEM/ 与 <username>/） |
| app_ime.log | SangforIME | 文本 | 输入法管理日志 |
| app_init32.log | SfRemoteAppInit (x86) | 文本 | x86 远程应用初始化日志 |
| app_init64.log | SfRemoteAppInit (x64) | 文本 | x64 远程应用初始化日志 |
| app_install.log | Agent 安装 | 文本 | Agent 安装日志 |
| app_xcrypto.log | xcrypto | 文本 | 加密模块日志 |
| app_xdhelp.log | xdeskhelp | 文本 | IPC 辅助库日志 |
| app_xservice.log | xservice | 文本 | 服务管理日志 |
| messagehandle.log | messagehandle | 文本 | 消息处理日志 |
| sessionmgr.log | xsessionmgr | 文本 | 会话管理日志 |
| app_vminfo.log | vminfo | 文本 | VM 信息日志（部分环境） |
| sdx_rds.log | SDX RDS | 文本 | RDS 场景日志 |
| sdx_<username>.log | sdxhost | 文本 | sdxhost 日志（每个用户一个） |
| sdx__<username>.log | sdxhost | 文本 | sdxhost 日志（带下划线前缀） |
| xproxygpu_<n>.log | ProxyGPU | 文本 | ProxyGPU 间接 GPU 显示驱动日志，按 GPU 实例编号 |
| vhciLog.log | SDX 驱动 | 文本 | USB 虚拟 HCI 控制器驱动日志 |
| xDeskSbcBusLog.log | SDX 驱动 | 文本 | SBC 总线驱动日志 |
| app_srapdisk.log | ShareFolders / SRAPDiskService | 文本 | 共享文件夹服务日志（用户级） |
| app_xclip.log | xdvc (clip) | 文本 | 剪贴板服务日志（用户级） |
| app_xshell.log | xRemoteApp | 文本 | Shell 扩展日志（用户级） |
| app_console.log | xconsole | 文本 | 控制台日志（Administrator） |
| gpupdate*.txt | Windows 组策略 | 文本 | 组策略更新日志，按 SID 与索引编号 |

## 3. 关键日志列表

按问题类别分类的日志查找指引：

- **Agent 主流程**：app_agent.log（SYSTEM/ 与 <username>/）
- **会话管理**：sessionmgr.log + messagehandle.log（SYSTEM/）
- **应用初始化**：app_init32.log / app_init64.log（SYSTEM/）
- **服务管理**：app_xservice.log（SYSTEM/）
- **sdxhost 用户级**：sdx_<username>.log / sdx__<username>.log（SYSTEM/）
- **RDS 场景**：sdx_rds.log（SYSTEM/ 与 <COMPUTERNAME>$/）
- **ProxyGPU 显示驱动**：xproxygpu_<n>.log（LOCAL SERVICE/）
- **USB/总线驱动**：vhciLog.log + xDeskSbcBusLog.log（sdxdriver/）
- **剪贴板**：app_xclip.log（<username>/ 或 _VDI_<userid>/）
- **共享文件夹**：app_srapdisk.log（<username>/ 或 _VDI_<userid>/）
- **Shell 扩展**：app_xshell.log
- **IPC 辅助**：app_xdhelp.log
- **加密模块**：app_xcrypto.log
- **输入法**：app_ime.log
- **组策略更新**：gpupdateS-<sid>-<index>.txt

### 3.1 业务链路关键节点日志（按链路索引）

> 依据 `server-sdx-业务流程.md`（VDI5.9.6R1，`proto_type=1` eptSBC 分支）整理。涵盖 18 条业务链路 + 1 个快速定位表。
>
> **资源范围**：`xagent.exe`（系统服务代理）、`SfRemoteAppAgent.exe`（用户会话代理）、`xsessionmgr.exe`（会话管理）、`sdxhost.exe`（sdx 协议主机）、`sdxcapture.exe`、`sdxinput.exe`、`sdxsound.exe`、`xRemoteAppInit.exe` + `xShell.exe` + `xStarter.exe`（远程应用拉起，仅 SBC）、`sfupm`（UPM 用户配置漫游，pc 不支持）、`xDeskProvider`（RDS COM 接口）、`sdx-net`（TCP/SDT 网络栈）。
>
> **日志文件**：`app_agent.log`（xagent + SfRemoteAppAgent 共用，按内容区分）、`sessionmgr.log`（xsessionmgr）、`sdx_<username>.log`（sdxhost + sdxcapture + sdxinput + sdxsound + sdx-net 集成，位于 `xdesk\SYSTEM\` 或 `xdesk\<username>\`）、`upm_<username>.log`（sfupm，用户目录）、`xshell.log`（xShell，用户目录）、`app_init64.log`/`app_init32.log`（xRemoteAppInit，用户目录）、`app_printconv.log`（RemoteAppPrintConverter）、`app_printud.log`（RemoteAppPrintUpdate）、`xproxygpu_<n>.log`（xProxyGPU，`sdxdriver\`）、`xDeskSbcBusLog.log`（xDeskBus 总线驱动）、`vhciLog.log`（USB 虚拟 HCI）。
>
> **TAG 约定**：`XINFO`/`XERR`/`XWARN`/`XSINFO`（xagent/sdxhost/sdxinput/sdxsound）；`LOG_INFO`/`LOG_ERROR`（SfRemoteAppAgent/xRemoteAppInit）；`WLOG_INFO`/`WLOG_ERROR`（xsessionmgr）；`SDXN_INFO`/`SDXN_WARN`/`SDXN_ERR`/`STREAM_INFO`/`STREAM_DBG`/`NCTRL_ERR`（sdx-net）；`LOGINFOW`/`LOGERRORW`/`LOGDBGW`/`LOGINFOA`（sfupm）；`XINFO`/`XWARN`（xShell）；`DebugPrint`（打印组件）。**SDX_LOGIN 链路埋点** 集成在 sdxhost 日志中。

#### 3.1.1 链路 1：xagent 启动（系统服务代理，与 vdc gRPC 8871 通信）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| gRPC ServerRequestStream 接收 | server-sdx | app_agent.log | `vdc request workstation conn info...` | `grpc ServerRequestStream() Finish err` / `UNAVAILABLE errcode(14)` |
| IPC 获取连接信息 | server-sdx | app_agent.log | `GetWorkstationConnectInfo` | `GetWorkstationConnectInfo failed` |
| 通知 xsessionmgr | server-sdx | app_agent.log | （gRPC 通知 sessionmgr 拉起 sdxhost） | `send msg to sessionmgr failed` |

**异常/降级场景**

- **gRPC 断开重连**：`grpc ServerRequestStream() Finish err` / `UNAVAILABLE errcode(14)` —— 进入 `WaitForConnected` 阻塞等待，随机延时 1-15 秒后重试（`time_out_max=15`）。
- **xagent 与 vdc 长时间断连**：无法接收 vdc 下发的连接请求，xsessionmgr 不会被拉起 sdxhost，所有 SBC 会话不可用；常见于 vdc 升级 / 网络分区。

#### 3.1.2 链路 2：SfRemoteAppAgent 启动（用户会话代理，AD 域 + 应用发布）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 单实例检查 | server-sdx | app_agent.log | （正常运行） | `other instance is exist, exit` |
| VMInfoManager 初始化 | server-sdx | app_agent.log | `VMInfoManager has been initialized` / `Start...` / `initialize success` | `Requestserver init failed. result = %u` |
| 拉起 xAppVMInfoW | server-sdx | app_agent.log | `StartApp(APP_NAME_XAPPVMINFOW)` | `CreateEventW failed! err:%u` |
| AD 域加入 | server-sdx | app_agent.log | `JoinDomain ... success` / `IsInDomain` | `JoinDomain failed: %lu` |
| 磁盘管理线程 | server-sdx | app_agent.log | `Start disk mannager thread successful.` | `Failed to start disk mannager thread.` |
| UPM 能力上报 | server-sdx | app_agent.log | （591 版本开始支持 upm 云盘上报 vdc） | - |

**异常/降级场景**

- **单实例冲突**：`other instance is exist, exit` —— 常见于上次进程未清理；可通过任务管理器枚举 `SfRemoteAppAgent.exe` 清理。
- **AD 域加入失败**：`JoinDomain failed` —— 远程应用服务器无法做域用户隔离，sbc2 会话登录后无法匹配 AD 用户配置；常见于域控不可达 / 凭据错误。
- **VMInfoManager 初始化失败**：`Requestserver init failed` —— GPU 信息采集不可用，vdc 无法监控远程应用服务器 GPU 负载。

#### 3.1.3 链路 3：xsessionmgr 拉起 sdxhost（proto_type=1 SBC 模式，监听 8800-8809）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 命令行构造 | server-sdx | sessionmgr.log | `app = L"sdx\\sdxhost.exe"` + `--id= --port= --proto_type=1 --user_name=` | `proto_type error.` / `invalid xhost id.` / `invalid port.` |
| 会话恢复 | server-sdx | sessionmgr.log | `SendP2PMsg P2PMSG_GET_USER_INFO success` | `ConnectSdxSession failed.` / `ConnectXhostP2P failed.` / `ConnectXRemoteShellP2p failed.` / `CreateShellP2pService failed.` |
| 旧实例清理 | server-sdx | sessionmgr.log | （KillXhostByXhostId 枚举清理） | `open %s(pid:%u) failed, cmd(%s), gle:%u` |
| proto_type 标记 | server-sdx | sessionmgr.log | `session_info_ptr->proto_type = eptSBC` | - |
| sdxhost 单实例检查 | server-sdx | sdx_<username>.log | （正常运行） | `only support one instance`（退出码 2）/ `unexpect create single shm failed`（退出码 3） |
| 日志服务初始化 | server-sdx | sdx_<username>.log | （正常运行） | `init logserver failed`（退出码 4） |
| 启动信息打印 | server-sdx | sdx_<username>.log | `XHost started id %u, user_name %s, port %u, proto_type %d`（proto_type=1） | - |
| sdxn 初始化 | server-sdx | sdx_<username>.log | `prepare success, enter loop now` | `sdxn init failed` / `sdx-net inst invalid` / `prepare fail` / `start session fail` |
| XOsSessionServer 创建 | server-sdx | sdx_<username>.log | `start xos_session success` | - |
| 防火墙 / 分辨率 | server-sdx | sdx_<username>.log | （FirewallAddMe / DisableResolutionSettings(false)） | - |

**异常/降级场景**

- **proto_type 错误**：`proto_type error.` —— `session_info_ptr->proto_type == eptCNT` 时拒绝拉起；常见于 vdc 下发的协议类型字段异常。
- **sdxhost 单实例冲突**：`only support one instance`（退出码 2）—— xsessionmgr 通过 `KillXhostByXhostId` 枚举 `sdxhost.exe` 命令行清理旧实例。
- **sdxhost 端口冲突**：默认 8800 起递增 10 次到 8809，全部占用则监听失败，`Prepare` 返回失败退出。
- **RecoverConnect 部分失败**：`ConnectXRemoteShellP2p failed` —— xshell 通信通道未建立，远程应用拉起链路不可用；`ConnectShellP2pService failed` —— 客户端 shell 通道不可用。
- **sdxn 初始化失败**：`sdxn init failed` / `sdx-net inst invalid` —— xhost 直接退出，xsessionmgr 监控后重新拉起。
- **proto_type=1 ticket 生成规则**：`user_name + unique_id` 反转后截断到 `SAFE_PWD_LEN`，兼容客户端重连不再次请求 ticket；与 pc 的 `GetRandomString` 不同。

#### 3.1.4 链路 4：客户端 SDX 握手（client 通过 spice 衍生协议连接 sdxhost）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 客户端 TCP 接入 | server-sdx | sdx_<username>.log | `SDX_LOGIN_SDXHOST_CLIENT_CONNECT` | - |
| 设置重连超时 | server-sdx | sdx_<username>.log | `cap dword keepalive sec: %u` | - |
| 设置链路切换阈值 | server-sdx | sdx_<username>.log | `cap dword rtt low us: %u, rtt high us: %u` | - |
| 发送 SPICE_MSG_MAIN_INIT | server-sdx | sdx_<username>.log | `send msg init to client` | - |
| ATTACH_CHANNELS 回通道列表 | server-sdx | sdx_<username>.log | `SendMsgChannelLists` | - |
| xos_session 客户端就绪 | server-sdx | sdx_<username>.log | `AddPrepareBit before: client ready:%u, user ready:%u, rds ready:%u` / `AddPrepareBit after: ...` | - |
| P2P 拉取 WinUserInfo | server-sdx | sdx_<username>.log | `enter P2pMsgCallback, msg_type: %d` / `SetUserInfo ok, user: %s, domain: %s` | `P2pMsgCallback: data_len != sizeof(os_session::WinUserInfo)` / `SetUserInfo failed, user name is null` |

**异常/降级场景**

- **client 中途断开**：`MainServer::OnDisconnect` 通知所有 xhelp IPC 客户端 `eTerminalDisconnect`，并 `ClientDisconnect` 通知 XOsSessionServer 移除 `epbcOsSessClient` 准备位。
- **agent_data 包头非法**：`HandleMsgAgentData` 校验 `msg->Head().size < sizeof(VDAgentMessage)` 失败会直接 `Stop()` 当前会话。
- **mouse_mode 非 CLIENT**：`HandleMsgMouseModeRequest` 检测 `req->mode != SPICE_MOUSE_MODE_CLIENT` 时 `Stop()`。

#### 3.1.5 链路 5：通道创建（main/display/inputs/clip/usbredir/sound/audin/printer/upm）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 通道列表发送 | server-sdx | sdx_<username>.log | `SendMsgChannelLists` / `send_channel_list_ = true` | - |
| display 协商 | server-sdx | sdx_<username>.log | `deccaps framerate %u id 0x%x type 0x%x flag 0x%x plzthreads %u enable_slice %u enable_high_res %u` | - |
| inputs provider 连接 | server-sdx | sdx_<username>.log | `input provider connect` | - |
| playback consumer 连接 | server-sdx | sdx_<username>.log | `playback consumer connect` / `sound start flag %x cmd %s` | - |
| record provider 连接 | server-sdx | sdx_<username>.log | `record provider connect` | - |
| usbredir 多实例 | server-sdx | sdx_<username>.log | （`max_id = XHOSTCONF_UINT(uUsbMaxCnt)`） | - |
| dvc 客户端创建响应 | server-sdx | sdx_<username>.log | `recv client create response, channel id:%u` / `client channel open success,id:%u` | `channel header is corrupted` / `client response type(%u) is invalid` / `client channel open fail,id:%u` |
| dvc 通道关闭 | server-sdx | sdx_<username>.log | `recv client close response, channel id:%u` | `invalid command type %u` |
| xhelp IPC 客户端连接 | server-sdx | sdx_<username>.log | `xhelp client connect` | `start listen %s fail r %d` |

**异常/降级场景**

- **dvc 通道头损坏**：`channel header is corrupted` —— 常见于客户端 dvc 协议版本不匹配，通道直接关闭。
- **客户端 dvc 创建失败**：`client channel open fail,id:%u` —— 对应业务（clip/printer/drv/upm）不可用。
- **xhelp IPC 服务监听失败**：`start listen %s fail r %d` —— 所有 dvc 通道无法转发到业务进程。
- **未配置启用音频**：`UpdateConfig` 中 `!enc_param_.enable_audio` 时 `RemovePrepareBit(epbsConfig)`，触发 xsound 进程停止。

#### 3.1.6 链路 6：XOsSessionServer RDS 会话创建（通过 xDeskProvider COM 接口）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| rds IPC 客户端启动 | server-sdx | sdx_<username>.log | `start rds ipc channel success %s` | `start rds ipc client failed %s r %d` |
| rds 连接成功 | server-sdx | sdx_<username>.log | `XrdsClient connected id:%d, e:%d` / `SDX_LOGIN_SDXHOST_RDS_CONNECT` | - |
| rds 断开 | server-sdx | sdx_<username>.log | `XrdsClient disconnect id:%d, reason:%d` | - |
| P2P 拉取用户 | server-sdx | sdx_<username>.log | `SetUserInfo ok, user: %s, domain: %s` / `SDX_LOGIN_SDXHOST_USER_GOT` | `SetUserInfo failed, user name is null` |
| 三就绪位协调 | server-sdx | sdx_<username>.log | `AddPrepareBit before: client ready:%u, user ready:%u, rds ready:%u` / `AddPrepareBit after: ...` | - |
| 触发 OpenSession | server-sdx | sdx_<username>.log | `Enter DoOpenOsSession` / `DoOpenOsSession user: %S, id: %d` / `request rds msg: OpenSession` / `send open session message success` / `SDX_LOGIN_SDXHOST_OPEN_SESSION` | `donot support host_type:%d` / `Base64_Decode failed, name: %s` / `send open session message fail` |
| OpenSession 响应 | server-sdx | sdx_<username>.log | `rds response msg: OpenSessionDone` / `XOsSessionServer session ready:%d` / `SDX_LOGIN_SDXHOST_SESSION_GOT` | `rds open session failed` / `OnMsgOpenSessionDone: invalid msg data` |
| AssignSessionId | server-sdx | sdx_<username>.log | `rds response msg: AssignSessionIdDone` / `rds response msg: AssignSessionIdDone:%u` | `OnRdsMsgAssignSessionIdDone: invalid msg data` |
| 会话登录 | server-sdx | sdx_<username>.log | `XOsSessionServer Session Logon Message.` / `XOsSessionServer session logon:%d` | `XOsSessionServer session logon: invalid msg data` |
| 交互式登录消息 | server-sdx | sdx_<username>.log | `[Interact] Interact Logon Message.` / `[Interact] logon message-[%d], %S` | `[Interact] OnRdsMsgInteractLogonMessage: invalid msg data` |
| 错误信息 | server-sdx | sdx_<username>.log | `XOsSessionServer session error:[%d] %s` | - |
| SetUserInfoStub（xagent 雉客模式） | server-sdx | sdx_<username>.log | `xagent stub enabled. read user info from cfg, user:%s, domain:%s` | - |

**异常/降级场景**

- **三就绪位不齐全**：`AddPrepareBit` 任意一位未置位则 `prepare_flag_ != kOpenOsSessReady`，`DoOpenOsSession` 不触发；常见于 rds IPC 客户端未连上 / 用户信息未拉取 / 客户端断开。
- **rds IPC 连接失败**：`start rds ipc client failed` —— `epbcOsSessRds` 不会被置位，OpenSession 无法发起；常见于 xDeskProvider 服务未启动。
- **OpenSession 响应失败**：`rds open session failed` —— xhost 不会回调 `SetSessionReady`，子通道无法启动 capture/input/sound；常见于 RDS 服务异常 / 用户凭据错误 / session 配额满。
- **不支持 proto_type**：`donot support host_type:%d` —— 仅支持 eptSBC/eptSharedDesktop，其他类型直接返回。
- **Base64 解码失败**：`Base64_Decode failed, name: %s` —— 用户密码 base64 解码失败，常见于 vdc 下发的凭据格式异常。
- **rds 断开重连**：`XrdsClient disconnect` —— `RemovePrepareBit(epbcOsSessRds)`，重新连接后会重新触发 OpenSession 流程。
- **SBC vs SharedDesktop**：SBC 模式 `req.type=1` 且携带 `work_dir`（xhost 主模块目录）；SharedDesktop 模式 `req.type=0` 且 `work_dir` 清零。

#### 3.1.7 链路 7：xRemoteAppInit / xShell / xStarter 远程应用拉起

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| StartRdsAppInit 创建 | server-sdx | sdx_<username>.log | `xremoteappinit.exe start it` / `xremoteappinit.exe create suc` | `xremoteappinit.exe exit: %X` |
| Session 环境未就绪重试 | server-sdx | sdx_<username>.log | `Session env not ready try again` | - |
| 自身路径 | server-sdx | app_init64.log / app_init32.log | `szSelfModulePath = %s` / `szSelfModulePath64 = %S, ServerPath = %S` | - |
| IME 服务初始化 | server-sdx | app_init64.log | `init ime service success` | - |
| AppHook 初始化 | server-sdx | app_init64.log | `init app hook success` | - |
| 会话 ID | server-sdx | app_init64.log | `sessionid = %d` / `appinit exit, sessionid = %d` | - |
| xShell 单实例 | server-sdx | xshell.log | `xShell is running...` | `xShell is already running...` / `Failed to CreateMutex,error code = %u.` |
| xShell IPC 初始化 | server-sdx | xshell.log | （XdeskHelpClient initialize） | `XdeskHelpClient initialize failed` |
| xShell proxy 初始化 | server-sdx | xshell.log | `xShell is running...` / `xShell is shutting down...` | `g_proxy.Init failed` |
| xsessionmgr XRemoteShell P2P | server-sdx | sessionmgr.log | `SendP2PMsg P2PMSG_GET_USER_INFO success` | `ConnectXRemoteShellP2p failed.` / `ConnectShellP2pService %d failed.` |

**异常/降级场景**

- **xRemoteAppInit 退出 STATUS_DLL_INIT_FAILED**：会话环境未就绪（userenv 未初始化），xhost 在 100ms 后自动重试，重试上限由 `ProcessHelp` 控制。
- **xShell 单实例冲突**：`xShell is already running...` —— 常见于上次会话未清理；通过 `CreateMutex` 检测。
- **XdeskHelpClient 初始化失败**：`XdeskHelpClient initialize failed` —— xShell 无法与 xsessionmgr 通信，远程应用拉起指令无法下发。
- **xsessionmgr P2P 连接失败**：`ConnectXRemoteShellP2p failed` —— xsessionmgr 与 xShell 通信通道未建立；`ConnectShellP2pService failed` —— 客户端 shell 通道未建立。
- **proto_type=0 pc 纳管不走此链路**：`if (proto_type == eptSBC) StartRdsAppInit`，pc 直接由物理 pc 本地用户使用桌面。

#### 3.1.8 链路 8：UPM 用户配置漫游（sfupm：首次上传 / 后续下载 / 增量同步 / 登出回写）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 用户登录处理 | server-sdx | upm_<username>.log | `Start...dwSessionId(%u)` | `_OnUserLogOn failed, SessionId: %u, hr: 0x%x` |
| 首次漫游标记 | server-sdx | upm_<username>.log | `ExistFirstRoamingSuccessMarkFile, don't need migrate` / `SetFirstRoamingSuccessMarkFile` | `SetFirstRoamingSuccessMarkFile %s failed, hr:0x%x` |
| 本地到用户存储 | server-sdx | upm_<username>.log | `_RoamingLocalProfileToUserStore` 成功 | `_RoamingLocalProfileToUserStore failed, hr:0x%x.` |
| 用户存储到本地 | server-sdx | upm_<username>.log | `_RoamingUserStoreProfileToLocal` 成功 | `_RoamingUserStoreProfileToLocal failed, hr:0x%x.` |
| 目录监控启动 | server-sdx | upm_<username>.log | `%s::StartMonitor:UTC-%u_%u_%u-%u:%u:%u` / `%s::Start m_pMonDirChange->StartMoniter strSrcDir:%s strDstDir:%s` | `%s::Start m_pMonDirChange->Start failed, hr:%x` / `%s::Start m_pMonDirChange->StartMoniter failed, hr:%x` |
| 文件属性同步 | server-sdx | upm_<username>.log | （FileUtil::SyncFileAttributes 成功） | `_SyncFileAttributes %s to %s failed, hr:0x%x` |
| DataWriteBack PreLogon | server-sdx | upm_<username>.log | `profileDaemonWork Start success` / `profileDaemonWork StartMonitor success` | `_PreLogon failed for dwSessionId:%u, hr:%x` / `_CreateProfileDaemonWork for dwSessionId:%u failed` / `GetCurSessionInfo for dwSessionId:%u failed, hr:%x` / `profileDaemonWork Start failed, hr:%x` / `profileDaemonWork StartMonitor failed, hr:%x` |
| 定时器启动 | server-sdx | upm_<username>.log | `Start... EvtType:%s` | `StartTimer SetWaitableTimer %dms failed, hr:%x` / `CreateWaitableTimer failed, hr:%x` |
| 用户登出 | server-sdx | upm_<username>.log | `_OnUserLogOff` 处理 | `_OnUserLogOff failed, SessionId: %u, hr: 0x%x` |
| 策略加载 | server-sdx | upm_<username>.log | `bEnableUpm:%u, iWriteBackInterval(min):%u, bAutoWriteBack:%u, bWriteBackOnlyWhenSessionLock:%u, iAllFilesLimits:%lld, ...` | - |
| UPM 状态上报 vdc | server-sdx | app_agent.log | （xdhelpserver 转发 upmstatus 给 vdc） | - |

**异常/降级场景**

- **首次漫游标记文件已存在**：`ExistFirstRoamingSuccessMarkFile, don't need migrate` —— 跳过首次上传，直接走增量同步。
- **首次上传失败**：`SetFirstRoamingSuccessMarkFile failed` —— 下次登录仍按首次处理；`_RoamingLocalProfileToUserStore failed` —— 用户配置未上传，下次登录拉不到。
- **目录监控启动失败**：`m_pMonDirChange->StartMoniter failed` —— 增量同步不可用，仅依赖定时回写。
- **定时器创建失败**：`CreateWaitableTimer failed` / `SetWaitableTimer failed` —— 自动回写不可用，只能登出时一次性回写。
- **bAutoWriteBack 未启用**：定时回写不启动，仅 `bWriteBackOnlyWhenSessionLock` 时在会话锁定时触发；登出时仍会强制回写。
- **bLogonTime 为假**：`not LogonTime, not process` —— 非交互式登录不触发 UPM 漫游。
- **pc 不支持 UPM**：pc 纳管（proto_type=0）不引入 sfupm，物理 pc 用户配置由本地管理。

#### 3.1.9 链路 9：显示采集与编码（sdxcapture：DXGI 优先，DOD/IDD/DMD 回退，SBC 区域裁剪，mix264 编码）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| capture 启动 | server-sdx | sdx_<username>.log | `capture start flag %x cmd %s` | - |
| capture 重复启动 | server-sdx | sdx_<username>.log | `capture already start` | - |
| 发送 CaptureStart | server-sdx | sdx_<username>.log | `send start to capture` | - |
| capture 客户端版本协商 | server-sdx | sdx_<username>.log | `recv capture client ok version:%u server %u` | `mismatch capture client version` |
| surface 创建 | server-sdx | sdx_<username>.log | `create stream id:%u, monid %u rect:(%d,%d,%d,%d)` / `SDX_LOGIN_SDXHOST_SURFACE_CREATE` | - |
| 帧数据透传 | server-sdx | sdx_<username>.log | （bLogTestIpcTime 开启时统计 `ipc_inner_` + `capture_trans_` 5 秒汇总） | `consumer not ready id %u` |
| DECODE_ACK 反馈 | server-sdx | sdx_<username>.log | `SPICE_MSGC_DISPLAY_MIX264_DECODE_ACK` → `FeedBack(fbDecAck)` | - |
| FORCE_IFRAME | server-sdx | sdx_<username>.log | `SPICE_MSGC_DISPLAY_MIX264_FORCE_IFRAME` → `FeedBack(fbIdr)` | - |
| DRAW_PAUSE/RESUME | server-sdx | sdx_<username>.log | （fbPause 反馈给 xcap） | - |
| 光标同步 | server-sdx | sdx_<username>.log | `RecvCursorSet` / `RecvCursorMove` | - |
| 进程失败上限 | server-sdx | sdx_<username>.log | - | `capture client init too much %d max %d report error` |
| 显示器配置更新 | server-sdx | sdx_<username>.log | `update monitor cnt %u pre %u` | - |
| 分辨率更新 | server-sdx | sdx_<username>.log | `UpdateMonResolution` | - |
| 会话登录重启 capture | server-sdx | sdx_<username>.log | （SetSessionLogon 触发 SendStopInternal + SendStartInternal） | - |

**异常/降级场景**

- **抓图模式自动降级**：xcapture 依次尝试 DXGI → DOD(xTitanGPU) → IDD(xDeskIdd) → DMD(xDeskUdd+xDeskVideoMiniport) → NvGRID，windows server 默认 DXGI Desktop Duplication（GPU 加速），DXGI 不可用时降级到 DOD/IDD，最后 DMD（RDS 镜像驱动）。
- **xcapture 进程崩溃 / 版本不匹配**：`RecvCaptureClientOk` 检测 `client_ok->ver != CAPTURE_VERSION` 立即 `RepotrFatalError`，display 通道主动断开客户端；`GetFailCnt() > uProcessFailedMaxCnt` 时同样上报致命错误。
- **consumer 未就绪丢帧**：`RecvStreamData` 中 `display_consumers_[surfaceid].lock()` 为空时打印 `consumer not ready id %u` 丢帧，常见于客户端 display 通道尚未 OnLinkDone。
- **SBC 区域裁剪**：SBC 模式下 capture 配置中只发布应用窗口区域，`create stream id:%u, monid %u rect:(%d,%d,%d,%d)` 的 rect 体现裁剪区域；与 pc 的全桌面抓图不同。
- **会话登录后重启 capture**：`SetSessionLogon` 检测 `PrepareBitValue() == kStartReady` 时 `SendStopInternal + SendStartInternal` 重启 capture，解决 winserver2016/2019 登录界面切换后桌面切换问题。
- **mix264 双流**：服务端能力位 `SPICE_DISPLAY_CAP_MIX264_OPT` / `MIX264_2_0` / `MIX264_DIRTY_OPT`，客户端可选 H.264 或 PLZ(JPEG) 解码，PLZ 用于小图和补帧。
- **8K 分辨率**：`DISPLAY_RESOLUTION_FLAG_8K (1 << 1)` 能力位，客户端支持 high_res 时开启。

#### 3.1.10 链路 10：键鼠注入（sdxinput.exe：注入到 OS Session）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| sdxinput 启动 | server-sdx | sdx_<username>.log | `input start id %u type %u`（type=1 SBC） | - |
| provider 连接 | server-sdx | sdx_<username>.log | `input provider connect` | - |
| 启动指令 | server-sdx | sdx_<username>.log | `input start flag %x cmd %s` | - |
| 客户端版本协商 | server-sdx | sdx_<username>.log | `input client ready ver %d server ver %d` / `input ipc send ServerOk` | - |
| 键鼠 IPC 转发 | server-sdx | sdx_<username>.log | （正常透传） | `input client not ready`（1 秒限速告警） |
| 显示器映射 | server-sdx | sdx_<username>.log | `recv monitor update dis id %u mon id %u` | - |
| 光标位置反馈 | server-sdx | sdx_<username>.log | `RecvSyncPos` → `prov->SyncPos` | - |
| LED 状态同步 | server-sdx | sdx_<username>.log | `RecvLedState` → `prov->ResponseLed(led)` | - |
| 进程失败上限 | server-sdx | sdx_<username>.log | - | `input client init too much %d max %d report error` |
| 会话状态切换 | server-sdx | sdx_<username>.log | `MainServer::SetSessionReady session_id: %u` → `xinput_->SetSessionReady` | - |

**异常/降级场景**

- **xinput IPC 未就绪**：`!HavePrepareBit(epbIpcReady)` 时键鼠事件被丢弃，每秒限速打印 `input client not ready` 告警，避免日志风暴。
- **xinput 进程崩溃**：`GetFailCnt() > uProcessFailedMaxCnt` 上报 `RepotrFatalError`，客户端断开输入通道。
- **DriverInput 失败回退 ApiInput**：sdxinput 优先通过内核驱动 `DeviceIoControl` 注入（绕过会话隔离），驱动不可用时回退 `SendInput()` API；SBC 模式下注入目标为 RDS OS Session（`rds_session_id_`），与 pc 的 `eSessionIdActiveConsole` 不同。
- **显示器热插拔**：`MainServer::OnServerEvent::evDispalyMonitorUpdate` 触发 `input_server->MonitorChange(dis_id, mon_id)`，同步显示器与 input 坐标映射。
- **客户端断开**：`InputServer::OnDisconnect` 调用 `ResetKbdState()` 重置按键状态并 `cons_->SetProvider(nullptr)`，避免按键卡死。

#### 3.1.11 链路 11：音频采集与传输（sdxsound.exe：WASAPI 采集 + sdxendp 虚拟端点）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| sdxsound 启动 | server-sdx | sdx_<username>.log | `sound start id %u type %d`（type=1 SBC） | - |
| playback consumer 连接 | server-sdx | sdx_<username>.log | `playback consumer connect` / `sound start flag %x cmd %s` | - |
| record provider 连接 | server-sdx | sdx_<username>.log | `record provider connect` | - |
| RecordSample IPC | server-sdx | sdx_<username>.log | （sctRecordData head + AudioFrameData） | `unexpect data is null` |
| RecordMode 切换 | server-sdx | sdx_<username>.log | `sctRecordMode` | - |
| 编码参数更新 | server-sdx | sdx_<username>.log | - | `not allow sound remove config` |
| consumer 断开重置 | server-sdx | sdx_<username>.log | `playback consumer disconnect` + `ResetFailCnt` | - |
| 会话状态切换 | server-sdx | sdx_<username>.log | `MainServer::SetSessionReady session_id: %u` → `sound_->SetSessionReady` | - |

**异常/降级场景**

- **音频被策略禁用**：`UpdateConfig` 中 `!enc_param_.enable_audio` 时 `RemovePrepareBit(epbsConfig)`，触发 xsound 进程停止，不再采集 / 播放，节省资源。
- **SBC 模式音频后端**：sbc2 在 RDS 场景下走 sdxendp（RDS 虚拟音频端点）与 Windows 音频引擎集成；pc 纳管物理 pc 直接走 WASAPI（Core Audio），不依赖 sdxendp。
- **RecordSample 数据为空**：`if (!data) XERR("unexpect data is null")`，常见于音频采集初始化失败。
- **会话状态切换**：用户登录 / 注销 / 断连时 `SetSessionLogon` 等会重置 sound 状态，确保音频路由到正确 RDS 会话。

#### 3.1.12 链路 12：音频录音回传（audin 通道，注入到 sdxendp）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| dvc 通道创建 | server-sdx | sdx_<username>.log | `recv client create response, channel id:%u`（audin） | `client channel open fail,id:%u` |
| dvc 数据接收 | server-sdx | sdx_<username>.log | `XINFO("recv client create response, channel id:%u")` | `invalid dvc data %x %u` |
| 注入 sdxendp | server-sdx | sdx_<username>.log | （xsound 通过 FastIPC 接收后注入 sdxendp） | `consumer not ready` |

**异常/降级场景**

- **audin 通道未创建**：`client channel open fail` —— 客户端麦克风回传不可用；常见于客户端未启用麦克风重定向。
- **sdxendp 未就绪**：RDS 会话下 sdxendp 虚拟端点未注册，应用进程无法采集到客户端麦克风数据；需检查 sdxendp 驱动加载状态。
- **pc 不走 sdxendp**：pc 纳管物理 pc 直接走 WASAPI 麦克风采集，不依赖 audin 通道回传。

#### 3.1.13 链路 13：剪贴板同步（clip 通道）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| agent_data 接收 | server-sdx | sdx_<username>.log | `HandleMsgAgentData` | `agent head size illegal actual %u need %u` |
| dvc 通道创建 | server-sdx | sdx_<username>.log | `recv client create response, channel id:%u`（clip） | `client channel open fail,id:%u` |
| 通道数据转发 | server-sdx | sdx_<username>.log | （XdvcManagerServer::OnDvcData 转发） | `invalid dvc data %x %u` |

**异常/降级场景**

- **clip dvc 通道未创建**：`client channel open fail` —— 剪贴板同步失效；常见于客户端未启用剪贴板重定向。
- **agent_data 包头非法**：`agent head size illegal` 直接 `Stop()` 会话。
- **大数据剪贴板**：超过 dvc 通道分片缓存上限 `unexpect fragment data is invalid, close channel cache %u now size %u max size %u`，部分格式丢失。
- **格式不支持**：服务端/客户端格式协商失败 → 自动降级为 CF_TEXT 或丢弃。

#### 3.1.14 链路 14：USB 重定向（usbredir，注入到 OS Session）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 多实例创建 | server-sdx | sdx_<username>.log | （`max_id = XHOSTCONF_UINT(uUsbMaxCnt)`） | - |
| 通道连接 | server-sdx | sdx_<username>.log | （`UsbRedirServer::OnLinkDone`） | - |
| 数据转发 | server-sdx | sdx_<username>.log | （xhelp IPC 透传） | `chan (id:%u) not found` |

**异常/降级场景**

- **USB 设备数超限**：超过 `uUsbMaxCnt` 个 USB 设备会被丢弃，需调整 `XHOSTCONF_UINT(uUsbMaxCnt)` 配置。
- **SBC 模式注入目标**：usbredir 设备注入到 RDS OS Session，仅当前会话用户可访问；与 pc 的控制台会话不同。
- **usbredir 通道未创建**：`chan (id:%u) not found` —— 客户端 USB 设备数据被丢弃。

#### 3.1.15 链路 15：虚拟打印（printer 通道，注入到 OS Session 打印机）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| printer dvc 通道创建 | server-sdx | sdx_<username>.log | `recv client create response, channel id:%u`（printer） | `client channel open fail,id:%u` |
| 客户端打印机同步 | server-sdx | app_agent.log | （SfRemoteAppAgent 接收打印机列表） | `GetClientPrinter Settings` 失败 |
| 端口监视器 | server-sdx | app_printconv.log | （LocalOpenPort / OpenPrinter 成功） | `OpenPrinter Fail,Code=%ld` / `InitPrintConvert failed` |
| 转换器 | server-sdx | app_printconv.log | （InitPrintConvert 成功） | `InitPrintConvert failed` |

**异常/降级场景**

- **printer dvc 通道未创建**：`client channel open fail` —— 虚拟打印完全失效；常见于客户端未启用打印重定向。
- **OpenPrinter 失败**：`OpenPrinter Fail,Code=%ld` —— 客户端打印机名未通过虚拟通道同步上来，portmon 无法找到目标打印机；打印任务被 `SetJob(JOB_CONTROL_DELETE)` 删除。
- **InitPrintConvert 失败**：`InitPrintConvert failed` —— 转换器进程拉起失败，打印任务被删除。
- **SBC 模式注入目标**：虚拟打印机注入到 RDS OS Session，仅当前会话用户可见；与 pc 的控制台会话不同。

#### 3.1.16 链路 16：磁盘映射（drv 通道，注入到 OS Session）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| drv dvc 通道创建 | server-sdx | sdx_<username>.log | `recv client create response, channel id:%u`（drv） | `client channel open fail,id:%u` |
| DiskMgrThread 启动 | server-sdx | app_agent.log | `Start disk mannager thread successful.` | `Failed to CreateEvent, error code = %u` / `Failed to start disk mannager thread.` |
| 磁盘查找 | server-sdx | app_agent.log | `vdi disk id:%u` | `[disk]not find person disk` |
| 在线/初始化 | server-sdx | app_agent.log | `OnlineDisk` / `uTryCount = %d` | - |
| 挂载点 | server-sdx | app_agent.log | `has mount point, i = %d` | - |
| 扩容 | server-sdx | app_agent.log | `ExtendDisk` | `extend disk failed %d` / `disable fs redirect failed %d` |
| 磁盘策略 | server-sdx | app_agent.log | `call SetDiskOnlinePolicy` / `begin SetVMDiskOnlineAllPolicy` / `end SetVMDiskOnlineAllPolicy` | - |

**异常/降级场景**

- **个人盘找不到**：`[disk]not find person disk` —— DiskMgrThread 退出磁盘处理；可能是磁盘序列号 `VDI_DISK_SERIALA` 未匹配，或客户端未映射盘。
- **扩容失败**：`extend disk failed %d` —— 客户端磁盘容量扩展未生效，用户只能用原始大小。
- **fs redirect 失败**：`disable fs redirect failed %d` —— 32 位应用在 WOW64 下文件系统重定向未关闭，可能写入到错误路径。
- **drv dvc 通道未创建**：`client channel open fail` —— 客户端磁盘映射完全不可用。
- **SBC 模式挂载目标**：磁盘卷挂载到 RDS OS Session，仅当前会话用户可见；与 pc 的控制台会话不同。

#### 3.1.17 链路 17：会话断线重连（sdx-net SDT 重连）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 设置重连超时 | server-sdx | sdx_<username>.log | `cap dword keepalive sec: %u` / `SDXN_INFO "failure_recovery_timeout: %u (s)"` | - |
| 设置链路切换阈值 | server-sdx | sdx_<username>.log | `cap dword rtt low us: %u, rtt high us: %u` | - |
| 流触发 fail | server-sdx | sdx_<username>.log | `trigger stream fail` | - |
| 流触发 fail now | server-sdx | sdx_<username>.log | `trigger stream fail now` | - |
| 重连超时 | server-sdx | sdx_<username>.log | - | `stream reconnect timeout` / `SDXN_SUBSTREAM_FAILED_RECONNECT_TIMEOUT` |
| 控制流失败联动 | server-sdx | sdx_<username>.log | （trigger_all_data_stream_reconnect） | - |
| 子通道 stop 事件 | server-sdx | sdx_<username>.log | `%s stoped life id %" PRIu64 " reset all server` | `%s expire stoped event donothing`（life_id 不匹配） |
| StopAll + StartAll | server-sdx | sdx_<username>.log | `stop all servers` / `start all servers` | `start %s failed` |
| OnDisconnect 通知 IPC | server-sdx | sdx_<username>.log | `xhelp client disconnect` / `eTerminalDisconnect` 广播 | - |

**异常/降级场景**

- **重连超时时间可配**：`SPICE_CAP_DWORD_KEEPALIVE_SEC` 客户端能力位优先，其次 `uSdxnFailureRecoveryTimeoutSec` 配置覆盖；超时后 stream 进入 fail_now，上层 xhost 收到 evStop 后 `StopAll + StartAll` 重建所有子通道。
- **life_id 校验**：`OnServerEvent::evStop` 中 `param->param3 != ctx->life_id` 时打印 `expire stoped event donothing` 忽略，避免过期 stop 事件误触发重启。
- **控制流失败联动数据流**：TCP 控制流断开触发 `on_stream_failed`，控制流标记重连时通过 `trigger_all_data_stream_reconnect` 让所有数据流也进入重连态。
- **客户端主动断开 vs 网络异常**：客户端正常退出走 `fail_now`（不重连）；网络异常走 `fail`（可重连）。
- **SDT/TCP 切换**：`SdxNetLinkSwitchCfg` 的 `rtt_thre_low` / `rtt_thre_high` 控制 TCP 与 SDT(UDP 可靠传输) 切换阈值，RTT 超过 high 阈值且流量超过 `switch_to_sdt_traffic_thre_rate` 时切换到 SDT。
- **重连失败最终降级**：达到 `m_reconn_timeout` 后 `SDXN_SUBSTREAM_FAILED_RECONNECT_TIMEOUT`，上层 `StopAll + StartAll` 仍无法恢复则 xhost 退出，由 xsessionmgr 监控后重新拉起 sdxhost。
- **SBC 模式 ticket 兼容重连**：`proto_type=1` 使用固定规则生成 ticket（`user_name + unique_id` 反转截断），客户端重连不再次请求 ticket。

#### 3.1.18 链路 18：会话登出与清理（xsessionmgr 通知 sdxhost 关闭，sfupm 回写 UPM）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 客户端断开 | server-sdx | sdx_<username>.log | `MainServer::SetSessionClosed session_id: %u` / `SendMsgSessionClosed` | - |
| xhelp IPC 通知 | server-sdx | sdx_<username>.log | `xhelp client disconnect` / `eTerminalDisconnect` 广播 | - |
| xos_session 客户端断开 | server-sdx | sdx_<username>.log | `RemovePrepareBit before/after: client ready:%u, user ready:%u, rds ready:%u` | - |
| SBC 会话注销 | server-sdx | sdx_<username>.log | `P2pMsgRespSbcSessionLogout, session_id: %d` | - |
| RDS CloseSession 响应 | server-sdx | sdx_<username>.log | `rds response msg: CloseSessionDone` / `XOsSessionServer session closed:%d` | `OnMsgCloseSessionDone: invalid msg data` |
| 通知 xagent 注销 | server-sdx | sdx_<username>.log | `Enter P2pMsgRespUserLogoff, session_id: %d` / `SendP2PMsg P2PMSG_USER_LOGOFF` | `SendP2PMsg failed: %d` |
| xsessionmgr 清理 | server-sdx | sessionmgr.log | （KillXhostByXhostId 枚举清理） | `open %s(pid:%u) failed` |
| UPM 用户登出处理 | server-sdx | upm_<username>.log | `_OnUserLogOff` | `_OnUserLogOff failed, SessionId: %u, hr: 0x%x` |
| UPM DataWriteBack 停止 | server-sdx | upm_<username>.log | `profileDaemonWork Stop` / `StopTimer` / `StopMonitor` / `StopCommitTask` | `StopTimer CancelWaitableTimer failed` |
| UPM 提交剩余数据 | server-sdx | upm_<username>.log | （CommitTask 提交剩余文件） | `CommitTask failed` |

**异常/降级场景**

- **客户端异常断开未走 CloseSession**：xhost `OnDisconnect` 仅做 `ClientDisconnect`（移除 epbcOsSessClient），不主动关闭 OS Session；客户端需通过 P2PMSG_LOGOFF_SESSION 显式注销，否则 OS Session 残留。
- **RDS CloseSession 失败**：`OnMsgCloseSessionDone: invalid msg data` —— 会话未正确关闭，xsessionmgr 通过 `KillXhostByXhostId` 强制清理 sdxhost 进程。
- **xsessionmgr 清理失败**：`open %s(pid:%u) failed` —— 旧 sdxhost 进程残留，下次连接单实例检查失败 `only support one instance`。
- **UPM 回写失败**：`_OnUserLogOff failed` —— 用户配置未回写到用户存储，下次登录拉到旧配置；`CommitTask failed` —— 部分文件未提交，增量同步会补传。
- **UPM 定时器取消失败**：`StopTimer CancelWaitableTimer failed` —— 定时器可能再次触发，但进程退出后会自动回收。
- **pc 不走 UPM 回写**：pc 纳管（proto_type=0）不引入 sfupm，物理 pc 用户配置由本地管理，无登出回写流程。

#### 3.1.19 常见问题 → 目标日志快速定位表

| 问题现象 | 链路 | 关键日志/关键字 | 日志文件 |
|---|---|---|---|
| gRPC 断开重连 | 链路 1 | `grpc ServerRequestStream() Finish err` / `UNAVAILABLE errcode(14)` | app_agent.log |
| xagent 与 vdc 长时间断连 | 链路 1 | 无法接收 vdc 下发请求，sdxhost 不拉起 | app_agent.log |
| SfRemoteAppAgent 单实例冲突 | 链路 2 | `other instance is exist, exit` | app_agent.log |
| AD 域加入失败 | 链路 2 | `JoinDomain failed: %lu` | app_agent.log |
| VMInfoManager 初始化失败 | 链路 2 | `Requestserver init failed. result = %u` | app_agent.log |
| proto_type 错误 | 链路 3 | `proto_type error.` / `invalid xhost id.` / `invalid port.` | sessionmgr.log |
| sdxhost 单实例冲突 | 链路 3 | `only support one instance`（退出码 2） | sdx_<username>.log |
| sdxhost 端口冲突 | 链路 3 | 8800-8809 全占用则监听失败 | sdx_<username>.log |
| RecoverConnect 部分失败 | 链路 3 | `ConnectXRemoteShellP2p failed` / `ConnectShellP2pService failed` | sessionmgr.log |
| sdxn 初始化失败 | 链路 3 | `sdxn init failed` / `sdx-net inst invalid` | sdx_<username>.log |
| proto_type=1 ticket 生成规则 | 链路 3 | `user_name + unique_id` 反转截断 | sdx_<username>.log |
| client 中途断开 | 链路 4 | `MainServer::OnDisconnect` 通知 `eTerminalDisconnect` | sdx_<username>.log |
| agent_data 包头非法 | 链路 4/13 | `agent head size illegal actual %u need %u` | sdx_<username>.log |
| mouse_mode 非 CLIENT | 链路 4 | `HandleMsgMouseModeRequest` 检测 mode != SPICE_MOUSE_MODE_CLIENT 时 Stop | sdx_<username>.log |
| dvc 通道头损坏 | 链路 5 | `channel header is corrupted` | sdx_<username>.log |
| 客户端 dvc 创建失败 | 链路 5 | `client channel open fail,id:%u` | sdx_<username>.log |
| xhelp IPC 服务监听失败 | 链路 5 | `start listen %s fail r %d` | sdx_<username>.log |
| 音频被策略禁用 | 链路 5/11 | `RemovePrepareBit(epbsConfig)` / `not allow sound remove config` | sdx_<username>.log |
| 三就绪位不齐全 | 链路 6 | `prepare_flag_ != kOpenOsSessReady` | sdx_<username>.log |
| rds IPC 连接失败 | 链路 6 | `start rds ipc client failed %s r %d` | sdx_<username>.log |
| OpenSession 响应失败 | 链路 6 | `rds open session failed` | sdx_<username>.log |
| 不支持 proto_type | 链路 6 | `donot support host_type:%d` | sdx_<username>.log |
| Base64 解码失败 | 链路 6 | `Base64_Decode failed, name: %s` | sdx_<username>.log |
| rds 断开重连 | 链路 6 | `XrdsClient disconnect id:%d, reason:%d` | sdx_<username>.log |
| xRemoteAppInit 退出 STATUS_DLL_INIT_FAILED | 链路 7 | `Session env not ready try again` | sdx_<username>.log |
| xShell 单实例冲突 | 链路 7 | `xShell is already running...` | xshell.log |
| XdeskHelpClient 初始化失败 | 链路 7 | `XdeskHelpClient initialize failed` | xshell.log |
| xsessionmgr P2P 连接失败 | 链路 7 | `ConnectXRemoteShellP2p failed` / `ConnectShellP2pService failed` | sessionmgr.log |
| pc 不走远程应用拉起 | 链路 7 | proto_type==eptSBC 才 StartRdsAppInit | sdx_<username>.log |
| UPM 首次漫游标记已存在 | 链路 8 | `ExistFirstRoamingSuccessMarkFile, don't need migrate` | upm_<username>.log |
| UPM 首次上传失败 | 链路 8 | `SetFirstRoamingSuccessMarkFile failed` / `_RoamingLocalProfileToUserStore failed` | upm_<username>.log |
| UPM 目录监控启动失败 | 链路 8 | `m_pMonDirChange->StartMoniter failed` | upm_<username>.log |
| UPM 定时器创建失败 | 链路 8 | `CreateWaitableTimer failed` / `SetWaitableTimer failed` | upm_<username>.log |
| UPM bAutoWriteBack 未启用 | 链路 8 | 仅 bWriteBackOnlyWhenSessionLock 时触发 | upm_<username>.log |
| UPM bLogonTime 为假 | 链路 8 | `not LogonTime, not process` | upm_<username>.log |
| pc 不支持 UPM | 链路 8 | proto_type=0 不引入 sfupm | upm_<username>.log |
| 抓图模式自动降级 | 链路 9 | DXGI → DOD → IDD → DMD → NvGRID | sdx_<username>.log |
| xcapture 进程崩溃 / 版本不匹配 | 链路 9 | `mismatch capture client version` / `RepotrFatalError` | sdx_<username>.log |
| consumer 未就绪丢帧 | 链路 9 | `consumer not ready id %u` | sdx_<username>.log |
| SBC 区域裁剪 | 链路 9 | `create stream id:%u, monid %u rect:(%d,%d,%d,%d)` | sdx_<username>.log |
| 会话登录后重启 capture | 链路 9 | `SetSessionLogon` 触发 SendStopInternal + SendStartInternal | sdx_<username>.log |
| mix264 双流 | 链路 9 | `SPICE_DISPLAY_CAP_MIX264_OPT` / `MIX264_2_0` / `MIX264_DIRTY_OPT` | sdx_<username>.log |
| 8K 分辨率 | 链路 9 | `DISPLAY_RESOLUTION_FLAG_8K` 能力位 | sdx_<username>.log |
| xinput IPC 未就绪 | 链路 10 | `input client not ready`（1 秒限速告警） | sdx_<username>.log |
| xinput 进程崩溃 | 链路 10 | `input client init too much %d max %d report error` | sdx_<username>.log |
| DriverInput 失败回退 ApiInput | 链路 10 | 内核驱动不可用时回退 SendInput() | sdx_<username>.log |
| 显示器热插拔 | 链路 10 | `evDispalyMonitorUpdate` 触发 MonitorChange | sdx_<username>.log |
| 客户端断开按键重置 | 链路 10 | `InputServer::OnDisconnect` 调用 ResetKbdState | sdx_<username>.log |
| SBC 模式音频后端 | 链路 11 | RDS 场景走 sdxendp vs pc 走 WASAPI | sdx_<username>.log |
| RecordSample 数据为空 | 链路 11 | `unexpect data is null` | sdx_<username>.log |
| 会话状态切换 | 链路 11 | SetSessionLogon 重置 sound 状态 | sdx_<username>.log |
| audin 通道未创建 | 链路 12 | `client channel open fail`（audin） | sdx_<username>.log |
| sdxendp 未就绪 | 链路 12 | RDS 会话下 sdxendp 虚拟端点未注册 | sdx_<username>.log |
| pc 不走 sdxendp | 链路 12 | pc 直接走 WASAPI 麦克风采集 | sdx_<username>.log |
| clip dvc 通道未创建 | 链路 13 | `client channel open fail`（clip） | sdx_<username>.log |
| 大数据剪贴板 | 链路 13 | `unexpect fragment data is invalid, close channel cache %u now size %u max size %u` | sdx_<username>.log |
| 格式不支持降级 | 链路 13 | 自动降级为 CF_TEXT 或丢弃 | sdx_<username>.log |
| USB 设备数超限 | 链路 14 | 超过 uUsbMaxCnt 个 USB 设备会被丢弃 | sdx_<username>.log |
| usbredir 通道未创建 | 链路 14 | `chan (id:%u) not found` | sdx_<username>.log |
| printer dvc 通道未创建 | 链路 15 | `client channel open fail`（printer） | sdx_<username>.log |
| OpenPrinter 失败 | 链路 15 | `OpenPrinter Fail,Code=%ld` | app_printconv.log |
| InitPrintConvert 失败 | 链路 15 | `InitPrintConvert failed` | app_printconv.log |
| 个人盘找不到 | 链路 16 | `[disk]not find person disk` | app_agent.log |
| 磁盘扩容失败 | 链路 16 | `extend disk failed %d` | app_agent.log |
| fs redirect 失败 | 链路 16 | `disable fs redirect failed %d` | app_agent.log |
| drv dvc 通道未创建 | 链路 16 | `client channel open fail`（drv） | sdx_<username>.log |
| 重连超时时间可配 | 链路 17 | `SPICE_CAP_DWORD_KEEPALIVE_SEC` / `uSdxnFailureRecoveryTimeoutSec` | sdx_<username>.log |
| life_id 校验忽略过期事件 | 链路 17 | `expire stoped event donothing` | sdx_<username>.log |
| 控制流失败联动数据流 | 链路 17 | `trigger_all_data_stream_reconnect` | sdx_<username>.log |
| 客户端主动断开 vs 网络异常 | 链路 17 | fail_now（不重连） vs fail（可重连） | sdx_<username>.log |
| SDT/TCP 切换 | 链路 17 | `rtt_thre_low` / `rtt_thre_high` / `switch_to_sdt_traffic_thre_rate` | sdx_<username>.log |
| 重连失败最终降级 | 链路 17 | `SDXN_SUBSTREAM_FAILED_RECONNECT_TIMEOUT` | sdx_<username>.log |
| 客户端异常断开未走 CloseSession | 链路 18 | xhost OnDisconnect 不主动关闭 OS Session | sdx_<username>.log |
| RDS CloseSession 失败 | 链路 18 | `OnMsgCloseSessionDone: invalid msg data` | sdx_<username>.log |
| xsessionmgr 清理失败 | 链路 18 | `open %s(pid:%u) failed` | sessionmgr.log |
| UPM 回写失败 | 链路 18 | `_OnUserLogOff failed` / `CommitTask failed` | upm_<username>.log |
| UPM 定时器取消失败 | 链路 18 | `StopTimer CancelWaitableTimer failed` | upm_<username>.log |
| pc 不走 UPM 回写 | 链路 18 | proto_type=0 不引入 sfupm | upm_<username>.log |

## 4. 错误日志白名单

| 错误关键字/错误码 | 出现日志 | 原因说明 | 是否可忽略 |
|---|---|---|---|
| `have already new session[%d], ignore it[%d]` | xCapture 日志（`xTitanGPU/xtitangpu.cpp`） | 已有新会话，旧会话事件被忽略 | 是 |
| `capture is inactive timeout 15s` | xCapture 日志（`xcapture.cpp`） | 15s 无新帧的超时提示，恢复出图后消失 | 视场景 |
| `LOG_WARN Invalid frame type(%u)` | sdx-disp 日志（`D3d9Render.cpp`） | 未知帧类型被跳过 | 是 |

## 5. 分析工具（可选）

sbc2 远程应用暂无独立分析工具，按本知识库 §3 关键日志 + §4 白名单人工分析即可。
