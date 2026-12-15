# client-https 候选根因目录（PC VDI 客户端 https/http 请求失败）

本文档是该业务候选根因的权威清单，按编号、日志锚点、支持条件与反证核对本案证据。

本目录是**工具类**候选：只描述 https/http 请求失败的通用成因与定位手法，供
`vdi-client-userauth-analyzer`、`vdi-client-certauth-analyzer`、`vdi-client-rclist-analyzer`
等业务 skill 在"请求发不出去 / 握手失败 / 返回异常"时**直接代用**。业务语义（是登录、
是证书认证、还是取资源列表）由调用方 skill 负责，本工具只回答"这条 https 请求为什么失败"。

> PC VDI 客户端部分 https/http 请求由 **libcurl** 发起。libcurl 的行为特点直接决定了排查重点：
> 默认读取进程环境变量代理（`https_proxy`/`http_proxy`/`HTTPS_PROXY`/`HTTP_PROXY`/`ALL_PROXY`）、
> 默认校验证书与主机名（SNI）、按自身编译版本协商 TLS。因此"证书 / 加密套件 / 代理"是三大高发类。

### 01 TLS/SSL 证书校验失败（证书过期、自签、CA 不受信、证书链不全）

- 阶段：证书校验
- 依赖日志：client_log, tcagent_log
- 适用端：全部支持端
- 日志锚点：
  - `SSL certificate problem`
  - `certificate verify failed`
  - `unable to get local issuer certificate`
  - `self[- ]signed certificate`
  - `CERT_HAS_EXPIRED|certificate has expired`
  - `error:0A000086|SSL: certificate verify|X509_V_ERR`
  - `certificate is not trusted|untrusted certificate`
- 处置：确认 VDC 服务端证书有效期、签发链是否完整且被客户端信任；必要时更换有效证书或在客户端导入对应 CA。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **确认证书有效期与链** | `openssl s_client -connect <VDC_IP>:443 -servername <域名> </dev/null 2>/dev/null \| openssl x509 -noout -dates -issuer` | notAfter 已过期 / issuer 不被信任=根因（本候选） |
| 2 | 核对客户端错误原文 | client_log 检索 `certificate verify failed` / `SSL certificate problem` | 有命中=本候选成立 |
| 3 | 更换/导入证书 | VDC 换受信 CA 签发的有效证书，或客户端导入对应根 CA | 不再报证书错误 |
| 4 | 复测 | 重新发起登录/请求 | 请求成功=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。
- **判别规则**：命中 `SSL certificate problem` / `certificate verify failed` / `unable to get local issuer certificate` / `[正则] self[- ]signed certificate` / `[正则] CERT_HAS_EXPIRED|certificate has expired` / `[正则] error:0A000086|SSL: certificate verify|X509_V_ERR` / `[正则] certificate is not trusted|untrusted certificate` 任一 → 候选成立

### 02 加密套件 / TLS 版本不匹配，握手失败

- 阶段：TLS 协商
- 依赖日志：client_log, tcagent_log, vdc_log
- 适用端：全部支持端
- 日志锚点：
  - `handshake failure|SSL_connect|TLS handshake failed`
  - `no shared cipher|no ciphers available`
  - `wrong version number|unsupported protocol|protocol version`
  - `error:1408|ssl3_get_server_hello|sslv3 alert handshake`
  - `tlsv1.*(alert|fail)|SSL_ERROR_SSL`
- 处置：核对两端支持的 TLS 版本与加密套件（客户端 openssl 版本 vs 服务端 nginx/tomcat 配置），放通共同支持的版本/套件。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **探测服务端支持的协议/套件** | `nmap --script ssl-enum-ciphers -p 443 <VDC_IP>` 或 `openssl s_client -connect <VDC_IP>:443 -tls1_2` | 服务端仅支持客户端不具备的版本/套件=根因（本候选） |
| 2 | 核对客户端握手错误 | client_log 检索 `handshake failure` / `no shared cipher` / `wrong version number` | 有命中=本候选成立 |
| 3 | 对齐版本/套件 | 服务端（nginx/tomcat）放开与客户端共有的 TLS 版本与套件 | 握手可完成 |
| 4 | 复测 | 重新发起请求 | 握手成功=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。
- **判别规则**：命中 `[正则] handshake failure|SSL_connect|TLS handshake failed` / `[正则] no shared cipher|no ciphers available` / `[正则] wrong version number|unsupported protocol|protocol version` / `[正则] error:1408|ssl3_get_server_hello|sslv3 alert handshake` / `[正则] tlsv1.*(alert|fail)|SSL_ERROR_SSL` 任一 → 候选成立

### 03 客户端进程被 https/http 代理环境变量劫持，请求被转发到错误/不可达代理

- 阶段：网络代理
- 依赖日志：client_log, tcagent_log
- 适用端：全部支持端
- 日志锚点：
  - `.*proxy.*(fail|refuse|timeout|unreachable|not resolve|denied)`
  - `CONNECT tunnel failed|cannot connect to proxy|proxy CONNECT aborted`
  - `Received HTTP code 40\d from proxy|proxy.*403|proxy.*407`
  - `curl_easy.*(5[0-9]|28)\b.*proxy|Failed to connect to .* port .*\(proxy\)`
- 处置：libcurl 默认读取进程环境变量 `https_proxy/http_proxy/HTTPS_PROXY/HTTP_PROXY/ALL_PROXY`，代理不可达或指向错误地址会导致访问 VDC 失败。检查并清理/改正 VDI 客户端进程的环境变量后重试。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **查客户端进程环境变量（Linux）** | `cat /proc/<VDI客户端PID>/environ \| tr '\0' '\n' \| grep -i proxy` | 输出含 http(s)_proxy 且地址不可用=根因（本候选） |
| 2 | 查客户端进程环境变量（Windows） | `procexp 选中 VDI 客户端进程 -> Properties -> Environment 选项卡` | 列表中存在 http_proxy/https_proxy/HTTP_PROXY/HTTPS_PROXY=根因 |
| 3 | 清理/改正代理变量 | 删除或修正该进程（或其父进程/系统级）代理环境变量后重启客户端 | 环境变量无代理或指向可用代理 |
| 4 | 复测 | 重试访问 VDC/登录 | 请求成功=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。
- **判别规则**：命中 `[正则] .*proxy.*(fail|refuse|timeout|unreachable|not resolve|denied)` / `[正则] CONNECT tunnel failed|cannot connect to proxy|proxy CONNECT aborted` / `[正则] Received HTTP code 40\d from proxy|proxy.*403|proxy.*407` / `[正则] curl_easy.*(5[0-9]|28)\b.*proxy|Failed to connect to .* port .*\(proxy\)` 任一 → 候选成立

### 04 SNI / 主机名与证书不匹配（hostname mismatch / CT 校验失败）

- 阶段：证书校验
- 依赖日志：client_log, tcagent_log
- 适用端：全部支持端
- 日志锚点：
  - `no alternative certificate subject name matches`
  - `does not match|hostname mismatch|CN mismatch|subject name`
  - `SSL: no alternative|curl_easy.*(51)\b`
  - `certificate.*does not match|incorrect hostname`
- 处置：以域名（证书 SAN 中登记的名称）访问 VDC，避免用 IP 或未登记别名直连；证书 SAN 需包含客户端使用的主机名。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **核对证书 SAN 与访问地址** | `openssl s_client -connect <VDC_IP>:443 -servername <域名> 2>/dev/null \| openssl x509 -noout -text \| grep -A1 "Subject Alternative Name"` | SAN 不含客户端使用的主机名/IP=根因（本候选） |
| 2 | 核对客户端错误原文 | client_log 检索 `no alternative certificate subject name matches` / `does not match` | 有命中=本候选成立 |
| 3 | 改用登记域名或多域名证书 | 客户端改用证书 SAN 内域名；或服务端换用含该主机名的证书 | 域名匹配 |
| 4 | 复测 | 重新发起请求 | 请求成功=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。
- **判别规则**：命中 `no alternative certificate subject name matches` / `[正则] does not match|hostname mismatch|CN mismatch|subject name` / `[正则] SSL: no alternative|curl_easy.*(51)\b` / `[正则] certificate.*does not match|incorrect hostname` 任一 → 候选成立

### 05 域名解析失败或 TCP 不可达（DNS 错误 / 连接被拒 / 超时）

- 阶段：网络可达
- 依赖日志：client_log, tcagent_log, system_log
- 适用端：全部支持端
- 日志锚点：
  - `Could not resolve host|name or service not known|getaddrinfo`
  - `Connection refused|Connection timed out|connect: Network is unreachable`
  - `curl_easy.*\((6|7|28)\)|Failed to connect to`
  - `no route to host|EHOSTUNREACH|ETIMEDOUT`
- 处置：先用 nslookup/ping/curl 验证域名解析与到 VDC 443 的连通性；修正 DNS 或放通链路（防火墙/路由/端口）后重试。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **验证解析与连通性** | `nslookup <VDC域名> ; curl -vk https://<VDC域名或IP>:443/ --max-time 5` | 解析失败/连接被拒/超时=根因（本候选） |
| 2 | 核对客户端错误原文 | client_log 检索 `Could not resolve host` / `Connection refused` / `curl_easy: (7)` | 有命中=本候选成立 |
| 3 | 修正 DNS/链路 | 核对 DNS 配置与防火墙/路由策略，放通到 VDC 443 的访问 | 可达 |
| 4 | 复测 | 重新发起请求 | 请求成功=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。
- **判别规则**：命中 `[正则] Could not resolve host|name or service not known|getaddrinfo` / `[正则] Connection refused|Connection timed out|connect: Network is unreachable` / `[正则] curl_easy.*\((6|7|28)\)|Failed to connect to` / `[正则] no route to host|EHOSTUNREACH|ETIMEDOUT` 任一 → 候选成立

### 06 HTTPS 已建立但服务端返回 4xx/5xx（鉴权失败 / 服务异常 / 网关错误）

- 阶段：应用层
- 依赖日志：client_log, tcagent_log, vdc_log
- 适用端：全部支持端
- 日志锚点：
  - `HTTP/1\.[01] (4\d\d|5\d\d)`
  - `CURLE_HTTP_RETURNED_ERROR|curl_easy.*\(22\)`
  - `response code (4\d\d|5\d\d)|status code (4\d\d|5\d\d)`
  - `Bad Gateway|Service Unavailable|502 Bad|503 Service|504 Gateway`
- 处置：TLS 已通但应用层报错：按返回码定位——401/403 查鉴权与权限，404 查地址，5xx 查 VDC 对应服务健康状态与后端。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **抓取返回码与响应** | `curl -vk https://<VDC>:443/<路径> -o /dev/null -w "%{http_code}\n"` | 4xx/5xx=根因（本候选） |
| 2 | 按返回码定位 | 401/403→鉴权/权限；404→地址/路由；5xx→查 VDC 对应服务与后端日志 | 锁定具体应用层原因 |
| 3 | 修复 | 按返回码修复鉴权/权限/地址/服务异常 | 返回 2xx |
| 4 | 复测 | 重新发起请求 | 请求成功=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。
- **判别规则**：命中 `[正则] HTTP/1\.[01] (4\d\d|5\d\d)` / `[正则] CURLE_HTTP_RETURNED_ERROR|curl_easy.*\(22\)` / `[正则] response code (4\d\d|5\d\d)|status code (4\d\d|5\d\d)` / `[正则] Bad Gateway|Service Unavailable|502 Bad|503 Service|504 Gateway` 任一 → 候选成立

### 07 ALPN / HTTP2 协商失败或 TLS 版本被拒（客户端过旧）

- 阶段：TLS 协商
- 依赖日志：client_log, tcagent_log
- 适用端：全部支持端
- 日志锚点：
  - `ALPN.*(fail|reject|not)|no application protocol`
  - `HTTP2.*(error|fail)|nghttp2`
  - `unsupported protocol|protocol is not supported|tlsv1.*not supported`
  - `SSL_CTX_set_alpn|server did not agree on a protocol`
- 处置：核对客户端与服务端在 ALPN/HTTP2/TLS 版本上的兼容性；必要时关闭 HTTP2 回退 HTTP1.1，或升级客户端/服务端到共同支持的 TLS 版本。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **确认协商能力** | `curl -vk --http1.1 https://<VDC>:443/`；对比 `--http2` 行为；`openssl s_client -alpn h2 -connect <VDC>:443` | 仅特定协议/版本失败=根因（本候选） |
| 2 | 核对客户端错误原文 | client_log 检索 `ALPN` / `server did not agree on a protocol` / `nghttp2` | 有命中=本候选成立 |
| 3 | 对齐协议/版本 | 关闭 HTTP2 回退 HTTP1.1，或统一两端 TLS 版本 | 协商可完成 |
| 4 | 复测 | 重新发起请求 | 请求成功=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。
- **判别规则**：命中 `[正则] ALPN.*(fail|reject|not)|no application protocol` / `[正则] HTTP2.*(error|fail)|nghttp2` / `[正则] unsupported protocol|protocol is not supported|tlsv1.*not supported` / `[正则] SSL_CTX_set_alpn|server did not agree on a protocol` 任一 → 候选成立

