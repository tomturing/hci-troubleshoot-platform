# SKILL 涉及的软件组件与第三方工具总览

> 目的：梳理每个 SKILL 在排障过程中**会接触到的 Windows 软件组件 / 深信服组件 / 第三方工具 / MCP 插件 / Python 库**，
> 作为「分析某类故障时需要准备哪些环境/工具」的权威索引。与 `KB/tooling.md`（偏外部依赖探测与调用约定）互补：
> 本文件回答「**哪个 SKILL 涉及哪些软件**」，tooling.md 回答「**依赖怎么探测、怎么调用、缺失怎么降级**」。

## 分类说明

- **深信服组件**：深信服 VDI 产品自身的客户端/Agent/驱动/服务，是排障的**分析对象**（不是工具）。
- **微软/Windows 组件**：操作系统自带组件，部分作为分析对象、部分作为工具。
- **第三方软件**：非深信服、非微软的独立软件（Sysinternals 套件、Wireshark 等），通常是**采集或分析工具**。
- **MCP 插件**：Agent 侧通过 MCP 协议调用的外部分析服务。
- **Python 库 / 脚本**：随 SKILL 分发的本地脚本及其第三方 pip 依赖。

---

## 总表：SKILL → 软件/组件/工具

| SKILL | 深信服组件（分析对象） | 微软/Windows 组件 | 第三方软件 | MCP 插件 | Python 库/脚本 |
|---|---|---|---|---|---|
| `vdi-windump-analyzer` | — | WinDbg/CDB 调试器、系统 Dump（.dmp/.mdmp/.hdmp） | WinDbg（Windows SDK 调试工具） | **WinDbg MCP**（windbg-mcp 持久化 CDB 会话） | 无（纯 MCP 驱动） |
| `network-packet-analyzer` | — | — | **Wireshark**、tcpdump/tshark（现场抓包）、7-Zip（解压） | **Wireshark MCP** | 无 |
| `procmon-log-analyzer` | — | — | **Process Monitor（ProcMon，Sysinternals）** | 无 | `procmon_scanner.py`（stdlib 流式解析） |
| `win-logs-analyzer` | vInject_x64.dll 等注入 DLL（判定归属用） | Windows 事件日志（evtx）、`slmgr`/Windows Update/MusNotificationUx.exe 等 | — | 无 | `evtx_trimmer_ai.py` + **python-evtx**（pip） |
| `win-etl-analyzer` | — | **WPR（Windows Performance Recorder）**、**xperf**、WPA（交叉核对） | — | 无 | `etl_reader.py`/`etl_analyze.py` + **etl-parser**（pip，import 名 `etl`） |
| `vdi-win-boot-repair` | — | bcdedit/bootrec/bootsect/diskpart/mbr2gpt/chkdsk/dism/sfc（修改性命令，只输出指引不执行） | **AUtoFix.bat**（Win10XPE 离线 PE，KB 55554）、**Guest_Online_AutoFix.bat**（在线，KB 56452） | 无 | `analyze.py`（纯 Python 只读） |
| `vdi-vdesk-upm-analyzer` | **UPM 组件**：Upmanagement.exe/UpmSvc.dll/UpmPal.dll/UpmDataSyncUI.exe/sfPathEngine.dll/msgtips.exe/sfvdi_minifilter.sys、upm.log/upmanagement.log | VHD 虚拟磁盘（微软组件）、注册表漫游 | — | 无 | 无（纯知识） |
| `vdi-vdesk-sso-analyzer` | **VDSSO 组件**：Credential Provider、LogonUI.log/vdsso.log | Windows 登录（LogonUI、域登录/LSA/Kerberos） | — | 无 | 无（纯知识） |
| `vdi-vdesk-diskmap-analyzer` | **DiskMap/SRAP 组件**：SRAPDisk、磁盘映射相关 | — | — | 无 | `analyze.py`（纯 Python） |
| `diskmap-cloud-analyzer` | **云盘（DiskMap）组件**：个人盘/公共盘挂载 | — | — | 无 | 无（纯知识） |
| `vdc-addomain-analyzer` | **VDC 平台**：AD/LDAP 域认证组件 | Windows AD/LDAP、Kerberos | — | 无 | `analyze.py`（纯 Python） |
| `vdc-admin-analyzer` | **VDC 管理面**：用户/角色/策略/资源/终端配置 | — | — | 无 | `analyze.py`（纯 Python） |
| `vdc-authproxy-analyzer` | **VDC 认证代理**：CAS/短信认证 | — | — | 无 | `analyze.py`（纯 Python） |
| `vdc-cluster-analyzer` | **VDC 集群**：同步/负载组件 | — | — | 无 | `analyze.py`（纯 Python） |
| `vdi-pc-analyzer` | **PC 工作站客户端**组件 | — | — | 无 | `analyze.py`（纯 Python） |
| `vdi-log-analyzer` | 21 端类型日志知识库（分析对象覆盖深信服全系） | — | — | 无 | `auditlog_to_csv.py`、shell 检索脚本 |
| `vdi-log-normalizer` | 日志解压归类（VDC 两层加密包） | — | unzip/tar/7-Zip/unrar | 无 | `normalize_logs.py`/`select_archive.py` + zipfile/tarfile（stdlib） |
| `vdi-generic-analyzer` | — | — | — | 无 | 无（纯方法论兜底） |

---

## 一、深信服 VDI 组件（分析对象，非工具）

这些是排障要分析的**深信服产品组件**，分别由不同 SKILL 负责：

### UPM（用户配置重定向）— `vdi-vdesk-upm-analyzer`
| 组件 | 类型 | 职责 |
|---|---|---|
| `Upmanagement.exe` | 应用层服务 | UpmSvc.dll 宿主，注册用户登录/注销通知，会话 0 以 System 运行 |
| `UpmSvc.dll` | 应用层 | 核心业务：RPC 通信、容器挂载、策略解析、文件/注册表拷贝、权限处理 |
| `UpmPal.dll` | 应用层 | 由 vdagent.exe 加载，策略下发/查询/上报的中转 |
| `UpmDataSyncUI.exe` | 应用层 | 数据同步界面进程 |
| `sfPathEngine.dll` | 应用层 | 路径规则引擎 |
| `msgtips.exe` | 应用层 | UPM 信息/异常弹窗进程 |
| `sfvdi_minifilter.sys` | 内核层 | 文件过滤驱动，实现文件重定向（reparse） |

日志：`upm.log`（旧版）、`upmanagement.log`（新版）。组件路径 `C:\Program Files (x86)\Sangfor\SSL\VDI\upm\`，驱动在 `...\VDFileGuard\`。

### VDSSO（单点登录）— `vdi-vdesk-sso-analyzer`
- **Credential Provider**：Windows 凭据提供器，实现虚拟机自动登录。
- 日志：旧版 `LogonUI.log`、新版 `vdsso.log`。
- 涉及 Windows 登录链路：LogonUI、域登录（LSA/Kerberos/netlogon）。

### DiskMap / SRAP（磁盘映射）— `vdi-vdesk-diskmap-analyzer` / `diskmap-cloud-analyzer`
- `SRAPDisk` 组件、磁盘映射（个人盘/公共盘/云盘挂载）。
- 详见各 SKILL 的 `references/`（`srap-reference-cards.md`、端文档、候选根因目录）。

### VDC 平台 — `vdc-addomain/admin/authproxy/cluster-analyzer`
- AD/LDAP 域认证、管理面配置、CAS/短信认证代理、集群同步/负载。

### 其他涉及组件（跨 SKILL 证据线索）
- `vInject_x64.dll`：深信服注入 DLL（win-logs-analyzer 判定进程归属时的红线依据）。
- `vmtools`、`sflogs`、`vdi-Logs`：第三方/深信服组件日志（win-logs-analyzer 明确不读，避免跨域混淆）。

---

## 二、微软 / Windows 组件

| 组件/工具 | 用途 | 涉及 SKILL |
|---|---|---|
| WinDbg / CDB（Windows SDK 调试工具） | dump 内核/用户态分析、`!analyze -v`、栈回溯、符号解析 | `vdi-windump-analyzer` |
| 系统 Dump（.dmp/.mdmp/.hdmp，Minidump/Full Kernel Dump/MEMORY.DMP） | 崩溃/卡死现场 | `vdi-windump-analyzer`、`win-logs-analyzer`（交叉验证） |
| Windows 事件日志（evtx） | 系统/应用/安全日志，异常重启(1074)、蓝屏事件 | `win-logs-analyzer` |
| WPR（Windows Performance Recorder） | ETL 性能跟踪采集（GeneralProfile/DiskIO/GPU/Input/UI provider） | `win-etl-analyzer` |
| xperf（Windows Performance Toolkit） | ETL 采集（Latency+DiskIO+FileIO）、`-a dumper` 精确耗时 | `win-etl-analyzer` |
| WPA（Windows Performance Analyzer） | ETL 图形化分析、精确 IO 耗时交叉核对 | `win-etl-analyzer`（只做交叉核对） |
| VHD 虚拟磁盘 | UPM 配置/数据重定向目标 | `vdi-vdesk-upm-analyzer` |
| bcdedit/bootrec/bootsect/diskpart/mbr2gpt/chkdsk/dism/sfc | 引导修复命令（SKILL 只输出指引，不执行） | `vdi-win-boot-repair` |
| Windows Update（MusNotificationUx.exe/TrustedInstaller.exe/wuauclt.exe） | 1074 重启原因码关联 | `win-logs-analyzer` |

---

## 三、第三方软件（采集/分析工具）

| 软件 | 厂商 | 用途 | 涉及 SKILL |
|---|---|---|---|
| **Process Monitor (ProcMon)** | Sysinternals（微软） | 进程/文件/注册表/网络行为采集，导出 XML | `procmon-log-analyzer` |
| **Wireshark** | Wireshark Foundation | pcap/pcapng 抓包与协议分析 | `network-packet-analyzer` |
| **tcpdump / tshark** | — | 现场命令行抓包（抓包点丢包/缓冲区溢出排查） | `network-packet-analyzer` |
| **7-Zip** | Igor Pavlov | .7z/.rar/.zip 解压 | `network-packet-analyzer`、`vdi-log-normalizer`、`win-logs-analyzer` |
| **AUtoFix.bat（Win10XPE 离线 PE）** | 深信服内部（KB 55554） | 系统引导离线一键修复，菜单 [1]-[9]/[A]-[Q] | `vdi-win-boot-repair` |
| **Guest_Online_AutoFix.bat（在线）** | 深信服内部（KB 56452） | 系统可进时的在线修复，菜单 [1]-[6]/[A]/[B] | `vdi-win-boot-repair` |
| **TEC Ocular Agent V3 套件** | TEC Solutions Limited | 资产审计（wrdlv4.exe/TPacket7.sys 等，崩溃 dump 厂商识别） | `vdi-windump-analyzer`（`vendor-identification.md`） |

---

## 四、MCP 插件

| MCP | 核心工具 | 环境变量 | 涉及 SKILL | 缺失降级 |
|---|---|---|---|---|
| **WinDbg MCP**（windbg-mcp） | open_windbg_dump / run_windbg_cmd / close_windbg_dump / send_ctrl_break / list_windbg_dumps | WINDBG_MCP_URL、WINDBG_MCP_TOKEN | `vdi-windump-analyzer` | 不执行 dump 命令，报告标注「需 WinDbg MCP」 |
| **Wireshark MCP** | wireshark_open_file / get_file_info / quick_analysis / get_packet_details / filter_save / extract_* / analyze_tcp_health / detect_* | —（无 env） | `network-packet-analyzer` | 不解析 pcap，报告标注「需 Wireshark MCP」 |

> 工具前缀以运行时搜索为准，禁止硬编码（历史出现过 `mcp__mcp_windbg__` 双前缀）。详见 `KB/tooling.md` 第 2/3/4 节。

---

## 五、Python 库与随 SKILL 分发的脚本

| 脚本 | 所属 SKILL | 第三方 pip 依赖 | 说明 |
|---|---|---|---|
| `procmon_scanner.py` | procmon-log-analyzer | 无（stdlib） | 流式解析大 XML，禁止直接读原始 XML |
| `evtx_trimmer_ai.py` | win-logs-analyzer | **python-evtx**（import `Evtx`） | evtx 转 Markdown 裁剪报告 |
| `etl_reader.py` / `etl_analyze.py` / `etl_attribution.py` | win-etl-analyzer | **etl-parser**（import `etl`） | 纯 Python 解析 ETL，无需 Windows SDK/WPA |
| `analyze.py` + `common.py` | vdc-*、vdi-pc、vdi-vdesk-diskmap、vdi-win-boot-repair | 无（依赖 `_shared/` 的 vdi_log_common.py/analyzer_runner.py） | 候选根因匹配引擎 |
| `normalize_logs.py` / `select_archive.py` | vdi-log-normalizer | 无（zipfile/tarfile stdlib） | 解压 + 九大类归类 |
| `auditlog_to_csv.py`、shell 检索脚本 | vdi-log-analyzer | 无 | 审计日志转 CSV、按时间/用户检索 |
| `md_to_html.py` | shared | 无 | Markdown 报告转 HTML |

---

## 六、快速索引：按「工具/软件」反查 SKILL

| 工具/软件 | 谁用到它 |
|---|---|
| WinDbg / WinDbg MCP | `vdi-windump-analyzer` |
| Process Monitor (ProcMon) | `procmon-log-analyzer` |
| Wireshark / Wireshark MCP | `network-packet-analyzer` |
| WPR / xperf / WPA | `win-etl-analyzer` |
| AUtoFix.bat / Guest_Online_AutoFix.bat | `vdi-win-boot-repair` |
| python-evtx | `win-logs-analyzer` |
| etl-parser | `win-etl-analyzer` |
| 7-Zip | `network-packet-analyzer`、`vdi-log-normalizer`、`win-logs-analyzer` |
| 深信服 UPM 组件 | `vdi-vdesk-upm-analyzer` |
| 深信服 VDSSO/Credential Provider | `vdi-vdesk-sso-analyzer` |
| 深信服 DiskMap/SRAPDisk | `vdi-vdesk-diskmap-analyzer`、`diskmap-cloud-analyzer` |
| 深信服 VDC 平台 | `vdc-addomain/admin/authproxy/cluster-analyzer` |

---

## 变更记录

- 2026-12-07：新建。随 SKILL 改名（win-upm→vdi-vdesk-upm、vdsso→vdi-vdesk-sso、dump-anylyzer→vdi-windump）同步更新引用；首次全量梳理各 SKILL 软件/组件/工具依赖。
