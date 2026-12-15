# vdc-vmcreate（< 5.6.0）候选根因目录

> **适用范围**：**仅 VDI < 5.6.0**。**VDI >= 5.6.0 请改用 `vdc-vmcreate-analyzer`** 的候选根因目录。
> 本目录锚点基于旧链路 `PHP → vdiutil(Unix socket) → vdictrl →(TCP 8861)→ vmapid(Java) → VMP REST`，
> 日志 `/etc/runtime/vdictrl.log`、`/etc/runtime/vmapid.log`，错误文案见 `logrc.ini [vdictrl.ch]`。

本文档是该业务候选根因的权威清单，按编号、日志锚点、支持条件与反证核对本案证据。

### 01 导入列表为空：PHP 侧五条件过滤后无候选

- 阶段：阶段一：前置条件
- 依赖日志：vdc_log
- 日志锚点：
  - `GetImportVmData`
  - `getImportVmList`
  - `(未找到|无法找到|no ?(data|result)).*(导入|import).*(虚拟机|vm)`
  - `(导入|import).*(列表|list).*(为空|empty)`
  - `(volatile|HasVDIDisk|VDIDiskstorageid|opt_pos)`
  - `未找到该模板.*符合以下条件的派生虚拟机`
- 处置：过滤在 `svpnrc.php::GetImportVmData()`，逐条核对：① vmid 已存在（已在 `svpnvdi_vm`）；② 发布类型
  `volatile`（1专用/2还原）与模板一致；③ 个人盘 `HasVDIDisk` 与资源开关一致；④ 关键字 `key`；⑤ 运行位置
  `host^dir_id`。另：导入窗口勾选「个人盘加密」会直接无法导入。
**操作流程（本候选专有，按序执行）**

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
| --- | --- | --- | --- |
| 1 | 确认是「过滤后为空」 | `grep -iE "GetImportVmData\|getImportVmList\|未找到该模板" /etc/runtime/vdictrl.log /etc/runtime/vmapid.log` | 接口有返回但 PHP 过滤后为空=本候选；接口报错转 05 |
| 2 | 逐条核对五项条件 | `①vmid是否已存在 ②volatile(1专用/2还原) ③HasVDIDisk ④关键字 ⑤host^dir_id` | 任一不符即被过滤，命中本候选 |
| 3 | 检查个人盘加密选项 | `看导入窗口是否勾选「个人盘加密」(encryptDisk)` | 勾选=无法导入（本候选） |
| 4 | 修正后复测 | `对齐发布类型/个人盘/运行位置，取消个人盘加密后重开导入列表` | 出现候选并导入成功=已解决 |

### 02 模板状态不可派生 / 模板存储信息异常

- 阶段：阶段一：前置条件
- 依赖日志：vdc_log
- 日志锚点：
  - `(获取存储信息|获取模板列表|获取虚拟机或模板信息).*(失败|error|fail)`
  - `(获取存储信息|获取模板列表).*错误描述`
  - `(模板|template).*(未配置网卡|不可派生|not ?(allow|found))`
  - `模板\(%s\)正在制作软件库`
  - `VDC中未查询到模板`
- 处置：模板/存储前置失败在 vdictrl 日志以「获取存储信息 / 获取模板列表 … 错误描述:%s」出现。常见：模板未配置网卡(93)、
  模板正在制作软件库(102)、VDC 未查询到模板(103)。修正模板存储关联/完成软件库制作/刷新模板信息后重试。
**操作流程（本候选专有，按序执行）**

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
| --- | --- | --- | --- |
| 1 | 定位模板/存储前置错误 | `grep -iE "获取存储信息\|获取模板列表\|获取虚拟机或模板信息" /etc/runtime/vdictrl.log` | 出现「...错误描述:%s」=本候选 |
| 2 | 按文案定性 | `对照 logrc.ini [vdictrl.ch]：未配置网卡(93)/制作软件库(102)/未查询到模板(103)` | 命中具体子原因 |
| 3 | 修正模板侧 | `为模板配置网卡 / 等待或放弃软件库制作 / 刷新模板与存储关联` | 模板可正常读取存储信息 |
| 4 | 复测 | `重新派生/导入` | 可正常派生=已解决 |

### 03 vdictrl 内部业务错误或 vdiutil→vdictrl 管道异常

- 阶段：阶段二：控制层
- 依赖日志：vdc_log
- 日志锚点：
  - `vdictrl.*(非法参数|invalid ?param)`
  - `vdictrl传入非法参数给vmapid`
  - `vdictrl服务不正常`
  - `(vdiutil_request|VDIUTIL_REQUEST_PIPE|vdictrl_cmd_pipefile)`
  - `(sangfor-vdictrl|vdictrl).*(fail|error|失败|异常)`
  - `(CVtpMessgeAddVms|CVtpMessgeImportVms).*(code|errmsg|failed)`
- 处置：vdictrl 内部错误落在 `/etc/runtime/vdictrl.log`（不是 journalctl）。vdiutil 走 Unix socket
  `/etc/runtime/pipe/vdictrl_cmd_pipefile`，管道缺失/服务停止会导致命令未送达。参数非法见第 76 条。
  内部业务问题需研发按代码 `vtpsubmsg.cpp` 分析。
**操作流程（本候选专有，按序执行）**

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
| --- | --- | --- | --- |
| 1 | 看 vdictrl 是否收到命令 | `grep -iE "vdictrl\|vdiutil\|CVtpMessge" /etc/runtime/vdictrl.log` | 有对应时间点=已到；完全没有=查管道 |
| 2 | 定性内部错误 | `对照 logrc.ini：非法参数(76)/服务不正常(91)` | 命中具体错误码 |
| 3 | 查 vdiutil→vdictrl 管道 | `ls -l /etc/runtime/pipe/vdictrl_cmd_pipefile；systemctl status sangfor-vdictrl` | 管道缺失/服务停止=命令未送达（本候选） |
| 4 | 提研发（内部逻辑错） | `附 vdictrl.log 与操作时间点提研发（对照 vtpsubmsg.cpp）` | 研发确认处理 |

### 04 vdictrl↔vmapid 连接/认证/超时异常

- 阶段：阶段二：控制层
- 依赖日志：vdc_log
- 日志锚点：
  - `Connect vmapid\.jar (timeout|fail)`
  - `(vmapid).*(连接异常|connection|timeout|refused)`
  - `VDC请求VMP超时`
  - `VMP处于离线状态`
  - `VMP认证失败`
  - `VMP序列号非法`
  - `CVtpMessge.*time out`
  - `VTP_RET_(VMAPID_TIMEOUT|VMAPID_CONNECTION_ERR|NOTICKET|SN_ERROR)`
- 处置：vdictrl 用 TCP socket 连 `127.0.0.1:8861` 的 vmapid（`libvmapi.cpp`）。文案见 73离线/74认证/75序列号/77超时；
  返回码 `VTP_RET_VMAPID_TIMEOUT(-4)`/`VMAPID_CONNECTION_ERR(-10)`/`NOTICKET(-3)`/`SN_ERROR(-8)`。
  先确认 vmapid 进程与端口、VMP 可达性与序列号，偶发超时可重试。
**操作流程（本候选专有，按序执行）**

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
| --- | --- | --- | --- |
| 1 | 确认 vmapid 进程与端口 | `systemctl status sangfor-vmapid；ss -lntp \| grep 8861` | 进程不在或 8861 未监听=本候选 |
| 2 | 按文案定性 VMP 侧 | `grep -iE "VMP处于离线\|VMP认证失败\|VMP序列号非法\|VDC请求VMP超时" /etc/runtime/vdictrl.log` | 命中 73/74/75/77 |
| 3 | 按子原因修复 | `离线→查网络；认证→核对VMP账号；序列号→核对有效期；超时→重试` | vdictrl 能连上 vmapid |
| 4 | 复测 | `重新派生/导入一次` | 成功=已解决 |

### 05 VMP REST 返回错误

- 阶段：阶段三：转发层
- 依赖日志：vdc_log
- 日志锚点：
  - `(批量派生虚拟机|派生虚拟机).*(失败|错误描述)`
  - `导入虚拟机失败`
  - `VMP返回一个HTTP (Server|Client)错误`
  - `VMP返回一个错误`
  - `VMP没有返回数据`
  - `(VTP_RET_SERVER_ERROR|VTP_RET_CLIENT_ERROR|VTP_RET_DATA_ERROR|VTP_RET_VMLOST)`
  - `VMP上不存在该虚拟机`
  - `版本不匹配|不匹配,匹配版本`
  - `(doAddVms|doImportVms|getImportVmList).*(exception|fail|error)`
- 处置：唯一能看到 VMP 原始错误的地方。`SangforVTPDriver` 调 `/cluster/vm/<tplId>/derive` 与
  `/VAPIMain/VDCInterface/import_vms`，失败时 vdictrl 日志落「…错误描述:%s」。对照 70/78/79/80/81/82/83/107。
  拿具体报错找 VMP。
**操作流程（本候选专有，按序执行）**

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
| --- | --- | --- | --- |
| 1 | 取 VMP 原始错误 | `grep -iE "派生虚拟机\|导入虚拟机失败\|VMP返回\|doAddVms\|doImportVms" /etc/runtime/vdictrl.log` | 拿到「错误描述:%s」原文（本候选） |
| 2 | 看 vmapid 侧请求 | `grep -iE "sangforvtp\|derive\|import_vms\|getvmlist" /etc/runtime/vmapid.log` | 看到 path 与返回 JSON，定位 VMP 拒绝原因 |
| 3 | 按常见子原因核对 | `资源不足(81)/Client错误(79)版本不匹配/无返回(83)` | 定位到具体原因并修复 |
| 4 | 复测 | `修复后重新派生/导入` | 成功=已解决 |

### 06 任务进度不推进（UPID/排队/轮询超时）

- 阶段：阶段四：回传层
- 依赖日志：vdc_log
- 日志锚点：
  - `获取任务结果的UPID失败`
  - `PROCESS_QUEUE|VMP在排队`
  - `(GetTaskStatus|getAllTaskStatus|QueryAllVmStatus).*(time ?out|超时|fail|error)`
  - `FullCloneVms timeout`
  - `(taskId|upid).*(timeout|超时|stuck|卡)`
  - `(state|进程|progress).*(轮询|未更新|not ?updat)`
  - `虚拟机或VMP状态异常`
- 处置：进度是 vdictrl 定时轮询 VMP 驱动（`QueryAllVmStatus` + `getAllTaskStatus`），状态写 SQLite
  `svpnvdi_vm.state` 与 `svpnvdi_bat_opt_state.upid`。**没有 vtplogd，不要照新版重启**。常见：拿不到 UPID(96)、
  VMP 在排队(`PROCESS_QUEUE=-2`)、任务超时。查 VMP 上该 upid 真实状态；排队等资源；拿不到 UPID 多为提交失败（转 05）。
**操作流程（本候选专有，按序执行）**

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
| --- | --- | --- | --- |
| 1 | 确认是进度侧问题 | `grep -iE "UPID\|PROCESS_QUEUE\|timeout\|QueryAllVmStatus\|getAllTaskStatus" /etc/runtime/vdictrl.log` | 有排队/超时/拿不到UPID=本候选；无UPID且报错转05 |
| 2 | 查状态落库 | `sqlite3 查 svpnvdi_vm.state(1预建2创建中3成功4失败;导入101~105) 与 svpnvdi_bat_opt_state.upid` | state 长期停留 2/102 无推进=卡住 |
| 3 | 到 VMP 核对 upid | `拿 upid 到 VMP 任务列表看真实状态（排队/失败/已完成未回传）` | 定位排队/VMP失败/未落库 |
| 4 | 按子原因处理并复测 | `排队→等待；VMP失败→按VMP报错；已完成未落库→systemctl status sangfor-vdictrl` | 进度推进至成功=已解决 |

### 07 结果落库异常（脏数据/err_msg 写入失败/导入汇总不符）

- 阶段：阶段四：回传层
- 依赖日志：vdc_log
- 日志锚点：
  - `SQL_UPDATE_VM_(CREATE|IMPORT)`
  - `(svpnvdi_vm|svpnvdi_bat_opt_state).*(fail|error|exception)`
  - `导入虚拟机完成。总共`
  - `(dirty|脏数据|inconsistent).*(state|svpnvdi)`
  - `(update|写入).*(svpnvdi|state).*(失败|fail|error)`
  - `err_msg`
- 处置：结果回写是 vdictrl 直接 UPDATE SQLite（`SQL_UPDATE_VM_CREATE`/`SQL_UPDATE_VM_IMPORT`）。落库失败或脏数据
  会让「VMP 已建成但 VDC 状态不更新/仍失败」。导入汇总 108「成功%d台，失败%d台」与 VDC 列表不符即回写/脏数据。
  清理脏数据须研发确认，不要自行删库。
**操作流程（本候选专有，按序执行）**

| # | 操作 | 具体做法（命令 / 界面路径） | 预期结果 |
| --- | --- | --- | --- |
| 1 | 看回写是否报错 | `grep -iE "SQL_UPDATE_VM\|svpnvdi_vm\|svpnvdi_bat_opt_state\|err_msg" /etc/runtime/vdictrl.log` | UPDATE 失败/异常=本候选 |
| 2 | 核对导入汇总与列表 | `grep "导入虚拟机完成" /etc/runtime/vdictrl.log，与 VDC 导入结果比对成功/失败台数` | 成功数≠列表实际数=状态不一致 |
| 3 | 核对 VMP 实际状态 | `VMP 确认已创建/导入成功，但 VDC svpnvdi_vm.state 仍为失败(4/104)` | VMP成功而VDC失败=回写/脏数据 |
| 4 | 清理并复测（须研发确认） | `按案例清理脏数据/修正状态（须研发确认，不要自行删库）后重新派生` | VDC与VMP一致、可重新操作=已解决 |

