# vdc-login（§7.1）业务知识

管理员浏览器提交登录 → boa 按 ScriptAlias 映射到 login.cgi → 解析 requestname/cmd 路由 → 本地管理员库取记录并 sha1(明文+sessionid) 比对 → 生成 sessionid 写 UserCookie.dat → Set-Cookie 返回 → 后续请求由 cgi_system 校验 cookie

## 一、业务链路

```
-> 管理员浏览器访问 login.cgi（带 requestname + cmd）
-> boa 按 ScriptAlias 把 CGI 请求映射到 webui 目录
-> login.cgi 解析 requestname 决定走登录/改密/短信/UKey 分支
-> login.cgi 用 admin_get_by_name 取管理员记录并解密比对密码
-> sha1(plainPassword + sessionid) 与库中值比对，不匹配返回 CGI_PASSWORD_INVAILD
-> generateSessionID 生成会话并写 UserCookie.dat
-> 回 Set-Cookie: sinfor_session_id（HTTPS 带 secure）
-> 后续请求由 cgi_system 校验 cookie，缺失/过期则要求重新登录
```

## 二、平台组件职责（本业务与终端无关）

**终端只承载浏览器、不参与业务处理**；证据全在 VDC 侧（Web 层、业务服务、底层执行）。

**本业务没有「端差异」，只有「错误码差异」——先拿返回码，再对方向**：
- **第一步永远是拿返回码**：syslog tag **`boa.login`** 里的 `<失败原因>` 就是 `CGI_LOGIN_ERROR` 枚举值。**不要凭页面上「密码错了」的文案猜**。
- **先分流：是「登录不上」还是「登录后又掉」**：
  - 提交密码后停在登录页 + 有错误码 → **登录失败**，按返回码查；
  - 能进首页、点任何菜单跳回登录 → **会话失效**（`-15`/`-16`），查 cookie 与协议一致性，**与密码无关**；
  - 整站 502/503 → `boa` 或 CGI 执行失败；整站打不开 → `boa` 未起或证书问题（退出码 `3` 证书 / `4` 私钥 / `5` 不匹配）。
- **`-4`（`CGI_BRUTE_FORCE`）按「来源 IP」记**（`/etc/sangfor/LoginError.dat` 每条带 `dwIP` 与 `nCount`，`IsLoginBruteForceAttempt` 用 `REMOTE_ADDR` 匹配）：**同一出口 IP 后面的管理员会一起被锁**；**超 `MaxBruteForceLockTime` 会自动过期**，不一定要手工清。
- **`-3`（`CGI_READ_CONF`）与 `-9`（`CGI_GET_ROLE_FAILED`）是「假登录失败」**：密码是对的，**修配置/DB 即可，不要让人继续试密码**。
- **两条「不是 bug」的边界**：**SSO 登录会绕过密码比对**（第三方 `code`/`sso_type` 走 `checkCode`）——**「没输密码就进去了」是 SSO 生效不是漏洞**；**UKey 依赖 Redis**（token 存在 `login_cgi.ukey.token.<token>`），Redis 不可用返回 `CGI_UKEY_FAILED`——**不是 UKey 坏了**。
- **协议一致性**：cookie 名 `sinfor_session_id`，HTTPS 才带 `secure`——**http/https 混用会让 cookie 不生效，表现为「反复要求登录」**。


## 三、公共阶段、日志锚点与失败断点

### 分流：登录失败 vs 会话失效

先分「登录不上」与「登录后又掉」，两者排查方向完全不同。

日志锚点：
  - `boa.login`
  - `CGI_LOGIN_ERROR`
  - `请先登录`
  - `跳回登录页`
  - `502`
  - `503`

失败断点：
  - **拿页面文案当判据（不看返回码）**
  - **把会话失效当登录失败去改密码**

### 凭据校验

控制台只认本地管理员库；摘要绑定 `sessionid`。

日志锚点：
  - `admin_get_by_name`
  - `admin_decrypt_password`
  - `sha1_update`
  - `CGI_PASSWORD_INVAILD`
  - `CGI_USER_NOT_FOUND`

失败断点：
  - **用 AD 密码登控制台**
  - **换环境重放 Cookie**

### 策略与锁定

锁定按来源 IP 记，且会自动过期。

日志锚点：
  - `CGI_BRUTE_FORCE`
  - `LoginError.dat`
  - `IsLoginBruteForceAttempt`
  - `MaxLoginAttempts`
  - `MaxBruteForceLockTime`
  - `CGI_LOGIN_IP_FORBIDEEN`
  - `CGI_USER_DISABLED`
  - `CGI_PASSWORD_EXPIRED`
  - `CGI_LOGIN_TIME_FORBIDEEN`

失败断点：
  - **把按 IP 锁定当成个人账号问题**
  - **反复试密码把自己锁死**

### 环境依赖（配置/DB/Redis/UKey）

`-3`/`-9` 是假登录失败；UKey 依赖 Redis。

日志锚点：
  - `CGI_READ_CONF`
  - `CGI_GET_ROLE_FAILED`
  - `Get ctrl role table failed`
  - `auth_reatin_redis_connect failed`
  - `CGI_NOT_PASS_UKEY_AUTH`

失败断点：
  - **把 `-3`/`-9` 当密码错**
  - **把 Redis 不通当 UKey 故障**

### 会话维持

cookie 在 HTTPS 下带 `secure`，混用协议会丢。

日志锚点：
  - `sinfor_session_id`
  - `UserCookie.dat`
  - `CGI_SESSION_EMPTY`
  - `CGI_SESSION_INVALID`
  - `cgi_system`
  - `secure`

失败断点：
  - **http/https 混用**
  - **多端登录互踢**


## 四、常见误判

- **凭页面文案判断是「密码错」**：唯一权威是 syslog `boa.login` 的返回码。
- **用 AD/LDAP 密码登控制台**：控制台只认 VDC 本地管理员库，**AD 改密与控制台无关**。
- **把「同办公室都登不上」当成每个人各自的问题**：锁定按**来源 IP** 记，**是整个出口被封**。
- **看到 `-4` 就以为要永久清文件**：记录带 `dwLastLoginTime`，**超 `MaxBruteForceLockTime` 自动过期**；且**登录成功时该 IP 的 `nCount` 归零**。
- **对 `-3`/`-9` 让用户反复试密码**：那是**假登录失败**（配置/角色表），只会把人锁死。
- **收到「管理员暴力破解」告警就判入侵**：`nCount >= MaxLoginAttempts` 触发告警邮件，**先确认是否人为连错密码**。
- **把「没输密码就进去了」当漏洞**：第三方 SSO（`code`/`sso_type`）走 `checkCode`，**绕过密码比对是设计**。
- **把 UKey 失败当 UKey 坏了**：token 在 Redis，**`auth_reatin_redis_connect failed` 说明是 Redis 不可用**。
- **在 http/https 间切换后报「反复要求登录」还去查账号**：`sinfor_session_id` 在 HTTPS 带 `secure`，**混用协议会让 cookie 不生效**。
- **把 `CGI_SESSION_EMPTY`/`CGI_SESSION_INVALID` 当登录失败**：那是**已登录后掉线**（`-15`/`-16`）。


## 五、待确认项

- `UserCookie.dat` 的结构与会话超时时长分册未给。
- 多端登录互踢的具体判定与配置项分册未给。
- `MaxLoginAttempts` 与 `MaxBruteForceLockTime` 的默认值分册未给。
- `902` 分支（改密 `UPDPWDCHECK`）的完整流程与错误码分册只给路由，未展开。
- 短信验证码分支的完整流程分册只给伴随日志串。
- 证书退出码 `3/4/5` 对应的具体证书项分册未给。

