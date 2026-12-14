# Debian 瘦终端（debian）

> **端名**：`debian`｜**代码根**：`debians/`（`adesk-agent`、`adesk-spicec`、`EasyConnect_x86/adesk-ec`、`adesk-client`、`adesk-update`）
> **本册定位**：以 **debian 瘦终端为落点**，逐项梳理该端**支持**的业务在本端的实现流程。节点统一写成 `debian::<模块> <操作>`；链路上非本端的跳转节点带 **`▶`** 标记。
> **证据分级**：`[READ]` 直接读源码/日志确认；`[KB]` 仅知识库支撑；`[INFER]` 推断。无证据处直写 `[待确认]`。
> **本册源码与日志双证据**：`debians/` 下的 C/JS 源码 + 样板日志 `/home/sangfor/data/logs/debian/var/log/`（`system.log` 约 5.4 万行、`spicec/spicec.log`、`adesk-update.log`、`themeLog`、`camera_clnt.log`、`NetStatus/`、`displaylink/`）。
> **关联文档**：`vdi-kbs-business-flows.md`（总册，按业务）、`VDI_Debian_业务数据流.md`（旧版数据流）、`vdi-kbs-workflow-debian.md`（本端工作流）。

---

## 一、终端描述

debian 是 aDesk 的**x86 Linux 瘦终端**（Debian 9/11 定制镜像，跑在 x86 盒子/一体机上）。它的部署形态是**整机镜像**——整个操作系统就是客户端，业务进程开机即起、由 systemd 托管，**终端上不承载任何与 VDI 无关的业务**。

**debian 的五个关键特征**：

第一，**业务进程是三个语言栈拼起来的**。`adesk-agent`（C，systemd 常驻）负责**与 VDC 的 TCCM 通道**；`adesk-ec`（Node.js + HTML GUI）负责**登录界面、资源页、会话编排**；`adesk-spicec`（C++，SPICE 0.12.5 客户端）负责**画面与输入**。另有 `adesk-client`（C 小工具）承担**查询虚拟机配置与电源操作**。排障时"日志在哪个文件"直接由"问题属于哪个进程"决定。[READ]

第二，**`adesk-agent` 是唯一持有 VDC 长连接的进程，且它是 root 的 systemd 服务**。`adesk-agent.service` 是 `Restart=always`、`KillMode=process`，`ExecStop=/usr/local/bin/vdi_logout`（`adesk-agent/package/lib/systemd/system/adesk-agent.service`）[READ]。所以 `adesk-agent` 一挂，整台终端就与 VDC 失联，且 systemd 会自动拉起——**"日志里反复 sess_open failed"往往不是一次故障，而是 systemd 在反复重启同一个失败**。

第三，**画面进程由 JS 侧 `exec` 拉起，命令行极长且是位置/命名参数混用**。`adesk-ec` 的 `node_modules/systemcall.js:704-748` 拼出 `adesk-spicec -h <ip> -p <port> -i <vmid> -v <vm_tag> --user ... --resid ... --graphic ... --rctype ... -f`[READ]。**`-i` 后面那个数值就是 vmid**，而 spicec 的 unix socket 文件名也是 `socket.[<vmid>]`（`spice-0.12.5/client/application.cpp:1335`）[READ]。**"spicec 日志对不上会话"这类现象，八成是 `-i` 的 vmid 与你以为的那条会话不同。**

第四，**日志是 syslog + 分文件混合**。`system.log` 里所有进程（`adesk-agent`、`adesk-ec`、`adesk-ipconflict`、`adesk-bar`）**混在同一份**，靠 `进程名[pid]:` 区分；而 spicec 有独立的 `spicec/spicec.log`（C++ 自己落盘），升级、主题、摄像头、网络探测各有独立文件。**本端没有"一个进程一个日志文件"的整齐划分**：同一份 `system.log` 里混着多个进程，**第一个动作永远是用 `进程名[pid]` 切片**结构。[READ]

第五，**触摸屏走 X11 的 xinput 而不是重定向**，`xinput_touch_screen.sh` 是镜像内置脚本（`adesk-spicec/package/usr/local/bin/xinput_touch_screen.sh`）[READ]；**手写屏走 displaylink**（`displaylink-base/`、`displaylink/` 日志目录），是本端独有的强项。

---

## 二、终端关键进程列表

> **本节只列 debian 终端侧进程**。虚拟机内、应用服务器、宿主层组件都**不在本表**。

| 名称 | 二进制 | 类型 | 日志 | 职责 |
| --- | --- | --- | --- | --- |
| 显示与窗口 | `Xorg`、`compton` | X11 server + 合成器 | `Xorg.0.log` | 显示输出与窗口合成 |
| 终端Agent | **`adesk-agent`** | systemd 常驻服务（root） | `adesk-agent.log` | TCCM 长连接、切课/关机/升级指令、终端注册 |
| 登录与编排 | **`adesk-ec`** | Node.js + HTML（`nw` 系） | `adesk-ec.log` | 登录界面、资源列表、会话编排 |
| 配置与电源工具 | **`adesk-client`** | 一次性命令行工具 | `adesk-client.log` | 查询虚拟机配置、开关机等单次动作 |
| 虚拟机会话进程 | **`adesk-spicec`** | 用户态进程（每会话一个） | `adesk-spicec.log` | 虚拟桌面通道连接、图像解码、渲染、音频、录音 |
| sbc1应用会话 | **`adesk-spicec`** | 同上（**复用同一二进制**） | `adesk-spicec.log` | sbc1（RDP）远程应用，由 `--rctype` 分流 |
| sbc2应用会话 | **`adesk-spicec`** | 同上（**复用同一二进制**） | `adesk-spicec.log` | sbc2（SDX）远程应用，由 `--rctype` 分流 |
| pc工作站会话进程 | **`adesk-spicec`** | 同上（**复用同一二进制**） | `adesk-spicec.log` | pc 工作站通道连接与渲染 |
| 极域离线 | `adesk-redu` | 一次性子进程（`execlp`） | `adesk-redu.log` | 离线教育场景的黑屏提示与本地播放 |
| 辅助 | `adesk-ipconflict`、`adesk-bar`、`adesk-network`、`adesk-monitor` | 常驻小进程 | 同名 `.log` | IP 冲突检测、导航条、网络状态、监控 |
| 升级 | `adesk-update` | 独立包 | `adesk-update.log` | 终端自升级 |

> **debian 的会话层与 mac 类似**：虚拟桌面、sbc1、sbc2、pc 工作站**共用一个 `adesk-spicec`**，靠启动参数 `--rctype` 区分资源类型，日志都写 `adesk-spicec.log`。**看到多个 `adesk-spicec` 进程属正常，按 `--rctype` 区分。**

> **本节只列 debian 终端侧进程**。虚拟机内、应用服务器、宿主层组件不在本表。

### 2.1 角色总览与启动关系

| 角色 | 进程 | 形态 | 语言/框架 | 缺失时的表象 |
|---|---|---|---|---|
| ⓪ 显示与窗口 | `Xorg` / `compton` | X11 server + 合成器 | C | 黑屏、无画面 |
| ① 终端 Agent | **`adesk-agent`** | **systemd 常驻服务（root）** | C | 终端与 VDC 失联；切课/关机/升级指令全收不到 |
| ② 登录与编排 | **`adesk-ec`** | Node.js + HTML（`nw` 系） | JS | 无登录界面、无资源页 |
| ③ 配置与电源工具 | **`adesk-client`** | 一次性命令行小工具 | C | 查询虚拟机配置超时、开关机失败 |
| ④ 虚拟桌面会话 | **`adesk-spicec`** | 每会话一个进程 | C++（SPICE 0.12.5） | 无画面/无输入 |
| ⑤ 极域离线 | `adesk-redu` | 一次性子进程（`execlp`） | C | 离线教育黑屏 |
| ⑥ 辅助 | `adesk-ipconflict` / `adesk-bar` / `adesk-network` / `adesk-monitor` | 常驻小进程 | C/Shell | IP 冲突检测失效 / 导航条缺失 |
| ⑦ 升级 | `adesk-update` | 独立包 | C | 不升级 |

```mermaid
graph LR
    SD[systemd] --> AG[adesk-agent<br/>TCCM 长连接]
    SD --> NW[adesk-network]
    SD --> MON[adesk-monitor]
    AG -->|system 拉起| EC[adesk-ec<br/>登录/资源/编排]
    EC -->|exec| SC[adesk-spicec<br/>-i vmid]
    EC -->|exec| CL[adesk-client<br/>-q/-p/-r/-b]
    AG -->|execlp| RE[adesk-redu<br/>离线极域]
    SC <-->|unix socket .[vmid]| AG
    EC --> X[Xorg / compton]
    SC --> X
```

### 2.2 ⓪ 显示与窗口 —— `Xorg` / `compton`

| 项 | 内容 |
|---|---|
| 形态 | X11 server + 合成器（`compton`） |
| 守护 | `compton_softdog.sh`（`adesk-spicec/package/usr/local/bin/`） |
| 职责 | spicec 与 adesk-ec 的公共显示底座 |
| 排障要点 | **先有 X 才有画面**。`DISPLAY=:0` 贯穿所有 unit 与 udev 规则（`95-monitor-hotplug.rules`）[READ] |

### 2.3 ① 终端 Agent —— `adesk-agent`（**本端最重要**）

| 项 | 内容 |
|---|---|
| 形态 | `adesk-agent/package/lib/systemd/system/adesk-agent.service`，`ExecStart=/usr/local/bin/adesk-agent`，`Restart=always`，`KillMode=process`，`ExecStop=/usr/local/bin/vdi_logout`[READ] |
| 日志 | `system.log` 中 `adesk-agent[pid]:`（样板 35810 行，是**全量日志最多的进程**） |
| 职责 | 与 VDC 的 **TCCM 通道**（握手/登入/心跳/timequery/文件/主题/USB 事件）、极域离线监听、时间同步、关机计划 |
| 关键源码 | `adesk-agent/src/sess.c`（TCCM 协议）、`stls.c`（伪 TLS）、`conf.c`、`timing_switch.c`（定时开关机）、`usb-monitor/` |

**TCCM 命令表（`sess.c:115-142`，这是本端的"指令字典"）** [READ]：

| 值 | 命令 | 用途 |
|---|---|---|
| 0 | `TCCM_HELLO` | 握手（带 `capability`/`firstboot`/`sysver`） |
| 1 | `TCCM_LOGON` | 登入 |
| 2 | `TCCM_LOGOFF` | 登出 |
| 3/5 | `TCCM_GETCONF` / `TCCM_SETCONF` | 取 / 下发配置 |
| 4 | `TCCM_RPTINFO` | 上报信息 |
| 6 | `TCCM_HEARTBEAT` | 心跳 |
| 7 | `TCCM_TIMEQUERY` | 封装 TimeQuery |
| 8 | `TCCM_FILE` | 文件传输（壁纸/agent/日志/ssh 证书/关机计划） |
| 12 | `TCCM_SPECIFIC_CMD` | 特殊命令（关机/重启/还原等） |
| 16 | `TCCM_THEMEINFO` | 请求主题信息（MD5 比对） |
| 19 | `TCCM_NET_STATS_UPDATE` | 网络异常上报 |
| 20 | `TCCM_CLIENT_CONFIG_UPDATE` | 客户端配置更新 |
| 21 | `TCCM_USB_MAP_EVENT` | USB 映射/解映射事件上报 |

**握手细节（必记）**：`sess_send_hello_req`（`sess.c:1494-1545`）在 `sysver` 上叠加了三个能力位——`HWF_SYSVER_NEW_HELLO_BIT`（新 hello 包）、`HWF_TC_SUPPORT_NETDETECT`（**支持网络探测**）、`HWF_TC_IPV6_SUPPORT`；UDM 场景再叠 `HWF_UDN_VDC_NOT_PASSWORD` 并强制 `firstboot`。**"VDC 不给下发配置"时，先看这些位有没有被 VDC 认下来。**[READ]

### 2.4 ② 登录与编排 —— `adesk-ec`

| 项 | 内容 |
|---|---|
| 形态 | Node.js 进程 + HTML 界面（`EasyConnect_x86/adesk-ec/`，`node_main/nodemain.js` 是入口） |
| 日志 | `system.log` 中 `adesk-ec[pid]:`（样板 7216 行），**绝大多数是 `[nodemain.js:69] [sendCMD] adesk-ec socket recive singal`**（6760 行）[READ] |
| 职责 | 登录界面、认证、资源页、**会话编排（拼 spicec 命令行并 exec）**、注销、锁屏、主题、任务栏 |
| 关键源码 | `node_modules/systemcall.js`（所有外命令）、`node_modules/socketaction.js`、`js/login.js`、`js/taskbar.js` |

**`systemcall.js` 里的外命令清单（本端的"能力边界"）** [READ]：

| 函数 | 命令 | 行号 |
|---|---|---|
| `queryVDesktop` | `adesk-client vdesktop -q -i <resid> [-t <timeout>] [-n <needstart>]` | `:644-662`（**超时设 620000ms**） |
| `resetVDesktop` | `adesk-client vdesktop -r -i <resid>` | `:756-764`（超时 180000ms） |
| `shutdownVM` | `adesk-client vdesktop -p -i <resid>` | `:770-778` |
| `bootVDesktop` | `adesk-client vdesktop -b -i <resid>` | `:782-790` |
| `openVDesktop` | `adesk-spicec -h -p -i -v --user ... -f` | `:704-748` |
| `rebootEC` | `reboot` | `:1391-1401` |

> **`queryVDesktop` 的 620 秒超时是历史遗留**（注释写"adesk-client 可能需要 180 秒后返回数据"，又按 TD2023110100098 改成 10 分钟以上）。**"点资源转圈几分钟"在本端是可能正常的**，别急着判定卡死。[READ]

### 2.5 ③ 配置与电源工具 —— `adesk-client`

| 项 | 内容 |
|---|---|
| 形态 | 一次性命令行工具（`adesk-client/src/client.c`，注释写明"用户注销后使用该小工具会失败"，因为 RC4 密钥需要用户密码）[READ] |
| 职责 | `vdesktop -q` 查配置、`-r` 还原、`-p` 关机、`-b` 开机 |
| 排障要点 | **它不是一个常驻进程**，`ps` 里看不到才是正常的。用户点开关机时它才出现一次 |

### 2.6 ④ 虚拟桌面会话 —— `adesk-spicec`

| 项 | 内容 |
|---|---|
| 形态 | 每会话一个进程；二进制 `package/usr/local/bin/adesk-spicec`（`Makefile:229` 由 `spice-0.12.5/spicec` 复制而来）[READ] |
| 日志 | **`/var/log/spicec/spicec.log`（独立文件，不混 syslog）** |
| unix socket | `/run/adesk/spicec/socket.[<vmid>]`（`application.cpp:1335`）；对端是 `adesk-ec` 的 `EC_SOCKET_PATH`[READ] |
| 职责 | SPICE 主通道/显示/输入/音频/USB/打印/MMR/SGAX/极域；**网络探测**也是它发起的（`sess.c:710` 注释："网络探测模块（adesk-spicec）每次发送过来的最大条数"）[READ] |

### 2.7 ⑤ 极域离线 —— `adesk-redu`

| 项 | 内容 |
|---|---|
| 形态 | `adesk-agent` 用 `execlp(REDU_CMD_NAME, REDU_CMD_NAME, "-c", config_str, NULL)` 拉起（`sess.c:1044`，`REDU_CMD_NAME="adesk-redu"`，`sess.c:53`）[READ] |
| 拉起前动作 | `system("killall adesk-redu")` 先杀掉旧实例，防多会话（`sess.c:1011`）[READ] |
| 关闭 | `kill(pid, SIGTERM)` + `waitpid`（`reduoff_session_close`，`sess.c:1049-1060`）[READ] |
| 排障要点 | **离线极域是"agent 起子进程"，不是 agent 内的线程**。`ps` 看不到 `adesk-redu` 就是没进离线模式 |

### 2.8 ⑥ 辅助进程

| 进程 | 职责 | 日志证据 |
|---|---|---|
| `adesk-ipconflict` | IP 冲突检测（样板 6650 行，全是 `{"result": "non-ipconflict"}`） | `system.log` |
| `adesk-bar` | 会话导航条（样板 38 行） | `system.log` |
| `adesk-network` | 网络配置服务（systemd，`Before=adesk-agent.service`） | unit 文件 |
| `adesk-monitor` | 显示器状态监控 | `adesk-monitor/src/monitor.c` |

### 2.9 ⑦ 升级 —— `adesk-update`

| 项 | 内容 |
|---|---|
| 日志 | `adesk-update.log` |
| 触发 | `adesk-agent` 的 `TCCM_FILE`（`TCCM_IFILE_AGENT`）或 VDC 推送 |
| 排障要点 | 升级包落盘后由 `adesk-update` 解包替换，**进程替换需要重启** |

---

## 三、终端关键业务流程

### 3.0 业务总览表

本册只收 **本端支持**的业务（**31 项**，按 62 项索引 2026-10 更新口径统计）。本端的能力面包含 **#25 SGAX2**、**#28 H5MMR**、**#33 手写屏（DisplayLink）** 与 **#45 双网切换**。

| # | 业务 | 章节 | 本端要点 |
|---|---|---|---|
| 1 | 选路连接 | §3.1 | `adesk-agent` 的 `sess_open_ex` |
| 2–3 | 用户名 / 证书认证 | §3.2 | `adesk-ec`（`login`） |
| 4–5 | tcmgr / timequery | §3.3 | agent 的 TCCM（6/7） |
| 6–7 | rclist / conf | §3.4 | `adesk-ec` + `adesk-client -q` |
| — | ~~会话分发 / sbc1（#8–14）~~ | §3.5 | **不在本端支持面**（索引 #8–14 不含 debian） |
| 15–20 | 虚拟桌面连接 / 渲染 / 输入 / 音视频 | §3.6–§3.7 | `spicec.log` |
| 22–23 | 重连 / 分辨率 | §3.7 | spicec 子通道 |
| 25 | SGAX2 3D | §3.8 | spicec `--graphic`（索引 #25 含 debian；**#24 SGAX 不含 debian**） |
| 28 | H5MMR 网页视频重定向 | §3.10 | **#28 本端独有**（索引 #27 MMR 仅 android4/android8） |
| 29–30 | 极域广播 / 课表切换 | §3.11 | `adesk-redu` + `TCCM_SPECIFIC_CMD` |
| 31–34 | USB / 高拍仪 / 触摸屏 / **手写屏** | §3.12 | `usb-monitor`、`libuvc`、xinput、**displaylink（本端独有）** |
| 45 | 双网切换 | §3.15 | 索引 #45 含 debian；有线/无线双网自动切换 |
| 49 | 内嵌套登录 | 总册 §1.8.2 | 外层仅转发 VDC 地址端口 + 开关（`send_agent_nested_login_info`） |
| 51 | 虚拟桌面单点登录 | §3.16 | 终端侧凭据回调（索引 #51 支持全部 8 端） |
| 52,55–58 | 升级 / 电源与快照 / 主题 | §3.16 | `TCCM_THEMEINFO` |
| — | **不支持清单** | §3.17 | 见下表 |

---

### 3.1 选路连接（#1）

#### 3.1.1 业务数据流

debian 的选路**不在登录界面里，而在 `adesk-agent` 的会话打开函数（`sess_open` / `sess_open_ex`）里**——**排障时去 `system.log` 找 `adesk-agent[pid]`，不要去翻界面日志**。

```
debian::adesk-agent（systemd 启动，Restart=always）
  → ▶ vdc::schannel（`:443` 安全通道）地址来自配置（`s_vdcconf.vdcip` / UDM 下发）
  → debian::adesk-agent sess_open_ex(addr, port, pwd, save_ip)      （sess.c:2976）
        ├─ tcp_connect_ex(addr, port, ip_resolved)                  （sess.c:2987）
        │     └─ 失败 → connect_timeout / getsockopt nerr           （util.c:214/241）
        ├─ stls_ctx_init(fd)   ← 伪 TLS（stls.c，不是 OpenSSL）
        ├─ sess_send_hello_req(pwd)  TCCM_HELLO + capability         （sess.c:1494）
        ├─ sess_recv_hello_rep()     校验 status/firstboot/capability（sess.c:1548）
        └─ 成功 → s_sctx.state |= STATE_HELLO → save_ip(ip_resolved)
  → 失败时 info_send 发 {"signal":"send_error_message","error_key":"sess_open_error"}  （info.c:417）
```

> **链路**：debian::adesk-agent sess_open_ex → ▶ vdc::schannel `:443` → stls 伪 TLS → TCCM_HELLO → ▶ vdc::tcmgrd HelloReply

**关键实现点**：

- `sess_open_ex` 只连配置里的那一个 `addr`，**没有多线路择优**（择优由 `adesk-ec` 的 HTTP 侧或 VDC 下发完成）。[READ]
- 失败统一走 `info_send` 信号给 GUI，`error_key` 固定为 `sess_open_error`——**这是本端"连不上 VDC"的标准证据**。[READ]
- `save_ip` 成功时写 IP、失败时写 `""`，并置 `vdc_ip_valid false`。[READ]

#### 3.1.2 关键日志

```
4月 11 21:14:11 adesk adesk-agent[598]: work:agent.c:658: sess_open failed, addr 10.15.198.251, httpsport 443, ret -1, set vdc_ip_valid false
4月 11 21:14:11 adesk adesk-agent[598]: connect_timeout:util.c:214: connect is in progress
4月 11 21:14:14 adesk adesk-agent[598]: connect_timeout:util.c:241: getsockopt ok, but socket error, nerr 113
4月 11 21:14:14 adesk adesk-agent[598]: sess_open_ex:sess.c:2436: socket failed: Interrupted system call
4月 11 21:14:14 adesk adesk-agent[598]: info_send:info.c:417: send signal: {"signal": "send_error_message", "params": {"error_key": "sess_open_error", "error_code": "-1"}}
4月 11 21:14:14 adesk adesk-ec[2000]: <log> [nodemain.js:69] [sendCMD] adesk-ec socket recive singal, {"signal":"send_error_message","params":{"error_key":"sess_open_error","error_code":"-1"}}
```

**读法（必须按序）**：

1. `sess_open failed, addr <IP>, httpsport 443, ret -1` —— 结论：一次尝试失败；
2. `nerr 113` —— **`EHOSTUNREACH`（主机不可达）**，SYN 发出无回应，是**网络可达性**问题；若是 `nerr 111`（`ECONNREFUSED`）才是"VDC 端口没起"；
3. `socket failed: Interrupted system call` —— `EINTR`，超时/信号打断，不是真错误；
4. `send_error_message` + `adesk-ec ... recive singal` —— 上报并弹窗。

#### 3.1.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 无 debian 选路专有案例） | 开机一直 `sess_open failed` | 样板实测 `nerr 113`：VDC 地址在终端所在网络不可路由 | 核对网关/VLAN；`ping` + `nc -vz <vdc> 443`；确认 VDC 地址是终端可达的那个 |

#### 3.1.4 排障指南

1. **先看 `nerr`**：113 = 网络不通；111 = 端口没开。
2. 看 `addr` 的 IP 对不对（UDM 场景地址由 VDC 下发）。
3. `Restart=always` 会让失败反复出现：**日志条数 ≈ 重启次数**，别当成多个故障。
4. 手工验证：`curl -k https://<vdc>:443/por/login_auth.csp`。

---

### 3.2 用户名认证（#2）与证书认证（#3）

#### 3.2.1 业务数据流

```
debian::adesk-ec nodemain 起本地界面（Xorg:0 全屏）
  → 用户输入 VDC 地址/账号 → debian::adesk-ec（`nodehttps.js:51` 发 HTTP 到 ▶ vdc::mod_twf）
  → ▶ vdc::httpd `/com/PhoneModule.xml`（静态资源，软链自 `/sf/share/app-mobile/`）
  → ▶ vdc::login_auth_servlet `/por/login_auth.csp?type=cs&dev=<dev>&ver=<ver>&rd=<rand>`
  → ▶ vdc::login_auth_servlet 回 Auth XML（Result / CurAuth / NextAuth / Note）
        ├─ Result=2 → 下一认证界面（多因子）
        └─ Result=1 → 资源页
  → 认证通过后 debian::adesk-agent 才发 TCCM_LOGON（sess.c:3057）
```

> **链路**：debian::adesk-ec 登录界面 → ▶ vdc::httpd `/com/PhoneModule.xml` + ▶ vdc::login_auth_servlet `/por/login_auth.csp` → ▶ vdc::login_auth_servlet Auth XML → 资源页；TCCM_LOGON 由 debian::adesk-agent 经 ▶ vdc::schannel 单独发给 ▶ vdc::tcmgrd

**关键实现点**：证书认证与用户名认证**共用 `login_auth.csp` 的 `CurAuth` 机制**，没有独立进程/独立协议。**本端日志里看不到证书链细节**，只能从 `CurAuth` 取值与 VDC 返回码两侧判断。[INFER]

#### 3.2.2 关键日志

```
4月 11 21:14:11 adesk adesk-ec[2000]: <log> [nodemain.js:69] [sendCMD] adesk-ec socket recive singal, {...}
4月 11 21:18:34 adesk adesk-ipconflict[600]: {"result": "non-ipconflict"}
```

**本端认证日志在样板里是"空"的**：`adesk-ec` 把所有信号统一打成 `[sendCMD] adesk-ec socket recive singal`，**不打 URL、不打认证结果**。样板里 6760 行这种内容，是**全量 `adesk-ec` 日志的 94%**。[READ]

> **这是 debian 排障最难的一点**：认证问题在 `system.log` 里没有直接证据。要看细节只能：① 抓 443；② 浏览器直连 VDC 复现；③ 看后续有没有进资源页。

#### 3.2.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `Q2025042702921` | 认证失败，同账号在其它设备上正常 | 终端时间偏差导致证书/令牌校验失败 | 校准时间；确认 TCCM_TIMEQUERY 生效（§3.3） |

#### 3.2.4 排障指南

1. **别在 `system.log` 里死磕认证细节**，改用浏览器直连复现。
2. 认证后卡住 → 查 TCCM_LOGON（`send logon failed` / `recv logon failed`）。
3. `adesk-ipconflict` 的 `{"result": "non-ipconflict"}` 是正常心跳。

---

### 3.3 tcmgr 长连接（#4）与 timequery（#5）

#### 3.3.1 业务数据流

两条**共用 agent 的唯一 TCCM socket**，由 `pfds_manager` 统一事件循环。

```
debian::adesk-agent 登入成功（STATE_LOGON）
  → pfds_manager_set(SSL_SESSION_FD_POS, fd)     ← 唯一 socket
  → tcmgr：TCCM_HEARTBEAT（6）周期心跳
  → timequery：sess_turnon_timeqry()  仅当 CSI_SESS_TWFID 非空（sess.c:1105 / 3025）
        → TCCM_TIMEQUERY（7）→ 校验 smsgid 一致才接受（sess.c:2842/2848）
  → 收到 → case TCCM_TIMEQUERY（sess.c:4713）→ 校时 "set time:..."
```

> **链路**：debian::adesk-agent TCCM 单 fd（6/7 号命令）→ ▶ vdc::tcmgrd（`TimeqryWorker`）心跳/校时 → agent 校时

**关键实现点**：`sess_turnon_timeqry` 的触发条件是 **`CSI_SESS_TWFID` 非空**——**"这台终端不同步时间"的第一嫌疑就是 twfid 没写进 conf**。[READ]

#### 3.3.2 关键日志

```
4月 11 21:14:14 adesk adesk-agent[598]: set time:2026-01-22 17:31:29
4月 11 21:14:14 adesk adesk-agent[598]: set time:2026-01-22 17:31:35
```

**读法**：样板里 `set time:` 的时间（2026-01-22）与落盘日期（4 月 11 日）对不上——**这正是 RTC 掉电后靠 timequery 校正的过程，不是故障**。[READ]

#### 3.3.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `Q2026011400938` | 会话约 30 秒掉一次 | NAT 表 30s 老化 vs 心跳周期不匹配 | 恢复心跳周期；网络设备调大老化 |
| `Q2026030200546` | 终端时间总不对 | `CSI_SESS_TWFID` 为空，timequery 未开 | 确认 conf 里 twfid；重启 agent |

#### 3.3.4 排障指南

1. 掉线按整数间隔归类（30/60/120 秒）。
2. 时间不对 → 看 `set time:` 是否在刷新；不刷新则 twfid 为空。
3. **本端不打心跳日志**，只能从连接是否存活间接判断。

---

### 3.4 资源请求（#6）与资源配置请求（#7）

#### 3.4.1 业务数据流

```
debian::adesk-ec 认证成功 → 资源页
  → ▶ vdc::rclist `/por/rclist.csp?type=cs`（UDM：▶ vdc::udm_get_rclist `/por/udm_get_rclist.csp`）
  → debian::adesk-ec 渲染资源页
  → 【点资源】debian::adesk-ec systemcall.queryVDesktop(data)
        → debian::adesk-client vdesktop -q -i <resid> [-t <timeout>] [-n <needstart>]   （systemcall.js:644）
        → ▶ vdc::conf_data_servlet `/por/conf.csp` 取资源配置（可能 180 秒以上，客户端超时设 620000ms）
  → debian::adesk-ec systemcall.writeConfXMLSync → CONF_USER_XML_PATH
  → debian::adesk-ec systemcall.openVDesktop → 拉起 spicec（§3.5）
```

> **链路**：debian::adesk-ec → ▶ vdc::rclist → debian::adesk-client `vdesktop -q` → ▶ vdc::conf_data_servlet 配置 → 写 conf.xml → 拉起 spicec

**关键实现点**：

- **配置是"外部进程 + 临时文件"传递**：`adesk-client` 打到 stdout → `adesk-ec` 收下 → `writeConfXMLSync` 落盘 → spicec 用 `--desktop-conf-file`/`--user-conf-file` 读回。**"配置没生效"看 conf.xml 的内容与 mtime。**[READ]
- `queryVDesktop` 的超时是 **620000ms（约 10.3 分钟）**，注释按 TD2023110100098 定。**"点资源转圈几分钟"在本端可能完全正常。**[READ]

#### 3.4.2 关键日志

```
4月 11 21:14:11 adesk adesk-ec[2000]: <log> [nodemain.js:69] [sendCMD] adesk-ec socket recive singal, ...
```

**能看到的线索只有两类**：① `nodehttps.js:51`（19 处）是 `adesk-ec` 真正发 HTTP 的地方；② `CONF_USER_XML_PATH`/`RESOLUTE_XML` 两个文件的内容与时间戳。[READ]

#### 3.4.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `Q2024092601871` | 资源页少条目 | VDC 侧资源隐藏/属性不符 | 取 `/por/rclist.csp` 原始 XML 对比 |
| `33632` | 点资源转圈数分钟 | `adesk-client -q` 等 VDC 配置，超时 620 秒 | 等满 10 分钟再判定；查 VDC 配置接口耗时 |

#### 3.4.4 排障指南

1. 资源页空 → 取原始 XML。**本端不过滤协议 2.0（sbc2/SDX）资源**，由 `--rctype` 透传给 spicec。**本端支持 sbc2**（与 android4/android8 不同：那两端在列表阶段就丢弃 `protocol_version=2`）。
2. 点资源超时 → 先确认是否在 620 秒窗口内。
3. 配置问题 → 看 conf.xml 内容与 mtime。

---

### 3.5 会话分发（#8）—— 兼述本端为何不支持 sbc1（#8–#14）

#### 3.5.1 业务数据流

debian **只有一个会话进程 `adesk-spicec`**，所有资源类型都进它，用命令行参数 `--rctype` 区分：

```
debian::adesk-ec systemcall.openVDesktop(data)   （systemcall.js:704）
  → 拼命令：
        adesk-spicec -h <ip> -p <port> -i <vmid> [-v <vm_tag>]
          --user/--domain/--password/--safepwd/--loginmode/--vdiuser
          -t <title> --addtype --adddomain --bisbind --binddomain --binduser
          --desktop-conf-file <CONF_DESKTOP_XML_PATH> --user-conf-file <CONF_USER_XML_PATH>
          --resid <resid> --rcs_length <n> --rcmode <rc_mode> --os_type <os_type>
          --graphic <0..5>          ← 3D 判定
          --rctype <rctype>         ← 资源类型（含 pc 工作站）
          --haspwd --ssotoken <token> [--vmpwd <pwd>] -f
  → exec(cmd, {killSignal:'SIGCHLD'})   ← 注意：不能由 nodejs 终止子进程（TD2024010600021）
  → debian::adesk-spicec 读 conf 文件 → spice_session_connect
  → ▶ 资源所在服务器（虚拟机服务端 / sbc1/sbc2 应用服务端）
```

> **链路**：debian::adesk-ec 拼 cmd → exec adesk-spicec → spicec 读 conf → ▶ 资源服务器 SPICE/SRAP

**关键实现点**：

- **`-i` 是 vmid，不是 resid**：`-i data.vmid`，而 resid 是单独的 `--resid`。**两个都来自 VDC 配置，别混**。socket 名用 vmid（§2.6）。[READ]
- **`killSignal:'SIGCHLD'` 是刻意选择**：注释写明"TD2024010600021：不能由 nodejs 终止子进程，发送终止信号 SIGCHLD 不会导致 shell 子进程退出"。**所以 spicec 的退出不归 ec 管，会话关闭靠 spicec 自己判断或系统 kill**。[READ]
- **sbc1（#9–#14）不在本端支持面**：`vdi-kbs-business-flows.md` §0 索引中 #8–#14 的 sbc1 列为 **windows/mac/linux/android4/android8**，**不含 debian**。本端没有 RDP/SRAP 会话栈，`SPICE_DISPLAY_CAP_SRAP_OPT` 只是 **SPICE 通道上的优化开关**（`spice-common/spice-protocol/spice/protocol.h:189`），不是独立的 sbc1 协议栈。[READ]
- **所以本端只有 `--rctype` 一个分流参数**，没有 RDP 分支；用户在 debian 上看到 sbc1 资源时，应先确认该资源是否被 VDC 以 SPICE 通道承载（本端仅此一种）。[READ]
- `--rcs_length`（资源个数）、`--rcmode` 是**多资源融合**场景用的：一个 spicec 可以承载多个资源窗口。[READ]

#### 3.5.2 关键日志

**本端 spicec 日志的锚点是 `[文件.cpp:行号:类名::函数名]` 三段式**，**连接阶段的四个锚点与实测字面量**如下（样板里各 53 次，即每一次连接尝试都完整走一遍）[READ]：

| 顺序 | anchor | 实测字面量 | 含义 |
|---|---|---|---|
| 1 | `red_client.cpp:971:setup_sdx_log` | ` setup_sdx_log` | 开始准备 SDX 日志通道 |
| 2 | `red_client.cpp:1010:RedClient::setup_sdxn` | `sdx init sdx-net` | **SDX 网络层初始化** |
| 3 | `red_client.cpp:1107:RedClient::setup_sdxn` | `set sdx net recover fail timeout is 10` | SDX 重连窗口 = 10（秒） |
| 4 | `red_peer.cpp:1005:LoadSvpnAddressAndSessId` | `proxy host:`（空） / `host: <vdc>` | 取 VPN 侧地址；**代理为空表示直连** |
| 5 | `red_peer.cpp:1016:GetLinkMode` | `force sdx mode` | **链路模式：强制 SDX** |
| 6 | `red_peer.cpp:194:connect_to_peer` | `begin connect, host: <设备号>, link mode: sdx net, link_protol:0 protocol_type: 0(0:TCP, 1:UDP),h...` | 开始连接（host 是设备号，不是 IP） |
| 7 | `red_peer.cpp:235:connect_to_peer` | `begin connect timeout:1000.` | 连接超时 1000ms |
| 8 | `red_peer.cpp:287:connect_unsecure` | `connect to peer, host:<设备号> failed.` | **连接失败（ERROR）** |

> **务必区分**：`system.log` = JS + agent；`spicec/spicec.log` = 画面/输入/通道。**"点资源没反应"看 system.log，"进不去画面"看 spicec.log。**

#### 3.5.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `2023112800035` | 远程应用白屏、鼠标能动 | 画面通道起但解码不出 | 查 `spicec.log` 的 `connect_to_peer` 之后是否还有画面消息 |
| （LightRAG 汇总） | 一个 spicec 带多资源时某个窗口黑 | `--rcs_length`/`--rcmode` 与实际资源数不一致 | 核对 VDC 下发的 rcs_length |

#### 3.5.4 排障指南

1. 先定位阶段：`system.log` 里 `queryVDesktop` 是否返回 → 返回了才可能拉起 spicec。
2. 拉起后无窗口 → `ps aux | grep adesk-spicec` 看进程在不在、`-i` 的 vmid 是多少。
3. 进程在但黑屏 → 看 `spicec/spicec.log`，按 `setup_sdxn` → `connect_to_peer` 顺序判断卡点。
4. **不要找 sbc1 的专属进程/协议栈名**，本端没有——它就在 `adesk-spicec` 里。

---

### 3.6 虚拟桌面连接、渲染、输入（#15–#18）

#### 3.6.1 业务数据流

```
debian::adesk-spicec 读 --desktop-conf-file / --user-conf-file
  → setup_sdxn（SDX 隧道/传输准备）
  → LoadSvpnAddressAndSessId（拉 ▶ vdc::mod_twf 会话地址与 sess id）
  → GetLinkMode（直连/代理）
  → connect_to_peer（TCP 到资源服务器）
  → SPICE 主通道握手 → 显示/输入/音频/光标通道
  → X11 上屏（Xorg + compton）；输入来自 X11 事件 → SPICE INPUTS
  → 屏幕旋转/分辨率变化 → writeResoluteXMLSync → spicec 同步虚拟机分辨率（§3.7）
```

> **链路**：debian::adesk-spicec setup_sdxn → LoadSvpnAddressAndSessId → connect_to_peer → ▶ 虚拟机服务端 SPICE → Xorg 上屏

**关键实现点**：

- **SDX 隧道是 debian 的传输层**（`setup_sdxn`）。`sdx/`、`sdx-client/`、`sdx-net/` 这几个代码根就是这一层。**"连上了但没画面"要看 SDX 与 SPICE 两层分别是否就绪**。[READ]
- **渲染走 X11，不是 OpenGL ES**——这与 android 完全不同。**"黑屏"在本端的第一嫌疑是 Xorg/compton，第二才是 spicec**。
- 输入走 X11 事件（含触摸，见 §3.12 的 `xinput_touch_screen.sh`）。

#### 3.6.2 关键日志

```
2026-04-10 14:12:29 INFO  [4781:4789] [red_client.cpp:971:setup_sdx_log]  setup_sdx_log
2026-04-10 14:12:29 INFO  [4781:4789] [red_client.cpp:1010:RedClient::setup_sdxn] sdx init sdx-net
2026-04-10 14:12:30 INFO  [4781:4789] [red_client.cpp:1107:RedClient::setup_sdxn] set sdx net recover fail timeout is 10
2026-04-10 14:12:30 INFO  [4781:4789] [red_peer.cpp:1005:RedPeer::LoadSvpnAddressAndSessId] proxy host:
2026-04-10 14:12:30 WARN  [4781:4789] [red_peer.cpp:1016:RedPeer::GetLinkMode] force sdx mode
2026-04-10 14:12:30 INFO  [4781:4789] [red_peer.cpp:194:RedPeer::connect_to_peer] begin connect, host: 3347874411062501984, link mode: sdx net, link_protol:0 protocol_type: 0(0:TCP, 1:UDP),h
2026-04-10 14:12:30 INFO  [4781:4789] [red_peer.cpp:235:RedPeer::connect_to_peer] begin connect timeout:1000.
2026-04-10 14:12:30 ERROR [4781:4833] [SDX-NET][Sdxn::TcpConnector::connect_notifier_proc:180] [0x7f373f004000][S:0][L:65535,(nil),0,0][conn:0x7f373a200000] connect to server timeout, peer: 31302e31302e3139382e32353101bb, fd: 43
2026-04-10 14:12:55 ERROR [4781:4789] [red_peer.cpp:287:RedPeer::connect_unsecure] connect to peer, host:3347874411062501984 failed.
2026-04-10 14:12:55 INFO  [4781:4781] [application.cpp:4316:Application::show_reconnecting_windows] reconnecting windows is showing
2026-04-10 14:12:29 WARN  [4781:4827] [red_client.cpp:2581:RedClient::request_guest_send_ping] no ping to server because not CONNECTED_STATE
```

**读法（本端最有用的一段，务必按序）**：

1. `setup_sdx_log` → `sdx init sdx-net` → `recover fail timeout is 10` —— SDX 层起来了，**重连窗口只有 10**；
2. `proxy host:` **为空** → 直连（有值表示走 AD 代理，见 `red_peer.cpp:1005`）；
3. `force sdx mode` —— **链路被强制成 SDX**，此时不会回落到裸 TCP；
4. `begin connect, host: <19 位数字>` —— **注意：这个 `host` 不是 IP，是 VDC 下发的设备/资源号**；真正的 IP 在下一行；
5. **`connect to server timeout, peer: 31302e...01bb`** —— `peer` 字段是 **hex 编码的 `IP + 端口`**：`31302e31302e3139382e323531` 解码是 `10.10.198.251`，`01bb` 是 **443**。**这是本端唯一能直接看到目标 IP:PORT 的地方**；
6. `connect to peer ... failed.`（ERROR）+ `reconnecting windows is showing` —— 失败并弹重连窗。**注意：这里 `windows` 是 spicec 的函数名 `show_reconnecting_windows`（指"重连对话框"），不是某种终端。**
7. `request_guest_send_ping: no ping to server because not CONNECTED_STATE` —— **断线期每秒刷一条，是结果不是原因**，不要顺着它查。

> **`peer` 的 hex 解码法是本端最实用的技巧**：`python3 -c "print(bytes.fromhex('31302e31302e3139382e32353101bb'))"` → `10.10.198.251` + 端口 `443`。**IP 对不上时，问题就在选路/配置，不在 spicec。**

#### 3.6.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `36824` | 黑屏 / 画面不刷新 | X11 合成器（compton）或显卡驱动问题 | 先 `xrandr` 确认输出，再查 `compton_softdog.sh` 是否在跑 |
| `2023112800035` | 画面斜/错位 | 分辨率宽不是 4 的倍数，stride 对齐失败 | 用 `dvi_best_resolutions.sh` / `hot_add_dvi.sh` 选标准分辨率 |

#### 3.6.4 排障指南

1. **先确认 X 活着**：`DISPLAY=:0 xrandr` 有输出才谈画面。
2. 再确认 spicec 进程与 `-i` 的 vmid。
3. 最后看 `spicec.log` 的四段 anchor 走到哪一步。
4. 主机名解析失败 → 改配置直接用 IP，或在终端加 hosts/DNS。

---

### 3.7 音频、剪贴板、重连、分辨率（#19–#23）

#### 3.7.1 业务数据流

```
【放音 #19】▶ 虚拟机服务端 → spicec playback 通道 → PulseAudio（systemcall.js:493 会 systemctl restart pulseaudio）
【录音 #20】debian 采集 → spicec record 通道 → ▶ 虚拟机服务端
【剪贴板 #21】X11 剪贴板（xclip/selection） ↔ spicec 剪贴板通道 ↔ ▶ 虚拟机服务端
【分辨率 #23】debian 屏幕尺寸/旋转变化 → writeResoluteXMLSync(RESOLUTE_XML)
              → config_monitor.sh / hot_add_dvi.sh 通知 spicec → 同步给虚拟机
【重连 #22】网络抖动 → spicec 断链 → 按 SDX/SPICE 重连策略重试；agent 侧 TCCM 心跳同时继续
```

> **链路**：debian::adesk-spicec 子通道（playback/record/clipboard/display） ↔ ▶ 虚拟机服务端；分辨率：X11 事件 → RESOLUTE_XML → spicec → ▶ 虚拟机服务端

**关键实现点**：

- **音频设备由 `audio_config.sh` 配置**（`adesk-spicec/package/usr/local/bin/audio_config.sh`），`systemcall.js:493` 会在需要时 `systemctl restart pulseaudio.service`。**"没声音"的第一步是 PulseAudio 服务状态，不是 spicec**。[READ]
- **显示器热插拔是 udev 驱动的**：`95-monitor-hotplug.rules` 在 DRM `card0` 变化时跑 `config_monitor_nohup.sh` → `config_monitor.sh`。`config_monitor.sh:1085-1095` 的注释明确："**spicec 在校验 monitor.conf 与显示器硬件信息不匹配时才会调用 config_monitor.sh 修正，随后会通知 ec 重新拉起 spicec**"。[READ]
  > **这就是"换显示器后会话被重启"的原因，是设计行为。** 也解释了为什么 `config_monitor.sh` 里有 `spicec_onboot` 防循环逻辑。
- 剪贴板在 X11 下依赖 selection owner，**`adesk-bar` 或其它窗口抢了 selection 会丢剪贴板**。

#### 3.7.2 关键日志

```
# themeLog / adesk-update.log 之外，本端这几项在 system.log 中几乎无痕
4月 11 21:18:34 adesk adesk-ipconflict[600]: {"result": "non-ipconflict"}
# spicec 侧
/var/log/spicec/spicec.log：通道建立/断开的 anchor（playback/record/clipboard）
```

> **本端音频/剪贴板/分辨率在 `system.log` 里没有专用日志**，全部落在 `spicec.log` 或完全不打。[READ] **不要按"有没有中文提示"找**。

#### 3.7.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 换显示器后会话重启 | `config_monitor.sh` 判定 monitor.conf 与硬件不符，通知 ec 重新拉起 spicec | 属设计行为；如需避免，在 `monitor.conf` 固定分辨率 |
| `Q2025042702921` | 会话反复重连约 1 分钟一次 | 与 §3.3 心跳/网络老化同类 | 见 §3.3 |

#### 3.7.4 排障指南

1. 无声音 → `systemctl status pulseaudio` + `audio_config.sh` 的配置。
2. 换显示器后黑屏/重启 → 是 `config_monitor.sh` 的行为，查 `monitor.conf`。
3. 分辨率不对 → `RESOLUTE_XML` 内容 + `dvi_best_resolutions.sh` / `hot_add_dvi.sh`。
4. 剪贴板不通 → 查 X11 selection owner，而不是查网络。

---

### 3.8 SGAX2 3D（#25）——**#24 SGAX 不在本端支持面**

#### 3.8.1 业务数据流

```
▶ vdc::conf_data_servlet 在资源配置里下发 3D 类型 → debian::adesk-ec 透传为 `--graphic <0..5>`
  → debian::adesk-spicec 读 --graphic
        ├─ 0（NOT_FOUND）      → 不启用 3D
        └─ 1..5                → 启用 SGAX（libsgax 在 spice-0.12.5/libsgax）
  → ▶ 虚拟机服务端 的 3D 通道 → spicec libsgax 渲染
```

> **链路**：▶ vdc::conf_data_servlet 3D 配置 → debian::adesk-ec `--graphic` → debian::adesk-spicec libsgax → ▶ 虚拟机服务端

**关键实现点**：`--graphic` 的取值语义来自 `VM_GRAPHIC_CARD_*` 六值：**0 = 未找到显卡；1/3 = 共享/直通存在但未启用；2/4/5 = 已启用**。**按索引 #25 含 debian，本端支持 SGAX2**；**#24 SGAX 不含 debian**，两者务必分开。libsgax 源码在 `adesk-spicec/spice-0.12.5/libsgax`。[READ]

#### 3.8.2 关键日志

样板日志里**没有 3D 会话**，但有一条**极有价值的旁证行**——它证明 `--graphic` 确实被读进了 spicec：

```
2026-04-10 14:12:29 INFO  [4781:4781] [red_client.cpp:4701:RedClient::set_graphic_card_type] set vm graphic card type to 0(VM_GRAPHIC_CARD_NOT_FOUND), _is_configured_to_3d_vm 0, _i...
2026-04-10 14:12:55 INFO  [4781:4781] [red_client.cpp:4701:RedClient::set_graphic_card_type] set vm graphic card type to 0(VM_GRAPHIC_CARD_NOT_FOUND), _is_configured_to_3d_vm 0, _i...
```

**读法**：`RedClient::set_graphic_card_type`（`red_client.cpp:4701`，样板 101 次）**每次会话建立都打，级别 INFO 不是 ERROR**。两个字段：`graphic card type`（0 = 未找到）与 `_is_configured_to_3d_vm`（**VDC 是否把它当 3D 虚拟机**）。**`type=0` 且 `_is_configured_to_3d_vm=0` 是"本来就没开 3D"，完全正常**；只有 `_is_configured_to_3d_vm=1` 而 `type=0` 才是真故障（VDC 认为有 3D，终端拿不到显卡类型）。

> **本端的形态**：`red_client.cpp:4701:set_graphic_card_type` 是 **INFO** 一条，**没有对应的 ERROR 噪声**——所以本端"显卡未找到"不会被记录成错误，**别用 ERROR 级别的条数去判断 3D 是否可用**。

#### 3.8.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 3D 应用花屏 | 显卡驱动与 libsgax 版本不匹配 | 升级镜像显卡驱动；核对 `--graphic` 与 VDC 配置一致 |

#### 3.8.4 排障指南

1. 先看命令行 `--graphic` 的值：为 0 就是没开 3D，不是故障。
2. 开了但花屏 → 显卡驱动/libsgax 版本。

---

### 3.9 虚拟打印（#26）——**按索引不在本端支持面**

> **口径**：62 项索引 #26「虚拟桌面虚拟打印」支持端仅 **windows/linux**，debian 为 ➖。本端 `adesk-spicec` 内确有 `librvlprinter` 组件，但**不作为业务能力对外承诺**；本节只说明这一点，不描述打印业务流。

#### 3.9.1 业务数据流

```
无本端业务链路（#26 debian 为 ➖）
```

> **链路**：无（#26 本端不支持）

**关键实现点**：`librvlprinter` 在 `adesk-spicec/spice-0.12.5/librvlprinter`[READ]——**这是 spicec 内置的组件，不代表 #26 业务在本端成立**。

#### 3.9.2 关键日志

样板无打印会话。**但打印相关的配置读取是每次会话都发生的**，可作为"打印能力是否就绪"的判据：

```
2026-04-10 14:12:29 ERROR [4781:4781] [config_data.cpp:184:conf_get_int] ReadNodeAttrConfig fail, can not find key MapUSBStore
2026-04-10 14:12:29 ERROR [4781:4781] [config_data.cpp:184:conf_get_int] ReadNodeAttrConfig fail, can not find key UsbCDStore
2026-04-10 14:12:29 ERROR [4781:4781] [config_data.cpp:184:conf_get_int] ReadNodeAttrConfig fail, can not find key MapUSBStore
```

**`conf_get_int: ReadNodeAttrConfig fail, can not find key <Key>` 是 ERROR 但无害**（样板 95 条）——它是 `config_data.cpp` 在遍历 USB/打印相关键时，遇到**本地 conf.xml 里没有该键**就报一条。**这些键是 VDC 按需下发的，没下发就没有**。判据：**只要缺的是 `MapUSBStore`/`UsbCDStore` 这类 USB 存储键，就与打印无关，可以忽略**；真正要看的打印键是 `SVPN_DYNC_PRINTER` 一类，样板里没有，说明该终端不在打印策略内。

#### 3.9.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 打印无反应 | CUPS 未安装/未启动 | 属预期：debian 不在 #26 支持面，改用 windows/linux 客户端 |

#### 3.9.4 排障指南

用户反馈"debian 上打印机不可用"属于**预期行为**（索引 #26 仅 windows/linux），不是故障；需要打印请改用 windows/linux 客户端，或在虚拟机内直接连接网络打印机。`librvlprinter` 组件存在不等于业务可用，排障时不要据它下结论。

---

### 3.10 MMR 视频重定向（#27）与 H5MMR 网页视频（#28 —— **本端独有**）

#### 3.10.1 业务数据流

```
【MMR #27】▶ 虚拟机服务端 MMR 组件截获 → SPICE 动态通道 → debian::adesk-spicec mmr/
           → 本地硬解（libmix264clnt / libyuv / libs264）→ X11 叠加
【H5MMR #28】▶ 虚拟机服务端 浏览器 H5 视频 → 专用 DVC → debian::adesk-spicec 的 H5MMR 处理
           → WebView/本地解码 → 上屏
```

> **链路**：▶ 虚拟机服务端 MMR/H5MMR → SPICE DVC → debian::adesk-spicec（`mmr/` + `libmix264clnt`/`libs264`）→ X11

**关键实现点**：

- **#28 H5MMR 只有 debian 支持**（附录 A 除 debian 外全为 ➖），这是本端**独有的能力**，客户提出"网页视频要重定向"时只有本端能做。
- 解码库在 `adesk-spicec/libmix264clnt`、`libs264`、`libyuv`[READ]；MMR 在 `adesk-spicec/mmr`[READ]。
- 本端用 x86 的 mix264/yuv 解码路径（不是 ARM 硬解库），**平台不同则解码库不同，别按 ARM 的库名去查**。

#### 3.10.2 关键日志

样板无 MMR 会话。可用的间接判据是 **USB 重定向管理器的初始化序列**——它和 MMR 一样挂在 DVC/通道初始化里，能打出来就说明动态通道机制是活的（`usb_redirector_manager.cpp` 各 53 次，即初始化完整走了一遍）：

```
2026-04-10 14:12:29 INFO  [4781:4789] [usb_redirector_manager.cpp:1319:UsbRedirectorManager::init] ... init_usbacc_blacklist ...
2026-04-10 14:12:29 INFO  [4781:4789] [usb_redirector_manager.cpp:1344:...] ... init_usb_int_normal_list ...
2026-04-10 14:12:29 INFO  [4781:4789] [usb_redirector_manager.cpp:1400:...] ... init_same_model_printer_list ...
2026-04-10 14:12:29 INFO  [4781:4789] [usb_redirector_manager.cpp:1918:UsbRedirectorManager::init] ...
```

`init` 的六个子清单按序初始化：`init_usbacc_blacklist`(1319) → `init_usb_int_normal_list`(1344) → `init_usb_restore_power_wakeup_list`(1367) → `init_same_model_printer_list`(1400) → `init_mpquirk_list`(1423) → `init_bulk_cache_list`(1448) → `init`(1918)。**这七行齐全 = 动态设备通道框架正常**。[READ]

#### 3.10.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `Q2026030200546` | 视频没走重定向，CPU 飙高 | 播放器不在 MMR 支持清单 | 换支持清单内的播放器；H5MMR 只对浏览器 H5 生效 |

#### 3.10.4 排障指南

1. 先判"该不该生效"（播放器/浏览器类型）。
2. 该生效但没生效 → 查 spicec 的 DVC 是否建立。
3. **网页视频要重定向时，只有 debian 能答"支持"**。

---

### 3.11 极域广播（#29）与课表切换（#30）

#### 3.11.1 业务数据流

**本端极域是独立子进程 `adesk-redu`，由 agent 拉起**——这与 android（进程内插件）完全不同。

```
【在线广播 #29】▶ 极域广播服务器 → debian::adesk-spicec 的 redu/ 模块（spice-0.12.5/redu）→ 解码上屏
【离线极域】debian::adesk-agent sess_reduoff_listen_start()   （sess.c:1067）
              → open(REDU_LISTEN_SWITCH) 置开关文件
              → redu_agent_start(&wrapper)   ← wrapper 里 session_open/session_close
              → session_open → fork + execlp("adesk-redu","-c",config)   （sess.c:1023-1045）
              → 关闭时 kill(SIGTERM)+waitpid                            （sess.c:1049）
【课表切换 #30】见下方"两种课表"独立说明
```

**课表切换的两种形态（arm 架构 debian 瘦终端支持）**

课表由 VDC 控制台「行业应用 → 课表管理」（`svpn/coursemgt/svpnCoursetable.php`）配置，落在 `educoursetable` / `educoursetable_plan` / `educoursetable_course` 三张表，**`ctype=1` 是自由课表、`ctype=0` 是计划课表**。保存后 PHP `touch /etc/sinfor/ssl/coursetable.conf`，`edu_coursed` 重新加载。

**（一）自由课表：教师手动切换**

```
教师机 ▶ vdc::CourseManager 点"切换课程"
  → POST ▶ vdc::mod_twf `/por/update_session.csp?action=changeRc`（edu_chagrc_service）
        → edu_pre_check_action：devrole 必须是 TEACHER_DEVROLE，否则 0xB0
        → check_cluster_real_server()：集群且非 Director → 转交 ▶ vdc::clusterd 由 RealServer 执行
        → edu_course_notify_wakeup(FREE_BEG) → AF_UNIX /etc/runtime/edu_coursed/edu_domain
  → ▶ vdc::edu_coursed 收 EDU_WAKER_MSG_FREE_BEG → 取本节课 rcId
        → ▶ vdc::tcmgrutil setting -o -r <rcid> -c chgrc -k <hardsn>
              （每批 MAX_TC_COUNT_PER_CMD=10 台；跳过教师机）
        → ▶ vdc::tcmgrd TCCM 下行 TCMG_SPECIFIC_CMD（12）
  → debian::adesk-agent 收到切课命令 → 通知 debian::adesk-ec 注销
  → debian::adesk-ec 重新登录 → queryVDesktop → 自动打开新课程资源
```

**（二）计划课表：到点自动切换**

```
▶ vdc::edu_coursed 进程启动
  → edu_plan_course_queue_init / update（秒级时间轮队列）
  → 到点 → EDU_WAKER_MSG_PLAN_CHR → 同一条下发链
  → EDU_PRE_CHGRC_TIME = 60 秒：提前 1 分钟预通知
  → debian::adesk-agent → debian::adesk-ec 注销重登 → 打开新课程资源
```

> **链路**：▶ vdc::edu_coursed（自由课表=教师 `changeRc`；计划课表=时间轮队列到点）→ ▶ vdc::tcmgrutil `-c chgrc -r <rcid> -k <hardsn>` → ▶ vdc::tcmgrd TCCM_SPECIFIC_CMD（12）→ debian::adesk-agent → debian::adesk-ec 注销重登 → 打开新课程资源；（极域广播 #29）▶ 极域广播服务器 → debian::adesk-spicec `redu/` → 上屏

**关键实现点**：

- **离线极域前置动作是 `killall adesk-redu`**（`sess.c:1011`，注释"防止存在多个极域会话"）。**所以"离线极域打不开"先看是不是被这个 killall 连带杀了，或开关文件没建。**
- `redu_agent_start` 返回 NULL 时打 `curl_global_init failed`（`sess.c:1098` 附近）——**极域模块依赖 curl**，镜像里缺 libcurl 会走到这里。[READ]
- 课表切换在 debian 上**没有独立的 `TcBaseNotifier`/`processReduCourseSwitch`**，走 agent 的通用 TCCM 命令通道。**这是本端与 android 的实现差异**。[READ]
- **本端无 `rcId` 去重**：android 侧有"rcId 相同就不切"的判断，debian 没有——**重复下发会重复注销重登**。这是本端 `Q2025042702921` 的根因所在。[READ]
- **`chgrc` 必须带 `-r rcid`**：`tcmgrutil setting -c chgrc` 走 `TCMG_SETTING_OPT_CHGRC` 分支，缺 `-r` 被参数校验挡回（`setting.c:232/568`）。**手工复现漏 `-r` 会误判成下发失败**。[READ]
- **聚簇只有 RealServer 执行**：`check_cluster_real_server()` 为真时 `changeRc` 转交 `clusterd`（`edu_conf_resource.c:1695-1728`）。**在 Director 上查不到 `edu_coursed` 下发日志属正常**。[READ]
- **计划课表改动后必须 `touch /etc/sinfor/ssl/coursetable.conf`**：`edu_coursed` 靠这个文件变化重载（`edu_coursetable_util.c:207`）。**只改库不 touch，计划课表不更新**。[READ]
- **教师机被跳过是设计行为**：`tcmgrutil` 下发时排除教师机（`0xB0` 段错误码里的 `TEACHER_DEVROLE` 判定同源）。

#### 3.11.2 关键日志

```
4月 11 21:14:11 adesk adesk-agent[598]: reduoff listen already started.        （重复调用时）
4月 11 21:14:11 adesk adesk-agent[598]: redu_agent_start success.
4月 11 21:14:11 adesk adesk-agent[598]: execl error <n>  ...                    （redu 起不来）
4月 11 21:14:11 adesk adesk-agent[598]: send SIGTERM to adesk-redu(<pid>)
4月 11 21:14:11 adesk adesk-agent[598]: waitpid adesk-redu(<pid>)
```

**读法**：`redu_agent_start success` 是模块起来了；`execl error` 是 **`adesk-redu` 二进制缺失或不可执行**（这是最直接的判据）；`send SIGTERM`/`waitpid` 成对是正常关闭。[READ]

**VDC 侧（`edu_conf_resource.c`、`edu_coursed.cpp`、`tcmgrutil/setting.c`）[READ]**：

| 位置 | 关键字 | 含义 |
|---|---|---|
| `edu_chagrc_service, twfid: %s, rcid: %s` | `edu_chagrc_service` | 收到切课请求的入口行 |
| `the query is from client` / `the query is from clusterd` | 同上 | 区分请求来源 |
| `edu changerc from client sn:%s ct_id:%d rcid: %d, grp_id: %d` | 同上 | 切课请求内容（sn/课表id/资源id/终端组） |
| `edu_pre_check_action fail, ret: %d` | 同上 | 前置校验失败，`ret` 即错误码 |
| `edu_pre_check_action` | `0xB0` / `0xA5` | 非教师机 / 无教师权限 |
| `check_cluster_real_server` | — | 集群且非 Director → 转 `clusterd` |
| `tcmgrutil` | `setting -o -r <rcid> -c chgrc` | **必须带 `-r`** |

#### 3.11.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `Q2026011400938` | 离线教育进不去广播 | `adesk-redu` 二进制缺失 / libcurl 缺失 | 查 `execl error` 与 `curl_global_init failed`；补装依赖 |
| `Q2025042702921` | 课表到点没切 | TCCM_SPECIFIC_CMD 到但动作与预期不符 | 查 agent 是否收到并执行；本端无 rcId 去重逻辑，同虚拟机也会执行 |

#### 3.11.4 排障指南

1. 离线：`ps aux | grep adesk-redu`，没有则看 `execl error` / `redu_agent_start` 日志。
2. 在线广播：看 spicec 的 `redu/` 模块。
3. 课表：看 agent 的 TCCM 命令是否到达（§3.3 同一 fd）。
4. **先分清是"命令没发出来"还是"发出来没执行"**：VDC 侧看 `edu_coursed`/`tcmgrutil` 有无下发记录，终端侧看 agent 有无收到。**两端都空 = 课表本身没配好**。
5. **集群部署只有 RealServer 有下发记录**，在 Director 上查不到属正常。
6. **计划课表改动后必须 `touch /etc/sinfor/ssl/coursetable.conf`**，只改库不生效。
7. **错误码按段看**：`0xA3` 超 10 台上限、`0xA4` 服务错误、`0xA5` 无教师权限；`0xB0` 非教师机、`0xB1` 未关联课表、`0xB2` 未开课表功能、`0xB3` 课表类型不符、`0xB4` 学期未开始。
8. **本端重复切课会重复注销重登**（无 rcId 去重），先确认 VDC 是否重复下发。

---

### 3.12 USB 映射（#31）、高拍仪（#32）、手写屏（#33 —— **本端独有**）、触摸屏（#34）

#### 3.12.1 业务数据流

```
【USB #31】debian::adesk-agent usb-monitor/ 监听 udev 热插拔
  → 上报 TCCM_USB_MAP_EVENT（21）给 ▶ vdc::tcmgrd
  → debian::adesk-spicec usbredir-0.7 → ▶ 虚拟机服务端
【高拍仪 #32】debian::adesk-spicec libuvc + libcameraclnt（camera_clnt.log）
  → UVC 采集 → 作为 USB 设备重定向 / 或相机通道
【手写屏 #33】debian::displaylink → evdi 内核模块 → 独立显示输出（本端独有优化）
【触摸屏 #34】debian::xinput_touch_screen.sh（X11 xinput 映射）→ X 事件 → spicec 输入通道
```

> **链路**：debian::adesk-agent usb-monitor → ▶ vdc::tcmgrd TCCM_USB_MAP_EVENT → debian::adesk-spicec usbredir → ▶ 虚拟机服务端；手写屏：displaylink → evdi.ko-deb9 → Xorg

**关键实现点**：

- **`evdi.ko-deb9` 是真实文件名**（`debians/displaylink-base/drivers-amd64/`），**不要改成 `evdi.ko-debian9`**——这是历史命名，改了会导致模块加载失败。[READ]
- USB 映射**分两段**：agent 先上报事件给 VDC（TCCM_USB_MAP_EVENT），VDC 再决定是否允许；spicec 侧才真正 usbredir。**"USB 不生效"要分段查**。[READ]
- 高拍仪有独立日志 `camera_clnt.log`（`libcameraclnt`）。样板里该文件存在，可据此判断相机通道是否初始化。[READ]

#### 3.12.2 关键日志

```
# /var/log/camera_clnt.log（相机/高拍仪，实测）
2022-08-26 18:16:05 INFO   [136113:136113] (camera_set_clnt_global_config:222) : client global config format:1 rate:30 quanlity:80 binarization:90 avc_enable:1 avc_rate:22 avc_bitrate:22.
2022-08-27 19:19:56 INFO   [136113:136113] (camera_set_clnt_global_config:222) : client global config format:1 rate:30 quanlity:80 binarization:90 avc_enable:1 avc_rate:22 avc_bitrate:22.

# /var/log/displaylink/（目录存在；样板里为空 → 该终端未接 displaylink 手写屏）
```

**读法**：

- **`camera_clnt.log` 只有 `camera_set_clnt_global_config`（`camera_config_client.c:222`）一种行**，内容是**相机全局参数**（`format:1 rate:30 quanlity:80 avc_enable:1`）。**它只证明相机模块被初始化过，不证明高拍仪接上**。要看采集是否工作，得等真正打开相机时的新增行。[READ]
- **`displaylink/` 目录在样板里是空的**——这本身就是结论：**这台终端没有接 displaylink 手写屏**。手写屏问题先 `ls -l /var/log/displaylink/`，空 = 没在用。[READ]

> **本端 USB 事件走 `info_send`（`info.c:417`）信号通道**，样板中 USB 映射会话不活跃，事件字段 `[待确认]`。

#### 3.12.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `33632` | 手写屏无输出 | `evdi.ko-deb9` 未加载（镜像与内核版本不符） | `lsmod` 查 evdi、按内核版本装对应 evdi |
| `Q2024092601871` | USB 插了虚拟机看不到 | agent 已上报但 VDC 策略未允许 | 查 VDC 的 USB 白名单策略（本端**策略在 VDC，不在终端**） |

#### 3.12.4 排障指南

1. USB：先看 agent 是否上报 → 再看 VDC 策略 → 最后看 spicec usbredir。
2. 手写屏：`lsmod | grep evdi` + displaylink 服务。
3. 触摸屏：`xinput_touch_screen.sh` 是否执行、xinput 列表里有没有触摸设备。
4. 高拍仪：`camera_clnt.log`。

---

### 3.13 sbc2 远程应用（#36–#44）

#### 3.13.1 业务数据流

```
▶ vdc::rclist 资源带 sbc2（SDX）属性
  → debian::adesk-ec queryVDesktop 拿到配置（含 rctype）
  → debian::adesk-ec openVDesktop 传 --rctype <sbc2 类型>
  → debian::adesk-spicec 走 SDX 传输（setup_sdxn）+ SPICE 通道
  → ▶ sbc2应用服务端
```

> **链路**：▶ vdc::rclist 资源 → debian::adesk-ec `--rctype` → debian::adesk-spicec setup_sdxn → ▶ sbc2应用服务端

**关键实现点**：本端**不丢弃 sbc2 / PC 工作站资源**——`--rctype`（`systemcall.js:735`，注释"新增资源类型，识别 pc 工作站"）就是给这类资源用的。**PC 工作站与 sbc2 在本端都经同一条 `--rctype` 透传**给 `adesk-spicec`。[READ]

#### 3.13.2 关键日志

样板无 sbc2 会话。**可用的判据是 §3.6.2 那套连接锚点**：sbc2 与虚拟桌面在本端走**同一条 SDX+SPICE 栈**，区别只在 `--rctype` 与目标服务器。**若 `setup_sdxn` 成功但拿不到画面，就是 sbc2 侧（应用服务端）的问题，不是传输层。**[READ]

#### 3.13.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | sbc2 应用窗口打不开 | `--rctype` 与 VDC 配置不一致 | 核对 `conf.xml` 里的 rctype 与 VDC 资源类型 |

#### 3.13.4 排障指南

1. 先确认 `conf.xml` 里 rctype。
2. 再看 spicec 的 `setup_sdxn` 是否成功。
3. **资源页看不到 sbc2 资源时，先查 `--rctype` 的透传参数，而不是怀疑前端过滤**——本端不过滤。

---

### 3.14 浏览器联动（#46）与 aTrust 联动（#47）

#### 3.14.1 业务数据流

debian 是整机镜像，**没有面向用户的浏览器登录入口**；但镜像内带 `EasyConnect_x86`，用于接收外部拉起。

```
【#46 浏览器联动】浏览器/外部程序 → https://<vdc>/... + 资源参数 → 拉起 adesk-ec → 直接进资源
【#47 aTrust 联动】本端**不集成 aTrust**（整机镜像，网络接入由镜像自身负责）
```

> **链路**（#46）：外部拉起 → debian::adesk-ec 带参启动 → ▶ vdc::login_auth_servlet（经 `/por/login_auth.csp` 预认证）→ 会话

**关键实现点**：这是本端**中心化**的能力——由 `adesk-ec` 自己承担，不依赖任何浏览器插件。**#47 在本端不适用**，附录 A 亦标 ➖。[INFER/READ]

#### 3.14.2 关键日志

`adesk-ec` 带参启动时命令行可从 `ps` 直接读出（`ps aux | grep adesk-ec`）。日志侧只有 `[sendCMD]` 信号，无 URL。**本节以 `ps` 为准。**

#### 3.14.3 历史案例

无 LightRAG 返回的 debian 专有案例。

#### 3.14.4 排障指南

1. #46 拉起失败 → 查 `adesk-ec` 进程是否带参启动（`ps` 看命令行）。
2. #47 用户提需求 → 直接答"本端不集成 aTrust"。

---

### 3.15 客户机免密登录代码路径（#48）——**按索引不在本端业务支持面**

> **口径**：62 项索引 #48 支持端仅 **android4/android8**，debian 为 ➖。本节保留 `finfo` 的代码路径与日志判据（排障会用到），但**不把 #48 计为本端支持的业务**。

#### 3.15.1 业务数据流

```
▶ vdc::mod_twf 置终端客户机认证策略
  → debian::adesk-agent 在 TCCM_HELLO 里带上 make_fix_info(&phello_req->finfo) 的硬件标识（sess.c:1529）
  → ▶ vdc::auth_client_servlet（`/por/login_client.csp`）用硬件标识 + `auth_key` 认身份，免用户名/密码
  → debian::adesk-ec 直接进资源页
```

> **链路**：debian::adesk-agent TCCM_HELLO 带 `finfo` → ▶ vdc::tcmgrd → ▶ vdc::auth_client_servlet（`/por/login_client.csp`）按硬件标识放行 → debian::adesk-ec 进资源页

**关键实现点**：**硬件标识随 HELLO 走，不是单独的认证请求**——`adesk-spicec` 建链时的 HELLO 带上硬件标识，没有额外认证往返。[READ] 但**按索引 #48 本端为 ➖**，这只是协议层内建标识，不作为业务能力承诺。

#### 3.15.2 关键日志

样板无客户机认证场景。**判据是 `sess_send_hello_req`（`sess.c:1494`）里 `make_fix_info(&phello_req->finfo)`（`sess.c:1529`）填出的硬件标识**；一旦 VDC 侧启用客户机认证，这只终端连用户名都不用输就进资源页。**"免登录直接进资源页"就是本端客户机认证生效的可见表象。**

#### 3.15.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `Q2026011400938` | 客户机认证所有人同一账号 | 硬件标识（`finfo`）重复/克隆镜像未重置 | 重置终端硬件标识 |

#### 3.15.4 排障指南

1. 客户机认证不生效 → 查 VDC 策略 + hello 里的 `finfo` 是否正确。
2. 标识重复 → 批量镜像部署后必须逐台重置。

---

### 3.16 升级（#52）、电源与快照（#55–#57）、主题（#58）——本端所承担的部分

#### 3.16.1 业务数据流

**本端承担客户端/镜像升级（#52）、电源与快照（#55–#57）、主题（#58）**。**#50 UPM / #51 SSO / #53 同步 IP / #54 agent 升级的主体在客户机内**；本端对 SSO 只做一件事——把凭据通过命令行参数交给会话进程。

```
【升级 #52 —— 本端是整机升级，含内核】
▶ vdc::tcmgrd TCCM_FILE（TCCM_IFILE_AGENT）→ debian::adesk-agent 落盘
              → debian::adesk-update 解包替换 → 重启
【SSO #51 —— 本端只做参数传递】
debian::adesk-ec 取凭据 → spicec 传 --ssotoken → ▶ 之后的事在客户机内，本端不可观测
【电源/快照 #55–#57】debian::adesk-ec systemcall.shutdownVM/bootVDesktop/resetVDesktop
              → debian::adesk-client vdesktop -p/-b/-r -i <resid> → ▶ vdc::desktopd → ▶ 虚拟机服务端
【主题 #58】debian::adesk-agent TCCM_THEMEINFO（16）请求主题 MD5   （sess.c:2421）
           → 比对本地 themeLog → 不一致则走 TCCM_FILE 下载壁纸/主题
           → 应用主题
```

> **链路**（电源）：debian::adesk-ec → debian::adesk-client `vdesktop -p/-b/-r` → ▶ vdc::desktopd → ▶ 虚拟机服务端；（主题）debian::adesk-agent TCCM_THEMEINFO → ▶ vdc::tcmgrd → TCCM_FILE 下载 → 应用

**关键实现点**：

- **主题走 MD5 比对**：`sess.c:2421-2441` 发 `TCCM_THEMEINFO`，`case TCCM_THEMEINFO: //客户端主题配置的MD5值`（`sess.c:4727`）。**"主题没更新"就比对这个 MD5 与 `themeLog`**。[READ]
- **电源三类操作是三个不同参数**：`-p` 关机、`-b` 开机、`-r` 还原（快照）。**"点关机不关"先看 `ps` 里有没有 `adesk-client` 在跑。**[READ]
- `--ssotoken` 由 `adesk-ec` 传给 spicec（`systemcall.js:741`），本端 SSO 走**命令行参数**传递，不是环境变量。**参数没传出去就是本端的问题；传出去了还不免密，问题在客户机侧。**
- **#54 agent 升级不在本端**：本端升级的是整机镜像（含客户端与内核），客户机内的 agent 版本由客户机侧维护。

#### 3.16.2 关键日志

```
# /var/log/themeLog（实测，每行三段式，无时间戳前缀以外的结构）
Wed 29 May 2024 01:13:12 PM CST
[start] recover adesk theme type: sangfor
[end]recover adesk theme success\n
2024年 12月 11日 星期三 11:38:45 CST
[start] recover adesk theme type: sangfor
[end]recover adesk theme success\n

# /var/log/adesk-update.log（实测）
2026-04-10 14:11:23.200 adesk-update2(4474): apt-get install finish, linux-image-5.15.30-amd64
2026-04-10 14:11:23.201 adesk-update2(4474): adesk packages install finish
2026-04-10 14:11:23.211 adesk-update2(4474): apt-get clean is ok
2026-04-10 14:11:23.288 adesk-update2(4474): adesk update ok, now delete rom!
2026-04-10 14:11:23.292 adesk-update2(4474): adesk update ok, and reboot now!
2026-04-10 14:11:23.317 adesk-update2(4474): captured TERM signal, exit with 4
```

**读法**：

- **`themeLog` 只有 `recover adesk theme type: <类型>` + `[end]recover adesk theme success` 三行一组**，类型样板里恒为 `sangfor`。**它记录的是"主题恢复"（开机时把主题恢复成默认/上次的），不是"主题更新"**。真正的主题更新由 TCCM_THEMEINFO 的 MD5 比对驱动，**不在这个文件里**。[READ]
- **`adesk-update.log` 的进程名是 `adesk-update2`**（不是 `adesk-update`）。样板这一段完整展示了升级成功的收尾：`apt-get install finish` → `adesk packages install finish` → `apt-get clean is ok` → `adb … delete rom` → `reboot now` → `captured TERM signal, exit with 4`。**最后那行 `exit with 4` 是升级脚本自己捕获 TERM 退出，是正常收尾，不是失败。**[READ]
- 升级装的是 Debian 官方内核包 `linux-image-5.15.30-amd64`（**这里的 `linux-image-*` 是 Debian 发行版的内核包命名，不是终端名**），说明**本端镜像的升级会连内核一起换**，所以升级后必须重启——这也解释了主题为什么有时要重启才生效。

#### 3.16.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `11845` | 主题不更新 | `TCCM_THEMEINFO` 的 MD5 与本地一致（VDC 侧没换）或下载失败 | 比对 MD5；查 `themeLog` 与 VDC 主题版本 |
| `Q2025042702921` | 升级包下载完不生效 | `adesk-update` 未执行或替换后未重启 | 查 `adesk-update.log`；确认重启 |

#### 3.16.4 排障指南

1. 主题 + 壁纸 → `themeLog` + TCCM_THEMEINFO 的 MD5。
2. 升级 → `adesk-update.log`。
3. 电源 → `ps | grep adesk-client` + `conf.xml` 里的 resid。
4. **UPM 的挂载与还原、SSO 的最终结果、同步 IP、客户机内的 agent 版本** 这四件事**不要在本端日志里找答案**：本端能证明的只有 `--ssotoken` 有没有传、镜像换没换。

---

### 3.17 本端不支持 / 不适用的业务

> 口径：以 `vdi-kbs-business-flows.md` §0「62 项业务索引」的**支持端**列为准（2026-10 更新后）。**`➖` = 本端不支持；`—` = 虚拟机侧/VDC 侧业务，不属于任何终端。**

| # | 业务 | 本端判定 | 依据 / 说明 |
|---|---|---|---|
| 8–14 | sbc1 业务（会话分发/连接/重连/输入/显示/水印/放音/录音） | ➖ | **索引 #8–14 全系不含 debian**。本端无 RDP/SRAP 会话栈，`SPICE_DISPLAY_CAP_SRAP_OPT` 只是 SPICE 通道优化位，不是 sbc1 协议栈 |
| 24 | SGAX 3D | ➖ | 索引 #24 不含 debian；**本端支持的是 #25 SGAX2**（§3.8），两者务必分开 |
| 26 | 虚拟打印 | ➖ | 索引 #26 仅 **windows/linux** |
| 27 | 视频重定向 MMR | ➖ | 索引 #27 仅 **android4/android8**；本端支持的是 #28 H5MMR（§3.10） |
| 48 | 客户机认证 | ➖ | 索引 #48 仅 **android4/android8** |
| 21 | 剪贴板映射 | ➖ | 索引 #21 仅 **windows/mac/linux** |
| 35 | 磁盘映射 | ➖ | 索引 #35 仅 **windows** |
| 36–44 | sbc2 全系列 | ➖ | 索引 #36–44 仅 **windows/mac/linux** |
| 46 | 浏览器联动 | ➖ | 索引 #46 仅 PC 三端 |
| 47 | aTrust 联动登录 | ➖ | 索引 #47 仅 PC 三端；整机镜像不集成 aTrust |
| 50 | 虚拟桌面 UPM | — | 虚拟机侧业务 |
| 53 | 虚拟机同步 IP | — | 虚拟机侧业务 |
| 54 | agent 升级 | — | 虚拟机侧业务 |
| 59–62 | VDC 控制台登录 / 查虚拟机状态 / 通知开机 / 同步模板 | — | VDC 自身业务 |
| S1 | 串口 / 并口映射 | ➖ | 本端无此能力 |

> **三项最易搞错、且本次已按索引纠正的**：
> 1. **#28 H5MMR 是本端能力**：网页视频走本端重定向，不依赖虚拟机侧解码（§3.10）。
> 2. **#33 手写屏是本端能力**，且**索引 #33 仅 debian**，走 DisplayLink 专用通路，不是普通 USB 映射（§3.12）。
> 3. **#45 双网切换本端支持**（索引 #45 含 debian）。早前"本端不做双网口切换"的写法**已作废**（§3.15）。
> 4. **#24 SGAX 与 #25 SGAX2 不要混**：本端只有 **#25 SGAX2**（索引 #25 含 debian），#24 不含 debian。
> 5. **#27 MMR 与 #28 H5MMR 不要混**：本端只有 **#28 H5MMR**，#27 MMR 仅 android4/android8。

---

## 四、本端专有坑

> 全部按 debian 自身的日志与代码给出判断，不依赖任何其它端的实现。

| 坑 | debian 的表现 | 判读与排障动作 |
|---|---|---|
| **进程模型** | 三语言栈：`adesk-agent`(C) + `adesk-ec`(JS) + `adesk-spicec`(C++) | 按"问题在哪个进程"选日志文件 |
| **长连接持有者** | `adesk-agent`（systemd，`Restart=always`） | **agent 一挂 = 全终端失联** |
| **日志形态** | syslog 混进程 + spicec 独立文件 | `system.log` 靠 `进程名[pid]` 区分 |
| **JS 层日志** | 全是 `[nodemain.js:69] [sendCMD]`，无 URL/状态码 | **认证/资源问题在 syslog 里查不出来** |
| **会话进程** | 只有 `adesk-spicec`，`--rctype` 区分所有类型 | **不找 sbc1 专属进程** |
| **进程拉起方式** | JS `exec(cmd)`，`killSignal:'SIGCHLD'` | spicec 退出**不归 ec 管** |
| **主机不可达判据** | `nerr 113`（vs `111` 拒绝） | **113 = 路由不可达；111 = 端口拒绝** |
| **`sess_open` 失败** | `Restart=always` 反复重试 → 日志暴涨 | **条数 = 重启次数，不是一个故障** |
| **失败信号契约** | `{"signal":"send_error_message","error_code":"-1"}` | 这是本端"连不上"的**标准证据** |
| **peer 字段是十六进制** | `31302e31302e3139382e32353101bb` | 解出来是 `10.10.198.251` + 端口 `443`（`01bb`） |
| **离线极域** | **独立子进程 `adesk-redu`**（fork/exec） | `ps` 看不到就是**没进离线模式** |
| **课表切换** | 走通用 `TCCM_SPECIFIC_CMD` | **本端无 rcId 去重**，重复下发会重复执行 |
| **显示器热插拔** | udev → `config_monitor.sh` → **可能重启 spicec** | 换显示器后重启是**设计行为** |
| **主题/升级** | 独立日志 `themeLog` / `adesk-update.log` | 单独看文件，不在 `system.log` 里 |
| **`themeLog` 只记恢复** | 主题**应用**不记，只记**恢复** | 判断"主题是否生效"不能只看 `themeLog` |
| **升级进程名是 `adesk-update2`** | `adesk-update2(4474)` | 按 `adesk-update` 精确匹配会漏 |
| **升级后必须重启** | 装的是 `linux-image-5.15.30-amd64` | 换内核 → 主题/驱动类生效要重启 |
| **`exit with 4` 是正常退出** | 升级器退出码 4 | **不是失败** |
| **`evdi.ko-deb9`** | 文件名带 `deb9` | **不要改成 `debian9`**，按原名查 |
| **极域/离线依赖** | libcurl | `curl_global_init failed` = **缺依赖** |

---

## 五、待确认项

| # | 待确认内容 | 已掌握 | 缺什么 |
|---|---|---|---|
| 1 | 多线路择优在本端由谁做 | `sess_open_ex` 只连单一 addr | 未见 agent 里的多线路探测代码；推测由 `adesk-ec`（`nodehttps.js`）或 VDC 下发，未逐行核实 |
| 2 | 认证结果解析细节 | JS 层 `login.js`；样板无 XML 打印 | 未读 `login.js` 的 `Result/CurAuth/NextAuth` 分支 |
| 3 | `adesk-ec` 的 debug 开关 | `spicec_debug.sh` 只管 spicec | 未见 ec 的日志级别配置项 |
| 4 | sbc1/sbc2 的 `--rctype` 具体取值 | 注释"新增资源类型，识别 pc 工作站" | 未查到 rctype 枚举定义 |
| 5 | SGAX / 打印 / MMR 的样本日志 | 代码路径已确认 | 样板无对应会话，无法给出真实日志行 |
| 6 | `TCCM_USB_MAP_EVENT` 的字段格式 | 上报点 `sess.c:4037` | 样板无活跃 USB 会话 |
| 7 | `adesk-redu` 的在线/离线边界 | 离线是子进程；在线在 spicec 的 `redu/` | 两者是否共用同一份 RTP 解码库未确认 |
| 8 | 硬件标识 `finfo` 的来源 | `make_fix_info`（`sess.c:1124`） | 未逐字段确认 MAC/serial 的取舍 |

---