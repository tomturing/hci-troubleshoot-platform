# §3.13B / §3.28（索引 #48） client-guestauth — Android8 瘦终端（`android8`）端知识

## 一、本端实现流程

本端按 `client-guestauth` 的公共阶段执行；端差异见总览 §二。

**本端调用链**：

```
android8::TCAgent 采集终端身份 -> vdc 校验 -> 允许/阻断
```

**报文流向与关键步骤**：

- 终端认证是瘦终端侧的身份核验（确认终端本身合法），与用户认证不同。
- android8::TCAgent 采集终端身份（hardsn / 证书 / 硬件指纹）
- ▶ vdc::auth_client_servlet（`por/login_client.csp`）校验终端合法性
- ├─ 通过 → 允许后续登录


## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| - | - | - | 见析构要点 |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| - | - | - |

### 真实日志行与检索关键字

| 日志文件 | 关键字 | 含义 / 注意 |
|---|---|---|
| `TCAgentSystem` | `hardsn` / `cert` | 终端身份 |

### 代码命中的关键日志

`依据` 列 **kw** 表示流程文档的检索关键字与源码字面量一致，可直接 grep；**dir** 表示取自该业务模块目录。

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
| D | `device_hardsn %s` | kw | `Android8.1/sangfor/apps/EasyConnect/svpn/jni/rdp/usb/jni_usbip.c` |
| D | `device_hardsn %s` | kw | `Android8.1/sangfor/apps/EasyConnect/rdp/usb/jni_usbip.c` |

### 代码命中的异常日志

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
| E | `The above X.509 certificate could not be verified, possibly because you do not have` | kw | `phone/VDIClient/Cross-Platform/ngs/libngs/freerdp/libfreerdp/crypto/crypto.c` |
| E | `certificate_process_server_public_signature: invalid signature\n` | kw | `phone/VDIClient/Cross-Platform/ngs/libngs/freerdp/libfreerdp/core/certificate.c` |
| E | `crypto_cert_get_public_key: X509_get_pubkey() failed\n` | kw | `phone/VDIClient/Cross-Platform/ngs/libngs/freerdp/libfreerdp/crypto/crypto.c` |
| E | `crypto_cert_get_public_key: i2d_PublicKey() failed\n` | kw | `phone/VDIClient/Cross-Platform/ngs/libngs/freerdp/libfreerdp/crypto/crypto.c` |
| E | `out of memory for x509_cert_chain array.` | kw | `phone/VDIClient/Cross-Platform/ngs/libngs/freerdp/libfreerdp/core/certificate.c` |
| E | `Certificate details:\n` | kw | `phone/VDIClient/Cross-Platform/ngs/libngs/freerdp/libfreerdp/crypto/crypto.c` |

## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| - | - | - |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026010801994 | 大量用户登陆不上提示密码错误，需要协助处理 | AD主节点重启时，用户正常登录到AD备节点，但是备节点上报No Such Object找不到用户。详细：AD主节点重启时vdc连接主域(172.26.112.115)不通，认证切换到备域(172.26.38.186)但备域返回对象不存在导致大量用户登录报密码错误；主域恢复后19:21-19:25域控返回凭证无效 | 主备域切换导致异常。详细: 导出VDC上AD登录报错日志配合MS分析主备域切换异常；主备域切换期间登录失败会自动恢复，需主域控协助定位备域对象不存在原因 |
| Q2026013000652 | VDI用户登录提示获取不到资源协助排查 | 1、用户登录用大写，导致匹配策略走了本地认证。详细：VDC用户名匹配与认证路径选择机制：本地认证用户在登录时若输入的用户名大小写与VDC本地存储（svpnuser表）不一致，会因默认区分大小写而匹配不到本地用户，导致认证逻辑回退/错误地走了本地认证路径而非应匹配的策略组认证路径，最终取不到对应虚拟桌面资源。属于用户名大… | 1、开启不区分大小写。详细: 已通过在VDC中开启用户名不区分大小写后解决，开启后登录时会按不区分大小写的方式匹配本地用户与认证策略，避免因大小写差异误走本地认证。建议确认该场景的认证源为本地认证即可，若后续接AD/LDAP域认证，也需保持用户名匹配口径一致，防止大小写导致认证路径再出现偏差 |
| Q2026052700115 | 客户端接入虚拟机下报错重定向失败需要协助看下 | 1、sbc使用文件夹重定向到云盘，但是使用的策略是通过本地用户登陆sbc，非域用户导致访问网盘时报错用户名密码错误 | 1、修改策略为使用vdi用户登陆sbc服务器 |
| 26245 | 【aDesk】atrust单点登录报错：单点登录桌面云失败，请联系管理员处理 | atrust配置错误：勾选了“允许单点登录获取的用户信息中包含其所在用户目录的唯一标识” <img src=" /> | 取消勾选“允许单点登录获取的用户信息中包含其所在用户目录的唯一标识” |
| Q2026040701710 | 客户配置了两个ldap，是一个ldap上报的密码错误 | 1、客户配置了两个ldap，是一个ldap上报的密码错误。详细：客户配置了两个LDAP，其中有一个LDAP上报的是密码错误 | 1、删除一个ldap上用户，或者修改ldap上密码。详细: 删除一个LDAP上的用户，或者修改LDAP上的密码 |
| 12276 | 【aDesk】使用openapi报错“[AUTH_FAILED] name or password error!” | vdc改过密码,所以原来对接vdc的程序获取token会提示密码错误 | 修改对接程序中填入的vdc新密码 |

## 六、排障步骤（本端）

> **操作流程是跟着「具体问题」走的，不是跟着业务走的。** 同一业务下不同问题，步骤完全不同。
> 因此本章组织方式是：**先定位到具体问题（候选根因），再执行该问题专有的操作流程**——
> 每条候选根因都带自己的分步操作（命令 + 预期），不同候选不共用流程。
> 依据：`SKILL-conventions.md §0.2`；候选与其专有流程见本 SKILL 的 `*-cause-catalog.md`。

### 6.1 前置确认（先做，30 秒内能完成）

- 确认终端类型为 `android8`（Android8 瘦终端）；确认已满足本业务的适用前提（版本/授权/硬件能力，
  见 `SKILL.md`「不适用」与「限制」）。
- 若前提不满足（如功能未授权、机型不支持），**直接判定为不支持**，回 `vdi/KB/routing/problem-skill-map.md` 重新路由，
  不要在不适用的环境上继续排查。

### 6.2 定位问题 → 分派到对应候选的操作流程

**不要跳过定位直接动手**。按下面三步把现象收敛到一条候选根因，再执行该候选专有的操作流程：

1. **看现象特征**：把用户描述与本端「一、本端实现流程」的阶段对号（例如卡在连接？卡在解码？画面糊？）。
2. **取日志锚点**：用本端「三、关键日志」里的关键字在日志中检索，命中哪条规则就是哪条候选
   （用 support_search / support_read 回读原文核对；不执行本地脚本）。
3. **执行该候选的操作流程**：打开 `references/client-guestauth-cause-catalog.md`，找到对应候选编号，按其中
   **「操作流程（本候选专有，按序执行）」** 表逐条执行——那里的命令、预期、失败分支是本问题专属的。

> **本端通用前置步骤**（任何候选都先做这几项，做完再进候选专有流程）：

（见端文档补充）

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 本业务不直接涉及画质/帧率/协议/带宽调优；若现象与这些相关，见 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：优先取故障时间点前后 10 分钟的完整日志。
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

（无）

