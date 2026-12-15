# client-https 知识总览（PC VDI 客户端 https/http 请求失败）

本文件是 `vdi-client-https-analyzer` 的「端知识文档」总览，供 DSH 按日志锚点定位失败阶段、判断候选是否成立并避免误判。候选根因逐条定义见 `client-https-cause-catalog.md`。

## 一、为什么是 libcurl

部分 PC VDI 客户端（windows/mac/linux 客户端及部分瘦终端）在发起 https/http 请求时调用 **libcurl**。
libcurl 的默认行为决定了排查重点：

1. **代理**：默认读取进程环境变量 `https_proxy` / `http_proxy` / `HTTPS_PROXY` / `HTTP_PROXY` / `ALL_PROXY`。
   只要进程环境里有这些变量，libcurl 就会把请求发给代理，代理不可达/指向错误地址 → 访问 VDC 失败。
2. **证书校验**：默认开启（`CURLOPT_SSL_VERIFYPEER` / `VERIFYHOST`），校验证书链、有效期、信任，以及 SNI 主机名。
3. **TLS 协商**：按 libcurl 编译时链接的 openssl（或其它后端）版本协商 TLS 版本与加密套件。
4. **HTTP 协议**：默认可能与服务端协商 HTTP/2（ALPN）。

因此 **证书 / 加密套件 / 代理** 是三大高发类，其次才是 DNS/可达性与应用层 4xx/5xx。

## 二、失败阶段对照表

| 阶段 | 典型 libcurl/openssl 报错 | 对应候选 |
|---|---|---|
| 进程环境/代理 | `Failed to connect to ... (proxy)`、`CONNECT tunnel failed`、`curl_easy: (7)`、`Received HTTP code 40x from proxy` | 03 |
| DNS/可达 | `Could not resolve host`、`curl_easy: (6)`、`Connection refused`、`curl_easy: (7)`、`Connection timed out`、`curl_easy: (28)` | 05 |
| TLS 证书校验 | `SSL certificate problem`、`certificate verify failed`、`unable to get local issuer certificate`、`self-signed certificate`、`CERT_HAS_EXPIRED` | 01 |
| SNI/主机名 | `no alternative certificate subject name matches`、`does not match`、`curl_easy: (51)` | 04 |
| 加密套件/TLS 版本 | `no shared cipher`、`wrong version number`、`handshake failure`、`error:1408...` | 02 |
| ALPN/HTTP2 | `ALPN, server did not agree on a protocol`、`nghttp2...` | 07 |
| 应用层 | `HTTP/1.1 4xx/5xx`、`CURLE_HTTP_RETURNED_ERROR`、`curl_easy: (22)` | 06 |

> libcurl 退出码速查：`6` 解析失败、`7` 连接失败、`22` HTTP 返回≥400、`28` 超时、`35` TLS 握手失败、
> `51` 证书主机名不符、`56` 收数据失败、`60` 证书校验失败。

## 三、各端查看方式差异

- **Linux**：查进程环境变量 `cat /proc/<PID>/environ | tr '\0' '\n' | grep -i proxy`；抓 TLS
  `openssl s_client -connect <VDC>:443 -servername <域名>`；连通 `curl -vk https://<VDC>:443/ --max-time 5`。
- **Windows**：查进程环境变量用 procexp → 选中进程 → Properties → Environment；证书/握手用浏览器或
  `curl.exe -vk`；路由用 `tracert -d <IP>`。
- **mac**：`launchctl getenv` / procexp 同类工具；`curl -vk`；`traceroute -n`。
- **瘦终端（android/debian）**：`adb shell cat /proc/<PID>/environ`；`adb shell` 内 curl/openssl 视镜像而定。

## 四、常见误判

- **把"访问 VDC 失败/登录请求发不出去"全归因认证/服务端**：先查客户端进程是否被代理环境变量劫持（候选 03）。
  这条在 userauth / certauth / rclist 等业务 skill 里同样成立，是跨业务的高发误判。
- **只看到 `curl_easy: (7)` 就认定服务端没开**：`(7)` 既可能是"目标端口未监听"，也可能是"代理不可达"，
  要结合报错里是否带 `(proxy)` 及进程环境变量区分（候选 05 vs 03）。
- **用 IP 直连却按域名证书排查**：IP 不在证书 SAN 内会报主机名不匹配（候选 04），不是证书本身无效。
- **把服务端 5xx 当成 TLS 问题**：若已出现完整 HTTP 响应行，TLS 已通，应按返回码查应用层（候选 06）。
- **忽视"问题前后有变更"**：换证书、改代理策略、改网络 ACL、升级客户端/VDC，都会直接改变上述任一阶段。

## 五、待确认项（日志无法判定时）

- 抓包确认握手在哪个阶段失败（`tcp.port==443`：是否 ClientHello/ServerHello 后出现 Alert、是否 RST、是否 HTTP 4xx/5xx）。
- VDI 客户端与 VDC 版本是否匹配（跨大版本可能 TLS/API 不兼容）。
- 问题时刻前后是否有变更（证书更换 / 代理策略 / 网络策略 / 升级）。

