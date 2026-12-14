# 问题现象 → SKILL 路由表（权威）

> `tools/route_skills.py` 解析本表的 Markdown 表格。**改动表格后请运行 `tools/doctor.py` 校验格式**。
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
| 日志包规范化 | 解压/归档/日志包/选包/远程日志 | .zip/.tgz/.tar.gz/incoming | vdi-log-normalizer | * | ambiguous |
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
2. 锚点命中：`inventory.py` 输出的文件清单中包含对应文件名/路径片段时加权。
3. 端类型约束：`parse_request.py` 的 `endpoints_hint` 与表中端类型不一致时降权，不直接排除。
4. `SELF` 与具体 SKILL 同时出现时：先跑 SKILL 取证据，再用本模型做通用层分析。
5. 脚本输出是**候选提示**，最终由 LLM 结合证据裁决：未命中≠排除，命中≠必选。
