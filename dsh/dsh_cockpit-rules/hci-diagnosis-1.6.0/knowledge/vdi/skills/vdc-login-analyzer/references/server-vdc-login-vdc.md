# §7.1 vdc-login — 控制台登录（boa + login.cgi）（`vdc`）服务端知识

## 一、服务端在链路中的角色

**登录判定的唯一执行处**：`boa` 按 `ScriptAlias` 把 CGI 请求映射到 `webui`，`login.cgi` 用 **`requestname` 作为唯一路由键**（决定登录/改密/短信/UKey 分支），经 `admin_get_by_name` 取本地管理员记录、`admin_decrypt_password` 解密，用 **`sha1(plainPassword + sessionid)`** 比对；成功后 `generateSessionID`（32 位无符号、`& 0x7fffffff` 溢出修正）写 `UserCookie.dat` 并回 `Set-Cookie: sinfor_session_id`。
**锁定按来源 IP**：`/etc/sangfor/LoginError.dat` 每条带 `dwIP`/`nCount`，`IsLoginBruteForceAttempt` 用 `REMOTE_ADDR` 匹配，**超时自动过期、登录成功归零**。
**返回码 16 个**（`CGI_LOGIN_ERROR`），是唯一权威判据。

## 二、相关进程

| 进程 | 代码目录 | 日志文件 |
|---|---|---|
| `boa（HTTP 服务）` | linux-server/boa_cluster | syslog tag `boa.login` / boa ErrorLog |
| `login.cgi（登录 CGI）` | linux-server/cgi_login | syslog `boa.login` |

## 三、相关接口 / servlet

| 接口 | 含义 |
|---|---|
| `CGI_PASSWORD_INVAILD(-1)` | 密码错（或用了 AD 密码） |
| `CGI_USER_NOT_FOUND(-2)` | 账号不存在 |
| `CGI_READ_CONF(-3)` | **配置读不到（假登录失败）** |
| `CGI_BRUTE_FORCE(-4)` | **按来源 IP 的暴力破解锁定** |
| `CGI_LOGIN_IP_FORBIDEEN(-5)` | 来源 IP 被禁 |
| `CGI_USER_DISABLED(-6)` | 账号禁用 |
| `CGI_PASSWORD_EXPIRED(-7)` | 密码过期 |
| `CGI_LOGIN_TIME_FORBIDEEN(-8)` | 禁止登录时段 |
| `CGI_GET_ROLE_FAILED(-9)` | **角色表/DB 失败（假登录失败）** |
| `CGI_USER_NO_PERMISSION(-10)` | 无权限 |
| `CGI_NOT_PASS_UKEY_AUTH(-12)` | **未通过 ukey 认证**（拔 key 注销未启用等；**Redis 不通走 ukey 内部 `CGI_UKEY_FAILED`，最终表现为 token 无效**，不是干净的 `-12`） |
| `CGI_SESSION_INVALID(-15)` | **已登录后会话失效** |
| `CGI_SESSION_EMPTY(-16)` | **已登录后会话为空** |

## 四、VDC 侧配置（排查时要核对的项）

- `/etc/sangfor/LoginError.dat`（按 IP 的失败计数）
- `UserCookie.dat`（会话记录；父目录模块间不一致——`cgi_login` 用 `/etc/sangfor/`，`cgi_system` 用 `/etc/sinfor/`，核对时两边都看）
- `MaxLoginAttempts` / `MaxBruteForceLockTime`（锁定阈值与过期）
- 管理员 IP 白名单、账号状态、密码有效期、登录时段策略
- `boa` 证书与私钥（退出码 3/4/5）

## 五、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| syslog（tag `boa.login`） | <失败原因> | **返回码 = 唯一权威判据** |
| boa ErrorLog | exit code 3/4/5 | **证书/私钥问题导致整站打不开** |
| syslog | Get ctrl role table failed | **角色表空 → `-9`** |
| syslog | auth_reatin_redis_connect failed | **Redis 不可用（UKey）** |
| syslog | Failed to db_get_conn | DB 连接失败 |

## 六、排障要点

- **先拿返回码**（`boa.login`），对错误码表。
- 分「登录不上」（`-1`~`-14`）与「登录后又掉」（`-15`/`-16`）。
- `-4` → 查 `LoginError.dat` 该来源 IP 的 `nCount`；**可等过期**。
- `-3`/`-9` → 查配置/DB，**不要让用户改密码**。
- 整站打不开 → 查 `boa` 与证书退出码。

