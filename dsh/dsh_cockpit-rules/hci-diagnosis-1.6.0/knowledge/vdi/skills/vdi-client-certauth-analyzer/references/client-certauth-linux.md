# §1.3 client-certauth — Linux 客户端（`linux`）端知识

## 一、本端实现流程

`vdi_local_client` 读取本地证书（NSS DB / PEM）后发起证书认证。**本端没有 timequery 校时覆盖本地时间的逻辑，时间偏差不会被自动纠正**。

```
linux::vdi_local_client 读本地证书（NSS DB / PEM）
  -> 证书认证请求
  -> vdc::mod_twf 校验证书链签发 twfid
```

**本端调用链**：

```
linux::vdi_local_client 读本地证书 -> 证书认证 -> vdc 校验签发
```

**报文流向与关键步骤**：

- linux 使用本地证书存储（NSS/openssl），由 `vdi_local_client` 读取。
- linux::vdi_local_client 读取本地证书（NSS DB / PEM）
- linux::vdi_local_client 证书认证请求
- ▶ vdc::mod_twf（`mod_twf.so`）校验证书链签发 twfid


## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `vdi_local_client` | vdi-linux-client/src/vdi_local_client | vdi_login_client.log | 证书读取与认证 |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| vdi_login_client.log | cert / Cert | 证书读取与认证 |

### 真实日志行与检索关键字

| 日志文件 | 关键字 | 含义 / 注意 |
|---|---|---|
| `vdi_login_client.log` | `cert` / `Cert` | 证书读取与认证 |

### 代码命中的关键日志

`依据` 列 **kw** 表示流程文档的检索关键字与源码字面量一致，可直接 grep；**dir** 表示取自该业务模块目录。

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
| I | `The length of the certificate information in the UKEY is %u` | kw | `vdi-linux-client/src/vdi_local_client/ukey_auth/skfapi/src/libskf.cpp` |
| I | `Export the certificate information in the UKEY` | kw | `vdi-linux-client/src/vdi_local_client/ukey_auth/skfapi/src/libskf.cpp` |
| I | `install step[2]: import browser cert sucess!` | kw | `vdi-linux-client/src/vdi_update/Update.cpp` |

### 代码命中的异常日志

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
| E | `[epass_load_ssl_client_cert], SKF_ExportCertificate failed,err=0x%x` | kw | `vdi-linux-client/src/vdi_local_client/ukey_auth/skfapi/src/libskf.cpp` |
| E | `[epass_load_ssl_client_cert], SKF_ExportCertificate failed,err=0x%x` | kw | `vdi-linux-client/src/vdi_local_client/ukey_auth/skfapi/src/libskf.cpp` |
| E | `exportCertificate failed, engine not init, init first` | kw | `vdi-linux-client/src/vdi_local_client/ukey_auth/skfapi/src/libskf.cpp` |

## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| 证书尚未生效 / not yet valid | 时间偏差 | 手工校准系统时间（无自动校时） |
| cert read fail / permission | 证书路径权限不足 | 检查 `~/.pki/nssdb` 或 PEM 权限 |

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

- 确认终端类型为 `linux`（Linux 客户端）；确认已满足本业务的适用前提（版本/授权/硬件能力，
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

1. 确认系统时间（**无自动校时，偏差不会自愈**）。
2. 确认证书路径（`~/.pki/nssdb` 或指定 PEM）权限可读。
3. 证书与时间都正常仍失败 → 抓证书认证请求看 VDC 返回码。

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

- **linux 无 timequery 校时覆盖**，时间偏差导致“证书尚未生效”是高频坑。

