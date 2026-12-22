# §3.24 / §3.23 / §3.25（索引 #47） atrust-login — Linux 客户端（`linux`）端知识

## 一、本端实现流程

由 `AuthService::AuthByAtrustCode` 处理外部认证：浏览器 → `vdi_webui_agent:31113` → `StartService` → `vdi_client`。**样板 `grep -i atrust` 0 命中，本端 aTrust 结论仅到知识库级**。

```
linux::浏览器 → vdi_webui_agent:31113
  -> StartService → vdi_client
  -> AuthService::AuthByAtrustCode 外部认证
```



## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `vdi_webui_agent` | vdi-linux-client/src/vdi_webui_agent | vdi_webui_agent.log | 本地 HTTPS 服务、外部认证入口 |
| `vdi_client` | vdi-linux-client/src/vdi_client | vdi_client.log | 客户端与会话 |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| vdi_webui_agent.log | InitMongoose:[WebServer] listen port:31113 | 监听就绪 |
| vdi_webui_agent.log | StartService: Start Service begin | 拉起客户端 |
| vdi_webui_agent.log | AuthService | 认证分支 |

### 真实日志行与检索关键字

| 日志文件 | 关键字 | 含义 / 注意 |
|---|---|---|
| `vdi_webui_agent.log` | `InitMongoose:[WebServer] listen port:31113` | **监听就绪**（395 处） |
| `vdi_webui_agent.log` | `StartService: Start Service begin` | 外部调用触发拉起（1528 处） |
| `vdi_webui_agent.log` | `AuthService` / `WebServer.cpp` | 认证与请求处理 |


## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| 无 31113 监听 | web 服务没起来 | 必修 web 服务 |
| AuthByAtrustCode 报错 | 外部认证失败（知识库级推断） | 核对 aTrust 用户映射；标注结论为知识库级 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026031601468 | vdc需要协助对接短信网关 | 1、协助对接短信认证。详细：与短信认证对接场景同类：VDC侧 smssp 短信服务（端口8787）承载短信通道，认证流程（用户登录/短信二次认证）由认证服务触发 smssp 调用第三方短信网关下发验证码，对接需完成网关参数与模板配置 | 按照第三方短信平台文档协助对接短信平台成功。详细: 按第三方短信平台文档配置 smssp 网关参数并做连通性自测，再验证短信认证/通知短信在实际登录流程中能正常送达 |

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
3. **执行该候选的操作流程**：打开 `references/atrust-login-cause-catalog.md`，找到对应候选编号，按其中
   **「操作流程（本候选专有，按序执行）」** 表逐条执行——那里的命令、预期、失败分支是本问题专属的。

> **本端通用前置步骤**（任何候选都先做这几项，做完再进候选专有流程）：

1. 确认 31113 监听与 `StartService` 日志。
2. **aTrust 相关结论必须标注“知识库级”（样板 0 命中）**。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 本业务不直接涉及画质/帧率/协议/带宽调优；若现象与这些相关，见 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`vdi_webui_agent.log`。 优先取故障时间点前后 10 分钟的完整日志。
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

- **aTrust 实现细节未被现场日志验证**，不得断言端特有原因。

