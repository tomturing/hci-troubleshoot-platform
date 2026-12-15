# §6.6 agent-update — Windows 虚拟机 知识

## 一、本端实现流程

**升级完全发生在 Windows 虚拟机内，与终端无关**：
1. VDC `agentd` 下发 → 虚拟机 `VDAgent` 的 `OnDownloadAgentUpdate`（`VpnMsgHandler`）置 `AGENT_UPDATE_DOWNLOADING(0)`。
2. 下载 → `AGENT_UPDATE_DOWNLOADCOMPLETE(1)` 或 **`AGENT_UPDATE_DOWNLOADERROR(2)`**。
3. 置 `VDS_DESKTOP_INSTALL_UPDATES` → 拉起 **一次性服务 `VDAgentUpdate.exe`** → `InstallAgentUpdate` **从注册表 `REG_KEY_VDSERVER_FILEPATHW` 读包路径** → 执行安装 → 失败置 **`AGENT_UPDATE_INSTALLERROR(3)`**。
4. 安装后重建服务，`PostMessageLoop` **把自身禁用**（一次性设计）。
**日志陷阱**：`SFLogs/SYSTEM/` 无升级专用行；可见日志在宿主侧 `vmtools/Sfp2v/Log/<日期>/*SangforModulesUpdateServer*`，**UTF-16LE 编码**。

```
vdc::agentd 下发通知 -> VM VDAgent OnDownloadAgentUpdate -> 0 DOWNLOADING
  -> 1 DOWNLOADCOMPLETE / 2 DOWNLOADERROR
  -> VDS_DESKTOP_INSTALL_UPDATES -> VDAgentUpdate.exe InstallAgentUpdate(读注册表包路径)
  -> 3 INSTALLERROR / 成功重建服务 -> 自禁用
  ※ 日志：宿主侧 vmtools/Sfp2v/Log/<日期>/，UTF-16LE
```



## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `VDAgent` | wins/x86/vRemoteApp/vDesktopServ/VDAgent | SFLogs/SYSTEM/（**无升级专用行**） | 下载升级包、置四状态码（下载与状态推进） |
| `VDAgentUpdate.exe` | wins/x86/vRemoteApp/vDesktopServ/VDAgentUpdate | 宿主侧 vmtools/Sfp2v/Log/（UTF-16LE） | **从注册表读包路径并安装**；一次性服务，装完自禁用 |
| `SangforModulesUpdateServer` | vmtools/Sfp2v | vmtools/Sfp2v/Log/<日期>/*SangforModulesUpdateServer*.log（UTF-16LE） | 宿主侧更新服务，**唯一可见的升级日志来源** |

## 二·补、相关接口与配置

| 接口 / 状态位 | 含义 |
|---|---|
| OnDownloadAgentUpdate | 收到升级通知并开始下载 |
| AGENT_UPDATE_DOWNLOADERROR(2) | **下载失败** |
| AGENT_UPDATE_INSTALLERROR(3) | **安装失败** |
| VDS_DESKTOP_INSTALL_UPDATES | 下载→安装的状态位推进 |
| REG_KEY_VDSERVER_FILEPATHW | **升级包路径（注册表）** |

- 注册表 `REG_VDESKTOP_VERSIONW\REG_KEY_VDSERVER_FILEPATHW` 指向的升级包路径
- 虚拟机磁盘空间（下载阶段前置）

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| 宿主侧 vmtools/Sfp2v/Log/<日期>/*SangforModulesUpdateServer* | 安装模块更新包（**UTF-16LE 解码后**） | 升级执行记录 |
| 虚拟机状态 | AGENT_UPDATE_* | **四状态码定阶段** |


### 代码命中的关键日志

`依据` 列 **kw** 表示流程文档的检索关键字与源码字面量一致，可直接 grep；**dir** 表示取自该业务模块目录。

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
|  | `PostMessageLoop() hr=%p` | src-grep | `wins/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppFastio/vtp-windows-modules-update/windows_build/Ingress/SangforPrivilegeElevate/SangforPrivilegeElevateService/SecurityDesktopService.cpp` |

### 代码命中的异常日志

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
|  | `state AGENT_UPDATE_DOWNLOADERROR` | src-grep | `wins/x86/vRemoteApp/vDesktopServ/VDAgent/VdcMsgHandler.cpp` |
|  | `status AGENT_UPDATE_DOWNLOADERROR` | src-grep | `wins/x86/vRemoteApp/vDesktopServ/VDAgent/VpnMsgHandler.cpp` |

## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| 状态 `AGENT_UPDATE_DOWNLOADERROR(2)` | **下载失败** | 查虚拟机到 VDC 的下载通路与磁盘空间（案例 11845） |
| 状态 `AGENT_UPDATE_INSTALLERROR(3)` | **安装失败** | 查注册表 `REG_VDESKTOP_VERSIONW\REG_KEY_VDSERVER_FILEPATHW` 指向的文件是否存在/被占用 |
| 一直停在 `AGENT_UPDATE_DOWNLOADING(0)` | **VDS 状态位没从 DOWNLOAD 推进到 INSTALL** | 查下载是否真在跑、`VDS_DESKTOP_INSTALL_UPDATES` 是否置位 |
| grep 报「二进制文件」或返回空 | **日志是 UTF-16LE，不是没有日志** | 按 `utf-16-le` 解码后再读 |
| 服务列表无 `VDAgentUpdate.exe` | **一次性服务已自禁用（正常）** | 不要据此判定升级未发生 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026090700059 | 从 556R1 升级到 596 版本后，虚拟机的 agent 一直提示"等待 agent 接入"，重新安装 agent 后恢复正常 | `vdupdater`（VDAgentUpdate 服务）调用 `CreateProcessW(C:\Windows\TEMP\VDI\VDICommonInstall.exe /S)` 返回 error code 2 = ERROR_FILE_NOT_FOUND，升级安装程序文件缺失，升级流程在安装启动前即中断，虚拟机内 agent 停留旧版 5.5.6.164，无法向 596 VDC 完成注册接入 - **根本原因**：596 升级 | 1：根因 1 + H3（EDR/杀软拦截清除）；2：根因 1 + H2（升级包落盘/重启清空 TEMP）；3：根因 1（现场恢复兜底）；4：根因 1（注册表残留防护）；5：根因 1 + 代码健壮性（长期改进）；日志锚点：`vdupdater`、`CreateProcessW(C:\Windows\TEMP\VDI\VDICommonInstall.exe /S)`、`ERROR_FILE_NOT_FOUND`、`VDICommonIns |
| Q2026091400030 | 从 591 升级后，很多虚拟机等待 agent 接入（AgentVersion 停留在 5.9.1.379，反复握手失败） | vdupdater（VDAgentUpdate 服务）按注册表 `InstallFilePath` 反复执行 `CreateProcessW("C:\Windows\TEMP\VDI\VDICommonInstall.exe" /S)` 均返回 Windows 错误码 2（ERROR_FILE_NOT_FOUND，文件不存在），Agent 安装无法启动（09-13~09-14 六次）。 - **根本原因**：Agent 升级的"双阶段安 | 1：直接原因 + 触发条件；2：根本原因（文件缺失归属）；3：根本原因（时序/封装缺陷）；4：影响范围（批量规避）；日志锚点：`CreateProcessW("C:\Windows\TEMP\VDI\VDICommonInstall.exe" /S)`、`ERROR_FILE_NOT_FOUND`、`VDICommonInstall.exe`、`.exe1`；可靠度 70% |
| Q2026101001474 | 打完 VDC 补丁包之后，批量虚拟机 Agent 异常；已开启自动更新 agent 功能，仍提示 Agent 异常。 | 10-10 16:30 repair 安装（`agent_server_install_6ac9f78f.exe /S /install_mode=repair`）后，约 28 个 agent 组件文件 MD5 校验仍失败（vdagent.log 16:33:16 / 17:52:57 `ReportAgentCheckResult=AGENT_CHECK_RESULT_ERR`，errMsg 含 `[文件异常]VDDisplay.ex | 1：根因：组件 MD5 与 VDC 清单不匹配；2：根因：批量同源；3：根因：组件安装/出包顺序（H5，Q2024103002288）；4：根因：安全软件拦截（H4，未验证）；5：避免误改（UPM/svolagent）；日志锚点：`agent_server_install_6ac9f78f.exe /S /install_mode=repair`、`vdagent.log`、`ReportAgentCheckResult=AGENT_C |
| Q2026101001474-c | 虚拟机 Agent 版本由 5.9.6.2031 升级至 5.9.6.2043 后，Agent 完整性检查组件全部异常，发现 CheckFileMD5 校验失败。日志实测：1864 条 `[CheckFileMD5]strMD5 is not equal file md5` E 级错误，升级后每 240 分钟持续复现。 | Agent 组件自检白名单 `AgentCheckList.json` 期望 MD5（35 个值）与实装 5.9.6.1005 的实际文件哈希（78 个）无一一对应，同一期望值（strMD5:07A4EC28...）被复用于多个不同文件，`CheckFileMD5` 对全部受检 exe 整体误报"文件异常"（1864 条，升级后每 240 分钟复现）。 - **根本原因**：Agent 实装 **5.9.6.1005** 与 VDC 期 | 1：根因2/3（版本错配 + 升级安装失败）；2：根因1（白名单期望值错乱）；3：根因3 触发点（TEMP 未落盘）；4：根因2（VDC/Agent 版本策略）；日志锚点：`AgentCheckList.json`、`CheckFileMD5`、`vdupdater`、`C:\Windows\TEMP\VDI\VDICommonInstall.exe`；可靠度 95% |

## 六、排障步骤（本端）

> **操作流程是跟着「具体问题」走的，不是跟着业务走的。** 同一业务下不同问题，步骤完全不同。
> 因此本章组织方式是：**先定位到具体问题（候选根因），再执行该问题专有的操作流程**——
> 每条候选根因都带自己的分步操作（命令 + 预期），不同候选不共用流程。
> 依据：`SKILL-conventions.md §0.2`；候选与其专有流程见本 SKILL 的 `*-cause-catalog.md`。

### 6.1 前置确认（先做，30 秒内能完成）

- 确认问题发生在 **Windows 虚拟机** 内（本业务升级对象是虚拟机内 agent，与终端无关）；确认已满足本业务的适用前提（版本/授权/硬件能力，
  见 `SKILL.md`「不适用」与「限制」）。
- 若前提不满足（如功能未授权、机型不支持），**直接判定为不支持**，回 `vdi/KB/routing/problem-skill-map.md` 重新路由，
  不要在不适用的环境上继续排查。

### 6.2 定位问题 → 分派到对应候选的操作流程

**不要跳过定位直接动手**。按下面三步把现象收敛到一条候选根因，再执行该候选专有的操作流程：

1. **看现象特征**：把用户描述与本端「一、本端实现流程」的阶段对号（例如卡在连接？卡在解码？画面糊？）。
2. **取日志锚点**：用本端「三、关键日志」里的关键字在日志中检索，命中哪条规则就是哪条候选
   （用 support_search / support_read 回读原文核对；不执行本地脚本）。
3. **执行该候选的操作流程**：打开 `references/agent-update-cause-catalog.md`，找到对应候选编号，按其中
   **「操作流程（本候选专有，按序执行）」** 表逐条执行——那里的命令、预期、失败分支是本问题专属的。

> **本端通用前置步骤**（任何候选都先做这几项，做完再进候选专有流程）：

1. **先看状态码到哪一步**（0/1/2/3）：`2` 是下载、`3` 是安装，方向不同。
2. INSTALL 阶段失败 → **先看注册表 `REG_KEY_VDSERVER_FILEPATHW` 指向的文件**。
3. 去**宿主侧 `vmtools/Sfp2v/Log/<日期>/`** 找日志，**按 UTF-16LE 解码**。
4. `VDAgentUpdate.exe` 不在服务列表里是正常的（一次性）。
5. **以虚拟机内实际 agent 版本验收**。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 本业务不直接涉及画质/帧率/协议/带宽调优；若现象与这些相关，见 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`宿主侧 vmtools/Sfp2v/Log/<日期>/*SangforModulesUpdateServer*`、`虚拟机状态`。 优先取故障时间点前后 10 分钟的完整日志。
- **抓包**（涉及网络/连接类问题时）：终端侧 `tcpdump -i any host <vdcIP> and port 443 -nn -w line_<时间>.pcap`（Windows 用 Wireshark，过滤 `ip.addr==<vdcIP> && tcp.port==443`）；服务端侧在 VDC/SBC 上抓对应网卡，抓 1~2 分钟覆盖问题复现即可。
- **提交**：把日志包与 pcap 一并附上，并注明故障时间点、终端 sn、涉及的资源 id。

### 6.5 结论与出口

1. **已定位到候选根因** → 执行该候选的**专有操作流程**（`*-cause-catalog.md` 对应编号的
   「操作流程」表），最后一步即修复动作；修完用同一命令复测，确认现象消失。
2. **现象像多条候选** → 按「先低风险后高风险」逐条做该候选的前两步（只读命令）验证，
   命中再执行其修复步骤，不要同时改多项。
3. **落不到任何候选** → 回 `vdi/KB/routing/problem-skill-map.md` 按现象重新路由；
   不要在本业务内凭直觉改配置，也不要拿别的候选的流程硬套。

## 七、本端专有坑

- **`SFLogs/SYSTEM/` 里没有升级日志**，别在那里找。
- **日志是 UTF-16LE**，grep 直接读会误判为「没有日志」。
- **`VDAgentUpdate.exe` 装完自禁用**。
- **`2` 与 `3` 是两条不同排查路径**。

