# mac客户端 日志知识库

> 本文档由平台架构文档 `references/client-platform-mac.md` 的"日志文件"章节抽取并补充而成；
> §3.12 业务链路关键节点日志依据 `references/client-mac-业务流程.md`（VDI5.9.6R1，源码核对）整合。
> 用途：指导 LLM 在排障时按本端类型分析问题相关日志。

> **协议体系**：mac 客户端支持 TGS（spice 衍生，linux/windows 虚拟机）/ NGS（rdp 衍生 FreeRDP，sbc1 远程应用）/ SDX（spice 衍生，sbc2 + pc 纳管）三协议体系；mac 支持全部资源类型（VM/Sbc1/Sbc2/Pc），支持 UPM（通过 sbc2 / server-windows，xdesk_dvc 通道）。
> **TAG 约定**：日志格式 `<时间> [级别] [pid:tid] [<源码文件:行号:函数名>] <内容>`；日志宏 `LOGI/LOGE/LOGW/LOGD/LOG_INFO/LOG_DEBUG/LOG_WARN/LOG_ERROR`（CSAgent/RVLSession/RSessionClient/libtgs）、`SFLOGI/SFLOGE/SFLOGW`（libaudio/Recorder）、`CLIP_MGR_LOG`（ClipboardMgr）、`ECLogHandler`（SangforVDIClient）。

> **重要事实（VDI5.9.8 版本分水岭）**：mac 客户端在 VDI5.9.8 进行了架构重构——
> - **VDI5.9.8 之前版本（不含 VDI5.9.8）**：使用 `SangforVDIClient` / `CSAgent` / `CSAgentProxy` / `CSMonitor` 等模块，日志根目录为用户主目录下 `~/Library/Containers/com.sangfor.vdi.client/Data/Documents/SangforVDIClient/` 或安装目录对应日志目录，日志文件以 `SangforVDIClient.log` / `CSAgent.log` / `CSMonitor.log` 等命名。
> - **VDI5.9.8 及以上版本**：替换为 `sdxc-*` 系列模块（sdxc-service / sdxc-agent / sdxc-client-qt / sdxc-monitor / sdxc-update-qt 等）+ 新 `usbmagic` 模块组（libusbmagic_ctrl / libusbmagic_redir / libusbmagic_common / usbmagicd），日志根目录变为 `~/Library/Logs/sangfor/vdiclient/`（按用户分 `<username>/` 与 `root/` 两个子目录），日志文件以 `sdxc_*.log` 命名。
> - **排障前必须先确认 VDI 版本**：根据版本选择对应日志目录与模块；版本不明时优先按"VDI5.9.8 之前"路径查找，找不到再按"VDI5.9.8 及以上"路径查找。RVLSession 在 VDI5.9.8+ 仍保留（用于会话子进程），但路径结构与配置方式有变化。

## 1. 日志目录结构

> 本节由「1.1 布局树（顶层分区）+ 1.2 目录规则表（行自包含，含完整相对路径）」组成。

### 1.1 布局（顶层分区）

日志根目录因版本而异，下表为其下的顶层分区相对位置：

```
<日志根目录>/
├── crash/                     # 进程崩溃采样
├── NetStatus/                 # VDI5.9.8 之前：网络延时数据
├── RSessionClient_<资源id>/   # VDI5.9.8 之前：sbc1 远程应用会话
├── RVLSession_*/              # 会话日志目录（按资源分，命名见 1.2）
├── <username>/                # VDI5.9.8 及以后：登录用户名相关
└── root/                      # VDI5.9.8 及以后：系统级模块日志
```

各分区详细规则见 1.2；各版本日志根目录见 1.2 首表。

### 1.2 目录规则表

版本分水岭（排障前必须先确认 VDI 版本；版本不明时优先按「VDI5.9.8 之前」查找，找不到再按「VDI5.9.8 及以上」查找；RVLSession 在 VDI5.9.8+ 仍保留（用于会话子进程），但路径结构与配置方式有变化）：

| 版本 | 日志根目录 | 模块组 | 文件命名模式 | 说明 |
|---|---|---|---|---|
| VDI5.9.8 之前（不含） | `~/Library/Containers/com.sangfor.vdi.client/Data/Documents/SangforVDIClient/` 或安装目录对应日志目录 | SangforVDIClient / CSAgent / CSAgentProxy / CSMonitor | `SangforVDIClient.log` / `CSAgent.log` / `CSMonitor.log` 等 | 含 `crash` / `NetStatus` / `RSessionClient_<资源id>` / `RVLSession_*` 子目录 |
| VDI5.9.8 及以上 | `~/Library/Logs/sangfor/vdiclient/`（Clang 编译） | sdxc-* 系列（sdxc-service / sdxc-agent / sdxc-client-qt / sdxc-monitor / sdxc-update-qt 等）+ usbmagic 模块组（libusbmagic_ctrl / libusbmagic_redir / libusbmagic_common / usbmagicd） | `sdxc_*.log` | 按用户分 `<username>/` 与 `root/` 两个子目录 |

#### VDI5.9.8 之前

| 目录（完整相对路径） | 日志文件 | 用途 | 读取方式 | 注意 |
| --- | --- | --- | --- | --- |
| `<日志根目录>/crash/` | SangforVDIClient-2026-04-09-085014.ips | 客户端进程崩溃采样信息（ips 为进程崩溃采样信息） | 文本 | 文件名含崩溃进程名称与崩溃时间戳，因环境而异 |
| `<日志根目录>/` | CSAgent.log | agent 日志 | 文本 | — |
| `<日志根目录>/` | CSAgentProxy_farben.log | CSAgent 代理子进程日志 | 文本 | — |
| `<日志根目录>/` | CSMonitor.log | agent 守护进程日志 | 文本 | — |
| `<日志根目录>/NetStatus/` | 2026-04-09（如） | 网络延时数据，按日期分目录 | 文本 | 以日期命名 |
| `<日志根目录>/RSessionClient_<资源id>/` | RSession.log | sbc1 资源会话日志 | 文本 | 每个资源对应一个日志目录 `RSessionClient_`，后缀为资源 id，因环境而异 |
| `<日志根目录>/RVLSession_sdx_sbc_<资源id>/` | SbcWidgetManager.log / rvlclip.log / RVLSession.log / tgs.log | sbc2 远程应用会话日志（任务栏管理器 / 剪贴板 / RVLSession 进程 / tgs 协议） | 文本 | 每个资源对应一个日志目录 `RVLSession_sdx_sbc_`，后缀为资源 id，因环境而异 |
| `<日志根目录>/RVLSession_<资源id>_<资源服务器标记>/` | audio.log / rvlclip.log / RVLSession.log / tgs.log | 远程桌面会话日志（音频 / 剪贴板 / RVLSession 进程 / tgs 协议） | 文本 | 每个资源对应一个日志目录 `RVLSession_`，后缀为资源 id 与资源服务器标记，因环境而异 |
| `<日志根目录>/` | SangforVDIClient.install.log | 客户端安装日志 | 文本 | — |
| `<日志根目录>/` | SangforVDIClient.log | 客户端登录相关日志 | 文本 | — |

#### VDI5.9.8 及以上：`~/Library/Logs/sangfor/vdiclient/`

| 目录（完整相对路径） | 日志文件 | 用途 | 读取方式 | 注意 |
| --- | --- | --- | --- | --- |
| `crash/` | RVLSession_<date>-<time>_<user>.wakeups_resource.diag | RVLSession 崩溃日志 | 文本 | 文件名含日期/时间/用户，因环境而异 |
| `crash/` | sdxc_agent_<date>-<time>_<user>.crash | sdxc_agent 崩溃日志 | 文本 | 文件名含日期/时间/用户，因环境而异 |
| `crash/` | sdxc_monitor_<date>-<time>_<user>.crash | sdxc_monitor 崩溃日志 | 文本 | 文件名含日期/时间/用户，因环境而异 |
| `<username>/RVLSession_<resid>_<reshash>_<vdc_ip>/` | audio.log / mix264_clnt.log / rvlclip.log / RVLSession.log / tgs.log | vdc（vdc_ip）的资源会话（RVLSession）日志（audio / hedc 解码渲染 / 剪贴板映射 / 主进程 / tgs 模块） | 文本 | 按资源分目录；内部由 sdxc-link 加载，日志格式与命名沿用旧版；resid/reshash/vdc_ip 因环境而异 |
| `<username>/` | SangforVDIClientInteractor.log | mac 终端上 VDI 客户端交互相关日志 | 文本 | — |
| `<username>/sdxc_client/` | sdxc_client.log | mac 终端上 vdi 客户端（sdxc-client-qt）日志 | 文本 | — |
| `<username>/` | usbmagic_redir.log | usb 重定向管理日志 | 文本 | 由新 usbmagic 模块组写入 |
| `root/` | SangforVDIClient.install.log | mac 终端上 vdi 客户端安装日志 | 文本 | — |
| `root/sdxc_client/NetStatus/<vdc_ip>/<date>/` | （延时数据文件） | 网络状态日志，按连接 vdc 地址与日期分目录 | 文本 | 按 vdc_ip 与日期分目录 |
| `root/sdxc_client/` | sdxc_agent.log | 终端 agent 的日志 | 文本 | — |
| `root/sdxc_client/` | sdxc_cfgtool.log | 终端 cfgtool 的日志 | 文本 | — |
| `root/sdxc_client/` | sdxc_monitor.log | 终端 Agent 守护进程（sdxc_monitor）的日志 | 文本 | — |
| `root/sysinfo/` | arch.txt / cpu.txt / disk.txt / env.txt / gpu.txt / memory.txt / model.txt / network.txt / os.txt / programlist.txt / stack.txt / user.txt | 终端系统（Mac xOS）信息采集 | 文本 | — |
| `root/` | usbmagicd.log | usb 管理进程（usbmagicd）的日志 | 文本 | 由新 usbmagic 模块组写入 |

> 注：VDI5.9.8+ 日志根目录为 `~/Library/Logs/sangfor/vdiclient/`（Clang 编译，按用户分 `<username>/` 与 `root/` 两个子目录）。`sdxc_client/sdxc_client.log` 由 sdxc-client-qt（Qt/QML UI 主进程）写入；`sdxc_client/sdxc_agent.log` / `sdxc_monitor.log` / `sdxc_cfgtool.log` 由对应 sdxc 子进程写入；`RVLSession_<resid>_<reshash>_<vdc_ip>/` 由会话子进程按资源分目录写入（仍保留 RVLSession 命名，但内部由 sdxc-link 加载）；`usbmagicd.log` 由新 usbmagic 模块组写入；`sysinfo/` 为终端系统信息采集；`NetStatus/<vdc_ip>/<date>/` 按连接的 VDC IP 与日期分目录存放网络延时数据；`crash/` 存放进程崩溃采样。
>
> 注：VDI5.9.8 之前为参考目录树，实际资源 id、资源服务器标记、崩溃时间戳因环境而异。日志根目录通常为用户主目录下的 `~/Library/Containers/com.sangfor.vdi.client/Data/Documents/SangforVDIClient/` 或安装目录对应日志目录，请以现场实际路径为准。

## 2. 日志文件清单

### 2.1 VDI5.9.8 之前版本（不含 VDI5.9.8）

| 日志文件 | 所属模块 | 格式 | 说明 |
|---|---|---|---|
| SangforVDIClient.log | SangforVDIClient（客户端主入口） | 时间 [pid:tid] [级别]日志内容 | 客户端登录相关日志，记录会话管理、托盘、用户配置/资源列表/资源策略请求等 |
| SangforVDIClient.install.log | SangforVDIClient（升级模块） | 文本日志 | 客户端升级安装日志 |
| CSAgent.log | CSAgent（VPN代理/认证服务） | 文本日志 | agent 日志，VPN 代理、认证、WebUI 代理、配置下载、证书管理 |
| CSAgentProxy_farben.log | CSAgent（代理进程） | 文本日志 | CSAgent 代理子进程日志 |
| CSMonitor.log | CSMonitor（进程监控守护） | 文本日志 | agent 守护进程日志，监控 CSAgent 运行状态、证书定时检查、包完整性 |
| RSession.log | RSession Service（虚拟桌面会话） | 时间 [pid:tid] [级别]日志内容 | sbc1 远程应用会话日志，位于 `RSessionClient_<资源id>/` 目录 |
| RVLSession.log | RVLSession（会话窗口/会话管理） | 时间 [pid:tid] [级别] 函数名（文件行号） 日志内容 | 远程桌面会话日志，位于 `RVLSession_<资源id>_<服务器标记>/`（虚拟桌面/sbc2）或 `RVLSession_sdx_sbc_<资源id>/`（sbc2 远程应用）目录 |
| tgs.log | libtgs（SPICE/SDX 协议） | 时间 [pid:tid] [级别] 函数名（文件行号） 日志内容 | tgs 协议日志，SPICE 协议客户端通信 |
| rvlclip.log | librvlclip（剪切板数据封装） | 时间 [pid:tid] [级别] 函数名（文件行号） 日志内容 | 剪贴板模块日志，双向剪切板同步 |
| audio.log | libaudio（音频模块） | 文本日志 | 音频模块日志，音频播放/录制、延迟控制 |
| SbcWidgetManager.log | SbcWidgetManager（任务栏集成） | 文本日志 | sbc2 远程应用会话任务栏管理器日志，远程应用窗口/托盘图标管理 |
| crash/SangforVDIClient-*.ips | SangforVDIClient（崩溃采样） | ips 崩溃采样格式 | 客户端进程崩溃采样信息，文件名含进程名与崩溃时间戳 |
| NetStatus/<日期> | RSession Service（网络状态上报） | 文本/数据文件 | 网络延时数据，按日期分目录 |

> 日志格式说明：
> - RSession.log 格式：`[时间] [pid:tid][级别]日志内容`，例如 `[2026-05-18 15:50:04] [79638:51983][E]logon connect succeed`。其中 `E` 为日志级别（表示错误）。
> - RVLSession.log、tgs.log、rvlclip.log 格式：`[时间] [pid:tid][级别] 函数名（文件行号） 日志内容`，例如 `[2026-05-18 15:49:39] [79527:56335][E]DisplayManager::DisplayManager() (89): read monitor config fail!!`。

### 2.2 VDI5.9.8 及以上版本

| 日志文件 | 所属模块 | 格式 | 说明 |
|---|---|---|---|
| sdxc_client.log | sdxc-client-qt（Qt/QML UI 主进程） | vdilog（spdlog 封装）格式 | VDI5.9.8+ VDI 客户端主 UI 日志，记录登录、资源列表、连接管理、主题切换等；位于 `<username>/sdxc_client/sdxc_client.log` |
| sdxc_agent.log | sdxc-agent（终端本地守护进程） | vdilog 格式 | 终端 agent 日志，oatpp HTTP server + USBKey 认证；位于 `root/sdxc_client/sdxc_agent.log` |
| sdxc_monitor.log | sdxc-monitor（进程守护监控） | vdilog 格式 | 终端 Agent 守护进程日志，监控 sdxc-agent / usbmagicd 等子进程存活，定期喂心跳，崩溃后重启；位于 `root/sdxc_client/sdxc_monitor.log` |
| sdxc_cfgtool.log | sdxc-cfgtool（配置工具） | vdilog 格式 | 终端 cfgtool 进程日志；位于 `root/sdxc_client/sdxc_cfgtool.log` |
| SangforVDIClientInteractor.log | SangforVDIClientInteractor（交互模块） | 文本日志 | mac 终端上 VDI 客户端交互相关日志；位于 `<username>/SangforVDIClientInteractor.log` |
| SangforVDIClient.install.log | 安装模块 | 文本日志 | mac 终端上 VDI 客户端安装日志；位于 `root/SangforVDIClient.install.log` |
| RVLSession.log | RVLSession（会话窗口/会话管理，VDI5.9.8+ 仍保留） | 时间 [pid:tid] [级别] 函数名（文件行号） 日志内容 | 远程桌面会话日志，位于 `<username>/RVLSession_<资源id>_<reshash>_<vdc_ip>/` 目录；VDI5.9.8+ 内部由 sdxc-link 加载，但日志格式与命名沿用旧版 |
| tgs.log | libtgs（SPICE/SDX 协议） | 时间 [pid:tid] [级别] 函数名（文件行号） 日志内容 | tgs 协议日志，位于 `RVLSession_<资源id>_<reshash>_<vdc_ip>/` |
| rvlclip.log | librvlclip（剪切板数据封装） | 时间 [pid:tid] [级别] 函数名（文件行号） 日志内容 | 剪贴板模块日志，位于 `RVLSession_<资源id>_<reshash>_<vdc_ip>/` |
| audio.log | libaudio（音频模块） | 文本日志 | 音频模块日志，位于 `RVLSession_<资源id>_<reshash>_<vdc_ip>/`（部分资源有） |
| mix264_clnt.log | libmix264clnt（H.264 解码渲染） | 文本日志 | RVLSession hedc 解码渲染相关日志，位于 `RVLSession_<资源id>_<reshash>_<vdc_ip>/` |
| usbmagic_redir.log | libusbmagic_redir（USB 重定向库） | 文本日志 | VDI5.9.8+ usb 重定向管理日志；位于 `<username>/usbmagic_redir.log`，由新 usbmagic 模块组写入 |
| usbmagicd.log | usbmagicd（USB 映射管理服务） | 文本日志 | VDI5.9.8+ USB 映射管理服务程序日志；位于 `root/usbmagicd.log`，与旧版实现不同 |
| NetStatus/<vdc_ip>/<date> | 网络状态上报 | 文本/数据文件 | 网络延时数据，按连接的 VDC IP 与日期分目录存放；位于 `root/sdxc_client/NetStatus/` |
| crash/RVLSession_*.diag | RVLSession 崩溃 | diag 崩溃采样 | RVLSession 进程崩溃日志（wakeups_resource 等），位于 `crash/` |
| crash/sdxc_agent_*.crash | sdxc-agent 崩溃 | crash 崩溃采样 | sdxc_agent 进程崩溃日志，位于 `crash/` |
| crash/sdxc_monitor_*.crash | sdxc-monitor 崩溃 | crash 崩溃采样 | sdxc_monitor 进程崩溃日志，位于 `crash/` |
| sysinfo/* | 系统信息采集 | 文本文件 | 终端系统（Mac xOS）信息采集，含 arch/cpu/disk/env/gpu/memory/model/network/os/programlist/stack/user.txt 等；位于 `root/sysinfo/` |
| vdiDiagnosisTool.log | vdiDiagnosisTool（诊断工具） | vdilog 格式 | 诊断工具日志，位于 `root/sdxc_client/vdiDiagnosisTool.log`（按需生成） |
| sdxc_update.log | sdxc-update-qt（升级 UI 子进程） | vdilog 格式 | 终端升级日志，位于 `root/sdxc_client/sdxc_update.log`（按需生成） |
| sdxc_uninstall.log | sdxc-uninstall-qt（卸载 UI） | vdilog 格式 | 卸载程序日志，位于 `root/sdxc_client/sdxc_uninstall.log`（按需生成） |

> 日志格式说明（vdilog）：
> - vdilog 是 spdlog 封装，5 进程级 logger：`sdxc_client`(20MB) / `sdxc_agent`(10MB) / `sdxc_monitor`(10MB) / `sdxc_update`(10MB) / `sdxc_cfgtool`(10MB)；库级通过 `USING_VDILOG_MODULE` / `USING_VDILOG_MODULE_TAG` / `USING_VDILOG_MODULE_FORCE_CREATE` 注册。
> - level 0-6（trace/debug/info/warn/error/critical/off），默认 2(info)。
> - prelogin 阶段从 VDC 获取 `enableLogEncrypt` 决定是否加密日志；加密日志需用配套工具解密后才能阅读。
> - 配置管理基于 Protobuf（6 前缀 local./server./user./res./install./module.）。

## 3. 关键日志列表

> **版本选择提醒**：以下 §3.1-§3.12 关键日志分类主要依据 VDI5.9.8 之前版本的 SangforVDIClient/CSAgent/CSMonitor 等模块组织（VDI5.9.6R1 源码核对）。VDI5.9.8+ 版本使用 sdxc-* 系列模块，对应关系：
> - `SangforVDIClient.log` → `sdxc_client.log`（sdxc-client-qt 主 UI）
> - `CSAgent.log` + `CSAgentProxy_farben.log` → `sdxc_agent.log`（sdxc-agent）
> - `CSMonitor.log` → `sdxc_monitor.log`（sdxc-monitor）
> - `SangforVDIClient.install.log` → `SangforVDIClient.install.log`（路径变化到 `root/`，命名沿用）
> - `RVLSession.log` / `tgs.log` / `rvlclip.log` / `audio.log` → 同名，但路径变为 `<username>/RVLSession_<资源id>_<reshash>_<vdc_ip>/`
> - `SbcWidgetManager.log` → 由 sdxc 资源会话子进程管理（部分版本仍保留命名）
> - 旧版无独立 usbmagic 日志 → VDI5.9.8+ 新增 `usbmagic_redir.log`（位于 `<username>/`）+ `usbmagicd.log`（位于 `root/`）
> 
> VDI5.9.8+ 排障时按上述对应关系选择日志文件，关键字与场景分类沿用 §3.1-§3.12 中的描述，但日志文件路径与模块名替换为 sdxc 系列对应项。

按问题类别组织（依据源文档 `### 关键日志文件` 表与功能模块概览）：

### 3.1 客户端登录/会话管理问题
- 日志文件：`SangforVDIClient.log`（客户端主入口日志）
- 关键字：`logon connect`、`session`、`login`、`auth`、`VDC`、`ATrust`、`UDM`
- 用途：排查客户端启动、VDC/ATrust/UDM 三种启动方式、会话连接失败、托盘状态异常

### 3.2 终端 agent / 认证 / VPN 代理问题
- 日志文件：`CSAgent.log`、`CSAgentProxy_farben.log`、`CSMonitor.log`
- 关键字：`auth`、`cert`、`VPN`、`proxy`、`conf download`、`session`、`token`
- 用途：排查 VPN 代理、VDC/ATrust/UDM 多种认证、WebUI 代理、配置下载、SSL 证书导入验证、CSAgent 进程异常重启（CSMonitor 守护）

### 3.3 虚拟桌面会话问题（RVLSession）
- 日志文件：`RVLSession.log`（位于 `RVLSession_<资源id>_<服务器标记>/` 目录）
- 关键字：`logon`、`display`、`monitor`、`session`、`heartbeat`、`network`、`clipboard`、`cursor`、`watermark`
- 用途：排查远程桌面显示窗口、会话生命周期（心跳/状态同步）、网络监控、剪切板映射、光标同步、水印显示、安全提示

### 3.4 sbc1 远程应用会话问题
- 日志文件：`RSession.log`（位于 `RSessionClient_<资源id>/` 目录）
- 关键字：`logon`、`session`、`rapp`、`sbc`
- 用途：排查 sbc1 远程应用会话连接、虚拟桌面查询/开关机、快照管理

### 3.5 sbc2 远程应用会话问题
- 日志文件：`RVLSession.log`、`tgs.log`、`rvlclip.log`、`SbcWidgetManager.log`（均位于 `RVLSession_sdx_sbc_<资源id>/` 目录）
- 关键字：`sbc`、`sdx`、`widget`、`taskbar`、`dock`、`clipboard`
- 用途：排查 sbc2 远程应用会话、任务栏/Dock 集成、窗口标题/图标同步、窗口闪烁提醒、剪切板

### 3.6 显示/协议通道问题（libtgs）
- 日志文件：`tgs.log`
- 关键字：`display`、`spice`、`mjpeg`、`glz`、`h264`、`cursor`、`inputs`、`usbredir`、`smartcard`、`dvc`、`sdx`
- 用途：排查 SPICE 协议通信、显示通道（MJPEG/GLZ/H.264 编码）、输入通道、音频播放/录制通道、USB 重定向、光标通道、剪切板通道、动态虚拟通道、SDX 协议封装、智能卡重定向

### 3.7 剪切板问题
- 日志文件：`rvlclip.log`（剪贴板模块）、`tgs.log`（剪切板通道 ClipdrChannel）
- 关键字：`clipboard`、`clip`、`clipdr`、`rvlclip`
- 用途：排查双向剪切板同步、文本/文件传输、单向/双向策略

### 3.8 音频问题
- 日志文件：`audio.log`（位于 `RVLSession_<资源id>_<服务器标记>/` 目录）、`tgs.log`（音频通道）
- 关键字：`audio`、`playback`、`record`、`latency`、`sample`
- 用途：排查音频播放/录制、采样率/格式、音视频同步延迟

### 3.9 升级/安装问题
- 日志文件：`SangforVDIClient.install.log`
- 关键字：`install`、`upgrade`、`version`、`download`
- 用途：排查客户端升级安装过程

### 3.10 进程崩溃问题
- 日志文件：`crash/SangforVDIClient-<时间戳>.ips`
- 关键字：`crash`、`ips`、`signal`、`backtrace`
- 用途：排查客户端进程崩溃，ips 文件含崩溃采样信息

### 3.11 网络状态问题
- 日志文件：`NetStatus/<日期>`、`RVLSession.log`（网络监控）
- 关键字：`network`、`latency`、`disconnect`、`reconnect`、`netstatus`
- 用途：排查网络连接质量、网络中断/恢复、网络延时数据上报

### 3.12 业务链路关键节点日志（按链路索引）

> 本节按业务链路索引 mac 客户端的关键节点日志，依据 `client-mac-业务流程.md`（21 条链路）整合。**mac 支持全部资源类型**：linux/windows 虚拟机（TGS spice 衍生）、sbc1 远程应用（NGS rdp 衍生）、sbc2 远程应用 + pc 纳管（SDX spice 衍生）；支持 UPM 用户配置漫游（sbc2 / server-windows，xdesk_dvc 通道）。
>
> **模块 TAG**：`SangforVDIClient` / `CSAgent` / `CSAgentProxy` / `CSMonitor` / `RVLSession` / `RSession` / `SbcWidgetManager` / `tgs` / `audio` / `rvlclip` / `mix264` / `vgpu` / `NgsClient` / `SBCSession` / `RedClient` / `InputsChannel` / `DisplayChannel` / `PlaybackChannel` / `RecordChannel` / `UsbRedirChannel` / `ClipVChannel` / `ClipboardMgr` / `WebServer` / `TcmgrdWorker` / `ConfDownloadThread` / `RcManager` / `VDesktopQuery` / `RSessionController` / `SGAXClient` / `SGAX2Client`。
>
> **日志路径**：`/Library/Logs/com.sangfor.SangforVDIClient/`（root：CSAgent.log / CSMonitor.log）；`~/Library/Logs/com.sangfor.SangforVDIClient/`（user：SangforVDIClient.log、logs_<user>/RVLSession.log、RVLSession_<rcid>_<vmid>/、RSessionClient_<path>/、RVLSession_sdx_sbc_<id>/）。
>
> **csp 接口**：`/por/login.csp` / `/por/conf.csp?clientver=` / `/por/rclist.csp?rnd=` / `/por/client_update_msg.csp`。

#### 3.12.1 连接 VDC（CSAgent::TcmgrdWorker + VDIConn）

| 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|------|
| TCP 建立 | （socket_connect 成功） | `[TcmgrdWorker]Get sock name from socket fail,err=%d.` (LOGE) | TcmgrdWorker.cpp |
| vdHandshake | （vdHandshake 返回 true） | `unknow connect type:%d` (LOGW) | VDIConn.cpp，CONNECT_TYPE_TCMGRD/VDICTRL |
| Hello 构造 | `[TcmgrdWorkerProc]hardsn=%s` (LOGD) | `[TcmgrdWorker]make hello info fail.` (LOGE) | TcmgrdWorker.cpp |
| Logon 发送 | （SendLogon 成功） | `[TcmgrdWorker]Send logon req fail.` (LOGE) | TcmgrdWorker.cpp |
| Logon 接收 | `[TcmgrdWorker] [RecvLogonReply] pkgcoun=%u` (LOGI) | `[TcmgrdWorker]recv logon req answer fail.` / `ekam logon req answer fail.` (LOGE) | TcmgrdWorker.cpp |
| 升级包列表 | （pkgcount 解析） | `[TcmgrdWorker]logon req pkg num too large.` (LOGE) | TcmgrdWorker.cpp |
| 心跳发送 | `[TcmgrdWorkerProc]send heart beat success,m_dwSendHeartBeatId=%u m_dwRecvHeartBeatId=%u.` (LOGD) | `[TcmgrdWorkerProc]send request fail,err=%u.` (LOGE) | TcmgrdWorker.cpp |
| 心跳接收 | `[TcmgrdWorkerProc]recv heart beat success.` (LOGD) | `[TcmgrdWorkerProc]ekam heart beat fail.` / `[TcmgrdWorkerProc]Heartbeat timeout exceeded the maximum number of times.` (LOGE) | TcmgrdWorker.cpp |
| 网络状态上报 | `[TcmgrdWorkerProc] allow and send net status` (LOGD) | `[TcmgrdWorkerProc]NetStatusErrData Send Failed` (LOGE) | TcmgrdWorker.cpp |
| 主进程同步 | `[Agent] resume with sessionID(%.4s), port:%d` (LOGI) | - | Agent.cpp，CSAgent 通知主应用端口 |

异常：TCP 连接失败 → 重连队列 / vdHandshake 失败 → 返回 false 断开 socket / Hello 构造失败（hardsn/mac 读取失败）/ 心跳连续丢失（超 MAX_HEARTBEAT_LOSS）/ TCMGRD vs VDICTRL 双 ClientHello 模板 / twfid 填充（前 16 字节 sessionId + 后 16 字节随机）。

#### 3.12.2 升级更新（自研更新器 + Sparkle）

| 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|------|
| 升级包列表 | `[TcmgrdWorker] [RecvLogonReply] pkgcoun=%u` (LOGI) | `[TcmgrdWorker]logon req pkg num too large.` (LOGE) | TcmgrdWorker.cpp |
| 文件传输 | TCCM_FILE_T_INFO / TCCM_FILE_T_CTX | `[TcmgrdWorkerProc]Compression logs fail.` / `Open comp logs file fail,err=%u.` (LOGE) | TcmgrdWorker.cpp |
| 文件大小 | （file stat 成功） | `get file stat failed` / `Get comp logs file size fail` (LOGE) | TcmgrdWorker.cpp |
| 文件大小限制 | （size 在限制内） | `Send file size limit info reply,err=%i.` (LOGE) | TcmgrdWorker.cpp |
| Sparkle 检查 | `SUUpdater: check appcast, url=<url>` | `SUUpdater: check failed, error=<err>` | appcast.xml |
| 下载 | `SUUpdater: download item, size=<n>` | `SUUpdater: download failed` | DMG/PKG |
| 签名校验 | `notarization: ticket valid, signature ok` | `notarization: ticket invalid` | xcrun stapler |
| 安装重启 | `SUUpdater: install and relaunch, version=<v>` | `SUUpdater: install failed` | - |

异常：磁盘空间不足 / notarization ticket 无效（Gatekeeper 阻止）/ Sparkle 下载中断断点续传 / FORCE 策略阻塞登录 / 旧版本 VDC 不支持灰度 / codesign 失败 / Hardened Runtime entitlements 缺失致启动崩溃。

#### 3.12.3 登录认证（VDC / ATrust / UDM + WebServer）

| 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|------|
| 浏览器扩展桥接 | `WebServer: listen port:%u` (LOGI) | `[WebServer] detect useable port failed` / `port %d can not use` / `port %d set reuse failed` (LOGE) | WebServer.mm |
| 端口探测 | （DetectUsablePort 返回非 0） | `[WebServer] detect useable port failed` (LOGE) | WebServer.mm |
| VDC 认证 | `auth responsecookie = %s respnse(%d:%s)` (LOGD) | `invalid param code = %s, authurl = %s` / `auth responsecookie = %s respnse(%d:%s)` (LOGE) | AuthServer.cpp |
| aTrust OAuth | `auth responsecookie = %s respnse(%d:%s)` (LOGD) | `invalid param code = %s, authurl = %s access_key = %s` / `auth status(%d): error(%s) url(%s)` (LOGE) | AuthServer.cpp |
| aTrust clientkey | （GetAtrustInfo 成功） | `[GetAtrustInfo] online_user_clientkey is empty.` (LOGE) | AuthServer.cpp |
| 证书认证 | （PwdAuthViewController certUserList 选中） | - | PwdAuthViewController.m，cert01/02/03 |
| UDM 启动 | `Agent: UDM mode, address=<addr>` | - | UDM 分支 |
| 配置下载 | `[ConfDownloadThread] Get sys config success.` / `[ConfDownloadThread] Get rc config success.` (LOGI) | `[ConfDownloadThread] Get sys config failed` / `[ConfDownloadThread] Get rc config failed` (LOGW) | Agent.cpp |
| 配置路径 | `/por/conf.csp?clientver=` / `/por/rclist.csp?rnd=1234` | `[Agent] get config error %d` (LOGE) | Agent.cpp |
| XML 解析 | `[Agent] xml config path(%s):%s` (LOGD) | - | Agent.cpp |

异常：端口被占用（IsPortUsable 探测失败重试）/ 浏览器插件未安装回退 PwdAuthViewController / token 失效 401 / aTrust clientkey 为空 / UDM 接入 handleUDMInfo/handleUDMVDCInfo/UDMSysConf / 配置下载失败但可登录（资源列表空）/ Hardened Runtime 缺少 com.apple.security.network.client 致 HTTPS 失败。

#### 3.12.4 获取资源列表（ConfDownloadThread + RcManager）

| 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|------|
| 系统配置 | `[ConfDownloadThread] Get sys config success.` (LOGI) | `[ConfDownloadThread] Get sys config failed` (LOGW) | Agent.cpp |
| 资源配置 | `[ConfDownloadThread] Get rc config success.` (LOGI) | `[ConfDownloadThread] Get rc config failed` (LOGW) | Agent.cpp |
| 请求路径 | `/por/conf.csp?clientver=` / `/por/rclist.csp?rnd=1234` | `[Agent] get config error %d` (LOGE) | Agent.cpp |
| XML 解析 | `[Agent] xml config path(%s):%s` (LOGD) | - | Agent.cpp |
| rclist 解析 | （RcManager::InitRcs 成功） | `RcManager has no rclist` (LOGE) | RcManager.cpp |
| 资源过滤 | （rcFilterList 应用） | - | RcManager.cpp |
| 拒绝资源 | - | `[rc] refused resource host = %s` (LOGI) | RcManager.cpp |
| RDP 资源 | - | `rdpRC get resource path failed.` (LOGE) | RcManager.cpp |
| 锁定资源 | （GetFLockData 返回） | - | RcManager.cpp |
| 关机资源 | （GetSdRcData 返回） | - | RcManager.cpp |
| 版本配置 | - | `load version config failed:%s` / `read version conf file err` (LOGE) | Agent.cpp，VERSION_CONF_PATH |

异常：TWFID 失效 401/403 重登 / rclist 节点缺失 / 资源列表为空 / 资源信息过期定时刷新 / version 配置文件缺失。

#### 3.12.5 访问 linux 虚拟机资源（VDesktopQuery + RVLSession + libtgs::RedClient）

| 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|------|
| VM 状态查询 | `queryVDesktop ok, res_state: %d, res_error: %d` (LOG_INFO) | `query vdesktop state finish, but json parse error` (LOG_ERROR) | VDesktopQuery |
| VM 关机 | `vm state is shutdown, reconnect exit` (LOG_INFO) | - | 触发开机 |
| 启动 RVLSession | `start RVLSession rcid:%s,vmid:%s` (LOGI) | - | RSessionController.cpp |
| 目录拷贝 | （RequestCopySessionDir 成功） | `EC start RVLSession: RequestCopySessionDir failed` / `EC start RVLSession: CSAgentService not available` (LOGE) | Common.mm |
| 启动脚本 | （ValidateAndGenerateScript 成功） | `EC start RVLSession: failed to generate start script` (LOGE) | Common.mm |
| 执行命令 | `Execute: %s` (LOGI) | `EC start RVLSession = %s/%s failed.` (LOGE) | Common.mm |
| SPICE 握手 | `connected` (DBG) | `server minor version incompatible for destination authentication` (LOG_INFO) | red_client.cpp |
| Ticket 认证 | （send_spice_ticket 成功） | `Could not send_spice_ticket.` (THROW) / `Could not send_spice_enc_mechanism.` | red_channel.cpp |
| DisplayChannel | `DisplayChannel::on_connect` | - | display_channel.cpp |
| InputsChannel | `InputsChannel::on_connect` | - | inputs_channel.cpp |
| CursorChannel | `CursorChannel::on_connect` | - | cursor_channel.cpp |
| UsbRedirChannel | `on usb channel connect` (LOG_DEBUG) | `channel %d connected, but host is not ready! init redirhost failed!!!` (LOG_WARN) | usbredir_channel.cpp |

异常：VM 关机触发开机超时 / CSAgentService 不可用 / 目录拷贝失败（root 权限不足或磁盘满）/ 启动脚本生成失败 / SPICE 协议版本不匹配 / Ticket 认证失败 / VM IP 不可达（重试或走 VDC 代理）/ EscapeQuotesForShell 防 shell 注入。

#### 3.12.6 访问 windows 虚拟机资源（RVLSession + VDAgent + UPM）

| 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|------|
| VM 状态查询 | `queryVDesktop ok, res_state: %d` (LOG_INFO) | `query vdesktop state finish, but json parse error` (LOG_ERROR) | VDesktopQuery |
| 启动 RVLSession | `start RVLSession rcid:%s,vmid:%s` (LOGI) | `EC start RVLSession = %s/%s failed.` (LOGE) | RSessionController.cpp、Common.mm |
| SPICE 握手 | `connected` (DBG) | `server minor version incompatible` (LOG_INFO) | red_client.cpp |
| VDAgent 连接 | `VDAgent: agent connected, version=<v>` | `VDAgent: agent connect failed` | server-windows vdagent |
| UPM 触发 | `agentd: upm trigger, user=<user>` | `agentd: upm trigger failed` | server-windows agentd |
| UPM 下载 | `userd: upm fs op, op=download, path=<path>` | `userd: upm fs op failed` | vdc userd |
| UPM 注入 | `agentd: profile injected, user=<user>, dir=<dir>` | `agentd: profile inject failed` | server-windows |

异常：VDAgent 未启动 / UPM 文件服务器不可用本地临时 profile / UPM profile 过大分块传输 / UPM 文件冲突策略合并 / UPM 登出回写超时异步 / 跨 vdc 漫游 UDM / server-windows UPM 失败降级本地 profile / 显示器配置不匹配回退默认分辨率。

#### 3.12.7 访问 sbc1 远程应用资源（RSessionClient + NGS + FreeRDP）

| 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|------|
| 启动 RSessionClient | `start session path:%s` (LOGI) | `EC start app: RequestCopySessionDir failed` / `EC start app: CSAgentService not available` (LOGE) | Common.mm |
| 启动脚本 | （ValidateAndGenerateScript 成功） | `EC start app: failed to generate start script` (LOGE) | Common.mm |
| 执行命令 | `Execute: %s` (LOGI) | `EC start app = %s/%s failed.` (LOGE) | Common.mm |
| SessionSocket | （RSessionClientSocket::Connect 成功） | `RSessionClientSocket mSendBuff Put data error` / `RSessionClientSocket mSendBuff resize to size:%d failed.` (LOGE) | RSessionClientSocket.cpp |
| ClientHello | `RSessionClientSocket mSendBuff is full resize to:%d.` (LOGI) | - | RSessionClientSocket.cpp |
| RDP 握手 | `NgsClient: rdp connect success, proto=RDP` | `NgsClient: rdp connect failed, code=<n>` | X.224/MCS |
| NLA 认证 | `NgsClient: nla auth success, user=<user>` | `NgsClient: nla auth failed, code=<n>` | CredSSP |
| clip 通道 | `ClipVChannel: channel created` | `ClipVChannel: channel failed` | Channels/Clip |
| logon 通道 | `LogonVChannel: channel created` | `LogonVChannel: channel failed` | Channels/Logon |
| shell 通道 | `ShellVChannel: channel created` | `ShellVChannel: channel failed` | Channels/Shell |
| 应用拉起 | `SfRemoteAppAgent: launch app, name=<name>, pid=<pid>` | `SfRemoteAppAgent: launch failed, code=<n>` | server-sbc |

异常：NLA 失败降级标准 RDP / sbc1 服务器繁忙 / 应用启动失败错误码 / EC_RSESSION_DOMAIN_SOCK_FILE 缺失 / 发送缓冲区满动态扩容 / 网络抖动 NGS AutoReconnect。

#### 3.12.8 访问 sbc2 远程应用资源（RVLSession + SDX + xdesk_dvc UPM）

| 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|------|
| SDX 模式识别 | `remote app use sdx, start RVLSession` (LOGI) | - | RSessionController.cpp，SRAP_SERVER_VERSION_SDX=4 |
| 启动 RVLSession | `start RVLSession rcid:%s,vmid:%s` (LOGI) | `EC start RVLSession = %s/%s failed.` (LOGE) | RSessionController.cpp、Common.mm |
| SDX 握手 | `SBCSession: sdx link ok` | `SBCSession: sdx link failed` | - |
| 通道创建 | `SBCSession: channel created, name=<name>` | `SBCSession: channel create failed` | 含 upm 通道 |
| xshell_start_rapp | （xshell_send_start_rapp 成功） | - | xshell_dvc.cpp |
| UPM 进度 | `XDESK_CLIENT_REPORT_UPM_PROGRESS` | - | xdesk_dvc.h |
| UPM 状态 | `XDESK_CLIENT_REPORT_UPM_STATUS` | - | xdesk_dvc.h |
| UPM 上传 | `UPM: upload profile, size=<n>` | `UPM: upload failed, code=<n>` | 首次登录 |
| UPM 下载 | `UPM: download profile, size=<n>` | `UPM: download failed, code=<n>` | 后续登录 |
| RDS 会话 | `sdxhost: rds session created, id=<id>` | `sdxhost: rds session failed` | server-sdx |
| 应用拉起 | `sdxhost: launch app, name=<name>, pid=<pid>` | `sdxhost: launch failed` | server-sdx |
| SbcTaskbar | `SbcWidgetManager: create taskbar icon, app=<name>` | - | SbcWidgetManager.log |
| SDX tray 通知 | （CMSG_SDX_TRAY_NOTIFY） | - | dvc_rvlxshell_proto.h |

异常：UPM 首次登录超时异步不阻塞 / UPM 文件冲突合并策略 / sdxhost 不可达重试或 VDC 代理 / RDS 会话创建失败降级本地 / SbcTaskbar 父进程退出 / 同一 server 应用复用会话（无 vmid，传 server_id）。

#### 3.12.9 访问 pc 纳管资源（RVLSession + SDX proto_type=0，无 UPM）

| 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|------|
| gRPC 请求 | `grpc request, pcId=<id>` | `grpc failed, code=<n>` | WorkstationAgentService 8871 |
| 连接信息 | `get connect info, ip=<ip>, port=8800` | `get connect info failed` | xagent 返回 |
| 拉起 RVLSession | `start RVLSession rcid:%s,vmid:%s` (LOGI) | `EC start RVLSession = %s/%s failed.` (LOGE) | RSessionController.cpp |
| TCP/SDT | `sdx-net: tcp connect success` | `sdx-net: tcp connect failed, errno=<n>` | - |
| SDX 握手 | `sdx link ok, proto_type=0` | `sdx link failed` | - |
| 通道创建 | `channel created, name=<name>` | `channel create failed` | 无 upm 通道 |
| WinUserInfo | `sdxhost: get WinUserInfo, user=<user>` | `sdxhost: get WinUserInfo failed` | server-pc |

异常：pc 离线（xagent not_online）/ pc 无本地登录用户 / sdxhost 不可达 / **不启用 UPM**（无 sfupm 进程，无 XDESK_CLIENT_REPORT_UPM_PROGRESS）/ 跨网段走 vdc proxy。

#### 3.12.10 虚拟机 VDC 代理（spice 走 vdc proxy）

| 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|------|
| 直连失败 | `RedClient: direct connect failed, switch to proxy` | - | 触发代理 |
| 代理连接 | `RedClient: proxy connect success, ip=<ip>, port=<port>` | `RedClient: proxy connect failed, errno=<n>` | - |
| 流量转发 | `RedClient: proxy tunnel established` | `RedClient: proxy tunnel failed` | - |
| 协议握手 | `RedClient: spice link ok via proxy` | `RedClient: spice link failed via proxy` | - |

异常：proxy 不可达 / proxy 超时（重试 3 次）/ 多 proxy 负载均衡 / Hardened Runtime 网络限制。

#### 3.12.11 sbc1/sbc2/pc 纳管 VDC 代理

| 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|------|
| sbc1 切换 | `NgsClient: direct connect failed, switch to proxy` | - | - |
| sbc1 连接 | `NgsClient: proxy connect success` | `NgsClient: proxy connect failed` | RDP proxy |
| sbc2 切换 | `SBCSession: direct connect failed, switch to proxy` | - | - |
| sbc2 连接 | `SBCSession: proxy connect success` | `SBCSession: proxy connect failed` | sdx proxy |
| pc 切换 | `SBCSession: direct connect failed, switch to proxy (pc)` | - | - |
| pc 连接 | `SBCSession: proxy connect success (pc)` | `SBCSession: proxy connect failed (pc)` | - |

异常：proxy 端口被占用动态分配 / proxy 流量过大 vdc 限流 / proxy 中断断线重连 / Hardened Runtime 网络限制。

#### 3.12.12 会话连接 / 重连（sdx-net / spice migrations / RDP AutoReconnect）

| 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|------|
| 断线探测 | `sdx-net: connection lost, errno=<n>` | - | 心跳超时 |
| 重连发起 | `sdx-net: reconnect start, sid=<sid>` | - | - |
| SDT 重连 | `sdx-net: sdt reconnect success` | `sdx-net: sdt reconnect failed, code=<n>` | SDX 通道 |
| spice migrations | `Migrate: connected` (DBG) | `Migrate: migrate failed` | red_client.cpp，TGS 通道 |
| RDP 重连 | `NgsClient: auto reconnect success` | `NgsClient: auto reconnect failed` | NGS 通道 |
| 通道恢复 | `SBCSession: channels restored, count=<n>` | `SBCSession: channels restore failed` | - |
| 显示恢复 | `RVLSession: display restored` | `RVLSession: display restore failed` | - |
| 开始退出 | `RVLSession exit begin` (SFLOGI) | - | AppDelegate.m |
| 超时退出 | - | `tgs stop timeout, direct exit RVLSession` (SFLOGE) | AppDelegate.m |
| 退出完成 | `RVLSession exit end!` (SFLOGI) | - | AppDelegate.m |

异常：重连超时（30s 内未恢复）/ 重连次数超限（3 次失败中止）/ 会话已过期 / 跨 vdc 迁移（spice migrations）/ tgs_stop 超时直接退出 / Migrate::connect_one 逐通道迁移。

#### 3.12.13 显示链路（2D/3D SGAX/3D SGAX2/sbc1/sbc2 — OpenGL + libvgpu）

| 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|------|
| DisplayChannel 连接 | `DisplayChannel::on_connect` | - | display_channel.cpp |
| CreatePrimarySurface | `execurte CreatePrimarySurfaceEvent, _channel:%u, ...` (LOG_INFO) | - | display_channel.cpp |
| mix264 接收 | `mix264_recv_frag` (LOG_INFO) | - | display_channel.cpp |
| MMR 播放中 resize | `mmr player is running, resize screen is not permitted. (%dx%d)->(%dx%d)` (LOG_INFO) | - | display_channel.cpp |
| 流解码耗时 | `current timestamp(%lld ms) between last (%lld ms) queue(%d), decode current frame cost (%lld ms)` (LOG_INFO) | - | display_channel.cpp |
| OpenGL 上下文 | `prepareOpenGL` / `createOpenGLBuffer` | `OpenGL not supported` | NgsView.m |
| OpenGL 渲染 | `glViewport(0, 0, viewWidth * retinaValue, viewHeight * retinaValue)` | - | NgsView.m |
| 3D SGAX 通道 | `SGAXClient: connect 8888, ip=<ip>, port=8888` | `SGAXClient: connect failed` | 8888 端口 |
| 3D SGAX 流 | `SGAXClient: stream recv, size=<n>` | `SGAXClient: stream recv failed` | - |
| 3D SGAX 渲染 | `SGAXClient: render 3D frame, fps=<n>` | `SGAXClient: render failed` | libvgpu VideoToolbox |
| 3D SGAX2 双流 | `SGAX2Client: dual stream established` | `SGAX2Client: dual stream failed` | H264DualStream |
| 3D SGAX2 主流 | `SGAX2Client: main stream fps=<n>` | `SGAX2Client: main stream failed` | H.264 |
| 3D SGAX2 辅流 | `SGAX2Client: aux stream fps=<n>` | `SGAX2Client: aux stream failed` | 低分辨率 |
| sbc1 gfx | `NgsClient: gfx channel created` | `NgsClient: gfx channel failed` | RemoteFX |
| sbc1 解码 | `NgsClient: decode frame, type=<rfx>` | `NgsClient: decode failed` | - |
| sbc2 display | `SBCSession: display channel created` | `SBCSession: display channel failed` | - |
| sbc2 mix264 | `SBCSession: decode frame, type=<h264>` | `SBCSession: decode failed` | - |
| pc 纳管 display | `SBCSession: display channel created (pc)` | `SBCSession: display channel failed (pc)` | - |
| pc 纳管 mix264 | `SBCSession: decode frame (pc), type=<h264>` | `SBCSession: decode failed (pc)` | - |

异常：解码失败丢帧 / 3D SGAX 不可用降级 2D / 3D SGAX2 主流失败切辅流 / sbc1 RemoteFX 不可用降级 NSCodec/RDP 8 bitmap / 带宽不足 mix264 降码率 / OpenGL 不支持降级软解 / MMR 播放中禁止 resize / VideoToolbox 不可用降级软解 / retina HiDPI 缩放。

#### 3.12.14 键盘输入（RVLSession::SfView / RSessionClient::NgsKeyBoard → InputsChannel）

| 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|------|
| 修饰键接收 | `receive SPICE_MSG_INPUTS_KEY_MODIFIERS msg, modifiers: %u, init->modifiers:%u` (LOG_DEBUG) | - | inputs_channel.cpp |
| 修饰键发送 | `send_modifiers_to_server _modifiers %d!` (LOG_DEBUG) | - | inputs_channel.cpp |
| 焦点进入 | `on_focus_in send SPICE_MSGC_INPUTS_KEY_MODIFIERS: %u` (LOG_INFO) | - | inputs_channel.cpp |
| on_key_down | （构造 SPICE_MSGC_INPUTS_KEY_DOWN） | `no make code for %d` (LOG_WARN) | inputs_channel.cpp |
| on_key_up | （构造 SPICE_MSGC_INPUTS_KEY_UP） | `no break code for %d` (LOG_WARN) | inputs_channel.cpp |
| 中文输入法 | （IME composition 通过 spice 主通道字符串消息发送） | - | macOS IME |
| 大写锁定 | （caps lock state 同步） | - | modifiers 标志位 |
| 快捷键拦截 | （hotkey intercepted） | - | 如 Cmd+Q 拦截 |

异常：无 make/break code 键码映射缺失 / 焦点丢失重同步修饰键 / 中文输入法异步经主通道 / macOS 键盘布局差异 / Cmd 键映射 SPICE_MODIFIER_LCTRL / Cmd+Q/Cmd+W 系统热键拦截。

#### 3.12.15 鼠标输入（RVLSession::SfView / NgsView → InputsChannel + MouseEventListener）

| 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|------|
| 绝对坐标 | `on_mouse_position(x, y, buttons_state, display_id)` | - | inputs_channel.cpp |
| 相对坐标 | `on_mouse_motion(dx, dy, buttons_state)` | - | inputs_channel.cpp |
| 按下 | `on_mouse_down(button, buttons_state)` | - | inputs_channel.cpp |
| 抬起 | `on_mouse_up(button, buttons_state)` | - | inputs_channel.cpp |
| 坐标映射 | （display 分辨率映射） | - | retinaValue 缩放 |
| 滚轮 | （scrollWheel delta 转换） | - | macOS scrollWheel |
| CAD 拦截 | （Cmd+Option+Esc 拦截） | - | macOS 强制退出 |
| 全局监听 | `MouseEventListener: global mouse event` | - | MouseEventListener.app |

异常：坐标越界 clamp / 通道阻塞事件合并 / 多显示器按 ID 映射（DisplayManager MAX_DISPLAYCHANNELS=2）/ 鼠标延迟动态调整频率 / retina 倍率缩放 / 触摸板手势转换 / MouseEventListener 需辅助功能权限。

#### 3.12.16 音频播放（libtgs::PlaybackChannel / RSessionClient sound → libaudio CoreAudio AudioQueue）

| 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|------|
| 通道建立 | `PlaybackChannel::on_connect` | - | playback_channel.cpp |
| 能力协商 | `playback client caps, raw_448:1, compress:1, celt051:%d, opus:%d, algo:%d, quality:%d` (LOG_INFO) | - | playback_channel.cpp |
| 接收数据 | `recv pcm, size=<n>, fmt=<fmt>` | `recv pcm failed` | - |
| 解码 | `decode audio, codec=<codec>, samples=<n>` | `decode failed` | Opus/CELT |
| CoreAudio 启动 | `AudioQueueNewOutput success` | `AudioQueueNewOutput failed, err=<n>` | libaudio |
| CoreAudio 渲染 | `AudioQueueStart success` | `AudioQueueStart failed, err=<n>` | libaudio |
| 设备切换 | `audio device switch, dev=<dev>` | - | 默认设备变更 |
| sbc1 sound | `NgsClient: sound channel created` | `NgsClient: sound channel failed` | RDP sound |
| sbc2 sound | `SBCSession: sound channel created` | `SBCSession: sound channel failed` | - |

异常：CoreAudio 不可用 / 延迟过高动态调整缓冲区 / 采样率不匹配重采样 / 声道丢失降级 / 音频卡顿增大缓冲 / Opus 不支持降级 CELT/PCM / 静音检测 START_AUTIO_OPT_TS/STOP_AUTIO_OPT_TS 节省带宽。

#### 3.12.17 音频录音（libaudio::Recorder CoreAudio AudioQueue Input → record/audin 通道）

| 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|------|
| 设备监听 | `addAudioDeviceListener` (SFLOGI) | - | Recorder.m |
| 设备移除 | `removeAudioDeviceListener` (SFLOGI) | - | Recorder.m |
| 设备打开 | `start record success, remove audio device listener` (SFLOGI) | `start record failed. err: %d` (SFLOGE) | Recorder.m |
| 采集 | `reportRecordData withLen:<n>` | `recorder is dealloc` / `invalid recorder object` (SFLOGE) | Recorder.m |
| 设备变更 | `handleAudioDeviceChange` | - | Recorder.m |
| 编码 | `encode audio, codec=<codec>` | `encode failed` | Opus/CELT |
| 通道发送 | `send record data, size=<n>` | `send record failed` | - |
| server 接收 | `VDAgent: record data recv, size=<n>` | `VDAgent: record data recv failed` | server 端 |
| sbc1 audin | `NgsClient: audin channel created` | `NgsClient: audin channel failed` | - |
| sbc2 audin | `SBCSession: audin channel created` | `SBCSession: audin channel failed` | - |

异常：无麦克风权限（macOS 隐私权限拒绝）/ 设备被占用 / 设备变更动态响应 / 回声消除 AEC 预过滤 / 编码失败降级 PCM / server 端无虚拟设备丢弃 / recorder dealloc 停止采集。

#### 3.12.18 USB 映射（UsbRedirectorManager + libusb + usbredirhost）

| 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|------|
| 设备插入 | `on_device_hotplug_arrive, bus=<bus>, addr=<addr>, vid=<vid>, pid=<pid>` (LOG_INFO) | - | usb_redirector_manager.cpp |
| 设备描述符 | （libusb_get_device_descriptor 成功） | `libusb_get_device_descriptor failed` | usb_redirector_manager.cpp |
| 策略过滤 | `is_filter: device allowed, vid=<vid>, pid=<pid>` | `is_filter: device denied` | usb_redirector_manager.cpp |
| 摄像头黑名单 | `in_camera_black_list: device blocked` | - | usb_redirector_manager.cpp |
| 通道建立 | `on usb channel connect` (LOG_DEBUG) | `channel %d connected, but host is not ready! init redirhost failed!!!` (LOG_WARN) | usbredir_channel.cpp |
| 描述符发送 | `send usb descriptor, vid=<v>, pid=<p>` | `send descriptor failed` | - |
| 数据传输 | `usb data, size=<n>, dir=<in/out>` | `usb data failed` | - |
| server 识别 | `VDAgent: usb device attached, vid=<v>, pid=<p>` | `VDAgent: usb attach failed` | server 端 |
| 设备拔出 | `on_device_hotplug_left, bus=<bus>, addr=<addr>` (LOG_INFO) | - | usb_redirector_manager.cpp |
| 通道断开 | `usb channel %u:%u is disconnect, _redirect_state %d` (LOG_INFO) | - | usbredir_channel.cpp |

异常：设备被本地占用先卸载 / 策略拒绝 / 摄像头黑名单 / 带宽超限降速或拒绝 / USB 3.0 高速通道 / 加密狗透传 / server 端驱动缺失 / libusb 权限 / redirhost 未就绪等待设备插入。

#### 3.12.19 虚拟打印（RDP/SDX printer → CUPS / PDFKit）

| 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|------|
| 枚举打印机 | `enum printers, count=<n>` | - | CUPS API |
| 通道建立 | `NgsClient: printer channel created` | `NgsClient: printer channel failed` | RDP printer |
| server 创建 | `SfRemoteAppAgent: virtual printer created, name=<name>` | `SfRemoteAppAgent: virtual printer failed` | server-sbc |
| 任务发送 | `NgsClient: print job, doc=<name>, size=<n>` | `NgsClient: print job failed` | - |
| 客户端渲染 | `CSClient: render print job, printer=<name>, pages=<n>` | `CSClient: render failed` | CUPS / PDFKit |
| sbc2 打印 | `SBCSession: printer channel created` | `SBCSession: printer channel failed` | - |

异常：本地无打印机 / 驱动不匹配用通用驱动 / 打印任务过大分页 / server 端虚拟打印失败降级文件打印（PDF）/ CUPS 服务未启动。

#### 3.12.20 剪贴板拷贝（NSPasteboard + SfClipMgr/librvlclip + ClipboardMgr）

| 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|------|
| 通道建立 | `RVLSession: clip channel created` | `RVLSession: clip channel failed` | - |
| 本地变化 | `clip changed, fmt=<fmt>, size=<n>` | - | NSPasteboard changeCount |
| 策略过滤 | `clip policy allow, fmt=<fmt>` | `clip policy deny, fmt=<fmt>` | clip_in_switch / clip_out_switch |
| 文本读取 | `stringForType:NSPasteboardTypeString` | - | ClipboardMgr.m |
| 文本发送 | `send clip, fmt=<fmt>, size=<n>` | `send clip failed` | - |
| server 接收 | `VDAgent: clip recv, fmt=<fmt>` | `VDAgent: clip recv failed` | server 端 |
| 反向同步 | `recv clip from server, fmt=<fmt>, size=<n>` | - | server → client |
| 文本写入 | `setString:text forType:NSPasteboardTypeString` | - | ClipboardMgr.m |
| 图片读取 | `readObjectsForClasses:@[NSImage.class]` | - | ClipboardMgr.m |
| 图片转换 | `NSBitmapImageRep imageRepWithData:[clipImage TIFFRepresentation]` | `save clip image error, image init failed!` (CLIP_MGR_LOG) | ClipboardMgr.m |
| server 数据空 | - | `servert clip data is null or len is zero, formatid:%d` (CLIP_MGR_LOG) | ClipboardMgr.m |
| 配置项 | `kSettingKeyClipOut` / `kSettingKeyClipIn` | - | NgsSettings.h |

异常：策略禁止（clip_in_switch / clip_out_switch）/ 大文件分块传输 / 格式不支持降级纯文本 / 跨平台格式转换 CF_UNICODETEXT ↔ UTF-8 / CF_DIB ↔ NSBitmapImageRep / server 端无 agent / 加密剪贴板 / 图片初始化失败跳过 / server 数据为空跳过。

#### 3.12.21 磁盘映射（RDP drv / SDX drv / spice webdav）

| 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|------|
| 启用 | `CSClient: drv map enabled, disks=<n>` | - | - |
| 通道建立 | `NgsClient: drv channel created` | `NgsClient: drv channel failed` | RDP drv |
| 发送磁盘信息 | `NgsClient: send drv, name=<name>, size=<n>` | `NgsClient: send drv failed` | - |
| server 挂载 | `VDAgent: drv mounted, name=<name>` | `VDAgent: drv mount failed` | server 端 |
| 文件读写 | `NgsClient: drv io, op=<read/write>, path=<path>, size=<n>` | `NgsClient: drv io failed` | - |
| sbc2 磁盘 | `SBCSession: drv channel created` | `SBCSession: drv channel failed` | - |
| 虚拟机 webdav | `VDAgent: webdav mounted, url=<url>` | `VDAgent: webdav mount failed` | spice 共享 |

异常：磁盘只读策略强制 / 磁盘加密 / 共享目录权限 / 大文件分块 / server 端无驱动（spice 走 webdav，RDP 走 drv）/ 磁盘被本地占用 / macOS 磁盘访问隐私权限 / APFS 加密卷需解锁。

#### 3.12.22 常见问题 → 目标日志快速定位表

| 现象 | 重点模块 / TAG | 关键日志关键字 | 目标 csp / 端点 |
|------|---------------|--------------|---------------|
| VDC 连接失败 | TcmgrdWorker / VDIConn | `Get sock name from socket fail` / `unknow connect type` / `make hello info fail` / `Send logon req fail` | tcmgrd 443 |
| 心跳超时断连 | TcmgrdWorkerProc | `ekam heart beat fail` / `Heartbeat timeout exceeded the maximum number of times` | - |
| 升级包下载失败 | TcmgrdWorker / SUUpdater | `logon req pkg num too large` / `Compression logs fail` / `SUUpdater: check failed` / `SUUpdater: download failed` | `/por/client_update_msg.csp` + appcast.xml |
| notarization 失败 | SUUpdater | `notarization: ticket invalid` | xcrun stapler |
| 浏览器扩展桥接失败 | WebServer | `detect useable port failed` / `port %d can not use` / `port %d set reuse failed` | 本地 HTTPS WebServer |
| VDC 认证失败 | AuthServer | `invalid param code = %s, authurl = %s` / `auth responsecookie` (LOGE) | `/por/login.csp` |
| aTrust 失败 | AuthServer / GetAtrustInfo | `auth status(%d): error(%s) url(%s)` / `online_user_clientkey is empty` | aTrustSDK OAuth2.0 |
| 配置下载失败 | ConfDownloadThread | `Get sys config failed` / `Get rc config failed` | `/por/conf.csp` / `/por/rclist.csp` |
| 版本配置缺失 | Agent | `load version config failed` / `read version conf file err` | VERSION_CONF_PATH |
| 资源列表为空 | RcManager | `RcManager has no rclist` / `rdpRC get resource path failed` | - |
| linux VM 启动失败 | RSessionController / Common / red_client | `RequestCopySessionDir failed` / `CSAgentService not available` / `failed to generate start script` / `EC start RVLSession = %s/%s failed` | VDesktopQuery CM_QUERY_RES |
| SPICE 握手失败 | red_client | `server minor version incompatible for destination authentication` | spice port |
| SPICE Ticket 失败 | red_channel | `Could not send_spice_ticket.` / `Could not send_spice_enc_mechanism.` | - |
| sbc1 启动失败 | Common / RSessionClientSocket | `RequestCopySessionDir failed` / `CSAgentService not available` / `failed to generate start script` / `mSendBuff Put data error` | NGS 协议 |
| sbc1 RDP 握手失败 | NgsClient | `rdp connect failed` / `nla auth failed` | X.224/MCS/CredSSP |
| sbc1 通道失败 | ClipVChannel / LogonVChannel / ShellVChannel | `ClipVChannel: channel failed` / `LogonVChannel: channel failed` / `ShellVChannel: channel failed` | NGS Channels |
| sbc1 应用拉起失败 | SfRemoteAppAgent | `SfRemoteAppAgent: launch failed, code=<n>` | server-sbc |
| sbc2 SDX 握手失败 | SBCSession | `sdx link failed` / `channel create failed` | SDX port 8800+ |
| sbc2 UPM 上传/下载失败 | UPM / xdesk_dvc | `UPM: upload failed` / `UPM: download failed` | XDESK_CLIENT_REPORT_UPM_PROGRESS/STATUS |
| sbc2 RDS 会话失败 | sdxhost | `sdxhost: rds session failed` | server-sdx |
| pc 纳管 gRPC 失败 | WorkstationAgentService | `grpc failed, code=<n>` / `get connect info failed` | vdc gRPC 8871 |
| pc 离线 / 无本地用户 | sdxhost | `sdxhost: get WinUserInfo failed` | - |
| 虚拟机 VDC 代理失败 | RedClient | `direct connect failed, switch to proxy` / `proxy connect failed` / `spice link failed via proxy` | vdc proxy 8888 |
| sbc1/sbc2/pc VDC 代理失败 | NgsClient / SBCSession | `direct connect failed, switch to proxy` / `proxy connect failed` | vdc proxy port |
| 会话重连失败 | sdx-net / Migrate / NgsClient | `sdt reconnect failed` / `Migrate: migrate failed` / `auto reconnect failed` | - |
| tgs_stop 超时退出 | AppDelegate | `tgs stop timeout, direct exit RVLSession` | - |
| 2D 显示花屏 / 解码失败 | DisplayChannel / mix264 / NgsView | `OpenGL not supported` / `mix264_recv_frag` / `current timestamp(...) decode current frame cost` | spice display / NgsView |
| MMR 播放中 resize | DisplayChannel | `mmr player is running, resize screen is not permitted` | - |
| 3D SGAX 不可用 | SGAXClient | `SGAXClient: connect failed` / `stream recv failed` / `render failed` | 8888 端口 |
| 3D SGAX2 双流失败 | SGAX2Client | `dual stream failed` / `main stream failed` / `aux stream failed` | H264DualStream |
| sbc1 RemoteFX 失败 | NgsClient | `gfx channel failed` / `decode failed` | RDP gfx |
| sbc2/pc 显示失败 | SBCSession | `display channel failed` / `decode failed` | SDX display |
| 键盘事件丢失 | InputsChannel | `no make code for %d` / `no break code for %d` | inputs_channel |
| 鼠标 / 全局监听异常 | InputsChannel / MouseEventListener | `on_mouse_position` / `MouseEventListener: global mouse event` | - |
| 音频播放无声 | PlaybackChannel / NgsClient / SBCSession | `recv pcm failed` / `decode failed` / `AudioQueueNewOutput failed` / `AudioQueueStart failed` | playback / sound |
| 音频录音失败 | Recorder / NgsClient / SBCSession | `start record failed. err: %d` / `recorder is dealloc` / `invalid recorder object` / `audin channel failed` | record / audin |
| USB 重定向失败 | UsbRedirectorManager / UsbRedirChannel | `libusb_get_device_descriptor failed` / `is_filter: device denied` / `in_camera_black_list` / `init redirhost failed` | usbredir / drv |
| 虚拟打印失败 | NgsClient / SBCSession / SfRemoteAppAgent | `printer channel failed` / `virtual printer failed` / `print job failed` / `render failed` | RDP/SDX printer |
| 剪贴板同步失败 | RVLSession / ClipboardMgr / ClipVChannel | `clip channel failed` / `send clip failed` / `clip policy deny` / `save clip image error, image init failed!` / `servert clip data is null or len is zero` | clip / rvlclip |
| 磁盘映射失败 | NgsClient / SBCSession / VDAgent | `drv channel failed` / `send drv failed` / `drv mount failed` / `drv io failed` / `webdav mount failed` | RDP drv / SDX drv / spice webdav |

## 4. 错误日志白名单

| 错误关键字/错误码 | 出现日志 | 原因说明 | 是否可忽略 |
|---|---|---|---|
| `read monitor config fail` | RVLSession.log | DisplayManager 初始化时读取显示器配置失败，常见于启动初期或多显示器切换瞬间，后续通常会重试或采用默认配置 | 是 |
| `[E]` 级别 `clipboard` 相关告警 | rvlclip.log / tgs.log | 剪切板在无操作或单向策略限制下产生的非致命告警，不影响主流程 | 是 |
| `NetworkStatus` 短暂中断告警 | RVLSession.log / NetStatus/* | 网络短瞬抖动导致的中断检测告警，若随后恢复且会话未断开，可忽略 | 是 |
| `audio latency` 调整告警 | audio.log | 音频延迟控制模块在动态调整缓冲时的告警，属于正常调节过程 | 是 |
| `SbcWidgetManager` 窗口图标刷新告警 | SbcWidgetManager.log | 远程应用窗口/托盘图标在频繁切换时的刷新告警，不影响远程应用功能 | 是 |
| `already exist a rvlsession` | CSAgentService 日志（`CSAgentService.mm`） | 已存在会话进程，新实例不再创建 | 是 |
| `recover snapshot timeout` / `get vm state timeout` | RVLSession 日志（`SessionService.mm`） | 快照恢复/取虚拟机状态超时；重试或换时段可恢复 | 视场景 |
| `heartbeat timeout` / `client heartbeat timeout ,close it` | CSAgent 日志（`SocketServer.mm`） | 心跳超时；前者为探测超时，后者已到达断链阈值 | 视场景 |
| `timeout while waiting for agent response` | libtgs red_client 日志 | agent 响应超时，重试即可 | 是 |
| `SFLOGW unsupport foramt id:%d` / `unsupport formatlist:%d` | 剪贴板日志（`ClipdrOperation.mm` / `SfClipMgr.m`） | 剪贴板格式不支持，跳过该条格式 | 是 |
| `unkown type:%d len:%d, ignore slice.` | H264 解码日志 | 未知分片类型被跳过，其余帧正常 | 是 |

## 5. 分析工具（可选）

mac 客户端无独立分析工具，按本知识库 §3 关键日志 + §4 白名单人工分析即可。
