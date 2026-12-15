# 模块厂商识别 - 详细参考

本文件详细说明在 dump 分析中遇到不认识的第三方模块(用户态进程、内核驱动)时,如何用 WinDbg 命令实锤厂商,而不是凭文件名前缀猜测。

## 核心红线

**禁止凭文件名前缀猜厂商**。常见错误:
- ❌ `sf*` = 深信服? 不一定
- ❌ `wr*` = ?? ? 不一定
- ❌ `vd*` = 虚拟显示? 不一定
- ❌ `T/tfs/Tsd/tnf` = 深信服? 2026-07-24 实测全部是 TEC Solutions Limited 套件

**Why**: 2026-07-24 真实教训 — 凭 `wr` 前缀猜 `wrdlv4.exe` 是"深信服 VDI 分布式锁",实际是 TEC Solutions Limited 的 OCular Agent 软件资产审计工具。猜错会误导整个分析方向,且事后难以发现。

## 目录

- [1. 用户态进程厂商识别 - 三步法](#1-用户态进程厂商识别---三步法)
- [2. 用户态进程 PEB 路径读取(无 PDB 时备选)](#2-用户态进程-peb-路径读取无-pdb-时备选)
- [3. 内核驱动厂商识别(PE 资源段为空时)](#3-内核驱动厂商识别pe-资源段为空时)

---

## 1. 用户态进程厂商识别 - 三步法

**问题场景**: 内核 dump 中遇到 `wrdlv4.exe`、`VDDisplay.exe`、`sfavflt.exe` 等用户态进程名时,直接 `lm v m <name>` 在内核态默认查不到(因为用户态模块未作为内核模块加载),返回空表。

**正确做法 - 三步法**:

```bash
# Step 1: 找到该用户态进程的 EPROCESS 地址
!process 0 0 <进程名>.exe
# 输出 PROCESS ffff9b800b1130c0  SessionId: 1  Cid: 065c  Image: VDDisplay.exe

# Step 2: 切换到该进程的进程上下文并加载用户态符号
# ⚠️ 推荐 /r /p 联用: /r 重载寄存器上下文,/p 切换进程上下文(invasive)
#    不带 /r 时寄存器仍指向旧进程,后续 ~*k 看到的用户态栈会错乱
.process /r /p <EPROCESS地址>
.reload /user
# 可能报一些 pdb 找不到的错误,不影响目标模块

# Step 3: 现在 lm v m 能查到用户态模块了
lm v m <模块名>
```

### 案例 A - VDDisplay.exe 厂商核实

```
0: kd> !process 0 0 VDDisplay.exe
PROCESS ffff9b800b1130c0
    SessionId: 1  Cid: 065c    Peb: 00f2c000  ParentCid: 0834
    Image: VDDisplay.exe

0: kd> .process /r /p ffff9b800b1130c0
Implicit process is now ffff9b80`0b1130c0

0: kd> .reload /user
Loading User Symbols
...

0: kd> lm v m VDDisplay
start             end                 module name
00000000`00b90000 00000000`00c0f000   VDDisplay   (deferred)
    Image path: C:\Program Files (x86)\Sangfor\SSL\VDI\VDDisplay.exe
    Image name: VDDisplay.exe
    Timestamp:        Tue Jun 16 16:09:38 2026 (6A3104C2)
    File version:     5.9.6.2002
    Product version:  5.9.6.2002
    Information from resource tables:
        CompanyName:      Sangfor Technologies Inc.   ← ✓ 真实厂商
        ProductName:      VDDisplay
        FileDescription:  VDDisplay
        LegalCopyright:   (C) Sangfor Technologies Inc. All rights reserved.
```

### 案例 B - wrdlv4.exe 厂商核实(凭文件名前缀猜错的反面教材)

```
0: kd> !process 0 0 wrdlv4.exe
PROCESS ffff9b80033c1080
    SessionId: 1  Cid: 1d10    Peb: 0029b000  Image: wrdlv4.exe

0: kd> .process /r /p ffff9b80033c1080
Implicit process is now ffff9b80`033c1080

0: kd> .reload /user

0: kd> lm v m wrdlv4
start             end                 module name
00000000`00400000 00000000`0045f000   wrdlv4     (deferred)
    Image path: C:\Windows\SysWOW64\wrdlv4.exe
    Image name: wrdlv4.exe
    Timestamp:        Tue Nov  4 11:00:39 2025 (69096C57)
    File version:     4.89.2015.0
    Information from resource tables:
        CompanyName:      TEC Solutions Limited.      ← ✓ 真实厂商(不是深信服!)
        ProductName:      OCular Agent
        InternalName:     wrdlv4
        OriginalFilename: wrdlv4.exe
        FileDescription:  wrdlv4
        LegalCopyright:   Copyright 2001-2025, TEC Solutions Limited.
        LegalTrademarks:  OCular
        Comments:         http://www.register-center.com/
```

**结论**: `wrdlv4.exe` 是 **TEC Solutions Limited 的 OCular Agent 软件资产审计工具**(注册中心系列),与深信服 VDI 无任何关系。它的 PE 导入表包含 `OpenSCManagerA`、`OpenServiceA`、`QueryServiceStatus`、`RegConnectRegistryA`、`RegEnumKeyA`,符合"扫描系统服务和注册表清点软件资产"的特征。

---

## 2. 用户态进程 PEB 路径读取(无 PDB 时备选)

如果 `lm v m` 仍取不到版本资源(例如 Image 仅在 dump 中部分加载),可直接读 PEB:

```bash
# 1. 切到目标进程(推荐 /r /p 联用,/r 重载寄存器确保后续栈和 PEB 读取正确)
.process /r /p <EPROCESS地址>

# 2. 找 PEB 地址(在 !process 0 0 输出中)并读 RTL_USER_PROCESS_PARAMETERS
dt _PEB <PEB地址>
# 关注 ProcessParameters 字段地址

# 3. 读 ProcessParameters 中的 ImagePathName
dt _RTL_USER_PROCESS_PARAMETERS <ProcessParameters地址>
# 输出 ImagePathName: _UNICODE_STRING "C:\Windows\SysWOW64\wrdlv4.exe"

# 4. 读 PE 头看导入表(确认 API 用途)
!dh -f <ImageBase地址> -i
```

---

## 3. 内核驱动厂商识别(PE 资源段为空时)

**问题场景**: 内核驱动 `lm v m <driver>` 输出 `Information from resource tables:` 后面**完全空白** —— 没有 CompanyName、ProductName 等字段。这是常见情况(许多驱动厂商不写版本资源或剥离了资源段)。此时不能凭驱动名 + 环境臆测厂商。

**正确做法 - 三步法**:

```bash
# Step 1: 用 lm v m 找驱动基址和大小
lm v m <驱动名>
# 关注 ImageSize 字段,得到扫描范围 (字节数)

# Step 2: 扫描驱动内存中的 Unicode 字符串
# ⚠️ s-u 的 L<count> 是按指针步进(64 位下 8 字节/步),不是字节数!
#    L<ImageSize> 会扫描 ImageSize*8 字节,远超驱动实际大小,会命中相邻模块字符串导致误判。
#    推荐用范围表达式,清晰且无歧义:
s-u <驱动基址> (<驱动基址> + <ImageSize>) "Sangfor"
s-u <驱动基址> (<驱动基址> + <ImageSize>) "Microsoft"
s-u <驱动基址> (<驱动基址> + <ImageSize>) "NVIDIA"
s-u <驱动基址> (<驱动基址> + <ImageSize>) "TEC"
s-u <驱动基址> (<驱动基址> + <ImageSize>) "OCular"
# 还可以扫描 "Company" / "Copyright" / "Product" / "http://" 等通用关键词
# 备选(指针数表示法): s-u <base> L<ImageSize/8> "...",但范围表达式更直观且不会算错

# Step 3: 用 du 读取找到的字符串地址,确认完整内容
du <字符串地址> L260
```

### 案例 - tnfcap.sys 厂商核实

```
0: kd> lm v m tnfcap
start             end                 module name
fffff801`51ca0000 fffff801`51cb3000   tnfcap     (deferred)
    Image path: \SystemRoot\system32\DRIVERS\tnfcap.sys
    ImageSize:        00013000
    Information from resource tables:    ← 资源表为空!

# ⚠️ ImageSize=0x13000 是字节数, s-u 的 L 是指针步进, 用范围表达式:
0: kd> s-u fffff801`51ca0000 (fffff801`51ca0000 + 0x13000) "TEC"
fffff801`51ca84b0  0054 0045 0043 0020 0053 006f 006c 0075  T.E.C. .S.o.l.u.

0: kd> du fffff801`51ca84b0 L260
"TEC Solutions Limited."     ← ✓ 真实厂商

0: kd> s-u fffff801`51ca0000 (fffff801`51ca0000 + 0x13000) "Network"
fffff801`51ca83b0  "Network Npcap Filter (Loopback)"
fffff801`51ca83fc  "Network Callout"
fffff801`51ca862e  "Packet Driver (TNFCAP)"
```

### 通用关键词扫描清单(一次扫多个,效率高)

```bash
# ⚠️ L 参数是指针步进(64位下8字节/步),不是字节数! 用范围表达式避免歧义:
s-u <base> (<base>+<size>) "Sangfor"; s-u <base> (<base>+<size>) "Microsoft"; s-u <base> (<base>+<size>) "NVIDIA"; s-u <base> (<base>+<size>) "Intel"; s-u <base> (<base>+<size>) "AMD"; s-u <base> (<base>+<size>) "Citrix"; s-u <base> (<base>+<size>) "VMware"; s-u <base> (<base>+<size>) "TEC"; s-u <base> (<base>+<size>) "OCular"; s-u <base> (<base>+<size>) "Corporation"; s-u <base> (<base>+<size>) "Copyright"; s-u <base> (<base>+<size>) "http://"; s-u <base> (<base>+<size>) "Company"
```

### 驱动对象分析推断驱动类型

```bash
!drvobj <驱动名> 2
# 看 Dispatch routines:
#   - 全部转发给 ndis! → NDIS 协议驱动/过滤驱动(网络相关)
#   - 全部转发给 nt!IopInvalidDeviceRequest + 少数自处理 → 字符设备驱动(用户态可访问)
#   - 自处理 IRP_MJ_DEVICE_CONTROL → IOCTL 接口驱动
```

### 组合判定法则

- 驱动对象 dispatch 全转发给 ndis! + 驱动名含 "Packet"/"TPacket" + 无厂商资源 → 可能是 **Npcap/WinPcap 派生抓包驱动**
- 字符串扫描内嵌厂商名 → 实锤厂商
- 两者结合能识别大多数"无厂商资源"的第三方驱动

---

## 已知厂商识别速查

部分常见厂商名直接对应:

| CompanyName | 模块类型 |
|-------------|----------|
| `Microsoft Corporation` | Windows 系统模块 |
| `NVIDIA Corporation` | NVIDIA 显卡驱动 |
| `Intel Corporation` | Intel 驱动/核显 |
| `Advanced Micro Devices, Inc.` | AMD 显卡驱动 |
| `Citrix Systems, Inc.` | Citrix VDI 组件 |
| `VMware, Inc.` | VMware 虚拟化 |
| `Sangfor Technologies Inc.` | 深信服 VDI/安全套件 |
| `TEC Solutions Limited.` | OCular Agent 资产审计套件(注册中心系列) |
| 空/未知 | 需要进一步调查,见 §3 |

⚠️ **重要**: 这张表只是参考,**绝对不能**反向使用 —— 不能因为看到 `sf` 前缀就断定是深信服,必须用 `lm v m` 读 CompanyName 实锤。
