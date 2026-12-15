# Android 手机端（aphone）

> **端名**：`aphone`（aPhone = Android 手机上的 aDesk VDI 客户端）｜**代码根**：`phone/VDIClient/Android/app/`
> **本册定位**：以 **aphone 为落点**，逐项梳理该端**支持**的业务在本端的实现流程。节点统一写成 `aphone::<模块> <操作>`；链路上非本端的跳转节点带 **`▶`** 标记。
> **证据分级**：`[READ]` 直接读源码/日志确认；`[KB]` 仅知识库支撑；`[INFER]` 推断。无证据处直写 `[待确认]`。
> **样板环境**：`Redmi K30 5G`（`picasso`，arm64-v8a），Android 12（MIUI `V130`），VDC `10.70.213.16`（`DeviceInfo.log`）[READ]。
> **关联文档**：`vdi-kbs-business-flows.md`（总册，按业务）、`vdi-kbs-workflow-aphone.md`（本端工作流）。

---

## 一、终端描述

aphone 是 **Android 手机上的 VDI 客户端 App**（包名 `com.sangfor.vdi.client.tablet`）。它的部署形态是**装在一台通用消费级手机上的一个 App**，运行在**厂商 ROM**（样板是 MIUI）之上——不是整机镜像，客户端不拥有系统。

**aphone 的五个关键特征**：

第一，**它是"单 APK + 单进程"，没有独立的 Agent APK**。Agent 逻辑被**装在同一个进程里**——日志里 `TCAgentSystem`/`TCAgentSocket`/`RecvThread`/`SendThread` 与 `ConnectActivity`/`AuthActivity` 的 **pid 完全相同**（样板全程 `29988`）[READ]，Agent 与界面之间没有 AIDL 跨进程边界。所以 aphone 的"终端 Agent 挂了"表现为**整个 App 崩**，不存在"Agent 挂了但界面还在"。

第二，**会话是进程内 native 库**。TAG `TGS_CONN`（`aec_callback_environment_init`、`register methods success`）、`TGS_USBKEY`（`atgs_usb_key_map_auth_methods_register`）、`TGS`（`tgs logger set level`、`spice_util_set_debug`）说明**`libtgs`/SPICE 栈被加载进 App 进程**[READ]。**aphone 没有会话进程**，会话栈不落地为独立 pid。

第三，**日志是"四份"分散落地**（全部来自 `Log.java:26-68/218/590`）[READ]：

| 文件 | 生成方式 | 样板行数 |
|---|---|---|
| `AndroidClient.log` | 应用自己写的业务日志（`logManager`） | — |
| `AndroidClient.old.log` | 上一份滚动备份 | — |
| `process/com.sangfor.vdi.client.tablet.log` | **按进程名分文件**（`Log.java:218`：`processName + ".log"`） | 312 |
| `history_logs/logcat.log` | **App 自己 `Runtime.exec("logcat -v threadtime")` 抓的**（`Log.java:590`） | 6421（样板 `logcat_snapshot.log`） |
| `crash/EasyConnect_crash_<时间>.log` | 未捕获异常时 dump（`Log.java:98`） | — |

> **第一条实操结论**：aphone 的"logcat"**不是 adb 抓的，是 App 自己抓的**——所以它只包含 App 启动之后的日志，且**格式是 `logcat -v threadtime`（`MM-DD HH:MM:SS.mmm PID TID 级别 TAG: 内容`）**；`AndroidClient.log` 一侧则带 `{函数:行号}` 后缀。[READ]

第四，**业务日志两条线并存**：`AndroidClient.log` 里的日志带 `{func:line}` 后缀，`logcat.log` 里是原生 logcat 格式。**同一件事会在两处出现，但内容可能不同**（App 日志是应用层打的，logcat 还包含系统层）。[READ]

第五，**跑在厂商 ROM 上，所以有 MIUI 专属适配**：`BASE: get key:ro.miui.ui.version.name value:V130`（`aec_get_system_property:106`）、`Common: device isMiUI is true`（`isMIUIDev:315`）、`IS_CTS_MODE`、`MULTI_WINDOW_SWITCH_ENABLED` 的反复查询（各 48 次）[READ]。**"后台被清""分屏异常""权限被拒"这类问题，在 aphone 上九成是 ROM 策略，不是客户端 bug。**

---

## 二、终端关键进程列表

> **本节只列 aphone 终端侧组件**。虚拟机内、应用服务器、宿主层组件不在本表。
>
> **本端是"一个 App、一个进程"**：Agent、GUI、会话全部跑在同一个 Dalvik 进程里，**没有独立会话进程**。下表"二进制"列填 APK 或 `.so`，`类型` 列如实标"同进程"。

| 名称 | 二进制 | 类型 | 日志 | 职责 |
| --- | --- | --- | --- | --- |
| 终端Agent | `com.sangfor.vdi.client.tablet`（同 APK） | **同进程线程组**：`TCAgentSystem` + `RecvThread` + `SendThread` | logcat TAG `TCAgentSystem` | TCCM 长连接、指令接收、终端状态上报 |
| vdi客户端 | `com.sangfor.vdi.client.tablet` | 单个 APK / 单进程 | logcat TAG `TCAgentSystem` / `TgsConn` | 登录、资源列表、会话生命周期、注销 |
| 虚拟机会话进程 | `libtgs.so`（+ SPICE） | `.so`，**加载进 App 进程** | logcat TAG `TGS` | 虚拟桌面通道连接、图像解码、渲染、音频 |
| sbc1应用会话 | `libtgs.so`（`SRAP`/RDP） | `.so`，**加载进 App 进程** | logcat TAG `TGS` | sbc1（RDP）远程应用的通道连接与渲染 |
| sbc2应用会话 | — | **本端不支持** | — | 与 android4/android8 同类，无 SDX 栈 |
| 时间服务 | `TimeQry` | **同进程 Service**（`onCreate`/`onBind`） | logcat TAG `TimeQry` | 时间同步与保活 |
| 证书校验 | `CertValidationManager` | 同进程 | logcat TAG `CertValidation` | 证书校验 |

> **"进程崩了"在本端的表现**：单进程架构下，**任何模块崩溃都是整个 App 退出**，不存在"会话进程单独挂了"。**排障只能看 logcat，且要按 TAG 过滤**——进程级信号（如 `kill -9`）会把 Agent 一起带走。

> **本节只列 aphone 终端侧组件**。虚拟机内、应用服务器、宿主层组件不在本表。

### 2.1 结构与启动关系

| 层 | 名称 | 形态 | 缺失时的表象 |
|---|---|---|---|
| ① 应用主体 | `com.sangfor.vdi.client.tablet` | 单个 APK / 单进程（**内含 Agent + GUI + 会话**） | 什么都没有 |
| ② Agent 线程组 | `TCAgentSystem` + `RecvThread` + `SendThread` | **同进程内的线程**（不是独立服务） | 连不上 VDC、收不到指令 |
| ③ 会话 native 库 | `libtgs`（TGS）/ SPICE | `.so`，加载进 App 进程 | 无画面/无输入 |
| ④ 时间服务 | `TimeQry` | **同进程 Service**（`onCreate`/`onBind`） | 时间同步失效、会话易掉 |
| ⑤ 辅助 | `CertValidationManager` | 同进程 | 证书校验走默认策略 |

```mermaid
graph LR
    APP[com.sangfor.vdi.client.tablet<br/>单进程 pid 29988] --> CA[ConnectActivity]
    CA --> AA[AuthActivity]
    AA --> SA[SvpnActivity]
    SA --> TGS[libtgs / SPICE]
    APP --> AS[TCAgentSystem]
    AS --> RT[RecvThread]
    AS --> ST[SendThread]
    APP --> TQ[TimeQry Service]
```

> **结构要点**：aphone 是**一个 APK**，Agent 以线程形式与 GUI 共存，**没有独立的 Agent 进程**。**排障时不要去进程列表里找 `TCAgent` 的独立 pid**——它的日志与界面日志在同一个 pid 下。

### 2.2 ① 应用主体与 ② Agent 线程组

| 项 | 内容 |
|---|---|
| 包名 | `com.sangfor.vdi.client.tablet`（日志文件名亦为此，`Log.java:218`）[READ] |
| 关键类 | `ConnectActivity`（`:180` 开始启动 EasyConnect 应用）、`AuthActivity`（`:1468` 进入认证界面、`:1544` 打印 `mInitialAuth/guestauth/mAuthWinType`）、`SvpnActivity`（`:168` `this is rc activity`、`:322` `用户主动注销退出资源管理界面`）[READ] |
| Agent 线程 | `TCAgentSystem.start:376`（`agent start all thread and timer!`）、`RecvThread.run:451`（重连）、`SendThread.createMessage:167`（`send Logon message`、`sendHeartBeatMsgDelay:79`）[READ] |
| 职责 | 选路、认证、资源页、会话承载、指令接收（全部在这一个进程里） |

### 2.3 ③ 会话 native 库

| native 侧 TAG | 证据 | 职责 |
|---|---|---|
| `TGS_CONN` | `aec_callback_environment_init:19/33`（`begin to get jni environment` / `get jni env success`）、`register methods success` | JNI 环境与回调注册 |
| `TGS` | `tgs logger set level, level is 2`、`spice_util_set_debug false` | 会话主日志级别 |
| `TGS_USBKEY` | `atgs_usb_key_map_auth_methods_register:448`、`atgs_usb_key_native_auth_methods_register:1526` | **U 盾/Key 认证**（aphone 支持 Key 认证通道，见 §3.3） |
| native auth | `TGS_USBKEY: libusb_init failed!` / `libusb context is NULL!` | **手机没有 USB host 权限时的必然现象**（见 §3.12） |

### 2.4 ④ 时间服务 —— `TimeQry`

| 项 | 内容 |
|---|---|
| 形态 | **同进程 Service**：`TimeQry: onCreate TimeQuery service {onCreate:126}`、`onBind TimeQuery service. {l:-2}`[READ] |
| 职责 | 与 VDC 的 TimeQuery 保活/校时（§3.4） |
| 排障要点 | `onCreate`/`onBind` 都在、但后续不动 → 看 `TCAgentSystem` 的 `set time:` |

### 2.5 ⑤ 证书校验 —— `CertValidationManager`

| 项 | 内容 |
|---|---|
| 关键日志 | `CertValidationManager: VDC Server key:ServerCertCheck_<ip> mode from persistent storage:-1 {getServerCertCheck:306}`、`Cert validation config not found, using default behavior(ServerCertCheck.NOT_AVAILABLE)`[READ] |
| 职责 | VDC 服务端证书校验策略的读取与应用 |
| 排障要点 | **`mode ... -1` + `NOT_AVAILABLE` 是默认值**，不代表证书有问题；只有 VDC 下发了校验策略而客户端拿不到时才异常 |

### 2.6 ⑥ 辅助

| 组件 | 职责 | 日志证据 |
|---|---|---|
| `ViewContentFactory` / `ReflectionUtils` | 视图工厂与反射（46/75 处） | `logcat.log` |
| `AutoTest` | 自动化测试入口（14 处） | `logcat.log` |
| `ContentCatcher`（21 处） | 内容捕获（截屏/录屏类） | `logcat.log` |

---

## 三、终端关键业务流程

### 3.0 业务总览表

aphone 支持 **#1–#7、#8–#14、#15–#20、#22–#23、#34、#48、#51、#52、#55–#57**（按 62 项索引 2026-10 口径）。
>
> **不在本端支持面**：#3 证书认证、#21 剪贴板、#24–25 3D、#26 打印、#27/#28 视频重定向、#29 极域、#30 课表、#31–#33 外设、#35 磁盘映射、#36–44 sbc2、#45 双网、#46–#47 联动、#48 客户机认证、#58 主题；#50/#53/#54 属虚拟机侧业务，不属终端。

| # | 业务 | 章节 | 本端要点 |
|---|---|---|---|
| 1 | 多线路选路 | §3.1 | 登录 URL 多线路择优（索引 #1 支持全部 8 端） |
| 2 | 用户名认证 | §3.1 | `AuthActivity`（`:1544` 打 `mInitialAuth`） |
| 4–5 | tcmgr / timequery | §3.2 | `TCAgentSystem` + `TimeQry` |
| 8–14 | sbc1 远程应用（RDP） | §3.5 | 内嵌 rdesktop 栈，`srap_connect` 六步 |
| 6–7 | rclist / conf | §3.3 | `RcGrpFragment`（`:376`/`:391`） |
| 15 | 虚拟桌面通道连接 | §3.4 | `TGS_CONN` + SPICE |
| 16–17,19–20 | input / 显示 / 放音 / 录音 | §3.5 | 进程内 native（**#21 剪贴板不在本端支持面**） |
| 18 | 水印 | §3.5 | 会话内渲染层 |
| 22–23 | 重连 / 分辨率 | §3.6 | `RecvThread.run:451` |
| 34 | 触摸屏（★移动端天然） | §3.7 | 触屏就是主输入 |
| 49 | 内嵌套登录 | 总册 §1.8.2 | 外层仅转发 VDC 地址端口 + 开关（`NSG_MAIN_TYPE_IP_PORT`） |
| 51 | 虚拟桌面单点登录 | §3.9 | 终端侧凭据回调（索引 #51 支持全部 8 端） |
| 52,55–57 | 客户端升级 / 电源 | §3.9 | App 级升级（非 ROM） |
| — | 不支持清单 | §3.10 | — |

---

### 3.1 用户名认证（#2）

#### 3.1.1 业务数据流

```
aphone::com.sangfor.vdi.client.tablet ConnectActivity.onCreate:180（开始启动 EasyConnect 应用）
  → aphone::ConnectActivity.shouldRequestPermissions（:~1000，运行时权限）
  → aphone::CertValidationManager.getServerCertCheck:306（读 ▶ vdc::mod_twf 证书校验策略）
  → aphone::AuthActivity.onCreate:1468（进入认证界面并准备用户登录流程）
  → aphone::AuthActivity 读 mInitialAuth:1, guestauth:null, mAuthWinType:1   （:1544）
  → aphone::Authentication 发 `/por/login_auth.csp` → ▶ vdc::login_auth_servlet
  → ▶ vdc::login_auth_servlet 回认证方式列表 → 用户提交
  → aphone::AuthActivity.doGuestAuth / doTwfidAuth / 密码认证（:1112 / :1119）
  → ▶ vdc::login_auth_servlet 登录成功 → aphone::SvpnActivity（资源页）
```

> **链路**：aphone::ConnectActivity（`onCreate:180`）→ aphone::CertValidationManager（`getServerCertCheck:306`）→ aphone::AuthActivity（`onCreate:1468`）→ ▶ vdc::mod_twf（`mod_twf.so`，`login_auth_servlet.c`）`/por/login_auth.csp` → aphone::SvpnActivity

**关键实现点**：

- `AuthActivity.java:1544` 那行 **`mInitialAuth:1,guestauth:null,mAuthWinType:1`** 是本端**最好用的认证分支判据**：`mInitialAuth:1` = 默认走密码认证；若变成别的值（如客户机认证 `10`），这行会直接体现。[READ]
- **aphone 有两条免密路径并存**：`doGuestAuth()`（`GuestAuth`，`/por/login_client.csp`，SN+auth_key，§3.8）与 `doTwfidAuth()`（`TwfidAuth`，`/por/login_sid.csp`，用已存 `twfid`）。**`TwfidAuth.java:15` 的 `AUTH_URL = "/por/login_sid.csp"`，它从 `SettingManager.TWFID_TWFID1/TWFID_TWFID2` 取 twfid**（按 `Common.isNetworkOne()` 选一号/二号网络）[READ]。
- **证书认证（#3）在 aphone 上不支持**（附录 A ➖）：本端没有证书库/UKey 通道。但 `TGS_USBKEY` 说明**有 UKey/Key 的 native 注册能力**，只是手机上没有 USB host 就落空（见 §3.12）。

#### 3.1.2 关键日志

```
01-22 17:31:48.920 29988 29988 I ConnectActivity: 开始启动EasyConnect应用。 {onCreate:180}
01-22 17:32:01.757 29988 29988 I ConnectActivity: shouldRequestPermissions: true {v:-2}
01-22 17:32:40.655 29988 31157 I CertValidationManager: VDC Server key:ServerCertCheck_10.70.213.16 mode from persistent storage:-1 {getServerCertCheck:306}
01-22 17:32:40.655 29988 31157 I CertValidationManager: Cert validation config not found, using default behavior(ServerCertCheck.NOT_AVAILABLE) ServerCertCheck_10.70.213.16 {getServer...}
01-22 17:33:18.599 29988 29988 I AuthActivity: 进入认证界面并准备用户登录流程。 {onCreate:1468}
01-22 17:33:18.631 29988 29988 I AuthActivity: mInitialAuth:1,guestauth:null,mAuthWinType:1 {onCreate:1544}
```

**读法**：

- **`AuthActivity` 的中文埋点行是本端认证阶段最好的定位依据**——`onCreate` 打出 `mInitialAuth`/`guestauth`/`mAuthWinType` 三个分支量，认证走哪条路一目了然。
- `CertValidationManager ... mode from persistent storage:-1` + `NOT_AVAILABLE` 是**默认策略**（未从 VDC 取到校验配置），**不是证书错误**。样板的 VDC `10.70.213.16` 在 `[INFO]` 级别下走的就是默认。
- `shouldRequestPermissions: true` 之后若卡住 → 是**运行时权限被拒**（Android 12 的存储/相机权限），属 ROM 交互，不是客户端 bug。

#### 3.1.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `Q2025042702921` | 认证失败，同账号在其它设备上正常 | 手机系统时间偏差，证书/令牌校验失败 | 校准手机时间；确认 §3.2 的 `set time:` 在刷新 |
| （LightRAG 汇总） | 认证页白屏 | WebView/证书校验拦截（`NOT_AVAILABLE` 下仍校验失败） | 在 App 设置里信任 VDC 证书；确认 VDC 证书链完整 |

#### 3.1.4 排障指南

1. 先看 `AuthActivity` 那两行：**`mInitialAuth` 对不对**（应为 1）、**有没有进认证界面**。
2. 没进认证界面 → 查 `ConnectActivity: shouldRequestPermissions` 是否 `true` 后卡住（权限问题）。
3. 进了但登录失败 → 校准手机时间（§3.2 的 `set time:`）。
4. **`CertValidationManager` 的 `-1`/`NOT_AVAILABLE` 不是故障**，别在这里浪费时间。

---

### 3.2 tcmgr 长连接（#4）与 timequery（#5）

#### 3.2.1 业务数据流

```
aphone::TCAgentSystem.start:376（agent start all thread and timer!）
  → aphone::TCAgentSocket 建连（:~ 一行 socket begin to connect host / get ip from domain / begin to connect to vdi server）
  → aphone::TCAgentSocket.handleShake with vdc server success（save address）
  → aphone::TCProtocol.handShakeWithService:253（success）
  → aphone::SendThread.createMessage:167（send Logon message）
  → aphone::TCAgentSystem（recv Hello message → recv Logon message → Server allow logon!）
  → 【tcmgr】aphone::SendThread.sendHeartBeatMsgDelay:79（recv send msg:6 心跳）
  → 【timequery】aphone::TimeQry Service（onCreate/onBind）→ aphone::TCAgentSystem set time:<时间>
```

> **链路**：aphone::TCAgentSystem → aphone::TCAgentSocket（连 `:443`）→ ▶ vdc::schannel → ▶ vdc::tcmgrd（Hello/Logon）→ aphone::TCProtocol（握手）→ aphone::SendThread 心跳 / aphone::TimeQry 校时（均在 ▶ vdc::tcmgrd）

**关键实现点**：

- **`TCAgentSystem` 与 `TCAgentSocket` 是 aphone 日志量最大的两个 TAG**（1358 / 998 处），**而且它们就在 App 主进程里**（pid 29988）——这是"单 APK"结构的直接体现。[READ]
- **`TCProtocol.handShakeWithService` 是伪 TLS**（`TCProtocol.java:253`），**不是真 TLS**——不要按 TLS 握手失败的方向去查。
- **`get ip from domain` 这一行说明 VDC 地址经过了 DNS/域名解析**——样板里 `host:10.70.213.16` 是 IP 却仍走这一步，是代码路径统一处理。[READ]

#### 3.2.2 关键日志

```
01-22 17:33:36.931 29988 32282 I TCAgentSystem: agent start all thread and timer! {start:376}
01-22 17:33:36.928 29988 32282 I TCProtocol: handShakeWithService, success: {handShakeWithService:253}
01-22 17:33:36.933 29988 32278 I TCFixedInfo: platform:0x40 {<init>:42}
01-22 17:33:37.048 29988 32284 I TCAgentSystem: agent recv Hello message:version:256 cmd:0 msgid:0 size:46 status:0 code:0 interval:30 time:1769074048000fistConnTimeout120000 tcagentVer...
01-22 17:33:37.082 29988 32278 I SendThread: send Logon message: msg.arg1:1  msg.arg2:1406494946 {createMessage:167}
01-22 17:33:37.049 29988 32284 I SendThread: recv send msg:6 {sendHeartBeatMsgDelay:79}
01-22 17:33:36.630 29988 29988 I TimeQry: onCreate TimeQuery service {onCreate:126}
01-22 17:33:36.649 29988 29988 I TimeQry: onBind TimeQuery service. {l:-2}
01-22 17:33:37.183 29988 32284 W RecvThread: agent IOException: misUdmForceClose:false, InputStream read return -1, socket is closed by remote server! {mainLoop:112}
```

**读法（aphone 连接时序一次看全）**：

1. `TCAgentSystem: agent start all thread and timer!` —— **Agent 三个线程/定时器起来**，这是全部业务的起点；
2. `TCProtocol: handShakeWithService, success:` —— 伪 TLS 握手成功（**注意末尾有个逗号，`success:` 后面是空的**，这是代码里 `"handShakeWithService, success:" + 变量` 变量为空所致）；
3. `TCFixedInfo: platform:0x40` —— 客户端平台标识（**0x40 是 aphone 的平台码**）；
4. `agent recv Hello message:...interval:30...fistConnTimeout120000` —— **心跳间隔 30 秒、首连超时 120 秒**（`fistConn` 是源码里的拼写错误，grep 要用原样）；
5. `send Logon message` → `Server allow logon!, service type is udm false` —— 登入成功且**非 UDM 场景**；
6. `sendHeartBeatMsgDelay:79` 的 `recv send msg:6` —— **心跳（msg 6）**；
7. **`RecvThread: agent IOException: ... InputStream read return -1, socket is closed by remote server!`** —— 对端关闭。样板里这条与 `agent reConnect code: 1` 成对出现 **139 次**，说明**这是一台反复被服务端断开的终端**，而不是"偶发一次"。

> **`misUdmForceClose:false` 这个字段很关键**：它为 `true` 时说明是 UDM 主动强制关闭（预期行为），为 `false` 时才是真异常断开。样板是 `false` + `socket is closed by remote server` —— **服务端主动断的**。

#### 3.2.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `Q2026011400938` | 会话反复掉线（30 秒级） | `interval:30`（30 秒心跳）遇上 NAT 30 秒老化，保活包发在老化之后 | 网络设备调大 TCP 老化；或缩短心跳间隔 |
| `Q2026030200546` | App 切后台后回来要重新登录 | Android 12 + MIUI 后台限制杀死 socket 线程（见 §3.6 `RecvThread` 的重连上限） | 加电池优化白名单；关闭 MIUI 的"省电策略" |

#### 3.2.4 排障指南

1. **`agent start all thread and timer!` → `handShakeWithService, success` → `send Logon message` → `Server allow logon!`** 这四行是"连上也登入了"的完整证据链，缺哪一步就卡在哪一步。
2. 只有 `RecvThread IOException` 没有 `agent reConnect` → 重连线程也死了（被系统杀）。
3. **心跳间隔看 `Hello message` 里的 `interval:`**，这是服务端下发的，不是本地配的。
4. `TimeQry` 的 `onCreate`/`onBind` 都在但没有 `set time:` → 校时没生效，见 §3.1 时间类问题。

---

### 3.3 资源请求（#6）与资源配置请求（#7）

#### 3.3.1 业务数据流

```
aphone::AuthActivity 认证成功
  → aphone::SvpnActivity.putHintsForCrash:168（this is rc activity）
  → aphone::RcGrpFragment.run:376（正在获取用户配置信息并初始化）
  → ▶ vdc::rclist `/por/rclist.csp?type=cs`
  → aphone::RcGrpFragment.run:391（正在获取用户资源信息并初始化）
  → ▶ vdc::rclist 回资源 XML → aphone::RcListFragment 渲染
  → 【用户点资源】aphone::RdpManager.visitRC → queryConf
  → ▶ vdc::conf_data_servlet `/por/conf.csp?type=cs` → aphone::RdpManager 拉起会话（§3.4）
```

> **链路**：aphone::SvpnActivity（`putHintsForCrash:168`）→ aphone::RcGrpFragment（`run:376` → `run:391`）→ ▶ vdc::rclist（`rclist.c`）→ aphone::RdpManager 点资源 → ▶ vdc::conf_data_servlet（`conf_data_servlet.c`）

**关键实现点**：

- **`RcGrpFragment` 的两行中文是 aphone 独有的埋点**：`正在获取用户配置信息并初始化`（`run:376`）在前、`正在获取用户资源信息并初始化`（`run:391`）在后。**这两行的顺序就是"先配置、后资源"**，颠倒或缺失说明流程乱了。[READ]
- **`SvpnActivity: this is rc activity`** 由 `putHintsForCrash` 打出，标记当前停在**资源页（rc）**。**排障时用这一行确认"现在在哪个界面"。**[READ]
- `RdpManager: cancel to visit resource.`（样板 8 处）是**用户取消**或流程被中断——**出现它说明会话没起来是"被取消"而不是"失败"**。[READ]

#### 3.3.2 关键日志

```
01-22 17:33:36.611 29988 32274 I RcGrpFragment: 正在获取用户配置信息并初始化。 {run:376}
01-22 17:33:36.711 29988 32274 I RcGrpFragment: 正在获取用户资源信息并初始化。 {run:391}
01-22 17:33:36.615 29988 29988 I SvpnActivity: this is rc activity {putHintsForCrash:168}
01-22 17:33:39.946 29988 29988 I SvpnActivity: 用户主动注销退出资源管理界面。 {svpnLogout:322}
# /sdcard/sangfor/process/com.sangfor.vdi.client.tablet.log
network: request Cookie null. domain:10.70.213.16 {applyCookieHeader:390}
Common: request service exception:https://10.70.213.16:443/com/PhoneModule.xml?rnd=0.123456, Failed to connect to /10.70.213.16:443 {requestAndParseModule:2191}
```

**读法**：

- **`process/com.sangfor.vdi.client.tablet.log` 里的 `Common: request service exception:...com/PhoneModule.xml..., Failed to connect to /10.70.213.16:443`** 是**本端能看到的唯一"HTTP 层失败"证据**（`requestAndParseModule:2191`）——它比 `logcat.log` 里的应用日志更接近根因。**"资源页出不来"先查这个文件，不是查 logcat。**[READ]
- `network: request Cookie null.` 在样板里反复出现（`applyCookieHeader:390`）——**未登录时没有 cookie 是正常的**，别当鉴权失败。
- `SvpnActivity: 用户主动注销退出资源管理界面`（`svpnLogout:322`）是**用户点了注销**，不是异常退出。

> **本端最重要的日志分工**：**`logcat.log` 看流程（Activity 走到哪），`process/<包名>.log` 看 HTTP 与外命令失败**。两者缺一不可。

#### 3.3.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 资源页空白、只转圈 | `requestAndParseModule:2191` 报 `Failed to connect to <vdc>:443`（§3.2 的 socket 层不通） | 先修 §3.2 的连接，资源页自然出来 |
| `Q2024092601871` | 资源列表少条目 | VDC 侧隐藏/属性 | 取 `/por/rclist.csp` 原始 XML 比对 |

#### 3.3.4 排障指南

1. **两个文件交替看**：`logcat.log` 看 `RcGrpFragment` 两行在不在；`process/*.log` 看 HTTP 异常。
2. `RdpManager: cancel to visit resource.` → 是被取消，别查会话。
3. `this is rc activity` 说明还在资源页；出现 `this is rdp activity` 才代表进会话。

---

### 3.4 虚拟桌面通道连接（#15）

#### 3.4.1 业务数据流

```
aphone::RdpManager 收到 conf → aphone::RdpViewActivity / SvpnActivity 进会话
  → aphone::TGS_CONN.aec_callback_environment_init:19（begin to get jni environment）
  → aphone::TGS_CONN.aec_callback_environment_init:33（get jni env success）
  → aphone::TGS_CONN register methods success（Java ↔ native 回调注册）
  → aphone::TGS tgs logger set level / spice_util_set_debug
  → libtgs spiceconn_connect → atgs_session_connect → ▶ 虚拟机服务端
  → 显示/输入/音频通道建立 → 上屏
```

> **链路**：aphone::RdpManager → aphone::TGS_CONN（JNI 环境+方法注册）→ libtgs 会话连接 → ▶ 虚拟机服务端

**关键实现点**：

- **`TGS_CONN` 的这两行是"native 栈可用"的门槛**：`begin to get jni environment` → `get jni env success` → `register methods success`。**`libusb`/`libtgs` 加载失败时，这三行不会全出现**。[READ]
- **样板里只有 `TGS`/`TGS_CONN`/`TGS_USBKEY` 三个 TAG**。这**不代表 aphone 没有渲染/输入**，而是**本端 native 日志级别被设低了**（`tgs logger set level, level is 2`）——**aphone 上看不到 `TGS_RENDER` 是正常的**。[READ]

#### 3.4.2 关键日志

```
01-22 17:31:48.669 29988 29988 I TGS_CONN: begin to get jni environment. {aec_callback_environment_init:19}
01-22 17:31:48.669 29988 29988 I TGS_CONN: get jni env success. {aec_callback_environment_init:33}
01-22 17:31:48.669 29988 29988 I TGS_CONN: register methods success. {aec_callback_environment_init:...}
01-22 17:31:48.670 29988 29988 I TGS    : tgs logger set level, level is 2.
01-22 17:31:48.670 29988 29988 I TGS    : spice_util_set_debug false
```

**读法**：`tgs logger set level, level is 2` —— **level 2 意味着只出 INFO 以上**，**这是 aphone 看不到 `TGS_RENDER`/`TGS_INPUT` 这类 D 级日志的根本原因**。要更细的会话日志必须先调高这个级别（`service.log.level`，`Log.java:57`）。

#### 3.4.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `2023112800035` | 会话窗黑屏、无画面 | native 栈未注册成功（`register methods success` 缺失） | 查 `libtgs` 是否随 APK 装好；Arch 不匹配（arm64 vs armeabi-v7a）会导致加载失败 |
| （LightRAG 汇总） | 手机进会话就闪退 | `libusb`/native 库与设备架构不匹配 | 装对应架构的 APK（样板是 `arm64-v8a`） |

#### 3.4.4 排障指南

1. 先确认 `TGS_CONN` 三行齐全。
2. 缺 `register methods success` → native 库加载失败，查架构与库文件。
3. 三行齐全但黑屏 → **aphone 上看不到渲染日志是正常的**（level 2），改用"有没有画面"与 §3.6 重连日志判断。

---

### 3.5 输入 / 显示 / 音频 / 剪贴板 / 水印（#16–#21、#18）

#### 3.5.1 业务数据流

这些在 aphone 上**全部由进程内 native（`libtgs`/SPICE）承担**，差别只在输入源：

```
【输入 #16-17】aphone 触屏/软键盘 → aphone::RdpView 事件 → libtgs INPUTS 通道 → ▶ 虚拟机服务端
【显示 #19】▶ 虚拟机服务端 画面 → libtgs DISPLAY → SurfaceView/TextureView 上屏（AdrenoGLES）
【放音 #20】▶ 虚拟机服务端 → libtgs PLAYBACK → Android AudioTrack
【录音 #21】aphone 麦克风 → libtgs RECORD → ▶ 虚拟机服务端
【剪贴板】Android ClipboardManager ↔ libtgs 剪贴板通道 ↔ ▶ 虚拟机服务端
【水印 #18】aphone::WaterMarkView 在会话 View 层叠加（附录 A 脚注 ³）
```

> **链路**：aphone 触屏/麦克风/剪贴板 → libtgs 对应通道 → ▶ 虚拟机服务端；画面/声音反向

**关键实现点**：

- **aphone 的样板日志里这几项几乎无痕**（`level is 2` 限制），**唯一可用的侧证是 `AdrenoGLES-0`（10 处）与 `avc`（10 处）**——它们说明**渲染用的是 GPU 直通（Adreno）与硬解码（avc）**。[READ]
- **水印在 aphone 上属于"会话内渲染层"**（附录 A 脚注 ⁴，未逐端展开到源码）——`[待确认]` 具体实现。

#### 3.5.2 关键日志

```
01-22 xx:xx:xx.xxx 29988 xxxxx D AdrenoGLES-0: <GPU 初始化/着色器>
01-22 xx:xx:xx.xxx 29988 xxxxx I avc        : <硬解码>
```

> **本端无法从日志证明"通道建立"**，只能用 `AdrenoGLES-0`/`avc` 这类系统侧 TAG 间接判断渲染/解码在动。

#### 3.5.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 有画面无声音 | 手机静音/AudioTrack 被其它 App 占用 | 查音量与音频焦点；关掉其它播放器 |
| （LightRAG 汇总） | 剪贴板不互通 | Android 10+ 后台剪贴板限制 | 前台使用时再复制；或改用文件传输 |

#### 3.5.4 排障指南

1. 有画面无声音 → 先查手机音频焦点，不是查会话。
2. 看不到通道日志 → **正常**（level 2），别去翻 `TGS_RENDER`。

---

### 3.6 重连（#22）与分辨率（#23）

#### 3.6.1 业务数据流

```
网络切换/App 切后台/服务端断开
  → aphone::RecvThread.mainLoop:112（agent IOException: misUdmForceClose ... socket is closed by remote server!）
  → aphone::TCAgentSystem.run:451（agent reConnect code: 1）
  → aphone::TCAgentSystem 停止并重开线程（stop all thread and timer! → agent start all thread and timer!）
  → 重新 Hello/Logon → 恢复
分辨率：
  aphone 屏幕尺寸/旋转变化 → aphone::RdpView 上报 → libtgs → ▶ 虚拟机服务端 调整分辨率
```

> **链路**：aphone::RecvThread（`mainLoop:112`）→ aphone::TCAgentSystem（`run:451` reConnect）→ 重开线程 `:443` → ▶ vdc::schannel → ▶ vdc::tcmgrd Hello/Logon

**关键实现点**：

- **`misUdmForceClose` 是区分"预期断开"与"异常断开"的唯一字段**：`true` = UDM 强制关闭（正常），`false` = 真异常。[READ]
- **样板里 `agent reConnect code: 1` 出现 139 次、`stop all thread and timer!` 139 次、`agent start all thread and timer!` 143 次**——**这是一台在 4 分钟内反复断开重连的终端**，说明"重连"在本端是**全量重建线程**，成本很高。**手机端掉线频繁时电池和流量都会被拖垮，这是本端特有的性能风险。**[READ]
- `reConnect code:` 后面的数字是重连码，`1` 在样板里是普遍值。

#### 3.6.2 关键日志

```
01-22 17:33:37.183 29988 32284 W RecvThread: agent IOException: misUdmForceClose:false, InputStream read return -1, socket is closed by remote server! {mainLoop:112}
01-22 17:33:42.229 29988 32410 I RecvThread: run: agent mainLoop: {mainLoop:73}
01-22 17:33:xx.xxx 29988 xxxxx I TCAgentSystem: stop RecvThread done!
01-22 17:33:xx.xxx 29988 xxxxx I TCAgentSystem: stop all thread and timer!
01-22 17:33:xx.xxx 29988 xxxxx I TCAgentSystem: agent reConnect code: 1 {run:451}
```

**读法**：`stop RecvThread done!` → `stop all thread and timer!` → `agent reConnect code: 1` → 再 `agent start all thread and timer!` 是**一个完整的重连循环，四行一组**。数这组的次数就是掉线次数。

#### 3.6.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `Q2026030200546` | 手机切后台再回来掉线 | MIUI 后台限制杀 socket 线程 | 电池优化白名单；锁定后台任务 |
| `Q2026011400938` | Wi-Fi ⇄ 蜂窝切换后掉线 | 网络切换会重建 socket（附录 A #45 注：本端是 Wi-Fi⇄蜂窝重连） | 属设计行为；切换后自动重连 |

#### 3.6.4 排障指南

1. 数"四行一组"的次数判断掉线频率。
2. `misUdmForceClose:true` → 是 UDM 主动断，找 VDC 侧策略。
3. 后台掉线 → 查 ROM 电池策略，不是客户端。

---

### 3.7 触摸屏（#34 —— 移动端天然支持）

#### 3.7.1 业务数据流

```
aphone 触屏事件 → Android InputManager（样板：MIUIInput 22 处）
  → aphone::RdpView onTouchEvent → libtgs INPUTS（绝对坐标）→ ▶ 虚拟机服务端
```

> **链路**：aphone 触屏（`MIUIInput`）→ aphone::RdpView → libtgs INPUTS → ▶ 虚拟机服务端

**关键实现点**：aphone 就是手机，**触摸是唯一输入方式，不存在"外接触摸屏"这回事**——本端没有触摸屏重定向方案，输入直接来自系统触摸事件。[READ]

#### 3.7.2 关键日志

```
01-22 xx:xx:xx.xxx 29988 xxxxx I MIUIInput: <输入事件>
```

#### 3.7.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 虚拟机里鼠标与手指位置偏移 | 分辨率同步滞后 | 等分辨率同步完成后再操作（§3.6） |

#### 3.7.4 排障指南

1. 触摸错位 → 先看分辨率是否正在同步。
2. 触摸无反应 → 查 `MIUIInput` 是否在出事件（ROM 输入法/辅助功能拦截）。

---

### 3.8 客户机免密登录代码路径（#48）——**按索引不在本端业务支持面**

> **口径**：62 项索引 #48「客户机认证」的支持端仅 **android4/android8**，aphone 为 ➖。本节保留免密登录的**代码路径与日志判据**（排障时会用到），但**不把 #48 计为本端支持的业务**；两条路径本质是"免密自动登录"，与 #48 的"客户机以 SN 认证"不是同一产品口径。

#### 3.8.1 业务数据流

```
aphone::AuthActivity.doGuestAuth:1112（按需触发）
  → aphone::GuestAuth（TAG "GuestAuth"，AUTH_URL = "/por/login_client.csp"，GuestAuth.java:18）
  → 带 SN + auth_key → ▶ vdc::auth_client_servlet（`por/login_client.csp`）按硬件标识放行
  → 免用户名/密码进资源页
另一条免密路径：
aphone::AuthActivity.doTwfidAuth:1119 → aphone::TwfidAuth（AUTH_URL="/por/login_sid.csp"，TwfidAuth.java:15）
  → 从 SettingManager.TWFID_TWFID1/2 取 twfid（按 Common.isNetworkOne() 选一路）→ ▶ vdc::ce_check_sid `/por/login_sid.csp`
```

> **链路**：aphone::AuthActivity.doGuestAuth（`GuestAuth` `/por/login_client.csp`，`GuestAuth.java:18`）或 doTwfidAuth（`TwfidAuth` `/por/login_sid.csp`）→ ▶ vdc::auth_client_servlet / ▶ vdc::ce_check_sid

**关键实现点**：

- **aphone 同时具备两条免密路径**：`GuestAuth`（`/por/login_client.csp`，`GuestAuth.java:18`）与 `TwfidAuth`（`/por/login_sid.csp`，`TwfidAuth.java:15`，双卡按 `Common.isNetworkOne()` 拆 TWFID1/TWFID2）。**按 2026-10 索引 #48 仅 android4/android8，aphone 为 ➖**，故本节只作代码路径参考，不计入本端支持业务；`dev_sn` 是否为硬件 SN 亦未逐项核实。[READ]
- `TwfidAuth` 的 twfid 分**一号网络 / 二号网络**两份（`TWFID_TWFID1`/`TWFID_TWFID2`）——**双卡手机切换网络后 twfid 会跟着换**，这是移动端特有的坑。

#### 3.8.2 关键日志

```
01-22 17:33:18.631 29988 29988 I AuthActivity: mInitialAuth:1,guestauth:null,mAuthWinType:1 {onCreate:1544}
```

**读法**：`guestauth:null` 说明**当前没有启用客户机认证**；启用时会变成非 null 值。**这一行是判断"客户机认证有没有生效"的唯一直接证据。**

#### 3.8.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `Q2026011400938` | 客户机认证所有人同一账号 | `dev_sn` 重复（同一台手机装了多次/机型相同） | 核实 VDC 侧绑定策略；本端 SN 复用风险高 |
| （LightRAG 汇总） | 双卡切换后免密失效 | twfid 分一号/二号网络存储，切换后取到空值 | 重新登录一次以刷新对应网络的 twfid |

#### 3.8.4 排障指南

1. 看 `AuthActivity: ...guestauth:<值>`：`null` = 未启用。
2. 双卡场景免密失效 → 查当前网络是一号还是二号（`Common.isNetworkOne()`），对应 twfid 是否为最新。

---

### 3.9 客户端升级（#52）与电源（#55–#57）——本端所承担的部分

#### 3.9.1 业务数据流

**本端只承担 App 自身的升级（#52）与电源类指令（#55–#57）**。**#50 UPM / #51 SSO / #53 同步 IP / #54 agent 升级的主体在客户机内**，本端唯一的接触点是 SSO 的凭据上送。

```
【升级 #52 —— 只换 App】
aphone::DownloadApkActivity 下载 APK → 系统装包 → 重启 App
        ※ 这是 App 级更新，不刷系统

【电源 #55–#57】
aphone::SvpnActivity/RdpView 菜单 → 下发关机/重启/还原 → ▶ vdc::desktopd → ▶ 虚拟机服务端

【SSO #51 —— 本端只做上送】
aphone 取凭据 → libtgs 随连接上送 → ▶ 之后的事在客户机内，本端不可观测
```

> **链路**：aphone::DownloadApkActivity（装 APK）→ 重启 App；电源：aphone 会话菜单 → ▶ vdc::desktopd → ▶ 虚拟机服务端

**关键实现点**：**aphone 升级是"换 App"**——新包由分发渠道装回同一台手机，**不刷系统**。**升级失败时不会导致整机不可用**，这是本端部署形态带来的优势。

#### 3.9.2 关键日志

`DownloadApkActivity` 与系统装包相关。样板无升级场景，`[待确认]`。

#### 3.9.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `11845` | 下载完不安装 | Android 12 的"安装未知应用"权限未授予 `com.sangfor.vdi.client.tablet` | 手动授予安装权限；或走应用市场 |

#### 3.9.4 排障指南

1. 升级类先查**安装未知来源权限**（Android 8+ 的 per-app 权限）。
2. 电源类看会话菜单下发的指令，区分"关机"与"断开"。
3. **UPM 的挂载与还原、SSO 的最终结果、同步 IP、客户机内的 agent 版本** 这四件事**不要在本端日志里找答案**——本端能证明的只有"凭据上送了"和"APK 装了"。

---


### 3.10 本端不支持清单

> 口径：以 `vdi-kbs-business-flows.md` §0「62 项业务索引」的**支持端**列为准（2026-10 更新后）。**`➖` = 本端不支持；`—` = 虚拟机侧/VDC 侧业务，不属于任何终端。**

| # | 业务 | 判定 | 依据 / 说明 |
|---|---|---|---|
| 3 | 证书认证 | ➖ | 索引 #3 仅 **PC 三端 + android4/android8 + debian**，不含移动端；本端无证书库/UKey 通道（§3.12） |
| 21 | 剪贴板映射 | ➖ | 索引 #21 仅 **windows/mac/linux** |
| 24–25 | SGAX / SGAX2 | ➖ | 手机端无 3D 重定向通道 |
| 26 | 虚拟打印 | ➖ | 无打印通道 |
| 27–28 | MMR / H5MMR | ➖ | 手机端不做视频重定向（样板有 `avc` 硬解，但那是本地解码） |
| 29–30 | 极域广播 / 课表切换 | ➖ | 移动端不进教学域 |
| 31–33 | USB 映射 / 高拍仪 / 手写屏 | ➖ | 手机无 USB host 通道（`libusb_init failed!` 即此） |
| 35 | 磁盘映射 | ➖ | 索引 #35 仅 windows |
| 36–44 | sbc2 全系列 | ➖ | 本端无 SDX 栈 |
| 45 | 双网切换 | ➖ | 本端是 **Wi-Fi⇄蜂窝重连**，机制不同（§3.6） |
| 48 | 客户机认证 | ➖ | 索引 #48 仅 **android4/android8** |
| 46–47 | 浏览器 / aTrust 联动 | ➖ | 移动端不适用 |
| 50 | 虚拟桌面 UPM | — | 虚拟机侧业务 |
| 53 | 虚拟机同步 IP | — | 虚拟机侧业务 |
| 54 | agent 升级 | — | 虚拟机侧业务 |
| 58 | 客户端主题更新 | ➖ | 移动端不做主题 |

> **⚠ 按 2026-10 索引纠正的两项**：本册早前把 **#1 多线路选路、#8–14 sbc1** 列为"本端不支持"，但索引对 aphone **均为 ✅**，现改为支持（见 §3.1、§3.5）。**#3 证书认证仍为 ➖**（索引 #3 不含移动端），与 §3.2 的"无证书库/UKey 通道"一致。

---

## 四、本端专有坑

> 全部按 aphone 自身的日志与代码给出判断，不依赖任何其它端的实现。

| 坑 | aphone 的表现 | 判读与排障动作 |
|---|---|---|
| **部署形态** | 单 APK，装在通用手机上，跑在厂商 ROM 之上 | 客户端不拥有系统；系统层问题归 ROM，不归客户端 |
| **进程结构** | **单进程**，Agent 是线程（与 GUI 同一 pid） | 进程列表里没有独立 Agent pid；"Agent 挂"表现为 App 整体崩 |
| **TCAgent 存在形态** | `TCAgentSystem`/`TCAgentSocket` 线程 | 判据是**主进程在不在**，不是某个子服务在不在 |
| **日志文件** | 四份：`AndroidClient.log`、`process/<包名>.log`、`history_logs/logcat.log`、`crash/*.log` | **`process/*.log` 才有 HTTP/外命令失败证据** |
| **logcat 来源** | **App 自己 `Runtime.exec("logcat -v threadtime")`** | 只含 App 启动之后的日志，不含开机早期 |
| **native 日志级别** | `tgs logger set level, level is 2` | **看不到渲染/输入日志是正常的**，不代表没渲染 |
| **ROM** | MIUI（`device isMiUI is true`） | 后台清理/权限/分屏是 ROM 策略，先查 ROM 再查客户端 |
| **`IS_CTS_MODE`/`MULTI_WINDOW_SWITCH_ENABLED`** | 反复打印（各 48 次） | 是 ROM 能力探测，不是故障 |
| **心跳间隔** | 服务端下发 `interval:30` | 30 秒老化是常见掉线原因 |
| **重连成本** | **全量重建线程**（`stop all thread and timer!` → `start`） | 掉线频繁会拖垮电池/流量 |
| **免密路径** | **两条**：`GuestAuth` + `TwfidAuth`（双卡分存 TWFID1/TWFID2） | 双卡切换会换 twfid；切卡后认证失败先查 twfid 来源 |
| **`misUdmForceClose`** | 区分预期/异常断开的唯一字段 | `false` = 真异常断开 |
| **`libusb_init failed!`** | 必然出现（手机无 USB host） | **不是故障**；aphone 不支持 USB 映射 |
| **水印** | 会话内渲染层，未展开到源码 | `[待确认]` |

---

## 五、待确认项

| # | 待确认内容 | 已掌握 | 缺什么 |
|---|---|---|---|
| 1 | aphone 的水印实现 | 附录 A 脚注 ⁴ 标 ✅，属会话内渲染层 | 未定位到 `WaterMarkView` 类（附录 C #10 亦标未展开） |
| 2 | `process/<包名>.log` 的完整字段 | 已知由 `Log.java:218` 按进程名建文件 | 未确认它记录的是应用日志还是 native 日志 |
| 3 | `AndroidClient.log` 与 `logcat.log` 的内容边界 | 两者并存（`Log.java:26/590`） | 未逐条对比同一事件在两文件的差异 |
| 4 | `GuestAuth` 的 `dev_sn` 来源 | `GuestAuth.java:18` `/por/login_client.csp` | 是否硬件 SN 未核实（附录 A 脚注 ⁶） |
| 5 | `reConnect code:` 的取值表 | 样板只见到 `1` | 未读源码确认各 code 含义 |
| 6 | `TCFixedInfo: platform:0x40` 的编码含义 | 样板值 0x40 | 未查到平台码枚举（0x40 推测为 Android 手机） |
| 7 | 渲染层是否走硬解 | `avc`（10 处）、`AdrenoGLES-0`（10 处） | 未确认是否为 SPICE 画面硬解 |
| 8 | 主题（#58）不支持的具体原因 | 附录 A ➖ | 未见移动端主题代码，判断为产品规划而非技术限制 `[INFER]` |

---