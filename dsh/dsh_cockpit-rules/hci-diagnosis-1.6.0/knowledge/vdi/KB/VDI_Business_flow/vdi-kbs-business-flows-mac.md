# macOS PC 客户端（mac）

> **端名**：`mac`｜**代码根**：`macs/`（主工程 `macs/SangforVDIClient`、会话 `macs/RVLSession`、公共库 `macs/Common`）
> **本册定位**：以 **mac 终端为落点**，逐项梳理该端**支持**的业务在本端的实现流程。节点统一写成 `mac::<模块> <操作>`；链路上非本端的跳转节点带 **`▶`** 标记，格式仍为 `<端名>::<模块> <操作>`。
> **证据分级**：`[READ]` 直接读源码/日志确认；`[KB]` 仅知识库或 KB 文档支撑；`[INFER]` 依据命名与调用关系推断。无证据处直写 `[待确认]`。
> **历史案例**：来自 LightRAG（http://10.70.87.151:8025）检索，每条给出案例号。
> **关联文档**：`vdi-kbs-business-flows.md`（全平台总册，按业务）、`vdi-kbs-process.md`（进程矩阵）、`vdi-kbs-workflow-mac.md`（本端工作流）。

---

## 一、终端描述

mac 端是 aDesk 的 PC 胖终端形态之一，用户在自己配发的 macOS 电脑上安装 aDesk 客户端。**客户端装在通用 macOS 上、与系统共存**，不是整机镜像；因此本端必须处理与系统其它软件的共存（证书导入、Agent 常驻、菜单栏界面）。

mac 端有三个结构特征，直接决定了本端的排障路径：

第一，**登录界面与会话承载是分开的两个 App**。`SangforVDIClient.app`（主客户端，含菜单栏图标、资源页）负责登录与资源展示；虚拟桌面会话由独立进程 `RVLSession` 承载，且**每个会话一个独立日志目录** `RVLSession_<type>_<id>/`，一个目录里包含 `RVLSession.log`、`tgs.log`、`rvlclip.log` 等多个子日志。

第二，**mac 的 Agent 只有一个，且同时承担 web 服务**。`CSAgent` 既是 mac 的本地 Agent（承接浏览器/外部程序调用），也是 `cms`（客户端管理服务）的服务端，进程内直接跑 HTTP 服务（`InitMongoose` / `RunWebServer`）。**Agent 挂了，本地 web 服务也一起挂**——两件事没有独立进程可分开重启。

第三，**会话状态机是 mac 端最可靠的排障依据**。`sf_session_client_interface.h:89-96` 定义了 `SF_APP_STATE` 五态：`INIT=0 / CONNECTING=5 / CONNECTED=10 / RECONNECTING=15 / CLOSED=20`[READ]，日志里以 `[SfSessionState appStateChanged:...] app state change to <n>` 输出。**看到状态停在哪个值，就知道会话卡在哪一步**，这比看零散的错误行更直接。

---

## 二、终端关键进程列表

> **本节只列 mac 终端侧（跑在用户 Mac 上）的进程**。虚拟机内的 `RVLAgent`/`VDAgent`、应用服务器上的 `sdxhost`/`SRAPWorker`、宿主层的 `spice-server` 都**不在本表**。

| 名称 | 二进制 | 类型 | 日志 | 职责 |
| --- | --- | --- | --- | --- |
| 看护进程 | `CSMonitor` | `launchd` 守护进程（root，`KeepAlive=true`） | `CSMonitor.log` | 看护 `CSAgent` 与证书安装，挂了自动拉起。**mac 独有** |
| 终端Agent | `CSAgent` | 用户态常驻进程 | `CSAgentProxy_farben.log` | 本地 HTTPS 桥：浏览器 / VDI 客户端 / aTrust 通信入口 |
| vdi客户端 | `SangforVDIClient` | 用户态 GUI 进程 | `SangforVDIClient.log` | 登录、资源列表、会话生命周期、注销 |
| 虚拟机会话进程 | `RVLSession` | 用户态进程（每资源一个） | `RVLSession.log`（会话目录 `RVLSession_15_<ResId>/`） | 虚拟桌面/远程应用的通道连接、图像解码、渲染、音频、录音 |
| sbc1应用会话 | `RVLSession` | 同上（**复用同一二进制**） | `RVLSession.log`（会话目录 `RVLSession_6_<ResId>/`） | RDP 通道栈，按会话目录前缀分流 |
| sbc2应用会话 | `RVLSession` | 同上（**复用同一二进制**） | `RVLSession.log` | SDX 通道栈，按会话目录前缀分流 |
| pc工作站会话进程 | `RVLSession` | 同上（**复用同一二进制**） | `RVLSession.log` | pc 工作站的通道连接与渲染 |

> **mac 只有一个会话可执行体**：虚拟桌面、sbc1、sbc2、pc 工作站**全部复用 `RVLSession`**，靠会话目录名前缀区分——`RVLSession_15_*` 与 `RVLSession_6_*` 是不同资源类型[READ]。**所以"进程列表里为什么只有一个会话进程"不是缺项，是本端的设计。**

> **本节只列 mac 终端侧（跑在用户 Mac 上）的进程**。虚拟机内的 `RVLAgent`/`VDAgent`、应用服务器上的 `sdxhost`/`SRAPWorker`、宿主层的 `spice-server` 都不在本表。

### 2.1 角色总览与启动关系

| 角色组 | 进程 | 谁拉起它 | 缺失时的表象 |
|---|---|---|---|
| ⓪ 看护进程（**mac 独有**） | `CSMonitor` | LaunchDaemon `com.sangfor.CSMonitor`（`KeepAlive=true`，root 运行） | Agent 挂了没人拉起；安装证书失败 |
| ① 终端 Agent（本地 web 服务 + 外部唤醒） | `CSAgent` | ⓪ 看护并拉起 | 浏览器点 VDI 无反应；本地管理接口不通 |
| ② VDI 客户端（登录/资源页） | `SangforVDIClient` | ① 或 用户双击 | 无登录界面、无资源页、无菜单栏图标 |
| ③ 虚拟桌面会话进程 | `RVLSession` | ②  | 点了桌面无窗口 |
| ④ sbc1 / sbc2 会话进程 | `RVLSession`（复用同一进程，按类型分流） | ②  | 远程应用点了无窗口 |
| ⑤ 会话内配套 | `tgs.log` / `rvlclip.log` 对应模块（进程内） | ③ | 有窗口但剪贴板/水印异常 |
| ⑥ 终端后台服务 | 升级与主题相关模块 | ② | 更新不生效、主题不刷新 |

> **会话层的根本特征**：mac **只有一个会话可执行体 `RVLSession`**。它一个进程同时承载虚拟桌面与远程应用，靠会话目录名前缀区分：`RVLSession_15_*` 与 `RVLSession_6_*` 是不同资源类型的会话[READ]。

```mermaid
graph LR
    EXT[浏览器 / aTrust / 外部程序] --> AG[CSAgent<br/>本地 web 服务]
    MON[CSMonitor<br/>LaunchDaemon 看护] -.->|KeepAlive 拉起| AG
    AG --> CL[SangforVDIClient]
    USER[用户双击] --> CL
    CL --> RS[RVLSession<br/>桌面 + 远程应用]
    RS --> TGS[tgs / rvlclip 等会话内模块]
```

### 2.2 ⓪ 看护进程 —— `CSMonitor`（mac 独有）

| 项 | 内容 |
|---|---|
| 二进制 | `SangforVDIClient.app/Contents/Resources/bin/CSMonitor`[READ] |
| 启动方式 | LaunchDaemon `com.sangfor.CSMonitor`，`KeepAlive=true`、root 权限（`macs/Resources/LaunchDaemons/com.sangfor.CSMonitor.plist`）[READ] |
| 日志 | `CSMonitor.log` |
| 职责 | ① 周期 `CheckCSAgent` 看 Agent 是否存活，不活则 `killall CSAgent` 后拉起；② 定时 `import cert result` 导入 VDC 证书；③ 日志级别初始化（`InitMonitorLog`） |
| 关键日志 | `CSAgent is not alive， is first run : 1`、`import cert result: <n>`（0 为成功） |
| 排障意义 | **Agent 反复挂掉时，先看这里是否在反复拉起**——日志里出现密集的 `CSAgent is not alive` 说明 Agent 本身在崩，而不是没启动 |

> 这是 mac 端**独有的看护进程**。它解释了为什么 mac 上"Agent 明明没起来但过一会儿又好了"——是 `CSMonitor` 把它重新拉起来的。

### 2.3 ① 终端 Agent —— `CSAgent`

| 项 | 内容 |
|---|---|
| 二进制 | `CSAgent`（`macs/SangforVDIClient/Sources/Service/CSAgent Service/`）[READ] |
| 日志 | `CSAgent.log` |
| 职责 | 本地 Agent + `cms` 客户端管理服务。进程内跑 HTTP 服务（`InitMongoose`→`RunWebServer`），承接浏览器/外部程序调用，处理 `GetClientIPInfo`、`GetAtrustInfo`，并负责 `Logout` 等指令 |
| 格式 | `[时间] [pid:线程][级别][行号][函数][模块] 消息`，函数名如 `RunWebServer`、`cms::OnRead` |
| 常见故障 | 进程在但未重建 VDC 连接（案例 Q2026010500785）；aTrust 场景下不必要地直连（案例 Q2025122800122） |

### 2.4 ② VDI 客户端 —— `SangforVDIClient`

| 项 | 内容 |
|---|---|
| 二进制 | `SangforVDIClient.app`（`macs/SangforVDIClient`）[READ] |
| 日志 | `SangforVDIClient.log` |
| 职责 | 登录界面、资源页、菜单栏图标、认证、主题与更新、拉起 `RVLSession` |
| 主题实现 | `ConfManager.cpp:462-490` 处理主题；`Common.mm:485-700` 负责下载与替换（分钟内 `mv` 替换）[READ] |
| 常见故障 | 主题替换是**分钟级 `mv`**，不是即时生效；版本过老不适配新 macOS（案例 Q2026050701491） |

### 2.5 ③④ 会话进程 —— `RVLSession`

| 项 | 内容 |
|---|---|
| 二进制 | `RVLSession`（`macs/RVLSession`）[READ] |
| 日志目录 | `RVLSession_<type>_<id>/`，内含 `RVLSession.log`、`tgs.log`、`rvlclip.log` 等 |
| 承载业务 | **虚拟桌面**（SPICE）与**远程应用**（sbc1/sbc2）共用本进程，按会话类型分流 |
| 状态机 | `SF_APP_STATE`：`INIT=0 / CONNECTING=5 / CONNECTED=10 / RECONNECTING=15 / CLOSED=20`（`sf_session_client_interface.h:89-96`）[READ] |
| 状态日志 | `[SfSessionState appStateChanged:andErrorCode:andAppTag:andMsg:andMsgLen:] (74): app state change to <n>, mIsConnected <0/1>, mIsConfigOK <0/1>` |
| 协议消息 | `RSEST_*` 消息码，样板实测序列 `0xF001`（SERVER_HELLO 握手）→ `0xF002`（START_APP 启动应用）→ `0xF012`（NETSTATUS_THRESHOLD 网络阈值）[READ] |

> **`SF_APP_STATE` 是 mac 排障的第一抓手**：
> - 停在 `5`（CONNECTING）→ 还没连上，查网络/端口/服务端。
> - 到 `10`（CONNECTED）但 `mIsConfigOK=0` → 连上了但配置没下来，查 `conf` 环节。
> - 到 `10` 且 `mIsConfigOK=1` 仍黑屏 → 协议通了，问题在渲染/显示链路。
> - 反复 `5↔15` → 重连风暴，底层网络不稳。

### 2.6 ⑤ 会话内配套模块（同进程内的子日志）

| 日志文件 | 职责 |
|---|---|
| `RVLSession_<t>_<id>/tgs.log` | 图形/传输相关子模块 |
| `RVLSession_<t>_<id>/rvlclip.log` | 剪贴板同步 |

> 这两个是 `RVLSession` **进程内的子模块日志**，不是独立进程。排查"能看画面但剪贴板不通"直接看 `rvlclip.log`。

---

## 三、终端关键业务流程

### 3.0 业务总览表

本册只收 **mac 端支持**的业务（**45 项**，按 62 项索引 2026-10 更新口径统计），编号与总册 §0.2 索引表对齐；不支持的项在 §3.30 单列。

| # | 业务 | 章节 | 本端一句话流程 |
|---|---|---|---|
| 1 | 选路连接 | §3.1 | 选路后连 VDC |
| 2 | 用户名认证 | §3.2 | `/por/login_auth.csp` 取 twfid |
| 3 | 证书认证 | §3.3 | 本地证书认证 |
| 4 | tcmgr 长连接 | §3.4 | 策略下发 |
| 5 | timequery 长连接 | §3.5 | 校时/在线 |
| 6 | 资源请求 | §3.6 | `/por/rclist.csp` |
| 7 | 资源配置请求 | §3.7 | `/por/conf.csp` |
| 8 | 会话进程分发 | §3.8 | `RVLSession` 按类型分流 |
| 8–14 | sbc1 远程应用 | §3.9 | `RVLSession` 承载 |
| 15 | 虚拟桌面通道连接 | §3.10 | `RVLSession` + SPICE |
| 16–17 | 虚拟桌面 input / 显示 | §3.11 | SPICE INPUTS / 显示流 |
| 18 | 虚拟桌面水印 | §3.12 | 终端叠加 |
| 19–20 | 放音 / 录音 | §3.13 | PLAYBACK / RECORD |
| 21 | 剪贴板映射 | §3.14 | `rvlclip.log` |
| 22 | 虚拟桌面重连 | §3.15 | `SF_APP_STATE=15` |
| 23 | 分辨率同步 | §3.16 | **奇数分辨率是本端高频坑** |
| 24 | SGAX 3D | §3.17（**#25 SGAX2 不在本端支持面**，索引 #25 仅 windows/debian） | 需 `need_3d_fastpath:1` |
| — | ~~虚拟打印（#26）~~ | §3.18 | **不在本端支持面**（索引 #26 仅 windows/linux） |
| 31 | USB 映射 | §3.19 | 终端侧重定向 |
| 32 | 高拍仪 | §3.20 | UVC |
| 34 | 触摸屏 | §3.21 | 触摸事件映射 |
| 36–44 | sbc2 远程应用 | §3.22 | `RVLSession` + SDX |
| 46 | 浏览器联动登录 | §3.23 | `CSAgent` web 服务 |
| 47 | aTrust 联动登录 | §3.23 | `GetAtrustInfo` |
| 49 | 内嵌套登录 | 总册 §1.8.2 | 外层仅转发 VDC 地址端口 + 开关（`send_agent_nested_login_info`） |
| 51 | 单点登录 | §3.24 | **本端只上送**凭据 |
| 52 | 客户端升级更新 | §3.25 | 版本检查 |
| 55–57 | 关机 / 重启 / 快照 | §3.25 | 指令类 |
| 58 | 主题更新 | §3.26 | 分钟级 `mv` 替换 |
| — | 关闭会话 / 注销 / 退出 | §3.27 | 清理 |
| — | mac 端专有坑 | §3.28 | 见下 |
| — | 不支持业务清单 | §3.30 | 见清单 |

> **#50 UPM / #54 agent 升级不在本端支持面**：索引把它们标为"虚拟机侧业务"，不属于任何终端。本端只在界面上反映其结果。

---

### 3.1 选路连接（client-line）

#### 3.1.1 业务数据流

mac 的选路发生在 `SangforVDIClient` 启动阶段，选定后由 `CSAgent` 承载实际的 HTTP/长连接。**本端的选路形态是"按配置优先级连接"**，日志里没有并发探测的写集合可看。

```
mac::SangforVDIClient 读取多线路配置（▶ vdc::config_servlet `/por/config.csp` 下发，或用户填写）
   │
   ▼
mac::SangforVDIClient 逐线路尝试连接
   │
   ▼
 ▶ vdc::mod_twf_cluster 对端接入服务
   │
   ▼
mac::CSAgent 以选中线路作为后续所有 /por/* 请求的 base URL
```

> **链路**：mac::SangforVDIClient 取线路配置 -> mac::SangforVDIClient 尝试连接 -> vdc::mod_twf_cluster 接入 -> mac::CSAgent 绑定 base URL

#### 3.1.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `SangforVDIClient.log` | `ip is en0 :` / `ip is en11 :` | 本机网卡枚举（选路前必看，多网卡环境高发） |
| `SangforVDIClient.log` | `VDI begin to start` | 客户端启动 |

#### 3.1.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026040700218 | 登录失败，客户端解析不出 VDC 域名 | SSL VPN 场景下域名解析配置有问题 | 改为用 IP 登录，或修正 DNS/SSL VPN 配置 |
| Q2026051100067 | 输入账号密码后等待，提示网络中断 | 网络瞬时卡顿导致请求超时 | 重试；持续则排查网络稳定性 |

#### 3.1.4 排障指南

1. **mac 多网卡（`en0`/`en11` 等）是高频坑**：日志会列出所有网卡 IP，客户端可能选中了错误的出口。先确认走的是哪张网卡的 IP。
2. "浏览器能开网页、客户端连不上"请看 §3.23 的代理问题，与本节的选路是两回事。
3. mac 无 `Test-NetConnection`，用 `nc -vz <ip> <port>` 验端口。

---

### 3.2 用户名认证（client-userauth）

#### 3.2.1 业务数据流

**mac 的认证不在主客户端里，而在 `CSAgent` 的 `UDMManager`**——认证与全部 `/por/*` 请求都放在 Agent 侧（`CSAgent/Sources/Agent/UDMManager.h:32` 定义 `UDM_CONFIG_BEFORE_LOGIN_URL = "/por/login_auth.csp"``）[READ]。

```
mac::SangforVDIClient 采集用户名密码
   │
   ▼
mac::CSAgent UDMManager 请求 /por/login_auth.csp（登录取配置）
   │
   ▼
 ▶ vdc::mod_twf_cluster（或 UDM /por/udm_rclist.csp）校验并签发 twfid
   │
   ▼
mac::CSAgent 保存 twfid，供后续 rclist / conf 复用
   │
   ▼
mac::SangforVDIClient 显示资源页
```

> **链路**：mac::SangforVDIClient 采集凭据 -> mac::CSAgent UDMManager 请求 login_auth.csp -> vdc 签发 twfid -> mac::CSAgent 保存 -> mac::SangforVDIClient 显示资源页

#### 3.2.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `CSAgent.log` | `UDMLoginManager` | UDM 登录管理（样板中 `logoutUDM` 出现 10 次） |
| `CSAgent.log` | `login_auth` | 登录前配置请求 |

> **注意 mac 的日志分布**：`SangforVDIClient.log` 只有 662 行、内容以 `AppDelegate` 启动与主题更新为主，**认证与资源请求的日志在 `CSAgent.log`**。这是排查 mac 登录问题最容易走错的一步。

#### 3.2.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2024081601002 | 提示"操作失败，可能服务器太忙" | VDC 上该用户认证未启用 | 编辑用户并重新保存，触发用户认证信息 |
| Q2026050701491 | 登录报错 | 客户端版本过旧，不适配新版 macOS | 升级到 5.9.6 及以后版本 |
| Q2026030200546 | 反复安装/升级失败后登录报错 | 客户端安装文件残留 | 彻底卸载后重装 |
| Q2026040700218 | 域名解析不出 IP | SSL VPN 下域名解析配置问题 | 改用 IP 登录 |

#### 3.2.4 排障指南

1. **先看对文件**：登录类问题看 `CSAgent.log`，不要只看 `SangforVDIClient.log`。
2. 版本兼容是 mac 特有的高发根因（案例 Q2026050701491）——新版 macOS（如 26.x）常需要新版客户端。
3. "反复安装失败"（案例 Q2026030200546）需彻底卸载：删除 `/Applications/SangforVDIClient.app`、`~/Library/Application Support/Sangfor`、LaunchDaemons 中的 plist。
4. 认证未启用（案例 Q2024081601002）在客户端侧无异常日志，必须到 VDC 核对。

---

### 3.3 证书认证（client-certauth）

#### 3.3.1 业务数据流

mac 的证书由 **`CSMonitor` 负责导入**（日志 `import cert result: 0`），认证时 `CSAgent` 使用已导入的证书。**本端是预导入模式**：证书在认证之前就已经落到客户端自己的存储里。

```
mac::CSMonitor 定时 import cert（导入 ▶ vdc::mod_twf 证书到系统钥匙串）
   │
   ▼
mac::CSAgent 使用已导入证书发起认证
   │
   ▼
 ▶ vdc::mod_twf（`mod_twf.so`）校验证书链并签发 twfid
```

> **链路**：mac::CSMonitor 导入证书 -> mac::CSAgent 用证书认证 -> vdc 校验签发 twfid

#### 3.3.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `CSMonitor.log` | `import cert result: <n>` | 证书导入结果（0 成功） |
| `CSMonitor.log` | `ImportCert ... status(256) WEXITSTATUS false` | 导入命令失败 |
| `CSAgent.log` | `cert` | 认证时的证书使用 |

#### 3.3.3 历史案例

暂无以 mac 证书认证为独立根因的案例。相关表现可参考 §3.2。

#### 3.3.4 排障指南

1. **证书认证失败先看 `CSMonitor.log` 的 `import cert result`**——这是本端认证链的第一环。
2. `status(256) WEXITSTATUS false` 表示导入命令执行失败，通常是钥匙串权限或系统安全策略（如需要用户在"隐私与安全性"中授权）。
3. 若证书已导入但仍失败，检查证书是否被系统信任（`security find-certificate`）。

---

### 3.4 tcmgr 长连接（client-tcmgr）

#### 3.4.1 业务数据流

mac 的 tcmgr 长连接由 `CSAgent`（`cms` 模块）维持，负责策略下发。**策略不生效时先看 `CSAgent` 是否在、tcmgr 是否连着。**

```
mac::CSAgent cms 模块与 ▶ vdc::tcmgrd 建长连接
   │
   ▼
 ▶ vdc::tcmgrd 下发策略/指令
   │
   ▼
mac::CSAgent 解析并分发到相应模块
   │
   ▼
mac::SangforVDIClient 刷新界面 / mac::RVLSession 应用变更
```

> **链路**：mac::CSAgent cms 建长连接 -> vdc::tcmgrd 下发 -> mac::CSAgent 分发 -> 界面/会话应用

#### 3.4.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `CSAgent.log` | `cms::OnRead` | 长连接收包 |

#### 3.4.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `Q2025111201375` | 策略改动长时间不生效 | VDC 侧 SSH 互信失效 | 修复 VDC 侧互信（根因在服务端） |

#### 3.4.4 排障指南

1. 判据：**策略改动长时间不生效 + 重新登录立刻生效 = tcmgr 断连**。
2. mac 上 tcmgr 断开常与休眠/唤醒有关——mac 笔记本合盖后长连接易断，唤醒后需观察是否自动重连。

---

### 3.5 timequery 长连接（client-timequery）

#### 3.5.1 业务数据流

mac 的 timequery 由 `CSAgent` 维护，**与登录认证走同一套 `/por/*` 通道**。

```
mac::CSAgent 与 ▶ vdc::tcmgrd 建 timequery 长连接
   │
   ├─ 校时
   ├─ 在线状态上报
   └─ 网络质量上报
```

> **链路**：mac::CSAgent 建 timequery -> vdc 校时/在线状态

#### 3.5.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `CSAgent.log` | `time` / `TimeQuery` | 校时与长连接 |

#### 3.5.3 历史案例

暂无 mac 端 timequery 专有案例。

#### 3.5.4 排障指南

1. mac 休眠唤醒后校时最容易出问题——唤醒后若证书认证报"证书尚未生效"，先查 timequery。
2. mac 的选路**不依赖** timequery 存活，所以"选路正常但时间不对"在本端是可能出现的组合。

---

### 3.6 资源请求（client-rclist）

#### 3.6.1 业务数据流

**mac 的 rclist 由 `CSAgent` 发起**（`Agent::GetConfig(XML_RESOURCE)` → `/por/rclist.csp?rnd=1234`，`CSAgent/Sources/Agent/Agent.cpp:194-207`）[READ]，返回的 XML 由 `RcManager`/`RcParser` 解析。

```
mac::CSAgent Agent::GetConfig(XML_RESOURCE) 请求 /por/rclist.csp?rnd=1234
   │
   ▼
 ▶ vdc::mod_twf_cluster 返回资源列表 XML
   │
   ▼
mac::SangforVDIClient RcManager 解析 rclist XML（找 rclist 节点）
   │
   ▼
mac::SangforVDIClient RcParser 解析条目 → 资源页
```

> **链路**：mac::CSAgent 请求 rclist -> vdc 返回 XML -> mac::SangforVDIClient RcManager 解析 -> RcParser 生成资源页

#### 3.6.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `CSAgent.log` | `rclist` | 资源列表请求 |
| `SangforVDIClient.log` | `RcManager has no rclist` | **解析失败**：XML 里没有 rclist 节点 |

#### 3.6.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| 27014 | 获取独享桌面配置失败 | `vdid` 通过 Unix socket 发送结构体过大，长时间运行后连续内存不足 | 打包修复并重启 `vdid`（5410R1 以下） |

#### 3.6.4 排障指南

1. `RcManager has no rclist` 是 mac 独有的明确错误行，出现即说明 XML 解析环节失败（`RcManager.cpp:342-350`）[READ]。
2. 资源页为空仍要先区分"请求没发出 / 被拒 / 解析出 0 条"这三态，再往下查。

---

### 3.7 资源配置请求（client-rcvisitor）

#### 3.7.1 业务数据流

同样由 `CSAgent` 发起（`/por/conf.csp?clientver=<版本>`），注意 mac 请求 conf 时**带 `clientver`**——版本号是配置决定的输入之一。

```
mac::CSAgent Agent::GetConfig(XML_CONFIG) 请求 /por/conf.csp?clientver=<ver>
   │
   ▼
 ▶ vdc::mod_twf_cluster 按客户端版本返回适配配置
   │
   ▼
mac::SangforVDIClient 解析配置 → 拉起 RVLSession
```

> **链路**：mac::CSAgent 请求 conf.csp?clientver -> vdc 按版本返回配置 -> mac::SangforVDIClient 解析 -> 拉起 mac::RVLSession

#### 3.7.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `CSAgent.log` | `conf.csp` / `clientver` | 配置请求 |

#### 3.7.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026050701491 | 配置获取失败/登录报错 | 客户端版本过旧 | 升级客户端 |

#### 3.7.4 排障指南

1. **`clientver` 是 mac 的关键点**：VDC 会按版本返回不同配置，版本过老时可能返回不兼容配置（案例 Q2026050701491）。
2. 排查时把 `clientver` 的实际值与 VDC 支持的版本范围核对。

---

### 3.8 会话进程分发（mac 独有：单进程按类型分流）

#### 3.8.1 业务数据流

mac **只有一个会话二进制 `RVLSession`**。所有会话都由它承载，靠**会话目录名前缀**与内部类型字段区分。目录名格式为 `RVLSession_<type>_<id>/`，样板中见到 `_15_` 与 `_6_` 两种[READ]。

```
mac::SangforVDIClient 点击资源 → 拿到配置
   │
   ▼
mac::SangforVDIClient 以 RVLSession_<type>_<id> 形式启动 RVLSession
   │
   ├─ type 对应虚拟桌面 → 走 SPICE → §3.10
   ├─ type 对应 sbc1     → 走 NGS   → §3.9
   └─ type 对应 sbc2     → 走 SDX   → §3.22
   │
   ▼
mac::RVLSession 内部按类型初始化对应的通道栈
```

> **链路**：mac::SangforVDIClient 点击资源 -> 启动 mac::RVLSession（按 type 分流）-> 内部初始化 SPICE/NGS/SDX 通道栈

#### 3.8.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `RVLSession_<t>_<id>/RVLSession.log` | `app state change to <n>` | 状态机推进 |
| `SangforVDIClient.log` | `RVLSession` | 会话进程拉起 |

#### 3.8.3 历史案例

见各具体业务节。

#### 3.8.4 排障指南

1. **看目录名前缀就能判断资源类型**，这是 mac 最快的分流判定方式。
2. mac 只有一个会话二进制，因此"会话崩溃"的范围更大——一个 `RVLSession` 崩掉，桌面的和远程应用的都受影响。

---

### 3.9 sbc1 远程应用（#8–#14）

#### 3.9.1 业务数据流

mac 的 sbc1 会话同样由 `RVLSession` 承载，走 NGS 协议对接 `sbc1应用服务端`。

```
mac::SangforVDIClient 点击 sbc1 资源
   │
   ▼
mac::RVLSession 初始化 SRAPC/NGS 通道
   │
   ▼
 ▶ sbc1应用服务端::SRAPWorker 接受会话并拉起应用
   │
   ▼
mac::RVLSession 经 NGS 通道收发画面/输入/音频
```

> **链路**：mac::SangforVDIClient 点资源 -> mac::RVLSession NGS 通道 -> sbc1应用服务端::SRAPWorker 拉起应用

#### 3.9.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `RVLSession_<t>_<id>/RVLSession.log` | `SRAP` / `NGS` | sbc1 通道 |
| 客户机 `SRAPWorker.log` | `session` | **服务端侧**，sbc1 排查必看 |

#### 3.9.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | sbc1 应用启动后黑屏 | 工作目录配置错误 | 修正 sbc1 应用的工作目录（根因在服务端配置） |

#### 3.9.4 排障指南

1. mac 的 sbc1 日志与桌面日志**在同一个 `RVLSession.log`**，靠 `SRAP`/`NGS` 关键字过滤，**本端不存在独立的 sbc1 会话日志文件**。
2. 服务端侧排查：看客户机侧 `SRAPWorker.log`（由虚拟机内的服务侧产生）。

---

### 3.10 虚拟桌面通道连接（vdesk-connect）

#### 3.10.1 业务数据流

mac 的虚拟桌面走 SPICE，但**会话状态由 `SF_APP_STATE` 五态驱动**，这比看 channel 日志更直接。

```
mac::SangforVDIClient 拉起 RVLSession_<t>_<id>
   │
   ▼
mac::RVLSession SfSessionState → INIT(0) → CONNECTING(5)
   │
   ▼
 ▶ qemu::spice-server 主通道握手
   │
   ▼
mac::RVLSession → CONNECTED(10)，mIsConnected=1
   │
   ▼
mac::RVLSession 取配置 → mIsConfigOK=1（状态机内的配置标志）
   │
   ▼
 ▶ 虚拟机服务端::RVLAgent 会话内 agent 就绪
   │
   ▼
mac::RVLSession 渲染首帧
```

> **链路**：mac::RVLSession INIT→CONNECTING -> qemu::spice-server 握手 -> mac::RVLSession CONNECTED + 配置OK -> 虚拟机服务端::RVLAgent 就绪 -> 首帧

#### 3.10.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `RVLSession_<t>_<id>/RVLSession.log` | `app state change to <n>, mIsConnected <m>, mIsConfigOK <k>` | **状态机三要素**，mac 排障第一抓手 |
| `RVLSession_<t>_<id>/RVLSession.log` | `0xF001` | SERVER_HELLO 握手包 |
| `RVLSession_<t>_<id>/RVLSession.log` | `RSEST_` | 协议消息码 |

#### 3.10.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2024092601871 | 接入黑屏 | 虚拟机内部显示输出在屏 1，客户端取的是屏 2 数据 | 把屏 1 切为主屏 |
| 33632 | 3D 虚拟机持续黑屏 | HCI 配置文件缺 `need_3d_fastpath: 1`，`host-renderer` 未拉起 | 补配置并重启虚拟机 |
| 29299 | 控制台查看黑屏但 mstsc 正常 | 向日葵等第三方软件虚拟显示设备与 QXL 冲突 | 卸载冲突软件 |

#### 3.10.4 排障指南

1. **先读状态机**：`app state change to 5` 之后没有 `10` = 连不上；到 `10` 但 `mIsConfigOK 0` = 配置没下来。两种处置完全不同。
2. mac 高发的黑屏原因：**屏序问题**（案例 Q2024092601871）——虚拟机主屏不是客户端读的那块屏。**多屏机型上优先查这一条。**
3. 3D 黑屏先查 HCI 配置 `need_3d_fastpath`（案例 33632），这是宿主侧配置，不在终端。

---

### 3.11 虚拟桌面 input / 显示

#### 3.11.1 业务数据流

```
mac::RVLSession 捕获键盘/鼠标/触摸板事件
   │
   ▼
mac::RVLSession 转 SPICE INPUTS 报文
   │
   ▼
 ▶ qemu::spice-server → 虚拟机服务端::guest 输入驱动
   （反向）
 ▶ qemu::spice-server 显示流 → mac::RVLSession 解码渲染
```

> **链路**：mac::RVLSession 捕获输入 -> qemu::spice-server -> 虚拟机服务端::guest 驱动；显示反向推流解码

#### 3.11.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `RVLSession_<t>_<id>/RVLSession.log` | `input` / `keyboard` / `mouse` | 输入通道 |
| `RVLSession_<t>_<id>/RVLSession.log` | `display` / `draw` | 显示通道 |
| `RVLSession_<t>_<id>/tgs.log` | 图形传输 | 渲染相关子日志 |

#### 3.11.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| 2023112800035 | 接入 ARM 架构虚拟机频繁崩溃 | 服务端不支持奇数分辨率，mac 可能发送奇数分辨率 | mac 发送前把奇数调整为偶数 |

#### 3.11.4 排障指南

1. mac 的输入设备包括**触摸板与妙控鼠标**，其事件映射与 PC 鼠标不同，手势可能不被识别。
2. 渲染类问题看 `tgs.log`，它比 `RVLSession.log` 更细。

---

### 3.12 虚拟桌面水印

#### 3.12.1 业务数据流

水印在 mac 终端侧叠加：会话画面到达本地后由客户端叠加水印层，**虚拟机侧看不到水印**。

```
 ▶ vdc::policymgrd 下发水印策略
   │
   ▼
mac::CSAgent 接收并缓存策略
   │
   ▼
mac::RVLSession 渲染层叠加水印
```

> **链路**：vdc 下发策略 -> mac::CSAgent 缓存 -> mac::RVLSession 叠加

#### 3.12.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `RVLSession_<t>_<id>/RVLSession.log` | `watermark` | 水印绘制 |

#### 3.12.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 通道类功能整体失效 | 通道未建立或被策略关闭 | 先确认通道状态，再查策略 |

#### 3.12.4 排障指南

判据：**先确认策略仍在（tcmgr 是否断），再看内容替换是否失败**。

---

### 3.13 放音 / 录音

#### 3.13.1 业务数据流

mac 用 CoreAudio 输出/采集，走 SPICE playback/record 通道。

```
 ▶ qemu::spice-server playback → mac::RVLSession 解码 → CoreAudio 播放
   （录音反向）
mac::RVLSession CoreAudio 采集 → record 通道 → ▶ 虚拟机服务端::guest 音频驱动
```

> **链路**：qemu::spice-server 推音频 -> mac::RVLSession CoreAudio 播放；录音反向

#### 3.13.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `RVLSession_<t>_<id>/RVLSession.log` | `playback` / `record` / `audio` | 音频通道 |

#### 3.13.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| 36824 | mac 26.4 接入崩溃，`rvlsession` 意外退出 | macOS 26.4 官方库缺陷 | 规避：禁用独享桌面资源内的声卡设备（会无声）；或暂不升级 26.4 |

> 该案例表面是崩溃，实际与音频设备初始化路径相关，故归入本节，同时在 §3.28 单列。

#### 3.13.4 排障指南

1. mac 无声音先查"系统设置 → 声音 → 输出"是否被切到别的设备。
2. **macOS 新版本（如 26.4）的系统库缺陷会直接导致 `RVLSession` 崩溃**（案例 36824），这不是配置问题，只能规避或等修复。

---

### 3.14 剪贴板映射

#### 3.14.1 业务数据流

mac 的剪贴板有**独立子日志** `rvlclip.log`，这是本端最方便的排查入口。

```
mac::RVLSession rvlclip 模块监听 NSPasteboard 变化
   │
   ├─ 终端→虚拟机：变化 → 打包 → 剪贴板通道上送
   └─ 虚拟机→终端：收到 → 写入 NSPasteboard
```

> **链路**：mac::RVLSession rvlclip 监听 NSPasteboard <-> 剪贴板通道 <-> 虚拟机服务端::RVLClip

#### 3.14.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `RVLSession_<t>_<id>/rvlclip.log` | `clipboard` / `paste` | 剪贴板同步全过程 |

#### 3.14.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 剪贴板双向失效 | 本端不支持"剪切板审计"，开启该策略后双向失效 | 关闭剪切板审计，或接受本端限制 |

#### 3.14.4 排障指南

1. **开启剪贴板审计后本端双向失效**，容易被误判为客户端缺陷——这是本端的已知限制，不是 bug。
2. mac 的剪贴板受"辅助功能"权限影响，未授权时读写系统剪贴板会静默失败。
3. mac 的表现是**静默不同步**：没有占用类报错，只能从"剪贴板内容没变"反推。

---

### 3.15 虚拟桌面重连

#### 3.15.1 业务数据流

mac 的重连在状态上表现为 `CONNECTED(10) → RECONNECTING(15) → CONNECTED(10)`。

```
mac::RVLSession 检测断链
   │
   ▼
mac::RVLSession 状态 → RECONNECTING(15)
   │
   ├─ 成功 → CONNECTED(10)，重绘
   └─ 失败 → 重试或 CLOSED(20)
```

> **链路**：mac::RVLSession 断链 -> RECONNECTING(15) -> 成功回 CONNECTED(10) 或 CLOSED(20)

#### 3.15.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `RVLSession_<t>_<id>/RVLSession.log` | `app state change to 15` | 进入重连 |
| `RVLSession_<t>_<id>/RVLSession.log` | `app state change to 20` | 会话关闭 |

#### 3.15.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 断线重连反复失败 | 重连标志位未复位 | 重启会话进程；修复重连标志 |

#### 3.15.4 排障指南

1. **数值 `5↔15` 反复跳 = 重连风暴**，底层网络问题，不要去调客户端参数。
2. mac 笔记本合盖会导致必然断链，唤醒后的首次重连失败属常见，重试即可。

---

### 3.16 分辨率同步与多屏

#### 3.16.1 业务数据流

**mac 的分辨率同步是本端最容易出问题的一项**，因为 Retina 缩放与奇数分辨率机制特殊。

```
mac::RVLSession 读取窗口尺寸与 Retina 缩放
   │
   ▼
mac::RVLSession 计算目标分辨率（**若为奇数需先调为偶数**）
   │
   ▼
 ▶ qemu::spice-server 下发显示模式
   │
   ▼
 ▶ 虚拟机服务端::VDDisplay 调整 guest 分辨率
```

> **链路**：mac::RVLSession 读尺寸/缩放 -> 奇数调偶 -> qemu::spice-server 下发 -> 虚拟机服务端::VDDisplay 调整

#### 3.16.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `RVLSession_<t>_<id>/RVLSession.log` | `resolution` / `width` / `height` | 分辨率计算与下发 |

#### 3.16.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| 2023112800035 | 接入 ARM 架构虚拟机频繁崩溃 | 服务端不支持奇数分辨率，mac 发送了奇数分辨率 | 客户端发送前把奇数调整为偶数 |

#### 3.16.4 排障指南

1. **奇数分辨率是 mac 的头号坑**（案例 2023112800035）：Mac 的缩放比例常算出奇数宽或高，服务端 ARM 架构不支持，直接崩。排查时把实际下发的分辨率打印出来看奇偶。
2. Retina 屏下"分辨率看着对但画面模糊"是缩放问题，不是同步失败。
3. 多屏时注意 mac 的"显示器排列"设置会影响下发的主屏，与 §3.10 的屏序黑屏相关。

---

### 3.17 SGAX 3D（#24）——**#25 SGAX2 不在本端支持面**

#### 3.17.1 业务数据流

SGAX 依赖宿主侧的 `host-renderer`，mac 端只是消费方。

```
 ▶ 虚拟机服务端::VDGAX 截获 OpenGL（SGAX 1.0）
   │
   ▼
 ▶ qemu::host-renderer（需 need_3d_fastpath: 1）
   │
   ▼
 ▶ qemu::spice-server 编码 → mac::RVLSession 渲染
```

> **链路**：虚拟机服务端::VDGAX -> qemu::host-renderer（需 fastpath 配置）-> qemu::spice-server -> mac::RVLSession

#### 3.17.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `RVLSession_<t>_<id>/RVLSession.log` | `gax` / `3d` | 3D 协商 |
| 宿主 `sfvt_qemu_<vmid>.log` | `host-renderer` / `fastpath` | 宿主侧渲染进程 |

#### 3.17.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| 33632 | 3D 虚拟机持续黑屏 | HCI 配置缺 `need_3d_fastpath: 1`，QEMU 启动未加 fast-path 设备，`host-renderer` 未拉起 | 补配置并重启虚拟机 |

#### 3.17.4 排障指南

1. SGAX 不通先看宿主是否起了 `host-renderer`，这是 mac 3D 黑屏的最常见根因（案例 33632）。
2. 该项与终端无关，换任何端都一样——所以"只有 mac 黑屏"应优先怀疑 mac 侧的分辨率/屏序，而不是 3D。

---

### 3.18 虚拟打印（#26）——**本端不在支持面**

#### 3.18.1 业务数据流

**按 62 项索引 #26，虚拟桌面虚拟打印仅 windows/linux 支持，mac 不在支持面**，本节不描述打印业务流。若在 `RVLSession.log` 里看到 `printer` 相关行，那是 spice 通道的组件注册痕迹，**不代表本端具备打印业务**；需要打印请改用 windows/linux 客户端，或在虚拟机内直接连接网络打印机。
> **链路**：无（#26 本端不支持，不构成打印业务链路）

#### 3.18.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `RVLSession_<t>_<id>/RVLSession.log` | `print` / `printer` | **仅组件注册痕迹，非业务可用** |

#### 3.18.3 历史案例

暂无 mac 虚拟打印专有案例。

#### 3.18.4 排障指南

用户反馈"mac 上打印机不可用"属于**预期行为**，不是故障；需要打印请改用 windows/linux 客户端，或在虚拟机内直接连接网络打印机。

---

### 3.19 USB 映射

#### 3.19.1 业务数据流

mac 的 USB 重定向走 **`IOKit`/`IOUSBHost`** 层：设备在系统层被接管后再转成远程设备，**没有虚拟总线驱动**。

```
mac::RVLSession 通过 IOKit 枚举 USB 设备
   │
   ▼
mac::RVLSession 按策略筛选可映射设备
   │
   ▼
 ▶ qemu::spice-server usbredir → 虚拟机服务端::guest USB 驱动
```

> **链路**：mac::RVLSession IOKit 枚举 -> 策略筛选 -> usbredir 通道 -> 虚拟机服务端::guest USB 驱动

#### 3.19.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `RVLSession_<t>_<id>/RVLSession.log` | `usb` / `usbredir` | USB 通道 |

#### 3.19.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | USB 设备不映射 | 设备未在白名单 | 策略组中允许对应类型 |

#### 3.19.4 排障指南

1. mac 对 USB 设备的访问受**系统完整性保护（SIP）**与"安全性"授权影响，未授权时枚举不到。
2. 本端的连接规则**不落在用户目录的配置文件里**，所以"残留规则"类排查法在本端不适用。

---

### 3.20 高拍仪（UVC）

#### 3.20.1 业务数据流

```
mac::RVLSession IOKit 识别 UVC 设备 → 走 UVC 重定向
   │
   ▼
 ▶ qemu::spice-server → 虚拟机服务端::guest UVC driver
```

> **链路**：mac::RVLSession 识别 UVC -> UVC 通道 -> 虚拟机服务端::guest UVC 驱动

#### 3.20.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `RVLSession_<t>_<id>/RVLSession.log` | `uvc` / `camera` | UVC 通道 |

#### 3.20.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 摄像头启用后视频会议闪退 | 摄像头通道被独占 | 关闭占用该摄像头的其它应用后重试 |

#### 3.20.4 排障指南

1. **mac 的摄像头权限是系统级开关**（`系统设置 → 隐私与安全性 → 摄像头`），未授权则任何应用都取不到，先查这里。
2. mac 上 USB 摄像头被系统原生相机占用时无法重定向。

---

### 3.21 触摸屏

#### 3.21.1 业务数据流

mac 本身极少接触摸屏，方案以触摸事件映射为主。

```
mac::RVLSession 接收触摸/触控板事件
   │
   ▼
mac::RVLSession 转绝对坐标 → SPICE inputs
   │
   ▼
 ▶ 虚拟机服务端::guest 触摸屏驱动
```

> **链路**：mac::RVLSession 触摸事件 -> 转绝对坐标 -> SPICE inputs -> 虚拟机服务端::guest 驱动

#### 3.21.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `RVLSession_<t>_<id>/RVLSession.log` | `touch` / `pointer` | 触摸映射 |

#### 3.21.3 历史案例

暂无 mac 触摸屏专有案例。

#### 3.21.4 排障指南

参考 §3.16 的坐标与 DPI 问题，触摸错位通常同源。

---

### 3.22 sbc2 远程应用（#36–#44）

#### 3.22.1 业务数据流

mac 的 sbc2 由 `RVLSession` 承载，走 SDX 对接 `sbc2应用服务端`（`sdxhost`）。

```
mac::SangforVDIClient 点击 sbc2 资源
   │
   ▼
mac::RVLSession（该会话目录 type 为 sbc2）初始化 SDX 通道
   │
   ▼
 ▶ sbc2应用服务端::sdxhost 监听 8800-8809 接入
   │
   ▼
 ▶ sbc2应用服务端::xapp 拉起应用 → xcapture 抓窗口
   │
   ▼
mac::RVLSession 渲染应用窗口
```

> **链路**：mac::SangforVDIClient 点资源 -> mac::RVLSession SDX 通道 -> sbc2应用服务端::sdxhost -> xapp 拉起 -> xcapture 抓窗口 -> mac::RVLSession 渲染

#### 3.22.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `RVLSession_<t>_<id>/RVLSession.log` | `sdx` / `sbc` | SDX 通道 |
| 客户机 `sdx_<user>.log` | `xapp` / `xcapture` | **服务端侧** |

#### 3.22.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | sbc2 应用打不开 | RD 授权模式不匹配 / 端口 7171/7172 被拦截 | 校正授权模式；放通端口 |

#### 3.22.4 排障指南

1. 本端**没有 sbc2 独立会话日志文件**。sbc2 日志在 `RVLSession.log` 里，用 `sdx`/`sbc` 过滤。
2. 服务端排查：看客户机侧 `sdx_<user>.log`（由虚拟机内的服务侧产生）。
3. mac 的 SDX 连接对网络抖动更敏感，无线网络下容易掉。

---

### 3.23 浏览器联动登录 / aTrust 联动登录

#### 3.23.1 业务数据流

mac 的 Agent（`CSAgent`）**同时是本地 web 服务**，外部程序直接调它。

```
浏览器点击「打开 VDI 客户端」
   │
   ▼
 ▶ mac::浏览器 调用 https://127.0.0.1:<port>/...（CSAgent 内 mongoose HTTP 服务）
   │
   ▼
mac::CSAgent cms 校验并拉起 mac::SangforVDIClient
   │
   ▼
mac::CSAgent UDMManager 走 §3.2 认证
```

aTrust 场景则由 `CSAgent` 的 `GetAtrustInfo` 取 aTrust 信息后联动。

> **链路**：浏览器 -> mac::CSAgent（本地 web 服务）校验 -> 拉起 mac::SangforVDIClient -> UDMManager 认证

#### 3.23.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `CSAgent.log` | `InitMongoose` / `RunWebServer` | **本地 web 服务启动**（样板各 4 处） |
| `CSAgent.log` | `GetClientIPInfo` / `GetAtrustInfo` | 客户端 IP 与 aTrust 信息获取 |
| `CSAgent.log` | `cms::OnRead` | 收到外部请求 |

#### 3.23.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026010500785 | 网络恢复后无法登录 | Agent 判断客户端进程存在，不重启客户端，导致没有连 VDC 流程 | 替换客户端文件 |
| Q2025122800122 | aTrust 场景单终端登录不上 | aTrust 场景不需直连访问，客户端仍尝试直连 | 替换为强制走代理的会话文件 |
| （LightRAG 汇总） | 后台进程无法解析域名，浏览器可解析 | 代理软件未做系统级代理 | 让代理软件做系统级代理，或写 `/etc/hosts` |

#### 3.23.4 排障指南

1. **mac 上 Agent 挂了本地 web 服务也挂**（同一进程），所以"浏览器点 VDI 没反应"要查 `CSAgent` 是否活——先看 `CSMonitor.log` 有没有在反复拉起。
2. `InitMongoose`/`RunWebServer` 没出现 = web 服务没起来，外部调用必然失败。
3. 代理类问题特征是"浏览器能开网页、客户端不行"。

---

### 3.24 UPM / 单点登录——本端所承担的部分

#### 3.24.1 业务数据流

**本端只承担这条链路的两端**：登录完成后刷新 UPM 状态界面；SSO 则在会话建立时把凭据上送。**中间全部环节在客户机内**，本端不参与，也不产生对应日志。

```
（UPM —— 本端只做最后一步）
mac::SangforVDIClient 完成登录
   │
   ▼
 ▶ 客户机内完成配置盘的挂载、还原与状态上报
   │
   ▼
 ▶ vdc::vmmgrd 接收状态（`VM_UPM_*`）并落库
   │
   ▼
mac::SangforVDIClient 收到状态刷新界面

（SSO —— 本端只做上送）
mac::RVLSession 经主通道上送凭据
   │
   ▼
 ▶ 主通道搬运至客户机
   │
   ▼
 ▶ 客户机内完成自动登录
```

> **链路**：UPM：mac::SangforVDIClient 登录 -> 客户机内挂载还原与上报 -> ▶ vdc::vmmgrd 落库 -> mac::SangforVDIClient 刷新界面；SSO：mac::RVLSession 上送 -> 客户机内注入并自动登录

#### 3.24.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `SangforVDIClient.log` | `RefreshRC` / `resource` | 登录后资源/状态刷新 |
| `RVLSession.log` | `sso` / `credential` | 凭据是否被上送 |

> **本端看不到 UPM 的挂载与还原日志**：这类文件在客户机内产生，不在终端上。**在 mac 日志里找 UPM 挂载失败必然找不到。**

#### 3.24.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 开机风暴时登录失效 | 单点登录通知线程超时过短 | 通知线程超时延长至 10 分钟 |

#### 3.24.4 排障指南

1. **UPM 报障先判"是不是本端的问题"**：本端只刷新界面。**界面根本不刷新 = 本端问题；界面刷了但配置没还原 = 问题在客户机内，本端日志里没有证据。**
2. **SSO 失败先看 `RVLSession.log` 里凭据有没有上送**：本端没上送，后面必然失败；上送了仍不登录，问题在客户机侧。
3. 开机风暴场景下的 SSO 失效是超时问题，特征为"重试能成功"。

---

### 3.25 客户端升级（agent 升级不在本端）

#### 3.25.1 业务数据流

**本端只升级客户端自身（`.app`）**。客户机内的 agent 升级由客户机侧的组件完成，本端既不参与也不产生日志。

```
mac::SangforVDIClient 登录时检查版本
   │
   ▼
 ▶ vdc::httpd / ▶ vdc::agentd 提供版本清单与包
   │
   ▼
mac::SangforVDIClient 下载 → 触发安装（需用户确认/管理员权限）
   │
   ▼
安装日志：SangforVDIClient.install.log
```

> **链路**：mac::SangforVDIClient 检查版本 -> ▶ vdc::httpd + ▶ vdc::agentd 提供清单 -> 下载安装 -> SangforVDIClient.install.log

#### 3.25.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `SangforVDIClient.install.log` | `install` / `pkg` | 安装过程（**本端独有日志**） |
| `SangforVDIClient.log` | `update` / `version` | 版本检查 |

#### 3.25.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `Q2026030200546` | 反复安装/升级失败 | 安装文件残留 | 彻底卸载后重装 |
| `Q2026051300048` | 升级后仍异常 | 版本不足 | 迁移至 5.9.6 |

#### 3.25.4 排障指南

1. mac 升级需要**管理员授权**（安装 pkg），无权限时静默失败，查 `SangforVDIClient.install.log`。
2. `install.log` 是本端独有的证据来源——**装了什么、什么时候装的，只看它**。
3. **"客户机里 agent 版本旧"不是本端能修的问题**：本端只有 `.app` 升级链路，agent 侧的升级在客户机内完成。

---


### 3.26 客户端主题更新

#### 3.26.1 业务数据流

mac 的主题更新由 `ConfManager` 与 `Common.mm` 实现，**替换方式是分钟级 `mv`**。

```
mac::CSAgent 取主题配置（PcTheme）
   │
   ▼
mac::SangforVDIClient ConfManager 比对远端 md5 与本地（ConfManager.cpp:462-490）
   │
   ├─ 相同 → 结束
   └─ 不同 → 下载 → Common.mm 解压替换（mv，分钟级完成）
```

> **链路**：mac::CSAgent 取主题配置 -> mac::SangforVDIClient ConfManager 比对 md5 -> Common.mm 下载替换

#### 3.26.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `SangforVDIClient.log` | `theme` / `md5` | 主题比对与下载 |

#### 3.26.3 历史案例

暂无 mac 主题专有案例。

#### 3.26.4 排障指南

1. **mac 的主题替换是分钟级 `mv`，不是即时生效**，也不是"必须重启"。用户反馈"等了一会儿才变"属正常。
2. mac 的主题生效方式是**后台替换文件**，耗时到分钟级，**不是即时重建窗口**。

---

### 3.27 关闭会话 / 注销 / 退出

#### 3.27.1 业务数据流

```
mac::SangforVDIClient 用户注销
   │
   ▼
mac::SangforVDIClient 结束所有 RVLSession 会话
   │
   ▼
mac::CSAgent UDMLoginManager logoutUDM 清登录态（样板 10 处）
   │
   ▼
回到登录界面（Agent 与 CSMonitor 保持运行）
```

> **链路**：mac::SangforVDIClient 结束会话 -> mac::CSAgent logoutUDM 清登录态 -> 回登录界面

#### 3.27.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `CSAgent.log` | `logoutUDM` | 清除 UDM 登录态 |
| `RVLSession_<t>_<id>/RVLSession.log` | `app state change to 20` | 会话关闭 |

#### 3.27.3 历史案例

暂无 mac 注销专有案例。

#### 3.27.4 排障指南

1. mac 注销后 `CSAgent` 与 `CSMonitor` **仍继续运行**，这是设计行为（要持续看护），不要误判为"没退干净"。
2. 会话是否真的关掉，看 `app state change to 20`。

---

### 3.28 mac 端专有坑（跨章节汇总）

| 坑 | 说明 | 相关章节 |
|---|---|---|
| macOS 新版本库缺陷 | 26.4 等新系统官方库问题导致 `RVLSession` 崩溃（案例 36824） | §3.13 |
| 奇数分辨率 | Mac 缩放算出奇数尺寸，ARM 架构虚拟机会崩（案例 2023112800035） | §3.16 |
| 屏序黑屏 | 虚拟机主屏不是客户端读的屏（案例 Q2024092601871） | §3.10 |
| 安装残留 | 残留文件导致反复安装失败（案例 Q2026030200546） | §3.2/§3.25 |
| 剪贴板静默失败 | 无报错、只是不同步；且不支持剪贴板审计 | §3.14 |
| 系统级权限 | 摄像头/麦克风/辅助功能/钥匙串需要用户授权，未授权则静默失败 | §3.14/§3.20 |
| 休眠断链 | 合盖必断，唤醒后需重连 | §3.15 |
| 多网卡选路 | `en0`/`en11` 多网卡可能选错出口 | §3.1 |

---

### 3.29 mac 端排障前必须知道的六个实现特征

> 单端罗列。每一条都会改变"日志去哪找、问题归谁"。

| 特征 | 本端表现 | 排障含义 |
|---|---|---|
| 会话进程 | 单进程 `RVLSession` 承载全部会话类型 | 一个进程崩 = 全部会话断 |
| 认证位置 | 在 `CSAgent`（`UDMManager`），不在主客户端 | 认证日志去 `CSAgent.log` 找 |
| 证书 | **预导入**（`CSMonitor` 的 `import cert result`） | 认证失败先看导入是否成功 |
| 主题生效 | 分钟级后台替换文件 | **不会立即生效**，不是失败 |
| Agent 守护 | **有 `CSMonitor` 看护** | Agent 短暂消失会自动恢复 |
| 剪贴板审计 | **不支持** | 开启该策略后双向失效是已知限制 |

---

### 3.30 mac 不支持 / 不适用的业务

| # | 业务 | 原因 | 证据 |
|---|---|---|---|
| 25 | SGAX2（3D 二代） | 本端无此能力 | 索引 #25 仅 windows/debian；**本端支持的是 #24 SGAX**（§3.17） |
| 26 | 虚拟打印 | 本端无此能力 | 索引 #26 仅 windows/linux |
| 27 | 虚拟桌面视频重定向（MMR） | 本端无此能力 | 总册 §5.3 |
| 28 | 网页视频重定向（H5MMR） | 本端无此能力 | 总册 §5.4 |
| 29 | 极域广播 | 本端无此能力 | 总册 §5.5 |
| 30 | 课表切换 | 本端无此能力 | 总册 §6.1 |
| 33 | 手写屏（DisplayLink） | 本端无此能力 | 总册 §5.8 |
| 35 | 磁盘映射 | 本端无此能力 | 总册 §5.9 |
| 45 | 双网切换 | 本端无此能力 | 总册 §1.6 |
| 48 | 客户机认证 | 本端无此能力 | 总册 §1.8 |
| 53 | 虚拟机同步 ip | 本端不承担该业务 | 总册 §6.5 |
| 59–62 | VDC 控制台登录等 4 项 | VDC 自身业务 | 总册 §7 |

---

## 四、待确认项

| # | 事项 | 现状 | 需要什么 |
|---|---|---|---|
| 1 | `RVLSession_<type>_<id>` 中 `type` 各数值到资源类型的完整映射 | 只见到 `_15_` 与 `_6_` 两种，具体对应关系未确认 | 查启动参数构造代码 |
| 2 | mac 选路的具体算法 | 仅知"逐线路尝试"，未见并行探测逻辑 | 读选路源码 |
| 3 | `tgs.log` 的完整职责 | 仅判断为图形传输子模块 | 读源码确认 |
| 4 | mac 是否存在独立的 sbc1 会话日志 | 目前判断与桌面共用 `RVLSession.log` | 需 sbc1 现场日志验证 |
| 5 | `CSAgent` 的本地 HTTP 端口是否固定 | 样板未见端口号 | 查源码或现场 `lsof -i` |