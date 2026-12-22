# §1.1 client-line — macOS 客户端（`mac`）端知识

## 一、本端实现流程

选路发生在 `SangforVDIClient` 启动阶段，选定后由 `CSAgent` 承载实际 HTTP/长连接。形态是“按配置优先级连接”，**没有 windows 那样的并发探测写集合**。

```
mac::SangforVDIClient 读多线路配置（/por/config.csp 或用户填写）
  -> 逐线路尝试连接（多网卡 en0/en11 选出口）
  -> vdc::mod_twf_cluster 接入
  -> mac::CSAgent 以选中线路作为 /por/* base URL
```

**本端调用链**：

```
mac::SangforVDIClient 取线路配置 -> mac::SangforVDIClient 尝试连接 -> vdc::mod_twf_cluster 接入
   mac::CSAgent 绑定 base URL
```

**报文流向与关键步骤**：

- mac 的选路发生在 `SangforVDIClient` 启动阶段，选定后由 `CSAgent` 承载实际的 HTTP/长连接。本端的选路形态是"按配置优先级连接"，日志里没有并发探测的写集合可看。
- mac::SangforVDIClient 读取多线路配置（▶ vdc::config_servlet `/por/config.csp` 下发，或用户填写）
- mac::SangforVDIClient 逐线路尝试连接
- ▶ vdc::mod_twf_cluster 对端接入服务
- mac::CSAgent 以选中线路作为后续所有 /por/* 请求的 base URL


## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `SangforVDIClient` | macs/SangforVDIClient | SangforVDIClient.log | 启动选路 |
| `CSAgent` | macs/SangforVDIClient/Sources/Service/CSAgent Service | CSAgent.log | 承载选定线路的连接 |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| SangforVDIClient.log | ip is en0 : / ip is en11 : | 本机网卡枚举（选路前必看，多网卡高发） |
| SangforVDIClient.log | VDI begin to start | 客户端启动 |

### 真实日志行与检索关键字

| 日志文件 | 关键字 | 含义 / 注意 |
|---|---|---|
| `SangforVDIClient.log` | `ip is en0 :` / `ip is en11 :` | 本机网卡枚举（选路前必看，多网卡环境高发） |
| `SangforVDIClient.log` | `VDI begin to start` | 客户端启动 |


## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| 多网卡选中错误出口 | 在多网卡主机上选了不通的网卡 IP | 先确认 `ip is enX` 走哪张网卡，再用 `nc -vz <ip> <port>` 验端口 |
| resolve fail | 域名解析不出 IP（Q2026040700218） | 改 IP 登录或修正 DNS/SSL VPN 配置 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026093000948 | MAC 10.13.6 客户端登录资源（独享桌面/虚拟机）报错，RVLSession 会话进程崩溃，桌面无法建立。 | 动态链接器（dyld）无法解析 `____chkstk_darwin` 符号 —— 客户端随附的 TGS 音频库 `libtgs.dylib`（内嵌 CELT 音频编解码静态库 `libcelt051.a`）引用了该符号，而客户端系统 macOS 10.13.6 的 `/usr/lib/libSystem.B.dylib` 中不存在此符号，dyld 惰性符号绑定失败 → 进程 SIGABRT（`Termination Reason: D | 1：根因：构建打包工具链；2：根因：OS 兼容性（现场规避，来源 Q2026042400690 / Q2026062300132）；3：根因：直接现场恢复；4：待确认项；日志锚点：`____chkstk_darwin`、`libtgs.dylib`、`libcelt051.a`、`/usr/lib/libSystem.B.dylib`；可靠度 95% |
| Q2026102001308 | 客户端无法打开，打开后提示："应用初始化失败，可能是关键服务未启动完成，请稍侯再试！若问题持续存在，请联系管理员！" | postinstall 脚本调用 `sdxc_monitor --install`（`do_install_launch_daemon`）创建 `/Library/LaunchDaemons/com.sangfor.sdxc_monitor.plist` 时失败（std::ofstream 打开文件返回 errno ENOENT，父目录 /Library/LaunchDaemons/ 在该安装/sandbox/系统卷环境下不可定位），导 | 1：根因"直接+根本"（守护服务未建立）；2：根因"根本"（产品脚本缺陷）；3：根因"触发条件"（证书过期）；4：根因"直接"（用户侧恢复）；日志锚点：`sdxc_monitor --install`、`do_install_launch_daemon`、`/Library/LaunchDaemons/com.sangfor.sdxc_monitor.plist`、`/Library/LaunchDaemons/`；可靠度 85% |
| Q2026102001538 | MAC 电脑通过 atrust 使用 VDI 客户端登录资源频繁崩溃（会话建立后几十秒内断开并自动重连，循环发生） | VDI 会话期间 Mac 系统音频子系统不稳定与会话退出/守护重连同窗口伴生，客户端三进程（SangforVDIClient + Interactor + RVLSession）成组退出并由 sdxc 守护自动拉起重连，表现为"登录资源频繁崩溃"。注意：**严格因果方向为强旁证**——因代码层无"音频失败→显式终止会话"路径、且 `0xE00002EE` 仅 1 次，音频更可能经**音频线程 wild crash** 或**守护检活 k | 1：根因 1 音频链路；2：根因 1 系统兼容性；3：根因 3 音频驱动叠加；4：根因 2 守护/重连；日志锚点：`0xE00002EE`、`2003332927('who?')`、`RVLSession.log`、`audio.log`；可靠度 45% |
| Q2026061001373 | 盒子使用很卡慢，替换后正常需要评估走返修 | 由于网络存在异常（丢包率高），导致盒子CPU处理瓶颈，出现VDC连接异常 | 客户网络质量差，督促客户解决网络质量： 交换机： 1，开广播抑制/ARP抑制/风暴控制 2，划分VLAN/VXLAN/端口隔离 vdc协议调优： 1，换用HEDC/SDT协议 历史案例 |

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
3. **执行该候选的操作流程**：打开 `references/client-line-cause-catalog.md`，找到对应候选编号，按其中
   **「操作流程（本候选专有，按序执行）」** 表逐条执行——那里的命令、预期、失败分支是本问题专属的。

> **本端通用前置步骤**（任何候选都先做这几项，做完再进候选专有流程）：

1. 先看 `ip is en0/en11`，确认走了哪张网卡的 IP，多网卡是高频坑。
2. `nc -vz <ip> <port>` 验端口（mac 无 `Test-NetConnection`）。
3. “浏览器能开网页、客户端连不上”属代理问题，不属本业务。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 本业务不直接涉及画质/帧率/协议/带宽调优；若现象与这些相关，见 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`SangforVDIClient.log`。 优先取故障时间点前后 10 分钟的完整日志。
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

- 多网卡 `en0`/`en11` 可能选错出口；选路不依赖 timequery 存活。

