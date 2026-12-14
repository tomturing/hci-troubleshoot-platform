# §5.10 vdesk-diskmap — Windows 客户端（`windows`）端知识

## 一、本端实现流程

**终端侧**：`SangforCSClient` 按策略选择可映射的本地盘 → **`RVLSession` 建立 disk 通道（`DiskChannel`）**（`wins/x86/vRemoteApp/vDesktopServ/ShareFolders/`）→ qemu spice-server 转发。**虚拟机侧三层**：**`SRAPDiskService`**（通道服务，`MainWork::OnSessionConnect` 接收）→ **`SRAPDiskNP`**（网络提供者，注册到 `ProviderOrder`，值需含 **`SRAPDiskSvr`**）→ **`SRAPDiskDrv`**（minifilter 文件系统过滤驱动，接管 IO 后经 **`IOCTL_MRX_NETDISK_*` 控制码族**回传终端；控制码定义在 `DiskDrvComm.h`：`IOCTL_MRX_NETDISK_ADDCONN` / `GETCONN` / `DELCONN` / `START` / `STOP` / `GETBLOCKINFO` 等。**`MRX_NETDISK_PERM_READONLY` / `MRX_NETDISK_PERM_RW` 是权限枚举（`MRX_NETDISK_PERMISSON`），不是控制码**）。**三层现象映射**：**Service 没起 → 完全无盘**；**NP 未注册 → 有盘但打不开**；**Drv 未加载 → 打开后 IO 报错**。**`ProviderOrder` 关键判定**：`SRAPDiskService` 启动时会校验，**缺 `SRAPDiskSvr` 则主动补注册**，**但需重启生效**。**终端侧结果回调**是 `SfRemoteAppClient` 的 `OnSessionDiskMapResult`，关键字 **`SDX LocalDisk:`**、**`WaitLocalMapDiskFin`**（挂载等待）、**`event_disk_map_fin_`**（完成事件）。

```
windows::SangforCSClient 按策略选盘
  -> RVLSession disk 通道（DiskChannel）-> qemu::spice-server
  -> guest SRAPDiskService（OnSessionConnect）
  -> guest SRAPDiskNP（ProviderOrder 含 SRAPDiskSvr）
  -> guest SRAPDiskDrv（minifilter，IOCTL_MRX_NETDISK_* 控制码族）-> IO 回传终端
```

**本端调用链**：

```
windows::SangforCSClient 选盘 -> windows::RVLSession disk 通道 -> qemu::spice-server
   虚拟机服务端::SRAPDiskService -> 虚拟机服务端::SRAPDiskNP 注册提供者 -> 虚拟机服务端::SRAPDiskDrv 过滤 IO
```

**报文流向与关键步骤**：

- 本端实现要点：这是 windows 独有的能力。虚拟机侧由三层组成：`SRAPDiskNP`（网络提供者，注册到 `ProviderOrder`）→ `SRAPDiskDrv`（minifilter 文件系统过滤驱动）→ `SRAPDiskService`（通道服务），终端侧磁盘通过 `DiskChannel` 暴露给虚拟机（`wins/x86/vRemoteApp/vDesktopServ/ShareFolders/`）。
- windows::SangforCSClient 按策略选择可映射的本地盘
- windows::RVLSession 建立 disk 通道（DiskChannel）
- ▶ qemu::spice-server 转发
- ▶ 虚拟机服务端::SRAPDiskService 接收并暴露为网络盘
- ▶ 虚拟机服务端::SRAPDiskNP 注册网络提供者（ProviderOrder 含 SRAPDiskSvr）
- ▶ 虚拟机服务端::SRAPDiskDrv minifilter 接管文件 IO → 回传终端
- 关键判定：`SRAPDiskService` 启动时会校验 `ProviderOrder` 是否含 `SRAPDiskSvr`，缺了就主动补注册（`SRAPDiskService/MainWork.cpp`）。因此"网络位置里看不到映射盘"首先要看虚拟机的 `ProviderOrder` 注册表值。


## 二、相关进程（名称 / 日志文件 / 职责）

| 进程 | 日志文件 | 职责 |
| --- | --- | --- |
| `SangforCSClient（选盘）` | client 日志族 | 按策略选盘 |
| `RVLSession（DiskChannel）` | rvlsession_<id>.log | disk 通道 |
| `SRAPDiskService（guest）` | SRAPDiskService 日志 | **通道服务与 OnSessionConnect** |
| `SRAPDiskNP（guest，网络提供者）` | SRAPDiskService 日志（ProviderOrder） | **注册 ProviderOrder** |
| `SRAPDiskDrv（guest，minifilter）` | 系统日志 | **接管文件 IO** |

## 补充：关键实现点（文件 / 函数锚点）

以下取自本端源码，用于确认代码是否真的走到该分支；命中任一锚点即说明执行过对应逻辑。

- 关键判定：`SRAPDiskService` 启动时会校验 `ProviderOrder` 是否含 `SRAPDiskSvr`，缺了就主动补注册（`SRAPDiskService/MainWork.cpp`）。因此"网络位置里看不到映射盘"首先要看虚拟机的 `ProviderOrder` 注册表值。
## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| rvlsession_<id>.log | disk / DiskChannel | 磁盘通道 |
| SRAPDiskService 日志 | ProviderOrder | **网络提供者注册校验** |
| client 日志 | SDX LocalDisk: | 本地盘上送 |
| client 日志 | WaitLocalMapDiskFin | **挂载等待（超时即失败）** |
| client 日志 | event_disk_map_fin_ | 挂载完成事件 |

### 真实日志行与检索关键字

| 日志文件 | 关键字 | 含义 / 注意 |
|---|---|---|
| `rvlsession_<id>.log` | `disk` / `DiskChannel` | 磁盘通道 |
| 虚拟机 `SRAPDiskService` 日志 | `ProviderOrder` | 网络提供者注册校验 |

### 代码命中的关键日志

`依据` 列 **kw** 表示流程文档的检索关键字与源码字面量一致，可直接 grep；**dir** 表示取自该业务模块目录。

| 级别 | 日志内容（源码字面量） | 依据 |
| --- | --- | --- |
| I | `ProviderOrder = %s` | kw |

### 代码命中的异常日志

| 级别 | 日志内容（源码字面量） | 依据 |
| --- | --- | --- |
| E | `WriteProviderOrder: Unable to manipulate 64-bit catalog from` | kw |
| E | `InstallIfsLspProtocolChains: WriteProviderOrder failed: %d` | kw |
| E | `WriteProviderOrder: WSCWriteProviderOrder failed: %d` | kw |
| E | `DeviceIoControl IOCTL_DISK_GET_DRIVE_GEOMETRY fail` | kw |
| E | `RemoveProvider: WriteProviderOrder failed: %d` | kw |
| E | `Fail to open physical disk %d, err: %u` | kw |
| E | `Fail to Add reg key of disk geometry` | kw |
| E | `Failed to call GetSystemPhyDiskNum` | kw |
| E | `Fail to GetDiskGeometryConfig` | kw |
| E | `Fail to GetDiskSerialConfig` | kw |

## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| 网络位置完全没有映射盘 | **`SRAPDiskService` 没起**，或**终端策略未允许选盘** | 先确认终端是否选盘（策略）；再确认 guest `SRAPDiskService` 运行 |
| 能看到盘但打不开 | **`SRAPDiskNP` 未注册到 `ProviderOrder`** | 查注册表 `ProviderOrder` 是否含 `SRAPDiskSvr`；补注册后**重启** |
| 能进目录但读写报错 | **`SRAPDiskDrv` 未加载 / 被杀软拦截** | 查 minifilter 加载状态与杀软驱动冲突 |
| `WaitLocalMapDiskFin` 超时 | **挂载未完成**（18 项条件校验任一不过） | 查驱动版本、服务状态、会话连接是否满足 |
| `IOCTL_MRX_NETDISK_*` 失败 | IO 回传链路失败 | 查 `SRAPDiskDrv` 与杀软冲突 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026082400383 | 8.25 日 10 点半左右，使用 PC 一体化客户端登录 VDI 虚拟机，开启磁盘映射，在虚拟机内部访问磁盘映射的物理机 C 盘的用户目录时报"无权限访问"，非用户目录正常。 | 虚拟机内经磁盘映射访问物理机 C 盘用户目录 `C:\Users\<用户名>` 报"无权限访问"，根因是**物理机用户目录自带的单用户独占 NTFS ACL 未对经磁盘映射访问的虚拟机登录用户（Administrator/WHBHSW-0002）授权**。磁盘映射将物理机根盘整盘映射进 VM，VM 侧用户经映射进入该"另一用户"的独占 profile 目录时被物理机文件系统 ACL 拒绝，非用户目录因权限宽而正常。此为物理机本地文件系统 | （首选）在物理机为用户目录补充权限**：右键 `C:\Users\<用户名>` → 属性 → 安全 → 编辑，为当前虚拟机登录用户（Administrator / 域 Users 组）添加"读取/列出/遍历"权限（如需写入再加"修改"）；或启用被关闭的权限继承（排查 H3）。参考历史案例 C260110345 方案。；（更安全替代）改为映射泛权限共享目录**：不映射整盘，在物理机指定一个非个人 profile 的泛权限目录进行映射，避免 |
| Q2026062300854 | Windows 客户端访问 Windows 虚拟机，虚拟机开机时弹框提示"准备VHD磁盘失败" | UPM 用户个人配置盘 VHDX 文件 `D:\sfupmdisk\container\sangforupm.vhdx` 发生不可逆损坏，Windows VHD 驱动（virtdisk.sys）解析该文件元数据始终返回 `0xC03A0014 (ERROR_SYSTEM_VHD_FILE_CORRUPTED)`，导致虚拟机每次开机时 UPM 无法挂载个人配置盘并弹框"准备VHD磁盘失败"。损坏发生在 2026-08-31 15:07:2 | 立即恢复**：删除/重建 `D:\sfupmdisk\container\sangforupm.vhdx`（UPM 会在下次登录按 `sfupmdisk` 容器自动重建），或从最近 UPM 备份/快照恢复该 VHDX，恢复用户 Profile 漫游能力。；现场确认**：用 Windows 原生 `mount-vhd` / 磁盘管理挂载验证 `D:\sfupmdisk\container\sangforupm.vhdx` 是否同样报损坏， |
| Q2026090100433 | 9 点 22 分左右登录 windows 虚拟机后，提示"配置重定向正在同步数据"，进入系统后反馈桌面有 20 多个文件不见了；everything 搜索在 `D:\sfupmdisk\MountedPoint\gzqm11\sangforupm.vhdx\sangforupm\$DRIVE_C$\Users\gzqm11\Desktop`；正常桌面文件应在 `D:\users\gzqm11\De | 首次登录时，VHD 漫游全量同步（_CopyLocal2Vhd 1.67GB/39771 文件，09:16:25→09:19:49）与文件夹重定向执行（_DoFolderRedirect→FRCtrl::SetFolderRedirect→SHSetKnownFolderPath 到 D:\users\gzqm11）在同一登录窗口重叠；重定向目标个人盘用户目录在该窗口内未就绪/被占用，SHSetKnownFolderPath 以用户令牌 | 1：根因（数据找回，立即可用）；2：根因（治本-时序）；3：根因/假设4（排查项）；4：根因/假设3（增强，治本-权限一致性）；5：伴随问题（独立）；日志锚点：`0x80070005`、`0x8004202e`；可靠度 73% |
| Q2026090400949 | 同一个用户 sbc1.0 远程应用资源，配置了终端存储目录个人目录（共享云盘），接入不同远程应用服务器时，一个正常可访问共享云盘目录，一个异常不能访问共享云盘目录 | 异常 SBC 服务器 SfRemoteAppShell 依据 `ReadDiskMapRuleFromXml`（ShellUserPolicy.cpp）解析用户策略磁盘映射规则时，对 `SharePass` AES 解密失败（`decode pass failed, old=.`），得到空账号（`pwszUser = `）与空密码，以空凭据调用 `WNetAddConnection2W` 挂载 `\\10.98.8.210\{ie,ba | 1：根因（_DSK_ 账号/凭据缺失）P0；2：根因（VDC 下发侧）P0/P1；3：根因（登录身份/域环境）P1；4：根因（共享权限/目录）P2；5：根因（版本一致性）P2；日志锚点：`ShellUserPolicy.cpp`、`decode pass failed, old=.`、`pwszUser = `、`WNetAddConnection2W`；可靠度 80% |
| Q2026090700157 | 还原模式下桌面默认重定向，2026-09-07 重启后发现桌面内容丢失；个人盘存在 `user1` 目录，内含用户之前桌面和文档的数据。 | 分层表述。 - **直接原因**：VDShell `RedirecFolders`（`RedirectUserFolders.cpp`）判断桌面是否需重定向时仅比较 `wszNewFolderPath[0] != wszOldFolderPath[0]`（盘符首字符），新旧路径同为 `H:` → 恒为假 → 既不 `SHSetFolderPathW` 重新指向、也不 `CopyFolder` 迁移数据 → 桌面指向新空目录 `H:\Us | 1：直接原因（盘符比较缺陷）；2：根本原因（历史 Users1 数据滞留）；3：链路上游（还原/池模式与策略不匹配，源 Q2026072200381）；4：版本漂移（待核实）；5：全链路回归；日志锚点：`RedirectUserFolders.cpp`、`wszNewFolderPath[0] != wszOldFolderPath[0]`、` → 恒为假 → 既不 `、` 重新指向、也不 `；可靠度 55% |
| Q2026090901640 | windows 蓝屏需要支持分析（Windows 虚拟机蓝屏，本 Issue 无各平台日志，仅有 Windows 内存转储文件供 BSOD 分析） | Windows 虚拟桌面发生 **BugCheck 0x34（CRITICAL_OBJECT_TERMINATION）**——系统关键进程/线程被意外终止触发蓝屏，终止返回码 **0xC0000420（STATUS_IMAGE_CHECKSUM_MISMATCH，驱动/映像校验和校验失败）**。 - **根本原因（方向）**：虚拟机加载的某关键驱动映像校验和校验失败。dump 内存确凿检出 VDI 磁盘重定向驱动 **SRAPDiskD | 1：根因（首要：定界故障栈）；2：根因：SRAPDiskDrv 映像校验和失败/驱动冲突（若第 1 步确认栈落 SRAPDiskDrv，H2）；3：根因：驱动映像损坏（校验和不匹配常见来源）；4：根因：第三方安全驱动（H3，未被证伪）；5：根因：UPM 模块（H1，0x50 前提已证伪）；6：环境保障；日志锚点：`CRITICAL_OBJECT_TERMINATION`、`0xC0000420`、`STATUS_IMAGE_CHECKS |
| Q2026091100294 | 2 台虚拟机做磁盘共享，另一台虚拟机访问不了，虚拟机网络能通 | 访问方 VM 以 NTLM 网络登录（LogonType=3）携带自身本机账户凭据访问共享方 VM 的共享盘，SMB Session Setup 阶段被共享端拒绝，返回 STATUS_LOGON_FAILURE（0xC000006D）。 - **根本原因**：两台 VM 均为相互独立的工作组（WORKGROUP）非域机器，本地账户库（SAM）互不共享、SID/密码各自独立。访问方凭据在共享方本地账户库中无匹配账户（同名账户密码不一致/无 | 1：根因1/3；2：根因1；3：根因1/3；4：根因1/5；日志锚点：`STATUS_LOGON_FAILURE`、`0xC000006D`、`\\<共享方IP>\<共享名>`、`net use`；可靠度 95% |
| Q2026091601304 | VDC 上配置了 USB 存储磁盘映射策略，PC 客户端接入 PC 工作站，在工作站里面没有发现 PC 客户端插的 U 盘。 | 客户端会话内 `dwSpiceUSBStoreRight` 落入 2（二进制 `10`，仅置 SPICE_EC_ATTR_USBSTORE_MAP_WR 写位 `1<<1`、缺失 SPICE_EC_ATTR_USBSTORE_MAP_ENABLE 使能位 `1<<0`）。`SetMapFolderAccessRule`（wins/librvldisk/DiskManager.cpp）中 `IS_ENABLE_USBSTORE_DISKM | 1：根因-直接/根本（策略值异常）；2：根因-根本（解析/缓存一致性）；3：根因-触发（网络次因）；4：根因-体验（盘符漂移）；5：根因-直接（临时规避）；日志锚点：`dwSpiceUSBStoreRight`、`仅置 SPICE_EC_ATTR_USBSTORE_MAP_WR 写位 `、`、缺失 SPICE_EC_ATTR_USBSTORE_MAP_ENABLE 使能位 `、`DiskManager.cpp`；可靠度 80% |
| Q2026091700093 | Windows 11 虚拟机（CPZT0002）卡死、无响应、黑屏；报障时间约 2026-09-16 20:00 | 分层表述，禁止把"某 API 返回错误码 X"本身作为根因——必须回答"什么条件导致它返回 X"。本节已按 ReportEvaluator 补充验证清单第 5 条重写（闭合 Why4/Why5），三码穷举成因清单见 3.4.1。 - **直接原因**：2026-09-16 20:00 前后虚拟机 CPZT0002 卡死/黑屏/无响应（现场现象，**本包无直接证据，为外推**）。 - **根本原因（代码层已确认，非外推）**：该 VM 显 | 1：根因＝证据时间缺口（最高优先）；2：根本原因（代码缺陷 1+3：无软件降级 + 失败即杀进程）；3：根本原因（代码缺陷 1+2：假成功 + 无上限无退避）；4：根本原因（假设 2 的回退机制）；5：触发条件（双抓图并存竞争）；6：已排除项伴随观察；日志锚点：`CPZT0002`、`WM_CLOSE`、`restart_agent`、`kill_agent`；可靠度 40% |
| Q2026091800038 | Windows 虚拟机内报表服务 sfreportservice.exe 进程 CPU 高占用 | 分层表述，禁止把"某 API 返回错误码 X"本身作为根因——必须回答"什么条件导致它返回 X"。 > **重要声明**：本节结论为**机制级根因候选**（三 Analyzer 代码/数据层面同向证实），**非已证实根因**（故障时刻运行时证据未获取——windbg-mcp 不可达、无日志、dump 头布局非标准）。触发条件的验证需后续 Windows 端 WinDbg 线程栈 + 日志频率数据。 - **直接原因**：g_device | 1：现场止血（优先执行）；2：根本原因 1（设备通知过宽）；3：根本原因 3（WMI 无超时/无会话复用）；4：根本原因 2（dwInterval 逻辑缺陷）；5：直接原因（采样周期重叠）；6：触发条件（IPv6 风暴）；日志锚点：`getinfoandprotobuf.cpp`、`SERVICE_CONTROL_DEVICEEVENT`、`dt sfreportservice!g_device_change_times`、`DEVIC |

## 六、排障步骤（本端）

> **操作流程是跟着「具体问题」走的，不是跟着业务走的。** 同一业务下不同问题，步骤完全不同。
> 因此本章组织方式是：**先定位到具体问题（候选根因），再执行该问题专有的操作流程**——
> 每条候选根因都带自己的分步操作（命令 + 预期），不同候选不共用流程。
> 依据：`SKILL-conventions.md §0.2`；候选与其专有流程见本 SKILL 的 `*-cause-catalog.md`。

### 6.1 前置确认（先做，30 秒内能完成）

- 确认终端类型为 `windows`（Windows 客户端）；确认已满足本业务的适用前提（版本/授权/硬件能力，
  见 `SKILL.md`「不适用」与「限制」）。
- 若前提不满足（如功能未授权、机型不支持），**直接判定为不支持**，回 ``KB/routing/problem-skill-map.md`` 重新路由，
  不要在不适用的环境上继续排查。

### 6.2 定位问题 → 分派到对应候选的操作流程

**不要跳过定位直接动手**。按下面三步把现象收敛到一条候选根因，再执行该候选专有的操作流程：

1. **看现象特征**：把用户描述与本端「一、本端实现流程」的阶段对号（例如卡在连接？卡在解码？画面糊？）。
2. **取日志锚点**：用本端「三、关键日志」里的关键字在日志中检索，命中哪条规则就是哪条候选
   （也可直接跑 `dsh/offline-tools/vdi/skills/vdi-vdesk-diskmap-analyzer/scripts/analyze.py`，它按 `CAUSES` 的 `patterns` 给出 `verified=true` 的候选）。
3. **执行该候选的操作流程**：打开 `references/vdesk-diskmap-cause-catalog.md`，找到对应候选编号，按其中
   **「操作流程（本候选专有，按序执行）」** 表逐条执行——那里的命令、预期、失败分支是本问题专属的。

> **本端通用前置步骤**（任何候选都先做这几项，做完再进候选专有流程）：

1. **按现象定层**：无盘 / 有盘打不开 / 打开后 IO 报错。
2. 无盘 → 先查**终端策略是否选盘**，再查 guest `SRAPDiskService`。
3. 有盘打不开 → 查 guest 注册表 **`ProviderOrder` 是否含 `SRAPDiskSvr`**，补注册后**重启**。
4. IO 报错 → 查 `SRAPDiskDrv` 是否加载、**是否被杀软拦截**。
5. `WaitLocalMapDiskFin` 超时 → 按 18 项条件（驱动版本/服务/会话）逐项排除。
6. U 盘场景 → **优先配磁盘重定向策略**，不要只加 USB 白名单。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 本业务不直接涉及画质/帧率/协议/带宽调优；若现象与这些相关，见 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`rvlsession_<id>.log`、`SRAPDiskService 日志`、`client 日志`。 优先取故障时间点前后 10 分钟的完整日志。
- **抓包**（涉及网络/连接类问题时）：终端侧 `tcpdump -i any host <vdcIP> and port 443 -nn -w line_<时间>.pcap`（Windows 用 Wireshark，过滤 `ip.addr==<vdcIP> && tcp.port==443`）；服务端侧在 VDC/SBC 上抓对应网卡，抓 1~2 分钟覆盖问题复现即可。
- **提交**：把日志包与 pcap 一并附上，并注明故障时间点、终端 sn、涉及的资源 id。

### 6.5 结论与出口

1. **已定位到候选根因** → 执行该候选的**专有操作流程**（`*-cause-catalog.md` 对应编号的
   「操作流程」表），最后一步即修复动作；修完用同一命令复测，确认现象消失。
2. **现象像多条候选** → 按「先低风险后高风险」逐条做该候选的前两步（只读命令）验证，
   命中再执行其修复步骤，不要同时改多项。
3. **落不到任何候选** → 回 ``KB/routing/problem-skill-map.md`` 按现象重新路由；
   不要在本业务内凭直觉改配置，也不要拿别的候选的流程硬套。

## 七、本端专有坑

- **三层现象不同**，别用同一套排查。
- **`ProviderOrder` 补注册需重启**才生效。
- **终端可能没选盘**，虚拟机侧无异常不代表没问题。
- **minifilter 易被杀软拦截**。
- **U 盘优先走磁盘重定向**，不是 USB 白名单。
