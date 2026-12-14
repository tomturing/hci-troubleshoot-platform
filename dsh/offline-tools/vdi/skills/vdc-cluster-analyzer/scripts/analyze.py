#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""vdc-cluster-analyzer — vdc-cluster（§7.6）候选根因分析器。

候选根因（CAUSES）与 ``references/vdc-cluster-cause-catalog.md`` 一一对应，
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

COMMAND_NAME = 'vdc-cluster-analyzer'

SUPPORTED_TERMINALS = ()

CAUSES = [
    {
        'id': '01',
        'group': '阶段一：版本与硬件门槛',
        'desc': '各节点 appversion 不一致',
        'log_kinds': [
            'vdc_log',
        ],
        'patterns': [
            '/sf/etc/appversion',
            '/config/etc/sinfor/ssl/maxrecord\\.ini',
            'rsync://127\\.0\\.0\\.1:\\d+/rootfs/sf/etc/appversion',
        ],
        'recommendation': '真实服务器与分发器**打上相同补丁包**，保证 `appversion` 一致。版本不一致会导致 VDI 服务异常与校验语义错位。',
        'actions': [
            {
                'step': '1',
                'name': '对比各节点 appversion',
                'command': '在各节点执行版本查询（VDC 集群管理/系统信息），记录 `appversion`',
                'expect': '不一致=命中',
            },
            {
                'step': '2',
                'name': '确认补丁包是否一致',
                'command': '核对真实服务器与分发器安装的补丁包列表',
                'expect': '补丁不一致=根因',
            },
            {
                'step': '3',
                'name': '打上相同补丁包',
                'command': '给缺失节点打相同的补丁包并重启服务',
                'expect': '各节点 appversion 一致',
            },
            {
                'step': '4',
                'name': '重新校验集群',
                'command': '重新触发集群数据校验并观察',
                'expect': '校验通过=已解决',
            },
        ],
        'sample': '2026-10-24 11:00:00 rsync: rsync://127.0.0.1:873/rootfs/sf/etc/appversion sync failed',
    },
    {
        'id': '02',
        'group': '阶段一：版本与硬件门槛',
        'desc': '网卡数量不符合版本要求（591 ≥2 / 591R1 一致 / 591R2+ ≥4）',
        'log_kinds': [
            'vdc_log',
        ],
        'patterns': [
            '(网卡|nic|network ?card).*(数量|count).*(不符合|不足|不一致|require)',
            '(正在加载|loading).*(请稍后|网卡|nic)',
            '(591|591R1|591R2).*(网卡|nic)',
        ],
        'recommendation': '按版本补齐网卡：**591 及以前 ≥2；591R1 各节点数量一致；591R2 及以上 ≥4**。**这是「加入集群后一直显示正在加载」的头号原因**。',
        'actions': [
            {
                'step': '1',
                'name': '查版本对应的网卡数量要求',
                'command': '确认 VDC 版本：591 及以前 ≥2；591R1 各节点一致；591R2+ ≥4',
                'expect': '数量不满足=命中（**「加入集群后一直加载」头号原因**）',
            },
            {
                'step': '2',
                'name': '统计各节点网卡数',
                'command': '各节点 `ip -br link` 统计业务网卡数量',
                'expect': '确认实际数量',
            },
            {
                'step': '3',
                'name': '补齐网卡',
                'command': '按版本要求补齐网卡（并确认各节点数量一致）',
                'expect': '数量满足要求',
            },
            {
                'step': '4',
                'name': '重新加入/校验',
                'command': '重新加入集群或重新校验',
                'expect': '集群正常=已解决',
            },
        ],
        'sample': '2026-10-24 11:01:00 vdc cluster: nic count 2 < required 4 (591R2)',
    },
    {
        'id': '03',
        'group': '阶段二：数据校验与同步',
        'desc': '真实服务器开启 acenter 后加入集群，导致长时间数据校验',
        'log_kinds': [
            'vdc_log',
        ],
        'patterns': [
            'acenter.*(开启|enable|on).*(集群|cluster|join)',
            '(集群|cluster).*(加入|join).*(acenter)',
            '(数据校验|verify|checksum).*(长时间|stuck|long)',
        ],
        'recommendation': '**真实服务器开启 acenter 后加入集群会导致校验无法完成**：关闭 acenter 后重新加入。',
        'actions': [
            {
                'step': '1',
                'name': '确认真实服务器是否开了 acenter',
                'command': '在真实服务器上确认 acenter 是否开启',
                'expect': '已开启=命中（校验无法完成）',
            },
            {
                'step': '2',
                'name': '关闭 acenter',
                'command': '关闭 acenter 服务',
                'expect': 'acenter 已关闭',
            },
            {
                'step': '3',
                'name': '重新加入集群',
                'command': '重新执行加入集群操作',
                'expect': '可正常加入',
            },
            {
                'step': '4',
                'name': '观察校验',
                'command': '观察数据校验是否收敛',
                'expect': '校验完成=已解决',
            },
        ],
        'sample': '2026-10-24 11:02:00 vdc cluster: verify data long-running, acenter enabled on real server',
    },
    {
        'id': '04',
        'group': '阶段二：数据校验与同步',
        'desc': '分发器与真实服务器 sysconf.conf 换行符不一致',
        'log_kinds': [
            'vdc_log',
        ],
        'patterns': [
            'sysconf\\.conf',
            'update4-vdi596\\.sh',
            'convert_conf',
        ],
        'recommendation': '统一分发器与真实服务器的 **`sysconf.conf` 换行符**（CRLF vs LF），再重新校验。这是最容易漏的「校验不收敛」原因。',
        'actions': [
            {
                'step': '1',
                'name': '对比换行符',
                'command': '分别取分发器与真实服务器的 `sysconf.conf`，`file` 或 `hexdump` 看 CRLF vs LF',
                'expect': '两者不一致=命中（最易漏的校验不收敛原因）',
            },
            {
                'step': '2',
                'name': '统一换行符',
                'command': '把两侧 `sysconf.conf` 统一为相同换行符',
                'expect': '两侧一致',
            },
            {
                'step': '3',
                'name': '重新校验',
                'command': '重新触发集群数据校验',
                'expect': '校验收敛',
            },
            {
                'step': '4',
                'name': '确认结果',
                'command': '确认节点状态正常、不再反复校验',
                'expect': '集群正常=已解决',
            },
        ],
        'sample': '2026-10-24 11:03:00 /sf/sbin/convert_conf: convert sysconf.conf failed',
    },
    {
        'id': '05',
        'group': '阶段二：数据校验与同步',
        'desc': '集群通信/同步通道不通（校验无法完成）',
        'log_kinds': [
            'vdc_log',
        ],
        'patterns': [
            '(端口转发|port ?forward|iptables).*(丢失|missing|lost|reset)',
            '(8851|8854|8848).*(不通|timeout|refused|unreachable)',
            '(校验|verify|sync).*(无法完成|not ?complete|fail)',
        ],
        'recommendation': '恢复集群间端口转发规则。**8848 在当前版本仍在使用**，它是 apache 集群监听/同步端口（TCP Listen 8848，"Work for clusterd sync"，not_allow_port.xml 标注 "apache集群监听端口"），与 Go 集群端口并存：管理面 8851 / 全量同步 8854 也验 TCP 互通。（旧版 C++ clusterd 同端口 8848 另作 UDP 组播心跳。）通信不通时数据校验永远无法完成。',
        'actions': [
            {
                'step': '1',
                'name': '确认版本并测对应集群端口',
                'command': '分发器与真实服务器互测 `telnet <对端IP> 8848`（apache 集群监听）`8851`/`8854`（Go 管理面/全量同步）；旧版另验 8848 UDP 心跳',
                'expect': '不通=命中（校验永远无法完成）',
            },
            {
                'step': '2',
                'name': '查端口转发规则',
                'command': '检查集群间端口转发规则是否丢失',
                'expect': '规则丢失=根因',
            },
            {
                'step': '3',
                'name': '恢复转发规则',
                'command': '恢复集群间端口转发规则',
                'expect': '集群通道互通',
            },
            {
                'step': '4',
                'name': '重新校验',
                'command': '重新触发校验并观察',
                'expect': '校验完成=已解决',
            },
        ],
        'sample': '2026-10-24 11:04:00 vdc cluster: registry 8851 unreachable, verify not complete',
    },
    {
        'id': '06',
        'group': '阶段二：数据校验与同步',
        'desc': '子网掩码配置不一致导致校验不收敛',
        'log_kinds': [
            'vdc_log',
        ],
        'patterns': [
            '(子网掩码|netmask|mask).*(不一致|mismatch|differ)',
            '(掩码|mask).*(配置|config).*(不同|不一致)',
        ],
        'recommendation': '检查各节点**秘钥与掩码是否一致**（系统设置 → VDC 集群管理 → 集群部署状态），不一致则改成相同配置。',
        'actions': [
            {
                'step': '1',
                'name': '查各节点秘钥与掩码',
                'command': 'VDC 集群管理 -> 集群部署状态，逐节点核对秘钥与子网掩码',
                'expect': '不一致=命中',
            },
            {
                'step': '2',
                'name': '统一配置',
                'command': '把各节点秘钥与掩码改成相同值',
                'expect': '配置一致',
            },
            {
                'step': '3',
                'name': '重新校验',
                'command': '重新触发集群校验',
                'expect': '校验收敛',
            },
            {
                'step': '4',
                'name': '确认集群状态',
                'command': '确认节点在线、校验完成',
                'expect': '集群正常=已解决',
            },
        ],
        'sample': '2026-10-24 11:05:00 vdc cluster: netmask mismatch between dispatcher and real server',
    },
    {
        'id': '07',
        'group': '阶段三：心跳与线程',
        'desc': '分发器与真实服务器心跳超时',
        'log_kinds': [
            'vdc_log',
        ],
        'patterns': [
            # 来自黑匣子 cluster_node 的真实"心跳死掉→节点断开"记录。列名在表头
            # （STATE/HEARTBEAT/ENDPOINT），数据行只含值：健康节点心跳是"3s ago"
            # （秒），故障节点是"27h30m46s ago"（小时级陈旧），且 STATE 值为
            # Disconnected（健康节点是 Ready）。故直接用小时级陈旧时间与
            # Disconnected 锚定数据行。
            r'\d+[dh]\d*m\d*s\s+ago',
            r'Disconnected|断开|离线',
            # 真实节点下线（clusterd.log）：`RemoveNode: node <IP> disconnected`。
            # 注意与例行清理 `DelHeartTimeOutNode: delete N from table`（常带
            # `heartbeat:<n>,` 前缀、含内嵌 TimeOut+Node）区分——前者是节点因断开
            # 被移除（真实掉线），后者是回收表项（例行动作）。故锚定 RemoveNode。
            r'RemoveNode:?\s+node\s+\d+\.\d+\.\d+\.\d+\s+(disconnected|offline|down|移除|断开)',
            # 心跳/节点流断开：
            r'(heartbeat|node|心跳|节点).{0,20}(stream|list|连接).{0,20}(disconnected|断开|failed)',
            # 心跳收发失败：
            r'(recv|receive|read).{0,10}(heartbeat|心跳).{0,30}(fail|error|lost|timeout)',
        ],
        'recommendation': '查 `/sf/log/clusterd/clusterd.log`（新版 Go，5.9.6+）/ `ctrlmod.log`（旧版 C++）中故障时刻的心跳记录；确认网络（apache 集群监听 8848 + Go 管理面 8851 / 全量同步 8854；旧版 8848 另作 UDP 心跳口）与对端负载。**心跳超时是「节点退出」的直接原因，但要看它为什么丢**。**判别「谁下线」要读分发器节点的 `cluster_node`**：真实服务器导出的 `cluster_node` 是该节点本地视图（本节点总自报 alive），看不到自己被判离线的视角，勿当全局视图。',
        'actions': [
            {
                'step': '1',
                'name': '查故障时刻心跳记录',
                'command': '`grep -iE "heartbeat|timeout" clusterd.log 或 ctrlmod.log` 定位故障时刻',
                'expect': '心跳超时=命中（节点退出直接原因）',
            },
            {
                'step': '2',
                'name': '**追问为什么丢**',
                'command': '心跳超时是结果不是原因：查集群通道（apache 8848 + Go 8851/8854）、对端负载、线程；并确认读的是哪台节点的 cluster_node',
                'expect': '定位到丢心跳的原因',
            },
            {
                'step': '3',
                'name': '按原因处置',
                'command': '网络不通→修网络（转 05）；线程打满→转 08；负载高→扩容/减载',
                'expect': '心跳恢复',
            },
            {
                'step': '4',
                'name': '观察稳定性',
                'command': '持续观察 clusterd.log/ctrlmod.log 是否还有心跳超时',
                'expect': '节点稳定在线=已解决',
            },
        ],
        'sample': 'cluster_node snapshot:  6F57C1AF   10.186.255.15:8852   director   27h30m52s ago   27h30m46s ago   27h32m6s   7.0    7.6    No     Disconnected',
    },
    {
        'id': '08',
        'group': '阶段三：心跳与线程',
        'desc': '真实服务器集群线程被打满，无空闲线程处理心跳',
        'log_kinds': [
            'vdc_log',
        ],
        'patterns': [
            '(线程|thread).*(打满|exhaust|full|no ?idle|占满)',
            '(blackbox|cluster).*(thread).*(full|exhaust)',
            '(无空闲线程|no free thread)',
        ],
        'recommendation': '看黑匣子 `/sf/log/blackbox/<日期>/cluster_node` 的 STATE/HEARTBEAT 与线程/资源占用。**线程打满会先让同步变慢、再让心跳丢失、最终被踢出集群**。',
        'actions': [
            {
                'step': '1',
                'name': '查黑匣子节点状态',
                'command': '`查看 /sf/log/blackbox/<日期>/cluster_node 的 STATE/HEARTBEAT 及线程占用`',
                'expect': '线程被打满/心跳陈旧=命中',
            },
            {
                'step': '2',
                'name': '定位占线程的来源',
                'command': '看是哪个操作/任务长期占用集群线程（如大规模同步、备份）',
                'expect': '定位到占线程来源',
            },
            {
                'step': '3',
                'name': '缓解占用',
                'command': '错峰执行高负载任务、扩容节点或减少并发',
                'expect': '线程有空闲',
            },
            {
                'step': '4',
                'name': '观察心跳',
                'command': '确认心跳不再丢失、节点不被踢出',
                'expect': '集群稳定=已解决',
            },
        ],
        'sample': '2026-10-24 11:07:00 vdc cluster: thread pool exhausted, no idle thread for heartbeat',
    },
    {
        'id': '09',
        'group': '阶段三：心跳与线程',
        'desc': '真实服务器连续 10 分钟处于数据校验状态被判离线',
        'log_kinds': [
            'vdc_log',
        ],
        'patterns': [
            # "连续 10 分钟处于数据校验状态被判离线" 的专属锚点：
            # 校验状态持续时间与离线判决语义配对，而非例行的 IPVS 调度操作。
            '(数据校验|data ?verify|checksum|校验).*(10 ?min|十分|ten ?min|long|持续|超过)',
            '(校验|verify|checksum).*(判.*离线|judge.*offline|offline|离线)',
            '(check|校验).*(not ?complete|不收敛|超过 ?10|> ?10 ?min)',
        ],
        # 反向证据：若出现"校验已完成/正常同步"的肯定标记，则"卡在数据校验被判
        # 离线"不成立。例行的 ipvsadm/iom_schedule 调权行不在此列——它们既会
        # 出现在正常也出现在异常场景，不能作为排除依据（否则必然误排）。
        'forbid_patterns': [
            '(数据校验|verify|checksum).*(完成|complete|成功|success)',
            '(sync|全量同步|full ?sync).*(done|完成|ok)',
        ],
        'recommendation': '**连续 10 分钟处于数据校验状态会被判离线**——先解决校验不收敛（见 03/04/05/06），而不是反复重启节点。',
        'actions': [
            {
                'step': '1',
                'name': '**先解决校验不收敛**',
                'command': '确认节点是否连续 10 分钟处于数据校验状态被踢',
                'expect': '是=命中（**不要反复重启节点**）',
            },
            {
                'step': '2',
                'name': '按 03/04/05/06 逐项排查',
                'command': 'acenter、换行符、集群通道（apache 8848 + Go 8851/8854）、秘钥掩码四类逐一核对',
                'expect': '定位到不收敛原因',
            },
            {
                'step': '3',
                'name': '修复不收敛原因',
                'command': '按定位结果修复',
                'expect': '校验可在 10 分钟内完成',
            },
            {
                'step': '4',
                'name': '重新加入集群',
                'command': '修复后重新加入并观察',
                'expect': '节点稳定在线=已解决',
            },
        ],
        'sample': '2026-10-24 11:08:00 vdc cluster: data verify exceeds 10 min, node judged offline',
    },
    {
        'id': '10',
        'group': '阶段四：角色与负载',
        'desc': '分发器重启导致「优先作为分发器但已存在分发器」告警',
        'log_kinds': [
            'vdc_log',
        ],
        'patterns': [
            '(优先|preferred).*(分发器|dispatcher).*(已存在|already ?exist)',
            '(本节点被设为|set as).*(优先|preferred).*(分发器|dispatcher)',
        ],
        'recommendation': '**几乎总是「分发器曾重启」的角色选举副产物**。先确认最近是否重启过分发器，再确认最终分发器角色是否符合预期。',
        'actions': [
            {
                'step': '1',
                'name': '确认最近是否重启过分发器',
                'command': '查分发器的重启记录/启动时间',
                'expect': '刚重启过=命中（角色选举副产物）',
            },
            {
                'step': '2',
                'name': '确认最终分发器角色',
                'command': 'VDC 集群管理确认当前分发器角色是否符合预期',
                'expect': '角色符合预期=仅告警，无需处理',
            },
            {
                'step': '3',
                'name': '角色不符时选举',
                'command': '如角色不符，按集群管理流程重新选举分发器',
                'expect': '分发器角色正确',
            },
            {
                'step': '4',
                'name': '确认告警消失',
                'command': '确认「已存在分发器」告警不再出现',
                'expect': '告警消除=已解决',
            },
        ],
        'sample': '2026-10-24 11:09:00 vdc cluster: 本节点被设为优先作为分发器，集群中已存在分发器',
    },
    {
        'id': '11',
        'group': '阶段四：角色与负载',
        'desc': 'maxrecord.ini 只在分发器修改，真实服务器未同步导致 VDI 服务异常',
        'log_kinds': [
            'vdc_log',
        ],
        'patterns': [
            '/config/etc/sinfor/ssl/maxrecord\\.ini',
            'CONFFILE',
            'maxrecord',
        ],
        'recommendation': '`maxrecord.ini` 在分发器修改后**必须在真实服务器同步修改**，否则 VDI 服务异常。',
        'actions': [
            {
                'step': '1',
                'name': '确认 maxrecord.ini 是否只在分发器改过',
                'command': '对比分发器与真实服务器的 `maxrecord.ini`',
                'expect': '只有分发器改过=命中',
            },
            {
                'step': '2',
                'name': '同步到真实服务器',
                'command': '把分发器上的 `maxrecord.ini` 同步到所有真实服务器',
                'expect': '各节点一致',
            },
            {
                'step': '3',
                'name': '重启 VDI 服务',
                'command': '重启相关 VDI 服务使配置生效',
                'expect': '服务正常',
            },
            {
                'step': '4',
                'name': '确认无异常',
                'command': '观察 VDI 服务是否还有异常',
                'expect': '服务正常=已解决',
            },
        ],
        'sample': '2026-10-24 11:10:00 CONFFILE /config/etc/sinfor/ssl/maxrecord.ini open failed',
    },
    {
        'id': '12',
        'group': '阶段四：角色与负载',
        'desc': '负载不均衡（判定：真实服务器 IP 与分发器 IP 都能登录即正常）',
        'log_kinds': [
            'vdc_log',
        ],
        'patterns': [
            # 真实 ipvs 数据行（非列头）：某真实服务器带数字权重、且在转发活跃
            # 连接（转发方式 Masq/Route/Tunnel）。ipvsadm 列头
            # `-> RemoteAddress:Port Forward Weight ActiveConn InActConn` 是纯
            # 文本、不含转发方式与数值，不会命中——从而避免"每个集群都有的列头
            # 即恒真"的假阳性。只有真正在下发活动的带权 RS 行才算证据。
            # 注意：不得匹配 ipvs 调度配置行 `TCP <VIP>:<port> wlc persistent`
            # （每个集群的 blackbox 快照都有，与均衡/不均衡无关），否则零流量
            # 集群（无 RS 数据行或全部 ActiveConn=0）也会恒真。
            r'^\s*->\s+\S+:\d+\s+(Masq|Route|Tunnel)\s+\d+\s+[1-9]\d*',
            r'(不均衡|imbalance|uneven|load\s*balance).{0,30}(异常|fail|不均|悬殊)',
        ],
        # 单条 RS 行的 weight/ActiveConn 是中性信息，能否据此判"不均衡"取决于
        # 节点间的横向对比（本框架按行匹配无法跨行比较），因此 absent 只守一个
        # 保险：若日志明示各节点已均衡（出现"均衡/balanced/normal"字样）即排除。
        'absent_patterns': [
            '(weight|权重|连接).*(均衡|balanced|normal|正常)',
        ],
        'recommendation': '**分别用真实服务器 IP 和分发器 IP 登录，都能正常登录即负载均衡正常**。`ipvsadm -L` 看权重是辅助，不要仅凭权重判故障。判定根因还需结合 `blackbox/<date>/cluster` 的 ipvs 快照：若某节点 weight 较高而 ActiveConn≈0（其它节点连接满载），即为不均衡。',
        'actions': [
            {
                'step': '1',
                'name': '按判定标准验证',
                'command': '分别用真实服务器 IP 与分发器 IP 登录，确认都能正常登录',
                'expect': '两者都能登录=负载均衡正常（不要仅凭权重判故障）',
            },
            {
                'step': '2',
                'name': '查 ipvsadm 权重（辅助）',
                'command': '`ipvsadm -L` 查看各真实服务器权重',
                'expect': '权重明显异常=进一步排查',
            },
            {
                'step': '3',
                'name': '确认节点健康状态',
                'command': '确认各真实服务器节点在线、未处于校验/离线',
                'expect': '有不健康节点=根因',
            },
            {
                'step': '4',
                'name': '处置后复测',
                'command': '修复不健康节点后再次按双 IP 登录验证',
                'expect': '双 IP 均可登录=已解决',
            },
        ],
        'sample': '  -> 10.0.0.11:443            Masq    2760   867     3739',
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