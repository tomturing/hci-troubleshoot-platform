# §3.24 / §3.23 / §3.25（索引 #47） atrust-login — Windows 客户端（`windows`）端知识

## 一、本端实现流程

走 `CAuthAtrust` 外部认证分支；入口同为 `vECAgent.exe` 本地 HTTPS Agent：浏览器/aTrust → `vECAgent` 校验 token → 拉起 `SangforCSClient` → 认证。**aTrust 场景应走代理，不应直连；直连导致登录不上**。

```
windows::浏览器 / aTrust → vECAgent（动态端口 53430+11n）
  -> 校验 token → 拉起 SangforCSClient
  -> CAuthAtrust 外部认证
  -> 代理路径（rvlsession 强制走代理）→ 认证成功
```

**本端调用链**：

```
浏览器 -> windows::vECAgent(127.0.0.1:53430+11n) 校验 token
   windows::vECAgent 拉起 windows::SangforCSClient -> 认证
```

**报文流向与关键步骤**：

- 本端实现要点：windows 用 `vECAgent.exe` 作为本地 HTTPS Agent 承接浏览器/外部程序调用。端口不固定：从 `53430` 起、步长 `11`、7 个候选，逐个探测，全占用才回退随机口（`ECAgent/utils.cpp`）；样板实测 `53430`。aTrust 联动走 `CAuthAtrust` 外部认证分支。
- 浏览器点击「打开 VDI 客户端」
- ▶ windows::浏览器 调用 https://127.0.0.1:<port>/ECAgent/?op=...
- windows::vECAgent 校验 token（szSessionHash）→ 处理 op
- ├─ __check_alive__    → 探活
- ├─ __restart_ecagent__→ 重启自身
- └─ __stop_ecagent__   → 停止
- windows::vECAgent 拉起 windows::SangforCSClient（带登录/资源参数）
- windows::SangforCSClient 走 §3.2 认证


## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `vECAgent` | wins/x86/ECAgent | ecagent.log | Agent 通道与拉起客户端 |
| `SangforCSClient` | wins/x86/SangforCSClient | csclient.log | 客户端与会话 |

## 补充：关键实现点（文件 / 函数锚点）

以下取自本端源码，用于确认代码是否真的走到该分支；命中任一锚点即说明执行过对应逻辑。

- 本端实现要点：windows 用 `vECAgent.exe` 作为本地 HTTPS Agent 承接浏览器/外部程序调用。端口不固定：从 `53430` 起、步长 `11`、7 个候选，逐个探测，全占用才回退随机口（`ECAgent/utils.cpp`）；样板实测 `53430`。aTrust 联动走 `CAuthAtrust` 外部认证分支。
## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| ecagent.log | {web_agent::threadProc:103} listen : <port> | 实际监听端口 |
| ecagent.log | OP_DoConfigure / SET SERVADDR <ip> <port> | 服务端地址 |
| ecagent.log | CLSIDFromProgID(...CSClientManager.1) failed | COM 注册异常 |

### 真实日志行与检索关键字

| 日志文件 | 关键字 | 含义 / 注意 |
|---|---|---|
| `ecagent.log` | `{web_agent::threadProc:103} listen : <port>` | **实际监听端口**，排障第一步 |
| `ecagent.log` | `OP_DoConfigure` / `SET SERVADDR <ip> <port>` | 被设置的服务端地址 |
| `ecagent.log` | `CLSIDFromProgID(CSClientManagerPrjVDI.CSClientManager.1) failed` | COM 组件注册异常（登录态相关） |

### 代码命中的关键日志

`依据` 列 **kw** 表示流程文档的检索关键字与源码字面量一致，可直接 grep；**dir** 表示取自该业务模块目录。

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
|  | `[NestedLogin]open %s event, errcode:%u` | src-grep | `wins/x86/ECAgent/web_agent.cpp` |
|  | `destroy window(id:%llx)` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCTaskbar/TaskBarMgr.cpp` |
|  | `find window(id:%` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCTaskbar/TaskBarMgr.cpp` |
|  | `change window(id:%llx) icon` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCTaskbar/TaskBarMgr.cpp` |
|  | `change window(id:%llx) title` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCTaskbar/TaskBarMgr.cpp` |
|  | `change screen window(id:%llx, screen_id:%u)` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCTaskbar/TaskBarMgr.cpp` |
|  | `quit process` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCTaskbar/TaskBarMgr.cpp` |
|  | `recv remote flush window(id:%llx)` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCTaskbar/TaskBarMgr.cpp` |
|  | `recv active window(id:%llx)` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCTaskbar/TaskBarMgr.cpp` |
|  | `not find window(id:%llx)` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCTaskbar/TaskBarMgr.cpp` |

### 代码命中的异常日志

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
|  | `get temp path fail, err:%u` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCTaskbar/TaskBarMgr.cpp` |
|  | `failed to get file name, err:%u` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCTaskbar/TaskBarMgr.cpp` |
|  | `failed to copy temp_filename to temp_path, err:%u` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCTaskbar/TaskBarMgr.cpp` |
|  | `failed to copy backslash to temp_path, err:%u` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCTaskbar/TaskBarMgr.cpp` |
|  | `create icon file %s fail, err:%u` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCTaskbar/TaskBarMgr.cpp` |
|  | `save icon data to %s fail, err:%u` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCTaskbar/TaskBarMgr.cpp` |
|  | `load image fail, err:%u` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCTaskbar/TaskBarMgr.cpp` |
|  | `create child window fail, err:%u` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCTaskbar/TaskBarMgr.cpp` |
|  | `add child window to taskbar fail, hr:%08x` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCTaskbar/TaskBarMgr.cpp` |
|  | `show window in taskbar fail, hr:%08x` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCTaskbar/TaskBarMgr.cpp` |
|  | `find window(id:%llx) fail` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCTaskbar/TaskBarMgr.cpp` |
|  | `change screen find window(id:%llx) fail` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCTaskbar/TaskBarMgr.cpp` |
|  | `convert appid_unicode fail` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCTaskbar/TaskBarMgr.cpp` |
|  | `set appid fail, hr:0x%08x` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCTaskbar/TaskBarMgr.cpp` |

## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| aTrust 场景直连导致登录不上 | 应走代理却直连 | 替换 rvlsession.exe 强制走代理（Q2025122800122） |
| CLSIDFromProgID ... failed | COM 注册损坏 | 修复/重装客户端 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026082700000 | 咨询类问题——Windows 客户端接入 Windows 虚拟机，使用 atrust 扫码登录（无密码），咨询开机第一次自动登录的实现方式 | 事实**：Windows 虚拟机"开机第一次自动登录"机制本身工作正常，本环境已实测成功（LoginType:1 本地带密码路径，password 为 VDC 下发的托管桌面账号 vdiuser 密码）。 - **直接原因（仅 atrust 真无密码时）**：atrust 扫码/短信等无密码认证的 SSO 消息不携带虚拟机登录密码（pwdlen=0，LoginType 3/4）；RVLAgent 因无密码且本地凭据库未命中 → 置 `V | 1：根因（atrust 无密码无凭据）——第一批先试；2：根因（atrust 无密码无凭据）——优选无效时；3：根因（atrust 无密码无凭据）——前两者均不满足时；4：根因 4（边界）；5：假设 5 排查项（非根因）；VDC 单点登录配置：资源管理 → 编辑独享桌面资源 → "自动登录到计算机"是否勾选；认证管理 → 深信服零信任认证 → 是否启用。；日志锚点：`VD_SSO_DATA_ATRUST_LOCAL_INVALIDE`； |
| Q2026031601468 | vdc需要协助对接短信网关 | 1、协助对接短信认证。详细：与短信认证对接场景同类：VDC侧 smssp 短信服务（端口8787）承载短信通道，认证流程（用户登录/短信二次认证）由认证服务触发 smssp 调用第三方短信网关下发验证码，对接需完成网关参数与模板配置 | 按照第三方短信平台文档协助对接短信平台成功。详细: 按第三方短信平台文档配置 smssp 网关参数并做连通性自测，再验证短信认证/通知短信在实际登录流程中能正常送达 |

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
3. **执行该候选的操作流程**：打开 `references/atrust-login-cause-catalog.md`，找到对应候选编号，按其中
   **「操作流程（本候选专有，按序执行）」** 表逐条执行——那里的命令、预期、失败分支是本问题专属的。

> **本端通用前置步骤**（任何候选都先做这几项，做完再进候选专有流程）：

1. 先确认 aTrust 已连接，且客户端走代理而非直连。
2. Agent 端口仍是动态的，按真实 `listen : <port>` 定位。
3. 直连类问题直接替换 `rvlsession.exe`。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 本业务不直接涉及画质/帧率/协议/带宽调优；若现象与这些相关，见 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`ecagent.log`。 优先取故障时间点前后 10 分钟的完整日志。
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

- 同 browser-login：**端口动态**；aTrust 场景**禁忌直连**。

