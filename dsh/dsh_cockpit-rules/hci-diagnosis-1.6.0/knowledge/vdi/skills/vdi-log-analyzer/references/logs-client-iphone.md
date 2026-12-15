# iphone客户端 日志知识库

> 本文档由平台架构文档 `references/client-platform-iPhone.md` 的"日志文件"章节抽取并补充而成；
> §3.9 业务链路关键节点日志依据 `references/client-iPhone-业务流程.md`（VDI5.9.6R1，源码核对）整合。
> 用途：指导 LLM 在排障时按本端类型分析问题相关日志。

> **重要事实**：iOS 客户端**仅支持 RDP 协议**，**不支持 TGS / spice / NGS（FreeRDP 衍生） / SDX 协议**。独享桌面与 sbc1 远程应用统一走基于 rdesktop 改造的 RDP 客户端；**不支持 sbc2 远程应用 / pc 工作站资源**，相关链路不接入；**不支持 USB 重定向**（iOS 沙箱限制，无 USB Host API）。
> **TAG 约定**：iOS EasyConn 使用 `Logger` 单例 + `dbg/info/ERROR(MODULE_*, fmt, ...)` 宏；rdesktop 内核（C）使用 `fprintf(stderr, ...)` 重定向到 `EasyConn.log`；L3VPN 写入 `L3VPN.log`。

## 1. 日志目录结构

> 本节由「1.1 布局树（顶层分区）+ 1.2 目录规则表（行自包含，含完整相对路径）」组成。

所有日志文件默认存放在应用沙盒 Documents 目录下的 App Group 共享存储。

### 1.1 布局

```
<App Group 共享存储>/Documents/
├── EasyConn.log          # 主日志文件（记录所有模块日志）
├── EasyConn.bak.log      # 主日志备份文件
├── Crash.log             # 崩溃日志文件
├── L3VPN.log             # L3VPN 模块日志
└── L3VPN.bak.log         # L3VPN 模块日志备份
```

### 1.2 目录规则表

| 目录（完整相对路径） | 日志文件 | 用途 | 读取方式 |
| --- | --- | --- | --- |
| `<App Group 共享存储>/Documents/` | `EasyConn.log` | 主日志文件（记录所有模块日志） | 文本 |
| `<App Group 共享存储>/Documents/` | `EasyConn.bak.log` | 主日志备份文件 | 文本 |
| `<App Group 共享存储>/Documents/` | `Crash.log` | 崩溃日志文件 | 文本 |
| `<App Group 共享存储>/Documents/` | `L3VPN.log` | L3VPN 模块日志 | 文本 |
| `<App Group 共享存储>/Documents/` | `L3VPN.bak.log` | L3VPN 模块日志备份 | 文本 |

> 说明：iOS 应用沙盒目录由系统分配，无固定绝对路径；取日志需通过 iTunes 文件共享、Xcode 设备日志下载或应用内导出。App Group 共享存储用于主应用与 PacketTunnel（VPN 隧道扩展）共享日志。

## 2. 日志文件清单

| 日志文件 | 所属模块 | 格式 | 说明 |
|---|---|---|---|
| EasyConn.log | 全模块（通用） | "时间 模块名: 日志内容" | 主日志文件，记录所有模块日志 |
| EasyConn.bak.log | 全模块（通用） | "时间 模块名: 日志内容" | 日志备份文件 |
| Crash.log | 崩溃捕获 | 崩溃堆栈信息 | 崩溃日志文件 |
| L3VPN.log | L3VPN | "时间 模块名: 日志内容" | L3VPN 模块日志 |
| L3VPN.bak.log | L3VPN | "时间 模块名: 日志内容" | L3VPN 日志备份 |

> 日志模块定义（Logger.h）：MODULE_RESOURCE（资源）、MODULE_CONFIGURATION（配置）、MODULE_TIMEQUERY（TimeQuery）、MODULE_LINE（选路）、MODULE_AUTH（认证）、MODULE_SETTINGS（设置）、MODULE_REMOTE_DESKTOP（远程桌面）、MODULE_REMOTE_APP（远程应用）、MODULE_ABOUT（关于）、MODULE_SERVICE_STATUS（服务状态）、MODULE_NETWORK（网络）、MODULE_COMMON（公共通用）、MODULE_LOGOUT（注销）、MODULE_SRAP（SRAP）、MODULE_OPENSSL（OpenSSL）、MODULE_EASYFILE（EasyFile）、MODULE_EIM（EIM）、MODULE_DATABASE（数据库）、MODULE_L3VPN（L3VPN）、MODULE_AUTHOR（授权）、MODULE_MESSAGEMANAGER（消息传递）、MODULE_SHAREDLOGIN（aWork 共享登录）。排障时按模块名过滤定位。

## 3. 关键日志列表

按问题类别组织（基于源文档 `## 功能列表` 章节分类）：

### 3.1 登录认证问题

- 看日志：`EasyConn.log`（过滤 `MODULE_AUTH` / `MODULE_AUTHOR` / `MODULE_LINE`）
- 关键字：`PasswordAuth` / `CertAuth` / `SmsAuth` / `TokenAuth` / `RadiusAuth` / `HardIDAuth` / `TotpAuth` / `AuthorAuth` / `CodeAuth` / `TWFAuth` / `Authentication` / `Randcode`
- 关注：认证失败错误码、令牌校验失败、Radius 服务器无响应、证书校验失败、多因素流程中断

### 3.2 远程桌面 / 显示问题

- 看日志：`EasyConn.log`（过滤 `MODULE_REMOTE_DESKTOP` / `MODULE_REMOTE_APP` / `MODULE_SRAP`）
- 关键字：`RDInstance` / `RDCView` / `rdesktop` / `rdp` / `tcp` / `secure` / `orders` / `bitmap` / `cache` / `mppc` / `jpeg` / `RDCKeyBoardController` / `RDCCursorController`
- 关注：RDP 连接失败、画面不渲染/花屏、分辨率异常、位图压缩解压失败、心跳超时断开、重连失败

### 3.3 虚拟通道 / USB 外设问题

- 看日志：`EasyConn.log`（过滤 `MODULE_REMOTE_DESKTOP` / `MODULE_EIM`）
- 关键字：`cliprdr`（剪贴板）/ `rdpsnd`（声音重定向）/ `EimChannel`（即时消息）/ `RemoteApp` / `RDCAppController` / `srap` / `secsrap`
- 关注：剪贴板同步失败、声音重定向无声、即时消息通道断开、远程应用窗口不显示

### 3.4 网络问题

- 看日志：`EasyConn.log`（过滤 `MODULE_NETWORK` / `MODULE_OPENSSL` / `MODULE_LINE`）+ `L3VPN.log`
- 关键字：`OpenSslTcp` / `OpenSslVpn` / `HttpRequest` / `SingleLineHandler` / `MultiLineHandler` / `WebAgentHandler` / `LineHandler` / `safe_key`（国密）/ `ad_proxy` / `tcp` / `IPV6`
- 关注：TCP/SSL 连接失败、VPN 隧道建立失败、线路探测失败、HTTP 请求超时、PPTP/L2TP 探测失败、OpenSSL 握手错误

### 3.5 资源管理 / 文件管理问题

- 看日志：`EasyConn.log`（过滤 `MODULE_RESOURCE` / `MODULE_EASYFILE` / `MODULE_DATABASE`）
- 关键字：`DataController` / `ResourceManager` / `WebVisitor` / `RDPVisitor` / `PPTPVisitor` / `L2TPCsViewController` / `EsFileListViewController` / `LocalFM` / `CloudFM` / `TransferFM` / `EasyFileManager`
- 关注：资源列表拉取失败、资源分组显示异常、文件上传/下载失败、传输任务暂停/恢复失败、文件预览失败

### 3.6 配置 / 设置问题

- 看日志：`EasyConn.log`（过滤 `MODULE_CONFIGURATION` / `MODULE_SETTINGS`）
- 关键字：`SettingManager` / `SettingInfo` / `SystemConfiguration` / `SystemResource` / `VpnInfo` / `UserSetting` / `PasswdEditViewController` / `RemoteRcConfViewController`
- 关注：配置读取/保存失败、plist 文件解析失败、VPN 信息丢失、密码修改失败、远程桌面参数配置不生效

### 3.7 崩溃 / 启动问题

- 看日志：`Crash.log` + `EasyConn.log`（过滤 `MODULE_COMMON` / 无模块名崩溃行）
- 关键字：`EasyConnAppDelegate` / `main.m` / `UIApplicationMain` / `uncaught exception` / `signal` / `NSException`
- 关注：启动闪退、推送注册失败、URL Scheme 处理崩溃、文件导入崩溃、钉钉拉起失败

### 3.8 共享登录 / 第三方拉起问题

- 看日志：`EasyConn.log`（过滤 `MODULE_SHAREDLOGIN` / `MODULE_MESSAGEMANAGER` / `MODULE_AUTH`）
- 关键字：`ShareLogin` / `aWork` / `CodeAuth` / `钉钉` / `URL Scheme`
- 关注：第三方应用拉起登录失败、共享登录态丢失、URL Scheme 解析失败

### 3.9 业务链路关键节点日志（按链路索引）

> 本节按业务链路索引 iPhone 客户端的关键节点日志，依据 `client-iPhone-业务流程.md`（18 条链路）整合。**iOS 仅支持 RDP 协议**，独享桌面与 sbc1 远程应用统一走 rdesktop + SRAP；sbc2 / pc 工作站资源不接入（链路 7 在 iPhone 上无日志）；USB 重定向不支持。日志通过 `Logger` 单例 + `dbg/info/ERROR(MODULE_*, fmt, ...)` 宏写入 `EasyConn.log`；rdesktop 内核 C 代码用 `fprintf(stderr, ...)` 重定向到 `EasyConn.log`；L3VPN 写 `L3VPN.log`。
>
> **模块 TAG**：`MODULE_LINE`（"Line"）/ `MODULE_NETWORK`（"Network"）/ `MODULE_CONF`（"Conf"）/ `MODULE_AUTH`（"Auth"）/ `MODULE_AUTHOR`（"Author"）/ `MODULE_RESOURCE`（"Resource"）/ `MODULE_REMOTE_DESKTOP`（"RDP"）/ `MODULE_REMOTE_APP`（"RAPP"）/ `MODULE_SRAP`（"SRAP"）/ `MODULE_EIM`（"EIM"）/ `MODULE_EASYFILE`（"EasyFile"）/ `MODULE_SERVICE_STATUS`（"Service"）/ `MODULE_LOGOUT`（"Logout"）/ `MODULE_OPENSSL`（"OpenSSL"）/ `MODULE_L3VPN`（"L3VPN"）/ `MODULE_SHAREDLOGIN`（"ShareLogin"）。
>
> **csp 接口清单**：`/por/login_auth.csp`、`/por/login_psw.csp`、`/por/login_sms1.csp`、`/por/login_sms.csp`、`/por/post_sms.csp`、`/por/login_token.csp`、`/por/login_radius.csp`、`/por/login_cert.csp`、`/por/login_hid.csp`、`/por/submithid.csp`、`/por/login_totp.csp`、`/por/totp_get_param.csp`、`/por/login_dingtalk.csp`、`/por/emm_auth.csp`、`/por/check_emm.csp`、`/por/rclist.csp`、`/por/udm_rclist.csp`、`/por/conf.csp`、`/por/rand_code.csp`、`/por/logout.csp`、`/por/changepwd.csp`、`/com/PhoneModule.xml` 等。
>
> **VDI 控制协议**：与 VDC tsmanager 通信，魔数 "VDI"，命令 `CM_QUERY_RES=0xF101`，TLS-like 自定义握手 + RC4 会话密钥。

#### 3.9.1 连接 VDC（Service/Line + RDPVisitor + tcmgr）

| 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|------|
| 选路 | `info(MODULE_LINE, @"select line success, domain=<d>, realry=<r>")` | `ERROR(MODULE_LINE, @"selectLineError isSelectLineSuccess=false, errorCode=<code>")` | Service/Line |
| DNS / Reachability | `info(MODULE_NETWORK, @"network reachable, flags=<flags>")` | `ERROR(MODULE_REMOTE_DESKTOP, @"getaddrinfo failed.")` / `ERROR(MODULE_REMOTE_DESKTOP, @"Reachability create failed.")` | RDPVisitor 触发 |
| 登录前配置 | `info(MODULE_CONF, @"get login_auth success, authType=<n>, rndImg=<b>")` | `ERROR(MODULE_CONF, @"get login_auth failed, code=<n>")` | `/por/login_auth.csp` |
| 全局配置 | `info(MODULE_CONF, @"get conf success, desk policy loaded")` | `ERROR(MODULE_CONF, @"get conf failed")` | `/por/conf.csp`（DeskPolicy 由 SystemConfiguration 解析，**非 `policy.csp`**） |
| tcmgr 长连接 | `info(MODULE_SERVICE_STATUS, @"tcmgr long connection established, sid=<sid>")` | `ERROR(MODULE_SERVICE_STATUS, @"tcmgr connect failed")` | mod_twf + tcmgrd |
| 心跳保持 | HeartBeatRequest / Reply 周期收发 | 心跳超时 → 重连 | iOS background 限制 |
| 后台重连 | `info(MODULE_SERVICE_STATUS, @"bg reconnect after <n>s")` | `ERROR(MODULE_SERVICE_STATUS, @"bg mode disabled, wait foreground")` | background mode |

异常：域名解析失败 / TCCM 握手失败（DENY/ONLINE/MAXTC）/ iOS 后台限制 / 网络切换（Wi-Fi ↔ Cellular 触发 SCNetworkReachability）/ tcmgr 长连接断开自动重连（最多 3 次）。

#### 3.9.2 升级更新（PhoneModule.xml → App Store）

| 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|------|
| 检查版本 | `info(MODULE_CONF, @"Update: local=<v>, server min=<v>")` | `ERROR(MODULE_CONF, @"Update: check failed, code=<n>")` | `/com/PhoneModule.xml` |
| 强制升级 | `info(MODULE_CONF, @"Update: force upgrade required, current=<v>, min=<v>")` | - | - |
| 跳转 App Store | `info(MODULE_CONF, @"Update: open App Store, url=<url>")` | `ERROR(MODULE_CONF, @"Update: open App Store failed")` | `[[UIApplication sharedApplication] openURL:]` |
| 用户取消 | `info(MODULE_CONF, @"Update: user cancel, will quit")` | - | - |

异常：App Store 不可用 / 版本兼容但建议升级 / iOS 系统版本过低。

#### 3.9.3 登录认证（Authentication + 各 Auth 子类）

| 关键节点 | 成功日志（MODULE_AUTH） | 失败日志 | 备注 |
|---------|---------|---------|------|
| 结果解析 | `dbg(MODULE_AUTH, @"auth result:%@", result)` | - | Authentication.m |
| 解析失败 | - | `authFailure(kAuthFailure, message=@"auth_failure")` | AuthResponse nil |
| 网络错误 | - | `authFailure(kAuthFailure, message=@"loging_net_failure")` | NSError |
| 下一认证 | `delayCallShouldNextAuth: nextAuth=<n>` | - | 嵌套（如 psw → sms） |
| 认证成功 | `delayCallAuthSuccess: code=<n>` | - | 延时 0.5s 调用 |
| 图形码触发 | 检测 msg 含 "验证码" / "校验码" / "SMS Password" / "Word verification" | - | 启用 RndImg |
| 密码策略 | 检测 msg 含 `Location=https://.../por/perinfo.csp?pwp_errorcode=<n>` | - | 弹密码修改页 |
| 密码认证 | `info(MODULE_AUTH, @"password auth send, user=<u>")` | `ERROR(MODULE_AUTH, @"password auth failed")` | PasswordAuth → `/por/login_psw.csp` |
| 短信发送 | `info(MODULE_AUTH, @"sms code sent, phone=<masked>")` | `dbg(MODULE_NETWORK, @"request SmsCountdown failed, reason=<r>")` | SmsAuth:67 → `/por/post_sms.csp` |
| 短信验证 | `info(MODULE_AUTH, @"sms auth success")` | `ERROR(MODULE_AUTH, @"sms code invalid")` | `/por/login_sms1.csp` |
| 令牌认证 | `info(MODULE_AUTH, @"token auth send")` | `ERROR(MODULE_AUTH, @"token auth failed")` | TokenAuth → `/por/login_token.csp` |
| RADIUS | `info(MODULE_AUTH, @"radius auth send")` | `ERROR(MODULE_AUTH, @"radius auth failed")` | RadiusAuth → `/por/login_radius.csp` |
| 证书认证 | `info(MODULE_AUTH, @"cert auth send")` | `ERROR(MODULE_AUTH, @"cert auth failed")` | CertAuth → `/por/login_cert.csp` |
| 硬 ID 收集 | `info(MODULE_AUTH, @"hardid collect, hid=<hid>")` | `ERROR(MODULE_AUTH, @"hardid collect failed")` | HardIDAuth → `/por/submithid.csp` |
| 硬 ID 认证 | `info(MODULE_AUTH, @"hardid auth success")` | `ERROR(MODULE_AUTH, @"hardid auth failed")` | `/por/login_hid.csp` |
| TOTP 取参 | `info(MODULE_AUTH, @"totp get param success")` | `ERROR(MODULE_AUTH, @"totp get param failed")` | TotpAuth → `/por/totp_get_param.csp` |
| TOTP 提交 | `info(MODULE_AUTH, @"totp auth success")` | `ERROR(MODULE_AUTH, @"totp invalid")` | `/por/login_totp.csp` |
| 钉钉 Code | `info(MODULE_AUTH, @"code auth send")` | `ERROR(MODULE_AUTH, @"code auth failed")` | CodeAuth → `/por/login_dingtalk.csp` |
| EMM 网络错 | - | `dbg(MODULE_AUTH, @"author auth get nserror result.")` | AuthorAuth:109 |
| EMM XML 错 | - | `dbg(MODULE_AUTH, @"author auth xml read error.")` / `@"author auth xml don't contain Auth."` / `@"author Auth map don't contain AuthInfo"` | AuthorAuth:120/129/137 |
| EMM 签名错 | - | `dbg(MODULE_AUTH, @"author sign error:%d.", ret)` | AuthorAuth:160 |
| EMM authInfo | - | `dbg(MODULE_AUTH, @"author authInfoStr xml read error.")` | AuthorAuth:167 |
| 修改密码 | `info(MODULE_LOGOUT, @"change psw success")` | `ERROR(MODULE_LOGOUT, @"change psw failed, code=<n>")` | `/por/changepwd.csp?cknote=0` |
| 注销 | `info(MODULE_LOGOUT, @"logout success")` | `ERROR(MODULE_LOGOUT, @"logout failed")` | `/por/logout.csp` |

异常：密码错误 / 账号锁定 / TOTP 时钟漂移 / 图形码启用 / 密码策略触发 / **iOS 不支持 USBKey 物理证书**（仅支持软件证书 P12）/ 多级认证嵌套（`haveNextAuth=1` + `nextAuth=<type>`，延时 1s 调用 `shouldNextAuth`）。

#### 3.9.4 获取资源列表（ResourceVisitor）

| 关键节点 | 成功日志（MODULE_RESOURCE） | 失败日志 | 备注 |
|---------|---------|---------|------|
| 拉取 | `info(MODULE_RESOURCE, @"get list success, count=<n>")` | `ERROR(MODULE_RESOURCE, @"get list failed, code=<n>")` | `/por/rclist.csp` |
| 分组 | `info(MODULE_RESOURCE, @"group desktop=<n>, rapp=<n>")` | - | iPhone 仅显示 desktop 与 rapp 两组，sbc2 / pc 工作站过滤 |
| 缓存 | `info(MODULE_RESOURCE, @"cache list, expire=<n>")` | - | 本地缓存（ResourceManager） |
| 图标下载 | `info(MODULE_RESOURCE, @"icon download, rc=<id>")` | `ERROR(MODULE_RESOURCE, @"icon download failed, rc=<id>")` | IconDownloader |
| UDM 资源 | `info(MODULE_RESOURCE, @"udm rclist success, count=<n>")` | `ERROR(MODULE_RESOURCE, @"udm rclist failed")` | `/por/udm_rclist.csp` |

异常：token 失效（401 重登）/ 空列表 / 网络抖动（本地缓存）/ sbc2 / pc 工作站过滤。

#### 3.9.5 访问独享桌面资源（RDP — RDPVisitor + VDesktopQuery + rdesktop）

| 关键节点 | 成功日志（MODULE_REMOTE_DESKTOP / MODULE_SRAP） | 失败日志 | 备注 |
|---------|---------|---------|------|
| 资源 ID | `info(MODULE_REMOTE_DESKTOP, @"Visit resource id is: %@", strRcId)` | - | RDPVisitor.m |
| DNS 解析 | `info(MODULE_REMOTE_DESKTOP, @"getaddrinfo success, host=<h>")` | `dbg(MODULE_REMOTE_DESKTOP, @"%@ getIPWithHostName errer: getaddrinfo failed.", host)` | VDesktopQuery.m |
| VDI 控制连接 | `info(MODULE_REMOTE_DESKTOP, @"vdesktop socket connect success")` | `dbg(MODULE_REMOTE_DESKTOP, @"%@ vdConnect errer: getaddrinfo failed.", ipv4)` | VDesktopQuery.m |
| 取配置 | `info(MODULE_REMOTE_APP, @"Remote application get configure success.")` + `info(MODULE_REMOTE_APP, @"The remote server ip is %@,and port is %d.", host, port)` | `ERROR(MODULE_REMOTE_APP, @"Remote application get configure failed: %d!", err)` | RDPVisitor.m（桌面与应用共用日志路径） |
| SpiceRc 资源 | （`SpiceRc=1` 时 `bUseSrap=YES`，启用 SRAP 代理走 RDP 隧道，不接 spice） | - | RDPVisitor.m / VDesktopQuery.m |
| asyncsocket | `info(MODULE_REMOTE_DESKTOP, @"asyncsocket connect success")` | `ERROR(MODULE_REMOTE_DESKTOP, @"asyncsocket connecttohost failed.%d", err)` | RDPVisitor.m |
| rdesktop 握手 | stderr: `RDP: tcp connect success` | stderr: `ERROR: tcp connect failed` | rdesktop.c |
| X.224 / MCS | stderr: `RDP: X.224 connect` → `MCS connect` | stderr: `ERROR: X.224 connect failed` / `ERROR: MCS connect failed` | iso.m / mcs.c |
| NLA / CredSSP | stderr: `CredSSP: negotiate success` | stderr: `ERROR: CredSSP negotiate failed` | secure.m |
| 通道创建 | stderr: `RDP: channel <name> created` | stderr: `ERROR: channel <name> create failed` | channels.m |
| 压缩协商 | `dbg(MODULE_SRAP, @"loss compressor type:%@, Ratio:%@, quality:%@", type, ratio, quality)` | - | RDCController+Session.m |
| 位图压缩类型 | `dbg(MODULE_SRAP, @"bmpCompType:%@, compressorType:%@, cacheType:%@, streamMergeType:%@", ...)` | - | RDCController+Session.m |
| 连接失败 | - | `info(MODULE_REMOTE_DESKTOP, @"instanceFailToConnect try to connect time:%u.", reConnCount)` | RDCController+Connect.m |
| AD 代理 | `dbg(MODULE_REMOTE_DESKTOP, @"default mode try connect ad")` | - | RDInstance.m（`isAdProxy=true`） |
| VDC 代理 | `dbg(MODULE_REMOTE_DESKTOP, @"default mode try connect vdc")` | `dbg(MODULE_REMOTE_DESKTOP, @"set vdc proxy method failed")` | RDInstance.m/861 |
| 窗口主题 | `dbg(MODULE_REMOTE_DESKTOP, @"windowDrags:%u themes:%u windowAnimation:%u fontSmooth:%u", ...)` | - | RDInstance.m |

异常：TCP 不可达 → VDC 代理 / TLS 证书错误（`CertificateValidationManager`）/ NLA 失败降级 / rdesktop 协议版本不匹配（`ERROR: remote server do not support this rdp version.` srap.m）/ 远端不可达（`ERROR: remote server unreachable.` srap.m）/ iOS 屏幕小（手势缩放）/ AD → VDC 代理回退。

#### 3.9.6 访问 sbc1 远程应用资源（RDP + SRAP）

| 关键节点 | 成功日志（MODULE_REMOTE_APP / MODULE_SRAP） | 失败日志 | 备注 |
|---------|---------|---------|------|
| 资源 ID | `info(MODULE_REMOTE_DESKTOP, @"Visit resource id is: %@", strRcId)` | - | RDPVisitor.m |
| 取配置 | `info(MODULE_REMOTE_APP, @"Remote application get configure success.")` + `info(MODULE_REMOTE_APP, @"The remote server ip is %@,and port is %d.", host, port)` | `ERROR(MODULE_REMOTE_APP, @"Remote application get configure failed: %d!", err)` + `ERROR(MODULE_REMOTE_APP, @"错误码是 %d", err)` | RDPVisitor.m/1148/1242/1342 |
| tsmanager | `info(MODULE_REMOTE_APP, @"Get configure from tsmanager.")` | - | RDPVisitor.m |
| asyncsocket | `info(MODULE_REMOTE_APP, @"asyncsocket connect success")` | `ERROR(MODULE_REMOTE_DESKTOP, @"asyncsocket connecttohost failed.%d", err)` | RDPVisitor.m |
| 配置中断 | - | `ERROR(MODULE_REMOTE_APP, @"error occured! number is %d", err)` | RDPVisitor.m/2364 |
| SRAP TCP | `info(MODULE_SRAP, @"srap tcp connect success")` | `ERROR(MODULE_SRAP, @"srap tcp connect failed")` | srap.m |
| srap_send_mvcon | `info(MODULE_SRAP, @"1. srap_send_mvcon")` / `info(MODULE_SRAP, @"srap_send_mvcon serverPid:%u", conn->serverPid)` | - | srap.m / 372 |
| srap_send_logon | `info(MODULE_SRAP, @"2. srap_send_logon")` | - | srap.m |
| srap_recv_logon | `info(MODULE_SRAP, @"3. srap_recv_logon")` + `info(MODULE_SRAP, @"srap_logon_read_core_data serverPid:%u", conn->serverPid)` | `ERROR(MODULE_SRAP, @"srap srap_recv_logon failed")` | srap.m/853/1613 |
| 版本校验 | - | `ERROR(MODULE_SRAP, @"channel:%u, version:%u is not SRAP_PATH_VERSION", channel, version)` | srap.m |
| 数据长度 | - | `ERROR(MODULE_SRAP, @"error data len,length is %d", length)` | srap.m |
| 接收失败 | - | `ERROR(MODULE_SRAP, @"srap_recv_msg recv %u bytes failed", length)` / `ERROR(MODULE_SRAP, @"srap_recv_msg msgType=%u failed", msgType)` | srap.m/776 |
| 远端不可达 | - | `ERROR(MODULE_SRAP, @"remote server unreachable.")` | srap.m |
| 版本不支持 | - | `ERROR(MODULE_SRAP, @"remote server do not support this rdp version.")` | srap.m |
| 参数无效 | - | `ERROR(MODULE_SRAP, @"client data contain invalib param.")` | srap.m |
| 未知错误 | - | `ERROR(MODULE_SRAP, @"unknow error,errCode:%d.", errCode)` | srap.m |
| 收包头 | - | `ERROR(MODULE_SRAP, @"g_fun_vpn.recv packet header failed")` / `ERROR(MODULE_SRAP, @"Bad packet header")` / `ERROR(MODULE_SRAP, @"receive packet failed")` | srap.m/1530/1539 |
| 消息类型 | - | `ERROR(MODULE_SRAP, @"recv msg type:%u != %u", type, msgType)` | srap.m |
| 重连 | `info(MODULE_REMOTE_DESKTOP, @"instanceFailToConnect try to connect time:%u.", reConnCount)` | - | RDCController+Connect.m |

异常：NLA 认证失败降级 / sbc1 服务器繁忙（"会话数达上限"）/ 应用启动失败（SfRemoteAppAgent 错误码）/ 网络抖动自动重连 / SRAP 版本不匹配（srap.m）提示升级。

#### 3.9.7 访问 sbc2 / pc 工作站资源

> **不支持**：iPhone 不启用 SDX 协议，不接入 sbc2 远程应用 / pc 工作站资源。资源列表中出现这两类资源时，iPhone 端过滤不展示，**无对应业务链路、无日志输出**。`proto_remoteapp.h` 中 SBC2.0 / NGS2 字段（`nNgs2Port` / `szCheckCode` / `SDX_SBC_CHECKCODE_LEN`）仅用于解析 VDC 下发的 error message。

#### 3.9.8 独享桌面 VDC 代理（RDInstance 自动回退）

| 关键节点 | 成功日志（MODULE_REMOTE_DESKTOP） | 失败日志 | 备注 |
|---------|---------|---------|------|
| AD 代理尝试 | `dbg(MODULE_REMOTE_DESKTOP, @"default mode try connect ad")` | - | RDInstance.m（`isAdProxy=true`） |
| VDC 代理尝试 | `dbg(MODULE_REMOTE_DESKTOP, @"default mode try connect vdc")` | `dbg(MODULE_REMOTE_DESKTOP, @"set vdc proxy method failed")` | RDInstance.m/861（`isAdProxy=false`） |
| 代理连接 | `info(MODULE_REMOTE_DESKTOP, @"proxy connect success, ip=<ip>, port=<port>")` | `ERROR(MODULE_REMOTE_DESKTOP, @"proxy connect failed, errno=<n>")` | rdesktop.c |
| 协议握手 | `info(MODULE_REMOTE_DESKTOP, @"rdp link ok via proxy")` | `ERROR(MODULE_REMOTE_DESKTOP, @"rdp link failed via proxy")` | - |

异常：proxy 不可达 / proxy 超时（重试 3 次）/ AD 代理（`isAdProxy=true`）/ VDC 代理（`isAdProxy=false`）。

#### 3.9.9 sbc1 VDC 代理

| 关键节点 | 成功日志（MODULE_SRAP / MODULE_REMOTE_APP） | 失败日志 | 备注 |
|---------|---------|---------|------|
| 切换 | `info(MODULE_REMOTE_APP, @"direct connect failed, switch to proxy")` | - | - |
| 连接 | `info(MODULE_SRAP, @"proxy connect success")` | `ERROR(MODULE_SRAP, @"proxy connect failed")` | RDP proxy |

异常：proxy 端口被占用（vdc 动态分配）/ proxy 中断触发断线重连。

#### 3.9.10 会话连接 / 重连

| 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|------|
| 断线探测 | `info(MODULE_REMOTE_DESKTOP, @"connection lost, errno=<n>")` | - | select 超时 + Reachability |
| 重连尝试 | `info(MODULE_REMOTE_DESKTOP, @"instanceFailToConnect try to connect time:%u.", reConnCount)` | - | RDCController+Connect.m |
| 重连发起 | `info(MODULE_REMOTE_DESKTOP, @"reconnect start, sid=<sid>")` | - | - |
| RDP 重连 | `info(MODULE_REMOTE_DESKTOP, @"rdp reconnect success")` | `ERROR(MODULE_REMOTE_DESKTOP, @"rdp reconnect failed")` | X.224/MCS 重新握手 |
| SRAP 重连 | `info(MODULE_SRAP, @"srap reconnect success")` | `ERROR(MODULE_SRAP, @"srap reconnect failed")` | srap_send_mvcon → srap_send_logon → srap_recv_logon |
| 显示恢复 | `info(MODULE_REMOTE_DESKTOP, @"display restored")` | `ERROR(MODULE_REMOTE_DESKTOP, @"display restore failed")` | RDCView 重新渲染 |
| 失败上限 | - | `info(MODULE_REMOTE_DESKTOP, @"showDisConnect, reConnCount over limit")` | RDCController+Connect.m |
| iOS 后台重连 | `info(MODULE_SERVICE_STATUS, @"bg reconnect start")` | `ERROR(MODULE_SERVICE_STATUS, @"bg reconnect blocked, wait foreground")` | background mode |
| 网络切换 | `info(MODULE_NETWORK, @"network reachable, flags=<flags>")` | - | SCNetworkReachability 回调 |

异常：重连超时（30s 内未恢复 → "会话已断开"）/ iOS 后台未配置 background mode 立即冻结 / 跨 vdc 迁移需重建会话（不支持 spice migrations）。

#### 3.9.11 显示链路（RDP bitmap / orders → CoreGraphics）

| 关键节点 | 成功日志（MODULE_SRAP / MODULE_REMOTE_DESKTOP） | 失败日志 | 备注 |
|---------|---------|---------|------|
| 通道建立 | `info(MODULE_REMOTE_DESKTOP, @"display channel created")` | `ERROR(MODULE_REMOTE_DESKTOP, @"display channel failed")` | rdesktop channels |
| 位图解压 | - | `dbg(MODULE_SRAP, @"decompress jpeg failed.")` | ui_stubs.m |
| 位图分配 | - | `dbg(MODULE_SRAP, @"RDP_BITMAP malloc failed.")` | ui_stubs.m/1483/1494 |
| 位图合并 | - | `dbg(MODULE_SRAP, @"ui_merger_bitmaps otherMap is null")` / `dbg(MODULE_SRAP, @"child bitmap bounds is not in mainMap.")` | ui_stubs.m/1442/1475 |
| JPEG 数据 | - | `dbg(MODULE_SRAP, @"ui create bitmap jpegData failed.")` | ui_stubs.m |
| bitmap malloc | - | `dbg(MODULE_SRAP, @"bitmapData malloc failed.")` | RDCBitmap.m |
| CGContext | - | `dbg(MODULE_SRAP, @"CGBitmapContextCreate failed.")` | RDCBitmap.m |
| select 错误 | - | `dbg(MODULE_REMOTE_DESKTOP, @"select: error num = %d", errno)` / `dbg(MODULE_REMOTE_DESKTOP, @"select: %d, %s", errno, err_msg)` | ui_stubs.m/1220 |
| 内存警告 | `dbg(MODULE_REMOTE_DESKTOP, @"scrollview.............ReceiveMemoryWarning........")` | - | RDCScrollView.m |
| tip 警告 | `dbg(MODULE_REMOTE_DESKTOP, @"tip view receive memory warning.")` | - | RDCTipView.m |
| 压缩参数 | `dbg(MODULE_SRAP, @"loss compressor type:%@, Ratio:%@, quality:%@", type, ratio, quality)` + `dbg(MODULE_SRAP, @"bmpCompType:%@, compressorType:%@, cacheType:%@, streamMergeType:%@", ...)` | - | RDCController+Session.m/87 |
| 旋转 | `info(MODULE_REMOTE_DESKTOP, @"Begin Rotate width:%d height:%d", w, h)` + `info(MODULE_REMOTE_DESKTOP, @"rotateOrientationSrap bSrapAutoRotation:%u bSrapSwithOri:%u", ...)` | - | RDCController+Rotate.m/478 |
| 远程应用旋转 | `info(MODULE_REMOTE_APP, @"didRetationResult..selfAdapterDirect:%d lastOrientation:%d", ...)` + `info(MODULE_REMOTE_APP, @"isSrapResolutionNext selfAdapterDirect:%u lastSrapOrientation:%u device:%u", ...)` | - | RDCController+Rotate.m/406 |

异常：解码失败丢帧 / JPEG 解压失败跳过 / 内存警告释放资源 / CoreGraphics 强制使用 / 带宽不足自适应压缩 / iOS GPU 压力动态降分辨率 / **mix264 / spice 3D 不接入**（mix264 是 spice 体系专用）。

#### 3.9.12 键盘输入（UIKeyCommand + UITextInput + EIM）

| 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|------|
| 蓝牙键盘事件 | `info(MODULE_REMOTE_DESKTOP, @"BTKeyboard: key down, code=<n>, modifiers=<m>")` | - | UIKeyCommand |
| 软键盘 | `info(MODULE_REMOTE_DESKTOP, @"IMEInput: insert text, str=<str>")` | - | UITextInput |
| scancode 发送 | `info(MODULE_REMOTE_DESKTOP, @"send scancode, code=<n>, flags=<f>")` | `ERROR(MODULE_REMOTE_DESKTOP, @"send scancode failed")` | RDInstance.sendScancode |
| Ctrl+Alt+Del | `info(MODULE_REMOTE_DESKTOP, @"send CTRL+ALT+DELETE")` | - | RDInstance.sendCTRLALTDELETE |
| Win 键 | `info(MODULE_REMOTE_DESKTOP, @"send WINKEY")` | - | RDInstance.sendWINKEY |
| EIM 通道 | `info(MODULE_EIM, @"eim composition, str=<str>")` | - | EIM 通道 |
| server 注入 | `info(MODULE_REMOTE_DESKTOP, @"VDAgent: key event injected, code=<n>")` | `ERROR(MODULE_REMOTE_DESKTOP, @"VDAgent: key event inject failed")` | server 端 |

异常：通道阻塞丢事件 / IME composition 异步 / iOS 软键盘遮挡视图 / iOS 不支持系统级快捷键拦截。

#### 3.9.13 鼠标输入（触摸手势模拟）

| 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|------|
| 单指点击 | `info(MODULE_REMOTE_DESKTOP, @"TouchGesture: single tap, x=<x>, y=<y>")` | - | 左键 |
| 双指点击 | `info(MODULE_REMOTE_DESKTOP, @"TouchGesture: double tap, x=<x>, y=<y>")` | - | 右键 |
| 双指拖动 | `info(MODULE_REMOTE_DESKTOP, @"TouchGesture: two-finger pan, dx=<dx>, dy=<dy>")` | - | 滚轮 |
| 单指拖动 | `info(MODULE_REMOTE_DESKTOP, @"TouchGesture: pan move, x=<x>, y=<y>")` | - | 鼠标移动 |
| 坐标映射 | `info(MODULE_REMOTE_DESKTOP, @"TouchGesture: map coord, src=(<x>,<y>), dst=(<x>,<y>)")` | - | 分辨率映射 |
| 通道发送 | `info(MODULE_REMOTE_DESKTOP, @"send mouse event, btn=<b>, x=<x>, y=<y>")` | `ERROR(MODULE_REMOTE_DESKTOP, @"send mouse failed")` | RDInstance.sendInput |
| server 注入 | `info(MODULE_REMOTE_DESKTOP, @"VDAgent: mouse event injected, btn=<b>")` | `ERROR(MODULE_REMOTE_DESKTOP, @"VDAgent: mouse event inject failed")` | server 端 |

异常：坐标越界 clamp / 通道阻塞合并事件 / iOS 手势冲突 / 缩放模式影响坐标映射。

#### 3.9.14 音频播放（rdpsnd → CoreAudio AudioUnit）

| 关键节点 | 成功日志（MODULE_REMOTE_DESKTOP / MODULE_SRAP） | 失败日志 | 备注 |
|---------|---------|---------|------|
| 通道建立 | `info(MODULE_REMOTE_DESKTOP, @"rdpsnd channel created")` | `ERROR(MODULE_REMOTE_DESKTOP, @"rdpsnd channel failed")` | rdpsnd |
| 接收数据 | `info(MODULE_REMOTE_DESKTOP, @"recv sound, size=<n>, fmt=<fmt>")` | `ERROR(MODULE_REMOTE_DESKTOP, @"recv sound failed")` | - |
| 解码 | `info(MODULE_REMOTE_DESKTOP, @"decode sound, codec=<codec>, samples=<n>")` | `ERROR(MODULE_REMOTE_DESKTOP, @"decode sound failed")` | PCM/AAC/DPCM |
| 渲染 | `info(MODULE_REMOTE_DESKTOP, @"AudioUnit: render, latency=<ms>")` | `ERROR(MODULE_REMOTE_DESKTOP, @"AudioUnit: render failed")` | CoreAudio |
| 设备切换 | `info(MODULE_REMOTE_DESKTOP, @"AudioSession: route change, reason=<n>")` | - | AVAudioSession |
| RDPSound 状态 | `info(MODULE_REMOTE_DESKTOP, @"RDPSound playing active")` | - | RDInstance.isRDPSoundPlaying |
| 后台播放 | `info(MODULE_SERVICE_STATUS, @"AudioUnit: bg mode active, keep playing")` | `ERROR(MODULE_SERVICE_STATUS, @"AudioUnit: bg mode disabled, paused")` | background mode=audio |

异常：AudioUnit 不可用降级到 AVAudioPlayer / 延迟过高动态调整缓冲区 / 采样率不匹配重采样 / iOS 静音模式提示 / 蓝牙耳机延迟增大缓冲 / 后台播放需 background mode=audio。

#### 3.9.15 音频录音（audin → CoreAudio capture）

| 关键节点 | 成功日志（MODULE_REMOTE_DESKTOP） | 失败日志 | 备注 |
|---------|---------|---------|------|
| 权限请求 | `info(MODULE_REMOTE_DESKTOP, @"AudioRecorder: request permission, granted=<bool>")` | `ERROR(MODULE_REMOTE_DESKTOP, @"AudioRecorder: permission denied")` | NSMicrophoneUsageDescription |
| 设备打开 | `info(MODULE_REMOTE_DESKTOP, @"AudioRecorder: mic open, fmt=<fmt>")` | `ERROR(MODULE_REMOTE_DESKTOP, @"AudioRecorder: mic open failed, errno=<n>")` | AVAudioSession |
| 采集 | `info(MODULE_REMOTE_DESKTOP, @"AudioRecorder: capture pcm, size=<n>")` | `ERROR(MODULE_REMOTE_DESKTOP, @"AudioRecorder: capture failed")` | - |
| 编码 | `info(MODULE_REMOTE_DESKTOP, @"AudioRecorder: encode audio, codec=<codec>")` | `ERROR(MODULE_REMOTE_DESKTOP, @"AudioRecorder: encode failed")` | - |
| 通道建立 | `info(MODULE_REMOTE_DESKTOP, @"audin channel created")` | `ERROR(MODULE_REMOTE_DESKTOP, @"audin channel failed")` | audin |
| 通道发送 | `info(MODULE_REMOTE_DESKTOP, @"send audin data, size=<n>")` | `ERROR(MODULE_REMOTE_DESKTOP, @"send audin failed")` | - |
| 时间戳 | `info(MODULE_REMOTE_DESKTOP, @"audin mach_absolute_time, start=<ts>")` | - | audin.m |

异常：无麦克风权限提示不阻塞会话 / iOS 静音模式不影响录音 / iOS 自动 AEC / 编码失败降级 PCM 透传。

#### 3.9.16 剪贴板拷贝（rdpclip → UIPasteboard）

| 关键节点 | 成功日志（MODULE_REMOTE_DESKTOP） | 失败日志 | 备注 |
|---------|---------|---------|------|
| 通道建立 | `info(MODULE_REMOTE_DESKTOP, @"rdpclip channel created")` | `ERROR(MODULE_REMOTE_DESKTOP, @"rdpclip channel failed")` | rdpclip |
| 定时器 | `info(MODULE_REMOTE_DESKTOP, @"clipboardTimer fired, changeCount=<n>")` | - | RDInstance.startClipboardTimer |
| 本地变化 | `info(MODULE_REMOTE_DESKTOP, @"UIPasteboard changed, changeCount=<n>")` | - | UIPasteboard.changeCount |
| 请求格式 | `dbg(MODULE_REMOTE_DESKTOP, @"Clip Request format:%u", format)` | - | RDInstance.m - processClipRequest |
| 发送 | `info(MODULE_REMOTE_DESKTOP, @"send clip, fmt=<fmt>, size=<n>")` | `ERROR(MODULE_REMOTE_DESKTOP, @"send clip failed")` | - |
| 反向同步 | `info(MODULE_REMOTE_DESKTOP, @"recv clip from server, fmt=<fmt>, size=<n>")` | - | server → client |
| 图片 | `info(MODULE_REMOTE_DESKTOP, @"clip image, w=<w>, h=<h>, size=<n>")` | - | UIImage ↔ CF_DIB |
| 正在发送 | `info(MODULE_REMOTE_DESKTOP, @"bSendingClipData=YES, 切屏阻塞")` | - | RDInstance.bSendingClipData |
| 文件不支持 | - | `ERROR(MODULE_REMOTE_DESKTOP, @"file clip not supported on iOS")` | iOS 限制 |

异常：策略禁止 / **iOS 不支持文件剪贴板**（仅文本 / 图片）/ 跨平台格式转换 / iOS 14+ 剪贴板访问需用户确认 / 发送中切屏阻塞避免数据丢失。

#### 3.9.17 虚拟打印（AirPrint 重定向 — rdpdr printer）

| 关键节点 | 成功日志（MODULE_REMOTE_DESKTOP） | 失败日志 | 备注 |
|---------|---------|---------|------|
| 枚举打印机 | `info(MODULE_REMOTE_DESKTOP, @"enum airprint printers, count=<n>")` | - | UIPrintInteractionController |
| 通道建立 | `info(MODULE_REMOTE_DESKTOP, @"rdpdr printer channel created")` | `ERROR(MODULE_REMOTE_DESKTOP, @"rdpdr printer channel failed")` | rdpdr / printer.c |
| server 创建 | `info(MODULE_REMOTE_DESKTOP, @"virtual printer created, name=<name>")` | `ERROR(MODULE_REMOTE_DESKTOP, @"virtual printer failed")` | server 端 |
| 任务发送 | `info(MODULE_REMOTE_DESKTOP, @"print job, doc=<name>, size=<n>")` | `ERROR(MODULE_REMOTE_DESKTOP, @"print job failed")` | - |
| 客户端渲染 | `info(MODULE_REMOTE_DESKTOP, @"render print job, printer=<name>, pages=<n>")` | `ERROR(MODULE_REMOTE_DESKTOP, @"render print failed")` | AirPrint |
| 共享名截断 | - | stderr `share name %s truncated to %s` | disk.m（drive 重定向相关） |

异常：无 AirPrint 打印机提示 / iOS 14+ 打印权限首次确认 / 打印任务过大分页传输 / server 端虚拟打印失败降级到文件打印（保存为 PDF）/ printercache 失效重新协商。

#### 3.9.18 磁盘重定向（rdpdr / disk.m）

| 关键节点 | 成功日志（MODULE_REMOTE_DESKTOP） | 失败日志 | 备注 |
|---------|---------|---------|------|
| 通道建立 | `info(MODULE_REMOTE_DESKTOP, @"rdpdr disk channel created")` | `ERROR(MODULE_REMOTE_DESKTOP, @"rdpdr disk channel failed")` | rdpdr / disk.m |
| 共享名 | `info(MODULE_REMOTE_DESKTOP, @"disk share name=<name>")` | stderr `share name %s truncated to %s` | disk.m |
| 文件 IO | `info(MODULE_REMOTE_DESKTOP, @"disk io, op=<op>, path=<path>")` | `ERROR(MODULE_REMOTE_DESKTOP, @"disk io failed, op=<op>")` | CreateFile/ReadFile/WriteFile |

异常：共享名过长截断（disk.m）/ **iOS 沙箱限制仅能映射 App 自身目录** / 文件锁语义不同导致冲突。

#### 3.9.19 常见问题 → 目标日志快速定位表

| 现象 | 重点模块 / TAG | 关键日志关键字 | 目标 csp / 端点 |
|------|---------------|--------------|---------------|
| 启动后无法连接 VDC | MODULE_LINE / MODULE_NETWORK / MODULE_CONF | `selectLineError` / `getaddrinfo failed` / `Reachability create failed` / `get login_auth failed` | `/por/login_auth.csp` |
| tcmgr 长连接断开 | MODULE_SERVICE_STATUS | `tcmgr connect failed` / `bg reconnect` / `bg mode disabled` | tcmgrd |
| 升级检查失败 | MODULE_CONF | `Update: check failed` / `Update: open App Store failed` | `/com/PhoneModule.xml` |
| 密码认证失败 | MODULE_AUTH | `password auth failed` / `auth_failure` / `loging_net_failure` | `/por/login_psw.csp` |
| 短信认证失败 | MODULE_AUTH / MODULE_NETWORK | `sms code invalid` / `request SmsCountdown failed` | `/por/login_sms1.csp` / `/por/post_sms.csp` |
| TOTP 时钟漂移 | MODULE_AUTH | `totp invalid` / `totp get param failed` | `/por/login_totp.csp` / `/por/totp_get_param.csp` |
| 硬 ID 认证失败 | MODULE_AUTH | `hardid collect failed` / `hardid auth failed` | `/por/submithid.csp` / `/por/login_hid.csp` |
| 钉钉拉起失败 | MODULE_AUTH / MODULE_SHAREDLOGIN | `code auth failed` / `ShareLogin` | `/por/login_dingtalk.csp` |
| EMM 授权异常 | MODULE_AUTHOR | `author auth get nserror result` / `author sign error` / `author authInfoStr xml read error` | `/por/emm_auth.csp` / `/por/check_emm.csp` |
| 资源列表为空 / 拉取失败 | MODULE_RESOURCE | `get list failed` / `icon download failed` / `udm rclist failed` | `/por/rclist.csp` / `/por/udm_rclist.csp` |
| 独享桌面无法连接 | MODULE_REMOTE_DESKTOP / MODULE_REMOTE_APP | `getaddrinfo failed` / `vdesktop socket connect` / `Remote application get configure failed` / `asyncsocket connecttohost failed` | VDI 控制协议 CM_QUERY_RES |
| 独享桌面 rdesktop 握手失败 | stderr（rdesktop 内核） | `ERROR: tcp connect failed` / `ERROR: X.224 connect failed` / `ERROR: MCS connect failed` / `ERROR: CredSSP negotiate failed` | rdesktop TCP 3389 |
| SpiceRc=1 资源走 SRAP 代理 | MODULE_REMOTE_DESKTOP | `bUseSrap=YES`（代码内分支） / `default mode try connect vdc` | VDC proxy |
| sbc1 SRAP 连接失败 | MODULE_SRAP | `srap tcp connect failed` / `srap srap_recv_logon failed` / `remote server unreachable` / `remote server do not support this rdp version` | RDP + SRAP |
| SRAP 版本不匹配 | MODULE_SRAP | `is not SRAP_PATH_VERSION` / `client data contain invalib param` | srap.m / 1391 |
| VDC 代理连接失败 | MODULE_REMOTE_DESKTOP | `proxy connect failed` / `rdp link failed via proxy` / `set vdc proxy method failed` | VDC proxy port |
| 会话重连失败 | MODULE_REMOTE_DESKTOP / MODULE_SRAP | `instanceFailToConnect` / `rdp reconnect failed` / `srap reconnect failed` / `showDisConnect, reConnCount over limit` | - |
| iOS 后台会话冻结 | MODULE_SERVICE_STATUS | `bg reconnect blocked, wait foreground` / `AudioUnit: bg mode disabled` | background mode |
| 显示花屏 / 黑屏 | MODULE_SRAP | `decompress jpeg failed` / `RDP_BITMAP malloc failed` / `ui_merger_bitmaps otherMap is null` / `child bitmap bounds is not in mainMap` / `CGBitmapContextCreate failed` | RDCBitmap / ui_stubs |
| 内存警告 | MODULE_REMOTE_DESKTOP | `scrollview.............MemoryWarning........` / `tip view receive memory warning` | RDCScrollView / RDCTipView |
| 旋转异常 | MODULE_REMOTE_DESKTOP / MODULE_REMOTE_APP | `Begin Rotate` / `rotateOrientationSrap` / `didRetationResult` / `isSrapResolutionNext` | RDCController+Rotate |
| 键盘事件未送达 | MODULE_REMOTE_DESKTOP / MODULE_EIM | `send scancode failed` / `VDAgent: key event inject failed` | EIM 通道 |
| 鼠标 / 触摸手势异常 | MODULE_REMOTE_DESKTOP | `TouchGesture` / `send mouse failed` / `VDAgent: mouse event inject failed` | - |
| 音频播放无声 | MODULE_REMOTE_DESKTOP | `rdpsnd channel failed` / `recv sound failed` / `decode sound failed` / `AudioUnit: render failed` | rdpsnd |
| 后台音频中断 | MODULE_SERVICE_STATUS | `AudioUnit: bg mode disabled, paused` | background mode=audio |
| 录音权限被拒 | MODULE_REMOTE_DESKTOP | `AudioRecorder: permission denied` / `audin channel failed` / `send audin failed` | audin |
| 剪贴板同步失败 | MODULE_REMOTE_DESKTOP | `rdpclip channel failed` / `send clip failed` / `file clip not supported on iOS` | rdpclip |
| 文件剪贴板不可用 | MODULE_REMOTE_DESKTOP | `file clip not supported on iOS` | iOS 限制 |
| 虚拟打印失败 | MODULE_REMOTE_DESKTOP | `rdpdr printer channel failed` / `virtual printer failed` / `print job failed` / `render print failed` | rdpdr printer |
| 磁盘重定向失败 | MODULE_REMOTE_DESKTOP | `rdpdr disk channel failed` / `disk io failed` / `share name %s truncated to %s` | rdpdr / disk.m |
| sbc2 / pc 工作站不显示 | - | （iPhone 端过滤不展示，无日志输出） | 不支持 SDX 协议 |
| USB 重定向不可用 | - | （iOS 不支持，无日志输出） | iOS 沙箱限制 |

## 4. 错误日志白名单

| 错误关键字/错误码 | 出现日志 | 原因说明 | 是否可忽略 |
|---|---|---|---|
| APNs 注册失败 | EasyConn.log | 推送 token 注册失败不影响主流程登录与远程桌面 | 是 |
| URL Scheme 无效 | EasyConn.log | 第三方应用传入的 URL Scheme 不识别时记录，不影响应用自身使用 | 是 |
| 线路探测失败（单条） | EasyConn.log | 多线路场景下单条线路探测失败属正常切换流程 | 是 |
| Heartbeat timeout（单次） | EasyConn.log | 单次心跳超时后自动重连，连续多次才视为断连 | 是 |
| EasyConn.bak.log 滚动 | EasyConn.log | 日志文件滚动备份，非业务错误 | 是 |
| `processConnectResponse: Listener do not support negotiate` | srtcore 日志（`srtcore/core.cpp`） | 对端协商能力缺失，走兼容路径 | 是 |
| `processConnectRequest: client do not support negotiate` | srtcore 日志（`srtcore/core.cpp`） | 对端协商能力缺失，走兼容路径 | 是 |
| `setDF: IPv6 not support` | srtcore 日志（`srtcore/channel.cpp`） | IPv4 下的正常提示 | 是 |
| `checkPMTUDiscMsg: not enable pmtu_disc` | srtcore 日志（`srtcore/core.cpp`） | PMTU 探测未开启，按默认 MTU 传输 | 是 |
| `updateListenerMux: reusing multiplexer from different family` | srtcore 日志（`srtcore/api.cpp`） | 复用同端口监听器，属正常复用 | 是 |

## 5. 分析工具（可选）

iphone 客户端无独立分析工具，按本知识库 §3 关键日志 + §4 白名单人工分析即可。

> 排障取日志方法：通过 iTunes 文件共享、Xcode → Window → Devices and Simulators → 选设备 → 选应用 → Download Container 导出沙盒，或在应用内提供日志导出入口。取到 `EasyConn.log` / `L3VPN.log` / `Crash.log` 后按 §3 模块名过滤、按 §4 白名单过滤误报。
