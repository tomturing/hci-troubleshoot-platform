# sdxc客户端知识库

## 项目简介

SDXC是深信服桌面虚拟化（VDI）产品的跨平台客户端，支持 Windows、Linux、macOS 三大平台。项目采用 C++ 和 Qt/QML 构建，采用双构建系统：CMake（服务层）和 QMake（Qt GUI 客户端）。客户端通过 SPICE 协议实现远程桌面连接，采用插件化架构和进程间通信（IPC）机制实现模块解耦。

## 模块列表

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|----------|--------|--------|
| sdxc-service | sdxc_service.dll / libsdxc_service.so | VDI5.9.8及以上版本支持，核心服务守护进程，插件化架构，管理VDC连接、用户认证、资源会话、USB设备、共享打印等 | `<sdxc代码>/sdxc-service` | sdxc_client.log |
| sdxc-agent | sdxc_agent.exe / sdxc_agent | VDI5.9.8及以上版本支持，终端本地守护进程，提供HTTP服务供第三方应用拉起客户端，管理USB Key认证，与service通过COM+nng通信 | `<sdxc代码>/sdxc-agent` | sdxc_agent.log |
| sdxc-client-qt | sdxc_client.exe / sdxc_client | VDI5.9.8及以上版本支持，Qt/QML主客户端UI，包含用户登录、资源列表、连接管理、主题切换等界面 | `<sdxc代码>/sdxc-client-qt` | sdxc_client.log |
| sdxc-ipc | sdxc_ipc.dll / libsdxc_ipc.so | VDI5.9.8及以上版本支持，进程间通信封装层，基于nng，提供Request/Response、Bus、Pair、Publisher/Subscriber、Survey五种IPC模式 | `<sdxc代码>/sdxc-ipc` | - |
| sdxc-link | sdxc_link.dll / libsdxc_link.so | VDI5.9.8及以上版本支持，动态库，被会话后子进程加载，通过IPC与service通信，管理资源会话的数据交互 | `<sdxc代码>/sdxc-link` | - |
| sdxc-client-proxy | sdxc_client_proxy.exe / sdxc_client_proxy | VDI5.9.8及以上版本支持，客户端代理服务器（HTTP），兼容老Atrust联动VDI场景，支持嵌套登录，提供代理端口转发和消息转发 | `<sdxc代码>/sdxc-client-proxy` | - |
| sdxc-cfg | sdxc_cfg.dll / libsdxc_cfg.so | VDI5.9.8及以上版本支持，配置管理，键值对存储（Protobuf序列化），支持local/server/user/res/install/module六类配置分离 | `<sdxc代码>/sdxc-cfg` | - |
| sdxc-log | sdxc_log.dll / libsdxc_log.so | VDI5.9.8及以上版本支持，日志系统，动态库，RAII管理日志实例，支持文件和控制台输出，基于spdlog | `<sdxc代码>/sdxc-log` | - |
| sdxc-monitor | sdxc_monitor.exe / sdxc_monitor | VDI5.9.8及以上版本支持，进程守护监控，监控sdxc-agent、usbmagicd等子进程存活，定期喂心跳，崩溃后重启 | `<sdxc代码>/sdxc-monitor` | sdxc_monitor.log |
| sdxc-signal | sdxc_signal.exe / sdxc_signal | VDI5.9.8及以上版本支持，信号管理工具，命令行程序，用于发送、查询、监听跨进程信号 | `<sdxc代码>/sdxc-signal` | - |
| sdxc-share-printer | sdxc_share_printer.dll / libsdxc_share_printer.so | VDI5.9.8及以上版本支持，虚拟共享打印，跨平台打印服务，支持PDF打印任务管理，Windows/macOS/Linux平台实现分离 | `<sdxc代码>/sdxc-share-printer` | - |
| sdxc-uninstall-qt | sdxc_uninstall.exe / sdxc_uninstall | VDI5.9.8及以上版本支持，卸载程序UI，Qt/QML独立卸载界面，包含卸载进度、组件选择、清理确认 | `<sdxc代码>/sdxc-uninstall-qt` | sdxc_uninstall.log |
| sdxc-update-qt | sdxc_update.exe / sdxc_update | VDI5.9.8及以上版本支持，更新客户端UI，Qt/QML独立升级程序，包含版本检查、下载进度、更新控制（支持直接更新和回滚） | `<sdxc代码>/sdxc-update-qt` | sdxc_update.log |
| sdxc-webengine-preload | sdxc_webengine_preload | VDI5.9.8及以上版本支持，WebEngine预加载工具（仅macOS），创建QWebEngineView预热Qt WebEngine进程 | `<sdxc代码>/sdxc-webengine-preload` | - |
| vdiDiagnosisTool | vdiDiagnosisTool.exe / vdiDiagnosisTool | VDI5.9.8及以上版本支持，Qt/QML诊断工具主UI，包含诊断主页、日志收集、客户端登录检查、操作记录查看等页面 | `<sdxc代码>/vdiDiagnosisTool/vdiDiagnosisTool` | vdiDiagnosisTool.log |
| diagnosisOuter | diagnosisOuter.dll / libdiagnosisOuter.so | VDI5.9.8及以上版本支持，诊断逻辑共享库，包含DrItem诊断项基接口（IDrItem）和具体诊断项实现 | `<sdxc代码>/vdiDiagnosisTool/diagnosisOuter` | - |
| diagnosisInner | diagnosisInner.dll / libdiagnosisInner.so | VDI5.9.8及以上版本支持，系统信息采集核心层，Windows/macOS/Linux平台特定实现，采集CPU/GPU/网络适配器/驱动版本等系统信息 | `<sdxc代码>/vdiDiagnosisTool/diagnosisInner` | - |
| libusbmagic_ctrl | libusbmagic_ctrl.dll/libusbmagic_ctrl.so| VDI5.9.8及以上版本支持，USB映射控制库(USB管理界面UI进程加载) | `<usbmagic代码>/usbmagic/libusbmagic_ctrl` | — |
| libusbmagic_rdp | libusbmagic_rdp.so | VDI5.9.8及以上版本支持，(仅linux通用客户端使用)适配RDP协议。基于外部RDP单通道实现虚拟多个usbip协议的USB通道 | `<usbmagic代码>/usbmagic/libusbmagic_rdp` | — |
| libusbmagic_redir  | libusbmagic_redir.dll/libusbmagic_redir.so | VDI5.9.8及以上版本支持，USB重定向库(客户端加载) | `<usbmagic代码>/usbmagic/libusbmagic_redir` | — |
| libusbmagic_common  | libusbmagic_common.dll/libusbmagic_common.so | VDI5.9.8及以上版本支持，usb映射公共模块，通用代码、跨平台封装 | `<usbmagic代码>/usbmagic/libusbmagic_common` | — |
| usbmagicd  | sdxc_usbmagicd.exe/sdxc_usbmagicd | VDI5.9.8及以上版本支持，USB映射管理服务程序 | `<usbmagic代码>/usbmagic/usbmagicd` | usbmagicd.log |

## 功能列表

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|---------|---------|---------|
| 用户认证 | sdxc-service/CSdxcPluginVdcAuth | 支持用户名密码、短信验证码、TOTP动态令牌、证书认证、第三方认证等多种认证方式 | sdxc-ipc, sdxc-cfg |
| 虚拟桌面连接 | sdxc-service/CSdxcPluginVm | 管理虚拟桌面会话的创建、连接、断开，启动vdi_session子进程 | sdxc-link, sdxc-ipc |
| 远程应用连接 | sdxc-service/CSdxcPluginSbc | 管理远程应用会话，启动rapp_session子进程，支持应用发布 | sdxc-link, sdxc-ipc |
| 资源列表管理 | sdxc-service/CSdxcPluginVdc | 获取和缓存虚拟桌面、远程应用资源列表，支持资源搜索和分类 | sdxc-ipc, sdxc-cfg |
| 会话状态管理 | sdxc-service/CSdxcPluginResource | 管理会话生命周期，包括会话创建、运行、暂停、恢复、销毁等状态 | sdxc-ipc, sdxc-link |
| 配置管理 | sdxc-cfg | 提供六类配置的读写接口（local/server/user/res/install/module），支持Protobuf序列化 | sdxc-log |
| 日志管理 | sdxc-log | 提供统一日志接口，支持文件滚动、多级别、多进程日志隔离，基于spdlog | - |
| IPC通信 | sdxc-ipc | 基于nng的进程间通信封装，支持Request/Response、Bus、Pair、Pub/Sub、Survey模式 | nng |
| USB重定向 | sdxc-service/CSdxcGlobalUsbDeviceCtrl | USB设备管理和重定向策略，支持USB Key认证设备管理 | sdxc-ipc |
| 共享打印 | sdxc-share-printer | 虚拟打印机管理，支持PDF打印任务创建、状态查询、任务取消 | sdxc-ipc |
| 客户端代理 | sdxc-client-proxy | HTTP代理服务器，支持老版本Atrust兼容，端口转发和消息转发 | oatpp |
| 进程监控 | sdxc-monitor | 监控关键进程存活，自动重启崩溃进程，心跳维护 | sdxc-ipc |
| 第三方拉起 | sdxc-agent/agentapp | 提供HTTP接口供第三方应用拉起VDI客户端，支持Token认证和状态查询 | oatpp, sdxc-ipc |
| USB Key认证 | sdxc-agent/agentusbkey | USB Key设备管理和PIN码验证，支持跨平台（Windows/Linux/macOS） | sdxc-ipc |
| 进程启动 | sdxc-agent/agentlauncher | 以SYSTEM权限启动提权进程，支持文件选择对话框、USB Key绑定等 | sdxc-ipc |
| 系统诊断 | vdiDiagnosisTool | 系统诊断和修复工具，检测注册表、驱动、网络、进程等状态 | diagnosisOuter, diagnosisInner |
| 客户端更新 | sdxc-update-qt | 客户端版本检查、下载、安装、回滚等更新流程 | sdxc-ipc, sdxc-log |
| 客户端卸载 | sdxc-uninstall-qt | 客户端卸载流程，包含组件选择、清理确认、进度显示 | sdxc-ipc, sdxc-log |

## 功能模块概览

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 用户登录流程 | sdxc-client-qt/Auth | Qt客户端登录界面，支持用户名密码、短信、第三方等多种登录方式，管理登录状态 | libServiceMgr, sdxc-service |
| 资源连接管理 | sdxc-client-qt/Connect | 管理资源连接状态，处理连接成功、失败、断开等事件，支持自动重连 | libServiceMgr, sdxc-service |
| 资源列表展示 | sdxc-client-qt/Reslist | 展示虚拟桌面和远程应用列表，支持搜索、收藏、分类等 | libServiceMgr, sdxc-service |
| 系统托盘 | sdxc-client-qt/Systray | 系统托盘图标管理，显示连接状态、消息通知，提供快捷操作菜单 | sdxc-service |
| 主题切换 | sdxc-client-qt/Theme | 支持多主题切换（亮色/暗色），动态加载主题配置文件 | Qt |
| 多语言支持 | sdxc-client-qt/Language | 支持中英文等多语言切换，动态加载翻译文件 | Qt |

## 核心数据流

### 1. 用户登录认证流程

```
用户输入 → QML界面 → CExchange → Auth业务类
    → libServiceMgr → nng IPC → sdxc-service: CSdxcPluginVdcAuth
    → HTTP请求到VDC服务器 → 返回认证结果
    → 回调通知 → QML界面更新状态
```

### 2. 资源会话建立流程

```
用户点击资源 → QML界面 → CExchange → Connect业务类
    → libServiceMgr → nng IPC → sdxc-service: CSdxcPluginVm/Sbc
    → 创建会话对象 → 启动vdi_session/rapp_session子进程
    → 子进程加载sdxc-link → 建立IPC通道
    → SPICE协议连接虚拟机 → 显示远程桌面/应用
```

### 3. 第三方应用拉起流程

```
第三方应用 → HTTP请求到sdxc-agent: agentapp/webagent
    → CAdapter解析HTTP参数 → CSdxcAgentCore路由
    → CSdxcConnectMgr封装调用 → COM+nng IPC → sdxc-service
    → 执行业务逻辑（登录/启动资源等）
    → 返回JSON结果 → 第三方应用
```

### 4. IPC消息通信流程

```
进程A发送消息 → nng::Request::simple_send(code, msg)
    → nng内部序列化 → 网络传输 → 进程B接收
    → nng::Service<Response>::_On_message(code, msg)
    → 业务处理 → 返回结果
    → 进程A接收回复 → Msg::_Chop_msg_result(reply)
```

### 5. 日志收集导出流程

```
用户点击导出日志 → QML界面 → Setting业务类
    → libServiceMgr → sdxc-service
    → 收集各模块日志文件 → 压缩打包
    → 返回压缩包路径 → QML界面提示保存
```

## 模块依赖关系图

```
┌─────────────────────────────────────────────────────────────────┐
│                      sdxc-client-qt (Qt/QML UI)                   │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────────────┐  │
│  │   Auth   │  │ Connect  │  │ Reslist  │  │     Setting      │  │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └──────────────────┘  │
└───────┼─────────────┼─────────────┼───────────────────────────────┘
        │             │             │
        ▼             ▼             ▼
┌───────────────────────────────────────────────────────────────────┐
│                         libServiceMgr (IPC 封装)                   │
│  ┌───────────────┐  ┌─────────────────┐  ┌─────────────────────┐  │
│  │   Config      │  │  ISdxcService   │  │   PlatformAdapter   │  │
│  └───────┬───────┘  └────────┬────────┘  └──────────┬──────────┘  │
└──────────┼───────────────────┼─────────────────────┼──────────────┘
           │                   │                     │
           ▼                   ▼                     ▼
┌────────────────┐  ┌────────────────────────────────────────────────┐
│   sdxc-cfg     │  │              sdxc-service                       │
│  ┌──────────┐  │  │  ┌──────────┐  ┌──────────┐  ┌───────────────┐  │
│  │Protobuf  │  │  │  │VdcAuth   │  │   Vm     │  │     Sbc       │  │
│  │Config    │  │  │  └──────────┘  └──────────┘  └───────────────┘  │
│  └──────────┘  │  │  ┌──────────┐  ┌──────────┐  ┌───────────────┐  │
└────────────────┘  │  │ GlobalMgr │  │  UsbCtrl │  │   Printer     │  │
                    │  └──────────┘  └──────────┘  └───────────────┘  │
                    └──────────────────────┬──────────────────────────┘
                                           │
        ┌──────────────────────────────────┼──────────────────────────┐
        │                                  │                          │
        ▼                                  ▼                          ▼
┌────────────────┐              ┌─────────────────┐      ┌────────────────┐
│   sdxc-ipc     │              │   sdxc-link     │      │  sdxc-agent    │
│  ┌──────────┐  │              │  ┌──────────┐   │      │  ┌──────────┐  │
│  │   nng    │  │              │  │ISdxcLink │   │      │  │ agentapp │  │
│  │ Request  │  │              │  └──────────┘   │      │  │ agentcore│  │
│  │ Response │  │              └─────────────────┘      │  │ usbkey   │  │
│  │  Bus     │  │                                        │  │ launcher │  │
│  └──────────┘  │                                        │  └──────────┘  │
└────────────────┘                                        └────────────────┘
        │
        ▼
┌────────────────┐              ┌─────────────────────────────────────┐
│   sdxc-log      │              │         sdxc-monitor               │
│  ┌──────────┐  │              │  ┌──────────┐  ┌────────────────┐  │
│  │  spdlog  │  │              │  │心跳监控  │  │ 进程重启       │  │
│  └──────────┘  │              │  └──────────┘  └────────────────┘  │
└────────────────┘              └─────────────────────────────────────┘
```

## 日志文件

### 日志格式说明
| 日志文件 | 说明 | 格式 |
|---------|------|------|
| sdxc_client.log | 主客户端日志（包含sdxc-service和sdxc-client-qt） | "时间 [pid/tid] 级别 TAG: 日志内容" |
| sdxc_agent.log | Agent守护进程日志 | "时间 [pid/tid] 级别 TAG: 日志内容" |
| sdxc_monitor.log | 进程监控日志 | "时间 [pid/tid] 级别 TAG: 日志内容" |
| sdxc_update.log | 更新程序日志 | "时间 [pid/tid] 级别 TAG: 日志内容" |
| sdxc_uninstall.log | 卸载程序日志 | "时间 [pid/tid] 级别 TAG: 日志内容" |
| vdiDiagnosisTool.log | 诊断工具日志 | "时间 [pid/tid] 级别 TAG: 日志内容" |

### 关键日志文件
| 客户端日志 | tcagent日志 | 升级日志 |
|---------|---------|---------|
| sdxc_client.log | sdxc_agent.log | sdxc_update.log  | 

### 日志目录结构

```

```


## 核心功能详解

### 1. 插件化架构（sdxc-service）

- **基类**: `CSdxcPlugin`
- **生命周期**: Constructor → FinalConstruct → Initialize → Start → Stop → FinalRelease → Destructor
- **接口查询**: COM风格的`QueryInterface`机制，通过`IID_ISdxc*`接口ID查询
- **插件注册**: 使用`IMPL_PLUGIN_UNKNOWN_SERVICE_REFERENCE`宏注册

### 2. IPC通信机制（sdxc-ipc）

- **协议类型**: Req/Rep（RPC）、Push/Pull（单向通知）、Pub/Sub（广播）、Pair（点对点）、Survey（调查）
- **消息格式**: `[uint64_t code (8字节)] + [payload]`
- **核心类**:
  - Server端: `nng::Service<nng::Response>`（自动管理dispatch线程）
  - Client端: `nng::Request`

### 3. Qt客户端数据流（sdxc-client-qt）

- **架构分层**: QML UI → CExchange（调度） → Auth/Connect/Reslist（业务） → libServiceMgr（IPC封装） → sdxc-service
- **黄金三角**: `v前缀方法` + `sig前缀信号` + `quint64 sid第一参数`
- **异步回调**: 所有耗时操作使用signals异步返回，禁止阻塞QML线程

### 4. Agent双层路由（sdxc-agent）

- **HTTP层**: `CAdapter`基类（公共接口）+ `CInterfaceAdapter`平台子类（Windows/Linux差异）
- **核心路由**: `CSdxcAgentCore::ProcessIncomingRequest`（字符串if-else路由）
- **ConnectMgr封装**: 与sdxc-service通信的桥接层

## 技术栈

- **编程语言**: C++17, Objective-C/Objective-C++（macOS平台）, QML/JavaScript（UI层）
- **构建系统**: CMake（服务层）, QMake（Qt客户端）
- **UI框架**: Qt 5.15+（Quick/QML）, Cocoa（macOS原生）, Toou2D（Qt UI框架）
- **图形渲染**: OpenGL（跨平台）, Metal（macOS）
- **网络通信**: nng（IPC）, SSL/TLS, HTTP/HTTPS（curl/oatpp）
- **协议**: SPICE（远程桌面）, NGS, DVC
- **序列化**: Protobuf（配置）, JSON（nlohmann/json）
- **日志框架**: spdlog（sdxc-log）
- **XML解析**: tinyxml2
- **压缩**: lz4
- **测试框架**: gtest, gmock
- **第三方库**:
  - nng: 底层网络消息库（Nanomsg Next Generation）
  - oatpp: C++ REST框架（sdxc-agent HTTP服务）
  - curl: HTTP客户端
  - OpenSSL: TLS/SSL加密
