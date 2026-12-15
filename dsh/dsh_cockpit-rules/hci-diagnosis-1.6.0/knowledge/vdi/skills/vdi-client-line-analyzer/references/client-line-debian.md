# §1.1 client-line — Debian 瘦终端（`debian`）端知识

## 一、本端实现流程

选路不在登录界面，而在 `adesk-agent` 的 `sess_open_ex`。函数链：`sess_open_ex` → `tcp_connect_ex` → `stls_ctx_init`（**伪 TLS，不是 OpenSSL**）→ `sess_send_hello_req`（TCCM_HELLO）→ `sess_recv_hello_rep` → 置 `STATE_HELLO` → `save_ip`。**只连配置里一个 `addr`，没有多线路择优**（择优由 `adesk-ec` HTTP 侧或 VDC 下发完成）。

```
debian::adesk-agent（systemd Restart=always）
  -> sess_open_ex → tcp_connect_ex（失败 connect_timeout / getsockopt nerr）
  -> stls_ctx_init（伪 TLS，stls.c）
  -> sess_send_hello_req（TCCM_HELLO + capability）
  -> sess_recv_hello_rep（校验 status/firstboot/capability）
  -> save_ip（失败写 ''，置 vdc_ip_valid false）
  -> 失败经 info_send 报 adesk-ec 弹窗
```

**本端调用链**：

```
debian::adesk-agent sess_open_ex → ▶ vdc::schannel `:443` → stls 伪 TLS → TCCM_HELLO → ▶ vdc::tcmgrd HelloReply
```

**报文流向与关键步骤**：

- debian 的选路不在登录界面里，而在 `adesk-agent` 的会话打开函数（`sess_open` / `sess_open_ex`）里——排障时去 `system.log` 找 `adesk-agent[pid]`，不要去翻界面日志。
- debian::adesk-agent（systemd 启动，Restart=always）
- → ▶ vdc::schannel（`:443` 安全通道）地址来自配置（`s_vdcconf.vdcip` / UDM 下发）
- → debian::adesk-agent sess_open_ex(addr, port, pwd, save_ip)      （sess.c）
- ├─ tcp_connect_ex(addr, port, ip_resolved)                  （sess.c）
- │     └─ 失败 → connect_timeout / getsockopt nerr           （util.c）
- ├─ stls_ctx_init(fd)   ← 伪 TLS（stls.c，不是 OpenSSL）
- ├─ sess_send_hello_req(pwd)  TCCM_HELLO + capability         （sess.c）
- ├─ sess_recv_hello_rep()     校验 status/firstboot/capability（sess.c）
- └─ 成功 → s_sctx.state |= STATE_HELLO → save_ip(ip_resolved)
- → 失败时 info_send 发 {"signal":"send_error_message","error_key":"sess_open_error"}  （info.c）
- `sess_open_ex` 只连配置里的那一个 `addr`，没有多线路择优（择优由 `adesk-ec` 的 HTTP 侧或 VDC 下发完成）。


## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `adesk-agent` | debians/adesk-agent | system.log | sess_open 建连（伪 TLS） |
| `adesk-ec` | debians/EasyConnect_x86/adesk-ec | （nodemain.js 日志） | 接收 send_error_message 弹窗 |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| system.log | sess_open failed, addr <IP>, httpsport 443, ret -1 | 一次建连失败 |
| system.log | getsockopt ok, but socket error, nerr 113 | EHOSTUNREACH 主机不可达（网络问题） |
| system.log | socket failed: Interrupted system call | EINTR，超时/信号打断，非真错误 |
| system.log | "signal": "send_error_message", "error_key": "sess_open_error" | 上报并弹窗“连不上” |

### 样例日志（原样，含时间戳与 pid:tid）

```
4月 11 21:14:11 adesk adesk-agent[598]: work:agent.c: sess_open failed, addr 10.15.198.251, httpsport 443, ret -1, set vdc_ip_valid false
4月 11 21:14:11 adesk adesk-agent[598]: connect_timeout:util.c: connect is in progress
4月 11 21:14:14 adesk adesk-agent[598]: connect_timeout:util.c: getsockopt ok, but socket error, nerr 113
4月 11 21:14:14 adesk adesk-agent[598]: sess_open_ex:sess.c: socket failed: Interrupted system call
4月 11 21:14:14 adesk adesk-agent[598]: info_send:info.c: send signal: {"signal": "send_error_message", "params": {"error_key": "sess_open_error", "error_code": "-1"}}
4月 11 21:14:14 adesk adesk-ec[2000]: <log> [nodemain.js] [sendCMD] adesk-ec socket recive singal, {"signal":"send_error_message","params":{"error_key":"sess_open_error","error_code":"-1"}}
```


## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| nerr 113 | EHOSTUNREACH，SYN 无回应，网络可达性问题 | 核对网关/VLAN；`ping` + `nc -vz <vdc> 443` |
| nerr 111 | ECONNREFUSED，VDC 端口没起 | 确认 VDC 服务端口监听 |
| Interrupted system call | EINTR，非真错误 | 忽略，继续看其他锚点 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026092000258-14 | 资源界面卡住后，闪退（Debian 瘦终端打开 Linux 虚拟机 SPICE 资源后，资源界面先卡住、后闪退） | 资源界面进程 adesk-ec（NW.js/nw）在内存耗尽环境下分配失败 → Node 事件循环冻结 → 被 adesk-monitor 15s 看门狗判超时强杀（14:57:17 `killall nw`，SIGTERM 对阻塞进程实际失效），后由内核 OOM-killer（15:01:37）完成最终击杀 → 资源界面"卡住后闪退"。（时序呈现：14:56-14:58 卡住冻结 → 约 4 分钟后 15:01 OOM 彻底清理，用户 | 1：根本原因（终端内存被系统进程侵占）；2：直接原因（monitor 15s 看门狗一刀切强杀）；3：直接原因（nw 恒为 OOM 首选击杀）；4：触发条件（SPICE 会话未建连致 spicec 持续重连占驻）；5：根本前提（反复 OOM）；日志锚点：`killall nw`、`SIGTERM`；可靠度 80% |
| Q2026100901584 | 日志中提示 BadDrawable 异常后，资源闪退 | 渲染线程对已被 `XDestroyWindow`/`XFreeGC` 的 `_image_win` 及其 GC 提交绘制请求，X 服务器返回 BadDrawable，`x_error_handler` 不区分错误码，直接通知 adesk-ec 杀掉并重启 spicec（即用户看到的"闪退"）。 - **根本原因**：渲染线程与主线程对 `_image_win`/`gc`/`_composit_area` 的"使用—销毁"缺乏公共互斥—— | 1：直接原因（BadDrawable 被放大为闪退）；2：根本原因（渲染路径无锁）；3：根本原因（X 调用非串行化）；4：根本原因（画布生命周期）；5：并列路径（AutoXErrorHandler abort）；6：触发条件（热插拔时序）；日志锚点：`XFreeGC`、`_image_win`、`x_error_handler`、`_composit_area`；可靠度 55% |
| Q2026101500574-II | Debian 瘦终端（Phytium E2000，麒麟 KylinOS）打开 Windows 虚拟机资源后闪退回资源列表，无错误提示；日志提示加载 so 失败（`libevent_core-2.1.so.7`）。用户怀疑与上一次 ROM 升级异常有关。 | `adesk-spicec` 动态链接失败——`libevent_core-2.1.so.7` 无法解析（soname 链接/`ld.so.cache` 未登记），进程在 `main` 之前即退出，退出码 127，SPICE 会话从未建立。 - **根本原因**：2026-09-08 的跨版本 ROM 升级（5.9.1.3000 → 5.9.6.888）中，`apt-get dist-upgrade` 的 dpkg 事务被 TERM 中 | 1：根本原因（假设 2、3 现场修复）；2：根本原因（兜底）；3：直接原因（若仅缺单库）；4：根本原因（研发侧防再发）；日志锚点：`adesk-spicec`、`libevent_core-2.1.so.7`、`ld.so.cache`、`main`；可靠度 85% |
| Q2026101901420 | 盒子接入虚拟桌面后音频无法配置、播放无声（故障时段 adesk-spicec 播放与录音通道创建失败） | pulseaudio.service 在 10:30:28 至 10:52:04 期间未作为 systemd 托管单元运行，桌面音频客户端（spicec/adesk-ec）找不到本地音频服务端，播放/录音通道创建失败。 - **根本原因**：无显示器开机后，`config_monitor.sh` 的"首次插入显示器→重启 pulseaudio.service"修复分支从未触发；同时 X 会话拥有的 pulseaudio 实例先启动并占用 | 1：根因（主修复）；2：根因（纵深防御）；3：根因载体（单元健壮性）；4：直接原因（同症状可用性）；5：会话中稳定性（H2 残余）；6：旁路崩溃（1.2，独立于音频）；日志锚点：`config_monitor.sh`、`/run/user/0/pulse/pid`、`Start request repeated too quickly`、`first insert monitor`；可靠度 88% |
| Q2026102001269 | aDesk 盒子登录 Windows 虚拟机后突然卡顿、变成登录界面，不停地重启盒子才可能能登上；最近一次故障在 15:41 | adesk-spicec 的 usbredirhost.c 对 `host->config == NULL` 缺防御性判空，异步控制传输完成回调（第 3122 行）无条件调用 `usbredirhost_is_usb3_mass_storage`，在 config 描述符读取失败时触发第 863 行 `assert(host->config != NULL)` 断言失败，进程 SIGABRT（code 134） - **根本原因**：终 | 1：根因 2（触发源）；2：根因 2（触发源）；3：根因 2（触发源）；4：根因 1（代码缺陷）；5：根因 1（代码缺陷）；日志锚点：`host->config == NULL`、`usbredirhost_is_usb3_mass_storage`、`assert(host->config != NULL)`、`SIGABRT`；可靠度 95% |
| Q2026102200537 | Android4 瘦终端接入 Windows 10 虚拟机后，虚拟机没有适配显示器分辨率。终端侧本地输出与服务端协商均停留在 800×600，而显示器原生为 1920×1080。 | 两段式缺陷串联。** **第一段（触发条件，P1）**：现场采用"先开盒子、后接显示器"的接线顺序。盒子开机瞬间（10:34:52）HDMI 与 VGA 两个接口都还没检测到显示器（`connect 0`，内核 HPD 在上电 1~4 秒间抖动）。displayd 走 `main display no interface is connected` 兜底分支，因 `isHdmiBox` 判据在本双接口机型上失效而选中 **VGA 节点* | 1：P0；2：P0；3：P0；4：P1；5：P1；6：P1；日志锚点：`connect 0`、`main display no interface is connected`、`isHdmiBox`、`operateIfaceMode`；可靠度 84% |
| Q2026061001373 | 盒子使用很卡慢，替换后正常需要评估走返修 | 由于网络存在异常（丢包率高），导致盒子CPU处理瓶颈，出现VDC连接异常 | 客户网络质量差，督促客户解决网络质量： 交换机： 1，开广播抑制/ARP抑制/风暴控制 2，划分VLAN/VXLAN/端口隔离 vdc协议调优： 1，换用HEDC/SDT协议 历史案例 |

## 六、排障步骤（本端）

> **操作流程是跟着「具体问题」走的，不是跟着业务走的。** 同一业务下不同问题，步骤完全不同。
> 因此本章组织方式是：**先定位到具体问题（候选根因），再执行该问题专有的操作流程**——
> 每条候选根因都带自己的分步操作（命令 + 预期），不同候选不共用流程。
> 依据：`SKILL-conventions.md §0.2`；候选与其专有流程见本 SKILL 的 `*-cause-catalog.md`。

### 6.1 前置确认（先做，30 秒内能完成）

- 确认终端类型为 `debian`（Debian 瘦终端）；确认已满足本业务的适用前提（版本/授权/硬件能力，
  见 `SKILL.md`「不适用」与「限制」）。
- 若前提不满足（如功能未授权、机型不支持），**直接判定为不支持**，回 `vdi/KB/routing/problem-skill-map.md` 重新路由，
  不要在不适用的环境上继续排查。

### 6.2 定位问题 → 分派到对应候选的操作流程

**不要跳过定位直接动手**。按下面三步把现象收敛到一条候选根因，再执行该候选专有的操作流程：

1. **看现象特征**：把用户描述与本端「一、本端实现流程」的阶段对号（例如卡在连接？卡在解码？画面糊？）。
2. **取日志锚点**：用本端「三、关键日志」里的关键字在日志中检索，命中哪条规则就是哪条候选
   （用 support_search / support_read 回读原文核对；不执行本地脚本）。
3. **执行该候选的操作流程**：打开 `references/client-line-cause-catalog.md`，找到对应候选编号，按其中
   **「操作流程（本候选专有，按序执行）」** 表逐条执行——那里的命令、预期、失败分支是本问题专属的。

> **本端通用前置步骤**（任何候选都先做这几项，做完再进候选专有流程）：

1. **按序读**：`sess_open failed`（一次失败）→ `nerr`（113 网络 / 111 端口）→ `Interrupted system call`（非真错误）→ `send_error_message`（弹窗）。
2. 先看 `nerr`：113=网络不通，111=端口没开。
3. 看 `addr` 的 IP 是否正确（是否终端可达的那个）。
4. `Restart=always` 会让失败反复出现，**日志条数≈重启次数，别当多个故障**。
5. `curl -k https://<vdc>:443/por/login_auth.csp` 验证。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 本业务不直接涉及画质/帧率/协议/带宽调优；若现象与这些相关，见 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`system.log`。 优先取故障时间点前后 10 分钟的完整日志。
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

- **无多线路择优**（只连单一 addr）。
- `sess_open` 失败反复日志是重启次数，不是多个故障。
- `nerr 113` vs `111` 是网络/端口的关键分界。
- `{"signal":"send_error_message","error_code":"-1"}` 是“连不上”的标准证据。


