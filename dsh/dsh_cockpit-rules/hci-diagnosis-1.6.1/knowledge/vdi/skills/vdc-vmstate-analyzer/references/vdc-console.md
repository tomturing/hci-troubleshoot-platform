# §7.2 vdc-vmstate — VDC 平台侧知识

**本业务是 VDC 平台侧业务，与终端品牌/形态无关。** 终端只负责用浏览器打开控制台并发请求，
**不做任何业务判定**；排障证据全在 VDC 侧。

## 一、平台侧实现流程

虚拟机状态由 **VDC `vmmgrd` 定时从 HCI/VTP 拉取**（默认 2 分钟），控制台与客户端看到的状态**都只是 VDC 库的副本**。**「客户端显示关机但机器在跑」不是客户端 bug**——要看 VDC 库里的 `runtime_state`。

```
vdc::vmmgrd cron sync-status（默认 2min）或控制台 POST /v1/vmmgrd/vm/sync
  -> 取锁 vmmgrd.lock.sync.vm.sync.status（锁 1 分钟，抢不到直接返回）
  -> vdc::cloudmgrd 按 VTP 分组向 HCI/VTP 查询
  -> 成功：parser.Parse 写库并清零 SyncFailedTimes
  -> 失败：SyncFailedTimes 累加，连续 >= 3 次置 VM_OFFLINE -> 告警 VDC-60004003
```

## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `vmmgrd` | vdc | VDC vmmgrd 日志 | **定时同步、取锁、状态落库** |
| `cloudmgrd` | vdc | VDC cloudmgrd 日志 | **向 HCI/VTP 查询真实状态** |
| `parser` | vdc | 并入 vmmgrd 日志 | **解析映射与失败计数** |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| VDC vmmgrd 日志 | sync status done / sync status failed | 同步成功/失败 |
| VDC vmmgrd 日志 | 如下虚拟机丢失 | **VM_LOST 汇总告警** |

## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| 状态长时间不变 | **先对 2 分钟周期**，再查 cloudmgrd 是否连续失败 | 看 `sync status failed` 与 `SyncFailedTimes` |
| 连续 3 次失败置 VM_OFFLINE | **是阈值不是即时判定** | 修 cloudmgrd/HCI 连通 |
| 客户端显示与实际不符 | **客户端只读 VDC 库副本** | 以 VDC `runtime_state` 为准 |
| 抢锁失败直接返回 | **并发保护，本轮跳过** | 等下个周期 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026090100043 | 2026-09-01 早上登录，第一次容易出现超时注销情况，第二次才登录上。非必现问题，超时登录自动注销后再次登录即可进入。 | 终端 `adesk-ec`（debian 瘦终端 5.9.8）输入事件看门狗存在设计缺陷：在资源列表页（spicecpid=-1）阶段，其 `NoDesktopTimeout=60s` 计时器的唯一重置机制 `hasInputEvent` 只由 inotifywait 直读 `/dev/input/` 的 evdev ACCESS 事件置位，而 GUI 页用户真实键鼠输入走 X11 事件、不触发 evdev 直读，导致用户操作无法重置  | 代码层修复（根本）**：`js/ui.js-347` — 在资源列表页（spicecpid==-1）阶段改由 X11 输入事件或其他可靠信号重置 `baseTime`，或在该阶段放宽/挂起 `NoDesktopTimeout` 判定，避免对 GUI 页用户真实操作不可见而误注销。参考历史案例 Q2025092400032 / Q2025042505000 / Q2026012200147 ；代码层加固（健壮性）**：`systemcal |
| Q2026090301786 | 虚拟机管理页面虚拟机在线但用户 00200045 不在线；用户称已接入虚拟机。 | 故障时段"虚拟机在线"为 agent 心跳状态，而"用户在线"字段（DB `vm_runtime.UserState`）依赖 spice 用户在线事件链路；该链路因虚拟机内 RVLAgent 启动失败（错误码 193，ERROR_BAD_EXE_FORMAT）长期失效，且 session_ng 无 00200045 会话登记，故页面呈现"虚拟机在线、用户不在线"。 - **根本原因**：两套独立数据源解耦——"虚拟机在线"=虚拟机内 A | 1：双数据源语义（根本原因）；2：RVLAgent 193（环境缺陷，H-E）；3：Administrator 登录账号（H-C）；4：显示器语义（可选产品改进，源自 Q2024061901741/Q2024122601142）；日志锚点：`vm_runtime.UserState`、`ERROR_BAD_EXE_FORMAT`；可靠度 70% |
| Q2026010801641 | 客户反馈桌面云591版本，有用户频繁出现时延高黑屏，平台上检查正常，对比用户出现的位置，不同账号接入同一个主机都有出现。客户自己的监测平台ping超融合服务器也有丢包告警。需要协助看下用户频繁黑屏退出今晚解决 | 1、客户端重连虚拟机，查询VDC失败时，VDC返回了虚拟机关机状态，导致触发关机一体化 | 1、修复VDC查询虚拟机状态失败时返回值，不返回虚拟机关机 |

## 六、排障步骤（平台侧）

1. **先确认版本分支**：`cat /sf/etc/appversion | head -1`，`>= 5.6.0` → 走本 HCI 分支（日志路径：`/sf/etc/appversion`）。
2. **先对同步周期（默认 2 分钟），再谈故障**：`journalctl -u vmmgrd --since "10 min ago" | grep -E "sync status (done|failed)"`，看本轮是否 done（日志路径：`journalctl -u vmmgrd`）。
3. **查失败计数**：`grep -E "SyncFailedTimes|VM_OFFLINE" /sf/log/cloudmgrd/log.log`，连续 3 次失败才置 `VM_OFFLINE`（日志路径：`/sf/log/cloudmgrd/log.log`）。
4. **修 cloudmgrd↔HCI 连通**：`systemctl status cloudmgrd`；`curl -sk https://<HCI>/...` 复测 openapi，下轮应 sync done（日志路径：`/sf/log/cloudmgrd/https.log`）。
5. **以 VDC 库为唯一权威**：查 VDC 库 `runtime_state` 表当前值（证据：VDC 库 `runtime_state`），不看客户端显示。

## 七、平台侧专有坑

- **控制台与客户端状态都只是 VDC 库副本**，不是权威。
- **同步是拉模型（2 分钟）**，状态没立刻变不等于故障。
- **`VM_OFFLINE` 需连续 3 次失败**，单次闪断不会置离线。

