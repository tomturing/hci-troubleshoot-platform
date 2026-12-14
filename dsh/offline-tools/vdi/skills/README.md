# Skills — 专项分析技能

> 本目录存放 VDI-Auto-Remediation 的专项 SKILL。每个技能一个目录，入口文件必须是 `SKILL.md`（含 frontmatter `name` / `description`）。
> 技能的**调用时机**由 `KB/routing/problem-skill-map.md` 决定，不由本文档决定；本文档只说明技能能力与依赖。

## 1. 技能一览（共 19 个）

> 分两类：**基础/定位技能**（解压归类、按端加载日志知识）与**专项分析技能**（按业务/现象分析根因）。
> 专项分析技能均与「业务流知识库」联动——`KB/VDI_Business_flow/` 的 `vdi-kbs-business-flows.md`（业务总册）
> 与 `vdi-kbs-process.md`（关键进程）是各业务的**索引与链路依据**，按需调用。

| # | 目录名 / frontmatter name | 用途 | 主要输入 | 外部依赖 |
|---|---|---|---|---|
| 1 | `vdi-windump-analyzer` | Windows 蓝屏/崩溃/卡死 dump 深度分析 | `.dmp` / `.mdmp` / `.hdmp` | **WinDbg MCP**（运行时探测） |
| 2 | `procmon-log-analyzer` | ProcMon XML 进程行为分析（启动失败/注入/卡慢） | ProcMon `.xml` | Python 扫描脚本 |
| 3 | `network-packet-analyzer` | 网络抓包 L2–L7 分析 | `.pcap` / `.pcapng` / `.cap` | **Wireshark MCP**、7-Zip（压缩包） |
| 4 | `win-logs-analyzer` | Windows 事件日志通用分析 + 异常重启深度分析 | `.evtx` 目录/压缩包 | `python-evtx`、7-Zip |
| 5 | `win-etl-analyzer` | Windows WPR/xperf ETL 跟踪分析（卡慢/闪退/资源归因） | `.etl` | `etl-parser`（纯 Python 离线） |
| 6 | `vdi-vdesk-upm-analyzer` | UPM 用户配置重定向排查 | `upm.log` / `upmanagement.log` | 无 |
| 7 | `vdi-vdesk-sso-analyzer` | VDSSO 单点登录分析 | `vdsso.log` / `LogonUI.log` | 无 |
| 8 | `diskmap-cloud-analyzer` | 企业云盘（个人/公共/UPM 盘）问题分析 | `vdshell.log` / `app_agent.log` | 无 |
| 9 | `vdi-vdesk-diskmap-analyzer` | 磁盘映射（SRAP）问题分析（已合并原 `diskmap-srap-analyzer`） | `rvlsession.log` / `dvchost.log` | Python `analyze.py` |
| 10 | `vdc-addomain-analyzer` | VDC AD/LDAP 域认证排障（域用户登录/导入/改密/aTrust） | VDC 平台日志 | Python `analyze.py` |
| 11 | `vdc-admin-analyzer` | VDC 管理面配置排障（用户/角色/策略/资源/终端/TCI 等） | VDC 平台日志 | Python `analyze.py` |
| 12 | `vdc-authproxy-analyzer` | VDC CAS/短信认证代理排障 | VDC 平台日志 | Python `analyze.py` |
| 13 | `vdc-cluster-analyzer` | VDC 集群数据同步/负载排障 | VDC 平台日志 | Python `analyze.py` |
| 14 | `vdi-pc-analyzer` | PC 工作站（抓图/输入法/音频/键鼠）排障 | rcserver/终端日志 | Python `analyze.py` |
| 15 | `vdi-log-analyzer` | 指引型：按端类型加载日志知识库（21 端） | 端类型 + 日志路径 | 纯 Markdown |
| 16 | `vdi-log-normalizer` | 日志解压+九大类归类（识别 Q 包后必经的权威入口） | 压缩包/URL/目录 | `extract_case.py`（内置） |
| 17 | `vdi-win-boot-repair` | Windows 客机装完进不去（24 条候选根因） | 客机/平台日志 | Python 脚本，只读 |
| 18 | `vdi-generic-analyzer` | **通用兜底**：无专项技能命中时，按「现象+时间+全量日志」通用分析 | 现象 + 时间窗口 + 日志清单 | 无 |

> - `diskmap-srap-analyzer` 已合并进 `vdi-vdesk-diskmap-analyzer`（原目录已删除），其内置知识沉淀为
>   `vdi-vdesk-diskmap-analyzer/references/srap-reference-cards.md`。
> - 新增的 VDC 系列（addomain/admin/authproxy/cluster）、`vdi-pc`、`vdi-vdesk-diskmap` 由业务流知识库驱动，
>   其 `references/` 按「业务知识 / 候选根因目录 / 端文档」组织，与 `KB/VDI_Business_flow/` 联动。

## 2. 触发关键词速查

| 技能 | 核心触发词 |
|---|---|
| `vdi-windump-analyzer` | 蓝屏、BSoD、崩溃、Crash、dump、.dmp、卡死、hang、闪退 |
| `procmon-log-analyzer` | ProcMon、进程、启动失败、安装报错、DLL 缺失、第三方注入 |
| `network-packet-analyzer` | 抓包、pcap、pcapng、Wireshark、丢包、路由环路、TTL、TCP 重传 |
| `win-logs-analyzer` | Windows 日志、evtx、事件 ID、RDP 断开、异常重启、意外关机 |
| `win-etl-analyzer` | ETL、WPR、xperf、卡慢、卡顿、闪退、磁盘 IO 长尾、资源归因 |
| `vdi-vdesk-upm-analyzer` | UPM、配置重定向、VHD、配置丢失、登录慢 |
| `vdi-vdesk-sso-analyzer` | VDSSO、单点登录、自动登录失败、域登录、密码同步 |
| `diskmap-cloud-analyzer` | 云盘、DiskMap、个人盘、公共盘、挂载失败、2250/53/67/1203 |
| `vdi-vdesk-diskmap-analyzer` | 磁盘映射、SRAP、映射磁盘、DiskProxy、MRxNetDisk、0xC00000CC |
| `vdc-addomain-analyzer` | 域用户登录失败、域用户导入、AD/LDAP、改密、aTrust 联动、认证服务器 |
| `vdc-admin-analyzer` | VDC 配置不生效、策略组、用户/角色/资源管理、远程应用服务器、TCI 模板 |
| `vdc-authproxy-analyzer` | CAS 认证、短信认证、第三方认证、验证码、登录失败 |
| `vdc-cluster-analyzer` | VDC 集群、数据校验、节点退出、负载不均衡、数据同步 |
| `vdi-pc-analyzer` | PC 工作站、抓图、黑屏、输入法同步、音频播放/录音、键鼠输入 |
| `vdi-log-analyzer` | 任何有日志的场景（基础技能，按端类型加载知识） |
| `vdi-log-normalizer` | 日志包、解压、归档、远程日志、选包 |
| `vdi-win-boot-repair` | 装完进不去、开不了机、卡 Logo、0x7B、BOOTMGR、更新卡死 |
| `vdi-generic-analyzer` | 无专项技能命中时的兜底（现象+时间+全量日志通用分析） |

## 3. 调用约定

1. **先解析、后路由**：前端输入先经 `tools/parse_request.py` 与 `tools/route_skills.py`，再加载技能，不靠关键词直接跳技能。
2. **日志存在性**：加载技能前用 `tools/inventory.py` 确认所需日志真实存在；不存在时按技能约定降级，不伪造分析。
3. **只读**：技能只分析已采集日志，不执行 `bcdedit` / `diskpart` / `chkdsk` 等变更性命令；处置建议由人工先快照后执行。
4. **依赖探测**：跑技能前执行 `tools/env_check.py`；MCP 工具前缀以运行时搜索为准，不硬编码 `mcp__mcp_windbg__`。
5. **报告输出**：统一写 `<workspace>/VDI-Auto-Remediation/output/<case_id>/`，HTML 用 `shared/md_to_html.py` 转换；不写 `E:\Users\...`。
6. **跨技能关联**：发现跨域线索时只在报告「建议措施」提示调用对应技能，不在本技能内越界下结论。

## 4. 依赖与路径说明（2026-12-05 修正）

以下旧写法已全部移除，改用相对路径 + 运行时探测：

- ~~`C:\Users\Administrator\.claude\skills\...`~~ → 技能目录相对路径 `skills/<name>/`
- ~~`/c/Users/Administrator/AppData/Local/Programs/Python/Python314/python.exe`~~ → 系统 `python` / `py -3`
- ~~`E:\Users\Administrator\Desktop\AI分析报告目录\...`~~ → `<workspace>/VDI-Auto-Remediation/output/<case_id>/`
- ~~`${CLAUDE_PLUGIN_ROOT}`~~ → `tools/common.py` 解析的 Skill Root
- ~~`vdi-troubleshoot-logs`~~ → `data/<year>/<month>/<case_id>/`（由 `extract_case.py` / `normalize_logs.py --log-dir` 控制）

详见 `../KB/tooling.md`。

## 5. 新增技能检查清单

- [ ] `skills/<name>/SKILL.md` 有 `name` 与 `description` frontmatter，且 `name` == 目录名
- [ ] 在 `KB/routing/problem-skill-map.md` 增加触发行（6 列格式）
- [ ] 若需脚本，放 `scripts/` 且用相对路径读配置
- [ ] 无硬编码本机路径、无 `vdi-troubleshoot` 旧命名（历史文档除外）
- [ ] `python ../tools/doctor.py` 自检通过
