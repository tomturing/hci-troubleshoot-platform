# §2.1 client-rclist — Linux 客户端（`linux`）端知识

## 一、本端实现流程

资源列表由 `vdi_client` 的 `RcParser` 解析，渲染在 `vdi_local_client` 的 `resourcepage`。**解析与渲染跨两个进程，必须分开查**。

```
linux::vdi_client 请求 /por/rclist.csp → RcParser 解析条目
  -> vdi_local_client resourcepage 渲染
```

**本端调用链**：

```
linux::vdi_client 请求 rclist -> vdc 返回 XML -> linux::vdi_client RcParser 解析
   linux::vdi_local_client resourcepage 渲染
```

**报文流向与关键步骤**：

- 资源列表由 `vdi_client` 的 `RcParser` 解析（样板 907 处）。
- linux::vdi_client 请求 /por/rclist.csp（带 twfid）
- ▶ vdc::mod_twf_cluster 返回资源 XML
- linux::vdi_client（RcParser） 解析资源条目
- linux::vdi_local_client（resourcepage） 渲染资源页


## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `vdi_client` | vdi-linux-client/src/vdi_client | vdi_client.log | RcParser 解析 |
| `vdi_local_client` | vdi-linux-client/src/vdi_local_client | vdi_login_client.log | resourcepage 渲染 |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| vdi_client.log | RcParser | 资源解析 |
| vdi_login_client.log | resourcepage | 资源页渲染 |

### 真实日志行与检索关键字

| 日志文件 | 关键字 | 含义 / 注意 |
|---|---|---|
| `vdi_client.log` | `RcParser`（907 处） | 资源解析 |
| `vdi_login_client.log` | `resourcepage` | 资源页渲染 |

### 代码命中的关键日志

`依据` 列 **kw** 表示流程文档的检索关键字与源码字面量一致，可直接 grep；**dir** 表示取自该业务模块目录。

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
| I | `IsRestoringResourcePage: skip webui_agent calls and backend startup` | kw | `vdi-linux-client/src/vdi_local_client/src/clientworker.cpp` |
| I | `IsRestoringResourcePage: skip some start resource process!` | kw | `vdi-linux-client/src/vdi_local_client/src/clientcontroller.cpp` |

### 代码命中的异常日志

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
| E | `new resourcePage failed` | kw | `vdi-linux-client/src/vdi_local_client/src/main.cpp` |

## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| RcParser 无输出但 resourcepage 有渲染 | 解析正常但列表空 | 查 VDC 权限/策略 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026090400457-1 | 麒麟终端接入 SBC1.0 远程应用，偶发"打开应用失败，可能是 winserver 配置失败，请联系管理员"，多试几次可成功 | Shell 用户策略应用等待 `IDT_SET_USERPOLICY_TIMER` 固定 10 秒（release `s_uSetUserPolicyTimeout=10000`，DesktopProxy.cpp）无重试；到期 `OnInitStartTimer`（DesktopProxy.cpp）统一发 `CMT_SHELL_CONFIG_FAILED` 并强制注销 → 用户侧提示"可能是 winserver 配置失败"。 - **根 | 1：直接原因（H3 超时机制）；2：根本原因方向A；3：触发条件上游；4：缺证项补充；日志锚点：`IDT_SET_USERPOLICY_TIMER`、`s_uSetUserPolicyTimeout=10000`、`DesktopProxy.cpp`、`CMT_SHELL_CONFIG_FAILED`；可靠度 70% |
| Q2026091800237 | Linux 客户端用户 BSC01 登录 sbc1 远程应用资源报错"查询桌面连接信息失败，原因:虚拟机Fssh-SBC-0645连接信息无效，可能是终端通信口异常，请至虚拟化管理平台-实体机-网口功能终端通信口查看异常" | 客户端向 VDC 请求 BSC01 会话目标，VDC/vmmgrd 查询 Fssh-SBC-0645 的 Spice 连接信息时触发 `NodeIP==""／／Port<=0`（终端通信口未登记有效 IP/端口），判定 InvalidConnectInfo，文案化返回"虚拟机Fssh-SBC-0645连接信息无效"。 - **根本原因**（域级，待单一路径收敛）：Fssh-SBC-0645 在虚拟化管理平台"实体机-网口（终端通信口）" | 1：直接原因/根本原因（连接信息登记失效，A/B/D 层）；2：根本原因（资源分配选点，C 层）；3：直接原因/根本原因（连接信息登记，A 层）；4：直接原因/根本原因（服务器状态/负载，D 层，源自 35476）；5：预防-日志覆盖完善（流程改进）；日志锚点：`NodeIP==""／／Port<=0`；可靠度 50% |
| Q2026092800790 | UOS 1032 登录获取资源异常，报错"VDI资源获取报错，请检查网络" | vdi_webui_agent 的 StartService 在 `WaitService(WAIT_CLIENT_TIME=10)` 内未等到"服务事件"（由 vdi_tray 启动完成触发），返回 `ERR_CODE_START_SERVICE_ERR`(errCode:2)，登录 UI 将该错误码映射为"vdi资源获取失败，请检查网络"文案报错。 - **根本原因**：终端侧 vdi_client→vdi_tray 启动链未解耦  | 1：根本原因（健壮性缺陷）；2：根本原因（环境诱因）；3：直接原因（规避）；4：假设3（保留验证，低优先）；日志锚点：`WaitService(WAIT_CLIENT_TIME=10)`、`ERR_CODE_START_SERVICE_ERR`、`C_START_TRAY_S`、`START_SERVICE`；可靠度 90% |
| Q2026041700704 | 多台胖终端开机后反馈提示更新，影响使用 | 1，网络原因导致获取的os列表为空2，客户端本地磁盘满 | 1、产品专有模式下出现镜像丢失，属于已知缺陷。当前有规避包解决。打补丁包解决 |

## 六、排障步骤（本端）

> **操作流程是跟着「具体问题」走的，不是跟着业务走的。** 同一业务下不同问题，步骤完全不同。
> 因此本章组织方式是：**先定位到具体问题（候选根因），再执行该问题专有的操作流程**——
> 每条候选根因都带自己的分步操作（命令 + 预期），不同候选不共用流程。
> 依据：`SKILL-conventions.md §0.2`；候选与其专有流程见本 SKILL 的 `*-cause-catalog.md`。

### 6.1 前置确认（先做，30 秒内能完成）

- 确认终端类型为 `linux`（Linux 客户端）；确认已满足本业务的适用前提（版本/授权/硬件能力，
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

1. **两进程分开查**：`RcParser` 无输出而 `resourcepage` 有渲染 = 列表空看 VDC 权限。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 本业务不直接涉及画质/帧率/协议/带宽调优；若现象与这些相关，见 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`vdi_client.log`、`vdi_login_client.log`。 优先取故障时间点前后 10 分钟的完整日志。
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

- **解析与渲染跨两个进程**。

