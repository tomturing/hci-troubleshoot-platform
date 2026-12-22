# Wireshark MCP工具调用指南

> 本文档详细说明Wireshark MCP服务器提供的工具调用方法、参数说明和使用场景。
> 
> **适用对象**: 网络数据包分析专家、网络运维工程师

## 工具概览

Wireshark MCP服务器提供以下工具分类：

| 分类 | 工具数量 | 主要功能 |
|------|---------|---------|
| **数据包读取** | 5个 | 打开文件、获取包列表、获取包详情、查看包上下文 |
| **统计分析** | 8个 | 协议层次、端点、会话、I/O图、专家信息等 |
| **数据提取** | 8个 | 提取HTTP、DNS、TLS、SMTP、字段等信息 |
| **安全检测** | 6个 | DoS、端口扫描、ARP欺骗、DNS隧道等 |
| **数据操作** | 4个 | 过滤保存、合并、拆分、裁剪等 |
| **其他** | 4个 | 流量分析、威胁检测、凭证提取等 |

---

## 1. 数据包读取工具

### 1.1 wireshark_open_file

**用途**: 打开pcap/pcapng文件，获取文件概览和推荐的下一步分析工具。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true
```

**调用示例**:
```python
mcp__wireshark__wireshark_open_file(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap"
)
```

**返回内容**:
- 文件基本信息（大小、包数、时长）
- 协议分布统计
- 推荐的下一步分析工具列表

**使用场景**: 分析开始时第一步调用，获取全局概览。

---

### 1.2 wireshark_get_file_info

**用途**: 获取数据包文件的详细元数据。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true
```

**调用示例**:
```python
mcp__wireshark__wireshark_get_file_info(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap"
)
```

**返回内容**:
- 文件类型（pcap/pcapng）
- 文件大小
- 数据包数量
- 捕获时长
- 接口数量和类型
- 起始时间和结束时间

**使用场景**: 检查捕获完整性、时间范围覆盖。

---

### 1.3 wireshark_get_packet_list

**用途**: 获取数据包摘要列表（类似Wireshark顶部面板）。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true

limit: 
  type: integer
  description: 返回的包数量（默认20）
  required: false
  default: 20

offset: 
  type: integer
  description: 跳过前N个包（默认0）
  required: false
  default: 0

display_filter: 
  type: string
  description: Wireshark显示过滤器
  required: false
  default: ""

custom_columns: 
  type: string
  description: 自定义列（用逗号分隔）
  required: false
  default: ""
```

**调用示例**:
```python
# 基本调用
mcp__wireshark__wireshark_get_packet_list(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    limit=100
)

# 使用过滤器
mcp__wireshark__wireshark_get_packet_list(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    display_filter="tcp.port == 8000",
    limit=200
)

# 自定义列
mcp__wireshark__wireshark_get_packet_list(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    custom_columns="ip.src,tcp.dstport,http.host"
)
```

**返回内容**:
表格格式，包含：
- 包号（No）
- 时间（Time）
- 源地址（Source）
- 目标地址（Destination）
- 协议（Protocol）
- 长度（Length）
- 信息（Info）

**常用过滤器**:
```wireshark
# TCP连接
tcp.flags.syn == 1 or tcp.flags.fin == 1 or tcp.flags.reset == 1

# 深信服端口
tcp.port in {8000, 8080, 8090, 8592, 6001, 6002}

# 错误相关
tcp.analysis.retransmission or icmp.type == 3

# HTTP错误
http.response.code >= 400

# 时间过滤
frame.time >= "2026-05-28 10:25:00" && frame.time <= "2026-05-28 10:35:00"
```

**使用场景**: 
- 获取关键事件列表
- 时间线重建
- 过滤特定流量

---

### 1.4 wireshark_get_packet_details

**用途**: 获取单个数据包的完整详情（类似Wireshark底部面板）。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true

frame_number: 
  type: integer
  description: 数据包编号
  required: true

layers: 
  type: string
  description: 要包含的层/协议（逗号分隔）
  required: false
  default: ""
```

**调用示例**:
```python
# 获取完整详情
mcp__wireshark__wireshark_get_packet_details(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    frame_number=1234
)

# 只获取HTTP层
mcp__wireshark__wireshark_get_packet_details(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    frame_number=1234,
    layers="http"
)

# 获取多层
mcp__wireshark__wireshark_get_packet_details(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    frame_number=1234,
    layers="ip,tcp,http"
)
```

**返回内容**:
JSON格式的完整数据包结构，包含所有协议层的字段。

**使用场景**:
- 分析特定数据包的详细信息
- 提取关键字段值
- 异常数据包深度分析

---

### 1.5 wireshark_get_packet_context

**用途**: 查看特定数据包周围的包（前后各N个）。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true

frame_number: 
  type: integer
  description: 中心数据包编号
  required: true

count: 
  type: integer
  description: 前后各显示的包数量（默认5）
  required: false
  default: 5
```

**调用示例**:
```python
mcp__wireshark__wireshark_get_packet_context(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    frame_number=1234,
    count=10
)
```

**返回内容**:
表格格式，显示frame_number前count个和后count个包。

**使用场景**:
- 理解错误发生前后的上下文
- 追踪因果链
- 异常事件定位

---

### 1.6 wireshark_get_packet_bytes

**用途**: 获取数据包的原始Hex/ASCII dump。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true

frame_number: 
  type: integer
  description: 数据包编号
  required: true
```

**调用示例**:
```python
mcp__wireshark__wireshark_get_packet_bytes(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    frame_number=1234
)
```

**返回内容**:
标准Wireshark格式的Hex/ASCII dump。

**使用场景**:
- 查看原始数据
- Payload分析
- 调试协议问题

---

## 2. 统计分析工具

### 2.1 wireshark_quick_analysis

**用途**: 一键获取综合分析报告（推荐首先调用）。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true
```

**调用示例**:
```python
mcp__wireshark__wireshark_quick_analysis(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap"
)
```

**返回内容**:
综合分析报告，包含：
1. 文件信息汇总
2. 协议分布分析
3. Top Talkers（最活跃主机）
4. Top Conversations（最活跃会话）
5. 关键主机名（HTTP + DNS）
6. 异常检测（Expert Info）

**使用场景**: 
- 分析开始时的第一步
- 快速了解数据包概况
- 发现异常线索

---

### 2.2 wireshark_stats_protocol_hierarchy

**用途**: 获取协议层次统计（PHS）。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true
```

**调用示例**:
```python
mcp__wireshark__wireshark_stats_protocol_hierarchy(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap"
)
```

**返回内容**:
树状协议分布统计，包含各协议的包数和占比。

**使用场景**:
- 了解协议分布
- 识别主要协议
- 异常协议检测

---

### 2.3 wireshark_stats_endpoints

**用途**: 列出所有端点及其流量统计。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true

type: 
  type: string
  description: 协议类型（ip, tcp, udp等）
  required: false
  default: "ip"
```

**调用示例**:
```python
mcp__wireshark__wireshark_stats_endpoints(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    type="tcp"
)
```

**返回内容**:
端点统计表格，包含：
- 端点地址
- 包数
- 字节数
- Tx/Rx统计

**使用场景**:
- 识别活跃主机
- 流量分析
- 异常主机检测

---

### 2.4 wireshark_stats_conversations

**用途**: 显示通信对及其统计信息。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true

type: 
  type: string
  description: 协议类型（tcp, udp, ip等）
  required: false
  default: "ip"
```

**调用示例**:
```python
mcp__wireshark__wireshark_stats_conversations(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    type="tcp"
)
```

**返回内容**:
会话统计表格，包含：
- 会话对（A ↔ B）
- 包数
- 字节数
- 持续时间

**使用场景**:
- 分析通信模式
- 识别主要会话
- 异常会话检测

---

### 2.5 wireshark_stats_io_graph

**用途**: 流量I/O图（流量随时间变化）。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true

interval: 
  type: integer
  description: 时间间隔（秒，默认1）
  required: false
  default: 1
```

**调用示例**:
```python
mcp__wireshark__wireshark_stats_io_graph(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    interval=5
)
```

**返回内容**:
时间序列流量统计。

**使用场景**:
- 流量模式分析
- 流量突增/突降检测
- 带宽利用率分析

---

### 2.6 wireshark_stats_expert_info

**用途**: 自动异常检测（专家信息）。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true
```

**调用示例**:
```python
mcp__wireshark__wireshark_stats_expert_info(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap"
)
```

**返回内容**:
异常检测结果，分类为：
- Errors（错误）
- Warnings（警告）
- Notes（注解）

**使用场景**:
- 自动异常检测
- 问题定位
- 根因分析

---

### 2.7 wireshark_plot_protocols

**用途**: 生成协议层次ASCII树状图。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true
```

**调用示例**:
```python
mcp__wireshark__wireshark_plot_protocols(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap"
)
```

**返回内容**:
ASCII树状图显示协议分布。

**使用场景**:
- 可视化协议分布
- 快速了解主要协议

---

### 2.8 wireshark_plot_traffic

**用途**: 生成流量ASCII条形图。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true

interval: 
  type: integer
  description: 时间间隔（秒，默认1）
  required: false
  default: 1
```

**调用示例**:
```python
mcp__wireshark__wireshark_plot_traffic(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    interval=5
)
```

**返回内容**:
ASCII条形图显示流量随时间变化。

**使用场景**:
- 可视化流量模式
- 快速识别流量异常

---

## 3. 数据提取工具

### 3.1 wireshark_extract_http_requests

**用途**: 提取HTTP请求详情。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true

limit: 
  type: integer
  description: 最多返回的请求数（默认100）
  required: false
  default: 100
```

**调用示例**:
```python
mcp__wireshark__wireshark_extract_http_requests(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    limit=50
)
```

**返回内容**:
HTTP请求列表，包含：
- 请求方法（GET/POST等）
- URI
- Host
- 时间戳

**使用场景**:
- HTTP流量分析
- API调用分析
- 认证失败分析

---

### 3.2 wireshark_extract_dns_queries

**用途**: 提取DNS查询详情。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true

limit: 
  type: integer
  description: 最多返回的查询数（默认100）
  required: false
  default: 100
```

**调用示例**:
```python
mcp__wireshark__wireshark_extract_dns_queries(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    limit=50
)
```

**返回内容**:
DNS查询列表，包含：
- 域名
- 查询类型（A/AAAA等）
- 查询结果

**使用场景**:
- DNS问题排查
- 域名解析分析

---

### 3.3 wireshark_extract_tls_handshakes

**用途**: 提取TLS握手信息。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true

limit: 
  type: integer
  description: 最多返回的握手数（默认50）
  required: false
  default: 50
```

**调用示例**:
```python
mcp__wireshark__wireshark_extract_tls_handshakes(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    limit=50
)
```

**返回内容**:
TLS握手列表，包含：
- TLS版本
- 加密套件
- SNI（服务器名称）
- 证书颁发者

**使用场景**:
- TLS问题排查
- 握手失败分析
- 证书问题

---

### 3.4 wireshark_extract_fields

**用途**: 提取特定字段（逗号/制表符分隔）。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true

fields: 
  type: string
  description: 字段列表（逗号分隔）
  required: true

display_filter: 
  type: string
  description: Wireshark显示过滤器
  required: false
  default: ""

limit: 
  type: integer
  description: 最多返回的行数（默认100）
  required: false
  default: 100

offset: 
  type: integer
  description: 跳过前N行
  required: false
  default: 0
```

**调用示例**:
```python
# 提取IP和端口
mcp__wireshark__wireshark_extract_fields(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    fields="ip.src,ip.dst,tcp.srcport,tcp.dstport"
)

# 提取HTTP信息
mcp__wireshark__wireshark_extract_fields(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    fields="http.host,http.request.uri,http.response.code",
    display_filter="http"
)
```

**返回内容**:
制表符分隔的数据表格。

**常用字段**:
```
ip.src, ip.dst               # IP地址
tcp.srcport, tcp.dstport     # TCP端口
udp.srcport, udp.dstport     # UDP端口
frame.time, frame.number     # 时间和包号
tcp.flags.syn, tcp.flags.ack # TCP标志
http.host, http.request.uri  # HTTP信息
dns.qry.name, dns.resp.addr  # DNS信息
```

**使用场景**:
- 自定义数据提取
- 批量数据分析
- 统计报表生成

---

### 3.5 wireshark_extract_smtp_emails

**用途**: 提取SMTP邮件元数据。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true

limit: 
  type: integer
  description: 最多返回的邮件数（默认50）
  required: false
  default: 50
```

**调用示例**:
```python
mcp__wireshark__wireshark_extract_smtp_emails(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap"
)
```

**使用场景**:
- 邮件问题排查
- 邮件服务器分析

---

### 3.6 wireshark_follow_stream

**用途**: 重组和查看完整的流数据。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true

stream_index: 
  type: integer
  description: 流ID（从conversations获取）
  required: true

protocol: 
  type: string
  description: 流协议（tcp, udp, tls, http, http2）
  required: false
  default: "tcp"

output_mode: 
  type: string
  description: 输出格式（ascii, hex, raw）
  required: false
  default: "ascii"

limit_lines: 
  type: integer
  description: 最多返回的行数（默认500）
  required: false
  default: 500

offset_lines: 
  type: integer
  description: 跳过前N行
  required: false
  default: 0

search_content: 
  type: string
  description: 在流中搜索的内容
  required: false
  default: ""
```

**调用示例**:
```python
# 基本调用
mcp__wireshark__wireshark_follow_stream(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    stream_index=0
)

# 搜索特定内容
mcp__wireshark__wireshark_follow_stream(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    stream_index=0,
    search_content="error"
)
```

**返回内容**:
重组后的流数据。

**使用场景**:
- 完整会话分析
- Payload查看
- HTTP请求/响应查看

---

### 3.7 wireshark_list_ips

**用途**: 列出所有唯一IP地址。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true

type: 
  type: string
  description: IP类型（src, dst, both）
  required: false
  default: "both"
```

**调用示例**:
```python
mcp__wireshark__wireshark_list_ips(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    type="both"
)
```

**返回内容**:
唯一IP地址列表。

**使用场景**:
- 识别参与主机
- IP范围分析

---

### 3.8 wireshark_search_packets

**用途**: 搜索包含特定数据的数据包。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true

match_pattern: 
  type: string
  description: 搜索模式
  required: true

search_type: 
  type: string
  description: 搜索类型（string, hex, regex）
  required: false
  default: "string"

scope: 
  type: string
  description: 搜索范围（bytes, details, filter）
  required: false
  default: "bytes"

limit: 
  type: integer
  description: 最多返回的匹配数（默认50）
  required: false
  default: 50
```

**调用示例**:
```python
# 搜索字符串
mcp__wireshark__wireshark_search_packets(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    match_pattern="error",
    scope="details"
)

# 搜索十六进制
mcp__wireshark__wireshark_search_packets(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    match_pattern="deadbeef",
    search_type="hex",
    scope="bytes"
)

# 使用过滤器
mcp__wireshark__wireshark_search_packets(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    match_pattern="http.response.code == 500",
    scope="filter"
)
```

**使用场景**:
- 搜索错误信息
- 查找特定数据
- 异常事件定位

---

## 4. 安全检测工具

### 4.1 wireshark_detect_dos_attack

**用途**: 检测DoS/DDoS攻击模式。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true
```

**调用示例**:
```python
mcp__wireshark__wireshark_detect_dos_attack(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap"
)
```

**返回内容**:
DoS检测报告，包含：
- SYN洪水检测
- ICMP洪水检测
- UDP洪水检测
- DNS放大攻击检测

**使用场景**:
- DDoS攻击检测
- 异常流量分析

---

### 4.2 wireshark_detect_port_scan

**用途**: 检测端口扫描。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true

threshold: 
  type: integer
  description: 最少目的端口数才判定为扫描（默认15）
  required: false
  default: 15
```

**调用示例**:
```python
mcp__wireshark__wireshark_detect_port_scan(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    threshold=10
)
```

**返回内容**:
端口扫描检测结果。

**使用场景**:
- 端口扫描检测
- 安全审计

---

### 4.3 wireshark_detect_arp_spoofing

**用途**: 检测ARP欺骗。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true
```

**调用示例**:
```python
mcp__wireshark__wireshark_detect_arp_spoofing(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap"
)
```

**返回内容**:
ARP欺骗检测结果，包含：
- 重复IP-MAC映射
- ARP flood检测

**使用场景**:
- ARP欺骗检测
- 中间人攻击分析

---

### 4.4 wireshark_detect_dns_tunnel

**用途**: 检测DNS隧道。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true
```

**调用示例**:
```python
mcp__wireshark__wireshark_detect_dns_tunnel(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap"
)
```

**返回内容**:
DNS隧道检测结果，包含：
- 长查询检测
- TXT滥用检测
- 子域名熵分析

**使用场景**:
- DNS隧道检测
- 数据外泄检测

---

### 4.5 wireshark_check_threats

**用途**: 匹配威胁情报（URLhaus）。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true
```

**调用示例**:
```python
mcp__wireshark__wireshark_check_threats(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap"
)
```

**返回内容**:
威胁情报匹配结果。

**使用场景**:
- 恶意流量检测
- 安全审计

---

### 4.6 wireshark_analyze_suspicious_traffic

**用途**: 综合可疑流量分析。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true
```

**调用示例**:
```python
mcp__wireshark__wireshark_analyze_suspicious_traffic(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap"
)
```

**返回内容**:
综合异常分析报告，包含：
- 明文传输检测
- 异常端口使用
- 数据流量异常

**使用场景**:
- 综合安全分析
- 异常行为检测

---

### 4.7 wireshark_extract_credentials

**用途**: 扫描明文凭证。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true
```

**调用示例**:
```python
mcp__wireshark__wireshark_extract_credentials(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap"
)
```

**返回内容**:
明文凭证检测结果，包含：
- HTTP Basic Auth
- FTP密码
- Telnet凭证

**使用场景**:
- 凭证泄露检测
- 安全审计

---

## 5. 数据操作工具

### 5.1 wireshark_filter_save

**用途**: 过滤数据包并保存到新文件。

**参数**:
```yaml
input_file: 
  type: string
  description: 源pcap文件
  required: true

output_file: 
  type: string
  description: 目标pcap文件
  required: true

display_filter: 
  type: string
  description: Wireshark显示过滤器
  required: true
```

**调用示例**:
```python
# 时间过滤
mcp__wireshark__wireshark_filter_save(
    input_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    output_file="C:\\Users\\Administrator\\Desktop\\filtered.pcap",
    display_filter='frame.time >= "2026-05-28 10:25:00" && frame.time <= "2026-05-28 10:35:00"'
)

# 端口过滤
mcp__wireshark__wireshark_filter_save(
    input_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    output_file="C:\\Users\\Administrator\\Desktop\\filtered.pcap",
    display_filter="tcp.port == 8000"
)

# IP过滤
mcp__wireshark__wireshark_filter_save(
    input_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    output_file="C:\\Users\\Administrator\\Desktop\\filtered.pcap",
    display_filter="ip.addr == 192.168.1.100"
)
```

**使用场景**:
- 时间窗口裁剪
- 流量过滤
- 减小文件大小

---

### 5.2 wireshark_merge_pcaps

**用途**: 合并多个pcap文件。

**参数**:
```yaml
output_file: 
  type: string
  description: 合并后的输出文件
  required: true

input_files: 
  type: string
  description: 输入文件列表（逗号分隔）
  required: true
```

**调用示例**:
```python
mcp__wireshark__wireshark_merge_pcaps(
    output_file="C:\\Users\\Administrator\\Desktop\\merged.pcap",
    input_files="file1.pcap,file2.pcap,file3.pcap"
)
```

**使用场景**:
- 合并多个捕获文件
- 完整时间线重建

---

### 5.3 wireshark_editcap_split

**用途**: 拆分pcap文件。

**参数**:
```yaml
input_file: 
  type: string
  description: 源pcap文件
  required: true

output_prefix: 
  type: string
  description: 输出文件前缀
  required: true

packets_per_file: 
  type: integer
  description: 每个文件的包数（二选一）
  required: false
  default: 0

seconds_per_file: 
  type: integer
  description: 每个文件的秒数（二选一）
  required: false
  default: 0
```

**调用示例**:
```python
# 按包数拆分
mcp__wireshark__wireshark_editcap_split(
    input_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    output_prefix="C:\\Users\\Administrator\\Desktop\\split",
    packets_per_file=1000
)

# 按时间拆分
mcp__wireshark__wireshark_editcap_split(
    input_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    output_prefix="C:\\Users\\Administrator\\Desktop\\split",
    seconds_per_file=60
)
```

**使用场景**:
- 大文件拆分
- 时间段分析

---

### 5.4 wireshark_editcap_trim

**用途**: 裁剪pcap文件到时间窗口。

**参数**:
```yaml
input_file: 
  type: string
  description: 源pcap文件
  required: true

output_file: 
  type: string
  description: 目标pcap文件
  required: true

start_time: 
  type: string
  description: 开始时间（可选）
  required: false
  default: ""

stop_time: 
  type: string
  description: 结束时间（可选）
  required: false
  default: ""
```

**调用示例**:
```python
mcp__wireshark__wireshark_editcap_trim(
    input_file="C:\\Users\\Administrator\\Desktop\\capture.pcap",
    output_file="C:\\Users\\Administrator\\Desktop\\trimmed.pcap",
    start_time="2026-05-28 10:25:00",
    stop_time="2026-05-28 10:35:00"
)
```

**使用场景**:
- 时间窗口裁剪
- 减小文件大小

---

## 6. 其他工具

### 6.1 wireshark_analyze_tcp_health

**用途**: 分析TCP连接健康状态。

**参数**:
```yaml
pcap_file: 
  type: string
  description: pcap/pcapng文件的绝对路径
  required: true
```

**调用示例**:
```python
mcp__wireshark__wireshark_analyze_tcp_health(
    pcap_file="C:\\Users\\Administrator\\Desktop\\capture.pcap"
)
```

**返回内容**:
TCP健康统计，包含：
- 重传统计
- 重复ACK统计
- 零窗口统计
- 连接重置统计

**使用场景**:
- TCP问题分析
- 网络质量评估

---

### 6.2 wireshark_get_capabilities

**用途**: 获取当前Wireshark MCP服务器的能力。

**调用示例**:
```python
mcp__wireshark__wireshark_get_capabilities()
```

**返回内容**:
服务器支持的工具列表。

**使用场景**:
- 检查服务器能力
- 调试连接问题

---

## 典型调用流程

### 流程1: 基础分析流程

```
1. wireshark_open_file        # 打开文件，获取概览
2. wireshark_get_file_info    # 获取文件详情
3. wireshark_quick_analysis   # 快速分析
4. wireshark_stats_expert_info # 异常检测
5. 输出报告
```

### 流程2: 深信服VDI问题分析

```
1. wireshark_open_file                # 打开文件
2. wireshark_extract_fields          # 提取端口信息
3. 匹配深信服端口（参考port-rules.md）
4. wireshark_get_packet_list         # 获取VDC相关流量
   ├─ display_filter: "tcp.port == 8000"
5. wireshark_get_packet_list         # 获取Agent心跳
   ├─ display_filter: "tcp.port == 8592"
6. wireshark_analyze_tcp_health      # TCP健康分析
7. wireshark_follow_stream           # 分析异常流
8. 输出报告
```

### 流程3: 时间窗口分析

```
1. wireshark_open_file                # 打开文件
2. wireshark_filter_save             # 过滤时间窗口
   ├─ display_filter: "frame.time >= \"2026-05-28 10:25:00\" && frame.time <= \"2026-05-28 10:35:00\""
3. wireshark_quick_analysis           # 分析过滤后的文件
4. wireshark_stats_expert_info        # 异常检测
5. 输出报告
```

### 流程4: 安全分析

```
1. wireshark_open_file                # 打开文件
2. wireshark_detect_dos_attack       # DoS检测
3. wireshark_detect_port_scan        # 端口扫描检测
4. wireshark_detect_arp_spoofing     # ARP欺骗检测
5. wireshark_check_threats            # 威胁情报匹配
6. wireshark_analyze_suspicious_traffic # 可疑流量分析
7. 输出报告
```

## 错误处理

### 常见错误及处理

| 错误 | 原因 | 处理方法 |
|------|------|---------|
| FileNotFound | 文件不存在 | 检查文件路径是否正确 |
| ToolNotFound | 工具不可用 | 检查Wireshark MCP服务器状态 |
| ExecutionError | 执行失败 | 检查文件格式、权限 |
| Timeout | 超时 | 检查文件大小，拆分大文件 |

### 超时设置

对于大文件处理，建议设置更长超时：
```python
# 设置5分钟超时
timeout=300000  # 300秒 = 5分钟
```

## 参考资料

- [深信服端口规则](port-rules.md)
- [协议规则参考](protocol-rules.md)
- [问题分类框架](problem-categories.md)
- Wireshark官方文档