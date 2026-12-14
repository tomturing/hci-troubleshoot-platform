# iOS 手机端（iphone）

> **端名**：`iphone`（aDesk iOS 客户端，App 版本 `6.9.4.3`）｜**代码根**：iOS 侧闭源（本仓无 iOS 工程；同族 Objective-C 代码风格仅可作参考，**不是同一份代码，不可直接套用**）
> **本册定位**：以 **iphone 为落点**，逐项梳理该端**支持**的业务在本端的实现流程。节点统一写成 `iphone::<模块> <操作>`；链路上非本端的跳转节点带 **`▶`** 标记。
> **证据分级**：`[READ]` 直接读日志确认；`[KB]` 仅知识库支撑；`[INFER]` 推断。无证据处直写 `[待确认]`。
> **样板环境**：iOS 手机客户端 `6.9.4.3`，VDC `workplace.vwfs.com.cn`（解析到 `106.39.124.78` / `114.255.167.241` / `223.71.41.208` 三个地址），登录走 `Result 2 → 13` 两步认证，资源 id `146`，远端 `workplace.fs86.vwf.vwfs-ad:6001`（`EasyConn.log`）[READ]。
> **关联文档**：`vdi-kbs-business-flows.md`（总册，按业务）、`vdi-kbs-workflow-iphone.md`（本端工作流）。

---

## 一、终端描述

iphone 是 **iOS 手机上的 aDesk VDI 客户端**。它是一个**单 App**，日志体系是 Objective-C `NSLog` 风格，**TAG 按业务域划分**，全部业务都在这一个进程里完成。

**iphone 的五个关键特征**：

第一，**只有一份日志 `EasyConn.log`，但每行带"TAG + Objective-C 方法全签名 + 行号"**。格式是：

```
[TAG] MM-DD HH:MM:SS.mmm -[类(分类) 方法:参数:] 行号 [级别] 消息
[TimeQry] 09-03 14:53:54.709 -[TimeQuery onSocket:didConnectToHost:port:] 583 onSocket: didConnectToHost: 106.39.124.78 port: 443
```

**这一行本身就是"日志里的最强证据"形态**：TAG（`TimeQry`/`Conf`/`Line`/`SRAP`/`RDP`/`RAPP`/`Authentication`…）+ **完整的 Objective-C selector**（`onSocket:didConnectToHost:port:`，冒号分隔每个参数）+ 源码行号。**看到 selector 就知道打点的函数，不用查代码。**[READ]

第二，**TAG 是"业务域"，不是"进程/模块"**。样板 660 行里 `[INFO]` 153 条、`[ERROR]` 15 条，TAG 分布集中在 `TimeQry`（`TimeQuery` 类 48 处）、`Conf`（`SystemConfiguration` 24 + `CertificateValidationManager` 15 + `ServerCertificateValidator` 3）、`Line`（`LineHandlerViewController` 9 + `LineHandler` 3）、`SRAP`/`RDP`（`RDCController` 12 + `RDInstance` 6 + `RDPVisitor` 5）[READ]。**TAG 是业务域，所以"按 TAG 过滤"等价于"按业务切片"。**

第三，**它是单 App、单进程，无会话子进程**。所有业务在一个 App 里；**会话是进程内的 SRAP 协议栈**（`srap_connect` / `srap_process_connect` / `process_data_pdu`）[READ]。

第四，**登录/选路/证书校验是三个独立子系统，且在日志上分得很清楚**：

| 子系统 | 关键类 | 日志 TAG |
|---|---|---|
| 选路 | `LineHandler` / `LineHandlerViewController` | `[Line]` |
| 证书校验 | `ServerCertificateValidator` / `CertificateValidationManager` | `[Conf]` |
| 认证 | `Authentication` / `AuthViewControllerBase` / `LoginPswViewController` | `[Auth]`/`[Conf]`/`[RDP]` |
| 保活/校时 | `TimeQuery` | `[TimeQry]` |
| 会话 | `RDCController` / `RDInstance` / `RDPVisitor` | `[SRAP]`/`[RDP]`/`[RAPP]` |

第五，**"硬 ID"是客户机认证与设备绑定的核心**：`getHardID 211 [INFO] The hard id is 98d64320213cbff82381b8d32c630a45.`（样板 5 次，值恒定）。同一 App 还有一个 UUID：`Loaded existing UUID: 855E4CF2FEED470A8311429F6120A748`。**两者不是一回事**——hard id 用于认证/绑定，UUID 用于本地标识。[READ]

---

## 二、终端关键进程列表

> **本节只列 iphone 终端侧组件**。虚拟机内、应用服务器、宿主层组件不在本表。
>
> **本端是"一个 App、一个进程"**：Agent、界面、会话全部在同一个 App 进程内，**没有独立会话进程，也不能像 Android 那样用 `adb logcat`**。下表"二进制"列填 App 名或 C 库。

| 名称 | 二进制 | 类型 | 日志 | 职责 |
| --- | --- | --- | --- | --- |
| vdi客户端 | `EasyConn`（App） | 单个 iOS App / 单进程 | 设备日志 `Console.app` / Xcode `Devices` 中的 `EasyConn` 条目 | 登录、资源列表、会话生命周期、注销 |
| 终端Agent | 同 `EasyConn` | **同进程**（`TCAgentSystem` 等） | 同上 | TCCM 长连接、指令接收 |
| 虚拟机会话进程 | `RDCController` + `SRAP`/`RDP` C 库 | **同进程 C 库** | 同上 | 虚拟桌面通道连接、图像解码、渲染、音频 |
| sbc1应用会话 | 同上（`srap_connect`） | **同进程 C 库** | 同上 | sbc1（RDP）远程应用的通道连接与渲染 |
| sbc2应用会话 | — | **本端不支持** | — | 无 SDX 栈 |
| 保活/校时 | `TimeQuery` | 同进程 socket 客户端 | 同上 | 时间同步与保活 |
| 界面控制器 | `LoginPswViewController` → `RcListViewController` → `RDCViewController` | **ViewController 层**（不是进程） | 同上 | 登录页 → 资源列表 → 会话窗口的界面流转 |

> **本端没有可 grep 的日志文件**：iOS 沙箱下日志走系统 `os_log`/`NSLog`，**只能用 Xcode 抓或看设备控制台**，且进程退出后不保留。**这也是本册日志章节证据普遍较弱的原因。**

> **本节只列 iphone 终端侧组件**。虚拟机内、应用服务器、宿主层组件不在本表。

### 2.1 结构与启动关系

| 层 | 名称 | 形态 | 缺失时的表象 |
|---|---|---|---|
| ① 应用主体 | `EasyConn`（App） | 单个 iOS App / 单进程 | 什么都没有 |
| ② 界面控制器 | `LoginPswViewController` → `RcListViewController` → `RDCViewController` | **ViewController 层**（不是进程） | 界面切换异常 |
| ③ 业务支撑 | `LineHandler` / `CertificateValidationManager` / `Authentication` / `SettingManager` / `TransferFM` | 同进程单例/控制器 | 对应业务域失效 |
| ④ 保活/校时 | **`TimeQuery`** | 同进程的 socket 客户端（`onSocket:didConnectToHost:port:`） | 会话易掉、时间不同步 |
| ⑤ 会话 native 栈 | `RDCController` + `SRAP`/`RDP`（`srap_connect`） | 同进程 C 库 | 无画面/无输入 |

```mermaid
graph LR
    APP[EasyConn App<br/>单进程] --> LP[LoginPswViewController]
    LP --> RL[RcListViewController]
    RL --> RDC[RDCController<br/>initSrapProxy]
    RDC --> SRAP[srap_connect / srap_process_connect]
    APP --> TQ[TimeQuery<br/>独立 socket 443]
    APP --> LH[LineHandler]
    APP --> CV[CertificateValidationManager]
    APP --> AU[Authentication]
```

> **进程边界**：**iphone 只有一个 App 进程**，`TimeQuery` 是**进程内 socket**，不是独立服务；没有任何守护进程会替它保活。**App 被系统回收，一切业务同时中止。**

### 2.2 ① 应用主体与 ② 界面控制器

| 项 | 内容 |
|---|---|
| App | `EasyConn`（`EasyConnAppDelegate`，样板 `application:didRegisterForRemoteNotificationsWithDeviceToken:`）[READ] |
| 版本 | `6.9.4.3`（`[INFO] Version: 6.9.4.3.`）[READ] |
| 关键控制器 | `LoginPswViewController`（`viewWillDisappear:265` 打 `set islaunchbyotherapp no`）、`RcListViewController`（`onServiceStarted:1914`、`onRDPClosed:2066`）、`AuthViewControllerBase`（`saveLoginConf:441`）[READ] |
| 职责 | 登录界面 → 资源页 → 会话视图 |

### 2.3 ③ 业务支撑组件

| 组件 | 关键日志 | 职责 |
|---|---|---|
| `LineHandler` / `LineHandlerViewController` | `Set URL_HOST_VPN[https] : <url>`（`handle:450`）、`Route selection successful, real address: <ip>:443`（`selectLineHandlerSuccess:1088`、`_block_invoke 1120` 打 `Login shouldCSC NO`） | **多线路选路** |
| `ServerCertificateValidator` / `CertificateValidationManager` | `Validation session created:`（`setupValidationSession:67`）、`User input URL protocol check: ... (HTTP: NO)`（`isUserInputHTTPProtocol:331`）、`Checking cert validation for URL:`（`shouldCheckServerCertificateWithCompletion:247`）、`Got cert validation config for URL <ip>: 0 (DISABLE)`（`getServerCertCheckForClientApp:178`）、`LOW VERSION, skip`（`checkAndParseLoginAuthResponse:824`）、`checkAndParseLoginAuthResponse:810` | **服务端证书校验** |
| `Authentication` | `handleAuthResult:91` 打完整 Auth XML | **认证结果解析** |
| `SettingManager` | `last time login ip:<base64>`（`init:86`） | 上次登录地址（**base64 编码**） |
| `DataController` | `Saved loginPreResult to CertificateValidationManager for later validation`（`getLoginAuth:215/230`） | 预认证结果转交 |
| `SystemConfiguration` | `getSslCipherSuite cipher suite is nil`（`:599`）、`getL3VPNCipherSuite cipher suite is nil` | 密码套件（**nil 是常态**） |
| `SystemResource` | `filterEasylink can't find Easylink node`（`:677`） | EasyLink 节点过滤 |
| `TransferFM` | `pauseAllTask`（`:1164`） | 文件传输 |

### 2.4 ④ 保活/校时 —— `TimeQuery`（**本端最重要**）

| 项 | 内容 |
|---|---|
| 形态 | 同进程 socket 客户端（405 端口类） |
| 关键日志 | `onSocket:didConnectToHost:port:`（`:583`）→ `doWithServerMsg:404`（`AckMessageTypeConn`）→ `doWithServerMsg:443`（`Recv AckMessageTypeUpdate timeout:300.`）→ `onSocket:willDisconnectWithError:758` → `onSocketDidDisconnect:769` |
| 职责 | 与 VDC 的 443 保活连接（**与业务连接分离**） |
| 样板量 | `TimeQuery` 类 **48 处**，`Recv AckMessageTypeUpdate timeout:300.` **39 次** |

> **`Recv AckMessageTypeUpdate timeout:300.` 是 iphone 最常见的日志行（39/660）**。`timeout:300` 是服务端下发的 **300 秒**更新周期，**这条是"等待下一次更新超时"的正常轮转，不是错误**。它 39 次出现说明**会话持续了约 3 小时**（39×300 秒 ≈ 3.25 h）。

### 2.5 ⑤ 会话 native 栈

| 层 | 关键日志 | 职责 |
|---|---|---|
| `RDCController(RDCController_Session) initSrapProxy:SRAPProxy:` | `:55 loss compressor type:1, Ratio:4, quality:80`、`:88 bmpCompType:1, compressorType:1, cacheType:0,streamMergeType:0` | **编码参数协商** |
| `RDInstance fillConnStruct` | `:683 windowDrags:0 themes:1 windowAnimation:0 fontSmooth:0` | RDP 连接结构填充 |
| SRAP C 库 | `srap_connect 1651`（`do srap connect....`）、`srap_process_connect 1589/1596/1601/1606/1616/1620/1630`、`srap_logon_read_core_data 853`（`serverPid:<pid>`） | **SRAP 连接六步握手** |
| RDP 解码 | `process_data_pdu 1034`（`Received Logon PDU`） | RDP PDU 处理 |

---

## 三、终端关键业务流程

### 3.0 业务总览表

iphone 的业务面受移动端能力边界限制，但**本端日志的可见深度很高**：**URL、Auth XML、SRAP 六步、硬 ID、证书校验策略**都能在 `EasyConn.log` 里直接看到。**排障时优先相信日志，而不是推测。**

| # | 业务 | 章节 | 本端要点 |
|---|---|---|---|
| 1 | 多线路选路 | §3.1 | `LineHandler`（`Route selection successful`） |
| 2 | 用户名认证 | §3.2 | `Authentication.handleAuthResult` |
| 4–5 | tcmgr / timequery | §3.3 | `TimeQuery`（独立 socket） |
| 6–7 | rclist / conf | §3.4 | `RDPVisitor.visit:resource:` |
| 8–14 | sbc1（**本端接入形态**） | §3.5 | `srap_process_connect` 六步 + `Received Logon PDU` |
| 15–18 | 虚拟桌面连接 / 显示 / 输入 / 水印 | §3.6 | `initSrapProxy` 编码参数 |
| 19–20 | 音频 / 放音录音 | §3.7 | 会话内（**#21 剪贴板不在本端支持面**，索引 #21 仅 PC 三端） |
| 22–23 | 重连 / 分辨率 | §3.8 | `onSocket:willDisconnectWithError` |
| 34 | 触摸屏（天然支持） | §3.9 | iOS 触控 |
| 49 | 内嵌套登录 | 总册 §1.8.2 | 外层仅转发 VDC 地址端口 + 开关 |
| 51 | 虚拟桌面单点登录 | §3.11 | 终端侧凭据回调（索引 #51 支持全部 8 端） |
| 52,55–57 | 客户端升级 / 电源 | §3.11 | App Store 升级 |
| — | 不支持清单 | §3.12 | — |

---

### 3.1 多线路选路（#1）

#### 3.1.1 业务数据流

> **本端的选路形态**：日志里有完整的 `[Line]` 选路链，**但只有"请求线路页 → 取回一个地址 → 直连"，没有多候选并发探测与动态切换**。附录 A 该行标 ⚠️。

```
iphone::SettingManager.init:86（读上次登录地址 last time login ip:<base64>）
  → iphone::LineHandler.handle:450（Set URL_HOST_VPN[https] : https://workplace.vwfs.com.cn）
  → ▶ vdc::config_servlet `/por/config.csp`（多线路页面，`get_multiline_host`）
  → iphone::LineHandlerViewController.selectLineHandlerSuccess:1088
        → Route selection successful, real address: https://<ip>:443
  → iphone::LineHandlerViewController.selectLineHandlerSuccess:_block_invoke:1120（Login shouldCSC NO）
  → iphone::CertificateValidationManager（用选路后的 IP 做证书校验，§3.2）
```

> **链路**：iphone::SettingManager（取上次地址）→ iphone::LineHandler（`Set URL_HOST_VPN`）→ ▶ vdc::config_servlet `/por/config.csp` 线路页 → iphone::LineHandlerViewController（`Route selection successful, real address: <ip>:443`）→ 证书校验

**关键实现点**：

- **选路结果直接给出 `https://<ip>:443`**（样板三个不同 IP：`106.39.124.78` / `114.255.167.241` / `223.71.41.208`，是三次登录各选了一次）——**说明选路是每次登录都做的，且不同次可能选到不同地址**。[READ]
- **`Login shouldCSC NO`**（`:1120`）：`CSC` 是 Sangfor Cloud（云化）判定，`NO` 表示**本次不走云化登录**。**"为什么走的是本地 VDC 而不是云" 就看这一行。**[READ]
- `SettingManager: last time login ip:aHR0cHM6Ly93b3JrcGxhY2Uudndmcy5jb20uY24=` —— **这个值是 base64**，解出来是 `https://workplace.vwfs.com.cn`。**看日志时必须先解码，否则会误以为地址乱码。**[READ]

#### 3.1.2 关键日志

```
[Resource] 09-03 14:53:59.788 -[SettingManager init] 86 [INFO] last time login ip:aHR0cHM6Ly93b3JrcGxhY2Uudndmcy5jb20uY24=.
[Line] 09-03 14:53:59.791 -[LineHandler handle:] 450 [INFO] Set  URL_HOST_VPN[https] : https://workplace.vwfs.com.cn
[Line] 09-03 14:54:00.060 -[LineHandlerViewController selectLineHandlerSuccess:] 1088 [INFO] Route selection successful, real address: https://114.255.167.241:443
[Line] 09-03 14:54:00.064 -[LineHandlerViewController selectLineHandlerSuccess:]_block_invoke 1120 [INFO] Login shouldCSC NO
```

**读法**：四行就是完整选路。**`Set URL_HOST_VPN` 是用户输入的地址，`Route selection successful` 是选出来的真实地址**——两者不同就是选路生效了。`Login shouldCSC NO` 决定后续走本地还是云。

#### 3.1.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `Q2024092601871` | 每次登录连到的 IP 不一样，有时快有时慢 | 多线路各自质量不同，选路按当时探测结果 | 属设计行为；若要固定，在 VDC 侧收敛线路或改直连 IP |
| （LightRAG 汇总） | 选路后仍连不上 | 选出的 IP 在该网络不可达 | 用 `Route selection successful, real address` 那个 IP 手工 `nc -vz <ip> 443` 验证 |

#### 3.1.4 排障指南

1. 先解码 `last time login ip`（base64）确认上次地址。
2. 看 `Set URL_HOST_VPN` 与 `Route selection successful` 两个地址。
3. 连不上 → 对 `real address` 做连通性测试；**本端有选路但不切换**，所以"选的地址不可达"在本端不会自动换线。
4. `Login shouldCSC YES` 但用户期望本地 → 查 VDC 的云化（CSC）配置。

---

### 3.2 用户名认证（#2）与证书校验（#3）

#### 3.2.1 业务数据流

iphone 的认证链**在日志里完整可见**：完整的 Auth XML 直接打出来。

```
iphone::CertificateValidationManager.isUserInputHTTPProtocol:331（判用户输入是否 http）
  → iphone::CertificateValidationManager.shouldCheckServerCertificateWithCompletion:247（Checking cert validation for URL: <ip>:443）
  → iphone::CertificateValidationManager.getServerCertCheckForClientApp:178（Got cert validation config ... 0 (DISABLE)）
  → iphone::ServerCertificateValidator.setupValidationSession:67（建 NSURLSession 做校验）
  → iphone::DataController.getLoginAuth:215/230（Saved loginPreResult to CertificateValidationManager）
  → iphone::Authentication.handleAuthResult:91（打印完整 Auth XML）
        ├─ <Result>2</Result> <CurAuth>1</CurAuth> <NextAuth>13</NextAuth>  → 下一步认证 13
        └─ <Result>1</Result> <CurAuth>13</CurAuth> <NextAuth>-1</NextAuth> → 认证完成
  → iphone::AuthViewControllerBase.saveLoginConf:441（save login conf end.）
  → iphone::SystemResource.filterEasylink:677（filterEasylink can't find Easylink node）
  → iphone::RcListViewController（资源页）
```

> **链路**：iphone::CertificateValidationManager（校验策略）→ iphone::ServerCertificateValidator（建 session）→ iphone::DataController（预认证）→ iphone::Authentication（`handleAuthResult:91` Auth XML）→ iphone::AuthViewControllerBase（`saveLoginConf`）→ 资源页

**关键实现点（本端最强的一段）**：

- **Auth XML 原样打在日志里**：`<Auth><Result>2</Result> <CurAuth>1</CurAuth><NextAuth>13</NextAuth><IsBindTOTP>1</IsBindTOTP>...`。**`Result` 是总结果（1=完成、2=还有下一步）、`CurAuth` 是本步方式、`NextAuth` 是下一步方式**。样板是 `2 → 13` 两步（`CurAuth 1` 密码 → `CurAuth 13` 第二步）。[READ]
- **`CurAuth 13` 是第二种认证方式**（结合 `<IsBindTOTP>1`，**13 极可能是 TOTP/令牌类**）[INFER]。
- **证书校验的三种策略**：`getServerCertCheckForClientApp` 返回 **`0 (DISABLE)`** 表示不校验。**这不是故障**——是 VDC 下发的策略（自签证书场景常用）。**若 VDC 配置了严格校验而这里还是 DISABLE，才是策略没生效。**[READ]
- **`checkAndParseLoginAuthResponse:824` 打 `LOW VERSION, skip`**：这是**客户端版本低于某功能阈值时主动跳过该校验步骤**，**不是错误**（样板 6 次）。

#### 3.2.2 关键日志

```
[Conf] 09-03 14:54:00.064 -[CertificateValidationManager isUserInputHTTPProtocol] 331 [INFO] User input URL protocol check: https://workplace.vwfs.com.cn (HTTP: NO)
[Conf] 09-03 14:54:00.064 -[CertificateValidationManager shouldCheckServerCertificateWithCompletion:] 247 [INFO] 1. Checking cert validation for URL: https://114.255.167.241:443
[Conf] 09-03 14:54:00.064 -[CertificateValidationManager getServerCertCheckForClientApp:] 178 [INFO] 2. Got cert validation config for URL 114.255.167.241: 0 (DISABLE)
[Conf] 09-03 14:54:00.064 -[ServerCertificateValidator setupValidationSession] 67 Validation session created: <__NSURLSessionLocal: 0x103b44e00>, delegate queue: <NSOperationQueue: 0x10a518400>{name = 'com.sangfor.certificatevalidation.queue'}
[Conf] 09-03 14:54:00.070 -[SystemConfiguration getSslCipherSuite] 599 [INFO] getSslCipherSuite cipher suite is nil
[Conf] 09-03 14:54:00.080 -[DataController getLoginAuth] 215 Saved loginPreResult to CertificateValidationManager for later validation
[Conf] 09-03 14:xx:xx.xxx -[CertificateValidationManager checkAndParseLoginAuthResponse] 824 [INFO] LOW VERSION, skip
[Auth] 09-03 14:54:05.xxx -[Authentication handleAuthResult:] 91 auth result:<?xml version="1.0" encoding="utf-8"?><Auth><Result>2</Result> <CurAuth>1</CurAuth><NextAuth>13</NextAuth><IsBindTOTP>1</IsBindTOTP> ...
[Auth] 09-03 14:54:1x.xxx -[Authentication handleAuthResult:] 91 auth result:<?xml version="1.0" encoding="utf-8"?><Auth><Result>1</Result> <CurAuth>13</CurAuth><NextAuth>-1</NextAuth><IsBindTOTP>1</IsBindTOTP> ...
[RDP] 09-03 14:54:0x.xxx -[AuthViewControllerBase saveLoginConf] 441 [INFO] save login conf end.
```

**读法**：

- **`cipher suite is nil`（21 次）是常态**：iOS 侧不从配置里读套件，交给系统 TLS。**不要把它当"TLS 配置失败"**。[READ]
- **`Got cert validation config for URL <ip>: 0 (DISABLE)`** —— `0` 是不校验。**判据：若 VDC 侧要求校验，这里应该是非 0**。
- **`handleAuthResult:91` 的两条 XML 是认证全过程**：`Result 2 / NextAuth 13` → `Result 1 / NextAuth -1`。**`NextAuth -1` 就是"没有下一步了"。**

#### 3.2.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `Q2025042702921` | 第二步认证后报错（输入令牌码后失败） | 手机时间偏差导致 TOTP 校验失败（`IsBindTOTP 1`） | 校准手机时间；确认 §3.3 的 `TimeQuery` 在同步 |
| （LightRAG 汇总） | 提示证书不可信 | VDC 策略为严格校验，而 VDC 用的是自签证书 | 换正式证书，或在 VDC 侧把该终端设为 DISABLE（核对 `getServerCertCheckForClientApp` 的返回值） |

#### 3.2.4 排障指南

1. **直接读 `handleAuthResult:91` 的 XML**：`Result` / `CurAuth` / `NextAuth` 三个值就定位到第几步。
2. `Result 2` 且 `NextAuth 13` → 是两步认证，用户没输第二步。
3. 证书报错 → 核对 `Got cert validation config: <0|非0>` 与 VDC 策略是否一致。
4. **`cipher suite is nil` / `LOW VERSION, skip` 都不是故障**。

---

### 3.3 tcmgr 长连接（#4）与 timequery（#5）

#### 3.3.1 业务数据流

iphone 的保活是**独立 socket（`TimeQuery` 类），不与业务连接共用**——**保活断与会话断是两件事**。

```
iphone 登录成功 → iphone::TimeQuery 建独立 socket
  → iphone::TimeQuery.onSocket:didConnectToHost:port:583（连到 <ip> 443）
  → iphone::TimeQuery.doWithServerMsg:404（AckMessageTypeConn）  ← 首次连上
  → 周期等待 → iphone::TimeQuery.doWithServerMsg:443（Recv AckMessageTypeUpdate timeout:300.）
  → 断开 → iphone::TimeQuery.onSocket:willDisconnectWithError:758（未能完成该操作。断裂管道）
  → iphone::TimeQuery.onSocketDidDisconnect:769
```

> **链路**：iphone::TimeQuery（独立 socket）→ ▶ vdc::schannel `:443` → ▶ vdc::tcmgrd → `AckMessageTypeConn` → 周期 `AckMessageTypeUpdate`（300s）

**关键实现点**：

- **`timeout:300` 是"更新等待窗口"（300 秒）**，不是"超时错误"。**它成周期出现，是保活正常的标志。**
- **`断裂管道` 是 iOS 原生错误信息**（Broken pipe），中文 locale 下的系统文案——**看到中文错误不要以为是业务层打的**，这是 `NSError` 的 `localizedDescription`。[READ]
- **保活 socket 与 SRAP 会话是两条独立连接**：保活断不影响会话（反过来也一样）。**"会话还在但时间不同步"就是保活 socket 断了。**

#### 3.3.2 关键日志

```
[TimeQry] 09-03 14:53:54.709 -[TimeQuery onSocket:didConnectToHost:port:] 583 onSocket: didConnectToHost: 106.39.124.78 port: 443
[TimeQry] 09-03 14:53:55.xxx -[TimeQuery doWithServerMsg:] 404 doWithServerMsg AckMessageTypeConn
[TimeQry] 09-03 14:58:55.xxx -[TimeQuery doWithServerMsg:] 443 [INFO] Recv AckMessageTypeUpdate timeout:300.
[TimeQry] 09-03 xx:xx:xx.xxx -[TimeQuery onSocket:willDisconnectWithError:] 758 onSocket willDisconnectWithError, 未能完成该操作。断裂管道
[TimeQry] 09-03 xx:xx:xx.xxx -[TimeQuery onSocketDidDisconnect:] 769 onSocket onSocketDidDisconnect
```

**读法**：`AckMessageTypeConn` = 保活建立；`AckMessageTypeUpdate timeout:300` = 每 300 秒一次的正常轮转；`willDisconnectWithError ... 断裂管道` = 链路断（多为 NAT/网络切换），随后重连。

#### 3.3.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `Q2026011400938` | iOS 会话在后台一段时间后掉线 | 系统挂起 App 导致保活 socket 断开（iOS 后台策略） | 保持前台或开启后台刷新；属 iOS 平台限制 |
| `Q2026030200546` | 时间不同步 | `TimeQuery` 断开后未重连 | 看 `onSocketDidDisconnect:769` 之后有没有新的 `didConnectToHost:583` |

#### 3.3.4 排障指南

1. **数 `Recv AckMessageTypeUpdate timeout:300.` 的条数 × 300 秒 ≈ 会话时长**——这是本端估算"在线多久"的快捷法。
2. 时间不对 → 查 `TimeQuery` 是否在连。
3. **不要把 300 秒的轮转当超时故障**。

---

### 3.4 资源请求（#6）与资源配置请求（#7）

#### 3.4.1 业务数据流

```
iphone 认证完成 → iphone::RcListViewController（资源页）
  → ▶ vdc::rclist `/por/rclist.csp?type=cs`（版本信息来自 ▶ vdc::httpd `/com/PhoneModule.xml`，带 `dev=iphone&ver=6.0.5&mobileid=<32位>`）
  → iphone::CheckResOrConfSha1（not found randmac）
  → 【点资源】iphone::RDPVisitor.visit:resource:811（Visit resource id is: 146）
  → ▶ vdc::conf_data_servlet `/por/conf.csp` → 会话建立（§3.5）
```

> **链路**：iphone::RcListViewController → ▶ vdc::rclist（`rclist.c`，`dev=iphone`）→ iphone::RDPVisitor（`visit:resource:811`）→ ▶ vdc::conf_data_servlet → 会话

**关键实现点**：

- **HTTP 请求头在日志里是完整的**（`[OpenSSL] httpRequestExt 1051 GET /com/PhoneModule.xml?type=cs&dev=iphone&language=zh_CN&mobileid=<md5>&emm=ec&ver=6.0.5&rd=85& HTTP/1.0`）——**这是本端能直接看到 URL 与参数的地方**。[READ]
- **注意 `ver=6.0.5` 与 `Version: 6.9.4.3` 不一致**：`ver` 参数是**协议版本**，不是 App 版本。**不要拿它判断客户端版本。**[READ]
- `CheckResOrConfSha1:88 not found randmac`（样板 6 次）——**资源/配置的 SHA1 校验在找 randmac（随机 MAC）**；找不到是**该终端不接受随机 MAC**，属正常分支。
- `mobileid=abbb1342d8d270f18809185d6d2a2de5`（32 位）与 `The hard id is 98d6...` 是**两套标识**：mobileid 走 HTTP 参数，hard id 走认证/绑定。

#### 3.4.2 关键日志

```
[OpenSSL] 09-03 14:54:02.114 httpRequestExt 1051 GET /com/PhoneModule.xml?type=cs&dev=iphone&language=zh_CN&mobileid=abbb1342d8d270f18809185d6d2a2de5&emm=ec&ver=6.0.5&rd=85& HTTP/1.0
[Conf] 09-03 xx:xx:xx.xxx CheckResOrConfSha1 88 [INFO] not found randmac
[RAPP] 09-03 xx:xx:xx.xxx -[RDPVisitor visit:resource:] 811 [INFO] Visit resource id is: 146
[RAPP] 09-03 xx:xx:xx.xxx -[RcListViewController onServiceStarted:] 1914 [INFO] onServiceStarted
[RAPP] 09-03 xx:xx:xx.xxx -[RcListViewController onRDPClosed:] 2066 [INFO] onRDPClosed
```

**读法**：

- **`GET /com/PhoneModule.xml?...dev=iphone...` 是本端"HTTP 层活着"的铁证**。
- **`Visit resource id is: 146` → `onServiceStarted` → （失败时）`onRDPClosed`** 是"点资源 → 会话启动 → 会话关闭"的三段，**必须在同一次点击里依次出现**。
- `onRDPClosed` 若紧跟 `Visit resource` 而没有 `onServiceStarted`，**说明会话根本没起来**。

#### 3.4.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `Q2024092601871` | 资源页少条目 | VDC 侧隐藏/属性不符 | 比对 `/por/rclist.csp` 原始 XML |
| （LightRAG 汇总） | 点资源后立刻回资源页 | 会话启动失败（`Visit` 后直接 `onRDPClosed`，无 `onServiceStarted`） | 看 §3.5 的 SRAP 六步，多半是 `srap tcp connect failed` |

#### 3.4.4 排障指南

1. 抓 `GET /com/PhoneModule.xml` 确认 HTTP 通。
2. 点资源后看是否 `Visit resource id` → `onServiceStarted`。
3. 有 `onRDPClosed` 无 `onServiceStarted` → 去 §3.5。

---

### 3.5 sbc1 接入形态（#8–#14）

#### 3.5.1 业务数据流

> **口径说明**：附录 A 中 sbc1 不在本端 ✅ 列。但 iphone 上**确有完整的 SRAP 协议栈客户端实现**（`srap_connect` / `srap_process_connect` / `srap_logon_read_core_data`），但**移动端不作为 sbc1 的标准接入端**。本册据实记录它在日志里的形态，**不代表产品承诺移动端 sbc1 支持**。

```
iphone::RDCController(RDCController_Session).initSrapProxy:SRAPProxy:55/88（编码参数协商）
  → iphone::RDInstance.fillConnStruct:683（windowDrags/themes/windowAnimation/fontSmooth）
  → srap_connect 1651（do srap connect....）
  → srap_process_connect 1589（失败：srap tcp connect failed）
     或成功走六步：
        1596  1. srap_send_mvcon
        1601  2. srap_send_logon
        1606  3. srap_recv_logon
        1616  4. parse srap data
        1620  5. srap_send_caps
        1630  6. srap_recv_caps
  → srap_logon_read_core_data 853（serverPid:<pid>）
  → process_data_pdu 1034（Received Logon PDU）
  → ▶ 虚拟机服务端 / 应用服务端
```

> **链路**：iphone::RDCController（`initSrapProxy`）→ iphone::RDInstance（`fillConnStruct`）→ SRAP 六步（`mvcon`→`logon`→`caps`）→ ▶ 资源服务器 → `Received Logon PDU`

**关键实现点（本端最有价值的一段）**：

- **SRAP 连接是"六步 + 一个 logon 核心数据"**，**每一步都有编号日志**（`1.` 到 `6.`）。**卡在第几步就说明链路在哪一层断**——这是本端定位会话问题最快的方法。[READ]
- **`srap_process_connect 1589`（`srap tcp connect failed`）说明失败发生在六步之前**（TCP 都没连上）。
- 样板里 **6 次 `do srap connect`，其中 5 次 `1589` 失败、1 次走完六步**。失败的 5 次都是同一个原因（见 §3.5.2）。[READ]
- `srap_logon_read_core_data 853 serverPid:11028` —— **服务端进程 PID 能被客户端读到**，这是 SRAP 的 logon 核心数据。

#### 3.5.2 关键日志

```
[SRAP] 09-03 14:53:53.400 -[RDCController(RDCController_Session) initSrapProxy:SRAPProxy:] 55 loss compressor type:1, Ratio:4, quality:80
[SRAP] 09-03 14:53:53.400 -[RDCController(RDCController_Session) initSrapProxy:SRAPProxy:] 88 bmpCompType:1, compressorType:1, cacheType:0,streamMergeType:0
[SRAP] 09-03 14:53:53.443 srap_connect 1651 [INFO] do srap connect....
[RDP]  09-03 14:53:53.446 tcp_connect 89 [ERROR] tcp_connect (workplace.fs86.vwf.vwfs-ad:6001) : getaddrinfo (nodename nor servname provided, or not known)
[RDP]  09-03 14:53:53.446 ad_proxy_connect 372 [ERROR] connect_to_ad: create socket failed
[RDP]  09-03 14:53:53.446 tcp_print_errmsg 56 [INFO] sockect tcp_connect failed. errno:22 msg:Invalid argument.
[SRAP] 09-03 14:53:53.446 srap_process_connect 1589 [ERROR] srap tcp connect failed
---
（成功的那一次）
[SRAP] xx:xx:xx.xxx srap_process_connect 1596 [INFO] 1. srap_send_mvcon
[SRAP] xx:xx:xx.xxx srap_process_connect 1601 [INFO] 2. srap_send_logon
[SRAP] xx:xx:xx.xxx srap_process_connect 1606 [INFO] 3. srap_recv_logon
[SRAP] xx:xx:xx.xxx srap_process_connect 1616 [INFO] 4. parse srap data
[SRAP] xx:xx:xx.xxx srap_process_connect 1620 [INFO] 5. srap_send_caps
[SRAP] xx:xx:xx.xxx srap_process_connect 1630 [INFO] 6. srap_recv_caps
[SRAP] xx:xx:xx.xxx srap_logon_read_core_data 853 [INFO] srap_logon_read_core_data serverPid:11028
[RDP]  xx:xx:xx.xxx process_data_pdu 1034 [INFO] Received Logon PDU
```

**读法（样板里最典型的一条故障链，务必记住）**：

1. `do srap connect....` —— 开始；
2. **`tcp_connect (<主机名>:6001) : getaddrinfo (nodename nor servname provided, or not known)`** —— **DNS 解析失败**，且**主机名是 `workplace.fs86.vwf.vwfs-ad`、端口 6001**（不是 443）。这是 **AD 代理域名**；
3. `connect_to_ad: create socket failed` —— 因为上一步没解析出地址；
4. `sockect tcp_connect failed. errno:22 msg:Invalid argument.` —— `EINVAL`，是**上游失败的下游表现**，不是真因；
5. `srap tcp connect failed` —— 汇总。

**根因就一个：客户端拿到的目标是 `workplace.fs86.vwf.vwfs-ad:6001` 这个 AD 代理域名，而该域名在手机网络上解析不了。** 后续四行全部是它的连锁反应。**"SRAP 连不上"看第二行就够了，后面三行不用看。**[READ]

#### 3.5.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 远程应用打不开，`srap tcp connect failed` | AD 代理域名解析失败（`getaddrinfo`），手机 DNS 无法解析内网域名 | 手机改用能解析该域名的 DNS；或在 VDC 侧把 AD 代理地址改为 IP |
| `2023112800035` | 六步走到 `3. srap_recv_logon` 之后卡住 | 服务端 logon 回包异常（账号/会话被拒） | 查服务端；核对 `srap_logon_read_core_data serverPid` 是否拿到 |

#### 3.5.4 排障指南

1. **先看 `tcp_connect (...)` 括号里的主机名与端口**——是 IP 还是域名，端口是 443 还是 6001。
2. 域名 → `getaddrinfo` 失败就是 DNS。
3. TCP 通了但六步卡住 → **看编号到几**，`1/2` 卡是发送侧，`3/4` 卡是服务端回包，`5/6` 卡是能力协商。
4. `errno:22 Invalid argument` 不要单独当根因，它是下游。

---

### 3.6 虚拟桌面连接 / 显示 / 输入 / 水印（#15–#18）

#### 3.6.1 业务数据流

```
iphone::RDPVisitor.visit:resource:811（Visit resource id is: 146）
  → iphone::RDCController.initSrapProxy:55/88（编码参数）
  → SRAP 六步 → Received Logon PDU（§3.5）
  → 显示：iOS 上屏（GPU 直通）
  → 输入：iOS 触控/软键盘 → 输入通道 → ▶ 虚拟机服务端
  → 水印：会话视图层叠加（附录 A 脚注，未展开）
```

> **链路**：iphone::RDPVisitor → iphone::RDCController（`initSrapProxy`）→ SRAP 会话 → ▶ 虚拟机服务端 → iOS 上屏

**关键实现点**：

- **编码参数是唯一可见的"画质/性能"开关**：`loss compressor type:1, Ratio:4, quality:80`、`bmpCompType:1, compressorType:1, cacheType:0, streamMergeType:0`。**"手机端画面糊/卡"先看这六个数**（`cacheType:0` 表示不缓存、`streamMergeType:0` 表示不合并流）。[READ]
- `RDInstance fillConnStruct:683` 的 `windowDrags:0 themes:1 windowAnimation:0 fontSmooth:0` —— 动画/拖动优化全关了（`0`），只保留 `themes:1`。**这是本端的默认取舍**。

#### 3.6.2 关键日志

```
[SRAP] xx:xx:xx.xxx -[RDCController(RDCController_Session) initSrapProxy:SRAPProxy:] 55 loss compressor type:1, Ratio:4, quality:80
[SRAP] xx:xx:xx.xxx -[RDCController(RDCController_Session) initSrapProxy:SRAPProxy:] 88 bmpCompType:1, compressorType:1, cacheType:0,streamMergeType:0
[RDP]  xx:xx:xx.xxx -[RDInstance fillConnStruct] 683 windowDrags:0 themes:1 windowAnimation:0 fontSmooth:0
```

#### 3.6.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 手机端画面模糊 | `quality`/`Ratio` 被下调 | 检查 VDC 侧画质策略；对比 `quality:80` 是否为预期 |

#### 3.6.4 排障指南

1. 画面问题 → 读 `initSrapProxy` 的六个数。
2. 卡顿 → 看 `cacheType`/`streamMergeType` 是否为 0（不缓存/不合并）。
3. 水印 → `[待确认]`（附录 C #10 未展开）。

---

### 3.7 音频（#19–#20）与剪贴板（#21）

#### 3.7.1 业务数据流

```
【放音】▶ 虚拟机服务端 → SRAP/RDP 音频通道 → iOS AVAudioSession
【录音】iOS 麦克风 → 音频通道 → ▶ 虚拟机服务端
【剪贴板】iOS UIPasteboard ↔ 剪贴板通道 ↔ ▶ 虚拟机服务端
```

> **链路**：iphone（iOS 音频/剪贴板 API）↔ 会话通道 ↔ ▶ 虚拟机服务端

**关键实现点**：样板日志里**这三项没有专用 TAG**（`EasyConn.log` 只有 153 条 INFO，全部集中在登录/选路/证书/SRAP）——**本端对音频/剪贴板几乎没有埋点**，只能间接判断。[READ]

#### 3.7.2 关键日志

无专用行。可用的间接证据只有会话是否建立（`Received Logon PDU`）。

#### 3.7.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | iOS 无声 | 静音开关/AVAudioSession 被其它 App 抢占 | 检查侧边静音键与音频焦点 |
| （LightRAG 汇总） | 剪贴板不通 | iOS 跨 App 剪贴板提示/限制 | 允许粘贴提示 |

#### 3.7.4 排障指南

音频/剪贴板问题在本端**只能靠现象判断**，日志无助。

---

### 3.8 重连（#22）与分辨率（#23）

#### 3.8.1 业务数据流

```
网络切换 / App 进入后台 / 服务端断开
  → iphone::TimeQuery.onSocket:willDisconnectWithError:758（断裂管道）
  → iphone::TimeQuery.onSocketDidDisconnect:769
  → iphone::RcListViewController.onRDPClosed:2066（会话侧关闭）
  → 重新 Visit 资源 → SRAP 六步重来
分辨率：iOS 屏幕尺寸/旋转 → 会话视图 → 上报 → ▶ 虚拟机服务端
```

> **链路**：iphone::TimeQuery（`willDisconnectWithError:758`）→ iphone::RcListViewController（`onRDPClosed:2066`）→ 重新 `Visit resource` → SRAP 重连

**关键实现点**：

- **iphone 的重连是"回到资源页再点一次"形态**（`onRDPClosed` → 重新 `Visit`），**不是原地重连**：旧会话已经销毁，重新走一遍完整 SRAP 六步。[READ]
- `onRDPClosed`（样板 4 次）与 `do srap connect`（6 次）**数量不等**，说明**有些连接尝试还没到会话层就失败了**（§3.5 的 DNS 失败）。

#### 3.8.2 关键日志

```
[TimeQry] 09-03 xx:xx:xx.xxx -[TimeQuery onSocket:willDisconnectWithError:] 758 onSocket willDisconnectWithError, 未能完成该操作。断裂管道
[TimeQry] 09-03 xx:xx:xx.xxx -[TimeQuery onSocketDidDisconnect:] 769 onSocket onSocketDidDisconnect
[RAPP]  09-03 xx:xx:xx.xxx -[RcListViewController onRDPClosed:] 2066 [INFO] onRDPClosed
```

#### 3.8.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `Q2026030200546` | iOS 切后台回来会话没了 | iOS 后台挂起导致连接断开，回前台只能重进 | 属平台限制；用"后台刷新"可缓解 |

#### 3.8.4 排障指南

1. 断线先看 `TimeQuery` 还是 `onRDPClosed`——**保活断与会话断是两件事**。
2. `onRDPClosed` 后重进失败 → 回到 §3.5 看 SRAP 六步。

---

### 3.9 触摸屏（#34）

#### 3.9.1 业务数据流

```
iOS 触控/软键盘 → iphone::RDCController 视图 → 输入通道 → ▶ 虚拟机服务端
```

> **链路**：iphone（iOS 触控）→ iphone::RDCController → 输入通道 → ▶ 虚拟机服务端

**关键实现点**：iPhone 是触屏设备，**触摸就是主输入**，本端不存在"外接触摸屏重定向"这回事。

#### 3.9.2 关键日志

无专用行。

#### 3.9.3 历史案例

无 LightRAG 返回的 iphone 触摸专有案例。

#### 3.9.4 排障指南

触摸异常几乎都是分辨率/缩放问题（§3.8），日志无助。

---

### 3.10 客户机免密登录代码路径（#48）——**按索引不在本端业务支持面**

> **口径**：62 项索引 #48「客户机认证」的支持端仅 **android4/android8**，iphone 为 ➖。本节保留 hard id 的**代码路径与日志判据**（排障时会用到），但**不把 #48 计为本端支持的业务**。

#### 3.10.1 业务数据流

```
iphone 启动 → iphone::getHardID:211（The hard id is <32 位 hex>.）
  → 认证请求带 hard id → ▶ vdc::auth_client_servlet（`/por/login_client.csp`）按硬件标识放行
  → 免用户名/密码进资源页
```

> **链路**：iphone::getHardID（`The hard id is ...`）→ 随认证请求 → ▶ vdc::auth_client_servlet（`/por/login_client.csp`）按硬 ID 放行

**关键实现点**：

- **hard id 是 32 位 hex**（样板 `98d64320213cbff82381b8d32c630a45`，恒定）。**它和 `Loaded existing UUID: 855E4CF2FEED470A8311429F6120A748` 不是一回事**：hard id 用于认证/绑定，UUID 用于本地标识。[READ]
- **按 2026-10 索引 #48 仅 android4/android8，本端为 ➖**，故本节只作代码路径参考。**iphone 上这个"dev_sn"实际就是 `getHardID` 的返回值**，是否为硬件 SN 未逐项核实。[READ]

#### 3.10.2 关键日志

```
[Conf] 09-03 xx:xx:xx.xxx getHardID 211 [INFO] The hard id is 98d64320213cbff82381b8d32c630a45.
[Conf] 09-03 xx:xx:xx.xxx [INFO] Loaded existing UUID: 855E4CF2FEED470A8311429F6120A748
```

#### 3.10.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `Q2026011400938` | 客户机认证所有 iPhone 同一账号 | hard id 相同（同型号+iOS 侧标识在重装后可能复用） | 核实 VDC 绑定策略；必要时重装 App 生成新 ID |

#### 3.10.4 排障指南

1. 读 `getHardID:211` 的值，与 VDC 侧登记值比对。
2. **值重复 → 是绑定策略问题，不是客户端问题**。

---

### 3.11 客户端升级（#52）与电源（#55–#57）——本端所承担的部分

#### 3.11.1 业务数据流

**本端只承担 App 自身的升级（#52，由 App Store/MDM 完成）与电源类指令（#55–#57）**。**#50 UPM / #51 SSO / #53 同步 IP / #54 agent 升级的主体在客户机内**，本端唯一的接触点是 SSO 的凭据上送。

```
【升级 #52 —— 走 App Store / MDM，不在 App 内】
App Store 更新（不是刷系统，也不是侧载）

【电源 #55–#57】
iphone 会话菜单 → ▶ vdc::desktopd → ▶ 虚拟机服务端

【SSO #51 —— 本端只做上送】
iphone 取凭据 → 会话建连时上送 → ▶ 之后的事在客户机内，本端不可观测
```

> **链路**：升级走 App Store；电源：iphone 会话菜单 → ▶ vdc::desktopd → ▶ 虚拟机服务端

**关键实现点**：**iphone 升级完全依赖 App Store**（企业分发则走 MDM）。**"升不了级"在本端的第一嫌疑是 App Store 账号/网络，不是 VDC 推送。**

#### 3.11.2 关键日志

`TransferFM pauseAllTask:1164` 是文件传输的暂停，与升级无直接关系。升级过程**不在 `EasyConn.log` 里**。

#### 3.11.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| `11845` | iOS 端版本落后，VDC 提示需升级但不自动升 | iOS 不允许 App 内自升级，只能跳 App Store | 用 MDM 强制推送；或让用户手动更新 |

#### 3.11.4 排障指南

1. 升级类问题一律先查 App Store/MDM。
2. `LOW VERSION, skip`（§3.2）与升级无关，是协议版本阈值。
3. **UPM 的挂载与还原、SSO 的最终结果、同步 IP、客户机内的 agent 版本** 这四件事**不要在本端日志里找答案**——本端能证明的只有"凭据上送了"。

---


### 3.12 本端不支持清单

> 口径：以 `vdi-kbs-business-flows.md` §0「62 项业务索引」的**支持端**列为准（2026-10 更新后）。**`➖` = 本端不支持；`—` = 虚拟机侧/VDC 侧业务，不属于任何终端。**

| # | 业务 | 判定 | 依据 / 说明 |
|---|---|---|---|
| 3 | 证书认证 | ➖ | 索引 #3 仅 **PC 三端 + android4/android8 + debian**，不含移动端；本端只做 VDC **服务端证书校验**（`CertificateValidationManager`，§3.2），不是终端证书认证 |
| 21 | 剪贴板映射 | ➖ | 索引 #21 仅 **windows/mac/linux** |
| 24–25 | SGAX / SGAX2 | ➖ | 无 3D 重定向通道 |
| 26 | 虚拟打印 | ➖ | 无打印通道 |
| 27–28 | MMR / H5MMR | ➖ | 本端不做视频重定向 |
| 29–30 | 极域广播 / 课表切换 | ➖ | 本端不进教学域 |
| 31–33 | USB 映射 / 高拍仪 / 手写屏 | ➖ | iOS 无 USB host |
| 35 | 磁盘映射 | ➖ | 本端无此能力 |
| 36–44 | sbc2 全系列 | ➖ | 本端无 SDX 栈 |
| 45 | 双网切换 | ➖ | 本端是 Wi-Fi⇄蜂窝重连（§3.8） |
| 48 | 客户机认证 | ➖ | 索引 #48 仅 **android4/android8** |
| 46–47 | 浏览器 / aTrust 联动 | ➖ | 移动端不适用 |
| 50 | 虚拟桌面 UPM | — | 虚拟机侧业务 |
| 53 | 虚拟机同步 IP | — | 虚拟机侧业务 |
| 54 | agent 升级 | — | 虚拟机侧业务 |
| 58 | 客户端主题更新 | ➖ | 移动端不做主题 |
| S1 | 串口 / 并口映射 | ➖ | 本端无此能力 |

> **⚠ 关于 #3 的口径（易错点）**：本端确有 `CertificateValidationManager` / `ServerCertificateValidator`，但那是**客户端对 VDC 服务端证书的校验策略**，不等于 #3「证书认证」——索引 #3 仅 PC 三端 + android4/android8 + debian，**iphone 为 ➖**。两者的日志域都在 `[Conf]`，容易被误认为同一业务，看 §3.2 时务必区分。
>
> 另需注意：**#8–#14 sbc1 与 #1 多线路选路在本端是支持的**（索引均含 iphone），分别见 §3.5 与 §3.1——不要因为本端是移动端就默认"没有 sbc1"。**#48 客户机认证为 ➖**（仅 android4/android8）。

---

## 四、本端专有坑

> 全部按 iphone 自身的日志与代码给出判断，不依赖任何其它端的实现。

| 坑 | iphone 的表现 | 判读与排障动作 |
|---|---|---|
| **日志格式** | `[TAG] 时间 -[类(分类) 方法:参数:] 行号 [级别] 消息` | **selector 就是函数名，直接定位** |
| **TAG 语义** | 业务域（`Line`/`Conf`/`TimeQry`/`SRAP`） | 按域过滤，不要按"进程名"找 |
| **日志文件** | **只有一份 `EasyConn.log`** | 全业务同文件，按 TAG + 时间切片看 |
| **保活连接** | **独立 socket**（`TimeQuery` 类） | **保活断 ≠ 会话断**，两件事分开判 |
| **`AckMessageTypeUpdate timeout:300`** | 每 300 秒一次，**正常轮转** | 别当超时错误（一次轮转 ≈ 3.25 h 会话） |
| **`断裂管道`** | iOS 的 `NSError` 中文文案 | 是系统文案，不是业务日志 |
| **`cipher suite is nil`** | 常态 | **不是 TLS 配置失败** |
| **`LOW VERSION, skip`** | 版本阈值跳过校验，正常 | **不是错误** |
| **`last time login ip`** | **base64 编码** | 先解码（样板解出 `https://workplace.vwfs.com.cn`） |
| **`ver=6.0.5`** | 协议版本，非 App 版本（App 是 6.9.4.3） | 别拿它判客户端版本 |
| **SRAP 六步** | 带 `1.`~`6.` 编号，**卡哪步一目了然** | 本端最好用的会话定位法 |
| **会话目标端口** | 可能是 **6001**（AD 代理域名）而不仅是 443 | 看 `tcp_connect (...)` 括号里的域名与端口 |
| **重连形态** | 回资源页再 `Visit` | 不是原地重连；旧会话已销毁 |
| **升级** | 只能走 App Store / MDM | **不查 VDC 推送** |
| **hard id vs UUID** | 两套标识（`getHardID` 与 `Loaded existing UUID`） | 认证用 hard id，别混用 |

---

## 五、待确认项

| # | 待确认内容 | 已掌握 | 缺什么 |
|---|---|---|---|
| 1 | `CurAuth 13` 对应哪种认证方式 | Auth XML 里 `<CurAuth>13</CurAuth>` + `<IsBindTOTP>1` | 未拿到 VDC 侧认证方式编码表（推测 TOTP/令牌） |
| 2 | iphone 选路是否支持多候选探测 | 实测只有 `Route selection successful` 一条结果地址 | 需确认 `[Line]` 请求的是 VDC 线路页还是单个地址；未见并发探测日志 |
| 3 | sbc1 在 iphone 上的产品口径 | SRAP 六步代码齐全 | 附录 A 标 ➖，代码与产品口径不一致，需确认 |
| 4 | 水印实现 | 附录 A 脚注标 ✅ | 未定位源码（附录 C #10 亦未展开） |
| 5 | `initSrapProxy` 六个编码参数的调优入口 | 参数值已见（`quality:80` 等） | 未确认是否由 VDC 策略下发 |
| 6 | `AD 代理域名:6001` 的确定规则 | 样板是 `workplace.fs86.vwf.vwfs-ad:6001` | 未确认 6001 是否固定端口、域名如何生成 |
| 7 | `rd=85` / `rd=0.123456` 的含义 | 两个请求里 rd 值不同（一个整数一个浮点） | 推测是随机数防缓存，未核实 |
| 8 | 客户机认证的 `dev_sn` 是否会重装后变化 | `getHardID:211` 恒定 | 未实测重装后是否变化 |

---