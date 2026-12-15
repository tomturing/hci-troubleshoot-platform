# §1.6 / #45 client-netswitch — Android8 瘦终端（`android8`）端知识

## 一、本端实现流程

本端**有双网口**（内网/外网），双网切换由 `WiredService` 与 `NetDetector` 承担：`WiredService` 管理 `eth0`/`eth1` → `TCAgent` 读网络状态并上报 `vdc::tcmgrd` → `vdc::mod_twf` 下发网络策略（经 `/por/conf.csp`，哪张网卡走哪个网）→ `WiredService` 应用路由规则 → `EasyConnect` 按新网络重建连接。

```
android8::WiredService 管理 eth0 / eth1
  -> TCAgent 读网络状态并上报 vdc::tcmgrd
  -> vdc::mod_twf 经 /por/conf.csp 下发网络策略
  -> WiredService 应用路由规则
  -> EasyConnect 按新网络重建连接
```

**本端调用链**：

```
android8::WiredService eth0/eth1 -> android8::TCAgent 上报 -> vdc 下发策略 -> WiredService 应用路由
   EasyConnect 重建连接
```

**报文流向与关键步骤**：

- 本端有双网口（内网/外网），双网切换由 `WiredService` 与 `NetDetector` 承担。
- android8::WiredService 管理 eth0 / eth1
- android8::TCAgent 读取网络状态并上报 ▶ vdc::tcmgrd
- ▶ vdc::mod_twf 下发网络策略（经 `/por/conf.csp`，哪张网卡走哪个网）
- android8::WiredService 应用路由规则
- android8::EasyConnect 按新网络重建连接


## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `WiredService` | Android8.1/sangfor/apps/WiredService | logcat.txt | 网卡与 DHCP 管理、路由应用 |
| `EasyConnect` | Android8.1/sangfor/apps/EasyConnect | logcat.txt | 连接重建 |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| logcat.txt | TCAgentSystem: eth0 / eth1 / route | 双网口与路由 |
| logcat.txt | WiredService: wired / dhcp | 有线网络服务状态 |

### 真实日志行与检索关键字

| 日志文件 | 关键字 | 含义 / 注意 |
|---|---|---|
| `TCAgentSystem` | `eth0` / `eth1` / `route` | 双网口与路由 |
| `WiredService` | `wired` / `dhcp` | 有线网络服务 |

### 代码命中的关键日志

`依据` 列 **kw** 表示流程文档的检索关键字与源码字面量一致，可直接 grep；**dir** 表示取自该业务模块目录。

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
|  | `transport_connect link_mode == SRAP_LINK_MODE_DIRECT  tcp_connect` | src-grep | `Android8.1/sangfor/apps/EasyConnect/jni/cross-platform/ngs/libngs/freerdp/libfreerdp/core/transport.c` |

### 代码命中的异常日志

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
|  | `sslvpn send proxy request failed. [ERROR_CODE:0x%x]` | src-grep | `Android8.1/sangfor/apps/EasyConnect/jni/spice/src/gtk/sslvpn.c` |
|  | `sslvpn recv proxy ack failed. [ERROR_CODE:0x%x]` | src-grep | `Android8.1/sangfor/apps/EasyConnect/jni/spice/src/gtk/sslvpn.c` |

## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| 双网切换后连不上 + 路由未刷新 | 路由规则未刷新 | 重启 WiredService，再复查路由表 |
| schannel :443 重连失败 | 新网络下选路不可达 | 核对哪张网卡走哪个网、策略是否下发 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| — | （案例库无本端工单） | — | — |

## 六、排障步骤（本端）

> **操作流程是跟着「具体问题」走的，不是跟着业务走的。** 同一业务下不同问题，步骤完全不同。
> 因此本章组织方式是：**先定位到具体问题（候选根因），再执行该问题专有的操作流程**——
> 每条候选根因都带自己的分步操作（命令 + 预期），不同候选不共用流程。
> 依据：`SKILL-conventions.md §0.2`；候选与其专有流程见本 SKILL 的 `*-cause-catalog.md`。

### 6.1 前置确认（先做，30 秒内能完成）

- 确认终端类型为 `android8`（Android8 瘦终端）；确认已满足本业务的适用前提（版本/授权/硬件能力，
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

1. **先查路由表**（`ip route` / 平台等价命令），确认走哪张网卡。
2. 再查 `WiredService` 是否异常/需重启。
3. 核对 VDC 下发的网络策略（哪张网卡走哪个网）。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 本业务不直接涉及画质/帧率/协议/带宽调优；若现象与这些相关，见 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`logcat.txt`。 优先取故障时间点前后 10 分钟的完整日志。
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

- 本端是**真实双网口**（内网/外网），不是单网卡切换；路由表是第一判据。

