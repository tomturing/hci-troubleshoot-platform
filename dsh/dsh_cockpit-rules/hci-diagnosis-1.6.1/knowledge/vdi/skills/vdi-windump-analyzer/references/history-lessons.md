# 历史教训索引

本文件汇总 vdi-windump-analyzer 在历次实战中沉淀的教训,作为分析时的反思参考。主 SKILL.md 不再保留详细索引,只在 §2 红线规则中引用具体教训编号。

## 目录

- [1. Live Dump 真实蓝屏定位 (2026-07-28)](#1-live-dump-真实蓝屏定位-2026-07-28)
- [2. win32k ERESOURCE 三级死锁链 (2026-07-24)](#2-win32k-eresource-三级死锁链-2026-07-24)
- [3. 模块厂商识别 (2026-07-24)](#3-模块厂商识别-2026-07-24)

---

## 1. Live Dump 真实蓝屏定位 (2026-07-28)

`references/live-dump-q2026072500119.md` 记录 Q2026072500119.dmp 案例:
- 64 GB Live Dump,`BugCheck 0x161`,`PROCESS_NAME: Postman.exe`
- **陷阱**: 只看 CPU 0 (Postman V8 字节码) 会误判为"无蓝屏"
- **正确**: CPU 4 (rserver3.exe TID 0x22cc) 栈深达 `nt!KeBugCheckEx+0x104`,真实 BugCheck = 0x1E
- **根因链**: rserver3.exe NULL+0x30 → #PF → `nt!KiSaveDebugRegisterState` 执行 `rdmsr 0x1C9` → 深信服 VDI VMM 不虚拟化 MSR 0x1C9 → #GP → `KeBugCheckEx(0x1E, 0xC0000096, ...)` → NMI 抓 Live Dump

**核心教训** (已在 SKILL.md §2 红线 #2 和 §4 PCR 全景分析中固化):
1. Live Dump 的 `PROCESS_NAME` 不一定是真实蓝屏进程,只是 NMI 到达时 CPU 0 上跑的线程
2. `dqs @rsp L40` 只扫 CPU 0 栈 = 严重错误,必须对每个非 Idle CPU 都扫一遍
3. NMI 冻结路径 `nt!HvlGetReferenceTimeUsingTscPage` 不是蓝屏证据,是 Live Dump 采集时间戳的标准路径
4. 嵌套异常 (#PF 触发 #GP) 是 Live Dump 常见模式,需解析两个陷阱帧

## 2. win32k ERESOURCE 三级死锁链 (2026-07-24)

`references/crash-patterns.md` §6 完整记录:
- 三次厂商误判教训 (wrdlv4 / TPacket7 / tfsfltdrv)
- 全部凭前缀猜"深信服",实际全部是 TEC Solutions Limited 套件
- **唯一真实深信服组件**: VDDisplay.exe

**核心教训** (已在 SKILL.md §2 红线 #1 中固化):
1. 凭文件名前缀 (`wr` / `T` / `tnf` / `tfs` / `Tsd`) 猜厂商,实际是 TEC Solutions Limited 套件而非深信服
2. `T` 开头的非 Windows 系统驱动/DLL,优先怀疑 TEC Solutions Limited
3. 短缩写前缀 (2-4 字符) 最易误判,因为前缀字符少、撞名概率高

## 3. 模块厂商识别 (2026-07-24)

`references/vendor-identification.md` 完整方法:
- 用户态进程: `!process 0 0` → `.process /r /p` → `.reload /user` → `lm v m`
- 内核驱动 PE 资源段为空: `s-u <base> (<base>+<size>) "TEC"; s-u <base> (<base>+<size>) "Sangfor"`
- **红线**: 短缩写前缀 (2-4 字符) 最容易误判,必须 `s-u` 扫描实锤

**核心教训** (已在 SKILL.md §6 厂商识别中固化):
1. `lm v m` 资源段为空 ≠ 无厂商,必须用 `s-u` 扫描内嵌 Unicode 字符串
2. `s-u` 的 `L<count>` 是指针步进(64位下 8 字节/步),不是字节数,用范围表达式 `<base> (<base>+<size>)` 避免歧义
3. `du` 的 `L<count>` 是 wchar_t 字符数,长路径用 `L260`(覆盖 MAX_PATH)避免截断
