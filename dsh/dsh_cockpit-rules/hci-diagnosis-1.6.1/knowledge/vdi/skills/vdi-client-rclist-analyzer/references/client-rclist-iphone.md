# §2.1 client-rclist — iPhone 客户端（`iphone`）端知识

## 一、本端实现流程

`RcListViewController` 请求 `/por/rclist.csp?type=cs`（`dev=iphone&ver=6.0.5&mobileid=<32位>`）→`CheckResOrConfSha1` → 点资源 `RDPVisitor.visit:resource:` → `/por/conf.csp`。**`ver=6.0.5` 是协议版本，不是 App 版本**。

```
iphone::认证完成 → RcListViewController
  -> /por/rclist.csp?type=cs（ver=6.0.5 协议版本）
  -> CheckResOrConfSha1 → RDPVisitor.visit:resource: → /por/conf.csp
```

**本端调用链**：

```
iphone::RcListViewController → ▶ vdc::rclist（`rclist.c`，`dev=iphone`）→ iphone::RDPVisitor（`visit:resource:811`）→ ▶ vdc::conf_data_servlet → 会话
```

**报文流向与关键步骤**：

- iphone 认证完成 → iphone::RcListViewController（资源页）
- → ▶ vdc::rclist `/por/rclist.csp?type=cs`（版本信息来自 ▶ vdc::httpd `/com/PhoneModule.xml`，带 `dev=iphone&ver=6.0.5&mobileid=<32位>`）
- → iphone::CheckResOrConfSha1（not found randmac）
- → 【点资源】iphone::RDPVisitor.visit:resource:811（Visit resource id is: 146）
- → ▶ vdc::conf_data_servlet `/por/conf.csp` → 会话建立（§3.5）
- HTTP 请求头在日志里是完整的（`[OpenSSL] httpRequestExt 1051 GET /com/PhoneModule.xml?type=cs&dev=iphone&language=zh_CN&mobileid=<md5>&emm=ec&ver=6.0.5&rd=85& HTTP/1.0`）——这是本端能直接看到 URL 与参数的地方。
- 注意 `ver=6.0.5` 与 `Version: 6.9.4.3` 不一致：`ver` 参数是协议版本，不是 App 版本。不要拿它判断客户端版本。
- `CheckResOrConfSha1:88 not found randmac`（样板 6 次）——资源/配置的 SHA1 校验在找 randmac（随机 MAC）；找不到是该终端不接受随机 MAC，属正常分支。
- `mobileid=abbb1342d8d270f18809185d6d2a2de5`（32 位）与 `The hard id is 98d6...` 是两套标识：mobileid 走 HTTP 参数，hard id 走认证/绑定。


## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `VDI App` | phone/VDIClient/IOS | EasyConn.log | 资源请求与渲染 |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| EasyConn.log | httpRequestExt ... GET /com/PhoneModule.xml | HTTP 通 |
| EasyConn.log | CheckResOrConfSha1 ... not found randmac | 正常分支（不接受随机 MAC） |
| EasyConn.log | -[RDPVisitor visit:resource:] ... Visit resource id is: | 点资源 |
| EasyConn.log | -[RcListViewController onServiceStarted:] | 会话已起来 |
| EasyConn.log | -[RcListViewController onRDPClosed:] | 会话关闭 |

### 样例日志（原样，含时间戳与 pid:tid）

```
[OpenSSL] 09-03 14:54:02.114 httpRequestExt 1051 GET /com/PhoneModule.xml?type=cs&dev=iphone&language=zh_CN&mobileid=abbb1342d8d270f18809185d6d2a2de5&emm=ec&ver=6.0.5&rd=85& HTTP/1.0
[Conf] 09-03 xx:xx:xx.xxx CheckResOrConfSha1 88 [INFO] not found randmac
[RAPP] 09-03 xx:xx:xx.xxx -[RDPVisitor visit:resource:] 811 [INFO] Visit resource id is: 146
[RAPP] 09-03 xx:xx:xx.xxx -[RcListViewController onServiceStarted:] 1914 [INFO] onServiceStarted
[RAPP] 09-03 xx:xx:xx.xxx -[RcListViewController onRDPClosed:] 2066 [INFO] onRDPClosed
```


## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| onRDPClosed 紧跟 Visit 而无 onServiceStarted | 会话根本没起来 | 看 sbc1 的 SRAP 六步，多半是 srap tcp connect failed |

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

- 确认终端类型为 `iphone`（iPhone 客户端）；确认已满足本业务的适用前提（版本/授权/硬件能力，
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

1. 抓 `GET /com/PhoneModule.xml` 确认 HTTP 通。
2. 点资源看 `Visit resource id` → `onServiceStarted` 是否依次出现。
3. 有 `onRDPClosed` 无 `onServiceStarted` → 去 sbc1 节。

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

- **`ver=6.0.5` 是协议版本不是 App 版本**；`mobileid` 与 `hard id` 是两套标识；`not found randmac` 正常。

