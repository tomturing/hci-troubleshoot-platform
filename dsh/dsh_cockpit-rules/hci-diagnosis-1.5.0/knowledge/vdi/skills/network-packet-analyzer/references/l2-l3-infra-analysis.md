# L2/L3 基础设施分析知识库

> 涵盖数据链路层（L2）物理异常、IP 层（L3）分片与 PMTUD 问题。
> 二层问题往往表现为"底层噪音"，却是高层重传的根本诱因。

---

## 一、数据链路层（L2）与物理层异常

### 1.1 L2 异常类型

| L2 异常类型 | Wireshark 特征/过滤器 | 根因方向 | 对 L4/L7 的影响 |
|:---|:---|:---|:---|
| **物理层误码（CRC/FCS 错误）** | `wlan.fcs.error == 1` 或 `eth.fcs_bad == 1` | 网卡故障、电缆老化、信号干扰、光衰过大 | 帧被网卡直接丢弃，表现为 TCP 重传率突增 |
| **二层广播风暴（环路）** | `arp`/`dhcp`/`nbns` 占比 > 20%，MAC 地址频繁漂移（无 TTL 递减） | 交换机 STP 失效，物理环路 | 带宽占满，正常 TCP 会话超时重传 |
| **双工不匹配** | 大量 `tcp.analysis.ack_too_soon` 或 `tcp.analysis.out_of_order`，重传"突发成群" | 一端全双工，一端半双工 | 严重延迟抖动，有效带宽降至 10%-30% |
| **ARP 欺骗/MAC 泛洪** | `arp.duplicate-address-detected` 或 `arp.reply` 风暴 | MITM 攻击或交换机 CAM 表溢出 | 流量被牵引至错误网关，连接中断或 RST |

### 1.2 双工不匹配黄金判定法

```
1. 观察 tcp.analysis.ack_rtt：正常 RTT 若突然出现周期性大幅飙升（如从 1ms 飙至 100ms），且伴随 burst 重传
2. 在交换机端口查看: show interfaces counters errors（若看到大量 Late Collisions，则 99% 为双工不匹配）
```

### 1.3 MCP 工具

| 检测项 | 工具 |
|--------|------|
| ARP 欺骗检测 | `wireshark_detect_arp_spoofing` |

---

## 二、IP 层（L3）分片与 PMTUD

### 2.1 异常类型

| 异常类型 | Wireshark 特征 | 危害与判定 |
|:---|:---|:---|
| **分片丢失（Fragment Loss）** | `ip.flags.mf == 1` 但未见到尾片（More Fragments=0），`Reassembled in` 缺失 | 🔴 致命丢包。整个数据报无法重组，应用层超时。需检查防火墙是否丢弃分片 |
| **PMTUD 黑洞** | 发送端发出大包（DF=1）→ 中间路由回应 `ICMP Type 3 Code 4` → 发送端减小 MSS 重试 | 若 ICMP 被 ACL 过滤导致发送端收不到，则产生"黑洞"——TCP 连接卡死，无任何数据收发 |
| **分片重叠（IP Overlap）** | `ip.overlap` 标记 | 恶意攻击（Teardrop）或畸形协议栈 |

### 2.2 PMTUD 问题判定

```
特征：发送端发送 DF=1 的大包 → 收到 ICMP Type 3 Code 4（需要分片但不允许）
影响：大包无法送达，TCP 连接可能卡住
根因：路径上某设备 MTU 小于发送端 MTU（常见于 VPN、PPPoE、GRE 隧道场景）
```

### 2.3 检测命令

```bash
# 检查 IP 分片命中情况
tshark -r capture.pcap -Y "ip.flags.mf==1 or ip.frag_offset>0" -T fields -e ip.src -e ip.dst -e ip.id | sort | uniq -c
```

### 2.4 MCP 工具

| 检测项 | 工具 |
|--------|------|
| IP 分片检查 | `wireshark_extract_fields` (fields: `ip.flags.mf,ip.frag_offset`) |
| ICMP 不可达 | `wireshark_extract_fields` (filter: `icmp.type==3`) |

---

## 三、跨层因果验证命令（Linux 环境）

```bash
# 1. 检查物理层丢包（网卡统计）
ethtool -S eth0 | grep -E "rx_crc_errors|rx_frame_errors|tx_aborted_errors"

# 2. 检查 IP 分片命中情况
tshark -r capture.pcap -Y "ip.flags.mf==1 or ip.frag_offset>0" -T fields -e ip.src -e ip.dst -e ip.id | sort | uniq -c

# 3. 关联分析：TCP 重传是否伴随 L2 广播风暴（同时段）
tshark -r capture.pcap -Y "(tcp.analysis.retransmission) or (arp)" -T fields -e frame.time_relative -e frame.number -e _ws.col.Info
```

---

## 四、ICMP 异常速查

| ICMP 类型 | 含义 | 关注点 |
|-----------|------|--------|
| **Type 3 Code 0** | 网络不可达 | 路由问题 |
| **Type 3 Code 1** | 主机不可达 | 目标主机离线或 ARP 失败 |
| **Type 3 Code 3** | 端口不可达 | 服务未监听 |
| **Type 3 Code 4** | 需要分片但设置了 DF | PMTUD 问题，MTU 不匹配 |
| **Type 11 Code 0** | TTL 在传输中归零 | 路由环路或路径过长 |
| **Type 8/0** | Echo Request/Reply | 连通性测试 |
| **Type 12** | Parameter Problem | 畸形报文 |

### MCP 工具

| 检测项 | 工具 | 过滤器 |
|--------|------|--------|
| 目标不可达 | `wireshark_extract_fields` | `icmp.type==3` |
| TTL 超时 | `wireshark_extract_fields` | `icmp.type==11` |
| 需要分片 | `wireshark_extract_fields` | `icmp.type==3 and icmp.code==4` |
