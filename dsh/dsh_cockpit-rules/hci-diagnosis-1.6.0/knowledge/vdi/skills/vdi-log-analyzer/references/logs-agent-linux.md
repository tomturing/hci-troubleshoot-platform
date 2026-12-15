# linux虚拟机 日志知识库

> 本文档由平台架构文档 `references/agent-platform-linux.md` 的"日志结构"章节抽取并补充而成；
> §3.1 业务链路关键节点日志依据 `references/server-linux-业务流程.md`（spice-vdagent 0.17.0 衍生 + Sangfor 扩展，源码核对）整合。
> 用途：指导 LLM 在排障时按本端类型分析问题相关日志。

> **重要事实**：linux 虚拟机 Agent 基于 **spice-vdagentd 0.17.0 衍生 + Sangfor 扩展**。**关键进程**：`spice-vdagentd`（系统服务，监听 virtio-serial）/ `vdagent`（每会话子进程，通过 udscs Unix Domain Socket 与 vdagentd 通信）/ `agentd` / `vdictrl`（C++ 实现，独立 spice 通道连接 vdc `vmmgrd`）。**virtio-serial 路径**：`dev/virtio-ports/com.redhat.spice.0`。**显示驱动**：`xf86-video-qxl`（KVM/x86）/ `xf86-video-xspice`（信创/arm，内嵌 spice-server + mix264）。**采集链路**：X11 抓图（XGetImage/XDamage） → QXL/XSpice → spice-server 编码（mix264/MJPEG/GLZ/QUIC）。**输入注入**：uinput/XTest。**音频**：ALSA（vdagent-audio 仅控制 mixer，spice-server 完成实际 PCM）。**多显示器**：X11 RandR，MONITOR_COUNT=2（最多 2 屏）。**关键差异（vs server-windows）**：linux 虚拟机**不支持 UPM**（无 sfupm 进程，但 vdictrl 接收 UPM 策略后本地通过 ~/.config / 文件夹软链应用，mask_background 显示进度）；**不支持 3D/SGAX**（`vd_agent.h` 保留 SGAX 枚举但 server-linux 的 `vdagentd.c` / `vdagentd-vdictrl.c` / `vdagent-x11.c` 不处理）。
>
> **TAG 约定**：日志通过 Sangfor VDI logger 输出，主要 TAG 包括 `VDAgent`（spice-vdagentd / vdagent 子进程 → `VDAgent.log`）；`VDAgent`（vdictrl 通道 → `VDAgent_DVC.log`）；`librvlclip` / `ClipdrCommon` / `vdagent-audio` / `vdagent-file-xfers` / `sso` / `libxspice` / `update_tray` / `notify-vmp-agent-status`（→ `system.log`）；`Xorg`（→ `Xorg.*`，位于 `var/log/`）；`iom`（→ `iom.log`）。日志格式：`时间 日志级别 [pid:tid] [文件名:行号:函数名] 日志内容`。

## 1. 日志目录结构

> 本节由「1.1 布局树（顶层分区）+ 1.2 目录规则表（行自包含，含完整相对路径）」组成。

linux 虚拟机 Agent 日志位于 `usr/local/sangfor/vdi/log/`，所有日志文件平铺于该目录，无子目录分层。数据来源：agent-platform-linux.md §日志目录结构。

### 1.1 布局

```
usr/local/sangfor/vdi/log/                     # linux 虚拟机 Agent 日志根目录
├── VDAgent.log                                # VDAgent 进程主日志
├── VDAgent_DVC.log                            # VDAgent 与 VDC 通信日志
├── rvlagent.log                               # RVLAgent SPICE 通信日志
├── system.log                                 # 系统日志（多模块统一日志）
├── iom.log                                    # IOM 日志
└── VDAgent.log.old                            # VDAgent.log 备份文件
```

### 1.2 目录规则表

| 目录（完整相对路径） | 日志文件 | 用途 | 读取方式 | 注意 |
| --- | --- | --- | --- | --- |
| `usr/local/sangfor/vdi/log/` | VDAgent.log | VDAgent 进程主日志 | 文本 | — |
| `usr/local/sangfor/vdi/log/` | VDAgent_DVC.log | VDAgent 与 VDC 通信的日志 | 文本 | — |
| `usr/local/sangfor/vdi/log/` | rvlagent.log | RVLAgent SPICE 通信日志 | 文本 | VDI 5.9.6+ 版本独立输出 |
| `usr/local/sangfor/vdi/log/` | system.log | 系统日志 | 文本 | VDI 5.9.6 之前版本，RVLAgent 进程的日志打印在 system.log；同时也作为 vdsso/剪贴板/内核/系统等多模块统一日志 |
| `usr/local/sangfor/vdi/log/` | iom.log | IOM 日志（IOMRing 内核驱动交互） | 文本 | — |
| `usr/local/sangfor/vdi/log/` | VDAgent.log.old | VDAgent.log 备份文件 | 文本 | — |

### 日志格式说明

- **格式**：`时间 日志级别 [pid:tid] [文件名:行号:函数名] 日志内容`
- **示例**：`2025-11-25 14:59:24 INFO  [897:1137] [../ClipdrCommon/VDThread.cpp:ThreadProc] thread exit`
- 时间字段为本地时间；pid/tid 用于线程级追踪；文件名:行号定位源码

## 2. 日志文件清单

| 日志文件 | 所属模块 | 格式 | 说明 |
|---|---|---|---|
| iom.log | IOMRing 内核驱动 | 文本 | IOM 与用户态交互日志（I/O 监控） |
| system.log | RVLAgent / vdsso / 内核 / 系统 / 更新 | 文本 | 5.9.6 之前 RVLAgent 进程日志；同时承载 vdsso、剪贴板、内核、系统、更新等多模块日志（详见 §3） |
| rvlagent.log | RVLAgent | 文本 | 5.9.6+ 独立输出的 RVLAgent SPICE 通信日志（显示/输入/光标/音频通道） |
| VDAgent_DVC.log | VDAgent | 文本 | VDAgent 与 VDC 通信日志（凭证下发、策略推送等） |
| VDAgent.log | VDAgent | 文本 | VDAgent 进程主日志（单点登录、分辨率同步、剪贴板、音频等） |
| VDAgent.log.old | VDAgent | 文本 | VDAgent.log 的滚动备份 |
| Xorg.* | Xorg | 文本 | qxl 显示驱动日志（位于 var/log/Xorg.0.log 等系统路径） |

## 3. 关键日志列表

按问题类别分类的日志查找指引（依据 agent-platform-linux.md §关键日志文件表）：

- **VDAgent 主流程**：VDAgent.log（单点登录、分辨率同步、剪贴板、音频）
- **RVLAgent SPICE 通信**：rvlagent.log（5.9.6+）或 system.log（5.9.6 之前）—— 显示/输入/光标/音频通道
- **与 VDC 通信**：VDAgent_DVC.log
- **qxl 显示驱动**：Xorg.* （位于 var/log/）
- **剪贴板**：system.log（同时记录于 VDAgent.log）
- **vdsso 单点登录**：system.log
- **内核/系统**：system.log
- **更新日志**：system.log

### 3.1 业务链路关键节点日志（按链路索引）

> 依据 `server-linux-业务流程.md`（spice-vdagent 0.17.0 衍生 + Sangfor 扩展）整理。涵盖 15 条业务链路 + 1 个快速定位表。
>
> **资源范围**：`spice-vdagentd`（系统服务）、`vdagent`（每会话子进程）、`agentd`、`vdictrl`（C++ 实现，独立 spice 通道连 vdc `vmmgrd`）、`Xorg`（QXL/XSpice 驱动）、`iom`（IOMRing 内核驱动）。
>
> **日志文件**：`VDAgent.log`（vdagentd / vdagent 主流程）、`VDAgent_DVC.log`（vdictrl 与 vdc 通信）、`system.log`（vdsso / librvlclip / ClipdrCommon / vdagent-audio / vdagent-file-xfers / libxspice / update_tray / notify-vmp-agent-status / 内核 / 系统 / 更新）、`rvlagent.log`（5.9.6+，SPICE 通信；5.9.6 之前写入 `system.log`）、`Xorg.*`（位于 `var/log/`，QXL/XSpice 显示驱动）、`iom.log`（IOM 与用户态交互）。
>
> **TAG 约定**：`VDAgent`（vdagentd/vdagent → VDAgent.log；vdictrl → VDAgent_DVC.log）；`librvlclip`/`ClipdrCommon`/`vdagent-audio`/`vdagent-file-xfers`/`sso`/`libxspice`/`update_tray`/`notify-vmp-agent-status`（→ system.log）；`Xorg`（→ Xorg.*）；`iom`（→ iom.log）。

#### 3.1.1 链路 1：agent 启动（spice-vdagentd 启动 → virtio-serial 探测 → 与 qemu spice-server 建立连接）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| virtio-serial 打开 | 虚拟机 | VDAgent.log | `open virtio-serial port success: /dev/virtio-ports/com.redhat.spice.0` | `open virtio-serial port failed: %s` |
| vport 创建 | 虚拟机 | VDAgent.log | `vdagentd: create vport ok` | `vdagentd: create vport failed` |
| udscs 服务端 | 虚拟机 | VDAgent.log | `udscs server listen ok: /var/run/vdagentd.sock` | `udscs server listen failed` |
| session info | 虚拟机 | VDAgent.log | `vdagentd: session info: uid=%u, username=%s` | `vdagentd: get session info failed` |
| vdictrl 启动 | 虚拟机 | VDAgent_DVC.log | `vdictrl client setup ok` | `vdictrl client setup failed` |
| client hello | 虚拟机 | VDAgent.log | `send client hello, magic=0x%x, version=%d` | `recv client hello failed` |
| vmid 获取 | 虚拟机 | VDAgent_DVC.log | `get vmid ok: %s` | `get vmid failed` |
| 系统识别 | 虚拟机 | VDAgent.log | `system info: distro=%s, kernel=%s` | `get system info failed` |
| 能力协商 | 虚拟机 | VDAgent.log | `capabilities negotiated: %s` | `capabilities negotiate failed` |

**异常/降级场景**

- **virtio-serial 不存在**：`VDAgent.log` 出现 `open virtio-serial port failed: No such file or directory` —— 检查 qemu 启动参数是否包含 `chardev` + `virtserialport`，信创 arm 平台需额外检查 ivshmem 路径。
- **与 vdc 60s 未连接**：`VDAgent_DVC.log` 出现 `not connect with vdc more than 60s reconnect!` —— vdictrl 主动断开重连，触发链路 13。
- **client hello 超时**：`VDAgent.log` 长时间无 `send client hello` —— virtio-serial 已打开但 spice-server 未启动，检查 qemu spice-server 状态。
- **会话子进程未接入**：`VDAgent.log` 出现 `no active session, vdagent not started` —— 当前会话非图形会话，无法启动 vdagent 子进程。
- **信创 arm ivshmem 路径不同**：信创 arm 平台 ivshmem 设备路径与 KVM/x86 不同，需要核对平台架构文档。

#### 3.1.2 链路 2：显示采集与编码（X11 抓图 → QXL/XSpice 驱动 → spice-server 编码 → display 通道 → client）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| xorg.conf 生成 | 虚拟机 | Xorg.0.log | `QXL devices found: %d` | `No QXL devices found` |
| RandR 设置 | 虚拟机 | Xorg.0.log | `RandR enabled, version %d.%d` | `RandR not available` |
| 监控配置上报 | 虚拟机 | VDAgent.log | `send VDAGENTD_MONITORS_CONFIG. dvi_connect: %d, user_session: %d` | `send monitors config failed` |
| 分辨率更新触发 | 虚拟机 | VDAgent.log | `monitor config update, send to client` | `get monitor config failed, can not set missing resolutions` |
| 监控校验 | 虚拟机 | VDAgent.log | `monitor[%d] is valid` | `monitor[%d] is invalid` / `num_of_monitors <= 0 or > MONITOR_COUNT` |
| 对齐调整 | 虚拟机 | Xorg.0.log | `align: ALIGN_LEFT/RIGHT/TOP/BOTTOM` | `align failed` |
| Xorg 驱动加载 | 虚拟机 | Xorg.0.log | `qxl/kms driver loaded` | `qxl driver load failed` |
| mix264 编码（信创 arm） | 虚拟机 | system.log | `mix264 encode frame ok, size=%d` | `mix264 encode failed` |

**异常/降级场景**

- **QXL 设备未找到**：`Xorg.0.log` 出现 `No QXL devices found` —— 检查 qemu 是否分配 QXL VGA 设备，libpciaccess 失败可能导致设备探测不到。
- **libpciaccess 失败**：`Xorg.0.log` 出现 `pci_access failed` —— pci 库未正确安装或权限不足。
- **监控数量超限**：`VDAgent.log` 出现 `num_of_monitors <= 0 or > MONITOR_COUNT` —— 客户端监控数量超过 server-linux 支持上限（2），需调整客户端显示器配置。
- **监控参数非法**：`VDAgent.log` 出现 `monitor[%d] is invalid` —— 客户端上报的分辨率/位置参数非法。
- **分辨率列表为空**：`VDAgent.log` 出现 `get monitor config failed, can not set missing resolutions` —— 客户端未上报分辨率列表，无法补全缺失分辨率。
- **信创 arm 编码路径**：信创 arm 使用 `xf86-video-xspice`（内嵌 spice-server + mix264），与 KVM/x86 的 `xf86-video-qxl` 不同，编码日志位于 `system.log`。
- **3D/SGAX 不支持**：server-linux 不支持 3D/SGAX，`vd_agent.h` 保留 SGAX 枚举但 `vdagentd.c`/`vdagentd-vdictrl.c`/`vdagent-x11.c` 不处理相关消息，client 若发送 SGAX 请求会被静默忽略。

#### 3.1.3 链路 3：键鼠注入（client 键鼠事件 → spice inputs 通道 → spice-server → virtio-serial → vdagentd → uinput/XTest → linux 系统）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| uinput 创建 | 虚拟机 | VDAgent.log | `uinput device create ok: /dev/uinput` | `uinput device create failed` |
| uinput 写入 | 虚拟机 | VDAgent.log | `uinput write ok, type=%d, code=%d, value=%d` | `uinput write failed` |
| 鼠标设备枚举 | 虚拟机 | VDAgent.log | `handle device %s event path: %s` | `get mouse device %s event_number failed` |
| 鼠标设备匹配 | 虚拟机 | VDAgent.log | `mouse device match ok: %s` | `mouse device not found` |
| 显示尺寸更新 | 虚拟机 | VDAgent.log | `update display size: %dx%d` | `get display size failed` |

**异常/降级场景**

- **uinput 设备打不开**：`VDAgent.log` 出现 `uinput device create failed: Permission denied` —— 检查 `/dev/uinput` 权限，vdagentd 需 root 或 input 组。
- **物理鼠标设备找不到**：`VDAgent.log` 出现 `get mouse device %s event_number failed` —— `/dev/input/event*` 节点缺失，检查内核 evdev 驱动。
- **会话未就绪**：`VDAgent.log` 出现 `No active session` —— 无图形会话，无法注入键鼠。
- **XTest 回退**：当 uinput 不可用时回退到 XTest 注入，日志会出现 `fallback to XTest`。

#### 3.1.4 链路 4：剪贴板同步（clip 通道双向，X11 selection ↔ spice clip）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| grab | 虚拟机 | system.log / VDAgent.log | `vdagent clipboard grab ok` | `clipboard grab failed: No active session` |
| notify | 虚拟机 | system.log / VDAgent.log | `vdagent clipboard notify ok` | `clipboard notify failed` |
| request | 虚拟机 | system.log / VDAgent.log | `vdagent clipboard request ok` | `clipboard request failed` |
| slice_start | 虚拟机 | system.log / VDAgent.log | `clipboard slice_start, size=%d` | `slice_start failed` |
| slice_end | 虚拟机 | system.log / VDAgent.log | `clipboard slice_end` | `slice_end failed` |
| 错误通知 | 虚拟机 | system.log / VDAgent.log | `clipboard error notify` | `No active session` / `udscs_write failed!` |
| X11 selection | 虚拟机 | system.log | `create_requestor cwin:%lu` | `create_requestor failed` |
| 数据获取 | 虚拟机 | system.log | `get clipboard data ok, type=%s, size=%d` | `get clipboard data failed` |
| 格式转换 | 虚拟机 | system.log | `set_guest_cache type:%s, size:%d, all_size:%d` | `set_guest_cache failed` |
| 桌面策略 | 虚拟机 | system.log | `desktop policy: clipboard %s` | `desktop policy block clipboard` |

**异常/降级场景**

- **无活动会话**：`system.log` / `VDAgent.log` 出现 `No active session` —— 无图形会话，剪贴板不可用。
- **udscs 写失败**：`VDAgent.log` 出现 `udscs_write failed!` —— vdagent 子进程与 vdagentd 通信断开，检查 udscs socket 状态。
- **X11 selection 超时**：`system.log` 出现 `create_requestor failed` —— X11 selection owner 响应超时，可能由于 Xorg 卡死。
- **格式不支持**：`system.log` 出现 `unsupported clipboard format` —— 客户端发送的剪贴板格式 linux 不支持。
- **桌面策略禁用**：`system.log` 出现 `desktop policy block clipboard` —— vdc 下发的桌面策略禁用剪贴板。
- **大数据分片**：`system.log` 出现多次 `slice_start`/`slice_end` —— 大数据通过分片传输，注意 `all_size` 字段。
- **无类型请求**：`system.log` 出现 `set_guest_cache type:(null)` —— 客户端未指定类型，触发格式协商。

#### 3.1.5 链路 5：音频采集与传输（虚拟机系统音频 → ALSA 采集 → spice playback 通道 → client）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| mixer 打开 | 虚拟机 | system.log | `vdagent-audio: open default alsa mixer ok` | `vdagent-audio: can't get default alsa mixer` |
| 播放音量 | 虚拟机 | system.log | `vdagent-audio: (playback-mono) %lu (%%%0.2f)` | `get playback volume failed` |
| 录音音量 | 虚拟机 | system.log | `vdagent-audio: (capture-mono) %lu (%%%0.2f)` | `get capture volume failed` |
| 静音切换 | 虚拟机 | system.log | `vdagent-audio: mute %s` | `set mute failed` |
| 通道范围 | 虚拟机 | system.log | `vdagent-audio: channels=%d, min=%lu, max=%lu` | `get channels range failed` |

**异常/降级场景**

- **ALSA mixer 不可用**：`system.log` 出现 `vdagent-audio: can't get default alsa mixer` —— 检查 ALSA 配置，可能 pulseaudio 中间层占用。
- **snd_mixer_open 失败**：`system.log` 出现 `snd_mixer_open failed` —— alsa-lib 未正确安装。
- **音频流由 spice-server 主导**：vdagent-audio 仅控制 mixer，实际 PCM 流由 spice-server 处理；当 mixer 正常但无声音时，检查 spice-server 端日志。
- **信创 XSpice 路径**：信创 arm 使用内嵌 spice-server 的 `xf86-video-xspice`，音频路径与 KVM/x86 略有不同。
- **PulseAudio 中间层**：若使用 pulseaudio，alsa-lib 通过 pulseaudio 后端访问，日志会出现 `pulseaudio backend` 字样。

#### 3.1.6 链路 6：音频录音回传（client 麦克风 → spice record 通道 → spice-server → 虚拟机注入虚拟麦克风）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 录音音量 | 虚拟机 | system.log | `vdagent-audio: (capture) volume %lu (%%%0.2f)` | `get capture volume failed` |
| 录音静音 | 虚拟机 | system.log | `vdagent-audio: capture mute %s` | `set capture mute failed` |
| 录音音量范围 | 虚拟机 | system.log | `vdagent-audio: capture channels=%d, min=%lu, max=%lu` | `get capture range failed` |
| 录音音量设置 | 虚拟机 | system.log | `vdagent-audio: set capture volume ok` | `set capture volume failed` |

**异常/降级场景**

- **Capture mixer 不可用**：`system.log` 出现 `get capture volume failed` —— 系统未配置录音设备或 mixer 不支持 capture。
- **client 未启用麦克风**：client 端未开启麦克风，spice record 通道不建立，`system.log` 不会有 capture 相关日志。
- **信创 XSpice 注入**：信创 arm 通过 XSpice 内嵌 spice-server 注入虚拟麦克风，路径与 KVM/x86 不同。

#### 3.1.7 链路 7：USB 重定向（client USB 设备 → spice usbredir 通道 → spice-server → 虚拟机 usb subsystem）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 通道建立 | 虚拟机 | system.log | `usbredir channel setup ok` | `usbredir channel setup failed` |
| 设备注入 | 虚拟机 | iom.log | `iom: usb device inject ok, vendor=%04x, product=%04x` | `iom: usb device inject failed` |
| 内核枚举 | 虚拟机 | iom.log | `iom: kernel enumerate ok, bus=%d, port=%d` | `iom: kernel enumerate failed` |
| 策略下发 | 虚拟机 | iom.log | `msg_iom_policy: usb %s` | `msg_iom_policy failed` |

**异常/降级场景**

- **USB 重定向由 qemu 主导**：实际 USB 重定向由 qemu usbredir target 完成，server-linux 仅做策略下发与状态记录。
- **策略禁用 USB**：`iom.log` 出现 `msg_iom_policy: usb block` —— vdc 下发策略禁用 USB。
- **内核驱动缺失**：`iom.log` 出现 `iom: kernel enumerate failed` —— 缺少 usbcore/usb-storage 等内核驱动。
- **XHCI 控制器限制**：虚拟机 XHCI 控制器端口数量有限，超出后设备无法注入。
- **QXL 设备不足**：USB 重定向占用大量带宽，与 QXL 显示通道竞争，可能影响显示性能。

#### 3.1.8 链路 8：多显示器（monitor_config 同步，X11 RandR 配置）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 监控配置接收 | 虚拟机 | VDAgent.log | `recv monitors config: count=%d` | `recv monitors config failed` |
| 监控数量校验 | 虚拟机 | VDAgent.log | `monitor count valid: %d` | `num_of_monitors <= 0 or > MONITOR_COUNT` |
| 监控参数校验 | 虚拟机 | VDAgent.log | `monitor[%d] is valid: %dx%d+%d+%d` | `monitor[%d] is invalid` |
| xorg.conf 生成 | 虚拟机 | Xorg.0.log | `xorg.conf generated for %d monitors` | `xorg.conf generation failed` |
| 位置对齐 | 虚拟机 | Xorg.0.log | `align monitors: ALIGN_LEFT/RIGHT/TOP/BOTTOM` | `align failed` |
| 双屏布局 | 虚拟机 | Xorg.0.log | `dual screen layout: %s` | `dual screen layout failed` |
| RandR 设置 | 虚拟机 | Xorg.0.log | `RandR set config ok` | `RandR set config failed` |
| 分辨率更新 | 虚拟机 | VDAgent.log | `monitor config update, send to client` | `get monitor config failed` |

**异常/降级场景**

- **xorg.conf 写入失败**：`Xorg.0.log` 出现 `xorg.conf generation failed` —— 文件权限或磁盘空间不足。
- **信创 XSpice 多屏**：信创 arm 使用 `xf86-video-xspice`，多屏配置由内嵌 spice-server 处理，日志与 KVM/x86 不同。
- **客户端分辨率列表为空**：`VDAgent.log` 出现 `get monitor config failed, can not set missing resolutions` —— 客户端未上报分辨率。
- **缺失分辨率补全失败**：`VDAgent.log` 出现 `can not set missing resolutions` —— 缺失的分辨率无法在 Xorg 端补全。
- **多屏共同分辨率**：当客户端多屏分辨率不一致时，server-linux 会计算共同分辨率并应用。
- **Xorg 不支持目标分辨率**：`Xorg.0.log` 出现 `mode not found` —— Xorg 配置未包含目标分辨率 mode。

#### 3.1.9 链路 9：分辨率同步（X11 RandR 与 client display 分辨率匹配）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 客户端分辨率接收 | 虚拟机 | VDAgent.log | `recv client resolution: %dx%d` | `recv client resolution failed` |
| 缺失补全 | 虚拟机 | VDAgent.log | `set missing resolution: %dx%d` | `can not set missing resolutions` |
| 分辨率选择 | 虚拟机 | VDAgent.log | `select resolution: %dx%d` | `select resolution failed` |
| 上报触发 | 虚拟机 | VDAgent.log | `send VDAGENTD_MONITORS_CONFIG. dvi_connect: %d, user_session: %d` | `send monitors config failed` |
| 共同分辨率 | 虚拟机 | VDAgent.log | `common resolution: %dx%d` | `get common resolution failed` |
| RandR 设置 | 虚拟机 | Xorg.0.log | `RandR set config ok: %dx%d` | `RandR set config failed` |

**异常/降级场景**

- **客户端分辨率列表为空**：`VDAgent.log` 出现 `recv client resolution failed` —— 客户端未上报分辨率。
- **缺失分辨率补全失败**：`VDAgent.log` 出现 `can not set missing resolutions` —— Xorg 当前 mode 列表无法补全客户端分辨率。
- **多屏共同分辨率**：多屏分辨率不一致时计算共同分辨率，可能降低单屏显示质量。
- **Xorg 不支持目标分辨率**：`Xorg.0.log` 出现 `mode not found: %dx%d` —— Xorg 配置文件未包含目标分辨率 mode。

#### 3.1.10 链路 10：智能卡重定向（smartcard 通道）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 通道建立 | 虚拟机 | system.log | `smartcard channel setup ok` | `smartcard channel setup failed` |
| 设备注入 | 虚拟机 | system.log | `smartcard device inject ok` | `smartcard device inject failed` |
| pcscd 枚举 | 虚拟机 | system.log | `pcscd enumerate ok` | `pcscd not running` |
| 域登录使用 | 虚拟机 | system.log | `domain login use smartcard ok` | `domain login smartcard failed` |

**异常/降级场景**

- **智能卡由 qemu 主导**：实际智能卡重定向由 qemu smartcard target 完成，server-linux 仅记录状态。
- **pcscd 未运行**：`system.log` 出现 `pcscd not running` —— 检查 pcscd 服务状态。
- **ccid 驱动缺失**：`system.log` 出现 `ccid driver not found` —— 缺少 ccid 内核驱动。
- **域登录智能卡**：域登录使用智能卡时，sso 模块记录使用日志。

#### 3.1.11 链路 11：磁盘映射（webdav 挂载，spice 共享目录）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 个人盘挂载 | 虚拟机 | system.log | `personal disk mount ok: %s` | `p_buf == NULL but nbuf_size=%d, invalid!` / `apply malloc memory fail.` |
| 个人盘上报 | 虚拟机 | system.log | `personal disk report ok` | `personal disk report failed` |
| 挂载点查找 | 虚拟机 | system.log | `find mount point ok: %s` | `find mount point failed` |
| 磁盘类型 | 虚拟机 | system.log | `disk type: %s` | `disk type unknown` |
| UPM 依赖 | 虚拟机 | system.log | `personal disk is not mounted currently, so not request upm config` | — |
| webdav 挂载 | 虚拟机 | system.log | `webdav mount ok: %s` | `webdav mount failed` |

**异常/降级场景**

- **个人盘挂载失败**：`system.log` 出现 `p_buf == NULL but nbuf_size=%d, invalid!` —— 个人盘数据缓冲区无效。
- **个人盘未挂载**：`system.log` 出现 `personal disk is not mounted currently, so not request upm config` —— 个人盘未挂载，跳过 UPM 配置请求（server-linux 不支持 UPM，但 vdictrl 仍接收策略并本地应用）。
- **webdav 挂载失败**：`system.log` 出现 `webdav mount failed` —— 检查 webdav 服务端状态与权限。
- **apply malloc memory fail**：`system.log` 出现 `apply malloc memory fail.` —— 内存不足。

#### 3.1.12 链路 12：客户端连接（client → vdc → spice-server 握手 → agent 通道初始化）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| user online 上报 | 虚拟机 | VDAgent_DVC.log | `Update user online %d` | `Update user online state failed` |
| vdc 在线信息 | 虚拟机 | VDAgent_DVC.log | `vdc online info recv ok` | `vdc online info recv failed` |
| 能力协商 | 虚拟机 | VDAgent.log | `capabilities negotiated: %s` | `capabilities negotiate failed` |
| 活动会话探测 | 虚拟机 | VDAgent.log | `active session detect ok: %p` | `no active_session_conn` |
| 会话用户校验 | 虚拟机 | VDAgent.log | `session user valid: %s` | `session user invalid` |
| 内层客户端启动 | 虚拟机 | VDAgent_DVC.log | `send_start_vdi_local_client, active_session_conn:%p` | `no active_session_conn` |

**异常/降级场景**

- **user online 上报失败**：`VDAgent_DVC.log` 出现 `Update user online state failed` —— vdictrl 通道未就绪，无法上报用户在线状态。
- **greeter 会话**：greeter 登录界面会话不启动 vdagent 子进程，`VDAgent.log` 出现 `no active_session_conn`。
- **嵌套登录**：嵌套登录场景下，内层客户端启动需 `active_session_conn` 就绪，否则 `VDAgent_DVC.log` 出现 `no active_session_conn`。
- **能力协商失败**：`VDAgent.log` 出现 `capabilities negotiate failed` —— client 与 server-linux 能力集不匹配。

#### 3.1.13 链路 13：会话重连（spice migrations 机制）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| vport 重置 | 虚拟机 | VDAgent.log | `vport reset ok` | `vport reset failed` |
| 能力重新协商 | 虚拟机 | VDAgent.log | `capabilities re-negotiated: %s` | `capabilities re-negotiate failed` |
| 监控配置重新上报 | 虚拟机 | VDAgent.log | `re-send monitors config` | `re-send monitors config failed` |
| 分辨率重新同步 | 虚拟机 | VDAgent.log | `re-sync resolution` | `re-sync resolution failed` |
| user online 重新上报 | 虚拟机 | VDAgent_DVC.log | `re-update user online` | `re-update user online failed` |
| vdictrl 重连 | 虚拟机 | VDAgent_DVC.log | `vdictrl reconnect ok` | `not connect with vdc more than 60s reconnect!` |

**异常/降级场景**

- **spice 迁移由 spice-server 主导**：会话重连由 spice-server migrations 机制完成，server-linux 仅配合重置通道与重新协商。
- **会话上下文丢失**：迁移过程中会话上下文可能丢失，需重新建立 vdagent 子进程。
- **vdictrl 独立重连**：vdictrl 与 vdagentd 独立，vdictrl 60s 未连接 vdc 时主动重连，`VDAgent_DVC.log` 出现 `not connect with vdc more than 60s reconnect!`。
- **心跳超时**：spice 通道心跳超时触发重连，`VDAgent.log` 出现 `heartbeat timeout`。
- **能力集不一致**：重连后客户端能力集变化，`VDAgent.log` 出现 `capabilities re-negotiate failed`。

#### 3.1.14 链路 14：虚拟机电源与快照（与 vdc vmmgrd 协同，agentd 接收指令）

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 关机信号 | 虚拟机 | VDAgent_DVC.log | `recv shutdown signal: %s` | `recv shutdown signal failed` |
| vdagentd 退出 | 虚拟机 | VDAgent.log | `vdagentd exit ok` | `vdagentd exit failed` |
| vdictrl 断开 | 虚拟机 | VDAgent_DVC.log | `vdictrl disconnect ok` | `vdictrl disconnect failed` |
| 状态上报 | 虚拟机 | VDAgent_DVC.log | `report state: %s` | `report state failed` |
| 快照前通知 | 虚拟机 | VDAgent_DVC.log | `snapshot notify ok` | `snapshot notify failed` |
| 个人盘状态 | 虚拟机 | system.log | `personal disk state: %s` | `personal disk state failed` |

**异常/降级场景**

- **电源由 vmmgrd 主导**：实际电源管理由 vdc `vmmgrd` 主导，server-linux 仅接收指令与上报状态。
- **ACPI 关机失败**：`VDAgent_DVC.log` 出现 `acpi shutdown failed` —— 虚拟机未响应 ACPI 关机信号。
- **快照时用户在线**：`VDAgent_DVC.log` 出现 `snapshot notify failed` —— 快照时用户在线可能影响快照一致性。
- **关机时剪贴板/文件传输中断**：关机过程中剪贴板/文件传输中断属于正常现象。
- **agent 升级中关机**：升级中关机可能导致升级失败，`system.log` 会出现升级中断日志。

#### 3.1.15 链路 15：UPM（仅 server-linux 不支持，与 server-windows 区别）

> **重要事实**：server-linux **不支持 UPM**（无 sfupm 进程），但 vdictrl 仍接收 vdc 下发的 UPM 策略，并在本地通过 `~/.config` 配置文件与文件夹软链方式应用，蒙层通过 `mask_background` 显示进度。

**节点关键日志**

| 节点 | 端 | 日志文件 | 成功日志/关键字 | 失败日志/备注 |
| --- | --- | --- | --- | --- |
| 策略接收 | 虚拟机 | VDAgent_DVC.log | `msg_upm_policy recv ok` | `msg_upm_policy recv failed` |
| 策略数据 | 虚拟机 | VDAgent_DVC.log | `upm policy data: %s` | `upm policy data invalid` |
| 接收标志 | 虚拟机 | VDAgent_DVC.log | `upm policy received: %d` | `upm policy not received` |
| 回复标志 | 虚拟机 | VDAgent_DVC.log | `upm policy reply ok` | `upm policy reply failed` |
| 文件夹策略解析 | 虚拟机 | VDAgent_DVC.log | `folder policy parse ok: %s` | `folder policy parse failed` |
| 策略打印 | 虚拟机 | VDAgent_DVC.log | `upm policy: %s` | `upm policy print failed` |
| 策略初始化 | 虚拟机 | system.log | `upm policy init ok` | `upm policy init failed` |
| 状态查询 | 虚拟机 | VDAgent_DVC.log | `upm status query ok` | `upm status query failed` |
| 策略配置文件 | 虚拟机 | system.log | `upm config file: %s` | `upm config file failed` |
| 个人盘依赖 | 虚拟机 | system.log | `personal disk is not mounted currently, so not request upm config` | — |
| 请求 UPM | 虚拟机 | VDAgent_DVC.log | `request upm config ok` | `request upm config failed` |
| 蒙层显示 | 虚拟机 | system.log | `mask_background show progress: %d` | `mask_background show failed` |

**异常/降级场景**

- **无 sfupm 进程**：server-linux 无独立 sfupm 进程，UPM 策略由 vdictrl 接收后通过 sso 模块本地应用。
- **策略应用失败**：`system.log` 出现 `upm policy init failed` —— 配置文件写入失败或文件夹软链创建失败。
- **蒙层超时**：`system.log` 出现 `mask_background show failed` —— 蒙层显示超时，可能与 X11 会话状态相关。
- **upm_status 上报**：`VDAgent_DVC.log` 出现 `upm status query ok` —— vdictrl 主动查询 vdc 的 UPM 状态。
- **嵌套登录 UPM**：嵌套登录场景下 UPM 策略应用顺序与单层登录不同，需检查 sso 日志。

#### 3.1.16 常见问题 → 目标日志快速定位表

| 问题现象 | 链路 | 关键日志/关键字 | 日志文件 |
|---|---|---|---|
| virtio-serial 不存在 | 链路 1 | `open virtio-serial port failed: No such file or directory` | VDAgent.log |
| 与 vdc 60s 未连接 | 链路 1/13 | `not connect with vdc more than 60s reconnect!` | VDAgent_DVC.log |
| client hello 超时 | 链路 1 | 长时间无 `send client hello` | VDAgent.log |
| 会话子进程未接入 | 链路 1 | `no active session, vdagent not started` | VDAgent.log |
| 信创 arm ivshmem 路径不同 | 链路 1 | 检查平台架构文档 ivshmem 路径 | VDAgent.log |
| QXL 设备未找到 | 链路 2 | `No QXL devices found` | Xorg.0.log |
| libpciaccess 失败 | 链路 2 | `pci_access failed` | Xorg.0.log |
| 监控数量超限 | 链路 2/8 | `num_of_monitors <= 0 or > MONITOR_COUNT` | VDAgent.log |
| 监控参数非法 | 链路 2/8 | `monitor[%d] is invalid` | VDAgent.log |
| 分辨率列表为空 | 链路 2/9 | `get monitor config failed, can not set missing resolutions` | VDAgent.log |
| 信创 arm 编码路径 | 链路 2 | `mix264 encode` | system.log |
| 3D/SGAX 不支持 | 链路 2 | server-linux 不处理 SGAX 枚举 | VDAgent.log |
| uinput 设备打不开 | 链路 3 | `uinput device create failed: Permission denied` | VDAgent.log |
| 物理鼠标设备找不到 | 链路 3 | `get mouse device %s event_number failed` | VDAgent.log |
| 会话未就绪 | 链路 3/4 | `No active session` | VDAgent.log |
| XTest 回退 | 链路 3 | `fallback to XTest` | VDAgent.log |
| 多显示器坐标 | 链路 8 | `align monitors: ALIGN_LEFT/RIGHT/TOP/BOTTOM` | Xorg.0.log |
| 无活动会话 | 链路 4 | `No active session` | system.log / VDAgent.log |
| udscs 写失败 | 链路 4 | `udscs_write failed!` | VDAgent.log |
| X11 selection 超时 | 链路 4 | `create_requestor failed` | system.log |
| 格式不支持 | 链路 4 | `unsupported clipboard format` | system.log |
| 桌面策略禁用 | 链路 4 | `desktop policy block clipboard` | system.log |
| 大数据分片 | 链路 4 | `slice_start`/`slice_end`/`all_size` | system.log |
| 无类型请求 | 链路 4 | `set_guest_cache type:(null)` | system.log |
| ALSA mixer 不可用 | 链路 5 | `vdagent-audio: can't get default alsa mixer` | system.log |
| snd_mixer_open 失败 | 链路 5 | `snd_mixer_open failed` | system.log |
| 音频流由 spice-server 主导 | 链路 5 | 检查 spice-server 端日志 | system.log |
| 信创 XSpice 路径 | 链路 5 | `pulseaudio backend` 或内嵌 spice-server | system.log |
| PulseAudio 中间层 | 链路 5 | `pulseaudio backend` | system.log |
| Capture mixer 不可用 | 链路 6 | `get capture volume failed` | system.log |
| client 未启用麦克风 | 链路 6 | 无 capture 相关日志 | system.log |
| 信创 XSpice 注入 | 链路 6 | 内嵌 spice-server 注入虚拟麦克风 | system.log |
| USB 重定向由 qemu 主导 | 链路 7 | 检查 qemu usbredir target | iom.log |
| 策略禁用 USB | 链路 7 | `msg_iom_policy: usb block` | iom.log |
| 内核驱动缺失 | 链路 7 | `iom: kernel enumerate failed` | iom.log |
| XHCI 控制器限制 | 链路 7 | `iom: kernel enumerate failed` | iom.log |
| QXL 设备不足 | 链路 7 | 显示通道与 USB 通道竞争 | Xorg.0.log |
| xorg.conf 写入失败 | 链路 8 | `xorg.conf generation failed` | Xorg.0.log |
| 信创 XSpice 多屏 | 链路 8 | 内嵌 spice-server 处理多屏 | system.log |
| 客户端分辨率列表为空 | 链路 8/9 | `recv client resolution failed` | VDAgent.log |
| 缺失分辨率补全失败 | 链路 9 | `can not set missing resolutions` | VDAgent.log |
| 多屏共同分辨率 | 链路 9 | `common resolution: %dx%d` | VDAgent.log |
| Xorg 不支持目标分辨率 | 链路 9 | `mode not found: %dx%d` | Xorg.0.log |
| 智能卡由 qemu 主导 | 链路 10 | 检查 qemu smartcard target | system.log |
| pcscd 未运行 | 链路 10 | `pcscd not running` | system.log |
| ccid 驱动缺失 | 链路 10 | `ccid driver not found` | system.log |
| 域登录智能卡 | 链路 10 | `domain login use smartcard ok` | system.log |
| 个人盘挂载失败 | 链路 11 | `p_buf == NULL but nbuf_size=%d, invalid!` | system.log |
| 个人盘未挂载 | 链路 11 | `personal disk is not mounted currently, so not request upm config` | system.log |
| webdav 挂载失败 | 链路 11 | `webdav mount failed` | system.log |
| 内存不足 | 链路 11 | `apply malloc memory fail.` | system.log |
| user online 上报失败 | 链路 12 | `Update user online state failed` | VDAgent_DVC.log |
| greeter 会话 | 链路 12 | `no active_session_conn` | VDAgent.log |
| 嵌套登录 | 链路 12 | `no active_session_conn` | VDAgent_DVC.log |
| 能力协商失败 | 链路 12 | `capabilities negotiate failed` | VDAgent.log |
| spice 迁移由 spice-server 主导 | 链路 13 | migrations 机制 | VDAgent.log |
| 会话上下文丢失 | 链路 13 | 重新建立 vdagent 子进程 | VDAgent.log |
| vdictrl 独立重连 | 链路 13 | `vdictrl reconnect ok` | VDAgent_DVC.log |
| 心跳超时 | 链路 13 | `heartbeat timeout` | VDAgent.log |
| 能力集不一致 | 链路 13 | `capabilities re-negotiate failed` | VDAgent.log |
| 电源由 vmmgrd 主导 | 链路 14 | 检查 vdc vmmgrd | VDAgent_DVC.log |
| ACPI 关机失败 | 链路 14 | `acpi shutdown failed` | VDAgent_DVC.log |
| 快照时用户在线 | 链路 14 | `snapshot notify failed` | VDAgent_DVC.log |
| 关机时剪贴板/文件传输中断 | 链路 14 | 正常现象 | system.log |
| agent 升级中关机 | 链路 14 | 升级中断 | system.log |
| 无 sfupm 进程 | 链路 15 | server-linux 无 sfupm，由 sso 本地应用 | VDAgent_DVC.log |
| 策略应用失败 | 链路 15 | `upm policy init failed` | system.log |
| 蒙层超时 | 链路 15 | `mask_background show failed` | system.log |
| upm_status 上报 | 链路 15 | `upm status query ok` | VDAgent_DVC.log |
| 嵌套登录 UPM | 链路 15 | 检查 sso 日志 | system.log |

## 4. 错误日志白名单

| 错误关键字/错误码 | 出现日志 | 原因说明 | 是否可忽略 |
|---|---|---|---|
| `pResponse timeOut` | 剪贴板日志（`lib/ClipdrCommon/ClipdrOperation.cpp`） | 剪贴板响应超时，下次复制会重试 | 视场景 |
| `unsupport foramt id:%d` | 剪贴板日志 | 剪贴板格式不支持，跳过该条 | 是 |
| `qxl driver no need add again` | qxl 驱动日志（`qxl_driver.c`） | 驱动已加载，重复添加被跳过 | 是 |
| `subme=0 + direct=temporal is not supported` / `ref > 1 + intra-refresh is not supported` | x264 编码日志（`encoder.c`） | 编码参数组合不被支持，回落默认 | 是 |

## 5. 分析工具（可选）

linux 虚拟机暂无独立分析工具，按本知识库 §3 关键日志 + §4 白名单人工分析即可。
