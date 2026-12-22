# §2.1 client-rclist — Android4 瘦终端（`android4`）端知识

## 一、本端实现流程

`RcNavActivity`→`RcGrpFragment`→`DataManager`（`RC_URL=/por/rclist.csp?type=cs`）→`vdc::rclist`→`ResourceManager` 解析为 `mRcMap`→`filterRc` 逐条过滤（主从绑定 `attr & 0x0c`、隐藏 `attr & 0x01`、`vipall`、**协议 2.0 的 REMOTEAPP**、安全桌面、文件锁定、非 http 伪装资源）→渲染分组。`getUniqVTDeskRc` 实现“只有一条虚拟桌面就自动进入”。

```
android4::AuthActivity 登录成功 → RcNavActivity
  -> RcGrpFragment → DataManager 请求 rclist
  -> vdc::rclist 返回 XML → ResourceManager 解析
  -> filterRc 过滤（含静默丢弃 protocol_version=2）→ 渲染分组
```

**本端调用链**：

```
android4::RcGrpFragment `/por/rclist.csp` → ▶ vdc::rclist（`rclist.c`）→ android4::ResourceManager.filterRc → android4::RdpManager.visitRC → android4::TsComm.queryConf `/por/conf.csp` → ▶ vdc::conf_data_servlet（`conf_data_servlet.c`）
```

**报文流向与关键步骤**：

- android4::AuthActivity 登录成功
- → android4::RcNavActivity 进入资源页
- → android4::RcGrpFragment 请求资源列表
- ├─ 普通场景 → android4::DataManager RC_URL = /por/rclist.csp?type=cs
- └─ UDM 场景 → android4::DataManager UDM_RC_URL = /por/udm_rclist.csp?type=cs
- → ▶ vdc::rclist `por/rclist.csp` 返回资源 XML
- → android4::ResourceManager 解析为 mRcMap
- → android4::ResourceManager.filterRc 逐条过滤（隐藏/主从绑定/安全桌面/文件锁定/协议 2.0）
- → android4::RcGrpFragment 渲染分组视图
- → 【用户点资源】android4::RdpManager.visitRC
- → android4::RdpManager.visitVDesk / visitRAppOrSDesk
- → android4::TsComm.queryConf → ▶ vdc::conf_data_servlet `por/conf.csp?type=cs`


## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `EasyConnect` | android/packages/apps/EasyConnect | logcat-EasyConnect.txt | 资源请求、解析、过滤、渲染 |

## 补充：关键实现点（文件 / 函数锚点）

以下取自本端源码，用于确认代码是否真的走到该分支；命中任一锚点即说明执行过对应逻辑。

- `filterRc`（`ResourceManager.java`）是 android4 排障的高频点。它按顺序过滤：主从用户名绑定（`attr & 0x0c`）、隐藏资源（`attr & 0x01`）、`vipall`、协议 2.0 的 `REMOTEAPP`（`ResourceManager.java`）、安全桌面、文件锁定、非 http/https 的 web 伪装资源。"资源列表少一条"这个现象，七成是这里 return true 了。
- `getUniqVTDeskRc`（`ResourceManager.java`）用于"只有一个虚拟桌面资源就自动进入"，对应日志 `only one rc,so visit`。
- 崩溃后恢复上次资源走 `handleLastCrashRc`（`RcListFragment.java`）——这是本端的"崩溃自愈"路径：进程重启后由它把上次的资源列表拉回来。
## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| logcat-EasyConnect.txt | SvpnActivity: this is rdp activity | 进入会话页 |
| logcat-EasyConnect.txt | NetDetector: mInitIp: | 会话目标 IP（比翻 TCAgent 更可靠） |
| logcat-EasyConnect.txt | only one rc,so visit | 单资源自动进入 |

### 样例日志（原样，含时间戳与 pid:tid）

```
logcat-EasyConnect.txt
04-22 13:20:20.570 [ 1285/ 1285] [ INFO] SvpnActivity: this is rdp activity {putHintsForCrash:-1}
04-22 13:20:20.620 [ 1285/ 1285] [ INFO] NetDetector: linkProto: 0 linkType: 0 linkMode: SRAP_LINK_MODE_DIRECT {<init>:-1}
04-22 13:20:20.630 [ 1285/20070] [ INFO] NetDetector: mInitIp: 192.168.34.54 {run:-1}
```


## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| 远程应用一条都看不到 | protocol_version=2 被 filterRc 整条丢弃（**预期行为**） | VDC 改回 sbc1/NGS，或改用支持 sbc2 的形态（Q2024092601871） |
| 点资源转圈很久后失败 | TsComm.queryConf 超时（conf.csp 慢） | 查 VDC conf.csp 响应时间（33632） |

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

- 确认终端类型为 `android4`（Android4 瘦终端）；确认已满足本业务的适用前提（版本/授权/硬件能力，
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

1. 资源少条目先判断是否被过滤：浏览器访问 `/por/rclist.csp?type=cs` 取原始 XML 逐条比对。
2. 点资源无反应看 `NetDetector` 有无 `mInitIp`。
3. 自动进入失败查是否只有一条虚拟桌面（`getUniqVTDeskRc` 非空才自动进）。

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

- **`filterRc` 静默丢弃 protocol_version=2 是预期行为**；`mInitIp` 比翻 TCAgent 日志更可靠。

