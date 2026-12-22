---
name: vdi-win-boot-repair
description: >
  深信服 VDI/HCI「Windows 客机装完进不去」专项排障分析器（蓝屏/黑屏/卡 Logo/引导损坏/更新卡死/系统文件损坏）。

  Windows 客机启动 = 平台拉起 + 六阶段（PreBoot 固件 -> Boot Manager/BCD -> OS Loader/BOOT_START 驱动 ->
  Kernel/控制集/更新事务 -> 登录/会话 -> 桌面/显示）。**「黑屏」不是根因，是阶段指示器**：Logo 前黑屏=平台/固件/引导；
  Logo 后黑屏=启动驱动/系统文件；输入密码后黑屏=Profile/Shell/显示。排障按「先定段位 -> 段内取证 -> 先快后慢修」。

  **典型症状**：虚拟机开不了机/一直黑屏/卡 Windows 图标/反复蓝屏；0x7B / INACCESSIBLE_BOOT_DEVICE；
  BOOTMGR is missing|compressed；0xc0000225 / 0xc000000e / 0xc000007b；C0000034 正在应用更新；
  卡「正在配置更新/正在撤消更改」；Autochk cannot run；SYSTEM hive 损坏；卡「正在注销/欢迎/请稍候」；
  卸载 .NET 后 Server 掉 Core 黑屏；迁移后 0x7B（VMware/Xen 残留）；Host CPU/vCPU 型号变化后 0xC4/0x5D。

  **首要易误判**：把「平台没拉起」当「Windows 引导坏」；把「黑屏」当根因；一上来跑 CHKDSK/SFC/DISM。
  用于：现象命中上述症状时，按启动段位逐段比对客机/平台日志锚点，定位**最后一个确认正常的段位**，
  按启动段位和日志锚点逐条核对 24 条候选根因，结论须附日志原文、控制台报错原文或 KBS 案例号。

  **处置优先用 AUtoFix.bat**（Win10XPE 离线 PE 修复工具，KB 55554）：定位到根因后**先给对应菜单项**
  （引导 `[6]/[7]/[8]/[9]`、0x7B `[A]`、更新卡死 `[B]`、SFC/DISM `[D]/[E]`、RegBack `[F]`、Enum `[H]`、
  驱动查杀 `[I]/[J]/[K]`（VDI 用 `[K]`）、回退 `[L]`、纯净 IDE 链 `[Q]`、残留清理 `[P]`→`[1]`），
  详见 `references/autofix-pe-tool.md`；工具无对应菜单或执行无效时才给手工方案。

  覆盖支持端 windows（Windows 客户端 / Windows 虚拟机 / HCI Windows 客机）。以日志与 KBS 历史案例为依据，
  无依据的现象只列为待验证假设。**只读已采集日志，不执行 bcdedit/diskpart/chkdsk/dism/sfc 等修改性命令**；
  AUtoFix.bat 的具体操作由人在快照后执行，本 SKILL 只输出菜单指引。
---

# vdi-win-boot-repair

> **使用方式：DSH 分析指引**。本 SKILL 由 DSH 在诊断过程中按需读取，不执行 Python 分析脚本。
> 分析对象、日志路径和故障时窗来自当前工单绑定材料与对话上下文；信息不足时在报告中标注缺失项并给出需补采集的日志。
> 日志，而不是向用户发问。

## 1. 适用 / 不适用

**适用**（Windows 客机**装完进不去**这一类）：

- 虚拟机开不了机 / 一直黑屏 / 卡 Windows 图标 / 卡转圈
- 反复蓝屏；`0x7B` / `INACCESSIBLE_BOOT_DEVICE`；`0xc000007b` / `0xc000000e` / `0xc000000f` / `0xc0000225`
- `BOOTMGR is missing` / `BOOTMGR is compressed` / `Windows failed to start` / 卡 `Booting from Hard Disk`
- 卡「正在配置更新 / 正在应用更新 / 正在撤消更改」；`C0000034`；`Autochk cannot run`
- `SYSTEM` 注册表 hive 损坏 / 系统文件损坏（`system32` 丢失）/ `0xc00002e2`（域控 NTDS）
- 卡「正在注销 / 欢迎 / 请稍候 / 正在等待某服务」；卸载 .NET 后 Server 掉 Core 黑屏
- 迁移后 `0x7B`（VMware/Xen 残留驱动）；Host CPU / vCPU 型号变化后 `0xC4` / `0x5D`

**不适用**（属其它业务链，回 `KB/routing/problem-skill-map.md` 重新定位）：

- **平台根本没拉起虚拟机**（点击开机立即报错、无任何固件画面、多台同时异常）→ 归平台侧，本 SKILL 只做 01/19 的
  初筛与转交，不下 Windows 结论。
- **能进系统、只是某个应用/外设/网络不通** → 归对应业务（vdi-appcontrol / vdi-vdesk-* / vdi-sbc* 等）。
- **VMTools 装不上 / 报表异常 / IP 不显示 / 热添加失败** → 本框架暂无专项技能，用 `vdi-log-analyzer` 定位日志后由本模型分析。
- **纯 3D 画面质量/花屏（系统能进）** → `vdi-vdesk-3d-analyzer` / `vdi-vdesk-display-analyzer`。
- **虚拟机数据丢失/系统盘被还原**（不是进不去）→ `vdi-vdesk-vmdata-analyzer`。

支持端：`windows`。

## 2. 业务链路（平台段 + Windows 六阶段）

```
[平台段] HCI/VDI 拉起虚拟机 -> SeaBIOS/UEFI 固件 -> 找到可引导磁盘/分区
  断点：无控制台输出 / 多台同时异常 / 存储或主机告警 -> 平台问题，不跑 Windows 修复

[Windows 段]
1) PreBoot/固件      SeaBIOS / TianoCore / UEFI Boot Manager / PXE / Booting from Hard Disk / No bootable device / 0003
2) Boot Manager      BOOTMGR is missing|compressed / BCD 错误 0xc0000225 / Windows failed to start / 找不到 Winload
3) OS Loader         已出 Logo，提示某 .sys 缺失(0xc000007b/0xc000000e) / 安全模式停在某个 .sys
4) Kernel            Logo 后转圈、蓝屏、0x7B、自动重启、C0000034 正在应用更新、Autochk cannot run
5) 登录/会话初始化   「请稍候」「欢迎」「Applying user settings」「正在注销」「正在等待某服务」
6) 桌面/显示         控制台黑屏但 Ping/RDP/业务正常；能调任务管理器
```

**定位法**：沿链路自上而下，找到**最后一个在日志/控制台中有成功证据的段位**，其下一个段位所在层
（平台 / 固件 / Bootmgr / 驱动 / 内核 / 会话 / 显示）即为首要排查对象。**「看起来一样」的黑屏必须靠
Ping/RDP 是否通、Logo 出没出、是否仅在登录后**来区分段位。

## 3. 工作流（自动执行，顺序不可跳）

1. **读总览**：`references/vdi-win-boot-repair-knowledge.md`（六阶段 + 段位速查 + 先快后慢修复顺序 +
   两套官方工具 + 判定前置 + 常见误判）。
2. **读 PE 工具手册**：`references/autofix-pe-tool.md`（AUtoFix.bat 全部菜单、前置快照要求、日志与回退、
   候选→菜单索引）。**处置建议一律先查这张手册**。
3. **读端知识**：`references/client-win-boot-repair-windows.md`（本端流程、日志清单、段位<->日志<->候选对照、
   错误日志处置表、历史案例、排障步骤、本端专有坑）。
4. **读候选根因**：`references/vdi-win-boot-repair-cause-catalog.md`，核对每条候选的日志锚点与所需日志。
5. **先定段位**：从 context 的「控制台现象/报错原文」判段位（§2）；无控制台信息时按 Ping/RDP 可达性推定。
6. **（可选）校验历史案例**：在 `KB/cases/` 按端类型/症状/版本检索历史案例（按 Q 编号命名）。
   **未提供源码时，只允许基于日志与 KBS 案例下结论，不得凭想象推断代码行为。**
7. **按候选清单核对证据**：按 §7 候选根因和 cause-catalog 的日志锚点，在当前工单日志与控制台描述中逐条核对支持证据与反证；DSH 不执行 Python 分析脚本。
8. **补采集**：证据不足或日志缺失的候选按缺失日志类型列为待补项；补到后重新核对，未补到不得当“已排除”。
9. **出结论**（见 §6 严谨性要求）：**处置建议首选 AUtoFix.bat 菜单项**（查 `references/autofix-pe-tool.md`
    §八 候选→菜单索引），并附「先快照」前置提示；工具无对应菜单或已执行无效时才给手工方案。

> **日志缺失语义**：guest_log / platform_log 指向的目录若存在但里面没有任何可读日志文件，一律按证据不足处理，不得当作已排除。

> **无日志类故障（0x7B 等）以控制台现象为准**：`0x7B`/`INACCESSIBLE_BOOT_DEVICE` 发生在内核初始化
> 引导存储栈时，此时事件日志服务未启动、dump 写不进那块不可访问的盘、客机采集 Agent 也跑不起来，
> **客机上不会有任何当期日志**。这类故障的一手证据只有**控制台画面**（操作员看到的蓝屏码）。
> 因此 DSH 也会把对话或工单描述中的问题描述、控制台现象、console 等原文作为候选证据。报告引用时须标注来自控制台描述，不得谎称为日志行。两者都没有时按证据不足处理，绝不凭空构造日志。

## 4. 支持端与端知识文档

| 终端 | 端知识文档 |
|---|---|
| Windows 客户端 / Windows 虚拟机 / HCI Windows 客机 (`windows`) | `references/client-win-boot-repair-windows.md` |

读端文档时确认 `terminal_type` 与表中 `(id)` 一致；不在表内的端，不适用本业务，应换端或换业务核对。

## 5. 服务端知识文档

本业务以**客机侧证据**为主；平台侧证据（`platform_log`）用于 01（平台拉起）/15（平台配置）/19（存储外因）/23（安装期）
四条，平台架构背景见 `KB/product/`（尚未迁入的旧文档仍在本 skill 的 `references/` 下）。

## 6. 严谨性要求（强制）

- **任何结论必须有依据**：日志原文（含来源路径与行号）、控制台报错原文、或 KBS 案例号，至少其一。
  无依据的现象只能列为「待验证假设」。
- **先定段位再下结论**：段位判断错误时，后面所有候选的取舍都会错。
- **日志缺失 ≠ 排除**：缺失或未命中时只能说明「无法判断」。
- **端不支持 ≠ 故障**：说明该端不实现此业务，应换端或换业务核对。
- **定位到根因**：必须给出解决方案（含验证方法），并对齐 §9 的官方工具菜单与前置快照要求。
- **未定位到根因**：给出基于现有日志与模型能力的排障思路（下一步采集什么、如何缩小范围），不得编造根因。
- **不做交互提问**：缺少的信息写进报告「缺失项」，由报告统一呈现。
- **红线（内联，不外链）**：本 SKILL **只读已采集日志/注册表导出/控制台描述**，**禁止**调用
  `bcdedit` / `bootrec` / `bootsect` / `diskpart` / `mbr2gpt` / `chkdsk` / `dism` / `sfc` / `reg add|delete`
  / `esentutl` 等**修改性**命令，也禁止远程登录客机执行任何写操作。所有处置建议由人工**先快照**后执行。

## 7. 候选根因清单（与 candidate cause-catalog 一一对应）

| ID | 阶段 / 分组 | 候选根因 | 依赖日志 |
|---|---|---|---|
| 01 | 平台段：拉起虚拟机 | 平台未成功拉起虚拟机（无固件输出 / 多台同时异常） | platform_log |
| 02 | 阶段一 PreBoot/固件 | 引导顺序 / 光驱 ISO 误挂（代码 0003 / No bootable device） | guest_log |
| 03 | 阶段一 PreBoot/固件 | 固件模式与分区结构不匹配（SeaBIOS+GPT / UEFI+MBR） | guest_log |
| 04 | 阶段二 Boot Manager | BCD / Bootmgr 缺失或压缩（0xc0000225 / Windows failed to start） | guest_log |
| 05 | 阶段二 Boot Manager | 系统盘活动分区标记 / ESP 丢失 | guest_log |
| 06 | 阶段四 Kernel · 更新事务 | 更新事务挂起（C0000034 / 卡「正在配置更新」） | guest_log |
| 07 | 阶段四 Kernel · 更新事务 | 补丁后 Autochk 启动检查失败 | guest_log |
| 08 | 阶段四 Kernel · 存储驱动 | 0x7B / INACCESSIBLE_BOOT_DEVICE（virtio/fastio 驱动或控制集） | guest_log |
| 09 | 阶段四 Kernel · 存储驱动 | 磁盘链/磁盘控制器注册表损坏 | guest_log |
| 10 | 阶段三/四 · 第三方驱动 | 第三方存储/安全过滤驱动卡启动（安全模式能进、卡某 .sys） | guest_log |
| 11 | 阶段三/四 · 第三方驱动 | 原平台迁移工具/虚拟化组件残留（VMware/Xen/华为/P2V） | guest_log |
| 12 | 阶段五 · 系统文件与注册表 | 系统文件损坏/丢失（system32 / 0xc000000e / 0xc000000f） | guest_log |
| 13 | 阶段五 · 系统文件与注册表 | SYSTEM 注册表 hive 损坏（RegBack 可还原） | guest_log |
| 14 | 阶段五 · 系统文件与注册表 | 更新导致引导损坏（断电/强制重启后） | guest_log |
| 15 | 平台配置兼容 | Host CPU / vCPU 型号 / 高性能开关 / 网卡×核数配比 | platform_log |
| 16 | 阶段三/四 · 第三方驱动 | 安全软件拦截补丁/系统文件写入 | guest_log |
| 17 | 阶段四 Kernel · 更新事务 | 磁盘/文件系统损坏（需 CHKDSK，且必须有证据） | guest_log |
| 18 | 阶段五 · 系统文件与注册表 | 域控 NTDS 数据库损坏（0xc00002e2） | guest_log |
| 19 | 平台段：拉起虚拟机 | 存储/备份/压缩类外因（磁盘整理、存储使用率、快照链） | platform_log |
| 20 | 阶段五 登录/会话初始化 | 登录卡住：Profile / UPM / 服务等待 | guest_log |
| 21 | 阶段六 桌面/显示 | Shell / explorer 异常（登录后黑屏、explorer 拉不起） | guest_log |
| 22 | 阶段六 桌面/显示 | 显示/3D 显卡驱动导致黑屏（能 Ping/RDP） | guest_log |
| 23 | 阶段三 PreBoot · 安装期 | 安装阶段卡住（新装卡 Windows 图标，非已装系统损坏） | platform_log |
| 24 | 取证前提 | 无法从客机侧取证（日志未开启 / 采集包不含引导与 dump） | guest_log |

## 8. 日志种类说明

| 日志种类 | 覆盖范围 | 解析方式 |
|---|---|---|
| `guest_log` | 客机采集包：`Sfp2v/`、`sfreport/`、`setupapi*.log`、`Minidump`/`MEMORY.DMP`、`SrtTrail.txt`、`CBS.log`、`pending.xml`、`.evtx`/文本导出 | 文本直接读取；`.evtx` 用 `support_evtx_analyze` 解析并核对事件，不用文本读取二进制 |
| `platform_log` | HCI/VDI 平台侧：`/sf/log/**`、`kvm`/`qemu`、`sfvt_*`、`vn-manager`、存储/HA 告警、VM 任务日志 | 直接文本扫描 |

context 里记录**目录根**或**具体文件**均可：目录会被递归遍历，按文件名特征（`*.log/*.txt/*.dmp/*.evtx/*.xml`）取候选。

## 9. 处置出口：优先 AUtoFix.bat，其次在线脚本

**第一优先：`AUtoFix.bat`（Win10XPE 离线 PE 修复工具）**。系统进不去时它就是主处置手段——不依赖目标系统启动，
直接改离线注册表/系统文件。**完整菜单、前置条件、日志与回退见 `references/autofix-pe-tool.md`**。

| 候选 | 首选菜单 | 无效后 |
|---|---|---|
| 02 引导顺序/ISO | 平台侧先卸 ISO，再 `[6]`/`[7]` | 核对分区结构 |
| 03 固件/分区结构不匹配 | `[6]`(MBR) / `[7]`(GPT)；结构不符才 `[8]`/`[9]` | DiskGenius 手工 |
| 04 BCD/Bootmgr | `[6]`/`[7]`；`compressed` 先解压 | `[F]` |
| 05 活动分区/ESP | DiskGenius 核对 → `[6]`/`[7]` | 手工重建 |
| 06 更新挂起 | `[B]` | `[D]`/`[E]` |
| 07 Autochk | `[B]` → `[C]` | 回退补丁 |
| 08 0x7B | `[A]` | `[Q]` |
| 09 磁盘链/Enum | `[Q]` | `[H]` → `[A]` |
| 10 第三方过滤驱动 | `[I]` | `[J]` / **VDI 用 `[K]`**；误伤用 `[L]` |
| 11 原平台残留 | `[P]`→`[1]` | `[I]` |
| 12 系统文件 | `[D]` | `[E]` → 替换 `system32` |
| 13 SYSTEM hive | `[F]` | 系统还原/整机备份 |
| 14 更新致引导损坏 | `[B]` + `[6]`/`[7]` | 按 04/05 |
| 16 安全软件拦截 | `[I]`（IP-guard 用 `[P]`→`[3]`） | 管理端恢复隔离 |
| 17 文件系统/磁盘 | `[C]`（需先有证据） | 换盘/解锁快照 |
| 24 取证 | `[O]` 收集日志 | 先开 dump 再复现 |
| 18/20/21/22 | **AUtoFix 无专属菜单** → 见下方「第二优先」或转交 | — |

**第二优先：`Guest_Online_AutoFix.bat`（在线）**——只在**系统还能进**时使用：`[1]` VMTools 综合、`[2]` 报表日志、
`[3]` DISM+SFC、`[4]` Chkdsk、`[5]` Temp、`[6]` 收日志、`[A]` 网卡设备、`[B]` IP/协议栈。对应 16、20、21。

**前置条件（报告中必须显式提示）**：
1. **先对虚拟机打快照或整机备份**——`AUtoFix.bat` 定位系统盘后会**自动执行离线注册表环境检查**，
   可能禁用 `Wms/Wmsrepair`、`RServer3/silsvc`、`vmbkmcl` 并改超时值与设备安装限制，**进主菜单即已非只读**。
2. 分区表转换 `[8]/[9]`、`[L]` 极限全量回滚、`[F]` RegBack 替换属高危项，须逐项提示不可逆性。
3. **VDI 环境驱动查杀一律用 `[K]`（保留深信服组件）**，用 `[J]` 会连带禁用 VDI 组件导致修复后无法接入桌面。

## 10. 参考

- KB 49241《Windows 启动过程与各阶段修复场景（无法进入系统排障）》——六阶段总纲、修复顺序、UEFI/SeaBIOS 专项
- KB 55554《WindowsPE-系统修复工具使用指南（AUtoFix.bat 一键修复）》——离线菜单 `[1]-[9]/[A]-[Q]`
  → 完整手册见 `references/autofix-pe-tool.md`
- KB 56452《Guest 在线自动修复脚本（Guest_Online_AutoFix.bat）》——在线菜单 `[1]-[6]/[A]/[B]`
- Windows 关键取证点：`C:\Windows\System32\LogFiles\Srt\SrtTrail.txt`、`C:\Windows\Panther\setupact.log`、
  `C:\Windows\INF\setupapi.dev.log`、`C:\Windows\Logs\CBS\CBS.log`、`C:\Windows\Minidump\*.dmp`、
  `C:\Windows\WinSxS\pending.xml`、`C:\Windows\System32\config\{SYSTEM,SOFTWARE}` 与 `RegBack\`
- KB 案例：42264（SYSTEM hive）、39083（system32 替换）、38398（活动分区丢失）、52840（更新卡死）、
  56346（Autochk）、17997（0x7B）、37985（V2V 残留 vmci）、46877（sfp2v.sys）、39298（Host CPU 0xC4）、
  36866（海光 phenom）、18705（.NET 卸载掉 Core）、29139/30973（explorer/ime 黑屏）、35929（PsVFilt）、
  17305/17236（NTDS）、12200（打印补丁）

## 11. 转交出口（本业务查不出来时去哪）

| 转到 | 什么情况下转 | 转过去查什么 |
|---|---|---|
| 平台侧（HCI/VMP 主机与存储） | 01 / 19 命中：**平台根本没拉起**或多台同时异常 | 主机/存储/HA 告警、VM 任务详情、虚拟磁盘可访问性 |
| 本模型 + `vdi-log-analyzer` | 问题落在 **VMTools 安装/报表/IP/热添加**，而非进不去 | virtio 驱动安装、`sfreportservice`、`real_use_*`（本框架暂无专项技能） |
| 本模型 + `vdi-log-analyzer` | 22 命中：**能 Ping/RDP，纯显示/黑屏** | 显示通道、显卡兼容、`vddisplay`（本框架暂无专项技能） |
| 本模型 + `vdi-log-analyzer` | 3D/vGPU 场景的画质/花屏（系统能进） | SGAX/SGAX2、GPU License、`nvidia-smi`（本框架暂无专项技能） |
| 本模型 + `vdi-log-analyzer` | **数据丢失/系统盘被还原**，不是进不去 | 还原、模板、审计与恢复（本框架暂无专项技能） |
| 本模型 + `procmon-log-analyzer` | 20/21 命中且是**我方 Agent 与第三方软件冲突** | 停服二分：权限/注入/渲染 |
| `vdi-windump-analyzer` | 需要**深度解析 dump** 定位蓝屏驱动栈 | `!analyze -v`、模块/栈回溯（需 WinDbg MCP） |

## 10. 输出要求

不执行 Python 分析脚本。逐条给出候选结论和依据：

- 有支持证据：写出当前工单内日志相对路径、原文行与对应候选编号。
- 被反证排除：写出反证原文及排除理由。
- 证据不足：写明缺失日志类型和最少补采项，不得称为“已排除”。
- 全部候选均无支持证据时，逐条列出已排除项、证据不足项、缺失日志与下一步需用户执行的操作；不得臆断某候选为真。
