# client-guestauth（§3.13B / §3.28（索引 #48））候选根因目录

本文档是该业务候选根因的权威清单，按编号、日志锚点、支持条件与反证核对本案证据。

### 01 终端认证策略未下发到终端（service.tc.auth_guest_flag 为 0 或不存在）

- 阶段：阶段一：策略下发
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `service\.tc\.auth_guest_flag`
  - `PROP_KEY_GUEST_AUTH_FLAG`
- 处置：**这个策略项的真实键名就是 `service.tc.auth_guest_flag`**（`IGeneral.java`：`PROP_KEY_GUEST_AUTH_FLAG = "service.tc.auth_guest_flag"`）。**按字符串 `auth_guest_flag` 去搜配置文件即可**，不要臆造 `tc.auth` 之外的层级。值为 0/缺省 = 未下发终端认证，终端不会走 `AUTH_GUEST` 分支。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **按真实键名搜** | `grep -r "service.tc.auth_guest_flag" <终端配置/日志>` | **真实键名就是 `service.tc.auth_guest_flag`**（`IGeneral.java`），不要臆造其它键名（本候选） |
| 2 | 确认值为开 | `确认该键已开启` | 未开=根因 |
| 3 | 开启改机认证 | `在 VDC 策略中开启终端认证（改机认证）` | 配置已开 |
| 4 | 复测 | `重启客户端后测认证` | 认证可用=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 02 认证方式未被顶替（仍弹密码框，窗口类型不是 AUTH_WIN_TYPE_GUEST）

- 阶段：阶段二：认证方式顶替
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `Authentication task started\. \(type: \d+\)`
  - `AUTH_WIN_TYPE_(PASSWORD|D_KEY|GUEST)`
  - `updateLayout  wintype\d+`
  - `updateLayout error wintype\d+`
  - `doPreAuthSuccess`
- 处置：**认证窗口类型只有三个真实值**（`AuthActivity.java`）：`AUTH_WIN_TYPE_PASSWORD = 1` / `AUTH_WIN_TYPE_D_KEY = 2` / `AUTH_WIN_TYPE_GUEST = 3`。**终端认证要求最终 wintype = 3**；`updateLayout  wintype%d`（**中间两个空格，源码原样**）打出实际类型，`updateLayout error wintype%d` 是非法值。仍是 `AUTH_WIN_TYPE_PASSWORD` 说明**顶替没发生，仍会弹密码框**。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **确认 wintype 终值** | `grep -i "updateLayout  wintype" <客户端日志>` | **终端认证要求最终 wintype = 3**（`AUTH_WIN_TYPE_GUEST`）；只有三个真实值：1 密码 / 2 D_KEY / 3 GUEST（本候选） |
| 2 | 查值为 1/2 的原因 | `确认是否仍按密码或 D_KEY 分支` | 分支错=根因 |
| 3 | 确保走到 GUEST | `按策略与配置使最终 wintype=3` | wintype=3 |
| 4 | 复测 | `重新登录测改机认证` | 认证可用=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 03 硬件标识不可用（HwSupportService 未起 / 取不到 sn_num）

- 阶段：阶段三：硬件标识
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `HwSupportService`
  - `IHwSupportService`
  - `sn_num`
  - `requestAuthKey`
- 处置：**终端认证的硬件标识来自 `HwSupportService`**（`jni/external/tcservice/libtcbase/TcBaseClient.cpp`，接口 `IHwSupportService.h`），取到后作为 `sn_num` 参数随请求上送，并在 `TCAgentProxy.requestAuthKey()` 里取 auth_key。**注意不要按 `dev_sn` 搜**——`dev_sn` 在本库只出现在无关内核驱动里，终端认证链路用的是 **`sn_num` / `hardsn`**。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **查硬件标识来源** | 确认 `HwSupportService` 是否取到硬件标识（`sn_num`） | 取不到=请求无硬件码（本候选） |
| 2 | 查上送日志 | `grep -iE "sn_num\|requestAuthKey" <客户端日志>` | 无 sn_num=印证 |
| 3 | 修复硬件标识获取 | 修复 `HwSupportService` 获取链路 | 可取得 sn_num |
| 4 | 复测 | `重新登录测认证` | 认证可用=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 04 硬件标识重复导致所有人同一账号

- 阶段：阶段四：服务端认身份
- 依赖日志：vdc_log
- 适用端：全部支持端
- 日志锚点：
  - `\[get_client_uname\] get_query_error_svpnuser hardsn:\S+ , ret: -?\d+, reason:\S+\.`
  - `\[get_client_uname\] get_empty_svpnuser hardsn:\S+ , no such tc`
  - `hardsn`
- 处置：**服务端按 `hardsn` 反查账号**：`get_client_uname(hardsn, ...)` 用 `%s%%` 模糊匹配去查 `svpnuser`（`auth_client_servlet.c`）。`get_empty_svpnuser hardsn:%s , no such tc` = **该硬件码没有绑定任何账号**；`get_query_error_svpnuser hardsn:%s , ret: %d, reason:%s` = 查询出错。**镜像克隆未重置硬件标识时，多台终端 hardsn 相同 → 全部映射到同一账号**，表现为「所有人登录都是同一个人」。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **查这句关键锚点** | 服务端 `grep -i "get_empty_svpnuser" <日志>` | `get_empty_svpnuser hardsn:%s , no such tc`=**该硬件码没绑定任何账号**（本候选，服务端按 hardsn 用 `%s%%` 模糊匹配查 `svpnuser`） |
| 2 | 确认绑定关系 | `在 VDC 把该终端硬件码绑定到账号` | 绑定完成 |
| 3 | 修正硬件码 | `若硬件码错，修正后重新绑定` | 硬件码正确 |
| 4 | 复测 | `重新登录测认证` | 认证可用=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 05 终端认证失败（终端未注册 / 被拒 / 条件策略不匹配）

- 阶段：阶段四：服务端认身份
- 依赖日志：vdc_log
- 适用端：全部支持端
- 日志锚点：
  - `\[client_authenticate\] fail to get user and group infomation from local server, username: \S+`
  - `\[client_authenticate\] fail to check for user rule, username: \S+`
  - `\[client_authenticate\] vhost_access failed, check sessid`
  - `unmatched condition policy, user_name:\S+`
  - `client auth matched condition policy, user_name:\S+, policy_id:\d+`
- 处置：**服务端认证失败有逐段判据**（都带 `[client_authenticate]` 前缀）：`fail to get user and group infomation from local server`（取不到用户/组）→ `fail to check for user rule`（用户规则不通过）→ `vhost_access failed, check sessid`（虚拟网关准入拒绝）→ `unmatched condition policy`（条件策略没匹配上）。**匹配成功会打 `client auth matched condition policy, user_name:%s, policy_id:%d`**，用这一行区分「没匹配到策略」和「策略拒绝」。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **按逐段判据定位** | 服务端 `grep -i "\[client_authenticate\]" <日志>`，按顺序看四段 | `fail to get user and group infomation from local server`→取不到用户/组；`fail to check for user rule`→用户规则不通过；`vhost_access ...`→资源访问被拒（本候选） |
| 2 | 按命中断点处置 | `取不到用户→查同步；规则不通过→查用户规则；vhost→查资源授权` | 定位到具体环节 |
| 3 | 修正后复测 | `按结论修正` | 认证可用=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 06 换硬件后指纹变化被拒（client_sn 与留存的 sn 不一致）

- 阶段：阶段三：硬件标识
- 依赖日志：vdc_log
- 适用端：全部支持端
- 日志锚点：
  - `\[linux_client_authenticate\] check client_sn failed!, auth_retain_info\.sn: \S+ client_sn: \S+`
  - `\[linux_client_authenticate\] check_auth_retain_info failed!, ret: (-?\d+|%d)`
  - `\[linux_client_authenticate\] client auth_retain closed!, auto_login: (\d+|%d)`
- 处置：**这是换机/换硬件的直接证据**：`check_auth_retain_info` 用 `strncmp(auth_retain_info.sn, client_sn, ...)` 比对，不一致打 `[linux_client_authenticate] check client_sn failed!, auth_retain_info.sn: %s client_sn: %s`——**这一行同时给出旧码与新码，可直接对比**。另：`client auth_retain closed!, auto_login: %d` 是**自动登录未开启**（配置，非故障）。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **查 sn 比对失败** | 服务端 `grep -i "\[linux_client_authenticate\] check client_sn failed" <日志>` | **`check_auth_retain_info` 用 `strncmp` 比对，不一致即换机/换硬件的直接证据**（本候选） |
| 2 | 确认是否真的换过机 | `与现场确认是否换过终端/主板/网卡` | 换过硬件=印证 |
| 3 | 清理旧的 retain 信息 | 按支持流程清理旧 `auth_retain_info` 后重新绑定 | 比对通过 |
| 4 | 复测 | `重新登录测认证` | 认证可用=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 07 认证请求本身失败（参数缺失 / 解密失败 / 版本不符，非策略问题）

- 阶段：阶段四：服务端认身份
- 依赖日志：vdc_log
- 适用端：全部支持端
- 日志锚点：
  - `\[linux_client_authenticate\] hardsn not be transfered here`
  - `\[linux_client_authenticate\] auth_key not be transfered here`
  - `\[linux_client_authenticate\] client_version not be transfered here`
  - `\[linux_client_authenticate\] get_client_version failed!`
  - `\[linux_client_authenticate\] check version failed! linux_client_version:\S+, version:\S+`
  - `\[linux_client_authenticate\] aes_decrypt failed!, ret: (-?\d+|%d)`
  - `\[linux_client_authenticate\] sangfor_encrypt_str hex encode failed!, ret: (-?\d+|%d)`
- 处置：**一组「参数没带到/带不对」的明确报错**：`hardsn not be transfered here`、`auth_key not be transfered here`、`client_version not be transfered here` 是**请求字段缺失**（终端版本或改动导致）；`check version failed! linux_client_version:%s, version:%s` 是**版本不符**；`aes_decrypt failed!, ret: %d` 与 `sangfor_encrypt_str hex encode failed!, ret: %d` 是**解密/编码失败**（auth_key = auth_key+client_sn 加密串解不开）。**这一类是协议层失败，不是策略配错**。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **分清缺字段与版本不符** | 服务端 `grep -iE "not be transfered here\|check version fail" <日志>` | `hardsn/auth_key/client_version not be transfered here`=请求字段缺失（终端版本或改动导致）；`check version fail`=版本不符（本候选） |
| 2 | 按命中项处置 | `缺字段→对齐终端版本；版本不符→升级到支持版本` | 字段与版本都正确 |
| 3 | 复测 | `重新登录测认证` | 认证可用=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期不符 → 按该步提示转其它候选，不要在本候选上硬套。


