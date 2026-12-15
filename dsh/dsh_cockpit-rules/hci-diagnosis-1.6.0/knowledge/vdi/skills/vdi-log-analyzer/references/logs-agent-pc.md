# pc工作站 日志知识库

> 本文档由平台架构文档 `references/agent-platform-pc.md` 的"日志文件"章节抽取并补充而成；
> §3.1 业务链路关键节点日志依据 `references/server-pc-业务流程.md`（VDI5.9.6R1，源码核对）整合。
> 用途：指导 LLM 在排障时按本端类型分析问题相关日志。

> **重要事实**：pc 工作站基于 sdx 协议（spice 衍生，proto_type=0 eptDesktop / proto_type=2 eptSharedDesktop），目标为物理 pc（windows 10/11 工作站），自 VDI5.9.6 版本开始支持。**与 sbc2 / server-sdx 的关键差异**：不支持 UPM（无 sfupm 进程）；proto_type=0 下 xhost 不创建 XOsSessionServer，不走 RDS/xRemoteAppInit/xShell/xStarter，物理 pc 已有本地登录用户，xhost 仅通过 P2P 拉取 `WinUserInfo` 后由 `capture_->SetSessionReady(eSessionIdActiveConsole)` 直接激活控制台会话。仅在 proto_type=2（SharedDesktop）下才启用 XOsSessionServer，但仍不走 UPM。
> **TAG 约定**：日志通过 `xutil` 日志系统输出，主要 TAG 包括 `XINFO/XERR/XSINFO`（xagent/sdxhost/sdxcapture/sdxinput/sdxsound/sdx-net）、`LOG_INFO/LOG_ERROR`（SfRemoteAppAgent）、`WLOG_INFO/WLOG_ERROR`（xsessionmgr）、`SDXN_INFO/SDXN_WARN/SDXN_ERR`（sdx-net）；xcapture/sdxinput/sdxsound 无独立日志文件，统一经 xutil 输出到 sdxhost 日志（`sdx_<username>.log`）或 syslog。

## 1. 日志目录结构

pc 工作站与 sbc2 远程应用共用 SDX 平台 Agent，日志位于 `sflogs\xdesk\` 目录，对应 Agent 安装目录 `C:\ProgramData\SBCSFLogs\` 的用户日志子集。数据来源：agent-platform-pc.md §日志目录结构（与 sbc2 远程应用同源）。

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

> 依据 `references/server-pc-业务流程.md`（VDI5.9.6R1，7 条核心业务链路）整理。pc 纳管基于 sdx（spice 衍生）协议，默认 `proto_type=0`（eptDesktop），物理 pc 已有本地登录用户，xhost 直接激活控制台会话，不走 RDS / xRemoteAppInit / UPM 链路；仅在 `proto_type=2`（SharedDesktop）下启用 XOsSessionServer。
>
> **资源侧进程与日志文件**：
> - `xagent.exe`（SYSTEM 账户，与 vdc gRPC `WorkstationAgentService` 8871 通信）→ `app_agent.log`（`xdesk\<username>\`）
> - `SfRemoteAppAgent.exe`（用户会话代理）→ `app_agent.log`（与 xagent 共用，按内容区分）
> - `xsessionmgr.exe`（会话管理，拉起 sdxhost）→ `sessionmgr.log`
> - `sdxhost.exe`（sdx 协议主机，监听 8800-8809）→ `sdx_<username>.log`（`xdesk\SYSTEM\`）
> - `sdxcapture.exe` / `sdxinput.exe` / `sdxsound.exe` → 无独立日志，经 xutil 输出到 sdxhost 日志
> - `sdx-net`（网络栈 TCP/SDT）→ 集成到 sdxhost 日志，TAG `SDXN_INFO/SDXN_WARN/SDXN_ERR`
>
> **FastIPC 通道**：`capturechannel{id}`（xcap↔xhost）、`inputchannel{id}`（xinput↔xhost）、`soundchannel{id}`（xsound↔xhost）。
>
> **抓图模式优先级**：DXGI Desktop Duplication（默认，GPU 加速）→ DOD（xTitanGPU，vGPU 场景）→ IDD（xDeskIdd）→ DMD（xDeskUdd + xDeskVideoMiniport，RDS 镜像驱动）→ NvGRID。

#### 3.1.1 链路 1：会话连接（client → vdc proxy → xhost 握手）

> client 调用 `RequestConnect(pc_id)` → vdc `WorkstationAgentService` gRPC 8871 → xagent 接收 `BodyWorkstationConnInfo` → `GetWorkstationConnectInfo` IPC 获取 spice_ip/spice_port/safe_pwd → xsessionmgr 拉起 `sdxhost.exe --id=N --port=8800 --proto_type=0 --user_name=<user>` → sdxn TCP listen 0.0.0.0:8800-8809 → client sdxn TCP connect + spice LinkMesg 握手 → `SPICE_MSG_MAIN_INIT`（agent_tokens=10, mouse_mode=CLIENT）→ `SPICE_MSGC_MAIN_ATTACH_CHANNELS` 回 display/inputs/cursor/playback/record/usbredir 子通道列表 → P2P `P2PMSG_GET_USER_INFO` / `SetUserInfo` 拉取 WinUserInfo → 各子通道 `OnLinkDone`。

| 节点 | 端 | 日志文件 | 成功日志 / 关键字 | 失败日志 / 备注 |
| ------ | ---- | --------- | ------------------ | ------------------ |
| 1 | xagent | `app_agent.log` | `vdc request workstation conn info...` | `grpc ServerRequestStream() Finish err` / `UNAVAILABLE errcode(14)` |
| 2 | xagent | `app_agent.log` | `GetWorkstationConnectInfo` 返回 spice_ip/spice_port/safe_pwd | - |
| 3 | xsmgr | `sessionmgr.log` | `app = L"sdx\\sdxhost.exe"` + `--id= --port= --proto_type= --user_name=` | - |
| 4 | xhost | `sdx_<username>.log` | `XHost started id %u, user_name %s, port %u, proto_type %d` | `only support one instance`（单实例失败退出码 2） |
| 5 | xhost | `sdx_<username>.log` | `prepare success, enter loop now` | `sdxn init failed` |
| 6 | xhost | `sdx_<username>.log` | `SDX_LOGIN_SDXHOST_CLIENT_CONNECT` | - |
| 7 | xhost | `sdx_<username>.log` | `send msg init to client` + `cap dword keepalive sec: %u` | - |
| 8 | xhost | `sdx_<username>.log` | `SendMsgChannelLists` | - |
| 9 | xhost | `sdx_<username>.log` | `start xos_session success`（仅 proto_type=2/1） | proto_type=0 不创建 XOsSessionServer |
| 10 | xhost | `sdx_<username>.log` | `P2pMsgCallback, msg_type: %d` + `SetUserInfo ok, user: %s` | - |

异常降级：xagent gRPC 断开进入 `WaitForConnected` 随机延时 1-15 秒重试（`ServerRequestStream` `time_out_max=15`）；sdxhost 单实例冲突 xsessionmgr 通过 `KillXhostByXhostId` 枚举 `sdxhost.exe` 命令行清理旧实例（`session_monitor_multi.cpp`）；sdxhost 端口冲突默认 8800 起递增 10 次到 8809 全部占用则监听失败；proto_type=2 XOsSessionServer 启动失败 `prepare_flag_ != kOpenOsSessReady` 无法触发 `DoOpenOsSession`；client 中途断开 `MainServer::OnDisconnect` 通知所有 xhelp IPC 客户端 `eTerminalDisconnect` 并 `ClientDisconnect` 通知 XOsSessionServer 移除 `epbcOsSessClient` 准备位。

#### 3.1.2 链路 2：startapp 消息处理（拉起 pc 上的应用 / 桌面）

> client 发送 `SPICE_MSGC_MAIN_AGENT_DATA`（`VD_AGENT_APPLICATION_LAUNCH`）→ xhost `HandleMsgAgentData` 处理。
> **proto_type=0 (eptDesktop) 关键差异**：xhost 不创建 XOsSessionServer，不拉起 xRemoteAppInit，物理 pc 桌面/应用由本地用户直接使用，客户端 ATTACH 后 `capture_->SetSessionReady(eSessionIdActiveConsole)` 立即激活控制台会话。
> **eptSBC/eptSharedDesktop**：走 xrds RDS（`xDeskProvider` COM → `StartRdsAppInit` → `xRemoteAppInit.exe` → 注入 `xRemoteAppHook` → `xShell/xStarter`）。

| 节点 | 端 | 日志文件 | 成功日志 / 关键字 | 失败日志 / 备注 |
| ------ | ---- | --------- | ------------------ | ------------------ |
| 1 | xhost | `sdx_<username>.log` | `HandleMsgAgentData` + `SendMsgAgentToken` 回 token | `msg->Head().size < sizeof(VDAgentMessage)` 失败直接 `Stop()` |
| 2 | xhost | `sdx_<username>.log` | `proto_type == eptDesktop` → `capture_->SetSessionReady(eSessionIdActiveConsole)` | - |
| 3 | xhost | `sdx_<username>.log` | `OnRdsMsgOpenSessionDone` → `StartRdsAppInit(rsp->session_id)` + `%s start it` | `if (!rsp->success) XERR("rds open session failed")`（仅 SBC/SharedDesktop） |
| 4 | xrds | `app_init64.log` / `app_init32.log` | xRemoteAppInit 启动 | 退出码 `STATUS_DLL_INIT_FAILED` 延迟 100ms 重试 |
| 5 | sfragnt | `app_agent.log` | `StartApp(APP_NAME_XAPPVMINFOW)` | - |

异常降级：pc 纳管 proto_type=0 默认不走 RDS/xRemoteAppInit（物理 pc 已登录用户）；eptSBC/eptSharedDesktop OpenSession 失败 xhost 不回调 `SetSessionReady` 子通道无法启动；xRemoteAppInit `STATUS_DLL_INIT_FAILED` 会话环境未就绪 xhost 100ms 后自动重试（上限由 `ProcessHelp` 控制）；client 发送非 VD_AGENT 协议消息直接 `Stop()` 当前会话。

#### 3.1.3 链路 3：画面处理（pc 桌面 → xcapture 抓图编码 → IPC → xhost 显示通道 → sdxn → 客户端）

> 物理pc桌面（DXGI / DOD / IDD / DMD 自动检测）→ xcap 抓图 + 脏矩形检测 + FQPC 策略决策（平衡/画质/帧率）+ mixenc 编码（H.264 + PLZ 双流）+ 组装 `SdxMixFrame` → FastIPC `capturechannel{id}` 共享内存（`StreamCreate/StreamData/CursorSet/CursorMove`）→ xhost `CaptureServer::OnClientMsg` → `RecvStreamData → consumer->FrameData` → `SPICE_MSG_DISPLAY_DATA` 封装 → sdxn `sdxn_push_msg_nonblock` → 客户端解码渲染（混合解码 H.264+JPEG）→ `SPICE_MSGC_DISPLAY_MIX264_DECODE_ACK` 反馈 → `CaptureServer::FeedBack(fbDecAck)`。

| 节点 | 端 | 日志文件 | 成功日志 / 关键字 | 失败日志 / 备注 |
| ------ | ---- | --------- | ------------------ | ------------------ |
| 0 | xhost | `sdx_<username>.log` | `deccaps framerate %u id 0x%x type 0x%x flag 0x%x plzthreads %u enable_slice %u enable_high_res %u` | - |
| 1 | xhost | `sdx_<username>.log` | `display consumer id %u connected add flag` + `capture start flag %x cmd %s` | - |
| 2 | xhost | `sdx_<username>.log` | `recv capture client ok version:%u server %u` | `mismatch capture client version` → `RepotrFatalError` |
| 3 | xhost | `sdx_<username>.log` | `send start to capture`（含 monitors/enc_config/dec_caps） | - |
| 4 | xhost | `sdx_<username>.log` | `create stream id:%u, monid %u rect:(%d,%d,%d,%d)` + `SDX_LOGIN_SDXHOST_SURFACE_CREATE` | - |
| 5 | xhost | `sdx_<username>.log` | `bLogTestIpcTime` 开启时统计 `ipc_inner_` + `capture_trans_` 5 秒汇总 | `consumer not ready id %u`（丢帧） |
| 6 | xhost | `sdx_<username>.log` | `SPICE_MSGC_DISPLAY_MIX264_DECODE_ACK` → `FeedBack(fbDecAck)` | - |
| 7 | xhost | `sdx_<username>.log` | `SPICE_MSGC_DISPLAY_MIX264_FORCE_IFRAME` → `FeedBack(fbIdr)` | - |
| 8 | xhost | `sdx_<username>.log` | `fbPause` 反馈给 xcap（DRAW_PAUSE/RESUME） | - |
| 9 | xhost | `sdx_<username>.log` | `RecvCursorSet` / `RecvCursorMove` | - |
| 10 | xhost | `sdx_<username>.log` | - | `capture client init too much %d max %d report error`（上限 `uProcessFailedMaxCnt`） |

异常降级：抓图模式自动降级 DXGI → DOD → IDD → DMD → NvGRID（物理 pc 默认 DXGI）；xcapture 进程崩溃 / 版本不匹配 display 通道主动断开；consumer 未就绪丢帧常见于客户端 display 通道尚未 OnLinkDone；consumer 断开重置失败计数 `NotifyConsumerDisconnect(0)` 时 `ResetFailCnt()`；会话登录后重启 capture `SetSessionLogon` 检测 `PrepareBitValue() == kStartReady` 时 `SendStopInternal + SendStartInternal`（解决 winserver2016/2019 登录界面切换）；`bLogTestIpcTime` 每 5 秒输出 IPC 耗时统计；mix264 双流服务端能力位 `SPICE_DISPLAY_CAP_MIX264_OPT` / `MIX264_2_0` / `MIX264_DIRTY_OPT`，客户端可选 H.264 或 PLZ(JPEG) 解码（PLZ 用于小图和补帧）。

#### 3.1.4 链路 4：输入事件（client → sdxn → xhost 输入通道 → xinput → 系统注入）

> client 发送 `SPICE_MSGC_INPUTS_KEY/POSITION/MOUSEWHEEL` → xhost `InputServer::OnMsg` → `PushKeyCode / MouseEvent` → `cons_->Keboard/Mouse` → `XInputServer::SetProvider(cons)` 触发 `LaunchClient` 拉起 sdxinput.exe → FastIPC `inputchannel{id}` `SetKeyboardInput / SetMouseInput` → 注入路径：DriverInput 优先（`DeviceIoControl(IOCTL_TERMSRV_KBD/MOU)` → `sdxinput.sys` → 系统），ApiInput 回退（`SendInput()` → 系统）→ `SyncPos` 光标位置 / `GetKeyboardState` LED → 反馈客户端。

| 节点 | 端 | 日志文件 | 成功日志 / 关键字 | 失败日志 / 备注 |
| ------ | ---- | --------- | ------------------ | ------------------ |
| 1 | xhost | `sdx_<username>.log` | `TRACE_KBD` / `TRACE_MOU`（配置 `bLogTraceKbdInput`/`bLogTraceMouInput` 开启时） | - |
| 2 | xhost | `sdx_<username>.log` | 处理 Pause/Break 特殊键码 | - |
| 3 | xhost | `sdx_<username>.log` | `input provider connect` + `input start flag %x cmd %s` | - |
| 4 | xhost | `sdx_<username>.log` | `input client ready ver %d server ver %d` + `input ipc send ServerOk` | - |
| 5 | xhost | `sdx_<username>.log` | - | `input client not ready`（IPC 未就绪 1 秒限速告警） |
| 6 | xhost | `sdx_<username>.log` | `recv monitor update dis id %u mon id %u` | - |
| 7 | xhost | `sdx_<username>.log` | `RecvSyncPos` → `prov->SyncPos` | - |
| 8 | xhost | `sdx_<username>.log` | `RecvLedState` → `prov->ResponseLed(led)` | - |
| 9 | xhost | `sdx_<username>.log` | - | `input client init too much %d max %d report error` |

异常降级：xinput IPC 未就绪 `!HavePrepareBit(epbIpcReady)` 时键鼠事件被丢弃每秒限速打印 `input client not ready`；xinput 进程崩溃 `GetFailCnt() > uProcessFailedMaxCnt` 上报 `RepotrFatalError` 客户端断开输入通道；DriverInput 失败回退 ApiInput（pc 纳管场景物理 pc 通常用 ApiInput 控制台会话）；显示器热插拔 `MainServer::OnServerEvent::evDispalyMonitorUpdate` 触发 `input_server->MonitorChange(dis_id, mon_id)` 同步显示器与 input 坐标映射；DPI / 旋转 xcapture 侧处理 Per-Monitor DPI 与 90/180/270 度旋转的坐标变换；客户端断开 `InputServer::OnDisconnect` 调用 `ResetKbdState()` 重置按键状态并 `cons_->SetProvider(nullptr)` 避免按键卡死。

#### 3.1.5 链路 5：音频数据流

> **播放方向**（client → pc 扬声器）：`SPICE_MSGC_PLAYBACK_DATA` → xhost `RecordServer → SoundServer` `RecordSample`（实际是 Playback）→ FastIPC `soundchannel{id}` `sctPlaybackData` → xsound CELT 解码 → WASAPI 播放（pc 纳管物理 pc 默认 WASAPI；sbc2 走 WASAPI 或 sdxendp 虚拟端点）→ 物理pc扬声器。
> **录制方向**（pc 麦克风 → client）：xsound WASAPI 采集 → CELT 编码 → FastIPC `sctRecordData` → xhost `RecordServer::RecordSample` → `SPICE_MSG_RECORD_DATA` → sdxn `sdxn_push_msg_nonblock` → 客户端解码播放。

| 节点 | 端 | 日志文件 | 成功日志 / 关键字 | 失败日志 / 备注 |
| ------ | ---- | --------- | ------------------ | ------------------ |
| 1 | xhost | `sdx_<username>.log` | `playback consumer connect` + `sound start flag %x cmd %s` | - |
| 2 | xhost | `sdx_<username>.log` | `record provider connect` | - |
| 3 | xhost | `sdx_<username>.log` | `sctRecordData` head + `AudioFrameData` | `if (!data) XERR("unexpect data is null")` |
| 4 | xhost | `sdx_<username>.log` | `sctRecordMode` | - |
| 5 | xhost | `sdx_<username>.log` | - | `not allow sound remove config`（音频禁用触发 xsound 停止） |
| 6 | xhost | `sdx_<username>.log` | `playback consumer disconnect` + `ResetFailCnt` | - |
| 7 | xhost | `sdx_<username>.log` | `MainServer::SetSessionReady session_id: %u` → `sound_->SetSessionReady` | - |

异常降级：音频被策略禁用 `UpdateConfig` 中 `!enc_param_.enable_audio` 时 `RemovePrepareBit(epbsConfig)` 触发 xsound 进程停止；pc 纳管音频后端物理 pc 直接走 WASAPI（Core Audio）不依赖 sdxendp 虚拟端点（sbc2 在 RDS 场景下走 sdxendp）；RecordSample 数据为空 `unexpect data is null` 常见于音频采集初始化失败；会话状态切换 `SetSessionLogon` 等会重置 sound 状态确保音频路由到正确会话。

#### 3.1.6 链路 6：会话重连（sdx-net 断线自动修复）

> 网络断开 → sdxn `NetCtrl::on_link_disconnected` → `handle_stream_fail_action` → `stream->mark_as_reconnecting` + `enable_reconnect_timeout_ev`（非持久化定时器 `m_reconn_timeout`）→ 等待客户端重连（`reconn_timeout` 秒）超时则 `mark_as_fail_now` → `on_stream_failed` 回调上层；客户端重连成功 → 新 TCP 链路 attach 到 stream → `on_link_connected` → `link_alive_state_change` → `call_substream_ready_cb_async` → 上层 xhost 收到 Reconnect 事件 → `MainServer::OnServerEvent::evStop`（life_id 不匹配则忽略，匹配则 `StopAll + StartAll` 重启子通道）。

| 节点 | 端 | 日志文件 | 成功日志 / 关键字 | 失败日志 / 备注 |
| ------ | ---- | --------- | ------------------ | ------------------ |
| 1 | xhost | `sdx_<username>.log` | `cap dword keepalive sec: %u` + `SDXN_INFO "failure_recovery_timeout: %u (s)"` | - |
| 2 | xhost | `sdx_<username>.log` | `cap dword rtt low us: %u, rtt high us: %u` | - |
| 3 | sdxn | `sdx_<username>.log` | `trigger stream fail` + `stream try to reconnect` | - |
| 4 | sdxn | `sdx_<username>.log` | `enable_reconnect_timeout_ev` 启动 `m_reconn_timeout` 定时器 | - |
| 5 | sdxn | `sdx_<username>.log` | - | `stream reconnect timeout` + `SDXN_SUBSTREAM_FAILED_RECONNECT_TIMEOUT` |
| 6 | sdxn | `sdx_<username>.log` | - | `trigger stream fail now`（不可重连）+ 禁用重连定时器 + `mark_as_fail_now` |
| 7 | sdxn | `sdx_<username>.log` | `is_ctrl_stream(stream)` → `trigger_all_data_stream_reconnect` | - |
| 8 | xhost | `sdx_<username>.log` | `%s stoped life id %" PRIu64 " reset all server` | `%s expire stoped event donothing`（life_id 不匹配） |
| 9 | xhost | `sdx_<username>.log` | `stop all servers` + `start all servers` | - |
| 10 | xhost | `sdx_<username>.log` | `xhelp client disconnect` + `eTerminalDisconnect` 广播 | - |

异常降级：重连超时时间可配 `SPICE_CAP_DWORD_KEEPALIVE_SEC` 客户端能力位优先其次 `uSdxnFailureRecoveryTimeoutSec` 配置覆盖，超时后 stream 进入 fail_now 上层 xhost 收到 evStop 后 `StopAll + StartAll` 重建所有子通道；life_id 校验 `param->param3 != ctx->life_id` 时打印 `expire stoped event donothing` 忽略避免过期 stop 事件误触发重启；控制流失败联动数据流 TCP 控制流断开触发 `on_stream_failed` 通过 `trigger_all_data_stream_reconnect` 让所有数据流也进入重连态；客户端主动断开走 `fail_now`（不重连）网络异常走 `fail`（可重连）；SDT/TCP 切换 `SdxNetLinkSwitchCfg` 的 `rtt_thre_low` / `rtt_thre_high` 控制 TCP 与 SDT(UDP 可靠传输) 切换阈值 RTT 超过 high 且流量超过 `switch_to_sdt_traffic_thre_rate` 时切换到 SDT；重连失败最终降级 `m_reconn_timeout` 后 `SDXN_SUBSTREAM_FAILED_RECONNECT_TIMEOUT` 上层 `StopAll + StartAll` 仍无法恢复则 xhost 退出由 xsessionmgr 监控后重新拉起 sdxhost。

#### 3.1.7 链路 7：显示驱动协作

> 物理pc显示驱动栈按场景选择：1. DXGI Desktop Duplication（默认优先，GPU 加速）→ 输出桌面帧到 shared texture → xcap 通过 DXGI API 抓取；2. xTitanGPU.sys（DOD 模式，NVIDIA vGPU 场景）→ IOCTL 通信提供分辨率设置 + 抓图接口；3. xDeskIdd.dll（IDD，GPU 加速间接显示）→ 通过共享内存传输图像；4. xDeskUdd.dll + xDeskVideoMiniport.sys（DMD，RDS 镜像驱动）→ Escape 调用与驱动通信；5. xProxyGPU.dll（间接 GPU 显示驱动，SwapChain 处理）。`xDeskBus.sys`（Windows 总线驱动）枚举管理虚拟显示设备 PDO，配合 xTitanGPU/xDeskIdd/xDeskUdd 提供显示设备节点。

| 节点 | 端 | 日志文件 | 成功日志 / 关键字 | 失败日志 / 备注 |
| ------ | ---- | --------- | ------------------ | ------------------ |
| 1 | xhost | `sdx_<username>.log` | `Platform::Instance().DisableResolutionSettings(false)`（启动先放开分辨率） | - |
| 2 | xhost | `sdx_<username>.log` | `FirewallAddMe`（加入防火墙白名单） | - |
| 3 | xhost | `sdx_<username>.log` | `Platform::Instance().PreventSleep(true)`（阻止系统休眠） | - |
| 4 | xhost | `sdx_<username>.log` | `update monitor cnt %u pre %u` | - |
| 5 | xhost | `sdx_<username>.log` | `UpdateMonResolution` | - |
| 6 | xhost | `sdx_<username>.log` | `RecvPosChange` → `consumer->PosChange` | - |
| 7 | xhost | `sdx_<username>.log` | `evDispalyMonitorUpdate` → `input_server->MonitorChange` | - |
| 8 | xhost | `sdx_<username>.log` | `SendIpcSurfaceCreate` / `SendIpcSurfaceDestroy` | - |
| 9 | xhost | `xproxygpu_<n>.log` | ProxyGPU 间接 GPU 显示驱动日志（LOCAL SERVICE 账户下按 GPU 实例编号输出） | - |
| 10 | xhost | `xDeskSbcBusLog.log` | xDeskBus 总线驱动日志 | - |

异常降级：DXGI 不可用降级（D3D11 不可用 / 被其他进程独占 / RDP 会话切换）xcapture 自动降级到 DOD(xTitanGPU IOCTL) 或 DMD(xDeskUdd 镜像驱动)；xTitanGPU 仅 vGPU 场景（物理 pc 无 NVIDIA vGPU 时不加载 DOD 模式跳过直接尝试 IDD/DMD）；xDeskIdd 共享内存传输需 xDeskBus 枚举虚拟显示设备 PDO；DMD 模式 RDS 镜像驱动主要用于 RDS 场景（sbc2）pc 纳管物理 pc 默认不走此路径；多显示器最多 2 个 `CAPTURE_MONITOR_COUNT` 限制超过 `max support mon cnt %u, cur %u` 警告并截断；分辨率最高 8K `DISPLAY_RESOLUTION_FLAG_8K (1 << 1)` 能力位客户端支持 high_res 时开启；会话登录后重启 capture 重新协商显示模式 `SetSessionLogon` 触发 `SendStopInternal + SendStartInternal` 重新检测显示模式以适配登录后桌面切换；xhost 退出时恢复分辨率设置 `DisableResolutionSettings(false)` 在启动时放开退出时由 SCOPE_EXIT 资源回收处理。

#### 3.1.8 常见问题 → 目标日志快速定位表

> 排障时先按问题现象在下表定位目标日志文件，再按 §3.1.1-§3.1.7 的关键节点日志表精确匹配 TAG / 字符串 。

| 问题现象 | 主目标日志 | 辅助日志 | 关键 TAG / 字符串 | 对应小节 |
|---------|----------|---------|-------------------|---------|
| pc 纳管连不上 / xagent gRPC 断开 | app_agent.log | sessionmgr.log | `vdc request workstation conn info` / `grpc ServerRequestStream() Finish err` / `UNAVAILABLE errcode(14)` | §3.1.1 |
| sdxhost 单实例冲突 / 重复拉起 | sdx_<username>.log | sessionmgr.log | `only support one instance` / `XHost started id %u` / `KillXhostByXhostId` | §3.1.1 |
| sdxhost 端口冲突 / 8800-8809 全占用 | sdx_<username>.log | - | `sdxn init failed` / `prepare success, enter loop now` | §3.1.1 |
| SharedDesktop XOsSessionServer 启动失败 | sdx_<username>.log | - | `start xos_session success` / `prepare_flag_ != kOpenOsSessReady` | §3.1.1, §3.1.2 |
| client 中途断开 / 通知 IPC 客户端 | sdx_<username>.log | - | `MainServer::OnDisconnect` / `eTerminalDisconnect` / `xhelp client disconnect` | §3.1.1, §3.1.6 |
| pc 纳管 proto_type=0 不走 RDS | sdx_<username>.log | - | `proto_type == eptDesktop` / `SetSessionReady(eSessionIdActiveConsole)` / 无 `StartRdsAppInit` | §3.1.2 |
| eptSBC OpenSession 失败 / 子通道无法启动 | sdx_<username>.log | app_init64.log | `rds open session failed` / `OnRdsMsgOpenSessionDone` | §3.1.2 |
| xRemoteAppInit 反复退出 / STATUS_DLL_INIT_FAILED | app_init64.log / app_init32.log | sdx_<username>.log | `STATUS_DLL_INIT_FAILED` / `StartRdsAppInit` / `%s start it` | §3.1.2 |
| 非法 VD_AGENT 消息导致会话 Stop | sdx_<username>.log | - | `HandleMsgAgentData` / `msg->Head().size < sizeof(VDAgentMessage)` / `Stop()` | §3.1.2 |
| 黑屏 / 画面花屏 / 解码失败 | sdx_<username>.log | - | `deccaps framerate` / `recv capture client ok version` / `consumer not ready id %u` | §3.1.3 |
| xcap 进程崩溃 / 版本不匹配 | sdx_<username>.log | - | `mismatch capture client version` / `capture client init too much %d max %d` / `RepotrFatalError` | §3.1.3 |
| 帧率抖动 / IPC 耗时高 | sdx_<username>.log | - | `bLogTestIpcTime` / `ipc_inner_` / `capture_trans_` | §3.1.3 |
| 客户端请求 I 帧 / DRAW_PAUSE | sdx_<username>.log | - | `SPICE_MSGC_DISPLAY_MIX264_FORCE_IFRAME` / `SPICE_MSGC_DISPLAY_MIX264_DECODE_ACK` / `fbPause` | §3.1.3 |
| 登录后桌面切换黑屏（winserver2016/2019） | sdx_<username>.log | - | `SetSessionLogon` / `SendStopInternal + SendStartInternal` / `kStartReady` | §3.1.3, §3.1.7 |
| 键盘鼠标无响应 / IPC 未就绪 | sdx_<username>.log | - | `input client not ready` / `input client init too much %d max %d` / `RepotrFatalError` | §3.1.4 |
| DriverInput 失败回退 ApiInput | sdx_<username>.log | - | `DeviceIoControl(IOCTL_TERMSRV_KBD/MOU)` / `SendInput()` | §3.1.4 |
| 显示器热插拔 / 坐标错乱 | sdx_<username>.log | - | `evDispalyMonitorUpdate` / `recv monitor update dis id %u mon id %u` / `MonitorChange` | §3.1.4, §3.1.7 |
| 按键卡死 / 客户端断开后未重置 | sdx_<username>.log | - | `InputServer::OnDisconnect` / `ResetKbdState` / `SetProvider(nullptr)` | §3.1.4 |
| LED 状态不同步 / 光标位置异常 | sdx_<username>.log | - | `RecvLedState` / `ResponseLed` / `RecvSyncPos` / `SyncPos` | §3.1.4 |
| 音频无声 / xsound 进程停止 | sdx_<username>.log | - | `not allow sound remove config` / `RemovePrepareBit(epbsConfig)` | §3.1.5 |
| 音频采集初始化失败 / 数据为空 | sdx_<username>.log | - | `unexpect data is null` / `sctRecordData` | §3.1.5 |
| 会话切换后音频路由错误 | sdx_<username>.log | - | `SetSessionReady session_id` / `SetSessionLogon` | §3.1.5 |
| 会话断线 / 重连失败 | sdx_<username>.log | - | `trigger stream fail` / `stream reconnect timeout` / `SDXN_SUBSTREAM_FAILED_RECONNECT_TIMEOUT` | §3.1.6 |
| life_id 不匹配 / 过期 stop 事件 | sdx_<username>.log | - | `expire stoped event donothing` / `stoped life id` | §3.1.6 |
| 控制流失败联动数据流重连 | sdx_<username>.log | - | `is_ctrl_stream(stream)` / `trigger_all_data_stream_reconnect` | §3.1.6 |
| StopAll + StartAll 子通道重启 | sdx_<username>.log | - | `stop all servers` / `start all servers` / `reset all server` | §3.1.6 |
| SDT/TCP 切换 / RTT 阈值异常 | sdx_<username>.log | - | `rtt low us` / `rtt high us` / `SdxNetLinkSwitchCfg` / `switch_to_sdt_traffic_thre_rate` | §3.1.6 |
| 重连超时配置异常 | sdx_<username>.log | - | `cap dword keepalive sec` / `failure_recovery_timeout` / `uSdxnFailureRecoveryTimeoutSec` | §3.1.6 |
| DXGI 不可用 / 抓图模式降级 | sdx_<username>.log | xproxygpu_<n>.log | `deccaps` / `update monitor cnt %u pre %u` / DXGI → DOD → IDD → DMD 降级链 | §3.1.7 |
| xTitanGPU 不加载 / 物理 pc 无 vGPU | sdx_<username>.log | - | （无 xTitanGPU 相关日志，跳过 DOD 直接 IDD/DMD） | §3.1.7 |
| 多显示器超过 2 个被截断 | sdx_<username>.log | - | `max support mon cnt %u, cur %u` | §3.1.7 |
| 分辨率不支持 8K | sdx_<username>.log | - | `DISPLAY_RESOLUTION_FLAG_8K` / `enable_high_res` | §3.1.7 |
| xDeskBus 总线驱动异常 | xDeskSbcBusLog.log | sdx_<username>.log | （总线驱动枚举 PDO 失败导致 xDeskIdd/xDeskUdd 无法加载） | §3.1.7 |
| ProxyGPU 异常 / GPU 实例日志 | xproxygpu_<n>.log | sdx_<username>.log | （LOCAL SERVICE 账户下按 GPU 实例编号输出） | §3.1.7 |
| 防火墙拦截 / 系统休眠 | sdx_<username>.log | - | `FirewallAddMe` / `PreventSleep(true)` | §3.1.7 |
| 会话登录后桌面切换异常 | sdx_<username>.log | - | `SetSessionLogon` / `SendStopInternal + SendStartInternal` / `PrepareBitValue() == kStartReady` | §3.1.3, §3.1.7 |

## 4. 错误日志白名单

| 错误关键字/错误码 | 出现日志 | 原因说明 | 是否可忽略 |
|---|---|---|---|
| `ignore store type of %d.` | 客户机 agent 日志（`UserMgr.cpp`） | 未识别的存储类型被忽略 | 是 |
| `read Interval is 0, ignore this task.` | 客户机 Monitor 日志（`TimerThread.cpp`） | 间隔为 0 的定时任务被跳过 | 是 |
| `unsupported cursor type %d` / `Unsupported cursor %hu` | 会话日志 | 光标类型不支持，保留原光标 | 是 |

## 5. 分析工具（可选）

pc 工作站暂无独立分析工具，按本知识库 §3 关键日志 + §4 白名单人工分析即可。
