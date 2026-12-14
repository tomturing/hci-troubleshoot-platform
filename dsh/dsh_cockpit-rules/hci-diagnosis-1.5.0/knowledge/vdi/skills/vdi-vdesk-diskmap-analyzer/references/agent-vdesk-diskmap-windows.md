# §5.10 vdesk-diskmap — 虚拟机磁盘映射服务端（`SRAPDiskService` / `SRAPDiskNP` / `SRAPDiskDrv`）（`windows`）虚拟机侧知识

## 一、虚拟机侧在链路中的角色

**三层结构**：`SRAPDiskService`（通道服务，`MainWork::OnSessionConnect` 接收会话）→ `SRAPDiskNP`（网络提供者，注册到 `ProviderOrder`，值须含 `SRAPDiskSvr`）→ `SRAPDiskDrv`（minifilter 过滤驱动，`IOCTL_MRX_NETDISK_*` 控制码族，**18 项条件校验**）。**任一层缺失都表现为「映射不上」但现象不同**。

## 二、相关进程

| 进程 | 日志文件 |
| --- | --- |
| `SRAPDiskService` | SRAPDiskService 日志 |
| `SRAPDiskNP` | SRAPDiskService 日志 |
| `SRAPDiskDrv` | 系统日志 |

## 三、相关接口 / servlet

| 接口 | 含义 |
|---|---|
| `本地磁盘通道（disk / DiskChannel）` | 终端上送入口 |
| ``IOCTL_MRX_NETDISK_*`` | IO 回传控制码族（ADDCONN/GETCONN/DELCONN/START/STOP 等） |

## 四、平台侧配置（排查时要核对的项）

- `ProviderOrder` 必须含 `SRAPDiskSvr`（缺失会补注册，**需重启**）
- 驱动版本需匹配（18 项条件之一）
- minifilter 需未被杀软拦截

## 五、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| SRAPDiskService 日志 | ProviderOrder | 提供者注册校验 |
| 中文机侧日志 | IOCTL_MRX_NETDISK_ | IO 控制码 |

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

## 六、排障要点

- 确认 `SRAPDiskService` 进程与服务在跑。
- 查注册表 `ProviderOrder` 含 `SRAPDiskSvr`，补注册后重启。
- 查 `SRAPDiskDrv` minifilter 加载状态与杀软冲突。