# Windows 日志参考速查

> 此文件为 [SKILL.md](SKILL.md) 的补充参考。分析时按需查阅，不需要全部加载到上下文。

---

## 一、日志优先级速查（三读选文件用）

| 日志文件（模糊匹配） | 用途 | 关联场景 |
|---------------------|------|---------|
| `System.evtx` | 驱动/服务/蓝屏/网络/磁盘/电源 | **几乎所有问题先看** |
| `Application.evtx` | 程序崩溃/.NET/WER | 崩溃、蓝屏后分析 |
| `Security.evtx` | 登录/注销/凭据/审计 | 登录、权限、RDP 连接 |
| `*TerminalServices-LocalSessionManager*` | RDP 会话状态 | RDP 断连 |
| `*TerminalServices-RemoteConnectionManager*` | RDP 连接流程/失败原因 | RDP 连接失败 |
| `*RemoteDesktopServices-RdpCoreTS*` | RDP 协议层 | RDP 性能/连接错误 |
| `*DNS-Client*` / `*Dhcp-Client*` | DNS 解析 / DHCP | 网络不通 |
| `*NetworkProfile*` / `*NlaSvc*` | 网络状态感知 | 网络断开/切换 |
| `*Firewall*` | 防火墙阻止/允许 | 端口不通 |
| `*SMBClient*` / `*SMBServer*` | 文件共享 | 共享文件夹不通 |
| `*Kernel-Power*` / `*Kernel-WHEA*` | 电源状态 / 硬件错误 | 蓝屏、意外关机 |
| `*Kernel-PnP*` / `*Kernel-Boot*` | 设备检测 / 启动过程 | 硬件识别、启动慢 |
| `*TaskScheduler*` | 计划任务 | 定时任务失败 |
| `*Winlogon*` / `*User Profile Service*` | 登录/注销 / 配置文件 | 登录问题 |
| `*Ntfs*` / `*Disk*` | 文件系统 / 磁盘 | 磁盘错误 |
| `*Resource-Exhaustion*` / `*Diagnostics-Performance*` | 资源耗尽 / 性能诊断 | 系统卡慢 |
| `Setup.evtx` | Windows 更新安装 | 更新失败 |
| `*WMI-Activity*` / `*PowerShell*` | WMI 调用 / 脚本执行 | 性能/安全审计 |
| `*CodeIntegrity*` / `*AppLocker*` | 代码完整性 / 应用控制 | 驱动/程序被阻止 |
| `*PrintService*` | 打印服务 | 打印机问题 |
| `*Windows Defender*` | 病毒扫描/威胁检测 | 安全事件 |
| `*WindowsUpdate*` | 更新安装详情 | 重启原因分析 |

---

## 二、System 日志 Event ID 速查

| ID | 含义 | 排障要点 |
|----|------|---------|
| 12 | 操作系统启动 | 启动时间戳 |
| 13 | 操作系统正在关机 | 关机时间戳 |
| 41 | 系统意外关机（蓝屏/断电） | BugcheckCode、PowerButtonTimestamp；必须看前一次启动的最后事件 |
| 1001 | BugCheck 蓝屏详情 | BugCheckCode 直接指向蓝屏类型，含参数 1-4 |
| 1074 | 关机/重启原因 | 记录发起进程、用户、Reason Code（详见第七节） |
| 2004 | 低虚拟内存警告 | 仅记录有无，不展开分析 |
| 6005 | 事件日志服务启动 = 系统启动 | 启动时间 |
| 6006 | 事件日志服务停止 = 干净关机 | 关机时间 |
| 6008 | 上次关机是意外的 | 每次启动时写入，12 小时内才有分析价值 |
| 6009 | 启动时 OS 版本信息 | OS Build |
| 6013 | 系统运行时间 | 运行秒数 |
| 7000-7040 | 服务控制事件 | 7031/7034=意外终止，7000=启动超时，7009=服务无响应 |
| 7040 | 服务启动类型变更 | 关机前 5 分钟出现需关注 |
| 7045 | 新服务/驱动安装 | 关机前 5 分钟出现需关注 |
| 7/11/15/50/51/52/55/57/129/153 | 磁盘/存储错误 | 关注磁盘编号和错误类型 |
| 10400 | 网络接口状态变更 | 区分"连接"还是"断开" |
| 4199 | TCP/IP 网络错误 | 含具体错误码 |
| 5152/5156/5157 | WFP 阻止/允许 | 防火墙层面事件 |
| 19/20/24/25/31/34/35/37/43 | Windows Update | 37=安装失败含错误码 |
| 27 | 网卡链路断开 | 物理层断连，RDP 断连常见根因 |
| 37/219 | 驱动加载错误 | 219=驱动加载后崩溃 |
| 20001/20002 | 设备安装 | 驱动安装部署状态 |

---

## 三、Application 日志 Event ID 速查

| ID | 含义 | 排障要点 |
|----|------|---------|
| 1000 | 应用程序崩溃 | 异常码 0xC0000005=访问违例；0xC0000374=堆损坏；含 Faulting Module |
| 1001 | Windows 错误报告 (WER) | Bucket ID 可用于查询已知问题 |
| 1002 | 应用程序挂起 (Hang) | 含挂起时长和签名 |
| 1026 | .NET 运行时崩溃 | 含异常类型和堆栈摘要 |
| 5000 | .NET Runtime 错误 | 含 CLR 版本和错误详情 |
| 8198 | 许可证激活失败 | SPP 激活相关 |
| 8210 | 宽限期结束/许可证到期 | 系统可能未激活 |
| 12288 | 软件安装完成 | MSI 安装 |

---

## 四、Security 日志 Event ID 速查

| ID | 含义 | 排障要点 |
|----|------|---------|
| 4624 | 登录成功 | 登录类型 2=交互式, 3=网络, 10=远程交互式(RDP), 7=解锁 |
| 4625 | 登录失败 | 状态码 0xC000006A=错误密码, 0xC0000071=密码过期, 0xC0000234=账户锁定 |
| 4634/4647 | 注销 | 4647=用户主动注销 |
| 4740 | 账户锁定 | 含锁定来源计算机名 |
| 4771/4776 | Kerberos/凭据验证失败 | 域环境认证失败 |

---

## 五、Windows Update Event ID 速查

| Event ID | 含义 |
|----------|------|
| 19 | 更新安装成功 |
| 20 | 更新安装失败 |
| 31 | 等待重启 |
| 41 | 安装完成，需重启 |
| 43 | 重启后更新处理完成 |

---

## 六、SPP 激活 Event ID 速查

| Event ID | 含义 |
|----------|------|
| 8198 | 许可证激活失败 |
| 8210 | 宽限期结束/许可证到期 |

---

## 七、1074 关机原因码完整表

| Reason Code | 触发场景 | 典型进程 | 归类 |
|-------------|---------|---------|------|
| `0x80020010` | Windows Update 计划重启 | MusNotificationUx.exe | 软件触发 |
| `0x80020021` | Windows 功能/角色安装或卸载 | wsmprovhost.exe, TrustedInstaller.exe | 软件触发 |
| `0x84020004` | 系统设置更改需要重启 | systempropertiesadvanced.exe | 软件触发 |
| `0x80010000` | 应用程序触发的重启 | wuauclt.exe | 软件触发 |
| `0x800000ff` | shutdown.exe 命令或脚本重启 | shutdown.exe | 用户手动 |
| `0xA0020010` | 硬件维护触发 | — | 软件触发 |
| `0x80000000` | 操作系统触发的重启 | svchost.exe (UpdateOrchestrator) | 软件触发 |
| `0x0` | 手动重启（开始菜单） | Explorer.exe | 用户手动 |
| `0x500ff` | winlogon.exe 发起（已知 Bug，忽略） | winlogon.exe | 忽略 |

> 手动关机 (Start → Shutdown) 会产生两条 1074：第一条是正确原因码，第二条 winlogon.exe 的 `0x500ff` 是微软已知 Bug，忽略。

---

## 八、windebug 日志按需速查

**仅在命中对应故障类型时读取，不遍历全部：**

| 故障类型 | 读取日志 | 编码 | 分析要点 |
|---------|---------|------|---------|
| 1074 `0x80020021` / TrustedInstaller / wsmprovhost | NetSetup.LOG | UTF-8/ANSI | 提取 `NetpDoDomainJoin` / `NetpJoinWorkgroup` 操作时间和结果 |
| 1074 `0x84020004` / systempropertiesadvanced | NetSetup.LOG | UTF-8/ANSI | 确认是否有计算机名变更 `NetpValidateName` |
| Windows Update Event 41/31 | mrt.log | UTF-16 LE | 提取 MRT 扫描时间，验证是否与 Windows Update 时间线吻合 |
| 7045 新驱动 / 1001 蓝屏驱动相关 | setupapi.dev.log | UTF-8/ANSI | 提取最近安装的驱动信息，与事件交叉印证 |
| Windows Update 信息不完整 | CBS.log / DISM.log | UTF-8/ANSI | 补充更新安装详情 |

---

## 九、常见问题 → 优先日志映射

| 问题类型 | 前 3 个应读的日志 | 关键验证点 |
|----------|-------------------|-----------|
| 蓝屏/BSoD | System, Application, *Kernel-Power*/*WHEA* | 先蓝屏还是先电源异常？第三方驱动签名？ |
| 意外重启 | System(1074/41/6006), Application, *WindowsUpdate* | 谁发起的关机（1074）？意外掉电（41）？更新触发？ |
| RDP 断连 | *TerminalServices*, *RCM*, System | 会话断开还是连接超时？同步网络状态变更？ |
| 程序崩溃 | Application, System | 哪个模块崩溃？同时间有没有服务/系统级事件？ |
| 服务无法启动 | System, Application | 依赖服务未就绪？超时？进程本身崩溃？ |
| 登录失败 | Security, System, *Winlogon* | 凭据错误还是账户锁定？网络认证可达？ |
| 网络断开 | System, *DNS*, *Dhcp*/NetworkProfile | 物理链路断开？DHCP 过期？DNS 失效？ |
| 磁盘错误 | System, *Ntfs*, Application | 文件系统损坏还是物理故障？影响哪个卷？ |
| 更新失败 | System, Setup | 下载失败还是安装失败？具体错误码？ |
| 系统卡慢 | System, *Resource-Exhaustion*, *Diagnostics-Performance* | 资源耗尽告警？启动/关机耗时分布？ |
| 计划任务失败 | *TaskScheduler*, Application, System | 任务启动失败还是运行中程序崩溃？ |
| 共享文件夹不通 | *SMBClient*, *SMBServer*, *Firewall* | 认证失败？连接超时？防火墙拦截？ |
| 打印机问题 | *PrintService*, System | 驱动问题还是服务未运行？ |
| 硬件不识别 | *Kernel-PnP*, System, *DeviceSetupManager* | 驱动未安装？加载失败？设备本身故障？ |
