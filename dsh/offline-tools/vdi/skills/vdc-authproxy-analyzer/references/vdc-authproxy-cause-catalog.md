# vdc-authproxy（§7.8）候选根因目录

与 `scripts/analyze.py` 的 `CAUSES` **一一对应**：改动任一侧必须同步另一侧，并跑
`test/test_analyze.py`。正则对日志行做大小写不敏感匹配。

### 01 CAS 登录需要验证码（图形/短信），不支持

- 阶段：阶段一：前置门槛
- 依赖日志：vdc_log, apache_log
- 适用端：全部支持端
- 日志锚点：
  - `login_plugin\.js`
  - `node_auth_psw/auth_psw`
  - `authPsw`
- 处置：**本条没有专门的「验证码不支持」日志**——能力边界靠读代码确认：第三方认证走 `login_plugin.js`（`linuxs/Package/usr/lib/node_modules/`）里 `require('./node_auth_psw/auth_psw')` 的 `authPsw()`，**表单字段固定为用户名/密码**，没有验证码交互分支。所以**现象层面判断**：对接方 CAS 页面带验证码时，本代理无法完成登录。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 确认对方 CAS 是否要求验证码 | `查对方 CAS 登录页是否有图形/短信验证码字段` | 要求验证码=命中（本代理不支持） |
| 2 | **读代码确认能力边界** | VDC 上 `grep -n "require\\|authPsw" /usr/lib/node_modules/login_plugin.js`（`linuxs/Package/usr/lib/node_modules/`）；确认表单字段只有用户名/密码 | 确认无验证码处理分支（本条无专属日志） |
| 3 | 结论写「不支持」 | `在报告中写明能力边界，不要写成「认证失败」` | 结论准确 |
| 4 | 给出替代方案 | `建议对方 CAS 提供免验证码的登录接口，或改用支持的认证方式（LDAP/标准 CAS）` | 用户有可行路径 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 02 CAS 请求中密码参数加密（前端 JS 加密/加盐），不支持

- 阶段：阶段一：前置门槛
- 依赖日志：vdc_log
- 适用端：全部支持端
- 日志锚点：
  - `auth_psw`
  - `node_auth_psw`
  - `login_plugin\.js`
- 处置：同样**无专属日志**，靠调用链确认边界：密码由 `node_auth_psw/auth_psw` 处理，**按明文（或本产品既有编码）提交**。若对方 CAS 要求前端 JS 加密/加盐后提交，本代理改不了提交算法——**结论应写「不支持」而不是「认证失败」**。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 确认对方是否要求前端加密 | `查对方 CAS 接入文档，确认密码是否必须前端 JS 加密/加盐后提交` | 要求加密=命中（本代理无法改变提交算法） |
| 2 | **读代码确认提交方式** | `grep -n "authPsw\\|password" /usr/lib/node_modules/login_plugin.js` 与 `node_auth_psw/auth_psw`，确认按明文（或既有编码）提交 | 确认提交算法固定（无专属日志） |
| 3 | 结论写「不支持」 | `报告写明不支持前端加密提交，不写「认证失败」` | 结论准确 |
| 4 | 给出替代方案 | `要求对方放开该限制，或改用其它认证方式` | 用户有可行路径 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 03 已导入 VDC 的用户未勾选第三方认证（不走 CAS）

- 阶段：阶段一：前置门槛
- 依赖日志：vdc_log, apache_log
- 适用端：全部支持端
- 日志锚点：
  - `login_plugin\.js`
  - `/login/sms\?username=`
  - `sms authentication`
- 处置：**配置层前置条件，日志只有间接痕迹**：`login_plugin.js` 的注释给出真实 URL 形态 `/login/sms?username=xx&user_id=-1&mobilephone=xx`，短信分支会打 `sms authentication`。**若日志里既没有该登录请求、也没有 `sms authentication`，说明请求根本没进第三方认证分支**——先回 VDC 用户属性确认「第三方认证」是否勾选，别在代理侧找原因。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 确认用户已导入 VDC 且勾选第三方认证 | `VDC 用户管理中查该用户是否导入，并勾选「第三方认证」` | 未勾选=命中（不走 CAS） |
| 2 | 看日志是否完全没有该登录请求 | `grep -iE "login/sms\|sms authentication" <apache/nodejs 日志>` | 既无登录请求也无 `sms authentication`=印证不走 CAS |
| 3 | 勾选第三方认证 | `为用户勾选第三方认证并保存` | 配置已生效 |
| 4 | 复测登录 | `让用户重新登录验证是否走 CAS` | 走 CAS 并登录成功=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 04 短信接口需要多参数拼接 MD5 / base64 / 其它算法，不支持

- 阶段：阶段一：前置门槛
- 依赖日志：vdc_log
- 适用端：全部支持端
- 日志锚点：
  - `login_plugin\.js`
  - `sms authentication`
  - `/login/sms\?username=`
- 处置：**能力边界，无专属日志**：短信请求由 `login_plugin.js` 按固定模板拼装（模板变量与参数集固定）。**对方平台要求额外签名（多参数拼接 MD5/base64）时本代理无法生成**，结论是「不支持」而非「发送失败」。判断依据是对方接口文档的签名要求，不是日志。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 确认对方短信接口是否要求签名 | `查对方接口文档，确认是否要求多参数拼接 MD5/base64 等签名` | 要求额外签名=命中（本代理无法生成） |
| 2 | **读代码确认模板固定** | `grep -n "sms" /usr/lib/node_modules/login_plugin.js` 确认短信请求按固定模板拼装 | 确认参数集固定（无专属日志） |
| 3 | 结论写「不支持」 | `报告写明不支持额外签名，不写「发送失败」` | 结论准确 |
| 4 | 给出替代方案 | `建议对方提供免签名接口，或改用支持的短信网关` | 用户有可行路径 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 05 第三方认证地址配置错误（本库中无 CASLoginURL 键）

- 阶段：阶段二：配置层
- 依赖日志：vdc_log, apache_log
- 适用端：全部支持端
- 日志锚点：
  - `login_plugin\.js`
  - `node_auth_psw`
  - `authPsw`
- 处置：**重要修正**：`CASLoginURL` / `CASValidateURL` **在本库中不存在**，`cas_auth.js` 也不存在——真实实现文件是 `linuxs/Package/usr/lib/node_modules/login_plugin.js` 与 `node_auth_psw/auth_psw`。地址配错**没有专门错误码**，表现为请求根本不到对方（或到错地方），应按「是否有出站请求」判断，而不是搜配置键名。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **先纠正排查方向** | 本库中不存在 `CASLoginURL`/`CASValidateURL` 键，也没有 `cas_auth.js`；真实实现是 `login_plugin.js` 与 `node_auth_psw/auth_psw` | 确认不再按这些名字找配置/文件（命中本候选） |
| 2 | 核对实际配置项 | `在 VDC 控制台第三方认证配置中核对地址（CAS 登录/校验地址）与实际值` | 地址与对方平台不一致=根因 |
| 3 | 改为正确地址并保存 | `填入对方平台真实的 CAS 登录/校验地址` | 配置已保存 |
| 4 | 复测 | `重新登录验证` | 认证通过=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 06 短信请求模板变量占位符错误

- 阶段：阶段二：配置层
- 依赖日志：vdc_log
- 适用端：全部支持端
- 日志锚点：
  - `/login/sms\?username=`
  - `sms authentication`
  - `mobilephone`
- 处置：**真实参数名是 `mobilephone`**（`login_plugin.js` 注释 `/login/sms?username=xx&user_id=-1&mobilephone=xx`），**不是 `MOBILE_NUM`/`USER_NAME`/`SMS_CONTENT` 这类臆造占位符**。模板变量拼错时该参数为空，**表现为对方收到空号码**，代理侧只看到请求已发出。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **确认参数名是 mobilephone** | `grep -n "mobilephone" /usr/lib/node_modules/login_plugin.js` | 确认真实参数名为 `mobilephone`（不是 MOBILE_NUM/USER_NAME/SMS_CONTENT） |
| 2 | 查对方是否收到空参数 | `在对方平台查收到的请求参数，看手机号是否为空` | 手机号为空=根因 |
| 3 | 修正模板变量 | 修正短信模板中的参数名为 `mobilephone`（需研发/配置支持） | 参数正确下发 |
| 4 | 复测 | `触发一次短信认证验证是否能收到短信` | 收到短信并登录成功=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 07 短信 content-type 与平台要求不一致（556 以下不可配）

- 阶段：阶段二：配置层
- 依赖日志：vdc_log
- 适用端：全部支持端
- 日志锚点：
  - `login_plugin\.js`
  - `sms authentication`
  - `content-type`
- 处置：**版本限制属能力边界，无日志**：短信请求的 `content-type` 由代理代码固定，低版本不开放配置项。**按版本判断**，不要指望在日志里找到 content-type 报错——对方返回 415/400 时才是现象，且此时日志只显示请求已发出。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 确认版本与 content-type 是否能配 | `确认 VDC 版本（556 以下 content-type 由代码固定、不可配）` | 556 以下=命中能力边界（版本限制） |
| 2 | 确认对方返回码 | `查对方平台返回 415/400 一类 media type 错误` | 返回 415/400=content-type 不匹配 |
| 3 | 升级或研发支持 | `升级到可配置 content-type 的版本，或联系研发出包` | 版本支持调整 |
| 4 | 复测 | `重新触发短信认证` | 对方接受请求=已解决（**不要在日志里找 content-type 报错**） |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 08 VDC 无法连接 CAS/短信服务器（地址不通 / 域名解析）

- 阶段：阶段三：连通层
- 依赖日志：vdc_log
- 适用端：全部支持端
- 日志锚点：
  - `connect to gw failed`
  - `\[SMS_SP\]`
  - `\[SMS_PROXY\]`
- 处置：**短信链路的连通失败有明确锚点**：`sms_mod.cpp` 打 `log(ErrLog,"connect to gw failed")` ——**连不上短信网关，且每 3 秒重试一次、每轮只打一次日志**。日志前缀区分进程：`[SMS_SP]`（`libsms.h` 的 `WRITELOG`）与 `[SMS_PROXY]`（`sms_proxy.cpp`）。**看到 `connect to gw failed` = 纯网络/地址问题**，与认证策略无关。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 查短信链路连通失败锚点 | `grep -iE "connect to gw failed" <sms_mod 日志>`；注意前缀 `[SMS_SP]` / `[SMS_PROXY]` 区分进程 | 命中=连不上短信网关（命中本候选） |
| 2 | 确认地址与域名解析 | VDC 上 `ping`/`telnet <短信网关地址> <端口>`；`nslookup <域名>` | 地址不通/解析错误=根因 |
| 3 | 修复连通 | `放通网络、修正 DNS/地址` | 可连通网关 |
| 4 | 确认日志停止重试 | 确认 `connect to gw failed` 不再每 3 秒出现 | 短信可发出=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 09 集群下 smssp 绑定 LAN 口集群 IP，客户只放开 WAN 口导致连不上

- 阶段：阶段三：连通层
- 依赖日志：vdc_log
- 适用端：全部支持端
- 日志锚点：
  - `/etc/sinfor/ssl/clusterd/sms_clusterd\.conf`
  - `sms_clusterd\.conf`
  - `LOAD_SMS_CLUSTERD_CONF_ERROR`
  - `NIC_CONF_ERROR`
  - `CIP_CONF_ERROR`
  - `LOAD_CLUSTERD_CONF_ERROR`
- 处置：**配置文件与错误枚举都是真实的**：`__SMS_CLUS_BIND_CONF__ = "/etc/sinfor/ssl/clusterd/sms_clusterd.conf"`（`libsms.h`），解析失败对应四个枚举（`sms_proxy.h`）——`LOAD_SMS_CLUSTERD_CONF_ERROR`（打不开 sms_clusterd.conf）、`LOAD_CLUSTERD_CONF_ERROR`（打不开 clusterd.conf）、`CIP_CONF_ERROR`（NIC 对应集群 CIP 未找到）、`NIC_CONF_ERROR`（未配 NIC 设备）。**集群场景下绑定的是 LAN 口 CIP，客户只放通 WAN 口就连不上**——先查该文件里的 NIC 与 CIP。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 确认集群下 smssp 绑定的是 LAN 口集群 IP | 读 `/etc/sinfor/ssl/clusterd/sms_clusterd.conf`，确认绑定的 IP 属于 LAN 口集群 | 绑定 LAN 集群 IP=命中 |
| 2 | 确认客户防火墙只放了 WAN | `与客户确认防火墙策略是否仅放开 WAN 口` | 只放 WAN=根因 |
| 3 | 查配置解析错误枚举 | `grep -iE "LOAD_SMS_CLUSTERD_CONF_ERROR\|TYPE_CONF_ERROR" <sms_proxy 日志>` 确认是否配置解析失败 | 有对应枚举=配置问题 |
| 4 | 放通 LAN 或改绑 | `放通 LAN 口相关流量，或按方案改绑地址后复测` | 短信可发出=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 10 低级版本 https 请求错用 80 默认端口

- 阶段：阶段三：连通层
- 依赖日志：vdc_log
- 适用端：全部支持端
- 日志锚点：
  - `connect to gw failed`
  - `sms_clusterd\.conf`
  - `TYPE_CONF_ERROR`
- 处置：**属版本缺陷，日志只显最终现象**：https 请求打到 80 端口时，短信侧最终仍然是 `connect to gw failed`（握手/超时），**日志无法区分是端口错还是地址不通**。判断方法：确认目标端口（443）与实际连接端口是否一致，`TYPE_CONF_ERROR`（smstype 既非 0 也非 1）是另一类配置错。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 确认 https 请求实际打到哪个端口 | 在 VDC 上 `netstat -anp \| grep :80` 并抓包确认 https 请求目标端口 | https 打到 80=命中（版本缺陷） |
| 2 | 确认目标端口应为 443 | `核对对方平台 https 服务端口` | 对方为 443=根因 |
| 3 | 升级版本 | 升级到修复该缺陷的版本（日志只显 `connect to gw failed`，无法自行区分） | 版本已修复 |
| 4 | 复测 | `重新触发短信认证` | 请求打到 443 并成功=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 11 nodejs 解析第三方登录表单/ticket 失败（node_auth_psw 组件报错）

- 阶段：阶段四：协议层
- 依赖日志：vdc_log, apache_log
- 适用端：全部支持端
- 日志锚点：
  - `node_auth_psw`
  - `node_auth_psw/auth_psw`
  - `login_plugin\.js`
  - `node_logger`
- 处置：**真实组件路径是 `./node_auth_psw/auth_psw`**（`login_plugin.js` 第 10 行 `require('./node_auth_psw/auth_psw')`），日志经 `./node_logger` 输出。**`cas_auth.js` 在本库中不存在**，不要按这个名字找文件。协议层失败时表现为该组件抛错、请求返回但登录不成功，**须看 node 侧日志（`node_logger` 输出）而非 apache access log**。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **按真实路径查组件** | 确认组件为 `/usr/lib/node_modules/node_auth_psw/auth_psw`，日志经 `./node_logger` 输出；**没有 `cas_auth.js`** | 确认不再找 cas_auth.js（命中本候选） |
| 2 | 查 node_logger 输出 | `grep -iE "auth_psw\|parse\|ticket\|form" <nodejs 日志>` | 出现解析/表单/ticket 相关错误=组件报错 |
| 3 | 抓包核对协议报文 | `抓 CAS 交互报文，核对表单字段与 ticket 是否符合对方要求` | 报文不符合=根因 |
| 4 | 按结论处置 | `修正配置后复测；协议层不兼容则联系研发` | 认证通过=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。
