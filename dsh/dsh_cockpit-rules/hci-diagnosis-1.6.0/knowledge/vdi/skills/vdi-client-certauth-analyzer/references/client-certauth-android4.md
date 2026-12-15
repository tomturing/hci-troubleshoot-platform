# §1.3 client-certauth — Android4 瘦终端（`android4`）端知识

## 一、本端实现流程

本端无独立 X509 认证分支，走 `UsbKeyAuth`（U 盾 / Key）与 VDC 下发的证书方式。日志无证书链细节，只能从 `UsbKeyAuth` 与 VDC 返回码两侧判断。（源文档标 [INFER]）

```
android4::AuthActivity
  -> Authentication /por/login_auth.csp
  -> 按 VDC 下发方式走 UsbKeyAuth / 证书
```

**本端调用链**：

```
android4::ConnectActivity 检查更新 → android4::AuthActivity 选认证方式 → android4::Authentication `/por/login_auth.csp` → ▶ vdc::mod_twf（`mod_twf.so`，`login_auth_servlet.c`）认证 → android4::AuthActivity 进资源页
```

**报文流向与关键步骤**：

- android4::ConnectActivity 启动（LAUNCHER Activity）
- → android4::ConnectActivity.checkUpdate 检查版本
- ├─ 版本不一致 → android4::DownloadApkActivity 下载 → android4::SfApkInstaller 静默安装（system UID）→ 重启 EasyConnect
- └─ 版本一致   → android4::ConnectActivity.gotoAuthActivity
- → android4::AuthActivity 按 mInitialAuth 选窗口类型
- ├─ AUTH_PASSWORD → 密码窗口
- ├─ AUTH_GUEST    → 终端认证窗口（详 §3.13）
- └─ 其它           → 免认证 Key 窗口
- → android4::Authentication 发预认证请求 /por/login_auth.csp
- → ▶ vdc::login_auth_servlet `por/login_auth.csp` 返回认证方式列表
- → android4::AuthActivity 用户提交 → android4::Authentication 发 /por/login_psw.csp（或对应方式端点）
- → ▶ vdc::login_auth_servlet 返回登录态 → android4::AuthActivity.gotoResourceList


## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `EasyConnect` | android/packages/apps/EasyConnect | logcat-EasyConnect.txt | 认证（UsbKeyAuth / 下发方式） |

## 补充：关键实现点（文件 / 函数锚点）

以下取自本端源码，用于确认代码是否真的走到该分支；命中任一锚点即说明执行过对应逻辑。

- 常量在 `Authentication.java` 的 `PRE_AUTH_URL = "/por/login_auth.csp"`；`AUTH_GUEST = 10` 在 `Authentication.java`。
- `mInitialAuth` 会被系统属性直接改写：`AuthActivity.java` 读 `service.tc.auth_guest_flag`，只要不等于 `0`/`false` 就强制把认证方式改成 `AUTH_GUEST`。这就是 §3.13 终端认证在 android4 上的落地方式——不是独立的登录流程，而是把默认认证方式顶掉。
## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| logcat-EasyConnect.txt | UsbKeyAuth | U 盾/Key 认证 |
| logcat-EasyConnect.txt | AuthActivity | 认证流程 |

### 样例日志（原样，含时间戳与 pid:tid）

```
logcat-EasyConnect.txt
03-29 07:54:31.410 [ 1011/ 1028] [ INFO] ActivityManager: Start proc com.sangfor.vpn.client.thinec for added application com.sangfor.vpn.client.thinec: pid=1285 uid=1000 gids={41000, 3003, 1007, 1015, 1028, 3002, 3001, 1006, 1018}
03-29 07:54:36.280 [ 1285/ 1285] [VERBO] TcBaseService: TcBaseService
03-29 07:54:36.280 [ 1285/ 1285] [VERBO] HwSupportService: HwSupportService
03-29 07:54:36.850 [ 1285/ 1285] [ WARN] ContextImpl: Calling a method in the system process without a qualified user: ...
04-22 13:20:20.490 [ 1285/ 1285] [ INFO] TCAgentProxy: bindTCAgentService.
04-22 13:20:20.490 [ 1285/ 1285] [ INFO] TCAgentProxy: EC has binded TCAgent.
04-22 13:20:20.570 [ 1285/ 1285] [ INFO] SvpnActivity: this is rdp activity {putHintsForCrash:-1}
```


## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| UsbKeyAuth fail | Key 认证失败 | 确认 Key 识别与 PIN，校准时间 |
| 时钟/签名 | 时间偏差致证书/令牌校验失败 | 校准终端时间 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2025112501657 | CSA证书请求问题 | 1、aspace证书问题。详细：CSA/aspace 证书用于组件间HTTPS/TLS信（网关ngwaf、客户端接入通道等）的证书信任，证书缺失、过期或导入不完整会导致证书请求校验失败而影响接入 | 1、已保障证书导入完成。详细: 保障公钥/私钥/CA证书链完整导入并对齐信任，导入后重启相关Web/网关服务并验证证书请求与接入恢复正常 |
| 10991 | 【aDesk】虚拟机访问网页提示证书无效 | 根证书异常丢失 | 从正常的虚拟机上导出证书并导入到异常的虚拟机上 |
| 11905 | 【aDesk】证书告警导致谷歌里浏览器无法正常使用电话系统 | 根证书没有正常导入导致证书无效，登录失败 | 在厂商无法提供根证书的情况下，从正常的物理机环境导入根证书使用 |
| Q2025081501747 | 国密浏览器，访问VDC有告警 | 1、1、openssl_gm req -config /sf/etc/sangfor/ssl/openssl_gm.cnf -new -subj '/C=CN/ST=guangdong/L=shenzhen/O=sangfor/CN=vdi' -key /sf/etc/sangfor/ssl/cert/gm_sign.… | 1、1、openssl_gm req -config /sf/etc/sangfor/ssl/openssl_gm.cnf -new -subj '/C=CN/ST=guangdong/L=shenzhen/O=sangfor/CN=vdi' -key /sf/etc/sangfor/ssl/cert/gm_sign.… |

## 六、排障步骤（本端）

> **操作流程是跟着「具体问题」走的，不是跟着业务走的。** 同一业务下不同问题，步骤完全不同。
> 因此本章组织方式是：**先定位到具体问题（候选根因），再执行该问题专有的操作流程**——
> 每条候选根因都带自己的分步操作（命令 + 预期），不同候选不共用流程。
> 依据：`SKILL-conventions.md §0.2`；候选与其专有流程见本 SKILL 的 `*-cause-catalog.md`。

### 6.1 前置确认（先做，30 秒内能完成）

- 确认终端类型为 `android4`（Android4 瘦终端）；确认已满足本业务的适用前提（版本/授权/硬件能力，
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

1. 本端无独立 X509 分支，先看是否走 `UsbKeyAuth`。
2. 校准终端时间（与 §1.2 同源问题）。
3. 证书链证据只能到 VDC 侧找。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 本业务不直接涉及画质/帧率/协议/带宽调优；若现象与这些相关，见 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`logcat-EasyConnect.txt`。 优先取故障时间点前后 10 分钟的完整日志。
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

- **无独立 X509 分支，日志无证书链细节**。

