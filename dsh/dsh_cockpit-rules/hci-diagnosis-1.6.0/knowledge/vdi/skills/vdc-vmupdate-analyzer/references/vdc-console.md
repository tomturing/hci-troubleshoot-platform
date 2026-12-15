# §7.4 vdc-vmupdate — VDC 平台侧知识

**本业务是 VDC 平台侧业务，与终端品牌/形态无关。** 终端只负责用浏览器打开控制台并发请求，
**不做任何业务判定**；排障证据全在 VDC 侧。

## 一、平台侧实现流程

模板列表/版本/详情/活动镜像由 **VDC `tplmgrd` 的四个 cron 各自拉取**，管理员在控制台看到的只是本地库缓存。**终端不产生任何同步日志**，取证全部在 VDC `tplmgrd`。**模板增删改走 `taskd` 异步任务**，与 cron 同步是两条路径。

```
vdc::tplmgrd 四个 cron（模板本体 / 版本 / 详情 / 活动镜像）
  -> util.TryLock（TTL = 周期 - 1s，集群内单节点执行）
  -> vdc::cloudmgrd 取数据 -> 写本地库与缓存
  -> 另有消息触发路径：ReceiveMsgOf* 置 runFlag -> msgTrigger 轮询（**不取锁**）
```

## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `tplmgrd` | vdc | VDC tplmgrd 日志 | **四个 cron 同步与消息触发** |
| `cloudmgrd` | vdc | VDC cloudmgrd 日志 | **数据源** |
| `taskd` | vdc | VDC taskd 日志 | **模板增删改异步任务（与同步无关）** |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| VDC tplmgrd 日志 | cron sync tpl start | 本轮真的跑了 |
| VDC tplmgrd 日志 | try lock failed / already running in | 拿锁出错（WARN） |
| VDC tplmgrd 日志 | 4040001 | **cloudmgrd 不可用** |
| VDC tplmgrd 日志 | msg trigger sync tpl start | **消息触发路径（DEBUG）** |

## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| 模板列表空但无 4040001 | **可能走消息触发路径（不取锁）** | 看 `msg trigger sync tpl start`（DEBUG） |
| `4040001` | **cloudmgrd 不可用** | 先修 cloudmgrd |
| `try lock failed` | **WARN，拿锁失败本轮跳过** | 等下个周期或查锁持有者 |
| 操作被拒（4040114 等） | **业务约束** | 按前提处理（关机/单磁盘等） |
| 创建卡住 | **属 `taskd`，与 cron 同步无关** | 查 taskd 任务链 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026082801110 | VDC 控制台"更新虚拟机模板"报错"VTP平台数据异常" | HCI VDI 集群（vtpID:2，184.41.63.130）上一台模板更新（08-27 00:47）克隆生成的基镜像 `41b8b7526cb44df0a6d3982fa00dfacd` 长期处于 `UNAVAILABLE` 状态，并在 15:02 被 VDC 从 ImageSql/convert 管控列表剔除，造成 VDC 与 HCI 基镜像数据不一致。用户 15:22 对该模板发起更新时，VTP 数据校验（cloudmgrd  | HCI 侧核查修复异常基镜像**（首要）：在 vtpID:2（184.41.63.130）核查克隆基镜像 `41b8b7526cb44df0a6d3982fa00dfacd` 实际数据是否完整可用；若可恢复则修复使其 AVAILABLE，并触发 VDC 重新扫描/同步 tpl_detail，使 VDC ImageSql 与 HCI 基镜像一致（参考 Q2025011700258）。；重建基镜像数据**：若镜像数据已损坏无法恢复，删除该异 |
| Q2026090801510 | 客户在 VDC 更新模板并对虚拟机重启电源后，VC 虚拟机管理内"当前版本"长时间显示"当前实际运行版本为v40，开机或重启后生效为v41"；虚拟机内实际已获取到新装软件，直到约 18 点（15:44 后约 2 小时 20 分）未做任何操作再次查看才显示为 v41。 | VDC"当前版本"（VM_TplVerRunning）属于"版本生效门控"型字段，其刷新依赖虚拟机磁盘基镜像实际切换/开机进入 POWERD_ON 态（powermgr.go）或重启任务成功（tplversion_apply.go）或 30s DiskCache 生效；木板 v41 于 15:44 创建、15:48 应用，VM 于 16:27 开机读到新镜像，版本最终正确显示 v41，无功能故障。 - **根本原因**：在大规模批量升级 | 1：根因：生效门控/展示时序延迟；2：根因：大规模批量升级分批处理；3：根因：批处理/门控刷新节奏；4：根因：证据缺口；日志锚点：`POWERD_ON`、`C260127182`；可靠度 60% |
| 2026070600025 | 终端配置启用修改配置需要验证码，注销客户端后会弹出需要验证码弹框（实际不应该弹框） | 注销客户端回到登录页时，login.js 的 initPage 会调用 window.taskbar.sysModshowRefresh() 重新加载系统设置弹窗内容，触发 getPolicyforSys 查询修改配置是否需要密码，导致密码弹窗误弹 | 1. getPolicyforSys 中增加判断：如果系统设置弹窗（#sysSettingModal）未显示，直接 return，不弹密码框。 2. login.js 中移除 initPage 里不必要的 window.taskbar.sysModshowRefresh() 调用，避免页面初始化时刷新系统设置内容。 3… |
| 13346 | 替换主机，新主机内存大于等于1T报错 | 前端判断新旧主机内存大小的逻辑存在缺陷 | 联系技术支持出补丁包参考 <a href=" target="_blank"> |

## 六、排障步骤（平台侧）

1. 按症状锁定是哪个 cron（列表 / 详情 / 版本 / 活动镜像）。
2. **取证转 VDC `tplmgrd` 日志**，确认本轮是否真的跑了。
3. 无日志时考虑消息触发路径（DEBUG 级）。
4. 创建卡住转 `taskd`，不要追 cron。

## 七、平台侧专有坑

- **本业务无终端维度**，在终端日志里找同步记录必然一无所获。
- **`try lock failed` 是 WARN**，只筛 ERROR 会漏。
- **创建卡住属 `taskd`**，与 cron 同步无关。

