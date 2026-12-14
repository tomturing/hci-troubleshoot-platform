# Linux PC 客户端（linux）

> **端名**：`linux`｜**代码根**：`vdi-linux-client/src/`（主工程 `vdi_client`、登录界面 `vdi_local_client`、本地 Agent `vdi_webui_agent`、会话 `vdi_session`/`rapp_session`）
> **本册定位**：以 **linux 终端为落点**，逐项梳理该端**支持**的业务在本端的实现流程。节点统一写成 `linux::<模块> <操作>`；链路上非本端的跳转节点带 **`▶`** 标记。
> **证据分级**：`[READ]` 直接读源码/日志确认；`[KB]` 仅知识库支撑；`[INFER]` 推断。无证据处直写 `[待确认]`。
> **历史案例**：来自 LightRAG（http://10.70.87.151:8025）。
> **关联文档**：`vdi-kbs-business-flows.md`（总册，按业务）、`vdi-kbs-workflow-linux.md`（本端工作流）、`vdi-kbs-process.md`（进程矩阵）。

---

## 一、终端描述

linux 端是 aDesk 的 PC 胖终端形态之一，装在用户的 Linux 桌面（Ubuntu/Debian/CentOS 等）上。**客户端装在通用 Linux 上、与桌面环境共存**，不是整机镜像；因此本端必须处理与 X11/Wayland、各发行版依赖的兼容。

linux 端有三个结构特征，直接决定了本端的排障路径：

第一，**登录界面是独立的本地 Qt 进程，不是网页**。`vdi_local_client` 是纯 Qt 原生界面（`vdi_login_client.log` 中 `adeskwidget.cpp`、`resourcepage.cpp` 各数十处），后台服务则是另一个进程 `vdi_client`。**两者分离，各有日志，各能单独重启。**

第二，**`vdi_webui_agent` 才是 linux 的"ECAgent 等价物"，且端口固定 31113**。（`vdi_webui_agent.log` 中 `listen port:31113` 出现 395 次。）它有独立的鉴权保活体系（`AuthKeepManager.cpp` 3963 处、`AuthKeyService.cpp` 2871 处），这是 linux 端最重的模块之一。

第三，**会话进程由 `vdi_client` 以 `fork + execlp` 拉起，且设了 `PR_SET_PDEATHSIG`**（`AgentService.cpp:2166-2172`）。这意味着**父进程 `vdi_client` 一死，会话进程会被内核 SIGTERM 杀掉**——**"客户端一崩，所有会话立即全断"在本端是设计行为，不是缺陷。**同时，会话进程的配置**不走命令行**，而是启动后经 JSON-RPC `get_session_params` 反向向 `vdi_client` 拉取（`spice-0.12.5/client/application.cpp:6341`）。因此会话日志里出现"连不上 `vdi_client.sock`"= 拿不到配置 = 会话必然起不来。

补充一个容易误读的点：linux 的 `vdi_session` 是 **SPICE 0.12.5 的定制版**，其"SRAP"不是另一套协议，而是 SPICE 的**传输层封装**（`vdi_session/spice-0.12.5/transport/srap_tcp.cpp`、`srap_transport.cpp`、`sslvpn.cpp`）[READ]。所以 linux 会话日志的主来源是 `srap_tcp.cpp` 而非 `red_channel.cpp`，看到这一点不要误以为"协议不是 SPICE"。

---

## 二、终端关键进程列表

> **本节只列 linux 终端侧进程**。虚拟机内 `RVLAgent`/`VDAgent`、应用服务器 `sdxhost`/`SRAPWorker`、宿主 `spice-server` 都**不在本表**。

| 名称 | 二进制 | 类型 | 日志 | 职责 |
| --- | --- | --- | --- | --- |
| 启动器 | `vdi_shortcut` | 用户态进程（桌面自启） | `vdi_shortcut.log` | 免密保活：探测登录态、必要时拉起登录界面 |
| 登录界面 | `vdi_local_client` | 用户态 GUI 进程（Qt） | `vdi_local_client.log` | 登录界面、账号/密码/SSO |
| 终端Agent | `vdi_webui_agent` | 用户态常驻进程 | `vdi_webui_agent.log` | 本地 HTTPS 桥（监听 `31113`），浏览器/aTrust 入口 |
| vdi客户端 | `vdi_client` | 后台服务主进程 | `vdi_client.log` | 资源列表、会话编排；被 `PDEATHSIG` 绑定，退出则所有会话失效 |
| 虚拟机会话进程 | `vdi_session` | 用户态进程（每会话一个） | `vdi_session.log` | 虚拟桌面通道连接、图像解码、渲染、音频、录音 |
| sbc1应用会话 | `rapp_session` | 用户态进程 | `rapp_session.log` | sbc1（RDP）远程应用的通道连接与渲染 |
| sbc2应用会话 | `vdi_session` | 同上（**复用同一二进制**） | `vdi_session.log` | sbc2（SDX）远程应用的通道连接与渲染 |
| pc工作站会话进程 | `vdi_session` | 同上（**复用同一二进制**） | `vdi_session.log` | pc 工作站的通道连接与渲染 |
| 托盘 / 导航条 | `vdi_tray`、`vdi_bar` | 用户态进程 | `vdi_tray.log` | 托盘图标、会话导航条 |
| 提权 / 升级 | `vdi_super_agent`、`vdi_update` | 用户态进程 | `vdi_super_agent.log`、`vdi_update.log` | 提权动作、客户端自更新 |
| USB 重定向 | `usbmagicd`、`vdi_usbip` | 系统服务 | `usbmagicd.log`、`vdi_usbip.log` | USB 设备映射与重定向 |

> **sbc1 与 sbc2 走不同二进制**：sbc1 是 `rapp_session`（RDP），sbc2 与虚拟桌面共用 `vdi_session`（SDX/SPICE）。**排障时先看日志名就知道是哪一类资源**——`rapp_session.log` 是 sbc1，`vdi_session.log` 是桌面或 sbc2。

> **本节只列 linux 终端侧进程**。虚拟机内 `RVLAgent`/`VDAgent`、应用服务器 `sdxhost`/`SRAPWorker`、宿主 `spice-server` 不在本表。

### 2.1 角色总览与启动关系

| 角色组 | 进程 | 谁拉起它 | 缺失时的表象 |
|---|---|---|---|
| ① 启动器 | `vdi_shortcut` | 桌面自启 | 免密保活不生效，只能手动开登录界面 |
| ② 登录界面 | `vdi_local_client` | ① 或 用户点击 | 登录界面打不开 |
| ③ 本地 Agent | `vdi_webui_agent` | ② 或 系统服务 | 浏览器/aTrust 点 VDI 无反应；无 `31113` 监听 |
| ④ 后台服务主进程 | `vdi_client` | ③ `fork/exec` | 无资源页；**所有会话立即失效**（PDEATHSIG） |
| ⑤ 虚拟桌面 / sbc2 会话 | `vdi_session` | ④ `fork+execlp` | 点桌面/sbc2 应用无窗口 |
| ⑥ sbc1 会话 | `rapp_session` | ④ `fork+execlp` | sbc1 远程应用无窗口 |
| ⑦ 托盘 / 导航条 | `vdi_tray`、`vdi_bar` | ④ fork | 无托盘图标、无导航条 |
| ⑧ 提权 / 升级 | `vdi_super_agent`、`vdi_update` | ④ | 提权失败、更新不生效 |
| ⑨ USB 重定向 | `usbmagicd`、`vdi_usbip` | 系统服务 | USB 不映射 |

```mermaid
graph LR
    SH[vdi_shortcut] -->|保活失败 exec| LC[vdi_local_client<br/>Qt 登录界面]
    LC -->|op=START_SERVICE| WA[vdi_webui_agent<br/>:31113]
    WA -->|fork/exec| VC[vdi_client<br/>IPC Hub]
    VC -->|fork| TRAY[vdi_tray / vdi_bar]
    VC -->|fork+execlp + PDEATHSIG| SESS[vdi_session<br/>SPICE 桌面/sbc2]
    VC -->|fork+execlp + PDEATHSIG| RAPP[rapp_session<br/>sbc1]
    VC --> SA[vdi_super_agent]
    VC --> UPD[vdi_update]
```

> **IPC 底座**：`/run/sangfor/vdiclient/` 下的 Unix Domain Socket + JSON-RPC 2.0（`libvdibase` 的 `SfJsonRpc`）。**排障时先 `ls /run/sangfor/vdiclient/` 看 socket 是否齐全，比翻日志更快定位"谁没起来"。**

### 2.2 ① 启动器 —— `vdi_shortcut`

| 项 | 内容 |
|---|---|
| 二进制 | `vdi_shortcut`（`vdi-linux-client/src/vdi_shortcut`）[READ] |
| 日志 | `vdi_shortcut.log` |
| 职责 | 免密保活登录：`CheckHasLogined` 读本地登录态；已登录则 `StartKeyAuth(vdcIp)` 向 `vdi_webui_agent` 发 `C_AUTHKEY_S`；失败则 `exec vdi_local_client` |

### 2.3 ② 登录界面 —— `vdi_local_client`

| 项 | 内容 |
|---|---|
| 二进制 | `vdi_local_client`（Qt）[READ] |
| 日志 | `vdi_login_client.log`（370 行，主来源 `remotewebrequester.cpp`/`localwebrequester.cpp`/`adeskwidget.cpp`/`resourcepage.cpp`） |
| 职责 | **本地 Qt 原生**登录界面（PreLoginDialog / LoginDialog）、选路、检查更新、预认证、资源页 |
| 关键点 | 是本地控件，**不是远端网页**；资源列表由 `resourcepage.cpp` 渲染 |

### 2.4 ③ 本地 Agent —— `vdi_webui_agent`

| 项 | 内容 |
|---|---|
| 二进制 | `vdi_webui_agent`（`vdi-linux-client/src/vdi_webui_agent`）[READ] |
| 日志 | `vdi_webui_agent.log`（36655 行，主来源 `Agent.cpp` 10330、`WebServer.cpp` 10187、`SocketServer.cpp` 6261、`AuthKeepManager.cpp` 3963、`AuthKeyService.cpp` 2871） |
| 职责 | 本地 HTTPS `127.0.0.1:31113/CSAgent?op=`；aTrust/浏览器联动；鉴权保活（`AuthKeep*` 四个模块）；`fork/exec` 拉起 `vdi_client` |
| 端口 | **固定 31113**（`listen port:31113` 395 处）[READ] |
| 协议 | 本地 HTTPS + JSON-RPC |

### 2.5 ④ 后台服务主进程 —— `vdi_client`

| 项 | 内容 |
|---|---|
| 二进制 | `vdi_client`[READ] |
| 日志 | `vdi_client.log`（30733 行，主来源 `AdeskClient.cpp` 29455、`RcParser.cpp` 907、`AgentService.cpp` 172、`TcmgrdWorker.cpp` 49、`TimeQry.cpp` 21） |
| 职责 | **IPC Hub**；资源解析（`RcParser`）；tcmgr（`TcmgrdWorker`）与 timequery（`TimeQry`）长连接；会话生命周期；拉起托盘/会话 |
| 关键点 | **会话的父进程**。它一死，会话被内核 PDEATHSIG 杀掉（`AgentService.cpp:2166-2172`） |

### 2.6 ⑤ 虚拟桌面 / sbc2 会话 —— `vdi_session`

| 项 | 内容 |
|---|---|
| 二进制 | `vdi_session`（`SPICEC_NAME`）[READ] |
| 日志 | `vdi_session.log`（1095 行，主来源 `srap_tcp.cpp` 63、`vpn.cpp` 37、`sslvpn.cpp` 24、`srap_transport.cpp` 15） |
| 协议 | **SPICE 0.12.5 + SRAP 传输封装**（`spice-0.12.5/transport/`）[READ] |
| 承载 | `RC_TYPE_VDI`（独享桌面）、`RC_TYPE_WINDOWSBC`（sbc2 旧）、`RC_TYPE_SPICEC_SBC`（sbc2 新） |
| 命令行 | 位置参数：`execlp(SPICEC_NAME, ..., "-i", sessId, "-s", sessSeq)`（`AgentService.cpp:2166-2172`） |
| 配置来源 | **反向 JSON-RPC `get_session_params`**，不是命令行（`application.cpp:6341`） |
| 生命周期 | `fork+execlp` + `prctl(PR_SET_PDEATHSIG, SIGTERM)`（`仓库架构.md:240`） |

### 2.7 ⑥ sbc1 会话 —— `rapp_session`

| 项 | 内容 |
|---|---|
| 二进制 | `rapp_session`（`RAPP_BIN_NAME`）[READ] |
| 日志 | `rapp_session/rapp_session_<sessid>.log`，**按会话 ID 单独建子目录**（WinPR WLog `FileAppender.c:242-244`） |
| 协议 | FreeRDP 2.5.0（RDP） |
| 承载 | `RC_TYPE_WINSERVERSBC`（sbc1） |
| 关键点 | **日志与 `vdi_session.log` 完全分离**。在 linux 上排查 sbc1 却翻 `vdi_session.log` 是常见错误路径 |

### 2.8 ⑦–⑨ 配套进程

| 二进制 | 日志 | 职责 |
|---|---|---|
| `vdi_tray` | `vdi_tray.log`（23312 行） | 系统托盘 |
| `vdi_bar` | 无独立日志（样板未生成） | 会话导航条；内含 `IcmpThread` 做网络等级探测，结果写 `~/.config/sangfor/vdiclient/NetState/<sessid>`（二进制） |
| `vdi_super_agent` | `vdi_super_agent.log`（36751 行） | root 提权代理 |
| `vdi_update` | `vdi_update.log`（103 行） | 版本升级 |
| `usbmagicd` / `vdi_usbip` | `usbmagicd.log`（8333 行）/ `vdi_usbip.log`（311 行） | USB 重定向（USBmagic / USB-IP） |
| `vdi_tool` | — | 诊断工具（socket/ssl/perf） |

---

## 三、终端关键业务流程

本册只收 **linux 端支持**的业务（**46 项**，按 62 项索引 2026-10 更新口径统计），编号与总册对齐；不支持的项在 §3.29。

| # | 业务 | 章节 |
|---|---|---|
| 1–7 | 选路 / 用户名认证 / 证书认证 / tcmgr / timequery / 资源请求 / 资源配置 | §3.1–§3.7 |
| 8 | 会话进程分发 | §3.8 |
| 8–14 | sbc1 远程应用 | §3.9 |
| 15–23 | 虚拟桌面（连接/input/显示/水印/放音/录音/剪贴板/重连/分辨率） | §3.10–§3.18 |
| 24 | SGAX 3D | §3.19（**#25 SGAX2 不在本端支持面**，索引 #25 仅 windows/debian） |
| 26 | 虚拟打印 | §3.20 |
| 31–32,34 | USB / 高拍仪 / 触摸屏 | §3.21–§3.23 |
| 36–44 | sbc2 远程应用 | §3.24 |
| 46–47 | 浏览器联动 / aTrust 联动 | §3.25 |
| 49 | 内嵌套登录（外层仅转发 VDC 地址端口 + 开关，见总册 §1.8.2） | 总册 §1.8.2 |
| 51 | 单点登录（本端只上送凭据） | §3.26（**#50 UPM 属虚拟机侧业务，不在本端支持面**） |
| 52,55–58 | 客户端升级 / 电源快照 / 主题更新 | §3.27 |
| — | 关闭会话 / 注销 | §3.28 |
| — | 不支持清单 | §3.29 |

---

## 三、终端关键业务流程（逐项）

### 3.1 选路连接（client-line）

#### 3.1.1 业务数据流

linux 的选路在 **`vdi_local_client`** 内完成（`remotewebrequester.cpp` / `localwebrequester.cpp`）。**这是本端选路的唯一入口**，`vdi_client` 侧看不到选路过程。

```
linux::vdi_local_client 读取多线路配置
   │
   ▼
linux::vdi_local_client（remotewebrequester） 逐线路请求预认证接口
   │
   ▼
 ▶ vdc::mod_twf_cluster 对端接入
   │
   ▼
linux::vdi_local_client 记录可用线路，供后续认证复用
```

> **链路**：linux::vdi_local_client 取线路 -> remotewebrequester 请求预认证 -> vdc::mod_twf_cluster -> linux::vdi_local_client 记录可用线路

#### 3.1.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `vdi_login_client.log` | `remotewebrequester` / `localwebrequester` | 远端/本地请求 |
| `vdi_login_client.log` | `SelectLine` / `line` | 选路过程 [待确认] |

#### 3.1.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | Linux 客户端登录超时 | 网络不通或 VDC 端口未开放 | 验 TCP 连通性，放通端口 |

> 样板日志为正常登录流程，`UDMAuth`/`AuthVDCByUDM` 在样板 0 命中，选路异常案例需现场日志补充。

#### 3.1.4 排障指南

1. linux 上验端口用 `nc -vz <ip> <port>` 或 `curl -k https://<ip>:<port>/`。
2. 样板日志覆盖的是正常流程，选路异常时若日志里看不出线路尝试，先用 `vdi_tool` 做 socket 诊断。

---

### 3.2 用户名认证（client-userauth）

#### 3.2.1 业务数据流

认证在 `vdi_local_client` 的 Qt 界面内完成，样板日志中 `PswAuthLogin` 出现 6 处[READ]。

```
linux::vdi_local_client LoginDialog 采集用户名密码
   │
   ▼
linux::vdi_local_client（remote/localwebrequester） 请求 ▶ vdc::login_auth_servlet 认证接口
   │
   ▼
 ▶ vdc::mod_twf_cluster 校验并签发 twfid
   │
   ▼
linux::vdi_local_client 保存 twfid → 资源页
   │
   ▼
linux::vdi_local_client 通过 vdi_webui_agent 的 StartService 拉起 vdi_client
```

> **链路**：linux::vdi_local_client 采集凭据 -> 请求 ▶ vdc::login_auth_servlet 认证 -> ▶ vdc::mod_twf 签发 twfid -> linux::vdi_local_client 保存 -> 经 vdi_webui_agent StartService 拉起 vdi_client

#### 3.2.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `vdi_login_client.log` | `PswAuthLogin`（6 处） | 密码认证 |
| `vdi_webui_agent.log` | `StartService: Start Service begin`（`WebServer.cpp:1203`） | **拉起后台服务的入口**（样板 1528 处 `StartService`） |
| `vdi_webui_agent.log` | `InitMongoose:[WebServer] listen port:31113` | web 服务监听就绪 |

> **关键字务必用实测字面量**：`StartService`（不是 `START_SERVICE`）；`listen port:31113`（带冒号）。

#### 3.2.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | Linux 登录后无资源页 | `vdi_client` 未被拉起 | 查 `StartService` 是否出现、`vdi_client` 进程是否存在 |
| （LightRAG 汇总） | 免密保活失败 | `vdi_shortcut` 读不到本地登录态 | 重新登录一次，或查 `vdi_shortcut.log` |

#### 3.2.4 排障指南

1. **linux 的登录与后台是两段**：登录成功不等于 `vdi_client` 起来了。中间隔着 `vdi_webui_agent` 的 `StartService`。
2. 判定"谁没起来"最快的方法：`ls /run/sangfor/vdiclient/` 看 socket 是否齐全 + `ps aux | grep vdi_`。
3. 免密保活链路是 `vdi_shortcut` → `vdi_webui_agent`（`AuthKeepManager`/`AuthKeyService`），失败则退回手动登录。

---

### 3.3 证书认证（client-certauth）

#### 3.3.1 业务数据流

linux 使用本地证书存储（NSS/openssl），由 `vdi_local_client` 读取。

```
linux::vdi_local_client 读取本地证书（NSS DB / PEM）
   │
   ▼
linux::vdi_local_client 证书认证请求
   │
   ▼
 ▶ vdc::mod_twf（`mod_twf.so`）校验证书链签发 twfid
```

> **链路**：linux::vdi_local_client 读本地证书 -> 证书认证 -> vdc 校验签发

#### 3.3.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `vdi_login_client.log` | `cert` / `Cert` | 证书读取与认证 |

#### 3.3.3 历史案例

暂无 linux 证书认证专有案例。

#### 3.3.4 排障指南

1. linux 证书通常放在 `~/.pki/nssdb` 或指定 PEM 路径，权限不足时读取失败。
2. 时间偏差会导致"证书尚未生效"，先确认系统时间（linux 不存在 timequery 校时覆盖本地时间的逻辑）。

---

### 3.4 tcmgr 长连接（client-tcmgr）

#### 3.4.1 业务数据流

tcmgr 由 `vdi_client` 的 `TcmgrdWorker` 维护，样板 `TcmgrdWorker` 出现 49 处[READ]。

```
linux::vdi_client 启动 TcmgrdWorker
   │
   ▼
linux::vdi_client（TcmgrdWorker） 与 ▶ vdc::tcmgrd 建策略长连接
   │
   ▼
 ▶ vdc::tcmgrd 下发策略/指令
   │
   ▼
linux::vdi_client 分发（刷新资源 / 通知会话）
```

> **链路**：linux::vdi_client 启动 TcmgrdWorker -> vdc::tcmgrd 下发 -> linux::vdi_client 分发

#### 3.4.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `vdi_client.log` | `TcmgrdWorker`（49 处） | 长连接收发 |
| `vdi_client.log` | `Tcmgrd` | 连接建立 |

#### 3.4.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 策略/通道长时间不生效 | VDC 侧互信失效 | 修复 VDC 侧互信（根因在服务端） |

#### 3.4.4 排障指南

1. 判定同前：策略久不生效 + 重登生效 = tcmgr 断连。
2. `TcmgrdWorker` 在 `vdi_client.log` 里出现频率明显偏低时，说明长连接建得不频繁（正常应周期性心跳）。

---

### 3.5 timequery 长连接（client-timequery）

#### 3.5.1 业务数据流

timequery 由 `vdi_client` 的 `TimeQry` 实现（样板 `TimeQry`/`timequery` 共 42/9 处）[READ]。

```
linux::vdi_client（TimeQry） 与 ▶ vdc::tcmgrd 建 TLS 长 TCP
   │
   ├─ 校时
   ├─ 在线状态上报
   └─ twfid 轮换 / 通知
```

> **链路**：linux::vdi_client TimeQry 建长连接 -> vdc 校时/在线状态

#### 3.5.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `vdi_client.log` | `TimeQry`（42 处）/ `timequery`（9 处） | 校时与长连接 |

#### 3.5.3 历史案例

暂无 linux timequery 专有案例。

#### 3.5.4 排障指南

1. linux 桌面休眠/挂起后 timequery 易断，唤醒后需观察是否重连。
2. linux 的选路**不依赖** timequery 存活：**"选路正常但时间不对"在本端是完全可能的组合**。

---

### 3.6 资源请求（client-rclist）

#### 3.6.1 业务数据流

资源列表由 `vdi_client` 的 `RcParser` 解析（样板 907 处）[READ]。

```
linux::vdi_client 请求 /por/rclist.csp（带 twfid）
   │
   ▼
 ▶ vdc::mod_twf_cluster 返回资源 XML
   │
   ▼
linux::vdi_client（RcParser） 解析资源条目
   │
   ▼
linux::vdi_local_client（resourcepage） 渲染资源页
```

> **链路**：linux::vdi_client 请求 rclist -> vdc 返回 XML -> linux::vdi_client RcParser 解析 -> linux::vdi_local_client resourcepage 渲染

#### 3.6.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `vdi_client.log` | `RcParser`（907 处） | 资源解析 |
| `vdi_login_client.log` | `resourcepage` | 资源页渲染 |

#### 3.6.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| 27014 | 获取独享桌面配置失败 | `vdid` Unix socket 发送结构体过大导致连续内存不足 | 修复并重启 `vdid` |

#### 3.6.4 排障指南

1. **资源解析在 `vdi_client`（后台），渲染在 `vdi_local_client`（界面）**——两个进程，问题要分开查。
2. `RcParser` 无日志输出而 `resourcepage` 有渲染动作 = 解析正常但列表为空，看 VDC 侧权限/策略。

---

### 3.7 资源配置请求（client-rcvisitor）

#### 3.7.1 业务数据流

```
linux::vdi_client 请求 /por/conf.csp?rcid=<rcId>
   │
   ▼
 ▶ vdc::conf_data_servlet 返回会话参数（含资源类型）
   │
   ▼
linux::vdi_client 按 RC_TYPE_* 决定会话进程（见 §3.8）
```

> **链路**：linux::vdi_client 请求 conf.csp -> vdc 返回参数 -> linux::vdi_client 按 RC_TYPE 分流

#### 3.7.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `vdi_client.log` | `conf.csp` / `rcid` | 配置请求 |

#### 3.7.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| 27014 | 独享桌面配置失败 | 结构体过大导致内存不足 | 修复并重启 `vdid` |

#### 3.7.4 排障指南

1. linux 用 **`RC_TYPE_*` 常量**分流，见 §3.8。
2. 配置成功但会话起不来 → 查 §3.8 的 `execlp` 与 `get_session_params`。

---

### 3.8 会话进程分发（RC_TYPE 常量分流）

#### 3.8.1 业务数据流

linux 用 **`RC_TYPE_*` 常量**分流，分发矩阵在 `AgentService.cpp`[READ]。**资源类型判定不依赖运行期字符串匹配，所以 VDC 上改资源名不影响分流。**

```
linux::vdi_client 解析配置得到 RC_TYPE
   │
   ├─ RC_TYPE_VDI（独享桌面）        → StartUniqueDesktop  → vdi_session（SPICE）
   ├─ RC_TYPE_WINDOWSBC（sbc2 旧）   → StartWindowsSbc     → vdi_session（SPICE）
   ├─ RC_TYPE_SPICEC_SBC（sbc2 新）  → StartWinServerSBC   → vdi_session（SDX）
   └─ RC_TYPE_WINSERVERSBC（sbc1）   → StartWinServerSBC   → rapp_session（RDP）
   │
   ▼
linux::vdi_client execlp(SPICEC_NAME/RAPP_BIN_NAME, ..., "-i", sessId, "-s", sessSeq)
   │
   ▼
linux::vdi_client prctl(PR_SET_PDEATHSIG, SIGTERM) 绑定父子生命周期
   │
   ▼
会话进程启动后反向 JSON-RPC get_session_params 拉配置
```

**两条关键约束**（`AgentService.cpp:2166-2172`、`仓库架构.md:240`）[READ]：

1. `PR_SET_PDEATHSIG` —— **父进程 `vdi_client` 死亡，会话进程被内核杀掉**。这是 linux 独有的强耦合。
2. 配置**不在命令行**，会话起来后经 `get_session_params` 反向拉。会话进程日志里"连不上 `vdi_client.sock`"= 拿不到配置 = 必然起不来。

> **链路**：linux::vdi_client 解析 RC_TYPE -> execlp 拉起 vdi_session/rapp_session -> prctl 绑 PDEATHSIG -> 会话反向 get_session_params 拉配置

#### 3.8.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `vdi_client.log` | `AgentService` / `execlp` | 会话拉起 |
| `vdi_session.log` | `get_session_params` [待确认是否打印] | 反向拉配置 |
| `/run/sangfor/vdiclient/` | 目录内容 | **socket 是否齐全**（比日志更快） |

#### 3.8.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 客户端崩溃后会话全断 | `vdi_client` 退出触发 PDEATHSIG，子会话被内核杀掉 | 属设计行为；提高 `vdi_client` 稳定性 |

#### 3.8.4 排障指南

1. **"客户端一崩会话全断"在本端是设计行为**（PDEATHSIG），不是缺陷。
2. 会话起不来的第一诊断：`ls /run/sangfor/vdiclient/` 看 `vdi_client.sock` 是否存在。
3. 会话日志有 `get_session_params` 失败 = 拉配置失败，此时会话必然起不来，不要去查协议。

---

### 3.9 sbc1 远程应用（#8–#14，`rapp_session`）

#### 3.9.1 业务数据流

linux 的 sbc1 由 **独立进程 `rapp_session`**（FreeRDP 2.5.0）承载，日志**单独建目录**。

```
linux::vdi_client 判定 RC_TYPE_WINSERVERSBC
   │
   ▼
linux::vdi_client execlp(rapp_session, "-i", sessId, "-s", sessSeq)
   │
   ▼
linux::rapp_session 初始化 FreeRDP 2.5.0
   │
   ▼
 ▶ sbc1应用服务端::SRAPWorker 接受 RDP 会话
   │
   ▼
linux::rapp_session 建 RDP 通道（input/display/audio/cliprdr）
```

> **链路**：linux::vdi_client execlp rapp_session -> FreeRDP 握手 -> sbc1应用服务端::SRAPWorker -> 建 RDP 通道

#### 3.9.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `rapp_session/rapp_session_<sessid>.log` | FreeRDP 日志 | **sbc1 唯一日志位置**（WinPR WLog，`FileAppender.c:242-244` 按会话建子目录） |

> ⚠️ **`rapp_session` 日志必须单列**：它按会话 ID 建子目录，与 `vdi_session.log` **完全分离**。在 linux 上排查 sbc1 却翻 `vdi_session.log` 是常见错误。

#### 3.9.3 历史案例

样板日志**无 `rapp_session/` 目录**（该样板无 sbc1 会话），故无本端案例。

#### 3.9.4 排障指南

1. **先确认目录存在**：`ls /var/log/sangfor/vdiclient/rapp_session/`。没有目录 = 从没起过 sbc1 会话。
2. 不要把 sbc1 问题往 `vdi_session.log` 里找。
3. FreeRDP 的握手失败信息在 `rapp_session_<sessid>.log` 开头几十行内。

---

### 3.10 虚拟桌面通道连接（vdesk-connect）

#### 3.10.1 业务数据流

linux 的 `vdi_session` 是 **SPICE 0.12.5 + SRAP 传输封装**。日志主来源是 `srap_tcp.cpp`（63 处）、`vpn.cpp`（37）、`sslvpn.cpp`（24）、`srap_transport.cpp`（15）[READ]。

```
linux::vdi_client execlp(vdi_session, -i sessId -s sessSeq)
   │
   ▼
linux::vdi_session 反向 JSON-RPC get_session_params 拉配置
   │
   ▼
linux::vdi_session srap_tcp/srap_transport 建 SRAP 传输（走 443/SSL VPN 封装）
   │
   ▼
 ▶ qemu::spice-server SPICE 主通道握手
   │
   ▼
linux::vdi_session 建子通道（inputs/display/playback/record/clipboard/usbredir）
   │
   ▼
 ▶ 虚拟机服务端::RVLAgent 就绪 → 首帧
```

> **链路**：linux::vdi_client execlp vdi_session -> get_session_params 拉配置 -> srap_transport 建 SRAP 传输 -> qemu::spice-server 握手 -> 子通道建立 -> 虚拟机服务端::RVLAgent -> 首帧

#### 3.10.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `vdi_session.log` | `srap_tcp` / `srap_transport` | SRAP 传输层（**linux 会话日志的主来源**） |
| `vdi_session.log` | `vpn` / `sslvpn` | SSL VPN 封装路径 |
| `vdi_session.log` | `get_session_params` | 拉配置（失败则起不来） |

#### 3.10.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | Linux 客户端连不上桌面 | `vdi_session` 拿不到配置（`vdi_client.sock` 不通） | 确认 `vdi_client` 存活与 socket 存在 |
| （LightRAG 汇总） | 会话立即退出 | PDEATHSIG 触发（父进程已退出） | 先修 `vdi_client` |

#### 3.10.4 排障指南

1. **看到 `srap_tcp.cpp` 不要以为协议不是 SPICE**——SRAP 是 SPICE 的传输封装。
2. 会话秒退优先查 `get_session_params` 与 socket，而不是查 SPICE 握手。
3. 黑屏类问题在本端有两个已定位来源：**屏序**与 **`vddisplay` 死锁**；后者看 `vddisplay` 进程是否还在。

---

### 3.11 虚拟桌面 input / 显示

#### 3.11.1 业务数据流

```
linux::vdi_session 捕获 X11/Wayland 输入事件
   │
   ▼
linux::vdi_session 转 SPICE INPUTS（经 srap_transport）
   │
   ▼
 ▶ qemu::spice-server → 虚拟机服务端::guest 输入驱动
   （反向）▶ qemu::spice-server 显示流 → linux::vdi_session 解码渲染
```

> **链路**：linux::vdi_session 捕获输入 -> SPICE INPUTS -> qemu::spice-server -> 虚拟机服务端::guest 驱动；显示反向

#### 3.11.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `vdi_session.log` | `inputs` / `keyboard` / `mouse` | 输入通道 |
| `vdi_session.log` | `display` / `draw` | 显示通道 |

#### 3.11.3 历史案例

暂无 linux 输入/显示专有案例。

#### 3.11.4 排障指南

1. linux 桌面环境差异大（X11 vs Wayland），**Wayland 下输入捕获常失效**，这是本端高频原因。
2. 输入法（fcitx/ibus）在客户端侧的组合键可能被本地吃掉，与虚拟机内输入法无关。

---

### 3.12 虚拟桌面水印

#### 3.12.1 业务数据流

```
 ▶ vdc::policymgrd 下发水印策略 → linux::vdi_client 缓存 → linux::vdi_session 渲染层叠加
```

> **链路**：vdc 下发 -> linux::vdi_client 缓存 -> linux::vdi_session 叠加

#### 3.12.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `vdi_session.log` | `watermark` | 水印绘制 |

#### 3.12.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 通道类功能整体失效 | 通道未建立或被策略关闭 | 先确认通道状态，再查策略 |

#### 3.12.4 排障指南

判据：**先确认策略仍在（tcmgr 是否断），再查内容替换是否失败**。

---

### 3.13 放音 / 录音

#### 3.13.1 业务数据流

linux 用 PulseAudio/ALSA 输出与采集。

```
 ▶ qemu::spice-server playback → linux::vdi_session 解码 → PulseAudio/ALSA
   （录音反向）
linux::vdi_session PulseAudio/ALSA 采集 → record → ▶ 虚拟机服务端::guest 音频驱动
```

> **链路**：qemu::spice-server 推音频 -> linux::vdi_session -> PulseAudio/ALSA；录音反向

#### 3.13.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `vdi_session.log` | `playback` / `record` / `pulse` | 音频通道 |

#### 3.13.3 历史案例

暂无 linux 音频专有案例。

#### 3.13.4 排障指南

1. linux 音频依赖 `pulseaudio`/`pipewire` 服务，服务未起则无声。
2. 多声卡时确认默认 sink 是本端要用的设备（`pactl list sinks`）。

---

### 3.14 剪贴板映射

#### 3.14.1 业务数据流

linux 剪贴板走 X11 selection / Wayland data device，与 SPICE clipboard 通道对接。

```
linux::vdi_session 监听系统剪贴板（X11 selection / wl_data_device）
   │
   ├─ 终端→虚拟机：变化 → 上送
   └─ 虚拟机→终端：收到 → 写入系统剪贴板
```

> **链路**：linux::vdi_session 监听系统剪贴板 <-> 剪贴板通道 <-> 虚拟机服务端::RVLClip

#### 3.14.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `vdi_session.log` | `clipboard` / `clip` | 剪贴板通道 |

#### 3.14.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | linux 剪贴板单向 | 策略单向；或 Wayland 下 selection 协议差异 | 改为双向策略；Wayland 环境改用 X11 会话 |

#### 3.14.4 排障指南

1. **Wayland 是 linux 剪贴板的高频根因**——`wl_data_device` 与 X11 selection 模型不同，部分实现单向失效。
2. 诊断时可切到 X11 会话验证。

---

### 3.15 虚拟桌面重连

#### 3.15.1 业务数据流

```
linux::vdi_session 检测断链
   │
   ▼
linux::vdi_session srap_transport 重连（多路径）
   │
   ├─ 成功 → 重建子通道
   └─ 失败 → 提示断线
```

> **链路**：linux::vdi_session 断链 -> srap_transport 重连 -> 重建子通道

#### 3.15.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `vdi_session.log` | `reconnect` / `srap` | 重连 |

#### 3.15.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 断线重连反复失败 | 重连标志位未复位 | 重启会话进程；修复重连标志 |

#### 3.15.4 排障指南

1. linux 的重连依赖 SRAP 传输层，**不要用 SPICE 原生重连的思路排**。
2. **重连后停在最后一帧**是本端的已知缺陷：画面不刷新，但会话已恢复。

---

### 3.16 分辨率同步与多屏

#### 3.16.1 业务数据流

```
linux::vdi_session 读取窗口尺寸 → 计算分辨率
   │
   ▼
 ▶ qemu::spice-server 下发 → ▶ 虚拟机服务端::VDDisplay 调整
```

> **链路**：linux::vdi_session 读尺寸 -> qemu::spice-server 下发 -> 虚拟机服务端::VDDisplay 调整

#### 3.16.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `vdi_session.log` | `resolution` / `monitor` | 分辨率与拓扑 |

#### 3.16.3 历史案例

暂无 linux 分辨率专有案例。

#### 3.16.4 排障指南

1. linux 多屏依赖 `xrandr` 布局，客户端读取的拓扑可能与用户直觉不同。
2. Wayland 下多屏分辨率协商更易失败。

---

### 3.17 SGAX 3D（#24）——**#25 SGAX2 不在本端支持面**

#### 3.17.1 业务数据流

```
 ▶ 虚拟机服务端::VDGAX 截获 → ▶ qemu::host-renderer（需 fastpath） → ▶ qemu::spice-server → linux::vdi_session 渲染
```

> **链路**：虚拟机服务端::VDGAX -> qemu::host-renderer -> qemu::spice-server -> linux::vdi_session

#### 3.17.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `vdi_session.log` | `gax` / `3d` | 3D 协商 |
| 宿主 `sfvt_qemu_<vmid>.log` | `host-renderer` | 宿主渲染 |

#### 3.17.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `33632` | 3D 应用无画面 | `need_3d_fastpath` 缺失导致 `host-renderer` 未拉起 | 在宿主侧开启 `need_3d_fastpath` |

#### 3.17.4 排障指南

1. linux 的 3D 依赖宿主 fastpath，与终端无关。
2. linux 显卡驱动（Mesa/NVIDIA 专有）会影响渲染，但 SGAX 的采集在宿主侧。

---

### 3.18 虚拟桌面虚拟打印

#### 3.18.1 业务数据流

```
 ▶ 虚拟机服务端::rvlvprinter 截获 → PrinterProxyAgent 上送 → linux::vdi_session 接收 → CUPS 打印
```

> **链路**：虚拟机服务端::rvlvprinter -> linux::vdi_session -> CUPS

#### 3.18.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `vdi_session.log` | `print` / `printer` | 打印作业 |

#### 3.18.3 历史案例

暂无 linux 打印专有案例。

#### 3.18.4 排障指南

1. linux 打印依赖 CUPS，`lpstat -p` 可查队列。
2. 特殊打印机需 linux 驱动。

---

### 3.19 USB / 高拍仪 / 触摸屏（#31–#34）

#### 3.19.1 业务数据流

linux 的 USB 重定向由 **`usbmagicd` / `vdi_usbip` 独立进程**负责，这是 linux 特有的外置重定向方案（样板 `usbmagicd.log` 8333 行、`vdi_usbip.log` 311 行）[READ]。

```
linux::usbmagicd 枚举 USB 设备（hotplug 监听，样板 254 处）
   │
   ▼
linux::usbmagicd 按策略筛选 → 经 UDS JSON-RPC 通知 vdi_session
   │
   ▼
linux::vdi_session usbredir 通道
   │
   ▼
 ▶ qemu::spice-server → 虚拟机服务端::guest USB 功能驱动
```

> **链路**：linux::usbmagicd 枚举/hotplug -> 通知 linux::vdi_session -> usbredir 通道 -> 虚拟机服务端::guest USB 驱动

#### 3.19.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `usbmagicd.log` | `device`（6908 处）/ `hotplug`（254 处） | 设备枚举与热插拔 |
| `vdi_usbip.log` | `usbip` | USB-IP 备用方案 |
| `libusbmagic_redir.log` | `redir` | 重定向过程 |

#### 3.19.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | linux USB 不映射 | `usbmagicd` 未运行或设备不在白名单 | 启动服务并配置白名单 |

#### 3.19.4 排障指南

1. **linux 的 USB 是独立进程**（`usbmagicd`），`vdi_session` 只是通道消费方。服务没起 = 全都不映射。
2. 权限问题：USB 设备节点（`/dev/bus/usb/*`）需要 udev 规则授权。
3. 高拍仪（UVC）与触摸屏同走此链路。

---

### 3.24 sbc2 远程应用（#36–#44）

#### 3.24.1 业务数据流

linux 的 sbc2 **与虚拟桌面共用 `vdi_session`**（`RC_TYPE_SPICEC_SBC` → `StartWinServerSBC` → `vdi_session`），走 SDX。

```
linux::vdi_client 判定 RC_TYPE_SPICEC_SBC
   │
   ▼
linux::vdi_client execlp(vdi_session, ...) 启动（与桌面同进程二进制）
   │
   ▼
linux::vdi_session 初始化 SDX 通道
   │
   ▼
 ▶ sbc2应用服务端::sdxhost 接入 → xapp 拉起 → xcapture 抓窗口
   │
   ▼
linux::vdi_session 渲染
```

> **链路**：linux::vdi_client execlp vdi_session -> SDX 通道 -> sbc2应用服务端::sdxhost -> xapp -> xcapture -> 渲染

#### 3.24.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `vdi_session.log` | `sdx` / `sbc` | SDX 通道（**与桌面共用日志文件**） |
| 客户机 `sdx_<user>.log` | `xapp` / `xcapture` | 服务端侧 |

#### 3.24.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | sbc2 应用打不开 | RD 授权模式不匹配 / 端口被拦截 | 校正授权模式；放通端口 |

#### 3.24.4 排障指南

1. **linux 的 sbc2 与桌面共用 `vdi_session.log`**（不像 sbc1 有独立 `rapp_session`），排查时用 `sdx`/`sbc` 过滤。
2. **本端 sbc2 没有独立会话日志文件**，与桌面共用 `vdi_session.log`，用 `sdx`/`sbc` 关键字过滤。

---

### 3.25 浏览器联动 / aTrust 联动

#### 3.25.1 业务数据流

linux 靠 `vdi_webui_agent` 的本地 HTTPS 服务（固定 31113）承接外部调用。

```
 ▶ linux::浏览器 调用 https://127.0.0.1:31113/CSAgent?op=...
   │
   ▼
linux::vdi_webui_agent（WebServer） 校验并处理
   │
   ▼
linux::vdi_webui_agent StartService 拉起 linux::vdi_client
```

aTrust 联动由 `AuthService::AuthByAtrustCode` 处理（样板 `AuthService.cpp` 257 处）[READ]。

> **链路**：浏览器 -> linux::vdi_webui_agent:31113 -> StartService -> linux::vdi_client

#### 3.25.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `vdi_webui_agent.log` | `InitMongoose:[WebServer] listen port:31113` | **监听就绪**（395 处） |
| `vdi_webui_agent.log` | `StartService: Start Service begin` | 外部调用触发拉起（1528 处） |
| `vdi_webui_agent.log` | `AuthService` / `WebServer.cpp` | 认证与请求处理 |

#### 3.25.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026010500785 | 网络恢复后无法登录 | Agent 认为客户端进程存在，不重启 | 替换客户端文件 |

#### 3.25.4 排障指南

1. **本端 Agent 端口固定为 `31113`**，可直接 `ss -lntp | grep 31113` 定位。
2. 无监听 = web 服务没起来，外部调用必然失败。
3. aTrust 联动在样板中 0 命中（`grep -i atrust` 全样板无结果），相关结论为 `[KB]` 级。

---

### 3.26 UPM / 单点登录——本端所承担的部分

#### 3.26.1 业务数据流

**本端只承担这条链路的两端**：登录完成后刷新 UPM 状态界面；SSO 则在会话建立时把凭据上送。**中间全部环节在客户机内**，本端不参与，也不产生对应日志。

```
（UPM —— 本端只做最后一步）
linux::vdi_local_client 完成登录
   │
   ▼
 ▶ 客户机内完成配置盘的挂载、还原与状态上报
   │
   ▼
 ▶ vdc::vmmgrd 接收状态（`VM_UPM_*`）并落库
   │
   ▼
linux::vdi_local_client 收到状态刷新界面

（SSO —— 本端只做上送）
linux::vdi_session 经主通道上送凭据
   │
   ▼
 ▶ 主通道搬运至客户机
   │
   ▼
 ▶ 客户机内完成自动登录
```

> **链路**：UPM：linux::vdi_local_client 登录 -> 客户机内挂载还原与上报 -> ▶ vdc::vmmgrd 落库 -> linux::vdi_local_client 刷新界面；SSO：linux::vdi_session 上送 -> 客户机内注入并自动登录

#### 3.26.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `vdi_login_client.log` | `resource` / `rc` | 登录后资源/状态刷新 |
| `vdi_session.log` | `sso` / `credential` | 凭据是否被上送 |

> **linux 样板日志中 `grep UPM` 为 0 命中**：本端**没有 UPM 组件**，只有刷新界面这一步。结论为 `[KB]` 级，现场需确认。

#### 3.26.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 开机风暴时登录失效 | 单点登录通知线程超时过短 | 通知线程超时延长至 10 分钟 |

#### 3.26.4 排障指南

1. **UPM 主体在客户机，本端只刷新界面**：界面根本不刷新 = 本端问题；界面刷了但配置没还原 = 问题在客户机内。
2. **SSO 失败先看 `vdi_session.log` 里凭据有没有上送**：本端没上送，后面必然失败；上送了仍不登录，问题在客户机侧。
3. 本端 UPM 支持情况按 `[KB]` 对待，现场确认。

---


### 3.27 客户端升级 / 主题更新 / 电源与快照（agent 升级不在本端）

#### 3.27.1 业务数据流

```
（升级）linux::vdi_update 下载安装包（**只升客户端自身，不含客户机内的 agent**）→ 安装 → 重启客户端
（主题）linux::vdi_client 取 PcTheme → 比对 md5 → 下载替换 → **需重启客户端生效**
```

**linux 主题更新必须重启客户端才生效**（`vdi-kbs-business-flows.md` §6.8）[KB]+日志。**本端没有即时重建窗口的路径。**

> **链路**：升级：linux::vdi_update 下载安装 -> 重启客户端；主题：linux::vdi_client 比对 md5 -> 下载替换 -> 重启生效

#### 3.27.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `vdi_update.log` | `update` / `download` | 升级过程 |
| `vdi_client.log` | `theme` / `md5` | 主题比对 |

#### 3.27.3 历史案例

暂无 linux 升级/主题专有案例。

#### 3.27.4 排障指南

1. **主题更新后必须重启客户端**——用户反馈"没生效"先确认是否已重启。
2. `vdi_update.log` 仅 103 行，信息有限，升级失败多需查系统包管理器日志。

---

### 3.28 关闭会话 / 注销

#### 3.28.1 业务数据流

```
linux::vdi_local_client 用户注销
   │
   ▼
linux::vdi_client 结束所有会话（SIGTERM 子进程）
   │
   ▼
linux::vdi_client 清登录态 → 返回登录界面
```

> **链路**：linux::vdi_local_client 注销 -> linux::vdi_client 结束会话 -> 清登录态 -> 登录界面

#### 3.28.2 关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `vdi_client.log` | `logout` / `Logout` | 注销清理 |
| `vdi_webui_agent.log` | `LOGOUT`（432 处） | Agent 侧登出 |

#### 3.28.3 历史案例

暂无 linux 注销专有案例。

#### 3.28.4 排障指南

1. 注销后若进程残留，注意 **`vdi_client` 退出会经 PDEATHSIG 杀掉所有会话**，残留说明父进程还活着。
2. `LOGOUT` 是 Agent 侧 JSON-RPC 方法名（432 处），可直接搜。

---

### 3.29 linux 不支持 / 不适用的业务

| # | 业务 | 原因 | 证据 |
|---|---|---|---|
| 25 | SGAX2（3D 二代） | 本端无此能力 | 索引 #25 仅 windows/debian；**本端支持的是 #24 SGAX**（§3.19） |
| 27 | MMR 视频重定向 | 本端无此能力 | 总册 §5.3 |
| 28 | H5MMR | 本端无此能力 | 总册 §5.4 |
| 29 | 极域广播 | 本端无此能力 | 总册 §5.5 |
| 30 | 课表切换 | 本端无此能力 | 总册 §6.1 |
| 33 | 手写屏（DisplayLink） | 本端无此能力 | 总册 §5.8 |
| 35 | 磁盘映射 | 本端无此能力 | 总册 §5.9 |
| 45 | 双网切换 | 本端无此能力 | 总册 §1.6 |
| 48 | 客户机认证 | 本端无此能力 | 总册 §1.8 |
| 50 | 虚拟桌面 UPM | — | 虚拟机侧业务 |
| 53 | 虚拟机同步 ip | — | 虚拟机侧业务 |
| 54 | agent 升级 | — | 虚拟机侧业务 |
| 58 | 客户端主题更新 | ➖ | 索引 #58 仅 PC 三端 + android4/android8/debian |
| 59–62 | VDC 自身业务 ×4 | — | 与终端无关 |

---

## 四、本端专有坑

> 全部按 linux 自身的日志与代码给出判断，不依赖任何其它端的实现。

| 坑 | linux 的表现 | 判读与排障动作 |
|---|---|---|
| **PDEATHSIG** | 父进程 `vdi_client` 死则会话被 SIGTERM | **"客户端一崩会话全断"是设计行为**，不是缺陷 |
| **配置反向拉取** | 会话经 `get_session_params` 拉配置 | socket 不通则必然失败，先查 JSON-RPC |
| **sbc1 日志分离** | `rapp_session/rapp_session_<sessid>.log` 与 `vdi_session.log` 完全分开 | 两类会话**两份日志**，别在同一份里找 |
| **sbc2 共用日志** | 与桌面共用 `vdi_session.log` | 用 `sdx`/`sbc` 过滤，**没有独立会话日志文件** |
| **SRAP 传输** | 日志主来源是 `srap_tcp.cpp` | **不是 SPICE 原生 `red_channel`**，按 SRAP 关键字找 |
| **端口固定 31113** | Agent 固定监听 31113 | `ss -lntp \| grep 31113` 直接定位 |
| **主题需重启** | 主题更新必须重启客户端 | 报"没生效"先确认是否已重启 |
| **Wayland** | 输入与剪贴板在 Wayland 下高频失效 | 先确认会话类型是 X11 还是 Wayland |
| **USB 独立进程** | `usbmagicd` 独立运行 | **它挂了则全部 USB 不映射**，先看进程在不在 |
| **`vdi_local_client` 是选路唯一入口** | 选路在 `remotewebrequester.cpp` / `localwebrequester.cpp` | `vdi_client` 侧看不到选路过程 |
| **`RC_TYPE_*` 常量分流** | `AgentService.cpp` 分发矩阵 | 资源名改动**不影响**分流 |

---

## 五、待确认项

| # | 事项 | 现状 | 需要什么 |
|---|---|---|---|
| 1 | 选路具体算法与日志字面量 | 样板为正常流程，`SelectLine` 等未验证 | 异常场景日志 |
| 2 | `get_session_params` 是否在 `vdi_session.log` 打印 | 样板 0 命中（该样板会话正常） | 失败场景日志 |
| 3 | linux 是否有 UPM 组件 | 样板 `grep UPM` 0 命中 | 源码或现场验证 |
| 4 | `vdi_bar` 网络等级文件格式 | `NetState/<sessid>` 为二进制，不可文本化 | 解析工具或源码 |
| 5 | aTrust 联动实现细节 | 样板 `grep -i atrust` 0 命中，仅代码层 `AuthService::AuthByAtrustCode` | aTrust 现场日志 |