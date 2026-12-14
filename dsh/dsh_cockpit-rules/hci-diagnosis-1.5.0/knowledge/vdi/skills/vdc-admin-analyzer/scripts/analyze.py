#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""vdc-admin-analyzer — vdc-admin（VDC 管理面配置）候选根因分析器。

候选根因（CAUSES）与 ``references/vdc-admin-cause-catalog.md`` 一一对应，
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

COMMAND_NAME = 'vdc-admin-analyzer'

SUPPORTED_TERMINALS = ()

CAUSES = [
    {
        'id': '01',
        'group': '阶段一：配置入口与参数校验',
        'desc': '配置保存失败或前后端参数不匹配（阈值/格式/字段错误）',
        'log_kinds': [
            'vdc_log',
            'system_log',
        ],
        'patterns': [
            '保存.*失败',
            'save.*(fail|error)',
            '参数错误',
            'invalid.*(param|value)',
            'param(s)? .*(invalid|error|not)',
            '格式错误',
            '字段.*(不匹配|错误)',
        ],
        'recommendation': '先看浏览器 F12 的接口返回，再核对 VDC 版本兼容与字段类型；前端阈值/批量编辑缺陷需补丁。保存后刷新页面与数据库确认落库。',
        'actions': [
            {
                'step': 1,
                'name': '看接口返回',
                'command': 'F12 → Network 查看保存请求的 response/error_code',
                'expect': '定位是前端校验还是后端拒绝',
            },
            {
                'step': 2,
                'name': '核对版本兼容',
                'command': 'cat /sf/etc/appversion | head -1',
                'expect': '确认是否有对应补丁/已知问题',
            },
            {
                'step': 3,
                'name': '确认落库',
                'command': '保存后刷新页面，必要时查对应 sqlite 表',
                'expect': '配置确实写入且可回显',
            },
        ],
        'sample': '2026-11-24 10:01:02 ERROR vdcweb [cfg] 保存策略组失败：invalid param policy_id=0',
    },
    {
        'id': '02',
        'group': '阶段二：对象绑定、继承与优先级',
        'desc': '对象绑定/关联/继承异常（用户-策略组、资源组、终端-模板）',
        'log_kinds': [
            'vdc_log',
            'system_log',
        ],
        'patterns': [
            'policy_id=0',
            '默认策略组',
            '资源组.*(禁用|停用|未启用)',
            'not.*(bind|associate|related)',
            '未关联',
            '继承',
            '关联.*(丢失|异常|错误)',
        ],
        'recommendation': '核对用户/用户组与策略组的绑定、资源组启用状态、终端/客户机与 TCI 模板归属；绑定丢失重新关联，资源组禁用则启用后回归登录。',
        'actions': [
            {
                'step': 1,
                'name': '查策略组绑定',
                'command': '控制台【策略组】核对用户/用户组关联与优先级',
                'expect': '目标用户命中预期策略组而非默认组',
            },
            {
                'step': 2,
                'name': '查资源组状态',
                'command': '控制台【资源管理】查看资源组是否启用/关联用户',
                'expect': '资源组启用且已关联',
            },
            {
                'step': 3,
                'name': '查终端/模板归属',
                'command': '控制台【终端管理】/【TCI 客户机】核对模板归属',
                'expect': '终端归属正确模板',
            },
        ],
        'sample': '2026-11-24 10:02:03 WARN vdcweb [policy] 用户关联策略组失效，落到默认策略组 policy_id=0',
    },
    {
        'id': '03',
        'group': '阶段二：对象绑定、继承与优先级',
        'desc': '策略冲突/优先级/生效条件未满足（默认策略、大小写、MaxRecord）',
        'log_kinds': [
            'vdc_log',
            'system_log',
        ],
        'patterns': [
            'MaxRecord',
            'MaxRecord.ini',
            'user_policy',
            '策略.*(冲突|不生效)',
            'policy.*(conflict|not.*effective)',
            '大小写',
            '组策略缓存',
            'acl_dispatch',
        ],
        'recommendation': '查绑定/优先级/继承与生效域；AD 用户按小写登录匹配；Windows 组策略缓存需重启/刷新；策略组条数受 MaxRecord 限制，超限需调大或拆分。',
        'actions': [
            {
                'step': 1,
                'name': '查生效域与优先级',
                'command': '控制台【策略组】查看关联对象、优先级与生效条件',
                'expect': '命中条件满足且无高优先级覆盖',
            },
            {
                'step': 2,
                'name': '查 AD 大小写',
                'command': '用全小写域账号重新登录验证',
                'expect': '小写可匹配到策略组',
            },
            {
                'step': 3,
                'name': '查上限',
                'command': 'cat /sf/etc/sangfor/ssl/MaxRecord.ini',
                'expect': '策略组条数未超限，超限则调整',
            },
        ],
        'sample': '2026-11-24 10:03:04 WARN vdagent [policy] 策略未生效：policy conflict，用户需小写登录',
    },
    {
        'id': '04',
        'group': '阶段三：管理面数据库与数据质量',
        'desc': '管理面数据库异常/脏数据/乱码/容量上限（tcdb/tcfeature/sslvpn）',
        'log_kinds': [
            'vdc_log',
            'system_log',
        ],
        'patterns': [
            'sqlite',
            'database.*(error|corrupt|locked)',
            '查询错误',
            '乱码',
            'garbled',
            'Duplicate entry',
            '达到上限',
            'tcinfo',
            'tcfeature',
        ],
        'recommendation': '先备份 tcdb.sq3/tcfeature.sq3/sslvpn.sq3，再按指南清理乱码/脏数据或重建损坏表；同名用户冲突与数量上限按 139/150 处理；操作后重启对应服务。',
        'actions': [
            {
                'step': 1,
                'name': '备份数据库',
                'command': 'cp tcdb.sq3 tcdb.sq3.bak（同理 tcfeature/sslvpn）',
                'expect': '备份文件存在且可回滚',
            },
            {
                'step': 2,
                'name': '查脏数据',
                'command': "sqlite3 tcdb.sq3 'select * from tcinfo;'",
                'expect': '定位残留/乱码/重复记录',
            },
            {
                'step': 3,
                'name': '清理并重启',
                'command': '按 150 清理后 systemctl restart sangfor-tcmgrd',
                'expect': '页面恢复且数据一致',
            },
        ],
        'sample': '2026-11-24 10:04:05 ERROR tcmgrd [db] 客户机管理报数据库查询错误：database is locked, tcinfo 查询失败',
    },
    {
        'id': '05',
        'group': '阶段四：服务与外部组件连接',
        'desc': 'VDC 管理服务/进程异常或与外部组件连接失败（含 147 AD-LB 管理面：账号/资源关联/DMZ 6060/证书/文件分发）',
        'log_kinds': [
            'vdc_log',
            'system_log',
        ],
        'patterns': [
            'Connection refused',
            'connect.*(fail|refused|timeout)',
            'timeout',
            'offline',
            '脱机',
            'service.*(stop|fail)',
            'not running',
            'sangfor-tcmgrd',
            'apache',
            'conn\\.sh',
            'HostCPUVendor',
            '6060',
            'EKU',
            'dpdbutil',
            'parse Guest Policy failed',
            'SSL_SESSION_ID failed',
            '用户名@域名',
            '闲置.*失效|自动禁用',
        ],
        'recommendation': '先确认 VDC 管理服务与目标组件存活、端口连通（AD/文件服务器/远程应用/打印机/aCenter/DMZ 6060）；再按 147 分支查账号认证（用户名@域名、闲置失效、区域）、资源关联残留（dpdbutil）、证书 EKU、SFTP 主机密钥、HCI CPU 匹配；恢复后重测，不要先改配置。',
        'actions': [
            {
                'step': 1,
                'name': '查 VDC 服务',
                'command': 'service vdc status; systemctl status sangfor-tcmgrd',
                'expect': '服务 running',
            },
            {
                'step': 2,
                'name': '查连通性',
                'command': 'telnet <目标IP> <端口> 或抓包（含 DMZ 6060）',
                'expect': '端口可达、无防火墙拦截',
            },
            {
                'step': 3,
                'name': '资源关联残留',
                'command': '`dpdbutil -s -f 16` 查关联用户；`sqlite3 /sf/data/db/sqlite3/sslvpn.sq3 "select id,rcid from svpnvdi_vm where name=\'<虚拟机>\'"`；必要时 `dpdb_util -r --username <用户> --rcid <资源ID> --vmid <虚拟机ID>` 清理（高危，先备份）',
                'expect': '页面看不到但 dpdbutil 有记录=关联残留（27422）',
            },
            {
                'step': 4,
                'name': '账号与区域',
                'command': '域控查用户全称与错误码 1387；取消勾选「需要输入用户名@域名进行认证」；启用被禁用账号并解除闲置失效；管理区域与 VDI 区域对齐',
                'expect': '账号可加管理员组/可见=已解决（10807/12197/13294）',
            },
            {
                'step': 5,
                'name': '证书/文件分发/HCI 环境',
                'command': '浏览器查证书 EKU（591R3/596 已修复误报）；文件分发失败 `ssh-keygen -R <host>` 后 sftp 重接受主机密钥；HCI 失败查 https.log 的 `HostCPUVendor` 是否与平台 CPU（如海光）匹配',
                'expect': '告警消失/分发与 HCI 连接恢复（36313/27980/27822）',
            },
            {
                'step': 6,
                'name': '恢复后重测',
                'command': '重启对应服务并在控制台重新测试连接/aCenter 保存',
                'expect': '状态恢复正常（11799）',
            },
        ],
        'sample': '2026-11-24 10:05:06 ERROR vdcweb [conn] 文件服务器连接失败：connect timeout to 10.0.0.5:445',
    },
    {
        'id': '06',
        'group': '阶段四：服务与外部组件连接',
        'desc': 'AD/LDAP 域控通信异常或 OU/过滤条件不匹配',
        'log_kinds': [
            'vdc_log',
            'system_log',
        ],
        'patterns': [
            'LDAP',
            'ldap',
            'AD.*(connect|bind|通讯|通信)',
            'invalid credentials',
            'OU',
            'sAMAccountName',
            'objectCategory',
            '认证.*(失败|错误)',
            '搜不到',
        ],
        'recommendation': '核对认证协议/服务器地址/管理员全路径/密码/端口；检查搜索入口与子树、用户过滤字段（objectCategory/sAMAccountName）；仍不通则抓包确认 VDC→域控。',
        'actions': [
            {
                'step': 1,
                'name': '测域控连通',
                'command': '控制台【LDAP认证】点搜索入口右侧按钮',
                'expect': '能展开说明通信正常',
            },
            {
                'step': 2,
                'name': '核对 OU/过滤',
                'command': '检查搜索入口、搜索子树、用户过滤字段',
                'expect': '待导入用户位于搜索范围且字段匹配',
            },
            {
                'step': 3,
                'name': '抓包确认',
                'command': '在 VDC 抓包过滤域控地址与端口',
                'expect': '请求到达域控并收到响应',
            },
        ],
        'sample': '2026-11-24 10:06:07 ERROR auth [ldap] AD 导入失败：LDAP bind invalid credentials',
    },
    {
        'id': '07',
        'group': '阶段四：服务与外部组件连接',
        'desc': '远程应用 Agent 安装/协议不匹配或 RD 授权异常',
        'log_kinds': [
            'vdc_log',
            'system_log',
        ],
        'patterns': [
            'Agent.*(协议不匹配|mismatch|install.*fail|安装.*失败)',
            'SBC.*(脱机|offline|fail)',
            'RDS.*(license|授权)',
            '授权.*(不足|失败|异常)',
            'RemoteApp',
        ],
        'recommendation': '按 149 核对 SBC Agent 版本/协议与安装日志、RD 授权类型/数量、Windows Server 激活状态；重装匹配版本 Agent 后复核服务器在线。',
        'actions': [
            {
                'step': 1,
                'name': '查 Agent 日志',
                'command': '查看 RemoteAppServer/Logs 与 SBCSession_X.log',
                'expect': '定位安装/协议报错',
            },
            {
                'step': 2,
                'name': '核对授权',
                'command': '在服务器查 RD 授权与 Windows 激活状态',
                'expect': '授权类型/数量满足且已激活',
            },
            {
                'step': 3,
                'name': '重装/重连',
                'command': '重装匹配版本 Agent 并在 VDC 重测连接',
                'expect': '服务器恢复在线',
            },
        ],
        'sample': '2026-11-24 10:07:08 ERROR vdcweb [sbc] 远程应用服务器 Agent 协议不匹配，状态脱机',
    },
    {
        'id': '08',
        'group': '阶段五：批量/异步任务与状态回写',
        'desc': '终端纳管心跳/状态回写异常或型号映射缺失',
        'log_kinds': [
            'vdc_log',
            'system_log',
        ],
        'patterns': [
            'heartbeat',
            '心跳',
            'timeout',
            'tcinfo',
            'tcfeature',
            '8PC',
            '9LX',
            'box_type',
            '获取终端失败',
            '在线.*离线',
        ],
        'recommendation': '查心跳超时阈值与集群在线同步、tcinfo 残留与 tcfeature 型号映射（8PC/9LX/MAC/WIN-PC）；修库前备份 tcdb.sq3。',
        'actions': [
            {
                'step': 1,
                'name': '查服务与数据',
                'command': 'systemctl status sangfor-tcmgrd; tcmgrutil tcinfo -p',
                'expect': '服务正常、tcinfo 数据合理',
            },
            {
                'step': 2,
                'name': '查型号映射',
                'command': 'sqlite3 tcfeature.sq3 查型号映射表',
                'expect': '8PC/9LX 等型号存在',
            },
            {
                'step': 3,
                'name': '修库/调阈值',
                'command': '备份后按 150 修库，或调整心跳超时阈值',
                'expect': '在线状态与型号恢复',
            },
        ],
        'sample': '2026-11-24 10:08:09 WARN tcmgrd [tc] 终端心跳超时，在线终端显示离线',
    },
    {
        'id': '09',
        'group': '阶段五：批量/异步任务与状态回写',
        'desc': '池模式个人盘创建/挂载/回收异常（preload/vdisk_status）',
        'log_kinds': [
            'vdc_log',
            'system_log',
        ],
        'patterns': [
            'NotifyVmMountDiskOk failed',
            'vdisk_status',
            'preload_disk',
            'qcow2',
            '个人盘',
            '挂载.*(失败|异常)',
            'lost',
            'idle',
            'derived',
        ],
        'recommendation': '按 146 查 preload 盘快照/损坏、vdisk_status.json 的 lost/idle、挂载通知与 vdagentd；用 qcow2-dump/qemu-img 只读核对，禁止直接改生产盘。',
        'actions': [
            {
                'step': 1,
                'name': '查挂载通知',
                'command': "grep 'NotifyVmMountDiskOk failed' /sf/log/vmmgrd/vmmgrd.log",
                'expect': '定位挂载失败记录',
            },
            {
                'step': 2,
                'name': '查磁盘状态',
                'command': 'cat /cfs/nodes/cluster/vdisk_status.json | grep lost',
                'expect': '确认个人盘 lost/idle 状态',
            },
            {
                'step': 3,
                'name': '只读核对镜像',
                'command': 'qemu-img info preload_disk.qcow2; qcow2-dump preload_disk.qcow2',
                'expect': '确认快照/损坏情况，按指南处置',
            },
        ],
        'sample': '2026-11-24 10:09:10 ERROR vmmgrd [vdisk] 个人盘挂载失败：NotifyVmMountDiskOk failed',
    },
    {
        'id': '10',
        'group': '阶段五：批量/异步任务与状态回写',
        'desc': '批量导入/异步任务失败或状态卡住（导入/TCI 模板/批量操作）',
        'log_kinds': [
            'vdc_log',
            'system_log',
        ],
        'patterns': [
            'import.*(fail|error|异常)',
            '批量.*(失败|异常)',
            'task.*(fail|timeout|stuck)',
            '进度.*(卡|停|%)',
            'needUpdate',
            '40%',
        ],
        'recommendation': '先看操作日志逐条失败项；用户导入按同名/上限/OU/认证服务器一致处理；TCI 模板卡 40% 查 UCC 镜像库 needUpdate 是否为 2。',
        'actions': [
            {
                'step': 1,
                'name': '看操作日志',
                'command': '控制台导入/批量任务的操作日志逐条核对',
                'expect': '定位失败条目与原因',
            },
            {
                'step': 2,
                'name': '查 TCI 进度',
                'command': '查 UCC 镜像库 needUpdate 字段',
                'expect': '异常值（如一直为 2）需按 154 处理',
            },
            {
                'step': 3,
                'name': '修正后重跑',
                'command': '修正冲突/上限/镜像后重新执行任务',
                'expect': '任务完成且状态回写',
            },
        ],
        'sample': '2026-11-24 10:10:11 ERROR taskd [task] 批量导入失败：import error, 部分用户未导入',
    },
]

verify_cause = analyzer_runner.verify_cause


def main(argv=None):
    return analyzer_runner.run(
        COMMAND_NAME, CAUSES, SUPPORTED_TERMINALS, common, argv)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))