# §6.6 agent-update — Linux 虚拟机 知识

## 一、本端实现流程

**升级同样发生在 Linux 虚拟机内，与终端无关**，机制与 Windows 虚拟机**完全不同**：
1. VDC 下发升级通知 → 虚拟机内 `spice-vdagent` 由 `vdagentd-vdictrl` 收到 → 开始下载升级包。
2. 下载阶段显示进度（`vdprogressbar` Qt 进度条）；下载完成后进入 **`update_tray`**。
3. **`update_tray` 需要用户确认**（托盘提示）→ 确认后执行安装 → 安装完成提示重启。
4. 整个下载/安装/重启都在虚拟机内完成；**没有 `VDAgentUpdate.exe`、没有注册表**（那些是 Windows 虚拟机专属）。
5. 进度与结果经 `vdagentd-vdictrl` 通道回传 VDC，VDC 侧对应 `VM_AGENT_UPDATE(16)` / `VM_AGENT_UPDATE_FAIL(19)`。
**升级状态（四态）**：下载中 → 准备升级 → 升级失败 / 重启提示。
**日志位置**：虚拟机内 `usr/local/sangfor/vdi/log/system.log`（**不是 `VDAgent.log`**；`update_tray` 与 `vdagentd-vdictrl` 的升级输出都进 `system.log`）。与 Windows 虚拟机把日志放在**宿主侧 `vmtools/Sfp2v/Log/`** 完全不同——**Linux 虚拟机在虚拟机内取日志，不需要去宿主机**。
**已知事实**：升级过程中若虚拟机关机，会导致升级失败，`system.log` 会出现升级中断记录。

```
VDC 下发通知 -> VM spice-vdagent(vdagentd-vdictrl) 收包
  -> 下载(进度: vdprogressbar) -> update_tray 托盘提示
  -> 用户确认 -> 安装 -> 重启提示
  -> vdagentd-vdictrl 回传 -> VDC VM_AGENT_UPDATE(16) / VM_AGENT_UPDATE_FAIL(19)
  ※ 四态: 下载中 / 准备升级 / 升级失败 / 重启提示
  ※ 日志: 虚拟机内 usr/local/sangfor/vdi/log/system.log（非 VDAgent.log）
  ※ 知识库: references/agent-platform-linux.md（§3 组件 / §6 Agent升级 / §8 日志）
```



## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `spice-vdagent` | <rcserver代码路径>/spice-vdagent-0.17.0 | usr/local/sangfor/vdi/log/system.log | Linux VDAgent 核心模块；升级下载、安装、重启提示的主体 |
| `vdagentd-vdictrl` | <rcserver代码路径>/spice-vdagent-0.17.0（`src/vdagentd-vdictrl.c`） | usr/local/sangfor/vdi/log/system.log | **与 VDC 通信：收升级通知、回传进度/结果** |
| `update_tray` | <rcserver代码路径>/spice-vdagent-0.17.0 | usr/local/sangfor/vdi/log/system.log | **托盘提示与用户确认环节；升级状态机在此** |
| `vdprogressbar` | <rcserver代码路径>/spice-vdagent-0.17.0 | usr/local/sangfor/vdi/log/system.log | 下载/安装进度条（Qt） |
| `notify-vmp-agent-status` | <rcserver代码路径>/notify-vmp-agent-status | usr/local/sangfor/vdi/log/system.log | 向 VMP/HCI 通知 agent 安装状态（安装成功/卸载） |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| usr/local/sangfor/vdi/log/system.log | `update_tray`（升级 TAG） | **升级状态机与用户确认、安装结果** |
| usr/local/sangfor/vdi/log/system.log | `vdictrl_run` / `vdagentd-vdictrl` | **与 VDC 的升级通知接收与进度回传** |
| usr/local/sangfor/vdi/log/VDAgent.log | `[VDAgent] [INFO]` 启动记录 | 升级重启后 agent 是否真正拉起（日志格式：`[时间] [TAG] [级别] [pid:tid][文件:行号] [函数] 内容`） |



## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| `system.log` 出现升级中断记录 | **升级过程中虚拟机关机/重启，导致升级中断** | 确认故障时间段内是否有关机/重启；重新下发升级并保持虚拟机开机 |
| 停在「准备升级」且无安装记录 | **`update_tray` 在等用户确认，用户没点确认**（本平台特有环节） | 到虚拟机托盘确认是否弹出升级提示；确认后才会安装 |
| 升级完成但 `VDAgent.log` 无新版本启动记录 | **装完但未重启，仍跑旧版本** | 按提示重启虚拟机后核对版本 |
| VDC 长期停在 `VM_AGENT_UPDATE(16)` | **虚拟机侧未回传结果** | 查 `system.log` 的 `vdictrl_run` 通道是否正常，再查下载是否卡住 |
| VDC 显示 `VM_AGENT_UPDATE_FAIL(19)` | **失败终态，不自愈** | 到虚拟机 `system.log` 取升级失败原因后重新下发 |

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

- 确认问题发生在 **Linux 虚拟机** 内（本业务升级对象是虚拟机内 agent，与终端无关）；确认已满足本业务的适用前提（版本/授权/硬件能力，
  见 `SKILL.md`「不适用」与「限制」）。
- 若前提不满足（如功能未授权、机型不支持），**直接判定为不支持**，回 `vdi/KB/routing/problem-skill-map.md` 重新路由，
  不要在不适用的环境上继续排查。

### 6.2 定位问题 → 分派到对应候选的操作流程

**不要跳过定位直接动手**。按下面三步把现象收敛到一条候选根因，再执行该候选专有的操作流程：

1. **看现象特征**：把用户描述与本端「一、本端实现流程」的阶段对号（例如卡在连接？卡在解码？画面糊？）。
2. **取日志锚点**：用本端「三、关键日志」里的关键字在日志中检索，命中哪条规则就是哪条候选
   （用 support_search / support_read 回读原文核对；不执行本地脚本）。
3. **执行该候选的操作流程**：打开 `references/agent-update-cause-catalog.md`，找到对应候选编号，按其中
   **「操作流程（本候选专有，按序执行）」** 表逐条执行——那里的命令、预期、失败分支是本问题专属的。

> **本端通用前置步骤**（任何候选都先做这几项，做完再进候选专有流程）：

1. **先确认是 Linux 虚拟机**（Windows 虚拟机的机制不适用：无 `VDAgentUpdate.exe`、无注册表、日志不在宿主侧）。
2. 到**虚拟机内** `usr/local/sangfor/vdi/log/system.log` 找 `update_tray` 与 `vdictrl_run` 记录（**不要只查 `VDAgent.log`**）。
3. 若停在「准备升级」→ 确认**托盘升级提示是否被用户确认**，这是 Linux 虚拟机特有的卡点。
4. 检查故障时间段内虚拟机是否被关机/重启——这是已知的升级中断原因。
5. 升级“完成”但仍报旧版本 → 查 `VDAgent.log` 确认 agent 是否重启生效。
6. **以虚拟机内实际 agent 版本验收**。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 本业务不直接涉及画质/帧率/协议/带宽调优；若现象与这些相关，见 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`usr/local/sangfor/vdi/log/system.log`、`usr/local/sangfor/vdi/log/VDAgent.log`。 优先取故障时间点前后 10 分钟的完整日志。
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

- **不要在 Windows 虚拟机的路径里找 Linux 虚拟机的日志**（`SFLogs/SYSTEM/`、`vmtools/Sfp2v/Log/` 都是 Windows 虚拟机专属）。
- **不要在宿主机上找 Linux 虚拟机的升级日志**：它在虚拟机内 `usr/local/sangfor/vdi/log/system.log`。
- **升级日志在 `system.log` 而不是 `VDAgent.log`**，只查后者会误以为没升级。
- **停「准备升级」要先怀疑用户没确认**，而不是先怀疑包坏了。
- **升级窗口内关机 = 已知失败原因**，不是“升级本身有 bug”。
- **不得套用 Windows 虚拟机的四状态码（0/1/2/3）**：Linux 虚拟机是「下载中 / 准备升级 / 升级失败 / 重启提示」四态，与 Windows 不是一回事。

