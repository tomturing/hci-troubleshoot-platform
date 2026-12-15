---
name: vdi-Log-Reading
description: "日志读取与端类型识别（VDI-Auto-Remediation 日志读取的唯一权威入口）。触发场景：(1) 用户在问题描述中告知日志目录（Q2026xxx / C2026xxx），需识别该目录下已有的端类型与日志种类，并基于用户描述的现象判断需要读取哪些日志；(2) 需要确认日志目录的标准结构：顶层分 HCI 与 VDI 两个子目录，平台日志在 HCI 下（含 sp_节点IP 运行节点），VDI 的 8 大类日志（aspace日志/IOM日志/PC纳管服务器日志/SBC服务器日志/VDC日志/客户端日志/虚拟机OS日志/Other日志）在 VDI 下；(3) 需要识别各端目录下的日志文件与 net-packet 抓包、dump 文件；(4) 需要按端类型加载日志知识库定位关键日志与错误白名单。关键词：日志目录、日志读取、端类型识别、HCI、sp_节点、sf/log、aspace_、iom_、pc_、sbc_、vdc_、android-client_、debian_、windows_、net-packet、pcap、dump、关键日志。"
---

# 日志读取与端类型识别

将用户告知的日志目录规范化，识别其下各端类型与日志种类，**基于用户描述的现象判断需要采集/读取哪些日志**，供 `vdi-log-analyzer` 等各分析 SKILL 直接按端类型读取对应日志。

> **本 SKILL 只负责「读取/定位」日志，不负责「解压」日志**。DSH-V2 假定日志已按工单 `vdi/` 目录整理；若发现目录内仍含压缩包，按材料缺口记录，由上传前的资料准备环节处理。分析阶段不执行解压脚本，也不转交未部署的解压技能。

## 核心原则（唯一权威入口）

**本 SKILL 是「日志目录规范 + 端类型识别 + 日志读取」的唯一权威来源。** 无论是用户输入、还是其它 SKILL/Agent，凡是需要"识别日志目录 → 确定有哪些端/类日志 → 判断该读哪些日志 → 定位关键日志"都必须走这里，不另行约定目录结构。

> **日志已由采集工具按标准目录框架采集好，用户在问题描述中直接告知日志目录**（`Q2026xxx` 或 `C2026xxx` 编号），智能体**只去该目录下获取相关文件**。
> 端目录名以 `<前缀>_<标识>` 命名，**前缀即端类型**，可直接识别，无需逐级拆解。
> **顶层分为 HCI 与 VDI 两个子目录**：平台相关日志（第 9 大类）在 `HCI/` 下，VDI 的 8 大类日志在 `VDI/` 下。

## 标准目录框架（权威）

日志目录顶层固定为 **`HCI/` 与 `VDI/` 两个子目录**（外加同步元数据）：

```
<日志目录>/                          （用户告知，如 Q2026xxx / C202610100001）
├── .sync-meta.json                 同步元数据
├── .ticket-sync.db                 工单同步数据库
├── hci/                            ★ HCI 平台日志（平台日志 = 第 9 大类）
│   ├── _members / cfgmaster_ini / collect_record.txt / log_list.json   平台元数据
│   ├── .collection-tasks.json      采集任务清单
│   ├── .collection-batches/        采集批次（<mtime微秒>-<归档字节数>/）
│   ├── sp_<节点IP>/                ★ 虚拟机运行节点（宿主机节点）
│   │   ├── sf/log/<日期>/          ★★ 优先分析的日志目录
│   │   ├── sf/etc/  sf/cfg/  cfs/
│   │   ├── cmd-output/             config_info / config_network / log_vs_* / log_network_* / log_slow_disk_*
│   │   ├── net-packet-<VMID>-ethx_<开始时间>-<结束时间>.pcap
│   │   └── net-packet-ethx_<开始时间>-<结束时间>.pcap
│   ├── windows_<VMID>_<IP>/        虚机 dump（GuestAppDump/ GuestOsDump/ QemuGuestMemDump/ *.dmp）
│   ├── linux_<VMID>_<IP>/          虚机系统日志（messages / kern.log / vmtools.log / systemd/）
│   └── net-packet-ethx_<开始>-<结束>.pcap     平台抓包
└── vdi/                            ★ VDI 日志（8 大类）
    ├── VDC日志/                    └── vdc_<IP>/（app/appversion + etc/runtime + var/log + sf/log + net-packet）
    ├── 客户端日志/                 └── {windows|linux|debian-client|android-client|aphone|mac|iphone|tci-client}_<IP>-<用户名>-<计算机名>_<终端SN>/
    ├── 虚拟机OS日志/               └── {windows|linux}_<VMID>_<IP>-<用户名>-<计算机名>/
    ├── SBC服务器日志/              └── sbc_<IP>-<windows用户名>-<计算机名>/
    ├── PC纳管服务器日志/           └── pc_<IP>-<windows用户名>-<计算机名>/
    ├── IOM日志/                    └── iom_<IP>/
    ├── aspace日志/                 └── aspace_<IP>/
    ├── Other日志/                  其它无法归类的日志
    ├── .vdi-summary.json / .vdi-batches.json   VDI 侧元数据
    └── .batches/                   VDI 批次（<VDI批次号>/ 与 _legacy/）
```

> **九大类 = VDI 的 8 大类 + HCI 平台日志**：只有「平台日志」放到 HCI 上去了，其余 8 大类（客户端/虚拟机OS/VDC/SBC/PC纳管/aspace/IOM/Other）都在 VDI 下。

### 日志分析优先级（重要）

**优先读取虚拟机运行节点（`sp_<节点IP>`）下的 `/sf/log/<日期>/` 下的日志**——虚拟机相关问题的日志首先在 HCI 侧运行节点上，按日期定位后分析；再结合 VDI 侧对应端日志交叉印证。

### 端目录名前缀 → 端类型映射表（唯一权威）

| 目录名前缀 | 端类型 | 所属大类 |
|---|---|---|
| `sp_` | HCI 虚拟机运行节点（宿主机） | HCI（平台日志） |
| `aspace_` | aspace 服务端 | VDI/aspace日志 |
| `iom_` | IOM 服务端 | VDI/IOM日志 |
| `pc_` | pc 工作站（纳管 PC） | VDI/PC纳管服务器日志 |
| `sbc_` | SBC 服务器（sbc1/sbc2 远程应用） | VDI/SBC服务器日志 |
| `vdc_` | VDC 服务端 | VDI/VDC日志 |
| `android-client_` | android 瘦终端（android4/android8） | VDI/客户端日志 |
| `aphone_` | aphone 安卓手机客户端 | VDI/客户端日志 |
| `debian-client_` | debian 瘦终端 | VDI/客户端日志 |
| `iphone_` | iphone iOS 客户端 | VDI/客户端日志 |
| `linux_` | linux 客户端 或 linux 虚拟机 | VDI/客户端日志 / VDI/虚拟机OS日志 |
| `mac_` | mac 客户端 | VDI/客户端日志 |
| `tci-client_` | TCI 胖终端 | VDI/客户端日志 |
| `windows_` | windows 客户端 或 windows 虚拟机 | VDI/客户端日志 / VDI/虚拟机OS日志 |

> **关键区分**：`linux_` / `windows_` 前缀**同时用于客户端和虚拟机**，必须靠**所属大类目录**判定——
> 位于 `VDI/客户端日志/` 下的是**客户端**，位于 `VDI/虚拟机OS日志/` 下的是**虚拟机**。
> 其余前缀（`android-client_`/`aphone_`/`debian-client_`/`iphone_`/`mac_`/`tci-client_` 等）**只出现在客户端日志**，`aspace_`/`iom_`/`pc_`/`sbc_`/`vdc_` 只出现在对应服务端大类，端类型唯一确定。

### 目录名标识字段解析

端目录名以 `_` 分隔字段（注意：客户端/虚拟机目录的 `IP` 后是 `-` 分隔的用户名/计算机名）：

| 端目录 | 格式 | 可提取字段 |
|---|---|---|
| 服务端（aspace/iom/vdc） | `<前缀>_<IP>` | IP |
| 服务端（pc/sbc） | `<前缀>_<IP>-<用户名>-<计算机名>` | IP、用户名、计算机名 |
| 客户端 | `<前缀>_<IP>-<用户名>-<计算机名>_<终端SN>` | IP、用户名、计算机名、终端 SN |
| 虚拟机 | `<前缀>_<VMID>_<IP>-<用户名>-<计算机名>` | 虚机 ID、IP、用户名、计算机名 |
| 运行节点 | `sp_<节点IP>` | 节点 IP |

- **IP / 节点 IP**：前缀 `_` 之后的第 1 段。
- **终端 SN**：客户端目录末尾最后一段（`_` 之后）。
- **用户名 / 计算机名**：`-` 分隔的中间两段。
- 字段分隔符以实际采集命名为准（`_` 与 `-` 混用），解析时做容错。

## 主流程：识别日志目录 → 判断读取范围 → 定位关键日志

### 步骤 1：确认日志目录与实例

从当前工单绑定和用户描述确认日志目录，不执行解析脚本。使用 support_bundle_map(directory=...) 盘点 hci/ 与 vdi/ 顶层目录及组件实例；返回游标未完成时继续接续。

### 步骤 2：盘点真实存在的端与日志

使用 support_bundle_map 与 support_inventory 盘点当前工单实际存在的目录、实例、端类型和文件格式。只依据盘点结果判断“日志是否存在”，不得凭经验直接检索一个可能不存在的路径。

### 步骤 3：基于现象判断读取范围（本 SKILL 核心职责）

结合用户描述的问题现象 + 故障时间，判断**需要读取哪些日志**：

1. **确定涉及的端**：从问题现象判断涉及哪些端（客户端 + 虚拟机 + VDC …）。例：`7AV盒子接入麒麟虚拟机鼠标滚轮失效` → 涉及 debian/android 客户端 + linux 虚拟机 + HCI 运行节点。
2. **确定日志优先级**：
   - 虚拟机相关问题 → **优先读 `hci/sp_<节点IP>/sf/log/<日期>/`**（运行节点日志），再读 `vdi/虚拟机OS日志/` 对应虚拟机端目录。
   - 客户端相关问题 → 读 `vdi/客户端日志/` 对应客户端端目录。
   - 平台侧问题 → 读 `vdi/VDC日志/` 或 HCI 侧。
3. **按故障时间窗口裁剪**：分析日志应先按故障时间窗口裁剪（按故障时间窗规则执行）：有明确时间点默认前后各 15 分钟；有时间段直接采用；无时间则全量分析并在报告标注。

### 步骤 4：定位各端关键日志

按盘点得到的端类型逐端定位关键日志文件（各端内部日志结构见文末「附录：各端日志目录架构」）：

- **运行节点日志（优先）**：`hci/sp_<节点IP>/sf/log/<日期>/` 下的日志——虚拟机相关问题的日志**优先**从虚拟机运行节点读取，按故障日期定位后再分析。
- **抓包**：`net-packet-<开始>-<结束>.pcap` 文件名内嵌时间范围，可直接对齐故障时间窗；交 `network-packet-analyzer` 分析。
- **dump**：`GuestAppDump` / `GuestOsDump` / `QemuGuestMemDump` / `*.dmp`，交 `vdi-windump-analyzer` 分析。
- **端日志**：按端类型加载 `vdi-log-analyzer` 的 `references/logs-<端类型>.md` 定位关键日志与错误白名单。

---

## 关键日志定位（下游分析用）

优先级：先以 support_bundle_map / support_inventory 返回的实际文件清单确认文件存在，再由 vdi-log-analyzer 按端类型加载 references/logs-<端类型>.md 的详细目录表。禁止凭经验直接 grep 一个可能不存在的路径。

## 故障时间窗口（下游分析用）

分析日志应先按故障时间窗口裁剪（按故障时间窗规则执行）：有明确时间点默认前后各 15 分钟；有时间段直接采用；无时间则全量分析并在报告标注。
抓包文件 `net-packet_<开始>-<结束>.pcap` 文件名内嵌时间范围，可据此快速筛选覆盖故障时间的抓包，无需逐包解析。

---

# 附录：各端日志目录架构

> 本节记录每个端目录**内部**的日志文件结构（"端目录里有什么日志、关键日志是哪个"），供定位关键日志参考。
> 端目录本身以 `<前缀>_<标识>` 命名（见前文），端目录**内部**的日志结构如下。

## 客户端日志（端目录内部结构）

### windows 客户端（`windows_<IP>-<用户名>-<计算机名>_<终端SN>`）

```
端目录/
├── vdi-Logs/                          # VDsso/并口/串口/剪贴板等
├── Windows-gp/                        # 组策略相关
├── Windows-dump/                      # 系统蓝屏 dump
├── windebug/                          # 调试日志
├── Windows-Logs/                      # Windows 事件日志
├── clientbefore556/                   # 556 之前客户端组件
├── devicelog/                         # 设备日志
├── NVDIA/                             # 显卡相关
├── Environment/                       # 系统环境快照（sysinfo/ipconfig/进程列表）
└── net-packet_<开始>-<结束>.pcap       # 抓包
```

> 关键日志：`ecagent.log`（客户端主日志）、`client_srv.log`、`csclient.log`、`rvlsession_*.log`。5.9.8 及以上客户端自身日志根在 `%LOCALAPPDATA%/sangfor/vdiclient/log/`。

### linux 客户端（`linux_<IP>-<用户名>-<计算机名>_<终端SN>`）

```
端目录/
├── <username>_local/                  # 登录用户相关
├── agent_log/                         # agent 日志
├── bugreport/                         # 问题上报打包快照
├── client_log/                        # 客户端日志
├── depend_install/                    # 系统依赖包安装
├── root_local/                        # 系统级模块日志
├── NetStatus/                         # 网络延时数据
└── net-packet_<开始>-<结束>.pcap       # 抓包
```

> 关键日志：`vdi_session.xx.log`、`vdi_webui_agent.log`、`vdi_usbip.log`（客户端独有特征）。

### mac 客户端（`mac_<IP>-<用户名>-<计算机名>_<终端SN>`）

关键日志 `CSAgent.log`。目录含 `crash/`（进程崩溃采样）、`NetStatus/`、`RSessionClient_<资源id>/`、`RVLSession_<资源id>/`、`<username>/`、`root/`。

### android 瘦终端（`android-client_<IP>-<用户名>-<计算机名>_<终端SN>`）

关键日志 `logcat.txt`。目录含 `dumpsys/`（SurfaceFlinger 常用于黑屏排查）、`history_logs/`（历史备份 tar.gz）、`recovery/`、`kernel/`（dmesg.txt）、`network-log/`、`logcat*.txt`、`debuggerd*.txt`、`prop.txt`（含 ANDROID8 字段则实为 android8）。

### debian 瘦终端（`debian-client_<IP>-<用户名>-<计算机名>_<终端SN>`）

关键日志 `system.log`。目录即打包后的 `var/log/`：`system.log`、`Xorg.0.log`、`syslog`、`kern.log`、`spicec/`、`lightdm/`、`auth.log`、`<日期>.tar.gz`（历史快照）等。

### TCI 胖终端（`tci-client_<IP>-<用户名>-<计算机名>_<终端SN>`）

关键日志 `log/tci.log`。目录含按时间戳命名的 `<时间点>/log/` + 当前 `log/`（tci.log / tci-mount.log / tc-cfgnet.log / bserver.log 等）。

### iphone 客户端（`iphone_<IP>-<用户名>-<计算机名>_<终端SN>`）

关键日志 `EasyConn.log`。`<App Group 共享存储>/Documents/`：`EasyConn.log`、`EasyConn.bak.log`、`Crash.log`、`L3VPN.log`。

### aphone 客户端（`aphone_<IP>-<用户名>-<计算机名>_<终端SN>`）

关键日志 `AndroidClient.log`。`sdcard/sangfor/`：`process/`、`history_logs/`、`crash/`、`AndroidClient.log`、`DeviceInfo.log`。

## HCI 平台日志（sp 节点，端目录内部结构）

### 虚拟机运行节点（`sp_<节点IP>`）

```
hci/sp_<节点IP>/
├── sf/                                # 服务日志根
│   ├── log/<日期>/                    # ★ 优先分析的日志（按日期分目录）
│   ├── etc/                           # 配置
│   └── cfg/                           # 配置
├── cfs/                               # 配置快照
├── cmd-output/                        # 命令输出（config_info/config_network/log_vs_*/log_network_*/log_slow_disk_*）
├── net-packet-<VMID>-ethx_<开始>-<结束>.pcap   # 虚拟机级抓包
└── net-packet-ethx_<开始>-<结束>.pcap          # 节点级抓包
```

> **优先读取**：虚拟机相关问题的日志，**优先读取虚拟机运行节点 `sp_<节点IP>` 下的 `/sf/log/<日期>/` 下的日志**，按故障日期定位后再分析。

### 虚机 dump / 系统日志（HCI 下）

- `hci/windows_<VMID>_<IP>/`：虚机 dump（`GuestAppDump/`、`GuestOsDump/`、`QemuGuestMemDump/`、`*.dmp`）。
- `hci/linux_<VMID>_<IP>/`：虚机系统日志（`messages`、`kern.log`、`vmtools.log`、`systemd/`）。

## 虚拟机OS日志（端目录内部结构）

### windows 虚拟机（`windows_<VMID>_<IP>-<用户名>-<计算机名>`）

```
端目录/
├── vdi-Logs/                          # Logs(vdinit.log)/spicelog/upm/SRAP 等
├── Windows-Logs/                      # Windows 事件日志
├── Windows-dump/                      # dump
├── vmtools/                           # vmtools 日志
├── Environment/                       # 系统环境快照（含 vdiagentver.txt）
└── net-packet_<开始>-<结束>.pcap       # 抓包
```

> 关键日志：`dvchost.log`（虚拟机桌面组件主日志）、`vdinit.log`（agent 主日志）、`vdagent.log`。

### linux 虚拟机（`linux_<VMID>_<IP>-<用户名>-<计算机名>`）

```
端目录/
├── usr/                               # usr 相关（usr/local/...）
├── agent_log/                         # agent 日志
├── client_log/                        # 客户端日志
└── net-packet_<开始>-<结束>.pcap       # 抓包
```

> 关键日志（`usr/local/sangfor/vdi/log/` 下）：`VDAgent.log`（主日志）、`VDAgent_DVC.log`（与 VDC 通信）、`rvlagent.log`（SPICE 通信）、`system.log`（多模块统一系统日志）、`iom.log`。

## 服务端日志（端目录内部结构）

### VDC（`vdc_<IP>`）

服务日志集中在 `sf/log/<服务>/`，含 `agentd/`、`alarm/`、`cloudmgrd/`、`cluster/`、`desktopd/`、`httpd/`、`policymgrd/`、`taskd/`、`tplmgrd/`、`userd/`、`vdid/`、`vmmgrd/` 等；`var/log/` 下含 chrony/cron/kern/messages/secure 系统日志；`app/appversion` 记录版本、`etc/runtime` 记录运行时配置。每个 `vdc_<IP>` 目录对应一个 VDC 分发节点，分析须指明节点。

### aspace（`aspace_<IP>`）

服务日志集中在 `sf/log/<服务>/`：`alarm/`、`boa/`、`dbproxyd/`、`httpd/`、`policymgrd/`、`session_ng/`、`udmd/`、`vdcmgrd/`、`persistence/` 等；`sf/cache/`（redis/session_ng）；`var/log/` 系统日志。

### IOM（`iom_<IP>`）

宿主机 `/home/iomlog/` 按 Docker 服务分目录：`boot.log`、`web/iom/iom_web_info.log`（Web 后端主业务日志）、`analyser/`、`periodic/`、`cmdb/`、`httpd/`、`nginx/` 等。

### SBC 服务器（`sbc_<IP>-<用户名>-<计算机名>`）

核心日志 `sflogs/rapp/`（sbc1，关键 `app_init.log`）或 `sflogs/xdesk/`（sbc2，关键 `app_xservice.log`），含用户级/系统级子目录；另有 `sbcv1before556/`、`xdesk/`、`vdi-Logs/`、`Windows-Logs/`、`Environment/`。

### PC 纳管服务器（`pc_<IP>-<用户名>-<计算机名>`）

核心日志目录 `sflogs/xdesk/`（与 sbc2 相同），含 SYSTEM/LOCAL SERVICE/sdxdriver/用户级子目录；另有 `xdesk/`、`Windows-Logs/`、`Windows-dump/`、`Environment/`、`devicelog/`。

---

## 失败处理

- **日志目录不存在** → 返回 `log_not_found`，说明期望的日志目录格式。
- **端目录名前缀无法识别** → 归入 `Other日志`，在 `notes` 标注「未识别端」，不臆测端类型。
- **日志目录内仍含压缩包** → 按材料缺口记录，由上传前资料准备环节处理；分析阶段不执行解压。

## 注意事项

- **只读**：本 SKILL 只做目录识别、定位与读取，不修改原始日志文件内容、不解压。
- **端类型以目录名前缀为唯一权威**：`linux_`/`windows_` 靠所属大类区分客户端/虚拟机；其余前缀端类型唯一。
- **不臆测日志存在**：一切以 support_bundle_map / support_inventory 盘点结果为准，禁止凭经验检索可能不存在的路径。
- **解压属于上传前准备**：DSH-V2 不在分析阶段解压压缩包，本 SKILL 只读取已经展开的标准目录。
