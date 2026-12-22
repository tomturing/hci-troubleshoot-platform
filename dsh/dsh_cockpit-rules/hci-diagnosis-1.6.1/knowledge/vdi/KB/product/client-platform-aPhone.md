# VDI Android 客户端 - 模块与功能分析

> 本文档梳理 VDIClient/Android/app 目录下的所有模块、功能点、核心数据流、日志文件及技术栈。

## 项目简介

VDIClient是深信服桌面虚拟化（VDI）产品的android移动端客户端，采用 Java + C/C++ 混合开发模式，支持远程桌面（TGS/NGS 协议）、远程应用（RAPP）、USB 重定向、多媒体重定向等核心功能。项目通过 JNI 调用底层 Native 库实现 SPICE/NGS/TGS 协议的远程桌面连接。

## 模块列表

### 编译输出产物

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|---------|----------|----------|--------------|--------------|
| VDIClient | VDIClient.apk / VDIClientPhone.apk / VDIClientTablet.apk | Android 应用主程序包 | `<终端代码路径>/VDIClient/Android/app` | logcat.txt  |
| tgs | libatgs | TGS协议库，基于SPICE 协议客户端实现，包含显示通道、输入通道、音频通道、USB 重定向、剪贴板等完整实现 | `<终端代码路径>/VDIClient/Android/app/jni/spice/src/` | logcat.txt  |
| ngs | libngs | NGS 协议库，基于 FreeRDP 实现 SRAP 远程应用协议，支持视频编码、网络连接 | `<终端代码路径>/VDIClient/Android/app/jni/cross-platform/ngs/libngs/` | logcat.txt  |
| sgax | libsgax | 是深信服的3D图像处理协议，对接3D虚拟机，处理远程桌面图像解码和Surface渲染 | `<终端代码路径>/VDIClient/Android/app/jni/sgax/` | logcat.txt  |
| aecbase | libaecbase | EasyConnect基础库，提供日志、锁、内存池、数据通道等基础功能 | `<终端代码路径>/VDIClient/Android/app/jni/common/` | logcat.txt  |
| angs | libangs | NGS协议调用库，支持RDP/NGS协议的远程连接 | `<终端代码路径>/VDIClient/Android/app/jni/rdp/` | logcat.txt  |
| mix264clnt | libmix264clnt | TGS协议的HEDC显示协议客户端，负责H.264 解码、plz解码、图像缓冲管理，客户端（mix264） | `<终端代码路径>/VDIClient/Android/app/jni/cross-platform/contrib/android/mix264_clnt/` | logcat.txt  |
| netdetectlog | libnetdetectlog.so | 网络检测日志库，记录网络状态信息 | `<终端代码路径>/VDIClient/Android/app/jni/spice/src/plugins/netdetect/` | logcat.txt  |
| tgsdvc | libtgsdvc.so | TGS协议的动态虚拟通道库 | `<终端代码路径>/VDIClient/Android/app/jni/cross-platform/spice/libspice_dvc/` | logcat.txt  |
| tvcmmr | libtvcmmr.so | TGS协议的多媒体重定向（MMR）通道库 | `<终端代码路径>/VDIClient/Android/app/jni/cross-platform/spice/libspice_nvc/mmr/` | logcat.txt  |
| tvcmmfr | libtvcmmfr.so | TGS协议的Flash 多媒体重定向（MMFR）通道库 | `<终端代码路径>/VDIClient/Android/app/jni/cross-platform/spice/libspice_nvc/mmfr/` | logcat.txt  |
| tvcdr | libtvcdr.so | 驱TGS协议的动重定向通道库 | `<终端代码路径>/VDIClient/Android/app/jni/cross-platform/spice/libspice_nvc/rdpdr/` | logcat.txt  |
| tgsusbtray | libtgsusbtray.so | TGS协议的USB 托盘重定向通道库 | `<终端代码路径>/VDIClient/Android/app/jni/cross-platform/spice/libspice_nvc/usbtray/` | logcat.txt  |
| rvlprinter | librvlprinter.so | 打印机重定向库 | `<终端代码路径>/VDIClient/Android/app/jni/cross-platform/spice/librvlprinter/` | logcat.txt  |
| tokenbucket | libtokenbucket | 令牌桶限流库 | `<终端代码路径>/VDIClient/Android/app/jni/cross-platform/contrib/android/token_bucket/` | logcat.txt  |
| sdt | libsdt.so | 安全udp的传输库 | `<终端代码路径>/VDIClient/Android/app/jni/external/sangfor/sdt/` | logcat.txt  |


## 功能列表

### 核心业务功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|---------|---------|---------|
| 远程桌面连接 | TgsConn/NgsConn | 支持 TGS/NGS 协议的远程桌面连接，实现图像传输、输入事件同步 | libatgs/libangs |
| 远程应用发布 | RappTray/RappComVChannel | 远程应用（RAPP）的发布、启动、托盘管理 | libatgs, libangs |
| 认证登录 | AuthActivity | 支持用户名密码、证书、SSO 等多种认证方式 | CSAgent/VDC |
| 资源列表管理 | RcNavActivity | 显示可访问的桌面/应用资源列表，支持列表/图标视图 | DataManager |
| 会话管理 | RdpSession/RdpManager | 管理远程桌面会话的创建、连接、断开、重连 | TgsConn/NgsConn |

### 数据通道功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|---------|---------|---------|
| 显示通道 | DisplayChannel | 远程桌面图像渲染，支持 MJPEG/GLZ/H.264 编码 | libatgs, libmix264clnt |
| 输入通道 | InputsChannel | 键盘、鼠标、触摸事件传输 | libatgs |
| 音频播放 | SoundVChannel/SoundPlayer | 远程音频播放，支持多种音频格式 | libatgs, libasound |
| 音频录制 | AudinVChannel/AudinRecorder | 本地音频录制并传输到远端 | libatgs |
| 剪贴板同步 | ClipboardVChannel | 双向剪贴板内容同步 | libatgs |
| USB 重定向 | USBDeviceVChannel/UsbTrayVChannel | USB 设备重定向到虚拟机 | libusbkey, libtgsusbtray |
| 多媒体重定向 | TsmfVChannel | 视频/音频流重定向播放 | libtvcmmr |
| Flash 重定向 | MmfrVChannel | Flash 内容重定向 | libtvcmmfr |
| 文件系统重定向 | FileSystemVChannel | 文件共享和传输 | libtvcdr |
| 打印机重定向 | PrinterVChannel | 远程打印功能 | librvlprinter |
| USB Key 重定向 | DkeyVChannel | USB Key 安全认证设备重定向 | libusbkey |

### 系统功能

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 |
|---------|---------|---------|---------|
| 系统托盘 | FloatMenu/VdiMenu | 悬浮菜单，快捷操作入口 | FloatWindow |
| 设置管理 | SettingManager/SettingNavActivity | 客户端配置管理，包括登录、显示、声音等设置 | SharedPreferences |
| 证书管理 | CertManageActivity/ImportCertActivity | 客户端证书导入和管理 | KeyStore |
| 日志管理 | Log/BugReportLog | 日志记录、崩溃收集、日志打包上传 | libaecbase |
| 网络检测 | NetDetectManager/TCAgentProxy | 网络状态检测和上报 | libnetdetectlog |
| 自动化测试 | AutoTest | 自动化测试框架支持 | libautotest |

---

## 核心数据流

### 1. VDC连接建立流程

```
用户输入VDC地址 → SvpnActivity::验证地址有效性
    → HttpConnect::请求VDC /por/login_auth.csp 获取认证方式
    → Authentication::create(认证类型) 创建认证对象
    → Authentication::preAuth() 前认证流程（获取Cookie/TWFID）
    → Authentication::commitAuth() 提交认证
    → 认证成功 → CsService::建立VPN隧道
    → TCAgentSocket::与终端Agent建立通讯
    → TCAgentProxy::发送HelloRequest
    → TCAgentProxy::接收HelloReply → 获取终端信息
    → CsService::通知上层连接成功
```

**关键组件**:
- `SvpnActivity`: VPN登录入口Activity
- `Authentication`: 认证基类，支持密码/证书/短信/令牌/硬件特征码/Google动态令牌等
- `HttpConnect`: HTTP请求工具，负责与VDC的HTTP通信
- `CsService`: VPN连接服务，管理VPN隧道生命周期
- `TCAgentProxy`: 终端Agent代理，AIDL接口通信
- `TCAgentSocket`: 与终端Agent的Socket通信

---

### 2. 用户登录认证流程

```
AuthActivity::显示登录界面 → 用户输入用户名/密码
    → Authentication::create(AUTH_PASSWORD) → PasswordAuth
    → PasswordAuth::commitAuth() → 构造POST请求
    → HttpConnect::POST /por/login_auth.csp
        参数: svpn_name=用户名, svpn_password=密码
    → XmlReader::解析VDC返回的XML
    → 判断Result字段:
        ├─ RESULT_OK(1) → 认证成功，进入资源列表
        ├─ RESULT_NEXT(2) → 需要下一认证
        │   → Authentication::create(NextAuth) 创建下一认证
        │   → 递归执行认证流程
        ├─ RESULT_FAILED(0) → 认证失败，显示错误
        └─ RESULT_NETWORK_ERROR(-1) → 网络错误
    → 多因素认证链: 密码 → 短信/令牌/证书/GoogleAuth → 完成
```

**关键组件**:
- `PasswordAuth`: 密码认证实现 (`Authentication`子类)
- `CertAuth`: 证书认证
- `SmsAuth`: 短信认证
- `TokenAuth`: 令牌认证
- `GoogleAuth`: Google动态令牌认证
- `HardIdAuth`: 硬件特征码认证
- `UsbKeyAuth`: USB-KEY认证
- `XmlReader`: VDC返回XML解析

---

### 3. 用户注销流程

```
用户点击注销 → AuthActivity::触发注销
    → Authentication::logout() → POST /por/logout.csp
    → VDC返回注销确认
    → CsService::断开VPN隧道
    → TCAgentSocket::断开与终端Agent的连接
    → NgsConn::sendLogoff() → comWriteVChannel.sendMessage(SHELL_CMTC_LOGOFF)
    → NgsConn::disconnect() → ngsInstance.disconnect()
    → NgsConn::destroy() → 释放所有虚拟通道和资源
        ├─ rdpdrVChannel.clear()    // 文件系统通道
        ├─ usbVChannel.destroy()    // USB通道
        ├─ soundVChannel.closePlayer() // 音频播放
        ├─ audinVChannel.closeRecord()  // 音频录制
        └─ ngsInstance.destroy()    // NGS实例
```

**关键组件**:
- `Authentication`: 注销请求发送
- `CsService`: VPN隧道断开
- `NgsConn`: RDP会话关闭和资源释放
- `comWriteVChannel`: 远程应用Shell写通道

---

### 4. 访问虚拟机（独享桌面，tgs）资源流程

```
用户选择独享桌面资源 → RcNavActivity::显示资源列表
    → TsComm::queryConf(bundle, csService, handler)
    → TsCommVDI40::queryRcConf() → 查询VDI4.0资源配置
    → HttpConnect::请求VDC获取虚拟机连接信息
        返回: VM IP/端口/Ticket/协议类型
    → RdpManager::创建会话
    → TgsConn::初始化tgs连接参数
        ├─ 设置VDC地址/IP/端口
        ├─ 设置分辨率/颜色深度
        ├─ 设置认证信息(twfid/random/cookie)
        └─ 设置USB/音频/剪贴板选项
    → TgsInstance::tgsInit(tgsConn) → JNI层初始化SPICE实例
    → TgsInstance::tgsConnect() → 建立与VM的TCP连接
        ├─ tgs::main channel连接和认证
        ├─ tgs::协商显示参数(分辨率/编码)
        └─ tgs::启动子通道
    → 连接成功 → notifyStatus(RDP_STATUS_CONNECTED)
    → startRenderLoop() → 启动渲染线程
    → startMainLoop() → 启动主循环线程
```

**关键组件**:
- `RcNavActivity`: 资源列表导航Activity
- `TsComm/TsCommVDI40`: VDI配置查询通信类
- `RdpManager`: RDP会话管理器
- `TgsConn`: tgs协议Java层连接器，继承自RdpConn
- `TgsInstance`: tgs协议JNI层实例，通过native方法调用底层SPICE库
- `Options/SrapOptions`: 连接选项配置

---

### 5. 独享桌面的音频播放流程

```
服务端spice-server捕获VM音频 → sound.cpp:spice_server_playback_start()
    → 发送音频启动消息到客户端
    → 客户端NgsConn::onChannelConnected(CHANNEL_TYPE_SOUND)
    → SoundVChannel::初始化 → 创建SoundPlayer
    → SoundVChannel::process(NVC_SOUND_MSGTYPE_OPEN)
        → SoundPlayer::startPlayer(delay) → 初始化AudioTrack
    → SoundVChannel::process(NVC_SOUND_MSGTYPE_SETFORMAT)
        → SoundPlayer::setFormat(format, data) → 配置采样率/位深/声道
    → NgsInstance::fetchWaveData(data) → JNI层提取解码后的PCM数据
    → SoundVChannel::process(NVC_SOUND_MSGTYPE_PLAY)
        → SoundPlayer::play() → 写入AudioTrack播放
    → NgsInstance::completeWaveData() → 通知JNI层数据已消费
    → SoundVChannel::process(NVC_SOUND_MSGTYPE_SETVOLUME)
        → SoundPlayer::setVolume(volume)
```

**关键组件**:
- `SoundVChannel`: 音频播放虚拟通道，消息分发
- `SoundPlayer`: 音频播放器，封装Android AudioTrack
- `sound.cpp` (spice-server): 服务端音频捕获和编码
- `NgsInstance::fetchWaveData/completeWaveData`: JNI层数据交互

---

### 6. 独享桌面的音频录音流程

```
服务端请求录音 → spice-server发送录音启动消息
    → 客户端NgsConn::onChannelConnected(CHANNEL_TYPE_AUDIN)
    → AudinVChannel::初始化 → 创建AudinRecorder
    → AudinVChannel::process(NVC_SNDIN_MSGTYPE_OPEN)
        → AudinRecorder::startRecorder() → 初始化Android AudioRecord
    → AudinVChannel::process(MSG_SNDIN_MSGTYPE_SETFORMAT)
        → AudinRecorder::setFormat(format, data) → 配置录音参数
    → AudinRecorder::录音线程循环:
        → AudioRecord::read(buffer) → 采集PCM数据
        → AudinVChannel::sendVCPacket(type, data, len) → 发送到服务端
        → NgsInstance::sendVCPacket() → JNI层写入SPICE通道
    → 前台/后台切换:
        ├─ activeRecord() → 恢复录音
        └─ deActiveRecord() → 暂停录音
```

**关键组件**:
- `AudinVChannel`: 录音虚拟通道（动态虚拟通道）
- `AudinRecorder`: 录音器，封装Android AudioRecord
- `AudinHandle`: 录音数据处理
- `NgsInstance::sendVCPacket`: 发送虚拟通道数据

---

### 7. 独享桌面的多显示器支持流程

```
VM多显示器配置变化 → spice-server检测显示变化
    → VDDisplay::DisplayMgr检测多显示器
    → 服务端发送SPICE_MSG_DISPLAY_MONITORS_CONFIG
    → 客户端tgs::接收monitors config消息
    → TgsInstance::接收分辨率变化
    → TgsConn::dealSrapResolution(w, h) → 通知上层分辨率变化
    → TgsInstance::resizeWindow(bmp, width, height) → 重新分配显示缓冲
    → TgsInstance::requestResolution(width, height) → 请求切换分辨率
    → RdpView::更新显示区域
    → VDMonitor(VM代理)::处理多显示器事件
        → SetPrimaryScreen::设置主显示器
```

**关键组件**:
- `DisplayMgr/DisplayChannel` (VDDisplay): 服务端多显示器管理
- `TgsInstance::resizeWindow/requestResolution`: 客户端分辨率处理
- `VDMonitor`: VM代理显示器监控
- `SetPrimaryScreen`: 设置主显示器工具

---

### 8. 独享桌面的2D虚拟机画面处理流程

```
VM图形操作 → QXL渲染 → spice-server接收QXL命令
    → red_worker.cpp:处理QXL_DRAW_COPY等2D命令
    → srap_worker.cpp:SRAP编码处理
        ├─ GLZ编码(无损) → 适合文本/线条
        ├─ MJPEG编码(有损) → 适合照片/视频区域
        └─ LZ编码 → 适合简单图形
    → dcc-send.cpp:发送编码后数据到客户端
    → 客户端tgs(JNI)::接收显示数据
    → TgsInstance::mainLoop() → 处理显示消息
    → mix264client::解码(如有H.264)
    → QBitmap::drawRect() → 渲染到位图缓存
        或 SurfaceView::直接渲染(硬件加速模式)
    → RdpView::刷新屏幕显示
```

**关键组件**:
- `red_worker.cpp/srap_worker.cpp` (spice-server): 2D命令处理和编码
- `dcc-send.cpp` (spice-server): 数据发送通道
- `TgsInstance::mainLoop`: 客户端主循环
- `QBitmap`: 位图缓存和渲染
- `mix264client`: HEDC显示协议客户端（H.264解码）

---

### 9. 独享桌面的3D虚拟机画面处理流程

```
VM 3D应用渲染 → VDGAX捕获3D画面
    → VDGAX::使用Desktop Duplication API捕获
    → ShareTexture::共享纹理方式获取3D帧
    → spice-server srap_worker.cpp:H.264/mix264编码
        → mix264_encoder.cpp:硬件/软件H.264编码
        → mix264_fqp.cpp:帧质量动态调整(FQP)
    → hedc.cpp:HEDC协议封装
    → dcc-send.cpp:发送编码流到客户端
    → 客户端tgs::接收HEDC流
    → TgsInstance::获取SgaxContext
    → mix264client::H.264解码
    → SurfaceView/SurfaceTexture::渲染3D画面
    → TgsInstance::notifySurfaceCreated/Changed → 通知底层Surface变化
```

**关键组件**:
- `VDGAX`: VM代理3D画面捕获组件
- `ShareTexture`: 共享纹理，高效传递3D帧
- `mix264_encoder/mix264_worker` (spice-server): H.264编码器
- `hedc.cpp` (spice-server): HEDC协议实现
- `TgsInstance::getSgaxContext/reinitSgaxControl`: 3D渲染上下文管理
- `mix264client`: 客户端H.264解码和渲染

---

### 10. 独享桌面的鼠标输入事件处理流程

```
Android触摸/鼠标事件 → RdpView::onTouchEvent/onGenericMotionEvent
    → ExtGestureDetector::手势识别
        ├─ 单指移动 → 转换为鼠标移动
        ├─ 单击 → 转换为左键点击
        ├─ 双击 → 转换为左键双击
        └─ 长按 → 转换为右键点击
    → NgsConn::sendInput(bundle)
        → sendMouseInput(type, flags, x, y)
    → NgsInstance::sendMouseInput(inst, x, y, pointerMask)
    → JNI层tgs::spice_server_mouse_event()
    → spice-server接收鼠标事件 → 转发到VM QEMU
    → VDAgent(VM)::转发鼠标事件到Windows
    → 滚轮事件处理:
        ├─ 纵向滚轮 → ngsInstance.sendMouseInput(flags, x, y)
        └─ 横向滚轮 → comWriteVChannel.sendMessage(SHELL_CMTC_SEND_HWHEEL_EVENT)
    → 远程应用托盘区域:
        → comWriteVChannel.sendMessage(SHELL_CMTC_TRAYMSG)
```

**关键组件**:
- `RdpView`: 远程桌面视图，接收触摸事件
- `ExtGestureDetector`: 手势检测器
- `NgsInstance::sendMouseInput`: JNI鼠标事件发送
- `spice-server`: 鼠标事件服务端转发
- `VDAgent`: VM代理事件注入

---

### 11. 独享桌面的键盘输入事件处理流程

```
Android键盘事件 → RdpKeyListener::onKey/物理键盘事件
    → TgsScancode::Android keyCode转SPICE扫描码
    → NgsConn::sendInput(bundle)
        → ngsInstance.sendKeyInput(flags, type, code)
    → NgsInstance::sendKbInput(inst, keyDown, virtualKeyCode)
    → JNI层tgs::spice_server_key_event()
    → spice-server接收键盘事件 → 转发到VM QEMU
    → VDAgent(VM)::注入键盘事件到Windows
    → 特殊组合键:
        ├─ Win+Break → comWriteVChannel.sendMessage(SHELL_CMT_KEYBOARD_MSG)
        └─ 同步键(CapsLock/NumLock/ScrollLock) → sendKbSynchronize(flags)
    → 软键盘:
        → RdpView::showSoftInput(x, y) → 显示IME
        → VDIME(VM代理)::输入法协同
```

**关键组件**:
- `RdpKeyListener`: 键盘事件监听器
- `TgsScancode`: Android到SPICE扫描码转换
- `NgsInstance::sendKbInput/sendKbSynchronize`: JNI键盘事件发送
- `VDIME`: VM代理输入法协同组件

---

### 12. 独享桌面的主通道业务数据流

```
客户端 ←→ 服务端 主通道(main channel)数据交互:

客户端→服务端:
    TgsInstance::sendQemuPacket(type, data, len)
    → spice_server_qemu_event() → QEMU处理

服务端→客户端:
    spice-server::red_dispatcher::发送main channel消息
    → tgs(JNI)::回调Java层
    → TgsConn::onChannelConnected(type) → 初始化各子通道
    → TgsConn::onChannelDisconnected(type) → 通知子通道断开

VDC代理数据流:
    → VdcMsgHandler::ProcessMessage() 处理VDC消息
    → CVdcLogicHandler::逻辑处理
    → CConnectTunnel::VDC隧道连接
    → VpnMsgHandler::处理VPN相关消息

AD代理数据流:
    → AuthServerMgr(VM)::与AD服务器通信
    → DomainInfoFileMgr::域信息文件管理
```

**关键组件**:
- `TgsInstance::sendQemuPacket`: 主通道数据发送
- `VdcMsgHandler/VdcLogicHandler`: VDC消息处理器
- `VpnMsgHandler`: VPN消息处理器
- `CConnectTunnel`: VDC隧道连接
- `AuthServerMgr`: AD认证服务器管理

---

### 13. 独享桌面的通道建立流程

```
TgsInstance::tgsConnect() → 建立TCP连接
    → tgs::main channel握手和认证
    → tgs::通道能力协商
    → 逐个建立虚拟通道:
        ├─ SPICE_CHANNEL_DISPLAY → 显示通道
        │   → 协商编码(GLZ/MJPEG/H.264/HEDC)
        │   → 协商分辨率/颜色深度
        ├─ SPICE_CHANNEL_INPUTS → 输入通道
        │   → 初始化鼠标/键盘事件通道
        ├─ SPICE_CHANNEL_PLAYBACK → 音频播放通道
        │   → NgsConn::onChannelConnected(CHANNEL_TYPE_SOUND)
        │   → initSndChannel() → SoundVChannel
        ├─ SPICE_CHANNEL_RECORD → 音频录制通道（动态通道）
        │   → NgsConn::onChannelConnected(CHANNEL_TYPE_AUDIN)
        │   → initAudinChannel() → AudinVChannel
        ├─ SPICE_CHANNEL_USB → USB重定向通道
        │   → NgsConn::onChannelConnected(CHANNEL_TYPE_USB)
        │   → initUsbChannel() → USBDeviceVChannel
        ├─ SPICE_CHANNEL_CLIPBOARD → 剪贴板通道
        │   → NgsConn::onChannelConnected(CHANNEL_TYPE_CLIP)
        │   → initClipChannel() → ClipboardVChannel
        ├─ Shell读写通道(远程应用/共享桌面)
        │   → initShellRChannel() → RappComReadVChannel
        │   → initShellWChannel() → RappComWriteVChannel
        ├─ Logon读写通道(远程应用登录)
        │   → initLogonRChannel() → RappLogonReadVChannel
        │   → initLogonWChannel() → RappLogonWriteVChannel
        ├─ MMR音视频通道
        │   → initTsmfChannel() → TsmfVChannel
        └─ 文件系统通道
            → initRdpdrChannel() → FileSystemVChannel
```

**关键组件**:
- `TgsInstance::tgsConnect`: JNI层SPICE连接
- `NgsConn::onChannelConnected`: 各子通道初始化分发
- `channel_api.cpp/h` (VDAgent): VM代理通道API
- `DynamicChannelOpen/Close`: 动态通道开关

---

### 14. 独享桌面的分辨率同步流程

```
客户端分辨率变化 → TgsInstance::requestResolution(width, height)
    → JNI层tgs::发送SPICE_MSGC_DISPLAY_REQUEST_RESOLUTION
    → spice-server接收分辨率请求
    → red_worker.cpp:更新显示配置
    → 发送SPICE_MSG_DISPLAY_MODE到客户端
    → 客户端TgsInstance::接收新分辨率
    → TgsInstance::resizeWindow(bmp, width, height)
    → 重新分配位图缓冲区
    → RdpView::更新显示尺寸

VM侧分辨率变化:
    → VDDisplay::DisplayMgr检测分辨率变化
    → VDMonitor::触发显示器配置更新
    → spice-server发送monitors config
    → 客户端处理同上
```

**关键组件**:
- `TgsInstance::requestResolution`: 客户端发起分辨率切换
- `TgsInstance::resizeWindow`: 窗口/缓冲区大小调整
- `DisplayMgr` (VDDisplay): 服务端显示管理
- `VDMonitor`: VM代理显示器监控

---

### 15. 独享桌面的dpi同步流程

```
Android系统DPI变化 → 检测系统设置变化
    → DipToPx::计算DPI转换比例
    → TgsConn::更新DPI相关配置
    → 发送DPI信息到spice-server
    → VDAgent::接收DPI信息
    → VDDisplay::调整显示缩放比例
    → Windows系统DPI设置更新
    → VM应用根据新DPI重新布局
```

**关键组件**:
- `DipToPx`: DPI到像素转换工具
- `TgsConn`: 连接参数更新
- `VDAgent`: VM代理DPI设置
- `VDDisplay`: 显示缩放适配

---

### 16. 独享桌面的会话水印刷新流程

> aphone 与 android8 瘦终端**共用同一套水印实现**（同源代码），水印在**客户端侧绘制并后叠加**到会话画面上，
> 不是 VDC 注入到显示通道。

```
VDC下发水印配置
    → TsCommVDI40::parseDeskPolicy 解析 WaterMark.* + VDIUserName，存入 Bundle
    → RdpViewActivity::initWaterMarkView 判 WMSetting & 0x01
        → findViewById(R.id.WaterMarkLayout).addView(WaterMarkView, MATCH_PARENT)
        → setLayerType(LAYER_TYPE_HARDWARE)
    → WaterMarkView.onDraw 用 Canvas 绘制缓存位图（倾斜文字 + 边框），PorterDuff 混合实现透明
    → WaterMarkHander（HandlerThread）定时刷新:
        → HANDLER_QUERY_AND_UPDATE_TIME（约 60s，刷 VDC 时间）
        → HANDLER_QUERY_VMADDR（刷 IP/MAC）
        → 重绘 Bitmap 缓存 → postInvalidate()
```

**关键组件**:
- `TsCommVDI40::parseDeskPolicy`: 解析 VDC 下发的 `WaterMark.*` 策略
- `RdpViewActivity::initWaterMarkView`: 判开关位并把水印 View 挂到 `WaterMarkLayout` 容器
- `WaterMarkView`: 继承 View，叠加在 `RdpView` 之上，Canvas + PorterDuff 渲染
- `WaterMarkHander`: HandlerThread 定时刷新（时间戳、IP/MAC）

> 远端应用的会话水印由服务端 `WinserverWaterMark` 叠加在服务器端画面中，属**另一条链路**，
> 该类服务端代码不在手机客户端仓库内。排查独享桌面水印时不在客户端找它。

---

### 17. 独享桌面的单点登录（sso）流程

```
VDC返回SSO信息 → SsoSetting::解析SSO配置
    → SsoSetting::获取SsoItem列表(资源ID/名称/账号/类型)
    → SsoSettingListFragment::显示SSO配置界面
    → 用户选择SSO资源 → SsoSetting::changeSsoConf(user, pswd, indices)
        → POST请求VDC → DataManager::request(SSO_CHANGE_URL)
        → 参数: ssoName/ssoPwd/rcId列表
        → UDM场景: 请求登录VDC地址（非用户登录地址）
    → SSO登录成功 → 自动填充远程应用凭据
    → VDsso(VM代理)::Windows凭据管理
        → 自动登录远程应用
```

**关键组件**:
- `SsoSetting`: SSO设置管理（单例模式）
- `SsoSettingListFragment`: SSO配置界面
- `DataManager`: 数据请求管理
- `VDsso`: VM代理SSO组件，Windows凭据自动填充

---

### 18. 独享桌面的usb设备映射流程

```
Android USB设备插入 → 系统广播USB_DEVICE_ATTACHED
    → TgsUSBDeviceManager::检测USB设备
    → TgsUSBDeviceListDialog::显示USB设备列表
    → 用户选择设备 → TgsLocalUSBDeviceServer::请求USB权限
    → USBDeviceVChannel::创建 → 初始化USB隧道
        → initUSBVChannelHandler() → 启动USB消息线程
        → USBDeviceConnProxy::创建连接代理
    → USBDeviceVChannel::process(USB_OP_REQ_INIT_OK)
        → 标记USB隧道初始化完成
    → USBDeviceConnProxy::连接USB设备
        → UsbManager::openDevice() → 获取USB文件描述符
        → NgsConn::updateUsbMap(fd, deviceId, opt=1) → 更新JNI层映射
    → USB数据传输:
        → USBDeviceVChannel::process(USB_OP_REP_CONN) → 设备连接响应
        → USBDeviceVChannel::process(USB_OP_REQ_DATA) → 数据传输
        → USBDeviceVChannel::process(USB_OP_REQ_DISCONN) → 设备断开
    → USB设备拔出:
        → NgsConn::updateUsbMap(fd, deviceId, opt=2) → 移除映射
    → VM侧:
        → spice-server:USB重定向 → qemu USB设备模拟
        → Windows识别USB设备 → 正常驱动
```

**关键组件**:
- `TgsUSBDeviceManager`: USB设备管理器
- `USBDeviceVChannel`: USB虚拟通道
- `USBDeviceConnProxy`: USB连接代理
- `TgsLocalUSBDeviceServer`: USB本地服务
- `NgsConn::updateUsbMap`: JNI层USB映射更新
- `UsbTrayVChannel`: USB托盘通道（tgs协议）

---

### 19. 独享桌面的高拍仪（camera）优化流程

```
高拍仪USB摄像头接入 → USB设备识别
    → VDAgent::检测Camera设备
    → Camera重定向优化:
        ├─ 方式1: USB重定向 → 作为USB设备映射(同USB流程)
        │   → USBDeviceVChannel → spice USB通道
        │   → 延迟较高，带宽占用大
        └─ 方式2: 视频流重定向 → Camera视频流压缩传输
            → VDAgent::捕获Camera帧
            → 视频编码(H.264/MJPEG) → 压缩传输
            → spice-server:转发视频流
            → 客户端::解码显示
    → SangforCDOpti(VM)::摄像头优化配置
    → VDBrowserRedir(VM)::浏览器摄像头重定向
```

**关键组件**:
- `VDAgent`: Camera设备检测
- `USBDeviceVChannel`: USB重定向方式
- `SangforCDOpti`: 摄像头优化组件
- `VDBrowserRedir`: 浏览器摄像头重定向

---

### 20. 虚拟机关闭电源处理流程

```
用户点击关机按钮 → CsService::发送关机请求
    → TsCommPower::queryRcConf() → 查询电源操作配置
    → HttpConnect::POST /por/vdi_power.csp
        参数: action=shutdown
    → VDC发送关机命令到VM
    → VDAgent::接收关机消息
        → CVdcMsgHandler::ProcessMessage(WM_VDI_POWER_OFF)
        → Windows API: InitiateSystemShutdown()
    → VM开始关机流程
    → spice-server检测VM断开 → 断开所有通道
    → 客户端:ngsInstance.mainLoop()退出
        → RDP_LOOP_ERR_PEER_CLOSE
        → NgsConn::disconnect()
    → RdpManager::通知会话断开
```

**关键组件**:
- `TsCommPower`: 电源操作通信类
- `CVdcMsgHandler`: VDC消息处理（关机命令）
- `spice-server`: 通道断开检测
- `NgsConn::disconnect`: 客户端断开处理

---

### 21. 虚拟机重启电源处理流程

```
用户点击重启按钮 → CsService::发送重启请求
    → TsCommPower::queryRcConf() → 查询电源操作配置
    → HttpConnect::POST /por/vdi_power.csp
        参数: action=reboot
    → VDC发送重启命令到VM
    → VDAgent::接收重启消息
        → CVdcMsgHandler::ProcessMessage(WM_VDI_POWER_REBOOT)
        → Windows API: InitiateSystemShutdown(restart=TRUE)
    → VM开始重启
    → spice-server检测VM断开 → 临时断开通道
    → 客户端:检测到断开 → 进入重连等待
        → NgsConn::reconnect()
            → disconnect() → 断开
            → options.setVpnCfg() → 重新获取认证信息
            → ngsInstance.reinit(this) → 重新初始化NGS
            → connect(timeout) → 等待VM重启后重连
    → VM重启完成 → SPICE服务就绪 → 自动重连成功
```

**关键组件**:
- `TsCommPower`: 电源操作通信类
- `CVdcMsgHandler`: VDC消息处理（重启命令）
- `NgsConn::reconnect`: 客户端重连逻辑
- `NgsInstance::reinit`: NGS实例重新初始化

---

### 22. 还原快照处理流程

```
用户点击还原快照 → CsService::发送快照请求
    → TsCommSnapshot::queryRcConf()
        → QryRecoveryStateRequest → 查询恢复状态
        → QryRecoveryStateReply → 返回快照信息
    → SnapshotInfoRequest → 获取快照列表
    → SnapshotInfoReply → 返回快照详情
    → 用户选择快照 → RecoverSnapshotRequest → 发送还原请求
    → RecoverSnapshotReply → 还原结果
    → VDC执行快照还原 → VM回滚到快照状态
    → VM重启(类似重启流程)
    → 客户端检测断开 → 等待VM重启后重连
```

**关键组件**:
- `TsCommSnapshot`: 快照操作通信类
- `QryRecoveryStateRequest/Reply`: 恢复状态查询
- `SnapshotInfoRequest/Reply`: 快照信息查询
- `RecoverSnapshotRequest/Reply`: 快照还原请求
- `VDIMessage`: VDI消息基类

---

### 23. 网络探测处理流程

```
NetDetectManager::启动网络探测
    → registerNetWorkBroadcasts() → 注册网络状态广播
    → DetectThread::启动检测线程
        → 遍历defaultSites检测地址列表
        → HttpURLConnection::尝试连接检测地址
            ├─ www.baidu.com:80 (默认)
            └─ 自定义检测地址
        → 判断连接结果:
            ├─ DETECT_SUCCESS(0x01) → 直连测试成功
            ├─ DETECT_FAILED(0x02) → 直连测试失败
            └─ DETECT_UNKNOWN(0x03) → 测试中
    → TCAgentSocket::NetStatusLogRequest → 发送网络状态日志
    → TCAgentSocket::NetStatusLogReply → 服务端回复
    → 网络恢复/中断通知:
        → NetBroadcastReceiver::接收网络变化广播
        → 通知上层网络状态变化
    → 客户端SPICE连接网络检测:
        → TgsInstance::getNetDelay() → 获取网络延迟(ms)
        → TgsInstance::sendClentNetinfo(delayTime) → 发送网络信息
```

**关键组件**:
- `NetDetectManager`: 网络探测管理器（单例）
- `DetectThread`: 检测线程
- `NetBroadcastReceiver`: 网络状态广播接收器
- `TgsInstance::getNetDelay/sendClentNetinfo`: SPICE层网络信息

---

### 24. aspace（UDM）登录流程

```
UDM模式启动 → 检测UDM环境(Common.isUdm=true)
    → UdmDevStateManager::管理UDM设备状态
    → SvpnActivity::UDM自动登录
        → 读取UDM配置 → 获取预配置的VDC地址
        → 使用UDM认证信息自动登录
        → POST请求到UDM VDC(非用户登录VDC)
    → 认证成功 → 进入资源列表
    → UDM心跳保活:
        → Authentication::心跳间隔默认60秒(DEF_HEART_BEAT)
        → 定时发送心跳请求维持会话
    → UDM特有处理:
        → SsoSetting::UDM场景SSO请求使用登录VDC地址
        → 下载APK更新: DownloadApkActivity::UDM模式处理
```

**关键组件**:
- `UdmDevStateManager`: UDM设备状态管理
- `Common.isUdm`: UDM模式标志
- `SvpnActivity`: UDM自动登录入口
- `Authentication::DEF_HEART_BEAT`: 心跳保活
- `SsoSetting`: UDM场景SSO配置

---

### 25. 视频重定向流程

```
VM播放视频 → VDAgent::检测视频播放窗口
    → DealFlashRedict::检测Flash视频
    → spice-server:视频区域识别
        → srap_worker.cpp:检测视频流区域
        → frc.cpp:帧率控制(FRC)
    → 视频重定向模式选择:
        ├─ MMR模式(TSMF): 多媒体重定向
        │   → 服务端解码 → 发送原始视频帧到客户端
        │   → TsmfVChannel::接收视频帧
        │   → MmrVideoPlayer::客户端播放
        └─ HEDC模式: H.264编码传输
            → mix264编码 → 客户端mix264client解码
    → 视频窗口区域更新:
        → TsmfVChannel::updateGeometryInfo() → 更新视频区域
        → VideoView::调整播放视图位置和大小
    → 全屏切换:
        → TsmfVChannel::enterFlashFullScreen()
```

**关键组件**:
- `DealFlashRedict` (VDAgent): Flash视频检测
- `frc.cpp` (spice-server): 帧率控制
- `TsmfVChannel`: MMR音视频虚拟通道
- `MmrVideoPlayer`: MMR视频播放器
- `VideoView`: 视频视图组件
- `GeometryInfo`: 视频窗口区域信息

---

### 26. H5视频重定向流程

```
VM浏览器播放H5视频 → VDAgent/VDBrowserRedir:检测H5视频
    → 检测视频URL → 提取视频流地址
    → spice-server:发送H5视频重定向消息
    → TsmfVChannel::检测TSMF_PLATFORM_FLAG_H5CHROME标志
    → 客户端:创建Chrome WebView
        → VideoView::使用WebView加载H5视频URL
        → 设置WebView代理(如需要)
    → H5视频播放控制:
        ├─ 显示: TSMR_H5_HIDE_LEFT/TOP = -9000 (隐藏标记)
        ├─ 播放: WebView::loadUrl(视频URL)
        └─ 隐藏: 设置WebView不可见
    → VM侧显示区域变黑(视频区域被重定向到客户端)
    → 用户在客户端WebView中直接播放H5视频
```

**关键组件**:
- `VDBrowserRedir` (VM代理): 浏览器视频检测
- `TsmfVChannel`: H5视频通道，检测TSMF_PLATFORM_FLAG_H5CHROME
- `VideoView/WebView`: H5视频播放视图
- `TSMR_H5_HIDE_LEFT/TOP`: H5视频隐藏标记

---

### 27. Flash视频重定向（mmfr）流程

```
VM Flash视频播放 → DealFlashRedict::检测Flash播放
    → spice-server:MMFR通道消息
    → 客户端TgsConn::onChannelConnected(CHANNEL_TYPE_MMFR)
    → MmfrVChannel::初始化 → 创建MmfrSuplement
    → MmfrVChannel::process消息处理:
        ├─ MMFR_MSGTYPE_ACK_PROXY(0x101) → 设置代理端口
        │   → 设置WebView代理 → mProxyPort
        ├─ MMFR_MSGTYPE_ACK_OPEN(0x03) → 打开Flash
        │   → MmfrSuplement::创建Flash播放HTML
        │   → WebView::加载Flash HTML
        ├─ MMFR_MSGTYPE_ACK_UPDATE(0x04) → Flash窗口更新
        ├─ MMFR_MSGTYPE_ACK_CLOSE(0x05) → 关闭Flash
        ├─ MMFR_MSGTYPE_ACK_VOLUME(0x08) → 音量调节
        └─ MMFR_MSGTYPE_ACK_HEARTBIT(0x09) → 心跳
    → 客户端→服务端:
        ├─ MMFR_MSGTYPE_REQ_REDIRECT(0x06) → URL重定向
        ├─ MMFR_MSGTYPE_REQ_HEARTBIT(0x08) → 心跳响应
        ├─ MMFR_MSGTYPE_REQ_RESTORE(0x0b) → 从资源界面恢复
        └─ MMFR_MSGTYPE_REQ_CONNECT(0x0e) → 连接成功回复
    → Flash缓存:
        → mFlashCacheDir → /data/data/com.sangfor.vdi/flash/
    → MMFR JNI层:
        → jni/common/mmfr_proxy → C++层MMFR代理
```

**关键组件**:
- `MmfrVChannel`: MMFR虚拟通道
- `MmfrSuplement`: Flash重定向辅助类
- `FlashVideoInfo`: Flash视频信息
- `MmfrXmlParser`: MMFR XML解析
- `DealFlashRedict` (VDAgent): Flash检测
- `mmfr_proxy` (JNI): C++层MMFR代理

---

### 28. 极域广播（redu）流程

```
教师端启动广播 → VDC/极域服务端发送广播通知
    → 客户端ReduService::启动极域广播服务
    → ReduBinder::提供AIDL接口
    → ReduWaitingDialog::显示等待对话框
    → OfflineReduActivity::离线广播Activity
    → 接收广播流数据:
        → 屏幕广播 → 接收教师端屏幕画面
        → 语音广播 → 接收教师端音频流
    → VM侧:
        → VDEdu/EduAssistService: 教育辅助服务
        → VDEdu/EduComn/Audio: 音频捕获和播放
        → CMicPhoneAudioDataCaputer: 麦克风数据捕获
    → 广播模式:
        ├─ 屏幕广播 → 教师画面覆盖学生画面
        ├─ 语音广播 → 教师语音播放到学生端
        └─ 控制广播 → 教师远程控制学生端
```

**关键组件**:
- `ReduService`: Android极域广播服务
- `ReduBinder`: AIDL接口
- `OfflineReduActivity`: 离线广播
- `VDEdu/EduAssistService`: VM教育辅助服务
- `VDEdu/EduComn/Audio`: VM音频捕获播放
- `CMicPhoneAudioDataCaputer`: 麦克风数据捕获

---

### 29. 课程表切换流程

```
VDC下发课程表切换指令 → VdcMsgHandler::接收课程切换消息
    → VDAgent::解析课程信息
    → VDEdu::执行课程切换
        → EduAssistService::停止当前课程
        → 切换到新课程环境
            ├─ 切换应用白名单(AppLocker)
            ├─ 切换网络策略(双网切换)
            ├─ 切换USB策略
            └─ 切换桌面环境
    → AgentAppStore::应用商店策略更新
    → AppLockerScript::应用锁定脚本执行
    → 通知客户端更新 → TCAgentProxy::MonCmdRequest
    → ThreadWaitEduUpdateSuccess::等待教育更新完成
```

**关键组件**:
- `VdcMsgHandler`: 课程切换消息处理
- `VDEdu/EduAssistService`: 教育辅助服务
- `AgentAppStore`: 应用策略
- `AppLockerScript`: 应用锁定脚本
- `ThreadWaitEduUpdateSuccess`: 更新等待线程

---

### 30. 双网切换流程

```
VDC下发双网切换策略 → VdcMsgHandler::接收网络切换消息
    → VDAgent::解析网络策略
    → VDNetCfgHelper::执行网络配置变更
        → 网络适配器配置
        → IP地址/DNS/网关切换
        → 防火墙规则更新
    → VDProxyWfp::WFP(Windows Filtering Platform)网络过滤
        → WfpProxy::配置网络过滤规则
        → WfpDriver::WFP驱动层过滤
    → VDProxyProvider::代理提供
    → 网络隔离模式:
        ├─ 内网模式 → 仅允许内网访问
        ├─ 外网模式 → 允许外网访问
        └─ 双网模式 → 内外网均允许
    → 切换完成 → 通知VDC → 客户端显示网络状态
```

**关键组件**:
- `VDAgent`: 双网切换消息接收
- `VDNetCfgHelper`: 网络配置辅助工具
- `VDProxyWfp/WfpProxy`: WFP网络过滤
- `WfpDriver`: WFP驱动层
- `VDProxyProvider`: 代理提供者

---

### 31. rom升级更新流程

```
VDC下发ROM升级通知 → TCAgentProxy::接收升级消息
    → TCPackageInfo::解析升级包信息
    → DownloadApkActivity::显示升级对话框
    → 下载升级包:
        → HttpConnect::下载ROM/APK文件
        → 下载进度显示
    → 校验升级包:
        → MD5/SHA校验 → 确保包完整性
    → 执行升级:
        ├─ APK升级 → 安装新版本APK
        │   → Intent.ACTION_VIEW → 系统安装器
        └─ ROM升级 → 写入系统分区
            → Recovery模式升级
    → VM代理侧:
        → VDAgentUpdate::代理自动更新
        → WinHttpDownloader::HTTP下载
        → AgentUpdater::代理升级执行
    → 升级完成 → 自动重启应用/设备
```

**关键组件**:
- `TCAgentProxy`: 终端代理，接收升级消息
- `TCPackageInfo`: 升级包信息
- `DownloadApkActivity`: 升级下载Activity
- `HttpConnect`: 文件下载
- `VDAgentUpdate` (VM代理): 代理自动更新
- `WinHttpDownloader`: Windows HTTP下载
- `AgentUpdater`: 代理升级执行器

---

### 32. VDC代理业务数据流

```
VDC ←→ VDAgent 业务数据交互:

VDC → VDAgent:
    VdcMsgHandler::ProcessMessage() 处理VDC指令
        ├─ 用户上线/下线通知
        ├─ 电源操作(关机/重启)
        ├─ 课程切换
        ├─ USB策略更新
        ├─ 水印配置
        ├─ 网络策略(双网切换)
        └─ 快照还原

VDAgent → VDC:
    CConnectTunnel::建立VDC隧道连接
        → VdcLogicHandler::逻辑处理
        → 心跳: VMHeartbeat::定期发送VM心跳
        → 状态上报: VM状态/磁盘空间/网络状态
        → WtsMsgHandler: Windows终端服务消息

VDAgent内部通道:
    channel_api.cpp:DynamicChannelOpen/Close
    → RVL-MVC 主通道
    → RVL-DYNVC 动态通道(前缀\RVL-DYNVC-)
    → VIRTIO串口通信
```

**关键组件**:
- `VdcMsgHandler`: VDC消息处理
- `CVdcLogicHandler`: VDC逻辑处理基类
- `CConnectTunnel`: VDC隧道
- `VMHeartbeat`: VM心跳
- `WtsMsgHandler`: 终端服务消息
- `channel_api`: 通道API

---

### 33. AD代理业务网络数据流

```
AD域认证数据流:
    VDAgent::AuthServerMgr → 与AD域控制器通信
        → LDAP查询 → 域用户/组信息
        → Kerberos认证 → 域认证票据
        → 域策略获取 → GPO策略应用
    → DomainInfoFileMgr: 域信息文件管理
        → 缓存域信息 → 离线使用
    
AD代理网络通信:
    VDProxyWfp::WFP网络过滤 → 控制AD流量
        → 内网流量 → 允许通过
        → 外网流量 → 根据策略过滤
    → VDProxyProvider::提供代理配置
        → AD认证流量 → 直连或代理
    
VDGina::Windows登录替代:
    → Hook MsGina → 拦截Windows登录
    → 自动登录 → 使用域凭据自动登录
    → StatusWindow::显示登录状态
    → VDStatusMgr:状态管理
    
VpnMsgHandler::VPN相关消息处理
    → VPN连接状态同步
    → 网络隧道数据转发
```

**关键组件**:
- `AuthServerMgr`: AD认证服务器管理
- `DomainInfoFileMgr`: 域信息文件管理
- `VDProxyWfp/WfpProxy`: WFP网络过滤
- `VDProxyProvider`: 代理配置
- `VDGina/MsGina`: Windows登录替代
- `VpnMsgHandler`: VPN消息处理
- `VDStatusMgr`: 登录状态管理

---
### 34. 访问远程应用（NGS）流程

```
用户点击远程应用资源 → EasyConnect::queryConf查询资源配置
    → TsComm::queryRcConf → 根据rc_type选择TsCommV53/VDI40/Power等
    → 返回资源连接信息(IP/端口/Ticket/资源类型)
    → RdpConn::构造函数创建连接对象
    → RdpConn::connect → 启动连接线程
        ├─ TgsInstance::tgsInit → JNI调用ngsInit()
        │   → rdpconn_init() (`aec_conn.c:229`) → malloc session_context
        │   → ngs_new(NGS_VERSION) → 创建NGS协议栈实例
        │   → rdp_settings_init() → 从RdpConn读取连接参数填充conn_settings
        │   → rdp_cfg_init() → 初始化RDP配置(分辨率/bpp/性能标志)
        │   → vpn_cfg_init() → 初始化VPN配置
        │   → ad_cfg_init() → 初始化AD配置(AD直连模式)
        │   → srap_cfg_init() (`aec_srap.c:51`) → ngs_set_srap_cfg() → 配置SRAP压缩参数
        │   │   ├─ loss_compressor: 有损压缩(JPEG)
        │   │   ├─ compressor: 无损压缩(LZ4/zlib)
        │   │   ├─ md_compressor_level=5: 中等压缩
        │   │   ├─ bmp_cache: 位图缓存
        │   │   └─ stream_merge: 流合并
        │   → init_channels() (`aec_conn.c:64`) → 初始化所有虚拟通道
        │       ├─ aec_shell_init() (`aec_shell.c:378`) → 注册Shell读写通道(SfS2Cvc/SfC2Svc)
        │       ├─ aec_logon_init() (`aec_logon.c:254`) → 注册Logon读写通道(SfS2Clg/SfC2Slg)
        │       ├─ aec_rdpclip_init() → 注册剪贴板通道
        │       ├─ aec_rdpsnd_init() → 注册音频播放通道
        │       ├─ aec_audin_init() (`aec_audin.c:395`) → 注册音频录音通道
        │       ├─ aec_usb_init() → 注册USB重定向通道
        │       ├─ aec_tsmf_init() → 注册多媒体通道
        │       └─ aec_mmfr_init() → 注册多媒体文件重定向通道
        │   → register_callback() → 注册绘画/指针/SRAP/loop回调
        │
        ├─ TgsInstance::connect → JNI调用ngsConnect()
        │   → rdpconn_connect() (`aec_conn.c:397`) → ngs_connect(handle, -1, timeout)
        │   → NGS协议栈建立TCP连接到SRAP代理/VM
        │   → 协商安全加密、认证(Ticket/用户密码/AD凭据)
        │   → 交换能力集(分辨率/色深/通道支持)
        │
        └─ TgsInstance::mainLoop → JNI调用ngsLoop()
            → rdpconn_loop() (`aec_conn.c:433`) → ngs_loop(handle, &cookie)
            → 进入主循环接收RDP数据
            → rdpconn_bitmap_loop() (`aec_conn.c:499`) → ngs_bitmap_loop(handle) 双线程模式
            → GDI初始化(rdp_gdi_init_back) → 渲染缓冲区(MODE_RENDER_BUFFER)
            → 服务器推送Shell通道消息(INIT_READY/CONFIG_OK/NEW_SESSION)
            → Shell通道建立完成 → 远程应用窗口创建流程开始
```

**关键组件**:
- `RdpConn`: 远程应用会话连接管理器（Android端Java层）
- `TgsInstance`: NGS协议栈JNI封装实例
- `session_context`: NGS C层会话上下文，持有所有通道实例和配置
- `ngs_new/ngs_connect/ngs_loop`: NGS协议栈核心API
- `conn_settings`: 连接参数集合(分辨率/色深/SRAP/VPN/AD等)
- `srap_cfg_init()` (`aec_srap.c:51`): SRAP压缩优化配置初始化
- `SfRemoteAppShell`(Windows端): Shell进程，管理应用窗口和通道消息
- `CDesktopProxy` (`DesktopProxy.h:127`): Windows端Shell消息分发中心，6个函数指针分发表

---

### 35. 远程应用的音频播放流程

```
服务器音频数据 → NGS协议栈接收音频虚拟通道数据
    → nvc_rdpsnd_instance → rdpsnd_process_callback() (`aec_snd.c:424`)
    → 根据msg_type分发:
        ├─ NVC_RDPSND_MSGTYPE_CONNECT(1) → rdpsnd_connected()
        │   → JNI回调Java: onChannelConnected(NGS_VC_TYPE_SOUND)
        │   → Java层创建AudioTrack播放线程
        │
        ├─ NVC_RDPSND_MSGTYPE_SETFORMAT(7) → rdpsnd_format_set()
        │   → 解析nvc_rdpsnd_format(wFormatTag/nSamplesPerSec/nChannels/wBitsPerSample)
        │   → JNI回调Java: process(NGS_VC_TYPE_SOUND, MSGTYPE_SETFORMAT, format数据)
        │   → Java层: RdpConn.process → updateSndFormat()
        │   → JNI: rdpconn_sndformat_update → aec_sound_format_update() (`aec_snd.c:1112`)
        │   → 更新当前音频格式、初始化解码器、创建SwrContext重采样器
        │
        ├─ NVC_RDPSND_MSGTYPE_OPEN(4) → rdpsnd_open()
        │   → JNI回调Java: process(NGS_VC_TYPE_SOUND, MSGTYPE_OPEN, delay)
        │   → Java层启动AudioTrack播放
        │
        ├─ NVC_RDPSND_MSGTYPE_PLAY(5) → rdpsnd_play() (`aec_snd.c:259`)
        │   → sound_wavedata_new() → 复制音频数据包
        │   → sound_queue_push() → 数据包入环形队列(最大RDPSND_QUEUE_COUNT_MAX)
        │   → JNI回调Java: process(NGS_VC_TYPE_SOUND, MSGTYPE_PLAY, 通知)
        │   → Java层: RdpConn.fetchWaveData() → JNI rdpconn_wavedata_fetch()
        │   → aec_rdpsnd_wavedata_fetch() (`aec_snd.c:905`):
        │       ├─ 尝试rdpsnd_resample() → 合并AUDIO_PACKAGE_LIMIT(3)个包重采样
        │       │   → wave_to_pcm() → 根据格式解码:
        │       │       ├─ MS_ALAW → alaw_decode()
        │       │       ├─ MS_PCM → memcpy直接拷贝
        │       │       ├─ MS_ADPCM → ms_adpcm_decode()
        │       │       └─ IMA_ADPCM → ima_adpcm_decode()
        │       │   → swr_convert() → FFmpeg重采样(降采样率至1/3)
        │       │
        │       └─ 或直接从队列读取单包 → wave_to_pcm()解码
        │   → 返回PCM数据到Java层 → AudioTrack.write()播放
        │   → RdpConn.completeWaveData() → JNI rdpconn_wavedata_complete()
        │   → sound_wavedata_complete() → 释放已处理的音频数据包
        │
        ├─ NVC_RDPSND_MSGTYPE_SETVOLUME(8) → rdpsnd_volume_set()
        │   → JNI回调Java: process → 设置AudioTrack音量
        │
        ├─ NVC_RDPSND_MSGTYPE_CLOSE(6) → rdpsnd_close()
        │   → JNI回调Java: process → 停止AudioTrack
        │
        └─ NVC_RDPSND_MSGTYPE_TERMINATE(2) → rdpsnd_disconnected()
            → JNI回调Java: onChannelDisconnected(NGS_VC_TYPE_SOUND)
            → Java层释放AudioTrack
```

**关键组件**:
- `nvc_rdpsnd_instance/nvc_rdpsnd_device`: NGS音频播放虚拟通道实例
- `aec_rdpsnd_device` (`aec_snd.c`): EC封装的音频设备，持有解码器(ADPCM/ALAW)和重采样器(SwrContext)
- `rdpsnd_wavedata_queue`: 环形队列，缓存音频数据包(最大RDPSND_QUEUE_COUNT_MAX)
- `wave_to_pcm()` (`aec_snd.c`): 音频格式解码(ADPCM→PCM/ALAW→PCM/直接PCM)
- `rdpsnd_resample()` (`aec_snd.c`): FFmpeg swr_convert重采样，合并3个包降低采样率
- `AudioTrack`(Java层): Android音频播放API
- `aec_sound_format_update()` (`aec_snd.c:1112`): 音频格式更新和SwrContext初始化

---

### 36. 远程应用的音频录音流程

```
Android AudioRecord录音 → Java层采集PCM数据
    → RdpConn.sendVCPacket(NGS_VC_TYPE_AUDIN, data, len)
    → JNI rdpconn_vc_packet_send() (`aec_conn.c:966`) → aec_audin_send() (`aec_audin.c:655`)
    → IMA ADPCM编码 → audin_ima_adpcm_send()
    → ngs_svc_send_data(audin_instance, timeout, priority, data, len)
    → NGS协议栈发送到服务器音频输入虚拟通道

服务器下发录音格式 → NGS协议栈
    → aec_audin虚拟通道接收 → recv_callback
    → JNI回调Java: process(NGS_VC_TYPE_AUDIN, type, data)
    → Java层: RdpConn.updateAudinFormat() → JNI rdpconn_audinformat_update()
    → aec_audin_format_update() (`aec_audin.c:716`) → 更新录音格式参数

通道建立:
    aec_audin_init() (`aec_audin.c:395`) → 创建vc_audin_instance
    → 注册NGS虚拟通道 "SfAudIn"(音频输入通道名)
    → ngs_svc_register_instance() → 注册到NGS协议栈
    → 通道连接成功 → connect_callback → JNI onChannelConnected(NGS_VC_TYPE_AUDIN)
    → Java层创建AudioRecord录音线程
    → 录音线程循环: AudioRecord.read() → sendVCPacket → aec_audin_send → NGS发送

通道断开:
    → terminate_callback → JNI onChannelDisconnected(NGS_VC_TYPE_AUDIN)
    → Java层释放AudioRecord
```

**关键组件**:
- `aec_audin_instance` (`aec_audin.c:395`): 音频录音虚拟通道实例
- `AudioRecord`(Java层): Android录音API
- `aec_audin_send()` (`aec_audin.c:655`): 发送录音数据到服务器(含IMA ADPCM编码)
- `aec_audin_format_update()` (`aec_audin.c:716`): 更新录音格式(采样率/位深/声道)
- `audin_ima_adpcm_send()`: PCM→IMA ADPCM编码后发送

---

### 37. 远程应用的鼠标输入事件处理流程

```
Android触摸/鼠标事件 → RdpView.onTouchEvent(event)
    → 获取触摸坐标(x, y)和动作(action)
    → MousePolicy.onTouchEvent() → 鼠标策略处理(调节发送频率，默认5ms间隔)
    → RdpView坐标变换:
        ├─ 触摸坐标 → RDP桌面坐标(考虑缩放比例)
        ├─ 判断是否在导航栏区域(顶部2像素 IN_TOOLBAR_AREA_HEIGHT)
        └─ 触摸动作 → RDP鼠标标志位转换:
            ├─ ACTION_DOWN → RDP_MOUSE_FLAG_DOWN | BUTTON1
            ├─ ACTION_UP → RDP_MOUSE_FLAG_UP
            ├─ ACTION_MOVE → RDP_MOUSE_FLAG_MOVE
            └─ 滚轮事件 → RDP_MOUSE_FLAG_WHEELUP/WHEELDN
    → RdpConn.sendMouseInput(flags, x, y)
    → JNI rdpconn_mouse_input_send() (`aec_conn.c:789`) → send_mouse_input()
    → ngs_send_mouse_input(handle, flags, x, y) → NGS协议栈发送到服务器

服务器端鼠标处理(Windows):
    → SfRdpwsx接收鼠标输入 → WsxIcaStackIoControl
    → RDP协议栈分发到会话 → SfRemoteAppShell
    → CDesktopProxy → Shell通道转发鼠标消息
    → RemoteAppMouseMsgProc → 处理鼠标消息
    → 转换为Windows鼠标事件 → PostMessage/SendMessage到应用窗口

鼠标指针同步:
    → 服务器发送指针形状 → NGS → pointer_callback
    → 更新aec_pointer结构 → JNI回调Java更新Cursor
```

**关键组件**:
- `RdpView`: Android远程应用视图，接收触摸事件
- `MousePolicy`: 鼠标策略，控制move事件发送频率(5ms间隔减少带宽)
- `RdpConstants.RDP_MOUSE_FLAG_*`: 鼠标事件标志位常量
- `send_mouse_input()` (`aec_conn.c:789`): NGS C层鼠标输入发送函数
- `CDesktopProxy` (`DesktopProxy.h:127`): Windows端Shell消息分发中心
- `RemoteAppMouseMsgProc`(Windows端): 鼠标消息处理

---

### 38. 远程应用的键盘输入事件处理流程

```
Android键盘事件 → RdpView/RdpKeyListener.onKeyDown/onKeyUp
    → 获取KeyCode和MetaState
    → 键码转换:
        ├─ Android KeyCode → RDP_SCANCODE映射
        ├─ 特殊键处理(Ctrl/Alt/Del/Win等组合键)
        ├─ MetaState → RDP键盘标志位:
        │   ├─ RDP_KBD_FLAG_RIGHT → 右侧修饰键
        │   ├─ RDP_KBD_FLAG_EXT → 扩展扫描码
        │   ├─ RDP_KBD_FLAG_DOWN → 按下
        │   └─ RDP_KBD_FLAG_UP → 释放
        └─ Unicode输入模式 → RDP_INPUT_UNICODE
    → RdpConn.sendKbInput(flags, type, code)
    → JNI rdpconn_kb_input_send() (`aec_conn.c:821`) → send_keyboard_input()
    → ngs_send_keyboard_input(handle, flags, type, code) → NGS发送

键盘同步状态:
    → RdpConn.sendKbSynchronize(flags) → JNI sendKbSynchronize
    → send_keyboard_synchronize() → ngs_send_synchronize()
    → 同步锁键状态(NumLock/CapsLock/ScrollLock)

服务器端键盘处理(Windows):
    → SfRdpwsx → RDP协议栈 → SfRemoteAppShell
    → CDesktopProxy::RdpMsgCall → s_RdpMsgCallTable分发表
    → CMT_KEYBOARD_MSG → OnRdpClientKeyBoardMsg() (`DesktopProxy.h:1136`)
    → Shell通道转发键盘消息 → PostMessage到应用窗口

IME输入法处理:
    → 服务器发送IME光标位置 → WM_SIME_CARETPOSCHANGE
    → CDesktopProxy::OnSetCaretPos() (`DesktopProxy.h:710`) → 通知客户端
    → 服务器发送IME上下文变化 → WM_SIME_CONTEXTCHANGE
    → CDesktopProxy::OnSetIMEContext() (`DesktopProxy.h:722`) → 通知客户端
    → Android端更新输入法状态
```

**关键组件**:
- `RdpKeyListener`: Android键盘事件监听器
- `RdpConstants.RDP_KBD_FLAG_*`: 键盘标志位常量
- `RdpConstants.RDP_INPUT_SCANCODE/RDP_INPUT_UNICODE`: 输入类型
- `send_keyboard_input()` (`aec_conn.c:821`): NGS C层键盘输入发送
- `send_keyboard_synchronize()`: 键盘状态同步
- `CDesktopProxy::OnRdpClientKeyBoardMsg()` (`DesktopProxy.h:1136`): Windows端键盘消息分派
- `WM_SIME_CARETPOSCHANGE/WM_SIME_CONTEXTCHANGE`: IME通道消息

---

### 39. 远程应用的主通道业务数据流

```
RDP主通道(显示通道)数据流:

服务器推送显示数据 → NGS协议栈 → ngs_loop()主循环
    → 接收RDP绘图指令:
        ├─ 位图数据(Bitmap) → GDI绘制
        ├─ 画笔/画刷操作 → GDI渲染
        ├─ 文本绘制 → GDI TextOut
        └─ 图形操作(Line/Rect/Ellipse) → GDI绘制
    → rdp_gdi_init_back() → 初始化渲染缓冲区(MODE_RENDER_BUFFER)
    → paint回调 → 将RDP绘图指令渲染到内存缓冲区
    → Android Bitmap渲染:
        ├─ ngs_bitmap_loop() (`aec_conn.c:499`) → 双线程位图渲染
        ├─ AndroidBitmap_lockPixels() → 锁定Bitmap像素
        ├─ 将渲染缓冲区数据复制到Bitmap
        └─ AndroidBitmap_unlockPixels() → 解锁
    → RdpView.surfaceRender → SurfaceView/TextureView显示

SRAP优化数据流:
    → SRAP压缩层处理:
        ├─ 有损压缩(loss_compressor): JPEG/自定义压缩
        ├─ 无损压缩(compressor): LZ4/zlib
        ├─ MD压缩(md_compressor_level=5): 中等压缩率
        ├─ 位图缓存(bmp_cache): 客户端缓存位图减少传输
        ├─ 流合并(stream_merge): 合并小数据包减少网络开销
        └─ 缓存操作(bmp_cache_type): 位图缓存策略
    → srap_cfg_init() (`aec_srap.c:51`) → ngs_set_srap_cfg() → 配置SRAP参数
    → SRAP代理服务器(SRAP/) → TCP中转+压缩优化

Windows端Shell数据通道(主通道业务数据):
    → CDesktopProxy::BuildChannelAndThread() → 创建通道收发线程
    → RemoteAppRdpRecv线程 → s_pRecvBuf (LoopBuffer 64KB) 接收缓冲
    → RemoteAppRdpSend线程 → s_pSendBuf (LoopBuffer 64KB) 发送缓冲
    → 数据收发通过WTSVirtualChannelRead/Write
    → Shell通道协议头: CHANNEL_MSG_HEADER(消息类型+窗口句柄+数据长度)
    → s_RdpMsgCallTable分发表 (`DesktopProxy.cpp:221`): 28个RDP协议消息处理函数

更新区域通知:
    → RdpConn.fetchRect() → JNI fetchRect → fetch_update_rect()
    → 获取脏区域矩形 → Java层按需渲染
    → RdpConn.fetchLoopCount() → 获取循环计数(活跃度检测)
    → RdpConn.forceRender() → ngs_request_paint() → 请求重绘
    → RdpConn.pauseRender() → ngs_begin_hide() → 暂停渲染
    → RdpConn.awakeRender() → ngs_end_hide() → 恢复渲染
```

**关键组件**:
- `ngs_loop()`: NGS主循环，接收和处理所有RDP数据
- `ngs_bitmap_loop()` (`aec_conn.c:499`): 双线程模式下的位图渲染循环
- `rdp_gdi_init_back()`: 渲染缓冲区初始化(MODE_RENDER_BUFFER)
- `srap_configure/conn_settings`: SRAP压缩优化配置
- `ngs_request_paint/ngs_begin_hide/ngs_end_hide`: 渲染控制
- `CDesktopProxy` (`DesktopProxy.h:127`): Windows端消息分发中心
- `LoopBuffer` (`loopbuffer.h:11`): 环形缓冲区(发送64KB/接收64KB)，用于通道数据缓存
- `CHANNEL_MSG_HEADER`: Shell通道协议头(消息类型+窗口句柄+数据长度)
- `s_RdpMsgCallTable` (`DesktopProxy.cpp:221`): RDP协议消息分发表(28个处理函数)

---

### 40. 远程应用的虚拟通道建立流程

```
客户端虚拟通道注册(Android端):
    rdpconn_init() (`aec_conn.c:229`) → init_channels(context) (`aec_conn.c:64`)
    → 对每个通道调用ngs_svc_register_instance():

    ├─ Shell通道:
    │   ├─ 读通道: SfS2Cvc → vc_new(context, "SfS2Cvc", RAPP_SHELL_TYPE_READ)
    │   │   → 注册回调: init/connect/terminate/recv/recon/exit
    │   │   → context->shellr_instance = instance
    │   └─ 写通道: SfC2Svc → vc_new(context, "SfC2Svc", RAPP_SHELL_TYPE_WRITE)
    │       → context->shellw_instance = instance
    │
    ├─ Logon通道:
    │   ├─ 读通道: SfS2Clg → vc_new(context, "SfS2Clg", RAPP_LOGON_TYPE_READ)
    │   │   → context->logonr_instance = instance
    │   └─ 写通道: SfC2Slg → vc_new(context, "SfC2Slg", RAPP_LOGON_TYPE_WRITE)
    │       → context->logonw_instance = instance
    │
    ├─ 剪贴板通道:
    │   └─ aec_rdpclip_init() → 注册剪贴板虚拟通道
    │
    ├─ 音频播放通道:
    │   └─ aec_rdpsnd_init() → nvc_rdpsnd_instance_new()
    │       → nvc_rdpsnd_register_device() → 注册rdpsnd虚拟通道
    │
    ├─ 音频录音通道:
    │   └─ aec_audin_init() (`aec_audin.c:395`) → 注册"SfAudIn"虚拟通道
    │
    ├─ USB重定向通道:
    │   └─ aec_usb_init() → 注册USB虚拟通道
    │
    ├─ 串口重定向通道:
    │   └─ aec_serial_init() → 注册串口虚拟通道
    │
    ├─ 多媒体通道:
    │   └─ aec_tsmf_init() → 注册多媒体虚拟通道
    │
    └─ 多媒体文件重定向通道:
        └─ aec_mmfr_init() → 注册mmfr虚拟通道

通道选项:
    instance->options = CHANNEL_OPTION_ENCRYPT_RDP | CHANNEL_OPTION_INITIALIZED

NGS连接建立后虚拟通道激活:
    ngs_connect()成功 → NGS协议栈协商虚拟通道
    → 服务器端SfRdpwsx → WsxOpenVirtualChannel()
    → RDP协议栈打开对应虚拟通道
    → 通道连接成功回调:
        ├─ shell_connect_callback → onChannelConnected(NGS_VC_TYPE_SHELLR/SHELLW)
        ├─ logon_connect_callback → onChannelConnected(NGS_VC_TYPE_LOGONR/LOGONW)
        ├─ rdpsnd_connected → onChannelConnected(NGS_VC_TYPE_SOUND)
        └─ audin_connect_callback → onChannelConnected(NGS_VC_TYPE_AUDIN)

通道数据收发:
    发送: aec_shell_send() (`aec_shell.c:414`) / aec_logon_send() (`aec_logon.c:290`) / aec_audin_send() (`aec_audin.c:655`)
        → ngs_svc_send_data(priority=HIGH, timeout=5s)
    接收: shell_recv_callback() (`aec_shell.c:255`) / logon_recv_callback() (`aec_logon.c:121`)
        → stream_read → JNI回调Java process()

Windows端虚拟通道架构:
    → SfRdpwsx::WsxOpenVirtualChannel → 打开RDP虚拟通道
    → CDesktopProxy::BuildChannelAndThread() → 创建通道收发线程
        ├─ RemoteAppRdpRecv线程: WTSVirtualChannelRead → s_pRecvBuf(LoopBuffer 64KB)
        │   → 解析CHANNEL_MSG_HEADER → ShellWndMsgCall → RdpMsgCall分派
        └─ RemoteAppRdpSend线程: s_pSendBuf(LoopBuffer 64KB) → WTSVirtualChannelWrite
    → CDesktopProxy 6个分发表:
        ├─ s_ShellWndMsgCallTable (`DesktopProxy.cpp:204`): Shell窗口消息(2项)
        │   → WM_CHANNEL_RECV_MSG → RdpMsgCall
        │   → WM_SHELL_SOCKET → AgentMsgCall
        ├─ s_RdpMsgCallTable (`DesktopProxy.cpp:221`): RDP协议消息(28项)
        │   → CMT_SESSION_CONFIG_OK/CMT_START_APP/CMT_STOP_RAPP/CMT_SET_WORKAREA等
        ├─ s_AgentMsgCallTable (`DesktopProxy.cpp:212`): Agent通讯消息(4项)
        │   → SMT_AGENT_HEARTBEAT/SMT_AGENT_FILEMSG/SMT_AGENT_RCMSG/SMT_AGENT_ASSISTANCE
        ├─ s_NormalWndMsgCallTable (`DesktopProxy.cpp:255`): 普通窗口消息(40+项)
        │   → WM_DESTROY/WM_TIMER/WM_APPWIN_CREATE/WM_APPWIN_DESTROY等
        ├─ s_TimerMsgCallTable (`DesktopProxy.cpp:314`): 定时器消息
        │   → IDT_SHELL_INIT_TIMER/IDT_CLIENT_HB_TIMER/IDT_AGENT_HB_TIMER等
        └─ s_CopyDataMsgCallTable: COPYDATA消息
            → 远程应用启动结果/打印完成/窗口钩子结果
    → ShellMsgChannel::DeliverMsgToShellMainWnd() (`ShellMsgChannel.cpp:31`) → PostMessage/SendMessage/SendMessageTimeout
    → ChannelMsgFilter::FilterMsg() (`ChannelMsgFilter.cpp:236`) → 消息过滤
        ├─ CMobileChannelMsgFilter: 移动端消息过滤(CMT_SHOW_KBD等)
        └─ 图标数据重建(32bit→24bit转换)
    → SfRemoteAppInit → 进程管理/AppProcManager
```

**关键组件**:
- `ngs_svc_register_instance()`: NGS虚拟通道注册API
- `vc_new()`: 创建虚拟通道实例(Shell/Logon复用)
- `ngs_svc_send_data()`: 虚拟通道数据发送(priority=HIGH, timeout=5s)
- `CHANNEL_OPTION_ENCRYPT_RDP|CHANNEL_OPTION_INITIALIZED`: 通道选项
- `CDesktopProxy` (`DesktopProxy.h:127`): Windows端消息分发中心，6个分发表
- `LoopBuffer` (`loopbuffer.h:11`): 环形缓冲区，通道数据收发缓存(64KB)
- `ShellMsgChannel` (`ShellMsgChannel.cpp`): Windows端Shell消息投递(PostMessage/SendMessage)
- `DeliverMsgToShellMainWnd()` (`ShellMsgChannel.cpp:31`): Shell主窗口消息投递
- `VDPostMessage()` (`ShellMsgChannel.cpp:124`): 通过SfRemoteAppInit窗口路由消息(WM_COPYDATA)
- `ChannelMsgFilter` (`ChannelMsgFilter.cpp`): 消息过滤器(区分PC/移动端)

---

### 41. 远程应用的分辨率同步流程

```
客户端分辨率变化(Android端):
    → Android屏幕旋转/分辨率变化
    → RdpConn检测到显示参数变化
    → RdpConn.sendSrapResolutionReq(width, height)
    → JNI rdpconn_srap_resolution_send() (`aec_conn.c:877`) → send_srap_resolution_req() (`aec_srap.c:160`)
    → ngs_cmd_send_srap_resolution(handle, SRAP_SEND_TIMEOUT_MAX, width, height)
    → SRAP代理接收分辨率变更请求 → 转发到VM

服务器端处理(Windows):
    → CDesktopProxy接收到CMT_SET_WORKAREA消息
    → s_RdpMsgCallTable分派 → OnRdpClientSetWorkarea() (`DesktopProxy.h:1019`)
    → DoSetWorkarea(RECT* pRect) → 设置工作区域
        ├─ 移动端: SystemParametersInfo(SPI_SETWORKAREA, 0, pRect, SPIF_SENDCHANGE)
        └─ PC端: OnRdpClientSetWorkareaForWinPc() (`DesktopProxy.h:1027`)
    → 调整VM桌面分辨率 → ChangeDisplaySettingsEx
    → 发送显示变更通知回客户端

SRAP分辨率回调:
    → ngs_register_resolution_callback(handle, srap_resolution_callback) (`aec_srap.c:114`)
    → srap_resolution_callback(handle, width, height):
        ├─ 释放旧Bitmap内存
        │   → AndroidBitmap_unlockPixels(env, context->bitmap)
        │   → DeleteGlobalRef(env, context->bitmap)
        ├─ JNI回调Java: dealSrapResolution(width, height)
        └─ Java层:
            ├─ 创建新Bitmap(新分辨率尺寸)
            ├─ RdpConn.resizeWindow(bitmap, width, height)
            │   → JNI rdpconn_window_resize() (`aec_conn.c:911`)
            │   → 替换context->bitmap为新Bitmap
            │   → AndroidBitmap_lockPixels() → 锁定新Bitmap像素
            │   → ngs_swgdi_resize(handle, bmp_addr, width, height)
            │   → 更新GDI渲染缓冲区尺寸
            └─ 重新开始渲染循环

窗口大小调整:
    → RdpView.onSizeChanged → 触发分辨率同步
    → FINISH_RESOLUTION_DELAY(300ms) → 防抖，避免频繁设置
```

**关键组件**:
- `send_srap_resolution_req()` (`aec_srap.c:160`): 发送SRAP分辨率变更请求
- `ngs_cmd_send_srap_resolution()`: NGS协议栈分辨率命令
- `srap_resolution_callback()` (`aec_srap.c:114`): SRAP分辨率变更回调
- `rdpconn_window_resize()` (`aec_conn.c:911`): JNI窗口大小调整
- `ngs_swgdi_resize()`: GDI渲染缓冲区尺寸更新
- `CDesktopProxy::OnRdpClientSetWorkarea()` (`DesktopProxy.h:1019`): Windows端工作区域设置
- `CDesktopProxy::OnRdpClientSetWorkareaForWinPc()` (`DesktopProxy.h:1027`): PC端工作区域设置
- `SystemParametersInfo(SPI_SETWORKAREA)`: Windows API设置工作区域
- `FINISH_RESOLUTION_DELAY(300ms)`: 分辨率变更防抖

---

### 42. 远程应用的DPI同步流程

```
客户端DPI变化(Android端):
    → Android系统DPI/密度变化
    → DipToPx.dip2px()/px2dip() → DPI转换工具
    → context.getResources().getDisplayMetrics().density → 获取当前密度
    → 通过Shell通道发送DPI信息到服务器
    → RdpConn.sendVCPacket(NGS_VC_TYPE_SHELLW, dpi_data)

服务器端DPI处理(Windows):
    → SfRemoteAppShell → Shell通道接收DPI变更消息
    → InitDeskSetting → 初始化桌面设置(注册表/文件权限)
    → VDAgent处理DPI同步(`vDesktopServ/RVLAgent/vdagent/`):
        ├─ VDAgent::handle_local_sync_dpi_request(`vdagent.cpp:4936`) → 处理DPI同步请求
        ├─ SyncDpiSetting (`sync_dpi_setting.h:41`) → DPI同步设置类:
        │   ├─ Init() (`sync_dpi_setting.cpp:491`) → 初始化DPI同步参数
        │   ├─ GetSyncDpi() (`sync_dpi_setting.cpp:314`) → 获取同步DPI值
        │   ├─ RequestSyncDpi() (`sync_dpi_setting.cpp:545`) → 请求DPI同步
        │   ├─ Run() (`sync_dpi_setting.cpp:409`) → 执行DPI同步流程
        │   └─ SyncClientDpi() (`sync_dpi_setting.cpp:1193`) → 客户端DPI同步
    → 调整系统DPI设置:
        ├─ 修改注册表 DPI: HKCU\Control Panel\Desktop\LogPixels
        ├─ DisplayConfigSetDeviceInfo → 设置显示配置
        ├─ 修改注册表: HKCU\Control Panel\Desktop\WindowMetrics
        ├─ 修改显示缩放: SetDPI/system DPI
        ├─ 应用图标/字体缩放调整
        └─ 通知应用窗口DPI变更 → WM_DPICHANGED广播

DPI信息在连接参数中的传递:
    → rdp_settings_init() → 读取RdpConn中的DPI参数
    → conn_settings → 包含客户端DPI信息
    → ngs_connect() → 连接协商时交换DPI信息
    → 服务器根据客户端DPI调整应用窗口缩放比例
```

**关键组件**:
- `DipToPx`: Android DPI/像素转换工具
- `conn_settings`: 连接参数中包含DPI信息
- `InitDeskSetting`(Windows端): 桌面初始化设置
- `VDAgent::handle_local_sync_dpi_request` (`vdagent.cpp:4936`): VDAgent DPI请求处理
- `SyncDpiSetting` (`sync_dpi_setting.h:41`): Windows端DPI同步设置类(注册表/DisplayConfig)
- `SyncDpiSetting::Init()` (`sync_dpi_setting.cpp:491`): DPI同步初始化
- `SyncDpiSetting::SyncClientDpi()` (`sync_dpi_setting.cpp:1193`): 客户端DPI同步执行
- `WM_DPICHANGED`: Windows DPI变更广播消息
- `HKCU\Control Panel\Desktop\LogPixels`: DPI注册表键

---

### 43. 远程应用的会话水印刷新流程

```
服务器端水印启动(Windows):
    → ShellUserPolicy → Shell_SetUserPolicy(xml) 解析用户策略XML
    → 填充 g_dwaterMarkInfo (WATERMARK_INFO结构, `ShellUserPolicy.h:17`):
        ├─ waterMarkSetting[7]: 显示掩码(屏幕水印/VDI账号/时间/GuestIP/MAC/VDC时间/多重水印)
        ├─ waterMarkTypeFace[7]: 字体大小
        ├─ WaterMarkFont[129]: 字体(宋体/楷体/黑体)
        ├─ waterMarkTran[7]: 透明度
        ├─ waterMarkSlope[7]: 倾斜角度(-90~90)
        ├─ waterMarkColor[7]: 字体颜色(6位16进制)
        ├─ waterMarkContent[151]: 自定义显示内容(原始46字符,UTF-8最大150字节)
        └─ waterMarkUsername[129]: VDI账号名
    → CDesktopProxy::Init() → 启动水印进程
        ├─ 构造命令行参数: WinserverWaterMark.exe /setting /typeface /font /tran /slope /color /content /username
        │   → 从g_dwaterMarkInfo各字段提取参数 (`DesktopProxy.cpp:412-428`)
        └─ CreateProcess → 启动WinserverWaterMark.exe进程

水印进程(WinserverWaterMark.exe):
    → WinserverWaterMark.exe (`WinserverWaterMark/waterMark.h:102`):
    → waterMark构造函数 (`waterMark.cpp:81`) → 初始化水印对象
    → ReadWaterMarkSettingInfo() (`waterMark.cpp:244`) → 读取命令行水印设置(COMMAND_LINE_PARAM)
    → 解析参数:
        ├─ uiType: 0=斜体水印, 1=矩形水印
        ├─ 边框配置 → GetOutlineConfigInfo() (`waterMark.cpp:229`)
        └─ 自定义内容/VDI账号/时间/IP/MAC
    → InitWaterMarkInfo() (`waterMark.cpp:210`) → 初始化WATER_MARK_INFO结构
    → CalcWaterMarkSize() → 计算水印尺寸
    → register_class() (`waterMark.cpp:116`) → 注册窗口类"waterMark_wclass"
    → waterMark::Create() (`waterMark.cpp:136`) → 创建水印窗口:
        ├─ CreateWindowEx → 创建透明叠加窗口
        │   → WS_EX_TRANSPARENT | WS_EX_TOPMOST | WS_EX_LAYERED
        └─ SetTimer → 创建定时刷新定时器(m_isRedrawTimerExist)

水印绘制:
    → UpdateWaterMark() (`waterMark.cpp:506`) → 刷新水印
    → DrawSingleWaterMark() (`waterMark.cpp:758`) / DrawMultiWaterMark() (`waterMark.cpp:808`):
        ├─ GDI+ Graphics对象创建 → InitGdiplus()
        ├─ 设置字体(WATER_MARK_INFO.wzFontName)
        ├─ 设置颜色(bColorR/G/B)和透明度(bTransparence)
        ├─ 旋转变换(waterMarkSlope角度)
        ├─ 绘制文字内容 → SetWaterMarkContent() (`waterMark.cpp:707`)
        │   → 包含: VDI账号/时间/IP/MAC/自定义内容
        ├─ 边框绘制(bAddOutLine → DrawRectangle)
        └─ 铺满整个桌面(平铺绘制)

水印定时刷新:
    → WindowProc() (`waterMark.cpp:455`) → WM_TIMER → UpdateWaterMark()
    → 更新时间信息 → 重绘水印
    → 水印覆盖在远程应用窗口上方(WS_EX_TRANSPARENT穿透点击)
    → FindWindowA("WINSERVERWATERMARK", "WinserverWaterMark") → 查找水印窗口 (`DesktopProxy.cpp:6502`)

水印开关控制:
    → Shell_SetUserPolicy重新下发策略 → 更新g_dwaterMarkInfo
    → waterMarkSwitch位控制 → 启动/停止水印进程
    → 水印渲染在服务器端完成 → 客户端接收图像已含水印
```

**关键组件**:
- `WATERMARK_INFO` (`ShellUserPolicy.h:17`): 水印参数结构(9个WCHAR字段: setting/typeface/font/tran/slope/color/content/username)
- `g_dwaterMarkInfo` (`ShellUserPolicy.cpp:57`): 全局水印信息实例
- `Shell_SetUserPolicy()` (`ShellUserPolicy.h:37`): 解析XML用户策略填充水印参数
- `WinserverWaterMark.exe`: 独立水印绘制进程(命令行参数传递配置)
- `waterMark` (`waterMark.h:102`): Windows水印类(GDI+绘制)
- `UpdateWaterMark()` (`waterMark.cpp:506`): 定时刷新水印(时间变化驱动)
- `DrawSingleWaterMark()` (`waterMark.cpp:758`)/`DrawMultiWaterMark()` (`waterMark.cpp:808`): 单/多重水印绘制
- `SetWaterMarkContent()` (`waterMark.cpp:707`): 水印文字内容设置
- `WindowProc()` (`waterMark.cpp:455`): 水印窗口消息处理(WM_TIMER驱动刷新)
- `InitGdiplus()/CleanupGdiplus()`: GDI+初始化/清理

---

### 44. 远程应用的单点登录（SSO）流程

```
连接建立时凭据获取:
    → 用户登录EasyConnect → VPN认证获取sid/token
    → TsComm::queryRcConf → 查询资源配置 → 返回用户凭据
    → conn_settings → 存储vpn_username(默认"sid")
    → Logon通道建立:
        ├─ aec_logon_init() (`aec_logon.c:254`) → 注册SfS2Clg(读)/SfC2Slg(写)通道
        ├─ logon_connect_callback → onChannelConnected(NGS_VC_TYPE_LOGONR/LOGONW)
        └─ Logon通道承载SSO凭据交换

服务器端SSO处理(Windows - RemoteAppSSO):
    → SfRdpwsx::WsxLogonNotify → 登录通知
    → sfrdpwsx.dll (`sfrdpwsx.cpp`) → 拦截WsxGetConnectionProperty (`sfrdpwsx.cpp:53`)
        ├─ 加载原始rdpwsx.dll → 转发非SSO调用
        └─ SSO模式 → 返回登录重定向器CLSID
    → CSSOManager::SetLogin() (`SSOManager.cpp:37`) → 启动SSO管理:
        ├─ CSSSOProcess::BeginThread() → 启动SSO监视线程
        ├─ 初始化共享内存(g_shareMemSize/g_dataCount)
        └─ 创建hook窗口 → 监控应用启动
    → ShellSSOMutex互斥体 (`DesktopProxy.cpp:100`) → 防止重复登录处理

SSO凭据注入 - IE浏览器自动登录:
    → SSOClientBHO → IE浏览器BHO(Browser Helper Object)
        ├─ 注册COM组件 → 附加到IE进程
        ├─ 监控IE页面加载 → DWebBrowserEvents2::DocumentComplete
        ├─ SSOHtmlElementEvent → HTML元素事件钩子
        ├─ 读取SSO配置(RemoteSSOConfig → ShareCfg)
        ├─ 解析登录页面表单 → 查找用户名/密码输入框
        ├─ 自动填充凭据 → put_value(用户名/密码)
        └─ 自动提交表单 → submit()/click()

SSO凭据注入 - 应用进程启动:
    → SSOCommon::SSOCreateProcess (`SSOCommon.cpp:93`) → 启动应用进程
        ├─ 传入用户名/密码参数
        ├─ 进程监视(CCSProcessMonitor) → 监控应用生命周期
        └─ SSO_AddProcessID (`SSOCommon.cpp:49`) → 添加进程ID到ProxyIE白名单

SSO配置:
    → RemoteSSOConfig → 读取XML配置
    → ShareCfg → 共享配置(用户名/密码/URL映射)
    → ub_datastruct → 用户绑定数据结构
    → xml/tinyxml → 解析SSO配置XML

SSO清理:
    → CSSOManager::SetLogout() (`SSOManager.cpp:57`) → 关闭SSO:
        ├─ CSSSOProcess::EndThread() → 停止监视线程
        ├─ 清空SSO信息列表(RemoveAll)
        ├─ SendMessage(hookWnd, WM_UNALLHOOK) → 卸载所有钩子
        └─ 关闭hookWnd和hWnd窗口

Android端SSO交互:
    → Logon通道双向通信:
        ├─ 接收: logon_recv_callback() (`aec_logon.c:121`) → 读取type+data
        │   → JNI回调Java: process(NGS_VC_TYPE_LOGONR, type, data)
        ├─ 发送: aec_logon_send() (`aec_logon.c:290`) → ngs_svc_send_data(logonw_instance, 5s, HIGH)
        └─ 凭据交换: 客户端提供加密的用户凭据 → 服务器解密后注入应用
```

**关键组件**:
- `CSSOManager`: SSO管理器(Windows端)，控制SSO生命周期
- `CSSSOProcess`: SSO监视进程，监控应用启动/退出
- `SSOClientBHO`: IE浏览器助手对象，自动填充登录表单
- `SSOHtmlElementEvent`: HTML元素事件钩子，监听DOM事件
- `RemoteSSOConfig/ShareCfg`: SSO配置(用户名/密码/URL规则)
- `SSOCreateProcess` (`SSOCommon.cpp:93`): 带凭据的应用进程创建
- `SSO_AddProcessID` (`SSOCommon.cpp:49`): 进程ID白名单管理
- `sfrdpwsx.dll` (`sfrdpwsx.cpp`): RDP扩展DLL，拦截WsxGetConnectionProperty (`sfrdpwsx.cpp:53`)返回登录重定向器CLSID
- `ShellSSOMutex` (`DesktopProxy.cpp:100`): SSO互斥体防止重复登录
- `aec_logon_send()` (`aec_logon.c:290`)/`logon_recv_callback()` (`aec_logon.c:121`): Logon通道SSO数据收发


## 模块依赖关系图

```
┌─────────────────────────────────────────────────────────────────────┐
│                      Android Application Layer                       │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────┐  │
│  │ AuthActivity │  │ConnectActivity│ │RcNavActivity │  │ Settings │  │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘  └────┬─────┘  │
└─────────┼──────────────────┼──────────────────┼──────────────┼────────┘
          │                  │                  │              │
          ▼                  ▼                  ▼              ▼
┌───────────────────────────────────────────────────────────────────────┐
│                          Service Layer                                 │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────┐  │
│  │  RdpManager  │  │SettingManager│  │ DataManager  │  │Log/Logger│  │
│  └──────┬───────┘  └──────┬───────┘  └──────────────┘  └──────────┘  │
└─────────┼──────────────────┼──────────────────────────────────────────┘
          │                  │
          ▼                  │
┌───────────────────────────────────────────────────────────────────────┐
│                        Protocol Layer (Java)                          │
│  ┌──────────────────────────────────────────────────────────────────┐ │
│  │                      TgsConn / NgsConn                           │ │
│  │  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐│ │
│  │  │ Display  │ │ Inputs   │ │  Sound   │ │ Clipboard│ │   USB    ││ │
│  │  │ Channel  │ │ Channel  │ │ Channel  │ │ Channel  │ │ Channel  ││ │
│  │  └──────────┘ └──────────┘ └──────────┘ └──────────┘ └──────────┘│ │
│  └──────────────────────────────────────────────────────────────────┘ │
└───────────────────────────────────────────────────────────────────────┘
          │
          ▼ (JNI)
┌───────────────────────────────────────────────────────────────────────┐
│                       Native Layer (C/C++)                            │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────────────────┐│
│  │   libatgs    │  │   libangs    │  │        libaecbase            ││
│  │  (TGS协议)   │  │  (NGS协议)   │  │  (基础库: log/lock/mem/thread)││
│  └──────┬───────┘  └──────┬───────┘  └──────────────────────────────┘│
│         │                 │                                           │
│         ▼                 ▼                                           │
│  ┌──────────────────────────────────────────────────────────────────┐ │
│  │                     Third-party Libraries                          │ │
│  │  FFmpeg | MIX264 | OpenSSL | libusb | ALSA | Pixman | GLib       │ │
│  └──────────────────────────────────────────────────────────────────┘ │
└───────────────────────────────────────────────────────────────────────┘
```

---

## 日志文件

所有日志文件默认存放在 `/sdcard/sangfor/` 目录下：

| 日志文件 | 存放路径 | 说明 | 格式 |
|---------|---------|------|------|
| AndroidClient.log | /sdcard/sangfor/ | Java 层主日志文件 | "时间 [ pid/ tid ] 级别 TAG: 日志内容" |
| process/*.log | /sdcard/sangfor/process/ | 各进程独立日志 | 与主日志格式相同 |
| logcat.log | /sdcard/sangfor/history_logs/ | 历史 logcat 日志（最多10个文件，每个≤5MB） | threadtime 格式 |
| crash/*.log | /sdcard/sangfor/crash/ | 崩溃日志文件 | 包含完整的 logcat 输出 |
| DeviceInfo.log | 打包时生成 | 设备信息日志 | Android 版本、型号等 |
| appversion.log | 打包时生成 | 应用版本日志 | 当前版本号 |

### 日志级别

| 级别 | 值 | 说明 |
|------|---|------|
| ERROR | 0 | 错误日志 |
| WARN | 1 | 警告日志 |
| INFO | 2 | 信息日志（Release 默认） |
| DEBUG | 3 | 调试日志（Debug 默认） |

### 日志接口

```java
// Java 层日志 API（位于 Log.java）
Log.error(String tag, String msg);
Log.warn(String tag, String msg);
Log.info(String tag, String msg);
Log.debug(String tag, String msg);

// 打包日志
Log.packLogs(File zipFile);

// 设置日志级别
Log.enableDebugLevel(Context context, boolean enable);
```


## 技术栈

### 编程语言
- **Java**: Android 应用层主要语言（403 个源文件）
- **C/C++**: Native 层协议实现（约 4285 个源文件）
- **JNI**: Java 与 Native 交互层

### 构建系统
- **Gradle**: 3.2.0 版本
- **NDK**: Android NDK 构建
- **Android SDK**: compileSdkVersion 28, minSdkVersion 26, targetSdkVersion 26

### UI 框架
- **Android SDK**: 原生 UI 组件
- **SurfaceView**: 远程桌面渲染
- **OpenSL ES**: 音频播放和录制

### 网络协议
- **TGS (TangGu SPICE)**: 自研 SPICE 协议变体
- **NGS (Next Generation SPICE)**: 新一代 SPICE 协议
- **USBIP**: USB 重定向协议
- **SSL/TLS**: 加密传输

### 编解码
- **视频**: MJPEG, GLZ, H.264 (MIX264), FFmpeg
- **音频**: CELT, Opus, PCM, ADPCM

### 第三方库
| 库名称 | 用途 |
|--------|------|
| OpenSSL | SSL/TLS 加密 |
| FFmpeg | 视频解码 |
| libusb | USB 设备访问 |
| ALSA | 音频输入输出 |
| GLib | 基础数据结构 |
| Pixman | 图像操作 |
| ZXing | 二维码扫描 |

### 硬件加速
- **Rockchip VPU**: 视频硬件解码（RK30 平台）
- **SGAX**: 硬件加速渲染框架


## 关键代码位置索引

### 入口与初始化

| 功能 | 文件位置 |
|------|----------|
| Application 入口 | `src/com/sangfor/vpn/client/service/manager/SFApplication.java` |
| 主 Activity | `src/com/sangfor/vdi/client/tablet/ConnectActivity.java` |
| 认证界面 | `src/com/sangfor/vdi/client/tablet/AuthActivity.java` |
| Native 库加载 | `SFApplication.java:117-161` (static 块) |

### 协议连接

| 功能 | 文件位置 |
|------|----------|
| TGS 连接 | `src/com/sangfor/vpn/rdp/proto/TgsConn.java` |
| NGS 连接 | `src/com/sangfor/vpn/rdp/proto/NgsConn.java` |
| TGS Native 实现 | `jni/spice/src/gtk/spice-session.c` |
| NGS Native 实现 | `jni/agent/aec_conn.c` |

### 虚拟通道

| 功能 | Java 位置 | Native 位置 |
|------|-----------|-------------|
| 显示通道 | TgsConn.java | jni/spice/src/gtk/channel-display.c |
| 输入通道 | TgsConn.java | jni/spice/src/gtk/channel-inputs.c |
| 音频播放 | SoundVChannel.java | jni/spice/src/gtk/channel-playback.c |
| 音频录制 | AudinVChannel.java | jni/agent/audin/aec_audin.c |
| 剪贴板 | ClipboardVChannel.java | jni/agent/clip/aec_clip.c |
| USB 重定向 | USBDeviceVChannel.java | jni/agent/usb/aec_usb.c |
| 多媒体重定向 | TsmfVChannel.java | jni/cross-platform/spice/libspice_nvc/mmr/ |

### 日志系统

| 功能 | 文件位置 |
|------|----------|
| Java 日志 | `src/com/sangfor/vpn/client/service/utils/logger/Log.java` |
| Native 日志 | `jni/common/base/aec_log.c` |
| 崩溃收集 | `Log.java:84-105` (CrashHandler) |
| BugReport | `src/com/sangfor/vpn/rdp/util/BugReportLog.java` |


## 构建说明

### 编译命令

```bash
# Debug 版本
./gradlew assembleDebug

# Release 版本
./gradlew assembleRelease
```

### 输出位置

- Debug APK: `build/outputs/apk/debug/VDIClient.apk`
- Release APK: `build/outputs/apk/release/VDIClientTablet.apk` 或 `VDIClientPhone.apk`

### 版本配置

版本信息配置在 `auto_version.properties` 文件中：
- `vdi.client.version`: VDI 客户端版本
- `app.version`: 应用版本
- `country.version`: 国家版本（0=国内，1=海外）


## 相关文档

- AndroidManifest.xml: 应用权限和组件声明
- build.gradle: 构建配置详情
- proguard.cfg: 代码混淆配置

