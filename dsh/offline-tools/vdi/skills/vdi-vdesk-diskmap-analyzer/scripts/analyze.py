#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""vdi-vdesk-diskmap-analyzer — vdesk-diskmap（§5.10）候选根因分析器。

候选根因（CAUSES）与 ``references/vdesk-diskmap-cause-catalog.md`` 一一对应，
每条给出日志锚点正则。``status=ok`` 时 ``verified`` 表示该候选在日志中出现；
``status=degraded``（``verified=null``）表示对应日志缺失，须按 SKILL.md 工作流
补采集后重跑，**不得**当作已排除。

用法::

    python3 scripts/analyze.py --context <ctx.md> \\
        --terminal-type <windows客户端|android8瘦终端|...> \\
        [--cause-id 01,03|all] [--time 15:30]
"""

import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, _HERE)
sys.path.insert(0, os.path.abspath(
    os.path.join(_HERE, os.pardir, os.pardir, "_shared")))

import common  # noqa: E402
import analyzer_runner  # noqa: E402

COMMAND_NAME = 'vdi-vdesk-diskmap-analyzer'

SUPPORTED_TERMINALS = (
    'windows',
)

CAUSES = [
    {
        'id': '01',
        'group': '阶段三：服务端三层',
        'desc': 'SRAPDiskService 没起（完全无盘）',
        'log_kinds': [
            'rcserver_log',
        ],
        'patterns': [
            'SRAPDiskService.*(not exist|not found|start failed)',
        ],
        'recommendation': '**完全无盘先看 `SRAPDiskService`**：进程/服务没起则整条磁盘映射链路不通。',
        'actions': [
            {
                'step': '1',
                'name': '先定层：是不是「完全看不到盘」',
                'command': '确认现象：虚拟机「我的电脑」里一个映射盘都没有（不是打不开、不是 IO 报错）',
                'expect': '完全无盘=命中本候选；有盘打不开=转 02；能进目录但读写报错=转 03',
            },
            {
                'step': '2',
                'name': '查服务与进程',
                'command': "虚拟机 `sc query SRAPDiskService`；`powershell Get-Process | Where-Object {$_.ProcessName -match 'SRAPDisk'}`",
                'expect': '服务 STOPPED/不存在=根因',
            },
            {
                'step': '3',
                'name': '启动服务',
                'command': '`sc start SRAPDiskService`（并确认启动类型为自动）',
                'expect': '服务 RUNNING',
            },
            {
                'step': '4',
                'name': '注销重登复测',
                'command': '注销后重新登录虚拟桌面，看是否出现映射盘',
                'expect': '出现映射盘=已解决',
            },
        ],
        'sample': '2026-10-22 13:00:01 guest: SRAPDiskService not exist, no disk mapped',
    },
    {
        'id': '02',
        'group': '阶段三：服务端三层',
        'desc': 'SRAPDiskNP 未注册（有盘但打不开）',
        'log_kinds': [
            'rcserver_log',
        ],
        'patterns': [
            'ProviderOrder',
            'SRAPDiskSvr',
        ],
        'recommendation': '**有盘但打不开 = `SRAPDiskNP` 未注册**；`ProviderOrder` 必须含 **`SRAPDiskSvr`**，`SRAPDiskService` 启动会补注册，**但需重启生效**。',
        'actions': [
            {
                'step': '1',
                'name': '定层：有盘但打不开',
                'command': '确认现象：能在「我的电脑」看到映射盘，双击打不开/提示找不到路径',
                'expect': '有盘打不开=命中本候选（NP 层）',
            },
            {
                'step': '2',
                'name': '查 ProviderOrder 是否含 SRAPDiskSvr',
                'command': '`reg query "HKLM\\SYSTEM\\CurrentControlSet\\Control\\NetworkProvider\\Order" /v ProviderOrder`',
                'expect': '不含 `SRAPDiskSvr`=未注册（根因）',
            },
            {
                'step': '3',
                'name': '补注册并重启服务',
                'command': '确认 `SRAPDiskService` 已启动（启动会补注册），然后 `sc stop/start` 或重启服务使注册生效',
                'expect': 'ProviderOrder 含 SRAPDiskSvr',
            },
            {
                'step': '4',
                'name': '重登复测',
                'command': '注销重登后双击映射盘',
                'expect': '可正常打开=已解决',
            },
        ],
        'sample': '2026-10-22 13:00:02 guest: ProviderOrder SRAPDiskSvr missing',
    },
    {
        'id': '03',
        'group': '阶段三：服务端三层',
        'desc': 'SRAPDiskDrv 未加载 / 被杀软拦截（IO 报错）',
        'log_kinds': [
            'rcserver_log',
        ],
        'patterns': [
            'SRAPDiskDrv.*(load|start|open).*(fail|error)',
            'sfvdi_minifilter',
        ],
        'recommendation': '**能进目录但读写失败 = `SRAPDiskDrv` 层**；它是 **minifilter，极易被杀软拦截**，先排查杀软驱动冲突与加载状态。',
        'actions': [
            {
                'step': '1',
                'name': '定层：能进目录但读写失败',
                'command': '确认现象：目录可枚举，读写文件时报错',
                'expect': '能进但读写失败=命中本候选（Drv/minifilter 层）',
            },
            {
                'step': '2',
                'name': '查 minifilter 加载状态',
                'command': '`fltmc filters` 看 `SRAPDiskDrv` 是否在列表中且未 unload；`sc query SRAPDiskDrv`',
                'expect': '未加载/已 detach=驱动层问题；已加载则优先怀疑杀软过滤',
            },
            {
                'step': '3',
                'name': '排查杀软拦截',
                'command': '按 26 把 `SRAPDiskDrv.sys` 加白，或临时退出杀软复测读写',
                'expect': '加白后读写正常=确认拦截',
            },
            {
                'step': '4',
                'name': '处置并重登复测',
                'command': '修复驱动加载或加白后注销重登',
                'expect': '读写正常=已解决',
            },
        ],
        'sample': '2026-10-22 13:00:03 guest: SRAPDiskDrv load failed, sfvdi_minifilter blocked',
    },
    {
        'id': '04',
        'group': '阶段二：通道建立',
        'desc': 'WaitLocalMapDiskFin 超时（挂载未完成）',
        'log_kinds': [
            'client_log',
        ],
        'patterns': [
            'WaitLocalMapDiskFin.*(timeout|failed)',
            'event_disk_map_fin',
        ],
        'recommendation': '**`WaitLocalMapDiskFin` 超时 = 挂载未完成**（不是通道没建）；按 18 项条件校验（驱动版本 / 服务未起 / 会话未连）逐项排除。',
        'actions': [
            {
                'step': '1',
                'name': '确认是「挂载未完成」不是「通道没建」',
                'command': '虚拟机 `grep -i "WaitLocalMapDiskFin" <agent 日志>`',
                'expect': '出现超时=挂载未完成（命中）；完全没有该行也无盘=转 01/05',
            },
            {
                'step': '2',
                'name': '按 18 项条件三类排除',
                'command': '①驱动版本是否匹配（转 17/19）②服务是否已起（转 01）③会话是否已连接（按 vdi-vdesk-connect-analyzer 确认会话正常）',
                'expect': '三类中任一项异常=根因',
            },
            {
                'step': '3',
                'name': '按排除结论修复',
                'command': '修复对应项（升驱动 / 起服务 / 修会话）',
                'expect': '18 项校验可通过',
            },
            {
                'step': '4',
                'name': '重登复测',
                'command': '注销重登看挂载是否完成',
                'expect': '映射盘出现且可打开=已解决',
            },
        ],
        'sample': '2026-10-22 13:00:04 client: WaitLocalMapDiskFin timeout, event_disk_map_fin_ missing',
    },
    {
        'id': '05',
        'group': '阶段一：终端选盘',
        'desc': '终端策略未允许选盘（虚拟机侧正常但无盘）',
        'log_kinds': [
            'client_log',
            'vdc_log',
        ],
        'patterns': [
            'SDX LocalDisk:.*(none|empty)',
        ],
        'recommendation': '**「看不到盘」也可能是终端没选盘**：`SangforCSClient` 按策略选盘，策略不允许的盘不进通道，此时虚拟机侧各层都正常。',
        'actions': [
            {
                'step': '1',
                'name': '确认虚拟机侧各层都正常',
                'command': '确认 Service 在跑、ProviderOrder 正确、Drv 已加载，但依然无盘',
                'expect': '各层正常仍无盘=疑似终端未选盘（命中本候选）',
            },
            {
                'step': '2',
                'name': '查 VDC 磁盘映射策略',
                'command': 'VDC 控制台 -> 策略组 -> 该策略组 -> 磁盘映射，确认是否启用、是否允许映射「本地磁盘/U盘」类',
                'expect': '策略未启用或未允许该盘类型=根因',
            },
            {
                'step': '3',
                'name': '启用策略并确认下发',
                'command': '启用磁盘映射并勾选需要的盘类型，保存后确认策略下发',
                'expect': '策略已允许选盘',
            },
            {
                'step': '4',
                'name': '注销重登复测',
                'command': '注销后重新登录，重新选择映射盘',
                'expect': '虚拟机内出现该盘=已解决',
            },
        ],
        'sample': '2026-10-22 13:00:05 client: SDX LocalDisk: none selected, disk policy deny',
    },
    {
        'id': '06',
        'group': '阶段三：服务端三层',
        'desc': '18 项条件校验任一不过',
        'log_kinds': [
            'rcserver_log',
            'client_log',
        ],
        'patterns': [
            'check.*(fail|failed).*(driver|service|session)',
        ],
        'recommendation': '`SRAPDiskDrv` 挂载前有 **18 项条件校验**（驱动版本不符 / 服务未起 / 会话未连等），**任一不过即不映射**。**具体清单分册未逐条列出**，需按驱动/服务/会话三类排除。',
        'actions': [
            {
                'step': '1',
                'name': '按三类逐项排除',
                'command': '①驱动版本：`sc query SRAPDiskDrv` 与版本矩阵比对；②服务：`sc query SRAPDiskService`；③会话：确认本次会话已连上',
                'expect': '找到不过的那一类（命中）',
            },
            {
                'step': '2',
                'name': '记录不过的项',
                'command': '把不过的项、对应版本号、日志时间点记下作为证据',
                'expect': '证据完整',
            },
            {
                'step': '3',
                'name': '修复不过的项',
                'command': '驱动版本不符→升级驱动；服务未起→启动；会话未连→先修连接',
                'expect': '三类全部通过',
            },
            {
                'step': '4',
                'name': '重登复测',
                'command': '注销重登看是否映射',
                'expect': '映射盘出现=已解决',
            },
        ],
        'sample': '2026-10-22 13:00:06 guest: 18 condition check fail, driver version mismatch',
    },
    {
        'id': '07',
        'group': '阶段四：IO 回传',
        'desc': 'IOCTL_MRX_NETDISK_* 调用失败',
        'log_kinds': [
            'rcserver_log',
        ],
        'patterns': [
            'IOCTL_MRX_NETDISK_.*(fail|error)|MRX_NETDISK_PERM',
            'DeviceIoControl.*(fail|error)',
        ],
        'recommendation': 'IO 回传经 **`IOCTL_MRX_NETDISK_*` 控制码族**（ADDCONN/GETCONN/DELCONN/START/STOP 等，定义在 DiskDrvComm.h）；失败说明 `SRAPDiskDrv` 与终端侧的 IO 链路断了，先排除杀软与驱动加载。注意 `MRX_NETDISK_PERM_*` 是权限枚举不是控制码。',
        'actions': [
            {
                'step': '1',
                'name': '查 IOCTL_MRX_NETDISK_* 失败锚点',
                'command': '虚拟机 `grep -iE "IOCTL_MRX_NETDISK_|MRX_NETDISK_PERM|DeviceIoControl.*failed" <agent 日志>`',
                'expect': '命中 IOCTL 失败=Drv 与终端 IO 链路断（本候选）',
            },
            {
                'step': '2',
                'name': '先排除杀软与驱动加载',
                'command': '按 26 加白 `SRAPDiskDrv.sys`；`fltmc filters` 确认驱动已加载（转 03/17）',
                'expect': '驱动已加载且已加白',
            },
            {
                'step': '3',
                'name': '复测 IO',
                'command': '重登后对映射盘做一次读写',
                'expect': '读写成功=已解决',
            },
            {
                'step': '4',
                'name': '仍失败转研发',
                'command': '驱动与杀软都正常仍报 IOCTL 失败，带日志转研发',
                'expect': '研发确认',
            },
        ],
        'sample': '2026-10-22 13:00:07 guest: IOCTL_MRX_NETDISK_ADDCONN fail',
    },
    {
        'id': '08',
        'group': '误判与相邻业务',
        'desc': '用 USB 白名单解决 U 盘映射（应走磁盘重定向）',
        'log_kinds': [
            'client_log',
            'vdc_log',
        ],
        'patterns': [
            'usb.*(whitelist)',
        ],
        'recommendation': '**标准存储设备（U 盘）应优先用磁盘重定向，而不是 USB 白名单**；「U 盘不映射」的正确处置是**配置磁盘重定向策略**。',
        'actions': [
            {
                'step': '1',
                'name': '先确认是否把 U 盘映射当成了唯一的文件互传方式',
                'command': '确认用户诉求是「虚拟机内要用 U 盘文件」',
                'expect': '是=走磁盘重定向更稳（命中本候选）',
            },
            {
                'step': '2',
                'name': '优先用磁盘重定向',
                'command': 'VDC 策略启用磁盘映射，让用户直接映射本地磁盘（含 U 盘所在盘符）',
                'expect': '本地磁盘出现在虚拟机内',
            },
            {
                'step': '3',
                'name': 'USB 白名单仅作补充',
                'command': '**USB 白名单是设备级映射，标准存储设备应优先磁盘重定向**；确有设备级需求（加密狗等）再配白名单（参见 vdi-vdesk-usbredir-analyzer）',
                'expect': '主流存储走磁盘重定向，特殊设备走 USB',
            },
            {
                'step': '4',
                'name': '复测',
                'command': '虚拟机内访问 U 盘文件',
                'expect': '文件可读写=已解决',
            },
        ],
        'sample': '2026-10-22 13:00:08 guest: usb device in whitelist, use disk map policy instead',
    },
    {
        'id': '09',
        'group': '误判与相邻业务',
        'desc': '把三层现象混为一套排查（无盘/打不开/IO 报错）',
        'log_kinds': [
            'rcserver_log',
        ],
        'patterns': [
            'no disk',
            'disk.*(not open|open failed)',
            '完全无盘',
        ],
        'recommendation': '**三层现象各对应一层**：Service 没起 → 无盘；NP 未注册 → 有盘打不开；Drv 未加载 → IO 报错。**先按用户描述的现象定层**。',
        'actions': [
            {
                'step': '1',
                'name': '先按现象定层（关键第一步）',
                'command': '问清：完全看不到盘 / 有盘打不开 / 能进目录但读写报错',
                'expect': '无盘→01；打不开→02；IO 报错→03/07',
            },
            {
                'step': '2',
                'name': '只按对应层取证',
                'command': '按定层结果只取该层的证据（服务/ProviderOrder/minifilter），不要三层混查',
                'expect': '证据集中在正确层',
            },
            {
                'step': '3',
                'name': '进入该层流程',
                'command': '按定层结果执行 01 / 02 / 03 的完整流程',
                'expect': '定位到该层根因',
            },
            {
                'step': '4',
                'name': '处置并复测',
                'command': '按该层结论修复后注销重登',
                'expect': '映射盘可正常使用=已解决',
            },
        ],
        'sample': '2026-10-22 13:00:09 guest: disk not open, no disk in explorer',
    },
    {
        'id': '10',
        'group': '误判与相邻业务',
        'desc': '在非 windows 端查磁盘映射（本端无该能力）',
        'log_kinds': [
            'client_log',
        ],
        'patterns': [
            '(mac|linux|android|debian).*SRAPDisk',
        ],
        'recommendation': '**磁盘映射仅 windows**；其它端**没有 `SRAPDiskService`/`SRAPDiskNP`/`SRAPDiskDrv`**，是能力缺失不是故障。其它端需文件互传时用 USB 映射（§5.6）。',
        'actions': [
            {
                'step': '1',
                'name': '确认终端平台',
                'command': '确认当前分析的终端是 mac/linux/debian/android/iphone 等非 windows',
                'expect': '非 windows=本候选适用（命中）',
            },
            {
                'step': '2',
                'name': '**停止查 SRAPDisk 三层**',
                'command': '非 windows 端没有 `SRAPDiskService`/`SRAPDiskNP`/`SRAPDiskDrv`，查不到是正常的',
                'expect': '确认不再按三层排查',
            },
            {
                'step': '3',
                'name': '改用该端支持的文件互传',
                'command': '非 windows 端用 USB 映射（U 盘/存储设备）实现文件互传',
                'expect': '文件可互传',
            },
            {
                'step': '4',
                'name': '向用户说明能力边界',
                'command': '说明磁盘映射仅 windows 支持',
                'expect': '用户理解',
            },
        ],
        'sample': '2026-10-22 13:00:10 note: mac linux android debian SRAPDisk not supported, 本端无此能力',
    },
    {
        'id': '11',
        'group': 'Phase 1 客户端策略',
        'desc': 'diskmapconf=2 策略禁用磁盘映射',
        'log_kinds': [
            'rvlsession_log',
            'client_log',
        ],
        'match': 'presence',
        'patterns': [
            'diskmapconf\\s*[=:]\\s*2\\b',
            'diskmapconf=2',
        ],
        'recommendation': '在 VDC 策略组中开启磁盘映射功能（diskmapconf 设为 1 或 3）',
        'actions': [
            {
                'step': '1',
                'name': '查策略值',
                'command': 'VDC 控制台 -> 策略组 -> 磁盘映射，确认 diskmapconf 值',
                'expect': '值为 2=磁盘映射禁用（命中）',
            },
            {
                'step': '2',
                'name': '改为启用',
                'command': '把 diskmapconf 改为 1（只读）或 3（读写）',
                'expect': '策略已启用',
            },
            {
                'step': '3',
                'name': '确认下发并重登',
                'command': '保存策略后注销重新登录',
                'expect': '出现映射盘=已解决',
            },
        ],
        'sample': '2026-10-22 19:00:01 [SRAPDisk] diskmapconf=2',
    },
    {
        'id': '12',
        'group': 'Phase 1 客户端策略',
        'desc': 'VDC 未下发 diskmapconf 策略（日志无 diskmapconf）',
        'log_kinds': [
            'rvlsession_log',
            'client_log',
        ],
        'match': 'absence',
        'patterns': [
            'no diskmapconf',
            'without diskmapconf',
        ],
        'recommendation': '检查 VDC 策略组是否配置磁盘映射策略并关联到用户/角色。**本条是「缺失型」判据**：日志里没有 diskmapconf 相关内容即为命中，因此**不存在可展示的样本行**。',
        'actions': [
            {
                'step': '1',
                'name': '**本条是缺失型判据**',
                'command': '虚拟机日志 `grep -i diskmapconf <agent 日志>`',
                'expect': '完全没有 diskmapconf 相关内容=策略未下发（命中）',
            },
            {
                'step': '2',
                'name': '到 VDC 确认策略配置与关联',
                'command': '确认策略组中配置了磁盘映射策略，并已关联到当前用户/角色',
                'expect': '找到缺失的配置或关联=根因',
            },
            {
                'step': '3',
                'name': '补配置并关联',
                'command': '补上磁盘映射策略并关联用户/角色，保存下发',
                'expect': '策略已下发',
            },
            {
                'step': '4',
                'name': '重登复测',
                'command': '注销重登后日志应出现 diskmapconf，虚拟机内出现映射盘',
                'expect': '映射盘出现=已解决',
            },
        ],
    },
    {
        'id': '13',
        'group': 'Phase 1 客户端策略',
        'desc': 'diskmapconf=1 只读权限导致写操作失败',
        'log_kinds': [
            'rvlsession_log',
            'client_log',
        ],
        'match': 'presence',
        'patterns': [
            'diskmapconf\\s*[=:]\\s*1\\b',
            'diskmapconf=1',
        ],
        'recommendation': '若用户需写操作，在 VDC 策略中将磁盘映射权限改为读写（diskmapconf=3）',
        'actions': [
            {
                'step': '1',
                'name': '确认写操作失败但读正常',
                'command': '确认现象：能打开映射盘并读取，写入/新建时报错',
                'expect': '读正常写失败=只读权限（命中）',
            },
            {
                'step': '2',
                'name': '查 diskmapconf 值',
                'command': 'VDC 策略组确认 diskmapconf 是否为 1（只读）',
                'expect': '值为 1=根因',
            },
            {
                'step': '3',
                'name': '改为读写',
                'command': '把 diskmapconf 改为 3（读写）',
                'expect': '策略已改',
            },
            {
                'step': '4',
                'name': '重登复测',
                'command': '注销重登后写入测试',
                'expect': '可写入=已解决；确认用户确实需要写权限再改',
            },
        ],
        'sample': '2026-10-22 19:00:03 [SRAPDisk] diskmapconf=1',
    },
    {
        'id': '14',
        'group': 'Phase 2 动态通道',
        'desc': '动态通道 sfssl_disk 初始化失败',
        'log_kinds': [
            'dvchost_log',
            'rcserver_log',
        ],
        'match': 'presence',
        'patterns': [
            'start dynamic channel failed',
            '\\[SRAPDisk\\]',
        ],
        'recommendation': '检查 RDP 会话状态和虚拟化通道 sfssl_disk 是否正常注册',
        'actions': [
            {
                'step': '1',
                'name': '查动态通道初始化失败锚点',
                'command': '虚拟机 `grep -iE "sfssl_disk|dyn.*channel.*init.*fail" <agent 日志>`',
                'expect': '命中 sfssl_disk 初始化失败=本候选',
            },
            {
                'step': '2',
                'name': '确认 RDP 会话状态',
                'command': '确认本次 RDP 会话已建立且未断开（按 vdi-vdesk-connect-analyzer 判定）',
                'expect': '会话异常=根因',
            },
            {
                'step': '3',
                'name': '确认通道注册',
                'command': '确认 `sfssl_disk` 动态通道已在会话内注册',
                'expect': '通道已注册',
            },
            {
                'step': '4',
                'name': '重新建立会话复测',
                'command': '断开重连会话后再看映射盘',
                'expect': '映射盘出现=已解决',
            },
        ],
        'sample': '2026-10-22 19:00:04 [SRAPDisk] start dynamic channel failed',
    },
    {
        'id': '15',
        'group': 'Phase 2 动态通道',
        'desc': '动态通道写入失败 errcode=23（CRC/通道断开）',
        'log_kinds': [
            'dvchost_log',
            'rcserver_log',
        ],
        'match': 'presence',
        'patterns': [
            'write disk dynamic channel failed, errcode = \\d+',
        ],
        'recommendation': '检查动态通道连接状态，确认 RDP 会话未断开；排查网络丢包',
        'actions': [
            {
                'step': '1',
                'name': '查写入失败锚点',
                'command': '虚拟机 `grep -iE "dyn.*channel.*write.*fail.*err.*23|errcode=23" <agent 日志>`',
                'expect': '命中 errcode=23=通道写失败（CRC/断开，本候选）',
            },
            {
                'step': '2',
                'name': '确认会话是否断开',
                'command': '确认 RDP 会话未断开；查同期是否有断连记录',
                'expect': '会话断连=根因',
            },
            {
                'step': '3',
                'name': '排查网络丢包',
                'command': '在终端与虚拟机两侧抓包或看链路质量（丢包/重传）',
                'expect': '发现丢包/链路劣化=根因',
            },
            {
                'step': '4',
                'name': '恢复链路复测',
                'command': '改善网络后重登，做一次大文件拷贝验证',
                'expect': '写入正常=已解决',
            },
        ],
        'sample': '2026-10-22 19:00:05 write disk dynamic channel failed, errcode = 23',
    },
    {
        'id': '16',
        'group': 'Phase 2 动态通道',
        'desc': '动态通道读取失败 errcode=64（通道断开）',
        'log_kinds': [
            'dvchost_log',
            'rcserver_log',
        ],
        'match': 'presence',
        'patterns': [
            'read disk dynamic channel failed, errcode = \\d+',
        ],
        'recommendation': '检查动态通道是否被服务端关闭；与 PostMessage 1816 级联相关时参见 cause 13',
        'actions': [
            {
                'step': '1',
                'name': '查读取失败锚点',
                'command': '虚拟机 `grep -iE "dyn.*channel.*read.*fail.*err.*64|errcode=64" <agent 日志>`',
                'expect': '命中 errcode=64=通道被对端关闭（本候选）',
            },
            {
                'step': '2',
                'name': '查是否伴随 PostMessage 1816',
                'command': '`grep -i "1816" <agent 日志>`',
                'expect': '伴随 1816=级联，转 23',
            },
            {
                'step': '3',
                'name': '确认服务端是否关闭通道',
                'command': '确认服务端（虚拟机侧）是否主动关闭通道（重启/注销/异常）',
                'expect': '服务端主动关闭=根因',
            },
            {
                'step': '4',
                'name': '修复后重登复测',
                'command': '排除服务端异常后重登复测',
                'expect': '读取正常=已解决',
            },
        ],
        'sample': '2026-10-22 19:00:06 read disk dynamic channel failed, errcode = 64',
    },
    {
        'id': '17',
        'group': 'Phase 3 驱动初始化',
        'desc': 'SRAPDiskDrv 驱动未加载（open disk driver failed）',
        'log_kinds': [
            'dvchost_log',
            'rcserver_log',
            'system_log',
        ],
        'match': 'presence',
        'patterns': [
            'open disk driver\\(\\S+\\) failed, errcode = \\d+',
        ],
        'recommendation': '检查 SRAPDiskDrv 服务状态（sc query SRAPDiskDrv）；确认驱动文件未损坏；排查安全软件拦截',
        'actions': [
            {
                'step': '1',
                'name': '查驱动加载失败锚点',
                'command': '虚拟机 `grep -iE "open disk driver failed|SRAPDiskDrv.*fail" <agent 日志>`；`sc query SRAPDiskDrv`',
                'expect': '驱动未加载=命中本候选',
            },
            {
                'step': '2',
                'name': '确认驱动文件与签名',
                'command': '确认安装目录下 `SRAPDiskDrv.sys` 存在、未损坏、签名有效',
                'expect': '文件缺失/损坏=根因',
            },
            {
                'step': '3',
                'name': '修驱动或加白',
                'command': '修复/重装驱动；若被杀软拦截则加白（转 26）',
                'expect': '驱动可加载',
            },
            {
                'step': '4',
                'name': '重登复测',
                'command': '启动驱动后注销重登',
                'expect': '映射盘可读写=已解决',
            },
        ],
        'sample': '2026-10-22 19:00:07 open disk driver(SRAPDiskDrv) failed, errcode = 2',
    },
    {
        'id': '18',
        'group': 'Phase 3 驱动初始化',
        'desc': 'IOCTL_MRX_NETDISK_START 启动驱动失败',
        'log_kinds': [
            'dvchost_log',
            'rcserver_log',
            'system_log',
        ],
        'match': 'presence',
        'patterns': [
            'start srap virtual disk driver failed',
        ],
        'recommendation': '检查驱动 RDBSS 状态机和 DACL 设置；查看 DebugView 转储中 MRxState 是否为 MRX_NETDISK_STARTED',
        'actions': [
            {
                'step': '1',
                'name': '查 START 失败锚点',
                'command': '虚拟机 `grep -iE "IOCTL_MRX_NETDISK_START|MRxState" <agent 日志>`',
                'expect': '命中 START 失败=本候选',
            },
            {
                'step': '2',
                'name': '看 DebugView 里 MRxState',
                'command': '用 DebugView 抓驱动调试输出，确认 `MRxState` 是否为 `MRX_NETDISK_STARTED`',
                'expect': '不是 STARTED=驱动状态机未完成启动（根因）',
            },
            {
                'step': '3',
                'name': '查 RDBSS 状态机与 DACL',
                'command': '确认 RDBSS 正常工作；确认驱动设备对象 DACL 允许受限用户访问（转 24）',
                'expect': 'RDBSS/DACL 异常=根因',
            },
            {
                'step': '4',
                'name': '修复后重登复测',
                'command': '修 DACL 或重启驱动后复测',
                'expect': 'MRxState 为 STARTED、映射盘可用=已解决',
            },
        ],
        'sample': '2026-10-22 19:00:08 start srap virtual disk driver failed',
    },
    {
        'id': '19',
        'group': 'Phase 3 驱动初始化',
        'desc': '驱动 RDBSS 注册失败（RxRegisterMinirdr failed）',
        'log_kinds': [
            'system_log',
            'dvchost_log',
            'rcserver_log',
        ],
        'match': 'presence',
        'patterns': [
            'RxRegisterMinirdr',
            'RxDriverEntry',
        ],
        'recommendation': '检查 RDBSS 子系统完整性；确认驱动版本与 Windows 版本匹配；排查符号链接冲突',
        'actions': [
            {
                'step': '1',
                'name': '查 RxRegisterMinirdr 失败',
                'command': '虚拟机 `grep -i "RxRegisterMinirdr" <agent 日志>`；DebugView 看注册阶段',
                'expect': '命中 failed=驱动向 RDBSS 注册失败（命中）',
            },
            {
                'step': '2',
                'name': '确认 RDBSS 子系统完整性',
                'command': '`sc query rdbss`；确认系统 rdbss 正常',
                'expect': 'rdbss 异常=根因',
            },
            {
                'step': '3',
                'name': '确认驱动版本与系统匹配',
                'command': '核对驱动版本与当前 Windows 版本兼容性',
                'expect': '不匹配=根因',
            },
            {
                'step': '4',
                'name': '修复后重登复测',
                'command': '换兼容驱动或修复 RDBSS 后重启虚拟机复测',
                'expect': '驱动注册成功=已解决',
            },
        ],
        'sample': '2026-10-22 19:00:09 SRAPDiskDrv DriverEntry RxRegisterMinirdr failed',
    },
    {
        'id': '20',
        'group': 'Phase 4 磁盘挂载',
        'desc': 'AddSingleFolderMap net use 失败',
        'log_kinds': [
            'dvchost_log',
            'rcserver_log',
        ],
        'match': 'presence',
        'patterns': [
            'AddSingleFolderMap',
            'add disk connect failed, errcode = \\d+',
            'DefineDosDeviceA lpName \\S+ lpszMapFolder \\S+',
        ],
        'recommendation': '检查 net use 是否被组策略禁止；排查盘符冲突和 NP 组件注册（ProviderOrder）',
        'actions': [
            {
                'step': '1',
                'name': '查 net use 失败锚点',
                'command': '虚拟机 `grep -iE "AddSingleFolderMap|net use" <agent 日志>`',
                'expect': '命中 net use 失败=本候选',
            },
            {
                'step': '2',
                'name': '确认组策略是否禁用 net use',
                'command': '`gpresult /h` 或查「网络」相关组策略是否禁用映射网络驱动器',
                'expect': '被组策略禁用=根因',
            },
            {
                'step': '3',
                'name': '排查盘符冲突与 NP 注册',
                'command': '确认目标盘符未被占用；确认 ProviderOrder 含 SRAPDiskSvr（转 02/25）',
                'expect': '盘符冲突/PROVIDER 缺失=根因',
            },
            {
                'step': '4',
                'name': '处置后重登复测',
                'command': '修正组策略/盘符/注册后注销重登',
                'expect': '文件夹映射成功=已解决',
            },
        ],
        'sample': '2026-10-22 19:00:10 AddSingleFolderMap DefineDosDeviceA lpName Z: lpszMapFolder share-user  5',
    },
    {
        'id': '21',
        'group': 'Phase 4 磁盘挂载',
        'desc': 'ZwCreateFile failed 0xC00000CC（网络路径不存在）',
        'log_kinds': [
            'system_log',
            'dvchost_log',
            'rcserver_log',
        ],
        'match': 'presence',
        'patterns': [
            '0xC00000CC',
            'open net disk failed, err code = \\d+',
        ],
        'recommendation': '检查 ProviderOrder 和 HwOrder 注册表是否包含 SRAPDiskSvr；排查驱动启动顺序',
        'actions': [
            {
                'step': '1',
                'name': '查 0xC00000CC 锚点',
                'command': '虚拟机 `grep -iE "ZwCreateFile.*C00000CC|STATUS_BAD_NETWORK_PATH" <agent 日志>`',
                'expect': '命中=网络路径不存在（本候选）',
            },
            {
                'step': '2',
                'name': '查 ProviderOrder 与 HwOrder',
                'command': '`reg query "HKLM\\SYSTEM\\CurrentControlSet\\Control\\NetworkProvider\\Order"`，确认两处都含 `SRAPDiskSvr`',
                'expect': '缺失 SRAPDiskSvr=根因（转 25）',
            },
            {
                'step': '3',
                'name': '补注册并重启',
                'command': '按 25 补注册后重启服务/虚拟机',
                'expect': '两处均含 SRAPDiskSvr',
            },
            {
                'step': '4',
                'name': '重登复测',
                'command': '注销重登后访问映射盘',
                'expect': '访问正常=已解决',
            },
        ],
        'sample': '2026-10-22 19:00:11 open net disk failed, err code = 53',
    },
    {
        'id': '22',
        'group': 'Phase 4 磁盘挂载',
        'desc': 'ZwCreateFile failed 0xC0000034（对象名未找到）',
        'log_kinds': [
            'system_log',
            'dvchost_log',
            'rcserver_log',
        ],
        'match': 'presence',
        'patterns': [
            '0xC0000034',
            'add disk connect failed, errcode = \\d+',
        ],
        'recommendation': '确认驱动 DriverEntry 成功创建设备对象 \\Device\\RVLNetDiskMiniRdr；排查驱动是否被卸载后未重新加载',
        'actions': [
            {
                'step': '1',
                'name': '查 0xC0000034 锚点',
                'command': '虚拟机 `grep -iE "ZwCreateFile.*C0000034|STATUS_OBJECT_NAME_NOT_FOUND" <agent 日志>`',
                'expect': '命中=对象名未找到（本候选）',
            },
            {
                'step': '2',
                'name': '确认设备对象是否创建',
                'command': '用 WinObj 确认 `\\Device\\RVLNetDiskMiniRdr` 存在',
                'expect': '不存在=DriverEntry 未成功创建（根因）',
            },
            {
                'step': '3',
                'name': '重载驱动',
                'command': '重启驱动或重启虚拟机，让 DriverEntry 重新执行',
                'expect': '设备对象存在',
            },
            {
                'step': '4',
                'name': '重登复测',
                'command': '注销重登后访问映射盘',
                'expect': '访问正常=已解决',
            },
        ],
        'sample': '2026-10-22 19:00:12 add disk connect failed, errcode = 2',
    },
    {
        'id': '23',
        'group': '运行时级联',
        'desc': 'PostMessage 1816 配额不足 → DiskProxy 停止 → errcode 64 级联 ⚠️ 最典型',
        'log_kinds': [
            'dvchost_log',
            'rcserver_log',
            'system_log',
        ],
        'match': 'presence',
        'patterns': [
            'post message to main worker failed, errcode = \\d+',
            'read disk dynamic channel failed, errcode = \\d+',
        ],
        'recommendation': '检查主工作线程是否有长时间阻塞操作（WNetAddConnection2A）；排查重复会话断连/重连导致的消息堆积；升级版本或联系开发排查竞态条件',
        'actions': [
            {
                'step': '1',
                'name': '查 PostMessage 1816 与 DiskProxy 停止',
                'command': '虚拟机 `grep -iE "1816|DiskProxy.*stop" <agent 日志>`',
                'expect': '配额不足导致 DiskProxy 停止=命中本候选',
            },
            {
                'step': '2',
                'name': '查是否有长阻塞操作',
                'command': '检查主工作线程是否有长阻塞（如 `WNetAddConnection2A` 卡住）',
                'expect': '发现长阻塞=根因',
            },
            {
                'step': '3',
                'name': '查重复断连重连',
                'command': '确认是否反复断连/重连导致消息堆积',
                'expect': '重复断连=诱因',
            },
            {
                'step': '4',
                'name': '规避或升级',
                'command': '避免频繁断连；清理挂起的连接后重登；仍未解决则升级版本/联系研发',
                'expect': '映射恢复=已解决',
            },
        ],
        'sample': '2026-10-22 19:00:13 post message to main worker failed, errcode = 1816',
    },
    {
        'id': '24',
        'group': '运行时环境',
        'desc': '错误码 5 访问拒绝（DACL/权限/安全软件）',
        'log_kinds': [
            'dvchost_log',
            'rcserver_log',
            'system_log',
        ],
        'match': 'presence',
        'patterns': [
            'add disk connect failed, errcode = \\d+',
            'read disk proxy failed, errcode = \\d+',
        ],
        'recommendation': '检查驱动设备 DACL 是否允许受限用户访问；确认用户权限；排查第三方安全软件拦截',
        'actions': [
            {
                'step': '1',
                'name': '查错误码 5 锚点',
                'command': '虚拟机 `grep -iE "error.*(code )?5\\b|access.*denied" <agent 日志>`',
                'expect': '命中错误码 5=访问拒绝（本候选）',
            },
            {
                'step': '2',
                'name': '确认设备 DACL 是否允许受限用户',
                'command': '用 `accesschk`/安全选项卡查驱动设备对象 DACL 是否包含受限用户',
                'expect': 'DACL 不允许=根因',
            },
            {
                'step': '3',
                'name': '排除第三方安全软件',
                'command': '临时退出杀软/桌管复测（转 26）',
                'expect': '退出后正常=拦截',
            },
            {
                'step': '4',
                'name': '修复后重登复测',
                'command': '修 DACL 或加白后注销重登',
                'expect': '访问正常=已解决',
            },
        ],
        'sample': '2026-10-22 19:00:14 add disk connect failed, errcode = 5',
    },
    {
        'id': '25',
        'group': '运行时环境',
        'desc': 'ProviderOrder / HwOrder 注册表缺失 SRAPDiskSvr',
        'log_kinds': [
            'system_log',
            'dvchost_log',
            'rcserver_log',
        ],
        'match': 'presence',
        'patterns': [
            'ProviderOrder',
            'SRAPDiskSvr',
        ],
        'recommendation': '在 HKLM\\...\\NetworkProvider\\Order 和 HwOrder 的 ProviderOrder 中添加 SRAPDiskSvr，重启服务',
        'actions': [
            {
                'step': '1',
                'name': '直接查注册表两处',
                'command': '`reg query "HKLM\\SYSTEM\\CurrentControlSet\\Control\\NetworkProvider\\Order" /v ProviderOrder` 与 `/v HwOrder`',
                'expect': '任一处不含 SRAPDiskSvr=命中',
            },
            {
                'step': '2',
                'name': '补注册',
                'command': '在 ProviderOrder 和 HwOrder 中加入 `SRAPDiskSvr`（或启动 SRAPDiskService 让其补注册）',
                'expect': '两处均含 SRAPDiskSvr',
            },
            {
                'step': '3',
                'name': '重启服务',
                'command': '`sc stop/start SRAPDiskService`，必要时重启虚拟机',
                'expect': '注册生效',
            },
            {
                'step': '4',
                'name': '重登复测',
                'command': '注销重登映射盘',
                'expect': '映射盘可用=已解决',
            },
        ],
        'sample': '2026-10-22 19:00:15 ProviderOrder missing SRAPDiskSvr, enum remote disk resource failed, errcode = 127',
    },
    {
        'id': '26',
        'group': '运行时环境',
        'desc': '第三方安全软件拦截 NP 组件加载',
        'log_kinds': [
            'system_log',
            'dvchost_log',
            'rcserver_log',
        ],
        'match': 'presence',
        'patterns': [
            'SRAPDiskNP',
            'open disk driver\\(\\S+\\) failed, errcode = \\d+',
            'Failed to impersonate logon user token,error code = \\d+',
        ],
        'recommendation': '检查杀软/安全软件日志，将 SRAPDiskNP.dll / SRAPDiskService.dll / SRAPDiskDrv.sys 加入白名单',
        'actions': [
            {
                'step': '1',
                'name': '确认是否被安全软件拦',
                'command': '查杀软/桌管拦截日志中是否涉及 `SRAPDiskNP.dll`/`SRAPDiskService.dll`/`SRAPDiskDrv.sys`',
                'expect': '命中拦截记录=确认拦截（本候选）',
            },
            {
                'step': '2',
                'name': '加白三个组件',
                'command': '把上述三文件加入杀软/桌管白名单',
                'expect': '已加白',
            },
            {
                'step': '3',
                'name': '重启服务与驱动',
                'command': '重启 SRAPDiskService 与虚拟机使加白生效',
                'expect': '组件可加载',
            },
            {
                'step': '4',
                'name': '重登复测',
                'command': '注销重登映射盘',
                'expect': '映射盘可用=已解决',
            },
        ],
        'sample': '2026-10-22 19:00:16 open disk driver(SRAPDiskNP) failed, errcode = 126',
    },
    {
        'id': '27',
        'group': '运行时已知缺陷',
        'desc': '文件夹存档属性导致复制失败（591R1 前版本）',
        'log_kinds': [
            'rvlsession_log',
            'client_log',
            'dvchost_log',
        ],
        'match': 'presence',
        'patterns': [
            'archive attribute',
            'read disk proxy failed, errcode = \\d+',
            'copy failed',
        ],
        'recommendation': '升级至 591R1 或更高版本；临时方案：取消文件夹存档属性',
        'actions': [
            {
                'step': '1',
                'name': '确认版本与现象',
                'command': '确认虚拟机版本低于 591R1 且现象为「复制文件夹失败」',
                'expect': '版本<591R1 + 复制文件夹失败=命中',
            },
            {
                'step': '2',
                'name': '临时方案：取消存档属性',
                'command': '对目标文件夹执行 `attrib -a <目录> /s /d` 取消存档属性后复测',
                'expect': '复制成功=印证',
            },
            {
                'step': '3',
                'name': '升级版本',
                'command': '升级至 591R1 或更高版本',
                'expect': '版本已含修复',
            },
            {
                'step': '4',
                'name': '复测',
                'command': '重登后复制文件夹',
                'expect': '复制正常=已解决',
            },
        ],
        'sample': '2026-10-22 19:00:17 read disk proxy failed, errcode = 87',
    },
    {
        'id': '28',
        'group': '运行时性能',
        'desc': 'VDC 磁盘映射速度限速 / 网络传输瓶颈',
        'log_kinds': [
            'dvchost_log',
            'rcserver_log',
            'vdc_log',
        ],
        'match': 'presence',
        'patterns': [
            'read disk proxy failed, errcode = \\d+',
            'device control to virtual device failed, errcode = \\d+',
        ],
        'recommendation': '检查 VDC 磁盘映射限速配置；优化中间网络传输质量',
        'actions': [
            {
                'step': '1',
                'name': '先排除功能性与权限原因',
                'command': '确认映射已建立、读写权限正常（非 11/13/24），只是速度慢',
                'expect': '映射正常但慢=本候选',
            },
            {
                'step': '2',
                'name': '查 VDC 限速配置',
                'command': 'VDC 控制台确认磁盘映射是否配置了速度限制',
                'expect': '有限速=根因',
            },
            {
                'step': '3',
                'name': '测链路质量',
                'command': '终端与虚拟机之间测带宽/延迟/丢包（大文件拷贝时观察速率）',
                'expect': '链路瓶颈=根因',
            },
            {
                'step': '4',
                'name': '放宽限速或优化网络',
                'command': '调整限速配置或改善网络链路后复测拷贝速率',
                'expect': '速率符合预期=已解决',
            },
        ],
        'sample': '2026-10-22 19:00:18 device control to virtual device failed, errcode = 121',
    },
    {
        'id': '29',
        'group': '文件系统与写入（Linux U 盘）',
        'desc': 'Linux 虚拟机 U 盘默认只读/无法写入、Win7 NTFS 卡「正在计算中」、文件系统损坏——vdi_conf.ini linux_usb_filesys、安全弹出、dosfsck/ntfsfix',
        'log_kinds': (
            'client_log',
            'rcserver_log',
            'system_log',
        ),
        'patterns': [
            'linux_usb_filesys',
            'is_on',
            '只读|read-only.*usb|usb.*read-only',
            '正在计算中',
            'dosfsck|ntfsfix',
            '安全弹出|safely remove',
        ],
        'recommendation': '**先把「设备/文件系统问题」与「桌面云只读限制」分开**：物理机也写不进=设备或文件系统损坏，与桌面云无关。Windows 虚拟机只读先查文件系统只读属性；Win7+NTFS 卡「正在计算中」是 Win7 自身问题，等传输完成，不要判故障。Linux 虚拟机默认只读是产品设计，放开写需改 VMP `vdi_conf.ini` 的 `[linux_usb_filesys] is_on=1` 并重启虚拟机（高危）。写入后必须安全弹出、不要在 U 盘根目录直接写。文件系统修复前先备份。',
        'actions': [
            {
                'step': '1',
                'name': '物理机对照',
                'command': '把 U 盘接回物理机读写一次，看是否同样不可写/报错',
                'expect': '物理机也异常=设备或文件系统问题，先修设备；物理机正常=继续步骤 2',
            },
            {
                'step': '2',
                'name': '区分只读属性与通道',
                'command': 'Windows 虚拟机看 U 盘文件系统是否只读，只读在物理机恢复可写；按候选 08 确认标准存储走磁盘重定向、非标准存储只能走 USB 重定向',
                'expect': '只读属性/通道异常=按对应项修复；正常=继续步骤 3',
            },
            {
                'step': '3',
                'name': '识别 Win7 NTFS 正常现象',
                'command': '确认虚拟机是否 Win7、U 盘是否 NTFS；拷贝停在「正在计算中」时观察磁盘活动与最终完成',
                'expect': 'Win7+NTFS 且最终完成=正常现象，不要按故障处理',
            },
            {
                'step': '4',
                'name': 'Linux 虚拟机放开写限制',
                'command': 'VMP 后台 `vi /cfs/vdi_conf.ini` 增加 `[linux_usb_filesys]` / `is_on=1`；重启虚拟机生效（高危，先确认业务可重启）',
                'expect': '重启后可写入=已解决；仍只读=步骤 5',
            },
            {
                'step': '5',
                'name': '遵守写入与弹出要求',
                'command': '网络保持良好；写完必须安全弹出（弹不出=仍在写，等到能弹出）；不在 U 盘根目录直接写、先建子目录；ubuntu16 反复插拔后权限变 root 时 `sudo chmod 755 /media/user/XXX`',
                'expect': '按规范写入不再损坏/丢数据=已解决',
            },
            {
                'step': '6',
                'name': '修复损坏的文件系统',
                'command': '先备份；Windows 选 U 盘→属性→工具→开始检查（勾选全部）；Linux FAT 用 `sudo dosfsck -v -a /dev/sdXX`；NTFS 依次 `sudo mount -o ro,remount /dev/sdXX`、`sudo ntfsfix /dev/sdXX`、`sudo mount -o rw,remount /dev/sdXX`',
                'expect': '修复后可正常读写=已解决；仍失败=步骤 7',
            },
            {
                'step': '7',
                'name': '收集信息转研发',
                'command': '核对策略是否允许重定向、虚拟机内安全软件/权限是否阻断写入；仍无法解释时收集物理机结果/文件系统类型/`is_on` 取值/修复输出/安全弹出结果',
                'expect': '材料齐备转研发，不要反复格式化',
            },
        ],
        'sample': '2026-11-24 16:20:00 usbdisk: linux vm copy read-only; vdi_conf.ini [linux_usb_filesys] is_on=0; dosfsck required',
    },
]

verify_cause = analyzer_runner.verify_cause


# skill 级待确认项：与具体 cause 无关、只要未命中任何候选根因就透传给
# no_match 托底块（pending_confirmations），提示用户补充环境信息。
PENDING_CHECKS = (
    {
        'check': '问题是单个用户/单台虚拟机还是全局',
        'how': '询问其他用户或其他虚拟机是否同样异常，区分个体环境与全局服务',
    },
    {
        'check': '客户端版本与 VDC 版本是否匹配',
        'how': '客户端「关于」页截图版本号，与 context 的 终端版本 / VDI版本 字段比对',
    },
    {
        'check': '问题时刻前后是否有变更（升级 / 重启 / 配置修改）',
        'how': '与用户核对变更时间点，对照 context 的故障时间窗判断相关性',
    },
)


def main(argv=None):
    return analyzer_runner.run(
        COMMAND_NAME, CAUSES, SUPPORTED_TERMINALS, common, argv, pending_checks=PENDING_CHECKS)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))