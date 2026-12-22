# 终端业务功能知识库

> 用途：判断终端类型对功能的支持情况、定位功能配置开关位置（vdc 控制台/终端系统设置），快速排除"功能不支持/配置未开启"类问题。有些问题可以引导用户修改配置来修复问题。另含终端**硬件功能特性**（按 SN 前缀查具体型号的系统/CPU/网卡/唤醒/分辨率等能力）。

## 阅读约定

- 功能支持矩阵中：`√` = 支持，`×` = 不支持，其他文本描述该终端对该功能的具体支持细节
- 功能配置说明中"配置开关"列：vdc 控制台路径表示在 VDC 控制台配置；终端系统设置路径表示在客户端本地配置
- **agent 使用约定**：oracle 第三步读 context 中"终端类型"→按本文件"功能支持矩阵"快速判断问题涉及的功能是否被该终端支持；如不支持，直接排除"该功能异常"假设；如支持但行为异常，查"功能配置说明"定位配置开关位置，引导"配置未开启/配置错误"假设验证，或者引导切换更适合用户场景的配置来验证（如：用户问题`windows客户端接入linux虚拟机画质模糊`-> 分析日志当前图像画质的配置 -> 引导用户修改画质的配置增强图像编码画质 ）
- **查询具体型号硬件能力**（系统类型/CPU核数/网卡/网络唤醒/定时开关机/最大分辨率/多屏/显示输出口等）时，按终端 SN 前缀（前三字符）查「终端的硬件功能特性」章节的 SN 表，判断该型号是否具备对应硬件能力，避免把"硬件不支持"误判为软件故障
- 终端系统版本兼容性判定：按本文「客户端系统版本兼容性清单」表格逐项比对架构、系统版本和 VDI 版本，不在规则包中调用或执行判定脚本。

## 业务功能支持矩阵

（业务功能 × 终端类型，单元格内容表示该终端对该功能的支持情况）

| 业务功能 | android4瘦终端 | android8瘦终端 | debian瘦终端 | linux客户端 | mac客户端 | windows客户端 | aPhone客户端 | iPhone客户端 |
|---|---|---|---|---|---|---|---|---|
| 扩展屏 | × | × | √ | √ | × | √ | × | × |
| 资源类型 | 支持独享桌面、共享桌面、sbc1远程应用 | 支持独享桌面、共享桌面、sbc1远程应用 | 仅支持独享桌面 | 支持独享桌面<br>支持sbc1远程应用<br>支持sbc2远程应用<br>支持windows远程应用 | 支持独享桌面<br>支持sbc1远程应用<br>支持sbc2远程应用 | 支持独享桌面<br>支持sbc1远程应用<br>支持sbc2远程应用<br> | 支持独享桌面、共享桌面、sbc1远程应用、远程桌面 | 支持独享桌面、共享桌面、sbc1远程应用、远程桌面 |
| 认证方式 | 支持用户名密码、数字证书/Dkey认证、外部认证、硬件特征码、短信认证、令牌认证、图像校验码、终端认证、TOTP认证 | 支持用户名密码、数字证书/Dkey认证、外部认证、硬件特征码、短信认证、令牌认证、图像校验码、终端认证、TOTP认证 | 仅支持用户名密码、外部认证、图像校验码，短信认证、硬件特征码、TOTP认证 | 支持用户名密码、外部认证、硬件特征码、短信认证、令牌认证、图像校验码、TOTP认证 | 支持用户名密码、数字证书、外部认证、硬件特征码、短信认证、令牌认证、图像校验码（注意DKEY认证不支持）、TOTP认证 | 支持用户名密码、数字证书/Dkey认证、外部认证、硬件特征码、短信认证、令牌认证、图像校验码、TOTP认证 | 支持用户名密码、数字证书、外部认证、硬件特征码、短信认证、令牌认证、TOTP认证 | 支持用户名密码、数字证书、外部认证、硬件特征码、短信认证、令牌认证、TOTP认证 |
| 定时开机 | √，内外网配置一样才生效 | √，内外网配置一样才生效 | √，std-320、std-220等arm架构的debian瘦终端支持，std-500、std-600、std-620、std-720都不支持 | × | × | × | × | × |
| 定时关机 | √ | √ | √，std-320、std-220等arm架构的debian瘦终端支持，std-500、std-600、std-620、std-720都不支持 | × | × | × | × | × |
| 远程唤醒 | √ | × | √，std-320、std-220等arm架构的debian瘦终端支持，std-500、std-600、std-620、std-720都不支持 | × | × | × | × | × |
| 单点登录（开机进入桌面） | √ | √ | √ | √ | √ | √ | √ | √ |
| 上电自启动 | 只要有一个VDC配置了加电自启，就可以支持 | 只要有一个VDC配置了加电自启，就可以支持 | √，std-320、std-220等arm架构的debian瘦终端支持，std-500、std-600、std-620、std-720都不支持 | × | × | × | × | × |
| 一体化关机 | √ | √ | √ | × | × | √，装利旧一体化组件才支持 | × | × |
| 允许自定义开机动画 | √，内外网配置一样才生效 | √，内外网配置一样才生效 | √（VDI5.3.3及以后） | × | × | × | × | × |
| 多会话（同时访问多个资源） | × | × | × | √ | × | √(VDI5.4.0及以后） | × | × |
| 是否允许显示桌面 | √ | √ | × | × | × | × | × | × |
| 是否允许安装应用 | √ | √ | × | × | × | × | × | × |
| 新终端允许接入 | √ | √ | √ | × | × | × | × | × |
| 新终端禁止接入 | √ | √ | √ | × | × | × | × | × |
| 新终端接入需要密码 | √ | √ | √ | × | × | × | × | × |
| 修改设置需要密码 | √ | √ | √ | × | × | × | × | × |
| 修改登录信息需要密码 | √ | √ | √ | × | × | × | × | × |
| 自动下载安装系统更新 | √ | √ | √ | × | × | × | × | × |
| 开机自动运行客户端 | √ | √ | √ | × | × | √ | × | × |
| 允许终端更换壁纸 | √ | √ | × | × | × | × | × | × |
| 长时间未登录的终端，自动从终端管理列表中移除 | √ | √ | √ | × | × | × | × | × |
| 终端代理模式 | √ | √ | √ | × | × | × | × | × |
| 双网隔离设置 | √ | √ | × | × | × | × | × | × |
| 允许用户选择自动登录 | √ | √ | √ | √ | × | √ | × | × |
| 允许用户选择保存密码 | √ | √ | √ | √ | × | √ | × | × |
| webagent 选路 | √ | √ | × | √ | × | × | × | × |
| 防中间人攻击 | × | × | × | × | × | × | × | × |
| 上报终端信息 | √ | √ | √ | √ | √ | √ | × | × |
| 终端权限配置 | √ | √ | √ | × | × | × | × | × |
| 控制台瘦终端关机 | √ | √ | √ | × | × | × | × | × |
| 控制台瘦终端关机并关闭所关联的虚拟机 | √ | √ | √ | × | × | × | × | × |
| 获取瘦终端日志 | √ | √ | √ | √ | √ | × | × | × |
| 瘦终端首次开机向导 | √ | √ | × | × | × | × | × | × |
| 中英文输入法切换 | √ | √ | √ | √ | × | × | × | × |
| 瘦终端反向调试 | √ | √ | √ | × | × | × | × | × |
| 瘦终端时间与VDC同步 | √ | √ | √ | × | × | × | × | × |
| 手动设置网络 | √ | √ | √ | × | × | × | × | × |
| DHCP设置网络，并获取VDC地址 | √ | √ | √ | × | × | × | × | × |
| WIFI网络设置 | × | × | × | × | × | × | × | × |
| IPv6 | √（VDI5.9.0及以后） | √（VDI5.9.0及以后） | √（VDI5.9.0及以后） | √（VDI5.9.0及以后） | √（VDI5.9.0及以后） | √（VDI5.9.0及以后） | × | × |
| 瘦终端本地分辨率设置 | √ | √ | √ | √ | √ | √ | × | × |
| 瘦终端恢复出厂设置 | √ | √ | √ | × | × | × | × | × |
| 屏保功能 | √ | √ | √ | × | × | × | × | × |
| 瘦终端导出日志到本地 | √ | √ | √ | × | × | × | × | × |
| 双网物理隔离 | √，部分盒子内置切换器 | √，部分盒子内置切换器 | √，部分std-320盒子内置切换器 | × | × | × | × | × |
| 管理员发系统通知 | √ | √ | √ | √ | √（VDI5.3.7及以后） | √ | × | × |
| 自助运维 | √ | √ | √ | √ | × | √ | × | × |
| 网络状态 | √（VDI5.4.10及以后） | √（VDI5.4.10及以后） | √（VDI5.4.10及以后） | √（VDI5.4.10及以后） | √（VDI5.4.10及以后） | √（VDI5.4.10及以后） | × | × |
| 零信任对接 | × | × | × | √ | √（VDI5.5.1及以后） | √（VDI5.5.1及以后） | × | × |
| USB例外名单-高级名单 | √ | √ | √ | √ | √ | √（VDI5.9.0及以后） | × | × |
| USB例外名单-高拍仪/摄像头名单 | √ | √ | √ | √ | √ | √ | × | × |
| USB例外名单-映射名单 | √（VDI5.9.0及以后） | √（VDI5.9.0及以后） | √（VDI5.9.0及以后） | × | × | √，不支持并口，只能通过转成串口或U口映射 | × | × |
| 高拍仪优化 | √ | √ | √ | √ | √，VDI5.9.8版本开始支持 | √ | × | × |
| 手写板（DisplayLink） | × | × | std-600、std-620、std-720盒子支持 | × | × | × | × | × |
| sbc3.0 | × | × | √ | √ | √，VDI5.9.8版本开始支持 | √ | × | × |
| USB存储权限控制 | √ | √ | √ | √ | √，VDI5.9.8版本开始支持 | √ | × | × |
| USB光驱 | √ | √ | √ | √ | √，VDI5.9.9版本开始支持 | √ | × | × |
| USB智能卡 | √ | √ | √ | √ | √，VDI5.9.10版本开始支持 | √ | × | × |
| USB音频设备 | √ | √ | √ | √ | √，VDI5.9.11版本开始支持 | √ | × | × |
| USB视频设备 | √ | √ | √ | √ | √，VDI5.9.12版本开始支持 | √ | × | × |
| USB打印机 | √ | √ | √ | √ | √，VDI5.9.13版本开始支持 | √ | × | × |
| 其它USB设备 | √ | √ | √ | √ | √，VDI5.9.14版本开始支持 | √ | × | × |
| 允许pc剪贴板 | × | × | × | √ | √ | √ | × | × |
| 允许pc内置磁盘 | × | × | × | √ | × | √ | × | × |
| 允许pc内置光驱 | × | × | × | × | × | √ | × | × |
| 允许并口重定向 | × | × | × | × | × | √ | × | × |
| 允许串口重定向 | × | × | × | × | × | √ | × | × |
| sgax1.0有损协议 （win7 3D虚拟桌面） | √ | √ | √ | √ | √ | √ | × | × |
| sgax1.0无损单流 （win7 3D虚拟桌面） | × | × | √（arm架构的终端不支持，x86结构的支持） | × | × | √ | × | × |
| sgax2有损压缩 | × | × | √ | × | × | √ | × | × |
| sgax2无损单流 （YUV444采样编码） | × | × | √ | × | × | √ | × | × |
| sgax2无损双流 （2个YUV420编码） | × | × | √ | × | × | √ | × | × |
| Windows10和Windows11的3D虚拟机使用2D桌面图像传输协议 | √ | √ | √ | × | × | √（VDI5.5.1及以后） | × | × |
| SDT网络协议 | √ | √ | √ | √ | √ | √ | √ | √ |
| CAD光标优化 | √ | √ | √ | × | × | √ | × | × |
| 相对光标 | × | × | √ | × | × | √ | × | × |
| 音频优化 |  |  |  |  |  | √ |  |  |
| 音频/录音播放 | √ | √ | √ | √ | √ | √ | √ | √ |
| 终端流控设置 |  |  |  |  |  | √ |  |  |
| 磁盘映射 | × | × | × | × | × | √ | × | × |
| 文件夹重定向 | × | × | × | √ | × | x | × | × |
| 视频重定向 | √ | √ | × | × | × | × | × | × |
| 网页flash视频重定向 | √ | √ | × | × | × | × | × | × |
| 网页H5视频重定向 | √ | √ | √（arm架构的终端采用视频重定向，x86架构的终端为网页重定向） | × | × | × | × | × |
| 极域电子屏幕广播 | √ | √ | √（VDI5.5.1及以后） | × | × | × | × | × |
| 极域电子学生演示 | √ | √ | √ | × | × | × | × | × |
| 极域电子视频组播 | √ | √ | √（VDI5.5.1及以后） | × | × | × | × | × |
| 极域离线教学（教师机必须用物理PC） | √ | √ | √（VDI5.5.1及以后） | × | × | × | × | × |
| 课程表切换 | √ | √ | √（VDI5.5.1及以后） | × | × | × | × | × |
| 强制直连虚拟化平台 | √ | √ | √ | √ | √ | √ | × | × |
| 强制VDC代理 | √ | √ | √ | √ | √ | √ | √ | √ |
| 强制AD（负载均衡）代理 | √ | √ | √ | √ | √ | √ | √ | √ |
| 广域网优化（HEDC） | √ | √ | √ | × | √ | √ | √ | × |
| 有损压缩 | √ | √ | √ | √ | √ | √ | √ | √ |
| 隐藏导航条 | √ | √ | √ | √ | x | √ | × | × |
| 虚拟机USB映射列表 | √ | √ | √ | √ | √，VDI5.9.8版本开始支持 | √ | × | × |
| pc防截屏/防录屏 |  | × | × | × | √ | √ | × | × |
| 屏幕水印 | √ | √ | √ | √ | √ | √ | × | × |
| 客户端全屏置顶 | × | × | × | × | × | √ | × | × |
| 打印机代理 | × | × | × | × | × | √ | × | × |
| 虚拟打印 | × | × | × | × | × | √ | × | × |
| 打印机策略（就近打印） | √（VDI5.5.1及以后） | √（VDI5.5.1及以后） | √（VDI5.5.1及以后） | × | × | √（VDI5.5.1及以后） | × | × |
| 客户端支持竖屏 | √ | √ | × | × | × | × | √ | √ |
| 渐进显示 | √（VDI5.5.6及以后） | √（VDI5.5.6及以后） | √（VDI5.5.6及以后） | √（VDI5.5.6及以后） | √（VDI5.5.6及以后） | √（VDI5.5.6及以后） | √（VDI5.5.6及以后） | × |
| 柔性带宽 | √（VDI5.5.3及以后） | √（VDI5.5.3及以后） | √（VDI5.5.3及以后） | × | √（VDI5.5.3及以后） | √（VDI5.5.3及以后） | × | × |
| HEDC视频平滑策略 | √（VDI5.5.6及以后） | √（VDI5.5.6及以后） | √（VDI5.5.6及以后） | √（VDI5.5.6及以后） | √（VDI5.5.6及以后） | √（VDI5.5.6及以后） | √（VDI5.5.6及以后） | × |
| HEDC全屏视频流 | √（VDI5.9.8及以后） | √（VDI5.9.8及以后） | √（VDI5.9.8及以后） | √（VDI5.9.8及以后） | √（VDI5.9.8及以后） | √（VDI5.9.8及以后） | √（VDI5.9.8及以后） | × |
| 金庸视频帧率控制 | √（VDI5.9.8及以后） | √（VDI5.9.8及以后） | √（VDI5.9.8及以后） | √（VDI5.9.8及以后） | √（VDI5.9.8及以后） | √（VDI5.9.8及以后） | √（VDI5.9.8及以后） | × |
| 144帧显示 | × | × | × | × | × | √（VDI5.5.3及以后） | × | × |
| 桌面运维工具优化 | √（VDI5.5.3及以后） | √（VDI5.5.3及以后） | √（VDI5.5.3及以后） | √（VDI5.5.3及以后） | √（VDI5.5.3及以后） | √（VDI5.5.3及以后） | × | × |
| 智能编码优化 | √（VDI5.5.6及以后） | √（VDI5.5.6及以后） | √（VDI5.5.6及以后） | ×（VDI5.5.6及以后） | ×（VDI5.5.6及以后） | ×（VDI5.5.6及以后） | × | × |
| 启用协议加密 | √（VDI5.5.1及以后） | √（VDI5.5.1及以后） | √（VDI5.5.1及以后） | √（VDI5.5.1及以后） | √（VDI5.5.1及以后） | √（VDI5.5.1及以后） | √（VDI5.5.1及以后） | × |

## 终端的硬件功能特性

sn是终端的唯一标记，每种类型的终端其sn的前三个字符是固定。不同类型的终端其对应的硬件存在差异，故其硬件功能特性（系统类型、cpu核数、网卡类型、网络唤醒、定时开关机、最低版本要求、最大分辨率、是否支持多屏、上电自启、显示输出口类型）的支持情况也可能有差别。

终端sn对应的硬件功能特性表：
| SN码前缀（前三个字母） | 型号 | 终端类型  | 终端cpu | 终端系统  | 网卡类型 | 网络唤醒 | 定时开、关机 | 硬件供应商 | 核数 | ROM类型 | 最低版本  | 最大分辨率 | 显示输出口  | 支持双屏 | 上电开机 |
|--------------|------------------|-------------|----------------|-------------|---------|------|--------|-------|----|------------------------|-------------|------------------------------|--------------|------|------|
| 7AI | STD-100 | android4瘦终端 | rk3066 | android 4.2 | 有线 | 否 | 否 | 智微 | 双核 | IWT-RK30 | VDI4.8.0 | 1920x1080 | VGA | 否 | 否 |
| 7CI | AIR-100 | android4瘦终端 | rk3066 | android 4.2 | wifi+有线 | 否 | 否 | 智微 | 双核 | IWT-RK30 | VDI4.8.0 | 1920x1080 | VGA | 否 | 否 |
| 7DI | STD-100 | android4瘦终端 | rk3066 | android 4.2 | 有线 | 否 | 否 | 智微 | 双核 | IWT-RK30 | VDI4.8.0 | 1920x1080 | VGA | 否 | 否 |
| 7EI | AIR-100 | android4瘦终端 | rk3066 | android 4.2 | wifi+有线 | 否 | 否 | 智微 | 双核 | IWT-RK30 | VDI4.8.0 | 1920x1080 | VGA | 否 | 否 |
| 7FI | STD-200 | android4瘦终端 | rk3066 | android 4.2 | 有线 | 否 | 否 | 智微 | 双核 | IWT-RK30 | VDI4.8.0 | 1920x1080 | VGA | 否 | 否 |
| 7GI | AIR-200 | android4瘦终端 | rk3066 | android 4.2 | wifi+有线 | 否 | 否 | 智微 | 双核 | IWT-RK30 | VDI4.8.0 | 1920x1080 | VGA | 否 | 否 |
| 7AZ | STD-100 | android4瘦终端 | rk3066 | android 4.2 | 有线 | 否 | 否 | 智微 | 双核 | JW-RK30 | VDI4.8.0 | 1920x1080 | VGA | 否 | 否 |
| 7CZ | AIR-100 | android4瘦终端 | rk3066 | android 4.2 | wifi+有线 | 否 | 否 | 智微 | 双核 | JW-RK30 | VDI4.8.0 | 1920x1080 | VGA | 否 | 否 |
| 7DZ | STD-100 | android4瘦终端 | rk3066 | android 4.2 | 有线 | 否 | 否 | 智微 | 双核 | JW-RK30 | VDI4.8.0 | 1920x1080 | VGA | 否 | 否 |
| 7EZ | AIR-100 | android4瘦终端 | rk3066 | android 4.2 | wifi+有线 | 否 | 否 | 智微 | 双核 | JW-RK30 | VDI4.8.0 | 1920x1080 | VGA | 否 | 否 |
| 7FZ | STD-200 | android4瘦终端 | rk3066 | android 4.2 | 有线 | 否 | 否 | 智微 | 双核 | JW-RK30 | VDI4.8.0 | 1920x1080 | VGA | 否 | 否 |
| 7GZ | AIR-200 | android4瘦终端 | rk3066 | android 4.2 | wifi+有线 | 否 | 否 | 智微 | 双核 | JW-RK30 | VDI4.8.0 | 1920x1080 | VGA | 否 | 否 |
| 7HZ | STD-100 | android4瘦终端 | rk3066 | android 4.2 | 有线 | 否 | 是 | 智微 | 双核 | JW-RK30-MCU | VDI4.8.0 | 1920x1080 | VGA | 否 | 是 |
| 7IZ | AIR-100 | android4瘦终端 | rk3066 | android 4.2 | wifi+有线 | 否 | 是 | 智微 | 双核 | JW-RK30-MCU | VDI4.8.0 | 1920x1080 | VGA | 否 | 是 |
| 7JZ | STD-200H | android4瘦终端 | rk3188 | android 4.2 | 有线 | 否 | 是 | 智微 | 四核 | JW-RK31 | VDI4.8.0 | 1920x1080 | VGA | 否 | 是 |
| 7KZ | AIR-200H | android4瘦终端 | rk3188 | android 4.2 | wifi+有线 | 否 | 是 | 智微 | 四核 | JW-RK31 | VDI4.8.0 | 1920x1080 | VGA | 否 | 是 |
| 7LZ | STD-100 | android4瘦终端 | rk3188 | android 4.2 | 有线 | 否 | 是 | 智微 | 双核 | JW-RK31 | VDI4.8.0 | 1920x1080 | VGA | 否 | 是 |
| 7MZ | STD-100 | android4瘦终端 | rk3189 | android 4.2 | wifi+有线 | 否 | 是 | 智微 | 双核 | 正式版不支持，需定制 | VDI4.8.0 | 1920x1080 | VGA+HDMI | 否 | 是 |
| 7NZ | STD-500 | debian瘦终端 | intel N2807 | debian 10 | 有线 | 否 | 否 | 智微 | 双核 | 不支持刷ROM | VDI4.8.0 | 1920x1200 | VGA+HDMI | 是 | 否 |
| 7PZ | STD-100 | android4瘦终端 | rk3066 | android 4.2 | 有线 | 否 | 是 | 智微 | 双核 | JW-RK30-MCU | VDI4.8.0 | 1920x1080 | VGA | 否 | 是 |
| 7QZ | AIR-100 | android4瘦终端 | rk3066 | android 4.2 | wifi+有线 | 否 | 是 | 智微 | 双核 | JW-RK30-MCU | VDI4.8.0 | 1920x1080 | VGA | 否 | 是 |
| 7RZ | STD-200H | android4瘦终端 | rk3188 | android 4.2 | 有线 | 否 | 是 | 智微 | 四核 | JW-RK31-HDMI | VDI4.8.0 | 1920x1080 | HDMI | 否 | 是 |
| 7SZ | AIR-200H | android4瘦终端 | rk3188 | android 4.2 | wifi+有线 | 否 | 是 | 智微 | 四核 | JW-RK31-HDMI | VDI4.8.0 | 1920x1080 | HDMI | 否 | 是 |
| 7TZ | STD-200H | android4瘦终端 | rk3188 | android 4.2 | 有线 | 否 | 是 | 智微 | 四核 | 正式版不支持，需定制 | VDI4.8.0 | 1920x1080 | VGA+HDMI | 否 | 是 |
| 7TZ | EDU-50 | android4瘦终端 | rk3066 | android 4.2 | 有线 | 否 | 是 | 智微 | 双核 | JW-RK30-MCU | VDI4.9.0 | 1920x1080 | VGA | 否 | 是 |
| 7UZ | EDU-50 | android4瘦终端 | rk3066 | android 4.2 | 有线 | 否 | 是 | 智微 | 双核 | JW-RK30-MCU | VDI4.9.0 | 1920x1080 | VGA | 否 | 是 |
| 7VZ | EDU-100 | android4瘦终端 | rk3188 | android 4.2 | 有线 | 否 | 是 | 智微 | 四核 | JW-RK31 | VDI4.9.0 | 1920x1080 | VGA | 否 | 是 |
| 7WZ | EDU-100 | android4瘦终端 | rk3188 | android 4.2 | 有线 | 否 | 是 | 智微 | 四核 | JW-RK31-HDMI | VDI4.9.0 | 1920x1080 | HDMI | 否 | 是 |
| 7XZ | PRO-200H | android4瘦终端 | rk3188 | android 4.2 | 双网 | 否 | 是 | 智微 | 四核 | JW-RK31 | VDI4.9.0 | 1920x1080 | VGA | 否 | 是 |
| 7YZ | PRO-200H | android4瘦终端 | rk3188 | android 4.2 | 双网 | 否 | 是 | 智微 | 四核 | JW-RK31-HDMI | VDI4.9.0 | 1920x1080 | HDMI | 否 | 是 |
| 7ZZ | STD-100 | android4瘦终端 | rk3066 | android 4.2 | 有线 | 否 | 是 | 智微 | 双核 | JW-RK30-MCU | VDI5.2.0 | 1920x1080 | VGA | 否 | 是 |
| 7BZ | AIR-100 | android4瘦终端 | rk3066 | android 4.2 | wifi+有线 | 否 | 是 | 智微 | 双核 | JW-RK30-MCU | VDI5.2.0 | 1920x1080 | VGA | 否 | 是 |
| 70Z | STD-100 | android4瘦终端 | rk3066 | android 4.2 | 有线 | 否 | 是 | 智微 | 双核 | JW-RK30-MCU | VDI5.2.0 | 1920x1080 | HDMI | 否 | 是 |
| 71Z | AIR-100 | android4瘦终端 | rk3066 | android 4.2 | wifi+有线 | 否 | 是 | 智微 | 双核 | JW-RK30-MCU | VDI5.2.0 | 1920x1080 | HDMI | 否 | 是 |
| 72Z | STD-200H | android4瘦终端 | rk3188 | android 4.2 | 有线 | 否 | 是 | 智微 | 四核 | JW-RK31-VMAC | VDI5.2.0 | 1920x1080 | VGA | 否 | 是 |
| 73Z | AIR-200H | android4瘦终端 | rk3188 | android 4.2 | wifi+有线 | 否 | 是 | 智微 | 四核 | JW-RK31-VMAC | VDI5.2.0 | 1920x1080 | VGA | 否 | 是 |
| 74Z | STD-200H | android4瘦终端 | rk3188 | android 4.2 | 有线 | 否 | 是 | 智微 | 四核 | JW-RK31-VMAC | VDI5.2.0 | 1920x1080 | HDMI | 否 | 是 |
| 75Z | AIR-200H | android4瘦终端 | rk3188 | android 4.2 | wifi+有线 | 否 | 是 | 智微 | 四核 | JW-RK31-VMAC | VDI5.2.0 | 1920x1080 | HDMI | 否 | 是 |
| 76Z | EDU-50 | android4瘦终端 | rk3066 | android 4.2 | 有线 | 否 | 是 | 智微 | 双核 | JW-RK30-MCU | VDI5.2.0 | 1920x1080 | VGA | 否 | 是 |
| 77Z | EDU-50 | android4瘦终端 | rk3066 | android 4.2 | 有线 | 否 | 是 | 智微 | 双核 | JW-RK30-MCU | VDI5.2.0 | 1920x1080 | HDMI | 否 | 是 |
| 78Z | EDU-100 | android4瘦终端 | rk3188 | android 4.2 | 有线 | 否 | 是 | 智微 | 四核 | JW-RK31-VMAC | VDI5.2.0 | 1920x1080 | VGA | 否 | 是 |
| 79Z | EDU-100 | android4瘦终端 | rk3188 | android 4.2 | 有线 | 否 | 是 | 智微 | 四核 | JW-RK31-VMAC | VDI5.2.0 | 1920x1080 | HDMI | 否 | 是 |
| 7AW | STD-200H-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 智微 | 四核 | JW-RK31-T | VDI5.3.7 | 1920x1080 | VGA | 否 | 是 |
| 7BW | STD-200H-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 智微 | 四核 | JW-RK31-T | VDI5.3.7 | 1920x1080 | HDMI | 否 | 是 |
| 7CW | EDU-100-s  | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 智微 | 四核 | JW-RK31-T | VDI5.3.7 | 1920x1080 | VGA | 否 | 是 |
| 7DW | EDU-100-s  | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 智微 | 四核 | JW-RK31-T | VDI5.3.7 | 1920x1080 | HDMI | 否 | 是 |
| 7EW | AIR-200H-s | android4瘦终端 | rk3188 | android 4.2 | wifi+有线 | 是 | 是 | 智微 | 四核 | JW-RK31-T | VDI5.3.7 | 1920x1080 | VGA | 否 | 是 |
| 7FW | AIR-200H-s | android4瘦终端 | rk3188 | android 4.2 | wifi+有线 | 是 | 是 | 智微 | 四核 | JW-RK31-T | VDI5.3.7 | 1920x1080 | HDMI | 否 | 是 |
| 7GW | PRO-200H-s | android4瘦终端 | rk3188 | android 4.2 | 双网 | 是 | 是 | 智微 | 四核 | JW-RK31-T | VDI5.3.7 | 1920x1080 | VGA | 否 | 是 |
| 7HW | PRO-200H-s | android4瘦终端 | rk3188 | android 4.2 | 双网 | 是 | 是 | 智微 | 四核 | JW-RK31-T | VDI5.3.7 | 1920x1080 | HDMI | 否 | 是 |
| 7IW | aDesk-STD-280H-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 智微 | 四核 | JW-RK31-T | VDI5.4.3 | 1920x1080 | VGA | 否 | 是 |
| 7JW | aDesk-STD-280H-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 智微 | 四核 | JW-RK31-T | VDI5.4.3 | 1920x1080 | HDMI | 否 | 是 |
| 7KW | STD-200H-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 智微 | 四核 | JW-RK31-T | VDI5.4.10 | 1920x1080 | VGA | 否 | 是 |
| 7LW | STD-200H-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 智微 | 四核 | JW-RK31-T | VDI5.4.10 | 1920x1080 | HDMI | 否 | 是 |
| 7MW | EDU-100-s  | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 智微 | 四核 | JW-RK31-T | VDI5.4.10 | 1920x1080 | VGA | 否 | 是 |
| 7NW | EDU-100-s  | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 智微 | 四核 | JW-RK31-T | VDI5.4.10 | 1920x1080 | HDMI | 否 | 是 |
| 7PW | STD-200H-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 智微 | 四核 | JW-RK31-SP | 待定 | 1920x1080 | HDMI | 否 | 是 |
| 7QW | STD-200H-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 智微 | 四核 | JW-RK31-SP | 待定 | 1920x1080 | VGA | 否 | 是 |
| 71W | STD-200H-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 智微 | 四核 | JW_RK31_IT66122FN | 待定 | 1920x1080 | HDMI | 否 | 是 |
| 72W | EDU-100-s  | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 智微 | 四核 | JW_RK31_IT66122FN | 待定 | 1920x1080 | HDMI | 否 | 是 |
| 73W | PRO-200H-s | android4瘦终端 | rk3188 | android 4.2 | 双网 | 是 | 是 | 智微 | 四核 | JW_RK31_DNET_IT66122FN | 待定 | 1920x1080 | HDMI | 否 | 是 |
| 7AG | STD-100-s  | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 智微 | 四核 | JW-RK31-T | VDI5.3.7 | 1920x1080 | VGA | 否 | 是 |
| 7BG | STD-100-s  | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 智微 | 四核 | JW-RK31-T | VDI5.3.7 | 1920x1080 | HDMI | 否 | 是 |
| 7CG | EDU-50-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 智微 | 四核 | JW-RK31-T | VDI5.3.7 | 1920x1080 | VGA | 否 | 是 |
| 7DG | EDU-50-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 智微 | 四核 | JW-RK31-T | VDI5.3.7 | 1920x1080 | HDMI | 否 | 是 |
| 7EG | AIR-100-s  | android4瘦终端 | rk3188 | android 4.2 | wifi+有线 | 是 | 是 | 智微 | 四核 | JW-RK31-T | VDI5.3.7 | 1920x1080 | HDMI | 否 | 是 |
| 7FG | AIR-100-s  | android4瘦终端 | rk3188 | android 4.2 | wifi+有线 | 是 | 是 | 智微 | 四核 | JW-RK31-T | VDI5.3.7 | 1920x1080 | VGA | 否 | 是 |
| 7GG | STD-100-s  | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 智微 | 四核 | JW-RK31-T | VDI5.4.10 | 1920x1080 | VGA | 否 | 是 |
| 7HG | STD-100-s  | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 智微 | 四核 | JW-RK31-T | VDI5.4.10 | 1920x1080 | HDMI | 否 | 是 |
| 7IG | EDU-50-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 智微 | 四核 | JW-RK31-T | VDI5.4.10 | 1920x1080 | VGA | 否 | 是 |
| 7JG | EDU-50-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 智微 | 四核 | JW-RK31-T | VDI5.4.10 | 1920x1080 | HDMI | 否 | 是 |
| 71G | STD-100-s  | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 智微 | 四核 | JW_RK31_IT66122FN | 待定 | 1920x1080 | HDMI | 否 | 是 |
| 72G | EDU-50-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 智微 | 四核 | JW_RK31_IT66122FN | 待定 | 1920x1080 | HDMI | 否 | 是 |
| 7AX | STD-100 | android4瘦终端 | rk3188 | android 4.2 | 有线 | 否 | 是 | 智微 | 四核 | JW-RK31-VMAC | VDI5.3.4 | 1920x1080 | VGA | 否 | 是 |
| 7BX | AIR-100 | android4瘦终端 | rk3188 | android 4.2 | wifi+有线 | 否 | 是 | 智微 | 四核 | JW-RK31-VMAC | VDI5.3.4 | 1920x1080 | VGA | 否 | 是 |
| 7CX | STD-100 | android4瘦终端 | rk3188 | android 4.2 | 有线 | 否 | 是 | 智微 | 四核 | JW-RK31-VMAC | VDI5.3.4 | 1920x1080 | HDMI | 否 | 是 |
| 7DX | AIR-100 | android4瘦终端 | rk3188 | android 4.2 | wifi+有线 | 否 | 是 | 智微 | 四核 | JW-RK31-VMAC | VDI5.3.4 | 1920x1080 | HDMI | 否 | 是 |
| 7EX | EDU-50 | android4瘦终端 | rk3188 | android 4.2 | 有线 | 否 | 是 | 智微 | 四核 | JW-RK31-VMAC | VDI5.3.4 | 1920x1080 | VGA | 否 | 是 |
| 7FX | EDU-50 | android4瘦终端 | rk3188 | android 4.2 | 有线 | 否 | 是 | 智微 | 四核 | JW-RK31-VMAC | VDI5.3.4 | 1920x1080 | HDMI | 否 | 是 |
| 7GX | STD-100 | android4瘦终端 | rk3188 | android 4.2 | 有线 | 否 | 是 | 智微 | 四核 | JW-RK31-VMAC | VDI5.4.10 | 1920x1080 | VGA | 否 | 是 |
| 7HX | EDU-50 | android4瘦终端 | rk3188 | android 4.2 | 有线 | 否 | 是 | 智微 | 四核 | JW-RK31-VMAC | VDI5.4.10 | 1920x1080 | VGA | 否 | 是 |
| 7AN | STD-100 | android4瘦终端 | rk3066 | android 4.2 | 有线 | 是 | 是 | 智微 | 双核 | JW-RK30-MCU | VDI5.3.4 | 1920x1080 | VGA | 否 | 是 |
| 7BN | STD-100 | android4瘦终端 | rk3066 | android 4.2 | 有线 | 是 | 是 | 智微 | 双核 | JW-RK30-MCU | VDI5.3.4 | 1920x1080 | HDMI | 否 | 是 |
| 7CN | EDU-50 | android4瘦终端 | rk3066 | android 4.2 | 有线 | 是 | 是 | 智微 | 双核 | JW-RK30-MCU | VDI5.3.4 | 1920x1080 | VGA | 否 | 是 |
| 7DN | EDU-50 | android4瘦终端 | rk3066 | android 4.2 | 有线 | 是 | 是 | 智微 | 双核 | JW-RK30-MCU | VDI5.3.4 | 1920x1080 | HDMI | 否 | 是 |
| 7EN | AIR-100 | android4瘦终端 | rk3066 | android 4.2 | wifi+有线 | 是 | 是 | 智微 | 双核 | JW-RK30-MCU | VDI5.3.4 | 1920x1080 | HDMI | 否 | 是 |
| 7FN | AIR-100 | android4瘦终端 | rk3066 | android 4.2 | wifi+有线 | 是 | 是 | 智微 | 双核 | JW-RK30-MCU | VDI5.3.4 | 1920x1080 | VGA | 否 | 是 |
| 7AQ | STD-300H-s | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 智微 | 四核 | ZW-RK32 | VDI5.4.5R2 | 1920x1080 | VGA | 否 | 是 |
| 7BQ | STD-300H-s | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 智微 | 四核 | ZW-RK32 | VDI5.4.5R2 | 2560*1440 | HDMI | 否 | 是 |
| 7CQ | STD-300H-s | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 智微 | 四核 | ZW-RK32 | VDI5.4.5R2 | VGA：1920x1080 HDMI：2560*1440 | VGA+HDMI | 否 | 是 |
| 7DQ | AIR-300H-s | android8瘦终端 | rk3288 | android 8.1 | wifi+有线 | 是 | 是 | 智微 | 四核 | ZW-RK32 | VDI5.4.11 | 1920x1080 | VGA | 否 | 是 |
| 7EQ | AIR-300H-s | android8瘦终端 | rk3288 | android 8.1 | wifi+有线 | 是 | 是 | 智微 | 四核 | ZW-RK32 | VDI5.4.11 | 1920x1080 | HDMI | 否 | 是 |
| 7MQ | STD-300H-s | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 智微 | 四核 | ZW-RK32 | VDI5.4.10 | VGA：1920x1080 HDMI：2560*1440 | VGA+HDMI | 否 | 是 |
| 7RQ | STD-200H-s | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 智微 | 四核 | ZW-RK32 | VDI5.4.10 | 1920x1080 | VGA | 否 | 是 |
| 7SQ | STD-200H-s | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 智微 | 四核 | ZW-RK32 | VDI5.4.10 | 1920x1080 | HDMI | 否 | 是 |
| 7TQ | EDU-100-s  | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 智微 | 四核 | ZW-RK32 | VDI5.4.10 | 1920x1080 | VGA | 否 | 是 |
| 7UQ | EDU-100-s  | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 智微 | 四核 | ZW-RK32 | VDI5.4.10 | 1920x1080 | HDMI | 否 | 是 |
| 7NQ | AIR-300H-s | android8瘦终端 | rk3288 | android 8.1 | wifi+有线 | 是 | 是 | 智微 | 四核 | ZW-RK32 | VDI5.4.11 | 1920x1080 | VGA | 否 | 是 |
| 7PQ | AIR-300H-s | android8瘦终端 | rk3288 | android 8.1 | wifi+有线 | 是 | 是 | 智微 | 四核 | ZW-RK32 | VDI5.4.11 | 1920x1080 | HDMI | 否 | 是 |
| 71Q | STD-200H-s | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 智微 | 四核 | ZW-RK32 | VDI5.4.10R1 | 1920x1080 | VGA | 否 | 是 |
| 72Q | STD-200H-s | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 智微 | 四核 | ZW-RK32 | VDI5.4.10R1 | 1920x1080 | HDMI | 否 | 是 |
| 73Q | EDU-100-s  | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 智微 | 四核 | ZW-RK32 | VDI5.4.10R1 | 1920x1080 | VGA | 否 | 是 |
| 74Q | EDU-100-s  | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 智微 | 四核 | ZW-RK32 | VDI5.4.10R1 | 1920x1080 | HDMI | 否 | 是 |
| 75Q | aDesk-AIR-300H-s | android8瘦终端 | rk3288 | android 8.1 | wifi+有线 | 是 | 是 | 智微 | 四核 | ZW-RK32 | VDI5.4.11 | 1920x1080 | VGA | 否 | 是 |
| 76Q | aDesk-AIR-300H-s | android8瘦终端 | rk3288 | android 8.1 | wifi+有线 | 是 | 是 | 智微 | 四核 | ZW-RK32 | VDI5.4.11 | 1920x1080 | HDMI | 否 | 是 |
| 77Q | STD-300H-s | android8瘦终端 | rk3288 | android 8.1 | 有线 | 否 | 是 | 智微 | 四核 | ZW-RK32 | VDI5.4.10R1 | VGA：1920x1080 HDMI：2560*1440 | VGA+HDMI | 否 | 是 |
| 7GQ | aDesk-STD-320 | debian瘦终端 | rk3568 | debian 10 | 有线 | 是 | 是 | 智微 | 四核 | DEBIAN-ARM64 | VDI5.5.0 | VGA：1920x1080 HDMI：2560*1440 | VGA+HDMI | 是 | 是 |
| 7KQ | aDesk-STD-380 | debian瘦终端 | rk3568 | debian 10 | 有线 | 是 | 是 | 智微 | 四核 | DEBIAN-ARM64 | VDI5.5.0 | 2560*1440 | VGA+HDMI | 是 | 是 |
| 7FQ | aDesk-EDU-220 | debian瘦终端 | rk3568 | debian 10 | 有线 | 是 | 是 | 智微 | 四核 | DEBIAN-ARM64 | VDI5.5.0 | VAG：1920x1080 HDMI：1920x1200 | VGA+HDMI | 是 | 是 |
| 7HQ | aDesk-AIR-320 | debian瘦终端 | rk3568 | debian 10 | wifi+有线 | 是 | 是 | 智微 | 四核 | DEBIAN-ARM64 | 待定 | VGA：1920x1080 HDMI：2560*1440 | VGA+HDMI | 是 | 是 |
| 7IQ | aDesk-PRO-320 | debian瘦终端 | rk3568 | debian 10 | 双网 | 是 | 是 | 智微 | 四核 | DEBIAN-ARM64 | 待定 | VGA：1920x1080 HDMI：2560*1440 | VGA+HDMI | 是 | 是 |
| 7JQ | aDesk-STD-220 | debian瘦终端 | rk3568 | debian 10 | 有线 | 是 | 是 | 智微 | 四核 | DEBIAN-ARM64 | VDI5.5.1 | VAG：1920x1080 HDMI：1920x1200 | VGA+HDMI | 是 | 是 |
| 7LQ | aDesk-EDU-120 | debian瘦终端 | rk3568 | debian 10 | 有线 | 是 | 是 | 智微 | 四核 | DEBIAN-ARM64 | VDI5.5.1 | 2560*1440 | VGA+HDMI | 是 | 是 |
| 7XQ | aDesk-STD-320 | debian瘦终端 | rk3568 | debian 10 | 有线 | 是 | 是 | 智微 | 四核 | DEBIAN-ARM64-SP  | 待定 | VGA：1920x1080 HDMI：2560*1440 | VGA+HDMI | 是 | 是 |
| 78Q | aDesk-STD-320 | debian瘦终端 | rk3568 | debian 10 | 有线 | 是 | 是 | 智微 | 四核 | DEBIAN-ARM64 | VDI5.9.8 | VGA：1920x1080 HDMI：2560*1440 | VGA+HDMI | 是 | 是 |
| 79Q | aDesk-STD-220 | debian瘦终端 | rk3568 | debian 10 | 有线 | 是 | 是 | 智微 | 四核 | DEBIAN-ARM64 | VDI5.9.8 | VAG：1920x1080 HDMI：1920x1200 | VGA+HDMI | 是 | 是 |
| 7AH | STD-200H-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.3.2 | 1920x1080 | VGA | 否 | 是 |
| 7CH | STD-200H-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.3.2 | 1920x1080 | HDMI | 否 | 是 |
| 7GH | EDU-100-s  | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.3.2 | 1920x1080 | VGA | 否 | 是 |
| 7HH | EDU-100-s  | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.3.2 | 1920x1080 | HDMI | 否 | 是 |
| 71H | STD-200H-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.4.10R1 | 1920x1080 | VGA | 否 | 是 |
| 72H | STD-200H-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.4.10R1 | 1920x1080 | HDMI | 否 | 是 |
| 73H | EDU-100-s  | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.4.10R1 | 1920x1080 | VGA | 否 | 是 |
| 74H | EDU-100-s  | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.4.10R1 | 1920x1080 | HDMI | 否 | 是 |
| 75H | aDesk-STD-200H-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.5.1 | 1920x1080 | VGA | 否 | 是 |
| 76H | aDesk-STD-200H-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.5.1 | 1920x1080 | HDMI | 否 | 是 |
| 77H | aDesk-EDU-100-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.5.1 | 1920x1080 | VGA | 否 | 是 |
| 78H | aDesk-EDU-100-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.5.1 | 1920x1080 | HDMI | 否 | 是 |
| 7JH | aDesk-STD-200H-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.9.6 | 1920x1080 | VGA | 否 | 是 |
| 7KH | aDesk-STD-200H-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.9.6 | 1920x1080 | HDMI | 否 | 是 |
| 7LH | aDesk-EDU-100-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.9.6 | 1920x1080 | VGA | 否 | 是 |
| 7MH | aDesk-EDU-100-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.9.6 | 1920x1080 | HDMI | 否 | 是 |
| 7NH | aDesk-STD-200H-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.9.6 | 1920x1080 | HDMI | 否 | 是 |
| 7OH | aDesk-EDU-100-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.9.6 | 1920x1080 | HDMI | 否 | 是 |
| 7AU | STD-100-s  | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.4.10 | 1920x1080 | VGA | 否 | 是 |
| 7BU | STD-100-s  | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.4.10 | 1920x1080 | HDMI | 否 | 是 |
| 7CU | EDU-50-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.4.10 | 1920x1080 | VGA | 否 | 是 |
| 7DU | EDU-50-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.4.10 | 1920x1080 | HDMI | 否 | 是 |
| 7NU | aDesk-STD-100-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.5.0 | 1920x1080 | VGA | 否 | 是 |
| 7OU | aDesk-STD-100-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.5.0 | 1920x1080 | HDMI | 否 | 是 |
| 7PU | aDesk-EDU-50-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.5.0 | 1920x1080 | VGA | 否 | 是 |
| 7QU | aDesk-EDU-50-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.5.0 | 1920x1080 | HDMI | 否 | 是 |
| 71U | aDesk-STD-100-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.5.1 | 1920x1080 | VGA | 否 | 是 |
| 72U | aDesk-STD-100-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.5.1 | 1920x1080 | HDMI | 否 | 是 |
| 73U | aDesk-EDU-50-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.5.1 | 1920x1080 | VGA | 否 | 是 |
| 74U | aDesk-EDU-50-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.5.1 | 1920x1080 | HDMI | 否 | 是 |
| 75U | aDesk-STD-100-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.9.6 | 1920x1080 | VGA | 否 | 是 |
| 76U | aDesk-STD-100-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.9.6 | 1920x1080 | HDMI | 否 | 是 |
| 77U | aDesk-EDU-50-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.9.6 | 1920x1080 | VGA | 否 | 是 |
| 78U | aDesk-EDU-50-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.9.6 | 1920x1080 | HDMI | 否 | 是 |
| 7YU | aDesk-STD-100-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.9.6 | 1920x1080 | HDMI | 否 | 是 |
| 7ZU | aDesk-EDU-50-s | android4瘦终端 | rk3188 | android 4.2 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK31 | VDI5.9.6 | 1920x1080 | HDMI | 否 | 是 |
| 7AK | STD-300H-s | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK32 | 待定 | VGA：1920x1080 HDMI：2560*1440 | VGA+HDMI | 否 | 是 |
| 7BK | STD-200H-s | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK32 | VDI5.4.10R1 | 1920x1080 | VGA | 否 | 是 |
| 7CK | STD-200H-s | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK32 | VDI5.4.10R1 | 1920x1080 | HDMI | 否 | 是 |
| 7DK | EDU-100-s  | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK32 | VDI5.4.10R1 | 1920x1080 | VGA | 否 | 是 |
| 7EK | EDU-100-s  | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK32 | VDI5.4.10R1 | 1920x1080 | HDMI | 否 | 是 |
| 7FK | STD-300H-s | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK32 | VDI5.5.0 | VGA：1920x1080 HDMI：2560*1440 | VGA+HDMI | 否 | 是 |
| 7GK | STD-200H-s | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK32 | VDI5.5.0 | 1920x1080 | VGA | 否 | 是 |
| 7HK | STD-200H-s | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK32 | VDI5.5.0 | 1920x1080 | HDMI | 否 | 是 |
| 7IK | EDU-100-s  | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK32 | VDI5.5.0 | 1920x1080 | VGA | 否 | 是 |
| 7JK | EDU-100-s  | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK32 | VDI5.5.0 | 1920x1080 | HDMI | 否 | 是 |
| 7AM | STD-300H-s | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK32W | VDI5.5.0 | VGA：1920x1080 HDMI：2560*1440 | VGA+HDMI | 否 | 是 |
| 7BM | STD-200H-s | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK32W | VDI5.5.0 | 1920x1080 | VGA | 否 | 是 |
| 7CM | STD-200H-s | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK32W | VDI5.5.0 | 1920x1080 | HDMI | 否 | 是 |
| 7DM | EDU-100-s  | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK32W | VDI5.5.0 | 1920x1080 | VGA | 否 | 是 |
| 7EM | EDU-100-s  | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK32W | VDI5.5.0 | 1920x1080 | HDMI | 否 | 是 |
| 7FM | STD-300H-s | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK32W | VDI5.5.1 | VGA：1920x1080 HDMI：2560*1440 | VGA+HDMI | 否 | 是 |
| 7GM | STD-200H-s | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK32W | VDI5.5.1 | 1920x1080 | VGA | 否 | 是 |
| 7HM | STD-200H-s | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK32W | VDI5.5.1 | 1920x1080 | HDMI | 否 | 是 |
| 7IM | EDU-100-s  | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK32W | VDI5.5.1 | 1920x1080 | VGA | 否 | 是 |
| 7JM | EDU-100-s  | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 慧为 | 四核 | HW-RK32W | VDI5.5.1 | 1920x1080 | HDMI | 否 | 是 |
| 7EU | aDesk-STD-320 | debian瘦终端 | rk3568 | debian 10 | 有线 | 是 | 是 | 慧为 | 四核 | DEBIAN-ARM64 | VDI5.5.1 | VGA：1920x1080 HDMI：2560*1440 | VGA+HDMI | 是 | 是 |
| 7KU | aDesk-STD-380 | debian瘦终端 | rk3568 | debian 10 | 有线 | 是 | 是 | 慧为 | 四核 | DEBIAN-ARM64 | VDI5.5.1 | 2560*1440 | VGA+HDMI | 是 | 是 |
| 7LU | aDesk-EDU-220 | debian瘦终端 | rk3568 | debian 10 | 有线 | 是 | 是 | 慧为 | 四核 | DEBIAN-ARM64 | VDI5.5.1 | VAG：1920x1080 HDMI：1920x1200 | VGA+HDMI | 是 | 是 |
| 7FU | aDesk-AIR-320 | debian瘦终端 | rk3568 | debian 10 | wifi+有线 | 是 | 是 | 慧为 | 四核 | DEBIAN-ARM64 | 待定 | VGA：1920x1080 HDMI：2560*1440 | VGA+HDMI | 是 | 是 |
| 7GU | aDesk-PRO-320 | debian瘦终端 | rk3568 | debian 10 | 双网 | 是 | 是 | 慧为 | 四核 | DEBIAN-ARM64 | 待定 | VGA：1920x1080 HDMI：2560*1440 | VGA+HDMI | 是 | 是 |
| 7HU | aDesk-STD-220 | debian瘦终端 | rk3568 | debian 10 | 有线 | 是 | 是 | 慧为 | 四核 | DEBIAN-ARM64 | VDI5.5.1 | VAG：1920x1080 HDMI：1920x1200 | VGA+HDMI | 是 | 是 |
| 7JU | aDesk-EDU-120 | debian瘦终端 | rk3568 | debian 10 | 有线 | 是 | 是 | 慧为 | 四核 | DEBIAN-ARM64 | VDI5.5.1 | 2560*1440 | VGA+HDMI | 是 | 是 |
| 7RU | aDesk-STD-320 | debian瘦终端 | rk3568 | debian 10 | 有线 | 是 | 是 | 慧为 | 四核 | DEBIAN-ARM64 | VDI5.5.3 | VGA：1920x1080 HDMI：2560*1440 | VGA+HDMI | 是 | 是 |
| 7SU | aDesk-STD-320-S | debian瘦终端 | rk3568 | debian 10 | 有线 | 是 | 是 | 慧为 | 四核 | DEBIAN-ARM64 | VDI5.5.5 | DP:1920x1080 HDMI:2560*1440 | DP+HDMI | 是 | 是 |
| 7TU | aDesk-STD-320-S | debian瘦终端 | rk3568 | debian 10 | 有线 | 是 | 是 | 慧为 | 四核 | DEBIAN-ARM64 | VDI5.5.5 | DP:1920x1080 HDMI:2560*1440 | DP+HDMI | 是 | 是 |
| 7AS | STD-300H-s | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 创实 | 四核 | CS-RK32 | 待定 | 1920x1080 | VGA | 否 | 是 |
| 7BS | STD-300H-s | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 创实 | 四核 | CS-RK32 | 待定 | 2560*1440 | HDMI | 否 | 是 |
| 7CS | STD-300H-s | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 是 | 创实 | 四核 | CS-RK32 | 待定 | VGA：1920x1080 HDMI：2560*1440 | VGA+HDMI | 否 | 是 |
| 7DS | STD-100-s  | android8瘦终端 | px30 | android 8.1 | 有线 | 否 | 否 | 创实 | 四核 | CS-PX30 | VDI5.4.10R1 | 1920x1080 | VGA | 否 | 否 |
| 7ES | STD-100-s  | android8瘦终端 | px30 | android 8.1 | 有线 | 是 | 是 | 创实 | 四核 | CS-PX30 | VDI5.5.1 | 1920x1080 | VGA | 否 | 是 |
| 7BB | STD-200H-s | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 否 | 微步 | 四核 | WB-RK32 | VDI5.4.10R1 | 1920x1080 | VGA | 否 | 否 |
| 7CB | EDU-100-s  | android8瘦终端 | rk3288 | android 8.1 | 有线 | 是 | 否 | 微步 | 四核 | WB-RK32 | VDI5.4.10R1 | 1920x1080 | VGA | 否 | 否 |
| 7ND | STD-500 | debian瘦终端 | intel J1800 | debian 8 | 有线 | 否 | 否 | 德晟达 | 双核 | DECENTA-N2807 | VDI4.8.0 | 1920x1200 | VGA+HDMI | 是 | 否 |
| 7OD | AIR-500 | debian瘦终端 | intel J1800 | debian 8 | wifi+有线 | 否 | 否 | 德晟达 | 双核 | DECENTA-N2807 | VDI4.8.0 | 1920x1200 | VGA+HDMI | 是 | 否 |
| 71D | STD-500 | debian瘦终端 | intel J1800 | debian 8 | 有线 | 否 | 否 | 德晟达 | 双核 | DECENTA-N2807 | VDI5.5.0 | 1920x1200 | VGA+HDMI | 是 | 否 |
| 72D | STD-500 | debian瘦终端 | intel J1800 | debian 8 | 有线 | 否 | 否 | 德晟达 | 双核 | DECENTA-N2807 | VDI5.5.0 | 1920x1200 | VGA+HDMI | 是 | 否 |
| 7AD | STD-600 | debian瘦终端 | intel J1900 | debian 8 | 有线 | 否 | 否 | 德晟达 | 四核 | DECENTA-N2807 | VDI5.3.4 | 1920x1200 | VGA+HDMI | 是 | 否 |
| 7BD | AIR-600 | debian瘦终端 | intel J1900 | debian 8 | wifi+有线 | 否 | 否 | 德晟达 | 四核 | DECENTA-N2807 | VDI5.3.4 | 1920x1200 | VGA+HDMI | 是 | 否 |
| 73D | STD-600 | debian瘦终端 | intel J1900 | debian 8 | 有线 | 否 | 否 | 德晟达 | 四核 | DECENTA-N2807 | VDI5.5.0 | 1920x1200 | VGA+HDMI | 是 | 否 |
| 74D | STD-600 | debian瘦终端 | intel J1900 | debian 8 | 有线 | 否 | 否 | 德晟达 | 四核 | DECENTA-N2807 | VDI5.5.0 | 1920x1200 | VGA+HDMI | 是 | 否 |
| 7AJ | STD-300 | debian瘦终端 | intel J1900 | debian 8 | 有线 | 否 | 否 | 杰合 | 四核 | DECENTA-N2807 | 待定 | 1920x1200 | VGA+HDMI | 是 | 否 |
| 7AT | STD-600 | debian瘦终端 | intel J1900 | debian 8 | 有线 | 否 | 否 | 大唐 | 四核 | DECENTA-N2807 | 待定 | 1920x1200 | VGA+HDMI | 是 | 否 |
| 7BT | AIR-600 | debian瘦终端 | intel J1900 | debian 8 | wifi+有线 | 否 | 否 | 大唐 | 四核 | DECENTA-N2807 | 待定 | 1920x1200 | VGA+HDMI | 是 | 否 |
| 70C | STD-500-s  | debian瘦终端 | AMD GX420 | debian 9 | 有线 | 否 | 否 | 升腾 | 四核 | DECENTA-X86-DEB9 | VDI5.4.2 | 2560*1440 | VGA+HDMI | 是 | 否 |
| 72C | STD-500-s  | debian瘦终端 | AMD GX420 | debian 9 | 有线 | 否 | 否 | 升腾 | 四核 | DECENTA-X86-DEB9 | VDI5.5.0 | 2560*1440 | VGA+HDMI | 是 | 否 |
| 71C | STD-400-s  | debian瘦终端 | AMD GX420 | debian 9 | 有线 | 否 | 否 | 升腾 | 双核 | DECENTA-X86-DEB9 | 待定 | 2560*1440 | VGA+HDMI | 是 | 否 |
| 7BP | aDesk-STD-620 | debian瘦终端 | intel N5105 | debian 11 | 有线 | 是 | 是 | 智微 | 四核 | DECENTA-X86-DEB11 | VDI5.5.5 | 4k    | DP+HDMI+HDMI | 是 | 是 |
| A2C | aDesk-STD-720 | debian瘦终端 | intel N150 | debian 13 | 有线 | 是 | 是 | 创实 | 四核 | DECENTA-X86-DEB13 | VDI5.9.8 | 4k    | DP+HDMI+HDMI | 是 | 是 |
| 7CP | aDesk-FT-920 | TCI胖终端 | intel N5105 | linux | 有线 | 否 | 否 | 智微 | 四核 | TCI | VDI5.5.3 | 4K    | DP+HDMI+HDMI | 是 | 否 |
| 7DP | aDesk-FT-1020 | TCI胖终端 | intel G6400 | linux | 有线 | 是 | 是 | 智微 | 双核 | TCI | VDI5.5.3 | 4K    | VGA+HDMI | 是 | 是 |
| 7EP | aDesk-FT-1220 | TCI胖终端 | intel I3-10100 | linux | 有线 | 是 | 是 | 智微 | 四核 | TCI | VDI5.5.3 | 4K    | VGA+HDMI | 是 | 是 |
| 7LP | aDesk-STD-500 | debian瘦终端 | intel N5105 | debian 11 | 有线 | 是 | 是 | 智微 | 四核 | DECENTA-X86-DEB11-SP | 待定 | 4k    | DP+HDMI+HDMI | 是 | 是 |
| 7AF | aDesk-GT-2100 | debian瘦终端 | KX-U6780A | debian 9 | 有线 | 否 | 否 | 同方 | 八核 | DECENTA-X86-DEB9 | VDI5.4.14 | 1920x1200 | VGA+HDMI | 是 | 否 |
| 7BF | aDesk-GT-2100 | debian瘦终端 | KX-U6780A | debian 9 | 有线 | 否 | 否 | 同方 | 八核 | DECENTA-X86-DEB9 | 待定 | 1920x1200 | VGA+HDMI | 是 | 否 |
| 7CF | aDesk-GT-2000 | debian瘦终端 | KX-U6580 | debian 9 | 有线 | 否 | 否 | 同方 | 四核 | DECENTA-X86-DEB9 | VDI5.4.15 | 1920x1200 | VGA+HDMI | 是 | 否 |
| 7AR | aDesk-GT-1000 | debian瘦终端 | 飞腾 E2000Q | kylin | 有线 | 是 | 是 | 长城 | 四核 | DEBIAN-ARM64 | VDI5.9.0 | 1920x1080 | VGA+HDMI | 是 | 是 |
| 7BR | aDesk-GT-1000 | debian瘦终端 | 飞腾 E2000Q | kylin | 有线 | 是 | 是 | 长城 | 四核 | DEBIAN-ARM64 | VDI5.9.0 | 1920x1080 | VGA+HDMI | 是 | 是 |
| 7CR | aDesk-GT-1000 | debian瘦终端 | 飞腾 E2000Q | kylin | 有线 | 是 | 是 | 长城 | 四核 | DEBIAN-ARM64 | VDI5.9.0 | 1920x1080 | VGA+HDMI | 是 | 是 |
| 7DR | aDesk-PRO-GT1000 | debian瘦终端 | 飞腾 E2000Q | kylin | 双网 | 是 | 是 | 长城 | 四核 | DEBIAN-ARM64 | VDI5.9.6 | 1920x1080 | VGA+HDMI | 是 | 是 |
| 7FR | aDesk-SM-GT1000 | debian瘦终端 | 飞腾 E2000Q | kylin | 有线 | 是 | 是 | 长城 | 四核 | DEBIAN-ARM64 | VDI5.9.6 | 1920x1080 | VGA+HDMI | 是 | 是 |
| 71R | aDesk-GT-1000 | debian瘦终端 | 飞腾 E2000Q | kylin | 有线 | 是 | 是 | 长城 | 四核 | DEBIAN-ARM64 | VDI5.9.6 | 1920x1080 | VGA+HDMI | 是 | 是 |
| 72R | aDesk-PRO-GT1000 | debian瘦终端 | 飞腾 E2000Q | kylin | 双网 | 是 | 是 | 长城 | 四核 | DEBIAN-ARM64 | VDI5.9.6 | 1920x1080 | VGA+HDMI | 是 | 是 |
| 74R | aDesk-STD-210H-s | debian瘦终端 | rk3528 | debian 11 | 有线 | 是 | 是 | 长城 | 四核 | DEBIAN11-ARM64 | 待定 | 1920x1080 | VGA+HDMI | 是 | 是 |
| 73R | aDesk-EDU-110-s | debian瘦终端 | rk3528 | debian 11 | 有线 | 是 | 是 | 长城 | 四核 | DEBIAN11-ARM64 | 待定 | 1920x1080 | VGA+HDMI | 是 | 是 |
| 7AV | aDesk-GT-1000 | debian瘦终端 | 飞腾 E2000Q | kylin | 有线 | 是 | 是 | 慧为 | 四核 | DEBIAN-ARM64 | VDI5.9.6 | 1920x1080 | VGA+HDMI | 是 | 是 |
| 7BV | aDesk-PRO-GT1000 | debian瘦终端 | 飞腾 E2000Q | kylin | 双网 | 是 | 是 | 慧为 | 四核 | DEBIAN-ARM64 | 待定 | 1920x1080 | VGA+HDMI | 是 | 是 |
| 7AL | aDesk-GT-1200 | debian瘦终端 | 飞腾 E2000Q | kylin | 有线 | 是 | 是 | 联达兴 | 四核 | DEBIAN-ARM64 | VDI5.9.6 | 2560*1440 | HDMI+HDMI | 是 | 是 |
| 8PC | windows PC | windows客户端 | * | windows | wifi+有线 | 否 | 否 | * | * | windows | * | 4k    | * | 是 | 否 |
| 9MC | mac PC | mac客户端 | * | mac | wifi+有线 | 否 | 否 | * | * | mac | * | 2k    | * | 否 | 否 |
| 9LX | linux PC | linux客户端 | * | linux | wifi+有线 | 否 | 否 | * | * | linux | * | 2k    | * | 是 | 否 |

备注中：“是”表示“支持”，“否”表示“不支持”， “*”表示“所有”

## 业务功能配置说明

（业务功能 × 配置开关 / 备注，配置开关列指出该功能在 vdc 控制台或终端系统设置的配置位置）

| 业务功能 | 配置开关 | 备注 |
|---|---|---|
| 扩展屏 | vdc控制台：虚拟机管理->高级设置->双屏显示虚拟机界面 | 勾选“双屏显示虚拟机界面”才支持双屏，双屏下，每个屏对应终端的一个Display通道。开启双屏后，虚拟机资源消耗会增加。修改该配置后需要重启虚拟机才生效 |
| 资源类型 | vdc控制台：角色->编辑角色->编辑授权资源->选择资源 | 修改角色后，需要vdi客户端重新登录生效 |
| 认证方式 | vdc控制台：用户管理->编辑用户->认证选项 | 勾选认证方式后，需要vdi客户端重新登录生效 |
| 定时开机 | vdc控制台：终端管理 -> 编辑终端组->勾选“指定时间开机”->添加计划 | 定时开机需要mcu硬件支持，pc客户端不支持该功能，不同瘦终端支持情况不一致。修改配置后重启瘦终端后生效 |
| 定时关机 | vdc控制台：终端管理 -> 编辑终端组->勾选“指定时间关机”->添加计划 | 定时关机需要mcu硬件支持，pc客户端不支持该功能，不同瘦终端支持情况不一致。修改配置后重启瘦终端后生效 |
| 远程唤醒 | vdc控制台:终端管理 ->电源管理->开机 | 即远程开机，远程开机需确保目标终端与VDC配置在同一网段，以下终端型号不支持远程开机功能：STD-100, AIR-100, EDU-50, EDU-100, STD-200H, AIR-200H, PRO-200H |
| 单点登录（开机进入桌面） | vdc控制台：资源管理 -> 编辑独享桌面资源->自动登录到计算机 | 支持本地用户、域用户登录<br>注意：<br>1.虚拟机已经加入域，更改服务器IP地址、服务器域名、请将虚拟机手动退域重启，注销VDI重新登录生效。<br>2.虚拟机已经加入域，更改AD域OU，UOS域管用户组织结构，请将虚拟机手动退域重启，删除原AD域OU或UOS域管用户组织结构下的虚拟机，注销VDI重新登录生效。<br>3.其他配置变更，注销VDI重新登录生效。 |
| 上电自启动 | vdc控制台：终端管理 -> 编辑终端组->勾选“启用上电自动开机” | 上电自动开机需要mcu硬件支持，pc客户端不支持该功能，不同瘦终端支持情况不一致。修改配置后重启瘦终端后生效 |
| 一体化关机 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 -> 基础配置 -> 其它配置 -> 关机一体化 | 关闭或挂起虚拟机将同步关闭瘦终端或PC机，不支持PC客户端场景 |
| 允许自定义开机动画 | vdc控制台：主题管理 -> 编辑主题 -> 开机动画 | 瘦终端的功能，动画图片需要满足主要包里面的要求 |
| 多会话（同时访问多个资源） | 无配置 | 当前只有pc客户端支持，支持的个数跟终端性能有关 |
| 是否允许显示桌面 | vdc控制台：终端管理 -> 终端配置->瘦终端->允许显示桌面 | android4/android8瘦终端配置，启用后瘦终端不显示android系统桌面 |
| 是否允许安装应用 | vdc控制台：终端管理 -> 终端配置->瘦终端->允许安装应用 | android4/android8瘦终端配置，启用后瘦终端不显示android系统桌面 |
| 新终端允许接入 | vdc控制台：终端管理 -> 终端配置->瘦终端->新终端允许接入 | android4/android8/debians瘦终端配置，之前没有登陆过的瘦终端允许接入 |
| 新终端禁止接入 | vdc控制台：终端管理 -> 终端配置->瘦终端->新终端禁止接入 | android4/android8/debians瘦终端配置，之前没有登陆过的瘦终端禁止接入 |
| 新终端接入需要密码 | vdc控制台：终端管理 -> 终端配置->瘦终端->新终端接入需要密码 | android4/android8/debians瘦终端配置。启用配置后，新加入的瘦终端首次加入，需要输入密码 |
| 修改设置需要密码 | vdc控制台：终端管理 -> 终端配置->瘦终端->修改设置需要密码 | android4/android8/debians瘦终端配置。启用配置后，新加入的瘦终端首次加入，需要输入密码 |
| 修改登录信息需要密码 | vdc控制台：终端管理 -> 终端配置->瘦终端->修改登录信息需要密码 | android4/android8/debians瘦终端配置。启用配置后，新加入的瘦终端首次加入，需要输入密码 |
| 自动下载安装系统更新 | vdc控制台：终端管理 -> 终端配置->瘦终端->个性化设置->自动下载安装系统更新 | 启动后，瘦客户端自动更新系统<br>安装过程中，会导致用户不可用。更新完成后，能正常使用。 |
| 开机自动运行客户端 | vdc控制台：终端管理 -> 终端配置->瘦终端->个性化设置->开机自动运行客户端 | 终端开机或者重启，自动拉起vdi客户端，debians/一体化pc客户端无论是否勾选，都默认拉起客户端 |
| 允许终端更换壁纸 | vdc控制台：终端管理 -> 终端配置->瘦终端->个性化设置->允许终端更换壁纸 | android4/android8瘦终端配置.通过设置默认壁纸切换壁纸 |
| 长时间未登录的终端，自动从终端管理列表中移除 | vdc控制台：终端管理 -> 终端配置->瘦终端->个性化设置->启用终端清理 | vdc自动清理，超过闲置天数的终端数据 |
| 终端代理模式 | 无配置 |  |
| 双网隔离设置 | 瘦终端：系统设置 ->网络 | android4/android8/debians瘦终端配置，配置两个网络相关的配置 |
| 允许用户选择自动登录 | vdc控制台：终端管理 -> 终端配置->VDI Client ->客户端自定义 ->允许用户选择自动登陆 | 勾选该配置，vdi客户端会显示自动登陆的UI |
| 允许用户选择保存密码 | vdc控制台：终端管理 -> 终端配置->VDI Client ->客户端自定义 ->允许用户保存密码 | 勾选该配置，vdi客户端会显示保存密码的UI |
| webagent 选路 | vdc控制台：终端管理 -> 终端配置->VDI Client ->启用web Agent动态IP支持 -> 添加web Agent | 通过webagent或者vdc的地址 |
| 防中间人攻击 | vdc控制台：终端管理 -> 终端配置->VDI Client ->防中间攻击设置 ->启用防中间人攻击 | 防止用户使用VDI时，传输的内容被截获.启用防中间人攻击，用户登录时自动启用图形校验码 |
| 上报终端信息 | 无配置 | 所有终端都支持，上报终端的ip、sn等信息 |
| 终端权限配置 | 无配置 |  |
| 控制台瘦终端关机 | vdc控制台：终端管理 ->电池管理 ->关机 | 只有终端在线时才能关机 |
| 控制台瘦终端关机并关闭所关联的虚拟机 | vdc控制台：策略组  -> 编辑策略组  -> 基础配置 -> 其他配置 -> 关机一体化 | 关闭或挂起虚拟机将同步关闭瘦终端或PC机，不支持PC客户端场景 |
| 获取瘦终端日志 | vdc控制台：终端管理 -> 获取日志 | 只有终端在线时才能获取日志 |
| 瘦终端首次开机向导 | 无配置 | android4/android8功能，新盒子首次开机引导用户配置网络 |
| 中英文输入法切换 | 无配置 |  |
| 瘦终端反向调试 | 瘦终端：系统设置 ->系统维护->开启远程维护 | 瘦终端配置，开启后通过vdc后台可以接入瘦终端后台进行调试 |
| 瘦终端时间与VDC同步 | 无配置 | 瘦终端配置，tcmgr长连接收到vdc同步时间消息后，把终端的时间同步成跟vdc一样 |
| 手动设置网络 | 瘦终端：系统设置 ->网络 |  |
| DHCP设置网络，并获取VDC地址 | 瘦终端：系统设置 ->网络 | 需要vdc和瘦终端在同一个局域网 |
| WIFI网络设置 | 瘦终端：系统设置 ->网络 | 需要瘦终端支持wifi |
| IPv6 | vdc控制台：系统设置 ->平台对接->深信服负载均衡设备->编辑深信服AD设备->选择IPv6地址、IPv4及IPv6地址 | vdc不支持ipv6,深信服AD设备和HCI支持ipv6<br>即vdc代理不支持IPv6，AD代理才支持IPv6 |
| 瘦终端本地分辨率设置 | 瘦终端：系统设置 ->基础信息 ->分辨率 | 切换终端显示的分辨率 |
| 瘦终端恢复出厂设置 | 瘦终端：系统设置 ->系统维护->恢复出厂设置 | 瘦终端配置，清空用户和应用数据 |
| 屏保功能 | 瘦终端：系统设置 -> 设备 -> 显示 -> 休眠 -> 选择时间 | 选择的时间是多长时间无操作后，则启动屏保 |
| 瘦终端导出日志到本地 | 瘦终端：系统设置 ->导出日志到u盘->导出日志 | 插入的u盘需要linux系统能识别 |
| 双网物理隔离 | 无配置 | 双网的瘦终端才支持该功能 |
| 管理员发系统通知 | 无配置 | timeqry收到vdc发送的消息后，弹框通知用户。只有在线的用户才能收到系统通知消息 |
| 自助运维 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->自主服务->启动自主服务 | 启用后，终端用户可在VDI中进行虚拟机扩容申请，并由管理员进行审核，扩容上限不得超过HCI序列号限制<br>· 用户虚拟机所在区域的直属管理员需设置审批中心的审批权限才能进行审批，前往管理员角色进行设置<br>· 为确保审批管理员及时审批，建议设置邮箱和手机号码，前往管理员进行设置<br>· 启用后终端用户可使用自助运维功能创建内存快照，用于保留难复现的异常问题环境<br>· 启用后终端用户可使用隐私保护功能开启和关闭虚拟机控制台，用于管理员远程排障<br>· 暂不支持MAC客户端接入场景 |
| 网络状态 | 无配置 |  |
| 零信任对接 | vdc控制台：认证管理->深信服零信任认证->启用零信任认证 | pc客户端配置，启用配置后，可以跟atrust进行联动认证登陆 |
| USB例外名单-高级名单 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->sub设备访问控制->配置USB例外名单->高级设置-> 添加映射名单 | 名单类型有：<br>- reset名单<br>- MpQuirks名单<br>- Acc名单<br>- 摄像头优化黑名单<br>- 驾考摄像头<br>- Audio名单<br>- USB Ban<br>- 驱动器映射黑名单<br>- USB终端非缓存模式<br>- USB终端不丢包模式<br>- USB存储器加速黑名单<br>- 恢复设备电源唤醒<br>- 同型号打印机名单<br>- 映射主控类型名单<br>- Bulk缓存名单 |
| USB例外名单-高拍仪/摄像头名单 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->sub设备访问控制->配置USB例外名单->高拍仪/摄像头名单-> 添加映射名单 | 走高拍仪优化时，可以制定固定的编码或者分辨率 |
| USB例外名单-映射名单 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->sub设备访问控制->配置USB例外名单->映射名单->添加映射名单 | 黑名单的外设不需要usb映射<br>白名单的外设强制走usb映射<br><br>不要把usb hub配置白名单，会导致usb挂在该hub的外设都异常（不可用） |
| 高拍仪优化 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->传输优化->摄像头优化设置 | 流量优化模式-YUV格式：清晰度配置仅对YUY2格式的摄像头生效，需添加高拍仪名单且指定摄像头格式为YUY2后才能生效。<br>流量优化模式-全视频格式：清晰度配置仅对YUY2格式的摄像头生效，管理员无需配置高拍仪名单。如果用户的摄像头支持YUY2格式，客户端将自动匹配YUY2的摄像头格式进行生效。<br>动态优化模式：移动图像不模糊。<br>帧率：帧率越高，画面越流畅，同时消耗流量也越大。<br>清晰度级别：清晰度级别越大，画面越清晰，同时消耗流量也越大。<br>分辨率：分辨率越高，画面越清晰，消耗的流量越大，如果终端不支持所选分辨率，将会在更低的分辨率中自动匹配一个最接近的。 |
| 手写板（DisplayLink） | 瘦终端：系统设置 ->系统维护->开启Displaylink | 当前只有部分debians瘦终端（std-500、std-600、std-620、std-720）支持displaylink屏优化， |
| sbc3.0 |  |  |
| USB存储权限控制 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略->USB存储设备 | USB存储器指U盘、移动硬盘等；不支持移动终端接入场景，MacOS终端需要VDI5.9.8及以上版本才支持。<br>该功能还有配置：启用USB存储器磁盘映射模式（仅windows虚拟机支持，linux虚拟机不支持）、启用USB存储器加速 、读写模型、只读模式 |
| USB光驱 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略->USB光驱设备 | 不支持移动终端接入场景，MacOS终端需要VDI5.9.8及以上版本才支持。<br>该功能还有配置：启用USB存储器加速 、读写模型、只读模式 |
| USB智能卡 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略->USB智能卡设备 | 不支持移动终端接入场景，MacOS终端需要VDI5.9.8及以上版本才支持。 |
| USB音频设备 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略->USB音频设备 | 不支持移动终端接入场景，MacOS终端需要VDI5.9.8及以上版本才支持。 |
| USB视频设备 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略->USB视频设备 | 不支持移动终端接入场景，MacOS终端需要VDI5.9.8及以上版本才支持。 |
| USB打印机 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略->USB打印机 | 不支持移动终端接入场景，MacOS终端需要VDI5.9.8及以上版本才支持。 |
| 其它USB设备 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略->其它USB设备 | 不支持移动终端接入场景，MacOS终端需要VDI5.9.8及以上版本才支持。 |
| 允许pc剪贴板 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略->PC设备访问控制->允许PC剪贴板 | 又称剪贴板映射，仅支持Windows、Linux和MAC客户端接入Windows虚拟机、Linux虚拟机的场景。<br>该配置包括：拷贝方向、仅拷贝文本、允许拷贝文本长度 |
| 允许pc内置磁盘 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略->PC设备访问控制->允许PC内置磁盘 | 又称磁盘映射，仅支持选择Windows客户端、Windows一体化客户端、Linux客户端接入场景下的本地磁盘。<br>该配置还有：选择模式：读写模式、只读模式<br> |
| 允许pc内置光驱 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略->PC设备访问控制->允许PC内置光驱 | 仅支持选择Windows客户端、Windows一体化客户端接入场景下的本地光驱，<br>该配置还有：选择模式：读写模式、只读模式 |
| 允许并口重定向 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略->PC设备访问控制->允许并口重定向 | 当前仅支持通过并口转usb口来走usb映射支持 |
| 允许串口重定向 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略->PC设备访问控制->允许串口重定向 | 仅支持windows客户端，其它终端都仅支持串口转usb口来支持 |
| sgax1.0有损协议 （win7 3D虚拟桌面） | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->传输优化 ->3D桌面图像设置->图像压缩模式->有损压缩 | 推流模式，调用显卡编码。每个显示屏对应一条yuv420采样的h264编码流，解码和网络带宽要求相比sgax无损压缩低，但画质没有sgax2无损压缩高。最大支持144FPS@1080P，适合于终端显卡能力差，且对画质要求不高的场景 |
| sgax1.0无损单流 （win7 3D虚拟桌面） | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->传输优化 ->3D桌面图像设置->图像压缩模式->无损压缩 | 推流模式，调用显卡编码。每个显示屏对应一条yuv444采样的h264编码流，大多数终端的显卡不支持该硬件解码，cpu消耗和网络带宽较高。最大支持60fps@1080p |
| sgax2有损压缩 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->传输优化 ->3D桌面图像设置->图像压缩模式->有损压缩 | 推流模式，调用显卡编码。每个显示屏对应一条yuv420采样的h264编码流，解码和网络带宽要求相比sgax无损压缩低，但画质没有sgax2无损压缩高。最大支持144FPS@1080P，适合于终端显卡能力差，且对画质要求不高的场景 |
| sgax2无损单流 （YUV444采样编码） | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->传输优化 ->3D桌面图像设置->图像压缩模式->无损压缩 | 推流模式，调用显卡编码。每个显示屏对应一条yuv444采样的h264编码流，大多数终端的显卡不支持该硬件解码，cpu消耗和网络带宽较高。最大支持60fps@1080p |
| sgax2无损双流 （2个YUV420编码） | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->传输优化 ->3D桌面图像设置->图像压缩模式->无损压缩（双流） | 推流模式，调用显卡编码。每个显示屏对应两条yuv420采样的h264编码流。对显卡和网络带宽要求高，最大支持120FPS@1080P,对画质和流畅度。但弱网（广域网、WiFi）或者终端显卡配置较低的情况下不推荐使用该模式 |
| Windows10和Windows11的3D虚拟机使用2D桌面图像传输协议 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->传输优化 ->3D桌面图像设置->Windows10和Windows11的3D虚拟机使用2D桌面图像传输协议 | 非推流模式，使用host cpu编码。广域网/4K分辨率/终端显卡解码能力弱的场景下，推荐启用该配置，最大支持60fps@4K，1080p也是最大60fps |
| SDT网络协议 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->传输优化 ->桌面图像设置 ->HEDC传输层协议->SDT协议 | udp网络协议，适用于丢包过多的网络场景，可提供稳定流畅的视频体验，同时带来一定的性能损耗，在广域网/wifi/弱网（网络延时大于60ms或者存在丢包）场景下推荐使用。<br>注意：<br>1)、 vdc代理不支持SDT<br>2）、atrust代理，不支持SDT<br>3）、需要终端到hci/vmp主机的网络放行udp网络 |
| CAD光标优化 |  |  |
| 相对光标 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->基础配置 ->光标模式  -> 相对光标 | 光标模式有绝对光标和相对光标两种，所有终端都支持绝对光标，当前只有debians盒子和pc客户端支持相对光标。 |
| 音频优化 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->传输优化 ->音频设置->启用音频优化 | 启用后将优化音频质量，同时也增加虚拟机资源消耗，建议音频有杂音时启用 |
| 音频/录音播放 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->传输优化 ->音频设置->启用音频/麦克风 | 关闭后，终端不支持音频和录音功能。可以调制放音、录音质量（高、中、低）来控制流量，当前默认为中 |
| 终端流控设置 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->传输优化 ->终端流控设置 | 该功能是为了控制单个虚拟机消耗的网络带宽，避免其无限制的占用影响到其它用户的正常使用。其配置有：<br>- 启用虚拟机资源带宽控制<br>- 启用USB映射带宽控制<br>- 启用磁盘映射带宽控制<br>- 启用剪切板带宽控制<br>虚拟机资源带宽控制Windows客户端与单个虚拟机资源（不支持3D类型的Windows 7 虚拟机）之间的总流量。<br>linux虚拟机不支持磁盘映射带宽控制<br>只有windows客户支持剪切板带宽控制<br> |
| 磁盘映射 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略->PC设备访问控制->允许PC内置磁盘 | 仅windows客户端支持该功能 |
| 文件夹重定向 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略->PC设备访问控制->允许PC内置磁盘 | 仅linux客户端支持该功能 |
| 视频重定向 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->多媒体体验优化->启用多媒体视频重定向 | 仅支持windows虚拟机上使用Windows Media Player和暴风影音5播放器。仅支持ARM架构瘦终端，不支持PC客户端以及其他瘦终端 |
| 网页flash视频重定向 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->多媒体体验优化->启用FLASH重定向功能 | 仅android4瘦终端支持该功能，现在客户一般不用该功能 |
| 网页H5视频重定向 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->多媒体体验优化->启用HTML5流媒体重定向 | 启用此功能后，符合规则网页中的流媒体内容将被重定向至瘦终端加载，可有效提升在线视频网页的浏览体验。<br>此功能暂不支持EDU-50，STD-100，PC，MAC客户端及手机端，并且虚拟机必须为Win7、Win10或Win11操作系统。<br>建议不将视频网站首页配置到URL规则中，以免影响用户的视频观看体验 |
| 极域电子屏幕广播 | 无配置 | 结合极域sangfor定制版软件配合使用，点击屏幕广播时，把教师机（物理pc或虚拟机）的画面组播给各个学生的瘦终端。<br><br>该功能当前仅有arm架构的瘦终端（android4瘦终端、android8瘦终端和部分debians终端）支持。 |
| 极域电子学生演示 | 无配置 | 结合极域sangfor定制版软件配合使用，选中学生并点击学生演示时，把选中学生虚拟机的画面组播给各个学生的瘦终端。<br>该功能当前仅有arm架构的瘦终端（android4瘦终端、android8瘦终端和部分debians终端）支持。 |
| 极域电子视频组播 | 无配置 | 结合极域sangfor定制版软件配合使用，点击视频组播时，把教师机（物理pc或虚拟机）的画面组播给各个学生的瘦终端。<br>该功能当前仅有arm架构的瘦终端（android4瘦终端、android8瘦终端和部分debians终端）支持。 |
| 极域离线教学（教师机必须用物理PC） | 无配置 | 结合极域sangfor定制版软件配合使用，当客户端无法连接vdc和资源服务器（vmp/hci）时，直接通过极域软件定制的广播功能，把教师机（物理pc）的桌面图像组播给学生的瘦终端<br><br>该功能当前仅有arm架构的瘦终端（android4瘦终端、android8瘦终端和部分debians终端）支持。 |
| 课程表切换 | vdc控制台：行业应用->课堂管理->课程模板、课堂计划 | 该功能属于云教育场景的功能，支持自定义课堂时间表、课程模板、计划课程表和资源课表。<br><br>该功能当前仅有arm架构的瘦终端（android4瘦终端、android8瘦终端和部分debians终端）支持。 |
| 强制直连虚拟化平台 | vdc控制台：终端管理 -> 终端配置->瘦终端->高级设置->虚拟化平台和远程应用服务器访问模式->直连模式 | 要求终端核资源服务器（vmp/hci/winserver）的网络是连通的。直连不通时，会自动切换尝试vdc代理模块 |
| 强制VDC代理 | vdc控制台：终端管理 -> 终端配置->瘦终端->高级设置->虚拟化平台和远程应用服务器访问模式->VDC代理模式 | 通过vdc做网络代理，访问资源服务器（vmp/hci/winserver），需要vdc跟资源服务器的网络是连通的 |
| 强制AD（负载均衡）代理 | vdc控制台：终端管理 -> 终端配置->瘦终端->高级设置->虚拟化平台和远程应用服务器访问模式->深信服负载均衡代理模式 | 需要AD已经放行了资源服务器（vmp/hci/winserver）对应的端口 |
| 广域网优化（HEDC） | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->传输优化 ->桌面图像设置 ->传输协议 -> HEDC | HEDC协议：适用于客户端处于受限网络的场景。启用后，可大幅度提升低质量网络条件（如：低带宽、高延迟、高丢包率、网络频繁波动等）下的2D桌面体验。<br>Linux 虚拟机建议使用HEDC协议 |
| 有损压缩 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->传输优化 ->2d桌面高级设置->启用有损压缩 | 默认启用。如果不启用，则流量会偏大，大部分场景画质跟启用对比无明显变化，但流畅度有明显下降，网络带宽消耗会增加 |
| 隐藏导航条 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->基础配置->隐藏导航条 | 启用该配置后，客户不再显示导航条，用户无法通过关闭按钮退出虚拟机会话 |
| 虚拟机USB映射列表 | 无配置 | vdi客户端导航栏的usb设备管理解码可以查看 |
| pc防截屏/防录屏 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->基础配置->启用PC防截屏/防录屏 | 防截屏<br>功能详情：用户通过截屏软件截取的桌面云画面均带有蒙层<br>限制：1、Windows 10、Windows 11、Mac客户端：不禁用云桌面窗口化和自助服务功能<br>2、其他Windows客户端：禁用云桌面窗口化和自助服务功能<br>3、仅支持Windows7、Windows10、Windows11、Mac客户端<br>防录屏<br>功能详情：用户通过录屏软件录制的桌面云画面均带有蒙层<br>限制：仅支持Windows 10、Windows11、Mac客户端 |
| 屏幕水印 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->基础配置->启用屏幕水印 | 水印配置有水印内容、透明度、倾斜度、颜色、排序的配置 |
| 客户端全屏置顶 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->基础配置->启用客户端全屏置顶 | 启用后，客户端在屏幕全屏显示时，VDI客户端将永久置顶（此功能仅适用于Windows10、Windows11系统上登陆vdi客户端） |
| 打印机代理 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 -> 基础配置 -> 其它配置 -> 允许打印机代理 | 开启后，在虚拟机与打印机网络不互通的情况下，用户可以在虚拟机内调用终端侧的网络打印机；除打印机外，虚拟机也可以通过该功能访问其他设备 |
| 虚拟打印 | vdc控制台：策略组 -> 编辑策略组 -> USB设备访问控制 -> 虚拟打印 -> 启用虚拟打印 | 默认支持Foxit打印，Foxit打印将获得更好的打印体验。仅在特殊场景下Foxit打印失败时使用Adobe打印。pc一体化客户端不支持该功能 |
| 打印机策略（就近打印） | vdc控制台：打印机管理 -> 打印机策略 -> 新建打印机策略 | 配置终端和其关联的打印机配置，这样无论哪个用户登录该终端都能使用同一打印机配置来打印 |
| 客户端支持竖屏 | 瘦终端：系统设置->设备->显示->屏幕方向->纵向 | 终端系统切换到竖屏显示，即画面旋转90度。当前仅有android4/android8瘦终端支持该功能 |
| 渐进显示 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->传输优化 ->桌面图像设置 ->传输协议->桌面图像设置->2D桌面高级设置->渐进显示 | HEDC协议优化配置，针对ppt或者文档翻页等场景有减低带宽的作用，但可能导致翻页过程中画质清晰度下架<br>1.启用此项，在网络带宽不足或者延时丢包等因素造成网络波动时，通过降低部分画质保证流畅度。<br>2.仅支持TCP协议 |
| 柔性带宽 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->传输优化 ->桌面图像设置 ->传输协议->桌面图像设置->2D桌面高级设置->启用带宽优化 | HEDC视频流优化测试，目前只适用于视频场景，开启后会在保证视频画质的同时，降低播放视频的码流，降低带宽 |
| HEDC视频平滑策略 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->传输优化 ->桌面图像设置 ->传输协议->桌面图像设置->2D桌面高级设置->HEDC视频高级设置->启用视频平滑策略 | 开启后，弱网场景下视频播放会更加流畅，其他鼠标键盘操作会有明显延迟。<br>不足：可能导致拖动窗口场景有延迟 |
| HEDC全屏视频流 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->传输优化 ->桌面图像设置 ->传输协议->桌面图像设置->2D桌面高级设置->HEDC视频高级设置->启用全屏视频流 | 解决特定画面场景下出现的色差问题 |
| 金庸视频帧率控制 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->传输优化 ->桌面图像设置 ->传输协议->桌面图像设置->2D桌面高级设置->HEDC视频高级设置->禁用视频帧率控制 | 禁用帧控，解决特定网络场景下帧控异常造成的画面卡顿<br><br>可能导致延迟 |
| 144帧显示 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->传输优化 ->桌面图像设置 ->传输协议 -> 3D桌面图像设置 ->帧率->配置144 | 3D虚拟机配置，hci控制台上虚拟机的显卡帧率也要改为无限制。<br><br>pc/std-620/std-720是否能真正达到144FPS，还跟终端显卡、显示器有关，如果显示器不支持144fps，则无法支持144fps |
| 桌面运维工具优化 |  |  |
| 智能编码优化 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->传输优化 -> 智能编码优化 ->启用智能编码优化 | 勾选h265编码需要终端支持才能真正走h265编码，如果终端不支持会回退到h264编码 |
| 启用协议加密 | vdc控制台：策略组 -> 编辑策略组 -> 独享桌面与windows应用策略 ->传输优化 -> 协议加密设置 -> 启用协议加密 | 可对所有传输通道进行加密，更改配置后，需要客户端重新接入资源后生效 |

## 客户端系统版本兼容性清单（按终端 CPU 架构）

> 数据来源：《兼容数据黑白名单导出表格_2026-10-31.xls》`pcclientos` 工作表，共 97 条记录。
> 终端按 CPU 架构分为 **x86（Intel/AMD，67 条）**、**ARM（飞腾/鲲鹏/麒麟/手机等，28 条）**、**c86（海光，2 条）**；
> **不同架构支持的终端系统版本差别很大**（如 ubuntu22.04 只在 x86 登记，Kylin-V10-SP1-2403/2503 才在 c86 登记）。
> 同一系统名在同一架构可能有多条记录（不同 ISO/补丁分别登记），判定时取**最低的「最低版本」**作为支持起点。
>
> 判定时直接依据下方兼容性清单表格核对。

### x86 架构（67 条）

> 适用于Intel / AMD 处理器的客户端。

| 系统名称 | CPU架构 | 最低版本 | 系统类型 | 备注 |
|---|---|---|---|---|
| winxp | x86 | VDI4.0 | Windows | 5410之后明确不支持xp，不再维护 |
| win7（专业、企业、教育） | x86 | VDI4.8 | Windows |  |
| ubuntu16.04 | x86 | VDI5.4.2 | Ubuntu |  |
| ubuntu18.04 | x86 | VDI5.4.2 | Ubuntu |  |
| centos7.6 | x86 | VDI5.4.2 | CentOS |  |
| win10 1709 (专业、企业、教育版) | x86 | VDI5.3.0 | Windows |  |
| win10 1809 (专业、企业、教育版) | x86 | VDI5.3.0 | Windows |  |
| win10 1809LTSC(2019LTSC) | x86 | VDI5.4.5R1 | Windows |  |
| win10 1903 (专业、企业、教育版) | x86 | VDI5.4.5 | Windows |  |
| win10 1909 (专业、企业、教育版) | x86 | VDI5.4.5 | Windows |  |
| win10 2004(win10 20H1) | x86 | VDI5.4.5R1 | Windows |  |
| win10 21H1 (专业、企业、教育版) | x86 | VDI5.4.10R1 | Windows |  |
| win10 21H2 (专业、企业、教育版) | x86 | VDI5.4.10R1 | Windows |  |
| win11 22H2（专业、企业、教育） | x86 | VDI5.5.2 | Windows |  |
| MacOS 10.15.2 | x86 | VDI5.0 | MacOS |  |
| MacOS 11 | x86 | VDI5.0 | MacOS |  |
| win10 20H2 (专业、企业、教育版) | x86 | VDI5.4.10R1 | Windows |  |
| MacOS 12.x（最新是12.6） | x86 | VDI5.4.10R2 | MacOS | VDI5.4.5~5.5.3R1、VDI5411补丁包支持 |
| win10 IOT | x86 | VDI5.0 | Windows | 一线客户反馈 |
| UOS-20-1022 | x86 | VDI5.4.14 | UOS |  |
| UOS-20-1031 | x86 | VDI5.4.9 | UOS |  |
| UOS-20-1032 | x86 | VDI5.4.14 | UOS |  |
| UOS-20-1040 | x86 | VDI5.4.14 | UOS |  |
| UOS-20-1041 | x86 | VDI5.4.14 | UOS |  |
| UOS-20-1042 | x86 | VDI5.4.14 | UOS |  |
| Kylin-V10-20200710 | x86 | VDI5.4.9 | Kylin |  |
| Kylin-V10-202101 | x86 | VDI5.4.9 | Kylin |  |
| Kylin-V10-SP1-202107 | x86 | VDI5.4.14 | Kylin |  |
| 适用于虚拟桌面的 Windows 10 企业版 | x86 | VDI5.0 | Windows |  |
| UOS1043 | x86 | VDI5.4.15 | UOS |  |
| UOS1050 | x86 | VDI5.4.15 | UOS |  |
| win10神州网信 2022正式版 | x86 | VDI5.0 | Windows |  |
| 移动版鸿蒙系统（最新至鸿蒙4.2，非纯血鸿蒙） | x86 | VDI5.0 | HarmonyOS | 安装vdi客户端无法使用鼠标滚轮，需要打技术支持包，596已解决此问题 |
| MacOS13.x （当前最新为13.2） | x86 | VDI5.0 | MacOS |  |
| win10 22H2（专业、企业、教育版） | x86 | VDI5.4.10R1 | Windows |  |
| ubuntu20.04 | x86 | VDI5.5.6 | Ubuntu |  |
| winserver | x86 | VDI5.9.8 | Windows | 598之前，winserver不支持作为客户端<br>598开始支持winserver作为客户端使用，基本功能可用，不推荐使用，场景仅保障server当成跳板机的基础办公使用 |
| Kylin-V10-SP1-2203 | x86 | VDI5.5.6 | Kylin |  |
| ubuntu22.04 | x86 | VDI5.5.6 | Ubuntu | 内部测试镜像名称:MD5值<br>ubuntu-22.04-desktop-amd64.iso:7621da10af45a031ea9a0d1d7fea9643 |
| 中科方德4.0-G006 | x86 | VDI5.9.1 | N/A | 591版本有补丁，参考 Q2024092901079 适配 |
| win10 2021ltsc | x86 | VDI5.5.6 | N/A |  |
| Kylin-V10-SP1-2303 | x86 | VDI5.9.1 | N/A | mips测试镜像：Kylin-Desktop-V10-SP1-General-Release-2303-MIPS64el.iso dist_id=Kylin-Desktop-V10-SP1-General-Release-2303-mips64el-2023-03-27 13:16:24 arm测试镜像：Kylin-Desktop-V10-SP1-General-Release-2303-ARM64.iso dist_id=Kylin-Desktop-V10-SP1-General-Release-2303-arm64-2023-03-27 13:23:49 x86测试镜像：Kylin-Desktop-V10-SP1-General-Release-2303-X86_64.iso dist_id=Kylin-Desktop-V10-SP1-General-Release-2303-x86_64-2023-03-27 13:07:38【仅支持以上iso对应版本】 |
| UOS-20-1050 u3 | x86 | VDI5.9.0 | UOS |  |
| MacOS14.x （当前最新为14.5） | x86 | VDI5.5.6 | MacOS | 当前设置字体存在隔断体验性问题，在596版本优化掉 |
| win11 23H2（专业、企业、教育） | x86 | VDI5.9.1 | Windows |  |
| win11 23H1（专业、企业、教育） | x86 | VDI5.9.1 | Windows |  |
| MacOS15.x（最新验证15.6） | x86 | VDI5.9.1 | MacOS | mac15.0以上存在mac硬件特征码随机变化的问题，在5.9.1R3和5.9.6已解决 |
| Kylin-V10-SP1-202110 | x86 | VDI5.4.15 | Kylin |  |
| Kylin-V10-SP1-2303 | x86 | VDI5.9.6 | Kylin | 测试镜像： <br>Kylin-Desktop-V10-SP1-2303-update1-Wayland-Release-General-kirin990-20230703-ARM64.iso <br>milestone=Desktop-V10-SP1-2303-update1-Wayland-Release-General-kirin990-20230703【仅支持以上iso对应版本】 |
| Kylin-V10-SP1-2303 | x86 | VDI5.9.6 | Kylin | 测试镜像： <br>Kylin-Desktop-V10-SP1-2303-update1-Wayland-Release-General-kirin9006c-20230703-ARM64.iso milestone=Desktop-V10-SP1-2303-update1-Wayland-Release-General-kirin9006c-20230703【仅支持以上iso对应版本】 |
| UOS-20-1060 | x86 | VDI5.9.6 | UOS | 测试镜像： <br>uos-desktop-20-professional-1060-arm64-202309.iso <br>MajorVersion=20 <br>MinorVersion=1060 <br>OsBuild=11014.101.100<br>【仅支持以上iso对应版本】 |
| UOS-20-1060 | x86 | VDI5.9.6 | UOS | 支持x86/c86：海光C86 2号3250/3450/2号5280/5280/5380/5385/5390/7159/7185/7285/7390/7391/4G5440/4G7470/4G7490； 兆芯KX-U6780A/KX-6440MA/KH-S30000/KH-7000/C4701；Intel/AMD 通用 HWE 架构。 特别声明：不支持申威版。<br>测试镜像： <br>uos-desktop-20-professional-1060-arm64-202309.iso MajorVersion=20 MinorVersion=1060 OsBuild=11014.101.100<br>【仅支持以上iso对应版本】 |
| UOS-20-1060 | x86 | VDI5.9.6 | UOS | 测试镜像： <br>uos-desktop-20-professional-L420-L540-1060-arm64-HISILICON-202401-fix.iso <br>MajorVersion=20 <br>MinorVersion=1060 <br>OsBuild=11014.103.100<br>【仅支持以上iso对应版本】 |
| UOS-20-1060 | x86 | VDI5.9.6 | UOS | 测试镜像： uos-desktop-20-professional-1060-loongarch64-202309.iso <br>MajorVersion=20 <br>MinorVersion=1060 <br>OsBuild=11013.101.100<br>【仅支持以上iso对应版本】 |
| UOS-20-1060 | x86 | VDI5.9.6 | UOS | 测试镜像： <br>uos-desktop-20-professional-1060-amd64-202309.iso<br>【仅支持以上iso对应版本】 |
| win11 24H2（专业、企业、教育） | x86 | VDI5.9.1 | Windows |  |
| macOS 26.x（最新验证26.0Beta版-25A5316i） | x86 | VDI5.9.6 | MacOS | 目前已支持至mac26.5 |
| Mac15.7 | x86 | VDI5.9.6_EN | MacOS |  |
| Mac26.1 | x86 | VDI5.9.8 | MacOS |  |
| Mac26.3 | x86 | VDI5.9.8 | MacOS |  |
| Mac26.5 | x86 | VDI5.9.8 | MacOS |  |
| Kylin-V10-SP1-2503 | x86 | VDI5.9.6 | Kylin | 支持x86： 兆芯KX-U6780A/KX-6440MA/KH-S30000/KH-7000/C4701；Intel/AMD 通用 HWE 架构。 <br>特别声明：不支持申威版<br>VDI5.9.6需要打3号或以后通用补丁包 kylin2503 测试支持的 ISO 清单<br>1.Kylin-Desktop-V10-SP1-2503-Release-20250430-X86_64.iso<br>注意事项：1.所有 ISO 版本均需从麒麟官网 / 统信官网下载正式版，非官网镜像可能存在兼容性问题，不建议使用；【仅支持以上iso对应版本】 |
| Kylin-V10-SP1-2403 | x86 | VDI5.9.6 | Kylin | 兆芯KX-U6780A/KX-6440MA/KH-S30000/KH-7000/C4701；Intel/AMD 通用 HWE 架构。<br>特别声明：不支持申威版<br>VDI5.9.6需要打3号或以后通用补丁包，测试支持的 ISO 清单<br>1.Kylin-Desktop-V10-SP1-2403-HWE-Release-20240430-x86_64.iso<br>2.Kylin-Desktop-V10-SP1-2403-Release-20240430-x86_64 兆芯.iso<br>注意事项：1. ISO 需从麒麟 / 统信官网下载正式版，非官网镜像可能存在兼容性问题，不建议使用【仅支持以上iso对应版本】 |
| UOS-20-1070 | x86 | VDI5.9.8 | UOS | 已支持u5<br>支持x86/c86：海光C86 2号3250/3450/2号5280/5280/5380/5385/5390/7159/7185/7285/7390/7391/4G5440/4G7470/4G7490；<br>兆芯KX-U6780A/KX-6440MA/KH-S30000/KH-7000/C4701；Intel/AMD 通用 HWE 架构。<br>特别声明：不支持申威版<br>VDI5.9.6需要打3号或以后通用补丁包测试支持的 ISO 清单<br>1.uniontechos-desktop-20-professional-W515x-W585x-1070-HISILICON.iso<br>2.uos-desktop-20-professional-1070-amd64-202408(ZHAOXINhaiguang).iso<br>3.uos-desktop-20-professional-1070-amd64haiguangzhaoxin-202412.iso<br>4.uos-desktop-20-professional-hwe-1070-amd64-202408(inteldilijiu).iso<br>5.uos-desktop-20-professional-hwe-1070-amd64-202412.iso<br>【仅支持以上iso对应版本】 |
| Win11 IoT LTSC | x86 | VDI5.9.8 | Windows | 内部测试镜像名称:MD5值<br>en-us_windows_11_iot_enterprise_ltsc_2024_x64_dvd_f6b14814.iso:66608a96a4f2d73b4a1d054e76e6eae4 |
| Win11 25H2（专业、企业、教育） | x86 | VDI5.9.8 | Windows | 内部测试镜像名称:MD5值<br>zh-cn_windows_11_business_editions_version_25h2_x64_dvd_22759158.iso:360ec3cb5d0d425215e4f1ac348a059 |
| ubuntu24.04 | x86 | VDI5.9.8 | Ubuntu | 内部测试镜像名称:MD5值<br>ubuntu-24.04-desktop-amd64.iso:3b7c9731cd61b718a9163a0cbab27512 |

### ARM 架构（28 条）

> 适用于飞腾 / 鲲鹏 / 麒麟等 ARM 系列处理器的客户端。

| 系统名称 | CPU架构 | 最低版本 | 系统类型 | 备注 |
|---|---|---|---|---|
| Kylin-V10-SP1-2203 | ARM | VDI5.5.6 | Kylin |  |
| UOS-20-1022 | ARM | VDI5.4.14 | UOS |  |
| UOS-20-1031 | ARM | VDI5.4.9 | UOS |  |
| UOS-20-1032 | ARM | VDI5.4.14 | UOS |  |
| UOS-20-1040 | ARM | VDI5.4.14 | UOS |  |
| UOS-20-1041 | ARM | VDI5.4.14 | UOS |  |
| UOS-20-1042 | ARM | VDI5.4.14 | UOS |  |
| Kylin-V10-20200710 | ARM | VDI5.4.9 | Kylin |  |
| Kylin-V10-202101 | ARM | VDI5.4.9 | Kylin |  |
| Kylin-V10-SP1-202107 | ARM | VDI5.4.14 | Kylin |  |
| Kylin-V10-SP1-2303 | ARM | VDI5.9.1 | N/A | mips测试镜像：Kylin-Desktop-V10-SP1-General-Release-2303-MIPS64el.iso<br>dist_id=Kylin-Desktop-V10-SP1-General-Release-2303-mips64el-2023-03-27 13:16:24<br>arm测试镜像：Kylin-Desktop-V10-SP1-General-Release-2303-ARM64.iso<br>dist_id=Kylin-Desktop-V10-SP1-General-Release-2303-arm64-2023-03-27 13:23:49<br>x86测试镜像：Kylin-Desktop-V10-SP1-General-Release-2303-X86_64.iso<br>dist_id=Kylin-Desktop-V10-SP1-General-Release-2303-x86_64-2023-03-27 13:07:38【仅支持以上iso对应版本】 |
| UOS-20-1050 u3 | ARM | VDI5.9.1 | N/A |  |
| Kylin-V10-SP1-202110 | ARM | VDI5.4.15 | Kylin |  |
| Kylin-V10-SP1-2203 | ARM | VDI5.9.6 | Kylin | 测试镜像：  Kylin-Desktop-V10-SP1-2203-kirin9006c-RC1-Build01-20230310-ARM64.iso  milestone=Desktop-V10-SP1-2203-kirin9006c-RC1-Build01-20230310【仅支持以上iso对应版本】 |
| Kylin-V10-SP1-2303 | ARM | VDI5.9.6 | Kylin | 测试镜像： <br>Kylin-Desktop-V10-SP1-2303-update1-Wayland-Release-General-kirin9006c-20230703-ARM64.iso milestone=Desktop-V10-SP1-2303-update1-Wayland-Release-General-kirin9006c-20230703【仅支持以上iso对应版本】 |
| Kylin-V10-SP1-2303 | ARM | VDI5.9.6 | Kylin | 测试镜像： <br>Kylin-Desktop-V10-SP1-2303-update1-Wayland-Release-General-kirin9006c-20230703-ARM64.iso milestone=Desktop-V10-SP1-2303-update1-Wayland-Release-General-kirin9006c-20230703【仅支持以上iso对应版本】 |
| UOS-20-1060 | ARM | VDI5.9.6 | UOS | 支持： 飞腾腾锐D2000/FT2000/FT2000+/FT1500/腾锐D3000/腾锐D3000M； 鲲鹏920；麒麟990/9006c；龙芯3A3000/3A4000/3A5000/3A6000 <br>特别声明：不支持申威版<br>测试镜像： <br>1.uos-desktop-20-professional-1060-arm64-202309.iso <br>MajorVersion=20 <br>MinorVersion=1060 <br>OsBuild=11014.101.100<br>2.uos-desktop-20-professional-W515-L410-W585-1060-arm64-HISILICON-202401-fix.iso<br> MajorVersion=20<br> MinorVersion=1060<br> OsBuild=11014.103.100<br>3.uos-desktop-20-professional-1060-loongarch64-202309.iso<br> MajorVersion=20 <br>MinorVersion=1060<br> OsBuild=11013.101.100<br>4. uos-desktop-20-professional-L420-L540-1060-arm64-HISILICON-202401-fix.iso <br>MajorVersion=20 <br>MinorVersion=1060 <br>OsBuild=11014.103.100<br>【仅支持以上iso对应版本】 |
| UOS-20-1060 | ARM | VDI5.9.6 | UOS | 测试镜像： <br>uos-desktop-20-professional-W515-L410-W585-1060-arm64-HISILICON-202401-fix.iso <br>MajorVersion=20 <br>MinorVersion=1060 <br>OsBuild=11014.103.100<br>【仅支持以上iso对应版本】 |
| UOS-20-1060 | ARM | VDI5.9.6 | UOS | 测试镜像： <br>uos-desktop-20-professional-L420-L540-1060-arm64-HISILICON-202401-fix.iso <br>MajorVersion=20 <br>MinorVersion=1060 <br>OsBuild=11014.103.100<br>【仅支持以上iso对应版本】 |
| UOS-20-1060 | ARM | VDI5.9.6 | UOS | 测试镜像： <br>uos-desktop-20-professional-1060-loongarch64-202309.iso<br>MajorVersion=20 <br>MinorVersion=1060 <br>OsBuild=11013.101.100<br>【仅支持以上iso对应版本】 |
| UOS-20-1060 | ARM | VDI5.9.6 | UOS | 测试镜像： <br>uos-desktop-20-professional-1060-amd64-202309.iso<br>【仅支持以上iso对应版本】 |
| UOS-20-1050 u4 专业版 | ARM | VDI5.9.8 | UOS 专业版 V20 1050 | 内部缺陷号：2026031600087<br><br>缺陷描述：组策略开启剪切板双向拷贝后，独享桌面和纳管往终端拷贝文本文件资源失败<br><br>问题原因：<br>1、系统兼容性问题：Wayland架构（Kirin990和Kirin9006c）+ UOS1050系统作为客户端接入Windows虚拟机时，剪切板文件拷贝功能异常<br>2、非流式剪切板方案限制：信创客户端剪切板copy文件使用非流式剪切板，在客户端请求剪切板数据时，通过磁盘映射获取服务端文件位置，copy到客户端临时目录。在这一过程中UOS1050系统剪切板会出现异常<br>3、厂商不提供补丁：UOS厂商不再对1050版本出补丁包（只对新版本出补丁），而UOS1060通过厂商补丁已解决此问题<br><br>解决方案：<br>升级 UOS1060及以上版本解决该问题 |
| Kylin-V10-SP1-2503 | ARM | VDI5.9.8 | Kylin | 支持： 飞腾腾锐D2000/FT2000/FT2000+/FT1500/腾锐D3000/腾锐D3000M； 麒麟9006c：鲲鹏920；龙芯3A5000/3A6000<br>特别声明：不支持龙芯mips64el、不支持kirin990/kirin9000c、不支持申威版<br>VDI5.9.6需要打3号或以后通用补丁包 kylin2503 测试支持的 ISO 清单<br>1.Kylin-Desktop-V10-SP1-2503-Release-20250430-ARM64.iso<br>2.Kylin-Desktop-V10-SP1-2503-Release-20250430-LoongArch64.iso<br>注意事项：1.所有 ISO 版本均需从麒麟官网 / 统信官网下载正式版，非官网镜像可能存在兼容性问题，不建议使用；【仅支持以上iso对应版本】 |
| Kylin-V10-SP1-2403 | ARM | VDI5.9.6 | Kylin | 飞腾腾锐D2000/FT2000/FT2000+/FT1500/腾锐D3000/腾锐D3000M； 鲲鹏920；麒麟990/9006c；龙芯3A3000/3A4000/3A5000/3A6000<br>特别声明：不支持申威版<br>VDI5.9.6需要打3号或以后通用补丁包，测试支持的 ISO 清单<br>1.Kylin-Desktop-V10-SP1-2403-Release-20240430-arm64feiteng.iso<br>2.Kylin-Desktop-V10-SP1-2403-Release-20240430-arm64 鲲鹏.iso<br>3.Kylin-Desktop-V10-SP1-2403-update1-Wayland-Release-Retail-HW-kirin9006c-20240910-ARM64.iso<br>4.Kylin-Desktop-V10-SP1-2403-Release-20240506-loongarch64.iso<br>5.Kylin-Desktop-V10-SP1-2403-update1-Wayland-Release-Retail-HW-kirin990-20260212-ARM64.iso<br>6.Kylin-Desktop-V10-SP1-2403-Release-20240430-mips64el.iso<br>注意事项：1. ISO 需从麒麟 / 统信官网下载正式版，非官网镜像可能存在兼容性问题，不建议使用【仅支持以上iso对应版本】 |
| UOS-20-1070 | ARM | VDI5.9.8 | UOS | 已支持u5<br>支持：<br>飞腾腾锐D2000/FT2000/FT2000+/FT1500/腾锐D3000/腾锐D3000M；<br>鲲鹏920；麒麟990/9006c；龙芯3A3000/3A4000/3A5000/3A6000<br>特别声明：不支持申威版<br>VDI5.9.6需要打3号或以后通用补丁包测试支持的 ISO 清单<br>1.uos-desktop-20-professional-1070-arm64(feiteng).iso<br>2.uos-desktop-20-professional-1070-arm64feitei-202412.iso<br>3.uos-desktop-20-professional-1070-loongarch64-202408.iso<br>4.uos-desktop-20-professional-1070-loongarch64-202412.iso<br>5.uos-desktop-20-professional-L410-W515-W585-1070-arm64.iso<br>6.uos-desktop-20-professional-L420-L540-1070-arm64-202503.iso<br>【仅支持以上iso对应版本】 |
| Android4.x~Android15.x | ARM | VDI5.0 | Android | VDI5.9.6之前版本仅支持32位系统，android 14/15在部分手机上会提示应用不兼容。可以升级vdi5.9.6R1之后版本，华为商城、google商城都可以下载 |
| iOS7.x~iOS18.5 | ARM | VDI5.0 | iOS |  |
| iOS 26.x（当前最新验证26.6.2） | ARM | VDI5.9.6 | iOS |  |

### c86 架构（2 条）

> 适用于海光 C86 处理器的客户端（国产 x86 兼容架构）。

| 系统名称 | CPU架构 | 最低版本 | 系统类型 | 备注 |
|---|---|---|---|---|
| Kylin-V10-SP1-2403 | c86 | VDI5.9.6 | Kylin | 海光C86 2号3250/3450/2号5280/5280/5380/5385/5390/7159/7185/7285/7390/7391/4G5440/4G7470/4G7490；<br>特别声明：不支持申威版<br>VDI5.9.6需要打3号或以后通用补丁包，测试支持的 ISO 清单<br>1.Kylin-Desktop-V10-SP1-2403-Release-20240430-x86_64 海光.iso<br>注意事项：1. ISO 需从麒麟 / 统信官网下载正式版，非官网镜像可能存在兼容性问题，不建议使用【仅支持以上iso对应版本】 |
| Kylin-V10-SP1-2503 | c86 | VDI5.9.6 | Kylin | 支持：海光C86 2号3250/3450/2号5280/5280/5380/5385/5390/7159/7185/7285/7390/7391/4G5440/4G7470/4G7490；<br>特别声明：不支持申威版<br>VDI5.9.6需要打3号或以后通用补丁包 kylin2503 测试支持的 ISO 清单<br>1.Kylin-Desktop-V10-SP1-2503-Release-20250430-X86_64.iso<br>注意事项：1.所有 ISO 版本均需从麒麟官网 / 统信官网下载正式版，非官网镜像可能存在兼容性问题，不建议使用；【仅支持以上iso对应版本】 |