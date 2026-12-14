# vdi-win-boot-repair 候选根因目录（24 条）

与 `scripts/analyze.py` 的 `CAUSES` **一一对应**：改动任一侧必须同步另一侧，并跑
`test/test_analyze.py`。正则对日志行做**大小写不敏感**匹配；「依赖日志」为本候选取证所需的日志种类
（解析不到即 `degraded`，**不得**当作已排除）。

**分组**：一 = 平台/固件/引导结构；二 = 更新事务；三 = 存储驱动（0x7B 系）；四 = 第三方驱动/安全软件；
五 = 系统文件与注册表；六 = 平台配置兼容；七 = 登录/Shell/显示（**不属引导修复，只做转交与排除**）。

日志种类取值见 `scripts/common.py` 的 `LOG_KINDS`：`guest_log`（客机采集包：`Sfp2v/`、`sfreport/`、
`setupapi`、dump、事件日志文本导出）、`platform_log`（HCI/VDI 平台侧：kvm/qemu、`sfvt_*`、vn-manager、
告警与任务日志）。

---

### 01 平台未成功拉起虚拟机（控制台无任何固件输出 / 多台同时异常）

- 阶段：平台段（Windows 启动前）
- 依赖日志：platform_log
- 适用端：全部支持端
- 日志锚点：
  - `(vm|虚拟机).{0,20}(start|boot|开机|启动).{0,20}(fail|error|失败)`
  - `(qcow2|volume|storage|存储).{0,20}(offline|not ?found|不可用|离线)`
  - `(ha|host|主机|存储).{0,20}(alarm|告警|异常|offline)`
  - `(cannot|failed to).{0,20}(open|access).{0,20}(disk|volume|qcow2|虚拟磁盘)`
- 处置：**AUtoFix 无法修复此类**（平台根本没拉起）：先查平台任务详情/主机与存储告警/虚拟磁盘是否存在；多台同现象按平台批量问题处理，**不对每台跑 Windows 修复**。

### 02 引导顺序 / 光驱 ISO 误挂导致固件找不到可引导介质（代码 0003 / No bootable device）

- 阶段：阶段一 PreBoot/固件
- 依赖日志：guest_log
- 适用端：全部支持端
- 日志锚点：
  - `(could not read from cdrom|code ?0003)`
  - `(no bootable device|not a bootable disk|reboot and select proper boot device)`
  - `(boot failed|booting from hard disk).{0,20}(fail|无|卡)`
  - `(iso|cdrom|光驱).{0,20}(invalid|不可引导|not bootable|损坏)`
- 处置：**首选 `AUtoFix.bat` `[6]`（SeaBIOS/MBR）或 `[7]`（UEFI/GPT）重建引导**（平台侧先卸载/后移无效 ISO，确认系统盘为第一启动项）；再核对固件与分区是否匹配。

### 03 固件模式与磁盘分区结构不匹配（SeaBIOS+GPT / UEFI+MBR，卡 Booting from Hard Disk / 黑屏无启动项）

- 阶段：阶段一 PreBoot/固件
- 依赖日志：guest_log
- 适用端：全部支持端
- 日志锚点：
  - `(booting from hard ?disk|tianocore|uefi boot manager).{0,40}(stuck|卡|no ?os|未安装)`
  - `(uefi|seabios|legacy).{0,20}(gpt|mbr).{0,20}(mismatch|不匹配|不兼容)`
  - `(efi|esp).{0,20}(missing|not ?found|缺失)`
  - `(mbr2gpt|gptgen|分区表).{0,20}(convert|转换).{0,20}(fail|失败)`
- 处置：**首选 `AUtoFix.bat`**：结构不匹配才用 `[8]` MBR转GPT 或 `[9]` GPT转MBR（**[9] 不可逆、需人工 DiskGenius，先快照**）；普通不匹配先 `[6]`/`[7]` 修对应引导。**不能只切固件开关**，转换后验证四项：分区表/ESP/首启设备/bcdboot 产物。

### 04 BCD / Bootmgr 丢失或损坏（BOOTMGR is missing|compressed、0xc0000225、Windows failed to start）

- 阶段：阶段二 Windows Boot Manager
- 依赖日志：guest_log
- 适用端：全部支持端
- 日志锚点：
  - `bootmgr is (missing|compressed)`
  - `(0xc0000225|0xc000000f|0xc000000e)`
  - `(bcd|boot configuration data).{0,20}(missing|corrupt|损坏|error)`
  - `windows failed to start`
- 处置：**首选 `AUtoFix.bat` `[6]`（MBR）或 `[7]`（UEFI/GPT）**重建引导。**`BOOTMGR is compressed` 需先释放 C 盘空间并取消 Bootmgr/Boot 目录压缩**，只重建引导不解除压缩；仍失败用 `[F]` 还原注册表。

### 05 系统盘活动分区标记 / ESP 丢失（引导分区损坏）

- 阶段：阶段二 Windows Boot Manager
- 依赖日志：guest_log
- 适用端：全部支持端
- 日志锚点：
  - `(active ?partition|活动分区).{0,20}(missing|未设置|丢失|inactive)`
  - `(esp|efi ?system ?partition).{0,20}(missing|lost|损坏|not ?found)`
  - `(boot|引导).{0,10}partition.{0,20}(damage|corrupt|损坏)`
- 处置：**先用 DiskGenius 确认活动分区/ESP 标记**，再 `AUtoFix.bat` `[6]`/`[7]` 重建引导校验；**改分区标记前必须快照**。

### 06 更新事务挂起（C0000034 / 卡「正在配置更新」/ 反复撤销更改）

- 阶段：阶段四 Kernel
- 依赖日志：guest_log
- 适用端：全部支持端
- 日志锚点：
  - `(c0000034|0xc0000034)`
  - `(正在应用更新|applying updates|configuring updates|正在配置).{0,20}(卡|stuck|loop|don\'?t turn off)`
  - `(我们无法完成更新|couldn\'?t complete the updates|undoing changes|正在撤消更改)`
  - `(pending\.xml|reboot\.xml|pendingdeletes|pendingrenames|revertpendingactions)`
- 处置：**首选 `AUtoFix.bat` `[B]` 修复更新卡死**（删 `pending.xml`→重命名 `SoftwareDistribution`→`revertpendingactions`→禁用 `wuauserv`/`TrustedInstaller`）；无效再 `[D]`/`[E]`。**先快照**。

### 07 补丁后 Autochk 启动检查失败（Autochk cannot run ... recently installed software package）

- 阶段：阶段四 Kernel
- 依赖日志：guest_log
- 适用端：全部支持端
- 日志锚点：
  - `autochk cannot run`
  - `(autochk|chkdsk).{0,30}(error|fail|recently installed)`
  - `(one of your disks needs to be checked|needs to be checked for consistency)`
- 处置：**首选 `AUtoFix.bat` `[B]`** 回退挂起更新，再用 `[C]` `chkdsk /f` 修复一致性；必要时回退触发该检查的补丁。

### 08 0x7B / INACCESSIBLE_BOOT_DEVICE —— virtio/fastio 存储驱动缺失或控制集异常

- 阶段：阶段四 Kernel
- 依赖日志：guest_log
- 适用端：全部支持端
- 日志锚点：
  - `(0x0*7b|inaccessible_boot_device)`
  - `(viostor|vioscsi|fastio).{0,30}(missing|not ?found|fail|error|蓝屏)`
  - `(atapi|intelide|isapnp|pciide).{0,30}(start|boot ?start)`
  - `(critical system driver is missing|0xc000007b)`
  - 排除：`(memory|内存|ram).{0,15}(0x0*7b|corrupt)`
  - 排除：`(raid|阵列|hba|megaraid).{0,15}(0x0*7b|fail)`
- 排除锚点（命中即本条不成立，转 11/15）：`(memory|内存|ram).{0,15}(0x0*7b|corrupt)|(raid|阵列|hba|megaraid).{0,15}(0x0*7b|fail)`
- 取证特殊性：0x7B 在内核初始化引导存储栈时蓝屏，事件日志服务未启动、dump 无法落盘、客机采集 Agent 跑不起来，**客机上没有当期日志**。一手证据是**控制台画面**（蓝屏码 0x7B / INACCESSIBLE_BOOT_DEVICE），`analyze.py` 会把 context 的问题描述/控制台现象文本作为证据源；引用时须标注「来自控制台描述」。

- 处置：**首选 `AUtoFix.bat` `[A]` 一键修复 0x7B**；无效再 `[Q]` 导入纯净 IDE 磁盘链。**先快照**；平台侧可先取消「使用 fastio/virtio 磁盘」开机验证（不蓝屏即驱动路径）。

### 09 磁盘链/磁盘控制器注册表损坏（缺服务项、Enum 无控制器）

- 阶段：阶段四 Kernel
- 依赖日志：guest_log
- 适用端：全部支持端
- 日志锚点：
  - `(services).{0,40}(missing|no ?such|不存在|not ?found)`
  - `(enum|currentcontrolset\\\\enum).{0,30}(missing|corrupt|权限|permission)`
  - `(disk ?controller|scsi|storport).{0,30}(not ?found|missing|error)`
  - `(io ?error|cannot ?find ?file|the ?system ?cannot ?find ?the ?file)`
  - 同时需命中：`(boot|引导|启动).{0,30}(fail|error|失败|蓝屏|0x0*7b|inaccessible)`
  - 同时需命中：`(0x0*7b|inaccessible_boot_device|0xc00000(0e|0f|7b)|bootmgr is missing)`
- 处置：**首选 `AUtoFix.bat` `[Q]` 导入纯净 IDE 磁盘链注册表**；Enum 空白/权限异常用 `[H]`，再无效用 `[A]`。

### 10 第三方存储/安全过滤驱动导致启动失败（安全模式能进、卡某个非微软 .sys）

- 阶段：阶段三 OS Loader / 阶段四 Kernel
- 依赖日志：guest_log
- 适用端：全部支持端
- 日志锚点：
  - `(cdpdisk|crcdisk|sysdiag|hrdevmon|hrwfpdrv|psvfilt|rockey|bootsafe64|sbdfun|disksafe|sfp2v|sffilter|tmtdi|klelam|0p_datasec)\.sys.{0,40}(fail|error|蓝屏|block|timeout|corrupt|not ?load|加载失败)`
  - `(安全模式|safe ?mode).{0,40}(ok|normal|能进|正常).{0,40}(正常模式|normal).{0,20}(fail|蓝屏|黑屏)`
  - `(third.?party|第三方).{0,20}(filter ?driver|过滤驱动|security).{0,20}(conflict|冲突|block)`
  - 排除：`(psvfilt|vfguard|sfavflt|vdagent|sfp2v)\.sys.{0,20}(loaded ?success|loaded ?normal|加载成功|运行正常)`
- 处置：**首选 `AUtoFix.bat` `[I]` 黑名单查杀**（安全模式能进而正常模式不行=第三方驱动强线索）；`[I]` 未命中再用 `[J]`，**VDI 环境必须用 `[K]` 保留深信服组件**；误伤用 `[L]` 回退。**不建议一上来全量禁用**。

### 11 原平台迁移工具/虚拟化组件残留（VMware/Xen/华为优化工具/P2V 工具）随系统启动加载

- 阶段：阶段三 OS Loader
- 依赖日志：guest_log
- 适用端：全部支持端
- 日志锚点：
  - `(vmware tools|vmci|vmxnet3|pvscsi|vmhgfs|vm3dmp).{0,30}(残留|left|conflict|蓝屏|0x0*7b|not ?uninstall)`
  - `(xen|citrix|xennet|xenvbd|nadrvist|liteagent).{0,30}(残留|driver|蓝屏|fail)`
  - `(华为|huawei|优化工具).{0,30}(磁盘|disk).{0,20}(无法识别|not ?found|故障)`
  - `(sfp2v|p2v|迁移工具).{0,30}(fail|error|残留|0xc000007b)`
- 处置：**首选 `AUtoFix.bat` `[P]`→`[1]` 清理 VMware/Citrix VMTools 残留**（安装目录重命名隔离、可恢复）；P2V 工具残留可进系统后直接卸载该工具；必要时叠加 `[I]`。

### 12 系统文件损坏/丢失（system32、0xc000000e/0xc000000f、Windows failed to start 且引导修复无效）

- 阶段：阶段三 OS Loader
- 依赖日志：guest_log
- 适用端：全部支持端
- 日志锚点：
  - `(windows failed to start).{0,40}(driver|file|0xc0)`
  - `(0xc000000e|0xc000000f|0xc000007b)`
  - `(system32|\\\\windows\\\\system32).{0,40}(missing|corrupt|损坏|not ?found)`
  - `(sfc|dism).{0,30}(repair|restore|损坏)`
- 处置：**首选 `AUtoFix.bat` `[D]` 纯 SFC**；无效用 `[E]` ISO+DISM+强制 SFC；仍不行用同版本正常机替换 `system32` 目录（先备份）或新建系统盘挂数据盘迁移。**须先排除引导/更新/驱动三条**。

### 13 SYSTEM 注册表 hive 损坏（RegBack 可还原）

- 阶段：阶段二/Boot Manager / 阶段四 Kernel
- 依赖日志：guest_log
- 适用端：全部支持端
- 日志锚点：
  - `(system) ?(hive|注册表).{0,30}(corrupt|损坏|load ?fail|无法加载)`
  - `(regback|system\\\\config\\\\regback).{0,30}(system|backup|备份)`
  - `(windows system32 config system).{0,30}(error|fail|corrupt)`
  - `(registry|注册表).{0,20}(file ?system|configuration).{0,20}(missing|corrupt)`
- 处置：**首选 `AUtoFix.bat` `[F]` 校验 RegBack 后替换 SYSTEM**——**Win10 1803+ 默认关闭备份，RegBack 为 0KB 时必须中止**；优先系统还原点/整机备份。

### 14 更新导致引导损坏（断电/强制重启后无法启动）

- 阶段：阶段二/阶段一
- 依赖日志：guest_log
- 适用端：全部支持端
- 日志锚点：
  - `(power ?fail|断电|强制重启|abnormal ?shutdown).{0,40}(boot|引导|bcd|蓝色|fail)`
  - `(boot|引导).{0,20}(corrupt|损坏).{0,30}(after|during).{0,20}(update|更新)`
  - `(unexpected ?shutdown|event ?id ?41|kernel-power)`
  - 同时需命中：`(update|更新|kb\d+|servicing|pending\.xml|reboot\.xml|configuring updates|正在配置更新)`
  - 同时需命中：`(boot|引导|bcd|bootmgr|0xc0000(0e|0f|225|34)|winload).{0,40}(fail|corrupt|损坏|failed|error|missing)`
- 处置：**首选 `AUtoFix.bat` `[B]` 回退更新事务 + `[6]`/`[7]` 重建引导**（二者常同时命中）；先快照。

### 15 根因不在客机：平台配置与兼容性（Host CPU / vCPU 型号 / 高性能开关 / 网卡×核数配比）

- 阶段：平台配置（贯穿启动全过程）
- 依赖日志：platform_log
- 适用端：全部支持端
- 日志锚点：
  - `(host ?cpu|高性能虚拟机).{0,40}(0x0*0*c4|0x0*5d|蓝屏|卡|fail|无法进入)`
  - `(hygon|海光|c86|phenom|core2duo).{0,40}(v?cpu|blue|蓝屏|卡|不支持)`
  - `(unsupported ?processor|不支持的处理器|vt-x|虚拟化).{0,30}(bios|enable|开启)`
  - `(网卡|cpu ?core|核心数).{0,30}(内存|memory).{0,30}(配比|不足|大于)`
- 处置：**AUtoFix 无法修复此类**（平台兼容问题）：回退近期虚拟硬件变更——重新勾选 Host CPU / 调 vCPU 型号（海光建议 phenom）/ 关闭高性能虚拟机开关，核对平台与 OS 兼容列表。**SFC/DISM 无效**。

### 16 安全软件拦截补丁/系统文件写入导致启动损坏

- 阶段：阶段四 Kernel
- 依赖日志：guest_log
- 适用端：全部支持端
- 日志锚点：
  - `(杀毒|antivirus|杀软|av|edr|火绒|360|卡巴).{0,40}(拦截|block|quarantine|隔离|误删)`
  - `(explorer\.exe|system32).{0,30}(quarantine|isolated|隔离|deleted|删除)`
  - `(patch|kb\d+).{0,30}(block|intercept|拦截).{0,20}(write|写入|install)`
- 处置：**首选 `AUtoFix.bat` `[I]`**（IP-guard 场景用 `[P]`→`[3]` 强制清理）；恢复被隔离/误删的系统文件（部分 EDR 只能在管理端还原），补丁/工具目录加白后重装。

### 17 磁盘/文件系统损坏（需 CHKDSK，且必须有证据）

- 阶段：阶段四 Kernel
- 依赖日志：guest_log
- 适用端：全部支持端
- 日志锚点：
  - `(chkdsk|ntfs).{0,30}(bad ?sector|corrupt|损坏|unreadable|error)`
  - `(the ?file ?system|文件系统).{0,20}(is ?ntfs|corrupt|损坏).{0,20}(check|error)`
  - `(disk|磁盘).{0,20}(io ?error|read ?error|坏道|timeout)`
  - `(ntfs ?file ?system|ntfs_error|unexpected_store_exception)`
- 处置：**首选 `AUtoFix.bat` `[C]` `chkdsk /f /r`**——**仅在有文件系统/磁盘异常证据时**执行，耗时长且修改文件系统，**不得作为 0x7B 的首选**。

### 18 域控 NTDS 数据库损坏（0xc00002e2）

- 阶段：阶段四 Kernel
- 依赖日志：guest_log
- 适用端：全部支持端
- 日志锚点：
  - `(0xc00002e2|c00002e2)`
  - `(ntds\.dit|directory services).{0,30}(corrupt|损坏|fail|unable ?to ?load)`
  - `(esent|jet|active ?directory).{0,30}(error|fail|corrupt)`
- 处置：**AUtoFix 无专属菜单**：`esentutl /g`（检查）→ `/p`（修复）→ 移走 `NTDS\*.log` 后重启；必要时 DSRM 还原（需目录服务还原密码，**半自动、需人工确认**）。

### 19 存储/备份/压缩类外因导致进不去（磁盘整理、存储使用率、快照链）

- 阶段：平台段/阶段四
- 依赖日志：platform_log
- 适用端：全部支持端
- 日志锚点：
  - `(磁盘整理|defrag|驱动器优化|optimize).{0,40}(98%|100%|无法进入|卡)`
  - `(存储使用率|storage ?usage|util).{0,20}(9[0-9]%|100%|卡死|黑屏)`
  - `(snapshot|快照链|external ?snapshot).{0,30}(fail|broken|错误)`
  - `(io ?latency|io ?卡死|%util).{0,20}(100|卡)`
- 处置：**AUtoFix 不适用**（平台/存储外因）：关闭自动磁盘整理计划任务、扩容或迁移存储、修复快照链；**不跑 Windows 系统文件修复**。

### 20 登录阶段卡住：Profile / UPM / 服务等待（「请稍候」「欢迎」「正在注销」）

- 阶段：阶段五 登录/会话初始化
- 依赖日志：guest_log
- 适用端：全部支持端
- 日志锚点：
  - `(请稍候|please ?wait|欢迎|welcome|applying ?user ?settings).{0,30}(卡|stuck|long|10 ?min)`
  - `(正在注销|logging ?off|正在等待).{0,30}(stuck|卡|wait)`
  - `(user ?profile ?service|upm|profile).{0,30}(fail|error|损坏|加载慢)`
  - `(waiting ?for|等待).{0,30}(remote ?desktop ?services|某服务|service).{0,20}(start|启动)`
  - 同时需命中：`(timeout|timed ?out|超时|hang|stuck|卡住|卡在|failed to ?start|启动失败|retry|循环|loop|10 ?min|minutes)`
  - 同时需命中：`(user ?profile ?service|upm|profile).{0,30}(fail|error|损坏|corrupt|加载失败)`
  - 同时需命中：`(正在注销|logging ?off).{0,30}(stuck|卡|hang|loop|循环)`
- 处置：**AUtoFix 无专属菜单**（登录/会话层）：**先测 Ping/RDP/Ctrl+Alt+Del**；判断是否仅单用户（换本地管理员/安全模式）；查 Profile/UPM、事件日志大小、依赖服务。**不是引导问题，不要做 bootrec/bcdboot**。

### 21 Shell / explorer 异常（登录后黑屏、explorer 拉不起）

- 阶段：阶段六 桌面/显示
- 依赖日志：guest_log
- 适用端：全部支持端
- 日志锚点：
  - `(explorer\.exe|shell|userinit|winlogon).{0,40}(fail|crash|not ?start|异常|无法拉起)`
  - `(sogou|sogoupy\.ime|输入法|ime).{0,30}(crash|崩溃|block)`
  - `(安全模式|safe ?mode).{0,20}(正常|ok).{0,30}(登录|login|桌面).{0,20}(黑屏|black)`
- 处置：**AUtoFix 无专属菜单**（Shell 层）：校验离线 `Winlogon\Shell=explorer.exe`、`Userinit`；删除崩溃的第三方 `.ime`；恢复被 EDR 隔离的 explorer；能进系统时改用 `Guest_Online_AutoFix.bat`。

### 22 显示/3D 显卡驱动导致黑屏（能 Ping/RDP，控制台黑屏）

- 阶段：阶段六 桌面/显示
- 依赖日志：guest_log
- 适用端：全部支持端
- 日志锚点：
  - `(nvidia|amd|3d|vgpu|grid|显卡).{0,40}(driver|驱动).{0,30}(fail|error|不匹配|黑屏)`
  - `(guest has not initialized the display|no ?display|display).{0,20}(fail|black)`
  - `(nvidia-smi|d3d|dxgi).{0,30}(fail|error|not ?found)`
- 处置：**AUtoFix 不适用**（显示层）：改显卡兼容配置/换装匹配平台的 GPU 驱动（HCI grid 版）；**控制台黑屏但 RDP 正常=显示层，不要动引导**。转 `vdi-vdesk-display-analyzer`。

### 23 安装阶段卡住（新装系统卡 Windows 图标，非已装系统损坏）

- 阶段：阶段三/阶段四（安装流程）
- 依赖日志：platform_log
- 适用端：全部支持端
- 日志锚点：
  - `(install|安装).{0,40}(stuck|卡|windows ?logo|图标|fail)`
  - `(iso|镜像).{0,30}(uncompatible|incompatible|不兼容|损坏|corrupt)`
  - `(this ?pc ?can\'?t ?run|tpm ?2\.?0|secure ?boot).{0,30}(fail|不满足|无法)`
  - 同时需命中：`(windows (setup|installation)|操作系统安装|装系统|oobe|sysprep|unattend|install\.wim|install\.esd|pe ?安装)`
  - 同时需命中：`(iso|镜像|install\.wim|install\.esd).{0,40}(stuck|卡|incompatible|不兼容|corrupt|损坏|fail)`
- 处置：**AUtoFix 不适用**（安装期）：核对平台与目标 Windows 版本/架构兼容性、ISO 完整性；更换验证过的镜像；必要时调 vCPU 型号/OS 类型。**装不上≠已装系统损坏，不要对空白盘跑 SFC/DISM**。

### 24 无法从客机侧取证（日志未开启 / 采集包不含引导与 dump）

- 阶段：取证前提
- 依赖日志：guest_log
- 适用端：全部支持端
- 日志锚点：
  - `(no ?log|未开启|日志缺失|not ?collected|debug ?off)`
  - `(minidump|memory\.dmp).{0,20}(missing|not ?found|未生成|disabled)`
  - `(report|日志).{0,20}(debug).{0,20}(off|未开启|disabled)`
  - 同时需命中：`(minidump|memory\.dmp|dump|srt_?trail|cbs|采集包).{0,30}(missing|not ?found|未生成|缺失|empty|不存在)`
  - 同时需命中：`(no ?log|日志缺失|not ?collected|未采集|未收集)`
  - 同时需命中：`(unable to|cannot|无法).{0,30}(analy[sz]|collect|诊断|采集|取证)`
- 处置：**首选 `AUtoFix.bat` `[O]` 收集并打包虚拟机日志**；同时补采 `setupapi.dev.log`、`Minidump`、`SrtTrail.txt`、`CBS.log`、`System.evtx`、`System32\config\{SYSTEM,SOFTWARE}`；必要时先开 dump（`CrashDumpEnabled`）与报表日志再复现。
  `System32\config\{SYSTEM,SOFTWARE}`；必要时先在客机开启 dump（`CrashDumpEnabled`）与报表日志后再复现。
