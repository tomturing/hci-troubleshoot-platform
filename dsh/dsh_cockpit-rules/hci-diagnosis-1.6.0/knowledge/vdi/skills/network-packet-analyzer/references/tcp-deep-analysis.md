# TCP 深度分析知识库

> 涵盖 TCP 重传机制、延时分析、窗口分析、连接异常、高级特性等完整知识。
> 分析 TCP 问题时按需查阅。

---

## 一、TCP 重传机制

TCP 重传是网络异常最核心的信号，分为以下类型：

| 重传类型 | 触发条件 | Wireshark 标记 | 严重程度 | 典型根因 |
|----------|---------|---------------|---------|---------|
| **经典重传（超时重传）** | RTO 超时未收到 ACK | `tcp.analysis.retransmission` | 🔴 高 | 网络丢包、链路拥塞、中间设备丢弃 |
| **快速重传（Fast Retransmit）** | 收到 3 个重复 ACK | `tcp.analysis.fast_retransmission` | 🟡 中高 | 轻度丢包，网络路径不稳定 |
| **伪重传（Spurious Retransmission）** | 实际 ACK 已到达但发送端未识别 | `tcp.analysis.spurious_retransmission` | 🟡 中 | ACK 延迟、路径不对称、NAT/防火墙干扰 |
| **序号外重传（Out-of-Order）** | 报文到达顺序与发送序号不一致 | `tcp.analysis.out_of_order` | 🟡 中 | 多路径路由、负载均衡、链路抖动 |
| **重复 ACK（Duplicate ACK）** | 接收端收到非期望序号报文 | `tcp.analysis.duplicate_ack` | 🟢 低-中 | 轻微丢包或乱序 |

### 重传判定逻辑

```
Step 1: 检查是否存在 tcp.analysis.retransmission
  → 是：标记为重传，记录帧编号、时间戳、源目的 IP/端口

Step 2: 区分重传子类型
  → 检查 tcp.analysis.fast_retransmission → 快速重传
  → 检查 tcp.analysis.spurious_retransmission → 伪重传
  → 以上均无 → 经典超时重传（最严重）

Step 3: 计算重传率
  → 重传率 = 重传包数 / 总 TCP 包数
  → < 0.1% → 正常 | 0.1%-1% → 需关注 | 1%-5% → 明显异常 | > 5% → 严重

Step 4: 检查重传的时间分布
  → 集中在特定时间段 → 突发拥塞
  → 持续均匀分布 → 链路质量差或带宽不足
  → 与特定会话关联 → 服务端或客户端问题
```

### ⚠️ 重传 vs 路由环路（关键区分）

> Wireshark 的 `tcp.analysis.retransmission` 标记基于 TCP 序列号相同判定，**无法区分** TCP 协议栈重传和路由环路复制包。

| 判别维度 | TCP 协议栈重传 | 三层路由环路 |
|----------|--------------|------------|
| `tcp.analysis.retransmission` 标记 | ✅ 有 | ✅ 也有（Wireshark 无法区分） |
| **TTL 行为** | 固定不变（每次重置为系统默认值） | **每包递减 1** |
| **IP Identification** | 每次重传生成新 IP ID | **完全相同**（同一包复制） |
| **发包间隔** | 指数退避（1s→2s→4s→...） | 极短（<1ms，网络转发速度） |
| **SYN-ACK 回应** | 最终可能收到 | **永远不会有** |

> 🔴 **必须先排除路由环路再分析重传**，详见 [routing-loop-detection.md](routing-loop-detection.md)。

---

## 二、RTO（重传超时）计算原理

```
RTO = SRTT + max(G, K * RTTVAR)
其中：
  SRTT = 平滑往返时间（指数加权移动平均）
  RTTVAR = 往返时间变化量（均值偏差）
  G = 时钟粒度（通常 1ms）
  K = 4
  初始 RTO = 1秒（RFC 6298）
  最小 RTO = 200ms（Linux 默认）
  RTO 指数退避：每次重传 RTO 翻倍（1s → 2s → 4s → 8s → ...）
```

**关键判定：**
- 观察到多次指数退避重传（1s→2s→4s→...）→ 持续无法收到响应，链路可能中断
- RTO 退避后又收到 ACK（伪重传）→ 延迟而非真正丢包

---

## 三、TCP 延时分析

### 延时类型与测量

| 延时类型 | 测量方法 | Wireshark 字段 | 正常参考值 |
|----------|---------|---------------|-----------|
| **DNS 解析延时** | DNS 请求到响应时间差 | `dns.time` | < 50ms（同运营商），< 200ms（跨运营商） |
| **TCP 握手延时** | SYN 到 SYN-ACK 时间（即 RTT） | `tcp.analysis.ack_rtt` / 手动计算 | < 50ms（同地域），< 200ms（跨地域） |
| **TLS 握手延时** | Client Hello 到 Finished | 手动计算各 RTT | 1-3 个 RTT |
| **应用首字节延时（TTFB）** | 最后握手 ACK 到第一个响应 | 手动计算 | < 200ms |
| **请求-响应延时** | 请求到完整响应 | 协议层计算 | 因业务而异 |
| **TCP 层 RTT** | `tcp.analysis.ack_rtt` | `tcp.analysis.ack_rtt` | 取决于网络路径 |

### 延时分析判定逻辑

```
Step 1: 测量 TCP 握手 RTT 作为基准
  → RTT = SYN-ACK 到达时间 - SYN 发出时间

Step 2: 对比应用层响应延时与 RTT
  → 应用延时 ≈ 1-2 × RTT → 正常（网络正常，应用处理快）
  → 应用延时 >> RTT → 服务器处理慢或应用层阻塞
  → 应用延时波动大 → 服务器负载不稳定

Step 3: 检查延迟突变（Jitter）
  → Jitter > 30% × 平均 RTT → 网络抖动明显

Step 4: 分析延时组成
  → DNS 延时占比高 → DNS 服务器问题
  → TLS 握手延时占比高 → 证书验证或加密协商问题
  → 服务端响应延时占比高 → 应用层问题（非网络问题）
```

---

## 四、TCP 窗口分析

| 窗口异常 | Wireshark 标记 | 含义 | 影响 | 根因 |
|----------|---------------|------|------|------|
| **零窗口（Zero Window）** | `tcp.analysis.zero_window` | 接收端通告窗口为 0 | 发送端暂停发送，严重降低吞吐量 | 接收端应用未及时读取缓冲区 |
| **窗口满（Window Full）** | `tcp.analysis.window_full` | 已发送数据量达接收端窗口 | 发送端等待 ACK | 接收端处理慢或窗口过小 |
| **窗口更新（Window Update）** | `tcp.analysis.window_update` | 接收端通知窗口已恢复 | 正常行为，频繁出现说明不稳定 | 应用间歇性读取数据 |
| **窗口缩放因子异常** | `tcp.options.wscale` | 缩放因子不合理 | 大 BDP 链路窗口不够大 | 中间设备修改 TCP 选项 |

### 窗口分析判定逻辑

```
Step 1: 检查 tcp.analysis.zero_window → 持续 >1s 为严重问题
Step 2: 检查 tcp.analysis.window_full → 吞吐量暂停
Step 3: 计算窗口利用率 → 持续 <50% 可能有拥塞控制限制
Step 4: 检查窗口缩放 → 是否被中间设备篡改
Step 5: 计算 BDP = RTT × 带宽 → BDP > 接收端窗口 → 窗口瓶颈
```

---

## 五、TCP 连接异常

| 连接异常 | Wireshark 标记/特征 | 含义 | 根因方向 |
|----------|-------------------|------|---------|
| **SYN 重传** | SYN 包多次出现，间隔指数退避 | 无法建立连接 | 目标不可达、防火墙拦截、端口未监听 |
| **RST（连接重置）** | `tcp.flags.reset == 1` | 连接被强制终止 | 服务端拒绝、防火墙重置、应用崩溃 |
| **连接拒绝** | SYN + RST 或 SYN + ICMP 不可达 | 服务端端口未监听 | 服务未启动、端口错误、ACL 拒绝 |
| **半开连接** | 只有 SYN，无 SYN-ACK 回复 | 连接未完成 | 防火墙丢弃、服务器过载 |
| **FIN 异常** | 未正常四次挥手，直接 RST | 非正常关闭 | 应用异常、超时被清理 |

### TCP 会话完整性（tcp.completeness）

| 值 | Wireshark 标注 | 含义 | 严重度 |
|----|---------------|------|--------|
| `1` | SYN_SENT | 仅发送 SYN，无 SYN-ACK | 🔴 目标无响应/防火墙拦截 |
| `3` | SYN_SENT + SYN_ACK | 收到 SYN-ACK 但无 ACK | 🟡 客户端未完成握手 |
| `7` | SYN-ACK + ACK | 三次握手完成 | ✅ 正常 |
| `15` | SYN-ACK-ACK + FIN | 有数据交换 | ✅ 正常 |
| `31` | 完整 | 有 SYN + 数据 + FIN | ✅ 正常 |
| `47` | 完整含 RST | 有 SYN + 数据 + RST | 🟡 异常终止 |

### 连接异常判定逻辑

```
Step 1: 统计连接成功率
  → 失败率 > 1% → 🔴 严重网络问题

Step 2: 区分失败类型
  → SYN + RST → 端口未监听（常规行为）
  → SYN + ICMP 不可达 → 路由/主机不可达
  → SYN 无任何回应 → 🔴 防火墙/ACL 静默丢弃
  → SYN 持续重传 + 无响应 → 报文中途被丢弃

Step 3: 检查 TCP Keep-Alive
  → Keep-Alive 无响应 → 连接已死但未清理
```

### TCP 关键字段解读

| 字段 | 过滤表达式 | 解读要点 |
|------|-----------|---------|
| **标志位 (Flags)** | `tcp.flags` | 0x002=SYN, 0x012=SYN-ACK, 0x010=ACK, 0x004=RST, 0x001=FIN |
| **窗口大小 (Window)** | `tcp.window_size_value` | 正常 > 4096；零窗口为接收端阻塞 |
| **MSS** | `tcp.options.mss_val` | 正常 1380-1460；过小(<536)说明路径 MTU 问题 |
| **SACK 支持** | `tcp.options.sack_perm` | 缺失 → 重传效率低，高丢包时吞吐严重下降 |
| **时间戳** | `tcp.options.timestamp` | 用于 RTT 计算和 PAWS 防回绕 |
| **窗口缩放因子** | `tcp.options.wscale.multiplier` | 过大/过小均影响吞吐 |
| **会话完整性** | `tcp.completeness` | 1=SYN_SENT(致命), 含RST=异常终止 |

---

## 六、TCP 高级特性分析

| TCP 高级异常 | Wireshark 表现 | 排障含义 |
|:---|:---|:---|
| **SACK 滥用/选项缺失** | 高重传场景下 `tcp.options.sack_perm` 缺失 | 未启用 SACK 导致一个窗口内丢一个包就必须重传整个窗口（Go-back-N），极大放大重传包数量 |
| **PAWS 失效** | 出现 `tcp.analysis.paws` 标记，时间戳选项异常 | 高带宽（>1Gbps）长肥网络下 Seq 号回绕导致数据错乱或 RESET |
| **TSO/GSO 假阳性** | 抓包出现巨大 `tcp.len`（如 64KB），Checksum 显示 Unverified | 网卡 TSO 特性导致，非真实大包，**分析重传时需忽略此类超大 Len 包** |

---

## 七、常见分析误区

1. **仅因重传就判定网络丢包** — 需先排除路由环路和伪重传
2. **仅因 Checksum Error 就判定数据损坏** — 需排除网卡 offload 假阳性
3. **仅因流量加密就判定正常** — 需检查 TLS 版本、证书有效性
4. **过度依赖单一指标下结论** — 需结合重传率、延时、窗口等多维度
5. **将 Expert Info 直接作为最终结论** — 仅是线索，需结合上下文验证

---

## 参考工具速查

| 检测项 | MCP 工具 | 过滤表达式 |
|--------|---------|-----------|
| 所有重传 | `wireshark_analyze_tcp_health` | `tcp.analysis.retransmission` |
| 快速重传 | `wireshark_extract_fields` | `tcp.analysis.fast_retransmission` |
| 零窗口 | `wireshark_extract_fields` | `tcp.analysis.zero_window` |
| 窗口满 | `wireshark_extract_fields` | `tcp.analysis.window_full` |
| RST 包 | `wireshark_extract_fields` | `tcp.flags.reset == 1` |
| 会话完整性 | `wireshark_extract_fields` | 字段: `tcp.completeness` |
| RTT | `wireshark_extract_fields` | 字段: `tcp.analysis.ack_rtt` |
