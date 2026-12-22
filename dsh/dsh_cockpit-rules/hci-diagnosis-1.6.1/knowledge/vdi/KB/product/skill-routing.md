# 专项 analyzer SKILL 路由表（skill-routing.md）

> `problem-class → SKILL` 映射的**单一权威源**，供 `oracle`（按表选择 0-3 个并写入 context）
> 与 `standard-analyzer`（读取 context 映射后调用）共同引用。两侧只保留各自的**选择规则 / 调用规则**，不再重复本表。
>


## 映射表

| problem-class | SKILL 名称 | 触发条件（context 含或问题描述含） | 调用方 agent |
|---|---|---|---|
| 用户配置管理（Profile 漫游/重定向/VHD/Hive） | `vdi-vdesk-upm-analyzer`（虚拟桌面）/ `vdi-sbc2-upm-analyzer`（sbc2） | `upm_log` 路径或关键字 `upm`/`upmanagement`/`PolicyStatus`/`VMMode` | standard-analyzer |
| 网盘/云盘映射（Windows 系统级） | `vdi-vdesk-clouddisk-analyzer` | `vdshell_log` 或关键字 `[DiskMap]`/`StartDiskMap`/`WNetAddConnection2`/`CredWrite_Sys`/映射错误码 53/67/86/1203/1219/1326/2250/`NetUserAdd`/`Remove all aces` | standard-analyzer |
| 本地磁盘映射（SRAPDiskDrv） | `vdi-vdesk-diskmap-analyzer` | `diskmap_log`/`dvchost_log` 路径或关键字 `diskmap`/`sfssl_disk`/`PostMessage 1816`/`errcode 64` | standard-analyzer |
| SBC1.0 远程应用使用期异常（**能接入但用不对**：无声/打印/输入法/磁盘映射/闪退/花屏/置顶/卡顿/加域/UPM/嵌套） | `vdi-sbc1-apps-analyzer` | 能打开应用的上下文 + **栈信号 `srap:1`/`srapport:7171`/`SRAPSession2.exe`/`srap_session.log`** + `SRAPDiskSvr`/`app_srapdisk.log`/`LocalDiskRight`/`SangforRemoteApp\print`/`Windows Audio`/`fDisableAudioCapture`/`SangforTSF`/`ShellIconProc`/`isneedhook`/`nvoglv64`/`GDI 10000`/`net helpmsg 267`/`0x80042007`/`upmanagement.log`；**打不开的不要选本条** | standard-analyzer |
| SBC2.0 远程应用使用期异常（**能接入但用不对**：无声/打印/输入法/磁盘映射/闪退/花屏/置顶/卡顿/加域/UPM/嵌套） | `vdi-sbc2-apps-analyzer` | 能打开应用的上下文 + **栈信号 `SBCSession_<id>.log`/`sdx`/`xhost` 8800-9001** + `SRAPDiskSvr`/`app_srapdisk.log`/`LocalDiskRight`/`SangforRemoteApp\print`/`Windows Audio`/`fDisableAudioCapture`/`SangforTSF`/`ShellIconProc`/`isneedhook`/`nvoglv64`/`GDI 10000`/`net helpmsg 267`/`0x80042007`/`upmanagement.log`；**打不开的不要选本条**；**打印走 ThinPrint 隔离时转 `vdi-sbc2-thinprint-analyzer`** | standard-analyzer |
| SBC2.0 ThinPrint 外设隔离打印异常（**VDI 5.9.8+ 独有通道、仅 Windows 客户端**，任务卡服务端队列/偶发打不出；<5.9.8 及其它终端不支持） | `vdi-sbc2-thinprint-analyzer` | 能打开应用 + **`dwEnableThinPrint:1`** + `sdxctpclient.dll`/`RVL_DYNC_TPPRINTER`/`VC open resolved`/`ngs_dvc_send_data is null`/`app_sdxstprdpw32.log`；**未开 ThinPrint 的普通 PDF 虚拟打印不属于本条** | standard-analyzer |
| 显示异常（花屏/黑屏/卡顿/分辨率/多屏/色彩） | `vdi-vdesk-display-analyzer` / `vdi-sbc1-display-analyzer` / `vdi-sbc2-display-analyzer` | `display_log` 路径或关键字 `spice`/`rvlc`/`RVUVideo`/`GL_INVALID` | standard-analyzer |
| 账号密码/预认证/主认证失败 | `vdi-client-userauth-analyzer` | `userauth_log` 路径或关键字 `0xC000006D`/`KRB_AP_ERR`/`0xC0000234` 或 §1.2 触发信号 | standard-analyzer |
| VDSSO 单点登录（Windows 登录认证码） | `vdi-vdesk-sso-analyzer` | `vdsso_log`/`logonui_log` 路径或关键字 `VDSso`/`CredentialFlag`/`0xC000006D`/`0x51F` | standard-analyzer |
| 网络链路（SPICE/RVLC/MTU/路由/防火墙） | `vdi-vdesk-connect-analyzer` / `vdi-vdesk-reconnect-analyzer` | `network_log`/`spice_log` 路径或关键字 `ETIMEDOUT`/`ECONNRESET`/`SPICE handshake`/`keepalive`；断链后恢复走 reconnect | standard-analyzer |
| 网络抓包深度分析 | `vdi-pcap-analyzer` | `pcap_text` 路径（tshark 文本导出） | standard-analyzer |
| PC 客户端 https/http 请求失败（证书校验/加密套件/代理/可达/4xx·5xx） | `vdi-client-https-analyzer` | 关键字 `SSL certificate problem`/`certificate verify failed`/`no shared cipher`/`Could not resolve host`/`Failed to connect to`/`(proxy)`/`HTTP/1.1 5xx`；**工具类**，供 userauth/certauth/rclist 等在其 https 链路异常时代用 | standard-analyzer |
| Windows 蓝屏/dump | `vdi-windump-analyzer` | `dump_file`/`minidump` **有效路径**（共享盘 `/mnt/windump/` 下、文件真实存在可读）或关键字 `BugCheck`/`0x7B`/`0xD1`/`0x50`/`0x9F`/`0x139`/`windbg`/`cdb`/`!analyze -v`；**路径无效时不触发**。**`dump文件` 可为目录且含多个 dump，coredump-analyzer 先枚举清单再逐个调用本 SKILL** | coredump-analyzer |
| Windows 卡慢（WPR/xperf 跟踪） | `win-etl-analyzer` | `*.etl` **有效路径**，或关键字 `wpr`/`xperf`/`GeneralProfile`/`Latency`；现象为终端卡顿、软件响应慢、闪退 | standard-analyzer |
| Windows 客机装完进不去系统（蓝屏/黑屏/卡 Logo/引导损坏/更新卡死/系统文件损坏） | `vdi-vdesk-boot-repair` | 关键字 `0x7B`/`INACCESSIBLE_BOOT_DEVICE`/`BOOTMGR is missing`/`0xc0000225`/`0xc000000e`/`C0000034`/`SYSTEM hive`/引导损坏/迁移后蓝屏 | standard-analyzer |

## 业务流 → SKILL 映射表（阶段 1：连接与接入）

> 上表按“问题领域”路由，本表按**业务链路**路由。业务流总册
> `vdi-kbs-business-flows.md` §0 列出 62 条业务，每条对应一个 `vdi-*-analyzer`。
> 命中本表时，按 §0 索引的编号定位业务，再调用对应 skill。表中“触发信号”是
> context 或问题描述中出现即可路由的**互斥性关键字**（优先级高于上表的宽泛领域）。

| 业务流 | SKILL 名称 | 触发信号（context/描述含） | 支持端 |
|---|---|---|---|
| §1.1 选路连接 | `vdi-client-line-analyzer` | `StartMLineChoosing`/`PeekBestIP`/`SelectBestLine`/`rclist.csp` 探测/“线路选择失败” | 7 端（不含 aphone） |
| §1.2 用户名认证 | `vdi-client-userauth-analyzer` | `login_psw.csp`/`login_auth.csp`/`LOGIN_FAILED`/`svpn_rand_code` | 8 端 |
| §1.3 证书认证 | `vdi-client-certauth-analyzer` | `login_cert.csp`/`SSL_CERT_ERR_NUM`/`SVPN_CA_ID`/`auth_cert_servlet` | windows/mac/linux/debian/android4/android8 |
| §1.4 tcmgr 长连接 | `vdi-client-tcmgr-analyzer` | `TcmgrdWorker`/`DoHandshake`/`8870`/`Long Connection Build` | 8 端 |
| §1.5 timequery 长连接 | `vdi-client-timequery-analyzer` | `[timeqry]`/`HandShakeServer`/`NEWSESSION`/`SetSessionID` | 8 端 |
| §1.6 瘦终端双网切换 | `vdi-client-netswitch-analyzer` | `NetDetector`/`WiredService`/`linkProto`/`mInitIp`/双网切换；**且终端 sn 前 3 位在 client-features.md 硬件表中网卡类型为「双网」（双有线网口）** | android4/debian（android8 在售机型无双网口，按单网链路问题处理） |
| §1.7 浏览器联动登录 | `vdi-browser-login-analyzer` | `web_agent`/`[I]:ecagent`/`53430`/`query_dispatch_internal` | windows/mac/linux |
| §1.7 aTrust 联动登录 | `vdi-atrust-login-analyzer` | `GetAtrustInfo`/`atrust_sync_query_status`/`AtrustLogin`/`CAuthAtrust` | windows/mac/linux |
| §1.8.1 虚拟机认证 | `vdi-client-guestauth-analyzer` | `GuestAuth`/`login_client.csp`/`sn_num`/`AUTH_GUEST` | android4/android8 |
| §1.8.2 内嵌套登录 | `vdi-client-nestauth-analyzer` | `[NestedLogin]`/`SendVdcAddrPortToAgent`/`SBCNestConfig`/`uEnable`/`AUTH_NESTED` | windows（SBC 桌面内） |
| §2.1 资源列表请求 | `vdi-client-rclist-analyzer` | `/por/rclist.csp`/`udm_rclist.csp`/`RclistData`/`GetAllConfig` | 8 端 |
| §2.2 资源配置请求 | `vdi-client-rcvisitor-analyzer` | `/por/conf.csp`/`conf_data_servlet`/`GetAppType`/`szSvc` | 8 端 |

## 业务流 → SKILL 映射表（阶段 2：会话接入）

> 阶段 2 覆盖“控制面走完之后连数据面”这一段。**sbc1 与 sbc2 是两条不同栈，端口是最快判别依据**：
> sbc2 = `SBCSession.exe` + `sdxhost` 8800-8809；sbc1 = `SRAPSession*.exe` + `SRAPSrv` 7171。
> 连接与重连成对：连接类先判“连没连上”，重连类先判“该不该自动恢复”。

| 业务流 | SKILL 名称 | 触发信号（context/描述含） | 支持端 |
|---|---|---|---|
| §3.1 虚拟桌面通道连接 | `vdi-vdesk-connect-analyzer` | `main_channel`/`spiceconn_connect`/`srap tcp connect failed`/`mInitIp`/`register methods success` | 8 端 |
| §3.2 sbc1 远程应用连接 | `vdi-sbc1-connect-analyzer` | `SRAPSession2.exe`/`SRAPSrv`/`7171`/`app_shell`/`RC_TYPE_WINSERVERSBC` | windows/mac/linux/android4/android8/iphone/aphone |
| §3.3 虚拟桌面重连 | `vdi-vdesk-reconnect-analyzer` | `app state change to 15`/`NETWORK_OFFLINE`/`TGS_RECONNECT_COUNT_MAX`/`agent reConnect code`/`g_bReconFailed` | 8 端 |
| §3.4 sbc2 远程应用连接 | `vdi-sbc2-connect-analyzer` | `SBCSession_`/`sdx_ready`/`connect_main`/`sdxhost`/`8800-8809`/`dwUseSDX` | windows/mac/linux |
| §3.3 sbc2 通道重连 | `vdi-sbc2-reconnect-analyzer` | `WM_SRAP_SESSION_RECONNECT`/`NotifyAppClientConnectFail`/`find appclient hwnd failed`/`Reconnect timeout` | windows/mac/linux |

## 业务流 → SKILL 映射表（阶段 3：通道数据流）

> 阶段 3 覆盖“会话连上之后，各类数据在通道里怎么走”。**同名功能在三条栈上是三套完全不同的实现**，
> 路由时先判栈再判功能：虚拟桌面 = SPICE/VDI 通道；sbc1 = NGS/RDP 栈（`SRAPSession*`/`app_agent`/7171）；
> sbc2 = SDX 栈（`SBCSession`/`xinput`/`xcapture`/8800-8809）。

| 业务流 | SKILL 名称 | 触发信号（context/描述含） | 支持端 |
|---|---|---|---|
| §4.1 虚拟桌面 input | `vdi-vdesk-input-analyzer` | `spicevmc`/`VD_AGENT_MOUSE_STATE`/`push_keycode`/`inputs channel`/键盘鼠标不同步/`trace_mask=8`/`sfvt_qemu_`/`getevent`/`USB disconnect`/`EMI`/粘连 | 8 端 |
| §4.1 虚拟桌面图像显示 | `vdi-vdesk-display-analyzer` | `display channel`/`vddisplay`/`SPICE_MSG_DISPLAY`/`Need get fresh rate`/黑屏/花屏/画面冻结 | 8 端 |
| §4.1 3D 虚拟桌面（SGAX 1.0 / SGAX 2 两代合一） | `vdi-vdesk-3d-analyzer` | **先判代次**：`libsgax`/`host-renderer`/fastpath PCI `0x1010`/`need_3d_fastpath`/`vm use sgax1.0`（SGAX 1.0）；`handle_frame_data_for_sdx`/`SdxMixFrame`/`SangforGPU`/`SdxFrameUseSgax`/`invalide stream type`/`SPICE_MSG_DISPLAY_SDX_FRAME_DATA`（SGAX 2） | 虚拟机 windows（win7→SGAX1.0，win10+→SGAX2）/ debian（仅 SGAX2）；终端 windows/debian 走 SGAX2，mac/linux/android4/android8 走 SGAX1.0 |
| §4.2 虚拟桌面水印 | `vdi-vdesk-watermark-analyzer` | `WaterMark`/`watermark`/`CWatermarkMgr`/`WaterMarkView`/`WaterMarkSettings`/`watermark_settings`/`DISPLAY_WATERMARK`/`WATER_MARK_VM_*`/水印不显示/水印缺失/水印截图看不到 | 8 端 |
| §4.2 / §4.9 虚拟桌面音频（**放音 + 录音 + 取证三者合一**） | `vdi-vdesk-audio-analyzer` | **先定方向**：`playback channel`/`celt051`/`opus`/`spice_playback`/远端无声（**放音下行**）；`record channel`/`handle_start`/`SPICE_MSG_RECORD_STOP`/`snd_codec_is_capable`/麦克风/录音无声（**录音上行**）；`audio_dump.sh`/`source.pa`/`sink.pa`/`audio_stats.sh`/`no sound card`/`pacmd list-sinks`/声音不连续/杂音/调音量无效（**取证与已知问题**） | 8 端（虚拟机 dump 取证限 windows/linux；**音频由终端型号只影响处置，不影响路由**） |
| §4.2 虚拟桌面分辨率同步 | `vdi-vdesk-resolution-analyzer` | `send_agent_monitors_config`/`VD_AGENT_MONITORS_CONFIG`/`SetDisplayConfig`/`no agent running`/`[DPI]`/分辨率不对 | 8 端 |
| §4.3 sbc1 通道重连 | `vdi-sbc1-reconnect-analyzer` | `ReconCallback`/`InitCallback`/`ConnectCallback`/`SRAPWorker`/sbc1 掉线不恢复 | windows/mac/linux/android4/android8/iphone/aphone |
| §4.4 sbc1 input | `vdi-sbc1-input-analyzer` | `TGS_INPUT`/`atgs_send_key_input`/`WTSVirtualChannelOpen`/`app_agent`/远程应用键盘鼠标无反应 | 同 §4.3 |
| §4.4 sbc1 显示 | `vdi-sbc1-display-analyzer` | `RecvCallback`/`Bitmap loop`/`libvdec_rk`/`TGS_RENDER`/sbc1 白屏 | 同 §4.3 |
| §4.5 sbc1 水印 | `vdi-sbc1-watermark-analyzer` | `waterMarkSettingInfoV2`/`DISPLAY_WATERMARK`/sbc1 水印缺失 | 同 §4.3 |
| §4.6 sbc1 音频（放音 + 录音） | `vdi-sbc1-audio-analyzer` | `srap:1`/`SRAPSession2.exe`/`rdpsnd`/`SRAPWorker`（虚拟机内）/NGS `RecvCallback` 未触发/麦克风权限/`RECORD_AUDIO`/sbc1 远程应用无声或对方听不到 | 同 §4.3（不含 debian） |
| §4.4 sbc2 input | `vdi-sbc2-input-analyzer` | `xinput`/`sdxinput.exe`/`xlog`/`sdx_<user>.log`/`bMapLocalIme`/sbc2 输入无反应 | windows/mac/linux |
| §4.4 sbc2 显示 | `vdi-sbc2-display-analyzer` | `xapp`/`xcapture`/`xhost`/`init capture/input/sound log fail`/`[SDX-NET]`/sbc2 白屏 | windows/mac/linux |
| §4.5 sbc2 水印 | `vdi-sbc2-watermark-analyzer` | `SBCSession`/`sdx-disp`/`SDXD_API`/sbc2 水印缺失 | windows/mac/linux |
| §4.6 sbc2 音频（放音 + 录音） | `vdi-sbc2-audio-analyzer` | `SBCSession_<serverId>.log`/`sdx_<user>.log`/`xsound`/`xhost`/IPC 共享内存/`format err support chn`/`record_server`/8800-8809 上行/麦克风权限/sbc2 远程应用无声或录不到 | windows/mac/linux |
| §4.7 sbc2 会话管理 | `vdi-sbc2-sessions-analyzer` | `SBCTaskbar`/`SbcTaskbar`/`SbcWidgetManager`/`kClientReady`/`12000`/任务栏无按钮/tab 残留/会话对象残留/`OnClose` 无 `remove session`/注销卡住/重连全失败/已注销仍占用/`xhost_id` 与 session id 错位/E45 无 E23 | windows/mac/linux |
| §4.10 虚拟机运行慢 | `vdi-vdesk-slowvm-analyzer` | 开机慢/操作卡/多人同时慢/控制台也慢/重连即好（粘连键）/`%temp%`/`<GPClient>`/`fltmc`/句柄数/WPA subkeys/`!locks`/关机很慢 | windows |
| §4.11 3D 体验（vGPU；与 §4.1 的 SGAX/SGAX2 链路同属 `vdi-vdesk-3d-analyzer`） | `vdi-vdesk-3d-analyzer` | `RVLAgent`/`VDDisplay`/`nvidia-smi -q`/License 失效/画质差/卡顿/`int3` 内核 dump/AMD `Hybrid Liquid`/GPU 占用 100% | 同上（体验层与终端型号无关，`windows` 虚拟机为取证面） |
| §4.12 虚拟机数据丢失 | `vdi-vdesk-vmdata-analyzer` | 整盘数据丢失/模板更新后系统盘被还原/文件被覆盖/审计日志/`qcow2`/VMP 启动记录/数据恢复 | windows |
| §4.13 Agent 与第三方软件冲突 | `vdi-agent-conflict-analyzer` | 停我方全部服务后恢复正常/逐个恢复定位/`checkenv`/注入冲突/渲染冲突/权限冲突/视觉效果异常 | windows |
| §4.14 应用管控 | `vdi-appcontrol-analyzer` | 软件打不开/能开但不能复制打印/部分用户受限/procexp 真实进程名/VDC 应用管控策略/`C:\sflogs\agent` | windows |
| §4.15 信创 / Linux 客户端（**已按业务流拆散，无独立 skill**） | 见下方「信创客户端入口」 | `vdi_session`/`ldd` not found/`import_cert.sh`/`/etc/sangfor/vdiclient/version`/`xrandr`/`qxl_drv.so`/ARM `xspice`/`ivshmem`/无限注销 | linux |
| §4.16 VMTools（HCI） | `vdi-vdesk-vmtools-analyzer` | VMTools 装不上/装完蓝屏 `0x7B`/fastio/假内存告警/`sfreportservice`/IP 丢失/热添加失败/`balloon`/`raidport 重置`/Linux 虚拟机 `VDAgent` 起不来（缺 `libssl.so.1.1`）/qxl 未加载 | windows/linux |

**信创客户端（麒麟/UOS/Ubuntu/CentOS）入口**——它不是一条业务流，而是「Linux 客户端跑在各条业务上」，
所以**没有独立 skill**，按现象归到对应业务：

| 现象 | 转到 | 该 skill 内的入口 |
|---|---|---|
| 登录跳转下载页 / 安装报「没有有效的数字签名」/ 无限注销 / 无法接入资源 / 补丁包与系统版本 | `vdi-vdesk-connect-analyzer` | **阶段 0：登录前**（`vdi_super_agent`/`vdi_webui_agent`/`import_cert.sh`/`ldd not found`/curl https） |
| 反复升级 / 升级完版本号没变 | `vdi-client-update-analyzer` | `/etc/sangfor/vdiclient/version` 与目标版本比对 |
| 虚拟机 agent 起不来 / 装完 VMTools agent 没装 / qxl 未加载 / xspice、ivshmem 异常 | `vdi-vdesk-vmtools-analyzer` | Linux 虚拟机 agent 与显示组件条目 |
| 接入成功但黑屏、花屏、分辨率/多屏 | `vdi-vdesk-display-analyzer` | Linux 虚拟机显示栈（qxl/xspice/ivshmem） |
| 无声音 / 音频 | `vdi-vdesk-audio-analyzer` | Linux 客户端音频 |
| 3D 虚拟机 | `vdi-vdesk-3d-analyzer` | 先判 SGAX/SGAX2 代次 |

> **判据优先级**：信创客户端的「连不上」**先确认通道到底有没有开始建**（有无 `main_channel` 记录）。
> 没有 → 问题在**阶段 0（登录前）**，看证书 / 依赖库 / agent 进程；有 → 才按通道层排查。
> **不要把信创客户端当成一个独立业务来查**，它没有专属日志体系，全部复用 Linux 客户端与虚拟机侧的既有证据。

## 业务流 → SKILL 映射表（阶段 4：外设与重定向）

> 阶段 4 覆盖“终端本地设备怎么被送进虚拟机”。**每个外设都是独立通道 + 独立服务端组件**，
> 相邻业务之间几乎没有共用日志，**只能靠通道名/组件名定位**。遇到“不知道归哪条业务”时，
> 先调 `vdi-vdesk-peripheral-index-analyzer`（§5.12 速查表）反查业务，再路由到下面的专项。

| 业务流 | SKILL 名称 | 触发信号（context/描述含） | 支持端 |
|---|---|---|---|
| §5.1 虚拟桌面剪贴板 | `vdi-vdesk-clipboard-analyzer` | `RVL_DYNVC_RVLCLIP`/`RVLClip`/`0x800401d0`/`rvlclip.log`/剪贴板不能复制粘贴 | windows/mac/linux |
| §5.2 虚拟桌面虚拟打印 | `vdi-vdesk-printer-analyzer` | `RVL_DYNC_PRINTER`/`rvlvprinter`/`PrinterProxyAgent`/`SangforServiceClient`/打印不出纸 | windows/linux |
| §5.3 视频重定向 MMR | `vdi-vdesk-mmr-analyzer` | `SFMMR`/`SRAPMMRFilter`/`aspice_mmr`/`TGS_DVC`/`libvdec_rk`/虚拟机里播视频 CPU 高 | android4/android8 |
| §5.4 网页视频 H5MMR | `vdi-vdesk-h5mmr-analyzer` | `[Sangfor H5]`/`ChromeMMRFilter`/`filter_check_support_url`/`adesk-spicec/mmr`/网页视频卡 | debian |
| §5.5 极域广播 | `vdi-vdesk-redu-analyzer` | `SFREDU`/`edushell`/`TGS_REDU`/`libredu`/`adesk-redu`/收不到广播/离线教育 | android4/android8/debian |
| §5.6 USB 设备重定向 | `vdi-vdesk-usbredir-analyzer` | `RVL_DYNVC_USB`/`SfUsbRedirector`/`usbmagicd`/`TGS_USBTRAY`/`sfusbhub`/`libusb open`/`Device is in use by another application`/`cannot get free usb channel`/U 盘不映射/映射设备多了插不上 | 6 端（无 iphone/aphone） |
| §5.7 高拍仪 UVC | `vdi-vdesk-uvcredir-analyzer` | `libuvcsrv`/`lib_usbcam`/`camera_clnt.log`/`IsCameraByService`/`vdi_camera_<vmid>.log` | 6 端 |
| §5.8 手写屏 DisplayLink | `vdi-vdesk-displaylink-analyzer` | `evdi`/`evdi.ko-deb9`/`DisplayLinkManager`/`dlm.service`/`drivers-amd64`/手写屏无输出 | debian |
| §5.9 触摸屏 | `vdi-vdesk-touchscreen-analyzer` | `RdpView.onTouchEvent`/`ACTION_MASK`/`InputChannel:0 run`/`libtgsdvc`/导航栏点不了 | 8 端 |
| §5.10 磁盘映射 | `vdi-vdesk-diskmap-analyzer` | `SRAPDiskService`/`SRAPDiskNP`/`ProviderOrder`/`SRAPDiskDrv`/`MRxNetDisk`/映射盘打不开 | windows |
| §5.11 串口/并口映射 | `vdi-vdesk-serial-analyzer` | `VTL_SERIAL_DYNACHANNEL_NAME`/`RVL_DYNVC_PAR`/`RVLSerialRedServer`/`PARPORT_INFO`/串口时通时断 | windows |
| §5.12 外设通道速查 | `vdi-vdesk-peripheral-index-analyzer` | 只有一个通道名/组件名、不知归哪条业务 | 8 端（总览路由） |

## 业务流 → SKILL 映射表（SBC 使用期异常，按栈分 sbc1 / sbc2 / thinprint）

> **这一条与 §3.2/§3.4/§4.x 的 sbc 条目互补而非重叠**：那几条查「**打不开**」（接入、握手、重连、
> 单一通道），本条查「**带得开、用不对**」（外设/输入/显示/文件/性能/账号配置）。
> **路由判据先看「能不能打开」**：能打开 → 本条；打不开 → 回阶段 2/3 的 sbc 条目。
> **本业务按栈分 SKILL**：先按端口/二进制判栈——sbc1 = `SRAPSession*.exe` + 7171 + `srap_session.log`；
> sbc2 = `SBCSession.exe` + 8800-9001 + `SBCSession_<id>.log`。判完栈再进对应 SKILL；
> **打印再判一条**：客户端有 `dwEnableThinPrint:1` → 走 ThinPrint 独立通道 `vdi-sbc2-thinprint-analyzer`，
> 否则是普通 PDF 虚拟打印，留在 sbc2（或 sbc1）应用异常 SKILL。

| 业务流 | SKILL 名称 | 触发信号（context/描述含） | 支持端 |
|---|---|---|---|
| sbc1 应用使用期异常（外设/输入/显示/文件/性能/账号） | `vdi-sbc1-apps-analyzer` | **前提是能接入** + 栈信号 `srap:1`/`srapport:7171`/`SRAPSession2.exe`/`srap_session.log`：`SRAPDiskSvr`/`app_srapdisk.log`/`LocalDiskRight`/`SangforRemoteApp\print`/`1801`/`Windows Audio`/`fDisableAudioCapture`/`SangforTSF`/`InputTools`/`ShellIconProc`/`ShellSystemTray`/`isneedhook`/`NotHookExeName`/`werfault`/`nvoglv64`/`GDI 10000`/`net helpmsg 267`/`NotAllowProList`/`8644`/`2732`/`0x80042007`/`upmanagement.log`/`1314`/`6688`/无声、打印没反应、输不进中文、看不到本地磁盘、闪退、花屏、窗口置顶、任务栏无图标、加域失败、应用用久了卡死 | 8 端（能力以 KB 35284 矩阵为准） |
| sbc2 应用使用期异常（外设/输入/显示/文件/性能/账号） | `vdi-sbc2-apps-analyzer` | **前提是能接入** + 栈信号 `SBCSession_<id>.log`/`sdx`/`xhost 8800-9001`：`SRAPDiskSvr`/`app_srapdisk.log`/`LocalDiskRight`/`SangforRemoteApp\print`/`1801`/`Windows Audio`/`fDisableAudioCapture`/`SangforTSF`/`InputTools`/`ShellIconProc`/`ShellSystemTray`/`isneedhook`/`NotHookExeName`/`werfault`/`nvoglv64`/`GDI 10000`/`net helpmsg 267`/`NotAllowProList`/`8644`/`2732`/`0x80042007`/`upmanagement.log`/`1314`/`6688`/无声、打印没反应、输不进中文、看不到本地磁盘、闪退、花屏、窗口置顶、任务栏无图标、加域失败、应用用久了卡死；**打印走 ThinPrint（`dwEnableThinPrint:1`）时转下条** | **仅 windows / mac / linux**（信创麒麟 v20、UOS v20 与其他 Linux 均需 ≥5.4.14，mac 需 ≥5.5.5；非信创 Linux 与 mac 不支持 SBC 双屏）；**移动终端与 ARM/X86 盒子 SBC2.0 协议不支持** |
| sbc2 ThinPrint 外设隔离打印异常（VDI 5.9.8+ 独有通道，仅 Windows 客户端） | `vdi-sbc2-thinprint-analyzer` | **能接入 + 已开 ThinPrint**：`dwEnableThinPrint:1`/`sdxctpclient.dll`/`RVL_DYNC_TPPRINTER`/`VC open resolved`/`ngs_dvc_send_data is null`/`app_sdxstprdpw32.log`/`tpautoconnect` + 现象「打印任务卡在服务端队列『正在打印』」「偶发打不出来重打有时正常」；**未开 ThinPrint 的 PDF 虚拟打印不属于本条** | **仅 windows**（**VDI 5.9.8+**，ThinPrint 13+，Win7 不支持）；**VDI<5.9.8 / mac / 信创 / 盒子 / 移动端均不支持** |

## 业务流 → SKILL 映射表（阶段 5：终端/虚拟机运维与平台侧）

> 阶段 5 覆盖「桌面之外的运维动作」：**终端自身升级与主题、虚拟机内 agent/UPM/SSO/电源、平台侧控制台与状态**。
> 与阶段 1~4 最大的差别是**责任方常常根本不在终端**——很多业务是**虚拟机内**或**VDC 平台侧**，
> 在终端日志里找证据必然找不到。

| 业务（总册） | SKILL | 触发信号 | 支持端 |
|---|---|---|---|
| §6.1 随堂/切课 | `vdi-vdesk-course-analyzer` | `TCMG_SPECIFIC_CMD`/`deal_switch_course_nodelay`/`GLOBAL_REDU_COURSE_SWITCH`/`INFO_POWER_SWITCH`/`plan times had not changed.` | android4/8/debian |
| §6.2 用户配置 UPM（虚拟桌面） | `vdi-vdesk-upm-analyzer` | `LogBakPath Is Empty`/`SE_LOAD_DRIVER_NAME`/`_TryWaitUpmCtrlReady`/`Report status to platform failed`/`upmanagement.log` | 8 端 |
| §6.2 用户配置 UPM（sbc2 远程应用） | `vdi-sbc2-upm-analyzer` | `SBCSession_<serverId>.log` 触发/`upmsvc`/`upmanagement.log`/与虚拟桌面共用断点 | windows/mac/linux |
| §6.3 虚拟桌面单点登录 | `vdi-vdesk-sso-analyzer` | `query sso loginmode key`/`spdlog create logger:vdsso`/`DllGetClassObject`/`0x80040154`/`--ssotoken` | 8 端 |
| §6.4 客户端升级 | `vdi-client-update-analyzer` | `SangforUD`/`SangforUpdate.log`/`adesk-update.log`/`begin adesk update rom`/`recovery/last_log` | 8 端 |
| §6.5 虚拟机同步 IP | `vdi-agent-setip-analyzer` | `SfSysPrep`/`SetIpAddress`/`VMToolsAgentAPI`/`VD_AGENT_GUEST_ADDRESS`/`send_guest_ip4_mac_address`/`AGENT_CHECK_RESULT_OK`/静态IP不同步 | 2 类（Windows 虚拟机 / Linux 虚拟机），**虚拟机侧业务，与终端无关** |
| §6.6 虚拟机内 agent 升级/安装/卸载（**虚拟机侧业务，与终端无关**） | `vdi-agent-update-analyzer` | **升级**：`AGENT_UPDATE_DOWNLOADERROR`/`AGENT_UPDATE_INSTALLERROR`/`REG_KEY_VDSERVER_FILEPATHW`/`VDS_DESKTOP_INSTALL_UPDATES`/`SangforModulesUpdateServer`；**安装/卸载**：Agent 安装报错/卸载报错/无法卸载/卸载密码/VBS/`ClearAgent`/Linux 依赖包；**Linux 日志**：`usr/local/sangfor/vdi/log/system.log`/`update_tray`/`VDAgent_DVC.log` | Windows 虚拟机 / Linux 虚拟机（**无终端维度**）；接入异常转 connect |
| §6.7 电源操作（关机/重启/还原） | `vdi-vdesk-shutdown-analyzer` / `vdi-vdesk-restart-analyzer` / `vdi-vdesk-restore-analyzer` | `[动作] 成功/失败`/`7040xxx`/`4040114`/`adesk-client -p/-b/-r`/`TGS_RECONNECT_COUNT_MAX` | 8 端 |
| §6.8 主题更新 | `vdi-client-themeupdate-analyzer` | `PCTheme`/`TC_R_MASK_CHGE_THEMEINFO`/`TCCM_THEMEINFO`/`adesk_custom.zip`/`check_theme_file` | 6 端（无 iphone/aphone） |
| §7.1 VDC 控制台登录 | `vdc-login-analyzer` | `boa.login`/`CGI_LOGIN_ERROR`/`CGI_BRUTE_FORCE`/`LoginError.dat`/`sinfor_session_id` | **VDC 平台侧（无终端维度）** |
| §7.2 VDC 查询虚拟机状态（**已合入 `vdc-vm-analyzer`；先读 `/sf/etc/appversion` 判定版本分支**） | `vdc-vm-analyzer` | **>= 5.6.0（HCI，对接 HCI 服务器）**：`vmmgrd`/`cloudmgrd`/`sync-status-job`/`sync status done/failed`/`SyncFailedTimes`/`VM_OFFLINE`/`如下虚拟机丢失`/`VDC-60004003`；**< 5.6.0（VMP，对接 VMP 服务器）**：`vdictrl`/`getvmlist`/`VTP_SYNC_VM_CYCLE`/`DealVmInfo`/`Failed to get VM infomation from VMP`/`Some vm lost on vmp` | **VDC 平台侧（无终端维度）** |
| §7.3 VDC 通知终端开机 | `vdc-setuptc-analyzer` | `startUpClient`/`tc_feature`/`tcinfo.state`/`tc_startup.sh`/`wakeonlan`/`udp port 32767` | **VDC 平台侧（无终端维度）** |
| §7.4 VDC 同步虚拟机模板 | `vdc-vmupdate-analyzer` | `CronSyncTpl`/`CronSyncTplDetail`/`try lock failed`/`already running in`/`4040001`/`cloudmgrd` | **VDC 平台侧（无终端维度）** |
| §7.5 AD 域 / LDAP 对接 | `vdc-addomain-analyzer` | `rpcclient`/`guid`/`NT_STATUS_LOGON_FAILURE`/`import.pcap`/`objectclass=user`/`chgpasswd2`/域用户登录失败/用户导入失败/登录成功没资源 | **VDC 平台侧（无终端维度）** |
| §7.6 VDC 集群 | `vdc-cluster-analyzer` | `clusterd`/`ctrlmod.log`/`sangfor-cluster`/`数据校验`/`sysconf.conf`/`appversion`/`8848`/`ipvsadm`/节点退出/一直显示正在加载 | **VDC 平台侧（无终端维度）** |
| §7.7 派生 / 导入虚拟机（**已合入 `vdc-vm-analyzer`；先读 `/sf/etc/appversion` 判定版本分支**） | `vdc-vm-analyzer` | **>= 5.6.0（HCI，对接 HCI 服务器）**：`sangfor-vdictrl`/`vdiutil`/`cloudmgrd.log`/`https.log`/`vtplogd`/进度条卡死/导入列表为空；**< 5.6.0（VMP，对接 VMP 服务器）**：`/etc/runtime/vdictrl.log`/`vmapid`/`8861`/`VMP处于离线`/`PROCESS_QUEUE`/`svpnvdi_vm.state`/logrc 错误码 73~83·91~114 | **VDC 平台侧（无终端维度）** |
| §7.8 第三方认证 / 短信平台对接 | `vdc-authproxy-analyzer` | `cas_auth.js`/`node_auth_psw`/`mod_twf`/`CASLoginURL`/`CASValidateURL`/`[SMS_SP]`/`$$MOBILE_NUM$$`/`sms_clusterd.conf`/connect to gw failed | **VDC 平台侧（无终端维度）** |
| §7.9 VDC 虚拟机启动失败（**已合入 `vdc-vm-analyzer`，指南 138**） | `vdc-vm-analyzer` | `VDC-60001024`/`存储异常`/`待迁移`/`vm_disk_migrate_limit`/`磁盘不存在`/`lost+found`/`TF0018`/`best node is`/`starting successfully in`/`sfvt_qemu_$vmid.log` | **VDC 平台侧（无终端维度）；先分平台启动 vs guest 启动，后者转 boot-repair** |
| §7.10 VDC 授权管理（**新增，指南 136**） | `vdc-license-analyzer` | 序列号/授权过期/VMP KEY/aCenter KEY/授权导入识别失败 | **VDC 平台侧（无终端维度）；3D 显卡授权转 3D skill** |
| §7.11 VDC 补丁与版本升级（**新增，指南 134**） | `vdc-upgrade-analyzer` | 升级前检查/升级包不识别/升级中断/升级后异常/补丁 | **VDC 平台侧（无终端维度）；终端/agent 升级转 update skill** |
| §7.12 VDC 运维（**新增，指南 178/155/157/159**） | `vdc-ops-analyzer` | VDC 服务异常/节点退出/集群 IP/CPU 内存高/数据库/Redis/节点管理 | **VDC 平台侧（无终端维度）** |
| §7.13 VDC 管理面配置（**新增，指南 139-158/183**） | `vdc-admin-analyzer` | 用户/角色/策略/资源/个人盘/AD-LB/远程应用/终端/文件服务器/打印机/TCI/LB/配置未下发 | **VDC 平台侧（无终端维度）** |
| §7.14 报表与 OpenAPI（**新增，指南 132/133**） | `vdc-report-analyzer` | 报表无数据/统计不准/导出失败/定时任务/OpenAPI 鉴权/token/接口异常 | **VDC 平台侧（无终端维度）** |
| §6.9 虚拟机迁移（**新增，指南 107**） | `vdi-vdesk-migration-analyzer` | 迁移前置检查/迁移卡住/超时/子任务失败/迁移后基镜像异常 | 虚拟机侧（无终端维度） |
| §6.10 极域广播（**新增，指南 054**） | `vdi-vdesk-broadcast-analyzer` | 教师机/广播黑屏/广播卡顿/`rtp recv time out`/极域 | 终端侧；与 `course`（课程表切课）区分 |
| §6.12 软件分发（**新增，指南 087**） | `vdi-vdesk-softdist-analyzer` | 分发任务失败/软件库/静默参数/包损坏/客户端离线/执行超时 | 虚拟机侧（无终端维度） |
| §6.13 分布式防火墙（**新增，指南 099**） | `vdi-vdesk-firewall-analyzer` | 策略不生效/误拦截/规则优先级/策略下发失败/服务未启动 | 虚拟机侧（无终端维度） |
| §6.14 文件导出审计（**新增，指南 096**） | `vdi-vdesk-fileaudit-analyzer` | 审计未生效/导出误拦截/审计日志缺失/审计服务异常 | 虚拟机侧；剪贴板问题转 clipboard |
| §6.15 软件兼容性（**新增，指南 177**） | `vdi-vdesk-softcompat-analyzer` | 业务软件异常/图形外设依赖/版本兼容/渲染性能差异 | 虚拟机侧；3D 转 3D、终端 OS 依赖转 localenv |
| §8.1 HCI/VMP 主机与集群（**新增，指南 168/173**） | `vdi-hci-host-analyzer` | 主机离线/主机启动失败/平台不可访问/网口聚合/调度不均/RAID/风扇/电源/温度/掉卡 | **HCI/VMP 平台侧（无终端维度）** |
| §8.2 HCI 虚拟存储与 IOM（**新增，指南 169/163**） | `vdi-hci-storage-analyzer` | 数据同步失败/脑裂/磁盘离线/慢盘/存储离线/存储私网/卷创建/扩容/IOM 登录无数据 | **HCI/VMP 平台侧（无终端维度）** |
| §8.3 HCI/VMP 升级与打包（**新增，指南 174**） | `vdi-hci-upgrade-analyzer` | 升级前检查/升级包签名/升级中断/维护模式/升级后存储离线/网卡异常 | **HCI/VMP 平台侧（无终端维度）** |
| §8.4 qemu 控制台与重定向（**新增，指南 126-131**） | `vdi-qemu-analyzer` | qemu 控制台黑屏/控制台键鼠/USB 重定向/控制台音频/镜像编码/智能编码 | **平台侧（无终端维度）** |
| §8.5 aSpace（**新增，指南 160-162**） | `vdi-aspace-analyzer` | aSpace 联动失败/配置不同步/用户认证/自动登录/控制台登录 | **平台侧（无终端维度）** |
| §8.6 PC 工作站（**已拆分，指南 122-125**） | `vdi-workstation-display-analyzer` / `vdi-workstation-input-analyzer` / `vdi-workstation-audio-analyzer` | 抓图/黑屏/花屏/模糊 → display；输入法/键鼠 → input；播放/录音 → audio；多类同时异常按主症状选对应册 | PC 工作站资源侧 |

> **命名对照**：总册 §0 索引把 §7.1–§7.4 记为 `vdi-vdc-*` 形式（如总册写作 vdi-vdc-login-analyzer），
> 实际实现的目录名是 `vdc-*`（`vdc-login-analyzer` 等）——**内容一一对应，仅前缀不同**。
> 另：索引 #56 记为 `vdesk-restart`，实际目录 `vdi-vdesk-restart-analyzer`（原名 `vdesk-reboot`，已对齐索引）。

**阶段 5 路由注意**：

- **§7.2 / §7.7 / §7.9 统一用 `vdc-vm-analyzer`**：原 `vdc-vmstate-analyzer` /
  `vdc-vmcreate-analyzer` / `vdc-vmstart-analyzer` 已合并且目录已删除
  （历史门禁记录）。
- **先读 `/sf/etc/appversion` 首行判定版本分支，再选对应日志名**。先按当前版本选择候选分支，候选表用 group 区分
  `创建-HCI(>=5.6.0)` / `创建-VMP(<5.6.0)` / `状态-HCI(>=5.6.0)` / `状态-VMP(<5.6.0)`。
  - 首行版本号 **>= 5.6.0**（HCI）：`cloudmgrd` / `https.log` / `vtplogd` / `vmmgrd`。
  - 首行版本号 **< 5.6.0（如 `VDI5.5.6`）**（VMP）：`vmapid` / `8861` / `/etc/runtime/*.log` / `vdictrl`。
  - 现场兜底自检：`ps -ef | grep -E "cloudmgrd|vmapid"`——只有 `vmapid` 即 <5.6.0。
  - **版本分界的本质：<5.6.0 的 VDC 与 VMP 服务器交互（经 `vmapid`），>=5.6.0 与 HCI 服务器交互（经 `cloudmgrd`）。**
  - **拿新版日志名去查旧版必然找不到**。
- **合并后候选编号**：01–03 分配/锁定/删除、04–10 创建-HCI、11–17 创建-VMP、
  18–27 开机、28–37 状态-HCI、38–47 状态-VMP。
- **先问「执行者在哪」，再选 skill**。阶段 5 有一半业务**根本不在终端执行**：
  §6.2 UPM、§6.5 同步 IP、§6.6 agent 升级都在**虚拟机内**；
  §7.x 各业务全部在**VDC 平台侧**。**在终端日志里找这些证据必然找不到**，
  不要因为「终端日志里没有」就判「没执行」。
- **§6.7 是三个 skill 不是一条**：`关机`/`重启`/`还原` 分别路由——
  **「开机慢/叫不醒」是 §7.3 `vdc-setuptc-analyzer`（平台侧），不是 §6.7 的关机/重启**。
  **「还原后数据没了」是还原的定义，不是数据丢失故障**（`vdi-vdesk-restore-analyzer`）。
- **「升级」有四个不同对象，最容易错配**：
  ① **终端客户端升级**（`vdi-client-update-analyzer`，§6.4）；
  ② **终端镜像/ROM 升级**（debian `adesk-update.log`、android `SangforUpdater`，同属 §6.4 但结论不同）；
  ③ **虚拟机内 agent 升级**（`vdi-agent-update-analyzer`，§6.6）——**与终端无关**，证据在虚拟机内与 VDC 状态；**Windows 虚拟机**日志在宿主侧 `vmtools/Sfp2v/Log/`（UTF-16LE），**Linux 虚拟机**日志在虚拟机内 `usr/local/sangfor/vdi/log/system.log`（`update_tray`）；
  ④ **模板同步**（`vdc-vmupdate-analyzer`，§7.4）——**不是升级**。
- **登录有三套完全不同的凭据**：**控制台管理员**（`vdc-login-analyzer`，VDC 本地库，**不认 AD 密码**）、
  **终端用户认证**（§1 的 `vdi-client-userauth-analyzer` 等）、
  **虚拟机 SSO**（`vdi-vdesk-sso-analyzer`）。**「AD 改了密码登不进控制台」是正常**。
- **单点登录的分层边界**：`vdi-vdesk-sso-analyzer` 的**终端侧只能证明「凭据采集并上送」**，
  **虚拟机自动登录结果必须在虚拟机 `vdsso.log` 取证**。原通用领域 skill `vdi-vdsso-analyzer`
  已整体并入本 skill（其 20 条虚拟机侧判据现为业务 skill 的 cause 11–30），不再单独路由。
- **UPM 有两个 skill**：`vdi-vdesk-upm-analyzer`（虚拟桌面，8 端）与 `vdi-sbc2-upm-analyzer`（sbc2 远程应用，3 端）。
  **两者服务端 `upmsvc` 是同一套、四断点顺序相同**（日志→特权→控制层→上报），差别只在**触发会话**
  （sbc2 由 `SBCSession` 触发）。原通用领域 skill `vdi-upm-analyzer` 的 20 条判据已分别并入这两个 skill。
- **电源类判据是 VDC 的 `[动作] 成功/失败`，且 `失败` 是 WARN**——
  **只按 ERROR 级别筛日志会漏掉全部电源操作失败**；`7040037/38/39` 是**保护不是故障**。
- **主题更新「回退到默认」往往是有意的清理**（`RegResetClientUIOptions`/`runRemoveTheme`/`disableCustomUI`），
  不是同步失败；**只有 windows 立即生效**，其余端需重启。

**阶段 4 路由注意**：

- **先按通道名定位，再查端支持面**。「速查表里有这条」≠「本端支持这条」——虚拟打印仅 windows/linux、
  磁盘映射仅 windows、视频重定向仅 android4/8、网页视频仅 debian、手写屏仅 debian。
- **`SFMMR` 是歧义通道**：视频重定向（#27，android）与网页视频（#28，debian，H5 子类型）**共用**。
  仅凭 `SFMMR` 无法定业务，**必须看端 + H5 子类型**。
- **剪贴板通道名源文档冲突**：§5.12 速查表写 DVC `RVL_DYNVC_RVLCLIP`，windows 分册写 SPICE `clipboard`
  子通道。**两处都要查**，不要用一处否认另一处。
- **同为“USB 类”但业务不同**：`§5.6 通用 USB`、`§5.7 高拍仪 UVC`、`§5.10 磁盘映射（U 盘优先走这里）`。
  **U 盘不映射应优先配磁盘重定向策略，而不是加 USB 白名单**——这是分册明确的选型边界。
- **§5.6 USB 只有一个 analyzer**：`vdi-vdesk-usbredir-analyzer`。原先按「故障阶段」拆出的
  `vdi-vdesk-usbmap-analyzer` 已合并进来，19 条根因按 4 阶段组织（策略过滤 → 终端枚举 →
  通道上送 → 虚拟机侧），**不要再找 `usbmap` 这个 skill**。
- **USB「看起来不映射」的四种形态必须分开查**：
  ① **策略不过** → 设备列表里**根本没有**该设备（`GetUsbPolicy`/白名单/黑名单）；
  ② **枚举到但打不开** → `libusb open <vid>:<pid> failed` 或
     `Device is in use by another application`（被本地驱动/软件独占）；
  ③ **通道池满** → `cannot get free usb channel`，设备留在瘦终端本地不映射；
  ④ **U 盘** 优先走 §5.10 磁盘映射策略，而不是加 USB 白名单。
- **同为“屏类”但业务不同**：`§5.8 手写屏 = debian DisplayLink/evdi（虚拟显示设备）`，
  `§5.9 触摸屏 = inputs 通道（方案 A）或 USB 映射（方案 B）`——**手写屏不走 USB 重定向**。
- **“导航栏点不了”不是故障**：触摸屏方案 B 下触摸全进虚拟机，终端本地导航栏收不到是设计使然，加鼠标即可。
- **`MRxNetDisk` 是 IOCTL 控制码，不是通道名**；grep 磁盘通道用 `disk` / `DiskChannel`。

**阶段 3 路由注意**：

- **input 三向分流**：虚拟桌面 input 走 SPICE `inputs` 通道 + 虚拟机 agent（`VD_AGENT_MOUSE_STATE`）；
  sbc1 input 走 NGS/RDP `TGS_INPUT` + `app_agent`；sbc2 input 走 `xinput`/`sdxinput.exe` + FastIPC。
  **同一现象“键鼠无反应”在三条栈上的日志位置毫无重叠**，先按会话形态（整桌面 / sbc1 应用 / sbc2 应用）判栈。
- **水印三向分流**：**三条栈的水印都在终端（客户端）绘制，与虚拟机无关**。
  区别只在第 6 步怎么画：虚拟桌面 windows/mac/android4/android8 画在**独立半透明水印窗口/视图**上
  （`m_hWaterMark` / `WaterMarkView`），linux/debian 合成进会话画面，aphone 独享桌面由 `VDHook` 注入图层；
  sbc1/sbc2 水印 100% 在客户端合成。**`WinserverWaterMark.exe` 只用于远程应用（RDP/SRAP）场景
  （客户端为 iOS/aPhone 远程应用时，画面在服务器端就带水印）**，虚拟桌面链路里没有它，
  虚拟桌面水印排障**只在终端查**（详见各端 `client-vdesk-watermark-*.md`）。
- **SGAX 与 SGAX2 已合并为一个 skill（`vdi-vdesk-3d-analyzer`），但代次仍不能混**：
  该 skill **第 0 步就是判代次**，调用方不需要先自己判，但必须把「虚拟机 OS + 终端类型」一起给进去——
  **看 fastpath PCI `0x1010` 与 `libsgax` 在不在——在即 SGAX 1.0；看 `SdxMixFrame`/`SangforGPU`/
  `SPICE_MSG_DISPLAY_SDX_FRAME_DATA`——在即 SGAX2**。两者链路、支持端（SGAX2 仅 windows/debian；
  **android4/android8/mac/linux 只支持 SGAX 1.0**）、上限帧率（60 vs 144fps）、回退路径均不同。
  **只拿到「3D 有问题」这一句时不要猜代次**，把两端信息补齐再进 skill。
- **黑屏不是一种故障**：虚拟桌面 `vdi-vdesk-display-analyzer` 把“黑屏”拆成四类（从未绘制 / 冻结在末帧 /
  surface 解码失败 / 防截屏策略），路由到它之后由 skill 内部按阶段继续分流，**不要看到“黑屏”就只调它**，
  若同时有 3D 特征则同时纳入 `vdi-vdesk-3d-analyzer`（由它内部判代次）。
- **sbc2 任务栏进程粒度**（`vdi-sbc2-sessions-analyzer`）：windows 每窗口一实例、mac 每 serverId 一进程、
  linux 无任务栏进程。**不要凭进程数断言异常**。

**阶段 2 路由注意**：

- **连接与重连不要混调**：`vdi-*-connect-analyzer` 判“连没连上”，`vdi-*-reconnect-analyzer` 判
  “断了之后该不该恢复”。用户说“连不上”走 connect，说“总是掉线/不恢复”走 reconnect。
- **sbc1/sbc2 判别优先看端口与二进制**，不要看“远程应用”这个名字：
  `SBCSession_<id>.log` 存在即 sbc2；`SRAPWorker.log`/`app_shell.log` 为 sbc1 侧。
- **sbc2 重连的源文档覆盖最薄**（三份端分册均无独立章节，仅总册 §3.3 给通用机制），
  该 skill 会主动标注“依据不足”，不得把它当作端特有根因的权威来源。
- **debian 的 sbc2 口径冲突**（§3.13 支持 vs §3.17 不支持），按业务矩阵不纳入，遇到时改用通用 skill。

**业务流路由约定**：

- 业务流 skill 的**支持端是硬边界**：终端不在支持端内时不适用本业务，不得据此下结论，应改用上表的
  对应业务 skill（如 `vdi-vdesk-display-analyzer`）或换业务核对。
- 每条业务 skill 的 references/*-cause-catalog.md 是该业务候选根因的权威清单；更新候选时同步更新 catalog 与 SKILL.md。
- §1.4 与 §1.5 成对：两者同走 8870，同时断开时优先按网络层排查，而非分别归因服务异常。
- 阶段 3 的 20 个业务 skill 已全部落地；原「通用领域」层（`vdi-upm-analyzer` / `vdi-display-analyzer` /
  `vdi-diskmap-analyzer` / `vdi-vdsso-analyzer`）已整体并入对应业务 skill 并删除，
  其候选根因成为业务 skill 的 cause 编号尾段。

**共同约定**：

- SKILL 名称必须与表中**完全一致**（小写、连字符），下游 agent 按名称调用。
- 触发条件**优先以 context 中实际存在的日志路径为准**，关键字为辅助判断。

## 业务流 → SKILL 映射表（阶段 6：客户端本地环境 / 人工常见案例）

> 阶段 6 覆盖**不在请求链路上**、由终端本机环境引起的故障（来源：《客户端场景分析.xlsx · 常见案例分析》
> 人工梳理的 36 条现场案例）。**入口判据：先分清"仅单台终端异常"还是"全局异常"**——
> 全局异常走阶段 1~5；单台异常走本节。每组的具体场景与 Q 号见
> [client-localenv-steps.md](../../skills/vdi-client-localenv-analyzer/references/client-localenv-steps.md)。

| 业务（总册） | SKILL | 触发信号 | 支持端 |
|---|---|---|---|
| §C.1 客户端运行环境（启动闪退/安装升级/组件缺失/控件/端口/进程） | `vdi-client-localenv-analyzer` | `多显卡`/`nvd3dum`/`atiogl`/`librvlclip`/`0xc0000005`/`1603`/`1604`/`1605`/`expand.exe`/`dpx.dll`/`CAB`/`UsbHub`/`JGZL`/`安装控件`/`RemoteAppClient`/`OTC`/`15000`/`SangforPromoteService`/`53430`/`sdxc_agent`/`rvlsession`/address already in use；有 dump 转 windump | 8 端 |
| §C.2 本地网络与安全环境（代理/防火墙/杀软/DNS/TLS/登录页空白） | `vdi-client-localenv-analyzer` | `proxy`/`407`/`防火墙`/`firewall`/`杀软`/`拦截`/`联软`/`SDP`/`云助手`/`nslookup`/`DNS`解析异常/`TLS`/`schannel`/登录页空白 | 8 端 |
| §C.3 登录态·显示输入·性能·定制包·报表·语言（本机环境其余场景） | `vdi-client-localenv-analyzer` | `查询VDI客户端登录状态超时`/`已存在VDI连接`/`已打开一个资源`/`temp`策略/注销后无法登录/`黑边`/`DPI`/`双屏`/`导航条`/`全屏遮挡`/`输入法`/`VNC`键鼠无响应/`CommonUsb2`/`硬解`/`风华二号`/`二维码`/不自动连 VDC/`CSCM`/`xdlp`/`繁体`/乱码/`硬件特征码`/`IO Control`；有 ETL 转 `win-etl-analyzer` | 8 端 |

## 业务流 → SKILL 映射表（阶段 5 增补：客户端功能 / 虚拟机 / 工作站 / VDC 管理面）

> 本表为阶段 5 的增补业务面，均为**骨架型 analyzer**：候选根因标注「待现场验证」，
> 命中后按 SKILL.md 的候选根因逐条做只读验证，用真实日志/dump 回填后再去除骨架标注。
> 支持端列按各业务的「关联端」填写；含 VDC/虚拟桌面/SBC/PC 工作站的技能已生成对应分册，不再按单一终端过滤。

| 业务流 | SKILL 名称 | 触发信号（context/描述含） | 支持端 |
|---|---|---|---|
| 上电自启动 / 开机动画 / 恢复出厂 / 终端硬件 | `vdi-client-feature-analyzer` | `PowerOnAfterPowerLoss`/`bootanimation.zip`/`bootanim`/`factory_reset`/`reset_rom`/`DIMM`/`SMART`/`fan speed`；不含远程唤醒 | windows/mac/linux/debian/android4/android8 + VDC |
| 终端/客户端日志导出（一键收集/日志工具） | `vdi-client-logger-analyzer` | `log_collect`/`log_manifest`/`No space left`/`Permission denied`/`upload timeout`/`tar failed` | windows/mac/linux/debian/android4/android8 + VDC |
| 安全监测 / 准入与合规检查 | `vdi-client-safelogin-analyzer` | `safelogin`/`nac service`/`compliance_fail`/`false_positive`/`policy_deny`/`certificate verify` | windows/linux/mac |
| 终端自助运维 / 自助报障 / 自助修复 | `vdi-client-selfservice-analyzer` | `selfservice`/`self_service`/`repair failed`/`task exit`/`repair done` | windows/mac/linux/debian/android4/android8 + VDC |
| 防截屏（终端侧执行） | `vdi-client-anti-screenshot-analyzer` | `AntiScreenshot`/`anti_screenshot`/`SetWindowDisplayAffinity`/`whitelist`/`BitBlt` | windows/linux/mac + VDC |
| 客户端进程崩溃 / 闪退 | `vdi-client-crash-analyzer` | `EXCEPTION_ACCESS_VIOLATION`/`0xc0000005`/`0xc0000409`/`VIDEO_TDR_FAILURE`/`MiniDumpWriteDump`/`SIGSEGV` | windows/mac/linux/debian/android4/android8 + VDC |
| 信创终端依赖包缺失 / OS 兼容 | `vdi-client-syscompat-analyzer` | `libssl.so`/`GLIBC_2.`/`libQt`/`dpkg`/`rpm`/`Kylin`/`UnionTech` | windows/linux/mac |
| 桌面快捷方式 / 图标异常 | `vdi-client-shortcut-analyzer` | `shortcut`/`desktop`/`IconCache`/`icon_decode`/`target not found` | windows/linux/mac |
| TCI 资源接入 / 镜像加载（终端侧） | `vdi-client-tci-analyzer` | `TCI boot`/`bootstrap`/`image download`/`progress stalled`/`tci resource` | TCI 客户端 + VDC |
| 虚拟机内信创依赖包 / OS 兼容 | `vdi-agent-syscompat-analyzer` | `libssl.so`/`GLIBC_2.`/`ModuleNotFoundError`/`dpkg`/`dependency conflict`/`UnionTech` | 虚拟桌面-Windows/Linux / SBC1 / SBC2 / PC 工作站 |
| 虚拟机 AD 加域 / 域认证 | `vdi-agent-adauth-analyzer` | `SRV record`/`ldap._tcp`/`KRB_AP_ERR_SKEW`/`clock skew`/`computer account`/`STATUS_LOGON_FAILURE` | 虚拟桌面-Windows/Linux / SBC1 / SBC2 / PC 工作站 |
| 虚拟机应用优化助手 | `vdi-agent-tools-analyzer` | `optimize`/`task_id`/`app_opt`/`tuning`/`rollback failed` | 虚拟桌面-Windows/Linux |
| 虚拟机锁屏 / 解锁 | `vdi-vdesk-screenlock-analyzer` | `screenlock`/`LockWorkStation`/`idle timeout`/`unlock failed`/`session resume` | windows/mac/linux/debian/android4/android8 + 虚拟桌面-Windows/Linux |
| PC 工作站抓图与编码 | `vdi-workstation-display-analyzer` | `DXGI`/`xcapture`/`encoder init failed`/`h264`/`bitrate`/`black screen` | windows/linux/mac + PC 工作站 |
| PC 工作站输入法同步 / 键鼠输入 | `vdi-workstation-input-analyzer` | `IME`/`ImmGetContext`/`xinput`/`keyboard`/`mouse`/`focus window` | windows/linux/mac + PC 工作站 |
| PC 工作站音频播放 / 录音 | `vdi-workstation-audio-analyzer` | `WASAPI`/`audio endpoint`/`sample rate`/`WaveOut`/`record permission`/`audio driver` | windows/linux/mac + PC 工作站 |
| 虚拟机模板制作 / 更新 / 锁定 / 派生 | `vdc-vm-template-analyzer` | `template create failed`/`template lock`/`template update failed`/`derive failed` | 平台侧（与终端无关） |
| 虚拟机创建 / 分配 / 开关机 / 锁定 / 删除 | `vdc-vm-analyzer` | `vm create failed`/`assign failed`/`power on failed`/`vm locked`/`delete failed` | VDC + 虚拟桌面-Windows/Linux |
| 用户导入导出 / 停用 / 锁定 | `vdc-user-analyzer` | `user_import`/`user_export`/`invalid row`/`disable`/`account locked`/`batch timeout` | 平台侧（与终端无关） |
| 角色组 / 管理员权限分配 | `vdc-role-analyzer` | `role permission`/`role bind`/`builtin role`/`admin locked`/`403` | 平台侧（与终端无关） |
| 策略组绑定 / 下发 | `vdc-policy-analyzer` | `policy bind`/`policygroup`/`policy push failed`/`policy priority`/`policy version` | 平台侧（与终端无关） |
| 资源组 / 桌面池 / 资源分配 | `vdc-resource-analyzer` | `resource group`/`pool capacity`/`assign conflict`/`entitlement`/`pool mode` | 平台侧（与终端无关） |
| PC 工作站纳管 / 分组 / 分配 | `vdc-workstation-analyzer` | `workstation manage failed`/`workstation group`/`workstation offline`/`version mismatch` | VDC + PC 工作站 |
| 池模式个人盘创建 / 分配 / 回收 | `vdc-privdisk-analyzer` | `privdisk create failed`/`privdisk assign failed`/`recycle`/`drive letter`/`quota` | 平台侧（与终端无关） |
| 主题商城上架 / 下发 / 终端联动 | `vdc-themestore-analyzer` | `theme upload`/`publish validation`/`theme push failed`/`theme version`/`checksum` | 平台侧（与终端无关） |
| 远程应用服务器（SBC）纳管 / 发布 / 授权 | `vdc-sbcserver-analyzer` | `sbc register`/`app publish failed`/`license`/`session service`/`port mismatch` | VDC + SBC1 + SBC2 |
| 终端纳管 / 分组 / 策略下发 | `vdc-terminal-analyzer` | `terminal register`/`terminal offline`/`terminal group`/`policy push failed`/`terminal version` | VDC + windows/mac/linux/debian/android4/android8 |
| 打印服务器 / 打印策略 | `vdc-printer-analyzer` | `print server`/`print policy`/`printer driver`/`print queue`/`spooler` | 平台侧（与终端无关） |
| TCI 模板制作下发 / TCI 终端 / 镜像 | `vdc-tci-analyzer` | `tci template`/`tci publish failed`/`tci terminal`/`image checksum`/`progress stalled` | 平台侧（与终端无关） |
| VDC 内置数据库异常 / 损坏 / 备份恢复 | `vdc-database-analyzer` | `disk full`/`maxclients`/`InnoDB`/`corrupt`/`backup failed`/`restore failed` | 平台侧（与终端无关） |

## 文件类型 → DSH 受控工具

上表按问题症状路由；本节按文件类型约束取证方式。规则包不执行 Bash、Python 或本地脚本。

| 文件类型 | DSH 入口 | 说明 |
|---|---|---|
| *.sq3 | support_sqlite_schema / support_sqlite_query | 只读查看表结构和执行 SELECT/WITH；不调用 sqlite3 CLI |
| *.dmp / *.DMP / *.mdmp | support_dump_analyze | 离线读取转储字段、引擎状态和限制 |
| *.evtx | support_evtx_analyze | 按时间、Event ID、级别、Provider、Channel 或关键字筛选并核对覆盖状态 |
| *.etl | support_etl_analyze | 按时间窗或 `max_chunks` 读取摘要与覆盖限制 |
| ProcMon XML | support_procmon_analyze | 先全局摘要，再按进程、PID、操作、结果、失败事件或时段筛选代表性事件 |

二进制文件不得用文本读取或 grep 推测内容。工具不可用或格式未覆盖时如实记录缺口，不静默降级，不伪造解析结果。
