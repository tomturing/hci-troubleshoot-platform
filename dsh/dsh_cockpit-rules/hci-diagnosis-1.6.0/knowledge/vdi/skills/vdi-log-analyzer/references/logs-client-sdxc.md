# sdxc客户端 日志知识库

> 本文档由平台架构文档 `references/client-platform-sdxc.md` 的"日志文件"章节抽取并补充而成；
> §3.7 业务链路关键节点日志依据 `references/client-sdxc-业务流程.md`（VDI5.9.8，源码核对）整合。
> 用途：指导 LLM 在排障时按本端类型分析问题相关日志。

> **重要事实**：sdxc 客户端基于 **VDI5.9.8 全新 C++/Qt/QML 多进程微服务架构**（替代 VDI5.9.6R1 SangforCSClient，sdx-net/sdx-disp 已废弃）。**多进程**：`sdxc_launcher`（启动器，单实例锁）→ `sdxc_agent.exe`（oatpp HTTP server + USBKey，守护进程）→ `sdxc_client.exe`（Qt/QML UI 主进程）→ `sdxc_service.dll`（CSdxcPlugin 插件架构，14 个插件 Vdc/VdcAuth/VdcCore/TcpLongTcmg/VdcLineChoose/ProtocolAssistantHttp/Tcp/Config/SafeCheck/Shared/Passive/ShortcutMgr/AtrustOnlineMonitor/Theme）+ `sdxc_monitor`（看门狗，IPC Bus `ipc://bus_sdxc_monitor_<pid>`）+ `sdxc_share_printer`（PDF 重定向）+ `sdxc_client_proxy`（旧 Atrust HTTP 代理）+ `vdi_webui_agent`（UNIX 域套接字 `/run/sangfor/vdiclient/vdi_webui_agent.sock`）+ `sdxc_resource_launcher`（sbc2/pc 资源拉起）+ `sdxc_link`（会话子进程动态库 sdxc_link.dll/.so/.dylib，IPC Bus `ipc://bus_sdxc_link_<pid>`）+ `sdxc-update-qt`（升级 UI 子进程）+ `sdxc-cfgtool`（配置工具）+ `sdxc-uninstall-qt`（卸载）+ `sdxc_signal`（跨进程信号）。**IPC**：nng（Nanomsg Next Generation，5 种模式，**非 sdx-net/sdx-disp/NGS/TGS/SDX/spice/FreeRDP**）。**日志库**：vdilog（spdlog 封装），5 进程级 logger：`sdxc_client`(20MB) / `sdxc_agent`(10MB) / `sdxc_monitor`(10MB) / `sdxc_update`(10MB) / `sdxc_cfgtool`(10MB)；库级通过 `USING_VDILOG_MODULE` / `USING_VDILOG_MODULE_TAG` / `USING_VDILOG_MODULE_FORCE_CREATE` 注册；level 0-6（trace/debug/info/warn/error/critical/off），默认 2(info)；prelogin 阶段从 VDC 获取 `enableLogEncrypt` 决定是否加密日志。**配置管理**：Protobuf（6 前缀 local./server./user./res./install./module.）。**跨平台**：Windows（MSVC，`%LOCALAPPDATA%/sangfor/vdiclient/log/`）/ Linux（GCC，`~/.config/sangfor/vdiclient/log/`）/ macOS（Clang，`~/Library/Logs/sangfor/vdiclient/`）。

> **TAG 约定**：`sdxc_trace`/`sdxc_debug`/`sdxc_info`/`sdxc_warn`/`sdxc_err`/`sdxc_critical`（sdxc-prefixed 宏，用于 sdxc_client/sdxc_agent/sdxc_service 等默认 logger 模块，如启动停止/认证/资源/会话/配置/主题/快捷方式/SafeCheck/AtrustMonitor）；`vdi_trace`/`vdi_debug`/`vdi_info`/`vdi_warn`/`vdi_err`/`vdi_critical`（vdi-prefixed 宏，用于 servicehost / link / agent / monitor 子模块，如 tcmg 长连接、URL 选择、IPC 转发）；`vdi_infos`（子模块作用域 logger，如 ProtocolAssistantHttp 资源列表解析）。日志格式：含模块名、tag、函数、行号、内容。

## 1. 日志目录结构

> 本节由「1.1 布局树（顶层分区）+ 1.2 目录规则表（行自包含，含完整相对路径）」组成。

源文档 `### 日志目录结构` 子章节未提供目录树代码块（代码块为空），待现场补充。参考模块列表中各模块输出文件名与日志文件列，可按以下规则定位日志。

### 1.1 布局

各平台日志根目录不同，根目录下所有日志文件平铺，无子目录分层（以 spdlog 配置为准）：

```
<日志根目录>/                        # 因平台而异（见 1.2「注意」）
├── sdxc_client.log                  # 客户端主日志（sdxc-service + sdxc-client-qt）
├── sdxc_agent.log                   # 终端 agent 日志（sdxc-agent）
├── sdxc_monitor.log                 # 进程监控日志（sdxc-monitor）
├── sdxc_update.log                  # 升级程序日志（sdxc-update-qt）
├── sdxc_uninstall.log               # 卸载程序日志（sdxc-uninstall-qt）
└── vdiDiagnosisTool.log             # 诊断工具日志（vdiDiagnosisTool）
```

### 1.2 目录规则表

| 目录（完整相对路径） | 日志文件 | 用途 | 读取方式 |
| --- | --- | --- | --- |
| `<日志根目录>/` | sdxc_client.log | 客户端主日志，含 sdxc-service 与 sdxc-client-qt 两个模块的日志输出 | 文本 |
| `<日志根目录>/` | sdxc_agent.log | 终端 agent 日志（sdxc-agent 模块） | 文本 |
| `<日志根目录>/` | sdxc_monitor.log | 进程监控日志（sdxc-monitor 模块） | 文本 |
| `<日志根目录>/` | sdxc_update.log | 升级程序日志（sdxc-update-qt 模块） | 文本 |
| `<日志根目录>/` | sdxc_uninstall.log | 卸载程序日志（sdxc-uninstall-qt 模块） | 文本 |
| `<日志根目录>/` | vdiDiagnosisTool.log | 诊断工具日志（vdiDiagnosisTool 模块） | 文本 |

> 注：日志根目录由 `Utility::System::GetClientDefaultLogPathU8()` 给出（`sdxc/sdxc-log/src/vdilog_spdlog.cpp`），
> 日志文件名由 `SDXC_CLINET_LOG_NAME = "sdxc_client"` 拼出（`sdxc/sdxc-common/SdxcType.h`）。
> 源码树中能确认的落盘位置：
> - **Linux**：`/var/log/sflogs/sdxc_client/`（安装脚本 `sdxc/build/linux/package/vdi_install.sh` 的 `SDXC_CLIENT_LOG_PATH`），
>   采集脚本写 `root_local/`（`collect_sysinfo.sh`、`vdi_icon_install.sh`）。
> - **macOS**：`/Library/Logs/com.sangfor.SangforVDIClient/`（`StartAppShellDef.h` 的 `RVLSESSION_LOG_PATH`、
>   `build/macos/collect-client-mac.sh` 的 `OUTDIR`），按 `$SYS_USER_NAME` 分子目录。
> - **Windows**：清日志时需在文件名前补盘符（`CSdxcGlobalConfig::ClearVdcLogFile`），
>   实际盘符/目录由 `GetClientDefaultLogPathU8()` 在运行时决定，源码树未直接给出常量。

## 2. 日志文件清单

| 日志文件 | 所属模块 | 格式 | 说明 |
|---|---|---|---|
| sdxc_client.log | sdxc-service / sdxc-client-qt | "时间 [pid/tid] 级别 TAG: 日志内容" | 主客户端日志，包含 sdxc-service 与 sdxc-client-qt 两个模块的输出 |
| sdxc_agent.log | sdxc-agent | "时间 [pid/tid] 级别 TAG: 日志内容" | Agent 守护进程日志，提供 HTTP 服务供第三方应用拉起客户端，管理 USB Key 认证，与 service 通过 COM+nng 通信 |
| sdxc_monitor.log | sdxc-monitor | "时间 [pid/tid] 级别 TAG: 日志内容" | 进程监控日志，监控 sdxc-agent、usbmagicd 等子进程存活，定期喂心跳，崩溃后重启 |
| sdxc_update.log | sdxc-update-qt | "时间 [pid/tid] 级别 TAG: 日志内容" | 更新程序日志，记录客户端版本检查、下载、安装、回滚等更新流程 |
| sdxc_uninstall.log | sdxc-uninstall-qt | "时间 [pid/tid] 级别 TAG: 日志内容" | 卸载程序日志，记录客户端卸载流程（组件选择、清理确认、进度显示） |
| vdiDiagnosisTool.log | vdiDiagnosisTool | "时间 [pid/tid] 级别 TAG: 日志内容" | 诊断工具日志，记录系统诊断和修复工具的检测项（注册表、驱动、网络、进程等状态） |

> 日志格式说明：所有 sdxc 系日志统一采用 spdlog（sdxc-log 模块）输出，格式为 `"时间 [pid/tid] 级别 TAG: 日志内容"`，例如 `2026-05-18 15:50:04 [79638/51983] I VdcAuth: logon connect succeed`。其中级别字段常见取值为 `I`（Info）、`W`（Warn）、`E`（Error）、`D`（Debug）。

## 3. 关键日志列表

按问题类别组织（依据源文档 `### 关键日志文件` 表与功能模块概览）。源 `### 关键日志文件` 表将关键日志按客户端日志 / 终端 agent 日志 / 升级日志三类划分，对应分子章节如下：

### 3.1 客户端日志问题
- 日志文件：`sdxc_client.log`（包含 sdxc-service 与 sdxc-client-qt 两模块输出）
- 关键字：`logon`、`auth`、`VdcAuth`、`Vm`、`Sbc`、`Resource`、`UsbCtrl`、`Printer`、`session`、`connect`、`reslist`、`systray`
- 用途：排查客户端主流程问题，覆盖用户认证、虚拟桌面/远程应用连接、资源列表管理、会话状态管理、USB 重定向、共享打印、IPC 通信、系统托盘等

### 3.2 终端 agent 日志问题
- 日志文件：`sdxc_agent.log`（sdxc-agent 模块）
- 关键字：`agentapp`、`agentcore`、`usbkey`、`launcher`、`HTTP`、`token`、`PIN`、`COM`、`nng`
- 用途：排查第三方应用拉起客户端、USB Key 认证与 PIN 码验证、提权进程启动（agentlauncher）、agent 与 service 之间的 COM+nng 通信问题

### 3.3 升级日志问题
- 日志文件：`sdxc_update.log`（sdxc-update-qt 模块）
- 关键字：`update`、`version`、`download`、`install`、`rollback`
- 用途：排查客户端版本检查、下载、安装、回滚等更新流程异常

### 3.4 进程监控与守护问题
- 日志文件：`sdxc_monitor.log`（sdxc-monitor 模块）
- 关键字：`monitor`、`heartbeat`、`restart`、`alive`、`usbmagicd`、`crash`
- 用途：排查 sdxc-agent、usbmagicd 等子进程存活监控、心跳维护与崩溃重启

### 3.5 卸载流程问题
- 日志文件：`sdxc_uninstall.log`（sdxc-uninstall-qt 模块）
- 关键字：`uninstall`、`clean`、`component`、`progress`
- 用途：排查客户端卸载流程，包括组件选择、清理确认、进度显示等

### 3.6 系统诊断问题
- 日志文件：`vdiDiagnosisTool.log`（vdiDiagnosisTool 模块）
- 关键字：`diagnosis`、`registry`、`driver`、`network`、`process`、`DrItem`
- 用途：排查系统诊断和修复工具的检测项执行情况，包括注册表、驱动、网络、进程状态检测

### 3.7 业务链路关键节点日志（按链路索引）

> 本节按 `client-sdxc-业务流程.md` 24 类业务流程梳理关键节点日志，便于排障时按链路快速定位相关日志。
> 资源范围：sdxc_client.log（sdxc_client + sdxc_service 子模块，sdxc_*/vdi_* 宏）/ sdxc_agent.log（sdxc_agent + sdxc_service HTTP/IPC 桥）/ sdxc_monitor.log / sdxc_update.log / sdxc_cfgtool.log。所有日志关键字均源自实际代码 grep，附 `file:line` 行号引用，便于 LLM 精确反查源码。

#### 3.7.1 流程 1：客户端启动与进程拉起

| 节点 | 源码 | 日志关键字 |
|------|------|------------|
| 启动器注册日志器 | `sdxc-launcher/.../SdxcExecuteLauncher.cpp` | `USING_VDILOG_MODULE_FORCE_CREATE(sdxc_launcher, ...)` |
| agent 进程注册日志器 | `sdxc-agent/agentapp/CSdxcAgentApp.cpp` | `USING_VDILOG_MODULE_FORCE_CREATE(sdxc_agent, ...)` |
| client 主进程注册日志器 | `sdxc-client-qt/src/main/main.cpp` | `USING_VDILOG_MODULE_FORCE_CREATE(sdxc_client, ...)` |
| service 初始化 sid 标记 | `sdxc-service/src/CSdxcService.cpp` | `SetLogUserMark(std::to_string(m_nUniqueID).c_str())` |
| 创建 Vdc 插件 | `sdxc-service/src/CSdxcService.cpp` | `m_pPluginVdc = CreateSubPlugin<CSdxcPluginVdc>(this)` |
| 创建 Config 插件 | `sdxc-service/src/CSdxcService.cpp` | `m_pPluginConfig = CreateSubPlugin<CSdxcPluginConfig>(this)` |
| 创建 SafeCheck 插件 | `sdxc-service/src/CSdxcService.cpp` | `m_pPluginSafeCheck = CreateSubPlugin<CSdxcPluginSafeCheck>(this)` |
| 创建 AtrustOnlineMonitor | `sdxc-service/src/CSdxcService.cpp` | `m_pPluginAtrustOnlineMonitor = CreateSubPlugin<SdxcAtrustOnlineMonitor>(this)` |
| 创建 Theme 插件 | `sdxc-service/src/CSdxcService.cpp` | `m_pPluginTheme = CreateSubPlugin<CSdxcPluginTheme>(this)` |
| service stop | `sdxc-service/src/CSdxcService.cpp` | `sdxc_info("sdxcservice stop")` |
| service 已停止 | `sdxc-service/src/CSdxcService.cpp` | `sdxc_info("sdxcservice has stopped already")` |

异常 / 降级：sdxc_client 崩溃 → sdxc_monitor 自动 fork 重启；sdxc_agent 崩溃 → sdxc_monitor 重启，sdxc_client 进入"重连中"；sdxc_service.dll 加载失败 → main.cpp fatal 退出；单实例锁冲突 → 启动器退出不重启；plugin 创建失败 → `Initialize()` 返回 `E_FAIL`。

#### 3.7.2 流程 2：VDC 连接（prelogin → tcmg 长连接）

| 节点 | 源码 | 日志关键字 |
|------|------|------------|
| 发起连接（链路类型） | `sdxc-service/src/CSdxcPluginVdc.cpp` | `sdxc_info("Current vdc link {}(0:VDC_DIRECT, 1:VDC_PORT_MERGE_PROXY, 2:VDC_ASPACE_PROXY).", (int)vdcLinkType)` |
| 连接失败 | `CSdxcPluginVdc.cpp` | `sdxc_err("get connect ret is {}, connect failed.", ret.result)` |
| 解析 selectUrl 失败 | `CSdxcPluginVdc.cpp` | `sdxc_err("UpdateUrlBySelectUrlResponseData fail, responseData: {}", agentRet.responseData)` |
| 网络 404 | `CSdxcPluginVdc.cpp` | `sdxc_err("request url:{}, network error 404", strUrl)` |
| 获取 prelogin 失败 | `CSdxcPluginVdc.cpp` | `sdxc_err("get prelogin data fail")` |
| 启动 before-login 检查 | `CSdxcPluginVdc.cpp` | `sdxc_info("start before-login safe check")` |
| before-login 未通过 | `CSdxcPluginVdc.cpp` | `sdxc_err("before login security check not pass")` |
| 解析 prelogin 失败 | `CSdxcPluginVdc.cpp` | `sdxc_err("parse prelogin data fail")` |
| 收到 logControl | `CSdxcPluginVdc.cpp` | `vdi_info("received logControl {}", logControl)` |
| 解析 log 配置 | `CSdxcPluginVdc.cpp` | `vdi_info("parse log config from prelogin: enableLogEncrypt={}, logLevel={}", ...)` |
| EnableUdm=true → aspace | `CSdxcPluginVdc.cpp` | `sdxc_warn("EnableUdm is true, set serverType is aspace")` |
| EnableUdm=false 但 serverType=aspace | `CSdxcPluginVdc.cpp` | `sdxc_warn("EnableUdm is false, but serverType is aspace, set serverType is normal vdc")` |
| 连接成功（version/serverType） | `CSdxcPluginVdc.cpp` | `sdxc_info("server {}, version {}, serverType: {}", ret.url, ret.version, GetServerTypeName(serverType))` |
| SCC 模式变更 | `CSdxcPluginVdc.cpp` | `sdxc_info("scc mode change {}->{}, reconnect", nSCCOption, nNewSCCOption)` |
| 设置 aspace 代理 | `CSdxcPluginVdc.cpp` | `sdxc_info("set aspace proxy for vdcId={}, proxy={}:{}", ...)` |
| aspace 代理地址获取失败 | `CSdxcPluginVdc.cpp` | `sdxc_warn("failed to get aspace proxy addr, SERVER_ASPACE_VDC")` |
| aspaceVdc 连接尝试 | `CSdxcPluginVdc.cpp` | `sdxc_info("try vdc connect aspaceVdc, lanAddr: {} wanAddr: {}", ...)` |
| AspaceVdcUpdateConfigKeyUrl 失败 | `CSdxcPluginVdc.cpp` | `sdxc_warn("AspaceVdcUpdateConfigKeyUrl fail")` |
| 生成 tcmg 初始化数据失败 | `CSdxcPluginVdc.cpp` | `sdxc_err("GenTcmgInitData fail, adjustUrl: {}", adjustUrl)` |
| 发送 tcmg init 消息 | `CSdxcPluginVdc.cpp` | `sdxc_info("send connect msg to agent, msg:{}", initData)` |
| agent tcmg init 失败 | `CSdxcPluginVdc.cpp` | `sdxc_err("agent init tcmg faild! error {}", res.error())` |
| GetAdjustUrl 成功 | `CSdxcServiceHost.cpp` | `vdi_infos("GetAdjustUrl ok, url: {}, adjustUrl: {}, isDomain: {}, isHttps: {}, needVdcSelect: {}", ...)` |
| SelectVdcLine 取消/失败/成功 | `CSdxcServiceHost.cpp/318/321` | `vdi_infos("select url cancelled, url: {}")` / `vdi_errs("SelectVdcLine fail, url: {}", url)` / `vdi_infos("SelectVdcLine ok, adjustUrl: {}, selectUrl: {}", ...)` |
| 选路并发失败回退 aSpace | `CSdxcServiceHost.cpp` | `sdxc_info("GetSelectUrlConcurrent fail, fallback to aSpace proxy, vdcLinkType: {} (0:VDC_DIRECT, 1:PORT_MERGE_PROXY, 2:ASPACE_PROXY), costTime: {} ms", ...)` |
| 选路并发成功 | `CSdxcServiceHost.cpp` | `sdxc_info("GetSelectUrlConcurrent ok, selectUrlRet: url: {}, urlType: {}, selectUrl: {}, enableUdm: {}, vdcLinkType: {}, costTime: {} ms", ...)` |
| port merge 模式检测 | `CSdxcServiceHost.cpp` | `sdxc_info("port merge mode detected, generate 4-channel urlInfos")` |
| port merge 4 通道（LAN/WAN/AD-proxy LAN/WAN） | `CSdxcServiceHost.cpp/872/882` | `sdxc_info("add m_vdcLanAddr: {}", m_vdcLanAddr)` / `sdxc_info("port merge add AD proxy LAN: {}, acode: {}", ...)` / `sdxc_info("port merge add AD proxy WAN: {}, acode: {}", ...)` |
| AD proxy 域名解析失败 | `CSdxcServiceHost.cpp` | `vdi_errs("AD proxy domain resolve failed: {}", adProxyIp)` |
| 优先 LAN 通道 / 未找到 LAN 用首个成功 | `CSdxcServiceHost.cpp/588` | `vdi_infos("find lan selectUrl result")` / `vdi_infos("cannot find lan selectUrl result, use first success result")` |
| aSpace 无需 tcmg | `CSdxcServiceHost.cpp` | `vdi_info("no need to establish tcmg for aSpace")` |
| logon init 时 tcmg 未连接 | `CSdxcServiceHost.cpp` | `vdi_info("logon init, tcmg is not connect, so do tcmg init.")` |
| tcmg 连接失败 / 等待失败 | `CSdxcServiceHost.cpp/1190` | `vdi_err("tcmg Connect fail!")` / `vdi_err("wait tcmg connect failed. send connect failed to client!")` |
| vdc 连接结束 | `CSdxcServiceHost.cpp` | `vdi_info("vdc connect finished ,get connect ret is {}.", connectRet)` |
| DoTcmgInit 启动 | `CSdxcServiceHost.cpp` | `sdxc_info("DoTcmgInit start, m_InitForceUpdate: {}, timeStamp: {}, needupdate: {}, recover: {}, reconnect: {}", ...)` |
| 取消 tcmg init | `CSdxcServiceHost.cpp` | `sdxc_info("cancel tcmg init")` |

tcmg 长连接握手日志（`CSdxcPluginTcpLongTcmg.cpp`）：

| 节点 | 源码 | 日志关键字 |
|------|------|------------|
| 接收 TCCM 头 | `:33` | `vdi_debug("OnReceiveHeaderTCCM Header -> version={},cmd={},msgid={},size={},status={}", ...)` |
| tcmg 断开 | `:100` | `vdi_warn("tcmg disconnect")` |
| tcmg 错误 | `:107` | `vdi_warn("tcmg error happended")` |
| 握手失败 | `:119` | `vdi_err("shake fail, connect server fail")` |
| 发送 hello 请求 | `:296` | `vdi_info("hello capability = {} size = {} ", capaStr, capSize)` |
| 收到 hello 响应 | `:332` | `vdi_info("recv hello data cmd={},size={}, interval={} vdc_capability=0x{:X} vdc_capability_mask=0x{:X} rand_num={}", ...)` |
| hello 响应校验失败 | `:340` | `vdi_info("check hello respon failed. new_vdc:{} m_connectResult:{}", IsSupportPushMessage(), m_connectResult)` |
| 服务器允许连接 | `:385` | `vdi_info("server allow connect")` |
| 服务器拒绝 | `:389` | `vdi_err("server deny!")` |
| 密码错误 | `:393` | `vdi_err("password is error,stop thread")` |
| IP 冲突 | `:397` | `vdi_err("client connect server ip conflict!")` |
| 用户已在线 | `:401` | `vdi_info("the user is online,not send logon, send get conf")` |
| 未知 hello reply | `:405` | `vdi_err("recv unknow hello reply, error code:{}", code)` |
| 收到 logon 响应 | `:520` | `vdi_info("Response Logon data cmd={},size={}, rep->pkgcount={}", ...)` |
| logon 失败 - tc 用户数达上限 | `:523` | `vdi_err("logon failed, tc user count reach the max")` |
| logon 失败 - 服务器拒绝 | `:531` | `vdi_err("logon failed, server deny")` |
| logon 成功 | `:565` | `vdi_info("recv logon msg, connect server:{} succesful", real_url)` |
| UDM 当前连接断开 | `:579` | `vdi_info("current connect is udm, disconnect the service.")` |
| 心跳发送失败 | `:588` | `vdi_err("send heartbeat fail")` |
| 心跳校验失败 | `:665` | `vdi_err("check heart beat fail.")` |
| 接收非法 cmd | `:712` | `vdi_err("recv invalid cmd: {:#x}", pHeader->cmd)` |
| TCCM 版本/cmd/msgid 不匹配 | `:445/451/457` | `vdi_err("ph->version:{} is not TCCM_MSG_VERSION({})", ...)` 等 |
| 收到推送消息 | `:860` | `vdi_debug("RecvPushMessage type:{} size:{} languageName:{}", ...)` |
| 收到管理员消息 | `:867` | `vdi_info("recv admin msg data:{}", ret[languageName])` |

异常 / 降级：VDC 直接连接失败 + port_merge → 自动回退 aSpace proxy；LAN 通道全失败 → 用首个 WAN；AD proxy 域名解析失败 → 直连/WAN 回退；VDC 证书告警 (`CONN_RET_VDC_CERT_WARN`) → UI 弹框确认；VDC 证书阻断 (`CONN_RET_VDC_CERT_BLOCK`) → 终止；TCCM hello 校验失败 → 根据 `m_connectResult` 决定重连；logon tc 用户数达上限；IP 冲突；aSpace 不建立 tcmg 仅走 HTTP 短连接；prelogin 失败 → UI 提示"VDC 服务异常"；before-login 检查未通过 → 提示具体不通过项；scc mode 变更 → 自动 reconnect；tcmg 心跳超时 → 触发被动注销。

#### 3.7.3 流程 3：VDC 认证（多步链式，15 种认证类型）

| 节点 | 源码 | 日志关键字 |
|------|------|------------|
| 获取 VdcHost | `CSdxcPluginVdcAuth.cpp` | `sdxc_info("GetVdcHost:{}, vdcurl:{}", vdcHost, vdcUrl)` |
| 获取 LoginNames 失败 | `:53` | `sdxc_err("GetLoginNames failed, GetVdcHost:{}, vdcurl:{}, ret:{}", ...)` |
| 证书 LoginNames | `:62` | `sdxc_info("GetCertLoginNames, count:{}, LoginNames: {}", loginNames.size(), loginNamesWithD)` |
| 证书导入失败 | `:228` | `sdxc_err("ImportCert failed, fileUrl:{}, ret: {}", fileUrl, ret)` |
| prelogin 配置获取失败 | `:343` | `sdxc_err("fail get pre login config")` |
| prelogin RSA key 获取失败 | `:409` | `sdxc_err("fail get pre login config for RSA key")` |
| RSA key 同步成功 | `:423` | `sdxc_debug("SyncGetAndSaveRsaKey success, key length: {}", pRepPreLogin->RsaEncryptKey.length())` |
| RSA key 同步失败 | `:704` | `sdxc_err("SyncGetAndSaveRsaKey failed, result: {}", result)` |
| VDC 598 以下不加密密码 | `CSdxcPluginVdc.cpp` | `sdxc_debug("vdc version is below598, no need to encrypt password")` |
| 请求失败 | `CSdxcPluginVdcAuth.cpp` | `sdxc_err("fail request {}", strUrl)` |
| 获取/校验图形码失败 | `:560/608` | `sdxc_err("fail get captcha")` / `sdxc_err("fail verify captcha")` |
| sessionid 为空 | `:664` | `sdxc_err("sessionid is nullptr or an empty string")` |
| 认证成功（含 nextAuth） | `:944` | `sdxc_info("{} auth, result: {}, nextAuth: {}, msg: {}", pAuthType, ret.result, ret.nextAuth, ret.msg)` |
| atrust auth | `:962` | `sdxc_info("code: {}", Utility::String::EncKeyString(code, "", ""))` |
| RADIUS XML 解析失败 | `:1026` | `sdxc_err("parse xml failed, ret: {}", ret)` |
| 证书认证失败 | `:1076` | `sdxc_err("CertAuth failed certUrl:{}, index:{}, username:{}, host:{}, vdcport:{}, aResponse {}, ...)` |
| USBKey PIN 校验 | `:1158` | `sdxc_info("VerifyPIN ret: {}, pin_numbers_left:{}", ret, pin_numbers_left)` |
| USBKey rand 获取失败 | `:1169` | `sdxc_err("get USBKey rand failed， ret:{}", xRet)` |
| USBKey 用户信息 | `:1202` | `sdxc_info("[AUTH]Get USB key user info Name: {}, HMac: {}", usbAuthInfo->username, usbAuthInfo->HMac)` |
| TOTP 参数解析失败 | `:1366/1372/1379/1388` | `sdxc_err("ParseTotpParamResponse Parse doc failed")` 等 |
| auth keep - SN/token 无效 | `:1501/1571` | `sdxc_err("AsyncAuthKeep: SN is empty")` / `sdxc_err("MakeAuthKeepRequestParam: decrypt token failed")` |
| aspace sso auth response 无效 | `:1700` | `sdxc_err("invalid reponse param of aspace sso auth")` |
| serverType 不匹配 aspaceVdc | `:1681` | `sdxc_err("server type is not aspaceVdc, serverType {}", GetServerTypeName(serverType))` |
| FetchAndSaveAuthKeyData 成功 | `CSdxcPluginVdc.cpp` | `sdxc_info("FetchAndSaveAuthKeyData: success, authKeyData length: {}", authKeyData.length())` |
| FetchAndSaveAuthKeyData 回调 client-qt | `CSdxcPluginVdc.cpp` | `sdxc_info("FetchAndSaveAuthKeyData: callback to client-qt, sid: {}, user: {}@{}", sid, username, vdcUrl)` |
| tcmg client auth 结果 | `CSdxcPluginVdc.cpp` | `sdxc_info("tcmg client auth is {}", agentRet.result)` |

15 种认证类型对应 csp 接口（`emAuthType` → `/por/login_*.csp`）：AUTH_PSW→`login_psw.csp`、AUTH_SMS→`login_sms1.csp`、AUTH_HID→`login_hid.csp`、AUTH_USBKEY→`login_usbkey.csp`、AUTH_RADIUS→`login_radius.csp`、AUTH_TOKEN→`login_token.csp`、AUTH_DOMAINSSO→`login_domain_sso.csp`、AUTH_ATRUST→`login_atrust.csp`、AUTH_TOTPTOKEN→`login_totp.csp`、AUTH_EXTERN/thdparty_yunxiu→`api_auth_token_login.csp`、AUTH_CERT→`login_cert.csp` 等，详见源表。

异常 / 降级：RsaEncryptKey 获取失败 → 密码无法加密，认证终止；VDC 5.9.8 以下不加密密码（兼容旧版）；图形码校验失败 → UI 重新输入；sessionid 为空 → "会话失效，请重新登录"；USBKey PIN 错误 → 提示剩余次数；AUTH_RET_CONTINUE 链式认证（nextAuth 决定下一步，如先 RADIUS 后短信）；AUTH_RET_RANDCODE 弹图形码；AUTH_RET_PWDERROR 密码错误；AUTH_RET_CERT_NOTFOUND 证书未找到；AUTH_RET_AUTHTYPE_UNSUPPORT 不支持类型；aSpace sso response 无效；auth keep token 解密失败 → authKeepKey 失效需重新登录。

#### 3.7.4 流程 4：资源列表获取与解析

| 节点 | 源码 | 日志关键字 |
|------|------|------------|
| 请求资源列表 | `CSdxcPluginVdc.cpp` | `sdxc_info("request resource strUrl: {}, serverType: {}", strUrl, GetServerTypeName(serverType))` |
| 资源列表响应 | `:1479` | `sdxc_debug("AsyncGetRcInfos rcUrlPath: {}, response: {}", rcUrlPath, response)` |
| 获取资源列表失败 | `:1485` | `sdxc_err("fail get resource list")` |
| 不支持/隐藏资源数量 | `:1514/1515` | `sdxc_info("m_unSupportedResourceInfo size:{}", m_unSupportedResourceInfo.size())` / `sdxc_info("m_hiddenResourceInfo size:{}", m_hiddenResourceInfo.size())` |
| 用户客户端 conf 失败 | `:861/880/889` | `sdxc_err("fail get user client conf")` / `sdxc_err("response json parse error: {}", e.what())` / `sdxc_err("get user client conf from vdc failed, code {}, msg {}, response {}", ...)` |
| 资源初始化失败 - userKey 缺失 | `:1033` | `sdxc_err("Failed to initialze resource due to unable to get userKey!")` |
| serverType 非法 | `:1069` | `sdxc_err("invlaid serverType: {}", GetServerTypeName(serverType))` |
| AppStack 信息等待成功/超时 | `:1149/1159` | `sdxc_info("wait valid info success, m_strAppStackResName={}, m_nAppStackResId={}", ...)` / `sdxc_err("wait valid appstack info timeout({}second)", nMaxTryTime)` |
| 资源 logo 获取失败 | `:774` | `sdxc_err("fail get resource logo")` |
| Vdc 未找到 - 清理快捷方式 | `:1401` | `vdi_info("Vdc {} not found. Cleaning up all related shortcuts", vdcId)` |
| 资源列表状态通知 | `CSdxcService.cpp` | `sdxc_info("notify resource list status, {}", strMessage.c_str())` |
| nested 资源 | `CSdxcProtocolAssistantHttp.cpp` | `vdi_info("rclist this is nested resource id:{}, name:{}", ri.id, ri.name)` |
| 不支持资源 | `:283` | `vdi_info("rclist unsupport resource id:{}, name:{}", ri.id, ri.name)` |
| 隐藏资源 | `:304` | `vdi_info("rclist hidden resource id:{}, name:{}", ri.id, ri.name)` |
| fake add aspace rcitems | `:353` | `vdi_info("fake add aspace rcitems, count: {}", count)` |
| aspace rclist 不是 JSON | `:442` | `vdi_err("aspace rclist is not json")` |
| aspace rclist code 无效 | `:460` | `vdi_warn("aspace rclist code invalid, site_name: {}, code: {}, err_msg: {}", ...)` |
| ParseAspaceVdcInfo/RcInfo 失败 | `:456/467` | `vdi_warn("ParseAspaceVdcInfo fail")` / `vdi_warn("ParseAspaceRcInfo fail")` |

异常 / 降级：资源列表为空（userKey 过期或权限不足）；nested 资源（sbc2 嵌套，UI 折叠）；不支持资源（客户端版本不支持，UI 隐藏）；隐藏资源（VDC 下发 hidden=true）；aSpace rclist 不是 JSON / code 无效；fake add aspace rcitems - rclist 为空；用户客户端 conf 未初始化；资源初始化失败 - userKey 缺失；serverType 非法；AppStack 信息等待超时；资源 logo 获取失败 → UI 使用默认图标；VDC 切换后清理旧 VDC 快捷方式。

#### 3.7.5 流程 5：会话启动（资源拉起 → sdxc_link 加载 → spice/RDP 通道）

| 节点 | 源码 | 日志关键字 |
|------|------|------------|
| 资源启动入口 | `CSdxcPluginShared.cpp` | `sdxc_info("start resource msg:{}", jsonMsg)` |
| 启动资源 - 消息解析失败 | `CSdxcService.cpp` | `sdxc_err("start resource msg is not json, msg: '{}'", jsonMsg)` |
| 启动资源 resId + resName | `CSdxcService.cpp` | `sdxc_info("start resource resId: {}, strResName: {}", resId, strResName)` |
| 启动 aspace 资源入口 | `CSdxcService.cpp` | `OnPassiveStartResourceUdm(_TyKey key, _TyArg& arg)` |
| 启动 aspace 资源详情 | `CSdxcService.cpp` | `sdxc_info("start aspace resource, sid: {}, accessKey: {}, rid: {}, appFilePath: {}", ...)` |
| 启动 aspace 资源失败 | `CSdxcService.cpp` | `sdxc_err("start aspace resource failed, {}", jsonMsg)` |
| servicehost 转发启动资源 | `CSdxcServiceHost.cpp` | `vdi_info("key {} vdc {} user {} hostUser {} send start resource {} nRet {}", ...)` |
| SBC 资源创建 | `session/CSdxcPluginSbc.cpp` | `sdxc_info("create sbc resource rid {} object {}", m_resInfo.id, (void*)this)` |
| SBC 资源释放 | `:23` | `sdxc_info("release sbc resource rid {} object {}", m_resInfo.id, (void*)this)` |
| SBC 通知会话注销 | `:57` | `sdxc_info("notice session logout rid {} serverid {} object {}", ...)` |
| SBC 启动 - 资源已存在 | `:299` | `sdxc_info("current map exist open resource rid {} serverid {} object {}", ...)` |
| SBC 启动 - 负载均衡切换 | `:324` | `sdxc_info("loadbalance need switch other resource open session")` |
| SBC 启动 - 已存在会话 | `:464` | `sdxc_info("already exist sbc server session for rid {} serverid {}", ...)` |
| SBC 启动 - 会话进程已运行 | `:470` | `sdxc_err("exist session process running for resource {}", GetResourceID())` |
| SBC 启动 - IPC 通道失败 | `:487` | `sdxc_err("fail start sbc ipc channel")` |
| SBC 启动 - 会话进程失败 | `:506` | `sdxc_err("fail start sbc session process")` |
| SBC 查询应用 - 错误码 | `:517` | `sdxc_err("query app errcode:{} errmsg:{}", appInfo.nErrorId, appInfo.szErrMsg)` |
| SBC 查询应用 - 超时 | `:561` | `sdxc_err("query app status timeout")` |
| SBC 启动 - 取消打开 | `:438` | `sdxc_warn("resource cancled open")` |
| SBC 资源从未打开 - 忽略注销 | `:139` | `sdxc_warn("current resource id:{} name:{} never be opened, ignore logout server", ...)` |
| sdxc-link 库类型 | `sdxc-link/doc/kb/外部接入指南.md:13` | `sdxc_link.dll / libsdxc_link.so / sdxc_link.dylib` |

异常 / 降级：资源启动消息不是 JSON；会话进程已运行（同资源已有运行中会话，拒绝重复启动）；SBC IPC 通道失败（sdxc_link 与 sdxc_service 的 Bus 通道连接失败）；SBC 会话进程启动失败（sdxc_resource_launcher 拉起失败）；应用查询超时；负载均衡切换；aspace 资源启动失败；资源取消打开；资源从未打开 - 忽略注销。

#### 3.7.6 流程 6：aTrust 拉起 VDI 客户端

| 节点 | 源码 | 日志关键字 |
|------|------|------------|
| aTrust 接口定义 | `sdxc-common/CommonDefine.h-19` | `ATRUSTCHECKRELOGIN` / `STARTVDICLIENTANDAUTHATRUST` / `QUERYAUTHRESULT` / `ATRUSTCHECKLOGOUT` |
| 注销入口 Logout | `CSdxcServiceHost.cpp` | `int CSdxcServiceHost::Logout(const std::string& strLogoutType)` |
| 注销 nng 失败 | `:1707` | `vdi_err("logout send nng message fail!")` |
| 注销完整日志 | `:1711` | `vdi_info("key {} vdc {} user {} hostUser {} send logout {} nRet {}", ...)` |
| OnTcmgLogout 入口 | `:1393` | `_TyResult CSdxcServiceHost::OnTcmgLogout(_TyKey key, _TyArg& arg)` |
| OnTcmgLogout 日志 | `:1395` | `vdi_info("OnTcmgLogout key {}", m_strKey)` |
| OnTcmgLogout 设置状态 | `:1398` | `m_nLoginStatus = LoginStatus::HasLogout;` |
| TCCM 长连接安全退出 | `:1418` | `vdi_info("Safe Quit of Tcmg Long Connection")` |
| 第三方注销消息 | `CSdxcPluginShared.h` | `MSG_AGENT_PASSIVE_THIRDPARTY_LOGOUT` |

异常 / 降级：aTrust 拉起失败（参数缺失或 serverAddr 无效 → 4xx）；认证结果查询超时（aTrust 持续 PENDING，直到用户在 Qt 端完成或取消）；aTrust 注销失败（nng 消息发送失败，可能 sdxc_service 进程已退出）；aTrust 重登录（ATRUSTCHECKRELOGIN 检查会话状态，已登录则直接返回成功）；aTrust 注销通知未到（TCCM 心跳超时被动注销）。

#### 3.7.7 流程 7：UDM 接入

| 节点 | 源码 | 日志关键字 |
|------|------|------------|
| EnableUdm=true 强制 aspace | `CSdxcPluginVdc.cpp` | `sdxc_warn("EnableUdm is true, set serverType is aspace")` |
| EnableUdm=false 修正 serverType | `:402` | `sdxc_warn("EnableUdm is false, but serverType is aspace, set serverType is normal vdc")` |
| preLogin UDM/Daas 信息 | `CSdxcPluginVdcAuth.cpp` | `sdxc_info("preLogin SetSmsInterval {}, SmsValidityPeriod:{}, linuxClientVer: {}, EnableUdm: {}, EnableDaas: {}", ...)` |
| UDM 资源启动入口 | `CSdxcService.cpp` | `OnPassiveStartResourceUdm(_TyKey key, _TyArg& arg)` |
| UDM 资源启动详情 | `CSdxcService.cpp` | `sdxc_info("start aspace resource, sid: {}, accessKey: {}, rid: {}, appFilePath: {}", ...)` |
| STARTREMOTESESSIONUDM 接口字符串 | `CommonDefine.h` | `STARTREMOTESESSIONUDM="UDM"` |
| aspaceVdc 地址无效 | `CSdxcPluginVdc.cpp` | `sdxc_err("invalid aspaceVdc addr, lanAddr and wanAddr is empty")` |

异常 / 降级：prelogin 未返回 EnableUdm（保持当前 serverType 走普通 VDC）；EnableUdm=true 但 serverType 非 aspace → 强制修正；aspace proxy 获取失败 → 直连回退；aspaceVdc 地址全空；UDM 资源启动消息异常。

#### 3.7.8 流程 8：AppStack 软件库录制

| 节点 | 源码 | 日志关键字 |
|------|------|------------|
| AppStack 信息设置 | `CSdxcService.cpp` | `OnPassiveSetAppStackInfo(_TyKey key, _TyArg& arg)` |
| AppStack 设置 RcInfo | `CSdxcService.cpp` | `m_pPluginVdc->SetAppStackRcInfo(resId, strResName)` |
| AppStack RcId 设置 - bad cast | `CSdxcService.cpp` | `sdxc_err("set appstack rcid msg, bad any cast catch {}", e.what())` |
| AppStack RcId 设置 - 日志 | `CSdxcService.cpp` | `sdxc_info("set appstack rcid, {}", strMessage.c_str())` |
| SetAppStackRcInfo 实现 | `CSdxcPluginVdc.cpp` | `void CSdxcPluginVdc::SetAppStackRcInfo(int nRcId, const std::string& strRcName)` |
| WaitAppStackInfo 等待成功 | `CSdxcPluginVdc.cpp` | `sdxc_info("wait valid info success, m_strAppStackResName={}, m_nAppStackResId={}", ...)` |
| WaitAppStackInfo 等待超时 | `CSdxcPluginVdc.cpp` | `sdxc_err("wait valid appstack info timeout({}second)", nMaxTryTime)` |
| SM_SET_APPSTACK_RCID / SM_PASSIVE_SET_APPSTCK_INFO / MSG_AGENT_SET_APPSTACK_INFO / MSG_CLIENT_SET_APPSTACK_RCID | `CSdxcService.h/100` / `CSdxcPluginShared.h/58` | AppStack 消息 ID 定义 |
| AppStack 启动资源完成 | `global/CSdxcGlobalShared.cpp` | `vdi_info("StartResource vmId={} vmName={} strResult={}", strVmId, strVmName, strResult)` |
| AppStack authmode 判定 | `session/CSdxcPluginVm.cpp/1114` | `if (GetService()->GetAuthMode() == "appstack")` / `if (GetService()->GetConfig()->GetUserName() == "$admin" || GetService()->GetAuthMode() == "appstack")` |

异常 / 降级：AppStack 等待超时（录制信息未在超时内到达，资源不显示或显示空）；AppStack RcId 设置异常（消息类型转换失败）；AppStack authmode 错误（非 appstack 模式但走了 appstack 路径 → 回退）；AppStack 启动资源失败（VDC 拒绝 vmId/vmName 对应的虚拟机）；录制用户非 admin（普通用户走标准应用启动）。

#### 3.7.9 流程 9：第三方接入（Thdparty 11 命令）

11 个 Thdparty 命令处理函数（`CSdxcGlobalShared`）：`THDPARTYCHECKALIVE/GETTOKEN/CHECKRELOGIN/LOGIN/QUERYLOGIN/CHECKUPDATE/UPDATECONTROL/CHECKUPDATEPROGRESS/STARTRESOURCE/LOGOUT/QUERYLOGOUT`。

| 节点 | 源码 | 日志关键字 |
|------|------|------------|
| Thdparty 消息派发器初始化 | `global/CSdxcGlobalShared.cpp` | `m_thpartyMsgHandlerMapGS[THDPARTYSTARTRESOURCE] = &CSdxcGlobalShared::ProcThdpartyStartResource` |
| Thdparty 启动资源入口 | `global/CSdxcGlobalShared.cpp` | `ProcThdpartyStartResource(const std::string& strParams, std::string& strResult)` |
| ThdpartyYunxiu 参数无效 | `CSdxcPluginVdcAuth.cpp` | `sdxc_err("invalid thdparty-yunxiu auth param")` |
| Thdparty 参数无效 | `:151` | `sdxc_err("invalid thdparty auth param")` |
| Thdparty 认证 CSP 路径 | `CSdxcPluginVdcCore.h` | `PATH_AUTH_THDPARTY_YUNXIU = "/por/api_auth_token_login.csp"` |
| Thdparty-yunxiu 模式判定 | `CSdxcServiceHost.cpp` | `if (m_strMode != "thdparty-yunxiu" && !strUsername.empty())` |
| Thdparty 消息判定 / 派发器初始化 | `global/CSdxcGlobalShared.h/679` | `bool IsThdpartyMsg(const std::string& request)` / `void InitThdpartyMsgHandlerMap()` |
| 第三方注销消息 | `CSdxcPluginShared.h` | `MSG_AGENT_PASSIVE_THIRDPARTY_LOGOUT` |

异常 / 降级：Thdparty 认证参数无效（拒绝请求）；Thdparty 启动资源失败（第三方平台显示错误）；Thdparty 登出消息丢失（nng 发送失败，第三方平台需重试）；未注册的 Thdparty 命令（`IsThdpartyMsg` 返回 false，走标准 webagent 流程）；云休模式 - 空 username（yunxiu 模式允许空 username，其他模式要求非空）。

#### 3.7.10 流程 10：升级流程（sdxc-update-qt + 组件升级）

| 节点 | 源码 | 日志关键字 |
|------|------|------------|
| UPDATER 命令枚举 | `SdxcInterfaceType.h-174` | `UPDATER_CMD_CHECK_UPDATE/DOWNLOAD_START/DOWNLOAD_STOP/INSTALL_START/NOTIFY_INFO/USER_CLICK_LATER` |
| UPDATER 消息枚举 | `SdxcInterfaceType.h-179` | `UPDATER_MSG_VERSION_STATUS/DOWNLOAD_STATUS/INSTALL_STATUS` |
| UPDATER 状态枚举 | `SdxcInterfaceType.h-185` | `UPDATER_STATE_NOT_UPDATE_NOW/NEED_UPDATE_NOW/UPDATING/UPDATE_FAILED` |
| 升级失败 - 重新检查 | `global/CSdxcGlobalShared.cpp` | `if (state == UPDATER_STATE_UPDATE_FAILED)` |
| 升级中 - 资源启动拦截 | `global/CSdxcGlobalShared.cpp/4311` | `if (state == UPDATER_STATE_UPDATING)` |
| 升级状态分发 - 不需要/失败 | `global/CSdxcGlobalShared.cpp/4933` | `if (state == UPDATER_STATE_NOT_UPDATE_NOW)` / `else if (state == UPDATER_STATE_UPDATE_FAILED)` |
| 升级中 / 用户暂不更新 - 拦截 | `global/CSdxcGlobalShared.cpp/5796` | `if (state == UPDATER_STATE_UPDATING || CSdxcGlobalUpdater::GetInstance()->GetIsUserClickUpdateLater())` |
| 组件升级 - components 数组 | `sdxc/doc/specs/component_upgrade/design/API_design.md` | `组件状态通知消息格式（扩展 UPDATER_MSG_VERSION_STATUS）` |

异常 / 降级：升级失败 - 重新检查（触发重新检查或退出）；升级中 - 资源启动拦截（提示用户先完成升级）；用户暂不更新（`UPDATER_CMD_USER_CLICK_LATER` 设置 `IsUserClickUpdateLater=true`，下次启动再检查）；组件升级 - 单组件失败（`components` 数组每个组件独立状态，部分失败不影响整体）；下载停止（用户主动取消）；语言变更 / PID 通知（`UPDATER_CMD_NOTIFY_INFO` 通知 sdxc-update-qt 子进程当前语言和父进程 PID）。

#### 3.7.11 流程 11：注销流程（多入口注销）

| 节点 | 源码 | 日志关键字 |
|------|------|------------|
| Logout 入口 | `CSdxcServiceHost.cpp` | `int CSdxcServiceHost::Logout(const std::string& strLogoutType)` |
| Logout nng 发送 / 失败 / 完整日志 | `:1705/1707/1711` | `Send(MSG_AGENT_PASSIVE_THIRDPARTY_LOGOUT, m)` / `vdi_err("logout send nng message fail!")` / `vdi_info("key {} vdc {} user {} hostUser {} send logout {} nRet {}", ...)` |
| SM_TCMG_LOGOUT 消息 / Handler | `CSdxcServiceHost.h/102` | `SM_TCMG_LOGOUT` / `XMESSAGE_HANDLER(SM_TCMG_LOGOUT, OnTcmgLogout)` |
| OnTcmgLogout 关键日志 | `CSdxcServiceHost.cpp` | `vdi_info("OnTcmgLogout key {}", m_strKey)` |
| TCCM 长连接安全退出 | `:1418` | `vdi_info("Safe Quit of Tcmg Long Connection")` |
| 延迟重连 - 下次注销时启动 | `:2442/2549` | `vdi_info("delay reconnect vdc tcmgrd, recover and next logout time to start")` |
| TCMG_LOGOUTUSER 命令/转发 | `CSdxcPluginTcpLongTcmg.cpp/875` | `case TCMG_LOGOUTUSER:` / `GetParent<CSdxcServiceHost>()->GetShared()->Send(MSG_AGENT_PASSIVE_LOGOUT, m);` |
| timequery ack 超时注销 | `:1753` | `vdi_warn("timequery ack timout logout user")` |
| timequery ack 退出注销 | `:1767` | `vdi_info("timequery ack exit logout user")` |
| MSG_CLIENT_TCMG_LOGOUT / MSG_AGENT_PASSIVE_LOGOUT / MSG_AGENT_PASSIVE_THIRDPARTY_LOGOUT | `CSdxcPluginShared.h/41/49` | 注销相关消息 ID |
| Shortcut OnLogout 入口/日志 | `shortcut/CSdxcPluginShortcutMgr.cpp/232` | `void CSdxcPluginShortcutMgr::OnLogout()` / `vdi_info("OnLogout, url {}, userName {}", strUrl, strUserName)` |
| SBC 通知会话注销/注销会话/通知注销 | `session/CSdxcPluginSbc.cpp/76/86` | `sdxc_info("notice session logout rid {} serverid {} object {}", ...)` 等 |

异常 / 降级：注销消息发送失败（nng 通道异常，sdxc_agent 未收到注销通知）；timequery 心跳超时（被动注销用户）；服务器主动注销（`TCMG_LOGOUTUSER` → `MSG_AGENT_PASSIVE_LOGOUT`，如管理员强制踢出）；会话不存在 - 忽略注销（`sdxc_warn("not exist session timeout logout")`）；系统空闲超时注销（`sdxc_warn("check system input idle timeout logout")`）；快捷方式清理 - url + userName（普通 VDC 与 aspace 统一通过 OnLogout 移除该 url 下所有资源中的用户绑定）；延迟重连（tcmg 长连接异常时不立即重连，下次注销时再启动）。

#### 3.7.12 流程 12：重连 / 重定向（scc mode 切换 + tcmg 重连）

| 节点 | 源码 | 日志关键字 |
|------|------|------------|
| scc mode 保存 | `CSdxcPluginVdc.cpp` | `sdxc_debug("scc save nOnlineSCCOption:{}, nNewSCCOption:{}", nOnlineSCCOption, nNewSCCOption)` |
| scc mode 变更触发重连 | `:443` | `sdxc_info("scc mode change {}->{}, reconnect", nSCCOption, nNewSCCOption)` |
| scc 连接尝试 | `:524` | `sdxc_info("scc connect {} mode {} get1", vdcSCCTarget, nSCCOption)` |
| scc 连接失败 | `:177` | `sdxc_info("scc connect {} failed! mode {} trust {}", url, mode, bSslCertTrust)` |
| tcmg 断开 / 错误发生 / 握手失败 | `CSdxcPluginTcpLongTcmg.cpp/107/119` | `vdi_warn("tcmg disconnect")` / `vdi_warn("tcmg error happended")` / `vdi_err("shake fail, connect server fail")` |
| 延迟重连 - 下次注销时启动 | `CSdxcServiceHost.cpp/2549` | `vdi_info("delay reconnect vdc tcmgrd, recover and next logout time to start")` |
| recover agent 入口 | `CSdxcPluginVdc.cpp` | `sdxc_err("GenTcmgInitData fail, recover agent, current service is not connect to vdc, should not start tcmg.")` |
| recover agent - 开始恢复 | `:100` | `sdxc_info("recover agent, begin recover tcmg, msg:{}", initData)` |
| recover agent - 未认证 - 成功 | `:110` | `sdxc_info("recover agent, cur service not auth login, recover suc!")` |
| recover agent - sessionid 空 - 失败 | `:116` | `sdxc_err("recover agent, sessionid is empty, so recover failed!")` |
| recover agent - 已登录 - timequery | `:120` | `sdxc_info("recover agent, current service has login, so service host start timequery. ...")` |
| recover agent - tcmg login 失败 | `:125` | `sdxc_err("send tcmg login fail.")` |

异常 / 降级：scc mode 变更（VDC 通知切换 scc 模式，断开重连）；scc 连接失败（当前 mode 连不上，尝试下一个 mode）；tcmg 长连接断开（网络抖动或服务器关闭连接）；延迟重连策略（tcmg 不立即重连，下次注销时再恢复，避免短时间内反复重连）；recover agent - sessionid 空（上次会话已注销，无法恢复 tcmg）；recover agent - 服务未连接 VDC（servicehost 未连接到 VDC 时不应启动 tcmg）。

#### 3.7.13 流程 13：USB 重定向（USBKey / 普通 USB 设备）

| 节点 | 源码 | 日志关键字 |
|------|------|------------|
| VerifyPIN 返回 | `CSdxcPluginVdcAuth.cpp` | `sdxc_info("VerifyPIN ret: {}, pin_numbers_left:{}", ret, pin_numbers_left)` |
| USBKey 用户信息 | `:1202` | `sdxc_info("[AUTH]Get USB key user info Name: {}, HMac: {}", usbAuthInfo->username, usbAuthInfo->HMac)` |
| AUTH_USBKEY 枚举值 | `SdxcInterfaceType.h` | `emAuthType::AUTH_USBKEY` |

异常 / 降级：PIN 输错次数耗尽（`pin_numbers_left=0` USBKey 被锁定，需联系管理员解锁）；USBKey 未插入；USBKey 用户信息获取失败（HMac 为空 — USBKey 损坏或证书过期）；USB 设备重定向失败（spice channel `usbdev` 协商失败，资源会话内 USB 设备不可用）。

#### 3.7.14 流程 14：虚拟打印（sdxc_share_printer PDF 重定向）

| 节点 | 源码 | 日志关键字 |
|------|------|------------|
| 打印机模式默认值 | `SdxcInterfaceType.h` | `NO_SET_PRINTER_MODE_DEF = -1` 未设置打印机模式 |
| 打印机名默认值 | `SdxcInterfaceType.h` | `NOT_SET_PRINTER_NAME_DEF = "not_set_local_printer"` 未设置本地打印机 |
| sdxc_share_printer 产物（Linux/macOS） | `sdxc/build/artifacts.txt:8` / `artifacts_macos.txt:8` | `sdxc_share_printer=libsdxc_share_printer.so` / `=libsdxc_share_printer.dylib` |

异常 / 降级：未设置打印机（走默认打印机映射）；PDF 重定向失败（spice printer channel 协商失败，远程打印任务丢失）；本地打印机不可用（系统打印机列表为空 → 远程打印机映射失败）。

#### 3.7.15 流程 15：WebUI Agent（vdi_webui_agent UNIX 域套接字）

| 节点 | 源码 | 日志关键字 |
|------|------|------------|
| WebUI 域套接字路径 | `sdxc-common/CommonDefine.h` | `#define VDI_WEBAGENT_DOMAIN_SOCK_FILE "/run/sangfor/vdiclient/vdi_webui_agent.sock"` |
| 排障指南 - 域套接字 | `sdxc-common/doc/kb/技术知识库/排障指南.md:302` | `/run/sangfor/vdiclient/vdi_webui_agent.sock` webagent 监听的域套接字 |
| auto_build 包含 webui_agent | `sdxc/auto_build.py` | `nng / qmake_ui / sdxc_resource_launcher / vdi_webui_agent` |

异常 / 降级：域套接字文件不存在（`/run/sangfor/vdiclient/vdi_webui_agent.sock` 缺失 — vdi_webui_agent 进程未启动）；域套接字权限错误（浏览器扩展无法访问套接字 — 检查 /run/sangfor/vdiclient 目录权限）；WebUI 转发到 sdxc_agent 失败（sdxc_agent HTTP server 未监听）。

#### 3.7.16 流程 16：进程监控（sdxc_monitor 看门狗）

| 节点 | 源码 | 日志关键字 |
|------|------|------------|
| sdxc_monitor 启动参数 | `sdxc-monitor/doc/kb/测试知识库/单元测试.md:84` | `sdxc_monitor --app /path/to/app --recover --unique` |
| IPC Bus 前缀 | `sdxc-ipc/inc/vdi_ipc_header.h` | `#define IPC_MONITOR_BUS_PRE "ipc://bus_sdxc_monitor_"` |
| sdxc_monitor 消息 ID 范围 | `sdxc-ipc/inc/vdi_ipc_header.h` | `//sdxc_monitor [0,10000)` |

异常 / 降级：monitor 自身崩溃（看门狗失效，需 systemd / launchd / Windows 服务管理器拉起 monitor）；目标进程反复崩溃（sdxc_monitor 限速重启，避免无限循环）；IPC Bus 通道异常（`ipc://bus_sdxc_monitor_<pid>` 无法建立，仅能依靠进程退出码判断）。

#### 3.7.17 流程 17：主题包管理（CSdxcPluginTheme）

| 节点 | 源码 | 日志关键字 |
|------|------|------------|
| Theme 下载 URL | `theme/CSdxcPluginTheme.cpp` | `sdxc_info("vdcUrl: {}, fullUrl: {}", vdcUrl, fullUrl)` |
| Theme URL 为空 | `:110` | `sdxc_err("vdcUrl or fullUrl is empty")` |
| Theme 下载失败 | `:136` | `sdxc_err("Theme package download failed, hr: {}, httpCode: {}", hr, (int)httpCode)` |
| Theme 下载回调 | `:141` | `sdxc_info("Theme package download callback: data: {}, size: {}", (void*)data, size)` |
| Theme 保存失败 | `:148` | `sdxc_err("Theme package save failed, vdcUrl: {}", vdcUrl)` |
| Theme 下载保存成功 | `:154` | `sdxc_info("Theme package downloaded and saved successfully")` |
| Theme 异步下载调度 | `:161` | `sdxc_info("threadpool_post: bNeedUpdate: {}, fullUrl: {}", bNeedUpdate, fullUrl)` |
| Theme 本地缓存命中 | `:168` | `sdxc_info("Theme package already exists, use local cache")` |
| Theme SHA256 不匹配 | `:194` | `sdxc_info("vdcUrl: {}, SHA256 mismatch, needUpdate: true", vdcUrl)` |
| Theme 文件 SHA256 不匹配 | `:210` | `sdxc_info("vdcUrl: {}, filesSha256 mismatch, expected: {}, actual: {}, needUpdate: true", ...)` |
| Theme 插件已销毁 | `:131` | `sdxc_warn("CSdxcPluginTheme already destroyed, skip download callback")` |

异常 / 降级：Theme URL 为空（VDC 未下发主题包地址，使用默认主题）；Theme 下载失败（网络或 HTTP 错误，回退到本地缓存）；Theme 保存失败（磁盘空间不足或权限错误）；Theme 插件已销毁（下载回调到达时插件已销毁，跳过保存）；Theme SHA256 不匹配（本地缓存过期，需要重新下载）；Theme 文件 SHA256 不匹配（本地主题包文件被篡改或不完整）。

#### 3.7.18 流程 18：快捷方式管理（CSdxcPluginShortcutMgr）

| 节点 | 源码 | 日志关键字 |
|------|------|------------|
| Shortcut OnLogout 入口/日志 | `shortcut/CSdxcPluginShortcutMgr.cpp/232` | `void CSdxcPluginShortcutMgr::OnLogout()` / `vdi_info("OnLogout, url {}, userName {}", strUrl, strUserName)` |
| 路径遍历拒绝 | `shortcut/CSdxcImageCache.cpp` | `vdi_err("invalid logo name, reject path traversal attempt")` |
| Image 缩放 | `:167` | `vdi_info("Scaling image from {}x{} to {}x{}", ...)` |
| VDC 路径异常 | `:71` | `vdi_err("Error while getting image path for VDC '{}', exception: {}", strVdc, e.what())` |
| GDI+ 初始化失败 | `:136` | `vdi_err("Gdiplus initialization failed")` |
| 图片加载失败 | `:144` | `vdi_err("Failed to load image: {}", strImagePath)` |
| Icon GetObject 失败 | `CSdxcIconUtil.cpp` | `vdi_err("GetObject failed. Error code: {}", GetLastError())` |
| Icon 写入文件失败 | `CSdxcIconUtil.cpp` | `vdi_err("Failed to open file")` |

异常 / 降级：logo 名包含路径遍历（拒绝 `../` 等路径，安全防护）；VDC 切换清理快捷方式（`vdi_info("Vdc {} not found. Cleaning up all related shortcuts", vdcId)`，旧 VDC 的快捷方式清理）；图片加载失败（使用默认图标）；GDI+ 初始化失败（Windows GDI+ 不可用，图片处理回退）；Icon 文件打开失败（磁盘满或权限错误）。

#### 3.7.19 流程 19：配置同步（Protobuf 6 前缀）

| 节点 | 源码 | 日志关键字 |
|------|------|------------|
| SetSafeCheckLogin | `CSdxcPluginConfig.cpp` | `void CSdxcPluginConfig::SetSafeCheckLogin(bool allow)` |
| SafeCheckLogin 检查 | `:1362` | `if (!GetSafeCheckLogin())` |
| m_bSafeCheckLogin 默认值 | `CSdxcPluginConfig.h` | `bool m_bSafeCheckLogin = false; // 是否端点安全准入` |
| aspaceVdc 配置 URL 更新失败 | `CSdxcPluginVdc.cpp` | `sdxc_warn("AspaceVdcUpdateConfigKeyUrl fail")` |
| 资源启动时读取 SafeCheckLogin | `CSdxcService.cpp` | `bool bAllow = GetService()->GetConfig()->GetSafeCheckLogin();` |
| AtrustOnlineMonitor 停止 / 启动 | `CSdxcPluginConfig.cpp/1588` | `GetService()->GetAtrustOnlineMonitor()->StopMonitoring();` / `GetService()->GetAtrustOnlineMonitor()->StartMonitoring(m_atrustPolicyConfig);` |

异常 / 降级：aspaceVdc 配置 URL 更新失败（aspace 纳管场景下配置同步失败，使用旧 URL）；Protobuf 配置文件损坏（解析失败 → 使用默认配置）；VDC 下发配置本地合并冲突（以 VDC 下发优先，本地 user. 配置保留）。

#### 3.7.20 流程 20：aSpace 纳管（SERVER_ASPACE + aspaceVdc + FakeAddAspaceRcItems）

| 节点 | 源码 | 日志关键字 |
|------|------|------------|
| aspace proxy 设置 | `CSdxcPluginVdc.cpp` | `sdxc_info("set aspace proxy for vdcId={}, proxy={}:{}", pConfig->GetVdcId(), proxyHost, proxyPort)` |
| aspace proxy 获取失败 | `:227` | `sdxc_warn("failed to get aspace proxy addr, SERVER_ASPACE_VDC")` |
| aspaceVdc 连接 - lan/wan | `:478` | `sdxc_info("try vdc connect aspaceVdc, lanAddr: {} wanAddr: {}", vdcInfo.lanAddr, vdcInfo.wanAddr)` |
| aspaceVdc 地址无效 | `:475` | `sdxc_err("invalid aspaceVdc addr, lanAddr and wanAddr is empty")` |
| aspaceVdc 配置 URL 更新失败 | `:513` | `sdxc_warn("AspaceVdcUpdateConfigKeyUrl fail")` |
| fake add aspace rcitems | `CSdxcProtocolAssistantHttp.cpp` | `vdi_info("fake add aspace rcitems, count: {}", count)` |
| aspace rclist 不是 JSON / 无 rc_list | `:442/448` | `vdi_err("aspace rclist is not json")` / `vdi_err("invalid json, cannot find rc_list")` |
| ParseAspaceVdcInfo/RcInfo 失败 | `:456/467` | `vdi_warn("ParseAspaceVdcInfo fail")` / `vdi_warn("ParseAspaceRcInfo fail")` |
| aspace rclist code 无效 | `:460` | `vdi_warn("aspace rclist code invalid, site_name: {}, code: {}, err_msg: {}", ...)` |
| aspace 启动资源详情 | `CSdxcService.cpp` | `sdxc_info("start aspace resource, sid: {}, accessKey: {}, rid: {}, appFilePath: {}", ...)` |
| aspace 启动资源失败 | `CSdxcService.cpp` | `sdxc_err("start aspace resource failed, {}", jsonMsg)` |
| aspace 无资源 | `CSdxcPluginVdc.cpp` | `sdxc_info("aspace has no resource")` |
| aspace service/vdc interface 获取失败 | `:723/728` | `sdxc_err("get service interface fail, aspaceSid: {}", aspaceSid)` / `sdxc_err("get vdc interface fail")` |

异常 / 降级：aspace rclist 不是 JSON；aspace rclist code 无效；fake add aspace rcitems - rclist 为空；aspaceVdc 地址全空；aspace proxy 获取失败（走直连回退）；AspaceVdcUpdateConfigKeyUrl 失败；aspace 启动资源失败（sid/accessKey/rid 缺失或 VDC 拒绝）；aspace 无资源。

#### 3.7.21 流程 21：嵌套 SBC（AUTH_NESTED）

| 节点 | 源码 | 日志关键字 |
|------|------|------------|
| 嵌套资源识别 | `CSdxcProtocolAssistantHttp.cpp` | `vdi_info("rclist this is nested resource id:{}, name:{}", ri.id, ri.name)` |
| 不支持资源识别 | `:283` | `vdi_info("rclist unsupport resource id:{}, name:{}", ri.id, ri.name)` |
| 隐藏资源识别 | `:304` | `vdi_info("rclist hidden resource id:{}, name:{}", ri.id, ri.name)` |
| AUTH_NESTED 枚举值 | `SdxcInterfaceType.h` | `emAuthType::AUTH_NESTED` 嵌套认证 |
| SBC 资源创建/释放 | `session/CSdxcPluginSbc.cpp/23` | `sdxc_info("create sbc resource rid {} object {}", m_resInfo.id, (void*)this)` / `sdxc_info("release sbc resource rid {} object {}", ...)` |
| SBC 负载均衡切换 | `:324` | `sdxc_info("loadbalance need switch other resource open session")` |

异常 / 降级：嵌套资源客户端版本不支持（UI 隐藏该资源）；嵌套会话失败（内层 SBC 启动失败不影响外层会话，用户可继续访问其他资源）；负载均衡切换（嵌套场景下也支持负载均衡）。

#### 3.7.22 流程 22：网络异常上报（NetStatusLogData + TCCM 通道）

| 节点 | 源码 | 日志关键字 |
|------|------|------------|
| NetStatusLogData 数据构造 | `session/CSdxcPluginResource.cpp` | `uint32_t uDataSize = sizeof(NetStatusLogData) + pMsg->dataSize;` |
| SessionNetStatusLogData 回调 | `:1337` | `m_pCallback->SessionNetStatusLogData(pLogData);` |
| SendNetStatusLog 入口 | `CSdxcPluginVdc.cpp` | `XRESULT CSdxcPluginVdc::SendNetStatusLog(NetStatusLogData* pData)` |
| servicehost 转发 - NetStatusLogData | `CSdxcServiceHost.cpp` | `NetStatusLogData* pData = (NetStatusLogData*)charArray.get();` |
| 上报 VDC 异常 - 异常捕获 | `:1477` | `vdi_err("send client net exception to vdc exception occurred {}", e.what())` |
| 上报 VDC 失败 | `:1480` | `vdi_err("send client net exception to vdc fail")` |
| WriteAndFilterNetStatusLog 实现 | `CSdxcPluginTcpLongTcmg.cpp` | `bool CSdxcPluginTcpLongTcmg::WriteAndFilterNetStatusLog(NetStatusLogData* pData, std::vector<NetStausErrInfo>& filteredLogs)` |
| SendNetStatusLog tcmg 实现 | `:1525` | `bool CSdxcPluginTcpLongTcmg::SendNetStatusLog(NetStatusLogData* pData)` |

异常 / 降级：TCCM 长连接断开 - 上报失败（网络异常无法上报，本地缓存下次重发）；上报异常 - JSON 解析异常（捕获异常避免崩溃）；过滤策略（`WriteAndFilterNetStatusLog` 对相同错误去重，避免短时间内重复上报）。

#### 3.7.23 流程 23：aTrust 在线监控（SdxcAtrustOnlineMonitor）

| 节点 | 源码 | 日志关键字 |
|------|------|------------|
| AtrustOnlineMonitor 创建 | `CSdxcService.cpp` | `m_pPluginAtrustOnlineMonitor = CreateSubPlugin<SdxcAtrustOnlineMonitor>(this);` |
| StartMonitoring 入口/日志 | `atrust/SdxcAtrustOnlineMonitor.cpp/34` | `void SdxcAtrustOnlineMonitor::StartMonitoring(const AtrustPolicyConfig& conf)` / `sdxc_info("start atrust online monitoring, interval: {}s, timeout: {}s", ...)` |
| StopMonitoring 未启动 | `:66` | `sdxc_debug("atrust online monitor is not started")` |
| StopMonitoring 开始 / 完成 | `:69/80` | `sdxc_info("stop atrust online monitoring...")` / `sdxc_info("stop atrust online monitoring finished")` |
| OnTimerTimeout | `:98` | `void SdxcAtrustOnlineMonitor::OnTimerTimeout()` |
| NotifyVdiLogout | `:161` | `void SdxcAtrustOnlineMonitor::NotifyVdiLogout()` |
| 配置触发 Start/StopMonitoring | `CSdxcPluginConfig.cpp/1588` | `GetService()->GetAtrustOnlineMonitor()->StopMonitoring();` / `GetService()->GetAtrustOnlineMonitor()->StartMonitoring(m_atrustPolicyConfig);` |

异常 / 降级：aTrust 在线监控未启动（未配置 aTrust 策略或已停止）；aTrust 离线 - 触发 VDI 注销（`NotifyVdiLogout` → VDI 会话注销，用户需重新认证）；aTrust 监控间隔 / 超时（通过 `AtrustPolicyConfig.interval / timeout` 配置，默认值由 VDC 下发）。

#### 3.7.24 流程 24：端点安全准入（CSdxcPluginSafeCheck）

| 节点 | 源码 | 日志关键字 |
|------|------|------------|
| SafeCheck 插件创建 | `CSdxcService.cpp` | `m_pPluginSafeCheck = CreateSubPlugin<CSdxcPluginSafeCheck>(this);` |
| SafeCheck 解析配置 - 失败/关键字缺失 | `safe/CSdxcPluginSafeCheck.cpp/85` | `sdxc_err("parse conf data fail")` / `sdxc_err("conf keyword not exist")` |
| SafeCheck 关键字不存在 | `:92` | `sdxc_warn("SecurityCheck keyword not exist")` |
| SecurityCheck 解析成功 | `:107` | `sdxc_info("SecurityCheck parsed: interval={}min", m_nCheckInterval)` |
| Before-login 未配置 - 跳过 | `:132` | `sdxc_info("Before-login check not configured, skipping")` |
| Before-login 配置解析失败 | `:139` | `sdxc_err("Failed to parse before-login policy config")` |
| Before-login Web 通过 / 失败 | `:159/163` | `sdxc_info("[Web] Before-login check passed")` / `sdxc_err("[Web] Before-login check failed, {} strategies failed", strategies.size())` |
| Before-login Client 通过 / 失败 | `:222/217` | `sdxc_info("[Client] Before-login check passed")` / `sdxc_err("[Client] Before-login check failed, {} strategies failed", strategies.size())` |
| Before-login 未通过 - 通知 | `:184` | `vdi_warn("before login security check not pass, msg: {}", jsonMsg.c_str())` |
| JSON dump 异常（type_error/memory/其他） | `:189/194/199` | `vdi_err("catch json::type_error during dump: {}", e.what())` 等 |
| SafeCheck 资源状态入口 | `CSdxcService.cpp` | `OnSafeCheckResourceStatus(_TyKey key, _TyArg& arg)` |
| SafeCheck 状态入口 | `CSdxcService.cpp` | `OnSafeCheckStatus(_TyKey key, _TyArg& arg)` |
| 资源启动时读取 SafeCheckLogin | `CSdxcService.cpp` | `bool bAllow = GetService()->GetConfig()->GetSafeCheckLogin();` |
| SM_PASSIVE_SAFECHECK_RES_RST / ACCESS_RST 消息 | `CSdxcService.h/103` | `XMESSAGE_HANDLER(SM_PASSIVE_SAFECHECK_RES_RST, OnSafeCheckResourceStatus);` / `XMESSAGE_HANDLER(SM_PASSIVE_SAFECHECK_ACCESS_RST, OnSafeCheckStatus);` |

异常 / 降级：Before-login 检查未配置（跳过登录前检查）；Before-login 检查失败（阻断登录，提示用户）；Before-login 检查未通过 - 通知 UI（客户端 UI 显示具体策略失败原因）；JSON 序列化异常（type_error / memory / 其他）；SecurityCheck 配置缺失（VDC 未下发安全策略配置，跳过检查）；SafeCheckLogin 未开启（端点安全准入未开启，资源启动时 `bAllow=true`）；资源策略不通过（`SessionSafeCheckStatus(ret == RES_HAVE_POLICY_NOT_PASS, ...)` 提示用户）。

#### 3.7.25 常见问题 → 目标日志快速定位表

| 问题类别 | 关键日志关键字 | 源码位置 | 业务流程 |
|---------|---------------|----------|---------|
| gRPC 断连 / IPC 通道异常 | `start resource msg is not json` / `fail start sbc ipc channel` | `CSdxcService.cpp` / `CSdxcPluginSbc.cpp` | 5 |
| VDC 直接连接失败 + port_merge 回退 aSpace | `GetSelectUrlConcurrent fail, fallback to aSpace proxy, vdcLinkType` | `CSdxcServiceHost.cpp` | 2 |
| TCCM hello 校验失败 | `check hello respon failed. new_vdc:{} m_connectResult` | `CSdxcPluginTcpLongTcmg.cpp` | 2 |
| logon 失败 - tc 用户数达上限 | `logon failed, tc user count reach the max` | `CSdxcPluginTcpLongTcmg.cpp` | 2 |
| logon 失败 - 服务器拒绝 | `logon failed, server deny` | `CSdxcPluginTcpLongTcmg.cpp` | 2 |
| IP 冲突 | `client connect server ip conflict!` | `CSdxcPluginTcpLongTcmg.cpp` | 2 |
| 用户已在线 | `the user is online,not send logon, send get conf` | `CSdxcPluginTcpLongTcmg.cpp` | 2 |
| 服务器拒绝连接 | `server deny!` | `CSdxcPluginTcpLongTcmg.cpp` | 2 |
| 密码错误 | `password is error,stop thread` | `CSdxcPluginTcpLongTcmg.cpp` | 2 |
| 心跳失败 | `send heartbeat fail` / `check heart beat fail.` | `CSdxcPluginTcpLongTcmg.cpp/665` | 2/11 |
| TCCM 版本/cmd/msgid 不匹配 | `ph->version:{} is not TCCM_MSG_VERSION` 等 | `CSdxcPluginTcpLongTcmg.cpp/451/457` | 2 |
| 接收非法 cmd | `recv invalid cmd: {:#x}` | `CSdxcPluginTcpLongTcmg.cpp` | 2 |
| prelogin 失败 | `get prelogin data fail` / `parse prelogin data fail` | `CSdxcPluginVdc.cpp/374` | 2 |
| before-login 检查未通过 | `before login security check not pass` | `CSdxcPluginVdc.cpp` | 2/24 |
| scc mode 变更 | `scc mode change {}->{}, reconnect` | `CSdxcPluginVdc.cpp` | 2/12 |
| RsaEncryptKey 获取失败 | `SyncGetAndSaveRsaKey failed, result` | `CSdxcPluginVdcAuth.cpp` | 3 |
| VDC 5.9.8 以下不加密密码 | `vdc version is below598, no need to encrypt password` | `CSdxcPluginVdc.cpp` | 3 |
| 图形码校验失败 | `fail verify captcha` | `CSdxcPluginVdcAuth.cpp` | 3 |
| sessionid 为空 | `sessionid is nullptr or an empty string` | `CSdxcPluginVdcAuth.cpp` | 3 |
| USBKey PIN 错误 | `VerifyPIN ret: {}, pin_numbers_left` | `CSdxcPluginVdcAuth.cpp` | 13 |
| USBKey rand 获取失败 | `get USBKey rand failed， ret` | `CSdxcPluginVdcAuth.cpp` | 13 |
| AUTH_RET_CONTINUE 链式认证 | `{} auth, result: {}, nextAuth: {}, msg` | `CSdxcPluginVdcAuth.cpp` | 3 |
| 资源列表为空 | `fail get resource list` | `CSdxcPluginVdc.cpp` | 4 |
| 资源初始化失败 - userKey 缺失 | `Failed to initialze resource due to unable to get userKey!` | `CSdxcPluginVdc.cpp` | 4 |
| nested 资源 | `rclist this is nested resource id:{}, name` | `CSdxcProtocolAssistantHttp.cpp` | 21 |
| unsupport 资源 | `rclist unsupport resource id:{}, name` | `CSdxcProtocolAssistantHttp.cpp` | 21 |
| hidden 资源 | `rclist hidden resource id:{}, name` | `CSdxcProtocolAssistantHttp.cpp` | 21 |
| aspace rclist 不是 JSON | `aspace rclist is not json` | `CSdxcProtocolAssistantHttp.cpp` | 20 |
| aspace rclist code 无效 | `aspace rclist code invalid, site_name: {}, code: {}, err_msg` | `CSdxcProtocolAssistantHttp.cpp` | 20 |
| fake add aspace rcitems - rclist 为空 | `cannot fake add aspace rcitems, rclist is empty` | `CSdxcProtocolAssistantHttp.cpp` | 20 |
| 资源启动消息不是 JSON | `start resource msg is not json, msg` | `CSdxcService.cpp` | 5 |
| 会话进程已运行 | `exist session process running for resource` | `CSdxcPluginSbc.cpp` | 5 |
| SBC IPC 通道失败 | `fail start sbc ipc channel` | `CSdxcPluginSbc.cpp` | 5 |
| SBC 会话进程启动失败 | `fail start sbc session process` | `CSdxcPluginSbc.cpp` | 5 |
| 应用查询错误 | `query app errcode:{} errmsg` | `CSdxcPluginSbc.cpp` | 5 |
| 应用查询超时 | `query app status timeout` | `CSdxcPluginSbc.cpp` | 5 |
| 负载均衡切换 | `loadbalance need switch other resource open session` | `CSdxcPluginSbc.cpp` | 5/21 |
| aspace 资源启动失败 | `start aspace resource failed, {}` | `CSdxcService.cpp` | 5/7/20 |
| 资源取消打开 | `resource cancled open` | `CSdxcPluginSbc.cpp` | 5 |
| aTrust 拉起失败 | `logout send nng message fail!` | `CSdxcServiceHost.cpp` | 6/11 |
| aTrust 重登录检查 | `ATRUSTCHECKRELOGIN` | `CommonDefine.h` | 6 |
| aTrust 注销 | `ATRUSTCHECKLOGOUT` / `OnTcmgLogout key` | `CommonDefine.h` / `CSdxcServiceHost.cpp` | 6/11 |
| EnableUdm=true 强制 aspace | `EnableUdm is true, set serverType is aspace` | `CSdxcPluginVdc.cpp` | 7 |
| aspaceVdc 地址无效 | `invalid aspaceVdc addr, lanAddr and wanAddr is empty` | `CSdxcPluginVdc.cpp` | 7/20 |
| AppStack 等待超时 | `wait valid appstack info timeout({}second)` | `CSdxcPluginVdc.cpp` | 8 |
| AppStack RcId 设置异常 | `set appstack rcid msg, bad any cast catch` | `CSdxcService.cpp` | 8 |
| Thdparty 认证参数无效 | `invalid thdparty auth param` / `invalid thdparty-yunxiu auth param` | `CSdxcPluginVdcAuth.cpp/124` | 9 |
| Thdparty 启动资源 | `ProcThdpartyStartResource` | `CSdxcGlobalShared.cpp` | 9 |
| 升级失败 - 重新检查 | `if (state == UPDATER_STATE_UPDATE_FAILED)` | `CSdxcGlobalShared.cpp` | 10 |
| 升级中 - 资源启动拦截 | `if (state == UPDATER_STATE_UPDATING)` | `CSdxcGlobalShared.cpp/4311` | 10 |
| 用户暂不更新 | `UPDATER_CMD_USER_CLICK_LATER` / `IsUserClickUpdateLater` | `SdxcInterfaceType.h` / `CSdxcGlobalShared.cpp` | 10 |
| 注销消息发送失败 | `logout send nng message fail!` | `CSdxcServiceHost.cpp` | 11 |
| timequery 心跳超时注销 | `timequery ack timout logout user` | `CSdxcPluginTcpLongTcmg.cpp` | 11 |
| 服务器主动注销 | `TCMG_LOGOUTUSER` / `MSG_AGENT_PASSIVE_LOGOUT` | `CSdxcPluginTcpLongTcmg.cpp` / `CSdxcPluginShared.h` | 11 |
| 系统空闲超时注销 | `check system input idle timeout logout` | `CSdxcService.cpp` | 11 |
| tcmg 长连接断开 | `tcmg disconnect` / `tcmg error happended` | `CSdxcPluginTcpLongTcmg.cpp/107` | 12 |
| 延迟重连 | `delay reconnect vdc tcmgrd, recover and next logout time to start` | `CSdxcServiceHost.cpp/2549` | 11/12 |
| recover agent - sessionid 空 | `recover agent, sessionid is empty, so recover failed!` | `CSdxcPluginVdc.cpp` | 12 |
| recover agent - 服务未连接 VDC | `GenTcmgInitData fail, recover agent, current service is not connect to vdc, should not start tcmg.` | `CSdxcPluginVdc.cpp` | 12 |
| PIN 输错次数耗尽 | `pin_numbers_left=0` | `CSdxcPluginVdcAuth.cpp` | 13 |
| 未设置打印机 | `NO_SET_PRINTER_MODE_DEF = -1` / `NOT_SET_PRINTER_NAME_DEF` | `SdxcInterfaceType.h` | 14 |
| 域套接字文件不存在 | `/run/sangfor/vdiclient/vdi_webui_agent.sock` | `CommonDefine.h` | 15 |
| monitor 自身崩溃 | `ipc://bus_sdxc_monitor_<pid>` | `vdi_ipc_header.h` | 16 |
| Theme URL 为空 | `vdcUrl or fullUrl is empty` | `CSdxcPluginTheme.cpp` | 17 |
| Theme 下载失败 | `Theme package download failed, hr: {}, httpCode` | `CSdxcPluginTheme.cpp` | 17 |
| Theme SHA256 不匹配 | `vdcUrl: {}, SHA256 mismatch, needUpdate: true` | `CSdxcPluginTheme.cpp` | 17 |
| Theme 缓存命中 | `Theme package already exists, use local cache` | `CSdxcPluginTheme.cpp` | 17 |
| 路径遍历拒绝 | `invalid logo name, reject path traversal attempt` | `CSdxcImageCache.cpp` | 18 |
| VDC 切换清理快捷方式 | `Vdc {} not found. Cleaning up all related shortcuts` | `CSdxcPluginVdc.cpp` | 18 |
| GDI+ 初始化失败 | `Gdiplus initialization failed` | `CSdxcImageCache.cpp` | 18 |
| aspaceVdc 配置 URL 更新失败 | `AspaceVdcUpdateConfigKeyUrl fail` | `CSdxcPluginVdc.cpp` | 19/20 |
| 嵌套资源客户端版本不支持 | `rclist unsupport resource id:{}, name` | `CSdxcProtocolAssistantHttp.cpp` | 21 |
| TCCM 长连接断开 - 上报失败 | `send client net exception to vdc fail` | `CSdxcServiceHost.cpp` | 22 |
| 上报异常 - JSON 解析异常 | `send client net exception to vdc exception occurred` | `CSdxcServiceHost.cpp` | 22 |
| aTrust 离线触发 VDI 注销 | `NotifyVdiLogout` | `SdxcAtrustOnlineMonitor.cpp` | 23 |
| aTrust 监控未启动 | `atrust online monitor is not started` | `SdxcAtrustOnlineMonitor.cpp` | 23 |
| Before-login 检查失败 | `[Client] Before-login check failed, {} strategies failed` | `CSdxcPluginSafeCheck.cpp` | 24 |
| Before-login 检查未通过 - 通知 | `before login security check not pass, msg` | `CSdxcPluginSafeCheck.cpp` | 24 |
| SecurityCheck 配置缺失 | `SecurityCheck keyword not exist` | `CSdxcPluginSafeCheck.cpp` | 24 |
| SafeCheckLogin 未开启 | `if (!GetSafeCheckLogin())` | `CSdxcPluginConfig.cpp` | 24 |
| 资源策略不通过 | `SessionSafeCheckStatus(ret == RES_HAVE_POLICY_NOT_PASS, ...)` | `CSdxcPluginResource.cpp` | 24 |

## 4. 错误日志白名单

| 错误关键字/错误码 | 出现日志 | 原因说明 | 是否可忽略 |
|---|---|---|---|
| `logon connect` 失败后立即重试告警 | sdxc_client.log | 客户端启动初期或网络瞬断导致的连接重试告警，若后续连接成功，可忽略 | 是 |
| `usbkey` 设备未插入告警 | sdxc_agent.log | USB Key 认证场景下未检测到设备时的常规告警，待用户插入设备即可恢复，不影响其他流程 | 是 |
| `monitor` 心跳重启告警 | sdxc_monitor.log | 被监控子进程短暂未响应心跳后由 sdxc-monitor 自动拉起，若重启后恢复且功能正常，可视为正常自愈行为 | 是 |
| `update` 版本检查无新版本告警 | sdxc_update.log | 升级程序检查版本时服务器无新版本下发，属于正常无更新场景 | 是 |
| `diagnosis` 单项检测告警 | vdiDiagnosisTool.log | 诊断工具某检测项（如某驱动版本、注册表项）未达推荐状态，但不影响客户端核心功能 | 是 |
| `LOG_WARN Invalid frame type(%u)` | sdx-disp 日志（`render/d3d9/D3d9Render.cpp`） | 收到未知帧类型被跳过 | 是 |
| `LOG_WARN Invalid stream parameters` | sdx-disp 日志（`core/SdxdStream.cpp`） | 流参数非法，该路流不建立 | 视场景 |
| `have already new session[%d], ignore it[%d]` | xCapture 日志（`xTitanGPU/xtitangpu.cpp`） | 已有新会话，旧会话事件被忽略 | 是 |
| `capture is inactive timeout 15s` | xCapture 日志（`xcapture.cpp`） | 15s 无新帧的超时提示，恢复出图后消失 | 视场景 |

## 5. 分析工具（可选）

sdxc 客户端无独立分析工具，按本知识库 §3 关键日志 + §4 白名单人工分析即可。客户端自带 `vdiDiagnosisTool` 诊断工具可辅助收集客户端登录检查、操作记录、日志收集等信息，其自身日志见 `vdiDiagnosisTool.log`。
