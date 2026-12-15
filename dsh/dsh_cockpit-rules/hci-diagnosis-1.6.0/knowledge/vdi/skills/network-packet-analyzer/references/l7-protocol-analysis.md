# 应用层（L7）协议深度分析

> 涵盖 HTTP/HTTPS、HTTP/2、数据库协议、SMB/CIFS、文本协议及 Malformed 错误包分类。
> 应用层"错误包"常表现为协议格式错误或逻辑响应不匹配。

---

## 一、HTTP/HTTPS

### 1.1 HTTP 异常速查

| HTTP 异常 | 状态码/特征 | 含义 | 根因方向 |
|-----------|-----------|------|---------|
| **服务端错误** | 5xx | 服务器内部错误 | 应用崩溃、资源耗尽、依赖故障 |
| **客户端错误** | 4xx | 请求错误 | 资源不存在、认证失败、请求格式错误 |
| **重定向循环** | 3xx 链条过长 | 配置错误 | 服务端或负载均衡配置问题 |
| **请求超时** | 无 HTTP 响应 | 服务端未响应 | 服务端负载过高或网络中断 |
| **响应体截断** | Content-Length 与实际不匹配 | 传输中断 | 网络中断、连接被重置 |

### 1.2 HTTP 深度分析点

1. **请求响应配比**：`http.request` vs `http.response` 数量对比
   - 响应缺失 → 服务端 Crash 或网关超时切断
2. **Content-Length 与 Body 实际长度对比**
   - Body 截断 → 源站中途断开连接（TCP RST）

### 1.3 常用过滤器

```wireshark
http.response.code >= 500           # 服务端错误
http.response.code >= 400           # 客户端错误
http.response.code == 401           # 认证失败
http.response.code == 503           # 服务不可用
http.request.method == "POST"       # POST 请求
```

---

## 二、HTTP/2 (H2)

| 异常 | 特征 | 根因 |
|------|------|------|
| **流重置** | `http2.stream_reset` | 客户端/服务端设置不匹配（如 MaxConcurrentStreams 超限） |
| **PING 超时** | `http2.ping_timeout` | 连接保活失败 |
| **HEADERS 帧异常** | 流 ID 不连续 | 协议实现 Bug 或中间设备干扰 |

---

## 三、TLS/SSL

### 3.1 TLS 正常行为速查（先确认不是正常行为再判异常！）

| TLS 行为 | 是否为异常 | 说明 |
|----------|-----------|------|
| **Hello Retry Request × 1** | ✅ 正常 | TLS 1.3 服务器要求客户端更换 KeyShare 组，标准行为（RFC 8446 §4.1.4） |
| **HRR + ChangeCipherSpec** | ✅ 正常 | HRR 后紧跟的 CCS 是 TLS 1.3 中间盒兼容措施（RFC 8446 §4.2），**不是**第 2 次 HRR |
| **"TLS Ignored Unknown Record"** | ✅ 正常（无密钥时） | 加密应用数据无密钥无法解析，Wireshark 正常标记。**不是**异常！ |
| **客户端收到响应后 FIN** | ⚠️ 需分析 | 可能是应用层正常关闭，也可能是应用层拒绝了响应内容 |
| **Hello Retry Request × 2** | 🔴 异常 | 同一连接中服务器两次要求更换 KeyShare 极少见，需逐帧验证 |
| **TLS Alert** | 🔴 异常 | 任何 `handshake_failure`、`certificate_unknown` 等 Alert 都代表真实错误 |

### 3.2 TLS 1.3 握手关键概念

#### 3.2.1 Hello Retry Request (HRR)

```
正常流程（可接受 1 次 HRR）:
  ClientHello (KeyShare=A)  →
                            ←  HelloRetryRequest (要求 KeyShare=B)
  ClientHello (KeyShare=B)  →
                            ←  ServerHello + ... (握手继续)

异常流程（HRR ≥ 2 次）:
  ClientHello (KeyShare=A)  →
                            ←  HelloRetryRequest (第1次)
  ClientHello (KeyShare=B)  →
                            ←  HelloRetryRequest (第2次) 🔴 异常！
  ClientHello (KeyShare=C)  →
                            ←  ServerHello
```

#### 3.2.2 ChangeCipherSpec (CCS) 在 TLS 1.3 中的角色

TLS 1.3 中 CCS 消息**不参与加密协商**，仅为了让中间盒（防火墙/负载均衡器）认为这是"正常的 TLS 握手"。HRR 后服务器会发送一个 CCS 消息（handshake type ≠ HRR），**必须区分 CCS 和 HRR**。

**区分方法**：使用 `wireshark_get_packet_details` 查看 `tls.handshake.type` 字段：
- `tls.handshake.type == 6` → Hello Retry Request
- `tls.handshake.type` 不存在但有 `tls.change_cipher_spec` → CCS（非 HRR）

#### 3.2.3 "TLS Ignored Unknown Record" 的正确解读

| 场景 | 含义 | 处理 |
|------|------|------|
| 握手完成后出现 | 加密的应用数据（HTTP 请求/响应） | **正常，忽略** |
| 握手中出现 | 可能是非标准 TLS 扩展 | 检查是否有对应 Alert |
| 大量出现（>50次） | 通常是长连接上的加密数据流 | **正常，忽略** |
| 伴随 TLS Alert | 加密通信异常 | **以此为线索，看 Alert 具体内容** |

> 🔴 **严禁**：仅凭 "TLS Ignored Unknown Record" 数量推断中间盒干扰或密码套件不兼容！

### 3.3 TLS 异常速查

| TLS 异常 | 特征 | 根因 |
|----------|------|------|
| **握手失败** | TLS Alert 后连接关闭 | 证书错误、协议版本不匹配、密码套件不支持 |
| **证书过期** | Alert: certificate_expired (44) | 服务端证书过期 |
| **证书链不完整** | Alert: unknown_ca (48) | 中间证书缺失 |
| **协议降级攻击** | 客户端支持高版本但协商到低版本 | 可能存在中间人攻击 |
| **重协商异常** | 握手完成后又出现 Client Hello | 可能存在 Renegotiation 攻击 |
| **HRR 两次以上** | 同一连接中 `tls.handshake.type == 6` 出现 ≥ 2 次（排除 CCS 误判后） | 密钥协商严重不兼容 |

### 3.4 常用过滤器

```wireshark
tls or ssl                                     # TLS 流量
tls.handshake.type == 1                        # ClientHello
tls.handshake.type == 2                        # ServerHello
tls.handshake.type == 6                        # HelloRetryRequest (TLS 1.3)
tls.change_cipher_spec                         # ChangeCipherSpec (非 HRR！)
ssl.alert_message                              # Alert 告警
tls.alert_message.desc == 42 or 43 or 44 or 45 or 48  # 证书相关告警
tls.alert_message.desc == 80                   # handshake_failure (不兼容)
```

---

## 四、DNS 异常

| DNS 异常 | 特征 | 根因 |
|----------|------|------|
| **NXDOMAIN** | Response Code: 3 | 域名不存在 |
| **SERVFAIL** | Response Code: 2 | DNS 服务器内部错误 |
| **响应超时** | 查询后无响应 | DNS 服务器不可达 |
| **重传** | 同一查询多次发送 | DNS 响应未及时到达 |
| **DNS 放大攻击** | 响应远大于请求（ratio > 10） | 可能被利用为 DDoS 反射 |
| **DNS 隧道** | TXT 记录包含大量 Base64/Hex 数据 | 数据外渗 |

```wireshark
dns.flags.rcode == 3           # NXDOMAIN
dns.flags.rcode != 0           # DNS 错误
dns.qry.name and not dns.flags.response  # DNS 超时（查询无响应）
dns.txt.length > 100           # 可疑大 TXT 记录（DNS 隧道）
```

---

## 五、数据库协议（TDS/MySQL）

| 分析点 | 方法 | 异常判定 |
|--------|------|---------|
| **查询延迟** | 提取 `mysql.query` 与 `mysql.response` 时间戳差 | 延迟 = 服务端 CPU sys/wa 时间 → **慢 SQL**；网络 RTT 正常但应用延迟高 → **服务端锁等待** |
| **登录失败** | 检查握手过程中的错误响应 | 认证问题或权限不足 |

---

## 六、SMB/CIFS

| 分析点 | 异常判定 |
|--------|---------|
| **SMB2/3 复合响应** | 若响应无序或缺失 → NAS 存储高负载或防病毒软件扫描阻塞 |
| **文件传输中断** | SMB Write/Read 无对应响应 → 会话被重置 |

---

## 七、文本协议（Redis/Memcached/SMTP）

| 协议 | 分析点 | 异常 |
|------|--------|------|
| **Redis** | 检查 `redis.command` 和 `redis.response` 中的 `+OK`/`-ERR` | `-ERR` 高频 → 业务逻辑错误（如 Key 不存在），非网络问题 |
| **SMTP** | 发件人、收件人、邮件服务器信息 | 邮件发送失败、中继拒绝 |

---

## 八、Malformed 错误包系统分类

Wireshark 标记为 `Malformed Packet` 或 `Invalid` 时，按以下分类快速定性：

| 错误类别 | 根因判定 | 处理策略 |
|:---|:---|:---|
| **协议解析器失效** | 特定端口未识别，或非标准协议跑在标准端口 | 手动解码（Decode As）或忽略（应用层中间件特征） |
| **长度不匹配（Length Mismatch）** | `tcp.len` 或 `udp.length` 声称长度与实际载荷不符 | **高置信度根因**：发送端协议栈 Bug 或接收端缓冲区溢出导致截断 |
| **非法标志组合（Illegal TCP Flags）** | 如 SYN+FIN=1 或 SYN+RST=1 | **高置信度**：端口扫描工具（NMAP）或畸形攻击流量 |
| **TLS/SSL Alert** | `tls.alert_message` 含 `unexpected_message` 或 `bad_record_mac` | 加密层损坏，常见于中间设备篡改 HTTPS 流量或证书不匹配 |

---

## 九、MCP 工具速查

| 检测项 | 工具 |
|--------|------|
| HTTP 请求提取 | `wireshark_extract_http_requests` |
| DNS 查询提取 | `wireshark_extract_dns_queries` |
| TLS 握手分析 | `wireshark_extract_tls_handshakes` |
| SMTP 邮件提取 | `wireshark_extract_smtp_emails` |
| 流量追踪 | `wireshark_follow_stream` |
| 字段提取 | `wireshark_extract_fields` |
| 载荷解码 | `wireshark_decode_payload` |
| DNS 隧道检测 | `wireshark_detect_dns_tunnel` |
