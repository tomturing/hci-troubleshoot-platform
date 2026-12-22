# §7.2 vdc-vmstate — VDC 平台侧知识

**本业务是 VDC 平台侧业务，与终端品牌/形态无关。** 终端只负责用浏览器打开控制台并发请求，
**不做任何业务判定**；排障证据全在 VDC 侧。

## 一、平台侧实现流程

虚拟机状态由 **VDC `vdictrl` 定时从 VTP 拉取**（`VTP_SYNC_VM_CYCLE`，**30 分钟**），控制台与客户端看到的状态**都只是 VDC qdbm 的副本**。**「客户端显示关机但机器在跑」不是客户端 bug**——要看 qdbm 里的 `VMRuntime.State`。

```
vdictrl::CTimeThread 定时器 VTP_SYNC_VM_CYCLE=30*60（30 分钟）
  -> SyncVmFromVtp -> InnerReqVtp(getvmlist)
  -> VTP 返回 -> VmInfoCallback -> DealVmInfo（逐台 bsearch）
  -> 找到：CopyVmInfo 落 qdbm；找不到：立刻 VM_LOST
  -> 丢失汇总 如下虚拟机丢失：<名,...>（最多 5 台）-> 告警 VDC-60004003
```

## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `vdictrl` | vdc | VDC vdictrl 日志 | **定时 getvmlist 拉取、DealVmInfo 落 qdbm、丢失判定** |
| `agentd/agentsocket` | vdc | VDC vdictrl 日志 | **agent 接入上报状态（VM_READING→VM_RUNNING）** |
| `alarmmail` | vdc | 告警/邮件日志 | **VDC-60004003 丢失告警投递** |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| VDC vdictrl 日志 | Failed to get VM infomation from VMP | **本轮 getvmlist 失败** |
| VDC vdictrl 日志 | Can not find the vm info from call back | **该机本次未返回，置 VM_LOST** |
| VDC vdictrl 日志 | Some vm lost on vmp | **丢失汇总** |
| 告警日志 | 如下虚拟机丢失 / VDC-60004003 | **丢失告警（最多 5 台）** |

## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| 状态长时间不变 | **先对 30 分钟周期** | 对比 VTP 实际变更时间与 VDC 显示时间 |
| Failed to get VM infomation from VMP | **本轮同步失败** | 查 vdictrl 与 VTP/vmapid 连通 |
| Can not find the vm info from call back | **一次未返回即 VM_LOST** | 到 VTP/HCI 侧核对该机是否存在 |
| 客户端显示与实际不符 | **客户端只读 VDC qdbm 副本** | 以 qdbm `VMRuntime.State` 为准 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| — | （案例库无本端工单） | — | — |

## 六、排障步骤（平台侧，< 5.6.0 VMP 分支）

| # | 操作 | 具体做法（命令） | 预期结果 | 证据（日志路径） |
| --- | --- | --- | --- | --- |
| 1 | 确认版本分支 | `cat /sf/etc/appversion \| head -1` | `< 5.6.0`（如 `VDI5.5.6`）→ 本分支（VMP） | 日志路径：`/sf/etc/appversion` |
| 2 | 对 30 分钟同步周期 | `grep -E "VTP_SYNC_VM_CYCLE" /etc/runtime/vdictrl.log` | 周期 30 分钟，对周期再谈故障 | 日志路径：`/etc/runtime/vdictrl.log` |
| 3 | 查本轮 getvmlist 是否失败 | `grep -E "Failed to get VM infomation from VMP" /etc/runtime/vdictrl.log` | 无该行=本轮拉取成功；有=去查 VMP 连通 | 日志路径：`/etc/runtime/vdictrl.log` |
| 4 | 确认虚拟机丢失 | `grep -E "Can not find the vm info from call back\|Some vm lost on vmp" /etc/runtime/vdictrl.log` | 出现=确认丢失（一次缺失即 `VM_LOST`） | 日志路径：`/etc/runtime/vdictrl.log` |
| 5 | 超 5 台丢失反查全量 | 查 qdbm 表 `VMRuntime` 全量比对（告警只列 5 台） | 得到完整丢失清单 | 证据：qdbm `VMRuntime.State` |
| 6 | 以 qdbm 为准 | 查 qdbm `VMRuntime.State` 当前值（不看客户端显示） | 与库一致=结论正确 | 证据：qdbm `VMRuntime.State` |

## 七、平台侧专有坑

- **控制台与客户端状态都只是 VDC qdbm 副本**，不是权威。
- **同步是 30 分钟拉模型**，状态没立刻变不等于故障。
- **本版本无失败计数**，缺失机器一次即 `VM_LOST`，没有「连续 N 次」容错。
- **丢失告警最多 5 台**，超出被 `...,` 截断。

