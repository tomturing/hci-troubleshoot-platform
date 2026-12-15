# §1.3 client-certauth — Windows 客户端（`windows`）端知识

## 一、本端实现流程

`AuthCertDlg` 选本地证书（或 USB Key `AuthUsbKeyDlg` / HID `AuthHIDDlg`），`SangforCore` 的 `Auth` 证书分支用私钥签名，提交 `/por/login_cert.csp`。**与用户名认证共用同一 twfid 签发流程**，差异仅凭据类型。提权依赖 `SangforPromote.exe`。

```
windows::AuthCertDlg 选证书（/ AuthUsbKeyDlg / AuthHIDDlg）
  -> SangforCore::Auth 用证书私钥签名
  -> vdc::mod_twf_cluster /por/login_cert.csp 校验证书链签发 twfid
  -> 保存登录态（转 §1.2 后续）
```

**本端调用链**：

```
windows::SangforCSClient/AuthCertDlg 选证书 -> windows::SangforCore/Auth 签名
   vdc::mod_twf_cluster login_cert.csp 校验 -> windows::SangforCore/Auth 保存登录态
```

**报文流向与关键步骤**：

- 本端实现要点：证书认证走 `AuthCertDlg` + `SangforCore/Auth.cpp` 的证书分支，凭据来源可以是本地证书存储、USB Key（`AuthUsbKeyDlg`）或 HID 设备（`AuthHIDDlg`）。与用户名认证共用同一套 `twfid` 签发流程，差异只在凭据类型（`AuthCertDlg.cpp`、`AuthUsbKeyDlg.cpp`、`AuthHIDDlg.cpp`）。
- windows::SangforCSClient/AuthCertDlg 选择本地证书（或 AuthUsbKeyDlg / AuthHIDDlg）
- windows::SangforCore/Auth 用证书私钥签名认证请求
- ▶ vdc::mod_twf_cluster /por/login_cert.csp 校验证书链并签发 twfid
- windows::SangforCore/Auth 保存登录态
- 关键判定：证书认证与密码认证共用 twfid 之后的全部链路，所以证书认证成功后若资源取不到，问题不在证书环节，直接查 §3.6/§3.7。


## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `SangforCore` | wins/x86/SangforCore | SangforCore.log | 证书选择与签名（Auth 分支） |
| `SangforPromote` | wins/x86/SangforPromote | （提权日志） | 提权以访问证书私钥 |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| csclient.log | AUTH_CERT | 走证书分支 |
| csclient.log | cert / Cert | 证书选择与校验过程 |

### 真实日志行与检索关键字

| 日志文件 | 关键字 | 含义 / 注意 |
|---|---|---|
| `csclient.log` | `AUTH_CERT` | 走证书分支 |
| `csclient.log` | `cert` / `Cert` | 证书选择与校验过程 |

### 代码命中的关键日志

`依据` 列 **kw** 表示流程文档的检索关键字与源码字面量一致，可直接 grep；**dir** 表示取自该业务模块目录。

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
| I | `[GetCertName]Cert Name: %s\n` | kw | `wins/TCI/SRTool/SRInstallHelper/SignedFileInfo.cpp` |

### 代码命中的异常日志

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
| E | `[GetCertName]Unable to allocate memory for issuer name.\n` | kw | `wins/TCI/SRTool/SRInstallHelper/SignedFileInfo.cpp` |
| E | `[GetCertName]CertGetNameString failed.\n` | kw | `wins/TCI/SRTool/SRInstallHelper/SignedFileInfo.cpp` |
| E | `[GetCertName]CertGetNameString failed.\n` | kw | `wins/TCI/SRTool/SRInstallHelper/SignedFileInfo.cpp` |
| E | `[IsSangforSign] GetCertName false\n` | kw | `wins/TCI/SRTool/SRInstallHelper/SignedFileInfo.cpp` |
| E | `[GetCertName]pCertContext null.\n` | kw | `wins/TCI/SRTool/SRInstallHelper/SignedFileInfo.cpp` |

## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| AUTH_CERT 后无 login_cert | 证书分支未进入认证请求 | 检查证书选择与提权结果 |
| promote fail | 提权失败导致拿不到私钥 | 确认 SangforPromote 提权正常 |
| cert store empty | 本地证书库为空 | 导入目标证书 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026101600360 | 第三方盒子刷的 win7 系统接入中国农业银行 U 盾，客户端能识别、导航栏也能识别，但虚拟机内的银行客户端无法识别 U 盾。尝试重装银行驱动、配置 reset 名单、配置 reset 名单+acc 名单并重新注销客户端和虚拟机均无效。 | 客户端 usbredir 决策 `NeedRedirect→IsFilterBySummary→QueryExistClassFilterList` 命中类别过滤（acc 名单），UKey 被判定 "filtered by map rule, do not redirect" 并释放到本地，未映射进 VM。 - **根本原因**：映射名单（reset 白名单 / acc 类别过滤名单）的类型与农行 U 盾 **1780:0401**（飞 | 1：根因（名单类型不匹配，未放行 1780:0401）；2：根因（U 盾属 USBSTOR 大容量存储类，需映射开关放行）；3：根因（复核，避免"导航栏识别=已映射"误判）；4：根因 + 佐证闭环；日志锚点：`NeedRedirect→IsFilterBySummary→QueryExistClassFilterList`、`filtered by map rule, do not redirect`、`1780:0401`；可靠度 8 |
| Q2026102101417 | 现场 PC 需安装本地应用，插入 USB-Key（优盾）后 key 的驱动被桌面云接管，本地无法识别 key；正常应弹出"本地识别还是云桌面识别"选择窗口但未弹出；用户询问桌面云如何设置释放此端口。 | UltraSec UKey（VID:PID = 22fb:1011）未命中任何 USB 例外名单（映射名单黑/白名单、USB 存储器加速黑名单 UsbAccBlackList、USB 智能卡例外），客户端 `CUSBCenterManage::IsIgnoreDevice` 判定 IsIgnoreDevice=FALSE → 归属判定走 `USBHotInsert`（L558-573：未绑定设备静默重定向到聚焦 VM）→ 重定向到 ky | 1：根本原因（未列入例外名单→默认重定向）；2：根本原因（若 key 被当存储/优化处理）；3：根本原因（UKey 按智能卡归类）；日志锚点：`CUSBCenterManage::IsIgnoreDevice`、`system.log`、`usb 4-1 ... 22fb:1011 ... UltraSec Key`；可靠度 85% |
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

- 确认终端类型为 `windows`（Windows 客户端）；确认已满足本业务的适用前提（版本/授权/硬件能力，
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

1. 先排除证书本身：有效期、VDC 是否信任、私钥是否可访问。
2. `SangforPromote.exe` 提权异常可能拿不到私钥。
3. USB Key 先确认被系统识别，再查驱动冲突。
4. 证书成功但资源取不到 → 转 §2.1/§2.2，**非证书环节**。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 本业务不直接涉及画质/帧率/协议/带宽调优；若现象与这些相关，见 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`csclient.log`。 优先取故障时间点前后 10 分钟的完整日志。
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

- USB Key **不走重定向**；提权失败部分功能静默不可用，先确认提权结果。

