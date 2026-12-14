#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""vdi-win-boot-repair — Windows 客机「装完进不去」候选根因分析器。

候选根因（CAUSES）与 ``references/vdi-win-boot-repair-cause-catalog.md`` 一一对应，
每条给出日志锚点正则。``status=ok`` 时 ``verified`` 表示该候选在日志中出现；
``status=degraded``（``verified=null``）表示对应日志缺失，须按 SKILL.md 工作流
补采集后重跑，**不得**当作已排除。

本 SKILL 只读**已采集**的客机/平台日志与注册表导出、控制台描述，
不调用 `reg`/`bcdedit`/`diskpart`/`chkdsk`/`dism`/`sfc` 等修改性命令。

用法::

    python3 scripts/analyze.py --context <ctx.md> \\
        --terminal-type windows \\
        [--cause-id 01,08|all] [--time 15:30]

    # 只解析日志种类 -> 真实文件路径，不跑候选根因
    python3 scripts/analyze.py --context <ctx.md> --terminal-type windows \\
        --module guest_log --locate
"""

import io
import os
import sys

# Emit UTF-8 regardless of the host's locale (GBK on Chinese Windows). The
# JSON carries Chinese recommendations, so a UTF-8-decoding consumer would
# otherwise fail on the console code page. Mirrors core/icare_callback.py.
if hasattr(sys.stdout, "buffer"):
    sys.stdout = io.TextIOWrapper(
        sys.stdout.buffer, encoding="utf-8", errors="replace")

_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, _HERE)
sys.path.insert(0, os.path.abspath(
    os.path.join(_HERE, os.pardir, os.pardir, "_shared")))

import common  # noqa: E402
import analyzer_runner  # noqa: E402

COMMAND_NAME = 'vdi-win-boot-repair'

# Windows guest, regardless of being a desktop VM or an HCI VM; the platform
# (HCI/VDI) does not change *this* business's evidence model.
SUPPORTED_TERMINALS = (
    'windows',
)

CAUSES = [
    {
        'id': '01',
        'group': '平台段：拉起虚拟机',
        'desc': '平台未成功拉起虚拟机（无任何固件输出 / 多台同时异常）',
        'log_kinds': ('platform_log',),
        'patterns': [
            r'(vm|虚拟机).{0,20}(start|boot|开机|启动).{0,20}(fail|error|失败)',
            r'(qcow2|volume|storage|存储).{0,20}(offline|not ?found|不可用|离线)',
            r'(ha|host|主机|存储).{0,20}(alarm|告警|异常|offline)',
            r'(cannot|failed to).{0,20}(open|access).{0,20}(disk|volume|qcow2|虚拟磁盘)',
        ],
        'recommendation': '**AUtoFix 无法修复此类**（平台根本没拉起）：先查平台任务详情/主机与存储告警/虚拟磁盘是否存在；多台同现象按平台批量问题处理，**不对每台跑 Windows 修复**。',
        'sample': '2026-10-25 00:00:00 hci: vm start fail, storage offline, ha alarm raised',
    },
    {
        'id': '02',
        'group': '阶段一 PreBoot/固件',
        'desc': '引导顺序 / 光驱 ISO 误挂导致固件找不到可引导介质（代码 0003 / No bootable device）',
        'log_kinds': ('guest_log',),
        'patterns': [
            r'(could not read from cdrom|code ?0003)',
            r'(no bootable device|not a bootable disk|reboot and select proper boot device)',
            r'(boot failed|booting from hard disk).{0,20}(fail|无|卡)',
            r'(iso|cdrom|光驱).{0,20}(invalid|不可引导|not bootable|损坏)',
        ],
        'recommendation': '**首选 `AUtoFix.bat` `[6]`（SeaBIOS/MBR）或 `[7]`（UEFI/GPT）重建引导**（平台侧先卸载/后移无效 ISO，确认系统盘为第一启动项）；再核对固件与分区是否匹配。',
        'sample': '2026-10-25 00:01:00 guest: Boot failed: Could not read from CDROM (code 0003), no bootable device',
    },
    {
        'id': '03',
        'group': '阶段一 PreBoot/固件',
        'desc': '固件模式与磁盘分区结构不匹配（SeaBIOS+GPT / UEFI+MBR，卡 Booting from Hard Disk / 黑屏无启动项）',
        'log_kinds': ('guest_log',),
        'patterns': [
            r'(booting from hard ?disk|tianocore|uefi boot manager).{0,40}(stuck|卡|no ?os|未安装)',
            r'(uefi|seabios|legacy).{0,20}(gpt|mbr).{0,20}(mismatch|不匹配|不兼容)',
            r'(efi|esp).{0,20}(missing|not ?found|缺失)',
            r'(mbr2gpt|gptgen|分区表).{0,20}(convert|转换).{0,20}(fail|失败)',
        ],
        'recommendation': '**首选 `AUtoFix.bat`**：结构不匹配才用 `[8]` MBR转GPT 或 `[9]` GPT转MBR（**[9] 不可逆、需人工 DiskGenius，先快照**）；普通不匹配先 `[6]`/`[7]` 修对应引导。**不能只切固件开关**，转换后验证四项：分区表/ESP/首启设备/bcdboot 产物。',
        'sample': '2026-10-25 00:02:00 guest: stuck at Booting from Hard Disk, uefi/gpt mismatch with seabios',
    },
    {
        'id': '04',
        'group': '阶段二 Windows Boot Manager',
        'desc': 'BCD / Bootmgr 丢失或损坏（BOOTMGR is missing|compressed、0xc0000225、Windows failed to start）',
        'log_kinds': ('guest_log',),
        'patterns': [
            r'bootmgr is (missing|compressed)',
            r'(0xc0000225|0xc000000f|0xc000000e)',
            r'(bcd|boot configuration data).{0,20}(missing|corrupt|损坏|error)',
            r'windows failed to start',
        ],
        'recommendation': '**首选 `AUtoFix.bat` `[6]`（MBR）或 `[7]`（UEFI/GPT）**重建引导。**`BOOTMGR is compressed` 需先释放 C 盘空间并取消 Bootmgr/Boot 目录压缩**，只重建引导不解除压缩；仍失败用 `[F]` 还原注册表。',
        'sample': '2026-10-25 00:03:00 guest: BOOTMGR is compressed, Windows failed to start',
    },
    {
        'id': '05',
        'group': '阶段二 Windows Boot Manager',
        'desc': '系统盘活动分区标记 / ESP 丢失（引导分区损坏）',
        'log_kinds': ('guest_log',),
        'patterns': [
            r'(active ?partition|活动分区).{0,20}(missing|未设置|丢失|inactive)',
            r'(esp|efi ?system ?partition).{0,20}(missing|lost|损坏|not ?found)',
            r'(boot|引导).{0,10}partition.{0,20}(damage|corrupt|损坏)',
        ],
        'recommendation': '**先用 DiskGenius 确认活动分区/ESP 标记**，再 `AUtoFix.bat` `[6]`/`[7]` 重建引导校验；**改分区标记前必须快照**。',
        'sample': '2026-10-25 00:04:00 guest: active partition missing, boot partition damaged',
    },
    {
        'id': '06',
        'group': '阶段四 Kernel · 更新事务',
        'desc': '更新事务挂起（C0000034 / 卡「正在配置更新」/ 反复撤销更改）',
        'log_kinds': ('guest_log',),
        'patterns': [
            r'(c0000034|0xc0000034)',
            r'(正在应用更新|applying updates|configuring updates|正在配置).{0,20}(卡|stuck|loop|don\'?t turn off)',
            r'(我们无法完成更新|couldn\'?t complete the updates|undoing changes|正在撤消更改)',
            r'(pending\.xml|reboot\.xml|pendingdeletes|pendingrenames|revertpendingactions)',
        ],
        'recommendation': '**首选 `AUtoFix.bat` `[B]` 修复更新卡死**（删 `pending.xml`→重命名 `SoftwareDistribution`→`revertpendingactions`→禁用 `wuauserv`/`TrustedInstaller`）；无效再 `[D]`/`[E]`。**先快照**。',
        'sample': '2026-10-25 00:05:00 guest: C0000034 applying updates, 我们无法完成更新 正在撤消更改',
    },
    {
        'id': '07',
        'group': '阶段四 Kernel · 更新事务',
        'desc': '补丁后 Autochk 启动检查失败（Autochk cannot run ... recently installed software package）',
        'log_kinds': ('guest_log',),
        'patterns': [
            r'autochk cannot run',
            r'(autochk|chkdsk).{0,30}(error|fail|recently installed)',
            r'(one of your disks needs to be checked|needs to be checked for consistency)',
        ],
        'recommendation': '**首选 `AUtoFix.bat` `[B]`** 回退挂起更新，再用 `[C]` `chkdsk /f` 修复一致性；必要时回退触发该检查的补丁。',
        'sample': '2026-10-25 00:06:00 guest: Autochk cannot run due to an error caused by a recently installed software package',
    },
    {
        'id': '08',
        'group': '阶段四 Kernel · 存储驱动（0x7B 系）',
        'desc': '0x7B / INACCESSIBLE_BOOT_DEVICE —— virtio/fastio 存储驱动缺失或控制集异常',
        'log_kinds': ('guest_log',),
        'patterns': [
            r'(0x0*7b|inaccessible_boot_device)',
            r'(viostor|vioscsi|fastio).{0,30}(missing|not ?found|fail|error|蓝屏)',
            r'(atapi|intelide|isapnp|pciide).{0,30}(start|boot ?start)',
            r'(critical system driver is missing|0xc000007b)',
        ],
        'absent_patterns': [
            r'(memory|内存|ram).{0,15}(0x0*7b|corrupt)',
            r'(raid|阵列|hba|megaraid).{0,15}(0x0*7b|fail)',
        ],
        'recommendation': '**首选 `AUtoFix.bat` `[A]` 一键修复 0x7B**；无效再 `[Q]` 导入纯净 IDE 磁盘链。**先快照**；平台侧可先取消「使用 fastio/virtio 磁盘」开机验证（不蓝屏即驱动路径）。',
        'sample': '2026-10-25 00:07:00 guest: INACCESSIBLE_BOOT_DEVICE, viostor driver missing, 0x7b bsod',
    },
    {
        'id': '09',
        'group': '阶段四 Kernel · 存储驱动（0x7B 系）',
        'desc': '磁盘链/磁盘控制器注册表损坏（缺服务项、Enum 无控制器）',
        'log_kinds': ('guest_log',),
        'patterns': [
            r'(services).{0,40}(missing|no ?such|不存在|not ?found)',
            r'(enum|currentcontrolset\\\\enum).{0,30}(missing|corrupt|权限|permission)',
            r'(disk ?controller|scsi|storport).{0,30}(not ?found|missing|error)',
            # 单条 io error 大量出现在「重试成功」的正常日志里，必须与引导
            # 失败上下文同时出现才算磁盘链坏了（见 require_patterns）。
            r'(io ?error|cannot ?find ?file|the ?system ?cannot ?find ?the ?file)',
        ],
        # 「磁盘链注册表损坏」是启动失败类结论：单一 IO 错误（可能重试成功）
        # 或某个可选服务不存在都不足以成立，必须伴随系统盘/引导加载失败。
        'require_patterns': [
            r'(boot|引导|启动).{0,30}(fail|error|失败|蓝屏|0x0*7b|inaccessible)',
            r'(0x0*7b|inaccessible_boot_device|0xc00000(0e|0f|7b)|bootmgr is missing)',
        ],
        'recommendation': '**首选 `AUtoFix.bat` `[Q]` 导入纯净 IDE 磁盘链注册表**；Enum 空白/权限异常用 `[H]`，再无效用 `[A]`。',
        'sample': '2026-10-25 00:08:00 guest: services AHDRDriver missing, enum disk controller corrupt, boot fail 0x7b inaccessible_boot_device',
    },
    {
        'id': '10',
        'group': '阶段三/四 · 第三方驱动与安全软件',
        'desc': '第三方存储/安全过滤驱动导致启动失败（安全模式能进、卡某个非微软 .sys）',
        'log_kinds': ('guest_log',),
        'patterns': [
            # 驱动名单独出现不足以定罪：psvfilt/sfp2v 等本身是深信服 VDI 的
            # 正常组件，只有在加载失败/导致蓝屏时才成为根因。
            r'(cdpdisk|crcdisk|sysdiag|hrdevmon|hrwfpdrv|psvfilt|rockey|bootsafe64|sbdfun|disksafe|sfp2v|sffilter|tmtdi|klelam|0p_datasec)\.sys.{0,40}(fail|error|蓝屏|block|timeout|corrupt|not ?load|加载失败)',
            r'(安全模式|safe ?mode).{0,40}(ok|normal|能进|正常).{0,40}(正常模式|normal).{0,20}(fail|蓝屏|黑屏)',
            r'(third.?party|第三方).{0,20}(filter ?driver|过滤驱动|security).{0,20}(conflict|冲突|block)',
        ],
        # 深信服 VDI 组件正常加载（无失败语义）应排除本候选，避免把正常
        # 保护驱动误判为冲突源。
        'absent_patterns': [
            r'(psvfilt|vfguard|sfavflt|vdagent|sfp2v)\.sys.{0,20}(loaded ?success|loaded ?normal|加载成功|运行正常)',
        ],
        'recommendation': '**首选 `AUtoFix.bat` `[I]` 黑名单查杀**（安全模式能进而正常模式不行=第三方驱动强线索）；`[I]` 未命中再用 `[J]`，**VDI 环境必须用 `[K]` 保留深信服组件**；误伤用 `[L]` 回退。**不建议一上来全量禁用**。',
        'sample': '2026-10-25 00:09:00 guest: safe mode ok but normal mode 蓝屏, cdpdisk.sys 过滤驱动 conflict',
    },
    {
        'id': '11',
        'group': '阶段三/四 · 第三方驱动与安全软件',
        'desc': '原平台迁移工具/虚拟化组件残留（VMware/Xen/华为优化工具/P2V 工具）随系统启动加载',
        'log_kinds': ('guest_log',),
        'patterns': [
            r'(vmware tools|vmci|vmxnet3|pvscsi|vmhgfs|vm3dmp).{0,30}(残留|left|conflict|蓝屏|0x0*7b|not ?uninstall)',
            r'(xen|citrix|xennet|xenvbd|nadrvist|liteagent).{0,30}(残留|driver|蓝屏|fail)',
            r'(华为|huawei|优化工具).{0,30}(磁盘|disk).{0,20}(无法识别|not ?found|故障)',
            r'(sfp2v|p2v|迁移工具).{0,30}(fail|error|残留|0xc000007b)',
        ],
        'recommendation': '**首选 `AUtoFix.bat` `[P]`→`[1]` 清理 VMware/Citrix VMTools 残留**（安装目录重命名隔离、可恢复）；P2V 工具残留可进系统后直接卸载该工具；必要时叠加 `[I]`。',
        'sample': '2026-10-25 00:10:00 guest: vmware tools 残留 vmci 蓝屏 0x7b, xen xenvbd driver fail',
    },
    {
        'id': '12',
        'group': '阶段五 · 系统文件与注册表',
        'desc': '系统文件损坏/丢失（system32、0xc000000e/0xc000000f、Windows failed to start 且引导修复无效）',
        'log_kinds': ('guest_log',),
        'patterns': [
            r'(windows failed to start).{0,40}(driver|file|0xc0)',
            r'(0xc000000e|0xc000000f|0xc000007b)',
            r'(system32|\\\\windows\\\\system32).{0,40}(missing|corrupt|损坏|not ?found)',
            r'(sfc|dism).{0,30}(repair|restore|损坏)',
        ],
        'recommendation': '**首选 `AUtoFix.bat` `[D]` 纯 SFC**；无效用 `[E]` ISO+DISM+强制 SFC；仍不行用同版本正常机替换 `system32` 目录（先备份）或新建系统盘挂数据盘迁移。**须先排除引导/更新/驱动三条**。',
        'sample': '2026-10-25 00:11:00 guest: Windows failed to start 0xc000000e, system32 file corrupt',
    },
    {
        'id': '13',
        'group': '阶段五 · 系统文件与注册表',
        'desc': 'SYSTEM 注册表 hive 损坏（RegBack 可还原）',
        'log_kinds': ('guest_log',),
        'patterns': [
            r'(system) ?(hive|注册表).{0,30}(corrupt|损坏|load ?fail|无法加载)',
            r'(regback|system\\\\config\\\\regback).{0,30}(system|backup|备份)',
            r'(windows system32 config system).{0,30}(error|fail|corrupt)',
            r'(registry|注册表).{0,20}(file ?system|configuration).{0,20}(missing|corrupt)',
        ],
        'recommendation': '**首选 `AUtoFix.bat` `[F]` 校验 RegBack 后替换 SYSTEM**——**Win10 1803+ 默认关闭备份，RegBack 为 0KB 时必须中止**；优先系统还原点/整机备份。',
        'sample': '2026-10-25 00:12:00 guest: SYSTEM hive corrupt, registry load fail, regback backup available',
    },
    {
        'id': '14',
        'group': '阶段五 · 系统文件与注册表',
        'desc': '更新导致引导损坏（断电/强制重启后无法启动）',
        'log_kinds': ('guest_log',),
        'patterns': [
            r'(power ?fail|断电|强制重启|abnormal ?shutdown).{0,40}(boot|引导|bcd|蓝色|fail)',
            r'(boot|引导).{0,20}(corrupt|损坏).{0,30}(after|during).{0,20}(update|更新)',
            # Kernel-Power / Event 41 在任何非正常掉电都会记录（含正常休眠、
            # 电池耗尽、用户强制断电），单凭它不能断定「更新导致引导损坏」，
            # 必须与更新事务/引导失败同时出现（见 require_patterns）。
            r'(unexpected ?shutdown|event ?id ?41|kernel-power)',
        ],
        # 断电只是诱因，本候选是「更新 *导致引导损坏*」：既要有更新事务痕迹，
        # 又要有引导层失败，缺一不可。
        'require_patterns': [
            r'(update|更新|kb\d+|servicing|pending\.xml|reboot\.xml|configuring updates|正在配置更新)',
            r'(boot|引导|bcd|bootmgr|0xc0000(0e|0f|225|34)|winload).{0,40}(fail|corrupt|损坏|failed|error|missing)',
        ],
        'recommendation': '**首选 `AUtoFix.bat` `[B]` 回退更新事务 + `[6]`/`[7]` 重建引导**（二者常同时命中）；先快照。',
        'sample': '2026-10-25 00:13:00 guest: unexpected shutdown during update, boot corrupt',
    },
    {
        'id': '15',
        'group': '平台配置兼容（贯穿启动全过程）',
        'desc': '根因不在客机：平台配置与兼容性（Host CPU / vCPU 型号 / 高性能开关 / 网卡×核数配比）',
        'log_kinds': ('platform_log',),
        'patterns': [
            r'(host ?cpu|高性能虚拟机).{0,40}(0x0*0*c4|0x0*5d|蓝屏|卡|fail|无法进入)',
            r'(hygon|海光|c86|phenom|core2duo).{0,40}(v?cpu|blue|蓝屏|卡|不支持)',
            r'(unsupported ?processor|不支持的处理器|vt-x|虚拟化).{0,30}(bios|enable|开启)',
            r'(网卡|cpu ?core|核心数).{0,30}(内存|memory).{0,30}(配比|不足|大于)',
        ],
        'recommendation': '**AUtoFix 无法修复此类**（平台兼容问题）：回退近期虚拟硬件变更——重新勾选 Host CPU / 调 vCPU 型号（海光建议 phenom）/ 关闭高性能虚拟机开关，核对平台与 OS 兼容列表。**SFC/DISM 无效**。',
        'sample': '2026-10-25 00:14:00 hci: 取消 host cpu 后 0x000000C4 蓝屏, hygon c86 vcpu phenom 不支持',
    },
    {
        'id': '16',
        'group': '阶段三/四 · 第三方驱动与安全软件',
        'desc': '安全软件拦截补丁/系统文件写入导致启动损坏',
        'log_kinds': ('guest_log',),
        'patterns': [
            r'(杀毒|antivirus|杀软|av|edr|火绒|360|卡巴).{0,40}(拦截|block|quarantine|隔离|误删)',
            r'(explorer\.exe|system32).{0,30}(quarantine|isolated|隔离|deleted|删除)',
            r'(patch|kb\d+).{0,30}(block|intercept|拦截).{0,20}(write|写入|install)',
        ],
        'recommendation': '**首选 `AUtoFix.bat` `[I]`**（IP-guard 场景用 `[P]`→`[3]` 强制清理）；恢复被隔离/误删的系统文件（部分 EDR 只能在管理端还原），补丁/工具目录加白后重装。',
        'sample': '2026-10-25 00:15:00 guest: edr quarantine explorer.exe, 杀软 拦截 patch 写入',
    },
    {
        'id': '17',
        'group': '阶段四 Kernel · 更新事务',
        'desc': '磁盘/文件系统损坏（需 CHKDSK，且必须有证据）',
        'log_kinds': ('guest_log',),
        'patterns': [
            r'(chkdsk|ntfs).{0,30}(bad ?sector|corrupt|损坏|unreadable|error)',
            r'(the ?file ?system|文件系统).{0,20}(is ?ntfs|corrupt|损坏).{0,20}(check|error)',
            r'(disk|磁盘).{0,20}(io ?error|read ?error|坏道|timeout)',
            r'(ntfs ?file ?system|ntfs_error|unexpected_store_exception)',
        ],
        'recommendation': '**首选 `AUtoFix.bat` `[C]` `chkdsk /f /r`**——**仅在有文件系统/磁盘异常证据时**执行，耗时长且修改文件系统，**不得作为 0x7B 的首选**。',
        'sample': '2026-10-25 00:16:00 guest: NTFS_FILE_SYSTEM, chkdsk bad sector detected',
    },
    {
        'id': '18',
        'group': '阶段五 · 系统文件与注册表',
        'desc': '域控 NTDS 数据库损坏（0xc00002e2）',
        'log_kinds': ('guest_log',),
        'patterns': [
            r'(0xc00002e2|c00002e2)',
            r'(ntds\.dit|directory services).{0,30}(corrupt|损坏|fail|unable ?to ?load)',
            r'(esent|jet|active ?directory).{0,30}(error|fail|corrupt)',
        ],
        'recommendation': '**AUtoFix 无专属菜单**：`esentutl /g`（检查）→ `/p`（修复）→ 移走 `NTDS\\*.log` 后重启；必要时 DSRM 还原（需目录服务还原密码，**半自动、需人工确认**）。',
        'sample': '2026-10-25 00:17:00 guest: 0xc00002e2, ntds.dit corrupt, esent error',
    },
    {
        'id': '19',
        'group': '平台段：拉起虚拟机',
        'desc': '存储/备份/压缩类外因导致进不去（磁盘整理、存储使用率、快照链）',
        'log_kinds': ('platform_log',),
        'patterns': [
            r'(磁盘整理|defrag|驱动器优化|optimize).{0,40}(98%|100%|无法进入|卡)',
            r'(存储使用率|storage ?usage|util).{0,20}(9[0-9]%|100%|卡死|黑屏)',
            r'(snapshot|快照链|external ?snapshot).{0,30}(fail|broken|错误)',
            r'(io ?latency|io ?卡死|%util).{0,20}(100|卡)',
        ],
        'recommendation': '**AUtoFix 不适用**（平台/存储外因）：关闭自动磁盘整理计划任务、扩容或迁移存储、修复快照链；**不跑 Windows 系统文件修复**。',
        'sample': '2026-10-25 00:18:00 hci: storage usage 98%, snapshot 快照链 broken, io 卡死',
    },
    {
        'id': '20',
        'group': '阶段五 登录/会话初始化',
        'desc': '登录阶段卡住：Profile / UPM / 服务等待（「请稍候」「欢迎」「正在注销」）',
        'log_kinds': ('guest_log',),
        'patterns': [
            r'(请稍候|please ?wait|欢迎|welcome|applying ?user ?settings).{0,30}(卡|stuck|long|10 ?min)',
            r'(正在注销|logging ?off|正在等待).{0,30}(stuck|卡|wait)',
            r'(user ?profile ?service|upm|profile).{0,30}(fail|error|损坏|加载慢)',
            r'(waiting ?for|等待).{0,30}(remote ?desktop ?services|某服务|service).{0,20}(start|启动)',
        ],
        # 「正在等待某服务启动」一瞬即逝属正常启动过程，只有当它持续/超时/
        # 循环，或明确出现 Profile 服务失败时，才算登录阶段卡住。
        'require_patterns': [
            r'(timeout|timed ?out|超时|hang|stuck|卡住|卡在|failed to ?start|启动失败|retry|循环|loop|10 ?min|minutes)',
            r'(user ?profile ?service|upm|profile).{0,30}(fail|error|损坏|corrupt|加载失败)',
            r'(正在注销|logging ?off).{0,30}(stuck|卡|hang|loop|循环)',
        ],
        'recommendation': '**AUtoFix 无专属菜单**（登录/会话层）：**先测 Ping/RDP/Ctrl+Alt+Del**；判断是否仅单用户（换本地管理员/安全模式）；查 Profile/UPM、事件日志大小、依赖服务。**不是引导问题，不要做 bootrec/bcdboot**。',
        'sample': '2026-10-25 00:19:00 guest: stuck at applying user settings, user profile service fail',
    },
    {
        'id': '21',
        'group': '阶段六 桌面/显示',
        'desc': 'Shell / explorer 异常（登录后黑屏、explorer 拉不起）',
        'log_kinds': ('guest_log',),
        'patterns': [
            r'(explorer\.exe|shell|userinit|winlogon).{0,40}(fail|crash|not ?start|异常|无法拉起)',
            r'(sogou|sogoupy\.ime|输入法|ime).{0,30}(crash|崩溃|block)',
            r'(安全模式|safe ?mode).{0,20}(正常|ok).{0,30}(登录|login|桌面).{0,20}(黑屏|black)',
        ],
        'recommendation': '**AUtoFix 无专属菜单**（Shell 层）：校验离线 `Winlogon\\Shell=explorer.exe`、`Userinit`；删除崩溃的第三方 `.ime`；恢复被 EDR 隔离的 explorer；能进系统时改用 `Guest_Online_AutoFix.bat`。',
        'sample': '2026-10-25 00:20:00 guest: explorer.exe fail to start, sogoupy.ime crash',
    },
    {
        'id': '22',
        'group': '阶段六 桌面/显示',
        'desc': '显示/3D 显卡驱动导致黑屏（能 Ping/RDP，控制台黑屏）',
        'log_kinds': ('guest_log',),
        'patterns': [
            r'(nvidia|amd|3d|vgpu|grid|显卡).{0,40}(driver|驱动).{0,30}(fail|error|不匹配|黑屏)',
            r'(guest has not initialized the display|no ?display|display).{0,20}(fail|black)',
            r'(nvidia-smi|d3d|dxgi).{0,30}(fail|error|not ?found)',
        ],
        'recommendation': '**AUtoFix 不适用**（显示层）：改显卡兼容配置/换装匹配平台的 GPU 驱动（HCI grid 版）；**控制台黑屏但 RDP 正常=显示层，不要动引导**。转 `vdi-vdesk-display-analyzer`。',
        'sample': '2026-10-25 00:21:00 guest: nvidia driver fail, guest has not initialized the display',
    },
    {
        'id': '23',
        'group': '阶段三 PreBoot/固件 · 安装期',
        'desc': '安装阶段卡住（新装系统卡 Windows 图标，非已装系统损坏）',
        'log_kinds': ('platform_log',),
        'patterns': [
            r'(install|安装).{0,40}(stuck|卡|windows ?logo|图标|fail)',
            r'(iso|镜像).{0,30}(uncompatible|incompatible|不兼容|损坏|corrupt)',
            r'(this ?pc ?can\'?t ?run|tpm ?2\.?0|secure ?boot).{0,30}(fail|不满足|无法)',
        ],
        # 任意应用「装失败」与系统装机无关；本候选限定在操作系统安装场景，
        # 必须有 OS 装机/引导镜像上下文与之同时出现。
        'require_patterns': [
            r'(windows (setup|installation)|操作系统安装|装系统|oobe|sysprep|unattend|install\.wim|install\.esd|pe ?安装)',
            r'(iso|镜像|install\.wim|install\.esd).{0,40}(stuck|卡|incompatible|不兼容|corrupt|损坏|fail)',
        ],
        'recommendation': '**AUtoFix 不适用**（安装期）：核对平台与目标 Windows 版本/架构兼容性、ISO 完整性；更换验证过的镜像；必要时调 vCPU 型号/OS 类型。**装不上≠已装系统损坏，不要对空白盘跑 SFC/DISM**。',
        'sample': '2026-10-25 00:22:00 hci: install stuck at windows logo, iso incompatible, tpm 2.0 不满足',
    },
    {
        'id': '24',
        'group': '取证前提',
        'desc': '无法从客机侧取证（日志未开启 / 采集包不含引导与 dump）',
        'log_kinds': ('guest_log',),
        'patterns': [
            r'(no ?log|未开启|日志缺失|not ?collected|debug ?off)',
            r'(minidump|memory\.dmp).{0,20}(missing|not ?found|未生成|disabled)',
            r'(report|日志).{0,20}(debug).{0,20}(off|未开启|disabled)',
        ],
        # 取证缺失本身不是根因，且策略性关闭 verbose/debug 日志属正常配置；
        # 只有「该有日志/转储却没有」且直接导致本次无法分析时才成立。
        'require_patterns': [
            r'(minidump|memory\.dmp|dump|srt_?trail|cbs|采集包).{0,30}(missing|not ?found|未生成|缺失|empty|不存在)',
            r'(no ?log|日志缺失|not ?collected|未采集|未收集)',
            r'(unable to|cannot|无法).{0,30}(analy[sz]|collect|诊断|采集|取证)',
        ],
        'recommendation': '**首选 `AUtoFix.bat` `[O]` 收集并打包虚拟机日志**；同时补采 `setupapi.dev.log`、`Minidump`、`SrtTrail.txt`、`CBS.log`、`System.evtx`、`System32\\config\\{SYSTEM,SOFTWARE}`；必要时先开 dump（`CrashDumpEnabled`）与报表日志再复现。',
        'sample': '2026-10-25 00:23:00 guest: minidump missing, no log collected, debug off',
    },
]

verify_cause = analyzer_runner.verify_cause


def main(argv=None):
    return analyzer_runner.run(
        COMMAND_NAME, CAUSES, SUPPORTED_TERMINALS, common, argv)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
