# vdesk-diskmap（§5.10）候选根因目录

与 `scripts/analyze.py` 的 `CAUSES` **一一对应**：改动任一侧必须同步另一侧，并跑
`test/test_analyze.py`。正则对日志行做大小写不敏感匹配。

### 01 SRAPDiskService 没起（完全无盘）

- 阶段：阶段三：服务端三层
- 依赖日志：rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `SRAPDiskService.*(not exist|not found|start failed)`
- 处置：**完全无盘先看 `SRAPDiskService`**：进程/服务没起则整条磁盘映射链路不通。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 先定层：是不是「完全看不到盘」 | `确认现象：虚拟机「我的电脑」里一个映射盘都没有（不是打不开、不是 IO 报错）` | 完全无盘=命中本候选；有盘打不开=转 02；能进目录但读写报错=转 03 |
| 2 | 查服务与进程 | 虚拟机 `sc query SRAPDiskService`；`powershell Get-Process \| Where-Object {$_.ProcessName -match 'SRAPDisk'}` | 服务 STOPPED/不存在=根因 |
| 3 | 启动服务 | `sc start SRAPDiskService`（并确认启动类型为自动） | 服务 RUNNING |
| 4 | 注销重登复测 | `注销后重新登录虚拟桌面，看是否出现映射盘` | 出现映射盘=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 02 SRAPDiskNP 未注册（有盘但打不开）

- 阶段：阶段三：服务端三层
- 依赖日志：rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `ProviderOrder`
  - `SRAPDiskSvr`
- 处置：**有盘但打不开 = `SRAPDiskNP` 未注册**；`ProviderOrder` 必须含 **`SRAPDiskSvr`**，`SRAPDiskService` 启动会补注册，**但需重启生效**。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 定层：有盘但打不开 | `确认现象：能在「我的电脑」看到映射盘，双击打不开/提示找不到路径` | 有盘打不开=命中本候选（NP 层） |
| 2 | 查 ProviderOrder 是否含 SRAPDiskSvr | `reg query "HKLM\SYSTEM\CurrentControlSet\Control\NetworkProvider\Order" /v ProviderOrder` | 不含 `SRAPDiskSvr`=未注册（根因） |
| 3 | 补注册并重启服务 | 确认 `SRAPDiskService` 已启动（启动会补注册），然后 `sc stop/start` 或重启服务使注册生效 | ProviderOrder 含 SRAPDiskSvr |
| 4 | 重登复测 | `注销重登后双击映射盘` | 可正常打开=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 03 SRAPDiskDrv 未加载 / 被杀软拦截（IO 报错）

- 阶段：阶段三：服务端三层
- 依赖日志：rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `SRAPDiskDrv.*(load|start|open).*(fail|error)`
  - `sfvdi_minifilter`
- 处置：**能进目录但读写失败 = `SRAPDiskDrv` 层**；它是 **minifilter，极易被杀软拦截**，先排查杀软驱动冲突与加载状态。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 定层：能进目录但读写失败 | `确认现象：目录可枚举，读写文件时报错` | 能进但读写失败=命中本候选（Drv/minifilter 层） |
| 2 | 查 minifilter 加载状态 | `fltmc filters` 看 `SRAPDiskDrv` 是否在列表中且未 unload；`sc query SRAPDiskDrv` | 未加载/已 detach=驱动层问题；已加载则优先怀疑杀软过滤 |
| 3 | 排查杀软拦截 | 按 26 把 `SRAPDiskDrv.sys` 加白，或临时退出杀软复测读写 | 加白后读写正常=确认拦截 |
| 4 | 处置并重登复测 | `修复驱动加载或加白后注销重登` | 读写正常=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 04 WaitLocalMapDiskFin 超时（挂载未完成）

- 阶段：阶段二：通道建立
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `WaitLocalMapDiskFin.*(timeout|failed)`
  - `event_disk_map_fin`
- 处置：**`WaitLocalMapDiskFin` 超时 = 挂载未完成**（不是通道没建）；按 18 项条件校验（驱动版本 / 服务未起 / 会话未连）逐项排除。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 确认是「挂载未完成」不是「通道没建」 | 虚拟机 `grep -i "WaitLocalMapDiskFin" <agent 日志>` | 出现超时=挂载未完成（命中）；完全没有该行也无盘=转 01/05 |
| 2 | 按 18 项条件三类排除 | `①驱动版本是否匹配（转 17/19）②服务是否已起（转 01）③会话是否已连接（按 vdi-vdesk-connect-analyzer 确认会话正常）` | 三类中任一项异常=根因 |
| 3 | 按排除结论修复 | `修复对应项（升驱动 / 起服务 / 修会话）` | 18 项校验可通过 |
| 4 | 重登复测 | `注销重登看挂载是否完成` | 映射盘出现且可打开=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 05 终端策略未允许选盘（虚拟机侧正常但无盘）

- 阶段：阶段一：终端选盘
- 依赖日志：client_log, vdc_log
- 适用端：全部支持端
- 日志锚点：
  - `SDX LocalDisk:.*(none|empty)`
- 处置：**「看不到盘」也可能是终端没选盘**：`SangforCSClient` 按策略选盘，策略不允许的盘不进通道，此时虚拟机侧各层都正常。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 确认虚拟机侧各层都正常 | `确认 Service 在跑、ProviderOrder 正确、Drv 已加载，但依然无盘` | 各层正常仍无盘=疑似终端未选盘（命中本候选） |
| 2 | 查 VDC 磁盘映射策略 | `VDC 控制台 -> 策略组 -> 该策略组 -> 磁盘映射，确认是否启用、是否允许映射「本地磁盘/U盘」类` | 策略未启用或未允许该盘类型=根因 |
| 3 | 启用策略并确认下发 | `启用磁盘映射并勾选需要的盘类型，保存后确认策略下发` | 策略已允许选盘 |
| 4 | 注销重登复测 | `注销后重新登录，重新选择映射盘` | 虚拟机内出现该盘=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 06 18 项条件校验任一不过

- 阶段：阶段三：服务端三层
- 依赖日志：rcserver_log, client_log
- 适用端：全部支持端
- 日志锚点：
  - `check.*(fail|failed).*(driver|service|session)`
- 处置：`SRAPDiskDrv` 挂载前有 **18 项条件校验**（驱动版本不符 / 服务未起 / 会话未连等），**任一不过即不映射**。**具体清单分册未逐条列出**，需按驱动/服务/会话三类排除。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 按三类逐项排除 | ①驱动版本：`sc query SRAPDiskDrv` 与版本矩阵比对；②服务：`sc query SRAPDiskService`；③会话：确认本次会话已连上 | 找到不过的那一类（命中） |
| 2 | 记录不过的项 | `把不过的项、对应版本号、日志时间点记下作为证据` | 证据完整 |
| 3 | 修复不过的项 | `驱动版本不符→升级驱动；服务未起→启动；会话未连→先修连接` | 三类全部通过 |
| 4 | 重登复测 | `注销重登看是否映射` | 映射盘出现=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 07 IOCTL_MRX_NETDISK_* 调用失败

- 阶段：阶段四：IO 回传
- 依赖日志：rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `IOCTL_MRX_NETDISK_.*(fail|error)|MRX_NETDISK_PERM`
  - `DeviceIoControl.*(fail|error)`
- 处置：IO 回传经 **`IOCTL_MRX_NETDISK_*` 控制码族**；失败说明 `SRAPDiskDrv` 与终端侧的 IO 链路断了，先排除杀软与驱动加载。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 查 IOCTL_MRX_NETDISK_* 失败锚点 | 虚拟机 `grep -iE "IOCTL_MRX_NETDISK_\|MRX_NETDISK_PERM\|DeviceIoControl.*failed" <agent 日志> | 命中 IOCTL 失败=Drv 与终端 IO 链路断（本候选） |
| 2 | 先排除杀软与驱动加载 | 按 26 加白 `SRAPDiskDrv.sys`；`fltmc filters` 确认驱动已加载（转 03/17） | 驱动已加载且已加白 |
| 3 | 复测 IO | `重登后对映射盘做一次读写` | 读写成功=已解决 |
| 4 | 仍失败转研发 | `驱动与杀软都正常仍报 IOCTL 失败，带日志转研发` | 研发确认 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 08 用 USB 白名单解决 U 盘映射（应走磁盘重定向）

- 阶段：误判与相邻业务
- 依赖日志：client_log, vdc_log
- 适用端：全部支持端
- 日志锚点：
  - `usb.*(whitelist)`
- 处置：**标准存储设备（U 盘）应优先用磁盘重定向，而不是 USB 白名单**；「U 盘不映射」的正确处置是**配置磁盘重定向策略**。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 先确认是否把 U 盘映射当成了唯一的文件互传方式 | `确认用户诉求是「虚拟机内要用 U 盘文件」` | 是=走磁盘重定向更稳（命中本候选） |
| 2 | 优先用磁盘重定向 | `VDC 策略启用磁盘映射，让用户直接映射本地磁盘（含 U 盘所在盘符）` | 本地磁盘出现在虚拟机内 |
| 3 | USB 白名单仅作补充 | `**USB 白名单是设备级映射，标准存储设备应优先磁盘重定向**；确有设备级需求（加密狗等）再配白名单（参见 vdi-vdesk-usbredir-analyzer）` | 主流存储走磁盘重定向，特殊设备走 USB |
| 4 | 复测 | `虚拟机内访问 U 盘文件` | 文件可读写=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 09 把三层现象混为一套排查（无盘/打不开/IO 报错）

- 阶段：误判与相邻业务
- 依赖日志：rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `no disk`
  - `disk.*(not open|open failed)`
  - `完全无盘`
- 处置：**三层现象各对应一层**：Service 没起 → 无盘；NP 未注册 → 有盘打不开；Drv 未加载 → IO 报错。**先按用户描述的现象定层**。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 先按现象定层（关键第一步） | `问清：完全看不到盘 / 有盘打不开 / 能进目录但读写报错` | 无盘→01；打不开→02；IO 报错→03/07 |
| 2 | 只按对应层取证 | `按定层结果只取该层的证据（服务/ProviderOrder/minifilter），不要三层混查` | 证据集中在正确层 |
| 3 | 进入该层流程 | `按定层结果执行 01 / 02 / 03 的完整流程` | 定位到该层根因 |
| 4 | 处置并复测 | `按该层结论修复后注销重登` | 映射盘可正常使用=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 10 在非 windows 端查磁盘映射（本端无该能力）

- 阶段：误判与相邻业务
- 依赖日志：client_log
- 适用端：全部支持端
- 日志锚点：
  - `(mac|linux|android|debian).*SRAPDisk`
- 处置：**磁盘映射仅 windows**；其它端**没有 `SRAPDiskService`/`SRAPDiskNP`/`SRAPDiskDrv`**，是能力缺失不是故障。其它端需文件互传时用 USB 映射（§5.6）。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 确认终端平台 | `确认当前分析的终端是 mac/linux/debian/android/iphone 等非 windows` | 非 windows=本候选适用（命中） |
| 2 | **停止查 SRAPDisk 三层** | 非 windows 端没有 `SRAPDiskService`/`SRAPDiskNP`/`SRAPDiskDrv`，查不到是正常的 | 确认不再按三层排查 |
| 3 | 改用该端支持的文件互传 | `非 windows 端用 USB 映射（U 盘/存储设备）实现文件互传` | 文件可互传 |
| 4 | 向用户说明能力边界 | `说明磁盘映射仅 windows 支持` | 用户理解 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 11 diskmapconf=2 策略禁用磁盘映射

- 阶段：Phase 1 客户端策略
- 依赖日志：rvlsession_log, client_log
- 适用端：全部支持端
- 日志锚点：
  - `diskmapconf\s*[=:]\s*2\b`
  - `diskmapconf=2`
- 处置：在 VDC 策略组中开启磁盘映射功能（diskmapconf 设为 1 或 3）

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 查策略值 | `VDC 控制台 -> 策略组 -> 磁盘映射，确认 diskmapconf 值` | 值为 2=磁盘映射禁用（命中） |
| 2 | 改为启用 | `把 diskmapconf 改为 1（只读）或 3（读写）` | 策略已启用 |
| 3 | 确认下发并重登 | `保存策略后注销重新登录` | 出现映射盘=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 12 VDC 未下发 diskmapconf 策略（日志无 diskmapconf）

- 阶段：Phase 1 客户端策略
- 依赖日志：rvlsession_log, client_log
- 适用端：全部支持端
- 日志锚点：
  - `no diskmapconf`
  - `without diskmapconf`
- 处置：检查 VDC 策略组是否配置磁盘映射策略并关联到用户/角色。**本条是「缺失型」判据**：日志里没有 diskmapconf 相关内容即为命中，因此**不存在可展示的样本行**。

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | **本条是缺失型判据** | 虚拟机日志 `grep -i diskmapconf <agent 日志>` | 完全没有 diskmapconf 相关内容=策略未下发（命中） |
| 2 | 到 VDC 确认策略配置与关联 | `确认策略组中配置了磁盘映射策略，并已关联到当前用户/角色` | 找到缺失的配置或关联=根因 |
| 3 | 补配置并关联 | `补上磁盘映射策略并关联用户/角色，保存下发` | 策略已下发 |
| 4 | 重登复测 | `注销重登后日志应出现 diskmapconf，虚拟机内出现映射盘` | 映射盘出现=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 13 diskmapconf=1 只读权限导致写操作失败

- 阶段：Phase 1 客户端策略
- 依赖日志：rvlsession_log, client_log
- 适用端：全部支持端
- 日志锚点：
  - `diskmapconf\s*[=:]\s*1\b`
  - `diskmapconf=1`
- 处置：若用户需写操作，在 VDC 策略中将磁盘映射权限改为读写（diskmapconf=3）

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 确认写操作失败但读正常 | `确认现象：能打开映射盘并读取，写入/新建时报错` | 读正常写失败=只读权限（命中） |
| 2 | 查 diskmapconf 值 | `VDC 策略组确认 diskmapconf 是否为 1（只读）` | 值为 1=根因 |
| 3 | 改为读写 | `把 diskmapconf 改为 3（读写）` | 策略已改 |
| 4 | 重登复测 | `注销重登后写入测试` | 可写入=已解决；确认用户确实需要写权限再改 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 14 动态通道 sfssl_disk 初始化失败

- 阶段：Phase 2 动态通道
- 依赖日志：dvchost_log, rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `start dynamic channel failed`
  - `\[SRAPDisk\]`
- 处置：检查 RDP 会话状态和虚拟化通道 sfssl_disk 是否正常注册

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 查动态通道初始化失败锚点 | 虚拟机 `grep -iE "sfssl_disk\|dyn.*channel.*init.*fail" <agent 日志>` | 命中 sfssl_disk 初始化失败=本候选 |
| 2 | 确认 RDP 会话状态 | `确认本次 RDP 会话已建立且未断开（按 vdi-vdesk-connect-analyzer 判定）` | 会话异常=根因 |
| 3 | 确认通道注册 | 确认 `sfssl_disk` 动态通道已在会话内注册 | 通道已注册 |
| 4 | 重新建立会话复测 | `断开重连会话后再看映射盘` | 映射盘出现=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 15 动态通道写入失败 errcode=23（CRC/通道断开）

- 阶段：Phase 2 动态通道
- 依赖日志：dvchost_log, rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `write disk dynamic channel failed, errcode = \d+`
- 处置：检查动态通道连接状态，确认 RDP 会话未断开；排查网络丢包

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 查写入失败锚点 | 虚拟机 `grep -iE "dyn.*channel.*write.*fail.*err.*23\|errcode=23" <agent 日志>` | 命中 errcode=23=通道写失败（CRC/断开，本候选） |
| 2 | 确认会话是否断开 | `确认 RDP 会话未断开；查同期是否有断连记录` | 会话断连=根因 |
| 3 | 排查网络丢包 | `在终端与虚拟机两侧抓包或看链路质量（丢包/重传）` | 发现丢包/链路劣化=根因 |
| 4 | 恢复链路复测 | `改善网络后重登，做一次大文件拷贝验证` | 写入正常=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 16 动态通道读取失败 errcode=64（通道断开）

- 阶段：Phase 2 动态通道
- 依赖日志：dvchost_log, rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `read disk dynamic channel failed, errcode = \d+`
- 处置：检查动态通道是否被服务端关闭；与 PostMessage 1816 级联相关时参见 cause 13

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 查读取失败锚点 | 虚拟机 `grep -iE "dyn.*channel.*read.*fail.*err.*64\|errcode=64" <agent 日志>` | 命中 errcode=64=通道被对端关闭（本候选） |
| 2 | 查是否伴随 PostMessage 1816 | `grep -i "1816" <agent 日志>` | 伴随 1816=级联，转 23 |
| 3 | 确认服务端是否关闭通道 | `确认服务端（虚拟机侧）是否主动关闭通道（重启/注销/异常）` | 服务端主动关闭=根因 |
| 4 | 修复后重登复测 | `排除服务端异常后重登复测` | 读取正常=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 17 SRAPDiskDrv 驱动未加载（open disk driver failed）

- 阶段：Phase 3 驱动初始化
- 依赖日志：dvchost_log, rcserver_log, system_log
- 适用端：全部支持端
- 日志锚点：
  - `open disk driver\(\S+\) failed, errcode = \d+`
- 处置：检查 SRAPDiskDrv 服务状态（sc query SRAPDiskDrv）；确认驱动文件未损坏；排查安全软件拦截

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 查驱动加载失败锚点 | 虚拟机 `grep -iE "open disk driver failed\|SRAPDiskDrv.*fail" <agent 日志>`；`sc query SRAPDiskDrv` | 驱动未加载=命中本候选 |
| 2 | 确认驱动文件与签名 | 确认安装目录下 `SRAPDiskDrv.sys` 存在、未损坏、签名有效 | 文件缺失/损坏=根因 |
| 3 | 修驱动或加白 | `修复/重装驱动；若被杀软拦截则加白（转 26）` | 驱动可加载 |
| 4 | 重登复测 | `启动驱动后注销重登` | 映射盘可读写=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 18 IOCTL_MRX_NETDISK_START 启动驱动失败

- 阶段：Phase 3 驱动初始化
- 依赖日志：dvchost_log, rcserver_log, system_log
- 适用端：全部支持端
- 日志锚点：
  - `start srap virtual disk driver failed`
- 处置：检查驱动 RDBSS 状态机和 DACL 设置；查看 DebugView 转储中 MRxState 是否为 MRX_NETDISK_STARTED

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 查 START 失败锚点 | 虚拟机 `grep -iE "IOCTL_MRX_NETDISK_START\|MRxState" <agent 日志>` | 命中 START 失败=本候选 |
| 2 | 看 DebugView 里 MRxState | 用 DebugView 抓驱动调试输出，确认 `MRxState` 是否为 `MRX_NETDISK_STARTED` | 不是 STARTED=驱动状态机未完成启动（根因） |
| 3 | 查 RDBSS 状态机与 DACL | `确认 RDBSS 正常工作；确认驱动设备对象 DACL 允许受限用户访问（转 24）` | RDBSS/DACL 异常=根因 |
| 4 | 修复后重登复测 | `修 DACL 或重启驱动后复测` | MRxState 为 STARTED、映射盘可用=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 19 驱动 RDBSS 注册失败（RxRegisterMinirdr failed）

- 阶段：Phase 3 驱动初始化
- 依赖日志：system_log, dvchost_log, rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `RxRegisterMinirdr`
  - `RxDriverEntry`
- 处置：检查 RDBSS 子系统完整性；确认驱动版本与 Windows 版本匹配；排查符号链接冲突

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 查 RxRegisterMinirdr 失败 | 虚拟机 `grep -i "RxRegisterMinirdr" <agent 日志>`；DebugView 看注册阶段 | 命中 failed=驱动向 RDBSS 注册失败（命中） |
| 2 | 确认 RDBSS 子系统完整性 | `sc query rdbss`；确认系统 rdbss 正常 | rdbss 异常=根因 |
| 3 | 确认驱动版本与系统匹配 | `核对驱动版本与当前 Windows 版本兼容性` | 不匹配=根因 |
| 4 | 修复后重登复测 | `换兼容驱动或修复 RDBSS 后重启虚拟机复测` | 驱动注册成功=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 20 AddSingleFolderMap net use 失败

- 阶段：Phase 4 磁盘挂载
- 依赖日志：dvchost_log, rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `AddSingleFolderMap`
  - `add disk connect failed, errcode = \d+`
  - `DefineDosDeviceA lpName \S+ lpszMapFolder \S+`
- 处置：检查 net use 是否被组策略禁止；排查盘符冲突和 NP 组件注册（ProviderOrder）

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 查 net use 失败锚点 | 虚拟机 `grep -iE "AddSingleFolderMap\|net use" <agent 日志>` | 命中 net use 失败=本候选 |
| 2 | 确认组策略是否禁用 net use | `gpresult /h` 或查「网络」相关组策略是否禁用映射网络驱动器 | 被组策略禁用=根因 |
| 3 | 排查盘符冲突与 NP 注册 | `确认目标盘符未被占用；确认 ProviderOrder 含 SRAPDiskSvr（转 02/25）` | 盘符冲突/PROVIDER 缺失=根因 |
| 4 | 处置后重登复测 | `修正组策略/盘符/注册后注销重登` | 文件夹映射成功=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 21 ZwCreateFile failed 0xC00000CC（网络路径不存在）

- 阶段：Phase 4 磁盘挂载
- 依赖日志：system_log, dvchost_log, rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `0xC00000CC`
  - `open net disk failed, err code = \d+`
- 处置：检查 ProviderOrder 和 HwOrder 注册表是否包含 SRAPDiskSvr；排查驱动启动顺序

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 查 0xC00000CC 锚点 | 虚拟机 `grep -iE "ZwCreateFile.*C00000CC\|STATUS_BAD_NETWORK_PATH" <agent 日志>` | 命中=网络路径不存在（本候选） |
| 2 | 查 ProviderOrder 与 HwOrder | `reg query "HKLM\SYSTEM\CurrentControlSet\Control\NetworkProvider\Order"`，确认两处都含 `SRAPDiskSvr` | 缺失 SRAPDiskSvr=根因（转 25） |
| 3 | 补注册并重启 | `按 25 补注册后重启服务/虚拟机` | 两处均含 SRAPDiskSvr |
| 4 | 重登复测 | `注销重登后访问映射盘` | 访问正常=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 22 ZwCreateFile failed 0xC0000034（对象名未找到）

- 阶段：Phase 4 磁盘挂载
- 依赖日志：system_log, dvchost_log, rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `0xC0000034`
  - `add disk connect failed, errcode = \d+`
- 处置：确认驱动 DriverEntry 成功创建设备对象 \Device\RVLNetDiskMiniRdr；排查驱动是否被卸载后未重新加载

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 查 0xC0000034 锚点 | 虚拟机 `grep -iE "ZwCreateFile.*C0000034\|STATUS_OBJECT_NAME_NOT_FOUND" <agent 日志>` | 命中=对象名未找到（本候选） |
| 2 | 确认设备对象是否创建 | 用 WinObj 确认 `\Device\RVLNetDiskMiniRdr` 存在 | 不存在=DriverEntry 未成功创建（根因） |
| 3 | 重载驱动 | `重启驱动或重启虚拟机，让 DriverEntry 重新执行` | 设备对象存在 |
| 4 | 重登复测 | `注销重登后访问映射盘` | 访问正常=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 23 PostMessage 1816 配额不足 → DiskProxy 停止 → errcode 64 级联 ⚠️ 最典型

- 阶段：运行时级联
- 依赖日志：dvchost_log, rcserver_log, system_log
- 适用端：全部支持端
- 日志锚点：
  - `post message to main worker failed, errcode = \d+`
  - `read disk dynamic channel failed, errcode = \d+`
- 处置：检查主工作线程是否有长时间阻塞操作（WNetAddConnection2A）；排查重复会话断连/重连导致的消息堆积；升级版本或联系开发排查竞态条件

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 查 PostMessage 1816 与 DiskProxy 停止 | 虚拟机 `grep -iE "1816\|DiskProxy.*stop" <agent 日志>` | 配额不足导致 DiskProxy 停止=命中本候选 |
| 2 | 查是否有长阻塞操作 | 检查主工作线程是否有长阻塞（如 `WNetAddConnection2A` 卡住） | 发现长阻塞=根因 |
| 3 | 查重复断连重连 | `确认是否反复断连/重连导致消息堆积` | 重复断连=诱因 |
| 4 | 规避或升级 | `避免频繁断连；清理挂起的连接后重登；仍未解决则升级版本/联系研发` | 映射恢复=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 24 错误码 5 访问拒绝（DACL/权限/安全软件）

- 阶段：运行时环境
- 依赖日志：dvchost_log, rcserver_log, system_log
- 适用端：全部支持端
- 日志锚点：
  - `add disk connect failed, errcode = \d+`
  - `read disk proxy failed, errcode = \d+`
- 处置：检查驱动设备 DACL 是否允许受限用户访问；确认用户权限；排查第三方安全软件拦截

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 查错误码 5 锚点 | 虚拟机 `grep -iE "error.*(code )?5\b\|access.*denied" <agent 日志>` | 命中错误码 5=访问拒绝（本候选） |
| 2 | 确认设备 DACL 是否允许受限用户 | 用 `accesschk`/安全选项卡查驱动设备对象 DACL 是否包含受限用户 | DACL 不允许=根因 |
| 3 | 排除第三方安全软件 | `临时退出杀软/桌管复测（转 26）` | 退出后正常=拦截 |
| 4 | 修复后重登复测 | `修 DACL 或加白后注销重登` | 访问正常=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 25 ProviderOrder / HwOrder 注册表缺失 SRAPDiskSvr

- 阶段：运行时环境
- 依赖日志：system_log, dvchost_log, rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `ProviderOrder`
  - `SRAPDiskSvr`
- 处置：在 HKLM\...\NetworkProvider\Order 和 HwOrder 的 ProviderOrder 中添加 SRAPDiskSvr，重启服务

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 直接查注册表两处 | `reg query "HKLM\SYSTEM\CurrentControlSet\Control\NetworkProvider\Order" /v ProviderOrder` 与 `/v HwOrder` | 任一处不含 SRAPDiskSvr=命中 |
| 2 | 补注册 | 在 ProviderOrder 和 HwOrder 中加入 `SRAPDiskSvr`（或启动 SRAPDiskService 让其补注册） | 两处均含 SRAPDiskSvr |
| 3 | 重启服务 | `sc stop/start SRAPDiskService`，必要时重启虚拟机 | 注册生效 |
| 4 | 重登复测 | `注销重登映射盘` | 映射盘可用=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 26 第三方安全软件拦截 NP 组件加载

- 阶段：运行时环境
- 依赖日志：system_log, dvchost_log, rcserver_log
- 适用端：全部支持端
- 日志锚点：
  - `SRAPDiskNP`
  - `open disk driver\(\S+\) failed, errcode = \d+`
  - `Failed to impersonate logon user token,error code = \d+`
- 处置：检查杀软/安全软件日志，将 SRAPDiskNP.dll / SRAPDiskService.dll / SRAPDiskDrv.sys 加入白名单

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 确认是否被安全软件拦 | 查杀软/桌管拦截日志中是否涉及 `SRAPDiskNP.dll`/`SRAPDiskService.dll`/`SRAPDiskDrv.sys` | 命中拦截记录=确认拦截（本候选） |
| 2 | 加白三个组件 | `把上述三文件加入杀软/桌管白名单` | 已加白 |
| 3 | 重启服务与驱动 | `重启 SRAPDiskService 与虚拟机使加白生效` | 组件可加载 |
| 4 | 重登复测 | `注销重登映射盘` | 映射盘可用=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 27 文件夹存档属性导致复制失败（591R1 前版本）

- 阶段：运行时已知缺陷
- 依赖日志：rvlsession_log, client_log, dvchost_log
- 适用端：全部支持端
- 日志锚点：
  - `archive attribute`
  - `read disk proxy failed, errcode = \d+`
  - `copy failed`
- 处置：升级至 591R1 或更高版本；临时方案：取消文件夹存档属性

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 确认版本与现象 | `确认虚拟机版本低于 591R1 且现象为「复制文件夹失败」` | 版本<591R1 + 复制文件夹失败=命中 |
| 2 | 临时方案：取消存档属性 | 对目标文件夹执行 `attrib -a <目录> /s /d` 取消存档属性后复测 | 复制成功=印证 |
| 3 | 升级版本 | `升级至 591R1 或更高版本` | 版本已含修复 |
| 4 | 复测 | `重登后复制文件夹` | 复制正常=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 28 VDC 磁盘映射速度限速 / 网络传输瓶颈

- 阶段：运行时性能
- 依赖日志：dvchost_log, rcserver_log, vdc_log
- 适用端：全部支持端
- 日志锚点：
  - `read disk proxy failed, errcode = \d+`
  - `device control to virtual device failed, errcode = \d+`
- 处置：检查 VDC 磁盘映射限速配置；优化中间网络传输质量

**操作流程（本候选专有，按序执行）**：

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
|---|---|---|---|
| 1 | 先排除功能性与权限原因 | `确认映射已建立、读写权限正常（非 11/13/24），只是速度慢` | 映射正常但慢=本候选 |
| 2 | 查 VDC 限速配置 | `VDC 控制台确认磁盘映射是否配置了速度限制` | 有限速=根因 |
| 3 | 测链路质量 | `终端与虚拟机之间测带宽/延迟/丢包（大文件拷贝时观察速率）` | 链路瓶颈=根因 |
| 4 | 放宽限速或优化网络 | `调整限速配置或改善网络链路后复测拷贝速率` | 速率符合预期=已解决 |

> 走完仍符合日志锚点 → 该候选成立，按最后一步的修复动作处置；某步结果与「预期」不符 → 按该步提示转其它候选，不要在本候选上硬套。

### 29 Linux 虚拟机 U 盘只读 / 无法写入 / 文件系统损坏

- 阶段：文件系统与写入（Linux U 盘）
- 依赖日志：client_log, rcserver_log, system_log
- 适用端：linux, debian, android4, android8（虚拟机侧）
- 日志锚点：`linux_usb_filesys`、`is_on`、`只读|read-only.*usb|usb.*read-only`、`正在计算中`、`dosfsck|ntfsfix`、`安全弹出|safely remove`
- 处置：**先把「设备/文件系统问题」与「桌面云只读限制」分开**：物理机也写不进=设备或文件系统损坏。Win7+NTFS 卡「正在计算中」是正常等待。Linux 只读是产品设计，放开写需改 VMP `vdi_conf.ini` 的 `[linux_usb_filesys] is_on=1` 并重启（高危）。写入后必须安全弹出、不要在根目录直接写；修复前先备份。

| # | 操作 | 具体做法 | 预期结果 |
|---|---|---|---|
| 1 | 物理机对照 | U 盘接回物理机读写 | 物理机异常=设备/文件系统；正常=步骤 2 |
| 2 | 区分只读属性与通道 | Windows 看文件系统是否只读；标准存储走磁盘重定向、非标准走 USB（候选 08） | 只读/通道异常=对应修复 |
| 3 | Win7 NTFS 正常现象 | 确认 Win7 + NTFS，观察「正在计算中」最终完成 | 最终完成=正常，不判故障 |
| 4 | Linux 放开写限制 | `vi /cfs/vdi_conf.ini` 加 `[linux_usb_filesys]`/`is_on=1`，重启生效（高危） | 可写入=已解决 |
| 5 | 写入与弹出要求 | 网络良好；安全弹出；先建子目录；ubuntu16 权限变 root 时 `sudo chmod 755 /media/user/XXX` | 不再损坏/丢数据 |
| 6 | 修复文件系统 | 备份；Windows 属性→工具→开始检查；FAT `sudo dosfsck -v -a /dev/sdXX`；NTFS `mount -o ro,remount`→`ntfsfix`→`mount -o rw,remount` | 可正常读写 |
| 7 | 收集转研发 | 核对策略/安全软件/权限；收集物理机结果/文件系统/`is_on`/修复输出/弹出结果 | 材料齐备转研发 |

> 走完仍符合日志锚点 → 该候选成立；某步结果与「预期」不符 → 按该步提示转其它候选。
