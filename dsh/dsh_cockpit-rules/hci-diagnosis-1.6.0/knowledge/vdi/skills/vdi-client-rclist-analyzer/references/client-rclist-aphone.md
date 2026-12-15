# §2.1 client-rclist — Android 手机客户端 (aphone)（`aphone`）端知识

## 一、本端实现流程

`AuthActivity` 认证成功 → `SvpnActivity.putHintsForCrash`（`this is rc activity`）→ `RcGrpFragment.run`（`正在获取用户配置信息并初始化`）→ `/por/rclist.csp?type=cs` → `RcGrpFragment.run`（`正在获取用户资源信息并初始化`）→ `RcListFragment` 渲染 → 点资源 `RdpManager.visitRC` → `queryConf` → `/por/conf.csp?type=cs`。**两行中文埋点顺序即“先配置、后资源”**。

```
aphone::SvpnActivity this is rc activity
  -> RcGrpFragment.run 正在获取用户配置信息并初始化
  -> /por/rclist.csp?type=cs
  -> RcGrpFragment.run 正在获取用户资源信息并初始化
  -> RcListFragment 渲染 → RdpManager.visitRC → /por/conf.csp?type=cs
```

**本端调用链**：

```
aphone::SvpnActivity（`putHintsForCrash:168`）→ aphone::RcGrpFragment（`run:376` → `run:391`）→ ▶ vdc::rclist（`rclist.c`）→ aphone::RdpManager 点资源 → ▶ vdc::conf_data_servlet（`conf_data_servlet.c`）
```

**报文流向与关键步骤**：

- aphone::AuthActivity 认证成功
- → aphone::SvpnActivity.putHintsForCrash（this is rc activity）
- → aphone::RcGrpFragment.run（正在获取用户配置信息并初始化）
- → ▶ vdc::rclist `/por/rclist.csp?type=cs`
- → aphone::RcGrpFragment.run（正在获取用户资源信息并初始化）
- → ▶ vdc::rclist 回资源 XML → aphone::RcListFragment 渲染
- → 【用户点资源】aphone::RdpManager.visitRC → queryConf
- → ▶ vdc::conf_data_servlet `/por/conf.csp?type=cs` → aphone::RdpManager 拉起会话（§3.4）
- `RcGrpFragment` 的两行中文是 aphone 独有的埋点：`正在获取用户配置信息并初始化`（`run:376`）在前、`正在获取用户资源信息并初始化`（`run:391`）在后。这两行的顺序就是"先配置、后资源"，颠倒或缺失说明流程乱了。
- `SvpnActivity: this is rc activity` 由 `putHintsForCrash` 打出，标记当前停在资源页（rc）。排障时用这一行确认"现在在哪个界面"。
- `RdpManager: cancel to visit resource.`（样板 8 处）是用户取消或流程被中断——出现它说明会话没起来是"被取消"而不是"失败"。


## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `VDI App (单进程)` | phone/VDIClient/Android | logcat.log + process/<包名>.log | 资源请求与渲染 |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| logcat.log | SvpnActivity: this is rc activity | 在资源页 |
| logcat.log | RcGrpFragment: 正在获取用户配置信息并初始化。 | 步骤1：取配置 |
| logcat.log | RcGrpFragment: 正在获取用户资源信息并初始化。 | 步骤2：取资源 |
| process/<包名>.log | Common: request service exception:...Failed to connect to <vdc>:443 | HTTP 层失败（唯一证据） |

### 样例日志（原样，含时间戳与 pid:tid）

```
01-22 17:33:36.611 29988 32274 I RcGrpFragment: 正在获取用户配置信息并初始化。 {run:376}
01-22 17:33:36.711 29988 32274 I RcGrpFragment: 正在获取用户资源信息并初始化。 {run:391}
01-22 17:33:36.615 29988 29988 I SvpnActivity: this is rc activity {putHintsForCrash:168}
01-22 17:33:39.946 29988 29988 I SvpnActivity: 用户主动注销退出资源管理界面。 {svpnLogout:322}
# /sdcard/sangfor/process/com.sangfor.vdi.client.tablet.log
network: request Cookie null. domain:10.70.213.16 {applyCookieHeader:390}
Common: request service exception:https://10.70.213.16:443/com/PhoneModule.xml?rnd=0.123456, Failed to connect to /10.70.213.16:443 {requestAndParseModule:2191}
```


## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| Failed to connect to <vdc>:443 | socket 层不通 | 先修连接（历史案例：资源页空白只转圈） |
| 用户主动注销退出资源管理界面 | 用户注销 | 非故障 |
| RdpManager: cancel to visit resource. | 被取消，不是失败 | 别查会话 |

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

- 确认终端类型为 `aphone`（Android 手机客户端 (aphone)）；确认已满足本业务的适用前提（版本/授权/硬件能力，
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

1. **两文件交替看**：`logcat.log` 看 `RcGrpFragment` 两行埋点，`process/*.log` 看 HTTP 异常。
2. `cancel to visit resource.` 别查会话。
3. `this is rc activity` 还在资源页，`this is rdp activity` 才进会话。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 本业务不直接涉及画质/帧率/协议/带宽调优；若现象与这些相关，见 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`logcat.log`、`process/<包名>.log`。 优先取故障时间点前后 10 分钟的完整日志。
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

- **`logcat.log` 看流程、`process/<包名>.log` 看 HTTP/外命令失败，缺一不可**。

