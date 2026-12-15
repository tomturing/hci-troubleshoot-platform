# §1.1 client-line — Windows 客户端（`windows`）端知识

## 一、本端实现流程

`SangforCSClient` 读取多线路列表后，`MLines` 的 `TCPLineDetectedMain` 线程按`g_dwTcpDetectIntervalMillSec` 间隔循环，对全部候选 `ip:port` 建非阻塞 socket，用 `select` 写集合一次性判断可写，`GetAvailableLine` 返回首个可写线路并写 `g_ulCurrentTCPLineIP`/`g_ulCurrentPort`。`IsTimeQueryThreadExit` 判 TimeQuery 存活决定是否继续探测。

```
windows::SangforCSClient 读多线路列表（config_servlet 下发 g_ulLineIP[]/g_ulPort[]）
  -> MLines::TCPLineDetectedMain 并行探测（非阻塞 socket + FD_SET 写集合）
  -> MLines::GetAvailableLine 用 select 判可写（超时 g_dwDiscConnSec）
  -> 选中首个可写线路，写 g_ulCurrentTCPLineIP/g_ulCurrentPort
  -> IsTimeQueryThreadExit 判 TimeQuery 存活
  -> vdc::mod_twf_cluster 接受接入
```

**本端调用链**：

```
windows::SangforCSClient 取多线路列表 -> windows::SangforCore/MLines TCPLineDetectedMain 并行探测
   windows::SangforCore/MLines GetAvailableLine select 判可写 -> windows::SangforCSClient 使用选中线路
```

**报文流向与关键步骤**：

- 本端实现要点：windows 的选路是纯 TCP 直连探测，不下载任何页面。`TCPLineDetectedMain` 线程按固定间隔循环，每轮把所有候选线路的 `ip:port` 各建一个非阻塞 socket，用 `select` 的写集合一次性判断哪些线路 `connect` 成功，返回第一个可写线路（`MLines.cpp`、`679-790`）。
- windows::SangforCSClient 读取 ▶ vdc::config_servlet 下发的多线路列表（`g_ulLineIP[]` / `g_ulPort[]`）
- windows::SangforCore/MLines TCPLineDetectedMain 循环探测（间隔 g_dwTcpDetectIntervalMillSec）
- ├─ 对每条线路建非阻塞 socket，FD_SET 写集合
- windows::SangforCore/MLines GetAvailableLine 用 select 判可写（超时 g_dwDiscConnSec）
- ├─ 超时 → 记录 "Try to connect %u address, But all of them are timeout"
- windows::SangforCore/MLines 选中首个可写线路，写 g_ulCurrentTCPLineIP / g_ulCurrentPort
- windows::SangforCore/MLines IsTimeQueryThreadExit 判断 TimeQuery 存活，决定是否继续探测
- ▶ vdc::mod_twf_cluster 接受该线路的接入连接
- 关键判定：`GetAvailableLine` 开头先 `OpenMutex(SVPN_SSLUSR_LOGIN)`，拿不到登录互斥体就直接返回 0——即本线程只在"已登录"后才有意义（`MLines.cpp`）。因此登录前的连通性判断发生在别处（预认证阶段），不要把"选路线程没跑"当成故障。
- 本端特征：选路走多路并行探测 + `select` 写集合，日志前缀固定为 `[CSCM] [MLines]`。这是本端选路日志唯一的入口，按 `MLines` 过滤即可看到全部候选线路的探测过程。


## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `SangforCSClient` | wins/x86/SangforCSClient | csclient.log | 选路（MLines）与连接 |
| `TimeQuery` | wins/x86/SangforCore | csclient.log | 存活影响选路线程是否继续（§1.5） |

## 补充：关键实现点（文件 / 函数锚点）

以下取自本端源码，用于确认代码是否真的走到该分支；命中任一锚点即说明执行过对应逻辑。

- 本端实现要点：windows 的选路是纯 TCP 直连探测，不下载任何页面。`TCPLineDetectedMain` 线程按固定间隔循环，每轮把所有候选线路的 `ip:port` 各建一个非阻塞 socket，用 `select` 的写集合一次性判断哪些线路 `connect` 成功，返回第一个可写线路（`MLines.cpp`、`679-790`）。
- 关键判定：`GetAvailableLine` 开头先 `OpenMutex(SVPN_SSLUSR_LOGIN)`，拿不到登录互斥体就直接返回 0——即本线程只在"已登录"后才有意义（`MLines.cpp`）。因此登录前的连通性判断发生在别处（预认证阶段），不要把"选路线程没跑"当成故障。
## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| csclient.log | [CSCM] [MLines] [Info] TCPLineDetectedMain Works | 探测线程已启动 |
| csclient.log | [GetAvailableLine] [Info] Current Lines = %u | 本轮实际建成的 socket 数 |
| csclient.log | MLines Try to use Port=%u to connect %s:%u | 正在尝试某条线路（本地端口/目标 IP/端口） |
| csclient.log | [GetAvailableLine] [Error] Try to connect %u address, But all of them are timeout | 全部线路超时，选路失败 |

### 真实日志行与检索关键字

| 日志文件 | 关键字 | 含义 / 注意 |
|---|---|---|
| `csclient.log` | `[CSCM] [MLines] [Info] TCPLineDetectedMain Works` | 探测线程已启动 |
| `csclient.log` | `[CSCM] [MLines] [GetAvailableLine] [Info] Current Lines = %u` | 本轮实际建成的 socket 数 |
| `csclient.log` | `MLines Try to use Port=%u to connect %s:%u` | 正在尝试某条线路（含本地端口、目标 IP、目标端口） |
| `csclient.log` | `[GetAvailableLine] [Error] Try to connect %u address, But all of them are timeout` | **全部线路超时**，选路失败 |


## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| all of them are timeout | 全部线路探测超时 | 逐线路 telnet/Test-NetConnection 验 TCP，放通网络 |
| Try to use Port= 之后无后续 | 选中不可用线路 | 核对线路列表与映射端口 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026082000961 | windows 客户端访问独享桌面（windows 虚拟机）时，切换到其他软件再切回 VDI 客户端，客户端闪退。 | windows 客户端（SfSpiceSession）在切换应用后切回 VDI 客户端时闪退。根因主线：**焦点切换经 DVC 焦点→剪贴板通道驱动客户端剪贴板模块（librvlclip.dll），其 focus-in/out 路径在焦点高频切换（含 13:41:59 一秒 16 次翻转）与剪贴板数据对象创建/释放循环并发时，存在无锁共享结构改写的跨线程数据竞争/内存释放边界缺陷，导致客户端进程崩溃**。该根因与 KBS 历史高频命中根 | 补抓客户端崩溃 Minidump（P0，一锤定音）**：复现"切换软件再切回"场景，在 windows 客户端开启崩溃 dump（SfSpiceSession/SangforCSClient 挂接调试器或收集 WER Minidump + csclient.log + Application.evtx 1000/1026），确认崩溃栈是否落在 librvlclip（rvlcliphandle.cp；核对修补状态**：与研发核对当前客户端 |
| 2026082000961 | RVLSession.exe 资源会话进程经常崩溃退出，需要分析 RVLSession.exe 退出前自动生成的 dmp 文件，分析进程崩溃退出原因 | RVLSession.exe 的 USB 重定向数据线程在 Winsock send（TcpSock::send）出口处，被终端上预装的第三方 OCular Agent（TEC Solutions）Winsock 钩子（winncap332.dll/winncap3、dtsframe32.dll/winsockh）拦截接管，该钩子内部发生 NULL 解引用（`mov eax,[esi+18h]` esi=0）或经损坏函数指针间接调用（跳 | 1：根因（第三方钩子缺陷）；2：根因（钩子拦截面）；3：缓解（VDI 侧）；4：情报收集；5：加固（VDI 静态缺陷）；日志锚点：`mov eax,[esi+18h]`、`0xC0000005`、`VID_30C9`；可靠度 85% |
| Q2025052711348 | Windows 虚拟机内夸克浏览器不定时闪退（用户反馈"浏览器自动闪退"；Windows 事件日志表面未发现异常——实际经二进制解析确认存在 WER 崩溃/挂起记录） | 分层表述。因存在未闭环的高严重度冲突（H1 vs H2）且缺崩溃 dump，单一主因暂不能裁定，呈现为"可确定部分 + 两候选根因"。 - **直接原因**：quark.exe 进程在内存紧张与第三方安全引擎挂钩的环境下被 Windows 挂起（AppHangB1）或崩溃（APPCRASH，异常码 0xE0000008，故障模块 KERNELBASE.dll）。 - **根本原因**（两候选，均指向虚拟机内环境，非 VDI 平台）： - | 1：定界主因（候选 A/B）；2：候选 A 内存压力；3：候选 B 第三方安全软件；4：候选 A/B 叠加；5：长期监控；6：流程改进；日志锚点：`0xE0000008`、`STATUS_INVALID_HANDLE`、`WIN10LY0111`；可靠度 55% |
| Q2026091300030 | 从思杰迁移虚拟机到深信服桌面云后，虚拟机不定时重启进入 Windows 恢复环境（WinRE）入口；最近一次 2026-09-13 09:50 左右 | 系统盘启动文件（BCD/BOOTMGR）被重复强制断电损伤，导致引导失败、自动进入 Windows 恢复环境（WinRE）。 - **根本原因**：虚拟机自迁移日（09-12）起被 **17 次非蓝屏、非正常关机的强制复位**（Kernel-Power 事件 ID 41，BugcheckCode 全部 = 0，即非 Windows 蓝屏 bugcheck、非正常关机）；复位命令源头**不在虚拟机内 agent 主动关机代码**（已代码级 | 1：直接原因（启动文件损伤）；2：根本原因（反复硬复位源头，最关键）；3：根本原因（第三方残留驱动候选）；4：根本原因（思杰残留候选方向）；5：并发因素（Windows 更新）；6：未定项（崩溃模块定位）；日志锚点：`BOOTMGR`、`CTXWIN10`；可靠度 37% |
| Q2026092401079 | windows 客户端（sdxc 统一客户端 5.9.8.1500）"接入虚拟机闪退"，实际为接入前的登录/主题同步阶段反复闪退 | sdxc_client 主进程在主题/快捷方式同步流程 `SyncClientIcon`（Windows Shell COM 创建快捷方式 .lnk）中确定性崩溃闪退，每次登录 VDC 成功后稳定复现。 - **根本原因**（待 dump 钉死指令级）：sdxc_service worker 线程上 COM(ShellLink)+进程级单例（SdxcShortcutPlatformImpl::Instance()）操作**无 COM 模 | 1：根因A/B（主缺口）；2：根因A（现场规避验证）；3：根因B（代码侧，与本次根因一致优先采用，源历史 2025091900016 出包修复模式）；4：根因B（P0 分支收敛）；5：根因A（缓解）；日志锚点：`RPC_E_CHANGED_MODE`、`DESKTOP`、`FTD76LU`；可靠度 80% |
| Q2026092801330 | VDI5.9.6R1 Windows 客户端接入 3DSBC 远程应用（SOLIDWORKS Premium 2022 SP5.0，资源 SW2022-02），用户"隐藏某个东西时，出现个圆圈转一下，直接就闪退"——远程 3D 应用窗口直接消失。 | 2026-09-28 16:26:45，远端 SOLIDWORKS 进程（PID 5292，SLDWORKS.exe）退出，SBCSession 客户端收到 `OnServerProcessExit:5292` 后按"按进程清窗"逻辑执行 `ClearWindowByProcess` → `DestroyWin(id 50602/b158c)` → `Disconnect taskbar` → `close conn(id:76) ma | 1：根因（远端 SOLIDWORKS 进程退出）；2：根因分支（应用自身异常）※来源 Q2025052313968；3：根因分支（应用自身异常）※来源 Q2025052313968；4：根因分支（可选用）；5：兜底（H2/H3）※来源 Q2026091055555；日志锚点：`OnServerProcessExit:5292`、`DestroyWin(id 50602/b158c)`、`Disconnect taskbar`、`clos |
| Q2026100700086 | VD 客户端（sdxc_client）打开后崩溃闪退 | sdxc_client 在主题/快捷方式同步的 COM/IPC 路径（`SdxcShortcutPlatformImpl::CreateShortcutAtomic` → `CSdxcGlobalShared::Send(MSG_COPY_FILE)` → `IPersistFile::Save`）抛出未处理访问违例 0xC0000005，由进程内 `WriteProcessDump:839` 兜底落 dump 后终止进程。 - **根 | 1：根因（空指针/IPO·COM 缺陷候选）；2：根因（初始化时序）；3：根因（COM/写权限）；4：根因（临时规避，保可用）；5：已排除（H2）；日志锚点：`SdxcShortcutPlatformImpl::CreateShortcutAtomic`、`CSdxcGlobalShared::Send(MSG_COPY_FILE)`、`IPersistFile::Save`、`0xC0000005`；可靠度 80% |
| Q2026100800399 | win7 虚拟机（新部署）会自动"内部重启"，即 guest 系统内部发生内核崩溃后自动重启（非 VMP 层重启）。已从 guest 取 Windows 内存转储 MEMORY.DMP，需确认重启原因。 | win7 guest 内核因某内核驱动栈缓冲区溢出（/GS 安全 cookie 校验失败）触发 **KeBugCheck(0xF7, DRIVER_OVERRAN_STACK_BUFFER)**，系统按默认"自动重新启动"策略在开机约 43 秒后自动重启（崩溃时刻 2026-10-08 19:04:48）。 - **根本原因**：新部署 win7 虚拟机开机早期（前 43s）加载/执行的某内核驱动对栈上 /GS 保护的局部缓冲区越界写入 | 1：根因（驱动名缺失，最高优先）；2：根因（第三方安全/加密驱动，高倾向）；3：根因（VDI 显示链路，低倾向）；4：根因（驱动名未还原时代沟）；5：根因（预防复发）；日志锚点：`DRIVER_OVERRAN_STACK_BUFFER`、`0xfffff880`；可靠度 60% |
| Q2026101401621 | 单个客户端接入资源时提示超时；**3D 虚拟机**；一键修复无效；**重启虚拟机后恢复正常**（用户口述时间点约 17 点） | 分层表述，禁止把"某 API 返回错误码 X"本身作为根因——必须回答"什么条件导致它返回 X"。 - **直接原因**：虚拟机侧 3D 桌面采集进程 VDDisplay 于 2026-10-14 17:00 异常退出，使 RVLAgent 的 vio_serial 显示通道对端消失（`read_completion error 64`）→ RVLAgent 主线程停止 → `post session disconnect messag | 1：根本原因（H6 代码缺陷）；2：根本原因（H6 缺陷 #3）；3：根因关联（H6 缺陷 #3）；4：VDDisplay 死亡内因（未确证）；5：VDDisplay 死亡时点（已闭环，保留复核）；6：~~H4 NVIDIA 授权~~（已证伪）；日志锚点：`read_completion error 64`、`post session disconnect message`、`CDeliveryService::restart_agen |
| Q2026101601036 | VDI 客户端运行时报错"初始化失败，service模块加载失败，请联系管理员"，Windows 无法启动 sangforspvdi 服务（错误 2：系统找不到指定的文件）。重装后 sdxc 客户端首次启动再度出现"service模块加载异常"，随后 14:25 客户端成功连接 VDC。 | 客户端服务模块加载失败——Windows 服务控制管理器(SCM)按注册表 ImagePath 启动 `SangforSPVDI`（旧版提权服务）时找不到可执行文件/依赖（**错误 2 = ERROR_FILE_NOT_FOUND，即"系统找不到指定的文件"**），组件文件在升级/重装过渡期缺失；重装后的 sdxc 客户端首次启动时 `libServiceMgr::InitInterface()` 加载 `sdxc_service.dl | 1：直接/根本原因（文件缺失+安全软件拦截）；2：根本原因（升级/重装过渡残留、配置缺失）；3：直接原因（服务自启被干扰）；4：预防复发（文件被改/删除）；日志锚点：`ERROR_FILE_NOT_FOUND`、`libServiceMgr::InitInterface()`、`sdxc_service.dll`、`UpdateControls.cpp`；可靠度 StandardAnalyzer **4 |

## 六、排障步骤（本端）

> **操作流程是跟着「具体问题」走的，不是跟着业务走的。** 同一业务下不同问题，步骤完全不同。
> 因此本章组织方式是：**先定位到具体问题（候选根因），再执行该问题专有的操作流程**——
> 每条候选根因都带自己的分步操作（命令 + 预期），不同候选不共用流程。
> 依据：`SKILL-conventions.md §0.2`；候选与其专有流程见本 SKILL 的 `*-cause-catalog.md`。

### 6.1 前置确认（先做，30 秒内能完成）

- 确认终端类型为 `windows`（Windows 客户端）；确认已满足本业务的适用前提（版本/授权/硬件能力，
  见 `SKILL.md`「不适用」与「限制」）。
- 若前提不满足（如功能未授权、机型不支持），**直接判定为不支持**，回 `vdi/KB/routing/problem-skill-map.md` 重新路由，
  不要在不适用的环境上继续排查。

### 6.2 定位问题 → 分派到对应候选的操作流程

**不要跳过定位直接动手**。按下面三步把现象收敛到一条候选根因，再执行该候选专有的操作流程：

1. **看现象特征**：把用户描述与本端「一、本端实现流程」的阶段对号（例如卡在连接？卡在解码？画面糊？）。
2. **取日志锚点**：用本端「三、关键日志」里的关键字在日志中检索，命中哪条规则就是哪条候选
   （用 support_search / support_read 回读原文核对；不执行本地脚本）。
3. **执行该候选的操作流程**：打开 `references/client-line-cause-catalog.md`，找到对应候选编号，按其中
   **「操作流程（本候选专有，按序执行）」** 表逐条执行—那里的命令、预期、失败分支是本问题专属的。

> **本端通用前置步骤**（任何候选都先做这几项，做完再进候选专有流程）：

1. 先区分“全部超时”与“选中不可用线路”：搜 `all of them are timeout`。
2. 按 `MLines` 过滤即全部候选线路探测过程；`Current Lines = N` 看本轮建成 socket 数。
3. 全部超时逐线路 `telnet`/`Test-NetConnection` 验 TCP。
4. “网页能登、客户端不能”是映射端口被占用的典型特征（Q2024061900909）。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 本业务不直接涉及画质/帧率/协议/带宽调优；若现象与这些相关，见 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`csclient.log`。 优先取故障时间点前后 10 分钟的完整日志。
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

- 选路线程需“已登录”才工作（`OpenMutex(SVPN_SSLUSR_LOGIN)`），未登录看不到 `TCPLineDetectedMain Works` **属正常，不是故障**。
- **不要用 ping 判选路**：本端无 ICMP 探测。


