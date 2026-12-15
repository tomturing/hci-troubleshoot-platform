# §5.10 vdesk-diskmap — VDC 磁盘映射策略控制面（`vdc`）服务端知识

## 一、服务端在链路中的角色

VDC 下发**磁盘映射策略**（哪些本地盘可映射、是否启用）。**终端侧的「选盘」完全受策略约束**——策略不允许的盘不会进入通道，此时虚拟机侧各层都正常但「看不到盘」。**VDC 不承载磁盘数据面**。VDC 分册未单列磁盘映射策略章节。

## 二、相关进程

| 进程 | 日志文件 |
| --- | --- |
| `policymgrd` | VDC 日志族 |

## 三、相关接口 / servlet

| 接口 | 含义 |
|---|---|
| `61080（gRPC）/ 61081（gateway）` | policymgrd 策略同步；**本业务不经 8870**（8870 是 tcmgrd 与 tcmgrutil 的瘦终端管理端口，与 VDC 策略无关） |

## 四、平台侧配置（排查时要核对的项）

- 磁盘映射开关与可映射盘范围
- 标准存储设备（U 盘）建议用磁盘重定向策略而非 USB 白名单

## 五、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| （无磁盘数据面日志） | — | VDC 只下发策略 |



## 六、排障要点

- 确认磁盘映射策略开启且包含目标盘。
- U 盘场景确认走的是磁盘重定向策略。

## 七、平台分诊历史案例（`vdc平台`/`vmp平台`/`hci平台` 提单）

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026090401463 | VDC（10.184.84.12，director 节点）`/sf/log` 磁盘分区反复打满至 100%，触发 VDC-20000003（>80%）磁盘告警；告警系统反复清空 >512MB 的 svpnlog tgz 导出包，导出又回填，形成告警循环。 | `/sf/log`（`/dev/vda7`，9.8G）被 daemon 31 天未压缩的 `.sq3/.sq3.1` 日库占去 5.5G（56%），叠加 svpnlog 导出 tgz（1.1G 级）瞬时落盘即冲顶 100%。 - **根本原因**：`rotate_sqlite_log.sh`（Build20250318）**缺少压缩归档步骤**——本版本代码中 `compress`/`gzip` 出现次数为 0，过期日库按架构应压缩为  | 1：根因-压缩缺失；2：加重因素-tcmgrd 量大；3：触发条件-svpnlog 落盘；4：触发条件-告警循环（应急）；日志锚点：`/sf/log`、`/dev/vda7`、`.sq3/.sq3.1`、`rotate_sqlite_log.sh`；可靠度 95% |
| Q2026090800294 | VDC 上软件分发切换版本失败，界面报错"切换软件库版本失败，挂载磁盘失败，找不到对应的虚拟机" | vmmgrd 按 `vdc_vm_id` 在 VM 表（HCI 同步缓存 model.VM）`QueryByIDs` 查无目标虚拟机，命中 vm==nil 分支返回 `NotFoundVM`（"找不到对应的虚拟机"），被 appstackmgrd 包装为 `PlugDiskFailed`（"挂载磁盘失败"）透传给界面。 - **根本原因**：`appstack_assign_info` 关联表残留已删除 VM 的关联记录，删除虚拟机时未 | 1：根因（关联表脏数据）；2：根因（删除流程未清理关联）；3：旁证（P1 同步异常）；日志锚点：`vdc_vm_id`、`appstack_assign_info`、`assigner_vm_assign.go`、`Q2025032000513`；可靠度 65% |
| Q2026091400539 | FSLogix 策略不生效，登录虚拟机之后查看注册表，fslogix 策略没生效，磁盘也没有创建 | 虚拟机 SYSTEM 上下文访问共享 `\\sxftest.com\fslogix` 失败（SMB NTSTATUS 0x80090305；事件 30810/30812 无权限），FSLogix 无法写日志目录 `\\sxftest.com\fslogix\fslogixlog\`，也无法创建 Profile VHD。 - **根本原因**：机器账户 DESKTOP-9L95VRO$ 到域控制器 `\\WIN-P19GL8602IG.s | 1：根本原因（Netlogon 安全通道失效）；2：根本原因（DNS 解析失败）；3：直接原因（共享与 ACL）；4：次要因素（本地非域账号）；5：验证闭环；日志锚点：`\\sxftest.com\fslogix`、`0x80090305`、`\\sxftest.com\fslogix\fslogixlog\`、`DESKTOP`；可靠度 80% |
| Q2026091500862 | HCI 升级之后，部分虚拟机反馈 D 盘访问不到、桌面进不去；伴 rvlagent 异常转储文件（`rvlagent_exception.bak.dmp`） | 核心结论：高度倾向候选 B，但未完全定论（需补客户端/VDC 侧与 09-14 当期 dump 实锤）。** 定点补充验证（3.6）已从现有日志将 H1/H3/H4 三条候选故障假设弱化： - **候选 A（Dump 早期支持，现已显著弱化）** - 直接原因：磁盘映射 SPICE DVC 动态通道建立失败（`start dynamic channel failed`）+ vdshell 创建失败（`OpenProcess err87` | 1：候选A（H2）；2：候选B（H1）；3：候选A/候选B（H4）；4：候选A/候选B（H3）；5：候选A（若确认时序缺陷）；6：候选B（高度倾向，若现场确认无真实故障）；日志锚点：`start dynamic channel failed`、`OpenProcess err87`、`Q2025120800737`、`Q2026010901395`；可靠度 42% |
| Q2026091501633 | VDC 平台触发告警「最近五分钟磁盘IO使用率大于90%」（告警码 VDC-20000004），共 2 次 firing / 2 次 resolved；告警内容未指明涉事磁盘设备（`alarm_object` 为空）。 | 分层表述，禁止把"某 API 返回错误码 X"本身作为根因——必须回答"什么条件导致它返回 X"。 - **直接原因**：VDC 虚拟盘 `vda` 的设备 IO 队列在 15:14–16:21 长时间处于非空状态（`%util` 持续达 100%，`svctm` 抬升至 222.22ms 乃至 2000ms 级），使 `rate(node_disk_io_time_seconds_total[5m])*100` 连续超过 90% 并满 | 1：主选根因 A（宿主存储侧退化）；2：次要候选 B（guest 内核态小块随机 IO）；3：放大因素（告警规则口径缺陷）；4：放大因素（告警降噪）；5：历史案例复用纠偏；日志锚点：` 的设备 IO 队列在 15:14–16:21 长时间处于非空状态（`、` 持续达 100%`、` 抬升至 222.22ms 乃至 2000ms 级），使 `、` 连续超过 90% 并满足 `；可靠度 67% |
| Q2026091800480 | 池模式 2D 加域场景配置 UPM，用户登录后看不到个人盘，UPM 报警"检测到配置重定向功能异常（获取个人盘信息失败）"，此电脑/磁盘管理均不可见，HCI 显示个人盘"正在使用"。 | 池模式 UPM 以固定 60s 超时（`GET_PERSONAL_DISK_INFO_TIME_OUT=60000`，UpmEnvPrepare.cpp 硬编码）等待"个人盘到达事件"（`Global\PersonalDiskEvent`，仅 VDAgent 启动扫描一次性置位，DiskMgrThread.cpp）；本次个人盘由 VDC/HCI 于 11:27 才挂载并下发 `APS_MOUNT_PERSONAL_DISK`，晚于 11 | 1：段A 缺陷②（无重试/超时误判）；2：段B（平台挂载迟到）；3：段A 缺陷①③（事件一次性置位/通知无补偿）；4：段A 缺陷②（运营缓解）；5：数据口径（用户/时间）；日志锚点：`GET_PERSONAL_DISK_INFO_TIME_OUT=60000`、`UpmEnvPrepare.cpp`、`Global\PersonalDiskEvent`、`DiskMgrThread.cpp`；可靠度 段A |
| Q2026091800480-1 | 用户 `1107369` 接入虚拟机 `FAA-E3-0057`（09-18 10:04 左右），退出后重新接入，个人盘 `FAA-E3-_磁盘BG85z1YC` 未释放无法挂载。 | 用户重连新 VM 827 时，池模式个人盘（id618/vdisk619）的 `MountDisk` 动作 5 分钟超时（6040023 任务已超时），随后挂载成功通知也失败（7040058），个人盘始终未挂载成功。 - **根本原因**：① 池模式个人盘释放时的分布式锁失败未做容错——`OnDesktopPowerdown`（event_desktop.go）Lock 失败即静默跳过解绑/回池，导致个人盘释放路径中断；② 挂载接口"异 | 1：根因①（释放锁失败无容错）；2：根因②（挂载假成功掩盖失败）；3：根因②（失败无回滚）；4：根因①（锁竞争）；5：根因①/②（放大因子，方案选择）；日志锚点：`Mounter.Mount`、`getAndMountPoolPersonalDisk ok`、`desktopd_associator_relation_lock_<id>`、`VM_UPM_EXCEPTION`；可靠度 80% |
| Q2026091801317 | 登录纳管工作站后，所有本地磁盘被隐藏了（本地固定盘 C/D 消失） | sdxshell（pid 5520）在 09-20 15:58:05 解析 VDC 下发策略得到 `bHideLocalDisk=1`，经 `HideLocalDiskAsStratrgy`（HideLocalDisk.cpp）枚举工作站 DRIVE_FIXED 盘 C/D（dwVal=0xC）并通过 IPC 交由 xassist 写 Explorer 注册表（`NoDrives/NoViewOnDrive`）完成隐藏。 - **根本原 | 1：根因 1；2：根因 1；3：双 Analyzer 排除项（H4/H5，防止误用历史案例）；4：待人工复核闸口；日志锚点：`bHideLocalDisk=1`、`HideLocalDisk.cpp`、`DRIVE_FIXED`、`NoDrives/NoViewOnDrive`；可靠度 95% |
| Q2026092000238-596R1 | 一次性派发 500 台虚拟机，VDC 显示成功 229 台、失败 271 台；实际上 500 台虚拟机已在 HCI 上全部派生出来，两侧记录不一致，需排查原因 | 直接原因**[已确认]：VDC 回写一致性缺陷——`CreateVmsByImage`（image_createvms.go）在 createvm 请求以连接层 EOF（8040016）失败时，对整批 `processFeautreInputs`（HCIBATCHLIMIT=90 台）`appendCreateVmsErrResult` 标失败并直接 return，**无任何向 HCI 实建回查/对账**，把已成功建出的 VM 标记为失 | 1：根因：VDC 回写缺陷（直接原因，次责）；2：根因：QueryOplogsTasksResult 单次错误不重试（潜伏缺陷，本次未触发）；3：根因：HCI/VTP 侧触发（主责，待验证）；4：根因：批量高负载加重（次责）；5：根因：可观测性；日志锚点：`processFeautreInputs`、`appendCreateVmsErrResult`、`Q2026091500901`、`8040016 = VTP 接口请求失败`；可靠 |
| Q2026100100131 | 虚拟机开机登录后欢迎界面或进入桌面后卡死（虚拟机无响应/画面冻结），卡死窗口约 14:42:56~15:18:57 | vdmonitor 两次 OnSvcDeadLock（14:44:59/14:48:02）判定 VDAgent/VDFileGuard/SRAPSrv 三服务（状态 4=RUNNING 但心跳无响应）dead，`TerminateProcess` 失败后 retry 30，对整栈服务两波强制重建（14:49:41 / 15:17:41）——这是底层磁盘 IO 停摆的**下游反应**，表现为登录/桌面阶段卡死。 - **根本原因**：** | 1：根因 1/2（fastIO 存储 IO 阻塞）；2：根因 1/2（fastIO 缺陷）；3：根因 1/2（驱动版本）；4：根因（闭环证据缺口）；5：触发条件（H5 并列候选）；日志锚点：`RUNNING`、`PENDING`、`fastIO`、`viostor`；可靠度 83%**——语义限定为"**fastI |