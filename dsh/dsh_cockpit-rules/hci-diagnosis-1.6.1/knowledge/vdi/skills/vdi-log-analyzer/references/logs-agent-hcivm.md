# HCI虚拟机 日志知识库

> **平台源文档**：`references/agent-platform-hcivm.md`（VDI5.9.0+）
>
> **agent-hcivm 关键事实**：
> - 资源类型：HCI 虚拟机（HCI 平台上创建的 HCI/VDI 两种模式虚拟机；HCI 模式多为 windows server，装 vmtool 但不装 VDI Agent；VDI 模式装 VDI Agent + vmtool）
> - platform_key：`agent-hcivm`；仓库：`git@mq.code.sangfor.org:VT/aCloud/compute/p2v.git`（vmtool / p2v 迁移代码库）
> - 核心场景四类：**P2V 迁移**（物理机/VMware → HCI 虚拟机，冷/热/云/PE/纳管五种模式）、**vmtools 安装**（VirtIO/FastIO 驱动注入 + 系统调优）、**vmtools 卸载/还原**、**Guest 数据上报**（freportservice 上报 CPU/内存/磁盘/网卡/GPU）
> - linux 侧进程：`p2vsvr`（子命令 server/cli/agt/cliagt/bitmap/... 切换迁移角色）、`sfvdisk.ko`（qcow2→块设备内核驱动）
> - windows 侧进程：`sfp2vdriver`/`sfp2vloader`/`sfp2vservice`/`sfp2vuninst`/`sfvirtioinstall`(VirtioAutoInstall)/`sfvirtioservice`(sftoolservice)/`sfvirtionewdevicedetect`(CheckNewDevice)/`sfreportservice`/`sfMoniterProxyInstallSvr`/`sfProxyInsvmstoolsrv` 等
> - 关键端口：迁移 server 4000/TCP、DiscoverySvr 4001/UDP、agent 4002/TCP、cliagt 4003/TCP；QMP 控制 unix socket `/sangfor/vt/p2v/{server,agent,p2vcli}/qmp`
> - 迁移日志根：windows `%SystemRoot%\Temp\Sfp2v\`（按 `<YYYYMMDD>` 小时滚动，命名 `<pid>_<exe>_<YYYYMMDDHH>.log`）；linux `p2vsvr` 进程日志 + `dmesg`
> - 终端采集包日志根：`vmtools/`（SfReport/FastIO/Sfp2v）、`Environment/`（cpu/ipconfig/进程/系统信息）、`NVDIA/`、`Windows-Logs/`（.evtx 事件日志）

## 1. 日志目录结构

> 本节由「1.1 布局树（顶层分区）+ 1.2 目录规则表（行自包含，含完整相对路径）」组成。数据来源：agent-platform-hcivm.md §日志路径 + §模块列表「日志文件」列。

### 1.1 布局

采集包日志根（`.`）下分 4 个顶层分区：`vmtools/`（业务日志）、`Environment/`（系统信息快照）、`NVDIA/`（显卡驱动）、`Windows-Logs/`（Windows 事件日志）：

```
.                                              # HCI虚拟机采集包日志根
├── vmtools/                                   # vmtool 业务日志分区
│   ├── SfReport/Log/sfreportservice.exe.log   # Guest 数据上报服务日志
│   ├── FastIO/
│   │   ├── G2HProxy/G2HProxy.log              # vmtool 跟 host 机（hci）的通信日志
│   │   ├── mod/flags                          # 模块标志文件
│   │   └── VMToolsAgentAPI/app.log            # 编排任务、执行 host 机命令、同步 host 机时间、设置 IP、备份快照时静默冻结等的日志（+ app.log-<日期> 为对应日期的备份文件）
│   └── Sfp2v/Log/<YYYYMMDD>/<pid>_<exe>_<YYYYMMDDHH>.log  # p2v 迁移/安装/卸载各进程日志（如 5588_SangforModulesUpdateServer.exe_2026081917.log 为模块更新日志）
├── Environment/                               # 系统信息快照（采集脚本生成）
│   ├── CpuSpeed.txt / NumberOfCores.txt       # CPU 主频 / 核数
│   ├── ipconfig.txt                           # 网络配置
│   ├── ProcessList.txt / ProcessModuleList.txt# 进程列表 / 模块列表
│   ├── set.txt                                # 环境变量
│   └── sysinfo.txt                            # 系统类型/版本/CPU 硬件信息
├── NVDIA/
│   └── Log.NVDisplay.Container.exe.log        # NVIDIA 显卡鉴权日志
└── Windows-Logs/                              # Windows 事件日志（.evtx）
    ├── Application.evtx / System.evtx / Security.evtx
    └── Microsoft-Windows-*.evtx               # 各子系统 Operational/Admin 事件日志
```

linux 侧 p2v 迁移日志不在上述采集包内，位于迁移宿主机/客户端本地（见 §1.2）。

### 1.2 目录规则表

| 目录（完整相对路径） | 日志文件 | 用途 | 读取方式 | 注意 |
| --- | --- | --- | --- | --- |
| `./vmtools/SfReport/Log/` | sfreportservice.exe.log | Guest 数据上报服务日志（CPU/内存/磁盘/网卡/GPU） | 文本 | — |
| `./vmtools/FastIO/G2HProxy/` | G2HProxy.log | vmtool 与 host 机（hci）的通信日志 | 文本 | — |
| `./vmtools/FastIO/VMToolsAgentAPI/` | app.log（+ app.log-<日期>） | 编排任务、执行 host 机命令、同步 host 机时间、设置 IP、备份快照时静默冻结等操作的日志；`app.log-<日期>` 为对应日期备份 | 文本 | — |
| `./vmtools/Sfp2v/Log/<YYYYMMDD>/` | `<pid>_<exe>_<YYYYMMDDHH>.log` | HCI 迁移后虚拟机内 p2v 工具/模块更新/提权服务日志（VMToolsAgentAPI/SangforModulesUpdateServer 模块更新/SangforPrivilegeElevateService 等） | 文本 | 按日期目录 + pid_exe_小时 命名，按小时滚动 |
| `./Environment/` | CpuSpeed.txt、NumberOfCores.txt、ipconfig.txt、ProcessList.txt、ProcessModuleList.txt、set.txt、sysinfo.txt | 系统信息与进程快照 | 文本 | ProcessList 非故障时刻进程列表 |
| `./NVDIA/` | Log.NVDisplay.Container.exe.log | NVIDIA 显卡鉴权日志 | 文本 | — |
| `./Windows-Logs/` | *.evtx | Windows 事件日志（应用/系统/安全/各子系统） | evtx（二进制） | 用 `support_evtx_analyze` 解析 |
| `%SystemRoot%\Temp\Sfp2v\<YYYYMMDD>\` | `<pid>_<exe>_<YYYYMMDDHH>.log` | **windows p2v/vmtools 运行时日志根**：驱动安装、磁盘识别、提权服务、崩溃 dump | 文本 | CXLog 按小时滚动；dump 也落此目录 |
| `%SystemRoot%\Temp\Sfp2v\Log\<YYYYMMDD>\` | `<?_><?>_<YYYYMMDDHH>.log` | VSS/快照相关进程日志（VssRegister/vssSnapDll/vssSnapx64/DriveBoot/DriveXml/SangforQuiesceProvider） | 文本 | — |
| `C:\Windows\temp\sfp2v\log\<YYYYMMDD>\` | sfMoniterProxyInstallSvr.log、sfProxyInsvmstoolsvr.log | 代理安装服务日志 | 文本 | — |
| `C:\Windows\Temp\SfReport\Log\` | sfreportservice.log | Guest 上报服务日志（前缀 `[sfp2v]`） | 文本 | — |
| `%SystemDrive%\` | auto_p2v_win.log、auto_p2v_win.json | sfp2v_cef / DriveXml 自动化测试日志与结果 | 文本/JSON | 测试场景 |
| `<系统盘>:\windows\temp\winpe\log\YYYYMMDD\` | winpe.log | Windows PE 迁移内核日志（PE 模式迁移后保留） | 文本 | — |
| `C:\Windows\Temp\VMOptimizationToolsInstallResult` | （结果文件） | vmtools 安装结果（非日志文件） | 文本 | 安装成功/失败标志 |
| 迁移宿主机/客户端本地（linux） | `p2vsvr` 进程日志（子模式 p2vcli/p2vagt/p2vcliagt/p2vmsg2cli/p2vAgt2Cli） | p2v 迁移调度/状态机日志 | 文本 | `ReInitFileLog("p2vsvr")` 初始化，依赖 clog |
| 迁移宿主机本地（linux） | dmesg / 内核日志 | `sfvdisk.ko` 内核驱动映射 qcow2 块设备的 printk 输出 | 文本（dmesg） | — |

### 日志格式说明

- **windows p2v/vmtools 文件日志**：CXLog 格式，按 `<YYYYMMDDHH>` 小时滚动，文件名含 `<pid>_<exe>`，如 `6480_VMToolsAgentAPI.exe_2026081917.log`；部分模块前缀 `[sfp2v]` / `[SFUTIL]`
- **windows 事件日志**：`.evtx` 二进制，使用 DSH 受控工具 `support_evtx_analyze` 解析
- **linux p2vsvr**：clog 库文本格式
- **Windows 事件日志源**：ReportEvent（sfp2vservice/sfp2vuninstservice/sfvirtioservice 等）

## 2. 日志文件清单

| 日志文件 | 所属模块 | 格式 | 说明 |
|---|---|---|---|
| sfreportservice.exe.log / sfreportservice.log | sfreportservice（Guest 上报） | 文本 | Guest CPU/内存/磁盘/网卡/GPU 周期上报、控制命令执行、心跳、热插拔监测 |
| app.log（+ app.log-<日期>） | VMToolsAgentAPI | 文本 | 编排任务、执行 host 机命令、同步 host 机时间、设置 IP、备份快照静默冻结等；`app.log-<日期>` 为日期备份 |
| G2HProxy.log | FastIO G2HProxy | 文本 | vmtool 与 host 机（hci）的通信日志 |
| `<pid>_<exe>_<YYYYMMDDHH>.log`（Sfp2v/Log 与 Temp/Sfp2v） | sfp2v 工具/模块更新/提权/VSS/驱动安装 | 文本 | p2v 迁移与 vmtools 安装各进程运行日志，按 pid_exe_小时 命名 |
| sfMoniterProxyInstallSvr.log | sfMoniterProxyInstallSvr | 文本 | 代理触发 vmtools 安装服务日志 |
| sfProxyInsvmstoolsvr.log | sfProxyInsvmstoolsrv | 文本 | 代理注入安装服务日志 |
| winpe.log | winpe（PE 迁移内核） | 文本 | PE 模式迁移磁盘扫描/块迁移进度（ComMsgLog 回传） |
| auto_p2v_win.log / auto_p2v_win.json | sfp2v_cef / DriveXml | 文本/JSON | 自动化测试日志与结果 |
| *.evtx | Windows 各子系统 | 二进制 | Windows 应用/系统/安全事件日志 |
| CpuSpeed.txt / NumberOfCores.txt / ipconfig.txt / ProcessList.txt / ProcessModuleList.txt / set.txt / sysinfo.txt | Environment 采集脚本 | 文本 | 系统信息/进程快照 |
| Log.NVDisplay.Container.exe.log | NVIDIA 驱动 | 文本 | 显卡鉴权日志 |
| p2vsvr 进程日志（linux） | p2vsvr | 文本 | p2v 迁移调度状态机日志 |
| dmesg / kernel 内核日志（linux） | sfvdisk.ko | 文本 | qcow2→块设备驱动 printk |

## 3. 关键日志列表

### 3.1 按问题类别查找（首查路径速查）

| 问题类别 / 排查入口 | 首查日志文件 | 关键日志关键字 |
|---|---|---|
| P2V 冷/热/云迁移失败 | p2vsvr 进程日志（linux）+ `Temp\Sfp2v\<日期>\` 下迁移工具日志 | 见 §3.3.1 迁移链路 |
| PE 模式迁移失败 | `winpe\log\YYYYMMDD\winpe.log` + `Temp\Sfp2v\` | 磁盘扫描/块迁移错误 |
| vmware 纳管后 IP 丢失 | RestoreVMwareIp 日志（Temp\Sfp2v\，前缀 `[sfp2v]`） | netsh/ipconfig 恢复失败 |
| vmtools 安装失败 | `Temp\Sfp2v\<日期>\<pid>_*.exe_*.log` + `VMOptimizationToolsInstallResult` | `InstallDeviceDriver failed` 等 |
| VirtIO/FastIO 驱动注入失败 | sfvirtioinstall 日志（Temp\Sfp2v\） | `File(%s) is not exits` / 签名失败 |
| 迁移后网卡/IP 异常 | sfvirtioservice 日志（Temp\Sfp2v\） | `RestoreIPConfig` / `NeedToRestoreIPConfig` 分支 |
| 新设备扫描/驱动安装异常 | sfvirtionewdevicedetect 日志 | `Can not find fastio device, just exit!` / `InstallDeviceDriver failed` |
| vmtool 与 host（hci）通信异常 | `vmtools/FastIO/G2HProxy/G2HProxy.log` | Guest↔Host 通信失败 |
| 编排任务/执行 host 命令/同步 host 时间/设置 IP 异常 | `vmtools/FastIO/VMToolsAgentAPI/app.log` | 对应的编排/下发操作日志 |
| Guest 数据上报缺失 | sfreportservice.log | `get guest duid fail` / `PdhOpenQuery failed` |
| GPU 采集异常 | sfreportservice.log | `LoadLibraryW of nvapi.dll is fail` / `Load amd ati dll fail` |
| 快照/VSS 冻结失败 | SangforQuiesceProvider / vssSnapDll 日志 | `CreateVssBackupComponents failed` / `Vss freeze successed.` |
| 静态 IP 备份/还原 | sfp2vservice 日志 | `NetworkAdapterMng.Backup/Restore` |
| 系统级异常（蓝屏/驱动/服务） | `Windows-Logs\System.evtx` / `Application.evtx` / `Security.evtx` | evtx 解析后按事件级别过滤 |
| 显卡鉴权异常 | `NVDIA\Log.NVDisplay.Container.exe.log` | — |
| 磁盘识别/qcow2 映射异常 | p2vsvr + dmesg（linux） | `sfvdisk` printk |

### 3.2 关键日志标签/前缀（按字段过滤）

| 前缀/标签 | 说明 | 适用场景 |
|------|------|----------|
| `[sfp2v]` | p2v/vmtools 模块统一前缀 | Windows 侧 p2v 与工具日志 |
| `[SFUTIL]` | sfutil 内核/工具前缀（DbgPrint/KdPrint） | 句柄/版本查询驱动 |
| `[GetVGPUInfo]` | GPU 使用率采集 | sfreportservice |
| `Start send data pkg!` | Guest 数据上报 | sfreportservice |
| `Vss freeze successed.` | VSS 冻结成功 | SangforQuiesceProvider |

### 3.3 业务链路关键节点日志

> **资源范围**：本节整合 agent-hcivm 的 p2v 迁移五模式 + vmtools 安装/卸载 + 数据上报链路关键节点日志，源文档 `references/agent-platform-hcivm.md`。

#### 3.3.1 P2V 冷/热/云迁移（linux p2vsvr + sfvdisk.ko）

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 迁移调度 | 启动迁移 | `p2v_util.sh` 调 `p2vsvr cli` | — | HCI 控制台/VMP 触发 |
| 迁移调度 | 服务端监听 | server 模式监听 4000 / agent 4002 | — | 端口占用则失败 |
| 迁移调度 | 客户端探测 | DiscoverySvr UDP 4001 `VMPWRU/IMHERE` 版本校验 | — | 版本不一致需处理 |
| bitmap | 磁盘位图上报 | cliagt 上报机器信息 + 位图（bitmap 文件 + MD5） | MD5 不一致 | `Svr2CliMsgMachineInfoReq`/`ComMsgBitmapStart` |
| 迁移启动 | 迁移指令下发 | server → cliagt `Svr2CliMsgStartMigReq` | — | — |
| 迁移执行 | 冷迁移 | `DiskCopyer` 按 bitmap 读源盘 → nbd | — | nbd 由 sfvdisk.ko 映射 qcow2 |
| 迁移执行 | 热迁移 | MigrateAgtCli 增量写入 qcow2-nbd | — | 64K 对齐统计 |
| 迁移执行 | 云迁移 | `p2v_util.sh util cloudmigrate` | — | — |
| 进度 | 进度上报 | `AgtDiskInfo`(diskid/total/used/copied) / `UpdatePercent` | — | agent→server→client |
| 断点续传 | 断点保存 | `RecycleObj` 保存偏移（24h/最大 10 个） | — | 重连 `FindReycleObjByClientIP`，回退 50MB |
| 并发控制 | 并发排队 | `AddMigTask` | `Mig_MaxConnLimit` | 同 host 最大并发 2（MigrateSvrMaxConn） |
| 完成 | 迁移结束 | `MigMsgFinish` → server → client | — | `DelMigTask` 可恢复错误延迟 15min 删 |

#### 3.3.2 P2V PE 模式迁移（winpe + sfp2v 驱动）

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| PE 引导 | P2VPE 枚举磁盘 | `GetAllPresentDisks` | — | 拒绝动态盘 `CheckDynamicDisk` |
| PE 引导 | 驱动安装 | sfp2vloader `InstallDriver/StartDriver` | — | OpenSCManager 失败 |
| PE 迁移 | 磁盘扫描与块迁移 | winpe.exe ←protobuf→ HCI 后台 | — | 后台下发块级迁移指令 |
| PE 迁移 | 进度回传 | ComMsgLog 经 s_logcb → winpe.log | — | — |
| 完成 | 引导写回重启 | — | — | 迁移完成写回引导 |
| 首启 | E1000 驱动安装 | `TryInstallE1000Driver` | — | sfp2vservice |
| 首启 | IP 备份/恢复 | NetworkAdapterMng.Backup → 下次启动 Restore | — | 写注册表 Software\Sangfor\Backup |
| 首启 | 设备修复 | DeviceRepair / diskpart | — | — |

#### 3.3.3 Windows 纳管迁移（VMware → HCI）

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 备份 | 迁移前 IP 备份 | NetworkAdapterMng.Backup | — | sfp2vservice |
| 纳管 | 平台切换 | — | — | 网卡变更导致 IP 丢失 |
| 恢复 | IP 恢复 | RestoreVMwareIp（netsh/ipconfig） | 超时/多网卡轮询失败 | MFC 对话框 |

#### 3.3.4 Windows vmtools 安装（VMOptimizationTools / VirtIO / FastIO）

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 安装入口 | 主程序启动 | — | — | CreateMutex(FASTIO_MUTEX) 已存在 → 退出 |
| 安装入口 | 管理员/资源校验 | — | 弹框退出 | IsProcessRunAsAdmin 否 / CopyResourceFile 失败 |
| 安装入口 | OS 版本校验 | — | 提示退出 | GetTargetSystemVersion 不支持 |
| 驱动安装 | 证书安装 | CryptQueryObject | — | InstallBeforeReboot |
| 驱动安装 | VirtIO 驱动 | 安装 virtio-blk/scsi/ser/net/balloon/nec-usb3/qxl | 驱动签名/加载失败 | 64 位经 FastIOx64.exe |
| 服务注册 | 服务注册 | 注册 sftoolservice/vchannel | 失败回滚 | RegisterAutoDeviceCheck 反注册 |
| 结果 | 安装结果 | 删除 REPORT_FILE_PATH | 写 `VMOptimizationToolsInstallResult` | 非 0 为失败 |
| 首启 | sftoolservice 状态机 | SangforService() | — | NOT_INSTALL→INSTALL_NOT_FINISH→FINAL_TRY |
| 首启 | IP 还原 | RestoreIPConfigEntry → RestoreIPConfig | PreDeviceRepair 删设备重装 | — |
| 新设备 | 周期扫描 | `Scan for new network device for the %d time` | `Can not find fastio device, just exit!` | 30s 周期 |
| 新设备 | 驱动安装 | InstallDeviceDriver | `InstallDeviceDriver failed, CurDevNum=%d, PreDevNum=%d` | DoInstallVirtioNetOrSer |
| 设备通知 | 热插拔处理 | `DBT_DEVICEARRIVAL`/`DBT_DEVNODES_CHANGED` | `RegisterDeviceNotification failed` | OnDeviceChange |

#### 3.3.5 Windows vmtools 卸载/还原

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 卸载入口 | 卸载向导 | — | — | sfp2vuninst.exe |
| 通知 | 通知 Host | `FastIO Uninstall...` | `NotifyHost failed, code=%u` | 还原模式 `还原模式下无法卸载` |
| IP 备份 | IP 备份与标志 | `Register sftoolservice...` | `SetVirtioInstallFlag to '<flag>' failed!` | UNINSTALL_NOT_FINISH |
| 清理 | 模块/注册表/文件清理 | `Uninstall virtio success` | `Delete Register failed` / `DeleteModTempPath falied` | — |
| 驱动卸载 | 64 位驱动卸载 | `Uninstall driver in Arch64` | — | FastIOx64.exe |

#### 3.3.6 Guest 数据上报（sfreportservice）

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 启动 | 服务主循环 | — | `get guest duid fail` | _tWinMain→ServiceMain→Run |
| 数据上报 | 周期上报 | `Start send data pkg!` | `PdhOpenQuery failed` / `PdhAddCounter failed` | CPU/内存/磁盘/网卡/GPU |
| 网卡 | 网卡信息上报 | `send data req info success` | — | MSGID_SEND_NETINFO |
| GPU | GPU 采集 | `[GetVGPUInfo] gpu_cnt=%d, gpu_usage=%u...` | `LoadLibraryW of nvapi.dll is fail` / `Load amd ati dll fail` | NVIDIA NVAPI / AMD ADL |
| 控制命令 | 命令执行 | `WriteDataToFile success` / `check md5 success` / `create process success` | `Write data to file error: 0x%x` | ExcuteControlCmd |
| 环境检测 | 风险扫描 | `IsActivedPlatform is succ.IsActived:%d` | — | RegRuleCH/EN.dat |
| 心跳 | CPUID 心跳 | — | — | KVM_VM_HEART_CMD(0x4fff0001) |
| 热插拔 | 设备消息 | `recv device change message...event type:0x%X` | — | ReportHandleWinProcMessage |

#### 3.3.7 快照/VSS（SangforQuiesceProvider / vssSnapDll / VssRegister）

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 注册 | 提供程序注册 | `Succeed to register vss provider to the COM+ Service.` | `COM+ Event System service disable.` / `Volume Shadow Copy service stopped.` | — |
| 冻结 | 冻结请求 | `Vss freeze successed.` | 各服务检查失败分支 | DoVssFreezeRequest |
| 快照 | 快照集创建 | `Preparing for backup...` / `Taking snapshots...` | `CreateVssBackupComponents failed, code=0x%x` | vssSnapDll |
| 注册工具 | 命令行注册 | `Success to register quiesce provider on x64.` | `Failed to register quiesce provider on x64.` | VssRegister |
| 在线迁移 | 迁移前端 | `Migration success, Goodbye!` | `GetProcAddress of 'sfvss_CreateSnapshot' failed` | vssSnapx64 |
| 引导探测 | 引导信息 | `No more Boot Entry to be parsed.` | `GetSystemBootInfo() failed.` / `Failed to get System Bootable Volume.` | DriveBoot |

#### 3.3.8 问题→日志快速定位表

| 问题现象 | 优先查看链路 | 关键日志文件 |
|------|------|------|
| 迁移任务卡住/失败 | §3.3.1 / §3.3.2 | p2vsvr 日志 + `Temp\Sfp2v\<日期>\` |
| 迁移后网卡不通/IP 丢失 | §3.3.2 / §3.3.3 | sfvirtioservice / RestoreVMwareIp 日志 |
| vmtools 装不上/装完异常 | §3.3.4 | sfvirtioinstall 日志 + VMOptimizationToolsInstallResult |
| 驱动未签名/加载失败 | §3.3.4 | `Temp\Sfp2v\` 下 FastIO/VirtIO 安装日志 |
| 卸载后还原异常 | §3.3.5 | sfp2vuninst / sfvirtiouninst 日志 |
| 虚拟机资源数据不上报 | §3.3.6 | sfreportservice.log |
| GPU 数据缺失 | §3.3.6 | sfreportservice.log（NVAPI/ADL 分支） |
| 快照/备份失败 | §3.3.7 | SangforQuiesceProvider / vssSnapDll 日志 |
| 系统蓝屏/服务异常 | 通用 | `Windows-Logs\System.evtx` / `Application.evtx` |

## 4. 错误日志白名单

| 错误关键字/错误码 | 出现日志 | 原因说明 | 是否可忽略 |
|---|---|---|---|
| `another instance was already running`（安装互斥） | Temp\Sfp2v\ | CreateMutex FASTIO_MUTEX 已存在，防重复安装 | 是 |
| `it has a instance running.` | sfProxyInsvmstoolsvr 日志 | 代理安装单实例互斥 | 是 |
| `Proxy service running is not HCI.` | sfMoniterProxyInstallSvr 日志 | 非 HCI 环境正常提示，不触发安装 | 是 |
| `EnableModulesUpdate` 相关查询失败（无更新包） | Temp\Sfp2v\ | 无新模块更新包属正常 | 是 |
| `processConnectResponse: Listener do not support negotiate` | srtcore 日志（`srtcore/core.cpp`） | 对端协商能力缺失，走兼容路径 | 是 |
| `setDF: IPv6 not support` | srtcore 日志（`srtcore/channel.cpp`） | IPv4 下的正常提示 | 是 |
| `checkPMTUDiscMsg: not enable pmtu_disc` | srtcore 日志（`srtcore/core.cpp`） | PMTU 探测未开启，按默认 MTU 传输 | 是 |

## 5. 分析工具与最佳实践

- **windows p2v/vmtools 日志目录定位**：优先看 `%SystemRoot%\Temp\Sfp2v\<YYYYMMDD>\`，按 `<pid>_<exe>_<小时>.log` 匹配故障时刻与进程
- **PE 迁移**：迁移后保留 `<系统盘>:\windows\temp\winpe\log\YYYYMMDD\winpe.log`，PE 阶段无 windows 常规日志
- **evtx 事件日志**：按 `win-logs-analyzer` SKILL 使用 `support_evtx_analyze` 解析 `Windows-Logs\*.evtx`（解析器与依赖由 DSH 运行时离线提供）
- **linux p2v**：`p2vsvr` 进程日志按子模式区分（p2vcli/p2vagt/p2vcliagt），配合 `dmesg` 看 `sfvdisk` 内核驱动映射
- **extern 脚本**：迁移实际执行依赖 `/sf/bin/p2v_util.sh`，钩子脚本 `/sf/etc/hook.d/migrate/{start.d,stop.d}`；进度/错误码国际化映射表 `p2v_i18n.xml`（安装到 `/sf/etc/`）
