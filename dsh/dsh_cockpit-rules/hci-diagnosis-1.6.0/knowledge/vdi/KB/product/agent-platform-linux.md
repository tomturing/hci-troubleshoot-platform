# linux Agent架构知识库


## 模块列表

| 模块名称 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|--------|----------|
| libxspice | arm架构信创虚拟机实现ivshmem共享内存跟qemu通信，把图像传递给qemu | `<rcserver代码路径>/libxspice` | system.log |
| lightdm-gtk-greeter | LightDM 显示管理器的 GTK3 图形登录界面实现，支持单点登录 | `<rcserver代码路径>/lightdm-gtk-greeter-2.0.2` | system.log |
| spice-vdagent| Linux VDAgent核心模块，实现客户端数据的收发、单点登录、分辨率设置、鼠标事件转发、剪贴板同步等 | `<rcserver代码路径>/spice-vdagent-0.17.0` | system.log |
| spice-protocol | SPICE基础协议模块，定义SPICE协议的数据结构和常量 | `<rcserver代码路径>/spice-protocol-0.12.12` | system.log |
| xf86-video-qxl | Linux虚拟机qxl驱动(0.1.5版本)，X11显示服务器的QXL虚拟显卡驱动程序，用于KVM/QEMU虚拟机配合SPICE远程显示协议 | `<rcserver代码路径>/xf86-video-qxl-0.1.5` | Xorg.* |
| xf86-video-xspice | 信创虚拟机的qxl驱动，实现信创架构下的显示和图形渲染 | `<rcserver代码路径>/xf86-video-xspice` | Xorg.* |
| notify-vmp-agent-status | Agent安装状态通知工具，向VMP/HCI通知agent的安装情况（安装成功/卸载） | `<rcserver代码路径>/notify-vmp-agent-status` | system.log |
| xfce4/xfwm4-4.12.0 | XFCE窗口管理器，用于虚拟机桌面环境 | `<rcserver代码路径>/xfce4/xfwm4-4.12.0` | system.log |

---

## 功能列表

### spice-vdagent-0.17.0 模块功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 鼠标输入转发 | spice-vdagent | 接收客户端的鼠标消息，并通过uinput设备转发到Linux虚拟机系统 | vdagentd-uinput |
| 键盘输入转发 | spice-vdagent | 接收客户端的键盘消息，并通过uinput设备转发到Linux虚拟机系统 | vdagentd-uinput |
| 分辨率同步 | spice-vdagent | 接收到客户端的分辨率和分辨率列表后，设置到系统显示器，支持多显示器配置 | vdagent-x11, vdagent-x11-randr |
| 剪贴板同步 | spice-vdagent | 实现客户端与虚拟机之间的剪贴板内容双向同步，支持文本、文件等格式 | ClipdrCommon, librvlclip, libdvcmanager |
| 文件传输 | spice-vdagent | 支持客户端与虚拟机之间的文件双向传输，显示传输进度 | vdagent-file-xfers |
| 单点登录(SSO) | spice-vdagent | 实现虚拟机单点登录，自动解锁用户会话，支持域用户和本地用户 | sso.c, libssoencry, libpampwd |
| 嵌套登录 | spice-vdagent | 支持信创虚拟机嵌套登录，内层客户端可通过单点登录访问外层虚拟机 | vdagentd, vdagentd-vdictrl |
| Agent升级 | spice-vdagent | 支持远程推送Agent升级包并执行升级，显示升级进度 | vdagentd-vdictrl, update_tray |
| 用户策略下发 | spice-vdagent | 接收VDC下发的用户策略（UPM策略、IOM策略等）并应用到虚拟机 | vdagentd-vdictrl |
| 域加入 | spice-vdagent | 支持虚拟机加入AD域，执行域加入命令并上报结果 | vdagentd-vdictrl |
| 用户文件夹重定向 | spice-vdagent | 支持UPM用户文件夹重定向策略，将用户文件夹重定向到指定路径 | vdagent-x11 |
| 个人盘上报 | spice-vdagent | 池模式虚拟机上报个人盘使用情况 | vdagentd-vdictrl |
| 客户端心跳 | spice-vdagent | 定时向VDC发送心跳包，保持连接状态 | vdagentd-vdictrl |
| 会话状态管理 | spice-vdagent | 监控用户登录/登出会话状态，上报给VDC | vdagentd, console-kit, systemd-login |
| 音频重定向 | spice-vdagent | 支持虚拟机音频输出重定向到客户端 | vdagent-audio |
| 智能卡重定向 | spice-vdagent | 支持客户端智能卡设备重定向到虚拟机 | xf86-video-qxl中的smartcard模块 |
| DVC通道管理 | spice-vdagent | 管理动态虚拟通道(DVC)的创建、数据传输和销毁 | libdvcmanager |
| 桌面策略处理 | spice-vdagent | 接收并处理桌面策略配置，包括剪贴板策略等 | vdagentd-vdictrl |
| 内层客户端启动 | spice-vdagent | 嵌套登录场景下启动内层vdi_local_client客户端 | vdagent-x11 |
| 蒙层显示 | spice-vdagent | UPM策略应用时显示蒙层进度提示 | mask_background |
| 进度条显示 | spice-vdagent | 文件传输、Agent升级等操作时显示Qt进度条界面 | vdprogressbar |

### libxspice 模块功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| ivshmem通信 | libxspice | 实现arm架构信创虚拟机的ivshmem共享内存通信，用于X11与QEMU之间的数据传递 | ivshmem |
| 图像数据传递 | libxspice | 将虚拟机桌面图像数据通过ivshmem传递给QEMU | xspice-ivsh |
| 数据包读写 | libxspice | 提供xspice数据包的读写、消费、peek等操作 | xspice |
| 进程同步 | libxspice | 实现多进程共享内存的互斥锁和同步机制 | xspice-ivsh |
| 日志记录 | libxspice | 提供统一的日志记录接口，支持不同日志级别 | xspice |

### lightdm-gtk-greeter-2.0.2 模块功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 图形登录界面 | lightdm-gtk-greeter | 提供GTK3图形化登录界面，显示用户列表和密码输入框 | greeterbackground |
| 单点登录监听 | lightdm-gtk-greeter | 监听单点登录消息，自动填充用户凭证并登录 | sso_listen |
| 用户选择 | lightdm-gtk-greeter | 支持用户选择和会话选择功能 | lightdm-gtk-greeter |
| 背景显示 | lightdm-gtk-greeter | 显示登录界面背景图片 | greeterbackground |
| 配置管理 | lightdm-gtk-greeter | 加载和管理登录界面配置（主题、字体、语言等） | greeterconfiguration |
| 电源菜单 | lightdm-gtk-greeter | 提供关机、重启等电源操作菜单 | greetermenubar |

### xf86-video-qxl 模块功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| QXL显示驱动 | xf86-video-qxl | X11显示服务器的QXL虚拟显卡驱动，支持KVM/QEMU虚拟机 | qxl_driver |
| 2D加速 | xf86-video-qxl | 支持QXL 2D图形加速操作 | qxl_uxa |
| 显示模式管理 | xf86-video-qxl | 支持动态分辨率切换和多显示器配置 | qxl_surface |
| 光标管理 | xf86-video-qxl | 支持硬件光标显示和更新 | qxl_cursor |
| SPICE服务集成 | xf86-video-qxl | 集成SPICE服务，支持远程显示协议 | spiceqxl_spice_server |
| VDAgent通信 | xf86-video-qxl | 与vdagent通信，处理客户端请求 | spiceqxl_vdagent |
| 音频重定向 | xf86-video-qxl | 支持虚拟机音频输出重定向 | spiceqxl_audio |
| 智能卡重定向 | xf86-video-qxl | 支持智能卡设备重定向 | spiceqxl_smartcard |
| 输入设备管理 | xf86-video-qxl | 管理键盘鼠标等输入设备 | spiceqxl_inputs |

### xf86-video-xspice 模块功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 信创显示驱动 | xf86-video-xspice | 信创架构虚拟机的显示驱动实现 | xf86-video-xspice |
| SPICE服务器 | xf86-video-xspice | 内嵌SPICE服务器，支持远程连接 | spice/spice-server |
| H.264编码 | xf86-video-xspice | 支持H.264视频编码，优化远程显示性能 | mix264-server |
| 日志系统 | xf86-video-xspice | 统一的日志记录系统 | libvdilog |

### spice-protocol-0.12.12 模块功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 协议定义 | spice-protocol | 定义SPICE协议的数据结构、常量和消息类型 | - |
| 头文件导出 | spice-protocol | 导出SPICE协议头文件供其他模块使用 | - |

### notify-vmp-agent-status 模块功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| Agent安装通知 | notify-vmp-agent-status | 通过CPUID指令向VMP通知Agent安装成功状态 | - |
| Agent卸载通知 | notify-vmp-agent-status | 通过CPUID指令向VMP通知Agent已卸载状态 | - |

### xfce4/xfwm4-4.12.0 模块功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 窗口管理 | xfwm4 | XFCE桌面环境的窗口管理器，管理窗口布局、移动、缩放等 | - |
| 窗口装饰 | xfwm4 | 提供窗口标题栏和边框装饰 | - |
| 窗口合成 | xfwm4 | 支持窗口合成效果（透明、阴影等） | - |

## 核心数据流

### 1. VDI会话建立流程

```
用户登录 → VDC认证 → 下发会话信息 → VDAgent启动 →
    建立SPICE通道 → RVLAgent连接 → 显示远程桌面
```

### 2. 输入事件流程

```
客户端键鼠事件 → SPICE协议封装 → 网络传输 →
    VDAgent接收 → uinput设备注入 → 虚拟机内核处理
```

### 3. 显示数据流程

```
虚拟机X11渲染 → QXL驱动捕获 → SPICE编码 →
    网络传输 → 客户端解码 → 本地显示
```

### 4. 剪贴板同步流程

```
本地复制 → librvlclip处理 → SPICE通道传输 →
    远程粘贴 → 格式转换 → 数据写入
```

## 模块依赖关系图

```
┌─────────────────────────────────────────────────────────────────┐
│                      VDAgent (主守护进程)                         │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────────────┐  │
│  │ 会话管理  │  │ 心跳维护  │  │ 策略下发  │  │   Agent升级      │  │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └──────────────────┘  │
└───────┼─────────────┼─────────────┼──────────────────────────────┘
        │             │             │
        ▼             ▼             ▼
┌───────────────────────────────────────────────────────────────────┐
│                         SPICE Protocol Layer                        │
│  ┌───────────────┐  ┌─────────────────┐  ┌─────────────────────┐  │
│  │ libdvcmanager │  │ librvlclip       │  │    spice-protocol    │  │
│  └───────┬───────┘  └────────┬────────┘  └──────────┬──────────┘  │
└──────────┼───────────────────┼─────────────────────┼──────────────┘
           │                   │                     │
           ▼                   ▼                     ▼
┌────────────────┐  ┌────────────────────────────────────────────────┐
│   RVLAgent      │  │              QXL/XSpice Driver                  │
│  ┌──────────┐  │  │  ┌──────────┐  ┌──────────┐  ┌───────────────┐  │
│  │显示处理   │  │  │  │ 渲染引擎  │  │ 编码器    │  │   libxspice   │  │
│  │音频处理   │  │  │  └──────────┘  └──────────┘  └───────────────┘  │
│  │输入处理   │  │  │  ┌──────────┐  ┌──────────┐  ┌───────────────┐  │
│  │剪切板     │  │  │  │ mix264    │  │ GLZ压缩   │  │   MJPEG编码   │  │
│  └──────────┘  │  │  └──────────┘  └──────────┘  └───────────────┘  │
└────────────────┘  └────────────────────────────────────────────────┘
        │                                  │
        ▼                                  ▼
┌────────────────┐              ┌─────────────────────────────────────┐
│   X11 Server   │              │         Linux Kernel                 │
│  ┌──────────┐  │              │  ┌──────────┐  ┌────────────────┐  │
│  │RANDR扩展 │  │              │  │ uinput   │  │  QXL内核模块    │  │
│  │音频服务   │  │              │  └──────────┘  └────────────────┘  │
│  └──────────┘  │              └─────────────────────────────────────┘
└────────────────┘
```


## 日志结构

### 日志格式说明

VDAgent.log日志格式为:"[日志时间] [TAG] [日志级别] [pid:tid][文件名称:行号] [函数名] 日志内容"
例如：
"[2025 12 09 22:12:42] [VDAgent] [INFO] [933:983][src/vdagentd-vdictrl.c:4762] [vdictrl_run] vdictrl client setup ok"

其中"2025 12 09 22:12:42"是日志时间，VDAgent是TAG，INFO是日志级别，933是pid，983是线程id，"src/vdagentd-vdictrl.c"是文件名，4762是行号，vdictrl_run是函数名称，日志内容是"vdictrl client setup ok"

VDAgent_DVC.log 日志格式为:"[日志时间] [日志级别] [pid:tid][文件名称:行号:函数名] 日志内容"
例如："2025-11-25 14:59:24 INFO  [897:1137] [../ClipdrCommon/VDThread.cpp:111:ThreadProc] thread exit"
其中"2025-11-25 14:59:24"是日志时间，INFO是日志级别，897是pid，1137是线程id，"../ClipdrCommon/VDThread.cpp"是文件名，111是行号，ThreadProc是函数名，"thread exit"是日志内容

### 关键日志文件
| VDAgent日志 | RVLAgent日志 | 与vdc通信日志 | qxl日志 | 剪贴板日志 | vdsso日志 | 内核日志 | 系统日志 | 更新日志 |
|---------|---------|---------|---------|-------------|---------|-------------|-------------|-------------|
| linux虚拟机 | VDAgent.log* | system.log、rvlagent.log | VDAgent_DVC.log | Xorg.* | system.log | system.log | system.log | system.log | system.log |

### 日志目录结构

```
.
└── usr
    └── local
        └── sangfor
            └── vdi
                └── log
                    ├── iom.log  #iom日志
                    ├── system.log # 系统日志，VDI5.9.6之前版本，RVLAgent进程的日志打印在system.log
                    ├── VDAgent_DVC.log # VDAgent与VDC通信的日志
                    ├── VDAgent.log # VDAgent进程的日志
                    └── VDAgent.log.old # VDAgent.log备份文件

```

## 核心功能详解

### 1. 远程桌面显示
- **模块**: qxl_drv.so/xspice_drv.so + RVLAgent + libxspice
- **功能**: 捕获虚拟机桌面图像流，编码并传输到客户端
- **支持编码**: MJPEG、GLZ、H.264 (mix264)
- **特性**: 分辨率自适应、多显示器支持、全屏模式

### 2. 单点登录
- **模块**: VDAgent + libpampwd + sso
- **功能**: 支持域账号单点登录、凭证传递
- **流程**: VDC下发凭证 → VDAgent接收 → PAM模块验证 → 自动登录
- **支持**: Windows域、AD域、嵌套登录

### 3. 分辨率同步
- **模块**: RVLAgent + X11 RANDR扩展
- **功能**: 客户端分辨率变化时自动同步到虚拟机
- **协议**: SPICE显示通道协议
- **触发**: 客户端窗口大小变化、全屏切换

### 4. 剪贴板共享
- **模块**: librvlclip + RVLAgent
- **功能**: 本地与远程桌面之间的双向剪切板同步
- **支持格式**: 文本、图片、文件路径
- **协议**: SPICE剪切板通道协议

### 5. 音频重定向
- **模块**: RVLAgent + ALSA
- **功能**: 远程桌面音频播放和录制
- **流程**: 虚拟机音频数据 → SPICE编码 → 网络传输 → 本地ALSA播放
- **支持**: PCM音频、音量控制

### 6. Agent升级
- **模块**: VDAgent + update_tray
- **功能**: 在线升级Agent程序
- **流程**: VDC通知 → 下载升级包 → 用户确认 → 安装重启
- **状态**: 下载中、准备升级、升级失败、重启提示

## 技术栈

- **编程语言**: C, C++
- **图形系统**: X11, Xorg
- **显示协议**: SPICE Protocol
- **编码技术**: MJPEG, GLZ, H.264/mix264
- **音频系统**: ALSA
- **进程通信**: Unix Domain Socket, TCP Socket
- **内核驱动**: QXL内核模块, uinput设备
- **构建系统**: Make, GN (Generate Ninja)
- **依赖库**:
  - glib-2.0
  - dbus-1
  - systemd-login
  - libcurl
  - pciaccess
  - spice-protocol
  - cJSON
  - rapidjson
  - mxml-3.2