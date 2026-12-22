# §2.1 client-rclist — VDC 中心管理器（`vdc`）服务端知识

## 一、服务端在链路中的角色

rclist servlet（及 UDM 环境的 udm_get_rclist）按 twfid 与权限返回资源 XML；资源隐藏/属性在 VDC 侧配置。

## 二、相关进程

| 进程 | 代码目录 | 日志文件 |
|---|---|---|
| `mod_twf_cluster` | vdc/mod_twf | mod_twf_cluster 日志 |

## 三、相关接口 / servlet

| 接口 | 含义 |
|---|---|
| `/por/rclist.csp` | 资源列表 |
| `/por/udm_rclist.csp / udm_get_rclist` | UDM 环境资源列表 |

## 四、平台侧配置（排查时要核对的项）

- 用户/用户组的资源授权与角色
- 资源是否隐藏、资源属性（尤其 protocol_version）是否正确
- 终端绑定/资源分组（瘦终端双重限制）

## 五、关键日志

| 日志文件 | 关键字 | 含义 |
|---|---|---|
| rclist servlet 日志 | rclist / count | 返回资源条数 |



## 六、排障要点

- 浏览器直接访问 `/por/rclist.csp?type=cs` 取原始 XML，与终端显示逐条比对。
- 核对资源属性（尤其 protocol_version=2）与终端能力是否匹配。
- 核对用户授权、资源隐藏、终端绑定。

## 七、平台分诊历史案例（`vdc平台`/`vmp平台`/`hci平台` 提单）

| 案例号 | 现象 | 根因 | 解决方案 |
|---|---|---|---|
| Q2026082800126 | 用 $admin 登录 VDI 客户端后无法看到模板虚拟机，清空浏览器缓存、开无痕模式均无效，最近几乎必现。 | （仲裁后综合，可靠度 40%，判定"待补充验证 / 部分结论待补充验证"）** $admin 登录 VDI 客户端看不到模板虚拟机，最可能的根因方向为：**VDC 2 节点负载均衡集群下，httpd 经 `session_proxy_get_batch/set_batch` 读取会话时对部分会话返回「会话不存在」(1040002，源码确证其语义为 SessionNotExistError)，与 session_ng 自身 dispatc | （最高优先·验证根因）核查集群会话可见性一致性**：对比各节点 session_ng dispatcher 会话集与 httpd 报错会话 id 集合——若报错全落 Director/主节点且该校验不过则支持"主从/节点未同步"；核对 httpd 连接 session_ng 实例与写入实例、Redis 主从/分片、LB 会话粘滞（sticky session）、集群掩码与 LB 模式（参考 Q20；（高优先·闭环）补充终端日志与 VDC |
| Q2026091701772-2 | 部分用户登录异常，浏览器再认证完后无法显示资源页面；浏览器观察 VDC 返回 `/por/rclist.csp` 内容为空；后台检查 `/sf/log/httpd/` error 日志与 `/sf/log/userd/` grpc 日志，发现 userd 服务异常，重启 userd 服务后恢复。 | `/por/rclist.csp` 依赖 httpd→userd 的 `session_proxy_get_batch` 会话查询；userd `GetSession`（`user_repo.go`）对 Redis 哈希 `session_ng.users` 执行 `HGet(userName)` 返回 nil，抛业务码 **1040002（会话不存在）**，rclist 返回空资源列表 → 浏览器资源页空白。 - **根本原因**（交 | 1：直接原因（瞬时窗口 1040002 + 风暴放大）；2：直接原因 + 应急；3：待仲裁项（畸形码归属 userd/httpd）；4：触发条件（冷启动引导）；5：防御（源自历史案例 2026071000056/Q2026051401640）；日志锚点：`/por/rclist.csp`、`session_proxy_get_batch`、`user_repo.go`、`session_ng.users`；可靠度 55% |
| Q2026092001001 | 部分用户登录异常，浏览器在认证完成后无法显示资源页面，浏览器查看 VDC 返回的 `/por/rclist.csp` 内容为空；后台检查 `/sf/log/httpd/` 下 error 日志与 `/sf/log/userd/` 下 grpc 日志，发现 `userd` 服务异常，重启 `userd` 服务后恢复。 | VDC 的 userd 会话服务异常（最严重时进程崩溃退出，grpc 会话服务不可用），使浏览器 `/por/rclist.csp` 的资源列表下发依赖的会话上下文查询失败，返回空资源列表——部分用户认证完成后资源页空白；重启 userd 后服务恢复。 - **根本原因**：userd 定时导出在线会话统计库 `/sf/cache/userd/session.sq3` 的文件滚动链路存在代码缺陷——`vdc-services/userd | 1：根因（根本）；2：根因（临时恢复）；3：根因（兜底验证）；日志锚点：`/por/rclist.csp`、`/sf/cache/userd/session.sq3`、`vdc-services/userd/pkg/files/files.go`、`Copy()`；可靠度 58% |
| Q999999990011 | 9 月 7 日 henrymak、amandamak 两用户接入 SBC 远程应用提示"权限不足" | （双候选，`MDIz\*\*\*\*8IUW` 归属判定前保守呈现） - **已实锤事实（直接日志确立，为两候选的公共前提）**：VDC 侧 node_23 tsmanager 对 henrymak、amandamak 两用户的登录会话级 SBC 鉴权**全部成功放行**——09/07 14:31（amandamak）、14:33、14:48（henrymak）`OnUserCheckSDX errorRet=0` ×3、dispatc | 判定 `MDIz\*\*\*\*8IUW`（14:31:57）归属：node_23 `redis-cli -h <ip> keys 'MDIz*8IUW*'` / SDX RAPP 会话表查该资源会话所属用户。；抓取 wotcapp162(10.244.157.35) 09/07 14:31（amandamak）/14:33、14:48（henrymak）对 dispatchIp 事件的返回——权限/组成员类拒绝码 → 候选1 实锤；1 |
| Q2026062401594-1 | 资源列表不显示（60034644 用户），约 5 分钟后自行恢复 | 升级/重启窗口内 `refreshUser` 对 VDC(10.32.160.31:443) 的 HTTPS 请求 ECONNRESET/超时（秒级）失败；`refreshRC` 被锁在 `refreshUser` success 回调内且无失败自动重试 → 资源列表空。 - **根本原因**：终端 ROM 自动升级（5.9.1.3000→5.9.8.64，purge+重装）后 40 分钟内 3 次重启（07:46/07:58/08:2 | 1：根本原因（升级避峰）；2：根本原因（重启收敛）；3：直接原因（失败重试）；4：已排除项（历史案例）；日志锚点：`refreshUser`、`refreshRC`、`Q2026100200073`；可靠度 95% |
| Q2026101001357 | 第三方认证（4A/LDAP）用户 yujing4 于 10-10 约 16:31、16:45 前后登录后，认证通过但资源列表为空（无任何资源）；同组用户 panhao 同期同样无资源。故障前该用户正常。 | 分层表述。经 4.6 定向补证，直接机理的 P0 冲突（候选 A vs B）**已仲裁**：候选 A 被代码证伪，**候选 B 确立**。 - **直接原因**（候选 B，已仲裁确立）：第三方认证用户登录时，其"用户组名 → 组 id"实时匹配在故障窗口内落空——`grp_id` 解析为 `-1`（登录会话记录显示 `grp_id:"-1"`，落入 `/默认用户组`、`areaName=待分配区域`），该用户不挂任何业务角色（或角色→资 | 1：根本原因 / 候选 B；2：触发条件（运维规避）；3：根本原因（产品加固）；4：旁证（假设 6 缺陷）；5：潜在缺陷（假设 9）；日志锚点：`grp_id`、`（登录会话记录显示 `、`areaName=待分配区域`、`get_user_rcs`；可靠度 70% |
| Q2026101900755 | 用户 liuhg 在 12:14 附近请求 VDC 资源，客户端提示"获取资源配置信息失败"。 | 资源请求携带的会话已在服务端失效（被同名重复登录抢占注销），请求在 TWF/session_ng 登录态校验环节被判定为无效，资源接口返回空响应。 - **根本原因**：同一域账号 liuhg 在两台终端（10.237.96.238 / 10.237.96.240）并发/交替登录，反复触发 VDC"同名用户重复登录抢占"（踢旧登新），服务端会话被反复重置、令牌反复分发，旧会话持有方必然失效。 - **触发条件**：11:50:46 发生 | 1：根本原因；2：根本原因（客户端侧）；3：佐证/监控；4：佐证；日志锚点：`code:1040005 ... already logged in`、`need to relogin to refresh session_id`、`User liuhg logout/login successfully`；可靠度 80% |
| Q2026102101470 | 三个用户（061458 于 2026-09-29、061350 与 049162 于 2026-10-12）反馈已登录，但 VDC 控制台"终端管理"界面看不到这些用户。 | 三个账号（061458/061350/049162）在 VDC 终端管理数据源表 tcinfo 中没有任何对应终端记录；该表仅在终端建立真实登录会话、tcmgrd 收到"首次登录"timeqry 且 `session_get_user` 成功后才会生成绑定记录。 - **根本原因**：这三个用户账号仅由 LDAP 自动导入进 svpnuser 用户表，但从未在 VDC 上完成任何真实登录会话与终端注册——无会话建连、无登录记录（last | 1：根因（数据未生成）；2：根因（建立真实会话）；3：期望行为（需求侧）；4：环境健康度（非本 case 根因，运维关注）；日志锚点：`session_get_user`；可靠度 86% |
| Q2026041700704 | 多台胖终端开机后反馈提示更新，影响使用 | 1，网络原因导致获取的os列表为空2，客户端本地磁盘满 | 1、产品专有模式下出现镜像丢失，属于已知缺陷。当前有规避包解决。打补丁包解决 |

