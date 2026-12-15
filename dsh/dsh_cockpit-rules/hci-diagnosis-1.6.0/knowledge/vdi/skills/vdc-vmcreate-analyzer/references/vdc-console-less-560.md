# §7.7 vdc-vmcreate（< 5.6.0）— VDC 平台侧知识

> **适用范围**：**仅 VDI < 5.6.0**（如 5.5.6R1 / 5.5.x）。判据：`ps -ef | grep -E "cloudmgrd|vmapid"`
> 只有 `vmapid` 没有 `cloudmgrd`。**VDI >= 5.6.0 请改用 `vdc-vmcreate-analyzer`**。

**本业务是 VDC 平台侧业务，与终端品牌/形态无关。** 终端只用浏览器打开控制台并发请求，
**不做任何业务判定**；排障证据全在 VDC 侧。

## 一、平台侧实现流程

派生/导入**整体流程几乎一样**，仅在调用的 REST 接口上有差异，全部由**控制台发起**：
`PHP(svpnrc.php) → vdiutil(Unix socket) → vdictrl →(TCP 8861)→ vmapid(Java) →(HTTPS/REST)→ VMP`，
结果由 vdictrl 轮询 upid 后写 SQLite。**排障只需盯三个断点：vdictrl 内部、vdictrl↔vmapid 传输、vmapid→VMP**。

```
console::资源管理界面保存（派生/导入，resourceController::GetVmDeskRcRequest）
  -> php::svpnrc.php 组装 vdiutil 命令
  -> vdiutil(Unix socket /etc/runtime/pipe/vdictrl_cmd_pipefile) -> vdictrl
  -> vdictrl(TCP 127.0.0.1:8861, VtpMsgMap) -> vmapid(Java)
  -> vmapid(SangforVTPDriver) HTTPS/REST -> VMP
       派生 POST /cluster/vm/<tplId>/derive
       导入 GET /VAPIMain/VDCInterface/getvmlist / POST /VAPIMain/VDCInterface/import_vms
  -> vdictrl 轮询 upid(getAllTaskStatus/getAllImportTaskStatus) -> UPDATE SQLite svpnvdi_vm.state
  -> 前端按 state 推进
断点：vdictrl 内部错 / vdiutil 管道 / vdictrl↔vmapid 连接认证超时 / VMP REST 报错 / 轮询卡住 / 落库脏数据
```

## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `vdictrl` | `linux-server/vdictrl`（systemd `sangfor-vdictrl`） | `/etc/runtime/vdictrl.log` | **VDC 内部业务入口与错误源，也是结果落库者** |
| `vmapid` | `linux-server/vmapid`（Java，systemd `sangfor-vmapid`） | `/etc/runtime/vmapid.log`（`[sangforvtp]`） | **调 VMP REST、唯一能看到 VMP 原始错误的地方** |
| `vdiutil` | `linux-server/vdiutil` | （一次性工具，无独立日志） | **console→vdictrl 的命令投递（Unix socket）** |
| 服务日志 | — | `/sf/log/daemon/today.sq3` | 综合服务日志（`ssl-getlog.sh` 打包） |

> **没有 `cloudmgrd`、没有 `vtplogd`、没有 `vmmgrd`**。看护脚本 `Package/sf/etc/cron.five-mins/mon_vmapid.sh`
> 会在 vmapid 异常时 `systemctl restart sangfor-vmapid`。

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| `/etc/runtime/vdictrl.log` | 派生 / 导入 / 错误描述 / 非法参数 | **VDC 内部与 VMP 错误，重现即可拿到** |
| `/etc/runtime/vdictrl.log` | Connect vmapid.jar / VMP处于离线 / 认证失败 / 序列号非法 / 超时 | **vdictrl↔vmapid 传输层** |
| `/etc/runtime/vmapid.log` | `[sangforvtp]` / derive / import_vms / getvmlist | **vmapid 调 VMP 的请求 path 与返回** |
| `/etc/runtime/vdictrl.log` | UPID / PROCESS_QUEUE / getAllTaskStatus / SQL_UPDATE_VM | **任务轮询与落库** |
| SQLite `svpnvdi_vm` | state（1预建2创建中3成功4失败；导入101~105） | **前端据此判定成功/失败** |

## 四、错误日志（对照 `logrc.ini [vdictrl.ch]`）

| 关键字 / 编号 | 含义 | 处理 |
|---|---|---|
| 73 VMP处于离线状态 | vdictrl 到 VMP 网络不通 | 查 VDC 与 VMP 网络 |
| 74 VMP认证失败 | vmapid 登录 VMP 凭据错 | 核对 VMP 用户名/密码 |
| 75 VMP序列号非法 | 序列号无效/过期 | 核对序列号 |
| 76 vdictrl传入非法参数给vmapid | 参数非法 | 研发按代码查 |
| 77 VDC请求VMP超时 | 请求超时 | 查网络，偶发可重试 |
| 78/79 HTTP Server/Client 错误 | VMP 未提供命令 / 版本不匹配 | 核对 VMP 与 VDC 版本 |
| 81 批量派生失败(资源不足) | VMP 资源不足 | 扩资源或减并发 |
| 83 VMP没有返回数据 | 派生失败无返回 | 查 VMP 任务与网络 |
| 93 模板虚拟机未配置网卡 | 模板缺网卡 | 为模板配置网卡 |
| 96 获取任务结果的UPID失败 | 任务提交异常 | 多为提交失败，转 05 |
| 102 模板正在制作软件库 | 模板被占用 | 完成/放弃制作后重试 |
| 103 VDC中未查询到模板 | 模板信息未刷新 | 刷新模板信息 |
| 107 导入虚拟机失败 | 导入 REST 报错 | 看「错误描述」找 VMP |
| 108 导入完成汇总 | 成功/失败台数 | 与 VDC 列表比对，不符=回写/脏数据 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| 24945 | 【aDesk】虚拟机导入关联无法找到用户 | 导入关联关系必须 VDC 存在该用户 | 在 `vmmgt/vmManagerController.class.php` 中注释相关关联校验代码后重试（须研发确认） |
| 33266 | 模板误更新选择重启生效，派生机未重启触发更新 | 误更新派生机将导致系统盘数据丢失 | `grep "template_update: yes" -rn /cfs/nodes` 找可恢复虚拟机，核对 `qemu-img info` 当前模板 uuid |
| （旧版通用） | 导入列表为空 | PHP 五条件过滤后无候选 | 对齐发布类型/个人盘/运行位置，取消个人盘加密 |
| （旧版通用） | 派生卡住不推进 | 拿不到 UPID / VMP 排队 / 轮询超时 | 查 VMP 任务与 SQLite state（**不要重启 vtplogd，旧版没有**） |
| （旧版通用） | VMP 已建成但 VDC 显示失败 | 结果落库失败/脏数据 | 核对 VMP 实际状态，按案例清理脏数据（须研发确认） |

## 六、排障步骤（平台侧）

1. **先判版本**：`ps -ef | grep -E "cloudmgrd|vmapid"`，只有 vmapid = <5.6.0（本文件）；有 cloudmgrd 转新版 skill。
2. 确认 `sangfor-vdictrl`、`sangfor-vmapid` 服务在跑（`systemctl status`），8861 端口在监听（`ss -lntp | grep 8861`）。
3. 确认模板状态可派生（任务正常、模板已配置网卡、未在制作软件库）。
4. **在控制台重新触发一次**，同时 `tail -f /etc/runtime/vdictrl.log` 抓报错（**不是 journalctl**）。
5. 按 `logrc.ini [vdictrl.ch]` 编号定性：前置/控制层（93/102/103/76/91）→ 传输层（73/74/75/77）→
   转发层（70/78/79/80/81/82/83/107）→ 回传层（96/108）。
6. 转发层错误 → 看 `/etc/runtime/vmapid.log` 的 `[sangforvtp]` 请求与返回，拿「错误描述」找 VMP。
7. 进度卡住 → 查 `UPID`/`PROCESS_QUEUE`/`getAllTaskStatus` 超时，并查 SQLite `svpnvdi_vm.state` 与 `svpnvdi_bat_opt_state.upid`。
8. 导入列表为空 → 逐条核对五条件（vmid已存在/发布类型/个人盘/关键字/运行位置）与个人盘加密选项。
9. 以上无法定位 → 用 `ssl-getlog.sh` 打包 `/sf/log/daemon`（含 `today.sq3`）与 `/etc/runtime/*.log` 交研发。

## 七、平台侧专有坑

- **旧版没有 `cloudmgrd`/`vtplogd`/gRPC**：拿新版日志名和重启命令来查必然扑空。
- **vdictrl 日志是 `/etc/runtime/vdictrl.log`，不是 `journalctl -fu sangfor-vdictrl`**。
- **`/etc/runtime/vmapid.log` 的 `[sangforvtp]` 是唯一能看到 VMP 原始错误的地方**。
- **进度是 vdictrl 轮询 upid + SQLite state 驱动**，卡住查这两处，不要找 VMP 日志服务。
- **「导入列表为空」是 PHP 过滤后无候选**，不是故障；发布类型/个人盘/运行位置是最易漏的三项。
- **`HTTP Client 错误(79)` 先怀疑 VDC 与 VMP 版本不匹配**。

