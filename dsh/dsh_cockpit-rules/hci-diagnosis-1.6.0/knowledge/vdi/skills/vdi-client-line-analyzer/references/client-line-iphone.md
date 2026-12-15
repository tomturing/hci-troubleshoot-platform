# §1.1 client-line — iPhone 客户端（`iphone`）端知识

## 一、本端实现流程

有完整 `[Line]` 选路链，**但只有“请求线路页→取回一个地址→直连”，没有多候选并发探测与动态切换**。`SettingManager.init` 读上次登录地址（`last time login ip:<base64>`）→ `LineHandler.handle` 设 `URL_HOST_VPN` → `/por/config.csp` 线路页 → `selectLineHandlerSuccess` 得真实地址。

```
iphone::SettingManager.init（读 last time login ip，base64）
  -> LineHandler.handle（Set URL_HOST_VPN[https]）
  -> vdc::config_servlet /por/config.csp 线路页
  -> selectLineHandlerSuccess（Route selection successful, real address: <ip>:443）
  -> Login shouldCSC NO → CertificateValidationManager
```

**本端调用链**：

```
iphone::SettingManager（取上次地址）→ iphone::LineHandler（`Set URL_HOST_VPN`）→ ▶ vdc::config_servlet `/por/config.csp` 线路页 → iphone::LineHandlerViewController（`Route selection successful, real address: <ip>:443`）→ 证书校验
```

**报文流向与关键步骤**：

- iphone::SettingManager.init（读上次登录地址 last time login ip:<base64>）
- → iphone::LineHandler.handle（Set URL_HOST_VPN[https] : https://workplace.vwfs.com.cn）
- → ▶ vdc::config_servlet `/por/config.csp`（多线路页面，`get_multiline_host`）
- → iphone::LineHandlerViewController.selectLineHandlerSuccess
- → Route selection successful, real address: https://<ip>:443
- → iphone::LineHandlerViewController.selectLineHandlerSuccess:_block_invoke:1120（Login shouldCSC NO）
- → iphone::CertificateValidationManager（用选路后的 IP 做证书校验，§3.2）
- 选路结果直接给出 `https://<ip>:443`（样板三个不同 IP：`106.39.124.78` / `114.255.167.241` / `223.71.41.208`，是三次登录各选了一次）——说明选路是每次登录都做的，且不同次可能选到不同地址。
- `Login shouldCSC NO`（`:1120`）：`CSC` 是 Sangfor Cloud（云化）判定，`NO` 表示本次不走云化登录。"为什么走的是本地 VDC 而不是云" 就看这一行。
- `SettingManager: last time login ip:aHR0cHM6Ly93b3JrcGxhY2Uudndmcy5jb20uY24=` —— 这个值是 base64，解出来是 `https://workplace.vwfs.com.cn`。看日志时必须先解码，否则会误以为地址乱码。


## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `VDI App` | phone/VDIClient/IOS | EasyConn.log | 选路与认证（LineHandler） |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| EasyConn.log | last time login ip:<base64> | 上次登录地址（base64） |
| EasyConn.log | Set URL_HOST_VPN[https] :  | 用户输入地址 |
| EasyConn.log | Route selection successful, real address:  | 真实选中地址 |
| EasyConn.log | Login shouldCSC NO | 本地/云判定 |

### 样例日志（原样，含时间戳与 pid:tid）

```
[Resource] 09-03 14:53:59.788 -[SettingManager init] 86 [INFO] last time login ip:aHR0cHM6Ly93b3JrcGxhY2Uudndmcy5jb20uY24=.
[Line] 09-03 14:53:59.791 -[LineHandler handle:] 450 [INFO] Set  URL_HOST_VPN[https] : https://workplace.vwfs.com.cn
[Line] 09-03 14:54:00.060 -[LineHandlerViewController selectLineHandlerSuccess:] 1088 [INFO] Route selection successful, real address: https://114.255.167.241:443
[Line] 09-03 14:54:00.064 -[LineHandlerViewController selectLineHandlerSuccess:]_block_invoke 1120 [INFO] Login shouldCSC NO
```


## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| real address 不可达 | 选出的 IP 在该网络不通 | 对 `Route selection successful` 的 IP 手工 `nc -vz <ip> 443` 验证 |
| 每次登录 IP 不同 | 多线路质量不同，按当时结果选 | 属设计行为；需固定则收敛线路或改直连 IP |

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

- 确认终端类型为 `iphone`（iPhone 客户端）；确认已满足本业务的适用前提（版本/授权/硬件能力，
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

1. 先**解码** `last time login ip`（base64）。
2. 对比 `Set URL_HOST_VPN`（用户输入）与 `Route selection successful`（真实地址）。
3. 连不上对 `real address` 测连通性（**本端有选路但不切换**）。
4. `Login shouldCSC YES` 但期望本地 → 查 VDC 的 CSC 配置。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 本业务不直接涉及画质/帧率/协议/带宽调优；若现象与这些相关，见 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`EasyConn.log`。 优先取故障时间点前后 10 分钟的完整日志。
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

- `last time login ip` 是 **base64**（不解码会误以为乱码）。
- 选路每次登录都做且可能选到不同地址。
- **有选路但不切换**（选错不会自动换线）。


