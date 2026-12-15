# 需求
当前工程为VDI VDI5.9.6R1产品的知识库工程，基于知识库补齐关键进程的各个平台关键进程信息（最好还有各个进程的模块依赖图，但各个端的不一样）、常见的业务列表中各个业务的数据流（各个终端的流程可能有差别），进程信息保存到vdi-kbs-process.md文件，每个终端的业务数据流保存到vdi-kbs-workflow-<终端名>.md文件

## 各端代码映射表
### 终端名映射表
| 端 | 终端名 | 样板日志目录 |
| --- | -------- | ----------- |
| windows客户端 | windows | /home/sangfor/data/logs/windows |
| mac客户端 | mac | /home/sangfor/data/logs/mac |
| linux客户端 | linux | /home/sangfor/data/logs/linux |
| android4瘦终端 | android4 | /home/sangfor/data/logs/android4 |
| android8瘦终端 | android8 | /home/sangfor/data/logs/android8 |
| debian瘦终端 | debian | /home/sangfor/data/logs/debian |
| aPhone移动端 | aphone | /home/sangfor/data/logs/aPhone |
| iPhone移动端 | iphone | /home/sangfor/data/logs/iPhone |

### 资源服务器映射表
| 端 | agent名 | 样板日志目录 |
| --- | -------- | ----------- |
| windows虚拟机 | windows-agent | /home/sangfor/data/logs/winAgent |
| linux虚拟机 | linux-agent | /home/sangfor/data/logs/linuxAgent |
| sbc1远程应用 | rapp-agent | /home/sangfor/data/logs/sbc1 |
| sbc2远程应用 | sbc-agent | /home/sangfor/data/logs/sbc2 |
| PC工作站 | pc-agent | /home/sangfor/data/logs/xdesk |

### 平台服务器映射表
| 端 | 服务名 | 样板日志目录 |
| --- | -------- | ----------- |
| vmp | qemu | /home/sangfor/data/logs/qemu |
| hci | qemu | /home/sangfor/data/logs/qemu |
| vdc | vdc | /home/sangfor/data/logs/vdc |
| aspace | aspace | /home/sangfor/data/logs/aspace |
| iom | iom | /home/sangfor/data/logs/iom |

### 公共模块名映射表
| 模块名称 | 说明 |
| ----------- | ----------- |
| sdxc | VDI5.9.8 |
| usbmagic | VDI5.9.8 |
| SDT | VDI5.4.11 |
| sdx-net | VDI5.9.6 |
| sdx-client | VDI5.9.6 |
| libuvcsrv | VDI5.9.0 |
| vmtool | VDI5.9.0 |
| host-render | VDI5.9.0 |

## 关键进程

### 终端Agent进程
| 端 | 进程名称 | 日志文件 | 说明 |
| -------- | -------- | ----------- | ----------- |
| windows客户端 | `vECAgent.exe` | `ecagent.log` | 跟浏览器、VDI客户端通信、atrust通信（mongoose HTTP 服务；产品口径亦称 ECAgent），VDI5.9.8之前版本 |
| windows客户端 | `sdxc_agent.exe` | `sdxc_agent*.log` | 跟浏览器、VDI客户端通信、atrust通信，VDI5.9.8版本以及之后版本 |
| mac客户端 |  |  |  |
| mac客户端 | `sdxc_agent` | `sdxc_agent*.log` | 跟浏览器、VDI客户端通信、atrust通信，VDI5.9.8版本以及之后版本 |
| linux客户端 |  |  |  |
| linux客户端 | `sdxc_agent` | `sdxc_agent*.log` | 跟浏览器、VDI客户端通信、atrust通信，VDI5.9.8版本以及之后版本 |
| android4瘦终端 | `TCAgent` | `logcat.txt` |  |
| android8瘦终端 | `TCAgent` | `logcat.txt` |  |
| debian瘦终端 |  |  |  |
| aPhone移动端 |  |  |  |
| iPhone移动端 |  |  |  |


### vdi客户端进程
| 端 | 进程名称 | 日志文件 | 说明 |
| -------- | -------- | ----------- | ----------- |
| windows客户端 | `SangforCSClient.exe` | `csclient.log` | 登录、资源列表、资源会话管理、注销，VDI5.9.8之前版本 |
| windows客户端 | `sdxc_client.exe` | `sdxc_client*.log` | 登录、资源列表、资源会话管理、注销，VDI5.9.8版本以及之后版本 |
| mac客户端 | `SangforVDIClient.app` |  |  |
| mac客户端 | `sdxc_client` | `sdxc_client*.log` | 登录、资源列表、资源会话管理、注销，VDI5.9.8版本以及之后版本 |
| linux客户端 |  |  |  |
| linux客户端 | `sdxc_client` | `sdxc_client*.log` | 登录、资源列表、资源会话管理、注销，VDI5.9.8版本以及之后版本 |
| android4瘦终端 | EasyConnect | `logcat.txt` |  |
| android8瘦终端 | EasyConnect | `logcat.txt` |  |
| debian瘦终端 |  |  |  |
| aPhone移动端 |  |  |  |
| iPhone移动端 |  |  |  |

### 虚拟桌面会话进程
| 端 | 进程名称 | 日志文件 | 说明 |
| -------- | -------- | ----------- | ----------- |
| windows客户端 | `RVLSession.exe` | `rvlsession_<ResId>.log` | 虚拟桌面资源→**SPICE**协议，也称"虚拟桌面会话进程" |
| mac客户端 |  |  |  |
| linux客户端 |  |  |  |
| android4瘦终端 |  |  |  |
| android8瘦终端 |  |  |  |
| debian瘦终端 |  |  |  |
| aPhone移动端 |  |  |  |
| iPhone移动端 |  |  |  |

### sbc1会话进程
| 端 | 进程名称 | 日志文件 | 说明 |
| -------- | -------- | ----------- | ----------- |
| windows客户端 | `SRAPSession2.exe` | `srap_session.log` | sbc1 远程应用会话，使用 **NGS2** 协议，rdp协议 |
| mac客户端 |  |  |  |
| linux客户端 |  |  |  |
| android4瘦终端 |  |  |  |
| android8瘦终端 |  |  |  |
| debian瘦终端 |  |  |  |
| aPhone移动端 |  |  |  |
| iPhone移动端 |  |  |  |

### sbc2会话进程
| 端 | 进程名称 | 日志文件 | 说明 |
| -------- | -------- | ----------- | ----------- |
| windows客户端 | `SBCSession.exe` | `SBCSession_<serverId>.log` | sbc2 远程应用会话，使用 **SDX** 协议 |
| mac客户端 |  |  |  |
| linux客户端 |  |  |  |
| android4瘦终端 |  |  |  |
| android8瘦终端 |  |  |  |
| debian瘦终端 |  |  |  |
| aPhone移动端 |  |  |  |
| iPhone移动端 |  |  |  |

### pc纳管会话进程
| 端 | 进程名称 | 日志文件 | 说明 |
| -------- | -------- | ----------- | ----------- |
| windows客户端 | `RVLSession.exe` | `rvlsession_<ResId>.log` | **PC 工作站资源→SDX**协议 |
| mac客户端 |  |  |  |
| linux客户端 |  |  |  |
| android4瘦终端 |  |  |  |
| android8瘦终端 |  |  |  |
| debian瘦终端 |  |  |  |
| aPhone移动端 |  |  |  |
| iPhone移动端 |  |  |  |

### 资源服务端的网络监控进程

| 端 | 进程名称 | 日志文件 | 说明 |
| -------- | -------- | ----------- | ----------- |
| vmp | qemu | `sfvt_qemu_*.log` | vdi5.6.0之前版本 |
| hci | qemu | `sfvt_qemu_*.log` | vdi5.9.0+版本 |
| sbc1 | `SRAPWorker.exe` | `SRAPWorker.log` |  |
| sbc2 | `sdxhost.exe` |  |  |
| pc工作站 | `sdxhost.exe` |  |  |

### 资源服务端的图像编码进程

| 端 | 进程名称 | 日志文件 | 说明 |
| -------- | -------- | ----------- | ----------- |
| vmp | qemu | `sfvt_qemu_*.log` | vdi5.6.0之前版本 |
| hci | qemu | `sfvt_qemu_*.log` | vdi5.9.0+版本 |
| sgax1协议 | `GPCapture.dll` | `GPCapture.log` |  |
| sgax2协议 | VDDisplay.exe` | `vddisplay.log` |  |
| sbc1 | `SRAPSrv.exe` | `SRAPSrv.log` |  |
| sbc2 | `sdxcapture.exe` |  |  |
| pc工作站 | `sdxcapture.exe` |  |  |

### 资源服务端的服务端Agent进程

| 端 | 进程名称 | 日志文件 | 说明 |
| -------- | -------- | ----------- | ----------- |
| windows虚拟机 | `RVLAgent.exe` | `rvlagent.log` |  |
| linux虚拟机 | `spice-vdagent` | `system.log` |  |
| sbc1 | `SfRemoteAppAgent.exe` | `app_agent.log` |  |
| sbc2 | `SfRemoteAppAgent.exe` | `app_agent.log` |  |
| pc工作站 | `xagent.exe` | `app_agent.log` |  |

## 业务说明
**资源服务器**: vmp（虚拟桌面、VDI5.6.0之前版本）、hci（虚拟桌面、VDI5.6.0之后版本、winserver（sbc1远程应用、sbc2远程应用）、windows（pc工作站）
**认证服务器**：vdc、aspace（也叫UDM）

### 终端的业务链路

根据VDI终端业务运行线路，终端运行线路主要分为6阶段：连接认证服务器、vdi用户登录、获取资源配置、访问资源、关闭资源会话、vdi用户注销。

#### 连接认证服务器
连接阶段主要是执行跟VDC建立最优连接，检查更新、更新主题等

##### pc客户端（windows客户端、linux客户端、mac客户端、aPhone客户端、iPhone客户端）连接流程
```
vdi客户端启动--> 选路 --> 检查更新（跟认证服务器通信）-->发送预认证请求（向认证服务器获取认证方式）--> 显示认证界面 
```

##### 瘦终端（android4瘦终端、android8瘦终端、debians瘦终端）连接流程
```
终端Agent启动--> 选路 -->启动tcmgr长连接-->检查更新（跟认证服务器通信）-->拉起vdi客户端进程--->发送预认证请求（向认证服务器获取认证方式）-->认证界面
```

#### vdi用户登录
登录阶段主要是向VDC登录认证，并请求用户配置和资源列表
##### VDI客户端登录：
```
vdi客户端点击登录-->发送认证请求（向vdc认证）--->认证成功--->发送用户配置请求--->发送rclist请求（/por/conf.csp或/por/udm_rclist.csp）--->启动tcmgr、timequery长连接---->显示资源页面-->如果vdc策略设置了跳转资源或者用户仅关联了一个资源，则自动访问该资源
                                                                                                           └──->版本不一致，需要升级-->下载升级包-->安装升级包-->重新拉起-->vdi客户端
```

##### 浏览器联动登录：
```
浏览器输入认证服务器（vdc/aspace）门户url-->连接终端Agent（mongoose）--> 检查客户端是否已经登录-->SangforUpdate检查更新-->浏览器认证-->终端Agent-->拉起vdi客户端-->vdi客户端使用twfid认证自动登录
```

##### atrust联动登录：
```
atrust本次登录首次点击vdi资源-->终端Agent实例初始化初始化-->终端Agent检查客户端是否登录-->SangforUpdate检查更新-->拉起vdi客户端-->vdi客户端自动登录认证（跟vdc/aspace通信）
```

#### 获取资源配置
获取资源配置阶段主要是向vdc请求准备要访问的资源配置

##### vdc获取资源配置：
```
用户点击资源-->和vdc建立tls连接-->向vdc查询资源配置（策略）---->获取配置成功-->根据资源类型拉起资源会话进程（sbc1会话进程/sbc2会话进程/虚拟桌面会话进程）
```

##### aspace获取资源配置：
```
用户点击资源-->连接资源所在的vdc-->版本更新检查-->自动登录该vdc-->和vdc建立tls连接-->向vdc查询资源配置（策略）---->获取配置成功-->根据资源类型拉起资源会话进程（sbc1会话进程/sbc2会话进程/虚拟桌面会话进程）
```

#### 访问资源
访问资源阶段主要是连接资源服务器，跟资源服务器建立通道，收发通道数据，解码、渲染图像，播放音频等

##### 虚拟桌面访问流程
```
会话进程启动-->解析资源配置-->连接资源服务（主通道连接）--->主通道连接并握手成功，连接其它通道-->向虚拟桌面agent发送显示配置(分辨率、dpi、双屏)-->虚拟桌面agent处理显示配置-->虚拟桌面agent显示驱动设置显示器 -->会话进程处理显示通道surface创建消息-->显示窗口----> 使用input交互
```

##### sbc1资源访问流程
```
会话进程启动-->解析资源配置-->连接srapworker-->rdp server(微软的rdp服务)-->通道握手
```

##### sbc2资源访问流程
```
会话进程启动-->解析资源配置-->连接xhost--->主通道连接并握手成功，连接其它通道
```

##### pc工作站访问流程
```
会话进程启动-->解析资源配置-->连接xhost--->主通道连接并握手成功，连接其它通道
```

#### 关闭资源会话
关闭资源会话阶段主要是断开跟资源服务器的连接，停止资源会话，释放会话资源
##### 虚拟桌面会话关闭流程
```
用户点击导航栏的关闭按钮-->通知所用通道工作线程退出-->所有通道断开连接-->释放会话资源-->关闭窗口
```

##### sbc1资源会话关闭流程

##### sbc2资源会话关闭流程

##### pc纳管资源会话关闭流程

#### vdi用户注销
注销阶段主要是关闭所有的资源会话，并注销vdi登录用户，返回到认证界面

##### vdc注销登录
```
用户点击注销-->通知所有资源会话进程退出-->停止timequery/tcmgr长连接--->发送注销请求（/por/logout.csp）-->客户端进程退出
```

##### aspace注销登录
```
用户点击注销-->VDC注销登录-->UDM用户注销-->客户端返回认证页面
```

### 关键业务数据流

常见的业务列表
| # | 业务 | 英文名 | Skill 名 |
|---|------|--------|----------|
| 1 | 选路连接 | client-line | vdi-client-line-analyzer |
| 2 | 用户名认证 | client-userauth | vdi-client-userauth-analyzer |
| 3 | 证书认证 | client-pwdauth | vdi-client-certauth-analyzer |
| 4 | tcmgr长连接 | client-tcmgr | vdi-client-tcmgr-analyzer |
| 5 | timequery长连接 | client-timequery | vdi-client-timequery-analyzer |
| 6 | 资源请求 | client-rclist| vdi-client-rclist-analyzer |
| 7 | 资源配置请求 | client-rcvisitor | vdi-client-rcvisitor-analyzer |
| 8 | sbc1远程应用通道连接 | sbc1-connect | vdi-sbc1-connect-analyzer |
| 9 | sbc1远程应用通道重连 | sbc1-reconnect | vdi-sbc1-reconnect-analyzer |
| 10 | sbc1远程应用input | sbc1-input | vdi-sbc1-input-analyzer |
| 11 | sbc1远程应用显示 | sbc1-display | vdi-sbc1-display-analyzer |
| 12 | sbc1远程应用水印 | sbc1-watermark | vdi-sbc1-watermark-analyzer |
| 13 | sbc1远程应用放音 | sbc1-playback | vdi-sbc1-playback-analyzer |
| 14 | sbc1远程应用录音 | sbc1-record | vdi-sbc1-record-analyzer |
| 15 | 虚拟桌面通道连接 | vdesk-connect | vdi-vdesk-connect-analyzer |
| 16 | 虚拟桌面input | vdesk-input | vdi-vdesk-input-analyzer |
| 17 | 虚拟桌面图像显示 | vdesk-display | vdi-vdesk-display-analyzer |
| 18 | 虚拟桌面水印 | vdesk-watermark | vdi-vdesk-watermark-analyzer |
| 19 | 虚拟桌面放音 | vdesk-playback | vdi-vdesk-playback-analyzer |
| 20 | 虚拟桌面录音 | vdesk-record | vdi-vdesk-record-analyzer |
| 21 | 虚拟桌面剪贴板映射 | vdesk-clipboard | vdi-vdesk-clipboard-analyzer |
| 22 | 虚拟桌面重连 | vdesk-reconnect | vdi-vdesk-reconnect-analyzer |
| 23 | 虚拟桌面分辨率同步 | vdesk-resolution | vdi-vdesk-resolution-analyzer |
| 24 | 3D虚拟桌面SGAX显示 | vdesk-sgax | vdi-vdesk-sgax-analyzer |
| 25 | 3D虚拟桌面SGAX2显示 | vdesk-sgax2 | vdi-vdesk-sgax2-analyzer |
| 26 | 虚拟桌面虚拟打印 | vdesk-printer | vdi-vdesk-printer-analyzer |
| 27 | 虚拟桌面视频重定向 | vdesk-mmr | vdi-vdesk-mmr-analyzer |
| 28 | 虚拟桌面网页视频重定向 | vdesk-h5mmr | vdi-vdesk-h5mmr-analyzer |
| 29 | 虚拟桌面极域广播 | vdesk-redu | vdi-vdesk-redu-analyzer |
| 30 | 虚拟桌面课表切换 | vdesk-course | vdi-vdesk-course-analyzer |
| 31 | 虚拟桌面usb映射 | vdesk-usbredir | vdi-vdesk-usbredir-analyzer |
| 32 | 虚拟桌面高拍仪 | vdesk-uvcredir | vdi-vdesk-uvcredir-analyzer |
| 33 | 虚拟桌面手写屏 | vdesk-displaylink | vdi-vdesk-displaylink-analyzer |
| 34 | 虚拟桌面触摸屏 | vdesk-touchscreen | vdi-vdesk-touchscreen-analyzer |
| 35 | 虚拟桌面磁盘映射 | vdesk-diskmap | vdi-vdesk-diskmap-analyzer |
| 36 | sbc2远程应用通道连接 | sbc2-connect | vdi-sbc2-connect-analyzer |
| 37 | sbc2远程应用input | sbc2-input | vdi-sbc2-input-analyzer |
| 38 | sbc2远程应用显示 | sbc2-display | vdi-sbc2-display-analyzer |
| 39 | sbc2远程应用水印 | sbc2-watermark | vdi-sbc2-watermark-analyzer |
| 40 | sbc2远程应用放音 | sbc2-playback | vdi-sbc2-playback-analyzer |
| 41 | sbc2远程应用录音 | sbc2-record | vdi-sbc2-record-analyzer |
| 42 | sbc2远程应用会话管理 | sbc2-sessions | vdi-sbc2-sessions-analyzer |
| 43 | sbc2远程应用upm | sbc2-upm | vdi-sbc2-upm-analyzer |
| 44 | sbc2远程应用通道重连 | sbc2-reconnect | vdi-sbc2-reconnect-analyzer |
| 45 | 瘦终端双网切换 | client-netswitch | vdi-client-netswitch-analyzer |
| 46 | 浏览器联动登录 | browser-login | vdi-browser-login-analyzer |
| 47 | atrust联动登录 | atrust-login | vdi-atrust-login-analyzer |
| 48 | 客户机认证 | guest-login | vdi-guest-login-analyzer |
| 49 | 内嵌套登录 | nest-login | vdi-nest-login-analyzer |
| 50 | 虚拟桌面upm | vdesk-upm | vdi-vdesk-upm-analyzer |
| 51 | 虚拟桌面单点登录 | vdesk-sso | vdi-vdesk-sso-analyzer |
| 52 | vdi客户端升级更新 | client-update | vdi-client-update-analyzer |
| 53 | 虚拟机同步ip | vdesk-setip | vdi-vdesk-setip-analyzer |
| 54 | agent升级 | agent-update | vdi-agent-update-analyzer |
| 55 | 虚拟机关闭电源 | vdesk-shutdown | vdi-vdesk-shutdown-analyzer |
| 56 | 虚拟机重启电源 | vdesk-restart | vdi-vdesk-restart-analyzer |
| 57 | 虚拟机还原快照 | vdesk-restore | vdi-vdesk-restore-analyzer |
| 58 | vdi 客户端主题更新 | client-themeupdate | vdi-client-themeupdate-analyzer |

#### 选路连接
```
用户输入中心管理器地址（认证服务器的ip或者域名）-->检查输入地址-->不是纯ip地址，请求输入的地址-->解析出的多个 IP-->并发请求-->选择最快返回成功的ip
```

#### 用户名认证
```
vdi 客户端输入账号密码
        │ 点击登录
        ▼
向认证服务器发送认证请求（HTTPS）
        │
        ▼
认证服务器执行认证
        │
        ▼
vdc/aspace 把认证结果返回给 vdi 客户端
        │
        ▼
vdi 客户端解析认证结果，判断是否还需要辅助认证（子认证）
        ├── 认证失败 ──────────────► 提示错误（用户名/密码错误、账号锁定等）
        ├── 需要子认证 ─► 弹出辅助认证 ─► 发子认证请求 ──► 认证成功
        └── 认证成功 ─────────────► 登录成功

```

#### 证书认证
```
vdi 客户端选择客户端证书（本地证书库 / UKey / 智能卡）
        │ 点击登录
        ▼
向认证服务器发送证书认证请求（HTTPS，/por/login_cert.csp）
        │
        ▼
认证服务器校验证书（CA 信任链 / 有效期 / 吊销 OCSP；UKey 另校验 PIN）
        │
        ▼
认证服务器把认证结果返回给 vdi 客户端
        │
        ▼
vdi 客户端解析认证结果，判断是否还需要辅助认证（子认证）
        ├── 认证失败 ──────────────► 提示错误（证书无效/证书过期/UKey 未插入/PIN 错误等）
        ├── 需要子认证 ─► 弹出辅助认证 ─► 发子认证请求 ──► 认证成功
        └── 认证成功 ─────────────► 登录成功
```

#### 虚拟桌面水印
```
会话进程启动
        │
        ▼
解析资源配置中的水印设置
        │
        ▼
开启了水印，则解析水印配置
        │
        ▼
  生成水印图片
        │
        ▼
虚拟机画面有变化时，合成水印
        │
        ▼
显示合成后的图像
```
