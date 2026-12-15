# vdc-vmcreate（< 5.6.0）业务知识

> **适用范围**：**仅 VDI < 5.6.0**（如 5.5.6R1 / 5.5.x）。判据：现场 `ps -ef | grep -E "cloudmgrd|vmapid"`
> 只有 `vmapid` 没有 `cloudmgrd`。**VDI >= 5.6.0 请改用 `vdc-vmcreate-analyzer`**。

控制台资源管理界面保存发起 → PHP(`svpnrc.php`) 经 vdiutil(Unix socket) 转发到 vdictrl →
vdictrl 经 TCP socket(127.0.0.1:8861) 调 vmapid(Java) → vmapid 经 HTTPS/REST 调 VMP 创建/导入 →
vdictrl 定时轮询 VMP 的 upid → 状态写 SQLite `svpnvdi_vm.state`，前端进度推进。

## 一、业务链路

```
-> 控制台资源管理界面保存（resourceController::GetVmDeskRcRequest）
-> PHP svpnrc.php 组装 vdiutil 命令（-optvdesksadd 派生 / -optvdeskimport 导入）
-> vdiutil 经 Unix socket /etc/runtime/pipe/vdictrl_cmd_pipefile 投递到 vdictrl
-> vdictrl 经 TCP socket 127.0.0.1:8861 把 VtpMsgMap 消息发给 vmapid(Java)
-> vmapid(SangforVTPDriver) 经 HTTPS/REST 调 VMP
     派生 POST /cluster/vm/<tplId>/derive
     导入候选列表 GET /VAPIMain/VDCInterface/getvmlist
     导入 POST /VAPIMain/VDCInterface/import_vms
-> vdictrl 定时 QueryAllVmStatus 轮询 VMP 的 upid（getAllTaskStatus / getAllImportTaskStatus）
-> vdictrl UPDATE SQLite：svpnvdi_vm.state / err_msg、svpnvdi_bat_opt_state.upid
-> 前端按 state 判定成功/失败，进度推进
```

## 二、平台组件职责（本业务与终端无关）

**终端只承载浏览器、不参与业务处理**；证据全在 VDC 侧。

**先用「三份日志」把责任分层，再决定是重试、改配置还是找 VMP**：
- **第 1 步：看 `/etc/runtime/vdictrl.log`**（**不是 journalctl**），控制台重新触发一次。派生/导入基本必现，
  重现一次就能拿到报错；错误文案对照 `logrc.ini [vdictrl.ch]` 编号。
- **第 2 步：看命令有没有到 vdictrl**。`vdiutil` 走 Unix socket `/etc/runtime/pipe/vdictrl_cmd_pipefile`，
  **完全没有日志 = 管道/服务异常**（查 `systemctl status sangfor-vdictrl`）。
- **第 3 步：看 vdictrl 到 vmapid 通不通**。vdictrl 用 **TCP 127.0.0.1:8861** 连 vmapid，
  报错会出现「Connect vmapid.jar fail/timeout」「VMP处于离线/认证失败/序列号非法/VDC请求VMP超时」。
- **第 4 步：看 vmapid 调 VMP 的原始错误**。`/etc/runtime/vmapid.log` 里 `[sangforvtp]` 前缀给出请求 path
  与返回；vdictrl 日志里「…错误描述:%s」就是 VMP 的原始错误，**拿它找 VMP**。
- **第 5 步：进度卡住查任务轮询**。**没有 `vtplogd`**，进度是 vdictrl 轮询 upid 驱动；看 `UPID`、`PROCESS_QUEUE`、
  `getAllTaskStatus` 超时，以及 SQLite `svpnvdi_vm.state`（1预建2创建中3成功4失败；导入101~105）。
- **第 6 步：导入列表为空是「PHP 过滤后无候选」**。过滤在 `svpnrc.php::GetImportVmData`，
  逐条核对：vmid 已存在 / 发布类型 volatile / 个人盘 HasVDIDisk / 关键字 / 运行位置。

## 三、公共阶段、日志锚点与失败断点

### 前置条件（模板与导入匹配）

**「导入列表为空」不是故障，是 PHP 侧过滤后无候选**：`GetImportVmData()` 对候选逐条 `continue`。
最容易忽略的是**发布类型（1专用/2还原）必须一致**、**个人盘开关必须与资源一致**、**运行位置 host^dir_id 必须一致**；
另外**导入窗口勾选「个人盘加密」时会直接提示无法导入**。

日志锚点：
  - `GetImportVmData`
  - `getImportVmList`
  - `未找到该模板.*符合以下条件的派生虚拟机`
  - `volatile` / `HasVDIDisk` / `VDIDiskstorageid` / `opt_pos`
  - `获取存储信息` / `获取模板列表` / `错误描述`

失败断点：
  - 导入列表为空（五条件任一被过滤）
  - 模板未配置网卡 / 模板正在制作软件库 / VDC 未查询到模板
  - 获取存储信息、获取模板列表失败

### 控制层（vdictrl + vdiutil）

**`/etc/runtime/vdictrl.log` + 重新触发 = 最直接的取证**。命令入口是 Unix socket 管道。

日志锚点：
  - `vdictrl`
  - `vdiutil` / `vdictrl_cmd_pipefile`
  - `非法参数`
  - `vdictrl服务不正常`
  - `CVtpMessgeAddVms` / `CVtpMessgeImportVms`

失败断点：
  - vdictrl 内部业务错误（参数非法 / 服务不正常）
  - vdiutil→vdictrl 的 Unix socket 管道缺失或服务停止

### 传输层（vdictrl → vmapid）

**vdictrl 用 TCP socket 连 127.0.0.1:8861 的 vmapid**（`libvmapi.cpp`）。连接/认证/超时全在这一跳。

日志锚点：
  - `Connect vmapid.jar`
  - `VMP处于离线状态`
  - `VMP认证失败`
  - `VMP序列号非法`
  - `VDC请求VMP超时`
  - `VTP_RET_VMAPID_TIMEOUT` / `VTP_RET_VMAPID_CONNECTION_ERR`

失败断点：
  - vmapid 进程不在 / 8861 未监听
  - VMP 离线、认证失败、序列号非法、请求超时

### 转发层（vmapid → VMP REST）

**这是唯一能看到 VMP 原始错误的地方**：`SangforVTPDriver` 调 REST，失败时 vdictrl 日志落「…错误描述:%s」。

日志锚点：
  - `批量派生虚拟机` / `派生虚拟机`
  - `导入虚拟机失败`
  - `VMP返回一个HTTP Server错误` / `VMP返回一个HTTP Client错误`
  - `VMP返回一个错误` / `VMP没有返回数据`
  - `版本不匹配` / `doAddVms` / `doImportVms`

失败断点：
  - VMP 返回错误（资源不足 81 / HTTP Server 78 / Client 79 / 无返回 83）
  - VDC 与 VMP 版本不匹配

### 回传层（任务轮询 + 落库）

**没有 VMP `vtplogd`**：进度是 vdictrl 定时轮询 VMP 的 upid，再把结果 UPDATE 进 SQLite。
卡住要么是轮询/排队/拿不到 UPID，要么是结果回写 SQLite 失败或脏数据。

日志锚点：
  - `获取任务结果的UPID失败`
  - `PROCESS_QUEUE` / `VMP在排队`
  - `getAllTaskStatus` / `QueryAllVmStatus`
  - `SQL_UPDATE_VM_CREATE` / `SQL_UPDATE_VM_IMPORT`
  - `导入虚拟机完成。总共`
  - `svpnvdi_vm` / `svpnvdi_bat_opt_state`

失败断点：
  - 拿不到 UPID / VMP 排队 / 轮询超时（进度不推进）
  - 结果回写 SQLite 失败 / 脏数据（VMP 成功但 VDC 仍失败）
  - 导入汇总成功数与 VDC 列表不符

## 四、关键错误码（`logrc.ini [vdictrl.ch]`）

| 编号 | 文案要点 | 归属阶段 |
|---|---|---|
| 70 | 批量派生虚拟机失败, VMP URL, 错误描述 | 转发层 |
| 73 | VMP处于离线状态 | 传输层 |
| 74 | VMP认证失败 | 传输层 |
| 75 | VMP序列号非法 | 传输层 |
| 76 | vdictrl传入非法参数给vmapid | 控制层 |
| 77 | VDC请求VMP超时 | 传输层 |
| 78 | VMP返回一个HTTP Server错误 | 转发层 |
| 79 | VMP返回一个HTTP Client错误（常为版本不匹配） | 转发层 |
| 80 | VMP上不存在该虚拟机 | 转发层 |
| 81 | 批量派生虚拟机失败,可能是VMP上资源不足 | 转发层 |
| 82 | VMP返回一个错误 | 转发层 |
| 83 | 派生虚拟机失败,因为VMP没有返回数据 | 转发层 |
| 91 | vdictrl服务不正常 | 控制层 |
| 93 | 模板虚拟机未配置网卡 | 前置条件 |
| 96 | 获取任务结果的UPID失败 | 回传层 |
| 102 | 模板正在制作软件库 | 前置条件 |
| 103 | VDC中未查询到模板 | 前置条件 |
| 107 | 导入虚拟机失败 | 转发层 |
| 108 | 导入虚拟机完成。总共%d台,成功%d台,失败%d台 | 回传层 |

## 五、常见误判

- **拿新版的日志名去找**：`journalctl -fu sangfor-vdictrl` / `/sf/log/cloudmgrd/*.log` 在 <5.6.0 **不存在**，
  会误判「没日志 = 没收到请求」。旧版看 `/etc/runtime/vdictrl.log`、`/etc/runtime/vmapid.log`。
- **进度卡住就照新版重启 `vtplogd`**：**<5.6.0 没有 vtplogd**，重启命令无效；应查 vdictrl 轮询 upid 与 SQLite state。
- **把「导入列表为空」当故障**：那是 PHP 侧过滤后无候选，逐条核对五个过滤条件。
- **只看 VDC 报错就找 VDC 研发**：先用 vdictrl.log「错误描述」和 vmapid.log 分层，**服务器侧（VMP）错误要找 VMP 研发**（本版 <5.6.0 只与 VMP 交互，不涉及 HCI）。
- **忽略版本不匹配**：`HTTP Client 错误(79)` 常见根因是 VDC 与 VMP 版本不匹配。
- **在终端日志里找派生/导入问题**：终端完全不参与。

## 六、待确认项

- `logrc.ini` 中文文案经日志接口格式化后落到 `vdictrl.log` 的具体字段布局（是「编号 + 文案」还是只「文案」）
  需按现场日志确认；本 SKILL 的锚点同时覆盖中英文关键 token。
- vmapid 与 VMP 之间除 `/cluster` 与 `/VAPIMain/VDCInterface/*` 外的其它接口分册未给，按报错原文追。
- 脏数据的具体清理 SQL 分册未给，须研发确认。

