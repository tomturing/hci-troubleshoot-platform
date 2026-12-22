# §6.5 agent-setip — Linux 虚拟机 知识

## 一、本端实现流程

**linux 虚拟机侧，与终端无关。**

**路径 ①（静态 IP / 计算机名下发）**：VDC `vmmgrd` 下发配置 → qemu::VMP 写入**虚拟机元数据** → qemu 随启动暴露 → linux 虚拟机内代理 **`VMToolsAgentAPI`** 读取配置并设置网卡 IP/主机名，调用处日志形如「设置ip」，落在 **`VMToolsAgentAPI/app.log`**。
**linux 虚拟机不走 `SfSysPrep`（那是 windows 虚拟机的实现）**，不要按 `SfSysPrep` 去找。

**路径 ②（IP/MAC 同步上报）**：VDC 发起 `VD_AGENT_GUEST_ADDRESS` 请求 → 宿主 `vdagent` 用 `get_guest_ip4_mac_address` 采集 IPv4/MAC，经 `send_guest_ip4_mac_address` 应答。**请求-应答模型，日志不打印具体 IP 值**，只能证明通道活。



## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `VDC vmmgrd` | linuxs/vdc-services/vmmgrd | VDC 日志族 | 下发虚拟机 IP 配置；发起 VD_AGENT_GUEST_ADDRESS 请求；资源列表回显 IP/MAC |
| `qemu / VMP（HCI 虚拟化层）` | qemu/VMP | 平台侧日志 | 写入虚拟机元数据并随启动暴露 |
| `VMToolsAgentAPI（linux 虚拟机内代理）` | guest 侧（linux 虚拟机 VMToolsAgentAPI） | VMToolsAgentAPI/app.log | 读取元数据并设置 IP/主机名（路径①，日志打「设置ip」） |
| `vdagent（宿主侧）` | rapp/vdagent | vdagent.log | 采集并应答 IPv4/MAC（路径②） |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| VMToolsAgentAPI/app.log | 设置ip | linux 虚拟机代理设置 IP 的调用（路径①） |
| VMToolsAgentAPI/app.log | ip / 主机名 / hostname | 静态 IP/计算机名下发结果 |
| vdagent.log | recv agent exception report reply msg from vdc | 通道活 |
| vdagent.log | AGENT_CHECK_RESULT_OK | 自检通过（IP 同步有意义的前提） |


### 代码命中的异常日志

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
| error | `7040001: 重复更新虚拟机错误` | errcode-table | `linuxs/vdc-services/vmmgrd/pkg/errcode/errorcode.go` |
| error | `7040002: 更新虚拟机错误` | errcode-table | `linuxs/vdc-services/vmmgrd/pkg/errcode/errorcode.go` |
| error | `7040003: 调用userd服务出错` | errcode-table | `linuxs/vdc-services/vmmgrd/pkg/errcode/errorcode.go` |
| error | `7040004: 删除虚拟机出错` | errcode-table | `linuxs/vdc-services/vmmgrd/pkg/errcode/errorcode.go` |
| error | `7040005: 查询连接信息出错` | errcode-table | `linuxs/vdc-services/vmmgrd/pkg/errcode/errorcode.go` |
| error | `7040006: 任务已取消` | errcode-table | `linuxs/vdc-services/vmmgrd/pkg/errcode/errorcode.go` |
| error | `7040007: 任务已失败` | errcode-table | `linuxs/vdc-services/vmmgrd/pkg/errcode/errorcode.go` |
| error | `7040008: 获取任务中间数据出错` | errcode-table | `linuxs/vdc-services/vmmgrd/pkg/errcode/errorcode.go` |
| error | `7040009: 更新任务中间数据出错` | errcode-table | `linuxs/vdc-services/vmmgrd/pkg/errcode/errorcode.go` |
| error | `7040010: 获取任务失败` | errcode-table | `linuxs/vdc-services/vmmgrd/pkg/errcode/errorcode.go` |
| error | `7040011: 任务元数据转换失败` | errcode-table | `linuxs/vdc-services/vmmgrd/pkg/errcode/errorcode.go` |
| error | `7040012: 任务状态非法` | errcode-table | `linuxs/vdc-services/vmmgrd/pkg/errcode/errorcode.go` |
| error | `7040013: 查询虚拟机数据失败` | errcode-table | `linuxs/vdc-services/vmmgrd/pkg/errcode/errorcode.go` |
| error | `7040014: 模板版本不存在` | errcode-table | `linuxs/vdc-services/vmmgrd/pkg/errcode/errorcode.go` |
| error | `7040015: 虚拟磁盘id格式错误` | errcode-table | `linuxs/vdc-services/vmmgrd/pkg/errcode/errorcode.go` |
| error | `7040016: 模板不存在` | errcode-table | `linuxs/vdc-services/vmmgrd/pkg/errcode/errorcode.go` |
| error | `7040017: 重试达到限制` | errcode-table | `linuxs/vdc-services/vmmgrd/pkg/errcode/errorcode.go` |
| error | `7040018: 创建任务失败` | errcode-table | `linuxs/vdc-services/vmmgrd/pkg/errcode/errorcode.go` |

## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| 设置ip.*(fail|失败|error) | linux 虚拟机设置 IP 失败（路径①） | 查 VMToolsAgentAPI 权限/网卡名/元数据格式 |
| get_guest_ip4_mac_address failed! | 采集 IPv4/MAC 失败（路径②） | 查网卡状态/权限 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2025022700670 | 桌面云纳管工作站网卡识别有问题，无法远程，需要协助【在现场】 | 1、电脑有两张网卡，两个网卡都配置了默认网关，导致冲突 | 1、去掉一条默认路由 |
| Q2024082900231 | 用户接入提示资源初始化失败需要协助处理当前测试几个用户反馈都有异常 | VDC上配置了多个外网映射地址，将异常的地址删除后解决 | VDC上配置了多个外网映射地址，将异常的地址删除后解决 |

## 六、排障步骤（本端）

> **操作流程是跟着「具体问题」走的，不是跟着业务走的。** 同一业务下不同问题，步骤完全不同。
> 因此本章组织方式是：**先定位到具体问题（候选根因），再执行该问题专有的操作流程**——
> 每条候选根因都带自己的分步操作（命令 + 预期），不同候选不共用流程。
> 依据：`SKILL-conventions.md §0.2`；候选与其专有流程见本 SKILL 的 `*-cause-catalog.md`。

### 6.1 前置确认（先做，30 秒内能完成）

- 确认问题发生在 **Linux 虚拟机** 内（本业务升级对象是虚拟机内 agent，与终端无关）；确认已满足本业务的适用前提（版本/授权/硬件能力，
  见 `SKILL.md`「不适用」与「限制」）。
- 若前提不满足（如功能未授权、机型不支持），**直接判定为不支持**，回 `vdi/KB/routing/problem-skill-map.md` 重新路由，
  不要在不适用的环境上继续排查。

### 6.2 定位问题 → 分派到对应候选的操作流程

**不要跳过定位直接动手**。按下面三步把现象收敛到一条候选根因，再执行该候选专有的操作流程：

1. **看现象特征**：把用户描述与本端「一、本端实现流程」的阶段对号（例如卡在连接？卡在解码？画面糊？）。
2. **取日志锚点**：用本端「三、关键日志」里的关键字在日志中检索，命中哪条规则就是哪条候选
   （用 support_search / support_read 回读原文核对；不执行本地脚本）。
3. **执行该候选的操作流程**：打开 `references/agent-setip-cause-catalog.md`，找到对应候选编号，按其中
   **「操作流程（本候选专有，按序执行）」** 表逐条执行——那里的命令、预期、失败分支是本问题专属的。

> **本端通用前置步骤**（任何候选都先做这几项，做完再进候选专有流程）：

1. 先分流：问「linux 虚拟机里 IP 不对」（路径①）还是「VDC 显示 IP 不对」（路径②）。
2. 路径① → 查 linux 虚拟机 `VMToolsAgentAPI/app.log` 的「设置ip」记录。
3. 路径① → 确认 VMP 已写入元数据（否则虚拟机内怎么查都无效）。
4. 路径② → 查 `vdagent.log` 通道是否活、`AGENT_CHECK_RESULT_OK` 是否成立。
5. **linux 虚拟机不走 `SfSysPrep`，终端也不参与本业务**。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 本业务不直接涉及画质/帧率/协议/带宽调优；若现象与这些相关，见 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`VMToolsAgentAPI/app.log`、`vdagent.log`。 优先取故障时间点前后 10 分钟的完整日志。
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

- **linux 虚拟机走 `VMToolsAgentAPI`（`app.log`「设置ip」），不是 `SfSysPrep`**——按 `SfSysPrep` 找必然 0 命中。
- **本业务与终端无关**；路径②的请求-应答在 VDC/宿主与虚拟机 `vdagent` 之间。
- **`get_guest_ip4_mac_address` 只采 IPv4 + MAC**，IPv6 取不到不是 bug。

