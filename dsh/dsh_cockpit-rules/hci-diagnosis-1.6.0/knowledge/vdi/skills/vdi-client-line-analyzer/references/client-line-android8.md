# §1.1 client-line — Android8 瘦终端（`android8`）端知识

## 一、本端实现流程

本端选路由 `TCAgent` 与 `EasyConnect` 协同：`TCAgent` 知本机网络（双网口，`WiredService` 提供有线口信息），`EasyConnect` 决定连哪个 VDC。

```
android8::TCAgent 上报本机网络状态（WiredService）
  -> EasyConnect 读线路配置逐线路尝试
  -> vdc::mod_twf_cluster 接入
  -> 记录可用线路
```

**本端调用链**：

```
android8::TCAgent 上报网络 -> android8::EasyConnect 尝试线路 -> vdc::mod_twf_cluster 接入 -> 记录可用线路
```

**报文流向与关键步骤**：

- 本端的选路由 `TCAgent` 与 `EasyConnect` 协同：`TCAgent` 知道本机网络（双网口），`EasyConnect` 决定连哪个 VDC。
- android8::TCAgent 上报本机网络状态（WiredService 提供有线口信息）
- android8::EasyConnect 读取线路配置，逐线路尝试
- ▶ vdc::mod_twf_cluster 对端接入
- android8::EasyConnect 记录可用线路


## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `TCAgent (com.sangfor.tcagent)` | Android8.1/sangfor/apps/TCAgent | logcat.txt (TCAgentSystem) | 网络状态与选路协同 |
| `EasyConnect` | Android8.1/sangfor/apps/EasyConnect | logcat.txt (VDIService-impl) | 决定连哪个 VDC |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| logcat.txt | TCAgentSystem: net / eth0 / eth1 | 网络接口与状态 |
| logcat.txt | VDIService-impl: line / connect | 选路相关 |

### 真实日志行与检索关键字

| 日志文件 | 关键字 | 含义 / 注意 |
|---|---|---|
| `TCAgentSystem` | `net` / `eth0` / `eth1` | 网络接口与状态 |
| `VDIService-impl` | `line` / `connect` | 选路相关 |

### 代码命中的关键日志

`依据` 列 **kw** 表示流程文档的检索关键字与源码字面量一致，可直接 grep；**dir** 表示取自该业务模块目录。

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
| W | `source lines executed in file srcsource lines executed in file srcsource lines executed in file srcsource lines executed in file srcsource lines execu` | kw | `phone/VDIClient/Cross-Platform/efs/gtest/gtest_log.cpp` |
| W | `source lines executed in file srcsource lines executed in file srcsource lines executed in file srcsource lines executed in file srcsource lines execu` | kw | `phone/VDIClient/Cross-Platform/efs/efs/gtest/gtest_log.cpp` |
| W | `Don't ngs clinet need cookie?` | kw | `phone/VDIClient/Cross-Platform/ngs/libngs/ngs_ctx.c` |

### 代码命中的异常日志

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
| E | `StartL3vpn failed in svpnStart,LINE!` | kw | `Android8.1/sangfor/apps/EasyConnect/vpnservice/jni/svpnservice.cpp` |
| E | `Make Unix Socket failed,Line:%d!` | kw | `Android8.1/sangfor/apps/EasyConnect/vpnservice/jni/dns/worker.cpp` |
| E | `SendClinet Msg failed!` | kw | `Android8.1/sangfor/apps/EasyConnect/vpnservice/jni/l3vpn/RealSsl.cpp` |

## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| 双网口选错出口 | 网络配置错误导致连不上 VDC | 检查 `WiredService` 网口配置 |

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

- 确认终端类型为 `android8`（Android8 瘦终端）；确认已满足本业务的适用前提（版本/授权/硬件能力，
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

1. 选错出口是高频问题：先看 `TCAgentSystem` 的 `net`/`eth0`/`eth1` 状态。
2. 验 TCP（EasyConnect 内置诊断或 adb `nc`），不只 ping。
3. 确认 `WiredService` 是否运行。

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

- 双网口是 §1.6 的基础；无独立日志文件，统在 `logcat.txt` 按 TAG 过滤。

