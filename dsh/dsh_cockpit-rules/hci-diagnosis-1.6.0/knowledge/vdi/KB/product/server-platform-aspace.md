# aspace 服务端架构文件

> aSpace 是深信服 VDI 的接入/控制平台（本样例设备版本：`aSpace5.9.6.262 Build20250307`，采集自 `10.70.172.51:4430`）。其日志基于 zion 框架、liblogcc/syslog、sqlite3 本地日志库。本文档描述一份 aSpace 设备日志采集包（`svpnlog_<IP>.tgz`）解压后的日志目录结构与各日志作用。

## 环境信息

- 服务端平台：aspace
- platform_key：`server-aspace`
- 仓库路径：`git@cs.devops.sangfor.org:VDI/UDM/udm-linux-server.git`
- 相对目录：`./`
- 知识库路径：kb/vdi-kb/服务端/aspace
- 架构文件：server-platform-aspace.md
- 触发条件：aspace 日志路径不为"无"或 aspace 代码路径有效
- 最低支持版本：VDI5.5.1

## 模块列表

### udm-linux-server / services（后台核心服务）

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|----------|--------|--------|
| aksk_update | aksk_update | 第三方云平台（阿里/华为/腾讯）AK/SK 凭据更新代理，周期刷新临时 access key | `<aspace代码路径>/services/aksk_update` | system.log |
| alarmmail | alarmmail、alarmmailsnd、libalarmmail.so | 告警邮件/短信服务：libalarmmail 提供告警入库 API，alarmmailsnd 守护进程经 SMTP/短信网关发送 | `<aspace代码路径>/services/alarmmail` | alarmmailsnd.ini 日志 |
| arpnotify | arpnotify | 集群主节点发送免费 ARP 广播，将集群虚拟 IP/MAC 绑定通知局域网 | `<aspace代码路径>/services/arpnotify` | system.log |
| boa_cluster | boa、boa_indexer、libclusterdsync.so、libsmallhttpd.so | 内置 SSL 与集群会话同步的 Boa Web 服务器，承载设备 WebUI（HTTPS）后台 | `<aspace代码路径>/services/boa_cluster` | boa.log |
| clusterd | clusterd、libclusterdcore.so、libcmodsvpn.so、libcmodwebui.so、libcmodctrl.so、gateway_watcher、bftodb、bftofile、sysconf | 集群核心守护进程：集群拓扑、心跳、主备选举、配置/会话/数据库同步与 HA 切换 | `<aspace代码路径>/services/clusterd` | clusterd.ini 日志 |
| dnsd | dnsd | VDC用户 DNS 代理守护进程，转发/内置解析表处理域名解析请求 | `<aspace代码路径>/services/dnsd` | dnsd.ini 日志 |
| fwserver | fwserver、libfwcommon.so、fwcmd、QueryCmd、iptablestool、fwtest | 设备防火墙策略服务：iptables/ipset 规则下发、连接数/速率限制、应用控制策略 | `<aspace代码路径>/services/fwserver` | fwlog |
| dbproxyd | dbproxyd（Go gRPC，端口 61040） | 数据库代理服务，封装 sqlite（在线用户/会话/连接/配置）查询/执行/刷新，供其它 Go 服务统一访问 | `<aspace代码路径>/services/go/dbproxyd` | /sf/log/dbproxyd |
| policymgrd | policymgrd（Go gRPC，端口 61080） | 策略管理服务：全局接入策略、独占桌面策略、应用控制策略的下发与查询 | `<aspace代码路径>/services/go/policymgrd` | /sf/log/policymgrd |
| session_ng | session_ng（Go gRPC，端口 61000） | 新一代会话管理服务：用户登录/登出/保活、会话查询与同步、资源列表下发 | `<aspace代码路径>/services/go/session_ng` | /sf/log/session_ng |
| udmd | udmd（Go gRPC，端口 61090） | UDM 统一桌面管理服务：向所辖 VDC 推送用户资源列表、查询 VDC 状态，承担 UDM↔VDC 联动 | `<aspace代码路径>/services/go/udmd` | /sf/log/udmd |
| vdcmgrd | vdcmgrd（Go gRPC，端口 61500，内含 vdcproxyd） | VDC 管理服务：纳管 VDC 实例（特征下发、状态采集），vdcproxyd 做 VDC 调用代理 | `<aspace代码路径>/services/go/vdcmgrd` | /sf/log/vdcmgrd |
| spbetter | spbetter | 进程加速辅助守护进程：CPU 亲和性调度、调度优先级调整 | `<aspace代码路径>/services/go/spbetter` | spbetter 日志 |
| zion | 无独立产物（Go 框架库） | VDC Go 服务开发框架：gRPC、logrus 日志、viper 配置、redis/cluster/aes 插件、定时任务、i18n | `<aspace代码路径>/services/go/zion` | 随宿主服务日志 |
| menuconfigd | menuconfigd | 串口/SSH 控制台交互式配置菜单守护进程（出厂初始化、网络配置、密码重置） | `<aspace代码路径>/services/menuconfigd` | menuconfigd 日志 |
| ProcessMonitor | process_monitor | 进程看门狗：共享内存 /etc/runtime/processMonitor 续约机制监控关键进程存活，超时触发 bugreport | `<aspace代码路径>/services/ProcessMonitor` | /var/rlog.txt、/hislog/bugreport/new/BLOCK-*.txt |
| rpc_proxy | rpc_proxy | AD 域密码修改代理：封装 SAMR/NetUserSetInfo RPC 代为执行域控密码修改 | `<aspace代码路径>/services/rpc_proxy` | rpc_proxy 日志 |
| sangfor_waf | libsangfor_waf.so | WAF 引擎库：HTTP 请求检测、规则匹配、SQL 注入/XSS/路径穿越防护 | `<aspace代码路径>/services/sangfor_waf` | 调用方日志 |
| schannel | schannel-client、schannel-server、libschannel.so | Sangfor 安全通道：预共享密钥 TCP 加密隧道，用于集群节点间内部服务流量加密转发 | `<aspace代码路径>/services/schannel` | schannel 日志 |
| schedule | schedule、libschedule.so、schsnd_util | 定时任务调度守护进程：VDC超时清理、代理/隧道维护、SSL 日志归档、缓存刷新 | `<aspace代码路径>/services/schedule` | schedule 日志 |
| session_sync | session_sync | 集群节点间 VDC用户会话同步守护进程，保障 HA 切换时会话不中断 | `<aspace代码路径>/services/session_sync` | session_sync 日志 |
| smbnetfs | smbnetfs（FUSE） | SMB 网络文件系统 FUSE 守护进程，将远端 SMB 共享挂载为本地视图，支撑用户共享目录访问 | `<aspace代码路径>/services/smbnetfs` | smbnetfs 日志 |
| sms | sms_proxy、smssp、libsms.so | 短信服务：libsms 提供入库 API，smssp 对接 CMPP/SGIP/SMGP/HTTP 短信网关，sms_proxy 为 WebUI 本地代理 | `<aspace代码路径>/services/sms` | smssp/sms_proxy 日志 |
| snmpagent | snmpagent、libsangfor-general-mib.so | SNMP 代理守护进程：OID 35047 下系统/在线用户/连接/磁盘指标与告警 trap | `<aspace代码路径>/services/snmpagent` | snmpagent.ini 日志 |
| sslnotifier | sslnotifier、libsslnotifier.so | SSL 证书到期告警：周期扫描证书有效期，经 redis 消息通道触发邮件/短信告警 | `<aspace代码路径>/services/sslnotifier` | sslnotifier 日志 |
| syslog-ng | 无编译产物（仅 unit_test 脚本） | syslog-ng 配置与定制化日志（远程日志、轮转）回归测试集 | `<aspace代码路径>/services/syslog-ng` | unit_test 控制台 |
| sys_state | sys_state、libsys_state.so | 系统状态采集守护进程：在线用户数、连接数、流量、CPU、认证统计，落盘供 SNMP/WebUI 读取 | `<aspace代码路径>/services/sys_state` | sys_state 日志 |
| tcmgrd | tcmgrd | 瘦终端（TC）管理守护进程：TC 登录、终端配置（tcsetting）下发、特征同步、TC 会话维护 | `<aspace代码路径>/services/tcmgrd` | tcmgrd 日志 |
| tcsession_sync | tcsession_sync | 集群节点间瘦终端会话同步守护进程，保障 TC 接入 HA 切换连续性 | `<aspace代码路径>/services/tcsession_sync` | tcsession_sync 日志 |
| updateme | updateme（TCP 51111）、authinfo_client、encode_tool、libupdateme.so | 设备自身升级服务：升级文件传输、校验、解包、执行升级脚本；含防伪校验与白名单管控 | `<aspace代码路径>/services/updateme` | /logfs/updateme |
| vdclogd | vdclogd | 业务日志集中收集守护进程：用户访问/流量/安全日志，经 unix 套接字接收并分类落盘 sqlite | `<aspace代码路径>/services/vdclogd` | /hislog/vdclog/netseclog/yyyymmdd_netseclog.sq3 |

### udm-linux-server / libcore、libs、share（核心库）

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|----------|--------|--------|
| libaksk | 无独立产物（头文件 + 安装 liblinkagesdk.so） | AK/SK 云平台对接签名封装，请求签名与密钥轮换接口 | `<aspace代码路径>/libcore/libaksk` | /sf/data/aksk/log |
| libattkdb | libattkdb.so、crackdbtool | 防暴力破解库：共享内存记录失败登录与封锁名单（crack.db），支持邮件告警 | `<aspace代码路径>/libcore/libattkdb` | system.log |
| libclusterd | libclusterd.so | 集群通信库：节点发现、状态同步、WebUI 配置同步、会话同步（Unix Socket + UDP） | `<aspace代码路径>/libcore/libclusterd` | system.log |
| libconf | libconf.so | ini 风格配置文件读写库 | `<aspace代码路径>/libcore/libconf` | 无 |
| libcrdb | libcrdb.so、convert_crdb | 授权/证书数据库：共享内存（0x53534C02）缓存硬件 ID、证书、授权配置，落盘 svpncrdb.db | `<aspace代码路径>/libcore/libcrdb` | system.log |
| libcstring | libcstring.so | MFC 兼容 CString 字符串类库 | `<aspace代码路径>/libcore/libcstring` | 无 |
| libctrl | libctrl.so | 管理员权限与内容管理库：用户/组/资源/角色、权限判断、管理员会话（ctrl_user.sfr），落 sslvpn.sq3 | `<aspace代码路径>/libcore/libctrl` | system.log |
| libgplatxml | libgplatxml.so | 轻量 MFC 类库：CList/CString、XML 读写、字符串 DES 加解密、UTF8 转换 | `<aspace代码路径>/libcore/libgplatxml` | 无 |
| libi18n | libi18n.so | 国际化：读取 /etc/sinfor/lang.conf 判断语言类型 | `<aspace代码路径>/libcore/libi18n` | system.log |
| libip_compatible | libip_compatible.so | IPv4/IPv6 兼容封装与安全字符串（strsafe）工具库 | `<aspace代码路径>/libcore/libip_compatible` | 无 |
| liblinkagesdk | liblinkagesdk.so（可生成 C/PHP/Python SDK） | 深信服云平台/联动平台对接 SDK（AK/SK 签名、HTTP 请求封装） | `<aspace代码路径>/libcore/liblinkagesdk` | syslog |
| liblinuxbase | liblinuxbase.so、dlogtool | Linux 基础框架库：动态日志、线程/定时器/epoll、文件锁、任务队列、C++ 反射 | `<aspace代码路径>/libcore/liblinuxbase` | system.log |
| liblogc | liblogc.so | 日志客户端 C++ 版：组帧后 UDP（1980）发送本机日志服务 | `<aspace代码路径>/libcore/liblogc` | system.log |
| liblogcc | liblogcc.so | 日志客户端 C 版：WRITELOG/INITLOG 宏，UDP（9810）送本机日志服务 | `<aspace代码路径>/libcore/liblogcc` | system.log |
| libpolicy | libpolicy.so | 策略库：用户访问策略、条件策略（接入 IP/终端）、二次认证策略、云盘/VM 策略 | `<aspace代码路径>/libcore/libpolicy` | /hislog/vdclog/netseclog/seclog |
| librdb | librdb.so、rdb_monitor | 运行时数据库（RDB）：共享内存/RTWF 存用户、组、资源、角色授权并落 sqlite，含负载均衡、redis | `<aspace代码路径>/libcore/librdb` | system.log |
| librtwf | librtwf.so | 可重定位共享内存表库（RTWF）：rmm 内存管理 + 用户/组/资源表模型，sqlite 持久化 | `<aspace代码路径>/libcore/librtwf` | system.log |
| librwini | librwini.so | ini 文件读写库（phphash 哈希存储） | `<aspace代码路径>/libcore/librwini` | 无 |
| libsession_client | libsession_client.so | 会话客户端：由 modules/*.json 生成的 auth/user/client/misc 序列化代码，与 session_ng 交换会话数据 | `<aspace代码路径>/libcore/libsession_client` | system.log |
| libshellproxy_gcs | libshellproxy_gcs.so | GCS 总控平台 CLI 操作审计日志接口 | `<aspace代码路径>/libcore/libshellproxy_gcs` | system.log |
| libsinfor_xml | libsinfor_xml.so | 老版 XML 解析库（Cxml_doc、StringDes DES） | `<aspace代码路径>/libcore/libsinfor_xml` | 无 |
| libsodium | 无（.so 位于 libs/libsodium.so.23.3.0） | 第三方 libsodium 加密库头文件（安全随机数/加密原语） | `<aspace代码路径>/libcore/libsodium` | 无 |
| libsslbasefunc | libsslbasefunc.so | SSL 基础函数库：守护进程化、文件锁、单实例、崩溃 bug report 收集 | `<aspace代码路径>/libcore/libsslbasefunc` | /hislog/bugreport/new |
| libsslcgi | libsslcgi.so、libsslcgi.cgi | CGI 公共库：管理员登录、网络配置、系统时间/SN、SSO、终端信息库 | `<aspace代码路径>/libcore/libsslcgi` | /tmp/libsslcgi.log、system.log |
| libsslsecurity | libsslsecurity.so | 安全库：加解密/哈希、安全密钥管理（safekey）、密码散列 | `<aspace代码路径>/libcore/libsslsecurity` | system.log |
| libtcrdb | libtcrdb.so | TC（瘦客户端/VDI 终端）数据库：共享内存存 TC 信息、分组、教育课表、在线状态，落 tcdb.sq3 | `<aspace代码路径>/libcore/libtcrdb` | system.log |
| libtogplat | libtogplat.so | 从主控同步网络子网配置（含 MD5），提供管理员登录/登出审计日志接口 | `<aspace代码路径>/libcore/libtogplat` | system.log |
| libtool | libcjson.so、libjsoncpp.so | 第三方 JSON 解析封装（cJSON、jsoncpp） | `<aspace代码路径>/libcore/libtool` | 无 |
| libuser | libuser.so | 用户侧资源/登出处理：资源合并（模板、LDAP 资源）、用户登出 | `<aspace代码路径>/libcore/libuser` | system.log |
| libvdclog | libvdclog.so | VDC 安全/审计/服务/系统日志客户端：Unix Socket 送日志服务，安全日志落 /hislog/vdclog/netseclog/ | `<aspace代码路径>/libcore/libvdclog` | /hislog/vdclog/netseclog/、logcount.sq3 |
| libvdi | libvdi.so（即 libsvpn.so） | 核心基础库：认证（LDAP/RADIUS/chap/mschap/EAP）、加解密、编码、DB 接口、license、redis、grpc_gateway | `<aspace代码路径>/libcore/libvdi` | system.log |
| libwebfs | libwebfs.so、fsmanager | Web 文件系统/网络盘：共享内存虚拟文件系统、Unix Socket 文件共享、CIFS/SMB 与 FTP 后端 | `<aspace代码路径>/libcore/libwebfs` | system.log |
| libs 预编译库 | libsinforauth.so、libvdisn.so、libgwupdsn.so、libsession_proxy.so、libsmbclient_3_5_2.so、libwbclient_3_5_2.so、libsodium.so | 预编译动态库：统一认证接入、序列号/SN 处理、网关升级 SN、session_ng 代理、Samba 客户端、加密库 | `<aspace代码路径>/libs/` | system.log |
| share | 无产物（inc/src） | 全系统公共头文件与跨平台胶水代码（MD5、xml、cgi-lib、protobuf、krb5 头等） | `<aspace代码路径>/share/` | 无 |

### udm-linux-server / web-cgi、apache-ext、php_ext、drivers、utils

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 日志文件 |
|--------|----------|----------|--------|--------|
| cgi_login | login.cgi | Web 控制台管理员登录/注销/改密 CGI：CSRF/Referer 校验、CRC 完整性、IP 过滤、失败锁定、审计日志 | `<aspace代码路径>/web-cgi/cgi_login` | system.log（审计） |
| cgi_system | ssl_webui_sys.cgi | 系统管理 CGI：路由/MLAN/RIP/LDAP/Radius/证书/网关状态/序列号/时区/版本/重启/日志服务器等几十项配置接口 | `<aspace代码路径>/web-cgi/cgi_system` | system.log |
| gcs_webui | gcs_webui.cgi | GCS（总控）Web 控制台 CGI：产品信息、社区 URL、网关 ID、加密数据、CSRF、Web 升级 | `<aspace代码路径>/web-cgi/gcs/webui/cgi/gcs_webui` | system.log |
| gcs_crypto | gcs_crypto | GCS 加密小工具，提供 DES 等对称加解密 | `<aspace代码路径>/web-cgi/gcs/crypto` | system.log |
| libcgi_common | libcgi_common.so | CGI 公共库：Cookie/HTML 解析/编码/XML/多语言/通用配置命令 | `<aspace代码路径>/web-cgi/lib/cgi-common-lib` | system.log |
| libtinycgi | libtinycgi.so | 轻量 CGI 库：登录态/会话精简接口 | `<aspace代码路径>/web-cgi/lib/libtinycgi` | system.log |
| mod_twf | mod_twf.so | TWF 核心模块：登录认证 servlet 链（密码/证书/短信/TOTP/Radius/Krb/HID 等 11 种）、防爆破、虚拟主机、HTML 模板渲染 | `<aspace代码路径>/apache-ext/mod_twf_cluster` | system.log、AlarmLog |
| mod_ssl | mod_ssl.so | Apache OpenSSL 模块深信服定制版：SSL/TLS、客户端证书、OCSP、Stapling | `<aspace代码路径>/apache-ext/mod_ssl` | ssl_engine_log |
| mod_auth_kerb | mod_auth_kerb.so | Kerberos/SPNEGO 单点登录认证模块 | `<aspace代码路径>/apache-ext/mod_auth_kerb-5.4` | kerb 日志 |
| mod_bw | mod_bw.so | 带宽限速模块：按 vhost/URL 限流并发与速率 | `<aspace代码路径>/apache-ext/mod_bw` | system.log |
| mod_http_host_prevent | mod_http_host_prevent.so | 防 Host 头攻击模块：校验 Host 白名单 | `<aspace代码路径>/apache-ext/mod_http_host_prevent` | REG_LOG（system.log） |
| mod_mvcon | mod_mvcon.so | 连接迁移模块：SVPN 连接迁移与 SNMP 检查 | `<aspace代码路径>/apache-ext/mod_mvcon` | system.log |
| mod_por_inject | mod_por_inject.so | POR 请求参数注入与合法性校验（非法头/长度/源） | `<aspace代码路径>/apache-ext/mod_por_inject` | ap_log_rerror |
| mod_reqtimeout | mod_reqtimeout.so | 请求超时控制模块：慢速攻击防护 | `<aspace代码路径>/apache-ext/mod_reqtimeout` | system.log |
| mod_stay_trace | mod_stay_trace.so | 可疑 IP 行为追踪与留痕模块 | `<aspace代码路径>/apache-ext/mod_stay_trace` | WRITELOG |
| mod_unique_id | mod_unique_id.so | 请求唯一 ID 生成模块 | `<aspace代码路径>/apache-ext/mod_unique_id` | system.log |
| php_cluster | cluster.so | PHP 集群通信扩展：封装 clusterd 接口供 PHP 页面调用 | `<aspace代码路径>/php_ext/sangfor/cluster` | system.log |
| php_strdes | strdes.so | PHP 字符串加解密扩展：EncryptDes/SSLSecurityEncrypt 等 | `<aspace代码路径>/php_ext/sangfor/strdes` | system.log |
| php_svdi | svdi.so | PHP VDI 业务扩展：admin_log、硬件 ID、SSO 配置、SN 校验、节点状态、终端管理 | `<aspace代码路径>/php_ext/sangfor/svdi` | system.log |
| php_ldap | ldap.so | 开源 LDAP PHP 扩展 | `<aspace代码路径>/php_ext/open_source/ldap` | system.log |
| php_libsodium | libsodium.so | 开源 libsodium PHP 扩展 v1.0.6 | `<aspace代码路径>/php_ext/open_source/libsodium-php-1.0.6` | system.log |
| php_yaml | yaml.so | 开源 PECL yaml PHP 扩展 | `<aspace代码路径>/php_ext/open_source/pecl-file_formats-yaml-php5` | system.log |
| h323pro | h323pro.ko | H.323 协议穿越内核模块，支持 VPN 下音视频 | `<aspace代码路径>/drivers/fw_modules/h323pro` | dmesg |
| imatch | imatch.ko | 入接口匹配内核模块，按入接口做策略匹配 | `<aspace代码路径>/drivers/fw_modules/imatch` | dmesg |
| mselector | mselect.ko | 多线路选择内核模块，按源/目的接口做多 WAN 选路 | `<aspace代码路径>/drivers/fw_modules/mselect` | dmesg |
| qosdriver | qosdriver.ko | QoS 流控驱动：WAN 流量调度 ioctl | `<aspace代码路径>/drivers/fw_modules/qosdriver` | dmesg |
| sfwlog | sfwlog.ko | 防火墙日志内核模块：环形缓冲区记录日志供用户态读取 | `<aspace代码路径>/drivers/fw_modules/sfwlog` | dmesg |
| snattarget | snattarget.ko | SNAT 目标地址内核模块，配合防火墙做源地址转换 | `<aspace代码路径>/drivers/fw_modules/snattarget` | dmesg |
| urlfilter | urlfilter.ko | URL 过滤内核模块，按 URL 关键字过滤并记录 | `<aspace代码路径>/drivers/fw_modules/urlfilter` | dmesg |
| ixgbe | ixgbe.ko | Intel 82598/82599/X540/X550 万兆网卡驱动（深信服 kcompat） | `<aspace代码路径>/drivers/ixgbe` | dmesg |
| led_c3000 | led_c3000.ko | C3000 平台 LED/SMBus 控制驱动 | `<aspace代码路径>/drivers/led_c3000` | dmesg |
| ssl_led | ssl_led.ko | 通用 SSL 设备 LED 指示灯控制驱动 | `<aspace代码路径>/drivers/ssl_led` | dmesg |
| ssl_snat | ssl_snat.ko | SSL VPN SNAT 内核模块：POST_ROUTING 钩子做 VIP 池 NAT、IP 隧道 SNAT、非对称路由 | `<aspace代码路径>/drivers/ssl_snat` | dmesg |
| watchdog | watchdog_*.ko | 多平台硬件看门狗驱动集合（dingxing/yanhua/lihua/xinhan/zhiwei/luma/tina 等十余机型） | `<aspace代码路径>/drivers/watchdog` | dmesg |
| watchdog_dota_C3558 | watchdog_dota_c3000.ko | DOTA C3558 外置看门狗驱动（NCT5581D/NCT6683D 芯片） | `<aspace代码路径>/drivers/watchdog_dota_C3558` | dmesg |
| watchdog_zhiwei_J3455 | watchdog_zhiwei_J3455.ko | ZHIWEI J3455 平台 GPIO 看门狗驱动 | `<aspace代码路径>/drivers/watchdog_zhiwei_J3455` | dmesg |
| aksk_util | aksk_util | AK/SK 联动码生成与解码工具（generate/decode/test） | `<aspace代码路径>/utils/aksk_util` | system.log |
| boa_tool | boa_tool | boa PHP 辅助工具：获取在线管理员、设备授权客户名 | `<aspace代码路径>/utils/boa_tool` | system.log |
| check_disable_user | check_disable_user | 禁用用户检查与解锁工具，按组锁定策略处理并刷新 RDB | `<aspace代码路径>/utils/check_disable_user` | system.log |
| clear_message_queue | clear_message_queue | System V 消息队列清理工具 | `<aspace代码路径>/utils/clear_message_queue` | 控制台 |
| clear_semaphore | clear_semaphore | System V 信号量清理工具 | `<aspace代码路径>/utils/clear_semaphore` | 控制台 |
| clear_shared_memory | clear_shared_memory | System V 共享内存清理工具 | `<aspace代码路径>/utils/clear_shared_memory` | 控制台 |
| convert_data | convert_data | RDB 数据转换工具：sqlite 配置转 UB/RDB 内存结构并下发 | `<aspace代码路径>/utils/convert_data` | system.log |
| convert_log | convert_log | 日志格式转换工具 | `<aspace代码路径>/utils/convert_log` | system.log |
| convert_password | convert_password | 控制台密码明密文转换工具（DES 解密） | `<aspace代码路径>/utils/convert_password` | 控制台 |
| crt2dat | crt2dat | 证书公钥提取工具（PEM/DER/PKCS12 → crt2.dat） | `<aspace代码路径>/utils/crt2dat` | system.log |
| device | c3000_hw_info | C3000 平台硬件信息采集工具 | `<aspace代码路径>/utils/device/c3000_hw_info_v1.2` | system.log |
| encrypt_str | encrypt_str | 字符串加密工具（sangfor_encrypt_str 多算法） | `<aspace代码路径>/utils/encrypt_str` | system.log |
| ftpautobackup | ftpautobackup | FTP/HTTP 远程自动备份工具（databackup.conf） | `<aspace代码路径>/utils/ftpautobackup` | system.log |
| fwupdate | fwupdate | 防火墙规则更新触发工具（向主线程消息队列发消息） | `<aspace代码路径>/utils/fwupdate` | system.log |
| getcertoid | getcertoid | 证书 OID 字段提取工具 | `<aspace代码路径>/utils/getcertoid` | system.log |
| getclusinfo | getClusterdInfo | 集群信息查询工具（WAN 网段等） | `<aspace代码路径>/utils/getclusinfo` | system.log |
| importrule | importrule | 规则导入/回滚工具 | `<aspace代码路径>/utils/importrule` | system.log |
| init_gwid | init_gwid | 网关 ID 初始化工具（VMP 授权且 gwid 全零时按网卡初始化） | `<aspace代码路径>/utils/init_gwid` | system.log |
| integral_check | integralChk | 配置文件完整性校验与自动恢复工具 | `<aspace代码路径>/utils/integral_check` | /var/rlog.txt |
| logtool | logtool | 命令行日志写入工具 | `<aspace代码路径>/utils/logtool` | system.log |
| lzo_compress | lzo_compress | LZO 文件压缩工具（桌面壁纸等资源） | `<aspace代码路径>/utils/lzo_compress` | 控制台 |
| node_weight_ctl | node_weight_ctl | 集群节点权重控制：服务降级/恢复 | `<aspace代码路径>/utils/node_weight_ctl` | syslog |
| online_grpindex_update | online_grpindex_update | 在线用户组索引更新（刷新 session.sq3 RDB 索引） | `<aspace代码路径>/utils/online_grpindex_update` | system.log |
| output_x86_debug_psw | output_x86_debug_psw | X86 平台调试密码输出工具 | `<aspace代码路径>/utils/output_x86_debug_psw` | 控制台 |
| pro_online_cluster | pro_online | 在线用户处理工具：注销用户/查询流量，与 grpc/tcrdb 交互 | `<aspace代码路径>/utils/pro_online_cluster` | system.log |
| qdbconf | qdbconf | QDBM 配置库读写工具（-a/-k/-i/-d） | `<aspace代码路径>/utils/qdbconf` | system.log |
| rwini | rwini | INI 文件读写工具 | `<aspace代码路径>/utils/rwini` | system.log |
| scancpu | scancpu | CPU 占用与多 WAN 流量采集工具 | `<aspace代码路径>/utils/scancpu` | system.log |
| sms_sender | sms_sender | 短信验证码发送工具（调用短信网关） | `<aspace代码路径>/utils/sms_sender` | system.log |
| snmpoid | cluster-distribute、snmp_get_common、get_ssl_con_user、get_ssl_new_con_user、get_ssl_vpn_flow、get_ssl_vpn_state、get_networkCard_info.sh | SNMP OID 采集子工具集（集群状态/CPU/并发用户/VPN 流量/VPN 状态/网卡信息） | `<aspace代码路径>/utils/snmpoid` | system.log |
| sqlite3_copy | sqlite3_copy_to_disk、sqlite3_copy_to_mem | sqlite3 内存库↔磁盘库互备工具 | `<aspace代码路径>/utils/sqlite3_copy` | system.log |
| systemcallnoblock | systemcallnoblock | 非阻塞 system 调用封装工具（超时 term/kill） | `<aspace代码路径>/utils/systemcallnoblock` | 控制台 |
| tcmgrutil | tcmgrutil | TC 管理工具（shm/setting/tcinfo/file/debug/db） | `<aspace代码路径>/utils/tcmgrutil` | system.log |
| test_concurrent_tool | vdc_bench | VDC 并发压测工具（libcurl+libuv） | `<aspace代码路径>/utils/test_concurrent_tool` | system.log |
| testmailsnd | testmailsnd | 邮件发送测试工具（SSL/STARTTLS） | `<aspace代码路径>/utils/testmailsnd` | system.log |
| tpl_conv | tpl_conv | HTML 模板转换工具（svpnback/por/com 模板编译） | `<aspace代码路径>/utils/tpl_conv` | system.log |
| twf_msg_util | twf_msg_util | TWF 在线消息推送工具（给在线用户推送通知） | `<aspace代码路径>/utils/twf_msg_util` | system.log |
| updpwdcheck | updpwdcheck | 控制台用户改密校验工具 | `<aspace代码路径>/utils/updpwdcheck` | 控制台 |
| updsnhelper | updsnhelper.bin | 网关 SN 辅助工具：获取网关 ID、解析 SN | `<aspace代码路径>/utils/updsnhelper` | system.log |
| vdcloggen | vdcloggen | VDC 日志压力生成工具 | `<aspace代码路径>/utils/vdcloggen` | syslog |
| vipsconf | vipsconf | VIP 备份配置工具（svpncfg 表与 vlan 备份） | `<aspace代码路径>/utils/vipsconf` | system.log |
| vm_run_on_vmp | vm_run_on_vmp | VMP 虚拟化平台检测工具（cpuid） | `<aspace代码路径>/utils/vm_run_on_vmp` | system.log |

### UDM_webui（前端）与 udm-project（打包/升级）

| 模块名称 | 输出文件 | 模块描述 | 源码路径 | 仓库 | 日志文件 |
|--------|----------|----------|--------|--------|--------|
| webui 前端 | dist/（部署到设备 /html/web/） | Vue2 + Vite 前端工程（Pinia/vue-router/深信服组件库），产出设备 Web 管理界面静态资源 | UDM_webui | http://cs.devops.sangfor.org/VDI/UDM/UDM_webui | system.log |
| webui 登录与权限 | dist 静态资源 | 管理员登录页 + GetLeftTree 菜单权限动态路由（router.addRoutes） | UDM_webui/src/routers/、src/views/login/ | http://cs.devops.sangfor.org/VDI/UDM/UDM_webui | system.log |
| webui 业务页面 | dist 静态资源 | 首页/运维中心、日志管理、桌面策略组、虚拟/共享/远程桌面资源、远程应用、文件服务器、虚拟平台/虚拟机/模板、认证（LDAP/AD/SSO/TOTP）、管理员/角色、终端管理、系统设置、分支管理、联动配置等页面 | UDM_webui/src/views/ | http://cs.devops.sangfor.org/VDI/UDM/UDM_webui | system.log |
| rootfs 模板 | rootfs 打包输入 | 设备 CentOS 根文件系统骨架：etc 配置、/sf 业务目录、监控 systemd 服务（prometheus/node_exporter/alertmanager）、syslog-ng、PAM、samba、iptables | udm-project/Package/ | http://cs.devops.sangfor.org/VDI/UDM/udm-project | system.log |
| 内核与业务编译 | bzImage、modules、业务二进制 | 编译 kernel/linux-3.10.0 与 linux-server 源码，模块装入 Package/sf/modules | udm-project/Makefile、devenvrc | http://cs.devops.sangfor.org/VDI/UDM/udm-project | make 输出 |
| SSU 升级打包 | *.ssu 升级包 | auto_build 调 packme.sh 组包 → 7za 加密 → md5 头 → 签名，生成升级包；含 md5 差异核对 | udm-project/Upgrade/ | http://cs.devops.sangfor.org/VDI/UDM/udm-project | 构建输出 |
| 升级包内容 | Step1/package/* | 升级分步内容：cfgconvert/cfgsh（配置转换备份）、kernel、initramfs、rootfs、app、tool、package.conf 元信息 | udm-project/Upgrade/Step1/package/ | http://cs.devops.sangfor.org/VDI/UDM/udm-project | system.log |
| NewOS 跨版本升级 | NewOS/root.tar.xz + boot/grub | 跨大版本升级所需的新系统 rootfs 与 grub 引导 | udm-project/Upgrade/NewOS/ | http://cs.devops.sangfor.org/VDI/UDM/udm-project | system.log |

## 功能列表：

| 功能名称 | 功能模块 | 功能描述 | 依赖模块 | 成功日志 | 异常日志 |
|--------|----------|--------|----------|--------|--------|
| 用户登录认证 | session_ng | gRPC Login 接口，认证用户并创建会话 | dbproxyd、policymgrd、libvdi、libsslsecurity、libpolicy、libsession_client | /sf/log/session_ng | /sf/log/session_ng |
| 用户登出/保活 | session_ng | gRPC Logout/Keepalive，销毁会话或刷新会话超时 | dbproxyd | /sf/log/session_ng | /sf/log/session_ng |
| 资源列表下发 | session_ng | 登录成功后向客户端下发可访问资源列表 | dbproxyd、policymgrd、udmd | /sf/log/session_ng | /sf/log/session_ng |
| UDM 资源推送/VDC 联动 | udmd、vdcmgrd | 向所辖 VDC 推送用户资源列表、采集 VDC 状态、纳管 VDC 实例 | session_ng、vdcproxyd、grpc | /sf/log/udmd、/sf/log/vdcmgrd | 同左 |
| 多因子认证 | mod_twf 认证 servlet 链 | 密码/证书（OCSP）/短信/TOTP/Token/Kerberos/Radius/HID/NDDKey 等 11 种认证 servlet，含防爆破 | auth_check、libvdi、libsslcgi、libattkdb、libredis | system.log | TWF_LOG AlarmLog |
| 防暴力破解 | libattkdb | 失败登录计数与封锁名单（crack.db），超限封锁并邮件告警 | libconf、alarmmail | system.log | system.log |
| AD 域密码修改代理 | rpc_proxy | 代为执行 AD 域控 SAMR/NetUserSetInfo 密码修改 | samba/LDAP、libvdi | rpc_proxy 日志 | rpc_proxy 日志 |
| HTTPS WebUI 服务 | boa_cluster | 监听 443 处理 HTTPS 请求并执行 CGI | libssl、libsmallhttpd、libclusterdsync | boa.log | boa.log |
| WebUI 管理员登录/注销 | cgi_login | 控制台登录/注销/改密：CSRF、CRC 校验、IP 过滤、失败锁定、审计日志 | libsslcgi、libclusterd、libattkdb、libsinforauth | log_adminlogin（成功 0） | log_adminlogin（失败 1） |
| 系统管理 CGI | cgi_system | 路由/MLAN/LDAP/Radius/证书/网关状态/序列号/时区/版本/重启/日志服务器等配置接口 | libcgi_common、libctrl、clusterd | system.log | system.log |
| 前端管理控制台 | UDM_webui | 登录、菜单权限动态路由、桌面策略/资源/虚拟平台/认证/终端/系统设置等页面 | 后端 CGI（controller+action 请求） | system.log | system.log |
| WebUI 会话集群校验 | boa_cluster（libclusterdsync.so） | 跨节点校验管理员会话，集群管理无感 | clusterd | boa.log | boa.log |
| 集群拓扑/心跳/主备选举 | clusterd | 维护集群节点列表、TCP 心跳、主备选举 | libclusterd、SHM | clusterd.ini 日志 | clusterd.ini 日志 |
| 集群配置/会话/数据库同步 | clusterd（cmodctrl）、session_sync、tcsession_sync | 增量同步 webui 配置、VPN 会话、TC 会话、sqlite 数据库到对端 | libclusterd、bftodb/bftofile | clusterd.ini | clusterd.ini |
| HA 切换连续性 | arpnotify + session_sync + tcsession_sync | 心跳检测故障 → 新主节点广播虚拟 IP → 恢复会话/TC 会话 | clusterd、libnet | system.log | system.log |
| 免费 ARP 广播 | arpnotify | 主节点周期广播虚拟 IP 的 gratuitous ARP | clusterd SHM（SHM_ADDR） | system.log | system.log |
| 集群内部加密通道 | schannel | 预共享密钥（clusterd.conf MsgPwd）TCP 加密隧道转发集群内部流量 | libschannel、clusterd | schannel 日志 | schannel 日志 |
| 集群节点降级/恢复 | node_weight_ctl | 节点权重服务降级/恢复（隔离调度） | libclusterd | syslog | syslog |
| 防火墙策略下发 | fwserver | iptables/ipset 规则、连接数/速率限制、应用控制策略下发 | iptables、ipset、libfwcommon、sfwlog.ko | fwlog | fwlog |
| SSL VPN SNAT 转发 | ssl_snat.ko | POST_ROUTING 钩子做 VIP 池 NAT、IP 隧道 SNAT、非对称路由 | snattarget.ko、nf_conntrack | dmesg（NF_ACCEPT） | dmesg |
| 多 WAN 选路 | mselector.ko | 按源/目的接口做多线路选择 | 内核 netfilter | dmesg | dmesg |
| QoS 流控 | qosdriver.ko | WAN 流量调度 ioctl | 内核 | dmesg | dmesg |
| URL 过滤 | urlfilter.ko | 内核态按 URL 关键字过滤并记录 | 内核、sfwlog | dmesg | dmesg |
| H.323 穿越 | h323pro.ko | H.323 信令处理，支持 VPN 下音视频 | 内核 | dmesg | dmesg |
| WAF 防护 | sangfor_waf | HTTP 检测、规则匹配、SQL 注入/XSS/路径穿越防护 | boa、libsangfor_waf | 调用方日志 | 调用方日志 |
| Web 安全防护 | apache-ext 各模块 | 防 Host 头攻击、防慢速攻击、POR 参数注入校验、可疑 IP 追踪、带宽限速、请求唯一 ID | mod_http_host_prevent、mod_reqtimeout、mod_por_inject、mod_stay_trace、mod_bw、mod_unique_id | system.log | system.log |
| Kerberos 单点登录 | mod_auth_kerb | HTTP Negotiate/SPNEGO 认证 | libgssapi_krb5 | kerb 日志 | kerb 日志 |
| DNS 代理 | dnsd | VPN 用户域名解析转发/内置解析表 | libresolv、配置 | dnsd.ini 日志 | dnsd.ini 日志 |
| SMB 共享访问 | smbnetfs | FUSE 将远端 SMB 共享挂载为本地视图（网上邻居） | fuse、libsmbclient | smbnetfs 日志 | smbnetfs 日志 |
| 网络盘/Web 文件系统 | libwebfs | 共享内存虚拟文件系统、Unix Socket 文件共享、CIFS/SMB/FTP 后端 | librdb、libsmbclient | system.log | system.log |
| 瘦终端（TC）接入 | tcmgrd | TC 登录认证、终端配置（tcsetting）下发、特征同步、会话维护 | libtcrdb、librdb、clusterd、vdclogd | tcmgrd 日志 | tcmgrd 日志 |
| TC 数据库 | libtcrdb | 共享内存存 TC 信息/分组/教育课表/在线状态，落 tcdb.sq3 | librtwf、sqlite3 | system.log | system.log |
| 策略管理 | policymgrd、libpolicy | 全局接入策略、独占桌面策略、条件策略（接入 IP/终端）、二次认证策略的 CRUD 与下发 | dbproxyd、librdb、libsslsecurity | /sf/log/policymgrd | /sf/log/policymgrd |
| 运行时数据库（RDB） | librdb、librtwf | 共享内存存用户/组/资源/角色授权并落 sqlite，多进程一致读 | librtwf、libsslsecurity、sqlite3 | system.log | system.log |
| 授权/证书管理 | libcrdb | 硬件 ID、证书、授权模块配置共享内存缓存（0x53534C02），落盘 svpncrdb.db | libsslsecurity、clusterd | system.log | system.log |
| 系统状态采集 | sys_state | 周期采集在线用户数、连接数、流量、CPU、认证统计并落盘 | clusterd、fwserver、/proc | sys_state 日志 | sys_state 日志 |
| SNMP 网管监控 | snmpagent | 响应 GET/WALK（OID 35047），发送告警 trap | libsangfor-general-mib、sys_state、snmpoid 工具 | snmpagent.ini 日志 | snmpagent.ini 日志 |
| 告警邮件/短信发送 | alarmmail、sms | 告警入库 → SMTP 发邮件；CMPP/SGIP/SMGP/HTTP 短信网关发短信 | libesmtp、libsms、smssp、alarmmailsnd | alarmmailsnd/smssp 日志 | 同左 |
| 证书到期告警 | sslnotifier | 周期扫描证书有效期，经 redis 触发邮件/短信告警 | openssl、redis、alarmmail、sms | sslnotifier 日志 | sslnotifier 日志 |
| 业务/安全日志收集 | vdclogd、libvdclog、liblogcc/liblogc | 各模块经 unix 套接字/UDP 送日志，分类落盘（安全日志 /hislog/vdclog/netseclog/yyyymmdd_netseclog.sq3） | unix socket、sqlite、syslog-ng | vdclogd 日志 | vdclogd 日志 |
| 定时任务调度 | schedule | 周期触发 VPN 超时清理、代理/隧道维护、SSL 日志归档、缓存刷新 | libschedule、各业务模块 | schedule 日志 | schedule 日志 |
| 进程看门狗 | ProcessMonitor | 共享内存续约监控关键进程，超时记录告警并触发 bugreport | 共享内存 /etc/runtime/processMonitor | /var/rlog.txt | /hislog/bugreport/new/BLOCK-*.txt |
| 硬件看门狗 | watchdog 系列 .ko | 定时器每秒喂狗，系统挂死后硬件超时复位 | NCT 芯片/GPIO | dmesg（init 成功） | dmesg（超时修正） |
| 设备升级 | updateme | 监听 TCP 51111：升级包传输、RSA 校验、解包、执行升级脚本，含防伪/白名单 | openssl、crypto_utils、authinfo_client | /logfs/updateme | /logfs/updateme |
| SSU 升级包制作 | udm-project/Upgrade | 组包 → 7za 加密 → md5 头 → 签名生成 .ssu；分步内容（配置转换/内核/rootfs/应用） | packme.sh、packssu_step、getmd5diff | 构建输出 | packme.sh failed |
| 配置完整性校验 | integral_check | 比对配置 mtime，损坏自动从备份恢复 | conf_funcs、Svpn_sqlite | /var/rlog.txt | /var/rlog.txt |
| AK/SK 云平台联动 | aksk_update、libaksk、liblinkagesdk、aksk_util | 云平台 AK/SK 签名、临时凭据周期刷新、联动码生成/解码 | libcurl、libsodium、ProcessMonitor | /sf/data/aksk/log | system.log |
| GCS 总控对接 | gcs_webui、libshellproxy_gcs | 产品信息/网关 ID/CSRF/Web 升级接口；GCS CLI 操作审计日志 | libsinfor_xml、libsslcgi | system.log | system.log |
| 串口控制台配置 | menuconfigd | 串口/SSH 交互菜单：出厂初始化、网络配置、密码重置 | iniparser、clusterd | menuconfigd 日志 | menuconfigd 日志 |
| LED/硬件控制 | led_c3000.ko、ssl_led.ko、c3000_hw_info | 平台 LED 指示灯控制与硬件信息采集 | SMBus内核 | dmesg | dmesg |
| 万兆网卡驱动 | ixgbe.ko | Intel 82598/82599/X540/X550 网卡驱动 | 内核、PHY | dmesg | dmesg |
| 邮件/短信测试与压测 | testmailsnd、vdc_bench、vdcloggen、sms_sender | 邮件测试发送、并发压测、日志压力生成、验证码发送 | libcurl、libuv、smssp | 控制台/system.log | system.log |
| 运维辅助工具集 | utils 其余工具 | IPC 清理、INI/QDBM 读写、证书提取、规则导入回滚、节点注销、VIP 备份配置、非阻塞 system 等 | 各自对应库 | system.log/控制台 | system.log |
| 版本构建 | udm-project/Makefile | 编译内核（3.10.0）与 linux-server 业务，装入 rootfs 模板 | kernel、linux-server 源码 | make 输出 | make 报错 |
| 跨大版本升级 | udm-project/Upgrade/NewOS | 第二步升级包重划分区/扩容、装新内核与业务（NewOS root + grub） | Step1/package | acenter_upgrade_success.sh | system.log |

## 业务数据流

### 1. VPN 用户登录认证流程（含集群 HA）
```
客户端 --> 网关 HTTPS(boa/mod_twf/mod_ssl) --> mod_twf认证servlet链(密码/证书/短信/TOTP等)
--> libvdi认证(LDAP/RADIUS/本地) --> session_ng gRPC Login 创建会话
--> dbproxyd(用户/会话库) --> policymgrd(接入/独占桌面策略) --> udmd(资源列表, UDM场景向VDC推送)
--> vdclogd 记录登录/安全日志 --> session_sync 同步会话到集群对端
--> fwserver 下发用户防火墙规则 --> 客户端获得资源列表
HA切换: clusterd心跳检测故障 --> arpnotify广播虚拟IP --> session_sync/tcsession_sync新主恢复会话 --> 用户无感切换
```

### 2. 瘦终端（TC）接入流程
```
瘦终端 --> tcmgrd(TC登录认证) --> libtcrdb/vdclogd(记录TC信息) --> clusterd(集群同步TC状态)
--> tcmgrd 下发tcsetting(终端配置) --> tcsession_sync 同步TC会话到对端
--> TC会话由tcmgrd保活, HA切换时tcsession_sync保障连续性
```

### 3. WebUI 管理控制台访问流程
```
管理员浏览器 --> boa(HTTPS 443) --> mod_ssl/mod_twf(认证/防攻击) --> CGI(login.cgi/cgi_system/gcs_webui)
--> libclusterdsync(集群会话校验) --> 业务CGI处理 --> 配置写入sqlite(libctrl/rdb)
--> clusterd(cmodctrl) 同步配置到集群所有节点
告警触发: CGI --> sms_proxy --> smssp --> 短信网关; 或 alarmmailsnd --> SMTP 邮件
```

### 4. UDM 资源列表下发流程（UDM↔VDC 联动）
```
客户端登录 --> session_ng(Login) --> udmd --> vdcmgrd/vdcproxyd 代理到纳管的VDC
--> VDC返回用户资源列表 --> udmd推送/汇总 --> session_ng 下发给客户端
```

### 5. 防火墙与数据转发流程
```
管理员WebUI配置策略 --> policymgrd(策略CRUD) --> dbproxyd(持久化)
--> fwserver 接收变更 --> iptables/ipset 下发规则(连接数/速率限制)
内核转发: 出站包 --> ssl_snat.ko(POST_ROUTING, VIP池NAT/IP隧道SNAT) --> snattarget.ko/mselector.ko/urlfilter.ko/qosdriver.ko
--> sys_state 周期采集连接/流量统计回写
```

### 6. 网管监控数据流
```
网管平台 --SNMP GET/WALK(161)--> snmpagent --> libsangfor-general-mib(OID 35047)
--> 读取sys_state落盘的.dat/sqlite(在线用户/连接/CPU) --> 返回SNMP响应
设备告警 --> snmpagent trap(162) --> 网管平台; 同时 alarmmailsnd(邮件)/smssp(短信) 通知
```

### 7. 业务/安全日志数据流
```
各业务模块 --WRITELOG(liblogcc, UDP 1980/9810)--> 本机日志服务 --> 中心 system.log
各业务模块 --unix套接字--> vdclogd --> 分类落盘: 用户访问日志/流量日志/安全日志
  (安全日志sqlite: /hislog/vdclog/netseclog/yyyymmdd_netseclog.sq3)
崩溃 --> libsslbasefunc bug_report --> /hislog/bugreport/new
schedule(ssllogs) 周期归档SSL业务日志
```

### 8. 设备升级流程
```
升级客户端 --> updateme(TCP 51111) --> 文件传输 --> RSA/crypto_utils校验 --> 解包 --> 执行升级脚本 --> 重启服务
升级包制作: 源码编译(Makefile: kernel+linux-server装入Package) --> auto_build(packing_lock防并发)
--> packme.sh组包(cfgconvert/kernel/rootfs/app) --> getmd5diff(md5清单比对)
--> packssu_step(7za加密+md5头) --> remotesignssu.sh签名 --> 生成.ssu
跨大版本: 第一步包(配置转换/备份/装RamOS) --> 第二步包(NewOS重划分区/装新内核与业务) --> 重启生效
```

### 9. AD 域密码修改流程
```
VPN用户(WebUI自助) --> rpc_proxy --> SAMR/NetUserSetInfo RPC --> AD域控
--> 修改成功 --> vdclogd 记录安全日志
```

### 10. 证书到期告警流程
```
sslnotifier 周期扫描证书库 --> openssl解析有效期 --> 到期前经redis消息通道
--> alarmmailsnd(邮件) + smssp(短信) --> snmpagent trap 通知网管
```

### 11. 进程守护/卡死告警流程
```
关键进程启动 --> 向ProcessMonitor共享内存(/etc/runtime/processMonitor)注册并周期续约
--> ProcessMonitor周期检查 --> 超时未续约 --> 告警记录/var/rlog.txt --> bugreport卡死堆栈(/hislog/bugreport/new/BLOCK-*.txt)
硬件看门狗: watchdog_*.ko定时器每秒喂狗 --> 系统挂死停止喂狗 --> 硬件超时复位整机
```

### 12. 集群内部安全通信流程
```
集群节点间内部服务流量 --> schannel-client(监听本地) --> SANGFORSSL加密隧道(预共享密钥: clusterd.conf MsgPwd)
--> schannel-server(对端) --> 解密转发到本地目标服务
```

### 13. 用户共享目录/SMB 访问流程
```
VPN用户访问"网上邻居/共享目录" --> smbnetfs(FUSE) --> libsmbclient --> 远端SMB服务器
--> 文件系统视图返回客户端(libwebfs提供Web文件系统共享)
```

### 14. 定时维护任务流程
```
schedule守护进程加载调度表 --> 按计划触发servlet:
svpn(VPN超时清理)/proxy(代理维护)/iptun(IP隧道维护)/ssllogs(SSL日志归档)/cache_all(缓存刷新)/clusterd(集群维护)
```

### 15. DNS 解析与 AK/SK 凭据刷新流程
```
VPN用户终端接入期间发起域名解析 --> dnsd(监听本地DNS端口) --> 内置解析表/转发上游DNS --> 返回结果
云资源代理: aksk_update 按云平台协议(阿里/华为/腾讯)周期调用云API --> 刷新临时access key
--> 写回配置 --> 向ProcessMonitor续约
```

### 16. WAF 防护流程
```
HTTP请求 --> boa/反向代理 --> libsangfor_waf.so检测 --> 规则匹配(SQL注入/XSS/路径穿越)
--> 命中则拦截并记录 --> 未命中则转发后端
```


## 日志结构

### 日志格式说明

aSpace 日志时间戳存在多种格式，常见如下：

| 格式 | 示例 | 常见来源 |
|------|------|----------|
| 中括号时间 | `[2026-09-11 19:02:02] ...` | daemon/customize、rotate、cron 中的部分脚本 |
| Go/zion 结构化日志 | `time="2026-08-12 16:54:41" level=info msg="..." file="xxx.go:72"` | 所有基于 zion 框架的 Go 微服务（vdcmgrd/policymgrd/session_ng/udmd/dbproxyd 等） |
| syslog 风格 | `Aug 21 09:04:15 VDI boa.login[30708]: ...` | boa/php、cron 收集的定时任务日志 |
| 裸时间戳 | `20250308-11:05:17 system -> ...` | shellcall.txt |
| sq3 二进制库 | SQLite 3.x database | daemon/persistence 下的 `.sq3` |

### 系统日志

| 系统日志 | 内核日志 | CPU消耗数据 | 内存消耗数据 | 升级日志 |
|--------|----------|--------|--------|--------|
| /var/log/messages | /var/log/kern | blackbox 归档中的 cpu/mpstat/pidstat_* | blackbox 归档中的 meminfo/free/vmstat | /sf/log/upgrade/（本包内为空） |

### 日志目录结构

** 各模块日志通常在 `/sf/log/${module}/` 下；一部分 C/C++ 模块以及 Golang 超过 INFO 级别的日志汇总在 `/sf/log/daemon/*.sq3` 里 **

```
.
├── app
│   └── appversion                     # 系统版本信息文件
├── etc
│   └── runtime
│       ├── clusterd
│       │   └── log                    # 集群运行时的日志目录（本包内为空）
│       └── iptun                      # IP 隧道运行时目录，现已废弃（本包内为空）
├── sf
│   ├── cache
│   │   ├── redis                      # Redis 持久化文件（appendonly.aof / dump.rdb）
│   │   └── session_ng                 # 会话缓存（session.sq3 / statistics.json）
│   └── log
│       ├── alarm                      # 告警日志目录
│       │   ├── alarm.log              # 告警服务日志（接收/过滤告警消息）
│       │   ├── alarm.log-2022070809.gz
│       │   └── alarm.sq3              # 告警记录本地数据库
│       ├── blackbox                   # 黑匣子（系统巡检快照）日志目录
│       │   ├── 20260819.tgz ~ 20260917.tgz   # 每日归档（历史）
│       │   ├── 20260918               # 当日未归档目录
│       │   │   ├── arp
│       │   │   ├── cluster
│       │   │   ├── cpu
│       │   │   ├── df_inode
│       │   │   ├── df_size
│       │   │   ├── free
│       │   │   ├── ifconfig
│       │   │   ├── iostat
│       │   │   ├── ipcs
│       │   │   ├── iptables_filter
│       │   │   ├── iptables_nat
│       │   │   ├── meminfo
│       │   │   ├── mount
│       │   │   ├── mpstat
│       │   │   ├── pidstat_io
│       │   │   ├── ps
│       │   │   ├── pstree
│       │   │   ├── route
│       │   │   ├── sar_net
│       │   │   ├── slabinfo
│       │   │   ├── slabtop
│       │   │   ├── top_cpu
│       │   │   ├── top_mem
│       │   │   └── uptime
│       │   └── today                 # 当日快照的软链/副本目录（结构同当日目录）
│       │       ├── arp
│       │       ├── cluster
│       │       ├── cpu
│       │       ├── df_inode
│       │       ├── df_size
│       │       ├── free
│       │       ├── ifconfig
│       │       ├── iostat
│       │       ├── ipcs
│       │       ├── iptables_filter
│       │       ├── iptables_nat
│       │       ├── meminfo
│       │       ├── mount
│       │       ├── mpstat
│       │       ├── pidstat_io
│       │       ├── ps
│       │       ├── pstree
│       │       ├── route
│       │       ├── sar_net
│       │       ├── slabinfo
│       │       ├── slabtop
│       │       ├── top_cpu
│       │       ├── top_mem
│       │       └── uptime
│       ├── boa                        # BOA Web 服务日志目录
│       │   ├── login.log              # 控制台登录相关日志（HTTPS 接入端口判断等）
│       │   └── php.log                # 管理员页面操作日志：controller/action/param/result（PHP-CGI）
│       ├── bugreport                  # 程序异常崩溃日志目录
│       │   ├── bak                    # 历史崩溃日志（本包内为空）
│       │   └── new                    # 待分析崩溃日志（本包内为空）
│       ├── cron                       # 定时任务日志目录（各脚本日志）
│       │   ├── blackbox.log           # 黑匣子归档任务日志（压缩前一日快照）
│       │   ├── rotate_sqlite_log.log  # sqlite 日志库轮转/初始化日志
│       │   ├── rtc_sync.log           # 实时时钟/时间同步任务日志
│       │   ├── rtc_sync.log-2022072012.gz
│       │   ├── sysctl_conf_check.log  # /etc/sysctl.conf 校验与还原日志
│       │   └── vdi_session_clear.log  # VDI 会话清理定时任务日志
│       ├── daemon                     # VDI 核心服务汇总日志目录（很关键）
│       │   ├── 20260819.sq3 ~ 20260918.sq3  # 按日的系统/服务汇总 sqlite 日志（system、service 表）
│       │   ├── today.sq3              # 当日汇总日志（软链/副本）
│       │   ├── customize.log          # 日志级别控制/调试开关下发日志
│       │   ├── customize.log-2026091119
│       │   └── rotate.log             # 日志轮转与保留天数配置处理日志
│       ├── dbproxyd                   # 数据库代理服务日志目录
│       │   ├── dbproxyd.log           # DB 代理服务日志
│       │   ├── grpc.log               # gRPC 通信日志
│       │   └── zion.log               # zion 框架日志
│       ├── httpd                      # Apache/HTTPD 服务日志目录
│       │   └── error_log              # HTTPD 错误日志（SSL 告警、端口注入等）
│       ├── persistence                # 持久化日志目录（sqlite 本地库）
│       │   ├── audit                  # 审计日志目录，记录管理员的操作
│       │   │   ├── 20250308.sq3
│       │   │   ├── 20260812.sq3 ~ 20260918.sq3
│       │   │   └── today.sq3
│       │   ├── auditlog               # 早期版本的审计日志目录（含 backup/today）
│       │   │   ├── auditlog.sq3
│       │   │   ├── backup
│       │   │   │   └── 20260812.auditlog ~ 20260917.auditlog
│       │   │   └── today
│       │   │       └── 20260918.auditlog
│       │   ├── lost+found
│       │   ├── retain
│       │   │   └── privacy_policy_operation     # 隐私政策操作留存
│       │   ├── seclog                 # 安全日志目录，以用户/虚拟机为视角记录关键操作
│       │   │   ├── 20260812_netseclog.sq3 ~ 20260918_netseclog.sq3
│       ├── policymgrd                 # 策略管理服务日志目录
│       │   ├── grpc.log
│       │   ├── policymgrd.log         # 策略管理服务日志（全局策略/二次认证策略配置与同步）
│       │   └── zion.log
│       ├── redis                      # Redis 日志目录
│       │   ├── README.md
│       │   ├── redis.log              # Redis 运行日志
│       │   ├── redis.log-2022070500
│       │   ├── redis.log-2026091304
│       │   ├── redis-shell.log        # Redis 命令行操作日志
│       │   ├── redis-shell.log-2026091515
│       │   └── redis-shell.log-2026091704
│       ├── session_ng                 # 会话管理服务（新版）日志目录
│       │   ├── grpc.log
│       │   ├── session_ng.log         # 会话管理服务日志（会话分发/过期/统计导出）
│       │   └── zion.log
│       ├── shellcall.txt              # systemctl 调用核心系统服务启停的日志（记录调用者进程链）
│       ├── syslog.txt                 # 系统信息快照（ifconfig、uptime、ps 等，由采集脚本生成）
│       ├── udmd                       # 代理 aspace 去 vdc 获取资源列表的服务日志目录
│       │   ├── grpc.log
│       │   ├── udmd.log               # UDM 服务日志（代理 aspace 去 vdc 获取资源列表；本包内几乎为空，仅 start log）
│       │   └── zion.log
│       ├── upgrade                    # 升级日志目录（本包内为空，仅遗留空的 cfgupdate 目录）
│       └── vdcmgrd                    # VDC 管理核心服务日志目录
│           ├── grpc.log
│           ├── vdcmgrd.log            # VDC 管理服务日志（VDC 能力查询/检查等）
│           └── zion.log
├── var
│   └── log
│       ├── chrony                     # 时间同步日志目录
│       │   ├── chronyd.log            # chronyd 运行日志
│       │   └── tracking.log           # 时间跟踪统计日志
│       ├── cron / cron-YYYYMMDD       # 系统 crond 执行日志（含历史轮转）
│       ├── kern / kern-YYYYMMDD       # 内核日志（含历史轮转）
│       ├── messages / messages-YYYYMMDD  # 系统 dmesg/系统级日志（含历史轮转）
│       └── secure / secure-YYYYMMDD   # 安全日志（登录/提权等，含历史轮转）
└── (顶层) svpnlog_<IP>.tgz            # 原始采集包
```

## 关键日志说明

### 一、核心服务日志（基于 zion 框架的 Go 微服务）

以下服务日志格式一致（`time/level/msg/file`），每个服务目录通常包含三类文件：

- `<service>.log`：服务业务日志。
- `grpc.log`：gRPC 通信层日志（连接建立/断开、transport 等）。
- `zion.log`：zion 框架日志（信号处理、集群上下文、配置加载等）。

| 服务 | 日志目录 | 作用 |
|------|----------|------|
| vdcmgrd | ./vdcmgrd/ | VDC 管理核心服务，处理 VDC 能力/特性查询与定时检查（CheckVDCFeature）等 |
| policymgrd | ./policymgrd/ | 策略管理服务，处理全局策略组策略、二次认证策略等的配置下发与状态同步 |
| session_ng | ./session_ng/ | 会话管理服务（新版），负责会话分发、过期清理、统计导出（session.sq3/statistics.json） |
| dbproxyd | ./dbproxyd/ | 数据库代理服务，为上层微服务提供统一 DB 访问（监听 61040） |
| udmd | ./udmd/ | 代理 aspace 去 vdc 获取资源列表的服务 |

### 二、汇总日志（daemon）

- `/sf/log/daemon/*.sq3`（按日，如 `20260918.sq3`）：SQLite 本地日志库，含 `system`、`service` 两张表，字段为 `unix_time/level/program/pid/human/msg`。
  - `system` 表：VDI 通用系统日志，汇总 C/C++ 模块日志以及 Golang 超过 INFO 级别的日志，**排查问题的关键**。
  - `service` 表：关键业务动作日志。
- `/sf/log/daemon/today.sq3`：当日汇总日志。
- `/sf/log/daemon/customize.log`：日志级别控制与调试开关的下发记录（`get_cmd/reset_cmd/level_cmd/level/is_force`），用于确认故障时段日志级别是否足够。
- `/sf/log/daemon/rotate.log`：日志轮转与历史保留天数处理记录（读取 `/sf/etc/sinfor/log/log.conf`）。

### 三、Web / 控制台日志

- `/sf/log/boa/php.log`：管理员通过控制台页面触发的操作记录，含 `controller`、`action`、`param`、`result`（如 GetLeftTree、GetAlarmList、CheckDeviceStatus 等），**排查管理员操作类问题的主要入口**。
- `/sf/log/boa/login.log`：控制台登录接入相关日志（HTTPS 接入端口判断 `IsHTTPSAccess` 等）。
- `/sf/log/httpd/error_log`：HTTPD 服务错误日志（SSL 证书告警、端口注入等）。

### 四、审计与安全日志（persistence）

- `/sf/log/persistence/audit/`：审计日志（sqlite，按日），记录管理员的操作行为。
- `/sf/log/persistence/seclog/`：安全日志（sqlite，按日 `*_netseclog.sq3`），以用户/虚拟机为视角记录关键操作与网络安全事件。
- `/sf/log/persistence/auditlog/`：早期版本的审计日志目录（含 `backup/` 与 `today/`），当前审计改用 `audit/`。
- `/sf/log/persistence/retain/privacy_policy_operation`：隐私政策操作留存。 

### 五、告警日志

- `/sf/log/alarm/alarm.log`：告警服务日志，记录接收到的告警消息及过滤规则（如对被排除对象不告警）。
- `/sf/log/alarm/alarm.sq3`：告警记录本地数据库。

### 六、定时任务日志

- `/sf/log/cron/*.log`：各定时任务脚本的执行日志，包括 `blackbox.log`（黑匣子归档）、`rotate_sqlite_log.log`（sqlite 日志轮转）、`rtc_sync.log`（时间同步）、`sysctl_conf_check.log`（内核参数校验）、`vdi_session_clear.log`（会话清理）。
- `/var/log/cron*`：系统 crond 自身的执行日志。

### 七、黑匣子（blackbox）

- `/sf/log/blackbox/today/` 与 `/sf/log/blackbox/YYYYMMDD/`：按日采集的系统巡检快照，包含 arp、cluster（IPVS/LVS 状态）、cpu、df（磁盘）、free/meminfo、ifconfig/route、iostat、iptables（filter/nat）、mpstat、pidstat（io/cpu/mem）、ps/pstree、sar_net、slabinfo/slabtop、top、uptime、vmstat 等，用于**性能与资源问题**的时序分析。
- `/sf/log/blackbox/YYYYMMDD.tgz`：历史快照归档。

### 八、系统级日志

- `/var/log/messages`：系统级日志（dmesg 等）。
- `/var/log/kern`：内核日志。
- `/var/log/secure`：安全日志（登录/提权等）。
- `/var/log/chrony/`：时间同步日志（chronyd.log / tracking.log）。
- `/sf/log/syslog.txt`：采集脚本生成的系统信息快照（ifconfig、uptime、ps 等）。
- `/sf/log/shellcall.txt`：systemctl 调用核心系统服务启停的日志，记录调用者进程链（排查服务异常重启的有用线索）。

### 九、其他

- `/sf/log/redis/`：Redis 运行日志与命令行操作日志；`/sf/cache/redis/` 为 Redis 持久化数据（aof/rdb）。
- `/sf/log/session_ng/`：会话服务日志（见核心服务日志表）；`/sf/cache/session_ng/` 为会话持久化数据。
- `/sf/log/upgrade/`：升级日志目录，用于记录升级过程与升级前检查等；配置转换日志位于其 `cfgupdate/` 子目录。本采集包内该目录为空，仅遗留空的 `cfgupdate/`。
- `/sf/log/bugreport/`：程序异常崩溃日志目录（本包内为空）。
- `/app/appversion` 与 `/sf/etc/appversion`、`/sf/etc/cfgversion`：系统/配置版本信息文件。

## 排查建议（速查）

- **管理员操作类**：先看 `/sf/log/boa/php.log` 定位 controller/action，再看 `/sf/log/persistence/audit/` 与 `seclog/` 确认操作是否落库。
- **业务/服务异常**：看对应服务目录 `<service>.log`、`grpc.log`；再看 `/sf/log/daemon/today.sq3` 的 `system`/`service` 表汇总日志。
- **性能/资源问题**：看 `/sf/log/blackbox/today/` 下的 cpu/mem/io/网络/进程快照做时序分析。
- **告警问题**：看 `/sf/log/alarm/alarm.log` 与 `alarm.sq3`。
- **服务异常重启**：看 `/sf/log/shellcall.txt` 的 systemctl 启停记录，配合 `daemon/*.sq3`。
- **接入/登录问题**：看 `/sf/log/boa/login.log`、`/var/log/secure`。

