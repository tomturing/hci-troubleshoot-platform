# §2.1 client-rclist — macOS 客户端（`mac`）端知识

## 一、本端实现流程

资源列表由 `CSAgent` 的 `Agent::GetConfig(XML_RESOURCE)` 发起（`/por/rclist.csp?rnd=1234`），返回 XML 由 `SangforVDIClient` 的 `RcManager` 找 rclist 节点、`RcParser` 解析条目。

```
mac::CSAgent Agent::GetConfig(XML_RESOURCE) 请求
  -> vdc 返回 XML → SangforVDIClient RcManager 解析 → RcParser → 资源页
```

**本端调用链**：

```
mac::CSAgent 请求 rclist -> vdc 返回 XML -> mac::SangforVDIClient RcManager 解析 -> RcParser 生成资源页
```

**报文流向与关键步骤**：

- mac 的 rclist 由 `CSAgent` 发起（`Agent::GetConfig(XML_RESOURCE)` → `/por/rclist.csp?rnd=1234`，`CSAgent/Sources/Agent/Agent.cpp`），返回的 XML 由 `RcManager`/`RcParser` 解析。
- mac::CSAgent Agent::GetConfig(XML_RESOURCE) 请求 /por/rclist.csp?rnd=1234
- ▶ vdc::mod_twf_cluster 返回资源列表 XML
- mac::SangforVDIClient RcManager 解析 rclist XML（找 rclist 节点）
- mac::SangforVDIClient RcParser 解析条目 → 资源页


## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `CSAgent` | macs/SangforVDIClient/Sources/Service/CSAgent Service | CSAgent.log | 发起资源请求 |
| `SangforVDIClient` | macs/SangforVDIClient | SangforVDIClient.log | 解析与渲染 |

## 补充：关键实现点（文件 / 函数锚点）

以下取自本端源码，用于确认代码是否真的走到该分支；命中任一锚点即说明执行过对应逻辑。

- mac 的 rclist 由 `CSAgent` 发起（`Agent::GetConfig(XML_RESOURCE)` → `/por/rclist.csp?rnd=1234`，`CSAgent/Sources/Agent/Agent.cpp`），返回的 XML 由 `RcManager`/`RcParser` 解析。
## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| CSAgent.log | rclist | 资源列表请求 |
| SangforVDIClient.log | RcManager has no rclist | 解析失败（XML 无 rclist 节点） |

### 真实日志行与检索关键字

| 日志文件 | 关键字 | 含义 / 注意 |
|---|---|---|
| `CSAgent.log` | `rclist` | 资源列表请求 |
| `SangforVDIClient.log` | `RcManager has no rclist` | **解析失败**：XML 里没有 rclist 节点 |

### 代码命中的关键日志

`依据` 列 **kw** 表示流程文档的检索关键字与源码字面量一致，可直接 grep；**dir** 表示取自该业务模块目录。

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
| D | `udm request rclist responsecookie = %s respnse(%d:%s)` | kw | `macs/CSAgent/Sources/Agent/UDMManager.mm` |
| W | `request udm rclist failed` | kw | `macs/CSAgent/Sources/Agent/WebServer.mm` |
| I | `rclist is :%d` | kw | `macs/SangforVDIClient/Sources/Service/CSAgent Service/CSAgentService.mm` |

### 代码命中的异常日志

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
| E | `udm request rclist status(%d): error(%s), url(%s)` | kw | `macs/CSAgent/Sources/Agent/UDMManager.mm` |
| E | `request udm rclist failed` | kw | `macs/CSAgent/Sources/Agent/WebServer.mm` |
| E | `request udm rclist failed` | kw | `macs/CSAgent/Sources/Agent/WebServer.mm` |
| E | `RcManager has no rclist` | kw | `macs/SangforVDIClient/Sources/Service/RC Service/RcManager.cpp` |

## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| RcManager has no rclist | XML 解析环节失败（mac 独有判据） | 抓 rclist XML 看是否为空/异常 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026041700704 | 多台胖终端开机后反馈提示更新，影响使用 | 1，网络原因导致获取的os列表为空2，客户端本地磁盘满 | 1、产品专有模式下出现镜像丢失，属于已知缺陷。当前有规避包解决。打补丁包解决 |

## 六、排障步骤（本端）

> **操作流程是跟着「具体问题」走的，不是跟着业务走的。** 同一业务下不同问题，步骤完全不同。
> 因此本章组织方式是：**先定位到具体问题（候选根因），再执行该问题专有的操作流程**——
> 每条候选根因都带自己的分步操作（命令 + 预期），不同候选不共用流程。
> 依据：`SKILL-conventions.md §0.2`；候选与其专有流程见本 SKILL 的 `*-cause-catalog.md`。

### 6.1 前置确认（先做，30 秒内能完成）

- 确认终端类型为 `mac`（macOS 客户端）；确认已满足本业务的适用前提（版本/授权/硬件能力，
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

1. 出现 `RcManager has no rclist` 即解析失败。
2. 资源页空先区分“没发出/被拒/解析 0 条”。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 本业务不直接涉及画质/帧率/协议/带宽调优；若现象与这些相关，见 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`CSAgent.log`、`SangforVDIClient.log`。 优先取故障时间点前后 10 分钟的完整日志。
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

- `RcManager has no rclist` 是 mac 独有判据。

