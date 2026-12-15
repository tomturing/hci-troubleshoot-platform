# §2.1 client-rclist — Windows 客户端（`windows`）端知识

## 一、本端实现流程

登录成功后 `SangforCSClient` 请求 `/por/rclist.csp`，解析为资源条目，条目带 `szSvc`（`WORKSTATION`/`VIRTUALDESK`/`SHAREDESK`/`remoteapp`），决定后续走哪个会话进程。老版本借 **WinINet**，受 IE 设置影响。

```
windows::SangforCSClient 带 twfid 请求 /por/rclist.csp
  -> vdc::mod_twf_cluster 按权限返回
  -> 解析含 szSvc 的资源条目
  -> SangforCSClientDlg 渲染
```

**本端调用链**：

```
windows::SangforCSClient 请求 rclist -> vdc::mod_twf_cluster 返回资源列表
   windows::SangforCSClient 解析 szSvc -> windows::SangforCSClientDlg 渲染资源页
```

**报文流向与关键步骤**：

- 本端实现要点：登录成功后 `SangforCSClient` 请求 `/por/rclist.csp` 拿资源列表，解析成资源页条目。资源条目里带 `szSvc`（`WORKSTATION`/`VIRTUALDESK`/`SHAREDESK`/`remoteapp`），这个字段决定了后续走哪个会话进程（见 §3.8）。
- windows::SangforCSClient 带 twfid 请求 /por/rclist.csp
- ▶ vdc::mod_twf_cluster 按用户权限与策略返回资源列表
- windows::SangforCSClient 解析资源条目（含 szSvc 资源类型字段）
- windows::SangforCSClientDlg 渲染资源页


## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `SangforCSClient` | wins/x86/SangforCSClient | csclient.log | 资源请求、解析、渲染 |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| csclient.log | rclist / RcList / RCLIST | 资源列表请求与解析 |
| csclient.log | szSvc | 资源类型（决定后续会话进程） |

### 真实日志行与检索关键字

| 日志文件 | 关键字 | 含义 / 注意 |
|---|---|---|
| `csclient.log` | `rclist` / `RcList` / `RCLIST` | 资源列表请求与解析 |

### 代码命中的异常日志

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
| E | `[vECAgent][UDM]udm_rclist convert error : %s` | kw | `wins/x86/ECAgent/web_agent.cpp` |
| E | `[vECAgent][UDM]udm_rclist parse error : %s` | kw | `wins/x86/ECAgent/web_agent.cpp` |
| E | `[vECAgent]rclist convert error : %s` | kw | `wins/x86/ECAgent/web_agent.cpp` |
| E | `[vECAgent]rclist parse error : %s` | kw | `wins/x86/ECAgent/web_agent.cpp` |

## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| 连接资源的网络超时或开启了 E 代理 | IE 阻止弹窗 / 代理设置 | 取消勾选 IE“启用弹出窗口阻止程序”；检查代理（Q2024080700889） |
| 获取独享桌面配置失败 | vdid 结构体过大内存不足（老版本） | 打包修复并重启 vdid（5410R1 以下，案例 27014） |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026090200591 | PC 纳管资源接入后，资源策略均不生效，例如剪切板启用后未生效。 | 仲裁按 CriticalReviewer 建议，以分档结论呈现，并在头部明示日志覆盖不足。 **一档（确证事实）**：故障时段 15:22 的 Agent 日志缺失（XHost.log/XService.log 均截止 13:11），故障现场无法直接观测；故障前（13:05 前）剪切板策略已开启且剪切板通道正常工作（uClipMode=19、RVL_DYNVC_RVLCLIP channel success）。 **二档（推断根因，需补 | 补采集覆盖 15:22 的日志（最优先，P0）**：重新/补采集纳管 PC（HZ-VDI-PC01）2026-09-03 15:00~16:00 的 XAgent 日志（XHost.log、XService.log 及 .log.bak/.1.log 轮转、用户目录 app_xclip.log），并检索是否有遗漏轮转文件（如 `find ... -name "*.log*" -newermt "2；VDC 侧核对最终生效策略（P1）** |
| Q2026090400309 | 登录 VDI 客户端用户名密码验证完成之后没有资源弹窗，右下角打开 VDI 客户端 web 浏览器显示资源一直卡在初始化 | 客户端单资源自动拉起路径中，向用户级 SangforServiceClient 低权限窗口投递启动会话进程的 `WM_STARTSERVICE(SVR_REMOTEAPP)` 消息失败（`SendMessageToWnd` 返回 FALSE），`SfRemoteAppClient.exe` 无法启动，虚拟机资源会话永不建立。 - **根本原因**：该终端（新装机 09-02 交付）的 VDI 客户端本地超级服务 `SangforSPVD | 1：根本原因（安装/服务不完整）；2：直接原因（RemoteAppClient 拉起失败）；3：根本原因（注册表/ecbase 缺失）；4：触发条件（本机 vs 服务端）；日志锚点：`WM_STARTSERVICE(SVR_REMOTEAPP)`、`SfRemoteAppClient.exe`、`query ecbase path failed error code 2`、`SangforSDUI\<账号>_0`；可靠度 83% |
| Q2026091101399 | 登录成功后卡在资源初始化界面；用户关联 2 个资源有问题，关联 1 个资源没有问题 | 分层表述：禁止把"某 API 返回错误码 X"本身作为根因。 - **直接原因**：未知。故障时刻（09-14 10:50）客户端 csclient/rvlsession 与 VM 侧 rvlagent/vdagent 现场日志缺失，无法确定"资源初始化界面卡住"的直接触发现象。 - **根本原因**：**数据缺口**——本次排障仅回收了不覆盖故障时刻的终端日志（最新真实会话 09-11 17:08），agent/qemu/vdc 日志 | 1：根因（数据缺口）；2：根因（资源 XML 畸形节点异常线索，H1 遗留）；3：根因（H3 缓存覆盖，源自 Q2026072100209）；4：根因（H4 资源组禁用，源自 C260110474）；5：根因（H5 通信口/链路，源自 C260229081）；6：根因（良性告警误判）；日志锚点：`Application::main`、`application.cpp`；可靠度 50% |
| Q2026092101316 | sbc 场景，Windows 客户端用域账号 tyzhangw（张威）登录后，资源列表中「大额存单系统（大额存单管理平台）」消失；用户自称 9/20 可正常获取资源，期间无任何变更操作。 | 用户 143056 未命中任何绑定了 rc 202/203 的角色，VDC 资源列表下发阶段该 sbc 资源被正常过滤剔除（未下发）。 - **根本原因**：「用户/用户组 → 角色 146 → 资源 202/203」授权链中缺少"用户 143056 / 用户组 18497 → 角色 146"这一环——角色 146 采用逐用户直连授权（296 人散落 191 个组），而该用户及其组均不在名单内。属**配置层授权缺失，非系统故障**；该状 | 1：根因（授权链缺失）；2：根因（防同类复发）；3：认知偏差（"无变更却消失"）；4：独立环境健康项（非根因）；5：根因（历史案例复用）；可靠度 83% |
| Q2026102200513 | 单个客户端登录后，点击资源提示"查询客户端登录状态超时"，多点击几次可以恢复正常 | 门户经 `ThdpartyQueryLogin` 向本地 agent 查询登录状态，agent 侧 `ProcessQueryAuthResult` 在 `m_mapSvchost` 中未命中"token 匹配且 LoginStatus==LoginSuccess"的登录会话，返回 `QueryAuthNotStart(result:"2")`，门户据此提示"查询客户端登录状态超时"。 - **根本原因**：HTSC thdparty  | 1：根本原因（实例拉起/单实例互斥）；2：根本原因（svchost-token 绑定）；3：触发/体验（缓解）；4：潜在风险（10min 超时）；日志锚点：`m_mapSvchost`、`QueryAuthNotStart(result:"2")`、`mutex 183`、`ERROR_ALREADY_EXISTS`；可靠度 70% |
| Q2026041700704 | 多台胖终端开机后反馈提示更新，影响使用 | 1，网络原因导致获取的os列表为空2，客户端本地磁盘满 | 1、产品专有模式下出现镜像丢失，属于已知缺陷。当前有规避包解决。打补丁包解决 |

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
3. **执行该候选的操作流程**：打开 `references/client-rclist-cause-catalog.md`，找到对应候选编号，按其中
   **「操作流程（本候选专有，按序执行）」** 表逐条执行——那里的命令、预期、失败分支是本问题专属的。

> **本端通用前置步骤**（任何候选都先做这几项，做完再进候选专有流程）：

1. **三态区分**：请求没发出（认证态失效）/ 请求发出被拒（权限/策略）/ 解析 0 条（过滤）。
2. 老版本检查 IE 弹窗阻止与代理设置。
3. 检查 `C:\Users\<user>\AppData\Local\Temp` 可写（权限异常致渲染失败）。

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

- **IE 设置影响资源获取（老版本 WinINet 特有）**；资源类型按 `szSvc` 字符串判定。

