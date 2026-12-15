# Windows 客机启动修复 — Windows 端知识（`windows`）

适用端：Windows 客户端 / Windows 虚拟机 / HCI 虚拟机（Windows Guest）——即 **Windows 客机本身进不去**。
本文件是 `vdi-win-boot-repair` 的唯一端文档；不支持端见 SKILL.md §4。

## 一、本端实现流程

**两段式：平台拉起 → Windows 六阶段**；专项：引导重建、0x7B、更新回退、第三方驱动隔离、系统文件/注册表还原

```
[平台] vm start -> firmware(SeaBIOS/UEFI) -> find bootable disk
[Windows] PreBoot -> Boot Manager(BCD) -> OS Loader(BOOT_START drivers) -> Kernel -> Logon -> Desktop/Display
triage: stage -> evidence -> quick fix first, SFC/DISM/CHKDSK last
```

## 二、相关进程 / 组件（名称 / 日志文件 / 职责）

| 组件 | 日志文件 | 职责 |
| --- | --- | --- |
| Windows Boot Manager / winload | `C:\Windows\Panther\setupact.log`、`SrtTrail.txt` | 阶段 2/3：引导与修复动作记录 |
| Boot-Start 驱动（viostor/vioscsi/fastio、第三方过滤驱动） | 蓝屏 dump、`setupapi.dev.log` | 阶段 3/4：启动驱动加载 |
| `TrustedInstaller` / `wuauserv` | `CBS.log`、`WinSxS\pending.xml` | 阶段 4：更新事务 |
| `explorer.exe` / `winlogon` / `userinit` | `Application.evtx`、`System.evtx` | 阶段 5/6：Shell 与登录 |
| 报表服务 `sfreportservice`（VMTools） | `sfreportservice.exe.log` | 报表相关（非启动修复主线，见 vdi-vmtools-analyzer） |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| 控制台画面/报错原文 | `Booting from Hard Disk` / `BOOTMGR` / `0xc0000xxx` / `INACCESSIBLE_BOOT_DEVICE` | **首要证据**，直接定段位 |
| `C:\Windows\System32\LogFiles\Srt\SrtTrail.txt` | `Root cause found` / `failure` | 自动修复循环的真实失败点 |
| `C:\Windows\Panther\setupact.log` | `boot` / `error` | Bootmgr/BCD 与安装期引导错误 |
| `C:\Windows\INF\setupapi.dev.log` | `!!!` / `error` / 驱动名 | 阶段 3 驱动安装失败 |
| `C:\Windows\Logs\CBS\CBS.log` | `error` / `corrupt` / `rollback` | 更新/组件损坏 |
| `C:\Windows\Minidump\*.dmp`、`MEMORY.DMP` | 蓝屏码 / `MODULE_NAME` / `FAILURE_BUCKET_ID` | 阶段 4 蓝屏根因 |
| `C:\Windows\WinSxS\pending.xml`、`reboot.xml` | 存在即挂起 | 阶段 4 更新未完成 |
| `System.evtx` / `Application.evtx` | `Event ID 41` / `BugCheck` / 服务 7000/7001 | 非正常断电、崩溃、服务启动失败 |

### 段位 <-> 日志 <-> 候选根因 对照

| 段位 | 典型日志行 | 候选 ID |
|---|---|---|
| 平台段 | `vm start fail` / `storage offline` / `ha alarm` | 01、19 |
| 1 PreBoot | `Booting from Hard Disk` / `No bootable device` / `code 0003` | 02、03 |
| 2 Boot Manager | `BOOTMGR is missing` / `0xc0000225` / `Windows failed to start` | 04、05、13、14 |
| 3 OS Loader | `<xxx>.sys` 缺失 / `0xc000007b` / 安全模式停某 .sys | 10、11、12 |
| 4 Kernel | `INACCESSIBLE_BOOT_DEVICE` / `0x7B` / `C0000034` / `Autochk cannot run` | 06、07、08、09、16、17、18 |
| 5 登录 | `Applying user settings` / `正在注销` / `Please wait` | 20 |
| 6 桌面/显示 | `explorer.exe` 崩溃 / 显卡驱动 / 控制台黑屏但 RDP 正常 | 21、22 |
| 平台配置 | `0x000000C4` / `0x5D` / 海光 / Host CPU | 15 |
| 安装期 | 新装卡 Windows 图标 / ISO 损坏 / TPM | 23 |

## 四、错误日志（现象 → 首判 → 处置）

| 关键字 | 首判 | 处理 |
|---|---|---|
| `Booting from Hard Disk...` 停滞 | PreBoot；固件与分区结构不匹配或启动顺序错 | 先卸 ISO/改启动顺序；再核 MBR/GPT 与 SeaBIOS/UEFI；必要时受控转换（先快照） |
| `No bootable device` / `code 0003` | 无可引导介质或光驱 ISO 无效 | 卸载无效 ISO、系统盘置首；核对活动分区/ESP |
| `BOOTMGR is missing` | Bootmgr/BCD/活动分区缺失 | 按真实固件重建引导（`bootsect`+`bcdboot` 或挂 ESP `bcdboot /f UEFI`） |
| `BOOTMGR is compressed` | C 盘空间不足致 NTFS 压缩 Bootmgr | 先释放空间并取消压缩，再修引导（**只重建引导无效**） |
| `0xc0000225` / `Windows failed to start` | Boot Manager/OS Loader 文件异常或 ISO 损坏 | 核对报错路径与近期变更；修匹配引导；文件损坏再 SFC/DISM |
| 提示某 `.sys` 缺失（`0xc000007b`/`0xc000000e`） | 该驱动或其依赖损坏/残留 | 精准定位驱动：残留则清理，缺失则补文件/替换；迁移场景重点查旧平台存储驱动 |
| `INACCESSIBLE_BOOT_DEVICE` / `0x7B` | Windows 访问不到系统盘：virtio/fastio、控制集、过滤栈 | **先快照**；取消 fastio/virtio 验证 → 离线 0x7B 专项 → 纯净 IDE 磁盘链兜底；**不要先 CHKDSK** |
| `C0000034` / 卡「正在配置更新」 | 更新事务挂起未回退 | PE 删 `pending.xml/reboot.xml/PendingDeletes/Renames` + `revertpendingactions` + 禁用 `wuauserv/TrustedInstaller` |
| `Autochk cannot run ... recently installed software package` | 补丁后一致性检查失败 | 安装镜像/PE 下 `chkdsk /f C:`；必要时回退该补丁 |
| `SYSTEM hive` 加载失败 / 注册表损坏 | SYSTEM 控制集损坏 | 优先系统还原/整机备份；RegBack 有效则替换（0KB 必须中止） |
| `0xc00002e2`（域控） | NTDS 数据库损坏 | `esentutl /g`→`/p`→移日志；必要时 DSRM（人工确认） |
| 卡「欢迎/正在注销/正在等待某服务」 | 登录/会话层：Profile/UPM/服务 | 先测 Ping/RDP；查单用户范围、Profile、事件日志；**不动引导** |
| 控制台黑屏但 Ping/RDP 正常 | 显示/Shell 层 | 查 explorer/winlogon 与显卡驱动；在线脚本处理 |
| 新装系统卡 Windows 图标 | 安装期兼容/ISO 问题 | 核对版本兼容与 ISO；换镜像；**勿对空白盘 SFC** |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| 49241 | Windows 无法进系统/黑屏/卡 Logo/蓝屏（总纲） | 按启动阶段判断（引导/驱动/服务/系统文件） | 按先快后慢用 AUtoFix.bat 分阶段修复 |
| 55554 | WindowsPE 离线修复工具 AUtoFix.bat 使用指南 | —（工具说明） | 菜单 `[1]-[9]/[A]-[Q]` 离线修复 |
| 56452 | Guest 在线自动修复脚本 Guest_Online_AutoFix.bat | —（工具说明） | 菜单 `[1]-[6]/[A]/[B]` 在线修复 |
| 42264 | 重启后长时间停在启动状态、无法进入 | 注册表 SYSTEM 文件损坏 | PE 下用 RegBack 的 SYSTEM 覆盖 `System32\config\SYSTEM` |
| 39083 | `Windows failed to start`（Server 2003） | `system32` 目录系统文件损坏/丢失 | PE 修复引导无效后，用同版本正常机替换 `system32` 目录 |
| 38398 | 重启后卡 Windows 徽标 | 系统盘**启动分区标记缺失** | PE 下恢复活动分区标记并重建引导 |
| 39047 | 编辑 C 盘后未快照 + 系统文件损坏 | 系统文件损坏 | 修复 `0xc000000e` 引导/系统文件，先备份再操作 |
| 52840 | 卡「我们无法完成更新 正在撤消更改」 | Windows 更新失败卡住 | PE 用 DISM++ 卸载挂起更新 + 清 Temp；必要时禁用 `wuauserv/TrustedInstaller` |
| 41729 / 18825 / 17432 | 更新期间强制重启/更新后无法进入（C0000034） | 更新挂起未回退 | 安全模式→最近一次正确配置→PE 回退挂起更新 |
| 56346 | 补丁后 `Autochk cannot run due to ... recently installed software package` | 补丁后磁盘一致性检查失败 | 安装镜像/PE 下 `chkdsk /f C:` |
| 17997 | `INACCESSIBLE_BOOT_DEVICE` | 引导/存储驱动相关（无对应服务项） | 核查变更（平台/扩容/更新）与存储驱动链 |
| 37985 | V2V 迁移 VMware 虚拟机 `0x7B` | 残留 vmtools 的 `vmci` 服务致磁盘驱动不兼容 | PE 导入纯净 2003 system 注册表 + `vmci` `Start=4` |
| 46877 | 启动失败 `sfp2v.sys` `0xc000007b`，反复进修复模式 | 残留 P2V 迁移工具驱动启动加载失败 | 进系统后卸载深信服迁移工具，重启恢复 |
| 39298 | 取消 Host CPU 后 `0x000000C4` 无法进入 | CPU 指令集变化致驱动兼容 | 重新勾选 Host CPU（或多次重启触发重检测） |
| 36866 | 迁移 C86 后 `0x0000007E` | Windows 默认不支持海光 CPU | vCPU 型号改 `phenom` 后恢复 |
| 18705 | 卸载 .NET 后 Server 掉到 Core 无 GUI 黑屏 | 卸载 .NET 使 Server 从 Full 掉 Core | 离线 `dism /enable-feature` 恢复 `server-gui-shell`/`servercore-fullserver` |
| 29139 / 30973 | 黑屏、explorer 拉不起 | EDR 隔离 explorer / 搜狗输入法 ime 崩溃 | 恢复隔离区 / 删除 `SogouPY.ime`；校验 Shell/Userinit |
| 35929 | 虚拟机经常卡死触发 HA | 影子系统 `PsVFilt.sys` 卡住大量 IRP | 改名 `PsVFilt.sys` 并禁用对应服务 |
| 17305 / 17236 | 域控重启 `0xc00002e2` | NTDS 数据库损坏/未加载 | `esentutl /g /p` + 移走 `*.log`；必要时 DSRM |
| 12200 | 打印即蓝屏（`win32kfull.sys`） | 补丁 KB5000822 与打印冲突 | 离线 `dism /remove-package` 移除该补丁 |
| 32138 | `0xc000000f` 引导驱动缺失（域控场景） | 目录服务/引导驱动损坏 | 检测告警；域控场景走 DSRM |
| 10778 / 10283 / 10282 / 13887 | 开机蓝屏（`bootsafe64.sys`/360 改 MSR/`rockey.sys`/天擎驱动） | 第三方杀软残留驱动仍被加载 | 扫描 `drivers` 目录批量改名 `.bak`；VDI 环境保留深信服组件 |

## 六、排障步骤（本端）

1. **定段位**：从控制台画面判 PreBoot / Boot Manager / OS Loader / Kernel / 登录 / 显示；**先测 Ping/RDP** 区分「没启动」与「启动了但看不见」。
2. **判单机还是批量**：多台同现象 → 走 01/19 平台与存储，**不逐台修**。
3. **取证据**：控制台原文 + `SrtTrail.txt` + `setupact.log` + `setupapi.dev.log` + Minidump + `pending.xml` + `CBS.log`。
4. **按段处置（先快后慢）**：引导重建（02-05）→ 更新回退（06）→ 0x7B 专项（08/09）→ 第三方驱动隔离（10/11）→ 注册表还原（13）。
5. **重扫描兜底**：SFC（`[D]`）→ ISO+DISM+强制 SFC（`[E]`）→ 有磁盘证据才 CHKDSK（`[C]`）。每步后**开机验证**。
6. **登录/显示层**：Profile/UPM/服务（20）、Shell/explorer（21）、显卡（22）——能进系统时改用在线脚本。
7. **平台配置类**（15）：回退 Host CPU/vCPU 型号/高性能开关，核对兼容列表；**不跑 SFC/DISM**。
8. **以上仍无法定位**：收集 `SrtTrail.txt`、dump、`CBS.log`、`System.evtx`、`System32\config` 交研发。

## 七、本端专有坑

- **「黑屏」不是根因**，先定段位（Ping/RDP 是否通决定是「没启动」还是「显示层」）。
- **0x7B 先取消 fastio/virtio 验证**，不要先用 CHKDSK 当磁盘坏。
- **`BOOTMGR is compressed` 只重建引导无效**，必须先解除 C 盘压缩。
- **退出自动修复页 ≠ 根因已修**，必须读 `SrtTrail.txt`。
- **改分区标记/分区表/UEFI<->SeaBIOS 前必须快照**，转换后验证四项（分区表/ESP/首启设备/bcdboot 产物）。
- **RegBack 为 0KB 时禁止替换**（Win10 1803+ 默认关闭备份）。
- **多台同现象先查平台**，不要逐台跑 Windows 修复。
- **登录/显示层不要动引导**（bootrec/bcdboot 只会把可修系统改成找不到启动项）。
- **平台兼容类（Host CPU、海光 vCPU）用 SFC/DISM 永远修不好**，只能回退平台配置。
