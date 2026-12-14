# SRAP 磁盘映射 — 速查卡（错误码 / 日志关键字 / 决策树 / 红线规则 / 场景实证）

> 本文件由 `diskmap-srap-analyzer`（已合并删除）的内置知识库沉淀而来，作为
> `vdi-vdesk-diskmap-analyzer` 的**集中速查补充**：候选根因与锚点的逐条拆解见
> `vdesk-diskmap-cause-catalog.md`（与 `dsh/offline-tools/vdi/skills/vdi-vdesk-diskmap-analyzer/scripts/analyze.py` 一一对应），本文件只保留
> 便于快速定位的**汇总表**与**红线规则**，两者互补不重复。
>
> 分析时先按现象定层（终端策略层 / 通道层 / 服务端三层 / IO 回传），再查对应速查表。

## 一、组件与关键配置速查

| 组件 | 文件名 | 加载方 | 功能 |
|------|--------|--------|------|
| 内核驱动 | `SRAPDiskDrv.sys` | 系统服务 | 注册 RDBSS 网络重定向器，处理 `IOCTL_MRX_NETDISK_*`，HGCM 远程调用 |
| 服务 DLL | `SRAPDiskService.dll` | DVCHost（SYSTEM） | 管理动态通道 `sfssl_disk`，接收映射指令，`net use` 增删，打开驱动设备 |
| 网络提供者 DLL | `SRAPDiskNP.dll` | 第三方进程（explorer 等） | 实现 NP 接口，把 `net use` 转为 `IOCTL_MRX_NETDISK_ADDCONN` |
| 客户端 DLL | `librvldiskd.dll` | 客户端 RVLSession | 客户端侧处理映射策略，与虚拟机动态通道通信 |
| 调试工具 | `SrapDiskLogLevel.exe` | 手动运行 | 驱动日志级别实时调整（0-4 级） |

**关键注册表**（任一缺失都会导致 NP 层找不到网络提供者）：

- `HKLM\SYSTEM\CurrentControlSet\Control\NetworkProvider\Order` → `ProviderOrder` 必须含 `SRAPDiskSvr`
- `HKLM\SYSTEM\CurrentControlSet\Control\NetworkProvider\HwOrder` → `ProviderOrder` 也必须含 `SRAPDiskSvr`

**关键设备路径**：`\Device\RVLNetDiskMiniRdr`、`\DosDevices\Global\RVLNetDiskMiniRdrDN`、`\\.\RVLNetDiskMiniRdrDN`、`\Device\RVLNetDiskRDRSub`。

**日志路径（先确认版本再找日志）**：

| 版本 | 客户端 rvlsession | 虚拟机服务层 dvchost |
|------|------------------|---------------------|
| VDI 5.5.6 之前 | `c:\sflogs\client\%username%\rvlsession.log` | `%vdi%\Logs\<用户名>.log` |
| VDI 5.5.6 及之后 | `%appdata%\rvlsession\rvllog.log` | `C:\sflogs\agent\SYSTEM\dvchost.log` |

## 二、错误码速查表

| 错误码 | 名称 | 含义 | 可能原因 |
|--------|------|------|---------|
| 0xC00000CC | STATUS_BAD_NETWORK_PATH | 网络路径不存在 | RDBSS 未正确注册，ProviderOrder 缺失或驱动启动顺序问题 |
| 0xC000000D | STATUS_INVALID_PARAMETER | 参数无效 | lpRequestOut 为 NULL（驱动超时后） |
| 0xC0000034 | STATUS_OBJECT_NAME_NOT_FOUND | 对象名未找到 | 设备对象不存在 |
| 64 (0x40) | ERROR_NETNAME_DELETED | 网络名已删除 | 连接中断 / 驱动超时 / PostMessage 1816 级联 |
| 5 (0x05) | ERROR_ACCESS_DENIED | 访问被拒绝 | 权限不足 / 设备 DACL 未设置 / 安全软件拦截 |
| 23 (0x17) | CRC error | 数据错误 | 动态通道数据校验失败 / 通道已断开 |
| 1816 (0x718) | ERROR_NOT_ENOUGH_QUOTA | 配额不足 | PostMessage 消息队列满 / 主线程阻塞 |

> **错误码 64 是最终表现，必须追溯根因分支**（见下方决策树）：
> ① 伴随 1816 → PostMessage 配额不足级联；② 伴随 dispatch timeout → HGCM 超时；
> ③ 伴随 `ZwCreateFile failed 0xC00000CC` → ProviderOrder 缺失；④ 三者皆无 → 走兜底排查。

## 三、日志关键字速查表

### 3.1 服务层 / 驱动层（dvchost.log + DebugView）

| 级别 | 日志内容 | 含义 |
|------|---------|------|
| Err | `start dynamic channel failed on start net disk.` | 动态通道连接失败 |
| Err | `open disk driver(%s) failed, errcode = %u` | 驱动未加载 |
| Err | `start srap virtual disk driver failed.` | IOCTL_MRX_NETDISK_START 失败 |
| Err | `AddSingleFolderMap failed, err=%u` | net use 失败 |
| Err | `add disk connect failed, errcode = %u` | 添加连接失败 |
| Err | `post message to main worker failed, errcode = 1816` | **PostMessage 队列配额不足（核心断点）** |
| Err | `write disk dynamic channel failed, errcode = 23` | 通道写入失败（CRC/断开） |
| Err | `read disk dynamic channel failed, errcode = 64` | 通道读取失败（对端关闭） |
| Err | `vbsfOpenConnectionHandle: ZwCreateFile failed status 0x%08X` | 打开连接设备失败（核心错误点） |
| Err | `do remote call failed, return status = %d` | HGCM 远程调用失败 |
| Err | `request(%u) dispatch timeout` | 请求等待响应超时（60 秒） |
| Err | `handle request: device not open or not start net disk` | 驱动未启动 |
| Info | `start disk map.` | 开始磁盘映射（流程启动） |
| Info | `handle shark disk channel sucess.` | 动态通道握手成功 |
| Info | `add folder 某盘符成功` | **映射成功标记** |
| Warn | `MRxStart: Already started` | 重复启动警告，**无害** |
| Trace | `[IoReadDispatch] pending read irp` | DiskProxy 未在读取（**故障结果，非根因**） |

### 3.2 客户端（rvlsession.log）

| 关键字段 | 含义 |
|---------|------|
| `diskmapconf 2` | 不开启磁盘映射（策略禁用） |
| `diskmapconf 1` | 启用，只读权限 |
| `diskmapconf 3` | 启用，读写权限 |
| `lib_disk` | 客户端磁盘映射模块日志标记 |
| `add folder(xxx 上的 xx) map to guest` | 客户端映射请求（客户端正常） |
| `recv invalid dvc command` | 收到无效 DVC 命令（通常为驱动超时后的错误响应，**非根因**） |

## 四、故障决策树（精简版）

```
映射不显示 → diskmapconf=2 → 策略未开启（预期行为）
映射不显示 → 无 start disk map → SRAPDiskService 未启动
映射不显示 → 无 handle shark disk channel sucess → 动态通道失败
映射不显示 → open disk driver failed → SRAPDiskDrv 未加载
映射失败 64 + errcode 1816 → PostMessage 配额不足 → 主线程阻塞
映射失败 64 + dispatch timeout → 驱动超时 → 通道断开/DiskProxy 停止
映射失败 64 + ZwCreateFile 0xC00000CC → ProviderOrder 缺失
映射失败 5 → 安全软件/DACL/权限
映射失败 23 → 动态通道数据损坏
拷贝慢 → VDC 限速 / 网络质量
部分文件复制失败 → 存档属性缺陷（591R1 前）
映射盘消失 → 通道断开 / 会话重连
```

## 五、红线规则（防误判，分析时强制遵守）

1. **严禁捏造日志条目**：每条结论必须附精确时间戳和关键字段。
2. **严禁跳过阶段**：按「VDC 策略 → 客户端接收 → rvlsession 解析 diskmapconf → 服务层启动动态通道 → 驱动加载 → NP 层连接 → HGCM 远程调用 → 盘符出现」顺序逐段检查。
3. **日志必须区分**：`rvlsession.log`（客户端）与 `dvchost.log`（虚拟机服务/驱动层）职责不同，禁止单侧日志判定跨组件根因。
4. **错误码必须解析**：64/5/23/1816/0xC00000CC/0xC000000D/0xC0000034 均须给出含义、因果链、排查方向。
5. **深信服组件正常日志不是异常**：`SRAPDisk`/`RVLNetDisk`/`MRxNetDisk` 等 INFO/TRACE 日志非异常；仅当「级别为 ERROR + 伴随用户症状 + 同段非深信服日志也异常」三者同时满足才列为根因嫌疑。
6. **禁止环境线索回填为证据**：`Sangfor` 目录名/注册表键名/服务名只能作排查方向，不能直接作根因依据。
7. **已知无害行为**：`MRxStart: Already started`、`[IoReadDispatch] pending read irp`、`recv invalid dvc command`、注销时 `FilterDetach Failed` 均非根因。
8. **禁止跨版本知识混用**：VDI 5.5.6 前后日志路径/策略值/架构有差异，以日志路径为第一证据确认版本；无法确认时用版本无关知识并标注。
9. **禁止跨 Skill 场景混淆**：发现 `DiskMap`（云盘）/`vdsso`/`Upm` 等其它组件线索，只提示调用对应 SKILL，不在本业务下结论。
10. **禁止关联当因果**：事件 A 在 B 之前 ≠ A 导致 B，须基于调用链/状态机还原因果链。
11. **证据不足不硬下结论**：区分「已确认（≥2 层日志交叉验证）/待验证（有线索不完整）/无法确认（无有效证据）」三档。

## 六、典型场景实证

### 场景 B：PostMessage 配额不足级联（错误码 1816 → 64）⚠️ 最典型

- 因果链：`ADD_FOLDER_MAP` 消息到达 → 主工作线程阻塞在 `WNetAddConnection2A` → `PostMessage` 返回 1816 → `ReportBugs`/`OnStopNetDisk` → DiskProxy 停止读取 → 驱动 `IoReadDispatch` 无消费者 → 60 秒超时 → `net use` 返回错误码 64。
- 根因：竞态条件（消息到达时机与初始化流程冲突导致消息队列满）。

### 场景 C：ZwCreateFile 失败 0xC00000CC

- 根因：RDBSS 设备对象存在但未关联到网络路径，多因 ProviderOrder/HwOrder 注册表缺失 `SRAPDiskSvr`。

### 场景 F：文件夹存档属性导致复制失败（已知缺陷）

- 根因：已知缺陷，591R1（含）已修复；临时方案为取消文件夹存档属性。

## 七、验证修复 Checklist

- [ ] `diskmapconf` 值是否为 1 或 3
- [ ] ProviderOrder 和 HwOrder 是否含 `SRAPDiskSvr`
- [ ] `sc query SRAPDiskDrv` 是否 Running
- [ ] `\Device\RVLNetDiskMiniRdr` 设备对象是否存在
- [ ] 动态通道是否 `handle shark disk channel sucess`
- [ ] `IOCTL_MRX_NETDISK_START` 是否 `MRX_NETDISK_STARTED`
- [ ] 是否出现 1816 / ZwCreateFile failed / dispatch timeout / do remote call failed
- [ ] 是否有安全软件拦截 NP 组件加载
- [ ] 是否涉及已知缺陷（存档属性、591R1）
- [ ] VDC 是否配置磁盘映射速度限速

> 所有验证动作请在**虚拟机重新登录**后进行（策略在登录时下发）；驱动层修复（ProviderOrder/SRAPDiskDrv）可能需**重启虚拟机**。
