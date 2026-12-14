#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""vdc-addomain-analyzer — vdc-addomain（§7.5）候选根因分析器。

候选根因（CAUSES）与 ``references/vdc-addomain-cause-catalog.md`` 一一对应，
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

COMMAND_NAME = 'vdc-addomain-analyzer'

SUPPORTED_TERMINALS = ()

CAUSES = [
    {
        'id': '01',
        'group': '阶段一：配置层',
        'desc': '认证服务器未启用 / 协议或类型配置错误',
        'log_kinds': [
            'vdc_log',
        ],
        'patterns': [
            '(认证服务器|auth ?serv(er)?).*(未启用|disable|not ?enable)',
            '(认证协议|LDAP|LDAPS).*(配置错误|错误|invalid|mismatch)',
            '(认证服务器类型|server ?type).*(不一致|mismatch|错误)',
        ],
        'recommendation': '确认认证服务器**已启用**、**协议 LDAP/LDAPS 配置正确**、**类型与实际认证服务器一致**。类型选错时账号密码全对也认证不过。',
        'actions': [
            {
                'step': '1',
                'name': '确认认证服务器已启用',
                'command': 'VDC 控制台 -> 认证服务器，确认该服务器状态为启用',
                'expect': '未启用=命中',
            },
            {
                'step': '2',
                'name': '核对协议 LDAP/LDAPS',
                'command': '确认协议与域控实际开放端口一致（LDAP 389 / LDAPS 636）',
                'expect': '协议配置错误=根因',
            },
            {
                'step': '3',
                'name': '核对类型',
                'command': '确认类型与实际认证服务器一致（AD/LDAP/其它）',
                'expect': '类型选错=根因（**账号密码全对也认证不过**）',
            },
            {
                'step': '4',
                'name': '改配置后复测登录',
                'command': '按核对结果修正后保存，用域账号登录验证',
                'expect': '登录成功=已解决',
            },
        ],
        'sample': '2026-10-24 10:00:00 vdc auth_server: 认证服务器未启用，skip authentication',
    },
    {
        'id': '02',
        'group': '阶段一：配置层',
        'desc': '用户过滤条件错误导致导入 0 用户/部分用户导不进',
        'log_kinds': [
            'vdc_log',
        ],
        'patterns': [
            '(import|导入).*(users?\\s*=\\s*0|用户数\\s*[:=]?\\s*0|count\\s*[:=]?\\s*0)',
            '(过滤条件|filter).*(错误|不对|mismatch|invalid)',
            'objectclass=(user|person)',
        ],
        'recommendation': '抓 `import.pcap` 确认**域控是否返回用户**：没返回 → 过滤条件问题，**改为 `objectclass=user` 重试**。**改过滤条件会影响新用户登录和用户导入**。',
        'actions': [
            {
                'step': '1',
                'name': '抓 import.pcap 看域控是否返回用户',
                'command': '抓包 `tcpdump -i any -s 0 host <域控ip> and port 389 -w import.pcap`，在一次导入时抓',
                'expect': '域控未返回用户=过滤条件问题（命中）',
            },
            {
                'step': '2',
                'name': '改过滤条件',
                'command': '把过滤条件改为 `objectclass=user` 后重试导入',
                'expect': '能导入用户',
            },
            {
                'step': '3',
                'name': '注意影响面',
                'command': '**改过滤条件会影响新用户登录和用户导入**，改动前评估',
                'expect': '已评估影响',
            },
            {
                'step': '4',
                'name': '复核导入结果',
                'command': '确认导入用户数与预期一致',
                'expect': '用户导入正确=已解决',
            },
        ],
        'sample': '2026-10-24 10:01:00 vdc importldap: import done, users=0, groups=0',
    },
    {
        'id': '03',
        'group': '阶段一：配置层',
        'desc': '域控不支持分页查询，只能导入 2000 用户',
        'log_kinds': [
            'vdc_log',
        ],
        'patterns': [
            '(2000|分页|paged|paging).*(limit|上限|不支持|not ?support)',
            '(import|导入).*(2000).*user',
        ],
        'recommendation': '域服务器**不支持分页查询**：域侧开启分页查询，或放大 VDC 导入配置。不是 VDC bug。',
        'actions': [
            {
                'step': '1',
                'name': '确认导入上限为 2000',
                'command': 'VDC 导入结果是否正好停在 2000 个用户',
                'expect': '停在上限=疑似域控不支持分页（命中）',
            },
            {
                'step': '2',
                'name': '确认域侧分页支持',
                'command': '在域控侧确认是否支持/开启了分页查询（LDAP paged results）',
                'expect': '域控未开启分页=根因',
            },
            {
                'step': '3',
                'name': '两条路任选',
                'command': '①域侧开启分页查询 ②放大 VDC 导入配置',
                'expect': '分页可用或配置放宽',
            },
            {
                'step': '4',
                'name': '重试导入',
                'command': '重新导入并确认用户数完整',
                'expect': '导入完整=已解决（**不是 VDC bug**）',
            },
        ],
        'sample': '2026-10-24 10:02:00 vdc importldap: paged search not supported, stopped at 2000 users',
    },
    {
        'id': '04',
        'group': '阶段二：连通层',
        'desc': 'VDC 无法访问域控（LDAP 端口或 445 不通）',
        'log_kinds': [
            'vdc_log',
        ],
        'patterns': [
            '(rpcclient|ldap|域控|domain).*(timeout|超时|unreachable|不通)',
            '(445|389|636).*(不通|refused|blocked|denied)',
            'NT_STATUS_(HOST_UNREACHABLE|CONNECTION_REFUSED|IO_TIMEOUT)',
        ],
        'recommendation': '先 `rpcclient x.x.x.x -U 域管理员%密码` 分清**密码错**还是**网络不通**；抓包 `tcpdump -i any -s 0 host <域控ip> and port <端口> -w ldap.pcap` 看请求/响应。**改密走 445**。',
        'actions': [
            {
                'step': '1',
                'name': '用 rpcclient 分清密码错还是网络不通',
                'command': '`rpcclient <域控IP> -U 域管理员%密码`',
                'expect': '`NT_STATUS_LOGON_FAILURE`=密码/凭据问题（转 05）；连接失败/超时=网络不通（命中）',
            },
            {
                'step': '2',
                'name': '抓 LDAP 包',
                'command': '`tcpdump -i any -s 0 host <域控ip> and port <端口> -w ldap.pcap`',
                'expect': '无请求或无响应=端口不通',
            },
            {
                'step': '3',
                'name': '查 389 与 445 可达性',
                'command': '`telnet <域控IP> 389` 与 `telnet <域控IP> 445`（**改密走 445**）',
                'expect': '端口不通=根因',
            },
            {
                'step': '4',
                'name': '放通后复测',
                'command': '放通 VDC 到域控的 LDAP/445 端口后重新认证',
                'expect': '认证成功=已解决',
            },
        ],
        'sample': '2026-10-24 10:03:00 vdc rpcclient: NT_STATUS_IO_TIMEOUT connecting 10.0.0.5:445',
    },
    {
        'id': '05',
        'group': '阶段三：认证层',
        'desc': '用户凭据错误或用户无登录权限',
        'log_kinds': [
            'vdc_log',
        ],
        'patterns': [
            'NT_STATUS_(LOGON_FAILURE|WRONG_PASSWORD|ACCOUNT_RESTRICTION)',
            '(用户名|密码|password).*(错误|invalid|incorrect)',
        ],
        'recommendation': '用 `rpcclient x.x.x.x -U 用户名%密码` 直接复现。**返回 `NT_STATUS_LOGON_FAILURE` 说明域控可达，问题在凭据或用户权限**。',
        'actions': [
            {
                'step': '1',
                'name': '用 rpcclient 复现',
                'command': '`rpcclient <域控IP> -U 用户名%密码`',
                'expect': '`NT_STATUS_LOGON_FAILURE`=域控可达但凭据/权限问题（命中）',
            },
            {
                'step': '2',
                'name': '确认账号状态',
                'command': 'AD 侧确认账号未禁用/锁定、密码未过期',
                'expect': '账号异常=根因',
            },
            {
                'step': '3',
                'name': '确认用户是否有登录权限',
                'command': '确认用户是否被允许登录（登录工作站限制/组策略）',
                'expect': '无登录权限=根因',
            },
            {
                'step': '4',
                'name': '处置后复测',
                'command': '解锁/重置密码/放开登录限制后重新登录',
                'expect': '登录成功=已解决',
            },
        ],
        'sample': '2026-10-24 10:04:00 vdc rpcclient: NT_STATUS_LOGON_FAILURE for user zhang',
    },
    {
        'id': '06',
        'group': '阶段三：认证层',
        'desc': 'guid 为空导致密码正确也登录失败（591+，关联了策略/条件策略/临时权限/认证范围）',
        'log_kinds': [
            'vdc_log',
        ],
        'patterns': [
            'guid[^a-z0-9]*(is ?)?(empty|null|空|nil)',
            'guid\\s*=\\s*[\\"\']?[\\s\\"\']*$',
            '(策略组|条件策略|临时权限|认证范围).*(关联|bound)',
        ],
        'recommendation': '**591+ 最反直觉根因**：域用户/OU/安全组**关联了策略组、条件策略、临时权限或认证范围**，密码正确也会失败。**先解绑这些关联再登录验证**。',
        'actions': [
            {
                'step': '1',
                'name': '**先解绑关联**（591+ 最反直觉根因）',
                'command': 'VDC 中确认该域用户/OU/安全组是否关联了策略组、条件策略、临时权限或认证范围',
                'expect': '存在关联=命中本候选',
            },
            {
                'step': '2',
                'name': '解绑后登录验证',
                'command': '临时解绑这些关联，用该用户登录测试',
                'expect': '登录成功=确认关联导致 guid 为空',
            },
            {
                'step': '3',
                'name': '逐项恢复定位',
                'command': '逐个恢复关联，定位到具体哪类关联触发问题',
                'expect': '定位到具体关联类型',
            },
            {
                'step': '4',
                'name': '按结论处置',
                'command': '保留必要关联并通过研发确认/升级修复',
                'expect': '关联与登录均可正常=已解决',
            },
        ],
        'sample': '2026-10-24 10:05:00 vdc login: user auth ok but guid is empty, login rejected',
    },
    {
        'id': '07',
        'group': '阶段三：认证层',
        'desc': '用户名大小写与 VDC 记录不一致',
        'log_kinds': [
            'vdc_log',
        ],
        'patterns': [
            '(user ?not ?(exist|found)|用户不存在).*(大小写|case|local record|本地记录)',
            '(local record is|本地记录为).*[\'\\"]?[A-Za-z]+[\'\\"]?',
            '(case ?sensitive|大小写).*(username|用户名|not ?found)',
            'sf-session info.*user\\.id',
        ],
        'recommendation': '已导入用户按 **VDC 记录的大小写**匹配：让用户用 VDC 上的用户名登录，或在 VDC 开启「用户名不区分大小写」。',
        'actions': [
            {
                'step': '1',
                'name': '用 VDC 记录的大小写登录',
                'command': '在 VDC 用户列表查看该用户名被导入时的大小写，让用户按该大小写输入',
                'expect': '登录成功=命中本候选（大小写不一致）',
            },
            {
                'step': '2',
                'name': '或开启不区分大小写',
                'command': 'VDC 中开启「用户名不区分大小写」',
                'expect': '配置已开启',
            },
            {
                'step': '3',
                'name': '复测',
                'command': '用户按原有习惯输入用户名登录',
                'expect': '登录成功=已解决',
            },
        ],
        'sample': "2026-10-24 10:06:00 vdc login: user 'Zhang' not found, local record is 'zhang'",
    },
    {
        'id': '08',
        'group': '阶段四：映射层',
        'desc': 'OU 映射用户组未关联角色 / 角色未关联资源 / 资源被禁用',
        'log_kinds': [
            'vdc_log',
        ],
        'patterns': [
            '(OU ?映射|ou ?map).*(未关联|no ?role|not ?bind)',
            '(角色|role).*(无资源|no ?resource|未关联|not ?bound)',
            '(资源|resource).*(禁用|disabled|has 0 resources)',
        ],
        'recommendation': '未导入用户走 **OU 映射**：查「认证服务器 → OU 映射的用户组」是否关联角色、角色是否关联资源、资源是否被禁用。',
        'actions': [
            {
                'step': '1',
                'name': '确认是未导入用户走 OU 映射',
                'command': '确认该用户未在 VDC 导入，而是通过 OU 映射获得权限',
                'expect': '走 OU 映射=按本条排查',
            },
            {
                'step': '2',
                'name': '查 OU 映射的用户组',
                'command': 'VDC -> 认证服务器 -> OU 映射，确认对应 OU 映射到的用户组存在',
                'expect': '无映射/映射错误=根因',
            },
            {
                'step': '3',
                'name': '查角色与资源',
                'command': '确认用户组已关联角色、角色已关联资源、资源未被禁用',
                'expect': '任一缺失=根因',
            },
            {
                'step': '4',
                'name': '补齐后复测',
                'command': '补齐映射/角色/资源后重新登录',
                'expect': '能看到资源并登录=已解决',
            },
        ],
        'sample': '2026-10-24 10:07:00 vdc rclist: role not bound, user has 0 resources',
    },
    {
        'id': '09',
        'group': '阶段四：映射层',
        'desc': '安全组映射未配置（5.5.6 不生效需补丁）',
        'log_kinds': [
            'vdc_log',
        ],
        'patterns': [
            'create_external_grpolicy_relate_object\\.sql',
            'grpolicy',
            '安全组',
        ],
        'recommendation': '检查「认证服务器 → 安全组映射」是否配置；**5.5.6 版本安全组映射不生效**，需出补丁包解决。',
        'actions': [
            {
                'step': '1',
                'name': '查安全组映射是否配置',
                'command': 'VDC -> 认证服务器 -> 安全组映射，确认是否已配置',
                'expect': '未配置=命中',
            },
            {
                'step': '2',
                'name': '核对版本',
                'command': '确认 VDC 版本是否为 5.5.6',
                'expect': '5.5.6=已知不生效，需补丁（根因）',
            },
            {
                'step': '3',
                'name': '申请补丁',
                'command': '联系研发获取 5.5.6 的安全组映射补丁包',
                'expect': '补丁已安装',
            },
            {
                'step': '4',
                'name': '复测',
                'command': '配置安全组映射后重新登录验证',
                'expect': '映射生效=已解决',
            },
        ],
        'sample': '2026-10-24 10:08:00 vdc auth: grpolicy relate object missing, create_external_grpolicy_relate_object.sql not applied',
    },
    {
        'id': '10',
        'group': '阶段五：特殊路径',
        'desc': '修改域用户密码失败（445 不通 / 管理员无权限 / 域密码策略 / 仅主域控可改）',
        'log_kinds': [
            'vdc_log',
        ],
        'patterns': [
            '(chgpasswd2?|changepwd|改密|修改密码|chgpasswd).*(失败|fail|error)',
            '(密码策略|password ?policy|复杂度|首次登录)',
            '(主域控|primary ?dc|副域控).*(改密|password)',
            '(chgpasswd|changepwd).*(timeout|445|denied|not ?permit)',
        ],
        'recommendation': "先确认 **445 可达**；用 `echo chgpasswd2 '用户' '旧' '新' | rpcclient ip -U '域管理员%密码'` 复现；**一次成功二次失败是正常的**。556r1 以下**只能在主域控改密**。",
        'actions': [
            {
                'step': '1',
                'name': '先确认 445 可达',
                'command': '`telnet <域控IP> 445`',
                'expect': '445 不通=根因',
            },
            {
                'step': '2',
                'name': '用 chgpasswd2 复现',
                'command': "`echo chgpasswd2 '用户' '旧密码' '新密码' | rpcclient <IP> -U '域管理员%密码'`",
                'expect': '返回 `NT_STATUS_*`=按返回码定性',
            },
            {
                'step': '3',
                'name': '按原因排查',
                'command': '①管理员无改密权限 ②域密码策略（复杂度/历史/长度）③**556r1 以下只能在主域控改密**',
                'expect': '定位到具体原因',
            },
            {
                'step': '4',
                'name': '按结论处置并复测',
                'command': '授权/调策略/指向主域控后在 VDC 重新改密（**一次成功二次失败是正常的**）',
                'expect': '改密成功=已解决',
            },
        ],
        'sample': '2026-10-24 10:09:00 vdc chgpasswd: failed, connect 10.0.0.5:445 timeout',
    },
    {
        'id': '11',
        'group': '阶段五：特殊路径',
        'desc': '虚拟机认证服务器 ID 与用户认证方式不匹配（591/591r1 接入老虚拟机失败）',
        'log_kinds': [
            'vdc_log',
        ],
        'patterns': [
            '(认证服务器|auth ?serv\\w*).*(id|ID).*(不匹配|mismatch|对应不上)',
            '(绑定失败|桌面分配失败).*(只能关联一个桌面|无空闲桌面)',
            'auth ?serv\\w* id mismatch',
        ],
        'recommendation': '典型诱因：**管理员改过认证方式**或**存在两台同 IP 的认证服务器**。临时解法**锁定虚拟机后重新关联给该用户**；根治升级 591r2 或打补丁。',
        'actions': [
            {
                'step': '1',
                'name': '确认接入失败的用户与虚拟机',
                'command': '确认问题为 591/591r1 环境下用户接入老虚拟机失败（认证服务器 ID 不匹配）',
                'expect': '符合=命中本候选',
            },
            {
                'step': '2',
                'name': '查典型诱因',
                'command': '①管理员是否改过认证方式 ②是否存在两台同 IP 的认证服务器',
                'expect': '命中任一诱因=根因',
            },
            {
                'step': '3',
                'name': '临时解法：锁定后重关联',
                'command': '锁定该虚拟机后重新关联给该用户',
                'expect': '可正常接入',
            },
            {
                'step': '4',
                'name': '根治',
                'command': '升级到 591r2 或打补丁',
                'expect': '版本已含修复=已解决',
            },
        ],
        'sample': '2026-10-24 10:10:00 vdc vdesk: bind failed, auth server id mismatch (vm=35)',
    },
    {
        'id': '12',
        'group': '阶段五：特殊路径',
        'desc': 'aTrust 联动域用户不显示资源（大小写 / 配置了获取目录标识）',
        'log_kinds': [
            'vdc_log',
        ],
        'patterns': [
            '(atrust).*(不显示资源|no ?resource|资源异常|角色映射|role ?map ?(empty|fail))',
            '(目录标识|directory ?id|目录 ?id)',
        ],
        'recommendation': '前提是 aTrust 登录本身不报错。**用户名大小写与 VDC 不一致** → 开启「用户名不区分大小写」；**aTrust 配置了获取目录标识** → 调整 aTrust 配置。591 系列角色映射问题需研发出包。',
        'actions': [
            {
                'step': '1',
                'name': '确认 aTrust 登录本身不报错',
                'command': '确认 aTrust 侧登录正常，仅不显示资源',
                'expect': '登录正常但无资源=命中本候选',
            },
            {
                'step': '2',
                'name': '核对用户名大小写',
                'command': '对比 aTrust 与 VDC 中该用户的大小写',
                'expect': '不一致=开启「用户名不区分大小写」',
            },
            {
                'step': '3',
                'name': '查 aTrust 是否配置获取目录标识',
                'command': '确认 aTrust 侧是否配置了「获取目录标识」',
                'expect': '已配置=调整 aTrust 配置',
            },
            {
                'step': '4',
                'name': '按结论处置',
                'command': '改配置；591 系列角色映射问题需研发出包',
                'expect': '资源正常显示=已解决',
            },
        ],
        'sample': "2026-10-24 10:11:00 vdc atrust: linked login ok but role map empty for 'Zhang'",
    },
    {
        'id': '13',
        'group': '阶段六：虚拟机自动加域链路',
        'desc': '虚拟机自动加域失败——agent 未接入、域名解析/139/445 不通、手动加域可对照、VDC 协议或 OU 配错',
        'log_kinds': [
            'vdc_log',
        ],
        'patterns': [
            'VDNetDom|VDAgent\\.log',
            '(139|445).*(不通|timeout|refused|blocked)|(不通|timeout|refused|blocked).*(139|445)',
            '加域失败|failed to join domain|join domain.*fail',
            'LDAP.*389|LDAPS.*636|389.*636',
            '_ldap\\._tcp\\.dc\\._msdcs',
            'OU.*(错误|不存在|not found)|invalid.*OU',
        ],
        'recommendation': '**先把「VDC 配置问题」与「虚拟机/域控问题」分开**：VDC 控制台 agent 未接入时策略根本下不去，先修接入；再测域名解析与 139/445；虚拟机内手动加域失败=与 VDC 配置无关（网络/域控限制），手动成功而自动失败=回 VDC 配置与日志。550 以下看 `%VDI%\\Logs\\VDNetDom.log`，550 及以上看 `%VDI%\\Logs\\VDAgent.log`。',
        'actions': [
            {
                'step': '1',
                'name': '查虚拟机 agent 状态',
                'command': 'VDC 控制台【VDI设置】-【虚拟机管理】「状态」列看 agent 是否正常（悬停看详情）；异常先按 `vdi-vdesk-connect-analyzer` 修接入',
                'expect': 'agent 正常=继续步骤 2；agent 异常=先修接入，自动加域策略根本下发不了',
            },
            {
                'step': '2',
                'name': '测连接与 139/445',
                'command': '【资源管理】-【域配置与自动登录】-【虚拟机加入域】做连接测试；虚拟机内把 DNS 指向域控，`ping <域名>`、`telnet <域控IP> 139`、`telnet <域控IP> 445`，必要时 Wireshark 抓包',
                'expect': '连接测试成功且域名可解析、139/445 通=继续步骤 3；任一不通=先修 DNS/网络/防火墙',
            },
            {
                'step': '3',
                'name': '虚拟机内手动加域对照',
                'command': '虚拟机内「计算机」→ 系统属性 → 更改设置 → 更改 → 隶属于域，填域名与加域账号密码，完成手动加域',
                'expect': '手动也失败=与 VDC 配置无关，转客户网络/域控并可用物理机对照；手动成功=继续步骤 4',
            },
            {
                'step': '4',
                'name': '复核 VDC 自动加域配置',
                'command': '核对认证协议与端口（LDAP 389 / LDAPS 636）、域管理员账号密码（可用手动加域成功的账号）、AD 域 OU（一般选 computer，低版本无此项留空）',
                'expect': '配置项与域环境一致=继续步骤 5；不一致=改正后复测',
            },
            {
                'step': '5',
                'name': '查加域日志',
                'command': '550 以下看虚拟机内 `%VDI%\\Logs\\VDNetDom.log`；550 及以上看 `%VDI%\\Logs\\VDAgent.log`，按错误码定位',
                'expect': '错误码可定位=按码处理；无法定位=步骤 6',
            },
            {
                'step': '6',
                'name': '收集信息转研发',
                'command': '记录故障影响范围（单个/多个虚拟机）、步骤 1-5 结果、VMP 详细版本、VDC 详细版本',
                'expect': '材料齐备后转研发，不要继续在 VDC 配置里盲改',
            },
        ],
        'sample': '2026-11-24 11:20:00 vdi vm agent: join domain failed, error 1355; VDNetDom.log dns resolve dc.corp.local timeout',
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
        'check': 'VDI 版本与补丁版本和 context 记录是否一致',
        'how': '控制台「关于」页核对版本号，与 context 的 VDI版本 字段比对',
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