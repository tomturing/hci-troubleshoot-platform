# §3.25（索引 #49） client-nestauth — Windows 客户端（`windows`）端知识

## 一、本端实现流程

两个“客户端”：外层=`SBCSession`/`SfSpiceSession` 的 `RedClient`（瘦终端侧，**只转发**）；内层=`SangforCSClient.exe`（`CSLogonManager`/`CAuthNest`，虚拟机桌面内）。三条通道：SPICE 主通道 `VD_AGENT_*`（外层↔`RVLAgent`）、`WM_COPYDATA`（`VDShell`↔`RVLAgent`/内层客户端）、VDI 协议 `SendVDIMsg`（`VDAgent`↔`vdc::agentd`）。流程：①外层会话进程连服务端 Agent（SPICE 主通道）②`RedClient::SendVdcAddrPortToAgent` 组 `VD_AGENT_NESTED_LOGIN_INFO` 转发 VDC 地址端口（**与开关无关，`iEnable:0` 也送**）③`RVLAgent::HandleVdcAddrInfo` 校验 addr 非空且 port≠0，写注册表 `addr`/`port`④`ParseUserPolicy::SetUserGrpolicy` 读 `<SBCNestConfig enable>`，写 `enable`（与②无先后）⑤`CDesktopProxy::BeginLaunchCSClient` 定时器（`IDT_CHECK_NESTED_ENABLE`，最多 40 次≈2 分钟）等 port 已写入（≠100）且 `IsUserOnline` → `LaunchCSClient` → `CreateProcessW(SangforCSClient.exe)`⑥内层 `PostMessage(WM_NESTED_LOGIN_REQ)` 找 VDShell 主窗口⑦VDShell `SMT_NESTED_LOGIN_REQ`（10s 超时）→ `VDAgent` `SendVDIMsg(AMT_GET_VM_SSO_INFO_REQ)` → 回包 `code`/`auth_code`/`auth_addr`/`auth_port`，写 `addr_vdc`/`port_vdc`⑧`SendMsgToCSClient` `SendMessageTimeout(WM_COPYDATA, 2000ms)`，`cds.dwData`=VDShell 主窗口句柄（防伪造）⑨`CAuthNest::OnLogin`→`GetAuthCodeInfo` 加密→`CJobAuth/AUTH_NESTED`→`vdc::mod_twf` 签发 twfid⑩认证成功跳资源界面。

```
windows（虚拟机桌面内）::外层 RedClient
  -> VD_AGENT_NESTED_LOGIN_INFO 送 addr/port → RVLAgent 写注册表
  -> SetUserGrpolicy 读 SBCNestConfig enable
  -> VDShell BeginLaunchCSClient 等 port≠100 且用户在线
  -> CreateProcessW(SangforCSClient.exe)
  -> WM_NESTED_LOGIN_REQ → VDAgent SendVDIMsg(AMT_GET_VM_SSO_INFO_REQ)
  -> WM_COPYDATA 回 auth_code → CAuthNest AUTH_NESTED → vdc::mod_twf 签发 twfid
```

**本端调用链**：

```
瘦终端::虚拟桌面会话进程(`RedClient::SendVdcAddrPortToAgent`) →(`VD_AGENT_NESTED_LOGIN_INFO`)→ winAgent::RVLAgent(`HandleVdcAddrInfo`) → winAgent::RVLAgent(`ParseUserPolicy` 读 `SBCNestConfig`) → winAgent::VDShell(`BeginLaunchCSClient`→`LaunchCSClient`) → 虚拟机::SangforCSClient(`WM_NESTED_LOGIN_REQ`) → winAgent::VDShell(`SMT_NESTED_LOGIN_REQ`) → winAgent::VDAgent → ▶ vdc::agentd(`AMT_GET_VM_SSO_INFO_REQ/RSP`) → winAgent::VDShell(`WM_NESTED_LOGIN_RSP`) → 虚拟机::SangforCSClient(`AUTH_NESTED`) → ▶ vdc::mod_twf → 资源界面
```

**报文流向与关键步骤**：

- （一）先明确两个"客户端"和三条通道
- 这一节最容易读混的地方，是有两个不同进程都叫"客户端"：
- 三条通道各不相同，排障时必须分清是哪一条断了：
- SPICE 主通道（`VD_AGENT_*` 消息）：外层客户端 ↔ `RVLAgent`（虚拟机内的 `RVLAgent.exe`，日志 `rvlagent.log`）。地址端口从这里进桌面。
- `WM_COPYDATA` 窗口消息：`VDShell` ↔ `RVLAgent`、`VDShell` ↔ 内层客户端。策略与 `auth_code` 在这里流转。
- VDI 协议（`SendVDIMsg`）：`VDAgent`（另一个独立进程 `VDAgent.exe`，日志 `vdagent.log`）↔ ▶ `vdc::agentd`。`auth_code` 的真正签发者是 VDC。
- （二）完整流程（按你给的方向补全后的实际链路）
- ① 外层：瘦终端侧虚拟桌面会话进程 连接服务端 Agent（SPICE 主通道建立）
- Watching: rvlsession_*.log  {RedClient::SendVdcAddrPortToAgent}
- ② 外层：虚拟桌面会话进程 把 VDC 地址/端口转发给服务端 Agent
- SangforCore.dll 导出 GetVdcAddrInfo → 组 VD_AGENT_NESTED_LOGIN_INFO
- ③ winAgent::RVLAgent 接收客户端下发的信息


## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `RedClient（SBCSession / SfSpiceSession，瘦终端侧）` | wins/x86/vRemoteApp/vRemoteAppClient/SBCSession | rvlsession_*.log | **只转发** VDC 地址端口（SendVdcAddrPortToAgent / GetVdcAddrInfo） |
| `RVLAgent` | wins/x86/vRemoteApp/vDesktopServ/RVLAgent | rvlagent.log | 收地址写注册表、解析用户策略 SetUserGrpolicy |
| `VDShell（CDesktopProxy）` | wins/x86/vRemoteApp/vDesktopServ/VDShell | vdshell.log | 等 port、拉起内层客户端、向 VDAgent 要 auth_code |
| `VDAgent` | wins/x86/vRemoteApp/vDesktopServ/RVLAgent/vdagent | vdagent.log | SendVDIMsg 与 vdc::agentd 交换 auth_code |
| `SangforCSClient（内层，CSLogonManager / CAuthNest）` | wins/x86/SangforCSClient | csclient.log | 内层认证 AUTH_NESTED |

## 补充：关键实现点（文件 / 函数锚点）

以下取自本端源码，用于确认代码是否真的走到该分支；命中任一锚点即说明执行过对应逻辑。

- ① 外层会话先把 VDC 地址送进桌面：发送点在瘦终端侧 `RedClient::SendVdcAddrPortToAgent`（`SBCSession/red_client.cpp`、`SfSpiceSession/red_client.cpp`），地址来源是 `SangforCore.dll` 的导出函数 `GetVdcAddrInfo`（`red_client.cpp`）。日志实测 `[NestedLogin]addr:https://cvd.teg.cn,port:443` 。
- ② 服务端写入注册表：`RVLAgent` 内的 `HandleVdcAddrInfo` 校验 `szVdcAddr` 非空且 `wPort != 0`，然后写 `REG_NESTED_LOGIN_ADDR` / `REG_NESTED_LOGIN_PORT`（`RVLAgent/vdagent/vdagent.cpp`）。注册表根是 `HKLM\SOFTWARE\Sangfor\SSL\VDI\NestedLogin`（日志 `RegOpenKeyExA ... NestedLogin`）。
- ③ 策略解析（第 4 步的实际代码位置）：`ParseUserPolicy::SetUserGrpolicy` 里取 `SBCNestConfig` 节点的 `enable` 属性，转为整数后 `config_set_uint(REG_NESTED_LOGIN_CONFIG, REG_NESTED_LOGIN_SWITCH, iEnable)`（`RVLAgent/vdagent/ParseUserPolicy.cpp`）。日志标签是 `[NestedLogin]`，所以这一段的排查要在大堆 `[UserPolicy]` 里搜 `[NestedLogin]` 。
- ④ 拉起内层客户端的是 VDShell：`CDesktopProxy::LaunchCSClient` 的三道前置条件依次是——注册表 `enable == 1`（否则 `[NestedLogin]nested login switch off` 直接返回）、内层客户端不在（`IsCSClientExist` 用 `Global\Sangfor_VDI_CSClient_Singleton_Mutex` 判断）、从 `HKLM\SOFTWARE\Sangfor\VDI\SangforCSClient\SangforCSClientPath` 取到路径（`VDShell/DesktopProxy.cpp`）。
- > 这里是最容易误判的一处：`LaunchCSClient` 不是在策略到达时同步调用，而是由 `BeginLaunchCSClient` 起一个定时器（`IDT_CHECK_NESTED_ENABLE`）轮询：端口必须已被写入（不等于默认值 `100`）、且 SPICE 用户已在线（`IsUserOnline`） 才真正拉起（`DesktopProxy.cpp`）。定时器最多 40 次，约 2 分钟，超时打 `[NestedLogin]not find port, kill timer` 并放弃 。
- ⑤ 触发向上索取的是内层客户端自己：内层客户端起来后按类名/标题找 VDShell 主窗口（`VDI Proxy Desktop` / `Sangfor VDI DesktopProxy`），`PostMessage(WM_NESTED_LOGIN_REQ, LogonUI 窗口)`（`SvpnAddressDlg.cpp`）。找不到主窗口就报 `[NestedLogin]find VDShell main window failed`，内层客户端停在登录界面前。 触发条件另有 `g_iCSLogin == NESTED_START_VDICLIENT && m_bFirstNestedLogin`（`:665-669`），即只有首次登录才索取 。
- ⑥ VDShell 与 VDAgent 之间的窗口消息：VDShell 收到后 `SendShellMsgToAgent(SMT_NESTED_LOGIN_REQ)`，并挂 10 秒超时定时器（`IDT_NESTED_LOGIN_QUERY_TIMER`）；超时打 `[NestedLogin]Req AuthCode from VDAgent is timeout...` 并把 `m_hCSClient` 置空（`DesktopProxy.cpp`）。10 秒是一个很硬的判据——超过就是 VDAgent 或 VDC 侧慢/不通。
- ⑦ `auth_code` 由 VDC 签发：`VDAgent.exe`（独立进程，日志 `vdagent.log`）收到 `SMT_NESTED_LOGIN_REQ`（`ShellMsgHandler.cpp`）→ `CVdcLogicHandler::OnReqNestedLogin` → `SendVDIMsg(AMT_GET_VM_SSO_INFO_REQ)`；回包 `AMT_GET_VM_SSO_INFO_RSP` → `OnGetNestedLoginRsq` 解析 json 的 `code` / `auth_code` / `auth_addr` / `auth_port`，落注册表 `REG_NESTED_LOGIN_ADDR_VDC` / `REG_NESTED_LOGIN_PORT_VDC`，再组 `SMT_NESTED_LOGIN_RSP` 回 VDShell（`VDAgent/VdcLogicHandler.cpp`）。回包大小上限 4KB（`MAX_VDPACKET_SIZE`），超了打 `msg size is over 4KB` 。
- > 注意 `addr` 与 `addr_vdc` 是两套：`addr/port` 来自外层客户端（②），`addr_vdc/port_vdc` 来自 VDC 回包（⑦）。内层客户端优先用 VDC 下发的 `addr_vdc`，`IsVPNAvailable()` 判不通时才回退到注册表里外层送进来的 `addr`（`SvpnAddressDlg.cpp`）。"内层登录走错 VDC"要查这两组值。
- ⑧ 交付方式与安全校验：`SendMsgToCSClient` 组 `SvpnCSLogonMessage`，`msgType = WM_NESTED_LOGIN_RSP`，用 `SendMessageTimeout(WM_COPYDATA, dwTimeout=2000ms)` 发出，`cds.dwData` 里放 VDShell 主窗口句柄，内层客户端回收到后比对 `hVDShellWnd != m_hVDShell` 不一致即丢弃（`DesktopProxy.cpp`；`SvpnAddressDlg.cpp`）。这是防伪造的握手，句柄对不上就静默丢弃。
- ⑨ 认证是独立的 job 类型：`CAuthNest::OnLogin` 先 `CheckAuthParam`，再 `GetAuthCodeInfo` 把 `auth_code` 加密成 `szEncryptData`，然后 `CREATE_A_JOB(CJobAuth, 0, AUTH_NESTED, ...)`（`SangforCSClient/CAuthNest.cpp`）。`AUTH_NESTED` 是与普通密码认证并列的独立任务类型，所以它不读本地密码、也不做用户输入校验。失败统一发 `WM_INIT_FAILED` + `ERR_NL_AUTH_FAILED`（`CAuthNest.cpp`）。
- ⑩ 等待与超时：内层客户端在 `HandleInfoThread` 里等事件，超时 30 秒（`SvpnAddressDlg.cpp`），失败发 `ERR_NL_GET_AUTH_INFO` 。30 秒（内层等 VDShell）> 10 秒（VDShell 等 VDAgent），两个超时嵌套，先超的一定是 VDShell 那 10 秒。
- 内层客户端的 TCCM 长连接会被 `tcmgrd` 单独标记：客户端在时间查询通道发 `NestedClient` 请求，▶ `vdc::tcmgrd` 的 `TimeqryWorker` 命中后 `SetNestedClient(true)` 并回 `AckNestedClient`（`linuxs/linux-server/tcmgrd/src/TimeqryWorker.cpp`；协议枚举 `libtcrdb/tcdef.h`）。日志 `client is nested client, session:%s, ip:%s` 。
- 被标记后，该连接不再做会话保活与准入条件（时间计划）检查：`if (!m_is_nested_client) { hp_session_keepalive(...); is_valid_access_condition(...) }`（`tcmgrd/src/CFdSocket.cpp`）。这是设计意图——嵌套会话是主会话的派生，重复保活/重复准入会与主会话冲突。
## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| rvlsession_*.log | [NestedLogin]addr:%s,port:%d | ② 地址进桌面（走通） |
| rvlagent.log | [NestedLogin]get vdc addr info | ③ 服务端收地址（走通） |
| rvlagent.log | [NestedLogin]SBCNestConfig node success! | ④ 策略解析到节点 |
| rvlagent.log | [NestedLogin]iEnable:1 | ④ **开关已开** |
| vdshell.log | [NestedLogin]uEnable:1 | ⑤ **本端判断开关的第一判据** |
| vdshell.log | [NestedLogin]recv nested login msg from vdagent | ⑦ 要 authcode（走通） |
| vdagent.log | [NestedLogin]send nested login msg to vdc | ⑦ 向 VDC 发送 |
| vdagent.log | [NestedLogin]get nested login msg from vdc | ⑦ VDC 回包 |
| csclient.log | 进入资源界面 | ⑨ 内层认证走通 |

### 真实日志行与检索关键字

| 日志文件 | 关键字 | 含义 / 注意 |
|---|---|---|
| ② 地址进桌面 | `rvlsession_*.log` | `[NestedLogin]addr:%s,port:%d` |
| ③ 服务端收地址 | `rvlagent.log` | `[NestedLogin]get vdc addr info` |
| ④ 策略解析 | `rvlagent.log` | `[NestedLogin]SBCNestConfig node success!` + `[NestedLogin]iEnable:1` |
| ⑤ 拉起内层客户端 | `vdshell.log` | `[NestedLogin]uEnable:1` 且之后无 `switch off`，内层客户端进程出现 |
| ⑥ 内层找 VDShell | `csclient.log` | 内层进到地址/登录界面 |
| ⑦ 要 authcode | `vdshell.log` | `[NestedLogin]recv nested login msg from vdagent...` |
| ⑦ 服务端取 authcode | **`vdagent.log`** | `[NestedLogin]send nested login msg to vdc` → `[NestedLogin]get nested login msg from vdc` |
| ⑨ 内层认证 | `csclient.log` | 进入资源界面 |
| `[NestedLogin]nested login switch off` | `enable != 1` | `DesktopProxy.cpp` |
| `[NestedLogin]cs client is exist` | `Global\Sangfor_VDI_CSClient_Singleton_Mutex` 已存在 | `:5207` |
| `[NestedLogin]get csclient path failed,reg(%s),key(%s)` | `SangforCSClientPath` 读不到 | `:5217` |
| `[NestedLogin]current session is not active` | 非活动会话不轮询 | `:5252` |
| `[NestedLogin]not find port, kill timer` | 40 次≈2min 内端口仍未写入 | `:5276` |
| `[NestedLogin]Req AuthCode from VDAgent is timeout...` | 10s 内没收到 `SMT_NESTED_LOGIN_RSP` | `:5047` |

### 样例日志（原样，含时间戳与 pid:tid）

```
# vdshell.log
02-14 08:51:41   7544:1860   [I]:vdshell  {CDesktopProxy::BeginLaunchCSClient:5102} [NestedLogin]uEnable:0
02-14 08:51:41   7544:1860   [W]:vdshell  {CDesktopProxy::BeginLaunchCSClient:5106} [NestedLogin]nested login switch off
# rvlagent.log —— 注意地址照样被送进来了
01-01 11:05:04   2808:2720   [I]:rvlagent  {ParseUserPolicy::SetUserGrpolicy:4506} [NestedLogin]SBCNestConfig node success!
01-01 11:05:04   2808:2720   [I]:rvlagent  {ParseUserPolicy::SetUserGrpolicy:4514} [NestedLogin]iEnable:0
01-01 11:05:04   2808:2720   [I]:rvlagent  {VDAgent::dispatch_message:6602} [NestedLogin]get vdc addr info
04-15 14:16:15  24448:2072   [I]:  {RedClient::SendVdcAddrPortToAgent:6031} [NestedLogin]addr:https://cvd.teg.cn,port:443
02-04 14:26:38  15336:16812  [I] sfcore [NestedLogin]SetVdcAddrInfo enter
02-04 14:26:38  15336:16812  [I] sfcore [NestedLogin]vdcAddr:https://cvd.teg.cn,port:443
02-04 14:26:18  15336:15076  [E] csclient RegOpenKeyExA failed, PathName(SOFTWARE\Sangfor\SSL\VDI\NestedLogin) err(2)
02-04 14:26:19  15336:15076  [I] csclient [NestedLogin]uEnable:0
```

### 代码命中的关键日志

`依据` 列 **kw** 表示流程文档的检索关键字与源码字面量一致，可直接 grep；**dir** 表示取自该业务模块目录。

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
|  | `[NestedLogin]open %s event, errcode:%u` | src-grep | `wins/x86/CSClientManagerPrj/DownLoadFile.cpp` |
|  | `[NestedLogin] Performing authentication...` | src-grep | `wins/x86/SangforCore/Auth.cpp` |
|  | `[NestedLogin]g_iCSLogin:%d` | src-grep | `wins/x86/SangforCore/Auth.cpp` |
|  | `[NestedLogin]SetVdcAddrInfo enter` | src-grep | `wins/x86/SangforCore/Auth.cpp` |
|  | `[NestedLogin]vdcAddr:%s,port:%d` | src-grep | `wins/x86/SangforCore/Auth.cpp` |
|  | `[NestedLogin]addr:%s,port:%d` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCSession/red_client.cpp` |
|  | `[NestedLogin]recv hwnd is err, send hwnd:%d,recv hwnd:%d` | src-grep | `wins/x86/SangforCSClient/SvpnAddressDlg.cpp` |
|  | `[NestedLogin]GetNestedLoginInfo m_hNestEvent is null` | src-grep | `wins/x86/SangforCSClient/SvpnAddressDlg.cpp` |
|  | `[NestedLogin]g_szVMAuthCode len is err` | src-grep | `wins/x86/SangforCSClient/SvpnAddressDlg.cpp` |
|  | `[NestedLogin] addr info:%s port:%s` | src-grep | `wins/x86/SangforCSClient/SvpnAddressDlg.cpp` |

### 代码命中的异常日志

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
|  | `[NestedLogin]param invalid` | src-grep | `wins/x86/SangforCore/Auth.cpp` |
|  | `[NestedLogin]SetVdcAddrInfo param invalid` | src-grep | `wins/x86/SangforCore/Auth.cpp` |
|  | `[NestedLogin]load sangforcore failed.errcode:%u` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCSession/red_client.cpp` |
|  | `[NestedLogin]get sangforcore functions failed.errcode:%u` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCSession/red_client.cpp` |
|  | `[NestedLogin]get sangforcore functions:vdc ip or port failed.` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCSession/red_client.cpp` |
|  | `[NestedLogin]message new failed,errcode:%u` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCSession/red_client.cpp` |
|  | `[NestedLogin]connect server  ProcessHttpAccess failed` | src-grep | `wins/x86/SangforCSClient/SvpnAddressDlg.cpp` |
|  | `[NestedLogin]SetVdcAddrToCore failed` | src-grep | `wins/x86/SangforCSClient/SvpnAddressDlg.cpp` |
|  | `[NestedLogin]IsVPNAvailable connect server failed` | src-grep | `wins/x86/SangforCSClient/SvpnAddressDlg.cpp` |
|  | `[NestedLogin]StartSubmitThread connect server failed` | src-grep | `wins/x86/SangforCSClient/SvpnAddressDlg.cpp` |
|  | `[NestedLogin]hSubmitThrd = null connect server failed` | src-grep | `wins/x86/SangforCSClient/SvpnAddressDlg.cpp` |
|  | `[NestedLogin]GetNestedLoginInfo param invalid` | src-grep | `wins/x86/SangforCSClient/SvpnAddressDlg.cpp` |
|  | `[NestedLogin]GetNestedLoginInfo data is error` | src-grep | `wins/x86/SangforCSClient/SvpnAddressDlg.cpp` |
|  | `[NestedLogin]RegConfigGetUint failed` | src-grep | `wins/x86/SangforCSClient/SvpnAddressDlg.cpp` |

## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| [NestedLogin]nested login switch off | `enable != 1`（VDC 没开） | 在 VDC 开启内嵌登录，让用户重新登录 |
| [NestedLogin]cs client is exist | 单实例互斥量已存在 | 等旧实例退出自动恢复 |
| [NestedLogin]get csclient path failed | `SangforCSClientPath` 读不到 | 修复注册表路径 |
| [NestedLogin]current session is not active | 非活动会话不轮询 | 切到活动会话 |
| [NestedLogin]not find port, kill timer | 40 次≈2min 端口未写入 | 查外层 SendVdcAddrPortToAgent / GetVdcAddrInfo |
| [NestedLogin]find VDShell main window failed | VDShell 主窗口不存在 | 确认 VDShell.exe 已起，类名/标题匹配 |
| [NestedLogin]Req AuthCode from VDAgent is timeout | 10s 内未拿到 auth_code | 查 vdagent.log 的 send/get nested login msg |
| json parse failed / recvice vdc msg is null / msg size is over 4KB | VDAgent↔VDC 消息异常 | 查 vdc::agentd，缩减策略包体 |
| get authcode info failed / CheckAuthParam failed / OnLogin login vdi failed | auth_code 失效（一次性） | 重新触发内层登录取 code；查 vdc::mod_twf lp_retcode |
| AckShutDown / invalid session | 未被识别为 nested，走主会话准入 | 查 tcmgrd 的 NestedClient / AckNestedClient |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026090500371-II | Windows 客户端接入 Linux 虚拟机后，虚拟机内 linux 客户端嵌套登录失败，提示"获取嵌套登录认证信息失败"。 | 内层 linux 客户端拿到的嵌套登录 URL 与认证码（authcode）均为空（`urlstr is null or authcodestr is null`），Agent 从未回发 `nested_login_ticket_response`。 - **根本原因**：虚拟机内 VDI Agent（spice-vdagentd/vdictrl）与 VDC 之间的 virtio vport 代理隧道**始终无法建立**——VDC 全程 | 1：根因 2（隧道建连被拒）；2：根因 1（取票链路健壮性，参考 Q2026012601731/Q2026012000098）；3：触发条件（VM 网络/IP 登记）；日志锚点：`urlstr is null or authcodestr is null`、`nested_login_ticket_response`、`CMSG_ERR: 2`、`CMSG_ERR_CONNECT_FAILED`；可靠度 90% |
| Q2026010801994 | 大量用户登陆不上提示密码错误，需要协助处理 | AD主节点重启时，用户正常登录到AD备节点，但是备节点上报No Such Object找不到用户。详细：AD主节点重启时vdc连接主域(172.26.112.115)不通，认证切换到备域(172.26.38.186)但备域返回对象不存在导致大量用户登录报密码错误；主域恢复后19:21-19:25域控返回凭证无效 | 主备域切换导致异常。详细: 导出VDC上AD登录报错日志配合MS分析主备域切换异常；主备域切换期间登录失败会自动恢复，需主域控协助定位备域对象不存在原因 |
| Q2025081301225 | 盒子登录虚拟机提示aspace单点登录失败，一两个用户远程中 | 当时VDC与aspase存在网络抖动导致不通，信息传递有问题。详细：VDC 10.0.97.4节点在14:35-16:15期间网络访问异常，访问aSpace 10.0.0.25与LDAP 10.0.0.24均超时，而同集群97.3节点同期访问正常可正常单点登录，证明aSpace/LDAP侧正常，问题出在97.4节点网络… | 待网络恢复后，终端接入恢复正常。详细: 属网络原因，网络恢复后终端接入即恢复正常，目前现象已恢复未再复现，安排回访确认是否再现 |
| Q2024110700172 | 用户自动登录失败 | VDI密码太简单，导致配置同步VDI的密码进行自动登录时，修改密码失败 | 1、关闭windows的密码复杂度要求 2、把VDI的密码设置复杂点 |
| Q2026040701710 | 客户配置了两个ldap，是一个ldap上报的密码错误 | 1、客户配置了两个ldap，是一个ldap上报的密码错误。详细：客户配置了两个LDAP，其中有一个LDAP上报的是密码错误 | 1、删除一个ldap上用户，或者修改ldap上密码。详细: 删除一个LDAP上的用户，或者修改LDAP上的密码 |

## 六、排障步骤（本端）

> **操作流程是跟着「具体问题」走的，不是跟着业务走的。** 同一业务下不同问题，步骤完全不同。
> 因此本章组织方式是：**先定位到具体问题（候选根因），再执行该问题专有的操作流程**——
> 每条候选根因都带自己的分步操作（命令 + 预期），不同候选不共用流程。
> 依据：`SKILL-conventions.md §0.2`；候选与其专有流程见本 SKILL 的 `*-cause-catalog.md`。

### 6.1 前置确认（先做，30 秒内能完成）

- 确认终端类型为 `windows`（Windows 客户端）；确认已满足本业务的适用前提（版本/授权/硬件能力，
  见 `SKILL.md`「不适用」与「限制」）。
- 若前提不满足（如功能未授权、机型不支持），**直接判定为不支持**，回 `vdi/KB/routing/problem-skill-map.md` 重新路由，
  不要在不适用的环境上继续排查。

### 6.2 定位问题 → 分派到对应候选的操作流程

**不要跳过定位直接动手**。按下面三步把现象收敛到一条候选根因，再执行该候选专有的操作流程：

1. **看现象特征**：把用户描述与本端「一、本端实现流程」的阶段对号（例如卡在连接？卡在解码？画面糊？）。
2. **取日志锚点**：用本端「三、关键日志」里的关键字在日志中检索，命中哪条规则就是哪条候选
   （用 support_search / support_read 回读原文核对；不执行本地脚本）。
3. **执行该候选的操作流程**：打开 `references/client-nestauth-cause-catalog.md`，找到对应候选编号，按其中
   **「操作流程（本候选专有，按序执行）」** 表逐条执行——那里的命令、预期、失败分支是本问题专属的。

> **本端通用前置步骤**（任何候选都先做这几项，做完再进候选专有流程）：

1. **第一步先定开关**：`vdshell.log` 搜 `[NestedLogin]uEnable`；`0` → 去 VDC 开策略；`1` → 进第二步。
2. 第二步按“谁没到位”分三路：内层进程没出现（查 port 是否写入 / 用户是否在线）、出现但找不到 Shell（先修 VDShell）、停在登录前无报错（查 `vdagent.log` 的 `send/get nested login msg` 一对）。
3. 认证失败才看内层 `csclient.log` 的 `get authcode info failed` / `CheckAuthParam`。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 本业务不直接涉及画质/帧率/协议/带宽调优；若现象与这些相关，见 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`rvlsession_*.log`、`rvlagent.log`、`vdshell.log`、`vdagent.log`、`csclient.log`。 优先取故障时间点前后 10 分钟的完整日志。
- **抓包**（涉及网络/连接类问题时）：终端侧 `tcpdump -i any host <vdcIP> and port 443 -nn -w line_<时间>.pcap`（Windows 用 Wireshark，过滤 `ip.addr==<vdcIP> && tcp.port==443`）；服务端侧在 VDC/SBC 上抓对应网卡，抓 1~2 分钟覆盖问题复现即可。
- **提交**：把日志包与 pcap 一并附上，并注明故障时间点、终端 sn、涉及的资源 id。

### 6.5 结论与出口

1. **已定位到候选根因** → 执行该候选的**专有操作流程**（`*-cause-catalog.md` 对应编号的
   「操作流程」表），最后一步即修复动作；修完用同一命令复测，确认现象消失。
2. **现象像多条候选** → 按「先低风险后高风险」逐条做该候选的前两步（只读命令）验证，
   命中再执行其修复步骤，不要同时改多项。
3. **落不到任何候选** → 回 `vdi/KB/routing/problem-skill-map.md` 按现象重新路由；
   不要在本业务内凭直觉改配置，也不要拿别的候选的流程硬套。

## 七、本端专有坑

- **两个超时一起看**：内层 30 秒包着 VDShell 10 秒，先超的一定是 10 秒那层。
- `port` 默认值 `100` 是“未写入”哨兵；VDC 真跑 100 端口会被误判。
- `get vdc addr info` 不代表功能启用，**开关只看 `iEnable`/`uEnable`**。
- `RegOpenKeyExA ... err(2)` = 键不存在，属正常。
- `cs client is exist` 常见于注销后快速重登，等其退出自动恢复。
- `addr` 与 `addr_vdc` 两套地址，内层优先 `addr_vdc`，`IsVPNAvailable()` 不通才回退。
- `WM_COPYDATA` 的 `dwData` 句柄对不上会被静默丢弃（日志无“收到”记录）。
- **`AUTH_NESTED` 不读本地密码**，内层认证失败与密码错无关，不要引导改密。
- 只有首次登录才索取 `auth_code`（`m_bFirstNestedLogin`），重连不走⑥⑦。
- `tcmgrd` 对内层跳过保活/准入，内层不随时间计划被踢是预期。
- `csclient.log` 与 `vdshell.log` 的 `uEnable` 是两个进程各读一次，别当重复日志。
- **日志花括号里的行号是该版本的日志标签，与源码行号不一致**。

