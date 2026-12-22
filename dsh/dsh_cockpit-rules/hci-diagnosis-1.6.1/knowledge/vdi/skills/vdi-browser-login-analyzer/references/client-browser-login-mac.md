# §3.24 / §3.23 / §3.25（索引 #46） browser-login — macOS 客户端（`mac`）端知识

## 一、本端实现流程

Agent（`CSAgent`）**同时是本地 web 服务**（mongoose HTTP 服务），外部程序直接调它：`CSAgent cms` 校验并拉起 `SangforVDIClient`，`CSAgent UDMManager` 走认证。**Agent 挂了本地 web 服务也挂（同一进程）**；有 `CSMonitor` 看护，短暂消失会自动恢复。

```
mac::浏览器调用 https://127.0.0.1:<port>/...（CSAgent 内 mongoose HTTP）
  -> CSAgent cms 校验 → 拉起 SangforVDIClient
  -> CSAgent UDMManager 走认证
```



## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `CSAgent` | macs/SangforVDIClient/Sources/Service/CSAgent Service | CSAgent.log | 本地 web 服务 + 拉起客户端 |
| `CSMonitor` | macs/CSMonitor | CSMonitor.log | 看护 CSAgent |
| `SangforVDIClient` | macs/SangforVDIClient | SangforVDIClient.log | 被拉起的客户端 |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| CSAgent.log | InitMongoose / RunWebServer | **本地 web 服务启动** |
| CSAgent.log | GetClientIPInfo / GetAtrustInfo | 客户端 IP 与 aTrust 信息获取 |
| CSAgent.log | cms::OnRead | 收到外部请求 |
| CSMonitor.log | restart / 拉起 | 看护是否反复拉起 Agent |

### 真实日志行与检索关键字

| 日志文件 | 关键字 | 含义 / 注意 |
|---|---|---|
| `CSAgent.log` | `InitMongoose` / `RunWebServer` | **本地 web 服务启动**（样板各 4 处） |
| `CSAgent.log` | `GetClientIPInfo` / `GetAtrustInfo` | 客户端 IP 与 aTrust 信息获取 |
| `CSAgent.log` | `cms::OnRead` | 收到外部请求 |


## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| `InitMongoose` / `RunWebServer` 没出现 | web 服务没起来，外部调用必然失败 | 必修 web 服务（看 CSAgent 进程） |
| CSMonitor 反复拉起 Agent | Agent 崩溃循环 | 看 CSAgent.log 崩溃原因 |
| aTrust 场景单终端登录不上 | 客户端仍尝试直连 | 替换为强制走代理的会话文件（Q2025122800122） |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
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

- 确认终端类型为 `mac`（macOS 客户端）；确认已满足本业务的适用前提（版本/授权/硬件能力，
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

1. “浏览器点 VDI 没反应”先查 `CSAgent` 是否活着（看 `CSMonitor.log` 有无反复拉起）。
2. `InitMongoose` / `RunWebServer` 没出现 → 必修 web 服务。
3. 代理类特征“浏览器能开网页、客户端不行”。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 本业务不直接涉及画质/帧率/协议/带宽调优；若现象与这些相关，见 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`CSAgent.log`、`CSMonitor.log`。 优先取故障时间点前后 10 分钟的完整日志。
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

- **Agent 与本地 web 服务同进程**，Agent 挂则 web 服务挂；`CSMonitor` 看护，短暂消失会自动恢复。

