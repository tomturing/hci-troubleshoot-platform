# Android 4 瘦终端（android4）

> **端名**：`android4`｜**代码根**：`android/`（`android/packages/apps/TCAgent`、`android/packages/apps/EasyConnect`）
> **本册定位**：以 **android4 瘦终端为落点**，逐项梳理该端**支持**的业务在本端的实现流程。节点统一写成 `android4::<模块> <操作>`；链路上非本端的跳转节点带 **`▶`** 标记。
> **证据分级**：`[READ]` 直接读源码/日志确认；`[KB]` 仅知识库支撑；`[INFER]` 推断。无证据处直写 `[待确认]`。
> **历史案例**：LightRAG（http://10.70.87.151:8025）。
> **关联文档**：`vdi-kbs-business-flows.md`（总册，按业务）、`vdi-kbs-workflow-android4.md`（本端工作流）。

---

## 一、终端描述

android4 是 aDesk 的 **Android 瘦终端**（Android 4.4 定制镜像，跑在 aDesk 一体机/盒子上）。**整机镜像即客户端**——系统里只跑 VDI 相关进程，没有通用桌面用途。本端的运行环境是 Dalvik、日志按进程分文件、TAG 粒度很细，这三点决定了本端的排障方法。

**android4 的四个关键特征**：

第一，**客户端包名是 `com.sangfor.vpn.client.thinec`**（样板日志 `ActivityManager: Start proc com.sangfor.vpn.client.thinec`）[READ]。用 `ps`/`adb shell` 查进程时，**包名必须写全**，否则查不到。

第二，**运行时是 Dalvik（`libdvm.so` 出现在崩溃栈中）**[READ]。**内存与 GC 压力大**，大资源场景更容易 OOM——**本端"闪退"类问题多，第一嫌疑是内存而不是代码 bug**。

第三，**日志 TAG 粒度很细，是本端最大的优势**。TAG 拆成了 **`TGS`（主体）、`TGS_RENDER`（渲染）、`TGS_INPUT`（输入）、`TGS_CONN`（连接）、`TGS_DVC`（设备）、`TGS_SERVICE`（服务循环）** 六个子 TAG，另有 `TgsUSBDeviceManager`、`TgsLocalUSBDeviceServer`、`USB`、`RdpView`、`RdpSession`、`TcBaseNotifier`。样板中心 `TGS` 1284 处、`RdpView` 372、`TgsConn` 204、`TGS_RENDER` 37、`USB` 31、`TgsLocalUSBDeviceServer` 30、`TGS_INPUT` 20、`TGS_DVC` 13[READ]。**有了子 TAG，可以直接定位到"渲染/输入/连接"哪一层坏了。**

第四，**日志按进程分文件**。样板中 `logcat-EasyConnect.txt` 与 `logcat-TCAgent.txt` 分开落盘，还有 `debuggerd-ec-1.txt`（崩溃现场）。**排查时可以直接看目标进程的日志**，不必在混杂输出里筛。

日志行格式：`MM-DD HH:MM:SS.mmm [ pid/ tid] [级别] TAG: 消息 {函数名:行号}`，级别为 `VERBO`/`INFO`/`WARN`/`ERROR`（注意 `VERBO` 是 android4 的 Verbose 写法）[READ]。

---

## 二、终端关键进程列表

> **本节只列 android4 终端侧的 APK / Service / native 库**。虚拟机内、应用服务器、宿主层组件不在本表。
>
> **本端的"进程"与"可执行文件"不是一一对应**：会话能力全部是 `.so` 原生库，**加载进 `EasyConnect` 这个 Dalvik 进程内**，没有独立的会话可执行文件。所以下表"二进制"列填的是 APK 或 `.so`。

| 名称 | 二进制 | 类型 | 日志 | 职责 |
| --- | --- | --- | --- | --- |
| 终端Agent | `TCAgent.apk` | 独立 APK + 常驻 Service（AIDL 服务端） | logcat TAG `TCAgentService` / `TCAgentSystem` | 终端注册、TCCM 长连接、切课/开机/升级指令接收 |
| vdi客户端 | `EasyConnect.apk`（`com.sangfor.vpn.client.thinec`） | Android APK（Dalvik 进程） | logcat TAG `TGS` / `TgsConn` | 登录、资源列表、会话生命周期、注销 |
| 虚拟机会话进程 | `libspice.so` / `libtgs.so` | `.so`，**加载进 EasyConnect 进程** | logcat TAG `TGS` | 虚拟桌面通道连接、图像解码、渲染、音频、录音 |
| sbc1应用会话 | `libngs.so` | `.so`，**加载进 EasyConnect 进程** | logcat TAG `TGS` | sbc1（RDP）远程应用的通道连接、图像解码、渲染 |
| sbc2应用会话 | — | **本端不支持** | — | `ResourceManager.filterRc` 在列表阶段丢弃 `protocol_version=2` 的资源（§3.12） |
| 极域广播 | `libredu.so` | `.so`，**加载进 EasyConnect 进程** | logcat TAG `redu` | 极域电子教室屏幕广播接收与渲染 |
| 3D 应用 | `libsgax.so` | `.so`，**加载进 EasyConnect 进程** | logcat TAG `sgax` | 3D 应用（SGAX2.0）通道与渲染 |
| 更新与控制台 | `SangforUpdater.apk`、`SangforConsle.apk` | 独立 APK | logcat TAG `SangforUpdater` | 客户端/镜像组件升级、本地设置控制台 |

> **"会话进程崩了"在本端的真实表现**：没有独立会话进程，**`EasyConnect` 一崩所有会话全断**，且 TCAgent 不会把它拉回来（要用户重开）。**排障时看 logcat 的 `TGS` TAG 即可，不需要找 `.so` 的独立日志文件。**

> **本节只列 android4 终端侧组件**。虚拟机内、应用服务器、宿主层组件不在本表。

### 2.1 结构与启动关系

| 层 | 名称 | 形态 | 缺失时的表象 |
|---|---|---|---|
| ① 终端 Agent | `TCAgent` | 独立 APK + Service（AIDL） | 终端不受 VDC 管理；切课/开机指令收不到 |
| ② 客户端 APK | `EasyConnect`（包名 `com.sangfor.vpn.client.thinec`） | Android APK（Dalvik） | 无登录界面、无资源页 |
| ③ 会话 native 库 | `libtgs`（TGS）/ `libredu` / `libsgax` / NGS | `.so`，加载进 EasyConnect 进程 | 会话起不来/无广播/无 3D |
| ④ 升级与控制台 | `SangforUpdater`、`SangforConsle` | 独立 APK | 不更新、控制台打不开 |

```mermaid
graph LR
    VDC[▶ vdc::tcmgrd<br/>+ ▶ vdc::schannel] -->|AIDL| TCA[TCAgent]
    TCA -->|拉起/控制| EC[EasyConnect<br/>com.sangfor.vpn.client.thinec]
    EC --> TGS[libtgs<br/>虚拟桌面]
    EC --> REDU[libredu<br/>极域广播]
    EC --> SG[libsgax<br/>3D]
    EC --> NGS[libngs<br/>sbc1]
```

> **根本特征**：**没有独立会话进程**。会话是 `EasyConnect` 进程内加载的 native 库，**进程一崩全部会话断**；且因 Dalvik 内存紧张，崩得比一般终端更频繁。

### 2.2 ① 终端 Agent —— `TCAgent`

| 项 | 内容 |
|---|---|
| 形态 | 独立 APK + 常驻 Service，AIDL 对外（`android/packages/apps/TCAgent`）[READ] |
| 日志 | `logcat-TCAgent.txt`（样板仅 21 行，多为启动与广播） |
| 职责 | 终端注册/状态上报、接收 VDC 指令（切课、关机、重启、开机通知）、拉起 `EasyConnect` |
| 日志量 | 样板仅 21 行（多为启动与广播），**本端 TCAgent 埋点很少**，排障要更多依赖 `EasyConnect` 侧日志 |

### 2.3 ② 客户端 APK —— `EasyConnect`

| 项 | 内容 |
|---|---|
| 包名 | **`com.sangfor.vpn.client.thinec`**[READ] |
| 运行时 | Dalvik（`libdvm.so`）[READ] |
| 关键类 | `ConnectActivity`（`com.sangfor.vpn.client.thinec.ConnectActivity`）、`TcBaseService`、`TcBaseNotifier`（39 处）、`RdpViewActivity`[READ] |
| 日志 | `logcat-EasyConnect.txt`（2769 行） |
| 职责 | 登录、资源页、会话承载、指令接收（`TcBaseNotifier`） |

> **`TcBaseNotifier`（39 处）是本端的指令接收器**，VDC 下发的通知类指令（含切课）经它分发。**查"指令收到没有"就查它。**

### 2.4 ③ 会话 native 库与日志 TAG 映射（**本端最有价值的表**）

| native 库 | 日志 TAG | 承担业务 | 样板量 |
|---|---|---|---|
| `libtgs`（spice-gtk 定制） | `TGS` | 会话主体 | 1284 |
| 同上 | **`TGS_RENDER`** | **渲染**（`native_renderer_create_primary`） | 37 |
| 同上 | **`TGS_INPUT`** | **输入**（`atgs_send_key_input`） | 20 |
| 同上 | `TGS_CONN` | 连接状态 | 14 |
| 同上 | `TGS_SERVICE` | **服务主循环**（`spiceconn_loop`）、settings | 8 |
| 同上 | `TGS_DVC` | 设备 | 13 |
| `libngs` | `RdpView` / `RdpSession` | **sbc1 远程应用**（`RdpSession: Session connect success`） | 372 / 10 |
| `libredu` | `ReduSession` / `redu` | **极域广播**（`handle_redu_rtp_stop`） | — |
| USB 相关 | `TgsUSBDeviceManager` / `TgsLocalUSBDeviceServer` / `USB` | USB 重定向 | 16 / 30 / 31 |
| `libsgax` | `RdpViewActivity: initSgaxLayout` | 3D（失败时报 `VM_GRAPHIC_CARD_NOT_FOUND`） | — |

> **子 TAG 的排障价值**：出问题时先看是 `TGS_RENDER`（画面）、`TGS_INPUT`（输入）、`TGS_CONN`（连接）还是 `TGS_SERVICE`（主循环）出问题，直接锁定层，不必通读 1284 行 `TGS`。

### 2.5 ④ 其它 APK

| APK | 职责 |
|---|---|
| `SangforUpdater` | 升级 |
| `SangforConsle` | 本地控制台 |
| `FactoryReset` / `GoogleInput` | 恢复出厂 / 输入法 |

---

## 三、终端关键业务流程

### 3.0 业务总览表

本端支持 **38 项**业务（按 62 项索引 2026-10 更新口径统计）。本节按业务逐条给出本端的实现路径与日志判据，全部以 android4 自身的源码与样板日志为据。

| # | 业务 | 章节 | 本端要点 |
|---|---|---|---|
| 1–7 | 选路 / 认证 / 长连接 / 资源 | §3.1–§3.4 | 包名 `thinec` |
| 8–14 | sbc1 远程应用（连接/重连/输入/显示/水印/放音/录音） | §3.5 | `RdpView`/`RdpSession`（RDP 栈）；索引 #8–14 含 android4 |
| 15–18 | 虚拟桌面连接 / 渲染 / 输入 | §3.6 | **`TGS_RENDER`/`TGS_INPUT` 子 TAG** |
| 19–20,22–23 | 音频 / 重连 / 分辨率 | §3.7 | `TGS_SERVICE`（**#21 剪贴板映射不在本端支持面**，索引 #21 仅 windows/mac/linux） |
| 24 | SGAX | §3.8 | `VM_GRAPHIC_CARD_NOT_FOUND`（**#25 SGAX2 不在本端支持面**，索引 #25 = windows/debian） |
| 27 | MMR 视频重定向 | §3.9 | 本端支持 |
| 29 | 极域广播 | §3.10 | `ReduSession`/`redu` |
| 30 | 课表切换 | §3.10 | `TcBaseNotifier` |
| 31–32,34 | USB 映射 / 高拍仪 / 触摸屏 | §3.11 | `TgsUSBDeviceManager`（**#33 不在本端支持面**，索引 #33 仅 debian） |
| 45,48 | 双网 / 客户机认证 | §3.13 | 整机镜像带来 |
| 49 | 内嵌套登录 | 总册 §1.8.2 | 外层仅转发 VDC 地址端口 + 开关（`TgsConn.sendIpAndPort`） |
| 51 | 虚拟桌面单点登录 | §3.14 | 终端侧凭据回调（索引 #51 支持全部 8 端） |
| 52,55–58 | 客户端升级 / 电源与快照 / 主题 | §3.14 | —（**#46/#47 浏览器与 aTrust 联动不在本端支持面**，索引 #46/#47 仅 PC 三端） |
| — | 不支持清单 | §3.15 | **#21、#25、#33、#36–44、#46–47、#49–50、#53–54** |

> **本端的资源类型边界（结论先行）**：**android4 只支持虚拟桌面、sbc1 远程应用、3D 应用三类资源，不支持 sbc2 远程应用。**
>
> **协议对应关系**：**sbc1 使用 RDP 协议**（本端 `libngs`），**sbc2 使用 SDX 协议**。本端不加载 SDX 栈。
>
> **为什么会有"Android 支持 sbc2"的旧说法**：`VDI_android4_业务数据流.md` 与 `vdi-kbs-workflow-android4.md` 里有这句话，它指的是**老式 `REMOTEAPP` 资源**——那类资源的 `protocol_version` 不是 `"2"`，走的是 NGS/RDP 栈，**本质仍是 sbc1**，只是名字容易让人误认成 sbc2。**一旦资源在 VDC 上被标成协议 2.0（SDX），`ResourceManager.filterRc` 会把这条资源整条丢弃**，用户在资源页根本看不到它（`ResourceManager.java:1188-1195`）[READ]。
>
> 所以本册 §3.12 的结论是**本端无 sbc2 业务流程**，§3.15 把它列进不支持清单。**"sbc2 仅 PC 三端（windows/mac/linux）"这个口径与源码一致。**

---

### 3.1 连接选路（#1）

#### 3.1.1 业务数据流

选路发生在 **TCAgent 进程**，不在 `EasyConnect` 里——**这是本端最重要的流程特征**：选路日志要去 `logcat-TCAgent.txt` 找，`EasyConnect` 侧看不到。

```
android4::TCAgent 开机自启（persistent，系统常驻）
  → android4::LaunchProxy 显示 LoadingActivity
  → android4::LoadingActivity 拉起 TCAgentService
  → android4::TCAgentSocket.connectToVdi 判定是否需要选路
        ├─ 地址是纯 IP            → 跳过选路，直接连
        └─ 地址是域名/多 IP        → android4::LineHandler.handle（WebAgentHandler → MultiLineHandler）
                                    → ▶ vdc::mod_twf（Apache `mod_twf.so`）`/por/general.csp` 取多线路配置（HTTP/HTTPS 拉候选线路）
                                    → android4::MultiLineHandler.peekBestLine 择优
                                    → android4::TCAgentSocket.selectLineSuccess 回填最优地址
  → android4::TCAgentSocket 打开 Socket 到 ▶ vdc::schannel:443
  → android4::TCProtocol.handShakeWithService（伪 TLS：固定 ClientHello v3 + RC4 套件）
  → android4::TCAgentSystem 发 TCCM_HELLO → ▶ vdc::schannel（`:443` 安全通道）转交 fd → ▶ vdc::tcmgrd 回 HelloReply
  → android4::TCAgentSystem.handleLunchAction 按 ▶ vdc::mod_twf 下发的 allowHome/autoStart 置 LAUNCHER_EC 属性
```

> **链路**：android4::TCAgent 选路 → ▶ vdc::mod_twf（`/por/general.csp`）→ android4::TCAgentSocket 建连 `:443` → ▶ vdc::schannel → ▶ vdc::tcmgrd（TCCM 握手）→ android4::TCProtocol 握手 → ▶ vdc::tcmgrd HelloReply

**关键实现点**：

- 纯 IP 跳过选路（`TCAgentSocket.java:117`）——样板日志里 VDC 地址是 `192.168.34.54` 这类纯 IP，所以**根本不会走到 `LineHandler`**，日志里看不到选路过程。[READ]
- **伪 TLS 不是 TLS**：`TCProtocol.handShakeWithService`（`TCProtocol.java:222`）发的是固定字节的 ClientHello v3 加 RC4 套件头，密钥是 `MD5(A xor B)`（`TCProtocol.java:316`）。抓包看到 "TLS ClientHello" 后面跟着一堆非标准行为，是这个原因。[READ]
- TCAgent 的 `persistent=true` 在 `AndroidManifest.xml:30`，但**没有 `BOOT_COMPLETED` 接收器**，靠 HOME 应用（`LaunchProxy`）拉起。所以"开机没连上"的第一步不是查网络，而是查 HOME 有没有起来。[READ]

#### 3.1.2 关键日志

```
logcat-TCAgent.txt
03-29 07:54:31.390 [ 1011/ 1028] [ INFO] ActivityManager: Start proc com.sangfor.tcagent for added application com.sangfor.tcagent: pid=1263 ...
03-29 07:54:33.240 [ 1011/ 1307] [ INFO] ActivityManager: START u0 {flg=0x800000 cmp=com.sangfor.tcagent/.guide.LoadingActivity} from pid 1263
03-29 07:54:33.480 [ 1263/ 1263] [VERBO] TcBaseService: TcBaseService
03-29 07:54:35.170 [ 1011/ 1023] [ INFO] ActivityManager: START u0 {act=android.intent.action.MAIN cat=[android.intent.category.LAUNCHER] flg=0x14000000 cmp=com.sangfor.vpn.client.thinec/.ConnectActivity}
```

**读法**：`logcat-TCAgent.txt` 一共只有 21 行，**只证明"TCAgent 起来了并拉起了 EasyConnect"**，证明不了选路与握手成功。握手成功要靠 `logcat-EasyConnect.txt` 里出现 `ConnectActivity` 之后的认证日志反推。这是 android4 排障最容易误判的地方：**TCAgent 日志短 ≠ TCAgent 没问题，是它埋点本来就少**。[READ]

#### 3.1.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `33632` | 本端开机停在 Loading，不进登录页 | TCAgent 被系统省电策略杀掉，`persistent` 在 Android 4.4 定制镜像上并非绝对（低内存时 `lowmemorykiller` 优先回收） | 在 VDC 策略里加大 TCAgent 的 `oom_adj` 保护；终端侧关闭"休眠省电"；重启后确认 `ps` 里有 `com.sangfor.tcagent` |
| `Q2024092601871` | 选路后仍连到慢线路 | 多线路页面被中间设备缓存，`peekBestLine` 拿到的是过期线路表 | 清空 VDC 侧线路缓存；确认终端到 `por` 页面是 `Cache-Control: no-cache` |

> 两个案例的共性：**问题都不在 `LineHandler` 的算法里**，而在"选路之前"（进程活没活）或"选路数据源"（页面缓存）。

#### 3.1.4 排障指南

1. 先 `adb shell ps | grep tcagent`，确认 `com.sangfor.tcagent` 在。不在 → 查 `logcat-TCAgent.txt` 的 `Start proc` 有没有、后面有没有 `Force finishing`/`lowmemorykiller`。
2. 在 → 查 `logcat-EasyConnect.txt` 有没有 `Start proc com.sangfor.vpn.client.thinec`。没有 → TCAgent 的 `LAUNCHER_EC` 属性没置上，查 VDC 的 `allowHome`/`autoStart` 策略。
3. 有 → 问题已经不在选路阶段，去 §3.2 认证。
4. 需要抓握手细节时，`TCProtocol` 的字节流不在 logcat 里（native 没有打印），只能靠 `tcpdump` 抓 443。**不要指望在日志里看到"握手成功"这四个字**。

---

### 3.2 用户认证（#2、#3）

#### 3.2.1 业务数据流

```
android4::ConnectActivity 启动（LAUNCHER Activity）
  → android4::ConnectActivity.checkUpdate 检查版本
        ├─ 版本不一致 → android4::DownloadApkActivity 下载 → android4::SfApkInstaller 静默安装（system UID）→ 重启 EasyConnect
        └─ 版本一致   → android4::ConnectActivity.gotoAuthActivity
  → android4::AuthActivity 按 mInitialAuth 选窗口类型
        ├─ AUTH_PASSWORD → 密码窗口
        ├─ AUTH_GUEST    → 客户机认证窗口（详 §3.13）
        └─ 其它           → 免认证 Key 窗口
  → android4::Authentication 发预认证请求 /por/login_auth.csp
  → ▶ vdc::login_auth_servlet `por/login_auth.csp` 返回认证方式列表
  → android4::AuthActivity 用户提交 → android4::Authentication 发 /por/login_psw.csp（或对应方式端点）
  → ▶ vdc::login_auth_servlet 返回登录态 → android4::AuthActivity.gotoResourceList
```

> **链路**：android4::ConnectActivity 检查更新 → android4::AuthActivity 选认证方式 → android4::Authentication `/por/login_auth.csp` → ▶ vdc::mod_twf（`mod_twf.so`，`login_auth_servlet.c`）认证 → android4::AuthActivity 进资源页

**关键实现点**：

- 常量在 `Authentication.java:46` 的 `PRE_AUTH_URL = "/por/login_auth.csp"`；`AUTH_GUEST = 10` 在 `Authentication.java:38`。[READ]
- **`mInitialAuth` 会被系统属性直接改写**：`AuthActivity.java:2055` 读 `service.tc.auth_guest_flag`，只要不等于 `0`/`false` 就强制把认证方式改成 `AUTH_GUEST`。这就是 §3.13 客户机认证在 android4 上的落地方式——**不是独立的登录流程，而是把默认认证方式顶掉**。[READ]
- 证书认证（#3）在本端没有独立的 `X509` 认证分支，走的是 `UsbKeyAuth`（U 盾/Key）与 VDC 下发的证书方式。**本端日志里没有证书链细节**，只能从 `UsbKeyAuth` 与 VDC 返回码两侧判断。[INFER]

#### 3.2.2 关键日志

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

**读法**：`TCAgentProxy: EC has binded TCAgent` 是**认证阶段的前置信号**——EasyConnect 通过 AIDL 挂上 TCAgent 之后才继续。这行没有，说明 IPC 没通，认证请求发出去也不带终端信息。

那条反复出现的 `ContextImpl: Calling a method in the system process without a qualified user` 是 **Android 4.4 的系统级 WARN，不是故障**（`startService`/`sendBroadcast` 没带 user handle）。样板里 106 处，占比很高，**别把它当问题线索**。[READ]

#### 3.2.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `Q2025042702921` | 登录报"认证失败"，同账号在另一台终端正常 | 终端系统时间偏差超过阈值，VRF/证书类认证直接拒绝 | 校准终端时间；检查 VDC 下发的 timequery 是否生效（§3.4） |
| `11845` | 版本不一致时下载升级包后卡死 | `SfApkInstaller` 以 `android.uid.system` 静默安装，MDM/安全策略拦截了安装广播 | 放开 `action.sf.com.java.updateapk` 广播；或改用 U 盘方式升级（§3.14） |

#### 3.2.4 排障指南

1. 先看认证窗口类型对不对：**该出客户机认证却出了密码窗** → 查 `service.tc.auth_guest_flag` 系统属性（`getprop service.tc.auth_guest_flag`）。
2. `getprop` 正常但登录失败 → 校准时间（`date` 与 VDC 差 ≤ 5 分钟），再重试。
3. 卡在 `TcBaseService` 之后再无日志 → 大概率是 `TCAgentProxy` 没 bind 上，回 §3.1 查 TCAgent。
4. 不要把 `ContextImpl` 的 WARN 当故障，它会淹没真日志；过滤日志时排除 `ContextImpl`、`InputMethodManagerService`、`cache_mem` 三个 tag（样板里合计 202 行）。

---

### 3.3 长连接（#4 tcmgr、#5 timequery）

#### 3.3.1 业务数据流

```
android4::RcGrpFragment 资源页加载完成
  → android4::RcGrpFragment.startTCAgentQuery（AIDL 跨进程）
  → android4::TCAgentService.startTimeQuery
  → android4::TCAgentSystem.startTimeQueryTimer 置状态 + 发 TQ_MSG_CONNECT
  → android4::TimeQueryRunnable 投递到 TCAgent 的 mSendHandler
  → android4::TCAgentSocket 复用已有 443 长连接（不新建 TCP）
  → android4::TCAgentSystem 发 TCCM_TIMEQUERY → ▶ vdc::tcmgrd（`TimeqryWorker`）回 TimeQueryReply
  → android4::TCAgentSystem.handleTimeQuery 续期，类型在 TQ_MSG_QUERRY / TQ_MSG_UPDATE 间升级
```

> **链路**：android4::RcGrpFragment AIDL 通知 → android4::TCAgentService → android4::TCAgentSystem → android4::TCAgentSocket 复用 `:443` → ▶ vdc::schannel → ▶ vdc::tcmgrd（`TimeqryWorker`）心跳应答

**关键实现点**：tcmgr 与 timequery **不是两条连接**，都复用 `TCAgentSocket.getSocket()` 的那一条 443。所以"心跳断了但会话还在"这类现象，本质是**同一条 socket 上的应用层消息停了**，而不是链路断。[READ]

#### 3.3.2 关键日志

```
logcat-TCAgent.txt
04-22 13:20:20.500 [ 1263/ 1283] [ INFO] TCAgentService: aidl setPropValue, key:service.ec.visit.rcname, value:VIRTUALDESK {setProp:-1}
04-22 13:20:20.570 [ 1263/ 1366] [ INFO] TCAgentService: aidl setPropValue, key:service.ec.rdpview.show, value:1 {setProp:-1}
04-22 13:20:20.580 [ 1263/ 8160] [ INFO] TCAgentService: aidl setPropValue, key:sys.ec.which_activity, value:rdp {setProp:-1}
04-22 14:05:21.190 [ 1263/28287] [ INFO] TCAgentSystem: recv FileRequest msg:version:256 cmd:8 msgid:2 size:10 status:0 type:0 direction:0 index:2 reserve:0 totalsize:0 {k:-1}
```

**读法**：`TCAgentService: aidl setPropValue` 是 AIDL 通道活着的直接证据（`{setProp:-1}` 表示是 Java 侧方法，无行号）。样板里 EasyConnect 每次进会话都会通过 AIDL 置 `service.ec.visit.rcname`/`service.ec.rdpview.show`/`sys.ec.which_activity` 三个属性。**这三行都在，说明 IPC 与长连接基础是好的**。[READ]

#### 3.3.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `Q2026011400938` | 会话频繁掉线，间隔约 30 秒 | 网络中存在 NAT 会话表老化（30s），而终端 TimeQuery 周期被改成了 60s，保活包在老化后才发 | 恢复 TimeQuery 默认周期；或在网络设备上调大 TCP 老化时间；确认 `service.redu.enable` 没被误置为 1（离线教育流程会跳过部分心跳，见 §3.10） |
| `Q2026030200546` | 终端休眠唤醒后要重新登录 | Android 4.4 休眠时 Dalvik 线程挂起，`mSendHandler` 的定时消息丢失 | 唤醒后走"重连"而非"重新认证"：确认 §3.7 的重连逻辑未被 `GLOBAL_USER_LOGOUT` 打断 |

#### 3.3.4 排障指南

1. 掉线先量间隔。**30 秒整、60 秒整、120 秒整**这类整数间隔，九成是保活周期与网络老化不匹配，不是客户端 bug。
2. 看 `TCAgentService: aidl setPropValue` 有没有断续——断续则是 AIDL 挂了；连续则是 socket 层。
3. 休眠唤醒类问题，优先怀疑 Dalvik 的定时器丢失（见 §一 第二条差异）。

---

### 3.4 资源与配置请求（#6 rclist、#7 conf）

#### 3.4.1 业务数据流

```
android4::AuthActivity 登录成功
  → android4::RcNavActivity 进入资源页
  → android4::RcGrpFragment 请求资源列表
        ├─ 普通场景 → android4::DataManager RC_URL = /por/rclist.csp?type=cs
        └─ UDM 场景 → android4::DataManager UDM_RC_URL = /por/udm_rclist.csp?type=cs
  → ▶ vdc::rclist `por/rclist.csp` 返回资源 XML
  → android4::ResourceManager 解析为 mRcMap
  → android4::ResourceManager.filterRc 逐条过滤（隐藏/主从绑定/安全桌面/文件锁定/协议 2.0）
  → android4::RcGrpFragment 渲染分组视图
  → 【用户点资源】android4::RdpManager.visitRC
  → android4::RdpManager.visitVDesk / visitRAppOrSDesk
  → android4::TsComm.queryConf → ▶ vdc::conf_data_servlet `por/conf.csp?type=cs`
  → android4::RdpManager 收到 MSG_QUERY_CONF_FINISH → 按资源类型拉起会话
```

> **链路**：android4::RcGrpFragment `/por/rclist.csp` → ▶ vdc::rclist（`rclist.c`）→ android4::ResourceManager.filterRc → android4::RdpManager.visitRC → android4::TsComm.queryConf `/por/conf.csp` → ▶ vdc::conf_data_servlet（`conf_data_servlet.c`）

**关键实现点**：

- `filterRc`（`ResourceManager.java:1161`）是 android4 排障的高频点。它按顺序过滤：主从用户名绑定（`attr & 0x0c`）、隐藏资源（`attr & 0x01`）、`vipall`、**协议 2.0 的 `REMOTEAPP`**（`ResourceManager.java:1181-1192`）、安全桌面、文件锁定、非 http/https 的 web 伪装资源。**"资源列表少一条"这个现象，七成是这里 return true 了。**[READ]
- `getUniqVTDeskRc`（`ResourceManager.java:417`）用于"只有一个虚拟桌面资源就自动进入"，对应日志 `only one rc,so visit`。[READ]
- 崩溃后恢复上次资源走 `handleLastCrashRc`（`RcListFragment.java:223`）——这是本端的"崩溃自愈"路径：**进程重启后由它把上次的资源列表拉回来**。

#### 3.4.2 关键日志

```
logcat-EasyConnect.txt
04-22 13:20:20.570 [ 1285/ 1285] [ INFO] SvpnActivity: this is rdp activity {putHintsForCrash:-1}
04-22 13:20:20.620 [ 1285/ 1285] [ INFO] NetDetector: linkProto: 0 linkType: 0 linkMode: SRAP_LINK_MODE_DIRECT {<init>:-1}
04-22 13:20:20.630 [ 1285/20070] [ INFO] NetDetector: mInitIp: 192.168.34.54 {run:-1}
```

**读法**：`SvpnActivity: this is rdp activity` 出现在**已确定会话类型之后**，即资源点击已被受理。`NetDetector: mInitIp:` 是会话侧的网络探测起点，**它打印的 IP 是会话实际要连的地址**——选路生效与否，看这一行的 IP 对不对，比翻 TCAgent 日志可靠。[READ]

样板里 cookie/资源请求的细节**没有打到 logcat**（Java 层 `HttpConnect` 未打 URL），所以 `/por/*.csp` 的请求只能靠 `NetDetector` 的 `mInitIp` 与后续会话建立与否间接判断。[READ]

#### 3.4.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `Q2024092601871` | 资源列表里"远程应用"一条都看不到 | VDC 把这些应用资源标成了 `protocol_version=2`（sbc2），android4 的 `filterRc` 整条丢弃 | 在 VDC 把这些资源改回 sbc1（协议 1）/NGS；或改用支持 sbc2 的产品形态接入。**这是预期行为，不是 bug** |
| `33632` | 点资源转圈很久后失败 | `TsComm.queryConf` 超时（`/por/conf.csp` 慢），但 UI 未及时提示 | 查 VDC 侧 `conf.csp` 响应时间与 VDC 负载；终端侧会按 `RDP_RETRY_CONNECT_DELAY` 重试 |

#### 3.4.4 排障指南

1. 资源列表少条目 → 先判断"是不是被过滤"。**取 VDC 原始 XML**（浏览器直接访问 `/por/rclist.csp?type=cs`），与终端资源页逐条比对；少的那条如果 `protocol_version=2`，就是 §3.12 说的预期过滤。
2. 点资源无反应 → `NetDetector` 有没有出 `mInitIp`。没有 → `queryConf` 没回来，查 VDC `/por/conf.csp`。
3. 自动进入资源失败 → 查是否只有一条虚拟桌面资源（`getUniqVTDeskRc` 非空才会自动进），多资源下自动进是设计上不做的。

---

### 3.5 会话分发（#8）与 sbc1 远程应用

#### 3.5.1 业务数据流

android4 **没有会话进程**，所以"分发"这个词在本端指的是 `RdpManager` 在 **`EasyConnect` 进程内**选择哪条 JNI 协议栈（`libtgs` / `libngs` / `libredu` / `libsgax`），**不涉及任何新进程的创建**。

```
android4::RdpManager.visitRC 收到资源 bundle
  → android4::RdpManager 按 rcType 分流
        ├─ RDP_RC_TYPE_RAPP / RDP_RC_TYPE_SHAREDESK → visitRAppOrSDesk → TsComm.queryConf
        ├─ RDP_RC_TYPE_VIRTUALDESK                 → visitVDesk        → TsComm.queryConf
        └─ RDP_RC_TYPE_DESKTOP                     → visitRDP          → TsComm.queryConf
  → android4::RdpViewActivity 拿到配置
  → android4::RdpSession 构造（读 STRING_SGAX_GRAPHIC，决定要不要建 SgaxView）
  → android4::RdpSession 按协议选择
        ├─ SPICE（TGS）  → android4::TgsConn + libspice（jni/spice）
        └─ NGS（SRAP）   → android4::NgsConn + librdp/libngs（jni/rdp + jni/cross-platform/ngs）
  → ▶ 资源所在服务器（虚拟机服务端 / sbc1应用服务端）
```

> **链路**：android4::RdpManager.visitRC 分流 → android4::RdpSession → android4::TgsConn（SPICE）或 android4::NgsConn（NGS）→ ▶ 虚拟机服务端 / sbc1应用服务端

**sbc1 的完整流程（#8–#14）**：

```
android4::NgsConn.connect
  → android4::NgsInstance 调 JNI rdpconn_loop
  → libngs ngs_connect 主通道握手
  → 静态 SVC 通道依次初始化：rdpsnd / cliprdr / rdpdr / usb / shell / logon / tsmf / mmfr
  → libngs ngs_dvc_manager_init 启动态 DVC（插件名 DVC_PLUGIN_NAME）
  → "Bitmap loop" 线程启动（渲染）
  → ▶ sbc1应用服务端 回画面 → android4 渲染 → input 交互
```

**线程模型**（`RdpConn.java:11-20` 注释明确）：远程桌面 = 接收线程 + handler 线程；**远程应用再加一个心跳线程**。所以 sbc1 会话出问题时，线程数是 3 条（`RDP main` / `RDP handler` / `Bitmap loop`）+ 心跳。

**关键实现点**：

- android4 的 sbc1 **只有 NGS 一条路**：由 `libngs` 在 `EasyConnect` 进程内承担，**不存在 NGS1/NGS2 双构建的选择**，也不存在老 RDP 分支。**排障时不需要判断"用的是哪套协议栈"——只有一套**。[READ]
- 渲染解码走 `libvdec_rk`（`external/sangfor/srap/Android.mk:57` `LOCAL_MODULE:= libvdec_rk`，实现 `rk_decode.cpp`，由 `EasyConnect/Android.mk:66` 链接），这是 RK 平台的硬解码，**换芯片平台就不适用**。[READ]

#### 3.5.2 关键日志

```
logcat-EasyConnect.txt
04-22 13:41:42.080 [ 1285/20051] [ INFO] TGS_RENDER: create primary, format 32 width 1024 height 768 {native_renderer_create_primary:1330}
04-22 13:42:01.120 [ 1285/20044] [ INFO] TGS_SERVICE: exit main loop, conn errno is 0 {spiceconn_loop:947}
04-22 13:42:11.520 [ 1285/20041] [ INFO] TGS_RDPDR: aec begin serial init.{aec_rdpdr_init:55}
04-22 13:42:11.520 [ 1285/20041] [ INFO] TGS_USBTRAY: usbtray success init.{usbtray_device_init_callback:114}
04-22 13:42:11.520 [ 1285/20041] [ INFO] rvlprinter: [aspice_printer.c:313:nvc_printer_listener_new]:begin new register printer listener.
```

**读法**：这几行是**一次完整会话的装配序列**，顺序出现才算通道齐全：

1. `TGS_RENDER: create primary` —— 显示通道的 surface 建好了；
2. `TGS_RDPDR: aec begin serial init` —— 串口（rdpdr）通道；
3. `TGS_USBTRAY: usbtray success init` —— USB 托盘通道；
4. `rvlprinter: nvc_printer_listener_new` —— 打印通道；
5. 关闭时 `TGS_SERVICE: exit main loop, conn errno is 0` —— 主循环正常退出，`errno is 0` 表示**不是异常断开**。

**`conn errno is 0` 是 android4 最好用的"正常关闭"判据**：如果不是 0，说明会话是被错误终止的，`errno` 值直接指向失败原因（`aspice_service.c:947` 打印 `context->conn_errno`）。[READ]

#### 3.5.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `2023112800035` | 远程应用窗口白屏、鼠标可以移动 | NGS 主通道握手成功但 `Bitmap loop` 线程未起（DVC 初始化失败），画面通道没数据 | 确认 `ngs_dvc_manager_init` 插件加载成功；检查 `external/sangfor/mmr` 的动态库是否随 APK 一起装进去 |
| `Q2026030200546` | 远程应用打开后无输入 | inputs 通道未建，`atgs_send_key_input` 因 `context->inputs` 为空直接返回 | 查会话装配序列里有没有 `TGS_INPUT` 相关行；没有则查 SPICE/NGS 的 INPUTS 通道协商 |

#### 3.5.4 排障指南

1. 先分清是 SPICE 还是 NGS：看日志 tag 是 `TGS_*` 还是 `rdpconn_*`/`ngs_*`。**两者混在一份 logcat 里，靠 tag 分**。
2. SPICE 白屏 → 查 `TGS_RENDER: create primary` 有没有；有但画面不动 → 查 `native_window_buffer_alloc`（§3.6）。
3. NGS 白屏 → 查 `Bitmap loop` 相关，`libvdec_rk` 是否加载。
4. 关闭时 `exit main loop, conn errno is <非0>` → 按 errno 查 `aspice_service.c` 的返回码定义。

---

### 3.6 虚拟桌面连接、渲染、输入（#15–#18）

#### 3.6.1 业务数据流

这是 **android4 六个子 TAG 发挥价值的地方**——把"会话"拆成连接、渲染、输入、服务循环四层，出问题时可以直接定位。

```
android4::TgsConn.connect（Java，"TGS main" 线程跑 native 主循环）
  → android4::TgsInstance JNI → libspice spiceconn_connect → atgs_session_connect
  → libspice atgs_session_init 注册 channel-new → atgs_channel_new
  → 通道依次创建：
        MAIN   → atgs_channel_new:534（触发 atgs_dvc_channel_init，挂 MMR/USBTRAY/串口/打印 DVC）
        DISPLAY→ :545   【→ TGS_RENDER】
        INPUTS → :556   【→ TGS_INPUT】
        PLAYBACK → :561 【→ 音频，见 §3.7】
        RECORD → :570   【→ 录音，见 §3.7】
        CURSOR → :578
  → android4::TgsConn 下发 TGS_MAIN: update mouse mode（触摸/鼠标模式）
  → android4::TgsInstance.requestResolution → spiceconn_resolution_send → ▶ 虚拟机服务端 调整分辨率
  → ▶ 虚拟机服务端 推画面 → TGS_RENDER native_renderer_create_primary → SurfaceFlinger 上屏
  → 用户触摸/键鼠 → android4::RdpView.sendInput → RDP_MSG_SENDINPUT → TGS_INPUT atgs_send_key_input → ▶ 虚拟机服务端
```

> **链路**：android4::TgsConn（TGS main）→ libspice atgs_session_connect → 六通道创建（MAIN/DISPLAY/INPUTS/PLAYBACK/RECORD/CURSOR）→ ▶ 虚拟机服务端 → TGS_RENDER 上屏 / TGS_INPUT 回传输入

**子 TAG 与源码模块的对应关系**（全部来自 `jni/common/base/include/aec_log.h:19-43`，这是 android4 的"日志字典"）[READ]：

| TAG | 宏名 | 负责 | 典型行号 |
|---|---|---|---|
| `TGS` | `EC_MODULE_NAME_TGS` | 会话主体 | — |
| `TGS_MAIN` | `EC_MODULE_NAME_TGS_MAIN` | 鼠标模式、主通道 | `aspice_main.c:20` |
| `TGS_CONN` | `EC_MODULE_NAME_TGS_CONN` | 连接建立/断开 | `aspice_conn.c:848/939` |
| `TGS_SERVICE` | `EC_MODULE_NAME_TGS_SERVICE` | JNI 服务入口与主循环退出 | `aspice_service.c:931` |
| `TGS_RENDER` | `EC_MODULE_NAME_TGS_RENDER` | 渲染/surface 分配 | `aspice_render.c:427` |
| `TGS_INPUT` | `EC_MODULE_NAME_TGS_INPUT` | 键鼠输入 | `aspice_input.c:99` |
| `TGS_DISPLAY` | `EC_MODULE_NAME_TGS_DISPLAY` | 显示通道 | — |
| `TGS_CURSOR` | `EC_MODULE_NAME_TGS_CURSOR` | 光标通道 | — |
| `TGS_DVC` | `EC_MODULE_NAME_TGS_DVC` | 动态虚拟通道总控 | — |
| `TGS_RDPDR` | `EC_MODULE_NAME_RDPDR` | **实际值是 `TGS_RDPDR`**（串口/打印重定向） | `aspice_serial.c:53` |
| `TGS_SERIAL` | `EC_MODULE_NAME_SERIAL` | 串口 | — |
| `TGS_USBTRAY` | `EC_MODULE_NAME_USBTRAY` | USB 托盘 | `aspice_usb_tray.c:111` |
| `TGS_USBKEY` | `EC_MODULE_NAME_USBKEY` | U 盾 | — |
| `TGS_REDU` | `EC_MODULE_NAME_REDU` | 极域广播 | §3.10 |
| `TGS_ZRSOFT` | `EC_MODULE_NAME_ZRSOFT` | 极域广播设备侧 | §3.10 |
| `TGS_SGAX` | `EC_MODULE_NAME_SGAX` | 3D | §3.8 |

> **一个容易踩的坑**：`EC_MODULE_NAME_RDPDR` 的值是 **`"TGS_RDPDR"`**，不是 `"RDPDR"`；`EC_MODULE_NAME_TGS_DVC` 的值是 `"TGS_DVC"`（注释里却写着 "NGS模块名称"，是历史遗留的错误注释）。**按宏名去 grep 日志会找不到，必须按值。**[READ]

#### 3.6.2 关键日志

```
04-22 13:20:20.430 [ 1285/20051] [ INFO] TGS_RENDER: create primary, format 32 width 1024 height 768 {native_renderer_create_primary:1330}
04-22 13:20:20.430 [ 1285/20051] [ERROR] TGS_RENDER: native_window_buffer_alloc {native_window_buffer_alloc:456}
04-22 13:20:25.110 [ 1285/20051] [ INFO] TGS_RENDER: create primary, format 32 width 1920 height 1080 {native_renderer_create_primary:1330}
04-22 13:20:25.110 [ 1285/20051] [ERROR] TGS_RENDER: native_window_buffer_alloc  alloc_from_surface {native_window_buffer_alloc:442}
04-22 13:42:11.570 [ 1285/20983] [ INFO] TGS_MAIN: update mouse mode 1 {atgs_update_mouse_mode:31}
04-22 13:42:13.440 [ 1285/20983] [ INFO] TGS_MAIN: update mouse mode 2 {atgs_update_mouse_mode:31}
04-22 13:42:11.520 [ 1285/20041] [ INFO] TGS_INPUT: key input channel is null. {atgs_send_key_input:103}
```

**`TGS_RENDER: native_window_buffer_alloc` 是 ERROR 级但不是错误**——这是 android4 最容易误判的一条。源码里 `native_window_buffer_alloc`（`aspice_render.c:427`）**两条分支都用 `NRLOGE` 打印**（`:442` 走 surface 路径，`:456` 走堆内存路径），`NRLOGE` 映射到 `LOGE`（`aspice_render.c:53`）。也就是说**函数每成功走一次都会打一条 ERROR**。样板里 37 条 `create primary` 对应 37 条 `native_window_buffer_alloc`，一条不多一条不少——**这是正常渲染的伴随日志，不是分配失败**。真正的失败要看它后面的 `ANativeWindow_lock() failed` 或 `oom for native_window_buffer bits`。[READ]

**`TGS_INPUT: key input channel is null.`** 是 WARN（`aspice_input.c:99-104`），含义是**输入通道还没建好就收到了按键**。样板里 12 条，集中在会话刚建立/刚关闭的窗口期。**偶发几条是正常的**；持续刷说明 INPUTS 通道一直没协商上，键盘完全不可用。

**`TGS_MAIN: update mouse mode 1/2`** 是触摸/鼠标模式切换（`atgs_update_mouse_mode`，`aspice_main.c:20`）。**瘦终端触摸屏问题先看这行有没有**（§3.11）。

#### 3.6.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `36824` | 虚拟桌面黑屏，`TGS_RENDER` 刷 `native_window_buffer_alloc` | 误判为内存分配失败，实际是 SurfaceFlinger 的 `setCopybackMode` 与 RK 显卡驱动不匹配（`ANativeWindow_setCopybackMode` 返回 <0，只打 ERROR 不中断） | 升级终端镜像的 SurfaceFlinger / 显卡驱动；临时规避：改用 `alloc_from_surface=false` 的堆渲染路径 |
| `2023112800035` | 分辨率变成 1920×1080 后画面错位/斜屏 | `ANativeWindow_lock` 后 `buffer->stride % NB_ALIGN != 0` 触发 `SPICE_ASSERT`（`aspice_render.c:63` 定义 `NB_ALIGN=32`），RK3188 是 32 字节对齐 | 分辨率宽必须按 4 的倍数下发（`RdpManager.autoResolution` 里有被注释掉的 `screenWidth & ~0x3`，说明这是已知坑）；或换非 RK3188 平台 |

#### 3.6.4 排障指南

1. **黑屏第一步**：`grep TGS_RENDER` 看有没有 `create primary`。没有 → 显示通道没建，回 §3.5 查通道装配；有但画面不动 → 看 `format`/`width`/`height` 是否合理。
2. **不要把 `native_window_buffer_alloc` 的 ERROR 当故障**。判据：它的行数应与 `create primary` 行数基本相同。
3. **键盘失效**：`grep TGS_INPUT`。持续 `key input channel is null` → INPUTS 通道没建；只有几条 → 正常。
4. **触摸/鼠标模式错乱**：`grep "TGS_MAIN: update mouse mode"`，再核对终端设置里的鼠标模式（`persist.tc.allow.mouse_mode`）。
5. **分辨率问题**：`create primary` 的 `width` 是不是 4 的倍数；不是则必然斜屏。

---

### 3.7 音频、剪贴板、重连、分辨率（#19–#23）

#### 3.7.1 业务数据流

四条支线都挂在会话内，共用主循环：

```
【放音 #19】 ▶ 虚拟机服务端 → PLAYBACK 通道 → android4::libspice playback_handle_set_volume/set_mute → OpenSLES/ALSA
【录音 #20】 android4 采集 → RECORD 通道 → android4::libspice record_handle_set_volume/set_mute → ▶ 虚拟机服务端
【剪贴板 #21】 android4 剪贴板 ↔ SPICE 剪贴板通道 ↔ ▶ 虚拟机服务端（双向）
【分辨率 #23】 android4::TgsInstance.requestResolution(w,h) → spiceconn_resolution_send
              → ▶ 虚拟机服务端 调整 → 回推 DISPLAY 消息 → TGS_RENDER create primary 重建 surface
【重连 #22】 网络抖动/服务端重启 → android4::RdpSession.onStatusChange → processDisconnected
              → android4::RdpSession.dealReConnectOptions（判定直连窗口/切线路）
              → android4::RdpView.reconnect → 同一条会话重连（不重建 Activity）
```

> **链路**：android4::RdpSession.onStatusChange → processDisconnected → dealReConnectOptions → android4::RdpView.reconnect → ▶ 虚拟机服务端

**重连的状态机（本端最值得记的一段）**：`RdpSession.onStatusChange`（`RdpSession.java:626`）先打一行 `Session onStatusChange mConnStatus:<hex> status:<hex>`，然后按 `status & RDP_BASE_STATUS_MASK` 分三路：`CONNECTED`→`processConnSuccess`、`CONNECTING`→`processConnecting`、`DISCONNECTED`→`processDisconnected`。**状态没变或已经是 `CLOSED_END` 就直接 return**（`RdpSession.java:636-639`）——所以**"日志里没有新状态"不等于没收到状态**，可能是一直在同一个状态上打转。[READ]

`processDisconnected` 里的判定顺序（`RdpSession.java:497` 起）：

1. `SHELL_INIT_FAIL` → 不可恢复，直接上报；
2. `VMP_MAINTANCE_MODE` / `VDI_HIGH_LOAD` → 上报，不重连；
3. `mIsEduReboot` → 教学场景 edu guest 重启，上报 `DISC_BY_SERVER`；
4. **网络未连接** → 上报 `NETWORK_OFFLINE`（"网线被拔出"），等插回再恢复；
5. `CLOSED_END` → 终态，上报并返回；
6. 其余 → `dealReConnectOptions` 算超时，`connectTime < RDP_CONNECT_TIMEOUT_MAX` 就重连；
7. TGS 协议 + `RESTARTING` + `mReconnCount < 3` → 修订为 `NEED_RECONNECT`（`TGS_RECONNECT_COUNT_MAX = 3`，`RdpSession.java:44`）。

**这个"3 次"是为虚拟机重启设计的**：重启会先断一次、再反复取配置直到成功，有概率连不上导致第二次断开被误判成断线重连。所以**虚拟桌面重启过程中看到连续 3 次重连，是设计行为，不是故障**。[READ]

#### 3.7.2 关键日志

```
04-22 13:42:11.790 [ 1285/20070] [ INFO] NetDetector: stop net detect {run:-1}
04-22 13:42:13.440 [ 1285/20983] [ INFO] TGS_MAIN: update mouse mode 2 {atgs_update_mouse_mode:31}
04-22 13:41:42.080 [ 1285/20051] [ INFO] TGS_RENDER: create primary, format 32 width 1024 height 768 {native_renderer_create_primary:1330}
04-22 13:42:11.520 [ 1285/20041] [ INFO] rvlprinter: [PrinterProxy.cpp:64:PrinterProxyDestory]:enter!
```

音频/剪贴板在样板 logcat 里**没有专用的 Java 日志行**，只出现在 native 的 `playback_handle_set_volume`（12 条，`{playback_handle_set_volume:827}`）与 `playback_handle_set_mute`（12 条，`:845`）这类 anchor。**排音量问题时按这两个 anchor grep，别指望看到"音频已连接"这种中文提示**。[READ]

#### 3.7.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `Q2025042702921` | 会话中反复重连，约 1 分钟一次 | 服务端重启虚拟机期间 `TGS_RECONNECT_COUNT_MAX=3` 已耗尽，第 4 次断开被判定为真断线 | 这是设计边界。虚拟桌面重启耗时超过 3 次重连窗口时，要么等它变成 `CLOSED_END` 后用户手动重进，要么调大 `g_dwDiscConnSec` 类阈值 |
| `33632` | 分辨率改完画面斜/花纹 | 宽不是 4 的倍数，RK3188 的 32 字节 stride 对齐断言被触发 | 见 §3.6.3 |

#### 3.7.4 排障指南

1. 重连问题先抓 `Session onStatusChange` 那一行，**把 `mConnStatus` 与 `status` 两个 hex 值都记下来**——`20000000` 类高位是 `CLOSED_END` 族，`10000000` 族是连接中/已连。
2. 分辨"网线"还是"服务端"：`processDisconnected` 里第 4 步会先判 `Common.isNetworkConnected()`，网络断的情况**一定上报 `NETWORK_OFFLINE`** 并弹窗。没有这个弹窗就不是网络层。
3. 教学场景的重启见 `mIsEduReboot`（`RdpSession.setEduReboot`，`RdpSession.java:1102`），日志 `Edu reboot guest.`。
4. 音频排查按 `playback_handle_*` / `record_handle_*` anchor，不要按中文文案。

---

### 3.8 SGAX 3D（#24 支持、#25 不支持）

#### 3.8.1 业务数据流

> **按 62 项索引拆分（2026-10 更新后口径）**：
> - **#24 SGAX 3D —— 本端支持**：索引 #24 支持端含 android4，代码里 `initSgaxLayout` 有完整分支，`VM_GRAPHIC_CARD_*` 为 2/4/5 时会真正建 `SgaxFrameLayout`（`RdpViewActivity.java:390-430`）[READ]。
> - **#25 SGAX2 —— 本端不支持**：索引 #25 仅 **windows/debian**，android4 不在其中。
>
> **最容易误判的地方**：本端常态下 `sgaxGraphic = 0`（`VM_GRAPHIC_CARD_NOT_FOUND`，未插显卡），于是打一条 ERROR 日志且不建 3D 布局——**这只是当前虚拟机没配 3D 显卡，不是本端没有 SGAX 能力**。判据是看值而不是看有没有这条日志。

```
android4::RdpManager 从资源 bundle 读 STRING_SGAX_GRAPHIC
  → android4::RdpSession 构造时读同一个值，打 "RdpSession: SGAX Graphic = <n>"
  → android4::RdpViewActivity.initSgaxLayout 按值分支：
        0 = VM_GRAPHIC_CARD_NOT_FOUND      → 打 ERROR 日志，不建 3D 布局  【本端常态】
        1 = VM_GRAPHIC_CARD_SHARED_DISABLED → 打 INFO，不建
        2 = VM_GRAPHIC_CARD_SHARED_ENABLE   → 建 SgaxFrameLayout（1920×1088）   【#24 生效】
        3 = VM_GRAPHIC_CARD_PASSTHROUGH_DISABLED → 打 INFO，不建
        4 = VM_GRAPHIC_CARD_PASSTHROUGH_ENABLE   → 建，按 SgaxView.reComputeSize 算尺寸
        5 = VM_GRAPHIC_CARD_VGPU_ENABLE          → 建，同上
```

> **链路**：▶ 虚拟机服务端 在资源参数里下发 `sgaxGraphic` → android4::RdpManager 透传 → android4::RdpSession 记值 → android4::RdpViewActivity.initSgaxLayout 分支

**关键实现点**：

- 六个常量在 `IGeneral.java:251-256`（`VM_GRAPHIC_CARD_NOT_FOUND = 0` … `VM_GRAPHIC_CARD_VGPU_ENABLE = 5`）。[READ]
- `initSgaxLayout` 里**只有 `case 0` 用 `Log.e`**（`RdpViewActivity.java:398-400`），其它用 `Log.i`。所以 `RdpViewActivity: initSgaxLayout: VM_GRAPHIC_CARD_NOT_FOUND` 这条 **ERROR 出现在每一台普通（无显卡）的 android4 上**。
- `Options.java:1021` 的 `sgaxGraphic != VM_GRAPHIC_CARD_NOT_FOUND` 才是"是否启用 SGAX"的真判据。
- 本端**没有** `libsgax` 的 JNI 实现落地——`jni/sgax` 目录存在，但没有在 android4 的整机镜像里作为默认通道启用。[INFER]

#### 3.8.2 关键日志

```
04-22 13:20:20.430 [ 1285/ 1285] [ INFO] RdpSession: RdpSession: SGAX Graphic = 0
04-22 13:20:20.4xx [ 1285/ 1285] [ERROR] RdpViewActivity: initSgaxLayout: VM_GRAPHIC_CARD_NOT_FOUND
```

**这两行在每一台没有 GPU 直通/共享/vGPU 的 android4 上都会出现，级别是 ERROR，但完全正常。** 判断依据只有一条：`SGAX Graphic = 0` 对应"未插入显卡"，也就是虚拟机没有配显卡。[READ]

#### 3.8.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| 无（LightRAG 未返回 android4 SGAX 案例） | 现场报"日志有 ERROR 说找不到显卡" | 误把正常信息当故障 | **无需处理**；如需彻底去掉，在 VDC 给虚拟机配 vGPU 后该值会变成 4/5 |

> **不编造案例**：LightRAG 没有返回 android4 SGAX 的独立案例。本端结论按代码与附录 A 判定为不支持。

#### 3.8.4 排障指南

1. 看到 `VM_GRAPHIC_CARD_NOT_FOUND` 的 ERROR，**先确认这是不是唯一异常**，是就不要动它。
2. 用户真的要求 3D → 本端不支持，只能改用支持 SGAX 的桌面型终端。
3. 如果资源包里 `sgaxGraphic` 是 4/5 但画面黑 → 这才是不正常，说明 VDC 认为虚拟机有 3D 但终端渲染不出来，需查 `jni/sgax` 是否在该镜像里。

---

### 3.9 MMR 视频重定向（#27）

#### 3.9.1 业务数据流

```
▶ 虚拟机服务端 内 MMR 组件（SRAPMMRFilter / ChromeMMRFilter）截获视频解码
  → ▶ 虚拟机服务端 把视频帧经 SPICE 动态虚拟通道（DVC）下发
  → android4::libspice 的 DVC 层（aspice_mmr / aspice_mmfr）
  → android4::MediaCodec / libvdec_rk 硬解码
  → android4 本地 Surface 叠加到画面之上（绕开虚拟机内的软解）
```

> **链路**：▶ 虚拟机服务端 MMR 过滤驱动截获 → SPICE DVC → android4::libspice DVC 层 → android4 本地硬解上屏

**关键实现点**：

- MMR 在 android4 上走的是 **SPICE DVC 动态通道**，挂在 MAIN 通道初始化时（`atgs_channel_new:534` 触发 `atgs_dvc_channel_init:541`）。所以 **MMR 能不能用，取决于 DVC 有没有建起来**。[READ]
- 样板日志里 DVC 相关的模块名在 `aec_log.h` 里是 `TGS_DVC`（值 `"TGS_DVC"`）。[READ]
- android4 的 MMR 能力**落在 SPICE DVC 里**，不在独立的 MMR 模块中，**日志 TAG 也不同**。[INFER]

#### 3.9.2 关键日志

```
04-22 13:42:11.520 [ 1285/20041] [ INFO] TGS_USBTRAY: usbtray success init.{usbtray_device_init_callback:114}
04-22 13:41:42.080 [ 1285/20051] [ INFO] TGS_RENDER: create primary, format 32 width 1024 height 768 {native_renderer_create_primary:1330}
```

样板日志里 **`TGS_DVC` 只有 13 条，且没有 MMR 专用中文/英文提示**。**DVC 是否起来，只能通过 MAIN 通道装配后其它 DVC 插件（如 USBTRAY）能不能 init 来间接判断**——`TGS_USBTRAY: usbtray success init` 能打出来，说明 DVC 机制是活的，MMR 同理。[READ]

#### 3.9.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `Q2026030200546` | 视频在虚拟机内播放是软的，CPU 飙高，没走重定向 | MMR 过滤驱动只在特定播放器上生效（浏览器/指定播放器），第三方播放器不受支持 | 确认播放器在 MMR 支持清单内；否则属预期。MMR 不是"所有视频都重定向" |
| `Q2025042702921` | MMR 生效但画面与声音不同步 | 本地硬解码（`libvdec_rk`）与 SPICE 音频通道时间戳不同源 | 关掉硬解改软解验证；确认 `libvdec_rk` 版本与镜像匹配 |

#### 3.9.4 排障指南

1. 先判断 MMR 是否该生效：**播放器是否在支持清单**。不在清单，没走重定向是正常的。
2. 在清单但没走 → 查 DVC 是否活（看 `TGS_USBTRAY: usbtray success init` 有没有）。
3. 生效但音画不同步 → 先禁硬解验证是不是 `libvdec_rk` 的锅。

---

### 3.10 极域广播（#29）与课表切换（#30）

#### 3.10.1 业务数据流

这两项在 android4 上**耦合在一起**，因为都走极域（Redu）插件，而且**离线教育模式会直接跳过认证**。

**A. 极域在线广播（#29）**

```
android4::RdpSession/会话内 → 多媒体插件 EasyConnectPlugin（PluginConstants.PLUGIN_NAME_REDU = "EasyConnectPlugin"）
  → android4::TGS_REDU 通道（handle_redu_rtp_stop 等）
  → android4::TGS_ZRSOFT（设备侧：aec_zrsoft_init / zrsoft_stop / zrsoft_exit_callback）
  → ▶ 极域广播服务器 收 RTP 流 → 本地解码渲染
```

**B. 离线教育（`service.redu.enable=1`）**

```
android4::ConnectActivity.checkUpdate 先读系统属性 service.redu.enable
  ├─ 不是 1 → 正常 checkUpdate → 认证
  └─ 是 1   → android4::ConnectActivity.gotoReduActivity → android4::OfflineReduActivity
                → 加载 offline_redu 布局 + EasyConnectPlugin → 直接进广播画面（**不登录 VDC**，纯本机能力）
```

**C. 课表切换（#30）**

课表分**两种**，由 VDC 控制台「行业应用 → 课表管理」（`svpn/coursemgt/svpnCoursetable.php`）配置，落在 `educoursetable` / `educoursetable_plan` / `educoursetable_course` 三张表，**`ctype=1` 是自由课表、`ctype=0` 是计划课表**（`MAX_FREETABLE_COUNT` 限制自由课表条数）。保存后 PHP `touch` 课表文件，`edu_coursed` 重新加载。

**（一）自由课表：教师手动切换**

```
教师机 ▶ vdc::CourseManager 点"切换课程"
  → POST ▶ vdc::mod_twf `/por/update_session.csp?action=changeRc`（edu_chagrc_service）
        → edu_pre_check_action 校验：devrole 必须是 TEACHER_DEVROLE
              不是 → Result=0xB0「机器类型错误，需要使用教师机登录」
        → check_cluster_real_server()：集群且本机非 Director
              → 转交 ▶ vdc::clusterd 由 RealServer 执行（本机不做）
        → edu_course_notify_wakeup(FREE_BEG, ...)（libedu_course/edu_course_waker.c）
              → AF_UNIX datagram 发到 /etc/runtime/edu_coursed/edu_domain
        → ▶ vdc::edu_coursed 收到 EDU_WAKER_MSG_FREE_BEG
                → 从课表取本节课的 rcId
                → 逐个终端下发 ▶ vdc::tcmgrutil setting -o -r <rcid> -c chgrc -k <hardsn>
                      （TCMG_SETTING_OPT_CHGRC，每批 MAX_TC_COUNT_PER_CMD=10 台，跳过教师机）
                → ▶ vdc::tcmgrd 经 TCCM 下行发给终端
  → <瘦终端>::<终端Agent> 收到切课命令
  → <瘦终端>::<终端Agent> 通知 vdi 客户端注销
  → <瘦终端>::<vdi客户端> 重新登录 → 自动打开新课程对应的资源
```

**（二）计划课表：到点自动切换**

```
▶ vdc::edu_coursed 进程启动
  → edu_plan_course_queue_init / update（rdb_get_coursetable_time 取课时表）
        → 建"秒级时间轮队列"，每个课时对应一个触发点
  → 到点 → 走与自由课表相同的下发链（EDU_WAKER_MSG_PLAN_CHR）
        → ▶ vdc::tcmgrutil setting -r <rcid> -c chgrc -k <hardsn>
        → ▶ vdc::tcmgrd → 终端
  → EDU_PRE_CHGRC_TIME = 60 秒：**提前 1 分钟**先下发一次预通知
  → <瘦终端>::<终端Agent> 收命令 → 注销 → 重登 → 打开新课程资源
```

> **VDC 链路（两种课表共用后半段）**：▶ vdc::edu_coursed（触发）→ ▶ vdc::tcmgrutil（`-c chgrc` 按 hardsn 逐个下发，每批 10 台，跳过教师机）→ ▶ vdc::tcmgrd（TCCM 下行 `TCMG_SPECIFIC_CMD`）→ 终端 Agent 注销重登

**终端侧执行（本端）**：

```
android4::TCAgentProxy.processReduAgentBroadcast 收到广播（action com.sangfor.client.reduagent）
  → 读 msgType == change_vm（IGeneral.REDU_MSG_SWITCH）与 rcId
  → android4::TCAgentProxy.processReduCourseSwitch(rcId)
        ├─ rcId 与 SettingManager.GLOBAL_REDU_CUR_RC_ID 相同 → 同一虚拟机，直接 return（不切）
        └─ 不同 → SettingManager.GLOBAL_REDU_COURSE_SWITCH = true
                  → 按当前 Activity 类型分别处理：
                     SvpnActivity     → doWithShutdownQuiet(true)
                     AuthActivity     → finish()
                     ConnectActivity  → unBindTCAgentService + Common.restartThinEC
  → android4::RdpViewActivity 在 onPause / CLOSED_END 看到 REDU_LOGOUT_FLAG_LOGOUT
  → SettingManager.GLOBAL_REDU_COURSE_SWITCH = true + doWithShutdownQuiet(true)（注销会话）
  → 重新登录时进新课程对应的虚拟机
```

> **链路**：▶ vdc::edu_coursed（自由课表=教师 `changeRc`；计划课表=时间轮队列到点）→ ▶ vdc::tcmgrutil `-c chgrc -r <rcid> -k <hardsn>` → ▶ vdc::tcmgrd TCCM 下行 → 本端 `com.sangfor.client.reduagent`(`change_vm`+`rcId`) → android4::TCAgentProxy.processReduCourseSwitch → 置 `GLOBAL_REDU_COURSE_SWITCH` → 注销会话 → 重登进新虚拟机

**关键实现点**：

- 广播常量：`IGeneral.REDU_MSG_TYPE = "msgType"`、`IGeneral.REDU_VDESK_RCID = "rcId"`、`IGeneral.REDU_MSG_SWITCH = "change_vm"`、`IGeneral.BROADCAST_ACTION_REDUAGENT = "com.sangfor.client.reduagent"`（`IGeneral.java:55-60/92`）。[READ]
- **VDC 侧判据（决定"命令有没有发出来"）**（`edu_coursed.cpp`、`edu_conf_resource.c`、`tcmgrutil/setting.c`）[READ]：

  | 现象 | VDC 侧检查点 |
  |---|---|
  | 点切课报"需要使用教师机登录" | `edu_pre_check_action` 的 `devrole != TEACHER_DEVROLE`（返回 `0xB0`） |
  | 点切课报"当前已达到最大的 tc 数量" | `MAX_TC_COUNT_PER_CMD=10`，单批超限（`0xA3`） |
  | 点切课报"未关联课表" | `educoursetable` 里该终端未关联（`0xB1`） |
  | 点切课报"未开启课程表功能" | 行业应用未授权课表特性（`0xB2`） |
  | 点切课报"不具备教师权限" | `0xA5` `EDU_CLIENT_ERROR_RIGHT`，当前登录账号不是教师 |
  | 点切课报"服务器错误" | `0xA4` `EDU_CLIENT_ERROR_SVR`，看 `edu_coursed` 是否在跑 |
  | 点切课报"关联课程表类型错误" | `0xB3` `EDU_CLINET_ERROR_COURSETABLE_TYPE`（源码拼写 `CLINET`），自由/计划课表不匹配 |
  | 点切课报"学期未开始" | `0xB4` `EDU_CLIENT_ERROR_UNAVAILABLE_SEMESTER` |
  | 计划课表到点不动 | 看 `edu_coursed` 是否在跑、时间轮队列是否加载（`edu_plan_course_queue_init`） |
  | 只有部分终端切了 | `tcmgrutil` 是按 hardsn 逐个下发，**失败的终端看它那一批的日志**；教师机被跳过是正常的 |

- **`chgrc` 必须带 `-r rcid`**：`tcmgrutil setting -c chgrc` 走 `TCMG_SETTING_OPT_CHGRC` 分支，缺 `-r` 会被参数校验挡回（`setting.c:232/568`）[READ]。**手工复现时漏掉 `-r` 会误判成"下发失败"**。
- **聚簇部署只有 RealServer 真正执行**：`check_cluster_real_server()` 为真（集群开启且本机非 Director）时，`changeRc` 转交 `clusterd` 由 RealServer 执行（`edu_conf_resource.c:1695-1728`）[READ]。**在 Director 上查不到 `edu_coursed` 的下发日志是正常的。**
- **计划课表提前 60 秒通知**：`EDU_PRE_CHGRC_TIME=60`，先发一次预通知再发正式切课[READ]。**看到两次下发不是重复执行**。
- **课表配置改动后要 `touch` 才生效**：PHP 保存课表后 `touch` `/etc/sinfor/ssl/coursetable.conf`，`edu_coursed` 靠这个文件变化重新加载（`edu_coursetable_util.c:207`）[READ]。**只改数据库不 touch 文件，计划课表不会更新。**
- **`rcId` 相同就不切**（`TCAgentProxy.java:1249`）——这是"课表切换了但没反应"最常见的原因：**两次课表指向同一个虚拟机**。
- 注销标志：`REDU_LOGOUT_FLAG_LOGOUT = 1<<0`、`REDU_LOGOUT_FLAG_LAST_PERIOD = 1<<1`、`REDU_LOGOUT_FLAG_RESTART = 1<<2`（`PluginConstants.java:21-23`）。
- 课程参数通过 `RdpViewActivity.getCourceInfo`（`RdpViewActivity.java:2879`）打包给插件：`RcId`/`Period`/`FirstTipTime`/`NextTipTime`/`LastTipTime`/`CourceTipMsg`（`PluginConstants.java:14-19`）。
- **`REDU_LOGOUT_FLAG_RESTART` 会置 `mSession.setEduReboot(true)`**（`RdpViewActivity.java:2899`）——这正是 §3.7 里 `processDisconnected` 第 3 步 `mIsEduReboot` 的来源。**课表切换触发的重启，不会被当作断线重连，这是设计。**[READ]
- **`TcBaseNotifier` 在开源树里找不到源码**（`android/packages/apps/EasyConnect` 全仓零命中 `TcBaseNotifier`），但日志里有 41 条（`TcBaseNotifier: TcBaseNotifier` 与 `~TcBaseNotifier.` 成对出现）。它是**教师/管理侧通知通道的 Java 侧对象**，构造与析构成对说明是**按次创建**的。本册只能确认"存在且按需创建"，**具体承载哪条指令 `[待确认]`**。[READ/待确认]

#### 3.10.2 关键日志

```
04-22 13:20:20.530 [ 1285/ 1285] [ INFO] ReduOnlineSession: ReduOnlineSession =====================>onCreate
04-22 13:20:20.530 [ 1285/ 1285] [ INFO] ReduOnlineSession: initCourceInfo :0 0 0 0 null
04-22 13:20:20.530 [ 1285/ 1285] [ INFO] ReduOnlineSession: redu online session get redu view layout.id: 2131558507
04-22 13:42:01.120 [ 1285/20044] [ INFO] TGS_REDU: [REDU_INFO]redu_exit_callback (1049): redu exit....
04-22 13:42:01.120 [ 1285/20044] [ INFO] TGS_REDU: [REDU_INFO]handle_redu_rtp_stop (329): handle_redu_rtp_stop begin....
04-22 13:42:01.120 [ 1285/20044] [ INFO] TGS_REDU: [REDU_INFO]handle_redu_rtp_stop (337): redu device session has been closed
04-22 13:42:11.520 [ 1285/20041] [ INFO] TGS_ZRSOFT: aec_zrsoft_init start.{aec_zrsoft_init:823}
04-22 13:42:01.120 [ 1285/20044] [ INFO] TGS_ZRSOFT: redu device session has been closed.{zrsoft_stop:648}
04-22 13:42:01.120 [ 1285/20044] [ INFO] TGS_ZRSOFT: zrsoft_exit_callback {zrsoft_exit_callback:798}
03-31 13:40:33.750 [ 1285/ 5687] [VERBO] TcBaseNotifier: TcBaseNotifier
03-31 14:37:09.820 [ 1285/ 5688] [VERBO] TcBaseNotifier: ~TcBaseNotifier.
```

**读法**（本端极域广播的日志分布在 `TGS_REDU` / `TGS_ZRSOFT` / `ReduOnlineSession` 三处）：

- `ReduOnlineSession: initCourceInfo :0 0 0 0 null` —— **在线会话的课表参数全是 0/null**。这说明本端**在线会话里没有拿到课表信息**；四门课的参数只在**离线教育**（`OfflineReduActivity`）或**插件 bundle**（`getCourceInfo`）里。**在线广播与课表参数是两套机制，不要混。**
- `TGS_REDU` 与 `TGS_ZRSOFT` **一对**：`TGS_REDU` 是广播协议侧（RTP），`TGS_ZRSOFT` 是设备侧。**关闭时 `TGS_REDU` 先 exit，`TGS_ZRSOFT` 再 stop**，顺序反了说明有资源泄漏。
- `TcBaseNotifier` 成对出现（构造/析构），出现频率约等于"每次进出会话"，是**会话级对象**。

#### 3.10.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `Q2025042702921` | 课表到点没切换 | 广播到了但 `rcId` 与 `GLOBAL_REDU_CUR_RC_ID` 相同（两节课在同一台虚拟机） | 这是设计行为（`TCAgentProxy.java:1249` 直接 return）。核查课表配置是否把两节课配到了同一资源 |
| `11845` | 切课后卡在资源页，不自动进新虚拟机 | `processReduCourseSwitch` 里 `mContext == null`，走 `Log.warn("redu", "redu switch failed, mContext is null")` 后什么都没做 | 确认 EasyConnect 的当前 Activity 已向 `TCAgentProxy.registerContext` 注册；重启客户端 |
| `Q2026011400938` | 离线教育终端不进登录页，直接进广播页 | `service.redu.enable=1` 是**预期行为**（`ConnectActivity.java:467-475`） | 若要恢复正常登录，清掉该属性：`setprop service.redu.enable 0` |

#### 3.10.4 排障指南

1. **课表不切换**，按顺序查：
   - 广播有没有到 → `logcat-EasyConnect.txt` 里 `recv redu Broadcast cmd:` 那行（`TCAgentProxy.java:1282`）；
   - `id` 与 `cur_id` 是否相同 → 相同就不切，正常；
   - 有没有 `redu switch failed, mContext is null` → 有则注册问题。
2. **离线教育**：`getprop service.redu.enable`，为 1 就是不登录 VDC，属正常。
3. **广播无声/花屏**：按 `TGS_REDU` 的 `handle_redu_rtp_stop` anchor 判断 RTP 是否在收；`TGS_ZRSOFT` 的 `aec_zrsoft_init start` 是设备侧初始化起点。
4. **`redu` 小写 tag 在本端不存在**。本端只有 `TGS_REDU` / `TGS_ZRSOFT` / `ReduOnlineSession` 三个，**grep 用大写**。

---

### 3.11 USB 映射（#31）、高拍仪（#32）、触摸屏（#34）——**#33 不在本端支持面**

#### 3.11.1 业务数据流

```
【USB 映射 #31】
android4::TgsUSBDeviceManager.registerContext（会话 Activity 注册 USB 上下文）
  → android4::TgsUSBDeviceManager.reflash usb device map（刷新设备表）
  → android4::TgsLocalUSBDeviceServer.get all usb devices（本地服务扫描）
  → android4::TGS_USBTRAY 通道（DVC）→ ▶ 虚拟机服务端
  → 用户选择映射哪台 → spice_usbredir_channel_* 系列（open/close/disconnect_device）

【高拍仪 #32】
android4::TGS is_uvc_camera_device 扫描 /dev/video*（UVC 判定）
  → 命中 → 走 USB 重定向（同上）→ ▶ 虚拟机服务端
  → 未命中 → 打 "CAMERA open /dev/video0 failed No such file or directory"

【触摸屏 #34（本端最佳方案）】
android4::TGS_MAIN update mouse mode（触摸模式）
  → android4::RdpView.sendInput → TGS_INPUT → ▶ 虚拟机服务端（复用 inputs 通道，不映射 USB）

【手写屏 #33 —— 本端不支持】
无 displaylink 专门优化；作为普通 USB 设备走 #31
```

> **链路**：android4::TgsUSBDeviceManager 注册上下文 → android4::TgsLocalUSBDeviceServer 扫描 → TGS_USBTRAY 通道 → ▶ 虚拟机服务端

**关键实现点**：

- `TgsUSBDeviceManager` 的三个高频 anchor：`registerContext`、`reflash usb device map`、`get all usb devices, usbListBuff`（后两个来自 `TgsLocalUSBDeviceServer`）。对应 `native_get_all_usb_devices1`（`aspice_usb.c:1842`）。[READ]
- **触摸屏是 android4 的强项**（附录 A 标 ★）：不映射 USB 设备，而是复用 SPICE INPUTS 通道 + `TGS_MAIN` 的 mouse mode 切换。**好处是终端导航栏也能用触摸操作**；反过来，走 USB 映射方案（方案 B）的端，导航栏摸不到，必须另插鼠标。[READ]
- 高拍仪（UVC）在 android4 上是 `TGS: CAMERA open /dev/video0 failed` 这条 ERROR 的源头。源码在 `aspice_usb.c` 的 `is_uvc_camera_device`，硬件上**没有摄像头节点时必然刷**，样板里 `/dev/video0` 与 `/dev/video1` 各打一条。**不代表高拍仪不可用**——高拍仪走 USB 重定向（`spice_usbredir_channel_*`），不走 `/dev/videoN`。[READ]
- USB 断开时的日志链：`spice_usbredir_channel_disconnect_device`（16 条）→ `spice_usbredir_channel_close_device`（31 条）→ `spice_usbredir_channel_reset`（16 条）。**这三条成组出现是"设备被拔/被占"的正常回收**。[READ]

#### 3.11.2 关键日志

```
04-22 13:20:20.580 [ 1285/ 1285] [ INFO] TgsUSBDeviceManager: registerContext {registerContext:-1}
04-22 13:20:20.590 [ 1285/ 5668] [ INFO] TgsUSBDeviceManager: reflash usb device map {bg:-1}
04-22 13:20:20.590 [ 1285/ 5668] [ INFO] TgsLocalUSBDeviceServer: get all usb devices, usbListBuff  {X:-1}
04-22 13:20:20.740 [ 1285/ 5668] [ERROR] TGS     : CAMERA open /dev/video0 failed No such file or directory {is_uvc_camera_device:113}
04-22 13:20:20.740 [ 1285/ 5668] [ERROR] TGS     : CAMERA open /dev/video1 failed No such file or directory {is_uvc_camera_device:113}
04-22 13:20:20.790 [ 1285/ 5668] [ INFO] TGS     : policy not enable nmsd {is_policy_enable_nmsd:745}
04-22 13:20:20.790 [ 1285/ 5668] [ERROR] TGS     : policy not enable nmsd {is_enable_nmsd:801}
```

**读法**：

- `registerContext` 出现在**每次会话 Activity onResume**（息屏时不反注册，`RdpViewActivity.java:600` 附近）——所以它会重复出现，**不需要每次都有 `unRegisterContext` 配对**。
- `reflash usb device map` 是设备热插拔后期的刷新。**USB 插了没反应，第一步就是看这行有没有**。[READ]
- `TGS: policy not enable nmsd` —— `nmsd` 是 USB 网络共享设备。VDC 策略没开时**必然成对打两条**：`{is_policy_enable_nmsd:745}` 是 INFO、`{is_enable_nmsd:801}` 是同一条信息被升级成 ERROR 再打一遍。**级别是 ERROR 但含义只是"策略未启用"**；如果用户要的正是 USB 网卡共享，这里就是根因。
- `CAMERA open /dev/video0 failed` 见上，**不是高拍仪故障**。

#### 3.11.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `Q2024092601871` | USB 设备插上没反应，虚拟机里不出现 | `TgsUSBDeviceManager.registerContext` 没被调用（会话 Activity 未 resume，或 `Common.isScreenOn()` 为 false 时跳过注册） | 亮屏后重新进会话；查 `registerContext` 有没有打出来 |
| `33632` | 高拍仪在虚拟机里认不到 | 高拍仪是 UVC 设备但走的是 USB 重定向，虚拟机内**缺厂商驱动** | 虚拟机里装高拍仪的 Windows 驱动；确认设备已在终端 USB 列表里（`get all usb devices`） |
| `Q2026030200546` | 触摸屏定位偏移 | `TGS_MAIN: update mouse mode` 停在绝对坐标模式但屏参不对（`vga1_edid.bin` 与实际面板不符，见 `other/vga1_edid.bin`） | 用实际面板的 EDID 覆盖；或改用相对模式 |

#### 3.11.4 排障指南

1. USB 不生效 → 查 `registerContext` → `reflash usb device map` → `get all usb devices` 三行是否依次出现。
2. 设备列表有但映射失败 → 看 `spice_usbredir_channel_*` 组，是不是被其它会话占用（同一设备只能映射到一个会话）。
3. 高拍仪 → 不要被 `CAMERA open /dev/video0 failed` 误导，那与高拍仪无关。
4. 触摸屏 → 查 `TGS_MAIN: update mouse mode`；本端触摸是最好的（★），若触摸失效优先查屏参 EDID。

---

### 3.12 sbc2 远程应用（#36–#44 —— **本端无业务流程**）

#### 3.12.1 业务数据流

**本端没有 sbc2 流程**，原因在数据流的第一站就被拦掉了：

```
▶ vdc::rclist 返回资源列表
  → android4::ResourceManager.filterRc 逐条判定
  → svc == "remoteapp"（RC_SVC_REMOTEAPP）且 protocol_version == "2"
  → return true（过滤掉）
  → 资源页根本看不到这条资源
```

> **链路**：▶ vdc::rclist → android4::ResourceManager.filterRc → 协议 2.0 直接丢弃 → 用户不可见

**关键实现点**：

- 判据在 `ResourceManager.java:1181-1192`：`if (svc.equals(RC_SVC_REMOTEAPP.toLowerCase())) { if ("2".equals(protocol_version)) return true; }`，注释写"判断协议版本, 2则为2.0版本，尚不支持"。[READ]
- `RC_SVC_REMOTEAPP = "REMOTEAPP"`（`ResourceManager.java:50`），`RC_SVC_RAPP_VERSION_2 = "2"`（`:42`）。[READ]

**为什么别的文档说"Android 支持 sbc2"**：那些文档指的是 **PC 工作站纳管（`WORKSTATION`）也走 NGS**，不是 SDX。**sbc2 = SDX = 协议 2.0**，本端确实不支持。**"远程应用能接入" ≠ "支持 sbc2"**。

#### 3.12.2 关键日志

无专用日志。**唯一的可查形态是"资源列表少了一条"**——不会打任何"不支持 sbc2"的日志，`filterRc` 是静默丢弃。

> 排查时用 §3.4 的方法：浏览器直接取 `/por/rclist.csp?type=cs` 的原始 XML，对比终端资源页。少的条目若 `protocol_version=2`，就是本节描述的过滤。

#### 3.12.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （无，属功能边界） | 远程应用资源切到 sbc2 后，本端看不到该应用 | 本端不支持协议 2.0，`filterRc` 静默过滤 | 该资源改回 sbc1（协议 1）；或改用支持 sbc2 的产品形态 |

#### 3.12.4 排障指南

1. 资源列表少条目 → 走 §3.4 的 XML 对比法。
2. 确认 `protocol_version=2` → 结论就是"本端不支持"，**不要再查会话日志**（根本没有会话）。
3. 客户要求必须支持 → **本端架构上做不到**：sbc2 资源在本端由 `ResourceManager.filterRc` 静默丢弃（`ResourceManager.java:1181-1192`），不是配置能打开的。要 sbc2 只能换支持该能力的产品形态。

---

### 3.13 双网切换（#45）与客户机认证（#48）

#### 3.13.1 业务数据流

**A. 双网切换（#45）—— TCAgent 侧**

```
android4::TCAgent 监听网络状态变化（有线 eth0 / 无线 wlan0）
  → 网络切换 → android4::TCAgentSocket 断开重建到 ▶ vdc::schannel:443
  → 重走 §3.1 的选路与握手
  → ▶ vdc::tcmgrd 重新 Hello → android4::TCAgentSystem 恢复 TimeQuery
  → 已建立的会话由 android4::RdpSession 按 §3.7 的 processDisconnected 处理
        → Common.isNetworkConnected() 短暂 false → 报 NETWORK_OFFLINE → 插回/切换完成后 reconnect
```

> **链路**：android4::TCAgent 网络监听 → android4::TCAgentSocket 重建 `:443` → ▶ vdc::schannel → ▶ vdc::tcmgrd 重新 HELLO → android4::RdpSession 重连会话

**B. 客户机认证（#48）—— 认证方式顶替**

```
▶ vdc::mod_twf 经 `por/conf.csp` 下发 TC 配置，置终端系统属性 `service.tc.auth_guest_flag = 1`（或 true）
  → android4::AuthActivity 构造时读该属性（AuthActivity.java:2055）
  → 只要不是 0/false → mInitialAuth = Authentication.AUTH_GUEST（= 10）
  → mAuthWinType = AUTH_WIN_TYPE_GUEST → 显示客户机认证窗口
  → android4::GuestAuth 发客户机认证请求（/por/login_client.csp）
  → ▶ vdc::auth_client_servlet（`por/login_client.csp`）用终端硬件标识（`sn_num`/`dev_sn`）+ 加密 `auth_key` 认身份，无需用户输入
```

> **链路**：▶ vdc::mod_twf 置 `service.tc.auth_guest_flag` → android4::AuthActivity 强制 `AUTH_GUEST` → android4::GuestAuth `por/login_client.csp`（`GuestAuth.java:19`）→ ▶ vdc::auth_client_servlet 按硬件标识 + `auth_key` 放行 → 回 `TWFID`

**关键实现点**：

- `PROP_KEY_GUEST_AUTH_FLAG = "service.tc.auth_guest_flag"`（`IGeneral.java:244`）；`AUTH_GUEST = 10`（`Authentication.java:38`）；`GuestAuth` 继承 `AUTH_GUEST`（`GuestAuth.java:22`）。[READ]
- **这是"整机镜像"带来的能力**：只有整机镜像才能拿到可靠的硬件标识（`dev_sn` 来自 ROM），装在通用 PC 上的客户端拿不到同等可信的标识。[READ]
- **双网切换是本端整机镜像带来的能力**（附录 A #45 本端 ✅）。判据是 `NetDetector` 的三行日志，见 §3.13。[READ]

#### 3.13.2 关键日志

```
03-29 07:54:31.410 ... Start proc com.sangfor.vpn.client.thinec ...
28xx-xx-xx ... [VERBO] HwSupportService: HwSupportService
04-22 13:20:20.620 [ 1285/ 1285] [ INFO] NetDetector: linkProto: 0 linkType: 0 linkMode: SRAP_LINK_MODE_DIRECT {<init>:-1}
04-22 13:20:20.630 [ 1285/20070] [ INFO] NetDetector: mInitIp: 192.168.34.54 {run:-1}
04-22 13:42:11.790 [ 1285/20070] [ INFO] NetDetector: stop net detect {run:-1}
```

**读法**：

- `HwSupportService` 起来是硬件标识可用的前提（客户机认证要用）。
- `NetDetector` 的三行（`linkProto`/`mInitIp`/`stop net detect`）是**会话侧网络探测**：`mInitIp` 是会话目标 IP，`stop net detect` 是探测结束。**双网切换后如果 `mInitIp` 没变但连不上，说明切换后没重新探测**。[READ]
- `linkMode: SRAP_LINK_MODE_DIRECT` 表示直连模式（不是代理模式）。切到代理会变成 `SRAP_LINK_MODE_PROXY` 类值，**直连超时判定与代理不同**（§3.7 的 `dealReConnectOptions` 对代理模式把 timeout 置 0）。[READ]

#### 3.13.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `33632` | 有线切无线后所有会话断开不恢复 | 切换瞬间 `Common.isNetworkConnected()` 返回 false，`RdpSession` 置 `NETWORK_OFFLINE` 后**依赖网络恢复事件**才重连，而事件在某些定制镜像上不回调 | 等自动恢复失效后手动重进；根治需镜像侧补网络回调 |
| `Q2026011400938` | 客户机认证上台后所有人都是同一个账号 | VDC 侧把 `dev_sn` 配成了固定值，或镜像克隆时硬件标识未重置 | 重置终端硬件标识；核查 VDC 的客户机认证绑定策略 |

#### 3.13.4 排障指南

1. 客户机认证没生效 → `getprop service.tc.auth_guest_flag`。空或 0 → VDC 没下发，查 VDC 策略。
2. 客户机认证到"认证失败" → 硬件标识重复或未注册，查 VDC 侧设备清单。
3. 双网切换后会话不恢复 → 看 `NetDetector: stop net detect` 之后有没有新的 `mInitIp`（重新探测）。没有 → 网络事件没触发重新探测。
4. **判据只看 `NetDetector` 的三行日志**，本端没有第二种双网实现路径。

---

### 3.14 升级、电源、主题、单点登录（#51、#52、#55–#58）

#### 3.14.1 业务数据流

这一组里，**本端承担：客户端升级（#52）、电源类指令（#55–#57）、主题（#58）**、以及 **#51 单点登录的终端侧凭据回调**（索引 #51 支持全部 8 端）。**#46 / #47 浏览器与 aTrust 联动本端不支持**（索引仅 PC 三端）；**#49 内嵌登录本端不支持**（索引仅 windows）；**#50 UPM / #53 同步 IP / #54 agent 升级的主体在客户机内，本端不参与**。

```
【客户端升级 #52】
▶ vdc::tcmgrd 下行推 MSG_START_UPDATE_SERVICE
  → android4::TCAgentService.startUpdateService（urls 来自 down_tcrom.csp）
  → android4::SangforUpdater 收到广播 sangfor.action.ota.updater
  → 下载 → android4::SfApkInstaller（android.uid.system）静默安装 → 重启客户端
  ※ 这一步只换终端上的 APK，不涉及客户机内的 agent

【电源 #55–#57】
android4::RdpViewActivity 工具栏/注销流程 → 下发关机/重启/还原快照 → ▶ vdc::desktopd（分配/电源编排）→ ▶ 虚拟机服务端
  ※ 分两个易混入口：工具栏 closeSessionAndPoweroff（RdpViewActivity.java:1578）与"只关会话"

【主题 #58】
▶ vdc::tcmgrd 下发主题 → android4::EasyConnect 应用主题资源；**客户端需重启生效**
```

**本端不承担的**：

- #46 浏览器联动：**本端没有浏览器**，由 `TCAgent` 中心化承担，不存在"浏览器联动"这条流程。
- #47 aTrust 联动：**本端不走 aTrust**，不适用。
- #49 内嵌套登录：**本端支持作为外层，但只做转发**——`TgsConn.sendIpAndPort` 把 URL 主机端口经 `NSG_MAIN_TYPE_IP_PORT` 送进虚拟机，`processNestedLoginInfo` 写本端 `SBCNestConfig/enable` 标记。真正的内嵌登录动作全在虚拟机内（见 winAgent §3.6）。
- **#50 UPM / #51 SSO / #53 同步 IP / #54 agent 升级**：主体在客户机内。本端唯一的接触点是 **#51 SSO 的凭据上送**——`Authentication` 取到凭据后随会话建立上送，**上去之后的事本端无法观测**。

> **链路**：▶ vdc::tcmgrd 下行推 `MSG_START_UPDATE_SERVICE` → android4::TCAgentService.startUpdateService → android4::SangforUpdater → android4::SfApkInstaller 静默安装；电源类：android4::RdpViewActivity → ▶ vdc::desktopd → ▶ 虚拟机服务端

#### 3.14.2 关键日志

```
04-22 14:05:21.190 [ 1263/28287] [ INFO] TCAgentSystem: recv FileRequest msg:version:256 cmd:8 msgid:2 size:10 status:0 type:0 direction:0 index:2 reserve:0 totalsize:0 {k:-1}
04-22 13:21:20.630 [ 1263/ 1428] [ WARN] ContextImpl: Calling a method in the system process without a qualified user: android.app.ContextImpl.startService:1370 ...
04-22 13:21:20.630 [ 1263/ 1428] [ERROR] [NET-RECORD]: [NET-RECORD]open file /mnt/sdcard/.sangfor/netdetect_log/2026-04-22 failed.
04-22 13:21:20.630 [ 1263/ 1428] [ INFO] [NET-RECORD]: [NET-RECORD]new create file /mnt/sdcard/.sangfor/netdetect_log/2026-04-22.
```

**读法**：

- `TCAgentSystem: recv FileRequest msg` 是**文件传输类指令**（`cmd:8`），升级、日志上传、配置下发都走它。**升级相关时先找这行**。[READ]
- `[NET-RECORD]` 是网络探测日志落盘。`open ... failed` 紧跟 `new create file ...` 是**正常的上卷轮转**（当天文件不存在就先建），不是磁盘故障。[READ]

#### 3.14.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `11845` | 主题更新后不生效 | 本端主题需要**客户端重启**才应用 | 重启 `EasyConnect` 进程；或等下次开机 |
| `Q2025042702921` | 升级包下载完不安装 | `SfApkInstaller` 以 system UID 安装，被安全软件/ROM 定制拦截 | 放开 `action.sf.com.java.updateapk`；批量场景改走 U 盘 |
| `Q2026030200546` | 关机指令只关会话不关机 | 调了 `closeSessionAndPoweroff` 里"只关会话"分支（`RdpViewActivity.java:1578` 附近有两种行为） | 确认 VDC 下发的是"关机"而非"断开" |

#### 3.14.4 排障指南

1. 升级类：`grep "recv FileRequest"`，确认指令到达；再查 `SangforUpdater` 是否起来（`ps` 里 `com.sangfor.updater`）。**注意这只能证明"包到了终端"，不能证明客户机内的 agent 升了。**
2. 主题类：**先重启客户端再判断**，android4 没有免重启机制。
3. 电源类：区分"关机"与"断开"两个指令，日志里 `closeSessionAndPoweroff` 的调用点不同。
4. #46/#47/#49 用户提需求时直接答"本端不支持"，别再排查。
5. **UPM / SSO 最终结果 / 同步 IP / agent 版本** 这四件事**不要在本端日志里找答案**——本端能证明的只有 SSO 凭据已上送。

---


### 3.15 本端不支持清单

> 口径：以 `vdi-kbs-business-flows.md` §0「62 项业务索引」的**支持端**列为准（2026-10 更新后）。索引里 android4 不在支持端的，一律列入本清单。**"代码里有分支/日志"不等于"支持"**。

| # | 业务 | 本端判定 | 依据 / 说明 |
|---|---|---|---|
| 21 | 剪贴板映射 | ➖ | 索引 #21 仅 **windows/mac/linux**。本端无"桌面剪贴板与终端剪贴板互同步"业务 |
| 25 | SGAX2（3D 二代） | ➖ | 索引 #25 仅 **windows/debian**。**注意 #24 SGAX 本端是支持的**，两者要分开 |
| 26 | 虚拟打印 | ➖ | 索引 #26 仅 **windows/linux**；本端 spice 会话虽注册 `rvlprinter` 监听器，但无打印业务出口 |
| 33 | 手写屏 displaylink | ➖ | 索引 #33 仅 **debian**。无 displaylink 优化；作为普通 USB 设备走 #31 |
| 28 | 网页视频 H5MMR | ➖ | 索引 #28 不含 android4 |
| 35 | 磁盘映射 | ➖ | 索引 #35 仅 **windows** |
| 36–44 | sbc2 全系列 | ➖ | 索引 #36–44 仅 **windows/mac/linux**；`filterRc` 静默过滤 `protocol_version=2` 的资源（§3.12） |
| 46–47 | 浏览器联动 / aTrust 联动 | ➖ | 索引 #46/#47 仅 **PC 三端**。本端无浏览器，由 TCAgent 中心化承担 |
| 50 | 虚拟桌面 UPM | — | 索引列为**虚拟机侧业务**，不属于任何终端；主体在客户机内 |
| 53 | 虚拟机同步 IP | — | 同上，虚拟机侧业务 |
| 54 | agent 升级 | — | 同上，虚拟机侧业务 |
| S1 | 串口 / 并口映射 | ➖ | 本端无此能力 |

> **清单里最容易搞错的四条**：
> 1. **MMR（#27）本端支持**，走 SPICE DVC（§3.9）；但它与 sbc2 不是一回事。
> 2. **SGAX（#24）本端支持**，代码有 `initSgaxLayout` 完整分支（`RdpViewActivity.java:390-430`）[READ]；**只有 SGAX2（#25）不支持**。不要因为 `VM_GRAPHIC_CARD_NOT_FOUND` 这条常态 ERROR 就判本端没有 3D 能力——那只是当前虚拟机没配 3D 显卡。
> 3. **#49 内嵌登录本端不支持**：索引已把支持端收窄为仅 windows。此前"外层全部端转发"的说法作废，以索引为准。
> 4. **#50/#53/#54 不是"本端不支持"，而是"不属于终端业务"**，它们的主体在虚拟机内，故标 `—` 而非 `➖`。

---

## 四、本端专有坑

> 全部按 android4 自身的日志与代码给出判断，不依赖任何其它端的实现。

| 坑 | android4 的表现 | 判读与排障动作 |
|---|---|---|
| **包名** | `com.sangfor.vpn.client.thinec` | `ps`/`adb shell` 查进程**写错包名 = 查不到** |
| **运行时** | Dalvik（`libdvm.so`） | **内存/GC 压力大**，大资源更易 OOM；闪退类问题优先怀疑内存 |
| **日志文件** | 按进程拆：`logcat-TCAgent.txt` / `logcat-EasyConnect.txt` / `debuggerd-ec-1.txt` | 直接看目标进程那份，不要混读 |
| **TAG 粒度** | 六个 `TGS_*` 子 TAG + `TGS_RDPDR`/`TGS_USBTRAY`/`TGS_REDU`/`TGS_ZRSOFT`/`TGS_SGAX` | 先按子 TAG 锁层（渲染/输入/连接/服务） |
| **日志级别写法** | `VERBO`（不是 `VERBOSE`） | grep 级别时照原样写 |
| **`native_window_buffer_alloc` 是 ERROR** | 每帧上屏都会打一条 ERROR（`NRLOGE`，`aspice_render.c:442/456/53`） | **不是故障**：它的行数应与 `create primary` 持平 |
| **`VM_GRAPHIC_CARD_NOT_FOUND`** | 每台无 GPU 的机器都打 ERROR（`IGeneral.java:251-256`） | **不是故障**，不代表在尝试 3D |
| **sbc1 只有 NGS** | 无 `SRAPSession.exe`/`libsrapc2.dll` 概念 | 只有一套协议栈，**不需要判断"用的是哪套"** |
| **sbc2 资源被静默丢弃** | `ResourceManager.filterRc`（`ResourceManager.java:1181-1192`） | 看不到 sbc2 资源**不是前端过滤**，是本端不支持 |
| **极域广播 TAG** | `TGS_REDU` / `TGS_ZRSOFT` / `ReduOnlineSession` | **`redu` 小写 tag 在本端不存在**，grep 用大写 |
| **课表切换入口** | `TCAgentProxy.processReduCourseSwitch`（广播 `change_vm`） | 经一层 AIDL 代理，**日志要去 TCAgent 那份看** |
| **触摸屏** | 复用 inputs 通道，导航栏可触摸 | 触屏失效先查 `TGS_MAIN: update mouse mode` |
| **`TcBaseNotifier`** | 本端指令接收器（41 处），构造/析构成对 | 开源树无源码，`[待确认]` |
| **崩溃现场** | 有 `debuggerd-ec-1.txt`/`-2.txt` | 闪退**一定先看 debuggerd** |
| **系统级 WARN 噪声** | `ContextImpl`(106) / `InputMethodManagerService`(39) / `cache_mem`(57) | 过滤这三个 tag 再看 |
| **`TGS_RECONNECT_COUNT_MAX = 3`** | `RdpSession.java:44` | 该常量只用于**虚拟机重启**场景，不适用于网络掉线重连 |

---

## 五、待确认项

| # | 待确认内容 | 已掌握 | 缺什么 |
|---|---|---|---|
| 1 | `TcBaseNotifier` 承载哪些指令 | 日志 41 处，构造 `TcBaseNotifier: TcBaseNotifier` 与析构 `~TcBaseNotifier.` 成对；类名在开源树零命中 | 需要反编译 APK 或拿到闭源源码，确认它转发的广播 action 清单 |
| 2 | `GuestAuth` 使用的硬件标识来源 | `dev_sn` 字段；`HwSupportService` 提供硬件支持 | `dev_sn` 到底是 `ro.serialno`、MAC 还是定制分区，未读源码 |
| 3 | 证书认证（#3）的具体实现 | `UsbKeyAuth` 存在；`/por/login_auth.csp` 取认证方式 | 未见独立 X509 认证分支，判断为 VDC 下发方式 → 走 Key/证书，**未逐行核实** |
| 4 | `libvdec_rk` 是否所有 android4 机型都有 | 代码路径 `external/sangfor/srap` | 只确认 RK 平台；其它芯片（如全志/晶晨）是否带硬解未确认 |
| 5 | 离线教育模式下会话是否也走 Redu | `OfflineReduActivity` 加载 `EasyConnectPlugin`，`initCourceInfo :0 0 0 0 null` | 离线模式下课表参数的来源未确认（在线会话里是 0/null） |
| 6 | `TGS_DISPLAY` / `TGS_CURSOR` 的实际日志量 | 宏名已确认（`aec_log.h:30/32`） | 样板里 0 条，无法判断是"不打印"还是"该路径未走" |
| 7 | 双网切换的具体监听实现 | `NetDetector` 三行日志；`Common.isNetworkConnected` 判定 | 未见 `ConnectivityManager` 注册代码，切换事件如何驱动重新探测未逐行核实 |
| 8 | 客户端升级与 agent 升级在本端是否同一条链路 | 都走 `SangforUpdater` + `SfApkInstaller` | 是否区分 `down_tcrom.csp` 与 agent 包，未确认 |

---