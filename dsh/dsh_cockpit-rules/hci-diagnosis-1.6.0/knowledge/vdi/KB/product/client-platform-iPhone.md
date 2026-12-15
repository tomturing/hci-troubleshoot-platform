# iphone客户端知识库

## 项目简介

EasyConn是深信服 iOS 平台的VDI 客户端应用，提供 vdc 接入、登录认证、资源列表显示、远程桌面、远程应用、独享桌面访问等核心功能。项目采用 Objective-C 开发，基于 UIKit 框架构建用户界面。

## 模块列表

| 模块名称 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|--------|--------|
| 应用程序入口 | iOS 应用程序入口，负责应用生命周期管理、推送通知、URL Scheme 处理 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/EasyConnAppDelegate.m` | EasyConn.log |
| 认证模块 | 提供多种认证方式（密码、证书、短信、Token、Radius、硬ID、TOTP等）的统一认证框架 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Service/Auth/` | EasyConn.log |
| 登录控制器 | 各类认证方式的UI控制器，包括密码登录、证书登录、短信登录、Token登录等 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Controllers/Auth/` | EasyConn.log |
| 线路处理 | VPN线路选择和处理，包括单线路、多线路、WebAgent线路 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Service/Line/` | EasyConn.log |
| 远程桌面协议 | RDP协议实现，包括协议解析、数据传输、图像压缩等 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Desktop/rdesktop/` | EasyConn.log |
| 远程桌面会话 | 远程桌面会话管理，包括连接建立、断开、重连、分辨率设置等 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Desktop/Session/` | EasyConn.log |
| 远程桌面工具栏 | 远程桌面悬浮工具栏，包括键盘、滚轮、光标控制等 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Desktop/Toolbar/` | EasyConn.log |
| 远程桌面通道 | RDP虚拟通道实现，包括剪贴板、声音、即时消息、远程应用等 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Desktop/Channels/` | EasyConn.log |
| 远程桌面视图 | 远程桌面显示视图，处理触摸事件、键盘输入、画面渲染 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Desktop/Session/RDCView.m` | EasyConn.log |
| 远程桌面访问者 | 远程桌面连接入口，处理资源连接参数 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Desktop/Visitor/RDPVisitor.m` | EasyConn.log |
| 资源列表 | VPN资源列表展示，包括Web资源、远程桌面、远程应用等 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Controllers/Resource/` | EasyConn.log |
| 配置管理 | 系统配置和用户配置的持久化管理 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Service/Configuration/` | EasyConn.log |
| 数据请求 | HTTP数据请求封装，包括认证请求、资源请求、配置请求等 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Service/Data/` | EasyConn.log |
| EasyFile | 文件管理服务，支持本地文件、云端文件、传输管理等 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Service/EasyFile/` | EasyConn.log |
| EasyFile控制器 | 文件管理UI控制器，包括文件列表、文件传输、文件搜索等 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Controllers/EasyFile/` | EasyConn.log |
| 即时消息 | 远程桌面内即时消息通道，支持文本和图片传输 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Desktop/Channels/eim/` | EasyConn.log |
| 剪贴板通道 | 远程桌面剪贴板同步，支持文本和图片 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Desktop/Channels/rdpclip/` | EasyConn.log |
| 声音通道 | 远程桌面声音重定向 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Desktop/Channels/rdpsnd/` | EasyConn.log |
| 远程应用 | 远程应用（RemoteApp）通道实现 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Desktop/Channels/RemoteApp/` | EasyConn.log |
| 设置界面 | 应用设置界面，包括密码修改、手机修改、SSO配置等 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Controllers/Setting/` | EasyConn.log |
| 应用列表 | 应用商店应用列表展示 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Controllers/Application/` | EasyConn.log |
| 免责声明 | 免责声明展示界面 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Controllers/Disclaimer/` | EasyConn.log |
| VPN连接 | VPN连接管理，包括OpenSSL TCP/VPN连接 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Desktop/rdesktop/OpenSslTcp.m` | EasyConn.log |
| 工具类 | 通用工具类，包括加密、日志、网络检测、设备信息等 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Utils/` | EasyConn.log |
| 分类扩展 | 系统类扩展，包括字符串、数据、图片等 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Categories/` | EasyConn.log |
| 资源访问者 | Web资源和PPTP/L2TP资源访问 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Service/Resource/` | EasyConn.log |
| 共享登录 | 第三方应用拉起登录处理 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Controllers/ShareLogin/` | EasyConn.log |
| 其他控制器 | 其他辅助控制器 | `<终端代码路径>/VDIClient/IOS/EasyConn/Classes/Controllers/Other/` | EasyConn.log |

## 功能列表

### 认证功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 密码认证 | PasswordAuth | 用户名密码方式认证登录 | DataController |
| 证书认证 | CertAuth | 客户端证书方式认证登录 | DataController, Keychain |
| 短信认证 | SmsAuth | 短信验证码方式认证登录 | DataController |
| Token认证 | TokenAuth | 动态令牌方式认证登录 | DataController |
| Radius认证 | RadiusAuth | Radius服务器认证登录 | DataController |
| 硬件特征码认证 | HardIDAuth | 设备硬件特征码认证 | DataController, Device |
| TOTP认证 | TotpAuth | TOTP动态令牌认证 | DataController |
| 授权认证 | AuthorAuth | EMM授权认证 | DataController |
| 钉钉Code认证 | CodeAuth | 钉钉拉起应用认证 | DataController |
| 图形验证码 | RandcodeLoginViewController | 图形验证码输入和校验 | DataController |
| 多因素认证 | TWFAuth | 多因素认证流程编排 | 各认证模块 |
| 认证结果处理 | Authentication | 统一处理认证成功、失败、下一认证 | 各认证模块 |

### 远程桌面功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| RDP连接 | RDInstance | 建立远程桌面连接，处理连接参数 | rdesktop, tcp |
| RDP断开 | RDInstance | 断开远程桌面连接，清理资源 | rdesktop |
| RDP重连 | RDInstance | 连接断开后自动重连 | rdesktop, tcp |
| 画面渲染 | RDCView | 渲染远程桌面画面，支持位图压缩 | rdesktop, bitmap |
| 触摸事件 | RDCView | 将触摸事件转换为鼠标事件发送到远端 | rdesktop, orders |
| 键盘输入 | RDCKeyBoardController | 虚拟键盘输入，支持组合键 | rdesktop, orders |
| 物理键盘 | RDCKeyBoardController | 物理键盘输入处理 | rdesktop, orders |
| 快捷键 | RDInstance | 发送Ctrl+Alt+Del、Win键等快捷键 | rdesktop |
| 分辨率设置 | RDInstance | 设置远程桌面分辨率 | rdesktop, Session |
| 画面旋转 | RDCController+Rotate | 支持横竖屏旋转 | RDCView, Session |
| 悬浮工具栏 | RDCToolbarController | 远程桌面悬浮工具栏 | RDCView |
| 光标控制 | RDCCursorController | 鼠标光标显示和控制 | RDCView |
| 放大镜 | RDCMagnifierController | 屏幕放大镜功能 | RDCView |
| 滚动控制 | RDCScrollerController | 画面滚动控制 | RDCView |
| 心跳保活 | RDInstance | 发送心跳保持连接 | rdesktop |
| 位图压缩 | bitmap.c | RDP位图压缩解压处理 | rdesktop |
| 位图缓存 | cache.c | 位图缓存管理 | rdesktop |
| MPPC压缩 | mppc.c | MPPC数据压缩解压 | rdesktop |
| JPEG压缩 | jpeglib | JPEG图像压缩处理 | rdesktop |

### 虚拟通道功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 剪贴板同步 | cliprdr | 本地剪贴板与远程剪贴板同步 | rdesktop |
| 文本复制 | cliprdr | 文本内容复制粘贴 | rdesktop |
| 图片复制 | cliprdr | 图片内容复制粘贴 | rdesktop |
| 声音重定向 | rdpsnd | 远程声音播放到本地 | rdesktop |
| 即时消息 | EimChannel | 远程桌面内即时消息通信 | rdesktop |
| 图片发送 | EimChannel | 通过即时消息发送图片 | rdesktop |
| 文件传输 | EimChannel | 通过即时消息传输文件 | rdesktop |
| 远程应用 | RemoteApp | 远程应用窗口显示 | rdesktop |

### 资源管理功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 资源列表获取 | DataController | 从服务器获取可用资源列表 | HttpRequest |
| 资源分组 | RcGrpViewController | 资源按组分类展示 | DataController |
| Web资源访问 | WebVisitor | 浏览器方式访问Web资源 | DataController |
| 远程桌面资源 | RDPVisitor | 启动远程桌面资源 | DataController, RDInstance |
| PPTP资源 | PPTPVisitor | PPTP VPN资源访问 | DataController |
| L2TP资源 | L2TPCsViewController | L2TP VPN资源访问 | DataController |
| 资源图标 | IconDownloader | 下载资源自定义图标 | DataController |
| 资源历史 | HistoryViewController | 记录访问历史 | SettingManager |
| 收藏夹 | RcListViewController | 收藏常用资源 | SettingManager |

### 文件管理功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 文件列表 | EsFileListViewController | 显示文件目录列表 | BaseFM |
| 本地文件 | LocalFM | 本地文件系统操作 | BaseFM |
| 云端文件 | CloudFM | 云端文件系统操作 | BaseFM, HttpRequest |
| 文件上传 | TransferFM | 上传文件到云端 | CloudFM |
| 文件下载 | TransferFM | 从云端下载文件 | CloudFM |
| 文件搜索 | BaseFM | 搜索文件 | LocalFM, CloudFM |
| 文件删除 | BaseFM | 删除文件 | LocalFM, CloudFM |
| 文件重命名 | BaseFM | 重命名文件 | LocalFM, CloudFM |
| 新建文件夹 | BaseFM | 创建新文件夹 | LocalFM, CloudFM |
| 文件复制 | BaseFM | 复制文件 | LocalFM, CloudFM |
| 文件移动 | BaseFM | 移动文件 | LocalFM, CloudFM |
| 文件预览 | EsFileListViewController | 预览文件内容 | BaseFM |
| 第三方打开 | BaseFM | 使用第三方应用打开文件 | UIDocumentInteractionController |
| 最近访问 | RecentFM | 最近访问的文件列表 | BaseFM |
| 传输管理 | EsFileTransViewController | 文件传输任务管理 | TransferFM |
| 传输暂停 | TransferFM | 暂停传输任务 | TransferFM |
| 传输恢复 | TransferFM | 恢复传输任务 | TransferFM |
| 传输取消 | TransferFM | 取消传输任务 | TransferFM |

### 配置管理功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 配置读取 | SettingManager | 读取twfid、settings、desktop配置 | PlistParser |
| 配置保存 | SettingManager | 保存配置到plist文件 | PlistParser |
| 全局配置 | SettingManager | 管理全局运行时配置 | - |
| 远程桌面配置 | SettingManager | 管理远程桌面分辨率、色深等配置 | - |
| 用户配置 | UserSetting | 用户个性化配置 | SettingManager |
| 系统配置 | SystemConfiguration | VPN服务器配置信息 | SettingManager |
| VPN信息 | VpnInfo | VPN连接参数 | SystemConfiguration |
| 资源配置 | SystemResource | 资源相关配置 | SystemConfiguration |

### 线路功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 单线路 | SingleLineHandler | 单VPN线路处理 | DataController |
| 多线路 | MultiLineHandler | 多VPN线路选择和切换 | DataController |
| WebAgent线路 | WebAgentHandler | WebAgent代理线路 | DataController |
| 线路探测 | LineHandler | 探测线路连通性 | DataController |
| PPTP探测 | EasyConnAppDelegate | PPTP线路探测 | ASIHttpRequest |
| L2TP探测 | EasyConnAppDelegate | L2TP线路探测 | ASIHttpRequest |

### 设置功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 密码修改 | PasswdEditViewController | 修改登录密码 | DataController |
| 手机号修改 | TelEditViewController | 修改绑定手机号 | DataController |
| 用户备注修改 | UserNoteEditViewController | 修改用户备注信息 | DataController |
| SSO配置 | SsoConfViewController | 单点登录配置 | DataController |
| 远程桌面配置 | RemoteRcConfViewController | 远程桌面参数配置 | SettingManager |
| 分辨率配置 | RemoteRcScreenSizeViewController | 设置远程桌面分辨率 | SettingManager |
| 色深配置 | RemoteRcScreenColorViewController | 设置远程桌面色深 | SettingManager |
| 流合并配置 | RemoteRcStreamMergeViewController | 流合并参数配置 | SettingManager |
| 组件模式配置 | RemoteRcComConfViewController | 组件模式配置 | SettingManager |
| 登录信息 | LoginInfoViewController | 显示登录历史信息 | DataController |

### 网络通信功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| TCP连接 | tcp.m | TCP Socket连接管理 | OpenSSL |
| SSL连接 | OpenSslTcp | OpenSSL加密TCP连接 | OpenSSL |
| vdc连接 | OpenSslVpn | OpenSSL加密VPN连接 | OpenSSL |
| HTTP请求 | DataController | HTTP/HTTPS请求封装 | ASIHttpRequest |
| 国密算法 | safe_key | SM2/SM3/SM4国密算法支持 | OpenSSL |
| 代理连接 | ad_proxy | HTTP代理连接支持 | tcp |

### 工具功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 日志记录 | Logger | 分模块日志记录 | - |
| 崩溃记录 | EasyConnAppDelegate | 未捕获异常记录 | Logger |
| 设备信息 | UIDevice+Hardware | 获取设备型号、系统版本 | - |
| 网络检测 | Detect | 网络连通性检测 | - |
| Base64编码 | NSData+Base64 | Base64编解码 | - |
| XML解析 | NSString+XMLExtensions | XML字符串解析 | - |
| URL编码 | NSURL+IDN | 国际化域名URL编码 | - |
| 图片模糊 | UIImage+blur | 图片模糊效果处理 | - |
| 导航栏定制 | UINavigationBar+Custom | 导航栏样式定制 | - |
| SHA加密 | SHA | SHA1/SHA256哈希计算 | - |
| 压缩解压 | MinDeflate | Deflate压缩解压 | zlib |
| 手势识别 | CustomGestureRecognizer | 自定义手势识别 | UIKit |

### 应用功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 应用启动 | EasyConnAppDelegate | 应用启动初始化 | - |
| 推送注册 | EasyConnAppDelegate | APNs推送Token注册 | UIKit |
| 推送消息 | EasyConnAppDelegate | 接收推送消息 | UIKit |
| URL Scheme | EasyConnAppDelegate | 处理第三方应用调用 | - |
| 文件导入 | EasyConnAppDelegate | 处理其他应用导入文件 | - |
| 钉钉拉起 | EasyConnAppDelegate | 钉钉应用拉起认证 | DataController |
| 应用商店 | ApplicationListViewController | 应用商店列表展示 | DataController |
| 应用下载 | DataController | 下载应用商店应用 | ASIHttpRequest |
| Keychain存储 | AppkeychainModel | 敏感信息安全存储 | Security.framework |

### 免责声明功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|--------|----------|--------|----------|
| 声明展示 | DeclareViewController | 展示免责声明内容 | - |
| 声明详情 | DeclareTextViewController | 声明详情页面 | - |
| 声明内容 | DisclaimerContentViewController | 声明具体内容 | - |

---

## 功能模块概览

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|----------|---------|----------|
| 用户认证流程 | AuthViewControllerBase | 认证流程控制器，支持多因素认证链式处理 | Authentication, LineHandler |
| 远程桌面会话 | RDCController+Session | 远程桌面会话建立、维护、断开管理 | RDCController, rdesktop |
| 远程桌面连接 | RDCController+Connect | RDP连接建立与协议处理 | rdesktop |
| 远程桌面旋转 | RDCController+Rotate | 屏幕旋转处理与分辨率自适应 | RDCView |
| 远程应用EIM | RDCController+Eim | 远程应用内嵌即时通讯功能 | EimChannel |
| 文件传输控制 | EsFileTransViewController | 文件传输任务管理界面 | TransferFM |
| 文件列表浏览 | EsFileListViewController | 文件列表展示与操作 | LocalFM, CloudFM |
| 会话管理 | SessionManagerViewController | 远程桌面/应用会话管理 | RDCController |

## 核心数据流

### 1. VDC连接建立流程

```
用户点击连接 → LineHandlerViewController.btnConnPressed:
    → initInBackground → DataController.getLoginAuth → HTTPS GET /por/login_auth.csp
    → SystemConfiguration.parse:CONFIG_TYPE_LONGINAUTH → 解析认证配置
        ├─ 确定服务器类型 (VDI)
        ├─ 解析认证方式列表 (密码/证书/短信/TOTP/令牌/RADIUS/硬件ID/钉钉/EMM)
        └─ 解析AD代理配置 (adProxy, adIp, adPort)
    → LineHandler.handle: → HTTPS连接VPN地址 → 解析多线路HTML获取线路URL
    → VDI模式下: ServiceManager.startService → 启动TimeQuery + AuthorManager
    → EasyConnect::VPN隧道建立完成
```

```
VDAgent(VM侧) → TCP连接VDC控制器 (端口8866)
    → 发送 AMT_CLIENT_HELLO (0x0001) + AM_CLIENT_HELLO
        ├─ 版本号、系统类型、SRAP端口
        ├─ VM标识 (VMID/UUID)
        ├─ 协议类型 (SRAP/RDP/SRAPD)
        └─ MAC地址、AppStack ID
    → VDC响应 AMT_SERVER_HELLO (0xF001) + AM_SERVER_HELLO_V1/V2/V3
        ├─ Flag: SERVER_HELLO_OK(验证通过) / SERVER_HELLO_NEED_UPDATE(需升级)
        ├─ HeartbeatTimeout / HeartbeatRate
        ├─ V2+: 域名/用户名/密码
        └─ V3: AppStack状态
    → VDAgent发送 AMT_CLIENT_OK (0x0002) → 连接建立完成
```

**关键组件**:
- `LineHandlerViewController`: iOS客户端VPN连接入口控制器
- `DataController`: HTTP数据请求中心层，所有服务器API调用入口
- `SystemConfiguration`: 单例，存储解析后的配置(认证、VDC代理、AD代理等)
- `ServiceManager`: 服务生命周期管理器，启动TimeQuery和AuthorManager
- `AM_CLIENT_HELLO/AM_SERVER_HELLO`: VDAgent与VDC的握手协议结构体
- `ProtoMsg.h`: VDI通信协议消息定义(AMT_*消息类型)
- `ProtoHdr.h`: VDHeader包帧格式(Magic "VDI", version, MsgType, checksum)

---

### 2. 用户登录认证流程

```
用户输入凭据 → LoginPswViewController(密码) / LoginCertViewController(证书) / LoginSmsViewController(短信) 等
    → Authentication子类.startAuth → DataController.sendSynRequest → HTTPS请求
    ├─ 密码认证: POST /por/login_psw.csp
    ├─ 证书认证: POST /por/login_cert.csp
    ├─ 短信认证: POST /por/login_sms1.csp
    ├─ TOTP认证: POST /por/login_totp.csp
    ├─ 令牌认证: POST /por/login_token.csp
    ├─ RADIUS认证: POST /por/login_radius.csp
    ├─ 硬件ID认证: POST /por/login_hid.csp
    ├─ 钉钉认证: POST /por/login_dingtalk.csp
    └─ EMM认证: POST /por/emm_auth.csp
    → Authentication.handleAuthResult: → AuthResponse解析XML
        ├─ authSuccess=YES → delegate.authSuccess → goToServicePage
        │   → 加载资源列表(getRcXml) + 配置(getConfXml) + 启动ServiceManager → 呈现资源页面
        └─ haveNextAuth=YES → delegate.shouldNextAuth → 呈现下一认证界面(多因子认证链)
```

```
RDP远程应用登录 (Shell侧):
    → RDP连接建立后，sfrdpwsx.dll设置PROPERTY_TYPE_LOGON_REDIRECTOR_CLSID
    → 重定向登录到自定义凭据提供程序
        ├─ XP/2003: CSfGina::LoggedOutSAS() → 自定义GINA DLL
        └─ Win7+: CSfProvider::SetSerialization() → ICredentialProvider
    → 客户端发送 CMT_LOGON_INFO (0xF070) → 虚拟通道 "SfC2Slg"
    → CommManager.GetLogonInfo(CMSG_LOGON_INFO*, timeout=20s) → 接收凭据
    → Windows自动登录 → CommManager.NotifyLogonState(CMT_LOGON_STATE 0x00A0) → 通知客户端
    → 登录失败: CommManager.NotifyLogonError(CMT_LOGON_ERROR 0x00A1) → 通知客户端
```

```
VDC指派登录 (VDAgent侧):
    → VDC发送 AMT_LOGIN_ENT (0xF016) + AM_LOGIN_ENT
        ├─ user_type (1=内部用户, 2=外部用户)
        ├─ username, password
        └─ 16字节随机挑战码
    → VDAgent执行登录 → AMT_VM_LOGIN_RSP (0x0016) + AM_VM_LOGIN_RES
        ├─ result (成功/失败)
        └─ 16字节随机响应
```

**关键组件**:
- `Authentication`: 认证策略抽象基类(PasswordAuth/CertAuth/SmsAuth/TotpAuth等子类)
- `AuthResponse`: 解析认证响应XML(authSuccess/haveNextAuth/nextAuth/authCode/msg)
- `DataController`: HTTP请求层，定义所有认证URL常量(kPswAuthURL等)
- `CSfGina/CSfProvider`: Windows端自定义凭据提供程序(GINA/Credential Provider)
- `CommManager`: Shell侧通信管理单例，管理虚拟通道上的登录消息
- `AM_LOGIN_ENT/AM_VM_LOGIN_RES`: VDC指派登录协议结构体

---

### 3. 用户注销流程

```
iOS客户端注销:
    → TimeQuery检测会话超时 → 发送EasyConnLogout通知
    → ServiceManager.onReciveLogoutNotification → logoutOutOnMainThread
    → postNotification(kWillLogout) → stopService
        ├─ 移除通知观察者
        ├─ 弹出UI到首屏
        ├─ SettingManager设置twfid.Logout=YES
        ├─ AuthorManager.stopSercice
        ├─ TimeQuery.stopTimeQuery
        └─ SystemResource.destroyInstance
    → logoutInBackground: → DataController → HTTPS GET /por/logout.csp?active_logout=1
```

```
远程应用会话注销 (Shell侧):
    → 客户端发送 CMT_LOGOFF_SESSION (0xF00F) → 虚拟通道 "SfC2Svc"
    → CDesktopProxy.OnRdpClientLogoffSession()
    → WTSLogoffSession(WTS_CURRENT_SERVER, WTS_CURRENT_SESSION, FALSE)
    → Shell发送 AMT_LOGOFF_SESSION (0x0030) → Agent → VDC
    → Shell进程退出 → srap_worker_uninit() → 释放连接数据
```

```
SRAP代理端断连:
    → RDP服务器发送 RDP_DATA_PDU_DISCONNECT / RDP_PDU_DEACTIVATE
    → rdp_parser.c / srap_parser.c 解析断连PDU
    → forward函数传播断连到SRAP客户端
    → 双侧 tcp_disconnect() → conn_destory() 释放连接数据
    → Worker进程退出 → SRAPSrv检测心跳超时 → CWorkerProcess.DoTerminate()
```

**关键组件**:
- `TimeQuery`: TCP保活服务，维持到VPN的持久socket，周期性Qry/Update消息，检测会话超时触发注销
- `ServiceManager`: 服务生命周期管理，协调注销各子服务
- `CDesktopProxy`: Shell侧核心类，处理CMT_LOGOFF_SESSION
- `conn_destory()`: SRAPWorker连接数据释放
- `CWorkerProcess`: SRAPSrv端Worker进程管理，检测心跳超时

---

### 4. 升级更新流程

```
iOS客户端升级:
    → LineHandlerViewController.initInBackground → 连接VPN后
    → DataController.getPhoneModuleXml → HTTPS GET /com/PhoneModule.xml
    → PhoneModuleXmlParser解析版本信息
    → SystemConfiguration.parse:CONFIG_TYPE_PHONEMODULE → 存储moduleMap
    → 客户端版本(CFBundleShortVersionString) vs 服务器版本
    → 需要升级 → UPDATE_ALERT_TAG弹窗 → 跳转App Store或下载URL
```

```
VDAgent升级 (VM侧):
    → AM_SERVER_HELLO Flag: SERVER_HELLO_NEED_UPDATE(bit2)
        ├─ SERVER_HELLO_NEED_WAIT_UPDATE(bit4) → Agent等待更新
        └─ SERVER_HELLO_NEED_MANUAL_UPDATE(bit8) → 用户手动选择更新
    → AM_SERVER_HELLO_V1 包含: Url(下载地址), 新版本号, 升级包MD5, 升级延迟时间
    → VDAgent发送 AMT_AGENT_UPDATE (0x0003) + AM_AGENT_UPDATE_STATE
        ├─ State=0: 下载中
        ├─ State=1: 下载完成
        ├─ State=2: 下载错误
        └─ State=3: 安装错误
    → VDC响应 AMT_UPDATE_RESULT (0xF007) → 升级结果
```

```
远程应用Agent升级 (Shell侧):
    → VDC发送 AMT_AGENT_UPDATE (0x0071) 或 AMT_REMOTEAPPAGENT_UPDATE_NEW (0x0081) → SVPN socket
    → CMsgAgent.HandleSvpnSocketMsg() → 分发到升级处理器
    → CAgentUpdater.BeginUpdate() → s_bIsUpdating=1
    → CAgentUpdater.WriteData() → 累积升级数据
    → CAgentUpdater.ExecuteUpdate() → 执行升级 → s_bIsUpdating=2(成功)
    → SFRemoteAppAgentUpdate COM组件 → 备用升级机制
```

```
VDC主动推送升级:
    → VDC发送 AMT_ACTIVE_PUSH_REQ (0xF018) + AM_ACTIVE_PUSH_REQ
        └─ subtype: APS_FORCE_UPDATE_AGENT=7 (强制升级Agent)
    → VDAgent响应 AMT_ACTIVE_PUSH_RES (0x0018)
```

**关键组件**:
- `PhoneModuleXmlParser`: iOS端解析PhoneModule.xml版本信息
- `AM_SERVER_HELLO_V1`: 包含升级URL/版本/MD5/延迟时间
- `CAgentUpdater`: Shell侧Agent升级管理器(BeginUpdate/WriteData/ExecuteUpdate)
- `AM_AGENT_UPDATE_STATE`: Agent升级状态结构体
- `AM_ACTIVE_PUSH_REQ/RES`: VDC主动推送升级协议

---

### 5. VDC代理业务数据流

```
iOS客户端 → VDC代理业务数据流:
    → RDPVisitor.visit:resource: → getConfFromTsManager:ResId:
    → AsyncSocket连接VDC tsmanager服务
    → 发送 CM_QUERY_RES_V1/V2 包
        ├─ twfid (TWFID cookie)
        ├─ resourceId (资源ID)
        └─ clientVersion (客户端版本)
    → SSL加密传输 → 接收 CM_RESOURCE_INFO_V1/V2
        ├─ serverIP, port (终端服务器地址)
        ├─ username, password (登录凭据)
        ├─ appPath (应用路径)
        ├─ nVersion (2=支持SRAP)
        ├─ ngs2Port (NGS2端口)
        └─ sbcCheckcode (SBC校验码)
    → rappCrypt RC4解密响应 → onConfSuccess: → 创建RDCController
```

```
VDAgent → VDC代理业务数据流:
    → VDAgent发送 AMT_UPDATE_MAP (0x0007) → 报告VDC映射
    → VDAgent发送 AMT_VM_QUERY_VDC_INFO (0x0025) → 请求VDC信息
    → VDC响应 AMT_VM_GET_VDC_INFO (0xF025) + AM_VDC_INFO → version/reserved
    → VDAgent发送 AMT_GET_VDC_HTTPS_PORT (0x002C) → 请求VDC HTTPS端口
    → VDC响应 AMT_GET_VDC_HTTPS_PORT_RSP (0xF02E)
    → VDAgent发送 AMT_UPDATE_USER_ONLINE_STATE_REQ (0x002B) + AM_ONLINE_INFO
        ├─ UserOnline, TotalPhys, UsagePhys
        ├─ AuthStatus, VmIp, Features
        └─ ComponentStatus, PhyAddr, UpmStatus
    → 周期性心跳: AMT_AGENT_HEARTBEAT (0x0005) + AM_SVR_HEARTBREAT (timestamp)
```

**关键组件**:
- `RDPVisitor`: iOS端资源访问器，通过SSL+RC4协议获取远程应用配置
- `CM_QUERY_RES/CM_RESOURCE_INFO`: VDC代理查询资源/返回资源信息协议结构体
- `REMOTEAPP_PACKET_HEADER`: 远程应用协议包头(Magic "_@RemoteApp@")
- `AM_ONLINE_INFO`: 用户在线状态上报结构体
- `AM_SVR_HEARTBREAT`: Agent心跳结构体

---

### 6. AD代理业务网络数据流

```
iOS客户端 → AD代理连接:
    → SystemConfiguration.getAdProxy=YES → TC_CONF_AD_PROXY_MODE已配置
    → RDP连接过程中 → ad_proxy_connect()
        ├─ TCP连接到VMP(AD代理网关) host:port
        ├─ ad_make_shake_data() 构造 handshake_data_t
        │   ├─ Header: version, protocol(TCP), head_len, random_id, total_len
        │   ├─ Body: AD_PROXY_SHAKE_VERSION(0x05040b01)
        │   │   ├─ server_ip (AD终端服务器IP)
        │   │   ├─ AD_PROXY_SHAKE_NEGOTIATE_FLAG("VDI")
        │   │   └─ server_port (AD终端服务器端口)
        │   └─ Body使用AES-256-CBC加密 (密钥从bundled key文件派生)
        ├─ 发送加密handshake到VMP
        ├─ VMP响应 handshake_data_resp_t (header + result code)
        └─ 成功 → 返回TCP socket用于RDP流量代理转发
```

```
VM侧 → AD域操作:
    → VDC发送 AMT_JOIN_DOMAIN (0xF002) + AM_DOMAIN_INFO
        ├─ Domain, User, Password, OU
        ├─ DomainAddr, DomainPort, DomainType
        └─ JoinDomain flag
    → VDAgent执行域加入 → AM_JOINDOMAIN_RES
        ├─ 0x0101: 已加入域
        ├─ 0x0102: 域不存在
        └─ 0x0103: 正在加入域
    → VDC发送 AMT_CHANGE_PASSWD (0xF003) + AM_PASSWD_INFO → 域密码变更
    → VDC发送 AMT_BIND_USER_VM (0xF012) + AM_BIND_USER_INFO → 绑定用户
```

```
Shell侧 → AD代理网络访问控制:
    → VDC发送用户策略XML → 包含DNS规则和IP范围限制
    → Shell_SetUserPolicy() → SetDnsRuleFromXml() → 创建DNSRESOLVETHREAD
    → SetUserDiskMapPolicyFromXml() → 配置磁盘映射
    → RemoteAppNetAccCntl/ LSP(分层服务提供程序) → 拦截WSP层网络调用
    → DNS解析线程周期解析配置域名 → IP范围
    → LSP根据解析后的IP范围过滤网络连接
```

**关键组件**:
- `ad_proxy_connect()`: iOS端AD代理连接函数
- `handshake_data_t/handshake_data_resp_t`: AD代理握手协议结构体(AES-256-CBC加密)
- `AM_DOMAIN_INFO`: 域加入协议结构体
- `Shell_SetUserPolicy()`: Shell侧用户策略解析(DNS规则/磁盘映射/网络访问)
- `RemoteAppNetAccCntl/`: LSP网络访问控制模块
- `CON_LINK_MODE_DIRECT/VDCPORXY/ADPORXY`: 连接模式常量

---

### 7. 访问远程应用(NGS)流程

```
iOS客户端 → 访问远程应用:
    → RDPVisitor.visit:resource: → needSetting检查
    → getConfFromTsManager:ResId: → SSL socket到VDC tsmanager
        ├─ 发送 CM_QUERY_RES_V1/V2 → 接收 CM_RESOURCE_INFO_V1/V2
        └─ nVersion=2 → 支持SRAP协议
    → onConfSuccess: → 创建RDCController
    → RDCController.initWithConnectionSetttingsDictionary: → 创建RDCAppController
    → RDCAppController.initWithApplicationSettingsDictionary:
    → RDInstance.initWithHost: → 创建RDP连接实体
    → RDInstance.connect: → rdesktop_main_loop → srap_connect(SRAP模式)
    → RDCController.instanceDidConnect: → RDCAppController.initRemoteApp
    → RDCAppController → 发送 CMT_START_APP → 虚拟通道 → onServerInitReady
```

```
VDI虚拟桌面查询 (特定VDI资源):
    → VDesktopQuery.startQuery (后台线程)
    → queryVDesktop → 循环: queryVDStatus → vdOpen → vdConnect(TCP到VPN)
    → vdHandshake (TLS 1.0 + RC4密钥派生)
    → 发送 CM_MSG_QUERY_RES (VDI协议, Magic "VDI", ResId, TwfId, StartFlag)
    → 接收XML资源信息: HostIp, Port, User, Domain 等
    → VM未就绪 → 轮询queryVDStatus直到VM启动
    → onVDQuerySuccess: → 构建appSettings → 创建RDCController
```

```
SRAP代理 → 远程应用接入:
    → 客户端TCP连接SRAPSrv (端口7172)
    → CSrvWorkerWnd.OnAcceptClientSocket() → 创建CClientSocket
    → HandleMoveConnectPacket() → 验证Magic "SRAP" → 提取连接信息
    → CWorkerFactory.AddTask() → CFactoryThread.CreateWorkerProcess() → 启动SRAPWorker.exe
    → SRAPWorker.conn_accept() → 读取srap_mvcon_info → srap_set_encrypt_info()派生RC4密钥
    → rdp_connect() → sec_connect() → mcs_connect() → iso_connect() → tcp_connect() → RDP服务器
    → 客户端类型检测: KEY_FRAME_MARKER(0x206)
        ├─ NGS客户端: 使用RDP fast-path模式
        └─ 标准RDP客户端: 使用slow-path模式
```

```
Shell侧 → 远程应用启动:
    → 客户端发送 CMT_START_APP (0xF000) → "SfC2Svc"通道
    → CDesktopProxy.OnRdpClientStartRemoteApp() → 提取应用资源ID和参数
    → CreateAndHookStarter() → SfRemoteStarter进程 → 启动目标应用
    → HandleAppStartResult() → 通知客户端(CMSG_APPWINDOW_CREATE)和Agent(SMT_SHELL_APP_START)
    → RemoteAppApiHook/ → Hook Shell Folder和设备重定向API
    → 应用窗口创建: OnAppWinCreate() → CMSG_APPWINDOW_CREATE → "SfS2Cvc"通道
```

**关键组件**:
- `RDPVisitor`: iOS端资源访问器，获取远程应用配置
- `VDesktopQuery`: VDI虚拟桌面查询器(TLS 1.0 + RC4协议)
- `RDCAppController`: iOS端远程应用控制器(tray图标/心跳/鼠标/窗口/登录)
- `SRAPSrv/SRAPWorker`: SRAP代理服务端(连接分发/协议代理)
- `CDesktopProxy`: Shell侧核心类，处理CMT_START_APP启动远程应用
- `RAPP_TSCONNECT_DATA`: 远程应用连接参数结构体
- `WinSBCCommon/ProtoWinSBC.h`: WinSBC远程应用协议定义(WINSBC_REMOTEAPP_INFO, WM_WINSBC_REMOTEAPP_STRART)

---

### 8. 远程应用的音频播放流程

```
iOS客户端 → 音频播放:
    → RDP虚拟通道rdpsnd数据到达
    → rdpsnd_process() 处理音频数据包:
        ├─ SNDC_NEGOTIATE(7): 协商音频格式(PCM/WAVE格式)
        ├─ SNDC_WRITE(2): 音频数据包 → rdpsnd_queue入队
        └─ SNDC_SET_VOLUME: 音量设置
    → rdpsnd_queue管理音频包队列 → rdpsnd_buffer管理采样缓冲区
    → RDCSNDController → sendSoundCompletion:定时回调 → rdpsnd_send_completion()
    → 发送 SNDC_COMPLETION(5) → 服务器 → 流控确认
    → RDInstance.setRDPSoundAcitve/Inacitve 控制播放状态
    → iOS AudioQueue/AudioSession API播放音频
```

```
SRAP代理 → 音频播放透传:
    → RDP服务器发送音频数据 → "rdpsnd"虚拟通道
    → rdp_parser.c: process_server_channel_data() → 按mcs_id识别通道
    → forward_channel_pdu() → 转发到SRAP客户端
    → 过滤器钩子: SPFT_RECV_CHANNEL_OUTPUT_DATA (服务器→客户端)
    → CAPSTYPE_SOUND(0x000C) 能力协商 → 连接时协商音频能力
```

```
Shell侧 → 音频配置:
    → RAPP_TSCONNECT_DATA.AudioConf → 会话建立时传递音频配置
        ├─ bEnable: 是否启用音频
        ├─ bEnableAudioOpt: 是否启用音频优化
        └─ playback: AudioCompressConf (播放压缩配置)
    → 音频播放使用标准RDP音频虚拟通道重定向(非自定义通道)
```

**关键组件**:
- `rdpsnd_process()`: RDP音频通道处理(SNDC_NEGOTIATE/SNDC_WRITE/SNDC_COMPLETION)
- `rdpsnd_queue/rdpsnd_buffer`: 音频包队列和采样缓冲区管理
- `RDCSNDController`: iOS端音频播放控制器
- `AudioConf`: 音频配置结构体(bEnable/bEnableAudioOpt/playback)
- `CAPSTYPE_SOUND`: RDP音频能力集

---

### 9. 远程应用的音频录音流程

```
iOS客户端 → 音频录音:
    → 代码中仅实现音频播放(rdpsnd通道)
    → 未发现rdpsnd_capture或等效的音频录音通道实现
    → bringSound标志仅控制远程声音回放到客户端(播放方向)
    → iOS端不支持麦克风重定向到远程应用
```

```
SRAP代理 → 音频录音透传:
    → 客户端发送音频采集数据 → "rdpsnd"虚拟通道
    → srap_parser.c: process_client_channel_data() → 路由到RDP服务器
    → 过滤器钩子: SPFT_SEND_CHANNEL_INPUT_DATA (客户端→服务器)
    → rdpsnd通道支持双向数据流
```

```
Shell侧 → 音频录音配置:
    → RAPP_TSCONNECT_DATA.AudioConf
        ├─ bEnable: 是否启用音频
        └─ record: AudioCompressConf (录音压缩配置)
    → 音频录音使用标准RDP音频采集虚拟通道
    → Shell侧无自定义录音处理代码，依赖RDP协议原生音频重定向
```

```
教育场景音频(VDEduComn):
    → REG_KEY_DWORD_MIC_TALK_AUDIO = "micTalkAudio"
    → EDU_DEFAULT_MIC_TALK_AUDIO_FLAG = 1
    → 学生麦克风端口: EDU_DEFAULT_STU_MIC_PHONE_LISTEN_PORT = 9089
    → 教师麦克风端口: EDU_DEFAULT_TEA_MIC_PHONE_LISTEN_PORT = 9090
    → REDU_MSG_MIC_TALK_AUDIO_ONOFF: EDU_MIC_TALK_AUDIO_OFF=0 / ON=1
    → redu_AUDIO_CFG: uChannels, uSamplesPerSec, uBitsPerSample
```

**关键组件**:
- `AudioConf.record`: 录音压缩配置(与playback对称)
- `VDEduComn.h`: 教育场景麦克风/对讲音频定义
- RDP标准音频采集虚拟通道: 协议层支持双向，但iOS客户端未实现录音方向

---

### 10. 远程应用的鼠标输入事件处理流程

```
iOS客户端 → 鼠标事件:
    → RDCView触摸事件 → touchesBegan/Moved/Ended
    → RDCController.onOberverEvent:set:rect: → 分发触摸事件
    → 坐标转换 → RDP坐标系
    → RDInstance.sendInput:RDP_INPUT_MOUSE
        ├─ RDP_BUTTON1_DOWN/UP (左键)
        ├─ RDP_BUTTON2_DOWN/UP (右键)
        ├─ RDP_BUTTON3_DOWN/UP (中键)
        └─ MOUSE_FLAG_MOVE (移动)
    → 远程应用特定:
        ├─ RDCAppController.leftRelease:tagCount: → 模拟左键点击
        ├─ RDCAppController.rightRelease:tagCount: → 模拟右键点击
        ├─ RDCAppController.doTapOnTrayWithPoint: → 托盘图标点击
        └─ RDCAppController.sendLostFocusMsg: → CMT_CLIENT_LOSTFOCUS
    → 滚轮: WHEELUP/WHEELDOWN → RDP输入PDU
    → RDCCursorController → updateCursor:/moveCursor: → 光标位置管理
```

```
SRAP代理 → 鼠标事件转发:
    → 客户端发送 RDP_DATA_PDU_INPUT → RDP_INPUT_MOUSE(0x8001)
    → srap_parser.c: process_client_data_pdu() → 解析data_pdu_type
    → forward_data_pdu() → RDP控制器
    → Fast-path鼠标: FASTPATH_INPUT_EVENT_MOUSE(0x1) / MOUSEX(0x2)
    → 鼠标标志: MOUSE_FLAG_MOVE(0x0800), MOUSE_FLAG_BUTTON1/2/3/4/5, MOUSE_FLAG_DOWN(0x8000)
    → sec_send() → mcs_send() → iso_send() → tcp_send() → RDP服务器
```

```
Shell侧 → 鼠标消息处理:
    → 客户端发送 CMSG_MOUSE_POINT → "SfC2Svc"通道
    → MouseMsgProc() 线程 → eMouseMsgThread
    → MouseMsgWNDProc() → WM_APPWIN_MOUSE_POINT_FOR_KEYBOARD
    → IsCurrentPointEditable() → IAccessible(Windows辅助功能API)检测是否可编辑文本字段
    → PostMessage WM_APPWIN_KEYBOARD → 主Shell窗口 (带editable标志)
    → 窗口管理: OnRdpClientWindowMove / OnRdpClientHScroll
    → WinSBC鼠标状态: MOUSE_STATE_NONE/ARROW/SIZENS/SIZEWE/SIZENWSE/SIZENESW
```

**关键组件**:
- `RDCView`: iOS端远程桌面视图，捕获触摸事件
- `RDCCursorController`: 光标位置管理
- `RDCAppController`: 远程应用控制器(模拟鼠标点击/托盘/焦点)
- `MouseMsgProc()`: Shell侧鼠标消息处理线程
- `IsCurrentPointEditable()`: IAccessible检测可编辑区域
- `CMSG_MOUSE_POINT`: 鼠标位置虚拟通道消息
- `MOUSE_FLAG_*`: RDP鼠标事件标志常量

---

### 11. 远程应用的键盘输入事件处理流程

```
iOS客户端 → 键盘事件:
    → EditableTextField(自定义UITextField)捕获iOS键盘事件
    → RDCKeyBoardController.handleKeyCode:keyDown: → iOS keyCode映射到RDP scancode
    → RDCKeyBoardController.sendScancode:flags: → RDInstance.sendScancode:flags: → RDP scancode PDU
    → Unicode/IME输入:
        ├─ sendUnicode: → RDP Unicode字符
        ├─ insertText: → sendUnicodeText: → 批量Unicode文本
        └─ markedText: / unmarkedText → IME组合
    → 远程应用特定:
        ├─ RDCAppController.sendClientSetIMEString: → CMT_IME_SETINPUTSTR → 虚拟通道
        └─ RDCAppController.sendSpecialkey: → CMT_IME_SPECIALKEY → 虚拟通道
    → 特殊组合键:
        ├─ RDInstance.sendCTRLALTDELETE → Ctrl+Alt+Del
        └─ RDInstance.sendWINKEY → Windows键
    → RDCKeyBoardView: 虚拟Fn键工具栏(Ctrl/Alt/Win等)
```

```
SRAP代理 → 键盘事件转发:
    → 客户端发送 RDP_DATA_PDU_INPUT → RDP_INPUT_SCANCODE(4) / RDP_INPUT_VIRTKEY(2)
    → srap_parser.c: process_client_data_pdu() → forward_data_pdu()
    → Fast-path键盘: FASTPATH_INPUT_EVENT_SCANCODE(0x0), UNICODE(0x4)
    → 键盘标志: KBD_FLAG_DOWN(0x4000), KBD_FLAG_UP(0x8000), KBD_FLAG_EXT(0x0100)
    → Fast-path: FASTPATH_INPUT_KBDFLAGS_RELEASE(0x01), EXTENDED(0x02)
    → NumLock/CapsLock/ScrollLock同步: STATE_NUM_LOCK(0x0001)/CAPS_LOCK(0x0002)/SCROLL_LOCK(0x0003)
    → CS_CAPS_STATE能力数据 → 同步锁键状态
```

```
Shell侧 → 键盘消息处理:
    → 客户端发送 CMT_KEYBOARD_MSG (0xF064) → "SfC2Svc"通道
    → CDesktopProxy.OnRdpClientKeyBoardMsg() → 提取虚拟键码
    → 首先尝试: DeliverWndMsgToSpecialWnd("SFTASKSWITCH", WM_REMOTE_APP_KEY_BOARD_VKCODE)
    → 回退: keybd_event() + KEY_BOARD_PRESS标志
    → 移动客户端: CMT_IME_SETINPUTSTR(0xF051) / CMT_IME_SPECIALKEY(0xF052) → IME输入
    → SangforIME/ (8文件) → 输入法编辑器支持
```

**关键组件**:
- `RDCKeyBoardController`: iOS端键盘输入控制器(scancode/Unicode/IME映射)
- `RDCKeyBoardView`: 虚拟键盘工具栏
- `CDesktopProxy.OnRdpClientKeyBoardMsg()`: Shell侧键盘消息处理
- `CMT_KEYBOARD_MSG/CMT_IME_SETINPUTSTR/CMT_IME_SPECIALKEY`: 键盘虚拟通道消息
- `SangforIME/`: Shell侧输入法编辑器模块
- `virtualKeymap/specialCharacterKeymap`: iOS到RDP键码映射表

---

### 12. 远程应用的主通道业务数据流

```
iOS客户端 → SRAP主通道:
    → srap_init() → 创建RC4加密STREAM → 主通道
    → srap_send() → RC4加密数据 → 主通道发送
    → srap_recv() → 主通道接收 → RC4解密 → 返回STREAM
    → rdp_recv() → sec_srap_recv() → srap_recv()
    → rdpver==SRAP_PATH_VERSION → 分发为RDP_PDU_SRAP
    → RDCAppController.appMsgProcess:Stream: → 处理SRAP消息:
        ├─ 窗口创建/销毁/最小化/最大化
        ├─ 位置变化
        ├─ 托盘通知
        ├─ 桌面变化(UAC)
        ├─ 心跳包
        └─ 错误通知
    → sec_srap_out_caps() → 连接协商时填充SRAP能力集
```

```
SRAP代理 → 主通道数据转发:
    → 客户端→服务器 (srap_parser):
        ├─ srap_recv() → 读取SRAP包(可选RC4解密)
        ├─ srap_parser_stream() → 按channel_id和version分发
        │   ├─ 非全局通道 → process_client_channel_data() → forward_channel_pdu()
        │   ├─ SRAP_PATH_VERSION → process_client_srappath_data() (echo/分辨率)
        │   └─ SLOW_PATH_VERSION → process_client_slowpath_data() → process_client_ctl_pdu()
        └─ forward_ctl_pdu() → RDP控制器
    → 服务器→客户端 (rdp_parser):
        ├─ rdp_parser_stream() → ISO→MCS→SEC→RDP解析
        ├─ 位图更新: process_server_update_bitmap_pdu() + 解压+过滤器链
        ├─ 控制PDU: forward_ctl_pdu()
        └─ 通道数据: forward_channel_pdu()
    → 插件过滤器链: call_filters() → SPFT_RECV_*/SPFT_SEND_*
```

```
Shell侧 → 主通道业务数据:
    → RdpRecvThreadProc() → WTSVirtualChannelRead("SfC2Svc") → 解析CHANNEL_MSG_HEADER
    → s_RdpMsgCallTable分发表 → CDesktopProxy.RdpMsgCall()
    → 关键业务消息:
        ├─ CMT_INIT_READY(0x0000) → 初始化就绪通知
        ├─ CMT_APPWINDOW_CREATE(0x0011) → 应用窗口创建
        ├─ CMT_TRAY_NOTIFY(0x0030) → 系统托盘通知
        ├─ CMT_SHELL_HEARTBEAT(0x0060) → 心跳保活
        ├─ CMT_SERVER_VERSION(0x00B0) → 版本交换
        └─ CMT_SET_WORKAREA(0xF001) → 工作区设置
    → RdpSendThreadProc() → WTSVirtualChannelWrite("SfS2Cvc") → 发送到客户端
    → CChannelMsgFilter → CWinChannelMsgFilter/CMobileChannelMsgFilter → 按客户端类型过滤
```

**关键组件**:
- `srap_send()/srap_recv()`: SRAP主通道收发(RC4加密)
- `srap_parser_stream()/rdp_parser_stream()`: SRAP/RDP包解析和分发
- `forward_*_pdu()`: PDU双向转发函数
- `RDCAppController.appMsgProcess:Stream:`: iOS端SRAP消息处理
- `CDesktopProxy`: Shell侧主通道消息分发
- `CHANNEL_MSG_HEADER`: 通道消息头
- `RDPMSGCALLTABLE`: Shell侧消息分发表
- `CChannelMsgFilter`: 通道消息过滤器链

---

### 13. 远程应用的虚拟通道建立流程

```
iOS客户端 → 虚拟通道注册:
    → RDP连接协商 → sec_srap_out_caps() → 客户端注册虚拟通道:
        ├─ "SfS2Cvc" (服务器→客户端控制通道)
        ├─ "SfC2Svc" (客户端→服务器控制通道)
        ├─ "SfS2Clg" (服务器→客户端登录通道)
        ├─ "SfC2Slg" (客户端→服务器登录通道)
        ├─ "SfPrS2C" (打印文件通道)
        ├─ "rdpsnd" (音频通道)
        ├─ "cliprdr" (剪贴板通道)
        └─ EIM通道
    → 服务器响应通道ID → channel_init()创建STREAM → channel_send()传输
    → rdp_recv() → 虚拟通道数据 → 按通道分发:
        ├─ RemoteApp通道 → RDCAppController.appMsgProcess:/appLogonMsgProcess:
        ├─ 音频通道 → rdpsnd_process()
        ├─ 剪贴板通道 → cliprdr_process()
        └─ EIM通道 → EimChannel
```

```
SRAP代理 → 虚拟通道建立:
    → mcs_connect() → MCS_CONNECT_INITIAL PDU携带通道定义
    → sec_process_mcs_data() → 解析:
        ├─ SEC_TAG_SRV_CHANNELS (0x0c03)
        └─ SEC_TAG_CLI_CHANNELS (0xc003)
    → channel_meta_data存储 → vchannel_data条目(name, mcs_id, flags)
    → 最多CHANNEL_MAX_NUM=16个虚拟通道
    → 通道数据路由: process_channel_data() → 匹配mcs_id
    → MCS通道加入: MCS_CJRQ/MCS_CJCF
```

```
Shell侧 → 虚拟通道建立:
    → CDesktopProxy.BuildChannelAndThread() → Init和重连时调用
    → 创建RDPRECVTHREAD → RdpRecvThreadProc()
        └─ WTSVirtualChannelOpen(WTS_CURRENT_SERVER, WTS_CURRENT_SESSION, "SfC2Svc")
    → 创建RDPSENDTHREAD → RdpSendThreadProc()
        └─ WTSVirtualChannelOpen(..., "SfS2Cvc")
    → 打印文件通道: WTSVirtualChannelOpen(..., "SfPrS2C") (RemoteAppPrintFileHandler.cpp)
    → 登录通道: "SfS2Clg"/"SfC2Slg" (SfGina/SfCredential)
    → 重连时: RebuildVirtualChannel() → 关闭重开通道 → NotifyClientReadyMsg(TRUE)
```

**关键组件**:
- `CHANNELNAME_SERVER2CLIENT/SfS2Cvc`: 服务器→客户端控制通道
- `CHANNELNAME_CLIENT2SERVER/SfC2Svc`: 客户端→服务器控制通道
- `vchannel_data`: 虚拟通道元数据(name[8], mcs_id, compress_type, priority, flags)
- `channel_meta_data`: 通道集合(channels[16], num)
- `SEC_TAG_SRV_CHANNELS/CLI_CHANNELS`: RDP MCS通道标签
- `WTSVirtualChannelOpen/Read/Write/Close`: Windows RDP虚拟通道API
- `BuildChannelAndThread()/RebuildVirtualChannel()`: Shell侧通道建立/重建

---

### 14. 远程应用的分辨率同步流程

```
iOS客户端 → 分辨率同步:
    → 初始分辨率: RDInstance.setScreenWidth:/setScreenHeight: → 基于connectionSettings或getScreensize:
    → RDCController+Session.adjustView → 重算屏幕尺寸 → rdpscreenWidth/rdpscreenHeight
    → 屏幕旋转 (RDCController+Rotate):
        ├─ willRotateToInterfaceOrientation: → 保存状态
        └─ didRotateFromInterfaceOrientation: → 计算新分辨率
            ├─ SRAP模式: srap_send_resolution(conn, width, height) → 发送新分辨率到服务器
            └─ 标准RDP: RDInstance.setResolution: → RDP显示更新PDU
    → RDCAppController:
        ├─ willRotateToInterfaceOrientation: → 远程应用旋转处理
        ├─ didRotateFromInterfaceOrientation: → 应用新分辨率
        └─ setRemoteWorkarea → CMT_SET_WORKAREA → 更新服务器工作区
```

```
SRAP代理 → 分辨率同步:
    → 客户端发送 PT_SET_RESOLUTION_REQ(0x09) → SRAP数据PDU
    → srap_parser_stream() → process_client_srappath_data() → process_client_set_resolution_pdu()
    → 提取width和height
    → 更新SRAP连接数据: srap_data->rdp_data.width/height
    → peer->set_settings(STREAM_CTL_SET_WIDTH/HEIGHT)
    → peer->reconnect() → 重新建立RDP连接(使用新分辨率)
        └─ rdp_disconnect() → rdp_connect() 新尺寸
    → 返回 PT_SET_RESOLUTION_ACK(0x0a) → 客户端
```

```
Shell侧 → 分辨率同步:
    → Shell启动: SetCurProcessDpiAwareness(PROC_PER_MONITOR_DPI_AWARE)
    → GetDisplayDevicesDpi() → EnumDisplayMonitors
    → 客户端分辨率变化: CMT_SET_WORKAREA(0xF001) → 新工作区rect
    → CDesktopProxy.OnRdpClientSetWorkarea() → DoSetWorkarea() → 应用工作区变化
    → CDesktopProxy.GetScreenPosition() → 计算屏幕边界用于窗口管理
    → 服务器通知: CMT_WINDOW_SCREEN_CHANGE(0x00C7) → 客户端
```

**关键组件**:
- `srap_send_resolution()`: iOS端SRAP分辨率发送命令
- `RDInstance.setResolution:`: 标准RDP显示更新
- `process_client_set_resolution_pdu()`: SRAP代理分辨率变更处理(触发RDP重连)
- `CDesktopProxy.OnRdpClientSetWorkarea()`: Shell侧工作区设置
- `CMT_SET_WORKAREA/CMT_WINDOW_SCREEN_CHANGE`: 分辨率/工作区虚拟通道消息
- `rdpscreenWidth/rdpscreenHeight`: iOS端远程桌面尺寸

---

### 15. 远程应用的DPI同步流程

```
iOS客户端 → DPI同步:
    → DPI通过分辨率和屏幕尺寸配置隐式处理
    → RemoteRcScreenSizeViewController → 用户选择屏幕尺寸预设(映射到DPI)
    → SettingInfo存储屏幕尺寸配置
    → RDCController+Session → 设置映射到rdpscreenWidth/rdpscreenHeight
    → 自动适配模式:
        ├─ AUTO_ADJUST_WIDTH/HEIGHT (1024x768)
        ├─ AUTO_ADJUST_MIN_WIDTH/HEIGHT (800x600)
        └─ AUTO_ADJUST_MAX_WIDTH/HEIGHT (1920x1080)
    → 有效DPI = 所选分辨率 / 设备物理屏幕尺寸
    → 无独立DPI字段在协议中 → 分辨率同步(流程14)隐式处理DPI
```

```
SRAP代理 → DPI同步:
    → process_caps_data() / process_logon_data() → 连接初始化时
    → KEY_COLOR_DEPTH(0x205) → 设置协商的颜色深度
    → CAPSTYPE_BITMAP(0x0002) + CAPSTYPE_GENERAL(0x0001) → 协商支持深度
    → 支持深度: UD_24BPP_SUPPORT(0x0001) / 16BPP(0x0002) / 15BPP(0x0004) / 32BPP(0x0008)
    → rdp_capability_settings.finalColorDepth → 确定最终深度
    → rdp_stack_data.server_depth → 服务器颜色深度
```

```
Shell侧 → DPI同步:
    → Shell启动: SetProcessDpiAwareness(PROCESS_PER_MONITOR_DPI_AWARE)
    → 回退链: 先尝试Shcore.dll的SetProcessDpiAwareness → 再User32.dll的SetProcessDPIAware(Win7兼容)
    → MonitorDpiEnumProc() → GetDpiForMonitor(hMonitor, MDT_EFFECTIVE_DPI, &dpi_x, &dpi_y)
    → 计算scale = dpi_x / DPI_TO_LOGICPIX_RATE(0.96)，最小DPI_PERCENT_NUMBER(100)
    → MONITORS_DPI_DATA → 每个显示器的DPI缩放值
    → 水印进程也调用SetProcessDpiAwareness_Dyn → 确保DPI正确渲染
    → SDX客户端: RAPP_TSCONNECT_DATA携带MONITORS_DPI_DATA
```

**关键组件**:
- `MONITORS_DPI_DATA`: 每显示器DPI数据结构
- `monitor_dpi`: 显示器DPI结构(dpi_x/dpi_y/scale)
- `GetDpiForMonitor()`: Windows API获取有效DPI
- `SetProcessDpiAwareness()`: 设置进程DPI感知级别
- `DPI_TO_LOGICPIX_RATE(0.96)`: DPI到逻辑像素转换率
- `rdp_capability_settings.finalColorDepth`: SRAP端最终颜色深度
- `RemoteRcScreenSizeViewController`: iOS端屏幕尺寸/DPI预设选择

---

### 16. 远程应用的会话水印刷新流程

```
iOS客户端 → 水印:
    → iOS EasyConn客户端未实现会话水印功能
    → 搜索"watermark"/"WaterMark"/"water_mark"无结果
    → 水印渲染在服务器侧(RDP/SRAP主机)处理
```

```
SRAP代理 → 水印:
    → 插件过滤器链实现水印
    → SPFT_EX_BITMAP_DATA(90) 过滤器 → 位图更新叠加水印
    → 插件通过register_data_filter()注册 → 拦截位图数据
    → CALL_EX_BITMAP_FILTER() → 调用过滤器链 → 叠加水印到位图
    → 水印配置变化时: SPFT_EX_DEBUG_CMD(92) → CALL_DEBUG_CMD_FILTER() → 触发水印重绘
    → 重连后: CALL_AFTER_RECONNECT_FILTER() → 重新应用水印
```

```
Shell侧 → 水印刷新:
    → Agent发送用户策略XML → 包含<WaterMark>节点
        ├─ WaterMarkSettings, WaterMarkContent
        ├─ WaterMarkColor, WaterMarkFonttype
        ├─ WaterMarkTypeFace, WaterMarkTran
        ├─ WaterMarkSlope, WaterMarkUserName
        └─ WaterMarkSettingInfo结构体
    → Shell_SetUserPolicy() → GetWaterMarkInfoFromXml() → 填充g_dwaterMarkInfo(WATERMARK_INFO)
    → CreateWaterMark() → 启动WinserverWaterMark.exe子进程
        └─ 命令行: /setting:1 /typeface:27 /font:... /tran:45 /slope:45 /color:FFF000 /content:... /username:...
    → WinserverWaterMark进程:
        ├─ SetProcessDpiAwareness_Dyn(PROCESS_PER_MONITOR_DPI_AWARE)
        ├─ CreateWindow(WS_POPUP, WS_EX_LAYERED|WS_EX_TRANSPARENT|WS_EX_TOPMOST|WS_EX_TOOLWINDOW)
        ├─ waterMark.Create() → GDI+渲染
        │   ├─ DrawSingleWaterMark() / DrawMultiWaterMark()
        │   └─ CalcWaterMarkSize() → 枚举所有显示器
        ├─ 1秒定时器(TID_TOPMOST/REDRAW_TIME) → 保持窗口置顶
        └─ WM_UPDATESCREEN(WM_USER+3) → CalcWaterMarkSize() → 多显示器场景重算
    → MonitorWaterMarkProcThread() → 监控水印进程 → 退出时重建CreateWaterMark()
```

**关键组件**:
- `WATERMARK_INFO/WaterMarkSettingInfo`: 水印配置结构体
- `CreateWaterMark()`: Shell侧水印进程启动
- `WinserverWaterMark.exe`: 水印渲染进程(GDI+)
- `waterMark.Create()/DrawSingleWaterMark()/DrawMultiWaterMark()`: 水印绘制
- `MonitorWaterMarkProcThread()`: 水印进程监控和自动重建
- `SPFT_EX_BITMAP_DATA`: SRAP代理位图数据过滤器(水印叠加)
- `g_dwaterMarkInfo`: 全局水印配置

---

### 17. 远程应用的单点登录(SSO)流程

```
iOS客户端 → SSO:
    → DataController.getSsoInfo → HTTPS GET /por/perssoinfo.csp → 获取SSO配置XML
    → SsoConfViewController → 显示SSO资源列表(ssoRcList)
    → SsoEditViewController → 编辑SSO条目
    → 保存变更: HTTPS POST /por/chgSsoInfo.csp
    → 连接远程应用时SSO凭据传递:
        ├─ CMSG_START_APP_V1: szTwfId字段携带TWFID用于SSO认证
        └─ RAPP_SESSION_OPTIONS_V1/V2: SESSION_OPTION_TWFID标志 → twfid有效
    → RDCAppController.sendKeepTimeMsg + sendSessionConfigOKMsg → 最终确定SSO会话选项
```

```
SRAP代理 → SSO:
    → 客户端发送 CS_LOGON_LOGON → 包含用户凭据
    → process_logon_data() → 填充rdp_logon_info
        ├─ logonDomain, logonUsername, logonPassword
        ├─ RDP_LOGON_AUTO(0x0008) → 自动登录标志
        └─ logonOnlyKey(8字节) → SSO ticket/密钥
    → sec_process_mcs_data() → SEC_TAG_CLI_INFO(0xc001) → 发送登录凭据
    → SEC_TAG_CLI_PROXY_INFO(0xc00f) → 代理认证信息
    → RDP服务器使用提供凭据自动认证
```

```
Shell侧 → SSO单点登录:
    → VDC发送 AMT_SSO_CONFIG(0x0055) + ssl_rc_config_sso → Agent
    → Agent转发到Shell: SMT_AGENT_FILEMSG → SMSG_AGENT_SSOMSG → OnDealAgentRCMsg()
    → Shell RC4解密凭据:
        ├─ RC4_setup(&rx, TS_AGENT_TRANS_KEY) → "sangforssl!@$#%^*&$%"
        ├─ RC4_crypt(&rx, psso->LoginUserName, MAX_SSO_USER_SIZE)
        └─ RC4_crypt(&rx, psso->LoginPassword, MAX_SSO_PSW_SIZE)
    → DealSSOUserPwd() → 打开共享内存SHELL_CONFIG_SHARE("ShellSSOConfig")
        └─ 互斥锁: SHELL_SSO_MUTEX("ShellSSOMutex")
    → SetSSOUserPwd() → 写入SSOUSERPWD条目(按资源ID uRcid索引)
    → Shell发送SMT_SHELL_SSO_CONFIRM → Agent确认SSO配置完成
    → CSSOManager.RemoteAppSSORun() → 监控CS进程需要自动登录
    → CCSProcessMonitor → 监视CS进程生命周期
    → EnableSSO.exe → Shell启动时执行 → 启用IE BHO(浏览器辅助对象)用于SSO
    → RemoteAppSSO/ (~30文件) → IE8+ BHO实现 → 自动填充凭据
```

**关键组件**:
- `ssl_rc_config_sso`: VDC到Agent的SSO配置结构体
- `TS_AGENT_TRANS_KEY`: SSO凭据RC4加密密钥("sangforssl!@$#%^*&$%")
- `SSOUSERPWD/SSO_SHM_HEADER`: SSO共享内存结构(用户名/密码按资源ID索引)
- `CSSOManager`: Shell侧CS客户端资源自动登录管理器
- `EnableSSO.exe`: IE BHO启用工具
- `RemoteAppSSO/`: IE浏览器辅助对象(BHO)实现自动填充凭据
- `RAPP_SESSION_OPTIONS`: 远程应用会话选项(含twfid字段)
- `CMSG_START_APP`: 启动应用消息(含szTwfId)
- `SEC_TAG_CLI_INFO/CLI_PROXY_INFO`: RDP安全层登录标签


## 模块依赖关系图

```
┌──────────────────────────────────────────────────────────────────────────┐
│                         EasyConn iOS App (主应用)                          │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌───────────────┐  │
│  │  Controllers │  │   Desktop    │  │   Service    │  │     Utils     │  │
│  │  (界面控制)   │  │  (远程桌面)   │  │  (服务层)    │  │   (工具类)    │  │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘  └───────────────┘  │
└─────────┼────────────────┼────────────────┼──────────────────────────────┘
          │                │                │
          ▼                ▼                ▼
┌──────────────────────────────────────────────────────────────────────────┐
│                              Service Layer                                │
│  ┌─────────────┐  ┌─────────────────┐  ┌───────────────┐  ┌───────────┐  │
│  │ Auth认证服务 │  │ Line线路服务    │  │ Resource资源   │  │ Config配置 │  │
│  │ (Auth/...)  │  │ (LineHandler)   │  │ (ResourceMgr) │  │ (Setting) │  │
│  └──────┬──────┘  └────────┬────────┘  └───────┬───────┘  └─────┬─────┘  │
└─────────┼──────────────────┼───────────────────┼─────────────────┼───────┘
          │                  │                   │                 │
          ▼                  ▼                   ▼                 ▼
┌──────────────────────────────────────────────────────────────────────────┐
│                           Desktop Layer (远程桌面)                         │
│  ┌─────────────────────────────────────────────────────────────────────┐  │
│  │                      RDCController (会话控制器)                       │  │
│  └──────────────────────────────┬──────────────────────────────────────┘  │
│                                 │                                          │
│  ┌──────────────────────────────┼──────────────────────────────────────┐  │
│  │                    rdesktop (RDP协议核心)                             │  │
│  │  ┌─────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────┐  │  │
│  │  │  tcp.m      │  │   rdp.m      │  │   secure.m   │  │ orders.m │  │  │
│  │  │ (TCP连接)   │  │ (RDP协议)    │  │  (安全层)    │  │(图像指令)│  │  │
│  │  └─────────────┘  └──────────────┘  └──────────────┘  └──────────┘  │  │
│  └──────────────────────────────────────────────────────────────────────┘  │
│                                 │                                          │
│  ┌──────────────────────────────┼──────────────────────────────────────┐  │
│  │                        Channels (虚拟通道)                            │  │
│  │  ┌──────────┐  ┌───────────┐  ┌──────────┐  ┌──────────────────┐    │  │
│  │  │ rdpclip  │  │  rdpsnd   │  │   eim    │  │    RemoteApp    │    │  │
│  │  │ (剪切板) │  │  (音频)   │  │ (即时通讯)│  │    (远程应用)   │    │  │
│  │  └──────────┘  └───────────┘  └──────────┘  └──────────────────┘    │  │
│  └──────────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────────┘
          │                  │                   │
          ▼                  ▼                   ▼
┌──────────────────────────────────────────────────────────────────────────┐
│                           Network & Storage Layer                          │
│  ┌──────────────┐  ┌────────────────┐  ┌────────────────┐  ┌───────────┐  │
│  │  HttpRequest │  │   OpenSslVpn   │  │   EasyFile     │  │  Logger   │  │
│  │  (HTTP请求)  │  │   (SSL VPN)    │  │  (文件管理)    │  │  (日志)   │  │
│  └──────────────┘  └────────────────┘  └────────────────┘  └───────────┘  │
└──────────────────────────────────────────────────────────────────────────┘
```

## 日志文件

所有日志文件默认存放在应用沙盒 Documents 目录下的 App Group 共享存储：

| 日志文件 | 说明 | 格式 |
|---------|------|------|
| EasyConn.log | 主日志文件，记录所有模块日志 | "时间 模块名: 日志内容" |
| EasyConn.bak.log | 日志备份文件 | 同上 |
| Crash.log | 崩溃日志文件 | 崩溃堆栈信息 |
| L3VPN.log | L3VPN模块日志 | "时间 模块名: 日志内容" |
| L3VPN.bak.log | L3VPN日志备份 | 同上 |

**日志模块定义**（Logger.h）：
- MODULE_RESOURCE: 资源模块
- MODULE_CONFIGURATION: 配置模块
- MODULE_TIMEQUERY: TimeQuery模块
- MODULE_LINE: 选路模块
- MODULE_AUTH: 认证模块
- MODULE_SETTINGS: 设置模块
- MODULE_REMOTE_DESKTOP: 远程桌面模块
- MODULE_REMOTE_APP: 远程应用模块
- MODULE_ABOUT: 关于模块
- MODULE_SERVICE_STATUS: 服务状态模块
- MODULE_NETWORK: 网络模块
- MODULE_COMMON: 公共通用模块
- MODULE_LOGOUT: 注销模块
- MODULE_SRAP: SRAP模块
- MODULE_OPENSSL: OpenSSL模块
- MODULE_EASYFILE: EasyFile模块
- MODULE_EIM: EIM模块
- MODULE_DATABASE: 数据库模块
- MODULE_L3VPN: L3VPN模块
- MODULE_AUTHOR: 授权模块
- MODULE_MESSAGEMANAGER: 消息传递模块
- MODULE_SHAREDLOGIN: aWork共享登录模块

## 技术栈

- **编程语言**: Objective-C, Objective-C++, C
- **UI框架**: UIKit (iOS原生框架)
- **网络框架**: ASIHTTPRequest (第三方HTTP库)
- **图像加载**: SDWebImage (异步图片加载)
- **XML解析**: TBXML (高性能XML解析)
- **正则表达式**: RegexKitLite
- **压缩解压**: ZipArchive
- **安全加密**: OpenSSL, EMM加密库
- **协议**: RDP (远程桌面协议), SRAP (远程应用协议), SSL VPN
- **音频**: AudioToolbox (远程音频播放)
- **存储**: NSUserDefaults, Plist文件存储, Keychain (敏感信息)
- **应用扩展**: PacketTunnel (VPN隧道扩展)

## 项目结构

```
EasyConn/
├── Classes/                          # 主代码目录
│   ├── Categories/                   # 分类扩展
│   │   ├── NSData+Base64            # Base64编解码
│   │   ├── NSString+Helpers         # 字符串工具
│   │   ├── UIDevice+Hardware        # 设备信息
│   │   └── UIImage+blur             # 图片模糊效果
│   ├── Controllers/                  # 控制器目录
│   │   ├── Auth/                    # 认证界面控制器
│   │   │   ├── AuthViewControllerBase        # 认证基类
│   │   │   ├── LoginPswViewController        # 密码登录
│   │   │   ├── LoginCertViewController       # 证书登录
│   │   │   ├── LoginSmsViewController        # 短信认证
│   │   │   ├── LoginTokenViewController      # 令牌认证
│   │   │   ├── LoginRadiusViewController     # Radius认证
│   │   │   ├── LoginHardIDViewController     # 硬件ID认证
│   │   │   └── LoginTotpViewController       # TOTP认证
│   │   ├── Resource/                 # 资源界面控制器
│   │   │   ├── RcListViewController          # 资源列表
│   │   │   ├── RcGrpViewController           # 资源分组
│   │   │   └── AppListViewController         # 应用列表
│   │   ├── Setting/                  # 设置界面控制器
│   │   │   ├── SettingViewController         # 设置主页
│   │   │   ├── RemoteRcConfViewController     # 远程桌面配置
│   │   │   └── PasswdEditViewController      # 密码修改
│   │   ├── Disclaimer/               # 免责声明
│   │   ├── EasyFile/                 # 文件管理
│   │   ├── Line/                     # 线路选择
│   │   ├── ShareLogin/               # 共享登录
│   │   └── Other/                    # 其他界面
│   ├── Desktop/                      # 远程桌面模块
│   │   ├── Session/                  # 会话管理
│   │   │   ├── RDCController                 # 远程桌面控制器
│   │   │   ├── RDCView                       # 桌面显示视图
│   │   │   ├── RDInstance                    # 会话实例管理
│   │   │   └── RDCScrollView                 # 滚动视图
│   │   ├── Toolbar/                  # 工具栏
│   │   │   ├── RDCToolbarController           # 工具栏控制器
│   │   │   ├── RDCKeyBoardController          # 键盘控制器
│   │   │   ├── RDCKeyboard                    # 虚拟键盘
│   │   │   └── RDCCursorController            # 光标控制器
│   │   ├── rdesktop/                 # RDP协议核心
│   │   │   ├── rdesktop.m                     # RDP主模块
│   │   │   ├── rdp.m                          # RDP协议
│   │   │   ├── tcp.m                          # TCP连接
│   │   │   ├── secure.m                       # 安全层
│   │   │   ├── orders.m                       # 图像指令
│   │   │   ├── bitmap.c                       # 位图处理
│   │   │   ├── cache.c                        # 缓存
│   │   │   ├── mppc.c                         # 压缩
│   │   │   ├── OpenSslVpn.m                   # SSL VPN
│   │   │   └── Vpn.m                          # VPN管理
│   │   └── Channels/                 # 虚拟通道
│   │       ├── rdpclip/               # 剪切板通道
│   │       ├── rdpsnd/                # 音频通道
│   │       ├── eim/                   # 即时通讯通道
│   │       └── RemoteApp/            # 远程应用通道
│   │           ├── RDCAppController            # 远程应用控制器
│   │           ├── srap.m                      # SRAP协议
│   │           └── secsrap.m                   # 安全SRAP
│   ├── Service/                       # 服务层
│   │   ├── Auth/                      # 认证服务
│   │   │   ├── Authentication                  # 认证基类
│   │   │   ├── PasswordAuth                   # 密码认证
│   │   │   ├── CertAuth                        # 证书认证
│   │   │   ├── SmsAuth                         # 短信认证
│   │   │   ├── TokenAuth                       # 令牌认证
│   │   │   ├── RadiusAuth                      # Radius认证
│   │   │   ├── HardIDAuth                      # 硬件ID认证
│   │   │   └── TotpAuth                        # TOTP认证
│   │   ├── Configuration/             # 配置服务
│   │   │   ├── SettingManager                  # 设置管理
│   │   │   ├── SettingInfo                     # 设置信息模型
│   │   │   ├── SystemConfiguration             # 系统配置
│   │   │   ├── SystemResource                  # 系统资源
│   │   │   └── VpnInfo                         # VPN信息
│   │   ├── Line/                      # 线路服务
│   │   │   ├── LineHandler                     # 线路处理基类
│   │   │   ├── SingleLineHandler               # 单线路处理
│   │   │   ├── MultiLineHandler                # 多线路处理
│   │   │   └── WebAgentHandler                  # WebAgent处理
│   │   ├── Resource/                  # 资源服务
│   │   │   ├── ResourceManager                 # 资源管理
│   │   │   ├── ResourceVisitor                 # 资源访问
│   │   │   └── WebVisitor                      # Web资源访问
│   │   ├── EasyFile/                  # 文件服务
│   │   │   ├── EasyFileManager                 # 文件管理器
│   │   │   ├── TransferFM                      # 传输管理
│   │   │   ├── LocalFM                         # 本地文件
│   │   │   └── CloudFM                         # 云端文件
│   │   ├── Manager/                   # 服务管理
│   │   │   └── ServiceManager                  # 服务生命周期
│   │   ├── TimeQuery/                 # 时间查询
│   │   │   ├── TimeQuery                        # 时间同步
│   │   │   └── VpnLineMonitor                   # 线路监控
│   │   ├── Data/                      # 数据控制
│   │   └── State/                     # 状态信息
│   └── Utils/                         # 工具类
│       ├── Logger/                    # 日志模块
│       │   └── Logger                          # 日志记录器
│       ├── Network/                  # 网络工具
│       │   ├── HttpRequest                     # HTTP请求
│       │   ├── IPV6                            # IPv6处理
│       │   └── FormatTransfer                   # 格式转换
│       ├── UI/                        # UI组件
│       │   ├── ProgressHUD                     # 进度提示
│       │   ├── MBProgressHUD                   # 进度条
│       │   ├── KxMenu                          # 弹出菜单
│       │   ├── CheckBox                        # 复选框
│       │   └── HMSegmentedControl              # 分段控件
│       ├── Device/                    # 设备相关
│       │   ├── CDeviceSupport                   # 设备支持
│       │   └── SSKeychain                       # 钥匙串
│       ├── Xml/                       # XML解析
│       ├── SHA/                        # SHA校验
│       ├── MinDeflate/                 # 压缩解压
│       ├── Detect/                     # 消息检测
│       ├── Gesture/                    # 手势处理
│       └── keyboard/                   # 键盘工具
├── Resources/                         # 资源文件
│   ├── images/                        # 图片资源
│   ├── config/                        # 配置文件
│   ├── disclaimer_zh.html            # 中文免责声明
│   ├── disclaimer_en.html            # 英文免责声明
│   └── *.xib                         # 界面布局文件
├── Other Sources/                     # 第三方库
│   ├── ASIHTTPRequest/               # HTTP请求库
│   ├── SDWebImage/                   # 图片加载库
│   ├── TBXML/                        # XML解析库
│   ├── RegexKitLite/                 # 正则表达式库
│   └── ZipArchive/                   # 压缩解压库
├── include/                           # 头文件
│   ├── curl/                          # libcurl头文件
│   └── emmcrypto/                     # EMM加密头文件
├── lib/                               # 静态库
├── PacketTunnel/                      # VPN隧道扩展
├── EasyConn.xcodeproj/               # Xcode工程文件
├── main.m                             # 应用入口
├── EasyConnAppDelegate.h/m           # 应用代理
├── EasyConn-Info.plist               # 应用配置
└── emm_pubkey_svpn.enc.key           # EMM公钥