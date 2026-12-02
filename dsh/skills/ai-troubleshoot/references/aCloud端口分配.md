---
created: 2026-05-22
source: https://wiki.sangfor.com/pages/viewpage.action?pageId=109066924
source-id: "109066924"
type: reference
tags:
  - 端口分配
  - 架构
  - aCloud
  - 基础架构
parent: 04.架构看护
---

# aCloud端口分配

> 来源：Confluence VT 空间 - 04.架构看护
> 版本：v99 | 最后更新：2026-05-22
> 补充：基于 vn-blackbox LOG_tcpstat.txt / LOG_udpstat.txt 实际端口监听数据完善

---

## 端口分配原则

1. **端口统一由XXXXX进行分配管理，禁止随便自己定义端口，所有对端口的改动需要征询XXXX意见**
2. 开源服务禁止使用默认端口，避免被攻击和漏洞扫描工具扫描，采用端口号为默认端口号+10000（如 MySQL 默认 3306 → 使用 13306）
3. 自研服务统一采用 **20000~30000** 区间，每个模块（可能有多个服务）统一分配10个端口，便于扩展（如 20000~20009 为同一个模块的端口区间）
4. 同部门划分端口区间：
   - **aCloud**：[20000, 22000)
   - **VN**：[22000, 24000)
   - **VS**：[24000, 26000)
   - **中台**：[26000, 30000)
5. 如需划分一段连续区间作为动态端口，可以不在上面范围内，单独协商
6. 针对历史问题，可能出现与上面规则冲突的情况，需要尊重历史事实，新增端口需要跳过已使用的，避免冲突

---

## 端口分配表

> **绑定网口说明**：`0.0.0.0` = 所有接口（外部可访问）；`127.0.0.1` = 仅本地回环（集群内部）；`::` = 所有接口(IPv6)；`集群IP` = 仅集群网络

| From | End | Others | 服务名 | 归属 | 服务描述 | 协议 | 绑定网口 | 是否加密 | 服务语言 | 防火墙规则 | 变更记录 | 模块责任人 |
|------|-----|--------|--------|------|----------|------|----------|----------|----------|------------|----------|------------|
| 22 | | | sshd | 开源 | SSH服务 | SSH | :: (所有) | | C | | | |
| 53 | 54 | | dnsd | VT | 用于模拟多个VR的本地服务，负责回复DNS，做DNS代理 | UDP | 所有 | | C | | | |
| 58 | | | networkd | VN | 负责网络配置下发的总核之一 | | | | C | | | |
| 80 | | | apache2 | 开源 | Apache HTTP服务 | HTTP | :: (所有) | | C | | | |
| 85 | | 20486 | vtpdaemon | VT | 核心业务服务（打杂） | TCP | 127.0.0.1 | | Perl | | 2025/10/10：HCI6.12.0架设部新增vtpdaemon-proxy（流控服务）接管86端口，vtpdaemon使用85和20486端口 | |
| 86 | | 20483 | vtpdaemon-proxy | 架设 | vtpdaemon的http和rpc api代理，用于api流控 | TCP | 127.0.0.1 | | Go | | 2025/10/10：HCI6.12.0架设部新增vtpdaemon-proxy（流控服务）接管86端口，并通过20483提供HTTP接口 | |
| 111 | | 900 | rpcbind | 开源 | NFS相关 | TCP&UDP | :: (所有) | | | | | |
| 123 | | | ntpd | 开源 | 时间同步 | UDP | 所有 | | C | | | |
| 139 | | 445 | smbd | 开源 | Samba服务（用于提供存储文件浏览） | TCP | | | | | | |
| 161 | | | snmpd | 开源 | SNMP网络监控服务 | UDP | 127.0.0.1 | | C | | | |
| 179 | 179 | | bgp容器 | 开源 | bgp容器中bgp进程 | TCP | | | C | | 2023/4/3: 6.10.0版本 | |
| 443 | | 4480/4481/4433 | sangfor-waf | VT | WAF防火墙(ngswaf) | HTTPS | :: (所有) | Y | C/lua | | 2020/3/12：aCloud6.0.3使用4433端口作为SDK端口；6.12.0升级为ngswaf | |
| 514 | | | rsyslogd | 开源 | syslog服务器 | UDP | :: (所有) | | C | | 2020/3/24：aCloud5.9.0R6新增 | |
| 547 | | | dhcp | VN | DHCP服务 | UDP | 集群IP | | | | | |
| 980 | | | 未知 | VS | | TCP | | | | | | |
| 1984 | | | comm_proxy_svr | VT | 用于转发serial_proxy发送过来的串口数据 | TCP | 0.0.0.0 (所有) | | C++ | | | |
| 2010 | 2011 | | corosync | 开源 | 集群通信 | TCP&UDP | 集群IP | | C | | | |
| 2049 | | 5049 | glusterfs | VS | GlusterFS存储 | TCP | | | C | | | |
| 2181 | | 2181/2888/3888 | zookeeper | VS | Zookeeper集群管理 | TCP | | | Java | | | |
| 3080 | 3081 | | uwsgi | VS | vs api网关 | TCP | 0.0.0.0 (所有) | | C | | 2018: 303版本，3081端口是670版本加入 | |
| 3260 | 3263 | | iscsid | 开源 | 对外提供ISCSI服务 | TCP | | | C | | | |
| 4000 | | | p2vsvr | VT | p2v负责接收迁移请求 | TCP | 0.0.0.0 (所有) | | C++ | | | |
| 4001 | | | p2vsvr | VT | p2v迁移UDP通信 | UDP | 0.0.0.0 (所有) | | C++ | | | |
| 4002 | | | p2vagt | VT | p2v代理 | TCP | 0.0.0.0 (所有) | | C++ | | | |
| 4099 | | | hf_service | VT | 新主机发现服务 | UDP | 所有 | | C | | | |
| 4100 | 4200 | 4150/4153 | iolog_server | VT-灾备 | IO日志同步,IOLOG传输服务（集群内使用） | TCP | 0.0.0.0 (所有) | | C | | | |
| 4100 | 4200 | 4151/4152 | rsyncd | VT-灾备 | 文件同步（容灾、备份）（集群内使用） | TCP | | | C | | | |
| 4152 | | | dr_rsyncd | VT-灾备 | 灾备rsync服务 | TCP | | | C | | | |
| 4100 | 4200 | 4100-4131 | squid | VT-灾备 | 代理服务（容灾），集群内通过443端口转发 | SSL | | | C | | | |
| 4430 | | 80/44330/4488 | apache2 | 开源 | Apache服务（运行Perl脚本） | HTTP | 127.0.0.1 | | C | | | |
| 4433 | | | sangfor-waf | VT | WAF SDK端口 | HTTPS | :: (所有) | Y | C/lua | | | |
| 4480 | | | sangfor-waf | VT | WAF监听端口 | TCP | :: (所有) | Y | C/lua | | | |
| 4481 | | | vmware-console-proxy | VT | VMware虚拟机控制台代理 | SSL | 所有 | Y | C | | | |
| 4488 | | | apache2 | 开源 | Apache HTTPS代理 | HTTP | 0.0.0.0 (所有) | | C | | | |
| 4898 | | | vtp-vmstatusd | VT | 虚拟机状态服务 | | 127.0.0.1 | | Perl | | | |
| 5500 | 5699 | | spice | VT | ~~虚拟机Spice~~ | TCP | | | C | 2021/8/4：6.7.0废弃，重新划分新区间13500-13999 | |
| 5700 | 6100 | | vnc | VT | ~~Qemu VNC~~ | TCP | | | C | 2021/8/4：6.7.0废弃，重新划分新区间14000-14499 | |
| 6101 | 6200 | | vncws | VT | ~~Qemu VNC(Websocket)~~ | TCP | | | C | 2021/8/4：6.7.0废弃，重新划分新区间14500-15000 | |
| 6162 | | | host_proxy | VT | 主机与主机，主机与虚拟机等互相通信的代理服务 | UDP | 集群IP | | C | | | |
| 6379 | | | redis-server | 开源 | Redis缓存数据库 | TCP | 0.0.0.0 (所有) | | | | | |
| 6666 | | | cluster_task_manager(nc) | VT | 用于报表服务中的nfs服务 | TCP | 0.0.0.0 (所有) | | Bash | | | |
| 7001 | 7019 | | 热迁移(kvm) | VT | 虚拟机热迁移端口 | TCP | 集群IP | | C | | | |
| 7329 | | | cdp-main | VT-灾备 | 提供CDP服务HTTP接口，接受和转发复杂请求，处理简单请求（集群内使用） | HTTP | 0.0.0.0 (所有) | | Python | | | |
| 8001 | | | quick-browse | VT-灾备 | 针对备份数据（备份和IO日志）快速找回相关文件（集群内使用） | TCP | 0.0.0.0 (所有) | | Python | | | |
| 8002 | | | proxy_mgr-main | VT-灾备 | 提供容灾代理服务HTTP接口（集群内使用） | HTTP | 0.0.0.0 (所有) | | Python | | | |
| 8749 | | | vtp-backup | VT-灾备 | vmware虚拟机备份（集群内使用） | HTTP | 127.0.0.1 | | Python | | | |
| 8787 | | | smssp | VT | 短信 | TCP | 所有 | | C++ | | | |
| 9999 | | 19999 | hssoproxy | VT | 单点登录 | TCP | 127.0.0.1 | | C | | | |
| 10000 | 10001 | | vtplogd | VT | 操作和告警日志服务 | HTTP | 0.0.0.0 (所有) | N | Perl | | | |
| 10003 | | | sf_license_agent | VT | 许可证代理服务 | TCP | 127.0.0.1 | | C | | | |
| 10005 | | | vtpperlproxy | VT | 所有Perl程序的父进程 | HTTP | 127.0.0.1 | | Perl | | | |
| 10248 | 10255 | | kubelet | 开源 | Kubernetes kubelet | HTTP | 127.0.0.1 | | Go | | | |
| 10809 | 10900 | | nbdp2v | VT | | TCP | 所有 | | C | | | |
| 11020 | 11021 | | diagfix-server | LMT | 主机诊断修复服务（11021暂未启用，保留端口） | HTTPS | 所有 | Y | Go | 无 | 2025/10/17: 6.12.0版本 | |
| 11022 | | | acli-container sshd | LMT | aCLI排障服务安全容器SSH端口 | SSH | / | / | C | 无 | 2025/10/17: 6.12.0版本 | |
| 12181 | 12183 | 12188/18080 | zookeeper | VT | Zookeeper集群管理 | TCP | :: (所有) | | Java | | 2020/3/12: aCloud6.0.6新增，18080是绑定回环口 | |
| 13306 | | | mysqld | 开源 | MySQL数据库 | TCP | :: (所有) | | C | | | |
| 13500 | 13999 | | spice(kvm) | VT | 虚拟机Spice协议 | TCP | 0.0.0.0 (所有) | | C | 2021/8/4：6.7.0加入，取代旧范围支持更多虚拟机 | |
| 14000 | 14499 | | vnc(kvm) | VT | Qemu VNC | TCP | 0.0.0.0 (所有) | | C | 2021/8/4：6.7.0加入，取代旧范围支持更多虚拟机 | |
| 14500 | 15000 | | vncws(kvm) | VT | Qemu VNC (Websocket) | TCP | 0.0.0.0 (所有) | | C | 2021/8/4：6.7.0加入，取代旧范围支持更多虚拟机 | |
| 15001 | | | mgmt-node-agent | VT | 管理节点代理 | TCP | 0.0.0.0 (所有) | | Go | | | |
| 17000 | 17010 | | temporal | 开源 | 异步任务框架svr端 | GRPC | | | Go | | 2022/2/17：680版本 | |
| 17011 | | | galactic | VT | 提供temporal相关http服务 | HTTP | :: (所有) | | Go | | 2022/2/17：680版本 | |
| 18812 | | | rpyc_daemon | VS | Python执行服务 | TCP | 0.0.0.0 (所有) | | C | | | |
| 19091 | | | prometheus(pushgateway) | VT | Prometheus的pushgateway服务端口，开源为9091，按公司要求调整为19091 | HTTPS | | | Go | | 2021/5/21: HCI6.7.0 | |
| 19100 | | | exporter | VT | Prometheus exporter | HTTP | :: (所有) | | Go | | | |
| 20000 | 20009 | | dashboard/portal-service | VT | Portal服务 | HTTP | | | Go | | 2021/8/11: CBSP | |
| 20009 | | | portal-service | VT | Portal服务HTTP端口 | HTTP | 127.0.0.1 | | Go | | | |
| 20010 | 20019 | | vmdisk | VT | 磁盘管理服务 | TCP | 0.0.0.0 (所有) | | Python | | | |
| 20010 | | | vmdisk-server | VT | 磁盘管理HTTP服务 | HTTP | 0.0.0.0 (所有) | | Go | | 2025/11/12：volume-server(http/20210) | |
| 20011 | | | vmdisk-agent | VT | 磁盘管理Agent服务 | TCP | 0.0.0.0 (所有) | | Go | | 2025/11/12：volume-agent(http/20211) | |
| 20020 | 20029 | 15001 | mgmt-cluster-service / mgmt-node-agent | VT | 新主机管理服务 | TCP | | | Python | | | |
| 20030 | 20039 | | vm-service(vm-manager) | VT | 新虚拟机管理服务，存储快照/外部快照/无代理/备份复制 | TCP | 0.0.0.0 (所有) | | Python | | | |
| 20040 | 20049 | | backup-service(vm-backup) | VT | 备份服务 | TCP | 0.0.0.0 (所有) | | Python | | | |
| 20050 | 20059 | | sdnagentd | VN | SDN控制器 | TCP | | | C | | | |
| 20060 | 20069 | | vtp-ups | VT | UPS监控管理 | TCP | 0.0.0.0 (所有) | | Python | | | |
| 20070 | 20079 | | scenter | VT | | TCP | | | Python | | | |
| 20080 | 20089 | | api-service(20080) / graphQL(20081) / AK/SK(20082) | VT | 提供SDK的服务 | HTTP | | | Python/Go | | 2021/8/21: graphQL端口20081; 2021/8/30: AK/SK认证使用端口20082 | |
| 20082 | | | authsvc | VT | AK/SK认证服务 | HTTP | 127.0.0.1 | | Go | | | |
| 20090 | 20099 | | zk-service(zk-managerd) | VT | Zookeeper集群管理 | TCP&UDP | 127.0.0.1/0.0.0.0 | | Python | | | |
| 20100 | 20109 | | mysql-manager | VT | MySQL集群管理服务 | TCP | :: (所有) | | Go | | | |
| 20110 | 20119 | | docker-cmd-proxy | VT | Docker命令代理 | HTTP | lo | | Python | | | |
| 20120 | 20129 | | acloud-keeper | VT | 宿主机看护容器的服务 | HTTP | lo | | Python | | | |
| 20130 | 20139 | | cop-client | VT | 自动升级服务 | HTTP | | | Go | | 2020 HW，所有历史版本JG补丁包都有该服务 | |
| 20140 | 20149 | | status-center | VT | 状态中心 | HTTP | | | Go | | 2020/10/23: 6.7.0重构版本 | |
| 20150 | 20159 | | res-notifier | VT | 资源配置通知服务 | HTTP | | | Go | | 2021/1/22: 6.7.0重构版本 | |
| 20160 | 20168 | | scheduler和policy | VT | 调度中心模块，分两个服务：scheduler和policy | HTTPS | | | Go | | 2021/4/27: 6.7.0重构版本 | |
| 20170 | 20179 | | service-monitor | VT | 服务监控 | TCP | :: (所有) | | Go | | 2021/6/17: 6.7.0 | |
| 20180 | 20189 | | vmtools-api | VT | VMTools API，包括Host端的端口和Guest端的端口 | HTTP&HTTPS | :: (所有) | | Go | | 2021/8/9: CBSP版本 | |
| 20183 | | | G2HProxy | VT | 串口代理通道(Guest to Host) | TCP | 127.0.0.1 | | Go | | | |
| 20185 | | | VMToolsHostAgent | VT | VMTools主机代理 | HTTP | :: (所有) | | Go | | | |
| 20188 | | | G2HProxy | VT | 串口代理通道(Guest to Host) | TCP | 127.0.0.1 | | Go | | | |
| 20190 | 20199 | | rrd-adapter | VT | 报表服务RRD | HTTP | lo | | Go | | 2021/8/23: 6.7.0重构版本 | |
| 20200 | 20209 | | G2HProxy | VT | 串口代理通道 | TCP | 127.0.0.1 | | Go | | 2021/12/21: CBSP版本 | |
| 20210 | 20219 | | volume | VT | 虚拟机镜像管理服务 | TCP | | | Go | | 2021/12/27：680版本; 2025/11/12：volume-server(http/20210); volume-agent(http/20211) | 苏伦俊 |
| 20220 | 20229 | | host-agent(host-agentd) | VT | 宿主机代理服务 | HTTP | 127.0.0.1 | | Go | | 2022/01/14：680版本 | |
| 20230 | 20239 | | upgrade-frame | VT | 升级框架服务 | HTTP | | | Go | | 2022/01/17：680版本 | |
| 20240 | 20249 | | cloudevents | VT | 事件中心（包括订阅者）| HTTP | 127.0.0.1 | | Go | | 2022/01/17：680版本 | |
| 20242 | | | udevevent-sub | VT | udev事件订阅服务 | HTTP | 127.0.0.1 | | Go | | | |
| 20243 | | | ce-redis-server | VT | 事件中心Redis服务 | HTTP | 127.0.0.1 | | Go | | | |
| 20244 | | | multipath-clo | VT | 多路径监控客户端 | HTTP | 127.0.0.1 | | Go | | | |
| 20250 | 20259 | | octopus | LMT | 云端管家的采集插件（cluster_octopus和octopus） | HTTP | | | Go | | 2022/4/21：云端管家 | |
| 20260 | 20269 | | alert-push | VT | 告警推送服务 | HTTP | | | Go | | 2022/09/14：690版本 | |
| 20270 | 20279 | | commercial_crypto_server | VT | 商密模块服务 | HTTP | 0.0.0.0 (所有) | | Perl | | 2022/10/19：690版本 | |
| 20280 | 20289 | | zta-passport | VT | 安全兜底token | UDP | | | C | | 2023/02/03：690版本 | |
| 20300 | 20309 | | sfpkgrest | LMT | 在线补丁升级服务 | HTTP | | | Go | | 2023/10/31:6100版本 | |
| 20310 | 20319 | | sfcsmserver | VT | 加密卡密钥管理服务 | TCP | | | C | | 2024/06/04：6110涉密版本 | |
| 20443 | | | sangfor_waf | VT | ngswaf监听的本地https端口，用于适配443端口私有协议 | HTTPS | lo | | C/lua | | 2025/5/19 6.12.0升级sangfor_waf到ngswaf时添加 | |
| 20480 | | | loadman | 架设 | 主机CPU资源过载保护服务 | HTTPS | lo | | Go | | 2025/10/10：HCI6.12.0架设部新增服务 | |
| 20486 | | | vtpdaemon | VT | vtpdaemon流控端口 | TCP | 127.0.0.1 | | Perl | | 2025/10/10：vtpdaemon-proxy接管86端口后新增 | |
| 21000 | 21009 | | conductor | VT | 虚机生命周期管理服务 | HTTPS | 21001 | | Go | | 2023/07/28：610版本，NG架构 | |
| 21001 | | | vmman(conductor) | VT | 虚机生命周期管理GRPC | GRPC | :: (所有) | | Go | | | |
| 21003 | | | domino(vmman) | VT | 虚拟机配置管理 | GRPC | :: (所有) | | Go | | 2023/07/28：610版本，NG架构 | |
| 21006 | | | task-throttler | VT | 虚机任务节流器 | HTTPS | | | Go | | | |
| 21010 | 21019 | | haman | VT | HA服务（6.10.0 golang重构） | HTTPS | | | Go | | 2023/06/20：610版本，NG架构 | |
| 21013 | | | linkman | VT | 串口代理管理服务 | HTTP | 127.0.0.1 | | Go | | | |
| 21222 | | | sshd-ops | 开源 | skyops远程运维HCI期间开启的ssh服务，运维完成则会关闭 | SSH | 主机管理口 | Y | C | | 2025/07/23：6.12.0版本 | |
| 21520 | 21529 | | vdiskman | VT | 虚拟机磁盘管理服务 | RPC | | | Go | | 2023/07/28：610版本，NG架构 | |
| 21570 | 21579 | | 虚拟机演进模块prometheus | VT | 虚拟机演进相关服务中prometheus服务端口 | TCP | | | Go | | 2025.04.24，6.12.0版本 | |
| 22016 | | | vn-operation | VN | VN运维操作服务 | TCP | 127.0.0.1 | | Go | | | |
| 22050 | | | sshd-platform | VN | VN平台SSH服务 | SSH | :: (所有) | | C | | | |
| 22340 | | | node.js | VS | | TCP | | | NodeJS | | | |
| 22346 | | | sshd(asv_sshd) | 开源 | 宿主机SSH服务 | SSH | :: (所有) | | C | | | |
| 23000 | | | vn-manager-agent | VN | VN管理代理 | TCP | 127.0.0.1 | | Go | | | |
| 23010 | | | vn-lcp | VN | VN LCP服务 | TCP | 127.0.0.1 | | Go | | | |
| 23020 | | | vn-operation | VN | VN运维操作服务 | TCP | 0.0.0.0 (所有) | | Go | | | |
| 23021 | | | vn-operation(worker) | VN | VN运维操作worker进程 | TCP | 0.0.0.0 (所有) | | Go | | | |
| 23030 | 23031 | | vn-node-agent | VN | VN节点代理 | TCP | 0.0.0.0 (所有) | | Go | | | |
| 23040 | 23042 | | vn-forward | VN | VN转发服务(多进程) | TCP | 0.0.0.0 (所有) | | Go | | | |
| 23080 | | | vn-bgp-redis | VN | VN BGP Redis服务 | TCP | 0.0.0.0 (所有) | | Go | | | |
| 23333 | | | 未知 | VS | | TCP | | | | | | |
| 24001 | | | lsud | 中台 | 硬件屏蔽层服务 | TCP | | | Go | | 2025/11/06: 6.12.0版本 | |
| 24002 | | | hostd | 中台 | 硬件屏蔽层服务 | TCP | | | Go | | 2025/11/06: 6.12.0版本 | |
| 24007 | 24017 | | glusterd | VS | VS的GlusterFS服务 | TCP | 0.0.0.0 (所有) | | C | | | |
| 24090 | | | iptables-manager | VN | iptables规则管理服务 | TCP | :: (所有) | | Go | | | |
| 24020 | 24024 | | mds-lba, mds-sit-fp | VS | vs去重删压缩元数据服务 | TCP | | | C++ | | 2020/6/9: VS3.1 | |
| 25020 | 25021 | | mongodb | VS | vs_mongodb，其中一个端口给隐藏节点用 | TCP | | | C++ | | 2020/6/9: VS3.1 | |
| 25022 | | | sshd(vs_sshd) | VS | VS容器sshd | SSH | :: (所有) | | C | | 2022/3/2: 680版本 | |
| 25030 | | | vs_upgrade_agent | VS | 升级agent服务 | TCP | | | C | | 2022/5/30: 680版本 | |
| 33035 | | | mgmt-node-agent(grpc) | VT | 管理节点代理gRPC端口 | TCP | 127.0.0.1 | | Go | | | |
| 38465 | 38470 | | NFS | VS | | TCP | | | C | | | |
| 40809 | 40824 | | qemu-nbd | VT-灾备 | 无代理备份（对外开放） | TCP | 所有 | Y/N | C | | 2023/4/3: 6.10.0版本 | |
| 40825 | 41032 | | qemu-nbd-real | VT-灾备 | 本地备份（集群内使用） | TCP | 0.0.0.0 (所有) | | C | | | |
| 42000 | 42999 | | squid | VT-灾备 | 低成本容灾squid新增端口，每租户一个端口（集群内使用） | TCP | | | C | | 2025/3/25：6.11.1版本 | |
| 44330 | | | sf-openapi | VT | 开放API服务 | HTTP | 127.0.0.1 | | Go | | | |
| 49152 | 50176 | | 未知 | VS | | TCP | | | | | | |
| 51337 | | | 未知 | VS | | TCP | | | | | | |
| | | | rpc.mount | 开源 | NFS相关（600-1024及3W以后随机端口） | TCP&UDP | | | | | | |
| | | | rpc.statd | 开源 | NFS相关（600-1024及3W以后随机端口） | TCP&UDP | 0.0.0.0/:: | | | | | |

> **注意**：请按端口顺序插入到表格中以便阅读，不要在最后面追加。请在备注中写明修改日期、版本、引入模块责任人等信息。

---

## VN 端口详细分配 (22000~24000)

基于 vn-blackbox LOG_tcpstat.txt/LOG_udpstat.txt 实际监听数据整理：

| From | End | 服务名 | 服务描述 | 协议 | 绑定网口 |
|------|-----|--------|----------|------|----------|
| 22016 | | vn-operation | VN运维操作服务(control) | TCP | 127.0.0.1 |
| 22050 | | sshd-platform | VN平台SSH服务 | SSH | :: (所有) |
| 23000 | | vn-manager-agent | VN管理代理 | TCP | 127.0.0.1 |
| 23010 | | vn-lcp | VN LCP服务 | TCP | 127.0.0.1 |
| 23020 | | vn-operation | VN运维操作服务(data) | TCP | 0.0.0.0 (所有) |
| 23021 | | vn-operation-worker | VN运维操作worker进程 | TCP | 0.0.0.0 (所有) |
| 23030 | 23031 | vn-node-agent | VN节点代理(主+备) | TCP | 0.0.0.0 (所有) |
| 23040 | | vn-forward-server | VN转发服务 | TCP | 0.0.0.0 (所有) |
| 23041 | | vn-forward-server-ext | VN转发扩展服务 | TCP | 0.0.0.0 (所有) |
| 23042 | | vn-forward-server-ext2 | VN转发扩展服务2 | TCP | 0.0.0.0 (所有) |
| 23080 | | vn-bgp-redis | VN BGP Redis服务 | TCP | 0.0.0.0 (所有) |
| 24090 | | iptables-manager | iptables规则管理服务 | TCP | :: (所有) |

> **注意**：23021 端口的 vn-operation-worker 是多进程模型，实际运行时会产生多个worker进程监听同一端口。

---

## 动态端口说明

以下端口为服务运行时动态分配的临时端口（非固定分配），排查时可参考：

| 端口范围 | 服务名 | 说明 |
|----------|--------|------|
| 33035 | mgmt-node-agent | 管理节点代理gRPC内部通信端口 |
| 33175 | mysql-manager | MySQL管理内部通信端口 |
| 33931, 36771, 41655 | zk-managerd | ZK管理内部通信端口 |
| 33937, 36751, 39239 | proxy_mgr-main | 代理管理内部通信端口 |
| 34375, 35317, 35731, 35787, 36291, 37513, 37681, 38335, 39165, 39483, 40013, 40071, 40623, 40807, 41371, 43241, 43319, 43473, 43593, 43761, 43825, 44949 | cdp-main | CDP服务多实例内部通信端口 |
| 34501, 42645, 44377 | vmdisk-server/agent | 磁盘管理内部通信端口 |
| 34949, 40737, 45773 | vn-forward-se | VN转发内部通信端口 |
| 35861, 38111 | vn-manager-agent | VN管理代理内部通信端口 |
| 36221, 37767 | vm-backup-perceptor | 备份感知内部通信端口 |
| 36281, 43337, 43413, 44123 | quick-browse | 快速浏览内部通信端口 |
| 36291 | cdp-main | CDP内部通信 |
| 36695 | vn-operation-worker | VN操作worker内部端口 |
| 37025, 39463, 46875 | vn-node-agent | VN节点代理内部通信端口 |
| 37295, 33799, 40919, 45177 | vm-manager-agent | VM管理代理内部通信端口 |
| 37515, 37719, 35073, 41769, 43443 | vtp-backup | 备份服务内部通信端口 |
| 38587, 38725, 38775 | containerd/containerd-squid | 容器运行时内部端口 |
| 39021, 44145 | G2HProxy | 串口代理内部通信端口 |
| 39517, 46861 | vn-operation | VN操作内部通信端口 |
| 39979, 45161 | vm-backup-agent | 备份Agent内部通信端口 |
| 41125, 38355 | cdp-compute | CDP计算内部通信端口 |
| 42047, 45511 | vn-reporter | VN报表内部通信端口 |
| 42971, 35613, 44330 | sf-openapi | 开放API内部通信端口 |

---

## 端口与服务快速查找索引

排障时根据端口号快速定位服务：

### 按端口号查找

| 端口 | 服务 | 描述 |
|------|------|------|
| 22 | sshd | SSH服务 |
| 80 | apache2 | Apache HTTP |
| 85 | vtpdaemon | 核心业务服务 |
| 86 | vtpdaemon-proxy | API流控代理 |
| 111 | rpcbind | NFS RPC |
| 161 | snmpd | SNMP监控 |
| 443 | sangfor_waf | WAF防火墙 |
| 514 | rsyslogd | Syslog服务 |
| 1984 | comm_proxy_svr | 串口转发 |
| 2010 | corosync | 集群通信 |
| 3080 | uwsgi | VS API网关 |
| 4000 | p2vsvr | P2V迁移 |
| 4002 | p2vagt | P2V代理 |
| 4150 | iolog_server | IO日志传输 |
| 4151 | rsyncd | 文件同步 |
| 4152 | dr_rsyncd | 灾备rsync |
| 4430 | apache2 | Apache(Perl) |
| 4433 | sangfor_waf | WAF SDK |
| 4480 | sangfor_waf | WAF监听 |
| 4488 | apache2 | Apache HTTPS代理 |
| 6379 | redis-server | Redis缓存 |
| 6666 | nc | NFS报表 |
| 7001 | kvm | 热迁移 |
| 7329 | cdp-main | CDP服务 |
| 8001 | quick-browse | 备份浏览 |
| 8002 | proxy_mgr-main | 容灾代理 |
| 8749 | vtp-backup | VMware备份 |
| 9999 | hssoproxy | 单点登录 |
| 10000 | vtplogd | 日志服务 |
| 10003 | sf_license_agent | 许可证代理 |
| 10005 | vtpperlproxy | Perl进程管理 |
| 10248 | kubelet | K8s kubelet |
| 12181 | zookeeper(VT) | ZK集群管理 |
| 13306 | mysqld | MySQL数据库 |
| 13500 | kvm(spice) | Spice协议 |
| 14000 | kvm(vnc) | VNC协议 |
| 14500 | kvm(vncws) | VNC Websocket |
| 15001 | mgmt-node-agent | 管理节点代理 |
| 17011 | galactic | Temporal HTTP |
| 18812 | rpyc_daemon | Python执行 |
| 19100 | exporter | Prometheus |
| 19999 | hssoproxy | 单点登录(备) |
| 20009 | portal-service | Portal服务 |
| 20010 | vmdisk-server | 磁盘管理HTTP |
| 20011 | vmdisk-agent | 磁盘管理Agent |
| 20030 | vm-manager | VM管理服务 |
| 20040 | vm-backup | 备份服务 |
| 20060 | vtp-ups | UPS监控 |
| 20082 | authsvc | AK/SK认证 |
| 20090 | zk-managerd | ZK管理 |
| 20100 | mysql-manager | MySQL管理 |
| 20170 | service-monitor | 服务监控 |
| 20183 | G2HProxy | 串口代理 |
| 20185 | VMToolsHostAgent | VMTools代理 |
| 20200 | G2HProxy | 串口代理通道 |
| 20210 | volume-server | 镜像管理HTTP |
| 20211 | volume-agent | 镜像管理Agent |
| 20220 | host-agentd | 宿主机代理 |
| 20240 | cloudevents | 事件中心 |
| 20242 | udevevent-sub | udev事件订阅 |
| 20243 | ce-redis-server | 事件中心Redis |
| 20244 | multipath-clo | 多路径客户端 |
| 20270 | commercial_crypto | 商密模块 |
| 21001 | vmman(conductor) | VM生命周期管理 |
| 21013 | linkman | 串口代理管理 |
| 22016 | vn-operation | VN运维(控制) |
| 22050 | sshd-platform | VN平台SSH |
| 22346 | asv_sshd | 宿主机SSH |
| 23000 | vn-manager-agent | VN管理代理 |
| 23010 | vn-lcp | VN LCP |
| 23020 | vn-operation | VN运维(数据) |
| 23030 | vn-node-agent | VN节点代理 |
| 23040 | vn-forward | VN转发 |
| 23080 | vn-bgp-redis | VN BGP Redis |
| 24007 | glusterd | GlusterFS |
| 24090 | iptables-manager | 防火墙管理 |
| 25022 | vs_sshd | VS SSH |
| 40809 | qemu-nbd | 无代理备份 |
| 40825 | qemu-nbd-real | 本地备份 |
| 42000 | squid | 容灾代理 |
| 44330 | sf-openapi | 开放API |

### 按服务名查找

| 服务名 | 端口 | 归属 |
|--------|------|------|
| vtpdaemon | 85, 20486 | VT |
| vtpdaemon-proxy | 86, 20483 | 架设 |
| vtpperlproxy | 10005 | VT |
| vtplogd | 10000 | VT |
| vtp-ups | 20060 | VT |
| vtp-backup | 8749 | VT-灾备 |
| sangfor_waf | 443, 4433, 4480, 20443 | VT |
| apache2 | 80, 4430, 4488 | 开源 |
| hssoproxy | 9999, 19999 | VT |
| zookeeper(VT) | 12181-12183, 12188, 18080 | VT |
| zk-managerd | 20090, 20091 | VT |
| mysqld | 13306 | 开源 |
| mysql-manager | 20100 | VT |
| redis-server | 6379 | 开源 |
| cdp-main | 7329 | VT-灾备 |
| cdp-compute | 41125 | VT-灾备 |
| quick-browse | 8001 | VT-灾备 |
| proxy_mgr-main | 8002 | VT-灾备 |
| portal-service | 20009 | VT |
| vmdisk-server | 20010 | VT |
| vmdisk-agent | 20011, 20019 | VT |
| vm-manager | 20030 | VT |
| vm-backup | 20040 | VT |
| authsvc | 20082 | VT |
| service-monitor | 20170 | VT |
| G2HProxy | 20183, 20188, 20200 | VT |
| VMToolsHostAgent | 20185 | VT |
| volume-server | 20210 | VT |
| volume-agent | 20211 | VT |
| host-agentd | 20220 | VT |
| cloudevents | 20240, 20241 | VT |
| udevevent-sub | 20242 | VT |
| commercial_crypto | 20270 | VT |
| vmman(conductor) | 21001, 21003, 21521 | VT |
| linkman | 21013 | VT |
| sf-openapi | 44330 | VT |
| vn-operation | 22016, 23020, 23021 | VN |
| vn-manager-agent | 23000 | VN |
| vn-lcp | 23010 | VN |
| vn-node-agent | 23030, 23031 | VN |
| vn-forward | 23040, 23041, 23042 | VN |
| vn-bgp-redis | 23080 | VN |
| vn-reporter | 42047 | VN |
| iptables-manager | 24090 | VN |
| sshd-platform | 22050 | VN |
| glusterd | 24007 | VS |
| rpyc_daemon | 18812 | VS |
| asv_sshd | 22346 | 开源 |
| vs_sshd | 25022 | VS |
| corosync | 2010, 2011 | 开源 |
| rpcbind | 111 | 开源 |
| rpc.statd | 38480 | 开源 |
| snmpd | 161 | 开源 |
| kubelet | 10248, 10250, 10255 | 开源 |
| galactic | 17011 | VT |
| exporter | 19100 | VT |
| kvm(spice) | 13500-13999 | VT |
| kvm(vnc) | 14000-14499 | VT |
| kvm(vncws) | 14500-15000 | VT |
| kvm(迁移) | 7001-7019 | VT |
| qemu-nbd | 40809-40824 | VT-灾备 |
| qemu-nbd-real | 40825-41032 | VT-灾备 |
| p2vsvr | 4000, 4001 | VT |
| iolog_server | 4150 | VT-灾备 |
| rsyncd | 4151 | VT-灾备 |
| dr_rsyncd | 4152 | VT-灾备 |
| squid(容灾) | 42000-42999 | VT-灾备 |
| mgmt-node-agent | 15001, 33035 | VT |

---

## 数据来源

| 来源 | 说明 |
|------|------|
| Confluence VT空间 | 原始端口分配表 (pageId: 109066924) |
| vn-blackbox/LOG_tcpstat.txt | TCP监听端口实际数据 (netstat输出) |
| vn-blackbox/LOG_udpstat.txt | UDP监听端口实际数据 (netstat输出) |
| 采样时间 | 2026-05-21 |
| 采样主机 | 172.16.93.12, 172.16.93.13 |
| HCI版本 | 6.12.0 |
