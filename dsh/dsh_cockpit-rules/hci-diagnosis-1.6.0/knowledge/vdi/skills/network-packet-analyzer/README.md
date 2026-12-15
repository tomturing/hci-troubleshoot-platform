# 网络数据包分析 Skill (network-packet-analyzer)

> 全栈（L2-L7）网络数据包智能分析专家，支持通用网络分析和深信服VDI专用分析。

---

## 快速开始

```
/network-packet-analyzer

数据包文件: <日志目录>/capture.pcap
故障时间点: 2026-05-28 10:30
问题现象: VDI桌面突然黑屏

# 可选
是否深信服VDI相关: 是
VDI版本: VDI5.9.6
```

---

## 文件结构

```
network-packet-analyzer/
├── SKILL.md                          # 核心技能文件（工作流程+决策逻辑）
├── README.md                         # 本文件
└── references/
    ├── port-rules.md                 # 端口规则版本索引
    ├── port-rules-vdi5.9.6.md        # VDI5.9.6端口规则（79条）
    ├── port-rules-vdi5.5.6.md        # VDI5.5.6端口规则（100条）
    ├── wireshark-mcp-guide.md        # Wireshark MCP工具调用指南
    ├── protocol-rules.md             # 常见协议异常判定规则
    ├── problem-categories.md         # 网络问题分类框架（延迟/丢包/拒绝）
    ├── tcp-deep-analysis.md          # [NEW] TCP重传/延时/窗口/连接异常/高级特性
    ├── routing-loop-detection.md     # [NEW] TTL分析与路由环路检测（L2+L3）
    ├── l2-l3-infra-analysis.md       # [NEW] L2物理层+IP分片+PMTUD+ICMP
    ├── udp-deep-analysis.md          # [NEW] UDP深度行为与隐式丢包分析
    ├── l7-protocol-analysis.md       # [NEW] 应用层深度分析+Malformed分类
    ├── root-cause-methodology.md     # [NEW] 置信度推断+排除项+分级方案+验证命令
    └── performance-baselines.md      # [NEW] 性能基线+Expert Info+局限性
```

---

## 核心能力全景

```
                    全栈 L2-L7 分析覆盖
┌─────────────────────────────────────────────┐
│ L7 应用层 │ HTTP/2, TLS, DNS, DB, SMB, Redis │
│ L4 传输层 │ TCP深度, UDP隐式丢包, 会话完整性  │
│ L3 网络层 │ TTL/环路, IP分片, PMTUD, ICMP    │
│ L2 链路层 │ CRC, 广播风暴, 双工, ARP欺骗     │
└─────────────────────────────────────────────┘
    关键增强
├── 🔴 TTL路由环路检测（致命红线，>95%置信度）
├── 📊 置信度分层根因推断（高/中/低三层）
├── 🚫 排除项系统分析（"不是什么"）
├── 🪜 分级解决方案（紧急/临时/根治）
├── 🔧 可执行验证命令（Linux + Windows）
├── 📄 双格式报告（Markdown + HTML）
└── 🏭 深信服VDI端口规则（条件性加载）
```

---

## 端口规则版本支持

| VDI版本 | 文件 | 记录数 | 状态 |
|---------|------|--------|------|
| VDI5.9.6 | port-rules-vdi5.9.6.md | 79条 | ✅ 完成 |
| VDI5.5.6 | port-rules-vdi5.5.6.md | 100条 | ✅ 完成 |

---

## 设计原则

- **SKILL.md 精简**: 只保留核心工作流程和决策逻辑，详细内容在 references/ 中按需查阅
- **端口数据准确**: 直接从 Excel 源文件提取，不经过中间CSV转换
- **条件性加载**: 仅在用户确认VDI相关时才加载端口规则文件
- **全栈分层分析**: 严格按 L2→L3→L4→L7 逐层分析，不遗漏任何层次
- **TTL分析优先**: 在任何TCP重传分析之前，必须优先排除路由环路

---

## 维护

### 更新端口规则

当深信服发布新版本端口列表时：
1. 将新 Excel 文件放入 `VDI网络相关数据材料` 目录
2. 运行提取脚本重新生成 `port-rules-vdi<版本>.md`
3. 更新 `port-rules.md` 索引文件

---

## 版本历史

| 版本 | 日期 | 说明 |
|------|------|------|
| 3.0.0 | 2026-07-15 | 重大合并重构：整合wireshark-packet-analyzer全栈L2-L7分析能力，新增7个参考文件（TTL环路检测、TCP深度、L2/L3基础设施、UDP深度、L7协议、根因方法论、性能基线），增强双格式报告+置信度推断+分级方案 |
| 2.0.0 | 2026-07-02 | 重构：精简SKILL.md(652→135行)、修复端口数据(从Excel精确提取)、port-rules.md改为版本索引 |
| 1.1.0 | 2026-07-01 | 增加版本选择功能，支持条件性使用端口规则 |
| 1.0.0 | 2026-07-01 | 初始版本 |
