# VDI 5.9.6R1 关键业务数据流总册

> **本册定位**：把 57 项业务流按"业务"而非"端"组织，逐项串起 **终端进程 → 网络通道 → VDC/aspace → 服务端（qemu / sbc1 应用服务端 / sbc2 应用服务端 / 虚拟机服务端 / PC 工作站服务端）→ 客户机内 agent/服务** 的完整链路。
>
> **与其它文档的关系**：
> - 进程/日志归属表见 `vdi-kbs-process.md`（本册只引用，不重复展开）。
> - **本册是"按业务"组织的总册；"按端"组织的分册共 10 份**，每份以该端为落点、只收该端支持的业务，节点写成 `<端名>::<模块> <操作>`、非本端节点带 `▶`：
>   `vdi-kbs-business-flows-windows.md`、`-mac.md`、`-linux.md`、`-android8.md`、`-android4.md`、`-debian.md`、`-aphone.md`、`-iphone.md`，**`vdi-kbs-business-flows-winAgent.md`**（Windows 客户机内的服务端 Agent 套件：UPM / 虚拟桌面单点登录 / 虚拟机同步 IP / agent 升级 / 虚拟机启动流程），以及 **`vdi-kbs-business-flows-vdc.md`**（VDC 控制台侧：控制台登录 / 虚拟机状态查询 / 终端开机通知 / 模板同步 / 集群同步 / AD 域登录 / 终端用户登录与桌面分配）。
>   **端与端之间相互独立**：各分册只写本端的进程、日志与实现，不引用其它分册的内容，也不做跨端对比；两端确实共有同一实现时，两册各自完整重述。
>   **排障时先用本册定位"业务"，再进对应端的分册看"这个端上具体怎么跑、日志长什么样"**——同一业务在不同端的实现与日志差异很大，不可互相套用。
> - 端级"阶段式"流程（连接→登录→取资源→访问→关闭→注销）见 6 份旧版端级文档：`VDI_wins-业务数据流.md`、`VDI_mac客户端_业务数据流.md`、`VDI_Linux客户端_业务数据流.md`、`VDI_android4_业务数据流.md`、`VDI_android8_业务数据流.md`、`VDI_Debian_业务数据流.md`。
> - 各业务对应的排障 analyzer：见 §0.1 索引表"Skill 名"列。
>
> **写作口径**：
> 1. **每个流程节点统一写成 `<平台>::<模块> <操作>`**，平台只取 `终端` / `vdc` / `qemu` / `sbc1应用服务端` / `sbc2应用服务端` / `虚拟机服务端` / `pc工作站服务端` 七个。规范与判定规则见 **§0.3**（读本册前请先看这一节，否则容易把某个进程错认到别的平台）。
> 2. 每项开头标 **支持端 / 不支持端**，与 §附录 A 的端×业务矩阵一致；并给出一行 **`链路` 速览**（`->` 连接，用于快速判断该业务跨几个平台）。
> 3. 每步尽量给 **日志文件 + 关键字**、**失败断点**。日志关键字来自源码常量/日志宏，可在样板日志中直接 grep。
> 4. 证据分级沿用 `vdi-kbs-process.md` 约定：**[READ]** 直读源码/日志确认；**[KB]** 仅知识库文档记载；**[INFER]** 由命名或上下游推断，未直接读到代码。**本册凡未标 [READ] 的关键行号/字段名，排障前建议复核。**
> 5. 无证据处直写 **[待确认]**，不臆测。
>
> **新人最快的使用方式**：从 §0 索引表按业务名或现象定位到章节 → 看该节开头的 `链路` 一行的**平台跳转次数**（跳得越多，断点通常越多）→ 在竖排流程图里找"最后一个确认正常"的节点，**下一个节点所在的平台就是该去查的地方**。
>
> 生成时间：2026-10-20。

---

## 0. 62 项业务索引

| # | 业务 | 英文名 | Skill 名 | 本册章节 | 支持端 |
|---|------|--------|----------|----------|--------|
| 1 | 选路连接 | client-line | vdi-client-line-analyzer | §1.1 | 全部8端 |
| 2 | 用户名认证 | client-userauth | vdi-client-userauth-analyzer | §1.2 | 全部 8 端 |
| 3 | 证书认证 | client-pwdauth | vdi-client-certauth-analyzer | §1.3 | PC 三端 + android4/android8 + debian |
| 4 | tcmgr 长连接 | client-tcmgr | vdi-client-tcmgr-analyzer | §1.4 | 全部 8 端 |
| 5 | timequery 长连接 | client-timequery | vdi-client-timequery-analyzer | §1.5 | 全部 8 端（TLS 长 TCP；在线状态/系统通知/网络上报/twfid 切换） |
| 6 | 资源请求 | client-rclist | vdi-client-rclist-analyzer | §2.1 | 全部 8 端 |
| 7 | 资源配置请求 | client-rcvisitor | vdi-client-rcvisitor-analyzer | §2.2 | 全部 8 端（TLS TCP + `RAPP_TSMSG_QUERY_RES`，按 rcId 取） |
| 8 | sbc1 远程应用通道连接 | sbc1-connect | vdi-sbc1-connect-analyzer | §3.2 | windows/mac/linux/android4/android8/iphone/aphone |
| 9 | sbc1 远程应用通道重连 | sbc1-reconnect | vdi-sbc1-reconnect-analyzer | §4.3 | 同 #8 |
| 10 | sbc1 远程应用 input | sbc1-input | vdi-sbc1-input-analyzer | §4.4 | 同 #8 |
| 11 | sbc1 远程应用显示 | sbc1-display | vdi-sbc1-display-analyzer | §4.4 | 同 #8 |
| 12 | sbc1 远程应用水印 | sbc1-watermark | vdi-sbc1-watermark-analyzer | §4.5 | 同 #8 |
| 13 | sbc1 远程应用放音 | sbc1-playback | vdi-sbc1-playback-analyzer | §4.6 | 同 #8 |
| 14 | sbc1 远程应用录音 | sbc1-record | vdi-sbc1-record-analyzer | §4.6 | 同 #8 |
| 15 | 虚拟桌面通道连接 | vdesk-connect | vdi-vdesk-connect-analyzer | §3.1 | 全部 8 端 |
| 16 | 虚拟桌面 input | vdesk-input | vdi-vdesk-input-analyzer | §4.1 | 全部 8 端 |
| 17 | 虚拟桌面图像显示 | vdesk-display | vdi-vdesk-display-analyzer | §4.1 | 全部 8 端 |
| 18 | 虚拟桌面水印 | vdesk-watermark | vdi-vdesk-watermark-analyzer | §4.2 | **全部 8 端**均有客户端侧实现（技术栈各异，见 §4.2） |
| 19 | 虚拟桌面放音 | vdesk-playback | vdi-vdesk-playback-analyzer | §4.2 | 全部 8 端 |
| 20 | 虚拟桌面录音 | vdesk-record | vdi-vdesk-record-analyzer | §4.2 | 全部 8 端 |
| 21 | 虚拟桌面剪贴板映射 | vdesk-clipboard | vdi-vdesk-clipboard-analyzer | §5.1 | PC 三端 |
| 22 | 虚拟桌面重连 | vdesk-reconnect | vdi-vdesk-reconnect-analyzer | §3.3 | 全部 8 端 |
| 23 | 虚拟桌面分辨率同步 | vdesk-resolution | vdi-vdesk-resolution-analyzer | §4.2 | 全部 8 端 |
| 24 | 3D 虚拟桌面 SGAX 显示 | vdesk-sgax | vdi-vdesk-sgax-analyzer | §4.1 | windows/mac/linux/android4/android8+；fastpath PCI + host-render 旁路；1920x1200@60fps |
| 25 | 3D 虚拟桌面 SGAX2 显示 | vdesk-sgax2 | vdi-vdesk-sgax2-analyzer | §4.1 | windows/debian；VDDisplay→qxl→qemu display 通道；1920x1200@144fps |
| 26 | 虚拟桌面虚拟打印 | vdesk-printer | vdi-vdesk-printer-analyzer | §5.2 | windows/linux |
| 27 | 虚拟桌面视频重定向 | vdesk-mmr | vdi-vdesk-mmr-analyzer | §5.3 | **仅 android4/android8** |
| 28 | 虚拟桌面网页视频重定向 | vdesk-h5mmr | vdi-vdesk-h5mmr-analyzer | §5.4 | **仅 debian** |
| 29 | 虚拟桌面极域广播 | vdesk-redu | vdi-vdesk-redu-analyzer | §5.5 | **仅 android4/android8/debian** |
| 30 | 虚拟桌面课表切换 | vdesk-course | vdi-vdesk-course-analyzer | §6.1 | **仅 android4/android8/debian**；分自由课表（教师手动）/计划课表（到点自动）两条触发路径 |
| 31 | 虚拟桌面 usb 映射 | vdesk-usbredir | vdi-vdesk-usbredir-analyzer | §5.6 | windows/mac/linux/android4/android8/debian |
| 32 | 虚拟桌面高拍仪 | vdesk-uvcredir | vdi-vdesk-uvcredir-analyzer | §5.7 | windows/mac/linux/android4/android8/debian |
| 33 | 虚拟桌面手写屏 | vdesk-displaylink | vdi-vdesk-displaylink-analyzer | §5.8 | **仅 debian（Intel/amd64）有 displaylink 优化**；其它端走 USB 映射 |
| 34 | 虚拟桌面触摸屏 | vdesk-touchscreen | vdi-vdesk-touchscreen-analyzer | §5.9 | 全部 8 端；**方案 A（复用 inputs）android4/android8 支持最好**，方案 B 为 USB 映射 |
| 35 | 虚拟桌面磁盘映射 | vdesk-diskmap | vdi-vdesk-diskmap-analyzer | §5.10 | **仅 windows** |
| 36 | sbc2 远程应用通道连接 | sbc2-connect | vdi-sbc2-connect-analyzer | §3.4 | **仅 windows/mac/linux** |
| 37 | sbc2 远程应用 input | sbc2-input | vdi-sbc2-input-analyzer | §4.4 | **仅 windows/mac/linux** |
| 38 | sbc2 远程应用显示 | sbc2-display | vdi-sbc2-display-analyzer | §4.4 | **仅 windows/mac/linux** |
| 39 | sbc2 远程应用水印 | sbc2-watermark | vdi-sbc2-watermark-analyzer | §4.5 | **仅 windows/mac/linux** |
| 40 | sbc2 远程应用放音 | sbc2-playback | vdi-sbc2-playback-analyzer | §4.6 | **仅 windows/mac/linux** |
| 41 | sbc2 远程应用录音 | sbc2-record | vdi-sbc2-record-analyzer | §4.6 | **仅 windows/mac/linux** |
| 42 | sbc2 远程应用会话管理 | sbc2-sessions | vdi-sbc2-sessions-analyzer | §4.7 | **仅 windows/mac/linux** |
| 43 | sbc2 远程应用 upm | sbc2-upm | vdi-sbc2-upm-analyzer | §6.2 | **仅 windows/mac/linux** |
| 44 | sbc2 远程应用通道重连 | sbc2-reconnect | vdi-sbc2-reconnect-analyzer | §3.3 | **仅 windows/mac/linux** |
| 45 | 瘦终端双网切换 | client-netswitch | vdi-client-netswitch-analyzer | §1.6 | **仅 android4/android8（有线⇄无线）、debian（有线/无线切换）** |
| 46 | 浏览器联动登录 | browser-login | vdi-browser-login-analyzer | §1.7 | PC 三端 |
| 47 | atrust 联动登录 | atrust-login | vdi-atrust-login-analyzer | §1.7 | PC 三端 |
| 48 | 客户机认证 | guest-login | vdi-guest-login-analyzer | §1.8 | **android4/android8**：`GuestAuth` + `/por/login_client.csp`，SN+auth_key |
| 49 | 内嵌套登录 | nest-login | vdi-nest-login-analyzer | §1.8 | **全部端**（外层仅转发；内层为虚拟机内 windows 客户端） |
| 50 | 虚拟桌面 upm | vdesk-upm | vdi-vdesk-upm-analyzer | §6.2 | **虚拟机侧业务**：实现主体在客户机内（`winAgent`） |
| 51 | 虚拟桌面单点登录 | vdesk-sso | vdi-vdesk-sso-analyzer | §6.3 | **跨终端 + 客户机**：凭据采集在终端，自动登录在客户机内（`winAgent`） |
| 52 | vdi 客户端升级更新 | client-update | vdi-client-update-analyzer | §6.4 | 全部 8 端 |
| 53 | 虚拟机同步 ip | vdesk-setip | vdi-vdesk-setip-analyzer | §6.5 | **虚拟机侧业务**：实现主体在客户机内的 `vdagent`（`winAgent`） |
| 54 | agent 升级 | agent-update | vdi-agent-update-analyzer | §6.6 | **虚拟机侧业务**：实现在客户机内（`winAgent` 的 `VDAgentUpdate`） |
| 55 | 虚拟机关闭电源 | vdesk-shutdown | vdi-vdesk-shutdown-analyzer | §6.7 | 全部 8 端 |
| 56 | 虚拟机重启电源 | vdesk-restart | vdi-vdesk-restart-analyzer | §6.7 | 全部 8 端 |
| 57 | 虚拟机还原快照 | vdesk-restore | vdi-vdesk-restore-analyzer | §6.7 | 全部 8 端 |
| 58 | vdi 客户端主题更新 | client-themeupdate | vdi-client-themeupdate-analyzer | §6.8 | PC 三端 + android4/android8/debian（移动端无） |
| 59 | VDC 控制台登录 | vdc-login | vdi-vdc-login-analyzer | §7.1 | **VDC 自身**（浏览器→Apache→PHP→`ctrl_user.sfr`/`UserCookie.dat`） |
| 60 | VDC 查询虚拟机状态 | vdc-vmstate | vdi-vdc-vmstate-analyzer | §7.2 | **VDC 自身**（PHP→`vdiutil -getvmlist`→`vdictrl`→VTP 上报→`vm_status`） |
| 61 | VDC 通知终端开机 | vdc-setuptc | vdi-vdc-setuptc-analyzer | §7.3 | **VDC 自身**（PHP→`tc_startup.sh`→`wakeonlan` WOL 广播） |
| 62 | VDC 虚拟机同步模板 | vdc-vmupdate | vdi-vdc-vmupdate-analyzer | §7.4 | **VDC 自身**（PHP→`tplmgrd`→`vmmgrd`→`taskd`→`vdictrl`→VTP） |

> #58 是 57 项清单之外的**补充业务项**（用户 2026-10-21 追加），编号顺延，不影响原 1–57 的对照关系。
> **`V` 前缀（V1–V4）是 VDC 平台侧业务**，同样不属于 57 项清单。它们**不以终端分端**，因此**不收录进附录 A 的端 × 业务矩阵**，只在 §7 描述；详见 §7 开头的口径说明。

### 0.1 八端命名速查

| 端名 | 含义 | 端根目录 |
|---|---|---|
| windows | Windows PC 客户端（5.9.6 多进程 / 5.9.8+ sdxc） | `wins/` |
| mac | macOS PC 客户端 | `macs/` |
| linux | Linux PC 客户端 | `vdi-linux-client/` |
| android4 | Android4 瘦终端 | `android/packages/apps/` |
| android8 | Android8 瘦终端 | `Android8.1/sangfor/apps/` |
| debian | Debian 瘦终端 | `debians/` |
| aphone | **Android 手机端 VDI 客户端**（aPhone 即手机形态的 Android 客户端） | `phone/VDIClient/Android/app` |
| iphone | **iOS 手机端 VDI 客户端**（iPhone/iPad 同属 iOS 端） | `phone/VDIClient/IOS/EasyConn` |

### 0.2 平台侧模块速查（本册反复出现）

| 模块 | 所在 | 职责 | 日志 |
|---|---|---|---|
| `mod_twf_cluster` | VDC Apache 模块 | 全部 `/por/*.csp` servlet 路由（认证、rclist、conf、timequery…） | VDC Apache error/access log |
| `tcmgrd` / `tcmgrutil` | VDC | 终端长连接守护（TCP **8870**），下发策略/课程/指令 | VDC `tcmgr*.log` |
| `edu_coursed` | VDC | 课程表服务：自由课表走 `changeRc` 入口，计划课表走内置定时器；两者合流到 `notify_deal_course_cmd` | VDC `edu_coursed.log` |
| `tcmgrutil setting -o -r -c` | VDC | 向指定 `rcid` 的终端下发 `TCMG_SPECIFIC_CMD`（课表切换/关机/重启），经 `tcmgrd` TCP 8870 | — |
| `agentd` | VDC | 瘦终端 Agent 接入（61101/61102） | VDC `agentd.log` |
| `udmd` | aspace/UDM | 统一设备管理 | `/sf/log/udmd/{udmd,grpc}.log` |
| `qemu`(spice-server) | HCI 宿主层 | 虚拟机侧 SPICE 服务与 virtio-serial/display 通道，端口依赖资源类型 | `sfvt_qemu_<vmid>.log`、`qemu_<vmid>.log` |
| `RVLAgent.exe` | 虚拟机服务端（Win VM 内） | 经 virtio-serial 与 qemu 通信，注入输入/分辨率/剪贴板/SSO | `rvlagent.log`、`rvlservice.log` |
| `VDAgent.exe` | 虚拟机服务端（Win VM 内） | **独立服务进程**（非 RVLAgent 的子进程）：客户机自检、与 VDC 的 VDI 协议（`CVdcLogicHandler`）、与 `VDShell` 的窗口消息 | `vdagent.log` |
| `sdxhost.exe` | sbc2应用服务端（客户机内） | sbc2 远程应用 host，监听 **8800-8809**，孵化 `xcapture/xinput/xsound` | `sdx_<user>.log` |
| `SRAPSrv.exe`→`SRAPWorker.exe` | sbc1应用服务端（客户机内） | 7171 接入、7172 worker，转发 RDP | `SRAPSrv.exe_<pid>_<ts>.log`、`SRAPWorker.log` |
| `vdictrl`(`vtpsocket`) | VDC | 与 VTP 通道；把 VTP 运行时状态落 `vm_status`/`vm_auth_status`；`vdiutil -getvmlist` 导出临时 sq3 | VDC `vdictrl.log` |
| `vdiutil` | VDC | 控制台 CLI：`-getvmlist -output <sq3>` 等；请求 `vdictrl` 走定长头 `vdiutil_request` | — |
| `vmmgrd` | VDC（Go） | 虚拟机管理服务，gRPC 网关 `/v1/vmmgrd/*`；模板版本更新、VM 查询在此 | VDC `vmmgrd.log` |
| `tplmgrd` | VDC（Go） | 模板服务：建版本/切版本/预检查；`createTplVersion` 返回 `taskID` | VDC `tplmgrd.log` |
| VDC 控制台 PHP | VDC | `webui/html/svpn/*`，经 `GRPCGatewayHelper` 调各 gRPC 服务；会话走 `UserCookie.dat` | VDC `webui`/Apache log |
| `wakeonlan` | VDC | 发 WOL 魔术包（6×0xFF + MAC×N，二层广播） | — |
| `tc_startup.sh` | VDC `/sf/sbin/` | 控制台"终端开机"入口脚本，调 `wakeonlan` | — |

### 0.3 流程节点标注规范（**读本册必看**）

aDesk 的业务横跨七个平台（终端 + vdc + qemu + 四类服务端），很多流程要穿 3–5 个平台。历史文档缺图，新人只看到一个进程名时**无法判断它属于哪个平台、是不是该由它负责**，于是看代码时容易漏掉关键一环。为此本册**每个流程节点都写成**：

```
<平台名称>::<模块名称> <操作>
```

**七层平台**（与架构划分一致，全册只用这七个名字）。"服务端"必须分清是哪一类客户机：同样是远程应用，sbc1 与 sbc2 的服务端进程完全不同；虚拟桌面的客户机内 agent 又是第三套。

> **sbc1 与 sbc2 的协议区分（全册统一口径）**：
>
> | 类别 | 协议 | 终端侧栈 | 服务端进程 | 终端支持面 |
> |---|---|---|---|---|
> | **sbc1** 远程应用 | **RDP** | windows `SRAPSession2`；android `libngs`；mac/linux 由 SPICE 通道承载 | `SRAPSrv` / `SRAPWorker` / `app_agent` | **仅 windows / mac / linux / android4 / android8**；**debian、aphone、iphone 不支持** |
> | **sbc2** 远程应用 | **SDX** | windows `SBCSession`；mac/linux `sdx-net` | `sdxhost` / `sdxclnt` | **仅 windows / mac / linux**；**android4、android8、debian、aphone、iphone 不支持** |
>
> **判据在资源属性上**：VDC 下发的资源带 `protocol_version`，`"2"` 即 SBC2.0（SDX）。android4/android8 的 `ResourceManager.filterRc` **在列表阶段就把 `protocol_version=2` 的资源整条丢弃**（`ResourceManager.java:1188-1195`），所以是"看不到"而不是"连不上"。

| 平台名 | 包含什么 | 代码根 |
|---|---|---|

| 平台名 | 包含什么 | 代码根 |
|---|---|---|
| `终端` | 所有客户端侧进程：**PC 端** windows / mac / linux、**瘦终端** android4/android8/debian、**手机端** aphone（Android）/iphone（iOS）。三者部署形态不同（PC 装应用、瘦终端整机镜像、手机装 App），但都属"终端侧" | `wins/`、`macs/`、`vdi-linux-client/`、`android/`、`Android8.1/`、`debians/`、`phone/VDIClient/Android`、`phone/VDIClient/IOS` |
| `vdc` | VDC 控制台（Apache/PHP）、`mod_twf_cluster` servlet、`tcmgrd`、`edu_coursed`、`vdictrl`、`vmmgrd`、`tplmgrd`、`udmd` | `linuxs/`、`UDM/` |
| `qemu` | 虚拟机宿主层：`spice-server`、`qemu`、VMP/HCI 的 hypervisor 部分；提供 vCPU/内存/virtio-serial/display 通道 | `hci/` |
| `sbc1应用服务端` | **sbc1（RDP 远程应用）客户机内**的服务端：`SRAPSrv`/`SRAPWorker` 的会话侧（RDP 接入、应用拉起、画面编码下发）、`rdpsnd` | `wins/x86/vRemoteApp/SRAP/` |
| `sbc2应用服务端` | **sbc2（sdx-sbc 远程应用）客户机内**的服务端：`sdxhost`、`xapp`、`xcapture`、`xinput`、`xsound`、`local-win-man`/`xrdc-man`/`taskbar-server`、`sbcagent`(SfRemoteAppAgent)、`xRemoteApp`（应用 Shell） | `sdx/`（`xhost`/`xapp`/`xcapture`/`xinput`/`xsound`）、`xdesk/sbcagent/`、`xdesk/xRemoteApp/` |
| `虚拟机服务端` | **客户机（虚拟桌面 / 被投递应用的 VM）内**的服务端 Agent 与重定向驱动：`RVLAgent`、`vdagent`、`RVLClip`、`WinserverWaterMark`、`VDDisplay`、`GPCapture`、`SSOCredentialFilter`（客户机 `SfSso` 的凭据提供者）、`SfSysPrep`、重定向 guest 端（USB/UVC/串并口/磁盘/MMR 的 `SRAPMMRFilter`·`ChromeMMRFilter`·`PrinterProxyAgent`·`SRAPDiskService`）、`upmsvc`/`upmpal`、`edushell`/`eduDataChannel` | `wins/x86/vRemoteApp/vDesktopServ/`、`linuxAgent/` |
| `pc工作站服务端` | **PC 工作站（纳管的物理 PC，跑 `xdesk`）** 上的服务端：`xagent`（VDC gRPC 注册/心跳/策略下发/性能上报）、`xservice`、`xsessionmgr`、`sfupm`、`ShareFolders`、`xassist`、`xDriver` | `xdesk/`（同一套 xdesk 二进制，装到物理 PC 即 PC 工作站服务端，装到 VM 即 sbc2/虚拟机服务端组件） |

**写节点的六条规则**：

1. **平台名只取上表七个**，不写 `windows`/`linux` 这类具体端名；端的差异写在"支持端"或"分端实现"里。若一步确实是"PC 客户端"专有，写成 `终端::vdi_client（windows）`，仍以 `终端::` 开头。
2. **模块名用真实进程/服务/类名**，不用泛称。要写 `vdc::edu_coursed`，不写 `vdc::课程服务`；要写 `虚拟机服务端::RVLAgent`，不写 `虚拟机服务端::Agent`，也不要笼统写 `资源服务::`。取不到确切名字时用**最接近的层次**并标 `?`，如 `qemu::qemu?`。
3. **一个节点只做一件事**，动作用**动词开头**（`登录`/`下发`/`接收`/`通知`/`解码`/`写回`），不要写"处理"这种无信息量的动词。
4. **跨平台的那一跳要显式体现**。相邻两个节点平台不同 = 跨了一次网络/通道，这是排障时最该关注的位置；若两个相邻节点平台相同，说明是同一平台内部的调用，不应写成两次跨平台跳转。
5. **不确定就标注不确定**。平台或模块归属靠推断而未在代码中确认的，节点后加 `[待确认]`；本册附录 C 汇总了所有待确认项。
6. **服务端先判"是哪类客户机"**。同一个模块名在不同客户机里归属不同平台，落错平台会把排障引到错误的机器上。判定顺序：① 二进制在 `wins/x86/vRemoteApp/` 且属于 `VDS`/`SRAP` 栈 → `sbc1应用服务端`；② 在 `sdx/` 或 `xdesk/sbcagent`、`xdesk/xRemoteApp` → `sbc2应用服务端`；③ 是客户机内的 `RVLAgent`/`vdagent`/重定向驱动（含 `VDSRAPMMR`/`VDBrowserRedir`/`rvlvprinter`）/`upm*`/`edushell` → `虚拟机服务端`；④ 物理 PC 上的 `xagent`/`xservice`/`xsessionmgr`/`sfupm` → `pc工作站服务端`；⑤ 在宿主层（`spice-server`/`qemu`/`VTP`）→ `qemu`。

**为什么这对排障有用**：一眼能看出"谁应该负责"。比如一条链是 `终端::vdi_client → vdc::tcmgrd → 终端::TcAgent`，当命令没到终端时，**先判定断在 vdc 的 tcmgrd 还是终端的长连接**，而不必先猜是哪个模块。同理，看到 `虚拟机服务端::vdagent 注入剪贴板` 就知道该去客户机里翻日志，而不是在 VDC 上找。

**标注的置信度分级**（沿用全册的证据标记）：`[READ]` 源码/日志直读、`[KB]` 仅知识库文档、`[INFER]` 命名或上游推断。**节点里的模块名默认是 `[READ]`**；若某节点整体只有 `[KB]`/`[INFER]` 支撑，会在该节开头的"证据等级"里说明，节点后也会带 `[待确认]`。

**两种呈现形式，同一套语法**：

- **竖排流程图**（正文各节的代码块）：一行一个节点，用 `│ ▼` 表示流向，能挂分支、能写命令行与日志锚点——**排障时看这个**。
- **单行速览**（每节开头的 `> 链路：` 行）：把同一串节点压成一行，用 `->` 连接，用于快速判断"这条业务到底跨几个平台"。

以 §6.1.1 自由课表为例，单行速览写作：

```
> 链路：终端::SangforCourseManager 登录 vdc -> 终端::SangforCourseManager 点击切换课程 -> 终端::SangforCourseManager 向 vdc 发送切课请求 -> vdc::edu_coursed 触发切课 -> vdc::tcmgrutil 通知终端切课 -> 终端::TcAgent 接收切课命令 -> 终端::EasyConnect 注销登录 -> 终端::EasyConnect 重新登录 -> 终端::EasyConnect 自动打开课程对应的资源
```

> **跨服务端的一条例子**（同一业务里三类服务端同时出现时，靠平台前缀区分该翻哪台机器的日志）：远程应用 `sbc2应用服务端::xcapture 抓取应用窗口 -> sbc2应用服务端::xhost 下发画面 -> 终端::SBCSession 渲染`；远程应用（旧）`sbc1应用服务端::SRAPWorker 编码画面 -> 终端::SRAPSession2 渲染`；虚拟桌面 `虚拟机服务端::RVLAgent 注入输入 -> qemu::spice-server 编码画面 -> 终端::RVLSession 渲染`。三者链路形状相似，但出问题时要查的机器完全不同。
>
> ⚠️ 上例两处**按源码校正**：① "通知终端切课"这一跳实际由 `vdc::tcmgrutil` 执行（命令行 `tcmgrutil setting -o -r <rcid> -c <cmd> -k <hardsn>`），**不是** `vdiutil`——`vdiutil` 是控制台侧的 VM 管理 CLI，不发终端命令；② 教师端模块完整名为 `SangforCourseManager`（windows）。详见 §6.1.1。

---

## 1. 连接与认证类

### 1.1 选路连接（client-line）


> **链路**：终端::vdi_local_client 输入中心管理器地址 -> 终端::MLines 判断输入是纯 IP 还是域名 -> 终端::MLines 请求 DNS 解析，得到多个候选 IP -> 终端::DownLoadResourceThread 对每个候选 IP 并发探测 -> vdc::mod_twf_cluster 响应该 IP 上的 rclist 请求 -> 终端::ClusterPath 按"最快返回成功"取最优，并结合 ?right=N 优先级 -> 终端::MLines 返回 https://<最优IP>:<port>，后续所有请求走该地址
> 支持端：windows / mac / linux / android4 / android8 / debian（完整选路：多候选并发探测 + 择优）
> 差异端：iphone —— **有选路，但只有"请求线路页 → 取回一个地址 → 直连"**，没有 PC/瘦终端那套多候选并发探测与动态切换（`LineHandlerViewController.selectLineHandlerSuccess` → `Route selection successful, real address: <ip>:443`，见 `vdi-kbs-business-flows-iphone.md` §3.1）
> 不支持端：aphone（直连，无选路；见 `vdi-kbs-business-flows-aphone.md` §3.0）

```
终端::vdi_local_client（或 windows csclient） 输入中心管理器地址（认证服务器 IP 或域名）
        │
        ▼
终端::MLines 判断输入是纯 IP 还是域名 ── 纯 IP ──► 跳过选路，直连
        │ 域名
        ▼
终端::MLines 请求 DNS 解析，得到多个候选 IP
        │
        ▼
终端::DownLoadResourceThread 对每个候选 IP 并发探测（拉 rclist 页面测速）
        │
        ▼
vdc::mod_twf_cluster 响应该 IP 上的 rclist 请求（并发探测的对端）
        │
        ▼
终端::ClusterPath 按"最快返回成功"取最优，并结合 ?right=N 优先级
        │
        ▼
终端::MLines 返回 https://<最优IP>:<port>，后续所有请求走该地址
```

1. **输入地址判定** — 源码锚点：windows `MLines.cpp:125 StartMLineChoosing`、`ClusterPath.cpp:41 PeekBestIP` / `:168 SelectBestLine`；样板可见多次 `rclist.csp?...` 下载测速 [READ]。
2. **并发探测** — 源码锚点：`DownLoadResourceThread` 对每个候选 IP 拉 rclist 页面，取时延最低者 [READ] `VDI_wins-业务数据流.md:102-106`。
3. **优先级合并** — `?right=N` 参数决定线路权重 [KB]。

失败断点：纯 IP 判定错误导致跳过探测；域名解析为空；并发线程全超时；`?right=N` 解析失败。

> **端差异**：mac / linux **PC 客户端不实现选路**，由 `CSAgent` 的 `tryConnectWithAddress` 承担，故其日志在 `CSAgent.log`，不在 vdi 客户端日志 [READ] `VDI_mac客户端_业务数据流.md:214`（`ECTypes.h:80-85` 仅残留常量）。android4/android8 在 `LineHandler.java:69` / `MultiLineHandler.java:15` / `TCAgentSocket.java:117,373,433`。

### 1.2 用户名认证（client-userauth）


> **链路**：终端::LoginDialog 输入账号密码，点击登录 -> 终端::AuthService 发预认证 GET /por/login_auth.csp?type=cs&dev=win-pc… -> vdc::mod_twf_cluster 返回认证方式位图与登录页参数 -> 终端::LoginDialog 按位图渲染认证 UI，组装凭证 -> 终端::AuthService POST /por/login_psw.csp -> vdc::mod_twf_cluster 校验凭证，签发 TWFID cookie -> 终端::AuthService 解析结果
> 支持端：全部 8 端

```
终端::LoginDialog 输入账号密码，点击登录
        │
        ▼
终端::AuthService 发预认证 GET /por/login_auth.csp?type=cs&dev=win-pc…（取本服务器支持的认证方式）
        │
        ▼
vdc::mod_twf_cluster(auth_psw_servlet) 返回认证方式位图与登录页参数
        │
        ▼
终端::LoginDialog 按位图渲染认证 UI，组装凭证（用户名/密码/域/验证码）
        │
        ▼
终端::AuthService POST /por/login_psw.csp
        │
        ▼
vdc::mod_twf_cluster(auth_psw_servlet) 校验凭证，签发 TWFID cookie
        │
        ▼
终端::AuthService 解析结果：失败→提示；需子认证→转 §1.2 子认证；成功→进 §2.1 取资源
```

| 步骤 | 端进程 | 平台侧 | 日志锚点 |
|---|---|---|---|
| 预认证 | windows csclient `AuthPwdDlg.cpp:325`；android4/android8 `PasswordActivity`；mac 由 `CSAgent`；linux/debian 由 `adesk-agent`/`vdi_client` | `mod_twf_cluster` `auth_psw_servlet.c` | windows `SangforCore/Auth.cpp:2254 LoginSslVpn`；关键字 `LOGIN_SUCCESS` / `LOGIN_FAILED` |
| 主认证 | 同上 | `auth_psw_servlet.c:1863` | `Auth.cpp:4143/4277/4371` 等端点 |
| 子认证 | 同上 | `auth_sms_servlet.c:382`、`auth_radius_servlet.c:119`、`auth_totp_servlet.c:551`、`auth_krb_servlet.c:274` | 验证码字段 `svpn_rand_code` |

失败断点：预认证返回的认证方式位为空；子认证挑战未下发；验证码/MITM 校验失败。

### 1.3 证书认证（client-pwdauth）


> **链路**：终端::AuthCertDlg 选择客户端证书，点击登录 -> 终端::AuthCertDlg POST /por/login_cert.csp -> vdc::Apache(mod_ssl) 先校验证书链，把 SSL_CERT_ERR_NUM 传给 servlet -> vdc::mod_twf_cluster 校验 CA_ID / 客户端绑定 -> vdc::mod_twf_cluster 返回 SSL_CLIENT_INFO / CERT_USERNAME cookie -> 终端::AuthService 进入与 §1.2 相同的子认证/成功分支
> 支持端：windows / mac / linux / android4 / android8 / debian
> 不支持端：aphone / iphone（未接证书库/UKey 通道）

```
终端::AuthCertDlg 选择客户端证书（本地证书库 / UKey / 智能卡），点击登录
        │
        ▼
终端::AuthCertDlg POST /por/login_cert.csp（SSL 客户端证书 + CA 绑定）
        │  或 UKey：POST /por/login_key.csp、/por/dkey_login_rand.csp（校验 PIN）
        ▼
vdc::Apache(mod_ssl) 先校验证书链，把 SSL_CERT_ERR_NUM 传给 servlet
        │
        ▼
vdc::mod_twf_cluster(auth_cert_servlet) 校验 CA_ID / 客户端绑定
        │
        ▼
vdc::mod_twf_cluster 返回 SSL_CLIENT_INFO / CERT_USERNAME cookie
        │
        ▼
终端::AuthService 进入与 §1.2 相同的子认证/成功分支
```

| 项 | 证据 |
|---|---|
| 端进程 | windows `AuthCertDlg.cpp:268 RequestAuth`、`AuthUsbKeyDlg.cpp:188/318`；android4/android8 用 Android KeyStore |
| 平台侧 | `mod_twf_cluster/auth_cert_servlet.c:1306 auth_cert_service`；入参 `SSL_CLIENT_CERT_THUM` / `SSL_CERT_ERR_NUM` / `SVPN_CA_ID` / `SVPN_CLIENT_BIND` |
| 输出 | cookie `SSL_CLIENT_INFO` / `CERT_USERNAME` [READ] `UDM/.../API索引.md:288` |
| 日志 | windows 关键字 `AUTH_CERT`（样板未触发） |

失败断点：证书链不受信（`SSL_CERT_ERR_NUM≠0`）；CA 绑定不匹配；UKey PIN 错误。

> **[待确认]** OCSP/CRL 独立吊销校验调用点未在源码中定位到，目前只能确认证书链校验发生在 Apache SSL 层。

### 1.4 tcmgr 长连接（client-tcmgr）


> **链路**：终端::TcmgrdWorker 在登录成功后启动线程 -> 终端::CLongConnTcmgrdWorker 发起握手 -> 终端::tcmgrutil 以 TCP 8870 连接 VDC tcmgrd -> vdc::tcmgrd 接受接入、登记 hardsn/state/devrole -> 终端::TcmgrdWorker 保活，并接收远程指令/策略/课程切换/日志上报
> 支持端：全部 8 端

```
终端::TcmgrdWorker 在登录成功后启动线程
        │
        ▼
终端::CLongConnTcmgrdWorker 发起握手（DoHandshake / ConnectSslVpnEx）
        │
        ▼
终端::tcmgrutil 以 TCP 8870 连接 VDC tcmgrd
        │
        ▼
vdc::tcmgrd 接受接入、登记 hardsn/state/devrole（供 §6.1 选发对象）
        │
        ▼
终端::TcmgrdWorker 保活，并接收远程指令/策略/课程切换/日志上报
   例：tccm_clientconfig_update_rep、update_session.csp?action=changeRc
```

| 项 | 证据 |
|---|---|
| 端进程 | windows csclient（sfcore 线程）；android4/android8 `TCAgent`（AIDL `startConnTcmgrd`、`TCAgentSystem.java:877 TCCM_HEARTBEAT`）；debian `adesk-agent`；mac `TcmgrdWorker.cpp`；linux `vdi_client` |
| 平台侧 | VDC `tcmgrd`，端口 **8870** |
| 日志 | windows `SangforCore/Auth.cpp:3847 TcmgrdWorkerProc`、`TcmgrdWorker.cpp:110/566/669/2562`；关键字 `TcmgrdWorkerProc`、`Long Connection Build Succeed` |
| 失败断点 | 握手失败；8870 不通（防火墙）；与 §1.5 成对断时优先查网络层 |

### 1.5 timequery 长连接（client-timequery）


> **链路**：终端::TimeQuery 在登录成功后启动 -> 终端::TimeQry 与 vdc 建立 TLS 长 TCP，TLS 握手后做应用层握手 HandShakeServer -> vdc::mod_twf_cluster 接受长时间连接并登记会话 -> 终端::TimeQry 定时发送查询消息 -> vdc::mod_twf_cluster 按 ack 类型下发，终端::TimeQry 分发处理 -> 终端::TimeQry 遇网络故障自动重连
> 支持端：全部 8 端
> **重要纠正**：它**不是**轮询 `/por/timequery.csp` 的 HTTP 短连接，而是**基于 TLS 的长 TCP 连接**，全程双向收发。`timequery.csp` **只在注销时**用一次（`?msg=logout&oldsessid=`）。

**职责（四项）**：
1. **维护 VDI 用户在线状态**——定时查询让服务端知道该用户仍在线；
2. **接收 VDC 下发的系统通知**——广播消息、关机通知等；
3. **网络状态上报**——上报客户端网络状态；
4. **twfid 切换**——VDC 集群主机变化时，服务端下发新 twfid（在线用户 cookie），客户端据此切换。

```
终端::TimeQuery 在登录成功后启动
        │
        ▼
终端::TimeQry 与 vdc 建立 TLS 长 TCP，TLS 握手后做应用层握手 HandShakeServer()
        │   自定义二进制协议（CLIENT_FIXHEADER_V3），twfid 置于头部偏移 44
        ▼
vdc::mod_twf_cluster 接受长时间连接并登记会话（twfid ↔ 在线用户）
        │
        ▼
终端::TimeQry 定时发送查询消息（EC_TIMEQRY_REQ_MSG_TYPE_QRY）—— 维护在线状态 + 网络状态上报
        │
        ▼
vdc::mod_twf_cluster 按 ack 类型下发，终端::TimeQry 分发处理：
        ├ EC_TIMEQRY_ACK_MSG_TYPE_QUERY      → 会话剩余时间
        ├ EC_TIMEQRY_ACK_MSG_TYPE_UPDATE     → 更新时间戳
        ├ EC_TIMEQRY_ACK_MSG_TYPE_SHUTDOWN   → 系统通知：关机
        ├ EC_TIMEQRY_ACK_MSG_TYPE_NEWSESSION → **twfid 切换**（VDC 集群主机变化）
        ├ EC_TIMEQRY_ACK_MSG_TYPE_CONNEC     → 接入
        ├ EC_TIMEQRY_ACK_MSG_TYPE_VDC_TIME   → VDC 时间
        └ EC_TIMEQRY_ACK_MSG_TYPE_NESTED_LOGIN → 嵌套登录
        │   另有广播消息由 终端::TimeQry(ProcessBroadCastMsg) 处理（系统通知）
        ▼
终端::TimeQry 遇网络故障自动重连（sleep 1s 后重连）
        │
        ▼
断开时机：**cookie 超时** 或 **用户注销** —— 其余情况一律保持长连接
```

**twfid 切换的完整动作**（`ProcessNewSession`）：

```
vdc::mod_twf_cluster 下发 ACK_MSG_TYPE_NEWSESSION（携带新 session）
        │
        ▼
终端::TimeQry 校验长度 = EC_SVPN_SESSION_LEN，且与当前不同（相同则直接返回）
        │
        ▼
终端::TimeQry 把 m_twfid 置为新 session
        │
        ▼
终端::TimeQry 调 LogoutOldSession(旧 twfid) 注销旧 session
        │
        ▼
终端::ServiceManager 调 SetSessionID(新) + 终端::SyncSessionToTray(新)，同步到各模块与托盘
        │
        ▼
终端::TimeQry 发 EC_TIMEQRY_REQ_MSG_TYPE_QUIT 收尾旧连接
```

| 项 | 证据 |
|---|---|
| 端进程 | windows csclient（sfcore `TimeQueryProc`）；android4/android8 `TCAgent startTimeQueryTimer`；debian `adesk-agent`；mac `TimeQry.cpp`；linux `vdi_client` |
| 平台侧 | VDC `tcmgrd` 的 `TimeqryWorker`（TCP **8870**） |
| linux 实现 | `vdi_client/src/TimeQry.cpp`：`HandShakeServer()`（`:353` sleep 1s 后建连）；twfid 切换 `ProcessNewSession()`（`:670-707`）；ack 分发 `switch(nType)`（`:585-668`）；`UpDateReqMsg(type, ts, twfid)`（`:919`） |
| windows 实现 | `SangforCore/TimeQuery.cpp`：`AckNewSession`（`:975/1475`）→ `SetPageCookies("TWFID", newSession)`（`:1380`）→ `HandleSessionSync()`（`:1386`）→ `m_strTWFID = newSession`（`:1387`） |
| 消息类型 | `SvpnProtocol.h:75-81`：`UPDATE=1` / `QUIT=2` / `QRY=3` / `CONN=4` / `QRY_VDC_TIME=5` / `NESTED_LOGIN=6` |
| 日志 | windows `Auth.cpp:3836 TimeQueryProc`、`TimeQuery.cpp:894 ConnServer`；linux 前缀 `[timeqry]`（`[timeqry] %s to %s` 即 twfid 切换日志，`:692`） |
| 关键字 | `Long Connection Build Succeed`、`[timeqry] sock connect failed`、`[timeqry] new session invalid.`、`[timeqry] new session equal old session.`、`TIMEQUERY_ERROR_CONN_RESET` |
| 失败断点 | TLS 握手失败；`sock connect failed. session is empty?`（`:259`，twfid 为空说明未登录）；`new session invalid.`（收到的新 twfid 长度非法）；`SetSessionID` 失败导致各模块 cookie 不一致；**仅 timequery 断而 tcmgr 正常** → 重点查 VDC `TimeqryWorker` |

> **排障要点**：用户"突然掉线/资源列表刷新失败"但网络正常时，重点看 twfid 切换链路——若 `[timeqry] %s to %s` 有记录但 `SetSessionID` 失败，会出现各模块 cookie 不一致；若集群切换后未收到 `NEWSESSION`，则旧 cookie 在旧 VDC 上超时导致掉线。

### 1.6 瘦终端双网切换（client-netswitch）


> **链路**：终端::wiredservice 收到有线/无线链路的 up/down 事件 -> 终端::TCAgent 触发既有长连接断连 -> 终端::TCAgent 重建长连接 -> vdc::agentd / vdc::tcmgrd 恢复该终端的会话登记
> 支持端：android4 / android8（有线⇄无线）、debian（有线/无线切换）
> **不适用**：windows / mac / linux 的 PC 客户端（单网环境）；aphone / iphone 为 Wi-Fi⇄蜂窝重连

```
终端::wiredservice（或 adesk-lanswitch-frontend） 收到有线/无线链路的 up/down 事件
        │
        ▼
终端::TCAgent 触发既有长连接断连（tcmgr / timequery）
        │
        ▼
终端::TCAgent 重建长连接（先重选路，再连 vdc::agentd / vdc::tcmgrd）
        │
        ▼
vdc::agentd / vdc::tcmgrd 恢复该终端的会话登记
```

| 端 | 实现 | 日志 |
|---|---|---|
| android4/android8 | `TCAgent`（`persistent=true`）；`com.sangfor.wiredservice` 做以太网 802.1X 与链路监听 | logcat tag `tcagent` |
| debian | `adesk-lanswitch-frontend` + 标志文件 `/run/adesk/network_switching` | system.log（syslog） |
| windows 瘦终端 | `vECAgent`（`C:\Program Files\Sangfor\VDI\ECAgent\vECAgent.exe`，`Common/CommonHeader.h:1695`）/ `TCAgent` [READ] | — |

失败断点：切换瞬间长连接 `TIMEQUERY_ERROR_CONN_RESET`；agentd 心跳失联；重连未重新选路。

> 无独立 netswitch 日志文件，需在 master agent 日志中按 `tcagent` / `network_switching` 定位。

### 1.7 浏览器联动登录（browser-login）/ atrust 联动登录（atrust-login）


> **链路**：终端::浏览器 访问 vdc 的认证界面 -> vdc::mod_twf_cluster 渲染认证页，页面内嵌本地 Agent 探活脚本 -> 终端::vECAgent 在 127.0.0.1:<动态端口> 上被脚本调起 -> 终端::vECAgent 检测客户端更新 → 主认证 → 多因子 → 密码策略 -> 终端::vECAgent 拉起终端::vdi_client，进入 §2.1 -> 终端::vECAgent 调 GetAtrustInfo，向本地 aTrust 客户端问询同步状态 -> 终端::aTrust 客户端 返回已登录票据 -> 终端::CAuthAtrust 用票据免密登录 vdc，进入 §2.1
> 支持端：windows / mac / linux（PC 三端）
> 不支持端：android4 / android8 / debian / aphone / iphone（瘦终端与移动端没有本地 vECAgent + aTrust 客户端联动通道；索引 #46/#47 仅 PC 三端）

```
[browser-login]
终端::浏览器 访问 vdc 的认证界面
        │
        ▼
vdc::mod_twf_cluster 渲染认证页，页面内嵌本地 Agent 探活脚本
        │
        ▼
终端::vECAgent 在 127.0.0.1:<动态端口> 上被脚本调起（windows 默认 53430 起、步长 11）
        │
        ▼
终端::vECAgent 检测客户端更新 → 主认证 → 多因子 → 密码策略
        │
        ▼
终端::vECAgent 拉起终端::vdi_client，进入 §2.1

[atrust-login]
终端::vECAgent 调 GetAtrustInfo，向本地 aTrust 客户端问询同步状态
        │
        ▼
终端::aTrust 客户端 返回已登录票据
        │
        ▼
终端::CAuthAtrust 用票据免密登录 vdc，进入 §2.1
```

| 项 | 证据 |
|---|---|
| browser-login 端进程 | windows `vECAgent`（`web_agent.cpp:57 threadProc`、`:6 query_dispatch_internal`） |
| browser-login 日志 | `[I]:ecagent`、`web_agent` [READ] `vdi-kbs-workflow-windows.md:209,216` |
| atrust 端进程 | `vECAgent` + csclient（`app.cpp:156 GetAtrustInfo`、`CAuthAtrust.cpp:39 OnLogin`） |
| atrust 日志 | `[GetAtrustInfo] atrust_sync_query_status`、`AtrustLogin` |

失败断点：浏览器侧本地端口被占用/被安全软件拦截；Agent 未注册 URL 协议；aTrust 未登录或票据过期。

### 1.8 客户机认证（guest-login）/ 内嵌套登录（nest-login）

> **客户机认证（guest-login）支持端：仅瘦终端（android4 / android8 / debian）**
> **内嵌套登录（nest-login）外层支持全部终端（windows / mac / linux / debian / android4 / android8 及移动端），内层固定为虚拟机内的 windows 客户端**
> **外层终端的职责只有一个：把 VDC 地址端口与嵌套登录开关转发给虚拟机。** 真正的内嵌登录动作全部发生在虚拟机内部（`winAgent` 三进程 + 内层 `SangforCSClient`），**与外层是哪种终端无关**。
> **重要纠正**：本文前版把 guest-login 记为"PC 三端"，**该判断有误**。客户机认证是**瘦终端专属**机制。

#### 1.8.1 客户机认证（guest-login）—— 瘦终端 SN + auth_key 认证


> **链路**：终端::TCAgent 取本机 SN -> 终端::GuestAuth 启动认证 -> 终端::GuestAuth 向终端::TCAgentProxy 请求认证密钥 requestAuthKey，取得 auth_key -> 终端::GuestAuth POST /por/login_client.csp?type=cs&dev=<端>&dev_sn=<SN>&auth_key=<authKey> -> vdc::mod_twf_cluster 按 SN + auth_key 校验，签发登录态 -> 终端::GuestAuth **自动登录到资源页面**
> **严格支持端：android4 / android8（+ aphone）**——认证类 `GuestAuth`、端点 `/por/login_client.csp`。
> **debian 瘦终端走的是 twfid 认证**（`/por/login_sid.csp`，`login.js:71`），**没有** `login_client.csp`；广义上都属"免密自动登录"，但凭据不同（见本节末对照）。

**原理**：终端 agent 取本机 **SN（硬件序列号）** → vdi 客户端启动后携 SN 向 VDC 做**客户机认证** → 认证通过后**自动登录到资源页面**。

```
终端开机
        │
        ▼
终端::TCAgent 取本机 SN
        │   android4/android8: Common.getSerialNo() → SystemProperties "ro.product.serial"（fallback 到 hardSn）
        │   debian:   adesk 侧 sn（adeskSn）
        ▼
终端::GuestAuth 启动认证（认证类 GuestAuth，AUTH_GUEST=10）
        │
        ▼
终端::GuestAuth 向终端::TCAgentProxy 请求认证密钥 requestAuthKey()，取得 auth_key
        │
        ▼
终端::GuestAuth POST /por/login_client.csp?type=cs&dev=<端>&dev_sn=<SN>&auth_key=<authKey>
        │   body: sn_num=<SN>（SN 是认证主参数）
        ▼
vdc::mod_twf_cluster 按 SN + auth_key 校验，签发登录态
        │
        ▼
终端::GuestAuth **自动登录到资源页面**（免账号密码）
```

| 项 | 证据 |
|---|---|
| **认证类** | `GuestAuth`（`service/auth/GuestAuth.java`），`super(AUTH_GUEST)`；`AUTH_GUEST` 是 `Authentication.AUTH_GUEST = 10`，注释即"**客户机认证**"（`Authentication.java:38`），`case AUTH_GUEST: return new GuestAuth()`（`:105-106`） |
| **端点** | `/por/login_client.csp`（`GuestAuth.java:19`；android8 为 `:18`） |
| android4/android8 请求构造 | `url += AUTH_URL + getUrlSuffix() + "&auth_key=" + authkey`；`httpParams.put("sn_num", snNumber)`（`GuestAuth.java:24-38`） |
| SN 与 auth_key 来源 | SN：`AuthActivity.doGuestAuth()` → `Common.getSerialNo()` → `params.putString("sn_num", serial)`（`AuthActivity.java:1610-1615`）；auth_key：`TCAgentProxy.getInstance().requestAuthKey()`（**由终端 agent 提供**，体现"终端 agent 取 SN"的配合关系） |
| SN 取值 | `Common.getSerialNo()`（`service/utils/Common.java:280`）：优先 `hardSn`，否则反射读 `android.os.SystemProperties` 的 `ro.product.serial` |
| android8 | 与 android4 同构（`Android8.1/sangfor/apps/.../GuestAuth.java:18/26/28/31/36` 完全一致） |
| aphone | 同类也存在（`phone/VDIClient/Android/app/.../GuestAuth.java:18`） |
| 触发时机 | `AuthActivity.doGuestAuth()`（`:688` 调用点、`:1610` 定义），受 `mInitialAuth == AUTH_GUEST` 控制（`:1525/2058`） |
| debian | **无 `GuestAuth`/`login_client.csp`**：`adesk-ec/js/login.js:71 var TWFID_AUTH="/por/login_sid.csp"`（twfid 认证），`:1691` 拼 `dev_sn` + `twfid`；SN 变量 `adeskSn` |
| 日志 | android4/android8 tag `GuestAuth`（`Log.warn(TAG, "doRequestAuth url:"+url)`） |
| 失败断点 | 终端 SN 为空（`ro.product.serial` 读不到且 `hardSn` 空）；`requestAuthKey()` 失败（终端 agent 未就绪）；VDC 侧无该 SN 的绑定/授权记录 |

> **`login_client.csp` 与 `login_sid.csp` 的区别（易混）**：
> - `/por/login_client.csp` = **客户机认证**（`GuestAuth`，靠 **SN + auth_key**）——**android4/android8/aphone** 走这条；
> - `/por/login_sid.csp` = **twfid 认证**（`TwfidAuth`，靠**已存的 twfid**）——免密续期/自动登录，**debian/android4/android8/aphone/iphone** 均有此路径。
>
> 两者都是"自动登录"，但凭据不同：客户机认证凭硬件 SN，twfid 认证凭历史 cookie。

**PC 端为何没有**：PC 客户端也用 `dev_sn`，但那是**"PC 客户端 SN"**（由设备符 + 7 位 MAC 前缀共 10 位生成，`vdagent.cpp:357` 注释"dev_sn 固定由 `8PC` 等设备符 + 7位mac前缀共10位组成"、`Auth.cpp:5577 szPCClientSn`），**不是硬件 SN**，且 PC 端**不调 `login_sid.csp`**（全库 grep 确认：该端点仅见于 android4/android8/debian + aphone/iphone）。同理 aphone/iphone 也有 `login_sid.csp`（`TWFAuth.h:9`、`TwfidAuth.java:15`），但其 `dev=iphone`，属移动端的 twfid 免密机制。

#### 1.8.2 内嵌套登录（nest-login）—— 外层任一端，内层 windows 客户端


> **外层只做一件事：转发。** 外层终端把两项配置送进虚拟机——①VDC 的地址与端口；②嵌套登录是否启用。它**不参与**开关解析、不拉起内层客户端、不取 `auth_code`。**这四项全部由虚拟机内的 `winAgent` 完成**（见 `vdi-kbs-business-flows-winAgent.md` §3.6）。
>
> 各端的转发实现名不同，但**发的是同一条消息 `VD_AGENT_NESTED_LOGIN_INFO`、同一个结构 `VdcAddrPortInfo`**（索引 #49 支持全部端，外层仅转发）：
>
>| 终端 | 发送函数 | 开关来源 |
>|---|---|---|
>| windows | `RedClient::SendVdcAddrPortToAgent`（`SBCSession/red_client.cpp:2550`、`SfSpiceSession/red_client.cpp:6011`） | `SangforCore.dll` 的 `GetVdcAddrInfo` |
>| mac | `RedClient::send_agent_nested_login_info`（`libtgs/Source/spice/client/red_client.cpp:3710`） | `VDCConfigData` + 策略开关 |
>| linux | `RedClient::send_agent_nested_login_info`（`vdi-linux-client/src/vdi_session/spice-0.12.5/client/red_client.cpp:3412`） | 同上 |
>| debian | `RedClient::send_agent_nested_login_info`（`adesk-spicec/spice-0.12.5/client/red_client.cpp:3501`） | `vdc.conf` 的 `host`/`ip` + `httpsport` |
>| android4 / android8 | `TgsConn.sendIpAndPort` → `NSG_MAIN_TYPE_IP_PORT`（`aspice_service.c:1374`） | 登录 URL 拆分 + 策略 `enableSBCNest` |
>
> **各端还会在本地留一个"开关标志"**（debian/linux 写 `/run/adesk/nested_login_enable_flag`、android 写 `SharedPreferences: SBCNestConfig/enable`），**那只是本端自己用的标记，与虚拟机内的开关是两套**——排查时别把本端标志当成虚拟机的 `enable`。
>
> **链路**：终端::虚拟桌面会话进程 送入 VDC 地址端口 -> winAgent::RVLAgent 收地址并解析 `SBCNestConfig` 开关 -> winAgent::VDShell 拉起内层 vdi 客户端 -> 内层 vdi 客户端 向 winAgent::VDShell 请求认证信息 -> winAgent::VDAgent 向 ▶ vdc::agentd 换取 `auth_code` -> winAgent::VDShell 把 `auth_code` 交回内层客户端 -> 终端::CAuthNest OnLogin 以 `AUTH_NESTED` 提交 -> ▶ vdc::mod_twf_cluster 校验并建会话 -> 资源界面
```
① 终端::虚拟桌面会话进程 把 VDC 地址/端口送入虚拟机
        SPICE 主通道 VD_AGENT_NESTED_LOGIN_INFO
        │
        ▼
② winAgent::RVLAgent 收地址，并解析用户策略中的内嵌登录开关
        HandleVdcAddrInfo → NestedLogin\addr、\port
        ParseUserPolicy 读 <SBCNestConfig enable> → NestedLogin\enable
        │
        ▼
③ winAgent::VDShell 判断开关与端口，拉起内层 vdi 客户端
        BeginLaunchCSClient → LaunchCSClient → CreateProcessW(SangforCSClient.exe)
        │
        ▼
④ 内层 vdi 客户端 向 winAgent::VDShell 请求认证信息
        WM_NESTED_LOGIN_REQ → OnGetCSClientMsg → SMT_NESTED_LOGIN_REQ
        │
        ▼
⑤ winAgent::VDAgent 经 VDI 协议向 VDC 换取一次性 auth_code
        AMT_GET_VM_SSO_INFO_REQ → ◀ auth_code / auth_addr / auth_port
        → SMT_NESTED_LOGIN_RSP → winAgent::VDShell → WM_COPYDATA → 内层客户端
        │
        ▼
⑥ 终端::CAuthNest OnLogin，以 AUTH_NESTED 组装并提交认证请求
        │
        ▼
▶ vdc::mod_twf_cluster 按 AUTH_NESTED 校验并建立嵌套会话
        │
        ▼
终端::CAuthNest 持子会话进入资源界面（§2.1）
```

| 项 | 端进程 | 日志 |
|---|---|---|
| nest-login（内层） | windows csclient（`CAuthNest.cpp:120 OnLogin`、`:139 AUTH_NESTED`） | `NestedLogin`、`connect server failed` |
| nest-login（外层，各端实现名） | windows `RedClient::SendVdcAddrPortToAgent`；mac / linux `RedClient::send_agent_nested_login_info`；debian 同左；android4/android8 `TgsConn.sendIpAndPort` / `NSG_MAIN_TYPE_IP_PORT` | `get vdc addr info` / `Send ip(...) and port(...) to vm` |
| nest-login（服务侧） | winAgent `RVLAgent` / `VDShell` / `VDAgent` | `[NestedLogin]iEnable` / `uEnable` / `Req AuthCode from VDAgent is timeout` |

失败断点（按阶段）：② 策略未启用（`iEnable:0`）→ ③ 端口未写入（`not find port, kill timer`）或内层客户端残留（`cs client is exist`）→ ④⑤ VDShell 10 秒内未拿到 `auth_code`（`Req AuthCode from VDAgent is timeout`）→ ⑥ `AUTH_NESTED` 被服务端拒绝。

> **细节落点**：本端（内层客户端索取与提交 `auth_code`）见 `vdi-kbs-business-flows-windows.md` §3.25；桌面云模块侧（`RVLAgent`/`VDShell`/`VDAgent`）见 `vdi-kbs-business-flows-winAgent.md` §3.6。

> **区分要点**：`guest-login`（客户机认证）是**瘦终端用 SN 免密登录**；`nest-login`（内嵌套登录）是**虚拟机内嵌套认证**——外层已登录，内层再由桌面内 Agent 向 VDC 要一次性 `auth_code` 免密登录。两者名字相近但机制、端、端点完全不同。timequery 长连接的 `EC_TIMEQRY_REQ_MSG_TYPE_NESTED_LOGIN`（见 §1.5）服务于后者：内层客户端的长连接会被 ▶ `vdc::tcmgrd` 标记为嵌套客户端（`NestedClient`/`AckNestedClient`），从而跳过主会话的保活与准入检查。

---

## 2. 资源获取类

### 2.1 资源请求（client-rclist）


> **链路**：终端::vdi_client 在认证成功后调用 GetAllConfig -> 终端::AuthService GET /por/rclist.csp?type=cs&dev=win-pc… -> vdc::mod_twf_cluster 按 twfid 查用户可见资源，返回 rclist 列表 -> 终端::AuthService 解析并写入 g_SvpnConfigData.Rclist -> 终端::WebSyner 推送页面，渲染资源列表
> 支持端：全部 8 端

```
终端::vdi_client 在认证成功后调用 GetAllConfig()
        │
        ▼
终端::AuthService GET /por/rclist.csp?type=cs&dev=win-pc…
        │   （aspace/UDM 环境走 /por/udm_rclist.csp 或 udm_get_rclist）
        ▼
vdc::mod_twf_cluster(rclist servlet) 按 twfid 查用户可见资源，返回 rclist 列表
        │   （UDM 环境由 vdc::udmd 生成该用户的资源清单）
        ▼
终端::AuthService 解析并写入 g_SvpnConfigData.Rclist
        │
        ▼
终端::WebSyner 推送页面，渲染资源列表
```

| 项 | 证据 |
|---|---|
| 端进程 | windows csclient / `SfRemoteAppClient`；android4/android8 `EasyConnect`（`RcGrpFragment.java:270`） |
| 平台侧 | `mod_twf_cluster` 的 rclist servlet；UDM 侧 `udm_rclist.c:434` |
| 日志 | windows `Auth.cpp:1961`（`/por/rclist.csp`）、`:9036`（`udm_rclist.csp`）；关键字 `rclist.csp`、`RclistData]` |
| 失败断点 | rclist 返回空/解析失败；TWFID 失效；页面侧 `MSG_RESOURCE` 未收到 |

### 2.2 资源配置请求（client-rcvisitor）


> **链路**：终端::ResourcePage 点击资源 -> 终端::TsCommV53 向 vdc 建立 TCP 连接 -> 终端::TsCommV53 完成 TLS/SSL 握手，再做应用层加密握手 handshake -> 终端::TsCommV53 发送配置查询报文 RAPP_TSMSG_QUERY_RES -> vdc::mod_twf_cluster 按资源 id 返回该资源的配置 + 策略信息 -> 终端::TsCommV53 解析入内存 -> 终端::TsCommV53 关闭连接，交由终端::vdi_client 按协议拉起会话
> 支持端：全部 8 端
> **重要澄清（1）**：**不存在独立的 rcvisitor 服务**，`rcvisitor` 只是业务名（全库 grep 零命中，见 `vdi-kbs-process.md` §9 第 3 项）。
> **重要澄清（2）**：资源配置请求**不是 HTTP servlet 调用**，而是**向 VDC 建立 TLS 的 TCP 长连接**，按**资源 id** 请求该资源对应的**配置与策略**，收到后连接即关闭。

```
终端::ResourcePage 点击资源（拿到资源 id / rcId）
        │
        ▼
终端::TsCommV53 向 vdc 建立 TCP 连接（地址取 GLOBAL_HOST_KEY，如 https://<vdc>:443）
        │
        ▼
终端::TsCommV53 完成 TLS/SSL 握手，再做应用层加密握手 handshake()
        │   头部 VpnConstants.RAPP_CLIENT_SYN_FIXHEADER_V3，长度含 VPN_SSL_HEADER_LEN
        ▼
终端::TsCommV53 发送配置查询报文 RAPP_TSMSG_QUERY_RES
        │   STRID_RCID = <资源 id>
        │   STRID_TWFID = <在线用户 cookie>   ← 鉴权
        ▼
vdc::mod_twf_cluster 按资源 id 返回该资源的配置 + 策略信息
        │   （地址/端口/协议/显示参数/水印/剪贴板/USB/磁盘等开关）
        ▼
终端::TsCommV53 解析入内存（CsService 的 conf 结构 / Bundle）
        │
        ▼
终端::TsCommV53 关闭连接，交由终端::vdi_client 按协议拉起会话（见 §3）
```

**android4 瘦终端的实现：`TsCommV53`**

| 项 | 证据 |
|---|---|
| 类 | `TsCommV53 extends TsComm`（`rdp/proto/comm/TsCommV53.java`；android8 同构） |
| 建立连接 | `QueryTask.run()` → `tcp.connectEx(...)`（`TsComm.java`，地址来自 `SettingManager.GLOBAL_HOST_KEY`） |
| 加密握手 | `handshake()`：`VpnConstants.RAPP_CLIENT_SYN_FIXHEADER_V3` + `VPN_SSL_HEADER_LEN` → `dataCrypt()`（`TsCommV53.java:62-80`） |
| 查询报文 | `pushConfQueryHeader()` → `RAPP_TSMSG_QUERY_RES`；`putString(STRID_RCID, rcId)`、`putString(STRID_TWFID, twfid)` |
| 结果回传 | `notifyQueryFinished(bundle)` → `MSG_QUERY_CONF_FINISH`（`TsComm.java`） |
| 同类族 | `TsCommVDI40`（4.0 协议）/ `TsCommVDI40Base` / `TsCommDkey`（UKey）/ `TsCommPower`（电源）/ `TsCommSnapshot`（快照）——**同一 TLS 通道，不同报文类型** |
| 辅助控制 | `csService.shouldWaitForSessionCloseEnd()`（等上次 spice 会话关闭）、`useCacheVisit(bundle)`（可用缓存则不请求） |
| 失败断点 | TLS 握手失败；`RAPP_TSMSG_QUERY_RES` 无响应或超时；twfid 失效（需重登）；资源 id 不存在/已删除；上一次会话未关闭导致等待超时 |

**与 HTTP 端点的分工（务必分清）**

| 通道 | 用途 | 关键锚点 |
|---|---|---|
| **TLS TCP + `RAPP_TSMSG_QUERY_RES`** | **单个资源的配置与策略**（点资源后要做的事） | `TsCommV53.java`（android4/android8） |
| `/por/rclist.csp` | 用户**资源列表**（登录后列表页，HTTP） | `Auth.cpp:1961/9266` |
| `/por/conf.csp` | **用户/客户端全局配置**（HTTP） | `Auth.cpp:1980/9189` |
| `/por/udm_get_rclist.csp` | aspace/UDM 变体的资源列表（HTTP） | `udm_rclist.c:434`、`Auth.cpp:9036` |

> **排障提示**：用户"点资源转圈/打不开"时，若 `/por/rclist.csp` 正常（列表能显示），说明问题在**资源配置请求**这条 TLS TCP 上——应抓 VDC 443 的 TCP 流看 `RAPP_TSMSG_QUERY_RES` 是否有回包，而不是继续查 HTTP 接口。

> **windows 侧的等价实现已定位**：不是 `TsComm` 这个类名，而是 `SvpnSyncer`——它在 `SvpnSyncer.cpp:475` 用 `RAPP_MakeHeader(header, CMT_QUERY_RES, ...)` 组 `CM_QUERY_RES` 报文（结构见 `proto_remoteapp.h:848`，含 `nResId`/`szTwfId`/`uAllRappIds`）后发往服务端，与 mac/linux 的 `TsComm` 是同一协议的不同实现。[READ]
>
> **mac/linux 侧**：沿用 `TsComm`/`VpnConstants`（源码在各自客户端树，不在 `wins`），**本册未逐行核对，标注为 `[INFER]`**。

---

## 3. 会话接入类

### 3.1 虚拟桌面通道连接（vdesk-connect）


> **链路**：终端::ResourcePage 点击独享桌面资源，向 vdc 请求资源配置 -> 终端::vdi_client 解析配置并检查虚拟机状态 -> 终端::vdi_client 拉起资源会话进程 -> 终端::RVLSession 主通道连接 qemu::spice-server -> 终端::RVLSession 握手协商 -> qemu::spice-server 回 SPICE_MSG_MAIN_INIT -> qemu::spice-server 回 SPICE_MSG_MAIN_CHANNELS_LIST -> 终端::RVLSession 按清单挂载子通道 -> qemu::spice-server 在 agent 连上后发 SPICE_MSG_MAIN_AGENT_START -> 终端::RVLSession 调 send_agent_monitors_config 下发显示配置 -> 虚拟机服务端::vdagent 收到 monitors config，设置客户机显示模式 -> 终端::RVLSession 显示通道开始收图像，其它通道按需握手
> 支持端：全部 8 端

```
终端::ResourcePage 点击独享桌面资源，向 vdc 请求资源配置（§2.2）
        │
        ▼
终端::vdi_client 解析配置并检查虚拟机状态（未开机则轮询开机 csp）
        │
        ▼
终端::vdi_client 拉起资源会话进程 —— android4/android8/aphone/iphone 是单进程内会话；windows/mac/linux/debian 是多进程
        │   windows: 终端::RVLSession.exe -s <sessionid> <connid>
        │   linux: 终端::vdi_client fork 终端::vdi_session
        ▼
终端::RVLSession 主通道连接 qemu::spice-server —— 直连 / VDC 代理 / AD 代理
        │
        ▼
终端::RVLSession 握手协商：resolve/connect（unsecure 失败→secure；协议2失败→重试1）→ link
        │
        ▼
qemu::spice-server 回 SPICE_MSG_MAIN_INIT（session_id / agent_connected / mouse_mode）
        │
        ▼
qemu::spice-server 回 SPICE_MSG_MAIN_CHANNELS_LIST（或 channels_list_FOR_SDX）
        │
        ▼
终端::RVLSession 按清单挂载子通道
        │
        ▼
qemu::spice-server 在 agent 连上后发 SPICE_MSG_MAIN_AGENT_START
        │
        ▼
终端::RVLSession 调 send_agent_monitors_config() 下发显示配置
        │   （分辨率、dpi、分辨率列表、显示器个数）
        ▼
虚拟机服务端::vdagent 收到 monitors config，设置客户机显示模式
        │
        ▼
终端::RVLSession 显示通道开始收图像（§4.1），其它通道按需握手
```

| 项 | 证据 |
|---|---|
| 端进程 | windows `RVLSession.exe`（`SfSpiceSession`）；linux `vdi_session`；mac `RVLSession.app`；debian `adesk-spicec`；android4/android8 内嵌 |
| 通道号 | main=1、display=2、inputs=3、cursor=4、playback=5、record=6、clipboard=8（虚拟桌面场景不用 8，见 §5.1） |
| 平台侧 | `qemu`（hci 中称 srap-server，把 QXL 命令流编码为 SRAP） |
| 日志 | `rvlsession_*.log`、`vdi_client*.log`；服务端 `sfvt_qemu_<vmid>.log` |
| 关键字 | `establishes connection successfully`（`red_channel.cpp:566`）、`bSrvrCapHighRes`（`red_client.cpp:3556`）、`calling main to connect...`（`:1644`） |
| 失败断点 | `on conncet failed notify appclient`（`application.cpp:2488`，原文拼写如此）、`connect info:%s faild!`（`:2512`）；MAIN_INIT 超时；channels_list 缺通道 |

### 3.2 sbc1 远程应用通道连接（sbc1-connect）


> **链路**：终端::ResourcePage 点击 sbc1 远程应用资源，向 vdc 取资源配置 -> 终端::vdi_client 拉起 sbc1 会话进程 -> 终端::SRAPSession2 主通道连接 sbc1应用服务端::SRAPSrv 或客户机 RDP 服务 -> sbc1应用服务端::SRAPSrv 孵化 sbc1应用服务端::SRAPWorker -> 终端::SRAPSession2 与 sbc1应用服务端::SRAPWorker 握手协商 -> 终端::SRAPSession2 发 startapp 消息 -> sbc1应用服务端::SRAPWorker 转交 sbc1应用服务端::app_agent 拉起目标应用 -> sbc1应用服务端::app_agent 回传窗口信息并开始刷新画面 -> 终端::SRAPSession2 创建本地窗口，接收应用画面并显示
> 支持端：windows / mac / linux / android4 / android8
> 不支持端：debian / aphone / iphone（debian 的 `adesk-spicec` 只承载虚拟桌面/sbc2/PC 工作站，索引 #8–14 不含 debian）

```
终端::ResourcePage 点击 sbc1 远程应用资源，向 vdc 取资源配置（§2.2）
        │
        ▼
终端::vdi_client 拉起 sbc1 会话进程 —— windows `SRAPSession2.exe`/`SRAPSession.exe`；mac `RSessionClient.app`；linux `rapp_session`；android4/android8 NgsConn
        │
        ▼
终端::SRAPSession2 主通道连接 sbc1应用服务端::SRAPSrv(7171) 或客户机 RDP 服务
        │
        ▼
sbc1应用服务端::SRAPSrv 孵化 sbc1应用服务端::SRAPWorker(7172)
        │
        ▼
终端::SRAPSession2 与 sbc1应用服务端::SRAPWorker 握手协商（rdp_connect / sec_connect → LOGON → caps）
        │
        ▼
终端::SRAPSession2 发 startapp 消息
        │
        ▼
sbc1应用服务端::SRAPWorker 转交 sbc1应用服务端::app_agent 拉起目标应用
        │
        ▼
sbc1应用服务端::app_agent 回传窗口信息（大小/位置/属性）并开始刷新画面
        │
        ▼
终端::SRAPSession2 创建本地窗口，接收应用画面并显示
```

| 项 | 证据 |
|---|---|
| 端进程 | windows `SRAPSession2.exe`；mac `RSessionClient.app`（NGS，`ngs_new(NGS_VERSION=1)`+FreeRDP 1.1.0）；linux `rapp_session`（FreeRDP）；android4/android8 NgsConn |
| 平台侧 | `SRAPSrv.exe`(7171) → `SRAPWorker.exe`(7172，调试 7175) → 本机 RDP/终端服务 |
| 日志 | `SRAPSrv.exe_<pid>_<ts>.log`、`slog<N>.txt`、`SRAPWorker.log`、`app_shell.log`、`app_agent.log` |
| 关键字 | `Connect accept failed!`（`SRAPWorker/main.c:70`）、`srap_send_caps_ack fail`（`conn_init.c:1672`） |
| 失败断点 | SRAPSrv 未起/7171 被占；Worker 孵化失败；RDP LOGON 拒绝；startapp 未回窗口信息 |

### 3.3 虚拟桌面重连（vdesk-reconnect）/ sbc2 通道重连（sbc2-reconnect）


> **链路**：终端::red_channel 检测到通道断开 -> 终端::red_channel 触发 on_connect_fail，回调 NotifyAppClientConnectFail -> 终端::red_channel 投递 WM_SRAP_SESSION_RECONNECT 给终端::appclient -> 终端::appclient 重建**整会话**→ 重走 §3.1 握手 -> 终端::red_channel 发现服务端版本不匹配时自动降协议重试
> vdesk-reconnect 支持端：全部 8 端；sbc2-reconnect 支持端：仅 windows/mac/linux
> sbc1 重连见 §4.3

```
终端::red_channel 检测到通道断开（网络抖动 / 代理切换 / 服务端重启）
        │
        ▼
终端::red_channel on_connect_fail() → NotifyAppClientConnectFail()
        │
        ▼
终端::red_channel 投递 WM_SRAP_SESSION_RECONNECT 给终端::appclient
        │
        ▼
终端::appclient 重建**整会话**（不是只重连单通道）→ 重走 §3.1 握手
        │
        ▼
超时放弃：RECONNECT_DLG_CREATE_TIMEROUT 40000ms
        │   g_bReconFailed=1 后打印 "Reconnect timeout. don't reconnect any more."
        ▼
终端::red_channel 发现服务端版本不匹配时自动降协议重试（red_channel.cpp:600-606）
```

| 项 | 证据 |
|---|---|
| 端进程 | windows `SfSpiceSession`/`SBCSession`（共用 `application.cpp` 结构）；linux `vdi_client` 重拉 `vdi_session`；mac `SfSessionMgr` 重拉 `RVLSession.app` |
| 日志 | `NotifyAppClientConnectFail`（`red_channel.cpp:581`）、`on conncet failed notify appclient`（`application.cpp:2488`）、`find appclient hwnd failed`（`:2493`） |
| 失败断点 | appclient 窗口找不到（`find appclient hwnd failed`）；POST 消息失败；40s 超时；sbc2 另需 xhost 8800-8809 端口可 bind |

> **sbc2 的兼容性设计**：`sdxhost` 按固定规则生成 ticket，使重连能复用同一 ticket（`sdx/xhost/main.cc:69`）；客户端 sdx-net 用 `SDXN_LINK_SWITCH_MODE_TYPE_AUTO` 选路（`SBCSession/red_client.cpp:265`）[READ]。

### 3.4 sbc2 远程应用通道连接（sbc2-connect）


> **链路**：终端::ResourcePage 点击 sbc2 远程应用资源，向 vdc 取资源配置 -> 终端::vdi_client 拉起 sbc2 会话进程 -> 终端::SBCSession 主通道连接 sbc2应用服务端::sdxhost -> 终端::SBCSession 与 sbc2应用服务端::sdxhost 做 SDX 握手 -> sbc2应用服务端::sdxhost 回 SPICE_MSG_MAIN_CHANNELS_LIST_FOR_SDX -> 终端::SBCSession 挂载 display/inputs/playback/record 子通道 -> 终端::SBCSession 发 startapp -> sbc2应用服务端::sdxhost 拉起应用并回传画面 -> 终端::SBCSession 把非应用画面设为透明区，与本地桌面融合显示
> **支持端：仅 windows / mac / linux**
> 不支持端：android4 / android8 / debian / aphone / iphone（debian 全仓无 `sbc_taskbar`/`SbcTaskbar` 实现，见 `vdi-kbs-process.md` §2.5.1）

```
终端::ResourcePage 点击 sbc2 远程应用资源，向 vdc 取资源配置（§2.2）
        │
        ▼
终端::vdi_client 拉起 sbc2 会话进程 —— windows `SBCSession.exe`；mac `RVLSession.app`(rid=sdx_sbc)；linux `vdi_session --rctype RC_TYPE_SPICEC_SBC`
        │
        ▼
终端::SBCSession 主通道连接 sbc2应用服务端::sdxhost（客户机内 `sdxhost.exe`，即 `sbc2应用服务端`，监听 8800-8809，实测常用 8803）
        │
        ▼
终端::SBCSession 与 sbc2应用服务端::sdxhost 做 SDX 握手（SDXN_PROXY_HANDSHAKE_TIMEOUT 约束超时）
        │
        ▼
sbc2应用服务端::sdxhost 回 SPICE_MSG_MAIN_CHANNELS_LIST_FOR_SDX
        │
        ▼
终端::SBCSession 挂载 display/inputs/playback/record 子通道
        │
        ▼
终端::SBCSession 发 startapp
        │
        ▼
sbc2应用服务端::sdxhost 拉起应用并回传画面（经 xcapture 采集、xsound 送音频）
        │
        ▼
终端::SBCSession 把非应用画面设为透明区，与本地桌面融合显示
```

| 项 | 证据 |
|---|---|
| 端进程 | windows `SBCSession.exe` + `SBCTaskbar.exe`；mac `RVLSession.app` + `SbcTaskbar.app`；linux `vdi_session` + `sbc_taskbar` |
| 平台侧 | `sdxhost.exe`（8800-8809）孵化 `xcapture`/`xinput`/`xsound` |
| 日志 | 客户端 `SBCSession_*.log` / `RVLSession.log`；服务端 `sdx_<user>.log`（xlog 汇聚） |
| 关键字 | `SDXN_PROXY_HANDSHAKE_TIMEOUT`（定义 `SBCSession/red_client.cpp:81`，值 10 秒；使用 `:262`）、`channels_list_FOR_SDX` |
| 失败断点 | 8800-8809 全被占用/bind 失败；握手超时；android4/android8 被过滤（`ResourceManager.java:1188` 过滤 protocol 2.0）；xhost 未起 |

---

## 4. 通道数据流类

### 4.1 虚拟桌面 input / 显示（vdesk-input / vdesk-display）

> 支持端：全部 8 端（input / 显示 / 2D；4.1.4 的 3D SGAX/SGAX2 支持面见该节）

#### 4.1.1 鼠标输入（走 agent）


> **链路**：终端::RVLSession 收到本地鼠标事件，经 inputs 通道发 SPICE_MSGC_INPUTS_MOUSE_MOTION -> qemu::spice-server 在 mouse_mode=AGENT 时走 reds_handle_agent_mouse_event -> qemu::spice-server vioport 写 VD_AGENT_MOUSE_STATE 到 virtio-serial 端口 -> 虚拟机服务端::RVLAgent SendInput 或 IOCTL_VMOUSE_SEND注入系统
```
终端::RVLSession 收到本地鼠标事件，经 inputs 通道发 SPICE_MSGC_INPUTS_MOUSE_MOTION
        │
        ▼
qemu::spice-server 在 mouse_mode=AGENT 时走 reds_handle_agent_mouse_event
        │
        ▼
qemu::spice-server vioport 写 VD_AGENT_MOUSE_STATE 到 virtio-serial 端口
        │   （路径常量 `VIOSERIAL_PORT_PATH` = `\\.\Global\com.redhat.spice.0`，`vdagent.cpp:2170`）
        ▼
虚拟机服务端::RVLAgent SendInput 或 IOCTL_VMOUSE_SEND（设备 \\.\SangforVMice）注入系统
```

#### 4.1.2 键盘输入（走 PS/2，不经 agent）


> **链路**：终端::RVLSession 收到本地键盘事件，经 inputs 通道发 SPICE_MSGC_INPUTS_KEY_DOWN/UP -> qemu::spice-server push_keycode 拆字节 code set 1 -> qemu::spice-server 注入 PS/2 中断 -> 虚拟机服务端::guest 键盘驱动 把扫描码交给客户机系统
```
终端::RVLSession 收到本地键盘事件，经 inputs 通道发 SPICE_MSGC_INPUTS_KEY_DOWN/UP
        │
        ▼
qemu::spice-server push_keycode 拆字节 code set 1
        │
        ▼
qemu::spice-server 注入 PS/2(i8042) 中断
        │
        ▼
虚拟机服务端::guest 键盘驱动 把扫描码交给客户机系统（不经 agent）
```

#### 4.1.3 2D 画面（qxl / TitanGPU）


> **链路**：虚拟机服务端::qxl/TitanGPU 驱动 产生画面更新并推给宿主 -> qemu::spice-server 编码 -> qemu::spice-server 经 display 通道发 SPICE_MSG_DISPLAY_DRAW_COPY / STREAM_DATA / STREAM_DATA_V2 -> 终端::RVLSession 收 SURFACE_CREATE -> 终端::StreamDecoder 解码 -> 终端::RVLSession 渲染到窗口
```
虚拟机服务端::qxl/TitanGPU 驱动 产生画面更新并推给宿主
        │
        ▼
qemu::spice-server 编码（mjpeg/glz/h264）
        │
        ▼
qemu::spice-server 经 display 通道发 SPICE_MSG_DISPLAY_DRAW_COPY / STREAM_DATA / STREAM_DATA_V2
        │
        ▼
终端::RVLSession 收 SURFACE_CREATE
        │
        ▼
终端::StreamDecoder（mjpeg_decoder/h264_decoder） 解码
        │
        ▼
终端::RVLSession 渲染到窗口
```

#### 4.1.4 3D 画面（SGAX / SGAX2）

> 支持端：SGAX（#24）windows / mac / linux / android4 / android8；SGAX2（#25）windows / debian
> 不支持端：SGAX 不支持 debian / aphone / iphone；SGAX2 不支持 mac / linux / android4 / android8 / aphone / iphone


> **链路**：虚拟机服务端::GPCapture 抓图 -> 虚拟机服务端::GPCapture 编码 -> 虚拟机服务端::fp-driver 通过 fastpath PCI 设备写入 -> qemu::fp-channel 从 fastpath 设备读出数据 -> qemu::host-renderer 经 **Unix 域套接字**转发 -> 终端::libsgax 接收数据 -> 终端::libsgax 解码 -> 终端::libsgax 渲染
**两条链路的传输路径完全不同**——SGAX 走**独立的 fastpath PCI 设备**，SGAX2 复用 **qxl→qemu 显示通道**。这是排障时必须先分清的第一件事。

##### SGAX（1.0）—— 走 fastpath PCI 设备 + host-render

```
虚拟机服务端::GPCapture 抓图（VDGAX/G2H/Titan3D/gl/frontend/GPCapture）
        │
        ▼
虚拟机服务端::GPCapture 编码
        │
        ▼
虚拟机服务端::fp-driver 通过 fastpath PCI 设备写入
        │   独立 PCI 虚拟设备（host 侧 QEMU 提供）；PCI_DEVICE_ID_FASTPATH 0x1010
        ▼
qemu::fp-channel 从 fastpath 设备读出数据
        │
        ▼
qemu::host-renderer 经 **Unix 域套接字**转发（host-renderer/host-renderer.c）
        │   （AF_UNIX + SOCK_STREAM；套接字名由 shm_msg_set_unix_socket_name 下发）
        ▼
终端::libsgax 接收数据（libsrapcPlugin/libsgax）
        │
        ▼
终端::libsgax 解码（sgax_decode.h）
        │
        ▼
终端::libsgax 渲染（sgax_opengl_shader.h，OpenGL）
```

| 项 | 证据 |
|---|---|
| guest 抓图/编码 | `VDGAX/G2H/Titan3D/gl/frontend/GPCapture`，日志 `GPCapture.log` |
| fastpath 设备 | `fast-path-def.h`：`PCI_DEVICE_ID_FASTPATH 0x1010`；通道 `fp-channel/fp-channel.c`；驱动 `fp-drivers/`；套件 `TitanFPDriver` |
| host 转发 | `host-renderer/host-renderer.c`：`socket(AF_UNIX, SOCK_STREAM)`（`:406`）、`bind()` 到配置的 unix_name（`:418`）、共享内存消息头 `shm_msg_head` |
| 终端模块 | `libsrapcPlugin/libsgax/{libsgax.cpp, sgax_decode.h, sgax_opengl_shader.h}`；封装 `SfSpiceSession/windows/SgaxWrapper.{h,cpp}` |
| 启用判定 | `[libsgax] vm use sgax1.0`（`red_client.cpp:3886`）；`SgaxWrapper::sgax_use_vgpu()`；`is_sgax1()` 时关闭 2D 渲染（`screen.cpp:647-658`） |
| 日志 | guest `GPCapture.log`；host 侧 host-renderer 的 `sfvt_renderer_*.log`；终端 `rvlsession_*.log` |
| 失败断点 | GPCapture 未启动/编码器不可用；fastpath 设备未挂载（PCI ID 0x1010 缺失）；host-renderer 未监听对应 unix socket（`failed to bind socket`）；终端 `libsgax` 加载失败 |

** 注意 :SGAX1仅支持有损压缩（单流YUV420采样的H264流）、无损压缩（单流YUV444采样的H264流），最大仅支持1920x1200@60fps **

##### SGAX2 —— 走 qxl 驱动 + qemu 显示通道

```
虚拟机服务端::guest 桌面窗口 更新画面
        │
        ▼
虚拟机服务端::VDDisplay 抓图（VDDisplay.exe，由 VDDisplayService.exe 托管）
        │
        ▼
虚拟机服务端::VDDisplay 编码
        │
        ▼
虚拟机服务端::qxl 驱动 经设备 \\.\SangforGPU 发 IOCTL
        │   IOCTL_QXL_CREATE_STREAM / IOCTL_QXL_SEND_STREAM_DATA
        ▼
qemu::spice-server 把 stream 数据转成显示通道消息
        │
        ▼
终端::RVLSession display 通道接收（与 2D 共用 display 通道）
        │
        ▼
终端::MixWrapper 解码（H264/PLZ；非 420 走 SdxFrameUseSgax）
        │
        ▼
终端::RVLSession 渲染
```

| 项 | 证据 |
|---|---|
| guest 抓图/编码 | `wins/x86/vRemoteApp/vDesktopServ/VDDisplay/VDDisplay/VDDisplay.cpp`，日志 `vddisplay.log` |
| qxl ioctl | `DisplayChannel.h:6 WIN10QXLSYMBOL = "\\\\.\\SangforGPU"`；`DisplayChannel.cpp:23-24 IOCTL_QXL_CREATE_STREAM` 字符串、`:180 SendData(IOCTL_QXL_CREATE_STREAM, ...)`、`TitanStreamCreate` |
| 平台侧 | qemu(spice-server) display 通道 |
| 终端解码 | `handle_frame_data_for_sdx` 解析 `SdxMixFrame`；非 420 走 `SdxFrameUseSgax`，否则 `MixWrapper` 解 H264/PLZ（`display_channel.cpp:2745-2794,2615-2621`） |
| 区分标记 | `SPICE_MSG_DISPLAY_SDX_FRAME_DATA`（`display_channel.cpp:1633`） |
| 失败断点 | `invalide stream type`（`:2759`）、`invalid msg size`（`:2750`）；`\\.\SangforGPU` 打不开；VDDisplay 编码器（NVENC/AMF）初始化失败；qemu 未下发 display 通道 |

** 注意 :SGAX2仅支持有损压缩（单流YUV420采样的H264流）、无损压缩（单流YUV444采样的H264流）、双流无损（双流YUV420采样的H264流）、切换2D显示协议，最大仅支持1920x1200@144fps **

> **一句话区分**：**SGAX = 旁路 fastpath 专有设备**（不经 qemu display 通道，host-renderer 用 Unix socket 转发）；**SGAX2 = 复用 qxl/qemu display 通道**（与 2D 同一条路，只是帧数据带 SGAX 标记）。抓包或查日志时，SGAX 问题看 `fastpath`/`host-renderer` 与 unix socket，SGAX2 问题看 `display` 通道与 `\\.\SangforGPU`。

| 项 | 证据 |
|---|---|
| 日志文件 | `rvlsession_*.log`、`sfvt_qemu_<vmid>.log`、`vdagent.log`、`rvlagent.log` |
| 关键字 | input：`recv key down, code 0x%x`（`inputs-channel.cpp:493`）、`IOCTL_VMOUSE_SEND failed, err=%u.`（`RelativeMouse.cpp:1562`，`vdagent.cpp:958` 亦有同 IOCTL）；display：`sending full monitors config`、`display config sent`、`display options have been ignored`（`red_client.cpp:3439`）；3D：`invalide stream type`（`display_channel.cpp:2759`）、`invalid msg size`（`:2750`） |
| 失败断点 | agent 未 attach → `reds_handle_agent_mouse_event` 直接 return（`reds.cpp:1216`）；`SangforVMice` 打不开则退回 API 注入；`SURFACE_CREATE` 失败→黑屏 |

### 4.2 虚拟桌面水印 / 放音 / 录音 / 分辨率（vdesk-watermark / playback / record / resolution）

> 支持端：全部 8 端

#### 4.2.1 水印


> **链路**：终端::RVLSession 启动并解析资源配置中的水印设置 -> 虚拟机服务端::WinserverWaterMark 读取水印设置 -> 虚拟机服务端::WinserverWaterMark CreateDIBSection 生成水印位图，DrawMultiWaterMark 绘制内容 -> 虚拟机服务端::WinserverWaterMark UpdateLayeredWindow 叠加到客户机画面 -> 虚拟机服务端::WinserverWaterMark 定时器驱动 -> 终端::WatermarkMgr 调 SetWaterMarkSettings → 终端::WaterMark::UpdateWaterMark
```
终端::RVLSession 启动并解析资源配置中的水印设置（来自 §2.2 的 conf）
        │  未开启 → 打印 "WaterMark not Enable." 直接返回
        ▼
虚拟机服务端::WinserverWaterMark 读取水印设置（ReadWaterMarkSettingInfo）
        │
        ▼
虚拟机服务端::WinserverWaterMark CreateDIBSection 生成水印位图，DrawMultiWaterMark 绘制内容
        │
        ▼
虚拟机服务端::WinserverWaterMark UpdateLayeredWindow(ULW_ALPHA) 叠加到客户机画面
        │
        ▼
虚拟机服务端::WinserverWaterMark 定时器驱动：TID_REDRAW 60s 刷新内容、TID_TOPMOST 1s 置顶
        │
        ▼
终端::WatermarkMgr 调 SetWaterMarkSettings → 终端::WaterMark::UpdateWaterMark
        （画面 resize / 窗口切换时重绘）
```

| 项 | 证据 |
|---|---|
| windows `虚拟机服务端` | `WinserverWaterMark.exe`：`ReadWaterMarkSettingInfo`（`waterMark.cpp:145`）、`CreateDIBSection`（`:577`）、`UpdateLayeredWindow`（`:637`） |
| windows 客户端侧 | `WatermarkMgr.cpp:129-148`、`WaterMark.cpp:578-640`、`screen.cpp:2228-2245` |
| windows 日志 | 客户机（`虚拟机服务端`）`waterMark.log`；关键字 `UpdateWaterMark hide watermark %d`、`CreateDIBSection failed`、`UpdateLayeredWindow failed` |
| linux 客户端侧 | **独立实现 `AdeskWaterMark`**：`vdi_session/spice-0.12.5/client/watermark.{h,cpp}`，用 **cairo** 绘制；`x11/red_window.cpp:2268 new AdeskWaterMark(*_red_window)` 创建；`mix_render.h:167` / `red_drawable.cpp:220` 参与合成 |
| linux 日志关键字 | `watermark = %d  waterheight = %d currentwidth = %d currentheight = %d screen_id = %d`、`start watermark thread success`、`watermark thread End!`、`create AdeskWaterMark failed!`、`watermark conf is NULL, return it!` |
| mac 客户端侧 | **独立实现 `WaterMarkView`**（Cocoa 视图）：`RVLSession/RVLSession/Source/WaterMarkView.m`，由 `SfView` 挂载/驱动重绘 |
| android4/android8 客户端侧 | **独立实现 `WaterMarkView.java`**（Android `View` 子类）：`EasyConnect/src/com/sangfor/vpn/client/rdp/session/WaterMarkView.java`（android8 路径同构）；`extends View`，`onDraw` 绘制 Bitmap，**独立 `HandlerThread("WaterMarkHandlerThread")`** 驱动位图更新（`:253-255`），时间刷新用 `System.currentTimeMillis()`（`:219`）；由 `RdpViewActivity.java:435` 从 bundle 取 `MsgConstants.STRING_WM_SETTINGS` 后创建 |
| debian 客户端侧 | **两层实现**：① 会话内 `CWatermarkMgr`（`adesk-spicec/spice-0.12.5/client/red_client.cpp`，配置来自 `VDCConfigData::get_watermark_conf()`）；② 水印窗口 `AdeskWaterMark`（Qt `QWidget`，`adesk-common/adesk-bar/adesk-bar-src/waterMark.{h,cpp}`），由 `adesk-bar` 承载，配置来自 `m_adeskbar->m_waterMark` |
| debian 日志关键字 | `new AdeskWaterMark, m_id:%d`、`no waterMark need!`、`watermark_settings:%d,watermark_type_face:%d,watermark_tran:%d,watermark_slope:%d,…vdi_name[%s],vm_ip[%s],vm_mac[%s],vm_time[%s]`（`waterMark.cpp:35/74/113`）；`[CWatermarkMgr::update_watermark_guest_address]the guest address not update`（`red_client.cpp:3719`） |
| 失败断点（通用） | 开关位未置（不建窗口/直接 return，debian 打 `no waterMark need!`）；windows 大分辨率下 GDI 内存不足导致 `CreateDIBSection failed`；linux `create AdeskWaterMark failed!`（显存/surface 申请失败）；debian `m_adeskbar is NULL`（`waterMark.cpp:63`） |

**水印配置位（三端共用同一套语义）**：`MASK_VDI_USER_NAME` / `MASK_GUEST_IP` / `MASK_GUEST_MAC` / `MASK_VDC_TIME` / `MULTI_WATERMARK`（`MASK_ALL` 为并集，debian `config_data.h:421-425`）。android4/android8 通过 `STRING_WM_SETTINGS` 携带同一配置。

> **端差异（八端全核实）**：**八端都有客户端侧水印实现**，但实现技术栈各异——
> - **windows**：服务端 `WinserverWaterMark.exe`（GDI `CreateDIBSection`+`UpdateLayeredWindow`）**+** 客户端 `WatermarkMgr`；
> - **linux**：客户端 `AdeskWaterMark`（cairo，独立水印线程，5 秒刷新）；
> - **mac**：客户端 `WaterMarkView`（Cocoa）；
> - **android4/android8**：客户端 `WaterMarkView.java`（Android View，独立 HandlerThread）；
> - **debian**：`CWatermarkMgr`（spicec 会话内）**+** `AdeskWaterMark`（Qt，由 `adesk-bar` 承载）。
>
> 因此"水印不显示"需先分清是**服务端未合成**（仅 windows 有服务端水印）还是**客户端未创建水印对象**，两者日志位置完全不同。debian 尤其要注意：水印由 `adesk-bar` 进程承载，日志走 **syslog → `/var/log/system.log`**，不在 spicec 日志里。

#### 4.2.2 放音（playback）


> **链路**：虚拟机服务端::guest 音频驱动 产生音频数据 -> qemu::spice-server 采集并经 playback 通道发 SPICE_MSG_PLAYBACK_DATA -> 终端::PlaybackChannel 解码 -> 终端::audio_devices 经本地音频设备播放
```
虚拟机服务端::guest 音频驱动 产生音频数据
        │
        ▼
qemu::spice-server 采集并经 playback 通道发 SPICE_MSG_PLAYBACK_DATA
        │
        ▼
终端::PlaybackChannel 解码（能力协商 compress / celt051 / opus）
        │
        ▼
终端::audio_devices 经本地音频设备播放
        （waveOut / CoreAudio / PulseAudio / Android AudioTrack）
```

日志：`rvlsession_*.log`；关键字 `playback client caps, compress:%d, celt051:%d, opus:%d`（`playback_channel.cpp:187`）。失败断点：audio_devices 初始化失败→无声；opus/celt 均不通时回退 raw（音质/带宽异常）。

#### 4.2.3 录音（record）


> **链路**：终端::audio_devices 从本地麦克风采集 -> 终端::RecordChannel 发 SPICE_MSG_RECORD_START，按协商编码上送 -> qemu::spice-server 解码后送入虚拟机音频输入 -> 虚拟机服务端::guest 音频驱动 把录音数据交给客户机应用
```
终端::audio_devices 从本地麦克风采集
        │
        ▼
终端::RecordChannel 发 SPICE_MSG_RECORD_START，按协商编码上送
        │
        ▼
qemu::spice-server 解码后送入虚拟机音频输入
        │
        ▼
虚拟机服务端::guest 音频驱动 把录音数据交给客户机应用
```

日志：`record_channel.cpp:105/227`；能力探测 `snd_codec_is_capable(OPUS)` / `(CELT_0_5_1)`，回退顺序 opus→celt（`:109-162`）。失败断点：`handle_start` 后未收到 STOP 会挂住；麦克风被其它应用独占。

#### 4.2.4 分辨率 / DPI 同步


> **链路**：终端::RVLSession 打开虚拟机资源，取本机分辨率列表、当前分辨率、DPI -> 终端::RVLSession 经主通道 send_agent_monitors_config 发 VD_AGENT_MONITORS_CONFIG -> qemu::spice-server 经 virtio-serial 转发 -> 虚拟机服务端::RVLAgent SetDisplayConfig / ChangeDisplaySettings 设置客户机显示模式 -> 虚拟机服务端::RVLAgent 回复 VD_AGENT_REPLY -> 终端::RVLSession 等 _agent_reply_wait_type 确认
```
终端::RVLSession 打开虚拟机资源，取本机分辨率列表、当前分辨率、DPI
        │
        ▼
终端::RVLSession 经主通道 send_agent_monitors_config() 发 VD_AGENT_MONITORS_CONFIG
        │
        ▼
qemu::spice-server 经 virtio-serial 转发
        │
        ▼
虚拟机服务端::RVLAgent SetDisplayConfig / ChangeDisplaySettings 设置客户机显示模式
        │
        ▼
虚拟机服务端::RVLAgent 回复 VD_AGENT_REPLY
        │
        ▼
终端::RVLSession 等 _agent_reply_wait_type 确认
```

日志：`red_client.cpp:1733`（`send_agent_monitors_config`）、`:2176`（消息封装）、`:2358`（等回复）；3D 场景下发两次（`:5199-5209`）。失败断点：`no agent running, display options have been ignored`（`:3439`）——agent 未起则配置**静默丢弃**，这是"分辨率不生效"最常见原因。

### 4.3 sbc1 远程应用通道重连（sbc1-reconnect）


> **链路**：终端::SRAPSession2 检测到 SRAP 连接断开 -> 终端::SRAPSession2 重连 sbc1应用服务端::SRAPSrv -> sbc1应用服务端::SRAPSrv 重新孵化或复用 sbc1应用服务端::SRAPWorker -> 终端::SRAPSession2 与 sbc1应用服务端::SRAPWorker 重新 LOGON 并重发 startapp -> sbc1应用服务端::app_agent 恢复窗口集合
> 支持端：windows / mac / linux / android4 / android8
> 不支持端：debian / aphone / iphone（随 §3.2 sbc1 支持面）

```
终端::SRAPSession2 检测到 SRAP 连接断开
        │
        ▼
终端::SRAPSession2 重连 sbc1应用服务端::SRAPSrv(7171)
        │
        ▼
sbc1应用服务端::SRAPSrv 重新孵化或复用 sbc1应用服务端::SRAPWorker
        │
        ▼
终端::SRAPSession2 与 sbc1应用服务端::SRAPWorker 重新 LOGON 并重发 startapp
        │
        ▼
sbc1应用服务端::app_agent 恢复窗口集合
```

日志：`SRAPWorker.log`、`app_shell.log`；关键字 `Connect accept failed!`、`srap_send_caps_ack fail`。失败断点：Worker 未释放导致连接数上限；会话 ticket 失效；应用已退出无法恢复窗口。

### 4.4 sbc1 / sbc2 input 与显示

> sbc1 支持端：windows/mac/linux/android4/android8；sbc2 支持端：仅 windows/mac/linux

#### 4.4.1 sbc1 画面


> **链路**：sbc1应用服务端::app_agent 回送应用窗口变化 -> sbc1应用服务端::SRAPWorker 重新编码并发图像命令 -> 终端::SRAPSession2 接收 -> 终端::SRAPSession2 解码并渲染
```
sbc1应用服务端::app_agent 回送应用窗口变化
        │
        ▼
sbc1应用服务端::SRAPWorker 重新编码并发图像命令
        │
        ▼
终端::SRAPSession2 接收
        │
        ▼
终端::SRAPSession2 解码并渲染
```

#### 4.4.2 sbc1 input


> **链路**：终端::SRAPSession2 收本地输入事件，经 inputs 通道上送 -> sbc1应用服务端::SRAPWorker 转发给客户机 RDP 服务 -> sbc1应用服务端::app_agent 处理输入并注入客户机应用
```
终端::SRAPSession2 收本地输入事件，经 inputs 通道上送
        │
        ▼
sbc1应用服务端::SRAPWorker 转发给客户机 RDP 服务
        │
        ▼
sbc1应用服务端::app_agent 处理输入并注入客户机应用
```

#### 4.4.3 sbc2 画面


> **链路**：sbc2应用服务端::app_agent 的应用窗口画面变化 -> sbc2应用服务端::xcapture 抓取并编码 -> sbc2应用服务端::xcapture 经 IPC 共享内存交给 sbc2应用服务端::xhost -> sbc2应用服务端::xhost 经显示通道下发 -> 终端::sdx-client 接收 -> 终端::sdx-client 解码并渲染 -> 终端::SBCSession 把非应用画面设为透明区
```
sbc2应用服务端::app_agent 的应用窗口画面变化
        │
        ▼
sbc2应用服务端::xcapture 抓取并编码(H264/PLZ/JPEG)
        │
        ▼
sbc2应用服务端::xcapture 经 IPC 共享内存交给 sbc2应用服务端::xhost
        │
        ▼
sbc2应用服务端::xhost 经显示通道下发
        │
        ▼
终端::sdx-client 接收
        │
        ▼
终端::sdx-client 解码并渲染
        │
        ▼
终端::SBCSession 把非应用画面设为透明区（桌面融合）
```

#### 4.4.4 sbc2 input


> **链路**：终端::SBCSession 收本地输入事件，经 inputs 通道上送 -> sbc2应用服务端::xhost 输入通道转交 sbc2应用服务端::xinput -> sbc2应用服务端::xinput 经 uinput / Windows API 注入客户机系统
```
终端::SBCSession 收本地输入事件，经 inputs 通道上送
        │
        ▼
sbc2应用服务端::xhost 输入通道转交 sbc2应用服务端::xinput
        │
        ▼
sbc2应用服务端::xinput 经 uinput / Windows API 注入客户机系统
```

| 项 | 证据 |
|---|---|
| 服务端进程 | sbc1：`SRAPWorker.exe`；sbc2：`xcapture` / `xinput` |
| 日志 | sbc1 `SRAPWorker.log`、`app_shell.log`；sbc2 经 fipc 汇聚到 `sdx_<user>.log`，**无独立 xinput.log / xcapture.log** |
| 关键字 | sbc2 `init capture/input/sound log fail, please check log server ready`（日志服务器未起时必现）、`invalid req , sdx server not support mode`（`main_server.cc:259`）、`format err support chn %u bit %u freq %u`（`playback_server.cc:93`） |

### 4.5 sbc1 / sbc2 水印


> **链路**：终端::SBCSession 解析 vdc 下发的水印配置 -> 终端::SBCSession 检查开关位 -> 终端::SBCSession 创建水印窗口、生成水印图像 -> 终端::SBCSession 渲染到画面
> sbc1 支持端：windows/mac/linux/android4/android8；sbc2 支持端：仅 windows/mac/linux

```
终端::SBCSession（或 SRAPSession2）解析 vdc 下发的水印配置
        │
        ▼
终端::SBCSession 检查开关位：g_rappConfig.waterMarkSettingInfoV2.waterMarkSettings & DISPLAY_WATERMARK
        │  未启用 或 未开 VDC 时间 → 直接 return（不打水印）
        ▼
终端::SBCSession 创建水印窗口、生成水印图像
        │
        ▼
终端::SBCSession 渲染到画面（**客户端侧合成**）
```

| 项 | 证据 |
|---|---|
| sbc1 水印位置 | 客户端 `SRAPSession2.exe` 侧水印层 [KB] |
| sbc2 水印位置 | 客户端 `SBCSession/red_client.cpp:2843` 判断开关，`:2843-2853` 直接 return 分支 |
| 失败断点 | 配置项缺失 → 不打水印；未开 VDC 时间 → 不打水印（这是"sbc2 水印不显示"的常见原因） |

> 差异提醒：**虚拟桌面水印主要在服务端（客户机 WinserverWaterMark）合成**（§4.2.1），而 **sbc1/sbc2 水印在客户端合成**。排障时日志位置完全不同。

### 4.6 sbc1 / sbc2 放音与录音

> sbc1 支持端：windows/mac/linux/android4/android8；sbc2 支持端：仅 windows/mac/linux

```
[sbc1] sbc1应用服务端::rdpsnd 采集系统音频
        → sbc1应用服务端::SRAPWorker（RDP 会话侧） 经 rdpsnd 通道下发
        → 终端::SRAPSession2 接收并播放

[sbc2] sbc2应用服务端::app_agent 产生音频
        → sbc2应用服务端::xsound 采集并做 CELT 编码
        → sbc2应用服务端::xsound 经 IPC 共享内存交给 sbc2应用服务端::xhost
        → sbc2应用服务端::xhost 经音频通道下发
        → 终端::SBCSession 接收并播放
```

> **链路**：sbc1应用服务端::rdpsnd 采集 → sbc1应用服务端::SRAPWorker 经 rdpsnd 通道下发 → 终端::SRAPSession2 播放；sbc2应用服务端::app_agent 产生音频 → sbc2应用服务端::xsound（CELT）→ IPC 共享内存 → sbc2应用服务端::xhost 经音频通道下发 → 终端::SBCSession 播放

| 项 | 证据 |
|---|---|
| sbc2 服务端 | `xsound`（CELT 编码） |
| 日志 | sbc2 汇聚到 `sdx_<user>.log`（self_name 含 `xsound`）；sbc1 `SRAPWorker.log` |
| 日志位置区分 | sbc1 的 `SRAPWorker.log`、sbc2 的 `sdx_<user>.log` 都在**客户机内**（`sflogs/xdesk/` 或 `sflogs/rapp/`），不在终端、不在 VDC，也不在宿主 `qemu` 日志里 |
| 关键字 | sbc2 `format err support chn %u bit %u freq %u`（`playback_server.cc:93`、`record_server.cc:82`） |
| 失败断点 | 音频格式不被支持（采样率/位深/声道）；xsound 未随 xhost 起动 |

### 4.7 sbc2 远程应用会话管理（sbc2-sessions）


> **链路**：sbc2应用服务端::local-win-man 与 sbc2应用服务端::xrdc-man 维护窗口与应用集合 -> sbc2应用服务端::taskbar-server 保活并推送任务栏项 -> 终端::SBCTaskBar 连入 sbc2应用服务端::sdxhost 暴露的 SBCSession 端口 -> 终端::SBCTaskBar 上报 kClientReady -> 终端::SBCTaskBar 创建 tab 窗口
> **支持端：仅 windows / mac / linux**

```
sbc2应用服务端::local-win-man 与 sbc2应用服务端::xrdc-man 维护窗口与应用集合
        │
        ▼
sbc2应用服务端::taskbar-server 保活（KeepAlive）并推送任务栏项
        │
        ▼
终端::SBCTaskBar 连入 sbc2应用服务端::sdxhost 暴露的 SBCSession 端口
        │
        ▼
终端::SBCTaskBar 上报 kClientReady
        │
        ▼
终端::SBCTaskBar 创建 tab 窗口
```

| 项 | 证据 |
|---|---|
| 服务端 | `local-win-man.cc:31 Init`、`taskbar-server.cc:111 KeepAlive`、`xrdc-man.cc:547 OnServerInitReady` |
| 客户端 | `SBCTaskbar.exe`（windows）/`SbcTaskbar.app`（mac）/`sbc_taskbar`（linux），见 `vdi-kbs-process.md` §2.5.1 |
| 日志 | 客户端 `SBCTaskBar.log`（windows ✅）/`SbcWidgetManager.log`（mac）/`sbc_widget_mgr_<serverId>.log`（linux） |
| 关键字 | `kClientReady`、`create tab window`、`OnConn` |
| 失败断点 | taskbar 端口不通；`kClientReady` 未上报导致重复拉起；应用退出后 tab 未清理 |

---

## 5. 重定向 / 外设类

### 5.1 虚拟桌面剪贴板映射（vdesk-clipboard）


> **链路**：终端::RVLSession 打开虚拟机资源，检查 vdc 下发的剪贴板配置 -> 终端::RVLClip 监听本地系统剪贴板事件 -> 终端::RVLSession 建立剪贴板动态通道 -> qemu::spice-server 把 DVC 数据转交客户机 -> 虚拟机服务端::RVLClip 收到 VD_AGENT_CLIPBOARD_GRAB，检查格式是否支持 -> 虚拟机服务端::RVLClip 回 VD_AGENT_CLIPBOARD_REQUEST 请求数据 -> 终端::RVLClip 回 VD_AGENT_CLIPBOARD_DATA -> 虚拟机服务端::RVLClip 把数据写入客户机剪贴板
> 支持端：windows / mac / linux
> 不支持端：android4 / android8 / debian / aphone / iphone（索引 #21 仅 PC 三端；瘦终端与移动端没有"桌面剪贴板与终端剪贴板互同步"业务）

```
终端::RVLSession 打开虚拟机资源，检查 vdc 下发的剪贴板配置
        │
        ▼
终端::RVLClip 监听本地系统剪贴板事件
        │
        ▼
终端::RVLSession 建立剪贴板动态通道 —— **不用 SPICE clipboard(8) 通道，而用 DVC 动态通道**
        RVL_DYNVC_RVLCLIP
        │
        ▼
qemu::spice-server 把 DVC 数据转交客户机
        │
        ▼
虚拟机服务端::RVLClip 收到 VD_AGENT_CLIPBOARD_GRAB，检查格式是否支持
        │
        ▼
虚拟机服务端::RVLClip 回 VD_AGENT_CLIPBOARD_REQUEST 请求数据
        │
        ▼
终端::RVLClip 回 VD_AGENT_CLIPBOARD_DATA
        │
        ▼
虚拟机服务端::RVLClip 把数据写入客户机剪贴板
```

| 项 | 证据 |
|---|---|
| 客户机进程 | `RVLClip.exe`（互斥体 `RVLCLIP`，`RVLClip.cpp:153-162`），日志 `rvlclip.log` |
| 客户端 | `windows/dvc/spice_dvc.cpp:25`、`FlowCtrlMgr.cpp:15`；`dvc_send_agent_data`（`red_client.cpp:4689`）、`on_agent_recv_dvcdata`（`:3997`） |
| 通道 | `RVL_DYNVC_RVLCLIP`（`RVLClip/ChannelDvcGuest.cpp:31`） |
| 失败断点 | `received clipboard req from client while clipboard is not owned by guest`（`red_client.cpp:267`）；DVC 插件未加载；VDC 策略禁用了剪贴板 |

### 5.2 虚拟桌面虚拟打印（vdesk-printer）


> **链路**：虚拟机服务端::虚拟打印机驱动 收到应用打印请求 -> 虚拟机服务端::PrinterProxyAgent 经 DVC 动态通道 RVL_DYNC_PRINTER 上送 -> qemu::spice-server 经 virtio-serial 接收 DVC 数据 -> 终端::librvlvprinter接收打印任务 -> 终端::librvlvprinter 投递到本地打印队列
> 支持端：windows / linux
> 不支持端：mac / android4 / android8 / debian / aphone / iphone（索引 #26 仅 windows/linux；其余端没有 `librvlvprinter` 打印重定向实现）

```
虚拟机服务端::虚拟打印机驱动 收到应用打印请求
        │
        ▼
虚拟机服务端::PrinterProxyAgent 经 DVC 动态通道 RVL_DYNC_PRINTER 上送
        │
        ▼
qemu::spice-server 经 virtio-serial 接收 DVC 数据
        │
        ▼
终端::librvlvprinter（模块 tag `rvlprinter`）接收打印任务
        │
        ▼
终端::librvlvprinter 投递到本地打印队列
```

| 项 | 证据 |
|---|---|
| 客户端 | `libsrapcPlugin/librvlvprinter/ChannelLib.cpp:157 dvc_plugin_init`；日志 tag `ELOG_TAG "rvlprinter"`（`rvlprinter/src/ExUtils/LogWrap.h:28`） |
| 客户机 | PrinterProxyAgent 把虚拟打印机映射进 guest |
| 关键字 | `DeskTopVirtualPrinter`、`bVirtualPrinter`、`RVL_DYNC_PRINTER` |
| 失败断点 | guest 未装 PrinterProxyAgent；DVC 插件类型非 `NPT_RVLPRINTER`（`dllmain.cpp:41`）；通道未开 |

### 5.3 虚拟桌面视频重定向（vdesk-mmr）


> **链路**：虚拟机服务端::SRAPMMRFilter 拦截客户机播放器的视频 -> 虚拟机服务端::DVCHost 经 virtio-serial 交给 qemu::spice-server -> qemu::spice-server 经 mmr 视频重定向通道下发 -> 终端::librvlmmr 直接渲染
> 支持端：android4 / android8 
> 不支持端：windows / mac / linux / debian / aphone / iphone

```
虚拟机服务端::SRAPMMRFilter（DirectShow 过滤器，随 VDSRAPMMR 装在客户机） 拦截客户机播放器的视频
        │
        ▼
虚拟机服务端::DVCHost 经 virtio-serial 交给 qemu::spice-server
        │
        ▼
qemu::spice-server 经 mmr 视频重定向通道下发（直连 / VDC 代理 / AD 代理）
        │
        ▼
终端::librvlmmr 直接渲染（**不经虚拟机解码**）
```

| 项 | 证据 |
|---|---|
| 客户端 | `librvlmmr/dllmain.cpp:21 dvc_plugin_init` |
| 通道 | DVC `SFMMR`；流类型 `MMR_CHANNEL_VIDEO` / `MMR_CHANNEL_AUDIO`（带 `pres_ctl` 呈现控制） |
| 失败断点 | guest 无 DirectShow 或过滤器未生效；DVC `SFMMR` 通道未开；呈现控制失败导致花屏/不同步 |

### 5.4 虚拟桌面网页视频重定向（vdesk-h5mmr）


> **链路**：虚拟机服务端::ChromeMMRFilter 经浏览器插件拦截 Chrome 视频渲染 -> 虚拟机服务端::VDBrowserRedir 与虚拟机服务端::DVCHost 经 virtio-serial 交给 qemu::spice-server -> qemu::spice-server 经 mmr 视频重定向通道下发 -> 终端::librvlmmr 接收 -> 终端::electron 浏览器 渲染视频
> 支持端：debian  
> 不支持端：windows / mac / linux / android4 / android8 / aphone / iphone

```
虚拟机服务端::ChromeMMRFilter 经浏览器插件拦截 Chrome 视频渲染
        │
        ▼
虚拟机服务端::VDBrowserRedir 与虚拟机服务端::DVCHost 经 virtio-serial 交给 qemu::spice-server
        │
        ▼
qemu::spice-server 经 mmr 视频重定向通道下发
        │
        ▼
终端::librvlmmr 接收
        │
        ▼
终端::electron 浏览器 渲染视频
```

| 项 | 证据 |
|---|---|
| 关键导出 | `chrome_filter_init`、`filter_check_support_url`、`filter_add_video_stream`、`filter_decode`（`ChromeMMRFilter/filter.def:3-24`） |
| 日志前缀 | `[Sangfor H5]` |
| 失败断点 | `filter_check_support_url` 判不通过（URL 非白名单）；`filter_decode` 失败 → 回退为普通画面传输（卡顿） |

### 5.5 虚拟桌面极域广播（vdesk-redu）


> **链路**：虚拟机服务端::edushell 在客户机内被极域广播软件调起 -> 虚拟机服务端::eduDataChannel / eduMsgChannel 经 DVC `SFREDU` 上送 -> 虚拟机服务端::DVCHost 经 virtio-serial 交给 qemu::spice-server -> qemu::spice-server 经 redu 动态通道下发 -> 终端::libredu_agent/ 终端::Redu 插件 接收广播流 -> 终端::资源会话进程 显示广播画面
> 支持端：android4 / android8 / debian 
> 不支持端：windows / linux / mac / aphone / iphone
```
虚拟机服务端::edushell 在客户机内被极域广播软件调起
        │
        ▼
虚拟机服务端::eduDataChannel / eduMsgChannel 经 DVC `SFREDU` 上送（消息 MSG_REDU_PROXY_DATA）
        │
        ▼
虚拟机服务端::DVCHost 经 virtio-serial 交给 qemu::spice-server
        │
        ▼
qemu::spice-server 经 redu 动态通道下发
        │
        ▼
终端::libredu_agent（android4/android8）/ 终端::Redu 插件（debian） 接收广播流
        │
        ▼
终端::资源会话进程 显示广播画面
```

| 端 | 实现 | 证据 |
|---|---|---|
| windows | `RVLSession` 内 VDEdu（`EduMythwareMonitor.cpp:40 InitInstance`） | `RVL_MSGCHANNEL_NAME_A/W = "SFREDU"`（`VDEdu/EduDataChannel/MsgChannel.cpp:9-10`） |
| android8 | `TCAgent` 内置 `libredu_agent` | `vdi-kbs-workflow-android8.md:21,75` |
| android4 | `EasyConnect` 的 Redu 插件 | `vdi-kbs-workflow-android4.md` |
| debian | 离线 `adesk-redu`（由 agent `execlp`） | `vdi-kbs-workflow-debian.md:26,159` |
| linux/mac | Redu 通道接收 | — |

关键字：`SFREDU`、`ScreenBroadcast`、`ConnectScreenDisplayChannel`、`m_bProxyBroad`、`invalid sender type`。
失败断点：`RtpSender::Init()` 失败 → MessageBox + `exit(0)`（`RtpSender.cpp:38`）；共享内存 `ERROR_BAD_FORMAT` → `ResetSenderMem`；学生端离线 `m_bStudentIsOffLine`。

### 5.6 虚拟桌面 USB 映射（vdesk-usbredir）


> **链路**：终端::SfUsbRedirector 检测到本地 USB 设备插入 -> 终端::SfUsbRedirector 按 vid:pid 白/黑名单做策略过滤 -> 终端::RVLSession 经 usbredir 通道上送 -> qemu::spice-server 挂载为 usb 虚拟设备 -> 虚拟机服务端::guest USB 功能驱动 枚举设备并交给应用软件
> 支持端：windows / mac / linux / android4 / android8 / debian

```
终端::SfUsbRedirector（linux/debian 为 usbmagicd/vdi_usbip） 检测到本地 USB 设备插入
        │
        ▼
终端::SfUsbRedirector 按 vid:pid 白/黑名单做策略过滤
        │
        ▼
终端::RVLSession 经 usbredir 通道上送
        │
        ▼
qemu::spice-server 挂载为 usb 虚拟设备
        │
        ▼
虚拟机服务端::guest USB 功能驱动 枚举设备并交给应用软件
```

| 端 | 实现 | 证据 |
|---|---|---|
| windows | `SfUsbRedirector` + `RVLSession` | `usb_redirector_manager.cpp:690 Init`、`:1233 AddRedirTask`、`SfUsbRedirector.cpp:113 _tWinMain` |
| linux | `usbmagicd` / `vdi_usbip`（UBM，与 sdxc 的 `usbmagicd` 同源） | — |
| debian | `usbmagicd` | — |

关键字：`usb`、`WM_DEVICECHANGE`。失败断点：策略过滤掉设备；`AddRedirTask` 失败；guest usb-redir 未就绪。

### 5.7 虚拟桌面高拍仪（vdesk-uvcredir）


> **链路**：终端::RVLSession 检测到本地 camera 设备插入，按 USB 策略过滤 -> 终端::lib_usbcam 抓图并编码 -> 终端::RVLSession 经 usb camera 通道上送 -> 虚拟机服务端::libuvcsrv解码 -> 虚拟机服务端::guest UVC 驱动 把设备交给视频软件
> 支持端：windows / mac / linux / android4 / android8 / debian

```
终端::RVLSession 检测到本地 camera 设备插入，按 USB 策略过滤
        │
        ▼
终端::lib_usbcam 抓图并编码（jpeg/h264）
        │
        ▼
终端::RVLSession 经 usb camera 通道上送
        │
        ▼
虚拟机服务端::libuvcsrv（= libredirect2.so，由 qemu dlopen）解码
        │
        ▼
虚拟机服务端::guest UVC 驱动 把设备交给视频软件
```

| 项 | 证据 |
|---|---|
| 平台侧 | `hci/lib/libuvcsrv`（构建 `libuvcsrv.rpm`），被 qemu/客机代理 dlopen；`srv/uvc_srv.cpp:104 Init uvc srv` |
| 服务端日志 | `vdi_camera_<vmid>.log`（日志名由宿主按 vmid 指定，非库内常量） |
| 客户端日志 | `lib_usbcam.log`；关键字 `camera]id:`、`camera]desc:`、`ReduceCamera` |
| 判定入口 | `usbredir_channel.cpp:592 IsCameraByService`（调用点 `:692`） |
| 失败断点 | `IsCameraByService` 判定失败（设备被当成普通 USB）；编码器不可用；UVC 通道未开 |

### 5.8 虚拟桌面手写屏（vdesk-displaylink）


> **链路**：终端::udev 命中 DisplayLink 手写屏设备插入规则 -> 终端::evdi 内核模块 + 终端::DisplayLinkManager 服务 提供适配层 -> 终端::DisplayLinkManager 把设备作为一块独立虚拟显示设备接入 -> 终端::vdi_session 经会话显示通道合成画面 -> 终端::vdi_session 经 inputs 通道上送手写笔输入
> **支持端：仅 Debian 瘦终端（且 CPU 为 Intel/amd64）**——有 displaylink 专门优化方案
> **其它端（windows / mac / linux / android4 / android8）：无专门优化，只能走 USB 映射方案（见 §5.6）**

```
[Debian 瘦终端，Intel/amd64]
终端::udev 命中 DisplayLink 手写屏设备插入规则
        │
        ▼
终端::evdi 内核模块 + 终端::DisplayLinkManager 服务 提供适配层
        │
        ▼
终端::DisplayLinkManager 把设备作为一块独立虚拟显示设备接入（非走 USB 重定向通道）
        │
        ▼
终端::vdi_session 经会话显示通道合成画面
        │
        ▼
终端::vdi_session 经 inputs 通道上送手写笔输入

[其它端] 无 displaylink 优化 → 手写屏设备作为普通 USB 设备
        │  → 走 §5.6 USB 映射通道 → 虚拟机服务端::guest 内自行安装厂商驱动
```

| 项 | 证据 |
|---|---|
| 平台判定 | `debians/displaylink-base` 的 `drivers-amd64/`（仅 amd64 驱动）+ `package/DEBIAN/postinst:61` 内核白名单**全部是 `-amd64`**（`4.9.168-amd64`/`4.2.5-amd64`/`5.15.30-amd64`/`4.9.0-13-amd64`/`5.10.0-20-amd64`），非白名单内核直接 `exit 1` → 印证**仅 Intel/amd64 平台可用** |
| 组成 | `evdi.ko`（内核 DRM 驱动）+ `dlm.service`（`/opt/displaylink/DisplayLinkManager`，`drivers-amd64/dlm.service:1-11`）+ udev 规则 |
| RK 平台分支 | `udev.sh:13 IS_RK_PLATFORM`/`:103` 为 false 时走 `$root/displaylink/by-id/<device_id>` 符号链接（`:114`）；RK 平台另走 `/run/adesk/udl<devnode>` 标记目录（`:109`）——两者是**不同的适配路径**，说明非 amd64 平台即便有 displaylink 包，处理逻辑也不同 |
| 失败断点 | 内核不在白名单（`postinst:61 exit 1`，安装即失败）；`evdi.ko` vermagic 与目标内核不匹配（KB 记录 `evdi.ko-deb9` 实编为 `4.9.0-9-amd64`，与 `4.9.168-amd64` 名不完全一致，有加载失败风险）；DisplayLinkManager 未起 |

> **结论**：手写屏的"优化方案"与"USB 映射方案"是**两条完全不同的通路**。排障时若在 windows/mac/linux/android4/android8 上找 displaylink 通道必然找不到——那些端只走 §5.6 的 USB 映射，属**虚拟机内装驱动**的普通场景。

### 5.9 虚拟桌面触摸屏（vdesk-touchscreen）

> 支持端：全部 8 端
> **最佳支持端：android4 / android8**（终端本地方案）

触摸屏有**两种完全不同的使用方案**，排障时必须先分清属于哪种：

#### 方案 A：终端本地触摸 + 复用 inputs 通道（**android4/android8 支持最好**）


> **链路**：终端::触摸屏硬件 接在终端本地 -> 终端::RdpView 捕获触摸事件 -> 终端::RdpView 复用 inputs 通道发送输入事件 -> qemu::spice-server 经 virtio-serial 转发 -> 虚拟机服务端::RVLAgent 注入客户机系统
```
终端::触摸屏硬件 接在终端本地（不是映射给虚拟机）
        │
        ▼
终端::RdpView(Android onTouchEvent/MotionEvent) 捕获触摸事件
        │
        ▼
终端::RdpView 复用 inputs 通道发送输入事件（坐标 + 按键语义）
        │
        ▼
qemu::spice-server 经 virtio-serial 转发
        │
        ▼
虚拟机服务端::RVLAgent 注入客户机系统
        │
        ▼
（优点：导航栏等终端本地 UI 仍可用；无独立触摸通道）
```

| 项 | 证据 |
|---|---|
| android4 实现 | `RdpView.java:591-764`：`onTouchEvent` → 按 `MotionEvent.ACTION_MASK` 取子动作（`ACTION_DOWN/UP/MOVE`）→ `sendMouseInput(button, action, x, y)`（`:703/748/764`） |
| android8 实现 | 同构路径；另有 `libtgsdvc`（日志 `spiceconn_*`）[KB] |
| 通道 | `SPICE_CHANNEL_INPUTS`（**无独立触摸通道**） |
| 关键字 | `InputChannel:0 run` |
| 失败断点 | 触摸事件被当鼠标单点处理（多点失效/坐标偏移）；inputs 通道未握手 |

#### 方案 B：USB 触摸设备映射到虚拟机内（其它端常用）


> **链路**：终端::触摸屏硬件 作为 USB 设备接入，走 §5.6 USB 映射 -> 虚拟机服务端::guest USB 功能驱动 挂载触摸设备 -> 虚拟机服务端::guest 触摸屏驱动 处理触摸事件
```
终端::触摸屏硬件（USB） 作为 USB 设备接入，走 §5.6 USB 映射
        │
        ▼
虚拟机服务端::guest USB 功能驱动 挂载触摸设备
        │
        ▼
虚拟机服务端::guest 触摸屏驱动 处理触摸事件（**虚拟机内部驱动**）
        │
        ▼
⚠️ 副作用：映射后**无法操作终端导航栏**——触摸输入全部进入虚拟机，
   终端本地的导航栏（§2.7.2 的 SangforGNavBar / vdi_bar / adesk-bar）收不到触摸，
   **需再插一个鼠标**来操作导航栏
```

| 项 | 证据 |
|---|---|
| 实现 | 复用 §5.6 USB 映射通道，虚拟机内装厂商触摸驱动 |
| 失败断点 | 触摸设备未识别为触摸（被当 HID 鼠标）；导航栏不可操作是**预期行为**，非故障 |

> **排障提示**：用户报"触摸屏不能用"或"接了触摸屏后导航栏点不了"，先确认用的是**方案 A 还是方案 B**。方案 B 的导航栏不可操作是**设计使然**（触摸全进虚拟机），标准做法是加一个鼠标，而不是去查导航栏故障。

### 5.10 虚拟桌面磁盘映射（vdesk-diskmap）


> **链路**：终端::RVLSession 打开虚拟机资源，检查 vdc 下发的磁盘映射配置 -> 终端::SRAPDiskDrv 经本地磁盘通道上送本地盘 -> qemu::spice-server 经 virtio-serial 转发 -> 虚拟机服务端::SRAPDiskService 在客户机挂载映射盘
> 支持端：windows 
> 不支持端： mac / linux / android4 / android8 / debian
```
终端::RVLSession 打开虚拟机资源，检查 vdc 下发的磁盘映射配置
        │
        ▼
终端::SRAPDiskDrv 经本地磁盘通道上送本地盘
        │
        ▼
qemu::spice-server 经 virtio-serial 转发
        │
        ▼
虚拟机服务端::SRAPDiskService（MainWork 的 OnSessionConnect） 在客户机挂载映射盘
```

| 项 | 证据 |
|---|---|
| 服务端 | `SRAPDiskService`（`SRAPDiskService/MainWork.cpp:375 OnSessionConnect`） |
| 客户端 | `SfRemoteAppClient.cpp:4417 OnSessionDiskMapResult` |
| 驱动 | `SRAPDiskDrv`，IOCTL `MRxNetDisk`，**18 项条件校验** |
| 关键字 | `SDX LocalDisk:`、`WaitLocalMapDiskFin`、`event_disk_map_fin_` |
| 失败断点 | 18 条件任一不过（驱动版本不符/服务未起/会话未连）；`WaitLocalMapDiskFin` 超时 |

### 5.11 串口 / 并口映射

> 支持端：windows 
> 不支持端： mac / linux / android4 / android8 / debian

```
[串口] 终端::RVLSession 打开本地串口
        → 经 DVC 通道 VTL_SERIAL_DYNACHANNEL_NAME 上送
        → qemu::spice-server 经 virtio-serial 转发
        → 虚拟机服务端::RVLSerialRedServer 转交客户机串口驱动

[并口] 终端::RVLSession 打开本地并口
        → 经 DVC 通道 RVL_DYNVC_PAR 上送
        → qemu::spice-server 经 virtio-serial 转发
        → 虚拟机服务端::RVLParportRedServer 转交客户机并口驱动
```

| 项 | 证据 |
|---|---|
| 串口日志 | 关键字 `VTL_SERIAL`、串口名/波特率；读失败 → `_running=false`、`_exit_reason=err`，由 vdservice 重启（`vdagent.cpp:8028 read_completion`） |
| 并口日志 | 关键字 `RVL_DYNVC_PAR`、`PARPORT_INFO` |
| 失败断点 | DVC 通道未开；guest 无对应驱动；串口被占用 |

### 5.12 批量重定向通道速查

| 业务 | 通道名 | 服务端组件 |
|---|---|---|
| 剪贴板 | `RVL_DYNVC_RVLCLIP` | `RVLClip.exe` |
| 虚拟打印 | `RVL_DYNC_PRINTER` | `librvlvprinter` + PrinterProxyAgent |
| 视频重定向 | `SFMMR` | `SRAPMMRFilter` / `librvlmmr` |
| 网页视频 | `SFMMR`（H5 子类型） | `ChromeMMRFilter` |
| 极域广播 | `SFREDU` | `edushell` / `eduDataChannel` |
| USB | `RVL_DYNVC_USB` / USBTRAY | `SfUsbRedirector` / `usbmagicd` |
| 高拍仪 | usb camera 通道 | `libuvcsrv` |
| 磁盘映射 | 本地磁盘通道 + `MRxNetDisk` | `SRAPDiskService` |
| 串口 | `VTL_SERIAL_DYNACHANNEL_NAME` | `RVLSerialRedServer` |
| 并口 | `RVL_DYNVC_PAR` | `RVLParportRedServer` |

---

## 6. 管理与生命周期类

### 6.1 虚拟桌面课表切换（vdesk-course）

> 支持端：android4 / android8 / debian（三者均经 `TCMG_SETTING_OPT_COURSE_SWITCH` 到终端 Agent）
> 不支持端： mac / linux / windows（PC 三端无课程桌面的注销重登链路）
> 证据等级：VDC 侧 `[READ]`、android4/android8 `[READ]`、debian `[READ]`

**课表分两种，触发源完全不同，但从"通知终端"这一步开始合流**：

| | 自由课表 | 计划课表 |
|---|---|---|
| 谁决定切课 | **教师手动点** | **到点自动** |
| 入口 | `SangforCourseManager`（教师端）→ `/por/update_session.csp?action=changeRc` | `edu_coursed` 内置定时器 |
| `edu_coursed` 内部分支 | `free_session` → `EDU_WAKER_MSG_FREE_BEG` | `plan_session` → `EDU_MSG_TYPE_CMD` |
| 是否需要教师端在线 | **是**（请求由教师端发起） | 否 |
| 典型失败 | 教师端连不上 VDC / 教师端未被识别 | 课表未下发 / 终端不在课表分组 / VDC 与终端时钟不一致 |
| 合流点 | `deal_switch_course_nodelay` → `notify_deal_course_cmd` | 同左 |

#### 6.1.1 自由课表切换（教师手动）


> **链路**：终端::SangforCourseManager 登录 vdc -> 终端::SangforCourseManager 点击切换课程 -> 终端::SangforCourseManager 向 vdc 发切课请求 -> vdc::mod_twf_cluster 处理切课请求，转入 edu_chagrc_service -> vdc::edu_coursed 触发切课 -> vdc::edu_course_waker 组装通知 -> vdc::tcmgrd 按 hardsn 定向下发 TCMG_SPECIFIC_CMD -> 终端::TcAgent 接收切课命令 -> 终端::TcAgent 置 GLOBAL_REDU_COURSE_SWITCH，通知终端::EasyConnect 注销登录 -> 终端::EasyConnect 重新登录 -> 终端::TcAgent 发 INFO_POWER_SWITCH，由 终端::adesk-ec 刷新资源并重连 -> 终端::EasyConnect 自动打开课程对应的资源
```
终端::SangforCourseManager（教师端，windows） 登录 vdc
   │
   ▼
终端::SangforCourseManager 点击切换课程
   │
   ▼
终端::SangforCourseManager 向 vdc 发切课请求（SvpnSyncer.cpp:314 ExecSwitchRes → :322 POST）
   │   /por/update_session.csp?action=changeRc   （请求体无 sessReq 参数）
   ▼
vdc::mod_twf_cluster(edu_conf_resource.c changeRc) 处理切课请求，转入 edu_chagrc_service
   │
   ▼
vdc::edu_coursed 触发切课（IPC）
   │  free_session 分支 → EDU_WAKER_MSG_FREE_BEG
   ▼
vdc::edu_course_waker(notify_deal_course_cmd) 组装通知
   │  ① 反查该课程分组下的终端列表（edu_tcinfo）
   │  ② 过滤：只保留 state 在线 且 不是教师端的终端
   │  ③ 组命令：tcmgrutil setting -o -r <rcid> -c <cmd>  -k <hardsn> -k <hardsn> …
   ▼
vdc::tcmgrd（TCP 8870 长连接，已由终端建立） 按 hardsn 定向下发 TCMG_SPECIFIC_CMD
   │
   ▼
终端::TcAgent 接收切课命令（TCMG_SETTING_OPT_COURSE_SWITCH）
   │
   ├─ 终端::TcAgent（android4/android8） 置 GLOBAL_REDU_COURSE_SWITCH，通知终端::EasyConnect 注销登录
   │     ▼
   │  终端::EasyConnect 重新登录
   │
   └─ 终端::TcAgent（debian） 发 INFO_POWER_SWITCH，由 终端::adesk-ec(JS) 刷新资源并重连
   ▼
终端::EasyConnect 自动打开课程对应的资源
```

#### 6.1.2 计划课表切换（到点自动）


> **链路**：vdc::edu_coursed 启动 -> vdc::edu_coursed 加载计划课表任务 -> vdc::edu_coursed 到点触发切课 -> vdc::edu_course_waker 组装通知 -> vdc::tcmgrd 经 TCP 8870 按 hardsn 定向下发 TCMG_SPECIFIC_CMD -> 终端::TcAgent 接收切课命令 -> 终端::EasyConnect 注销登录 → 重新登录 -> 终端::EasyConnect 自动打开课程对应的资源
```
vdc::edu_coursed 启动
   │  edu_plan_course_queue_update：从 vdc 拉课表（times[] = start_time/end_time）
   │  去重：与已有 times 逐项 memcmp 相同 → "plan times had not changed." 跳过
   ▼
vdc::edu_coursed 加载计划课表任务（定时器按 tm_hour*3600+tm_min*60+tm_sec 秒级比对）
   ▼
vdc::edu_coursed 到点触发切课（deal_plan_course）
   │  cur_cmd_type == EDU_MSG_TYPE_CMD（调课/改配置触发）
   │  同一节课（course.id / type / student_rcid 全等）→ break，不重复切
   ▼
vdc::edu_course_waker(notify_deal_course_cmd) 组装通知（与自由课表合流）
   ▼
vdc::tcmgrd 经 TCP 8870 按 hardsn 定向下发 TCMG_SPECIFIC_CMD
   │  命令行：tcmgrutil setting -o -r <rcid> -c <cmd>  -k <hardsn>,…
   ▼
终端::TcAgent 接收切课命令
   ▼
终端::EasyConnect 注销登录 → 重新登录
   ▼
终端::EasyConnect 自动打开课程对应的资源
```

**终端侧收包后的分端实现**：

| 端 | 收命令 | 后续动作 | 关键差异 |
|---|---|---|---|
| android4（android8 同构） | `TCAgentService` 收 `TCMG_SETTING_OPT_COURSE_SWITCH` → 交给 Redu 插件 → 置 `GLOBAL_REDU_COURSE_SWITCH=true` | `AuthActivity:3992` 判断 `mAutoLogin && mAllowAutoLogin && (!GLOBAL_USER_LOGOUT \|\| GLOBAL_REDU_COURSE_SWITCH)` → **注销并自动重新登录** | `GLOBAL_REDU_COURSE_SWITCH` 会在 `:3997/:4006` 被清回 false（一次性标志） |
| debian | `sess.c:3928 TCMG_EDU_OPT_CHANGRC` → `info_send(INFO_POWER_SWITCH)` → `info.c:373` 写 `{"signal":"power_switch","type":4,"rcid":N}` 到 `/run/adesk/ec/socket` | `login.js:4906 launchPowerManger` → `setLogoutFlags(REDU_LOGOUT_FLAG_CHANGRC)` → **`window.app.refreshRC(0, false, undefined, true)`** | **不注销重登，而是刷新资源列表并重连**（见下） |

> **debian 的行为与"注销→重登"不同，这是本业务最容易弄错的一点**。`login.js:4916-4922` 对 `TCMG_EDU_OPT_CHANGRC` 的处理是：置 `REDU_LOGOUT_FLAG_CHANGRC`（`1<<3`）→ 清导航栏 → `refreshRC(0,false,undefined,true)`（第三/四个参数对应 TD2024070600021 的"极域场景刷新资源后设置默认资源重新接入"）。`REDU_LOGOUT_FLAG_CHANGRC` 的存在还改变了下课分支：`login.js:5023` 在"非最后一节课不关客户机"的提前 return 前额外判断——**如果是切课，则不清 `adeskbarprog`**（会话保留）。所以 debian 上"切课"表现为**短暂黑屏后重连到新资源**，而不是出现登录界面。

**`rcid` 高 8 位的语义**（跨端一致的编码约定）：`eduFlag = (rcid >> 24) & 0xFF`，低 24 位才是真正的 `rc_id`（`login.js:4910-4912`）。
- `eduFlag & 0x01` → 额外置 `REDU_LOGOUT_FLAG_LAST_PERIOD`（最后一节课，允许关客户机）
- `eduFlag == 0xff` → `TCMG_EDU_OPT_SHUTDOWN_VM_NOW` 走 `shutdownVDesktop('')` 直接关机

**失败断点（按顺序）**：

1. **教师端连不上 VDC**（自由课表）→ `changeRc` 根本没发出，`edu_conf_resource.c` 无请求记录；终端无任何动作。
2. **教师端未被识别为教师** → `changeRc` 到了但 `edu_chagrc_service` 判定该终端不属于教师角色，直接拒绝。
3. **终端被 `notify_deal_course_cmd` 过滤掉**（`edu_coursed.cpp:1276-1285`）→ 三种静默跳过：`hardsn` 为空（`invalid hardsn`）、`state` 不满足 `STATE_IS_ONLINE`（`tc hardsn:%s state offline`）、`devrole == TEACHER_DEVROLE`（`tc hardsn:%s is teacher`）。**离线终端和教师端自己的终端不会收到切课命令**。"有些学生机没切课"多数是这条（离线）或终端不在课程分组。
4. **`tcmgrutil` 发送失败 / `tcmgrd` 长连接已断** → 命令没到终端。终端只有在 §1.4 tcmgr 长连接正常时才能收到。
5. **计划课表时间不一致** → `deal_plan_course` 用 **VDC 本机时间** 与课表 `start_time/end_time` 比对；**VDC 与课表配置的时区/时钟偏差会导致到点不触发或错时触发**。
6. **课表未变更被去重** → `edu_plan_course_queue_update` 对 `times` 做 `memcmp`，完全相同时打印 `plan times had not changed.` 并跳过更新。改了课表却不生效时，先确认 `times` 是否真的变了。
7. **同一节课重复触发被拦** → `deal_plan_course` 在 `course.id/type/student_rcid` 全等时 `break`，不会重复下发。**看似"没切"其实是判定为同一节课**。
8. **android4/android8 自动登录标志被提前清掉** → `GLOBAL_REDU_COURSE_SWITCH` 是**一次性 volatile 标志**（`SettingManager.java:103`），`AuthActivity:3997/:4006` 两处都会清 false。若注销后未走到自动登录（如被用户手动取消），本次切课即丢失。
9. **debian 未真正重新登录** → 见上，debian 靠 `refreshRC` 重连而非重登。若 `rcid` 解析出的目标资源不可用，`refreshRC` 会刷新但**不重连**，表现为"切课后停在资源页"。
10. **终端起来了但自动打开资源失败** → 转入 §2.1/§2.2 资源请求链路排障。

**日志锚点**：

| 端/组件 | 关键字 |
|---|---|
| VDC `edu_coursed` | `deal_plan_course, ct_id:%d … course info, id:%d rc:%d beg_sec:%d end_sec:%d cmd:%d` |
| VDC `edu_coursed` | `plan queue times[%d] beg:%d end:%d.`、`plan times had not changed.` |
| VDC `edu_coursed` | `deal_plan_course, turn off course, ct_id:%d rc_id:%d next:%d.`（下课分支） |
| VDC Apache | `update_session.csp?action=changeRc`（自由课表入口；样板未触发） |
| VDC `tcmgrutil` | `setting -o -r <rcid> -c <cmd>  -k <hardsn> …` 命令行、返回码 |
| android4/android8 logcat | `GLOBAL_REDU_COURSE_SWITCH`、`RdpViewActivity:614/1354`、`TCAgentProxy:1247` |
| android4/android8 logcat | `TCMG_SETTING_OPT_COURSE_SWITCH`（`TCProtocol.java:96` 常量，值为 9） |
| debian `adesk-agent.log` | `specific req: cmd=%u`、`info_send TCMG_EDU_OPT %d finish, ret=%d rcid:%d` |
| debian `adesk-ec` JS log | `type[%j] cur_rcid[%j] rc_id[%j] eduFlag[%j]`、`clear success` |
| debian `adesk-ec` JS log | `not the final class, not shutdown adesk.`（下课不关机分支） |

### 6.2 虚拟桌面 UPM（vdesk-upm）/ sbc2 UPM（sbc2-upm）

> **分册落点**：本节所述 `虚拟机服务端` 侧的进程、日志与实现细节，按端分册写入 **`vdi-kbs-business-flows-winAgent.md`**（Windows 客户机内的 Agent 套件）。终端分册只描述本端如何触发该业务。


> **链路**：终端::vdi_client 完成用户登录 -> 虚拟机服务端::upmsvc 在客户机内挂载 VHD 用户配置盘，还原用户配置 -> 虚拟机服务端::upmsvc 在会话中接收变更并写回 VHD -> 虚拟机服务端::upmpal 把状态上报到 vdc -> vdc::mod_twf_cluster（或 UPM 上报服务） 接收状态并落库 -> 终端::WebSyner 刷新界面
> vdesk-upm 支持端：全部 8 端；sbc2-upm 支持端：仅 windows/mac/linux

```
终端::vdi_client 完成用户登录
        │
        ▼
虚拟机服务端::upmsvc 在客户机内挂载 VHD 用户配置盘，还原用户配置
        │
        ▼
虚拟机服务端::upmsvc 在会话中接收变更并写回 VHD
        │
        ▼
虚拟机服务端::upmpal 把状态上报到 vdc（TCP 到 VDC 上报服务）
        │
        ▼
vdc::mod_twf_cluster（或 UPM 上报服务） 接收状态并落库
        │
        ▼
终端::WebSyner 刷新界面（客户端仅此一步）
```

| 项 | 证据 |
|---|---|
| `虚拟机服务端`进程 | `upmsvc`（ATL COM DLL，宿主驱动）；日志 `upmanagement.log`（轮转 `upmanagement.1.log`），前缀 `[upmsvc]`（`UpmLogbak.cpp:416/444`、`pch.h:20`） |
| 客户端 | `CSLogonManager.cpp:1082`（WebSyner 刷新） |
| 失败断点 | `_TryWaitUpmCtrlReady failed! maybe upm ctrl init failed!`（`UpmSvcCtrl.cpp:619`）；`Report status to platform failed!`（`:2578`）；`LogBakPath Is Empty`（`:70`）；`Enable "SE_LOAD_DRIVER_NAME" privilege failed!`（`FltController.cpp:42`） |

> **重要**：UPM 的日志与实现**全在 `虚拟机服务端`（虚拟机客户机内）**，终端侧没有独立 UPM 日志。排障时若只看客户端日志会误判。

### 6.3 虚拟桌面单点登录（vdesk-sso）

> **分册落点**：本节所述 `虚拟机服务端` 侧的进程、日志与实现细节，按端分册写入 **`vdi-kbs-business-flows-winAgent.md`**（Windows 客户机内的 Agent 套件）。终端分册只描述本端如何触发该业务。


> **链路**：终端::RVLSession 打开虚拟机资源 -> 终端::SfSso 读取 vdc 下发的单点登录信息 -> 终端::RVLSession 经主通道上送 -> qemu::spice-server 经 virtio-serial 转发 -> 虚拟机服务端::RVLAgent 收到 SSO 凭据 -> 虚拟机服务端::SSOCredentialFilter 完成客户机自动登录
> 支持端：全部 8 端

```
终端::RVLSession 打开虚拟机资源
        │
        ▼
终端::SfSso 读取 vdc 下发的单点登录信息（账号、密码等）
        │
        ▼
终端::RVLSession 经主通道上送
        │
        ▼
qemu::spice-server 经 virtio-serial 转发
        │
        ▼
虚拟机服务端::RVLAgent 收到 SSO 凭据
        │
        ▼
虚拟机服务端::SSOCredentialFilter（或 GINA-MSGINA） 完成客户机自动登录
```

> 跨平台计数：本条 `终端 → qemu → 虚拟机服务端` 共 **2 次**网络/通道跳转；`qemu` 只是 virtio-serial 的搬运者，凭据内容不经它解析——SSO 失败时**不要先怀疑 qemu**，应直接查客户机 `SfSso`/`SSOCredentialFilter` 日志。

| 项 | 证据 |
|---|---|
| 终端（`SfSso`） | `SfSso`（`SsoLogon.cpp:76 StartLogon`、`CAuthExtern.cpp:145 OnLogin`） |
| `虚拟机服务端` | `RVLAgent` 注入；`SSOCredentialFilter` |
| 关键字 | `SendSSOConfigToCSClient`、`bEnableDomainSso`、`RecvSSORequestThread` |
| 失败断点 | SSO 凭据下发失败；域策略未开 `bEnableDomainSso`；guest 侧 credential provider 未注册 |

### 6.4 VDI 客户端升级更新（client-update）


> **链路**：终端::vdi_shortcut 启动客户端并连接 vdc -> vdc::mod_twf_cluster 下发目标版本号 -> vdc::mod_twf_cluster 提供安装包/ROM 包下载
> 支持端：全部 8 端（实现形态不同，详见 `vdi-kbs-process.md` §2.7.1）

**升级方式分两类**：PC 端（windows/mac/linux）与移动端（aphone/iphone）是**应用级更新**（换客户端程序）；**瘦终端三端（android4/android8/debian）是 ROM 升级**（整机镜像/刷机）。

```
终端::vdi_shortcut 启动客户端并连接 vdc
        │
        ▼
vdc::mod_twf_cluster 下发目标版本号（版本接口）
        │
        ▼
[独立进程型] 终端::SangforUD.exe（windows）/ 终端::vdi_update（linux）/ 终端::adesk-update（debian）
[进程内型]   终端::CSAgent（mac）/ 终端::SangforUpdater（android4 / android8，APK 服务）/ 终端::EasyConn 内模块（aphone·iphone）
        │
        ▼
vdc::mod_twf_cluster 提供安装包/ROM 包下载
        │
        ▼
[PC/移动端] 终端::更新模块 下载 → 校验 → 安装/静默升级 → 重启客户端
[瘦终端]    终端::更新模块 下载 ROM 包 → 进 recovery 刷机 → 重启整机
```

| 端 | 进程 | 日志 |
|---|---|---|
| windows | `SangforUD.exe` | `SangforUpdate.log` ✅（`SFLOG_LOOP_0` 不轮转，6MB 覆盖） |
| linux | `vdi_update` | `vdi_update.log` ✅（`/var/log/sangfor/vdiclient/`） |
| debian | `adesk-update` → `adesk-update2` | `adesk-update.log` ✅（内容为 `begin/finish adesk update rom`） |
| mac | `CSAgent`（进程内） | `CSAgent.log` ✅ |
| android4/android8 | `SangforUpdater`（APK 服务） | ⚠️ 见下"瘦终端刷机日志" |
| aphone/iphone | `EasyConn` 内模块 | aphone：`com.sangfor.vdi.client.tablet.log`；iphone：`EasyConn.log` |

**瘦终端刷机日志（重要，易误判）**：

| 端 | logcat 有 updater 记录？ | 真正的安装日志在哪 |
|---|---|---|
| android4 | ✅ **有**（tag 来自 `SangforUpdater`） | `recovery/last_log` —— 因 logcat 存量小、很快被覆盖，恢复出厂刷机时**真正可查的是 `last_log`** |
| android8 | ✅ 有 | 同上，`recovery/last_log` |
| debian | — | `adesk-update.log`（`begin/finish adesk update rom, argv: …`、`exit code N`，`package/usr/local/bin/adesk-update:36/72`） |

样板实证：`android4/recovery/last_log` 与 `android8/recovery/last_log` 均含 `Go to sangfor install packages`、`install /sdcard/ota/<ROM>.zip`（recovery 刷机记录）。

失败断点：VDC 版本接口不通；下载校验失败；ROM 包损坏/签名不符（recovery 刷机失败）；安装包被安全软件拦截；`vdi_update` 已有实例在跑（"there is another vdi update is running"）。

> **排查提示**：android4/android8 报"升级失败"时，**别只看 logcat** —— logcat 里 updater 记录可能已被覆盖。应直接取 `recovery/last_log` 看刷机结果。

### 6.5 虚拟机同步 IP（vdesk-setip）

> **分册落点**：本节所述 `虚拟机服务端` 侧的进程、日志与实现细节，按端分册写入 **`vdi-kbs-business-flows-winAgent.md`**（Windows 客户机内的 Agent 套件）。终端分册只描述本端如何触发该业务。


> **链路**：vdc::vmmgrd 把虚拟机的 IP 配置下发 -> qemu::VMP 接收并写入该虚拟机的元数据 -> qemu::qemu 把该配置随虚拟机启动暴露给客户机 -> 虚拟机服务端::SfSysPrep 读取配置 -> 虚拟机服务端::SfSysPrep 把 IP 配置设置给客户机操作系统
> 支持端：虚拟桌面（资源侧链路，见 §6.5 说明）

```
vdc::vmmgrd 把虚拟机的 IP 配置（静态 IP/掩码/网关/DNS/计算机名）下发
        │
        ▼
qemu::VMP 接收并写入该虚拟机的元数据（metadata）
        │
        ▼
qemu::qemu 把该配置随虚拟机启动暴露给客户机
        │
        ▼
虚拟机服务端::SfSysPrep（内核驱动，开机早期经 CPUID-Hypercall） 读取配置
        │
        ▼
虚拟机服务端::SfSysPrep 把 IP 配置设置给客户机操作系统（网卡地址、主机名等）
```

**两条落地路径（按平台区分）**：

| 路径 | 机制 | 适用 | 证据 |
|---|---|---|---|
| ① hypervisor 元数据（CPUID/Hypercall） | VMP 把元数据挂在虚拟机描述里，guest 内 `SfSysPrep` **内核驱动**在**开机早期**通过 CPUID-Hypercall 读取 JSON 并设置 IP/计算机名 | windows 虚拟机的标准路径 | `wins/x86/vRemoteApp/vRemoteAppServer/SfSysPrep/vmipmgr.cpp:762 SetIpAddress`（内核态实现，用 `ExFreePool`/`NTSTATUS`）；KB `SfSysPrep/doc/kb/仓库概览.md` |
| ② 会话内 Agent 通道 | VDI 客户端侧 `SyncMsgSender` 发送登录/同步信息 → 会话 → guest Agent 应用 | 登录信息同步（非网卡静态 IP） | `wins/x86/SangforCSClient/SyncMsgSender.cpp:61 OnSendSyncMsg_LoginInfo`、`TimeQuery.cpp:1364 ProcessSessionSync` |

**guest 侧处理入口**：`VDAgent::handle_client_ip_address`（`RVLAgent/vdagent/vdagent.cpp:11274`）——注意此函数名虽为 `client_ip_address`，处理的是**客户端上报自身地址**（同族消息），与路径 ① 的"给虚拟机设静态 IP"是两件事。

| 项 | 证据 |
|---|---|
| 端进程 | windows csclient（同步消息）；guest `SfSysPrep`(驱动) / `RVLAgent`(`VDAgent` 类) |
| 平台侧 | VDC → HCI/VMP → qemu |
| 关键字 | `ProcessSessionSync`（样板未触发）；`SfSysPrep` 相关日志在**虚拟机开机早期**，落 guest 系统盘 |
| 失败断点 | VDC→VMP 下发失败；VMP 元数据未写入；guest 驱动未加载（早期启动阶段）→ IP 未生效 |

> **纠正前版判断**：本文前版曾把 `SfSysPrep` 记为"死代码（已被注释）"，**该判断有误**——`SfSysPrep` 是**内核驱动**，负责开机早期从 hypervisor 元数据设 IP/计算机名，是 windows 虚拟机的标准路径。排障时若 guest 未拿到静态 IP，应优先查虚拟机元数据与 `SfSysPrep` 驱动加载，而非会话通道。

### 6.6 agent 升级（agent-update）

> **分册落点**：本节所述 `虚拟机服务端` 侧的进程、日志与实现细节，按端分册写入 **`vdi-kbs-business-flows-winAgent.md`**（Windows 客户机内的 Agent 套件）。终端分册只描述本端如何触发该业务。


> **链路**：qemu::VMP 下发新 agent 版本 -> 虚拟机服务端::VDAgentUpdate.exe 在客户机内安装 -> 虚拟机服务端::VDAgentUpdate.exe 替换 agent 并重启服务 -> 终端::RVLSession 会话恢复
> 支持端：全部 8 端（升级对象是客户机内的 VDAgent）

```
qemu::VMP 下发新 agent 版本
        │
        ▼
虚拟机服务端::VDAgentUpdate.exe 在客户机内安装
        │
        ▼
虚拟机服务端::VDAgentUpdate.exe 替换 agent 并重启服务
        │
        ▼
终端::RVLSession 会话恢复
```

| 项 | 证据 |
|---|---|
| 客户机进程 | `VDAgentUpdate.exe`（`VDAgentUpdate.cpp:292 InstallAgentUpdate`） |
| 日志 | 客户机 `SFLogs/SYSTEM/` 下 |
| 失败断点 | 安装包下发失败；文件被占用无法替换；重启后 agent 未恢复 |

### 6.7 虚拟机电源操作（vdesk-shutdown / vdesk-restart / vdesk-restore）


> **链路**：终端::vdi_client 发起 关机/重启/还原快照 指令 -> 终端::vdi_client 把指令发往 vdc -> vdc::vmmgrd 校验权限与目标状态后下发 -> qemu::VMP 执行关机/重启/还原快照 -> 虚拟机服务端::RVLAgent 感知电源事件 -> 终端::vdi_client 轮询或经通知刷新虚拟机状态
> 支持端：全部 8 端

```
终端::vdi_client 发起 关机/重启/还原快照 指令
        │
        ▼
终端::vdi_client 把指令发往 vdc
        │
        ▼
vdc::vmmgrd 校验权限与目标状态后下发
        │
        ▼
qemu::VMP（HCI 虚拟化层） 执行关机/重启/还原快照
        │
        ▼
虚拟机服务端::RVLAgent 感知电源事件
        │
        ▼
终端::vdi_client 轮询或经通知刷新虚拟机状态
```

| 端 | 调用链 | 证据 |
|---|---|---|
| windows | `app_client` / csclient → VDC | — |
| linux | `VC` → VDC | `VDI_Linux客户端_业务数据流.md:166` |
| mac | `SVC` / APP → VDC | `VDI_mac客户端_业务数据流.md:183` |
| debian | `adesk-client` → VDC / `vdictrl`(CLI) | — |
| sdxc(windows 5.9.8+) | `VC` | `vdi-kbs-workflow-sdxc.md:173` |

失败断点：VDC 返回失败；VMP 未响应；快照不存在（还原失败）。

### 6.8 vdi 客户端主题更新（client-themeupdate）


> **链路**：vdc::webui 配置"界面自定义" -> 终端::vdi_client 连接 vdc -> vdc::mod_twf_cluster 在认证/预登录响应里带上主题信息 -> vdc::tcmgrd 应答 TCCM_THEMEINFO -> 终端::ThemeMgr -> 终端::ThemeMgr 向 vdc 请求主题包 -> vdc::mod_twf_cluster 下发 /com/theme/theme.zip -> 终端::ThemeMgr 校验下载完整性 -> 终端::ThemeMgr 解压到本地主题目录 -> 终端::ThemeMgr 记录新 md5 -> 终端::vdi_client 重启后新主题生效
> 支持端：PC 三端（windows/mac/linux）+ 瘦终端三端（android4/android8/debian）
> 不支持端：aphone / iphone（移动端只有 `UIAppearance`/`R.color` 内置样式，**无服务端主题包下发与 MD5 比对**；`phone/VDIClient/IOS` 全树 `PcTheme`/`ThemeMd5` 零命中）
> 证据等级：windows `[READ]`、mac `[READ]`、android4/android8 `[READ]`、debian `[READ]`；**linux 为 `[KB]+日志实证`**（`PcTheme`/`ThemeMd5`/`ThemePath` 常量在 `ECTypes.h:89-94`，`vdi_login_client.log:192` 有下发 XML，但工作区 `vdi-linux-client/src` 内未找到消费这两个常量的代码，疑在预编译的 EC SDK 库中 → 见附录 C）

**原理（一句话）**：客户端连上 VDC 后，VDC 在认证响应里下发自定义主题的 `md5` 与下载路径；客户端算本地主题包的 md5，**不一致则下载主题包 → 解压 → 替换本地主题目录 → 重启客户端生效**；一致则跳过下载。

```
vdc::webui 配置"界面自定义"（theme_type/theme_name/theme_md5/theme_time）
        │  配置落盘：sf/etc/sangfor/ssl/vditc.conf
        ▼
终端::vdi_client 连接 vdc
        │
        ▼
vdc::mod_twf_cluster 在认证/预登录响应里带上主题信息
  ├ PC 老模型：<PcTheme enable="1" ThemeMd5="..." ThemePath="/com/theme/theme.zip"/>
  │            （conf.csp 的 PcThemeData；linux 样板 vdi_login_client.log 原样可见）
  ├ PC 新模型(5.9.8+ sdxc)：PcThemePath / PcThemeSha256 / PcThemeFilesSha256（login_auth.csp）
  └ 瘦终端：TCCM_GETCONF 权限位含 TC_R_MASK_CHGE_THEMEINFO
        ▼
vdc::tcmgrd 应答 TCCM_THEMEINFO（携带 md5）
        │
        ▼
终端::ThemeMgr（windows UpdateClientUIItem / mac runResetTheme / android4 / android8 CustomUIParser / debian sess.c）
  计算"本地当前主题包 md5"，与下发 md5 比对
        ├ 一致 → 直接使用本地主题，流程结束
        └ 不一致（或本地包不存在/损坏）→ 继续
                ▼
        终端::ThemeMgr 向 vdc 请求主题包
                ▼
        vdc::mod_twf_cluster 下发 /com/theme/theme.zip（瘦终端经 vdc::tcmgrd 的 TCCM_FILE 分片）
                ▼
        终端::ThemeMgr 校验下载完整性
                ▼
        终端::ThemeMgr 解压到本地主题目录（先临时目录，再 mv 原子替换）
                ▼
        终端::ThemeMgr 记录新 md5（注册表 / 配置文件 / persist 属性）
                ▼
        终端::vdi_client 重启后新主题生效（windows 例外：即时重建主题窗口）
```

**分端实现对照**：

| 端 | VDC 下发通道 | 本地 md5 存放 | 比对后动作 |
|---|---|---|---|
| windows | `conf.csp` 的 `PcThemeData`（`enable`/`ThemeMd5`/`ThemePath`） | 注册表 `HKEY_LOCAL_MACHINE\HKEY_CSCLIENT\CSCLIENT_UI_PACKAGE` 指向的包文件，现场 `HashFile` 现算 | `stricmp(g_szUIPackageMD5, szPackageMD5) != 0` → 下载到 `%TEMP%\package.zip`（非管理员）或安装目录 `package.zip` → `UpdateClientUIItem` 解 `theme.ini`/`pc_background.png`/`logo.png` → `RegSaveClientUIOptions` → `UpdateThemedWindow()` → `WM_UPDATE_THEMED_WINDOW` → `OnUpdateThemedWindow`：`UpdateClientTheme()` 重载 banner/图标 + 刷新已注册主题窗口的 `WM_SETICON`（**本进程内即时生效**） |
| mac | `conf.csp` 的 `PcTheme`（`ConfManager::GetThemeMd5/GetThemePath`）；UDM 拉起时改用 `UDMSysConf` 的 `theme_md5/theme_path` | `~/…/themepack/theme/theme.zip`，现场 `ECMD5::CalcFile` | 服务端 md5 转大写后 `strcmp`；不一致 → 清 `themepre`/`themebak` → 下载 `https://<vdc>:<port><themepath>` 到 `themepre` → 解压 → **`mv` 原子替换** `theme` 目录 |
| linux | `conf.csp` 的 `PcTheme`（样板 `vdi_login_client.log:192` 可见 `<PcTheme enable="1" ThemeMd5="afa8…"/>`） | 本地主题包文件（md5 现算） | 同 PC 老模型：md5 不同则下载 `/com/theme/theme.zip` → 解压 → **重启 vdi_local_client 生效**（实现库未在源码树内，见上证据等级） |
| android4 / android8 | **不走 HTTP**：TCAgent 的 `TCCM_GETCONF` 应答里权限位 `TC_R_MASK_CHGE_THEMEINFO` → `sess_send_themeinfo_req` → VDC 回 `TCCM_THEMEINFO`（带 md5） | 系统属性 `persist.tc.md5.customui`（`CustomUIParser:139` 写入 `TcUtils.getMd5Str(FILE_PATH_CUSTOM_UI)`） | md5 不同 → `TCCM_FILE` 拉 `adesk_custom.zip` 落 `/data/...FILE_PATH_CUSTOM_UI` → `extractCustomUI` 解压 → `updateCustomUISettings()` 装壁纸/EC 界面/开机动画 → 重新写 `persist.tc.md5.customui` → **`reStartEasyConnect()` 重启 EC** |
| debian | `TCCM_GETCONF` 权限位 `TC_R_MASK_CHGE_THEMEINFO` → `sess_send_themeinfo_req` → `TCCM_THEMEINFO` | `/etc/adesk/custom_theme.conf` 的 `md5`/`enable`/`time`（`sess.c:256`） | `strcasecmp(rep_md5, theme_md5)`；不同 → 清 `/tmp/custom/` → `TCCM_FILE` 分片落 `adesk_custom.zip` → `check_theme_file()` 二次校验（⚠️ 实现是 `MD5(hex_decode(文件md5))`，与应答 md5 未必同构）→ `/usr/local/bin/adesk_update_uisetting.sh` 解压换图标/背景/CSS/开机动画 → 写 `custom_theme_temp.conf` |

**关键判据与日志锚点**：

| 阶段 | windows | mac | linux | android4 / android8 | debian |
|---|---|---|---|---|---|
| VDC 配置源 | `sf/etc/sangfor/ssl/vditc.conf`：`theme_type/theme_name/theme_md5/theme_time`（样板 vdc 包内有） | 同左 | 同左 | 同左 | 同左 |
| 下发 | `[ui]package path[/com/theme/theme.zip], md5[...]` | `[conf] Get pcTheme ThemeMd5 failed.` | `vdi_login_client.log` 中 `<PcTheme …>` 原文 | logcat `tcagent`：`[custom]` / `sess_send_themeinfo_req` | `sess.c` `MSG_INFO`：`[sess_recv_themeinfo_rep] rep_md5: …` |
| md5 比对 | `[ui]local package not exist or out of date, update from vdc.` | `client theme md5:%s server theme md5:%s` / `theme md5 is agreed.` | `[ui]…`（同 PC 老模型） | `persist.tc.md5.customui` 属性值前后变化 | `[sess_recv_themeinfo_rep]enable[%d] time[%d], md5[%s]` |
| 下载 | `down url https://<vdc>:443/com/theme/theme.zip file C:\...\Temp\package.zip success` | `Download Theme.zip Success.` / `Download Theme.zip Failed.` | 同 PC 老模型 | logcat `[custom] receiveCustomUIDone:` | `[sess_recv_getfile_rep] recv file_size = …` |
| 解压/安装 | `[ui]update file from package [...theme.ini]`、`[ui]package saved to [...]` | `Unzip Theme.zip Success.`／`rename failed`（`runResetThemeUpdate` 的 `mv`） | — | `MSG_CUSTOM_THEME_DOWN` → `loadCustonmUI()` | `logger -t adesk_update_uisetting` （**syslog**，不是 `adesk-agent.log`）：`[start] update adesk theme` |
| 生效 | `[ui]update themed window, callback …` → `OnUpdateThemedWindow`（banner/图标即时换，**不强制重启**） | 重启客户端 | 重启 `vdi_local_client` | `Common.restartThinEC` / `NetSwitchObsever.reStartEasyConnect()` | 重启（或用 `adesk_recover_uisetting.sh` 就地恢复） |

**样板实证**：

- windows：`wins/…/sfcore.log` —— `[ui]package path[/com/theme/theme.zip], md5[4939d18c…]` → `down url https://10.184.84.11:443/com/theme/theme.zip … success` → `[ui]update themed window, callback 0046B7F7`。
- linux：`vdi_login_client.log:192/329`、`vdi_session.log:223` 均含 `<PcTheme enable="1" ThemeMd5="afa8f5bb…" ThemePath ="/com/theme/theme.zip"/>`。
- debian：样板日志只有 `[start] recover adesk theme type: sangfor` / `[end]recover adesk theme success`（走的是**恢复**分支，`adesk_recover_uisetting.sh`），说明该样板主题 md5 一致、未触发下载。
- mac：样板只有 `runResetTheme` → `runResetThemeUpdate` 阶段 `rename failed No such file or directory`（`Common.mm:590` 的 `runResetThemeUpdate` 更新步骤，非 `:712` 的 `runRemoveTheme`），说明 md5 不一致后进了解压/替换，但 `themepre` 目录内容缺失 → `mv` 失败。
- android4/android8：样板 logcat 无 `[custom]` 记录（主题未变更）。

**失败断点（按顺序）**：

1. VDC 未开"界面自定义"或 `theme_md5` 为空 → 客户端走 `RegResetClientUIOptions` / `runRemoveTheme` / `disableCustomUI()`，**主动清掉本地主题**（不报错，表现为"主题被还原成默认"）。
2. 认证响应里没有 `PcTheme` 节点（老 VDC / 被代理改写）→ 同 1。
3. 主题包下载失败：VDC `/com/theme/theme.zip` 404、TLS 证书失败、网络不通 → mac `Download Theme.zip Failed.`、windows `download ui package failed`。
4. md5 写回失败：windows 注册表无权限（非管理员时包落 `%TEMP%`，重启后可能被清 → 每次登录都重下）。
5. 解压/替换失败：mac `rename failed`（目标目录不存在）、zip 损坏、磁盘满。
6. 生效失败：客户端未重启（linux/android4/android8/debian 必须重启）、`persist.tc.md5.customui` 已更新但 EC 未重启 → **md5 已"记住"但界面还是旧的**，此后再登录不会再下载，需手工清属性。
7. debian 特有：`check_theme_file()` 的 `MD5(hex_decode(...))` 双重摘要，若与 VDC 应答 md5 生成方式不一致会**一直校验失败并删包**（`rm -rf` 分支），表现为"主题永远更不上去"。

> **排查提示**：主题"不更新"时先看三处——(a) VDC `vditc.conf` 里 `theme_md5` 是否真的变了；(b) 客户端本地 md5（windows 注册表包文件 / mac `themepack/theme/theme.zip` / android4 / android8 `getprop persist.tc.md5.customui` / debian `custom_theme.conf`）；(c) 是否重启了客户端。三者对不上就不会下载，下载了没重启也不会生效。

---

## 7. VDC 平台侧业务（控制台 / 资源编排）

> **与 §1–§6 的口径差异**：§1–§6 是"终端 × 业务"，每项开头标"支持端"。§7 的业务**发生在 VDC 自身**或其与 HCI/VMP 之间，**不以终端分端**——终端只是被通知/被查询的对象。因此 §7 每项标的是"**参与组件**"而非支持端，附录 A 的矩阵**不收录 §7 的项**。
>
> **优先级说明**：§7 只收"**出了问题用户必然看见、且链路跨 3 个以上组件**"的业务。按这个口径，本节收录 4 项，按排障优先级排序：控制台登录（进不去就什么都查不了）> 虚拟机状态查询（控制台页面一切数据的地基）> 通知终端开机（跨 VDC→交换机广播→终端硬件，断点最多）> 虚拟机同步模板（异步任务 + 批量 VM，状态机最复杂）。
>
> **分册落点**：本节四项的进程、端口、日志与错误码细节，写入 **`vdi-kbs-business-flows-vdc.md`**（§3.1–§3.4），该册另补三项本节未收的 VDC 业务：**集群同步**（§3.5）、**AD 域用户登录**（§3.6）、**终端用户登录与桌面分配**（§3.7）。
>
> **口径差异提醒**：本节按 **Apache + PHP webui** 的口径描述控制台登录（`ctrl_user.sfr`、`adminSessionHelper.php`）；VDC 分册按**当前模块代码**描述，控制台登录实为 **`boa` + `login.cgi`（C++ CGI）**，密码比对在 `cgi_login/LoginMain.cpp`。**两处不一致时以分册为准**——分册是直读 `linuxs/` 源码与 `boa.conf` 得到的，本节的相关表述为早期整理。

### 7.1 VDC 控制台登录（vdc-login）


> **链路**：终端::浏览器 访问 vdc 控制台首页 /svpn/… -> vdc::webui include _inc/adminSessionHelper.php，读 /etc/sinfor/UserCookie.dat -> 终端::浏览器 提交用户名 + 密码 -> vdc::webui 按三条路径校验
> 参与组件：浏览器 → VDC Apache(`mod_twf_cluster`) → VDC PHP webui → `/etc/sinfor/ctrl_user.sfr` / `/etc/sinfor/UserCookie.dat`
> 证据等级：`[READ]`（servlet、PHP helper、cookie 文件格式定义均已直读）

**原理**：控制台登录**不经过 `/por/*.csp`**，它走 Apache 下的 **PHP 会话**。密码校验的凭据是打包在 VDC 上的 `ctrl_user.sfr`，会话状态落在 `UserCookie.dat`。这与终端登录（§1.2，走 `login_psw.csp` + twfid）是两套完全独立的机制——**"用户能登录 VDI"与"管理员能进控制台"互不影响**，排障时必须先分清是哪一侧。

```
终端::浏览器 访问 vdc 控制台首页 /svpn/…
        │
        ▼
vdc::webui(PHP) include _inc/adminSessionHelper.php，读 /etc/sinfor/UserCookie.dat（二进制会话表）
        │
        ├ 会话有效（sessionid 命中 + state 正常 + 未超时）→ vdc::webui 直接渲染，结束
        └ 无效/过期 → vdc::webui 跳登录页
                │
                ▼
        终端::浏览器 提交用户名 + 密码（+ 可选 ukey / 短信）
                │
                ▼
        vdc::webui 按三条路径校验（见下表）
           a) 与本地 ctrl_user.sfr 中的口令摘要比对
           b) ukey 证书校验（AUTH_METHOD_UKEY）
           c) 外部认证服务器（LDAP/AD/radius 等）
                │
                ├ 失败 → vdc::webui 返回 ADMIN_AUTH_FAILED(-35)，累计失败次数
                └ 成功 → vdc::webui 在 UserCookie.dat 追加一条会话记录
                          （sessionid 8B / username 66B / ip 4B /
                            lastLoginTime 8B / passedAuthSet 4B / state 4B）
                          → 下发会话 cookie → 进入控制台
```

**关键结构（`UserCookie.dat` 记录格式，`_inc/adminSessionHelper.php:11-23`）**：

| 字段 | 长度 | 说明 |
|---|---|---|
| `RECORD_SESSION_SIZE` | 8B | 会话 id |
| `RECORD_USERPURVIEW_SIZE` | 2B | 保留字段（权限位） |
| `RECORD_USERNAME_SIZE` | 66B | 用户名（定长，含结尾 0） |
| `RECORD_DWIP_SIZE` | 4B | 登录来源 IP（`dw`） |
| `RECORD_DWLASTLOGINTIME_SIZE` | 8B | 上次登录时间 |
| `RECORD_PASSED_AUTH_SET_SIZE` | 4B | 已通过的认证方式位图 |
| `RECORD_STATE_SIZE` | 4B | 会话状态 |

认证方式位图：`AUTH_METHOD_PASSWORD = 1<<0`、`AUTH_METHOD_UKEY = 1<<1`、`AUTH_METHOD_SMS = 1<<2`（同文件 `:25-27`）。**强制组合认证**（如"密码+短信"）在控制台上就是 `passedAuthSet == PASSWORD|SMS`，这是"输对了密码还是进不去"最常见的原因。

**认证路径判定**：

| 场景 | 凭据来源 | 判据 |
|---|---|---|
| 本地管理员 | `/etc/sinfor/ctrl_user.sfr`（`__ADMIN_ACCOUNT_FILE`，`_inc/svpndefine.php:809`） | 口令摘要比对 |
| UKey | 浏览器插件读证书 → 提交签名 | `passedAuthSet & AUTH_METHOD_UKEY` |
| 短信 | 经短信网关下发验证码 | `passedAuthSet & AUTH_METHOD_SMS` |
| 外部认证 | 认证服务器（LDAP/AD/radius） | 认证服务器返回码；失败落 `ADMIN_AUTH_FAILED(-35)` |
| 三权分立/角色 | 角色配置（`ctrlmn/adminrole/`） | 登录后按角色过滤菜单，**不影响登录成败** |

**失败断点（按顺序）**：

1. **Apache/`mod_twf_cluster` 未起来** → 控制台页面 502/空白，但 `/por/*.csp` 也一起挂（终端也登录不了）。这一条可与"只有控制台进不去"区分开。
2. **PHP-FPM 挂了或 `webui` 目录被替换** → 页面 500，`_inc/*.php` include 失败。
3. **`ctrl_user.sfr` 丢失/损坏/权限错** → 所有本地管理员都登不进，报 `ADMIN_AUTH_FAILED(-35)`；uat/升级后高发。
4. **`UserCookie.dat` 损坏** → 表现为"能登录成功但一刷新就退出"或"登录后立刻跳回登录页"。
5. **认证服务器不可达** → 外部认证路径超时；若管理员账号也被配到外部服务器，则**本地账号兜底也会失效**。
6. **组合认证缺一步** → 密码对但 `passedAuthSet` 未集齐，被挡在二次认证页；表现像"密码错误"。
7. **会话超时策略** → 空闲超时后静默失效，再次操作被弹回登录页（不是故障，但常被误报）。
8. **集群场景**：控制台请求带 `COMFUN_IS_DN` / `COMFUN_IS_LB` 标志时，**部分写操作被直接返回 0**（`VMMgr.php:188`、`:236`），表现为"点保存没反应"——这是设计上的主备过滤，不是权限问题。

**排查顺序（最快路径）**：先 curl 一个 `/por/rclist.csp` 看 Apache 是否活着 → 再看 `ctrl_user.sfr` 是否存在且可读 → 再看 `UserCookie.dat` 是否可写 → 最后看认证服务器连通性。

### 7.2 VDC 查询虚拟机状态（vdc-vmstate）

> **分册落点**：本业务的进程、端口、日志与错误码细节见 **`vdi-kbs-business-flows-vdc.md` §3.2**（含 `VMRuntimeState` 全枚举、`SyncFailedTimes` 连续失败判定、定时同步 2 分钟周期与 `fullsync` 的 `api.FullSync/Status` 工具）。


> **链路**：qemu::VTP 周期上报 VM 运行时状态 -> vdc::vdictrl 收请求 -> vdc::vdictrl InitVmListFromQdbm 先 DROP 再 CREATE vm_status + vm_auth_status -> vdc::vdictrl InitVmIPFromVdb 补齐 vm_status 里的 IP -> vdc::webui getVmManageSq3 导出临时库 -> vdc::webui 按 status 渲染图标/文案，交 终端::浏览器 呈现虚拟机状态列表
> 参与组件：控制台 PHP → `vdiutil -getvmlist` → `vdictrl`(vtpsocket) → VTP(qemu 宿主层) 运行时上报 → `vm_status` 表
> 证据等级：`[READ]`；状态映射表为 `[READ]` 源码头 + `[KB]` 语义

**原理**：控制台页面上所有虚拟机状态**不是实时向 VTP 查询的**，而是：VTP 周期性把运行时状态上报给 `vdictrl`，`vdictrl` 落到 SQLite 的 `vm_status` 表；PHP 通过 `vdiutil -getvmlist -output <tmp.sq3>` 把这张表导出成临时库，再查。**所以"控制台状态不准/不刷新"绝大多数是这条导出链的问题，不是 VTP 状态错。**

```
qemu::VTP（HCI 宿主层）运行时 周期上报 VM 运行时状态（State/CPU/内存/磁盘/图形内存/
                          DisplayName/IsLocked/RCid/IP/UserState/AgentVersion/LastLogin…）
        │
        ▼
vdc::vdictrl(CVtpRequestSocket::DealReqPackage) 收请求（vdiutil_request 定长头 + body）
        │  按 request_type 分发；getvmlist 走 DealWithLocal 短路分支
        ▼
vdc::vdictrl InitVmListFromQdbm(sql_db) 先 DROP 再 CREATE vm_status + vm_auth_status
  逐 VM 写入：id/status/vm_name/is_used/vtp_id/vtp_name/rc_id/rc_name/
              ip/ip_int/apply_username/user_state/agent_version/last_login/cpu_num/…
  └ UserState != DesktopUserOnline 时强制落 DesktopUserOffline（vtpsocket.cpp:1719）
  └ restore_mode 决定 rc_db.model = VM_PRIVATE_MODEL / VM_RECOVER_MODEL（:1726）
        │
        ▼
vdc::vdictrl InitVmIPFromVdb(sql_db) 补齐 vm_status 里的 IP
        │
        ▼
vdc::webui(PHP) getVmManageSq3($conn, $needDataSync=false, $interval=0) 导出临时库
   - $needDataSync=true 时先异步触发 VmmgrHelper::Sync()
   - flock 独占锁（VM_MANAGE_LOCK），防并发导出
   - $interval!=0 且临时库年轻 → 直接复用，不重新导出
   - 重试 3 次（每次 unlink 后重跑 vdiutil，sleep 1s），并用 validVmManageSq3() 校验
        │
        ▼
vdc::webui 按 status 渲染图标/文案，交 终端::浏览器 呈现虚拟机状态列表
```

**两条查询链路必须分清**：

| 链路 | 入口 | 数据来源 | 实时性 | 用在哪 |
|---|---|---|---|---|
| **快照导出链（默认）** | `vdiutil -getvmlist -output tmp.sq3` | `vdictrl` 的 `vm_status` 表 | VTP 上报周期 + 导出间隔（`$interval`） | 列表页、统计、批量操作前校验 |
| **gRPC 直查链** | `/v1/vmmgrd/vm/query`、`/v1/vmmgrd/vm/brief-query`（`VMMgr.php:222/382`） | `vmmgrd` 内存/DB `model` | 近实时 | 单 VM 详情、模板版本更新前取 VM |
| **连接信息链** | `vmmgrd` → `cloudmgrd.GetSpiceInfo` | VTP 当前状态 | 强实时 | 点"连接"前判定能否连 |

**连接前状态闸门（`pkg/spice/query_spice.go:83-97`）**——这是"点桌面连不上"最直接的判据：

| VTP 返回状态 | VDC 判定 | 客户端看到 |
|---|---|---|
| `VM_RESTARTING` | `VMIsRebooting` | "虚拟机正在重启" |
| `VM_STOPPED` / `VM_UNKNOW` | `VMAlreadyShutdown` | "虚拟机已关机" |
| `VM_MIGRATING` | `VMIsMigrating` | "虚拟机正在迁移" |
| `NodeIP==""` 或 `Port<=0` | `InvalidConnectInfo` | "连接信息无效"（**VTP 起了但 spice 端口没分配**） |
| 其它（running） | 通过 | 正常建 SPICE 连接 |

**失败断点（按顺序）**：

1. **`vdictrl` 挂了** → `vdiutil -getvmlist` 返回非 0 或临时库不存在，PHP 重试 3 次后 `ERROR_FAIL`，页面"获取虚拟机数据失败"（`common_functions.php:3795` 有 `getvmlist failed.` 日志）。
2. **`vm_status` 表建出来但为空** → VTP 未上报（VTP 断了 / 上报通道不通），页面所有 VM 显示未知。
3. **导出临时库损坏** → `validVmManageSq3()` 判无效 → 重试；持续失败说明导出过程被写坏（磁盘满、并发写）。
4. **`flock` 抢不到** → `getVmManageSq3 flock failed.`，高并发页面（如批量操作页）时偶发，表现为超时。
5. **`is_used` / `user_state` 与预期不符** → VTP 上报的 `UserState` 被强制降级为 `DesktopUserOffline`（`vtpsocket.cpp:1719`），因为判定条件是 `!= DesktopUserOnline` **而不是** `== DesktopUserOffline`，任何非枚举值都会被当成离线。
6. **连接被拒但与列表显示"运行中"矛盾** → 列表来自 `vm_status`（旧快照），连接走 `GetSpiceInfo`（实时）。这是**两链路口径差**的必然结果，不是 bug。

**排查提示**：页面状态与真实状态不一致时，先手工执行一次 `vdiutil -getvmlist -output /tmp/x.sq3`，用 `sqlite3 /tmp/x.sq3 'select id,status,name from vm_status'` 对照 VTP 端真实状态。**能对上 → 问题在 PHP 侧（`$interval` 缓存、锁）；对不上 → 问题在 VTP 上报或 `vdictrl`。**

### 7.3 VDC 通知终端开机（vdc-setuptc）

> **分册落点**：本业务的三道过滤（PHP 能力位 `tc_feature` → `tcinfo.state = 0` → 区域权限）、`wakeonlan` 的 102 字节组包与 `-macs` 的 `\0` 分隔格式、失败日志为 INFO 级别且记的是 `hardsn` 等细节，见 **`vdi-kbs-business-flows-vdc.md` §3.3**。

> 参与组件：控制台 PHP → `/sf/sbin/tc_startup.sh` → `/sf/bin/wakeonlan`（**WOL 魔术包**）→ 交换机广播域 → 瘦终端网卡
> 证据等级：`[READ]`（脚本、`wakeonlan.cpp` 报文构造、控制台入口均已直读）

**原理**：VDC 通知瘦终端开机**不是下发指令让终端自己启动**，而是**由 VDC 直接发 WOL 魔术包把终端从关机/休眠态唤醒**。它要求三件事同时成立：终端网卡支持 WOL 且已开启、VDC 与终端处于**同一广播域**（或广播能被转发）、`tcinfo` 里有正确的 MAC。

**与"发出去就不管"的常见误解不同**：`tc_startup.sh` **带 3 轮重试 + 状态轮询**——每轮查 `tcinfo where state=0`（state=0 才是"可被开机"的关机态），对剩余未开机的发一次包，`sleep 15s` 后再查。三轮后仍未开机的，写一条告警到 syslog：

```
logtool $LOG_LEVEL_INFO "tc_startup.sh" "start up failed! client: [<hardsn,...>]"
```

所以**"点了开机没反应"其实有日志可查**，先在 VDC syslog 里找 `tc_startup.sh` 这条告警，就能区分"前端根本没发"和"发了三轮没成功"。

```
终端::浏览器 在"终端管理"勾选终端，点"开机"
        │
        ▼
vdc::webui(ClientManageController::startUpClient) 校验编辑权限与区域权限
   ├ CheckRight_Ex(CHECK_EDIT_RIGHT)                     // 编辑权限
   ├ GetStartUpTypeList() = SELECT box_type FROM tc_feature WHERE client_feature%2=1
   │     └ 只有"支持远程开机"的机型才允许，其余被 buildClientIds 静默剔除
   └ 逐台 CheckIsEnableEditObj(AREA_OBJ_CLIENT, tcid)     // 区域权限，失败即整体拒绝
        │
        ▼  myPopen("tc_startup.sh \"<id,...>\" &")        // 后台执行，接口立即返回
vdc::webui 回显"客户机开机命令已经成功发送"  ← 只代表脚本被拉起，不代表开机成功
        │
        ▼
vdc::tc_startup.sh 启动（最多 3 轮，每轮间隔 15s）
   每轮：dbctl exec -d db_console -q \
            "select id,state,mac,hardsn from tcinfo where state = 0 and id in (<ids>)"
         ├ 结果为空 → 已全部开机，return 0
         └ 非空 → vdc::wakeonlan 发魔术包
                   │
                   ▼
             vdc::wakeonlan 构造报文（wakeonlan.cpp:164-178）
               0xff × 6                    (MAC_ADDR_LEN = 6)
               + <目标 MAC> × 16           (BROADCAST_PACKAGE_MAC_NUM = 16)
               目标 255.255.255.255:32767  (DEFAULT_BROADCAST_TARGET)
                   │
                   ▼
             二层广播到同广播域
                   │
                   ▼
             终端::网卡（WOL） MAC 匹配后唤醒网卡并开机
        │
        └ 3 轮后仍 state=0 → vdc::tc_startup.sh logtool 告警 "start up failed! client: [hardsn,...]"，return 1
                │
                ▼
终端::vdi_client 上线后走 §1.1 选路 + §1.2 认证 → 出现在控制台在线列表
```

> **链路**：终端::浏览器 勾选终端点开机 → ▶ vdc::webui(`startUpClient`，校编辑权限/机型能力位/区域权限) → ▶ vdc::`tc_startup.sh`(3 轮×15s，SQL 过滤 `state=0`) → ▶ vdc::`wakeonlan`(WOL 魔术包) → 交换机广播域 → 终端::网卡(WOL) 唤醒开机 → 终端::vdi_client 上线

**关键判据**：

| 判据 | 说明 | 失败表现 |
|---|---|---|
| 机型支持远程开机 | `tc_feature.client_feature % 2 == 1` | 机型不在列表 → 被 `buildClientIds` **静默剔除**，页面报"已成功发送"但一条包都没发 |
| 区域权限 | `CheckIsEnableEditObj(AREA_OBJ_CLIENT, tcid)` 逐台校验 | 任一终端无权限 → **整体** `ERROR_NO_OBJ_AREA_RIGHT`，一个都不发 |
| 终端处于 `state=0` | SQL 硬过滤 `state = 0` | 非 0（在线/异常）→ 该终端被 SQL 过滤掉，**不参与本轮**，但也不报错 |
| MAC 正确 | `tcinfo.mac` 与实际网卡一致 | 包发了，目标 MAC 不匹配，终端不亮 |
| 同广播域 | 魔术包发 `255.255.255.255`，通常不跨网段 | 跨网段部署**完全无效**，3 轮后只能靠 syslog 告警发现 |
| 终端 WOL 已开 | 网卡/BIOS 的 Wake-on-LAN / PME | 包到了但不响应 |
| 网卡待机供电 | 关机后网卡仍需供电 | 拔电/关排插的终端永不响应 |

**为什么这项排障优先级高**：链路上**有多处静默失败点**——机型被过滤、state 被 SQL 过滤、权限拒绝、广播不跨网段、WOL 未开启——其中前三处**接口都返回成功**。因此判据不在控制台回显，而在这三处：VDC syslog 的 `start up failed! client: [hardsn]`（有没有真的失败）、`tcinfo.state` 和 `tcinfo.mac`（数据对不对）、抓包（包有没有出去/到没到）。

```bash
# 1) 先确定"是否真的失败"——只有 3 轮后才写这条
grep "tc_startup.sh" /var/log/messages        # 或 journalctl | grep tc_startup
#    出现 "start up failed! client: [<hardsn>]" → 包发了但终端没起来
#    完全没有这条，且控制台说"已发送" → 脚本没跑起来 / 被机型或权限过滤

# 2) 核对数据源
dbctl exec -d db_console -q "select id,state,mac,hardsn from tcinfo where id in (<id>)"
#    state != 0 → SQL 会把它过滤掉，永远不会被开
#    mac 为空/全零/与实际不符 → 包发出去也没人认

# 3) 抓包确认包出去了
tcpdump -i any -n -X 'udp port 32767 or ether broadcast' -c 5
#    期望：6 字节 0xff 后跟 16 次重复的目标 MAC

# 4) 手工绕过脚本验证报文与网络
/sf/bin/wakeonlan -number 1 -macs <终端MAC>
#    终端侧同一交换机镜像口抓包：收到 → 问题在终端网卡/WOL 设置；收不到 → 问题在网络/广播域
```

**失败断点（按顺序）**：

1. **机型不支持远程开机** → `tc_feature.client_feature%2 != 1`，`buildClientIds` 剔除；接口仍返回 `ERROR_OK` 并回显"已成功发送"。
2. **区域权限不足** → `ERROR_NO_OBJ_AREA_RIGHT`，整体不发。
3. **`tc_startup.sh` 未执行** → `myPopen` 是**后台异步**（`&`），脚本若因 PATH/权限/被升级覆盖而失败，**控制台完全无感**（报错只进 syslog）。
4. **终端 state 非 0** → 被 SQL 过滤，本轮不发；若全部被过滤，第一轮直接 `return 0`，**没有告警、没有提示**，表现为"点了没反应也没日志"。
5. **MAC 为空/全零/格式错** → `wakeonlan` 发出的包无效。
6. **VDC 网卡/路由选错** → 多网卡/VLAN 场景下广播从错误接口出去。
7. **交换机不转发广播** → 端口隔离、跨 VLAN、跨网段。
8. **终端 WOL 未开启 / 已彻底断电** → 包到了也不响应（网卡无待机供电）。
9. **终端起来了但没上线** → 转入 §1.1/§1.2 的排障路径（选路、认证），与本业务无关。

### 7.4 VDC 虚拟机同步模板（vdc-vmupdate）

> **分册落点**：四个 cron 的锁策略（`GetDuration()-1s` 与固定 1 小时）、消息触发补路、`4040001` 的责任归属，见 **`vdi-kbs-business-flows-vdc.md` §3.4**。


> **链路**：终端::浏览器 在控制台"更新模板并更新虚拟机" -> vdc::tplmgrd CreateTplVersion -> vdc::webui POST /v1/vmmgrd/vm/update-tpl-version -> vdc::webui 在集群 DN/LB 节点 → 直接 return 0 -> vdc::vmmgrd 接收任务，转 VMMgr.Updater -> vdc::vmmgrd 立即返回 taskID -> vdc::vmmgrd tplversion 状态机 -> vdc::vdictrl 转交 qemu::VTP 执行 -> vdc::vmmgrd 回写 VM 的模板版本号并更新任务进度 -> vdc::taskd 汇总任务进度 -> 终端::浏览器 轮询任务状态
> 参与组件：控制台 PHP(`svpn/tplmgr/`、`svpn/vmmgt/VMMgr.php`) → `tplmgrd`(模板服务) → `vmmgrd`(`UpdateVMTplVersion`) → `taskd`(异步任务) → `vdictrl` → VTP
> 证据等级：`[READ]`（控制台 PHP 调用链、`vmmgrd` service、`tplversion` 状态机、`vms_tpl_version_checker` 过滤规则均已直读）

**原理**：这是**整个 VDC 里状态机最复杂的业务**——它不是"复制文件"，而是一次**批量、异步、可中断、带前置检查的虚拟机重建/换盘任务**。控制台一次"更新模板"，背后要经过：模板服务出新版本 → 生成 task → `vmmgrd` 按 VM 逐台检查 → 逐台排队执行 → 期间 VM 状态被强制推进 → 完成后回写版本号。**任何一环断掉，都会留下一批"卡在中间态"的 VM**，而这正是排障最难的形态。

```
终端::浏览器 在控制台"更新模板并更新虚拟机"
  参数：tpl_id / version_id / vmids[] / update_from_cur_state /
        apply_time / is_keep_powerstate / is_apply_immediately
        │
        ├─(A) 从"当前运行状态"更新
        │      vdc::tplmgrd CreateTplVersion
        │      前置：至少一台 qemu::VTP 在线（ListVtpCtrlByState(VTP_ONLINE)）
        │      产出：taskID
        │      失败：ERROR_VTP_CONN_TIMEOUT（无 VTP 在线）
        │
        └─(B) 从"历史版本"更新 → 无 taskID，直接用版本号
                │
                ▼
        vdc::webui(VMMgr::EditVMTplVerReq) POST /v1/vmmgrd/vm/update-tpl-version
          body: {isKeepPowerState, isApplyImmediately, applyTime,
                 taskID, tplVersion, tplID, ids[]}
                │
                ├ vdc::webui 在集群 DN/LB 节点 → 直接 return 0（主备过滤，见 §7.1 断点 8）
                ▼
        vdc::vmmgrd(Server.UpdateVMTplVersion) 接收任务，转 VMMgr.Updater
        │
        ▼
        vdc::vmmgrd 立即返回 taskID（异步，不阻塞）
        │
        ▼
        vdc::vmmgrd tplversion 状态机（tplversion_update.go / vms_tpl_version_checker.go）
          1. UpdateTplVersionTaskHandle 生成任务记录
          2. VMsTplVersionChecker 逐台检查，决定"跳过/执行"
          3. 按 isKeepPowerState / isApplyImmediately / applyTime 决定执行时机
          4. 逐台下发到 vdc::vdictrl
                ▼
        vdc::vdictrl 转交 qemu::VTP 执行（关机 → 换盘/重建 → 开机）
                ▼
        vdc::vmmgrd 回写 VM 的模板版本号并更新任务进度
                ▼
        vdc::taskd 汇总任务进度
                ▼
        终端::浏览器 轮询任务状态
```

**两条入口的差异（决定排障方向）**：

| | (A) 从当前状态更新 | (B) 从历史版本更新 |
|---|---|---|
| 是否走 `tplmgrd` | 是（`CreateTplVersionReq`） | 否 |
| 是否产生新模板版本 | **是**（先快照当前 VM 状态成新版本） | 否（版本已存在） |
| `taskID` | 有 | **空字符串** |
| 前置条件 | 至少一台 VTP **在线** | 只需 VTP 可达 |
| 首要不满足时 | `ERROR_VTP_CONN_TIMEOUT` | 任务创建成功后才在逐台阶段失败 |
| 典型失败 | 模板快照阶段失败，**一台 VM 都没动** | 部分 VM 已更新，部分失败 |

**`vmsTplVerChecker` 的四类归类——这才是"为什么勾了 10 台只更新了 7 台"的准确答案**：

检查器**不看 VM 的"模板版本号"，而是看 VM 磁盘当前的 `baseImageID`（基镜像 id）**，再反查该基镜像对应哪个模板版本。它把每台 VM 归入四类（`vms_tpl_version_checker.go:88-100` 注释 + `:136-161` 实现）：

| 归类 | 判定条件 | 结果 |
|---|---|---|
| `successVMIDs` | 基镜像**已生效**，且其模板版本 **==** 本次目标版本 | 已是最新，**无需动作，算成功** |
| `successNotTplVerVMIDs` | 基镜像**已生效**，但模板版本 **!=** 本次目标版本 | **算成功但版本不符**——这是最容易被误读的一类：页面显示"成功"，但 VM 实际不在目标版本上 |
| `needApplyVMs` | 基镜像**未生效**（有 `newBaseImageID`），且待生效版本 == 本次目标版本 | 真正需要执行换盘的 VM |
| `failedVMsList` | 未生效版本 **!=** 目标版本（`VMApplyingTplVerIsAnotherVerError`）或取盘失败 | **明确失败**，报"正在应用其它版本" |

于是：

- **"部分成功"多数是 `successVMIDs` + `successNotTplVerVMIDs` 的正常归类**，不是故障。
- **`successNotTplVerVMIDs` 是真正的坑**：结果页说成功，实际版本没对上。判定依据是基镜像 id 反查的版本 ≠ 目标版本——常见于**同一基镜像被多个模板版本引用**、或**上一轮任务遗留的中间态**。源码注释明确说这类要"依赖定时任务进行修正"。
- **`failedVMsList` 里的"另一版本"错误**说明有**并发/残留任务**在操作同一批 VM，必须等前一个任务收敛。

**另外：`isKeepPowerState` 与 `applyTime` 决定"什么时候动手"**，两者组合会让"任务已创建"与"VM 已变化"之间出现很长的时间窗，是最容易误判"卡住"的地方。

**失败断点（按顺序）**：

1. **无 VTP 在线**（入口 A）→ 立即 `ERROR_VTP_CONN_TIMEOUT`，控制台报错，任务没建。
2. **集群 DN/LB 节点** → `return 0` 静默成功，**页面上看起来"成功了但没变化"**。查当前是否连在主备的备节点上。
3. **gRPC 网关不可达** → `EditVMTplVerReq failed`，控制台日志 `daemonLog(LOG_ERR, ...)`，任务未建。
4. **基镜像 → 版本反查错位** → 全部落 `successNotTplVerVMIDs`，任务"成功但零台真的换到目标版本"，且**结果页不报错**。这是本业务最难发现的一类，判据只能看任务明细里的"版本不符"计数。源码注释称此情形"依赖定时任务修正"，即**不会自愈到本次目标版本**。
5. **`isKeepPowerState=false`** → 运行中的 VM 会被强制关机，**用户正在用的桌面直接断**。这是"更新模板导致大面积掉线"的直接原因。
6. **`isApplyImmediately=false` + `applyTime`** → 任务挂起到计划时间；期间 VM 状态不动，容易被误判"卡住"。
7. **逐台执行中断**（VTP 中途不可达 / 存储异常）→ **留下部分更新的 VM**，任务长期停在执行中；此时重复提交可能造成同一 VM 被重复换盘。
8. **状态机残留** → 任务记录未清理，后续同 VM 的模板更新被前置检查挡住。

**排查提示**：先确认入口是 (A) 还是 (B)——看有没有 `taskID`。再确认是否在集群备节点。最后看检查器的"跳过"清单，**大部分"没更新"其实是判定为跳过**。

```bash
# 有 taskID（入口 A）：查任务与模板服务
grep -i "CreateTplVersion" /sf/log/*/webui/*.log
# 无 taskID（入口 B）：直接查 vmmgrd
grep -i "update tpl version\|UpdateVMTplVersion" /sf/log/vmmgrd/*.log
# 集群节点角色：备节点上所有写操作都会被静默丢弃
grep -i "COMFUN_IS_DN\|COMFUN_IS_LB" /sf/log/*/webui/*.log
```

---

## 附录 A：端 × 业务支持矩阵

> ✅ 支持｜➖ 不支持｜⚠️ 支持但有差异/证据不足｜★ 同类最佳｜— 不适用（非终端侧业务）
>
> **端列含义**：`windows` / `mac` / `linux` = PC 客户端；`android4`/`android8`/`debian` = 瘦终端（整机镜像）；`aphone` = **Android 手机端 VDI 客户端**，`iphone` = **iOS 手机端 VDI 客户端**。三种形态的差异不在"是不是终端"，而在客户端能承载哪些通道（手机端无线缆类重定向；多线路选路仅 iphone 有，且是"选一个地址直连"，aphone 直连无选路——详见 `vdi-kbs-business-flows-iphone.md` §3.1 与 `-aphone.md` §3.0）。
>
> **本表是"终端 × 业务"支持矩阵，逐行与正文各节开头的 `> 支持端` 声明一一对应**；正文改了支持端，本表必须同步改（本次已按最新正文重排）。

| # | 业务 | 正文 | windows | mac | linux | android4 | android8 | debian | aphone | iphone |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 选路连接 | §1.1 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 2 | 用户名认证 | §1.2 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 3 | 证书认证 | §1.3 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ➖ | ➖ |
| 4 | tcmgr 长连接 | §1.4 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 5 | timequery 长连接 | §1.5 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 6 | 资源请求 | §2.1 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 7 | 资源配置请求 | §2.2 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 8 | sbc1 远程应用通道连接 | §3.2 | ✅ | ✅ | ✅ | ✅ | ✅ | ➖ | ✅ | ✅ |
| 9 | sbc1 远程应用通道重连 | §4.3 | ✅ | ✅ | ✅ | ✅ | ✅ | ➖ | ✅ | ✅ |
| 10 | sbc1 远程应用 input | §4.4 | ✅ | ✅ | ✅ | ✅ | ✅ | ➖ | ✅ | ✅ |
| 11 | sbc1 远程应用显示 | §4.4 | ✅ | ✅ | ✅ | ✅ | ✅ | ➖ | ✅ | ✅ |
| 12 | sbc1 远程应用水印 | §4.5 | ✅ | ✅ | ✅ | ✅ | ✅ | ➖ | ✅ | ✅ |
| 13 | sbc1 远程应用放音 | §4.6 | ✅ | ✅ | ✅ | ✅ | ✅ | ➖ | ✅ | ✅ |
| 14 | sbc1 远程应用录音 | §4.6 | ✅ | ✅ | ✅ | ✅ | ✅ | ➖ | ✅ | ✅ |
| 15 | 虚拟桌面通道连接 | §3.1 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 16 | 虚拟桌面 input | §4.1 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 17 | 虚拟桌面图像显示 | §4.1 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 18 | 虚拟桌面水印 | §4.2 | ✅³ | ✅³ | ✅³ | ✅³ | ✅³ | ✅³ | ✅⁴ | ✅⁴ |
| 19 | 虚拟桌面放音 | §4.2 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 20 | 虚拟桌面录音 | §4.2 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 21 | 虚拟桌面剪贴板映射 | §5.1 | ✅ | ✅ | ✅ | ➖ | ➖ | ➖ | ➖ | ➖ |
| 22 | 虚拟桌面重连 | §3.3 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 23 | 虚拟桌面分辨率同步 | §4.2 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 24 | 3D 虚拟桌面 SGAX 显示 | §4.1 | ✅ | ✅ | ✅ | ✅ | ✅ | ➖ | ➖ | ➖ |
| 25 | 3D 虚拟桌面 SGAX2 显示 | §4.1 | ✅ | ➖ | ➖ | ➖ | ➖ | ✅ | ➖ | ➖ |
| 26 | 虚拟桌面虚拟打印 | §5.2 | ✅ | ➖ | ✅ | ➖ | ➖ | ➖ | ➖ | ➖ |
| 27 | 虚拟桌面视频重定向 | §5.3 | ➖ | ➖ | ➖ | ✅ | ✅ | ➖ | ➖ | ➖ |
| 28 | 虚拟桌面网页视频重定向 | §5.4 | ➖ | ➖ | ➖ | ➖ | ➖ | ✅ | ➖ | ➖ |
| 29 | 虚拟桌面极域广播 | §5.5 | ➖ | ➖ | ➖ | ✅ | ✅ | ✅ | ➖ | ➖ |
| 30 | 虚拟桌面课表切换 | §6.1 | ➖ | ➖ | ➖ | ✅ | ✅ | ✅ᵒ | ➖ | ➖ |
| 31 | 虚拟桌面 usb 映射 | §5.6 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ➖ | ➖ |
| 32 | 虚拟桌面高拍仪 | §5.7 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ➖ | ➖ |
| 33 | 虚拟桌面手写屏 | §5.8 | ➖ | ➖ | ➖ | ➖ | ➖ | ✅ | ➖ | ➖ |
| 34 | 虚拟桌面触摸屏 | §5.9 | ✅⁵ | ✅⁵ | ✅⁵ | ✅★ | ✅★ | ✅⁵ | ✅⁵ | ✅⁵ |
| 35 | 虚拟桌面磁盘映射 | §5.10 | ✅ | ➖ | ➖ | ➖ | ➖ | ➖ | ➖ | ➖ |
| 36 | sbc2 远程应用通道连接 | §3.4 | ✅ | ✅ | ✅ | ➖ | ➖ | ➖ | ➖ | ➖ |
| 37 | sbc2 远程应用 input | §4.4 | ✅ | ✅ | ✅ | ➖ | ➖ | ➖ | ➖ | ➖ |
| 38 | sbc2 远程应用显示 | §4.4 | ✅ | ✅ | ✅ | ➖ | ➖ | ➖ | ➖ | ➖ |
| 39 | sbc2 远程应用水印 | §4.5 | ✅ | ✅ | ✅ | ➖ | ➖ | ➖ | ➖ | ➖ |
| 40 | sbc2 远程应用放音 | §4.6 | ✅ | ✅ | ✅ | ➖ | ➖ | ➖ | ➖ | ➖ |
| 41 | sbc2 远程应用录音 | §4.6 | ✅ | ✅ | ✅ | ➖ | ➖ | ➖ | ➖ | ➖ |
| 42 | sbc2 远程应用会话管理 | §4.7 | ✅ | ✅ | ✅ | ➖ | ➖ | ➖ | ➖ | ➖ |
| 43 | sbc2 远程应用 upm | §6.2 | ✅ | ✅ | ✅ | ➖ | ➖ | ➖ | ➖ | ➖ |
| 44 | sbc2 远程应用通道重连 | §3.3 | ✅ | ✅ | ✅ | ➖ | ➖ | ➖ | ➖ | ➖ |
| 45 | 瘦终端双网切换 | §1.6 | ➖ | ➖ | ➖ | ✅ | ✅ | ✅ | ➖ | ➖ |
| 46 | 浏览器联动登录 | §1.7 | ✅ | ✅ | ✅ | ➖ | ➖ | ➖ | ➖ | ➖ |
| 47 | atrust 联动登录 | §1.7 | ✅ | ✅ | ✅ | ➖ | ➖ | ➖ | ➖ | ➖ |
| 48 | 客户机认证 | §1.8 | ➖ | ➖ | ➖ | ✅ | ✅ | ➖⁷ | ➖⁶ | ➖⁶ |
| 49 | 内嵌套登录 | §1.8 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 50 | 虚拟桌面 upm | §6.2 | — | — | — | — | — | — | — | — |
| 51 | 虚拟桌面单点登录 | §6.3 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 52 | vdi 客户端升级更新 | §6.4 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 53 | 虚拟机同步 ip | §6.5 | — | — | — | — | — | — | — | — |
| 54 | agent 升级 | §6.6 | — | — | — | — | — | — | — | — |
| 55 | 虚拟机关闭电源 | §6.7 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 56 | 虚拟机重启电源 | §6.7 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 57 | 虚拟机还原快照 | §6.7 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| 58 | vdi 客户端主题更新 | §6.8 | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ➖ | ➖ |
| 59 | VDC 控制台登录 | §7.1 | — | — | — | — | — | — | — | — |
| 60 | VDC 查询虚拟机状态 | §7.2 | — | — | — | — | — | — | — | — |
| 61 | VDC 通知终端开机 | §7.3 | — | — | — | — | — | — | — | — |
| 62 | VDC 虚拟机同步模板 | §7.4 | — | — | — | — | — | — | — | — |

> **矩阵使用说明**：
> ⓐ 本表按"**终端侧是否有实现**"判定，不代表功能等价——例如水印八端各有客户端实现（`WatermarkMgr` / `AdeskWaterMark` / `WaterMarkView` / `WaterMarkView.java` / `CWatermarkMgr`），实现方式不同。
> ⓑ 标 ⚠️ 的项证据/机制有差异，见正文对应小节。
> ⓒ sbc2 仅 PC 三端已二次确认（`vdi-kbs-process.md` §2.5.1：debian 全仓零命中 `sbc_taskbar`/`SbcTaskbar`），且 android4/android8 侧被 `ResourceManager.java:1188` 按 protocol 2.0 过滤。
> ⓓ 脚注 ¹（手写屏）：**无 displaylink 专门优化**，手写屏设备作为普通 USB 设备走 §5.6 USB 映射，需虚拟机内装厂商驱动。
> ⓔ 脚注 ²：**仅 Intel/amd64 平台的 Debian 瘦终端**支持 displaylink 方案（`displaylink-base` 的 `drivers-amd64` + `postinst:61` 内核白名单全为 `-amd64`）；RK/ARM 平台内核不在白名单，安装即 `exit 1`。
> ⓕ 脚注 ³：**PC 三端 + android4/android8 + debian 共六端均有客户端侧水印实现**，技术栈各异：windows `WatermarkMgr` + 服务端 `WinserverWaterMark`；linux `AdeskWaterMark`（cairo）；mac `WaterMarkView`（Cocoa）；android4/android8 `WaterMarkView.java`（Android View + `HandlerThread`）；debian `CWatermarkMgr`（spicec）+ `AdeskWaterMark`（Qt，由 `adesk-bar` 承载，日志走 **syslog/system.log**）。均已逐条核实。
> ⓖ 脚注 ⁴（aphone/iphone）：标 ✅ 依据是 §4.2 移动端会话内渲染层；其独立实现未逐端展开到源码（见附录 C #10）。
> ⓗ 脚注 ⁵：触摸屏有两方案——**方案 A** 终端本地触摸复用 inputs 通道（**android4/android8 标 ★，支持最好**）；**方案 B** 触摸 USB 设备映射进虚拟机（其它端常用），方案 B 下**终端导航栏无法用触摸操作，需另插鼠标**（设计使然，非故障）。详见 §5.9。
> ⓘ 脚注 ⁶（aphone/iphone）：aphone 有 `GuestAuth.java`（`/por/login_client.csp`，与 android4/android8 同构），iphone 侧为 `TWFAuth.h` 对应实现；两端 `dev_sn` 是否为硬件 SN 未逐项核实。
> ⓙ 脚注 ⁷（debian）：debian **无** `GuestAuth`/`login_client.csp`，走的是 twfid 认证（`/por/login_sid.csp`，`login.js:71`）。广义同属"免密自动登录"，但凭据是历史 cookie 而非硬件 SN，故标 ⚠️ 以区分。
> ⓜ **#30 debian 标注 ᵒ**：debian 收到 `TCMG_EDU_OPT_CHANGRC` 后**不走"注销→重登"**，而是 `setLogoutFlags(REDU_LOGOUT_FLAG_CHANGRC)` + `refreshRC(0,false,undefined,true)` 刷新资源并重连（`login.js:4916-4922`）；android4/android8 才是置 `GLOBAL_REDU_COURSE_SWITCH` 后真注销+自动登录（`AuthActivity:3992`）。能力上三者都支持课表切换，但**debian 的呈现与失败模式不同**（切课后可能停在资源页而不是出现登录界面），故单独标注。详见 §6.1。
> ⓛ **#58 linux 标注 ⁿ**：linux 的 `PcTheme`/`ThemeMd5`/`ThemePath` 常量在 `libecbase/include/ECTypes.h:89-94`，样板 `vdi_login_client.log:192` 有下发 XML，**但工作区源码树内未找到消费这两个常量的代码**（疑在预编译 EC SDK 库中）→ 判定"支持"依据为常量存在 + 日志实证，非源码直读，详见 §6.8 与附录 C。
> ⓚ **#50 / #51 / #53 / #54 的归属**：这四项的实现主体在 **客户机内**（Windows 客户机里的 `vdagent` / `upm` / `vdsso` / `VDAgentUpdate`），终端侧只负责触发、采集凭据或显示结果。因此它们不在任何终端分册里展开，而统一写入 **`vdi-kbs-business-flows-winAgent.md`**（§3.1–§3.4，另见其 §3.5 虚拟机启动流程：各进程拉起顺序与系统组件交互）。终端分册只描述"本端如何触发这条业务"。#50 UPM 在该册被拆成**开机登录时策略同步**与**关机前策略备份**两半，失败形态完全不同。#51 SSO 例外地跨两侧：凭据采集归终端分册，客户机内的自动登录归 `winAgent`。#53 的链路是 **VDC → HCI/VMP → qemu → 客户机 `vdagent` → guest OS**，终端不参与，故附录 A 全列标 `—`。

### A.1 本次（2026-10-20）按正文重排的差异行

| # | 业务 | 旧判定 | 新判定 | 依据正文 |
|---|---|---|---|---|
| 24-25 | SGAX / SGAX2 | 仅 windows 标 ✅ | **PC 三端 ✅**，android4/android8/debian/移动端 ➖ | §4.1.4「仅 PC 三端」 |
| 27 | 视频重定向 MMR | windows/mac/linux ✅ | **仅 android4/android8 ✅**，其它端 ➖ | §5.3 |
| 28 | 网页视频 H5MMR | windows/mac/linux ✅ | **仅 debian ✅**，其它端 ➖ | §5.4 |
| 29 | 极域广播 redu | 六端 ✅ | **仅 android4/android8/debian ✅**，windows/linux/mac ➖ | §5.5 |
| 30 | 课表切换 | windows/linux/android4/android8/debian ✅ | **仅 android4/android8/debian ✅** | §6.1 |
| 35 | 磁盘映射 | windows/mac/linux/android8/debian ✅ | **仅 windows ✅**，其它端 ➖ | §5.10 |
| 45 | 瘦终端双网切换 | windows ⚠️、移动端 ✅ | **windows/mac/linux/移动端全 ➖**，仅 android4/android8/debian ✅ | §1.6 |
| 53 | 虚拟机同步 IP | 六端 ✅ | **全列 `—`（非终端侧业务）** | §6.5 |
| 新增 | 串口 / 并口映射（§5.11） | 表内无此行 | 追加为 #58：**仅 windows ✅** | §5.11 |
| 新增 | sbc2 UPM（#43） | 旧表并入 36-44 | 仍并入 36-44，仅 PC 三端 | §6.2 |
| 新增 | sbc2 通道重连（#44） | 旧表未列出 | 并入 36-44，仅 PC 三端 | §3.3 |

> 追加行见下表（沿用同一列定义）。**编号用 `S` 前缀**以区别于 57 项清单的阿拉伯数字编号，避免与 #58 主题更新冲突。

| # | 业务 | 正文 | windows | mac | linux | android4 | android8 | debian | aphone | iphone |
|---|---|---|---|---|---|---|---|---|---|---|
| S1 | 串口 / 并口映射（非 57 项编号内，正文新增小节） | §5.11 | ✅ | ➖ | ➖ | ➖ | ➖ | ➖ | ➖ | ➖ |

---

## 附录 B：按"日志文件"反查业务

> 排障时通常只拿到日志，需要反推是哪个业务。下表按日志文件倒排。

| 日志文件 | 端/侧 | 关联业务编号 |
|---|---|---|
| `SangforUpdate.log` | windows | #52 |
| `CSAgent.log` | mac | #1, #46, #47, #52 |
| `vdi_update.log` | linux | #52 |
| `adesk-update.log` | debian | #52 |
| `vdi_client*.log` | linux | #1, #4, #5, #15, #22, #55-57 |
| `rvlsession_*.log` | windows/mac | #15-25, #34 |
| `SBCSession_*.log` | windows | #36-44 |
| `SBCTaskBar.log` | windows | #42 |
| `SRAPWorker.log` / `app_shell.log` | sbc1应用服务端 | #8-14 |
| `sdx_<user>.log` | sbc2应用服务端 | #36-44 |
| `sfvt_qemu_<vmid>.log` | qemu（HCI 宿主层） | #15-35 |
| `vdagent.log` / `rvlagent.log` / `rvlservice.log` | 虚拟机服务端 | #15-25, #51, #53 |
| `waterMark.log` | 虚拟机服务端 | #18 |
| `rvlclip.log` | 虚拟机服务端 | #21 |
| `upmanagement.log` | 虚拟机服务端 | #50, #43 |
| `vdi_camera_<vmid>.log` / `lib_usbcam.log` | 虚拟机服务端 / 终端 | #32 |
| `GPCapture.log` / `vddisplay.log` | 虚拟机服务端 | #24, #25 |
| `app_agent.log`（`xdesk/xagent`） | pc工作站服务端 | 工作站注册/心跳（不在 57 项内，见附录 C #16） |
| `system.log`（syslog）/ tag `adesk_update_uisetting` | debian | #45, #26, #29, **#58** |
| logcat tag `tcagent` / `CSClient` / `[custom]` | android4/android8 | #1, #45, #46, #47, **#58** |
| `sfcore.log` 的 `[ui]package path` / `[ui]update themed window` | windows | **#58** |
| `vdi_login_client.log` 的 `<PcTheme …>` | linux | **#58** |
| `CSAgent.log` 的 `theme md5 is agreed.` / `Download Theme.zip` / `rename failed` | mac | **#58** |
| `sess.c` 的 `[sess_recv_themeinfo_rep]` / `[check_theme_file]` | debian（`adesk-agent.log`） | **#58** |
| VDC `webui` log 的 `getVmManageSq3 getvmlist failed.` / `flock failed.` | VDC | **V2** |
| VDC `vdictrl.log` 的 `recv request. req_type:` / `Failed to create table vm_status` | VDC | **V2** |
| VDC `vmmgrd.log` 的 `recv update tpl version request` / `update tpl version task[..] created` | VDC | **V4** |
| VDC `webui` log 的 `grpc_gateway_request EditVMTplVerReq failed` / `CreateTplVersion success, task_id:` | VDC | **V4** |
| VDC Apache/PHP：`ADMIN_AUTH_FAILED`(-35)、`_inc/adminSessionHelper.php` | VDC | **V1** |
| VDC `edu_coursed.log` 的 `deal_plan_course, ct_id:` / `plan times had not changed.` | VDC | **#30** |
| 终端 `info_send TCMG_EDU_OPT %d finish` / `launchPowerManger` | android4/android8/debian | **#30** |

---

## 附录 C：本册待确认项

| # | 项 | 现状 |
|---|---|---|
| 1 | 证书认证 OCSP/CRL 吊销校验调用点 | 源码未定位，只知在 Apache SSL 层（`SSL_CERT_ERR_NUM`） |
| ~~2~~ | ~~mac/linux 水印是否有独立客户端实现~~ | **已解决**：linux `AdeskWaterMark`（`vdi_session/spice-0.12.5/client/watermark.cpp`，cairo）、mac `WaterMarkView`（`RVLSession/.../WaterMarkView.m`）均有独立实现 |
| ~~3~~ | ~~手写屏（#33）其它端实现~~ | **已解决**：仅 Intel/amd64 的 Debian 有 displaylink 优化（`displaylink-base`），其它端无优化、走 §5.6 USB 映射 |
| ~~4~~ | ~~同步 IP（#53）客户机侧实际生效路径~~ | **已解决（并纠正）**：`SfSysPrep` 是**内核驱动**，开机早期经 CPUID-Hypercall 从 hypervisor 元数据设 IP/计算机名（`vmipmgr.cpp:762 SetIpAddress`），**并非死代码**。链路：VDC → HCI/VMP → qemu → guest Agent |
| 5 | 平台侧 5500 端口监听者 | 未在 hci 源码定位监听代码，仅确认客户端 `NET_DETECT_PORT` |
| 6 | sbc1 虚拟通道名（cliprdr/rdpsnd/drdynvc） | `SRAPWorker` 源码未命中 `WTSVirtualChannelOpen` |
| ~~7~~ | ~~触摸屏（#34）多端细节~~ | **已解决**：方案 A（android4 `RdpView.java:591-764 onTouchEvent` 复用 inputs，android4/android8 支持最好）；方案 B 走 USB 映射，副作用是导航栏不可触摸操作 |
| ~~8~~ | ~~android4 样板 logcat 是否含 updater 记录~~ | **已解决**：android4 **有** updater 记录，但 logcat 存量小易被覆盖；**真正的安装日志在 `recovery/last_log`**（样板含 `Go to sangfor install packages`、`install /sdcard/ota/<ROM>.zip`） |
| ~~9~~ | ~~android4/android8/debian 虚拟桌面水印的客户端实现~~ | **已解决**：android4/android8 `WaterMarkView.java`（`EasyConnect/.../rdp/session/`）、debian `CWatermarkMgr`（spicec）+ `AdeskWaterMark`（Qt/adesk-bar）均已核实 |
| 10 | aphone/iphone 虚拟桌面水印的独立实现 | 仅在附录 A 标 ✅（会话内渲染层），未定位到独立源码文件 |
| 11 | aphone/iphone 的 guest-login 是否等价于瘦终端 SN 认证 | 确认两端都用 `/por/login_sid.csp` twfid 免密，但 `dev_sn` 是否为硬件 SN 未逐项核实 |
| 12 | linux 主题更新的消费侧实现（#58） | `ECTypes.h:89-94` 有 `PcTheme`/`ThemeMd5`/`ThemePath` 常量、样板 `vdi_login_client.log:192` 有下发 XML，**但 `vdi-linux-client/src` 全树未找到消费这两个常量的代码**（`grep EC_SVPNCONF_NAME_THEMEMD5` 仅命中定义处），疑在预编译 EC SDK 库中。linux "支持"目前是 `[KB]+日志` 等级 |
| 13 | windows 主题更新是否真需要重启（#58） | 源码已确认 **windows 不需要重启**：`UpdateThemedWindow()` → `WM_UPDATE_THEMED_WINDOW` → `OnUpdateThemedWindow`（`SangforCSClientDlg.cpp:713`）先 `UpdateClientTheme()`（`FreeBanner`/`FreeMainIcon` + 重取），再对 `g_themeWindows` 里每个已注册窗口发 `WM_SETICON`。即"重启客户端后生效"只适用于 **linux / android4 / android8 / debian**，windows/mac 分别靠回调与下次启动 |
| 14 | debian `check_theme_file()` 的二次 MD5 是否总失败（#58） | 实现为 `MD5(hex_decode(md5sum 输出))`，即对文本摘要再做一次二进制摘要；与 `TCCM_THEMEINFO` 应答 md5 是否同构未验证。若不同构，`check_theme_file` 恒 `-1` → 恒走 `rm -rf` 分支（主题永远装不上）。样板日志只有 recover 分支，未覆盖此路径 |
| 15 | android4/android8 主题包是否加密/签名（#58） | `CustomUIParser.extractCustomUI` 只做 `TcUtils.isValidZip` + 解压，未见签名校验；VDC 老版 `theme.zip` 有密码（mac `DECODE_THEME_KEY`/sdxc 记录"老版密码加密"），瘦终端侧的解密点未定位 |
| 16 | `pc工作站服务端` 在正文中尚无独立业务流 | §0.3 已把平台分为七类，但 #36–#44（sbc2）与"PC 工作站纳管"在终端侧共用 `SBCSession`/`xsessionmgr` 路径，正文未单列 PC 工作站服务端流程；判定依据仅来自 `xdesk/doc/kb-pre-report.md:75/81` 与 `vdi-kbs-process.md:281/321`（`[KB]`）。补齐需一条"工作站注册/心跳/会话建立"的独立链路 |