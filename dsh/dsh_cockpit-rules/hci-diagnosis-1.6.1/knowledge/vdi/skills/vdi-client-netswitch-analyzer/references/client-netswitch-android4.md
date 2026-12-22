# §1.6 / #45 client-netswitch — Android4 瘦终端（`android4`）端知识

## 一、本端实现流程

**TCAgent 侧**监听有线双网口状态变化（`eth0`/`eth1`，物理开关在内网/外网两个有线网口间切换）；网口切换 → `TCAgentSocket` 断开重建到 `vdc::schannel:443` → 重走 §1.1 选路与握手 → `vdc::tcmgrd` 重新 Hello → `TCAgentSystem` 恢复 TimeQuery；已建立会话由 `RdpSession` 按 §3.7 的 `processDisconnected` 处理（`Common.isNetworkConnected()` 短暂 false → 报 `NETWORK_OFFLINE` → 插回/切换完成后 reconnect）。本端**无 `ConnectivityManager` 注册代码证据**，切换事件如何驱动重新探测未逐行核实。

```
android4::TCAgent 监听有线双网口变化（eth0 / eth1）
  -> TCAgentSocket 断开重建 :443（schannel）
  -> 重走 §1.1 选路与握手
  -> tcmgrd 重新 HELLO
  -> TCAgentSystem 恢复 TimeQuery
  -> RdpSession.processDisconnected → NETWORK_OFFLINE → reconnect
```

**本端调用链**：

```
android4::TCAgent 网络监听 → android4::TCAgentSocket 重建 `:443` → ▶ vdc::schannel → ▶ vdc::tcmgrd 重新 HELLO → android4::RdpSession 重连会话
```

**报文流向与关键步骤**：

- A. 双网切换（#45）—— TCAgent 侧
- android4::TCAgent 监听有线双网口状态变化（eth0 / eth1，物理开关切换内外网）
- → 网络切换 → android4::TCAgentSocket 断开重建到 ▶ vdc::schannel:443
- → 重走 §3.1 的选路与握手
- → ▶ vdc::tcmgrd 重新 Hello → android4::TCAgentSystem 恢复 TimeQuery
- → 已建立的会话由 android4::RdpSession 按 §3.7 的 processDisconnected 处理
- → Common.isNetworkConnected() 短暂 false → 报 NETWORK_OFFLINE → 插回/切换完成后 reconnect
- B. 终端认证（#48）—— 认证方式顶替
- ▶ vdc::mod_twf 经 `por/conf.csp` 下发 TC 配置，置终端系统属性 `service.tc.auth_guest_flag = 1`（或 true）
- → android4::AuthActivity 构造时读该属性（AuthActivity.java）
- → 只要不是 0/false → mInitialAuth = Authentication.AUTH_GUEST（= 10）
- → mAuthWinType = AUTH_WIN_TYPE_GUEST → 显示终端认证窗口


## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `EasyConnect（含 TCAgent）` | android/packages/apps/EasyConnect | logcat-EasyConnect.txt | 网络监听、链路重建、会话重连 |
| `TCAgentSystem` | android/packages/apps/EasyConnect（同进程模块） | logcat-EasyConnect.txt | 恢复 TimeQuery |

## 补充：关键实现点（文件 / 函数锚点）

以下取自本端源码，用于确认代码是否真的走到该分支；命中任一锚点即说明执行过对应逻辑。

- > 链路：▶ vdc::mod_twf 置 `service.tc.auth_guest_flag` → android4::AuthActivity 强制 `AUTH_GUEST` → android4::GuestAuth `por/login_client.csp`（`GuestAuth.java`）→ ▶ vdc::auth_client_servlet 按硬件标识 + `auth_key` 放行 → 回 `TWFID`
- `PROP_KEY_GUEST_AUTH_FLAG = "service.tc.auth_guest_flag"`（`IGeneral.java`）；`AUTH_GUEST = 10`（`Authentication.java`）；`GuestAuth` 继承 `AUTH_GUEST`（`GuestAuth.java`）。
## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| logcat-EasyConnect.txt | NetDetector: linkProto: | 协议与链路模式（SRAP_LINK_MODE_DIRECT/PROXY） |
| logcat-EasyConnect.txt | NetDetector: mInitIp: | 会话目标 IP（切换后必须重新出现） |
| logcat-EasyConnect.txt | NetDetector: stop net detect | 探测结束 |
| logcat-EasyConnect.txt | NETWORK_OFFLINE / processDisconnected | 会话离线判定 |

### 样例日志（原样，含时间戳与 pid:tid）

```
03-29 07:54:31.410 ... Start proc com.sangfor.vpn.client.thinec ...
28xx-xx-xx ... [VERBO] HwSupportService: HwSupportService
04-22 13:20:20.620 [ 1285/ 1285] [ INFO] NetDetector: linkProto: 0 linkType: 0 linkMode: SRAP_LINK_MODE_DIRECT {<init>:-1}
04-22 13:20:20.630 [ 1285/20070] [ INFO] NetDetector: mInitIp: 192.168.34.54 {run:-1}
04-22 13:42:11.790 [ 1285/20070] [ INFO] NetDetector: stop net detect {run:-1}
```


## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| 切换后 `stop net detect` 之后没有新的 `mInitIp` | 切换后没重新探测 | 查网络变化事件是否触发（定制镜像可能不回调） |
| NETWORK_OFFLINE 后不重连 | 依赖网络恢复事件，事件未回调 | 等自动恢复失效后手动重进；根治需镜像侧补网络回调（33632） |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026101401562 | Android4 瘦终端（sn 7BU3360750）客户端掉线；TCAgent 反复重连 VDC 172.26.75.120:443 报 ENETUNREACH；虚拟桌面 TGS 会话断开并重连 | eth0 PHY 物理链路三次 Down/Up 翻转（16:29:48 / 16:33:45 Down），链路断时内核摘除该接口 IP 与默认路由，TCAgent `connect(172.26.75.120:443)` 在路由查找阶段被内核以 ENETUNREACH 拒绝（26 次，16:35:51~16:38:11），无法连接跨网段 VDC - **根本原因**：终端 eth0 物理链路（网线/水晶头/墙插/交换机对端口/终端网口） | 1：根因1/3（物理链路层）；2：根因3（上游侧）；3：根因2（双网兜底）；4：根因1（快速恢复）；5：时间线澄清；日志锚点：`connect(172.26.75.120:443)`、`request_suspend_state: wakeup`；可靠度 90% |

## 六、排障步骤（本端）

> **操作流程是跟着「具体问题」走的，不是跟着业务走的。** 同一业务下不同问题，步骤完全不同。
> 因此本章组织方式是：**先定位到具体问题（候选根因），再执行该问题专有的操作流程**——
> 每条候选根因都带自己的分步操作（命令 + 预期），不同候选不共用流程。
> 依据：`SKILL-conventions.md §0.2`；候选与其专有流程见本 SKILL 的 `*-cause-catalog.md`。

### 6.1 前置确认（先做，30 秒内能完成）

- 确认终端类型为 `android4`（Android4 瘦终端）；确认已满足本业务的适用前提（版本/授权/硬件能力，
  见 `SKILL.md`「不适用」与「限制」）。
- 若前提不满足（如功能未授权、机型不支持），**直接判定为不支持**，回 `vdi/KB/routing/problem-skill-map.md` 重新路由，
  不要在不适用的环境上继续排查。

### 6.2 定位问题 → 分派到对应候选的操作流程

**不要跳过定位直接动手**。按下面三步把现象收敛到一条候选根因，再执行该候选专有的操作流程：

1. **看现象特征**：把用户描述与本端「一、本端实现流程」的阶段对号（例如卡在连接？卡在解码？画面糊？）。
2. **取日志锚点**：用本端「三、关键日志」里的关键字在日志中检索，命中哪条规则就是哪条候选
   （用 support_search / support_read 回读原文核对；不执行本地脚本）。
3. **执行该候选的操作流程**：打开 `references/client-netswitch-cause-catalog.md`，找到对应候选编号，按其中
   **「操作流程（本候选专有，按序执行）」** 表逐条执行——那里的命令、预期、失败分支是本问题专属的。

> **本端通用前置步骤**（任何候选都先做这几项，做完再进候选专有流程）：

1. **判据只看 `NetDetector` 三行日志**（`linkProto` / `mInitIp` / `stop net detect`），本端没有第二种双网实现路径。
2. `stop net detect` 之后有没有新的 `mInitIp`？没有 = 网络事件没触发重新探测。
3. `linkMode` 是 DIRECT 还是 PROXY？代理模式下 `dealReConnectOptions` 把 timeout 置 0，超时判定不同。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 本业务不直接涉及画质/帧率/协议/带宽调优；若现象与这些相关，见 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`logcat-EasyConnect.txt`。 优先取故障时间点前后 10 分钟的完整日志。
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

- **双网切换是整机镜像带来的能力**，本端无 `ConnectivityManager` 注册代码证据。
- **本业务只覆盖有线双网口在内外网口间的切换**，不含有线⇄Wi‑Fi 的切换。
- `NETWORK_OFFLINE` 依赖网络恢复事件，定制镜像可能不回调。
- 只有 `NetDetector` 三行是可靠判据。

