# §1.1 client-line — Android4 瘦终端（`android4`）端知识

## 一、本端实现流程

选路发生在 **TCAgent 进程**，不在 `EasyConnect` 里。`LaunchProxy`→`LoadingActivity`→`TCAgentService`；`TCAgentSocket.connectToVdi` 判定是否选路（纯 IP 跳过，域名/多 IP 走 `LineHandler.handle`→`MultiLineHandler` 取 `/por/general.csp` 多线路 → `peekBestLine` 择优 → `selectLineSuccess` 回填）。TCAgent `persistent=true` 但**无 `BOOT_COMPLETED` 接收器**，靠 HOME 应用拉起。

```
android4::LaunchProxy → LoadingActivity
  -> 拉起 TCAgentService
  -> TCAgentSocket.connectToVdi 判是否选路（纯 IP 跳过）
  -> LineHandler → MultiLineHandler 取 /por/general.csp
  -> MultiLineHandler.peekBestLine 择优
  -> TCAgentSocket.selectLineSuccess 回填
  -> 建连 :443，TCProtocol.handShakeWithService（伪 TLS）
  -> TCAgentSystem 发 TCCM_HELLO → vdc::schannel → vdc::tcmgrd 回 HelloReply
```

**本端调用链**：

```
android4::TCAgent 选路 → ▶ vdc::mod_twf（`/por/general.csp`）→ android4::TCAgentSocket 建连 `:443` → ▶ vdc::schannel → ▶ vdc::tcmgrd（TCCM 握手）→ android4::TCProtocol 握手 → ▶ vdc::tcmgrd HelloReply
```

**报文流向与关键步骤**：

- 选路发生在 TCAgent 进程，不在 `EasyConnect` 里——这是本端最重要的流程特征：选路日志要去 `logcat-TCAgent.txt` 找，`EasyConnect` 侧看不到。
- android4::TCAgent 开机自启（persistent，系统常驻）
- → android4::LaunchProxy 显示 LoadingActivity
- → android4::LoadingActivity 拉起 TCAgentService
- → android4::TCAgentSocket.connectToVdi 判定是否需要选路
- ├─ 地址是纯 IP            → 跳过选路，直接连
- └─ 地址是域名/多 IP        → android4::LineHandler.handle（WebAgentHandler → MultiLineHandler）
- → ▶ vdc::mod_twf（Apache `mod_twf.so`）`/por/general.csp` 取多线路配置（HTTP/HTTPS 拉候选线路）
- → android4::MultiLineHandler.peekBestLine 择优
- → android4::TCAgentSocket.selectLineSuccess 回填最优地址
- → android4::TCAgentSocket 打开 Socket 到 ▶ vdc::schannel:443
- → android4::TCProtocol.handShakeWithService（伪 TLS：固定 ClientHello v3 + RC4 套件）


## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `TCAgent (com.sangfor.tcagent)` | android/packages/apps/TCAgent | logcat-TCAgent.txt | 选路与握手（persistent） |
| `EasyConnect (com.sangfor.vpn.client.thinec)` | android/packages/apps/EasyConnect | logcat-EasyConnect.txt | 认证与界面（§1.2） |

## 补充：关键实现点（文件 / 函数锚点）

以下取自本端源码，用于确认代码是否真的走到该分支；命中任一锚点即说明执行过对应逻辑。

- 纯 IP 跳过选路（`TCAgentSocket.java`）——样板日志里 VDC 地址是 `192.168.34.54` 这类纯 IP，所以根本不会走到 `LineHandler`，日志里看不到选路过程。
- 伪 TLS 不是 TLS：`TCProtocol.handShakeWithService`（`TCProtocol.java`）发的是固定字节的 ClientHello v3 加 RC4 套件头，密钥是 `MD5(A xor B)`（`TCProtocol.java`）。抓包看到 "TLS ClientHello" 后面跟着一堆非标准行为，是这个原因。
## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| logcat-TCAgent.txt | Start proc com.sangfor.tcagent | TCAgent 被拉起 |
| logcat-TCAgent.txt | cmp=com.sangfor.tcagent/.guide.LoadingActivity | 加载页 |
| logcat-TCAgent.txt | TcBaseService: TcBaseService | 基服务启动 |
| logcat-TCAgent.txt | cmp=com.sangfor.vpn.client.thinec/.ConnectActivity | 已拉起 EasyConnect（握手成功的间接证据） |

### 样例日志（原样，含时间戳与 pid:tid）

```
logcat-TCAgent.txt
03-29 07:54:31.390 [ 1011/ 1028] [ INFO] ActivityManager: Start proc com.sangfor.tcagent for added application com.sangfor.tcagent: pid=1263 ...
03-29 07:54:33.240 [ 1011/ 1307] [ INFO] ActivityManager: START u0 {flg=0x800000 cmp=com.sangfor.tcagent/.guide.LoadingActivity} from pid 1263
03-29 07:54:33.480 [ 1263/ 1263] [VERBO] TcBaseService: TcBaseService
03-29 07:54:35.170 [ 1011/ 1023] [ INFO] ActivityManager: START u0 {act=android.intent.action.MAIN cat=[android.intent.category.LAUNCHER] flg=0x14000000 cmp=com.sangfor.vpn.client.thinec/.ConnectActivity}
```


## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| Force finishing / lowmemorykiller | TCAgent 被杀（省电策略） | 加大 oom_adj、关闭休眠省电、确认 ps 有 tcagent（案例 33632） |
| 开机停在 Loading | TCAgent 未起来或未拉起 EC | 查 `Start proc` 与是否被杀；确认 HOME 应用在 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026061001373 | 盒子使用很卡慢，替换后正常需要评估走返修 | 由于网络存在异常（丢包率高），导致盒子CPU处理瓶颈，出现VDC连接异常 | 客户网络质量差，督促客户解决网络质量： 交换机： 1，开广播抑制/ARP抑制/风暴控制 2，划分VLAN/VXLAN/端口隔离 vdc协议调优： 1，换用HEDC/SDT协议 历史案例 |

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
3. **执行该候选的操作流程**：打开 `references/client-line-cause-catalog.md`，找到对应候选编号，按其中
   **「操作流程（本候选专有，按序执行）」** 表逐条执行——那里的命令、预期、失败分支是本问题专属的。

> **本端通用前置步骤**（任何候选都先做这几项，做完再进候选专有流程）：

1. `adb shell ps | grep tcagent` 确认进程在；不在看 `logcat-TCAgent.txt` 的 `Start proc` 与是否被 kill。
2. 在则看 `logcat-EasyConnect.txt` 有无 `Start proc ...thinec`，无则 `LAUNCHER_EC` 未置。
3. 有则转 §1.2（认证）。
4. 握手字节流不在 logcat，只能 `tcpdump 443`。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 本业务不直接涉及画质/帧率/协议/带宽调优；若现象与这些相关，见 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`logcat-TCAgent.txt`。 优先取故障时间点前后 10 分钟的完整日志。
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

- TCAgent 日志短≠没问题（埋点少）。
- 纯 IP 地址根本不走 `LineHandler`（看不到选路过程）。
- 伪 TLS 不是 TLS（抓包非标准属正常）。
- **别指望日志里看到“握手成功”**。
- 无 `BOOT_COMPLETED`，“开机没连上”先查 HOME 是否起来。


