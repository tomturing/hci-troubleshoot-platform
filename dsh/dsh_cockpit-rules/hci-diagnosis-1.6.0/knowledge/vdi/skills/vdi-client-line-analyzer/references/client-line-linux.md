# §1.1 client-line — Linux 客户端（`linux`）端知识

## 一、本端实现流程

选路在 `vdi_local_client` 内完成（`remotewebrequester`/`localwebrequester`），是本端选路**唯一入口**；`vdi_client` 侧看不到选路过程。

```
linux::vdi_local_client 读多线路配置
  -> remotewebrequester 逐线路请求预认证接口
  -> vdc::mod_twf_cluster 接入
  -> 记录可用线路供认证复用
```

**本端调用链**：

```
linux::vdi_local_client 取线路 -> remotewebrequester 请求预认证 -> vdc::mod_twf_cluster
   linux::vdi_local_client 记录可用线路
```

**报文流向与关键步骤**：

- linux 的选路在 `vdi_local_client` 内完成（`remotewebrequester.cpp` / `localwebrequester.cpp`）。这是本端选路的唯一入口，`vdi_client` 侧看不到选路过程。
- linux::vdi_local_client 读取多线路配置
- linux::vdi_local_client（remotewebrequester） 逐线路请求预认证接口
- ▶ vdc::mod_twf_cluster 对端接入
- linux::vdi_local_client 记录可用线路，供后续认证复用


## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `vdi_local_client` | vdi-linux-client/src/vdi_local_client | vdi_login_client.log | 选路唯一入口 |
| `vdi_client` | vdi-linux-client/src/vdi_client | vdi_client.log | 后台服务（无选路过程） |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| vdi_login_client.log | remotewebrequester / localwebrequester | 远端/本地请求 |
| vdi_login_client.log | SelectLine / line | 选路过程 [待确认] |

### 真实日志行与检索关键字

| 日志文件 | 关键字 | 含义 / 注意 |
|---|---|---|
| `vdi_login_client.log` | `remotewebrequester` / `localwebrequester` | 远端/本地请求 |
| `vdi_login_client.log` | `SelectLine` / `line` | 选路过程 [待确认] |

### 代码命中的关键日志

`依据` 列 **kw** 表示流程文档的检索关键字与源码字面量一致，可直接 grep；**dir** 表示取自该业务模块目录。

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
| I | `The cert is out deadline.` | kw | `vdi-linux-client/src/vdi_local_client/ukey_auth/skfapi/src/skf_base.cpp` |
| I | `X509_NAME_oneline failed` | kw | `vdi-linux-client/src/vdi_local_client/ukey_auth/skfapi/src/skf_base.cpp` |

### 代码命中的异常日志

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
| E | `[main] parse cmd line failed` | kw | `vdi-linux-client/src/vdi_client/src/main.cpp` |
| E | `new mTitleLineEdit failed.` | kw | `vdi-linux-client/src/vdi_tray/AdeskDialog.cpp` |
| E | `X509_NAME_oneline failed` | kw | `vdi-linux-client/src/vdi_local_client/ukey_auth/skfapi/src/skf_base.cpp` |
| E | `X509_NAME_oneline failed` | kw | `vdi-linux-client/src/vdi_local_client/ukey_auth/skfapi/src/skf_base.cpp` |

## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| 登录超时 | 网络不通或 VDC 端口未开放 | `nc -vz <ip> <port>` 或 `curl -k https://<ip>:<port>/` 验连通 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026091100259 | Linux 客户端（银河麒麟 Kylin V10 SP1 x86_64）接入 Windows 虚拟机后，出现闪退（vdi_session 进程崩溃，画面退出） | vdi_session 渲染线程调用兆芯 ZX C-1080 cx4 GPU 用户态驱动进行首帧 OpenGL/EGL 绘制（glTexImage2D/glDrawElements/eglSwapBuffers）时，驱动内触发 SIGSEGV 段错误（非法地址 CR2=0x10246），进程崩溃导致接入的虚拟机闪退。 - **根本原因**：兆芯 cx4 用户态图形驱动（`cx4_dri.so` / `libcx4keinterface_ | 1：根因1/2；2：根因1；3：根因1；4：根因1/2；5：根因4（USB 独立面）；日志锚点：`SIGSEGV`、`cx4_dri.so`、`libcx4keinterface_v2.so.0`、`_is_software_render_active=0`；可靠度 95% |
| Q2026091500355 | Linux 客户端接入 Windows 虚拟机独享桌面后一段时间（5秒~数十秒）无条件自动退回到登录界面；vdi_session 进程反复拉起后退出（进程 45641@09:52:47→09:52:52，进程 46012@09:55:49→09:56:36），期间 vdi_session 自身崩溃（bugreport 目录 09:54 core）。 | 对端（服务端-链路侧）对全部 SPICE TCP 通道同时复位（`srap_tcp recv failed, disconnected by remote server`，error 15=ECONNRESET）→ main 通道抛 `DisconnectedException` → 会话销毁 → 客户端自动退回登录界面；接入用户固定（c00074），每次接入后 5~47 秒即断，故表现为"无条件自动退回登录界面"。**注：本现场仅有客 | 1：根因 1（服务端/链路重置 SPICE，上游未闭环）；2：根因 2（客户端 teardown 期并发 UAF——InputsChannel 输入分发链，**崩溃落点·主**）；3：根因 2（客户端 teardown 期并发 UAF——水印渲染路径，**并发背景缺陷·辅**）；4：根因 1（缓解）；5：根因 2（规避/缓解，可选）；日志锚点：`srap_tcp recv failed, disconnected by remote s |
| Q2026102300679 | Linux 客户端（UOS 台式机，SN 9LXABDBE83，IP 10.30.219.180）接入 win10 22H2 企业版虚拟机资源（资源 id 251，VM XX-YFDESK-0065，账号 c_xiayu）后会话闪退，返回资源列表界面；反复接入反复闪退。 | 补充验证（ReportEvaluator C 级触发一轮补充验证）已收敛机制，本版为统一后的最终根因表述。 - **直接原因**：客户端 `vdi_session` 进程在重连后进入 MIX264（H.264）解码渲染路径时，`libmix264clnt.so::mix264_do_slider_intialize + 0x38` 访问非法内存触发 SIGSEGV（exit 139，CR2=0x10212/0x10283/0x10293 | 1：根本原因（C：745 行句柄错传 → B：`_mix_cm` UAF）；2：触发条件（协议切换 A）；3：直接原因（MIX264 解码库边界）；4：直接原因（反复重连崩溃循环）；5：触发条件（断线诱因）；日志锚点：`vdi_session`、`libmix264clnt.so::mix264_do_slider_intialize + 0x38`、`SIGSEGV`、`sdxc_service`；可靠度 80% |
| Q2026061001373 | 盒子使用很卡慢，替换后正常需要评估走返修 | 由于网络存在异常（丢包率高），导致盒子CPU处理瓶颈，出现VDC连接异常 | 客户网络质量差，督促客户解决网络质量： 交换机： 1，开广播抑制/ARP抑制/风暴控制 2，划分VLAN/VXLAN/端口隔离 vdc协议调优： 1，换用HEDC/SDT协议 历史案例 |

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
3. **执行该候选的操作流程**：打开 `references/client-line-cause-catalog.md`，找到对应候选编号，按其中
   **「操作流程（本候选专有，按序执行）」** 表逐条执行——那里的命令、预期、失败分支是本问题专属的。

> **本端通用前置步骤**（任何候选都先做这几项，做完再进候选专有流程）：

1. 只看 `vdi_login_client.log`；`vdi_client.log` 里没有选路过程。
2. `nc -vz <ip> <port>` / `curl -k https://<ip>:<port>/` 验端口。
3. 选路异常若日志看不出线路尝试，用 `vdi_tool` 做 socket 诊断。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 本业务不直接涉及画质/帧率/协议/带宽调优；若现象与这些相关，见 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`vdi_login_client.log`。 优先取故障时间点前后 10 分钟的完整日志。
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

- **`vdi_local_client` 是选路唯一入口，`vdi_client` 侧看不到选路过程**；`SelectLine` 字面量未验证。

