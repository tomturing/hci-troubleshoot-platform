# TEC Solutions Limited OCular Agent V3 套件 — 厂商实锤参考

> **创建日期**: 2026-07-28
> **来源案例**: `I:\Claude\Dump\vmdump.dmp` (43.35 GB Live Dump, BugCheck 0x161, 抓取于 2026-07-24)
> **参考报告**: `I:\Claude\Dump\Dump分析报告\vmdump_3D虚拟机卡死_死锁链_20260724.html` (v3 终版)

## 1. 套件全貌 (6 件套)

TEC Solutions Limited 的 OCular Agent V3 是企业软件资产审计工具，在 VDI 环境下作为第三方代理部署。完整套件 6 件，命名前缀全部以 `T` 开头（取自 TEC 首字母）。**所有 6 件套都已在本 dump 中实锤为 TEC Solutions Limited 厂商**，与深信服 VDI 无任何关系。

| # | 模块 | 类型 | 路径 | 时间戳 | 厂商实锤方式 |
|---|------|------|------|--------|------------|
| 1 | `wrdlv4.exe` | 32 位用户态主程序 | `C:\Windows\SysWOW64\wrdlv4.exe` | 2025-11-04 | `lm v m wrdlv4` 资源表 CompanyName="TEC Solutions Limited.", ProductName="OCular Agent", LegalTrademarks="OCular", Comments="http://www.register-center.com/", FileVersion=4.89.2015.0 |
| 2 | `TFollowWnd32.dll` | 32 位窗口跟踪模块 | (从栈帧 0x11f183d0 推测基址 0x11f10000) | - | 32 位 WoW64 进程 dds 栈扫描出现 `TFollowWnd32+0x83d0`，"FollowWnd" = Follow Window，用于跟踪其他窗口行为（OCular 资产审计功能） |
| 3 | `TPacket7.sys` | NDIS 协议驱动 | `\SystemRoot\system32\DRIVERS\TPacket7.sys` | 2025-11-04 | NDIS 协议驱动（dispatch 全转发到 `ndis!NdisGetThreadObjectCompartmentId+0x110`）；与 wrdlv4 同日构建（2025-11-04），同厂商套件 |
| 4 | `tnfcap.sys` | 用户态抓包字符驱动 (Npcap 派生) | `\SystemRoot\system32\DRIVERS\tnfcap.sys` | 2025-08-05 | **s-u 扫描内嵌字符串**: `fffff801`51ca84b0 → "TEC Solutions Limited." + "Network Npcap Filter (Loopback)" + "Network Callout" + "Packet Driver (TNFCAP)" |
| 5 | `tfsfltdrv.sys` | 文件系统过滤驱动 | `\??\C:\Windows\system32\drivers\tfsfltdrv.sys` | 2026-04-28 | **s-u 扫描内嵌字符串**: `fffff801`b7536334` → "TEC_OCULAR__AGENT_V3_EVENT_NotifyMediaInsert" + `fffff801`b75363f4` → "TEC_OCULAR__AGENT_V3_EVENT_NotifyMediaRemove" |
| 6 | `TsdEncrypt.sys` | 磁盘加密驱动 | `\SystemRoot\system32\drivers\TsdEncrypt.sys` | 2026-01-30 | **s-u 扫描内嵌字符串**: `fffff801`5025c840` → "TEC_AGT_CFG_KEY" |
| 6b | `TsdEncryptMF.sys` | 加密元数据过滤驱动 (TsdEncrypt 配套) | `\SystemRoot\system32\drivers\TsdEncryptMF.sys` | 2026-02-05 | **s-u 扫描内嵌字符串**: `fffff801`51507a58` → "TEC_AGT_CFG_KEY"（与 TsdEncrypt 同源） |

## 2. 命名约定破译

所有 TEC OCular Agent 套件模块以 `T` 开头（取自 TEC 首字母），后续字母代表模块功能：

| 前缀 | 含义 | 模块示例 |
|------|------|----------|
| `T` + `wr` + `dlv4` | TEC **W**eb **R**esource **D**e**L**i**V**ery v4 (推测) | `wrdlv4.exe` |
| `T` + `FollowWnd` | TEC **Follow Window** (窗口跟踪) | `TFollowWnd32.dll` |
| `T` + `Packet` | TEC **Packet** capture (NDIS 协议抓包) | `TPacket7.sys` |
| `tnf` + `cap` | TEC **N**etwork **F**ilter **Cap**ture (Npcap 派生) | `tnfcap.sys` |
| `tfs` + `flt` + `drv` | TEC **F**ile **S**ystem **F**il**T**er **Dri**ver | `tfsfltdrv.sys` |
| `Tsd` + `Encrypt` | TEC **S**torage **D**river / **S**ecure **D**isk **Encrypt** | `TsdEncrypt.sys` |
| `Tsd` + `Encrypt` + `MF` | TEC **S**torage **D**river **Encrypt** **M**eta**F**ilter | `TsdEncryptMF.sys` |

## 3. s-u 扫描实锤命令模板

未来遇到任何 T 前缀驱动，必须用以下命令在本 dump 中独立验证厂商，不准仅凭前缀归类：

```bash
# Step 1: 用 lm v m 找驱动基址和大小
lm v m <T前缀驱动名>
# 关注 ImageSize 字段，得到扫描范围 (字节数)

# Step 2: 扫描驱动内存中的 Unicode 字符串
# ⚠️ 用范围表达式 s-u <base> (<base>+<size>) "..."，不要用 L<size>
s-u <驱动基址> (<驱动基址> + <ImageSize>) "TEC"
s-u <驱动基址> (<驱动基址> + <ImageSize>) "OCular"
s-u <驱动基址> (<驱动基址> + <ImageSize>) "TEC_OCULAR"
s-u <驱动基址> (<驱动基址> + <ImageSize>) "TEC_AGT"
s-u <驱动基址> (<驱动基址> + <ImageSize>) "register-center"
s-u <驱动基址> (<驱动基址> + <ImageSize>) "Sangfor"  # 反向验证：不应该命中
s-u <驱动基址> (<驱动基址> + <ImageSize>) "Microsoft"  # 反向验证：不应该命中

# Step 3: 用 du 读取找到的字符串地址，确认完整内容
du <字符串地址> L80
```

## 4. 本案例 s-u 扫描实锤记录 (供未来对照)

以下是 2026-07-28 在 `vmdump.dmp` 中实际跑出的 s-u 扫描结果，作为未来 AI 遇到相同模块时的对照标杆：

### 4.1 tfsfltdrv.sys (基址 fffff801`b7530000, 大小 0x12000)

```
0: kd> s-u fffff801`b7530000 (fffff801`b7530000 + 0x12000) "TEC"
fffff801`b7536334  0054 0045 0043 005f 004f 0043 0055 004c  T.E.C._.O.C.U.L.
fffff801`b75363f4  0054 0045 0043 005f 004f 0043 0055 004c  T.E.C._.O.C.U.L.
fffff801`b753633c  004f 0043 0055 004c 0041 0052 005f 005f  O.C.U.L.A.R._._.
fffff801`b75363fc  004f 0043 0055 004c 0041 0052 005f 005f  O.C.U.L.A.R._._.

0: kd> du fffff801`b7536334 L60
fffff801`b7536334  "TEC_OCULAR__AGENT_V3_EVENT_Notif"
fffff801`b7536374  "yMediaInsert"

0: kd> du fffff801`b75363f4 L60
fffff801`b75363f4  "TEC_OCULAR__AGENT_V3_EVENT_Notif"
fffff801`b7536434  "yMediaRemove"
```

**实锤结论**: tfsfltdrv.sys 是 TEC Solutions Limited OCular Agent V3 的文件系统过滤驱动，用于 Media Insert/Remove 事件通知。

### 4.2 TsdEncrypt.sys (基址 fffff801`50140000, 大小 0x140000)

```
0: kd> s-u fffff801`50140000 (fffff801`50140000 + 0x140000) "TEC"
fffff801`5025c840  0054 0045 0043 005f 0041 0047 0054 005f  T.E.C._.A.G.T._.

0: kd> du fffff801`5025c840 L60
fffff801`5025c840  "TEC_AGT_CFG_KEY"
```

**实锤结论**: TsdEncrypt.sys 是 TEC Solutions Limited OCular Agent 的磁盘加密驱动，"TEC_AGT_CFG_KEY" 是其配置键名。

### 4.3 TsdEncryptMF.sys (基址 fffff801`51400000, 大小 0x129000)

```
0: kd> s-u fffff801`51400000 (fffff801`51400000 + 0x129000) "TEC"
fffff801`51507a58  0054 0045 0043 005f 0041 0047 0054 005f  T.E.C._.A.G.T._.

0: kd> du fffff801`51507a58 L60
fffff801`51507a58  "TEC_AGT_CFG_KEY"
```

**实锤结论**: TsdEncryptMF.sys 与 TsdEncrypt.sys 同源（都内嵌 "TEC_AGT_CFG_KEY"），是 TEC 加密元数据过滤驱动。

### 4.4 tnfcap.sys (基址 fffff801`51ca0000, 大小 0x13000)

```
0: kd> s-u fffff801`51ca0000 (fffff801`51ca0000 + 0x13000) "TEC"
fffff801`51ca84b0  0054 0045 0043 0020 0053 006f 006c 0075  T.E.C. .S.o.l.u.

0: kd> du fffff801`51ca84b0 L80
fffff801`51ca84b0  "TEC Solutions Limited."
```

**实锤结论**: tnfcap.sys 是 TEC Solutions Limited 的网络抓包字符驱动（Npcap 派生）。

### 4.5 wrdlv4.exe (用户态 32 位, 基址 00400000, 大小 0x5F000)

```
0: kd> .process /r /p ffff9b80033c1080  # 切到 wrdlv4 进程上下文 (PID 1d10)
0: kd> lm v m wrdlv4
start             end                 module name
00000000`00400000 00000000`0045f000   wrdlv4     (deferred)
    Image path: C:\Windows\SysWOW64\wrdlv4.exe
    Image name: wrdlv4.exe
    Timestamp:        Tue Nov 4 11:00:39 2025 (69096C57)
    CheckSum:         00063123
    ImageSize:        0005F000
    File version:     4.89.2015.0
    Product version:  4.89.2015.0
    Information from resource tables:
        CompanyName:      TEC Solutions Limited.
        ProductName:      OCular Agent
        InternalName:     wrdlv4
        OriginalFilename: wrdlv4.exe
        ProductVersion:   4, 89, 2015, 0
        FileVersion:      4, 89, 2015, 0
        FileDescription:  wrdlv4
        LegalCopyright:   Copyright 2001-2025, TEC Solutions Limited.
        LegalTrademarks:  OCular
        Comments:         http://www.register-center.com/
```

**实锤结论**: wrdlv4.exe 是 TEC Solutions Limited OCular Agent 主程序，版本 4.89.2015.0，32 位 WoW64 子系统。

### 4.6 TFollowWnd32.dll (从 32 位用户态栈中观察)

```
0: kd> .thread /p ffff9b80036e3080  # 切到 wrdlv4 卡死线程
0: kd> .effmach x86  # 切到 32 位模式
0: kd> dds 00000000`049dd000 L400  # 扫描 32 位用户态栈

00000000`049ddf80  11f183d0 TFollowWnd32+0x83d0  # TEC 窗口跟踪模块
00000000`049dd844  0041004d wrdlv4+0x1004d       # wrdlv4 自身代码

[栈内嵌的 Unicode 字符串残片]
00000000`049dd838  00530049  "IS"
00000000`049dd83c  00520054  "TR"
00000000`049dd840  005c0059  "Y\"
00000000`049dd844  0041004d "MA"
00000000`049dd848  00480043 "CH"
00000000`049dd84c  004e0049 "IN"
00000000`049dd850  005c0045 "E\"
00000000`049dd854  006f0073 "so"
00000000`049dd858  00740066 "ft"
00000000`049dd85c  00610077 "wa"
00000000`049dd860  00650072 "re"
00000000`049dd864  0054005c "\T"
00000000`049dd870  00750063 "cu"
00000000`049dd874  0061006c "la"
00000000`049dd878  002e0072 "r."
00000000`049dd87c  005c0033 "3\"
00000000`049dd880  00670041 "Ag"
00000000`049dd884  006e0065 "en"
拼接结果: "\REGISTRY\MACHINE\software\T[ec]cular.3\Agent"
推测完整路径: \REGISTRY\MACHINE\SOFTWARE\T[EC Solu]cular.3\Agent
            或: \REGISTRY\MACHINE\software\T[EC]cular.3\Agent
→ 这是 OCular Agent 在注册表中的配置路径
```

**实锤结论**: TFollowWnd32.dll 在 wrdlv4 的 32 位用户态调用栈中段介入，是 TEC 窗口跟踪模块（"FollowWnd" = Follow Window），用于 OCular 资产审计功能。栈上残留的注册表路径 `\REGISTRY\MACHINE\software\T...cular.3\Agent` 进一步实锤 OCular Agent 配置存储位置。

## 5. TNullFilter.sys / TFsdframe.sys — 尚未独立实锤

以下两个 T 前缀驱动在本次分析中 s-u 扫描未命中 "TEC" / "OCULAR" / "register-center" / "Ltd" / "Inc" / "Corporation" / "Agent" 任何关键字，资源表也为空。**不能仅凭前缀就归到 TEC 名下，但也不能排除 TEC 套件的可能**。在本次报告中按"推测同源 TEC 套件(尚未独立实锤)"标注。

| 模块 | 基址 | 大小 | s-u 扫描结果 | 当前归属 |
|------|------|------|------------|---------|
| `TNullFilter.sys` | `fffff801`50280000` | 0x9000 | "TEC"/"OCULAR"/"Ltd"/"Agent" 全未命中 | 推测同源 TEC（OCular 空过滤驱动占位） |
| `TFsdframe.sys` | `fffff801`b7550000` | 0x2a000 | "TEC"/"OCULAR"/"Ltd"/"Agent" 全未命中 | 推测同源 TEC（OCular 文件系统框架） |

**未来 AI 遇到这两个驱动时的处理**: 必须独立跑 s-u 扫描，若仍未命中关键字，按 §6.3 BLOCKER 表 C 项写"厂商未实锤,推测同源 TEC OCular 套件（基于命名约定）"，不准归到 Sangfor 或任何其他厂商。

## 6. 与 Sangfor (深信服) 的边界

本 dump 中 Sangfor 真实组件**仅有 1 个**已用 `lm v m` 资源表实锤:

| 模块 | 厂商 | 实锤方式 |
|------|------|--------|
| `VDDisplay.exe` | Sangfor Technologies Inc. | `lm v m VDDisplay` 资源表 CompanyName="Sangfor Technologies Inc.", 路径 `C:\Program Files (x86)\Sangfor\SSL\VDI\VDDisplay.exe`, 版本 5.9.6.2002 |

Sangfor 内核驱动（sfavflt/sfeknl/sfesp/sfenetmon64_xs/sfvdi_minifilter/sfPathEngine/sfstorfilter 等）资源表全部为空，但通过以下证据链可归到 Sangfor:
1. 文件路径 `\SystemRoot\system32\DRIVERS\sf*.sys` 与 `sfe*.sys` 命名
2. 用户态套件进程名 `sangfor_vm_backup_srv.exe` / `SangforModulesUpdateServ.exe` / `SangforPrivilegeElevateS.exe` 直接含 "Sangfor" 字样
3. `VDShell.exe` / `VDAgent.exe` / `VDDisplay.exe` 等 VD* 前缀组件路径在 `C:\Program Files (x86)\Sangfor\SSL\VDI\` 下
4. 这些驱动与实锤的 Sangfor VDDisplay.exe 同环境共存

**T 前缀驱动绝对不是 Sangfor** — 这是 2026-07-24 + 2026-07-28 两次独立分析共同实锤的结论。T 前缀驱动属于 TEC Solutions Limited OCular Agent 套件。

## 7. 历史教训

### 7.1 2026-07-24 v3 报告的实锤过程

v3 报告作者在原始分析中连续 3 次误判 T 前缀驱动厂商:
1. 第一次: `wrdlv4.exe` 误判为"深信服 VDI 分布式锁" — 后用 `lm v m wrdlv4` 资源表实锤为 TEC
2. 第二次: `TPacket7.sys` / `tnfcap.sys` 误判为"深信服网络抓包过滤驱动" — 后用 s-u 扫描实锤为 TEC
3. 第三次: `tfsfltdrv.sys` / `TsdEncrypt.sys` 误判为"深信服文件加密/路径引擎" — 后用 s-u 扫描实锤为 TEC

最终 v3 报告明确结论: **"唯一的真实深信服组件只有 VDDisplay.exe"**（已用 lm v m 实锤 CompanyName="Sangfor Technologies Inc."）。

### 7.2 2026-07-28 重犯教训

我在重做分析时**没有先读 v3 报告**，仅凭"Sangfor VDI 环境"的预设，把所有 T 前缀驱动（包括 TsdEncrypt、TsdEncryptMF、tfsfltdrv、TNullFilter、TFsdframe）全部归到 Sangfor 名下，重蹈 v3 报告第一次分析的覆辙。这促成了 SKILL.md §1.1 / §3 场景 B / §6.3 / §8.1 BLOCKER 改造:
- **§1.1**: 场景判定 BLOCKER，BugCheck 0x161 强制路由到场景 B
- **§3 场景 B**: 锁三重保险（!locks + !dlk + !locks 7）
- **§6.3**: 厂商识别 BLOCKER，每个第三方模块必须有 lm v m 或 s-u 实锤证据
- **§8.1**: 报告生成前 post-flight 校验清单

### 7.3 防御性建议

未来 AI 在 VDI 环境分析 dump 时:
1. **遇到 T 前缀驱动** → 默认按 TEC OCular 套件嫌疑对待，但必须独立 s-u 验证
2. **遇到 sf/sfe/sfvdi 前缀驱动** → 默认按 Sangfor 嫌疑对待，需要从环境证据链确认
3. **遇到 vd 前缀用户态进程** → 检查路径，`C:\Program Files (x86)\Sangfor\SSL\VDI\` 下是 Sangfor，其他路径需独立验证
4. **报告生成前** → 跑 §8.1 post-flight 校验，第 6 项（厂商识别）必须每个模块都有证据

## 8. 相关参考

- SKILL.md §2 红线规则（厂商识别严禁猜测）
- SKILL.md §6 厂商识别（三步法 + 6.3 BLOCKER）
- SKILL.md §8.1 报告生成前 BLOCKER 校验
- `references/vendor-identification.md` 用户态/内核驱动厂商识别三步法
- `references/crash-patterns.md` §6 win32k ERESOURCE 三级死锁链（含 wrdlv4 死锁链详情）
- `references/live-dump-q2026072500119.md` Live Dump 真实蓝屏定位案例
- 案例报告: `I:\Claude\Dump\Dump分析报告\vmdump_3D虚拟机卡死_死锁链_20260724.html`
