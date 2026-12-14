# 协议规则参考文档

> 本文档整理了常见网络协议的异常判定规则和分析技巧。
> 
> **适用对象**: 网络数据包分析专家、网络运维工程师

## 协议分类概览

| 协议 | 层级 | 主要功能 | 常见问题 |
|------|------|---------|---------|
| **TCP** | 传输层 | 可靠传输 | 握手失败、重传、连接中断 |
| **UDP** | 传输层 | 不可靠传输 | 丢包、乱序 |
| **HTTP** | 应用层 | 超文本传输 | 404/500错误、认证失败 |
| **TLS/SSL** | 传输/应用层 | 加密传输 | 握手失败、证书问题 |
| **DNS** | 应用层 | 域名解析 | 解析失败、超时 |
| **ICMP** | 网络层 | 控制消息 | 不可达、超时 |
| **ARP** | 数据链路层 | 地址解析 | 欺骗、ARP表错误 |

---

## TCP协议规则

### TCP三次握手正常流程

```
客户端                          服务端
  |                               |
  |  [SYN] 序列号=X                |
  |------------------------------->|
  |                               |
  |         [SYN-ACK] 序列号=Y, 确认号=X+1
  |<-------------------------------|
  |                               |
  |  [ACK] 确认号=Y+1              |
  |------------------------------->|
  |                               |
  |         连接建立成功 ✅         |
```

### TCP三次握手异常模式

| 模式 | 特征 | 可能原因 |
|------|------|---------|
| **SYN无响应** | SYN发送后无SYN-ACK | 目标未监听、网络不可达、防火墙阻断 |
| **SYN-ACK无响应** | SYN-ACK后无ACK | 客户端异常、网络中断 |
| **RST响应** | SYN后立即收到RST | 目标拒绝连接（端口未开放） |
| **重传多次** | SYN多次重传 | 网络延迟大、拥塞 |

### Wireshark过滤器

```wireshark
# 三次握手相关
tcp.flags.syn == 1 and tcp.flags.ack == 0  # SYN包
tcp.flags.syn == 1 and tcp.flags.ack == 1  # SYN-ACK包
tcp.flags.syn == 0 and tcp.flags.ack == 1  # ACK包

# 连接建立
tcp.flags.syn == 1                          # 所有SYN

# 连接终止
tcp.flags.fin == 1                          # FIN包
tcp.flags.reset == 1                        # RST包

# 完整三次握手
tcp.stream eq <流ID> and tcp.flags in {0x002, 0x012, 0x010}
```

### TCP重传判定规则

| 重传类型 | 检测标准 | 正常阈值 |
|---------|---------|---------|
| **标准重传** | `tcp.analysis.retransmission` | < 1% |
| **快速重传** | `tcp.analysis.fast_retransmission` | 偶发 |
| **乱序** | `tcp.analysis.out_of_order` | 偶发 |
| **重复ACK** | `tcp.analysis.ack_lost` | 偶发 |

### TCP窗口问题

| 状态 | 检测标准 | 影响 |
|------|---------|------|
| **零窗口** | `tcp.flags.window == 0` | 传输暂停 |
| **窗口满** | `tcp.analysis.window_full` | 接收端缓冲满 |
| **窗口缩放** | `tcp.window_scale` | 大带宽延时网络 |

### TCP健康检查清单

- [ ] 三次握手成功率 > 99%
- [ ] 重传率 < 1%
- [ ] 无持续零窗口
- [ ] 无异常RST
- [ ] 连接持续时间正常

---

## UDP协议规则

### UDP特点

- 无连接
- 不可靠
- 无重传
- 无流量控制

### UDP常见应用

| 应用 | 端口 | 协议 | 特点 |
|------|------|------|------|
| DNS | 53 | DNS | 查询/响应 |
| DHCP | 67/68 | DHCP | 配置分配 |
| SNMP | 161/162 | SNMP | 网络管理 |
| RTP | 动态 | 音视频 | 实时传输 |

### UDP异常判定

| 异常类型 | 检测方法 | 可能原因 |
|---------|---------|---------|
| **丢包** | 应用层超时、序列号跳跃 | 网络拥塞、缓冲区溢出 |
| **乱序** | 序列号非递增 | 路径变化 |
| **重复** | 相同序列号 | 重传、网络环 |

### Wireshark过滤器

```wireshark
# UDP流量
udp

# 特定端口
udp.port == 53        # DNS
udp.port == 67        # DHCP Server
udp.port == 68        # DHCP Client

# UDP长度异常
udp.length > 1472     # MTU超限
```

---

## HTTP协议规则

### HTTP状态码

| 状态码 | 含义 | 可能原因 |
|--------|------|---------|
| **200** | 成功 | 正常 |
| **301** | 永久重定向 | URL变更 |
| **302** | 临时重定向 | 临时跳转 |
| **400** | 请求错误 | 语法错误 |
| **401** | 未授权 | 认证失败 |
| **403** | 禁止访问 | 权限不足 |
| **404** | 未找到 | 资源不存在 |
| **500** | 服务器错误 | 服务器异常 |
| **502** | 网关错误 | 后端服务异常 |
| **503** | 服务不可用 | 服务过载 |

### HTTP异常模式

| 模式 | 特征 | 可能原因 |
|------|------|---------|
| **认证失败** | 401/403重复出现 | 凭证错误、权限问题 |
| **资源不存在** | 404重复出现 | 配置错误、URL错误 |
| **服务异常** | 500/502/503重复出现 | 后端服务异常、过载 |
| **重定向循环** | 301/302循环 | 配置错误 |

### Wireshark过滤器

```wireshark
# HTTP流量
http

# HTTP请求
http.request

# HTTP响应
http.response

# HTTP错误
http.response.code >= 400

# 特定状态码
http.response.code == 404
http.response.code == 500

# HTTP认证
http.authorization
http.response.code == 401

# HTTP重定向
http.response.code in {301, 302}

# HTTP方法
http.request.method == "GET"
http.request.method == "POST"
```

---

## TLS/SSL协议规则

> ⚠️ **本文档仅提供 TLS 基础概念和过滤器速查。分析 HTTPS/TLS 问题前，必须先查阅 [l7-protocol-analysis.md](l7-protocol-analysis.md) 第 3 节（TLS/SSL），其中包含 TLS 1.3 完整行为指南（HRR、CCS、Ignored Unknown Record 的正确解读）。**

### TLS 1.2 握手流程（参考）

```
客户端                          服务端
  |                               |
  |  [ClientHello]               |
  |------------------------------->|
  |                               |
  |         [ServerHello]         |
  |         [Certificate]         |
  |         [ServerKeyExchange]   |
  |         [ServerHelloDone]     |
  |<-------------------------------|
  |                               |
  |  [ClientKeyExchange]          |
  |  [ChangeCipherSpec]           |
  |  [Finished]                   |
  |------------------------------->|
  |                               |
  |         [ChangeCipherSpec]    |
  |         [Finished]            |
  |<-------------------------------|
  |                               |
  |         握手成功 ✅            |
```

> ⚠️ **TLS 1.3 握手流程与上述 TLS 1.2 有显著不同**（HRR、CCS 角色变化等），详见 [l7-protocol-analysis.md](l7-protocol-analysis.md) §3.2。

### TLS 异常判定（必须基于 TLS Alert）

| 异常类型 | Alert 特征 | 可能原因 |
|---------|-----------|---------|
| **握手失败** | `handshake_failure` (80) | 加密套件不匹配、协议版本不兼容 |
| **证书过期** | `certificate_expired` (44) | 服务端证书过期 |
| **证书不信任** | `unknown_ca` (48) | CA 不信任、中间证书缺失 |
| **证书撤销** | `certificate_revoked` (43) | 证书已被吊销 |
| **记录层异常** | `bad_record_mac` (20) | 加密层损坏、中间盒篡改 |

> 🔴 **没有 TLS Alert 就不得判定"TLS 握手异常"。** 正常 TLS 连接中 Wireshark 可能标记大量 "Ignored Unknown Record" 和 "ChangeCipherSpec"，这些**不是异常**，详见 [l7-protocol-analysis.md](l7-protocol-analysis.md) §3.2.3。

### Wireshark过滤器

```wireshark
# TLS流量
tls or ssl

# TLS握手类型
tls.handshake.type == 1    # ClientHello
tls.handshake.type == 2    # ServerHello
tls.handshake.type == 6    # HelloRetryRequest (TLS 1.3)
tls.handshake.type == 11   # Certificate

# ChangeCipherSpec（TLS 1.3 中间盒兼容，非 HRR！）
tls.change_cipher_spec

# Alert（唯一可靠的错误信号）
tls.alert_message
tls.alert_message.desc == 80   # handshake_failure
tls.alert_message.desc == 44   # certificate_expired
tls.alert_message.desc == 48   # unknown_ca
tls.alert_message.desc == 20   # bad_record_mac

# 特定加密套件
tls.handshake.ciphersuite

# SNI（服务器名称指示）
tls.handshake.extensions_server_name
```

---

## DNS协议规则

### DNS查询类型

| 类型 | 值 | 用途 |
|------|---|------|
| A | 1 | IPv4地址 |
| AAAA | 28 | IPv6地址 |
| CNAME | 5 | 别名 |
| MX | 15 | 邮件服务器 |
| NS | 2 | 名称服务器 |
| PTR | 12 | 反向DNS |
| TXT | 16 | 文本记录 |

### DNS异常模式

| 异常类型 | 特征 | 可能原因 |
|---------|------|---------|
| **解析失败** | NXDOMAIN | 域名不存在 |
| **超时** | 无响应 | DNS服务器异常、网络问题 |
| **错误响应** | SERVFAIL | DNS服务器异常 |
| **重定向循环** | CNAME循环 | 配置错误 |

### Wireshark过滤器

```wireshark
# DNS流量
dns

# DNS查询
dns.qry.name

# DNS响应
dns.flags.response == 1

# 特定域名
dns.qry.name == "example.com"

# NXDOMAIN
dns.flags.rcode == 3

# DNS超时（查询无响应）
dns.qry.name and not dns.flags.response

# DNS错误
dns.flags.rcode != 0
```

---

## ICMP协议规则

### ICMP类型

| 类型 | 代码 | 含义 |
|------|-----|------|
| 0 | 0 | Echo Reply（Ping应答） |
| 3 | 0-15 | Destination Unreachable |
| 4 | 0 | Source Quench |
| 5 | 0-3 | Redirect |
| 8 | 0 | Echo Request（Ping请求） |
| 11 | 0-1 | Time Exceeded |
| 12 | 0 | Parameter Problem |

### ICMP异常模式

| 异常类型 | 特征 | 可能原因 |
|---------|------|---------|
| **不可达** | Type 3 | 目标不可达、端口未开放 |
| **超时** | Type 11 | TTL超时、路由环 |
| **重定向** | Type 5 | 路由变更 |
| **参数错误** | Type 12 | IP头部错误 |

### Wireshark过滤器

```wireshark
# ICMP流量
icmp

# Ping请求
icmp.type == 8

# Ping应答
icmp.type == 0

# 不可达
icmp.type == 3

# 超时
icmp.type == 11

# 特定代码
icmp.type == 3 and icmp.code == 1  # 主机不可达
icmp.type == 3 and icmp.code == 3  # 端口不可达
```

---

## ARP协议规则

### ARP流程

```
主机A                          主机B
  |                               |
  |  [ARP Request]               |
  |  "谁是 192.168.1.100?"        |
  |------------------------------>|
  |                               |
  |         [ARP Reply]           |
  |         "我是 192.168.1.100"  |
  |         MAC: aa:bb:cc:dd:ee:ff|
  |<------------------------------|
  |                               |
  |         ARP缓存更新 ✅         |
```

### ARP异常模式

| 异常类型 | 特征 | 可能原因 |
|---------|------|---------|
| **ARP欺骗** | 同IP对应多个MAC | 中间人攻击 |
| **ARP风暴** | 大量ARP请求 | 网络故障、攻击 |
| **ARP冲突** | 相同IP和MAC | IP冲突 |

### Wireshark过滤器

```wireshark
# ARP流量
arp

# ARP请求
arp.opcode == 1

# ARP响应
arp.opcode == 2

# 特定IP
arp.dst.proto_ipv4 == 192.168.1.100
arp.src.proto_ipv4 == 192.168.1.100

# 重复ARP
arp.duplicate-address-detected
```

---

## 协议异常速查表

### 连接问题速查

| 症状 | 检查协议 | 关键过滤器 |
|------|---------|-----------|
| 无法连接 | TCP, ICMP | `tcp.flags.syn == 1`, `icmp.type == 3` |
| 连接超时 | TCP, ICMP | `tcp.analysis.retransmission`, `icmp.type == 11` |
| 连接被拒绝 | TCP | `tcp.flags.reset == 1` |

### 性能问题速查

| 症状 | 检查协议 | 关键过滤器 |
|------|---------|-----------|
| 慢速 | TCP | `tcp.analysis.retransmission`, `tcp.flags.window == 0` |
| 卡顿 | TCP, UDP | `tcp.analysis.ack_lost`, `udp.length` |
| 不稳定 | TCP, ICMP | `tcp.analysis.fast_retransmission`, `icmp.type == 11` |

### 认证问题速查

| 症状 | 检查协议 | 关键过滤器 |
|------|---------|-----------|
| 登录失败 | HTTP, TLS | `http.response.code == 401`, `ssl.alert_message` |
| 证书错误 | TLS | `ssl.alert_message.level == 2` |
| 凭证错误 | HTTP | `http.response.code == 403` |

---

## 相关参考文件

- [TCP深度分析](tcp-deep-analysis.md) — 重传/延时/窗口/连接/高级特性
- [路由环路检测](routing-loop-detection.md) — TTL分析与三层环路判定
- [L2/L3基础设施分析](l2-l3-infra-analysis.md) — 物理层/IP分片/PMTUD
- [UDP深度分析](udp-deep-analysis.md) — UDP隐式丢包与校验
- [L7协议分析](l7-protocol-analysis.md) — 应用层深度解码+Malformed分类
- [根因方法论](root-cause-methodology.md) — 置信度推断/排除项/分级方案
- [性能基线](performance-baselines.md) — 指标阈值/Expert Info/局限性
- [深信服端口规则](port-rules.md)
- [Wireshark MCP工具调用指南](wireshark-mcp-guide.md)
- [问题分类框架](problem-categories.md)
- RFC文档