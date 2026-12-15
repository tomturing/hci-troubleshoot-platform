# client-nestauth（§3.25（索引 #49））候选根因目录

本文档是该业务候选根因的权威清单，按编号、日志锚点、支持条件与反证核对本案证据。

### 01 嵌套登录开关未生效（iEnable:0 / nested login switch off）

- 阶段：阶段二：策略与开关
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `\[NestedLogin\]iEnable:0`
  - `\[NestedLogin\]nested login switch off`
  - `\[NestedLogin\]uEnable:0`
- 处置：VDC 未对用户/资源组启用嵌套 SBC；在 VDC 开启内嵌登录后让用户重新登录（策略随登录下发，不实时推送）。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **先在 VDC 查开关** | `VDC 控制台 -> 策略组 -> 嵌套 SBC/内嵌登录，确认是否对当前用户/资源组启用` | 未启用=策略没下发，**后续全不触发**（本候选） |
| 2 | 确认策略按登录下发 | `嵌套策略随登录下发、不实时推送` | 改了要重新登录才生效 |
| 3 | 启用并重新登录 | `启用内嵌登录后让用户重新登录` | 策略已下发 |
| 4 | 复测 | `在桌面内点嵌套资源` | 可正常内嵌登录=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 02 外层未把 VDC 端口送进桌面（port 一直默认 100）

- 阶段：阶段一：地址进桌面
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `\[NestedLogin\]not find port, kill timer`
  - `\[NestedLogin\]data error,port:0`
  - `get sangforcore functions failed`
  - `vdc ip or port failed`
- 处置：查瘦终端 `rvlsession_*.log` 的 `SendVdcAddrPortToAgent`、`SangforCore.dll` 的 `GetVdcAddrInfo`。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 查地址透传两行 | 瘦终端 `grep -iE "SendVdcAddrPortToAgent\|GetVdcAddrInfo" <rvlsession_*.log>`；`SangforCore.dll` 侧看 `GetVdcAddrInfo` | 缺 `SendVdcAddrPortToAgent`=VDC 地址没透传给 agent（本候选） |
| 2 | 确认下发内容 | `确认透传的 VDC 地址端口是否正确` | 地址错=根因 |
| 3 | 修好后重新登录 | `重新登录触发透传` | 两行成对出现 |
| 4 | 复测 | `点嵌套资源` | 可内嵌登录=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 03 内层客户端起不来（已存在同名实例 / 路径读不到）

- 阶段：阶段三：拉起内层
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `\[NestedLogin\]cs client is exist`
  - `\[NestedLogin\]get csclient path failed`
  - `Global\\Sangfor_VDI_CSClient_Singleton_Mutex`
- 处置：`cs client is exist` 常见于注销后快速重登，等其退出自动恢复；`get csclient path failed` 查注册表 `SangforCSClientPath`。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 区分两条锚点 | `grep -iE "cs client is exist\|get csclient path failed" <日志>` | `cs client is exist`=注销后快速重登（等其退出自动恢复）；`get csclient path failed`=路径取不到（本候选，查注册表） |
| 2 | 查注册表路径 | 查 `HKLM/.../SangforCSClientPath` 是否指向正确目录 | 路径缺失/错误=根因 |
| 3 | 修正路径 | `修正注册表路径或重装客户端` | 路径正确 |
| 4 | 复测 | `重新登录点嵌套资源` | 可内嵌登录=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 04 非活动会话不轮询拉起（current session is not active）

- 阶段：阶段三：拉起内层
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `\[NestedLogin\]current session is not active`
- 处置：切到活动会话；非活动会话按设计不轮询拉起。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **确认会话是否活动** | `确认当前会话是否为活动会话（是否在前台/已选中）` | **非活动会话按设计不轮询拉起**（本候选） |
| 2 | 切到活动会话 | `切到该会话成为活动会话` | 会话已激活 |
| 3 | 复测 | `在活动会话内点嵌套资源` | 可内嵌登录=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 05 内层找不到 VDShell 主窗口（反复闪退）

- 阶段：阶段四：找 Shell 与要 auth_code
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `\[NestedLogin\]find VDShell main window failed`
- 处置：确认 `VDShell.exe` 已起且 `Accept VDShell connection success`；核查主窗口类名/标题匹配。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 查 VDShell 连接 | 虚拟机 `grep -iE "VDShell.exe\|Accept VDShell connection success" <日志>` | 无 `Accept VDShell connection success`=连不上（本候选） |
| 2 | 核对窗口匹配 | `核查主窗口类名/标题是否与匹配规则一致` | 类名/标题不符=根因 |
| 3 | 修正匹配规则或拉起 VDShell | `按实际类名调整匹配，或拉起 VDShell` | 连接成功 |
| 4 | 复测 | `点嵌套资源` | 可内嵌登录=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 06 向 VDAgent 要 auth_code 超时（10 秒）

- 阶段：阶段四：找 Shell 与要 auth_code
- 依赖日志：client_log, rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `\[NestedLogin\]Req AuthCode from VDAgent is timeout`
  - `\[NestedLogin\]recv nested login msg from vdagent`
- 处置：查 `vdagent.log` 有无 `send nested login msg to vdc`；有发送无 `get nested login msg from vdc` 即 VDC 无响应。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 查消息两端 | 虚拟机 `grep -iE "send nested login msg to vdc\|get nested login msg from vdc" <vdagent.log>` | **有 send 无 get=VDC 无响应**（本候选） |
| 2 | 到 VDC 侧查 | 查 `vdc::agentd` 是否收到并处理该消息 | 收到但不处理=根因 |
| 3 | 修复 VDC 侧处理 | `按 VDC 结论修复` | get 出现 |
| 4 | 复测 | `重新点嵌套资源` | 可内嵌登录=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 07 VDAgent 与 VDC 之间 auth_code 收发异常（json 解析/空包/超 4KB）

- 阶段：阶段四：找 Shell 与要 auth_code
- 依赖日志：rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `\[NestedLogin\]json parse failed`
  - `\[NestedLogin\]recvice vdc msg is null`
  - `\[NestedLogin\]msg size is over 4KB`
- 处置：查 `vdagent.log` 与 `vdc::agentd` 两端消息；包体超 4KB 需缩减策略内容。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 查两端消息 | 虚拟机 `vdagent.log` 与 VDC `vdc::agentd` 两端比对同一请求 | 一端有另一端无=断点（本候选） |
| 2 | **量包体大小** | `确认包体是否超 4KB` | 超 4KB=需缩减策略内容（根因） |
| 3 | 缩减策略内容 | `精简嵌套策略内容使其小于 4KB` | 包体在限内 |
| 4 | 复测 | `重新登录验证` | 可内嵌登录=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 08 内层认证失败（auth_code 失效/非法，一次性被复用或超时）

- 阶段：阶段五：内层认证
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `get authcode info failed`
  - `CheckAuthParam failed`
  - `OnLogin login vdi failed`
- 处置：重新触发内层登录重新取 code；查 `vdc::mod_twf` 的 `lp_retcode`。**不要引导用户改密码**。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 查 retcode | `grep -iE "lp_retcode" <vdc::mod_twf 日志>` | 拿到 code 相关返回码（本候选） |
| 2 | **不要引导改密码** | `本条是 code 失效/重放类问题，不是密码问题` | 确认排查方向 |
| 3 | 重新触发内层登录取新 code | `让用户重新触发一次内层登录` | 新 code 生效 |
| 4 | 复测 | `点嵌套资源` | 可内嵌登录=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 09 内层连接未被识别为 nested，走主会话保活与准入被踢

- 阶段：阶段五：内层认证
- 依赖日志：client_log, vdc_log
- 适用端：全部支持端
- 日志锚点：
  - `AckShutDown.*invalid session`
  - `client is nested client`
  - `SetNestedClient|AckNestedClient`
- 处置：查 `vdc::tcmgrd` 是否收到 `NestedClient` 并回 `AckNestedClient`；对照 `client is nested client` 日志。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 查两行配对 | `grep -iE "NestedClient\|AckNestedClient\|client is nested client" <vdc::tcmgrd 日志>` | **收到 `NestedClient` 未回 `AckNestedClient`=应答缺失**（本候选） |
| 2 | 确认终端是否被识别 | 对照 `client is nested client` 判断终端身份识别 | 未识别=根因 |
| 3 | 修复 tcmgrd 应答 | 恢复 `AckNestedClient` 应答 | 应答正常 |
| 4 | 复测 | `重新点嵌套资源` | 可内嵌登录=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 10 内层客户端进程未出现（未进到拉起阶段）

- 阶段：阶段三：拉起内层
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `\[NestedLogin\]uEnable:1`
  - `BeginLaunchCSClient.*wait`
- 处置：按“谁没到位”分三路：port 是否写入、用户是否在线、VDShell 是否在轮询。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **按三路分诊** | `①port 是否写入（02）②用户是否在线（03/06）③VDShell 是否在轮询（05）` | **先确定「谁没到位」再深入**（本候选） |
| 2 | 按缺口取证 | `对缺的那一路取对应日志` | 定位到具体环节 |
| 3 | 按对应候选处置 | `按 02/03/05/06 处置` | 缺口补齐 |
| 4 | 复测 | `点嵌套资源` | 可内嵌登录=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。


