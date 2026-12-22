# §4.14 vdi-appcontrol — Windows 客户端（`windows`）端知识

## 一、本端实现流程

**本地 PC 验证分层 → 逐层排除软件自身/OS/杀软 → 查 VDC 策略命中 → 查客户端生效 → 按粒度处置**

```
open app -> app self (multi-instance/encrypt/license)
  -> os (uac/applocker/perm)
  -> av/edr
  -> vdc app-control policy (user/group/terminal/time/path)
  -> guest client applied? (start/feature/network level)
```



## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `管控客户端` | 虚拟机内 | C:\sflogs\agent | **策略接收与生效** |
| `VDC 策略引擎` | vdc | VDC 策略配置/下发 | **命中的根源** |
| `procexp` | 排障工具 | - | **确认真实进程名与路径** |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| VDC 应用管控策略 | 策略条目 / 用户组 / 时间 | **是否配置并命中** |
| 虚拟机内客户端日志 | policy / apply / block | **策略是否已生效、是否拦截** |
| Windows 事件日志 | AppLocker / UAC | OS 层拦截证据 |


### 代码命中的关键日志

`依据` 列 **kw** 表示流程文档的检索关键字与源码字面量一致，可直接 grep；**dir** 表示取自该业务模块目录。

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
|  | `curl_perform_multi_exec param err.` | src-grep | `wins/xcross/efs/src/curl_perform.c` |
|  | `read multifragMaxRequestSize %d` | src-grep | `wins/xcross/ngs/libngs/freerdp/libfreerdp/core/capabilities.c` |
|  | `write multifragMaxRequestSize %d` | src-grep | `wins/xcross/ngs/libngs/freerdp/libfreerdp/core/capabilities.c` |
|  | `multiple target not supported` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SfSpiceSession/x11/platform.cpp` |
|  | `encry_data_len:%d is not 2 Integer multiple!` | src-grep | `wins/x86/vRemoteApp/RemoteAppCommon/ad_proxy.c` |
|  | `[multisession]multisession exit %d` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SfSpiceSession/windows/main.cpp` |
|  | `[multisession]recv WM_AUTOTEST_SWITCH_SESSION` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SfSpiceSession/windows/red_window.cpp` |
|  | `[multisession] recv WM_SESSION_NAVBAR_RESTART:0x%x` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SfSpiceSession/windows/red_window.cpp` |
|  | `[multisession]WM_AUTOTEST_GET_CURRENT resId:%d` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SfSpiceSession/windows/AutoTest.cpp` |
|  | `[multisession]WM_AUTOTEST_GET_PROCID procId:%d` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SfSpiceSession/windows/AutoTest.cpp` |

### 代码命中的异常日志

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
|  | `curl_multi_add_handle failed, curl_err:%d` | src-grep | `wins/xcross/efs/src/curl_perform.c` |
|  | `curl_multi_init failed.` | src-grep | `wins/xcross/efs/src/curl_perform.c` |
|  | `Wait for multiple objects failed!!! %d` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SangforGNavBar/main.cpp` |
|  | `failed to fix mp2v sample(Elecard MPEG demultiplexer)` | src-grep | `wins/xcross/ngs/libnvc/mmr/tsmf_player/tsmf_player.c` |
|  | `Wait for multiple object fail, dwRet=%lu.` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/libdualstream/H264Decoder.cpp` |
|  | `Wait for multiple object fail, dwRet = %lu.` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/libsrapcPlugin/libdualstream/DealDualStream.cpp` |
|  | `[multisession]AttachConsole failed:%d` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SfSpiceSession/windows/main.cpp` |
|  | `[multisession] set time failed!` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SfSpiceSession/windows/red_window.cpp` |
|  | `[multisession] Set foreground window failed!` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SfSpiceSession/windows/red_window.cpp` |
|  | `[multisession]RegisterClassEx autotest failed!` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SfSpiceSession/windows/AutoTest.cpp` |
|  | `[multisession]FindRemoteAppWin failed!` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SfSpiceSession/windows/AutoTest.cpp` |
|  | `[multisession] FindRemoteAppWin failed!` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SfSpiceSession/windows/AutoTest.cpp` |
|  | `[multisession]StartAutoTest failed!` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SfSpiceSession/windows/AutoTest.cpp` |
|  | `[multisession]CreateWindow autotest failed!` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SfSpiceSession/windows/AutoTest.cpp` |

## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| 本地 PC 也不能用 | **与 VDI 无关** | 查软件自身/授权/OS/杀软 |
| 本地能用、虚拟机不能用 | 进入 VDI 侧排查 | 查 VDC 策略与客户端生效 |
| 临时退出杀软后可用 | **杀软/EDR 拦截** | 加信任/排除项，按安全基线确认 |
| 软件能开但无法复制/打印 | **功能级管控** | 查功能级策略项，不要按启动禁止排查 |
| 策略已配但不拦 | 进程名/路径不匹配或未生效 | procexp 确认真实进程名；确认客户端已应用 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| 36707 | 【aDesk】虚拟机设置了应用管控，只设置了允许运行微信、QQ等（没有允许atrust），但是发现atrust程序能运行 | 应用管控默认会放通深信服的程序运行，这个是产品设计逻辑 | 应用管控默认会放通深信服的程序运行，这个是产品设计逻辑，客户想禁用atrust，从网络层面限制访问零信任 |
| 27333 | 【aDesk】应用管控配置不全导致业务软件异常 | 业务软件可能会调用子进程，使用应用管控只允许某款软件运行时，要放行其子进程 | 应用管控配置时，除了本进程，也要放行其子进程 |
| 27291 | 【aDesk】模板虚拟机内安装软件时提示系统管理员已阻止这个应用 | 该模板虚拟机可能是由虚拟机转换而来，虚拟机内原有应用管控策略，需要手动删除并更新组策略 | 手动删除应用管控规则，并更新组策略 |

## 六、排障步骤（本端）

> **操作流程是跟着「具体问题」走的，不是跟着业务走的。** 同一业务下不同问题，步骤完全不同。
> 因此本章组织方式是：**先定位到具体问题（候选根因），再执行该问题专有的操作流程**——
> 每条候选根因都带自己的分步操作（命令 + 预期），不同候选不共用流程。
> 依据：`SKILL-conventions.md §0.2`；候选与其专有流程见本 SKILL 的 `*-cause-catalog.md`。

### 6.1 前置确认（先做，30 秒内能完成）

- 确认终端类型为 `windows`（Windows 客户端）；确认已满足本业务的适用前提（版本/授权/硬件能力，
  见 `SKILL.md`「不适用」与「限制」）。
- 若前提不满足（如功能未授权、机型不支持），**直接判定为不支持**，回 `vdi/KB/routing/problem-skill-map.md` 重新路由，
  不要在不适用的环境上继续排查。

### 6.2 定位问题 → 分派到对应候选的操作流程

**不要跳过定位直接动手**。按下面三步把现象收敛到一条候选根因，再执行该候选专有的操作流程：

1. **看现象特征**：把用户描述与本端「一、本端实现流程」的阶段对号（例如卡在连接？卡在解码？画面糊？）。
2. **取日志锚点**：用本端「三、关键日志」里的关键字在日志中检索，命中哪条规则就是哪条候选
   （用 support_search / support_read 回读原文核对；不执行本地脚本）。
3. **执行该候选的操作流程**：打开 `references/vdi-appcontrol-cause-catalog.md`，找到对应候选编号，按其中
   **「操作流程（本候选专有，按序执行）」** 表逐条执行——那里的命令、预期、失败分支是本问题专属的。

> **本端通用前置步骤**（任何候选都先做这几项，做完再进候选专有流程）：

1. **本地物理 PC 上试同一软件**：不能用 → 与 VDI 无关。
2. 排除**软件自身**（多开/加密/License 绑定）与 **OS 层**（UAC/AppLocker/权限）。
3. **临时退出杀软/EDR** 复测，排除第三层。
4. 查 **VDC 应用管控策略**：是否有该软件条目、是否命中该 **用户/用户组/终端/时间**。
5. 用 **procexp** 确认真实**进程名与路径**，与策略条目比对（注意 64 位/32 位路径）。
6. 确认**虚拟机内管控客户端已生效**（必要时重新登录/重启虚拟机）。
7. 区分**管控粒度**：启动级 / 功能级 / 网络级，按对应项调整。
8. 以上无法定位 → 附策略截图、进程名路径、客户端日志交研发。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 本业务不直接涉及画质/帧率/协议/带宽调优；若现象与这些相关，见 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`VDC 应用管控策略`、`虚拟机内客户端日志`、`Windows 事件日志`。 优先取故障时间点前后 10 分钟的完整日志。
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

- **先证明是不是 VDI 的问题**，本地 PC 一试就分开。
- **杀软/EDR 常被误判为应用管控**。
- **每款软件是独立条目**，别用「另一个能用」排除。
- **进程名必须实测**，64 位路径最容易配错。
- **下发 ≠ 生效**，功能级 ≠ 启动级。

