# windows客户端 日志知识库

> 本文档由平台架构文档 `references/client-platform-windows.md` 的"日志文件"章节抽取并补充而成；
> §3.10 业务链路关键节点日志依据 `references/client-windows-业务流程.md`（VDI5.9.6R1，源码核对）整合。
> 用途：指导 LLM 在排障时按本端类型分析问题相关日志。

> **协议体系**：windows 客户端支持 TGS（spice 衍生，linux/windows 虚拟机）/ NGS（rdp 衍生，sbc1 远程应用）/ SDX（spice 衍生，sbc2 + pc 纳管）三协议体系；windows 支持全部资源类型（VM/Sbc1/Sbc2/Pc），sbc2 + server-windows 虚拟机支持 UPM（pc 纳管不支持 UPM）。
> **TAG 约定**：日志格式 `<时间> [pid/tid] <级别> <TAG>: <内容>`，例如 `2026-05-18 15:50:04 [79638/51983] E SfRemoteAppClient: logon connect succeed`；主要 TAG 包括 `SangforCore / CSClient / ECAgent / ServiceClient / Update / RVLSession / SRAPSession / SBCSession / NgsClient / RedClient / SGAXClient / SGAX2Client / UsbService / RemoteApp / BrowserAddon / ResourceVisitor / Authentication / UPM / VDAgent / sdx-net / Connect VDC / LineHandler / TCCM`。

> **重要事实（VDI5.9.8 版本分水岭）**：windows 客户端在 VDI5.9.8 进行了架构重构——
> - **VDI5.9.8 之前版本（不含 VDI5.9.8）**：使用 `SangforCSClient`（主程序）+ `SangforServiceClient` / `ECAgent` / `SangforUpdate` / `SfRemoteAppClient` / `SfSpiceSession` / `SRAPSession` / `SBCSession` 等模块，日志根目录为安装目录下 `<安装目录>\Logs\` 或 `%ProgramData%\Sangfor\Logs\`，含 `Environment` / `NVDIA` / `SFLogs/<用户名或SYSTEM>/` / `Windows-Logs` 子目录，日志文件以 `csclient.log` / `ecagent.log` / `client_srv.log` / `app_client.log` / `sangforupdate.log` / `rvlsession_<资源ID>.log` / `srap_session.log` / `SBCSession_<资源ID>.log` 等命名。
> - **VDI5.9.8 及以上版本**：替换为 `sdxc-*` 系列模块（sdxc-service / sdxc-agent / sdxc-client-qt / sdxc-monitor / sdxc-update-qt 等）+ 新 `usbmagic` 模块组（libusbmagic_ctrl / libusbmagic_redir / libusbmagic_common / usbmagicd），日志根目录变为 `%LOCALAPPDATA%/sangfor/vdiclient/log/`（MSVC 编译），日志文件以 `sdxc_client.log` / `sdxc_agent.log` / `sdxc_monitor.log` / `sdxc_update.log` / `sdxc_cfgtool.log` / `usbmagicd.log` 等命名。
> - **排障前必须先确认 VDI 版本**：根据版本选择对应日志目录与模块；版本不明时优先按"VDI5.9.8 之前"路径查找，找不到再按"VDI5.9.8 及以上"路径查找。RVLSession / SRAPSession / SBCSession 在 VDI5.9.8+ 仍保留（会话子进程），但路径与配置方式有变化。

## 1. 日志目录结构

> 本节由「1.1 布局树（顶层分区）+ 1.2 目录规则表（行自包含，含完整相对路径）」组成。

### 1.1 布局（顶层分区）

日志根目录因版本而异，下表为其下的顶层分区相对位置：

```
<日志根目录>/
├── Environment                # VDI5.9.8 之前：环境信息采集
├── NVDIA                      # VDI5.9.8 之前：显卡鉴权
├── SFLogs/                    # VDI5.9.8 之前：各模块日志（按用户分）
├── Windows-Logs/              # VDI5.9.8 之前：Windows 事件日志
├── <username>/                # VDI5.9.8 及以后：登录用户名相关
└── root/                      # VDI5.9.8 及以后：系统级模块日志
```

各分区详细规则见 1.2；各版本日志根目录见 1.2 首表。

### 1.2 目录规则表

版本分水岭（排障前必须先确认 VDI 版本；版本不明时优先按「VDI5.9.8 之前」查找，找不到再按「VDI5.9.8 及以上」查找）：

| 版本 | 日志根目录 | 模块组 | 文件命名模式 | 说明 |
|---|---|---|---|---|
| VDI5.9.8 之前（不含） | `<安装目录>\Logs\` 或 `%ProgramData%\Sangfor\Logs\` | SangforCSClient + SangforServiceClient / ECAgent / SangforUpdate / SfRemoteAppClient / SfSpiceSession / SRAPSession / SBCSession | `csclient.log` / `ecagent.log` / `client_srv.log` / `app_client.log` / `sangforupdate.log` / `rvlsession_<资源ID>.log` / `srap_session.log` / `SBCSession_<资源ID>.log` | 含 `Environment` / `NVDIA` / `SFLogs/<用户名或SYSTEM>/` / `Windows-Logs` 子目录 |
| VDI5.9.8 及以上 | `%LOCALAPPDATA%/sangfor/vdiclient/log/`（MSVC 编译） | sdxc-* 系列（sdxc-service / sdxc-agent / sdxc-client-qt / sdxc-monitor / sdxc-update-qt 等）+ usbmagic 模块组（libusbmagic_ctrl / libusbmagic_redir / libusbmagic_common / usbmagicd） | `sdxc_client.log` / `sdxc_agent.log` / `sdxc_monitor.log` / `sdxc_update.log` / `sdxc_cfgtool.log` / `usbmagicd.log` | 按用户分 `<username>/` 与 `root/` 两个子目录；RVLSession / SRAPSession / SBCSession 仍保留（会话子进程），但路径与配置方式有变化 |

#### VDI5.9.8 之前：`<日志根目录>/`

| 目录（完整相对路径） | 日志文件 | 用途 | 读取方式 | 注意 |
| --- | --- | --- | --- | --- |
| `Environment/` | AgentVersion-5.9.1.2503.txt / CpuSpeed.txt / ipconfig.txt / NumberOfCores.txt / ProcessList.txt / ProcessModuleList.txt / set.txt / sysinfo.txt | 环境信息采集（版本、CPU 速度、网络配置、核数、进程/模块列表、系统设置、系统信息） | 文本 | 文件名含版本号，随版本变化 |
| `NVDIA/` | Log.NVDisplay.Container.exe.log | 显卡鉴权相关日志 | 文本 | — |
| `SFLogs/<用户名>/` | 见下方「`SFLogs` 子目录差异项」 | 以 windows 系统登录账号为名的各模块日志目录 | 文本 | 目录名即 windows 系统登录账号（不同用户不一样，如 20095041） |
| `SFLogs/SYSTEM/` | 见下方「`SFLogs` 子目录差异项」 | 系统用户（SYSTEM）的各模块日志目录 | 文本 | 与 `<用户名>/` 为同构目录，仅文件名集合有别 |
| `Windows-Logs/` | Application.evtx / LHCoreEng.evtx / LHCoreEngInj.evtx / Security.evtx / System.evtx / Windows PowerShell.evtx / ... | Windows 事件日志（应用/内核引擎/内核注入/安全/系统/PowerShell） | 文本（evtx 事件日志） | 完整列表省略，详见源文档 `### 日志目录结构` 的 Windows-Logs 完整列表 |

`SFLogs` 子目录为同构目录（`SFLogs/<用户名>/` 或 `SFLogs/SYSTEM/`），共同文件与差异如下：

**`SFLogs` 子目录通用文件**（两个子目录均有）：

| 目录（完整相对路径） | 日志文件 | 用途 | 读取方式 |
| --- | --- | --- | --- |
| `SFLogs/<用户名>/` 或 `SFLogs/SYSTEM/` | app_client.log | 资源请求与调度中心日志（SfRemoteAppClient） | 文本 |
| `SFLogs/<用户名>/` 或 `SFLogs/SYSTEM/` | client_srv.log | 服务客户端日志（SangforServiceClient） | 文本 |
| `SFLogs/<用户名>/` 或 `SFLogs/SYSTEM/` | ecagent.log | EC 代理日志（ECAgent / ECBase） | 文本 |
| `SFLogs/<用户名>/` 或 `SFLogs/SYSTEM/` | vdi_curl.log | HTTP 请求日志（公共库，无独立模块） | 文本 |

**`SFLogs` 子目录差异项**（仅列非通用文件）：

| 目录（完整相对路径） | 日志文件 | 用途 | 归档/时效 | 读取方式 | 注意 |
|---|---|---|---|---|---|
| `SFLogs/<用户名>/` | app_client.1.log | app_client.log 备份文件 | 备份 | 文本 | — |
| `SFLogs/<用户名>/` | coursemanager.log | 课程管理模块日志（CourseManager） | — | 文本 | — |
| `SFLogs/<用户名>/` | csclient.log | VDI 主客户端日志（SangforCSClient） | — | 文本 | — |
| `SFLogs/<用户名>/` | lib_usbcam.log | 摄像头重定向日志（SfRemoteAPPCamera） | — | 文本 | — |
| `SFLogs/<用户名>/` | rvlsession_80.log | RVLSession（SPICE 独享桌面）日志（SfSpiceSession） | — | 文本 | 资源 id 因环境而异，不一定是 80 |
| `SFLogs/<用户名>/` | rvlsession_80.1.log | rvlsession_80.log 备份文件 | 备份 | 文本 | 资源 id 因环境而异 |
| `SFLogs/<用户名>/` | sangforupdate.log | 升级模块日志（SangforUpdate） | — | 文本 | — |
| `SFLogs/<用户名>/` | SBCSession_50.log | SBCSession（SBC2 远程应用）日志 | — | 文本 | 资源 id 因环境而异，不一定是 50 |
| `SFLogs/<用户名>/` | SBCTaskBar.log | SBCTaskBar 进程日志 | — | 文本 | — |
| `SFLogs/<用户名>/` | srap_session.log | SRAP 会话日志（SRAPSession，SBC1 远程应用） | — | 文本 | — |
| `SFLogs/<用户名>/` | srap_session.1.log | srapsession.log 备份文件 | 备份 | 文本 | — |
| `SFLogs/<用户名>/` | usbredirector.log | USB 重定向日志（SfUsbRedirector） | — | 文本 | — |
| `SFLogs/SYSTEM/` | sf_promote.log | 推广模块日志（SangforPromote / SangforPromoteService） | — | 文本 | — |
| `SFLogs/SYSTEM/` | sf_promote.1.log | sf_promote.log 备份文件 | 备份 | 文本 | 部分版本有 |

#### VDI5.9.8 及以上：`%LOCALAPPDATA%/sangfor/vdiclient/log/`

| 目录（完整相对路径） | 日志文件 | 用途 | 归档/时效 | 读取方式 | 注意 |
|---|---|---|---|---|---|
| `<username>/sdxc_client/` | sdxc_client.log | VDI 客户端（sdxc-client-qt）日志 | — | 文本 | — |
| `<username>/vdi_session/` | vdi_session.<reshash>_<resid>.log | 资源会话日志（sdxc-link 加载，按资源分文件） | — | 文本 | 资源 id / reshash 因环境而异 |
| `root/blackbox/<date>/` | （快照目录） | 黑匣子快照 | — | 需解压 | 按日期分目录 |
| `root/NetStatus/<vdc_ip>/<date>/` | （延时数据文件） | 网络状态信息 | — | 文本 | 按连接的 VDC IP 与日期分目录 |
| `root/` | sdxc_agent.log | 终端 agent（sdxc-agent）日志 | — | 文本 | — |
| `root/` | sdxc_cfgtool.log | 终端 cfgtool 进程日志 | — | 文本 | — |
| `root/` | sdxc_monitor.log | 终端 Agent 守护进程（sdxc-monitor）日志 | — | 文本 | — |
| `root/` | sdxc_update.log | 终端升级（sdxc-update-qt）日志 | — | 文本 | — |
| `root/` | sdxc_uninstall.log | 终端卸载（sdxc-uninstall-qt）日志 | 按需生成 | 文本 | — |
| `root/sysinfo/` | arch.txt / cpu.txt / disk.txt / env.txt / gpu.txt / memory.txt / network.txt / os.txt / programlist.txt / user.txt | 终端系统（Windows）信息采集 | — | 文本 | — |
| `root/` | usbmagicd.log | usb 管理服务（usbmagicd）日志 | — | 文本 | 由新 usbmagic 模块组写入 |
| `root/` | vdiDiagnosisTool.log | 诊断工具日志 | 按需生成 | 文本 | — |
| `root/` | vdi_install.log | 终端安装日志 | — | 文本 | — |

> 注：VDI5.9.8+ 日志根目录为 `%LOCALAPPDATA%/sangfor/vdiclient/log/`（按用户分 `<username>/` 与 `root/` 两个子目录）。`sdxc_client/sdxc_client.log` 由 sdxc-client-qt（Qt/QML UI 主进程）写入；`sdxc_agent.log` / `sdxc_monitor.log` / `sdxc_cfgtool.log` / `sdxc_update.log` 由对应 sdxc 子进程写入（位于 `root/`）；`vdi_session.<reshash>_<resid>.log` 由会话子进程（sdxc-link 加载）按资源分文件写入（位于 `<username>/vdi_session/`）；`usbmagicd.log` 由新 usbmagic 模块组写入（位于 `root/`）；`sysinfo/` 为终端系统信息采集；`NetStatus/<vdc_ip>/<date>/` 按连接的 VDC IP 与日期分目录存放网络延时数据；`blackbox/` 为黑匣子快照。RVLSession/SRAPSession/SBCSession 在 VDI5.9.8+ 仍由会话子进程产生，但路径与命名可能有差异，以现场实际为准。
>
> 注：VDI5.9.8 之前为参考目录树，实际资源 id、windows 登录账号、备份文件编号因环境而异，请以现场实际路径为准。

## 2. 日志文件清单

### 2.1 VDI5.9.8 之前版本（不含 VDI5.9.8）

| 日志文件 | 所属模块 | 格式 | 说明 |
|---|---|---|---|
| app_client.log | SfRemoteAppClient | 时间 [pid/tid] 级别 TAG: 日志内容 | 资源请求与调度中心日志，负责接收资源请求并拉起 SBC1/SBC2/独享桌面会话进程 |
| client_srv.log | SangforServiceClient | 时间 [pid/tid] 级别 TAG: 日志内容 | 服务客户端日志 |
| SangforCourseManager.exe.log | CourseManager | 时间 [pid/tid] 级别 TAG: 日志内容 | 课程管理日志（教育版），按日志名模糊匹配定位，目录可能为 VDEdu\Logs\ |
| csclient.log | SangforCSClient / SangforCore / CSClientManagerPrj / SRAPSession / ngs2 | 时间 [pid/tid] 级别 TAG: 日志内容 | 主客户端日志 |
| ecagent.log | ECAgent / ECBase | 时间 [pid/tid] 级别 TAG: 日志内容 | EC 代理日志 |
| lib_usbcam.log | SfRemoteAPPCamera | 时间 [pid/tid] 级别 TAG: 日志内容 | 摄像头重定向日志 |
| SangforUpdate.log | SangforUpdate | 时间 [pid/tid] 级别 TAG: 日志内容 | 升级模块日志 |
| SBCSession_<资源ID>.log | SBCSession | 时间 [pid/tid] 级别 TAG: 日志内容 | SBC2 远程应用会话日志 |
| SBCTaskBar.log | SBCTaskbar | 时间 [pid/tid] 级别 TAG: 日志内容 | SBC 任务栏日志 |
| sf_promote.log | SangforPromote / SangforPromoteService | 时间 [pid/tid] 级别 TAG: 日志内容 | 推广模块日志 |
| srap_session.log | SRAPSession / ngs2 | 时间 [pid/tid] 级别 TAG: 日志内容 | SRAP 会话日志，集成 RDP 插件日志（librdp_snd/librdp_gfx/librdp_audin/librdp_clip/librdp_disk），SBC1 远程应用 |
| rvlsession_<资源ID>.log | SfSpiceSession | 时间 [pid/tid] 级别 TAG: 日志内容 | SPICE 桌面会话日志，集成 libsrapcPlugin 插件日志（lib_usbman/libusbredir/libusbtray/UsbSrv/lib_dstream/lib_mix/lib_sgax/lib_xdeskdvc/lib_clip/lib_disk/lib_dr/[TSMF_PLAYER]/rvlprinter/[lib Printer]/mix264），仅独享桌面时产生 |
| vdi_curl.log | 公共库（无独立模块） | 时间 [pid/tid] 级别 TAG: 日志内容 | HTTP 请求日志 |

> 日志格式说明：统一为 `"时间 [pid/tid] 级别 TAG: 日志内容"`，例如 `2026-05-18 15:50:04 [79638/51983] E SfRemoteAppClient: logon connect succeed`。其中级别字段为日志等级（如 `E` 表示错误）。

### 2.2 VDI5.9.8 及以上版本

| 日志文件 | 所属模块 | 格式 | 说明 |
|---|---|---|---|
| sdxc_client.log | sdxc-client-qt | vdilog 格式（spdlog 包装）`[YYYY-MM-DD HH:MM:SS.mmm][pid/tid][level] [module] content` | VDI5.9.8+ 客户端 Qt/QML UI 主进程日志（替代 csclient.log + app_client.log 的部分职能），位于 `<username>/sdxc_client/` |
| vdi_session.<reshash>_<resid>.log | sdxc-link（会话子进程） | vdilog 格式 | 资源会话日志（按资源分文件，替代 rvlsession_<资源ID>.log / srap_session.log / SBCSession_<资源ID>.log），位于 `<username>/vdi_session/` |
| sdxc_agent.log | sdxc-agent | vdilog 格式 | 终端 agent 日志（替代 ecagent.log 的部分职能），位于 `root/` |
| sdxc_monitor.log | sdxc-monitor | vdilog 格式 | 终端 Agent 守护进程日志（替代 client_srv.log 的部分职能），位于 `root/` |
| sdxc_cfgtool.log | sdxc-cfgtool | vdilog 格式 | 终端 cfgtool 进程日志，位于 `root/` |
| sdxc_update.log | sdxc-update-qt | vdilog 格式 | 终端升级模块日志（替代 SangforUpdate.log），位于 `root/` |
| sdxc_uninstall.log | sdxc-uninstall-qt | vdilog 格式 | 终端卸载日志，按需生成，位于 `root/` |
| usbmagicd.log | usbmagicd（libusbmagic_ctrl/redir/common） | vdilog 格式 | USB 管理服务日志（替代 usbredirector.log + lib_usbcam.log 的部分职能），位于 `root/` |
| vdiDiagnosisTool.log | vdiDiagnosisTool | vdilog 格式 | 诊断工具日志，按需生成，位于 `root/` |
| vdi_install.log | sdxc-installer | vdilog 格式 | 终端安装日志，位于 `root/` |
| blackbox/<date>/ | sdxc-blackbox | 二进制快照 | 黑匣子快照，位于 `root/blackbox/` |
| NetStatus/<vdc_ip>/<date>/ | sdxc-net | 文本 | 网络延时数据，按 VDC IP + 日期分目录，位于 `root/NetStatus/` |
| sysinfo/ | sdxc-sysinfo | 文本 | 终端系统信息采集（arch/cpu/disk/env/gpu/memory/network/os/programlist/user.txt），位于 `root/sysinfo/` |

> vdilog 格式说明：vdilog 是 spdlog 的包装，统一格式为 `[YYYY-MM-DD HH:MM:SS.mmm][pid/tid][level] [module] content`，例如 `[2026-08-28 15:50:04.123][1234/5678][I] [sdxc_client] logon connect succeed`。level 字段为 0-6（trace/debug/info/warn/error/critical/off），默认 2(info)。模块通过 `USING_VDILOG_MODULE` 宏注册，5 个进程级 logger：sdxc_client(20MB)/sdxc_agent(10MB)/sdxc_monitor(10MB)/sdxc_update(10MB)/sdxc_cfgtool(10MB)，循环覆盖。prelogin 阶段调用 `enableLogEncrypt` 控制是否加密。RVLSession/SRAPSession/SBCSession 在 VDI5.9.8+ 仍由会话子进程产生（合并入 `vdi_session.<reshash>_<resid>.log`），但 TAG 与命名可能有差异，以现场实际为准。

## 3. 关键日志列表

> **版本选择提醒**：以下 §3.1-§3.10 章节默认按 **VDI5.9.8 之前版本** 的模块/日志文件命名描述。VDI5.9.8+ 对应关系如下（同 §2.2 表）：
> - `csclient.log`（SangforCSClient）→ `sdxc_client.log`（sdxc-client-qt）
> - `ecagent.log`（ECAgent）→ `sdxc_agent.log`（sdxc-agent）
> - `client_srv.log`（SangforServiceClient）→ `sdxc_monitor.log`（sdxc-monitor）
> - `SangforUpdate.log`（SangforUpdate）→ `sdxc_update.log`（sdxc-update-qt）
> - `rvlsession_<资源ID>.log` / `srap_session.log` / `SBCSession_<资源ID>.log` → `vdi_session.<reshash>_<resid>.log`（sdxc-link 会话子进程合并）
> - `usbredirector.log` + `lib_usbcam.log` → `usbmagicd.log`（usbmagicd）
> - 新增：`sdxc_cfgtool.log` / `sdxc_uninstall.log` / `vdiDiagnosisTool.log` / `vdi_install.log` / `blackbox/` / `NetStatus/` / `sysinfo/`
>
> 排障前必须先确认 VDI 版本，按对应路径与文件名定位日志。下文中提到 `csclient.log` / `ecagent.log` 等老命名时，VDI5.9.8+ 应自动映射到对应 `sdxc_*` 文件。

按问题类别组织（依据源文档 `### 关键日志文件` 表的 9 类列名分子章节）：

### 3.1 客户端日志
- 日志文件：`csclient.log`（主客户端日志，对应 SangforCSClient / SangforCore / CSClientManagerPrj / SRAPSession / ngs2）
- 辅助日志：`app_client.log`（资源请求与调度中心日志，SfRemoteAppClient，接收资源请求并拉起 SBC1/SBC2/独享桌面会话进程）、`client_srv.log`（服务客户端日志）
- 关键字：`logon`、`session`、`login`、`auth`、`resource`、`dispatch`、`startup`、`VDC`、`ATrust`、`UDM`
- 用途：排查客户端主进程、资源请求与调度、会话拉起、登录/认证流程

### 3.2 agent 日志
- 日志文件：`ecagent.log`（EC 代理日志，对应 ECAgent / ECBase）
- 辅助日志：`client_srv.log`（SangforServiceClient 服务客户端）
- 关键字：`EC`、`agent`、`base`、`auth`、`cert`、`proxy`、`session`、`token`
- 用途：排查终端 agent（EC 代理）通信、认证、配置下发、ECBase 底层交互

### 3.3 sbc 会话日志
- 日志文件：`srap_session.log`（SRAP 会话日志，对应 SRAPSession / ngs2，集成 RDP 插件日志：librdp_snd/librdp_gfx/librdp_audin/librdp_clip/librdp_disk，SBC1 远程应用）
- 辅助文件：`srap_session.1.log`（备份文件）
- 关键字：`SRAP`、`session`、`logon`、`rdp`、`sbc`、`clip`、`disk`、`audio`、`gfx`
- 用途：排查 SBC1 远程应用会话连接、RDP 插件通道（音频/图形/剪切板/磁盘）

### 3.4 虚拟桌面会话日志
- 日志文件：`rvlsession_<资源ID>.log`（SPICE 桌面会话日志，对应 SfSpiceSession，集成 libsrapcPlugin 插件日志：lib_usbman/libusbredir/libusbtray/UsbSrv/lib_dstream/lib_mix/lib_sgax/lib_xdeskdvc/lib_clip/lib_disk/lib_dr/[TSMF_PLAYER]/rvlprinter/[lib Printer]/mix264，仅独享桌面时产生）
- 辅助文件：`rvlsession_<资源ID>.1.log`（备份文件）
- 关键字：`logon`、`display`、`monitor`、`session`、`heartbeat`、`network`、`usb`、`clipboard`、`cursor`、`audio`、`printer`、`tsmf`、`watermark`
- 用途：排查独享虚拟桌面会话生命周期、显示/输入/USB/剪切板/音频/打印机/多媒体重定向

### 3.5 sbc2 会话日志
- 日志文件：`SBCSession_<资源ID>.log`（SBC2 远程应用会话日志，对应 SBCSession）
- 辅助日志：`SBCTaskBar.log`（SBCTaskbar，SBC 任务栏日志）
- 关键字：`SBC`、`session`、`logon`、`taskbar`、`widget`、`sbc2`
- 用途：排查 SBC2 远程应用会话连接、任务栏/窗口集成

### 3.6 工作站会话日志
- 日志文件：`rvlsession_<资源ID>.log`（pc 纳管工作站会话，复用 SPICE 桌面会话日志，对应 SfSpiceSession）
- 关键字：`logon`、`session`、`display`、`usb`、`clipboard`、`workstation`、`pc`
- 用途：排查 pc 纳管工作站（pc工作站）远程桌面会话，与虚拟桌面会话共用 SPICE 协议栈

### 3.7 内核日志
- 日志文件：`Windows-Logs\System.evtx`（Windows 系统事件日志，含内核相关事件）
- 辅助日志：`Windows-Logs\Microsoft-Windows-Kernel-*.evtx`（Kernel-Boot / Kernel-EventTracing / Kernel-PnP / Kernel-ShimEngine / Kernel-WHEA 等）、`Microsoft-Windows-Kernel-PnP%4Configuration.evtx`
- 关键字：`Kernel`、`boot`、`PnP`、`WHEA`、`driver`、`crash`、`bugcheck`、`EventTracing`
- 用途：排查 Windows 内核启动、即插即用、硬件错误（WHEA）、驱动加载、事件追踪异常

### 3.8 系统日志
- 日志文件：`Windows-Logs\System.evtx`（系统事件日志）、`Windows-Logs\Application.evtx`（应用事件日志）、`Windows-Logs\Security.evtx`（安全事件日志）
- 辅助日志：`Windows-Logs\Microsoft-Windows-*.evtx` 系列（TerminalServices-*/Winlogon/PowerShell/WMI-Activity/SmbClient/SMBServer/Time-Service 等）
- 关键字：`System`、`Application`、`Security`、`Winlogon`、`TerminalServices`、`RDP`、`SMB`、`WMI`、`Firewall`
- 用途：排查 Windows 系统层事件：登录/注销（Winlogon）、RDP 远程桌面服务、SMB 文件共享、WMI、防火墙、时间服务、安全审计

### 3.9 升级日志
- 日志文件：`SangforUpdate.log`（升级模块日志，对应 SangforUpdate；目录树中文件名为小写 `sangforupdate.log`）
- 关键字：`upgrade`、`update`、`version`、`download`、`install`、`patch`
- 用途：排查客户端升级模块下载、安装、版本切换

### 3.10 业务链路关键节点日志（按链路索引）

> 依据 `references/client-windows-业务流程.md`（VDI5.9.6R1，22 条核心业务链路）整理。windows 客户端支持 TGS（spice 衍生，linux/windows 虚拟机）/ NGS（rdp 衍生，sbc1）/ SDX（spice 衍生，sbc2 + pc 纳管）三协议体系，支持全部资源类型，sbc2 与 server-windows 虚拟机支持 UPM（pc 纳管不支持 UPM）。
>
> **协议通道概览**：
> - TGS（spice 衍生）：main / display / inputs / cursor / playback / record / clip / usbredir / smartcard / migrations
> - NGS（rdp 衍生）：main(rdp) / clip / drv / printer / audin / sound / tsmf / usb
> - SDX（spice 衍生）：main / display / inputs / clip / usbredir / sound / audin / printer / upm
>
> **关键模块与日志文件**：
> - `SangforCSClient.exe` → `CSClient` / `csclient.log`（主客户端，SangforCore.dll）
> - `vECAgent.exe` → `ECAgent` / `ecagent.log`（终端 agent）
> - `SangforServiceClient.exe` → `ServiceClient` / `client_srv.log`（服务客户端，拉起 CSClient/ECAgent，监听浏览器联动 named pipe）
> - `SangforUD.exe` → `Update` / `sangforupdate.log`（升级模块）
> - `RVLSession.exe`（SfSpiceSession）→ `RVLSession` / `rvlsession_<资源ID>.log`（SPICE 虚拟桌面 + pc 纳管）
> - `SRAPSession.exe` → `SRAPSession` / `srap_session.log`（sbc1 NGS+RDP）
> - `SBCSession.exe` → `SBCSession` / `SBCSession_<资源ID>.log`（sbc2 SDX proto_type=1 / pc 纳管 SDX proto_type=0）
> - `SangforUsbService.exe` → `UsbService` / `SangforUsbService.log`（USB 服务）
> - `SfRemoteAppClient.exe` → `RemoteApp` / `app_client.log`（资源请求与调度中心）

#### 3.10.1 连接 VDC

> SangforServiceClient 拉起 SangforCSClient（UI 主进程），SangforCore 通过 Apache/TCCM 与 VDC 443 建立长连接；ECAgent 与 vdc agentd 维持独立心跳通道（8443/8888）。涉及 csp 接口：`/por/conf.csp`（VDC 地址配置）、`/por/client_update_msg.csp`。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 连接 VDC | 进程拉起 | `SangforCore: CSClient start, version=<ver>` | - | SangforServiceClient 拉起 |
| 连接 VDC | UDM 接入 | `Connect VDC: udm mode, address=<addr>` | - | UDM 接入分支 |
| 连接 VDC | 选路 | `LineHandler: select line success, ip=<ip>, port=<port>` | `LineHandler: select line failed, code=<code>` | 多线路测速 |
| 连接 VDC | TCP 建立 | `TCP connect success, ip=<ip>, port=443` | `TCP connect failed, errno=<n>` | - |
| 连接 VDC | TCCM 握手 | `TCCM HelloRequest send, mKey generated` | `TCCM handshake failed, err=<code>` | TCCM 错误码（DENY/ONLINE/MAXTC） |
| 连接 VDC | tcmgr 建立 | `tcmgr long connection established, sid=<sid>` | `tcmgr connect failed` | mod_twf 长连接 |
| ECAgent | 心跳建立 | `ECAgent: heartbeat to vdc agentd success` | `ECAgent: heartbeat failed, retry` | 独立心跳通道 |
| tcmgr 心跳 | 心跳保持 | HeartBeatRequest/Reply 周期收发 | 心跳超时 → 重连 | 60s 周期 |

异常降级：域名解析失败 `DNS resolve failed`；多线路选路失败回退默认 vdiAddress；tcmgr 长连接断开触发 `OnDisconnected` 自动 `Reconnect`（最多 3 次）；ECAgent 心跳超时由 SangforServiceClient 监控拉起。

#### 3.10.2 升级更新

> SangforServiceClient 启动时与 vdc userd 检查更新，下载差分包 HTTP/HTTPS，SangforUD.exe 完成原子替换并重启 CSClient/ECAgent/SangforUsbService。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 升级更新 | 检查更新 | `Update: check version, local=<v>, server=<v>` | `Update: check version failed, code=<n>` | userd 返回 |
| 升级更新 | 下载包 | `Update: download package, url=<url>, size=<n>` | `Update: download failed, errno=<n>` | HTTP/HTTPS，支持断点续传 |
| 升级更新 | 校验 | `Update: package verified, md5=<md5>` | `Update: md5 mismatch` | 签名 + MD5 |
| 升级更新 | 应用差分 | `Update: apply patch success, new version=<v>` | `Update: apply patch failed, code=<n>` | bspatch |
| 升级更新 | 重启服务 | `Update: restart CSClient/ECAgent done` | `Update: restart failed, errno=<n>` | SangforServiceClient |

异常降级：下载中断回退旧版本下次重试；MD5 校验失败丢弃包不应用；应用差分失败回滚备份目录；强制升级（force=1）阻塞登录必须升级。

#### 3.10.3 登录认证

> windows 客户端支持多种认证方式：账号密码（AUTH_PSW）、证书（AUTH_CERT）、短信（AUTH_SMS）、令牌（AUTH_TOKEN）、UKey（AUTH_UKEY）、HID、域 SSO（AUTH_DOMAIN_SSO）、RADIUS、TOTP、ATRUST、EXTERN、UDM、NESTED。SangforCore 通过 Apache 提交到 vdc userd，userd 调用 tsmanager 完成认证。
>
> 涉及 csp 接口：`/por/login_auth.csp`、`/por/login_psw.csp`、`/por/login_sms1.csp`、`/por/login_token.csp`、`/por/login_radius.csp`、`/por/login_cert.csp`、`/por/login_hid.csp`、`/por/login_totp.csp`、`/por/totp_get_param.csp`、`/por/emm_auth.csp`、`/por/check_emm.csp`、`/por/rclist.csp`、`/por/udm_rclist.csp`、`/por/logout.csp`、`/por/changepwd.csp`、`/com/PhoneModule.xml`、`/por/login.csp`。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 登录认证 | 提交 | `Authentication: send login, type=<type>, user=<user>` | - | AUTH_PSW/CERT/SMS/TOKEN/UKEY/HID/SSO/RADIUS/TOTP/ATRUST/EXTERN/UDM/NESTED |
| 登录认证 | 密码校验 | `Authentication: password auth success, sid=<sid>` | `Authentication: password failed, code=<n>` | userd 返回 |
| 登录认证 | 证书校验 | `Authentication: cert auth success` | `Authentication: cert invalid` | AUTH_CERT |
| 登录认证 | UKey 校验 | `Authentication: ukey auth success` | `Authentication: ukey not found / pin error` | AUTH_UKEY |
| 登录认证 | 短信验证 | `Authentication: sms code sent, phone=<masked>` | `Authentication: sms code invalid` | AUTH_SMS |
| 登录认证 | 域 SSO | `Authentication: domain sso success, domain=<domain>` | `Authentication: sso ticket invalid` | AUTH_DOMAIN_SSO |
| 登录认证 | RADIUS | `Authentication: radius accept` | `Authentication: radius reject, code=<n>` | AUTH_RADIUS |
| 登录认证 | 令牌生成 | `Authentication: token granted, expire=<ts>` | `Authentication: token grant failed` | userToken |
| 登录认证 | 资源列表 | `Authentication: get resource list, count=<n>` | `Authentication: get resource list failed` | 紧接登录后 |

异常降级：密码错误返回错误码弹窗；账号锁定 `account locked, retry after <n> minutes`；UKey 未插提示插入；RADIUS 不可达降级本地认证；ATRUST 二次校验弹浏览器走 ATRUST 流程；NESTED 嵌套认证上下层 VDC 信任 token。

#### 3.10.4 浏览器联动登录

> windows 客户端通过 web 浏览器（IE/Edge/Chrome/Firefox）登录 VDC 门户时，浏览器插件 SangforBrowserAddon 将登录态桥接到 CSClient。SangforServiceClient 监听本地 named pipe / TCP 端口（127.0.0.1:8444 fallback）接收浏览器插件投递的 token，SangforCore 使用 token 免密拉取资源列表。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 浏览器登录 | 插件检测 | `BrowserAddon: detected login success, sid=<sid>` | `BrowserAddon: login not detected` | - |
| 浏览器登录 | 桥接通信 | `BrowserAddon: pipe send token, len=<n>` | `BrowserAddon: pipe send failed, errno=<n>` | named pipe |
| 浏览器登录 | 拉起 CSClient | `BrowserAddon: launch CSClient success, pid=<pid>` | `BrowserAddon: launch failed` | SangforServiceClient |
| 浏览器登录 | 免密拉取资源 | `BrowserLogin: skip auth, get resource list, count=<n>` | `BrowserLogin: token invalid, fall back to normal login` | token 校验 |

异常降级：浏览器插件未安装回退 CSClient 手动登录；named pipe 被占用 fallback TCP 127.0.0.1:8444；token 失效回退普通登录；多浏览器实例通过 sid 区分会话。

#### 3.10.5 获取资源列表

> SangforCore 在登录成功后调用 vdc cloudmgrd 拉取用户授权资源列表（vm / sbc1 / sbc2 / pc 纳管），UI 渲染分组列表。涉及 csp 接口：`/por/rclist.csp`、`/por/udm_rclist.csp`。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 资源列表 | 拉取 | `ResourceVisitor: get list success, count=<n>` | `ResourceVisitor: get list failed, code=<n>` | cloudmgrd |
| 资源列表 | 分组 | `ResourceVisitor: group vm=<n>, sbc1=<n>, sbc2=<n>, pc=<n>` | - | 分组统计 |
| 资源列表 | 单资源详情 | `ResourceVisitor: get vm detail, vmid=<id>, name=<name>` | `ResourceVisitor: vm detail failed` | 用户点击 |
| 资源列表 | 缓存 | `ResourceVisitor: cache list, expire=<n>` | - | 本地缓存 |

异常降级：token 失效返回 401 触发重新登录；cloudmgrd 不可用返回 503 使用本地缓存列表；空列表提示"未授权资源"；资源信息过期定时刷新（默认 5 分钟）。

#### 3.10.6 访问虚拟机资源（linux/windows 虚拟机，TGS 协议）

> 用户点击虚拟机资源后，SangforCore 调用 vdc desktopd 获取连接信息（IP、端口、token、tls 证书），拉起 SfSpiceSession/RVLSession.exe，通过 TGS（spice 衍生）协议连接 qemu spice-server。端口 3128/8005 等。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 访问虚拟机 | 获取连接信息 | `RedClient: get connect info, ip=<ip>, port=<port>` | `RedClient: get connect info failed` | desktopd |
| 访问虚拟机 | 拉起会话 | `RVLSession: start, pid=<pid>, vmid=<id>` | `RVLSession: start failed` | SfSpiceSession |
| 访问虚拟机 | TCP 连接 | `RedClient: tcp connect success, ip=<ip>, port=<port>` | `RedClient: tcp connect failed, errno=<n>` | - |
| 访问虚拟机 | TLS 握手 | `RedClient: tls handshake success` | `RedClient: tls handshake failed` | - |
| 访问虚拟机 | Spice 握手 | `RedClient: spice link ok, magic=<magic>, major=<v>` | `RedClient: spice link failed, code=<n>` | SpiceLinkMess |
| 访问虚拟机 | 通道创建 | `RedClient: channel created, name=<name>, id=<id>` | `RedClient: channel create failed, name=<name>` | main/display/inputs/cursor/playback/record/clip/usbredir |
| 访问虚拟机 | 主通道握手 | `RedClient: main channel init, name=<name>` | `RedClient: main channel init failed` | - |
| 访问虚拟机 | VDAgent 连接 | `VDAgent: agent connected, version=<v>` | `VDAgent: agent connect failed` | server 端 vdagent |

异常降级：desktopd 不返回重试 3 次；TCP 不可达触发 VDC 代理流程（链路 10）；TLS 证书错误弹窗用户确认；Spice 协议版本不匹配提示升级；单通道失败不阻塞会话但功能缺失（display 失败 → 黑屏）；VDAgent 未启动剪贴板/分辨率同步不可用。

#### 3.10.7 访问 sbc1 远程应用资源（NGS 协议）

> 用户点击 sbc1 资源后，SangforCore 调用 vdc cloudmgrd 获取连接信息，拉起 SRAPSession.exe（NGS 协议，rdp 衍生）连接 sbc1 服务器端口 3389，发布应用通过 srapworker 启动。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 访问 sbc1 | 获取连接信息 | `NgsClient: get connect info, ip=<ip>, port=3389` | `NgsClient: get connect info failed` | cloudmgrd |
| 访问 sbc1 | 拉起 SRAPSession | `SRAPSession: start, pid=<pid>, sbc1Id=<id>` | `SRAPSession: start failed` | - |
| 访问 sbc1 | TCP 连接 | `NgsClient: tcp connect success` | `NgsClient: tcp connect failed, errno=<n>` | 3389 |
| 访问 sbc1 | RDP 握手 | `NgsClient: rdp connect success, proto=RDP` | `NgsClient: rdp connect failed, code=<n>` | X.224/MCS |
| 访问 sbc1 | NLA | `NgsClient: nla auth success, user=<user>` | `NgsClient: nla auth failed, code=<n>` | CredSSP |
| 访问 sbc1 | 虚拟通道 | `NgsClient: channel created, name=<name>` | `NgsClient: channel create failed` | clip/drv/printer/audin/sound/tsmf/usb |
| 访问 sbc1 | 应用拉起 | `SfRemoteAppAgent: launch app, name=<name>, pid=<pid>` | `SfRemoteAppAgent: launch failed, code=<n>` | server-sbc |

异常降级：NLA 认证失败降级标准 RDP 安全；sbc1 服务器繁忙提示"会话数达上限"；应用启动失败 SfRemoteAppAgent 返回错误码（路径不存在 / 权限不足）；网络抖动 NGS 自动 reconnect。

#### 3.10.8 访问 sbc2 远程应用资源（SDX 协议 + UPM）

> 用户点击 sbc2 资源后，SangforCore 调用 vdc cloudmgrd 获取连接信息，拉起 SBCSession.exe（SDX 协议，proto_type=1）连接 sbc2 服务器 sdxhost 端口 8800-8809。sbc2 支持 UPM 用户配置漫游（sfupm）。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 访问 sbc2 | 获取连接信息 | `SBCSession: get connect info, ip=<ip>, port=8800` | `SBCSession: get connect info failed` | cloudmgrd |
| 访问 sbc2 | 拉起 SBCSession | `SBCSession: start, pid=<pid>, sbc2Id=<id>, proto_type=1` | `SBCSession: start failed` | proto_type=1 |
| 访问 sbc2 | TCP/SDT | `sdx-net: tcp connect success, ip=<ip>, port=<port>` | `sdx-net: tcp connect failed, errno=<n>` | - |
| 访问 sbc2 | SDX 握手 | `SBCSession: sdx link ok` | `SBCSession: sdx link failed` | - |
| 访问 sbc2 | 通道创建 | `SBCSession: channel created, name=<name>` | `SBCSession: channel create failed` | 含 upm 通道 |
| 访问 sbc2 | UPM 上传 | `UPM: upload profile, size=<n>` | `UPM: upload failed, code=<n>` | 首次登录 |
| 访问 sbc2 | UPM 下载 | `UPM: download profile, size=<n>` | `UPM: download failed, code=<n>` | 后续登录 |
| 访问 sbc2 | RDS 会话 | `sdxhost: rds session created, id=<id>` | `sdxhost: rds session failed` | server-sdx |
| 访问 sbc2 | 应用拉起 | `sdxhost: launch app, name=<name>, pid=<pid>` | `sdxhost: launch failed` | server-sdx |

异常降级：UPM 首次登录超时异步上传不阻塞登录；UPM 文件冲突按策略合并（时间/版本）；sdxhost 不可达返回错误码；RDS 会话创建失败降级本地会话（无 SBC 隔离）；应用启动失败返回错误码。

#### 3.10.9 访问 pc 纳管资源（SDX 协议，无 UPM）

> 用户点击 pc 纳管资源后，SangforCore 调用 vdc WorkstationAgentService（gRPC 8871）→ xagent 获取连接信息，拉起 SBCSession.exe（SDX 协议，proto_type=0）连接物理 pc 的 sdxhost 端口 8800-8809。**pc 纳管不支持 UPM**，与 sbc2 关键差异是无 sfupm 进程；不走 RDS OpenSession（区别于 sbc2），由 sdxhost 通过 P2P 拉取 WinUserInfo。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 访问 pc 纳管 | gRPC 请求 | `SBCSession: grpc request, pcId=<id>` | `SBCSession: grpc failed, code=<n>` | WorkstationAgentService 8871 |
| 访问 pc 纳管 | 连接信息 | `SBCSession: get connect info, ip=<ip>, port=8800` | `SBCSession: get connect info failed` | xagent 返回 |
| 访问 pc 纳管 | 拉起 SBCSession | `SBCSession: start, proto_type=0, pid=<pid>` | `SBCSession: start failed` | proto_type=0 |
| 访问 pc 纳管 | TCP/SDT | `sdx-net: tcp connect success` | `sdx-net: tcp connect failed` | - |
| 访问 pc 纳管 | SDX 握手 | `SBCSession: sdx link ok, proto_type=0` | `SBCSession: sdx link failed` | - |
| 访问 pc 纳管 | 通道创建 | `SBCSession: channel created, name=<name>` | `SBCSession: channel create failed` | 无 upm 通道 |
| 访问 pc 纳管 | WinUserInfo | `sdxhost: get WinUserInfo, user=<user>` | `sdxhost: get WinUserInfo failed` | server-pc |

异常降级：pc 离线 xagent gRPC 返回 not_online 提示"工作站离线"；pc 无本地登录用户 sdxhost 无法拉取 WinUserInfo 提示"请先登录工作站"；sdxhost 不可达返回错误码；不启用 UPM（无 sfupm 进程）。

#### 3.10.10 虚拟机资源 VDC 代理（链路 6 失败回退）

> 当 client-windows 直接连接 qemu spice-server 失败（防火墙 / NAT / 跨网段）时，通过 vdc proxy 中转连接。vdc proxy 监听 8888 端口（SGAX）或代理端口，转发 spice 流量到 qemu。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| VDC 代理 | 直连失败 | `RedClient: direct connect failed, switch to proxy` | - | 触发代理 |
| VDC 代理 | 代理连接 | `RedClient: proxy connect success, ip=<ip>, port=<port>` | `RedClient: proxy connect failed, errno=<n>` | - |
| VDC 代理 | 流量转发 | `RedClient: proxy tunnel established` | `RedClient: proxy tunnel failed` | - |
| VDC 代理 | 协议握手 | `RedClient: spice link ok via proxy` | `RedClient: spice link failed via proxy` | - |

异常降级：proxy 不可达返回错误码提示"VDC 代理不可用"；proxy 超时重试 3 次；多 proxy 负载均衡 vdc 返回 proxy 列表 client 轮询。

#### 3.10.11 sbc1 / sbc2 / pc 纳管资源 VDC 代理

> 与虚拟机代理类似，sbc1/sbc2/pc 在直连失败时通过 vdc proxy 中转。sbc1（NGS）代理端口为 vdc 的 RDP 代理端口；sbc2/pc（SDX）代理端口为 sdxhost 代理端口。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| sbc1 代理 | 切换 | `NgsClient: direct connect failed, switch to proxy` | - | - |
| sbc1 代理 | 连接 | `NgsClient: proxy connect success` | `NgsClient: proxy connect failed` | RDP proxy |
| sbc2 代理 | 切换 | `SBCSession: direct connect failed, switch to proxy` | - | - |
| sbc2 代理 | 连接 | `SBCSession: proxy connect success` | `SBCSession: proxy connect failed` | sdx proxy |
| pc 代理 | 切换 | `SBCSession: direct connect failed, switch to proxy (pc)` | - | - |
| pc 代理 | 连接 | `SBCSession: proxy connect success (pc)` | `SBCSession: proxy connect failed (pc)` | - |

异常降级：proxy 端口被占用 vdc 动态分配端口；proxy 流量过大 vdc 限流 client 降速；proxy 中断触发 sdx-net 断线重连。

#### 3.10.12 会话连接、重连

> 会话连接即链路 6/7/8/9 的握手阶段；会话重连指网络抖动后客户端通过 sdx-net（SDX 协议 SDT 重连保留 sessionID）/ spice migrations（TGS 协议迁移到新 qemu 端口）/ RDP AutoReconnect（NGS 协议）恢复会话。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 会话连接 | 握手 | （详见链路 6/7/8/9） | - | - |
| 会话重连 | 断线探测 | `sdx-net: connection lost, errno=<n>` | - | 心跳超时 |
| 会话重连 | 重连发起 | `sdx-net: reconnect start, sid=<sid>` | - | - |
| 会话重连 | SDT 重连 | `sdx-net: sdt reconnect success` | `sdx-net: sdt reconnect failed, code=<n>` | SDX 通道 |
| 会话重连 | spice migrations | `RedClient: migrate success, new port=<port>` | `RedClient: migrate failed` | TGS 通道 |
| 会话重连 | RDP 重连 | `NgsClient: auto reconnect success` | `NgsClient: auto reconnect failed` | NGS 通道 |
| 会话重连 | 通道恢复 | `SBCSession: channels restored, count=<n>` | `SBCSession: channels restore failed` | - |
| 会话重连 | 显示恢复 | `RVLSession: display restored` | `RVLSession: display restore failed` | - |

异常降级：重连超时 30s 内未恢复提示"会话已断开"；重连次数超限 3 次失败中止返回资源列表；会话已过期 server 端清理后重连失败；跨 vdc 迁移 spice migrations 支持跨 qemu 实例迁移（VM 热迁移场景）。

#### 3.10.13 显示链路（2D / 3D SGAX / 3D SGAX2 / sbc1 / sbc2 / pc）

> 显示链路因协议和场景不同分为 5 类：
> - **2D 画面**：TGS / SDX 协议，spice display 通道，mix264 编码（H.264/AVC + PLZ/JPEG）。
> - **3D SGAX**：SGAX 3D 协议，8888 端口传输，独立 3D 通道，用于虚拟机 3D 应用。
> - **3D SGAX2**：SGAX2 增强，双流（H264DualStream）+ GPU 直通，性能更高。
> - **sbc1 显示**：NGS 协议，RDP gfx 通道（RDP 8.x RemoteFX）。
> - **sbc2 / pc 显示**：SDX 协议，spice display 通道 + mix264。
>
> 客户端渲染走 D3D（默认）或 GDI（回退）。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 2D 显示 | 通道建立 | `RedClient: display channel created` | `RedClient: display channel failed` | - |
| 2D 显示 | 编解码 | `RedClient: decode frame, type=<h264/plz/jpeg>, w=<w>, h=<h>` | `RedClient: decode failed, code=<n>` | mix264 |
| 2D 显示 | 渲染 | `RVLSession: render frame, fps=<n>` | `RVLSession: render failed` | D3D/GDI |
| 3D SGAX | 通道建立 | `SGAXClient: connect 8888, ip=<ip>, port=8888` | `SGAXClient: connect failed` | 8888 端口 |
| 3D SGAX | 流传输 | `SGAXClient: stream recv, size=<n>` | `SGAXClient: stream recv failed` | - |
| 3D SGAX | 解码渲染 | `SGAXClient: render 3D frame, fps=<n>` | `SGAXClient: render failed` | - |
| 3D SGAX2 | 双流建立 | `SGAX2Client: dual stream established` | `SGAX2Client: dual stream failed` | H264DualStream |
| 3D SGAX2 | 主流 | `SGAX2Client: main stream fps=<n>` | `SGAX2Client: main stream failed` | H.264 |
| 3D SGAX2 | 辅流 | `SGAX2Client: aux stream fps=<n>` | `SGAX2Client: aux stream failed` | 低分辨率 |
| sbc1 显示 | gfx 通道 | `NgsClient: gfx channel created` | `NgsClient: gfx channel failed` | RemoteFX |
| sbc1 显示 | 解码 | `NgsClient: decode frame, type=<rfx>` | `NgsClient: decode failed` | - |
| sbc2 显示 | display 通道 | `SBCSession: display channel created` | `SBCSession: display channel failed` | - |
| sbc2 显示 | mix264 | `SBCSession: decode frame, type=<h264>` | `SBCSession: decode failed` | - |
| pc 纳管显示 | display 通道 | `SBCSession: display channel created (pc)` | `SBCSession: display channel failed (pc)` | - |
| pc 纳管显示 | mix264 | `SBCSession: decode frame (pc), type=<h264>` | `SBCSession: decode failed (pc)` | - |

异常降级：解码失败丢帧 fps 下降可能花屏；3D SGAX 不可用降级 2D 显示；3D SGAX2 主流失败切换辅流（低分辨率）；sbc1 RemoteFX 不可用降级 NSCodec 或纯 RDP 8 bitmap；带宽不足 mix264 自动降级码率；D3D 渲染失败回退 GDI。

#### 3.10.14 键盘输入

> 键盘事件经 client-windows 主窗口捕获（WM_KEYDOWN / WM_KEYUP / WM_CHAR），通过 TGS/NGS/SDX 协议的 inputs 通道发送到 server，server 端 agent 注入（spice-vdagentd / VDAgent / srapworker / sdxinput.exe）。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 键盘输入 | 捕获 | `CSClient: key down, vk=<n>, flags=<f>` | - | - |
| 键盘输入 | 通道发送 | `RVLSession: send key event, code=<n>, down=<bool>` | `RVLSession: send key failed` | - |
| 键盘输入 | server 注入 | `VDAgent: key event injected, code=<n>` | `VDAgent: key event inject failed` | server 端 |
| 键盘输入 | 输入法 | `CSClient: IME composition, str=<str>` | - | 中文输入法，spice 主通道字符串消息 |
| 键盘输入 | 大写锁定 | `CSClient: caps lock state=<bool>` | - | 同步状态 |
| 键盘输入 | 快捷键拦截 | `CSClient: hotkey intercepted, key=<n>` | - | 如 Ctrl+Alt+Del |

异常降级：通道阻塞事件入队列最多 100 溢出丢弃；输入法异步 IME composition 通过 spice 主通道字符串消息发送；快捷键拦截 Ctrl+Alt+Del 由 client 拦截避免本地系统干预；键盘布局不一致通过 spice inputs 通道发送 keycode（Linux evdev 标准）。

#### 3.10.15 鼠标输入

> 鼠标事件经 client-windows 主窗口捕获（WM_MOUSEMOVE / WM_LBUTTONDOWN / WM_MOUSEWHEEL），通过 inputs 通道发送到 server。支持绝对坐标（虚拟机，display 分辨率映射）和相对坐标（部分 sbc1 场景 dx/dy）。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 鼠标输入 | 捕获 | `CSClient: mouse move, x=<x>, y=<y>, btn=<b>` | - | - |
| 鼠标输入 | 坐标映射 | `RVLSession: map coord, src=(<x>,<y>), dst=(<x>,<y>), scale=<n>` | - | 分辨率映射 |
| 鼠标输入 | 通道发送 | `RVLSession: send mouse event, btn=<b>, x=<x>, y=<y>` | `RVLSession: send mouse failed` | - |
| 鼠标输入 | server 注入 | `VDAgent: mouse event injected, btn=<b>` | `VDAgent: mouse event inject failed` | server 端 |
| 鼠标输入 | 滚轮 | `CSClient: mouse wheel, delta=<d>` | - | - |
| 鼠标输入 | CAD 拦截 | `CSClient: CAD sequence sent` | - | Ctrl+Alt+Del |
| 鼠标输入 | 相对坐标 | `SBCSession: rel mouse, dx=<dx>, dy=<dy>` | - | 相对模式 |

异常降级：坐标越界 clamp 到 display 边界；通道阻塞鼠标事件合并降低频率；多显示器按显示器 ID 分别映射；鼠标延迟动态调整发送频率（默认 60Hz）；触摸屏转换为鼠标事件（按手势）。

#### 3.10.16 音频播放

> server 端音频经 spice playback（TGS）/ RDP sound（NGS）/ SDX sound（SDX）通道发送到 client-windows，由 WASAPI（默认）/ DirectSound（回退）播放。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 音频播放 | 通道建立 | `RVLSession: playback channel created` | `RVLSession: playback channel failed` | - |
| 音频播放 | 接收数据 | `RVLSession: recv pcm, size=<n>, fmt=<fmt>` | `RVLSession: recv pcm failed` | - |
| 音频播放 | 解码 | `RVLSession: decode audio, codec=<codec>, samples=<n>` | `RVLSession: decode failed` | PCM/Opus/G.711/AAC |
| 音频播放 | 渲染 | `RVLSession: wasapi render, latency=<ms>` | `RVLSession: wasapi render failed` | WASAPI |
| 音频播放 | 设备切换 | `RVLSession: audio device switch, dev=<dev>` | - | 默认设备变更 |
| sbc1 音频 | sound 通道 | `NgsClient: sound channel created` | `NgsClient: sound channel failed` | RDP sound |
| sbc2 音频 | sound 通道 | `SBCSession: sound channel created` | `SBCSession: sound channel failed` | - |

异常降级：WASAPI 不可用降级 DirectSound；延迟过高动态调整缓冲区大小；采样率不匹配客户端重采样（speex/内置）；声道丢失按可用声道播放（5.1 降级立体声）；音频卡顿增大缓冲记录 underrun。

#### 3.10.17 音频录音

> client-windows 采集本地麦克风（WASAPI capture / DirectSound capture），通过 spice record（TGS）/ RDP audin（NGS）/ SDX audin（SDX）通道发送到 server，server 端注入到虚拟音频设备（PulseAudio 虚拟源 / 虚拟麦克风 / srapworker audin / sdxsound.exe）。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 音频录音 | 设备打开 | `RVLSession: mic open, dev=<dev>, fmt=<fmt>` | `RVLSession: mic open failed, errno=<n>` | - |
| 音频录音 | 采集 | `RVLSession: capture pcm, size=<n>` | `RVLSession: capture failed` | - |
| 音频录音 | 编码 | `RVLSession: encode audio, codec=<codec>` | `RVLSession: encode failed` | PCM/Opus/G.711 |
| 音频录音 | 通道发送 | `RVLSession: send record data, size=<n>` | `RVLSession: send record failed` | - |
| 音频录音 | server 接收 | `VDAgent: record data recv, size=<n>` | `VDAgent: record data recv failed` | server 端 |
| sbc1 录音 | audin 通道 | `NgsClient: audin channel created` | `NgsClient: audin channel failed` | - |
| sbc2 录音 | audin 通道 | `SBCSession: audin channel created` | `SBCSession: audin channel failed` | - |

异常降级：无麦克风权限 UI 提示授权不阻塞会话；设备被占用等待释放或换设备；回声消除开启 AEC 后客户端预过滤；编码失败降级 PCM 透传；server 端无虚拟设备丢弃音频 UI 警告。

#### 3.10.18 USB 映射

> USB 设备通过 USB 重定向（spice usbredir / RDP drv / SDX usbredir）从 client-windows 透传到 server，server 端识别为本地 USB 设备。SangforUsbService.exe 负责设备枚举、策略过滤（白/黑名单）、流量中转。监听 WM_DEVICECHANGE。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| USB 映射 | 设备插入 | `UsbService: device arrived, vid=<v>, pid=<p>, class=<c>` | - | - |
| USB 映射 | 策略过滤 | `UsbService: policy allow, vid=<v>, pid=<p>` | `UsbService: policy deny, vid=<v>, pid=<p>` | 白/黑名单 |
| USB 映射 | 通道建立 | `RVLSession: usbredir channel created` | `RVLSession: usbredir channel failed` | - |
| USB 映射 | 描述符发送 | `RVLSession: send usb descriptor, vid=<v>, pid=<p>` | `RVLSession: send descriptor failed` | - |
| USB 映射 | 数据传输 | `RVLSession: usb data, size=<n>, dir=<in/out>` | `RVLSession: usb data failed` | - |
| USB 映射 | server 识别 | `VDAgent: usb device attached, vid=<v>, pid=<p>` | `VDAgent: usb attach failed` | server 端 |
| USB 映射 | 设备拔出 | `UsbService: device removed, vid=<v>, pid=<p>` | - | - |

异常降级：设备被本地占用先卸载本地驱动再重定向；策略拒绝 UI 提示"该 USB 设备不允许重定向"；带宽超限动态降速或拒绝；USB 3.0 走 usbredir 高速通道（独立端口）；加密狗通过 USB 重定向透传（需策略允许）；server 端驱动缺失提示"目标系统未安装驱动"。

#### 3.10.19 虚拟打印

> client-windows 重定向本地打印机到 server，server 端创建虚拟打印机（srapworker / sdxprint），打印任务通过 RDP printer（NGS）/ SDX printer（SDX）通道回传（XPS / EMF），client 渲染到本地打印机。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 虚拟打印 | 枚举打印机 | `CSClient: enum printers, count=<n>` | - | - |
| 虚拟打印 | 通道建立 | `NgsClient: printer channel created` | `NgsClient: printer channel failed` | RDP printer |
| 虚拟打印 | server 创建 | `SfRemoteAppAgent: virtual printer created, name=<name>` | `SfRemoteAppAgent: virtual printer failed` | server-sbc |
| 虚拟打印 | 任务发送 | `NgsClient: print job, doc=<name>, size=<n>` | `NgsClient: print job failed` | - |
| 虚拟打印 | 客户端渲染 | `CSClient: render print job, printer=<name>, pages=<n>` | `CSClient: render failed` | - |
| sbc2 打印 | printer 通道 | `SBCSession: printer channel created` | `SBCSession: printer channel failed` | - |

异常降级：本地无打印机 UI 提示安装；驱动不匹配使用通用驱动（XPS / MS PDF）；打印任务过大分页传输避免单包超限；server 端虚拟打印失败降级到文件打印（保存为 PDF）。

#### 3.10.20 剪贴板拷贝

> 剪贴板通过 clip 通道在 client-windows 与 server 之间双向同步，支持文本（CF_TEXT / CF_UNICODETEXT）、文件（CF_HDROP）、图片（CF_DIB）、HTML 等格式。SangforCore 的 clip 模块处理格式转换与策略过滤（单向/双向）。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 剪贴板 | 通道建立 | `RVLSession: clip channel created` | `RVLSession: clip channel failed` | - |
| 剪贴板 | 本地变化 | `CSClient: clip changed, fmt=<fmt>, size=<n>` | - | 监听 WM_CLIPBOARDUPDATE |
| 剪贴板 | 策略过滤 | `CSClient: clip policy allow, fmt=<fmt>` | `CSClient: clip policy deny, fmt=<fmt>` | 单向/双向 |
| 剪贴板 | 发送 | `RVLSession: send clip, fmt=<fmt>, size=<n>` | `RVLSession: send clip failed` | - |
| 剪贴板 | server 接收 | `VDAgent: clip recv, fmt=<fmt>` | `VDAgent: clip recv failed` | server 端 |
| 剪贴板 | 反向同步 | `RVLSession: recv clip from server, fmt=<fmt>, size=<n>` | - | server → client |
| 剪贴板 | 文件拷贝 | `CSClient: clip file, count=<n>, size=<n>` | `CSClient: clip file denied` | CF_HDROP |
| 剪贴板 | 图片 | `CSClient: clip image, w=<w>, h=<h>, size=<n>` | - | CF_DIB |

异常降级：策略禁止单向或全禁 UI 提示；大文件拷贝分块传输进度条提示；格式不支持降级纯文本（CF_TEXT）；跨平台格式转换 CF_UNICODETEXT ↔ UTF-8；server 端无 agent 剪贴板不可用；加密剪贴板策略允许时加密传输。

#### 3.10.21 磁盘映射

> client-windows 将本地磁盘 / 共享目录映射到 server，server 端通过 RDP drv（NGS）/ SDX drv（SDX）/ spice 共享（TGS webdav）识别为本地驱动器，应用可读写。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 磁盘映射 | 启用 | `CSClient: drv map enabled, disks=<n>` | - | - |
| 磁盘映射 | 通道建立 | `NgsClient: drv channel created` | `NgsClient: drv channel failed` | RDP drv |
| 磁盘映射 | 发送磁盘信息 | `NgsClient: send drv, name=<name>, size=<n>` | `NgsClient: send drv failed` | - |
| 磁盘映射 | server 挂载 | `VDAgent: drv mounted, name=<name>` | `VDAgent: drv mount failed` | server 端 |
| 磁盘映射 | 文件读写 | `NgsClient: drv io, op=<read/write>, path=<path>, size=<n>` | `NgsClient: drv io failed` | - |
| sbc2 磁盘 | drv 通道 | `SBCSession: drv channel created` | `SBCSession: drv channel failed` | - |
| 虚拟机磁盘 | webdav 挂载 | `VDAgent: webdav mounted, url=<url>` | `VDAgent: webdav mount failed` | spice 共享 |

异常降级：磁盘只读策略强制只读 server 端写操作拒绝；磁盘加密客户端加密 server 端解密访问；共享目录权限按 client 用户权限；大文件拷贝分块传输；server 端无驱动 spice 走 webdav（linux vdagent），RDP 走 drv（windows）；磁盘被本地占用等待解锁或换磁盘。

#### 3.10.22 UPM（仅 sbc2 / server-windows，pc 纳管不支持）

> UPM（User Profile Management）用户配置漫游仅 sbc2 和 server-windows（虚拟机）支持，**pc 纳管不支持 UPM**。
> - sbc2 模式：sfupm 完成首次上传、后续下载、增量同步、登出回写。client-windows 在 sbc2 会话中通过 upm 通道与 server-sdx 的 sfupm 交互。
> - server-windows 虚拟机模式：UPM 由 vdc userd + agentd 协同（agentd → vdc userd 从 UPM 文件服务器下载 profile 注入到 windows 用户目录）。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| UPM | 通道建立 | `SBCSession: upm channel created` | `SBCSession: upm channel failed` | sbc2 |
| UPM | 首次检查 | `UPM: first login, user=<user>, sid=<sid>` | - | - |
| UPM | 上传 profile | `UPM: upload profile, user=<user>, size=<n>, files=<n>` | `UPM: upload failed, code=<n>` | 首次登录 |
| UPM | 下载 profile | `UPM: download profile, user=<user>, size=<n>, files=<n>` | `UPM: download failed, code=<n>` | 后续登录 |
| UPM | 增量同步 | `UPM: sync delta, user=<user>, files=<n>, size=<n>` | `UPM: sync delta failed` | - |
| UPM | 登出回写 | `UPM: writeback on logout, user=<user>, size=<n>` | `UPM: writeback failed` | - |
| UPM (vm) | agentd 触发 | `agentd: upm trigger, user=<user>` | `agentd: upm trigger failed` | server-windows |
| UPM (vm) | 文件服务器 | `userd: upm fs op, op=<op>, path=<path>` | `userd: upm fs op failed` | vdc userd |
| UPM (vm) | profile 注入 | `agentd: profile injected, user=<user>, dir=<dir>` | `agentd: profile inject failed` | server-windows |

异常降级：UPM 文件服务器不可用使用本地临时 profile；profile 文件过大分块上传/下载进度条提示超时降级；文件冲突按策略合并（时间最新 / 用户选择）；登出回写超时异步完成不阻塞登出；跨 vdc 漫游通过 UDM 统一管理；加密 profile 传输加密 + 存储加密；server-windows UPM 失败降级本地 profile（无漫游）。

#### 3.10.23 常见问题 → 目标日志快速定位表

> 排障时先按问题现象在下表定位目标日志文件，再按 §3.10.1-§3.10.22 的关键节点日志表精确匹配 TAG/字符串。

| 问题现象 | 主目标日志 | 辅助日志 | 关键 TAG / 字符串 | 对应小节 |
|---------|----------|---------|-------------------|---------|
| VDC 连不上 / 域名解析失败 | csclient.log | ecagent.log | `SangforCore: CSClient start` / `LineHandler: select line` / `TCP connect` / `TCCM` / `tcmgr long connection` / `DNS resolve failed` | §3.10.1 |
| ECAgent 心跳异常 / vECAgent 反复重启 | ecagent.log | client_srv.log | `ECAgent: heartbeat` / `ECAgent: heartbeat failed, retry` | §3.10.1 |
| 升级失败 / 版本回退 / MD5 校验失败 | sangforupdate.log | client_srv.log | `Update: check version` / `Update: download` / `Update: md5 mismatch` / `Update: apply patch` | §3.10.2 |
| 强制升级阻塞登录 | sangforupdate.log | csclient.log | `Update: check version` / `force=1` | §3.10.2 |
| 登录失败 / 密码错误 / 账号锁定 | csclient.log | ecagent.log | `Authentication: send login` / `Authentication: password failed` / `account locked` | §3.10.3 |
| UKey 未识别 / PIN 错误 | csclient.log | ecagent.log | `Authentication: ukey not found` / `Authentication: ukey ... pin error` | §3.10.3 |
| 短信验证码收不到 / 错误 | csclient.log | vdi_curl.log | `Authentication: sms code sent` / `Authentication: sms code invalid` | §3.10.3 |
| RADIUS 拒绝 / 不可达 | csclient.log | vdi_curl.log | `Authentication: radius reject` / `Authentication: radius accept` | §3.10.3 |
| 浏览器联动登录失败 / 插件未桥接 | client_srv.log | csclient.log | `BrowserAddon: detected login` / `BrowserAddon: pipe send` / `BrowserLogin: token invalid` | §3.10.4 |
| named pipe 被占用 / fallback TCP 8444 | client_srv.log | csclient.log | `BrowserAddon: pipe send failed` | §3.10.4 |
| 资源列表为空 / 拉取失败 | csclient.log | vdi_curl.log | `ResourceVisitor: get list` / `ResourceVisitor: get list failed` / 401 / 503 | §3.10.5 |
| 虚拟机连接失败 / 黑屏 / spice 握手失败 | rvlsession_<资源ID>.log | csclient.log | `RedClient: get connect info` / `RedClient: spice link` / `RedClient: channel created` / `RVLSession: start` | §3.10.6 |
| 虚拟机 TLS 证书错误 / 证书不受信任 | rvlsession_<资源ID>.log | csclient.log | `RedClient: tls handshake failed` | §3.10.6 |
| VDAgent 未启动 / 剪贴板分辨率同步失效 | rvlsession_<资源ID>.log | - | `VDAgent: agent connected` / `VDAgent: agent connect failed` | §3.10.6 |
| sbc1 远程应用连接失败 / 应用启动失败 | srap_session.log | app_client.log | `NgsClient: rdp connect` / `NgsClient: nla auth` / `SfRemoteAppAgent: launch` | §3.10.7 |
| sbc1 NLA 认证失败 | srap_session.log | csclient.log | `NgsClient: nla auth failed` | §3.10.7 |
| sbc2 连接失败 / sdxhost 不可达 | SBCSession_<资源ID>.log | csclient.log | `SBCSession: sdx link` / `sdx-net: tcp connect` / `sdxhost: rds session` | §3.10.8 |
| sbc2 UPM 上传/下载失败 | SBCSession_<资源ID>.log | - | `UPM: upload profile` / `UPM: download profile` / `UPM: upload failed` | §3.10.8, §3.10.22 |
| pc 纳管连接失败 / 工作站离线 | SBCSession_<资源ID>.log | csclient.log | `SBCSession: grpc request` / `SBCSession: grpc failed` / `not_online` | §3.10.9 |
| pc 纳管无本地登录用户 | SBCSession_<资源ID>.log | - | `sdxhost: get WinUserInfo failed` | §3.10.9 |
| pc 纳管不支持 UPM | SBCSession_<资源ID>.log | - | （无 `UPM:` 日志，proto_type=0） | §3.10.9, §3.10.22 |
| 虚拟机 VDC 代理失败 / qemu 直连不通 | rvlsession_<资源ID>.log | csclient.log | `RedClient: direct connect failed, switch to proxy` / `RedClient: proxy connect` / `RedClient: spice link ok via proxy` | §3.10.10 |
| sbc1/sbc2/pc VDC 代理失败 | srap_session.log / SBCSession_<资源ID>.log | csclient.log | `NgsClient: direct connect failed, switch to proxy` / `SBCSession: direct connect failed, switch to proxy` | §3.10.11 |
| 会话断线 / 重连失败 / 30s 超时 | rvlsession_<资源ID>.log / srap_session.log / SBCSession_<资源ID>.log | - | `sdx-net: connection lost` / `sdx-net: sdt reconnect` / `RedClient: migrate` / `NgsClient: auto reconnect` | §3.10.12 |
| 2D 显示花屏 / 解码失败 / 帧率下降 | rvlsession_<资源ID>.log | - | `RedClient: decode frame` / `RedClient: decode failed` / `RVLSession: render frame, fps` | §3.10.13 |
| 3D SGAX 不可用 / 降级 2D | rvlsession_<资源ID>.log | - | `SGAXClient: connect 8888` / `SGAXClient: connect failed` | §3.10.13 |
| 3D SGAX2 主流失败 / 切辅流 | rvlsession_<资源ID>.log | - | `SGAX2Client: main stream failed` / `SGAX2Client: aux stream` | §3.10.13 |
| sbc1 RemoteFX 不可用 / 降级 NSCodec | srap_session.log | - | `NgsClient: gfx channel` / `NgsClient: decode frame, type=<rfx>` | §3.10.13 |
| D3D 渲染失败 / 回退 GDI | rvlsession_<资源ID>.log | - | `RVLSession: render failed` / `RVLSession: render frame` | §3.10.13 |
| 键盘输入丢失 / IME 中文输入异常 | csclient.log | rvlsession_<资源ID>.log | `CSClient: key down` / `RVLSession: send key event` / `CSClient: IME composition` | §3.10.14 |
| 快捷键未拦截 / Ctrl+Alt+Del 误触本地 | csclient.log | - | `CSClient: hotkey intercepted` / `CSClient: CAD sequence sent` | §3.10.14, §3.10.15 |
| 鼠标坐标越界 / 多显示器映射异常 | csclient.log | rvlsession_<资源ID>.log | `CSClient: mouse move` / `RVLSession: map coord` | §3.10.15 |
| 音频播放无声 / 卡顿 / underrun | rvlsession_<资源ID>.log | srap_session.log / SBCSession_<资源ID>.log | `RVLSession: playback channel` / `RVLSession: wasapi render` / `NgsClient: sound channel` / `SBCSession: sound channel` | §3.10.16 |
| WASAPI 不可用 / 降级 DirectSound | rvlsession_<资源ID>.log | - | `RVLSession: wasapi render failed` | §3.10.16 |
| 音频录音无声音 / 麦克风权限拒绝 | rvlsession_<资源ID>.log | srap_session.log / SBCSession_<资源ID>.log | `RVLSession: mic open` / `RVLSession: capture pcm` / `NgsClient: audin channel` / `SBCSession: audin channel` | §3.10.17 |
| USB 设备无法重定向 / 策略拒绝 | SangforUsbService.log | rvlsession_<资源ID>.log / srap_session.log / SBCSession_<资源ID>.log | `UsbService: device arrived` / `UsbService: policy deny` / `RVLSession: usbredir channel` / `VDAgent: usb device attached` | §3.10.18 |
| USB 3.0 / 加密狗重定向异常 | SangforUsbService.log | rvlsession_<资源ID>.log | `UsbService: device arrived, vid=<v>, pid=<p>, class=<c>` | §3.10.18 |
| 虚拟打印失败 / 驱动不匹配 | csclient.log | srap_session.log / SBCSession_<资源ID>.log | `CSClient: enum printers` / `NgsClient: printer channel` / `SfRemoteAppAgent: virtual printer` / `CSClient: render print job` | §3.10.19 |
| 剪贴板单向 / 文件拷贝被拒 | csclient.log | rvlsession_<资源ID>.log / srap_session.log / SBCSession_<资源ID>.log | `CSClient: clip policy deny` / `RVLSession: send clip` / `VDAgent: clip recv` / `CSClient: clip file denied` | §3.10.20 |
| 磁盘映射只读 / server 端挂载失败 | csclient.log | srap_session.log / SBCSession_<资源ID>.log | `CSClient: drv map enabled` / `NgsClient: drv channel` / `VDAgent: drv mounted` / `VDAgent: webdav mounted` | §3.10.21 |
| UPM profile 上传/下载超时 | SBCSession_<资源ID>.log | - | `UPM: upload profile` / `UPM: download profile` / `UPM: sync delta` | §3.10.22 |
| server-windows UPM 失败 / 降级本地 profile | （server 端 agentd / userd 日志） | - | `agentd: upm trigger` / `userd: upm fs op` / `agentd: profile injected` | §3.10.22 |

## 4. 错误日志白名单

| 错误关键字/错误码 | 出现日志 | 原因说明 | 是否可忽略 |
|---|---|---|---|
| `read monitor config fail` / `read monitor config fail!!` | rvlsession_<资源ID>.log | DisplayManager 初始化时读取显示器配置失败，常见于启动初期或多显示器切换瞬间，后续通常会重试或采用默认配置 | 是 |
| `[E]` 级别 `clipboard` / `clip` 相关告警 | srap_session.log / rvlsession_<资源ID>.log | 剪切板在无操作或单向策略限制下产生的非致命告警，不影响主流程 | 是 |
| `[E]` 级别 `usb` 重定向瞬时告警 | rvlsession_<资源ID>.log / usbredirector.log | USB 设备插拔瞬间或设备未授权时的重定向告警，设备稳定后恢复 | 是 |
| `audio latency` 调整告警 | srap_session.log / rvlsession_<资源ID>.log | 音频延迟控制模块在动态调整缓冲时的告警，属于正常调节过程 | 是 |
| `SBCTaskBar` 窗口/图标刷新告警 | SBCTaskBar.log | SBC 任务栏在窗口频繁切换时的刷新告警，不影响远程应用功能 | 是 |
| `vdi_curl` HTTP 重试告警 | vdi_curl.log | HTTP 请求瞬时重试告警，网络恢复后即成功，无业务影响 | 是 |
| `WHEA` 矫正错误（Corrected Error） | Windows-Logs\Microsoft-Windows-Kernel-WHEA%4Operational.evtx | 硬件矫正错误（如内存 ECC 已纠正），CPU/芯片组已处理，不影响系统运行 | 是 |
| `EventTracing` 会话丢失事件 | Windows-Logs\Microsoft-Windows-Kernel-EventTracing%4Admin.evtx | ETW 事件追踪会话因缓冲不足丢失少量事件，不影响业务 | 是 |
| `timeout while waiting for agent response` | red_client.log（SfSpiceSession `red_client.cpp` `RedClient::wait_for_agent`） | agent 消息响应超时；休眠/卡顿场景常见，重试即可 | 是 |
| `no agent running, display options have been ignored` | red_client.log | 桌面内 vdagent 未启动，显示参数（分辨率/多屏）被忽略；不装载 agent 的环境正常 | 视场景 |
| `surface already exists: %d` | display_channel.log（`display_channel.cpp`） | 同一 surface 重复创建，后到者被沿用 | 是 |
| `unsupported cursor type %d` / `Unsupported cursor %hu` | cursor_channel.log / platform 日志 | 服务端下发了客户端不识别的光标类型，保留原光标 | 是 |
| `unexpect mode ignore it` | red_client.log | 非预期鼠标模式，忽略（不影响输入） | 是 |
| `tcp is not supported` | red_client.log | 链路类型探测时 TCP 分支被拒，随后走正常链路 | 是 |
| `first frame not decode done, no need to render` | h264_decoder 日志 | 首帧未解完时跳过渲染，属首帧保护 | 是 |
| `SPICEC_ERROR_CODE_NOT_ENOUGH_MEMORY MessageBox is already exists.` | application.log | 同一内存不足提示框已存在，不重复弹 | 是 |

## 5. 分析工具（可选）

windows 客户端无独立分析工具，按本知识库 §3 关键日志 + §4 白名单人工分析即可。
