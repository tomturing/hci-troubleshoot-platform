# VDI 问题现象与技能路由

## DSH 专项入口

按[日志读取约定](../../LOG_READING.md)先定位端、实例和故障窗口。以下技能对应 `knowledge/vdi/skills/<技能名>/SKILL.md`：先用 `rule_read` 读取技能说明及其引用的参考文档，按技能的链路、候选根因和日志锚点，使用 `support_search` / `support_read` 在当前工单材料中取证并核对对象、时间与反证。DSH-V2 只使用这些 skill 作为分析指引；规则包不包含 Python/Shell 分析脚本。未命中时按[业务流总册](../VDI_Business_flow/vdi-kbs-business-flows.md)与当前材料开展通用分析。

| 失败阶段 | 首查技能 | 首查线索与转交 |
|---|---|---|
| 终端选路 | `vdi-client-line-analyzer` | 对应客户端的线路探测超时，核对目标线路和实际连接尝试。 |
| 客户端 HTTPS | `vdi-client-https-analyzer` | TLS 或代理错误，对照目标和请求是否到达 VDC。 |
| 证书认证 | `vdi-client-certauth-analyzer` | 客户端证书错误、CA 标识，对照 VDC 同一认证事务。 |
| 浏览器联动登录 | `vdi-browser-login-analyzer` | 本地联动 Agent 的监听或注册失败，核对客户端实例。 |
| aTrust 联动登录 | `vdi-atrust-login-analyzer` | 客户端 aTrust 信息或认证交互失败，按实际接入链路核对。 |
| 资源列表 | `vdi-client-rclist-analyzer` | 区分会话认证错误、资源列表为空与资源通道连接失败。 |
| VDC 管理控制台登录 | `vdc-login-analyzer` | 查看管理面登录错误。桌面用户 AD/LDAP 和虚机自动加域继续用 `vdc-addomain-analyzer`；CAS/短信使用 `vdc-authproxy-analyzer`，RADIUS 按实际应答或超时回读双方原文。 |
| VDC 创建、派生或导入 | `vdc-vmcreate-analyzer` | 查模板、导入列表和派生任务，核对 VDC 资源 ID、后端 VMID、任务与节点。 |
| VDC VM 状态同步 | `vdc-vmstate-analyzer` | 查状态同步失败和离线标记，分别核对 VDC 视图与后端 VM 的实际状态。实际启动失败沿 [HCI 虚机检查](../../../hci/VM.md)回读启动任务和 QEMU/Guest 原文。 |
| VDC 模板或镜像更新 | `vdc-vmupdate-analyzer` | 查对应模板同步或镜像更新任务，确认目标镜像与实际失败阶段。 |

VDC VM 日志里的后端线索只反映当前文件的组件信息。通过 VDC 版本资料、对接配置和任务回读确认后端；版本与日志互相矛盾时保留待核。桌面启动或运行问题还需[核查故障时的 HCI 底座](../../../VDI_HCI_CHECK.md)，确认 VMID、时窗及真实承载节点。认证事务已定位且没有虚拟化相关疑点时，使用 VDI 侧证据收口。

## 上游 1.0.0 通用路由参考

> 下表保留上游原始技能名与匹配口径，供按业务现象补充定位；DSH 优先使用本页「DSH 专项入口」的技能文档，不执行本地自动化脚本。
> 列定义固定为 6 列，顺序不可调整：
>
> | 列 | 含义 | 写法 |
> |---|---|---|
> | 问题类别 | 人类可读的类别名 | 自由文本 |
> | 触发关键词 | 问题现象中的词 | 用 `/` 或 `、` 分隔；支持中英文；大小写不敏感 |
> | 日志/文件锚点 | 日志包名或文件名片段（可选） | 用 `/` 分隔；命中则加权；`-` 表示不要求 |
> | SKILL | 候选技能目录名 | 多个用 `,` 分隔；`SELF` 表示用本模型通用能力（无需技能） |
> | 端类型 | 适用端 | 逗号分隔；`*` 表示不限 |
> | domain | 分流域 | `product` / `system` / `network` / `ambiguous` |

## 主路由表

| 问题类别 | 触发关键词 | 日志/文件锚点 | SKILL | 端类型 | domain |
|---|---|---|---|---|---|
| 全局日志定位 | 日志/目录/压缩包/端类型 | manifest.json/客户端日志/平台日志 | vdi-log-analyzer | * | ambiguous |
| Windows蓝屏崩溃 | 蓝屏/BSoD/崩溃/闪退/卡死/无响应/dump/.dmp/BSOD | Windows-dump/Minidump/MEMORY.DMP | vdi-windump-analyzer | windows客户端,windows虚拟机,PC纳管服务器 | ambiguous |
| Windows事件日志 | 事件日志/evtx/异常重启/意外关机/反复重启/RDP断开/服务启动失败 | Windows-Logs/.evtx/System.evtx | win-logs-analyzer | windows客户端,windows虚拟机,sbc1远程应用,sbc2远程应用,pc工作站 | ambiguous |
| 进程行为异常 | ProcMon/进程/启动失败/安装报错/第三方注入/DLL缺失 | .xml/procmon | procmon-log-analyzer | windows客户端,windows虚拟机 | ambiguous |
| 网络抓包分析 | 抓包/pcap/pcapng/丢包/网络不通/路由环路/TTL/TCP重传 | .pcap/.pcapng/.cap | network-packet-analyzer | * | network |
| 通用网络问题 | 网络不通/DNS/丢包/延迟/丢包率/防火墙/端口不通 | - | SELF | * | network |
| Windows系统通用问题 | Windows/事件ID/注册表/服务/驱动/系统卡慢/磁盘 | - | SELF | windows客户端,windows虚拟机 | system |
| Linux系统通用问题 | Linux/kernel/内核/麒麟/统信/UOS/命令行/权限 | - | SELF | linux客户端,linux虚拟机,debian瘦终端 | system |
| 网卡与硬件识别 | 网卡/光模块/识别不到/驱动/硬件/PCIe/重启后 | 平台日志 | SELF,vdi-log-analyzer | HCI平台,VDI | product |
| HCI平台安装升级 | HCI/VMP/安装/升级/6.11/6.10/部署 | 平台日志/sfvt_qemu/vtpdaemon | vdi-log-analyzer,SELF | HCI平台 | product |
| Windows客机启动失败 | 装完进不去/开不了机/黑屏/卡Logo/0x7B/BOOTMGR/0xc0000225/更新卡死 | SrtTrail.txt/CBS.log/Minidump | vdi-win-boot-repair | windows虚拟机,HCI虚拟机 | product |
| UPM用户配置 | UPM/配置重定向/文件夹重定向/VHD/配置丢失/登录慢 | upm.log/upmanagement.log | vdi-vdesk-upm-analyzer | windows虚拟机,windows客户端 | product |
| VDSSO单点登录 | VDSSO/单点登录/自动登录失败/密码同步/域登录/LogonUI | vdsso.log/LogonUI.log | vdi-vdesk-sso-analyzer | windows虚拟机 | product |
| 企业云盘 | 云盘/DiskMap/个人盘/公共盘/UPM盘/挂载失败/2250/53/67/1203 | vdshell.log/app_agent.log | diskmap-cloud-analyzer | windows虚拟机 | product |
| 磁盘映射 | 磁盘映射/SRAP/映射磁盘/本地磁盘/MRxNetDisk/DiskProxy/0xC00000CC | rvlsession.log/dvchost.log | vdi-vdesk-diskmap-analyzer | windows客户端,windows虚拟机,sbc1远程应用 | product |
| PC工作站 | PC工作站/抓图/黑屏/输入法同步/音频播放/录音/键鼠输入 | rcserver.log/app_client.log | vdi-pc-analyzer | pc工作站 | product |
| VDC域认证 | 域用户/域登录/AD/LDAP/域控/改密/导入用户/aTrust联动/认证服务器/用户名密码错误 | svpnlog/sf/log | vdc-addomain-analyzer | vdc | product |
| VDC管理面配置 | 不生效/配置保存/策略组/策略不生效/用户管理/角色/资源组/远程应用服务器/终端在线/TCI模板/客户机删除/个人盘 | svpnlog/sf/log | vdc-admin-analyzer | vdc | product |
| VDC认证代理 | CAS认证/短信认证/第三方认证/验证码/短信发送失败 | svpnlog/sf/log | vdc-authproxy-analyzer | vdc | product |
| VDC集群 | VDC集群/数据校验/节点退出/负载不均衡/数据同步/分发器 | svpnlog/sf/log | vdc-cluster-analyzer | vdc | product |
| Windows卡慢(ETL) | ETL/WPR/xperf/卡慢/卡顿/闪退/磁盘IO长尾/资源归因 | .etl | win-etl-analyzer | windows客户端,windows虚拟机 | system |
| VDC控制台 | VDC/控制台/策略/用户/资源/授权/升级 | svpnlog/sf/log/vdc | vdi-log-analyzer | vdc | product |
| SBC远程应用 | SBC/sbc1/sbc2/远程应用/xdesk/rapp | app_init.log/app_xservice.log | vdi-log-analyzer | sbc1远程应用,sbc2远程应用 | product |
| IOM/aspace服务 | IOM/aspace/服务日志/采集包 | iomlog/sf/log | vdi-log-analyzer | IOM,aspace | product |
| 瘦终端问题 | 瘦终端/android4/android8/debian/TCI/logcat | logcat.txt/prop.txt/tci.log | vdi-log-analyzer | android4瘦终端,android8瘦终端,debian瘦终端,TCI胖终端 | product |
| 客户端接入连接 | 客户端连不上/接入失败/登录失败/资源列表 | ecagent.log/rvlsession | vdi-log-analyzer | windows客户端,linux客户端,mac客户端 | product |

## 匹配说明

1. 关键词命中：问题文本包含任一关键词即得分；反引号/代码段中的词按更高权重计。
2. 锚点命中：当前工单盘点结果中的文件名或路径片段包含对应锚点时加权。
3. 端类型约束：盘点得到的端类型与表中端类型不一致时降权，不直接排除。
4. `SELF` 与具体 SKILL 同时出现时：先跑 SKILL 取证据，再用本模型做通用层分析。
5. 规则命中只作**候选提示**，最终由 DSH 结合现场证据裁决：未命中≠排除，命中≠必选。
