# §1.3 client-certauth — Debian 瘦终端（`debian`）端知识

## 一、本端实现流程

证书认证与用户名认证**共用 `login_auth.csp` 的 `CurAuth` 机制**，无独立进程 / 独立协议。本端日志看不到证书链细节，只能从 `CurAuth` 取值与 VDC 返回码两侧判断。

```
debian::adesk-ec
  -> vdc::httpd /com/PhoneModule.xml
  -> vdc::login_auth_servlet /por/login_auth.csp（CurAuth 区分方式）
  -> Auth XML → 后续认证
```

**本端调用链**：

```
debian::adesk-ec 登录界面 → ▶ vdc::httpd `/com/PhoneModule.xml` + ▶ vdc::login_auth_servlet `/por/login_auth.csp` → ▶ vdc::login_auth_servlet Auth XML → 资源页；TCCM_LOGON 由 debian::adesk-agent 经 ▶ vdc::schannel 单独发给 ▶ vdc::tcmgrd
```

**报文流向与关键步骤**：

- debian::adesk-ec nodemain 起本地界面（Xorg:0 全屏）
- → 用户输入 VDC 地址/账号 → debian::adesk-ec（`nodehttps.js` 发 HTTP 到 ▶ vdc::mod_twf）
- → ▶ vdc::httpd `/com/PhoneModule.xml`（静态资源，软链自 `/sf/share/app-mobile/`）
- → ▶ vdc::login_auth_servlet `/por/login_auth.csp?type=cs&dev=<dev>&ver=<ver>&rd=<rand>`
- → ▶ vdc::login_auth_servlet 回 Auth XML（Result / CurAuth / NextAuth / Note）
- ├─ Result=2 → 下一认证界面（多因子）
- └─ Result=1 → 资源页
- → 认证通过后 debian::adesk-agent 才发 TCCM_LOGON（sess.c）
- 关键实现点：证书认证与用户名认证共用 `login_auth.csp` 的 `CurAuth` 机制，没有独立进程/独立协议。本端日志里看不到证书链细节，只能从 `CurAuth` 取值与 VDC 返回码两侧判断。[INFER]


## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `adesk-ec` | debians/EasyConnect_x86/adesk-ec | system.log | 发起认证（共用 CurAuth） |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| system.log | [sendCMD] adesk-ec socket recive singal | 通用信令（无证书细节） |
| system.log | CurAuth | 认证方式（与用户名共用） |

### 样例日志（原样，含时间戳与 pid:tid）

```
4月 11 21:14:11 adesk adesk-ec[2000]: <log> [nodemain.js] [sendCMD] adesk-ec socket recive singal, {...}
4月 11 21:18:34 adesk adesk-ipconflict[600]: {"result": "non-ipconflict"}
```


## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| 认证失败 | 时间偏差致证书/令牌校验失败（Q2025042702921） | 校准时间，确认 TCCM_TIMEQUERY 生效 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026082800160 | 盒子插着 ukey 开机后首次接入资源，ukey 无法正常使用，需要重新接入资源重新触发映射才能使用（设备 pvid：163c:5489） | 终端 USB 存储加速（usbacc）将该型号 UKey（Watchdata 163c:5489、ExcelSecu 1ea8:d00c）误判为 U 盘类大容量存储设备进入加速路径。由于 `usbredirhost_can_usbacc` 仅依据黑名单判定、未校验设备真实类别，而该型号 UKey 又暴露了 Mass Storage+SCSI+BBB 接口，故在 UsbaccBlackList（USB 存储器加速黑名单）未覆盖的情况下被误 | 配置 USB 存储加速黑名单/acc 名单**：将受影响 UKey 的 PID:VID（至少 `163c:5489` Watchdata、`1ea8:d00c` ExcelSecu，建议同时覆盖同批 `163c:0704`）加入 USB 存储器加速（ACC）黑名单，使其不再进入 usbacc 加速路径，直接走普通 redir 映射。；配置 Reset 名单（中断/缓存非缓存名单）**：结合 C260111570/C260135955 建 |
| Q2026081900883-2 | sbc 1.0 使用远程应用时 ukey 无法识别 | SBC1 会话的 SfDUSB USB 重定向通道（register/request/join 均 Success）中没有可映射的 UKey 设备 record，应用侧自然识别不到 UKey。 - **根本原因**：终端侧（android4 瘦终端）USB 探测/枚举层从未捕获到该 UKey——所有采集窗口内终端 USB 总线上仅有键鼠，UKey 未出现在可映射设备列表中；且终端配置 USB 映射策略未启用（`usb policy is | 1：根因1 + 触发条件（物理插入）；2：根因1 + H1；3：根因2（USB 映射策略未启用）；4：假设5（映射名单）；5：根因1（硬件排除）；日志锚点：`usb policy is not enable`、`usb record is null`；可靠度 77% |
| Q2026091000046 | TLXS0104 用户，安卓盒子接入 SBC1.0。插入 UKey 后 UKey 软件可正常读取到数据，但约 1 分钟后画面显示"会话注销"，客户端会话看似仍在，随后无法接入应用，画面持续全屏黑；不插 UKey 则正常使用。 | SfRemoteAppShell 托盘图标路径 `TrayWndProxy::GetIconDataAndNotifyMainWnd` 以**零超时同步 `SendMessage`** 投递托盘图标消息，UKey 插入触发托盘图标/进程枚举刷新风暴时 Shell 主窗口忙而不处理，该同步调用无限阻塞主线程。 - **根本原因**：SBC1 会话托盘图标通知采用**无超时的同步 SendMessage**（`ShellMsgChannel | 1：根本原因；2：根本原因（放大因素）；3：直接原因（看门狗执行点）；4：验证/取证；5：排查确认项；日志锚点：`TrayWndProxy::GetIconDataAndNotifyMainWnd`、`ShellMsgChannel.cpp`、`::SendMessage`、`RemoteAppDiskMap/ProcessMonitor/RdpRecv`；可靠度 65% |
| Q2026101900517 | 国密 UKey（GASEC GAUKEY，5748:3917）在虚拟机内使用异常——初期虚拟机能识别到设备但看不到证书；配置白名单 + ACC + USB 存储器加速黑名单后，接入时映射正常；但在 VDI 会话不断开的情况下热插拔 UKey，证书识别很慢，需很久才能识别。非国密 UKey 同环境无此现象。 | 热插拔时该 UKey 被以裸 usbredir 存储设备整体重映射进 VM，VM 内需重新执行「存储枚举 + 厂商中间件读证」且无加速通道缓解。 - **根本原因**：国密 UKey「以存储类（08/06/50）单接口承载智能卡」的非标准设计，与客户配置的「USB 存储器加速黑名单」+ NMSD 关闭策略交互，使该设备每次插拔都被排除在存储加速通道之外，只能走无加速、每次重枚举的识别链路。 - **触发条件**：VDI 会话不断开的前提 | 1：根因（H2/H5，来源：历史案例 23282）；2：根因（H2/H5）；3：未闭环环节（H1/H3）；4：伴生机制（H4 旁证）；日志锚点：`no usbacc`、`nmsd enable failed`；可靠度 70% |
| Q2025112501657 | CSA证书请求问题 | 1、aspace证书问题。详细：CSA/aspace 证书用于组件间HTTPS/TLS通信（网关ngwaf、客户端接入通道等）的证书信任，证书缺失、过期或导入不完整会导致证书请求校验失败而影响接入 | 1、已保障证书导入完成。详细: 保障公钥/私钥/CA证书链完整导入并对齐信任，导入后重启相关Web/网关服务并验证证书请求与接入恢复正常 |
| 10991 | 【aDesk】虚拟机访问网页提示证书无效 | 根证书异常丢失 | 从正常的虚拟机上导出证书并导入到异常的虚拟机上 |
| 11905 | 【aDesk】证书告警导致谷歌里浏览器无法正常使用电话系统 | 根证书没有正常导入导致证书无效，登录失败 | 在厂商无法提供根证书的情况下，从正常的物理机环境导入根证书使用 |
| Q2025081501747 | 国密浏览器，访问VDC有告警 | 1、1、openssl_gm req -config /sf/etc/sangfor/ssl/openssl_gm.cnf -new -subj '/C=CN/ST=guangdong/L=shenzhen/O=sangfor/CN=vdi' -key /sf/etc/sangfor/ssl/cert/gm_sign.… | 1、1、openssl_gm req -config /sf/etc/sangfor/ssl/openssl_gm.cnf -new -subj '/C=CN/ST=guangdong/L=shenzhen/O=sangfor/CN=vdi' -key /sf/etc/sangfor/ssl/cert/gm_sign.… |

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
3. **执行该候选的操作流程**：打开 `references/client-certauth-cause-catalog.md`，找到对应候选编号，按其中
   **「操作流程（本候选专有，按序执行）」** 表逐条执行——那里的命令、预期、失败分支是本问题专属的。

> **本端通用前置步骤**（任何候选都先做这几项，做完再进候选专有流程）：

1. 本端**看不到证书链细节**，从 `CurAuth` 取值与 VDC 返回码两侧判断。
2. 优先校准时间，确认 TCCM_TIMEQUERY 生效。
3. 需证书链证据时到 VDC 侧看 mod_ssl 的 `SSL_CERT_ERR_NUM`。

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

- **证书链细节不可见**，别在终端日志里找 `SSL_CERT_ERR_NUM`。

