# qemu 日志知识库

> **§3.3 业务链路关键节点日志依据 references/server-qemu-业务流程.md（VDI5.9.6R1，源码核对）整合**。
>
> **server-qemu 关键事实**：
> - 部署形态：HCI/VMP 平台 qemu-kvm 进程内链接库（spice-server 0.15.0 上游基线 + 深信服 SRAP 协议增强 + mix264 编码器 + SDT 传输）
> - 16 条核心业务链路：spice-server 启动与端口监听 / 客户端 spice 握手 / 通道创建 / 显示采集与编码（mix264）/ 键鼠注入 / 音频采集与传输（playback）/ 音频录音回传（record）/ 剪贴板同步 / USB 重定向 / 虚拟机电源与快照 / 显示迁移 / 多显示器 / 分辨率同步 / 智能卡重定向 / 3D SGAX 协议转发 / 会话断线重连
> - 核心进程：spice-server（链接进 qemu 进程，作为 qemu 的 spice 后端），子模块：reds（核心状态机）/ main-channel / display-channel + dcc / inputs-channel / cursor-channel / sound / spicevmc / smartcard / mix264 编码器 / srap_worker / SDT / host-renderer（SGAX 3D 转发，监听 8888）
> - 关键端口：3128（默认 spice_port，plain）/ 8005（spice_secure_port，TLS）/ 8006（plain 备用）/ 8888（host-renderer SGAX 3D 转发）/ SDT（基于 SRT 的 UDP 可靠传输）
> - spice 通道类型：main / display / inputs / cursor / playback / record / usbredir / smartcard / migrations / clip（经 spicevmc VDI_PORT）
> - 与虚拟机 agent 通信：virtio-serial（vdi_port，linux）/ vxio（windows），通过 spicevmc 通道
> - 与 vdc 协同：vmmgrd 控制 VM 生命周期，cloudmgrd 管理资源；qemu 接收 vdc monitor 命令
> - 显示编码：mix264（H.264/AVC + PLZ/JPEG 双流），亦支持 MJPEG/GLZ/LZ4/QUIC
> - 日志文件：`sfvt_qemu_<vmid>.log`（spice-server 核心 + mix264 + srap）/ `sfvt_renderer_<vmid>.log`（host-renderer SGAX 3D 转发）/ `vdi_camera_<vmid>.log`（高拍仪）/ `kernel.log`（内核）
> - **TAG 约定**：模块标签作为日志 TAG（`reds`/`display`/`inputs`/`cursor`/`sound`/`[Playback]`/`[Record]`/`vmc`/`smartcard`/`me-<id>`/`mix264`/`srap`/`stream`/`trace_sgax`/`migration`/`qxl`/`main`），格式 `时间 [ pid/ tid ] 级别 TAG: 日志内容`；日志关键字以源码位置标注（如 `reds.cpp`），便于精确回源码核对
> - 显示驱动：QXL（windows 7）/ TitanGPU（windows 10/11 3D）/ xf86-video-qxl（ubuntu）/ xf86-video-xspice（kylin/UOS）
> - 多客户端：默认单客户端（allow_multiple_clients 可配），seamless 迁移不支持多客户端
> - 与 server-sdx 差异：qemu 是单进程多线程模型（编码 mix264 内嵌，采集来自虚拟机 QXL 驱动），sdx 是独立 sdxhost 进程 + xcapture/xinput/xsound 子进程 + FastIPC 模型（采集来自物理 pc 桌面）

## 1. 日志目录结构

> 本节由「1.1 布局树（顶层分区）+ 1.2 目录规则表（行自包含，含完整相对路径）」组成。

qemu 端日志位于虚拟机对应的宿主机侧日志目录（按 vmid 分文件），文件名后缀为 `<vmid>`。数据来源：server-platform-qemu.md §关键日志文件。

### 1.1 布局

所有日志文件平铺于同一日志根目录（`.`），无子目录分层：

```
.                                    # 宿主机侧 qemu 日志目录
├── sfvt_qemu_<vmid>.log             # qemu 日志
├── sfvt_renderer_<vmid>.log         # host-render 日志
├── vdi_camera_<vmid>.log            # 高拍仪优化模块日志
├── sfvt_vm_ipless.log               # vm_ipless进程日志
├── sfvt_vm_tunnel.log               # vm_tunnel 进程日志
└── kernel.log                       # 内核日志
```

### 1.2 目录规则表

| 目录（完整相对路径） | 日志文件 | 用途 | 读取方式 | 注意 |
| --- | --- | --- | --- | --- |
| `./` | sfvt_qemu_<vmid>.log | qemu 日志 | 文本 | `<vmid>` 是虚拟机的 vmid |
| `./` | sfvt_renderer_<vmid>.log | host-render 日志 | 文本 | 3D 虚拟机走 sgax1.0 协议时使用，当前主要是 win7 3D 虚拟机 |
| `./` | vdi_camera_<vmid>.log | 高拍仪优化模块日志 | 文本 | — |
| `./` | kernel.log | 内核日志 | 文本 | — |
| `./` | sfvt_vm_ipless.log | vm_ipless进程日志，跟vdc进行通信 | 文本 | — |
| `./` | sfvt_vm_tunnel.log | vm_tunnel 进程日志，把数据通过virtio-serial转发给虚拟机agent | 文本 | — |

### 日志格式说明

- **格式**：`时间 [ pid/ tid ] 级别 TAG: 日志内容`
- **示例**：`2025-11-25 14:59:24 [ 1234/ 5678] INFO  reds: client connected from 192.168.1.100`
- pid/tid 用于进程/线程级追踪；TAG 为模块标签（详见 §3）

## 2. 日志文件清单

| 日志文件 | 所属模块 | 格式 | 说明 |
|---|---|---|---|
| sfvt_qemu_<vmid>.log | spice-server 核心 + MIX264 编码器 | 文本 | 服务端核心日志和 MIX264 编码器日志，包含连接、通道、编码、编码参数、帧率、码率等信息 |
| vdi_camera_<vmid>.log | 高拍仪/uvc 摄像头优化服务端 | 文本 | 高拍仪优化服务端模块日志，与终端高拍仪优化客户端模块交互、图像解码、格式转换等 |
| sfvt_renderer_<vmid>.log | sgax1.0 协议服务端 | 文本 | sgax1.0 协议（3D 虚拟机）服务端模块，监听 8888 端口，终端连接该端口后转发 GPCapture 编码的视频流（仅 win7 3D 等部分场景） |
| kernel.log | Linux 内核 | 文本 | 宿主机内核日志 |

## 3. 关键日志列表

### 3.1 关键日志标签（按 TAG 字段过滤）

| 标签 | 说明 | 适用场景 |
|------|------|----------|
| reds | 服务端核心 | 连接建立、断开、认证 |
| display | 显示通道 | 图像编码、分辨率变化 |
| inputs | 输入通道 | 鼠标键盘事件处理 |
| cursor | 光标通道 | 光标形状、位置变化 |
| sound | 音频通道 | 音频播放、录制 |
| mix264 | MIX264 编码 | H.264 编码、视频检测 |
| srap | SRAP 协议 | SRAP 封装、增量压缩 |

### 3.2 按问题类别查找

- **连接/认证/断线**：sfvt_qemu_<vmid>.log 中 TAG=reds 的行
- **显示/图像编码**：sfvt_qemu_<vmid>.log 中 TAG=display 与 TAG=mix264
- **输入/键鼠**：sfvt_qemu_<vmid>.log 中 TAG=inputs
- **光标**：sfvt_qemu_<vmid>.log 中 TAG=cursor
- **音频**：sfvt_qemu_<vmid>.log 中 TAG=sound
- **SRAP 协议异常**：sfvt_qemu_<vmid>.log 中 TAG=srap
- **3D sgax1.0 渲染**：sfvt_renderer_<vmid>.log
- **高拍仪/摄像头**：vdi_camera_<vmid>.log
- **宿主机内核/资源**：kernel.log

### 3.3 业务链路关键节点日志

> **资源范围**：本节整合 server-qemu 16 条核心业务链路的关键节点日志，源文档 `references/server-qemu-业务流程.md`（VDI5.9.6R1，源码核对，源码基线 `/home/sangfor/sources/projects/VDI596R1/hci/spice-server/spice-0.15.0`）。
>
> **TAG 约定**：模块标签作为日志 TAG，格式 `时间 [ pid/ tid ] 级别 TAG: 日志内容`；日志关键字保留源码位置（如 `reds.cpp`），便于精确回源码核对。
>
> **模块与日志文件清单**（与 §1/§2 路径对应，路径 `<vmid>` 为虚拟机 vmid）：
>
> | 模块 | 源文件 | 日志 TAG | 日志文件 |
> |------|--------|---------|---------|
> | spice-server 核心 | reds.cpp | `reds` | sfvt_qemu_<vmid>.log |
> | 主通道 | main-channel.cpp | `main` | sfvt_qemu_<vmid>.log |
> | 显示通道 | display-channel.cpp / dcc.cpp / dcc-send.cpp | `display` | sfvt_qemu_<vmid>.log |
> | QXL 命令处理 | red-qxl.cpp / red-parse-qxl.cpp | `qxl` | sfvt_qemu_<vmid>.log |
> | 输入通道 | inputs-channel.cpp | `inputs` | sfvt_qemu_<vmid>.log |
> | 光标通道 | cursor-channel.cpp | `cursor` | sfvt_qemu_<vmid>.log |
> | 音频通道 | sound.cpp | `[Playback]` / `[Record]` | sfvt_qemu_<vmid>.log |
> | VMC 通道 | spicevmc.cpp | `vmc` | sfvt_qemu_<vmid>.log |
> | 智能卡通道 | smartcard.cpp | `smartcard` | sfvt_qemu_<vmid>.log |
> | mix264 编码器 | srap/mix264_encoder.cpp / mix264_fqp.c | `me-<id>` / `mix264` | sfvt_qemu_<vmid>.log |
> | SRAP 增强 | srap/srap_worker.cpp / srap/spice_conf.c | `srap` | sfvt_qemu_<vmid>.log |
> | 视频流 | video-stream.cpp / stream-channel.cpp | `stream` | sfvt_qemu_<vmid>.log |
> | 迁移协议 | migration-protocol.h / reds.cpp | `migration` | sfvt_qemu_<vmid>.log |
> | SGAX 3D 转发 | host-renderer（vDesktopServ/VDGAX） | `trace_sgax` | sfvt_renderer_<vmid>.log |
> | 高拍仪 | libuvcsrv | - | vdi_camera_<vmid>.log |
> | 内核 | - | - | kernel.log |
>
> **spice 通道类型枚举**：`SPICE_CHANNEL_MAIN` / `SPICE_CHANNEL_DISPLAY` / `SPICE_CHANNEL_INPUTS` / `SPICE_CHANNEL_CURSOR` / `SPICE_CHANNEL_PLAYBACK` / `SPICE_CHANNEL_RECORD` / `SPICE_CHANNEL_USBREDIR` / `SPICE_CHANNEL_SMARTCARD` / `SPICE_CHANNEL_MIGRATION`；clip 经 spicevmc（VDI_PORT）子通道。
>
> **关键端口**：3128（默认 plain）/ 8005（TLS）/ 8006（plain 备用）/ 8888（host-renderer SGAX 3D 转发）/ SDT（基于 SRT 的 UDP 可靠传输）。

#### 3.3.1 spice-server 启动与端口监听

qemu 进程启动时通过 spice-server 库的 `spice_server_init` 初始化 spice 后端，监听 plain/TLS/SDT 三类端口，由 vdc vmmgrd 拉起 qemu 时通过 `-spice` 参数指定端口、密码、TLS 证书等配置。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 启动 | spice 初始化 | （`spice_server_init` 成功） | `Failed to initialize SASL auth %s`（`reds.cpp`） | qemu 主线程 |
| 启动 | RSA 初始化 | （`openssl_init` 成功） | `not initialising RSA key`（`reds.cpp`） / `OpenSSL BIGNUMS alloc failed` | 仅启用 ticket 时 |
| 启动 | SSL 上下文 | （`reds_init_ssl` 成功） | `Could not allocate new SSL context`（`reds.cpp`） / `Could not load certificates from %s` / `Could not use CA file %s` | 配置 tls-port 时 |
| 监听 | plain 端口 | `init nonsecure listen_socket ok, port:%d`（`reds.cpp`） | `binding socket to %s:%d failed` / `listen fail, errno %d(%s)` / `watch_add listen_socket fail` | 默认 3128 |
| 监听 | TLS 端口 | `init secure_listen_socket ok, secure_port:%d`（`reds.cpp`） | `watch_add secure_listen_socket fail` | 默认 8005 |
| 监听 | SDT 端口 | `srt init success accept %d`（`reds.cpp`） / `init listen_srt_socket ok, port:%d`（`reds.cpp`） | `srt getaddrinfo(%s,%s): %s` / `srt listen: %s` / `init listen_srt_socket failed.` | 基于 SRT |
| 监听 | unix socket | `init unix listen socket ok, us_path %s`（`reds.cpp`） | - | 仅 AF_UNIX 场景 |
| 接受 | 客户端接入 | （`reds_handle_new_link` 进入握手） | `accept failed, %s`（`reds.cpp`） / `srt accept failed, %s` | listen fd 可读 |
| 迁移 | 迁移接口注册 | `SPICE_INTERFACE_MIGRATION`（`reds.cpp`） | `already have migration` / `unsupported migration interface` | qemu 注册迁移接口 |

异常场景：端口被占用 (`binding socket to %s:%d failed`) / TLS 证书缺失仅 plain 可用 / SASL 初始化失败回退 ticket 认证 / SDT 初始化失败仅 TCP 可用抗弱网下降 / accept 失败 / 无任何可用端口时仅作 QXL 渲染后端。

#### 3.3.2 客户端 spice 握手（SpiceLinkMess/SpiceLinkReply、TLS、ticket 校验）

客户端经 vdc proxy 转发到 spice-server 监听端口，spice-server 接受 TCP 连接后进入 spice 握手：客户端发送 SpiceLinkMess，服务端回 SpiceLinkReply + RSA pub_key，随后进入 ticket 校验或 SASL 认证。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 握手 | 接受连接 | （`reds_handle_new_link` 进入） | `accept failed, %s` | `reds.cpp` |
| 握手 | header 校验 | - | `Received wrong header: channel_type != SPICE_CHANNEL_MAIN`（`reds.cpp`） | 仅首通道校验 channel_type |
| 握手 | 版本校验 | - | （版本不匹配则断开） | SpiceLinkMess major/minor_version |
| 握手 | 通道分配 | `link channel type=%d, id=%d`（`reds.cpp`，usbredir） / `NEW Client %p mcc %p connect-id %d`（`reds.cpp`，main） | `link channel failed! the channel type=%d id=%d is already be used!`（`reds.cpp`） / `client %p channel (%d, %d) (type, id) wasn't found` | 通道复用校验 |
| 握手 | ticket 解密 | （RSA 解密成功） | `failed to decrypt RSA encrypted password`（`reds.cpp`） / `RSA modulus size is smaller than SPICE_MAX_PASSWORD_LENGTH` | `reds_handle_ticket` |
| 握手 | 密码校验 | （比对成功 → reds_handle_link） | `Ticketing is enabled, but no password is set. please set a ticket first` / `Ticket has expired` / `Invalid password` | `reds_handle_ticket` |
| 握手 | 权限拒绝 | - | `reds_send_link_result(SPICE_LINK_ERR_PERMISSION_DENIED)` | 失败统一回送 |
| 握手 | 连接 id 分配 | `net test disable:%d`（`reds.cpp`） | - | connection_id==0 时随机分配 |
| 握手 | 双屏能力 | `client support dual, allow dual screen cap`（`reds.cpp`） / `Agent support splitd, enable dual screen`（`reds.cpp`） | `client not support dual, ignore dual screen cap` / `Agent not support splitd, disable dual screen` / `split enabled but client can not support dual screen, ignore other display or cursor channel` | 能力协商 |
| 握手 | 主通道建立 | `add main channel client`（`main-channel.cpp`） | - | `reds_handle_main_link` |
| 握手 | 通道不存在 | - | `sent %d out of %zd`（`reds.cpp`） | 通道数超出客户端支持 |
| 握手 | bad connection id | - | `reds_send_link_result(SPICE_LINK_ERR_BAD_CONNECTION_ID)` | 非主通道且无对应 client |
| 握手 | 通道不可用 | - | `reds_send_link_result(SPICE_LINK_ERR_CHANNEL_NOT_AVAILABLE)` | 通道类型未注册 |

异常场景：ticket 密码为空 / ticket 过期 / RSA 解密失败公钥不匹配 / 连接 id 冲突通道重复链接 / 通道未找到（客户端请求未启用的通道）/ 客户端能力不足仅单屏。

#### 3.3.3 通道创建（main/display/inputs/cursor/playback/record/clip/usbredir/smartcard/migrations）

主通道建立后服务端通过 SPICE_MSG_MAIN_INIT 通知客户端可用通道列表，客户端按需发起各子通道链接，spice-server 走 `reds_handle_other_links` 完成通道分配与 connect。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 通道创建 | 主通道初始化 | `add main channel client`（`main-channel.cpp`） | - | reds_handle_main_link |
| 通道创建 | 通道列表发送 | `sent %d out of %zd`（`reds.cpp`） | `split enabled but client can not support dual screen, ignore other display or cursor channel`（`reds.cpp`） | 通道数统计 |
| 通道创建 | display 通道 | `red_init surfaces number:%d`（`display-channel.cpp`） / `create display channel`（`display-channel.cpp`） | - | surface 数量 |
| 通道创建 | display 能力协商 | `display channel %u client support mix264 slice mode`（`reds.cpp`） / `display channel %u client support mix264 report` / `display channel %u client support sgax woc` | `display channel %u client not support mix264 slice mode` / `display channel %u client not support mix264 report` / `display channel %u client not support sgax woc` | `reds.cpp-3190` |
| 通道创建 | display 2K/高分辨率 | `display channel %u client support access 2k opt, server set access 2k opt`（`reds.cpp`） / `display channel %u client support access high resolution opt, server set access high resolution opt` | `display channel %u client donot support access 2k opt, server del access 2k opt` / `display channel %u client donot support access high resolution opt, server del access high resolution opt` | `reds.cpp-3162` |
| 通道创建 | display 客户端配置 | `display-%u client conf: encoder_id %u, encoder_type %u, mix264_fps %u, mix264_quality %u, mix264_qp %u, ...`（`dcc.cpp`） | - | dcc 构造时 |
| 通道创建 | display 编码开关 | `mix264 (hedc) %s`（`dcc.cpp`） / `cache_opt %s` / `cf_cache_opt %s` / `srap_opt %s` / `jpeg_quality: %d` | - | `dcc.cpp-136` |
| 通道创建 | display encoder 创建 | `vm is started when spice client connect, create mix264_encoder, ...`（`dcc.cpp`） | `mix264_buf_pool_new failed, buf_len %d` / `creating encoder with id == %d` 后 `timeout` | `dcc.cpp-576` |
| 通道创建 | inputs 通道 | `inputs channel client create`（`inputs-channel.cpp`） / `send input init, keyboard_modifiers %u` / `send mouse motion ack` | - | `inputs-channel.cpp-409` |
| 通道创建 | cursor 通道 | `create cursor channel`（`cursor-channel.cpp`） / `add cursor channel client` | - | `cursor-channel.cpp` |
| 通道创建 | playback 通道 | `support playback compress, set SPICE_PLAYBACK_CAP_COMPRESS`（`reds.cpp`） | `unsupport playback compress, del SPICE_PLAYBACK_CAP_COMPRESS` | `reds.cpp-3298` |
| 通道创建 | record 通道 | `support record compress, set SPICE_RECORD_CAP_COMPRESS`（`reds.cpp`） | `unsupport record compress, del SPICE_RECORD_CAP_COMPRESS` | `reds.cpp-3336` |
| 通道创建 | usbredir 通道 | `link channel type=%d, id=%d`（`reds.cpp`） / `vmc type:%s, channel_type:%s(%d), channel_id:%d, on connect success`（`spicevmc.cpp`） | `link channel failed! the channel type=%d id=%d is already be used!` / `failed to add client to spicevmc` | usbredir 多通道复用 |
| 通道创建 | smartcard 通道 | （smartcard 通道 client 构造） | - | `smartcard.cpp` |
| 通道创建 | clip 通道 | （经 spicevmc VDI_PORT，复用 vmc 通道） | - | `spicevmc.cpp` |

异常场景：客户端不支持双屏仅保留首屏 / mix264 能力不匹配关闭 slice/report/sgax woc / 2K/高分辨率不支持降级 / mix264 encoder 创建失败降级 MJPEG / encoder 创建超时退回 MJPEG / playback/record 压缩不支持传 PCM。

#### 3.3.4 显示采集与编码（mix264：H.264/AVC + PLZ/JPEG 双流）

显示数据由 QXL 驱动下发到 spice-server，经 red-qxl 解析为 RedDrawable，display-channel 调用 mix264 编码器对视频区域做 H.264 编码，对非视频区域做 PLZ/JPEG 编码，由 dcc-send 封装为 SPICE 消息发送到客户端。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 显示 | QXL 命令接收 | `qxl video stream %u data, size:%u.`（`red-parse-qxl.cpp`） | - | trace_sgax |
| 显示 | surface 创建 | `[display_surface]==>receive create surface cmd, ...`（`display-channel.cpp`） / `red surface create: surface id(%u), width(%u), height(%u), flags(%u), format(%u)`（`dcc.cpp`） | `avoiding creating a surface twice` / `invalid surface_id %u` / `failed on %d` | `display-channel.cpp-3187` |
| 显示 | surface 销毁 | `[display_surface]==>receive destroy surface cmd, ...`（`display-channel.cpp`） | `avoiding destroying a surface twice` | `display-channel.cpp` |
| 显示 | 渲染统计 | `%d-%u-%u, cost %" PRIu64 " us, red_drawable: %s`（`display-channel.cpp`） | - | 每帧渲染耗时 |
| 显示 | mix264 初始化 | `dcconf enable_fqpc %u, force fqpc_level %d`（`mix264_encoder.cpp`） / `vm is started when spice client connect, create mix264_encoder, ...`（`dcc.cpp`） | `me-%u: mix264_init failed, width:%d, height:%d` / `me-%u: me_stats_init failed` / `me-%u: invalid parameters, width %u, height %u` | `mix264_encoder.cpp-542` |
| 显示 | mix264 参数 | `me-%u: ...`（me_info/me_error/me_debug） | `me-%u: spice malloc for me_t failed` | mix264 编码器 id |
| 显示 | 视频流创建 | `create stream %p, stream index %d, dest_area (%d, %d, %d, %d) %dx%d, ...`（`video-stream.cpp`） | `alloc stream fail`（`video-stream.cpp`） / `stream info %d: vis region empty` | `video-stream.cpp` |
| 显示 | 视频流停止 | `stop stream %p, stream index %d, dest_area (%d, %d, %d, %d) %dx%d, ...`（`video-stream.cpp`） | - | `video-stream.cpp` |
| 显示 | 流升级 | `stream %d: upgrade by linked drawable. box ==>` / `stream %d: upgrade by drawable. box ==>` / `stream %d: upgrade by screenshot. has current %d. box ==>` | - | `video-stream.cpp-875` |
| 显示 | stream_report | - | `stream_report: invalid stream id %u` / `stream_report: no encoder for stream id %u` / `stream_report: the client does not support stream %u` / `stream_report: unique id mismatch: local (%u) != msg (%u)` | `dcc.cpp-1567` |
| 显示 | sgax 模式 | `red marshall video create (%ux%u)`（`dcc-send.cpp`） / `red marshall video data size(%u), pipe size(%u)`（`dcc-send.cpp`） / `red marshall video destory`（`dcc-send.cpp`） | - | trace_sgax |
| 显示 | jpeg 画质 | `STREAMSTATUS next frame change to jpeg quality=%d ratio=%d RANGE(%d-%d)`（`dcc.cpp`） / `enable jpeg %d jpeg_quality %d`（`dcc.cpp`） | `something wrong when get jpeg compress param, use default values` | 动态画质 |
| 显示 | 缓存优化 | `cache_opt %s` / `cf_cache_opt %s` / `srap_opt %s`（`dcc.cpp-131`） | - | 启用状态 |
| 显示 | 帧率控制 | `frame-render-notify %s` / `exp score %s`（`dcc.cpp-135`） | - | FQPC 帧控 |
| 显示 | DRAW_DONE | - | `unexpected DRAW_DONE received`（`dcc.cpp`） | 客户端异常 |
| 显示 | decode_ack 异常 | - | `dcc decode_ack is 0 but received a decode ack msg`（`dcc.cpp`） | 客户端未启用解码反馈 |

异常场景：mix264 初始化失败降级 MJPEG / surface 重复创建销毁静默忽略 / stream_report 异常丢弃反馈 FQPC 无法调整 / alloc stream 失败退回图像编码 / 客户端不支持 stream / sgax woc 不支持 3D 带宽上升 / FQPC 关闭固定 QP / jpeg 参数异常使用默认值。

#### 3.3.5 键鼠注入（spice-vdagentd/VDAgent 双向通道）

客户端键鼠事件经 inputs 通道发送到 spice-server，spice-server 通过 QEMU 输入设备接口注入到虚拟机；虚拟机内 server-linux（spice-vdagentd）/server-windows（VDAgent）通过 virtio-serial/vxio 反馈鼠标位置、键盘 LED 状态等。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 键鼠 | 输入通道初始化 | `inputs channel client create`（`inputs-channel.cpp`） / `send input init, keyboard_modifiers %u` | - | `inputs-channel.cpp` |
| 键鼠 | 键盘 modifiers | `send key modifiers, modifiers %u`（`inputs-channel.cpp`） | - | |
| 键鼠 | 鼠标 motion ack | `send mouse motion ack`（`inputs-channel.cpp`） | - | 反压机制 |
| 键鼠 | tablet 逻辑尺寸 | `set tablet logical size %dx%d`（`inputs-channel.cpp`） | - | tablet 模式 |
| 键鼠 | 鼠标模式切换 | `change mouse mode from %u(%s) to %u(%s)`（`reds.cpp`） / `no need change mouse mode, current mouse mode is %u(%s)` | `unsupported mouse mode`（`reds.cpp`） | client/server 模式 |
| 键鼠 | 鼠标设备绑定 | `set mouse to %p`（`inputs-channel.cpp`） / `set tablet to %p` / `set tablet %p to nullptr` | - | qemu input 设备 |
| 键鼠 | 消息处理 | - | `error msg type:%u`（`inputs-channel.cpp`） / `bad message size %u`（`inputs-channel.cpp`） / `bad header`（`inputs-channel.cpp`） | 协议异常 |
| 键鼠 | 键盘接口 | - | `unsupported keyboard interface`（`reds.cpp`） | qemu 注册 |
| 键鼠 | 鼠标接口 | - | `unsupported mouse interface`（`reds.cpp`） | qemu 注册 |
| 键鼠 | tablet 接口 | - | `unsupported tablet interface`（`reds.cpp`） | qemu 注册 |
| 键鼠 | client mouse 禁用 | `client mouse is disabled`（`reds.cpp`） | - | agent 模式 |
| 键鼠 | agent mouse | `set agent_mouse to %d`（`reds.cpp`） | - | agent 接管鼠标 |

异常场景：bad message size 丢弃消息键鼠事件丢失 / bad header 连接异常 / unsupported input interface qemu 未注册对应输入设备接口 / mouse mode 切换失败 / client mouse disabled agent 接管后 client mouse 被禁用 / 键盘 modifiers 定时器创建失败修饰键状态同步异常。

#### 3.3.6 音频采集与传输（playback，从虚拟机 PulseAudio/Windows audio 采集）

虚拟机内音频通过 QEMU audio 后端采集，经 spice-server playback 通道发送到客户端；spice-server 协商压缩能力（CELT/OPUS/PCM），按帧封装 SPICE_MSG_PLAYBACK_DATA。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| playback | 能力协商 | `support playback compress, set SPICE_PLAYBACK_CAP_COMPRESS`（`reds.cpp`） | `unsupport playback compress, del SPICE_PLAYBACK_CAP_COMPRESS`（`reds.cpp`） | 压缩能力 |
| playback | 模式切换 | `playback client %p using mode %s`（`sound.cpp`） | - | celt/opus/pcm |
| playback | 延迟设置 | `latency %u`（`sound.cpp`） | `client doesn't not support SPICE_PLAYBACK_CAP_LATENCY`（`sound.cpp`） | 客户端不支持延迟反馈 |
| playback | 消息处理 | `get msgc type %u, playback channel`（`sound.cpp`） | - | `sound.cpp` |
| playback | 接口注册 | - | `unsupported playback interface`（`reds.cpp`） | qemu audio 后端未注册 |

异常场景：playback 压缩不支持传 PCM 带宽上升 / latency 不支持无法动态调整延迟音频可能卡顿 / playback interface 未注册无音频输出需检查 qemu audio 配置 / 模式切换期间短暂静音。

#### 3.3.7 音频录音回传（record，从客户端发送到虚拟机）

客户端麦克风采集经 record 通道发送到 spice-server，spice-server 解码后通过 QEMU audio 录音后端注入虚拟机音频输入设备。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| record | 能力协商 | `support record compress, set SPICE_RECORD_CAP_COMPRESS`（`reds.cpp`） | `unsupport record compress, del SPICE_RECORD_CAP_COMPRESS`（`reds.cpp`） | 压缩能力 |
| record | 模式切换 | `record client %p using mode %s`（`sound.cpp`） | - | `sound.cpp` |
| record | 消息处理 | `get msgc type %u, record channel`（`sound.cpp`） | - | `sound.cpp` |
| record | 接口注册 | - | `unsupported record interface`（`reds.cpp`） | qemu record 后端未注册 |

异常场景：record 压缩不支持传 PCM 带宽上升 / record interface 未注册麦克风录音不可用 / 模式切换期间短暂丢失。

#### 3.3.8 剪贴板同步（clip 通道，spice-vdagentd/VDAgent 中转）

剪贴板通过 spicevmc 通道（VDI_PORT）在客户端与虚拟机内 VDAgent 之间同步，spice-server 仅做透传与过滤（agent_msg_filter）。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 剪贴板 | agent 连接 | `init vdagent to %p`（`reds.cpp`） | `failed to add client to agent`（`reds.cpp` / `5009`） / `vdagent already attached`（`reds.cpp`） | `reds.cpp` |
| 剪贴板 | agent 移除 | `remove vdagent %p`（`reds.cpp`） | - | |
| 剪贴板 | agent 断开 | `Send msg VD_AGENT_CLIENT_DISCONNECTED.`（`reds.cpp`） / `call main_channel_push_agent_disconnected()`（`reds.cpp`） | `vdagent: 0x%p is_reset: %d`（`reds.cpp`） | `reds.cpp` |
| 剪贴板 | agent 消息过滤 | `from agent filter: discard all %d, wait_msg %u, msg_filter_result %d`（`reds.cpp` / `1847`） / `to agent filter: discard all %d, wait_msg %u, msg_filter_result %d`（`reds.cpp` / `1843`） | - | agent_msg_filter |
| 剪贴板 | copypaste 配置 | （agent_msg_filter_config 设置 copypaste） | - | `reds.cpp` |
| 剪贴板 | 无效端口 | - | `invalid port %d.`（`reds.cpp`） | vdi_chunk_header.port |
| 剪贴板 | vdi 连接丢失 | - | `vdi connection is lost`（`reds.cpp`） | agent 断开 |
| 剪贴板 | agent 未启动 | `client agent has not started`（`reds.cpp`） | - | 客户端无 agent |
| 剪贴板 | 无效消息 | - | `unknow message type '%d'`（`reds.cpp`） / `invalid head size, head size: %u, size: %u` / `invalid message size, msg size: %u, size: %u` | `reds.cpp-1581` |
| 剪贴板 | monitors_config | `monitors_config->num_of_monitors: %d`（`reds.cpp`） | `received invalid MonitorsConfig request from client, disconnecting`（`reds.cpp`） | `reds.cpp` |

异常场景：copypaste 被策略禁用过滤器丢弃剪贴板消息 / vdagent 未连接剪贴板同步不可用 / vdi 连接丢失剪贴板停止 / 消息过滤器主动丢弃通常是 copypaste/file_xfer 关闭 / 无效 monitors_config 客户端断开。

#### 3.3.9 USB 重定向（usbredirparser，将 client USB 透传到虚拟机）

客户端 USB 设备经 usbredir 通道（spicevmc）发送 USB 请求到 spice-server，spice-server 通过 usbredirparser 解析，转发到 QEMU USB 重定向后端，将 USB 设备透传到虚拟机。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| USB 重定向 | 通道建立 | `link channel type=%d, id=%d`（`reds.cpp`） / `vmc type:%s, channel_type:%s(%d), channel_id:%d, on connect success`（`spicevmc.cpp`） | `link channel failed! the channel type=%d id=%d is already be used!` / `failed to add client to spicevmc` | `reds.cpp-2722` |
| USB 重定向 | LZ4 压缩 | `vmc type:%s, channel_type:%d, channel_id:%d, use LZ4 compress usb redirection data`（`spicevmc.cpp`） | `lz4 compress buffer malloc failed, size:%d` / `LZ4_compress_default failed, ret:%d, src_len:%d, buf_len:%d` | `spicevmc.cpp` |
| USB 重定向 | 限流关闭 | `vmc type:%s, channel_type:%d, channel_id:%d, directly close rate limit`（`spicevmc.cpp`） | - | `spicevmc.cpp` |
| USB 重定向 | 解压 | - | `Invalid Compression Type`（`spicevmc.cpp`） / `Decompression Error`（`spicevmc.cpp`） | `spicevmc.cpp-618` |
| USB 重定向 | 通道丢弃 | - | `spicevmc_chardev_send_msg_to_client: usdredir channel drop when pipe size > 2000`（`spicevmc.cpp`） | pipe 超限 |
| USB 重定向 | 空闲通道查找 | - | `Free ID not found creating new VMC channel`（`spicevmc.cpp`） | 无可用通道 id |
| USB 重定向 | USB 通道分配 | `request hctype:%d, find channel id:%d hctype:%d`（`reds.cpp`） | `request hctype:%d, no available channel`（`reds.cpp`） / `alloc infos failed, num_of_usb_channels: %d` | `reds.cpp-1336` |
| USB 重定向 | 数据统计 | `vmc data statistics, up:(origin:%lu, compressed:%lu, compress_ratio:%0.6f%%) ...`（`spicevmc.cpp`） | - | 压缩比统计 |

异常场景：通道已占用需客户端释放旧通道 / LZ4 压缩失败回退不压缩带宽上升 / 解压失败丢弃当前包 USB 请求丢失 / pipe 超限丢弃 USB 数据常见于 USB 摄像头大数据流 / 无可用通道 usbredir 通道数耗尽 / 限流默认开启可配置关闭。

#### 3.3.10 虚拟机电源与快照（与 vdc vmmgrd 协同，由 qemu monitor 命令执行）

虚拟机电源操作（开机/关机/重启/挂起/恢复）与快照（创建/恢复/删除）由 vdc vmmgrd 下发 QMP/HMP 命令到 qemu monitor，spice-server 作为 qemu 的一部分参与会话状态保存/恢复（迁移协议）。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 电源/快照 | 迁移接口 | `SPICE_INTERFACE_MIGRATION`（`reds.cpp`） | `already have migration` / `unsupported migration interface` | qemu 注册迁移接口 |
| 电源/快照 | 迁移数据 | `main-channel: got migrate data`（`reds.cpp`） / `restoring dev from stored migration data`（`reds.cpp`） / `saving mig_data` | `waiting for migration data`（`reds.cpp`） / `agent is no longer connected` / `agent has been detached and reattached before receiving migration data` / `agent was not attached on the source host` | `reds.cpp-1897` |
| 电源/快照 | 迁移定时器 | - | `migration timer create failed`（`reds.cpp`） | `reds.cpp` |
| 电源/快照 | 迁移切换 | - | `spice_server_migrate_switch called without migrate_info set`（`reds.cpp`） / `spice_server_migrate_info was not called, disconnecting clients`（`reds.cpp`） / `consecutive calls without migration. Canceling previous call`（`reds.cpp`） | `reds.cpp-6459` |
| 电源/快照 | 无缝迁移 | `seamless migration enabled=%d`（`reds.cpp`） | - | `reds.cpp` |
| 电源/快照 | qxl 接口 | - | `unsupported qxl interface`（`reds.cpp`） | qxl 后端未注册 |
| 电源/快照 | char device 接口 | - | `unsupported char device interface`（`reds.cpp`） | `reds.cpp` |

异常场景：迁移接口未注册无法做快照/迁移状态保存 / migration timer 创建失败迁移超时检测不可用 / agent 未连接时迁移 agent 状态不保存 / migrate_info 未调用客户端被断开 / 连续迁移调用取消前一次迁移 / VD_INTERFACE_REMOVING 接口移除异常。

#### 3.3.11 显示迁移（migrations 通道，跨 qemu 实例迁移显示会话）

跨 qemu 实例迁移（VM 热迁移或会话迁移）时，spice-server 通过迁移协议保存/恢复 spice 会话状态，客户端通过 migrations 通道切换到目标 qemu 实例。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 显示迁移 | 迁移数据接收 | `main-channel: got migrate data`（`reds.cpp`） | - | `reds.cpp` |
| 显示迁移 | agent 恢复 | `restoring dev from stored migration data`（`reds.cpp`） | `waiting for migration data`（`reds.cpp`） / `agent is no longer connected` / `agent has been detached and reattached before receiving migration data` / `agent was not attached on the source host` | `reds.cpp-1897` |
| 显示迁移 | 目标连接 | `NEW Client %p mcc %p connect-id %d`（`reds.cpp`，mig_target） | `unexpected: vdagent attached to destination during migration`（`reds.cpp`） | `reds.cpp` |
| 显示迁移 | 目标通道链接 | （`reds_link_mig_target_channels` 成功） | `Error: mig target client was not found`（`reds.cpp`） / `client %p channel (%d, %d) (type, id) wasn't found`（`reds.cpp`） | `reds.cpp-2643` |
| 显示迁移 | 无缝迁移 | （`reds_on_migrate_dst_set_seamless` 成功） | - | src_version <= SPICE_MIGRATION_PROTOCOL_VERSION |
| 显示迁移 | 半无缝迁移完成 | （`reds_on_client_semi_seamless_migrate_complete`） | - | `reds.cpp` |
| 显示迁移 | 无缝迁移完成 | （`reds_on_client_seamless_migrate_complete`） | `client no longer exists`（`reds.cpp`） | `reds.cpp-2668` |
| 显示迁移 | 主通道迁移完成 | `main channel migrate complete, success %d`（`main-channel.cpp`） | - | `main-channel.cpp` |
| 显示迁移 | 客户端不存在 | - | `client no longer exists`（`reds.cpp`） | `reds.cpp` |

异常场景：多客户端不支持无缝迁移退化为 semi-seamless / 目标通道未找到会话不完整 / mig target client 未找到迁移失败 / agent 状态不恢复目标无 agent / vdagent 异常目标已有 agent 可能重复。

#### 3.3.12 多显示器（display 通道多 stream，monitor config 同步）

spice-server 支持多显示器，每个 monitor 一条 display/cursor 通道，通过 monitors_config 同步 monitor 数量与布局，客户端按能力启用多屏。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 多显示器 | monitors_config | `monitors_config->num_of_monitors: %d`（`reds.cpp`） | `received invalid MonitorsConfig request from client, disconnecting`（`reds.cpp`） / `invalid message size, msg size: %u, size: %u`（`reds.cpp`） | `reds.cpp` |
| 多显示器 | 客户端双屏能力 | `client support dual, allow dual screen cap`（`reds.cpp`） | `client not support dual, ignore dual screen cap`（`reds.cpp`） / `split enabled but client can not support dual screen, ignore other display or cursor channel`（`reds.cpp`） | `reds.cpp-1612` |
| 多显示器 | agent 双屏 | `Agent support splitd, enable dual screen`（`reds.cpp`） | `Agent not support splitd, disable dual screen`（`reds.cpp`） | `reds.cpp` |
| 多显示器 | 通道数 | `sent %d out of %zd`（`reds.cpp`） | - | 已发送/总通道数 |
| 多显示器 | client_monitors_config | - | `QXLInterface::client_monitors_config failed`（`reds.cpp`） | `reds.cpp` |
| 多显示器 | monitors_config count | `monitors config count:%d max:%d`（`display-channel.cpp`） | - | `display-channel.cpp` |
| 多显示器 | surface 多创建 | `red_init surfaces number:%d`（`display-channel.cpp`） | - | surface 数量 |

异常场景：客户端不支持双屏仅单屏 / agent 不支持 splitd 关闭双屏常见于旧版 VDAgent / monitors_config 无效断开客户端 / client_monitors_config 失败 qxl 后端处理失败分辨率不生效。

#### 3.3.13 分辨率同步（VDAgent 与 qemu monitor 协同，monitor_config 通道）

客户端分辨率变化经 VDAgent 上报 monitors_config 到 spice-server，spice-server 通过 qxl 接口下发到虚拟机内 QXL 驱动，驱动调整分辨率；反向虚拟机分辨率变化经 VDAgent 上报客户端。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 分辨率 | 接收 monitors_config | `monitors_config->num_of_monitors: %d`（`reds.cpp`） | `received invalid MonitorsConfig request from client, disconnecting`（`reds.cpp`） / `invalid head size, head size: %u, size: %u`（`reds.cpp`） / `invalid message size, msg size: %u, size: %u`（`reds.cpp`） | `reds.cpp-1541` |
| 分辨率 | 数据不完整 | - | `not enough data yet. %" G_GSSIZE_FORMAT`（`reds.cpp` / `1520`） | 等待更多数据 |
| 分辨率 | client_monitors_config | - | `QXLInterface::client_monitors_config failed`（`reds.cpp`） | qxl 后端失败 |
| 分辨率 | 高分辨率能力 | `display channel %u client support access high resolution opt, server set access high resolution opt`（`reds.cpp`） | `display channel %u client donot support access high resolution opt, server del access high resolution opt`（`reds.cpp`） | `reds.cpp` |
| 分辨率 | 2K 能力 | `display channel %u client support access 2k opt, server set access 2k opt`（`reds.cpp`） | `display channel %u client donot support access 2k opt, server del access 2k opt`（`reds.cpp`） | `reds.cpp` |
| 分辨率 | tablet 逻辑尺寸 | `set tablet logical size %dx%d`（`inputs-channel.cpp`） | - | tablet 模式 |
| 分辨率 | monitors config count | `monitors config count:%d max:%d`（`display-channel.cpp`） | - | `display-channel.cpp` |

异常场景：数据不完整等待后续数据分辨率暂不更新 / head size 异常拒绝断开客户端 / client_monitors_config 失败 qxl 驱动不接受新分辨率 / 客户端不支持高分辨率限制分辨率上限 / 客户端不支持 2K 限制分辨率到 1080p。

#### 3.3.14 智能卡重定向（smartcard 通道）

智能卡设备经 smartcard 通道透传到虚拟机，spice-server 通过 spicevmc（char device）转发 APDU 到 QEMU smartcard 后端，再注入虚拟机 PCSC 服务。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 智能卡 | reader add | （`reader added %d partial read size %u`，`smartcard.cpp`） | `failed to allocate write buffer`（`smartcard.cpp` / `294`） | `smartcard.cpp` |
| 智能卡 | reader 未发送 | `reader add was never sent to the device`（`smartcard.cpp`） | - | `smartcard.cpp` |
| 智能卡 | null char dev | `null char dev`（`smartcard.cpp`） | - | `smartcard.cpp` |
| 智能卡 | 失败 | - | `failed`（`smartcard.cpp`） | `smartcard.cpp` |
| 智能卡 | bad pipe item | - | `bad pipe item %d`（`smartcard.cpp`） | `smartcard.cpp` |
| 智能卡 | 迁移数据 | `read_size  %u`（`smartcard.cpp`） | - | mig_data |

异常场景：write buffer 分配失败当前请求丢弃 / char dev 为空 smartcard 后端未注册无法透传 / reader 未发送读卡器枚举失败 / bad pipe item 协议异常断开通道。

#### 3.3.15 3D SGAX 协议转发（qemu spice-server 转发 8888 端口到虚拟机 SGAX 服务）

3D 虚拟机场景下，spice-server 通过 host-renderer 进程监听 8888 端口，转发虚拟机内 Gpcapture 编码的 3D 视频流到客户端；spice-server 的 display 通道在 sgax 模式下走 sgax_stream 通道发送视频数据。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 3D SGAX | sgax 能力协商 | `display channel %u client support sgax woc`（`reds.cpp`） | `display channel %u client not support sgax woc`（`reds.cpp`） | `reds.cpp` |
| 3D SGAX | sgax 模式判定 | （`dcc_is_sgax_mode` 返回 sgax_stream.created） | - | `dcc.cpp-2108` |
| 3D SGAX | 视频流创建 | `red marshall video create (%ux%u)`（`dcc-send.cpp`） | - | trace_sgax |
| 3D SGAX | 视频流数据 | `red marshall video data size(%u), pipe size(%u)`（`dcc-send.cpp`） | - | trace_sgax，pipe 反压 |
| 3D SGAX | 视频流销毁 | `red marshall video destory`（`dcc-send.cpp`） | - | trace_sgax |
| 3D SGAX | QXL 视频流数据 | `qxl video stream %u data, size:%u.`（`red-parse-qxl.cpp`） | - | trace_sgax |
| 3D SGAX | sgax stream 销毁 | （`red_destroy_sgax_stream`） | - | `display-channel.cpp` / `2945` |
| 3D SGAX | host-renderer 日志 | （`sfvt_renderer_*.log`） | - | 8888 端口转发 |
| 3D SGAX | sgax pipe 反压 | （`sgax_pipe_size` 递减） | - | `dcc-send.cpp-3200` |

异常场景：客户端不支持 sgax woc 关闭 woc 优化 3D 带宽上升 / sgax_stream 未创建退回 2D 编码路径 / sgax_pipe_size 反压 pipe size 超限时不再发送 video data / 3D 虚拟机不支持热迁移迁移会断开 3D 流 / android 瘦终端仅支持有损编码 / host-renderer 8888 不可达退回普通显示通道。

#### 3.3.16 会话断线重连（spice migrations 机制）

网络断开时 spice-server 通过迁移机制实现会话断线重连：客户端重连时携带原 connection_id，spice-server 走 mig_target 路径恢复会话；SDT 传输层支持断线自动修复。

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 断线重连 | 连接 id 复用 | `NEW Client %p mcc %p connect-id %d`（`reds.cpp`，mig_target） | - | connection_id != 0 |
| 断线重连 | 主通道链接 | （`reds_handle_main_link` mig_target=TRUE） | `unexpected: vdagent attached to destination during migration`（`reds.cpp`） | `reds.cpp` |
| 断线重连 | 目标通道恢复 | （`reds_link_mig_target_channels` 成功） | `Error: mig target client was not found`（`reds.cpp`） / `client %p channel (%d, %d) (type, id) wasn't found`（`reds.cpp`） | `reds.cpp-2643` |
| 断线重连 | 无缝完成 | （`reds_on_client_seamless_migrate_complete`） | `client no longer exists`（`reds.cpp`） | `reds.cpp` |
| 断线重连 | 半无缝完成 | （`reds_on_client_semi_seamless_migrate_complete`） | - | `reds.cpp` |
| 断线重连 | 主通道完成 | `main channel migrate complete, success %d`（`main-channel.cpp`） | - | `main-channel.cpp` |
| 断线重连 | SDT 重连 | `srt init success accept %d`（`reds.cpp`） | `srt init client connection accept failed`（`reds.cpp`） | SDT 层 |
| 断线重连 | 客户端断开 | （`reds_disconnect`） | `disconnecting`（`reds.cpp`） | `reds.cpp` |
| 断线重连 | 退出 | `Exiting server because of client disconnect.`（`reds.cpp`） | - | 单客户端模式 |

异常场景：connection_id 不匹配拒绝重连 / mig target client 未找到重连失败需完整重连 / 通道在目标不存在该通道会话不恢复 / seamless 不支持多客户端退化为 semi-seamless 部分数据丢失 / SDT 重连超时退回 TCP / 单客户端退出单客户端模式下客户端断开导致 spice-server 退出。

#### 3.3.17 问题→日志快速定位表

> 按"问题现象/排障入口"维度反向索引到具体业务链路（§3.3.1-§3.3.16）的关键日志关键字，便于 LLM 在故障排除时按问题类别定位日志。

| 问题现象 / 排障入口 | 优先查看链路 | 关键日志关键字 | 主要日志文件 |
|------|------|------|------|
| qemu 启动失败 / spice-server 初始化失败 | §3.3.1 | `Failed to initialize SASL auth` / `Could not allocate new SSL context` / `Could not load certificates from %s` / `binding socket to %s:%d failed` / `listen fail, errno %d` / `init listen_srt_socket failed` | sfvt_qemu_<vmid>.log |
| 3128/8005 端口不通 / 监听失败 | §3.3.1 | `init nonsecure listen_socket ok, port:%d` / `init secure_listen_socket ok, secure_port:%d` / `binding socket to %s:%d failed` / `watch_add listen_socket fail` / `watch_add secure_listen_socket fail` | sfvt_qemu_<vmid>.log |
| SDT/UDP 不可用 / 抗弱网下降 | §3.3.1 | `srt getaddrinfo` / `srt listen: %s` / `init listen_srt_socket failed` / `srt init success accept %d` | sfvt_qemu_<vmid>.log |
| 客户端无法连接 / 握手失败 | §3.3.2 | `accept failed, %s` / `Received wrong header: channel_type != SPICE_CHANNEL_MAIN` / `failed to decrypt RSA encrypted password` / `Invalid password` / `Ticket has expired` | sfvt_qemu_<vmid>.log |
| ticket 密码为空 / 过期 / 拒绝接入 | §3.3.2 | `Ticketing is enabled, but no password is set` / `Ticket has expired` / `Invalid password` / `reds_send_link_result(SPICE_LINK_ERR_PERMISSION_DENIED)` | sfvt_qemu_<vmid>.log |
| 连接 id 冲突 / 通道重复链接 | §3.3.2 | `link channel failed! the channel type=%d id=%d is already be used!` / `reds_send_link_result(SPICE_LINK_ERR_BAD_CONNECTION_ID)` | sfvt_qemu_<vmid>.log |
| 客户端能力不足 / 仅单屏 | §3.3.2 / §3.3.12 | `split enabled but client can not support dual screen` / `client not support dual` / `Agent not support splitd, disable dual screen` | sfvt_qemu_<vmid>.log |
| 通道未找到 / 通道类型未注册 | §3.3.2 / §3.3.3 | `client %p channel (%d, %d) (type, id) wasn't found` / `reds_send_link_result(SPICE_LINK_ERR_CHANNEL_NOT_AVAILABLE)` | sfvt_qemu_<vmid>.log |
| mix264 编码器初始化失败 / 降级 MJPEG | §3.3.3 / §3.3.4 | `mix264_buf_pool_new failed` / `me-%u: mix264_init failed` / `me-%u: me_stats_init failed` / `creating encoder with id == %d` 后 `timeout` | sfvt_qemu_<vmid>.log |
| mix264 能力不匹配 / 关闭 slice/report/sgax woc | §3.3.3 | `display channel %u client not support mix264 slice mode` / `display channel %u client not support mix264 report` / `display channel %u client not support sgax woc` | sfvt_qemu_<vmid>.log |
| 2K/高分辨率不支持 / 降级 | §3.3.3 / §3.3.13 | `display channel %u client donot support access 2k opt` / `display channel %u client donot support access high resolution opt` | sfvt_qemu_<vmid>.log |
| 显示编码/画质异常 | §3.3.4 | `me-%u: mix264_init failed` / `alloc stream fail` / `stream info %d: vis region empty` / `something wrong when get jpeg compress param, use default values` / `unexpected DRAW_DONE received` | sfvt_qemu_<vmid>.log |
| 视频流创建/停止异常 | §3.3.4 | `create stream %p, stream index %d, ...` / `stop stream %p, ...` / `stream %d: upgrade by ...` | sfvt_qemu_<vmid>.log |
| stream_report 异常 / FQPC 无法调整 | §3.3.4 | `stream_report: invalid stream id %u` / `stream_report: no encoder for stream id %u` / `stream_report: the client does not support stream %u` / `stream_report: unique id mismatch` | sfvt_qemu_<vmid>.log |
| FQPC 关闭 / 固定 QP | §3.3.4 | `dcconf enable_fqpc 0` / `force fqpc_level %d` | sfvt_qemu_<vmid>.log |
| 键鼠事件丢失 / 注入失败 | §3.3.5 | `error msg type:%u` / `bad message size %u` / `bad header` / `unsupported keyboard interface` / `unsupported mouse interface` / `unsupported tablet interface` | sfvt_qemu_<vmid>.log |
| 鼠标模式切换失败 | §3.3.5 | `unsupported mouse mode` / `change mouse mode from %u(%s) to %u(%s)` / `client mouse is disabled` | sfvt_qemu_<vmid>.log |
| agent 接管鼠标 / client mouse 被禁用 | §3.3.5 | `set agent_mouse to %d` / `client mouse is disabled` | sfvt_qemu_<vmid>.log |
| 音频播放异常 / playback 不可用 | §3.3.6 | `unsupport playback compress` / `client doesn't not support SPICE_PLAYBACK_CAP_LATENCY` / `unsupported playback interface` | sfvt_qemu_<vmid>.log |
| 音频录音异常 / record 不可用 | §3.3.7 | `unsupport record compress` / `unsupported record interface` | sfvt_qemu_<vmid>.log |
| 剪贴板不同步 / copypaste 被禁用 | §3.3.8 | `from agent filter: discard all` / `to agent filter: discard all` / `client agent has not started` / `vdi connection is lost` | sfvt_qemu_<vmid>.log |
| vdagent 连接/断开异常 | §3.3.8 | `init vdagent to %p` / `remove vdagent %p` / `Send msg VD_AGENT_CLIENT_DISCONNECTED` / `vdagent already attached` / `failed to add client to agent` | sfvt_qemu_<vmid>.log |
| monitors_config 无效 / 客户端断开 | §3.3.8 / §3.3.12 / §3.3.13 | `received invalid MonitorsConfig request from client, disconnecting` / `invalid head size` / `invalid message size` | sfvt_qemu_<vmid>.log |
| USB 重定向失败 / 通道已占用 | §3.3.9 | `link channel failed! the channel type=%d id=%d is already be used!` / `failed to add client to spicevmc` | sfvt_qemu_<vmid>.log |
| USB LZ4 压缩失败 / 带宽上升 | §3.3.9 | `lz4 compress buffer malloc failed` / `LZ4_compress_default failed` / `vmc type:%s, ... use LZ4 compress usb redirection data` | sfvt_qemu_<vmid>.log |
| USB 解压失败 / 数据丢失 | §3.3.9 | `Invalid Compression Type` / `Decompression Error` | sfvt_qemu_<vmid>.log |
| USB pipe 超限 / 数据丢弃 | §3.3.9 | `spicevmc_chardev_send_msg_to_client: usdredir channel drop when pipe size > 2000` | sfvt_qemu_<vmid>.log |
| USB 通道数耗尽 | §3.3.9 | `request hctype:%d, no available channel` / `Free ID not found creating new VMC channel` / `alloc infos failed, num_of_usb_channels: %d` | sfvt_qemu_<vmid>.log |
| 虚拟机电源/快照失败 / 迁移接口未注册 | §3.3.10 | `unsupported migration interface` / `unsupported qxl interface` / `unsupported char device interface` / `migration timer create failed` | sfvt_qemu_<vmid>.log |
| 迁移状态保存/恢复失败 | §3.3.10 / §3.3.11 | `agent is no longer connected` / `agent has been detached and reattached before receiving migration data` / `agent was not attached on the source host` / `waiting for migration data` | sfvt_qemu_<vmid>.log |
| 迁移切换异常 / 客户端被断开 | §3.3.10 | `spice_server_migrate_switch called without migrate_info set` / `spice_server_migrate_info was not called, disconnecting clients` / `consecutive calls without migration. Canceling previous call` | sfvt_qemu_<vmid>.log |
| 显示迁移失败 / 目标未找到 | §3.3.11 | `Error: mig target client was not found` / `client %p channel (%d, %d) (type, id) wasn't found` / `client no longer exists` / `unexpected: vdagent attached to destination during migration` | sfvt_qemu_<vmid>.log |
| 多显示器异常 / 双屏不生效 | §3.3.12 | `client not support dual` / `Agent not support splitd, disable dual screen` / `split enabled but client can not support dual screen` / `QXLInterface::client_monitors_config failed` | sfvt_qemu_<vmid>.log |
| 分辨率同步失败 / 不生效 | §3.3.13 | `QXLInterface::client_monitors_config failed` / `invalid head size` / `invalid message size` / `not enough data yet` | sfvt_qemu_<vmid>.log |
| 分辨率上限受限 / 2K/高分辨率不支持 | §3.3.13 | `client donot support access 2k opt` / `client donot support access high resolution opt` | sfvt_qemu_<vmid>.log |
| 智能卡重定向失败 | §3.3.14 | `failed to allocate write buffer` / `null char dev` / `reader add was never sent to the device` / `bad pipe item %d` | sfvt_qemu_<vmid>.log |
| 3D SGAX 视频流异常 / woc 优化关闭 | §3.3.15 | `display channel %u client not support sgax woc` / `red marshall video create (%ux%u)` / `red marshall video data size(%u), pipe size(%u)` / `red marshall video destory` | sfvt_qemu_<vmid>.log + sfvt_renderer_<vmid>.log |
| 3D host-renderer 8888 不可达 / 退回 2D | §3.3.15 | （`dcc_is_sgax_mode` 返回 false） / host-renderer 8888 端口未监听 | sfvt_renderer_<vmid>.log |
| 3D 虚拟机不支持热迁移 / 迁移断开 3D 流 | §3.3.15 | （sgax_stream 不可迁移） | sfvt_qemu_<vmid>.log |
| 会话断线重连失败 / connection_id 不匹配 | §3.3.16 | `reds_send_link_result(SPICE_LINK_ERR_BAD_CONNECTION_ID)` / `Error: mig target client was not found` / `client %p channel (%d, %d) (type, id) wasn't found` | sfvt_qemu_<vmid>.log |
| SDT 重连超时 / 退回 TCP | §3.3.16 | `srt init client connection accept failed` / `srt init success accept %d` | sfvt_qemu_<vmid>.log |
| 单客户端模式退出 / 客户端断开导致 spice-server 退出 | §3.3.16 | `Exiting server because of client disconnect.` / `disconnecting` | sfvt_qemu_<vmid>.log |
| 高拍仪/摄像头异常 | §3.3 通用 | （`vdi_camera_*.log`） | vdi_camera_<vmid>.log |
| 宿主机内核/资源异常 | §3.3 通用 | （`kernel.log`） | kernel.log |

## 4. 错误日志白名单

| 错误关键字/错误码 | 出现日志 | 原因说明 | 是否可忽略 |
|---|---|---|---|
| `spice_warning timeout`（`wait_outgoing_item` / dcc `add_buf`） | qemu 标准错误（stderr，`red-channel-client.cpp` / `dcc.cpp`） | 通道发送阻塞超时，虚拟机内显示/端口写入变慢 | 视场景 |
| `client mouse is disabled`（debug 级） | qemu stderr（`reds.cpp`） | 客户端鼠标模式被禁用，走服务端鼠标（正常配置） | 是 |
| `link channel failed! the channel type=%d id=%d is already be used!` | qemu stderr（`reds.cpp`） | 通道号重复占用，后到者不复用 | 视场景 |
| `spice_warning invalid agent message: incomplete header, len %u` | qemu stderr（`agent-msg-filter.c`） | agent 报文未收全，该包被丢弃后续重拼 | 视场景 |
| `spice_warning invalid port %d.` | qemu stderr（`reds.cpp`） | 未识别的 VDI 端口号，报文被拒 | 视场景 |
| `unsupported record interface` | qemu stderr（`reds.cpp`） | 服务端未启用录制接口，无录制场景正常 | 是 |
| `failed to add client to spicevmc` | qemu stderr（`spicevmc.cpp`） | 端口/字符设备通道加客户端失败 | 视场景 |

## 5. 分析工具（可选）

qemu 暂无独立分析工具，按本知识库 §3 关键日志 + §4 白名单人工分析即可。
