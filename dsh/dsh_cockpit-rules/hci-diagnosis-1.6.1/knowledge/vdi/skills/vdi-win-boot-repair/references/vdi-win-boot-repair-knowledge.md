# vdi-win-boot-repair（Windows 客机启动修复）业务知识

Windows 客机「装完进不去」= **固件/引导结构** → **Boot Manager/BCD** → **OS Loader/BOOT_START 驱动** →
**Kernel/控制集/更新事务** → **登录与 Shell** → **显示** 六段的链式失败。**「黑屏」不是根因，是阶段指示器**：
Logo 前黑屏 = 平台/固件/引导；Logo 后黑屏 = 启动驱动/服务/系统文件；输入密码后黑屏 = Profile/Shell/Agent/显示。
排障按「**定位卡在哪一段 → 该段内取证据 → 先快后慢修**」执行，**SFC/DISM/CHKDSK 永远最后**。

## 一、业务链路（两段式：平台拉起 + Windows 六阶段）

```
[平台段] HCI/VDI 拉起虚拟机 -> SeaBIOS/UEFI 固件 -> 找到可引导磁盘/分区
  断点：无控制台输出 / 多台同时异常 / 存储或主机告警 -> 平台问题，不跑 Windows 修复

[Windows 段]
1) PreBoot/固件      SeaBIOS / TianoCore / UEFI Boot Manager / PXE / Booting from Hard Disk / No bootable device
2) Boot Manager      BOOTMGR is missing|compressed / BCD 错误 0xc0000225 / Windows failed to start / 找不到 Winload
3) OS Loader         已出 Windows Logo，提示某 .sys 缺失(0xc000007b/0xc000000e) / 安全模式停在某个 .sys
4) Kernel            Logo 后转圈、蓝屏、INACCESSIBLE_BOOT_DEVICE(0x7B)、自动重启、C0000034 正在应用更新
5) 登录/会话初始化   「请稍候」「欢迎」「Applying user settings」「正在注销」「正在等待某服务」
6) 桌面/显示         控制台黑屏但 Ping/RDP/业务正常；能调任务管理器
```

**定位法**：**先判段位**（控制台现象 → 阶段表），**再在该段内取证**，**最后才选修复动作**。
跨段的「看起来一样」现象（都是黑屏）必须靠**Ping/RDP 是否通、Logo 出没出、是否仅在登录后**来区分段位。

## 二、段位 → 现象 → 首选方向（速查）

| 段 | 控制台可见现象 | 首选方向 | 不该优先做 |
|---|---|---|---|
| 平台 | 点开机立即报错/无任何固件输出/多台同时异常 | 查平台任务、主机/存储告警、磁盘是否存在 | Windows 引导修复、SFC |
| 1 PreBoot | `Booting from Hard Disk` / `No bootable device` / 卡 TianoCore / 代码 0003 | 查启动顺序、光驱 ISO、系统盘、SeaBIOS<->UEFI 与 MBR<->GPT 是否匹配 | 安全模式、SFC/DISM |
| 2 Boot Manager | `BOOTMGR is missing` / `BOOTMGR is compressed` / `0xc0000225` / `Windows failed to start` | 按当前**真实固件+分区格式**重建引导；校验 SYSTEM hive | 全量禁用第三方服务、直接 CHKDSK /r |
| 3 OS Loader | 已出 Logo，报某 `.sys` 缺失（`0xc000007b`/`0xc000000e`）；安全模式停在某 `.sys` | 按报错文件精准处理；迁移后重点查 VirtIO/FastIO/旧平台存储驱动 | 反复重建 BCD、无证据转换分区表 |
| 4 Kernel | Logo 后转圈→蓝屏/自动重启；`0x7B`；`C0000034` 正在应用更新 | 安全模式/最近一次正确配置；0x7B 专项；更新回退；按 dump 精准隔离 | 一上来跑 DISM/SFC/CHKDSK 或全量禁用服务 |
| 5 登录 | 「请稍候」「欢迎」「正在注销」「正在等待某服务」 | 先测 Ping/RDP/Ctrl+Alt+Del；查用户范围、服务、事件日志、Profile/UPM | UEFI/SeaBIOS 转换、bootrec/bcdboot |
| 6 显示 | 控制台黑屏但 Ping/RDP/业务正常 | 改显卡兼容配置，查 Explorer/Winlogon/Agent；能进系统用在线脚本 | 离线引导修复、分区转换 |

## 三、修复动作「先快后慢、先轻后重」

**第一梯队（秒级/分钟级，先试）**：引导与分区修复、0x7B 专项、更新挂起回退、注册表 RegBack 还原、
ErrorControl 修复、Enum 权限修复、纯净 IDE 磁盘链导入、第三方残留驱动改名、explorer/Shell 自检。

**第二梯队（较快）**：驱动查杀与回退、临时文件与 WPA 清理、日志收集、NTDS 检测提示。

**第三梯队（慢，最后兜底）**：纯 SFC → 匹配 ISO 的 DISM + 强制 SFC → `chkdsk /f /r`。
**每执行一项必须先开机验证**，确认无效再进下一项；一次性叠加多项会丢根因证据且无法回退。

## 四、处置工具：**先 AUtoFix.bat**，其次在线脚本

> **定到根因后，处置一律先给 `AUtoFix.bat` 的对应菜单项**（完整手册见 `autofix-pe-tool.md`）。
> 只有两种情况才转其它手段：① AUtoFix 无对应菜单（登录/Shell/显示/平台兼容层）；② AUtoFix 已执行过且无效。
> 跳过工具直接手工改注册表/驱动文件是不推荐的——工具自带服务快照（`AutoFix_Services_Backup.hiv`）、
> 分模块 CSV 审计与 `[L]` 精准回退，手工操作没有这些保护。

### 候选根因 → AUtoFix 菜单（速查）

引导类 `[6]/[7]`（必要时 `[8]/[9]`）｜更新卡死 `[B]`｜0x7B `[A]`→`[Q]`｜磁盘链/Enum `[Q]`/`[H]`｜
第三方驱动 `[I]`（VDI 用 `[K]`，误伤 `[L]`）｜原平台残留 `[P]`→`[1]`｜系统文件 `[D]`→`[E]`｜
注册表 `[F]`｜文件系统 `[C]`（需证据）｜取证 `[O]`。

### 两套官方修复工具

| 工具 | 环境 | 菜单能力 | 适用 |
|---|---|---|---|
| `AUtoFix.bat`（Win10XPE） | **离线**，挂目标盘注册表/系统文件 | `[1]-[9]` 引导与分区；`[A]` 0x7B；`[B]` 更新卡死；`[C][D][E]` CHKDSK/SFC/DISM；`[F]` RegBack；`[G]` ErrorControl；`[H]` Enum 权限；`[I][J][K]` 驱动查杀；`[L]` 精准回退；`[M]-[Q]` 清理/日志/纯净 IDE 链 | 系统完全进不去、需离线改注册表/驱动/引导 |
| `Guest_Online_AutoFix.bat` | **在线**，客机内运行 | `[1]` VMTools 综合修复；`[2]` 报表日志开关；`[3]` DISM+SFC；`[4]` Chkdsk；`[5]` Temp；`[6]` 收日志；`[A]` 网卡设备；`[B]` IP/协议栈 | 还能进系统、问题在应用/网络/系统文件层 |

**共同前提：对面必须先打快照/整机备份**。两套脚本都会修改系统映像、驱动、协议栈或离线注册表。

## 五、判定前置（这些不确认，后面的结论不成立）

| 结论 / 处置 | 必须先确认或已排除 | 否则的后果 |
|---|---|---|
| 判定「Windows 引导坏了」 | 平台已成功拉起虚拟机、控制台**已出现固件/Bootmgr 画面** | 平台没拉起或没给显示时，「重建引导」完全跑偏 |
| 判定「0x7B 是 virtio 存储驱动」 | 蓝屏码确为 `INACCESSIBLE_BOOT_DEVICE`，且系统盘为 virtio/fastio | 7B 也可能来自阵列卡或磁盘真损坏，先取消 fastio 验证 |
| 判定「是第三方驱动/杀软导致」 | 安全模式**能进**，且**停在某个具体 `.sys`** 或有安装记录 | 安全模式也停在微软核心驱动时，先怀疑系统文件/磁盘 |
| 判定「系统文件损坏」 | 引导、更新、驱动三条都已按现象排查或排除 | 一开始跑 SFC/DISM 耗时且会掩盖真根因 |
| 判定「是单台虚拟机问题」 | 已统计**同平台其它虚拟机**是否同时异常 | 多台同现象基本是平台/存储/批量策略，不该逐台修 |
| 判定「是客机自身问题」 | 已确认 `Ping`/`RDP` 与业务是否可用 | Ping/RDP 正常说明系统已启动，是显示/Shell 层，不是引导 |

## 六、关键日志与取证点（Windows 客机侧）

| 取证项 | 位置 | 用于哪段 |
|---|---|---|
| 控制台画面/报错原文 | 平台控制台截图或描述 | 全部（**首要证据**） |
| `setupapi.dev.log` / `setupapi.api.log` | `C:\Windows\INF\` | 3：驱动安装失败、串口/存储驱动异常 |
| 蓝屏 dump | `C:\Windows\Minidump\*.dmp`、`C:\Windows\MEMORY.DMP` | 4：按蓝屏码与报错驱动 |
| 引导日志 | `C:\Windows\Panther\setupact.log`、`SrtTrail.txt`（`\Windows\System32\LogFiles\Srt\`） | 2/4：自动修复循环的真实错误 |
| 更新事务 | `C:\Windows\WinSxS\pending.xml`、`reboot.xml`、`Temp\PendingDeletes`、`PendingRenames` | 4：更新挂起 |
| CBS | `C:\Windows\Logs\CBS\CBS.log` | 3/4：组件与更新损坏 |
| 系统事件日志 | `System.evtx` / `Application.evtx`（用 `support_evtx_analyze` 解析） | 4/5：服务启动失败、崩溃重启 |
| 注册表 SYSTEM/SOFTWARE | `C:\Windows\System32\config\{SYSTEM,SOFTWARE}`、`RegBack\` | 2/3/4：控制集、驱动 Start、过滤栈 |
| VMTools/FastIO 日志 | `%windir%\temp\Sfp2v\`、`%windir%\temp\sfreport\` | 4：virtio/fastio 驱动与报表异常 |

**只读红线**：本 SKILL 只读取**已采集**的日志/注册表导出/控制台描述，**不调用活体命令**，
不远程执行 `reg`、`bcdedit`、`diskpart`、`chkdsk`、`dism`、`sfc` 等修改性命令。处置建议里的命令由人工在快照后执行。

## 七、七类高频根因（与 cause-catalog / analyze.py 一一对应，摘要）

1. **引导结构类**：启动顺序/ISO 误挂、SeaBIOS<->UEFI 与 MBR<->GPT 不匹配、活动分区/ESP 丢失、BCD/Bootmgr 缺失或压缩。
2. **更新事务类**：`C0000034`、卡「正在配置/正在应用更新」、`Autochk cannot run`——挂起包未回退。
3. **存储驱动类**：`0x7B`/`INACCESSIBLE_BOOT_DEVICE`——virtio/fastio 驱动缺失、atapi/intelide/isapnp 非 Boot 启动、过滤栈异常、磁盘链注册表损坏。
4. **第三方驱动/杀软类**：安全模式能进、卡某个非微软 `.sys`；或第三方残留（VMware/Xen/华为优化工具/P2V 工具/影子系统）随系统启动加载。
5. **系统文件/注册表类**：`SYSTEM` hive 损坏、`system32` 文件丢失、`0xc000000e`、SFC/DISM 可修类。
6. **平台配置类**：Host CPU 勾选变化（`0x000000C4`/`0x5D`）、vCPU 型号与 CPU 架构不匹配（海光/C86）、高性能虚拟机开关、显存/网卡×核数与内存配比。
7. **登录/Shell/显示类**：`explorer.exe` 被 EDR 隔离、输入法 ime 崩溃、Winlogon Shell/Userinit 异常、
   Profile/UPM 损坏、零信任客户端驱动拖慢 Winlogon、3D 显卡驱动错误——**这些都不属于引导修复**。

## 八、常见误判

- **把「平台没拉起」当成「Windows 引导坏」**：控制台连固件画面都没有时，先查平台。
- **把「黑屏」当根因**：黑屏只是段位指示器，必须落到段。
- **把「自动修复循环退出」当「已修好」**：退出修复页 ≠ 根因已修，必须读 `SrtTrail.txt`。
- **一上来 CHKDSK /f /r**：耗时数小时且修改文件系统，应放到最后。
- **只看「蓝屏码」不看「报错驱动」**：同是 0x7B，virtio、阵列卡、磁盘真损坏三种处置完全不同。
- **单台动手**：多台同现象先查平台批量原因。
