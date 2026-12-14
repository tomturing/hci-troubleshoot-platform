# debian瘦终端 日志知识库

> 本文档由平台架构文档 `references/client-platform-debian.md` 的"日志文件"章节抽取并补充而成；
> §3.17 业务链路关键节点日志依据 `references/client-debian-业务流程.md`（VDI5.9.6R1，源码核对）整合。
> 用途：指导 LLM 在排障时按本端类型分析问题相关日志。

## 1. 日志目录结构

> 本节由「1.1 布局树（顶层分区）+ 1.2 目录规则表（行自包含，含完整相对路径）」组成。

### 1.1 布局（顶层分区）

debian 瘦终端基于 Debian Linux 系统，下述目录树为终端日志收集功能打包后的 `var/log` 目录结构，顶层分区相对位置如下：

```
var/log/
├── adesk-update.log            # 升级前端日志
├── apt/                        # apt 包管理日志
├── auth.log / boot.log / kern.log / syslog / system.log / user.log / debug / daemon.log / messages  # 系统与 adesk 日志
├── bugreport/                  # 进程崩溃堆栈
├── displaylink / displaylink-base-install-log.txt  # 多屏显示驱动日志
├── edid/.../card0-HDMI-A-*/edid  # HDMI 显示器 EDID 数据
├── lightdm/                    # 显示管理器日志
├── NetStatus/                  # 网络延时上报数据
├── spicec/                     # SPICE 独享桌面客户端日志
└── Xorg.0.log                  # Xorg 日志
```

各分区详细规则见 1.2。

### 1.2 目录规则表

| 目录（完整相对路径） | 日志文件 | 用途 | 归档/时效 | 读取方式 | 注意 |
|---|---|---|---|---|---|
| `var/log/` | 2026-04-14.tar.gz | 按日期命名的历史日志打包文件 | 归档 | 需解压 | 可能有多份，日期因环境而异 |
| `var/log/` | adesk-update.log | 系统更新前端日志，记录系统更新检查和安装流程 | — | 文本 | — |
| `var/log/apt/` | eipp.log.xz | apt 包安装指令日志 | — | 需解压 | xz 压缩 |
| `var/log/apt/` | history.log | apt 包管理历史日志 | — | 文本 | history.log.*.gz 为备份 |
| `var/log/apt/` | term.log | apt 包管理终端输出日志 | — | 文本 | term.log.*.gz 为备份 |
| `var/log/` | auth.log | 系统登录认证日志，记录 PAM/SSH 等系统级认证事件 | — | 文本 | auth.log.1 为备份 |
| `var/log/` | boot.log | 系统启动日志 | — | 文本 | boot.log.* 为备份 |
| `var/log/` | btmp | 登录失败记录 | — | 需 root | utmp 格式；btmp.1 为备份 |
| `var/log/` | bugreport/ | 进程崩溃相关的堆栈目录，记录 SPICE 客户端故障信息 | — | 文本 | 仅 x86，libbugreport |
| `var/log/` | camera_clnt.log | 高拍仪优化的日志，摄像头设备重定向到虚拟机的客户端逻辑 | — | 文本 | — |
| `var/log/` | clean_os_vendor.log | （源树列出，无注释） | — | 文本 | — |
| `var/log/` | daemon.log | 系统守护进程日志 | — | 文本 | daemon.log.1 为备份 |
| `var/log/` | debug | 系统调试日志 | — | 文本 | debug.1 为备份 |
| `var/log/displaylink/` | （驱动日志） | DisplayLink 多屏显示驱动日志，用于 DisplayLink USB 显示适配器 | — | 文本 | displaylink-base-install-log.txt 为安装日志 |
| `var/log/` | displaylink-base-install-log.txt | DisplayLink 驱动安装日志 | — | 文本 | — |
| `var/log/` | dpkg.log | dpkg 包安装日志 | — | 文本 | dpkg.log.1 为备份 |
| `var/log/edid/.../card0-HDMI-A-1/edid` | edid | HDMI 显示器 1 的 EDID 数据，定位显示分辨率/识别异常 | — | 需 root | 二进制 EDID；路径含 PCI 设备地址，因环境而异 |
| `var/log/edid/.../card0-HDMI-A-2/edid` | edid | HDMI 显示器 2 的 EDID 数据，定位多显示器识别异常 | — | 需 root | 二进制 EDID；路径含 PCI 设备地址，因环境而异 |
| `var/log/` | fontconfig.log | 字体配置缓存日志 | — | 文本 | — |
| `var/log/` | kern.log | 内核日志，记录定制修改的 USB 核心驱动（usbcore）和 UVC 摄像头驱动（uvcvideo）模块的内核层信息 | — | 文本 | kern.log.1.gz 为备份 |
| `var/log/` | kmsg | kmsg 打印的内核日志，定位驱动、硬件、USB、网卡等内核层异常 | — | 需 root | 内核 ring buffer 文本 |
| `var/log/` | lastlog | 用户最后登录时间记录 | — | 需 root | lastlog 格式 |
| `var/log/lightdm/` | lightdm.log | lightdm 显示管理器日志 | — | 文本 | lightdm.log.old 为旧日志 |
| `var/log/lightdm/` | x-0.log | lightdm X 会话日志 | — | 文本 | x-0.log.old 为旧日志 |
| `var/log/` | lost+found | fsck 恢复的孤立文件 | — | 需 root | 目录 |
| `var/log/` | messages | 系统消息日志 | — | 文本 | messages.1.gz 为备份 |
| `var/log/` | moreSysMessage | 系统扩展消息记录 | — | 文本 | — |
| `var/log/NetStatus/` | 2026-04-10（如） | 网络延时上报数据 | — | 文本 | 按日期命名 |
| `var/log/` | private | 私有目录 | — | 需 root | 目录 |
| `var/log/spicec/` | spicec.log | SPICE 协议虚拟桌面客户端主程序及所有 SPICE 相关动态库的日志（远程桌面显示、键鼠输入转发、音频、USB 重定向、光标同步、SRAP 加速传输、H5 应用重定向、3D 加速渲染、视频编解码、多媒体重定向、极域离线模式、网络唤醒等） | — | 文本 | — |
| `var/log/` | syslog | 系统全局日志 | — | 文本 | syslog.1 为备份 |
| `var/log/` | system.log | 系统日志、adesk-ec 日志 | — | 文本 | — |
| `var/log/` | themeLog | 主题/配置同步日志 | — | 文本 | — |
| `var/log/` | user.log | adesk agent 日志 | — | 文本 | user.log.1 为文件备份 |
| `var/log/` | wtmp | 登录历史记录 | — | 需 root | utmp 格式 |
| `var/log/` | Xorg.0.log | Xorg 日志，记录 X 服务器初始化、显卡、显示模式、输入设备等 | — | 文本 | Xorg.0.log.old 为上次启动备份 |

> 说明：日志分散在多个文件中：`system.log` 记录系统与 adesk-ec 日志，`user.log` 记录 adesk agent 日志，`spicec/spicec.log` 记录 SPICE 协议独享桌面会话日志，`kern.log`/`kmsg` 记录内核日志，`adesk-update.log` 记录升级日志。各模块对应的日志文件详见 §2（数据来源：源文档 `## 模块列表` 的"日志文件"列）。
>
> 注：源文档 `### 日志目录结构` 子章节的目录树已原样复制展开为上方 1.1 / 1.2，未省略任何条目。

## 2. 日志文件清单

| 日志文件 | 所属模块 | 格式 | 说明 |
|---|---|---|---|
| system.log | adesk-agent / adesk-monitor / adesk-client / adesk-ipconflict / adesk-bar / adesk-power-manager / adesk-screen-lock / adesk-lanswitch-frontend / adesk-power / adesk-shortcut / adesk-ethwatch / auth_ukey / adesk-hints-frontend / adesk-update-frontend / adesk-autotest / send_msg2unixsock / adesk-ec / adesk-nw / libExUtils / libmxml / adesk-base / adesk-bootanimation / adesk-kao | "时间 TAG 进程名称[pid]: 函数名称:源码文件:行号 日志内容" | 系统日志、adesk-ec 日志，记录瘦客户端 agent 主控、VDC 通信、会话管理、心跳保活、定时开关机、信息上报、IP 冲突检测、任务栏/电源/锁屏/网络切换前端、UKey 认证、EasyConnect Node.js 客户端等所有 adesk 侧模块日志 |
| user.log | adesk-agent（user.log） | "时间 TAG 进程名称[pid]: 函数名称:源码文件:行号 日志内容" | adesk agent 日志，记录与 VDC 控制器通信、桌面会话生命周期管理、配置下发、心跳保活、定时开关机、信息上报等；user.log.1 为文件备份 |
| user.log.1 | adesk-agent（备份） | "时间 TAG 进程名称[pid]: 函数名称:源码文件:行号 日志内容" | user.log 的备份文件，日志滚动后保留上一份 |
| spicec/spicec.log | adesk-spicec / libsrap-transport / libproxyRequest / libos_apc / librvlprinter / libusbredirhost / libusbredirparser / libusb-1.0 / libuvc / libmix264clnt / libs264 / libSpiceUtils / libglad / libmmr / libmmr_backend_player / libmmr_dummy_player / libredu / adesk-redu / wakeonlan / libyuv / libmd / librc4 / libsf_xrandr / libtinyxml / libjemalloc | "时间 级别 [pid:tid] [源码文件:行号:函数名] 日志内容" | SPICE 协议虚拟桌面客户端主程序及所有 SPICE 相关动态库的日志，记录远程桌面显示、键鼠输入转发、音频播放/录制、USB 重定向、光标同步、SRAP 加速传输、H5 应用重定向、3D 加速渲染、视频编解码（MIX264/S264/H.264/MJPEG）、多媒体重定向、极域离线模式、网络唤醒等核心功能 |
| sgax_log | libsgax（3D 加速渲染） | "时间 级别 [pid:tid] [源码文件:行号:函数名] 日志内容" | 3D 加速渲染动态库日志，提供 OpenGL 硬件加速渲染能力，对接 SPICE 显示通道进行 GPU 渲染 |
| camera_clnt.log | libcameraclnt（高拍仪/摄像头重定向） | "时间 级别 [pid:tid] [源码文件:行号:函数名] 日志内容" | 高拍仪优化的日志，摄像头设备重定向到虚拟机的客户端逻辑 |
| kern.log | adesk-kernel（usbcore.ko, uvcvideo.ko） | 内核日志格式 | 内核日志，记录定制修改的 USB 核心驱动（usbcore）和 UVC 摄像头驱动（uvcvideo）模块的内核层信息；kern.log.1.gz 为备份 |
| kmsg | 内核 | 内核 ring buffer 文本 | kmsg 打印的内核日志，定位驱动、硬件、USB、网卡等内核层异常 |
| adesk-update.log | adesk-update-frontend（升级） | 文本日志 | 系统更新前端日志，记录系统更新检查和安装流程 |
| auth.log | 系统登录认证 | syslog 格式 | 系统登录认证日志，记录 PAM/SSH 等系统级认证事件；auth.log.1 为备份 |
| boot.log | 系统（启动） | 文本日志 | 系统启动日志；boot.log.* 为备份 |
| daemon.log | 系统（守护进程） | syslog 格式 | 系统守护进程日志；daemon.log.1 为备份 |
| debug | 系统（调试） | syslog 格式 | 系统调试日志；debug.1 为备份 |
| syslog | 系统 | syslog 格式 | 系统全局日志；syslog.1 为备份 |
| messages | 系统 | syslog 格式 | 系统消息日志；messages.1.gz 为备份 |
| dpkg.log | dpkg（包安装） | dpkg 日志格式 | dpkg 包安装日志；dpkg.log.1 为备份 |
| apt/history.log | apt（包管理） | apt 日志格式 | apt 包管理历史日志；history.log.*.gz 为备份 |
| apt/term.log | apt（包管理） | apt 日志格式 | apt 包管理终端输出日志；term.log.*.gz 为备份 |
| apt/eipp.log.xz | apt（包管理） | apt 日志格式（xz 压缩） | apt 包安装指令日志 |
| Xorg.0.log | Xorg（X 服务器） | Xorg 日志格式 | Xorg 日志，记录 X 服务器初始化、显卡、显示模式、输入设备等；Xorg.0.log.old 为上次启动备份 |
| lightdm/lightdm.log | lightdm（显示管理器） | 文本日志 | lightdm 显示管理器日志；lightdm.log.old 为旧日志 |
| lightdm/x-0.log | lightdm（X 会话） | 文本日志 | lightdm X 会话日志；x-0.log.old 为旧日志 |
| displaylink | displaylink-base（多屏显示驱动） | 文本日志 | DisplayLink 多屏显示驱动日志，用于 DisplayLink USB 显示适配器；displaylink-base-install-log.txt 为安装日志 |
| fontconfig.log | fontconfig（字体配置） | 文本日志 | 字体配置缓存日志 |
| bugreport | adesk-spicec（崩溃堆栈） | 堆栈文本 | 进程崩溃相关的堆栈目录，记录 SPICE 客户端故障信息（仅 x86，libbugreport） |
| edid/.../card0-HDMI-A-1/edid | 显示（EDID） | 二进制 EDID | HDMI 显示器 1 的 EDID 数据，定位显示分辨率/识别异常 |
| edid/.../card0-HDMI-A-2/edid | 显示（EDID） | 二进制 EDID | HDMI 显示器 2 的 EDID 数据，定位多显示器识别异常 |
| NetStatus/2026-04-10 | 网络（延时上报） | 文本日志 | 网络延时上报数据，按日期命名 |
| moreSysMessage | 系统（扩展消息） | 文本日志 | 系统扩展消息记录 |
| themeLog | 主题（配置同步） | 文本日志 | 主题/配置同步日志 |
| 2026-04-14.tar.gz | 全模块（历史打包） | tar.gz 归档 | 按日期命名的历史日志打包文件，可能有多份 |
| btmp / btmp.1 | 系统（登录失败） | utmp 格式 | 登录失败记录 |
| wtmp | 系统（登录历史） | utmp 格式 | 登录历史记录 |
| lastlog | 系统（最后登录） | lastlog 格式 | 用户最后登录时间记录 |
| lost+found | 文件系统 | 目录 | fsck 恢复的孤立文件 |
| private | 系统 | 目录 | 私有目录 |

> 日志格式说明（源 §2 日志格式说明）：
>
> - `spicec/spicec.log` 格式：`"时间 级别 [pid:tid] [源码文件:行号:函数名] 日志内容"`，例如 `2026-04-10 14:12:29 INFO  [4781:4789] [red_client.cpp:RedClient::setup_sdxn] sdx init sdx-net`。其中 `2026-04-10 14:12:29` 是日志时间，`INFO` 是日志级别，`4781` 是进程号，`4789` 是线程号，`RedClient::setup_sdxn` 是函数名，`red_client.cpp` 表示 `red_client.cpp` 文件第 1010 行打印的日志，其余为日志内容。
> - `user.log` 格式：`"时间 TAG 进程名称[pid]: 函数名称:源码文件:行号 日志内容"`，例如 `Dec 14 11:51:38 adesk adesk-agent[637]: readline:util.c: recvn finish, no data recv`。其中 `Dec 14 11:51:38` 是日志时间（本年），`adesk` 是 TAG，`adesk-agent` 是进程名，`637` 是进程号，`readline` 是函数名，`util.c` 表示 `util.c` 文件第 333 行打印的日志，其余为日志内容。
> - `system.log` 同 `user.log` 格式（adesk 侧各模块通过 libsflog 统一记录）。

## 3. 关键日志列表

按问题类别组织（依据源文档 `### 关键日志文件` 表的 9 类划分 + 源文档 `## 功能列表` 功能模块）：

| 业务功能 | 关键节点 | 关键日志 | 日志文件 | 说明 |
|---------|---------|---------|---------|---------| 
| 会话进程 | 会话进程启动 | `starting 0.12.5` | spicec.log | 虚拟桌面会话进程启动 |
| 会话进程 | 会话进程启动 | `rctype: VIRTUALDESK` | spicec.log | 访问资源为虚拟桌面 |
| 会话进程 | main通道初始化 | `main channel 1-0 init, client` | spicec.log | 主通道初始化 |
| 会话进程 | main通道初始化 | `channel main 1-0 start work main thread` | spicec.log | main（主）通工作道线程启动 |
| 会话进程 | 虚拟配置解析 | `set vm graphic card type to 0(VM_GRAPHIC_CARD_NOT_FOUND), _is_configured_to_3d_vm 0, _is_3d_vm_confirmed 0` | spicec.log | 设置虚拟机显卡类型，VM_GRAPHIC_CARD_NOT_FOUND表示2D虚拟机 |
| 会话进程 | usb映射配置解析 | `[WhiteList] Usb Filter info ` | spicec.log  | usb白名单，如果设备的pid、vid在白名单里，则该设备强制走映射 |
| 会话进程 | usb映射配置解析 | `[BlackList] Usb Filter info ` | spicec.log  | usb黑名单，如果设备的pid、vid在黑名单里，则该设备禁止映射 |
| 会话进程 | HEDC配置解析 | `VDCConfigData::parse_Mix264Conf] HEDC config，enable:1, enable_hevc:0, frame_rate:60, quality:80, proxy_uniq_proto:0,enable_progressive_display: 0 ` | spicec.log  | 解析vdc策略下分的HEDC显示配置，enable为1表示开启了hedc协议，frame_rate表示最大帧率，quality表示最高画质 |
| 会话进程 | 音频配置解析 | `VDCConfigData::parse_AudioConf] audio config, enable:1, playback:(lossy:1, algorithm:1, quality:2), record:(lossy:1, algorithm:1, quality:2) ` | spicec.log  | 解析vdc策略下分的音频配置，enable为1表示开启了用户关联的用户策略开启音频/录音功能，为0则没有开启音频/录音功能 |
| 会话进程 | 音频配置解析 | `VDCConfigData::parse_SmartEncoderConf] <SmartEncoder> enable_optim is false, use default config` | spicec.log  | 解析vdc策略下分的智能编码配置，false表示没有启用智能编码，使用默认配置 |
| 会话进程 | 智能编码卡配置解析 | `VDCConfigData::parse_SmartEncoderConf] SmartEncoder enable:0, codec id:1, codec type:0, codec bitrate:4096` | spicec.log  | 解析vdc策略下分的智能编码配置 |
| 会话进程 | 3D虚拟机配置解析 | `VDCConfigData::parse_EncoderConfig3D] parse encoder 3d config finish,FrameRate3D:144, AverageBitRate3D:20, ProfileLevel3D:2, ImageEncodeFormat3D:1, enable_dual_stream:0, enable_3d_protocol:1 ` | spicec.log  | 解析vdc策略下分的3D虚拟机配置 |
| 会话进程 | 3D虚拟机配置解析 | `VDCConfigData::parse_CameraOptimizationConf] CameraOptimization is_have_camera_mode 1 is_have_camera_fps 1 is_have_camera_clarity 1 is_vdc_camera_optimize 1 ` | spicec.log  | 解析vdc策略下分的高拍仪优化配置 |
| 会话进程 | 水印配置解析 | `VDCConfigData::get_desktop_xml_config] WaterMarkSettings:2, WaterMarkTypeFace:45, WaterMarkBoard:1, WaterMarkTran:70, WaterMarkBoardTran:1, WaterMarkSlope:45, WaterMarkContent:Sangfor WaterMark, WaterMarkColor:4868682, WaterMarkBoardColor:7890020 ` | spicec.log  |  解析vdc策略下分的水印配置 |
| 会话进程 | 通道网络连接 | `RedPeer::connect_to_peer] begin connect, host: 14419758590673827013, link mode: default, link_protol:1 protocol_type: 0(0:TCP, 1:UDP),hedc_enable: 1, proxy_uniq_proto: 0 ` | spicec.log  |  通道连接模式（默认、vdc代理、AD代理、直连），hedc_enable是hedc开关，proxy_uniq_proto是否启用VDC/AD代理、直连），hedc_enable是hedc开关，proxy_uniq_proto是否启用VDC/AD代理时走hedc.host高32位为ip地址（整数），低32为端口 |
| 会话进程 | 给vm发送分辨率列表 | `RedClient::send_resolutions] send resolutions ` | spicec.log  |  分辨率列表里面分辨率 |
| 会话进程 | 给vm发送当前显示器个数 | `RedClient::send_agent_monitors_config] num_of_monitors is 1 ` | spicec.log  |  当前支持多少个屏 |
| 会话进程 | 给vm发送同步分辨率 | `RedClient::send_agent_monitors_config] send size(1920x1080), send position(0x0) ` | spicec.log  |  同步当前分辨率（1920x1080）给虚拟机 |
| 会话进程 | 通道初始化 | `RedChannel::worker_main] channel input 3-0 start work main thread ` | spicec.log  |  input（键鼠输入）通道工作线程启动 |
| 会话进程 | 通道初始化 | `RedChannel::worker_main] channel cursor 4-0 start work main thread ` | spicec.log  |  主屏的cursor（光标）通道工作线程启动 |
| 会话进程 | 通道初始化 | `RedChannel::worker_main] channel display 2-0 start work main thread ` | spicec.log  |  主屏的display（显示）通断工程线程启动 |
| 会话进程 | 通道初始化 | `RedChannel::worker_main] channel display 2-1 start work main thread ` | spicec.log  |  副屏的display（显示）通断工程线程启动，vdc开启了双屏，纵使客户端仅接了一个屏幕，也会创建两个显示通道 |
| 会话进程 | 通道初始化 | `RedChannel::worker_main] channel playback 5-0 start work main thread ` | spicec.log  |  音频放音通道工作线程启动 |
| 会话进程 | 通道初始化 | `RedChannel::worker_main] channel record 6-0 start work main thread ` | spicec.log  |  录音通道工作线程启动 |
| 会话进程 | 通道初始化 | `RedChannel::worker_main] channel cursor 4-1 start work main thread ` | spicec.log  |  副屏的cursor通道工作线程启动 |
| 会话进程 | 通道初始化 | `RedChannel::worker_main] channel usbredir 9-13 start work main thread ` | spicec.log  |  13号的usb映射通道工作线程启动 |
| 会话进程 | 通道初始化 | `RedChannel::worker_main] channel usbredir 9-14 start work main thread ` | spicec.log  |  14号的usb映射通道工作线程启动 |
| 会话进程 | 通道网络连接 | `RedPeer::connect_to_peer] connect success, sockfd: 568, mode: force direct, protocol_type: 0(0:TCP, 1:UDP) ` | spicec.log  |  通道的网络连接成功，protocol_type为0表示tcp连接；protocol_type为1表示udp连接 |
| 会话进程 | 显示通道同步分辨率 | `DisplayChannel::handle_surface_create] receive surface create msessage, id:0, channel_id:0, width:1920, height:1080, format:32, flags:0x1 ` | spicec.log  |  虚拟机内部分辨率同步消息，如果该分辨率跟本地分辨率不一样，可能需要同步分辨率 |
| 会话进程 | 会话主窗口显示 | `Application::show_window] show windows, channel id 0, _is_reconnecting 0, _reconnect_time_begin 0, _show_win_cnt 0 _show_win_init 0 ` | spicec.log  |  显示窗口 |
| 会话进程 | HEDC协议初始化 | `Start init cache manager ` | spicec.log  |  hedc显示协议cache管理器初始化 |
| 会话进程 | HEDC协议初始化 | `Init cache manager success, cache use fb:1, node num:5121, thread count:2 ` | spicec.log  |  hedc显示协议cache管理器初始化成功 |
| 会话进程 | HEDC协议初始化 | `MixDecoder::init] init mix decoder success, smooth enable 0 slider: _log_level 1width 1920, height 1080, plz_thread_num 2 ` | spicec.log  |  hedc显示协议的解码器初始化 |
| 会话进程 | 动态通道创建 | `DvcManager::new_channel] name[SFBRFR] new_channel channel_id=7, instance_nums=0 ` | spicec.log  |  SFBRFR（H5视频页面重定向）动态通道创建 |
| 会话进程 | 动态通道创建 | `DvcManager::new_channel] name[SFBRFRP] new_channel channel_id=8, instance_nums=0 ` | spicec.log  |  SFBRFRP（H5视频页面重定向代理）动态通道创建 |
| 会话进程 | 动态通道创建 | `DvcManager::new_channel] name[SFREDU] new_channel channel_id=9, instance_nums=0 ` | spicec.log  |  SFREDU（极域广播）动态通道创建 |
| 会话进程 | 导航栏关闭会话 | `ProcessExitPrintEvent::response] pid:9330, uid:0, task_name:Name:	adesk-bar, si_int:ffffffff, si_addr:0x2472, si_code:0, si_errno:0, si_signo:15, si_status:-1 ` | spicec.log  |  收到导航栏进程（adesk-bar）发送的关闭会话事件，属于手动关闭会话的正常场景 |
| 会话进程 | 通道断开 | `RedChannel::run] channel usbredir 9-14 disconnect, _action 0 ` | spicec.log  |  13号的usb映射通道断开 |
| 会话进程 | 通道断开 | `RedChannel::run] channel usbredir 9-13 disconnect, _action 0 ` | spicec.log  |  14号的usb映射通道断开 |
| 会话进程 | 通道断开 | `RedChannel::run] channel display 2-1 disconnect, _action 0  ` | spicec.log  |  副屏的display通道断开 |
| 会话进程 | 通道断开 | `RedChannel::run] channel main 1-0 disconnect, _action 3 ` | spicec.log  |  主通道断开 |
| 会话进程 | 通道断开 | `RedChannel::run] channel display 2-0 disconnect, _action 0 ` | spicec.log  |  主屏的display通道断开 |
| 会话进程 | 通道断开 | `RedChannel::run] channel input 3-0 disconnect, _action 0 ` | spicec.log  |  input通道断开 |
| 会话进程 | 通道断开 | `RedChannel::run] channel record 6-0 disconnect, _action 0 ` | spicec.log  |  录音通道断开 |
| 会话进程 | 通道断开 | `RedChannel::run] channel playback 5-0 disconnect, _action 0 ` | spicec.log  |  放音通道断开 |
| 会话进程 | 通道断开 | `RedChannel::run] channel cursor 4-1 disconnect, _action 0 ` | spicec.log  |  副屏的光标通道断开 |
| 会话进程 | 通道断开 | `RedChannel::run] channel cursor 4-0 disconnect, _action 0 ` | spicec.log  |  主屏的光标通道断开 |
| 会话进程 | 通道断开 | `RedChannel::worker_main] channel cursor 4-0 stop work main thread ` | spicec.log  |  主屏的cursor通道工作线程停止 |
| 会话进程 | 通道断开 | `RedChannel::worker_main] channel display 2-0 stop work main thread ` | spicec.log  |  主屏的display通道工作线程停止 |
| 会话进程 | 通道断开 | `RedChannel::worker_main] channel playback 5-0 stop work main thread ` | spicec.log  |  主屏的放音通道工作线程停止 |
| 会话进程 | 通道断开 | `RedChannel::worker_main] channel record 6-0 stop work main thread   ` | spicec.log  |  主屏的录音通道工作线程停止 |
| 会话进程 | 通道断开 | `RedChannel::worker_main] channel usbredir 9-13 stop work main thread ` | spicec.log  |  13号的usb映射通道工作线程停止 |
| 会话进程 | 通道断开 | `RedChannel::worker_main] channel usbredir 9-14 stop work main thread ` | spicec.log  |  14号的usb映射通道工作线程停止 |
| 会话进程 | 通道断开 | `RedChannel::worker_main] channel cursor 4-1 stop work main thread ` | spicec.log  |  副屏的cursor通道工作线程停止 |
| 会话进程 | 通道断开 | `RedChannel::worker_main] channel display 2-1 stop work main thread ` | spicec.log  |  副屏的显示通道工作线程停止 |
| 会话进程 | 会话进程退出 | `main] Spice client terminated (exitcode = 0) ` | spicec.log  |  会话进程准备退出 |
| 会话进程 | 会话重连 | `Application::check_disconnect] begin try reconnect, disconnect_type 1, the time of reconnection takes: 0 ` | spicec.log  |  尝试重连，重连需要把现有的通道都断开，并且把工作线程也退出 |
| 会话进程 | 会话重连 | `Application::check_disconnect] query vdesktop state ok, vm state is normal, try reconnecting ` | spicec.log  |  向vdc查询虚拟机状态，状态正常 |
| 会话进程 | 会话重连 | `Application::check_disconnect] query_state 2, try reconnect VM query ok, disconnect_type 1, reconnect_takes_time 0  ` | spicec.log  |  向vdc查询虚拟机状态，状态准备中 |
| 会话进程 | 会话重连 | `Application::show_reconnecting_windows] show reconnecting windows and set _is_show_reconecting_windows true ` | spicec.log  |  显示网络重连窗口 |
| rom升级更新 | 下载rom | `begin adesk update rom, argv: -f download -u https://10.70.29.203:443/por/down_tcrom.csp?file=SF-DECENTA-N2807-5.9.8.13.zip&clientver=5.9.8.106 ` | adesk-update.log |  准备从vdc（https://10.70.29.203:443）下载SF-DECENTA-N2807-5.9.8.13.zip |
| rom升级更新 | 下载rom | `download_rom https://10.70.29.203:443/por/down_tcrom.csp?file=SF-DECENTA-N2807-5.9.8.13.zip&clientver=5.9.8.106 ok ` | adesk-update.log |  从vdc（https://10.70.29.203:443）下载SF-DECENTA-N2807-5.9.8.13.zip文件完成 |
| rom升级更新 | 更新安装 | `adesk packages install finish ` | adesk-update.log | 所有packages都安装完成 |
| rom升级更新 | 更新安装 | `adesk update ok, and reboot now ` | adesk-update.log |  升级完成并重启 |
| VDI客户端 | 客户端启动 | `[startuptime]adesk-ec start launch at ` | system.log |  adesk-ec（vdi客户端）启动 |
| VDI客户端 | 主题功能检查 | `adesk-ec custom theme enable = 0` | system.log | enable是adesk-ec自定义主题的开关，0表示没有开启，即不支持自定义主题 |
| VDI客户端 | 登录界面加载 | `[startuptime] login page load finish at` | system.log | adesk-ec加载登录页面 |
| VDI客户端 | IP冲突检查 | `[Object.checkIpConflict] start systemcall checkIpConflictadesk-ipconflict -a 172.22.16.30` | system.log | 启动ip冲突检查，172.22.16.30为终端ip |
| VDI客户端 | 登录成功 | `normal login success` | system.log | 登录成功 |
| VDI客户端 | 获取虚拟机配置 | `[Object.queryVDesktop] adesk-client vdesktop -q -i 9 -t 60` | system.log | 向vdc查询资源id为9的虚拟桌面配置，超时时间为60秒 |
| VDI客户端 | 获取虚拟机配置成功 | `query vm config state successed` | system.log | 查询到的虚拟桌面状态成功 |
| VDI客户端 | 通知会话进程退出 | `Spicec exit, show adesk-ec(true)` | system.log | 通知spicec会话进程退出 |
| 终端agent | 拉起VDI客户端 | `adesk-spicec start` | system.log | 拉起虚拟桌面会话进程（adesk-spicec） |
| 终端agent | 连接vdc | `connect to vdc on, vdc ip 10.70.29.203, httpsport 443` | system.log |  adesk-agent（终端agent）连接vdc成功 |
| 终端agent | 灰度升级配置解析 | `vdc not support gray upgrade, ret: 2` | system.log | adesk-agent检查vdc是否支持灰度升级 |

### 3.1 客户端日志

- 日志文件：`system.log`（过滤 adesk-ec / EasyConnect 相关 TAG）
- 用途：排查 VDI 客户端主流程问题，覆盖登录认证、资源列表、SPICE 协议连接、远程桌面会话、USB 重定向、多媒体重定向、音频、剪贴板、打印机重定向、水印、断线重连、网络状态监控、自助服务等

### 3.2 终端 agent 日志

- 日志文件：`user.log` + `system.log`（过滤 adesk-agent / adesk-monitor / adesk-client / adesk-ipconflict / adesk-bar 等 TAG）
- 用途：排查瘦客户端 agent 与 VDC 控制器通信、会话生命周期管理、配置下发、心跳保活、定时开关机、信息上报、IP 冲突检测、进程监控（adesk-monitor 监控 adesk-agent/adesk-spicec/adesk-ec 超时重启）、双因子认证、网络切换前端、屏幕锁定、电源管理、任务栏、快捷键等

### 3.3 sbc 会话日志

- 日志文件：源 `### 关键日志文件` 表标注为"无"
- 说明：debian 瘦终端不支持sbc会话，无对应日志，排障时若涉及该两类资源请切换到对应端类型知识库

### 3.4 虚拟桌面会话日志

- 日志文件：`spicec/spicec.log`
- 用途：排查对接 Windows/Linux 虚拟机的 SPICE 独享桌面会话问题，覆盖显示通道、输入通道（键鼠转发）、音频通道（播放/录制）、USB 重定向、光标同步、分辨率自适应、多显示器、3D 加速渲染（libsgax/OpenGL）、视频编解码（MIX264/S264/H.264/MJPEG/GLZ/ZLIB）、多媒体重定向（MMR）、H5 视频重定向、网页重定向、极域广播/课程表切换、单点登录（SSO）、会话水印刷新、DPI 同步等

### 3.5 sbc2 会话日志 / 3.6 工作站（pc 纳管）会话日志

- 日志文件：源 `### 关键日志文件` 表标注为"无"
- 说明：debian 瘦终端不支持 sbc2 远程应用与 pc 纳管工作站会话，无对应日志，排障时若涉及该两类资源请切换到对应端类型知识库

### 3.7 内核日志

- 日志文件：`kern.log` / `kern.log.1.gz` + `kmsg`
- 用途：排查内核驱动、硬件、USB、网卡、显示等底层异常；`adesh-kernel` 提供定制 usbcore.ko 与 uvcvideo.ko 驱动模块，定位 USB 重定向相关的内核侧问题；`kmsg` 为 kmsg 打印的内核 ring buffer 日志

### 3.8 系统日志

- 日志文件：`syslog` / `syslog.1` + `messages` / `messages.1.gz` + `daemon.log` / `daemon.log.1` + `debug` / `debug.1` + `auth.log` / `auth.log.1` + `boot.log` / `boot.log.*` + `dpkg.log` + `apt/history.log` + `Xorg.0.log` + `lightdm/lightdm.log` + `system.log`
- 用途：排查系统启动（boot.log）、系统登录认证（auth.log）、X 服务器初始化与显示模式（Xorg.0.log）、lightdm 显示管理器（lightdm.log）、系统守护进程（daemon.log）、包安装（dpkg.log/apt）、系统全局消息（syslog/messages）等系统层问题

### 3.9 升级日志

- 日志文件：`adesk-update.log`
- 用途：排查系统更新检查和安装流程异常（adesk-update-frontend Qt 前端）

### 3.10 高拍仪/摄像头重定向问题

- 日志文件：`camera_clnt.log` + `spicec/spicec.log` + `kern.log`（uvcvideo.ko）
- 用途：排查高拍仪优化、摄像头设备重定向（libcameraclnt）问题；内核日志用于确认 UVC 摄像头在终端侧的识别

### 3.11 USB 重定向问题

- 日志文件：`spicec/spicec.log`（USB 重定向相关函数）+ `kern.log`（usbcore.ko）
- 关键字：`usbredir`、`usb`、`libusb`、`uvc`、`usbredirhost`、`usbredirparser`
- 用途：排查 USB 设备重定向（usbredir 协议）、USB 存储、USB Key/智能卡（libcacard）、打印机重定向（librvlprinter）等问题；内核日志用于确认 USB 设备在终端侧的识别

### 3.12 多媒体重定向问题（MMR / 音频）

- 日志文件：`spicec/spicec.log`（MMR 相关函数）+ `system.log`（音频后端 PulseAudio）
- 关键字：`mmr`、`audio`、`playback`、`record`、`pulseaudio`、`mix264`、`s264`、`h264`、`mjpeg`、`ffmpeg`、`libva`
- 用途：排查视频/音频本地播放（MMR）、视频编解码（MIX264/S264/H.264/MJPEG）、音频播放/录制（PulseAudio 后端）等问题

### 3.13 网络问题

- 日志文件：`system.log`（adesk-ethwatch / adesk-lanswitch-frontend）+ `user.log`（adesk-agent 网络相关）+ `NetStatus/<date>` + `kern.log`
- 用途：排查以太网监控、网络切换、网络延时上报、IP 冲突检测（adesk-ipconflict）、SPICE SRAP 加速传输通道（TCP/SSL/SDX/VPN）等网络相关问题

### 3.14 显示器/EDID 配置

- 日志文件：`edid/.../card0-HDMI-A-1/edid`、`edid/.../card0-HDMI-A-2/edid` + `Xorg.0.log` + `spicec/spicec.log`（libsf_xrandr）
- 用途：排查显示器分辨率/识别异常（HDMI EDID 数据）、多显示器布局、分辨率同步、DPI 同步等

### 3.15 DisplayLink 手写屏问题

- 日志文件：`displaylink` + `displaylink-base-install-log.txt`
- 用途：排查 DisplayLink USB 显示适配器/手写屏相关问题；安装日志用于排查驱动安装失败

### 3.16 进程崩溃问题

- 日志文件：`bugreport`（堆栈目录）+ `spicec/spicec.log` + `system.log` + `user.log`
- 关键字：`crash`、`signal`、`backtrace`、`SIGSEGV`、`SIGABRT`、`coredump`
- 用途：排查 adesk-spicec / adesk-agent / adesk-ec 等进程崩溃；`bugreport` 目录为 libbugreport 收集的 SPICE 客户端故障堆栈（仅 x86）

## 3.17 业务链路关键节点日志（按链路索引）

> 依据《client-debian-业务流程.md》（VDI5.9.6R1，源码核对）§1-§14 关键节点日志整合。debian 瘦终端模块多、链路长，源码行号引用 `*.c/.cpp` 文件便于核对。
>
> **资源支持范围提醒**：debian 瘦终端**仅支持独享桌面**（hedc/mix264 显示协议），**不支持 sbc1/sbc2 远程应用 / pc 工作站**（不启用 SDX 协议）。支持 MMR / REDU / 双因子认证 / UKey（涉密版本）。若日志出现 SDX/SRTP/NGS/SDT 链路，需核实问题类型。
> 注：`sdx-net` 为通用 TCP/UDP 通信库（含断线重连），tgs/spice 通用客户端初始化时也会调用，**与 sbc2 远程应用协议无关**。

### 3.17.1 连接 VDC（adesk-agent::sess_open_ex）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| TCP 建立 | （内部 tcp_connect_ex 成功） | `socket: ...` (PERROR) | sess.c |
| stls 握手 | （stls_ctx_init 返回 0） | `stls_ctx_init: ...` (PERROR) / `stls_init failed` (MSG_ERR) | sess.c/2956，伪造 TLS 包 |
| Hello 请求 | （stls_ctx_send 成功） | `send hello failed` (MSG_ERR) / `malloc hello req failed! size:%u` | sess.c/1500 |
| Hello 响应 | `hello rep: %hu,%u,%u,%u,%u,%u,%u,%u` (MSG_DEBUG) | `hello resp returns invalid value, is this a vdc device? status %u` / `hello resp returns error, status: %u` / `hello remainder size(%u) is invalid` | sess.c/1569/1574/1585 |
| VDC 类型识别 | `the server is aSpace` / `the server is sm` (MSG_INFO) | - | sess.c/1651 |
| Logon 请求 | `support ipv6` (MSG_INFO) | `send logon failed` (MSG_ERR) / `make_feature_info` (PERROR) | sess.c/3055 |
| Logon 响应 | `pkg %u: %s %u` (MSG_DEBUG)（含升级包信息） | `stls_ctx_recv` (PERROR) | sess.c |
| 通知连通 | （info_send INFO_CONNECTION2VDC_ON） | `sess_open failed, addr %s, httpsport %u, ret %d` (MSG_NOTICE) | sess.c/agent.c |
| 心跳请求 | `is_lossoverd=%d,losscount=%u` (MSG_DEBUG) | `The previous packet has not responded, exit the sending process!` (MSG_ERR) | sess.c/2711 |
| 心跳响应 | （ekam_rep_header 通过） | `stls_ctx_recv` (PERROR) / `ekam_rep_header` 失败 | sess.c/2737 |
| 心跳丢失 | （losscount < 2） | 连续 2 次丢失 → `info_vdcconnect_state_for_other(false)` | sess.c，MAX_HARTBEAT_LOSS_COUNT=2 |

> **降级**：TCP 失败 → `sess_close()`；非 VDC 设备 → `RHE_DEFAULT`；UDM 场景 `the server is aSpace` 走 `sess_recv_udm_logon_rep()`；心跳连续丢失标记 VDC 断连，等 adesk-ethwatch 触发重连。

### 3.17.2 ROM 升级（adesk-agent + adesk-update-frontend）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 升级包列表 | `pkg %u: %s %u` (MSG_DEBUG) | - | sess.c，LogonReply 附带 |
| 磁盘空间检查 | - | `disk size failed, cannot upgrade` (MSG_ERR) | agent.c |
| 灰度升级能力 | （Hello 包带 client_capability=1） | - | sess.c |
| 策略请求 URL | `STRATEGY_REQUEST_URL` (https://%s/por/client_update_msg.csp) | - | sess.c，超时 10s，重试 3 次 |
| 策略类型 | `UPDATE_STRATEGY_NO/AUTO/MANUAL/PROMPT/FORCE` | - | sess.c-869 |
| 灰度等待 | `update_pending` / `wait_seconds` | - | sess.c-776 |
| 文件传输 | TCCM_FILE_T_INFO → TCCM_FILE_T_CTX + TCCM_FILE_FLAG_LAST | - | sess.c/655/216 |
| latest_rom 读取 | （conf_get_str_ex RUN_PATH "latest_rom"） | `get latest_rom failed.` (MSG_WARNING) / `get latest_rom package failed.` | agent.c/189/232/239 |
| 当前版本 | （conf_get_str ROM_PATH "rom_version"） | - | agent.c |
| 系统更新 UI | - | - | adesk-update.log |

> **降级**：磁盘不足前置检查失败；策略 NO 不升级；FORCE 强制升级；latest_rom 读取失败回退到 rom_version；旧版 VDC 走 `UPDATE_STRATEGY_REQ_LEGACY=2`。

### 3.17.3 登录认证（adesk-ec + adesk-client::vd_open）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| VDC 地址获取 | `is_udm: %hu, vdc_ip: %s, vdc_port: %hu, NET_TIMEOUT=%d` (ADESKC_LOG) | `get_popen fail, cmd=adesk-config vdc get...` / `json parse failed!` / `parse item is_udm error!` | client.c/605/615/621 |
| TCP 连接 | （tcp_connect_host 成功） | `tcp_connect_host fail, sfd=%d, errno=%d, strerror=%s` (ADESKC_LOG) | client.c |
| TWFID/SSLCTX 读取 | `twfid: %s, sslctx: %s` (ADESKC_LOG) | `invalid twfid or sslctx, strlen(twfid)=%ld` | client.c/685，TWFID_LENGTH 校验 |
| ClientHello | （send_data chello 成功） | `write fail, chello, ret=%d, errno=%d, strerror=%s` | client.c |
| ServerHello | （recv_data shello 成功） | `recv fail, shello, ret=%d, errno=%d, strerror=%s` | client.c |
| ClientAck | （send_data cack 成功） | `write fail, cack, ret=%d, errno=%d, strerror=%s` | client.c |
| RC4 密钥协商 | （MD5(rc4key) → hex_encode 成功） | - | client.c-752 |
| 登录请求 | （send_data msg 成功） | `vd_open fail` (ADESKC_LOG) | client.c/1635 |
| 登录响应 | （recv_data sh 成功） | `recv fail` / `sh.ssl_head[0] != 0x17` 等 SSL 头校验失败 | client.c-1384 |
| XML 解析 | （parse_domain_user_auth_node 成功） | `parse_domain_user_auth_node failed` (ADESKC_LOG) | client.c |
| UKey 认证 | （涉密版本 auth_ukey 成功） | - | adesk-common/adesk-auth，仅涉密版本 |
| 双因子认证 | （adesk-client 双因子成功） | - | OpenSSL 加密通道 |

> **降级**：VDC 配置缺失直接失败；TWFID 长度不等于 TWFID_LENGTH 直接退出；SSL 头校验失败拒绝；UDM 使用 `udm_ip`/`udm_httpsport`；网络超时返回 -2；UKey 失败回退到密码认证。
> **csp 接口**：`/por/login.csp`、`/por/conf.csp`、`/por/rclist.csp`。

### 3.17.4 获取资源列表（adesk-client::vd_open）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| vd_open 建连 | （同登录认证流程） | `vd_open fail` (ADESKC_LOG) | client.c |
| SSL 握手 | （send_data/recv_data 成功） | `write fail` / `recv fail` | client.c/1371 |
| 响应头校验 | （ssl_head 匹配） | `sh.ssl_head[0] != SSL_HEADER_DATA0` 等 | client.c |
| 响应体接收 | （recv_data pdata 成功） | `recv_data` 失败 | client.c |
| XML 解析 | （parse 成功） | `parse_domain_user_auth_node failed` / XML 解析异常 | client.c |
| conf.csp 请求 | （GET /por/conf.csp 成功） | - | adesk-client |
| 配置下发 | （解析配置成功 → 写入 etc/adesk/） | - | - |

> **降级**：TWFID 失效（VDC 401/403）→ 重新登录认证；资源列表为空显示空列表；XML 解析失败兜底显示原始响应。
> **csp 接口**：`/por/rclist.csp`、`/por/conf.csp`。

### 3.17.5 访问虚拟机资源（adesk-spicec::Application::do_connect）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 资源策略请求 | （GET /por/get_resource_policy.csp 成功） | - | adesk-client，VM 关机则触发开机 |
| VM 开机等待 | （VDC 轮询 VM 状态） | - | 关机状态触发开机 |
| 连接信息下发 | （sess_open 接收配置） | `sess_open failed, addr %s, httpsport %u, ret %d` (MSG_NOTICE) | sess.c/agent.c |
| spicec 启动通知 | （Unix Socket /run/adesk/spicec/socket） | - | application.cpp |
| do_connect | `LOG_INFO("")` (application.cpp) | - | application.cpp |
| SRAP 通道 | （libsrap-transport 连接成功） | `not connected` (THROW) | red_client.cpp |
| Ticket 认证 | （send_spice_ticket 成功） | `Could not send_spice_ticket.` (THROW) / `Could not send_spice_enc_mechanism.` | red_channel.cpp/378 |
| 主通道连接 | `connected` (DBG) / `RedClient::on_connect` | - | red_client.cpp/1378 |
| 通道枚举 | （SPICE_MSG_MAIN_CHANNELS_LIST） | - | main_channel |
| 子通道连接 | 各通道 `on_connect` 回调 | `not connected` (THROW) | display/inputs/playback/record/cursor/usbredir |
| 版本协商 | - | `server minor version incompatible for destination authentication` (LOG_INFO) | red_client.cpp |

> **降级**：VM 关机触发开机；SRAP 通道失败抛异常进入重连；Ticket 认证失败断开；VM IP 不可达重试。

### 3.17.6 会话连接（adesk-spicec，SPICE 子通道建立）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| do_connect 入口 | `LOG_INFO("")` (application.cpp) | - | application.cpp |
| SRAP 通道 | （srap 传输建立） | `not connected` (THROW) | red_client.cpp |
| 主通道连接 | `connected` (DBG) | `server minor version incompatible for destination authentication` (LOG_INFO) | red_client.cpp/447 |
| DisplayChannel | `DisplayChannel::on_connect` | - | display_channel.cpp |
| InputsChannel | `InputsChannel::on_connect` | - | inputs_channel.cpp |
| CursorChannel | `CursorChannel::on_connect` | - | cursor_channel.cpp |
| UsbRedirChannel | `on usb channel connect` (LOG_DEBUG) | `channel %d connected, but host is not ready! init redirhost failed!!!` (LOG_WARN) | usbredir_channel.cpp/416 |
| SmartCardChannel | `SmartCardChannel::on_connect` | - | smartcard_channel.cpp |
| 通道断开 | `usb channel %u:%u is disconnect, _redirect_state %d` (LOG_INFO) | - | usbredir_channel.cpp |
| 重连定时器 | `reconnect timer activate, timeout %d, ReconnectTimer %p` (LOG_INFO) | `reconnect timer timeout, but reconnect is disabled` (LOG_WARN) | red_client.cpp/575 |

> **降级**：SRAP 失败触发重连；版本不兼容迁移失败；USB host 未就绪等设备插入；重连被禁用跳过重连。

### 3.17.7 会话重连（adesk-spicec::Application::check_disconnect）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 断开事件 | （DisconnectedEvent::response） | - | application.cpp |
| 重连判断 | `no need reconnect, _is_reconnecting is fasle, disconnect_type %d` (LOG_INFO) | - | application.cpp |
| 开始重连 | `begin try reconnect, disconnect_type %d, the time of reconnection takes: %ld` (LOG_INFO) | - | application.cpp |
| 查询 VM 状态 | `query vdesktop ok, res_state: %d, res_error: %d` (LOG_INFO) | `query vdesktop state finish, but json parse error: (%d:%s)` (LOG_ERROR) | application.cpp/920 |
| VM 关机 | `query vdesktop state ok, vm state is shutdown, reconnect exit` (LOG_INFO) | - | application.cpp |
| 恢复中 | `spicec is in recover status, do not abort` (LOG_INFO) | - | application.cpp |
| 超时退出 | - | `The reconnection operation has already taken the maximum time, reconnect failed, exited` (LOG_INFO) | application.cpp |
| 关机 thin | `systerm is opened shutdownvmthin, so now set _reconnect_time_begin to 0, make it Infinite loop` (LOG_INFO) | - | application.cpp |
| 重连类型 | （DISCONNECT_PACKAGE_SERIAL / DISCONNECT_TYPE_XX） | - | application.cpp |

> **降级**：VM 已关机退出重连；恢复中不中断；超时关闭重连窗口；shutdownvmthin 开启无限重连循环；JSON 解析失败继续重试。

### 3.17.8 显示链路 2D / 3D（display_channel / sgax_wrapper）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| DisplayChannel 连接 | `DisplayChannel::on_connect` | - | display_channel.cpp |
| CreatePrimarySurface | `execute CreatePrimarySurfaceEvent, _channel:%u` (LOG_INFO) | - | display_channel.cpp |
| 流解码耗时 | `current timestamp(%lld ms) between last (%lld ms) queue(%d), decode current frame cost (%lld ms)` (LOG_INFO) | - | display_channel.cpp |
| 流统计 | `average(%lu ms) max(%lu ms) min(%lu ms) total(%lu ms) frames(%lu) queue(%d)` (LOG_INFO) | - | display_channel.cpp |
| MMR 播放中禁 resize | `mmr player is running, resize screen is not permitted. (%dx%d)->(%dx%d)` (LOG_INFO) | - | display_channel.cpp |
| sgax 初始化 | `init i=%d` (LOG_INFO) | - | sgax_wrapper.cpp |
| sgax 编码格式 | `sgax_code_format[%d], ret[%d]` (LOG_INFO) | - | sgax_wrapper.cpp |
| sgax 日志位置 | `is_sgax_log_in_spice` | - | sgax_wrapper.cpp |
| ffmpeg 日志 | `[sgax_ffmpeg]` 回调 | - | sgax_wrapper.cpp |
| 3D VM 确认 | `set_3d_vm_confirmed` 回调 | - | sgax_wrapper.cpp |
| sgax flags 配置 | `etc/adesk/sgax_file_flags.ini` | - | sgax_wrapper.cpp |

> **降级**：MMR 播放中禁止分辨率变更；3D 渲染进程崩溃降级到 2D；OpenGL 不支持 `OpenGL not supported by X server`（dvc_mmr.cpp）降级软解；sgax 配置缺失使用默认编码格式。

### 3.17.9 键盘输入（InputsChannel）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 修饰键接收 | `receive SPICE_MSG_INPUTS_KEY_MODIFIERS msg, modifiers: %u, init->modifiers:%u` (LOG_DEBUG) | - | inputs_channel.cpp |
| 修饰键发送 | `send_modifiers_to_server _modifiers %d!` (LOG_DEBUG) | - | inputs_channel.cpp |
| 焦点进入 | `on_focus_in send SPICE_MSGC_INPUTS_KEY_MODIFIERS: %u` (LOG_INFO) | - | inputs_channel.cpp |
| on_key_down | （构造 SPICE_MSGC_INPUTS_KEY_DOWN） | `no make code for %d` (LOG_WARN) | inputs_channel.cpp/431 |
| on_key_up | （构造 SPICE_MSGC_INPUTS_KEY_UP） | `no break code for %d` (LOG_WARN) | inputs_channel.cpp/447 |

> **降级**：无 make/break code 按键丢失；焦点丢失重新同步修饰键避免粘键；adesk-shortcut 拦截自定义热键不转发到 VM。

### 3.17.10 鼠标输入（InputsChannel）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 位移无效 | - | `invalid motion count` (LOG_WARN) | inputs_channel.cpp |
| 位置事件 | `marshall_position_event send:(x=%d,y=%d) _mouse_sync_type=%d, _mouse_buttons_state=%d` (LOG_DEBUG) | - | inputs_channel.cpp |
| on_mouse_motion | （构造 SPICE_MSGC_INPUTS_MOUSE_MOTION） | - | inputs_channel.cpp |
| on_mouse_position | （构造 SPICE_MSGC_INPUTS_MOUSE_POSITION） | - | inputs_channel.cpp |
| on_mouse_down | （构造 SPICE_MSGC_INPUTS_MOUSE_PRESS） | - | inputs_channel.cpp |
| on_mouse_up | （构造 SPICE_MSGC_INPUTS_MOUSE_RELEASE） | - | inputs_channel.cpp |

> **降级**：`invalid motion count` 丢弃本次 motion；SPICE_MSG_MAIN_MOUSE_MODE 切换 server/client 模式；多显示器通过 `display_id` 绝对定位；server-windows 端 AutoCadCursorOpt/ZWCadCursorOpt 按应用调整光标。

### 3.17.11 音频播放 / 录音（playback_pulse / record_pulse）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 播放初始化 | `pulse audio: WavePlayerPulse!` (LOG_INFO) | - | playback_pulse.cpp |
| 播放格式 | `pulse audio: format:%s, rate:%d, channels:%d, frames:%d` (LOG_INFO) | - | playback_pulse.cpp |
| RingBuffer 错误 | - | `pulse audio: RingBufferCreate error!` (LOG_INFO) | playback_pulse.cpp |
| stream 创建 | - | `pulse audio: pa_stream_new() failed` (LOG_ERROR) | playback_pulse.cpp |
| 连接 playback | （pa_stream_connect_playback 成功） | `pulse audio: pa_stream_connect_playback failed` (LOG_ERROR) | playback_pulse.cpp/180 |
| stream 状态 | - | `pulse audio: PA_STREAM_IS_GOOD() stream_state = %d` (LOG_ERROR) | playback_pulse.cpp |
| 初始化完成 | `pulse audio: wave player init success` (LOG_INFO) | - | playback_pulse.cpp |
| 丢帧重连 | - | `Can't handle dropping frames, reconnecting pulseaudio.` (LOG_WARN) | playback_pulse.cpp |
| buffer 满 | - | `push : RingBuffer buffer is full!` (LOG_WARN) | playback_pulse.cpp |
| 连接 sink | `connected to sink: %s, stream state: %d` (LOG_INFO) | - | playback_pulse.cpp |
| 播放主循环 | `pulse audio: start main_loop! , ring_buffer_unit=%lu` (LOG_INFO) | - | playback_pulse.cpp |
| 录音格式 | `pulse audio: format:%s, rate:%d, channels:%d, frames:%d,bits_per_sample=%d` (LOG_INFO) | - | record_pulse.cpp |
| 录音 RingBuffer | - | `pulse audio: RingBufferCreate error!` (LOG_INFO) | record_pulse.cpp |
| 录音 stream 创建 | - | `pulse audio record:: pa_stream_new() failed: %s` (LOG_ERROR) | record_pulse.cpp |
| 录音连接 | （pa_stream_connect_record 成功） | `pulse audio record:: pa_stream_connect_record failed: %s` (LOG_ERROR) | record_pulse.cpp/331 |
| 录音连接成功 | `pulse audio record: stream created and connected successfully.` (LOG_INFO) | - | record_pulse.cpp |
| 录音重连尝试 | `Reconnect pending, attempting to re-establish stream...` (LOG_INFO) | `Failed to reconnect stream, will retry in %d seconds...` (LOG_ERROR) | record_pulse.cpp/370 |
| 录音重连成功 | `Stream reconnected successfully!` (LOG_INFO) | - | record_pulse.cpp |
| 重连线程结束 | `Monitor and reconnect thread finished.` (LOG_INFO) | - | record_pulse.cpp |
| context 状态 | `pulse audio record: context_state_callback` (LOG_INFO) | - | record_pulse.cpp |
| peek 失败 | - | `pulse audio record: pa_stream_peek() failed: %s` (LOG_ERROR) | record_pulse.cpp |

> **降级**：RingBuffer 失败通道无法缓冲；stream 创建失败检查 PulseAudio 服务；playback 连接失败重试；丢帧自动重连；buffer 满丢弃或等待；录音断开延时重试避免频繁重连。

### 3.17.12 USB 映射（usbredir_channel）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 通道状态 | `channel %d status is %d, no need do redirect` (LOG_INFO) | - | usbredir_channel.cpp |
| nmsd 使能 | `channel %d enable nmsd` (LOG_INFO) | `channel %d not enable nmsd` (LOG_INFO) | usbredir_channel.cpp/268 |
| nmsd 等待 | `get_agent_nmsd_status invalide status:%d will continue wait agent status` (LOG_INFO) | `channel %d not wait agent nmsd status in %ds, not enable nmsd` (LOG_INFO) | usbredir_channel.cpp/279 |
| agent 等待超时 | - | `timeout while waiting for agent response, count:%d` (LOG_INFO) | usbredir_channel.cpp |
| 设备重定向 | （usb_device_redirect()） | - | usbredir_channel.cpp |
| camera 处理 | - | `[camera] handle == NULL  failed` (LOG_INFO) | usbredir_channel.cpp |
| 压缩配置 | `VDC configed enable usb compress, and usb channel %u is not for camera` (LOG_INFO) | - | usbredir_channel.cpp |
| LZ4 压缩失败 | - | `lz4 compress buffer malloc failed, size:%d` / `LZ4_compress_default failed, ret:%d, src_len:%d, buf_len:%d` (LOG_ERROR) | usbredir_channel.cpp/182 |
| LZ4 解压失败 | - | `malloc lz4 uncompressed buffer failed, size:%u` / `lz4 decopress failed, ret:%d, data_len:%d, buf_len:%d` (LOG_ERROR) | usbredir_channel.cpp/208 |
| 通道状态设置 | `creat UsbRedirChannel, send VideoTypeChannel message` (LOG_INFO) | - | usbredir_channel.cpp |
| camera 通道 | `channel %u should be Camera Channel on UsbRedirChannel` (LOG_INFO) | - | usbredir_channel.cpp |
| on_connect | `on usb channel connect` (LOG_DEBUG) | `channel %d connected, but host is not ready! init redirhost failed!!!` (LOG_WARN) | usbredir_channel.cpp/416 |
| LZ4 协商 | `usbredir lz4 compress configed and server support, channel_id:%u` (LOG_INFO) | `VDC configed disable usb lz4 compress, disable this feature for channel %u` / `spice server unsupport usbredir lz4 compress, disable this feature for channel %u` (LOG_INFO) | usbredir_channel.cpp/392/398 |
| 断开 | `usb channel %u:%u is disconnect, _redirect_state %d` (LOG_INFO) | - | usbredir_channel.cpp |

> **降级**：agent 未就绪等待重试；agent 超时降级普通通道；LZ4 压缩失败跳过压缩直发原始数据；LZ4 不支持关闭特性；camera handle 失效跳过 camera；最多 12 个 USB 设备，超出拒绝。

### 3.17.13 MMR（dvc_mmr）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 实例创建 | `DvcMmrInstance create id:%u` (LOG_INFO) | - | dvc_mmr.cpp |
| 实例初始化 | `mmr_instance_create` (LOG_INFO) | - | dvc_mmr.cpp |
| 通道打开 | （mmr_channel_open 成功） | - | dvc_mmr.cpp |
| 通道关闭 | （mmr_channel_close） | - | dvc_mmr.cpp |
| 实例销毁 | `mmr_instance_destory` (LOG_INFO) | - | dvc_mmr.cpp |
| GLX 初始化 | （glXQueryExtension 成功） | `OpenGL not supported by X server` (LOG_ERROR) | dvc_mmr.cpp/202 |
| 播放中 resize | `mmr player is running, resize screen is not permitted. (%dx%d)->(%dx%d)` (LOG_INFO) | - | display_channel.cpp |
| 日志回调 | `mmr_set_log_callback` → mmr_log_callback | - | dvc_mmr.cpp |
| 窗口名 | `mmr transparent window` / `mmr video window` | - | dvc_mmr.cpp/70 |

> **降级**：OpenGL 不支持降级软解或失败；播放中拒绝 resize；通道异常释放实例回退 SPICE 显示通道；ffmpeg 解码失败丢帧或停止播放。

### 3.17.14 REDU（极域广播，dvc_redu + adesk-agent + adesk-redu）

| 节点 | 成功日志 | 失败日志 | 备注 |
|------|---------|---------|------|
| 实例创建 | `DvcReduInstance create id:%u %p align:%d` (LOG_INFO) | - | dvc_redu.cpp |
| redu 日志 | （redu_set_log_func → redu_log_func） | - | dvc_redu.cpp/62 |
| view 销毁 | `redu view destory finished.` (LOG_INFO) | - | dvc_redu.cpp |
| view 创建 | `redu_view_create (%dx%d)` (LOG_INFO) | `get_display failed!` / `surface buffer_alloc failed!` / `shminfo malloc failed!` / `XShmCreateImage failed!` (LOG_ERROR) | dvc_redu.cpp/132/140/153/164 |
| dig 解初始化 | （redu_dig_deinit） | - | dvc_redu.cpp |
| 离线监听启动 | `reduoff listen already started.` (MSG_INFO) | `create %s failed.` (MSG_ERR) | sess.c/1078 |
| 离线监听开关 | `%s exist, sess_reduoff_listen_start.` (MSG_INFO) | - | sess.c，etc/adesk/enable_reduoff_listen |
| 离线会话打开 | - | `reduoff_session_open failed, config is null!` / `redu not support display size(%dx%d)` / `reduoff_session fork failed` / `execl error %d` (MSG_ERR) | sess.c/1016/1028/1045 |
| agent 启动 | `redu_agent_start success.` (MSG_INFO) | `curl_global_init failed` (MSG_ERR) | sess.c/1089 |
| agent 停止 | `redu_agent_stop enter` / `redu_agent_stop end` (MSG_INFO) | - | sess.c/1097 |
| 发送 SIGTERM | `send SIGTERM to adesk-redu(%d)` (MSG_INFO) | - | sess.c |
| waitpid | `waitpid adesk-redu(%d)` (MSG_INFO) | - | sess.c |
| 分辨率限制 | （REDU_MAX_WIDTH=1920, REDU_MAX_HEIGHT=1080） | `redu not support display size(%dx%d)` | sess.c/56/1016 |
| debian11 环境 | （LIBVA_DRIVER_NAME=iHD 等） | - | sess.c-67，debian11 n5105 硬件解码环境变量 |

> **降级**：config 为空拒绝启动；分辨率超 1920x1080 拒绝；fork 失败资源不足；execl 失败 adesk-redu 缺失或权限问题；XShm 失败降级普通渲染；curl 初始化失败 redu_agent 启动失败；离线重试最多 5 次；debian11 需 `LIBVA_DRIVER_NAME=iHD` 等环境变量；监听开关 `etc/adesk/enable_reduoff_listen` 文件存在才开启。

### 3.17.15 常见问题 → 目标日志快速定位表

| 问题现象 | 优先查看日志 / TAG | 关键字 |
|---------|-------------------|--------|
| 连不上 VDC / 反复重启 | user.log（adesk-agent）+ system.log | `socket:`、`stls_ctx_init`、`send hello failed`、`hello resp returns invalid value`、`sess_open failed` |
| 心跳掉线 | user.log（adesk-agent） | `The previous packet has not responded`、`info_vdcconnect_state_for_other(false)`、`MAX_HARTBEAT_LOSS_COUNT` |
| ROM 升级失败 | user.log + adesk-update.log | `disk size failed, cannot upgrade`、`UPDATE_STRATEGY_NO`、`get latest_rom failed` |
| 登录认证失败 | system.log（adesk-client）+ user.log | `tcp_connect_host fail`、`invalid twfid or sslctx`、`write fail, chello`、`recv fail, shello`、`parse_domain_user_auth_node failed` |
| UKey 认证失败（涉密版本） | system.log（auth_ukey）+ user.log | libSkfApi 调用失败 |
| 资源列表为空 | system.log（adesk-client） | `vd_open fail`、`parse_domain_user_auth_node failed`、`recv_data` 失败 |
| 虚拟桌面打不开 | spicec/spicec.log + user.log | `sess_open failed`、`not connected` (THROW)、`Could not send_spice_ticket`、`server minor version incompatible` |
| 虚拟桌面黑屏 / 花屏 / 解码异常 | spicec/spicec.log（display_channel / sgax_wrapper） | `decode current frame cost`、`OpenGL not supported`、`sgax_code_format`、`mix264`、`glz`、`mjpeg` |
| 会话反复重连 / 重连失败 | spicec/spicec.log（application） | `begin try reconnect`、`query vdesktop ok, res_state`、`vm state is shutdown, reconnect exit`、`reconnect failed, exited`、`reconnect is disabled` |
| 分辨率 / 多显示器异常 | spicec/spicec.log（display_channel）+ Xorg.0.log + edid | `mmr player is running, resize screen is not permitted`、`CreatePrimarySurfaceEvent`、`onSettingsChanged` |
| 键盘按键丢失 / 粘键 | spicec/spicec.log（inputs_channel） | `no make code for`、`no break code for`、`on_focus_in`、`send_modifiers_to_server` |
| 鼠标位移异常 | spicec/spicec.log（inputs_channel） | `invalid motion count`、`marshall_position_event`、`_mouse_sync_type` |
| 声音没声音 / 录不了音 | spicec/spicec.log（playback_pulse / record_pulse）+ system.log | `pa_stream_new() failed`、`pa_stream_connect_playback failed`、`pa_stream_connect_record failed`、`Can't handle dropping frames`、`RingBuffer buffer is full` |
| USB 设备映射不上 | spicec/spicec.log（usbredir_channel）+ kern.log（usbcore.ko） | `host is not ready! init redirhost failed!!!`、`timeout while waiting for agent response`、`LZ4_compress_default failed`、`spice server unsupport usbredir lz4 compress`、`[camera] handle == NULL` |
| MMR 视频重定向不播放 | spicec/spicec.log（dvc_mmr） | `OpenGL not supported by X server`、`mmr_instance_create`、`mmr_channel_open` |
| 极域广播（REDU）异常 | spicec/spicec.log（dvc_redu）+ user.log（adesk-agent） | `reduoff_session_open failed`、`redu not support display size`、`fork failed`、`execl error`、`XShmCreateImage failed`、`curl_global_init failed` |
| adesk-redu 离线连不上 | user.log（adesk-agent） | `create adesk-redu failed`、`reduoff listen already started`、`etc/adesk/enable_reduoff_listen` |
| 进程崩溃 | bugreport + spicec/spicec.log + system.log + user.log | `crash`、`signal`、`backtrace`、`SIGSEGV`、`SIGABRT`、`coredump` |
| 高拍仪 / 摄像头异常 | camera_clnt.log + spicec/spicec.log + kern.log（uvcvideo.ko） | `[camera] handle == NULL`、`Camera Channel`、`uvc` |
| 显示器 / EDID 识别异常 | edid/.../edid + Xorg.0.log + spicec/spicec.log（libsf_xrandr） | HDMI EDID、`xrandr`、分辨率识别 |
| DisplayLink 手写屏异常 | displaylink + displaylink-base-install-log.txt | DisplayLink USB 适配器、安装失败 |
| 网络切换 / IP 冲突 | system.log（adesk-ethwatch / adesk-ipconflict / adesk-lanswitch-frontend）+ NetStatus | 网络切换、IP 冲突、延时上报 |
| 包安装 / 系统升级失败 | dpkg.log + apt/history.log + apt/term.log | apt/dpkg 错误 |
| 系统启动失败 | boot.log + syslog + kern.log | 启动阶段、kernel panic |

## 4. 错误日志白名单

| 错误关键字/错误码 | 出现日志 | 原因说明 | 是否可忽略 |
|---|---|---|---|
| `recvn finish, no data recv`（user.log） | user.log | adesk-agent 读取 socket 时无数据可读的中间状态告警，下一轮循环会继续读，非致命 | 是 |
| `socket begin to connect` 后连接失败立即重试 | system.log / user.log | adesk-agent / adesk-client 启动初期或网络瞬断时连接重试告警，若后续连接成功可忽略 | 是 |
| 单次心跳超时 | system.log / user.log | adesk-agent 与 VDC 长连接单次心跳超时后会自动重连，连续多次超时才视为掉线 | 是 |
| IP 冲突检测中间告警 | system.log | adesk-ipconflict 启动时 IP 冲突检测的中间状态告警，检测完成后若未冲突即可忽略 | 是 |
| USB 设备未插入告警 | spicec/spicec.log | USB 重定向/USB Key 认证场景下未检测到设备时的常规告警，待用户插入设备即可恢复 | 是 |
| SPICE 通道建立过程中短暂断连告警 | spicec/spicec.log | SPICE 通道建立初期重协商/重连过程中的瞬态告警，建立完成后恢复 | 是 |
| 分辨率切换/多显示器插拔回告警 | spicec/spicec.log / Xorg.0.log | 分辨率自适应、多显示器热插拔过程中的瞬态告警，切换完成后恢复 | 是 |
| MIX264/S264 硬件编解码回退软解告警 | spicec/spicec.log | 硬件解码不可用时回退软解，画面可能变卡但功能仍可用，非致命 | 是 |
| DisplayLink 驱动初始化阶段告警 | displaylink | DisplayLink USB 显示适配器初始化过程中的瞬态告警，初始化完成后恢复 | 是 |
| apt/dpkg 包安装阶段 INFO 日志 | dpkg.log / apt/history.log | 包管理的正常 INFO 级别日志，非业务错误 | 是 |
| boot.log 启动阶段非致命告警 | boot.log | 系统启动阶段的非致命硬件/服务告警，启动完成后系统正常运行即可忽略 | 是 |

## 5. 分析工具（可选）

debian 瘦终端无独立分析工具，按本知识库 §3 关键日志 + §4 白名单人工分析即可。

> 排障取日志方法：通过终端日志收集功能将 `/var/log` 目录打包后上传给 VDC 或导出到 USB 存储，取到 `system.log` / `user.log` / `spicec/spicec.log` / `kern.log` 后按 §2 格式说明过滤定位模块、按 §3 问题类别定位子章节、按 §4 白名单过滤误报。`spicec/spicec.log` 是排查独享桌面 SPICE 会话问题的关键文件，`system.log` / `user.log` 是排查 agent 主流程问题的关键文件。

### 5.1 Debian 盒子日志模块速查（按模块取数）

盒子日志按「模块」组织。**先按模块定位，再按 §3 的字串过滤**，比全量 grep 快得多。

| 模块 | 日志文件 | 内容 | 典型用途 |
|---|---|---|---|
| agent 主流程 | `system.log` / `user.log` | agent 与 VDC 交互、策略、会话、升级 | **业务问题首选** |
| 会话通道 | `spicec/spicec.log` | SPICE 会话、显示/键鼠/音频子通道 | **独享桌面会话问题** |
| 内核 | `kern.log`（或 `dmesg`） | USB 枚举与断开、`EMI` 电磁干扰 | **键鼠/外设异常、盒子无响应** |
| 内核 HID 事件 | `/sys/kernel/debug/hid/<dev>/events` | 原始键鼠 up/down | **键鼠粘连/丢键取证** |
| 应用层调试 | `/var/log/spicec/spicec.log`（`spicec_debug.sh` 开启后） | 通道调试细节 | 需要更细粒度时的二次取证 |
| 显示 | `Xorg.0.log` / displaylink | X 显示、DisplayLink 适配器 | 黑屏/花屏/分辨率 |

**一键开调试与抓取**：

```bash
# 开应用层调试（全局 log_level 0）
spicec_debug.sh set global_params.params.log_level 0
tail -f /var/log/spicec/spicec.log
# 内核 USB / EMI
grep -iE 'usb|emi' /var/log/kern.log
# HID 原始事件（确认 up/down 是否成对）
hexdump -C /sys/kernel/debug/hid/<dev>/events
```

### 5.2 三级判断法（先定位「哪一层」，再深挖）

1. **模块级**：业务 → `system.log`/`user.log`；会话通道 → `spicec/spicec.log`；
   键鼠外设 → `kern.log` / HID events；显示 → `Xorg.0.log` / displaylink。
2. **字串级**：在模块内按 §3 的问题类别字串过滤。
3. **白名单级**：按 §4 排除可忽略告警。

> **反直觉点**：**「盒子在虚拟机里和本地都没反应、只能重启盒子」时，先看 `kern.log`**——
> 故障时间点频繁 `USB disconnect` 是 **USB 键鼠与盒子兼容性**；出现 **`EMI` 字段是电磁干扰**。
> **「按一下 A 出多个 A」要 `hexdump` HID events 确认 up/down 是否成对**——
> 只有 down 没有 up 就是**丢 up 消息**，往下查 qemu 队列满或网络延迟。
