# VDC 端业务流程

> **端名**：`vdc`（aDesk 桌面控制器，服务端 5.9.6R1）｜**代码根**：`linuxs/`（`vdc-services/` 下的 Go 微服务 + `linux-server/` 下的 C/C++ 与 CGI + `cluster/` 下的集群组件 + `Package/sf/` 下的脚本与 Web 资源）
> **关联文档**：`vdi-kbs-business-flows.md`（全平台总册，按业务）、`vdi-kbs-workflow-vdc.md`（本端工作流）。
> **端边界**：本册只写 VDC 自身的进程、日志与业务实现。终端与客户机侧的内容不在本册。

---

## 一、端描述

vdc 是 **aDesk 的桌面控制器**，部署在服务端（虚拟机或物理机），负责三件事：**管人和权限**（用户、AD/LDAP、控制台管理员）、**管资源**（虚拟机、模板、桌面池）、**管接入**（终端如何找到并连上虚拟机）。它是全部业务的**决策中心**，本身不承载桌面画面。

**vdc 的七个结构特征**：

第一，**它不是"一个程序"，而是三层异构栈**。最下层是 `cluster/`（Go，集群一致性）与 C 写的 `clusterd`（IPVS 与多播）；中间层是 `vdc-services/` 的六个 Go 微服务（`cloudmgrd` / `taskd` / `vmmgrd` / `tplmgrd` / `userd` / `desktopd`），彼此用 gRPC 通信、只监听 `127.0.0.1`；最上层是 `linux-server/` 的 CGI（C++）与 PHP 页面，被 `boa` 托管在 443。**排障时"VDC 挂了"必须落到具体某一层**。

第二，**Web 控制台是 C++ CGI，不是纯 PHP**。`boa.conf` 里 `ScriptAlias /cgi-bin/ /usr/sbin/webui/cgi-bin/`，登录走 `cgi-bin/login.cgi`（`cgi_login/main.cpp:20`），由 `getopt` 风格的 `requestname`/`cmd` 参数路由（`main.cpp:27-31`）[READ]。PHP 侧（`Package/sf/share/webui/html/`）承担页面渲染与管理动作，**两者混用**——"页面能打开但操作报错"通常是 CGI 侧失败，不是 PHP 侧。

第三，**微服务之间是 gRPC + 本地回环**，对外只经 CGI 与 Apache 暴露。`desktopd` 监听 `127.0.0.1:61020`，`cluster` 的 Controller 在 `8850`（TLS）、Manager 在 `8851`（仅回环）（`cluster/pkg/consts/consts.go:7-8`）[READ]。**"curl 不通"不代表服务挂了，可能它根本不对内网开放**。

第四，**状态判定的权威在数据库，缓存只是加速**。`vmmgrd` 的虚拟机状态落 `runtime_state` 列（`VMRuntimeState` 枚举），`redis` 里有缓存副本；服务重启后先读库、再刷缓存。**"控制台显示的状态和实际不符"要同时查库与缓存（`7040021` = 状态不在 redis 缓存里）**。

第五，**集群不是主从选举，节点角色是"读出来"的，不是"选出来"的**。`cluster-server` 通过 `DetectBindRole` 执行 `/sf/sbin/getClusterdInfo` 脚本取其输出，解析 `IsLBEnabled` / `getCurNodeState` 两个键得出角色（`pkg/node/legacy/legacy_role.go:36-84`）[READ]。只有 `RoleDirector` 做调度，其余直接返回（`scheduler.go:121-133`）[READ]。**"两台 VDC 配置不一致"先查谁是 Director，再谈同步**。

第六，**多数"同步"是定时拉取 + Redis 锁，不是实时推送**。模板同步是四个独立 cron（模板/版本/详情/活动镜像），数据从 `cloudmgrd` 单向拉到 `tplmgrd`，靠 `CronJobLockRedisKey` 保证集群内只有一个节点在跑。**"改了模板另一台看不到"要走同步周期，不是立即生效**。

第七，**它的日志分散在 `/sf/log` 下的多个子目录**，按服务分文件、按大小轮转（`vmmgrd` 默认 10 MB × 10，`cloudmgrd` 15 MB × 10）；CGI 侧则走 syslog，tag 形如 `boa.login`、`boa.ssl_webui_sys`。**不存在"一份 VDC 总日志"**。

---

## 二、关键进程列表

> **本节只列 VDC 服务端进程**。终端、虚拟机内的 Agent、应用服务器不在本表。

### 2.1 角色总览与启动关系

| 角色 | 进程 / 服务 | 形态 | 日志 | 缺失时的表象 |
|---|---|---|---|---|
| ⓪ 终端接入通道 | **`schannel`**（server） | 常驻；`ServerPort=443`、`ListenPort=4444`（`schannel.conf:6/8`），`ListenAddr` 为 `MvCon` 管道 | `/sf/log` | **所有终端连不上（TCCM 握手失败）** |
| ① Web 入口 | **`boa`** | 常驻，**监听 `1000`**（`boa.conf:25`），非 443 | `boa.conf` 的 `ErrorLog`/`AccessLog`/`CgiLog` | **控制台整站打不开** |
| ② 登录 CGI | **`login.cgi`**（一次性） | 由 boa fork/exec，处理完即退出 | syslog tag `boa.login`（`main.cpp:22`） | 控制台登录失败 |
| ③ 业务 CGI | **`*_system.cgi` 等** | 同上 | syslog tag `boa.ssl_webui_sys`（`cgi_system/main.cpp:797`） | 页面能开、操作报错 |
| ④ 集群层 | **`cluster-server`** / `cluster-agent` / `fullsync` | 常驻；控制口 `:8850`(gRPC+TLS)、管理口 `127.0.0.1:8851`(gRPC+HTTP)、Agent 口 `:8852`(agent 侧监听)、fullsync gRPC `8854`、rsync `8855` | `/sf/log/cluster/agent` 等 | **节点不能加入集群、配置不同步** |
| ⑤ 虚拟化网关 | **`cloudmgrd`** | 常驻，gRPC | `/sf/log`（15 MB × 10） | **所有虚拟机操作失败**（`call HCI failed`） |
| ⑥ 任务中心 | **`taskd`** | 常驻，gRPC | `/sf/log` | **所有异步操作卡住**（`task[...] not keepalive`） |
| ⑦ 虚拟机管理 | **`vmmgrd`** | 常驻，gRPC | `/sf/log`（10 MB × 10） | **虚拟机列表/状态/开关机异常** |
| ⑧ 模板管理 | **`tplmgrd`** | 常驻，gRPC + 4 个 cron | `/sf/log` | **模板列表空、模板不可用** |
| ⑨ 用户与授权 | **`userd`** | 常驻，gRPC | `/sf/log` | **终端用户无法登录/无法申请桌面** |
| ⑩ 桌面分配 | **`desktopd`** | 常驻，gRPC `127.0.0.1:61020` | `/sf/log` | **分配不到桌面、连接失败** |
| ⑪ 集群维持 | **`clusterd`** | 常驻（C） | `/sf/log/clusterd/clusterd.log` | **IPVS 规则错乱、多播丢失** |
| ⑫ 播报 | **`arpnotify`** | 常驻 | `clusterd.ini` 指定 | 网关 ARP 不刷新（仅 Director） |
| ⑬ 唤醒工具 | **`wakeonlan`**（一次性 CLI） | 由 `tc_startup.sh` 调用 | stdout | **终端收不到开机包** |
| ⑭ 课表调度 | **`edu_coursed`** | systemd 单元 `sangfor-edu_coursed`（`shm-lanucher` 托管），`edu_coursed -d`；只收 unix datagram `/etc/runtime/edu_coursed/edu_domain` | `/sf/log` | **自由/计划课表到点不切换** |
| ⑮ 课表触发 | **`edu_wakeup`** / **`edu_waker`**（`libedu_course`） | `edu_wakeup` 由 `wakeup_edu_coursed` 拉起（受 `EDULIC` 控制）；`edu_course_notify_wakeup` 投递唤醒消息 | `/sf/log` | **教师点切课无反应** |
| ⑯ 终端定向通知 | **`tcmgrutil`**（CLI） | `setting -o -r <rcid> -c chgrc -k <hardsn>`，每批 10 台，跳过教师机 | stdout | **部分终端未切课** |
| ⑭ 数据上报 | **`dcagent`** | 常驻 | `/sf/log/persistence/audit`、`seclog` | 数据中心无记录 |

> **两套 Web 栈，不要混**：**控制台**走 `boa`（`:1000`）+ C++ CGI（`cgi_login`/`cgi_system`）；**终端接入**走 **`schannel`（`:443`）** → `mod_mvcon` 经管道把已建立的连接 fd 转交 `tcmgrd`。终端侧的 `/por/*.csp` 由 **Apache + `mod_twf.so`**（`httpd.conf.temp:82`）提供，**不是 boa**。见 §2.2。
>
> **启动顺序是链式的，不是并列的**：`cloudmgrd → taskd → vmmgrd → desktopd`。`desktopd` 的 systemd unit 写明 `After=taskd vmmgrd`、`Restart=always`、重启间隔 5 s[READ]；且它在 `App.Init` 里对 `vmmgrd`/`userd`/`cloudmgrd(vtp/vtpmgr)`/`tplmgrd`/`dfwmgrd`/`appstackmgrd`/`opengauss`/`redis` **逐个 `Dial`，任一个失败即整体退出**（`app.go:105-155`）[READ]。**"desktopd 起不来"的真正原因往往在上游任何一个服务**。

```mermaid
graph TD
    BOA[boa<br/>443 监听] --> CGI[login.cgi / *_system.cgi<br/>fork-exec]
    CGI --> USERD[userd<br/>授权/会话]
    CGI --> VMMGRD[vmmgrd<br/>虚拟机状态]
    CGI --> TPLMGRD[tplmgrd<br/>模板]
    CLOUD[cloudmgrd<br/>VTP/HCI 网关] --> TASK[taskd<br/>异步任务]
    TASK --> VMMGRD
    VMMGRD --> DESK[desktopd<br/>桌面分配]
    USERD --> DESK
    TPLMGRD --> DESK
    CLOUD --> TPLMGRD
    CS[cluster-server<br/>8850 控制 / 8851 管理] --- CA[cluster-agent<br/>8852 监听]
    CS --- FS[fullsync gRPC 8854<br/>rsync 8855]
    CS --- CD[clusterd<br/>IPVS/多播]
    CD --- AN[arpnotify<br/>GARP]
    SH[tc_startup.sh] --> WOL[wakeonlan<br/>UDP 32767]
    DCA[dcagent] --> DC[▶ 数据中心]
```

> **最重要的一条**：**`desktopd` 是最后装上的那一环，它把前面所有服务串起来**。所以"连接桌面失败"要把 `desktopd` 日志连同上游四个服务一起看，只读 `desktopd` 往往只能看到"依赖不通"，看不到根因。

### 2.2 ① Web 入口与 CGI —— `boa` + `login.cgi`

| 项 | 内容 |
|---|---|
| 监听端口 | `Port 1000`（业务口）、`boaPort 6001`（`boa/boa.conf:25-26`）[READ] |
| 入口映射 | `ScriptAlias /cgi-bin/ /usr/sbin/webui/cgi-bin/`（`boa.conf:198`），`DocumentRoot /usr/sbin/webui`（`:111`）；登录 = `cgi-bin/login.cgi` |
| 路由方式 | `requestname` + `cmd`（`cgi_login/main.cpp:27-31`）[READ] |
| 形态 | CGI 是**一次性进程**：fork → 执行 → 输出 → 退出。**它不常驻，不能用 `ps` 判断"登录服务在不在"** |
| 日志 | syslog；`openlog("boa.login", ...)`（`main.cpp:22`），`cgi_system` 用 `boa.ssl_webui_sys` |
| 退出码含义 | `boa` 退出 `3`/`4`/`5` = 证书加载/私钥加载/两者不匹配（`boa.c:424-438`）[READ] |
| 错误码映射 | 登录失败码 `CGI_LOGIN_ERROR` 定义在 `cgi_login/LoginMain.h:37-54`，与 `-1`…`-16` 一一对应 |
| 排障要点 | 页面 503 多为连接数超限（`MaxConnections`）；上传超 `SinglePostLimit`（1 MB）返回 JSON `{"code":"-400",...}` |

### 2.2.1 终端接入面 —— `schannel` + `mod_twf.so` + 各 `.csp` 服务

终端（windows/mac/linux/debian/android/ios）与 VDC 的交互**一律落在这三个面**，各端分册里的 `▶ vdc::<模块>` 指的就是下表的名字：

| 模块 | 形态 | 承载什么 | 出处 |
|---|---|---|---|
| **`schannel`** | 常驻，`ServerPort=443` | 终端 **TCCM 长连接**的 TLS 接入层；连上后经 `mod_mvcon` 把 fd 交给 `tcmgrd` | `schannel.conf:6-18`、`server_main.c` |
| **`mod_twf`** | Apache 模块（`mod_twf.so`） | 终端所有 `/por/*.csp`、`/com/*` 的容器；`httpd.conf.temp:82` 加载 | `httpd.conf.temp:82` |
| **`tcmgrd`** | 常驻，监听 `8870`（`UTILPORT`） | TCCM 业务处理：`TcmgrdWorker`（策略/下发）、`TimeqryWorker`（校时/在线） | `TcmgrdWorker.cpp`、`TimeqryWorker` |
| **`tcmgrutil`** | 命令行工具 | 运维侧按 `hardsn` 定向通知终端 | `linux-server/tcmgrutil/` |
| **`config_servlet`** | `mod_twf` 内的 `.csp` | **多线路**（`get_multiline_host`）、`/por/config.csp` | `config_servlet.c` |
| **`rclist`** | 同上 | `/por/rclist.csp` 资源列表 | `rclist.c` |
| **`udm_get_rclist`** | 同上 | `/por/udm_get_rclist.csp` UDM 系资源列表 | `udm_get_rclist.c` |
| **`conf_data_servlet`** | 同上 | `/por/conf.csp` 会话/资源配置（含 3D、SBC 属性） | `conf_data_servlet.c` |
| **`login_auth_servlet`** | 同上 | `/por/login_auth.csp` 认证方式与登录 | `login_auth_servlet.c` |
| **`ce_check_sid`** | 同上 | `/por/login_sid.csp` twfid 免登校验 | `ce_check_sid.c` |
| **`auth_client_servlet`** | `mod_twf` 的 **auth_modules** | `/por/login_client.csp` **客户机免认证**（SN + `auth_key`，见下） | `auth_modules/auth_client_servlet.c:583` |
| **`hardid_beforelogin`** | 同上 | `/por/hardid_beforelogin.csp` **登录前的硬件特征码页面**（返回页面，非认证接口）；配套 `submithid.csp` 提交 | `modules/hardid_beforelogin.c:119`、`submit_hid.c:814` |
| **`tci_conf` / `tci_client`** | 同上 | `/por/tci_conf.csp` 下发 TC 服务器地址与开关；`/por/tci_client.csp` 取 TCCM 认证 key | `tci_conf.c`、`tci_client.c` |
| **`policymgrd`** | Go 微服务 | UPM 策略（`upm_settings`）、水印、USB 白黑名单（`aspace_ext_policy`）的**权威数据方** | `vdc-services/policymgrd/` |
| **`agentd`** | Go 微服务 | 客户机 **agent 升级**的下发方 | `vdc-services/agentd/` |
| **`vmmgrd`** | Go 微服务 | 虚拟机状态机；`VM_AGENT_*` / `VM_UPM_EXCEPTION` 等客户机内状态的落库方 | `vmmgrd_enum.proto:44-66` |
| **`desktopd`** | Go 微服务 | 桌面分配与电源编排（开关机/重启/还原） | `desktopd/` |

> **`/com/PhoneModule.xml` 是静态文件**，不是模块：它由 `/sf/share/app-mobile/` 软链到 `/sf/share/htdocs/com/`（`sangfor-fs-init.sh`），供终端取模块与版本清单。文档里写 `▶ vdc::httpd` 即指这一处静态资源。
>
> **端点归属容易记反，按源码定**：多线路在 `/por/config.csp`（`config_servlet.c` 的 `get_multiline_host`）；**客户机免认证在 `/por/login_client.csp`**（`auth_modules/auth_client_servlet.c:583`，处理 `dev_sn` + 加密 `auth_key`）；`/por/hardid_beforelogin.csp` 只是**登录前硬件特征码页面**，不是认证接口。
>
> **注意 `mod_twf` 下有两个目录**：`modules/` 放业务 `*.csp`，`auth_modules/` 放**认证类 `*.csp`**（`login_client.csp`、`login_sid.csp` 等）。只搜 `modules/` 会漏掉认证接口。

### 2.3 ④–⑪ 微服务与集群组件

| 组件 | 关键事实 | 排障要点 |
|---|---|---|
| `cloudmgrd` | 唯一与 HCI/VTP 对话的服务；VTP 连续超时超过 `maxVTPTimoutCount=3` 才判离线（`vtp_handler.go:31/159-160`）[READ] | `call HCI failed` / `load vtp data from db failed`（Init 期 fatal） |
| `taskd` | 所有异步任务的执行体；带心跳与超时（`MaxRunSeconds`） | `task[...] not keepalive X more than Y` = 任务被执行体遗弃 |
| `vmmgrd` | 虚拟机状态权威（`runtime_state`）；开关机走 `TransitionState` | 7 位错误码：`7020002` DB、`7020003` redis、`7040007` VTP 任务失败 |
| `tplmgrd` | 模板单向拉取（`cloudmgrd → tplmgrd`），4 个 cron | `4040001` = `connect to [...] failed`（cloudmgrd 不可用） |
| `userd` | 只做**授权与会话**，**不做密码校验**（见 §3.7） | `The user '%s' is already logged in` / `session has expired` |
| `desktopd` | 依赖全部上游；`ErrNoAvailableDesktop` / `ErrUserAlreadyBind` | `Attempt %d/%d: Allocate waiting for poolmode flexible power task` = 池模式弹性开机锁 |
| `clusterd` | 自重启退出码 `1`；`255` = `Init()` 失败；`0` 可能是正常禁用 | `cannot recv multicast package in 2 minutes` → 自重启 |
| `arpnotify` | 仅在 `IsLBEnabled && 角色=DIRECTOR && clusterd 服务在` 时广播 | 三个前置任一不满足 = **静默睡眠，不报错** |
| `wakeonlan` | Magic Packet `6×0xFF + MAC×16`，UDP `255.255.255.255:32767` | 退出码 `-1` 参数错、`-2` socket 错 |
| `dcagent` | 上报登录记录与 VM 数据到数据中心 | 成功判据是 HTTP `100` 或 `200 + "success":true` |

---

## 三、终端关键业务流程

| # | 业务 | 章节 | 本端要点 |
|---|---|---|---|
| 59 | **VDC 控制台登录**（vdc-login） | §3.1 | `login.cgi` → `CGI_LOGIN_ERROR` 枚举 → `UserCookie.dat` |
| 60 | **VDC 查询虚拟机状态**（vdc-vmstate） | §3.2 | `POST /v1/vmmgrd/vm/sync` + 定时任务；`VMRuntimeState` |
| 61 | **VDC 通知终端开机**（vdc-setuptc） | §3.3 | `tc_startup.sh` → `tcinfo` 表 → `wakeonlan` UDP 32767 |
| 62 | **VDC 虚拟机同步模板**（vdc-vmupdate） | §3.4 | 4 个 cron + Redis 锁，单向拉取 |
| — | **集群同步** | §3.5 | `fullsync` 的 rsync 差分 + Director 角色收敛 |
| — | **AD 域用户登录** | §3.6 | `login_auth_servlet` 下发 `AD_SERVER`；用户认证在 `userd` |
| — | **终端用户登录与桌面分配** | §3.7 | `userd.Authenticate` → `userd.Login` → `desktopd` |
| 30 | **虚拟机课表切换**（vdc-course，自由/计划） | §3.8 | `edu_chagrc_service` → `edu_coursed` → `tcmgrutil -c chgrc` → `tcmgrd` |
| 附 | 关键错误码与日志速查 | §附 3.8 | 7 位错误码分段规则 |

---

### 3.1 VDC 控制台登录（vdc-login）

#### 3.1.1 业务数据流

```
管理员浏览器 → https://<vdc>/cgi-bin/login.cgi?requestname=N&cmd=M
  → boa 按 ScriptAlias 映射到 /usr/sbin/webui/cgi-bin/login.cgi
  → vdc::login.cgi 解析 requestname + cmd（main.cpp:27-31）
        ├─ requestname=UPDPWDCHECK → 走改密分支（main.cpp:34-45）
        └─ 常规 → LoginMain::Main（LoginMain.cpp:1994）
  → vdc::login.cgi 取管理员记录（admin_get_by_name）→ 校验密码
        sha1(plainPassword) 与 sha1(sessionid) 拼接后与库中值比对（LoginMain.cpp:837-846）
        不匹配 → CGI_PASSWORD_INVAILD(-1)
  → 生成会话：generateSessionID → 写 UserCookie.dat
  → 回 Set-Cookie: sinfor_session_id=...（HTTPS 下附 secure）
  → 后续请求 → cgi_system 校验 cookie
        缺失/过期 → "请先登录"（main.cpp:320-339）
```

> **链路**：管理员浏览器 → vdc::boa（`ScriptAlias`）→ vdc::login.cgi（`requestname`/`cmd` 路由 → `LoginMain::Main`）→ vdc::login.cgi（`admin_get_by_name` + `sha1` 比对）→ 写 `UserCookie.dat` → `Set-Cookie: sinfor_session_id`

**关键实现点**：

- **控制台密码不是 RADIUS/LDAP/AD**：管理员账号存在本地库（`admin_get_by_name` → `admin_decrypt_password`），比对时把**`plainPassword` 与 `sessionid` 依次喂给同一路 `sha1_update`**（`LoginMain.cpp:834-846`）[READ]。**"AD 改了密码但控制台登不进"是正常的——两者不是同一套凭据**。
- **密码比对绑定了 sessionid，所以手工重放请求会失败**：`sessionid` 是从 cookie `sinfor_session_id` 里取出来的那个数（`:766/793-809`），密码摘要 = `sha1(明文 + sessionid)`。**抓包拿到的 Cookie 换一个环境就是失效的**——"同样的密码换台机器就不对"往往不是密码问题。[READ]
- **sessionid 是 32 位无符号数且有溢出修正**：`generateSessionID` 做 `((tmp_sid | tv.tv_sec) & 0x7fffffff)`（`LoginMain.cpp:145-159`），代码注释写明是 `TD2021030800107 修正session数值溢出导致的boa校验失败`[READ]。**所以 `sinfor_session_id` 是一个十进制数字串，不是 UUID**。
- **`requestname` 是唯一路由键**，不同值分别对应登录、改密、短信、UKey 等分支。**抓包时先看 `requestname`，它决定走哪段代码**。
- **暴力破解锁定是文件级的，而且按"来源 IP"记，不是按账号记**：`/etc/sangfor/LoginError.dat`（`cookie_record.h:7`）里每条记录带 `dwIP` 与 `nCount`，`IsLoginBruteForceAttempt` 用 `REMOTE_ADDR` 去匹配（`account_policy.cpp:41-87`，调用点如 `LoginMain.cpp:756/1897/3066`）[READ]。**这意味着同一出口 IP 后面所有管理员会一起被锁**——"只有我一个人登不上、别人正常"通常不是这条。[READ]
- **锁定会自己过期**：记录的 `dwLastLoginTime` 与当前时间差超 `MaxBruteForceLockTime` 就删掉该条（`account_policy.cpp:66-72`）。**不一定要手工清文件，等一个 lock time 也能恢复**；登录成功时该 IP 的 `nCount` 直接归零（`:74-77`）。[READ]
- **`nCount >= MaxLoginAttempts` 时会发告警邮件** `ALARM_ID_CGILOGIN_ADMIN_ATTACK`（`account_policy.cpp:121-124`）[READ]。**收到"管理员暴力破解告警"不等于被入侵，先看是不是有人连错密码**。
- **SSO 登录会绕过密码比对**：第三方（aSpace/`code`/`sso_type`）走 `checkCode`，`CGI_PASSWORD_INVAILD` 不会出现。**"没输密码就进去了"是 SSO 生效，不是漏洞**。
- **UKey 认证依赖 Redis**：token 存在 `login_cgi.ukey.token.<token>`（`login_ukey.cpp:78`），Redis 不可用则返回 `CGI_UKEY_FAILED(-1)`，不是"UKey 坏了"。
- **`CGI_READ_CONF(-3)` 指向配置文件读不到**（`/etc/sangfor/` 下），**不是账号问题**，别在账号上兜圈子。
- **cookie 名字是 `sinfor_session_id`**，HTTPS 才带 `secure`。**混用 http/https 会让 cookie 不生效，表现为"反复要求登录"**。

#### 3.1.2 关键日志

**（一）syslog（tag `boa.login`）**

```
<date> boa.login[pid]: <失败原因>
```

关键判据全在返回码上（`cgi_login/LoginMain.h:39-54`）[READ]：

| 返回码 | 值 | 含义 | 首查方向 |
|---|---|---|---|
| `CGI_PASSWORD_INVAILD` | -1 | 密码错 | 是否改过密码 / 是否 AD 账号（不该用 AD） |
| `CGI_USER_NOT_FOUND` | -2 | 账号不存在 | 账号名大小写、是否被删 |
| `CGI_READ_CONF` | -3 | 配置文件读不到 | `/etc/sangfor/` 权限与完整性 |
| `CGI_BRUTE_FORCE` | -4 | 暴力破解锁定 | `/etc/sangfor/LoginError.dat` 的 `nCount` |
| `CGI_LOGIN_IP_FORBIDEEN` | -5 | 来源 IP 被禁 | 管理员的 IP 白名单 |
| `CGI_USER_DISABLED` | -6 | 账号禁用 | 账号状态 |
| `CGI_PASSWORD_EXPIRED` | -7 | 密码过期 | 密码有效期策略 |
| `CGI_LOGIN_TIME_FORBIDEEN` | -8 | 禁止登录时段 | 时段策略 |
| `CGI_GET_ROLE_FAILED` | -9 | 取角色失败 | 角色表 / DB 连接 |
| `CGI_USER_NO_PERMISSION` | -10 | 无权限 | 角色权限 |
| `CGI_INVALID_USER` | -11 | 非法用户 | 账号类型 |
| `CGI_NOT_PASS_UKEY_AUTH` | -12 | 未通过 UKey | UKey 服务 |
| `CGI_UKEY_EJECT_LOGOUT_DISABLE` | -13 | 不允许拔 Key 退出 | 策略 |
| `CGI_LOGIN_MAC_EMPTY` | -14 | MAC 为空 | 绑定策略但客户端没带 MAC |
| `CGI_SESSION_INVALID` | -15 | 会话非法 | cookie 被改 / 多端登录 |
| `CGI_SESSION_EMPTY` | -16 | 会话为空 | cookie 未带上 |

**（二）伴随日志串**

| 日志串 | 出处 | 含义 |
|---|---|---|
| `is_enable_sms_server_and_code qdbm_open failed!` | `LoginMain.cpp:368` | 短信库打不开 |
| `sms login user %s sms function is freezed for one minute!` | `:695` | 短信冷却中 |
| `auth_reatin_redis_connect failed` | `libvdi/src/util_tci_client_auth.c:108`（`login_ukey.cpp` 调用） | Redis 连不上（UKey 侧） |
| `redisCommand failed, err_msg: %s` | 同上（`:65`/`:80`） | Redis 命令失败 |
| `Failed to db_get_conn, result:%d` | `LoginMain.cpp:948` | DB 连接失败 |
| `Get ctrl role table failed, empty data` | `:959` | 角色表空 → `CGI_GET_ROLE_FAILED` |
| `TCPConnect select timeout` | `sms_client.c:157` | 短信网关不可达 |

**读法**：

- **`CGI_SESSION_EMPTY`/`CGI_SESSION_INVALID` 是"已登录后掉线"**，不是登录失败。排查方向完全不同：查 cookie 与多端登录，不查密码。
- **`CGI_BRUTE_FORCE` 不影响已登录会话**，只拦新登录。
- **`CGI_GET_ROLE_FAILED` 是个"假登录失败"**：密码是对的，只是角色查不出来（DB 或角色表空）。**看到它就查 DB，别让用户反复试密码把自己锁死**。

#### 3.1.3 历史案例

> **本节说明**：VDC 各模块的 `排障指南.md` 中均标注"运行时故障案例待人工补充"，**没有带工单号的历史案例**；LightRAG 案例库本次不可达。因此本节只收**由代码与错误码可确证的因果**，标注为 `[CODE]` 而非案例号。**不编造工单号。**

| 现象 | 根因（可确证） | 解决方案 | 依据 |
|---|---|---|---|
| 管理员反复登录失败，确认密码正确 | `CGI_BRUTE_FORCE(-4)`：`LoginError.dat` 里**该来源 IP** 的 `nCount` 已达 `MaxLoginAttempts` | 清 `/etc/sangfor/LoginError.dat` 中该 IP 的记录，或等 `MaxBruteForceLockTime` 过期 | `account_policy.cpp:41-87`、`cookie_record.h:7` `[READ]` |
| 同一个办公室/出口 IP 的多名管理员一起登不上 | 锁定键是来源 IP（`REMOTE_ADDR`）而非用户名 | 换出口 IP 验证；清该 IP 记录 | `account_policy.cpp:41-47/79-84` `[READ]` |
| 收到"管理员暴力破解"告警邮件 | `nCount >= MaxLoginAttempts` 触发 `send_alarm_mail(ALARM_ID_CGILOGIN_ADMIN_ATTACK)` | 先确认是否人为连错密码；告警仅表示次数达阈值 | `account_policy.cpp:121-124` `[READ]` |
| 登录后每个页面都跳回登录页 | cookie 未带上/被改：`CGI_SESSION_EMPTY(-16)` 或 `CGI_SESSION_INVALID(-15)` | 确认全程同一协议（http/https 混用会丢 `secure` cookie）；排查多端登录 | `LoginMain.h:37-54` `[READ]` |
| 密码对但报登录失败，日志有 `Get ctrl role table failed` | `CGI_GET_ROLE_FAILED(-9)`：角色表查询失败（DB 断连或表空） | 查 DB 连接与 `ctrl role` 表；修复后无需改密 | `LoginMain.h:37-54` `[READ]` |
| 所有管理员都登不进，报 `CGI_READ_CONF(-3)` | `/etc/sangfor/` 下配置不可读（权限或文件丢失） | 校验目录权限与关键 conf 完整性 | `LoginMain.h:41` `[READ]` |
| 控制台整站打不开（非登录报错） | `boa` 未起或证书问题：退出码 `3`(证书)/`4`(私钥)/`5`(不匹配) | 看 `boa` 的 `ErrorLog`；核对证书与私钥是否配对 | `boa.c:424/434/438` `[READ]` |

#### 3.1.4 排障指南

**先分流：是"登录不上"还是"登录后又掉"？**

| 现象 | 判定 | 首查 |
|---|---|---|
| 提交密码后停在登录页，有错误码 | 登录失败 | `CGI_LOGIN_ERROR` 枚举 → 上表首查方向 |
| 能进首页，点任何菜单跳回登录 | 会话失效 | cookie（`sinfor_session_id`）、协议一致性、多端登录 |
| 整站 502/503 | `boa` 或 CGI 执行失败 | `boa` `ErrorLog`；503 查 `MaxConnections` |
| 整站打不开 | `boa` 未起 | 服务状态 + 证书退出码 |

其他要点：

1. **先把返回码拿到**。syslog 里 `boa.login` 的返回码是唯一权威判据，**不要凭"密码错了"的页面文案猜**。
2. **区分管理员账号与 AD 账号**：控制台只认本地管理员库，AD 密码在这里无效（§3.6 是另一条链）。
3. **锁定类问题（`-4`）清的是 `/etc/sangfor/LoginError.dat`，而且按 IP 记、会自愈**。
4. **`-3` 与 `-9` 都是"假登录失败"**，修配置/DB 即可，不要让用户改密码。
5. **`-15`/`-16` 属于会话层**，与密码无关；先看 cookie 与是否多端登录。
6. **锁定是按 IP 的、且会自动过期**：先问"是不是整个办公室都登不上"，再决定清文件还是等过期。
7. **`requestname` 决定分支**，抓包看到非常规 `requestname` 时，先确认是不是短信/改密/UKey 专用分支。

---

### 3.2 VDC 查询虚拟机状态（vdc-vmstate）

#### 3.2.1 业务数据流

```
（一）被动触发：控制台/终端请求
vdc::boa → CGI → vdc::vmmgrd  POST /v1/vmmgrd/vm/sync（vmmgrd.proto:62-67）
  → vdc::vmmgrd Sync（internal/service/vm_sync.go:20）——**立即返回空 SyncVMResp，不是同步返回**
        → zion.Go 起后台协程，带 syncTimeout = 30min（vm_sync.go:16 常量、:27 使用）
        → SyncManager.SyncStatus（sync.WithIDs + sync.WithPrevent(true)）
        → 同步成功后 ExecCmd "vdiutil -optupdatecache" 刷新 vdictrl 缓存（vm_sync.go:38）
        → 收尾日志 "sync status done"；失败记 Warnf "sync status failed: %v"

（二）主动刷新：定时同步（周期 2 分钟）
vdc::vmmgrd cron "sync-status-job"（sync.go:104，VMStatusInterval 默认 2min，sync.go:75）
  → SyncManager.SyncStatus（sync_status.go:43）
        → WithPrevent(true) → preventConcurrency 取锁 vmmgrd.lock.sync.vm.sync.status
          （锁 1 分钟，抢不到记 "is running" 后直接返回，sync.go:159-173）
  → 调 vdc::cloudmgrd 拉 HCI/VTP 侧真实状态（CloudmgrdVmStatus，sync_status.go:79）
        → cloudmgrd 向 ▶ HCI/VTP 发起查询
  → 按 VTP 分组轮询：m.Do(ctx, vtpID, vms...)（sync_status.go:78-79）
        → rpc.CloudmgrdVmStatus(ctx, m.VTPClient, vtpID, vmIDs)（:79）
              **成功** → parser.Parse 逐台映射；顺带把 VM_SyncFailedTimes 清零（:135-138）
              **失败** → parser.OnSyncFailed（:207-229）
                    vm.SyncFailedTimes++ 写库
                    连续 >= maxSyncFailedTimes(=3) → RuntimeState 置 VM_OFFLINE（:216-217）
                    否则保持原状态（**偶发失败不会立刻掉线**）
        → UpdateBatch 写库（:99-104 / :90-94）
  → 丢失的虚拟机汇总后告警：LogInfo "如下虚拟机丢失：<名,...>" + Alarm VDC-60004003
    （lostVMRecorder.Done，sync_status.go:284-301；AlarmIDVmLost 在 zion_alarm.go:41）

（三）业务动作（开关机/重启/挂起）
控制台动作 → vdc::vmmgrd powermgr
  → TransitionState（过滤 VM_LOST，避免对丢失的虚拟机发指令）
  → 交 vdc::taskd 建异步任务 → 调 ▶ HCI/VTP 执行
  → GetTaskProcess 轮询进度（waitForTask）
  → 日志 [<动作>] 成功：<名称> / [<动作>] 失败：<名称>
```

> **链路**：vdc::vmmgrd（`/v1/vmmgrd/vm/sync`）→ 库 `runtime_state` / redis 缓存 →（定时）vdc::cloudmgrd → ▶ HCI/VTP；动作路径：vdc::vmmgrd（`TransitionState`）→ vdc::taskd → ▶ HCI/VTP → `GetTaskProcess`

**关键实现点**：

- **查询是"拉"，不是"推"**：HCI 不会主动告诉 VDC 状态变了，靠 `SyncManager.SyncStatus` 定时拉 + 请求时读库。**"状态更新慢"是设计使然，先看同步周期再谈故障**。
- **两套状态枚举必须分清**：`VMState` 是**生命周期**（创建/导入/删除），`VMRuntimeState` 是**运行时**（开关机/挂起/迁移）。**"显示已创建但开不了机"= 生命周期 OK、运行时异常**，两码事。[READ]
- **`VMRuntimeState` 的取值带业务含义**（`vmmgrd_enum.proto:44-66`）[READ]：

  | 值 | 枚举 | 含义 |
  |---|---|---|
  | `0` | `VM_OFFLINE` | 已离线 |
  | `10` | `VM_READING` | 已就绪（**agent 待接入**） |
  | `11` | `VM_SHUT_DOWN` | 已关机 |
  | `12` | `VM_SUSPEND` | 已挂起 |
  | `13` | `VM_LOST` | 已丢失 |
  | `14` | `VM_MIGRATE` | 迁移中 |
  | `15` | `VM_RUNNING` | 运行中（**agent 已接入**） |
  | `16` | `VM_AGENT_UPDATE` | agent 升级中 |
  | `19` | `VM_AGENT_UPDATE_FAIL` | **agent 升级失败** |
  | `21` | `VM_JOINING_DOMAIN` | 正在加入域（agent 上报） |
  | `24` | `VM_UPM_EXCEPTION` | upm 异常 |
  | `25` | `VM_AGENT_REPAIRING` | agent 修复中 |
  | `52` | `VM_TO_FULL_CLONE_READY` | 等待转为完整克隆 |

- **"虚拟机莫名变离线"是"连续 3 轮取不到状态"的结果，不是一次抖动**：`OnSyncFailed` 每失败一轮把 `SyncFailedTimes` 加 1，**达到 `maxSyncFailedTimes = 3` 才置 `VM_OFFLINE`**（`sync_status.go:29/212-220`）；而成功取到状态时该计数立刻清零（`:135-138`）[READ]。按默认 2 分钟周期，**约 6 分钟的连续失败才会掉线**——所以"刚才还好好的突然离线"一定是连续 3 轮都失败了。
- **`SyncFailedTimes` 是逐台虚拟机的可读证据**：它落在库里（`model.VM_SyncFailedTimes`），**值非 0 就说明这台机器曾经取状态失败过**；值在 1~2 之间说明是抖动，到 3 就会显示离线。[READ]
- **`VM_READING(10)` 与 `VM_RUNNING(15)` 的唯一差别是"agent 接没接进来"**：源码注释直接写明一个"agent待接入"、一个"agent已接入"[READ]。**卡在 `VM_READING` 说明虚拟机电源没问题，是客户机内 agent 没连上 VDC**——这类问题要去客户机侧查，不要在 VDC 里找。
- **`VM_AGENT_UPDATE_FAIL(19)` 是失败终态、`VM_AGENT_REPAIRING(25)` 是自愈中**：看到前者要人工介入，后者等它跑完。[READ]
- **`VM_AGENT_UPDATE`/`VM_UPM_EXCEPTION`/`VM_JOINING_DOMAIN` 这类状态说明问题在客户机内，不在 VDC**。
- **`VM_LOST(13)` 是特殊态**：电源与删除动作会跳过它（`TransitionState` 过滤）。**对 `VM_LOST` 的机器点开关机没反应，先把它拉回正常态**。
- **定时同步取分布式锁**，已在跑则跳过——**日志里出现 `vm.sync.status: is running` 不等于同步挂了，是上一轮还没结束**（锁键 `vmmgrd.lock.sync.<tag>`，`sync.go:161-166`）。[READ]
- **同步周期在配置里，不在代码里**：`business.vmmgr.sync.sync-status-interval`，默认 `2*time.Minute`；配置节里还有 `sync-config 9min`、`sync-disk 29min`、`sync-network-card 31min`（与磁盘错开）、`sync-vm-ha-affinity 23min`、`sync-specific-vm-ha 1min`、`sync-vm-user 28min`（`sync.go:71-83`）。**"状态更新慢"先对配置，而不是先怀疑服务**。[READ]
- **`vdiutil -optupdatecache` 只在"被动触发"这条路上**：`Sync` 接口同步成功后才调它刷 vdictrl 缓存（`vm_sync.go:38`）；**定时任务 `sync-status-job` 那条路不调**。而 30 分钟超时（`vm_sync.go:16` 的 `syncTimeout`）也只属于 `Sync` 接口这个后台协程，**不是 `SyncManager` 的超时**——这两个 30 分钟不是同一个东西，别混。[READ]
- **`Sync` 接口是"触发即返回"**：HTTP 立刻拿到 `SyncVMResp{}`，真正的同步在后台。**控制台点"刷新"后立刻查状态仍是旧值属正常**，要等后台协程跑完。[READ]
- **异步动作一定经 `taskd`**：控制台点完立刻返回、真正执行在 `taskd`。**"点了没反应"要查任务是否建出来，而不是查按钮**。

#### 3.2.2 关键日志

**（一）动作结果（最直接的判据）**

```
[<动作>] 成功：<虚拟机名,...>
[<动作>] 失败：<虚拟机名,...>
```

`powermgr.go:263`（`onPowerSuccess`，INFO）与 `powermgr.go:269`（`onPowerFailed`，**WARN**），调用点 `powermgr.go:191/194`[READ]。**这两行是 VDC 对操作结果的最终表态**，比任务日志更靠上层。注意 `失败` 是 WARN 不是 ERROR——**只按 ERROR 级别筛日志会漏掉所有电源操作失败**。

**（二）同步与任务**

| 日志串 | 出处 | 含义 |
|---|---|---|
| `recv sync request` / `sync status done` | `vm_sync.go:26/43` | 被动同步的入口与收尾（成对出现才算完整） |
| `sync status failed: %v` | `vm_sync.go:33` | 被动同步失败 |
| `update vdictrl cache failed: %v` | `vm_sync.go:39` | 同步成功但刷缓存失败 |
| `SyncStatus Run start...` | `sync_status.go:44` | 每轮状态同步的起跑线 |
| `vm.sync.status: is running` | `sync.go:165` | 上一轮没结束，本轮被锁挡掉（**正常**） |
| `vm.sync.status: sync %d vms, cost %v` | `sync.go:193` | 本轮同步量与时延 |
| `如下虚拟机丢失：<名,...>` | `sync_status.go:292-295` | 虚拟机在 HCI 侧查不到（同时触发告警 `VDC-60004003`） |
| `state empty: %v` | `sync_status.go:93` | cloudmgrd 返回的某条状态缺 `State` 字段（**数据异常，非网络问题**） |
| `CloudmgrdVmStatus` 返回 err | `sync_status.go:80-87` | **按 VTP 整批失败**：该 VTP 下所有虚拟机一起 `SyncFailedTimes++` |
| `cron job get resource failed` | 定时任务框架 | 定时任务取资源失败 |
| `cannot exec resources` | 动作层 | 资源不可执行（状态不允许） |
| `after exec process failed` | 动作层 | 执行后处理失败 |
| `GetTaskProcess failed: %v, retry it, times:%d` | 动作层 | 任务进度查询失败并重试 |

**（三）错误码（7 位，`module(7位)+group+seq`）**

| 错误码 | 含义 | 首查 |
|---|---|---|
| `7020002` | DB 错误 | 数据库连接/磁盘 |
| `7020003` | Redis 错误 | redis 服务 |
| `7040003` | 调 `userd` 失败 | `userd` 是否在 |
| `7040007` | VTP 侧任务失败 | **根因在 HCI/VTP** |
| `7040016` | 模板不存在（`tplmgrd`） | 模板是否被删 |
| `7040018` | 建 `taskd` 任务失败 | `taskd` 是否在 |
| `7040021` | **开关机状态不在 redis 缓存** | 缓存与库不一致 |
| `7040022/23/25/27/28-33` | 重启/关机/开机/挂起/恢复/重置失败 | 对应动作的 VTP 结果 |
| `7040037/38` | 虚拟机正在重启 / 正在迁移，被过滤（`VMIsRebooting`/`VMIsMigrating`） | **不是错误，是状态保护** |
| `7040039` | **虚拟机已关机**（`VMAlreadyShutdown`），对该机做关机类动作时命中 | **不是错误**，是幂等保护 |
| `7040040` | 等任务超时（`taskQueryMaxDuration=1h`） | HCI 侧任务卡住 |
| `7040046-52` | 磁盘创建/删除/更新/扩容/挂载失败 | 磁盘服务 |

**读法**：

- **`7040037/38` 是"正在做别的操作"，`7040039` 是"已经是关机态"**（`errorcode.go:65-67`）[READ]。**同一台机器连续点两次开关机，第二次必然命中其中之一——都不是故障**。
- **`7040022/23` 与 `7040027/28` 是两套码**：`RestartVMFailedError`/`StopVMFailedError`（带 VTP 任务）与 `ShutdownVMError`/`RestartVMError`（同步接口）**语义重叠但来源不同**，对照日志时别只盯一套。
- **`7040007` 表示 VDC 已经把指令送出去了**，失败在 HCI/VTP 侧，**查 VDC 日志到此为止**。
- **`7040021` 是缓存问题而非状态问题**：库里有、缓存里没有。重启 `vmmgrd` 或等同步周期可恢复。
- **`7040040` 是 1 小时超时**，说明 HCI 侧任务卡住，不是 VDC 的等待逻辑有问题。

#### 3.2.3 历史案例

| 现象 | 根因（可确证） | 解决方案 | 依据 |
|---|---|---|---|
| 控制台状态与实际不符，开关机报 `7040021` | `VMPowerStateNotFoundError`「虚拟机电源状态未查到」——状态缓存与库/实际不一致 | 等同步周期（默认 2 min，§3.2）或重启 `vmmgrd` 刷缓存 | `errorcode.go:49` `[READ]` |
| 连续点两次开关机，第二次失败 | `7040037/38` 正在重启/迁移，或 `7040039` 已关机 | 等上一动作结束；**属正常保护** | `errorcode.go:65-67` `[READ]` |
| 状态长时间"同步中" | 定时同步周期默认 2 分钟；每轮受锁保护，上一轮未结束则本轮跳过 | 连看两轮日志：有没有 `SyncStatus Run start...`、有没有 `is running`；再查 `cloudmgrd` 到 HCI 的连通性 | `sync.go:104/165`、`sync_status.go:44` `[READ]` |
| 控制台突然多出一条"虚拟机丢失"告警 | `lostVMRecorder.Done` 汇总本轮查不到的虚拟机，`LogInfo` + `Alarm VDC-60004003` | 按告警里的虚拟机名去 HCI 侧确认；**这是告警不是错误日志，INFO 级别** | `sync_status.go:284-301`、`zion_alarm.go:41` `[READ]` |
| 虚拟机一直显示 `VM_LOST`，操作无反应 | `VM_LOST(13)` 被 `TransitionState` 过滤 | 先从 HCI 侧恢复虚拟机存在性，再回 VDC 操作 | `vmmgrd_enum.proto:48` `[READ]` |
| 客户机内异常（agent/UPM）在 VDC 显示为特殊状态 | `VM_AGENT_UPDATE`/`VM_UPM_EXCEPTION`/`VM_AGENT_REPAIRING` 等属于客户机内部状态 | **问题不在 VDC**，转客户机侧排查 | `vmmgrd_enum.proto:53-62` `[READ]` |
| 虚拟机一直停在 `VM_READING(10)`，点连接没反应 | 电源已开但**客户机 agent 未接入**（`VM_RUNNING` 才代表 agent 已接入） | 查客户机 agent 服务（`vdservice`）与到 VDC 的连通 | `vmmgrd_enum.proto:45/50` `[READ]` |
| 虚拟机长期停在 `VM_AGENT_UPDATE_FAIL(19)` | agent 升级失败，是终态不会自愈 | 转客户机侧重新触发升级或手工修复 | `vmmgrd_enum.proto:56` `[READ]` |

#### 3.2.4 排障指南

**先分清是"查询不准"还是"动作失败"，两者链路不同。**

| 现象 | 性质 | 首查 |
|---|---|---|
| 列表状态不刷新、与实际不符 | 查询/同步 | `SyncStatus Run start...` 有没有出现、有没有 `is running`、redis 缓存 |
| 点开关机失败 | 动作 | `[动作] 失败：<名>` + 7 位错误码 |
| 报 `7040007` | 动作 | **HCI/VTP 侧**，VDC 无责 |
| 报 `7040021` | 缓存 | 重启 `vmmgrd` / 等同步 |
| 状态是 `VM_AGENT_*`/`VM_UPM_EXCEPTION` | 客户机内 | 转客户机侧 |
| 一直"同步中" | 同步卡住 | 日志里还有没有新的 `SyncStatus Run start...`；`cloudmgrd` 是否可达 HCI |

其他要点：

1. **`VMState` 与 `VMRuntimeState` 不要混用**：一个是生命周期、一个是运行时。报障时问清"哪个状态不对"。
2. **`7040037/38`（正在重启/迁移）与 `7040039`（已关机）都不要当故障处理**，它们是防重复操作的保护。
3. **`7040040` 的 1 小时是 `taskQueryMaxDuration`**，说明 HCI 侧任务卡住，别在 VDC 加重试。
4. **`cloudmgrd` 是唯一出口**，所有 HCI 交互失败都要先确认 `cloudmgrd` 存活且 VTP 未离线（连续 3 次超时才判离线）。

---

### 3.3 VDC 通知终端开机（vdc-setuptc）

#### 3.3.1 业务数据流

```
管理员在控制台点"开机"（终端管理页）
  → vdc::PHP ClientManageController::startUpClient()（:1715）
        a. CheckRight_Ex(CHECK_EDIT_RIGHT, __MOD_NAME)          ← 操作权限
        b. $clientList = $_POST['startUpList'] 并 json_decode
        c. GetStartUpTypeList()（svpnClientManage.php:2105-2115）
             SELECT box_type FROM tc_feature WHERE client_feature % 2 = 1
             ↑ **按终端型号的能力位过滤**（是否支持网络唤醒），不是按区域
        d. buildClientIds() 得到真正可下发的 id 列表
        e. 逐个 CheckIsEnableEditObj(AREA_OBJ_CLIENT, tcid)     ← **区域权限校验**
             不通过 → ERROR_NO_OBJ_AREA_RIGHT「操作失败，无客户机的操作权限」
        f. $cmd = "tc_startup.sh \"$idsString\" &"；myPopen($cmd)（:1737-1738）
        g. WriteLog(ADMIN_ACTION_MODIFY, ENTITY_CLIENT, ...) 记录"开机命令已经成功发送"
  → 页面立刻返回 ERROR_OK，脚本在后台跑（**这就是"点了没反应"的来源**）
  → vdc::tc_startup.sh
        1. dbctl exec -d db_console 查 tcinfo：
           select id,state,mac,hardsn from tcinfo where state = 0 and id in (...);
        2. 拼接 MAC 列表
        3. wakeonlan -number <N> -macs <mac1,mac2,...>
        4. 失败则 sleep 15 重试，最多 3 轮
        5. 仍失败 → logtool ... "start up failed! client: [...]"
  → vdc::wakeonlan
        parse_command（--number / --macs；getopt_long_only，故 -number/-macs 也认，wakeonlan.cpp:44-77）
              -macs 是**单个字符串**，内部按 MAC_STR_LEN+1=18 字节步长切分（":217-223"）
              number==0 或 macs 为空 → "No initialization number or macs." 返回 -1
        → deal_wakeonlan_request：逐个 MAC 调 send_broad_package（":205-239"）
              每个 MAC 单独一个 socket，单独发一包
        → send_broad_package（":149-199"）
              组包 6 × 0xFF + MAC × 16 = 102 字节（MAC_ADDR_LEN 6, BROADCAST_PACKAGE_MAC_NUM 16, wakeonlan.h）
              socket(AF_INET, SOCK_DGRAM) + setsockopt(SO_BROADCAST)
              sendto(255.255.255.255:32767)，端口 htons(32767)（":160"）
  → 终端网卡在关机态收到 Magic Packet 并上电
```

> **链路**：控制台 `startUpClient()`（能力位过滤 `tc_feature` + 区域权限）→ `myPopen` 异步执行 vdc::tc_startup.sh（查 `tcinfo` 的 `state = 0`）→ vdc::wakeonlan（`send_broad_package` → UDP `255.255.255.255:32767`）→ 终端网卡上电

**关键实现点**：

- **`tcinfo` 表的 `state` 字段是第一道过滤**：脚本只挑 `state = 0` 的终端，**`state` 不是 0 的终端根本不会收到包**。这是"部分终端叫不醒"的头号原因。[READ]
- **第二道过滤在 PHP 侧，按"终端型号能力位"**：`GetStartUpTypeList()` 只放行 `tc_feature` 表里 `client_feature % 2 = 1` 的 `box_type`（`svpnClientManage.php:2105-2115`）[READ]。**这是"某些型号的终端根本不在可开机名单里"的机制原因**——不是网络问题，也不是 `state` 问题。修复要改 `tc_feature` 的能力位，而不是查 `tcinfo`。
- **第三道是区域权限**：`CheckIsEnableEditObj(AREA_OBJ_CLIENT, tcid)` 不通过会直接返回 `ERROR_NO_OBJ_AREA_RIGHT`（`ClientManageController.class.php:1726-1731`）[READ]。**分权管理下"我能看到这台终端但点不了开机"就是这一条**。
- **页面返回 `ERROR_OK` 只表示"命令已提交给 shell"**：`myPopen` 不等待结果，随后立刻 `WriteLog(... "开机命令已经成功发送")`（`:1737-1741`）。**"提示成功但终端没醒"是设计使然**，真正的结果只能看 `tc_startup.sh` 的日志。[READ]
- **`wakeonlan` 是一次性 CLI，不是常驻服务**：没有任何 daemon 在监听，**`ps` 看不到它是正常的**。它的生命周期只有几毫秒。
- **魔术包固定 102 字节**：`6 × 0xFF` + MAC 重复 16 次（`MAC_ADDR_LEN 6` × `BROADCAST_PACKAGE_MAC_NUM 16` + 6，`wakeonlan.h`）[READ]。**手工抓包要按 102 字节校验**。
- **一个 MAC 一个 socket 一包**：`deal_wakeonlan_request` 循环里每个 MAC 都重开 socket 再发（`wakeonlan.cpp:205-239`）。**批量开机时抓包看到 N 个 socket 属正常**；第 k 个 MAC 失败会**整体中止**并返回 `-2`，后面的 MAC **一个包都发不出去**——这是"列表里靠后的终端全都没醒"的机制性原因。[READ]
- **MAC 列表是 `\0` 分隔，不是逗号**：`-macs` 收的是一个字符串，内部按 `MAC_STR_LEN+1 = 18` 字节步进切（`wakeonlan.cpp:217-223`）。脚本侧用 `awk '{print $3}' | sed 's/ /,/g'` 拼的列表**实际是以空白分隔传给 shell，再由 `strncpy` 整体收进 `macs`**——**手工用逗号分隔复现 `-macs` 参数会解析错位**。[READ]
- **广播目标是 `255.255.255.255:32767`**，不是终端 IP。**这意味着包只能到达同一广播域**——跨网段叫不醒是**网络设计问题，不是 VDC bug**。
- **脚本的"重试"其实是"重新查库 + 重发"**：`for i in 0..2` 每轮先**重新执行 SQL** 取仍 `state = 0` 的终端，如果**查出来是空的就立即 `return 0`**（`tc_startup.sh:52-63`）。**所以判断成功靠的是 `tcinfo.state` 被改为非 0，不是靠 `wakeonlan` 的返回值**——`wakeonlan` 返回 0 只证明包发出去了，脚本根本不看它（`:66` 无返回值检查）。[READ]
- **`wakeonlan` 自身不重试**：第 k 个 MAC 失败即返回 `-2` 中止，剩余 MAC 不发（`wakeonlan.cpp:230-233`）。**"重试没生效"要分清是脚本层还是二进制层**。
- **`state = 0` 的语义是"未开机"**；**`tcinfo` 由终端注册上报写入，不由 VDC 自己维护**。表中没有该终端 = 从来没注册过，**叫醒无从谈起**。
- **`tcinfo.state` 不改，脚本就会一直认为"没开"**：3 轮共 45 秒后无条件报失败（`tc_startup.sh:71-77`）。**终端实际上电了但没上报新状态，症状与"没醒"完全一样**——这是"明明开了却报失败"的唯一解释路径。
- **ARP 广播是另一套机制**，容易与开机混淆：`arpnotify` 是**免费 ARP**，只在 `LB 启用 && 角色=Director && clusterd 服务在` 三个条件同时满足时才广播，否则**静默睡眠且不报错**（`arpnotify.c`，进程名日志 `Arpnotify is Running` 在 `:610`）[READ]。**"网关 ARP 不刷新"查 `arpnotify`，"终端不开机"查 `wakeonlan`，两者不要混。**

#### 3.3.2 关键日志

**（一）`tc_startup.sh` 的失败判据（唯一告警点）**

```
logtool ... "tc_startup.sh" "start up failed! client: [...]"
```

（`tc_startup.sh:76`，`LOG_LEVEL_INFO=2` 见 `:22`）[READ]。**这是"通知开机失败"最权威的一行**，末尾方括号里是**失败终端的硬件序列号（`hardsn`），不是 MAC**（SQL 第 4 列，`tc_startup.sh:26`）。

> **级别陷阱**：`logtool` 的级别是 `0=ErrLog / 1=AlarmLog / 2=InfoLog / 3=DebugLog`（`logtool.c:18-21`），脚本传的是 `2`，所以这行**是 INFO 级别，不会进告警、也不会被 ERROR 过滤抓到**。**"控制台没有任何告警"不代表没失败**。

**（二）`wakeonlan` 的输出**

```
wakeonlan return value: <n>.
No initialization number or macs.
can't allocate socket
Can't socket option SO_BROADCAST: rc = %d, errno=%s(%d)
```

| 退出码 | 常量 | 含义 |
|---|---|---|
| `0` | `RET_SUCCESS` | 成功发包（**仅表示包发出去了**） |
| `-1` | `RET_PARAM_INVALID` | MAC 长度不是 17 字符（`parse_mac:109-111`），或参数缺失（`parse_command:68-74`） |
| `-2` | `RET_CORE_ERROR` | socket / setsockopt / sendto 失败（`send_broad_package:186-198`） |

> `ret` 的语义有坑：`send_broad_package` 返回的是 **`setsockopt` 的返回值**，正常时是 `0`；**`sendto` 的返回值完全没有检查**（`wakeonlan.cpp:194` 调用后直接 `close`）。**返回 `0` 不能证明包真的出了网卡**，只能证明 socket 建成了。[READ]

**（三）`arpnotify` 的静默条件（不是错误）**

| 条件 | 日志表现 |
|---|---|
| `getCurNodeState() != DIRECTOR` | **无任何输出，静默睡眠** |
| `!IsLBEnabled()` | 同上 |
| `!IsServiceOn("clusterd")` | 同上 |

失败时的真实报错：`libnet_init error`（`arpnotify.c:311-314`）等 libnet 系列，以及 `get ip of device '%s' failed` / `get mac of device '%s' failed`，前缀 `[Arpnotify]`[READ]。

**读法**：

- **抓包是唯一能证明"包发出去了"的手段**：`tcpdump -i any 'udp port 32767'`。有包 = VDC 侧无责，问题在广播域或终端网卡设置。
- **`start up failed! client: [...]` 里的列表就是"没叫醒的终端"**，直接拿它的 MAC 去查 `tcinfo` 的 `state`。
- **`arpnotify` 什么都不打，通常是三个前置条件不满足**，不是故障；先 `pidof -s clusterd` 与确认角色。

#### 3.3.3 历史案例

| 现象 | 根因（可确证） | 解决方案 | 依据 |
|---|---|---|---|
| 部分终端叫不醒，部分正常 | 这些终端的 `tcinfo.state != 0`（脚本只处理 `state = 0`） | 核对 `tcinfo` 的 `state` 与终端实际状态；纠正后重试 | `tc_startup.sh:26` `[READ]` |
| 失败列表里"靠后的终端全都没醒" | `wakeonlan` 在第 k 个 MAC 失败即中止，后续 MAC 一包未发 | 逐个 MAC 手工发，定位是哪一个 MAC 触发中止（看 `-2`） | `wakeonlan.cpp:230-233` `[READ]` |
| 终端实际上电了，脚本仍报 `start up failed` | `tcinfo.state` 未被终端上报刷新，3 轮 45 秒后无条件报失败 | 查终端注册上报链路；**报失败不等于没醒** | `tc_startup.sh:71-77` `[READ]` |
| 控制台无任何告警，但确实有大面积失败 | 失败日志是 `InfoLog`（level 2），**不进告警** | 到系统日志里按 `tc_startup.sh` 关键字捞，别只筛告警 | `tc_startup.sh:22/76`、`logtool.c:18-21` `[READ]` |
| 全部终端叫不醒，脚本报 `start up failed` | 跨网段：魔术包发往 `255.255.255.255`（`DEFAULT_BROADCAST_TARGET`），**不能穿越路由器** | 把 VDC 与终端放在同一广播域，或改用支持定向唤醒的方案 | `wakeonlan.h:32`、`wakeonlan.cpp:160` `[READ]` |
| 手工 `wakeonlan` 成功但控制台不生效 | 该终端型号不在 `GetStartUpTypeList()` 白名单里（`tc_feature.client_feature % 2 != 1`） | 查 `tc_feature` 里该 `box_type` 的能力位 | `svpnClientManage.php:2105-2115` `[READ]` |
| 能看见终端，但点开机返回"无客户机的操作权限" | `CheckIsEnableEditObj(AREA_OBJ_CLIENT, tcid)` 未通过 | 给当前管理员补该终端所在区域的编辑权限 | `ClientManageController.class.php:1726-1731` `[READ]` |
| 抓包看不到任何 UDP 32767 | 脚本未执行，或 `dbctl` 查不到终端 | 查 `dbctl exec -d db_console` 是否可用、`tcinfo` 是否有记录 | `tc_startup.sh:26/47-48` `[READ]` |
| 网关 ARP 不刷新（与开机无关） | `arpnotify` 三个前置条件之一不满足，**静默睡眠** | `pidof -s clusterd`；确认 `IsLBEnabled` 与角色为 Director | `arpnotify.c:610` `[READ]` |

#### 3.3.4 排障指南

**按"包出没出去"分界，一步定位责任方。**

| 现象 | 判定 | 首查 |
|---|---|---|
| 控制台点了没反应 | 脚本/过滤 | 页面是否返回成功（成功也只代表已提交）；查 `tc_feature` 能力位与 `tcinfo.state` |
| 脚本报 `start up failed` | 发包失败或终端没醒 | 失败列表里的 MAC → `tcinfo.state` |
| `wakeonlan` 返回 `-1` | 参数错 | MAC 是否 17 字符标准格式 |
| `wakeonlan` 返回 `-2` | 环境错 | socket/`SO_BROADCAST` 权限 |
| 返回 `0` 但终端没醒 | **VDC 侧无责**（`sendto` 返回未检查，包可能丢在网卡前） | `tcpdump -i any 'udp port 32767'` + 终端 BIOS 网络唤醒开关 |
| 跨网段 | **架构限制** | 同广播域，或换方案 |

其他要点：

1. **失败日志是 INFO 级别、内容是 hardsn 不是 MAC**，先记住这两点再去看日志。
2. **`wakeonlan` 是一次性进程**，`ps` 里没有它是正常的，别据此判断"工具丢了"。
3. **`state = 0` 是唯一入选条件**，排查永远从这张表开始。
4. **"重试"其实是 3 轮"重新查库 + 重发"**，判据是 `tcinfo.state` 变非 0，不是 `wakeonlan` 返回值；`wakeonlan` 自身不重试。
5. **广播包不能跨网段**，这是网络前提，不是 VDC 的问题。
6. **`arpnotify` 与 `wakeonlan` 是两套机制**：前者刷新网关 ARP、后者唤醒终端，症状相似但根因完全不同。

---

### 3.4 VDC 虚拟机同步模板（vdc-vmupdate）

#### 3.4.1 业务数据流

```
（四个独立 cron，各自按周期跑，靠 Redis 锁保证集群内单节点执行）
vdc::tplmgrd CronSyncTpl.Run（cron_sync_tpl.go:46）
  → util.TryLock(ctx, CronJobLockRedisKey(Describe()), GetDuration()-1s)（:49）
      锁过期时间 = cron 周期 - 1 秒；拿不到锁则本轮跳过（:52-57）
  → syncTplData（:90）→ 调 vdc::cloudmgrd 取模板列表 → 写本地库/缓存

vdc::tplmgrd CronSyncTplVersion.Run（cron_sync_tpl_version.go:40）
  → TryLock（:43），同样 GetDuration()-1s
  → syncTplVersionData（:102）→ ConvertUUIDToVerID（:181）

vdc::tplmgrd CronSyncTplDetail.Run（cron_sync_tpl_detail.go:43）
  → TryLock（:46，**固定锁 1 小时** time.Hour）→ defer Unlock（:55）
  → syncTplDetail（:93）→ getTplDetails（:125）/ updateTplDetails（:157）

vdc::tplmgrd CronSyncActiveImage.Run（cron_sync_active_image.go:38）
  → 直接 syncActiveImage()（:41，**不收 Redis 锁**）

（补充触发路径：消息驱动，不走 cron 也不走 Redis 锁）
各 cron 另有 ReceiveMsgOf*（如 cron_sync_tpl.go:220 只把 runFlag 置 true）
  → 后台 msgTrigger* 协程按 MsgTriggerInterval 轮询 runFlag（:73-88）
  → 为真则直接调 sync 主函数，不取锁、不受 cron 周期约束

（模板的创建/更新/导入不是"同步"，是推给任务中心）
控制台动作 → vdc::tplmgrd → vdc::taskd（异步执行）→ ▶ HCI/VTP
```

> **链路**：vdc::tplmgrd（4 个 cron，`TryLock` 后从 vdc::cloudmgrd 拉取）→ 本地库/缓存；另有消息触发路径（`runFlag` + `msgTrigger*`，无锁）；模板变更走 vdc::tplmgrd → vdc::taskd → ▶ HCI/VTP

**关键实现点**：

- **是"单向拉取"，不是双向同步**：`cloudmgrd → tplmgrd`，VDC 不会把本地模板推回 HCI。**"在 VDC 改了模板但 HCI 没变"是正常的——VDC 不是模板的权威源**。
- **四个 cron 是四件事，不是一个**：模板本体、模板版本、模板详情、活动镜像。**"模板列表有但打不开"通常是详情没同步；"版本选不到"是版本 cron 的问题**。分别查。
- **Redis 锁是集群安全的前提**：多节点同时同步会写重复数据。**"某台节点模板不更新"先看它有没有拿到锁**（`try lock failed:%v` / `already running in %v`）。
- **锁的过期时间就是 cron 周期减 1 秒**（`TryLock(..., c.GetDuration()-time.Second)`）：周期如果是 5 分钟，锁最多持 4 分 59 秒。**一旦 sync 跑超这个时长，下一轮会拿到锁并发跑同一份数据**——这是"同步重叠"的机制性来源。[READ]
- **`try lock failed` 是 WARN、`already running` 是 DEBUG**（`cron_sync_tpl.go:52/56`）[READ]。**默认日志级别下往往只能看到前者**，`already running` 多半根本打不出来。
- **还有"消息触发"这条补路**：`ReceiveMsgOf*` 只置 `runFlag`，后台协程轮询到后直接跑 sync 主函数，**不取 Redis 锁**（`cron_sync_tpl.go:73-88/220-222`）[READ]。**所以"没有锁日志但数据被同步了"是正常的**，不要据此判断锁失效。
- **`CronSyncActiveImage.Run` 不收锁**（`cron_sync_active_image.go:38-41` 只有一行调用）[READ]。**这是四个 cron 里唯一的例外**，判断锁问题时不要一刀切。
- **模板的增删改走 `taskd` 异步**，与 cron 同步是两条完全不同的路径。**"模板创建卡住"查 `taskd`，"模板列表不全"查 cron**。
- **同步失败的主因是 `cloudmgrd` 不可用**：`4040001` = 适配层服务不可用、`4040002` = 解析适配层响应出错（`tplmgrd/pkg/errcode/errcode.go:30-31`）[READ]。**在 `tplmgrd` 里查不到根因时，直接去 `cloudmgrd` 看**。
- **模板状态有"忙"的语义**：`4040124-129` 是模板处于忙状态，`4040114` 是未关机、`4040113` 是多磁盘、`4040115/21/22` 是链接/完整克隆限制。**这些是业务约束，不是故障**。

#### 3.4.2 关键日志

**（一）锁与调度**

| 日志串 | 含义 | 判读 |
|---|---|---|
| `try lock failed:%v`（WARN，`:52`） | 拿锁出错 | 查 Redis 连通；**频繁出现才是问题** |
| `already running in %v`（DEBUG，`:56`） | `!ok`：另一节点在跑 | **正常**，且默认级别下看不到 |
| `cron sync tpl start...`（DEBUG，`:59`） | 拿到锁、开始同步 | 有它才算本轮真的跑了 |
| `GetTaskProcess failed: %v, retry it, times:%d` | 任务进度查询失败 | 与 HCI 的交互问题 |

**（二）错误码（`tplmgrd` 段）**

| 错误码 | 含义 | 首查 |
|---|---|---|
| `4020001/2/3` | DB 打开/读/写失败 | 数据库 |
| `4040001` | **`connect to [%v] failed`（cloudmgrd 不可用）** | `cloudmgrd` 存活与 VTP 连通 |
| `4040002` | 响应解析失败 | 版本兼容 / 返回体异常 |
| `4040104` | 模板数超上限 | 清理模板 |
| `4040113` | 多磁盘模板 | 业务约束 |
| `4040114` | 虚拟机未关机 | 先关机 |
| `4040115/21/22` | 链接克隆/完整克隆限制 | 业务约束 |
| `4040130` | 虚拟机丢失（`VM_LOST`） | 先在 HCI 侧恢复 |
| `4040124-129` | 模板忙状态 | 等任务结束 |

**读法**：

- **`4040001` 一定先去 `cloudmgrd`**，`tplmgrd` 侧只能证明"连不上"。
- **`try lock failed` 是常态**，集群里只有一个节点该跑；**不要因为看到它就断定同步坏了**。
- **`4040114`（未关机）是最常见的"用户以为坏了"**：模板关联的虚拟机没关机，操作被业务规则拒绝。

#### 3.4.3 历史案例

| 现象 | 根因（可确证） | 解决方案 | 依据 |
|---|---|---|---|
| 模板列表为空 | `4040001`（适配层服务不可用）：`cloudmgrd` 不可用，cron 拉不到数据 | 先修 `cloudmgrd`（含 VTP 连通），cron 下一轮自动恢复 | `errcode.go:30` `[READ]` |
| 模板列表有但点开报错 | 详情 cron 未跑成功（`CronSyncTplDetail` 拿不到锁或 `cloudmgrd` 失败） | 查详情 cron 的 `try lock failed` / `4040001` | `cron_sync_tpl_detail.go:43-55` `[READ]` |
| 多节点部署时某台模板不更新 | 该节点始终拿不到 Redis 锁（另一节点长期持有，锁 TTL = 周期-1s） | 查 Redis 连通与锁残留；必要时重启该节点 `tplmgrd` | `cron_sync_tpl.go:49` `[READ]` |
| 没有锁日志但模板数据确实变了 | 走的是消息触发路径（`runFlag` + `msgTrigger*`），**该路径不取锁** | 不必怀疑锁失效；看 `msg trigger sync tpl start...`（DEBUG） | `cron_sync_tpl.go:73-88` `[READ]` |
| 模板更新操作被拒 | `4040113` 磁盘数不为一 / `4040114` 非关机状态 / `4040115` 链式虚拟机 / `4040122` 非链式虚拟机 | 按业务约束先满足前置条件 | `errcode.go:49-58` `[READ]` |
| 在 VDC 改模板，HCI 侧没变化 | **架构如此**：同步是 `cloudmgrd → tplmgrd` 单向拉取 | 模板变更要在 HCI/模板权威侧做，或走 `taskd` 的模板任务 | `cron_sync_tpl.go` `[READ]` |

#### 3.4.4 排障指南

**先分"同步问题"与"业务约束问题"。**

| 现象 | 性质 | 首查 |
|---|---|---|
| 列表空/不全 | 同步 | `cloudmgrd` 存活 + `4040001` + cron 锁 |
| 点开报错 | 详情同步 | `CronSyncTplDetail` 的锁与返回 |
| 版本选不到 | 版本同步 | `CronSyncTplVersion` |
| 活动镜像不对 | 活动镜像同步 | `CronSyncActiveImage`（**唯一不收锁的**） |
| 操作被拒（未关机等） | 业务约束 | `4040114` 等码，按约束处理 |
| 创建/导入卡住 | **不是同步** | `taskd` 任务状态 |

其他要点：

1. **四个 cron 分别对应四类症状**，先按症状锁定是哪一个。
2. **`already running`（DEBUG）是正常的"另一节点在跑"，`try lock failed`（WARN）是"拿锁出错"**——两者级别与含义都不同，别混。
3. **`4040001` 的根因在 `cloudmgrd`**，不要在 `tplmgrd` 里深挖。
4. **"VDC 改了模板 HCI 没变"是架构决定**，不是 bug；要向用户解释单向同步。
5. **模板增删改走 `taskd`**，与 cron 无关，别把两类问题混在一起。

---

### 3.5 集群同步

#### 3.5.1 业务数据流

```
（一）节点注册与状态
vdc::cluster-agent 启动 → 连 vdc::cluster-server Controller 8850（TLS）
  → 注册时校验 secret / 版本
        失败：secret invalid, registe refused / agent version dismatch, registe refused
  → 进入状态机：Connecting → NotReady → Ready → Disconnected
        Ready 需能判出角色：DetectBindRole 执行 /sf/sbin/getClusterdInfo
              IsLBEnabled=0        → director（负载均衡关闭，本机收发全包）
              getCurNodeState: 0/2/3 → singlenode / realserver / director
              两个键都读不到         → "cannot detect bind-role: <输出>"

（二）心跳与调度
cluster-agent 定期心跳 → cluster-server
  → 3 次失败后拒绝该节点
  → 仅当角色为 director 才执行调度（scheduler.go:132 非 Director 直接返回）

（三）文件同步（fullsync）
vdc::fullsync sender 每周期
  → listDiffFiles（gRPC 问对端要差分清单）
  → doFullSync（gRPC 触发对端拉取）
vdc::fullsync receiver
  → DiffFrom → rsync --dry-run（opt.Args(fromIP, RemoteToLocal, true)）
  → syncFrom → rsync 实际拉取（Args(..., false)）
  rsync 参数：-rlpgoDcIH，URL rsync://<ip>:8855/rootfs<path>
  → 同步完成执行 operation.yaml 钩子
  → 首发或连续失败 ≥30 次 → 强制全量（checkAndForceSync / shouldForceSync）

（四）IPVS 与多播
vdc::clusterd 维护 IPVS 规则；多播 2 分钟收不到包 → 自重启（exit 1）
vdc::arpnotify 在 Director 上广播 GARP，刷新网关 ARP
```

> **链路**：vdc::cluster-agent（注册 `:8850`/TLS）→ vdc::cluster-server（节点状态机 + Director 调度）；文件：vdc::fullsync sender（gRPC `:8854`）→ receiver（`rsync --dry-run` → `rsync`，`:8855`）→ `operation.yaml` 钩子；网络：vdc::clusterd（IPVS/多播）→ vdc::arpnotify（GARP）

**关键实现点**：

- **角色是四值枚举，不止 Director / RealServer**：`RoleDirector("director")`、`RoleRealServer("realserver")`、`RoleSingleNode("singlenode")`、`RoleUnknown("unknown")`（`legacy_role.go:18-27`）[READ]。**单节点部署是 `singlenode`，不是 `realserver`**；判"两台都是 Director"时要记得 `singlenode` 也是合法态。
- **角色怎么来的：执行脚本读输出，不是自己算**（`legacy_role.go:36-84`）[READ]：
  - `getClusterdInfo` 输出里有 `IsLBEnabled: 0` → **直接判 `director`**（负载均衡关闭时本机收发全包）
  - 否则看 `getCurNodeState` 的值（`ENodeState`，`libclusterd/clusterd.h:225-229`）：

    | 值 | 枚举 | 映射角色 |
    |---|---|---|
    | `0` | `SINGLENODE` | `RoleSingleNode` |
    | `2` | `REALSERVER` | `RoleRealServer` |
    | `3` | `DIRECTOR` | `RoleDirector` |
    | 其他 | — | `RoleUnknown` |

  **`getClusterdInfo` 输出里既没有 `IsLBEnabled` 也没有 `getCurNodeState`，会返回 `cannot detect bind-role: <原始输出>`**——这条错误意味着**脚本本身跑失败或输出格式变了**，不是集群状态问题。
- **只有 Director 做调度**：`doSchedule` 在非 Director 时直接返回。**"调度不生效"第一件事是确认当前节点角色**。
- **差分是 rsync `--dry-run` 算出来的**：`Receiver.DiffFrom` 用 `opt.Args(fromIP, RemoteToLocal, true)`（`receiver.go:92`，`dryRun=true`）跑一次空转，再 `syncFrom` 用 `Args(..., false)` 真拉（`:147`）[READ]。**`sender` 侧只是 gRPC 客户端，不做 rsync**。
- **rsync 参数与端口是固定的**：`-rlpgoDcIH`（`fsync_option.go:179`）、`rsync://%s:%s/rootfs%s`（`:222/:226`）、端口 `8855`（`:24`）[READ]。**防火墙要放 8855，不是只放 8850/8851**。
- **首次同步与连续失败 ≥30 次会强制全量**：`shouldForceSync`（`sender_sync_status.go:40`）只看两件事——目标不在 `firstSync` 里（原因 `first full sync`）或 `failedTimes >= maxFailedTimes`（`= 30`，`:9`/`:52`），命中则 `checkAndForceSync`（`sender.go:227`）打 `%s force full sync: %v` 并 `doFullSync` 空清单[READ]。**看到 `force full sync: first full sync` 是集群刚建立，正常；看到 `force full sync: fail times >= 30` 说明前面已经连错 30 次。**
- **状态机全图**（`entry.go:114-178` 源码注释 + 实现）[READ]：

  | 当前状态 | 条件 | 下一状态 |
  |---|---|---|
  | `Connecting` | 收到心跳 | `NotReady` |
  | `Connecting` | 没收到心跳 `> ConnectTimeout` | `Disconnected` |
  | `NotReady` | 心跳时间异常 | `Disconnected` |
  | `NotReady` | 心跳超时 `> EvictionTimeout` | `Disconnected` |
  | `NotReady` | 心跳正常且 `canReady()` 通过 | `Ready` |
  | `Ready` | 心跳时间异常 | `NotReady` |
  | `Ready` | 心跳超时 `> MonitorGracePeriod` | `NotReady` |
  | `Disconnected` | 节点重新连接 | `Connecting` |

- **三个阈值默认 3 分钟 / 5 分钟 / 40 秒，且都能用命令行参数改**（`entry/options.go:22-32`）[READ]：

  | 参数 | 默认 | 作用 |
  |---|---|---|
  | `ConnectTimeout`（`--node-connect-timeout`） | `3m` | 注册后迟迟没心跳 → `Disconnected` |
  | `EvictionTimeout`（`--node-eviction-timeout`） | `5m` | **从集群里剔除**该节点 |
  | `MonitorGracePeriod`（`--node-monitor-grace-period`） | `40s` | **`Ready` 降级为 `NotReady`**（不剔除） |

  **40 秒与 5 分钟是两个不同层级的降级**：40 秒只是"不再算 Ready"（停止调度），5 分钟才"移出集群"。**日志里的时长是实时打印的**（`connecting timeout(>%v)` / `heartbeat timeout(>%v)`），**看到数字与上表不同，说明有人改过启动参数**，不要按默认值推断。
- **`canReady()` 不通过会打 `can not ready: <原因>` 并停在 `NotReady`**（`entry.go:154-158`）[READ]。**这条日志是"节点活着但不可用"的唯一出口**，比 `Disconnected` 更值得先看。
- **`Ready` 状态超时后，先 `disconnect()` 再降级**（`entry.go:163-169`）；`NotReady` 超时则直接置 `Disconnected`（`:148-152`）。**两条路径对连接的处理不同**。
- **端口是五个，各管一段**：`ControllerPort=8850`、`ManagerPort=8851`、`AgentPort=8852`、`FullSyncPort=8854`、`RsyncPort=8855`（`cluster/pkg/consts/consts.go:7-13`）[READ]。**`8854` 是 fullsync 的 gRPC 口（差分计算/触发），`8855` 才是真正搬文件的 rsync**；只放 8855 能同步但发布命令不通，只放 8854 反过来。
- **`balancer`/`dns`/`tunserver`/`tunclient` 是占位实现**：分别返回 `balancer not implented`、`dns not implented`、`tunnel-server not implented`、`tunnel-client not implented`（拼写错误是原样）[READ]。**看到这些字样是"未实现"，不是"坏了"**。
- **`clusterd` 的退出码只有 `0` 与 `1` 两种，没有 `255`**：`gClusterdExitResult` 只在 `core.cpp:357/1353/1401/1439/1452` 与 `cmodctrl.cpp:2013/2035` 被赋值，全部是 `0` 或 `1`。**`1` = 请求自重启，`0` = 正常退出。**[READ]
- **退出有两条路，副作用完全不同**（`cmodctrl.cpp:1983/2013` 与 `:2019/2035`）[READ]：
  | 函数 | 日志 | 是否执行退出脚本 | 是否重启 ip 服务 |
  |---|---|---|---|
  | `ClusterdExit(code, ...)` | `clusterd exit by itself. exit_code: %d, exit_mesg: %s` | **是**（`DoExtendScriptForExitClusterd`） | **是** |
  | `ClusterdAbort(code, ...)` | `clusterd abort by itself. abort_code: %d, abort_mesg: %s` | **否** | **否** |
  **看到 `exit by itself` 说明网络/ip 服务会被重建一次；看到 `abort by itself` 则不会。** 两者非零都会重启 clusterd。
- **"双 Director 冲突"会自己退出重启**：`heartbeat.cpp:931/938/953` 三处 `ClusterdAbort(1, ...)`，日志 `two director, i am an innormal director, i will exit and restart.` / `two normal director, my priority is low...`[READ]。**集群里出现这条日志 = 两个节点都认为自己该当 Director**，靠优先级（`Priority`/CPU/内存/IP 末位，`heartbeat.cpp:2145`）裁决。**不是崩溃，是自我纠正**。

#### 3.5.2 关键日志

**（一）注册与心跳**

| 日志串 | 含义 | 判读 |
|---|---|---|
| `secret invalid, registe refused` | 注册密钥不匹配 | 节点间 secret 配置 |
| `secret illegal, registe refused` | 注册密钥非法 | 同上 |
| `agent version dismatch, registe refused` | 版本不一致 | 节点版本必须统一 |
| `heartbeat: dial %s error ... retry after 2 second` | 心跳拨号失败 | 网络或对端未起 |
| `connecting timeout(>3m0s)` | 连接超时 | NotReady → Disconnected |
| `heartbeat timeout(>40s)` | 心跳超时 | Ready → NotReady |
| `heartbeat timeout(>5m0s)` | 长心跳超时 | NotReady → Disconnected |
| `last heartbeat time abnormal` | 上次心跳时间异常（时钟跳变） | 查 NTP |
| `can not ready: %v` | 无法进入 Ready（`entry.go:156`） | **角色判不出或依赖服务未就绪**，看冒号后的原因 |
| `state invalid` | 状态非法 | 状态机异常 |

**（二）gRPC 层错误（对应不同责任）**

| gRPC 错误 | 含义 |
|---|---|
| `ResourceExhausted` | Controller 限流（`--controller-limit-per-second`） |
| `PermissionDenied` | 节点未注册或已断开 |
| `NotFound` | 节点不在池中 |

**（三）`clusterd` 与 IPVS**

| 日志串 | 含义 |
|---|---|
| `cannot recv multicast package in 2 minutes` | 多播丢失 → 请求自重启 |
| `threads is hanged up, clusterd want to be restarted` | 线程卡死 → 自重启 |
| `ipvsErrTime more than 10 times, restart clusterd.` | IPVS 持续错误 → 自重启 |
| `ipvs rule count %d, but totalnode is %d` | **规则数与节点数不符 → 重建** |
| `Peer[%s] is not clusterd node.` | 对端不是集群节点 |
| `cluster version [%d] != msg version[%d]` | 集群版本不一致 |
| `failed to load modules` / `dll dlerror` | 模块加载失败（`/sf/lib/clusterd/modules`） |
| `clusterd is disabled, exit!` → 退出 `0` | **正常退出** |
| `clusterd exit by itself. exit_code: %d, exit_mesg: %s` | 走 `ClusterdExit`：**执行退出脚本、重建 ip 服务**，非零则重启 |
| `clusterd abort by itself. abort_code: %d, abort_mesg: %s` | 走 `ClusterdAbort`：**不执行退出脚本**，非零则重启 |
| `clusterd already running, exit now.` | 单实例保护 |

**读法**：

- **`ipvs rule count ≠ (totalnode+1)×base` 会触发重建**，这是自愈机制，不是故障；**但反复重建说明节点数在抖**。
- **`can not ready: <原因>` 是最有价值的失败**：节点还活着但进不了 Ready，冒号后自带原因，直接顺着查。
- **`PermissionDenied` 与 `NotFound` 要分开**：前者是"节点没注册/已断开"，后者是"池里没这个节点"，处理方式不同。
- **退出码只有 `0` 与 `1`**：`1` 是自重启请求（`systemd` 会拉回来），`0` 是正常退出。**没有 `255`**。再区分 `exit by itself`（会重建 ip 服务）与 `abort by itself`（不会）。

#### 3.5.3 关键工具：`fullsync` 的 gRPC 接口

`fullsync` 在 `8854` 上暴露 5 个方法（`cluster/internal/fullsync/api/fullsync.proto:6-19`），**这是判断"同步到底怎么样"最直接的入口**，比翻日志快：

| 方法 | 用途 | 排障用法 |
|---|---|---|
| `Status` | 返回 `role` / `paused` / `failedTimes`（按对端 IP） | **`failedTimes` 就是"连续失败次数"计数器**，达到 30 就触发强制全量 |
| `ListDiffFiles(fromIP)` | 只算差异，不搬文件 | 判断"有没有差异"而不打扰业务 |
| `DoFullSync(fromIP, modify, delete)` | 按给定清单执行同步 | 手工补齐某几台机器 |
| `Pause(durationSeconds)` | 暂停全量同步一段时间 | **升级窗口内暂停，避免同步与升级抢 IO** |
| `Resume()` | 恢复 | 升级完成后立刻恢复 |

```
# 看状态（最快的"同步好没好"判断）
grpcurl -plaintext 127.0.0.1:8854 api.FullSync/Status
#   -> {"role":"Director","paused":false,"failedTimes":{"10.1.2.3":2}}
#      failedTimes 里有哪个对端、值多大，一眼可见

# 只算差异
grpcurl -plaintext 127.0.0.1:8854 api.FullSync/ListDiffFiles -d '{"fromIP":"10.1.2.3"}'

# 升级窗口：暂停 30 分钟
grpcurl -plaintext 127.0.0.1:8854 api.FullSync/Pause -d '{"durationSeconds":1800}'
grpcurl -plaintext 127.0.0.1:8854 api.FullSync/Resume -d '{}'
```

**读法**：

- **`failedTimes` 是唯一能"提前"看出强制全量的信号**：等到日志打出 `force full sync: fail times >= 30` 已经晚了，**`Status` 里值到 20 多时就该介入**。[READ]
- **`Pause` 是可逆的、带时长的**，`durationSeconds` 到期自动恢复。**升级前暂停比事后解释"为什么同步把盘打满"更省事**。[READ]
- **`role` 告诉你这台是不是 Director**：Director 才发起差分，其他节点只接收。**"这台没发起同步"先确认它的 `role`**。[READ]

#### 3.5.4 历史案例

| 现象 | 根因（可确证） | 解决方案 | 依据 |
|---|---|---|---|
| 节点角色识别失败，日志 `cannot detect bind-role: ...` | `DetectBindRole` 执行 `/sf/sbin/getClusterdInfo` 失败，或输出里缺 `IsLBEnabled`/`getCurNodeState` 两个键 | 手工执行 `getClusterdInfo` 看输出；查 `clusterd` 是否在跑 | `legacy_role.go:36-84` `[READ]` |
| 单节点部署被判成异常角色 | 单节点合法角色是 `singlenode` | 确认 `getCurNodeState` 输出 `0` | `legacy_role.go:22`、`clusterd.h:225` `[READ]` |
| 新节点加入被拒 | `secret invalid, registe refused`（`nodemgr.go:267`）/ `agent version dismatch, registe refused`（`:275`） | 统一 secret 与版本 | `nodemgr.go:267/275` `[READ]` |
| 配置/文件不同步 | `fullsync` 的 rsync 不通（**8855 未放通**，或 8854 gRPC 不通导致连清单都发不过来） | 先 `grpcurl -plaintext 127.0.0.1:8854 api.FullSync/Status` 看 `failedTimes`；再测 8855 | `fsync_option.go:24`、`fullsync.proto:17` `[READ]` |
| 同步量突然很大 | 日志 `force full sync: fail times >= 30`——连续失败 30 次触发强制全量 | 先修失败原因（rsync/8855），全量完成后自动恢复增量 | `sender_sync_status.go:9/52`、`sender.go:227-235` `[READ]` |
| 新集群首次同步特别慢 | 日志 `force full sync: first full sync`——该目标首次同步必然全量 | **设计如此**，等它跑完 | `sender_sync_status.go:43-49` `[READ]` |
| `clusterd` 反复重启 | `cannot recv multicast package in 2 minutes` / `ipvsErrTime more than 10 times`——都是 `gClusterdExitResult=1` 自重启 | 查多播（`mcast_cli`/`mcast_srv`）与 IPVS 规则 | `core.cpp:1451`、`heartbeat.cpp:3192` `[READ]` |
| 两个节点抢 Director，`clusterd` 反复起停 | `ClusterdAbort(1)` 的 `two director, i am an innormal director, i will exit and restart.` | 属优先级裁决过程；确认节点 `Priority` 配置与两节点互相可达 | `heartbeat.cpp:931-958/2145` `[READ]` |
| 调度不生效 | 当前节点不是 Director（`scheduler.go:132` 直接返回） | 确认角色；Director 才调度 | `scheduler.go:121-133` `[READ]` |

#### 3.5.5 排障指南

**按"哪一层不同步"分流。**

| 现象 | 层 | 首查 |
|---|---|---|
| 节点进不了集群 | 注册 | `secret`、版本、8850 连通 |
| 节点进集群但不能服务 | 角色/状态 | `can not ready: <原因>`（`entry.go:156`） |
| 配置文件不一致 | 文件同步 | `fullsync` + 8855 + `api.FullSync/Status` |
| 调度分布不对 | 调度 | 当前节点是否 Director |
| IPVS 规则异常 | 网络层 | `ipvsadm -ln` 与 `ipvs rule count` 日志 |
| 网关 ARP 不更新 | GARP | `arpnotify` 三前置 |

其他要点：

1. **五个端口职责不同**：`8850` Controller(TLS)、`8851` Manager(仅回环)、`8852` Agent(agent 侧监听)、`8854` fullsync gRPC、`8855` rsync。排障前先确认放通的是哪一个——**跨节点至少要 8850 + 8854 + 8855**。
2. **`clusterd` 只有 `exit 0`（正常）与 `exit 1`（自重启），没有 `255`**；再细分看是 `exit by itself`（执行退出脚本、重建 ip 服务）还是 `abort by itself`（不执行）。
3. **`balancer`/`dns`/`tunserver`/`tunclient` 的 "not implented" 是占位实现**，不要当故障修。
4. **`PermissionDenied` vs `NotFound`**：前者查注册状态，后者查节点池。
5. **强制全量是自愈手段**：`force full sync: first full sync` 属正常首同步，`force full sync: fail times >= 30` 才要去找它前面那 30 次失败。

---

### 3.6 AD 域用户登录

#### 3.6.1 业务数据流

```
（一）终端侧发起（VDC 下发 AD 认证参数）
终端请求登录页 → vdc::mod_twf_cluster login_auth_servlet.c
  → set_auth_server（:392）：rdb_get_authserv_list 取认证服务器列表 → 转 JSON → 转义
      → 模板变量 AD_SERVER（:442-448）；取不到时走 AlarmLog 分支
  → set_domain_sso_data（:612）：读配置 DomainSSO.EnableDomainServer
      → 模板变量 DomainSSOEnable（原样下发 "0"/"1"，:616-618）
      → 仅当 enable==1 才拼 sangfor<gwid>.<ServerDomainName> 写 DomainSSOUrl（:630-632）
      → 否则 DomainSSOUrl 置空串（:635-636）
  → 终端据 DomainSSOEnable + AD_SERVER 决定是否显示域 SSO 入口 / 跳转 AD 认证

（二）VDC 侧的 AD/LDAP 连接与测试（配置与管理）
管理员在控制台配置 AD/LDAP → vdc::cgi_system
  → SYSLdap.cpp LdapTest（:284）→ LDAPControl.CheckUserByName
        OpenAndBind（管理员绑定）
        → GetDNbyName（按 UserRoot/UserFilter 搜用户 DN）
        → 用该 DN + 用户密码重新 Bind（验证用户凭据）
  → 返回 lp_* 错误码（全表见下方）

（三）运维侧直连探测（排障用）
vdc::userd 的 ldaputil CLI（userd/cmd/ldaputil/main.go:29）
  → auth / query / userinfo / test / list / info 六个子命令
  → 读 svpnauthsvr（认证服务器表）与 svpnauthsvr_addr（地址表）
  → isMicrosoftAD（ldap_conn.go:143）探测 vendorname/vendorversion 等属性判定是否 AD
  → LdapType==1 时走 LDAPS

（四）Kerberos 单点登录（Web SSO）
浏览器携 Negotiate 票据 → Apache mod_auth_kerb.so
  → ap_hook_check_user_id 挂 kerb_authenticate_user（mod_auth_kerb.c:1577/1826）
  → gss_accept_sec_context 校验；日志 tag MOD_KRBSSO
  → KDC 地址来自系统 krb5.conf（源码不硬编码端口）
```

**`lp_retcode` 全表（`cgi_system/LDAPControl.h:64-88`，`0`–`20` 共 21 项）[READ]**——AD 排障的第一张对照表：

| 值 | 枚举 | 判读 |
|---|---|---|
| `0` | `lp_Success` | 成功 |
| `1` | `lp_Open_Failed` | **连不上 AD**（IP/端口/防火墙） |
| `2` | `lp_Bind_Failed` | 管理员账号密码错 |
| `3` | `lp_GetDN_ReOpen_Failed` | 搜 DN 时重连失败 |
| `4` | `lp_GetDN_ReBind_Failed` | 搜 DN 时重绑失败 |
| `5` | `lp_SearchDN_TimeOut` | 搜 DN 超时（**AD 慢或过滤条件太宽**） |
| `6` | `lp_SearchDN_Faild` | 搜 DN 失败（**`UserRoot`/`UserFilter` 配错**） |
| `7` | `lp_GetUser_ReOpen_Failed` | 查用户时重连失败 |
| `8` | `lp_GetUser_ReBind_Failed` | 查用户时重绑失败 |
| `9` | `lp_GetUser_TimeOut` | 查用户超时 |
| `10` | `lp_GetUser_Failed` | 查用户失败 |
| `11` | `lp_PassWord_Error` | **用户密码错** |
| `12` | `lp_User_Not_Exist` | 用户不存在（不在搜索子树内） |
| `13` | `lp_Check_User_Failed` | 用户校验失败 |
| `14` | `lp_User_Account_Disable` | **AD 账户被禁用** |
| `15` | `lp_Login_Expiration_Time` | **登录时段受限**（AD 的 logon hours） |
| `16` | `lp_PassWord_Empty` | 密码为空 |
| `17` | `lp_Check_UserDN_Failed` | 用户 DN 校验失败 |
| `18` | `lp_ChcekUser_Open_Failed` | 校验用户时连不上（源码拼写 `Chcek`） |
| `19` | `lp_SearchDN_Faild_Not_Find` | **在 `UserRoot`/`UserFilter` 下搜不到该用户 DN** |
| `20` | `lp_Server_Is_Disable` | **VDC 侧该认证服务器被禁用** |

> **`1` 与 `2` 的区分决定方向**：`1` 是**网络/端口**问题，`2` 是**凭据**问题。两者都表现为"所有人都登不上"，但一个是放通端口、一个是改密码，**不要混着试**。
>
> **`12` 与 `14` 都是"用户登不上但密码没错"**：`12` 是**搜索范围没覆盖**（`UserRoot` 选错子树），`14` 是**AD 侧账号状态**。**先 `ldaputil userinfo` 看能不能查到这个人**——查得到就是 `14`，查不到就是 `12`。[READ]
> **链路**：终端 → vdc::login_auth_servlet（下发 `AD_SERVER` / `DomainSSOUrl`）→ 终端跳转 AD；管理面：vdc::cgi_system（`LdapTest` → `CheckUserByName` → `OpenAndBind` → `GetDNbyName` → 用户 Bind）；排障面：vdc::userd `ldaputil`（读 `svpnauthsvr`/`svpnauthsvr_addr`，`isMicrosoftAD` 判 AD）；Web SSO：浏览器 → Apache `mod_auth_kerb`（`kerb_authenticate_user`）

**关键实现点**：

- **VDC 不做 AD 密码校验，只做三件事**：下发认证服务器参数、配置期测试连通、Kerberos 票据校验。**"AD 密码错"的判定在 AD 服务器侧，不在 VDC**。
- **`AD_SERVER` 是下发给终端的变量名**（`login_auth_servlet.c:447`），不是 VDC 自己去连 AD。**抓 HTTP 响应能看到这个变量，它是"AD 是否配置生效"的直接证据**。
- **域 SSO 入口由两个变量共同决定**：`DomainSSOEnable`（配置 `DomainSSO.EnableDomainServer` 原样下发）与 `DomainSSOUrl`（`sangfor<gwid>.<ServerDomainName>`，`login_auth_servlet.c:616-632`）[READ]。**`EnableDomainServer=0` 时 `DomainSSOUrl` 是空串**——"登录页没有域 SSO 入口"先看这两个配置项，而不是先查 AD 连通性。
- **`gwid` 拼进 URL 里**：`snprintf(..., "sangfor%s.%s", g_gwid_local, ServerDomainName)`。**`gwid` 与域名任一为空/异常，拼出的 URL 都不可解析**——客户端 DNS 解析失败会表现为"域 SSO 点了没反应"。[READ]
- **LDAP 测试是"三次 Bind"**：管理员 Bind → 搜 DN → 用用户 DN + 用户密码再 Bind。**`lp_Bind_Failed(2)` 是管理员凭据错，`lp_SearchDN_Faild_Not_Find(19)` 是用户在 `UserRoot/UserFilter` 下找不到**，两者责任不同。[READ]
- **`isMicrosoftAD` 是靠目录属性猜的**：探测 `vendorname`/`vendorversion`/`isGlobalCatalogReady`/`forestFunctionality` 四个属性（`ldap_conn.go:143-145`，取值分支 `:169-175`）[READ]。**AD 与 OpenLDAP 的行为差异由它分流；探测不到这四个属性会被判成非 AD**，后续查询方式随之不同。
- **`LdapType==1` 才走 LDAPS**。**"连不上 AD"先确认端口与 LDAP/LDAPS 是否匹配**（389 vs 636）。
- **`mod_auth_kerb` 是 Web SSO，不是终端登录**：它作用于浏览器访问，靠 Apache 钩子；**函数名是 `kerb_authenticate_user`，`check_user_id` 只是钩子名**[READ]。
- **KDC 端口不在源码里**：地址与端口来自系统 `krb5.conf`。**"Kerberos 失败"必须先看 `krb5.conf`，源码里查不到端口**[READ]。
- **`dcagent` 与 AD 认证无关**：它只是把登录记录上报到数据中心（HTTPS POST）。**看到 `dcagent` 报错不要往 AD 认证上想**。

#### 3.6.2 关键日志

**（一）LDAP 错误码（`cgi_system` 的 `lp_*`）**

| 码 | 名称 | 含义 | 责任方 |
|---|---|---|---|
| `1` | `lp_Open_Failed` | 连不上 LDAP/AD | 网络/地址/端口 |
| `2` | `lp_Bind_Failed` | 管理员凭据错 | **配置的管理员账号密码** |
| `5` | `lp_SearchDN_TimeOut` | 搜 DN 超时 | 目录性能/网络 |
| `9` | `lp_GetUser_TimeOut` | 取用户超时 | 同上 |
| `12` | `lp_User_Not_Exist` | 用户不存在 | 用户/搜索基准 |
| `19` | `lp_SearchDN_Faild_Not_Find` | 在 `UserRoot/UserFilter` 下找不到 | **搜索基准配置** |

**（二）Kerberos（Apache ErrorLog，tag `MOD_KRBSSO`）**

| 日志串 | 含义 |
|---|---|
| `gss_accept_sec_context() failed` | 票据校验失败（时间偏差/SPN/密钥表） |
| `gss_acquire_cred() failed` | 拿不到凭据（keytab 问题） |
| `gss_import_name() failed` | SPN 构造失败（`HTTP/host@REALM`） |
| NTLM token 警告 | 客户端给了 NTLM 而非 Kerberos |

**（三）`ldaputil` 的实践用法**

```
ldaputil test     ${ldap_name}                  # 只测连通与 Bind
ldaputil auth     ${ldap_name} ${user} ${pass}  # 验证某个用户凭据
ldaputil userinfo ${ldap_name} ${user}          # 取用户属性（确认搜索基准）
ldaputil query    ${ldap_name} ${search}        # 自定义过滤条件检索
ldaputil list     [search]                      # 列出已配置的认证服务器
ldaputil info     ${name}                       # 显示某认证服务器的配置

全局参数：--dbName（默认 db_console）、--dbDriverType（opengauss|sqlite）、
          --dbPath（sqlite 默认 /sf/mfs/data/db/sqlite3/sslvpn.sq3）
          --ldapPass="<明文管理员密码>"
```

> **`--ldapPass` 是排障的关键开关**：不给它时，工具用 `SslSecurityDecryptSalt2` 解库里存的密文（`auth.go:55-59`）；给明文则**直接覆盖库里的值**。**所以"`lp_Bind_Failed` 到底是库中密文解错了，还是 AD 真的拒绝"，用 `--ldapPass` 传明文一试即可分离**。[READ]
>
> **子命令定义分散在各文件**（`auth.go:18`、`test_connect.go:16`、`userinfo.go:16`、`query.go:16`、`list.go:19`、`info.go:16`），由包级 `init()` 注册到 `rootCmd`；`main.go` 本身只有日志与 DB 初始化。[READ]

**读法**：

- **`lp_Bind_Failed(2)` 一定先查配置里的管理员账号**，不要怀疑用户。
- **`lp_SearchDN_Faild_Not_Find(19)` 是 `UserRoot`/`UserFilter` 配错**，用 `ldaputil userinfo` 确认实际 DN。
- **Kerberos 失败优先查时间偏差**——这是最高频原因，`gss_accept_sec_context() failed` 在时间差超过默认容忍（通常 5 分钟）时必然出现。
- **`ldaputil` 是绕开界面直接验证的最佳工具**，能立刻区分"AD 本身有问题"与"VDC 配置有问题"。

#### 3.6.3 历史案例

| 现象 | 根因（可确证） | 解决方案 | 依据 |
|---|---|---|---|
| AD 用户全部登录失败，`lp_Open_Failed(1)` | VDC 到 AD 的 389/636 不通 | 放通端口；确认 `LdapType` 与实际端口匹配（389=LDAP，636=LDAPS） | `LDAPControl.h:64-84` `[READ]` |
| 某用户登录失败，其他人正常，`lp_User_Not_Exist(12)` | 该用户不在 `UserRoot` 指定的子树内 | 调整 `UserRoot`/`UserFilter`，用 `ldaputil userinfo` 核实 DN | `LDAPControl.h:78` `[READ]` |
| 所有用户报 `lp_Bind_Failed(2)` | 配置的 AD 管理员账号密码过期/被改 | 更新 VDC 侧保存的管理员凭据；用 `ldaputil test --ldapPass=<明文>` 复核 | `LDAPControl.h:68` `[READ]` |
| 用户密码正确仍报 `lp_PassWord_Error(11)` | 用户侧密码输错或账户被禁用前的判定次序 | 先 `ldaputil auth` 用同一密码验证；再看 `lp_User_Account_Disable(14)` | `LDAPControl.h:77/80` `[READ]` |
| Web SSO 提示票据无效 | `gss_accept_sec_context() failed`：客户端与 KDC 时间偏差 | 校时（两端 NTP）；核对 keytab 与 SPN `HTTP/host@REALM` | `mod_auth_kerb` 第三方库，**本仓无源码**，按 KB `[KB]` |
| 终端登录页没有域 SSO 入口 | `DomainSSO.EnableDomainServer != 1`，或 `DomainSSOUrl` 为空串 | 抓登录页响应看 `DomainSSOEnable`/`DomainSSOUrl`；检查 `ServerDomainName` 与 `gwid` | `login_auth_servlet.c:612-638` `[READ]` |
| 域 SSO 入口在但点了不跳转 | 拼出的 `sangfor<gwid>.<域名>` 无法解析（gwid 或 `ServerDomainName` 异常） | 手工 `nslookup` 该 URL；核对 `DomainSSO.ServerDomainName` | `login_auth_servlet.c:630-632` `[READ]` |

#### 3.6.4 排障指南

**先确定"是 AD 侧、VDC 配置侧，还是终端侧"。**

| 现象 | 判定 | 首查 |
|---|---|---|
| 终端登录页没有域 SSO 入口 | 下发 | 登录页响应里的 `AD_SERVER`/`DomainSSOUrl` |
| 有入口但认证失败，报 LDAP 码 | VDC↔AD | `ldaputil test` / 对应 `lp_*` 码 |
| 只有部分用户失败 | 搜索基准 | `UserRoot`/`UserFilter`，`ldaputil userinfo` |
| 浏览器 SSO 失败 | Kerberos | 时间偏差 → keytab → SPN |
| AD 里改了密码仍失败 | **缓存/会话** | VDC 侧会话（§3.7），不是 AD |

其他要点：

1. **VDC 不校验 AD 密码**，认证结论由 AD 给出；VDC 只负责下发参数与测试连通。
2. **`ldaputil` 是首选工具**，六个子命令能覆盖绝大多数判断；**配合 `--ldapPass` 传明文可以立刻分离"库里密文错"与"AD 拒绝"**。
3. **`LdapType` 与端口必须匹配**（389/636），这是 `lp_Open_Failed` 的高频原因。
4. **Kerberos 问题先查时间**，再查 keytab 与 SPN。
5. **`dcagent` 报错与 AD 认证无关**，它是数据上报。

---

### 3.7 终端用户登录与桌面分配

#### 3.7.1 业务数据流

```
终端/客户端携凭据 → vdc::boa → CGI 登录接口
  → vdc::userd Authenticate（internal/logic/auth/auth_authenticate.go:15）
        → 取分布式锁 userd.auth.lock.<userName>（锁 1 分钟，:16-21；键格式见 auth_login.go:33-35）
              拿不到 → The user '%s' is logging or authenticating in
        → SessRepo.Get(sessionID)（:23-26）
        → authenticatePreCheck（:42-62）：
              sess.OnlyAuthenticated 已为真 → "illegal authenticate request"（SessionAlreadyAuthenticate）
        → doAuthenticate（:66+）：
              HasLogin=false、OnlyAuthenticated=true、LoginAt/UpdatedAt 置当前时间
              同一用户已有旧 token → 先 DeleteOnlyAuthenticated 删旧（:76-84）
        → 日志 "[<user>] authenticate success: <session>"（:36）
  → 认证通过后申请授权 → vdc::userd Login（auth_login.go:37）
        → 同一把锁 userd.auth.lock.<userName>（:39-44）
              拿不到 → The user '%s' is logging in
        → 校验会话/许可（KeepAlive license）
        → 落 license token
  → 申请桌面 → vdc::userd → vdc::desktopd（gRPC 127.0.0.1:61020）
        → Allocate（allocator_alloc.go:41）→ AllocOne 选一台
              成功 → 返回
              失败分三种走向（:44-86）：
                a. 不是"无资源"类错误 → 立即 handleAllocateError 返回
                b. "无资源"类（pool/balancer 的 ErrNoAvailableResource）
                   → Reload 重载该桌面池（日志 reload [%v] desktop from set[%s] success）
                   → 重载后仍无 → ErrAllocate(3040100) + ErrNoAvailableDesktop 文案
                c. 池模式（ResourceTypeDesktopPoolmode）且存在弹性开关机任务
                   → waitAndRetryAllocate：每 5 s 重试，最多 6 次（config.go:62-63）
                        等待期间日志 Attempt %d/%d: Allocate waiting for poolmode flexible power task
        → 建立用户-桌面绑定
  → 返回连接信息 → 终端直连虚拟机
```

> **链路**：终端 → vdc::boa/CGI → vdc::userd（`Authenticate` → `Login`）→ vdc::desktopd（`Allocate`）→ 绑定用户与桌面 → 终端直连虚拟机

**关键实现点**：

- **`userd` 管"会话与授权"，不管密码**：密码在 CGI 侧校验（§3.1 管理员、§3.6 AD）。**`userd` 报错几乎都是"会话/许可/重复登录"，不是"密码错"**。
- **`Authenticate` 与 `Login` 是两步，不可合并**：`Authenticate` 只把会话标成"仅完成认证"（`OnlyAuthenticated=true`、`HasLogin=false`，`auth_authenticate.go:66-73`），`Login` 才申请授权。**"认证过了但拿不到桌面"卡在 `Login` 或 `desktopd`**。
- **"仅认证"状态有独立超时，默认 1800 秒**：`only-authenticated-session-timeout-in-seconds`（默认 `1800`，`config.go:45`）；空闲超过该值时会被 `ExpireProcessor` 清理，日志 `only-authenticated-session has expired (30m0s)`（`process_expire.go:155-158`）[READ]。**认证完磨蹭太久再点连接，会拿到"会话不存在/已过期"——不是认证失败**。
- **同一用户只能有一个"仅认证"token**：新的 `Authenticate` 会先删掉旧的那条（`auth_authenticate.go:76-84`，redis hash `UserOnlyAuthenticatedRedisKey`）[READ]。**在多台终端上先后做认证，前一个会话会被顶掉**——这才是"我在另一台设备上试过之后就登不上了"的真实机制。
- **锁的粒度是用户名**：`userd.auth.lock.<userName>`，同一用户并发登录必然有一个失败并报 `The user '%s' is logging or authenticating in`。**这是防并发保护，不是故障**。
- **`desktopd` 的错误要看清是谁的问题**：`ErrNoAvailableDesktop` 是**资源不足**（池里没空闲机）、`ErrUserAlreadyBind`/`ErrDesktopAlreadyInUse`/`ErrRelationNotUniqe(3040101)` 是**绑定关系冲突**、`ErrFlexiblePowerConflict` 是**等弹性开机**、`ErrDesktopLocked(3040103)` 是**桌面被锁**、`ErrApplyLicense(3040102)` 是**许可**、`ErrAllocate(3040100)` 是**分配失败总出口**。根因完全不同（`errcode.go:12-15`）[READ]。
- **分配失败会自动重载桌面池，但只对"无资源"生效**：`isNoResourceError` 只认 `pool.ErrNoAvailableResource` / `balancer.ErrNoAvailableResource`（`allocator_alloc.go:88-94`），命中才 `Reload` 重新拉一次池子（`:50-67`）。**其他错误不重载**——"扩容后马上能分到"就是走了这条。[READ]
- **`ErrAllocate(3040100)` 有多个来源，文案才是关键**：`ErrNoAvailableDesktop` 文案是"无空闲桌面可供分配"，`try reload failed` / 超时也都会落到 3040100。**只看码无法区分，必须读 summary**。
- **池模式的等待是"5 秒 × 6 次 = 30 秒"**：`alloc-retry-interval-on-pool-flexible-task = 5s`、`alloc-retry-times-on-pool-flexible-task = 6`（`config.go:62-63`）[READ]。**超过约 30 秒还拿不到桌面，说明弹性开机任务本身没完成**，别继续等。
- **`ErrFlexiblePowerConflict` 有明确日志**：`Attempt %d/%d: Allocate waiting for poolmode flexible power task`（`allocator_alloc.go:96-99`），redis key 形如 `desktopd.lock.poolmode-flexible-power.<setID>`（`key.go:8`）[READ]。**"分配慢"先看这条**，它在等开机任务完成。
- **`desktopd` 依赖全部上游**：`vmmgrd`/`userd`/`cloudmgrd`/`tplmgrd`/`dfwmgrd`/`appstackmgrd`/`opengauss`/`redis` 任一 `Dial` 失败即退出（`app.go:105-155`）[READ]。**"desktopd 挂了"要往上游找**。
- **超时的统一表现是 `ErrAllocate(3040100)`**：`context.DeadlineExceeded`/`Canceled` 都映射到这里。**看到 3040100 要查慢在哪一步，而不是查"分配逻辑"**。

#### 3.7.2 关键日志

**（一）`userd`**

| 日志串 | 含义 | 判读 |
|---|---|---|
| `login success` | 授权成功 | 正常 |
| `illegal login request` | 非法请求 | 参数/会话异常 |
| `The user '%s' is already logged in` | 已登录 | 单点登录约束 |
| `The user '%s' is logging in` | 正在登录 | 并发锁 |
| `The user '%s' is logging or authenticating in` | 并发（认证态） | 正常保护 |
| `KeepAlive license failed` | 许可续期失败 | 许可服务 |
| `session has expired` / `pre-session has expired` | 会话过期 | 会话生命周期 |
| `only-authenticated-session has expired (30m0s)` | **认证完成但没在 1800 秒内申请授权**，仅认证会话被清理 | 让终端重新走一次登录；不是密码问题 |
| `[%s] authenticate success: %+v` | 认证通过、会话已标 `OnlyAuthenticated` | 只到"认证完"，还没授权 |
| `license token has expired, and re-apply failed` | 许可 token 过期且无法重申请 | 许可 |
| `notify desktopd: call Notify failed` | 通知 `desktopd` 失败 | `desktopd` 存活 |
| `waiting for task done failed: Timeout` | 等任务超时 | 下游卡住 |

**（二）`desktopd`**

| 日志/码 | 含义 |
|---|---|
| `ErrNoAvailableDesktop` | 无可用桌面（资源不足） |
| `ErrUserAlreadyBind` | 用户已绑定其它桌面 |
| `ErrDesktopAlreadyInUse` | 桌面已被占用 |
| `ErrRelationNotUniqe` | 绑定关系不唯一 |
| `ErrApplyLicense(3040102)` | 许可申请失败 |
| `ErrRelationNotUniqe(3040101)` | 用户-桌面关联关系不唯一 |
| `ErrDesktopLocked(3040103)` | 桌面已被锁定 |
| `ErrAllocate(3040100)` | 分配失败总出口（超时/无资源/reload 失败都落这里，**看 summary 区分**） |
| `reload [%v] desktop from set[%s] success` | **无资源后自动重载桌面池**，重载拿到资源就能分到 |
| `Attempt %d/%d: Allocate waiting for poolmode flexible power task` | 等池模式弹性开机 |
| `desktop(%s) already shutdown, try start...` | 连接时发现已关机，自动尝试开机 |
| `desktop update cpuid failed` | CPUID 更新失败 |
| `ExistNotIdlePersonalDisk` | 个人盘非空闲（"目标对象当前状态不允许操作"） |
| `opengauss get db failed` | 数据库不可用 |

**读法**：

- **`ErrAllocate(3040100)` 是"分配失败"的统一出口**，超时、无资源、reload 失败都落这里；**必须读 summary 文案**才能知道是哪一类。
- **`reload ... success` 出现且随后分配成功，属自愈**；出现后仍失败才是真的没资源。
- **`Attempt %d/%d: Allocate waiting for` 说明它在等开机**，不是分配逻辑错。
- **`desktop(...) already shutdown, try start...` 是自动补救**，之后若能起来就不算故障。
- **`ExistNotIdlePersonalDisk` 是个人盘状态问题**，不是桌面分配问题。

#### 3.7.3 历史案例

| 现象 | 根因（可确证） | 解决方案 | 依据 |
|---|---|---|---|
| 用户登录报"无可用桌面" | `ErrNoAvailableDesktop`：文案「用户关联的资源或区域内无空闲桌面可供分配」（`allocator_alloc.go:25-28`） | 扩容池 / 检查是否有虚拟机卡在异常态（§3.2） | `allocator_alloc.go:25-28` `[READ]` |
| 分配很慢但最终成功 | `ErrFlexiblePowerConflict`：等池模式弹性开机任务，**5 s×6 次** | 查开机任务是否卡住；必要时清 `desktopd.lock.poolmode-flexible-power.<setID>` | `allocator_alloc.go:96-99`、`config.go:62-63`、`key.go:8` `[READ]` |
| 扩容后重试立刻就能分到 | 首次分配走了"无资源→Reload 桌面池→再分配" | 属自愈路径；根因是**池子缓存未刷新** | `allocator_alloc.go:50-67/88-94` `[READ]` |
| 等了 30 秒以上仍然无桌面 | 弹性开机任务在 30 秒（5 s×6）内没完成 | 查 `poolmode-flexible-power-task` 日志与虚拟机能否真正开机（§3.2） | `config.go:62-63`、`desktop.go:144` `[READ]` |
| 同一用户重复登录，一个失败 | 用户名级分布式锁（`userd.auth.lock.<userName>`，锁 1 分钟） | 属并发保护；等前一个完成 | `auth_authenticate.go:16-21`、`auth_login.go:33-35` `[READ]` |
| 在某台设备认证过后，另一台就登不上 | 新的 `Authenticate` 会删掉该用户旧的"仅认证"token | 属单 token 约束；确认是否多端同时操作 | `auth_authenticate.go:76-84` `[READ]` |
| 认证通过后隔了一会儿再连接，报会话不存在 | 仅认证会话超时（默认 1800 s）被清理 | 重新登录；如需更长可调 `only-authenticated-session-timeout-in-seconds` | `config.go:45`、`process_expire.go:155-158` `[READ]` |
| 认证通过但拿不到桌面 | 卡在 `Login`（授权/许可）或 `desktopd` | 按顺序查：`The user '%s' is logging in` → `KeepAlive license failed` → `desktopd` 日志 | `auth_login.go:37-44` `[READ]` |
| 所有用户都分不到桌面 | `desktopd` 因上游 `Dial` 失败而起不来 | 逐个确认 7 个上游：`vmmgrd` / `userd` / `cloudmgrd.vtpmgr` / `cloudmgrd.vtp` / `tplmgrd` / `dfwmgrd` / `appstackmgrd`，外加 `opengauss` 与 `redis` | `app.go:105-155` `[READ]` |
| 连接时提示已关机 | `desktop(%s) already shutdown, try start...`（`desktop_connector.go:62`，INFO） | 自动开机；反复出现说明虚拟机被反复关机/还原 | `desktop_connector.go:62` `[READ]` |

#### 3.7.4 排障指南

**按"认证 / 授权 / 分配 / 连接"四段定位。**

| 阶段 | 现象 | 首查 |
|---|---|---|
| 认证 | 密码错、AD 拒绝 | CGI 侧（§3.1 / §3.6），**不在 `userd`** |
| 授权 | `Authenticate` 通过但 `Login` 失败 | `KeepAlive license failed`、许可服务 |
| 分配 | `ErrNoAvailableDesktop` / `ErrFlexiblePowerConflict` | 池容量、开机任务、弹性开机锁 |
| 连接 | 连不上虚拟机 | 虚拟机状态（§3.2）+ `desktop already shutdown` |

其他要点：

1. **`userd` 不校验密码**，报"密码错"要去 CGI/AD 侧。
2. **`Authenticate` 与 `Login` 分开**，卡在哪一步决定查什么。
3. **并发登录失败是保护机制**，不要当缺陷；`Authenticate` 与 `Login` 共用同一把用户名锁（各持 1 分钟）。
4. **`ErrAllocate(3040100)` 只是"分配失败"的统一出口**，必须读 summary 区分"无资源/超时/reload 失败"。
5. **`desktopd` 起不来先查上游八个依赖**，不要只重启 `desktopd`。

---

### 3.8 VDC 虚拟机课表切换（vdc-course）

> **节号说明**：本节插在原有"附 3.8 速查"之前，原速查顺延为 3.9。

#### 3.8.1 业务数据流

课表由控制台「行业应用 → 课表管理」（`svpn/coursemgt/svpnCoursetable.php`）配置，落 `educoursetable` / `educoursetable_plan` / `educoursetable_course` 三张表，**`ctype=1` 自由课表、`ctype=0` 计划课表**。保存后 PHP `touch /etc/sinfor/ssl/coursetable.conf`，`edu_coursed` 据此重载。

```
（一）自由课表 —— 教师手动切换
教师机 ▶ vdc::CourseManager 点"切换课程"
  → POST ▶ vdc::mod_twf `/por/update_session.csp?action=changeRc`（edu_chagrc_service）
        → edu_pre_check_action：devrole 必须是 TEACHER_DEVROLE
              不是 → Result=0xB0「机器类型错误，需要使用教师机登录」
        → check_cluster_real_server()：集群且本机非 Director
              → 转交 ▶ vdc::clusterd 由 RealServer 执行（本机不执行、不记下发日志）
        → edu_course_notify_wakeup(FREE_BEG, hardsn, id)
              → AF_UNIX SOCK_DGRAM 发到 /etc/runtime/edu_coursed/edu_domain
  → ▶ vdc::edu_coursed 收 EDU_WAKER_MSG_FREE_BEG（id<0）/ FREE_END（id>0）
        → 从课表取本节课 rcId
        → 逐个终端下发 ▶ vdc::tcmgrutil setting -o -r <rcid> -c chgrc -k <hardsn>
              TCMG_SETTING_OPT_CHGRC；每批 MAX_TC_COUNT_PER_CMD=10 台；跳过教师机
        → ▶ vdc::tcmgrd 经 TCCM 下行 TCMG_SPECIFIC_CMD（12）
  → 终端 Agent 收命令 → 注销 → 重登 → 自动打开新课程资源

（二）计划课表 —— 到点自动切换
▶ vdc::edu_coursed 启动（systemd 单元 sangfor-edu_coursed，由 shm-lanucher 托管）
  → edu_plan_course_queue_init（edu_coursed.cpp:2184-2215）
        → rdb_get_coursetable_time 取课时表
        → 建"秒级时间轮队列"，每个课时一个触发点
        → 课表变化 → edu_plan_course_queue_update 重建队列
  → 到点 → EDU_WAKER_MSG_PLAN_CHR → 走与自由课表相同的下发链
  → EDU_PRE_CHGRC_TIME = 60 秒：提前 1 分钟先发一次预通知
  → 终端 Agent → 注销 → 重登 → 打开新课程资源
```

> **链路**：vdc::CourseManager（教师机）→ vdc::mod_twf（`/por/update_session.csp?action=changeRc`，`edu_chagrc_service`）→ vdc::edu_coursed（`FREE_BEG`/`PLAN_CHR` 唤醒）→ vdc::tcmgrutil（`-c chgrc -r <rcid> -k <hardsn>`，每批 10 台，跳过教师机）→ vdc::tcmgrd（TCCM 下行 `TCMG_SPECIFIC_CMD`）→ 终端

#### 3.8.2 业务关键日志

| 日志串 | 出处 | 含义 |
|---|---|---|
| `edu_chagrc_service, twfid: %s, rcid: %s`（InfoLog） | `edu_conf_resource.c` `edu_chagrc_service` | 收到切课请求的入口行 |
| `the query is from client` / `the query is from clusterd` | 同上 | `InfoLog`，区分请求来源（客户端直连 / 集群同步） |
| `edu changerc from client sn:%s ct_id:%d rcid: %d, grp_id: %d` | 同上 | 真正的切课请求内容（sn / 课表 id / 资源 id / 终端组） |
| `edu_pre_check_action fail, ret: %d` | 同上 | 前置校验失败，`ret` 即 `0xA*`/`0xB*` 错误码 |
| `rcid is NULL!` / `can't get p_sn!` / `can't get twfid!` | 同上 | 参数缺失（AlarmLog/ErrLog） |
| 返回 `0xB0` | `edu_pre_check_action` | 不是教师机，拒绝 |
| 返回 `0xA5` | `edu_pre_check_action` | 当前账号无教师权限 |
| 返回 `0xA3` | 提交校验 | 单批超 `MAX_TC_COUNT_PER_CMD=10` 台 |
| 返回 `0xB1` / `0xB2` | 课表校验 | 终端未关联课表 / 未开启课表功能 |
| 返回 `0xB3` / `0xB4` | 课表校验 | 课表类型不符（源码拼写 `EDU_CLINET_ERROR_COURSETABLE_TYPE`）/ 学期未开始 |
| `edu_course_notify_wakeup` 发送 | `libedu_course/edu_course_waker.c` | 投递唤醒消息到 `/etc/runtime/edu_coursed/edu_domain` |
| `tcmgrutil setting ... -c chgrc` | `tcmgrutil/setting.c:232/568` | 按 hardsn 逐个下发；**缺 `-r` 被参数校验挡回** |

**读法**：

- **唤醒消息共 6 类，不止"切课"**（`libedu_course/edu_course_waker.h:24-31`）[READ]：

  | 值 | 常量 | 含义 |
  |---|---|---|
  | `0` | `EDU_WAKER_MSG_TIMEOUT` | 超时 |
  | `1` | `EDU_WAKER_MSG_ALL` | 所有自由课表与计划课表 |
  | `2` | `EDU_WAKER_MSG_FREE_BEG` | 自由课表**上课** |
  | `3` | `EDU_WAKER_MSG_FREE_END` | 自由课表**下课** |
  | `4` | `EDU_WAKER_MSG_FREE_CLOSE` | 自由课表**关机** |
  | `100` | `EDU_WAKER_MSG_PLAN_CHR` | 计划课表**切换课程** |
  | `101` | `EDU_WAKER_MSG_PLAN_CLOSE` | 计划课表**关机** |
  | `200` | `EDU_WAKER_MSG_SESSION_EXIT` | 会话退出 |

  **课表不只切课，还管"到点关机"**：`FREE_CLOSE`/`PLAN_CLOSE` 走同一套唤醒通道，只是后续动作用关机而非切资源。**"下课了但机器没关"要查这两个消息，不是查 `chgrc`**。
- **`rcid` 的取值区分上下课**：`edu_chagrc_service` 把 `p_rcid` 转 int 后，`id = -1` 表示 `FREE_END`、`id > 0` 表示 `FREE_BEG`（`Failed to convert p_rcid(%s) to int , id = %d, ret = %d .` 是转换失败的报警）[READ]。
- **`edu_coursed` 是 systemd 服务，不是裸进程**：单元名 `sangfor-edu_coursed`，控制脚本 `/sf/libexec/edu_coursed_ctrl`（`start`/`stop`/`restart`/`reload`，**`reload` 实际执行 restart**）[READ]。`ps` 里找 `edu_coursed -d`。
- **唤醒消息走 unix datagram，不是 TCP**：`/etc/runtime/edu_coursed/edu_domain`（`libedu_course`）。**`ss -lntp` 看不到它，别因此判断"链路不通"**。[READ]
- **`edu_coursed` 只在 RealServer 上下发**：`check_cluster_real_server()` 为真（集群开启且本机非 Director）时，`changeRc` 转交 `clusterd`。**在 Director 上查不到 `tcmgrutil` 记录属正常**。[READ]
- **计划课表提前 60 秒**：`EDU_PRE_CHGRC_TIME=60`，先发预通知再发正式切课。**看到两次下发不是重复执行**。[READ]
- **改课表必须 `touch /etc/sinfor/ssl/coursetable.conf`**：`edu_conf_init`（`edu_coursetable_util.c:207`）读这个文件，`edu_coursed` 靠文件变化重载。**只改库不 touch，计划课表不会更新**。[READ]
- **教育许可 `EDULIC` 是总开关**：`/sf/sbin/wakeup_edu_coursed` 先查 `webui.conf` 的 `EDULIC/enable`，为 1 才起 `edu_wakeup`[READ]。**课表功能整体不工作，先查这个开关**。

#### 3.8.3 历史案例

> **无带编号工单**：`edu_coursed` 模块 `排障指南.md` 标注"案例待人工补充"；LightRAG 不可达。以下为 `[READ]` 级的可证因果关系。

| 现象 | 根因 | 解决方案 | 证据 |
|---|---|---|---|
| 教师点切课报"需要使用教师机登录" | `edu_pre_check_action` 判 `devrole != TEACHER_DEVROLE` | 用教师机登录后再切课 | `edu_conf_resource.c` `[READ]` |
| 计划课表到点无反应 | 改库后未 `touch /etc/sinfor/ssl/coursetable.conf`，`edu_coursed` 未重载 | `touch` 该文件，或 `edu_coursed_ctrl reload` | `edu_coursetable_util.c:207` `[READ]` |
| 集群里只有部分终端切了课 | 请求落在 Director 上，未转 RealServer；或某些终端 `hardsn` 未注册 | 在 RealServer 上确认；核 `tcinfo` 的 hardsn | `check_cluster_real_server` `[READ]` |
| 课表功能整体不可用 | `webui.conf` 的 `EDULIC/enable != 1`，`edu_wakeup` 未启动 | 确认教育许可已授权 | `wakeup_edu_coursed` `[READ]` |
| 手工复现 `chgrc` 总是失败 | `tcmgrutil setting -c chgrc` 未带 `-r <rcid>` | 补 `-r` 参数 | `setting.c:232/568` `[READ]` |

#### 3.8.4 排障指南

**按"命令有没有发出来"分两段查**：

1. **VDC 侧**：`edu_chagrc_service` 有没有 `enter` 记录 → 有没有 `0xB*` 拒绝 → `edu_coursed` 有没有下发 → `tcmgrutil` 有没有执行。
2. **终端侧**：Agent 有没有收到 `TCMG_SPECIFIC_CMD(12)`。**两端都空 = 课表本身没配或终端未关联**。

**常见误判**：

1. **在 Director 上查不到下发日志不等于没下发**——集群走 RealServer。
2. **`ss -lntp` 看不到 `edu_coursed` 的外部端口是正常的**——它只收 unix datagram。
3. **计划课表提前 60 秒的两次下发是设计行为**。
4. **教师机不参与切课**，别把它当"漏切的终端"。
5. **`edu_coursed_ctrl reload` 等价 restart**，会中断正在进行的切课。

**速查命令**：

```
ps aux | grep "edu_coursed -d"                 # 进程在不在
/sf/libexec/edu_coursed_ctrl status            # 服务状态
ls -l /etc/runtime/edu_coursed/edu_domain      # 唤醒 socket
ls -l /etc/sinfor/ssl/coursetable.conf         # 课表文件（改动后 mtime 应更新）
rwini -f /etc/sinfor/webui.conf -s EDULIC -k enable -r   # 教育许可开关
tcmgrutil setting -o -r <rcid> -c chgrc -k <hardsn>      # 手工复现（必须带 -r）
```

---

### 附 3.9 关键错误码与日志速查

#### 3.9.1 错误码分段规则

VDC 的 7 位错误码是**三段拼出来的十进制数**（`zion/zion_error_code.go:20-22`）：

```
code = module(M) × 1000000 + genera(G) × 10000 + subclass
       ── 1 位 ──            ── 1 位 ──           ── 5 位 ──
```

> **不是"前三位是模块"**。第 1 位才是模块，第 2 位是错误大类，后 5 位是序号。**`7040021` 的 `7` 是 vmmgrd、`4` 是 `G_BUSI`、`00021` 是序号**——用"前三位"读会把 `704` 当成一个整体，遇到 `7020002`（vmmgrd + `G_DAO`）就解释不通了。[READ]

**模块位 `M`**（`zion/proto/vdc.proto:29-53`）[READ]：

| 值 | 模块 | 值 | 模块 |
|---|---|---|---|
| `0` | `SYSTEM`（无归属） | `8` | `CLOUDMGR` |
| `1` | `SESSION` | `9` | `POLICYMGR` |
| `2` | `LICENSE` | `11` | `AGENTD` |
| `3` | `DESKTOP` | `12` | `IOMPROXY` |
| `4` | `TPLMGR` | `13` | `DFWMGR` |
| `5` | `DBPROXY` | `14` | `APPSTACKMGRD` |
| `6` | `TASK` | `15` | `XCLIENT` |
| `7` | `VMMGR` | `16` | `APPLICATION` |

**大类位 `G`**（`vdc.proto:55-62`）[READ]：

| 值 | 大类 | 含义 |
|---|---|---|
| `0` | `UNUSE` | 保留 |
| `1` | `INTERNAL` | 系统内部错误 |
| `2` | `DAO` | 访问数据出错（DB/redis） |
| `3` | `PARAM` | 输入参数错误 |
| `4` | `BUSI` | 业务逻辑处理错误 |

**按"第 1+2 位"识别来源**：

| 前两位 | 含义 | 典型码 |
|---|---|---|
| `70` | `vmmgrd` + 内部 | gRPC 调用/序列化类失败 |
| `72` | `vmmgrd` + DAO | `7020002` DB、`7020003` redis |
| `73` | `vmmgrd` + 参数 | 请求参数非法 |
| `74` | `vmmgrd` + 业务 | `7040007` VTP 任务失败、`7040021` 虚拟机电源状态未查到 |
| `42` | `tplmgrd` + DAO | `4020001-3` DB |
| `44` | `tplmgrd` + 业务 | `4040001` cloudmgrd 不可用 |
| `30` | `desktopd` + 内部 | gRPC 层失败 |
| `34` | `desktopd` + 业务 | `3040100` 分配失败、`3040101` 关联不唯一、`3040102` 许可、`3040103` 桌面锁定 |
| `60` / `61` / `62` / `64` | `taskd`（`M_TASK=6`） | `6010005` AES 解密（内部）、`6040023` 运行超时（业务）；`errcode.go:19/60` |
| `80` / `82` / `84` | `cloudmgrd`（`M_CLOUDMGR=8`） | 与 HCI/VTP 通信类失败 |
| `90` / `94` | `policymgr`（`M_POLICYMGR=9`） | 策略下发类失败 |

#### 3.9.2 日志位置速查

| 组件 | 日志位置 | 备注 |
|---|---|---|
| `boa` / `login.cgi` | `boa.conf` 的 `ErrorLog`/`AccessLog`/`CgiLog`；syslog tag `boa.login` | 路径不可写会导致启动失败（`log.c:67-69`） |
| `cgi_system` | syslog tag `boa.ssl_webui_sys`（`LOG_LOCAL6`） | 调试 `/tmp/cgi_log.txt` |
| `cloudmgrd` | `/sf/log`，15 MB × 10，错误单独分文件 | tags `vtp`、`https` |
| `vmmgrd` | `/sf/log`，10 MB × 10 | `service` logger 记开关机 |
| `taskd` | `/sf/log` | 配置 `taskd/taskd.yaml` |
| `tplmgrd` | `/sf/log` | — |
| `userd` | `/sf/log`（配置里写作 `userd//sf/log`，多一个斜杠） | syslog tag `7.vdi` |
| `desktopd` | `/sf/log` | 配置 `/sf/etc/desktopd/desktopd.yaml` |
| `cluster-agent` | `/sf/log/cluster/agent` | 监听 8852 |
| `cluster-server` | `--log-path` 指定 | `cluster-cli --endpoint 127.0.0.1:8851 status` |
| `clusterd` | `/sf/log/clusterd/clusterd.log` | `core.h:40-41` |
| `dcagent` | `/sf/log/persistence/audit`、`seclog` | sqlite `^[0-9]{8}.sq3$` |

#### 3.9.3 最常用命令

> `cluster-cli` 的 10 个子命令见 `cluster/cmd/cli/`（`node` / `status` / `sync` / `maintenance` / `service` / `net` / `exec` / `log` / `date` / `doc`）；`--endpoint` 与 `--debug` 是**全局持久化参数**（`start.go:48-49`）[READ]。**`maintenance enable` 是升级窗口的标准动作**，比逐个停服务稳妥。

```
# 控制台登录失败：查返回码
grep boa.login /var/log/syslog | tail -50

# 认证服务器连通性（绕开界面）
ldaputil test <ldap_name>
ldaputil userinfo <ldap_name> <user>

# 虚拟机状态与动作结果
grep "失败：" /sf/log/vmmgrd* | tail -20
ipvsadm -ln                          # IPVS 规则

# 集群侧（cluster-cli 的 --endpoint 是全局参数，默认走 8851）
cluster-cli status                                  # 整体状态
cluster-cli node list                               # 节点与角色
cluster-cli node desc <node>                        # 单节点详情（角色/状态/心跳）
cluster-cli maintenance enable|disable              # 维护模式开关
cluster-cli sync <source> [target]                  # 手工触发文件同步
cluster-cli --endpoint 127.0.0.1:8851 node list

# 集群文件同步状态
grpcurl -plaintext 127.0.0.1:8854 api.FullSync/Status

# 唤醒终端：确认包出去了
tcpdump -i any 'udp port 32767'

# 集群d 是否在、角色是否 Director
pidof -s clusterd
ps aux | grep arpnotify
```

---

## 四、本端专有坑

> 全部按 vdc 自身的代码与日志给出判断，不依赖任何其它端的实现。

| 坑 | vdc 的表现 | 判读与排障动作 |
|---|---|---|
| **Web 层是 CGI 不是纯 PHP** | `login.cgi` 是一次性进程 | **`ps` 里看不到它是正常的**；查 syslog 不查进程 |
| **控制台密码与 AD 无关** | 本地管理员库；摘要绑定 `sessionid`（`sha1(明文+sessionid)`） | 用户说"AD 改了密码登不进"是正常的；**抓包重放也必然失败** |
| **暴力锁定在文件里，且按 IP 记** | `/etc/sangfor/LoginError.dat` 每条带 `dwIP`+`nCount` | **清库不清文件仍锁定**；同一出口 IP 的管理员会一起被锁；**会按 `MaxBruteForceLockTime` 自愈** |
| **会话 cookie 名固定** | `sinfor_session_id`，HTTPS 才带 `secure` | http/https 混用 → 反复要求登录 |
| **`-3`/`-9` 是假登录失败** | 配置读不到 / 角色表查不到 | 修配置或 DB，**不要让用户改密码** |
| **两套状态枚举** | `VMState`（生命周期）/ `VMRuntimeState`（运行时） | 报障必须问清"哪个状态" |
| **`VM_LOST` 被过滤** | 电源/删除动作跳过 `VM_LOST` | 对该状态点开关机无反应是设计 |
| **`7040037/38` vs `7040039` 不同** | 前者=正在重启/迁移，后者=**已关机** | 都是保护，但 `7039` 是幂等挡板，不是"正在做" |
| **同步有两条独立的路** | 定时 `sync-status-job`（默认 2 min）与被动 `Sync` 接口 | **周期在配置里**；被动接口是"触发即返回" |
| **`wakeonlan` 是 CLI** | 一次性进程，无 daemon | `ps` 没有它是正常 |
| **开机有三道过滤** | PHP 能力位（`tc_feature`）→ `tcinfo.state = 0` → 区域权限 | 按"页面没列/列了不发包/发了不醒"三层定位 |
| **魔术包不能跨网段** | 广播 `255.255.255.255:32767` | 跨网段是架构限制 |
| **`arpnotify` 静默睡眠** | 三前置不满足时不报错 | 别把"没日志"当故障 |
| **模板同步是单向** | `cloudmgrd → tplmgrd` | VDC 不是模板权威源 |
| **四个 cron 四件事** | 模板/版本/详情/活动镜像 | 按症状锁定是哪一个 |
| **`ActiveImage` 不收锁** | `cron_sync_active_image.go:38-41` | 四个 cron 里的唯一例外 |
| **角色是读出来的，不是选出来的** | `DetectBindRole` 执行 `getClusterdInfo` 解析 `IsLBEnabled`/`getCurNodeState` | 四值：`director`/`realserver`/`singlenode`/`unknown`；`singlenode` 是合法态 |
| **只有 Director 调度** | `scheduler.go:132` 非 Director 直接返回 | 调度不生效先查角色 |
| **rsync 走 8855** | 不是 8850/8851 | 防火墙别只放前两个 |
| **强制全量有两个触发条件** | 首同步（`first full sync`）或连续失败 ≥30（`fail times >= 30`） | 看日志里的原因串区分；`Status.failedTimes` 可提前观察 |
| **占位实现** | `balancer`/`dns`/`tunserver`/`tunclient` 返回 "not implented" | 是未实现，不是坏了 |
| **`clusterd` 只有 `exit 0/1`，没有 255** | `1`=自重启，`0`=正常退出 | 再分 `exit by itself`（重建 ip 服务）与 `abort by itself`（不重建） |
| **`userd` 不校验密码** | 只做会话与授权 | 密码问题去 CGI/AD |
| **`Authenticate` ≠ `Login`** | 认证态与授权态分离 | 卡在哪步决定查什么 |
| **`ErrAllocate(3040100)` 是总出口** | 超时/无资源/reload 失败都落这里 | **必须读 summary** 才能区分 |
| **`desktopd` 依赖 7 个 gRPC 上游 + DB + redis** | `vmmgrd`/`userd`/`cloudmgrd.vtpmgr`/`cloudmgrd.vtp`/`tplmgrd`/`dfwmgrd`/`appstackmgrd`（`app.go:105-155`） | 任一 `Dial` 失败即起不来；别只重启 `desktopd` |
| **`dcagent` 与 AD 认证无关** | 只是数据上报 | 别往 AD 上想 |
| **`VM_OFFLINE` 是"连续 3 轮取不到状态"判的** | `maxSyncFailedTimes = 3`，默认 2 min/轮 | 偶发失败不会掉线；掉线一定连着 3 轮 |
| **失败日志可能是 INFO 级** | `tc_startup.sh` 的 `start up failed` 用 `LOG_LEVEL_INFO=2` | **控制台没告警 ≠ 没失败** |
| **`GET_FAILED` 会自动重试** | `SendToVdcFailed, retry again` 后紧跟新 `RequestPolicy`（客户机侧） | 判据是"有没有最终 success" |
| **`taskd` 分段是 `6x`** | `M_TASK=6`：`6010005`/`6040023` | 不是 `601/602/604` 三段 |
| **错误码第 1 位是模块，不是前三位** | `code = M×1e6 + G×1e4 + subclass` | `7040021` 与 `7020002` 同属 `vmmgrd`，大类不同 |

---

## 五、待确认项

| # | 待确认内容 | 当前判断 | 依据/缺口 |
|---|---|---|---|
| 1 | 控制台登录的 HTTPS 端口 | `boa` 的 `Port 1000` / `boaPort 6001`；对外 HTTPS 端口由上层转发决定 | `boa.conf:25-26` 已确认，外部门端口未在本仓出现 |
| 2 | 控制台登录是否存在独立的密码校验函数 | **已确认：没有独立函数**，比对逻辑内联在 `LoginMain::Main` 的流程中 | `LoginMain.cpp:834-846` 已读 |
| 3 | 查询虚拟机状态的 CGI 入口名 | 终端/控制台经 `vmmgrd` 的 `/v1/vmmgrd/vm/sync` | 上游 CGI 名未逐一确认 |
| 4 | "通知终端开机"是否有桌面池触发的自动路径 | **已确认：只有控制台页面触发**，PHP 侧唯一入口是 `ClientManageController::startUpClient` | `ClientManageController.class.php:1715-1743` 已读 |
| 5 | `cron_sync_active_image.go` 深层是否另有锁 | `Run` 本身不收锁 | 仅读了 `:38-41` |
| 6 | VDC 加入 AD 域的 DC 发现机制 | 未在 `linuxs/` 找到 | 可能是 `lmdlan`/`vdid`，本仓无对应文档 |
| 7 | Director 的选举算法 | **已确认不在 VDC 代码里**：`DetectBindRole` 只是执行 `/sf/sbin/getClusterdInfo` 读结果 | 真正的选举在 `clusterd`（C，`libclusterd`）内部，本仓未展开 |
| 8 | `/sf/sbin/getClusterdInfo` 的实现 | 运行时脚本，**源码树中不存在** | `find linuxs -name getClusterdInfo` 无结果 |
| 9 | 历史案例的工单号 | **本轮无可用案例** | 各模块 `排障指南.md` 均标"案例待人工补充"；LightRAG 不可达（HTTP 000） |
| 10 | ~~`desktopd` 的 gRPC 端口 `61020`~~ | **已在源码确认**：`vdc-services/desktopd/configs/desktopd.yaml:49` `grpc-port: 61020`（`:50` `gateway-port: 61021`） | 已解决 |
| 11 | `ldaputil` 各子命令的完整参数集 | 已确认 6 个子命令与 `--ldapPass`/`--dbName` 等全局参数 | 各子命令的独有 flag 未逐个展开 |

> **第 9 项说明**：本文档的"历史案例"章节因此用 `[CODE]`/`[READ]` 标注**可证的因果关系**，而不是编造工单号。补充真实案例时，应把"现象 + 根因 + 解决方案"三要素填进去，并替换掉 `[CODE]` 标记。