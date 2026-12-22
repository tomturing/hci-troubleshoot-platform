# client-nestauth（§3.25（索引 #49））业务知识

SBC 资源内嵌登录：外层会话进程把 VDC 地址端口送进虚拟机桌面，VDShell 拉起内层客户端并索取 auth_code 完成二次认证

## 一、业务链路

```
-> 外层会话进程连服务端 Agent（SPICE 主通道）
-> 外层 `RedClient::SendVdcAddrPortToAgent` 组 `VD_AGENT_NESTED_LOGIN_INFO` 把 VDC 地址端口送进桌面（与开关无关）
-> 桌面内 `RVLAgent::HandleVdcAddrInfo` 校验并写注册表 `addr`/`port`
-> `ParseUserPolicy::SetUserGrpolicy` 读 `<SBCNestConfig enable>` 写 `enable`
-> `VDShell` `BeginLaunchCSClient` 定时器等 port 写入 → `LaunchCSClient` 拉起 `SangforCSClient.exe`
-> 内层 `PostMessage(WM_NESTED_LOGIN_REQ)` → VDShell 向 `VDAgent` 要 auth_code → `AUTH_NESTED` 认证
```

## 二、各端实现差异（先看这张表，再读对应端文档）

各端实现名与绘制方式不同，按 `terminal_type` 只读本端那一行对应的端文档。

| 终端 | 本端实现要点 |
|---|---|
| Windows 客户端 | 外层 `RedClient::SendVdcAddrPortToAgent` 转发地址 → `RVLAgent::HandleVdcAddrInfo` 写注册表 → `ParseUserPolicy::SetUserGrpolicy` 写 enable → `CDesktopProxy::BeginLaunchCSClient`/`LaunchCSClient` 拉起 → `CAuthNest::OnLogin` 走 `AUTH_NESTED` |


本业务只有一个端（windows 桌面内的内层客户端），但**端内有三个角色必须分清**：
- 外层 `RedClient`（`SBCSession`/`SfSpiceSession`）：**只转发** VDC 地址端口，不做认证，失败看 `rvlsession_*.log` 的 `SendVdcAddrPortToAgent`。
- `RVLAgent`（桌面内代理）：收地址、写注册表、解析策略，失败看 `rvlagent.log`。
- `VDShell`（`CDesktopProxy`）：等 port、拉内层、要 auth_code，失败看 `vdshell.log`。
- 内层 `SangforCSClient.exe`（`CAuthNest`）：真正认证，失败看 `csclient.log`。
**`vdagent.log` 是“向 VDC 要 auth_code”这一段唯一的证据来源。**


## 三、公共阶段、日志锚点与失败断点

### 地址端口进桌面

地址转发与开关无关，`iEnable:0` 也会送；`port` 默认 100 是“未写入”哨兵。

日志锚点：
  - `SendVdcAddrPortToAgent`
  - `GetVdcAddrInfo`
  - `VD_AGENT_NESTED_LOGIN_INFO`
  - `HandleVdcAddrInfo`

失败断点：
  - `get sangforcore functions failed`
  - `vdc ip or port failed`
  - `data error,port:0`

### 策略解析与开关

开关只看 `iEnable`/`uEnable`；`get vdc addr info` 不代表功能启用。

日志锚点：
  - `SetUserGrpolicy`
  - `SBCNestConfig`
  - `iEnable`
  - `uEnable`

失败断点：
  - 只有 SBCNestConfig 而 `iEnable:0`（VDC 没开）
  - 连 SBCNestConfig 都没有（策略没到）

### 拉起内层客户端

定时器最多 40 次≈2 分钟；等 port≠100 且用户在线才拉起。

日志锚点：
  - `BeginLaunchCSClient`
  - `LaunchCSClient`
  - `CreateProcessW`
  - `IDT_CHECK_NESTED_ENABLE`

失败断点：
  - `nested login switch off`
  - `cs client is exist`
  - `get csclient path failed`
  - `not find port, kill timer`
  - `current session is not active`

### 找 Shell 并要 auth_code

内层 30 秒超时包着 VDShell 10 秒超时，先超的一定是 10 秒那层。

日志锚点：
  - `WM_NESTED_LOGIN_REQ`
  - `SMT_NESTED_LOGIN_REQ`
  - `AMT_GET_VM_SSO_INFO_REQ`
  - `SendVDIMsg`
  - `WM_COPYDATA`

失败断点：
  - `find VDShell main window failed`
  - `Req AuthCode from VDAgent is timeout`（10s）
  - `json parse failed` / `recvice vdc msg is null` / `msg size is over 4KB`

### 内层认证与保活

AUTH_NESTED 不读本地密码；内层被标记 nested 后跳过保活/准入是设计。

日志锚点：
  - `CAuthNest`
  - `GetAuthCodeInfo`
  - `CheckAuthParam`
  - `AUTH_NESTED`
  - `SetNestedClient`
  - `AckNestedClient`

失败断点：
  - `get authcode info failed`
  - `CheckAuthParam failed`
  - `OnLogin login vdi failed`
  - 未被标记 nested 导致被踢


## 四、常见误判

- **先查认证失败**：第一刀永远切在开关（`vdshell.log` 的 `[NestedLogin]uEnable`），0 就去 VDC 开策略。
- 把 `get vdc addr info` 当功能已启用：**开关只看 `iEnable`/`uEnable`**。
- 内层认证失败引导用户改密码：**`AUTH_NESTED` 不读本地密码**。
- 把内层不被时间计划踢下线当故障：**被标记 `is_nested_client` 后跳过准入是设计**。
- 把 `RegOpenKeyExA ... err(2)` 当错误：键不存在属正常。
- 把 `csclient.log` 与 `vdshell.log` 的 `uEnable` 当重复日志：**两个进程各读一次**。
- 只查 30 秒超时：内层 30 秒包着 VDShell 10 秒，**先超的一定是 10 秒那层**。
- 把日志花括号里的行号当源码行号：那是**该版本的日志标签**。


## 五、待确认项

- - `addr` 与 `addr_vdc` 两套地址的优先级在部分版本可能调整，现场需按实际日志确认。

