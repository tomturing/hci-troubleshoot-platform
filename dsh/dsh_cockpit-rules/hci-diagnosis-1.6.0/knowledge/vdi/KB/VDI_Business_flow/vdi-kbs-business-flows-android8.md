# Android 8 瘦终端（android8）

> **端名**：`android8`｜**代码根**：`Android8.1/sangfor/apps/`（`EasyConnect` 客户端 APK、`TCAgent` 终端 Agent、`SangforUpdater` 升级、`SangforConsle` 控制台）+ `EasyConnect/jni/`（native 库）
> **本册定位**：以 **android8 瘦终端为落点**，逐项梳理该端**支持**的业务在本端的实现流程。节点统一写成 `android8::<模块> <操作>`；链路上非本端的跳转节点带 **`▶`** 标记。
> **证据分级**：`[READ]` 直接读源码/日志确认；`[KB]` 仅知识库支撑；`[INFER]` 推断。无证据处直写 `[待确认]`。
> **历史案例**：LightRAG（http://10.70.87.151:8025）。
> **关联文档**：`vdi-kbs-business-flows.md`（总册，按业务）、`vdi-kbs-workflow-android8.md`（本端工作流）、`vdi-kbs-process.md`（进程矩阵）。

---

## 一、终端描述

android8 是 aDesk 的**瘦终端**（THIN CLIENT）形态，跑在 Sangfor 自研的 Android 8.1 定制镜像上（aDesk 一体机/盒子）。**整机镜像即客户端**——系统里只跑 VDI 相关进程，客户端以单个 APK + 会话 native 库的形式承载全部业务。

**android8 的四个结构特征**，必须从这一层理解：

第一，**没有"客户端进程"这个概念，只有 APK、Service 与 native 库**。登录界面是 `EasyConnect` APK 的 Activity，会话是 APK 进程内加载的 native 库（`libspice`/`libsgax`/`libredu`），终端管理能力则由独立 APK `TCAgent` 以 **Android Service + AIDL** 形式提供。因此"进程"这一节必须按 **APK 进程 / Service / native 库** 三层来写。

第二，**日志不是文件而是 logcat**。android8 全部日志混在 `logcat -v threadtime` 里，靠 **TAG** 区分。样板日志中核心 TAG 及量级为：`TGS`（406）、`TgsConn`（65）、`TCAgentService`（54）、`TCAgentSystem`（42）、`TGS_CONN`（29）、`VDIService-impl`[READ]。**行格式带 `{函数名:行号}` 后缀**（如 `{connect:324}`、`{onReceiveMessage:2087}`），是本端精确定位的最大优势。

第三，**`TGS` 是 spice-gtk 的定制层**。日志里能看到原生 SPICE 调用（`spice_session_init`、`spice_channel_constructed`、`spice_channel_connect`），源码在 `EasyConnect/jni/spice/src/gtk/`[READ]。也就是说 android8 走的是**标准 spice-gtk 通道栈**，这是本端会话层的形态来源。**日志形态与其它 SPICE 实现不同，按 `TGS` 系列 TAG 找。**

第四，**本端独有的两项能力**：极域广播（`libredu`，`jni/redu/`）与 SGAX 移动版（`libsgax`，`jni/sgax/`）。这两项由本端独立的 native 库承担，是排障时的重要线索。

---

## 二、终端关键进程列表

> **本节只列 android8 终端侧的 APK / Service / native 库**。虚拟机内、应用服务器、宿主层组件不在本表。
>
> **本端的"进程"与"可执行文件"不是一一对应**：会话能力全部是 `.so` 原生库，**加载进 `EasyConnect` 这个 Dalvik 进程内**。下表"二进制"列填 APK 或 `.so`。

| 名称 | 二进制 | 类型 | 日志 | 职责 |
| --- | --- | --- | --- | --- |
| 终端Agent | `TCAgent.apk` | 独立 APK + 常驻 Service（AIDL 服务端） | logcat TAG `TCAgentService` / `TCAgentSystem` | 终端注册、TCCM 长连接、切课/开机/升级指令接收、状态上报 |
| vdi客户端 | `EasyConnect.apk` | Android APK（Activity + 前台 Service） | logcat TAG `TGS` / `TgsConn` / `VDIService-impl` | 登录、资源列表、会话生命周期、注销 |
| 虚拟机会话进程 | `libspice.so` | `.so`，**加载进 EasyConnect 进程** | logcat TAG `TGS` | 虚拟桌面通道连接、图像解码、渲染、音频、录音 |
| sbc1应用会话 | `libngs.so` | `.so`，**加载进 EasyConnect 进程** | logcat TAG `TGS` | sbc1（RDP）远程应用的通道连接、图像解码、渲染 |
| sbc2应用会话 | — | **本端不支持** | — | `ResourceManager.filterRc` 在列表阶段丢弃 `protocol_version=2` 的资源（§3.25） |
| 3D 应用 | `libsgax.so` | `.so`，**加载进 EasyConnect 进程** | logcat TAG `sgax` | 3D 应用（SGAX2.0）通道与渲染 |
| 极域广播 | `libredu.so` | `.so`，**加载进 EasyConnect 进程** | logcat TAG `redu` | 极域电子教室屏幕广播接收与渲染 |
| 更新 | `SangforUpdater.apk` | 独立 APK | logcat TAG `SangforUpdater` | 客户端与镜像组件升级 |
| 终端控制台 | `SangforConsle.apk` | 独立 APK | logcat TAG `SangforConsle` | 本地设置界面 |
| 网络配置 | `WiredService.apk` | APK / Service | logcat TAG `WiredService` | 有线网络配置 |
| 性能监控 | `PerfMon.apk` | APK | logcat TAG `PerfMon` | 性能数据采集 |

> **会话层的根本特征**：android8 **没有独立的会话可执行文件**，所以"会话进程崩了"在本端表现为"`EasyConnect` APK 进程崩了"——**一崩全断，没有任何守护进程会把它拉回来**。**排障看 logcat 的 `TGS` TAG，不存在 `.so` 的独立日志。**

> **本节只列 android8 终端侧的 APK / Service / native 库**。虚拟机内、应用服务器、宿主层的组件不在本表。

### 2.1 三层结构与启动关系

| 层 | 名称 | 形态 | 缺失时的表象 |
|---|---|---|---|
| ① 终端 Agent | `TCAgent` | **独立 APK + 常驻 Service（AIDL 服务端）** | 终端不受 VDC 管理；切课/开机指令收不到；无终端状态上报 |
| ② 客户端 APK | `EasyConnect` | **Android APK**（Activity + 前台 Service） | 无登录界面、无资源页、无会话窗口 |
| ③ 会话 native 库 | `libspice` / `libsgax` / `libredu` / `libngs` 等 | **`.so`，加载进 EasyConnect 进程** | 有界面但会话起不来 / 无 3D / 无广播 |
| ④ 升级 | `SangforUpdater` | 独立 APK | 客户端与镜像组件不更新 |
| ⑤ 终端控制台 | `SangforConsle` | 独立 APK | 本地设置界面打不开 |
| ⑥ 网络配置 | `WiredService` | APK / Service | 有线网络配置失效 |
| ⑦ 性能监控 | `PerfMon` | APK | 性能数据缺失 |

> **会话层的根本特征**：android8 **没有独立的会话可执行文件**，所以"会话进程崩了"在本端表现为"`EasyConnect` APK 进程崩了"——**一崩全断，没有任何守护进程会把它拉回来**。

```mermaid
graph LR
    VDC[▶ vdc::tcmgrd<br/>+ vdc::schannel] -->|AIDL / 长连接| TCA[TCAgent<br/>终端 Agent APK/Service]
    TCA -->|拉起/控制| EC[EasyConnect APK]
    USER[用户] --> EC
    EC -->|JNI 加载| SP[libspice<br/>虚拟桌面 SPICE]
    EC -->|JNI 加载| NGS[libngs<br/>sbc1 RDP]
    EC -->|JNI 加载| SG[libsgax<br/>3D]
    EC -->|JNI 加载| RD[libredu<br/>极域广播]
    UPD[SangforUpdater] -.->|升级| EC
    WS[WiredService] -.->|网络| EC
```

### 2.2 ① 终端 Agent —— `TCAgent`（独立 APK + Service）

| 项 | 内容 |
|---|---|
| 形态 | 独立 APK `TCAgent`，以 **Android Service** 常驻，通过 **AIDL** 对外提供接口（`EasyConnect/src/com/sangfor/tcagent/aidl`）[READ] |
| 代码根 | `Android8.1/sangfor/apps/TCAgent` |
| 日志 TAG | `TCAgentService`（54）、`TCAgentSystem`（42）、`VDIService-impl`[READ] |
| 职责 | 终端注册与状态上报；接收 VDC 指令（切课、关机、重启、通知开机）；管理终端外设与系统设置；**拉起/控制 EasyConnect** |
| 关键点 | 这是本端**唯一被 VDC 直接管理的组件**，且是**独立 APK**，这决定了"终端不在线"与"客户端登录失败"是两件事 |

> **`TCAgentSystem` 与 `TCAgentService` 的区别**：前者偏**系统级操作**（`TCAgentSystem` 42 处，涉及系统属性、电源、`getprop`），后者偏**服务与 AIDL 交互**。排障时先确定问题落在哪一侧。

### 2.3 ② 客户端 APK —— `EasyConnect`

| 项 | 内容 |
|---|---|
| 形态 | Android APK（Activity 承载登录/资源页 + 前台 Service 承载会话）[READ] |
| 代码根 | `Android8.1/sangfor/apps/EasyConnect/src/com/sangfor/` |
| 关键 Activity | `ConnectActivity`（连接/资源）、`AuthActivity`（认证）[READ] |
| 职责 | 登录界面、资源页、认证、会话生命周期、JNI 加载各 native 会话库 |
| 关键点 | **会话与界面在同一进程**。所以"会话卡死"可能表现为整个 APK 无响应（ANR） |

### 2.4 ③ 会话 native 库（`.so`，JNI 加载）

| 库 | 源码根 | 承担业务 |
|---|---|---|
| `libspice`（`TGS` TAG） | `EasyConnect/jni/spice/src/gtk/` | **虚拟桌面**（SPICE）。日志中 `spice_session_init`、`spice_channel_constructed`、`spice_channel_connect` 均来自此[READ] |
| `libngs` / `libnvc` | `EasyConnect/jni/cross-platform/ngs/` | **sbc1 远程应用**（RDP 通道栈，含 `rdpclip`/`rdpsnd`/`rdpdr`）[READ] |
| `libsgax` | `EasyConnect/jni/sgax/`（`LOCAL_MODULE := libsgax`） | **SGAX 3D 重定向**（android8 独有移动版） |
| `libredu` | `EasyConnect/jni/redu/`（`LOCAL_MODULE := libredu`） | **极域广播** |
| `sangforhal` | `EasyConnect/jni/sangforhal/` | 硬件抽象层（屏幕、输入、音频） |

> **`TGS` / `TgsConn` / `TGS_CONN` 三个 TAG 的层级**：`TGS` 是 spice-gtk 主体（会话与通道），`TgsConn` 是**连接管理**（65 处），`TGS_CONN` 是**连接状态**（29 处）。断链问题优先看后两个。

### 2.5 ④–⑦ 其它 APK

| APK | 职责 |
|---|---|
| `SangforUpdater` | 客户端 APK 与镜像组件升级 |
| `SangforConsle` | 终端本地控制台/设置 |
| `WiredService` | 有线网络配置服务 |
| `PerfMon` | 性能监控（CPU/内存/网络） |
| `FactoryReset` / `GoogleInput` / `SangforWebView` | 恢复出厂 / 输入法 / WebView 内核 |

---

## 三、终端关键业务流程

### 3.0 业务总览表

本册只收 **android8 端支持**的业务（**38 项**，按 62 项索引 2026-10 更新口径统计，其中 #27/#29/#30/#45/#48 是本端的特色能力），不支持项见 §3.30。

> **本端资源类型边界**：**只支持虚拟桌面、sbc1 远程应用、3D 应用三类**。
> **不支持 sbc2 远程应用**——sbc1 走 **RDP**（`libngs`），sbc2 走 **SDX**，本端不加载 SDX 栈，`ResourceManager.filterRc` 在列表阶段就把 `protocol_version=2` 的资源丢弃了（§3.25）。

| # | 业务 | 章节 | 本端要点 |
|---|---|---|---|
| 1–7 | 选路 / 认证 / tcmgr / timequery / rclist / conf | §3.1–§3.7 | 认证在 `AuthActivity` |
| 8 | 会话分发 | §3.8 | JNI 加载不同 `.so` |
| 8–14 | sbc1 远程应用（连接/重连/输入/显示/水印/放音/录音） | §3.9 | `libngs`；索引 #8–14 含 android8 |
| 15–20,22–23 | 虚拟桌面（连接/输入/显示/音频/重连/分辨率） | §3.10–§3.12 | `libspice`（`TGS` TAG）；**#21 剪贴板映射不在本端支持面**（索引 #21 仅 PC 三端） |
| 24 | SGAX | §3.19 | `libsgax`（**#25 SGAX2 不在本端支持面**，索引 #25 = windows/debian） |
| — | ~~虚拟打印（#26）~~ | §3.20 | **不在本端支持面**（索引 #26 仅 windows/linux） |
| **27** | **视频重定向（MMR）** | §3.21 | **本端支持**，走客户端硬解 |
| **29** | **极域广播** | §3.22 | **本端支持**（`libredu`） |
| **30** | **课表切换**（自由/计划） | §3.23 | **本端支持** |
| 31–32,34 | USB / 高拍仪 / 触摸屏 | §3.24 | 触摸屏是本端主交互（**#33 不在本端支持面**，索引 #33 仅 debian） |
| — | ~~浏览器联动 / aTrust 联动~~ | §3.26 | **不在本端支持面**（索引 #46/#47 仅 PC 三端） |
| **45** | **双网切换** | §3.27 | **本端支持**（双网口） |
| **48** | **客户机认证** | §3.28 | **本端支持** |
| 49 | 内嵌套登录 | 总册 §1.8.2 | 外层仅转发 VDC 地址端口 + 开关（`TgsConn.sendIpAndPort`） |
| 51 | 虚拟桌面单点登录 | §3.29 | 终端侧凭据回调（索引 #51 支持全部 8 端） |
| 52,55–58 | 客户端升级 / 电源与快照 / 主题 | §3.29 | — |
| — | 不支持清单 | §3.30 | **#21、#25、#26、#33、#36–44、#46–47、#49–50、#53–54** |

---


> **本端的日志检索方式**：没有独立日志文件，统一在 `logcat.txt` 中按 TAG 过滤，例如 `grep ' TGS ' logcat.txt`、`grep 'TGS_CONN' logcat.txt`。每节给出的"关键字"都是 logcat 中实际出现的字面量。

---

### 3.1 选路连接（client-line）

#### 3.1.1 业务数据流

本端的选路由 `TCAgent` 与 `EasyConnect` 协同：`TCAgent` 知道本机网络（双网口），`EasyConnect` 决定连哪个 VDC。

```
android8::TCAgent 上报本机网络状态（WiredService 提供有线口信息）
   │
   ▼
android8::EasyConnect 读取线路配置，逐线路尝试
   │
   ▼
 ▶ vdc::mod_twf_cluster 对端接入
   │
   ▼
android8::EasyConnect 记录可用线路
```

> **链路**：android8::TCAgent 上报网络 -> android8::EasyConnect 尝试线路 -> vdc::mod_twf_cluster 接入 -> 记录可用线路

#### 3.1.2 关键日志

| TAG | 关键字 | 含义 |
|---|---|---|
| `TCAgentSystem` | `net` / `eth0` / `eth1` | 网络接口与状态 |
| `VDIService-impl` | `line` / `connect` | 选路相关 |

#### 3.1.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 终端连不上 VDC | 网络配置错误（双网口选错出口） | 检查 `WiredService` 网口配置 |

#### 3.1.4 排障指南

1. 本端**有双网口**（这是 #45 双网切换的基础），选错出口是高频问题。
2. 在本端验端口：`ping` 之外还要验 TCP（可用 `EasyConnect` 内置诊断或 adb `nc`）。
3. 网络配置异常先看 `WiredService` 是否运行。

---

### 3.2 用户名认证（client-userauth）

#### 3.2.1 业务数据流

认证在 `AuthActivity` 内完成，native 层无参与。

```
android8::EasyConnect AuthActivity 采集凭据
   │
   ▼
android8::EasyConnect 请求 ▶ vdc::login_auth_servlet 认证接口（`login_auth.csp`）
   │
   ▼
 ▶ vdc::mod_twf_cluster 签发 twfid
   │
   ▼
android8::EasyConnect 保存 → 跳转 ConnectActivity（资源页）
```

> **链路**：android8::EasyConnect AuthActivity 采集 -> ▶ vdc::login_auth_servlet（`login_auth.csp`）认证 -> 签发 twfid -> ConnectActivity 资源页

#### 3.2.2 关键日志

| TAG | 关键字 | 含义 |
|---|---|---|
| `EasyConnect` | `AuthActivity` / `login` | 认证流程 |
| `VDIService-impl` | `auth` / `twfid` | 认证结果 |

#### 3.2.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 登录失败 | 终端时间偏差导致认证签名失败 | 校正终端时间（`TCAgentSystem` 可设时间） |
| （LightRAG 汇总） | 登录后无资源 | 用户未授权该终端 | VDC 侧绑定终端与用户 |

#### 3.2.4 排障指南

1. **本端时间偏差**很常见（无 NTP 环境时），会导致认证签名失败。
2. 瘦终端常与"终端绑定"策略联动，资源为空先查 VDC 侧的终端-用户绑定。

---

### 3.3 证书认证（client-certauth）

#### 3.3.1 业务数据流

瘦终端的证书通常在出厂镜像里预置或由 VDC 下发。

```
android8::EasyConnect 读取预置证书 / ▶ vdc::mod_twf 下发的证书
   │
   ▼
 ▶ vdc::mod_twf（`mod_twf.so`）校验证书链签发 twfid
```

> **链路**：android8::EasyConnect 读证书 -> ▶ vdc::mod_twf（`mod_twf.so`）校验签发

#### 3.3.2 关键日志

| TAG | 关键字 | 含义 |
|---|---|---|
| `EasyConnect` | `cert` | 证书读取 |

#### 3.3.3 历史案例

暂无 android8 证书认证专有案例。

#### 3.3.4 排障指南

1. 瘦终端证书一般随镜像预置，刷机/恢复出厂会丢，需重新下发。
2. 证书过期时整批终端同时失效，特征是**大面积**。

---

### 3.4 tcmgr 长连接（client-tcmgr）

#### 3.4.1 业务数据流

瘦终端有**两条**策略通道：`TCAgent` 的终端管理通道（VDC ↔ 终端），与 `EasyConnect` 的用户会话通道。

```
android8::TCAgent 与 ▶ vdc::tcmgrd 建终端管理长连接（TCCM，经 ▶ vdc::schannel:443）
   │
   ▼
 ▶ vdc::mod_twf 下发终端级策略（`/por/conf.csp`；切课/关机/外设/网络）
   │
   ▼
android8::TCAgent 执行（可能拉起/控制 EasyConnect）
   │
   ▼
（用户级策略）
android8::EasyConnect 与 ▶ vdc::tcmgrd 建用户会话长连接
   │
   ▼
 ▶ vdc::tcmgrd 下发用户级策略
```

> **链路**：android8::TCAgent 终端管理长连接 -> vdc 终端级策略；android8::EasyConnect 用户级长连接 -> vdc::tcmgrd

#### 3.4.2 关键日志

| TAG | 关键字 | 含义 |
|---|---|---|
| `TCAgentService` | `connect` / `heartbeat` | 终端管理通道（54 处） |
| `VDIService-impl` | `tcmgr` | 用户级策略 |

#### 3.4.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 终端显示离线但实际在用 | `TCAgent` 长连接断开（用户会话仍正常） | 重启 `TCAgent` 服务 |

#### 3.4.4 排障指南

1. **区分两条通道**：终端离线（`TCAgent` 断）≠ 用户掉线（`EasyConnect` 断）。这是瘦终端特有的判定。
2. 终端的切课、关机指令走 `TCAgent` 通道，收不到指令先查这条。

---

### 3.5 timequery 长连接（client-timequery）

#### 3.5.1 业务数据流

```
android8::EasyConnect 与 ▶ vdc::tcmgrd 建 timequery（校时/在线状态，`TimeqryWorker`）
```

> **链路**：android8::EasyConnect 建 timequery -> ▶ vdc::schannel `:443` -> ▶ vdc::tcmgrd（`TimeqryWorker`）校时/在线

#### 3.5.2 关键日志

| TAG | 关键字 | 含义 |
|---|---|---|
| `VDIService-impl` | `time` / `timequery` | 校时 |

#### 3.5.3 历史案例

暂无 android8 timequery 专有案例。

#### 3.5.4 排障指南

校时失败会影响证书认证，与 §3.2 的时间偏差问题同源。

---

### 3.6 资源请求（client-rclist）

#### 3.6.1 业务数据流

```
android8::EasyConnect 请求 rclist → ▶ vdc::rclist 返回 → android8::EasyConnect 解析 → ConnectActivity 渲染资源页
```

> **链路**：android8::EasyConnect 请求 rclist -> ▶ vdc::rclist（`rclist.c`）返回 -> 解析 -> ConnectActivity 渲染

#### 3.6.2 关键日志

| TAG | 关键字 | 含义 |
|---|---|---|
| `EasyConnect` | `rclist` / `resource` | 资源列表 |
| `VDIService-impl` | `rclist` | 服务层请求 |

#### 3.6.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| 27014 | 获取独享桌面配置失败 | `vdid` 结构体过大导致内存不足 | 修复并重启 `vdid` |

#### 3.6.4 排障指南

1. 资源为空先区分：认证成功与否、是否绑定终端、是否命中策略过滤。
2. 瘦终端常受"资源分组+终端绑定"双重限制。

---

### 3.7 资源配置请求（client-rcvisitor）

#### 3.7.1 业务数据流

```
android8::EasyConnect 请求 conf.csp?rcid → ▶ vdc::conf_data_servlet 返回配置 → 决定加载哪个 .so
```

> **链路**：android8::EasyConnect 请求 conf.csp -> ▶ vdc::conf_data_servlet（`conf_data_servlet.c`）返回 -> 决定 native 库

#### 3.7.2 关键日志

| TAG | 关键字 | 含义 |
|---|---|---|
| `EasyConnect` | `conf` / `rcid` | 配置请求 |

#### 3.7.3 历史案例

参考 §3.6。

#### 3.7.4 排障指南

配置成功后由 §3.8 决定加载哪个 native 库，卡住要分开查。

---

### 3.8 会话分发（JNI 加载不同 native 库）

#### 3.8.1 业务数据流

android8 的"会话分发"不是 `fork/exec`，而是 **JNI 加载不同 `.so`** 并调用其 `atgs_session_*` / `aec_*` 入口。

```
android8::EasyConnect 点击资源，拿到配置
   │
   ├─ 虚拟桌面 → 加载 libspice  → atgs_session_connect → spice_session_init  → §3.10
   ├─ sbc1     → 加载 libngs    → RDP 通道栈                                  → §3.9
   ├─ sbc2     → （无此分支：protocol_version=2 的资源已在列表阶段被丢弃）        → §3.25
   └─ 3D       → 加载 libsgax                                                 → §3.19
   │
   ▼
android8::EasyConnect 进程内持有会话（**无独立会话进程**）
```

**关键锚点**（样板日志实测）[READ]：
- `TGS_CONN: tgs connect start {atgs_session_connect` —— 会话连接开始
- `TGS_CONN: session connect vmid:7175885343023 vm_id:7175885343023 {atgs_session_connect` —— **拿到目标虚拟机 ID**，这是确认"连的是哪台虚拟机"的直接证据
- `TGS_CONN: register methods success. {aec_native_methods_register:1323}` —— JNI 方法注册

> **链路**：android8::EasyConnect 拿配置 -> JNI 加载 libspice/libngs -> atgs_session_connect -> 进程内持有会话

#### 3.8.2 关键日志

| TAG | 关键字 | 含义 |
|---|---|---|
| `TGS_CONN` | `tgs connect start` | 会话连接开始 |
| `TGS_CONN` | `session connect vmid:<id>` | **目标虚拟机 ID** |
| `TGS_CONN` | `register methods success` | JNI 注册 |

#### 3.8.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 点资源无反应 | APK 进程异常/被系统杀 | 查 logcat 是否有 ANR/`Force finishing` |

#### 3.8.4 排障指南

1. **没有独立会话进程**——"会话崩了"要看整个 `EasyConnect` 进程是否还在（`ps | grep easyconnect`）。
2. `session connect vmid:` 是**最有价值的日志行**：能直接确认客户端连的是哪台虚拟机，与用户报的机器是否一致。
3. 有 ANR 时 logcat 会有 `ANR in com.sangfor.easyconnect`，这是本端"卡死"的典型表现。

---

### 3.9 sbc1 远程应用（#8–#14，`libngs`）

#### 3.9.1 业务数据流

```
android8::EasyConnect 加载 libngs（sbc1 的 RDP 栈；**注意 logcat 里对应的 TAG 是 `TGS`，不是 `NGS`**——`TGS` 是 `jni/spice/src/gtk/tgs-logger.c:382` 里写死的字面量，`NGS_` 只是日志级别宏前缀 `NGS_LOG_ERROR`，不是 TAG）
   │
   ▼
libngs 建 RDP 通道（rdpclip/rdpsnd/rdpdr）
   │
   ▼
 ▶ sbc1应用服务端::SRAPWorker 接受会话
```

> **链路**：android8::EasyConnect 加载 libngs -> 建 RDP 通道 -> sbc1应用服务端::SRAPWorker

#### 3.9.2 关键日志

| TAG | 关键字 | 含义 |
|---|---|---|
| `NgsSdk` / `libngs` | `rdp` / `connect` | sbc1 通道 [待确认 TAG 名] |

#### 3.9.3 历史案例

暂无 sbc1 专有历史案例。

#### 3.9.4 排障指南

1. android8 的 sbc1 走 `libngs`（`jni/cross-platform/ngs/`），与 `TGS`（spice）是两套栈，日志 TAG 也不同。
2. 判别：日志同时出现 `TGS` 与 `ngs` 说明该会话既有桌面又有远程应用。

---

### 3.10 虚拟桌面通道连接（vdesk-connect，`libspice` / `TGS`）

#### 3.10.1 业务数据流

**这是 android8 的主链路**，全部日志以 `TGS` 为 TAG。

```
android8::EasyConnect 加载 libspice
   │
   ▼
TGS_CONN: tgs connect start {atgs_session_connect}
   │
   ▼
libspice spice_session_init → spice_channel_constructed（每通道一次）
   │
   ▼
libspice spice_tcp_connect 到 ▶ qemu::spice-server
   │
   ▼
libspice spice_channel_connect → 各子通道（main/display/inputs/playback/record/usbredir）
   │
   ▼
 ▶ 虚拟机服务端::RVLAgent 就绪
```

**通道数量可判定**：`spice_channel_constructed` 在样板中出现 **21 次**，对应建立的通道数（含 main/display/cursor/inputs/playback/record/usbredir/port 等）[READ]。通道明显偏少说明某类子通道没建起来。

> **链路**：android8::EasyConnect 加载 libspice -> atgs_session_connect -> spice_session_init -> spice_tcp_connect -> qemu::spice-server -> spice_channel_connect 各子通道 -> 虚拟机服务端::RVLAgent

#### 3.10.2 关键日志

| TAG | 关键字 | 含义 |
|---|---|---|
| `TGS` | `spice_session_init` | 会话初始化 |
| `TGS` | `spice_channel_constructed`（21 处） | **子通道构造，数量=通道数** |
| `TGS` | `spice_tcp_connect`（6 处） | TCP 建连到服务端 |
| `TGS` | `spice_channel_connect` | 通道连接 |
| `TGS` | `spice_channel_set_enc_capability` | 加密能力协商（6 处） |
| `TGS_CONN` | `session connect vmid:<id>` | 目标虚拟机 |

#### 3.10.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 瘦终端黑屏 | 屏序/显示通道异常 | 查 `spice_channel_constructed` 是否有 display |
| （LightRAG 汇总） | 会话连不上 | `spice_tcp_connect` 失败 | 验终端到虚拟机/宿主网络 |

#### 3.10.4 排障指南

1. **`spice_tcp_connect` 失败 = 网络层不通**；成功但 `spice_channel_connect` 失败 = 协议/配置问题。两者处置不同。
2. `spice_channel_constructed` 数量异常偏少 → 某类通道未建，对应功能必然缺失。
3. `spice_channel_set_enc_capability` 决定加密算法协商，失败会导致后续通道全部失败。

---

### 3.11 虚拟桌面 input / 显示

#### 3.11.1 业务数据流

瘦终端输入主要来自**触摸屏**（见 §3.24）与可选键鼠。

```
android8::EasyConnect（sangforhal） 采集触摸/键鼠事件
   │
   ▼
libspice spice_channel（inputs） 转 SPICE 报文
   │
   ▼
 ▶ qemu::spice-server → ▶ 虚拟机服务端::guest 输入驱动
```

> **链路**：android8（sangforhal）采集输入 -> libspice inputs 通道 -> qemu::spice-server -> 虚拟机服务端::guest 驱动

#### 3.11.2 关键日志

| TAG | 关键字 | 含义 |
|---|---|---|
| `TGS` | `spice_check_keyboard_or_mouse`（6 处） | 键鼠检测 |
| `TGS` | `spice_is_local_hid_device`（4 处） | 本地 HID 判定 |
| `TGS` | `display` / `draw` | 显示通道 |

> **`spice_is_local_hid_device` 是个重要判据**：它决定某个输入设备算"本地设备"（不重定向）还是"远端设备"，与 §3.24 的外设映射直接相关。

#### 3.11.3 历史案例

暂无 android8 输入/显示专有案例。

#### 3.11.4 排障指南

1. 瘦终端输入无响应先确认 `sangforhal` 是否正常加载（HAL 层挂了则所有输入失效）。
2. `spice_is_local_hid_device` 判定错误会导致设备被"吞掉"——即插了但虚拟机看不到。

---

### 3.12 虚拟桌面其余通道（#18–#20、#22–#23：水印 / 音频 / 重连 / 分辨率）

> 这些通道在 android8 上共用同一个 `libspice`（TAG `TGS`）栈，差别只在子通道，所以合并一节写。
>
> **#21 剪贴板映射不在本端支持面**——按 62 项索引，`#21` 的支持端只有 **windows / mac / linux**。移动端没有"桌面剪贴板与终端剪贴板互同步"这一业务，本节不再覆盖。

#### 3.12.1 业务数据流

这些通道共用 `TGS` 栈，差异在子通道：

```
（音频）libspice spice_alsa_select_device（14 处）选择 ALSA 设备 → playback/record 通道
（USB）libspice spice_usb_device_manager_*（hotplug/add_dev/get_product） → usbredir 通道
（其余）display / clipboard / inputs 子通道
```

> **链路**：libspice 各子通道 <-> qemu::spice-server <-> 虚拟机服务端对应 guest 组件

#### 3.12.2 关键日志

| TAG | 关键字 | 含义 |
|---|---|---|
| `TGS` | `spice_alsa_select_device`（14 处） | **音频设备选择**（无声问题必看） |
| `TGS` | `spice_usb_device_manager_add_dev` / `hotplug_idle_cb`（各 7 处） | **USB 设备热插拔** |
| `TGS` | `spice_usb_device_get_product`（4 处） | USB 设备识别 |
| `TGS` | `watermark` / `clipboard` | 水印 / 剪贴板 |

#### 3.12.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 瘦终端无声 | `spice_alsa_select_device` 选错设备 | 终端音频输出设置 |
| （LightRAG 汇总） | USB 不识别 | `spice_usb_device_manager_add_dev` 未出现 = 终端没枚举到设备 | 查 HAL 层 USB 权限 |

#### 3.12.4 排障指南

1. **无声先看 `spice_alsa_select_device`**——14 处里选中的设备是否与终端实际输出一致。
2. USB 问题看 `spice_usb_device_manager_add_dev` 是否出现；没出现说明 HAL 层就没枚举到，与策略无关。
3. 重连与分辨率类问题看 `spice_channel_connect` 与 `main_channel` 的重建时序，协议侧由 spice-gtk 统一处理。

---

### 3.19 SGAX（#24，`libsgax`）——**#25 SGAX2 不在本端支持面**

#### 3.19.1 业务数据流

android8 有**移动版 SGAX**（`jni/sgax/`，`LOCAL_MODULE := libsgax`）[READ]。

```
 ▶ 虚拟机服务端::VDGAX 截获图形调用
   │
   ▼
 ▶ qemu::host-renderer（需 need_3d_fastpath）
   │
   ▼
 ▶ qemu::spice-server 编码
   │
   ▼
android8::EasyConnect 加载 libsgax 解码渲染
```

> **链路**：虚拟机服务端::VDGAX -> qemu::host-renderer -> qemu::spice-server -> android8 libsgax 渲染

#### 3.19.2 关键日志

| TAG | 关键字 | 含义 |
|---|---|---|
| `sgax` / `TGS` | `sgax` / `3d` | 3D 通道 |

#### 3.19.3 历史案例

暂无 android8 SGAX 专有历史案例；宿主侧 `need_3d_fastpath` 缺失会导致 `host-renderer` 未拉起。

#### 3.19.4 排障指南

1. android8 有**独立的 `libsgax`**，3D 能力由这个库单独承担，与 `TGS`（spice）是两套栈。
2. 3D 不通先查宿主 `need_3d_fastpath`，再查 `libsgax` 是否加载成功。

---

### 3.20 虚拟打印（#26）——**本端不在支持面**

#### 3.20.1 业务数据流

**按 62 项索引 #26，虚拟桌面虚拟打印仅 windows/linux 支持，android8 不在支持面**，本节不描述打印业务流。

需要特别澄清的一点：android8 走 spice 会话时**确实会注册 printer 通道的监听器**，日志里能看到安装过程，但这只是 `libspice` DVC 组件的**固定注册动作**，**不代表本端具备虚拟打印业务能力**——`NetworkPrinterProxyEnable` 默认 `0`，且没有对应终端侧打印出口。排障时**不要**把下面这几行当成"打印功能正常"：

```
I TGS_RDPDR : "rdpdr listener init success." {rdpdr_listener_init_callback:465}
I rvlprinter: [aspice_printer.c:313:nvc_printer_listener_new]:begin new register printer listener.
I TGS_DVC  : "listener(name:RVL_DYNC_PRINTER) register [Success]. (num:6)" {ngs_dvc_register_listener:1545}
I TgsConn  : <SpiceConf ... NetworkPrinterProxyEnable="0" ... />
```

> **链路**：无（#26 本端不支持；上表日志仅为 DVC 组件注册记录，非打印业务链路）

#### 3.20.2 关键日志

| TAG | 关键字 | 含义 |
|---|---|---|
| `rvlprinter` | `nvc_printer_listener_new` | 监听器注册（**不代表业务可用**） |
| `TGS_DVC` | `RVL_DYNC_PRINTER` | 打印 DVC 通道注册 |

#### 3.20.3 历史案例

暂无 android8 打印专有案例。

#### 3.20.4 排障指南

用户反馈"android8 上打印机不可用"属于**预期行为**，不是故障；需要打印请改用 windows/linux 客户端，或通过虚拟机内直接连接网络打印机。

---

### 3.21 视频重定向（MMR，#27，**本端支持**）

#### 3.21.1 业务数据流

**本端 MMR 是客户端侧高速解码**：媒体流重定向到终端本地解码播放，不经服务端解码渲染。

```
 ▶ 虚拟机服务端 侧 MMR 过滤器截获媒体流
   │
   ▼
 ▶ qemu::spice-server 媒体数据通道
   │
   ▼
android8::EasyConnect 本地硬解播放（不经服务端解码渲染）
```

> **链路**：虚拟机服务端 MMR 过滤器 -> qemu::spice-server 媒体通道 -> android8 本地硬解

#### 3.21.2 关键日志

| TAG | 关键字 | 含义 |
|---|---|---|
| `MMR` / `TGS` | `mmr` / `video` | 视频重定向 [待确认 TAG] |

#### 3.21.3 历史案例

暂无 android8 MMR 专有案例。

#### 3.21.4 排障指南

1. **MMR 生效时终端侧直接硬解**，所以"同一台虚拟机在别处播视频卡、本端流畅"是 MMR 生效的正常现象。
2. MMR 卡顿先看是否走了重定向（本地解码）还是退回服务端解码。

---

### 3.22 极域广播（#29，`libredu`，**本端支持**）

#### 3.22.1 业务数据流

极域广播走 **Redu 通道**，实现在 `jni/redu/`（`LOCAL_MODULE := libredu`）[READ]。

```
 ▶ vdc::tcmgrd / 教师端 发起广播
   │
   ▼
 ▶ 广播服务端 推流
   │
   ▼
android8::EasyConnect 加载 libredu 接收广播画面
   │
   ▼
android8 全屏展示广播
```

> **链路**：教师端发起 -> 广播服务端推流 -> android8 libredu 接收 -> 全屏展示

#### 3.22.2 关键日志

| TAG | 关键字 | 含义 |
|---|---|---|
| `redu` | `redu` / `broadcast` | 广播通道 [待确认 TAG] |

#### 3.22.3 历史案例

暂无 android8 广播专有案例。

#### 3.22.4 排障指南

1. 极域广播由本端 `libredu` 承担。
2. 收不到广播先确认 `libredu` 已加载、且终端在广播组内。

---

### 3.23 课表切换（#30，**本端支持**）

#### 3.23.1 业务数据流

瘦终端（android8 / android4 / arm 架构 debian）是课表切换的**主要执行端**。链路的核心是 `TCAgent` 收到指令后注销重登。

课表分**两种**，由 VDC 控制台「行业应用 → 课表管理」（`svpn/coursemgt/svpnCoursetable.php`）配置，落在 `educoursetable` / `educoursetable_plan` / `educoursetable_course` 三张表，**`ctype=1` 是自由课表、`ctype=0` 是计划课表**。保存后 PHP `touch` 课表文件，`edu_coursed` 重新加载。

**（一）自由课表：教师手动切换**

```
教师机 ▶ vdc::CourseManager 点"切换课程"
  → POST ▶ vdc::mod_twf `/por/update_session.csp?action=changeRc`（edu_chagrc_service）
        → edu_pre_check_action 校验 devrole 必须是 TEACHER_DEVROLE
             不是 → 0xB0「机器类型错误，需要使用教师机登录」
        → check_cluster_real_server()：集群且本机非 Director → 转交 ▶ vdc::clusterd 由 RealServer 执行
        → edu_course_notify_wakeup(FREE_BEG) → AF_UNIX datagram /etc/runtime/edu_coursed/edu_domain
  → ▶ vdc::edu_coursed 收 EDU_WAKER_MSG_FREE_BEG → 取本节课 rcId
        → ▶ vdc::tcmgrutil setting -o -r <rcid> -c chgrc -k <hardsn>
              （TCMG_SETTING_OPT_CHGRC；每批 MAX_TC_COUNT_PER_CMD=10 台；跳过教师机）
        → ▶ vdc::tcmgrd TCCM 下行（TCMG_SPECIFIC_CMD）
  → android8::TCAgentService 接收切课命令（终端管理通道）
  → android8::TCAgent 通知 android8::EasyConnect 注销登录
  → android8::EasyConnect 重新登录 → 自动打开课程对应资源
```

**（二）计划课表：到点自动切换**

```
▶ vdc::edu_coursed 进程启动
  → edu_plan_course_queue_init / update（rdb_get_coursetable_time）
        → 建"秒级时间轮队列"，每个课时一个触发点
  → 到点 → EDU_WAKER_MSG_PLAN_CHR → 走与自由课表相同的下发链
  → EDU_PRE_CHGRC_TIME = 60 秒：提前 1 分钟先下发一次预通知
  → android8::TCAgentService 收命令 → android8::EasyConnect 注销 → 重登 → 打开新课程资源
```

**关键点**：切课指令走的是 **`TCAgent` 的终端管理通道**（不是用户会话通道），依据硬件序列号定位终端。

> **链路**：▶ vdc::edu_coursed（自由课表=教师 `changeRc`；计划课表=时间轮队列到点）→ ▶ vdc::tcmgrutil `-c chgrc -r <rcid> -k <hardsn>`（每批 10 台，跳过教师机）→ ▶ vdc::tcmgrd TCCM 下行 → android8::TCAgentService 接收 → android8::EasyConnect 注销重登 -> 自动打开课程资源

#### 3.23.2 关键日志

| TAG | 关键字 | 含义 |
|---|---|---|
| `TCAgentService` | `course` / `switch` | 切课指令接收 |
| `EasyConnect` | `logout` / `login` | 注销重登 |
| `TCAgentService` | `hardsn` | 终端标识（指令定位依据） |

**VDC 侧（`edu_conf_resource.c`、`edu_coursed.cpp`、`tcmgrutil/setting.c`）[READ]**：

| 位置 | 关键字 | 含义 |
|---|---|---|
| `edu_chagrc_service, twfid: %s, rcid: %s` | `edu_chagrc_service` | 收到切课请求的入口行 |
| `the query is from client` / `the query is from clusterd` | 同上 | 区分请求来源 |
| `edu changerc from client sn:%s ct_id:%d rcid: %d, grp_id: %d` | 同上 | 切课请求内容（sn/课表id/资源id/终端组） |
| `edu_pre_check_action fail, ret: %d` | 同上 | 前置校验失败，`ret` 即错误码 |
| `edu_pre_check_action` | 返回 `0xB0` / `0xA5` | 不是教师机 / 不具备教师权限 |
| `check_cluster_real_server` | — | 集群且非 Director → 转 `clusterd`，本机不执行 |
| `edu_course_notify_wakeup` | AF_UNIX 发送 | 投递到 `/etc/runtime/edu_coursed/edu_domain` |
| `tcmgrutil` | `setting -o -r <rcid> -c chgrc` | **必须带 `-r`**，缺 `-r` 被参数校验挡回 |

#### 3.23.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 切课不生效 | `TCAgent` 通道断开，指令未送达 | 重启 `TCAgent` 服务 |
| （LightRAG 汇总） | 切课部分终端不生效 | 终端 `hardsn` 与 VDC 记录不一致 | 重新注册终端 |

#### 3.23.4 排障指南

1. **切课不生效先查 `TCAgent` 通道**，不是查用户会话（这是瘦终端特有的判定）。
2. 部分终端不生效 = `hardsn` 不匹配，查 VDC 的终端注册记录；**教师机被跳过是正常的**。
3. 切课会**注销重登**，用户会看到会话中断，这是设计行为。
4. **先分清是"命令没发出来"还是"发出来没执行"**：VDC 侧看 `edu_coursed` 与 `tcmgrutil` 有没有下发记录；终端侧看 `TCAgentService` 有没有收到。**两端都空 = 课表本身没配好**。
5. **集群部署只有在 RealServer 上才有下发记录**：`check_cluster_real_server()` 为真时 `changeRc` 转交 `clusterd`，**在 Director 上查不到日志属正常**。
6. **计划课表改动后必须 `touch /etc/sinfor/ssl/coursetable.conf`**：`edu_coursed` 靠这个文件变化重载课表，只改库不算数。
7. **计划课表提前 60 秒预通知**（`EDU_PRE_CHGRC_TIME`），看到两次下发不是重复执行。
8. **错误码按段看**：`0xA0` 段是提交校验（`0xA3` 超 10 台上限、`0xA4` 服务错误、`0xA5` 无教师权限），`0xB0` 段是类型/课表（`0xB0` 非教师机、`0xB1` 未关联课表、`0xB2` 未开课表功能、`0xB3` 课表类型不符、`0xB4` 学期未开始）。

---

### 3.24 USB 映射（#31）、高拍仪（#32）、触摸屏（#34）——**#33 不在本端支持面**

#### 3.24.1 业务数据流

瘦终端的**触摸屏是主交互方式**，且 USB 走 spice-gtk 的 usb device manager。

```
android8::EasyConnect（sangforhal）枚举 USB 设备
   │
   ▼
libspice spice_usb_device_manager_add_dev / hotplug_idle_cb
   │
   ▼
libspice spice_is_local_hid_device 判定是否本地设备
   │
   ▼
usbredir 通道 → ▶ 虚拟机服务端::guest USB 驱动
```

> **链路**：android8（sangforhal）枚举 -> libspice usb_device_manager -> is_local_hid_device 判定 -> usbredir 通道 -> 虚拟机服务端::guest USB 驱动

#### 3.24.2 关键日志

| TAG | 关键字 | 含义 |
|---|---|---|
| `TGS` | `spice_usb_device_manager_add_dev`（7 处） | 设备添加 |
| `TGS` | `spice_usb_device_manager_hotplug_idle_cb`（7 处） | 热插拔 |
| `TGS` | `spice_usb_device_get_product`（4 处） | 设备识别 |
| `TGS` | `spice_is_local_hid_device`（4 处） | **本地/远端判定** |

#### 3.24.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 触摸屏点击偏移 | 多点触控坐标换算与分辨率不匹配 | 校正分辨率（§3.16） |

#### 3.24.4 排障指南

1. **`spice_is_local_hid_device` 是瘦终端外设问题的核心判据**：判定为"本地设备"就不会重定向。
2. 触摸屏是主交互，点击偏移多为坐标换算问题，与分辨率强相关。
3. USB 设备枚举不到 = HAL 层问题，与策略无关。

---

### 3.25 sbc2 远程应用（#36–#44）——**本端不支持**

#### 3.25.1 业务数据流

**本端不加载 SDX 栈，也不会出现 `sbc2应用服务端::sdxhost` 的连接。** 这不是故障，是设计如此：

```
android8::EasyConnect 请求资源列表
   │
   ▼
▶ vdc::udm_get_rclist 回全量资源（含 protocol_version = 2 的 SBC2.0 资源）
   │
   ▼
android8::ResourceManager.filterRc 逐条过滤
        if (protocol_version == "2") → 丢弃        ← ResourceManager.java:1188-1195
   │
   ▼
android8::EasyConnect 只看到两类可点资源
        ├─ 虚拟桌面        → libspice        （§3.10）
        ├─ sbc1 远程应用   → libngs / RDP    （§3.9）
        └─ （3D 应用）     → libsgax         （§3.19）
```

> **链路**：▶ vdc::udm_get_rclist 返回全量资源 -> android8::ResourceManager.filterRc 按 `protocol_version == 2` 丢弃 SBC2.0 资源 -> android8::EasyConnect 仅展示虚拟桌面 / sbc1(RDP) / 3D 应用

#### 3.25.2 关键日志

**本端没有 sbc2 专有日志**——SDX 栈根本不会被加载，因此 logcat 中不会出现 `SDX`/`sdxhost`/`SBCSession` 相关 TAG。

| 现象 | 判据 |
|---|---|
| 资源列表里看不到某应用 | 该应用是 **SBC2.0（`protocol_version=2`）**，被 `filterRc` 过滤，属预期 |
| 用户报"这个应用在 android8 上找不到" | 在 VDC 把该应用改发为 **sbc1（RDP）** 或改由虚拟桌面承载 |

#### 3.25.3 历史案例

| 案例 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 同一用户在 PC 端能看到某远程应用，android8 上看不到，且无任何报错 | 该应用在 VDC 上发布为 **SBC2.0 资源**（`protocol_version=2`），android8 的 `filterRc` 将其丢弃；**过滤是静默的，不提示** | 在 VDC 把该应用的发布协议改为 **sbc1（RDP）**；或改用虚拟桌面承载该应用 |
| （LightRAG 汇总） | 误判为"网络/认证问题"，反复排查登录 | 资源列表本身已到、认证也成功，只是**列表被本端过滤** | 先确认资源类型再查链路：sbc2 资源在 android8 上**必然不可见** |

#### 3.25.4 排障指南

1. **先判类型，再查链路**：资源在 android8 上看不到时，**第一件事是确认它在 VDC 上发布成了哪种协议**。`protocol_version=2` 即 SBC2.0，本端必然过滤掉。
2. **过滤是静默的**：`filterRc` 只是 `continue` 跳过，**不写日志、不弹提示**，所以"看不到"没有任何线索可查——不要在这一步找报错。
3. **本端能力边界**：**android8 只支持虚拟桌面、sbc1（RDP）远程应用、3D 应用三类资源**；sbc2（SDX）不在其中。
4. **不要照搬 PC 端排障路径**：windows/mac/linux 的 sbc2 日志（`SBCSession_<id>.log`、`sdx_<user>.log`）在 android8 上**根本不会产生**，找不到属正常。
5. **区分 sbc1 与 sbc2 的协议**：sbc1 走 **RDP**（本端 `libngs`），sbc2 走 **SDX**。两者日志体系、TAG、排查方法都不同，**不要在 android8 上找 SDX 的痕迹**。
6. **例外路径**：若 VDC 侧把同一个应用同时发布为 sbc1 与 sbc2 两个资源，android8 只会看到 sbc1 那条，这属于**正确行为**，可用于快速验证结论。

### 3.26 浏览器联动 / aTrust 联动 ——**本端不在支持面**

#### 3.26.1 业务数据流

瘦终端一般无浏览器联动需求（浏览器在虚拟机内），`SangforWebView` 提供内置浏览器。

```
android8::SangforWebView 内网页触发 → android8::EasyConnect 处理
```

aTrust 联动在瘦终端上较少使用。

> **链路**：android8::SangforWebView -> android8::EasyConnect 处理

#### 3.26.2 关键日志

| TAG | 关键字 | 含义 |
|---|---|---|
| `EasyConnect` | `webview` / `atrust` | 联动入口 |

#### 3.26.3 历史案例

暂无 android8 联动专有案例。

#### 3.26.4 排障指南

瘦终端的这类联动场景较少，先确认是否真的配置了该功能。

---

### 3.27 双网切换（#45，**本端支持**）

#### 3.27.1 业务数据流

本端**有双网口**（内网/外网），双网切换由 `WiredService` 与 `NetDetector` 承担。

```
android8::WiredService 管理 eth0 / eth1
   │
   ▼
android8::TCAgent 读取网络状态并上报 ▶ vdc::tcmgrd
   │
   ▼
 ▶ vdc::mod_twf 下发网络策略（经 `/por/conf.csp`，哪张网卡走哪个网）
   │
   ▼
android8::WiredService 应用路由规则
   │
   ▼
android8::EasyConnect 按新网络重建连接
```

> **链路**：android8::WiredService eth0/eth1 -> android8::TCAgent 上报 -> vdc 下发策略 -> WiredService 应用路由 -> EasyConnect 重建连接

#### 3.27.2 关键日志

| TAG | 关键字 | 含义 |
|---|---|---|
| `TCAgentSystem` | `eth0` / `eth1` / `route` | 双网口与路由 |
| `WiredService` | `wired` / `dhcp` | 有线网络服务 |

#### 3.27.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 双网切换后连不上 | 路由规则未刷新 | 重启 `WiredService` |

#### 3.27.4 排障指南

1. **双网切换由本端整机镜像承担**，判据见 §3.27。
2. 切换后连不上先查路由表，再查 `WiredService` 是否重启。

---

### 3.28 客户机认证（#48，**本端支持**）

#### 3.28.1 业务数据流

客户机认证是**瘦终端侧的身份核验**（确认终端本身合法），与用户认证不同。

```
android8::TCAgent 采集终端身份（hardsn / 证书 / 硬件指纹）
   │
   ▼
 ▶ vdc::auth_client_servlet（`por/login_client.csp`）校验终端合法性
   │
   ├─ 通过 → 允许后续登录
   └─ 拒绝 → 阻断
```

> **链路**：android8::TCAgent 采集终端身份 -> vdc 校验 -> 允许/阻断

#### 3.28.2 关键日志

| TAG | 关键字 | 含义 |
|---|---|---|
| `TCAgentSystem` | `hardsn` / `cert` | 终端身份 |

#### 3.28.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 换机后登录被拒 | 新终端未注册 | VDC 侧注册终端 |

#### 3.28.4 排障指南

1. 客户机认证由本端 `GuestAuth` 路径承担。
2. 换硬件（主板/网卡）会改变硬件指纹，导致被拒。

---

### 3.29 客户端升级 / 主题（#52、#58）——本端所承担的部分

#### 3.29.1 业务数据流

**本端只承担客户端自身的升级（#52）与主题（#58）**。**#50 UPM / #51 SSO / #53 同步 IP / #54 agent 升级的主体在客户机内**，本端唯一的接触点是 SSO 的凭据上送。

```
（升级 #52 —— 只换终端上的 APK）
android8::SangforUpdater 检查版本 → 下载 → 静默安装 → 重启客户端

（主题 #58）
android8::EasyConnect 取 PcTheme → 比对 md5 → 下载替换

（SSO #51 —— 本端只做上送）
android8::EasyConnect 于会话建立时上送凭据 → ▶ 之后的事在客户机内，本端不可观测
```

> **链路**：升级：android8::SangforUpdater 检查并安装 -> 重启客户端；SSO：android8::EasyConnect 上送凭据 -> 客户机内注入

#### 3.29.2 关键日志

| TAG | 关键字 | 含义 |
|---|---|---|
| `SangforUpdater` | `update` / `download` | 客户端升级 |
| `EasyConnect` | `theme` / `md5` | 主题 |
| `EasyConnect` | `sso` / `credential` | 凭据是否被上送 |

#### 3.29.3 历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| （LightRAG 汇总） | 瘦终端升级失败 | 镜像空间不足 | 清理后再升级，或整包刷新 |

#### 3.29.4 排障指南

1. 瘦终端升级常受**镜像空间**限制，先看剩余空间再查下载。
2. **UPM 的挂载与还原、SSO 的最终结果、同步 IP、客户机内的 agent 版本** 这四件事**不要在本端日志里找答案**——本端能证明的只有"凭据上送了"和"APK 换了"。
3. 主题不生效先确认客户端是否已重启。

---


### 3.30 android8 不支持 / 不涉及的业务

> 口径：以 `vdi-kbs-business-flows.md` §0「62 项业务索引」的**支持端**列为准（2026-10 更新后）。**`➖` = 本端不支持；`—` = 该项属虚拟机侧/VDC 侧业务，不属于任何终端。**

| # | 业务 | 判定 | 依据 / 说明 |
|---|---|---|---|
| 21 | 剪贴板映射 | ➖ | 索引 #21 仅 **windows/mac/linux**；本端无桌面↔终端剪贴板互同步业务 |
| 25 | SGAX2（3D 二代） | ➖ | 索引 #25 仅 **windows/debian**。**#24 SGAX 本端支持**，两者务必分开 |
| 26 | 虚拟打印 | ➖ | 索引 #26 仅 **windows/linux**；本端只在 spice 会话里注册 `rvlprinter` DVC 监听器，无打印业务出口（§3.20） |
| 28 | H5MMR 网页视频重定向 | ➖ | 索引 #28 不含 android8 |
| 33 | 手写屏（DisplayLink） | ➖ | 索引 #33 仅 **debian**；本端作为普通 USB 设备走 #31 |
| 35 | 磁盘映射 | ➖ | 索引 #35 仅 **windows** |
| 36–44 | sbc2 远程应用 | ➖ | 索引 #36–44 仅 **windows/mac/linux**；`filterRc` 按 `protocol_version=2` 静默过滤（`ResourceManager.java:1188`） |
| 46–47 | 浏览器联动 / aTrust 联动 | ➖ | 索引 #46/#47 仅 **PC 三端**；本端无浏览器，联动由 TCAgent 中心化承担 |
| 50 | 虚拟桌面 UPM | — | 索引列为**虚拟机侧业务**，主体在客户机内 |
| 53 | 虚拟机同步 IP | — | 虚拟机侧业务 |
| 54 | agent 升级 | — | 虚拟机侧业务 |
| 59–62 | VDC 自身业务 ×4 | — | 与终端无关 |

> **本端"支持但容易被误判为不支持"的两项**：
> - **#24 SGAX**：索引 #24 含 android8，代码里 `libsgax` 可用。**只有 #25 SGAX2 不支持。**
> - **#51 单点登录**：索引 #51 支持全部 8 端，本端承担**终端侧凭据回调**，不是"无此能力"。
>
> 补充：android8 **支持** #27 MMR、#29 极域广播、#30 课表、#45 双网切换、#48 客户机认证、#51 单点登录，均已在 §3.21–§3.29 详述。

---

## 四、本端专有坑

> 全部按 android8 自身的日志与代码给出判断，不依赖任何其它端的实现。

| 坑 | 说明 | 章节 |
|---|---|---|
| 无会话进程 | 会话在 APK 进程内，崩了全断，表现为 ANR | §3.8 |
| 双通道 | `TCAgent` 终端通道 ≠ `EasyConnect` 用户通道，离线判定要看前者 | §3.4 |
| 日志在 logcat | 无独立日志文件，靠 TAG 过滤，行尾带 `{函数:行号}` | 全篇 |
| `TGS` 三件套 | `TGS`/`TgsConn`/`TGS_CONN` 分别对应主体/连接管理/连接状态 | §3.10 |
| `spice_is_local_hid_device` | 判定"本地设备"则不重定向，外设问题的核心判据 | §3.24 |
| 双网口 | 选错出口是高频网络问题 | §3.1/§3.27 |
| 终端绑定 | 资源为空常因终端未绑定用户 | §3.6 |
| 时间偏差 | 无 NTP 时认证失败 | §3.2 |

---

## 五、待确认项

| # | 事项 | 现状 | 需要什么 |
|---|---|---|---|
| 1 | MMR、广播、redu 的具体 TAG 名 | 样板 logcat 中**未出现**这几个 TAG（`SBCSession`/`MMR`/`redu` 计数均为 0），说明该样例未走这些业务 | 需另取走过 redu/MMR 的 logcat 才能确认 |
| — | ~~sbc2 的 TAG 名~~ | **不存在**：本端不支持 sbc2（`filterRc` 按 `protocol_version=2` 过滤），**永远不会有 SDX/SBCSession 日志** | 已解决 |
| 2 | `WiredService` 是 APK 还是 Service | 仅知为网络配置组件 | 查 AndroidManifest |
| 3 | `TCAgent` 与 `EasyConnect` 的具体 AIDL 方法名 | 仅知通过 AIDL 交互 | 读 AIDL 定义 |
| 4 | 本端是否支持 SSO 凭据采集 | 判断为不支持（无采集环境） | 策略文档确认 |