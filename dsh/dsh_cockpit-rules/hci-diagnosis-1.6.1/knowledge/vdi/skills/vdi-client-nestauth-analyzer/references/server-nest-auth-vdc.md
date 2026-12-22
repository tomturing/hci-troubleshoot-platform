# §3.25（索引 #49） client-nestauth — VDC 中心管理器（`vdc`）服务端知识

## 一、服务端在链路中的角色

签发 twfid（mod_twf）、下发嵌套策略（SBCNestConfig）、对外层断开连接标记 NestedClient 并跳过保活与准入（tcmgrd）、与 VDAgent 交换 auth_code（agentd）。

## 二、相关进程

| 进程 | 代码目录 | 日志文件 |
|---|---|---|
| `mod_twf_cluster` | vdc/mod_twf | mod_twf 日志 |
| `tcmgrd（TimeqryWorker）` | vdc/tcmgrd | tcmgrd 日志 |
| `agentd` | vdc/agentd | agentd 日志 |

## 三、相关接口 / servlet

| 接口 | 含义 |
|---|---|
| `时间通道（NestedClient / AckNestedClient）` | 标记内层连接属性 |
| `AMT_GET_VM_SSO_INFO` | auth_code 请求（经 VDAgent） |

## 四、平台侧配置（排查时要核对的项）

- SBC 资源/用户组是否启用“内嵌登录”（决定 SBCNestConfig enable）
- 策略随登录下发，不实时推送 —— 改完需用户重新登录

## 五、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| tcmgrd 日志 | client is nested client, session:%s, ip:%s | 内层连接已被识别 |
| mod_twf 日志 | lp_retcode | 内层认证结果码 |



## 六、排障要点

- 确认 SBCNestConfig 的 enable 是否为 1（对应终端 `iEnable`）。
- 确认内层连接是否被标记为 nested（`client is nested client`）。
- 认证失败时查 `mod_twf` 的 `lp_retcode`。

## 七、平台分诊历史案例（`vdc平台`/`vmp平台`/`hci平台` 提单）

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026082801434-2 | 用户开完会回来打开云桌面，提示"获取凭证失败"；再次点击一款虚拟应用（嵌套登录二次触发）成功登录 | 客户端嵌套登录 45s 定时器超时（`NESTED_LOGIN_TICKET_REQUEST_TIMEOUT_MSEC`），界面弹"客户端获取凭证失败，请稍后重试"——外层 VDAgent 申请的嵌套登录 white-ticket（一次性授权票据）未在 45s 内下发到客户端。 - **根本原因**：VDC 嵌套登录 white-ticket 生成接口 `on_get_sso_info_req` 在**用户会话/在线态未就绪窗口**拒绝 | 1：根因（VDC 侧 code:-1 精确分支，需定性）；2：根因（agent 容错缺口）；3：根因（VDC 会话未就绪拒签的机制）；日志锚点：`NESTED_LOGIN_TICKET_REQUEST_TIMEOUT_MSEC`、`on_get_sso_info_req`、`VMRuntime.UserState != DesktopUserOnline`、`code:-1`；可靠度 90% |
| Q2026092400281 | 登录报错提示"检测到已存在的VDI连接，请断开连接，再重新登录"，反复重登失败 | 登录重连校验（OP_CheckRelogin → DoReloginCheck）因"本机缓存服务地址/身份与当前解析 IP 不一致"判定"已存在VDI连接"并拒绝本次登录（nResult=0=EXIST_ANOTHER_VDI_CON）。 - **根本原因**：`cvd.teg.cn` 域名/VDC 服务身份在 09-23→09-24 从 10.184.84.11 漂移到 111.22.75.77，叠加旧 csclient 进程（pid | 1：根因（地址漂移）；2：根因（进程长驻残留，支撑假设 2/6）；3：根因（logout 未到位 + 服务端残留，假设 5）；4：附带（地址解析链代码缺陷）；5：附带（离线 web-sync 恒拒绝）；日志锚点：`EXIST_ANOTHER_VDI_CON`、`cvd.teg.cn`、`twfid`；可靠度 95% |
| Q2026010801994 | 大量用户登陆不上提示密码错误，需要协助处理 | AD主节点重启时，用户正常登录到AD备节点，但是备节点上报No Such Object找不到用户。详细：AD主节点重启时vdc连接主域(172.26.112.115)不通，认证切换到备域(172.26.38.186)但备域返回对象不存在导致大量用户登录报密码错误；主域恢复后19:21-19:25域控返回凭证无效 | 主备域切换导致异常。详细: 导出VDC上AD登录报错日志配合MS分析主备域切换异常；主备域切换期间登录失败会自动恢复，需主域控协助定位备域对象不存在原因 |
| Q2025081301225 | 盒子登录虚拟机提示aspace单点登录失败，一两个用户远程中 | 当时VDC与aspase存在网络抖动导致不通，信息传递有问题。详细：VDC 10.0.97.4节点在14:35-16:15期间网络访问异常，访问aSpace 10.0.0.25与LDAP 10.0.0.24均超时，而同集群97.3节点同期访问正常可正常单点登录，证明aSpace/LDAP侧正常，问题出在97.4节点网络… | 待网络恢复后，终端接入恢复正常。详细: 属网络原因，网络恢复后终端接入即恢复正常，目前现象已恢复未再复现，安排回访确认是否再现 |
| Q2024110700172 | 用户自动登录失败 | VDI密码太简单，导致配置同步VDI的密码进行自动登录时，修改密码失败 | 1、关闭windows的密码复杂度要求 2、把VDI的密码设置复杂点 |
| Q2026040701710 | 客户配置了两个ldap，是一个ldap上报的密码错误 | 1、客户配置了两个ldap，是一个ldap上报的密码错误。详细：客户配置了两个LDAP，其中有一个LDAP上报的是密码错误 | 1、删除一个ldap上用户，或者修改ldap上密码。详细: 删除一个LDAP上的用户，或者修改LDAP上的密码 |

