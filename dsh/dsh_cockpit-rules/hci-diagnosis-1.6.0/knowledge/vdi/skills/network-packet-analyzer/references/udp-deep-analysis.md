# UDP 深度行为与隐式丢包分析

> UDP 无重传机制，其"丢包"只能通过**应用层协议行为**反推。
> 本文档填补传统 TCP 中心化分析的 UDP 盲区。

---

## 一、UDP 异常检测场景

| UDP 场景 | 分析手法 | 异常判定标准 |
|:---|:---|:---|
| **DNS/SNMP 请求无响应** | 统计 `dns.flags.response == 0` 有无对应的 `dns.flags.response == 1` | 若请求包发出且无 ICMP 端口不可达，但无响应 → **UDP 静默丢包**（中间节点丢弃或服务器处理超时） |
| **UDP 数据报长度异常** | `udp.length` > 网络 MTU（通常 >1472）必然触发 IP 分片 | 若分片丢失，应用层（如 TFTP、RTP）将出现无法解码的花屏或文件破损 |
| **UDP 校验和错误（真实）** | `udp.checksum.status == "Bad"` 且抓包点不在本机环回（非 Offload） | 数据在传输中比特翻转，接收端会直接丢弃该 UDP 包，导致应用层丢包 |
| **ICMP 端口不可达** | UDP 发送后收到 ICMP Type 3 Code 3 | 目标端口无服务监听 |

---

## 二、UDP 常见应用与端口

| 应用 | 端口 | 协议 | 特点 |
|------|------|------|------|
| DNS | 53 | DNS | 查询/响应 |
| DHCP | 67/68 | DHCP | 配置分配 |
| SNMP | 161/162 | SNMP | 网络管理 |
| RTP | 动态 | 音视频 | 实时传输 |
| NTP | 123 | NTP | 时间同步 |

---

## 三、UDP 丢包间接判定法

由于 UDP 无重传，通过以下间接方式判定丢包：

1. **请求-响应配对**：统计请求包和响应包数量差异
2. **应用层序列号**：检查应用层序列号是否连续（如 RTP sequence number）
3. **ICMP 错误反馈**：目标不可达、端口不可达
4. **应用层超时重试**：同一 DNS query ID 多次出现 → 响应超时

---

## 四、MCP 工具

| 检测项 | 工具 |
|--------|------|
| DNS 查询 | `wireshark_extract_dns_queries` |
| 字段提取 | `wireshark_extract_fields` (fields: `udp.length,udp.checksum.status`) |
| DoS 检测 | `wireshark_detect_dos_attack` (含 UDP 洪水检测) |

## 五、Wireshark 过滤器速查

```wireshark
# UDP 流量
udp

# UDP 校验和错误
udp.checksum.status == "Bad"

# UDP 长度异常（> MTU）
udp.length > 1472

# DNS 查询
dns.qry.name

# ICMP 端口不可达
icmp.type == 3 and icmp.code == 3
```
