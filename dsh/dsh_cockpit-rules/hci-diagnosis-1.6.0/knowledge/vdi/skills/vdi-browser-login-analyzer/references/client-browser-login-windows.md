# §3.24 / §3.23 / §3.25（索引 #46） browser-login — Windows 客户端（`windows`）端知识

## 一、本端实现流程

`vECAgent.exe` 作为本地 HTTPS Agent 承接浏览器/外部程序调用。**端口不固定**：从 `53430` 起、步长 `11`、7 个候选，逐个探测，全占用才回退随机口；样板实测 `53430`。

```
windows::浏览器点“打开 VDI 客户端”
  -> https://127.0.0.1:<port>/ECAgent/?op=...（port ∈ 53430+11n，7 个候选）
  -> vECAgent 校验 token（szSessionHash）→ 处理 op
  -> 拉起 SangforCSClient（带登录/资源参数）→ 走 §1.2 认证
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
| `vECAgent` | wins/x86/ECAgent | ecagent.log | 本地 HTTPS Agent、op 处理、拉起客户端 |
| `SangforCSClient` | wins/x86/SangforCSClient | csclient.log | 被拉起的客户端 |

## 补充：关键实现点（文件 / 函数锚点）

以下取自本端源码，用于确认代码是否真的走到该分支；命中任一锚点即说明执行过对应逻辑。

- 本端实现要点：windows 用 `vECAgent.exe` 作为本地 HTTPS Agent 承接浏览器/外部程序调用。端口不固定：从 `53430` 起、步长 `11`、7 个候选，逐个探测，全占用才回退随机口（`ECAgent/utils.cpp`）；样板实测 `53430`。aTrust 联动走 `CAuthAtrust` 外部认证分支。
## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| ecagent.log | {web_agent::threadProc:103} listen : <port> | **实际监听端口**，排障第一步 |
| ecagent.log | OP_DoConfigure / SET SERVADDR <ip> <port> | 被设置的服务端地址 |
| ecagent.log | CLSIDFromProgID(...CSClientManager.1) failed | COM 组件注册异常 |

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
|  | `Get current module file name failed, err=%d.` | src-grep | `wins/x86/vRemoteApp/Common/CommonUtils.cpp` |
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

## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| CLSIDFromProgID ... failed | COM 注册损坏 | 修复/重装客户端 |
| 浏览器能开网页、客户端不行 | 客户端进程不走代理 | 让代理软件做系统级代理或写 hosts |
| 网络异常恢复后无法登录 | vicagent 判断客户端进程存在而不重启，链路没重走 | 替换客户端文件（Q2026010500785） |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026082501099 | 虚拟机安装 VDI 客户端后登录模板失败，登录模板虚拟机会自动打开网页，每次都提示"检测到页面状态异常，请刷新页面或关闭浏览器重新登录"。 | 可靠结论（近端直接原因）**：VDI 客户端在"浏览器联动登录"流程中，客户端登录初始化——资源列表（rclist）加载失败（`InitRclistData LoadConfigMem Failed` / `Rclist.VSP.bInit=FALSE` / `failed to open 0x80000002 IE MAIN`），导致浏览器与客户端的登录握手无法完成，网页反复提示"检测到页面状态异常，请刷新页面或关闭浏览器重新登录"。 | 排查/复核 EDR 拦截**（最高优先级，成本最低）：在 EDR 主机安全事件日志查询对 `HKLM\SOFTWARE\Sangfor\VDI\SangforCSClient` 的删除拦截记录；确认信任名单是否覆盖 `RegDeleteValue/RegOpenKey` **API 层**（当前仅加白客户端路径，可能未覆盖 API 白名单）。；核对本机注册表**：确认 `HKLM\SOFTWARE\Sangfor\VDI\Sangfor |
| 34987 | 【VDI】客户端登录提示“登录失败，请使用IE内核浏览器” | 没有设置支持的浏览器为默认浏览器 | 更换官网下载的chrome浏览器并设置成默认浏览器使用 |
| Q2024080902125 | 远程应用服务器模板批量更新后。用户远程应用打开谷歌浏览器无法正常访问网页。虚拟机直接打开正常 | 远程应用钩子注入到了谷歌浏览器导致谷歌浏览器崩溃，谷歌浏览器配置成免HOOK名单解决 | 谷歌浏览器配置到免hook名单 |
| 23355 | 【aDesk】编辑应用规则报错内部错误 | 结合vdc的排查，最终确认是谷歌浏览器重复发送消息的原因 | 替换为ie浏览器或者8.0以下的谷歌浏览器，此问题已在高版本修复 |
| 30596 | 【aDesk】vdc控制台在使用过程中偶尔会出现已与服务端断开连接 | JG包中引入了ngswaf，ngswaf没有复用tcp连接，浏览器在刷新时建立了大量的tcp连接，在自签名证书的情况下，浏览器会出现问题，不给vdc发请求 | 1. 不使用vdc的自签名证书，寻找ca机构颁发证书 2. ngswaf复用tcp连接(需要出包，修复方案参考TD平台：TD2023051000121 TD2023061400033) |
| Q2025112100087 | VDI596SBC发布资源1.配置隐藏磁盘策略，压缩类软件可以看到隐藏的服务器磁盘 2.发布软件内跳转网页存在问题无法跳转 | 1、 钉钉等OA软件中浏览器链接没正确配置默认浏览器导致没办法跳转 | 使用工具SetDefaultBrowser.exe设置默认浏览器 |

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
3. **执行该候选的操作流程**：打开 `references/browser-login-cause-catalog.md`，找到对应候选编号，按其中
   **「操作流程（本候选专有，按序执行）」** 表逐条执行——那里的命令、预期、失败分支是本问题专属的。

> **本端通用前置步骤**（任何候选都先做这几项，做完再进候选专有流程）：

1. 先 `netstat -ano | findstr ecagent` 或日志 `listen : <port>` 拿**真实端口**。
2. `CLSIDFromProgID ... failed` → 修复/重装。
3. 代理类问题特征“浏览器能开网页、客户端不行”。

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

- **Agent 端口动态（`53430 + 11n`，7 个候选），按固定端口排查必然找不到**。

