# §1.3 client-certauth — Android8 瘦终端（`android8`）端知识

## 一、本端实现流程

证书通常出厂镜像预置或由 VDC 下发。`EasyConnect` 读预置 / 下发证书后完成认证；`mod_twf` 校验证书链签发 twfid。**刷机 / 恢复出厂会丢证书**，过期表现为整批失效。

```
android8::EasyConnect 读预置证书 / vdc::mod_twf 下发的证书
  -> vdc::mod_twf 校验证书链签发 twfid
```

**本端调用链**：

```
android8::EasyConnect 读证书 -> ▶ vdc::mod_twf（`mod_twf.so`）校验签发
```

**报文流向与关键步骤**：

- 瘦终端的证书通常在出厂镜像里预置或由 VDC 下发。
- android8::EasyConnect 读取预置证书 / ▶ vdc::mod_twf 下发的证书
- ▶ vdc::mod_twf（`mod_twf.so`）校验证书链签发 twfid


## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `EasyConnect` | Android8.1/sangfor/apps/EasyConnect | logcat.txt | 证书读取与认证 |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| logcat.txt | EasyConnect: cert | 证书读取 |

### 真实日志行与检索关键字

| 日志文件 | 关键字 | 含义 / 注意 |
|---|---|---|
| `EasyConnect` | `cert` | 证书读取 |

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
| cert not found | 证书丢失（刷机/恢复出厂） | 重新下发证书 |
| cert expired 大面积 | 证书过期整批失效 | 统一更新证书 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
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

- 确认终端类型为 `android8`（Android8 瘦终端）；确认已满足本业务的适用前提（版本/授权/硬件能力，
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

1. 先看是否“大面积同时失效”：是则证书过期。
2. 单台失效问是否刷机 / 恢复出厂。
3. 校准时间与 §1.2 同源。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 本业务不直接涉及画质/帧率/协议/带宽调优；若现象与这些相关，见 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`logcat.txt`。 优先取故障时间点前后 10 分钟的完整日志。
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

- 刷机/恢复出厂丢证书；过期特征是大面积同时失效。

