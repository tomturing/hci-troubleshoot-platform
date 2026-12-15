# linux客户端 日志知识库

> 本文档由平台架构文档 `references/client-platform-linux.md` 的"日志文件"章节抽取并补充而成；
> §3.11 业务链路关键节点日志依据 `references/client-linux-业务流程.md`（VDI5.9.6R1，源码核对）整合。
> 用途：指导 LLM 在排障时按本端类型分析问题相关日志。

> **重要事实（VDI5.9.8 版本分水岭）**：linux 客户端在 VDI5.9.8 进行了架构重构——
> - **VDI5.9.8 之前版本（不含 VDI5.9.8）**：使用 `vdi_client` / `vdi_local_client` / `vdi_super_agent` / `vdi_webui_agent` / `vdi_update` / `vdi_usbip` / `vdi_usbmagic` 等模块，日志根目录 `var/log/sangfor/vdiclient/`，日志文件以 `vdi_*.log` 命名。
> - **VDI5.9.8 及以上版本**：替换为 `sdxc-*` 系列模块（sdxc-service / sdxc-agent / sdxc-client-qt / sdxc-monitor / sdxc-update-qt / sdxc-cfgtool 等）+ 新 `usbmagic` 模块组（libusbmagic_ctrl / libusbmagic_redir / libusbmagic_common / usbmagicd），日志根目录变为 `~/sdxc_client/`（按用户分目录），日志文件以 `sdxc_*.log` 命名。
> - **排障前必须先确认 VDI 版本**：根据版本选择对应日志目录与模块；版本不明时优先按"VDI5.9.8 之前"路径查找，找不到再按"VDI5.9.8 及以上"路径查找。`vdi_usbmagic`（旧）与 `usbmagic/libusbmagic_*`（新）是不同实现，**不要混用**。

## 1. 日志目录结构

> 本节由「1.1 布局树（顶层分区）+ 1.2 目录规则表（行自包含，含完整相对路径）」组成。

### 1.1 布局（顶层分区）

日志根目录因版本而异，下表为其下的顶层分区相对位置：

```
<日志根目录>/
├── bugreport/                 # VDI5.9.8 之前：问题上报打包快照
├── depend_install/            # VDI5.9.8 之前：系统依赖包安装
├── NetStatus/                 # VDI5.9.8 之前：网络延时数据
├── <username>_local/          # VDI5.9.8 及以后：登录用户相关
└── root_local/                # VDI5.9.8 及以后：系统级模块日志
```

各分区详细规则见 1.2；各版本日志根目录见 1.2 首表。

### 1.2 目录规则表

版本分水岭（排障前必须先确认 VDI 版本；版本不明时优先按「VDI5.9.8 之前」查找，找不到再按「VDI5.9.8 及以上」查找；`vdi_usbmagic`（旧）与 `usbmagic/libusbmagic_*`（新）是不同实现，**不要混用**）：

| 版本 | 日志根目录 | 模块组 | 文件命名模式 | 说明 |
|---|---|---|---|---|
| VDI5.9.8 之前（不含） | `var/log/sangfor/vdiclient/` | vdi_client / vdi_local_client / vdi_super_agent / vdi_webui_agent / vdi_update / vdi_usbip / vdi_usbmagic | `vdi_*.log` | 含 `bugreport` / `depend_install` / `NetStatus` 子目录 |
| VDI5.9.8 及以上 | `~/sdxc_client/`（用户主目录下，按用户分目录） | sdxc-* 系列（sdxc-service / sdxc-agent / sdxc-client-qt / sdxc-monitor / sdxc-update-qt / sdxc-cfgtool 等）+ usbmagic 模块组（libusbmagic_ctrl / libusbmagic_redir / libusbmagic_common / usbmagicd） | `sdxc_*.log` | 按用户分 `<username>_local` 与 `root_local` 两个子目录 |

#### VDI5.9.8 之前：`var/log/sangfor/vdiclient/`

| 目录（完整相对路径） | 日志文件 | 用途 | 归档/时效 | 读取方式 | 注意 |
|---|---|---|---|---|---|
| `bugreport/` | （打包快照） | 问题上报打包的日志快照 | 打包归档 | 需解压 | — |
| `depend_install/` | install.log | 系统依赖包的安装日志 | — | 文本 | — |
| `NetStatus/` | <日期>（如 2026-04-09） | 网络延时数据 | — | 文本 | 以日期命名 |
| `var/log/sangfor/vdiclient/` | vdi_client.log | vdi 客户端日志 | — | 文本 | — |
| `var/log/sangfor/vdiclient/` | vdi_client.bak.log | vdi_client.log 备份文件 | 备份 | 文本 | — |
| `var/log/sangfor/vdiclient/` | vdi_login_client.log | 登录客户端日志文件 | — | 文本 | — |
| `var/log/sangfor/vdiclient/` | vdi_login_client.log.*.gz | vdi_login_client.log 的备份文件压缩包 | 备份 | 需解压 | — |
| `var/log/sangfor/vdiclient/` | vdi_session.log | vdi_session 进程的日志 | — | 文本 | — |
| `var/log/sangfor/vdiclient/` | vdi_session.log.*.gz | vdi_session.log 的备份文件压缩包 | 备份 | 需解压 | — |
| `var/log/sangfor/vdiclient/` | vdi_super_agent.log | vdi_super_agent 的日志 | — | 文本 | — |
| `var/log/sangfor/vdiclient/` | vdi_tray.log | 托盘相关的日志 | — | 文本 | — |
| `var/log/sangfor/vdiclient/` | vdi_update.log | vdi 升级相关的日志 | — | 文本 | — |
| `var/log/sangfor/vdiclient/` | vdi_usbip.log | usb 映射相关的日志文件 | — | 文本 | — |
| `var/log/sangfor/vdiclient/` | vdi_usbip.log.*.gz | vdi_usbip.log 备份文件 | 备份 | 需解压 | — |
| `var/log/sangfor/vdiclient/` | vdi_webui_agent.log | vdi_webui_agent 进程日志文件 | — | 文本 | — |
| `var/log/sangfor/vdiclient/` | vdi-install.log | 安装的日志 | — | 文本 | — |
| `var/log/sangfor/vdiclient/` | libusbmagic_map_control.log | usb 映射控制模块日志 | — | 文本 | 旧 usbmagic 实现，勿与新 usbmagic 混用 |
| `var/log/sangfor/vdiclient/` | libusbmagic_redir.log | usb 重定向模块日志 | — | 文本 | 旧 usbmagic 实现，勿与新 usbmagic 混用 |
| `var/log/sangfor/vdiclient/` | usbmagicd.log | usb 守护进程日志（usbmagicd） | — | 文本 | 旧 usbmagic 实现，勿与新 usbmagic 混用 |

#### VDI5.9.8 及以上：`~/sdxc_client/`

| 目录（完整相对路径） | 日志文件 | 用途 | 读取方式 | 注意 |
| --- | --- | --- | --- | --- |
| `<username>_local/` | sdxc_client.log | VDI 客户端（sdxc-client-qt）日志 | 文本 | 目录名即登录用户名（如 gyz_local） |
| `<username>_local/nav_bar/` | nav_bar.<res_hash>_<resid>-<resid>.log | 资源 id 对应的导航栏日志 | 文本 | 按资源分文件，res_hash / resid 因环境而异 |
| `<username>_local/vdi_session/` | vdi_session.<res_hash>_<resid>.log | 资源 id 对应的资源会话（vdi_session）日志 | 文本 | 按资源分文件，res_hash / resid 因环境而异 |
| `root_local/blackbox/<date>/` | （快照目录：since-<timestamp>/ 下含 net / ps / slabinfo / Top10） | 黑匣子快照 | 需解压 | 按日期分目录 |
| `root_local/NetStatus/<vdc_ip>/<date>/` | （延时数据文件） | 网络状态信息（主要网络延时情况） | 文本 | 按连接的 VDC IP 与日期分目录 |
| `root_local/` | sdxc_agent.log | 终端 agent（sdxc-agent）日志 | 文本 | — |
| `root_local/` | sdxc_cfgtool.log | 终端 cfgtool 进程日志 | 文本 | — |
| `root_local/` | sdxc_monitor.log | 终端 Agent 守护进程（sdxc-monitor）日志 | 文本 | — |
| `root_local/` | sdxc_update.log | 终端升级（sdxc-update-qt）日志 | 文本 | — |
| `root_local/sysinfo/` | arch.txt / cpu.txt / disk.txt / dpkg.log / env.txt / gpu.txt / kern.log / kern.log.1 / memory.txt / network.txt / os.txt / programlist.txt / system.log / user.txt | 终端系统（linux）信息采集 | 文本 | kern.log.1 为 kern.log 备份 |
| `root_local/` | usbmagicd.log | usb 管理日志（usbmagicd 服务） | 文本 | 新 usbmagic 实现，勿与旧 vdi_usbmagic 混用 |
| `root_local/` | vdi_usbip.log | 终端 usbip 模块日志，跟 usb 重定向功能相关 | 文本 | 与旧版同名但路径不同 |
| `root_local/` | vdi_install.log | 终端安装的日志 | 文本 | — |

> 注：VDI5.9.8+ 日志根目录为 `~/sdxc_client/`（用户主目录下，按用户分 `<username>_local` 与 `root_local` 两个子目录）。`sdxc_client.log` 由 sdxc-client-qt（Qt/QML UI 主进程）写入；`sdxc_agent.log` / `sdxc_monitor.log` / `sdxc_cfgtool.log` / `sdxc_update.log` 由对应 sdxc 子进程写入；`vdi_session/<res_hash>_<resid>.log` 由会话子进程（sdxc-link 加载）按资源分文件写入；`nav_bar/<res_hash>_<resid>-<resid>.log` 由导航栏子进程按资源分文件写入。`blackbox` 为黑匣子快照，`sysinfo` 为终端系统信息采集，`NetStatus/<vdc_ip>/<date>` 按连接的 VDC IP 与日期分目录存放网络延时数据。
>
> 注：VDI5.9.8 之前日志根目录为 `var/log/sangfor/vdiclient/`。`bugreport` 目录用于存放问题上报打包的日志快照；`depend_install/install.log` 记录系统依赖包的安装日志；`NetStatus/<日期>` 目录以日期分文件存放网络延时数据。

## 2. 日志文件清单

### 2.1 VDI5.9.8 之前版本（不含 VDI5.9.8）

| 日志文件 | 所属模块 | 格式 | 说明 |
|---|---|---|---|
| vdi_client.log | vdi 客户端主进程 | 时间 级别[pid:tid] [源码文件名:行号] 日志内容 | vdi 客户端日志，记录客户端主进程运行时信息 |
| vdi_client.bak.log | vdi 客户端主进程 | 时间 级别[pid:tid] [源码文件名:行号] 日志内容 | vdi_client.log 的备份文件 |
| vdi_login_client.log | 登录客户端 | 时间 级别[pid:tid] [源码文件名:行号] 日志内容 | 登录客户端的日志文件，记录登录认证、会话管理、托盘、用户配置/资源列表/资源策略请求 |
| vdi_login_client.log.*.gz | 登录客户端 | 压缩归档 | vdi_login_client.log 的备份文件压缩包 |
| vdi_session.log | vdi_session 进程（虚拟桌面/sbc2/工作站会话） | 时间 级别[pid:tid] [源码文件名:行号] 日志内容 | vdi_session 进程的日志，用于虚拟桌面会话、sbc2 会话、工作站（pc 纳管）会话 |
| vdi_session.log.*.gz | vdi_session 进程 | 压缩归档 | vdi_session.log 的备份文件压缩包 |
| vdi_super_agent.log | vdi_super_agent（终端 agent） | 文本日志 | vdi_super_agent 的日志，终端 agent 日志 |
| vdi_webui_agent.log | vdi_webui_agent（WebUI 代理） | 文本日志 | vdi_webui_agent 进程日志文件 |
| vdi_tray.log | 托盘模块 | 文本日志 | 托盘相关的日志 |
| vdi_update.log | vdi 升级模块 | 文本日志 | vdi 升级相关的日志 |
| vdi-install.log | 安装模块 | 文本日志 | 安装的日志 |
| vdi_usbip.log | usb 映射模块 | 文本日志 | usb 映射相关的日志文件 |
| vdi_usbip.log.*.gz | usb 映射模块 | 压缩归档 | vdi_usbip.log 的备份文件 |
| libusbmagic_map_control.log | usb 映射控制模块 | 文本日志 | usb 映射控制模块日志 |
| libusbmagic_redir.log | usb 重定向模块 | 文本日志 | usb 重定向模块日志 |
| usbmagicd.log | usbmagicd 守护进程 | 文本日志 | usb 守护进程日志 |
| depend_install/install.log | 依赖安装模块 | 文本日志 | 系统依赖包的安装日志 |
| NetStatus/<日期> | 网络状态上报 | 文本/数据文件 | 网络延时数据，按日期命名分文件 |
| bugreport/* | 问题上报模块 | 打包归档 | 问题上报打包的日志快照 |
| rapp_session.log | sbc1 远程应用会话 | 文本日志 | sbc 远程应用会话日志（源文档列为 sbc 会话日志，位于会话工作目录） |
| kern.log | 内核 | 系统日志格式 | 内核日志（位于系统日志目录，非 vdiclient 目录下） |
| system.log | 系统 | 系统日志格式 | 系统日志（位于系统日志目录，非 vdiclient 目录下） |

> 日志格式说明：
> - `vdi_login_client.log`、`vdi_client.log`、`vdi_session.log` 格式为：`时间 级别[pid:tid] [源码文件名:行号] 日志内容`，例如：`2026-04-15 13:32:48.181[D][16541:16511][sangfordialogbase.cpp]:setupUI:setup tittlebar ui success.`
> - `2026-04-15 13:32:48.181` 是日志时间，`D` 是日志级别，`16541` 是进程号，`16511` 是线程号，`sangfordialogbase.cpp` 为源码文件名，`68` 为文件行号，`setupUI:setup tittlebar ui success.` 为日志内容。
> - `kern.log`、`system.log` 为操作系统自带系统日志，位于 `var/log/` 下，格式遵循系统日志规范。

### 2.2 VDI5.9.8 及以上版本

| 日志文件 | 所属模块 | 格式 | 说明 |
|---|---|---|---|
| sdxc_client.log | sdxc-client-qt（Qt/QML UI 主进程） | vdilog（spdlog 封装）格式 | VDI5.9.8+ VDI 客户端主 UI 日志，记录登录、资源列表、连接管理、主题切换等；位于 `<username>_local/sdxc_client.log`，库级日志通过 `USING_VDILOG_MODULE` 注册到该 logger |
| sdxc_agent.log | sdxc-agent（终端本地守护进程） | vdilog 格式 | 终端 agent 日志，oatpp HTTP server + USBKey 认证；位于 `root_local/sdxc_agent.log` |
| sdxc_monitor.log | sdxc-monitor（进程守护监控） | vdilog 格式 | 终端 Agent 守护进程日志，监控 sdxc-agent / usbmagicd 等子进程存活，定期喂心跳，崩溃后重启；位于 `root_local/sdxc_monitor.log` |
| sdxc_cfgtool.log | sdxc-cfgtool（配置工具） | vdilog 格式 | 终端 cfgtool 进程日志；位于 `root_local/sdxc_cfgtool.log` |
| sdxc_update.log | sdxc-update-qt（升级 UI 子进程） | vdilog 格式 | 终端升级日志，版本检查、下载进度、更新控制（支持直接更新和回滚）；位于 `root_local/sdxc_update.log` |
| sdxc_uninstall.log | sdxc-uninstall-qt（卸载 UI） | vdilog 格式 | 卸载程序日志，包含卸载进度、组件选择、清理确认；位于 `root_local/sdxc_uninstall.log`（按需生成） |
| vdi_session.<res_hash>_<resid>.log | sdxc-link（会话子进程动态库） | vdilog 格式 | 资源会话日志，按资源 id 分文件；位于 `<username>_local/vdi_session/`，记录该资源会话数据交互、IPC 通信 |
| nav_bar.<res_hash>_<resid>-<resid>.log | sdxc 资源会话导航栏子进程 | vdilog 格式 | 资源会话期间导航栏日志，按资源 id 分文件；位于 `<username>_local/nav_bar/` |
| usbmagicd.log | usbmagicd（USB 映射管理服务） | 文本日志 | VDI5.9.8+ USB 映射管理服务程序日志，位于 `root_local/usbmagicd.log`；与旧版 `vdi_usbmagic/usbmagicd.log` 实现不同 |
| vdi_usbip.log | vdi_usbip（usb 映射模块） | 文本日志 | 终端 usbip 模块日志，与 usb 重定向功能相关；位于 `root_local/vdi_usbip.log`（与旧版同名但路径不同） |
| vdi_install.log | 安装模块 | 文本日志 | 终端安装日志；位于 `root_local/vdi_install.log` |
| NetStatus/<vdc_ip>/<date> | 网络状态上报 | 文本/数据文件 | 网络延时数据，按连接的 VDC IP 与日期分目录存放；位于 `root_local/NetStatus/` |
| blackbox/<date>/ | 黑匣子模块 | 打包归档 | 黑匣子快照，含 net/ps/slabinfo/Top10 等系统状态；位于 `root_local/blackbox/` |
| sysinfo/* | 系统信息采集 | 文本文件 | 终端系统（linux）信息采集，含 arch/cpu/disk/dpkg/env/gpu/kern.log/memory/network/os/programlist/system.log/user.txt 等；位于 `root_local/sysinfo/` |
| crash/* | sdxc 子进程崩溃 | 崩溃采样 | sdxc-agent / sdxc-monitor / sdxc_client 等进程崩溃信息（具体格式由系统/平台决定） |
| vdiDiagnosisTool.log | vdiDiagnosisTool（诊断工具） | vdilog 格式 | 诊断工具日志，包含诊断主页、日志收集、客户端登录检查、操作记录查看等；位于 `root_local/vdiDiagnosisTool.log`（按需生成） |

> 日志格式说明（vdilog）：
> - vdilog 是 spdlog 封装，5 进程级 logger：`sdxc_client`(20MB) / `sdxc_agent`(10MB) / `sdxc_monitor`(10MB) / `sdxc_update`(10MB) / `sdxc_cfgtool`(10MB)；库级通过 `USING_VDILOG_MODULE` / `USING_VDILOG_MODULE_TAG` / `USING_VDILOG_MODULE_FORCE_CREATE` 注册。
> - level 0-6（trace/debug/info/warn/error/critical/off），默认 2(info)。
> - prelogin 阶段从 VDC 获取 `enableLogEncrypt` 决定是否加密日志；加密日志需用配套工具解密后才能阅读。
> - 配置管理基于 Protobuf（6 前缀 local./server./user./res./install./module.）。

## 3. 关键日志列表

> **版本选择提醒**：以下 §3.1-§3.11 关键日志分类主要依据 VDI5.9.8 之前版本的 `vdi_*` 模块组织（VDI5.9.6R1 源码核对）。VDI5.9.8+ 版本使用 `sdxc_*` 模块，对应关系：
> - `vdi_client.log` + `vdi_login_client.log` → `sdxc_client.log`（sdxc-client-qt 主 UI）
> - `vdi_super_agent.log` + `vdi_webui_agent.log` → `sdxc_agent.log`（sdxc-agent 守护进程）
> - `vdi_update.log` → `sdxc_update.log`（sdxc-update-qt）
> - `vdi_session.log` → `vdi_session.<res_hash>_<resid>.log`（sdxc-link 会话子进程，按资源分文件）
> - `vdi_tray.log` → `nav_bar.<res_hash>_<resid>-<resid>.log`（导航栏子进程，按资源分文件）
> - `vdi_usbmagic` / `usbmagicd.log`（旧）→ `usbmagicd.log`（新，`usbmagic/` 模块组实现不同）
> - `libusbmagic_map_control.log` / `libusbmagic_redir.log`（旧）→ `libusbmagic_ctrl` / `libusbmagic_redir`（新，库 API 不同）
> 
> VDI5.9.8+ 排障时按上述对应关系选择日志文件，关键字与场景分类沿用 §3.1-§3.22 中的描述，但日志文件路径与模块名替换为 sdxc 系列对应项。

按问题类别组织（依据源文档 `### 关键日志文件` 表与功能模块概览）：

### 3.1 客户端登录/会话管理问题
- 日志文件：`vdi_client.log`、`vdi_login_client.log`
- 关键字：`logon`、`login`、`session`、`auth`、`VDC`、`ATrust`、`UDM`、`setupUI`、`tittlebar`
- 用途：排查客户端启动、登录认证、会话连接、托盘 UI 初始化、用户配置/资源列表/资源策略请求异常

### 3.2 终端 agent / WebUI 代理问题
- 日志文件：`vdi_super_agent.log`、`vdi_webui_agent.log`
- 关键字：`agent`、`webui`、`proxy`、`auth`、`cert`、`conf download`、`session`、`token`
- 用途：排查终端 agent、WebUI 代理、认证、配置下载、证书管理异常

### 3.3 虚拟桌面会话问题
- 日志文件：`vdi_session.log`（虚拟桌面会话日志）
- 关键字：`logon`、`session`、`display`、`monitor`、`heartbeat`、`network`、`cursor`、`watermark`
- 用途：排查虚拟桌面会话生命周期、显示、心跳/状态同步、网络监控、光标同步、水印显示

### 3.4 sbc1 / sbc2 远程应用会话问题
- 日志文件：`rapp_session.log`（sbc1 远程应用会话）、`vdi_session.log`（sbc2 会话日志同进程复用）
- 关键字：`rapp`、`sbc`、`logon`、`session`
- 用途：排查 sbc1 远程应用会话连接、sbc2 远程应用会话连接异常

### 3.5 工作站（pc 纳管）会话问题
- 日志文件：`vdi_session.log`（工作站会话日志同进程复用）
- 关键字：`logon`、`session`、`pc`、`workstation`
- 用途：排查工作站（pc 纳管）会话连接与生命周期异常

### 3.6 USB / 外设映射问题
- 日志文件：`libusbmagic_map_control.log`、`libusbmagic_redir.log`、`vdi_usbip.log`、`usbmagicd.log`、`vdi_session.log`
- 关键字：`usb`、`map`、`redir`、`usbip`、`device`、`redirect`
- 用途：排查 usb 映射、usb 重定向、usb 设备识别与映射控制、usb 守护进程异常

### 3.7 升级 / 安装问题
- 日志文件：`vdi_update.log`、`vdi-install.log`、`depend_install/install.log`
- 关键字：`update`、`install`、`upgrade`、`depend`、`package`、`version`
- 用途：排查客户端升级、安装、系统依赖包安装异常

### 3.8 网络问题
- 日志文件：`NetStatus/<日期>`、`vdi_session.log`、`vdi_login_client.log`
- 关键字：`network`、`latency`、`ping`、`connect`、`timeout`、`heartbeat`
- 用途：排查网络延时、连接超时、心跳异常（NetStatus 按日期分文件存放网络延时数据）

### 3.9 内核 / 系统问题
- 日志文件：`kern.log`、`system.log`（位于 `var/log/` 系统日志目录）
- 关键字：`kernel`、`oom`、`segfault`、`driver`、`system`、`service`
- 用途：排查操作系统内核异常（如 OOM、段错误、驱动问题）、系统服务异常

### 3.10 托盘 / UI 问题
- 日志文件：`vdi_tray.log`、`vdi_login_client.log`
- 关键字：`tray`、`ui`、`tittlebar`、`setupUI`
- 用途：排查托盘状态、UI 初始化、标题栏渲染异常

## 3.11 业务链路关键节点日志（按链路索引）

> 依据《client-linux-业务流程.md》（VDI5.9.6R1，源码核对）§1-§21 关键节点日志整合。日志格式：`时间 级别[pid:tid] [源码文件名:行号] 日志内容`，级别 D=DEBUG / I=INFO / W=WARN / E=ERROR，由 ECLog 宏 `LOGD/LOGI/LOGW/LOGE/PERROR` 输出。源码行号引用便于核对。
>
> **资源支持范围提醒**：linux 客户端支持**所有资源类型**——VM（TGS/SPICE）、Sbc1（NGS/FreeRDP）、Sbc2（SDX/SPICE）、Pc 工作站（SDX）、3D VM（SGAX/SGAX2 端口 8888）。模块多（vdi_client / vdi_local_client / vdi_session / rapp_session / vdi_super_agent / vdi_webui_agent / vdi_bar / vdi_tray / vdi_update / vdi_usbip / vdi_usbmagic / libusbmagic_redir / libusbmagic_map_control / sbc_taskbar / sbc_widget_mgr），按问题现象优先定位对应模块日志。

### 3.11.1 连接 VDC（vdi_client::TcmgrdWorker / AdeskClient）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| TCP 建链 | `TcmgrdWorker.cpp:ConnectVDC:I:connect to vdc success` | `TcmgrdWorker.cpp:ConnectVDC:E:connect to vdc failed` | TCP 3128/443，3 秒超时回退备用 VDC |
| TCCM 握手 | `TcmgrdWorker.cpp:TccmHandshake:I:tccm handshake success` | `TcmgrdWorker.cpp:TccmHandshake:E:tccm handshake failed` | ssl_header + VDI header，版本不匹配记 `version mismatch` |
| SSL 协商 | `AdeskClient.cpp:ConnectSSLVpn:I:ssl connect success` | `AdeskClient.cpp:ConnectSSLVpn:E:ssl connect failed` | openssl，证书失败可手动信任 |
| 路由选择 | `AdeskClient.cpp:HandlerRouteInfo:I:route selected` | `AdeskClient.cpp:HandlerRouteInfo:W:route empty` | 多 VDC 路由 |
| 长连接保活 | `AdeskClient.cpp:SendHeartbeat:D:heartbeat send` | `AdeskClient.cpp:SendHeartbeat:W:heartbeat timeout` | TIMQ 心跳，连续 3 次未响应断开 |

### 3.11.2 升级 / 更新（vdi_update::Update + AdeskClient）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 收到升级通知 | `AdeskClient.cpp:HandlerUpgradeNotify:I:recv upgrade notify` | - | VDC 下发 |
| 通知托盘 | `AdeskClient.cpp:SendUpgradeMsg2Tray:I:notify tray` | `AdeskClient.cpp:SendUpgradeMsg2Tray:W:tray not running` | UnixSocket |
| 下载升级包 | `Update.cpp:DownloadPackage:I:download ok` | `Update.cpp:DownloadPackage:E:download failed` | 断点续传 3 次 |
| apt 安装 | `Update.cpp:InstallPackage:I:apt install success` | `Update.cpp:InstallPackage:E:apt install failed` | dpkg / apt，失败回滚 |
| 自研安装器 | `Update.cpp:RunInstaller:I:installer success` | `Update.cpp:RunInstaller:E:installer failed` | 私有包格式 |
| 取消升级 | `AdeskClient.cpp:HandlerCancelUpgrade:I:cancel upgrade` | - | 用户取消 |

> **降级**：下载失败 3 次重试后提示网络异常；apt 失败回滚 dpkg 保留旧版本；安装器崩溃由 vdi_super_agent 监控回滚；磁盘空间预检查 `/var/sangfor/vdiclient/` 不足直接终止。

### 3.11.3 登录认证（vdi_local_client + AdeskClient）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 加密密码 | `rsaencryptutility.cpp:RsaEncrypt:I:rsa encrypt success` | `rsaencryptutility.cpp:RsaEncrypt:E:rsa encrypt failed` | RSA 公钥过期重新拉取 |
| 发起登录 | `localwebrequester.cpp:SendLogin:I:login request send` | `localwebrequester.cpp:SendLogin:E:login request failed` | HTTP POST |
| 获取 TwfID | `AdeskClient.cpp:UpdateTwfID:I:twfid update ok` | `AdeskClient.cpp:UpdateTwfID:E:twfid invalid` | VDC 签发，失效自动重登 |
| 短信验证 | `smsauthdialog.cpp:OnSmsAuth:I:sms auth ok` | `smsauthdialog.cpp:OnSmsAuth:E:sms auth failed` | 二次认证，3 次错误锁 5 分钟 |
| TOTP | `totpauthdialog.cpp:OnTotpAuth:I:totp auth ok` | `totpauthdialog.cpp:OnTotpAuth:E:totp auth failed` | 时间同步 |
| 硬件 ID | `hardidauthdialog.cpp:OnHardIdAuth:I:hardid ok` | `hardidauthdialog.cpp:OnHardIdAuth:E:hardid failed` | 终端绑定 |
| Token | `tokenauthdialog.cpp:OnTokenAuth:I:token ok` | `tokenauthdialog.cpp:OnTokenAuth:E:token failed` | 动态口令 |
| UKey | `ukey_auth/ukeyauth.cpp:OnUkeyAuth:I:ukey ok` | `ukey_auth/ukeyauth.cpp:OnUkeyAuth:E:ukey failed` | USB UKey，未插入弹窗 |
| UDM 认证 | `AdeskClient.cpp:AuthVDCByUDM:I:udm auth ok` | `AdeskClient.cpp:AuthVDCByUDM:E:udm auth failed` | UDM 集中认证，不可用降级本地 |

> **csp 接口**：`/login`（账号密码）、`/smsauth`（短信二次认证）。

### 3.11.4 获取资源列表（AdeskClient::VDesktopQuery）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 查询请求 | `AdeskClient.cpp:VDesktopQuery:I:query res send` | `AdeskClient.cpp:VDesktopQuery:E:query res failed` | CM_QUERY_RES 0xF101，5 秒超时重试最多 3 次 |
| 解析资源 | `AdeskClient.cpp:ParseResourceInfo:I:parse ok` | `AdeskClient.cpp:ParseResourceInfo:E:parse failed` | XML，失败用本地缓存提示"使用离线资源" |
| 持久化 | `configdata.cpp:SaveResList:I:save ok` | `configdata.cpp:SaveResList:E:save failed` | 本地缓存 |
| 通知栏 | `AdeskClient.cpp:NotifyResChanged:I:notify ok` | `AdeskClient.cpp:NotifyResChanged:W:bar not running` | UnixSocket 通知 vdi_bar/vdi_tray |

### 3.11.5 访问 Linux VM 资源（SessionManager + vdi_session）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 查询电源 | `AdeskClient.cpp:VDesktopPower:I:vm power on` | `AdeskClient.cpp:VDesktopPower:E:vm power off` | CM_VM_POWER 0xF103 |
| 启动 VM | `AdeskClient.cpp:VDesktopStart:I:vm start ok` | `AdeskClient.cpp:VDesktopStart:E:vm start failed` | 未开机调用，等待 60 秒 |
| 启动会话进程 | `SessionManager.cpp:StartSession:I:fork vdi_session ok` | `SessionManager.cpp:StartSession:E:fork failed` | fork/exec |
| SPICE 连接 | `red_client.cpp:red_client_init:I:spice connect ok` | `red_client.cpp:red_client_init:E:spice connect failed` | TGS 3128，重试 2 次 |
| 主通道 | `red_channel.cpp:connect_main:I:main channel ok` | `red_channel.cpp:connect_main:E:main channel failed` | main |
| 显示通道 | `display_channel.cpp:connect:I:display channel ok` | `display_channel.cpp:connect:E:display channel failed` | display 失败停止会话 |

> **降级**：VM 未开机先 VDesktopStart 等 60 秒；SPICE 端口不通检查 3128 防火墙；通道逐个降级；vdi_session 崩溃由 vdi_super_agent 监控清理。

### 3.11.6 访问 Windows VM 资源（vdi_session + SGAX + mix264）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 启动 VM | `AdeskClient.cpp:VDesktopStart:I:vm start ok` | `AdeskClient.cpp:VDesktopStart:E:vm start failed` | 0xF103 |
| SPICE 连接 | `red_client.cpp:red_client_init:I:spice connect ok` | `red_client.cpp:red_client_init:E:spice connect failed` | TGS |
| 3D 通道 | `sgax_wrapper.cpp:InitSGAX:I:sgax init ok` | `sgax_wrapper.cpp:InitSGAX:E:sgax init failed` | 端口 8888，失败降级 2D 记 `fallback to 2d` |
| H264 解码 | `mix_decoder.cpp:Init:I:mix264 init ok` | `mix_decoder.cpp:Init:E:mix264 init failed` | mix264/hedc，失败回退 JPEG/GLZ/QUIC |
| GLZ 解码 | `glz_decoder.cpp:Init:I:glz init ok` | `glz_decoder.cpp:Init:E:glz init failed` | GLZ |

> **降级**：3D VM SGAX 失败降级 2D；H264 失败回退 JPEG/GLZ/QUIC；OpenGL 版本不足禁用 3D 加速。

### 3.11.7 访问 Sbc1 远程应用（rapp_session / NGS / FreeRDP）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 启动会话 | `SessionManager.cpp:StartSbc1:I:fork rapp_session ok` | `SessionManager.cpp:StartSbc1:E:fork failed` | rapp_session |
| RDP 连接 | `xf_client.c:xf_connect:I:rdp connect ok` | `xf_client.c:xf_connect:E:rdp connect failed` | NGS 3389，重试 3 次 |
| RAIL 通道 | `xf_rail.c:rail_init:I:rail init ok` | `xf_rail.c:rail_init:E:rail init failed` | 远程应用，失败降级完整桌面 |
| 窗口管理 | `sbc_widget_mgr.cpp:Init:I:widget mgr init ok` | `sbc_widget_mgr.cpp:Init:E:widget mgr init failed` | 窗口 |
| 任务栏 | `sbc_taskbar.cpp:Init:I:taskbar init ok` | `sbc_taskbar.cpp:Init:E:taskbar init failed` | 任务栏，崩溃仍可由 widget_mgr 管理 |

### 3.11.8 访问 Sbc2 远程应用（vdi_session / SDX）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 启动会话 | `SessionManager.cpp:StartSbc2:I:fork vdi_session ok` | `SessionManager.cpp:StartSbc2:E:fork failed` | SDX 模式 |
| SDX 连接 | `sdxd_wrapper.cpp:InitSDXD:I:sdx connect ok` | `sdxd_wrapper.cpp:InitSDXD:E:sdx connect failed` | sdx-net 3128，重试 2 次 |
| 主通道 | `red_channel.cpp:connect_main:I:main channel ok` | `red_channel.cpp:connect_main:E:main channel failed` | SPICE main |
| 虚拟应用 | `virtual_application.cpp:Init:I:vapp init ok` | `virtual_application.cpp:Init:E:vapp init failed` | 窗口，失败降级完整桌面 |
| 窗口边框 | `vapp_border.cpp:Init:I:border init ok` | `vapp_border.cpp:Init:E:border init failed` | 装饰，失败无边框仍可用 |

### 3.11.9 访问 PC 托管资源（vdi_session / SDX + UPM）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 启动会话 | `SessionManager.cpp:StartPc:I:fork vdi_session ok` | `SessionManager.cpp:StartPc:E:fork failed` | SDX |
| SDX 连接 | `sdxd_wrapper.cpp:InitSDXD:I:sdx connect ok` | `sdxd_wrapper.cpp:InitSDXD:E:sdx connect failed` | sdx-net |
| 主通道 | `red_channel.cpp:connect_main:I:main channel ok` | `red_channel.cpp:connect_main:E:main channel failed` | main |
| UPM 漫游 | `application.cpp:UpmSync:I:upm sync ok` | `application.cpp:UpmSync:E:upm sync failed` | server-windows，失败用本地配置后台重试 |

> **降级**：PC 离线提示唤醒等待 30 秒；UPM 失败用本地配置；SDX 异常自动重连 3 次失败终止。

### 3.11.10 VM VDC 代理（AdeskClient 转发）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 消息转发 | `AdeskClient.cpp:ForwardVdiMsg:I:forward ok` | `AdeskClient.cpp:ForwardVdiMsg:E:forward failed` | vdi_session→VDC |
| 协议封装 | `AdeskClient.cpp:BuildVdiPkg:I:build ok` | `AdeskClient.cpp:BuildVdiPkg:E:build failed` | 5+20+RC4 |
| RC4 加密 | `AdeskClient.cpp:Rc4Encrypt:I:rc4 ok` | `AdeskClient.cpp:Rc4Encrypt:E:rc4 failed` | RC4，密钥失效重新协商 |
| 长连接保活 | `AdeskClient.cpp:KeepAlive:I:keepalive ok` | `AdeskClient.cpp:KeepAlive:W:keepalive timeout` | TIMQ |

> **降级**：长连接断开 vdi_session 缓存消息等重连重发；RC4 密钥失效重协商仍失败终止；转发队列满丢非关键消息（鼠标移动），保留键盘。

### 3.11.11 Sbc1/Sbc2/Pc 托管 VDC 代理（AdeskClient 转发）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| NGS 转发 | `AdeskClient.cpp:ForwardNgsMsg:I:forward ok` | `AdeskClient.cpp:ForwardNgsMsg:E:forward failed` | rapp_session，失败直接断开 |
| SDX 转发 | `AdeskClient.cpp:ForwardSdxMsg:I:forward ok` | `AdeskClient.cpp:ForwardSdxMsg:E:forward failed` | vdi_session(SDX)，重连 3 次失败终止 |
| 电源查询 | `AdeskClient.cpp:VDesktopPower:I:power query ok` | `AdeskClient.cpp:VDesktopPower:E:power query failed` | 0xF103 |
| 快照查询 | `AdeskClient.cpp:SnatshotQuery:I:query ok` | `AdeskClient.cpp:SnatshotQuery:E:query failed` | CMT_VM_SNATSHOP_INFO_REQ 0xF105 |
| 快照恢复 | `AdeskClient.cpp:SnatshotRecover:I:recover ok` | `AdeskClient.cpp:SnatshotRecover:E:recover failed` | CMT_VM_RECOVER_SNATSHOP_REQ 0xF106，失败保留当前状态 |

### 3.11.12 会话连接 / 重连（vdi_session / rapp_session）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 通道建立 | `red_channel.cpp:connect:I:channel ok` | `red_channel.cpp:connect:E:channel failed` | SPICE |
| 检测中断 | `red_client.cpp:OnDisconnect:W:disconnected` | - | 心跳/读检测 |
| 重连尝试 | `red_client.cpp:Reconnect:I:reconnect ok` | `red_client.cpp:Reconnect:E:reconnect failed` | 3 次，30 秒超时终止 |
| 通道恢复 | `red_channel.cpp:Reconnect:I:channel recover` | `red_channel.cpp:Reconnect:E:channel recover failed` | 全通道，部分恢复仅 display/inputs 也可继续 |
| NGS 重连 | `xf_client.c:xf_reconnect:I:reconnect ok` | `xf_client.c:xf_reconnect:E:reconnect failed` | FreeRDP |

### 3.11.13 显示链路 2D / 3D（display_channel / sgax_wrapper / mix_decoder）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 图像解码 | `display_channel.cpp:DecodeImage:I:decode ok` | `display_channel.cpp:DecodeImage:E:decode failed` | JPEG/GLZ/QUIC |
| JPEG 解码 | `mjpeg_decoder.cpp:Decode:I:mjpeg ok` | `mjpeg_decoder.cpp:Decode:E:mjpeg failed` | motion JPEG |
| GLZ 解码 | `glz_decoder.cpp:Decode:I:glz ok` | `glz_decoder.cpp:Decode:E:glz failed` | GLZ |
| Cairo 渲染 | `red_window.cpp:DrawImage:I:cairo draw ok` | `red_window.cpp:DrawImage:E:cairo draw failed` | X11 Cairo，OpenGL 不可用降级到此 |
| OpenGL 渲染 | `platform.cpp:GlDraw:I:gl draw ok` | `platform.cpp:GlDraw:E:gl draw failed` | X11 OpenGL |
| 多屏 | `display_manager.cpp:InitMonitors:I:monitors ok` | `display_manager.cpp:InitMonitors:E:monitors failed` | 失败单屏运行 |
| SGAX 初始化 | `sgax_wrapper.cpp:InitSGAX:I:sgax init ok` | `sgax_wrapper.cpp:InitSGAX:E:sgax init failed` | 8888，失败降级 2D SPICE |
| SGAX2 | `sgax_wrapper.cpp:InitSGAX2:I:sgax2 init ok` | `sgax_wrapper.cpp:InitSGAX2:E:sgax2 init failed` | 新一代 |
| GL 通道 | `sgax_wrapper.cpp:GlChannel:I:gl channel ok` | `sgax_wrapper.cpp:GlChannel:E:gl channel failed` | gl |
| H264 解码 | `mix_decoder.cpp:Decode:I:mix264 ok` | `mix_decoder.cpp:Decode:E:mix264 failed` | mix264/hedc，失败回退 JPEG/GLZ/QUIC |
| RDP GDI | `xf_gdi.c:xf_gdi_init:I:gdi init ok` | `xf_gdi.c:xf_gdi_init:E:gdi init failed` | FreeRDP Sbc1 |
| RDP GFX | `xf_gfx.c:xf_gfx_init:I:gfx init ok` | `xf_gfx.c:xf_gfx_init:E:gfx init failed` | RDP 10，失败降级 GDI 软渲染 |
| 水印渲染 | `watermark.cpp:DrawWatermark:I:draw ok` | `watermark.cpp:DrawWatermark:E:draw failed` | 防截屏 |

### 3.11.14 键盘输入（inputs_channel / dvc_ime / xf_keyboard）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 按键事件 | `inputs_channel.cpp:OnKeyPress:I:key press` | `inputs_channel.cpp:OnKeyPress:W:key send failed` | TGS |
| NGS 键盘 | `xf_keyboard.c:xf_key_press:I:key ok` | `xf_keyboard.c:xf_key_press:W:key failed` | FreeRDP |
| 输入法 | `dvc_ime.cpp:OnImeCommit:I:ime commit ok` | `dvc_ime.cpp:OnImeCommit:E:ime commit failed` | 中文输入，失败降级英文 |
| 修饰键 | `inputs_channel.cpp:OnModifier:I:modifier ok` | - | Shift/Ctrl/Alt |

> **降级**：键盘布局自动检测 X11 映射；IME 失败降级英文；FlowCtrlMgr 动态调整发送频率。

### 3.11.15 鼠标输入（inputs_channel / cursor_channel / xf_input）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 移动 | `inputs_channel.cpp:OnMotion:I:motion ok` | `inputs_channel.cpp:OnMotion:W:motion failed` | TGS |
| 按键 | `inputs_channel.cpp:OnMouseButton:I:button ok` | `inputs_channel.cpp:OnMouseButton:W:button failed` | TGS |
| NGS 输入 | `xf_input.c:xf_input_event:I:input ok` | `xf_input.c:xf_input_event:W:input failed` | FreeRDP |
| 光标同步 | `cursor_channel.cpp:OnCursor:I:cursor ok` | `cursor_channel.cpp:OnCursor:E:cursor failed` | cursor，失败用客户端模拟 |
| 光标隐藏 | `cursor_channel.cpp:HideCursor:I:hide ok` | - | 无光标模式 |

> **降级**：FlowCtrlMgr 合并移动事件降低卡顿；NGS 触摸事件映射到鼠标。

### 3.11.16 音频播放（playback_channel / playback_pulse / rdpsnd）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 通道建立 | `playback_channel.cpp:connect:I:playback ok` | `playback_channel.cpp:connect:E:playback failed` | TGS/SDX |
| 数据解码 | `playback_channel.cpp:OnData:I:decode ok` | `playback_channel.cpp:OnData:E:decode failed` | PCM/H264，失败丢当前帧 |
| PulseAudio | `playback_pulse.cpp:PulsePlay:I:pulse play ok` | `playback_pulse.cpp:PulsePlay:E:pulse play failed` | X11，不可用降级 ALSA |
| ALSA | `playback_alsa.cpp:AlsaPlay:I:alsa play ok` | `playback_alsa.cpp:AlsaPlay:E:alsa play failed` | 备选 |
| Sbc1 音频 | `rdpsnd.c:rdpsnd_play:I:play ok` | `rdpsnd.c:rdpsnd_play:E:play failed` | NGS |

> **降级**：PulseAudio 不可用降级 ALSA；解码失败丢帧继续；缓冲区溢出动态调整避免断音。

### 3.11.17 音频录制（record_channel / record_pulse / audin）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 通道建立 | `record_channel.cpp:connect:I:record ok` | `record_channel.cpp:connect:E:record failed` | TGS/SDX |
| PulseAudio 采集 | `record_pulse.cpp:PulseRecord:I:record ok` | `record_pulse.cpp:PulseRecord:E:record failed` | X11，不可用降级 ALSA |
| ALSA 采集 | `record_alsa.cpp:AlsaRecord:I:record ok` | `record_alsa.cpp:AlsaRecord:E:record failed` | 备选 |
| 数据发送 | `record_channel.cpp:SendData:I:send ok` | `record_channel.cpp:SendData:E:send failed` | TGS，失败本地缓冲等重连 |
| Sbc1 录音 | `audin/audin.c:audin_record:I:record ok` | `audin/audin.c:audin_record:E:record failed` | NGS |

> **降级**：采集权限拒绝提示用户授权麦克风。

### 3.11.18 USB 映射（USBService / usbredir / usbip / usbmagic / libusbmagic）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 设备检测 | `USBService.cpp:OnUsbEvent:I:usb detected` | `USBService.cpp:OnUsbEvent:W:usb not supported` | udev，不支持 vdi_tray 提示 |
| 重定向 | `usbredir_channel.cpp:AttachUsb:I:attach ok` | `usbredir_channel.cpp:AttachUsb:E:attach failed` | TGS，失败重试 2 次后释放本地 |
| USB/IP 传输 | `usbipd.cpp:ExportDevice:I:export ok` | `usbipd.cpp:ExportDevice:E:export failed` | vdi_usbip，通道断开 vdi_super_agent 重启 |
| usbmagic | `usbmagicd.cpp:RedirectUsb:I:redirect ok` | `usbmagicd.cpp:RedirectUsb:E:redirect failed` | vdi_usbmagic |
| libusbmagic | `libusbmagic_redir.cpp:Redirect:I:redirect ok` | `libusbmagic_redir.cpp:Redirect:E:redirect failed` | 重定向库 |
| 映射控制 | `libusbmagic_map_control.cpp:MapDevice:I:map ok` | `libusbmagic_map_control.cpp:MapDevice:E:map failed` | 映射控制 |
| NGS USB | `urbdrc/urbdrc.c:urbdrc_init:I:urbdrc ok` | `urbdrc/urbdrc.c:urbdrc_init:E:urbdrc failed` | Sbc1 |
| 事件上报 | `AdeskClient.cpp:HandlerUSBMapEventReport:I:report ok` | `AdeskClient.cpp:HandlerUSBMapEventReport:E:report failed` | 上报 VDC |
| 权限控制 | `AdeskClient.cpp:SetDiskMapRight:I:set right ok` | `AdeskClient.cpp:SetDiskMapRight:E:set right failed` | 磁盘映射权限 |

> **降级**：端口占用自动选空闲端口；重定向失败 2 次后释放到本地。

### 3.11.19 虚拟打印（dvc_printer + CUPS）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 通道建立 | `dvc_printer.cpp:connect:I:printer ok` | `dvc_printer.cpp:connect:E:printer failed` | TGS/SDX |
| 任务接收 | `dvc_printer.cpp:OnJob:I:job recv` | `dvc_printer.cpp:OnJob:E:job failed` | 任务 |
| CUPS 打印 | `dvc_printer.cpp:CupsPrint:I:cups print ok` | `dvc_printer.cpp:CupsPrint:E:cups print failed` | CUPS，不可用缓存任务重启 CUPS 重试 |
| NGS 打印 | `printer/printer.c:printer_print:I:print ok` | `printer/printer.c:printer_print:E:print failed` | Sbc1 |

> **降级**：打印机未配置提示安装；打印数据损坏丢当前任务。

### 3.11.20 剪贴板复制（dvc_rvlclip / xf_cliprdr）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 通道建立 | `dvc_rvlclip.cpp:connect:I:clip ok` | `dvc_rvlclip.cpp:connect:E:clip failed` | TGS/SDX，策略禁用记 `policy disabled` |
| 文本同步 | `dvc_rvlclip.cpp:OnText:I:text sync ok` | `dvc_rvlclip.cpp:OnText:E:text sync failed` | 文本 |
| 图像同步 | `dvc_rvlclip.cpp:OnImage:I:image sync ok` | `dvc_rvlclip.cpp:OnImage:E:image sync failed` | 图像 |
| NGS 剪贴板 | `xf_cliprdr.c:cliprdr_sync:I:sync ok` | `xf_cliprdr.c:cliprdr_sync:E:sync failed` | Sbc1 |

> **降级**：数据过大分块传输，超过 10MB 拒绝；格式不支持仅同步文本。

### 3.11.21 磁盘映射（dvc_rvldisk / drive）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 通道建立 | `dvc_rvldisk.cpp:connect:I:disk ok` | `dvc_rvldisk.cpp:connect:E:disk failed` | TGS/SDX，策略禁用不建立 |
| 目录映射 | `dvc_rvldisk.cpp:MapDir:I:map ok` | `dvc_rvldisk.cpp:MapDir:E:map failed` | 本地目录，失败保留只读 |
| 权限设置 | `AdeskClient.cpp:SetDiskMapRight:I:right ok` | `AdeskClient.cpp:SetDiskMapRight:E:right failed` | 读写权限，拒绝提示授权 |
| NGS 驱动 | `drive/drive.c:drive_map:I:map ok` | `drive/drive.c:drive_map:E:map failed` | Sbc1 |
| 桌面同步 | `dvc_rvlxdesk.cpp:SyncDesk:I:sync ok` | `dvc_rvlxdesk.cpp:SyncDesk:E:sync failed` | 桌面 |
| Shell 同步 | `dvc_rvlxshell.cpp:SyncShell:I:sync ok` | `dvc_rvlxshell.cpp:SyncShell:E:sync failed` | Shell |

### 3.11.22 常见问题 → 目标日志快速定位表

| 问题现象 | 优先查看日志 / 模块 | 关键字 |
|---------|-------------------|--------|
| 连不上 VDC / 反复重启 | vdi_client.log（`TcmgrdWorker`、`AdeskClient`） | `connect to vdc failed`、`tccm handshake failed`、`ssl connect failed`、`route empty`、`heartbeat timeout`、`version mismatch` |
| 升级失败 | vdi_update.log + vdi_client.log（`Update.cpp`、`AdeskClient`） | `download failed`、`apt install failed`、`installer failed`、`tray not running` |
| 登录失败 / 认证异常 | vdi_login_client.log + vdi_client.log（`rsaencryptutility`、`localwebrequester`、`AdeskClient`、各 `*authdialog`） | `rsa encrypt failed`、`login request failed`、`twfid invalid`、`sms/totp/hardid/token/ukey auth failed`、`udm auth failed` |
| 资源列表为空 / 加载失败 | vdi_client.log（`AdeskClient`、`configdata`） | `query res failed`、`parse failed`、`save failed`、`bar not running` |
| Linux VM 打不开 | vdi_client.log + vdi_session.log（`SessionManager`、`red_client`、`red_channel`、`display_channel`） | `vm power off`、`vm start failed`、`fork failed`、`spice connect failed`、`main channel failed`、`display channel failed` |
| Windows VM 打不开 / 3D 异常 | vdi_session.log（`sgax_wrapper`、`mix_decoder`、`glz_decoder`） | `sgax init failed`、`mix264 init failed`、`glz init failed`、`fallback to 2d` |
| Sbc1 远程应用异常 | rapp_session.log + vdi_client.log（`xf_client`、`xf_rail`、`sbc_widget_mgr`、`sbc_taskbar`） | `rdp connect failed`、`rail init failed`、`widget mgr init failed`、`taskbar init failed` |
| Sbc2 远程应用异常 | vdi_session.log + vdi_client.log（`sdxd_wrapper`、`virtual_application`、`vapp_border`） | `sdx connect failed`、`vapp init failed`、`border init failed` |
| PC 工作站异常 / UPM 漫游失败 | vdi_session.log（`application`、`sdxd_wrapper`） | `sdx connect failed`、`upm sync failed` |
| 会话反复重连 / 重连失败 | vdi_session.log / rapp_session.log（`red_client`、`red_channel`、`xf_client`） | `disconnected`、`reconnect failed`、`channel recover failed` |
| 黑屏 / 花屏 / 解码异常 | vdi_session.log（`display_channel`、`mjpeg_decoder`、`glz_decoder`、`mix_decoder`、`sgax_wrapper`）+ rapp_session.log（`xf_gdi`、`xf_gfx`） | `decode failed`、`mjpeg failed`、`glz failed`、`mix264 failed`、`sgax init failed`、`gfx init failed` |
| 多屏 / 显示器异常 | vdi_session.log（`display_manager`） | `monitors failed` |
| 水印异常 | vdi_session.log（`watermark`） | `draw failed` |
| 键盘按键丢失 / 输入法异常 | vdi_session.log（`inputs_channel`、`dvc_ime`）+ rapp_session.log（`xf_keyboard`） | `key send failed`、`ime commit failed` |
| 鼠标卡顿 / 光标异常 | vdi_session.log（`inputs_channel`、`cursor_channel`）+ rapp_session.log（`xf_input`） | `motion failed`、`button failed`、`cursor failed` |
| 声音没声音 | vdi_session.log（`playback_channel`、`playback_pulse`、`playback_alsa`）+ rapp_session.log（`rdpsnd`） | `playback failed`、`decode failed`、`pulse play failed`、`alsa play failed`、`play failed` |
| 录不了音 | vdi_session.log（`record_channel`、`record_pulse`、`record_alsa`）+ rapp_session.log（`audin`） | `record failed`、`pulse record failed`、`alsa record failed`、`send failed`、`audin_record failed` |
| USB 设备映射不上 | libusbmagic_redir.log + libusbmagic_map_control.log + vdi_usbip.log + usbmagicd.log + vdi_session.log + vdi_client.log（`USBService`、`usbredir_channel`、`usbipd`、`usbmagicd`、`libusbmagic_*`） | `usb not supported`、`attach failed`、`export failed`、`redirect failed`、`map failed`、`urbdrc failed`、`report failed`、`set right failed` |
| 虚拟打印失败 | vdi_session.log（`dvc_printer`）+ rapp_session.log（`printer`） | `printer failed`、`job failed`、`cups print failed`、`print failed` |
| 剪贴板不同步 | vdi_session.log（`dvc_rvlclip`）+ rapp_session.log（`xf_cliprdr`） | `clip failed`、`text sync failed`、`image sync failed`、`sync failed`、`policy disabled` |
| 磁盘映射失败 | vdi_session.log（`dvc_rvldisk`、`dvc_rvlxdesk`、`dvc_rvlxshell`）+ rapp_session.log（`drive`）+ vdi_client.log（`AdeskClient`） | `disk failed`、`map failed`、`right failed`、`drive_map failed`、`sync failed` |
| 进程崩溃 / 守护异常 | vdi_super_agent.log + vdi_client.log + vdi_session.log + bugreport/* | `crash`、`signal`、`backtrace`、`SIGSEGV`、`SIGABRT`、`coredump`、`oom` |
| 内核 / 系统异常 | kern.log + system.log | `kernel`、`oom`、`segfault`、`driver`、`service` |
| 网络延时 / 心跳异常 | NetStatus/<日期> + vdi_client.log + vdi_session.log | `network`、`latency`、`ping`、`timeout`、`heartbeat` |
| WebUI 代理 / 浏览器扩展异常 | vdi_webui_agent.log + vdi_super_agent.log | `agent`、`webui`、`proxy`、`cert check warning` |
| 托盘 / 侧边栏 UI 异常 | vdi_tray.log + vdi_login_client.log + vdi_bar.log | `tray not running`、`ui`、`tittlebar`、`setupUI` |

## 4. 错误日志白名单

| 错误关键字/错误码 | 出现日志 | 原因说明 | 是否可忽略 |
|---|---|---|---|
| setupUI:setup tittlebar ui success. | vdi_login_client.log | UI 初始化成功的提示日志，非错误（源文档示例日志） | 是 |
| read monitor config fail!! | vdi_session.log | 读取显示器配置失败，通常为首次启动或无外接显示器时的提示，可忽略 | 是 |
| network latency sample empty | NetStatus/<日期> | 网络延时采样为空，常见于会话刚启动尚未采集到样本 | 是 |
| usb device not found | libusbmagic_map_control.log / vdi_usbip.log | 未发现指定 usb 设备，常见于设备已拔出或被其他进程占用 | 是 |
| cert check warning | vdi_super_agent.log / vdi_webui_agent.log | 证书检查警告，常见于自签证书或时间未同步场景 | 是 |
| `no agent running, display options have been ignored` | red_client 日志（`red_client.cpp`） | 桌面内 agent 未启动，显示参数被忽略 | 视场景 |
| `the device arrived or redir by navbar after the hotplug mask was set, ignore` | usb_redirector 日志（`usb_redirector_manager.cpp`） | 热插拔屏蔽窗口内到达的设备被忽略 | 是 |
| `device unmapping after the hotplug mask was set, ignore` | usb_redirector 日志 | 同上，屏蔽窗口内拔除事件被忽略 | 是 |
| `LOG_WARN type:%d, already has or size :%d` | x11 platform 日志（`x11/platform.cpp`） | 同类型窗口/尺寸已存在，不重复创建 | 是 |
| `unsupported cursor type %d` | x11 platform 日志 | 光标类型不支持，保留原光标 | 是 |
| `connect to host timeout:%u` | srap_tcp 日志（`transport/srap_tcp.cpp`） | 连接超时；出现后客户端会按重连策略重试 | 视场景 |
| `link_types SRAP_LINK_TYPE_VDC_PROXY_SDT is not supported, use ..._TCP` | srap_transport 日志 | 链路类型降级为 TCP，属协商结果 | 是 |

## 5. 分析工具（可选）

linux 客户端无独立分析工具，按本知识库 §3 关键日志 + §4 白名单人工分析即可。如需打包上报，可使用 `bugreport` 目录下的日志快照（由客户端问题上报功能生成）。
