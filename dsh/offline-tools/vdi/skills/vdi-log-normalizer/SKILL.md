---
name: vdi-log-normalizer
description: "日志解压与九大类归类（VDI-Auto-Remediation 日志入库的唯一权威入口）。触发场景：(1) 前端传入 Q+日期+编号 的日志压缩包（如 Q2026120500101.zip）需解压并归类到标准目录；(2) 需要把外部日志（URL/本地压缩包/已解压目录）规范化到九大类目录；(3) 需要确认日志目录结构、包命名规范、归类规则、逐级拆解日志（文件名→目录结构→内容）、VDC 两层加密包、嵌套历史包处理。关键词：Q20xxxx.zip、日志解压、日志归类、九大类、逐级拆解、SN前缀、Linux客户端、Linux虚拟机、Debian瘦终端、extract_case、VDC加密包、greatsinfor、嵌套包。"
---

# 日志解压与九大类归类

将售后日志压缩包解压并归类到标准的**九大类目录**，供 `vdi-log-analyzer` 等各分析 SKILL 直接按端类型读取对应日志。

## 核心原则（唯一权威入口）

**本 SKILL 是「日志解压 + 存放规则」的唯一权威来源。** 无论是前端两参数输入、还是其它 SKILL/Agent，凡是需要"识别 Q 包 → 解压 → 归类"都必须走这里，不另行约定目录结构。

- 本 SKILL 的「各端日志目录架构 + 包命名规范」见文末「## 附录：各端日志目录架构」章节（合并自原 `VDI日志目录框架-1202-V2.md`）。
- 解压/归类的**确定性实现**是 `tools/extract_case.py`；盘点清单由 `tools/inventory.py` 产出。
- 时间窗口裁剪由 `tools/time_parse.py` 产出（分析阶段用）。

## 九大类目录（平铺一级）

售后问题单压缩包按 `Q+日期+编号` 命名（例 `Q2026120500101.zip`），解压目标固定为：

```
data/<year>/<month>/<case_id>/
├── manifest.json                    解压工具生成：每个包的归类与路径
├── 客户端日志/                      各端终端日志（windows/linux/mac/android/debian/TCI/iphone/aphone）
├── 虚拟机OS日志/                    虚拟机内 agent / OS 日志（windows虚拟机 / linux虚拟机）
├── VDC日志/                         VDC 服务端日志（两层加密包：外层 tgz → 内层 svpnlog_<ip>）
├── SBC服务器日志/                   sbc1 / sbc2 远程应用
├── PC纳管服务器/                    pc 工作站
├── aspace日志/                      采集包，服务日志在 sf/log/<服务>/
├── IOM日志/                         宿主机 /home/iomlog 按 Docker 服务分目录
├── 平台日志/                        HCI 平台：qemu / sfvt_* / vtpdaemon / vn-manager / kvm
└── Other/                           数据包（pcap/pcapng）、独立 dump/core、其它无法归类日志
```

- **HCI 平台仅有 qemu 日志需要关注**，故「平台日志」只收 qemu / sfvt_* 等平台侧日志。
- dump/core 归属：Windows dump（`.dmp`/`.mdmp`）→ 客户端或虚拟机OS；Linux core → 客户端或虚拟机OS；**无法判定端**的 dump/core 归 `Other`。

## 主流程：识别 Q 包 → 解压 → 归类

### 步骤 1：解析案例编号

从输入（前端「目录：Q…；问题：…」或压缩包文件名）提取案例编号，规则 `Q<年4><月2><日2><编号3+>`：

```bash
python "tools/parse_request.py" --text "目录：Q2026120500101；问题：..." --json
# 或直接对压缩包文件名
python "tools/parse_request.py" --text "Q2026120500101.zip" --json
```

- 取到 `case_id` 后，目标目录为 `data/<year>/<month>/<case_id>/`（由 `tools/common.py` 的 `case_dir_for` 计算）。
- 取不到编号 → 返回 `need_input`，说明期望「Q+日期+编号」格式。

### 步骤 2：解压并归类到九大类目录

**一次性由 `extract_case.py` 完成**（建九大类目录 + 解压 + 归类 + 嵌套包递归 + 生成 manifest），不要手工逐包 unzip/tar：

```bash
# 方式 A：压缩包已在 data/incoming/（推荐，前端传入目录时通常已就位）
python "tools/extract_case.py" --case-id Q2026120500101 --json

# 方式 B：显式指定压缩包路径
python "tools/extract_case.py" --archive "data/incoming/Q2026120500101.zip" --json

# 预览（不解压）
python "tools/extract_case.py" --case-id Q2026120500101 --dry-run --json
```

脚本内部完成：
1. 解析 Q 编号 → 目标目录 `data/<year>/<month>/<case_id>/`；
2. 建立九大类平铺目录；
3. Q 案例聚合包按**包内每个顶层条目**归类到对应大类（不能按外层 Q 包名归类）；
4. 递归解压嵌套包（Android `history_logs/*.tar.gz`、VDC 内层 `svpnlog_*.tgz` 等，限深 3 层）；
5. VDC 两层伪装 Zip：外层加密（密码 `greatsinfor`）→ 内层 `svpnlog_<ip>.tgz` 未加密，整条链走 `zipfile`，**不能用 tar**；
6. 防 Zip-Slip、2GB 解压保护、幂等（目标目录已存在时跳过，除非 `--force`）；
7. 写出 `manifest.json` 记录每个包的归类与路径。

> 返回 `status` 为 `ok` / `partial`（部分包失败，见 manifest）/ `log_not_found`（找不到压缩包，需放到 `data/incoming/` 或 `--archive` 指定）。

### 步骤 3：盘点真实存在的日志

```bash
python "tools/inventory.py" --case-dir "data/2026/12/Q2026120500101" --json
```

输出 `by_category`（九大类存在情况）、`endpoints`（端类型）、`key_logs_found`（关键日志命中）。**下游各 SKILL 必须基于该清单判断"日志是否存在"，不得凭经验直接 grep 一个可能不存在的路径。**

## 归类规则（extract_case.py 实现要点）

| 日志特征 | 归类 |
|---|---|
| `hci`/`vmp`/`platform`/`sfvt_qemu`/`qemu`/`vn-manager`/`kvm`/`vtpdaemon` | `平台日志/` |
| `svpnlog`/`log_<ip>_<port>_<date>.tgz`/`sf/log/`/`blackbox/` | `VDC日志/` |
| `sbc1`/`sbc2`/`rapp`/`xdesk`/`remoteapp` | `SBC服务器日志/` |
| `xhost`/`xservice`/`pc纳管` | `PC纳管服务器/` |
| `aspace`/`vdcmgrd`/`dbproxyd`/`session_ng` | `aspace日志/` |
| `iomlog`/`iom_web_info`/`/iom/` | `IOM日志/` |
| `client`/`ecagent`/`rvlsession`/`logcat`/`prop.txt`/`CSAgent` 等 | `客户端日志/` |
| `vmlog`/`vdagent`/`vdinit`/`dvchost`/`vdshell` | `虚拟机OS日志/` |
| `agent_log`+`client_log` 结构且 client_log 无 vdi_session/vdi_webui_agent/vdi_usbip | `虚拟机OS日志/`（Linux 虚拟机） |
| `agent_log`+`client_log` 结构且 client_log 有 vdi_session/vdi_webui_agent/vdi_usbip | `客户端日志/`（Linux 客户端） |
| 顶层含 `clientbefore556`/`windows-logs`/`windows-dump`/`windows-gp`/`windebug`/`devicelog`/`nvdia` 等（`<用户名>-<计算机名>-Logs/` 结构） | `客户端日志/`（Windows 客户端，工具采集包） |
| 解压后读 `Environment/sysinfo.txt` 判出 `Microsoft Windows` | `客户端日志/`（Windows 客户端） |
| 解压后读 `Environment/sysinfo.txt`/`os-release` 判出 Linux | `客户端日志/`（Linux 客户端） |
| sn `7` 开头（瘦客户端） | `客户端日志/`（需进一步区分 debian/android/TCI） |
| `var/log/`（system.log/Xorg.0.log/spicec） | `客户端日志/`（Debian 瘦终端） |
| `logcat`/`prop.txt`/`dumpsys` | `客户端日志/`（Android 瘦终端） |
| 时间戳 `.tar.gz` + `log/tci.log` | `客户端日志/`（TCI 胖终端） |
| `.pcap`/`.pcapng`/`.cap`/`.pkt`（数据包） | `Other/` |
| `.dmp`/`.mdmp`/`.hdmp`/`.core`/`.evtx`/`windows-dump` | `虚拟机OS日志/`（无法判定端时归 Other） |
| 其它无法归类 | `Other/` |

多条命中取权重最高者；权重定义见 `tools/extract_case.py` 的 `CLASSIFY_RULES`。文件名无法判定时按「逐级拆解日志」章节依次看目录结构、日志内容。

## 逐级拆解日志（核心：文件名 → 目录结构 → 日志内容）

Q 案例聚合包（`Q…zip`）里往往打包了**多个不同类型的日志包**（例如同时含一个瘦终端日志 + 一个虚拟机日志）。这些内层包的文件名**不一定能直接看出归属**，必须**逐级拆解**判断，逐层看：

```
第 1 级：按「压缩包文件名」判断（含 SN 前缀规则）
第 2 级：文件名无法判断 → 解压后按「目录结构」判断（agent_log/client_log、var/log 等）
第 3 级：目录结构也无法判断 → 按「日志内容/文件名」兜底判断
```

### 第 1 级：文件名判断（SN 前缀规则）

> **VDC 控制台导出的终端日志，直接看文件名 SN 前缀即可确定端类型，无需解压。**
> 这是确定性结论，`8PC`/`9LX`/`9MC` 判出后**不再进入后续拆解**。

VDC 控制台导出的终端包命名 `<账号>_<ip>_<版本>_<sn>.zip`，sn 前缀即可判断端类型：

| SN 前缀 | 端类型（确定结论） | 归类 | 是否需要进一步拆解 |
|---|---|---|---|
| `7` 开头（如 `7AV4450033`） | **瘦客户端**（debian/android/TCI 待定） | 客户端日志 | ✅ 需拆解区分 debian/android/TCI |
| `8PC` 开头 | **Windows 客户端**（一定是） | 客户端日志 | ❌ 直接确定 |
| `9LX` 开头 | **Linux 客户端**（一定是） | 客户端日志 | ❌ 直接确定 |
| `9MC` 开头 | **Mac 客户端**（一定是） | 客户端日志 | ❌ 直接确定 |

> **注意**：只有 `7` 开头**需要进一步区分**——它只能确认是瘦客户端，不能直接确定是
> Debian 瘦终端、Android 瘦终端还是 TCI 胖终端，需解压后按目录结构细分（见第 2 级「瘦客户端细分」）。
> `8PC`/`9LX`/`9MC` 分别**确定**是 Windows/Linux/Mac 客户端，不要二次拆解。

例：`ceshi_10.2.141.208_5.9.1.39_7AV4450033.zip` → sn `7AV4450033` 为 `7` 开头 → 客户端日志（瘦客户端），
解压后看 `var/log/` → Debian 瘦终端。

例：`user_10.2.141.5_5.9.1.39_8PC1234567.zip` → sn `8PC` 开头 → **Windows 客户端**（直接确定，不拆解）。
例：`user_10.2.141.5_5.9.1.39_9LX1234567.zip` → sn `9LX` 开头 → **Linux 客户端**（直接确定，不拆解）。
例：`user_10.2.141.5_5.9.1.39_9MC1234567.zip` → sn `9MC` 开头 → **Mac 客户端**（直接确定，不拆解）。

### 第 2 级：目录结构判断（文件名无法判断时）

解压后看**顶层目录结构**：

| 顶层结构特征 | 判定 | 说明 |
|---|---|---|
| 含 `clientbefore556`/`windows-logs`/`windows-dump`/`windows-gp`/`windebug`/`devicelog`/`nvdia` 等 | **Windows（OS 已定）**（工具/脚本采集包，`<用户名>-<计算机名>-Logs/` 结构） | 角色（客户端/虚拟机）再单独判定，见下 |
| 含 `agent_log/` + `client_log/` 目录 | 工具采集的 Linux 日志包（`work_at_<时间戳>.tar` 格式） | 角色（客户端/虚拟机）再单独判定，见下 |
| 含 `var/log/`（system.log / Xorg.0.log / spicec 等） | Debian 瘦终端 | 客户端日志 |
| 含 `vmlog_…` / `SFLogs/agent/` | Windows 虚拟机 | 虚拟机OS日志 |
| 含 `Environment/`（sysinfo.txt / ipconfig.txt / set.txt / AgentVersion） | 读系统信息兜底判 Win/Linux | 见「第 4 级」 |

> **核心：OS 类型与角色（客户端/虚拟机）是两个正交维度。** 目录结构只能判 OS；Windows 客户端与
> Windows 虚拟机、Linux 客户端与 Linux 虚拟机的目录结构**基本一致**，必须靠独立的**角色特征**区分，
> 不能混在单一端类型字符串里误判（详见下方「客户端 vs 虚拟机角色判定」）。

**客户端 vs 虚拟机角色判定**（OS 已判为 Windows/Linux 后）：

| OS | 客户端特征（终端上跑的客户端） | 虚拟机特征（虚拟机内 agent） |
|---|---|---|
| Windows | `clientbefore556/`、`ecagentlog/`、`sflogs/sdxc_client/`、`vdi-Logs/VDsso`/`RVLParport`/`RVLSerial`/`clip`、`csclient.log` | `vdi-Logs/Logs/`（vdinit.log）、`vdi-Logs/upm`、`vdi-Logs/SRAP`、`sflogs/agent/`、`reclog/`、`dvchost.log`/`vdshell.log`/`vdinit.log`/`vddisplay_srv.log`/`upmanagement.log` |
| Linux | `client_log/vdiclient/` 下 `vdi_session`/`vdi_webui_agent.log`/`vdi_usbip.log` | `agent_log/` 下 `VDAgent.log`/`VDAgent_DVC.log`/`rvlagent.log`/`iom.log`、`usr/local/sangfor/vdi/log/` |

> 判定优先级：**客户端特征优先**（`clientbefore556`/`sdxc_client`/`vdi_session` 等是客户端绝对独有，命中即客户端）。
> 注意：`vdagent.log`/`vdservice.log`/`vdi-Logs/spicelog` 是「客户端和虚拟机都有」的弱特征（物理 PC 客户端也装
> vdagent 组件支持远程桌面），**不能**作为虚拟机专属判定。

> 工具采集的 Linux 日志包（`work_at_*.tar`）部分场景被**手动压缩**成 `.zip`（如 `2026-12.zip`），文件名看不出归属，必须解压后看结构。

**瘦客户端细分**（SN `7` 开头只能确认瘦客户端，需解压后进一步区分）：

| 解压后结构特征 | 判定 |
|---|---|
| 含 `var/log/`，且下有 `system.log` / `Xorg.0.log` / `spicec` / `adesk-update.log` 等 | **Debian 瘦终端** |
| 含 `logcat.txt`（或 `logcat-*.txt`）/ `prop.txt` / `dumpsys/` / `logcatDump/` / `history_logs/` | **Android 瘦终端**（android4 / android8） |
| 顶层为按时间戳命名的 `.tar.gz` 历史备份 + 当前 `log/` 目录（`log/` 下有 `tci.log` / `tc-cfgnet.log` / `bserver.log` 等） | **TCI 胖终端** |

例：`ceshi_..._7AV4450033.zip`（sn 7 开头）解压出 `var/log/`（system.log、Xorg.0.log、spicec）→ **Debian 瘦终端**。

### 第 3 级：内容兜底（目录结构也无法判断时）

按日志文件名先判 OS，再判角色：

- **Windows 特征**（`dvchost.log` / `vdshell.log` / `vdinit.log` / `vdagent.log` / `vddisplay_srv.log` / `upmanagement.log` / `ecagent` / `csclient` / `sdxc_client` / `clientbefore556` / `windows-logs`）→ **Windows**，角色再判客户端/虚拟机。
- **Linux 特征**（`VDAgent.log` / `VDAgent_DVC.log` / `rvlagent.log` / `iom.log` / `vdi_session` / `vdi_webui_agent` / `vdi_usbip` / `vdiclient` / `spicec` / `xorg.0.log`）→ **Linux**，角色再判客户端/虚拟机。
- 角色判定同「客户端 vs 虚拟机角色判定」表：客户端特征优先，agent 日志判虚拟机。

### 第 4 级：读系统信息兜底（结构/文件名都无法判断 Win/Linux 时）

若目录结构和日志文件名都判不出系统类型，**读解压后的系统信息文件**判断 OS：

- 找 `Environment/sysinfo.txt`、`ipconfig.txt`、`set.txt`、`AgentVersion*.txt`、`os-release`、`lsb-release` 等。
- `sysinfo.txt` 含 `Microsoft Windows` / `Windows 11` / `Windows 10` / `x64-based PC`，或存在 `ipconfig.txt` → **Windows**（角色再判客户端/虚拟机）。
- 存在 `os-release` / `lsb-release`，或 `sysinfo` 含 `Linux`/`Ubuntu`/`Debian`/`CentOS`/`Kylin`/`UOS` → **Linux**（角色再判客户端/虚拟机）。

> 这是兜底手段，用于**校准放错目录的日志**：一旦系统信息判出 Windows/Linux，而该日志此前被归到
> Linux/Other，应重归类；角色（客户端/虚拟机）按「客户端 vs 虚拟机角色判定」表进一步判断。

### 父目录判定后，子目录不再重复判断（重要）

**逐级拆解一旦在父目录级确认了归属，该父目录下所有子目录/文件都归同一端**，不再对每个子目录重复判断。

例如 `Q2026113001397.zip` 里有两个内层包：

1. `2026-12.zip` → 文件名无法判断 → 解压看结构 → `agent_log`+`client_log` 且无客户端特征 → **Linux 虚拟机**，其下所有文件（`agent_log`、`client_log`、各 `.txt`/`.log`）全归虚拟机OS日志。
2. `ceshi_10.2.141.208_5.9.1.39_7AV4450033.zip` → sn `7` 开头 → **客户端日志（Debian 瘦终端）**，其下 `var/log/` 所有文件（含 `2026-12-01.tar.gz` 历史快照）全归客户端日志，不再单独判断。

**只有父目录（顶层条目）需要判断**，父目录一旦确定，内部不再拆分。

> 注：Debian 瘦终端 `var/log/<日期>.tar.gz`、TCI 顶层 `<时间戳>.tar.gz` 等**历史快照**属于该端日志的一部分，解压时保留在原端日志目录内，**不**单独抽出归类。

## 包命名规范（供解析辅助字段参考）

- 案例包：`Q<年4><月2><日2><编号3+>.zip` → `data/2026/12/Q2026120500101/`。
- Windows 统一收集包：`<windows用户名>-<计算机名>-Logs.zip`（同一工具在客户端/虚拟机/SBC/PC 上收集，靠内容区分角色）。
- VDC 控制台导出终端包：`<终端账号>_<终端ip>_<版本>_<终端sn>.zip`；sn 规则：`7` 瘦客户端（需进一步区分 debian/android/TCI）、`8PC` Windows 客户端、`9LX` Linux 客户端、`9MC` Mac 客户端。
- VDC 控制台导出虚拟机包：`vmlog_<虚拟机名>_<资源id>_<导出时间>.zip`。
- VDC 服务端包：`log_<vdc-ip>_<port>_<date>.tgz`，**两层伪装 Zip**（外层加密密码 `greatsinfor` → 内层 `svpnlog_<ip>.tgz` 未加密）。
- winserver 包：`log_<winserver-ip>_<导出时间>.zip`。
- IOM：宿主机 `/home/iomlog/` 按 Docker 服务分目录。

> 文件名格式仅用于**辅助提取** sn/资源id/ip 等字段；解压目标目录始终由归类规则/九大类决定，不因文件名不合规而报错。

## 嵌套包处理

- Android `history_logs/*.tar.gz`、`logcatDump/*.gz`：需二次解压，可能多份。
- Debian/TCI 按日期命名的 `.tar.gz`：历史快照，与当前日志同目录。
- VDC 内层 `svpnlog_<ip>.tgz`：每个对应一个分发节点，分析时须指明节点。
- `extract_case.py --no-deep` 可关闭递归；默认递归 3 层，超过则在 manifest 记录。

## 兼容旧能力：外部日志 URL / 本地包预处理

历史版本曾用 `dsh/offline-tools/vdi/skills/vdi-log-normalizer/scripts/normalize_logs.py` 处理「下载 URL / 本地压缩包 / 已解压目录」三类输入，并将日志按 `log_type`（终端日志/agent日志/qemu日志/vdc日志/aspace日志/IOM日志）解压到 6 类目录。**该 6 类结构已废弃，统一为九大类。**

- 若仍需处理"URL 下载 + 按类型选包"的场景，`normalize_logs.py` 的 `log_type → subdir` 映射已对齐九大类（见 `dsh/offline-tools/vdi/skills/vdi-log-normalizer/scripts/normalize_logs.py` 的 `TYPE_TO_SUBDIR`）。
- 但在主流程（前端传 Q 包）中，**优先用 `extract_case.py`**，它同时处理下载件已落地到 `data/incoming/` 的情况。

## 关键日志定位（下游分析用）

优先级：先按 `inventory.py` 的 `key_logs_found` 确认文件真实存在，再由 `vdi-log-analyzer` 按端类型加载 `skills/vdi-log-analyzer/references/logs-<端类型>.md` 的详细目录表。禁止凭经验直接 grep 一个可能不存在的路径。

## 故障时间窗口（下游分析用）

分析日志应先按故障时间窗口裁剪（见 `tools/time_parse.py`）：有明确时间点默认前后各 15 分钟；有时间段直接采用；无时间则全量分析并在报告标注。

---

# 附录：各端日志目录架构

> 本节合并自原 `VDI日志目录框架-1202-V2.md` 权威原文，记录每个端类日志包里"有什么、包怎么命名"，供解压后定位关键日志参考。收集方式与九大类映射见前文。

## 客户端日志

终端 sn 规则：7 开头瘦客户端（需进一步区分 debian/android/TCI）、8PC 开头 Windows 客户端、9LX 开头 Linux 客户端、9MC 开头 Mac 客户端。

### windows客户端

日志包命名：两种来源——VDC 管理界面导出 `<终端账号>_<终端ip>_<终端版本>_<终端sn>.zip`（例 `7组_177.1.80.29_5.9.8.777_8PC76206c8.zip`，sn 8PC 开头为 Windows 客户端）；工具或脚本在客户端机器上收集 `<windows用户名>-<计算机名>-Logs.zip`（仅客户端相关目录有内容）。PC一体化客户端底层同为 Windows 客户端，收集逻辑相同；一体化模式日志另在终端统一日志根 `SFLogs/SYSTEM/{用户名}/` 与 `SFLogs/SYSTEM/event/`。

VDC 管理界面导出（5.9.8）包结构：

```
./
├── client/
│   ├── Administrator/                 # 用户级客户端日志
│   │   ├── ecagent.log                # 客户端主日志
│   │   ├── rvlsession_*.log           # 虚拟桌面会话日志
│   │   ├── SBCSession_*.log           # SBC 远程应用会话日志
│   │   ├── csclient.log               # 客户端进程日志
│   │   ├── app_client.log             # 客户端进程日志
│   │   ├── client_srv.log             # 客户端服务日志
│   │   ├── lib_usbcam.log             # USB 摄像头日志
│   │   └── SangforUpdate.log          # 升级日志
│   └── SYSTEM/                        # 系统级客户端日志
└── sdxc_client/
    ├── Administrator_local/           # 用户级 sdxc 日志（sdxc_client.log / vdiConfigTool.log / vdiDiagnosisTool.log）
    ├── SYSTEM_local/                  # 系统级 sdxc 日志（sdxc_agent.log / sdxc_monitor.log）
    ├── Environment/                   # 系统环境快照（ipconfig/进程列表/disk/programlist 等）
    └── NetStatus/<服务器ip>/<日期>     # 网络延时上报数据
```

工具或脚本收集包结构：

```
<windows用户名>-<计算机名>-Logs/
├── clientbefore556/                   # 556 之前客户端组件
│   ├── rvlsession/                    # 会话日志
│   ├── log/                           # VDI\Log
│   ├── dmp/                           # VDI\Dump
│   ├── vdi/dmp/                       # 会话崩溃 dump
│   ├── Camera/                        # 摄像头重定向日志
│   └── ecagentlog/                    # 客户端主日志 ecagent.log
├── vdi-Logs/
│   ├── RVLParport/                    # 并口映射日志
│   ├── RVLSerial/                     # 串口映射日志
│   ├── VDOptAppUI/                    # 外设重定向 UI 日志（待校对归属）
│   ├── VDsso/                         # 单点登录日志（待校对归属）
│   ├── clip/                          # 剪贴板日志（待校对归属）
│   └── Edu/                           # 教学组件 VDEdu 日志（教学场景）
├── Windows-Logs/                      # Windows 事件日志（30天）
├── Windows-dump/                      # 系统蓝屏 dump（Minidump + MEMORY.DMP，30天）
├── Environment/                       # 系统环境：AgentVersion/sysinfo/ipconfig/进程列表等
├── Windows-gp/                        # 组策略结果（gpresult）
├── devicelog/                         # 驱动/应用安装日志（setupapi）
├── windebug/                          # Windows Debug 日志
└── NVDIA/                             # NV 显卡授权日志
```

注：5.9.8 及以上客户端自身日志根在 `%LOCALAPPDATA%/sangfor/vdiclient/log/`。

### linux客户端

日志包命名：`<账号>_<终端ip>_<版本>_<终端sn>.zip`（sn 9LX 开头）。日志根目录 5.9.8 前后不同。

```
<日志根目录>/
├── bugreport/                         # 5.9.8前：问题上报打包快照
├── depend_install/                    # 5.9.8前：系统依赖包安装
├── NetStatus/                         # 5.9.8前：网络延时数据
├── <username>_local/                  # 5.9.8后：登录用户相关
└── root_local/                        # 5.9.8后：系统级模块日志
```

> **工具采集的 Linux 日志包（work_at_*.tar 格式）区分 Linux 客户端 vs Linux 虚拟机**：
> 工具采集包解压后通常有 `agent_log/` 和 `client_log/` 两个目录。**优先看 `client_log/`**：
> - `client_log/vdiclient/vdi_session/` 下有 `vdi_session.xx.log`，**或** `client_log/vdiclient/` 下有
>   `vdi_webui_agent.log`、`vdi_usbip.log` 等 → **Linux 客户端**。
> - 没有上述特征 → **Linux 虚拟机**（此时 `agent_log/` 下是 `VDAgent.log` 等 agent 日志）。
>
> 部分场景该工具采集包被手动压缩成 `.zip`（如 `2026-12.zip`），文件名看不出归属，须解压后按上述结构判断。

### mac客户端

日志包命名：`<账号>_<终端ip>_<版本>_<终端sn>.zip`（sn 9MC 开头），关键日志 CSAgent.log。

```
<日志根目录>/
├── crash/                             # 进程崩溃采样
├── NetStatus/                         # 5.9.8前：网络延时数据
├── RSessionClient_<资源id>/           # 5.9.8前：sbc1 远程应用会话
├── RVLSession_*/                      # 会话日志（按资源分）
├── <username>/                        # 5.9.8后：登录用户相关
└── root/                              # 5.9.8后：系统级模块日志
```

### android瘦终端（android4 / android8）

日志包命名：终端抓日志工具/TCAgent 日志收集导出（sn 7 开头），关键日志 logcat.txt。两者目录结构基本相同，android8 多 logcatDump 历史打包；prop.txt 含 ANDROID8 字段则实为 android8。

```
./
├── dumpsys/                           # dumpsys 各服务输出（activity/cpuinfo/media.camera/media.player/
│                                      #   meminfo/SurfaceFlinger 等，SurfaceFlinger 常用于黑屏排查）
├── history_logs/                      # 历史备份包（按时间戳命名的 .tar.gz，需解压，可能多个）
├── kernel/
│   ├── dmesg.txt                      # 内核日志
│   └── last_kmsg.txt                  # （android4）上次开机的内核日志
├── logcatDump/                        # （android8）logcat 历史备份（按时间戳的 .gz，需解压）
├── other/                             # 显示器配置 / 定时开关机计划（rtc_plan.xml）/ EDID 数据
├── recovery/                          # 升级/安装日志（last_install/last_log/log；
│                                      #   android8 另有 last_flag/last_kmsg/last_locale 及多份备份）
├── network-log/                       # （android4）网络相关日志
├── debuggerd-ec-*.txt                 # （android4）EasyConnect 进程线程堆栈
├── debuggerd.txt                      # （android8）EasyConnect 进程线程堆栈
├── logcat-EasyConnect.txt             # （android4）EasyConnect 日志
├── logcat-TCAgent.txt                 # （android4）TCAgent 日志
├── last_logcat.txt                    # （android8）logcat.txt 备份
├── logcat.txt                         # Android 系统日志（关键）
├── prop.txt                           # 系统属性
└── sysinfo.txt                        # 系统信息
```

### debian瘦终端

日志目录命名：日志收集打包后的 `var/log/` 目录，关键日志 system.log。

```
var/log/
├── <日期>.tar.gz                      # 历史日志打包（按日期命名，需解压，可能多份）
├── adesk-update.log                   # 系统更新前端日志
├── apt/                               # apt 日志（eipp.log.xz / history.log / term.log）
├── auth.log                           # 系统登录认证日志
├── boot.log                           # 系统启动日志
├── btmp                               # 登录失败记录
├── bugreport/                         # SPICE 客户端崩溃堆栈
├── camera_clnt.log                    # 高拍仪/摄像头重定向客户端日志
├── clean_os_vendor.log                # （研发文档未注明用途）
├── daemon.log                         # 系统守护进程日志
├── debug                              # 系统调试日志
├── displaylink/                       # DisplayLink 多屏显示驱动日志
├── displaylink-base-install-log.txt   # DisplayLink 驱动安装日志
├── dpkg.log                           # dpkg 包安装日志
├── edid/.../card0-HDMI-A-*/edid       # HDMI 显示器 EDID 数据
├── fontconfig.log                     # 字体配置缓存日志
├── kern.log                           # 内核日志（USB/UVC 驱动）
├── kmsg                               # 内核环形缓冲日志
├── lastlog                            # 用户最后登录记录
├── lightdm/                           # 显示管理器日志（lightdm.log / x-0.log）
├── lost+found                         # fsck 恢复文件
├── messages                           # 系统消息日志
├── moreSysMessage                     # 系统扩展消息记录
├── NetStatus/                         # 网络延时上报（按日期命名）
├── private                            # 私有目录
├── spicec/                            # SPICE 独享桌面客户端日志（spicec.log）
├── syslog                             # 系统全局日志
├── system.log                         # 系统与 adesk-ec 日志（关键）
├── themeLog                           # 主题/配置同步日志
├── user.log                           # adesk agent 日志
├── wtmp                               # 登录历史记录
└── Xorg.0.log                         # Xorg 日志
```

### TCI胖终端

日志包命名：采集包两层——顶层按时间戳命名的 `.tar.gz` 历史备份（需解压）+ 当前 `log/` 目录。

```
./
├── 2026-03-22_19.49.54.tar.gz         # 历史时间点备份
├── 2026-03-22_19.57.56.tar.gz
└── log/                               # 当前日志
    ├── bserver.log                    # UCC 本地 Web 管理后端 + 客户端控制代理
    ├── tci.log                        # 整机启动流程主控日志
    ├── tci-mount.log                  # tc 系统分区挂载与 NTFS 卷信息
    ├── tci-delete-image.log           # 镜像删除/授权协议交互
    ├── tci-update-global-partinfo.log # 全局分区信息表更新
    ├── tc-status.log                  # 周期硬件信息（disk/memory/cpu）
    ├── tc-cfgnet.log                  # 网卡枚举与网络配置
    ├── tc-ethnserv.log                # 网卡链路状态轮询
    ├── tc-wifiserv.log                # 无线网卡初始化
    ├── diskenv.log                    # 磁盘/分区环境探测
    ├── ntfsfix.log                    # 系统分区挂载状态与修复
    ├── detect-legacyfs.log            # 文件系统驱动检测
    ├── sysinfo.txt                    # ifconfig/ps/meminfo 快照
    ├── udhcpc.log                     # DHCP 租约过程
    └── kernel/
        └── dmesg.txt                  # 内核环形缓冲区日志
```

### iphone客户端

与 aphone 的区别：iphone 是 iOS 设备客户端，aphone 是安卓手机客户端，两者平台与日志路径不同。日志目录命名：App Group 共享存储 Documents 目录，主日志 EasyConn.log。

```
<App Group 共享存储>/Documents/
├── EasyConn.log                       # 主日志（所有模块）
├── EasyConn.bak.log                   # 主日志备份
├── Crash.log                          # 崩溃日志
├── L3VPN.log                          # L3VPN 模块日志
└── L3VPN.bak.log
```

### aphone客户端

安卓手机客户端。日志目录命名：`/sdcard/sangfor/`，主日志 AndroidClient.log。

```
/sdcard/sangfor/
├── process/                           # 各进程独立日志
├── history_logs/                      # 历史 logcat（最多10个，每个≤5MB）
├── crash/                             # 崩溃日志
├── AndroidClient.log                  # Java 层主日志
├── DeviceInfo.log                     # 设备信息（打包时生成）
└── appversion.log                     # 应用版本（打包时生成）
```

## 虚拟机OS日志

### windows虚拟机

日志包命名：VDC 管理界面导出 `vmlog_<虚拟机名称>_<资源id>_<导出日志时间>.zip`（例 `vmlog_win10-AI0010_2组_23_20261202.zip`）；工具或脚本在虚拟机里收集 `<windows用户名>-<计算机名>-Logs.zip`。两种收集来源：

来源一 VDC 管理界面导出（5.9.8）：

```
vmlog_<虚拟机名称>_<资源id>_<导出日志时间>.zip
└── SFLogs/
    ├── agent/
    │   ├── Administrator/             # 用户级 agent 日志
    │   │   ├── dvchost.log            # 虚拟机桌面组件主日志
    │   │   ├── vdshell.log            # vdshell 日志
    │   │   ├── vdhook.log             # vdhook 日志
    │   │   ├── rvlclip.log            # 剪贴板日志
    │   │   ├── rvlvprinter.log        # 虚拟打印机日志
    │   │   ├── sfcdopt.log            # 外设优化日志
    │   │   ├── svolagent.log          # svolagent 日志
    │   │   ├── vdagent.log            # vdagent 日志
    │   │   ├── vddisplay_srv.log      # 显示服务日志
    │   │   ├── vdhelper.log           # vdhelper 日志
    │   │   ├── vdmonitor.log          # vdmonitor 日志
    │   │   ├── rvlservice.log         # rvl 服务日志
    │   │   └── RemoteAppPrintUpdate.log   # 远程应用打印更新日志
    │   ├── SYSTEM/                    # 系统级 agent 日志（cfgtool.log / dvchost.log 等）
    │   ├── sangfor/                   # sangfor 账户 agent 日志（另含 upmanagement.log，UPM 日志）
    │   └── everyone/                  # 公共账户 agent 日志
    ├── upm/
    │   ├── Administrator/             # 用户级 UPM 日志
    │   └── SYSTEM/                    # 系统级 UPM 日志
    └── Environment/                   # 系统环境快照（含 vdiagentver.txt，agent 版本）
```

来源二 工具或脚本收集（老版 Agent 5.9.x）：

```
<windows用户名>-<计算机名>-Logs/
├── vdi-Logs/
│   ├── Logs/                          # agent 主日志 vdinit.log（%vdi%\Logs）
│   ├── spicelog/                      # vdagent.log / vdservice.log / agent 崩溃 dump
│   ├── gpcapture/                     # GPCapture 抓屏日志
│   ├── upm/                           # UPM 用户配置重定向日志
│   ├── SRAP/                          # 本地磁盘映射日志
│   ├── AgentAppLockerScripts/         # AppLocker 脚本
│   └── Edu/                           # 教学组件 VDEdu 日志（教学场景）
├── vmtools/
│   ├── FastIO/                        # FastIO 日志（30天）
│   └── Sfp2v/                         # Sfp2v 日志（30天）
├── reclog/                            # 录屏日志（还原模式/池模式）
├── sflogs/
│   └── agent/                         # Agent 日志根（c:\sflogs，30天）
├── Windows-Logs/                      # Windows 事件日志（30天）
├── Windows-dump/                      # 系统蓝屏 dump（30天）
├── Environment/                       # 系统环境 8 项
├── Windows-gp/                        # 组策略结果
├── devicelog/                         # 设备安装日志
├── windebug/                          # Windows Debug 日志
└── NVDIA/                             # NV 显卡授权日志
```

### linux虚拟机

日志包命名：`vmlog_<虚拟机名称>_<资源id>_<导出日志时间>.zip`，关键日志 system.log。

```
usr/local/sangfor/vdi/log/
├── VDAgent.log                        # VDAgent 进程主日志
├── VDAgent_DVC.log                    # VDAgent 与 VDC 通信日志
├── rvlagent.log                       # RVLAgent SPICE 通信日志
├── system.log                         # 多模块统一系统日志（关键）
├── iom.log                            # IOM 相关日志
└── VDAgent.log.old                    # VDAgent.log 备份
```

> **工具采集的 Linux 日志包（work_at_*.tar 格式）**：解压后为 `agent_log/` + `client_log/` 结构，
> `agent_log/` 下是 `VDAgent.log`、`VDAgent_DVC.log`、`iom.log` 等 agent 日志；`client_log/` 下
> 通常只有 `vdiclient/depend_install/install.log` 等，**没有** `vdi_session`/`vdi_webui_agent.log`/
> `vdi_usbip.log`。该结构即为 Linux 虚拟机日志（与 Linux 客户端的区分见「linux客户端」章节注）。

## VDC日志

日志包命名：`log_<vdc-ip>_<vdc-port>_<导出日志日期>.tgz`。.tgz 实为两层伪装 Zip：外层加密（密码 greatsinfor，`unzip -P greatsinfor` 解开），内层 `svpnlog_<节点ip>.tgz` 未加密（unzip 直接解开），整条解压链只能用 unzip。每个内层节点包对应一个 VDC 分发服务器节点，分析需按节点区分。

```
log_<vdc-ip>_<端口>_<日期>.tgz
├── svpnlog_<节点ip>.tgz               # 内层节点包（原包保留）
└── svpnlog_<节点ip>/（节点包解压根）
    ├── app/
    │   └── appversion                 # 版本标识
    ├── etc/
    │   └── runtime/
    │       ├── clusterd/log           # 集群运行时日志
    │       └── iptun                  # 隧道运行时
    ├── sf/
    │   └── log/                       # 服务日志主目录（每服务一个子目录；
    │       │                          #   多数服务目录同构，另含 grpc.log 与 zion.log）
    │       ├── agentd/                # 终端 Agent 服务（agentd.log）
    │       ├── alarm/                 # 告警（alarm.log / alarm.sq3）
    │       ├── appstackmgrd/          # 应用栈管理服务（appstackmgrd.log / task.log）
    │       ├── blackbox/              # 黑匣子巡检（YYYYMMDD.tgz 归档；today/ 含 cpu/meminfo/ifconfig/
    │       │                          #   dmesg/top_cpu/top_mem/vmstat/route 等系统快照）
    │       ├── boa/                   # BOA Web 服务（boa.log / login.log / upload_appstore_file.log）
    │       ├── bugreport/             # 故障上报（new/ bak/ 各进程崩溃堆栈：tcmgrd/vdagentd/tsmanager/
    │       │                          #   schedule/schannel/sslnotifier 等）
    │       ├── cloudmgrd/             # 云管理服务（cloudmgrd.log / cloudmgrd_error.log / task.log /
    │       │                          #   stack.log / tpllayerapi.log / tpllayermgr.log / aksk/log/）
    │       ├── cluster/               # 集群（agent/ 健康检查 health.log；server/ server.log 与
    │       │                          #   api-manager/api-server/scheduler；file_sync.log 文件同步）
    │       ├── clusterd/              # 集群服务（clusterd.log）
    │       ├── cron/                  # 定时任务（blackbox/告警检查/日志轮转/RTC同步/会话清理/
    │       │                          #   coredump清理/hids/logcenter 等）
    │       ├── daemon/                # 核心汇总（customize.log；service/ 与 system/ 按日 .sq3 + today.sq3）
    │       ├── desktopd/              # 桌面管理服务（desktopd.log / task.log）
    │       ├── dfwmgrd/               # 防火墙管理服务（dfwmgrd.log / dfwmgrd_error.log）
    │       ├── httpd/                 # httpd 服务（access_log / error_log / vdi.log VDI 业务日志）
    │       ├── iomproxyd/             # IOM 代理服务（iomproxyd.log）
    │       ├── license_ng/            # 授权管理（license_ng.log / server_license.log）
    │       ├── ngswaf/                # WAF 防护（logs/ 下 boa 与 openapi 访问及错误日志；
    │       │                          #   ngswaf_block.log 拦截；ngswaf_start.log 启动）
    │       ├── opengauss/             # OpenGauss 数据库（pg_log/server_日期.log；bin/gs_ctl/gs_guc/gs_initdb；
    │       │                          #   sql_monitor/slow_query_log 慢查询；asp_data/mem_log/pg_perf）
    │       ├── persistence/           # 持久化日志（audit/ 审计、seclog/ 安全、alarm/ 告警、user/ 用户，
    │       │                          #   均按日 .sq3 + today.sq3；retain/ 隐私策略操作）
    │       ├── php-cgi/               # php.log
    │       ├── policymgrd/            # 策略管理服务（policymgrd.log）
    │       ├── reboot/                # 重启记录
    │       ├── redis/                 # Redis 缓存（redis.log / redis-shell.log）
    │       ├── scp_auth_agent/        # 认证 Agent（authorize_client_log<日期>）
    │       ├── spbetter/              # 特殊应用（plugin.log / 按日期 log）
    │       ├── taskd/                 # 任务调度服务（taskd.log）
    │       ├── tplmgrd/               # 模板管理服务（tplmgrd.log / task.log）
    │       ├── tsmanager/             # 远程应用服务（tsmanager.log）
    │       ├── upgrade/               # 升级（upgrade.log / pre_check.log / install.log / dispose.log /
    │       │                          #   cfgupdate/ 配置转换与策略汇总；文件随版本略有差异）
    │       ├── userd/                 # 用户管理服务（userd.log）
    │       ├── vdid/                  # 终端接入服务（vdid.log）
    │       ├── vmmgrd/                # 虚拟机管理服务（vmmgrd.log / task.log / stack.log）
    │       ├── xcentral_auth_agent/   # xcentral 认证 Agent（按日期 log）
    │       ├── xcentral_auth_rest/    # xcentral 认证 REST（按日期 log）
    │       ├── ztatoken/              # 零信任（ztaevd.log）
    │       ├── shellcall.log          # systemctl 调用链
    │       ├── legacy_monitor.log     # 旧版监控
    │       ├── vmtools-install.log    # vmtools 安装记录
    │       └── system_base_info.txt   # 系统基础信息快照
    └── var/
        └── log/
            ├── chrony/                # 时间同步（chronyd.log / tracking.log）
            ├── cron                   # 定时脚本执行日志（按日 .gz 归档）
            ├── kern                   # 内核日志（按日 .gz 归档）
            ├── messages               # 系统 dmesg 日志（按日 .gz 归档）
            └── secure                 # 安全日志（按日 .gz 归档）
```

## SBC服务器日志

### SBC服务器（sbc1 / sbc2 远程应用）

SBC 服务器同样使用 Windows 工具或脚本收集，收集逻辑与客户端/虚拟机相同，服务器角色相关目录有内容。日志包命名：完整收集为 `<主机名>-Logs.zip`；winserver 日志包 `log_<winserver-ip>_<导出日志时间>.zip`。

```
<windows用户名>-<计算机名>-Logs/（或 <主机名>-Logs/）
├── sflogs/                            # c:\sflogs（30天）
│   ├── rapp/                          # （sbc1）核心服务日志，关键日志 app_init.log
│   └── xdesk/                         # （sbc2）核心服务日志，关键日志 app_xservice.log
├── sbcv1before556/                    # SBC1.0 556 之前版本日志（RemoteAppServer）
├── xdesk/                             # 556 版本 xdesk 日志
├── vdi-Logs/                          # VDI 组件日志（如存在）
├── vdedu/                             # VDEdu 日志（如存在）
├── devicelog/                         # 设备安装日志
├── vmtools/                           # vmtools 日志
│   ├── FastIO/                        # FastIO 日志
│   └── Sfp2v/                         # Sfp2v 日志
├── NVDIA/                             # NV 显卡授权日志
├── Windows-Logs/                      # Windows 事件日志（30天）
├── Windows-dump/                      # 系统蓝屏 dump（30天）
├── Windows-gp/                        # 组策略结果
└── Environment/                       # 系统环境 8 项
```

从运行中的服务器仅拷贝核心日志时：

```
rapp/（sbc1）
├── <用户名>/                           # 用户日志目录
├── SYSTEM/                            # 系统级日志目录
└── _VDI_<用户名>/                      # VDI 远程桌面用户日志目录

sflogs/xdesk/（sbc2）
├── SYSTEM/                            # 系统级日志
├── LOCAL SERVICE/                     # LOCAL SERVICE 账户日志
├── sdxdriver/                         # SDX 驱动日志（部分环境有）
├── <username>/                        # 用户级日志（每个登录用户一个目录）
├── <COMPUTERNAME>$/                   # 计算机账户日志
├── Administrator/                     # Administrator 用户日志（部分环境有）
├── _VDI_<userid>/                     # VDI 虚拟用户日志（多租户）
└── gpupdateS-<sid>-<index>.txt        # 组策略更新日志（根级多个）
```

## PC纳管服务器

### pc工作站

同样使用 Windows 工具或脚本收集，收集逻辑相同，工作站角色相关目录有内容。核心日志目录与 sbc2 相同为 `sflogs/xdesk/`。

```
<windows用户名>-<计算机名>-Logs/
├── sflogs/
│   └── xdesk/                         # 核心日志目录
│       ├── SYSTEM/                    # 系统级日志
│       ├── LOCAL SERVICE/             # LOCAL SERVICE 账户日志
│       ├── sdxdriver/                 # SDX 驱动日志（部分环境有）
│       ├── <username>/                # 用户级日志
│       ├── <COMPUTERNAME>$/           # 计算机账户日志
│       ├── Administrator/             # Administrator 用户日志（部分环境有）
│       ├── _VDI_<userid>/             # VDI 虚拟用户日志（多租户）
│       └── gpupdateS-<sid>-<index>.txt    # 组策略更新日志
├── xdesk/                             # 556 版本 xdesk 日志
├── Windows-Logs/                      # Windows 事件日志（30天）
├── Windows-dump/                      # 系统蓝屏 dump（30天）
├── Windows-gp/                        # 组策略结果
├── Environment/                       # 系统环境 8 项
├── devicelog/                         # 设备安装日志
├── windebug/                          # Windows Debug 日志
└── NVDIA/                             # NV 显卡授权日志
```

## aspace日志

日志包命名：采集包顶层保留原始包 `svpnlog_<IP>.tgz`，服务日志集中在 `sf/log/<服务>/`。

```
./
├── svpnlog_<IP>.tgz                   # 原始采集包
├── app/
│   └── appversion                     # 系统版本信息
├── etc/
│   └── runtime/clusterd/log           # 集群运行时日志
├── sf/
│   ├── cache/
│   │   ├── redis/                     # Redis 持久化（appendonly.aof / dump.rdb）
│   │   └── session_ng/                # 会话缓存（session.sq3）
│   └── log/
│       ├── alarm/                     # 告警日志（alarm.log / alarm.sq3）
│       ├── blackbox/                  # 黑匣子巡检快照
│       ├── boa/                       # Web 登录日志（login.log / php.log）
│       ├── bugreport/new|bak/         # 崩溃日志
│       ├── cron/                      # 定时任务日志
│       ├── daemon/                    # 核心汇总日志（*.sq3 / today.sq3）
│       ├── dbproxyd/                  # dbproxyd 日志 + grpc + zion
│       ├── httpd/
│       │   └── error_log              # HTTPD 错误日志
│       ├── policymgrd/                # 策略日志 + grpc + zion
│       ├── redis/                     # Redis 日志
│       ├── session_ng/                # 会话服务日志 + grpc + zion
│       ├── udmd/                      # UDM 日志 + grpc + zion
│       ├── vdcmgrd/                   # VDC 管理日志 + grpc + zion
│       ├── persistence/               # 审计/安全日志（audit/seclog）
│       ├── upgrade/                   # 升级日志
│       ├── shellcall.txt              # systemctl 调用链
│       └── syslog.txt                 # 系统信息快照
└── var/
    └── log/                           # 系统日志（messages/kern/secure/cron）
```

## IOM日志

日志包命名：宿主机 `/home/iomlog/` 按 Docker 服务分目录，历史归档为 .log.zip。

```
/home/iomlog/
├── boot.log                           # 部署启动日志（swarm 顺序 / HOST_IP）
├── web/
│   ├── iom/iom_web_info.log           # Web 后端主业务日志（+历史归档）
│   ├── iom_restart.log                # Web 进程重启记录
│   └── iom_upgrade.log                # 升级记录
├── analyser/
│   └── iom/iom_exe.log                # 分析器运行日志（+历史归档）
├── periodic/
│   └── iom/iom_web_info.log           # 周期任务日志（+历史归档）
├── cache/
│   └── iom/iom_web_info.log           # 缓存刷新/升级状态日志（+历史归档）
├── idle/
│   ├── develop.logger                 # 闲置虚拟机检测 Go Agent 日志
│   └── develop.*.logger.zip           # 每日归档
├── cmdb/
│   ├── cmdb.log                       # 配置管理/巡检日志
│   └── cmdb-*.log                     # 约按 5MB 分割的历史
├── httpd/
│   └── access.log / error.log         # agent 下载/注册口（8023）访问日志
├── nginx/
│   └── access.log / error.log         # 控制台（443）访问日志
├── mig/                               # 数据迁移工具日志（未启用时为空）
├── influxdb/                          # 时序库容器日志（多为空）
├── prometheus/                        # 监控容器日志（多为空）
├── ui/                                # 前端容器日志（多为空）
└── （系统级）/var/log/                 # 系统日志（messages/secure/cron/journal）
```
