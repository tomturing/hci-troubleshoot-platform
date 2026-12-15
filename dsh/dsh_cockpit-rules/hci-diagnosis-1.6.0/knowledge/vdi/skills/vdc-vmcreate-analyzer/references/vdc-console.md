# §7.7 vdc-vmcreate — VDC 平台侧知识

**本业务是 VDC 平台侧业务，与终端品牌/形态无关。** 终端只负责用浏览器打开控制台并发请求，
**不做任何业务判定**；排障证据全在 VDC 侧。

## 一、平台侧实现流程

派生/导入**整体流程几乎一样**，仅在调用接口与细节上有差异，全部由**控制台发起**：`PHP → vdiutil → vdictrl → cloudmgrd → HCI openapi`。**排障只需盯两个断点：vdictrl（VDC 内部）与 cloudmgrd（VDC → HCI）**。

```
console::资源管理界面保存（派生/导入）
  -> php::vdiutil -> vdc::vdictrl
  -> vdc::cloudmgrd（rpc）
  -> HCI::openapi（创建/导入虚拟机）
  -> 结果回传（VMP::vtplogd 写日志）-> 控制台进度推进
断点：vdictrl 内部错 / cloudmgrd 未收到 / https.log HCI 报错 / VMP 日志服务异常
```

## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `vdictrl` | vdc | journalctl -fu sangfor-vdictrl | **VDC 内部业务入口与错误源** |
| `cloudmgrd` | vdc | /sf/log/cloudmgrd/cloudmgrd.log | **是否收到 vdictrl 请求** |
| `cloudmgrd(https)` | vdc | /sf/log/cloudmgrd/https.log | **HCI openapi 返回的具体错误** |
| `vtplogd` | VMP | VMP 日志服务 | **任务日志与结果回传，异常会导致卡 0%** |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| journalctl -fu sangfor-vdictrl | 派生 / 导入 / error | **VDC 内部错误，重现即可拿到** |
| cloudmgrd.log | 收到请求 / vdictrl | **没收到 = vdictrl 内部问题或 gRPC 网络失败** |
| https.log | openapi / HCI / error | **收到请求后一定有答案，一般是 HCI 返回的错误** |
| VMP 日志 | 新建虚拟机 / 无更新 | **无新建日志 = 结果没回 VDC，查 vtplogd** |

## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| 派生/导入失败 | 先 `journalctl -fu sangfor-vdictrl` 重现 | 拿到报错后按 vdictrl/cloudmgrd/https 分层 |
| 进度条卡死（0%） | **VMP 日志服务异常或数据库脏数据** | VMP 重启 `vtplogd` 后重新派生；脏数据查案例 |
| 导入列表为空 | **匹配不到候选虚拟机** | 核对模板/个人盘加密/配置/关机四项 |
| 获取存储信息失败/无法识别的网络接口参数 | 一般是 **HCI 侧存储/网络问题** | 看 https.log 原始报错并找 HCI 确认 |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| 现象1-原因1 | 派生虚拟机失败 | 模板虚拟机的存储 ID 改变 | 修正模板存储关联后重新派生 |
| 现象1-原因3 | 提示无法识别的网络接口参数 | 桥接的交换机配置问题 | 检查/修正虚拟交换机配置 |
| 现象1-原因5 | 提示 java internal error，但 VMP 实际已创建成功 | 创建成功但回传失败 | 核对 VMP 实际状态，修复回传而非重复创建 |
| 现象1-原因9 | 派生失败 | VMP 管理口对端交换机聚合配置不正确，确认消息收不到 | 修正交换机聚合配置 |
| 现象2-原因1 | 派生卡在 0% | 数据库存在脏数据 | 清理脏数据（按案例处理） |
| 现象2-原因2 | 派生卡在 0% | VMP 日志服务异常，结果未回传 VDC | VMP 重启 `vtplogd` 后重新派生（不影响业务） |
| 现象3-原因1 | 导入虚拟机列表为空 | 待导入虚拟机开启个人盘而资源未开启 | 统一个人盘加密设置 |
| 现象3-原因2 | 导入虚拟机列表为空 | 待导入虚拟机与资源配置不同 | 对齐发布类型/加密/个人盘/运行与存储位置 |
| 24945 | 【aDesk】虚拟机导入关联无法找到用户 | 导入关联关系必须VDC存在该用户 | /sf/share/webui/html/svpn/vmmgt/vmManagerController.class.php 大概是262行位置左右， 注释下面的代码（一定要找到了） |
| 33266 | 【aDesk】模板误更新选择重启生效，但派生机未重启触发更新，需要阻止更新 | 误更新派生机将导致系统盘数据丢失 | 后台执行grep "template_update: yes" -rn /cfs/nodes查看满足误更新但未重启触发的可恢复的虚拟机。 2、到需要恢复虚拟机的存储目录下cd `get_vm_dir_by_vmid.pl vmid`，执行qemu-img info vm-disk-x.qcow2获取当前模板uuid |

## 六、排障步骤（平台侧）

1. 确认 VDC 与 VMP/HCI 连接状态正常，`vdictrl`、`cloudmgrd` 服务在跑。
2. 确认模板状态可派生（任务状态正常、新建/导入按钮不置灰）。
3. `journalctl -fu sangfor-vdictrl` 后**在控制台重新触发一次**，拿到报错。
4. 看 `/sf/log/cloudmgrd/cloudmgrd.log` 是否收到请求：没收到 → vdictrl 内部问题或 gRPC 网络（重试验证）。
5. 收到请求 → 看 `/sf/log/cloudmgrd/https.log` 对应时间点的 HCI 原始错误，找 HCI 确认。
6. 进度条卡死 → 查 VMP 是否产生新建虚拟机日志；无 → 重启 VMP `vtplogd` 后重新派生。
7. 导入列表为空 → 逐条核对：同一模板 / 个人盘加密一致 / 配置一致 / 虚拟机已关机。
8. 以上无法定位 → 导出黑匣子（日志中心 → 平台日志 → 服务日志）交研发。

## 七、平台侧专有坑

- **「导入列表为空」是匹配不到，不是故障**。
- **`https.log` 是唯一能看到 HCI 原始错误的地方**。
- **进度条卡死优先查 VMP `vtplogd`**，重启不影响业务。
- **「java internal error 但 VMP 已创建成功」是回传失败**，不要重复创建。
- **待导入虚拟机必须关机**，容易漏。

