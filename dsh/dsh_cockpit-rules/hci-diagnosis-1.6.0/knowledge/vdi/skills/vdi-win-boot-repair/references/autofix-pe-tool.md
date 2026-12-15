# AUtoFix.bat —— WindowsPE 离线系统修复工具（本 SKILL 首选处置工具）

> 来源：Sangfor Support KB **55554**《WindowsPE-系统修复工具使用指南（AUtoFix.bat 一键修复）》。
> 外网：https://support.sangfor.com.cn/cases/list?product_id=33&type=1&category_id=55554&isOpen=true
> 配套排障思路：KB 49241《Windows 启动过程与各阶段修复场景》。
> 配套在线工具：KB 56452《Guest 在线自动修复脚本 Guest_Online_AutoFix.bat》。

**定位**：运行于 **Win10XPE（64 位）** PE 环境的**离线**系统级修复工具。它**不依赖目标系统能否启动**，
直接挂载目标磁盘的离线注册表与系统文件进行修复，因此适用于**虚拟机已经完全无法进入桌面**的场景。

## 优先级：先 AUtoFix，后其它

本 SKILL 的处置建议**一律优先指向 AUtoFix.bat 的对应菜单项**，仅在两种情况下才转向其它手段：

1. **AUtoFix 无对应菜单**（如登录/Shell/显示层的 Profile、explorer、显卡问题）——转在线脚本或对应业务 SKILL；
2. **AUtoFix 执行过且无效**——再按候选根因里列出的手工方案（替换 `system32`、导入纯净注册表、DSRM 等）。

不要跳过 AUtoFix 直接手工改注册表/驱文件：该工具已内置服务备份快照（`AutoFix_Services_Backup.hiv`）、
分模块 CSV 审计日志与精准回退（`[L]`），手工操作没有这些保护。

## 一、使用前提（必须先行）

1. **在平台控制台对虚拟机打快照或整机备份**。引导修复、分区表转换、注册表还原均为高危操作。
2. 准备 Win10XPE ISO（仅支持 64 位软件），上传至平台并挂载到虚拟机光驱。
3. 将**光驱设为第一启动项**，启动进入 PE 桌面。
4. 双击桌面 `AUtoFix.bat` 启动工具。

> **重要**：脚本定位系统盘后会**自动执行离线注册表环境检查**，可能禁用 `Wms/Wmsrepair`、`RServer3/silsvc`、
> `vmbkmcl`，并修改超时值与设备安装限制。**因此「进入主菜单但尚未选择」也不算只读操作**——必须先打快照。

## 二、启动阶段（自动执行）

| 步骤 | 内容 | 失败时怎么办 |
|---|---|---|
| 1 环境自检 | 海光 CPU（建议 vCPU 改 Phenom）、核心数 > 64（UEFI 黑屏风险）、网卡数×核数 > 内存 GB | 按提示调整虚拟机配置后重跑 |
| 2 定位系统盘 | 扫描含 `Windows\System32\config\SYSTEM` 的盘符；失败则按 GPT 拓扑底层探测强制挂载 | 仍失败：用 DiskGenius 给隐藏/未指派分区指定盘符，再手动输入盘符与磁盘号 |
| 3 前置净化 | 清理 `hiberfil.sys`、清理未完成的更新挂起任务、磁盘空间预检（< 2GB 自动清临时文件，仍不足则终止） | 空间不足先扩容或清理 |
| 4 进入主菜单 | 屏幕顶部显示锁定的系统盘与物理磁盘号，**先核对正确再按任意键** | 盘符/磁盘号不对时退出重来 |

## 三、主菜单（四组，20+ 项）—— 与候选根因的对应关系

### 3.1 启动引导与分区修复 `[1]`-`[9]`

| 选项 | 功能 | 对应本 SKILL 候选 |
|---|---|---|
| `[1]` | 开启 F8 高级启动菜单（解除 Win8/10/11 与 Server 2012+ 默认屏蔽） | 手工排查辅助 |
| `[2]` | 恢复默认正常启动（清理所有干预性引导参数） | **修复完成后必做** |
| `[3]` | 强制下次进入安全模式 | 10、11 的验证手段 |
| `[4]` | 自动进入高级启动选项 | 手工排查辅助 |
| `[5]` | 启用最近一次的正确配置（仅 Win7/2008(R2) 有备份控制集） | 01-05 的快速尝试 |
| `[6]` | **修复 SeaBIOS (MBR) 引导**：`diskpart` 激活分区 → `bootsect /nt60 /mbr /force` → `bcdboot \Windows /s /f BIOS` | **02、03（MBR 侧）、04、05、14** |
| `[7]` | **修复 UEFI (GPT) 引导**：定位并挂载 ESP 到 Z 盘 → `bcdboot \Windows /s Z: /f UEFI` → 卸载 | **02、03（GPT 侧）、04、05、14** |
| `[8]` | MBR 转 GPT（Legacy → UEFI），`mbr2gpt` 转换并重建 UEFI 引导 | **03**（结构不匹配）；完成后必须把虚拟机引导模式改为 UEFI |
| `[9]` | GPT 转 MBR（UEFI → Legacy），**高危半自动**：清前部 EFI/MSR 分区后需人工在 DiskGenius 转 MBR | **03**；不可逆，务必先快照 |

`[8]` 常见排错：MBR 磁盘最多 4 主分区，已有 3 主分区无扩展槽位时 `mbr2gpt` 验证失败；
存在扩展/逻辑分区或磁盘前端残留 100MB/16MB 分区时也失败，需先用 DiskGenius 处理。

### 3.2 蓝屏急救与系统修复 `[A]`-`[H]`

| 选项 | 功能 | 对应本 SKILL 候选 |
|---|---|---|
| `[A]` | **一键修复 0x7B**：强制 `atapi/intelide/isapnp/pciide` 为 Boot 级；重建 KVM PCI 根总线（`PNP0A03.reg`）；重置设备过滤栈；对 `Start=0` 的第三方引导驱动 `sigcheck` 验签，非白名单（放行 `viostor/vioscsi/netkvm`）强制禁用 | **08**（首选）、09 |
| `[B]` | **修复 Windows 更新卡死/蓝屏**：删 `pending.xml` → 重命名 `SoftwareDistribution` → `dism /cleanup-image /revertpendingactions` → 禁用 `wuauserv` 与 `TrustedInstaller` | **06**（首选）、07、14 |
| `[C]` | CHKDSK `chkdsk /f /r`（修坏道与文件系统逻辑错误） | **17**（**仅在有磁盘证据时**） |
| `[D]` | 纯 SFC 离线修复 `sfc /scannow /offbootdir=\ /offwindir=\windows`（无需 ISO，兼容 Win7/2008） | **12** |
| `[E]` | 深度离线修复（挂原版 ISO + DISM 组件库 + 强制 SFC 二次校验） | **12**（`[D]` 无效后） |
| `[F]` | **自动还原离线注册表备份**（校验 `RegBack` 有效后替换 `SYSTEM`） | **13**（首选）、04 |
| `[G]` | 修复 `ErrorControl` 异常值（全局 / 第三方服务两种模式） | 05、20 的启动循环 |
| `[H]` | 修复 Enum 权限（设备管理器空白），调用 `SetACL` 归还所有权 | **09** |

`[A]` 补充：跨机迁移场景建议**首次开机把存储总线设为 IDE**。
`[F]` 注意：Win10 1803+ 默认关闭注册表备份，**若 `RegBack` 文件为 0KB，脚本会强行中止**。

### 3.3 驱动查杀与隔离拦截 `[I]`-`[L]`

| 选项 | 模式 | 判定逻辑 | 对应候选 |
|---|---|---|---|
| `[I]` | 黑名单模式 | 内置硬编码黑名单（360、火绒、联软、IP-guard、亿赛通、绿盾等约 50 项），命中即按策略注销，不依赖签名 | **10、11、16**（首选，已知冲突来源） |
| `[J]` | 禁用非微软驱动 | `sigcheck` 验签，仅放行 Microsoft/NVIDIA/AMD/Intel，其余全禁 | **10**（来源不明时） |
| `[K]` | **保留深信服的（VDI 专用）** | 在 `[J]` 基础上白名单保留 `vfguard/sfavflt/vdagent` 等深信服 VDI 组件 | **10、11**——**VDI 环境推荐用这个**，避免修完无法接入桌面 |
| `[L]` | 精准回退中心 | ① CSV 精准恢复（仅恢复本工具改过的服务）② `.hiv` 快照极限全量回滚 | **任何查杀误伤后的回退** |

注销策略：`[I]` 对命中服务执行「四位一体」强制注销（`Start=4` + `ErrorControl=0` + `ImagePath=??\Null` + 删除 `Group`）；
`[J]/[K]` 主要设 `Start=4`。验签时厂商信息缺失会降级查 Publisher；含 Compatibility（WHQL 伪装）者坚决拦截。
三个模块执行前都会 `reg save` 生成 `AutoFix_Services_Backup.hiv`，并重置磁盘/存储控制器/卷/键盘/鼠标/系统等核心设备类过滤栈。

> **VDI 环境务必选 `[K]` 而不是 `[J]`**：`[J]` 会把深信服 VDI 组件一并禁用，导致修复后虚拟机无法接入桌面。

### 3.4 高级运维与环境清理 `[M]`-`[Q]`

| 选项 | 功能 | 对应候选 |
|---|---|---|
| `[M]` | 清理系统与所有用户 TEMP 目录 | 20、21 辅助 |
| `[N]` | 清理 WPA 注册表（解决开机缓慢） | 20 辅助 |
| `[O]` | 收集并打包虚拟机日志 | **取证（24）** |
| `[P]` | 进入高级运维子菜单（见 §四） | 11 |
| `[Q]` | **导入纯净系统 IDE 磁盘链注册表**：识别离线系统版本（客户端 Win11→Win10→Win7；服务端 2022→…→2003），导入预制纯净 IDE 磁盘链（整条 PNP 依赖链 Enum 数据） | **08 的兜底、09（首选）** |

## 四、高级运维子菜单 `[P]`

| 选项 | 功能 | 对应候选 |
|---|---|---|
| `[1]` | **清理 VMware/Citrix VMTools 残留（专家彻底剥离版）**：按特征库禁用 VMware 系（`VMTools/vmxnet3/pvscsi/vmci/vmhgfs/vm3dmp` 等）与 Citrix/Xen 系（`XenSvc/xennet/xenvbd/LiteAgent/GISvc` 等）共 30 余项；清注册表自启动与厂商键；清 Installer 记录；安装目录**重命名隔离**（非删除，可恢复） | **11（首选）** |
| `[2]` | **清理网络协议栈**：补写网卡类安装器配置、删冲突 FastIO 网卡 CLSID、重置网络服务启动类型、清空 IPSec 策略与 WFP 持久化规则、删 `Control\Network` 缓存（**保留 TCP/IP 与静态 IP**） | 修完后网络异常时的收尾 |
| `[3]` | 强制清理 IP-guard 客户端：按关键词库（`ipguard/winrdlv3/tsysdrv` 等）禁服务与驱动、清 `System32` 下 HOOK DLL（含 `.vir`）、安装目录重命名隔离 | **16** |

## 五、集成工具集（PE 桌面/开始菜单直接调用）

Dism++（离线卸载更新、密码重置、host 编辑、自启管理）、DiskGenius（分区管理与数据恢复，`[9]` 人工转 MBR 用）、
RegCool / Regedit（离线注册表）、Everything / WizTree（文件与空间排查）、FullEventLogView（事件日志）、
`sigcheck64.exe`（`[A]/[J]/[K]` 调用）、PENetwork（PE 网络配置）、`Con_Share.bat`（PE 共享，默认
`administrator/sangfor`）、CMD 内置 `ssh/sftp/scp`、7z / zip、Notepad++、`ntpwedit64.exe`（重置密码）、
`BOOTICEx64.exe`（BCD 编辑）、`HashMyFiles.exe`。

> PE 因精简存在**目录无法重命名**的问题，可用 7z 文件管理器替代手动操作。

## 六、日志与回退

日志统一写入**目标系统的** `Windows\Temp` 目录：

| 文件 | 内容 |
|---|---|
| `AutoFix_Operate.log` | 通用操作日志，记录每步修复的时间与内容 |
| `AutoFix_Disabled_Services.csv` | `[J]/[K]` 禁用记录（`ServiceName/OriginalStart/Vendor/Action/Reason/ImagePath/DisabledTime`） |
| `AutoFix_Disabled_Blacklist.csv` | `[I]` 黑名单禁用记录 |
| `AutoFix_Disabled_0x7B.csv` | `[A]` 0x7B 模块禁用记录 |
| `AutoFix_Disabled_ErrorControl.csv` | `[G]` ErrorControl 修复记录 |
| `AutoFix_Services_Backup.hiv` | 查杀前的 Services 节点快照 |

查杀误伤后用 `[L]` 按 CSV 精准恢复，或用 `.hiv` 极限全量回滚（会抹除查杀后对服务的所有修改）。

## 七、风险提示（报告中必须原样提示用户）

- **所有操作前必须快照/整机备份**，引导修复与分区表转换一旦出错可能导致系统彻底崩溃与数据永久丢失。
- `[9]` GPT→MBR **不可逆**且需人工在 DiskGenius 完成分区表转换。
- `[L]` 极限全量回滚会**覆盖整个 Services 节点**。
- `[8]` MBR→GPT 完成后**必须把虚拟机引导模式改为 UEFI**，否则无法开机。
- `[F]` 注册表还原在 `RegBack` 为 0KB 时**必须中止**。
- 脚本无法自动处理的场景（系统分区识别不到、分区表转换被拒），结合提示用 DiskGenius 手动处理后重试。

## 八、候选根因 → AUtoFix 菜单 快速索引

| 候选 | 首选菜单 | 无效后的下一步 |
|---|---|---|
| 02 引导顺序/ISO 误挂 | 先平台侧卸 ISO（无需工具），再 `[6]`/`[7]` | 核对分区结构 |
| 03 固件/分区结构不匹配 | `[6]`（MBR）或 `[7]`（GPT）；结构不匹配才 `[8]`/`[9]` | DiskGenius 手工处理 |
| 04 BCD/Bootmgr | `[6]`/`[7]`；`compressed` 先解压再修 | `[F]` |
| 05 活动分区/ESP 丢失 | DiskGenius 确认标记 → `[6]`/`[7]` | 手工重建 |
| 06 更新挂起 | `[B]` | `[D]`/`[E]` |
| 07 Autochk | `[B]` → `[C]`（`chkdsk /f`） | 回退补丁 |
| 08 0x7B | `[A]` | `[Q]` |
| 09 磁盘链/Enum | `[Q]` | `[H]` → `[A]` |
| 10 第三方过滤驱动 | `[I]` | `[J]` 或 **VDI 用 `[K]`**；误伤用 `[L]` |
| 11 原平台残留 | `[P]`→`[1]` | `[I]`；P2V 工具可进系统后卸载 |
| 12 系统文件损坏 | `[D]` | `[E]` → 替换 `system32` |
| 13 SYSTEM hive | `[F]` | 系统还原/整机备份 |
| 14 更新致引导损坏 | `[B]` + `[6]`/`[7]` | 按 04/05 处理 |
| 16 安全软件拦截 | `[I]`（`[P]`→`[3]` 若为 IP-guard） | 管理端恢复隔离 |
| 17 文件系统/磁盘 | `[C]`（先有证据） | 换盘/解锁快照 |
| 18 NTDS | 无专属菜单 → `esentutl /g /p` 人工 | DSRM |
| 20/21 登录/Shell | 无专属菜单 → 转在线脚本 | 校验 `Winlogon\Shell`/`Userinit` |
| 22 显示/显卡 | 无专属菜单 → 转 `vdi-vdesk-display-analyzer` | 换 GPU 驱动 |
| 24 取证 | `[O]` 收集日志 | 先开 dump/报表日志再复现 |
