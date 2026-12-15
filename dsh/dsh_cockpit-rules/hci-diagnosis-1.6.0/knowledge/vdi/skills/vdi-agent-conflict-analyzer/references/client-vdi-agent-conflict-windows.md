# §4.13 vdi-agent-conflict — Windows 客户端（`windows`）端知识

## 一、本端实现流程

**现象固化 → checkenv → 停全部 agent 服务复测 → 逐个恢复定位 → 按权限/注入/渲染定类 → 关视觉效果验证 → 定责处置**

```
third-party app abnormal
 -> checkenv (deps/perm/env)
 -> stop ALL agent services -> retest
     ├─ still abnormal -> agent UNRELATED (third-party/env)
     └─ recovered -> agent RELATED -> restore one by one -> locate component
 -> classify: permission / injection / render
```



## 二、相关进程（名称 / 代码目录 / 日志文件 / 职责）

| 进程 | 代码目录 | 日志文件 | 职责 |
|---|---|---|---|
| `vdinit` | 虚拟机内 | C:\sflogs\agent | **启动链源头，异常会连带插件** |
| `vdshell` | 虚拟机内 | C:\sflogs\agent | 启动链中间层 |
| `checkenv` | 排障工具 | - | **轻量体检：依赖/权限/环境** |
| `procmon/windbg` | 排障工具 | - | 二分后仍无法定位时才用 |

## 三、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| agent 日志 | vdinit / vdshell / plugin | **启动链与插件加载状态** |
| checkenv 输出 | depend / permission / env | 依赖/权限/环境体检结论 |
| Windows 事件日志 | AppLocker / UAC / 拒绝访问 | **权限拦截的判据** |


### 代码命中的关键日志

`依据` 列 **kw** 表示流程文档的检索关键字与源码字面量一致，可直接 grep；**dir** 表示取自该业务模块目录。

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
|  | `dependence:%s` | src-grep | `wins/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppFastio/vtp-windows-modules-update/windows_build/CompareEditionsLib/CompareEditionsLib/ModuleTwo.cpp` |
|  | `Other LSPs are dependent on this one!` | src-grep | `wins/x86/vRemoteApp/vRemoteAppServer/RemoteAppNetAccCntl/lspinst_del.cpp` |
|  | `when getcurost dpi, the current runtime is vm.` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SfSpiceSession/windows/platform.cpp` |
|  | `when getcurost dpi, the current runtime is pc.` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SfSpiceSession/windows/platform.cpp` |
|  | `gbl current state not running ,stopped it` | src-grep | `wins/linux-vmp-server/srap/srapworker/stream_controller.c` |
|  | `gbl write to rdp now, and peer_buf_remain %d. %s  will stop_read from srap %d` | src-grep | `wins/linux-vmp-server/srap/srapworker/stream_controller.c` |
|  | `***Service stopped***` | src-grep | `wins/TCI/SRTool/SRMonitor/SRMonitor.cpp` |
|  | `tsmf_dummy_stop` | src-grep | `wins/xcross/spice/libspice_nvc/mmr/tsmf_player/dummy/tsmf_backend_dummy.c` |
|  | `on stopped` | src-grep | `wins/xcross/spice/libspice_nvc/mmr/tsmf_player/tsmf_player.c` |
|  | `[player state] stopped` | src-grep | `wins/xcross/spice/libspice_nvc/mmr/tsmf_player/tsmf_player.c` |

### 代码命中的异常日志

| 级别 | 日志内容（源码字面量） | 依据 | 代码位置 |
|---|---|---|---|
|  | `failed to add stop msg to notify list` | src-grep | `wins/xcross/spice/libspice_nvc/mmr/tsmf_player/tsmf_player.c` |
|  | `[StopSuperService]ControlService stop fail,er:%d` | src-grep | `wins/x86/SangforPromote/PromoteAction.cpp` |
|  | `GetTwfid failed, stop to load libxdeskdvc` | src-grep | `wins/x86/vRemoteApp/vRemoteAppClient/SBCSession/windows/dvc/plugin.cpp` |
|  | `Timeout waiting for service to stop` | src-grep | `wins/x86/vRemoteApp/vDesktopServ/RVLAgent/vdservice/vdservice.cpp` |
|  | `RegisterServiceCtrlHandler failed. RVLService will be stopped.` | src-grep | `wins/x86/vRemoteApp/vDesktopServ/RVLAgent/vdservice/vdservice.cpp` |
|  | `WTSGetActiveConsoleSessionId() failed. RVLService will be stopped.` | src-grep | `wins/x86/vRemoteApp/vDesktopServ/RVLAgent/vdservice/vdservice.cpp` |
|  | `check failed in 2 minute, pop dialog and stop check` | src-grep | `wins/x86/vRemoteApp/vDesktopServ/RVLAgent/vdagent/storage_security.cpp` |
|  | `CreateFile SangforVMice failed, mouse move simulate stop, gle %d` | src-grep | `wins/x86/vRemoteApp/vDesktopServ/RVLAgent/vdagent/vdagent.cpp` |
|  | `GetLastInputInfo failed, mouse move simulate stop, gle %d` | src-grep | `wins/x86/vRemoteApp/vDesktopServ/RVLAgent/vdagent/vdagent.cpp` |
|  | `cannot find CDOpti wnd, notify client stop send real time net info` | src-grep | `wins/x86/vRemoteApp/vDesktopServ/RVLAgent/vdagent/vdagent.cpp` |
|  | `[DOMAIN] wait thread failed,try terminate to stop join domain thread.` | src-grep | `wins/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppAgent/JoinADThread.cpp` |
|  | `[disk]Failed to stop disk manager thread.` | src-grep | `wins/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppAgent/DiskMgrThread.cpp` |
|  | `stop %s service is failed!` | src-grep | `wins/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppFastio/p2v/windows/include/util.cpp` |
|  | `server '%s',is stopping,ip '%s' refused` | src-grep | `wins/x86/vRemoteApp/vRemoteAppServer/SfRemoteAppFastio/p2v/windows/include/p2vlm/msgutil.cpp` |

## 四、错误日志

| 关键字 | 含义 | 处理 |
|---|---|---|
| 停 agent 后软件仍异常 | **agent 无关** | 转第三方兼容或环境方向 |
| 停 agent 后恢复 | **agent 相关** | 逐个恢复服务定位组件 |
| 拒绝访问 / AppLocker 阻止 | **权限拦截** | 加白/放宽策略，确认客户安全基线允许 |
| 输入法/截图/录屏异常、软件崩溃 | **注入/钩子冲突** | 定位注入方，给第三方白名单或改用兼容模式 |
| 花屏/D3D 相关崩溃 | **渲染 DLL 顺序冲突** | 确认图形库版本，必要时用 windbg 看加载顺序 |
| 卡顿/闪烁 | 可能是视觉效果优化项 | **先关闭 Windows 视觉效果里的 VDI 优化项复测** |

## 五、历史案例

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| 34634 | 【aDesk】Windows运维问题之BS架构的HIS系统使用过程中出现一直刷新抖屏闪屏的现象 | HIS系统自身与IE8的兼容性问题 | 使用Win7 + IE11的方法，Win7默认是IE8，IE11的离线安装方法如下： 下载附件补丁，解压按照此安装顺序安装。 IE11离线安装补丁包.rar ( 76.92M ) |
| 33665 | 【aDesk】微步杀软限制，导致谷歌浏览器打开失败 | 微步策略卸载了虚拟机里面打开谷歌浏览器 | 微步调整策略 |
| 13565 | 【aDesk】creo在模板和模板克隆中正常，派生的虚拟机中闪退 | creo第三方插件不支持中文计算机名 | vdc上设置所有资源计算机名不带有中文即可 |
| 27202 | 【aDesk】极域教学场景，PS软件打开异常 | 极域文件过滤驱动的影响，需要找极域厂商解决 | 极域文件过滤驱动的影响，需要找极域厂商解决 |
| 12426 | 【VDI】大量win7/win10虚拟机出现频繁弹出cmd.exe窗口并闪退 | 企业微信WXWORK.exe拉起的cmd.exe | 退出企业微信客户端后未检测到CMD窗口拉起现象。2、通过模板更新企业微信后测试使用正常 |
| 37273 | 【aDesk】keil uVision5软件启动后立马闪退 | Keil的最近项目注册表损坏，程序启动过程中读取异常直接崩溃 | 参考有效排查步骤，清除Keil的最近项目注册表后恢复 |
| 23394 | 【aDesk】软件打开闪退 | Windows优化工具把Power Service服务关闭导致 | 手动开启Power Service服务或者是不优化这一项 |
| 11038 | 【aDesk】VDI客户端兼容性问题之影响McAfee病毒库更新 | SangforTCP组件与依赖自身LSP服务的第三方软件存在冲突 | 551正式版无VDI客户端相关补丁可以打上下面补丁(如果无法确认可以联系研发确认)https://pan.sangfor.com/index.html#doc/enterprise/6596052、升级到5.5.6版本 |
| 24362 | 【VDHook】556版本，VDHook会注入msiexec.exe进程，导致msi安装程序异常 | VDHook注入msiexec，导致某些场景下msi安装程序运行异常 | 将msiexec.exe从VDHook注入名单内移除 |
| 10731 | 【aDesk】北信源加密移动硬盘在云桌面无法弹出“公安信息网内网专用盘”认证窗口 | 云桌面里未装一机两用软件。因为硬盘里刷的加密软件需要和一机两用配合，才能正常工作 | 在虚拟机中安装一机两用软件方可正常使用 |

## 六、排障步骤（本端）

> **操作流程是跟着「具体问题」走的，不是跟着业务走的。** 同一业务下不同问题，步骤完全不同。
> 因此本章组织方式是：**先定位到具体问题（候选根因），再执行该问题专有的操作流程**——
> 每条候选根因都带自己的分步操作（命令 + 预期），不同候选不共用流程。
> 依据：`SKILL-conventions.md §0.2`；候选与其专有流程见本 SKILL 的 `*-cause-catalog.md`。

### 6.1 前置确认（先做，30 秒内能完成）

- 确认终端类型为 `windows`（Windows 客户端）；确认已满足本业务的适用前提（版本/授权/硬件能力，
  见 `SKILL.md`「不适用」与「限制」）。
- 若前提不满足（如功能未授权、机型不支持），**直接判定为不支持**，回 `vdi/KB/routing/problem-skill-map.md` 重新路由，
  不要在不适用的环境上继续排查。

### 6.2 定位问题 → 分派到对应候选的操作流程

**不要跳过定位直接动手**。按下面三步把现象收敛到一条候选根因，再执行该候选专有的操作流程：

1. **看现象特征**：把用户描述与本端「一、本端实现流程」的阶段对号（例如卡在连接？卡在解码？画面糊？）。
2. **取日志锚点**：用本端「三、关键日志」里的关键字在日志中检索，命中哪条规则就是哪条候选
   （用 support_search / support_read 回读原文核对；不执行本地脚本）。
3. **执行该候选的操作流程**：打开 `references/vdi-agent-conflict-cause-catalog.md`，找到对应候选编号，按其中
   **「操作流程（本候选专有，按序执行）」** 表逐条执行——那里的命令、预期、失败分支是本问题专属的。

> **本端通用前置步骤**（任何候选都先做这几项，做完再进候选专有流程）：

1. 固化现象与复现步骤（软件名/版本/操作路径/必现性）。
2. 运行 **`checkenv`** 体检依赖、权限、运行环境。
3. **停掉所有 agent 相关服务/进程**，复测：仍异常 → agent 无关；恢复 → agent 相关。
4. agent 相关 → **逐个恢复服务**，定位到具体组件。
5. 按三类原因定位：**权限**（UAC/AppLocker/杀软）、**注入**（输入法/截图/录屏）、**渲染**（D3D/DLL）。
6. 卡顿/闪烁 → **先关闭 Windows 视觉效果里的 VDI 优化项**复测。
7. 前两步无结论 → 用 **procmon** 看文件/注册表访问，必要时 **windbg** 看 dump。
8. 定责：agent 相关报我方；第三方兼容给白名单/配置要求；环境问题调 AppLocker/UAC/权限。
9. 以上无法定位 → 附 checkenv 输出、二分结论、procmon/dump 交研发。

### 6.3 业务功能配置调优（很多问题是配置不适合当前场景，不是故障）

> 配置项完整位置以 `references/client-features.md`「业务功能配置说明」与 `references/agent-features.md` 的"配置开关"列为准。

| 现象 | 调什么 | 配置位置（VDC 控制台） | 生效方式 |
|---|---|---|---|
| 与「wifi/WiFi/广域网/延时/延迟/丢包/卡顿/卡慢」相关的现象 | 传输协议切换为 **HEDC + SDT**（低带宽/高延迟/高丢包场景大幅改善） | 传输优化 -> 桌面图像设置 -> 传输协议 -> HEDC；网络传输选 SDT | 重新登录生效 |
| 与「3D/三维」相关的现象 | 3D 桌面图像设置：弱网/4K/解码弱 → 有损压缩或启用 2D 传输协议 | 传输优化 -> 3D桌面图像设置 -> 图像压缩模式 / Windows10/11 3D 虚拟机使用 2D 协议 | 重新登录生效 |

> **调优纪律**：一次只改一项，改完重新登录复测现象，确认有效再改下一项；改动前先记录原配置值以便回退。

### 6.4 证据采集（定位不到时，把证据交给研发）

- **导出日志**：VDC 控制台 → 终端管理 → 获取日志（仅终端在线时可取）；瘦终端也可在「系统设置 → 导出日志到U盘」本地导出。
- **取哪些**：本端关键日志：`agent 日志`、`checkenv 输出`、`Windows 事件日志`。 优先取故障时间点前后 10 分钟的完整日志。
- **抓包**（涉及网络/连接类问题时）：终端侧 `tcpdump -i any host <vdcIP> and port 443 -nn -w line_<时间>.pcap`（Windows 用 Wireshark，过滤 `ip.addr==<vdcIP> && tcp.port==443`）；服务端侧在 VDC/SBC 上抓对应网卡，抓 1~2 分钟覆盖问题复现即可。
- **提交**：把日志包与 pcap 一并附上，并注明故障时间点、终端 sn、涉及的资源 id。

### 6.5 结论与出口

1. **已定位到候选根因** → 执行该候选的**专有操作流程**（`*-cause-catalog.md` 对应编号的
   「操作流程」表），最后一步即修复动作；修完用同一命令复测，确认现象消失。
2. **现象像多条候选** → 按「先低风险后高风险」逐条做该候选的前两步（只读命令）验证，
   命中再执行其修复步骤，不要同时改多项。
3. **落不到任何候选** → 回 `vdi/KB/routing/problem-skill-map.md` 按现象重新路由；
   不要在本业务内凭直觉改配置，也不要拿别的候选的流程硬套。

## 七、本端专有坑

- **三步二分是本业务的核心**，跳过它定不了因。
- **`checkenv` 先于 dump**。
- **注入冲突不是 VDI bug**，是第三方兼容问题。
- **关视觉效果是最便宜的验证**，先做。
- **定因必须说清责任方**，否则处置会跑偏。

