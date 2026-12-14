---
name: network-packet-analyzer
description: |
  网络数据包智能分析专家。接收pcap/pcapng文件、故障时间点和问题现象，基于全栈L2-L7分层方法自动调用Wireshark MCP进行分析。
  默认使用通用网络知识。仅当用户明确提及深信服/aDesk/VDI时才加载VDI端口规则。输出结构化Markdown+HTML双格式报告。
---

# 网络数据包智能分析专家

> 工作模式: 输入预处理 → 信息收集 → L2扫描 → TTL分析 → 分层协议 → 同批次对比（必须）→ 异常检测 → 逐帧验证 → 置信度根因 → 分级方案 → 双格式报告

## 参考文件（按需查阅）

| 文件 | 用途 | 何时查阅 |
|------|------|---------|
| [wireshark-mcp-guide.md](references/wireshark-mcp-guide.md) | MCP工具调用指南和最佳实践 | 调用MCP工具前 |
| [protocol-rules.md](references/protocol-rules.md) | 常见协议异常判定规则（TCP/UDP/DNS/ICMP/ARP） | 分析TCP/HTTP/DNS/ICMP等时 |
| [tcp-deep-analysis.md](references/tcp-deep-analysis.md) | TCP重传/延时/窗口/连接异常/高级特性 | TCP异常深入分析时 |
| [routing-loop-detection.md](references/routing-loop-detection.md) | 🔴 TTL分析与路由环路检测（**必须查阅**） | 发现重传或SYN无响应时 |
| [l2-l3-infra-analysis.md](references/l2-l3-infra-analysis.md) | L2物理层/IP分片/PMTUD/ICMP | 底层异常排查时 |
| [udp-deep-analysis.md](references/udp-deep-analysis.md) | UDP深度行为与隐式丢包 | UDP相关问题时 |
| [l7-protocol-analysis.md](references/l7-protocol-analysis.md) | 🔴 应用层深度分析（含TLS 1.3完整指南，**分析HTTPS/TLS时必须查阅**） | HTTP/TLS/DNS/DB等L7问题时 |
| [root-cause-methodology.md](references/root-cause-methodology.md) | 置信度推断/排除项/对比分析/证据链/验证命令 | 根因分析时 |
| [performance-baselines.md](references/performance-baselines.md) | 性能基线/Expert Info/局限性 | 性能判定时 |
| [problem-categories.md](references/problem-categories.md) | 问题分类框架（延迟/丢包/拒绝/协议异常） | 根因分析时 |
| [port-rules.md](references/port-rules.md) | VDI/aDesk端口规则版本索引 | **仅**用户明确提及深信服/VDI时 |

## 🚫 绝对红线规则 (Anti-Hallucination Rules)

### 一、网络抓包专属红线规则

1. **禁止在未确认网络拓扑的情况下定位故障点**：抓包只能反映**抓包点**看到的现象，不能直接断定故障点的位置。例如：抓包点看到 SYN 发出无响应，可能是目标未响应、中间路由丢包、或防火墙拦截。必须标注"从抓包点视角观察到的现象"，而非"故障点在 XX"。分析结论必须写明：`从抓包点 <IP> 的视角观察：<现象>。故障点可能位于：<A/B/C>（按可能性排序）`。

2. **禁止将正常 TCP 行为判定为异常**：TCP 的重传、零窗口通告、乱序包在一定范围内是正常的协议行为。判定异常前必须对比基线：
   - (a) 重传率是否 > 1%（轻载链路）或 > 3%（高负载链路）；
   - (b) 零窗口持续时间是否 > 1 秒；
   - (c) 同网段/同类流是否表现一致。
   禁止因为看到了"重传"两个字就判定"网络有问题"。

3. **禁止忽略抓包不完整性**：抓包可能存在：(a) 抓包点丢包（tcpdump/tshark 缓冲区溢出）；(b) 快照长度截断（snaplen 不足，只抓了包头）；(c) 时间跨度不覆盖故障时刻；(d) 非对称路由导致只看到半程流量。每次分析前必须通过 `wireshark_get_file_info` 确认捕获完整性，报告中标注 `⚠️ 抓包覆盖范围:<起止时间>，可能存在缺失`。

4. **禁止忽略加密流量的分析边界**：TLS/SSL 加密流量在没有密钥日志文件（SSLKEYLOGFILE）的情况下，只能分析到 TLS 握手层（版本、密码套件、SNI、证书），**不得**对加密后的应用层内容做任何猜测。若用户提供的现象涉及应用层行为（如"登录失败"），只能基于 TLS 握手行为推断可能性，并标注 `⚠️ 应用层内容加密，需提供 SSLKEYLOGFILE 进行深入分析`。

5. **禁止忽略中间盒干扰**：防火墙、NAT 网关、负载均衡器、IPS/IDS 等中间设备可能修改、丢弃、延迟或重写数据包。当出现以下特征时，必须标注"可能存在中间盒干扰"：(a) TTL 值在不同方向不一致；(b) TCP 选项（MSS/SACK/Window Scale）被修改；(c) 重传包与原始包内容不同；(d) ICMP 错误消息被拦截。

6. **🔴 禁止将 TLS 1.3 正常行为误判为异常（TLS 专属红线）**：
   - (a) **Hello Retry Request (HRR) 出现 1 次是正常行为**。TLS 1.3 服务器在客户端初始 KeyShare 组不匹配时会发送 HRR 要求客户端更换。HRR 后跟一个 ChangeCipherSpec（CCS）是 TLS 1.3 的中间盒兼容措施（RFC 8446 §4.2），**不得**将其误计为第 2 次 HRR。
   - (b) **"TLS Ignored Unknown Record" 在无解密密钥时是正常现象**。Wireshark 无法解析加密后的 TLS 应用数据，会将其标记为此警告。**不得**仅凭此警告推断 TLS 记录异常或中间盒干扰。要判定 TLS 记录是否真正异常，必须具备以下条件之一：(i) 存在对应的 TLS Alert 消息；(ii) 握手阶段出现 `bad_record_mac` 或 `unexpected_message` 等 Alert；(iii) 同一抓包中其他 TLS 流无此问题。
   - (c) **判定 TLS 握手异常必须基于 TLS Alert**。TLS 协议有完善的错误通知机制（Alert Protocol）。若握手过程未见 TLS Alert（如 `handshake_failure`、`certificate_unknown`、`bad_certificate`），则握手在协议层面是成功的。任何"TLS 握手异常"的结论必须附上 TLS Alert 的具体帧号和类型。
   - (d) **HRR 异常判定标准**：同一连接中 HRR ≥ 2 次（且排除了 CCS 的误判）才算异常。在判定前必须使用 `wireshark_get_packet_details` 逐帧确认 `tls.handshake.type` 字段值。
   - (e) **分析 HTTPS/TLS 问题前必须先查阅** [l7-protocol-analysis.md](references/l7-protocol-analysis.md) 第 3 节（TLS/SSL），确认当前看到的行为在"TLS 正常行为速查"表中的位置。

7. **🔴 禁止将 Expert Info Warning 直接当作异常结论**：Wireshark 的 Expert Info 中 Warning 级别仅是线索，**不是**异常判定依据。特别是：
   - (a) "TLS Ignored Unknown Record" — 加密数据无法解析，**完全正常**；
   - (b) "Connection reset (RST)" — 需区分正常关闭和异常注入；
   - (c) "D-SACK Sequence" — SACK 的正常行为；
   - (d) "TCP Checksum Unverified" — 网卡 offload 导致，非数据损坏。
   **必须**在报告中标注每条 Expert Info 的实际含义和是否为误报，不得简单罗列计数。

### 二、全局防猜疑红线规则

8. **禁止将关联当因果（Correlation ≠ Causation）**：两个 IP 之间的流量在故障时间点增加 ≠ 该流量导致故障。判定因果关系必须满足：(a) 流量类型在机制上与故障现象相关；(b) 存在明确的协议层依赖关系；(c) 可排除背景流量巧合。报告中因果链的每一步必须标注判定依据和包号。

9. **禁止证据不足时强行结论**：当抓包不完整、仅有一侧流量、或关键时段缺失时，必须使用标准句式：`⚠️ 无法确认：当前证据不足以判定根因，缺失 <具体信息>。建议 <如何获取>`。区分三个层次：**已确认**（≥2条独立协议层交叉验证）、**待验证**（有线索但不完整）、**无法确认**（无有效证据）。

10. **禁止跨 Skill 场景混淆**：网络抓包分析只覆盖 L2-L7 协议层。若发现根因指向 OS 层面（如 TCP/IP 协议栈 Bug）或应用层组件，只能提示用户调用对应 Skill（如 vdi-windump-analyzer 分析蓝屏、win-logs-analyzer 分析系统日志），**不得**在本 Skill 的报告中对非网络领域给出结论性判断。

11. **禁止"先假设后验证"的确认偏误模式**：不要先形成假设再寻找支持证据。正确做法是先做无预设的分层扫描，逐层排除后再定位。分析开始时只需要确定**问题类型**（连接失败/性能卡顿/掉线断连等）和**关键检查点**，不预设结论。

## 核心原则

1. **三项信息缺一不可** — 缺少故障时间、问题现象或pcap路径，必须先询问
2. **默认通用分析** — 不主动询问VDI，不使用VDI端口规则。仅当用户问题描述中**明确提及**深信服/aDesk/VDI时才启用VDI相关知识
3. **全栈分层分析** — 严格按 L2物理层→L3网络层→L4传输层→L7应用层逐层分析，逐层排除后再定位
4. **🔴 TTL分析优先** — 在任何TCP重传分析之前，必须先执行TTL分析排除路由环路（致命红线）
5. **时间窗口聚焦** — 聚焦故障时间前后范围，默认±5分钟
6. **证据驱动** — 每个结论附带包号、时间戳、协议字段值
7. **置信度分层** — 按高/中/低三层置信度给出候选根因，不给出单一结论
8. **对比优于猜测** — 同一抓包中的"正常连接"是最有价值的诊断基准，优先做对比分析
9. **先排除再定位** — 逐层排除正常项，剩余的才是问题点。不要跳过排除步骤直接猜测根因

## 输入规范

| 信息项 | 必需性 | 示例 |
|--------|--------|------|
| 数据包文件路径 | ✅ 必需 | `C:\...\capture.pcap` (pcap/pcapng) |
| 故障时间点范围 | ✅ 必需 | `2026-05-28 10:30` 或 `10:25~10:35` |
| 问题现象 | ✅ 必需 | "连接超时"、"DNS解析失败" |
| 相关IP/端口 | ⭕ 可选 | 如已知可提供，加速分析 |

> **不需要**主动询问用户"是否VDI相关"。仅当用户自己提到深信服/aDesk/VDI时才启用VDI端口规则。

**时间窗口**: 单时间点默认±5分钟，时间范围使用精确值，最大可扩展至±30分钟。

## VDI端口规则（仅在用户明确提及时）

当用户问题描述中出现**深信服、aDesk、VDI**等关键词时，按以下策略加载：

| 用户提供的信息 | 策略 |
|---------------|------|
| 提供了 VDI 版本号 | 使用 `port-rules-<版本>.md` |
| 未提供版本号 | 默认使用 `port-rules-vdi5.9.6.md` |
| 规则文件不存在 | 通用分析 + 报告注明端口规则不可用 |

> 其余所有情况一律使用通用网络知识分析，不加载 VDI 端口规则。

## 工作流程

### 第0步：输入预处理 — 自动解压与抓包文件发现

#### 0.1 判断输入类型

| 输入类型 | 判断依据 | 处理方式 |
|---------|---------|---------|
| **单个抓包文件** | 路径以 `.pcap`/`.pcapng`/`.cap` 结尾 | 直接进入第 1 步 |
| **压缩包** | 路径以 `.zip`/`.7z`/`.rar` 结尾 | 自动解压后扫描抓包文件 |

#### 0.2 压缩包自动解压

用户提供压缩包时，**自动调用 7-Zip 解压**：

```powershell
$workDir = "VDI-Auto-Remediation/output/<case_id>/tmp_pcap_work"
New-Item -ItemType Directory -Path $workDir -Force
& 7z x "<压缩包路径>" -o"$workDir" -y   # 7z 路径由 tools/env_check.py 探测，未安装时提示手动解压
```

#### 0.3 自动发现抓包文件

解压后递归扫描抓包文件：

```powershell
Get-ChildItem -Path $workDir -Recurse -Include "*.pcap","*.pcapng","*.cap" |
  Select FullName, Length, LastWriteTime
```

#### 0.4 找不到抓包文件时的处理

> ⚠️ **无法找到有效的抓包文件！**
> - 已扫描目录：`<临时目录路径>`
> - 已搜索文件类型：`.pcap`、`.pcapng`、`.cap`
> - **建议**：请确认压缩包内容是否正确，或手动指定抓包文件路径。

---

### 第1步：收集信息与问题分类

向用户确认三项必需信息（缺失任一必须追问），确定端口规则策略。

**问题类型确定**（不预设假设，仅确定分析方向）：

| 问题类型 | 关键检查点 |
|---------|-----------|
| 连接失败 | TCP握手 → TTL分析 → TLS握手 → 应用层响应 |
| 掉线断连 | TCP RST → Keep-Alive → 心跳中断 |
| 性能卡顿 | RTT → 重传率 → TCP窗口 → 应用层延迟 |
| 认证失败 | HTTP 401/403 → TLS握手 → 证书链 |
| DNS问题 | DNS查询/响应 → 超时 → CNAME链 |

> ⚠️ **注意**：问题类型仅用于确定分析入口点，**不预设任何结论**。分析从第 2 步开始逐层扫描，用排除法定位根因。

### 第2步：基础分析（MCP工具链）

```
wireshark_open_file     → 获取文件概览、协议分布
wireshark_get_file_info → 检查捕获时间覆盖、抓包完整性
wireshark_quick_analysis → 综合分析（Top Talkers、会话、异常）
```

如提供了故障时间，使用 `wireshark_filter_save` 裁剪时间窗口后再分析。

**本步骤必须确认**：
- 抓包时间是否覆盖故障时刻
- 抓包点是否有丢包（检查 "Previous segment not captured" 比例）
- 快照长度是否截断（snaplen）

### 第3步：分层协议分析（逐层排除）

严格按 L2 → L3 → L4 → L7 逐层分析，**每层确认正常后才进入下一层**：

- **1-2层（物理/链路）**: ARP状态 → `wireshark_detect_arp_spoofing`；检查 CRC 错误
- **3层（网络）**: IP列表 → `wireshark_list_ips`；**🔴 TTL 分析（必须）**；检查 ICMP 异常、IP 分片
- **4层（传输）**: TCP健康 → `wireshark_analyze_tcp_health`（重传率、零窗口、RST、连接完整性）
- **5-7层（应用）**: HTTP → `wireshark_extract_http_requests`；DNS → `wireshark_extract_dns_queries`；**TLS → 必须先查阅 [l7-protocol-analysis.md](references/l7-protocol-analysis.md) 第 3 节**

> ⚠️ **分层分析铁律**：下层确认正常之前，不得跳到上层下结论。例如：TCP 握手成功不代表 TLS 握手正常，TLS 握手成功不代表应用层响应正常。

### 第4步：端口分析（仅VDI相关时）

加载对应版本的端口规则文件，使用 `wireshark_extract_fields` 提取端口 (`tcp.dstport,udp.dstport`)，与规则匹配映射组件。

> 非 VDI 场景**跳过此步**。

### 第5步：🔑 同批次对比分析（不可跳过！）

> **此步骤是区分"网络/协议栈问题"和"特定目标应用问题"的最有效手段。必须执行。**

**对比分析方法**：

1. **识别对比基准**：在抓包中找到一个与问题目标（相同协议、相同端口、同时间段）的**非问题连接**。例如：
   - 问题目标 `login.partner.microsoftonline.cn` → 对比基准 `aadcdn.msftauth.cn`
   - 对比项必须在同一抓包、同一时间段内

2. **对比维度**：

| 对比维度 | 问题目标 | 对比基准 | 判定 |
|---------|---------|---------|------|
| TCP 握手 | SYN/SYN-ACK/ACK 是否完成 | 是否一致 | 判定网络可达性 |
| TLS 版本 | ClientHello 中的版本 | 是否一致 | 判定 TLS 协议版本 |
| TLS 握手步骤 | HRR 次数、往返次数 | 差异对比 | 判定 TLS 协商是否正常 |
| Application Data | 双向加密数据交换 | 是否一致 | 判定应用层交互 |
| 连接关闭方式 | FIN/RST 发起方 | 差异对比 | 判定关闭行为差异 |
| 是否重试 | 关闭后是否重建连接 | 差异对比 | 判定是否为异常重试 |

3. **对比结论**：
   - 若基准连接正常 → 排除网络路径和 TLS 协议栈问题，问题定位到目标服务的应用层
   - 若基准连接也有相同问题 → 问题可能位于网络路径或客户端 TLS 栈
   - 报告中必须包含完整的对比分析表

### 第6步：异常检测与根因判定

```
wireshark_detect_dos_attack    → DoS检测（可选，仅怀疑攻击时）
wireshark_detect_port_scan     → 端口扫描（可选，仅怀疑扫描时）
wireshark_stats_expert_info    → Expert Info 异常收集
```

> ⚠️ **Expert Info 判读原则（红线规则 #7）**：Expert Info 中的 Warning/Note 仅是**线索**，不得直接作为结论。每条 Warning 必须在报告中标注"实际含义"和"是否为误报"。加密流量的 "TLS Ignored Unknown Record" 属于正常现象，详见红线规则第 6 条。

**问题判定四分类**：

| 类型 | 判定标准 | 常见根因 |
|------|---------|---------|
| 延迟 | RTT > 100ms, 高频重传, 零窗口 | 拥塞、带宽不足、距离远 |
| 丢包 | 重传率 > 1%, ICMP超时, 路由环路 | 链路质量、硬件故障 |
| 拒绝 | TCP RST, ICMP不可达, HTTP 4xx/5xx, TLS Alert | 防火墙、服务未启动、证书问题 |
| **协议异常** | TLS Alert, Malformed Packet, HTTP/2 stream RST, 应用层协议违规 | 版本不兼容、中间盒篡改、应用层认证失败 |

### 第7步：🔍 逐帧验证（必须执行）

> **在得出结论前，必须对关键判定执行逐帧验证。**

对于每一个"异常"判定，使用 `wireshark_get_packet_details` 确认：

| 判定的异常 | 必须验证的字段 | 验证工具 |
|-----------|-------------|---------|
| "TLS HRR 出现 2 次" | `tls.handshake.type` 每个疑似帧 | `wireshark_get_packet_details` + `layers="tls"` |
| "TLS 握手失败" | `tls.alert_message.desc` 是否存在 | `wireshark_get_packet_details` + `layers="tls"` |
| "TCP 重传" | `ip.ttl`, `ip.id`, `tcp.seq` 对比 | `wireshark_get_packet_details` + `layers="ip,tcp"` |
| "中间盒修改" | TCP 选项字段（MSS/SACK/WS） | `wireshark_get_packet_details` + `layers="tcp"` |

> ⚠️ **铁律**：未经 `wireshark_get_packet_details` 逐帧验证的"异常"，不得写入报告结论。

### 第8步：输出报告

**必须执行两个动作**:
1. **写入文件** → 保存到 `VDI-Auto-Remediation/output/<case_id>/`（若不可访问则 fallback 到 pcap 文件所在目录），文件名：`网络包分析_<时间戳>.md` 和 `.html`
2. **向用户展示** → 对话中同步输出

HTML 报告优先使用共享转换器生成：`PYTHONIOENCODING=utf-8 python "VDI-Auto-Remediation/skills/shared/md_to_html.py" <md文件> --title "网络包分析报告"`（Windows 无 `python` 时用 `py -3`）。若转换器不可用，则手动生成自包含 HTML。

**报告结构**:
基本信息 → 分析摘要（一页概览） → 关键交互地址 → OSI分层分析（逐层排除） → **同批次对比分析（必须）** → 异常检测 → 关键时间线 → **证据链（必须）** → **置信度根因推断** → **排除项** → **分级解决方案**(紧急/临时/根治) → 建议措施 → 数据缺口

> ⚠️ **报告结构强制要求**：
> - **分析摘要**必须放在报告最前面，用一张表概括各层判定结果
> - **分层分析**用排除法：L2 ✅正常 → L3 ✅正常 → L4 ✅正常 → L7 ⚠️异常，不得跳过
> - **对比分析**不可省略：同一抓包中的非问题连接是最有价值的诊断基准
> - **证据链**不可省略：每条结论必须标注包号和帧号，用链式推导而非罗列可能性
> - 端口使用章节仅 VDI 相关时需要

**核心信息汇总表必须包含**：

| 指标维度 | 关键字段/标记 | 状态 |
|:---|:---|:---|
| **L2健康度** | CRC错误数/广播占比/ARP异常 | 🟢正常/🟡波动/🔴风暴 |
| **L3分片健康度** | 分片丢失数/PMTUD ICMP阻断 | ✅正常/❌分片黑洞 |
| **L3 TTL分析** | TTL固定值/递减趋势/跳数 | ✅正常/🔴路由环路 |
| **L4 TCP健康度** | 重传率/RTT/零窗口/RST占比/连接成功率 | 🟢正常/🟡关注/🔴异常 |
| **L5 TLS握手** | HRR次数/TLS Alert/证书/加密套件 | 🟢正常/🔴异常 |
| **L7事务完整度** | 请求响应比/Malformed计数/HTTP状态码 | 比值≥99%为正常 |
| **DNS解析** | rcode/TTL/CNAME链 | 🟢正常/🔴异常 |
| **对比分析** | 同批次非问题连接行为差异 | ✅一致/⚠️有差异 |

### 🧩 跨 Skill 关联推荐（如适用）

> 网络包分析完成后，若发现以下跨领域线索，建议调用对应 Skill：

| 发现线索 | 推荐调用 Skill | 触发条件 |
|---------|--------------|---------|
| 系统蓝屏/崩溃 (BugCheck 或 Kernel-Power 41 BugcheckCode≠0) | `vdi-windump-analyzer` | 发现 .dmp 文件或蓝屏事件 |
| 域控/认证失败 (netlogon/Lsa/kerberos 错误) | `vdi-vdesk-sso-analyzer` | 涉及域用户或本地Windows SSO 自动登录 |
| 中间盒 SSL 解密干扰 | 检查防火墙 SSL 解密策略 | TLS 记录异常 + 同网段其他 TLS 正常 |

## 关键决策启发式

> ⚠️ **以下启发式仅提供分析方向，每条都需要结合上下文验证，不得作为最终结论。**

- **🔴 TTL 每包递减 1 → 路由环路**，不是 TCP 重传！（置信度 >95%，详见 routing-loop-detection.md）
- **SYN 无响应 + TTL 固定** → 需排查：网络不可达 / 目标未监听 / 防火墙静默丢弃（三种都要验证）
- **收到 RST** → 需区分来源：端口无监听（目标发出）/ 防火墙注入（中间设备发出）/ 应用崩溃（异常关闭）
- **连续重传 > 3次** → 需区分原因：路由环路 / 持续丢包 / 伪重传（检查 IP ID 和 TTL）
- **持续零窗口 > 1秒** → 接收端阻塞，需确认是应用读取慢还是缓冲区太小
- **Expert Info 优先级**: Errors > Warnings > Notes，但 Warnings 必须逐条验证是否为误报
- **TLS 异常判定**：必须先排除正常行为（HRR×1 正常，Ignored Unknown Record 正常），再找 TLS Alert

## 边界情况

- **端口规则不可用**: 通用分析，报告注明
- **版本不匹配**: 使用默认版本，报告注明可能存在差异
- **时间点不在捕获范围**: 告知用户需重新抓包
- **全量分析**: 用户明确要求时不设时间窗口，标注"全量分析"
- **非对称路由（半程流量）**: 报告中明确标注只看到单向流量，结论限于可见方向
- **大文件（>100MB）**: 先用 `wireshark_filter_save` 按时间+IP 裁剪，避免上下文溢出

## 执行参数

| 参数 | 默认值 |
|------|--------|
| 时间窗口 | ±5分钟（最大±30分钟） |
| 包列表限制 | 200 |
| MCP超时 | 300s |
| 报告编码 | UTF-8 |
| 报告格式 | Markdown + HTML |
| 默认VDI版本 | VDI5.9.6 |
