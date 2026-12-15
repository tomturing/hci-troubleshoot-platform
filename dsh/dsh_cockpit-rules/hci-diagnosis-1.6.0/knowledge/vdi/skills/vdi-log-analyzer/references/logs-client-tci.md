# TCI胖终端 日志知识库

> **平台源文档**：`references/client-platform-tci.md`（占位骨架）。TCI 端源码见 `wins/TCI/`
>
> **client-tci 关键事实**：
> - 终端类型：TCI 胖终端（UCC 统一云终端方案，胖终端本地跑 Windows/Linux 虚拟机 + 本地系统盘）
> - platform_key：`client-tci`；代码路径：`<终端代码路径>/UCC/`
> - 两大日志域：**TCI 胖终端本机**（`log/` 目录，ramdisk/预启动 + 终端服务）与 **UCC 服务器端**（tcserver/tc-sync/p2p/webconsole，syslog + `/var/log/`）
> - 核心模块：tcserver（UCC 服务器组件包，systemd 单元 tcs-*）、tcentry2（Qt 预启动 UI + Flask bserver）、webconsole（PHP Web 管理台）、tsautocal/gendtag/tcperm（工具）、tc-sync-client/server（镜像同步）、msock（TC 部署套件）、litep2p 系列（P2P 镜像分发）、luaserver（openresty Lua 业务）、tc-net（VDC IP 广播发现）
> - 镜像分发链路：webconsole/VDC → P2P seed → trackerserver/p2pnode/mudfnode → 终端 get_img.sh 下载 → verify_img.sh 校验 → merge MDF/UDF
> - 关键端口：UDP 9999（tc-net 发现）、9218（tc-client-control）、9228（tc-sync-server 磁盘镜像）、9230（luaserver P2P 下载许可）、8023/9527（上传）
> - 日志前缀：webconsole `TC_L`/`TC_W`/`TC_E`（libs/inc.linux.php log_info/warn/error）；tc-net openlog "tc-net"；msock tcd_syslog
> - 终端本机日志集中在采集包 `log/` 目录（见 §1），服务端日志为 syslog/messages

## 1. 日志目录结构

> 本节由「1.1 布局树（顶层分区）+ 1.2 目录规则表（行自包含，含完整相对路径）」组成。数据来源：client-platform-tci.md §日志路径 + §模块列表「日志文件」列。

### 1.1 布局

采集包按终端本机日志（`log/`）+ 历史压缩包（顶层 `.tar.gz`）两层。`log/` 为**提取日志时**的当前日志，顶层 `.tar.gz` 为历史时间点备份（需解压）：

```
.                                    # TCI 胖终端日志采集包根
├── 2026-03-22_19.49.54.tar.gz       # 2026-03-22 19:49:54 备份的日志，需要解压
├── 2026-03-22_19.57.56.tar.gz       # 2026-03-22 19:57:56 备份的日志，需要解压
└── log/                             # 当前（提取日志时）日志
    ├── bserver.log                  # 后端服务（module/tcentry2/bserver/）：UCC 客户端本地 Web 管理后端 + 客户端控制代理 + 后台事件线程；对外提供浏览器操作界面，对内承接开机脚本 notify 通知、驱动镜像下载/上传/更新与设备注册认证
    ├── tci.log                      # 主控日志：整机启动流程关键节点（网络配置、bserver 拉起、tc 分区挂载与 disk 状态上报、web 服务、SN 写入、tcctl_daemon、ping 服务器、查询 ucc/vdc 服务状态等）
    ├── tci-mount.log                # tc 系统分区的挂载与 NTFS 卷信息（ntfsinfo 输出、mount）
    ├── tci-delete-image.log         # 由 tc-auth.sh.net 调用认证程序（$AUTH_APP 带 -l 等参数做镜像删除/授权）时 >> 追加，记录镜像删除相关协议交互
    ├── tci-update-global-partinfo.log # 全局分区信息表（partinfo）的更新过程
    ├── tc-status.log                # 由 tc-status.sh（或 tc-status-synnow.sh）周期性写入，内容为硬件信息三元组：disk / memory / cpu（如 disk: 244198 MiB / memory: 7743 MiB / cpu: 12th Gen Intel）
    ├── tc-cfgnet.log                # 由 tc-cfgnet.sh 用 exec >>/var/log/tc-cfgnet.log 追加：网卡枚举与跳过、路由删除、是否走 DHCP（use dhcpc on eth0）等网络配置过程
    ├── tc-ethnserv.log              # 由 tc-ethnserv.sh 重定向产生：轮询网卡链路状态的守护脚本，每 5 秒记录一次载波状态（如 eth0's carrier=1/0）
    ├── tc-wifiserv.log              # 由 tc-wifiserv.sh 重定向产生：无线网卡初始化（拉起 wpa_supplicant、监听 carrier）；不涉及 WiFi 时为空
    ├── diskenv.log                  # 磁盘/分区环境探测：MBR 校验（AA55）、UCC 可引导 MBR 识别、分区表解析（start/count/type）、系统盘/保留分区/用户分区判定（sys_part/rsvd_part/user_part）
    ├── ntfsfix.log                  # 由 syspart-fix-mount.sh 写入（log_file=/tmp/ntfsfix.log）：开头为系统分区挂载状态位图（bit0/1 首次挂载成功与可写、bit4/5 二次挂载成功与可写、bit6 是否触发 ntfsfix 修复）
    ├── detect-legacyfs.log          # 由 start_tcentry2.sh 执行 detect-legacyfs.sh 时重定向产生：检测 legacy kloader（kloader.uefi）内置哪些文件系统驱动，输出形如 ntfs:ext4:ext3 的串，供后续选择挂载方式
    ├── sysinfo.txt                  # 系统运行信息快照：依次记录 ifconfig（网卡与收发统计）、ps（进程列表）、cat /proc/meminfo（内存详情）
    ├── udhcpc.log                   # 由 tc-cfgnet.sh 启动 udhcpc 时重定向（udhcpc -i $IFACE -f >>$LOG_FILE）：DHCP 客户端获取租约全过程（discover/select/lease、设置 IP、写 DNS、收到 SIGTERM）
    └── kernel/
        └── dmesg.txt                # 执行 dmesg 命令生成的内核环形缓冲区日志（含 i915/DRM、AHCI/SATA 等驱动信息），排查内核/驱动/硬件层面问题
```

**归类速记**：`tci.log` 是启动主流程总账；`bserver.log`/`tc-status.log` 是后端与周期状态；`diskenv`/`tci-mount`/`ntfsfix`/`detect-legacyfs`/`tci-update-global-partinfo` 围绕磁盘与文件系统；`tc-cfgnet`/`udhcpc`/`tc-ethnserv`/`tc-wifiserv` 围绕网络；`sysinfo.txt` 与 `kernel/dmesg.txt` 是系统与内核快照。

UCC 服务器端日志不在本采集包内，位于服务器 `/var/log/` 与 syslog（见 §1.2）。

### 1.2 目录规则表

| 目录（完整相对路径） | 日志文件 | 用途 | 读取方式 | 注意 |
| --- | --- | --- | --- | --- |
| `./log/` | tci.log | 主控日志：整机启动流程关键节点（网络配置、bserver 拉起、tc 分区挂载与 disk 状态上报、web 服务、SN 写入、tcctl_daemon、ping 服务器、查询 ucc/vdc 服务状态） | 文本 | 终端启动/镜像加载主链路总账 |
| `./log/` | bserver.log | 后端服务（module/tcentry2/bserver/）：本地 Web 管理后端 + 控制代理 + 后台事件线程（浏览器界面、notify 通知、镜像下载/上传/更新与设备注册认证） | 文本 | 前缀 `[bserver-log]` |
| `./log/` | tci-mount.log | tc 系统分区挂载与 NTFS 卷信息（ntfsinfo 输出、mount） | 文本 | 挂载失败排查 |
| `./log/` | tci-delete-image.log | 镜像删除协议交互（tc-auth.sh.net 调 $AUTH_APP 时追加） | 文本 | — |
| `./log/` | tci-update-global-partinfo.log | 全局分区信息表（partinfo）更新过程 | 文本 | — |
| `./log/` | tc-status.log | 硬件信息三元组 disk/memory/cpu（tc-status.sh 周期写入） | 文本 | 终端状态 |
| `./log/` | tc-cfgnet.log | 网络配置过程：网卡枚举/跳过、路由删除、是否走 DHCP（tc-cfgnet.sh 追加） | 文本 | `net status: line down` 等 |
| `./log/` | tc-ethnserv.log | 网卡链路状态轮询守护（tc-ethnserv.sh，每 5 秒记录 carrier） | 文本 | — |
| `./log/` | tc-wifiserv.log | 无线网卡初始化（tc-wifiserv.sh，拉起 wpa_supplicant、监听 carrier） | 文本 | `NETWORK-NOT-FOUND` 等；不涉及 WiFi 时为空 |
| `./log/` | diskenv.log | 磁盘/分区环境探测：MBR 校验（AA55）、可引导 MBR 识别、分区表解析、sys/rsvd/user 分区判定 | 文本 | — |
| `./log/` | ntfsfix.log | 系统分区挂载状态位图与 ntfsfix 触发（syspart-fix-mount.sh 写 /tmp/ntfsfix.log） | 文本 | — |
| `./log/` | detect-legacyfs.log | legacy kloader 内置文件系统驱动探测（输出 ntfs:ext4:ext3 串） | 文本 | 供选择挂载方式 |
| `./log/` | sysinfo.txt | 系统快照：ifconfig + ps + /proc/meminfo | 文本 | — |
| `./log/` | udhcpc.log | DHCP 客户端租约全过程（discover/select/lease、设 IP、写 DNS） | 文本 | 无 IP 时首查 |
| `./log/kernel/` | dmesg.txt | 内核环形缓冲区日志（i915/DRM、AHCI/SATA 等驱动） | 文本 | 驱动/挂载/硬件内核层问题 |
| `./` | `<时间戳>.tar.gz` | 历史时间点备份日志 | 解压 | 按时间点回溯 |
| 服务器 `/var/log/` | messages、syslog | 服务器端各服务 syslog（tcserver/webconsole/tc-net/msock 等） | 文本 | 前缀 TC_L/TC_W/TC_E、openlog "tc-net" |
| 服务器 `/var/log/` | tc-delivery-core-server-*.log | P2P 分发服务器节点日志 | 文本 | 镜像分发/种子 |
| 服务器 `/var/log/` | tc-delivery-core-tracker-*.log | Tracker 服务日志 | 文本 | 节点发现 |
| 服务器 `/var/log/` | tc-mudf-core-server-*.log | MUdf 差异镜像服务日志 | 文本 | MDF/UDF 传输 |
| 服务器 `/var/log/` | tc-delivery-import.log-*.log | 种子导入（createseed）日志 | 文本 | 内容发布 |
| 服务器 `/var/log/` | menu_error.log | menuconfig 图形化 IP 配置工具日志 | 文本 | — |
| 服务器模块本地 | syncclient.log（tc-sync-client）、tcd.log（msock）、logs/error.log（luaserver） | 同步客户端 / 部署套件 / Lua 服务日志 | 文本 | — |
| Windows 瘦终端 | C:\ifsetup2.log | ucc_setup/tc_app OS 基线部署脚本日志 | 文本 | — |

### 日志格式说明

- **webconsole（PHP）**：syslog 前缀 `TC_L`（info）/ `TC_W`（warn）/ `TC_E`（error），如 `TC_W Auth Error, missing name/password`
- **tc-net（C）**：syslog，openlog("tc-net")，前缀 `[tcnet]`
- **msock**：tcd_syslog 输出
- **Go/其他**：模块自定义文本
- **终端 shell 脚本**：tci_info/tci_err 文本，含用户可见中文错误

## 2. 日志文件清单

| 日志文件 | 所属模块 | 格式 | 说明 |
|---|---|---|---|
| tci.log | TCI 终端主流程 | 文本 | 整机启动流程总账：网络配置、bserver 拉起、tc 分区挂载与 disk 状态上报、web 服务、SN 写入、tcctl_daemon、ping 服务器、查询 ucc/vdc 状态 |
| bserver.log | tcentry2 bserver | 文本 | 本地 Web 管理后端 + 控制代理 + 后台事件线程（浏览器界面、notify 通知、镜像下载/上传/更新、设备注册认证、登录/注册/设置/键盘映射/RSA 认证） |
| tci-mount.log | TCI 镜像管理 | 文本 | tc 系统分区挂载与 NTFS 卷信息（ntfsinfo/mount） |
| tci-delete-image.log | TCI 镜像管理 | 文本 | 镜像删除协议交互（tc-auth.sh.net 调 $AUTH_APP） |
| tci-update-global-partinfo.log | TCI 镜像管理 | 文本 | 全局分区信息表（partinfo）更新 |
| tc-status.log | TCI 终端状态 | 文本 | 硬件信息三元组 disk/memory/cpu，周期写入 |
| tc-cfgnet.log | ramdisk 网络配置 | 文本 | 网卡枚举/跳过、路由删除、是否走 DHCP |
| tc-ethnserv.log | ramdisk 网络配置 | 文本 | 网卡链路状态轮询（每 5 秒记录 carrier） |
| tc-wifiserv.log | ramdisk 网络配置 | 文本 | 无线网卡初始化（wpa_supplicant/carrier）；无 WiFi 场景为空 |
| diskenv.log | ramdisk 磁盘 | 文本 | 磁盘/分区环境探测（MBR 校验、分区表解析、分区判定） |
| ntfsfix.log | ramdisk 磁盘 | 文本 | 系统分区挂载状态位图 + ntfsfix 触发记录 |
| detect-legacyfs.log | ramdisk 磁盘 | 文本 | legacy kloader 内置文件系统驱动探测（ntfs:ext4:ext3） |
| sysinfo.txt | 采集脚本 | 文本 | 系统快照：ifconfig + ps + /proc/meminfo |
| udhcpc.log | DHCP 客户端 | 文本 | DHCP 租约全过程（discover/select/lease、设 IP、写 DNS） |
| kernel/dmesg.txt | Linux 内核 | 文本 | 内核环形缓冲区日志（i915/DRM、AHCI/SATA 等驱动） |
| messages / syslog（服务器） | tcserver/webconsole/tc-net/msock/luaserver 等 | syslog | 服务器端各服务日志 |
| tc-delivery-core-server-*.log | p2pnode（server） | 文本 | P2P 分发服务器节点 |
| tc-delivery-core-tracker-*.log | trackerserver（server） | 文本 | Tracker 节点发现 |
| tc-mudf-core-server-*.log | mudfnode（server） | 文本 | MUdf 差异镜像服务 |
| tc-delivery-import.log-*.log | createseed（server） | 文本 | 种子导入/内容发布 |
| syncclient.log | tc-sync-client | 文本 | 镜像同步客户端 |
| tcd.log | msock（TC 部署套件） | 文本 | tcdclt/tcdreg/tcdactusr/tcdsrv/tcdctl |
| logs/error.log | luaserver（openresty） | 文本 | Lua 业务服务端错误 |
| menu_error.log | tools（menuconfigd） | 文本 | 图形化 IP 配置工具 |
| C:\ifsetup2.log | ucc_setup / tc_app | 文本 | Windows 瘦终端 OS 基线部署 |

## 3. 关键日志列表

### 3.1 按问题类别查找（首查路径速查）

| 问题类别 / 排查入口 | 首查日志文件 | 关键日志前缀/关键字 |
|---|---|---|
| 终端启动失败/卡预启动 | log/tci.log、log/kernel/dmesg.txt | 见 §3.3.1 |
| 预启动界面（tcentry2/bserver）异常 | log/bserver.log | `[bserver-log]`、RSA err_msg |
| 镜像下载失败 | log/tci.log + 服务器 tc-delivery-*/tc-mudf-* | 用户可见中文错误（见 §3.3.4） |
| 镜像挂载失败 | log/tci-mount.log | `mount system partition` / rsvd_err |
| 镜像校验失败 | log/tci.log | `<CHKSUMNOTMATCH>` |
| 终端无 IP | log/udhcpc.log、log/tc-cfgnet.log | `net status: line down` / DHCPDISCOVER |
| WiFi 连不上 | log/tc-wifiserv.log | `NETWORK-NOT-FOUND` / `auth_failures` |
| 镜像上传（webconsole）失败 | 服务器 syslog | `TC_E Cannot create folder for sync image` / `e_tpl_osimages_upload_*` |
| 管理员登录失败 | 服务器 syslog | `TC_W Auth Error` / `e_fail_login` / `e_account_locked` |
| 镜像同步（tc-sync）失败 | syncclient.log | `Fail to sync %s` / `Error: ...` |
| TC 部署（msock）失败 | tcd.log | `cannot deploy` / `bulk# mismatch` / `request buffer failed` |
| VDC IP 发现失败 | 服务器 syslog（tc-net） | `[tcnet]get vdc ip failed` / `bind error` |
| P2P 下载许可失败 | 服务器 logs/error.log（luaserver） | `download allow check failed` |
| 系统/内核层异常 | log/kernel/dmesg.txt | 驱动/文件系统错误 |

### 3.2 关键日志前缀/标签（按字段过滤）

| 前缀/标签 | 说明 | 适用场景 |
|------|------|----------|
| `TC_L` / `TC_W` / `TC_E` | webconsole 日志级别前缀 | Web 管理台操作/认证/镜像管理 |
| `[tcnet]` | tc-net VDC 发现服务 | VDC IP 广播发现 |
| `[bserver-log]` | tcentry2 bserver | 预启动后端 |
| tci_info / tci_err | 终端 shell 脚本 | 网络/镜像脚本 |
| `server: change state to [...]` | msock tcdsrv 状态机 | TC 部署 |

### 3.3 业务链路关键节点日志

> **资源范围**：本节整合 client-tci 的终端启动、预启动 UI、镜像分发/同步、TC 部署、网络配置链路关键节点日志，源文档 `references/client-platform-tci.md`。

#### 3.3.1 终端启动与系统盘挂载（ramdisk start_tcentry2.sh）

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 启动 | 挂载系统分区 | `mount system partition`（rsvd_err=0）、record_launch_time | rsvd_err=14 `mount failed` / `shutdown system...` | rsvd_err: 0=ready,1=fschking,2=full,3=not mounted,11=partition not exist,12=fschk failed,13=need reboot,14=mount failed,15=invalid TC partition |
| 启动 | 磁盘标签生成 | gendtag `sig=..., offset=...` | `read hd sig failed` / `read p2 offset failed` | 写 pagefile.disk |
| 启动 | 触摸屏校准 | tsautocal `screen: (%u, %u)` / `touch: (%u, %u)` | `open(%s) failed: %d` / `ioctl(ABS_X) failed: %d` | — |

#### 3.3.2 预启动 Web UI（tcentry2 + bserver）

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 界面 | 全屏 UI 启动 | `current url: %s` / F1 帮助 | onUrlChanged 跳转异常 | Qt WebView |
| 后端 | 登录/注册 | `[bserver-log] ... "success": True`、tc-auth.sh ret=0 | `[bserver-log] ... ret=%d ; out=%s ; err=%s` / `error_message` | Flask |
| 后端 | 离线检测 | `offline = %s ,return code: ret=0` | RSA 加密 err_msg | — |

#### 3.3.3 终端镜像获取/增量更新（ramdisk get_img.sh.net / image_update.sh）

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 获取 | 请求镜像 ID | `$4: id_c=$CURID, id_s=$osid` | `OS img id not match` / `get OS sync info failed` / `os sync is empty` | — |
| 获取 | 下载镜像 | shell start $0 $@ | `镜像下载失败，请检查网络` | 用户可见 |
| 获取 | 合并 MDF/UDF | `merge success, delete: local updated` / `merge img ret = 0` | `镜像合并失败，请联系管理员` / `create mdf/udf failed` | — |
| 校验 | MD5 校验 | `client's checksum=$c_sum` == `server's checksum=$s_sum` | `<CHKSUMNOTMATCH>` 删除文件 / `镜像校验失败，请联系管理员` | verify_img.sh |
| 空间 | 磁盘空间检查 | — | `磁盘剩余空间不足，下载失败!` | — |
| 增量 | 增量更新 | `mudf version: s=$mudf_sver, c=$mudf_cver` | `sync OS failed` | — |
| 许可 | P2P 下载许可 | exit 0（luaclient.lua 9230 返回 success=true） | `request: download allow check failed!, success = false` | luaserver |

#### 3.3.4 个人数据同步（ramdisk sync_img.sh）

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 同步 | 上传 MDF/UDF 差异 | `sync ($4-$2.mdf/udf -> $DFNAME.mdf/udf)...` / `update mdf/udf version: $mudf_sver -> $mudf_cver` | `check failed: server refused to accept the cache` / `communicate with server timeout` / `upload mdf/udf files failed` | 关机/注销时 |
| 同步 | 版本校验 | — | `mdf/udf version not match: s=, c=` / `get mdf/udf version failed` | — |

#### 3.3.5 终端网络配置（ramdisk tc-cfgnet.sh / tc-cfgwifi.sh）

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 有线 | DHCP/静态配置 | `set $IFACE: $ip/$mask` / `use dhcpc on $IFACE` | `net status: line down` / `$IFACE not exit` / `ifconfig failed` | 写 OSNET_CONF |
| WiFi | 连接 | `CONNECTED` | `NETWORK-NOT-FOUND` / `auth_failures` / `wpa_supplicant not running` | wpa_cli |
| 发现 | VDC IP 广播（tc-net） | `[tcnet]get vdc ip success, ip:%s` / `[tcnet]send ack to client` | `[tcnet]get vdc ip failed` / `bind error` / `create sock error` | UDP 9999 |
| 客户端 | 广播发现（tc-net-cli） | 收到 `IP_FOUND_ACK\|<vdc_ip>` | recvfrom 超时 | — |

#### 3.3.6 镜像同步（tc-sync-client / tc-sync-server）

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 客户端 | 登录 | 无显式 "login ok" | `Error: Incorrect username or password` / `%d times left` / `Error: User was locked` | 最大失败次数锁定 |
| 客户端 | 获取镜像列表 | `Syncing %s ...` | `failed to get oslist` / `send_conf_cmd error` | — |
| 客户端 | 镜像同步 | `Syncing %s ...` / `cmd is RESET_CONF` | `Fail to sync %s` / `Sync_os: hd is null` | — |
| 客户端 | 会话错误 | 收到 ACK 继续 | `Error: Connection has been closed by server` / `Error: Os image version on client differs from the one on server` / `Error: Image was being locked` | — |
| 服务端 | 守护化 | daemonize 成功 | `Error in daemonize: %s` / `signal error (%s)` | — |
| 服务端 | 配置加载 | — | `Failed to get cert dir` / `Failed to set up ca file path` | TLS 证书 |
| 服务端 | 单实例锁 | 获取锁 | `Failed opening lock file` | — |

#### 3.3.7 TC 部署（msock tcdsrv/tcdclt/tcdreg）

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 服务端 | 注册 | `register request %s:%d` / `regack send ...` | `register request ...: mount local hard drive failed, kicked out` / `regack_send: request buffer failed` | — |
| 服务端 | 状态机 | `server: change state to [SRV_STATE_INIT/READY/RUN/STOP]` | 异常切换无显式错误串 | tcd_syslog |
| 服务端 | 镜像发送 | `send_bulk: bulk#: [%d] slots: [%d]` / `start send file [%s] to [%d] clients` | `data_send: request buffer failed` | — |
| 服务端 | 完成 | `file [%s] sending done` / `finish send file [%s] to [%d] clients` | `send_broadcast: request buffer failed` | 含 reboot/shutdown/format/initialize/updatefirmware |
| 客户端 | 接收 | `create <%s> successfully` / `pktack_send: bulk# [%d]` | `do not mount local hard disk, so cannot deploy` / `bulk# mismatch` / `loss slots in bulk #%d` | — |
| 注册检查 | 注册确认 | `proc_tcdmsg_reg: chkreg ack` / `reg ack` | `unknown tcdmsg type @ client: [%d]` | — |

#### 3.3.8 镜像上传与管理（webconsole）

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 登录 | 管理员登录 | `TC_L Auth session ...` / `$_SESSION["uid"]` | `TC_W Auth Error, missing name/password` / `e_fail_login` / `e_account_locked` / `e_invalid_password` / `e_database` | rest/auth.php |
| 上传 | 分片上传 | `TC_L clear_old_upload_tmp_folder` / check_upload_finished | `e_tpl_osimages_upload_file_too_small` / `e_tpl_osimages_upload_file_disk_full` / `e_tpl_osimages_upload_file_write_error` | 9527uploadtmp_* |
| 导入 | 镜像导入/编辑 | `TC_L PUT on client image, $ciid` / `TC_L updated acl_group_*` | `TC_E Cannot create folder for sync image` / `TC_W Bootimage $image_id not found` / `TC_E Cloud FWD error` | bootimage2.php |
| 种子 | P2P 种子管理 | run_bin_as_root('tc-delivery-server', "add ...") | seed 表 status="error"/"missing" | seed_create/seed_delete |
| 健康 | 投递服务检查 | systemd_service_alive 返回 true | 返回 false | — |

#### 3.3.9 UCC 服务器服务看护（ucc-service-monitor / systemd）

| 业务名称 | 关键节点 | 成功日志 | 失败日志 | 备注 |
|---------|---------|---------|---------|------|
| 数据库 | tcs-data.service | `UCC Server Database Service` | `Failed to start UCC Server Database Service` / `Scheduled restart job` | — |
| Web | tcs-web.service | `UCC Server Web Service` / `startapache` | `tcs-web.service: Scheduled restart job` | — |
| 看护 | 服务巡检（cron 每分钟） | `ucc-service-monitor restart ${service}` | `process_alive 参数错误` / `service_alive 参数错误` | 覆盖 mysqld/httpd/tc-* 等 |
| P2P | tc-delivery-server | `Starting tc-delivery-core-server: ` / `status=0` | `waiting for MySQL ready...` 超时 / `status=1` | 等 MySQL ready |
| 种子 | tc-delivery-import | `$seed_file already exist`（幂等） | `create seed failed: $RETVAL` | — |
| MUDF | tc-mudf-core-server | `Starting tc-mudf-core-server: ` / `OK` | `status=1` | — |
| VDC 同步 | vdc-10min-data-sync（cron 10min） | 取到 time + date 校时成功 | `系统错误：UCC配置文件$TC_INI不存在！` / `系统错误：VDC IP为空！` / `系统错误：wget执行失败！` / `系统错误：获取时间为空！` | — |

#### 3.3.10 问题→日志快速定位表

| 问题现象 | 优先查看链路 | 关键日志文件 |
|------|------|------|
| 终端起不来/卡住 | §3.3.1 | log/tci.log、log/kernel/dmesg.txt |
| 预启动界面/登录异常 | §3.3.2 | log/bserver.log |
| 镜像下载/合并失败 | §3.3.3 | log/tci.log + 服务器 tc-delivery-*/tc-mudf-* |
| 镜像校验不通过 | §3.3.3 | log/tci.log（CHKSUMNOTMATCH） |
| 个人数据不上传 | §3.3.4 | log/tci.log（sync_img） |
| 终端无 IP/WiFi 异常 | §3.3.5 | log/udhcpc.log、log/tc-cfgnet.log、log/tc-wifiserv.log |
| 找不到 VDC | §3.3.5 | 服务器 syslog（tc-net） |
| 镜像同步失败 | §3.3.6 | syncclient.log |
| 批量部署失败 | §3.3.7 | tcd.log |
| Web 管理台/镜像上传失败 | §3.3.8 | 服务器 syslog（TC_E/TC_W） |
| 服务器服务频繁重启 | §3.3.9 | journalctl -u tcs-*、服务器 syslog |

## 4. 错误日志白名单

| 错误关键字/错误码 | 出现日志 | 原因说明 | 是否可忽略 |
|---|---|---|---|
| `$seed_file already exist` | tc-delivery-import | 种子幂等提示，重复制作属正常 | 是 |
| `check failed: server refused to accept the cache`（无更新时） | sync_img.sh | 服务器无该项目差异数据属正常 | 视场景 |
| `TC_W Cannot clear autoboot flag of all images` | webconsole | 无镜像/无标志位时的提示 | 视场景 |
| `Warn: No TCI client firmwrae found` | post_setup | 缺固件包（fw/）时的提示，无终端升级场景正常 | 视场景 |
| `WriteWarn Current control code(%lu) is not support` | 虚拟硬件模拟日志（`VirtualHardwareMain.cpp`） | 未识别的控制码被忽略 | 是 |
| `check failed: server refused to accept the cache`（无更新时） | sync_img.sh | 无差异数据时服务端拒收缓存，属正常 | 视场景 |
| `TC_W Cannot clear autoboot flag of all images` | webconsole | 无镜像/无标志位时的提示 | 视场景 |
| `Warn: No TCI client firmwrae found` | post_setup | 缺固件包（fw/）时的提示，无终端升级场景正常 | 视场景 |

## 5. 分析工具与最佳实践

- **终端日志优先**：先看 `log/tci.log` 主流程 + `log/kernel/dmesg.txt`；网络问题看 `udhcpc.log`/`tc-cfgnet.log`/`tc-wifiserv.log`
- **服务端日志**：UCC 服务器各服务日志走 syslog/messages，用 `TC_L/TC_W/TC_E` 前缀过滤 webconsole，`journalctl -u tcs-*` 看 systemd 单元
- **镜像分发链路排查**：从终端 `tci.log`（get_img）→ 服务器 `tc-delivery-import` → `tc-delivery-core-tracker` → `tc-delivery-core-server` → `tc-mudf-core-server` 逐跳定位
- **rsvd_err 码**：终端启动挂载失败先查 `tci-mount.log` 的 rsvd_err，对照 §3.3.1 码表定位
- **P2P/luaserver**：下载许可问题看服务器 `logs/error.log`（luaserver），节点发现看 tracker 日志
