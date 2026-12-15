# 平台索引（platform-index.md）
> 供 analyzer 高频读取：关键名称 / 关键事项 / 终端·资源·服务端三大平台表 / 公共模块表 /
> 仓库分支映射 / 平台差异关键模块名。**以上各表以本文件为单一权威源**，
> `platform-architecture.md` 已不再保留副本（避免两处维护漂移）。
> 深度知识——专业名词说明、功能点列表、关键业务流——仍保留在
> `platform-architecture.md`，按需深入。
> 终端硬件功能特性（SN 前缀 → 型号/CPU/系统/网卡/唤醒/分辨率等）已迁至
> `client-features.md` 的「终端的硬件功能特性」章节。

## 关键名称
- 代码中的vpn都是指vdc
- 代码中的vDesktop、虚拟桌面、独享桌面都是指虚拟机
- 代码中的UDM都是指aspace
- 代码中的spice server都是指qemu
- 代码中的瘦终端、盒子都是指android4瘦终端或android8瘦终端或debians瘦终端
- 代码中的vmp、hci都是指vmp
- 代码中的EC、EasyConn、EasyConnect、vdi_client、SangforCSClient、SangforVDIClient、VDIClient、adesk-ec都是指vdi 客户端
- 代码中的ECAgent、TCAgent、vdi_webui_agent、CSAgent、 adesk-agent都是指终端agent
- 代码中的sbc1、remoteapp、rapp都是指sbc1远程应用协议,其是基于rdp协议（freerdp）开发的，其主要用于sbc1远程应用资源
- 代码中的sbc2、sdx是指sbc2远程应用协议，其基于spice协议开发，其主要用于sbc2远程应用资源、纳管pc
- 代码中的ngs(下一代协议栈)、ngs2都是指基于freerdp实现的rdp协议客户端，主要是用于sbc1远程应用资源、共享桌面
- 代码中的tgs（第三代协议栈）都是指基于spice协议的spice协议客户端，主要用于独享桌面（windows虚拟机资源、linux虚拟机资源）
- 代码中的sgax是指独享桌面的3d图形协议
- 代码中的AD代理、AD网络都是指与sangfor负载均衡网络设备通信
- 代码中的AD域是指微软的AD域认证
- 代码中的mix264是指hedc显示协议

专业名词说明（缩写/全称/含义表）见 `platform-architecture.md` 同名章节，按需查阅。

## 关键事项
  - 终端使用SGAX协议接入win7 3D虚拟机，图像数据是通过服务器的8888端口进行传输，仅支持有损压缩、无损压缩。
  - 终端使用SGAX2协议接入win10、win11 3D虚拟机，图像数据是基于spice的display通道传输，不依赖8888端口，支持有损压缩、无损压缩、无损双流压缩。
  - VDI5.9.6版本开始支持SDX协议，SDX协议调用sdx-net网络协议
  - VDI5.5.1版本开始支持SDT协议
  - android瘦终端(android4瘦终端、android8瘦终端)接入3D虚拟机仅支持有损编码
  - 双网瘦终端只有一张网卡和两个网口，网络切换是切换网口的连通和网络配置
  - 3D虚拟机不支持热迁移
  - 只有瘦终端才支持极域广播（redu）、课程表、视频重定向（mmr），且只有使用SRAP显示协议接入虚拟桌面资源才生效
  - upm仅支持sbc2远程应用资源和windows虚拟桌面资源
  - 信创虚拟机是指kylin、UOS系统的linux虚拟机，其一般运行在海光或arm架构的服务器上
  - linux虚拟机包含信创虚拟机、ubuntu、debian、centos系统的虚拟机，ubuntu、debian、centos系统的虚拟机一般搭建在intel或AMD cpu的服务器上


## 平台仓库 

终端类型和知识库路径射表
| 终端类型 | 简介 | 仓库路径 | 相对目录 | 知识库路径 | 终端架构文件 | platform_key |
|---------|---------|---------|---------|---------|-------------|-------------|
| android4瘦终端 | sangfor aDesk基于android 4.2系统上开发软硬件一体化的vdi客户端，提供 vdc 接入、rom升级、登录认证、资源列表显示、访问远程桌面、访问sbc1远程应用、访问虚拟即等核心功能 | git@cs.devops.sangfor.org:VDI/android/android.git | ./ | kb/vdi-kb/客户端/android4瘦终端 | client-platform-android4.md | client-android4 |
| android8瘦终端 | sangfor aDesk基于android 8.1 系统上开发软硬件一体化的vdi客户端，提供 vdc 接入、rom升级、登录认证、资源列表显示、访问远程桌面、访问sbc1远程应用、访问虚拟即等核心功能 | git@cs.devops.sangfor.org:VDI/android/Android8.1.git | ./ | kb/vdi-kb/客户端/android8瘦终端 | client-platform-android8.md | client-android8 |
| debian瘦终端 | sangfor aDesk基于debians系统上开发软硬件一体化的vdi客户端，提供 vdc 接入、rom升级、登录认证、资源列表显示、访问虚拟即等核心功能| git@cs.devops.sangfor.org:VDI/Debian/debians.git | ./ | kb/vdi-kb/客户端/debians瘦终端 | client-platform-debian.md | client-debian |
| linux客户端 | 基于linux系统（uos、kylin、ubuntu）上的vdi客户端，提供 vdc 接入、升级更新、登录认证、资源列表显示、访问远程桌面、访问sbc1远程应用、访问sbc2远程应用、访问虚拟即等核心功能 | git@cs.devops.sangfor.org:VDI/PR/vdi-linux-client.git | ./ | kb/vdi-kb/客户端/linux客户端 | client-platform-linux.md | client-linux |
| mac客户端 | 基于mac系统上的vdi客户端 | git@cs.devops.sangfor.org:VDI/Mac/macs.git | ./ | kb/vdi-kb/客户端/mac客户端 | client-platform-mac.md | client-mac |
| windows客户端 | 基于windows系统（windows7/10/11）上的vdi客户端，提供 vdc 接入、升级更新、登录认证、资源列表显示、访问远程桌面、访问sbc1远程应用、访问sbc2远程应用、访问虚拟即等核心功能 | git@cs.devops.sangfor.org:VDI/Windows/wins.git | x86/ | kb/vdi-kb/客户端/windows客户端 | client-platform-windows.md | client-windows |
| iPhone客户端 | 基于ios系统开发的vdi客户端，运行在ios手机或平板上 | git@cs.devops.sangfor.org:VDI/phone/phone.git | VDIClient/IOS/EasyConn| kb/vdi-kb/客户端/iOS移动端 | client-platform-iPhone.md | client-iphone |
| aPhone客户端 | 基于android系统开发的vdi客户端，运行在andoid手机或平板上，提供 vdc 接入、升级更新、登录认证、资源列表显示、访问远程桌面、访问sbc1远程应用、访问虚拟即等核心功能 | git@cs.devops.sangfor.org:VDI/phone/phone.git | VDIClient/Android/app | kb/vdi-kb/客户端/android移动端 | client-platform-aPhone.md | client-aphone |
| sdxc客户端 | 又称统一客户端，基于sdxc协议开发运行在pc（windows、linux、mac）的vdi 客户端，提供 vdc 接入、升级更新、登录认证、资源列表显示、访问远程桌面、访问sbc1远程应用、访问sbc2远程应用、访问虚拟即等核心功能，vdi5.9.8版本开始支持 | git@cs.devops.sangfor.org:VDI/Common/sdxc.git | ./ | kb/vdi-kb/客户端/统一终端 | client-platform-sdxc.md | client-sdxc |
| TCI胖终端 | 胖终端盒子，TODO | git@cs.devops.sangfor.org:VDI/TCI/UCC.git | ./ | kb/vdi-kb/客户端/TCI胖终端 | client-platform-tci.md | client-tci |
| PC一体化客户端 | windows PC利旧场景，安装windows 一体化插件后，pc启动自动拉起VDI 客户端 | git@cs.devops.sangfor.org:VDI/Windows/wins.git | ./ | kb/vdi-kb/客户端/PC一体化客户端 | client-platform-pc-integrated.md | client-pc-integrated |

> platform_key 用于子 agent 启动参数；终端/资源表为常驻映射，服务端表按 context 触发条件动态加入

资源类型和知识库路径射表
| 资源类型 | 简介 | 仓库路径 | 相对目录 | 知识库路径 | 资源架构文件 | platform_key |
|---------|---------|---------|---------|---------|-------------|-------------|
| linux虚拟机 | 又称linux虚拟桌面服务器，运行了 linux（uos、kylin、ubuntu）系统的vdi Agent | git@cs.devops.sangfor.org:VDI/Agent/linuxAgent.git | ./ | kb/vdi-kb/Agents/LinuxAgent
 | agent-platform-linux.md | agent-linux |
| windows虚拟机 | 又称windows虚拟桌面服务器，运行了windows（windows7/10/11）系统的vdi Agent | git@cs.devops.sangfor.org:VDI/Windows/wins.git | x86/vRemoteApp/vDesktopServ | kb/vdi-kb/Agents/vDeskAgent
 | agent-platform-windows.md | agent-windows |
| sbc1远程应用 | 又称1.0版本的远程应用服务器，基于rdp协议上开发，支持windows server 2008/2010/2012/2016/2019/2022等，自vdi3.0.0版本开始支持 | git@cs.devops.sangfor.org:VDI/Windows/wins.git | x86/vRemoteApp/vRemoteAppServer | kb/vdi-kb/Agents/RappAgent
 | agent-platform-rapp.md | agent-rapp |
| sbc2远程应用 | 又称2.0版本的远程应用服务器，基于sdx协议上开发，支持windows server 2016/2019/2022等，自vdi5.9.6版本开始支持 | git@cs.devops.sangfor.org:VDI/xdesk.git | ./ | kb/vdi-kb/Agents/SdxAgent
 | agent-platform-sdx.md | agent-sdx |
 | pc工作站 | 又称pc纳管，基于sdx协议上开发，支持windows server 2016/2019/2022等，自vdi5.9.6版本开始支持 | git@cs.devops.sangfor.org:VDI/xdesk.git | ./ | kb/vdi-kb/Agents/SdxAgent
 | agent-platform-pc.md | agent-pc |
| Windows10远程应用 | 基于windows10开发的sbc，其跟windows虚拟机的区别是禁用了explorer窗口管理器并对窗口进行了跟踪和裁剪。仅支持linux客户端接入 | git@cs.devops.sangfor.org:VDI/Windows/wins.git | ./ | kb/vdi-kb/Agents/Win10SbcAgent | agent-platform-windows10-sbc.md | agent-windows10-sbc |
| HCI虚拟机 | HCI产品的windows虚拟机，没有安装VDI agent，仅安装了vmtool工具 | git@mq.code.sangfor.org:VT/aCloud/compute/p2v.git | ./ | kb/vdi-kb/Agents/HciAgent | agent-platform-hcivm.md | agent-hcivm |

服务端平台和知识库路径射表
| 服务端平台 | 简介 | 仓库路径 | 相对目录 | 知识库路径 | 服务端架构文件 | platform_key | 触发条件 |
|---------|---------|---------|---------|---------|-------------|-------------|---------|
| vdc | vdi用户、认证、资源服务器管理平台，负责客户端的用户认证、配置、权限控制以及升级包管理等核心功能，还负责Agent服务器器的状态管理、升级等核心功能 | git@cs.devops.sangfor.org:VDI/Linux/linuxs.git | linux-server/ | kb/vdi-kb/VDC
 | server-platform-vdc.md | server-vdc | VDC 日志路径不为"无"或 VDC 代码路径有效 |
 | qemu | hci平台上的qemu进程，主要模块是spice server，负责spice协议的编码、帧控等关键功能，从vdi5.9.0版本支持 | git@mq.code.sangfor.org:VT/aCloud/compute/spice-server.git | spice-0.15.0/ | kb/vdi-kb/协议/spice-server
 | server-platform-qemu.md | server-qemu | QEMU 日志路径不为"无"或 QEMU 代码路径有效 |
| aspace | 统一域名管理平台(unified domain management)，又称UDM，自VDI5.5.3 颁布开始支持。通过统一门户访问多个VDC集群资源 | git@cs.devops.sangfor.org:VDI/UDM/udm-linux-server.git | ./ | kb/vdi-kb/服务端/aspace | server-platform-aspace.md | server-aspace | aspace 日志路径不为"无"或 aspace 代码路径有效 |
| IOM | 深信服桌面云智能运营平台，是一个细化监控分析+智能诊断的软件运维平台，提供业界领先的桌面云监控分析+智能诊断方案，可以侦测并发现70%以上的桌面云性能使用瓶颈相关问题，并按需提供优化解决方案。 | git@cs.devops.sangfor.org:VDI/IOM/iom-platform.git | ./ | kb/vdi-kb/服务端/IOM | server-platform-iom.md | server-iom | IOM 日志路径不为"无"或 IOM 代码路径有效 |

> platform_key 用于子 agent 启动参数；终端/资源表为常驻映射，服务端表按 context 触发条件动态加入

终端公共模块和知识库路径射表
| 模块名称 | 模块描述 | 源码路径 | 适用平台 | 最低版本 |
|--------|----------|--------|--------|--------|
| SDT | 基于srt开源工程实现的可靠udp通信，实现udp数据包丢包重传、网络带宽评估机制 | `<SDT代码>/.` | 所有终端 | VDI5.4.11 |
| sdx-net | sdx协议的网络通信库封装，支持tcp/udp通信，支持断线自动修复 | `<sdx-net代码>/.` | PC终端(windows/mac/linux客户端)、sbc2远程应用、纳管pc | VDI5.9.6 |
| sdx-client | sdx协议客户端，负责图像解码、渲染、水印渲染等功能 | `<sdx-client代码>/.` | PC终端(windows/mac/linux客户端)、sbc2远程应用、纳管pc | VDI5.9.6 |
| sdx | sbc2远程应用和pc工作站(纳管pc)的sdx协议模块 | `<sdx代码>/.` | sbc2远程应用、纳管pc（资源侧Agent） | VDI5.9.6 |
| sdxc | 统一客户端协议模块，vdi5.9.8版本开始支持的统一终端公共模块 | `<sdxc代码>/.` | PC终端(windows/mac/linux客户端) | VDI5.9.8 |
| usbmagic | PC终端usb映射模块，负责usb设备映射与重定向 | `<usbmagic代码>/.` | PC终端(windows/mac/linux客户端) | VDI5.9.8 |

qemu公共模块和知识库路径射表
| 模块名称 | 模块描述 | 源码路径 | 适用平台 | 最低版本 |
|--------|----------|--------|--------|--------|
| libuvcsrv | 高拍仪优化服务端，高拍仪图像解码、格式转化等 | `<qemu代码路径>/libuvcsrv` | qemu | VDI5.9.0 |

虚拟机内公共模块和知识库路径射表
| 模块名称 | 模块描述 | 源码路径 | 适用平台 | 最低版本 |
|--------|----------|--------|--------|--------|
| vmtool | 虚拟机内部的优化工具，负责网卡配置、虚拟机数据收集等 | `<vmtool代码>` | windows虚拟机、linux虚拟机（运行于虚拟机内，由Agent加载） | VDI5.9.0 |
| host-render | 3D windows虚拟机图像数据转发进程（sgax1协议转发），负责3D场景下图像数据转发 | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDGAX/G2H/Titan3D/host-renderer` | 3D windows虚拟机（windows虚拟机子场景，由Agent加载） | VDI5.9.0 |

## 端全景表（仓库 / 名称 / 标志 / 相对路径 / 支持版本 / cbm 工程名）

> 本表把「代码仓库 + 端名称 + 标志（platform_key）+ 仓库相对路径 + 支持版本 + codebase-memory 工程名后缀」合并为单一视图，供 code-trace 定位源码与确认 cbm 工程时一表查全。
>
> - **标志（platform_key）**：子 agent 启动参数用的平台标识，与 `vdi-log-analyzer` registry 的终端类型键一致。
> - **cbm 工程名**：`VDI<规整版本>-<后缀>`，如 `VDI596R1-debian`。后缀**大小写敏感**，须与下表逐字符一致。
> - **支持版本**：该端在 codebase-memory 中已建图（或已声明）的版本，逗号分隔。不在列表内的版本按"取最近的新版本"回退（见 `vdi-code-trace/SKILL.md`）。
> - **源码相对路径**：相对该端代码仓库根目录；cbm 工程的实际源码根为 `<版本目录>/<本列>`。
> - qemu 端跨架构：`< VDI5.9.0` 源码为 `vmp`（本列 `./`），`>= VDI5.9.0` 为 `hci/spice-server`（本列 `spice-0.15.0/`）；cbm 工程名统一为 `-qemu`。**注意**：源 `服务端平台表` 仅登记了 HCI 架构（`spice-server.git`）一行，vmp 架构的仓库 URL 未登记，故上表 vmp 行的仓库列标注为"见备注"，需要时以本地检出路径为准。
>
> **公共模块（SDT/sdx/sdxc/usbmagic 等）** 的 `platform_key` 在源表中为空（非独立平台，随宿主端进程加载），故本表统一标注"—（公共模块）"。
>
> **⚠️ 多代码仓库（一个端 → 多个 cbm 工程）**：本表每端只列**宿主（会话）仓库**一行的 cbm 工程后缀；但某些端**还依赖公共模块仓库**，一次代码分析需同时查询多个工程。典型：**VDI5.9.8 的 windows/linux/mac 客户端**——VDI5.9.8 只把**资源会话前的模块 + USB 映射模块**重构成了 `sdxc` 代码库；**资源会话模块（rvlsession / sbcsession / rappsession 等）未重构**，仍在宿主仓库（wins / vdi-linux-client / macs）。故其**有序工程列表**为：
>
> - `windows客户端`（VDI≥5.9.6）→ `VDI<ver>-wins`、`VDI<ver>-sdxClient`、`VDI<ver>-sdxNet`、`VDI<ver>-SDT`
> - `linux客户端`（VDI≥5.9.6）→ `VDI<ver>-linuxClient`、`VDI<ver>-sdxClient`、`VDI<ver>-sdxNet`、`VDI<ver>-SDT`
> - `mac客户端`（VDI≥5.9.6）→ `VDI<ver>-macs`、`VDI<ver>-sdxClient`、`VDI<ver>-sdxNet`、`VDI<ver>-SDT`
> - `sdxc客户端` → `VDI<ver>-sdxClient`、`VDI<ver>-sdxNet`、`VDI<ver>-SDT`
>
> 其中 `sdxc` 仓库在 cbm 中**拆为两个工程**：`VDI<ver>-sdxClient`（root `<ver>/sdx-client`）与 `VDI<ver>-sdxNet`（root `<ver>/sdx-net`）；`usbmagic` **无独立 cbm 工程**，其源码（`libusbmagic_*`）需在宿主仓库或本地检出路径内 grep。
>
> 工程后缀的可用版本门限（实测）：`sdxClient`/`sdxNet` ≥ VDI5.9.6，`SDT` ≥ VDI5.5.0R1。版本低于门限时不追加该工程。
>
> **权威机器可读映射见 `module-repo-map.json`**（端 → 宿主/共享仓库 → 工程后缀）；code-trace 的 SKILL 会自动按此逐工程扇出（`--project-scope auto`）。

### 终端

| 端名称 | 标志(platform_key) | 代码仓库 | 源码相对路径 | 支持版本 | cbm 工程名后缀 |
|---|---|---|---|---|---|
| android4瘦终端 | client-android4 | `git@cs.devops.sangfor.org:VDI/android/android.git` | `./` | VDI5.4.5R3、VDI5.5.0R1、VDI5.5.3R1、VDI5.5.3R2、VDI5.5.6、VDI5.5.6R1、VDI5.9.0、VDI5.9.1、VDI5.9.1R1、VDI5.9.1R2、VDI5.9.1R3、VDI5.9.6、VDI5.9.6R1、VDI5.9.8 | `android4` |
| android8瘦终端 | client-android8 | `git@cs.devops.sangfor.org:VDI/android/Android8.1.git` | `./` | VDI5.4.5R3、VDI5.5.0R1、VDI5.5.3R1、VDI5.5.3R2、VDI5.5.6、VDI5.5.6R1、VDI5.9.0、VDI5.9.1、VDI5.9.1R1、VDI5.9.1R2、VDI5.9.1R3、VDI5.9.6、VDI5.9.6R1、VDI5.9.8 | `android8` |
| debian瘦终端 | client-debian | `git@cs.devops.sangfor.org:VDI/Debian/debians.git` | `./` | VDI5.4.5R3、VDI5.5.0R1、VDI5.5.3R1、VDI5.5.3R2、VDI5.5.6、VDI5.5.6R1、VDI5.9.0、VDI5.9.1、VDI5.9.1R1、VDI5.9.1R2、VDI5.9.1R3、VDI5.9.6、VDI5.9.6R1、VDI5.9.8 | `debian` |
| windows客户端 | client-windows | `git@cs.devops.sangfor.org:VDI/Windows/wins.git` | `x86/` | VDI5.4.5R3、VDI5.5.0R1、VDI5.5.3R1、VDI5.5.3R2、VDI5.5.6、VDI5.5.6R1、VDI5.9.0、VDI5.9.1、VDI5.9.1R1、VDI5.9.1R2、VDI5.9.1R3、VDI5.9.6、VDI5.9.6R1、VDI5.9.8 | `wins` |
| linux客户端 | client-linux | `git@cs.devops.sangfor.org:VDI/PR/vdi-linux-client.git` | `./` | VDI5.4.5R3、VDI5.5.0R1、VDI5.5.3R1、VDI5.5.3R2、VDI5.5.6、VDI5.5.6R1、VDI5.9.0、VDI5.9.1、VDI5.9.1R1、VDI5.9.1R2、VDI5.9.1R3、VDI5.9.6、VDI5.9.6R1、VDI5.9.8 | `linuxClient` |
| mac客户端 | client-mac | `git@cs.devops.sangfor.org:VDI/Mac/macs.git` | `./` | VDI5.4.5R3、VDI5.5.0R1、VDI5.5.3R1、VDI5.5.3R2、VDI5.5.6、VDI5.5.6R1、VDI5.9.0、VDI5.9.1、VDI5.9.1R1、VDI5.9.1R2、VDI5.9.1R3、VDI5.9.6、VDI5.9.6R1、VDI5.9.8 | `macs` |
| iPhone客户端 | client-iphone | `git@cs.devops.sangfor.org:VDI/phone/phone.git` | `VDIClient/IOS/EasyConn` | VDI5.4.5R3、VDI5.5.0R1、VDI5.5.3R1、VDI5.5.3R2、VDI5.5.6、VDI5.5.6R1、VDI5.9.0、VDI5.9.1、VDI5.9.1R1、VDI5.9.1R2、VDI5.9.1R3、VDI5.9.6、VDI5.9.6R1、VDI5.9.8 | `iphone` |
| aPhone客户端 | client-aphone | `git@cs.devops.sangfor.org:VDI/phone/phone.git` | `VDIClient/Android/app` | VDI5.5.6、VDI5.5.6R1、VDI5.9.0、VDI5.9.1、VDI5.9.1R1、VDI5.9.1R2、VDI5.9.1R3、VDI5.9.6、VDI5.9.6R1、VDI5.9.8 | `aphone` |
| sdxc客户端 | client-sdxc | `git@cs.devops.sangfor.org:VDI/Common/sdxc.git` | `./` | VDI5.9.6、VDI5.9.6R1、VDI5.9.8 | `sdxClient` |
| TCI胖终端 | client-tci | `git@cs.devops.sangfor.org:VDI/TCI/UCC.git` | `./` | VDI5.5.6、VDI5.5.6R1、VDI5.9.0、VDI5.9.1、VDI5.9.1R1、VDI5.9.1R2、VDI5.9.1R3、VDI5.9.6、VDI5.9.6R1、VDI5.9.8 | `tci` |
| PC一体化客户端 | client-pc-integrated | `git@cs.devops.sangfor.org:VDI/Windows/wins.git` | `./` | 同 windows客户端（共用 `wins` 工程，无独立 cbm 工程）；**版本钉扎 VDI5.9.6**——VDI5.9.8 的 windows客户端 已切 sdxc(QT)，一体化仍沿用 VDI5.9.6 代码与方案 | `wins`（>5.9.6R1 回钉 `VDI596-wins`） |

### 资源（虚拟机 / 远程应用）

| 端名称 | 标志(platform_key) | 代码仓库 | 源码相对路径 | 支持版本 | cbm 工程名后缀 |
|---|---|---|---|---|---|
| linux虚拟机 | agent-linux | `git@cs.devops.sangfor.org:VDI/Agent/linuxAgent.git` | `./` | VDI5.5.3R1、VDI5.5.3R2、VDI5.5.6、VDI5.5.6R1、VDI5.9.0、VDI5.9.1、VDI5.9.1R1、VDI5.9.1R2、VDI5.9.1R3、VDI5.9.6、VDI5.9.6R1、VDI5.9.8 | `linuxAgent` |
| windows虚拟机 | agent-windows | `git@cs.devops.sangfor.org:VDI/Windows/wins.git` | `x86/vRemoteApp/vDesktopServ` | VDI5.4.5R3、VDI5.5.0R1、VDI5.5.3R1、VDI5.5.3R2、VDI5.5.6、VDI5.5.6R1、VDI5.9.0、VDI5.9.1、VDI5.9.1R1、VDI5.9.1R2、VDI5.9.1R3、VDI5.9.6、VDI5.9.6R1、VDI5.9.8 | `wins` |
| sbc1远程应用 | agent-rapp | `git@cs.devops.sangfor.org:VDI/Windows/wins.git` | `x86/vRemoteApp/vRemoteAppServer` | VDI5.4.5R3、VDI5.5.0R1、VDI5.5.3R1、VDI5.5.3R2、VDI5.5.6、VDI5.5.6R1、VDI5.9.0、VDI5.9.1、VDI5.9.1R1、VDI5.9.1R2、VDI5.9.1R3、VDI5.9.6、VDI5.9.6R1、VDI5.9.8 | `wins` |
| sbc2远程应用 | agent-sdx | `git@cs.devops.sangfor.org:VDI/xdesk.git` | `./` | VDI5.9.6、VDI5.9.6R1、VDI5.9.8 | `sdx` |
| pc工作站 | agent-pc | `git@cs.devops.sangfor.org:VDI/xdesk.git` | `./` | VDI5.9.6、VDI5.9.6R1、VDI5.9.8 | `sdx` |
| Windows10远程应用 | agent-windows10-sbc | `git@cs.devops.sangfor.org:VDI/Windows/wins.git` | `./` | 同 windows虚拟机（共用 `wins` 工程） | `wins` |
| HCI虚拟机 | agent-hcivm | `git@mq.code.sangfor.org:VT/aCloud/compute/p2v.git` | `./` | VDI5.9.0、VDI5.9.1、VDI5.9.1R1、VDI5.9.1R2、VDI5.9.1R3、VDI5.9.6、VDI5.9.6R1、VDI5.9.8 | `vmtool` |

### 服务端

| 端名称 | 标志(platform_key) | 代码仓库 | 源码相对路径 | 支持版本 | cbm 工程名后缀 |
|---|---|---|---|---|---|
| vdc | server-vdc | `git@cs.devops.sangfor.org:VDI/Linux/linuxs.git` | `linux-server/` | VDI5.4.5R3、VDI5.5.0R1、VDI5.5.3R1、VDI5.5.3R2、VDI5.5.6、VDI5.5.6R1、VDI5.9.0、VDI5.9.1、VDI5.9.1R1、VDI5.9.1R2、VDI5.9.1R3、VDI5.9.6、VDI5.9.6R1、VDI5.9.8 | `vdc` |
| qemu（<VDI5.9.0 为 vmp 架构） | server-qemu | 源码仓库见备注（源表未登记 vmp 仓库 URL） | `./` | VDI5.4.5R3、VDI5.5.0R1、VDI5.5.3R1、VDI5.5.3R2、VDI5.5.6、VDI5.5.6R1 | `qemu` |
| qemu（>=VDI5.9.0 为 HCI 架构） | server-qemu | `git@mq.code.sangfor.org:VT/aCloud/compute/spice-server.git` | `spice-0.15.0/` | VDI5.9.0、VDI5.9.1、VDI5.9.1R1、VDI5.9.1R2、VDI5.9.1R3、VDI5.9.6、VDI5.9.6R1、VDI5.9.8 | `qemu` |
| aspace | server-aspace | `git@cs.devops.sangfor.org:VDI/UDM/udm-linux-server.git` | `./` | VDI5.5.3R1、VDI5.5.3R2、VDI5.5.6、VDI5.5.6R1、VDI5.9.0、VDI5.9.1、VDI5.9.1R1、VDI5.9.1R2、VDI5.9.1R3、VDI5.9.6、VDI5.9.6R1、VDI5.9.8 | `aSpace` |
| IOM | server-iom | `git@cs.devops.sangfor.org:VDI/IOM/iom-platform.git` | `./` | VDI5.5.6、VDI5.5.6R1、VDI5.9.0、VDI5.9.1、VDI5.9.1R1、VDI5.9.1R2、VDI5.9.1R3、VDI5.9.6、VDI5.9.6R1、VDI5.9.8 | `IOM` |

### 协议 / 公共模块

> 公共模块的 `platform_key` 在源表中为空（非独立平台，随宿主端进程加载），故本表标注"—（公共模块）"。
> 源表给出的是**最低（引入）版本**，模块从该版本起在后续版本中持续支持；末列 cbm 工程名后缀按已建图工程填写，无独立工程者标注"—"。

**终端公共模块**

| 模块名称 | 标志 | 代码仓库（源表为占位） | 源码相对路径 | 最低版本 | cbm 工程名后缀 |
|---|---|---|---|---|---|
| SDT | —（公共模块） | `<SDT代码>/.` | `.` | VDI5.4.11（引入；cbm 工程覆盖 VDI5.5.3R1 起至 VDI5.9.8） | `SDT` |
| sdx-net | —（公共模块） | `<sdx-net代码>/.` | `.` | VDI5.9.6（引入版本；cbm 工程覆盖同版本集） | `sdxNet` |
| sdx-client | —（公共模块） | `<sdx-client代码>/.` | `.` | VDI5.9.6 | `sdxClient` |
| sdx | —（公共模块） | `<sdx代码>/.` | `.` | VDI5.9.6 | `sdx` |
| sdxc | —（公共模块） | `<sdxc代码>/.` | `.` | VDI5.9.8 | `sdxClient` |
| usbmagic | —（公共模块） | `<usbmagic代码>/.` | `.` | VDI5.9.8 | —（无独立工程） |

**qemu 公共模块**

| 模块名称 | 标志 | 代码仓库（源表为占位） | 源码相对路径 | 最低版本 | cbm 工程名后缀 |
|---|---|---|---|---|---|
| libuvcsrv | —（公共模块） | `<qemu代码路径>/libuvcsrv` | `libuvcsrv` | VDI5.9.0 | `qemu`（并入该工程） |

**虚拟机内公共模块**

| 模块名称 | 标志 | 代码仓库（源表为占位） | 源码相对路径 | 最低版本 | cbm 工程名后缀 |
|---|---|---|---|---|---|
| vmtool | —（公共模块） | `<vmtool代码>` | `.` | VDI5.9.0 | `vmtool` |
| host-render | —（公共模块） | `<rcserver代码路径>/x86/vRemoteApp/vDesktopServ/VDGAX/G2H/Titan3D/host-renderer` | `x86/vRemoteApp/.../host-renderer` | VDI5.9.0 | `wins`（并入该工程） |

**其他独立工程**

| 名称 | 标志 | 代码仓库 | 源码相对路径 | 支持版本 | cbm 工程名后缀 |
|---|---|---|---|---|---|
| xdesk | —（公共模块） | `git@cs.devops.sangfor.org:VDI/xdesk.git` | `./` | VDI5.9.0、VDI5.9.1、VDI5.9.1R1、VDI5.9.1R2、VDI5.9.1R3、VDI5.9.6、VDI5.9.6R1、VDI5.9.8 | `xdesk` |

## 代码仓库分支映射

版本和代码分支映射表
| 版本 | 分支路径 | 版本默认路径 |
|--------|----------| ----------|
| VDI5.4.10 | TAG/VDI5.4.10 | /home/sangfor/sources/projects/VDI553R2 |
| VDI5.4.10R1 | TAG/VDI5.4.10R1 | /home/sangfor/sources/projects/VDI553R2 |
| VDI5.4.10R2 | TAG/VDI5.4.10R2 | /home/sangfor/sources/projects/VDI553R2 |
| VDI5.4.10R3 | TAG/VDI5.4.10R3 | /home/sangfor/sources/projects/VDI553R2 |
| VDI5.4.11 | TAG/VDI5.4.11 | /home/sangfor/sources/projects/VDI553R2 |
| VDI5.4.14 | TAG/VDI5.4.14 | /home/sangfor/sources/projects/VDI553R2 |
| VDI5.4.15 | TAG/VDI5.4.15 | /home/sangfor/sources/projects/VDI553R2 |
| VDI5.4.3 | TAG/VDI5.4.3 | /home/sangfor/sources/projects/VDI545R3 |
| VDI5.4.5 | TAG/VDI5.4.5 | /home/sangfor/sources/projects/VDI545R3 |
| VDI5.4.5R1 | TAG/VDI5.4.5R1 | /home/sangfor/sources/projects/VDI545R3 |
| VDI5.4.5R2 | TAG/VDI5.4.5R2 | /home/sangfor/sources/projects/VDI545R3 |
| VDI5.4.5R3 | TAG/VDI5.4.5R3 | /home/sangfor/sources/projects/VDI545R3 |
| VDI5.5.0 | TAG/VDI5.5.0 | /home/sangfor/sources/projects/VDI550R1 |
| VDI5.5.0R1 | TAG/VDI5.5.0R1 | /home/sangfor/sources/projects/VDI550R1 |
| VDI5.5.1 | TAG/VDI5.5.1 | /home/sangfor/sources/projects/VDI553R1 |
| VDI5.5.2 | TAG/VDI5.5.2 | /home/sangfor/sources/projects/VDI553R1 |
| VDI5.5.3 | TAG/VDI5.5.3 | /home/sangfor/sources/projects/VDI553R1 |
| VDI5.5.3R1 | TAG/VDI5.5.3R1 | /home/sangfor/sources/projects/VDI553R1 |
| VDI5.5.3R2 | TAG/VDI5.5.3R2 | /home/sangfor/sources/projects/VDI553R2 |
| VDI5.5.5Finaly | TAG/VDI5.5.5Finaly | /home/sangfor/sources/projects/VDI556 |
| VDI5.5.6 | TAG/VDI5.5.6 | /home/sangfor/sources/projects/VDI556 |
| VDI5.5.6R1 | TAG/VDI5.5.6R1 | /home/sangfor/sources/projects/VDI556R1 |
| VDI5.6.0 | TAG/VDI5.6.0 | /home/sangfor/sources/projects/VDI590 |
| VDI5.9.0 | TAG/VDI5.9.0 | /home/sangfor/sources/projects/VDI590 |
| VDI5.9.1 | TAG/VDI5.9.1 | /home/sangfor/sources/projects/VDI591 |
| VDI5.9.1R1 | TAG/VDI5.9.1R1 | /home/sangfor/sources/projects/VDI591R1 |
| VDI5.9.1R2 | vTAG-VDI5.9.1R2 | /home/sangfor/sources/projects/VDI591R2 |
| VDI5.9.1R3 | vTAG-VDI5.9.1R3 | /home/sangfor/sources/projects/VDI591R3 |
| VDI5.9.6 | vTAG-VDI5.9.6 | /home/sangfor/sources/projects/VDI596 |
| VDI5.9.6R1 | vTAG-VDI5.9.6R1 | /home/sangfor/sources/projects/VDI596R1 |
| VDI5.9.8 | dev-598-refactor | /home/sangfor/sources/projects/VDI598 |

### 版本识别与代码检出

- **版本识别**：`svpnlog_<IP>/app/appversion` 第一行即版本号（如 `VDI5.9.1 R3`），**去空格**标准化为 `VDI5.9.1R3` 后匹配上表；注意区分是 VDC 还是 aSpace 等其他产品。
- **分支命名规范**：开发分支 `develop-VDI{x.x.x}`；发布 TAG `TAG/VDI{x.x.x}` 或 `vTAG-VDI{x.x.x}`；客户基线 `SP_VDC_{版本}_JGZL_BASELINE`；定制基线 `LMT/VDI{x.x.x}/{客户标识}_BASELINE`。
- **检出步骤**：① 读 appversion 得标准化版本号 → ② 查上表取分支路径（无对应 workspace 时用主库 `/root/linuxs`）→ ③ `git tag | grep VDI{x.x.x}` 找 TAG 后 `git checkout <TAG>`，或切基线分支 → ④ 按日志中的模块目录名定位源码 → ⑤ 分析完毕 `git checkout -` 切回。
- **注意**：`/root/linuxs` 为主仓库，`/root/linuxs-{版本}` 为各版本独立 workspace（通过 `go.work` 管理，如 `/root/linuxs-591R3`）；旧版本（如 VDI5.4.x）可能无独立 workspace，需从主仓库找 `TAG/` 或 `LMT/TAG/` 前缀的 TAG/远程分支。
- **本地检出目录名 ≠ 本表「相对路径」**：`<版本默认路径>/<本地检出目录名>`（如 `windows客户端`→`wins`、`sbc2远程应用`/`pc工作站`→`xdesk`、`vdc`→`linuxs`、`qemu(HCI)`→`hci/spice-server`、`qemu(VMP)`→`vmp/spice`、`aspace`→`UDM/udm-linux-server`、`IOM`→`iom-platform`）描述的是**本地 workspace 布局**，多数可由仓库 URL 末段推出但存在例外（`hci/p2v`、`hci/spice-server`、`vmp/spice`），**不可**由本表「源码相对路径」（仓库内相对路径，如 `x86/`）互推。该映射的权威维护在 `agents/icare-agent.md` §1.1 的四张「类型→默认代码目录」表，其逐仓库一览见下节「代码仓库与源码路径映射」。

## 代码仓库与源码路径映射

> 本表回答「**这个仓库在该版本的本地路径是什么、对应哪个 cbm 工程**」。
> 上一节「代码仓库分支映射」给的是**版本 → 本地检出根**（`/home/sangfor/sources/projects/VDI<版本简称>`），
> 本节给的是**仓库 → 该根下的默认检出目录**；两者拼接即得完整路径：
>
> ```
> <版本默认路径> / <默认检出目录>          ← 本表
>      ↑「代码仓库分支映射」        ↑ 本表
> ```
>
> 该口径与 `agents/icare-agent.md` §1.1 的 `<版本代码路径>/<默认代码目录>` 一致。
> **cbm 工程名** = `VDI<规整版本>-<cbm 工程后缀>`（如 `VDI596-debian`），后缀**大小写敏感**。
> cbm 工程后缀列标「无」者表示该仓库**没有独立 cbm 工程**，其代码需在宿主仓库或本地检出路径内 grep。

| 仓库名称 | 仓库地址 | 默认检出目录 | 关联平台 | 支持版本 | cbm 工程后缀 | 备注 |
|---|---|---|---|---|---|---|
| android | `git@cs.devops.sangfor.org:VDI/android/android.git` | `android` | android4瘦终端 | * | `android4` | |
| Android8.1 | `git@cs.devops.sangfor.org:VDI/android/Android8.1.git` | `Android8.1` | android8瘦终端 | > VDI5.4.5 | `android8` | |
| debians | `git@cs.devops.sangfor.org:VDI/Debian/debians.git` | `debians` | debian瘦终端 | * | `debian` | |
| wins | `git@cs.devops.sangfor.org:VDI/Windows/wins.git` | `wins` | windows客户端、sbc1远程应用、windows虚拟机、Windows10远程应用、PC一体化客户端 | * | `wins` | 多端共用同一仓库与同一 cbm 工程 |
| macs | `git@cs.devops.sangfor.org:VDI/Mac/macs.git` | `macs` | mac客户端 | * | `macs` | |
| phone | `git@cs.devops.sangfor.org:VDI/phone/phone.git` | `phone/VDIClient/IOS/EasyConn`（iPhone）<br>`phone/VDIClient/Android/app`（aPhone） | iphone客户端、aphone客户端 | *（iPhone）<br>> VDI5.5.5（aPhone） | `iphone`<br>`aphone` | 同仓库两平台，检出目录不同、cbm 工程不同 |
| vdi-linux-client | `git@cs.devops.sangfor.org:VDI/PR/vdi-linux-client.git` | `vdi-linux-client` | linux客户端 | >= VDI5.9.6 | `linuxClient` | |
| linuxAgent | `git@cs.devops.sangfor.org:VDI/Agent/linuxAgent.git` | `linuxAgent` | linux虚拟机 | * | `linuxAgent` | |
| linuxs | `git@cs.devops.sangfor.org:VDI/Linux/linuxs.git` | `linuxs` | vdc | * | `vdc` | 主仓库 `/root/linuxs`，各版本 workspace `/root/linuxs-{版本}` |
| xdesk | `git@cs.devops.sangfor.org:VDI/xdesk.git` | `xdesk` | sbc2远程应用、pc工作站 | >= VDI5.9.6 | `sdx` | 仓库名 xdesk，但 cbm 工程后缀为 `sdx`（非 `xdesk`）；另有独立 `xdesk` 工程见上节协议/公共模块表 |
| UCC | `git@cs.devops.sangfor.org:VDI/TCI/UCC.git` | `TCI/UCC` | TCI胖终端 | >= VDI5.5.3 | `tci` | |
| UCC-webui | `git@cs.devops.sangfor.org:VDI/TCI/UCC-webui.git` | `TCI/UCC-webui` | TCI胖终端 | >= VDI5.5.3 | `tci` | 与 UCC 同属 tci 工程 |
| p2v | `git@mq.code.sangfor.org:VT/aCloud/compute/p2v.git` | `hci/p2v` | HCI虚拟机、windows虚拟机、linux虚拟机 | > VDI5.9.0 | `vmtool` | 虚拟机内 vmtool 公共模块来源仓库 |
| spice-server | `git@mq.code.sangfor.org:VT/aCloud/compute/spice-server.git` | `hci/spice-server` | qemu | >= VDI5.9.0 | `qemu` | HCI 架构 qemu 源码 |
| spice（VMP 架构） | `git@cs.devops.sangfor.org:VDI/VMP/core-component/spice.git` | `vmp/spice` | qemu | < VDI5.9.0 | `qemu` | VDI5.9.0 前为 VMP 架构 qemu 源码；与 spice-server 是**两个不同仓库**，同名 cbm 工程 |
| libuvcsrv（HCI） | `git@mq.code.sangfor.org:VT/aCloud/no-group/lib.git` | `hci/lib/libuvcsrv` | qemu | >= VDI5.9.0 | 无 | 高拍仪优化服务端；无独立工程，并入 `qemu` |
| libuvcsrv（VMP） | `git@cs.devops.sangfor.org:VDI/VMP/lib.git` | `vmp/lib/libuvcsrv` | qemu | < VDI5.9.0 | 无 | 同上，VMP 架构路径 |
| udm-linux-server | `git@cs.devops.sangfor.org:VDI/UDM/udm-linux-server.git` | `UDM/udm-linux-server` | aspace | >= VDI5.9.1 | `aSpace` | 与 udm-project、UDM_webui 同属 aSpace 工程 |
| udm-project | `git@cs.devops.sangfor.org:VDI/UDM/udm-project.git` | `UDM/udm-project` | aspace | >= VDI5.9.1 | `aSpace` | |
| UDM_webui | `git@cs.devops.sangfor.org:VDI/UDM/UDM_webui.git` | `UDM/UDM_webui` | aspace | >= VDI5.9.1 | `aSpace` | |
| iom-pagent | `git@cs.devops.sangfor.org:VDI/IOM/iom-pagent.git` | `IOM/iom-pagent` | IOM | >= VDI5.5.0 | `IOM` | 与 iom-platform 同属 IOM 工程 |
| iom-platform | `git@cs.devops.sangfor.org:VDI/IOM/iom-platform.git` | `IOM/iom-platform` | IOM | >= VDI5.5.0 | `IOM` | |
| sdxc | `git@cs.devops.sangfor.org:VDI/Common/sdxc.git` | `sdxc` | windows客户端、linux客户端、mac客户端 | >= VDI5.9.8 | 无 | **PC 登录认证客户端模块**（windows/linux/mac 客户端的登录认证部分）。与 `sdx-client`/`sdx-net` 是**不同模块**：门限为 VDI5.9.8。本仓库本身无独立 cbm 工程，其代码并入宿主端工程与 `sdxClient` |
| sdx-libs | `git@cs.devops.sangfor.org:VDI/Common/sdx-libs.git` | `sdx-libs` | sdxc | >= VDI5.9.8 | 无 | |
| sdx-client | `git@cs.devops.sangfor.org:VDI/Common/sdx-client.git` | `sdx-client` | windows客户端、linux客户端、mac客户端、sbc2远程应用、pc工作站 | >= VDI5.9.6 | `sdxClient` | **sdx 协议客户端**（图像解码、渲染、水印）。实测 cbm 工程仅存在于 VDI596/596R1/598 |
| sdx-net | `git@cs.devops.sangfor.org:VDI/Common/sdx-net.git` | `sdx-net` | windows客户端、linux客户端、mac客户端、sbc2远程应用、pc工作站 | >= VDI5.9.6 | `sdxNet` | 实测 cbm 工程自 VDI591R1 起存在 |
| sdx | `git@cs.devops.sangfor.org:VDI/Common/sdx.git` | `sdx` | windows客户端、linux客户端、mac客户端、sbc2远程应用、pc工作站 | >= VDI5.9.6 | `sdx` | 与 xdesk 仓库的 `sdx` 工程同名，注意区分 |
| SDT | `git@cs.devops.sangfor.org:VDI/Common/SDT.git` | `SDT` | qemu + 所有终端 | >= VDI5.4.11 | `SDT` | 可靠 udp 通信；实测 cbm 工程最低 VDI590 |
| usbmagic | `git@cs.devops.sangfor.org:VDI/USB/usbmagic.git` | `usbmagic` | windows客户端、linux客户端、mac客户端、sbc2远程应用、pc工作站、debian瘦终端 | >= VDI5.9.8 | 无 | PC 终端 usb 映射模块；无独立工程，代码需在宿主仓库或本地检出路径内 grep |

> - `*`：表示所有版本。
> - **cbm 工程名称** = 源码版本简称 + `-` + cbm 工程后缀，例：VDI5.9.6 版本 `spice-server` 仓库代码 → `VDI596-qemu`。
> - **同一代码仓库可能关联多个平台（端），一个平台也可能引用多个仓库代码。**
> - 上表 `支持版本` 为该仓库/模块的**引入门限**；某端在具体版本实际可否查询到 cbm 工程，还受该端自身的「支持版本」约束（见上节端全景表）。
> - **qemu 架构分叉点取 `>= VDI5.9.0`**：`VDI5.6.0` 未对外发布、等同于 `VDI5.9.0`，故不按 VDI5.6.0 分叉（与上节端全景表、`vdi-code-trace` SKILL 的 `qemu_source_root` 口径一致）。
> - **cbm 工程 root 前缀与本地检出路径不同**：cbm 侧 `root_path` 形如 `/data/sources/<目录>`，本表记录的是排障机上的 `/home/sangfor/sources/projects/<版本简称>/<默认检出目录>`；两者是不同机器的不同前缀，**不可混用**。
> - 本表为**人工维护**，与 `references/module-repo-map.json` 共享 git URL 与 cbm 工程后缀，但两者**不互相派生**：本表面向「仓库 → 本地路径」，`module-repo-map.json` 面向「端 → 有序 cbm 工程列表（含占位符展开）」，供 code-trace 扇出使用。
> - 与 `git clone` 的关系：本节的**本地 workspace 检出**（`<版本默认路径>/<默认检出目录>`）与 `code-trace-analyzer` / `platform-code-analyzer` 的 `git clone -b <分支> <仓库地址>` 应指向**同一版本代码**，二者可互换；分支名取上节「代码仓库分支映射」。

## 平台差异

### 终端类型的关键模块名称
同一功能模块在不同终端上其模块的名字是不一样的，功能的业务数据流是大同小异的，通过下表可以查看各个平台的模块名称

各个终端类型的关键模块列表：
| 终端类型 | 终端agent | vdi客户端 |  sbc1远程应用会话 |  虚拟机会话  | sbc2远程应用会话 |
|--------|----------|--------|----------|--------|--------|
| android4瘦终端 | TCAgent | EasyConnect  | ngs | tgs | 无 |
| android8瘦终端 | TCAgent | EasyConnect  | ngs | tgs | 无 |
| debian瘦终端 | adesk-agent | adesk-ec  | 无 | adesk-spicec | 无 |
| windows客户端 | ECAgent | SangforCSClient  | SRAPSession | SfSpiceSession | SBCSession |
| mac客户端 | CSAgent |  SangforVDIClient | RSessionClient | RVLSession | RVLSession |
| linux客户端 | vdi_webui_agent | vdi_client | rapp_session | vdi_session | vdi_session |
| iPhone | EasyConn |  EasyConn | rdp | rdp | 无 |
| aPhone | VDIClient | VDIClient  | ngs | tgs | 无 |

### 资源类型的关键模块名称
同一功能模块在不同资源上其模块的名字是不一样的，功能的业务数据流是大同小异的，通过下表可以查看各个平台的模块名称
各个资源类型的关键模块列表：
| 资源类型 | 系统服务agent | 用户会话agent | 显示驱动 |
|--------|----------|--------|--------|
| sbc1远程应用 | SfRemoteAppAgent | srapworker |
| sbc2远程应用 | xagent | SfRemoteAppAgent | xCapture |
| 纳管pc |  xagent | SfRemoteAppAgent | xCapture |
| windows虚拟机 | RVLAgent | VDAgent | qxl（windows 7）、TitanGPU （windows 10/11） |
| linux虚拟机 | spice-vdagentd | spice-vdagent | xf86-video-qxl （ubuntu）、xf86-video-xspice（kylin、UOS） |

