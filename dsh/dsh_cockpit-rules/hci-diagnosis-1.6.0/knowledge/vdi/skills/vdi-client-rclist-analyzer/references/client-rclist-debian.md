# §2.1 client-rclist — Debian 瘦终端（`debian`）端知识

## 一、本端实现流程

`adesk-ec` 认证成功后进资源页，请求 `/por/rclist.csp?type=cs`（UDM 走 `udm_get_rclist`）。**本端不过滤协议 2.0（sbc2/SDX）资源**，由 `--rctype` 透传给 spicec。

```
debian::adesk-ec 认证成功 → 资源页
  -> /por/rclist.csp?type=cs（UDM: udm_get_rclist）
  -> 渲染（sbc2 资源透传 spicec，不过滤）
```

**本端调用链**：

```
debian::adesk-ec → ▶ vdc::rclist → debian::adesk-client `vdesktop -q` → ▶ vdc::conf_data_servlet 配置 → 写 conf.xml → 拉起 spicec
```

**报文流向与关键步骤**：

- debian::adesk-ec 认证成功 → 资源页
- → ▶ vdc::rclist `/por/rclist.csp?type=cs`（UDM：▶ vdc::udm_get_rclist `/por/udm_get_rclist.csp`）
- → debian::adesk-ec 渲染资源页
- → 【点资源】debian::adesk-ec systemcall.queryVDesktop(data)
- → debian::adesk-client vdesktop -q -i <resid> [-t <timeout>] [-n <needstart>]   （systemcall.js）
- → ▶ vdc::conf_data_servlet `/por/conf.csp` 取资源配置（可能 180 秒以上，客户端超时设 620000ms）
- → debian::adesk-ec systemcall.writeConfXMLSync → CONF_USER_XML_PATH
- → debian::adesk-ec systemcall.openVDesktop → 拉起 spicec（§3.5）
- 配置是"外部进程 + 临时文件"传递：`adesk-client` 打到 stdout → `adesk-ec` 收下 → `writeConfXMLSync` 落盘 → spicec 用 `--desktop-conf-file`/`--user-conf-file` 读回。"配置没生效"看 conf.xml 的内容与 mtime。
- `queryVDesktop` 的超时是 620000ms（约 10.3 分钟），注释按 TD2023110100098 定。"点资源转圈几分钟"在本端可能完全正常。


## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `adesk-ec` | debians/EasyConnect_x86/adesk-ec | system.log | 资源请求与渲染 |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| system.log | [sendCMD] adesk-ec socket recive singal | 通用信令 |
| system.log | CONF_USER_XML_PATH / RESOLUTE_XML | 配置/资源 XML 内容与时间戳 |

### 样例日志（原样，含时间戳与 pid:tid）

```
4月 11 21:14:11 adesk adesk-ec[2000]: <log> [nodemain.js] [sendCMD] adesk-ec socket recive singal, ...
```


## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| 资源页空/少条目 | VDC 侧资源隐藏/属性不符 | 取 `/por/rclist.csp` 原始 XML 对比（Q2024092601871） |
| 点资源转圈数分钟 | adesk-client -q 等 VDC 配置，超时 620 秒 | 等满 10 分钟再判定；查 VDC 配置接口耗时（33632） |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026090700897 | 4 台 Debian 瘦终端登录用户后一直卡在"资源加载列表 99%"，无报错；重启虚拟机、重启盒子均无法恢复；PC 客户端登录正常，仅盒子接入异常 | 10.10.99.50 从盒子静态网络（10.10.6.0/24，网关 10.10.6.1）**网络层不可达（EHOSTUNREACH），connect 10.10.99.50:443 失败** → 登录选路反复失败（select url failed / selecturl is null / hellostatus=0）→ 二次预登录 → VDC 会话反复拆除重建（connect-to-vdc off → spicec_exit → | 1：根本原因；2：根本原因+子因 H3；3：直接原因 H4；4：现象层；5：根本原因（机制）；6：子因 H2；日志锚点：`selecturl`、`VDIADDR`、`checkCenterAddrValid/vdc.conf host`、`ec init isecstart=true`；可靠度 80% |
| Q2026091000698 | 盒子接入 windows 虚拟机一直卡在"正在获取配置"，无法进入桌面 | 服务端目标 windows 虚拟机及其所在 VMP 处于离线/停机状态（初始 2 次 `status:7`=虚拟机关机，后续 138 次 `VDI_QUERY_STATE_OFFLINE(0x05)`=所在 VMP 离线），VDC 在每次配置回复中持续回填该异常状态；终端 pid 1403 全程存活、配置查询/收发正常（`error:RAPP_ERROR_EOK`），因无可用 VM 故 SPICE(TGS) 会话无法建立，触发"正在获取 | 1：直接/根本原因（服务端 VM/VMP 离线）；2：直接/根本原因（VM 关机未拉起）；3：根本原因终端化（服务端侧取证）；4：环境背景（ROM 缺陷：libsad 缺失 + 历史崩溃）；5：缺陷(可选，研发侧)；日志锚点：`status:7`、`VDI_QUERY_STATE_OFFLINE(0x05)`、`error:RAPP_ERROR_EOK`、`com.sangfor.vpn.client.thinec`；可靠度 88% |
| Q2026041700704 | 多台胖终端开机后反馈提示更新，影响使用 | 1，网络原因导致获取的os列表为空2，客户端本地磁盘满 | 1、产品专有模式下出现镜像丢失，属于已知缺陷。当前有规避包解决。打补丁包解决 |

## 六、排障步骤（本端）

> **操作流程是跟着「具体问题」走的，不是跟着业务走的。** 同一业务下不同问题，步骤完全不同。
> 因此本章组织方式是：**先定位到具体问题（候选根因），再执行该问题专有的操作流程**——
> 每条候选根因都带自己的分步操作（命令 + 预期），不同候选不共用流程。
> 依据：`SKILL-conventions.md §0.2`；候选与其专有流程见本 SKILL 的 `*-cause-catalog.md`。

### 6.1 前置确认（先做，30 秒内能完成）

- 确认终端类型为 `debian`（Debian 瘦终端）；确认已满足本业务的适用前提（版本/授权/硬件能力，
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

1. 资源页空取原始 XML 对比。
2. 本端支持 sbc2。
3. 点资源超时先确认是否在 620 秒窗口内。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 本业务不直接涉及画质/帧率/协议/带宽调优；若现象与这些相关，见 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`system.log`。 优先取故障时间点前后 10 分钟的完整日志。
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

- **不过滤 sbc2 资源**（与 android 不同）。

