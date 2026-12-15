# Skills — 专项分析技能

> 本目录存放 VDI-Auto-Remediation 的专项 SKILL。每个技能一个目录，入口文件必须是 `SKILL.md`（含 frontmatter `name` / `description`）。
> 技能的**调用时机**由 `KB/routing/problem-skill-map.md` 与 `references/skill-routing.md` 决定，不由本文档决定；本文档只说明技能能力与依赖。
> **技能清单与用途的权威索引见父级 `README.md` 第八章「SKILL 体系」**，本文档补充触发词与依赖说明。
> **DSH-V2 使用约定**：本目录的 skill 文档是 DSH 的分析指引和业务知识；实际取证使用 `support_bundle_map` / `support_search` / `support_read` 等受控工具。本目录只保留 Markdown 与只读参考文档，不包含 Python/Shell 脚本；DSH 不执行本地脚本，VDI 日志已由 ticket-sync 或上传前整理按工单 vdi/ 目录提供。

## 1. 技能一览（当前已落地 37 个）

> 分三类：**基础/定位技能**（日志读取、按端加载日志知识、通用兜底）、**专项分析技能**（按业务/现象分析根因）、**质检技能**（结论打分）。
> 专项分析技能与「业务流知识库」联动——`KB/VDI_Business_flow/` 的 `vdi-kbs-business-flows.md`（业务总册）
> 与 `vdi-kbs-process.md`（关键进程）是各业务的**索引与链路依据**，按需调用。

### 1.1 基础 / 定位类（3 个）

| 目录名 | frontmatter name | 用途 | 主要输入 | 外部依赖 |
|---|---|---|---|---|
| `vdi-Log-Reading` | `vdi-Log-Reading` | **日志读取与端类型识别**（唯一权威入口）：识别 HCI/VDI 目录、端类型、日志种类，基于现象判断读取范围，定位 net-packet 抓包 / dump | 日志目录 + 问题现象 | support_bundle_map / support_inventory |
| `vdi-log-analyzer` | `vdi-log-analyzer` | **指引型**：按端类型加载日志知识库（21 端 logs-*.md，目录结构/文件清单/关键日志/错误白名单） | 端类型 + 日志路径 | 纯 Markdown |
| `vdi-generic-analyzer` | `vdi-generic-analyzer` | **通用兜底（唯一兜底入口）**：所有专项 SKILL 无法命中时，按「现象+时间+全量日志」通用分析 | 现象 + 时间窗口 + 日志清单 | 无 |

> **日志解压属于上传前准备**：DSH-V2 未部署独立的 VDI 解压技能，分析阶段遇到未展开压缩包按材料缺口记录；HCI 侧解压继续由 ticket-sync 处理。

### 1.2 系统 / 崩溃 / 网络类（6 个）

| 目录名 | 用途 | 主要输入 | 外部依赖 |
|---|---|---|---|
| `vdi-windump-analyzer` | Windows 蓝屏/崩溃/卡死 dump 深度分析 | .dmp / .mdmp / .hdmp | support_dump_analyze / 转储知识 |
| `win-logs-analyzer` | Windows 事件日志通用分析 + 异常重启深度分析 | 文本/CSV 事件导出或 `.evtx` | DSH support 工具（support_evtx_analyze） |
| `win-etl-analyzer` | Windows WPR/xperf ETL 跟踪分析（卡慢/闪退/资源归因） | 文本/CSV/JSON 摘要或 `.etl` | DSH support 工具（support_etl_analyze） |
| `procmon-log-analyzer` | ProcMon XML 进程行为分析（启动失败/注入/卡慢） | ProcMon XML 或已提供摘要/文本 | DSH support 工具（support_procmon_analyze） |
| `network-packet-analyzer` | 网络抓包 L2–L7 分析 | .pcap / .pcapng / .cap | support_packet_analyze / 协议知识 |
| `vdi-win-boot-repair` | Windows 客机装完进不去（24 条候选根因） | 客机/平台日志 | 纯 Markdown 分析指引 |

### 1.3 VDC 平台类（8 个）

| 目录名 | 用途 |
|---|---|
| `vdc-addomain-analyzer` | VDC AD/LDAP 域认证排障（域用户登录/导入/改密/aTrust） |
| `vdc-authproxy-analyzer` | VDC CAS/短信认证代理排障 |
| `vdc-cluster-analyzer` | VDC 集群数据同步/负载排障 |
| `vdc-login-analyzer` | VDC 控制台登录排障 |
| `vdc-setuptc-analyzer` | VDC 通知终端开机（TCI 配置）排障 |
| `vdc-vmcreate-analyzer` | VDC 虚拟机创建排障 |
| `vdc-vmstate-analyzer` | VDC 虚拟机状态排障 |
| `vdc-vmupdate-analyzer` | VDC 同步虚拟机模板排障 |

### 1.4 客户端接入 / 认证类（11 个）

| 目录名 | 用途 |
|---|---|
| `vdi-client-line-analyzer` | 选路连接排障 |
| `vdi-client-certauth-analyzer` | 证书认证排障 |
| `vdi-client-guestauth-analyzer` | 虚拟机认证排障 |
| `vdi-client-nestauth-analyzer` | 内嵌套登录排障 |
| `vdi-client-rclist-analyzer` | 资源列表请求排障 |
| `vdi-client-https-analyzer` | PC 客户端 https/http 请求失败排障 |
| `vdi-client-netswitch-analyzer` | 瘦终端双网切换排障 |
| `vdi-client-localenv-analyzer` | 客户端本地环境排障 |
| `vdi-browser-login-analyzer` | 浏览器联动登录排障 |
| `vdi-atrust-login-analyzer` | aTrust 联动登录排障 |
| `vdi-agent-conflict-analyzer` | Agent 与第三方软件冲突排障 |

### 1.5 桌面业务 / Agent / PC / 质检类（9 个）

| 目录名 | 用途 |
|---|---|
| `vdi-vdesk-upm-analyzer` | UPM 用户配置重定向排查 |
| `vdi-vdesk-sso-analyzer` | VDSSO 单点登录分析 |
| `vdi-vdesk-diskmap-analyzer` | 磁盘映射（SRAP）问题分析 |
| `diskmap-cloud-analyzer` | 企业云盘（个人/公共/UPM 盘）问题分析 |
| `vdi-pc-analyzer` | PC 工作站（抓图/输入法/音频/键鼠）排障 |
| `vdi-agent-setip-analyzer` | Agent 设置 IP 排障 |
| `vdi-agent-update-analyzer` | Agent 更新排障 |
| `vdi-appcontrol-analyzer` | 应用管控排障 |
| `vdi-report-quality-assessor` | **分析报告质量评估**：对结论打分 1~5、判定产品问题、问题归类、评价内容 |

## 2. 触发关键词速查

| 技能 | 核心触发词 |
|---|---|
| `vdi-Log-Reading` | 日志目录、端类型识别、HCI、sp_节点、sf/log、aspace_、iom_、pc_、sbc_、vdc_、net-packet、pcap、dump |
| `vdi-log-analyzer` | 任何有日志的场景（基础技能，按端类型加载知识） |
| `vdi-generic-analyzer` | 无专项技能命中时的兜底（现象+时间+全量日志通用分析） |
| `vdi-windump-analyzer` | Windows 蓝屏/崩溃/卡死 dump 深度分析；输入 `.dmp`/`.mdmp`/`.hdmp`；依赖 `support_dump_analyze` |
| `win-logs-analyzer` | Windows 事件日志通用分析 + 异常重启深度分析；输入文本/CSV 或 `.evtx`；依赖 `support_evtx_analyze` |
| `win-etl-analyzer` | Windows WPR/xperf ETL 跟踪分析（卡慢/闪退/资源归因）；输入摘要或 `.etl`；依赖 `support_etl_analyze` |
| `procmon-log-analyzer` | ProcMon XML 进程行为分析（启动失败/注入/卡慢）；输入 ProcMon XML 或摘要；依赖 `support_procmon_analyze` |
| `network-packet-analyzer` | 网络抓包 L2–L7 分析；输入 `.pcap`/`.pcapng`/`.cap`；依赖 `support_packet_analyze` |
| `vdi-win-boot-repair` | Windows 客机装完进不去（24 条候选根因）；客机/平台日志；纯 Markdown 分析指引 |
| `vdc-addomain-analyzer` | 域用户登录失败、域用户导入、AD/LDAP、改密、aTrust 联动、认证服务器 |
| `vdc-authproxy-analyzer` | CAS 认证、短信认证、第三方认证、验证码、登录失败 |
| `vdc-cluster-analyzer` | VDC 集群、数据校验、节点退出、负载不均衡、数据同步 |
| `vdc-login-analyzer` | VDC 控制台登录、boa.login、CGI_LOGIN_ERROR |
| `vdc-setuptc-analyzer` | 通知终端开机、wakeonlan、TCI 配置 |
| `vdc-vmcreate-analyzer` | 虚拟机创建、派生、导入 |
| `vdc-vmstate-analyzer` | 虚拟机状态、离线、丢失 |
| `vdc-vmupdate-analyzer` | 模板同步、CronSyncTpl |
| `vdi-client-line-analyzer` | 选路、PeekBestIP、rclist.csp |
| `vdi-client-certauth-analyzer` | 证书认证、SSL_CERT_ERR_NUM |
| `vdi-client-guestauth-analyzer` | 虚拟机认证、GuestAuth |
| `vdi-client-nestauth-analyzer` | 内嵌套、NestedLogin |
| `vdi-client-rclist-analyzer` | 资源列表、rclist.csp |
| `vdi-client-https-analyzer` | https 请求失败、SSL certificate problem、5xx |
| `vdi-client-netswitch-analyzer` | 双网切换、NetDetector |
| `vdi-client-localenv-analyzer` | 客户端本地环境、代理、防火墙、杀软、闪退 |
| `vdi-browser-login-analyzer` | 浏览器联动登录、web_agent |
| `vdi-atrust-login-analyzer` | aTrust 联动、AtrustLogin |
| `vdi-agent-conflict-analyzer` | Agent 冲突、第三方软件冲突 |
| `vdi-vdesk-upm-analyzer` | UPM、配置重定向、VHD、配置丢失、登录慢 |
| `vdi-vdesk-sso-analyzer` | VDSSO、单点登录、自动登录失败、域登录、密码同步、自动登录 |
| `vdi-vdesk-diskmap-analyzer` | 磁盘映射、SRAP、映射磁盘、DiskProxy、MRxNetDisk、0xC00000CC |
| `diskmap-cloud-analyzer` | 云盘、DiskMap、个人盘、公共盘、挂载失败、2250/53/67/1203 |
| `vdi-pc-analyzer` | 物理工作站、纳管PC、工作站、抓图、黑屏、输入法同步、音频播放/录音、键鼠输入 |
| `vdi-agent-setip-analyzer` | 下发IP、同步IP、SetIp、IpAddress |
| `vdi-agent-update-analyzer` | agent 升级/安装/卸载 |
| `vdi-appcontrol-analyzer` | 应用管控、软件打不开 |
| `vdi-report-quality-assessor` | 结论打分、质量评估、产品问题判定 |

## 3. 调用约定

1. 先盘点、后路由：用 support_bundle_map / support_inventory 盘点当前工单，按问题现象选择 skill，通过 rule_read 读取 SKILL.md 及引用文档。
2. 日志存在性：只使用盘点结果中真实存在的文件；不存在或未展开的日志作为缺口，不伪造分析。
3. 只读：只分析已采集日志，不执行修改性或活体探测命令；处置建议由人工确认后执行。
4. 不执行本地脚本：本目录只提供 Markdown 分析指引，不运行 Python/Shell 分析脚本；取证使用 DSH 受控 support 工具。
5. 报告输出：在当前会话按 DSH 报告要求输出，并注明来源路径、原文和覆盖缺口。
6. 跨技能关联：发现跨域线索时在报告中说明建议转交的 skill，不在当前 skill 内越界下结论。
7. 多技能并行：由 DSH 按当前问题按需组织，不在规则文档中自动调用脚本。
8. 兜底：所有专项技能无法命中时，读取 vdi-generic-analyzer 的通用分析指引。

## 4. 依赖与路径说明

- 技能目录相对路径 skills/<name>/；规则文件只引用当前技能目录内的 references 或 vdi/KB/product 下的参考文档，不依赖本机脚本。
- 日志根目录由当前工单绑定决定（Q…/vdi/ 与 Q…/hci/）；日志已由 ticket-sync 或上传前整理完成。
- 抓包与转储分别通过 support_packet_analyze、support_dump_analyze 处理；不执行上游 MCP 或 shell 脚本。

## 5. 新增技能检查清单

- [ ] skills/<name>/SKILL.md 有 name 与 description frontmatter，且 name == 目录名
- [ ] 在 KB/routing/problem-skill-map.md 增加触发/路由说明
- [ ] 只包含 Markdown 与只读参考资料；不新增 Python/Shell 脚本
- [ ] 无硬编码本机路径、无 vdi-troubleshoot 旧命名（历史文档除外）、无代码链路/RAG 残留
- [ ] 校验文档链接和规则引用
