# 常见崩溃模式与识别特征

本文件汇总 dump 分析中遇到过的常见崩溃模式,作为识别参考。主 SKILL.md 不再保留这些详细案例,只在分析时按需查阅本文件。

## 目录

- [1. Electron 应用崩溃模式](#1-electron-应用崩溃模式)
- [2. GPU TDR 崩溃模式](#2-gpu-tdr-崩溃模式)
- [3. 软件无响应/卡死模式](#3-软件无响应卡死模式)
- [4. 黑屏/显示子系统卡死模式](#4-黑屏显示子系统卡死模式)
- [5. NVIDIA vGPU Fence 死锁模式](#5-nvidia-vgpu-fence-死锁模式)
- [6. win32k ERESOURCE 三级死锁链模式](#6-win32k-eresource-三级死锁链模式)

---

## 1. Electron 应用崩溃模式

适用场景: VDI 环境中飞书/企业微信/钉钉/Chrome 等 Electron 应用崩溃。

| 崩溃位置 | 触发场景 | 特征 |
|----------|----------|------|
| `win32kbase!RtlStringCopyWorkerW` | 多实例并发调用 GDI API | 多个 Electron 进程存在,内核栈压力大 |
| `win32kbase!NtUserGetHDevName` | 枚举图形设备 | Session 1 资源耗尽 |
| `win32kbase!RtlStringCopyWorkerW` | 不同应用触发相同函数 | 可能系统性问题,非单一应用 Bug |

**关键识别点**:
- 检查 `!vm` 输出的内核栈增长失败次数(亿级 = 极端异常)
- 检查 Session 1 中的进程数量和内存占用
- 对比多个 dump 的崩溃函数和触发进程

---

## 2. GPU TDR 崩溃模式

适用场景: NVIDIA/AMD/Intel 显卡驱动 GPU 超时重置。

| 崩溃位置 | 触发场景 | 特征 |
|----------|----------|------|
| `nvlddmkm.sys` | GPU 超时重置 | `dxgkrnl!TdrResetFromTimeout` 调用链 |
| `dxgkrnl!ADAPTER_RENDER::DdiResetFromTimeout` | 显卡驱动回调失败 | 驱动访问已释放的 GPU 对象 |

**关键识别点**:
- 崩溃调用栈包含 `TdrResetFromTimeout`
- 崩溃指令通常是 `mov [rax+4], r13w` (写操作,rax=NULL)
- 检查 `!vm` 中的 VDDisplay.exe 共享内存 (VDI 环境)

---

## 3. 软件无响应/卡死模式

适用场景: 应用层软件卡死/无响应,主线程阻塞但进程未崩溃。

### 3.1 核心分析命令

```bash
# 1. 找出高 CPU 占用线程 (最关键!)
!runaway

# 2. 检查主线程 (Thread 0) 调用栈
~0k

# 3. 检查所有线程阻塞状态
~*k
```

### 3.2 证据要求

**报告中必须包含以下证据,否则分析无效**:

1. **`!runaway` 输出**: 必须列出 CPU 占用时间最长的线程
2. **主线程调用栈**: 完整列出 Thread 0 的调用栈
3. **阻塞线程统计**: 列出阻塞在以下位置的线程数量:
   - 锁等待: `ntdll!RtlEnterCriticalSection`, `KeWaitForSingleObject`
   - IO 等待: `NtRemoveIoCompletion`, `GetQueuedCompletionStatus`
   - GPU 等待: `nvwgf2umx`, `nvoglv64`, `dxgkrnl`
   - 安全软件: 第三方安全驱动/钩子

### 3.3 根因推理模板

```
主线程 CPU 占用: [X] (来自 !runaway)
主线程阻塞位置: [函数名+偏移]
调用链: [完整栈帧]

可能的根因类型:
1. [类型A]: 证据 - [具体证据]
2. [类型B]: 证据 - [具体证据]
```

### 3.4 常见无响应模式识别

| 阻塞位置 | 可能的根因 | 证据来源 |
|----------|-----------|----------|
| `win32u!NtGdiSetIcmMode` | Windows 色彩管理 ICM | 主线程调用栈 |
| `kernel32!Process32Next` | 安全软件枚举进程 | 主线程调用栈 |
| `nvwgf2umx!NVAPI_Thunk` | GPU 驱动资源等待 | 多个线程阻塞 |
| `libcef!cef_string_utf16_to_upper` | CEF 渲染卡死 | Chromium 线程 |
| `tcl86!Tcl_EvalEx` | Tcl 脚本执行卡死 | 应用特定逻辑 |
| `ntdll!NtWaitForSingleObject` | 线程等待事件 | 需结合 !locks |

### 3.5 案例: Cadence Capture 打开原理图无响应

**用户描述**: 软件打开原理图出现 10 秒无响应

**Dump 分析证据**:
```
!runaway 输出:
  Thread       Time
    0:4018     0 days 0:11:10.390   ← 主线程占用 11 分!
   24:2a5c     0 days 0:00:00.609
   19:1c64     0 days 0:00:00.296
```

**主线程调用栈 (Thread 0)**:
```
win32u!NtGdiSetIcmMode+0x14     ← 色彩管理调用
gdi32full!IcmSelectColorTransform+0x50
gdi32full!IcmDeleteLocalDC+0x2f
... (大量 GDI 调用) ...
tcl86!Tcl_EvalEx+0x9e0           ← Tcl 脚本执行
orCommonTcl64!OrTclActionMgr::EvaluateAction
Capture!cPlaceDatabasePart+0x1bb54  ← 打开原理图
```

**其他阻塞线程**:
- 16 个线程阻塞在 NVIDIA 驱动 (`nvwgf2umx`)
- 14 个线程阻塞在 CEF (`libcef`)

**结论**: 主线程在 GDI 色彩管理调用时阻塞,同时有大量 GPU 资源竞争。

---

## 4. 黑屏/显示子系统卡死模式

适用场景: VDI 虚拟机黑屏/桌面无响应,系统未崩溃但画面无法渲染。

### 4.1 核心分析命令

```bash
# 1. 找到显示关键进程的 PID
!process 0 0 dwm.exe
!process 0 0 explorer.exe
!process 0 0 LogonUI.exe
!process 0 0 winlogon.exe

# 2. 获取每个进程的完整线程状态
!process <DWM_PID> 3
!process <EXPLORER_PID> 3
!process <LOGONUI_PID> 3
!process <WINLOGON_PID> 3

# 3. 追踪关键阻塞线程(选取 Wait 状态且有内核栈的线程)
.thread <阻塞线程>
k
```

### 4.2 证据要求

1. **DWM 进程线程总览**: `!process dwm 3` 输出中的每个线程 Wait 类型
2. **DWM 阻塞线程的完整调用栈**: 列出卡住的内核模块(如 `qxl.sys` / `dxgkrnl!` / `win32kfull!`)
3. **LogonUI/Explorer/Winlogon 的线程状态**: 是否有线程等待 DWM 的资源?
4. **ALPC 等待链**: winlogon 是否在等待 LogonUI 的 ALPC 回复?

### 4.3 根因推理模板

```
DWM 阻塞线程: <TID> (Wait: <类型>)
调用链:
  <栈帧1>
  <栈帧2>
  <栈帧3 - 阻塞内核模块>
  → <驱动名>!<函数>+<偏移>

LogonUI 等待链:
  → winlogon.exe → LogonUI.exe ALPC 等待 (如有)

根因定位:
  直接原因: <内核模块/驱动> 阻塞
  深层原因: <驱动兼容性/版本/配置问题>
```

### 4.4 常见黑屏阻塞模式识别

| 阻塞位置 | 可能的根因 | 证据来源 |
|----------|-----------|---------|
| `qxl!<offset>` (QEMU/KVM 虚拟显卡) | QXL 驱动与当前 Windows 不兼容 | DWM 线程卡在 qxl+xxx |
| `dxgkrnl!SetPointerPositionForDisplaySource` | 虚拟显卡驱动无法响应鼠标更新 | DWM → dxgkrnl 调用链 |
| `dxgkrnl!DxgkWaitForVerticalBlankEvent` | GPU 资源被占用无法释放 | LogonUI 线程卡住 |
| `win32kfull!EnterCrit` / `win32kbase!EnterSharedCrit` | win32k 会话临界区死锁 | 多个进程持有不同 win32k 锁 |
| winlogon → LogonUI ALPC 等待 | LogonUI 无响应导致登录进程卡死 | winlogon 线程 Wait: WrLpcReply |
| `fontdrvhost.exe` 异常 | 字体服务崩溃导致 DWM 无法渲染文字 | DWM 线程卡在字体相关调用 |

### 4.5 案例: QXL 虚拟显卡驱动卡死 DWM

**用户描述**: VDI 虚拟机黑屏,桌面窗口管理器无响应

**Dump 分析证据**:
```
!process dwm 3:
  THREAD ffffca0b2ee61080  Cid 0460.0630
    Wait: (Executive) KernelMode Non-Alertable
    Stack:
      nt!KeWaitForSingleObject
      → qxl+0x1634a      ← QXL 虚拟显卡驱动
      → qxl+0x131af
      → qxl+0x14964
      → qxl+0xba8b
      → dxgkrnl!SetPointerPositionForDisplaySource
      → dxgkrnl!DxgkSetPointerPosition
      → cdd!DrvMovePointerEx
      → win32kfull!XXX_MovePointer
```

```
LogonUI.exe 线程:
  THREAD 17bc  Wait: (WrResource) KernelMode
    → nt!ExpAcquireResourceSharedLite
    → dxgkrnl!DXGADAPTER::AcquireCoreResourceShared
    → dxgkrnl!DxgkWaitForVerticalBlankEventInternal
    → ← 等待 GPU 资源,无法释放

winlogon.exe 线程 0450  Wait: (WrLpcReply)
  → 等待 LogonUI.exe 的 ALPC 回复
```

**结论**: QXL 虚拟显卡驱动已卸载但线程未正确退出,DWM 无法更新鼠标位置导致整个桌面渲染冻结,进而 LogonUI 等待 GPU 资源、winlogon 等待 LogonUI 回复,最终形成完整的黑屏死锁链。

**修复建议**: 移除 QXL 驱动,使用标准 VGA 或 virtio-gpu 替代。

---

## 5. NVIDIA vGPU Fence 死锁模式

适用场景: VDI 环境中 vGPU 驱动 fence 死锁导致蓝屏。

### 5.1 触发条件

| 环境特征 | 说明 |
|---------|------|
| 虚拟化平台 | QEMU/KVM,PCI 设备含 `VEN_1AF4` (virtio)、`VEN_1B36` (QEMU)、`VEN_8086&DEV_1237` (440FX) |
| GPU 驱动 | `nvlddmkm.sys`,路径含 `nvgridsw.inf_amd64_...` (NVIDIA GRID vGPU) |
| GPU 硬件 | NVIDIA A40/A16 (PCI `VEN_10DE&DEV_26BA`),vGPU 切分 |
| 备选显卡 | QEMU QXL (`TitanGPU.sys`) |
| 分页文件 | 无分页文件,内存压力无法释放 |

### 5.2 死锁调用链

csrss.exe 桌面线程处理 Tooltip 时触发:

```
win32kfull!xxxShowTooltip
  → win32kfull!ComposeWindow
  → win32kfull!SetRedirectedWindow
  → win32kfull!CreateOrGetRedirectionBitmap
  → cdd!CddBitmapHw::RecreateDeviceAllocations
  → dxgkrnl!DXGDEVICE::CreateAllocation
  → dxgmms2!VidMmMapGpuVirtualAddress
  → dxgmms2!VIDMM_GLOBAL::QueueDeferredCommand
  → dxgmms2!VIDMM_GLOBAL::WaitForFences    ← ⚠️ 死 vs. GPU fence 11+ 分钟
```

### 5.3 关键证据

1. **持锁线程**: csrss.exe 桌面线程 (Win32 Start: `winsrvext!StartCreateSystemThreads`)
2. **等待对象**: `nchronizationEvent` (GPU fence)
3. **等待时长**: 通常超过 10 分钟 (Tick > 40000)
4. **持锁链**: 同一线程持有 5-6 把 _ERESOURCE 锁,ContentionCount 达 7.9 亿
5. **影响范围**: 多个进程 (WXWork / SOGOUSmartAssistant / DVCHost) GUI 线程阻塞在 `win32base!EnterCrit`
6. **内存压力**: `!vm` 显示 15 亿次以上内核栈增长失败

### 5.4 识别要点

- BugCheck Code = `0x161 LIVE_SYSTEM_DUMP` (管理员强制抓取活体快照)
- 当前栈: `nt!HalProcessorIdle` → `nt!PoIdle` (CPU idle 但系统无响应)
- 持锁线程在 `dxgmms2!VIDMM_GLOBAL::WaitForFences` 是核心特征
- 触发点为 `win32kfull!xxxShowTooltip`

### 5.5 修复方案

1. 升级 NVIDIA CREATE vGPU 版本,当前 `nvgridsw.inf` 可能存在已知 fence 处理 bug
2. 启用分页文件 (256-512 GB) 缓解内核栈压力
3. 检查 vGPU mode 和 fence timeout,避免过度订阅物理 GPU
4. 备选方案: 切换到 max QXL 虚拟显卡绕过 NVIDIA vGPU 路径

---

## 6. win32k ERESOURCE 三级死锁链模式

适用场景: VDI 环境中"3D 虚拟机卡死",多进程通过 win32k/GDI 资源形成链式阻塞,无 BugCheck 但系统无响应。

### 6.1 触发条件

| 环境特征 | 说明 |
|---------|------|
| 虚拟化平台 | QEMU/KVM dump (通过 `dump-guest-memory` 从宿主抓取) |
| BugCheck | `0x161 LIVE_SYSTEM_DUMP` (内核 ERESOURCE 超时自动触发,非管理员手动) |
| 触发函数 | `nt!ExpResourceTimeoutCaptureLiveDump` → `nt!DbgkWerCaptureLiveKernelDump` |
| 分页文件 | **无分页文件** (`!vm` 显示 NO PAGING FILE) |
| 内核栈压力 | `!vm` 显示 13 亿次以上内核栈增长失败 |
| 重启后日志 | volmgr 事件 0x00000037 "故障转储初始化未成功" — 印证无分页文件 |

### 6.2 三级死锁链结构

```
① WXWork.exe (TID 36dc)
   持锁: ffff9b8006917ec0 (cdd!CStagingPool 锁)
   阻塞在: cdd!CStagingPool::GetGdiSurface
   KernelTime: 1m38s, ContextSwitches: 9400 万
   上下文: 企业微信高频 GDI 调用,StagingPool 不释放

② VDDisplay.exe (TID 5ec0) ← Sangfor VDI 显示组件
   持锁: 4 把 ERESOURCE (含 ffff9b8ffdbd2c50)
   等待锁: ffff9b8006917ec0 (被 ① 持有)
   阻塞在: EngAcquireSemaphore

③ wrdlv4.exe (TID 4218) ← TEC Solutions Limited - OCular Agent 资产审计工具
   持锁: ffff9b8feea52c90 (3.71 亿次争用, 102 排他等待)
   等待锁: ffff9b8ffdbd2c50 (被 ② 持有)
   阻塞在: win32kbase!GetDCEx+0x89 → ExEnterCriticalRegionAndAcquireResourceExclusive
   KernelTime: 1m3s

④ 102 个线程级联阻塞在 ffff9b8feea52c90
```

### 6.3 关键证据(必须收集)

1. **ERESOURCE 争用统计**: `!locks` 找出 ContentionCount > 1 亿、ExclusiveWaiters > 50 的锁
2. **OwnerEntry 独占验证**:
   ```bash
   dt _ERESOURCE ffff9b8feea52c90
   dt _OWNER_ENTRY ffff9b8feea52c90+0x38
   # OwnerThread = ffff9b80`036e3080 (wrdlv4 TID 4218)
   # 数 = 0x1 → 独占持有
   ```
3. **PCR/CPU 全景** (见 SKILL.md §4): 所有 CPU Idle/DPC,无 KeBugCheck 系列调用
4. **dqs 追溯堆栈验证**: 每个 CPU 的栈上无 `nt!KeBugCheck*` 符号 → 无蓝屏
5. **volmgr 事件关联**: 重启后日志的 "故障转储初始化未成功" 印证 NO PAGING FILE
6. **进程厂商核实(强制)**: `lm v m wrdlv4` 必须用 `.process /p` 切换上下文,否则查不到
   - wrdlv4.exe → CompanyName="TEC Solutions Limited.", ProductName="OCular Agent"
   - VDDisplay.exe → CompanyName="Sangfor Technologies Inc."
   - **禁止**凭文件名猜厂商!

### 6.4 识别要点

- BugCheck Code = `0x161 LIVE_SYSTEM_DUMP` 且 `!analyze -v` 显示触发函数为 `nt!ExpResourceTimeoutCaptureLiveDump` → **内核资源超时自动触发的活体快照**,不是管理员手动
- `!vm` 显示 NO PAGING FILE + 13 亿次内核栈增长失败 → 锁等待超时无法通过分页释放内存自恢复
- 所有 8 CPU 全部 Idle 或处理 DPC,栈上无 KeBugCheck → **确认无蓝屏症状**
- wrdlv4 卡在 `win32kbase!GetDCEx+0x89` → **"卡住的接口"就是 GetDCEx**(想拿 DC 绘图但拿不到 win32k 锁)
- wrdlv4 在 SysWOW64 目录但**不是 Windows 系统组件**,是 TEC Solutions Limited 的 OCular Agent

### 6.5 修复方案

1. **P0 立即配置分页文件** (16-32 GB 系统盘) + 启用 "自动内存转储"
2. **P1 排查 OCular Agent (wrdlv4) 行为**: 联系 TEC Solutions Limited (http://www.register-center.com/),确认 4.89.2015.0 版本是否高频调用 GetDCEx;评估是否可临时停用 OCular 资产扫描
3. **P1 ETW 跟踪 wrdlv4 GDI 调用**: 用 WPA 看 GetDCEx 调用频率
4. **P2 评估深信服 VDI 组件交互**: 检查 VDDisplay / tfsfltdrv / TsdEncrypt / TPacket7 是否与 OCular 扫描存在资源竞争
5. **P2 检查 vGPU 配置**: 是否同时启用 nvlddmkm.sys + TitanGPU.sys,必要时禁用一个
6. **P2 检查 USB 设备**: CPU 1 DPC 栈含 USB ISR,可能有 USB 设备持续触发中断
7. **P3 启用 ERESOURCE 超时监控**: 配置 `nt!ExpResourceTimeoutCaptureLiveDump` 的 WER 设置

### 6.6 重大教训(2026-07-24)

本次分析初期错误地把 wrdlv4.exe 标注为"深信服 VDI 分布式锁组件",原因是凭文件名前缀猜测厂商。经用户反馈后用 `.process /p` + `lm v m` 核实,真实厂商是 TEC Solutions Limited。

**红线**: 文件名前缀(如 `sf*` = 深信服、`wr*` = ??、`vd*` = 虚拟显示)**不能**用于厂商判定。必须用 `lm v m` 读 CompanyName 字段。

### 6.7 二次教训 — 内核驱动无 PE 资源段时的厂商识别

本次分析的**第二个错误**: 把 TPacket7.sys/tnfcap.sys 标为"深信服网络抓包过滤驱动",依据是"它们运行在深信服 VDI 环境内"。用户质疑后用 `s-u` 扫描驱动内存内嵌字符串,在 tnfcap.sys 中找到 `"TEC Solutions Limited."`、`"Network Npcap Filter (Loopback)"`、`"Packet Driver (TNFCAP)"` —— 实锤是 **OCular Agent 自带的 Npcap 派生抓包驱动**,与深信服毫无关系。

**结论**: 当 `lm v m <driver>` 的 `Information from resource tables:` 后为空时,**必须**用 `s-u <base> (<base>+<size>) "<候选厂商名>"` 扫描驱动内存中的 Unicode 字符串(⚠️ 用范围表达式,不要 `L<size>`,L 是指针步进会让扫描范围 ×8 倍超出驱动本体)。详见 `references/vendor-identification.md` §3。

### 6.8 三次教训 — 短缩写前缀 (tfs/Tsd/tnf) 极易误判厂商

本次分析的**第三个错误**: 把 `tfsfltdrv.sys` / `TsdEncrypt.sys` 标为"深信服文件过滤/加密驱动",依据是"它们出现在深信服 VDI 环境内,名字看起来像深信服命名"。用户质疑后用 `s-u` 扫描,发现:
- `tfsfltdrv.sys` 内嵌 `"TEC_OCULAR__AGENT_V3_EVENT_NotifyMediaInsert"` / `"TEC_OCULAR__AGENT_V3_EVENT_NotifyMediaRemove"` → TEC OCular 文件过滤驱动
- `TsdEncrypt.sys` 内嵌 `"TEC_AGT_CFG_KEY"` → TEC OCular 加密驱动

**短缩写前缀的真正含义(破译后)**:
- `tfs` = **T**EC **F**ile **S**ystem filter driver (不是深信服)
- `Tsd` = **T**EC **S**torage **D**river / **S**ecure **D**isk (不是深信服)
- `tnf` = **T**EC **N**etwork **F**ilter (不是深信服)
- `TPacket` = **T**EC **P**acket capture (不是深信服)
- `TFollowWnd` = **T**EC **F**ollow **W**i**N**Dow (不是深信服)
- 统一规律: 所有 `T` 开头的非 Windows 系统驱动/DLL,**优先怀疑 TEC Solutions Limited 套件**

**红线**: 短缩写前缀(2-4 字符)最容易误判厂商,因为前缀字符少、撞名概率高。**必须**用 `s-u` 扫描内嵌字符串实锤,不能凭"看起来像 XX 公司命名风格"下结论。

### 6.9 本会话总结

- 第一次错: wrdlv4.exe → 凭 `wr` 前缀猜"深信服 VDI 分布式锁" → 实为 TEC OCular Agent 主程序
- 第二次错: TPacket7.sys/tnfcap.sys → 凭 `T/tnf` 前缀 + 深信服环境猜"深信服网络抓包" → 实为 TEC OCular Agent 抓包驱动
- 第三次错: tfsfltdrv.sys/TsdEncrypt.sys → 凭 `tfs/Tsd` 前缀猜"深信服文件过滤/加密" → 实为 TEC OCular Agent 文件过滤+加密驱动
- **唯一真实深信服组件**: VDDisplay.exe (CompanyName="Sangfor Technologies Inc.", 已 lm v m 实锤)

**强制规则**: 任何驱动/DLL 在 `lm v m` 资源表为空时,**禁止**用文件名前缀推测厂商,**必须**执行 `s-u <base> (<base>+<size>) "TEC"; s-u <base> (<base>+<size>) "Sangfor"; s-u <base> (<base>+<size>) "Microsoft"; s-u <base> (<base>+<size>) "Company"` 等批量扫描。这是 dump 分析中最易犯的错。(⚠️ 用范围表达式,不要 `L<size>` —— L 是指针步进,会让扫描范围 ×8 倍超出驱动本体)

## 7. svchost 服务宿主进程崩溃模式

### 7.1 场景特征

- **崩溃进程**: `svchost.exe`(Windows 服务宿主进程)
- **典型 BugCheck**: `0xEF CRITICAL_PROCESS_DIED`(critical svchost 自杀)或服务无响应
- **核心挑战**: svchost.exe 是宿主,承载 1~N 个共享服务组的服务。**仅知道"是 svchost 崩溃"无意义**,必须明确:
  - 服务组(如 `LocalService`、`LocalServiceNoNetwork`、`NetworkService`、`netsvcs`)
  - 承载的具体服务名(1 个 svchost 通常 1~5 个服务)
  - 哪个服务触发了崩溃

### 7.2 服务身份实锤 6 步 (强制流程)

**禁止的 shortcut**:
- ❌ 仅凭 `!analyze -v` 显示 `PROCESS_NAME: svchost.exe` 就结案
- ❌ 通过 Service SID hash (`S-1-5-80-*`) 反推服务名(hash 是单向 SHA-1,反推需穷举服务名)
- ❌ 假设"LocalServiceNoNetwork 组通常含 X/Y/Z 服务"而不实锤(组内容随 Windows 版本和已安装软件变化)

**强制 6 步**:

```bash
# Step 1: 切到崩溃 svchost 上下文,显示 PEB
.process /r /p <EPROCESS>            # EPROCESS 来自 !analyze -v Arg2
!peb                                 # 显示 PEB

# Step 2: 从 PEB CommandLine 提取服务组 (-k 参数)
# CommandLine 例: "C:\Windows\system32\svchost.exe -k LocalServiceNoNetwork -p"
# → 服务组 = LocalServiceNoNetwork

# Step 3: 反汇编 svchost!SvcHostMain 找 ServiceNames 全局变量
u svchost!SvcHostMain L200
# 关键观察: 找到类似下面两条指令
#   mov rdx, qword ptr [svchost!ServiceNames (...)]
#   mov qword ptr [svchost!ServiceArray (...)], rax
# svchost 模块通常有两个关键全局变量:
#   svchost!ServiceNames (multi-sz 字符串链表头,含所有承载服务名)
#   svchost!ServiceArray (SERVICE_TABLE_ENTRY[] 数组)

# Step 4: 读取 ServiceNames 链表头指针
dq <svchost!ServiceNames 地址> L1
# 例: 00007ff7`f42cc658  00000204`ab2160f0
#     → ServiceNames 指针 = 00000204`ab2160f0

# Step 5: dump multi-sz 字符串内容
dc <ServiceNames 指针> L80           # dc (dword + ASCII) 看完整 multi-sz 布局
# multi-sz 格式: "Service1\0Service2\0...ServiceN\0\0"
# 用 dc 比 du 更可靠 — du 一次只显示一个字符串(遇 \0 停),dc 能看到所有字符串和终止 \0\0
# dc 输出例:
#   00000204`ab2160f0  00500044 00000053 004c0050 00000041  D.P.S...P.L.A...
#   00000204`ab216100  006f0043 00650072 0065004d 00730073  C.o.r.e.M.e.s.s.
#   00000204`ab216110  00670061 006e0069 00520067 00670065  a.g.i.n.g.R.e.g.
#   00000204`ab216120  00730069 00720074 00720061 00000000  i.s.t.r.a.r.....
#                                                       ↑ ↑ multi-sz 终止 \0\0
# 解读: 2 个服务 — "DPS" 和 "CoreMessagingRegistrar"

# Step 6: 验证每个服务的 ServiceDll 加载状态(确认哪个服务在跑、哪个已停止)
# 对照 PEB Ldr 模块列表,检查每个服务的 ServiceDll 是否已加载
# 注册表路径: HKLM\SYSTEM\CurrentControlSet\Services\<服务名>\Parameters\ServiceDll
# 例: DPS 服务的 ServiceDll = dps.dll
#     CoreMessagingRegistrar 的 ServiceDll = coremessaging.dll
# 若 PEB 模块列表中无 dps.dll → DPS 已停止(强嫌疑触发崩溃)
# 若 PEB 模块列表中含 coremessaging.dll → CoreMessagingRegistrar 仍活跃(基本排除嫌疑)
```

### 7.3 Token 中 Service SID 数量解释

svchost token 的 RestrictedSidCount 通常包含 N+1 个 `S-1-5-80-*` Service SID:
- N = 承载的服务数(每个服务一个 Service SID)
- +1 = svchost 进程自身的"进程级 Service SID"(用于服务组级别权限隔离)

**例**: 承载 2 个服务 → token 含 3 个 Service SID(2 个服务 SID + 1 个进程 SID)

**踩坑**: 看到 3 个 Service SID 不要误以为承载 3 个服务 — 实际可能是 2 个服务 + 1 个进程 SID。

### 7.4 崩溃触发服务嫌疑判定

**最强嫌疑信号**: dump 抓取时,**ServiceDll 未加载但 svchost 仍存活**的服务 → 说明该服务已停止,停止过程可能就是当前栈的触发源(停止过程调用 `ExitProcess()` / `NtTerminateProcess(NtCurrentProcess, exitCode)` 自杀)。

**排除嫌疑信号**: 服务仍有线程活跃(通过 `!process <EPROCESS> 7` 看每个线程的 StartAddress,匹配到该服务的 ServiceDll 函数)→ 服务在跑,不太可能触发崩溃。

**0xEF critical svchost 自杀机制**:
1. svchost 内某服务的 ServiceMain 线程调用 `ExitProcess()` 或 `NtTerminateProcess(NtCurrentProcess, exitCode)`
2. 内核 `nt!NtTerminateProcess` → `nt!PspTerminateProcess` → `nt!PspTerminateAllThreads`
3. `nt!PspTerminateAllThreads` 入口处 `test dword ptr [rcx+464h], 2000h` 检测 EPROCESS.Flags.IsCritical
4. 若 IsCritical=1 → `nt!PspCatchCriticalBreak` → `nt!KeBugCheckEx(0xEF, EPROCESS, 0, 0)`
5. **这是 Windows 设计行为,不是 bug** — critical 进程不允许正常退出,触发蓝屏替代静默死亡

**为什么 svchost 是 critical**: SCM 配置 `SERVICE_CRITICAL_PROCESS` 标志,启动后 SCM 调用 `NtSetInformationProcess(ProcessCrashProtection, TRUE)` 把 svchost 设置为 critical。常见 critical svchost 服务组: `DcomLaunch`、`RpcSs`、`CryptSvc`、`LocalServiceNoNetwork`(承载关键服务时)等。

### 7.5 实战案例 (Q20260728 svchost.exe PID 1876 0xEF 蓝屏)

**环境**: Windows Server 2022 (Build 20348.2849) + Exchange Server 2019 + ESET Security + S2D,KVM 虚拟机,运行 79 天。

**直接证据**:
- PEB CommandLine: `svchost.exe -k LocalServiceNoNetwork -p` → 服务组 LocalServiceNoNetwork
- `svchost!ServiceNames` multi-sz 实锤: `DPS\0CoreMessagingRegistrar\0\0` → 承载 **2 个服务**(不是 3 个!)
- PEB Ldr 模块列表: 含 `coremessaging.dll`(10.0.20348.3692) 但**不含 dps.dll**
- token: User = `S-1-5-19` (LOCAL SERVICE) + 3 个 `S-1-5-80-*` Service SID(2 个服务 SID + 1 个进程 SID)
- 线程 TID 0x770 StartAddress = `coremessaging!RegistrarHost::RegistrarThreadProc`,Priority 15,13769903 次上下文切换 → CoreMessagingRegistrar 仍活跃

**推论**:
- DPS 服务的 ServiceDll `dps.dll` 未加载但 svchost 仍存活 → DPS 已停止
- CoreMessagingRegistrar 仍有线程活跃 → 排除嫌疑
- **DPS 服务的 ServiceMain 线程在停止过程中触发 ExitProcess** 是当前最强嫌疑触发源

**深层根因(基于证据的推测)**: 系统运行 79 天,dcagentservice.exe 异常创建 1309 个 zombie 子进程堆积,内核虚拟地址空间严重耗尽(11.39 亿次 kernel stack growth attempts failed)。DPS 服务在执行诊断/根因分析系统调用时遭遇 PTE 分配失败 / 句柄配额耗尽,服务调用失败触发异常停止,ExitProcess 导致 critical svchost 自杀,触发 0xEF 蓝屏。

**报告必含章节**:
1. **§1 系统环境表**: 服务组、承载服务清单、每个服务的 ServiceDll 加载状态
2. **§3.6 故障指令反汇编**: 加 §5.x 子节"崩溃 svchost 承载的服务实锤",列出 `svchost!ServiceNames` multi-sz 提取证据
3. **§9 修复方案**: P2 应针对"DPS 服务停止原因"(具体服务名)而非泛泛的"svchost 托管服务"

### 7.6 修复方向(基于具体服务的排查清单)

确定嫌疑服务后,修复方向收敛到该服务的具体行为:

| 服务名 | 排查方向 |
|--------|----------|
| **DPS** (Diagnostic Policy Service) | `Get-WinEvent -LogName 'System' \| Where-Object {$_.ProviderName -eq 'Service Control Manager' -and $_.Message -like '*DPS*'}` + `sc qc DPS` + 检查 WDI(Windows Diagnostic Infrastructure)相关事件 |
| **CoreMessagingRegistrar** | 检查 `Microsoft-Windows-CoreMessaging` 事件日志,看是否有 Registrar 异常事件 |
| **EventLog** | 检查 EventLog 服务自身的日志循环(可能在写入事件时卡死) |
| **RpcSs** | 检查 RPC 端点映射器状态,看是否有 RPC 调用超时 |
| **CryptSvc** | 检查证书服务状态,看是否有证书验证失败 |
| 其他服务 | 对应服务的事件日志 + `sc qc <服务名>` + 服务的注册表 `HKLM\SYSTEM\CurrentControlSet\Services\<服务名>\Parameters` |

### 7.7 报告诚实标注要求

**未实锤事项**(必须在 §10 局限说明中诚实标注):
- 调用 `NtTerminateProcess` 的用户态线程身份 — dump 抓取时该线程已退出,看不到用户态栈
- 推测的"触发服务"(如 DPS)— 仅基于"ServiceDll 未加载 + svchost 仍存活"的间接证据推断,未直接实锤
- 真实 ExitStatus 值 — 栈帧上的值可能是局部变量被误读,真实值来自 r13d 但被栈覆盖
- 服务停止是 SCM 主动 STOP 还是服务自发退出 — 需要原机器 SCM 事件日志确认

**禁止的结论**:
- "确定是 X 服务触发了崩溃" — 应写"推测是 X 服务,基于...间接证据"
- "svchost 承载 3 个服务" — 应写"实锤承载 2 个服务(DPS + CoreMessagingRegistrar),token 中 3 个 Service SID = 2 个服务 SID + 1 个进程 SID"
